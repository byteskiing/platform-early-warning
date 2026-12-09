using EarlyWarning.Application;
using EarlyWarning.Domain;
using EarlyWarning.Infrastructure.Import;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Platform.Core.Authorization;

namespace EarlyWarning.Api.Controllers;

[ApiController]
[Authorize(Policy = ScreenAccess.UserPolicy)]
[RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Write)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/v1/early-warning/screens/{id:guid}/bindings")]
public sealed class BindingsController(
    ScreenService screens, BindingManagement bindings, BindingWorkbook workbook,
    IEquipmentCatalog equipment, IHazardSource hazards) : ControllerBase
{
    private const string Xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    [HttpGet("draft")]
    public async Task<BindingDraft> Draft(Guid id, CancellationToken ct) =>
        (await screens.RequireAsync(id, edit: true, ct)).Draft;

    [HttpPut("draft")]
    public Task<BindingDraft> Save(Guid id, BindingDraft draft, CancellationToken ct) =>
        bindings.SaveAsync(id, draft.DraftId, draft.Bindings, ct);

    [HttpPost("apply")]
    public Task<BindingVersion> Apply(Guid id, DraftReference draft, CancellationToken ct) =>
        bindings.ApplyAsync(id, draft.DraftId, ct);

    [HttpGet("versions")]
    public Task<IReadOnlyList<BindingVersion>> Versions(Guid id, CancellationToken ct) =>
        bindings.VersionsAsync(id, ct);

    [HttpPost("versions/{version:int}/restore-draft")]
    public Task<BindingDraft> RestoreDraft(Guid id, int version, DraftReference draft, CancellationToken ct) =>
        bindings.RestoreAsync(id, version, draft.DraftId, ct);

    [HttpGet("options/assets")]
    public async Task<IReadOnlyList<AssetChoice>> Assets(Guid id, CancellationToken ct) =>
        (await AssetCatalogAsync(id, ct)).Choices;

    [HttpGet("options/assets/{assetId:int}/tags")]
    public async Task<IReadOnlyList<TagChoice>> Tags(Guid id, int assetId, CancellationToken ct)
    {
        await RequireCandidateAssetAsync(id, assetId, ct);
        return (await equipment.GetTagsAsync(assetId, ct)).Where(BindingValidator.CanRead)
            .Select(tag => new TagChoice(tag.Id, tag.Name, tag.DataType, tag.EngineeringUnits)).ToArray();
    }

    [HttpGet("options/assets/{assetId:int}/hazards")]
    public async Task<IReadOnlyList<HazardChoice>> HazardOptions(Guid id, int assetId, CancellationToken ct)
    {
        await RequireCandidateAssetAsync(id, assetId, ct);
        return (await hazards.ListAsync(assetId, ct)).Where(hazard => hazard.AssetId == assetId)
            .Select(hazard => new HazardChoice(hazard.Id, hazard.Name, hazard.Code, hazard.IsEnabled)).ToArray();
    }

    [HttpGet("import/template")]
    [Produces(Xlsx)]
    public async Task<FileContentResult> Template(Guid id, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        var bytes = await workbook.ExportAsync(screen, assets, ct);
        return File(bytes, Xlsx, "early-warning-bindings.xlsx");
    }

    [HttpPost("import/preview")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(BindingWorkbook.MaximumUploadBytes + 16384)]
    [RequestFormLimits(MultipartBodyLengthLimit = BindingWorkbook.MaximumUploadBytes + 16384)]
    public async Task<BindingImportPreview> Preview(Guid id, IFormFile file, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        if (!string.Equals(Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            throw EarlyWarningException.Invalid("Only .xlsx binding templates are accepted.");
        var assets = await screens.GetAssetCatalogAsync(screen.Screen, ct);
        await using var stream = file.OpenReadStream();
        return await workbook.PreviewAsync(stream, screen, assets, ct);
    }

    private async Task<AssetCatalog> AssetCatalogAsync(Guid id, CancellationToken ct)
    {
        var screen = await screens.RequireAsync(id, edit: true, ct);
        return await screens.GetAssetCatalogAsync(screen.Screen, ct);
    }

    private async Task RequireCandidateAssetAsync(Guid id, int assetId, CancellationToken ct)
    {
        if (!(await AssetCatalogAsync(id, ct)).Contains(assetId))
            throw EarlyWarningException.Missing("The asset is unavailable for this screen.");
    }
}

public sealed record DraftReference(Guid DraftId);
public sealed record TagChoice(int TagId, string Name, string DataType, string? Unit);
public sealed record HazardChoice(Guid HazardId, string Name, string? Code, bool IsEnabled);
