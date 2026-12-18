import { create } from 'zustand';
import type {
  OpcBatchUpdate,
  OpcConnectionStateDto,
  RuntimeCardView,
  RuntimePointView,
  ScreenSummaryDto,
  SourceIssueView,
  TagValueDto,
} from '@/contracts/data-source.contract';
import type {
  GasificationUnitId,
  TwinFocusLevel,
  TwinViewMode,
} from '@/contracts/scene-controller.contract';
import type { HazardNotifyStatus } from '@/providers/hazardNotifications';
import { isOlderObservation } from '@/providers/opcObservation';

export function pointIdentity(sceneKey: string, parameterKey: string): string {
  return `${sceneKey.toLowerCase()}/${parameterKey}`;
}

const OPC_BAD_UNCERTAIN_MASK = 0xc0000000;

type CachedTag = TagValueDto & { serverDisconnected?: true };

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
  modelScenes?: Readonly<Record<string, string>>;
  sceneNames?: Readonly<Record<string, string>>;
  assetIds?: number[];
  sceneKeyByAssetId?: Readonly<Record<number, string>>;
  cards: RuntimeCardView[];
  points: RuntimePointView[];
  issues: SourceIssueView[];
}

export interface EarlyWarningState {
  screens: ScreenSummaryDto[];
  runtimeConfig: ScreenRuntimeState | null;
  pointIndex: Map<string, RuntimePointView>;
  tagsById: Record<number, CachedTag>;
  serverStatesById: Record<number, OpcConnectionStateDto>;
  transportStatus: 'connected' | 'reconnecting' | 'disconnected';
  /** Live hazard channel only; a degraded channel leaves the OPC transport and the reads untouched. */
  hazardNotifyStatus: HazardNotifyStatus;
  selectedUnit: GasificationUnitId;
  focusLevel: TwinFocusLevel;
  viewMode: TwinViewMode;
  selectedEquipCode: string | null;

  setFocusLevel: (level: TwinFocusLevel) => void;
  setSelectedUnit: (unitId: GasificationUnitId) => void;
  setViewMode: (mode: TwinViewMode) => void;
  setSelectedEquipCode: (code: string | null) => void;
  applyOpcBatch: (batch: OpcBatchUpdate) => void;
  invalidateOpcSource: () => void;
  setTransportStatus: (status: 'connected' | 'reconnecting' | 'disconnected') => void;
  setHazardNotifyStatus: (status: HazardNotifyStatus) => void;
  setScreens: (screens: ScreenSummaryDto[]) => void;
  setRuntimeConfig: (runtime: ScreenRuntimeState | null) => void;
  resolveTagHealth: (tagId: number, configuredServerId?: number) => TagHealthResolution;
}

export const useEarlyWarningStore = create<EarlyWarningState>((set, get) => ({
  screens: [],
  runtimeConfig: null,
  pointIndex: new Map<string, RuntimePointView>(),
  tagsById: {},
  serverStatesById: {},
  transportStatus: 'disconnected',
  hazardNotifyStatus: 'unavailable',
  selectedUnit: 'gas',
  focusLevel: 'factory',
  viewMode: '3d',
  selectedEquipCode: null,

  setFocusLevel: (focusLevel) => set((state) => state.focusLevel === focusLevel
    ? state : { focusLevel, selectedEquipCode: null }),

  setSelectedUnit: (selectedUnit) => set((state) => state.selectedUnit === selectedUnit
    ? state : { selectedUnit, selectedEquipCode: null }),

  setViewMode: (viewMode) => set({ viewMode }),

  setSelectedEquipCode: (selectedEquipCode) => set({ selectedEquipCode }),

  applyOpcBatch: (batch) =>
    set((state) => {
      const tags = { ...state.tagsById };
      for (const tag of batch.tags) {
        const prior = tags[tag.tagId];
        if (isOlderObservation(prior, tag)) continue;
        if (prior?.serverDisconnected && prior.source?.gatewayInstanceId === tag.source?.gatewayInstanceId &&
            prior.source?.generation === tag.source?.generation && prior.telemetrySequence === tag.telemetrySequence) continue;
        tags[tag.tagId] = tag;
      }
      const servers = { ...state.serverStatesById };
      for (const server of batch.connectionStates) servers[server.serverId] = server;
      // A connection becoming healthy cannot revive values read before its loss.
      // Keep this distinct from a browser reconnect, which may legitimately
      // replay the same still-current observation from the Gateway.
      const disconnected = new Set(batch.connectionStates.filter((server) => !server.isConnected).map((server) => server.serverId));
      if (disconnected.size > 0) {
        for (const tag of Object.values(tags)) {
          if (tag.source && disconnected.has(tag.source.serverId)) {
            tags[tag.tagId] = { ...tag, serverDisconnected: true };
          }
        }
      }
      return { tagsById: tags, serverStatesById: servers };
    }),

  invalidateOpcSource: () => set((state) => {
    return { tagsById: Object.fromEntries(Object.entries(state.tagsById).map(([id, tag]) => [id, { ...tag, sourceInvalidated: true }])) };
  }),

  setTransportStatus: (transportStatus) => set({ transportStatus }),

  setHazardNotifyStatus: (hazardNotifyStatus) => set({ hazardNotifyStatus }),

  setScreens: (screens) => set({ screens }),

  setRuntimeConfig: (runtime) =>
    set((state) => {
      const pointIndex = new Map((runtime?.points ?? []).map((point) => [
        pointIdentity(point.sceneKey, point.parameterKey), point,
      ]));
      const retainedTagIds = new Set<number>();
      if (runtime?.screenId === state.runtimeConfig?.screenId) {
        for (const [key, next] of pointIndex) {
          const prior = state.pointIndex.get(key);
          if (next.tagId != null && prior?.tagId === next.tagId &&
              prior.referenceRevision === next.referenceRevision) {
            retainedTagIds.add(next.tagId);
          }
        }
      }
      const keep = (tags: Record<number, CachedTag>, ids: Set<number>) =>
        Object.fromEntries(Object.entries(tags).filter(([id]) => ids.has(Number(id))));
      const selected = state.selectedEquipCode;
      const keepSelection = selected && runtime && runtime.screenId === state.runtimeConfig?.screenId &&
        runtime.modelScenes?.[selected] === state.runtimeConfig.modelScenes?.[selected];
      return {
        runtimeConfig: runtime, pointIndex, selectedEquipCode: keepSelection ? selected : null,
        tagsById: keep(state.tagsById, retainedTagIds),
      };
    }),

  resolveTagHealth: (tagId, configuredServerId) => {
    const { tagsById, serverStatesById } = get();
    const tag = tagsById[tagId];
    if (tag?.source && configuredServerId != null && tag.source.serverId !== configuredServerId) {
      return { isHealthy: false, reason: '点位来源已变更' };
    }
    const serverId = tag?.source?.serverId ?? configuredServerId ?? 0;
    const serverState = serverStatesById[serverId];
    if (serverState && serverState.isConnected === false) {
      return {
        tag,
        serverState,
        isHealthy: false,
        reason: serverState.errorMessage || `OPC Server ${serverId} disconnected`,
      };
    }

    if (!tag || tag.serverDisconnected) return { serverState, isHealthy: false, reason: '等待读数' };
    if (tag.sourceInvalidated) return { tag, serverState, isHealthy: false, reason: '链路已断开' };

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
