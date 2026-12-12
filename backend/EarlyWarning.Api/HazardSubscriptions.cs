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

/// <summary>Connections share a screen version but may have different visible scene assets.</summary>
public sealed class HazardWatch
{
    internal HazardWatch(Guid screenId, int version)
    {
        ScreenId = screenId;
        Version = version;
    }

    public Guid ScreenId { get; }
    public int Version { get; }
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
    private readonly ConcurrentDictionary<(Guid ScreenId, int Version), HazardWatch> watches = new();
    private readonly Dictionary<string, HazardSubscription> byConnection = new();
    private readonly Dictionary<int, HashSet<HazardSubscription>> byAsset = new();
    // A connection has one subscription and at most one pending refresh.
    private readonly HashSet<HazardSubscription> pending = [];
    private readonly SemaphoreSlim signal = new(0, 1);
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
            foreach (var asset in subscription.Assets)
            {
                if (!byAsset.TryGetValue(asset, out var subscribers))
                    byAsset[asset] = subscribers = [];
                subscribers.Add(subscription);
            }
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

    internal bool RemoveIfCurrent(HazardSubscription subscription)
    {
        lock (gate)
        {
            if (!ReferenceEquals(byConnection.GetValueOrDefault(subscription.ConnectionId), subscription)) return false;
            RemoveUnderLock(subscription);
            return true;
        }
    }

    private void RemoveUnderLock(HazardSubscription subscription)
    {
        byConnection.Remove(subscription.ConnectionId);
        pending.Remove(subscription);
        foreach (var asset in subscription.Assets)
        {
            if (byAsset.TryGetValue(asset, out var subscribers) && subscribers.Remove(subscription) && subscribers.Count == 0)
                byAsset.Remove(asset);
        }
        var key = (subscription.ScreenId, subscription.Version);
        if (watches.TryGetValue(key, out var watch) && watch.Subscriptions.TryRemove(subscription.ConnectionId, out _) &&
            watch.Subscriptions.IsEmpty)
            watches.TryRemove(key, out _);
    }

    public void Changed(IReadOnlyCollection<int> assetIds)
    {
        lock (gate)
        {
            var wasEmpty = pending.Count == 0;
            foreach (var asset in assetIds)
                if (byAsset.TryGetValue(asset, out var subscribers))
                    pending.UnionWith(subscribers);
            if (wasEmpty && pending.Count > 0 && signal.CurrentCount == 0) signal.Release();
        }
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

    /// <summary>Only the connections that matched the announcement at that time are eligible.</summary>
    internal IReadOnlyList<(HazardWatch Watch, HazardSubscription Subscription)> TakePending()
    {
        lock (gate)
        {
            var due = pending.Select(s => (watches[(s.ScreenId, s.Version)], s)).ToArray();
            pending.Clear();
            return due;
        }
    }
}

internal sealed class SignalRHazardNotificationSender(IHubContext<HazardsHub> hub) : IHazardNotificationSender
{
    public Task SendAsync(string connectionId, ScreenHazardsChanged notification, CancellationToken ct) =>
        hub.Clients.Client(connectionId).SendAsync(HazardsHub.ChangedEvent, notification, ct);
}
