import { create } from 'zustand';
import type {
  AgentRunDto,
  DataDomain,
  DomainSourceMode,
  EarlyWarningDataMode,
  OpcBatchUpdate,
  OpcConnectionStateDto,
  RuntimeCardView,
  RuntimePointView,
  ScreenSummaryDto,
  SourceIssueView,
  TagValueDto,
  WarningEventDto,
} from '@/contracts/data-source.contract';
import type {
  GasificationUnitId,
  TwinFocusLevel,
  TwinViewMode,
} from '@/contracts/scene-controller.contract';
import { resolveTagServerId } from '@/screens/coal-to-olefins/points';
import { initialSourceMode } from '@/providers/runtimeConfig';

const OPC_BAD_UNCERTAIN_MASK = 0xc0000000;

const DEFAULT_MODE = initialSourceMode();

export interface TagHealthResolution {
  tag?: TagValueDto;
  serverState?: OpcConnectionStateDto;
  isHealthy: boolean;
  reason?: string;
}

/** Mirrors EarlyWarning.Application.RuntimeConfiguration as consumed by the cockpit. */
export interface ScreenRuntimeState {
  screenId: string;
  name: string;
  activeVersion?: number;
  templateRevision: string;
  bindingRevision?: string;
  cards: RuntimeCardView[];
  points: RuntimePointView[];
  issues: SourceIssueView[];
}

export interface EarlyWarningState {
  dataMode: EarlyWarningDataMode;
  screens: ScreenSummaryDto[];
  runtimeConfig: ScreenRuntimeState | null;
  pointIndex: Map<string, RuntimePointView>;
  tagsById: Record<number, TagValueDto>;
  serverStatesById: Record<number, OpcConnectionStateDto>;
  transportStatus: 'connected' | 'reconnecting' | 'disconnected';
  warnings: WarningEventDto[];
  activeWarning: WarningEventDto | null;
  agentRun: AgentRunDto | null;
  selectedUnit: GasificationUnitId;
  focusLevel: TwinFocusLevel;
  viewMode: TwinViewMode;
  selectedEquipCode: string | null;

  setDomainMode: (domain: DataDomain, mode: DomainSourceMode) => void;
  setFocusLevel: (level: TwinFocusLevel) => void;
  setSelectedUnit: (unitId: GasificationUnitId) => void;
  setViewMode: (mode: TwinViewMode) => void;
  setSelectedEquipCode: (code: string | null) => void;
  applyOpcBatch: (batch: OpcBatchUpdate) => void;
  setTransportStatus: (status: 'connected' | 'reconnecting' | 'disconnected') => void;
  setWarnings: (warnings: WarningEventDto[]) => void;
  setAgentRun: (run: AgentRunDto | null) => void;
  setScreens: (screens: ScreenSummaryDto[]) => void;
  setRuntimeConfig: (runtime: ScreenRuntimeState | null) => void;
  upsertScreen: (screen: ScreenSummaryDto) => void;
  removeScreen: (id: string) => void;
  resolveTagHealth: (tagId: number, configuredServerId?: number) => TagHealthResolution;
}

export { resolveTagServerId };

export const useEarlyWarningStore = create<EarlyWarningState>((set, get) => ({
  dataMode: {
    screens: DEFAULT_MODE,
    opc: DEFAULT_MODE,
    warning: DEFAULT_MODE,
    agent: DEFAULT_MODE,
  },
  screens: [],
  runtimeConfig: null,
  pointIndex: new Map<string, RuntimePointView>(),
  tagsById: {},
  serverStatesById: {},
  transportStatus: 'disconnected',
  warnings: [],
  activeWarning: null,
  agentRun: null,
  selectedUnit: 'gas',
  focusLevel: 'factory',
  viewMode: '3d',
  selectedEquipCode: null,

  setDomainMode: (domain, mode) =>
    set((state) => ({
      dataMode: {
        ...state.dataMode,
        [domain]: mode,
      },
    })),

  setFocusLevel: (focusLevel) => set({ focusLevel }),

  setSelectedUnit: (selectedUnit) => set({ selectedUnit }),

  setViewMode: (viewMode) => set({ viewMode }),

  setSelectedEquipCode: (selectedEquipCode) => set({ selectedEquipCode }),

  applyOpcBatch: (batch) =>
    set((state) => {
      const nextTags = batch.tags.length > 0 ? { ...state.tagsById } : state.tagsById;
      for (const tag of batch.tags) {
        nextTags[tag.tagId] = tag;
      }

      const nextServers =
        batch.connectionStates.length > 0
          ? { ...state.serverStatesById }
          : state.serverStatesById;
      for (const server of batch.connectionStates) {
        nextServers[server.serverId] = server;
      }

      return {
        tagsById: nextTags,
        serverStatesById: nextServers,
      };
    }),

  setTransportStatus: (transportStatus) => set({ transportStatus }),

  setWarnings: (warnings) =>
    set({
      warnings,
      activeWarning: warnings.find((w) => w.status === 'active') ?? null,
    }),

  setAgentRun: (agentRun) => set({ agentRun }),

  setScreens: (screens) => set({ screens }),

  setRuntimeConfig: (runtime) =>
    set({
      runtimeConfig: runtime,
      // A new runtime version invalidates stale per-point values and history
      // caches; the runtime hook restarts the OPC subscription afterwards.
      pointIndex: new Map(
        (runtime?.points ?? []).map((point) => [
          `${point.sceneKey.toLowerCase()}/${point.parameterKey}`,
          point,
        ]),
      ),
      tagsById: {},
      serverStatesById: {},
    }),

  upsertScreen: (screen) =>
    set((state) => {
      const exists = state.screens.some((item) => item.id === screen.id);
      return {
        screens: exists
          ? state.screens.map((item) => (item.id === screen.id ? screen : item))
          : [screen, ...state.screens],
      };
    }),

  removeScreen: (id) =>
    set((state) => ({
      screens: state.screens.filter((item) => item.id !== id),
    })),

  resolveTagHealth: (tagId, configuredServerId) => {
    const { tagsById, serverStatesById } = get();
    const tag = tagsById[tagId];
    if (!tag) {
      return { isHealthy: false, reason: 'No telemetry received' };
    }

    const serverId = tag.source?.serverId ?? configuredServerId ?? resolveTagServerId(tag);
    const serverState = serverStatesById[serverId];
    if (serverState && serverState.isConnected === false) {
      return {
        tag,
        serverState,
        isHealthy: false,
        reason: serverState.errorMessage || `OPC Server ${serverId} disconnected`,
      };
    }

    const hasBadOrUncertainStatus = ((tag.statusCode >>> 0) & OPC_BAD_UNCERTAIN_MASK) !== 0;
    if (tag.quality !== 'Good' || hasBadOrUncertainStatus) {
      return {
        tag,
        serverState,
        isHealthy: false,
        reason: `Quality ${tag.quality} (0x${(tag.statusCode >>> 0).toString(16).padStart(8, '0')})`,
      };
    }

    return {
      tag,
      serverState,
      isHealthy: true,
    };
  },
}));
