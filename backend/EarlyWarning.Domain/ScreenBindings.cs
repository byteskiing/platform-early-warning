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
    // The server owns the sequence and the tree, including when restoring a previous draft.
    public int LastSceneNumber { get; init; }
    public ScenePlan? Plan { get; init; }
    public static ScreenBindings Empty { get; } = new([], []);
}

/// <summary>Versioned hierarchy. Only assigned business assets get a SceneBinding.</summary>
public sealed record ScenePlan(string TemplateKey, string TemplateRevision, IReadOnlyList<SceneInstance> Instances,
    IReadOnlyList<int>? PlannedEquipmentAssetIds = null);

public sealed record SceneInstance(Guid SceneInstanceId, int SceneNumber, string SceneTypeKey,
    Guid? ParentInstanceId, string DisplayName, int SortOrder, bool InService,
    IReadOnlyList<string> OptionalParameters, int? CollectionAssetId, bool DisplaySource, string? AnchorKey = null)
{
    public string SceneKey => FormatNumber(SceneNumber);
    public static string FormatNumber(int number) => FormattableString.Invariant($"S{number:D4}");
}

public sealed record ScreenSummary(
    Guid Id, string TemplateKey, string Name, string? Description, int RootAssetId, int? ActiveVersion, DateTimeOffset UpdatedAt);

public sealed record BindingDraft(Guid DraftId, ScreenBindings Bindings);
/// <summary>A published screen revision. DraftId is the draft that produced it; the current draft has unpublished changes while its id differs.</summary>
public sealed record BindingVersion(int Version, int AppliedBy, DateTimeOffset AppliedAt, Guid DraftId);
public sealed record PublishedBindings(BindingVersion Version, ScreenBindings Bindings);
public sealed record ScreenDetail(ScreenSummary Screen, BindingDraft Draft);
