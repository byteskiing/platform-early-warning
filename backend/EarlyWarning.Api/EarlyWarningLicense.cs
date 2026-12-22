using Microsoft.AspNetCore.Authorization;
using Platform.Core.Authorization;
using Platform.Core.Licensing.Client;

namespace EarlyWarning.Api;

internal static class EarlyWarningLicense
{
    internal const string ClientName = "EarlyWarningLicenseProjection";

    internal static bool HasEarlyWarningAccess(this ModuleLicenseState license) =>
        license.GetQuantity(PlatformLicenseCatalog.EarlyWarning) == 1;

    public static void AddEarlyWarningLicense(this IServiceCollection services, IConfiguration configuration)
    {
        if (!Uri.TryCreate(configuration["ServiceDiscovery:GatewayUrl"], UriKind.Absolute, out var gateway) ||
            gateway.Scheme != Uri.UriSchemeHttps || gateway.UserInfo.Length != 0 ||
            gateway.PathAndQuery != "/" || gateway.Fragment.Length != 0)
            throw new InvalidOperationException("ServiceDiscovery:GatewayUrl must be an HTTPS gateway origin.");

        services.AddHttpClient(ClientName, client =>
        {
            client.BaseAddress = gateway;
            client.Timeout = TimeSpan.FromSeconds(3);
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false })
            .UsePlatformServiceAuthentication();
        services.AddSingleton(provider => new ModuleLicenseState(
            provider.GetRequiredService<IHttpClientFactory>(), ClientName, PlatformLicenseCatalog.EarlyWarning,
            provider.GetRequiredService<TimeProvider>(), provider.GetRequiredService<ILogger<ModuleLicenseState>>()));
        services.AddHostedService(provider => provider.GetRequiredService<ModuleLicenseState>());

        services.AddAuthorization();
        services.AddOptions<AuthorizationOptions>().Configure<ModuleLicenseState>((options, license) =>
            options.AddPolicy(ScreenAccess.UserPolicy, policy => policy.RequireAuthenticatedUser()
                .RequireAssertion(context => license.HasEarlyWarningAccess() &&
                    context.User.TryGetPlatformUserId().HasValue && !context.User.HasClaim("service_principal", "true"))));
    }
}
