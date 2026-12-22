using EarlyWarning.Api;
using EarlyWarning.Application;
using EarlyWarning.Infrastructure.Sources;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using EarlyWarning.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Platform.Core.Authorization;
using Platform.Core.Licensing.Client;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Integration")]
public sealed class ApiHostTests
{
    [Fact]
    public async Task User_routes_and_negotiate_reject_loss_of_Early_Warning_access_and_recover_under_the_same_revision()
    {
        var ct = TestContext.Current.CancellationToken;
        var connection = $"Server=(localdb)\\MSSQLLocalDB;Database=EarlyWarning_Access_{Guid.NewGuid():N};Integrated Security=true;";
        var options = new DbContextOptionsBuilder<EarlyWarningDbContext>().UseSqlServer(connection).Options;
        await using var database = new EarlyWarningDbContext(options);
        using var projection = new LicenseProjectionHandler();
        using var dashboard = new DashboardProjection();
        try
        {
            await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            {
                builder.UseEnvironment("Test");
                builder.ConfigureAppConfiguration((_, config) =>
                    config.AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:EarlyWarning"] = connection }));
                builder.ConfigureTestServices(services =>
                {
                    services.RemoveAll<IHostedService>();
                    services.AddAuthentication(options =>
                    {
                        options.DefaultAuthenticateScheme = "TestUser";
                        options.DefaultForbidScheme = "TestUser";
                    }).AddScheme<AuthenticationSchemeOptions, TestUser>("TestUser", _ => { });
                    services.AddSingleton<IPlatformServiceTokenProvider, ServiceToken>();
                    services.AddHttpClient(EarlyWarningLicense.ClientName).ConfigurePrimaryHttpMessageHandler(() => projection);
                    services.AddHttpClient("Dashboard").ConfigurePrimaryHttpMessageHandler(() => dashboard);
                });
            });
            using var client = factory.CreateClient();
            var license = factory.Services.GetRequiredService<ModuleLicenseState>();
            const string negotiate = "/api/v1/early-warning/hubs/hazards/negotiate?negotiateVersion=1";
            await license.RefreshAsync(ct);
            Assert.True(projection.UsedServiceToken);
            Assert.Equal("/api/gateway/licensing/early-warning/entitlement", projection.Path);
            using var accepted = await client.PostAsync(negotiate, null, ct);
            await AssertDashboardSubscriptionAsync(factory, dashboard, HttpTransportType.LongPolling, ct);
            await AssertDashboardSubscriptionAsync(factory, dashboard, HttpTransportType.WebSockets, ct);
            Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
            projection.Status = HttpStatusCode.Forbidden;
            await license.RefreshAsync(ct);
            using var denied = await client.PostAsync(negotiate, null, ct);
            Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
            using var list = await client.GetAsync("/api/v1/early-warning/screens", ct);
            Assert.Equal(HttpStatusCode.Forbidden, list.StatusCode);
            using var draft = await client.GetAsync($"/api/v1/early-warning/screens/{Guid.NewGuid():D}/bindings/draft", ct);
            Assert.Equal(HttpStatusCode.Forbidden, draft.StatusCode);
            using var ready = await client.GetAsync("/health/ready", ct);
            Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
            projection.Status = HttpStatusCode.OK;
            await license.RefreshAsync(ct);
            using var restored = await client.PostAsync(negotiate, null, ct);
            Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        }
        finally
        {
            await database.Database.EnsureDeletedAsync(CancellationToken.None);
        }
    }

    private static async Task AssertDashboardSubscriptionAsync(WebApplicationFactory<Program> factory,
        DashboardProjection dashboard, HttpTransportType transport, CancellationToken ct)
    {
        await using var hub = new HubConnectionBuilder().WithUrl("http://localhost" + HazardsHub.Path, options =>
        {
            options.Transports = transport;
            options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
            options.AccessTokenProvider = () => Task.FromResult<string?>("subscriber");
            if (transport == HttpTransportType.WebSockets)
            {
                options.SkipNegotiation = true;
                options.WebSocketFactory = async (context, token) => await factory.Server.CreateWebSocketClient()
                    .ConnectAsync(new UriBuilder(context.Uri) { Query = "access_token=subscriber" }.Uri, token);
            }
        }).Build();
        var received = new TaskCompletionSource<DashboardHazardsChanged>(TaskCreationOptions.RunContinuationsAsynchronously);
        var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var deliveries = 0;
        using var listener = hub.On<DashboardHazardsChanged>(HazardsHub.DashboardChangedEvent, item =>
        {
            Interlocked.Increment(ref deliveries);
            received.TrySetResult(item);
        });
        hub.Closed += _ => { closed.TrySetResult(); return Task.CompletedTask; };
        dashboard.Readable = true;
        await hub.StartAsync(ct);
        // The browser passes only the dashboard ID. Verify service injection, the user token on
        // the initial scope lookup and its replay during the worker's independent recheck.
        await hub.InvokeAsync("SubscribeDashboard", 9, ct);
        var subscriptions = factory.Services.GetRequiredService<HazardSubscriptions>();
        Assert.Equal(9, Assert.Single(subscriptions.Current).DashboardId);
        subscriptions.DashboardChanged(9);
        using var worker = ActivatorUtilities.CreateInstance<HazardNotificationWorker>(factory.Services);
        await worker.FlushAsync(ct);
        Assert.Equal(9, (await received.Task.WaitAsync(TimeSpan.FromSeconds(5), ct)).DashboardId);
        // Loss of access on the next recheck must close the actual transport without a final hint.
        dashboard.Readable = false;
        subscriptions.DashboardChanged(9);
        await worker.FlushAsync(ct);
        await closed.Task.WaitAsync(TimeSpan.FromSeconds(5), ct);
        Assert.Equal(HubConnectionState.Disconnected, hub.State);
        Assert.Equal(1, Volatile.Read(ref deliveries));
        Assert.Empty(subscriptions.Current);
    }

