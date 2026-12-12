using EarlyWarning.Api;
using EarlyWarning.Application;
using EarlyWarning.Infrastructure.Sources;
using System.Net;
using System.Security.Claims;
using System.Text.Encodings.Web;
using EarlyWarning.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Platform.Core.Authorization;
using Platform.Core.Licensing;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Integration")]
public sealed class ApiHostTests
{
    [Fact]
    public async Task User_routes_and_negotiate_reject_loss_of_Smart_Nav_and_recover_under_the_same_revision()
    {
        var ct = TestContext.Current.CancellationToken;
        var connection = $"Server=(localdb)\\MSSQLLocalDB;Database=EarlyWarning_Access_{Guid.NewGuid():N};Integrated Security=true;";
        var options = new DbContextOptionsBuilder<EarlyWarningDbContext>().UseSqlServer(connection).Options;
        await using var database = new EarlyWarningDbContext(options);
        using var projection = new LicenseProjectionHandler();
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
                });
            });
            using var client = factory.CreateClient();
            var license = factory.Services.GetRequiredService<ModuleLicenseState>();
            const string negotiate = "/api/v1/early-warning/hubs/hazards/negotiate?negotiateVersion=1";
            await license.RefreshAsync(ct);
            Assert.True(projection.UsedServiceToken);
            Assert.Equal("/api/gateway/licensing/early-warning/entitlement", projection.Path);
            using var accepted = await client.PostAsync(negotiate, null, ct);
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

    private sealed class TestUser(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var user = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", "42")], Scheme.Name));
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
            using var ready = await client.GetAsync("/health/ready", ct);
            Assert.Equal(HttpStatusCode.OK, ready.StatusCode);

            using var unauthorized = await client.GetAsync($"/api/v1/early-warning/screens/{Guid.NewGuid():D}/hazards", ct);
            Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);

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
