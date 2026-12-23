import type {
  HistoryRangePreset,
  IDataSourceProvider,
  KeyPointConfig,
  ScreenSummaryDto,
  UnifiedTelemetryQueryResponseDto,
  WarningConsequenceDto,
  WarningEventDto,
} from '@/contracts/data-source.contract';
import { realOpcProvider } from '@/providers/realOpcProvider';
import { listPlatformScreens, platformScreens } from '@/providers/platformScreens';
import { pointIdentity, useEarlyWarningStore } from '@/stores/earlyWarningStore';
import { sceneDisplayName } from '@/screens/coal-to-olefins/points';

const PRESET_MS: Record<HistoryRangePreset, number> = {
  '24h': 24 * 3600_000,
  '2h': 2 * 3600_000,
  '1h': 1 * 3600_000,
};

/** Logical identity used across the runtime point index and the point table. */
export function pointKeyIdentity(point: Pick<KeyPointConfig, 'equipCode' | 'pointKey'>): string {
  return pointIdentity(point.equipCode, point.pointKey);
}

function severityRank(severity?: string): number {
  switch (severity?.trim()) {
    case '严重':
      return 3;
    case '较重':
      return 2;
    case '一般':
      return 1;
    default:
      return 0;
  }
}

function likelihoodRank(likelihood?: string): number {
  switch (likelihood?.trim()) {
    case '高':
    case '可能性高':
      return 3;
    case '中':
    case '可能性中':
      return 2;
    case '低':
    case '可能性低':
      return 1;
    default:
      return 0;
  }
}

export function sortWarningConsequences(items: WarningConsequenceDto[]): WarningConsequenceDto[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) =>
      severityRank(b.item.severity) - severityRank(a.item.severity) ||
      likelihoodRank(b.item.likelihood) - likelihoodRank(a.item.likelihood) ||
      a.index - b.index,
    )
    .map(({ item }) => item);
}

