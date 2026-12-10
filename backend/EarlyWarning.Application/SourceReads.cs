using System.Collections.Concurrent;
using EarlyWarning.Domain;

namespace EarlyWarning.Application;

internal static class SourceReads
{
    public static Task<IReadOnlyDictionary<int, SourceResult<T>>> ByAssetAsync<T>(
        IEnumerable<int> assetIds, Func<int, CancellationToken, Task<IReadOnlyList<T>>> read, CancellationToken ct)
        => ByKeyAsync(assetIds, read, ct);

    public static Task<IReadOnlyDictionary<(int AssetId, int TemplateId), SourceResult<EquipmentBatchAsset>>> ByParameterTemplateAsync(
        IReadOnlyList<SceneBinding> scenes, ScreenTemplateCatalog template, IEquipmentBindings bindings, CancellationToken ct)
    {
        var keys = scenes.GroupBy(scene => (scene.AssetId, TemplateId: scene.ParameterTemplateId!.Value))
            .ToDictionary(group => group.Key, group => (IReadOnlyList<string>)group
                .SelectMany(scene => template.ParameterKeysForScene(scene.SceneKey))
                .Distinct(StringComparer.Ordinal).ToArray());
        return ByKeyAsync<(int AssetId, int TemplateId), EquipmentBatchAsset>(keys.Keys, async (group, token) =>
        {
            var result = await bindings.ResolveBatchAsync(group.TemplateId, [group.AssetId], keys[group], token);
            return result.Assets.Select(asset => asset with { TemplateName = result.TemplateName }).ToArray();
        }, ct);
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
