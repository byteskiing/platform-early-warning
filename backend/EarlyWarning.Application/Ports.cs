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
    /// <summary>Raw stored JSON of every applied version, newest first; used by the migration checklist.</summary>
    Task<IReadOnlyList<StoredBindingVersion>> ListRawVersionsAsync(Guid id, CancellationToken ct);
}

public sealed record StoredBindingVersion(BindingVersion Version, string BindingsJson);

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
    Task<IReadOnlyList<EquipmentParameterTemplate>> GetParameterTemplatesAsync(CancellationToken ct);
}

public interface IHazardSource
{
    Task<IReadOnlyList<SourceHazard>> ListAsync(int assetId, CancellationToken ct);
    /// <summary>Reads the hazard's current asset; throws a 404 error when it no longer exists.</summary>
    Task<SourceHazard> GetAsync(Guid hazardId, CancellationToken ct);
    /// <summary>
    /// Reads one history page constrained to <paramref name="assetId"/>: the owner
    /// answers 404 unless the hazard still belongs to exactly that asset.
    /// </summary>
    Task<HazardEventPage> GetEventsAsync(Guid hazardId, int assetId, string? cursor, int pageSize, CancellationToken ct);
}

/// <summary>Receives committed hazard changes so the screens that show them can re-read.</summary>
public interface IHazardChangeNotifier
{
    /// <summary>Announces that hazards on the given assets changed. Only the refresh timing is affected.</summary>
    void Changed(IReadOnlyCollection<int> assetIds);
}

public interface IDashboardScopeChangeNotifier
{
    void DashboardChanged(int dashboardId);
}

/// <summary>Re-checks the subscription under its viewer's identity before a notification is sent.</summary>
public interface IHazardSubscriptionCheck
{
    /// <summary>Current module admission, independent of any subscriber's screen permissions.</summary>
    bool HasModuleAccess { get; }

    /// <summary>
    /// Returns the active version the current subscriber may still read, or null when
    /// the screen is gone, the access was withdrawn or nothing is published. Runs
    /// under the subscriber's authorization context.
    /// </summary>
    Task<int?> ActiveReadableVersionAsync(Guid screenId, CancellationToken ct);
    Task<IReadOnlyCollection<int>> ReadDashboardAssetsAsync(int dashboardId, CancellationToken ct);
}

public interface IOpcHistorySource
{
    Task<UnifiedTelemetryQueryResponse> QueryAsync(UnifiedTelemetryQueryRequest request, CancellationToken ct);
}

/// <summary>
/// Batch binding surface of the Equipment parameter catalog — the only writer
/// of real OPC tag bindings. The Early Warning import drives it with concrete
/// resolved ids so a stale workbook cannot redirect onto other entities.
/// </summary>
public interface IEquipmentBindings
{
    Task<EquipmentBatchResolveResult> ResolveBatchAsync(int templateId, IReadOnlyList<int> assetIds,
        IReadOnlyList<string> keys, CancellationToken ct);
    Task<EquipmentBatchPreview> PreviewBatchAsync(EquipmentBatchPreviewRequest request, CancellationToken ct);
    Task<EquipmentBatch> ApplyBatchAsync(Guid batchId, CancellationToken ct);
    Task<EquipmentBatch?> FindBatchAsync(Guid batchId, CancellationToken ct);
    Task<EquipmentBatchPreview> RestoreBatchPreviewAsync(Guid batchId, string? sourceContext, CancellationToken ct);
}
