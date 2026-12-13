using System.Net;
using System.Net.Http.Json;
using EarlyWarning.Api;
using EarlyWarning.Application;
using EarlyWarning.Infrastructure.Sources;
using Microsoft.AspNetCore.SignalR;
using Platform.Core.Authorization;
using Xunit;

namespace EarlyWarning.Tests;

public sealed partial class CockpitDataTests
{
    private sealed class DashboardSource : IDashboardAssetSource
    {
        public bool Readable { get; set; } = true;
        public DashboardAssetScope Scope { get; set; } = new(9,
        [
            new("plant", null, null, null),
            new("unit", "plant", null, null),
            new("gasifier", "unit", 2, "R1201"),
            new("tower", "plant", 3, "T1301")
        ]);

        public Task<DashboardAssetScope> ReadAsync(int dashboardId, CancellationToken ct) =>
            Readable ? Task.FromResult(Scope) : throw EarlyWarningException.Denied();
    }

    private static DashboardHazardQueries DashboardQueries(DashboardSource dashboard, TestSources sources) =>
        new(dashboard, sources, new TestAccess(), sources);

    [Fact]
    public async Task DashboardTraversesManualChildrenAndNeverInheritsEquipmentDescendants()
    {
        var ct = TestContext.Current.CancellationToken;
        var sources = new TestSources { ReportSecondOnAssetTwo = true };
        var dashboard = new DashboardSource();
        var queries = DashboardQueries(dashboard, sources);
        var unit = await queries.HazardsAsync(9, "unit", ct);
        var item = Assert.Single(unit.Items);
        Assert.Equal("gasifier", item.AssetNodeId);
        Assert.Equal("R1201", item.ModelKey);
        Assert.Equal("active", item.Status);
        Assert.Equal(sources.FirstHazard.Id, item.Id);
        Assert.Equal([2], sources.ListedAssets.ToArray());
        sources.ListedAssets.Clear();
        dashboard.Scope = new(9, [..dashboard.Scope.Nodes, new("alias", null, 2, null)]);
        var overview = await queries.HazardsAsync(9, null, ct);
        Assert.Equal([2, 3], overview.Items.Select(h => h.AssetId));
        Assert.Equal([2, 3], sources.ListedAssets.ToArray().Order());
        Assert.Empty(overview.Issues);
        Assert.Equal([2, 3], await queries.SubscriptionAssetsAsync(9, ct));
    }

    [Fact]
    public async Task DashboardDistinguishesNoHazardsFromUnconfiguredDeniedAndPartialFailures()
    {
        var ct = TestContext.Current.CancellationToken;
        var sources = new TestSources();
        var dashboard = new DashboardSource();
        var queries = DashboardQueries(dashboard, sources);
        var unknown = await Assert.ThrowsAsync<EarlyWarningException>(() => queries.HazardsAsync(9, "invented", ct));
        Assert.Equal(404, unknown.StatusCode);
        sources.Assets[2] = sources.Assets[2] with { ScopeCode = "outside" };
        sources.UnavailableAssetId = 2;
        var partial = await queries.HazardsAsync(9, null, ct);
        Assert.Contains(new SourceIssue("tower", "unauthorized"), partial.Issues);
        Assert.Contains(new SourceIssue("gasifier", "upstream_unavailable"), partial.Issues);
        Assert.Empty(partial.Items);
        var denied = await Assert.ThrowsAsync<EarlyWarningException>(() => queries.HazardsAsync(9, "tower", ct));
        Assert.Equal(403, denied.StatusCode);
        Assert.Equal([2], sources.ListedAssets.ToArray());
        dashboard.Scope = new(9, [new("unbound", null, null, null)]);
        var unbound = await queries.HazardsAsync(9, "unbound", ct);
        Assert.Equal(new SourceIssue("unbound", "unconfigured"), Assert.Single(unbound.Issues));
        dashboard.Scope = new(9, [new("root", null, 1, null)]);
        var empty = await queries.HazardsAsync(9, null, ct);
        Assert.Empty(empty.Items);
        Assert.Empty(empty.Issues);
        sources.Assets.RemoveAt(0);
        Assert.Equal(403, (await Assert.ThrowsAsync<EarlyWarningException>(() =>
            queries.SubscriptionAssetsAsync(9, ct))).StatusCode);
    }

