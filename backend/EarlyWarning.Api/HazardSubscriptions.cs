using System.Collections.Concurrent;
using EarlyWarning.Application;
using Microsoft.AspNetCore.SignalR;
using Platform.Core.Authorization;

namespace EarlyWarning.Api;

/// <summary>Tells one connection to read its subscribed screen version again; it carries no hazard state.</summary>
public sealed record ScreenHazardsChanged(Guid ScreenId, int Version);
public sealed record DashboardHazardsChanged(int DashboardId);

/// <summary>Delivers one notification to one hub connection.</summary>
public interface IHazardNotificationSender
{
    Task SendAsync(string connectionId, ScreenHazardsChanged notification, CancellationToken ct);
    Task SendAsync(string connectionId, DashboardHazardsChanged notification, CancellationToken ct);
}

internal readonly record struct HazardTarget(Guid ScreenId, int Version, int? DashboardId);

/// <summary>One connection's subscription to a dashboard or a single active screen version.</summary>
public sealed class HazardSubscription
{
    public required string ConnectionId { get; init; }
    public required int UserId { get; init; }
    public required Guid ScreenId { get; init; }
    public required int Version { get; init; }
    public int? DashboardId { get; init; }
    internal HazardTarget Target => new(ScreenId, Version, DashboardId);
    private IReadOnlyCollection<int> assets = [];
    public required IReadOnlyCollection<int> Assets { get => assets; init => assets = value; }
    internal void ReplaceAssets(IReadOnlySet<int> visible) => assets = visible;
    /// <summary>The subscriber's own authorization, replayed for the check before each notification.</summary>
    public required CurrentAuthorizationContext Authorization { get; init; }
    public required DateTimeOffset ExpiresAt { get; init; }
    /// <summary>Closes the hub connection so the client reconnects and authorizes again.</summary>
    public required Func<Task> CloseAsync { get; init; }
}

/// <summary>Connections watching the same publication may see different assets.</summary>
public sealed class HazardWatch
{
    internal HazardWatch(HazardTarget target)
    {
        ScreenId = target.ScreenId;
        Version = target.Version;
        DashboardId = target.DashboardId;
    }

    public Guid ScreenId { get; }
    public int Version { get; }
    public int? DashboardId { get; }
    public ConcurrentDictionary<string, HazardSubscription> Subscriptions { get; } = new();
}

/// <summary>
/// The live hazard subscriptions, indexed by screen version. It only matches
/// announced assets against subscribed screens; the notification worker
/// re-checks every subscriber before anything is sent.
/// </summary>
public sealed class HazardSubscriptions : IHazardChangeNotifier, IDashboardScopeChangeNotifier
{
    private const int DefaultMaximumSubscriptions = 2000;
    private readonly ConcurrentDictionary<HazardTarget, HazardWatch> watches = new();
    private readonly Dictionary<string, HazardSubscription> byConnection = new();
    private readonly Dictionary<int, HashSet<HazardSubscription>> byAsset = new();
    // A connection has one subscription and at most one pending refresh.
    private readonly Dictionary<HazardSubscription, PendingRefresh> pending = [];

    internal sealed class PendingRefresh
    {
        public HashSet<int> MatchedAssets { get; } = [];
        public bool Published { get; set; }
    }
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

    /// <summary>Replaces the connection's previous subscription, including any pending notification.</summary>
    public void Add(HazardSubscription subscription)
    {
        lock (gate)
        {
            if (byConnection.TryGetValue(subscription.ConnectionId, out var previous))
                RemoveUnderLock(previous);
            else if (byConnection.Count >= maximumSubscriptions)
                throw new InvalidOperationException("Hazard subscriptions are at capacity.");
            var watch = watches.GetOrAdd(subscription.Target, key => new HazardWatch(key));
            Index(subscription);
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
        Unindex(subscription);
        var key = subscription.Target;
        if (watches.TryGetValue(key, out var watch) && watch.Subscriptions.TryRemove(subscription.ConnectionId, out _) &&
            watch.Subscriptions.IsEmpty)
            watches.TryRemove(key, out _);
    }

    private void Index(HazardSubscription subscription)
    {
        foreach (var asset in subscription.Assets)
        {
            if (!byAsset.TryGetValue(asset, out var subscribers))
                byAsset[asset] = subscribers = [];
            subscribers.Add(subscription);
        }
    }

    private void Unindex(HazardSubscription subscription)
    {
        foreach (var asset in subscription.Assets)
            if (byAsset.TryGetValue(asset, out var subscribers) && subscribers.Remove(subscription) && subscribers.Count == 0)
                byAsset.Remove(asset);
    }

    // A previously matching hazard may now be outside this viewer's rights. Check the
    // exact set of triggering assets again before letting even a refresh hint through.
    internal bool RefreshDashboard(HazardSubscription subscription, IReadOnlySet<int> assets, PendingRefresh refresh)
    {
        lock (gate)
        {
            if (!ReferenceEquals(byConnection.GetValueOrDefault(subscription.ConnectionId), subscription)) return false;
            var changed = !assets.SetEquals(subscription.Assets);
            if (changed)
            {
                Unindex(subscription);
                subscription.ReplaceAssets(assets);
                Index(subscription);
            }
            return refresh.Published || refresh.MatchedAssets.Overlaps(assets) ||
                   (changed && refresh.MatchedAssets.Count == 0);
        }
    }

    private PendingRefresh Enqueue(HazardSubscription subscription)
    {
        if (pending.TryGetValue(subscription, out var refresh)) return refresh;
        pending[subscription] = refresh = new PendingRefresh();
        if (pending.Count == 1 && signal.CurrentCount == 0) signal.Release();
        return refresh;
    }

    public void DashboardChanged(int dashboardId)
    {
        lock (gate)
            if (watches.TryGetValue(new HazardTarget(Guid.Empty, 0, dashboardId), out var watch))
                foreach (var subscription in watch.Subscriptions.Values)
                    Enqueue(subscription).Published = true;
    }

    // Periodic reconciliation also reaches dashboards that were subscribed while their tree was empty.
    internal void RecheckDashboards()
    {
        lock (gate)
            foreach (var subscription in byConnection.Values)
                if (subscription.DashboardId.HasValue) Enqueue(subscription);
    }

    public void Changed(IReadOnlyCollection<int> assetIds)
    {
        lock (gate)
        {
            foreach (var asset in assetIds)
                if (byAsset.TryGetValue(asset, out var subscribers))
                    foreach (var subscription in subscribers)
                        Enqueue(subscription).MatchedAssets.Add(asset);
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
    internal IReadOnlyList<(HazardWatch Watch, HazardSubscription Subscription, PendingRefresh Refresh)> TakePending()
    {
        lock (gate)
        {
            var due = pending.Select(pair => (watches[pair.Key.Target], pair.Key, pair.Value)).ToArray();
            pending.Clear();
            return due;
        }
    }
}

internal sealed class SignalRHazardNotificationSender(IHubContext<HazardsHub> hub) : IHazardNotificationSender
{
    public Task SendAsync(string connectionId, ScreenHazardsChanged notification, CancellationToken ct) =>
        hub.Clients.Client(connectionId).SendAsync(HazardsHub.ChangedEvent, notification, ct);

    public Task SendAsync(string connectionId, DashboardHazardsChanged notification, CancellationToken ct) =>
        hub.Clients.Client(connectionId).SendAsync(HazardsHub.DashboardChangedEvent, notification, ct);
}
