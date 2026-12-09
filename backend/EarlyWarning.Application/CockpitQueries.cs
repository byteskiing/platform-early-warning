using EarlyWarning.Domain;
using OPC.Shared.Models;

namespace EarlyWarning.Application;

public sealed class CockpitQueries(ScreenService screens, IEquipmentCatalog equipment, IHazardSource hazards, IOpcHistorySource history)
{
    public async Task<RuntimeConfiguration> RuntimeAsync(Guid id, CancellationToken ct)
    {
        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        if (screen.ActiveVersion is null)
            return new(screen, [], [], []);

        var published = await screens.RequirePublishedAsync(screen, null, ct);
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        var scenes = published.Bindings.Scenes.Where(scene => assets.Contains(scene.AssetId)).ToArray();
        var eligible = published.Bindings.Points
            .Where(point => InBoundScene(point.SceneKey, point.AssetId, scenes, assets)).ToArray();
        var groups = await SourceReads.ByAssetAsync(eligible.Select(point => point.AssetId), equipment.GetTagsAsync, ct);
        var points = new List<RuntimePoint>();
        var issues = new List<SourceIssue>();
        foreach (var point in published.Bindings.Points)
        {
            if (!InBoundScene(point.SceneKey, point.AssetId, scenes, assets))
            {
                issues.Add(new(point.PointKey, "point_unavailable"));
                continue;
            }
            var group = groups[point.AssetId];
            var tag = group.Items.FirstOrDefault(item => BindingValidator.Matches(item, point));
            if (tag is null)
                issues.Add(new(point.PointKey, group.Error ?? "point_unavailable_or_incompatible"));
            else
                points.Add(new(point.PointKey, point.SceneKey, point.AssetId, point.TagId, tag.OpcServerId,
                    tag.EngineeringUnits, point.LowLimit, point.HighLimit));
        }
        return new(screen, scenes, points, issues);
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

    public async Task<HistoryResult> HistoryAsync(Guid id, HistoryQuery query, CancellationToken ct)
    {
        if (query.From == default || query.To <= query.From || query.Version <= 0 ||
            string.IsNullOrWhiteSpace(query.PointKey) ||
            query.SourcePreference is not (TelemetrySourcePreferences.LivePreferred or TelemetrySourcePreferences.ArchiveOnly))
            throw EarlyWarningException.Invalid("Supply an active version, point key, valid time range and source preference.");

        var screen = (await screens.RequireAsync(id, edit: false, ct)).Screen;
        var published = await screens.RequirePublishedAsync(screen, query.Version, ct);
        var point = published.Bindings.Points.FirstOrDefault(binding => binding.PointKey == query.PointKey);
        var assets = await screens.GetAssetCatalogAsync(screen, ct);
        if (point is null || !InBoundScene(point.SceneKey, point.AssetId, published.Bindings.Scenes, assets))
            throw EarlyWarningException.Missing("The point is unavailable for this screen.");

        var tag = await RequireTagAsync(point, ct);
        var result = await history.QueryAsync(new()
        {
            TagIds = [tag.Id],
            StartTimeUtc = query.From.UtcDateTime,
            EndTimeUtc = query.To.UtcDateTime,
            SourcePreference = query.SourcePreference
        }, ct);
        var currentTag = await RequireTagAsync(point, ct);
        if (currentTag.OpcServerId != tag.OpcServerId || currentTag.Address != tag.Address)
            throw EarlyWarningException.Conflict("The Equipment tag changed during the history query.");
        if (result.Series.Any(series => series.TagId != tag.Id))
            throw new EarlyWarningException("invalid_opc_history", 502, "OPC Gateway returned results outside the requested point.");
        return new(published.Version.Version, point.PointKey, result);
    }

    private async Task<EquipmentTag> RequireTagAsync(PointBinding point, CancellationToken ct) =>
        (await equipment.GetTagsAsync(point.AssetId, ct)).FirstOrDefault(tag => BindingValidator.Matches(tag, point))
        ?? throw EarlyWarningException.Missing("The configured OPC point is unavailable.");

    private static bool InBoundScene(string sceneKey, int assetId, IEnumerable<SceneBinding> scenes, AssetCatalog assets) =>
        assets.Contains(assetId) && scenes.Any(scene => scene.SceneKey == sceneKey && assets.IsWithin(assetId, scene.AssetId));
}
