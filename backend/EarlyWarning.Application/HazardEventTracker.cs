using System.Collections.Concurrent;
using Platform.Shared.Events;

namespace EarlyWarning.Application;

/// <summary>
/// One observed equipment event edge for an asset, kept until the next
/// Float Assistant refresh proves the condition state otherwise.
/// </summary>
public sealed record HazardEventObservation(Guid HazardId, int AssetId, bool IsActive, DateTimeOffset ObservedAt);

/// <summary>
/// In-memory projection of the OPC equipment event stream. The RabbitMQ
/// consumer feeds edges in so the cockpit lights up without waiting for the
/// next Float Assistant poll; the poll stays authoritative and prunes stale
/// or unknown entries. Nothing is persisted — a restart simply falls back to
/// poll latency until the next edge arrives.
/// </summary>
public sealed class HazardEventTracker
{
    // Event journals replay stale edges after gateway restarts; edges older
    // than this are ignored because the poll refresh already covers them.
    private static readonly TimeSpan EdgeFreshness = TimeSpan.FromMinutes(5);

    private readonly TimeProvider clock;
    private readonly ConcurrentDictionary<Guid, HazardEventObservation> edges = new();

    public HazardEventTracker(TimeProvider clock) => this.clock = clock;

    /// <summary>Records one event edge; returns false for stale observations.</summary>
    public bool Observe(OpcEquipmentEventV2 message)
    {
        if (message.IsActive is not { } isActive)
            return false;
        var observedAt = message.ObservedAt;
        if (clock.GetUtcNow() - observedAt > EdgeFreshness)
            return false;
        var edge = new HazardEventObservation(message.EventId, message.AssetId, isActive, observedAt);
        edges.AddOrUpdate(message.EventId, edge, (_, _) => edge);
        return true;
    }

    /// <summary>
    /// Applies the freshest edge per hazard onto the upstream status picture.
    /// Edges only ever move a hazard ahead; the caller's upstream snapshot
    /// remains the source of truth for names, existence, and recovery.
    /// </summary>
    public void Apply(List<HazardStatus> items)
    {
        if (edges.IsEmpty || items.Count == 0)
            return;
        var now = clock.GetUtcNow();
        for (var index = 0; index < items.Count; index++)
        {
            var item = items[index];
            var edge = FindEdge(item.Id, now);
            if (edge is not null && edge.IsActive != (item.Status == "active"))
                items[index] = item with { Status = edge.IsActive ? "active" : "inactive" };
        }
    }

    /// <summary>Drops entries the upstream no longer reports or that aged out.</summary>
    public void Prune(IEnumerable<Guid> knownHazardIds)
    {
        var now = clock.GetUtcNow();
        var known = knownHazardIds.ToHashSet();
        foreach (var (eventId, edge) in edges)
        {
            if (!known.Contains(edge.HazardId) || now - edge.ObservedAt > EdgeFreshness)
                edges.TryRemove(eventId, out _);
        }
    }

    private HazardEventObservation? FindEdge(Guid hazardId, DateTimeOffset now)
    {
        HazardEventObservation? found = null;
        foreach (var edge in edges.Values)
        {
            if (edge.HazardId != hazardId || now - edge.ObservedAt > EdgeFreshness)
                continue;
            if (found is null || edge.ObservedAt > found.ObservedAt)
                found = edge;
        }
        return found;
    }
}
