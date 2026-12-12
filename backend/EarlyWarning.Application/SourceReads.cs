using System.Collections.Concurrent;
using EarlyWarning.Domain;

namespace EarlyWarning.Application;

internal static class SourceReads
{
    public static Task<IReadOnlyDictionary<int, SourceResult<T>>> ByAssetAsync<T>(
        IEnumerable<int> assetIds, Func<int, CancellationToken, Task<IReadOnlyList<T>>> read, CancellationToken ct)
        => ByKeyAsync(assetIds, read, ct);

    public static async Task<IReadOnlyDictionary<(int AssetId, int TemplateId), SourceResult<EquipmentBatchAsset>>> ByParameterTemplateAsync(
        IReadOnlyList<SceneBinding> scenes, ScreenTemplateCatalog template, IEquipmentBindings bindings, CancellationToken ct)
    {
        var keysByScene = template.Cards.ToLookup(c => c.Source.SceneKey, c => c.Source.ParameterKey);
        var demands = scenes.Where(s => s.ParameterTemplateId is > 0)
            .GroupBy(s => (s.AssetId, TemplateId: s.ParameterTemplateId!.Value))
            .Select(group => new
            {
                group.Key.AssetId,
                group.Key.TemplateId,
                Keys = group.SelectMany(s => keysByScene[s.SceneKey]).Distinct(StringComparer.Ordinal)
                    .Order(StringComparer.Ordinal).ToArray()
            }).Where(d => d.Keys.Length != 0);
        // Resolve identical contracts together. Never send an empty key list (it requests the entire catalog).
        var batches = demands.GroupBy(d => (d.TemplateId, Keys: System.Text.Json.JsonSerializer.Serialize(d.Keys)))
            .SelectMany(g => g.Chunk(100)).ToArray();
        var replies = await ByKeyAsync<int, EquipmentBatchAsset>(Enumerable.Range(0, batches.Length), async (i, token) =>
        {
            var batch = batches[i];
            var result = await bindings.ResolveBatchAsync(batch[0].TemplateId, batch.Select(d => d.AssetId).ToArray(),
                batch[0].Keys, token);
            if (result.TemplateId != batch[0].TemplateId)
                throw new EarlyWarningException("invalid_template_response", 502, "Unexpected Equipment parameter template.");
            return result.Assets.Select(asset => asset with { TemplateName = result.TemplateName }).ToArray();
        }, ct);
        var byAsset = new Dictionary<(int, int), SourceResult<EquipmentBatchAsset>>();
        foreach (var (i, reply) in replies)
        {
            var assets = reply.Items.ToLookup(a => a.AssetNodeId);
            foreach (var demand in batches[i])
            {
                var rows = assets[demand.AssetId].ToArray();
                byAsset[(demand.AssetId, demand.TemplateId)] = rows.Length == 1
                    ? new(rows, null) : new([], reply.Error ?? "unavailable");
            }
        }
        return byAsset;
    }

    private static async Task<IReadOnlyDictionary<TKey, SourceResult<T>>> ByKeyAsync<TKey, T>(
        IEnumerable<TKey> keys, Func<TKey, CancellationToken, Task<IReadOnlyList<T>>> read, CancellationToken ct)
        where TKey : notnull
    {
        var result = new ConcurrentDictionary<TKey, SourceResult<T>>();
        await Parallel.ForEachAsync(keys.Distinct(), new ParallelOptions
        {
            MaxDegreeOfParallelism = 4,
            CancellationToken = ct
        }, async (key, token) =>
        {
            try
            {
                result[key] = new(await read(key, token), null);
            }
            catch (EarlyWarningException e)
            {
                result[key] = new([], e.Code);
            }
        });
        return result;
    }
}

internal sealed record SourceResult<T>(IReadOnlyList<T> Items, string? Error);
