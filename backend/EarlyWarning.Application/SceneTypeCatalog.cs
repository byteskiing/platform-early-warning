using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using EarlyWarning.Domain;

namespace EarlyWarning.Application;

/// <summary>Position keys belong to the rendered screen. Only types are repeated in a scene plan.</summary>
public sealed record ScenePosition(int Number, string SceneKey, string SceneTypeKey, IReadOnlyList<string>? OverviewTypes = null)
{
    internal IEnumerable<string> Owners => (OverviewTypes ?? []).Prepend(SceneTypeKey);
}
// Model keys belong to the installed layout. Read them from the layout file,
// but expose only reusable anchor and type keys in the scene catalog.
public sealed record SceneAnchor(string AnchorKey, string SceneTypeKey,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWriting)] string ModelKey);
public sealed record SceneParameter(string ParameterKey, string Name, bool Required, string Unit)
{
    internal IReadOnlyList<string> CardIds { get; init; } = [];
}

public sealed record SceneType(int TypeNumber, string SceneTypeKey, string Name, string Kind,
    IReadOnlyList<string> ParentTypes, IReadOnlyList<SceneParameter> Parameters);

public sealed record SceneDirectoryEntry(string SceneKey, int SceneNumber, string NumberLabel,
    string SceneTypeKey, int TypeNumber, string DisplayName, string? ParentSceneKey, Guid? SceneInstanceId, bool InService);

public sealed record SceneTypeCatalog(string TemplateKey, string Revision, IReadOnlyList<SceneType> Types)
{
    internal IReadOnlyList<ScenePosition> Positions { get; init; } = [];
    public IReadOnlyList<SceneAnchor> Anchors { get; init; } = [];

    // Pick a unique owner in the requested scope before filtering by access. Losing access to
    // the display source must not silently make another device appear at the same model position.
    public IReadOnlyDictionary<string, string> ModelScenes(IReadOnlyList<SceneInstance> scope, ISet<string> unavailable)
    {
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        var byType = Anchors.ToLookup(a => a.SceneTypeKey);
        foreach (var anchor in Anchors)
        {
            var unambiguous = byType[anchor.SceneTypeKey].Count() == 1;
            var matches = scope.Where(n => n.SceneTypeKey == anchor.SceneTypeKey &&
                (n.AnchorKey == anchor.AnchorKey || n.AnchorKey is null && unambiguous)).ToArray();
            var selected = matches.Length == 1 ? matches[0] : matches.SingleOrDefault(n => n.DisplaySource);
            if (selected is not null && !unavailable.Contains(selected.SceneKey))
                result.Add(anchor.ModelKey, selected.SceneKey);
        }
        return result;
    }

    public IReadOnlyList<SceneDirectoryEntry> Directory(ScreenBindings bindings)
    {
        var byType = Types.ToDictionary(t => t.SceneTypeKey);
        if (bindings.Plan is not { } plan)
        {
            var bound = bindings.Scenes.Select(s => s.SceneKey).ToHashSet();
            return Positions.OrderBy(p => p.Number).Select(p => new SceneDirectoryEntry(p.SceneKey, p.Number,
                SceneInstance.FormatNumber(p.Number), p.SceneTypeKey, byType[p.SceneTypeKey].TypeNumber,
                byType[p.SceneTypeKey].Name, null, null, bound.Contains(p.SceneKey))).ToArray();
        }
        var byId = plan.Instances.ToDictionary(n => n.SceneInstanceId);
        return plan.Instances.OrderBy(n => n.SceneNumber).Select(n => new SceneDirectoryEntry(
            n.SceneKey, n.SceneNumber, n.SceneKey, n.SceneTypeKey, byType[n.SceneTypeKey].TypeNumber, n.DisplayName,
            n.ParentInstanceId is Guid parent ? byId[parent].SceneKey : null, n.SceneInstanceId, n.InService)).ToArray();
    }

    private sealed record Definition(string TemplateKey, List<SceneType> Types);
    private sealed record Layout(string TemplateKey, List<ScenePosition> Positions,
        List<SceneAnchor>? Anchors);

