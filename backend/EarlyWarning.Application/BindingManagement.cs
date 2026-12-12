using System.Text.Json;
using System.Text.RegularExpressions;
using EarlyWarning.Domain;

namespace EarlyWarning.Application;

public sealed record BindingImportRow(int Row, string ReferenceKey, string Scenes, string AssetPath,
    string ParameterTemplate, string ParameterKey, string Label, string? Unit, string Status,
    int? CurrentTagId, string? CurrentTagName, int? TargetTagId, string? TargetTagName, string? IssueCode, string? Sheet = null);

public sealed record BindingImportPreview(Guid ScreenId, int? ScreenVersion, string TemplateRevision,
    Guid? BatchId, DateTimeOffset? BatchExpiresAt, IReadOnlyList<BindingImportRow> Rows);

public sealed record BindingImportReceipt(Guid BatchId, string Status, DateTimeOffset? AppliedAt, int? AppliedBy,
    Guid? RestoresBatchId, IReadOnlyList<BindingImportRow> Rows);

/// <summary>One deduplicated OPC parameter requirement of the screen, addressed by a stable server-side reference key.</summary>
public sealed record ImportRequirement(
    string ReferenceKey, IReadOnlyList<string> SceneKeys, int AssetId, string? AssetPath,
    int TemplateId, string TemplateName, int TemplateItemId, string ParameterKey, string Label, string? Unit,
    string Status, int? CurrentTagId, string? CurrentTagName,
    int? BindingId = null, DateTime? BindingUpdatedAt = null, string Section = "",
    IReadOnlyList<string>? UsedSections = null, string? SceneLabel = null, int? CollectionAssetId = null, string? SourceRevision = null);

public sealed record PointRequirements(string BindingRevision, IReadOnlyList<ImportRequirement> Rows,
    IReadOnlyDictionary<string, string> Sections);
public sealed record PointTagChoice(int Id, string Name, string AssetPath, string? EngineeringUnits, int? ServerId);
public sealed record PointBindingInput(string ReferenceKey, int TagId, int? ExpectedTagId, string BindingRevision);
public sealed record SceneConfigurationOptions(IReadOnlyList<string> Scenes, IReadOnlyList<AssetChoice> Assets,
    IReadOnlyList<EquipmentParameterTemplate> Templates, IReadOnlyList<SceneDirectoryEntry>? Directory = null);
public sealed record SceneTemplateCoverage(IReadOnlyList<string> RequiredParameterKeys, IReadOnlyList<SceneTemplateMatch> Templates);
public sealed record SceneTemplateMatch(int TemplateId, IReadOnlyList<string> MissingParameterKeys, int BoundCount, string? Error);

/// <summary>One Tag input read from the workbook, bound to its deduplicated requirement.</summary>
public sealed record WorkbookChange(int Row, ImportRequirement Requirement, string TagInput, string? Sheet = null)
{
    public BindingImportRow IssueRow(string issue) => new(Row, Requirement.ReferenceKey,
        string.Join(",", Requirement.SceneKeys), Requirement.AssetPath ?? "", Requirement.TemplateName,
        Requirement.ParameterKey, Requirement.Label, Requirement.Unit, Requirement.Status,
        Requirement.CurrentTagId, Requirement.CurrentTagName, null, null, issue, Sheet);
}

/// <summary>
/// The OPC import workbook port: the export projects the requirement rows and
/// the parse reads filled Tag inputs back against the same range.
/// </summary>
public interface IBindingWorkbook
{
    byte[] Export(ScreenDetail screen, ScreenTemplateCatalog template, string bindingRevision,
        IReadOnlyList<ImportRequirement> requirements);
    (IReadOnlyList<WorkbookChange> Changes, IReadOnlyList<BindingImportRow> Issues) Parse(
        Stream file, ScreenDetail screen, ScreenTemplateCatalog template, string bindingRevision,
        IReadOnlyList<ImportRequirement> requirements);
}

