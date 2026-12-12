using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using EarlyWarning.Domain;

namespace EarlyWarning.Application;

public sealed record TemplateCardSource(string SceneKey, string ParameterKey);

public sealed record TemplateCard(string Id, string Region, string Kind, int? FractionDigits, TemplateCardSource Source);

/// <summary>
/// The packed coal-to-olefins screen declaration. Runtime configuration and
/// the OPC import workbook read the same validated card list, so a parameter
/// referenced by several cards exports and resolves exactly once.
/// </summary>
public sealed partial class ScreenTemplateCatalog
{
    public const int SupportedSchemaVersion = 1;
    private const string TemplateFileName = "coal-to-olefins.json";

    /// <summary>Regions the cockpit renders; new regions land with their renderer.</summary>
    public static IReadOnlyDictionary<string, string> SectionLabels { get; } = new System.Collections.ObjectModel.ReadOnlyDictionary<string, string>(
        new Dictionary<string, string>
        {
            ["factory-overview"] = "全厂总览",
            ["plant-overview"] = "装置总览",
            ["plant-operations"] = "装置运行",
            ["unit-parameters"] = "单元参数",
            ["equipment-details"] = "设备详情",
            ["analysis"] = "分析",
        });
    public static IReadOnlyList<string> Regions { get; } = Array.AsReadOnly(SectionLabels.Keys.ToArray());
    /// <summary>Render kinds the cockpit renders; new kinds land with their renderer.</summary>
    public static readonly IReadOnlyList<string> Kinds = ["number", "trend"];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private ScreenTemplateCatalog(
        string templateKey, int schemaVersion, string revision,
        IReadOnlyList<string> scenes, IReadOnlyList<TemplateCard> cards, SceneTypeCatalog? types = null)
    {
        TemplateKey = templateKey;
        SchemaVersion = schemaVersion;
        Revision = revision;
        Scenes = scenes;
        Cards = cards;
        Types = types;
        keysByScene = cards.ToLookup(c => c.Source.SceneKey, c => c.Source.ParameterKey);
    }

    public SceneTypeCatalog? Types { get; }
    public string TemplateKey { get; }
    public int SchemaVersion { get; }
    /// <summary>Content identity of the packed declaration; exports and runtime reads carry it.</summary>
    public string Revision { get; }
    public IReadOnlyList<string> Scenes { get; }
    public IReadOnlyList<TemplateCard> Cards { get; }

    private readonly ILookup<string, string> keysByScene;

    public IReadOnlyList<string> ParameterKeysForScene(string sceneKey) =>
        keysByScene[sceneKey].Distinct(StringComparer.Ordinal).ToArray();

    public IReadOnlyList<TemplateCardSource> DistinctSources() => Cards
        .Select(card => card.Source)
        .Distinct()
        .ToArray();

    /// <summary>Creates the factory root for a new instance-based screen.</summary>
    public ScreenBindings CreateInitialBindings(int rootAssetId)
    {
        if (Types is not { } catalog)
            return ScreenBindings.Empty;
        var factory = catalog.Types.Single(type => type.Kind == "factory");
        var root = new SceneInstance(Guid.NewGuid(), 1, factory.SceneTypeKey, null, factory.Name, 0, true, [], null, false);
        return new([new(root.SceneKey, rootAssetId)], [])
        {
            LastSceneNumber = root.SceneNumber,
            Plan = new(catalog.TemplateKey, catalog.Revision, [root])
        };
    }

    /// <summary>Loads the declaration packed with the API from candidate roots; only dev hosts fall back to the module root.</summary>
    public static ScreenTemplateCatalog LoadDefault(params string?[] candidateRoots)
    {
        var candidates = candidateRoots
            .Where(root => !string.IsNullOrWhiteSpace(root))
            .Select(root => Path.Combine(root!, "templates", TemplateFileName))
            .Distinct(StringComparer.OrdinalIgnoreCase);
        foreach (var path in candidates)
        {
            if (!File.Exists(path))
                continue;
            var scenesPath = Path.ChangeExtension(path, ".scenes.json");
            var positionsPath = Path.ChangeExtension(path, ".positions.json");
            if (!File.Exists(scenesPath) || !File.Exists(positionsPath))
                throw new InvalidOperationException("The scene or position catalog is missing from the screen package.");
            return FromJson(File.ReadAllText(path), File.ReadAllText(scenesPath), File.ReadAllText(positionsPath));
        }
        throw new InvalidOperationException(
            $"The screen template '{TemplateFileName}' is not packed with the API. Expected under a 'templates' folder of the content root.");
    }

