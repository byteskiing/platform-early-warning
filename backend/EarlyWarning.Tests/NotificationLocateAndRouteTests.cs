using EarlyWarning.Api;
using EarlyWarning.Application;
using EarlyWarning.Domain;
using EarlyWarning.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using OPC.Shared.Models;
using Platform.Core.Authorization;
using Platform.Notification.Contracts;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Integration")]
public sealed class NotificationLocateAndRouteTests
{
    private const string TemplateJson = """
        {
          "schemaVersion": 1,
          "templateKey": "coal-to-olefins",
          "scenes": ["R1201", "T1301"],
          "cards": [
            { "id": "gasifier-temperature", "region": "unit-parameters", "kind": "number", "fractionDigits": 0,
              "source": { "sceneKey": "R1201", "parameterKey": "GASIFIER_TEMP" } }
          ]
        }
        """;

    [Fact]
    [Trait("Category", "Unit")]
    public void RouteRegistrationWorker_BuildsExpectedEarlyWarningRoute()
    {
        var request = NotificationRouteRegistrationWorker.BuildRequest();
        var route = Assert.Single(request.Routes);

        Assert.Equal("hazard-triggered-to-early-warning", route.RouteKey);
        Assert.Equal("float-assistant.hazard.triggered", route.TopicKey);
        Assert.Equal(NotificationAudienceMode.PermissionAndScope, route.AudienceMode);
        Assert.NotNull(route.RequiredPermission);
        Assert.Equal(ScreenAccess.Application, route.RequiredPermission.Application);
        Assert.Equal(ScreenAccess.Resource, route.RequiredPermission.Resource);
        Assert.Equal(AuthorizationActions.Read, route.RequiredPermission.Action);
        Assert.Equal("/early-warning/locate?assetId={assetId}&hazardId={hazardId}", route.ActionRouteTemplate);
        Assert.Equal(60, route.RateLimitWindowSeconds);
        Assert.Equal(20, route.RateLimitMaxCount);
    }

    [Fact]
    public async Task LocateByAssetAsync_ResolvesPublishedScene_AndRejectsMissingOrInvalid()
    {
        var ct = TestContext.Current.CancellationToken;
        var connection = $"Server=(localdb)\\MSSQLLocalDB;Database=EarlyWarning_Locate_{Guid.NewGuid():N};Integrated Security=true;";
        var options = new DbContextOptionsBuilder<EarlyWarningDbContext>().UseSqlServer(connection).Options;
        await using var db = new EarlyWarningDbContext(options);
        try
        {
            await db.Database.MigrateAsync(ct);
            var template = ScreenTemplateCatalog.FromJson(TemplateJson);
            var catalog = new StubCatalog();
            var access = new StubAccess();
            var store = new ScreenStore(db, TimeProvider.System, template);
            var screenService = new ScreenService(store, access, catalog);
            var queries = new CockpitQueries(screenService, template, catalog, new StubBindings(), catalog, catalog);

            // Draft-only screen does not match yet.
            var created = await screenService.CreateAsync("Demo cockpit", null, 1, ct);
            var missingBeforePublish = await Assert.ThrowsAsync<EarlyWarningException>(() => queries.LocateByAssetAsync(2, ct));
            Assert.Equal(404, missingBeforePublish.StatusCode);

            // Save & publish R1201 -> asset 2.
            var savedDraft = await store.SaveDraftAsync(created.Screen.Id, created.Draft.DraftId,
                new ScreenBindings([new("R1201", 2, 1)], []), ct);
            await store.ApplyAsync(created.Screen.Id, savedDraft.DraftId, 42, ct);

            var located = await queries.LocateByAssetAsync(2, ct);
            Assert.Equal(created.Screen.Id, located.ScreenId);
            Assert.Equal("Demo cockpit", located.ScreenName);
            Assert.Equal("R1201", located.SceneKey);
            Assert.Equal(2, located.AssetId);

            // Descendant asset under bound R1201 falls back to R1201 scene.
            var descendant = await queries.LocateByAssetAsync(4, ct);
            Assert.Equal(created.Screen.Id, descendant.ScreenId);
            Assert.Equal("R1201", descendant.SceneKey);
            Assert.Equal(4, descendant.AssetId);

            var missingAsset = await Assert.ThrowsAsync<EarlyWarningException>(() => queries.LocateByAssetAsync(999, ct));
            Assert.Equal(404, missingAsset.StatusCode);

            var invalidAsset = await Assert.ThrowsAsync<EarlyWarningException>(() => queries.LocateByAssetAsync(0, ct));
            Assert.Equal(400, invalidAsset.StatusCode);
        }
        finally
        {
            await db.Database.EnsureDeletedAsync(CancellationToken.None);
        }
    }

