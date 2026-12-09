using System.Collections.Concurrent;

namespace EarlyWarning.Application;

internal static class SourceReads
{
    public static async Task<IReadOnlyDictionary<int, SourceResult<T>>> ByAssetAsync<T>(
        IEnumerable<int> assetIds, Func<int, CancellationToken, Task<IReadOnlyList<T>>> read, CancellationToken ct)
    {
        var result = new ConcurrentDictionary<int, SourceResult<T>>();
        await Parallel.ForEachAsync(assetIds.Distinct(), new ParallelOptions
        {
            MaxDegreeOfParallelism = 4,
            CancellationToken = ct
        }, async (assetId, token) =>
        {
            try
            {
                result[assetId] = new(await read(assetId, token), null);
            }
            catch (EarlyWarningException e)
            {
                result[assetId] = new([], e.Code);
            }
        });
        return result;
    }
}

internal sealed record SourceResult<T>(IReadOnlyList<T> Items, string? Error);
