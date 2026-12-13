using System.Security.Claims;
using ClosedXML.Excel;
using EarlyWarning.Api;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using Platform.Core.Authorization;
using EarlyWarning.Application;
using EarlyWarning.Domain;
using EarlyWarning.Infrastructure.Import;
using EarlyWarning.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using OPC.Shared.Models;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Integration")]
public sealed partial class CockpitDataTests
{
    private const string TemplateJson = """
        {
          "schemaVersion": 1,
          "templateKey": "coal-to-olefins",
          "scenes": ["R1201", "T1301"],
          "cards": [
            { "id": "gasifier-temperature", "region": "unit-parameters", "kind": "number", "fractionDigits": 0,
              "source": { "sceneKey": "R1201", "parameterKey": "GASIFIER_TEMP" } },
            { "id": "gasifier-temperature-trend", "region": "equipment-details", "kind": "trend",
              "source": { "sceneKey": "R1201", "parameterKey": "GASIFIER_TEMP" } },
            { "id": "t1301-scrubber-level", "region": "unit-parameters", "kind": "number",
              "source": { "sceneKey": "T1301", "parameterKey": "SCRUBBER_LEVEL" } }
          ]
        }
        """;

    [Fact]
    public async Task DraftVersioningStillAuditsSceneAndHazardPublishes()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var saved = await setup.SaveAsync();
        var runtimeBeforeApply = await setup.Queries.RuntimeAsync(setup.Id, TestContext.Current.CancellationToken);
        Assert.Null(runtimeBeforeApply.Screen.ActiveVersion);
        Assert.Empty(runtimeBeforeApply.Points);

        var first = await setup.ApplyAsync(saved.DraftId);
        var emptyDraft = await setup.Manager.SaveAsync(setup.Id, saved.DraftId, ScreenBindings.Empty, TestContext.Current.CancellationToken);
        await Assert.ThrowsAsync<EarlyWarningException>(() => setup.SaveAsync());
        var emptyPublish = await Assert.ThrowsAsync<EarlyWarningException>(() => setup.ApplyAsync(emptyDraft.DraftId));
        Assert.Equal(422, emptyPublish.StatusCode);
        Assert.Equal(first, await setup.ApplyAsync(saved.DraftId));
        Assert.Equal(2, (await setup.Queries.RuntimeAsync(setup.Id, TestContext.Current.CancellationToken)).Scenes.Count);

