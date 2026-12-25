using System.Reflection;
using EarlyWarning.Api.Controllers;
using EarlyWarning.Application;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Platform.Core.Authorization;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Unit")]
public sealed class SystemStatusControllerTests
{
    [Fact]
    public async Task Get_returns_host_and_database_status()
    {
        var probe = new StubDatabaseProbe(new EarlyWarningDatabaseStatus(true, 12, 4, 2));
        var controller = new SystemStatusController(probe, new StubHostEnvironment("Production"));

        var actionResult = await controller.Get(TestContext.Current.CancellationToken);

        var ok = Assert.IsType<OkObjectResult>(actionResult.Result);
        var snapshot = Assert.IsType<EarlyWarningSystemStatus>(ok.Value);
        Assert.Equal("Production", snapshot.Environment);
        Assert.True(snapshot.Database.Reachable);
        Assert.Equal(12, snapshot.Database.LatencyMilliseconds);
        Assert.Equal(4, snapshot.Database.ScreenCount);
        Assert.Equal(2, snapshot.Database.PublishedScreenCount);
        Assert.True(snapshot.UptimeSeconds >= 0);
    }

    [Fact]
    public void Get_requires_early_warning_system_engineering_permission()
    {
        var method = typeof(SystemStatusController).GetMethod(nameof(SystemStatusController.Get));
        Assert.NotNull(method);
        var attr = method!.GetCustomAttribute<RequirePermissionAttribute>();
        Assert.NotNull(attr);
        Assert.Equal(AuthorizationVocabulary.EarlyWarning.Application, attr!.Application);
        Assert.Equal(AuthorizationVocabulary.EarlyWarning.Resources.System, attr.Resource);
        Assert.Equal(AuthorizationVocabulary.EarlyWarning.Actions.Engineering, attr.Action);
    }

    private sealed class StubDatabaseProbe(EarlyWarningDatabaseStatus status) : IEarlyWarningDatabaseProbe
    {
        public Task<EarlyWarningDatabaseStatus> ReadAsync(CancellationToken ct) => Task.FromResult(status);
    }

    private sealed class StubHostEnvironment(string environmentName) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = environmentName;
        public string ApplicationName { get; set; } = "EarlyWarning.Api";
        public string ContentRootPath { get; set; } = ".";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
