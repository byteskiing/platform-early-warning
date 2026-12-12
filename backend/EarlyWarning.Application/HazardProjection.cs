using EarlyWarning.Domain;

namespace EarlyWarning.Application;

/// <summary>
/// The one asset scope every hazard read uses: the assets the published scenes
/// bind, each attributed to a single scene. Only bound scene assets are read —
/// a descendant of a scene asset is not included unless a scene binds it — and
/// an asset bound by several scenes belongs to the selected scene, else to the
/// first of those scenes in template order.
/// </summary>
public static class HazardProjection
{
    public static IReadOnlyDictionary<int, string> SceneAssets(
        ScreenTemplateCatalog template, PublishedBindings published, AssetCatalog assets, string? selectedSceneKey)
    {
        if (published.Bindings.Plan is { } plan)
        {
            var keys = SceneTree.Select(plan, selectedSceneKey).Select(n => n.SceneKey).ToHashSet(StringComparer.Ordinal);
            keys.ExceptWith(SceneTree.Unavailable(published.Bindings, assets));
            return published.Bindings.Scenes
                .Where(s => keys.Contains(s.SceneKey))
                .ToDictionary(s => s.AssetId, s => s.SceneKey);
        }
        var selected = selectedSceneKey is null ? null
            : published.Bindings.Scenes.FirstOrDefault(scene => scene.SceneKey == selectedSceneKey)
              ?? throw EarlyWarningException.Missing("The selected scene is not bound.");
        var templateOrder = template.Scenes.Select((key, index) => (key, index))
            .ToDictionary(item => item.key, item => item.index, StringComparer.Ordinal);
        return published.Bindings.Scenes
            .Where(scene => assets.Contains(scene.AssetId) &&
                (selected is null || assets.IsWithin(scene.AssetId, selected.AssetId)))
            .GroupBy(scene => scene.AssetId)
            .ToDictionary(group => group.Key, group => group
                .OrderByDescending(scene => scene.SceneKey == selected?.SceneKey)
                .ThenBy(scene => templateOrder.GetValueOrDefault(scene.SceneKey, int.MaxValue))
                .First().SceneKey);
    }
}
