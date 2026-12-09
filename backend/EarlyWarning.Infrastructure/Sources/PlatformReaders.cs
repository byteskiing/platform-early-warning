using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using EarlyWarning.Application;
using Microsoft.Extensions.Options;
using OPC.Shared.Models;
using Polly;

namespace EarlyWarning.Infrastructure.Sources;

public sealed class EquipmentCatalogClient(HttpClient http) : IEquipmentCatalog
{
    public async Task<IReadOnlyList<EquipmentAsset>> GetAssetsAsync(CancellationToken ct) =>
        await Upstream.GetAsync<EquipmentAsset[]>(http, "api/v1/equipment/assets?includeRetired=false", "Equipment", ct);

    public Task<EquipmentAsset> GetAssetAsync(int id, CancellationToken ct) =>
        Upstream.GetAsync<EquipmentAsset>(http, $"api/v1/equipment/assets/{id}", "Equipment", ct);

    public async Task<IReadOnlyList<EquipmentTag>> GetTagsAsync(int assetId, CancellationToken ct) =>
        await Upstream.GetAsync<EquipmentTag[]>(http, $"api/v1/equipment/opc/assets/{assetId}/tags", "Equipment", ct);
}

public sealed class FloatAssistantHazardClient(HttpClient http) : IHazardSource
{
    private const string Path = "api/v1/float-assistant/hazards";
    private const string Source = "Float Assistant";

    public async Task<IReadOnlyList<SourceHazard>> ListAsync(int assetId, CancellationToken ct) =>
        await Upstream.GetAsync<SourceHazard[]>(http, $"{Path}?assetId={assetId}", Source, ct);

    public Task<SourceHazard> GetAsync(Guid hazardId, CancellationToken ct) =>
        Upstream.GetAsync<SourceHazard>(http, $"{Path}/{hazardId:D}", Source, ct);

    public Task<HazardEventPage> GetEventsAsync(Guid hazardId, string? cursor, int pageSize, CancellationToken ct)
    {
        var path = $"{Path}/{hazardId:D}/event-history?pageSize={pageSize}";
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
        HttpStatusCode.RequestEntityTooLarge when serviceIdentity => new("history_limit_exceeded", 413, "Narrow the requested time range."),
        HttpStatusCode.BadRequest when serviceIdentity => EarlyWarningException.Invalid("The OPC history query was rejected."),
        _ => Unavailable(source)
    };

    private static EarlyWarningException Unavailable(string source) =>
        new("upstream_unavailable", 503, $"{source} is unavailable for this request.");
}
