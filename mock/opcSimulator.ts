import { GATEWAY_INSTANCE_ID, SEED_KEY_POINTS } from './seedData';
import { STATUS_CODE_BY_QUALITY } from './faultInjector';

function foldStatusCode(statusCode32) {
  return (((statusCode32 >>> 0) & 0xc0000000) >>> 16) | ((statusCode32 >>> 0) & 0x3fff);
}

export function createOpcSimulator(faultInjector) {
  const tagsById = new Map();
  const pointsById = new Map(SEED_KEY_POINTS.map((p) => [p.tagId, p]));
  let sequence = 1;
  let warningActive = false;
  let tickCount = 0;

  const buildTagValue = (point, value, quality, statusCode, nowIso, generation = 1) => ({
    tagId: point.tagId,
    address: point.address,
    value,
    telemetrySequence: sequence++,
    source: {
      gatewayInstanceId: GATEWAY_INSTANCE_ID,
      serverId: point.serverId,
      address: point.address,
      generation,
    },
    sourceInvalidated: false,
    statusCode,
    quality,
    sourceTimestamp: nowIso,
    serverTimestamp: nowIso,
    assetId: point.assetId,
    assetCode: point.assetCode,
  });

  const nowIso = new Date().toISOString();
  for (const point of SEED_KEY_POINTS) {
    tagsById.set(
      point.tagId,
      buildTagValue(point, point.nominal, 'Good', STATUS_CODE_BY_QUALITY.Good, nowIso),
    );
  }

  function computeSimulatedValue(point, phase) {
    if (point.tagId === 1001 && warningActive) {
      return Number((422.0 + Math.sin(phase) * 0.25).toFixed(2));
    }
    const wave = Math.sin(phase + point.tagId * 0.37) * point.jitter;
    const raw = point.nominal + wave;
    return point.nominal >= 1000 ? Math.round(raw) : Number(raw.toFixed(2));
  }

  return {
    isWarningActive() {
      return warningActive;
    },

    setWarningActive(active) {
      warningActive = Boolean(active);
      const point = pointsById.get(1001);
      if (!point) return null;
      const fault = faultInjector.getTagFault(1001);
      const val = fault?.hasValueOverride
        ? fault.value
        : warningActive
          ? 422.0
          : point.nominal;
      const quality = fault ? fault.quality : 'Good';
      const statusCode = fault ? fault.statusCode : STATUS_CODE_BY_QUALITY.Good;
      const updated = buildTagValue(point, val, quality, statusCode, new Date().toISOString());
      tagsById.set(1001, updated);
      return updated;
    },

    tick() {
      tickCount += 1;
      const phase = tickCount * 0.28;
      const timestamp = new Date().toISOString();
      const changed = [];

      for (const point of SEED_KEY_POINTS) {
        // Strict single-OPC-Server fault isolation: disconnected server freezes its tags
        // while healthy servers continue emitting fresh telemetry.
        if (!faultInjector.isServerConnected(point.serverId)) {
          continue;
        }
        const fault = faultInjector.getTagFault(point.tagId);
        const quality = fault ? fault.quality : 'Good';
        const statusCode = fault ? fault.statusCode : STATUS_CODE_BY_QUALITY.Good;
        const val = fault?.hasValueOverride
          ? fault.value
          : quality === 'Bad'
            ? tagsById.get(point.tagId)?.value ?? null
            : computeSimulatedValue(point, phase);

        const next = buildTagValue(point, val, quality, statusCode, timestamp);
        tagsById.set(point.tagId, next);
        changed.push(next);
      }

      return changed;
    },

    applyTagFault(tagId, quality, value) {
      const res = faultInjector.setTagQuality(tagId, quality, value);
      const point = pointsById.get(tagId);
      if (!point) return null;
      const prev = tagsById.get(tagId);
      const nextVal = value !== undefined ? value : prev?.value ?? point.nominal;
      const updated = buildTagValue(
        point,
        nextVal,
        res.quality,
        res.statusCode,
        new Date().toISOString(),
      );
      tagsById.set(tagId, updated);
      return updated;
    },

    resetFaults() {
      const { recoveredServers, clearedTagIds } = faultInjector.reset();
      const timestamp = new Date().toISOString();
      const restoredTags = [];

      for (const tagId of clearedTagIds) {
        const point = pointsById.get(tagId);
        if (!point) continue;
        const val = tagId === 1001 && warningActive ? 422.0 : point.nominal;
        const updated = buildTagValue(point, val, 'Good', STATUS_CODE_BY_QUALITY.Good, timestamp);
        tagsById.set(tagId, updated);
        restoredTags.push(updated);
      }

      return { recoveredServers, restoredTags };
    },

    getTag(tagId) {
      return tagsById.get(tagId) || null;
    },

    getSnapshot(filter: { assetIds?: number[]; tagIds?: number[]; scoped?: boolean } = {}) {
      const { assetIds, tagIds, scoped } = filter;
      const hasAssetScope = Array.isArray(assetIds);
      const hasTagScope = Array.isArray(tagIds);
      let values = Array.from(tagsById.values());

      if (scoped || hasAssetScope || hasTagScope) {
        const tagSet = new Set(hasTagScope ? tagIds : []);
        const assetSet = new Set(hasAssetScope ? assetIds : []);
        values = values.filter((v) => tagSet.has(v.tagId) || assetSet.has(v.assetId));
      }

      return {
        generatedAt: new Date().toISOString(),
        values,
        connectionStates: faultInjector.getServerStates(),
        gatewayInstanceId: GATEWAY_INSTANCE_ID,
      };
    },

    queryHistory(request) {
      const requestedTagIds = Array.isArray(request?.tagIds) ? request.tagIds : [];
      const nowMs = Date.now();
      const startMs = request?.startTimeUtc ? Date.parse(request.startTimeUtc) : nowMs - 2 * 3600_000;
      const endMs = request?.endTimeUtc ? Date.parse(request.endTimeUtc) : nowMs;
      const safeStart = Number.isFinite(startMs) ? startMs : nowMs - 2 * 3600_000;
      const safeEnd = Number.isFinite(endMs) && endMs > safeStart ? endMs : safeStart + 3600_000;
      const durationMs = safeEnd - safeStart;
      // 1h -> 30 points, 2h -> 36 points, 24h -> 48 points
      const pointCount = durationMs >= 12 * 3600_000 ? 48 : durationMs >= 2 * 3600_000 ? 36 : 30;
      const stepMs = Math.max(1000, Math.floor(durationMs / Math.max(1, pointCount - 1)));

      const series = requestedTagIds.map((tagId) => {
        const point = pointsById.get(tagId);
        const currentTag = tagsById.get(tagId);
        const base = point ? point.nominal : 100;
        const jitter = point ? point.jitter : 0.5;
        const currentFault = faultInjector.getTagFault(tagId);
        const currentFolded = foldStatusCode(currentFault ? currentFault.statusCode : 0);

        const points = [];
        for (let i = 0; i < pointCount; i++) {
          const ts = i === pointCount - 1 ? safeEnd : safeStart + i * stepMs;
          let value = base + Math.sin(i * 0.45 + tagId * 0.2) * jitter * 1.4;
          if (tagId === 1001 && warningActive && i >= pointCount - 6) {
            const ramp = (i - (pointCount - 7)) / 6;
            value = 411.8 + ramp * (422.0 - 411.8);
          } else if (i === pointCount - 1 && typeof currentTag?.value === 'number') {
            value = currentTag.value;
          }
          const rounded = base >= 1000 ? Math.round(value) : Number(value.toFixed(2));
          const isLast = i === pointCount - 1;
          const ptStatus = isLast ? currentFolded : 0;
          points.push({
            timestampUnixMs: ts,
            value: rounded,
            statusCode: ptStatus,
            isGood: (ptStatus & 0xc000) === 0,
          });
        }

        return {
          tagId,
          points,
          coverage: {
            actualStartUtc: new Date(points[0]?.timestampUnixMs ?? safeStart).toISOString(),
            actualEndUtc: new Date(points[points.length - 1]?.timestampUnixMs ?? safeEnd).toISOString(),
            pointCount: points.length,
            isComplete: true,
            source: 'MockRingBuffer',
          },
        };
      });

      return {
        resolvedSource: request?.sourcePreference || 'LivePreferred',
        resolvedProvider: 'MockRingBuffer',
        fallbackReason: null,
        requestedStartUtc: new Date(safeStart).toISOString(),
        requestedEndUtc: new Date(safeEnd).toISOString(),
        series,
      };
    },
  };
}
