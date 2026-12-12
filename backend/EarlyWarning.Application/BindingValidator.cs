using EarlyWarning.Domain;

namespace EarlyWarning.Application;

public sealed record BindingIssue(string Sheet, string Key, string Code);

/// <summary>
/// Validates scene bindings against the packed template and asset scope.
/// Published screens need at least one configured scene. OPC tag bindings are
/// maintained by the Equipment parameter catalog, and hazards are projected
/// from the published scene assets at runtime, so stored hazard references are
/// carried for record checking only and are neither validated nor published.
/// </summary>
public sealed class BindingValidator(ScreenTemplateCatalog template)
{
    public Task<IReadOnlyList<BindingIssue>> ValidateAsync(ScreenBindings bindings, AssetCatalog assets, bool requireScene, CancellationToken ct)
    {
        if (bindings.Scenes is null || bindings.Hazards is null ||
            bindings.Scenes.Count > (bindings.Plan is null ? template.Scenes.Count : ScenePlanning.MaxInstances) ||
            bindings.Hazards.Count > 500)
            throw EarlyWarningException.Invalid("The binding collections are missing or exceed the template limits.");

        if (bindings.Plan is not null)
            return Task.FromResult(ScenePlanning.Validate(bindings, template.RequireTypes(), assets, requireScene));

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
        if (requireScene && bindings.Scenes.Count == 0)
            issues.Add(new("Scenes", "", "scene_required"));

        return Task.FromResult<IReadOnlyList<BindingIssue>>(issues);
    }
}
