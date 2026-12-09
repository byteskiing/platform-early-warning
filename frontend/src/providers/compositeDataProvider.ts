import type {
  AgentQaResponseDto,
  AgentRunDto,
  DataDomain,
  DomainSourceMode,
  EarlyWarningDataMode,
  HistoryRangePreset,
  IDataSourceProvider,
  ScreenSummaryDto,
  UnifiedTelemetryQueryResponseDto,
  WarningEventDto,
} from '@/contracts/data-source.contract';
import { mockDataProvider } from '@/providers/mockDataProvider';
import { realOpcProvider } from '@/providers/realOpcProvider';
import { useEarlyWarningStore } from '@/stores/earlyWarningStore';

const PRESET_MS: Record<HistoryRangePreset, number> = {
  '24h': 24 * 3600_000,
  '2h': 2 * 3600_000,
  '1h': 1 * 3600_000,
};

export class CompositeDataProvider {
  private activeStreamParams: { assetIds: number[]; tagIds: number[] } | null = null;
  private activeStopFn: (() => Promise<void>) | null = null;
  private activeOpcMode: DomainSourceMode | null = null;
  private sessionGeneration = 0;
  private opGeneration = 0;
  private warningGeneration = 0;
  private agentGeneration = 0;

  constructor(
    private readonly providers: Record<DomainSourceMode, IDataSourceProvider> = {
      mock: mockDataProvider,
      real: realOpcProvider,
    },
  ) {}

  getMode(): EarlyWarningDataMode {
    return { ...useEarlyWarningStore.getState().dataMode };
  }

  setMode(partial: Partial<EarlyWarningDataMode>): void {
    const store = useEarlyWarningStore.getState();
    const prevOpc = store.dataMode.opc;

    for (const domain of ['opc', 'warning', 'agent'] as DataDomain[]) {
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

  private getProviderFor(domain: DataDomain): IDataSourceProvider {
    const mode = useEarlyWarningStore.getState().dataMode[domain];
    return this.providers[mode];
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

    const provider = this.providers[mode];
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

    const mode = useEarlyWarningStore.getState().dataMode.opc;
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
    return this.getProviderFor('opc').queryHistory({
      tagIds,
      startTimeUtc: startTime.toISOString(),
      endTimeUtc: endTime.toISOString(),
      sourcePreference: 'LivePreferred',
      samplingMode: 'Raw',
    });
  }

  async listScreens(): Promise<ScreenSummaryDto[]> {
    const screens = await mockDataProvider.listScreens();
    useEarlyWarningStore.getState().setScreens(screens);
    return screens;
  }

  async createScreen(input: {
    name: string;
    description?: string;
    plantName?: string;
    templateKey?: string;
  }): Promise<ScreenSummaryDto> {
    const created = await mockDataProvider.createScreen(input);
    useEarlyWarningStore.getState().upsertScreen(created);
    return created;
  }

  async updateScreen(
    id: string,
    patch: Partial<Pick<ScreenSummaryDto, 'name' | 'description' | 'plantName' | 'status'>>,
  ): Promise<ScreenSummaryDto> {
    const updated = await mockDataProvider.updateScreen(id, patch);
    useEarlyWarningStore.getState().upsertScreen(updated);
    return updated;
  }

  async deleteScreen(id: string): Promise<void> {
    await mockDataProvider.deleteScreen(id);
    useEarlyWarningStore.getState().removeScreen(id);
  }

  async refreshWarnings(unitId?: string): Promise<WarningEventDto[]> {
    const generation = this.warningGeneration;
    const warnings = await this.getProviderFor('warning').fetchWarnings(unitId);
    if (this.warningGeneration === generation) useEarlyWarningStore.getState().setWarnings(warnings);
    return warnings;
  }

  async triggerHazard(equipCode?: string): Promise<WarningEventDto> {
    const triggered = await this.getProviderFor('warning').triggerWarning(equipCode);
    const current = useEarlyWarningStore
      .getState()
      .warnings.filter((w) => w.id !== triggered.id);
    useEarlyWarningStore.getState().setWarnings([triggered, ...current]);
    return triggered;
  }

  async recoverHazard(): Promise<void> {
    await this.getProviderFor('warning').recoverWarnings();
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
    const run = await this.getProviderFor('agent').fetchAgentRun(level, unitId, warningActive);
    if (this.agentGeneration === generation) useEarlyWarningStore.getState().setAgentRun(run);
    return run;
  }

  async askAgent(prompt: string, unitId: string): Promise<AgentQaResponseDto> {
    return this.getProviderFor('agent').askAgent(prompt, unitId);
  }
}

export const compositeDataProvider = new CompositeDataProvider();
