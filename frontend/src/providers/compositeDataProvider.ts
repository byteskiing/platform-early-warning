import type {
  AgentQaResponseDto,
  AgentRunDto,
  DomainSourceMode,
  HistoryRangePreset,
  IDataSourceProvider,
  KeyPointConfig,
  ScreenSummaryDto,
  UnifiedTelemetryQueryRequestDto,
  UnifiedTelemetryQueryResponseDto,
  WarningConsequenceDto,
  WarningEventDto,
} from '@/contracts/data-source.contract';
import { realOpcProvider } from '@/providers/realOpcProvider';
import { listPlatformScreens, platformScreens } from '@/providers/platformScreens';
import { isMockMode } from '@/providers/runtimeConfig';
import { loadMockProvider, type MockProvider } from '@/providers/mockBridge';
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

/** History rows show the same short 24-hour clock time as the mock rows, without a date prefix. */
function hazardClockTime(triggeredAt: string): string {
  const date = new Date(triggeredAt);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export class CompositeDataProvider {
  private activeStopFn: (() => Promise<void>) | null = null;
  private streamTransition: Promise<void> = Promise.resolve();
  private streamGeneration = 0;
  private mockProvider: Promise<MockProvider> | null = null;

  constructor(
    private readonly providers: { real?: IDataSourceProvider; mock?: IDataSourceProvider; source?: DomainSourceMode } = {},
  ) {}

  private get source(): DomainSourceMode {
    return this.providers.source ?? (isMockMode ? 'mock' : 'real');
  }

  private async primaryProvider(): Promise<IDataSourceProvider> {
    return this.source === 'mock'
      ? this.providers.mock ?? this.mockDataSource()
      : this.providers.real ?? realOpcProvider;
  }

  async mockDataSource(): Promise<MockProvider> {
    return (this.providers.mock as MockProvider | undefined) ?? (this.mockProvider ??= loadMockProvider());
  }

  async startOpcStream(assetIds: number[], tagIds: number[], signal?: AbortSignal): Promise<() => Promise<void>> {
    const generation = ++this.streamGeneration;
    const isCurrent = () => generation === this.streamGeneration && !signal?.aborted;
    const source = this.source;
    // A replaced or cancelled handshake must close before the next screen opens a hub.
    const start = this.streamTransition.then(async () => {
      const previousStop = this.activeStopFn;
      this.activeStopFn = null;
      await previousStop?.();
      const provider = await this.primaryProvider();
      if (!isCurrent()) return;
      let reportedStatus = false;
      const stop = await provider.subscribeOpc(assetIds, tagIds, (batch) => {
        if (isCurrent()) useEarlyWarningStore.getState().applyOpcBatch(batch, source);
      }, (status) => {
        if (!isCurrent()) return;
        reportedStatus = true;
        const state = useEarlyWarningStore.getState();
        if (status !== 'connected') state.invalidateOpcSource(source);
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
      const stop = this.activeStopFn;
      this.activeStopFn = null;
      useEarlyWarningStore.getState().setTransportStatus('disconnected');
      this.streamTransition = stop?.().catch(() => undefined) ?? Promise.resolve();
      await this.streamTransition;
    };
  }

  async queryHistory(
    tagIds: number[],
    preset: HistoryRangePreset,
    source = this.source,
    signal?: AbortSignal,
  ): Promise<UnifiedTelemetryQueryResponseDto> {
    const endTime = new Date();
    const startTime = new Date(endTime.getTime() - PRESET_MS[preset]);
    const request: UnifiedTelemetryQueryRequestDto = {
      tagIds,
      startTimeUtc: startTime.toISOString(),
      endTimeUtc: endTime.toISOString(),
      sourcePreference: 'LivePreferred',
      samplingMode: 'Raw',
    };
    const provider = source === 'mock' ? await this.mockDataSource() : this.providers.real ?? realOpcProvider;
    return provider.queryHistory(request, signal);
  }

  /**
   * History for one logical point. Real mode resolves the scene/parameter
   * through the Early Warning runtime (server-side authorization and point
   * revision verification); demo mode queries the Mock Server.
   */
  async queryHistoryByPoint(point: KeyPointConfig, preset: HistoryRangePreset, signal?: AbortSignal): Promise<UnifiedTelemetryQueryResponseDto> {
    const endTime = new Date();
    const from = new Date(endTime.getTime() - PRESET_MS[preset]);
    if ((point.source ?? this.source) === 'real') {
      const state = useEarlyWarningStore.getState();
      const screenId = state.runtimeConfig?.screenId;
      const reference = state.pointIndex.get(pointKeyIdentity(point));
      const version = state.runtimeConfig?.activeVersion;
      if (!screenId || !version || reference?.bindingStatus !== 'bound' || reference.source !== 'real' ||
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
          currentPoint?.source !== 'real' || currentPoint.tagId !== reference.tagId ||
          currentPoint.referenceRevision !== reference.referenceRevision) {
        throw new Error('点位绑定已更新');
      }
      if (!result?.data) throw new Error('历史数据响应为空');
      return { ...result.data, series: result.data.series ?? [] } as UnifiedTelemetryQueryResponseDto;
    }
    return this.queryHistory([point.tagId], preset, 'mock', signal);
  }

  async listScreens(signal?: AbortSignal): Promise<ScreenSummaryDto[]> {
    const screens = this.source === 'real'
      ? await listPlatformScreens(signal)
      : await (await this.primaryProvider()).listScreens(signal);
    if (!signal?.aborted) useEarlyWarningStore.getState().setScreens(screens);
    return screens;
  }

  async createScreen(input: {
    name: string;
    description?: string;
    plantName?: string;
    templateKey?: string;
  }): Promise<ScreenSummaryDto> {
    const created = await (await this.mockDataSource()).createScreen(input);
    useEarlyWarningStore.getState().upsertScreen(created);
    return created;
  }

  async updateScreen(
    id: string,
    patch: Partial<Pick<ScreenSummaryDto, 'name' | 'description' | 'plantName' | 'status'>>,
  ): Promise<ScreenSummaryDto> {
    const updated = await (await this.mockDataSource()).updateScreen(id, patch);
    useEarlyWarningStore.getState().upsertScreen(updated);
    return updated;
  }

  async deleteScreen(id: string): Promise<void> {
    await (await this.mockDataSource()).deleteScreen(id);
    useEarlyWarningStore.getState().removeScreen(id);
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

  async refreshDemoWarnings(unitId?: string, signal?: AbortSignal): Promise<WarningEventDto[]> {
    const warnings = await (await this.mockDataSource()).fetchWarnings(unitId);
    if (!signal?.aborted) useEarlyWarningStore.getState().setWarnings(warnings);
    return warnings;
  }

  async triggerHazard(equipCode?: string): Promise<WarningEventDto> {
    const provider = await this.primaryProvider();
    const triggered = await provider.triggerWarning(equipCode);
    const current = useEarlyWarningStore
      .getState()
      .warnings.filter((w) => w.id !== triggered.id);
    useEarlyWarningStore.getState().setWarnings([triggered, ...current]);
    return triggered;
  }

  async recoverHazard(): Promise<void> {
    const provider = await this.primaryProvider();
    await provider.recoverWarnings();
    const updated = useEarlyWarningStore.getState().warnings.map((w) =>
      w.status === 'active' ? { ...w, status: 'recovered' as const } : w,
    );
    useEarlyWarningStore.getState().setWarnings(updated);
  }

  async loadAgentRun(
    level: 'factory' | 'plant' | 'unit',
    unitId: string,
    warningActive: boolean,
  ): Promise<AgentRunDto> {
    const provider = await this.primaryProvider();
    const run = await provider.fetchAgentRun(level, unitId, warningActive);
    useEarlyWarningStore.getState().setAgentRun(run);
    return run;
  }

  async askAgent(prompt: string, unitId: string): Promise<AgentQaResponseDto> {
    const provider = await this.primaryProvider();
    return provider.askAgent(prompt, unitId);
  }
}

export const compositeDataProvider = new CompositeDataProvider();
