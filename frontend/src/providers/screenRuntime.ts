import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { KeyPointConfig, RuntimePointStatus, ScreenSummaryDto } from '@/contracts/data-source.contract';
import { pointKeyIdentity } from '@/providers/compositeDataProvider';
import { screenRequestError } from '@/providers/platformScreens';
import { platformScreens } from '@/providers/platformScreens';
import { compositeDataProvider } from '@/providers/compositeDataProvider';
import { initialSourceMode } from '@/providers/runtimeConfig';
import { useEarlyWarningStore, type ScreenRuntimeState } from '@/stores/earlyWarningStore';

export interface ScreenRuntimeView {
  status: 'loading' | 'ready' | 'unavailable';
  runtime: ScreenRuntimeState | null;
  error?: string;
  /** Applies the resolved bindings onto the point table for the cockpit. */
  applyToPoints(points: KeyPointConfig[]): KeyPointConfig[];
}

export const CONFIG_REFRESH_INTERVAL_MS = 30_000;

/**
 * Loads the running screen configuration and keeps it fresh: visible screens
 * refresh every 30 seconds and on window focus, plus an immediate refresh
 * after a successful binding apply. When the binding revision moves, the OPC
 * subscription is restarted for exactly the newly bound tag set and the old
 * per-point cache is dropped, so late frames of a retired tag cannot reach
 * the current view.
 */
export function useScreenRuntime(screen: Pick<ScreenSummaryDto, 'id' | 'name'> | null): ScreenRuntimeView {
  const runtime = useEarlyWarningStore((state) => state.runtimeConfig);
  const setRuntimeConfig = useEarlyWarningStore((state) => state.setRuntimeConfig);
  const demo = initialSourceMode() === 'mock';
  const screenId = screen?.id;

  const query = useQuery({
    queryKey: ['early-warning-runtime', screenId],
    enabled: Boolean(screenId),
    refetchInterval: demo ? false : () => (document.visibilityState === 'visible' ? CONFIG_REFRESH_INTERVAL_MS : false),
    refetchOnWindowFocus: !demo,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!screenId) return null;
      if (demo) {
        const mock = await compositeDataProvider.mockControls();
        return mock.getRuntimeConfig(screen);
      }
      const config = await platformScreens().runtimeConfig(screenId, signal);
      return {
        screenId,
        name: config.screen?.name ?? screen.name,
        activeVersion: config.screen?.activeVersion ?? undefined,
        templateRevision: config.templateRevision ?? '',
        bindingRevision: config.bindingRevision ?? undefined,
        cards: (config.cards ?? []).map((card) => ({
          id: card.id,
          region: card.region,
          kind: card.kind,
          fractionDigits: card.fractionDigits,
          sceneKey: card.sceneKey,
          parameterKey: card.parameterKey,
        })),
        points: (config.points ?? []).map((point) => ({
          sceneKey: point.sceneKey,
          parameterKey: point.parameterKey,
          label: point.label,
          unit: point.unit,
          tagId: point.tagId,
          serverId: point.serverId,
          bindingStatus: point.bindingStatus as RuntimePointStatus,
          referenceRevision: point.referenceRevision,
        })),
        issues: (config.issues ?? []).map((issue) => ({ key: issue.key, code: issue.code })),
      } satisfies ScreenRuntimeState;
    },
  });

  useEffect(() => {
    if (query.data) setRuntimeConfig(query.data);
    else if (query.isError) setRuntimeConfig(null);
  }, [query.data, query.isError, setRuntimeConfig]);

  // Diff-subscribe OPC for the union of bound tag ids; the previous stream is
  // stopped whenever the resolved set changes.
  const tagSetKey = runtime?.points.filter((point) => point.bindingStatus === 'bound').map((point) => point.tagId).join(',') ?? '';
  const lastStreamKey = useRef<string | null>(null);
  useEffect(() => {
    const tagIds = tagSetKey.length > 0 ? tagSetKey.split(',').map(Number).filter((id) => Number.isFinite(id) && id > 0) : [];
    const streamKey = `${screenId ?? ''}:${tagSetKey}`;
    if (!screenId || (tagIds.length === 0 && lastStreamKey.current === null)) return;
    let active = true;
    let stop: (() => Promise<void>) | null = null;
    void compositeDataProvider
      .startOpcStream([], tagIds)
      .then((dispose) => {
        if (active) {
          stop = dispose;
          lastStreamKey.current = streamKey;
        } else {
          void dispose();
        }
      })
      .catch(() => {
        if (active) useEarlyWarningStore.getState().setTransportStatus('disconnected');
      });
    return () => {
      active = false;
      void stop?.();
    };
  }, [screenId, tagSetKey]);

  const applyToPoints = useMemo(() => (points: KeyPointConfig[]) => applyRuntimePoints(points, runtime), [runtime]);

  return {
    status: query.isPending ? 'loading' : query.isError ? 'unavailable' : 'ready',
    runtime,
    error: query.isError ? screenRequestError(query.error, '无法读取驾驶舱运行配置') : undefined,
    applyToPoints,
  };
}

/**
 * Overlays the resolved runtime bindings onto the cockpit point table: a
 * bound point switches to its real tag, unbound/unavailable points keep the
 * row and show their status, and points the template does not declare stay
 * on their source (demo) values.
 */
export function applyRuntimePoints(
  points: KeyPointConfig[],
  runtime: ScreenRuntimeState | null,
): KeyPointConfig[] {
  if (!runtime) return points.map((point) => ({ ...point, bindingStatus: 'demo' as const }));
  const index = new Map(runtime.points.map((point) => [`${point.sceneKey.toLowerCase()}/${point.parameterKey}`, point]));
  return points.map((point) => {
    const resolved = index.get(pointKeyIdentity(point));
    if (!resolved) {
      // The runtime does not declare this point; keep the source-provided row.
      return { ...point, bindingStatus: 'unconfigured' as const };
    }
    if (resolved.bindingStatus === 'bound' && resolved.tagId) {
      return {
        ...point,
        tagId: resolved.tagId,
        serverId: resolved.serverId ?? point.serverId,
        bindingStatus: 'bound' as const,
      };
    }
    return { ...point, bindingStatus: resolved.bindingStatus };
  });
}
