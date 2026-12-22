using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using EarlyWarning.Application;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.IdentityModel.Tokens;
using Platform.Core.Authorization;
using Platform.Core.Licensing.Client;

namespace EarlyWarning.Api;

/// <summary>
/// One active screen version or published dashboard per connection. The server
/// resolves the authorized assets and only sends a hint to read the source again.
/// </summary>
public sealed class HazardsHub(
    CockpitQueries queries,
    ICurrentAuthorizationContextAccessor authorizationContext,
    HazardSubscriptions subscriptions) : Hub
{
    public const string Path = "/api/v1/early-warning/hubs/hazards";
    public const string ChangedEvent = "ScreenHazardsChanged";
    public const string DashboardChangedEvent = "DashboardHazardsChanged";

    /// <summary>Authorizes the caller for the screen version and registers the connection for its changes.</summary>
    [Authorize(Policy = ScreenAccess.UserPolicy)]
    public Task SubscribeScreen(Guid screenId, int version) =>
        SubscribeAsync(screenId, version, null, async ct => (await queries.SceneAssetsAsync(screenId, version, null, ct)).Keys.ToArray());

    [Authorize(Policy = ScreenAccess.UserPolicy)]
    public Task SubscribeDashboard(int dashboardId, [Microsoft.AspNetCore.Mvc.FromServices] DashboardHazardQueries dashboards) =>
        SubscribeAsync(Guid.Empty, 0, dashboardId, ct => dashboards.SubscriptionAssetsAsync(dashboardId, ct));

    private async Task SubscribeAsync(Guid screenId, int version, int? dashboardId,
        Func<CancellationToken, Task<IReadOnlyCollection<int>>> readAssets)
    {
        var principal = Context.User;
        if (principal?.TryGetPlatformUserId() is not { } userId || principal.HasClaim("service_principal", "true"))
            throw new HubException("A platform user session is required.");
        var authorization = ConnectionAuthorization(principal, userId);
        // The connection is closed when its token expires and authorizes again on reconnect.
        var expiresAt = ReadTokenExpiry(principal, authorization.JwtToken)
            ?? throw new HubException("The access token carries no expiry.");

        IReadOnlyCollection<int> assets;
        var previous = CurrentAuthorizationContextAccessor.Current;
        try
        {
            CurrentAuthorizationContextAccessor.Current = authorization;
            assets = await readAssets(Context.ConnectionAborted);
        }
        catch (EarlyWarningException error)
        {
            // The stable code lets the client tell a stale version from withdrawn access.
            throw new HubException(error.Code, error);
        }
        finally
        {
            CurrentAuthorizationContextAccessor.Current = previous;
        }

        // SignalR disposes the hub after each invocation. Only the connection
        // context lives long enough for the worker's expiry/revocation callback.
        var caller = Context;
        caller.ConnectionAborted.ThrowIfCancellationRequested();
        try
        {
            subscriptions.Add(new HazardSubscription
            {
                ConnectionId = caller.ConnectionId,
                UserId = userId,
                ScreenId = screenId,
                Version = version,
                DashboardId = dashboardId,
                Assets = assets,
                Authorization = authorization,
                ExpiresAt = expiresAt,
                CloseAsync = () =>
                {
                    caller.Abort();
                    return Task.CompletedTask;
                },
            });
        }
        catch (InvalidOperationException error)
        {
            throw new HubException("Hazard subscriptions are at capacity.", error);
        }
    }

    // Long polling may dispatch a hub invocation after the HTTP request has ended.
    // Resolve the token from the authenticated connection, using the same query
    // precedence as the platform's real-time JWT handler. Never accept a method argument.
    private CurrentAuthorizationContext ConnectionAuthorization(ClaimsPrincipal principal, int userId)
    {
        var request = Context.GetHttpContext()?.Request;
        var token = request?.Query["access_token"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(token) &&
            AuthenticationHeaderValue.TryParse(request?.Headers.Authorization.ToString(), out var header) &&
            string.Equals(header.Scheme, "Bearer", StringComparison.OrdinalIgnoreCase))
            token = header.Parameter;
        var current = authorizationContext.GetCurrent();
        if (string.IsNullOrWhiteSpace(token) && current.UserId == userId) token = current.JwtToken;
        if (string.IsNullOrWhiteSpace(token)) throw new HubException("A user access token is required.");
        return new CurrentAuthorizationContext
        {
            UserId = userId,
            JwtToken = token,
            SessionVersion = principal.FindFirst(PlatformClaimTypes.SessionVersion)?.Value,
            CorrelationId = current.CorrelationId
        };
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        subscriptions.Remove(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }

    /// <summary>
    /// The token's expiry, from its claim or straight from its payload when the
    /// handler mapped the claim away. Null when neither carries one.
    /// </summary>
    internal static DateTimeOffset? ReadTokenExpiry(ClaimsPrincipal principal, string? accessToken)
    {
        if (long.TryParse(principal.FindFirst("exp")?.Value, out var claimSeconds))
            return DateTimeOffset.FromUnixTimeSeconds(claimSeconds);
        if (accessToken?.Split('.') is not { Length: 3 } segments) return null;
        try
        {
            using var payload = JsonDocument.Parse(Base64UrlEncoder.Decode(segments[1]));
            return payload.RootElement.TryGetProperty("exp", out var expiry) && expiry.TryGetInt64(out var payloadSeconds)
                ? DateTimeOffset.FromUnixTimeSeconds(payloadSeconds)
                : null;
        }
        catch (Exception error) when (error is FormatException or JsonException)
        {
            // A token the handler already accepted is not expected to fail here; nothing to close on.
            return null;
        }
    }
}

/// <summary>Runs the same read gates as REST under the subscriber's own authorization context.</summary>
internal sealed class HazardSubscriptionCheck(IServiceScopeFactory scopes, ModuleLicenseState license) : IHazardSubscriptionCheck
{
    public bool HasModuleAccess => license.HasEarlyWarningAccess();

    public async Task<IReadOnlyCollection<int>> ReadDashboardAssetsAsync(int dashboardId, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<DashboardHazardQueries>().SubscriptionAssetsAsync(dashboardId, ct);
    }

    public async Task<int?> ActiveReadableVersionAsync(Guid screenId, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var screen = (await scope.ServiceProvider.GetRequiredService<ScreenService>()
            .RequireAsync(screenId, edit: false, ct)).Screen;
        return screen.ActiveVersion;
    }
}
