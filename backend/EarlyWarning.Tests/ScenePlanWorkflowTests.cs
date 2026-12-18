using System.Text.Json;
using ClosedXML.Excel;
using EarlyWarning.Application;
using EarlyWarning.Domain;
using Xunit;

namespace EarlyWarning.Tests;

public sealed partial class CockpitDataTests
{
    private static ScreenTemplateCatalog Installed() => ScreenTemplateCatalog.LoadDefault(AppContext.BaseDirectory);

    private static readonly Dictionary<string, (int Offset, string Unit)> FurnacePoints = new()
    {
        ["GASIFIER_TEMP"] = (1000, "°C"),
        ["SLURRY_CONC"] = (2000, "%"),
        ["GASIFIER_PRESSURE"] = (3000, "MPa"),
        ["QUENCH_CHAMBER_LEVEL"] = (4000, "%"),
        ["BURNER_COOLING_FLOW"] = (5000, "m³/h")
    };

    // Load the same request an engineer uses in the quickstart. Only the two server-issued tokens change.
    private static async Task<ScenePlanInput> SiteAsync(TestCockpit setup, CancellationToken ct)
    {
        var types = await setup.Manager.SceneTypesAsync(setup.Id, ct);
        var json = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "scene-plan.json"), ct);
        var input = JsonSerializer.Deserialize<ScenePlanInput>(json, JsonSerializerOptions.Web)!;
        var required = types.Types.Single(t => t.SceneTypeKey == "gasifier").Parameters.Where(p => p.Required);
        Assert.Equal(FurnacePoints.Keys.Order(), required.Select(p => p.ParameterKey).Order());
        foreach (var (key, point) in FurnacePoints)
            setup.Bindings.Parameters.TryAdd(key, (20 + setup.Bindings.Parameters.Count, point.Unit));
        var ids = input.Instances.ToDictionary(n => n.Reference, n => n.AssetId!.Value);
        foreach (var scene in input.Instances.Where(n => n.ParentReference is not null))
        {
            var asset = scene.AssetId!.Value;
            var isFurnace = scene.SceneTypeKey == "gasifier";
            var name = isFurnace ? $"{asset % 10} 号气化炉" : scene.Reference;
            setup.Sources.Assets.Add(new(asset, ids[scene.ParentReference!], isFurnace ? $"F-0{asset % 10}" : scene.Reference,
                name, null, true, null, "site", isFurnace ? "equipment" : "unit"));
            if (!isFurnace) continue;
            foreach (var (key, point) in FurnacePoints)
                setup.Sources.Tags.Add(new(point.Offset + asset, asset, 7, key, $"ns=2;s={key}.{asset}",
                    "Double", "Read", point.Unit, true, "Subscription"));
            var hazard = new SourceHazard(Guid.NewGuid(), asset, "炉温偏高", null, null, true, true, null, null, null);
            setup.Sources.HazardDetails.Add(hazard.Id, hazard);
        }
        return input with { DraftId = setup.Screen.Draft.DraftId, TemplateRevision = types.Revision };
    }

    private static ScenePlanInput Edit(ScenePlanInput input, BindingDraft draft) => input with
    {
        DraftId = draft.DraftId,
        Instances = input.Instances.Zip(draft.Bindings.Plan!.Instances,
            (row, node) => row with { SceneInstanceId = node.SceneInstanceId }).ToArray()
    };

    private static void BindAll(TestCockpit setup, ScenePlanInput input)
    {
        foreach (var row in input.Instances.Where(i => i.SceneTypeKey == "gasifier"))
            foreach (var (key, point) in FurnacePoints)
                setup.Bindings.Set(row.AssetId!.Value, key, point.Offset + row.AssetId.Value);
    }

    private static async Task<BindingVersion> PublishAsync(TestCockpit setup, BindingDraft draft, CancellationToken ct)
    {
        var check = await setup.Manager.CheckAsync(setup.Id, draft.DraftId, ct);
        Assert.Empty(check.Issues);
        return await setup.Manager.ApplyAsync(setup.Id, draft.DraftId, ct, check.BindingRevision);
    }

    [Fact]
    public async Task New_screen_starts_with_one_factory_and_can_add_an_unassigned_group()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var initial = setup.Screen.Draft;
        var plan = Assert.IsType<ScenePlan>(initial.Bindings.Plan);
        var root = Assert.Single(plan.Instances);
        Assert.Equal(("S0001", "factory", 1), (root.SceneKey, root.SceneTypeKey, initial.Bindings.LastSceneNumber));
        Assert.Null(root.ParentInstanceId);
        Assert.True(root.InService);
        var rootBinding = Assert.Single(initial.Bindings.Scenes);
        Assert.Equal((root.SceneKey, setup.Screen.Screen.RootAssetId), (rootBinding.SceneKey, rootBinding.AssetId));
        Assert.Null(setup.Screen.Screen.ActiveVersion);
        Assert.Equal(root.SceneInstanceId, Assert.Single((await setup.Store.FindAsync(setup.Id, ct))!.Draft.Bindings.Plan!.Instances).SceneInstanceId);

        var edit = await setup.Manager.GetScenePlanAsync(setup.Id, ct);
        var added = await setup.Manager.SaveScenePlanAsync(setup.Id, edit with
        {
            Instances = [.. edit.Instances, new("plant", root.SceneKey, "gasification-plant", InService: false)]
        }, ct);
        var group = added.Bindings.Plan!.Instances.Single(node => node.SceneTypeKey == "gasification-plant");
        Assert.Equal(root.SceneInstanceId, group.ParentInstanceId);
        Assert.False(group.InService);
        Assert.DoesNotContain(added.Bindings.Scenes, scene => scene.SceneKey == group.SceneKey);

        var next = await setup.Manager.GetScenePlanAsync(setup.Id, ct);
        var enabled = await setup.Manager.SaveScenePlanAsync(setup.Id, next with
        {
            Instances = next.Instances.Select(node => node.Reference == group.SceneKey ? node with { InService = true } : node).ToArray()
        }, ct);
        Assert.True(enabled.Bindings.Plan!.Instances.Single(node => node.SceneKey == group.SceneKey).InService);
    }

    [Fact]
    public async Task Eight_furnaces_use_one_template_and_one_workbook_with_independent_runtime_trend_and_hazards()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var plan = await SiteAsync(setup, ct);
        var draft = await setup.Manager.SaveScenePlanAsync(setup.Id, plan, ct);
        var nodes = draft.Bindings.Plan!.Instances;
        Assert.Equal(15, nodes.Count);
        Assert.Equal(15, nodes.DistinctBy(n => n.SceneInstanceId).Count());
        Assert.All(nodes, n => Assert.True(n.InService));
        Assert.Equal("S0001", nodes[0].SceneKey);
        var directory = (await setup.Manager.SceneOptionsAsync(setup.Id, ct)).Directory!;
        var indexed = directory.Single(s => s.NumberLabel == "S0004");
        Assert.Equal((101, "gasifier", "S0003"), (indexed.TypeNumber, indexed.SceneTypeKey, indexed.ParentSceneKey));
        var check = await setup.Manager.CheckAsync(setup.Id, draft.DraftId, ct);
        Assert.False(check.CanPublish);
        Assert.Equal((15, 40, 0), (check.InServiceCount, check.RequiredPoints, check.BoundPoints));
        Assert.Equal(40, check.Issues.Count);
        await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Manager.ApplyAsync(setup.Id, draft.DraftId, ct, check.BindingRevision));

        var specs = await setup.Manager.PointRequirementsAsync(setup.Id, ct, draft.DraftId);
        Assert.Equal(40, specs.Rows.Count);
        Assert.All(specs.Rows, row =>
        {
            Assert.Equal(FurnacePoints[row.ParameterKey].Unit, row.Unit);
            if (row.ParameterKey == "GASIFIER_TEMP") Assert.Equal("气化炉温度", row.Label);
            Assert.Contains(Assert.Single(row.SceneKeys), row.SceneLabel!);
        });
        var bytes = await setup.Manager.ExportImportAsync(setup.Id, ct, draftId: draft.DraftId);
        using var book = new XLWorkbook(new MemoryStream(bytes));
        var uses = book.Worksheets.Where(sheet => sheet.Name != "Configuration")
            .SelectMany(sheet => sheet.RowsUsed().Skip(1)).ToArray();
        Assert.Equal(56, uses.Length);
        var rows = uses.Where(row => !row.Cell(10).Style.Protection.Locked).ToArray();
        Assert.Equal(40, rows.Length);
        var byFurnace = rows.GroupBy(row => row.Cell(2).GetString()).ToArray();
        Assert.Equal(8, byFurnace.Length);
        Assert.All(byFurnace, group =>
            Assert.Equal(FurnacePoints.Keys.Order(), group.Select(row => row.Cell(5).GetString()).Order()));
        foreach (var row in rows) row.Cell(10).Value = row.Cell(5).GetString();
        using var filled = new MemoryStream();
        book.SaveAs(filled);
        filled.Position = 0;
        var preview = await setup.Manager.PreviewImportAsync(setup.Id, filled, ct, draft.DraftId);
        Assert.All(preview.Rows, row => Assert.Null(row.IssueCode));
        Assert.Equal(40, preview.Rows.Select(r => r.TargetTagId).Distinct().Count());
        Assert.Empty((await setup.Queries.RuntimeAsync(setup.Id, ct)).Points);
        await setup.Manager.ApplyImportAsync(setup.Id, Assert.IsType<Guid>(preview.BatchId), ct);
        var ready = await setup.Manager.CheckAsync(setup.Id, draft.DraftId, ct);
        Assert.True(ready.CanPublish);
        Assert.Equal(40, ready.BoundPoints);
        Assert.Empty((await setup.Queries.RuntimeAsync(setup.Id, ct)).Points);
        var stale = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.ApplyAsync(setup.Id, draft.DraftId, ct, check.BindingRevision));
        Assert.Equal(409, stale.StatusCode);
        var version = await setup.Manager.ApplyAsync(setup.Id, draft.DraftId, ct, ready.BindingRevision);
        Assert.Equal(version, await setup.Manager.ApplyAsync(setup.Id, draft.DraftId, ct, ready.BindingRevision));

        setup.Bindings.ResolvedAssets.Clear();
        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Equal(8, Assert.Single(setup.Bindings.ResolvedAssets).Length);
        Assert.Empty(runtime.Issues);
        Assert.Equal(15, runtime.Instances!.Count);
        Assert.Equal(40, runtime.Points.Count);
        Assert.Equal(56, runtime.Cards.DistinctBy(c => c.Id).Count());
        Assert.Equal("S0004", runtime.Cards.Single(c => c.Id == "gasifier-temperature").SceneKey);
        foreach (var point in runtime.Points)
            Assert.Equal(FurnacePoints[point.ParameterKey].Offset + runtime.Scenes.Single(n => n.SceneKey == point.SceneKey).AssetId, point.TagId);
        var key = runtime.Scenes.Single(s => s.AssetId == 221).SceneKey;
        var focused = await setup.Queries.RuntimeAsync(setup.Id, ct, key);
        var current = Assert.Single(focused.Points, p => p.ParameterKey == "GASIFIER_TEMP");
        Assert.Equal(key, focused.ModelScenes!["R1201"]);
        Assert.Equal(1221, current.TagId);
        Assert.Equal(key, focused.Cards.Single(c => c.Id == "gasifier-temperature").SceneKey);
        Assert.Equal(7, focused.Cards.Count);
        var to = DateTimeOffset.UtcNow;
        var query = new HistoryQuery(version.Version, key, "GASIFIER_TEMP", current.ReferenceRevision, to.AddMinutes(-5), to);
        await setup.Queries.HistoryAsync(setup.Id, query, ct);
        Assert.Equal(1221, Assert.Single(setup.Sources.LastHistory!.TagIds));
        var wrong = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.HistoryAsync(setup.Id, query with { SceneKey = "S0004" }, ct));
        Assert.Equal(409, wrong.StatusCode);

        var unit = runtime.Scenes.Single(s => s.AssetId == 22).SceneKey;
        var onUnit = await setup.Queries.RuntimeAsync(setup.Id, ct, unit);
        Assert.Equal(10, onUnit.Points.Count);
        Assert.DoesNotContain(onUnit.Cards, card => card.Id == "gasifier-temperature");
        var alarms = await setup.Queries.HazardsAsync(setup.Id, version.Version, unit, ct);
        Assert.Equal(2, alarms.Items.Count);
        Assert.Equal([22, 221, 222], setup.Sources.ListedAssets.ToArray().Order());
        var moved = setup.Sources.Assets.Single(a => a.Id == 221);
        setup.Sources.Assets.Remove(moved);
        setup.Sources.Assets.Add(moved with { ParentId = 11 });
        Assert.Equal(5, (await setup.Queries.RuntimeAsync(setup.Id, ct, unit)).Points.Count);
        Assert.Single((await setup.Queries.HazardsAsync(setup.Id, version.Version, unit, ct)).Items);
        await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Queries.HistoryAsync(setup.Id, query, ct));
    }

    [Fact]
    public async Task Number_stays_with_identity_across_rename_sort_removal_and_revision_restore()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var input = await SiteAsync(setup, ct);
        BindAll(setup, input);
        var first = await setup.Manager.SaveScenePlanAsync(setup.Id, input, ct);
        var firstVersion = await PublishAsync(setup, first, ct);
        var edit = Edit(input, first);
        var rows = edit.Instances.Reverse().Select(n => n.AssetId == 111
            ? n with { DisplayName = "备用炉", SortOrder = 999 } : n).ToArray();
        var renamed = await setup.Manager.SaveScenePlanAsync(setup.Id, edit with { Instances = rows }, ct);
        var original = first.Bindings.Plan!.Instances.Single(n => n.SceneKey == "S0004");
        var current = renamed.Bindings.Plan!.Instances.Single(n => n.SceneInstanceId == original.SceneInstanceId);
        Assert.Equal(("S0004", "备用炉", 999), (current.SceneKey, current.DisplayName, current.SortOrder));
        Assert.Equal("1 号气化炉", (await setup.Queries.RuntimeAsync(setup.Id, ct)).Instances!.Single(n => n.SceneKey == "S0004").DisplayName);
        Assert.Equal(409, (await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.SaveScenePlanAsync(setup.Id, edit, ct))).StatusCode);
        var without = rows.Where(n => n.AssetId != 111).ToArray();
        var removed = await setup.Manager.SaveScenePlanAsync(setup.Id,
            edit with { DraftId = renamed.DraftId, Instances = without }, ct);
        var replaced = await setup.Manager.SaveScenePlanAsync(setup.Id,
            edit with { DraftId = removed.DraftId, Instances = [.. without, input.Instances.Single(n => n.AssetId == 111)] }, ct);
        Assert.Equal("S0016", replaced.Bindings.Scenes.Single(s => s.AssetId == 111).SceneKey);
        await PublishAsync(setup, replaced, ct);
        var restored = await setup.Manager.RestoreAsync(setup.Id, firstVersion.Version, replaced.DraftId, ct);
        Assert.Equal(16, restored.Bindings.LastSceneNumber);
        Assert.Equal("S0004", restored.Bindings.Scenes.Single(s => s.AssetId == 111).SceneKey);
        var repeated = await setup.Manager.SaveScenePlanAsync(setup.Id, input with { DraftId = restored.DraftId }, ct);
        Assert.Equal(16, repeated.Bindings.LastSceneNumber);
        var form = await setup.Manager.GetScenePlanAsync(setup.Id, ct);
        var row = form.Instances.Single(n => n.AssetId == 111);
        Assert.Equal(("S0004", "S0003", original.SceneInstanceId), (row.Reference, row.ParentReference, row.SceneInstanceId));
        var dropped = await setup.Manager.SaveScenePlanAsync(setup.Id,
            form with { Instances = form.Instances.Where(n => n != row).ToArray() }, ct);
        var again = await setup.Manager.SaveScenePlanAsync(setup.Id,
            input with { DraftId = dropped.DraftId }, ct);
        Assert.Equal("S0017", again.Bindings.Scenes.Single(s => s.AssetId == 111).SceneKey);
        Assert.Equal("S0016", (await setup.Queries.RuntimeAsync(setup.Id, ct)).Scenes.Single(s => s.AssetId == 111).SceneKey);
    }

    [Fact]
    public async Task Invalid_trees_draft_overposting_and_implicit_retargeting_cannot_change_an_assignment()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var input = await SiteAsync(setup, ct);
        async Task Invalid(string code, IReadOnlyList<SceneInput> nodes)
        {
            var error = await Assert.ThrowsAsync<EarlyWarningException>(() =>
                setup.Manager.SaveScenePlanAsync(setup.Id, input with { Instances = nodes }, ct));
            Assert.Contains(error.Issues!, problem => problem.Code == code);
        }
        var furnace = input.Instances.Single(n => n.AssetId == 111);
        var other = input.Instances.Where(n => n != furnace).ToArray();
        await Invalid("single_factory_required", [.. input.Instances, new("extra", null, "factory")]);
        await Invalid("invalid_parent", [.. other, furnace with { ParentReference = "plant-1" }]);
        await Invalid("outside_parent_asset", [.. other, furnace with { ParentReference = "unit-2-1" }]);
        await Invalid("duplicate_scene_asset", [.. other, furnace with { AssetId = 112 }]);
        await Invalid("invalid_collection_asset", [.. other, furnace with { CollectionAssetId = 21 }]);
        await Invalid("duplicate_display_source", input.Instances.Select(n =>
            n.AssetId == 112 ? n with { DisplaySource = true } : n).ToArray());
        await Invalid("parent_not_in_service", input.Instances.Select(n =>
            n.AssetId == 11 ? n with { InService = false } : n).ToArray());
        await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Manager.SaveScenePlanAsync(
            setup.Id, input with { Instances = [.. other, furnace with { OptionalParameters = ["TT701103_AI1"] }] }, ct));
        await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Manager.SaveScenePlanAsync(
            setup.Id, input with { TemplateRevision = "unknown" }, ct));
        var saved = await setup.Manager.SaveScenePlanAsync(setup.Id, input, ct);
        var edit = Edit(input, saved);
        var swapped = edit.Instances.Select(n => n.AssetId is 111 or 112
            ? n with { AssetId = n.AssetId == 111 ? 112 : 111 } : n).ToArray();
        await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.SaveScenePlanAsync(setup.Id, edit with { Instances = swapped }, ct));
        var kept = await setup.Manager.SaveAsync(setup.Id, saved.DraftId,
            saved.Bindings with { Plan = null, LastSceneNumber = 0 }, ct);
        Assert.Equal(15, kept.Bindings.LastSceneNumber);
        Assert.Equal(15, kept.Bindings.Plan!.Instances.Count);
    }

    [Fact]
    public async Task Common_collection_asset_requires_explicit_selection_and_prevents_shared_furnace_measurements()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var site = await SiteAsync(setup, ct);
        BindAll(setup, site);
        setup.Sources.Tags.Add(new(728, 11, 5, "TT701103_AI1", "ua-unit", "Double", "Read", "°C", true, "Subscription"));
        setup.Bindings.Set(111, "GASIFIER_TEMP", 728);
        var initial = await setup.Manager.SaveScenePlanAsync(setup.Id, site, ct);
        var blocked = await setup.Manager.CheckAsync(setup.Id, initial.DraftId, ct);
        Assert.Contains(blocked.Issues, i => i.Code == "unauthorized" && i.Key == "S0004/GASIFIER_TEMP");
        var edit = Edit(site, initial);
        var allowed = edit with { Instances = edit.Instances.Select(n => n.AssetId is 111 or 112
            ? n with { CollectionAssetId = 11 } : n).ToArray() };
        var saved = await setup.Manager.SaveScenePlanAsync(setup.Id, allowed, ct);
        var points = await setup.Manager.PointRequirementsAsync(setup.Id, ct, saved.DraftId);
        var one = points.Rows.Single(r => r.AssetId == 111 && r.ParameterKey == "GASIFIER_TEMP");
        var two = points.Rows.Single(r => r.AssetId == 112 && r.ParameterKey == "GASIFIER_TEMP");
        Assert.Equal(728, one.CurrentTagId);
        var rejected = await setup.Manager.PreviewPointAsync(setup.Id,
            new(two.ReferenceKey, 728, two.CurrentTagId, points.BindingRevision), ct, saved.DraftId);
        Assert.Null(rejected.BatchId);
        Assert.Equal("duplicate_equipment_measurement", Assert.Single(rejected.Rows).IssueCode);
        var foreign = await setup.Manager.PreviewPointAsync(setup.Id,
            new(two.ReferenceKey, 1221, two.CurrentTagId, points.BindingRevision), ct, saved.DraftId);
        Assert.Equal("tag_out_of_scope", Assert.Single(foreign.Rows).IssueCode);
        Assert.Empty(setup.Bindings.Previews);

        var ready = await setup.Manager.CheckAsync(setup.Id, saved.DraftId, ct);
        Assert.True(ready.CanPublish);
        setup.Bindings.SourceRevisions[111] = "server-reconfigured";
        Assert.Equal(409, (await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.ApplyAsync(setup.Id, saved.DraftId, ct, ready.BindingRevision))).StatusCode);
        var version = await PublishAsync(setup, saved, ct);
        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct, "S0004");
        var temperature = Assert.Single(runtime.Points, p => p.ParameterKey == "GASIFIER_TEMP");
        Assert.Equal(728, temperature.TagId);
        Assert.Null(Assert.Single(runtime.Instances!).CollectionAssetId);
        await setup.Queries.HazardsAsync(setup.Id, version.Version, "S0004", ct);
        Assert.Equal([111], setup.Sources.ListedAssets.ToArray());
        setup.Bindings.Set(112, "GASIFIER_TEMP", 728);
        var duplicate = await setup.Manager.CheckAsync(setup.Id, saved.DraftId, ct);
        Assert.Equal(2, duplicate.Issues.Count(i => i.Code == "duplicate_equipment_measurement"));
        var partial = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Equal(38, partial.Points.Count);
        var unaffected = await setup.Queries.RuntimeAsync(setup.Id, ct, "S0004");
        Assert.Equal(4, unaffected.Points.Count);
        Assert.DoesNotContain(unaffected.Points, p => p.ParameterKey == "GASIFIER_TEMP");
        var to = DateTimeOffset.UtcNow;
        var query = new HistoryQuery(version.Version, "S0004", "GASIFIER_TEMP",
            temperature.ReferenceRevision, to.AddMinutes(-5), to);
        await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Queries.HistoryAsync(setup.Id, query, ct));
        Assert.Null(setup.Sources.LastHistory);
    }

    [Fact]
    public async Task Original_demo_positions_stay_intact_and_an_unpublished_plan_cannot_take_over_the_screen()
    {
        var ct = TestContext.Current.CancellationToken;
        var catalog = Installed();
        Assert.Equal(10, catalog.Scenes.Count);
        Assert.Equal(34, catalog.Cards.Count);
        Assert.Equal(31, catalog.DistinctSources().Count);
        Assert.Equal(20, catalog.RequireTypes().Types.Count);
        var typeJson = JsonSerializer.Serialize(catalog.RequireTypes(), JsonSerializerOptions.Web);
        Assert.DoesNotContain("modelKey", typeJson, StringComparison.OrdinalIgnoreCase);
        Assert.Contains(catalog.RequireTypes().Anchors, a => a.SceneTypeKey == "gasifier" && a.ModelKey == "R1201");
        Assert.DoesNotContain("R1201", typeJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("TT701103_AI1", typeJson);
        await using var setup = await TestCockpit.CreateAsync(catalog: catalog);
        // This scenario starts with an existing fixed-position screen.
        var fixedDraft = await setup.Store.SaveDraftAsync(setup.Id, setup.Screen.Draft.DraftId, new([], []), ct);
        var site = (await SiteAsync(setup, ct)) with { DraftId = fixedDraft.DraftId };
        const int shared = 285;
        setup.Sources.Assets.Add(new(shared, 1, "COLLECTOR", "气化单元采集", null, true, null, "site"));
        var known = new Dictionary<string, (int Id, string Tag)>
        {
            ["GASIFIER_TEMP"] = (728, "TT701103_AI1"),
            ["OXYGEN_COAL_RATIO"] = (876, "OX_COAL_R1"),
            ["SYNGAS_OUTPUT"] = (614, "FT701115_AI1")
        };
        var i = 0;
        foreach (var parameter in catalog.RequireTypes().Types.SelectMany(t => t.Parameters))
        {
            var key = parameter.ParameterKey;
            var source = known.GetValueOrDefault(key, (5000 + i, $"TEST_{i}"));
            setup.Bindings.Parameters[key] = (100 + i++, parameter.Unit);
            setup.Sources.Tags.Add(new(source.Item1, shared, 5, source.Item2, $"ua-{source.Item1}", "Double", "Read",
                parameter.Unit, true, "Subscription"));
            setup.Bindings.Set(shared, key, source.Item1);
        }
        var positions = (await setup.Manager.SceneOptionsAsync(setup.Id, ct)).Directory!;
        Assert.Equal(10, positions.Select(p => p.NumberLabel).Distinct().Count());
        Assert.Equal("S0003", positions.Single(p => p.SceneKey == "R1201").NumberLabel);
        var demo = await setup.Manager.SaveAsync(setup.Id, site.DraftId,
            new(catalog.Scenes.Select(k => new SceneBinding(k, shared, 1)).ToArray(), []), ct);
        await setup.ApplyAsync(demo.DraftId);
        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Empty(runtime.Issues);
        Assert.Equal(31, runtime.Points.Count);
        Assert.Equal(34, runtime.Cards.Count);
        foreach (var (key, source) in known)
            Assert.Equal(source.Id, runtime.Points.Single(p => p.ParameterKey == key).TagId);
        Assert.Equal("R1201", runtime.Cards.Single(c => c.Id == "gasifier-temperature").SceneKey);
        var requirements = await setup.Manager.PointRequirementsAsync(setup.Id, ct);
        Assert.Equal("S0003 · R1201", requirements.Rows.Single(r => r.ParameterKey == "GASIFIER_TEMP").SceneLabel);
        var draft = await setup.Manager.SaveScenePlanAsync(setup.Id, site with { DraftId = demo.DraftId }, ct);
        Assert.Equal("S0011", draft.Bindings.Plan!.Instances[0].SceneKey);
        Assert.Equal(31, (await setup.Manager.PointRequirementsAsync(setup.Id, ct)).Rows.Count);
        Assert.Equal(40, (await setup.Manager.PointRequirementsAsync(setup.Id, ct, draft.DraftId)).Rows.Count);
        var unchanged = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Equal(runtime.BindingRevision, unchanged.BindingRevision);
        Assert.Equal(runtime.Points, unchanged.Points);
    }

    [Fact]
    public async Task Planned_inventory_detects_accidental_omissions_and_allows_four_of_eight_to_enter_service()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var input = await SiteAsync(setup, ct);
        var rows = input.Instances.Select(n => n.SceneTypeKey switch
        {
            // The site has no matching Equipment node for these display groups.
            "gasification-plant" or "gasification-unit" => n with { AssetId = null },
            "gasifier" when n.AssetId > 200 => n with { InService = false, ParameterTemplateId = null },
            _ => n
        }).ToArray();
        BindAll(setup, input with { Instances = rows.Where(n => n.InService).ToArray() });
        var partial = await setup.Manager.SaveScenePlanAsync(setup.Id,
            input with { Instances = rows.Where(n => n.AssetId != 222).ToArray() }, ct);
        var missing = await setup.Manager.CheckAsync(setup.Id, partial.DraftId, ct);
        Assert.False(missing.CanPublish);
        Assert.Equal("planned_equipment_missing", Assert.Single(missing.Issues).Code);
        Assert.Equal([222], missing.EquipmentCoverage!.MissingAssetIds);
        var edit = await setup.Manager.GetScenePlanAsync(setup.Id, ct);
        var pending = rows.Single(n => n.AssetId == 222) with { ParentReference = edit.Instances[^1].ParentReference };
        var draft = await setup.Manager.SaveScenePlanAsync(setup.Id,
            edit with { Instances = [.. edit.Instances, pending], PlannedEquipmentAssetIds = null }, ct);
        var ready = await setup.Manager.CheckAsync(setup.Id, draft.DraftId, ct);
        Assert.True(ready.CanPublish);
        Assert.Equal(20, ready.RequiredPoints);
        var coverage = ready.EquipmentCoverage!;
        Assert.Equal((8, 8, 4), (coverage.PlannedCount, coverage.AssignedCount, coverage.InServiceCount));
        Assert.Equal([211, 212, 221, 222], coverage.NotInServiceAssetIds);
        await setup.Manager.ApplyAsync(setup.Id, draft.DraftId, ct, ready.BindingRevision);
        var active = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Equal(20, active.Points.Count);
        Assert.DoesNotContain(active.Scenes, s => s.AssetId > 200);

        var staged = await setup.Manager.GetScenePlanAsync(setup.Id, ct);
        var next = await setup.Manager.SaveScenePlanAsync(setup.Id, staged with
        {
            Instances = staged.Instances.Select(n => n.AssetId == 211
                ? n with { InService = true, ParameterTemplateId = 1 } : n).ToArray()
        }, ct);
        var points = await setup.Manager.PointRequirementsAsync(setup.Id, ct, next.DraftId);
        Assert.Equal(25, points.Rows.Count);
        Assert.Equal(20, (await setup.Manager.PointRequirementsAsync(setup.Id, ct)).Rows.Count);
        var choice = points.Rows.Single(r => r.AssetId == 211 && r.ParameterKey == "GASIFIER_TEMP");
        var preview = await setup.Manager.PreviewPointAsync(setup.Id,
            new(choice.ReferenceKey, 1211, null, points.BindingRevision), ct, next.DraftId);
        var reloaded = await setup.Manager.GetScenePlanAsync(setup.Id, ct);
        await setup.Manager.SaveScenePlanAsync(setup.Id, reloaded, ct);
        var stale = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.ApplyImportAsync(setup.Id, preview.BatchId!.Value, ct));
        Assert.Equal(409, stale.StatusCode);
        Assert.Equal(0, setup.Bindings.ApplyCalls);
        Assert.Equal(20, (await setup.Queries.RuntimeAsync(setup.Id, ct)).Points.Count);
    }

    [Fact]
    public async Task Fixed_positions_allow_a_partial_template_but_in_service_instances_require_every_selected_key()
    {
        var ct = TestContext.Current.CancellationToken;
        var json = TemplateJson.Replace("\"sceneKey\": \"T1301\"", "\"sceneKey\": \"R1201\"", StringComparison.Ordinal);
        await using var demo = await TestCockpit.CreateAsync(json);
        var draft = await demo.Manager.SaveAsync(demo.Id, demo.Screen.Draft.DraftId, new([new("R1201", 2, 2)], []), ct);
        await demo.ApplyAsync(draft.DraftId);
        var partial = await demo.Queries.RuntimeAsync(demo.Id, ct);
        Assert.Contains(partial.Issues, issue => issue.Code == "parameter_missing");

        await using var site = await TestCockpit.CreateAsync(catalog: Installed());
        var input = await SiteAsync(site, ct);
        BindAll(site, input);
        site.Bindings.Parameters["CARBON_CONVERSION"] = (13, "%");
        var selected = await site.Manager.SaveScenePlanAsync(site.Id, input with
        {
            Instances = input.Instances.Select(n => n.AssetId == 111
                ? n with { OptionalParameters = ["CARBON_CONVERSION"] } : n).ToArray()
        }, ct);
        var check = await site.Manager.CheckAsync(site.Id, selected.DraftId, ct);
        Assert.Equal((41, 40), (check.RequiredPoints, check.BoundPoints));
        Assert.Equal("S0004/CARBON_CONVERSION", Assert.Single(check.Issues).Key);
        Assert.False(check.CanPublish);
    }

    [Fact]
    public async Task Versions_name_the_published_draft_and_keep_published_bindings_readable()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var input = await SiteAsync(setup, ct);
        var rows = input.Instances.Select(n => n.SceneTypeKey switch
        {
            "gasification-plant" or "gasification-unit" => n with { AssetId = null },
            "gasifier" when n.AssetId > 200 => n with { InService = false, ParameterTemplateId = null },
            _ => n
        }).ToArray();
        BindAll(setup, input with { Instances = rows.Where(n => n.InService).ToArray() });
        var ready = await setup.Manager.SaveScenePlanAsync(setup.Id, input with { Instances = rows }, ct);
        var published = await PublishAsync(setup, ready, ct);

        // A version records the draft that produced it: the draft is in sync while both ids match.
        Assert.Equal(ready.DraftId, published.DraftId);
        Assert.Equal(published, Assert.Single(await setup.Manager.VersionsAsync(setup.Id, ct)));

        // Later draft writes move the draft away from the live version without touching it.
        var staged = await setup.Manager.GetScenePlanAsync(setup.Id, ct);
        var next = await setup.Manager.SaveScenePlanAsync(setup.Id, staged with
        {
            Instances = staged.Instances.Select(n => n.AssetId == 211
                ? n with { InService = true, ParameterTemplateId = 1 } : n).ToArray()
        }, ct);
        Assert.NotEqual(next.DraftId, published.DraftId);
        Assert.Equal(published, Assert.Single(await setup.Manager.VersionsAsync(setup.Id, ct)));

        var live = await setup.Manager.VersionAsync(setup.Id, published.Version, ct);
        Assert.Equal(published, live.Version);
        Assert.Equal(4, live.Bindings.Plan!.Instances.Count(n => n.InService && n.SceneTypeKey == "gasifier"));
        Assert.Equal(5, next.Bindings.Plan!.Instances.Count(n => n.InService && n.SceneTypeKey == "gasifier"));
        var missing = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.VersionAsync(setup.Id, published.Version + 1, ct));
        Assert.Equal(404, missing.StatusCode);
    }

    [Fact]
    public async Task Coverage_previews_live_optional_parameters_without_saving_the_draft()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var input = await SiteAsync(setup, ct);
        BindAll(setup, input);
        setup.Bindings.Parameters["CARBON_CONVERSION"] = (13, "%");
        var saved = await setup.Manager.SaveScenePlanAsync(setup.Id, input, ct);

        // Baseline: only the five required measurement keys are active in the saved draft.
        var baseline = await setup.Manager.SceneTemplateCoverageAsync(setup.Id, "S0004", 111, ct);
        Assert.Equal(FurnacePoints.Keys.Order(), baseline.RequiredParameterKeys.Order());

        // Previewing CARBON_CONVERSION evaluates it without mutating the saved draft.
        var withOptional = await setup.Manager.SceneTemplateCoverageAsync(setup.Id, "S0004", 111, ct, ["CARBON_CONVERSION"]);
        Assert.Equal(FurnacePoints.Keys.Append("CARBON_CONVERSION").Order(), withOptional.RequiredParameterKeys.Order());
        var match = Assert.Single(withOptional.Templates, t => t.TemplateId == 1);
        Assert.Empty(match.MissingParameterKeys);
        Assert.Equal(5, match.BoundCount);
        Assert.Equal(["GASIFIER_TEMP"], Assert.Single(withOptional.Templates, t => t.TemplateId == 2).MissingParameterKeys);
        Assert.Equal(FurnacePoints.Keys.Order(), (await setup.Manager.SceneTemplateCoverageAsync(setup.Id, "S0004", 111, ct)).RequiredParameterKeys.Order());

        // Passing an empty override clears saved optional parameters in the preview only.
        var enabled = await setup.Manager.SaveScenePlanAsync(setup.Id, Edit(input, saved) with
        {
            Instances = Edit(input, saved).Instances.Select(n => n.AssetId == 111
                ? n with { OptionalParameters = ["CARBON_CONVERSION"] } : n).ToArray()
        }, ct);
        var cleared = await setup.Manager.SceneTemplateCoverageAsync(setup.Id, "S0004", 111, ct, []);
        Assert.Equal(FurnacePoints.Keys.Order(), cleared.RequiredParameterKeys.Order());
        Assert.Equal(["CARBON_CONVERSION"],
            (await setup.Manager.GetScenePlanAsync(setup.Id, ct)).Instances.Single(n => n.Reference == "S0004").OptionalParameters);
        Assert.Equal(enabled.DraftId, (await setup.Manager.GetScenePlanAsync(setup.Id, ct)).DraftId);

        // Required or undeclared keys are rejected.
        await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.SceneTemplateCoverageAsync(setup.Id, "S0004", 111, ct, ["GASIFIER_TEMP"]));
        await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.SceneTemplateCoverageAsync(setup.Id, "S0004", 111, ct, ["UNKNOWN_KEY"]));
    }
}
