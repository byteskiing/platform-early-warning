using System.Text.Json.Serialization;
using EarlyWarning.Domain;

namespace EarlyWarning.Application;

/// <summary>Reference and ParentReference only join rows within this request. IDs and numbers are allocated by EW.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SceneInput(string Reference, string? ParentReference, string SceneTypeKey,
    int? AssetId = null, int? ParameterTemplateId = null, string? DisplayName = null,
    Guid? SceneInstanceId = null, int SortOrder = 0, bool InService = true,
    IReadOnlyList<string>? OptionalParameters = null, int? CollectionAssetId = null, bool DisplaySource = false,
    string? AnchorKey = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ScenePlanInput(Guid DraftId, string TemplateRevision, IReadOnlyList<SceneInput> Instances,
    IReadOnlyList<int>? PlannedEquipmentAssetIds = null);
public sealed record EquipmentCoverage(int? PlannedCount, int AssignedCount, int InServiceCount,
    IReadOnlyList<int> MissingAssetIds, IReadOnlyList<int> NotInServiceAssetIds, IReadOnlyList<int> OutsidePlanAssetIds);
public sealed record SceneCheck(Guid DraftId, int? ActiveVersion, string TemplateRevision,
    string BindingRevision, int InstanceCount, int InServiceCount, int RequiredPoints, int BoundPoints,
    IReadOnlyList<BindingIssue> Issues, EquipmentCoverage? EquipmentCoverage = null)
{
    public bool CanPublish => Issues.Count == 0;
}

internal static class ScenePlanning
{
    public const int MaxInstances = 5000;

    /// <summary>Round-trip the whole draft with server-issued short references, including out-of-service rows.</summary>
    public static ScenePlanInput Edit(BindingDraft draft, SceneTypeCatalog catalog)
    {
        if (draft.Bindings.Plan is not { } plan)
            return new(draft.DraftId, catalog.Revision, []);
        var keys = plan.Instances.ToDictionary(n => n.SceneInstanceId, n => n.SceneKey);
        var assigned = draft.Bindings.Scenes.ToDictionary(s => s.SceneKey);
        return new(draft.DraftId, plan.TemplateRevision, plan.Instances.Select(n =>
        {
            var owner = assigned.GetValueOrDefault(n.SceneKey);
            return new SceneInput(n.SceneKey, n.ParentInstanceId is Guid id ? keys[id] : null, n.SceneTypeKey,
                owner?.AssetId, owner?.ParameterTemplateId, n.DisplayName, n.SceneInstanceId, n.SortOrder,
                n.InService, n.OptionalParameters, n.CollectionAssetId, n.DisplaySource, n.AnchorKey);
        }).ToArray(), plan.PlannedEquipmentAssetIds);
    }

    public static EquipmentCoverage Coverage(ScreenBindings bindings, SceneTypeCatalog catalog)
    {
        var plan = bindings.Plan!;
        var types = catalog.Types.Where(t => t.Kind == "equipment").Select(t => t.SceneTypeKey).ToHashSet();
        var nodes = plan.Instances.Where(n => types.Contains(n.SceneTypeKey)).ToDictionary(n => n.SceneKey);
        var equipment = bindings.Scenes.Where(b => nodes.ContainsKey(b.SceneKey)).ToArray();
        var assigned = equipment.Select(b => b.AssetId).ToHashSet();
        var inactive = equipment.Where(b => !nodes[b.SceneKey].InService).Select(b => b.AssetId).Order().ToArray();
        var planned = plan.PlannedEquipmentAssetIds;
        return new(planned?.Count, assigned.Count, assigned.Count - inactive.Length,
            planned?.Except(assigned).Order().ToArray() ?? [], inactive,
            planned is null ? [] : assigned.Except(planned).Order().ToArray());
    }

