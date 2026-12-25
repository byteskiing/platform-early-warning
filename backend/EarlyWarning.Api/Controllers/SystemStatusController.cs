using System.Diagnostics;
using System.Runtime.InteropServices;
using EarlyWarning.Application;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Platform.Core.Authorization;

namespace EarlyWarning.Api.Controllers;

[ApiController]
[Authorize(Policy = ScreenAccess.UserPolicy)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/v1/early-warning/system-status")]
public sealed class SystemStatusController(
    IEarlyWarningDatabaseProbe databaseProbe,
    IHostEnvironment environment) : ControllerBase
{
    [HttpGet(Name = "EarlyWarningSystemStatusGet")]
    [RequirePermission(
        AuthorizationVocabulary.EarlyWarning.Application,
        AuthorizationVocabulary.EarlyWarning.Resources.System,
        AuthorizationVocabulary.EarlyWarning.Actions.Engineering)]
    [ProducesResponseType(typeof(EarlyWarningSystemStatus), StatusCodes.Status200OK)]
    public async Task<ActionResult<EarlyWarningSystemStatus>> Get(CancellationToken ct)
    {
        using var process = Process.GetCurrentProcess();
        var startedAt = new DateTimeOffset(process.StartTime.ToUniversalTime());
        var database = await databaseProbe.ReadAsync(ct);
        var now = DateTimeOffset.UtcNow;
        return Ok(new EarlyWarningSystemStatus(
            now,
            Environment.MachineName,
            environment.EnvironmentName,
            RuntimeInformation.FrameworkDescription,
            startedAt,
            Math.Max(0, (now - startedAt).TotalSeconds),
            process.WorkingSet64,
            GC.GetTotalMemory(false),
            process.Threads.Count,
            database));
    }
}
