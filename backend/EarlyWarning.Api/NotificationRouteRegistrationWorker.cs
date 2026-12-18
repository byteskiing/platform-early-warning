using System.Net.Http.Json;
using Platform.Core.Authorization;
using Platform.Notification.Contracts;

namespace EarlyWarning.Api;

/// <summary>
/// Idempotently registers the <c>hazard-triggered-to-early-warning</c> route on
/// startup so platform notifications deliver hazard triggers to authorized
/// Early Warning screen readers without coupling FloatAssistant to EarlyWarning.
/// </summary>
public sealed class NotificationRouteRegistrationWorker(
    IHttpClientFactory httpClientFactory,
    IHostEnvironment environment,
    ILogger<NotificationRouteRegistrationWorker> logger) : BackgroundService
{
    public const string ClientName = "Notification";
    public const string TargetModuleKey = "early-warning";
    public const string RouteKey = "hazard-triggered-to-early-warning";
    public const string HazardTriggeredTopicKey = "float-assistant.hazard.triggered";

    private static readonly TimeSpan[] RetryDelays =
    [
        TimeSpan.FromSeconds(2),
        TimeSpan.FromSeconds(4),
        TimeSpan.FromSeconds(8),
        TimeSpan.FromSeconds(16),
        TimeSpan.FromSeconds(30)
    ];

    internal static RegisterNotificationRoutesRequest BuildRequest() =>
        new([
            new NotificationRouteRegistrationDto(
                RouteKey: RouteKey,
                TopicKey: HazardTriggeredTopicKey,
                AudienceMode: NotificationAudienceMode.PermissionAndScope,
                RequiredPermission: new NotificationPermissionTupleDto(
                    ScreenAccess.Application,
                    ScreenAccess.Resource,
                    AuthorizationActions.Read),
                ActionRouteTemplate: "/early-warning/locate?assetId={assetId}&hazardId={hazardId}",
                RateLimitWindowSeconds: 60,
                RateLimitMaxCount: 20)
        ]);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (environment.IsEnvironment("Test"))
            return;

        await RegisterOnceWithRetriesAsync(stoppingToken);
    }

    internal async Task<bool> RegisterOnceWithRetriesAsync(CancellationToken ct)
    {
        var payload = BuildRequest();
        var client = httpClientFactory.CreateClient(ClientName);

        for (var attempt = 0; attempt <= RetryDelays.Length && !ct.IsCancellationRequested; attempt++)
        {
            try
            {
                using var response = await client.PutAsJsonAsync(
                    $"/api/v1/notifications/routes/by-target/{TargetModuleKey}",
                    payload,
                    ct);
                if (response.IsSuccessStatusCode)
                {
                    logger.LogInformation("Registered notification route {RouteKey}.", RouteKey);
                    return true;
                }

                logger.LogWarning(
                    "Notification route registration returned {StatusCode} (attempt {Attempt}).",
                    (int)response.StatusCode, attempt + 1);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                return false;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Failed to register notification route (attempt {Attempt}).", attempt + 1);
            }

            if (attempt < RetryDelays.Length)
            {
                try
                {
                    await Task.Delay(RetryDelays[attempt], ct);
                }
                catch (OperationCanceledException)
                {
                    return false;
                }
            }
        }

        return false;
    }
}