    internal static SceneTypeCatalog Load(string key, string revision, string json, string positionJson,
        IReadOnlyList<string> declarations, IReadOnlyList<TemplateCard> cards)
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow
        };
        var source = JsonSerializer.Deserialize<Definition>(json, options);
        var layout = JsonSerializer.Deserialize<Layout>(positionJson, options);
        if (source?.TemplateKey != key || source.Types is not { Count: > 0 } || layout?.TemplateKey != key || layout.Positions is null ||
            source.Types.Any(t => t is null || string.IsNullOrWhiteSpace(t.SceneTypeKey) ||
                !ScreenTemplateCatalog.SemanticKey().IsMatch(t.SceneTypeKey) || t.TypeNumber <= 0 ||
                string.IsNullOrWhiteSpace(t.Name) || t.ParentTypes is null) ||
            source.Types.DistinctBy(t => t.TypeNumber).Count() != source.Types.Count ||
            source.Types.DistinctBy(t => t.SceneTypeKey).Count() != source.Types.Count ||
            source.Types.Count(t => t.Kind == "factory") != 1)
            throw EarlyWarningException.Invalid("Invalid scene type catalog.");

        var byKey = source.Types.ToDictionary(t => t.SceneTypeKey);
        var positions = layout.Positions;
        if (positions.Count == 0 || positions.Any(p => p is null || p.Number is <= 0 or > 999999 ||
                string.IsNullOrWhiteSpace(p.SceneKey) || p.SceneKey.Length > 100 || p.SceneKey.Contains('/') ||
                p.SceneTypeKey is null || !byKey.ContainsKey(p.SceneTypeKey)) ||
            positions.DistinctBy(p => p.SceneKey, StringComparer.OrdinalIgnoreCase).Count() != positions.Count ||
            positions.DistinctBy(p => p.Number).Count() != positions.Count)
            throw EarlyWarningException.Invalid("Each model position needs a distinct number and key.");
        var owners = positions.SelectMany(p => p.Owners).ToArray();
        if (owners.Length != declarations.Count || owners.Any(o => o is null || !byKey.ContainsKey(o)) ||
            !owners.ToHashSet(StringComparer.Ordinal).SetEquals(declarations))
            throw EarlyWarningException.Invalid("Every measured scene type needs exactly one fixed presentation location.");

        var anchors = layout.Positions.Select(p => new SceneAnchor(p.SceneTypeKey, p.SceneTypeKey, p.SceneKey))
            .Concat(layout.Anchors ?? []).ToList();
        if (anchors.Any(a => a is null || string.IsNullOrWhiteSpace(a.AnchorKey) ||
                !ScreenTemplateCatalog.SemanticKey().IsMatch(a.AnchorKey) || string.IsNullOrWhiteSpace(a.ModelKey) ||
                a.SceneTypeKey is null || !byKey.ContainsKey(a.SceneTypeKey)) ||
            anchors.DistinctBy(a => a.AnchorKey).Count() != anchors.Count ||
            anchors.DistinctBy(a => a.ModelKey).Count() != anchors.Count)
            throw EarlyWarningException.Invalid("Every model anchor needs a unique key, a unique model and a declared type.");

        var types = new List<SceneType>();
        foreach (var type in source.Types)
        {
            var parentKind = type.Kind switch
            {
                "factory" => null,
                "plant" => "factory",
                "unit" => "plant",
                "equipment" => "unit",
                _ => throw EarlyWarningException.Invalid($"Unknown scene kind '{type.Kind}'.")
            };
            if ((parentKind is null) != (type.ParentTypes.Count == 0) ||
                type.ParentTypes.Any(p => p is null || !byKey.TryGetValue(p, out var parent) || parent.Kind != parentKind))
                throw EarlyWarningException.Invalid($"Invalid parent type for '{type.SceneTypeKey}'.");

            var parameters = type.Parameters ?? [];
            if (parameters.Any(p => p is null || string.IsNullOrWhiteSpace(p.ParameterKey) ||
                    !Regex.IsMatch(p.ParameterKey, @"\A[A-Z][A-Z0-9]*(_[A-Z0-9]+)*\z", RegexOptions.CultureInvariant) ||
                    string.IsNullOrWhiteSpace(p.Name) || string.IsNullOrWhiteSpace(p.Unit)) ||
                parameters.DistinctBy(p => p.ParameterKey).Count() != parameters.Count)
                throw EarlyWarningException.Invalid($"Invalid parameter contract for '{type.SceneTypeKey}'.");
            types.Add(type with { Parameters = parameters });
        }

        // Card ownership is semantic. The fixed layout has no role in the per-instance lookup.
        var uses = cards.ToLookup(c => (c.Source.SceneKey, c.Source.ParameterKey), c => c.Id);
        var linked = types.Select(type => type with
        {
            Parameters = type.Parameters.Select(p => p with
            {
                CardIds = uses[(type.SceneTypeKey, p.ParameterKey)].ToArray()
            }).ToArray()
        }).ToArray();
        var mapped = linked.SelectMany(t => t.Parameters).ToArray();
        if (mapped.Any(p => p.CardIds.Count == 0) || mapped.Sum(p => p.CardIds.Count) != cards.Count)
            throw EarlyWarningException.Invalid("Every declared scene parameter and every screen card need one matching owner.");
        var identity = CockpitQueries.ComputeHash([revision, json.ReplaceLineEndings("\n"), positionJson.ReplaceLineEndings("\n")]);
        return new(key, identity, linked) { Positions = layout.Positions, Anchors = anchors };
    }
}