        var restored = await setup.Manager.RestoreAsync(setup.Id, first.Version, emptyDraft.DraftId, TestContext.Current.CancellationToken);
        var second = await setup.ApplyAsync(restored.DraftId);
        Assert.Equal(42, second.AppliedBy);
        Assert.Equal([second.Version, first.Version],
            (await setup.Manager.VersionsAsync(setup.Id, TestContext.Current.CancellationToken)).Select(item => item.Version));
    }

    [Fact]
    public async Task PublishResolvesConfiguredSceneAndReportsUnconfiguredScene()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        var draft = await setup.Manager.SaveAsync(setup.Id, setup.Screen.Draft.DraftId,
            new([new("R1201", 2, 1)], []), ct);

        var version = await setup.ApplyAsync(draft.DraftId);

        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Equal(version.Version, runtime.Screen.ActiveVersion);
        var scene = Assert.Single(runtime.Scenes);
        Assert.Equal("R1201", scene.SceneKey);
        Assert.Equal(1, scene.ParameterTemplateId);
        var point = Assert.Single(runtime.Points);
        Assert.Equal("GASIFIER_TEMP", point.ParameterKey);
        Assert.Equal(101, point.TagId);
        Assert.Equal(new SourceIssue("T1301/SCRUBBER_LEVEL", "scene_unbound"), Assert.Single(runtime.Issues));
    }

    [Fact]
    public async Task WorkbookDeduplicatesSharedParameterIncludesUnboundAndPreviewWritesNothing()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        await setup.ApplyAsync((await setup.SaveAsync()).DraftId);

        var requirements = (await setup.Manager.PointRequirementsAsync(setup.Id, ct)).Rows;
        // Two cards share R1201/GASIFIER_TEMP → one requirement; T1301/SCRUBBER_LEVEL stays unbound.
        var bound = Assert.Single(requirements, item => item.ParameterKey == "GASIFIER_TEMP");
        Assert.Equal(["R1201"], bound.SceneKeys);
        Assert.Equal(101, bound.CurrentTagId);
        Assert.Equal("FurnaceTemp", bound.CurrentTagName);
        var unbound = Assert.Single(requirements, item => item.ParameterKey == "SCRUBBER_LEVEL");
        Assert.Null(unbound.CurrentTagId);

        var bytes = await setup.Manager.ExportImportAsync(setup.Id, ct);
        using var book = new XLWorkbook(new MemoryStream(bytes));
        var dataRows = book.Worksheet("单元参数").RowsUsed().Where(row => row.RowNumber() > 1).ToArray();
        Assert.Equal(2, dataRows.Length);
        Assert.Equal("", dataRows.Single(row => row.Cell(5).GetString() == "SCRUBBER_LEVEL").Cell(10).GetString());
        Assert.Equal("unit-parameters", bound.Section);
        Assert.Equal(["unit-parameters", "equipment-details"], bound.UsedSections);
        Assert.Equal("Gasifier parameters", bound.TemplateName);
        Assert.Equal("FurnaceTemp", dataRows.Single(row => row.Cell(5).GetString() == "GASIFIER_TEMP").Cell(9).GetString());
        var configuration = book.Worksheet("Configuration");
        Assert.Equal(setup.Id.ToString(), configuration.Cell(2, 2).GetString());

        // Filling the unbound row stages a batch; the runtime stays untouched.
        var filled = FillTag(bytes, "SCRUBBER_LEVEL", "LevelSensor");
        var preview = await setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(filled), ct);
        Assert.NotNull(preview.BatchId);
        Assert.DoesNotContain(preview.Rows, row => row.IssueCode is not null);
        Assert.Single(setup.Bindings.Previews);
        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Null(runtime.Points.FirstOrDefault(point => point.ParameterKey == "SCRUBBER_LEVEL")?.TagId);

        var receipt = await setup.Manager.ApplyImportAsync(setup.Id, preview.BatchId!.Value, ct);
        Assert.Equal("applied", receipt.Status);
        Assert.Equal(201, (await setup.Queries.RuntimeAsync(setup.Id, ct))
            .Points.Single(point => point.ParameterKey == "SCRUBBER_LEVEL").TagId);
    }

    [Fact]
    public async Task WorkbookRejectsStaleExportAndReplaysAppliedReceiptAfterPublish()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        await setup.ApplyAsync((await setup.SaveAsync()).DraftId);
        var old = await setup.Manager.ExportImportAsync(setup.Id, ct);
        var update = FillTag(old, "GASIFIER_TEMP", "FurnaceTempB");
        var preview = await setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(update), ct);
        var first = await setup.Manager.ApplyImportAsync(setup.Id, preview.BatchId!.Value, ct);

        var stale = FillTag(old, "SCRUBBER_LEVEL", "LevelSensor");
        var error = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(stale), ct));
        Assert.Equal(409, error.StatusCode);
        Assert.Single(setup.Bindings.Previews);

        var current = await setup.Store.FindAsync(setup.Id, ct);
        var draft = await setup.Manager.SaveAsync(setup.Id, current!.Draft.DraftId,
            new([new("R1201", 2, 1), new("T1301", 3, 1)], []), ct);
        await setup.ApplyAsync(draft.DraftId);
        var replay = await setup.Manager.ApplyImportAsync(setup.Id, preview.BatchId.Value, ct);
        var fetched = await setup.Manager.GetImportAsync(setup.Id, preview.BatchId.Value, ct);
        Assert.Equal(first.AppliedAt, replay.AppliedAt);
        Assert.Equal(first.Rows, replay.Rows);
        Assert.Equal(first.AppliedAt, fetched.AppliedAt);
        Assert.Equal(first.Rows, fetched.Rows);
        Assert.Equal(1, setup.Bindings.ApplyCalls);
    }

    [Fact]
    public async Task MixedTemplatesStageOneBatchAndIsolateUnavailableScene()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        await setup.ApplyAsync((await setup.SaveAsync(scrubberTemplateId: 2)).DraftId);
        var bytes = await setup.Manager.ExportImportAsync(setup.Id, ct);
        var updates = FillTag(FillTag(bytes, "GASIFIER_TEMP", "id:301"), "SCRUBBER_LEVEL", "LevelSensor");
        var preview = await setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(updates), ct);
        Assert.NotNull(preview.BatchId);
        var batch = Assert.Single(setup.Bindings.Previews);
        Assert.Null(batch.TemplateId);
        var gasifier = Assert.Single(batch.Rows, row => row.TemplateId == 1);
        Assert.Equal(101, gasifier.Expected.OldTagId);
        Assert.Equal(2, gasifier.Expected.BindingId);
        Assert.NotNull(gasifier.Expected.BindingUpdatedAt);
        Assert.Equal(301, gasifier.NewTagId);
        var scrubber = Assert.Single(batch.Rows, row => row.TemplateId == 2);
        Assert.Equal(new EquipmentBindingExpectation(null, null, null), scrubber.Expected);
        await setup.Manager.ApplyImportAsync(setup.Id, preview.BatchId.Value, ct);

        setup.Bindings.UnavailableTemplateId = 2;
        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct);
        var point = Assert.Single(runtime.Points);
        Assert.Equal(301, point.TagId);
        Assert.Contains(runtime.Issues, issue => issue.Key == "T1301/SCRUBBER_LEVEL" && issue.Code == "unavailable");
        var now = DateTimeOffset.UtcNow;
        var history = await setup.Queries.HistoryAsync(setup.Id, new(runtime.Screen.ActiveVersion!.Value, "R1201",
            "GASIFIER_TEMP", point.ReferenceRevision, now.AddHours(-1), now), ct);
        Assert.Equal(301, Assert.Single(history.Data.Series).TagId);
    }

    [Fact]
    public async Task SceneCoverageChecksDraftChoicesBeforePublishAndIsolatesUnavailableTemplates()
    {
        var ct = TestContext.Current.CancellationToken;
        var sameSceneCards = TemplateJson.Replace("\"sceneKey\": \"T1301\"", "\"sceneKey\": \"R1201\"", StringComparison.Ordinal);
        await using var setup = await TestCockpit.CreateAsync(sameSceneCards);
        setup.Sources.ParameterTemplates = [
            new(1, "Gasifier", true), new(2, "Scrubber", true),
            new(3, "Disabled", false), new(4, "Plant only", true, "plant")
        ];
        var coverage = await setup.Manager.SceneTemplateCoverageAsync(setup.Id, "R1201", 2, ct);
        Assert.Equal(["GASIFIER_TEMP", "SCRUBBER_LEVEL"], coverage.RequiredParameterKeys);
        Assert.Equal([1, 2], coverage.Templates.Select(match => match.TemplateId));
        var gasifier = coverage.Templates[0];
        Assert.Null(gasifier.Error);
        Assert.Empty(gasifier.MissingParameterKeys);
        Assert.Equal(1, gasifier.BoundCount);
        Assert.Equal(["GASIFIER_TEMP"], coverage.Templates[1].MissingParameterKeys);
        Assert.Equal(0, coverage.Templates[1].BoundCount);

        setup.Bindings.UnavailableTemplateId = 2;
        var otherAsset = await setup.Manager.SceneTemplateCoverageAsync(setup.Id, "R1201", 3, ct);
        Assert.Equal(0, otherAsset.Templates[0].BoundCount);
        Assert.Empty(otherAsset.Templates[0].MissingParameterKeys);
        Assert.Equal("not_found", otherAsset.Templates[1].Error);
        var unknownAsset = await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Manager.SceneTemplateCoverageAsync(setup.Id, "R1201", 100, ct));
        Assert.Equal(404, unknownAsset.StatusCode);
        var unknownScene = await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Manager.SceneTemplateCoverageAsync(setup.Id, "unlisted", 2, ct));
        Assert.Equal(404, unknownScene.StatusCode);
        Assert.Empty(setup.Bindings.Previews);
    }

    [Fact]
    public async Task Polling_only_points_are_rejected_before_publish_and_isolated_after_a_mode_change()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        var tags = setup.Sources.Tags;
        void Mode(int id, string mode)
        {
            var index = tags.FindIndex(t => t.Id == id);
            tags[index] = tags[index] with { CollectionMode = mode };
        }
        setup.Bindings.Set(3, "SCRUBBER_LEVEL", 201);
        Mode(101, "Polling");
        var draft = await setup.SaveAsync();
        var error = await Assert.ThrowsAsync<EarlyWarningException>(() => setup.ApplyAsync(draft.DraftId));
        Assert.Contains(error.Issues!, i => i.Key == "R1201/GASIFIER_TEMP" && i.Code == "subscription_required");

        Mode(101, "SubscriptionAndPolling");
        await setup.ApplyAsync(draft.DraftId);
        Assert.Equal(2, (await setup.Queries.RuntimeAsync(setup.Id, ct)).Points.Count);

        Mode(101, "Computed");
        Assert.Equal(2, (await setup.Queries.RuntimeAsync(setup.Id, ct)).Points.Count);
        Mode(101, "");
        var missingMode = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Contains(new SourceIssue("R1201/GASIFIER_TEMP", "subscription_required"), missingMode.Issues);

        Mode(101, "Polling");
        Mode(102, "Polling");
        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Equal(201, Assert.Single(runtime.Points).TagId);
        Assert.Contains(new SourceIssue("R1201/GASIFIER_TEMP", "subscription_required"), runtime.Issues);
        var requirements = await setup.Manager.PointRequirementsAsync(setup.Id, ct);
        var point = Assert.Single(requirements.Rows, r => r.ParameterKey == "GASIFIER_TEMP");
        Assert.Equal("subscription_required", point.Status);
        Assert.Empty(await setup.Manager.PointTagsAsync(setup.Id, point.ReferenceKey, "id:102", ct));
        var preview = await setup.Manager.PreviewPointAsync(setup.Id,
            new(point.ReferenceKey, 102, point.CurrentTagId, requirements.BindingRevision), ct);
        Assert.Equal("subscription_required", Assert.Single(preview.Rows).IssueCode);
        Assert.Empty(setup.Bindings.Previews);
    }

    [Fact]
    public async Task ScenePublishRejectsUnknownTemplateAndPointPreviewUsesEquipmentBatch()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        var draft = await setup.SaveAsync(scrubberTemplateId: 99);
        var error = await Assert.ThrowsAsync<EarlyWarningException>(() => setup.ApplyAsync(draft.DraftId));
        Assert.Contains(error.Issues!, issue => issue.Key == "T1301" && issue.Code == "template_unavailable");

        draft = await setup.Manager.SaveAsync(setup.Id, draft.DraftId,
            new([new("R1201", 2, 1)], []), ct);
        await setup.ApplyAsync(draft.DraftId);
        var requirements = await setup.Manager.PointRequirementsAsync(setup.Id, ct);
        var point = Assert.Single(requirements.Rows, row => row.ParameterKey == "GASIFIER_TEMP");
        var tags = await setup.Manager.PointTagsAsync(setup.Id, point.ReferenceKey, "id:301", ct);
        Assert.Equal(301, Assert.Single(tags).Id);
        var preview = await setup.Manager.PreviewPointAsync(setup.Id,
            new(point.ReferenceKey, 301, point.CurrentTagId, requirements.BindingRevision), ct);
        Assert.Equal(101, Assert.Single(preview.Rows).CurrentTagId);
        Assert.Equal(301, Assert.Single(preview.Rows).TargetTagId);
        await setup.Manager.ApplyImportAsync(setup.Id, preview.BatchId!.Value, ct);

        var stale = await Assert.ThrowsAsync<EarlyWarningException>(() => setup.Manager.PreviewPointAsync(setup.Id,
            new(point.ReferenceKey, 102, point.CurrentTagId, requirements.BindingRevision), ct));
        Assert.Equal(409, stale.StatusCode);
        Assert.Single(setup.Bindings.Previews);
    }

    [Fact]
    public async Task ApplySwitchesRealtimeAndHistoryTogetherAndDiscardsOldRevisions()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        await setup.ApplyAsync((await setup.SaveAsync()).DraftId);

        // Bind the first replacement tag, then verify runtime and history use it.
        await PreviewAndApplyAsync(setup, "GASIFIER_TEMP", "FurnaceTempB");
        var runtimeA = await setup.Queries.RuntimeAsync(setup.Id, ct);
        var pointA = Assert.Single(runtimeA.Points, point => point.ParameterKey == "GASIFIER_TEMP");
        Assert.Equal(102, pointA.TagId);
        Assert.Equal(7, pointA.ServerId);

        var now = DateTimeOffset.UtcNow;
        var queryA = new HistoryQuery(runtimeA.Screen.ActiveVersion!.Value, "R1201", "GASIFIER_TEMP",
            pointA.ReferenceRevision, now.AddHours(-1), now);
        await setup.Queries.HistoryAsync(setup.Id, queryA, ct);
        Assert.Equal([102], setup.Sources.LastHistory!.TagIds);

        // Rebind to another tag; the stale revision of the old point is rejected.
        await PreviewAndApplyAsync(setup, "GASIFIER_TEMP", "FurnaceTempC");
        var runtimeB = await setup.Queries.RuntimeAsync(setup.Id, ct);
        var pointB = Assert.Single(runtimeB.Points, point => point.ParameterKey == "GASIFIER_TEMP");
        Assert.Equal(103, pointB.TagId);
        Assert.NotEqual(pointA.ReferenceRevision, pointB.ReferenceRevision);
        Assert.NotEqual(runtimeA.BindingRevision, runtimeB.BindingRevision);

        await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.HistoryAsync(setup.Id, queryA, ct));
        var queryB = queryA with { ReferenceRevision = pointB.ReferenceRevision };
        var dataB = await setup.Queries.HistoryAsync(setup.Id, queryB, ct);
        Assert.Equal([103], setup.Sources.LastHistory!.TagIds);
        Assert.Equal(pointB.ReferenceRevision, dataB.ReferenceRevision);

        // A rebinding during the query invalidates the in-flight result.
        setup.Sources.ChangeTagDuringQuery = true;
        var changed = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.HistoryAsync(setup.Id, queryB, ct));
        Assert.Equal(409, changed.StatusCode);
    }

    [Fact]
    public async Task ApplyRejectsStaleScreenVersionAndForeignBatches()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        await setup.ApplyAsync((await setup.SaveAsync()).DraftId);

        var bytes = await ExportAsync(setup, ct);
        var preview = await setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(FillTag(bytes, "GASIFIER_TEMP", "FurnaceTempB")), ct);
        Assert.NotNull(preview.BatchId);

        // A scene publish after the preview invalidates the staged batch ids.
        var current = await setup.Store.FindAsync(setup.Id, ct);
        var draft = await setup.Manager.SaveAsync(setup.Id, current!.Draft.DraftId,
            new([new("R1201", 2, 1), new("T1301", 3, 1)], []), ct);
        await setup.Manager.ApplyAsync(setup.Id, draft.DraftId, ct);
        var conflict = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.ApplyImportAsync(setup.Id, preview.BatchId!.Value, ct));
        Assert.Equal(409, conflict.StatusCode);
        var staleWorkbook = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(bytes), ct));
        Assert.Equal(409, staleWorkbook.StatusCode);
        Assert.Single(setup.Bindings.Previews);

        // A batch that belongs to another screen is not visible here.
        var foreign = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Manager.GetImportAsync(setup.Id, Guid.NewGuid(), ct));
        Assert.Equal(404, foreign.StatusCode);
    }

    [Fact]
    public async Task WorkbookRejectsUnknownReferencesAndUnresolvableTagsWithoutStaging()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        await setup.ApplyAsync((await setup.SaveAsync()).DraftId);
        var bytes = await ExportAsync(setup, ct);

        var stale = FillTag(bytes, "SCRUBBER_LEVEL", "LevelSensor", reference: "a9-t9-p9");
        var stalePreview = await setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(stale), ct);
        Assert.Null(stalePreview.BatchId);
        Assert.Contains(stalePreview.Rows, row => row.IssueCode == "unknown_or_stale_reference");

        var unitMismatch = FillTag(bytes, "SCRUBBER_LEVEL", "WrongUnitSensor");
        var unitPreview = await setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(unitMismatch), ct);
        Assert.Null(unitPreview.BatchId);
        Assert.Contains(unitPreview.Rows, row => row.IssueCode == "engineering_unit_mismatch");

        var runtime = await setup.Queries.RuntimeAsync(setup.Id, ct);
        Assert.Null(runtime.Points.FirstOrDefault(point => point.ParameterKey == "SCRUBBER_LEVEL"));
        Assert.DoesNotContain(setup.Bindings.Previews, request => request.Rows.Count > 0);
    }

    [Fact]
    public async Task MigrationChecklistComparesLegacyTagBindingsWithoutWriting()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        await setup.ApplyAsync((await setup.SaveAsync()).DraftId);

        // A version stored by the retired model: points carry concrete tag ids
        // plus the scene template ids the checklist needs for Equipment resolution.
        const string legacyJson = """"
        {"scenes":[{"sceneKey":"R1201","assetId":2,"parameterTemplateId":1},{"sceneKey":"T1301","assetId":3,"parameterTemplateId":1}],
         "points":[
           {"pointKey":"GASIFIER_TEMP","sceneKey":"R1201","assetId":2,"tagId":101},
           {"pointKey":"SCRUBBER_LEVEL","sceneKey":"T1301","assetId":3,"tagId":999}],
         "hazards":[]}
        """";
        await setup.ApplyRawLegacyVersionAsync(setup.Id, legacyJson, ct);

        var checklist = await setup.Manager.MigrationChecklistAsync(setup.Id, ct);
        var gasifier = Assert.Single(checklist, row => row.ParameterKey == "GASIFIER_TEMP");
        // The Equipment catalog already carries the same binding: reuse it.
        Assert.Equal("reuse", gasifier.Outcome);
        Assert.Equal(101, gasifier.LegacyTagId);
        Assert.Equal(101, gasifier.CurrentTagId);
        // The legacy tag no longer matches anything staged in Equipment.
        var scrubber = Assert.Single(checklist, row => row.ParameterKey == "SCRUBBER_LEVEL");
        Assert.Equal("unbound", scrubber.Outcome);
        // The checklist is read-only: nothing staged, nothing applied.
        Assert.DoesNotContain(setup.Bindings.Previews, request => request.Rows.Count > 0);
    }

    [Fact]
    public async Task FloatSourceFailureLeavesTheOtherAssetUsableAndHistoryRequiresSceneHazard()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var version = await setup.ApplyAsync((await setup.SaveAsync()).DraftId);
        setup.Sources.UnavailableAssetId = 3;

        // Hazards flow from the published scene assets without their own bindings.
        var result = await setup.Queries.HazardsAsync(setup.Id, version.Version, null, TestContext.Current.CancellationToken);
        Assert.Equal("active", Assert.Single(result.Items).Status);
        Assert.Equal("T1301", Assert.Single(result.Issues).Key);

        var rejected = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.EventsAsync(setup.Id, Guid.NewGuid(), version.Version, null, 20, TestContext.Current.CancellationToken));
        Assert.Equal(404, rejected.StatusCode);
        Assert.Equal(0, setup.Sources.EventReads);
        var events = await setup.Queries.EventsAsync(setup.Id, setup.Sources.FirstHazard.Id, version.Version,
            "cursor+", 20, TestContext.Current.CancellationToken);
        Assert.Equal("Triggered", Assert.Single(events.Items).Phase);
        Assert.Equal("cursor+", setup.Sources.LastCursor);

        // A failed asset is an error, not an empty history.
        var unavailable = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.EventsAsync(setup.Id, setup.Sources.SecondHazard.Id, version.Version, null, 20, TestContext.Current.CancellationToken));
        Assert.Equal(503, unavailable.StatusCode);
    }

    [Fact]
    public async Task HazardReadsUseExactSceneAssetsAndNeverUnboundDescendants()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        var version = await setup.ApplyAsync((await setup.SaveAsync()).DraftId);
        // Asset 4 sits below scene asset 2 but no scene binds it.
        setup.Sources.ListedAssets.Clear();

        var result = await setup.Queries.HazardsAsync(setup.Id, version.Version, null, ct);
        Assert.Equal([2, 3], setup.Sources.ListedAssets.ToArray().OrderBy(assetId => assetId));
        Assert.DoesNotContain(result.Items, item => item.Id == setup.Sources.ChildHazard.Id);

        // Sitting below a scene asset is not enough to read a hazard's history.
        var descendant = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.EventsAsync(setup.Id, setup.Sources.ChildHazard.Id, version.Version, null, 20, ct));
        Assert.Equal(404, descendant.StatusCode);
        Assert.Equal(0, setup.Sources.EventReads);
        Assert.Empty(setup.Sources.EventAssets.ToArray());

        // A summary reported for another asset than the one requested is dropped.
        setup.Sources.ReportSecondOnAssetTwo = true;
        setup.Sources.ListedAssets.Clear();
        result = await setup.Queries.HazardsAsync(setup.Id, version.Version, "R1201", ct);
        Assert.Equal([2], setup.Sources.ListedAssets.ToArray());
        var only = Assert.Single(result.Items);
        Assert.Equal(setup.Sources.FirstHazard.Id, only.Id);
        Assert.Equal(2, only.AssetId);
    }

    [Fact]
    public async Task AnAssetBoundByTwoScenesIsReadOnceAndCountsEachHazardOnce()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        // Both template scenes bind asset 2.
        var draft = await setup.Manager.SaveAsync(setup.Id, setup.Screen.Draft.DraftId,
            new([new("R1201", 2, 1), new("T1301", 2, 1)], []), ct);
        var version = await setup.ApplyAsync(draft.DraftId);
        setup.Sources.ListedAssets.Clear();

        // The first scene in template order attributes the hazard in the overview.
        var overview = await setup.Queries.HazardsAsync(setup.Id, version.Version, null, ct);
        var hazard = Assert.Single(overview.Items);
        Assert.Equal("R1201", hazard.SceneKey);
        Assert.Equal([2], setup.Sources.ListedAssets.ToArray());

        // The selected scene wins when the cockpit filters by it.
        setup.Sources.ListedAssets.Clear();
        var selected = await setup.Queries.HazardsAsync(setup.Id, version.Version, "T1301", ct);
        Assert.Equal("T1301", Assert.Single(selected.Items).SceneKey);
        Assert.Equal([2], setup.Sources.ListedAssets.ToArray());
    }

    [Fact]
    public async Task HistoryFollowsTheExactAssetAndRechecksTheVersionAfterTheRead()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        var version = await setup.ApplyAsync((await setup.SaveAsync()).DraftId);

        // The history request names the asset the detail read attributed the hazard to.
        await setup.Queries.EventsAsync(setup.Id, setup.Sources.FirstHazard.Id, version.Version, null, 20, ct);
        Assert.Equal([2], setup.Sources.EventAssets.ToArray());

        // The hazard moves to an asset outside every scene before the history is read.
        setup.Sources.HazardDetails[setup.Sources.FirstHazard.Id] =
            setup.Sources.FirstHazard with { AssetId = 4 };
        var moved = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.EventsAsync(setup.Id, setup.Sources.FirstHazard.Id, version.Version, null, 20, ct));
        Assert.Equal(404, moved.StatusCode);
        Assert.Equal(1, setup.Sources.EventReads);
        setup.Sources.HazardDetails[setup.Sources.FirstHazard.Id] = setup.Sources.FirstHazard;

        // It moves away between the detail and the history read: the owner answers 404.
        setup.Sources.HistoryUnavailable = true;
        var inFlight = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.EventsAsync(setup.Id, setup.Sources.FirstHazard.Id, version.Version, null, 20, ct));
        Assert.Equal(404, inFlight.StatusCode);
        setup.Sources.HistoryUnavailable = false;

        // A version published while the upstream read ran makes the page stale.
        setup.Sources.OnEventRead = async token =>
        {
            var current = await setup.Store.FindAsync(setup.Id, token);
            await setup.Manager.ApplyAsync(setup.Id,
                (await setup.Manager.SaveAsync(setup.Id, current!.Draft.DraftId,
                    new([new("R1201", 2, 1), new("T1301", 3, 1)], []), token)).DraftId, token);
        };
        var stale = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.EventsAsync(setup.Id, setup.Sources.FirstHazard.Id, version.Version, null, 20, ct));
        Assert.Equal(409, stale.StatusCode);
    }

    [Theory]
    [InlineData(true, 403)]
    [InlineData(false, 409)]
    public async Task SnapshotRechecksReadAccessAndVersionAfterTheOwnerRead(bool withdraw, int status)
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        var version = await setup.ApplyAsync((await setup.SaveAsync()).DraftId);
        setup.Sources.OnListRead = async token =>
        {
            if (withdraw)
            {
                setup.Sources.RootUnavailable = true;
                return;
            }
            var current = await setup.Store.FindAsync(setup.Id, token);
            var draft = await setup.Manager.SaveAsync(setup.Id, current!.Draft.DraftId,
                new([new("R1201", 2, 1)], []), token);
            await setup.ApplyAsync(draft.DraftId);
        };

        var error = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.HazardsAsync(setup.Id, version.Version, "R1201", ct));
        Assert.Equal(status, error.StatusCode);
    }

    [Fact]
    public async Task SubscriptionCanCloseItsConnectionAfterSignalRDisposesTheHub()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var version = await setup.ApplyAsync((await setup.SaveAsync()).DraftId);
        var subscriptions = new HazardSubscriptions(1);
        var caller = new TestCaller();
        using (var hub = new HazardsHub(setup.Queries, caller, subscriptions) { Context = caller })
            await hub.SubscribeScreen(setup.Id, version.Version);

        await Assert.Single(subscriptions.Current).Subscriptions[caller.ConnectionId].CloseAsync();
        Assert.True(caller.Aborted);
    }

    private sealed class TestCaller : HubCallerContext, ICurrentAuthorizationContextAccessor
    {
        public override string ConnectionId => "one";
        public override string UserIdentifier => "42";
        public override ClaimsPrincipal User { get; } = new(new ClaimsIdentity(
            [new Claim(PlatformClaimTypes.Subject, "42"), new Claim("exp", "2000000000")]));
        public override IDictionary<object, object?> Items { get; } = new Dictionary<object, object?>();
        public override IFeatureCollection Features { get; } = new FeatureCollection();
        public override CancellationToken ConnectionAborted => CancellationToken.None;
        public bool Aborted { get; private set; }
        public override void Abort() => Aborted = true;
        public CurrentAuthorizationContext GetCurrent() => new() { UserId = 42, JwtToken = "subscriber" };
    }

    [Fact]
    public async Task StaleOrUnpublishedVersionsRejectHazardReads()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        var unpublished = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.HazardsAsync(setup.Id, null, null, ct));
        Assert.Equal(409, unpublished.StatusCode);

        var version = await setup.ApplyAsync((await setup.SaveAsync()).DraftId);
        var stale = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.HazardsAsync(setup.Id, version.Version + 1, null, ct));
        Assert.Equal(409, stale.StatusCode);
        Assert.Empty(setup.Sources.ListedAssets.ToArray());
        var unknownScene = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.HazardsAsync(setup.Id, version.Version, "unknown", ct));
        Assert.Equal(404, unknownScene.StatusCode);
    }

    [Fact]
    public async Task PublishKeepsStoredHazardReferencesWithoutValidatingOrUsingThem()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        // A reference to a hazard Float Assistant does not know: kept for record checking only.
        var draft = await setup.Manager.SaveAsync(setup.Id, setup.Screen.Draft.DraftId,
            new([new("R1201", 2, 1), new("T1301", 3, 1)], [new("R1201", 2, Guid.NewGuid())]), ct);
        setup.Sources.ListedAssets.Clear();

        var version = await setup.ApplyAsync(draft.DraftId);

        // Publishing no longer asks Float Assistant about hazard references.
        Assert.Empty(setup.Sources.ListedAssets.ToArray());
        var published = await setup.Store.FindVersionAsync(setup.Id, version.Version, ct);
        Assert.Single(published!.Bindings.Hazards);
        var result = await setup.Queries.HazardsAsync(setup.Id, version.Version, null, ct);
        Assert.Equal([2, 3], setup.Sources.ListedAssets.ToArray().OrderBy(assetId => assetId));
        Assert.Equal(2, result.Items.Count);
    }

    private static async Task PreviewAndApplyAsync(TestCockpit setup, string parameterKey, string tagName)
    {
        var ct = TestContext.Current.CancellationToken;
        var bytes = await ExportAsync(setup, ct);
        var preview = await setup.Manager.PreviewImportAsync(setup.Id, new MemoryStream(FillTag(bytes, parameterKey, tagName)), ct);
        Assert.NotNull(preview.BatchId);
        await setup.Manager.ApplyImportAsync(setup.Id, preview.BatchId!.Value, ct);
    }

    private static Task<byte[]> ExportAsync(TestCockpit setup, CancellationToken ct) =>
        setup.Manager.ExportImportAsync(setup.Id, ct);

    /// <summary>Writes a target Tag into the unit parameters sheet.</summary>
    private static byte[] FillTag(byte[] workbook, string parameterKey, string tag, string? reference = null)
    {
        using var input = new MemoryStream(workbook);
        using var book = new XLWorkbook(input);
        var row = book.Worksheet("单元参数").RowsUsed()
            .Single(item => item.Cell(5).GetString() == parameterKey);
        if (reference is not null)
            row.Cell(1).Value = reference;
        row.Cell(10).Value = tag;
        using var output = new MemoryStream();
        book.SaveAs(output);
        return output.ToArray();
    }

    private sealed class TestCockpit(EarlyWarningDbContext db) : IAsyncDisposable
    {
        public TestSources Sources { get; } = new();
        public TestBindings Bindings { get; private set; } = null!;
        public IScreenStore Store { get; private set; } = null!;
        public ScreenDetail Screen { get; private set; } = null!;
        public BindingManagement Manager { get; private set; } = null!;
        public BindingValidator Validator { get; private set; } = null!;
        public CockpitQueries Queries { get; private set; } = null!;
        public BindingWorkbook Workbook { get; } = new();
        public Guid Id => Screen.Screen.Id;

        public static async Task<TestCockpit> CreateAsync(string templateJson = TemplateJson, ScreenTemplateCatalog? catalog = null)
        {
            var ct = TestContext.Current.CancellationToken;
            var options = new DbContextOptionsBuilder<EarlyWarningDbContext>()
                .UseSqlServer($"Server=(localdb)\\MSSQLLocalDB;Database=EarlyWarning_Test_{Guid.NewGuid():N};Integrated Security=true;")
                .Options;
            var db = new EarlyWarningDbContext(options);
            var setup = new TestCockpit(db);
            try
            {
                await db.Database.MigrateAsync(ct);
                var template = catalog ?? ScreenTemplateCatalog.FromJson(templateJson);
                setup.Bindings = new TestBindings(setup.Sources);
                var access = new TestAccess();
                var store = new ScreenStore(db, TimeProvider.System, template);
                var screenService = new ScreenService(store, access, setup.Sources);
                setup.Store = store;
                setup.Validator = new BindingValidator(template);
                setup.Manager = new BindingManagement(screenService, template, store, access, setup.Validator,
                    setup.Sources, setup.Bindings, setup.Workbook);
                setup.Queries = new CockpitQueries(screenService, template, setup.Sources, setup.Bindings,
                    setup.Sources, setup.Sources);
                setup.Screen = await screenService.CreateAsync("Test cockpit", null, 1, ct);
                return setup;
            }
            catch
            {
                await setup.DisposeAsync();
                throw;
            }
        }

        public Task<BindingDraft> SaveAsync(int scrubberTemplateId = 1) =>
            Manager.SaveAsync(Id, Screen.Draft.DraftId,
                new([new("R1201", 2, 1), new("T1301", 3, scrubberTemplateId)], []),
                TestContext.Current.CancellationToken);

        public Task<BindingVersion> ApplyAsync(Guid draftId) => Manager.ApplyAsync(Id, draftId, TestContext.Current.CancellationToken);

        /// <summary>Inserts a legacy-shaped revision the way the retired model stored it.</summary>
        public async Task ApplyRawLegacyVersionAsync(Guid screenId, string bindingsJson, CancellationToken ct)
        {
            const int legacyVersion = 99;
            var draftId = Guid.NewGuid();
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO BindingRevisions (ScreenId, Version, DraftId, BindingsJson, AppliedBy, AppliedAt)
                VALUES ({screenId}, {legacyVersion}, {draftId}, {bindingsJson}, 7, SYSUTCDATETIME())
                """);
        }

        public async ValueTask DisposeAsync()
        {
            try
            {
                await db.Database.EnsureDeletedAsync(CancellationToken.None);
            }
            finally
            {
                await db.DisposeAsync();
            }
        }
    }

    private sealed class TestAccess : IScreenAccess
    {
        public int? UserId => 42;
        public Task<bool> CanAccessAsync(string scopeCode, Guid? screenId, bool edit, CancellationToken ct) =>
            Task.FromResult(scopeCode == "site");
        public Task<IReadOnlyList<string>> ReadableScopesAsync(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<string>>(["site"]);
    }

    /// <summary>Assets: 1 root, 2 gasifier (R1201), 3 scrubber tower (T1301).</summary>
    private sealed class TestSources : IEquipmentCatalog, IHazardSource, IOpcHistorySource
    {
        public List<EquipmentAsset> Assets { get; } =
        [
            new(1, null, "ROOT", "Root", null, true, null, "site"),
            new(2, 1, "R1201", "Gasifier", null, true, null, "site"),
            new(3, 1, "T1301", "Scrubber", null, true, null, "site"),
            new(4, 2, "SENSOR", "Gasifier sensor", null, true, null, "site"),
        ];

        public List<EquipmentTag> Tags { get; } =
        [
            new(101, 2, 7, "FurnaceTemp", "ua-1", "Double", "Read", "°C", true, "Subscription"),
            new(102, 2, 7, "FurnaceTempB", "ua-1b", "Double", "Read", "°C", true, "Subscription"),
            new(103, 2, 7, "FurnaceTempC", "ua-1c", "Double", "Read", "°C", true, "Subscription"),
            new(201, 3, 8, "LevelSensor", "ua-2", "Double", "Read", "%", true, "Subscription"),
            new(202, 3, 8, "WrongUnitSensor", "ua-2w", "Double", "Read", "°C", true, "Subscription"),
            new(301, 4, 7, "ChildFurnaceTemp", "ua-child", "Double", "Read", "°C", true, "Subscription"),
        ];

        public SourceHazard FirstHazard { get; } = new(Guid.NewGuid(), 2, "High temperature", null, null, true, true, null, null, null);
        public SourceHazard SecondHazard { get; } = new(Guid.NewGuid(), 3, "Low level", null, null, true, false, null, null, null);
        /// <summary>Sits on asset 4, below scene asset 2, where no scene binds it.</summary>
        public SourceHazard ChildHazard { get; } = new(Guid.NewGuid(), 4, "Sensor fault", null, null, true, true, null, null, null);
        /// <summary>What the detail read answers; tests move a hazard by replacing its entry.</summary>
        public Dictionary<Guid, SourceHazard> HazardDetails { get; }
        public int? UnavailableAssetId { get; set; }
        // Asset reads run in parallel, so each record guards its own writes.
        public RecordingList ListedAssets { get; } = new();
        public RecordingList EventAssets { get; } = new();
        public int EventReads { get; private set; }
        public string? LastCursor { get; private set; }
        /// <summary>Reports the asset-3 hazard as if it sat on asset 2.</summary>
        public bool ReportSecondOnAssetTwo { get; set; }
        /// <summary>Answers 404 like an owner whose hazard just moved away.</summary>
        public bool HistoryUnavailable { get; set; }
        public bool RootUnavailable { get; set; }
        public Func<CancellationToken, Task>? OnListRead { get; set; }
        public Func<CancellationToken, Task>? OnEventRead { get; set; }
        public UnifiedTelemetryQueryRequest? LastHistory { get; private set; }
        public bool ChangeTagDuringQuery { get; set; }

        public TestSources() => HazardDetails = new Dictionary<Guid, SourceHazard>(
            new[] { FirstHazard, SecondHazard, ChildHazard }.Select(hazard => new KeyValuePair<Guid, SourceHazard>(hazard.Id, hazard)));

        public Task<IReadOnlyList<EquipmentAsset>> GetAssetsAsync(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<EquipmentAsset>>(Assets);
        public Task<EquipmentAsset> GetAssetAsync(int assetId, CancellationToken ct) =>
            Task.FromResult(RootUnavailable && assetId == 1
                ? new EquipmentAsset(1, null, "ROOT", "Root", null, true, null, "other-site")
                : Assets.Single(item => item.Id == assetId));
        public IReadOnlyList<EquipmentParameterTemplate> ParameterTemplates { get; set; } =
            [new(1, "Gasifier parameters", true), new(2, "Scrubber parameters", true)];
        public Task<IReadOnlyList<EquipmentParameterTemplate>> GetParameterTemplatesAsync(CancellationToken ct) =>
            Task.FromResult(ParameterTemplates);
        private int tagReads;
        public Task<IReadOnlyList<EquipmentTag>> GetTagsAsync(int assetId, CancellationToken ct)
        {
            var tags = Tags.Where(tag => tag.AssetId == assetId).ToArray();
            if (ChangeTagDuringQuery && ++tagReads == 2 && assetId == 2)
            {
                // The second read inside one history query sees rebound addresses.
                tags = tags.Select(tag => tag with { Address = tag.Address + "-rebound" }).ToArray();
            }
            return Task.FromResult<IReadOnlyList<EquipmentTag>>(tags);
        }
        public async Task<IReadOnlyList<SourceHazard>> ListAsync(int assetId, CancellationToken ct)
        {
            ListedAssets.Add(assetId);
            if (OnListRead is not null) await OnListRead(ct);
            if (assetId == UnavailableAssetId)
                throw new EarlyWarningException("upstream_unavailable", 503, "Float Assistant failed.");
            // The owner lists exactly one asset; the flag simulates a summary that drifted.
            var items = HazardDetails.Values.Where(item => item.AssetId == assetId).ToList();
            if (ReportSecondOnAssetTwo && assetId == 2 && !items.Contains(SecondHazard)) items.Add(SecondHazard);
            return items;
        }
        public Task<SourceHazard> GetAsync(Guid hazardId, CancellationToken ct) =>
            HazardDetails.TryGetValue(hazardId, out var hazard)
                ? Task.FromResult(hazard)
                // The real Float Assistant client maps an upstream 404 onto this error.
                : throw new EarlyWarningException("not_found", 404, "The hazard is unavailable in Float Assistant.");

        public async Task<HazardEventPage> GetEventsAsync(Guid hazardId, int assetId, string? cursor, int pageSize, CancellationToken ct)
        {
            EventReads++;
            LastCursor = cursor;
            EventAssets.Add(assetId);
            if (assetId == UnavailableAssetId)
                throw new EarlyWarningException("upstream_unavailable", 503, "Float Assistant failed.");
            if (HistoryUnavailable)
                throw new EarlyWarningException("not_found", 404, "The hazard is unavailable in Float Assistant.");
            // The page is ready, but a test may move the screen version before it is returned.
            if (OnEventRead is { } duringRead) await duringRead(ct);
            return new HazardEventPage(
                [new(Guid.NewGuid(), 5, "High temperature", "Triggered", true, DateTimeOffset.UtcNow, null, null, null, null)], null);
        }

        public Task<UnifiedTelemetryQueryResponse> QueryAsync(UnifiedTelemetryQueryRequest request, CancellationToken ct)
        {
            LastHistory = request;
            return Task.FromResult(new UnifiedTelemetryQueryResponse
            {
                Series = request.TagIds.Select(id => new UnifiedTelemetrySeries { TagId = id }).ToArray()
            });
        }
    }

    private sealed class RecordingList
    {
        private readonly object gate = new();
        private readonly List<int> items = [];

        public void Add(int item)
        {
            lock (gate) items.Add(item);
        }

        public void Clear()
        {
            lock (gate) items.Clear();
        }

        public int[] ToArray()
        {
            lock (gate) return items.ToArray();
        }
    }

    /// <summary>
    /// In-memory stand-in for the Equipment batch surface. Template 1 carries
    /// GASIFIER_TEMP (item 11) and SCRUBBER_LEVEL (item 12); bindings are
    /// asset → item → tag. Preview stages only, apply mutates the bindings.
    /// </summary>
    private sealed class TestBindings(TestSources sources) : IEquipmentBindings
    {
        public Dictionary<string, (int ItemId, string Unit)> Parameters { get; } = new()
        {
            ["GASIFIER_TEMP"] = (11, "°C"),
            ["SCRUBBER_LEVEL"] = (12, "%")
        };
        public void Set(int assetId, string key, int tagId) => bindings[(assetId, Parameters[key].ItemId)] = tagId;
        public System.Collections.Concurrent.ConcurrentQueue<int[]> ResolvedAssets { get; } = new();
        public Dictionary<int, string> SourceRevisions { get; } = [];
        public List<EquipmentBatchPreviewRequest> Previews { get; } = [];
        public int? UnavailableTemplateId { get; set; }
        public int ApplyCalls { get; private set; }
        // The pilot starts with GASIFIER_TEMP on asset 2 already bound to tag 101.
        private readonly Dictionary<(int AssetId, int TemplateItemId), int> bindings = new() { [(2, 11)] = 101 };
        private readonly Dictionary<Guid, List<EquipmentBatchRowRequest>> staged = [];
        private readonly Dictionary<Guid, string> contexts = [];
        private readonly Dictionary<Guid, EquipmentBatch> committed = [];
        private readonly Dictionary<int, DateTime> versions = new() { [2] = DateTime.UnixEpoch };

        public Task<EquipmentBatchResolveResult> ResolveBatchAsync(int templateId, IReadOnlyList<int> assetIds,
            IReadOnlyList<string> keys, CancellationToken ct)
        {
            ResolvedAssets.Enqueue(assetIds.ToArray());
            if (templateId == UnavailableTemplateId)
                throw EarlyWarningException.Missing("Parameter template not found.");
            var assets = assetIds.Select(assetId =>
            {
                var parameters = keys.Select(key => templateId == 2 && key == "GASIFIER_TEMP"
                    ? MakeParameter(assetId, key) with { TemplateItemId = 0, Status = "template_item_missing", TagId = null }
                    : MakeParameter(assetId, key)).ToArray();
                return new EquipmentBatchAsset(assetId,
                    assetId switch { 2 => "R1201", 3 => "T1301", _ => "ROOT" }, null, parameters,
                    versions.TryGetValue(assetId, out var revision) ? assetId : null,
                    versions.ContainsKey(assetId) ? revision : null);
            }).ToArray();
            return Task.FromResult(new EquipmentBatchResolveResult(templateId,
                templateId == 1 ? "Gasifier parameters" : "Scrubber parameters", assets));
        }

        public Task<EquipmentBatchPreview> PreviewBatchAsync(EquipmentBatchPreviewRequest request, CancellationToken ct)
        {
            Previews.Add(request);
            var batchId = Guid.NewGuid();
            staged[batchId] = request.Rows.ToList();
            contexts[batchId] = request.SourceContext ?? "";
            return Task.FromResult(new EquipmentBatchPreview(batchId, request.TemplateId, "previewed",
                DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddMinutes(15), MapRows(request.Rows), []));
        }

        public Task<EquipmentBatch?> FindBatchAsync(Guid batchId, CancellationToken ct) =>
            Task.FromResult<EquipmentBatch?>(committed.GetValueOrDefault(batchId) ?? (staged.TryGetValue(batchId, out var rows)
                ? new EquipmentBatch(batchId, 1, "previewed",
                    DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddMinutes(15), contexts.GetValueOrDefault(batchId),
                    null, 42, null, null, MapRows(rows))
                : null));

        public Task<EquipmentBatch> ApplyBatchAsync(Guid batchId, CancellationToken ct)
        {
            var rows = staged[batchId];
            ApplyCalls++;
            if (committed.TryGetValue(batchId, out var existing))
                return Task.FromResult(existing);
            var rowsBeforeApply = MapRows(rows);
            foreach (var row in rows)
            {
                if (row.NewTagId is { } tagId)
                {
                    bindings[(row.AssetNodeId, row.TemplateItemId)] = tagId;
                    versions[row.AssetNodeId] = DateTime.UtcNow;
                }
            }
            var receipt = new EquipmentBatch(batchId, 1, "applied", DateTimeOffset.UtcNow,
                DateTimeOffset.UtcNow.AddMinutes(15), contexts.GetValueOrDefault(batchId), null, 42, 42,
                DateTimeOffset.UtcNow, rowsBeforeApply);
            committed.Add(batchId, receipt);
            return Task.FromResult(receipt);
        }

        public Task<EquipmentBatchPreview> RestoreBatchPreviewAsync(Guid batchId, string? sourceContext, CancellationToken ct) =>
            throw new NotSupportedException("Restore previews are covered by the Equipment-side tests.");

        private string KeyOf(int templateItemId) => Parameters.Single(p => p.Value.ItemId == templateItemId).Key;
        private EquipmentTag TestTagCatalog(int tagId) => sources.Tags.Single(tag => tag.Id == tagId);

        private string? TagName(int? tagId) => tagId is null ? null : TestTagCatalog(tagId.Value).Name;

        private EquipmentResolvedParameter MakeParameter(int assetId, string key)
        {
            var (itemId, unit) = Parameters[key];
            int? tagId = bindings.TryGetValue((assetId, itemId), out var bound) ? bound : null;
            var tag = tagId is null ? null : TestTagCatalog(tagId.Value);
            return new(itemId, key, key == "GASIFIER_TEMP" ? "气化炉温度" : "洗涤塔液位", null,
                unit, true,
                tag is null ? "unbound" : "bound",
                tag?.Id, tag?.Name, tag?.OpcServerId, tag?.DataType, tag?.EngineeringUnits, tag?.IsActive, tag?.AssetId, tag?.Address,
                SourceRevisions.GetValueOrDefault(assetId), tag?.CollectionMode);
        }

        private List<EquipmentBatchRow> MapRows(IEnumerable<EquipmentBatchRowRequest> rows) => rows
            .Select(row =>
            {
                int? oldTagId = bindings.TryGetValue((row.AssetNodeId, row.TemplateItemId), out var bound) ? bound : null;
                return new EquipmentBatchRow(row.AssetNodeId, "R1201", row.TemplateItemId, KeyOf(row.TemplateItemId),
                    oldTagId, TagName(oldTagId),
                    row.NewTagId, row.NewTagId is null ? null : TestTagCatalog(row.NewTagId.Value).Name, null, row.TemplateId);
            })
            .ToList();
    }
}
