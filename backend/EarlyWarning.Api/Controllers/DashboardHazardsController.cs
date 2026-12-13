using EarlyWarning.Application;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Platform.Core.Authorization;

namespace EarlyWarning.Api.Controllers;

[ApiController]
[Authorize(Policy = ScreenAccess.UserPolicy)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/v1/early-warning/dashboards/{dashboardId:int}/hazards")]
public sealed class DashboardHazardsController(DashboardHazardQueries queries) : ControllerBase
{
    [HttpGet(Name = "DashboardHazards_Get")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<DashboardHazardStatusResult> Get(int dashboardId, [FromQuery] string? assetNodeId, CancellationToken ct) =>
        queries.HazardsAsync(dashboardId, assetNodeId, ct);

    [HttpGet("{hazardId:guid}/events", Name = "DashboardHazards_GetEvents")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<HazardEventPage> GetEvents(int dashboardId, Guid hazardId, CancellationToken ct,
        [FromQuery] string? assetNodeId, [FromQuery] string? cursor, [FromQuery] int pageSize = 50) =>
        queries.EventsAsync(dashboardId, hazardId, assetNodeId, cursor, pageSize, ct);
}