    private sealed class StubAccess : IScreenAccess
    {
        public int? UserId => 42;
        public Task<bool> CanAccessAsync(string scopeCode, Guid? screenId, bool edit, CancellationToken ct) =>
            Task.FromResult(scopeCode == "site");
        public Task<IReadOnlyList<string>> ReadableScopesAsync(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<string>>(["site"]);
    }

    private sealed class StubCatalog : IEquipmentCatalog, IHazardSource, IOpcHistorySource
    {
        private readonly IReadOnlyList<EquipmentAsset> assets =
        [
            new(1, null, "ROOT", "Root", null, true, null, "site"),
            new(2, 1, "R1201", "Gasifier", null, true, null, "site"),
            new(3, 1, "T1301", "Scrubber", null, true, null, "site"),
            new(4, 2, "SENSOR", "Gasifier sensor", null, true, null, "site"),
        ];

        public Task<IReadOnlyList<EquipmentAsset>> GetAssetsAsync(CancellationToken ct) => Task.FromResult(assets);
        public Task<EquipmentAsset> GetAssetAsync(int assetId, CancellationToken ct) => Task.FromResult(assets.Single(a => a.Id == assetId));
        public Task<IReadOnlyList<EquipmentTag>> GetTagsAsync(int assetId, CancellationToken ct) => Task.FromResult<IReadOnlyList<EquipmentTag>>([]);
        public Task<IReadOnlyList<EquipmentParameterTemplate>> GetParameterTemplatesAsync(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<EquipmentParameterTemplate>>([new(1, "Gasifier parameters", true)]);
        public Task<IReadOnlyList<SourceHazard>> ListAsync(int assetId, CancellationToken ct) => Task.FromResult<IReadOnlyList<SourceHazard>>([]);
        public Task<SourceHazard> GetAsync(Guid hazardId, CancellationToken ct) => throw new NotSupportedException();
        public Task<HazardEventPage> GetEventsAsync(Guid hazardId, int assetId, string? cursor, int pageSize, CancellationToken ct) => throw new NotSupportedException();
        public Task<UnifiedTelemetryQueryResponse> QueryAsync(UnifiedTelemetryQueryRequest request, CancellationToken ct) => throw new NotSupportedException();
    }

    private sealed class StubBindings : IEquipmentBindings
    {
        public Task<EquipmentBatchResolveResult> ResolveBatchAsync(int templateId, IReadOnlyList<int> assetIds, IReadOnlyList<string> keys, CancellationToken ct) =>
            throw new NotSupportedException();
        public Task<EquipmentBatchPreview> PreviewBatchAsync(EquipmentBatchPreviewRequest request, CancellationToken ct) =>
            throw new NotSupportedException();
        public Task<EquipmentBatch?> FindBatchAsync(Guid batchId, CancellationToken ct) => throw new NotSupportedException();
        public Task<EquipmentBatch> ApplyBatchAsync(Guid batchId, CancellationToken ct) => throw new NotSupportedException();
        public Task<EquipmentBatchPreview> RestoreBatchPreviewAsync(Guid batchId, string? sourceContext, CancellationToken ct) => throw new NotSupportedException();
    }
}
