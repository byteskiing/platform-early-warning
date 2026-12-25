using EarlyWarning.Domain;
using OPC.Shared.Models;

namespace EarlyWarning.Application;

public sealed record EquipmentAsset(int Id, int? ParentId, string Code, string? NameZh, string? NameEn,
    bool IsEnabled, DateTime? RetiredAt, string? ScopeCode, string? AssetNodeTypeCode = null)
{
    public bool IsActive => IsEnabled && RetiredAt is null;
}

public sealed record EquipmentParameterTemplate(int Id, string Name, bool IsEnabled, string? TargetAssetNodeTypeCode = null);

public sealed record EquipmentTag(int Id, int AssetId, int? OpcServerId, string Name, string? Address,
    string DataType, string AccessMode, string? EngineeringUnits, bool IsActive, string CollectionMode);

public sealed record HazardConsequence(string Text, string? Severity = null, string? Likelihood = null);

public sealed record SourceHazard(Guid Id, int AssetId, string Name, string? Code, string? Description,
    bool IsEnabled, bool IsConditionActive, DateTimeOffset? LastTriggeredAt, Guid? PlanId, string? PlanName,
    bool? LastTriggerUnstarted = null, string? LastTriggerSkipReason = null,
    string? PotentialRisk = null, string? MatchedCause = null,
    IReadOnlyList<HazardConsequence>? Consequences = null, IReadOnlyList<string>? Actions = null);

public sealed record HazardEvent(Guid EventId, int EquipmentEventId, string? EquipmentEventName, string Phase,
    bool? IsActive, DateTimeOffset ReceivedAt, Guid? ExecutionId, string? TriggerValue, string? TriggerQuality,
    string? SkipReason);
public sealed record HazardEventPage(IReadOnlyList<HazardEvent> Items, string? NextCursor);

public sealed record HazardStatus(Guid Id, string SceneKey, int AssetId, string Name, string? Code, string? Description,
    string Status, DateTimeOffset? LastTriggeredAt, Guid? PlanId, string? PlanName,
    bool? LastTriggerUnstarted, string? LastTriggerSkipReason,
    string? PotentialRisk = null, string? MatchedCause = null,
    IReadOnlyList<HazardConsequence>? Consequences = null, IReadOnlyList<string>? Actions = null)
{
    public static HazardStatus From(string sceneKey, SourceHazard source) => new(
        source.Id, sceneKey, source.AssetId, source.Name, source.Code, source.Description,
        !source.IsEnabled ? "disabled" : source.IsConditionActive ? "active" : "inactive",
        source.LastTriggeredAt, source.PlanId, source.PlanName, source.LastTriggerUnstarted, source.LastTriggerSkipReason,
        source.PotentialRisk, source.MatchedCause, source.Consequences ?? [], source.Actions ?? []);
}

public sealed record SourceIssue(string Key, string Code);
public sealed record HazardStatusResult(int Version, IReadOnlyList<HazardStatus> Items, IReadOnlyList<SourceIssue> Issues);
public sealed record HazardEventsResult(int Version, IReadOnlyList<HazardEvent> Items, string? NextCursor);

/// <summary>One resolved logical point of the running screen.</summary>
public sealed record RuntimePoint(string SceneKey, string ParameterKey, string Label, string? Unit,
    int? TagId, int? ServerId, string BindingStatus, string ReferenceRevision,
    string? Address = null, string? TagName = null);

/// <summary>A card of the packed screen declaration, carried to the frontend with the runtime.</summary>
public sealed record RuntimeCard(string Id, string Region, string Kind, int? FractionDigits,
    string SceneKey, string ParameterKey);

/// <summary>
/// The runtime picture of a screen: packed template cards plus the published
/// scenes and the Equipment-resolved points. Points and issues are keyed by
/// (sceneKey, parameterKey); only authorized, bound points carry a tag id.
/// </summary>
public sealed record RuntimeConfiguration(
    ScreenSummary Screen, string TemplateRevision, string? BindingRevision,
    IReadOnlyList<RuntimeCard> Cards, IReadOnlyList<SceneBinding> Scenes,
    IReadOnlyList<RuntimePoint> Points, IReadOnlyList<SourceIssue> Issues,
    IReadOnlyList<SceneInstance>? Instances = null,
    IReadOnlyDictionary<string, string>? ModelScenes = null);

