using MassTransit;
using Platform.Core.SharedConfig;

namespace EarlyWarning.Api;

/// <summary>
/// Starts the MassTransit bus after the Windows service startup gate so the
/// service reports to SCM first. Hosts that never open the gate (test servers
/// started directly through WebApplicationFactory) fall back to starting the
/// bus after the configured delay; a missing broker must not block requests —
/// the hazard poll keeps the cockpit correct without the bus.
/// </summary>
internal sealed class HazardMessagingWorker(
    WindowsServiceStartup startup, MassTransitHostedService bus,
    IConfiguration configuration, ILogger<HazardMessagingWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var timeout = configuration.GetValue<TimeSpan?>("Messaging:StartupGateTimeout") ?? TimeSpan.FromSeconds(10);
        try
        {
            await startup.WaitAsync(stoppingToken).WaitAsync(timeout, stoppingToken);
        }
        catch (TimeoutException)
        {
            logger.LogWarning("The startup gate did not open within {Timeout}; starting the hazard event bus directly.", timeout);
        }
        if (stoppingToken.IsCancellationRequested) return;
        try
        {
            await bus.StartAsync(stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Host shutdown while connecting; nothing to start anymore.
        }
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        await bus.StopAsync(cancellationToken);
    }
}
