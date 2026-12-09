import type {
  AgentQaResponseDto,
  AgentRunDto,
  DataDomain,
  DomainSourceMode,
  EarlyWarningDataMode,
  HistoryRangePreset,
  IDataSourceProvider,
  KeyPointConfig,
  ScreenSummaryDto,
  UnifiedTelemetryQueryRequestDto,
  UnifiedTelemetryQueryResponseDto,
  WarningEventDto,
} from '@/contracts/data-source.contract';
import { realOpcProvider } from '@/providers/realOpcProvider';
import { listPlatformScreens, platformScreens, screenRequestError } from '@/providers/platformScreens';
import { hasMockBundle, rememberSourceMode } from '@/providers/runtimeConfig';
import { loadMockProvider, type MockProvider } from '@/providers/mockBridge';
import { useEarlyWarningStore } from '@/stores/earlyWarningStore';

const PRESET_MS: Record<HistoryRangePreset, number> = {
  '24h': 24 * 3600_000,
  '2h': 2 * 3600_000,
  '1h': 1 * 3600_000,
};

/** Logical identity used across the runtime point index and the point table. */
export function pointKeyIdentity(point: Pick<KeyPointConfig, 'equipCode' | 'pointKey'>): string {
  return `${point.equipCode.toLowerCase()}/${point.pointKey}`;
}

/**
 * Routes every data domain (screens catalog, OPC telemetry, hazards, agents)
 * to its configured source. Real domains use the real cockpit context; the
 * demo package is loaded lazily through the mock bridge and stays isolated
 * per screen session — same-numbered mock and real points never share cache.
 */
export class CompositeDataProvider {
  private activeStreamParams: { assetIds: number[]; tagIds: number[] } | null = null;
  private activeStopFn: (() => Promise<void>) | null = null;
  private activeOpcMode: DomainSourceMode | null = null;
  private sessionGeneration = 0;
  private opGeneration = 0;
  private warningGeneration = 0;
  private agentGeneration = 0;
  private screenGeneration = 0;
  private mockProvider: Promise<MockProvider> | null = null;

  constructor(
    private readonly providers: { real?: IDataSourceProvider; mock?: IDataSourceProvider } = {},
  ) {}

  private async providerFor(domain: DataDomain): Promise<IDataSourceProvider> {
    const mode = this.modeFor(domain);
    if (mode === 'real') return this.providers.real ?? realOpcProvider;
    if (!hasMockBundle) throw new Error('演示数据未包含在此产物中');
    return this.providers.mock ?? (this.mockProvider ??= loadMockProvider());
  }

  modeFor(domain: DataDomain): DomainSourceMode {
    return useEarlyWarningStore.getState().dataMode[domain];
  }

  getMode(): EarlyWarningDataMode {
    return { ...useEarlyWarningStore.getState().dataMode };
  }

  async mockControls(): Promise<MockProvider> {
    if (this.providers.mock) return this.providers.mock as MockProvider;
    if (!hasMockBundle) throw new Error('演示数据未包含在此产物中');
    return this.mockProvider ??= loadMockProvider();
  }

  setSourceMode(mode: DomainSourceMode): void {
    if (Object.values(this.getMode()).every((value) => value === mode)) return;
    rememberSourceMode(mode);

    const stop = this.activeStopFn;
    this.activeStopFn = null;
    this.activeStreamParams = null;
    this.activeOpcMode = null;
    this.opGeneration += 1;
    this.sessionGeneration += 1;
    this.screenGeneration += 1;
    this.warningGeneration += 1;
    this.agentGeneration += 1;
    useEarlyWarningStore.setState({
      dataMode: { screens: mode, opc: mode, warning: mode, agent: mode },
      screens: [],
      selectedEquipCode: null,
      tagsById: {},
      serverStatesById: {},
      transportStatus: 'disconnected',
      warnings: [],
      activeWarning: null,
      agentRun: null,
    });
    if (stop) void stop().catch(() => undefined);
  }

