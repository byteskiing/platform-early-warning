using EarlyWarning.Application;
using MassTransit;
using Microsoft.Extensions.Logging;
using Platform.Shared.Events;

namespace EarlyWarning.Infrastructure.Sources;

/// <summary>
/// Feeds OPC equipment event edges into the in-memory hazard tracker so the
/// cockpit reacts to trigger/clear edges without waiting for the next Float
/// Assistant poll. Delivery is best-effort: the tracker only ever moves a
/// hazard ahead, and the poll remains the state authority, so a skipped or
/// repeated edge self-corrects on the next refresh.
/// </summary>
public sealed class HazardEventConsumer(HazardEventTracker tracker, ILogger<HazardEventConsumer> logger) : IConsumer<OpcEquipmentEventV2>
{
    public Task Consume(ConsumeContext<OpcEquipmentEventV2> context)
    {
        if (tracker.Observe(context.Message))
            logger.LogDebug("Hazard edge {EventId} for asset {AssetId} observed as {Effect}.",
                context.Message.EventId, context.Message.AssetId, context.Message.Effect);
        return Task.CompletedTask;
    }
}
