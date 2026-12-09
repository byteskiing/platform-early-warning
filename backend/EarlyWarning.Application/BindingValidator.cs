using EarlyWarning.Domain;

namespace EarlyWarning.Application;

public sealed record BindingIssue(string Sheet, string Key, string Code);

public sealed class BindingValidator(IEquipmentCatalog equipment, IHazardSource hazards)
{
    private static readonly HashSet<string> SceneKeys = new(CoalToOlefinsTemplate.SceneKeys, StringComparer.Ordinal);
    private static readonly Dictionary<string, PointDefinition> Points =
        CoalToOlefinsTemplate.Points.ToDictionary(point => point.PointKey, StringComparer.Ordinal);
    private static readonly HashSet<string> NumericTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "SByte", "Byte", "Int16", "UInt16", "Int32", "UInt32", "Int64", "UInt64",
        "Short", "UShort", "Int", "UInt", "Long", "ULong", "Float", "Double", "Decimal"
    };

    public static bool CanRead(EquipmentTag tag) =>
        tag.IsActive &&
        (string.Equals(tag.AccessMode, "Read", StringComparison.OrdinalIgnoreCase) ||
         string.Equals(tag.AccessMode, "ReadWrite", StringComparison.OrdinalIgnoreCase)) &&
        (string.Equals(tag.CollectionMode, "Computed", StringComparison.OrdinalIgnoreCase) ||
         (tag.OpcServerId > 0 && !string.IsNullOrWhiteSpace(tag.Address)));

    public static bool Matches(EquipmentTag tag, PointBinding point) =>
        tag.Id == point.TagId && tag.AssetId == point.AssetId && CanRead(tag) &&
        Points.TryGetValue(point.PointKey, out var definition) && NumericTypes.Contains(tag.DataType) &&
        string.Equals(tag.EngineeringUnits?.Trim(), definition.Unit, StringComparison.OrdinalIgnoreCase);

    public async Task<IReadOnlyList<BindingIssue>> ValidateAsync(ScreenBindings bindings, AssetCatalog assets, CancellationToken ct)
    {
        if (bindings.Scenes is null || bindings.Points is null || bindings.Hazards is null ||
            bindings.Scenes.Count > SceneKeys.Count || bindings.Points.Count > Points.Count ||
            bindings.Hazards.Count > 500)
            throw EarlyWarningException.Invalid("The binding collections are missing or exceed the template limits.");

        var issues = new List<BindingIssue>();
        var scenes = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var scene in bindings.Scenes)
        {
            if (scene is null || string.IsNullOrEmpty(scene.SceneKey) || !SceneKeys.Contains(scene.SceneKey) ||
                !assets.Contains(scene.AssetId) || !scenes.TryAdd(scene.SceneKey, scene.AssetId))
                issues.Add(new("Scenes", scene?.SceneKey ?? "", "invalid_or_duplicate_scene"));
        }

        var pointKeys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var point in bindings.Points)
        {
            if (point is null || string.IsNullOrEmpty(point.PointKey) || !Points.ContainsKey(point.PointKey) ||
                !pointKeys.Add(point.PointKey) || point.TagId <= 0 || !IsSceneAsset(point.SceneKey, point.AssetId) ||
                !IsValidLimit(point.LowLimit) || !IsValidLimit(point.HighLimit) || point.LowLimit > point.HighLimit)
                issues.Add(new("Points", point?.PointKey ?? "", "invalid_or_duplicate_point"));
        }

        var hazardIds = new HashSet<Guid>();
        foreach (var hazard in bindings.Hazards)
        {
            if (hazard is null || hazard.HazardId == Guid.Empty || !hazardIds.Add(hazard.HazardId) ||
                !IsSceneAsset(hazard.SceneKey, hazard.AssetId))
                issues.Add(new("Hazards", hazard?.HazardId.ToString() ?? "", "invalid_or_duplicate_hazard"));
        }
        if (issues.Count > 0)
            return issues;

        var tagGroups = await SourceReads.ByAssetAsync(bindings.Points.Select(point => point.AssetId), equipment.GetTagsAsync, ct);
        foreach (var point in bindings.Points)
        {
            var group = tagGroups[point.AssetId];
            if (group.Error is { } error)
                issues.Add(new("Points", point.PointKey, error));
            else if (!group.Items.Any(tag => Matches(tag, point)))
                issues.Add(new("Points", point.PointKey, "point_unavailable_or_incompatible"));
        }
        var hazardGroups = await SourceReads.ByAssetAsync(bindings.Hazards.Select(hazard => hazard.AssetId), hazards.ListAsync, ct);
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
            sceneKey is not null && scenes.TryGetValue(sceneKey, out var sceneAssetId) &&
            assets.IsWithin(assetId, sceneAssetId);
    }

    private static bool IsValidLimit(double? value) => !value.HasValue || double.IsFinite(value.Value);
}
