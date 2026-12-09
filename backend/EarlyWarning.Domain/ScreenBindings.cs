namespace EarlyWarning.Domain;

public sealed record SceneBinding(string SceneKey, int AssetId);
public sealed record PointBinding(
    string PointKey, string SceneKey, int AssetId, int TagId, double? LowLimit = null, double? HighLimit = null);
public sealed record HazardBinding(string SceneKey, int AssetId, Guid HazardId);

public sealed record ScreenBindings(
    IReadOnlyList<SceneBinding> Scenes, IReadOnlyList<PointBinding> Points, IReadOnlyList<HazardBinding> Hazards)
{
    public static ScreenBindings Empty { get; } = new([], [], []);
}

public sealed record ScreenSummary(
    Guid Id, string TemplateKey, string Name, string? Description, int RootAssetId, int? ActiveVersion, DateTimeOffset UpdatedAt);

public sealed record BindingDraft(Guid DraftId, ScreenBindings Bindings);
public sealed record BindingVersion(int Version, int AppliedBy, DateTimeOffset AppliedAt);
public sealed record PublishedBindings(BindingVersion Version, ScreenBindings Bindings);
public sealed record ScreenDetail(ScreenSummary Screen, BindingDraft Draft);