    [Fact]
    public async Task DashboardRejectsInvalidScopeAndChangesDuringSnapshot()
    {
        var ct = TestContext.Current.CancellationToken;
        var sources = new TestSources();
        var dashboard = new DashboardSource();
        var queries = DashboardQueries(dashboard, sources);
        foreach (var invalid in new DashboardAssetScope[]
        {
            new(8, [new("id", null, 2, null)]),
            new(9, [new("id", null, 2, null), new("id", null, 3, null)]),
            new(9, [new("id", "missing", 2, null)]),
            new(9, [new("a", "b", 2, null), new("b", "a", 3, null)])
        })
        {
            dashboard.Scope = invalid;
            var error = await Assert.ThrowsAsync<EarlyWarningException>(() => queries.HazardsAsync(9, null, ct));
            Assert.Equal(502, error.StatusCode);
        }
        Assert.Empty(sources.ListedAssets.ToArray());
        dashboard.Scope = new(9, [new("id", null, 2, null)]);
        sources.OnListRead = _ =>
        {
            dashboard.Scope = new(9, [new("id", null, 3, null)]);
            return Task.CompletedTask;
        };
        var changed = await Assert.ThrowsAsync<EarlyWarningException>(() => queries.HazardsAsync(9, "id", ct));
        Assert.Equal(409, changed.StatusCode);
        sources.OnListRead = _ => { dashboard.Readable = false; return Task.CompletedTask; };
        Assert.Equal(403, (await Assert.ThrowsAsync<EarlyWarningException>(() => queries.HazardsAsync(9, null, ct))).StatusCode);
    }

    [Fact]
    public async Task DashboardHistoryChecksSelectedAssetOnEveryPageAndAfterReading()
    {
        var ct = TestContext.Current.CancellationToken;
        var sources = new TestSources();
        var dashboard = new DashboardSource();
        var queries = DashboardQueries(dashboard, sources);
        var hazard = sources.FirstHazard;
        var page = await queries.EventsAsync(9, hazard.Id, "unit", "previous", 20, ct);
        Assert.Single(page.Items);
        Assert.Equal("previous", sources.LastCursor);
        Assert.Equal([2], sources.EventAssets.ToArray());
        sources.HazardDetails[hazard.Id] = hazard with { AssetId = 3 };
        var moved = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            queries.EventsAsync(9, hazard.Id, "unit", "previous", 20, ct));
        Assert.Equal(404, moved.StatusCode);
        Assert.Equal(1, sources.EventReads);
        sources.OnEventRead = _ => { dashboard.Readable = false; return Task.CompletedTask; };
        var revoked = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            queries.EventsAsync(9, hazard.Id, "tower", null, 50, ct));
        Assert.Equal(403, revoked.StatusCode);
        var invalid = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            queries.EventsAsync(9, hazard.Id, null, "cursor", 201, ct));
        Assert.Equal(400, invalid.StatusCode);
    }

    [Fact]
    public async Task DashboardHubSubscriptionSurvivesHubDisposalAndIsReplacedOnReconnect()
    {
        await using var setup = await TestCockpit.CreateAsync();
        var dashboard = new DashboardSource();
        var queries = DashboardQueries(dashboard, new TestSources());
        var subscriptions = new HazardSubscriptions(1);
        var caller = new TestCaller();
        using (var hub = new HazardsHub(setup.Queries, caller, subscriptions) { Context = caller })
        {
            await hub.SubscribeDashboard(9, queries);
            Assert.Equal([2, 3], Assert.Single(subscriptions.Current).Subscriptions[caller.ConnectionId].Assets);
            await hub.OnDisconnectedAsync(null);
        }
        Assert.Empty(subscriptions.Current);
        dashboard.Scope = new(9, [new("only", null, 3, null)]);
        using (var next = new HazardsHub(setup.Queries, caller, subscriptions) { Context = caller })
            await next.SubscribeDashboard(9, queries);
        var subscription = Assert.Single(subscriptions.Current).Subscriptions[caller.ConnectionId];
        Assert.Equal(9, subscription.DashboardId);
        Assert.Equal([3], subscription.Assets);
        await subscription.CloseAsync();
        Assert.True(caller.Aborted);
        subscriptions.Remove(caller.ConnectionId);
        dashboard.Readable = false;
        using var rejected = new HazardsHub(setup.Queries, caller, subscriptions) { Context = caller };
        await Assert.ThrowsAsync<HubException>(() => rejected.SubscribeDashboard(9, queries));
        Assert.Empty(subscriptions.Current);
    }
}

[Trait("Category", "Unit")]
public sealed class DashboardAssetClientTests
{
    [Fact]
    public async Task ReadsUseTheSubscriberTokenAndDashboardInternalPath()
    {
        using var forwarding = new JwtForwardingHandler(new Accessor()) { InnerHandler = new Receiver() };
        using var http = new HttpClient(forwarding) { BaseAddress = new Uri("https://dashboard/") };
        var client = new DashboardAssetClient(http);
        var scope = await client.ReadAsync(9, TestContext.Current.CancellationToken);
        Assert.Equal("R1201", Assert.Single(scope.Nodes).ModelKey);
    }

    private sealed class Accessor : ICurrentAuthorizationContextAccessor
    {
        public CurrentAuthorizationContext GetCurrent() => new() { JwtToken = "subscriber", UserId = 42 };
    }

    private sealed class Receiver : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Assert.Equal("Bearer subscriber", request.Headers.Authorization?.ToString());
            Assert.Equal("/internal/v1/dashboards/9/asset-scope", request.RequestUri!.PathAndQuery);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new DashboardAssetScope(9, [new("gasifier", null, 2, "R1201")]))
            });
        }
    }
}
