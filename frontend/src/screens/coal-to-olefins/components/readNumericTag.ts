import type { useEarlyWarningStore } from '../../../stores/earlyWarningStore';

export function readNumericTag(
  resolveTagHealth: ReturnType<typeof useEarlyWarningStore.getState>['resolveTagHealth'],
  tagId: number,
  fallback: number,
) {
  const { tag, isHealthy, reason } = resolveTagHealth(tagId);
  const num = typeof tag?.value === 'number' ? tag.value : Number(tag?.value);
  return {
    value: Number.isFinite(num) ? num : fallback,
    isHealthy,
    reason,
  };
}