  setMode(partial: Partial<EarlyWarningDataMode>): void {
    const store = useEarlyWarningStore.getState();
    const prevOpc = store.dataMode.opc;

    for (const domain of ['screens', 'opc', 'warning', 'agent'] as DataDomain[]) {
      const next = partial[domain];
      if (next && next !== store.dataMode[domain]) {
        if (domain === 'opc') {
          useEarlyWarningStore.setState({ tagsById: {}, serverStatesById: {}, transportStatus: 'disconnected' });
        } else if (domain === 'warning') {
          this.warningGeneration += 1;
          store.setWarnings([]);
        } else {
          this.agentGeneration += 1;
          store.setAgentRun(null);
        }
        store.setDomainMode(domain, next);
      }
    }

    const nextOpc = useEarlyWarningStore.getState().dataMode.opc;
    if (nextOpc !== prevOpc && this.activeStreamParams) {
      const opGen = ++this.opGeneration;
      void this.restartOpcStream(nextOpc, this.activeStreamParams, opGen).catch(() => undefined);
    }
  }

  private async restartOpcStream(
    mode: DomainSourceMode,
    params: { assetIds: number[]; tagIds: number[] },
    expectedOpGen: number,
  ): Promise<void> {
    if (this.activeStopFn) {
      const prevStop = this.activeStopFn;
      this.activeStopFn = null;
      await prevStop().catch(() => undefined);
    }

    if (expectedOpGen !== this.opGeneration || this.activeStreamParams === null) {
      return;
    }

    const provider = await this.providerFor('opc');
    const store = useEarlyWarningStore.getState();

    const stopFn = await provider.subscribeOpc(
      params.assetIds,
      params.tagIds,
      (batch) => {
        if (expectedOpGen === this.opGeneration) useEarlyWarningStore.getState().applyOpcBatch(batch);
      },
      (status) => {
        if (expectedOpGen === this.opGeneration) useEarlyWarningStore.getState().setTransportStatus(status);
      },
    );

    if (
      expectedOpGen !== this.opGeneration ||
      this.activeStreamParams === null ||
      useEarlyWarningStore.getState().dataMode.opc !== mode
    ) {
      await stopFn().catch(() => undefined);
      return;
    }

    this.activeStopFn = stopFn;
    this.activeOpcMode = mode;
    store.setTransportStatus('connected');
  }

  async startOpcStream(assetIds: number[], tagIds: number[]): Promise<() => Promise<void>> {
    const sessionGen = ++this.sessionGeneration;
    const opGen = ++this.opGeneration;
    const params = { assetIds: [...assetIds], tagIds: [...tagIds] };
    this.activeStreamParams = params;

    const mode = this.modeFor('opc');
    await this.restartOpcStream(mode, params, opGen);

    return async () => {
      if (sessionGen !== this.sessionGeneration) {
        return;
      }
      this.opGeneration += 1;
      this.activeStreamParams = null;
      this.activeOpcMode = null;
      if (this.activeStopFn) {
        const stop = this.activeStopFn;
        this.activeStopFn = null;
        await stop();
      }
    };
  }

  async queryHistory(
    tagIds: number[],
    preset: HistoryRangePreset,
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
    const provider = await this.providerFor('opc');
    return provider.queryHistory(request);
  }

