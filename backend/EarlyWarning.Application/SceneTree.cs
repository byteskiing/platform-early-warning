using EarlyWarning.Domain;

namespace EarlyWarning.Application;

/// <summary>Use the same selected subtree and current asset ancestry for readings, trends and hazards.</summary>
internal static class SceneTree
{
    public static IReadOnlyList<SceneInstance> Select(ScenePlan plan, string? focus, bool includeInactive = false)
    {
        var nodes = plan.Instances.Where(n => includeInactive || n.InService).ToArray();
        if (focus is null) return nodes;
        var selected = nodes.SingleOrDefault(n => n.SceneKey == focus)
            ?? throw EarlyWarningException.Missing("The selected scene instance is not in service.");
        var children = nodes.ToLookup(n => n.ParentInstanceId);
        var result = new List<SceneInstance> { selected };
        for (var i = 0; i < result.Count; i++)
            result.AddRange(children[result[i].SceneInstanceId]);
        return result;
    }

    public static HashSet<string> Unavailable(ScreenBindings bindings, AssetCatalog assets)
    {
        var unavailable = bindings.Scenes.Where(s => !assets.Contains(s.AssetId))
            .Select(s => s.SceneKey).ToHashSet(StringComparer.Ordinal);
        if (bindings.Plan is not { } plan) return unavailable;

        var byId = plan.Instances.ToDictionary(n => n.SceneInstanceId);
        var owners = bindings.Scenes.ToDictionary(s => s.SceneKey, s => s.AssetId);
        foreach (var node in plan.Instances)
        {
            var owner = owners.GetValueOrDefault(node.SceneKey);
            var parentId = node.ParentInstanceId;
            // A moved asset may remain under the screen root but cease to belong to its assigned unit.
            while (parentId is Guid id)
            {
                if (!byId.TryGetValue(id, out var parent) || unavailable.Contains(parent.SceneKey))
                {
                    unavailable.Add(node.SceneKey);
                    break;
                }
                if (owners.TryGetValue(parent.SceneKey, out var scope))
                {
                    if (owner != 0 && !assets.IsWithin(owner, scope))
                    {
                        unavailable.Add(node.SceneKey);
                        break;
                    }
                    owner = scope;
                }
                parentId = parent.ParentInstanceId;
            }
        }
        return unavailable;
    }
}
