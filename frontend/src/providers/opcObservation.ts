import type { TagValueDto } from '@/contracts/data-source.contract';

// The initial snapshot can arrive after live callbacks. Generations and
// sequences belong to one Gateway process and restart with that process.
export function isOlderObservation(previous: TagValueDto | undefined, next: TagValueDto): boolean {
  if (!previous?.source || !next.source || previous.source.gatewayInstanceId !== next.source.gatewayInstanceId) {
    return false;
  }
  return next.source.generation < previous.source.generation ||
    (next.source.generation === previous.source.generation && next.telemetrySequence < previous.telemetrySequence);
}
