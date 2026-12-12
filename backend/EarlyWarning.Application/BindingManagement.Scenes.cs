using EarlyWarning.Domain;

namespace EarlyWarning.Application;

public sealed partial class BindingManagement
{
    private sealed record BindingScope(ScreenDetail Detail, ScreenBindings Bindings, ScreenTemplateCatalog View, Guid? DraftId)
    {
        public string Context =>
            $"early-warning:screen={Detail.Screen.Id:N};version={Detail.Screen.ActiveVersion ?? 0};template={View.Revision};draft={DraftId:N}";
    }

    private async Task<BindingScope> ScopeAsync(ScreenDetail screen, Guid? draftId, CancellationToken ct)
    {
        if (draftId.HasValue || screen.Screen.ActiveVersion is null)
        {
            EnsureDraft(screen.Draft, draftId ?? screen.Draft.DraftId);
            return new(screen, screen.Draft.Bindings, template.Expand(screen.Draft.Bindings), screen.Draft.DraftId);
        }
        var active = await screens.RequirePublishedAsync(screen.Screen, screen.Screen.ActiveVersion, ct);
        return new(screen, active.Bindings, template.Expand(active.Bindings), null);
    }

    private async Task<BindingScope> BatchScopeAsync(ScreenDetail screen, string? context, CancellationToken ct)
    {
        Guid? draftId = context?.EndsWith($";draft={screen.Draft.DraftId:N}", StringComparison.Ordinal) == true
            ? screen.Draft.DraftId : null;
        var scope = await ScopeAsync(screen, draftId, ct);
        if (scope.Context != context)
            throw EarlyWarningException.Conflict("The screen configuration changed. Re-export the workbook and preview again.");
        return scope;
    }

    public async Task<SceneTypeCatalog> SceneTypesAsync(Guid id, CancellationToken ct)
    {
        await screens.RequireAsync(id, edit: true, ct);
        return template.RequireTypes();
    }

    public async Task<ScenePlanInput> GetScenePlanAsync(Guid id, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        return ScenePlanning.Edit(screen.Draft, template.RequireTypes());
    }

    public async Task<BindingDraft> SaveScenePlanAsync(Guid id, ScenePlanInput input, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var candidate = ScenePlanning.Assemble(screen, template.RequireTypes(), input, assets);
        ThrowIssues(await validator.ValidateAsync(candidate, assets, requireScene: false, ct));
        return await store.SaveDraftAsync(id, input.DraftId, candidate, ct);
    }

    public async Task<SceneCheck> CheckAsync(Guid id, Guid draftId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        return await CheckDraftAsync(screen, draftId, ct);
    }

