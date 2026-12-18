using EarlyWarning.Application;
using EarlyWarning.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Platform.Core.Authorization;

namespace EarlyWarning.Api.Controllers;

[ApiController]
[Authorize(Policy = ScreenAccess.UserPolicy)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/v1/early-warning/screens")]
public sealed class ScreensController(ScreenService screens, CockpitQueries queries) : ControllerBase
{
    [HttpGet]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<IReadOnlyList<ScreenSummary>> List(CancellationToken ct) => screens.ListAsync(ct);

    [HttpGet("locate")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<LocatedScreenAsset> Locate([FromQuery] int assetId, CancellationToken ct) =>
        queries.LocateByAssetAsync(assetId, ct);

    [HttpGet("options/root-assets")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Write)]
    public Task<IReadOnlyList<AssetChoice>> RootAssets(CancellationToken ct) => screens.RootAssetOptionsAsync(ct);

    [HttpPost]
    [ProducesResponseType(typeof(ScreenDetail), StatusCodes.Status201Created)]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Write)]
    public async Task<ActionResult<ScreenDetail>> Create(CreateScreenRequest request, CancellationToken ct)
    {
        var screen = await screens.CreateAsync(request.Name, request.Description, request.RootAssetId, ct);
        return CreatedAtAction(nameof(Runtime), new { id = screen.Screen.Id }, screen);
    }

    [HttpGet("{id:guid}/runtime-config")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<RuntimeConfiguration> Runtime(Guid id, CancellationToken ct) => queries.RuntimeAsync(id, ct);

    [HttpGet("{id:guid}/runtime-config/instances/{sceneKey}")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<RuntimeConfiguration> InstanceRuntime(Guid id, string sceneKey, CancellationToken ct) =>
        queries.RuntimeAsync(id, ct, sceneKey);

    [HttpGet("{id:guid}/hazards")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<HazardStatusResult> Hazards(Guid id, [FromQuery] int? version, [FromQuery] string? sceneKey, CancellationToken ct) =>
        queries.HazardsAsync(id, version, sceneKey, ct);

    [HttpGet("{id:guid}/hazards/{hazardId:guid}/events")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<HazardEventsResult> HazardEvents(Guid id, Guid hazardId, CancellationToken ct,
        [FromQuery] int? version, [FromQuery] string? cursor, [FromQuery] int pageSize = 50) =>
        queries.EventsAsync(id, hazardId, version, cursor, pageSize, ct);

    [HttpPost("{id:guid}/opc/history")]
    [RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Read)]
    public Task<HistoryResult> OpcHistory(Guid id, HistoryQuery query, CancellationToken ct) => queries.HistoryAsync(id, query, ct);
}

public sealed record CreateScreenRequest(string Name, int RootAssetId, string? Description);
