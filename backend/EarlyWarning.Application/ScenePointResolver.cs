using EarlyWarning.Domain;

namespace EarlyWarning.Application;

internal sealed record ResolvedScenePoint(
    TemplateCardSource Source, IReadOnlyList<string> Sections, SceneBinding? Binding, SceneInstance? Instance,
    EquipmentBatchAsset? Asset, EquipmentResolvedParameter? Parameter, string Status, string? ExpectedUnit, string? DeclaredName = null)
{
    public string Key => $"{Source.SceneKey}/{Source.ParameterKey}";
    public string? Unit => ExpectedUnit ?? Parameter?.EngineeringUnit ?? Parameter?.TagEngineeringUnits;
    public string Label => DeclaredName ?? Parameter?.NameZh ?? Parameter?.NameEn ?? Source.ParameterKey;

    public RuntimePoint ToRuntime(ScreenSummary screen)
    {
        var p = Parameter!;
        var revision = CockpitQueries.ComputeHash([screen.Id.ToString("N"), $"{screen.ActiveVersion}",
            Source.SceneKey, Source.ParameterKey, $"{Instance?.SceneInstanceId:N}", $"{Binding!.AssetId}",
            $"{Binding.ParameterTemplateId}", $"{p.TemplateItemId}", $"{p.TagId}", $"{p.TagAssetNodeId}",
            $"{p.TagServerId}", p.TagAddress ?? "", p.TagDataType ?? "", Unit ?? "", p.SourceRevision ?? ""]);
        return new(Source.SceneKey, Source.ParameterKey, Label, p.TagEngineeringUnits ?? Unit,
            p.TagId, p.TagServerId, Status, revision, p.TagAddress, p.TagName);
    }
}

/// <summary>One mapping policy for the workbook, preflight, runtime and both sides of a history read.</summary>
internal static class ScenePointResolver
{
    public static async Task<IReadOnlyList<ResolvedScenePoint>> ResolveAsync(ScreenTemplateCatalog view,
        ScreenBindings bindings, AssetCatalog assets, IEquipmentBindings equipment, CancellationToken ct,
        HashSet<string>? unavailable = null)
    {
        unavailable ??= SceneTree.Unavailable(bindings, assets);
        var nodes = bindings.Plan?.Instances.ToDictionary(n => n.SceneKey);
        var allowed = view.Scenes.ToHashSet(StringComparer.Ordinal);
        var mapped = bindings.Scenes.Where(s => allowed.Contains(s.SceneKey) && !unavailable.Contains(s.SceneKey))
            .ToDictionary(s => s.SceneKey);
        var groups = await SourceReads.ByParameterTemplateAsync(mapped.Values.ToArray(), view, equipment, ct);
        var result = new List<ResolvedScenePoint>();
        foreach (var uses in view.Cards.GroupBy(c => c.Source))
        {
            var source = uses.Key;
            var scene = mapped.GetValueOrDefault(source.SceneKey);
            var node = nodes?.GetValueOrDefault(source.SceneKey);
            var group = scene?.ParameterTemplateId is int templateId
                ? groups.GetValueOrDefault((scene.AssetId, templateId)) : null;
            var asset = group?.Items.SingleOrDefault();
            var parameter = asset?.Parameters.FirstOrDefault(p => p.Key == source.ParameterKey);
            var declaration = Declaration(view, node, source.ParameterKey);
            var unit = declaration?.Unit;
            var status = unavailable.Contains(source.SceneKey) ? CockpitQueries.StatusUnauthorized :
                scene?.ParameterTemplateId is null ? CockpitQueries.StatusSceneUnbound :
                group?.Error == "access_denied" || asset?.Error == CockpitQueries.StatusUnauthorized
                    ? CockpitQueries.StatusUnauthorized :
                asset is null || asset.Error is not null ? CockpitQueries.StatusUnavailable :
                ParameterStatus(parameter, assets, scene.AssetId, node?.CollectionAssetId, unit);
            var sections = uses.Select(c => c.Region).Distinct(StringComparer.Ordinal).ToArray();
            result.Add(new(source, sections, scene, node, asset, parameter, status, unit, declaration?.Name));
        }
        if (bindings.Plan is null) return result;

        // Bindings can also change directly in Equipment after EW publication.
        var shared = result.Where(p => p.Status == CockpitQueries.StatusBound)
            .GroupBy(p => (p.Parameter!.TagId, p.Source.ParameterKey))
            .Where(g => g.Select(p => p.Binding!.AssetId).Distinct().Count() > 1)
            .SelectMany(g => g.Select(p => p.Source)).ToHashSet();
        return shared.Count == 0 ? result : result.Select(p => shared.Contains(p.Source)
            ? p with { Status = "duplicate_equipment_measurement" } : p).ToArray();
    }

    public static string? ExpectedUnit(ScreenTemplateCatalog view, SceneInstance? node, string key) =>
        Declaration(view, node, key)?.Unit;

    private static SceneParameter? Declaration(ScreenTemplateCatalog view, SceneInstance? node, string key) =>
        node is null ? null : view.RequireTypes().Types.First(t => t.SceneTypeKey == node.SceneTypeKey)
            .Parameters.FirstOrDefault(p => p.ParameterKey == key);

    public static string ParameterStatus(EquipmentResolvedParameter? parameter, AssetCatalog assets,
        int ownerId, int? collectionAssetId, string? expectedUnit)
    {
        if (parameter?.Status == CockpitQueries.StatusUnauthorized ||
            (parameter?.TagId is not null && (parameter.TagAssetNodeId is not int tagAsset ||
                !assets.AllowsTagOwner(ownerId, tagAsset, collectionAssetId))))
            return CockpitQueries.StatusUnauthorized;
        if (parameter is null || parameter.TemplateItemId <= 0 || parameter.Status == "template_item_missing")
            return CockpitQueries.StatusParameterMissing;
        if (expectedUnit is not null &&
            !string.Equals(parameter.EngineeringUnit?.Trim(), expectedUnit, StringComparison.OrdinalIgnoreCase))
            return "engineering_unit_mismatch";
        if (parameter.Status != CockpitQueries.StatusBound)
            return parameter.Status;
        if (parameter.TagId is not > 0) return CockpitQueries.StatusTagMissing;
        if (parameter.TagIsActive == false) return CockpitQueries.StatusTagInactive;
        if (!OpcPointRules.SupportsLiveUpdates(parameter.TagCollectionMode))
            return OpcPointRules.SubscriptionRequired;
        if (parameter.TagDataType is not null && !OpcPointRules.IsNumeric(parameter.TagDataType))
            return "data_type_mismatch";
        if (parameter.EngineeringUnit is not null &&
            !string.Equals(parameter.TagEngineeringUnits?.Trim(), parameter.EngineeringUnit.Trim(), StringComparison.OrdinalIgnoreCase))
            return "engineering_unit_mismatch";
        return CockpitQueries.StatusBound;
    }
}
