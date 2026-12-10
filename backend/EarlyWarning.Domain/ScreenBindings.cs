namespace EarlyWarning.Domain;

/// <summary>
/// One scene of a cockpit bound to an actual Equipment asset. Scenes feeding
/// OPC parameter cards additionally carry the id of the Equipment parameter
/// template that resolves their <c>parameterKey</c> values; actual tag ids
/// live exclusively in the Equipment parameter catalog.
/// </summary>
public sealed record SceneBinding(string SceneKey, int AssetId, int? ParameterTemplateId = null);

public sealed record HazardBinding(string SceneKey, int AssetId, Guid HazardId);

/// <summary>
/// The published scene/hazard picture of one screen. OPC point bindings are
/// resolved at runtime from Equipment; the retired per-point tag draft list
/// is intentionally gone, and stored revisions written before that move keep
/// their legacy JSON properties ignored during deserialization.
/// </summary>
public sealed record ScreenBindings(
    IReadOnlyList<SceneBinding> Scenes,
    IReadOnlyList<HazardBinding> Hazards)
{
    public static ScreenBindings Empty { get; } = new([], []);
}

public sealed record ScreenSummary(
    Guid Id, string TemplateKey, string Name, string? Description, int RootAssetId, int? ActiveVersion, DateTimeOffset UpdatedAt);

public sealed record BindingDraft(Guid DraftId, ScreenBindings Bindings);
public sealed record BindingVersion(int Version, int AppliedBy, DateTimeOffset AppliedAt);
public sealed record PublishedBindings(BindingVersion Version, ScreenBindings Bindings);
public sealed record ScreenDetail(ScreenSummary Screen, BindingDraft Draft);
