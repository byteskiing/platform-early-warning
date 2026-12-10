namespace EarlyWarning.Application;

public sealed record AssetChoice(int Id, int? ParentId, string Path, string Name, string? AssetNodeTypeCode = null);

public sealed class AssetCatalog
{
    private readonly Dictionary<int, EquipmentAsset> assets;
    private readonly int rootAssetId;

    public AssetCatalog(int rootAssetId, IReadOnlyList<EquipmentAsset> assets)
    {
        this.rootAssetId = rootAssetId;
        this.assets = assets.Where(asset => asset.IsActive).ToDictionary(asset => asset.Id);
    }

    public IReadOnlyList<AssetChoice> Choices => assets.Values
        .Select(asset => new AssetChoice(asset.Id, asset.ParentId, GetPath(asset.Id) ?? "",
            asset.NameZh ?? asset.NameEn ?? asset.Code, asset.AssetNodeTypeCode))
        .Where(asset => asset.Path.Length > 0)
        .OrderBy(asset => asset.Path, StringComparer.OrdinalIgnoreCase)
        .ToArray();

    public bool Contains(int assetId) => IsWithin(assetId, rootAssetId);

    public string? GetAssetType(int assetId) => assets.GetValueOrDefault(assetId)?.AssetNodeTypeCode;

    public IEnumerable<int> Within(int assetId) => assets.Keys.Where(id => IsWithin(id, assetId));

    public bool IsWithin(int assetId, int ancestorId)
    {
        var visited = new HashSet<int>();
        while (visited.Add(assetId) && assets.TryGetValue(assetId, out var asset))
        {
            if (asset.Id == ancestorId)
                return true;
            if (asset.ParentId is not int parentId)
                return false;
            assetId = parentId;
        }
        return false;
    }

    public string? GetPath(int assetId)
    {
        var parts = new Stack<string>();
        var visited = new HashSet<int>();
        while (visited.Add(assetId) && assets.TryGetValue(assetId, out var asset))
        {
            parts.Push(Uri.EscapeDataString(asset.Code));
            if (asset.Id == rootAssetId)
                return string.Join('/', parts);
            if (asset.ParentId is not int parentId)
                break;
            assetId = parentId;
        }
        return null;
    }
}
