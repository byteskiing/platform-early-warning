using ClosedXML.Excel;
using EarlyWarning.Application;
using EarlyWarning.Domain;
using EarlyWarning.Infrastructure.Import;
using EarlyWarning.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using OPC.Shared.Models;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Integration")]
public sealed class CockpitDataTests
{
    [Fact]
    public async Task ApplyAndRestoreCreateAuditedVersionsAndKeepAnUnappliedDraftOutOfRuntime()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var saved = await setup.SaveAsync();
        var runtimeBeforeApply = await setup.Queries.RuntimeAsync(setup.Id, TestContext.Current.CancellationToken);
        Assert.Null(runtimeBeforeApply.Screen.ActiveVersion);
        Assert.Empty(runtimeBeforeApply.Points);

        var first = await setup.ApplyAsync(saved.DraftId);
        var secondDraft = await setup.Manager.SaveAsync(setup.Id, saved.DraftId, ScreenBindings.Empty, TestContext.Current.CancellationToken);
        await Assert.ThrowsAsync<EarlyWarningException>(() => setup.SaveAsync());
        Assert.Equal(first, await setup.ApplyAsync(saved.DraftId));
        Assert.Single((await setup.Queries.RuntimeAsync(setup.Id, TestContext.Current.CancellationToken)).Points);

