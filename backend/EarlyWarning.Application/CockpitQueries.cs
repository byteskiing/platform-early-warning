using System.Security.Cryptography;
using System.Text;
using EarlyWarning.Domain;
using OPC.Shared.Models;

namespace EarlyWarning.Application;

/// <summary>
/// Projects a cockpit's runtime picture: packed template cards, published
/// scenes, and per-(scene, parameter) points resolved through the Equipment
/// parameter catalog. History queries re-verify the exact point revision they
/// were authorized against.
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

    public async Task<RuntimeConfiguration> RuntimeAsync(Guid id, CancellationToken ct)
    {
        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var cards = template.Cards
            .Select(card => new RuntimeCard(card.Id, card.Region, card.Kind, card.FractionDigits,
                card.Source.SceneKey, card.Source.ParameterKey))
            .ToArray();
        if (screen.ActiveVersion is null)
            return new(screen, template.Revision, null, cards, [], [], []);

        var published = await screens.RequirePublishedAsync(screen, null, ct);
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        var scenes = published.Bindings.Scenes
            .Where(scene => scene.ParameterTemplateId is > 0 && assets.Contains(scene.AssetId))
            .ToArray();

        var resolved = await SourceReads.ByParameterTemplateAsync(scenes, template, equipmentBindings, ct);

        var points = new List<RuntimePoint>();
        var issues = new List<SourceIssue>();
        foreach (var source in template.DistinctSources())
        {
            var key = $"{source.SceneKey}/{source.ParameterKey}";
            var scene = scenes.FirstOrDefault(item => item.SceneKey == source.SceneKey);
            if (scene is null)
            {
                issues.Add(new(key, StatusSceneUnbound));
                continue;
            }
            var group = resolved[(scene.AssetId, scene.ParameterTemplateId!.Value)];
            var asset = group.Items.FirstOrDefault(item => item.AssetNodeId == scene.AssetId);
            if (asset is null || asset.Error is not null)
            {
                issues.Add(new(key, asset?.Error == StatusUnauthorized || group.Error == "access_denied"
                    ? StatusUnauthorized : StatusUnavailable));
                continue;
            }
            var parameter = asset.Parameters.FirstOrDefault(item => item.Key == source.ParameterKey);
            if (parameter is null)
            {
                issues.Add(new(key, StatusParameterMissing));
                continue;
            }
            if (parameter.Status != StatusBound || parameter.TagId is not { } tagId)
            {
                issues.Add(new(key, parameter.Status switch
                {
                    "unbound" => StatusUnbound,
                    "tag_missing" => StatusTagMissing,
                    "tag_inactive" => StatusTagInactive,
                    "template_item_missing" => StatusParameterMissing,
                    StatusUnauthorized => StatusUnauthorized,
                    _ => StatusUnavailable,
                }));
                continue;
            }
            if (parameter.TagAssetNodeId is not int tagAssetId || !assets.IsWithin(tagAssetId, scene.AssetId))
            {
                issues.Add(new(key, StatusUnauthorized));
                continue;
            }
            points.Add(new(source.SceneKey, source.ParameterKey,
                parameter.NameZh ?? parameter.Key, parameter.TagEngineeringUnits ?? parameter.EngineeringUnit,
                tagId, parameter.TagServerId, StatusBound, PointRevision(screen, source.SceneKey, parameter)));
        }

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
        return new(screen, template.Revision, bindingRevision, cards, scenes, points, issues.Distinct().ToArray());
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

    public async Task<HazardStatusResult> HazardsAsync(Guid id, int? version, string? sceneKey, CancellationToken ct)
    {
        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var published = await screens.RequirePublishedAsync(screen, version, ct);
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        var selected = sceneKey is null ? null : published.Bindings.Scenes.FirstOrDefault(scene => scene.SceneKey == sceneKey)
            ?? throw EarlyWarningException.Missing("The selected scene is not bound.");
        var eligible = published.Bindings.Hazards
            .Where(binding => (selected is null || assets.IsWithin(binding.AssetId, selected.AssetId)) &&
                InBoundScene(binding.SceneKey, binding.AssetId, published.Bindings.Scenes, assets))
            .ToArray();
        var groups = await SourceReads.ByAssetAsync(eligible.Select(binding => binding.AssetId), hazards.ListAsync, ct);
        var items = new List<HazardStatus>();
        var issues = new List<SourceIssue>();
        foreach (var binding in eligible)
        {
            var group = groups[binding.AssetId];
            var source = group.Items.FirstOrDefault(item => item.Id == binding.HazardId && item.AssetId == binding.AssetId);
            if (source is null)
                // Use the scene key because a missing result can mean the caller cannot see the upstream hazard.
                issues.Add(new(binding.SceneKey, group.Error ?? "hazard_unavailable"));
            else
                items.Add(HazardStatus.From(binding.SceneKey, source));
        }
        return new(published.Version.Version, items, issues.Distinct().ToArray());
    }

    public async Task<HazardEventsResult> EventsAsync(Guid id, Guid hazardId, int? version, string? cursor, int pageSize, CancellationToken ct)
    {
        if (pageSize is < 1 or > 200 || cursor?.Length > 500)
            throw EarlyWarningException.Invalid("Use a page size from 1 to 200 and a valid upstream cursor.");

        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var published = await screens.RequirePublishedAsync(screen, version, ct);
        var binding = published.Bindings.Hazards.FirstOrDefault(item => item.HazardId == hazardId);
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        if (binding is null || !InBoundScene(binding.SceneKey, binding.AssetId, published.Bindings.Scenes, assets))
            throw EarlyWarningException.Missing("The hazard is unavailable for this screen.");
        var hazard = await hazards.GetAsync(hazardId, ct);
        if (hazard.Id != hazardId || hazard.AssetId != binding.AssetId)
            throw EarlyWarningException.Missing("The hazard is unavailable for this screen.");
        var result = await hazards.GetEventsAsync(hazardId, cursor, pageSize, ct);
        return new(published.Version.Version, result.Items, result.NextCursor);
    }

    /// <summary>Resolved point plus its Equipment tag; the (scene, parameter) must sit in an authorized bound scene.</summary>
    private async Task<(RuntimePoint Point, EquipmentTag Tag)?> ResolvePointAsync(
        ScreenSummary screen, PublishedBindings published, string sceneKey, string parameterKey, CancellationToken ct)
    {
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        var scene = published.Bindings.Scenes.FirstOrDefault(item => item.SceneKey == sceneKey);
        if (scene is null || scene.ParameterTemplateId is not > 0 || !assets.Contains(scene.AssetId) ||
            !template.ParameterKeysForScene(sceneKey).Contains(parameterKey, StringComparer.Ordinal))
            return null;

        var result = await equipmentBindings.ResolveBatchAsync(scene.ParameterTemplateId!.Value, [scene.AssetId], [parameterKey], ct);
        var asset = result.Assets.FirstOrDefault(item => item.AssetNodeId == scene.AssetId && item.Error is null);
        var parameter = asset?.Parameters.FirstOrDefault(item => item.Key == parameterKey);
        if (parameter is null || parameter.Status != StatusBound || parameter.TagId is not int tagId ||
            parameter.TagAssetNodeId is not int tagAssetId || !assets.IsWithin(tagAssetId, scene.AssetId))
            return null;

        var tag = (await equipmentCatalog.GetTagsAsync(tagAssetId, ct))
            .FirstOrDefault(tag => tag.Id == tagId && tag.AssetId == tagAssetId && OpcPointRules.CanRead(tag));
        if (tag is null)
            return null;
        if (tag.OpcServerId != parameter.TagServerId || tag.Address != parameter.TagAddress)
            throw EarlyWarningException.Conflict("The Equipment tag changed. Refresh the runtime configuration.");
        var revision = PointRevision(screen, sceneKey, parameter);
        var unit = parameter.TagEngineeringUnits ?? parameter.EngineeringUnit;
        return (new(sceneKey, parameterKey, parameter.NameZh ?? parameter.Key, unit, tagId,
            parameter.TagServerId, StatusBound, revision), tag);
    }

    private static bool InBoundScene(string sceneKey, int assetId, IEnumerable<SceneBinding> scenes, AssetCatalog assets) =>
        assets.Contains(assetId) && scenes.Any(scene => scene.SceneKey == sceneKey && assets.IsWithin(assetId, scene.AssetId));

    /// <summary>Single-point revision; only moves when this point's binding identity moves.</summary>
    private static string PointRevision(ScreenSummary screen, string sceneKey, EquipmentResolvedParameter parameter) =>
        ComputeHash([$"{screen.ActiveVersion}", sceneKey, parameter.Key,
            $"{parameter.TagId}", $"{parameter.TagAssetNodeId}", $"{parameter.TagServerId}", parameter.TagAddress ?? ""]);

    public static string ComputeHash(IEnumerable<string> parts) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('|', parts)))).ToLowerInvariant()[..16];
}
