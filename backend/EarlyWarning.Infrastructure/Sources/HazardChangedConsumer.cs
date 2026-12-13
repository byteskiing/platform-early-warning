using EarlyWarning.Application;
using MassTransit;
using Microsoft.Extensions.Logging;
using Platform.Shared.Events;

namespace EarlyWarning.Infrastructure.Sources;

/// <summary>The event conveys no asset rights. Resolve those separately for each viewer.</summary>
public sealed class DashboardAssetScopeChangedConsumer(IDashboardScopeChangeNotifier notifier)
    : IConsumer<DashboardAssetScopeChangedV1>
{
    public Task Consume(ConsumeContext<DashboardAssetScopeChangedV1> context)
    {
        if (context.Message?.DashboardId is > 0) notifier.DashboardChanged(context.Message.DashboardId);
        return Task.CompletedTask;
    }
}

/// <summary>
/// Matches committed Float Assistant hazard changes against the live screen
/// subscriptions. The message only times a re-read: nothing here changes hazard
/// state, and no upstream request is made while consuming.
/// </summary>
public sealed class HazardChangedConsumer(IHazardChangeNotifier notifier) : IConsumer<HazardChangedV1>
{
    public Task Consume(ConsumeContext<HazardChangedV1> context)
    {
        if (context.Message?.AssetIds is { Length: > 0 } assetIds)
        {
            var affected = assetIds.Where(assetId => assetId > 0).Distinct().ToArray();
            if (affected.Length > 0)
                notifier.Changed(affected);
        }
        return Task.CompletedTask;
    }
}
