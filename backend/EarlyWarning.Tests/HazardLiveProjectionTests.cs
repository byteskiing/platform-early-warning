using System.Net;
using System.Security.Claims;
using System.Text;
using EarlyWarning.Api;
using EarlyWarning.Application;
using EarlyWarning.Infrastructure.Sources;
using MassTransit;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Platform.Core.Authorization;
using Platform.Shared.Events;
using Xunit;

namespace EarlyWarning.Tests;

/// <summary>
/// The HTTP contract with Float Assistant: every read names one exact asset
/// and stays on the owner's internal routes.
/// </summary>
[Trait("Category", "Unit")]
public sealed class FloatAssistantHazardClientTests
{
    private static readonly Guid HazardId = Guid.Parse("11111111-2222-3333-4444-555555555555");

    [Fact]
    public async Task Reads_name_one_exact_asset_on_the_owner_routes()
    {
        var handler = new RecordingHandler();
        var client = new FloatAssistantHazardClient(new HttpClient(handler) { BaseAddress = new Uri("https://float-assistant/") });
        var ct = TestContext.Current.CancellationToken;

        await client.ListAsync(7, ct);
        await client.GetAsync(HazardId, ct);
        await client.GetEventsAsync(HazardId, 7, "a+b/c", 25, ct);
        await client.GetEventsAsync(HazardId, 7, null, 50, ct);

        Assert.Equal([
            "internal/v1/float-assistant/hazards?assetId=7",
            $"internal/v1/float-assistant/hazards/{HazardId:D}",
            $"internal/v1/float-assistant/{HazardId:D}/event-history?assetId=7&pageSize=25&cursor=a%2Bb%2Fc",
            $"internal/v1/float-assistant/{HazardId:D}/event-history?assetId=7&pageSize=50",
        ], handler.Requests);
    }

    [Fact]
    public async Task An_owner_404_surfaces_as_not_found_so_a_moved_hazard_discloses_no_history()
    {
        var handler = new RecordingHandler { Respond = () => new HttpResponseMessage(HttpStatusCode.NotFound) };
        var client = new FloatAssistantHazardClient(new HttpClient(handler) { BaseAddress = new Uri("https://float-assistant/") });

        var error = await Assert.ThrowsAsync<EarlyWarningException>(() =>
            client.GetEventsAsync(HazardId, 8, null, 25, TestContext.Current.CancellationToken));

        Assert.Equal(404, error.StatusCode);
        Assert.Equal("not_found", error.Code);
    }

