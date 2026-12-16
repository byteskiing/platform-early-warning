import { useQuery } from '@tanstack/react-query';
import type { HistoryRangePreset, KeyPointConfig } from '@/contracts/data-source.contract';
import { compositeDataProvider } from '@/providers/compositeDataProvider';
import { pointIdentity, useEarlyWarningStore } from '@/stores/earlyWarningStore';

const bindingLabels: Record<string, string> = {
  subscription_required: '点位需支持订阅',
  unbound: '待绑定', scene_unbound: '场景待配置', parameter_missing: '参数缺失',
  tag_missing: '点位缺失', tag_inactive: '点位停用', unauthorized: '点位不可用',
  unavailable: '暂不可用',
};

export function useRuntimeReadings(points: KeyPointConfig[]) {
  const cards = useEarlyWarningStore((state) => state.runtimeConfig?.cards);
  const tags = useEarlyWarningStore((state) => state.tagsById);
  const servers = useEarlyWarningStore((state) => state.serverStatesById);
  const mockTags = useEarlyWarningStore((state) => state.mockTagsById);
  const mockServers = useEarlyWarningStore((state) => state.mockServersById);
  const resolve = useEarlyWarningStore((state) => state.resolveTagHealth);
  void [tags, servers, mockTags, mockServers];

  function pointForCard(id: string) {
    const card = cards?.find((item) => item.id === id);
    if (!card) return undefined;
    const key = pointIdentity(card.sceneKey, card.parameterKey);
    return points.find((point) => pointIdentity(point.equipCode, point.pointKey) === key);
  }

  function read(point?: KeyPointConfig, fractionDigits = point?.fractionDigits ?? 1, options?: { showTime?: boolean }) {
    const health = point && point.bindingStatus === 'bound'
      ? resolve(point.tagId, point.serverId, point.source)
      : undefined;
    const raw = health?.tag?.value;
    const value = health?.isHealthy && typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
    const time = health?.tag?.sourceTimestamp;
    const status = health
      ? [
          health.reason ?? (value === null ? '数值不可用' : ''),
          options?.showTime !== false && time ? new Date(time).toLocaleTimeString() : '',
        ].filter(Boolean).join(' · ')
      : bindingLabels[point?.bindingStatus ?? 'unavailable'] ?? '暂不可用';
    return {
      value,
      display: value?.toLocaleString('en-US', { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }) ?? '—',
      status,
      unit: point?.unit,
      mock: point?.source === 'mock',
      label: point?.label,
      server: health?.serverState,
      address: health?.tag?.address ?? point?.address,
    };
  }

  return { read, pointForCard, cards };
}

export function usePointHistory(point: KeyPointConfig | undefined, preset: HistoryRangePreset) {
  const screenId = useEarlyWarningStore((state) => state.runtimeConfig?.screenId);
  const query = useQuery({
    queryKey: ['early-warning-history', screenId, point?.equipCode, point?.pointKey, point?.source, point?.tagId, point?.referenceRevision, preset],
    queryFn: ({ signal }) => compositeDataProvider.queryHistoryByPoint(point!, preset, signal),
    enabled: point?.bindingStatus === 'bound',
    gcTime: 0,
    retry: false,
  });
  const series = query.data?.series.find((item) => item.tagId === point?.tagId);
  const values = (series?.points ?? []).filter((sample) => sample.isGood ?? ((sample.statusCode & 0xc000) === 0))
    .map((sample) => sample.value).filter((sample) => Number.isFinite(sample));
  const status = point?.bindingStatus !== 'bound' ? (bindingLabels[point?.bindingStatus ?? 'unavailable'] ?? '暂不可用')
    : query.isError ? '历史读取失败' : query.isPending ? '读取历史' : '暂无历史数据';
  return { values, status, source: point?.source === 'mock' ? '演示' : query.data?.resolvedProvider };
}
