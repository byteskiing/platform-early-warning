using System.Collections.Concurrent;
using EarlyWarning.Application;
using Microsoft.AspNetCore.SignalR;
using Platform.Core.Authorization;

namespace EarlyWarning.Api;

/// <summary>Tells one connection to read its subscribed screen version again; it carries no hazard state.</summary>
public sealed record ScreenHazardsChanged(Guid ScreenId, int Version);

/// <summary>Delivers one notification to one hub connection.</summary>
public interface IHazardNotificationSender
{
    Task SendAsync(string connectionId, ScreenHazardsChanged notification, CancellationToken ct);
}

/// <summary>One connection's subscription to a single active screen version.</summary>
public sealed class HazardSubscription
{
    public required string ConnectionId { get; init; }
    public required int UserId { get; init; }
    public required Guid ScreenId { get; init; }
    public required int Version { get; init; }
    public required IReadOnlyCollection<int> Assets { get; init; }
    /// <summary>The subscriber's own authorization, replayed for the check before each notification.</summary>
    public required CurrentAuthorizationContext Authorization { get; init; }
    public required DateTimeOffset ExpiresAt { get; init; }
    /// <summary>Closes the hub connection so the client reconnects and authorizes again.</summary>
    public required Func<Task> CloseAsync { get; init; }
}

/// <summary>Every subscription to one screen version; they all show the same scene assets.</summary>
public sealed class HazardWatch
{
    internal HazardWatch(Guid screenId, int version)
    {
        ScreenId = screenId;
        Version = version;
    }

    public Guid ScreenId { get; }
    public int Version { get; }
    public HashSet<int> Assets { get; } = [];
    public ConcurrentDictionary<string, HazardSubscription> Subscriptions { get; } = new();
}

/// <summary>
/// The live hazard subscriptions, indexed by screen version. It only matches
/// announced assets against subscribed screens; the notification worker
/// re-checks every subscriber before anything is sent.
/// </summary>
public sealed class HazardSubscriptions : IHazardChangeNotifier
{
    private const int DefaultMaximumSubscriptions = 2000;
    // Pending work is one entry per screen version, so the merge state stays bounded.
    private const int MaximumPendingScreens = 4096;
    private readonly ConcurrentDictionary<(Guid ScreenId, int Version), HazardWatch> watches = new();
    private readonly ConcurrentDictionary<string, HazardSubscription> byConnection = new();
    private readonly ConcurrentDictionary<(Guid ScreenId, int Version), byte> pending = new();
    private readonly SemaphoreSlim signal = new(0, int.MaxValue);
    private readonly object gate = new();
    private readonly int maximumSubscriptions;

    public HazardSubscriptions(IConfiguration configuration)
        : this(configuration.GetValue("HazardNotifications:MaximumSubscriptions", DefaultMaximumSubscriptions))
    {
    }

    public HazardSubscriptions(int maximumSubscriptions) => this.maximumSubscriptions = maximumSubscriptions;

    public int Count
    {
        get
        {
            lock (gate) return byConnection.Count;
        }
    }

    public IReadOnlyList<HazardWatch> Current => watches.Values.ToArray();

    /// <summary>Subscribes a connection to one screen version, replacing its previous subscription.</summary>
    public void Add(HazardSubscription subscription)
    {
        lock (gate)
        {
            if (byConnection.TryGetValue(subscription.ConnectionId, out var previous))
                RemoveUnderLock(previous);
            else if (byConnection.Count >= maximumSubscriptions)
                throw new InvalidOperationException("Hazard subscriptions are at capacity.");
            var watch = watches.GetOrAdd((subscription.ScreenId, subscription.Version),
                key => new HazardWatch(key.ScreenId, key.Version));
            watch.Assets.UnionWith(subscription.Assets);
            watch.Subscriptions[subscription.ConnectionId] = subscription;
            byConnection[subscription.ConnectionId] = subscription;
        }
    }

    public void Remove(string connectionId)
    {
        lock (gate)
        {
            if (byConnection.TryGetValue(connectionId, out var subscription))
                RemoveUnderLock(subscription);
        }
    }

    private void RemoveUnderLock(HazardSubscription subscription)
    {
        byConnection.TryRemove(subscription.ConnectionId, out _);
        var key = (subscription.ScreenId, subscription.Version);
        if (watches.TryGetValue(key, out var watch) && watch.Subscriptions.TryRemove(subscription.ConnectionId, out _) &&
            watch.Subscriptions.IsEmpty)
            watches.TryRemove(key, out _);
    }

    public void Changed(IReadOnlyCollection<int> assetIds)
    {
        var announced = false;
        foreach (var watch in watches.Values)
        {
            if (!watch.Assets.Overlaps(assetIds)) continue;
            var key = (watch.ScreenId, watch.Version);
            if (pending.ContainsKey(key) || pending.Count >= MaximumPendingScreens) continue;
            announced |= pending.TryAdd(key, 0);
        }
        if (announced) signal.Release();
    }

    /// <summary>Waits for an announced screen; the coalesce delay lets a burst of changes merge into one flush.</summary>
    public async Task WaitAsync(TimeSpan coalesce, TimeProvider clock, CancellationToken ct)
    {
        await signal.WaitAsync(ct);
        try
        {
            await Task.Delay(coalesce, clock, ct);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            // The delay itself was cancelled; the pending screens still flush.
        }
    }

    /// <summary>Takes every announced screen version for one flush. A change arriving during the flush is announced again.</summary>
    public IReadOnlyList<HazardWatch> TakePending()
    {
        var due = new List<HazardWatch>();
        foreach (var key in pending.Keys)
        {
            if (!pending.TryRemove(key, out _)) continue;
            if (watches.TryGetValue(key, out var watch) && !watch.Subscriptions.IsEmpty)
                due.Add(watch);
        }
        return due;
    }
}

internal sealed class SignalRHazardNotificationSender(IHubContext<HazardsHub> hub) : IHazardNotificationSender
{
    public Task SendAsync(string connectionId, ScreenHazardsChanged notification, CancellationToken ct) =>
        hub.Clients.Client(connectionId).SendAsync(HazardsHub.ChangedEvent, notification, ct);
}