    public static ScreenBindings Assemble(ScreenDetail screen, SceneTypeCatalog catalog, ScenePlanInput input,
        AssetCatalog assets)
    {
        BindingManagement.EnsureDraft(screen.Draft, input.DraftId);
        if (input.TemplateRevision != catalog.Revision || screen.Screen.TemplateKey != catalog.TemplateKey)
            throw EarlyWarningException.Conflict("Reload the scene type catalog before saving.");
        if (input.Instances is not { Count: > 0 and <= MaxInstances })
            throw EarlyWarningException.Invalid("A scene plan needs a factory and at most 5000 instances.");

        var draft = screen.Draft.Bindings;
        var planned = input.PlannedEquipmentAssetIds ?? draft.Plan?.PlannedEquipmentAssetIds;
        if (planned is not null && (planned.Count > MaxInstances || planned.Distinct().Count() != planned.Count ||
            planned.Any(id => id <= 0 || !assets.Contains(id))))
            throw EarlyWarningException.Invalid("The planned equipment list must contain distinct assets under this screen root.");
        var known = draft.Plan?.Instances.ToDictionary(n => n.SceneInstanceId) ?? [];
        var bound = draft.Scenes.ToDictionary(s => s.SceneKey);
        var assigned = known.Values.Where(n => bound.ContainsKey(n.SceneKey))
            .ToDictionary(n => bound[n.SceneKey].AssetId);
        var ids = new Dictionary<string, Guid>(StringComparer.Ordinal);
        var seen = new HashSet<Guid>();
        var types = catalog.Types.ToDictionary(t => t.SceneTypeKey);
        var number = draft.LastSceneNumber;
        if (draft.Plan is null && (draft.Scenes.Count != 0 || screen.Screen.ActiveVersion.HasValue))
            number = Math.Max(number, catalog.Positions.Max(p => p.Number));
        foreach (var row in input.Instances)
        {
            if (row is null || string.IsNullOrWhiteSpace(row.Reference) || row.Reference.Length > 100 ||
                row.Reference.Trim() != row.Reference || row.SceneTypeKey is null || !types.ContainsKey(row.SceneTypeKey))
                throw EarlyWarningException.Invalid("Each scene needs a valid local reference and a declared type.");
            if (row.SceneInstanceId is Guid existing && !known.ContainsKey(existing))
                throw EarlyWarningException.Conflict("A scene does not belong to this draft. Reload it before editing.");
            // Re-submitting an inventory with the same asset IDs must not allocate new scene numbers.
            var retained = row.AssetId is int ownerId ? assigned.GetValueOrDefault(ownerId) : null;
            var id = row.SceneInstanceId ?? retained?.SceneInstanceId ?? Guid.NewGuid();
            if (retained is not null && retained.SceneInstanceId != id)
                throw EarlyWarningException.Invalid("An assigned asset cannot be transferred to another instance in this edit.");
            if (!seen.Add(id) || !ids.TryAdd(row.Reference, id))
                throw EarlyWarningException.Invalid("Scene references and instance ids must be unique.");
        }

        var nodes = new List<SceneInstance>(ids.Count);
        var bindings = new List<SceneBinding>();
        foreach (var row in input.Instances)
        {
            var id = ids[row.Reference];
            var previous = known.GetValueOrDefault(id);
            if (previous is not null && (previous.SceneTypeKey != row.SceneTypeKey ||
                bound.TryGetValue(previous.SceneKey, out var original) && original.AssetId != row.AssetId))
                throw EarlyWarningException.Invalid("Changing an instance's type or assigned asset requires a new instance.");
            if (row.ParentReference is not null && !ids.ContainsKey(row.ParentReference))
                throw EarlyWarningException.Invalid($"Unknown parent for '{row.Reference}'.");
            if (row.AssetId is <= 0 || row.ParameterTemplateId is <= 0 || row.CollectionAssetId is <= 0 ||
                row.AssetId is null && (row.ParameterTemplateId.HasValue || row.CollectionAssetId.HasValue))
                throw EarlyWarningException.Invalid($"Invalid asset or template selection for '{row.Reference}'.");
            var type = types[row.SceneTypeKey];
            var name = string.IsNullOrWhiteSpace(row.DisplayName) ?
                (row.AssetId is int owner ? assets.GetName(owner) : null) ?? type.Name : row.DisplayName.Trim();
            if (name.Length > 200 || name.Any(char.IsControl))
                throw EarlyWarningException.Invalid("A scene display name must fit in 200 characters on one line.");
            var optional = row.OptionalParameters ?? [];
            if (optional.Count > type.Parameters.Count || optional.Distinct(StringComparer.Ordinal).Count() != optional.Count ||
                optional.Any(key => !type.Parameters.Any(p => !p.Required && p.ParameterKey == key)))
                throw EarlyWarningException.Invalid($"Unsupported optional parameter for '{row.Reference}'.");
            var node = new SceneInstance(id, previous?.SceneNumber ?? checked(++number), type.SceneTypeKey,
                row.ParentReference is null ? null : ids[row.ParentReference], name, row.SortOrder, row.InService,
                optional.Order(StringComparer.Ordinal).ToArray(), row.CollectionAssetId, row.DisplaySource, row.AnchorKey);
            nodes.Add(node);
            if (row.AssetId is int assetId)
                bindings.Add(new(node.SceneKey, assetId, row.ParameterTemplateId));
        }
        return new(bindings, draft.Hazards)
        {
            LastSceneNumber = number,
            Plan = new(catalog.TemplateKey, catalog.Revision, nodes, planned?.Order().ToArray())
        };
    }

