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
    IReadOnlyList<string>? UsedSections = null);

public sealed record PointRequirements(string BindingRevision, IReadOnlyList<ImportRequirement> Rows,
    IReadOnlyDictionary<string, string> Sections);
public sealed record PointTagChoice(int Id, string Name, string AssetPath, string? EngineeringUnits, int? ServerId);
public sealed record PointBindingInput(string ReferenceKey, int TagId, int? ExpectedTagId, string BindingRevision);
public sealed record SceneConfigurationOptions(IReadOnlyList<string> Scenes, IReadOnlyList<AssetChoice> Assets,
    IReadOnlyList<EquipmentParameterTemplate> Templates);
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
        await ValidateAsync(screen, expectedDraftId, bindings, requireScene: false, ct);
        return await store.SaveDraftAsync(id, expectedDraftId, bindings, ct);
    }

    public async Task<BindingVersion> ApplyAsync(Guid id, Guid expectedDraftId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var userId = access.UserId ?? throw EarlyWarningException.Denied();
        if (await store.FindAppliedDraftAsync(id, expectedDraftId, ct) is { } applied)
            return applied;
        await ValidateAsync(screen, expectedDraftId, screen.Draft.Bindings, requireScene: true, ct);
        return await store.ApplyAsync(id, expectedDraftId, userId, ct);
    }

    public async Task<IReadOnlyList<BindingVersion>> VersionsAsync(Guid id, CancellationToken ct)
    {
        await screens.RequireAsync(id, edit: true, ct);
        return await store.ListVersionsAsync(id, ct);
    }

    public async Task<BindingDraft> RestoreAsync(Guid id, int version, Guid expectedDraftId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var old = await store.FindVersionAsync(id, version, ct) ?? throw EarlyWarningException.Missing("Binding version not found.");
        EnsureDraft(screen.Draft, expectedDraftId);
        // Preserve old references in the draft so the operator can correct retired assets before applying it.
        return await store.SaveDraftAsync(id, expectedDraftId, old.Bindings, ct);
    }

    public static void EnsureDraft(BindingDraft draft, Guid expectedDraftId)
    {
        if (draft.DraftId != expectedDraftId)
            throw EarlyWarningException.Conflict("The binding draft changed. Reload it and retry.");
    }

    // ---- OPC import workflow ----

    public async Task<byte[]> ExportImportAsync(Guid id, CancellationToken ct, IReadOnlyCollection<string>? referenceKeys = null)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var requirements = await BuildRequirementsAsync(screen, assets, ct);
        var revision = ImportRevision(screen, requirements);
        var selected = SelectExportRequirements(requirements, referenceKeys);
        return workbook.Export(screen, template, revision, selected);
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
        return new(template.Scenes, assets.Choices, templates.Where(item => item.IsEnabled).ToArray());
    }

    public async Task<SceneTemplateCoverage> SceneTemplateCoverageAsync(Guid id, string sceneKey, int assetId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        if (!template.Scenes.Contains(sceneKey) || !assets.Contains(assetId))
            throw EarlyWarningException.Missing("The scene or asset is unavailable for this screen.");

        var requiredKeys = template.ParameterKeysForScene(sceneKey);
        var assetType = assets.GetAssetType(assetId);
        var candidates = (await equipmentCatalog.GetParameterTemplatesAsync(ct))
            .Where(item => item.IsEnabled && IsApplicable(item, assetType))
            .Select(item => new SceneBinding(sceneKey, assetId, item.Id)).ToArray();
        if (requiredKeys.Count == 0)
            return new(requiredKeys, candidates.Select(scene => new SceneTemplateMatch(scene.ParameterTemplateId!.Value, [], 0, null)).ToArray());

        var resolved = await SourceReads.ByParameterTemplateAsync(candidates, template, equipmentBindings, ct);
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
            if (asset.Parameters.Any(parameter => IsUnauthorized(parameter, assets, assetId)))
            {
                matches.Add(new(templateId, [], 0, CockpitQueries.StatusUnauthorized));
                continue;
            }
            var available = asset.Parameters.Where(item => item.TemplateItemId > 0).ToDictionary(item => item.Key, StringComparer.Ordinal);
            var missing = requiredKeys.Where(key => !available.ContainsKey(key)).ToArray();
            var boundCount = requiredKeys.Count(key => available.TryGetValue(key, out var item) &&
                item.Status == CockpitQueries.StatusBound && item.TagId is not null);
            matches.Add(new(templateId, missing, boundCount, null));
        }
        return new(requiredKeys, matches);
    }

    private static bool IsApplicable(EquipmentParameterTemplate item, string? assetType) =>
        string.IsNullOrEmpty(item.TargetAssetNodeTypeCode) || string.Equals(item.TargetAssetNodeTypeCode, assetType, StringComparison.OrdinalIgnoreCase);

    private static bool IsUnauthorized(EquipmentResolvedParameter parameter, AssetCatalog assets, int assetId) =>
        parameter.Status == CockpitQueries.StatusUnauthorized ||
        (parameter.TagId is not null && (parameter.TagAssetNodeId is not int ownerId || !assets.IsWithin(ownerId, assetId)));

    public async Task<PointRequirements> PointRequirementsAsync(Guid id, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var rows = await BuildRequirementsAsync(screen, await screens.GetAssetCatalogAsync(screen.Screen, ct), ct);
        var sections = ScreenTemplateCatalog.SectionLabels
            .Where(section => rows.Any(row => row.UsedSections!.Contains(section.Key)))
            .ToDictionary(section => section.Key, section => section.Value, StringComparer.Ordinal);
        return new(ImportRevision(screen, rows), rows, sections);
    }

    public async Task<IReadOnlyList<PointTagChoice>> PointTagsAsync(Guid id, string referenceKey, string? query, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var requirements = await BuildRequirementsAsync(screen, assets, ct);
        var requirement = RequirePoint(requirements, referenceKey);
        if (query?.Length > 200)
            throw EarlyWarningException.Invalid("Search for a tag using at most 200 characters.");

        var search = query?.Trim() ?? "";
        var owners = assets.Within(requirement.AssetId);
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

    public async Task<BindingImportPreview> PreviewPointAsync(Guid id, PointBindingInput input, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var requirements = await BuildRequirementsAsync(screen, assets, ct);
        var requirement = RequirePoint(requirements, input.ReferenceKey);
        if (input.BindingRevision != ImportRevision(screen, requirements) || input.ExpectedTagId != requirement.CurrentTagId)
            throw EarlyWarningException.Conflict("The screen or point binding changed. Refresh the point list.");
        if (input.TagId <= 0)
            throw EarlyWarningException.Invalid("Select an Equipment tag.");
        if (input.TagId == requirement.CurrentTagId)
            return new(id, screen.Screen.ActiveVersion, template.Revision, null, null, []);

        return await StageChangesAsync(screen, assets, [new(0, requirement, $"id:{input.TagId}")], ct);
    }

    private static ImportRequirement RequirePoint(IEnumerable<ImportRequirement> rows, string referenceKey) =>
        rows.FirstOrDefault(row => row.ReferenceKey.Length > 0 && row.ReferenceKey == referenceKey)
        ?? throw EarlyWarningException.Missing("The point is unavailable in the current screen.");

    /// <summary>
    /// Builds the deduplicated parameter requirement list from the packed
    /// template and the published scene bindings (the draft is used while the
    /// screen has no active version yet, so a site can import during setup).
    /// Cards sharing one Equipment parameter instance merge into one row.
    /// </summary>
    private async Task<IReadOnlyList<ImportRequirement>> BuildRequirementsAsync(
        ScreenDetail screen, AssetCatalog assets, CancellationToken ct)
    {
        var bindings = screen.Screen.ActiveVersion is not null
            ? (await screens.RequirePublishedAsync(screen.Screen, null, ct)).Bindings
            : screen.Draft.Bindings;
        var scenes = bindings.Scenes
            .Where(scene => scene.ParameterTemplateId is > 0 && assets.Contains(scene.AssetId))
            .ToArray();
        var resolved = await SourceReads.ByParameterTemplateAsync(scenes, template, equipmentBindings, ct);

        var requirements = new Dictionary<(int AssetId, int TemplateId, int TemplateItemId), ImportRequirement>();
        var unavailable = new List<ImportRequirement>();
        foreach (var cards in template.Cards.GroupBy(card => card.Source))
        {
            var source = cards.Key;
            var scene = scenes.FirstOrDefault(item => item.SceneKey == source.SceneKey);
            var sections = SortSections(cards.Select(card => card.Region));
            var group = scene is null ? null : resolved[(scene.AssetId, scene.ParameterTemplateId!.Value)];
            var asset = group?.Items.FirstOrDefault(item => item.AssetNodeId == scene!.AssetId);
            if (scene is null || asset is null || asset.Error is not null)
            {
                unavailable.Add(new("", [source.SceneKey], scene?.AssetId ?? 0,
                    scene is null ? null : assets.GetPath(scene.AssetId), scene?.ParameterTemplateId ?? 0,
                    "", 0, source.ParameterKey, source.ParameterKey, null,
                    scene is null ? CockpitQueries.StatusSceneUnbound
                        : asset?.Error == CockpitQueries.StatusUnauthorized || group?.Error == "access_denied"
                            ? CockpitQueries.StatusUnauthorized : CockpitQueries.StatusUnavailable, null, null,
                    Section: PrimarySection(sections), UsedSections: sections));
                continue;
            }
            var parameter = asset.Parameters.FirstOrDefault(item => item.Key == source.ParameterKey);
            if (parameter is null || parameter.TemplateItemId == 0)
            {
                unavailable.Add(new("", [source.SceneKey], scene.AssetId, assets.GetPath(scene.AssetId),
                    scene.ParameterTemplateId!.Value, asset.TemplateName ?? "", 0, source.ParameterKey,
                    parameter?.NameZh ?? parameter?.NameEn ?? source.ParameterKey, parameter?.EngineeringUnit,
                    CockpitQueries.StatusParameterMissing, null, null, Section: PrimarySection(sections), UsedSections: sections));
                continue;
            }
            var key = (scene.AssetId, scene.ParameterTemplateId!.Value, parameter.TemplateItemId);
            if (requirements.TryGetValue(key, out var existing))
            {
                var mergedSections = SortSections(existing.UsedSections!.Concat(sections));
                requirements[key] = existing with
                {
                    SceneKeys = existing.SceneKeys.Append(source.SceneKey).Distinct(StringComparer.Ordinal).ToArray(),
                    Section = PrimarySection(mergedSections),
                    UsedSections = mergedSections,
                };
                continue;
            }
            var disallowed = IsUnauthorized(parameter, assets, scene.AssetId);
            requirements[key] = new(
                disallowed ? "" : $"a{scene.AssetId}-t{scene.ParameterTemplateId.Value}-p{parameter.TemplateItemId}",
                [source.SceneKey], scene.AssetId, assets.GetPath(scene.AssetId),
                scene.ParameterTemplateId.Value, asset.TemplateName ?? "", parameter.TemplateItemId, source.ParameterKey,
                parameter.NameZh ?? parameter.NameEn ?? parameter.Key, parameter.EngineeringUnit,
                disallowed ? CockpitQueries.StatusUnauthorized : parameter.Status,
                disallowed ? null : parameter.TagId, disallowed ? null : parameter.TagName,
                asset.BindingId, asset.BindingUpdatedAt, PrimarySection(sections), sections);
        }
        return [.. requirements.Values, .. unavailable];
    }

    private static string[] SortSections(IEnumerable<string> sections) =>
        ScreenTemplateCatalog.Regions.Where(sections.ToHashSet(StringComparer.Ordinal).Contains).ToArray();

    // Shared points are maintained at their process-parameter row when one exists.
    private static string PrimarySection(string[] sections) =>
        sections.Contains("unit-parameters") ? "unit-parameters" : sections[0];

    /// <summary>Parses an uploaded workbook against the current requirement range and stages an Equipment batch when every row resolves.</summary>
    public async Task<BindingImportPreview> PreviewImportAsync(Guid id, Stream file, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var requirements = await BuildRequirementsAsync(screen, assets, ct);
        var (parsedChanges, parseIssues) = workbook.Parse(file, screen, template, ImportRevision(screen, requirements), requirements);
        if (parseIssues.Count > 0)
            return new(screen.Screen.Id, screen.Screen.ActiveVersion, template.Revision, null, null, parseIssues);
        if (parsedChanges.Count == 0)
            // Blank Tag cells keep the current state; nothing to stage.
            return new(screen.Screen.Id, screen.Screen.ActiveVersion, template.Revision, null, null, []);

        return await StageChangesAsync(screen, assets, parsedChanges, ct);
    }

    private async Task<BindingImportPreview> StageChangesAsync(ScreenDetail screen, AssetCatalog assets,
        IReadOnlyList<WorkbookChange> changes, CancellationToken ct)
    {
        var issueRows = new List<BindingImportRow>();
        var targetAssets = changes.SelectMany(change => OpcPointRules.ExplicitTagId().IsMatch(change.TagInput)
            ? assets.Within(change.Requirement.AssetId) : new[] { change.Requirement.AssetId });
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
        if (issueRows.Count > 0 || requested.Count == 0)
            return new(screen.Screen.Id, screen.Screen.ActiveVersion, template.Revision, null, null, issueRows);

        var templateIds = requested.Select(entry => entry.Change.Requirement.TemplateId).Distinct().ToArray();
        var rows = requested.Select(entry =>
        {
            var requirement = entry.Change.Requirement;
            return new EquipmentBatchRowRequest(requirement.AssetId, requirement.TemplateItemId, entry.TargetTagId,
                requirement.TemplateId, new(requirement.CurrentTagId, requirement.BindingId, requirement.BindingUpdatedAt));
        }).ToArray();
        var sourceContext = SourceContext(screen);
        await RequireCurrentSourceContextAsync(screen.Screen.Id, sourceContext, ct);
        var staged = await equipmentBindings.PreviewBatchAsync(new(templateIds.Length == 1 ? templateIds[0] : null,
            sourceContext, null, rows), ct);
        return MapPreview(screen, requested, staged);
    }

    public async Task<BindingImportReceipt> ApplyImportAsync(Guid id, Guid batchId, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var batch = await RequireScreenBatchAsync(screen, batchId, ct);
        if (batch.Status == "applied")
            return MapReceipt(batch);
        // The workbook was generated for a specific screen version; a scene or
        // template change since the preview invalidates the staged ids.
        if (batch.SourceContext != SourceContext(screen))
            throw EarlyWarningException.Conflict("The screen configuration changed since the preview. Re-export the workbook and preview again.");
        var requirements = await BuildRequirementsAsync(screen, await screens.GetAssetCatalogAsync(screen.Screen, ct), ct);
        RequireRowsInScreen(batch, requirements);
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
        var requirements = await BuildRequirementsAsync(screen, await screens.GetAssetCatalogAsync(screen.Screen, ct), ct);
        RequireRowsInScreen(batch, requirements);
        var sourceContext = SourceContext(screen);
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
        return new(screen.Screen.Id, screen.Screen.ActiveVersion, template.Revision,
            restored.BatchId, restored.ExpiresAt, [.. rows, .. issueRows]);
    }

    // ---- existing-binding migration checklist (read-only; FR-017) ----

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
            tag = assets.Within(requirement.AssetId)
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

    private BindingImportPreview MapPreview(ScreenDetail screen,
        IReadOnlyList<(WorkbookChange Change, int TargetTagId)> requested, EquipmentBatchPreview staged)
    {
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
        return new(screen.Screen.Id, screen.Screen.ActiveVersion, template.Revision,
            staged.BatchId, staged.ExpiresAt, [.. rows, .. batchIssues]);
    }

    private static BindingImportReceipt MapReceipt(EquipmentBatch batch) => new(
        batch.BatchId, batch.Status, batch.AppliedAt, batch.AppliedBy, batch.RestoresBatchId,
        [.. batch.Rows.Select(row => new BindingImportRow(0, "", "", "", "", row.ParameterKey, "", null,
            batch.Status, row.OldTagId, row.OldTagName, row.NewTagId, row.NewTagName, row.IssueCode))]);

    private string SourceContext(ScreenDetail screen) =>
        $"early-warning:screen={screen.Screen.Id:N};version={screen.Screen.ActiveVersion ?? 0};template={template.Revision};draft={PendingDraftId(screen):N}";

    private async Task RequireCurrentSourceContextAsync(Guid screenId, string? expectedContext, CancellationToken ct)
    {
        var current = await screens.RequireAsync(screenId, edit: true, ct);
        if (SourceContext(current) != expectedContext)
            throw EarlyWarningException.Conflict("The screen configuration changed. Re-export the workbook and preview again.");
    }

    private static Guid? PendingDraftId(ScreenDetail screen) => screen.Screen.ActiveVersion is null ? screen.Draft.DraftId : null;

    private string ImportRevision(ScreenDetail screen, IReadOnlyList<ImportRequirement> requirements) =>
        CockpitQueries.ComputeHash([
            $"{screen.Screen.Id:N}:{screen.Screen.ActiveVersion}:{PendingDraftId(screen):N}:{template.Revision}",
            .. requirements.OrderBy(row => row.ReferenceKey, StringComparer.Ordinal)
                .ThenBy(row => row.SceneKeys[0], StringComparer.Ordinal)
                .ThenBy(row => row.ParameterKey, StringComparer.Ordinal)
                .Select(row => JsonSerializer.Serialize(new
                {
                    row.ReferenceKey, row.SceneKeys, row.AssetId, row.TemplateId, row.TemplateItemId, row.ParameterKey,
                    row.Status, row.Unit, row.CurrentTagId, row.CurrentTagName, row.BindingId, BindingVersion = row.BindingUpdatedAt?.Ticks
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

    private async Task ValidateAsync(ScreenDetail screen, Guid expectedDraftId, ScreenBindings bindings, bool requireScene, CancellationToken ct)
    {
        EnsureDraft(screen.Draft, expectedDraftId);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var issues = await validator.ValidateAsync(bindings, assets, requireScene, ct);
        if (issues.Count == 0 && requireScene)
            issues = await ValidateParameterTemplatesAsync(bindings.Scenes, assets, ct);
        if (issues.Count > 0)
            throw new EarlyWarningException("invalid_bindings", 422, "One or more data bindings are invalid.", issues);
    }

    private async Task<IReadOnlyList<BindingIssue>> ValidateParameterTemplatesAsync(
        IReadOnlyList<SceneBinding> scenes, AssetCatalog assets, CancellationToken ct)
    {
        var templates = (await equipmentCatalog.GetParameterTemplatesAsync(ct))
            .Where(item => item.IsEnabled).ToDictionary(item => item.Id);
        var issues = new List<BindingIssue>();
        foreach (var scene in scenes)
        {
            if (!templates.TryGetValue(scene.ParameterTemplateId!.Value, out var parameterTemplate))
                issues.Add(new("Scenes", scene.SceneKey, "template_unavailable"));
            else if (!IsApplicable(parameterTemplate, assets.GetAssetType(scene.AssetId)))
                issues.Add(new("Scenes", scene.SceneKey, "template_asset_type_mismatch"));
        }
        if (issues.Count > 0)
            return issues;

        var pointScenes = scenes.Where(scene => template.ParameterKeysForScene(scene.SceneKey).Count > 0).ToArray();
        var resolved = await SourceReads.ByParameterTemplateAsync(pointScenes, template, equipmentBindings, ct);
        foreach (var scene in pointScenes)
        {
            var group = resolved[(scene.AssetId, scene.ParameterTemplateId!.Value)];
            var asset = group.Items.FirstOrDefault(item => item.AssetNodeId == scene.AssetId);
            if (asset is null || asset.Error is not null)
                issues.Add(new("Scenes", scene.SceneKey, group.Error ?? asset?.Error ?? "template_unavailable"));
            else
            {
                var keys = template.ParameterKeysForScene(scene.SceneKey);
                if (!asset.Parameters.Any(item => item.TemplateItemId > 0 && keys.Contains(item.Key)))
                    issues.Add(new("Scenes", scene.SceneKey, "template_parameters_missing"));
            }
        }
        return issues;
    }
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
        if (!NumericTypes.Contains(tag.DataType))
            return "data_type_mismatch";
        if (!string.Equals(tag.EngineeringUnits?.Trim(), expectedUnit?.Trim(), StringComparison.OrdinalIgnoreCase))
            return "engineering_unit_mismatch";
        return null;
    }

    [GeneratedRegex(@"^id:(\d+)$", RegexOptions.IgnoreCase)]
    public static partial Regex ExplicitTagId();
}