    [Fact]
    public async Task Deserializes_and_maps_hazard_analysis_associations()
    {
        var handler = new RecordingHandler
        {
            Respond = () => new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""
                    [{
                      "id":"11111111-2222-3333-4444-555555555555",
                      "assetId":7,
                      "name":"氧煤比偏高",
                      "code":"IW-003",
                      "description":"描述",
                      "isEnabled":true,
                      "isConditionActive":true,
                      "lastTriggeredAt":"2026-12-16T09:00:00Z",
                      "planId":null,
                      "planName":null,
                      "potentialRisk":"气化炉氧化气氛过强，炉温超限",
                      "matchedCause":"氧气流量控制阀卡涩偏开",
                      "consequences":[{"text":"严重时引发联锁停车","severity":"严重","likelihood":"低"}],
                      "actions":["核查氧气流量、煤浆流量及煤浆浓度数据"]
                    }]
                    """, Encoding.UTF8, "application/json"),
            },
        };
        var client = new FloatAssistantHazardClient(new HttpClient(handler) { BaseAddress = new Uri("https://float-assistant/") });
        var items = await client.ListAsync(7, TestContext.Current.CancellationToken);
        var source = Assert.Single(items);
        var status = HazardStatus.From("R1201", source);

        Assert.Equal("active", status.Status);
        Assert.Equal("气化炉氧化气氛过强，炉温超限", status.PotentialRisk);
        Assert.Equal("氧气流量控制阀卡涩偏开", status.MatchedCause);
        Assert.Equal([new HazardConsequence("严重时引发联锁停车", "严重", "低")], status.Consequences);
        Assert.Equal(["核查氧气流量、煤浆流量及煤浆浓度数据"], status.Actions);
    }

    private sealed class RecordingHandler : HttpMessageHandler
    {
        private const string Summary = """
            {"id":"11111111-2222-3333-4444-555555555555","assetId":7,"name":"High temperature","code":null,
             "description":null,"isEnabled":true,"isConditionActive":true,"lastTriggeredAt":null,
             "planId":null,"planName":null}
            """;
        public List<string> Requests { get; } = [];
        public Func<HttpResponseMessage>? Respond { get; set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var path = request.RequestUri!.PathAndQuery.TrimStart('/');
            Requests.Add(path);
            if (Respond is { } respond) return Task.FromResult(respond());
            var body = path.Contains("event-history", StringComparison.Ordinal) ? """{"items":[],"nextCursor":null}"""
                : path.Contains("hazards?", StringComparison.Ordinal) ? "[]" : Summary;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json"),
            });
        }
    }
}

/// <summary>
/// Live notifications: only screens that share an announced asset are told to
/// re-read, each subscriber is checked again under its own authorization, and a
/// subscriber that lost access, holds a stale version or an expired token is
/// removed and closed instead of notified.
/// </summary>
[Trait("Category", "Unit")]
public sealed class HazardNotificationTests
{
    private static readonly Guid ScreenA = Guid.Parse("aaaaaaaa-0000-0000-0000-000000000001");
    private static readonly Guid ScreenB = Guid.Parse("bbbbbbbb-0000-0000-0000-000000000002");

    [Fact]
    public async Task Dashboard_notifications_recheck_each_viewer_and_filter_removed_assets_before_delivery()
    {
        var fixture = new NotificationFixture();
        fixture.SubscribeDashboard("authorized", 1, 9, [2, 3]);
        fixture.SubscribeDashboard("moved", 2, 9, [2, 3]);
        fixture.SubscribeDashboard("revoked", 3, 9, [2]);
        fixture.SubscribeDashboard("offline", 4, 9, [2]);
        fixture.DashboardChecks[(2, 9)] = () => [3];
        fixture.DashboardChecks[(3, 9)] = () => throw EarlyWarningException.Denied();
        fixture.DashboardChecks[(4, 9)] = () => throw new HttpRequestException("Dashboard unavailable.");
        fixture.Subscriptions.Changed([2]);
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();
        Assert.Equal([("authorized", 9)], fixture.Sender.Dashboards);
        Assert.Equal(["token-1", "token-2", "token-3", "token-4"], fixture.SeenTokens.Order());
        Assert.Null(CurrentAuthorizationContextAccessor.Current);
        Assert.Contains("revoked", fixture.Closed);
        Assert.Equal(3, fixture.Subscriptions.Count);
        Assert.Equal([3], Assert.Single(fixture.Subscriptions.Current).Subscriptions["moved"].Assets);
        fixture.DashboardChecks[(4, 9)] = () => [2];
        fixture.Sender.Dashboards.Clear();
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();
        Assert.Equal(["authorized", "offline"], fixture.Sender.Dashboards.Select(n => n.ConnectionId).Order());
    }

    [Fact]
    public async Task Dashboard_publication_replaces_the_index_without_affecting_screens_or_other_dashboards()
    {
        var fixture = new NotificationFixture();
        fixture.SubscribeDashboard("dashboard", 1, 9, [2]);
        fixture.SubscribeDashboard("other", 1, 10, [5]);
        fixture.Subscribe("screen", 1, ScreenA, 1, [6]);
        fixture.DashboardChecks[(1, 9)] = () => [3];
        // Exercise the actual event contract and consumer without contacting a broker.
        var ct = TestContext.Current.CancellationToken;
        var services = new ServiceCollection().AddLogging();
        services.AddSingleton<IDashboardScopeChangeNotifier>(fixture.Subscriptions);
        services.AddMassTransit(registration =>
        {
            registration.AddConsumer<DashboardAssetScopeChangedConsumer>();
            registration.UsingInMemory((context, bus) => bus.ConfigureEndpoints(context));
        });
        await using var provider = services.BuildServiceProvider();
        var bus = provider.GetRequiredService<IBusControl>();
        await bus.StartAsync(ct);
        try
        {
            await bus.Publish(new DashboardAssetScopeChangedV1(9), ct);
            await fixture.Subscriptions.WaitAsync(TimeSpan.Zero, TimeProvider.System, ct).WaitAsync(TimeSpan.FromSeconds(5), ct);
        }
        finally
        {
            await bus.StopAsync(ct);
        }
        fixture.Subscriptions.DashboardChanged(9);
        await fixture.FlushAsync();
        Assert.Equal([("dashboard", 9)], fixture.Sender.Dashboards);
        Assert.Empty(fixture.Sender.Sent);
        fixture.Sender.Dashboards.Clear();
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();
        Assert.Empty(fixture.Sender.Dashboards);
        fixture.Subscriptions.Changed([3]);
        await fixture.FlushAsync();
        Assert.Equal([("dashboard", 9)], fixture.Sender.Dashboards);
    }

    [Fact]
    public async Task Dashboard_without_broker_repairs_an_empty_index_and_cleans_up_withdrawn_access()
    {
        var ct = TestContext.Current.CancellationToken;
        var fixture = new NotificationFixture();
        fixture.SubscribeDashboard("idle", 1, 9, []);
        fixture.DashboardChecks[(1, 9)] = () => [7];
        await fixture.Worker.ExpireAsync(ct);
        await fixture.FlushAsync();
        Assert.Equal([("idle", 9)], fixture.Sender.Dashboards);
        await fixture.Worker.ExpireAsync(ct);
        await fixture.FlushAsync();
        Assert.Single(fixture.Sender.Dashboards);
        fixture.DashboardChecks[(1, 9)] = () => throw EarlyWarningException.Missing("Unpublished");
        await fixture.Worker.ExpireAsync(ct);
        await fixture.FlushAsync();
        Assert.Empty(fixture.Subscriptions.Current);
        Assert.Contains("idle", fixture.Closed);
    }

    [Fact]
    public async Task Dashboard_delivery_failure_does_not_lose_the_new_index_or_later_hints()
    {
        var fixture = new NotificationFixture();
        fixture.SubscribeDashboard("reader", 1, 9, [2]);
        fixture.DashboardChecks[(1, 9)] = () => [4];
        fixture.Sender.FailFirst = true;
        fixture.Subscriptions.DashboardChanged(9);
        await fixture.FlushAsync();
        Assert.Empty(fixture.Sender.Dashboards);
        fixture.Subscriptions.Changed([4]);
        await fixture.FlushAsync();
        Assert.Equal([("reader", 9)], fixture.Sender.Dashboards);
        fixture.DashboardChecks[(1, 9)] = () =>
        {
            fixture.SubscribeDashboard("reader", 1, 10, [5]);
            return [4];
        };
        fixture.Subscriptions.Changed([4]);
        await fixture.FlushAsync();
        Assert.Single(fixture.Sender.Dashboards);
        Assert.Equal(10, Assert.Single(fixture.Subscriptions.Current).DashboardId);
    }

    [Fact]
    public async Task Revoking_Early_Warning_access_closes_idle_and_announced_subscriptions_and_blocks_delivery()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("announced", 1, ScreenA, 3, [2]);
        fixture.Subscribe("idle", 2, ScreenB, 1, [9]);
        fixture.HasModuleAccess = false;
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();
        Assert.Empty(fixture.Sender.Sent);
        Assert.Empty(fixture.SeenChecks);
        Assert.Contains("announced", fixture.Closed);
        await fixture.Worker.ExpireAsync(TestContext.Current.CancellationToken);
        Assert.Contains("idle", fixture.Closed);
        Assert.Equal(0, fixture.Subscriptions.Count);
    }

    [Fact]
    public async Task A_successful_screen_check_cannot_restore_a_revoked_module()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("pending", 1, ScreenA, 3, [2]);
        fixture.Checks[(1, ScreenA)] = _ =>
        {
            fixture.HasModuleAccess = false;
            return Task.FromResult<int?>(3);
        };
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();
        Assert.Empty(fixture.Sender.Sent);
        Assert.Contains("pending", fixture.Closed);
    }

    [Fact]
    public async Task Only_screens_sharing_an_announced_asset_are_told_to_read_their_version_again()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", userId: 1, ScreenA, version: 3, assets: [2, 3]);
        fixture.Subscribe("a2", userId: 2, ScreenA, version: 3, assets: [2, 3]);
        fixture.Subscribe("b1", userId: 1, ScreenB, version: 1, assets: [9]);

        fixture.Subscriptions.Changed([3]);
        await fixture.FlushAsync();

        Assert.Equal(Sorted([("a1", ScreenA, 3), ("a2", ScreenA, 3)]), Sorted(fixture.Sender.Sent));
        Assert.Empty(fixture.Closed);
        // A hazard on an asset nobody shows leaves every screen alone.
        fixture.Sender.Sent.Clear();
        fixture.Subscriptions.Changed([77]);
        await fixture.FlushAsync();
        Assert.Empty(fixture.Sender.Sent);
    }

    [Fact]
    public async Task Changes_match_each_subscribers_assets_even_when_the_screen_version_is_shared()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", 1, ScreenA, 3, [2]);
        fixture.Subscribe("a2", 2, ScreenA, 3, [3]);
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();
        Assert.Equal([("a1", ScreenA, 3)], fixture.Sender.Sent);

        fixture.Sender.Sent.Clear();
        fixture.Subscriptions.Changed([2]);
        fixture.Subscribe("a1", 1, ScreenA, 3, [4]);
        await fixture.FlushAsync();
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();
        Assert.Empty(fixture.Sender.Sent);
        fixture.Subscriptions.Changed([3]);
        fixture.Subscriptions.Changed([4]);
        await fixture.FlushAsync();
        Assert.Equal(Sorted([("a1", ScreenA, 3), ("a2", ScreenA, 3)]), Sorted(fixture.Sender.Sent));
    }

    [Fact]
    public async Task One_failed_send_does_not_skip_the_other_connections_on_the_screen()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", 1, ScreenA, 3, [2]);
        fixture.Subscribe("a2", 1, ScreenA, 3, [2]);
        fixture.Sender.FailFirst = true;
        fixture.Subscriptions.Changed([2]);

        await fixture.FlushAsync();

        Assert.Single(fixture.Sender.Sent);
        Assert.Single(fixture.SeenChecks);
    }

    [Fact]
    public async Task A_burst_of_changes_merges_into_one_notification_per_subscriber()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", userId: 1, ScreenA, version: 3, assets: [2]);
        fixture.Subscribe("a2", userId: 1, ScreenA, version: 3, assets: [2]);

        // Repeated, late and reordered announcements only move the refresh timing.
        foreach (var asset in new[] { 2, 2, 3, 2 })
            fixture.Subscriptions.Changed([asset]);
        await fixture.FlushAsync();

        Assert.Equal(2, fixture.Sender.Sent.Count);
        Assert.Equal(1, fixture.SeenChecks.Count(userId => userId == 1));
        Assert.Empty(fixture.Subscriptions.TakePending());
    }

    [Fact]
    public async Task A_change_announced_during_a_flush_is_delivered_by_a_following_one()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", userId: 1, ScreenA, version: 3, assets: [2]);
        fixture.Subscriptions.Changed([2]);
        // The re-check reads before a second change commits; that change is announced again.
        fixture.Checks[(1, ScreenA)] = _ =>
        {
            fixture.Subscriptions.Changed([2]);
            return Task.FromResult<int?>(3);
        };

        await fixture.FlushAsync();
        await fixture.FlushAsync();

        Assert.Equal(2, fixture.Sender.Sent.Count);
    }

    [Fact]
    public async Task Each_subscriber_is_checked_again_under_its_own_authorization()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", userId: 1, ScreenA, version: 3, assets: [2]);
        fixture.Subscribe("a2", userId: 2, ScreenA, version: 3, assets: [2]);
        fixture.Subscriptions.Changed([2]);

        await fixture.FlushAsync();

        // A user is checked once, with that user's own context, and the context is restored afterwards.
        Assert.Equal([1, 2], fixture.SeenChecks.OrderBy(userId => userId));
        Assert.All(fixture.SeenTokens, token => Assert.StartsWith("token-", token));
        Assert.Null(CurrentAuthorizationContextAccessor.Current);
    }

    [Fact]
    public async Task Withdrawn_access_removes_and_closes_only_that_subscription()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", userId: 1, ScreenA, version: 3, assets: [2]);
        fixture.Subscribe("a2", userId: 2, ScreenA, version: 3, assets: [2]);
        fixture.Checks[(2, ScreenA)] = _ => Task.FromResult<int?>(null);
        fixture.Subscriptions.Changed([2]);

        await fixture.FlushAsync();

        Assert.Equal([("a1", ScreenA, 3)], fixture.Sender.Sent);
        Assert.Equal(["a2"], fixture.Closed);
        Assert.Equal(1, fixture.Subscriptions.Count);
    }

    [Fact]
    public async Task A_replaced_screen_version_ends_the_subscription_instead_of_notifying_it()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", userId: 1, ScreenA, version: 3, assets: [2]);
        fixture.Checks[(1, ScreenA)] = _ => Task.FromResult<int?>(4);
        fixture.Subscriptions.Changed([2]);

        await fixture.FlushAsync();

        Assert.Empty(fixture.Sender.Sent);
        Assert.Equal(["a1"], fixture.Closed);
        Assert.Equal(0, fixture.Subscriptions.Count);
        Assert.Empty(fixture.Subscriptions.Current);
    }

    [Fact]
    public async Task An_unavailable_authorization_check_sends_nothing_and_keeps_the_subscription()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", userId: 1, ScreenA, version: 3, assets: [2]);
        fixture.Checks[(1, ScreenA)] = _ => throw new HttpRequestException("Authorization is unavailable.");
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();

        Assert.Empty(fixture.Sender.Sent);
        Assert.Empty(fixture.Closed);
        Assert.Equal(1, fixture.Subscriptions.Count);

        // The periodic read and the next announcement converge once the check works again.
        fixture.Checks[(1, ScreenA)] = _ => Task.FromResult<int?>(3);
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();
        Assert.Equal([("a1", ScreenA, 3)], fixture.Sender.Sent);
    }

    [Fact]
    public async Task An_expired_token_closes_the_connection_without_notifying_it()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("fresh", userId: 1, ScreenA, version: 3, assets: [2]);
        fixture.Subscribe("stale", userId: 2, ScreenA, version: 3, assets: [2],
            expiresAt: fixture.Clock.GetUtcNow().AddSeconds(-1));
        fixture.Subscriptions.Changed([2]);

        await fixture.FlushAsync();

        Assert.DoesNotContain(fixture.Sender.Sent, sent => sent.ConnectionId == "stale");
        Assert.Equal(["stale"], fixture.Closed);
        Assert.Equal([("fresh", ScreenA, 3)], fixture.Sender.Sent);

        // The sweep closes what expired while no change was announced.
        fixture.Clock.Advance(TimeSpan.FromHours(1));
        await fixture.Worker.ExpireAsync(TestContext.Current.CancellationToken);
        Assert.Equal(["stale", "fresh"], fixture.Closed);
        Assert.Equal(0, fixture.Subscriptions.Count);
    }

    [Fact]
    public async Task Resubscribing_a_connection_moves_it_to_the_new_screen_version()
    {
        var fixture = new NotificationFixture();
        fixture.Subscribe("a1", userId: 1, ScreenA, version: 3, assets: [2]);
        fixture.Subscribe("a2", userId: 2, ScreenA, version: 3, assets: [2]);

        // The same connection now shows another screen version.
        fixture.Subscribe("a1", userId: 1, ScreenB, version: 1, assets: [9]);
        fixture.Subscriptions.Changed([2]);
        await fixture.FlushAsync();

        Assert.Equal([("a2", ScreenA, 3)], fixture.Sender.Sent);
        fixture.Sender.Sent.Clear();
        fixture.Subscriptions.Changed([9]);
        await fixture.FlushAsync();
        Assert.Equal([("a1", ScreenB, 1)], fixture.Sender.Sent);
        Assert.Equal(2, fixture.Subscriptions.Count);
    }

    [Fact]
    public void Subscriptions_are_bounded_and_a_full_registry_refuses_new_connections()
    {
        var subscriptions = new HazardSubscriptions(1);
        var expiry = DateTimeOffset.UtcNow.AddHours(1);
        subscriptions.Add(NewSubscription("a1", userId: 1, ScreenA, 3, [2], expiry, () => Task.CompletedTask));
        // The same connection may resubscribe; another connection may not join.
        subscriptions.Add(NewSubscription("a1", userId: 1, ScreenB, 1, [9], expiry, () => Task.CompletedTask));
        Assert.Throws<InvalidOperationException>(() =>
            subscriptions.Add(NewSubscription("a2", userId: 2, ScreenA, 3, [2], expiry, () => Task.CompletedTask)));
        Assert.Equal(1, subscriptions.Count);
    }

    // Subscriptions of one screen version are enumerated concurrently, so the order of sends is not fixed.
    private static string[] Sorted(IEnumerable<(string ConnectionId, Guid ScreenId, int Version)> sent) =>
        sent.Select(item => $"{item.ConnectionId}:{item.ScreenId}:{item.Version}").OrderBy(item => item, StringComparer.Ordinal).ToArray();

    private static HazardSubscription NewSubscription(string connectionId, int userId, Guid screenId, int version,
        int[] assets, DateTimeOffset expiresAt, Func<Task> close, int? dashboardId = null) => new()
    {
        ConnectionId = connectionId,
        UserId = userId,
        ScreenId = screenId,
        Version = version,
        DashboardId = dashboardId,
        Assets = assets,
        Authorization = new CurrentAuthorizationContext { UserId = userId, JwtToken = $"token-{userId}" },
        ExpiresAt = expiresAt,
        CloseAsync = close,
    };

    private sealed class NotificationFixture
    {
        public bool HasModuleAccess { get; set; } = true;
        public HazardSubscriptions Subscriptions { get; } = new(1000);
        public RecordingSender Sender { get; } = new();
        public MutableClock Clock { get; } = new(DateTimeOffset.UtcNow);
        /// <summary>What the read gate answers per user and screen: the active version, or null when access is gone.</summary>
        public Dictionary<(int UserId, Guid ScreenId), Func<Guid, Task<int?>>> Checks { get; } = [];
        public Dictionary<(int UserId, int DashboardId), Func<IReadOnlyCollection<int>>> DashboardChecks { get; } = [];
        public List<int> SeenChecks { get; } = [];
        public List<string?> SeenTokens { get; } = [];
        public HashSet<string> Closed { get; } = [];

        public HazardNotificationWorker Worker { get; }

        public NotificationFixture() => Worker = new HazardNotificationWorker(Subscriptions, new StubCheck(this), Sender, Clock,
            NullLogger<HazardNotificationWorker>.Instance);

        public void Subscribe(string connectionId, int userId, Guid screenId, int version, int[] assets,
            DateTimeOffset? expiresAt = null)
        {
            Checks.TryAdd((userId, screenId), _ => Task.FromResult<int?>(version));
            Subscriptions.Add(NewSubscription(connectionId, userId, screenId, version, assets,
                expiresAt ?? Clock.GetUtcNow().AddHours(1),
                () => { lock (Closed) Closed.Add(connectionId); return Task.CompletedTask; }));
        }

        public Task FlushAsync() => Worker.FlushAsync(TestContext.Current.CancellationToken);

        public void SubscribeDashboard(string connectionId, int userId, int dashboardId, int[] assets)
        {
            DashboardChecks.TryAdd((userId, dashboardId), () => assets);
            Subscriptions.Add(NewSubscription(connectionId, userId, Guid.Empty, 0, assets,
                Clock.GetUtcNow().AddHours(1), () => { lock (Closed) Closed.Add(connectionId); return Task.CompletedTask; }, dashboardId));
        }

        private sealed class StubCheck(NotificationFixture fixture) : IHazardSubscriptionCheck
        {
            public bool HasModuleAccess => fixture.HasModuleAccess;

            public Task<IReadOnlyCollection<int>> ReadDashboardAssetsAsync(int dashboardId, CancellationToken ct)
            {
                var context = CurrentAuthorizationContextAccessor.Current!;
                lock (fixture.SeenChecks)
                {
                    fixture.SeenChecks.Add(context.UserId!.Value);
                    fixture.SeenTokens.Add(context.JwtToken);
                }
                return Task.FromResult(fixture.DashboardChecks[(context.UserId.Value, dashboardId)]());
            }

            public async Task<int?> ActiveReadableVersionAsync(Guid screenId, CancellationToken ct)
            {
                var context = CurrentAuthorizationContextAccessor.Current!;
                lock (fixture.SeenChecks)
                {
                    fixture.SeenChecks.Add(context.UserId!.Value);
                    fixture.SeenTokens.Add(context.JwtToken);
                }
                return await fixture.Checks[(context.UserId.Value, screenId)](screenId);
            }
        }
    }

    private sealed class RecordingSender : IHazardNotificationSender
    {
        public bool FailFirst { get; set; }
        public List<(string ConnectionId, int DashboardId)> Dashboards { get; } = [];

        public Task SendAsync(string connectionId, DashboardHazardsChanged notification, CancellationToken ct)
        {
            lock (Dashboards)
            {
                if (FailFirst)
                {
                    FailFirst = false;
                    throw new IOException("Connection dropped.");
                }
                Dashboards.Add((connectionId, notification.DashboardId));
            }
            return Task.CompletedTask;
        }

        public List<(string ConnectionId, Guid ScreenId, int Version)> Sent { get; } = [];

        public Task SendAsync(string connectionId, ScreenHazardsChanged notification, CancellationToken ct)
        {
            lock (Sent)
            {
                if (FailFirst)
                {
                    FailFirst = false;
                    throw new IOException("Connection dropped.");
                }
                Sent.Add((connectionId, notification.ScreenId, notification.Version));
            }
            return Task.CompletedTask;
        }
    }

    private sealed class MutableClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
        public void Advance(TimeSpan amount) => now += amount;
    }
}

/// <summary>
/// The notification worker's own loop, driven by a clock whose timers fire only
/// when the test advances it.
/// </summary>
[Trait("Category", "Unit")]
public sealed class HazardNotificationLoopTests
{
    private static readonly Guid Screen = Guid.Parse("aaaaaaaa-0000-0000-0000-000000000001");

    [Fact]
    public async Task One_stalled_sender_does_not_block_the_next_flush()
    {
        var clock = new ManualClock();
        var subscriptions = new HazardSubscriptions(2);
        var sender = new CountingSender { StallFirst = true };
        using var worker = new HazardNotificationWorker(subscriptions, new VersionCheck(3), sender, clock,
            NullLogger<HazardNotificationWorker>.Instance);
        subscriptions.Add(Subscription("a1", 1, clock.GetUtcNow().AddHours(1), []));
        subscriptions.Changed([2]);
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        var first = worker.FlushAsync(stop.Token);
        try
        {
            await sender.Started.Task.WaitAsync(TimeSpan.FromSeconds(5), stop.Token);
            await clock.AdvanceAsync(TimeSpan.FromSeconds(10));
            await first.WaitAsync(TimeSpan.FromSeconds(2), stop.Token);
            subscriptions.Changed([2]);
            await worker.FlushAsync(stop.Token);
            Assert.Single(sender.Sent);
        }
        finally
        {
            await stop.CancelAsync();
        }
    }

    [Fact]
    public async Task Flushes_after_the_merge_window_and_keeps_its_waiter_across_a_sweep()
    {
        var clock = new ManualClock();
        var subscriptions = new HazardSubscriptions(1000);
        var sender = new CountingSender();
        var closed = new List<string>();
        using var stopping = new CancellationTokenSource();
        using var worker = new HazardNotificationWorker(subscriptions, new VersionCheck(3), sender, clock,
            NullLogger<HazardNotificationWorker>.Instance);
        await worker.StartAsync(stopping.Token);
        subscriptions.Add(Subscription("a1", userId: 1, clock.GetUtcNow().AddHours(1), closed));

        subscriptions.Changed([2]);
        // The announced waiter registers its merge delay asynchronously: wait for that timer.
        await UntilAsync(() => clock.TimerCount == 2);
        // Nothing leaves before the merge window has passed.
        await clock.AdvanceAsync(HazardNotificationWorker.CoalesceWindow - TimeSpan.FromMilliseconds(1));
        await Task.Delay(50);
        Assert.Empty(sender.Sent);

        await clock.AdvanceAsync(TimeSpan.FromMilliseconds(2));
        await UntilAsync(() => sender.Sent.Count == 1);

        // The sweep tick fires while nothing is announced. A change announced right after it
        // must still be flushed: the loop keeps waiting on the same announced signal.
        await clock.AdvanceAsync(HazardNotificationWorker.SweepInterval);
        await Task.Delay(100);
        sender.Sent.Clear();
        subscriptions.Changed([2]);
        await UntilAsync(() => clock.TimerCount == 2);
        await clock.AdvanceAsync(HazardNotificationWorker.CoalesceWindow + TimeSpan.FromMilliseconds(1));
        await UntilAsync(() => sender.Sent.Count == 1);

        // A token that expires while nothing changes is closed by the sweep alone.
        subscriptions.Add(Subscription("stale", userId: 2, clock.GetUtcNow().AddMinutes(1), closed));
        await clock.AdvanceAsync(TimeSpan.FromMinutes(2));
        await UntilAsync(() => closed.Contains("stale"));

        Assert.Equal(["stale"], closed);
        Assert.Equal(1, subscriptions.Count);
        Assert.DoesNotContain(sender.Sent, sent => sent.ConnectionId == "stale");

        stopping.Cancel();
        await worker.StopAsync(CancellationToken.None);
    }

    [Fact]
    public void Token_expiry_comes_from_the_claim_or_straight_from_the_token_payload()
    {
        var expires = new DateTimeOffset(2026, 12, 12, 8, 0, 0, TimeSpan.Zero);
        var seconds = expires.ToUnixTimeSeconds();
        var token = Part("{\"alg\":\"RS256\",\"typ\":\"JWT\"}") + "." + Part("{\"exp\":" + seconds + "}") + ".signature";

        // A handler that keeps the raw claim.
        var claimPrincipal = new ClaimsPrincipal(new ClaimsIdentity([new Claim("exp", seconds.ToString())]));
        Assert.Equal(expires, HazardsHub.ReadTokenExpiry(claimPrincipal, accessToken: null));
        // One that mapped it away: the payload still answers.
        Assert.Equal(expires, HazardsHub.ReadTokenExpiry(new ClaimsPrincipal(), token));
        Assert.Null(HazardsHub.ReadTokenExpiry(new ClaimsPrincipal(), "not-a-jwt"));
        Assert.Null(HazardsHub.ReadTokenExpiry(new ClaimsPrincipal(), null));
    }

    private static string Part(string json) =>
        Convert.ToBase64String(Encoding.UTF8.GetBytes(json)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static HazardSubscription Subscription(string connectionId, int userId, DateTimeOffset expiresAt, List<string> closed) => new()
    {
        ConnectionId = connectionId,
        UserId = userId,
        ScreenId = Screen,
        Version = 3,
        Assets = [2],
        Authorization = new CurrentAuthorizationContext { UserId = userId },
        ExpiresAt = expiresAt,
        CloseAsync = () => { closed.Add(connectionId); return Task.CompletedTask; },
    };

    private static async Task UntilAsync(Func<bool> condition)
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (!condition())
        {
            Assert.True(DateTime.UtcNow < deadline, "The notification worker did not reach the expected state.");
            await Task.Delay(10);
        }
    }

    private sealed class VersionCheck(int version) : IHazardSubscriptionCheck
    {
        public bool HasModuleAccess => true;
        public Task<IReadOnlyCollection<int>> ReadDashboardAssetsAsync(int dashboardId, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<int?> ActiveReadableVersionAsync(Guid screenId, CancellationToken ct) => Task.FromResult<int?>(version);
    }

    private sealed class CountingSender : IHazardNotificationSender
    {
        public Task SendAsync(string connectionId, DashboardHazardsChanged notification, CancellationToken ct) =>
            throw new NotSupportedException();

        public bool StallFirst { get; init; }
        public TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public List<(string ConnectionId, Guid ScreenId, int Version)> Sent { get; } = [];

        public Task SendAsync(string connectionId, ScreenHazardsChanged notification, CancellationToken ct)
        {
            if (StallFirst && Started.TrySetResult()) return Task.Delay(Timeout.Infinite, ct);
            Sent.Add((connectionId, notification.ScreenId, notification.Version));
            return Task.CompletedTask;
        }
    }

    /// <summary>Time passes only when a test says so; due timers run on the pool like real ones.</summary>
    private sealed class ManualClock : TimeProvider
    {
        private readonly object gate = new();
        private readonly List<Entry> timers = [];
        private DateTimeOffset now = new(2026, 12, 12, 8, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow()
        {
            lock (gate) return now;
        }

        /// <summary>Timers alive right now: the sweep plus any announced merge delay.</summary>
        public int TimerCount
        {
            get
            {
                lock (gate) return timers.Count;
            }
        }

        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            var timer = new Entry(this, callback, state, period);
            lock (gate)
            {
                timers.Add(timer);
                timer.DueTicks = dueTime == Timeout.InfiniteTimeSpan ? long.MaxValue : now.Ticks + dueTime.Ticks;
            }
            return timer;
        }

        /// <summary>Advances the clock and fires every timer that fell due, periodic ones once per period.</summary>
        public async Task AdvanceAsync(TimeSpan amount)
        {
            for (var guard = 0; guard < 10_000; guard++)
            {
                TimeSpan step;
                Entry[] due;
                lock (gate)
                {
                    var next = timers.Where(timer => timer.DueTicks <= now.Ticks + amount.Ticks).Select(timer => timer.DueTicks)
                        .DefaultIfEmpty(long.MaxValue).Min();
                    if (next == long.MaxValue)
                    {
                        now += amount;
                        return;
                    }
                    step = TimeSpan.FromTicks(next - now.Ticks);
                    now = new DateTimeOffset(next, TimeSpan.Zero);
                    amount -= step;
                    due = timers.Where(timer => timer.DueTicks == next).ToArray();
                    foreach (var timer in due)
                    {
                        if (timer.Period == TimeSpan.Zero)
                        {
                            timers.Remove(timer);
                            timer.DueTicks = long.MaxValue;
                        }
                        else
                            timer.DueTicks += timer.Period.Ticks;
                    }
                }
                foreach (var timer in due)
                    ThreadPool.UnsafeQueueUserWorkItem(static state => ((Entry)state!).Fire(), timer, preferLocal: false);
                // Give queued callbacks a turn so the worker observes each tick in order.
                await Task.Delay(1);
            }
        }

        private void Change(Entry timer, TimeSpan dueTime, TimeSpan period)
        {
            lock (gate)
            {
                timer.Period = period == Timeout.InfiniteTimeSpan ? TimeSpan.Zero : period;
                timer.DueTicks = dueTime == Timeout.InfiniteTimeSpan ? long.MaxValue : now.Ticks + dueTime.Ticks;
            }
        }

        private void Remove(Entry timer)
        {
            lock (gate) timers.Remove(timer);
        }

        private sealed class Entry(ManualClock owner, TimerCallback callback, object? state, TimeSpan period) : ITimer
        {
            public long DueTicks;
            /// <summary>Zero marks a one-shot timer.</summary>
            public TimeSpan Period { get; set; } = period == Timeout.InfiniteTimeSpan ? TimeSpan.Zero : period;

            public void Fire() => callback(state);

            public bool Change(TimeSpan dueTime, TimeSpan period)
            {
                owner.Change(this, dueTime, period);
                return true;
            }

            public void Dispose() => owner.Remove(this);

            public ValueTask DisposeAsync()
            {
                owner.Remove(this);
                return ValueTask.CompletedTask;
            }
        }
    }
}
