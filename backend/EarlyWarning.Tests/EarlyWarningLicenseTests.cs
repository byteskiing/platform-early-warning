using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using EarlyWarning.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Platform.Core.Licensing.Client;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Unit")]
public sealed class EarlyWarningLicenseTests
{
    [Fact]
    public async Task Cockpit_user_policy_requires_a_fresh_service_projection_and_an_authenticated_user()
    {
        var clock = new Clock();
        using var projection = new LicenseProjectionHandler();
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<TimeProvider>(clock);
        services.AddSingleton<IHttpClientFactory>(projection);
        services.AddEarlyWarningLicense(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ServiceDiscovery:GatewayUrl"] = "https://center:8443"
        }).Build());
        await using var provider = services.BuildServiceProvider();
        var state = provider.GetRequiredService<ModuleLicenseState>();
        var policy = provider.GetRequiredService<IAuthorizationService>();
        var user = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", "42")], "Bearer"));
        var service = new ClaimsPrincipal(new ClaimsIdentity([
            new Claim("sub", "42"), new Claim("service_principal", "true")], "Bearer"));
        async Task<bool> Allowed(ClaimsPrincipal principal) =>
            (await policy.AuthorizeAsync(principal, null, ScreenAccess.UserPolicy)).Succeeded;
        var ct = TestContext.Current.CancellationToken;

        var subscriptions = new HazardSubscriptionCheck(provider.GetRequiredService<IServiceScopeFactory>(), state);
        Assert.False(await Allowed(user));
        foreach (var quantities in new Dictionary<string, int>[]
        {
            new(), new() { ["float-assistant"] = 1 }, new() { ["early-warning"] = 0 }, new() { ["early-warning"] = 2 }
        })
        {
            projection.Quantities = quantities;
            await state.RefreshAsync(ct);
            Assert.False(await Allowed(user));
            Assert.False(subscriptions.HasModuleAccess);
        }
        projection.Quantities = new() { ["early-warning"] = 1 };
        await state.RefreshAsync(ct);
        Assert.True(subscriptions.HasModuleAccess);
        Assert.Equal("/api/gateway/licensing/early-warning/entitlement", projection.Path);
        Assert.True(await Allowed(user));
        Assert.False(await Allowed(service));
        Assert.False(await Allowed(new ClaimsPrincipal(new ClaimsIdentity())));
        clock.Advance(TimeSpan.FromSeconds(15));
        Assert.False(subscriptions.HasModuleAccess);
        Assert.False(await Allowed(user));
        await state.RefreshAsync(ct);
        Assert.True(await Allowed(user));
        projection.Status = HttpStatusCode.Forbidden;
        await state.RefreshAsync(ct);
        Assert.False(await Allowed(user));
        projection.Status = HttpStatusCode.OK;
        await state.RefreshAsync(ct);
        Assert.True(await Allowed(user));
        projection.Status = HttpStatusCode.ServiceUnavailable;
        clock.Advance(TimeSpan.FromSeconds(5));
        await state.RefreshAsync(ct);
        Assert.True(await Allowed(user));
        Assert.True(subscriptions.HasModuleAccess);
        clock.Advance(TimeSpan.FromSeconds(10));
        await state.RefreshAsync(ct);
        Assert.False(await Allowed(user));
        Assert.False(subscriptions.HasModuleAccess);
    }

    private sealed class Clock : TimeProvider
    {
        private long timestamp;
        public override long TimestampFrequency => TimeSpan.TicksPerSecond;
        public override long GetTimestamp() => timestamp;
        public void Advance(TimeSpan elapsed) => timestamp += elapsed.Ticks;
    }
}

internal sealed class LicenseProjectionHandler : HttpMessageHandler, IHttpClientFactory
{
    public string? Path { get; private set; }
    public bool UsedServiceToken { get; private set; }
    public Dictionary<string, int> Quantities { get; set; } = new() { ["early-warning"] = 1 };
    public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;
    public HttpClient CreateClient(string name) =>
        new(this, disposeHandler: false) { BaseAddress = new Uri("https://center:8443") };

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        Path = request.RequestUri!.AbsolutePath;
        UsedServiceToken = request.Headers.Authorization?.ToString() == "Bearer test-service";
        return Task.FromResult(new HttpResponseMessage(Status)
        {
            Content = JsonContent.Create(new ModuleLicenseEntitlement(7, null, Quantities))
        });
    }
}