    private sealed class DashboardProjection : HttpMessageHandler
    {
        public bool Readable { get; set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Assert.Equal("Bearer subscriber", request.Headers.Authorization?.ToString());
            Assert.Equal("/internal/v1/dashboards/9/asset-scope", request.RequestUri!.AbsolutePath);
            if (!Readable) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Forbidden));
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new DashboardAssetScope(9, []))
            });
        }
    }

    private sealed class TestUser(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var user = new ClaimsPrincipal(new ClaimsIdentity(
                [new Claim("sub", "42"), new Claim("exp", DateTimeOffset.UtcNow.AddHours(1).ToUnixTimeSeconds().ToString())], Scheme.Name));
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(user, Scheme.Name)));
        }
    }

    private sealed class ServiceToken : IPlatformServiceTokenProvider
    {
        public Task<string> GetAccessTokenAsync(CancellationToken cancellationToken) => Task.FromResult("test-service");
    }

    [Fact]
    public async Task ServiceBecomesReadyWithLocalDbAndRequiresAuthenticationForHazardReads()
    {
        var ct = TestContext.Current.CancellationToken;
        var connection = $"Server=(localdb)\\MSSQLLocalDB;Database=EarlyWarning_Host_{Guid.NewGuid():N};Integrated Security=true;";
        var options = new DbContextOptionsBuilder<EarlyWarningDbContext>().UseSqlServer(connection).Options;
        await using var database = new EarlyWarningDbContext(options);
        try
        {
            await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            {
                builder.UseEnvironment("Test");
                builder.ConfigureAppConfiguration((_, config) =>
                    config.AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:EarlyWarning"] = connection }));
                // Keep HTTP and hub tests independent of a running RabbitMQ broker.
                builder.ConfigureTestServices(services =>
                {
                    services.RemoveAll<IHostedService>();
                });
            });
            using var client = factory.CreateClient();
            await using var scope = factory.Services.CreateAsyncScope();
            var services = scope.ServiceProvider;
            Assert.Same(services.GetRequiredService<HazardSubscriptions>(),
                services.GetRequiredService<IHazardChangeNotifier>());
            // Test skips the transport. Resolve the real consumer's dependencies
            // from this same host so a missing notifier registration fails here.
            Assert.NotNull(ActivatorUtilities.CreateInstance<HazardChangedConsumer>(services));
            Assert.Same(services.GetRequiredService<HazardSubscriptions>(),
                services.GetRequiredService<IDashboardScopeChangeNotifier>());
            Assert.NotNull(ActivatorUtilities.CreateInstance<DashboardAssetScopeChangedConsumer>(services));
            Assert.NotNull(services.GetRequiredService<IDashboardAssetSource>());
            using var ready = await client.GetAsync("/health/ready", ct);
            Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
            Assert.Equal("Degraded", await client.GetStringAsync("/health/notifications", ct));

            using var unauthorized = await client.GetAsync($"/api/v1/early-warning/screens/{Guid.NewGuid():D}/hazards", ct);
            Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
            using var dashboard = await client.GetAsync("/api/v1/early-warning/dashboards/9/hazards", ct);
            Assert.Equal(HttpStatusCode.Unauthorized, dashboard.StatusCode);
            using var history = await client.GetAsync($"/api/v1/early-warning/dashboards/9/hazards/{Guid.NewGuid():D}/events", ct);
            Assert.Equal(HttpStatusCode.Unauthorized, history.StatusCode);

            // The cockpit hub is a user channel: an anonymous negotiate is refused.
            using var negotiate = new HttpRequestMessage(HttpMethod.Post, "/api/v1/early-warning/hubs/hazards/negotiate");
            using var anonymousHub = await client.SendAsync(negotiate, ct);
            Assert.Equal(HttpStatusCode.Unauthorized, anonymousHub.StatusCode);
        }
        finally
        {
            await database.Database.EnsureDeletedAsync(CancellationToken.None);
        }
    }
}
