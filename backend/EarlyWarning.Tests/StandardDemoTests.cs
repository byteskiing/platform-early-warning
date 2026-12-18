using System.Text.Json;
using ClosedXML.Excel;
using EarlyWarning.Application;
using Xunit;

namespace EarlyWarning.Tests;

public sealed partial class CockpitDataTests
{
    private sealed record DemoNode(string AnchorKey, string? Parent, string DisplayName, string? AssetCode);
    private sealed record DemoSignal(string AnchorKey, string ParameterKey, string TagName, string Address,
        int TagId, int ServerId, string Unit);
    private sealed record DemoSite(DemoNode[] Instances, DemoSignal[] Measurements, string[] DemonstrationOnly, string[] Pending);

    [Fact]
    public async Task Installed_demo_preserves_recorded_readings_and_requires_the_additional_furnace_points()
    {
        var ct = TestContext.Current.CancellationToken;
        var catalog = Installed();
        var file = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "0802-installation.json"), ct);
        var site = JsonSerializer.Deserialize<DemoSite>(file, JsonSerializerOptions.Web)!;
        var contract = catalog.RequireTypes();
        var types = contract.Types.ToDictionary(t => t.SceneTypeKey);
        var anchors = contract.Anchors.ToDictionary(a => a.AnchorKey);
        Assert.Equal(anchors.Keys.Order(), site.Instances.Select(n => n.AnchorKey).Order());
        // The recorded installation predates the panel extension. Keep its three actual mappings intact.
        var recorded = site.Measurements.Select(s => s.ParameterKey).Concat(site.DemonstrationOnly).Concat(site.Pending);
        string[] added = ["WITNESS_TOTAL", "PLANT_GSF_STATE", "PLANT_GSF_GAS_T", "PLANT_GSF_OXG_T",
            "PLANT_GSF_SLY_T", "PLANT_GSF_CCVTR", "RAW_COAL_CONSUMPTION", "GASIFIER_PRESSURE",
            "QUENCH_CHAMBER_LEVEL", "BURNER_COOLING_FLOW"];
        Assert.Equal(types.Values.SelectMany(t => t.Parameters).Select(p => p.ParameterKey).Order(),
            recorded.Concat(added).Order());

        await using var setup = await TestCockpit.CreateAsync(catalog: catalog);
        foreach (var p in types["gasifier"].Parameters.Where(p => p.ParameterKey != "GASIFIER_TEMP"))
            setup.Bindings.Parameters[p.ParameterKey] = (30 + setup.Bindings.Parameters.Count, p.Unit);
        // Start with an already existing fixed-position screen, then exercise its conversion.
        var fixedDraft = await setup.Store.SaveDraftAsync(setup.Id, setup.Screen.Draft.DraftId, new([], []), ct);
        var original = await setup.Manager.SaveAsync(setup.Id, fixedDraft.DraftId, new([new("R1201", 2, 1)], []), ct);
        await setup.ApplyAsync(original.DraftId);
        var planned = new List<int>();
        var input = new List<SceneInput>();
        foreach (var row in site.Instances)
        {
            var type = types[anchors[row.AnchorKey].SceneTypeKey];
            var signals = site.Measurements.Where(s => s.AnchorKey == row.AnchorKey).ToArray();
            var device = type.Kind == "equipment";
            int? assetId = row.AssetCode is null ? null : 1;
            if (device)
            {
                assetId = 200 + planned.Count;
                planned.Add(assetId.Value);
                setup.Sources.Assets.Add(new(assetId.Value, 1, row.AssetCode!, row.DisplayName, null, true, null, "site", "equipment"));
            }
            foreach (var signal in signals)
            {
                Assert.Equal(signal.Unit, type.Parameters.Single(p => p.ParameterKey == signal.ParameterKey).Unit);
                setup.Sources.Tags.Add(new(signal.TagId, 1, signal.ServerId, signal.TagName, signal.Address,
                    "Float", "Read", signal.Unit, true, "Subscription"));
                setup.Bindings.Parameters[signal.ParameterKey] = (signal.TagId, signal.Unit);
                setup.Bindings.Set(assetId!.Value, signal.ParameterKey, signal.TagId);
            }
            var optional = type.Parameters.Where(p => !p.Required && signals.Any(s => s.ParameterKey == p.ParameterKey));
            input.Add(new(row.AnchorKey, row.Parent, type.SceneTypeKey, assetId,
                device && type.Parameters.Count != 0 ? 1 : null, row.DisplayName, InService: !device || signals.Length > 0,
                OptionalParameters: optional.Select(p => p.ParameterKey).ToArray(),
                CollectionAssetId: signals.Length == 0 ? null : 1, AnchorKey: row.AnchorKey));
        }
        var draft = await setup.Manager.SaveScenePlanAsync(setup.Id, new(original.DraftId, contract.Revision, input, planned), ct);
        var incomplete = await setup.Manager.CheckAsync(setup.Id, draft.DraftId, ct);
        Assert.False(incomplete.CanPublish);
        Assert.Equal((7, 3), (incomplete.RequiredPoints, incomplete.BoundPoints));

        // Supply the four missing signals only in the test equipment catalog.
        var furnace = input.Single(n => n.AnchorKey == "gasifier").AssetId!.Value;
        foreach (var (key, point) in FurnacePoints.Where(p => p.Key != "GASIFIER_TEMP"))
        {
            setup.Sources.Tags.Add(new(point.Offset, 1, 5, key, $"test/{key}",
                "Float", "Read", point.Unit, true, "Subscription"));
            setup.Bindings.Set(furnace, key, point.Offset);
        }
        var check = await setup.Manager.CheckAsync(setup.Id, draft.DraftId, ct);
        Assert.Equal((22, 10, 7, 7), (check.InstanceCount, check.InServiceCount, check.RequiredPoints, check.BoundPoints));
        Assert.Equal(14, check.EquipmentCoverage!.AssignedCount);
        Assert.Equal(12, check.EquipmentCoverage.NotInServiceAssetIds.Count);
        var edit = await setup.Manager.GetScenePlanAsync(setup.Id, ct);
        Assert.Equal(site.Instances.Select(i => i.AnchorKey), edit.Instances.Select(i => i.AnchorKey));
        var saved = await setup.Manager.SaveScenePlanAsync(setup.Id, edit, ct);
        await PublishAsync(setup, saved, ct);
        var view = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Empty(view.Issues);
        Assert.Equal("S0019", view.ModelScenes!["R1201"]);
        Assert.Equal("S0020", view.ModelScenes["T1301"]);
        Assert.DoesNotContain("V1305", view.ModelScenes.Keys);
        Assert.DoesNotContain("R-03", view.ModelScenes.Keys);
        Assert.Equal([614, 728, 876, 2000, 3000, 4000, 5000], view.Points.Select(p => p.TagId!.Value).Order());
        Assert.Equal([728, 876, 2000, 3000, 4000, 5000], (await setup.Queries.RuntimeAsync(setup.Id, ct, "S0019"))
            .Points.Select(p => p.TagId!.Value).Order());
        Assert.Equal(614, Assert.Single((await setup.Queries.RuntimeAsync(setup.Id, ct, "S0020")).Points).TagId);
        var gas = await setup.Queries.RuntimeAsync(setup.Id, ct, "S0015");
        Assert.Equal((3, 7, 9), (gas.Instances!.Count, gas.Points.Count, gas.Cards.Count));
        var flash = await setup.Queries.RuntimeAsync(setup.Id, ct, "S0016");
        Assert.Single(flash.Instances!);
        Assert.Empty(flash.Points);
        Assert.Empty(flash.Cards);
        foreach (var inactive in saved.Bindings.Plan!.Instances.Where(n => !n.InService))
        {
            var error = await Assert.ThrowsAsync<EarlyWarningException>(() =>
                setup.Queries.RuntimeAsync(setup.Id, ct, inactive.SceneKey));
            Assert.Equal(404, error.StatusCode);
        }

        foreach (var draftId in new Guid?[] { null, saved.DraftId })
        {
            using var data = new MemoryStream(await setup.Manager.ExportImportAsync(setup.Id, ct, draftId: draftId));
            using var workbook = new XLWorkbook(data);
            var rows = workbook.Worksheets.Where(sheet => sheet.Name != "Configuration")
                .SelectMany(sheet => sheet.RowsUsed().Skip(1)).ToList();
            Assert.Equal(9, rows.Count);
            var writable = rows.Where(row => !row.Cell(10).Style.Protection.Locked).ToList();
            Assert.Equal(7, writable.Count);
            Assert.Equal(7, writable.DistinctBy(row => row.Cell(1).GetString()).Count());
            Assert.All(rows, row => Assert.StartsWith(
                row.Cell(5).GetString() == "SYNGAS_OUTPUT" ? "S0020 · " : "S0019 · ", row.Cell(2).GetString()));
        }
    }

    [Fact]
    public async Task Anchors_reject_wrong_types_and_duplicates_and_never_fail_over_to_another_asset()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = await TestCockpit.CreateAsync(catalog: Installed());
        var plan = await SiteAsync(setup, ct);
        async Task Reject(string reason, Func<SceneInput, SceneInput> change)
        {
            var error = await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Manager.SaveScenePlanAsync(setup.Id,
                plan with { Instances = plan.Instances.Select(change).ToArray() }, ct));
            Assert.Contains(error.Issues!, i => i.Code == reason);
        }
        await Reject("invalid_model_anchor", n => n.AssetId == 111 ? n with { AnchorKey = "slurry-tank" } : n);
        await Reject("duplicate_model_anchor", n => n.AssetId is 111 or 112 ? n with { AnchorKey = "gasifier" } : n);
        BindAll(setup, plan);
        var draft = await setup.Manager.SaveScenePlanAsync(setup.Id, plan, ct);
        await PublishAsync(setup, draft, ct);
        Assert.Equal("S0004", (await setup.Queries.RuntimeAsync(setup.Id, ct)).ModelScenes!["R1201"]);
        setup.Sources.Assets.RemoveAll(a => a.Id == 111);
        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.DoesNotContain("R1201", runtime.ModelScenes!.Keys);
        Assert.Equal(35, runtime.Points.Count);
        Assert.Equal("S0005", (await setup.Queries.RuntimeAsync(setup.Id, ct, "S0005")).ModelScenes!["R1201"]);
    }

    [Fact]
    public void Declarations_keep_asset_numbers_out_of_business_keys_and_ignore_checkout_line_endings()
    {
        string Content(string suffix) => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "templates", $"coal-to-olefins{suffix}.json"));
        var cards = Content("");
        var types = Content(".scenes");
        var layout = Content(".positions");
        Assert.DoesNotContain("R1201", cards, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("T1301", cards, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("TT701103_AI1", cards);
        Assert.DoesNotContain("R1201", types);
        var windows = ScreenTemplateCatalog.FromJson(cards.ReplaceLineEndings("\r\n"),
            types.ReplaceLineEndings("\r\n"), layout.ReplaceLineEndings("\r\n"));
        var unix = ScreenTemplateCatalog.FromJson(cards.ReplaceLineEndings("\n"),
            types.ReplaceLineEndings("\n"), layout.ReplaceLineEndings("\n"));
        Assert.Equal(windows.RequireTypes().Revision, unix.RequireTypes().Revision);
        Assert.Throws<EarlyWarningException>(() => ScreenTemplateCatalog.FromJson(
            cards.Replace("\"gasifier\"", "\"R1201\"", StringComparison.Ordinal), types, layout));
    }
}
