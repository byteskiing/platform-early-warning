using EarlyWarning.Domain;

namespace EarlyWarning.Application;

public sealed record BindingIssue(string Sheet, string Key, string Code);

/// <summary>
/// Validates a screen draft: every scene declared by the packed template must
/// resolve to an in-scope asset with an Equipment parameter template. Hazards
/// keep their draft management; OPC points no longer live in the draft, tag
/// bindings are written exclusively through the Equipment parameter catalog.
/// </summary>
public sealed class BindingValidator(IHazardSource hazards, ScreenTemplateCatalog template)
{
    public async Task<IReadOnlyList<BindingIssue>> ValidateAsync(ScreenBindings bindings, AssetCatalog assets, bool requireComplete, CancellationToken ct)
    {
        if (bindings.Scenes is null || bindings.Hazards is null ||
            bindings.Scenes.Count > template.Scenes.Count || bindings.Hazards.Count > 500)
            throw EarlyWarningException.Invalid("The binding collections are missing or exceed the template limits.");

        var issues = new List<BindingIssue>();
        var scenes = new Dictionary<string, SceneBinding>(StringComparer.Ordinal);
        foreach (var scene in bindings.Scenes)
        {
            if (scene is null || string.IsNullOrEmpty(scene.SceneKey) ||
                !template.Scenes.Contains(scene.SceneKey) || !assets.Contains(scene.AssetId) ||
                scene.ParameterTemplateId is not > 0 ||
                !scenes.TryAdd(scene.SceneKey, scene))
                issues.Add(new("Scenes", scene?.SceneKey ?? "", "invalid_or_duplicate_scene"));
        }
        // Publishing requires every scene declared by the template, so the
        // runtime projection can resolve all declared cards.
        if (requireComplete)
            foreach (var declared in template.Scenes)
                if (!scenes.ContainsKey(declared))
                    issues.Add(new("Scenes", declared, "scene_missing"));

        var hazardIds = new HashSet<Guid>();
        foreach (var hazard in bindings.Hazards)
        {
            if (hazard is null || hazard.HazardId == Guid.Empty || !hazardIds.Add(hazard.HazardId) ||
                !IsSceneAsset(hazard.SceneKey, hazard.AssetId))
                issues.Add(new("Hazards", hazard?.HazardId.ToString() ?? "", "invalid_or_duplicate_hazard"));
        }
        if (issues.Count > 0 || scenes.Count == 0)
            return issues;

        var hazardGroups = await SourceReads.ByAssetAsync(
            bindings.Hazards.Select(hazard => hazard.AssetId), hazards.ListAsync, ct);
        foreach (var hazard in bindings.Hazards)
        {
            var group = hazardGroups[hazard.AssetId];
            if (group.Error is { } error)
                issues.Add(new("Hazards", hazard.HazardId.ToString(), error));
            else if (!group.Items.Any(item => item.Id == hazard.HazardId && item.AssetId == hazard.AssetId))
                issues.Add(new("Hazards", hazard.HazardId.ToString(), "hazard_unavailable"));
        }
        return issues;

        bool IsSceneAsset(string? sceneKey, int assetId) =>
            sceneKey is not null && scenes.TryGetValue(sceneKey, out var scene) && assets.IsWithin(assetId, scene.AssetId);
    }
}