  /**
   * History for one logical point. Real mode resolves the scene/parameter
   * through the Early Warning runtime (server-side authorization and point
   * revision verification); demo mode queries the in-memory simulator.
   */
  async queryHistoryByPoint(point: KeyPointConfig, preset: HistoryRangePreset): Promise<UnifiedTelemetryQueryResponseDto> {
    const endTime = new Date();
    const from = new Date(endTime.getTime() - PRESET_MS[preset]);
    if (this.modeFor('opc') === 'real') {
      const state = useEarlyWarningStore.getState();
      const screenId = state.runtimeConfig?.screenId;
      const reference = state.pointIndex.get(pointKeyIdentity(point));
      const version = state.runtimeConfig?.activeVersion;
      if (!screenId || !version || reference?.bindingStatus !== 'bound' || !reference.referenceRevision) {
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
      });
      return result as UnifiedTelemetryQueryResponseDto;
    }
    return this.queryHistory([point.tagId], preset);
  }

  async listScreens(signal?: AbortSignal): Promise<ScreenSummaryDto[]> {
    const generation = this.screenGeneration;
    const screens = this.modeFor('screens') === 'real'
      ? await listPlatformScreens(signal)
      : await (await this.providerFor('screens')).listScreens(signal);
    if (!signal?.aborted && generation === this.screenGeneration) {
      useEarlyWarningStore.getState().setScreens(screens);
    }
    return screens;
  }

  async createScreen(input: {
    name: string;
    description?: string;
    plantName?: string;
    templateKey?: string;
  }): Promise<ScreenSummaryDto> {
    const generation = this.screenGeneration;
    let created: ScreenSummaryDto;
    if (this.modeFor('screens') === 'real') {
      const screen = await platformScreens().screens({
        name: input.name,
        description: input.description,
        rootAssetId: 0,
      });
      created = {
        id: screen.screen?.id ?? '',
        templateKey: screen.screen?.templateKey ?? input.templateKey ?? 'coal-to-olefins',
        name: screen.screen?.name ?? input.name,
        description: screen.screen?.description ?? '',
        plantName: input.plantName ?? '',
        zoneCount: 0,
        unitCount: 0,
        status: screen.screen?.activeVersion != null ? 'active' : 'standby',
        updatedAt: screen.screen?.updatedAt ?? new Date().toISOString(),
      };
    } else {
      created = await (await this.providerFor('screens')).createScreen(input);
    }
    if (generation === this.screenGeneration) useEarlyWarningStore.getState().upsertScreen(created);
    return created;
  }

  /** Screen edits remain a demo capability; the platform surface is read + create only. */
  async updateScreen(
    id: string,
    patch: Partial<Pick<ScreenSummaryDto, 'name' | 'description' | 'plantName' | 'status'>>,
  ): Promise<ScreenSummaryDto> {
    if (this.modeFor('screens') === 'real') {
      throw new Error(screenRequestError(new Error('conflict'), '平台驾驶舱信息请在平台端维护'));
    }
    const generation = this.screenGeneration;
    const updated = await (await this.providerFor('screens')).updateScreen(id, patch);
    if (generation === this.screenGeneration) useEarlyWarningStore.getState().upsertScreen(updated);
    return updated;
  }

  async deleteScreen(id: string): Promise<void> {
    if (this.modeFor('screens') === 'real') {
      throw new Error(screenRequestError(new Error('conflict'), '平台驾驶舱请在平台端维护'));
    }
    const generation = this.screenGeneration;
    await (await this.providerFor('screens')).deleteScreen(id);
    if (generation === this.screenGeneration) useEarlyWarningStore.getState().removeScreen(id);
  }

  async refreshWarnings(unitId?: string): Promise<WarningEventDto[]> {
    const generation = this.warningGeneration;
    const provider = await this.providerFor('warning');
    const warnings = await provider.fetchWarnings(unitId);
    if (this.warningGeneration === generation) useEarlyWarningStore.getState().setWarnings(warnings);
    return warnings;
  }

  async triggerHazard(equipCode?: string): Promise<WarningEventDto> {
    const provider = await this.providerFor('warning');
    const triggered = await provider.triggerWarning(equipCode);
    const current = useEarlyWarningStore
      .getState()
      .warnings.filter((w) => w.id !== triggered.id);
    useEarlyWarningStore.getState().setWarnings([triggered, ...current]);
    return triggered;
  }

  async recoverHazard(): Promise<void> {
    const provider = await this.providerFor('warning');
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
    const generation = this.agentGeneration;
    const provider = await this.providerFor('agent');
    const run = await provider.fetchAgentRun(level, unitId, warningActive);
    if (this.agentGeneration === generation) useEarlyWarningStore.getState().setAgentRun(run);
    return run;
  }

  async askAgent(prompt: string, unitId: string): Promise<AgentQaResponseDto> {
    const provider = await this.providerFor('agent');
    return provider.askAgent(prompt, unitId);
  }
}

export const compositeDataProvider = new CompositeDataProvider();