public sealed partial class ScreenTemplateCatalog
{
    public SceneTypeCatalog RequireTypes() => Types ??
        throw EarlyWarningException.Invalid("This template does not declare a scene catalog.");

    /// <summary>Read only requested measurements plus matching peers on explicitly shared collection assets.</summary>
    internal ScreenTemplateCatalog ReadScope(ScreenBindings bindings, HashSet<string> selected, string? parameterKey = null)
    {
        var keys = Cards.Where(c => selected.Contains(c.Source.SceneKey) &&
                (parameterKey is null || c.Source.ParameterKey == parameterKey))
            .Select(c => c.Source.ParameterKey).ToHashSet(StringComparer.Ordinal);
        var needed = new HashSet<string>(selected, StringComparer.Ordinal);
        if (bindings.Plan is { } plan)
        {
            var owners = bindings.Scenes.ToDictionary(s => s.SceneKey, s => s.AssetId);
            var collectors = plan.Instances.Where(n => n.InService && selected.Contains(n.SceneKey))
                .Select(n => n.CollectionAssetId ?? owners.GetValueOrDefault(n.SceneKey))
                .Where(id => id > 0).ToHashSet();
            foreach (var node in plan.Instances.Where(n => n.InService))
            {
                if (collectors.Contains(node.CollectionAssetId ?? owners.GetValueOrDefault(node.SceneKey)))
                    needed.Add(node.SceneKey);
            }
        }
        var cards = Cards.Where(c => needed.Contains(c.Source.SceneKey) && keys.Contains(c.Source.ParameterKey)).ToArray();
        return new(TemplateKey, SchemaVersion, Revision, needed.ToArray(), cards, Types);
    }

    /// <summary>Materialize declared uses once, with a unique owner per screen point and card.</summary>
    public ScreenTemplateCatalog Expand(ScreenBindings bindings, bool includeInactive = false, string? focus = null)
    {
        if (bindings.Plan is not { } plan)
            return this;
        var catalog = RequireTypes();
        if (plan.TemplateKey != TemplateKey || plan.TemplateRevision != catalog.Revision)
            throw EarlyWarningException.Conflict("The published scene catalog revision is not installed.");
        var nodes = SceneTree.Select(plan, focus, includeInactive)
            .OrderBy(n => n.SortOrder).ThenBy(n => n.SceneNumber).ToArray();

        var types = catalog.Types.ToDictionary(t => t.SceneTypeKey);
        var uses = Cards.ToDictionary(c => c.Id);
        var scoped = new List<TemplateCard>();
        var counts = nodes.CountBy(n => n.SceneTypeKey).ToDictionary();
        foreach (var node in nodes)
        {
            var type = types[node.SceneTypeKey];
            // Never choose the first of several possible owners for a fixed-position card.
            var display = counts[node.SceneTypeKey] == 1 || node.DisplaySource;
            foreach (var parameter in type.Parameters.Where(p => p.Required || node.OptionalParameters.Contains(p.ParameterKey)))
            foreach (var id in parameter.CardIds)
            {
                var card = uses[id];
                scoped.Add(card with
                {
                    Id = display ? id : $"{id}--{node.SceneKey}",
                    Source = new(node.SceneKey, parameter.ParameterKey)
                });
            }
        }
        return new(TemplateKey, SchemaVersion, catalog.Revision, nodes.Select(n => n.SceneKey).ToArray(), scoped, catalog);
    }
}
