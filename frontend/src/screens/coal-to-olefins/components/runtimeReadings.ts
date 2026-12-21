import { useQuery } from '@tanstack/react-query';
import type { HistoryRangePreset, KeyPointConfig } from '@/contracts/data-source.contract';
import { compositeDataProvider } from '@/providers/compositeDataProvider';
import { CONFIG_REFRESH_INTERVAL_MS } from '@/providers/screenRuntime';
import { pointIdentity, useEarlyWarningStore } from '@/stores/earlyWarningStore';
import type { TrendSample } from './CockpitCharts';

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
  const resolve = useEarlyWarningStore((state) => state.resolveTagHealth);
  void [tags, servers];

  function pointForCard(id: string) {
    const card = cards?.find((item) => item.id === id);
    if (!card) return undefined;
    const key = pointIdentity(card.sceneKey, card.parameterKey);
    return points.find((point) => pointIdentity(point.equipCode, point.pointKey) === key);
  }

  function read(point?: KeyPointConfig, fractionDigits = point?.fractionDigits ?? 1, options?: { showTime?: boolean }) {
    const health = point && point.bindingStatus === 'bound'
      ? resolve(point.tagId, point.serverId)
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
      label: point?.label,
      server: health?.serverState,
      address: health?.tag?.address ?? point?.address,
    };
  }

  return { read, pointForCard, cards };
}

export function usePointHistory(point: KeyPointConfig | undefined, preset: HistoryRangePreset) {
  const screenId = useEarlyWarningStore((state) => state.runtimeConfig?.screenId);
  const tags = useEarlyWarningStore((state) => state.tagsById);
  const servers = useEarlyWarningStore((state) => state.serverStatesById);
  const resolve = useEarlyWarningStore((state) => state.resolveTagHealth);
  void [tags, servers];
  const query = useQuery({
    queryKey: ['early-warning-history', screenId, point?.equipCode, point?.pointKey, point?.tagId, point?.referenceRevision, preset],
    queryFn: ({ signal }) => compositeDataProvider.queryHistoryByPoint(point!, preset, signal),
    enabled: point?.bindingStatus === 'bound',
    // The chart reads history once on open and keeps the tail current while the tab is visible.
    refetchInterval: () => typeof document !== 'undefined' && document.visibilityState !== 'hidden'
      ? CONFIG_REFRESH_INTERVAL_MS
      : false,
    refetchOnWindowFocus: 'always',
    gcTime: 0,
    retry: false,
  });
  const series = query.data?.series.find((item) => item.tagId === point?.tagId);
  const samples: TrendSample[] = (series?.points ?? [])
    .filter((sample) => sample.isGood ?? ((sample.statusCode & 0xc000) === 0))
    .filter((sample) => Number.isFinite(sample.value) && Number.isFinite(sample.timestampUnixMs))
    .map((sample) => ({ timestampMs: sample.timestampUnixMs, value: sample.value }));
  // The live stream is pushed faster than the history poll, so its newest healthy
  // reading extends the line to "now" without waiting for the next refresh.
  const live = point?.tagId != null && point.bindingStatus === 'bound'
    ? resolve(point.tagId, point.serverId)
    : undefined;
  const liveValue = live?.isHealthy && typeof live.tag?.value === 'number' && Number.isFinite(live.tag.value)
    ? live.tag.value
    : undefined;
  const liveTime = liveValue === undefined ? NaN : Date.parse(live.tag?.sourceTimestamp ?? '');
  const tail = samples[samples.length - 1];
  if (liveValue !== undefined && Number.isFinite(liveTime) && (!tail || liveTime > tail.timestampMs)) {
    samples.push({ timestampMs: liveTime, value: liveValue });
  }
  const values = samples.map((sample) => sample.value);
  const status = point?.bindingStatus !== 'bound' ? (bindingLabels[point?.bindingStatus ?? 'unavailable'] ?? '暂不可用')
    : query.isError ? '历史读取失败' : query.isPending ? '读取历史' : '暂无历史数据';
  return { values, samples, status, source: query.data?.resolvedProvider };
}
