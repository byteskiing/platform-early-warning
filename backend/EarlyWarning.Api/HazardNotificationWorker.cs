using EarlyWarning.Application;
using Platform.Core.Authorization;

namespace EarlyWarning.Api;

/// <summary>
/// Tells subscribed connections to read their screen version again. Every
/// notification is preceded by a fresh check of the subscriber's own access. A
/// subscription that lost access, subscribed a version that is no longer
/// active, or outlived its token is removed and its connection closed; the
/// client then reconnects and authorizes again.
/// </summary>
public sealed class HazardNotificationWorker(
    HazardSubscriptions subscriptions,
    IHazardSubscriptionCheck check,
    IHazardNotificationSender sender,
    TimeProvider clock,
    ILogger<HazardNotificationWorker> logger) : BackgroundService
{
    internal static readonly TimeSpan CoalesceWindow = TimeSpan.FromMilliseconds(200);
    internal static readonly TimeSpan SweepInterval = TimeSpan.FromSeconds(15);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var sweep = new PeriodicTimer(SweepInterval, clock);
        var sweeping = sweep.WaitForNextTickAsync(stoppingToken).AsTask();
        // One announced-waiter lives across sweep ticks: replacing it would let a release
        // wake the abandoned one and the announced screens would never flush.
        var announced = subscriptions.WaitAsync(CoalesceWindow, clock, stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            if (await Task.WhenAny(announced, sweeping) == sweeping)
            {
                try
                {
                    await sweeping;
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                sweeping = sweep.WaitForNextTickAsync(stoppingToken).AsTask();
                await GuardAsync(ExpireAsync(stoppingToken));
                continue;
            }
            try
            {
                await announced;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            await GuardAsync(FlushAsync(stoppingToken));
            announced = subscriptions.WaitAsync(CoalesceWindow, clock, stoppingToken);
        }
    }

    /// <summary>Notifies every announced screen version. A change arriving meanwhile is announced again.</summary>
    internal async Task FlushAsync(CancellationToken ct)
    {
        foreach (var watch in subscriptions.TakePending())
            await GuardAsync(NotifyAsync(watch, ct));
    }

    /// <summary>Closes subscriptions whose token expired; a connection never outlives the token it was authorized with.</summary>
    internal async Task ExpireAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        foreach (var subscription in subscriptions.Current.SelectMany(watch => watch.Subscriptions.Values)
                     .Where(item => item.ExpiresAt <= now).ToArray())
            await GuardAsync(CloseAsync(subscription));
    }

    private async Task NotifyAsync(HazardWatch watch, CancellationToken ct)
    {
        // One user with several connections is checked once and told on each of them.
        var verdicts = new Dictionary<int, Verdict>();
        foreach (var subscription in watch.Subscriptions.Values.ToArray())
        {
            if (subscription.ExpiresAt <= clock.GetUtcNow())
            {
                await CloseAsync(subscription);
                continue;
            }
            if (!verdicts.TryGetValue(subscription.UserId, out var verdict))
                verdicts[subscription.UserId] = verdict = await CheckAsync(watch, subscription, ct);

            // The connection may have re-subscribed elsewhere while it was being checked.
            if (!watch.Subscriptions.TryGetValue(subscription.ConnectionId, out var current) ||
                !ReferenceEquals(current, subscription))
                continue;
            switch (verdict)
            {
                case Verdict.Allowed:
                    await sender.SendAsync(subscription.ConnectionId,
                        new ScreenHazardsChanged(watch.ScreenId, watch.Version), ct);
                    break;
                case Verdict.Withdrawn:
                    await CloseAsync(subscription);
                    break;
            }
        }
    }

    private async Task<Verdict> CheckAsync(HazardWatch watch, HazardSubscription subscription, CancellationToken ct)
    {
        var previous = CurrentAuthorizationContextAccessor.Current;
        try
        {
            // Replays the subscriber's own authorization; nothing is sent on any other authority.
            CurrentAuthorizationContextAccessor.Current = subscription.Authorization;
            var version = await check.ActiveReadableVersionAsync(watch.ScreenId, ct);
            return version == watch.Version ? Verdict.Allowed : Verdict.Withdrawn;
        }
        catch (EarlyWarningException error) when (error.StatusCode is 401 or 403 or 404)
        {
            return Verdict.Withdrawn;
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            // The authorization path itself is unavailable: nothing is sent now and the
            // subscription stays; the next announcement checks again.
            logger.LogWarning(exception,
                "Could not re-check the hazard subscription of screen {ScreenId} for user {UserId}.",
                watch.ScreenId, subscription.UserId);
            return Verdict.Unverifiable;
        }
        finally
        {
            CurrentAuthorizationContextAccessor.Current = previous;
        }
    }

    private async Task CloseAsync(HazardSubscription subscription)
    {
        subscriptions.Remove(subscription.ConnectionId);
        await subscription.CloseAsync();
    }

    private async Task GuardAsync(Task operation)
    {
        try
        {
            await operation;
        }
        catch (OperationCanceledException)
        {
            // A connection or request that went away ends its own notification only.
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "A hazard notification could not be delivered; the periodic read still converges.");
        }
    }

    private enum Verdict
    {
        Allowed,
        Withdrawn,
        Unverifiable,
    }
}