        var second = await setup.ApplyAsync(secondDraft.DraftId);
        Assert.Empty((await setup.Queries.RuntimeAsync(setup.Id, TestContext.Current.CancellationToken)).Points);
        var restored = await setup.Manager.RestoreAsync(setup.Id, first.Version, secondDraft.DraftId, TestContext.Current.CancellationToken);
        var third = await setup.ApplyAsync(restored.DraftId);
        Assert.Equal(42, third.AppliedBy);
        Assert.Equal(new[] { third.Version, second.Version, first.Version },
            (await setup.Manager.VersionsAsync(setup.Id, TestContext.Current.CancellationToken)).Select(item => item.Version));
        Assert.Equal(101, Assert.Single((await setup.Queries.RuntimeAsync(setup.Id, TestContext.Current.CancellationToken)).Points).TagId);
    }

    [Fact]
    public async Task FloatSourceFailureLeavesTheOtherAssetUsableAndHistoryRequiresBoundHazard()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var saved = await setup.SaveAsync();
        var version = await setup.ApplyAsync(saved.DraftId);
        setup.Sources.UnavailableAssetId = 3;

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
    }

    [Fact]
    public async Task HistoryResolvesCurrentPointAndDiscardsResultsWhenEquipmentBindingChanges()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var draft = await setup.SaveAsync();
        var version = await setup.ApplyAsync(draft.DraftId);
        var now = DateTimeOffset.UtcNow;
        var query = new HistoryQuery(version.Version, "GASIFIER_TEMP", now.AddHours(-1), now);
        var data = await setup.Queries.HistoryAsync(setup.Id, query, TestContext.Current.CancellationToken);
        Assert.Equal(101, Assert.Single(data.Data.Series).TagId);
        Assert.Equal(new[] { 101 }, setup.Sources.LastHistory!.TagIds);

        setup.Sources.ChangeTagDuringQuery = true;
        var changed = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            setup.Queries.HistoryAsync(setup.Id, query, TestContext.Current.CancellationToken));
        Assert.Equal(409, changed.StatusCode);
    }

    [Fact]
    public async Task WorkbookPreviewResolvesExactEquipmentReferencesAndDoesNotSaveOrApply()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var ct = TestContext.Current.CancellationToken;
        var workbook = new BindingWorkbook(setup.Sources, setup.Validator);
        var catalog = new AssetCatalog(1, await setup.Sources.GetAssetsAsync(ct));
        var template = await workbook.ExportAsync(setup.Screen, catalog, ct);
        using var input = new MemoryStream(template);
        using var book = new XLWorkbook(input);
        ChangeRow("Scenes", "R1201", 3, "ROOT/R1201");
        ChangeRow("Points", "GASIFIER_TEMP", 3, "R1201", "ROOT/R1201", "FurnaceTemp", "1250", "1420");
        using var upload = new MemoryStream();
        book.SaveAs(upload);
        upload.Position = 0;

        var preview = await workbook.PreviewAsync(upload, setup.Screen, catalog, ct);
        Assert.Empty(preview.Issues);
        var point = Assert.Single(preview.Proposed.Points);
        Assert.Equal(101, point.TagId);
        Assert.Equal(1250d, point.LowLimit);
        Assert.Empty((await setup.Store.FindAsync(setup.Id, ct))!.Draft.Bindings.Points);
        Assert.Null((await setup.Queries.RuntimeAsync(setup.Id, ct)).Screen.ActiveVersion);

        void ChangeRow(string sheetName, string key, int firstColumn, params string[] fields)
        {
            var row = book.Worksheet(sheetName).RowsUsed().Single(item => item.Cell(2).GetString() == key);
            row.Cell(1).Value = "upsert";
            for (var index = 0; index < fields.Length; index++)
                row.Cell(firstColumn + index).Value = fields[index];
        }
    }

    private sealed class TestCockpit(EarlyWarningDbContext db) : IAsyncDisposable
    {
        public TestSources Sources { get; } = new();
        public IScreenStore Store { get; } = new ScreenStore(db, TimeProvider.System);
        public ScreenDetail Screen { get; private set; } = null!;
        public BindingManagement Manager { get; private set; } = null!;
        public BindingValidator Validator { get; private set; } = null!;
        public CockpitQueries Queries { get; private set; } = null!;
        public Guid Id => Screen.Screen.Id;

        public static async Task<TestCockpit> CreateAsync()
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
                var access = new TestAccess();
                var screenService = new ScreenService(setup.Store, access, setup.Sources);
                setup.Screen = await screenService.CreateAsync("Test cockpit", null, 1, ct);
                setup.Validator = new BindingValidator(setup.Sources, setup.Sources);
                setup.Manager = new BindingManagement(screenService, setup.Store, access, setup.Validator);
                setup.Queries = new CockpitQueries(screenService, setup.Sources, setup.Sources, setup.Sources);
                return setup;
            }
            catch
            {
                await setup.DisposeAsync();
                throw;
            }
        }

        public Task<BindingDraft> SaveAsync() =>
            Manager.SaveAsync(Id, Screen.Draft.DraftId,
                new([new("R1201", 2), new("T1301", 3)], [new("GASIFIER_TEMP", "R1201", 2, 101)],
                    [new("R1201", 2, Sources.FirstHazard.Id), new("T1301", 3, Sources.SecondHazard.Id)]),
                TestContext.Current.CancellationToken);

        public Task<BindingVersion> ApplyAsync(Guid draftId) => Manager.ApplyAsync(Id, draftId, TestContext.Current.CancellationToken);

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

    private sealed class TestSources : IEquipmentCatalog, IHazardSource, IOpcHistorySource
    {
        private static readonly EquipmentAsset[] Assets =
        [
            new(1, null, "ROOT", "Root", null, true, null, "site"),
            new(2, 1, "R1201", "Gasifier", null, true, null, "site"),
            new(3, 1, "T1301", "Scrubber", null, true, null, "site")
        ];
        private EquipmentTag tag = new(101, 2, 7, "FurnaceTemp", "ua-1", "Double", "Read", "°C", true, "Subscription");
        public SourceHazard FirstHazard { get; } = new(Guid.NewGuid(), 2, "High temperature", null, null, true, true, null, null, null);
        public SourceHazard SecondHazard { get; } = new(Guid.NewGuid(), 3, "Low level", null, null, true, false, null, null, null);
        public int? UnavailableAssetId { get; set; }
        public int EventReads { get; private set; }
        public string? LastCursor { get; private set; }
        public UnifiedTelemetryQueryRequest? LastHistory { get; private set; }
        public bool ChangeTagDuringQuery { get; set; }

        public Task<IReadOnlyList<EquipmentAsset>> GetAssetsAsync(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<EquipmentAsset>>(Assets);
        public Task<EquipmentAsset> GetAssetAsync(int assetId, CancellationToken ct) =>
            Task.FromResult(Assets.Single(item => item.Id == assetId));
        public Task<IReadOnlyList<EquipmentTag>> GetTagsAsync(int assetId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<EquipmentTag>>(assetId == tag.AssetId ? [tag] : []);
        public Task<IReadOnlyList<SourceHazard>> ListAsync(int assetId, CancellationToken ct) =>
            assetId == UnavailableAssetId
                ? Task.FromException<IReadOnlyList<SourceHazard>>(new EarlyWarningException("upstream_unavailable", 503, "Float Assistant failed."))
                : Task.FromResult<IReadOnlyList<SourceHazard>>(new[] { FirstHazard, SecondHazard }.Where(item => item.AssetId == assetId).ToArray());
        public Task<SourceHazard> GetAsync(Guid hazardId, CancellationToken ct) =>
            Task.FromResult(new[] { FirstHazard, SecondHazard }.Single(item => item.Id == hazardId));

        public Task<HazardEventPage> GetEventsAsync(Guid hazardId, string? cursor, int pageSize, CancellationToken ct)
        {
            EventReads++;
            LastCursor = cursor;
            return Task.FromResult(new HazardEventPage(
                [new(Guid.NewGuid(), 5, "High temperature", "Triggered", true, DateTimeOffset.UtcNow, null, null, null, null)], null));
        }

        public Task<UnifiedTelemetryQueryResponse> QueryAsync(UnifiedTelemetryQueryRequest request, CancellationToken ct)
        {
            LastHistory = request;
            if (ChangeTagDuringQuery)
                tag = tag with { Address = "ua-2" };
            return Task.FromResult(new UnifiedTelemetryQueryResponse
            {
                Series = request.TagIds.Select(id => new UnifiedTelemetrySeries { TagId = id }).ToArray()
            });
        }
    }
}
