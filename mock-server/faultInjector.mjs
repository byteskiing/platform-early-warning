import { SEED_SERVERS } from './seedData.mjs';

export const STATUS_CODE_BY_QUALITY = {
  Good: 0x00000000,
  Uncertain: 0x40000000,
  Bad: 0x80000000,
};

export function createFaultInjector() {
  const tagFaults = new Map();
  const serverStates = new Map(
    SEED_SERVERS.map((s) => [
      s.serverId,
      {
        serverId: s.serverId,
        serverName: s.serverName,
        isConnected: s.isConnected,
        errorMessage: s.errorMessage,
        timestamp: new Date().toISOString(),
      },
    ]),
  );

  return {
    setTagQuality(tagId, quality, value) {
      const normalized = quality === 'Bad' || quality === 'Uncertain' ? quality : 'Good';
      if (normalized === 'Good' && value === undefined) {
        tagFaults.delete(tagId);
      } else {
        tagFaults.set(tagId, {
          tagId,
          quality: normalized,
          statusCode: STATUS_CODE_BY_QUALITY[normalized],
          hasValueOverride: value !== undefined,
          value,
          updatedAt: new Date().toISOString(),
        });
      }
      return {
        tagId,
        quality: normalized,
        statusCode: STATUS_CODE_BY_QUALITY[normalized],
      };
    },

    getTagFault(tagId) {
      return tagFaults.get(tagId) || null;
    },

    setServerDisconnect(serverId, connected, errorMessage) {
      const existing = serverStates.get(serverId) || {
        serverId,
        serverName: `CTO-OPC-Server-${serverId}`,
        isConnected: true,
        errorMessage: null,
        timestamp: new Date().toISOString(),
      };
      const isConnected = Boolean(connected);
      const next = {
        ...existing,
        isConnected,
        errorMessage: isConnected ? null : errorMessage || 'OPC Server connection lost (injected fault)',
        timestamp: new Date().toISOString(),
      };
      serverStates.set(serverId, next);
      return { ...next };
    },

    isServerConnected(serverId) {
      const state = serverStates.get(serverId);
      return state ? state.isConnected : true;
    },

    getServerStates() {
      return Array.from(serverStates.values()).map((s) => ({ ...s }));
    },

    reset() {
      const recoveredServers = [];
      const clearedTagIds = Array.from(tagFaults.keys());
      tagFaults.clear();

      for (const seed of SEED_SERVERS) {
        const prev = serverStates.get(seed.serverId);
        const next = {
          serverId: seed.serverId,
          serverName: seed.serverName,
          isConnected: true,
          errorMessage: null,
          timestamp: new Date().toISOString(),
        };
        serverStates.set(seed.serverId, next);
        if (!prev || !prev.isConnected) {
          recoveredServers.push({ ...next });
        }
      }
      return { recoveredServers, clearedTagIds };
    },

    getState() {
      return {
        tagFaults: Array.from(tagFaults.values()),
        serverStates: this.getServerStates(),
      };
    },
  };
}