    public static IReadOnlyList<BindingIssue> Validate(ScreenBindings bindings, SceneTypeCatalog catalog,
        AssetCatalog assets, bool publishing)
    {
        var plan = bindings.Plan!;
        if (plan.TemplateKey != catalog.TemplateKey || plan.TemplateRevision != catalog.Revision)
            throw EarlyWarningException.Conflict("The draft refers to a different template revision.");
        var nodes = plan.Instances;
        if (nodes is not { Count: > 0 and <= MaxInstances } ||
            nodes.Any(n => n.SceneInstanceId == Guid.Empty || n.SceneNumber <= 0 || n.SceneNumber > bindings.LastSceneNumber) ||
            nodes.DistinctBy(n => n.SceneInstanceId).Count() != nodes.Count ||
            nodes.DistinctBy(n => n.SceneNumber).Count() != nodes.Count ||
            bindings.Scenes.DistinctBy(b => b.SceneKey).Count() != bindings.Scenes.Count)
            throw EarlyWarningException.Invalid("The scene hierarchy contains invalid or duplicate identities.");

        var byId = nodes.ToDictionary(n => n.SceneInstanceId);
        var byKey = nodes.ToDictionary(n => n.SceneKey);
        var byType = catalog.Types.ToDictionary(t => t.SceneTypeKey);
        var mapped = bindings.Scenes.ToDictionary(s => s.SceneKey);
        var issues = new List<BindingIssue>();
        void Issue(string key, string reason) => issues.Add(new("Scenes", key, reason));
        if (nodes.Any(n => !byType.ContainsKey(n.SceneTypeKey)) ||
            nodes.Count(n => byType[n.SceneTypeKey].Kind == "factory") != 1)
            return [new("Scenes", "", "single_factory_required")];
        foreach (var scene in bindings.Scenes)
            if (!byKey.ContainsKey(scene.SceneKey) || !assets.Contains(scene.AssetId))
                Issue(scene.SceneKey, "invalid_scene_asset");
        foreach (var group in bindings.Scenes.GroupBy(s => s.AssetId).Where(g => g.Count() > 1))
            foreach (var scene in group)
                Issue(scene.SceneKey, "duplicate_scene_asset");
        foreach (var group in nodes.Where(n => n.InService && n.DisplaySource).GroupBy(n => n.SceneTypeKey).Where(g => g.Count() > 1))
            foreach (var scene in group)
                Issue(scene.SceneKey, "duplicate_display_source");

        var anchors = catalog.Anchors.ToDictionary(a => a.AnchorKey, StringComparer.Ordinal);
        foreach (var group in nodes.Where(n => n.AnchorKey is not null)
            .GroupBy(n => (n.ParentInstanceId, n.AnchorKey)).Where(g => g.Count() > 1))
            foreach (var scene in group)
                Issue(scene.SceneKey, "duplicate_model_anchor");

        foreach (var node in nodes)
        {
            var key = node.SceneKey;
            if (node.AnchorKey is { } anchor &&
                (!anchors.TryGetValue(anchor, out var position) || position.SceneTypeKey != node.SceneTypeKey))
                Issue(key, "invalid_model_anchor");
            var type = byType[node.SceneTypeKey];
            var parent = node.ParentInstanceId is Guid parentId ? byId.GetValueOrDefault(parentId) : null;
            if (type.Kind == "factory" ? node.ParentInstanceId.HasValue :
                parent is null || !type.ParentTypes.Contains(parent.SceneTypeKey))
            {
                Issue(key, "invalid_parent");
                continue;
            }
            if (node.InService && parent is { InService: false })
                Issue(key, "parent_not_in_service");

            var owner = mapped.GetValueOrDefault(key);
            if (owner is not null)
            {
                if (type.Kind == "factory" && owner.AssetId != assets.RootAssetId)
                    Issue(key, "factory_asset_mismatch");
                // A valid chain has at most three ancestors, even with unbound display groups.
                var ancestor = parent;
                for (var depth = 0; ancestor is not null && depth < 3; depth++)
                {
                    if (mapped.TryGetValue(ancestor.SceneKey, out var scope))
                    {
                        if (!assets.IsWithin(owner.AssetId, scope.AssetId))
                            Issue(key, "outside_parent_asset");
                        break;
                    }
                    ancestor = ancestor.ParentInstanceId is Guid next ? byId.GetValueOrDefault(next) : null;
                }
            }
            if (node.CollectionAssetId is int collector && (owner is null || !assets.Contains(collector) ||
                !assets.IsWithin(owner.AssetId, collector) || owner.AssetId == collector))
                Issue(key, "invalid_collection_asset");

            if (!publishing || !node.InService)
                continue;
            var hasPoints = type.Parameters.Any(p => p.Required) || node.OptionalParameters.Count != 0;
            if (owner is null && (type.Kind == "equipment" || hasPoints))
                Issue(key, "scene_asset_required");
            else if (hasPoints && owner?.ParameterTemplateId is not > 0)
                Issue(key, "parameter_template_required");
        }
        if (publishing && !nodes.Any(n => n.InService && mapped.ContainsKey(n.SceneKey)))
            Issue("", "scene_required");
        return issues;
    }
}
