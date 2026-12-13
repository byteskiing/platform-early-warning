using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using EarlyWarning.Application;
using Microsoft.Extensions.Options;
using OPC.Shared.Models;
using Polly;

namespace EarlyWarning.Infrastructure.Sources;

public sealed class DashboardAssetClient(HttpClient http) : IDashboardAssetSource
{
    public Task<DashboardAssetScope> ReadAsync(int dashboardId, CancellationToken ct) =>
        Upstream.GetAsync<DashboardAssetScope>(http, $"internal/v1/dashboards/{dashboardId}/asset-scope", "Dashboard", ct);
}

public sealed class EquipmentCatalogClient(HttpClient http) : IEquipmentCatalog
{
    public async Task<IReadOnlyList<EquipmentAsset>> GetAssetsAsync(CancellationToken ct) =>
        await Upstream.GetAsync<EquipmentAsset[]>(http, "api/v1/equipment/assets?includeRetired=false", "Equipment", ct);

    public Task<EquipmentAsset> GetAssetAsync(int id, CancellationToken ct) =>
        Upstream.GetAsync<EquipmentAsset>(http, $"api/v1/equipment/assets/{id}", "Equipment", ct);

    public async Task<IReadOnlyList<EquipmentParameterTemplate>> GetParameterTemplatesAsync(CancellationToken ct) =>
        await Upstream.GetAsync<EquipmentParameterTemplate[]>(http, "api/v1/equipment/parameter-catalog/templates", "Equipment", ct);

    public async Task<IReadOnlyList<EquipmentTag>> GetTagsAsync(int assetId, CancellationToken ct) =>
        await Upstream.GetAsync<EquipmentTag[]>(http, $"api/v1/equipment/opc/assets/{assetId}/tags", "Equipment", ct);
}

/// <summary>
/// Reads the Float Assistant internal hazard surface under the Early Warning
/// service identity. Every read names one exact asset, and the history read
/// passes it along so the owner can refuse a hazard that moved away.
/// </summary>
public sealed class FloatAssistantHazardClient(HttpClient http) : IHazardSource
{
    private const string Path = "internal/v1/float-assistant";
    private const string Source = "Float Assistant";

    public async Task<IReadOnlyList<SourceHazard>> ListAsync(int assetId, CancellationToken ct) =>
        await Upstream.GetAsync<SourceHazard[]>(http, $"{Path}/hazards?assetId={assetId}", Source, ct);

    public Task<SourceHazard> GetAsync(Guid hazardId, CancellationToken ct) =>
        Upstream.GetAsync<SourceHazard>(http, $"{Path}/hazards/{hazardId:D}", Source, ct);

    public Task<HazardEventPage> GetEventsAsync(Guid hazardId, int assetId, string? cursor, int pageSize, CancellationToken ct)
    {
        var path = $"{Path}/{hazardId:D}/event-history?assetId={assetId}&pageSize={pageSize}";
        if (!string.IsNullOrEmpty(cursor))
            path += $"&cursor={Uri.EscapeDataString(cursor)}";
        return Upstream.GetAsync<HazardEventPage>(http, path, Source, ct);
    }
}

public sealed class OpcHistoryClient(IHttpClientFactory clients) : IOpcHistorySource
{
    public async Task<UnifiedTelemetryQueryResponse> QueryAsync(UnifiedTelemetryQueryRequest query, CancellationToken ct)
    {
        try
        {
            using var http = clients.CreateClient("OpcGateway");
            using var request = new HttpRequestMessage(HttpMethod.Post, "api/v1/opc/history/query") { Content = JsonContent.Create(query) };
            return await Upstream.SendAsync<UnifiedTelemetryQueryResponse>(http, request, "OPC Gateway", serviceIdentity: true, ct);
        }
        catch (Exception error) when (error is OptionsValidationException or InvalidOperationException)
        {
            throw new EarlyWarningException("opc_history_service_unavailable", 503, "OPC history service authentication is unavailable.");
        }
    }
}

