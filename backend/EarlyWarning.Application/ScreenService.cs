using EarlyWarning.Domain;

namespace EarlyWarning.Application;

public sealed class ScreenService(IScreenStore store, IScreenAccess access, IEquipmentCatalog equipment)
{
    public async Task<IReadOnlyList<ScreenSummary>> ListAsync(CancellationToken ct)
    {
        var scopes = (await access.ReadableScopesAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (scopes.Count == 0)
            return [];
        var assetIds = (await equipment.GetAssetsAsync(ct))
            .Where(asset => asset.IsActive && asset.ScopeCode is not null && scopes.Contains(asset.ScopeCode))
            .Select(asset => asset.Id).ToHashSet();
        return (await store.ListAsync(ct)).Where(screen => assetIds.Contains(screen.RootAssetId)).ToArray();
    }

    public async Task<ScreenDetail> CreateAsync(string name, string? description, int rootAssetId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Trim().Length > 200 || description?.Length > 1000 || rootAssetId <= 0)
            throw EarlyWarningException.Invalid("Supply a name up to 200 characters, a valid Equipment root asset, and a description up to 1000 characters.");

        await AuthorizeAsync(rootAssetId, null, edit: true, ct);
        return await store.CreateAsync(name.Trim(), description?.Trim(), rootAssetId, ct);
    }

    public async Task<ScreenDetail> RequireAsync(Guid id, bool edit, CancellationToken ct)
    {
        var screen = await store.FindAsync(id, ct) ?? throw EarlyWarningException.Missing("Screen not found.");
        await AuthorizeAsync(screen.Screen.RootAssetId, id, edit, ct);
        return screen;
    }

    public async Task<PublishedBindings> RequirePublishedAsync(ScreenSummary screen, int? expectedVersion, CancellationToken ct)
    {
        if (expectedVersion.HasValue && screen.ActiveVersion != expectedVersion)
            throw EarlyWarningException.Conflict("The active configuration changed. Reload the runtime configuration.");
        if (screen.ActiveVersion is not int version)
            throw EarlyWarningException.Conflict("No data bindings have been applied for this screen.");
        return await store.FindVersionAsync(screen.Id, version, ct)
            ?? throw new InvalidOperationException("Active binding revision is missing.");
    }

    public async Task<AssetCatalog> GetAssetCatalogAsync(ScreenSummary screen, CancellationToken ct) =>
        new(screen.RootAssetId, await equipment.GetAssetsAsync(ct));

    private async Task AuthorizeAsync(int rootAssetId, Guid? id, bool edit, CancellationToken ct)
    {
        var root = await equipment.GetAssetAsync(rootAssetId, ct);
        if (!root.IsActive || string.IsNullOrWhiteSpace(root.ScopeCode) ||
            !await access.CanAccessAsync(root.ScopeCode, id, edit, ct))
            throw EarlyWarningException.Denied();
    }
}
