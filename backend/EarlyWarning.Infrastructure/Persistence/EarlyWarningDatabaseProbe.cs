using System.Diagnostics;
using EarlyWarning.Application;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace EarlyWarning.Infrastructure.Persistence;

public sealed class EarlyWarningDatabaseProbe(
    EarlyWarningDbContext db,
    ILogger<EarlyWarningDatabaseProbe> logger) : IEarlyWarningDatabaseProbe
{
    public async Task<EarlyWarningDatabaseStatus> ReadAsync(CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(5));
        var stopwatch = Stopwatch.StartNew();
        try
        {
            if (await db.Database.CanConnectAsync(timeout.Token))
            {
                var screenCount = await db.Screens.CountAsync(timeout.Token);
                var publishedCount = await db.Screens.CountAsync(s => s.ActiveVersion != null, timeout.Token);
                stopwatch.Stop();
                return new EarlyWarningDatabaseStatus(true, stopwatch.ElapsedMilliseconds, screenCount, publishedCount);
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Early Warning system status database probe failed.");
        }

        return new EarlyWarningDatabaseStatus(false, null, null, null);
    }
}
