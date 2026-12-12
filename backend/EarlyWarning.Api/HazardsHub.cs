using System.Security.Claims;
using System.Text.Json;
using EarlyWarning.Application;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.IdentityModel.Tokens;
using Platform.Core.Authorization;
using Platform.Core.Licensing;

namespace EarlyWarning.Api;

/// <summary>
/// The cockpit's live hazard channel. The browser subscribes to one active
/// screen version; the server resolves the authorized scene assets itself and
/// later only tells the connection to read that same version again.
/// </summary>
public sealed class HazardsHub(
    CockpitQueries queries,
    ICurrentAuthorizationContextAccessor authorizationContext,
    HazardSubscriptions subscriptions) : Hub
{
    public const string Path = "/api/v1/early-warning/hubs/hazards";
    public const string ChangedEvent = "ScreenHazardsChanged";

    /// <summary>Authorizes the caller for the screen version and registers the connection for its changes.</summary>
    [Authorize(Policy = ScreenAccess.UserPolicy)]
    public async Task SubscribeScreen(Guid screenId, int version)
    {
        var principal = Context.User;
        if (principal?.TryGetPlatformUserId() is not { } userId || principal.HasClaim("service_principal", "true"))
            throw new HubException("A platform user session is required.");
        // The connection is closed when its token expires and authorizes again on reconnect.
        var expiresAt = ReadTokenExpiry(principal, authorizationContext.GetCurrent().JwtToken)
            ?? throw new HubException("The access token carries no expiry.");

        IReadOnlyDictionary<int, string> sceneAssets;
        try
        {
            // The same gate as the REST reads: screen access, the active version, its scene assets.
            sceneAssets = await queries.SceneAssetsAsync(screenId, version, null, Context.ConnectionAborted);
        }
        catch (EarlyWarningException error)
        {
            // The stable code lets the client tell a stale version from withdrawn access.
            throw new HubException(error.Code, error);
        }

        // SignalR disposes the hub after each invocation. Only the connection
        // context lives long enough for the worker's expiry/revocation callback.
        var caller = Context;
        try
        {
            subscriptions.Add(new HazardSubscription
            {
                ConnectionId = caller.ConnectionId,
                UserId = userId,
                ScreenId = screenId,
                Version = version,
                Assets = sceneAssets.Keys.ToArray(),
                Authorization = authorizationContext.GetCurrent(),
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

/// <summary>Runs the screen's read gate under whichever authorization context the caller set.</summary>
internal sealed class ScreenSubscriptionCheck(IServiceScopeFactory scopes, ModuleLicenseState license) : IHazardSubscriptionCheck
{
    public bool HasModuleAccess => license.Entitlement is not null;

    public async Task<int?> ActiveReadableVersionAsync(Guid screenId, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var screen = (await scope.ServiceProvider.GetRequiredService<ScreenService>()
            .RequireAsync(screenId, edit: false, ct)).Screen;
        return screen.ActiveVersion;
    }
}
