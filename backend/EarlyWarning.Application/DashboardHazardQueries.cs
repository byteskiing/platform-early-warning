namespace EarlyWarning.Application;

public sealed record DashboardAssetScope(int DashboardId, IReadOnlyList<DashboardAssetNode> Nodes);
public sealed record DashboardAssetNode(string Id, string? ParentId, long? AssetId, string? ModelKey);

public interface IDashboardAssetSource
{
    Task<DashboardAssetScope> ReadAsync(int dashboardId, CancellationToken ct);
}

public sealed record DashboardHazardStatus(Guid Id, string AssetNodeId, string? ModelKey, int AssetId, string Name,
    string? Code, string? Description, string Status, DateTimeOffset? LastTriggeredAt, Guid? PlanId, string? PlanName,
    bool? LastTriggerUnstarted, string? LastTriggerSkipReason,
    string? PotentialRisk = null, string? MatchedCause = null,
    IReadOnlyList<HazardConsequence>? Consequences = null, IReadOnlyList<string>? Actions = null);
public sealed record DashboardHazardStatusResult(int DashboardId, IReadOnlyList<DashboardHazardStatus> Items,
    IReadOnlyList<SourceIssue> Issues);

/// <summary>Reads only assets explicitly bound on the published manual tree, under the current user's identity.</summary>
public sealed class DashboardHazardQueries(IDashboardAssetSource dashboards, IEquipmentCatalog equipment,
    IScreenAccess access, IHazardSource hazards)
{
    private sealed record Scope(Dictionary<int, DashboardAssetNode> Assets, List<SourceIssue> Issues);

    public async Task<IReadOnlyCollection<int>> SubscriptionAssetsAsync(int dashboardId, CancellationToken ct) =>
        (await ResolveAsync(dashboardId, null, ct)).Assets.Keys.ToArray();

    public async Task<DashboardHazardStatusResult> HazardsAsync(int dashboardId, string? assetNodeId, CancellationToken ct)
    {
        var scope = await ResolveAsync(dashboardId, assetNodeId, ct);
        var groups = await SourceReads.ByAssetAsync(scope.Assets.Keys, hazards.ListAsync, ct);
        var items = new List<DashboardHazardStatus>();
        var seen = new HashSet<Guid>();
        foreach (var (id, node) in scope.Assets)
        {
            var group = groups[id];
            if (group.Error is { } error) scope.Issues.Add(new(node.Id, error));
            foreach (var source in group.Items)
            {
                if (source.Id == Guid.Empty || source.AssetId != id || !seen.Add(source.Id)) continue;
                var status = HazardStatus.From(node.Id, source);
                items.Add(new(status.Id, node.Id, node.ModelKey, id, status.Name, status.Code, status.Description,
                    status.Status, status.LastTriggeredAt, status.PlanId, status.PlanName,
                    status.LastTriggerUnstarted, status.LastTriggerSkipReason,
                    status.PotentialRisk, status.MatchedCause, status.Consequences, status.Actions));
            }
        }
        if (scope.Assets.Count > 0)
            await VerifyAsync(scope, dashboardId, assetNodeId, ct);
        return new(dashboardId, items, scope.Issues);
    }

    public async Task<HazardEventPage> EventsAsync(int dashboardId, Guid hazardId, string? assetNodeId,
        string? cursor, int pageSize, CancellationToken ct)
    {
        if (hazardId == Guid.Empty || pageSize is < 1 or > 200 || cursor?.Length > 500)
            throw EarlyWarningException.Invalid("Use a hazard ID, a page size from 1 to 200 and a valid upstream cursor.");
        var scope = await ResolveAsync(dashboardId, assetNodeId, ct);
        if (scope.Assets.Count == 0) throw MissingHazard();
        var hazard = await hazards.GetAsync(hazardId, ct);
        if (hazard.Id != hazardId || !scope.Assets.ContainsKey(hazard.AssetId)) throw MissingHazard();
        // The owner checks the same asset again in the history query, including subsequent pages.
        var page = await hazards.GetEventsAsync(hazardId, hazard.AssetId, cursor, pageSize, ct);
        await VerifyAsync(scope, dashboardId, assetNodeId, ct);
        return page;
    }

    private static EarlyWarningException MissingHazard() =>
        EarlyWarningException.Missing("The hazard is unavailable for this dashboard selection.");

    private async Task VerifyAsync(Scope before, int dashboardId, string? assetNodeId, CancellationToken ct)
    {
        var current = await ResolveAsync(dashboardId, assetNodeId, ct);
        if (before.Assets.Count != current.Assets.Count ||
            before.Assets.Any(pair => current.Assets.GetValueOrDefault(pair.Key) != pair.Value))
            throw EarlyWarningException.Conflict("The dashboard asset scope changed. Reload and retry.");
    }

    private async Task<Scope> ResolveAsync(int dashboardId, string? assetNodeId, CancellationToken ct)
    {
        if (dashboardId <= 0) throw EarlyWarningException.Invalid("Use a positive dashboard ID.");
        if (access.UserId is not > 0) throw EarlyWarningException.Denied();
        var published = await dashboards.ReadAsync(dashboardId, ct);
        if (published.DashboardId != dashboardId || published.Nodes is null) throw InvalidTree();
        var bindings = SelectNodes(published.Nodes, assetNodeId).Where(n => n.AssetId.HasValue).ToArray();
        if (bindings.Length == 0) return new([], [new(assetNodeId ?? "dashboard", "unconfigured")]);

        // The Equipment catalog is filtered using the viewer's JWT. Descendants in Equipment
        // are never inferred from a parent binding on the dashboard.
        var visible = (await equipment.GetAssetsAsync(ct)).ToDictionary(asset => asset.Id);
        var permissions = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        var scope = new Scope([], []);
        foreach (var node in bindings)
        {
            if (node.AssetId is not (> 0 and <= int.MaxValue))
            {
                scope.Issues.Add(new(node.Id, "unavailable"));
                continue;
            }
            var id = (int)node.AssetId.Value;
            if (!visible.TryGetValue(id, out var asset) || string.IsNullOrWhiteSpace(asset.ScopeCode))
            {
                scope.Issues.Add(new(node.Id, "unauthorized"));
                continue;
            }
            if (!asset.IsActive)
            {
                scope.Issues.Add(new(node.Id, "unavailable"));
                continue;
            }
            if (!permissions.TryGetValue(asset.ScopeCode, out var allowed))
                permissions[asset.ScopeCode] = allowed = await access.CanAccessAsync(asset.ScopeCode, null, false, ct);
            if (allowed) scope.Assets.TryAdd(id, node);
            else scope.Issues.Add(new(node.Id, "unauthorized"));
        }
        if (scope.Assets.Count == 0 && scope.Issues.Any(issue => issue.Code == "unauthorized"))
            throw EarlyWarningException.Denied();
        return scope;
    }

    private static IReadOnlyList<DashboardAssetNode> SelectNodes(
        IReadOnlyList<DashboardAssetNode> nodes, string? assetNodeId)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var node in nodes)
            if (node is null || string.IsNullOrWhiteSpace(node.Id) || !ids.Add(node.Id)) throw InvalidTree();
        if (assetNodeId is not null && !ids.Contains(assetNodeId))
            throw EarlyWarningException.Missing("The dashboard asset node was not found.");
        var children = nodes.ToLookup(node => node.ParentId, StringComparer.Ordinal);
        var queue = new Queue<DashboardAssetNode>(children[null]);
        var selected = new HashSet<string>(StringComparer.Ordinal);
        var visited = 0;
        while (queue.TryDequeue(out var node))
        {
            visited++;
            if (assetNodeId is null || node.Id == assetNodeId || node.ParentId is { } parent && selected.Contains(parent))
                selected.Add(node.Id);
            foreach (var child in children[node.Id]) queue.Enqueue(child);
        }
        if (visited != nodes.Count) throw InvalidTree();
        return nodes.Where(node => selected.Contains(node.Id)).ToArray();
    }

    private static EarlyWarningException InvalidTree() =>
        new("invalid_upstream_response", 502, "Dashboard returned an invalid asset tree.");
}
