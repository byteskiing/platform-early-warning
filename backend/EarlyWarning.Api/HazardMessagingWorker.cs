using MassTransit;
using Platform.Core.SharedConfig;

namespace EarlyWarning.Api;

/// <summary>
/// Starts the MassTransit bus after the Windows service startup gate so the
/// service reports to SCM first. A broker that is missing or slow must neither
/// block requests nor stop the host: hazard reads and the periodic refresh keep
/// the cockpit correct while this keeps retrying in the background.
/// </summary>
internal sealed class HazardMessagingWorker(
    WindowsServiceStartup startup, MassTransitHostedService bus,
    IConfiguration configuration, ILogger<HazardMessagingWorker> logger) : BackgroundService
{
    private bool connected;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var timeout = configuration.GetValue<TimeSpan?>("Messaging:StartupGateTimeout") ?? TimeSpan.FromSeconds(10);
        try
        {
            await startup.WaitAsync(stoppingToken).WaitAsync(timeout, stoppingToken);
        }
        catch (TimeoutException)
        {
            logger.LogWarning("The startup gate did not open within {Timeout}; starting the hazard notification bus directly.", timeout);
        }
        var delay = TimeSpan.FromSeconds(1);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await bus.StartAsync(stoppingToken);
                connected = true;
                return;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Host shutdown while connecting; nothing to start anymore.
                return;
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception,
                    "The hazard notification bus is not connected; hazard reads fall back to the periodic refresh. Retrying.");
                try
                {
                    await Task.Delay(delay, stoppingToken);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
                delay = TimeSpan.FromSeconds(Math.Min(30, delay.TotalSeconds * 2));
            }
        }
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        if (connected) await bus.StopAsync(cancellationToken);
    }
}