/// <summary>
/// Screen draft management plus the OPC import workflow. Drafts carry scenes
/// and hazards; tag changes flow exclusively through the Equipment batch
/// preview/apply so the parameter catalog remains the single write owner.
/// </summary>
public sealed partial class BindingManagement(
    ScreenService screens, ScreenTemplateCatalog template, IScreenStore store,
    IScreenAccess access, BindingValidator validator, IEquipmentCatalog equipmentCatalog,
    IEquipmentBindings equipmentBindings, IBindingWorkbook workbook)
{
    public async Task<BindingDraft> SaveAsync(Guid id, Guid expectedDraftId, ScreenBindings bindings, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var current = screen.Draft.Bindings;
        // A binding-only editor may update a template, but cannot replace identities, drop a tree or reset its sequence.
        if (current.Plan is not null && (bindings.Scenes is null || bindings.Scenes.Count != current.Scenes.Count ||
            bindings.Scenes.Any(b => b is null) ||
            current.Scenes.Any(s => !bindings.Scenes.Any(b => b.SceneKey == s.SceneKey && b.AssetId == s.AssetId))))
            throw EarlyWarningException.Invalid("Use the scene plan to add or remove asset assignments.");
        bindings = bindings with { Plan = current.Plan, LastSceneNumber = current.LastSceneNumber };
        EnsureDraft(screen.Draft, expectedDraftId);
        ThrowIssues(await validator.ValidateAsync(bindings, await screens.GetAssetCatalogAsync(screen.Screen, ct), requireScene: false, ct));
        return await store.SaveDraftAsync(id, expectedDraftId, bindings, ct);
    }

    public async Task<BindingVersion> ApplyAsync(Guid id, Guid expectedDraftId, CancellationToken ct, string? bindingRevision = null)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var userId = access.UserId ?? throw EarlyWarningException.Denied();
        if (await store.FindAppliedDraftAsync(id, expectedDraftId, ct) is { } applied)
            return applied;
        var check = await CheckDraftAsync(screen, expectedDraftId, ct);
        ThrowIssues(check.Issues);
        if ((screen.Draft.Bindings.Plan is not null || bindingRevision is not null) && check.BindingRevision != bindingRevision)
            throw EarlyWarningException.Conflict("Check the current draft and its Equipment bindings before publishing.");
        return await store.ApplyAsync(id, expectedDraftId, userId, ct);
    }

    public async Task<IReadOnlyList<BindingVersion>> VersionsAsync(Guid id, CancellationToken ct)
    {
        await screens.RequireAsync(id, edit: true, ct);
        return await store.ListVersionsAsync(id, ct);
    }

    /// <summary>Reads one published revision so editors can compare the draft with what is live.</summary>
    public async Task<PublishedBindings> VersionAsync(Guid id, int version, CancellationToken ct)
    {
        await screens.RequireAsync(id, edit: true, ct);
        return await store.FindVersionAsync(id, version, ct) ?? throw EarlyWarningException.Missing("Binding version not found.");
    }

    public async Task<BindingDraft> RestoreAsync(Guid id, int version, Guid expectedDraftId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var old = await store.FindVersionAsync(id, version, ct) ?? throw EarlyWarningException.Missing("Binding version not found.");
        EnsureDraft(screen.Draft, expectedDraftId);
        // Preserve old references in the draft so the operator can correct retired assets before applying it.
        var restored = old.Bindings with
        {
            LastSceneNumber = Math.Max(screen.Draft.Bindings.LastSceneNumber, old.Bindings.LastSceneNumber)
        };
        return await store.SaveDraftAsync(id, expectedDraftId, restored, ct);
    }

    public static void EnsureDraft(BindingDraft draft, Guid expectedDraftId)
    {
        if (draft.DraftId != expectedDraftId)
            throw EarlyWarningException.Conflict("The binding draft changed. Reload it and retry.");
    }

    // ---- OPC import workflow ----

    public async Task<byte[]> ExportImportAsync(Guid id, CancellationToken ct, IReadOnlyCollection<string>? referenceKeys = null, Guid? draftId = null)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var scope = await ScopeAsync(screen, draftId, ct);
        var requirements = await BuildRequirementsAsync(scope, assets, ct);
        var revision = ImportRevision(scope, requirements);
        var selected = SelectExportRequirements(requirements, referenceKeys);
        if (selected.Count == 0)
            throw EarlyWarningException.Invalid("There are no in-service point requirements to export.");
        if (selected.Count > 1000)
            throw EarlyWarningException.Invalid("Select up to 1000 point requirements for each workbook.");
        return workbook.Export(screen, scope.View, revision, selected);
    }

    private static IReadOnlyList<ImportRequirement> SelectExportRequirements(
        IReadOnlyList<ImportRequirement> requirements, IReadOnlyCollection<string>? referenceKeys)
    {
        if (referenceKeys is null || referenceKeys.Count == 0)
            return requirements;
        var requested = referenceKeys.Where(key => !string.IsNullOrWhiteSpace(key))
            .Select(key => key.Trim())
            .ToHashSet(StringComparer.Ordinal);
        if (requested.Count == 0)
            return requirements;
        var selected = requirements
            .Where(row => row.ReferenceKey.Length > 0 && requested.Contains(row.ReferenceKey))
            .ToArray();
        if (selected.Length == 0)
            throw EarlyWarningException.Invalid("Select at least one available point to export.");
        return selected;
    }

    public async Task<SceneConfigurationOptions> SceneOptionsAsync(Guid id, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var templates = await equipmentCatalog.GetParameterTemplatesAsync(ct);
        var view = template.Expand(screen.Draft.Bindings, includeInactive: true);
        return new(view.Scenes, assets.Choices, templates.Where(item => item.IsEnabled).ToArray(),
            template.Types?.Directory(screen.Draft.Bindings));
    }

    public async Task<SceneTemplateCoverage> SceneTemplateCoverageAsync(Guid id, string sceneKey, int assetId,
        CancellationToken ct, IReadOnlyList<string>? optionalParameters = null)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var bindings = screen.Draft.Bindings;
        var node = bindings.Plan?.Instances.FirstOrDefault(n => n.SceneKey == sceneKey);
        if (optionalParameters is not null && node is not null && bindings.Plan is { } plan)
        {
            var type = template.RequireTypes().Types.First(t => t.SceneTypeKey == node.SceneTypeKey);
            if (optionalParameters.Count > type.Parameters.Count ||
                optionalParameters.Distinct(StringComparer.Ordinal).Count() != optionalParameters.Count ||
                optionalParameters.Any(key => !type.Parameters.Any(p => !p.Required && p.ParameterKey == key)))
                throw EarlyWarningException.Invalid($"Unsupported optional parameter for '{sceneKey}'.");
            node = node with { OptionalParameters = optionalParameters.Order(StringComparer.Ordinal).ToArray() };
            bindings = bindings with
            {
                Plan = plan with
                {
                    Instances = plan.Instances.Select(n => n.SceneKey == sceneKey ? node : n).ToArray()
                }
            };
        }
        var view = template.Expand(bindings, includeInactive: true);
        if (!view.Scenes.Contains(sceneKey) || !assets.Contains(assetId))
            throw EarlyWarningException.Missing("The scene or asset is unavailable for this screen.");

        var requiredKeys = view.ParameterKeysForScene(sceneKey);
        var assetType = assets.GetAssetType(assetId);
        var candidates = (await equipmentCatalog.GetParameterTemplatesAsync(ct))
            .Where(item => item.IsEnabled && IsApplicable(item, assetType))
            .Select(item => new SceneBinding(sceneKey, assetId, item.Id)).ToArray();
        if (requiredKeys.Count == 0)
            return new(requiredKeys, candidates.Select(scene => new SceneTemplateMatch(scene.ParameterTemplateId!.Value, [], 0, null)).ToArray());

        var resolved = await SourceReads.ByParameterTemplateAsync(candidates, view, equipmentBindings, ct);
        var matches = new List<SceneTemplateMatch>(candidates.Length);
        foreach (var candidate in candidates)
        {
            var templateId = candidate.ParameterTemplateId!.Value;
            var group = resolved[(assetId, templateId)];
            var asset = group.Items.FirstOrDefault(item => item.AssetNodeId == assetId);
            if (asset is null || asset.Error is not null)
            {
                matches.Add(new(templateId, [], 0, group.Error ?? asset?.Error ?? CockpitQueries.StatusUnavailable));
                continue;
            }
            string Status(EquipmentResolvedParameter p) => ScenePointResolver.ParameterStatus(p, assets, assetId,
                node?.CollectionAssetId, ScenePointResolver.ExpectedUnit(view, node, p.Key));
            if (asset.Parameters.Any(p => Status(p) == CockpitQueries.StatusUnauthorized))
            {
                matches.Add(new(templateId, [], 0, CockpitQueries.StatusUnauthorized));
                continue;
            }
            var available = asset.Parameters.Where(item => item.TemplateItemId > 0).ToDictionary(item => item.Key, StringComparer.Ordinal);
            var missing = requiredKeys.Where(key => !available.ContainsKey(key)).ToArray();
            var boundCount = requiredKeys.Count(key => available.TryGetValue(key, out var item) &&
                Status(item) == CockpitQueries.StatusBound);
            var problem = available.Values.Select(Status).FirstOrDefault(s =>
                s is not (CockpitQueries.StatusBound or CockpitQueries.StatusUnbound));
            matches.Add(new(templateId, missing, boundCount, problem));
        }
        return new(requiredKeys, matches);
    }

    private static bool IsApplicable(EquipmentParameterTemplate item, string? assetType) =>
        string.IsNullOrEmpty(item.TargetAssetNodeTypeCode) || string.Equals(item.TargetAssetNodeTypeCode, assetType, StringComparison.OrdinalIgnoreCase);

    public async Task<PointRequirements> PointRequirementsAsync(Guid id, CancellationToken ct, Guid? draftId = null)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var scope = await ScopeAsync(screen, draftId, ct);
        var rows = await BuildRequirementsAsync(scope, await screens.GetAssetCatalogAsync(screen.Screen, ct), ct);
        var sections = ScreenTemplateCatalog.SectionLabels
            .Where(section => rows.Any(row => row.UsedSections!.Contains(section.Key)))
            .ToDictionary(section => section.Key, section => section.Value, StringComparer.Ordinal);
        return new(ImportRevision(scope, rows), rows, sections);
    }

    public async Task<IReadOnlyList<PointTagChoice>> PointTagsAsync(Guid id, string referenceKey, string? query, CancellationToken ct, Guid? draftId = null)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var scope = await ScopeAsync(screen, draftId, ct);
        var requirements = await BuildRequirementsAsync(scope, assets, ct);
        var requirement = RequirePoint(requirements, referenceKey);
        if (query?.Length > 200)
            throw EarlyWarningException.Invalid("Search for a tag using at most 200 characters.");

        var search = query?.Trim() ?? "";
        var owners = assets.TagOwners(requirement.AssetId, requirement.CollectionAssetId);
        var tags = await SourceReads.ByAssetAsync(owners, equipmentCatalog.GetTagsAsync, ct);
        if (tags.Count > 0 && tags.Values.All(group => group.Error is not null))
        {
            if (tags.Values.All(group => group.Error == "access_denied"))
                throw EarlyWarningException.Denied();
            throw new EarlyWarningException("upstream_unavailable", 503, "Equipment tags are unavailable.");
        }
        var choices = tags.SelectMany(group => group.Value.Items.Where(tag => tag.AssetId == group.Key))
            .Where(tag => tag.Id == requirement.CurrentTagId || OpcPointRules.CheckCompatible(tag, requirement.Unit) is null)
            .Select(tag => new PointTagChoice(tag.Id, tag.Name, assets.GetPath(tag.AssetId) ?? "", tag.EngineeringUnits, tag.OpcServerId))
            .Where(tag => tag.Name.Contains(search, StringComparison.OrdinalIgnoreCase)
                || tag.AssetPath.Contains(search, StringComparison.OrdinalIgnoreCase)
                || $"id:{tag.Id}".Equals(search, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(tag => tag.Id == requirement.CurrentTagId)
            .ThenBy(tag => tag.AssetPath, StringComparer.OrdinalIgnoreCase)
            .ThenBy(tag => tag.Name, StringComparer.OrdinalIgnoreCase);
        return choices.Take(50).ToArray();
    }

    public async Task<BindingImportPreview> PreviewPointAsync(Guid id, PointBindingInput input, CancellationToken ct, Guid? draftId = null)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var scope = await ScopeAsync(screen, draftId, ct);
        var requirements = await BuildRequirementsAsync(scope, assets, ct);
        var requirement = RequirePoint(requirements, input.ReferenceKey);
        if (input.BindingRevision != ImportRevision(scope, requirements) || input.ExpectedTagId != requirement.CurrentTagId)
            throw EarlyWarningException.Conflict("The screen or point binding changed. Refresh the point list.");
        if (input.TagId <= 0)
            throw EarlyWarningException.Invalid("Select an Equipment tag.");
        if (input.TagId == requirement.CurrentTagId)
            return new(id, screen.Screen.ActiveVersion, scope.View.Revision, null, null, []);

        return await StageChangesAsync(scope, assets, requirements, [new(0, requirement, $"id:{input.TagId}")], ct);
    }

    private static ImportRequirement RequirePoint(IEnumerable<ImportRequirement> rows, string referenceKey) =>
        rows.FirstOrDefault(row => row.ReferenceKey.Length > 0 && row.ReferenceKey == referenceKey)
        ?? throw EarlyWarningException.Missing("The point is unavailable in the current screen.");

    /// <summary>
    /// Builds the deduplicated parameter requirement list from the packed
    /// template and the selected draft or published binding scope.
    /// Cards sharing one Equipment parameter instance merge into one row.
    /// </summary>
    private async Task<IReadOnlyList<ImportRequirement>> BuildRequirementsAsync(
        BindingScope scope, AssetCatalog assets, CancellationToken ct)
    {
        var points = await ScenePointResolver.ResolveAsync(scope.View, scope.Bindings, assets, equipmentBindings, ct);
        var requirements = new Dictionary<(int AssetId, int TemplateId, int TemplateItemId), ImportRequirement>();
        var unavailable = new List<ImportRequirement>();
        foreach (var point in points)
        {
            var source = point.Source;
            var binding = point.Binding;
            var parameter = point.Parameter;
            var sections = SortSections(point.Sections);
            var section = PrimarySection(sections);
            var instance = point.Instance;
            var position = instance is null ? template.Types?.Positions.FirstOrDefault(p => p.SceneKey == source.SceneKey) : null;
            var caption = instance is not null ? $"{instance.SceneKey} · {instance.DisplayName}"
                : position is not null ? $"{SceneInstance.FormatNumber(position.Number)} · {source.SceneKey}" : source.SceneKey;
            var denied = point.Status == CockpitQueries.StatusUnauthorized;
            if (denied || binding?.ParameterTemplateId is not int templateId || parameter is not { TemplateItemId: > 0 })
            {
                unavailable.Add(new("", [source.SceneKey], denied ? 0 : binding?.AssetId ?? 0,
                    !denied && binding is not null ? assets.GetPath(binding.AssetId) : null, denied ? 0 : binding?.ParameterTemplateId ?? 0,
                    "", 0, source.ParameterKey, denied ? source.ParameterKey : point.Label, point.ExpectedUnit, point.Status, null, null,
                    Section: section, UsedSections: sections, SceneLabel: caption));
                continue;
            }
            var key = (binding.AssetId, templateId, parameter.TemplateItemId);
            if (requirements.TryGetValue(key, out var existing))
            {
                var merged = SortSections(existing.UsedSections!.Concat(sections));
                requirements[key] = existing with
                {
                    SceneKeys = existing.SceneKeys.Append(source.SceneKey).Distinct(StringComparer.Ordinal).ToArray(),
                    SceneLabel = $"{existing.SceneLabel}, {caption}",
                    Section = PrimarySection(merged), UsedSections = merged
                };
                continue;
            }
            requirements[key] = new($"a{binding.AssetId}-t{templateId}-p{parameter.TemplateItemId}",
                [source.SceneKey], binding.AssetId, assets.GetPath(binding.AssetId), templateId,
                point.Asset!.TemplateName ?? "", parameter.TemplateItemId, source.ParameterKey,
                point.Label, point.Unit, point.Status, parameter.TagId, parameter.TagName, point.Asset.BindingId,
                point.Asset.BindingUpdatedAt, section, sections, caption, instance?.CollectionAssetId, parameter.SourceRevision);
        }
        return [.. requirements.Values, .. unavailable];
    }

    private static string[] SortSections(IEnumerable<string> sections) =>
        ScreenTemplateCatalog.Regions.Where(sections.ToHashSet(StringComparer.Ordinal).Contains).ToArray();

    // Shared points are maintained at their process-parameter row when one exists.
    private static string PrimarySection(string[] sections) =>
        sections.Contains("unit-parameters") ? "unit-parameters" : sections[0];

    /// <summary>Parses an uploaded workbook against the current requirement range and stages an Equipment batch when every row resolves.</summary>
    public async Task<BindingImportPreview> PreviewImportAsync(Guid id, Stream file, CancellationToken ct, Guid? draftId = null)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var scope = await ScopeAsync(screen, draftId, ct);
        var requirements = await BuildRequirementsAsync(scope, assets, ct);
        var (parsedChanges, parseIssues) = workbook.Parse(file, screen, scope.View, ImportRevision(scope, requirements), requirements);
        if (parseIssues.Count > 0)
            return new(screen.Screen.Id, screen.Screen.ActiveVersion, scope.View.Revision, null, null, parseIssues);
        if (parsedChanges.Count == 0)
            // Blank Tag cells keep the current state; nothing to stage.
            return new(screen.Screen.Id, screen.Screen.ActiveVersion, scope.View.Revision, null, null, []);

        return await StageChangesAsync(scope, assets, requirements, parsedChanges, ct);
    }

    private async Task<BindingImportPreview> StageChangesAsync(BindingScope scope, AssetCatalog assets,
        IReadOnlyList<ImportRequirement> requirements, IReadOnlyList<WorkbookChange> changes, CancellationToken ct)
    {
        var screen = scope.Detail;
        var issueRows = new List<BindingImportRow>();
        var targetAssets = changes.SelectMany(change => OpcPointRules.ExplicitTagId().IsMatch(change.TagInput)
            ? assets.TagOwners(change.Requirement.AssetId, change.Requirement.CollectionAssetId) : new[] { change.Requirement.AssetId });
        var tagsByAsset = await SourceReads.ByAssetAsync(targetAssets, equipmentCatalog.GetTagsAsync, ct);
        var requested = new List<(WorkbookChange Change, int TargetTagId)>(changes.Count);
        foreach (var change in changes)
        {
            var (tagId, issue) = ResolveTag(change, assets, tagsByAsset);
            if (issue is not null)
                issueRows.Add(change.IssueRow(issue));
            else if (tagId != change.Requirement.CurrentTagId)
                requested.Add((change, tagId!.Value));
        }
        if (scope.Bindings.Plan is not null)
        {
            var proposed = requested.ToDictionary(e => e.Change.Requirement.ReferenceKey, e => (int?)e.TargetTagId);
            var duplicates = DuplicateMeasurements(requirements, proposed);
            foreach (var entry in requested.Where(e => duplicates.Contains(e.Change.Requirement.ReferenceKey)))
                issueRows.Add(entry.Change.IssueRow("duplicate_equipment_measurement"));
        }
        if (issueRows.Count > 0 || requested.Count == 0)
            return new(screen.Screen.Id, screen.Screen.ActiveVersion, scope.View.Revision, null, null, issueRows);

        var templateIds = requested.Select(entry => entry.Change.Requirement.TemplateId).Distinct().ToArray();
        var rows = requested.Select(entry =>
        {
            var requirement = entry.Change.Requirement;
            return new EquipmentBatchRowRequest(requirement.AssetId, requirement.TemplateItemId, entry.TargetTagId,
                requirement.TemplateId, new(requirement.CurrentTagId, requirement.BindingId, requirement.BindingUpdatedAt));
        }).ToArray();
        var sourceContext = scope.Context;
        await RequireCurrentSourceContextAsync(screen.Screen.Id, sourceContext, ct);
        var staged = await equipmentBindings.PreviewBatchAsync(new(templateIds.Length == 1 ? templateIds[0] : null,
            sourceContext, null, rows), ct);
        return MapPreview(scope, requested, staged);
    }

    public async Task<BindingImportReceipt> ApplyImportAsync(Guid id, Guid batchId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var batch = await RequireScreenBatchAsync(screen, batchId, ct);
        if (batch.Status == "applied")
            return MapReceipt(batch);
        // The workbook was generated for a specific screen version; a scene or
        // template change since the preview invalidates the staged ids.
        var scope = await BatchScopeAsync(screen, batch.SourceContext, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var requirements = await BuildRequirementsAsync(scope, assets, ct);
        RequireRowsInScreen(batch, requirements);
        if (scope.Bindings.Plan is not null)
            await RequireValidTargetsAsync(assets, batch, requirements, ct);
        await RequireCurrentSourceContextAsync(id, batch.SourceContext, ct);
        var applied = await equipmentBindings.ApplyBatchAsync(batchId, ct);
        return MapReceipt(applied);
    }

    public async Task<BindingImportReceipt> GetImportAsync(Guid id, Guid batchId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        return MapReceipt(await RequireScreenBatchAsync(screen, batchId, ct));
    }

    public async Task<BindingImportPreview> RestoreImportPreviewAsync(Guid id, Guid batchId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var batch = await RequireScreenBatchAsync(screen, batchId, ct);
        var scope = await ScopeAsync(screen, null, ct);
        var requirements = await BuildRequirementsAsync(scope, await screens.GetAssetCatalogAsync(screen.Screen, ct), ct);
        RequireRowsInScreen(batch, requirements);
        var sourceContext = scope.Context;
        await RequireCurrentSourceContextAsync(id, sourceContext, ct);
        var restored = await equipmentBindings.RestoreBatchPreviewAsync(batchId, sourceContext, ct);
        var byKey = requirements.Where(requirement => requirement.TemplateItemId > 0)
            .ToDictionary(requirement => (requirement.AssetId, requirement.TemplateItemId));
        var rows = restored.Rows.Select(row =>
        {
            var requirement = byKey.GetValueOrDefault((row.AssetNodeId, row.TemplateItemId));
            return new BindingImportRow(0, requirement?.ReferenceKey ?? "",
                string.Join(",", requirement?.SceneKeys ?? (IReadOnlyList<string>)[]),
                requirement?.AssetPath ?? "", requirement?.TemplateName ?? "", row.ParameterKey,
                requirement?.Label ?? row.ParameterKey, requirement?.Unit, row.IssueCode is null ? "restore_preview" : "rejected",
                row.OldTagId, row.OldTagName, row.NewTagId, row.NewTagName, row.IssueCode);
        }).ToArray();
        var issueRows = restored.Issues.Select(issue => new BindingImportRow(0, "", "", "", "", issue.Code, "", null,
            "rejected", null, null, null, null, issue.Code)).ToArray();
        return new(screen.Screen.Id, screen.Screen.ActiveVersion, scope.View.Revision,
            restored.BatchId, restored.ExpiresAt, [.. rows, .. issueRows]);
    }

    // ---- existing-binding migration checklist (read-only; FR-017) ----

    private static readonly JsonSerializerOptions LegacyJson = new(JsonSerializerDefaults.Web);

    /// <summary>Shape of versions written before the Equipment-catalog move; legacy rows carry concrete tag ids.</summary>
    internal sealed record LegacyScene(string SceneKey, int AssetId, int? ParameterTemplateId = null);
    internal sealed record LegacyPoint(string PointKey, string SceneKey, int AssetId, int TagId,
        double? LowLimit = null, double? HighLimit = null);
    internal sealed record LegacyScreenBindings(
        IReadOnlyList<LegacyScene> Scenes, IReadOnlyList<LegacyPoint> Points);

    /// <summary>
    /// Compares legacy point bindings (stored in versions written before the
    /// Equipment-catalog move) with the current Equipment resolution. The
    /// checklist never writes; actual data moves follow the operational runbook.
    /// </summary>
    public async Task<IReadOnlyList<MigrationRow>> MigrationChecklistAsync(Guid id, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var rows = new List<MigrationRow>();
        foreach (var stored in await store.ListRawVersionsAsync(id, ct))
        {
            var legacy = ParseLegacy(stored.BindingsJson);
            var scenes = legacy.Scenes.ToDictionary(scene => scene.SceneKey, StringComparer.Ordinal);
            foreach (var point in legacy.Points)
            {
                if (!scenes.TryGetValue(point.SceneKey, out var scene) || scene.AssetId <= 0 ||
                    scene.ParameterTemplateId is not > 0 || !assets.Contains(scene.AssetId))
                {
                    rows.Add(new(stored.Version.Version, point.PointKey, point.SceneKey, point.AssetId,
                        point.TagId, null, null, null, point.LowLimit, point.HighLimit, "scene_needs_template"));
                    continue;
                }
                var resolved = await equipmentBindings.ResolveBatchAsync(
                    scene.ParameterTemplateId!.Value, [scene.AssetId], [point.PointKey], ct);
                var parameter = resolved.Assets.FirstOrDefault(asset => asset.AssetNodeId == scene.AssetId && asset.Error is null)
                    ?.Parameters.FirstOrDefault(item => item.Key == point.PointKey);
                var outcome = parameter is null ? "parameter_missing"
                    : parameter.TagId == point.TagId ? "reuse"
                    : parameter.TagId is null ? "unbound"
                    : "conflict";
                rows.Add(new(stored.Version.Version, point.PointKey, point.SceneKey, point.AssetId,
                    point.TagId, parameter?.TagName, parameter?.TagId, parameter?.EngineeringUnit,
                    point.LowLimit, point.HighLimit, outcome));
            }
        }
        return rows;
    }

    private static LegacyScreenBindings ParseLegacy(string json)
    {
        try
        {
            var parsed = JsonSerializer.Deserialize<LegacyScreenBindings>(json, LegacyJson);
            // Versions written by the current model carry no points at all.
            return new(parsed?.Scenes ?? [], parsed?.Points ?? []);
        }
        catch (JsonException)
        {
            return new([], []);
        }
    }

    private async Task<EquipmentBatch> RequireScreenBatchAsync(ScreenDetail screen, Guid batchId, CancellationToken ct)
    {
        var batch = await equipmentBindings.FindBatchAsync(batchId, ct)
            ?? throw EarlyWarningException.Missing("The import batch is unavailable for this screen.");
        if (!BelongsToScreen(batch.SourceContext, screen.Screen.Id))
            throw EarlyWarningException.Missing("The import batch is unavailable for this screen.");
        return batch;
    }

    /// <summary>Resolves the target tag of one workbook change; returns the tag id or an issue code.</summary>
    private static (int? TagId, string? Issue) ResolveTag(WorkbookChange change, AssetCatalog assets,
        IReadOnlyDictionary<int, SourceResult<EquipmentTag>> tagsByAsset)
    {
        var requirement = change.Requirement;
        EquipmentTag? tag;
        var explicitRef = OpcPointRules.ExplicitTagId().Match(change.TagInput);
        if (explicitRef.Success)
        {
            // Explicit ids may point at child assets inside the cockpit scope.
            if (!int.TryParse(explicitRef.Groups[1].Value, out var parsed) || parsed <= 0)
                return (null, "invalid_tag_reference");
            tag = assets.TagOwners(requirement.AssetId, requirement.CollectionAssetId)
                .SelectMany(assetId => tagsByAsset[assetId].Items.Where(candidate => candidate.AssetId == assetId))
                .FirstOrDefault(candidate => candidate.Id == parsed);
            if (tag is null)
                return (null, "tag_out_of_scope");
        }
        else
        {
            var group = tagsByAsset[requirement.AssetId];
            if (group.Error is not null)
                return (null, group.Error == "access_denied" ? CockpitQueries.StatusUnauthorized : CockpitQueries.StatusUnavailable);
            var matches = group.Items
                .Where(candidate => candidate.AssetId == requirement.AssetId &&
                    string.Equals(candidate.Name, change.TagInput, StringComparison.OrdinalIgnoreCase))
                .Take(2).ToArray();
            if (matches.Length != 1)
                return (null, "tag_not_found_or_ambiguous");
            tag = matches[0];
        }

        return (tag.Id, tag.Id == requirement.CurrentTagId ? null : OpcPointRules.CheckCompatible(tag, requirement.Unit));
    }

    private static BindingImportPreview MapPreview(BindingScope scope,
        IReadOnlyList<(WorkbookChange Change, int TargetTagId)> requested, EquipmentBatchPreview staged)
    {
        var screen = scope.Detail;
        var outcome = staged.Rows.ToDictionary(row => (row.AssetNodeId, row.TemplateItemId));
        var rows = requested.Select(entry =>
        {
            var requirement = entry.Change.Requirement;
            var result = outcome.GetValueOrDefault((requirement.AssetId, requirement.TemplateItemId));
            if (result?.IssueCode == CockpitQueries.StatusUnauthorized)
                return new BindingImportRow(entry.Change.Row, "", "", "", "", "", "", null,
                    "rejected", null, null, null, null, CockpitQueries.StatusUnauthorized, entry.Change.Sheet);
            return new BindingImportRow(entry.Change.Row, requirement.ReferenceKey, string.Join(",", requirement.SceneKeys),
                requirement.AssetPath ?? "", requirement.TemplateName, requirement.ParameterKey,
                requirement.Label, requirement.Unit, requirement.Status,
                result?.OldTagId, result?.OldTagName, result?.NewTagId, result?.NewTagName,
                result is null ? CockpitQueries.StatusUnavailable : result.IssueCode, entry.Change.Sheet);
        }).ToArray();
        var batchIssues = staged.Issues.Select(issue => new BindingImportRow(0, "", "", "", "", issue.Code, "", null,
            "rejected", null, null, null, null, issue.Code)).ToArray();
        return new(screen.Screen.Id, screen.Screen.ActiveVersion, scope.View.Revision,
            staged.BatchId, staged.ExpiresAt, [.. rows, .. batchIssues]);
    }

    private static BindingImportReceipt MapReceipt(EquipmentBatch batch) => new(
        batch.BatchId, batch.Status, batch.AppliedAt, batch.AppliedBy, batch.RestoresBatchId,
        [.. batch.Rows.Select(row => new BindingImportRow(0, "", "", "", "", row.ParameterKey, "", null,
            batch.Status, row.OldTagId, row.OldTagName, row.NewTagId, row.NewTagName, row.IssueCode))]);

    private async Task RequireCurrentSourceContextAsync(Guid screenId, string? expectedContext, CancellationToken ct)
    {
        var current = await screens.RequireAsync(screenId, edit: true, ct);
        await BatchScopeAsync(current, expectedContext, ct);
    }

    private static string ImportRevision(BindingScope scope, IReadOnlyList<ImportRequirement> requirements) =>
        CockpitQueries.ComputeHash([
            scope.Context,
            .. requirements.OrderBy(row => row.ReferenceKey, StringComparer.Ordinal)
                .ThenBy(row => row.SceneKeys[0], StringComparer.Ordinal)
                .ThenBy(row => row.ParameterKey, StringComparer.Ordinal)
                .Select(row => JsonSerializer.Serialize(new
                {
                    row.ReferenceKey, row.SceneKeys, row.AssetId, row.TemplateId, row.TemplateItemId, row.ParameterKey,
                    row.Status, row.Unit, row.CurrentTagId, row.CurrentTagName, row.BindingId, row.SourceRevision, row.CollectionAssetId, BindingVersion = row.BindingUpdatedAt?.Ticks
                })),
        ]);

    private static void RequireRowsInScreen(EquipmentBatch batch, IReadOnlyList<ImportRequirement> requirements)
    {
        var allowed = requirements.Where(row => row.ReferenceKey.Length > 0)
            .Select(row => (row.AssetId, TemplateId: (int?)row.TemplateId, row.TemplateItemId)).ToHashSet();
        if (batch.Rows.Any(row => !allowed.Contains((row.AssetNodeId, row.TemplateId ?? batch.TemplateId, row.TemplateItemId))))
            throw EarlyWarningException.Conflict("One or more batch rows are unavailable in the current screen configuration.");
    }

    internal static bool BelongsToScreen(string? sourceContext, Guid screenId) =>
        sourceContext?.StartsWith($"early-warning:screen={screenId:N};", StringComparison.Ordinal) == true;


}