    public static ScreenTemplateCatalog FromJson(string json, string? typeJson = null, string? positionJson = null)
    {
        var doc = string.IsNullOrWhiteSpace(json)
            ? throw EarlyWarningException.Invalid("The screen template declaration is empty.")
            : JsonSerializer.Deserialize<TemplateDocument>(json, Json)
              ?? throw EarlyWarningException.Invalid("The screen template declaration is not valid JSON.");

        var revision = Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(json.ReplaceLineEndings("\n"))))[..16];

        if (doc.SchemaVersion != SupportedSchemaVersion)
            throw EarlyWarningException.Invalid($"The screen template schema {doc.SchemaVersion} is not supported; expected {SupportedSchemaVersion}.");
        if (doc.TemplateKey is not { Length: > 0 and <= 100 } || !SemanticKey().IsMatch(doc.TemplateKey))
            throw EarlyWarningException.Invalid("The screen template key is invalid.");
        if (doc.Scenes is not { Count: > 0 and <= 500 } scenes ||
            scenes.Distinct(StringComparer.OrdinalIgnoreCase).Count() != scenes.Count ||
            scenes.Any(scene => string.IsNullOrWhiteSpace(scene) || scene != scene.Trim() || scene.Length > 100 || scene.Contains('/')))
            throw EarlyWarningException.Invalid("The screen template must declare distinct scene positions.");
        if (doc.Cards is not { Count: > 0 } cards || cards.Count > 500 ||
            cards.Select(card => card?.Id).Distinct(StringComparer.Ordinal).Count() != cards.Count ||
            cards.Any(card => card is null || string.IsNullOrEmpty(card.Id) || card.Id.Length > 100))
            throw EarlyWarningException.Invalid("The screen template must declare up to 500 cards with unique ids.");

        var sceneSet = scenes.ToHashSet(StringComparer.Ordinal);
        var parsed = new List<TemplateCard>(cards.Count);
        foreach (var card in cards)
        {
            var region = card.Region?.Trim();
            var kind = card.Kind?.Trim();
            var source = card.Source;
            if (region is null || !Regions.Contains(region) || kind is null || !Kinds.Contains(kind))
                throw EarlyWarningException.Invalid($"Card '{card.Id}' uses an unsupported region or render kind.");
            if (source is null || !sceneSet.Contains(source.SceneKey) || string.IsNullOrWhiteSpace(source.ParameterKey)
                || source.ParameterKey.Length > 100 || source.ParameterKey != source.ParameterKey.Trim())
                throw EarlyWarningException.Invalid($"Card '{card.Id}' references an undeclared scene or invalid parameter key.");
            if (card.FractionDigits is < 0 or > 10)
                throw EarlyWarningException.Invalid($"Card '{card.Id}' declares an invalid fraction digit count.");
            parsed.Add(new(card.Id, region, kind, card.FractionDigits, new(source.SceneKey, source.ParameterKey)));
        }

        if ((typeJson is null) != (positionJson is null))
            throw EarlyWarningException.Invalid("The scene catalog and screen positions must be packaged together.");
        if (typeJson is null)
            return new(doc.TemplateKey, doc.SchemaVersion, revision, Array.AsReadOnly(scenes.ToArray()), parsed);

        var types = SceneTypeCatalog.Load(doc.TemplateKey, revision, typeJson, positionJson!, scenes, parsed);
        var models = types.Positions.SelectMany(p => p.Owners.Select(t => (Type: t, p.SceneKey)))
            .ToDictionary(x => x.Type, x => x.SceneKey, StringComparer.Ordinal);
        var fixedCards = parsed.Select(card => card with
        {
            Source = card.Source with { SceneKey = models[card.Source.SceneKey] }
        }).ToArray();
        return new(doc.TemplateKey, doc.SchemaVersion, types.Revision,
            types.Positions.Select(p => p.SceneKey).ToArray(), fixedCards, types);
    }

    [GeneratedRegex(@"\A[a-z][a-z0-9]*(-[a-z0-9]+)*\z", RegexOptions.CultureInvariant)]
    internal static partial Regex SemanticKey();

    private sealed record TemplateDocument(int SchemaVersion, string? TemplateKey, List<string>? Scenes, List<TemplateCardPayload>? Cards);
    private sealed record TemplateCardPayload(string Id, string? Region, string? Kind, int? FractionDigits, TemplateCardSource? Source);
}
