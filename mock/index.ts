import type {
  AgentQaResponseDto,
  AgentRunDto,
  HistoryRangePreset,
  IDataSourceProvider,
  OpcBatchUpdate,
  ScreenSummaryDto,
  UnifiedTelemetryQueryRequestDto,
  UnifiedTelemetryQueryResponseDto,
  WarningEventDto,
} from '../frontend/src/contracts/data-source.contract';
import { createFaultInjector } from './faultInjector';
import { buildMockRuntimeConfig, type MockRuntimeConfig } from './mockPoints';
import { createOpcSimulator } from './opcSimulator';
import { ACTIVE_OXYGEN_WARNING, buildAgentQaResponse, buildAgentRun, createScreenStore, HISTORICAL_WARNINGS } from './seedData';

const PRESET_MS: Record<HistoryRangePreset, number> = {
  '24h': 24 * 3600_000,
  '2h': 2 * 3600_000,
  '1h': 1 * 3600_000,
};

/**
 * The in-browser demo provider. Everything the old 8299 Node service offered
 * — simulated telemetry, history, hazards, agents, screens, and fault
 * injection — runs in memory here, so the standalone frontend and the IIS
 * demo build need no extra process. All consumers see the 演示数据 marker the
 * cockpit renders in mock mode.
 */
export function createMockDataProvider(): IDataSourceProvider & MockControls {
  const faults = createFaultInjector();
  const simulator = createOpcSimulator(faults);
  const screens = createScreenStore();
  let warningActive = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let pushBatch: ((update: OpcBatchUpdate) => void) | null = null;
  let transport: ((status: 'connected' | 'reconnecting' | 'disconnected', error?: string) => void) | null = null;

  return {
    kind: 'mock',

    async subscribeOpc(_assetIds, _tagIds, onBatch, onTransportStatus) {
      pushBatch = onBatch;
      transport = onTransportStatus ?? null;
      // Initial snapshot, then the 1 s waveform the old simulator used.
      const initial = simulator.getSnapshot();
      onBatch({ tags: initial.values, connectionStates: initial.connectionStates, receivedAt: Date.now() });
      transport?.('connected');
      timer = setInterval(() => {
        const values = simulator.tick();
        if (values.length > 0) {
          onBatch({ tags: values, connectionStates: [], receivedAt: Date.now() });
        }
      }, 1000);
      return async () => {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        pushBatch = null;
        transport = null;
        onTransportStatus?.('disconnected');
      };
    },

    async queryHistory(request) {
      return simulator.queryHistory(request) as UnifiedTelemetryQueryResponseDto;
    },

    async fetchWarnings(): Promise<WarningEventDto[]> {
      const list = warningActive ? [ACTIVE_OXYGEN_WARNING, ...HISTORICAL_WARNINGS] : [...HISTORICAL_WARNINGS];
      return list.map((item) => ({ ...item })) as WarningEventDto[];
    },

    async triggerWarning(): Promise<WarningEventDto> {
      warningActive = true;
      simulator.setWarningActive(true);
      return { ...ACTIVE_OXYGEN_WARNING } as WarningEventDto;
    },

    async recoverWarnings(): Promise<void> {
      warningActive = false;
      simulator.setWarningActive(false);
    },

    async fetchAgentRun(level, unitId, warningActiveFlag): Promise<AgentRunDto> {
      return buildAgentRun(level, unitId, warningActiveFlag || warningActive) as AgentRunDto;
    },

    async askAgent(prompt, unitId): Promise<AgentQaResponseDto> {
      const oxygen = simulator.getTag(1001);
      return buildAgentQaResponse(prompt, unitId, warningActive, oxygen?.value) as AgentQaResponseDto;
    },

    async listScreens(signal?: AbortSignal): Promise<ScreenSummaryDto[]> {
      signal?.throwIfAborted();
      return screens.list() as ScreenSummaryDto[];
    },

    async createScreen(input): Promise<ScreenSummaryDto> {
      return screens.create(input) as ScreenSummaryDto;
    },

    async updateScreen(id, patch): Promise<ScreenSummaryDto> {
      const updated = screens.update(id, patch);
      if (!updated) throw new Error('演示驾驶舱不存在');
      return updated as ScreenSummaryDto;
    },

    async deleteScreen(id): Promise<void> {
      screens.remove(id);
    },

    // ---- demo fault injection (browser-side replacement for the 8299 endpoints) ----

    injectTagQuality(tagId, quality, value) {
      const updated = simulator.applyTagFault(tagId, quality, value);
      if (updated && pushBatch) {
        pushBatch({ tags: [updated], connectionStates: [], receivedAt: Date.now() });
      }
    },

    injectServerDisconnect(serverId, connected, errorMessage) {
      const state = faults.setServerDisconnect(serverId, connected, errorMessage);
      if (pushBatch) {
        pushBatch({ tags: [], connectionStates: [state], receivedAt: Date.now() });
      }
      transport?.(connected ? 'connected' : 'disconnected', state.errorMessage ?? undefined);
    },

    resetFaults() {
      const { recoveredServers, restoredTags } = simulator.resetFaults();
      if (pushBatch) {
        pushBatch({ tags: restoredTags, connectionStates: recoveredServers, receivedAt: Date.now() });
      }
      transport?.('connected');
    },

    getRuntimeConfig(screen): MockRuntimeConfig {
      return buildMockRuntimeConfig(screen);
    },

    isWarningActive() {
      return warningActive;
    },
  };
}

export interface MockControls {
  injectTagQuality(tagId: number, quality: 'Bad' | 'Uncertain' | 'Good', value?: number | null): void;
  injectServerDisconnect(serverId: number, connected: boolean, errorMessage?: string): void;
  resetFaults(): void;
  getRuntimeConfig(screen: Pick<ScreenSummaryDto, 'id' | 'name'>): MockRuntimeConfig;
  isWarningActive(): boolean;
}
