using System.Security.Cryptography;
using System.Text;
using EarlyWarning.Domain;
using OPC.Shared.Models;

namespace EarlyWarning.Application;

/// <summary>
/// Projects a cockpit's runtime picture: packed template cards, published
/// scenes, and per-(scene, parameter) points resolved through the Equipment
/// parameter catalog. History queries re-verify the exact point revision they
/// were authorized against, and hazard reads use the published scene assets.
/// </summary>
public sealed class CockpitQueries(
    ScreenService screens, ScreenTemplateCatalog template, IEquipmentCatalog equipmentCatalog,
    IEquipmentBindings equipmentBindings, IHazardSource hazards, IOpcHistorySource history)
{
    public const string StatusBound = "bound";
    public const string StatusUnbound = "unbound";
    public const string StatusSceneUnbound = "scene_unbound";
    public const string StatusParameterMissing = "parameter_missing";
    public const string StatusTagMissing = "tag_missing";
    public const string StatusTagInactive = "tag_inactive";
    public const string StatusUnavailable = "unavailable";
    public const string StatusUnauthorized = "unauthorized";

    public async Task<RuntimeConfiguration> RuntimeAsync(Guid id, CancellationToken ct, string? focus = null)
    {
        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var bindings = screen.ActiveVersion is null ? ScreenBindings.Empty :
            (await screens.RequirePublishedAsync(screen, null, ct)).Bindings;
        var view = template.Expand(bindings, focus: focus);
        if (focus is not null && bindings.Plan is null)
            throw EarlyWarningException.Missing("No published scene plan is available.");
        var cards = view.Cards.Select(card => new RuntimeCard(card.Id, card.Region, card.Kind, card.FractionDigits,
            card.Source.SceneKey, card.Source.ParameterKey)).ToArray();
        if (screen.ActiveVersion is null)
            return new(screen, view.Revision, null, cards, [], [], []);

        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        var active = view.Scenes.ToHashSet(StringComparer.Ordinal);
        var unavailable = SceneTree.Unavailable(bindings, assets);
        if (focus is not null && unavailable.Contains(focus))
            throw EarlyWarningException.Missing("The selected scene is outside its current asset scope.");
        var scenes = bindings.Scenes.Where(s => active.Contains(s.SceneKey) && !unavailable.Contains(s.SceneKey)).ToArray();
        var readView = focus is null ? view : template.Expand(bindings).ReadScope(bindings, active);
        var measurements = await ScenePointResolver.ResolveAsync(readView, bindings, assets, equipmentBindings, ct, unavailable);
        var resolved = measurements.Where(p => active.Contains(p.Source.SceneKey)).ToArray();
        var points = resolved.Where(p => p.Status == StatusBound).Select(p => p.ToRuntime(screen)).ToArray();
        var issues = resolved.Where(p => p.Status != StatusBound).Select(p => new SourceIssue(p.Key, p.Status)).ToArray();

        // The binding revision covers the resolved set; each point revision only
        // moves when its own binding identity moves, so history checks survive
        // unrelated rebinding elsewhere on the screen.
        var bindingRevision = ComputeHash([
            screen.Id.ToString("N"), screen.ActiveVersion.Value.ToString(),
            .. points.OrderBy(point => point.SceneKey, StringComparer.Ordinal)
                .ThenBy(point => point.ParameterKey, StringComparer.Ordinal)
                .Select(point => point.ReferenceRevision),
            .. issues.OrderBy(issue => issue.Key, StringComparer.Ordinal).Select(issue => $"{issue.Key}:{issue.Code}"),
        ]);
        var instances = bindings.Plan?.Instances.Where(n => active.Contains(n.SceneKey) && !unavailable.Contains(n.SceneKey))
            .Select(n => n with { CollectionAssetId = null }).OrderBy(n => n.SortOrder).ThenBy(n => n.SceneNumber).ToArray();
        var models = bindings.Plan is null ? null : view.RequireTypes().ModelScenes(
            bindings.Plan.Instances.Where(n => active.Contains(n.SceneKey)).ToArray(), unavailable);
        return new(screen, view.Revision, bindingRevision, cards, scenes, points, issues, instances, models);
    }

    public async Task<HistoryResult> HistoryAsync(Guid id, HistoryQuery query, CancellationToken ct)
    {
        if (query.From == default || query.To <= query.From || query.Version <= 0 ||
            string.IsNullOrWhiteSpace(query.SceneKey) || string.IsNullOrWhiteSpace(query.ParameterKey) ||
            string.IsNullOrWhiteSpace(query.ReferenceRevision) ||
            query.SourcePreference is not (TelemetrySourcePreferences.LivePreferred or TelemetrySourcePreferences.ArchiveOnly))
            throw EarlyWarningException.Invalid("Supply an active version, scene and parameter keys, a point revision and a valid time range.");

        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var published = await screens.RequirePublishedAsync(screen, query.Version, ct);
        var resolved = await ResolvePointAsync(screen, published, query.SceneKey, query.ParameterKey, ct)
            ?? throw EarlyWarningException.Missing("The point is unavailable for this screen.");
        if (resolved.Point.ReferenceRevision != query.ReferenceRevision)
            throw EarlyWarningException.Conflict("The point binding changed. Refresh the runtime configuration.");
        var tagId = resolved.Point.TagId!.Value;

        var result = await history.QueryAsync(new()
        {
            TagIds = [tagId],
            StartTimeUtc = query.From.UtcDateTime,
            EndTimeUtc = query.To.UtcDateTime,
            SourcePreference = query.SourcePreference
        }, ct);

        // Re-verify the same reference after the read so a rebinding during
        // the query cannot mix old samples into the new view.
        var currentScreen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var currentPublished = await screens.RequirePublishedAsync(currentScreen, query.Version, ct);
        var current = await ResolvePointAsync(currentScreen, currentPublished, query.SceneKey, query.ParameterKey, ct);
        if (current is null || current.Value.Point.ReferenceRevision != query.ReferenceRevision ||
            current.Value.Point.TagId != tagId ||
            current.Value.Tag.OpcServerId != resolved.Tag.OpcServerId || current.Value.Tag.Address != resolved.Tag.Address)
            throw EarlyWarningException.Conflict("The Equipment tag changed during the history query.");
        if (result.Series.Any(series => series.TagId != tagId))
            throw new EarlyWarningException("invalid_opc_history", 502, "OPC Gateway returned results outside the requested point.");
        return new(published.Version.Version, query.SceneKey, query.ParameterKey, resolved.Point.ReferenceRevision, result);
    }

    /// <summary>
    /// The authorized scene assets of one active screen version, keyed by asset id.
    /// Snapshot reads, history and live subscriptions all resolve their scope here.
    /// </summary>
    public async Task<IReadOnlyDictionary<int, string>> SceneAssetsAsync(
        Guid id, int? version, string? sceneKey, CancellationToken ct)
    {
        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var published = await screens.RequirePublishedAsync(screen, version, ct);
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        return HazardProjection.SceneAssets(template, published, assets, sceneKey);
    }

    /// <summary>
    /// Finds an accessible published screen that owns <paramref name="assetId"/> directly
    /// in its scene bindings, or as a descendant within an authorized cockpit scope.
    /// </summary>
    public async Task<LocatedScreenAsset> LocateByAssetAsync(int assetId, CancellationToken ct)
    {
        if (assetId <= 0)
            throw EarlyWarningException.Invalid("assetId must be a positive integer.");

        var readableScreens = await screens.ListAsync(ct);
        if (readableScreens.Count == 0)
            throw EarlyWarningException.Missing($"No accessible Early Warning screen contains asset {assetId}.");

        var allAssets = await equipmentCatalog.GetAssetsAsync(ct);
        LocatedScreenAsset? fallback = null;

        foreach (var screen in readableScreens.OrderBy(s => s.Name, StringComparer.OrdinalIgnoreCase).ThenBy(s => s.Id))
        {
            if (screen.ActiveVersion is not int version)
                continue;

            PublishedBindings published;
            try
            {
                published = await screens.RequirePublishedAsync(screen, version, ct);
            }
            catch (EarlyWarningException)
            {
                continue;
            }

            var catalog = new AssetCatalog(screen.RootAssetId, allAssets);
            var sceneAssets = HazardProjection.SceneAssets(template, published, catalog, selectedSceneKey: null);
            if (sceneAssets.TryGetValue(assetId, out var directSceneKey))
                return new LocatedScreenAsset(screen.Id, screen.Name, directSceneKey, assetId);

            if (fallback is null && catalog.Contains(assetId))
            {
                var ancestorScene = sceneAssets.FirstOrDefault(pair => catalog.IsWithin(assetId, pair.Key));
                if (!string.IsNullOrEmpty(ancestorScene.Value))
                    fallback = new LocatedScreenAsset(screen.Id, screen.Name, ancestorScene.Value, assetId);
                else if (catalog.IsWithin(assetId, screen.RootAssetId))
                    fallback = new LocatedScreenAsset(screen.Id, screen.Name, null, assetId);
            }
        }

        return fallback ?? throw EarlyWarningException.Missing($"No accessible published Early Warning screen contains asset {assetId}.");
    }

    public async Task<HazardStatusResult> HazardsAsync(Guid id, int? version, string? sceneKey, CancellationToken ct)
    {
        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var published = await screens.RequirePublishedAsync(screen, version, ct);
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        var sceneAssets = HazardProjection.SceneAssets(template, published, assets, sceneKey);

        // Float Assistant owns hazard selection and asset binding; the cockpit only
        // projects its published scene map and keeps what belongs to the asset it asked for.
        var groups = await SourceReads.ByAssetAsync(sceneAssets.Keys, hazards.ListAsync, ct);
        var items = new List<HazardStatus>();
        var issues = new List<SourceIssue>();
        var seen = new HashSet<Guid>();
        foreach (var (assetId, sceneKeyOfAsset) in sceneAssets)
        {
            var group = groups[assetId];
            if (group.Error is { } error)
                issues.Add(new(sceneKeyOfAsset, error));
            // One hazard counts once in the overview, whichever assets report it.
            foreach (var source in group.Items.Where(source =>
                         source.Id != Guid.Empty && source.AssetId == assetId && seen.Add(source.Id)))
                items.Add(HazardStatus.From(sceneKeyOfAsset, source));
        }
        // A publish or access change can occur during the per-asset reads.
        var current = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        await screens.RequirePublishedAsync(current, published.Version.Version, ct);
        return new(published.Version.Version, items, issues.Distinct().ToArray());
    }

    public async Task<HazardEventsResult> EventsAsync(Guid id, Guid hazardId, int? version, string? cursor, int pageSize, CancellationToken ct)
    {
        if (pageSize is < 1 or > 200 || cursor?.Length > 500)
            throw EarlyWarningException.Invalid("Use a page size from 1 to 200 and a valid upstream cursor.");

        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var published = await screens.RequirePublishedAsync(screen, version, ct);
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        // History follows the hazard's current asset, and that exact asset must be a
        // bound scene asset; sitting below one in the hierarchy is not enough.
        var hazard = await hazards.GetAsync(hazardId, ct);
        if (hazard.Id != hazardId ||
            !HazardProjection.SceneAssets(template, published, assets, null).ContainsKey(hazard.AssetId))
            throw EarlyWarningException.Missing("The hazard is unavailable for this screen.");

        // Float Assistant checks this exact asset with the page, so a hazard that
        // moves away in between answers 404 instead of disclosing its history.
        var result = await hazards.GetEventsAsync(hazardId, hazard.AssetId, cursor, pageSize, ct);

        // Re-verify access and version before the page leaves: either may have
        // changed while the upstream read was running.
        var current = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        await screens.RequirePublishedAsync(current, published.Version.Version, ct);
        return new(published.Version.Version, result.Items, result.NextCursor);
    }

    /// <summary>Resolved point plus its Equipment tag; the (scene, parameter) must sit in an authorized bound scene.</summary>
    private async Task<(RuntimePoint Point, EquipmentTag Tag)?> ResolvePointAsync(
        ScreenSummary screen, PublishedBindings published, string sceneKey, string parameterKey, CancellationToken ct)
    {
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        var view = template.Expand(published.Bindings);
        if (!view.ParameterKeysForScene(sceneKey).Contains(parameterKey, StringComparer.Ordinal))
            return null;
        var requested = view.ReadScope(published.Bindings, [sceneKey], parameterKey);
        var readings = await ScenePointResolver.ResolveAsync(requested, published.Bindings, assets, equipmentBindings, ct);
        var point = readings.SingleOrDefault(p => p.Source.SceneKey == sceneKey && p.Source.ParameterKey == parameterKey);
        if (point?.Status != StatusBound || point.Parameter is not { TagId: int tagId, TagAssetNodeId: int tagAssetId } parameter)
            return null;

        var tag = (await equipmentCatalog.GetTagsAsync(tagAssetId, ct)).FirstOrDefault(t =>
            t.Id == tagId && t.AssetId == tagAssetId && OpcPointRules.CanRead(t));
        if (tag is null)
            return null;
        if (tag.CollectionMode != parameter.TagCollectionMode ||
            tag.OpcServerId != parameter.TagServerId || tag.Address != parameter.TagAddress ||
            tag.DataType != parameter.TagDataType || tag.EngineeringUnits != parameter.TagEngineeringUnits)
            throw EarlyWarningException.Conflict("The Equipment tag changed. Refresh the runtime configuration.");
        return (point.ToRuntime(screen), tag);
    }

    public static string ComputeHash(IEnumerable<string> parts) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('|', parts)))).ToLowerInvariant()[..16];
}