public sealed record HistoryQuery(int Version, string SceneKey, string ParameterKey, string ReferenceRevision,
    DateTimeOffset From, DateTimeOffset To, string SourcePreference = TelemetrySourcePreferences.LivePreferred);
public sealed record HistoryResult(int Version, string SceneKey, string ParameterKey, string ReferenceRevision,
    UnifiedTelemetryQueryResponse Data);

public sealed class EarlyWarningException(string code, int statusCode, string message, IReadOnlyList<BindingIssue>? issues = null) : Exception(message)
{
    public string Code { get; } = code;
    public int StatusCode { get; } = statusCode;
    public IReadOnlyList<BindingIssue>? Issues { get; } = issues;

    public static EarlyWarningException Invalid(string message) => new("invalid_request", 400, message);
    public static EarlyWarningException Missing(string message) => new("not_found", 404, message);
    public static EarlyWarningException Conflict(string message) => new("binding_conflict", 409, message);
    public static EarlyWarningException Denied() => new("access_denied", 403, "Access to this resource is denied.");
}

// ---- Equipment parameter catalog mirror records (batch surface) ----

/// <summary>Resolved parameter of one asset; Status is bound, unbound, template_item_missing, tag_missing or tag_inactive.</summary>
public sealed record EquipmentResolvedParameter(int TemplateItemId, string Key, string? NameZh, string? NameEn,
    string? EngineeringUnit, bool IsRequired, string Status,
    int? TagId, string? TagName, int? TagServerId, string? TagDataType, string? TagEngineeringUnits, bool? TagIsActive,
    int? TagAssetNodeId, string? TagAddress, string? SourceRevision = null, string? TagCollectionMode = null);

public sealed record EquipmentBatchAsset(int AssetNodeId, string? AssetCode, string? Error,
    IReadOnlyList<EquipmentResolvedParameter> Parameters, int? BindingId = null, DateTime? BindingUpdatedAt = null,
    string? TemplateName = null);

public sealed record EquipmentBatchResolveResult(int TemplateId, string TemplateName, IReadOnlyList<EquipmentBatchAsset> Assets);

public sealed record EquipmentBindingExpectation(int? OldTagId, int? BindingId, DateTime? BindingUpdatedAt);

public sealed record EquipmentBatchRowRequest(int AssetNodeId, int TemplateItemId, int? NewTagId,
    int? TemplateId, EquipmentBindingExpectation Expected);

public sealed record EquipmentBatchPreviewRequest(int? TemplateId, string? SourceContext, Guid? RestoresBatchId,
    IReadOnlyList<EquipmentBatchRowRequest> Rows);

public sealed record EquipmentBatchRow(int AssetNodeId, string? AssetCode, int TemplateItemId, string ParameterKey,
    int? OldTagId, string? OldTagName, int? NewTagId, string? NewTagName, string? IssueCode, int? TemplateId = null);

public sealed record EquipmentBatchIssue(string Code, string Message, int? TemplateItemId);

/// <summary>BatchId is null when any row failed validation; only fully valid previews stage an applicable batch.</summary>
public sealed record EquipmentBatchPreview(Guid? BatchId, int? TemplateId, string Status,
    DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt, IReadOnlyList<EquipmentBatchRow> Rows,
    IReadOnlyList<EquipmentBatchIssue> Issues);

public sealed record EquipmentBatch(Guid BatchId, int? TemplateId, string Status,
    DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt, string? SourceContext, Guid? RestoresBatchId,
    int CreatedBy, int? AppliedBy, DateTimeOffset? AppliedAt, IReadOnlyList<EquipmentBatchRow> Rows);

/// <summary>Result of resolving an equipment asset to an accessible published cockpit screen and scene.</summary>
public sealed record LocatedScreenAsset(Guid ScreenId, string ScreenName, string? SceneKey, int AssetId);
