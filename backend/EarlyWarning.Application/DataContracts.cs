using EarlyWarning.Domain;
using OPC.Shared.Models;

namespace EarlyWarning.Application;

public sealed record EquipmentAsset(int Id, int? ParentId, string Code, string? NameZh, string? NameEn,
    bool IsEnabled, DateTime? RetiredAt, string? ScopeCode)
{
    public bool IsActive => IsEnabled && RetiredAt is null;
}

public sealed record EquipmentTag(int Id, int AssetId, int? OpcServerId, string Name, string? Address,
    string DataType, string AccessMode, string? EngineeringUnits, bool IsActive, string CollectionMode);

public sealed record SourceHazard(Guid Id, int AssetId, string Name, string? Code, string? Description,
    bool IsEnabled, bool IsConditionActive, DateTimeOffset? LastTriggeredAt, Guid? PlanId, string? PlanName,
    bool? LastTriggerUnstarted = null, string? LastTriggerSkipReason = null);

public sealed record HazardEvent(Guid EventId, int EquipmentEventId, string? EquipmentEventName, string Phase,
    bool? IsActive, DateTimeOffset ReceivedAt, Guid? ExecutionId, string? TriggerValue, string? TriggerQuality,
    string? SkipReason);
public sealed record HazardEventPage(IReadOnlyList<HazardEvent> Items, string? NextCursor);

public sealed record HazardStatus(Guid Id, string SceneKey, int AssetId, string Name, string? Code, string? Description,
    string Status, DateTimeOffset? LastTriggeredAt, Guid? PlanId, string? PlanName,
    bool? LastTriggerUnstarted, string? LastTriggerSkipReason)
{
    public static HazardStatus From(string sceneKey, SourceHazard source) => new(
        source.Id, sceneKey, source.AssetId, source.Name, source.Code, source.Description,
        !source.IsEnabled ? "disabled" : source.IsConditionActive ? "active" : "inactive",
        source.LastTriggeredAt, source.PlanId, source.PlanName, source.LastTriggerUnstarted, source.LastTriggerSkipReason);
}

public sealed record SourceIssue(string Key, string Code);
public sealed record HazardStatusResult(int Version, IReadOnlyList<HazardStatus> Items, IReadOnlyList<SourceIssue> Issues);
public sealed record HazardEventsResult(int Version, IReadOnlyList<HazardEvent> Items, string? NextCursor);
public sealed record RuntimePoint(string PointKey, string SceneKey, int AssetId, int TagId, int? ServerId,
    string? Unit, double? LowLimit, double? HighLimit);
public sealed record RuntimeConfiguration(
    ScreenSummary Screen, IReadOnlyList<SceneBinding> Scenes, IReadOnlyList<RuntimePoint> Points,
    IReadOnlyList<SourceIssue> Issues);
public sealed record HistoryQuery(int Version, string PointKey, DateTimeOffset From, DateTimeOffset To,
    string SourcePreference = TelemetrySourcePreferences.LivePreferred);
public sealed record HistoryResult(int Version, string PointKey,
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
