namespace EarlyWarning.Application;

public sealed record EarlyWarningDatabaseStatus(
    bool Reachable,
    long? LatencyMilliseconds,
    int? ScreenCount,
    int? PublishedScreenCount);

public sealed record EarlyWarningSystemStatus(
    DateTimeOffset CapturedAtUtc,
    string MachineName,
    string Environment,
    string Runtime,
    DateTimeOffset StartedAtUtc,
    double UptimeSeconds,
    long WorkingSetBytes,
    long ManagedHeapBytes,
    int ThreadCount,
    EarlyWarningDatabaseStatus Database);

public interface IEarlyWarningDatabaseProbe
{
    Task<EarlyWarningDatabaseStatus> ReadAsync(CancellationToken ct);
}