function hazardClockTime(triggeredAt: string): string {
  const date = new Date(triggeredAt);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * The OPC hub closes each connection when its access token expires and the
 * browser reconnects at once, so a drop of a second or two is routine rather
 * than a fault. Keep the last readings through such drops and flag them only
 * when the outage outlasts this window.
 */
export const TRANSPORT_FAULT_GRACE_MS = 15_000;

export class CompositeDataProvider {
  private activeStopFn: (() => Promise<void>) | null = null;
  private streamTransition: Promise<void> = Promise.resolve();
  private streamGeneration = 0;

  constructor(private readonly provider: IDataSourceProvider = realOpcProvider) {}

  async startOpcStream(assetIds: number[], tagIds: number[], signal?: AbortSignal): Promise<() => Promise<void>> {
    const generation = ++this.streamGeneration;
    const isCurrent = () => generation === this.streamGeneration && !signal?.aborted;
    let faultTimer: ReturnType<typeof setTimeout> | undefined;
    const clearFaultTimer = () => {
      clearTimeout(faultTimer);
      faultTimer = undefined;
    };
    // A replaced or cancelled handshake must close before the next screen opens a hub.
    const start = this.streamTransition.then(async () => {
      const previousStop = this.activeStopFn;
      this.activeStopFn = null;
      await previousStop?.();
      if (!isCurrent()) return;
      let reportedStatus = false;
      const stop = await this.provider.subscribeOpc(assetIds, tagIds, (batch) => {
        if (isCurrent()) useEarlyWarningStore.getState().applyOpcBatch(batch);
      }, (status) => {
        if (!isCurrent()) return;
        reportedStatus = true;
        const state = useEarlyWarningStore.getState();
        if (status !== 'connected') {
          faultTimer ??= setTimeout(() => {
            faultTimer = undefined;
            if (isCurrent()) useEarlyWarningStore.getState().invalidateOpcSource();
          }, TRANSPORT_FAULT_GRACE_MS);
        } else {
          clearFaultTimer();
        }
        state.setTransportStatus(status);
      }, signal);
      if (!isCurrent()) {
        await stop();
        return;
      }
      this.activeStopFn = stop;
      if (!reportedStatus) useEarlyWarningStore.getState().setTransportStatus('connected');
    });
    this.streamTransition = start.catch(() => undefined);
    await start;
    return async () => {
      if (generation !== this.streamGeneration) return;
      this.streamGeneration += 1;
      clearFaultTimer();
      const stop = this.activeStopFn;
      this.activeStopFn = null;
      useEarlyWarningStore.getState().setTransportStatus('disconnected');
      this.streamTransition = stop?.().catch(() => undefined) ?? Promise.resolve();
      await this.streamTransition;
    };
  }

  async queryHistoryByPoint(point: KeyPointConfig, preset: HistoryRangePreset, signal?: AbortSignal): Promise<UnifiedTelemetryQueryResponseDto> {
    const endTime = new Date();
    const from = new Date(endTime.getTime() - PRESET_MS[preset]);
    const state = useEarlyWarningStore.getState();
    const screenId = state.runtimeConfig?.screenId;
    const reference = state.pointIndex.get(pointKeyIdentity(point));
    const version = state.runtimeConfig?.activeVersion;
    if (!screenId || !version || reference?.bindingStatus !== 'bound' ||
        reference.tagId !== point.tagId || !reference.referenceRevision ||
        reference.referenceRevision !== point.referenceRevision) {
      throw new Error('该点位尚未绑定真实 OPC 点');
    }
    const result = await platformScreens().history(screenId, {
      sceneKey: reference.sceneKey,
      parameterKey: reference.parameterKey,
      version,
      referenceRevision: reference.referenceRevision,
      from: from.toISOString(),
      to: endTime.toISOString(),
      sourcePreference: 'LivePreferred',
    }, signal);
    const current = useEarlyWarningStore.getState();
    const currentPoint = current.pointIndex.get(pointKeyIdentity(point));
    if (current.runtimeConfig?.screenId !== screenId ||
        currentPoint?.tagId !== reference.tagId ||
        currentPoint.referenceRevision !== reference.referenceRevision) {
      throw new Error('点位绑定已更新');
    }
    if (!result?.data) throw new Error('历史数据响应为空');
    return { ...result.data, series: result.data.series ?? [] } as UnifiedTelemetryQueryResponseDto;
  }

  async listScreens(signal?: AbortSignal): Promise<ScreenSummaryDto[]> {
    const screens = await listPlatformScreens(signal);
    if (!signal?.aborted) useEarlyWarningStore.getState().setScreens(screens);
    return screens;
  }

  async readScreenWarnings(screenId: string, version: number, signal: AbortSignal) {
    const result = await platformScreens().hazards(screenId, version, undefined, signal);
    const warnings = (result.items ?? []).map((item): WarningEventDto => ({
      id: item.id ?? '',
      code: item.code ?? '',
      title: item.name ?? '',
      // A hazard that fired before keeps showing in the history lists after
      // the condition clears, so map those to the recovered status.
      status: item.status === 'active' ? 'active'
        : item.status === 'disabled' ? 'disabled'
        : item.lastTriggeredAt ? 'recovered' : 'inactive',
      unitId: '', unitName: item.sceneKey ? sceneDisplayName(item.sceneKey) : '',
      equipCode: item.sceneKey ?? undefined,
      lastTriggeredAt: item.lastTriggeredAt,
      time: item.lastTriggeredAt ? hazardClockTime(item.lastTriggeredAt) : '',
      durationSec: item.status === 'active' && item.lastTriggeredAt
        ? Math.max(0, Math.floor((Date.now() - Date.parse(item.lastTriggeredAt)) / 1000))
        : 0,
      summary: item.description || item.potentialRisk || '',
      riskStatement: item.potentialRisk || item.description || '',
      causes: item.matchedCause ? [item.matchedCause] : [],
      consequences: sortWarningConsequences(
        (item.consequences ?? [])
          .filter((consequence) => Boolean(consequence.text?.trim()))
          .map((consequence) => ({
            text: consequence.text!.trim(),
            severity: consequence.severity?.trim() || undefined,
            likelihood: consequence.likelihood?.trim() || undefined,
          })),
      ),
      actions: (item.actions ?? []).map((action) => action?.trim() ?? '').filter(Boolean),
    }));
    const unavailableScenes = [...new Set((result.issues ?? []).map((issue) => issue.key || '未知场景'))];
    return { warnings, unavailableScenes };
  }
}

export const compositeDataProvider = new CompositeDataProvider();
