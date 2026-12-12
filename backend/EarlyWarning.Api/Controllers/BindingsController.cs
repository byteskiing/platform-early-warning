using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using EarlyWarning.Application;
using EarlyWarning.Domain;
using EarlyWarning.Infrastructure.Import;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Platform.Core.Authorization;

namespace EarlyWarning.Api.Controllers;

/// <summary>
/// Screen draft management (scenes and hazards) plus the OPC import workflow.
/// The draft never carries OPC tag ids; imports stage Equipment batches whose
/// apply is the only path that moves real bindings.
/// </summary>
[ApiController]
[Authorize(Policy = ScreenAccess.UserPolicy)]
[RequirePermission(ScreenAccess.Application, ScreenAccess.Resource, AuthorizationActions.Write)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/v1/early-warning/screens/{id:guid}/bindings")]
public sealed class BindingsController(
    ScreenService screens, BindingManagement bindings, IHazardSource hazards) : ControllerBase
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
        bindings.ApplyAsync(id, draft.DraftId, ct, draft.BindingRevision);

    [HttpGet("scene-types")]
    public Task<SceneTypeCatalog> SceneTypes(Guid id, CancellationToken ct) =>
        bindings.SceneTypesAsync(id, ct);

    [HttpGet("scene-plan", Name = nameof(EditScenePlan))]
    public Task<ScenePlanInput> EditScenePlan(Guid id, CancellationToken ct) =>
        bindings.GetScenePlanAsync(id, ct);

    /// <summary>Replaces the draft hierarchy and assignments. Omitted rows are removed from this draft.</summary>
    [HttpPut("scene-plan")]
    public Task<BindingDraft> SaveScenePlan(Guid id,
        [FromBody, Required] ScenePlanInput input, CancellationToken ct) =>
        bindings.SaveScenePlanAsync(id, input, ct);

    [HttpPost("check")]
    public Task<SceneCheck> Check(Guid id,
        [FromBody, Required] DraftReference draft, CancellationToken ct) =>
        bindings.CheckAsync(id, draft.DraftId, ct);

    [HttpGet("draft/{draftId:guid}/opc-bindings/requirements", Name = nameof(DraftRequirements))]
    public Task<PointRequirements> DraftRequirements(Guid id, Guid draftId, CancellationToken ct) =>
        bindings.PointRequirementsAsync(id, ct, draftId);

    [HttpGet("draft/{draftId:guid}/opc-bindings/options/{referenceKey}/tags", Name = nameof(DraftPointTags))]
    public Task<IReadOnlyList<PointTagChoice>> DraftPointTags(Guid id, Guid draftId, string referenceKey,
        [FromQuery, Description("Filter authorized candidate tags by name.")] string? query, CancellationToken ct) =>
        bindings.PointTagsAsync(id, referenceKey, query, ct, draftId);

    [HttpPost("draft/{draftId:guid}/opc-bindings/preview-point", Name = nameof(PreviewDraftPoint))]
    public Task<BindingImportPreview> PreviewDraftPoint(Guid id, Guid draftId,
        [FromBody, Required] PointBindingInput input, CancellationToken ct) =>
        bindings.PreviewPointAsync(id, input, ct, draftId);

    [HttpGet("draft/{draftId:guid}/opc-bindings/template", Name = nameof(DraftTemplate))]
    [Produces(Xlsx)]
    [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
    public async Task<FileContentResult> DraftTemplate(Guid id, Guid draftId,
        [FromQuery(Name = "referenceKey"), Description("Selected draft references. Omit to export all points.")]
        string[]? referenceKeys, CancellationToken ct) =>
        File(await bindings.ExportImportAsync(id, ct, referenceKeys, draftId), Xlsx, $"draft-{draftId:N}.xlsx");

    [HttpPost("draft/{draftId:guid}/opc-bindings/preview", Name = nameof(PreviewDraft))]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(BindingWorkbook.MaximumUploadBytes + 16384)]
    [RequestFormLimits(MultipartBodyLengthLimit = BindingWorkbook.MaximumUploadBytes + 16384)]
    public Task<BindingImportPreview> PreviewDraft(Guid id, Guid draftId,
        [Description("Completed draft parameter workbook.")] IFormFile file, CancellationToken ct) =>
        PreviewWorkbookAsync(id, file, draftId, ct);

    [HttpGet("versions")]
    public Task<IReadOnlyList<BindingVersion>> Versions(Guid id, CancellationToken ct) =>
        bindings.VersionsAsync(id, ct);

    [HttpGet("versions/{version:int}", Name = nameof(PublishedVersion))]
    public Task<PublishedBindings> PublishedVersion(Guid id, int version, CancellationToken ct) =>
        bindings.VersionAsync(id, version, ct);

    [HttpPost("versions/{version:int}/restore-draft")]
    public Task<BindingDraft> RestoreDraft(Guid id, int version, DraftReference draft, CancellationToken ct) =>
        bindings.RestoreAsync(id, version, draft.DraftId, ct);

    [HttpGet("options/assets")]
    public async Task<IReadOnlyList<AssetChoice>> Assets(Guid id, CancellationToken ct) =>
        (await AssetCatalogAsync(id, ct)).Choices;

    [HttpGet("options/assets/{assetId:int}/hazards")]
    public async Task<IReadOnlyList<HazardChoice>> HazardOptions(Guid id, int assetId, CancellationToken ct)
    {
        await RequireCandidateAssetAsync(id, assetId, ct);
        return (await hazards.ListAsync(assetId, ct)).Where(hazard => hazard.AssetId == assetId)
            .Select(hazard => new HazardChoice(hazard.Id, hazard.Name, hazard.Code, hazard.IsEnabled)).ToArray();
    }

    [HttpGet("options/scenes")]
    public Task<SceneConfigurationOptions> SceneOptions(Guid id, CancellationToken ct) =>
        bindings.SceneOptionsAsync(id, ct);

    [HttpGet("options/scenes/{sceneKey}/assets/{assetId:int}/coverage")]
    public Task<SceneTemplateCoverage> Coverage(Guid id, string sceneKey, int assetId,
        [FromQuery] bool overrideOptional = false,
        [FromQuery(Name = "optionalParameter")] string[]? optionalParameters = null,
        CancellationToken ct = default) =>
        bindings.SceneTemplateCoverageAsync(id, sceneKey, assetId, ct, overrideOptional ? optionalParameters ?? [] : null);

    [HttpGet("opc-bindings/requirements")]
    public Task<PointRequirements> Requirements(Guid id, CancellationToken ct) =>
        bindings.PointRequirementsAsync(id, ct);

    [HttpGet("opc-bindings/options/{referenceKey}/tags")]
    public Task<IReadOnlyList<PointTagChoice>> PointTags(Guid id, string referenceKey, [FromQuery] string? query, CancellationToken ct) =>
        bindings.PointTagsAsync(id, referenceKey, query, ct);

    [HttpPost("opc-bindings/preview-point")]
    public Task<BindingImportPreview> PreviewPoint(Guid id, PointBindingInput input, CancellationToken ct) =>
        bindings.PreviewPointAsync(id, input, ct);

    // ---- OPC import ----

    /// <summary>Downloads the parameter workbook generated from the packed declaration and the current scene bindings.</summary>
    [HttpGet("opc-bindings/template")]
    [Produces(Xlsx)]
    public async Task<FileContentResult> Template(Guid id,
        [FromQuery(Name = "referenceKey"), System.ComponentModel.Description("Selected point references. Omit to export all points.")]
        string[]? referenceKeys, CancellationToken ct)
    {
        var hasSelection = referenceKeys?.Any(key => !string.IsNullOrWhiteSpace(key)) == true;
        var fileName = hasSelection ? "opc-parameter-bindings-selected.xlsx" : "opc-parameter-bindings.xlsx";
        return File(await bindings.ExportImportAsync(id, ct, referenceKeys), Xlsx, fileName);
    }

    /// <summary>Uploads a filled workbook; valid rows stage an Equipment batch, the runtime keeps its current bindings.</summary>
    [HttpPost("opc-bindings/preview")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(BindingWorkbook.MaximumUploadBytes + 16384)]
    [RequestFormLimits(MultipartBodyLengthLimit = BindingWorkbook.MaximumUploadBytes + 16384)]
    public Task<BindingImportPreview> Preview(Guid id, IFormFile file, CancellationToken ct) =>
        PreviewWorkbookAsync(id, file, null, ct);

    private async Task<BindingImportPreview> PreviewWorkbookAsync(Guid id, IFormFile file, Guid? draftId, CancellationToken ct)
    {
        if (!string.Equals(Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            throw EarlyWarningException.Invalid("Only .xlsx binding workbooks are accepted.");
        await using var stream = file.OpenReadStream();
        return await bindings.PreviewImportAsync(id, stream, ct, draftId);
    }

    /// <summary>Applies a staged batch: re-checks the screen version, then Equipment commits all rows atomically.</summary>
    [HttpPost("opc-bindings/apply")]
    public Task<BindingImportReceipt> ApplyImport(Guid id, BatchReference batch, CancellationToken ct) =>
        bindings.ApplyImportAsync(id, batch.BatchId, ct);

    /// <summary>Queries an authorized batch with its receipt; use after a timed-out apply with the same batch id.</summary>
    [HttpGet("opc-bindings/imports/{batchId:guid}")]
    public Task<BindingImportReceipt> Import(Guid id, Guid batchId, CancellationToken ct) =>
        bindings.GetImportAsync(id, batchId, ct);

    /// <summary>Builds the reverse preview of an applied import batch for confirmation and re-apply.</summary>
    [HttpPost("opc-bindings/imports/{batchId:guid}/restore-preview")]
    public Task<BindingImportPreview> RestoreImport(Guid id, Guid batchId, CancellationToken ct) =>
        bindings.RestoreImportPreviewAsync(id, batchId, ct);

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

public sealed record DraftReference(Guid DraftId, string? BindingRevision = null);
public sealed record BatchReference(Guid BatchId);
public sealed record HazardChoice(Guid HazardId, string Name, string? Code, bool IsEnabled);