internal static class Upstream
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals
    };

    public static async Task<T> GetAsync<T>(HttpClient http, string path, string source, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        return await SendAsync<T>(http, request, source, serviceIdentity: false, ct);
    }

    /// <summary>GET that maps an upstream 404 onto a null result instead of a missing error.</summary>
    public static async Task<T?> GetOptionalAsync<T>(HttpClient http, string path, string source, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        try
        {
            return await SendAsync<T>(http, request, source, serviceIdentity: false, ct);
        }
        catch (EarlyWarningException error) when (error.StatusCode == 404)
        {
            return default;
        }
    }

    public static async Task<T> PostAsync<T>(HttpClient http, string path, object payload, string source, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = JsonContent.Create(payload) };
        return await SendAsync<T>(http, request, source, serviceIdentity: false, ct);
    }

    public static async Task<T> SendAsync<T>(HttpClient http, HttpRequestMessage request, string source, bool serviceIdentity, CancellationToken ct)
    {
        try
        {
            using var response = await http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
                throw ResponseError(response.StatusCode, source, serviceIdentity);
            return await response.Content.ReadFromJsonAsync<T>(Json, ct)
                ?? throw new EarlyWarningException("invalid_upstream_response", 502, $"{source} returned no response body.");
        }
        catch (HttpRequestException)
        {
            throw Unavailable(source);
        }
        catch (TimeoutException)
        {
            throw Unavailable(source);
        }
        catch (ExecutionRejectedException)
        {
            throw Unavailable(source);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw Unavailable(source);
        }
        catch (JsonException)
        {
            throw new EarlyWarningException("invalid_upstream_response", 502, $"{source} returned an invalid response.");
        }
    }

    private static EarlyWarningException ResponseError(HttpStatusCode status, string source, bool serviceIdentity) => status switch
    {
        HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden when !serviceIdentity => EarlyWarningException.Denied(),
        HttpStatusCode.NotFound when !serviceIdentity => EarlyWarningException.Missing($"The requested resource was not found in {source}."),
        HttpStatusCode.Conflict when !serviceIdentity => EarlyWarningException.Conflict($"The requested configuration changed in {source}. Reload and retry."),
        HttpStatusCode.RequestEntityTooLarge when serviceIdentity => new("history_limit_exceeded", 413, "Narrow the requested time range."),
        HttpStatusCode.BadRequest when serviceIdentity => EarlyWarningException.Invalid("The OPC history query was rejected."),
        _ => Unavailable(source)
    };

    private static EarlyWarningException Unavailable(string source) =>
        new("upstream_unavailable", 503, $"{source} is unavailable for this request.");
}

/// <summary>
/// Equipment parameter catalog batch surface. Calls carry the user's forwarded
/// token, so Equipment enforces the caller's asset scope on every operation.
/// </summary>
public sealed class EquipmentBindingClient(HttpClient http) : IEquipmentBindings
{
    public Task<EquipmentBatchResolveResult> ResolveBatchAsync(int templateId, IReadOnlyList<int> assetIds,
        IReadOnlyList<string> keys, CancellationToken ct) =>
        Upstream.PostAsync<EquipmentBatchResolveResult>(http, "api/v1/equipment/parameter-catalog/resolve-batch",
            new ParameterCatalogBatchResolvePayload(templateId, assetIds, keys), "Equipment", ct);

    public Task<EquipmentBatchPreview> PreviewBatchAsync(EquipmentBatchPreviewRequest request, CancellationToken ct) =>
        Upstream.PostAsync<EquipmentBatchPreview>(http, "api/v1/equipment/parameter-catalog/bindings/batch/preview", request, "Equipment", ct);

    public Task<EquipmentBatch> ApplyBatchAsync(Guid batchId, CancellationToken ct) =>
        Upstream.PostAsync<EquipmentBatch>(http, "api/v1/equipment/parameter-catalog/bindings/batch/apply",
            new BatchReference(batchId), "Equipment", ct);

    public Task<EquipmentBatch?> FindBatchAsync(Guid batchId, CancellationToken ct) =>
        Upstream.GetOptionalAsync<EquipmentBatch>(http, $"api/v1/equipment/parameter-catalog/bindings/batch/{batchId:D}", "Equipment", ct);

    public Task<EquipmentBatchPreview> RestoreBatchPreviewAsync(Guid batchId, string? sourceContext, CancellationToken ct) =>
        Upstream.PostAsync<EquipmentBatchPreview>(http, $"api/v1/equipment/parameter-catalog/bindings/batch/{batchId:D}/restore-preview",
            new RestorePayload(sourceContext), "Equipment", ct);

    private sealed record ParameterCatalogBatchResolvePayload(int TemplateId, IReadOnlyList<int> AssetNodeIds, IReadOnlyList<string> Keys);
    private sealed record BatchReference(Guid BatchId);
    private sealed record RestorePayload(string? SourceContext);
}
