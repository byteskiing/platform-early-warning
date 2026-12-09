using EarlyWarning.Domain;
using OPC.Shared.Models;

namespace EarlyWarning.Application;

public interface IScreenStore
{
    Task<IReadOnlyList<ScreenSummary>> ListAsync(CancellationToken ct);
    Task<ScreenDetail?> FindAsync(Guid id, CancellationToken ct);
    Task<ScreenDetail> CreateAsync(string name, string? description, int rootAssetId, CancellationToken ct);
    Task<BindingDraft> SaveDraftAsync(Guid id, Guid expectedDraftId, ScreenBindings bindings, CancellationToken ct);
    Task<BindingVersion> ApplyAsync(Guid id, Guid draftId, int userId, CancellationToken ct);
    Task<BindingVersion?> FindAppliedDraftAsync(Guid id, Guid draftId, CancellationToken ct);
    Task<IReadOnlyList<BindingVersion>> ListVersionsAsync(Guid id, CancellationToken ct);
    Task<PublishedBindings?> FindVersionAsync(Guid id, int version, CancellationToken ct);
}

public interface IScreenAccess
{
    int? UserId { get; }
    Task<bool> CanAccessAsync(string scopeCode, Guid? screenId, bool edit, CancellationToken ct);
    Task<IReadOnlyList<string>> ReadableScopesAsync(CancellationToken ct);
}

public interface IEquipmentCatalog
{
    Task<IReadOnlyList<EquipmentAsset>> GetAssetsAsync(CancellationToken ct);
    Task<EquipmentAsset> GetAssetAsync(int assetId, CancellationToken ct);
    Task<IReadOnlyList<EquipmentTag>> GetTagsAsync(int assetId, CancellationToken ct);
}

public interface IHazardSource
{
    Task<IReadOnlyList<SourceHazard>> ListAsync(int assetId, CancellationToken ct);
    Task<SourceHazard> GetAsync(Guid hazardId, CancellationToken ct);
    Task<HazardEventPage> GetEventsAsync(Guid hazardId, string? cursor, int pageSize, CancellationToken ct);
}

public interface IOpcHistorySource
{
    Task<UnifiedTelemetryQueryResponse> QueryAsync(UnifiedTelemetryQueryRequest request, CancellationToken ct);
}