public sealed record MigrationRow(int Version, string ParameterKey, string SceneKey, int AssetId,
    int? LegacyTagId, string? CurrentTagName, int? CurrentTagId, string? Unit,
    double? LowLimit, double? HighLimit, string Outcome);

/// <summary>Shared rules for OPC tags that may feed numeric cockpit parameters.</summary>
public static partial class OpcPointRules
{
    private static readonly HashSet<string> NumericTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "SByte", "Byte", "Int16", "UInt16", "Int32", "UInt32", "Int64", "UInt64",
        "Short", "UShort", "Int", "UInt", "Long", "ULong", "Float", "Double", "Decimal"
    };

    public static bool IsNumeric(string type) => NumericTypes.Contains(type);

    public const string SubscriptionRequired = "subscription_required";

    public static bool SupportsLiveUpdates(string? mode) =>
        mode is "Subscription" or "SubscriptionAndPolling" or "Computed";

    public static bool CanRead(EquipmentTag tag) =>
        tag.IsActive &&
        (string.Equals(tag.AccessMode, "Read", StringComparison.OrdinalIgnoreCase) ||
         string.Equals(tag.AccessMode, "ReadWrite", StringComparison.OrdinalIgnoreCase)) &&
        (string.Equals(tag.CollectionMode, "Computed", StringComparison.OrdinalIgnoreCase) ||
         (tag.OpcServerId > 0 && !string.IsNullOrWhiteSpace(tag.Address)));

    /// <summary>Null when the tag can feed the parameter; otherwise a stable issue code.</summary>
    public static string? CheckCompatible(EquipmentTag tag, string? expectedUnit)
    {
        if (!CanRead(tag))
            return "tag_not_readable";
        if (!SupportsLiveUpdates(tag.CollectionMode))
            return SubscriptionRequired;
        if (!NumericTypes.Contains(tag.DataType))
            return "data_type_mismatch";
        if (!string.Equals(tag.EngineeringUnits?.Trim(), expectedUnit?.Trim(), StringComparison.OrdinalIgnoreCase))
            return "engineering_unit_mismatch";
        return null;
    }

    [GeneratedRegex(@"^id:(\d+)$", RegexOptions.IgnoreCase)]
    public static partial Regex ExplicitTagId();
}