    private async Task<SceneCheck> CheckDraftAsync(ScreenDetail screen, Guid draftId, CancellationToken ct)
    {
        var scope = await ScopeAsync(screen, draftId, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var bindings = scope.Bindings;
        var issues = (await validator.ValidateAsync(bindings, assets, requireScene: true, ct)).ToList();
        var enabled = scope.View.Scenes.ToHashSet(StringComparer.Ordinal);
        var mapped = bindings.Scenes.Where(s => enabled.Contains(s.SceneKey)).ToArray();
        var templates = (await equipmentCatalog.GetParameterTemplatesAsync(ct))
            .Where(t => t.IsEnabled).ToDictionary(t => t.Id);
        foreach (var s in mapped)
        {
            if (s.ParameterTemplateId is not int templateId)
                continue;
            if (!templates.TryGetValue(templateId, out var selected))
                issues.Add(new("Scenes", s.SceneKey, "template_unavailable"));
            else if (!IsApplicable(selected, assets.GetAssetType(s.AssetId)))
                issues.Add(new("Scenes", s.SceneKey, "template_asset_type_mismatch"));
        }

        var rows = await BuildRequirementsAsync(scope, assets, ct);
        var strict = bindings.Plan is not null;
        var selectedKeys = mapped.Select(s => s.SceneKey).ToHashSet();
        var matchingKeys = rows.Where(r => r.TemplateItemId > 0).SelectMany(r => r.SceneKeys).ToHashSet();
        foreach (var row in rows.Where(r => r.Status != CockpitQueries.StatusBound))
        {
            foreach (var key in row.SceneKeys)
            {
                // Fixed screen positions can be commissioned in batches. A plan explicitly marks its in-service rows.
                if (!strict)
                {
                    if (!selectedKeys.Contains(key) || row.Status == CockpitQueries.StatusUnbound)
                        continue;
                    if (row.Status == CockpitQueries.StatusParameterMissing)
                    {
                        if (!matchingKeys.Contains(key))
                            issues.Add(new("Scenes", key, "template_parameters_missing"));
                        continue;
                    }
                }
                issues.Add(new("Points", $"{key}/{row.ParameterKey}", row.Status));
            }
        }

        var coverage = strict ? ScenePlanning.Coverage(bindings, template.RequireTypes()) : null;
        if (coverage is not null)
        {
            foreach (var id in coverage.MissingAssetIds)
                issues.Add(new("Equipment", $"asset/{id}", "planned_equipment_missing"));
            foreach (var id in coverage.OutsidePlanAssetIds)
                issues.Add(new("Equipment", $"asset/{id}", "equipment_outside_plan"));
        }
        return new(draftId, screen.Screen.ActiveVersion, scope.View.Revision, ImportRevision(scope, rows),
            bindings.Plan?.Instances.Count ?? template.Scenes.Count, strict ? enabled.Count : mapped.Length,
            rows.Count, rows.Count(r => r.Status == CockpitQueries.StatusBound), issues.Distinct().ToArray(), coverage);
    }

    // Compare the final assignment, so a valid two-device swap in one batch remains possible.
    private static HashSet<string> DuplicateMeasurements(IReadOnlyList<ImportRequirement> requirements,
        IReadOnlyDictionary<string, int?> proposed) =>
        requirements.Where(r => r.ReferenceKey.Length > 0)
            .GroupBy(r => (Tag: proposed.GetValueOrDefault(r.ReferenceKey, r.CurrentTagId), r.ParameterKey))
            .Where(g => g.Key.Tag.HasValue && g.Select(r => r.AssetId).Distinct().Count() > 1)
            .SelectMany(g => g.Select(r => r.ReferenceKey)).ToHashSet(StringComparer.Ordinal);

    private async Task RequireValidTargetsAsync(AssetCatalog assets, EquipmentBatch batch,
        IReadOnlyList<ImportRequirement> requirements, CancellationToken ct)
    {
        var byKey = requirements.Where(r => r.ReferenceKey.Length > 0).ToDictionary(r => (r.AssetId, r.TemplateItemId));
        var targets = batch.Rows.Select(r => (Requirement: byKey[(r.AssetNodeId, r.TemplateItemId)], r.NewTagId)).ToArray();
        var proposed = targets.ToDictionary(t => t.Requirement.ReferenceKey, t => t.NewTagId);
        if (DuplicateMeasurements(requirements, proposed).Overlaps(proposed.Keys))
            throw EarlyWarningException.Conflict("This measurement is already assigned to another device.");
        var changes = targets.Where(t => t.NewTagId.HasValue)
            .Select(t => new WorkbookChange(0, t.Requirement, $"id:{t.NewTagId}")).ToArray();
        var owners = changes.SelectMany(c => assets.TagOwners(c.Requirement.AssetId, c.Requirement.CollectionAssetId));
        var tags = await SourceReads.ByAssetAsync(owners, equipmentCatalog.GetTagsAsync, ct);
        if (changes.Any(c => ResolveTag(c, assets, tags).Issue is not null))
            throw EarlyWarningException.Conflict("The target tag or asset scope changed. Preview again.");
    }

    private static void ThrowIssues(IReadOnlyList<BindingIssue> issues)
    {
        if (issues.Count > 0)
            throw new EarlyWarningException("invalid_bindings", 422, "One or more data bindings are invalid.", issues);
    }
}
