import { useLayoutEffect } from 'react';
import { focusManager, useQuery } from '@tanstack/react-query';
import type { KeyPointConfig, RuntimeCardView, RuntimePointStatus, RuntimePointView, ScreenSummaryDto } from '@/contracts/data-source.contract';
import { SwaggerException, type RuntimeConfiguration } from '@/providers/generated/early-warning-api-client';
import { compositeDataProvider } from '@/providers/compositeDataProvider';
import { platformScreens, screenRequestError } from '@/providers/platformScreens';
import { PlatformSessionRequiredError } from '@/providers/platformSession';
import { pointIdentity, useEarlyWarningStore, type ScreenRuntimeState } from '@/stores/earlyWarningStore';

export interface ScreenRuntimeView {
  status: 'loading' | 'ready' | 'unavailable';
  runtime: ScreenRuntimeState | null;
  error?: string;
  signInRequired?: boolean;
}

export const CONFIG_REFRESH_INTERVAL_MS = 30_000;

type ScreenIdentity = Pick<ScreenSummaryDto, 'id' | 'name' | 'templateKey'>;

export function useScreenRuntime(screen: ScreenIdentity | null): ScreenRuntimeView {
  const setRuntimeConfig = useEarlyWarningStore((state) => state.setRuntimeConfig);
  const screenId = screen?.id;
  const query = useQuery({
    queryKey: ['early-warning-runtime', screenId],
    enabled: Boolean(screenId),
    refetchInterval: () =>
      document.visibilityState === 'visible' ? CONFIG_REFRESH_INTERVAL_MS : false,
    refetchOnWindowFocus: true,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!screen) return null;
      const config = await platformScreens().runtimeConfig(screen.id, signal);
      return normalizeRuntime(config, screen);
    },
  });

  const signInRequired = query.error instanceof PlatformSessionRequiredError;
  const accessFailed = signInRequired ||
    (query.error instanceof SwaggerException && [401, 403, 404].includes(query.error.status));
  const runtime = accessFailed ? null : query.data ?? null;

  useLayoutEffect(() => {
    setRuntimeConfig(runtime);
  }, [runtime, setRuntimeConfig]);
  useLayoutEffect(() => () => setRuntimeConfig(null), [setRuntimeConfig]);

  const subscriptionKey = JSON.stringify(
    (runtime?.points ?? []).flatMap((point) => point.bindingStatus === 'bound' && point.tagId != null
      ? [[point.tagId, point.referenceRevision]] : []),
  );
  useLayoutEffect(() => {
    const ids = subscriptionTagIds(subscriptionKey);
    if (!screenId || ids.length === 0) return;
    return subscribeScreenPoints(ids);
  }, [screenId, subscriptionKey]);

  return {
    status: runtime ? 'ready' : query.isPending && screenId ? 'loading' : 'unavailable',
    runtime,
    error: query.isError ? screenRequestError(query.error, '无法读取驾驶舱运行配置') : undefined,
    signInRequired,
  };
}

export function subscribeScreenPoints(ids: number[]) {
  const request = new AbortController();
  let starting = false;
  let stop: (() => Promise<void>) | undefined;
  async function connect() {
    if (request.signal.aborted || starting) return;
    starting = true;
    try {
      stop = await compositeDataProvider.startOpcStream([], ids, request.signal);
      if (request.signal.aborted) await stop();
    } catch {
      if (!request.signal.aborted) useEarlyWarningStore.getState().setTransportStatus('disconnected');
    } finally {
      starting = false;
    }
  }
  const retry = () => {
    // SignalR handles 'reconnecting'. Only take over after it gives up or the initial start fails.
    if (focusManager.isFocused() && useEarlyWarningStore.getState().transportStatus === 'disconnected') void connect();
  };
  void connect();
  const timer = setInterval(retry, CONFIG_REFRESH_INTERVAL_MS);
  return () => {
    clearInterval(timer);
    request.abort();
    void stop?.();
  };
}

function subscriptionTagIds(key: string): number[] {
  const entries = JSON.parse(key) as [number, string][];
  return [...new Set(entries.map(([tagId]) => tagId))];
}

function normalizeRuntime(
  config: RuntimeConfiguration,
  screen: Pick<ScreenSummaryDto, 'id' | 'name'>,
): ScreenRuntimeState {
  const sceneKeyByAssetId: Record<number, string> = {};
  for (const scene of config.scenes ?? []) {
    if (typeof scene.assetId === 'number' && scene.assetId > 0 && scene.sceneKey) {
      sceneKeyByAssetId[scene.assetId] = scene.sceneKey;
    }
  }
  const boundAssetIds = Object.keys(sceneKeyByAssetId)
    .map(Number)
    .sort((a, b) => a - b);
  const rootAssetId = config.screen?.rootAssetId;
  const assetIds = boundAssetIds.length > 0
    ? boundAssetIds
    : (typeof rootAssetId === 'number' && rootAssetId > 0 ? [rootAssetId] : []);

  return {
    screenId: screen.id,
    name: config.screen?.name ?? screen.name,
    activeVersion: config.screen?.activeVersion ?? undefined,
    templateRevision: config.templateRevision ?? '',
    bindingRevision: config.bindingRevision ?? undefined,
    modelScenes: config.modelScenes ?? (config.instances != null ? {} : undefined),
    sceneNames: Object.fromEntries((config.instances ?? []).flatMap((scene) =>
      scene.sceneKey && scene.displayName ? [[scene.sceneKey, scene.displayName]] : [])),
    assetIds,
    sceneKeyByAssetId,
    cards: (config.cards ?? []).filter((card): card is RuntimeCardView => Boolean(
      card.id && card.region && card.kind && card.sceneKey && card.parameterKey,
    )),
    points: (config.points ?? []).filter((point): point is RuntimePointView => Boolean(
      point.sceneKey && point.parameterKey && point.label && point.bindingStatus && point.referenceRevision,
    )),
    issues: (config.issues ?? []).flatMap((issue) => issue.key && issue.code ? [{ key: issue.key, code: issue.code }] : []),
  };
}

export function runtimePointRows(runtime: ScreenRuntimeState | null): KeyPointConfig[] {
  if (!runtime) return [];
  const points = new Map(runtime.points.map((point) => [pointIdentity(point.sceneKey, point.parameterKey), point]));
  const issues = new Map(runtime.issues.map((issue) => [issue.key.toLowerCase(), issue.code as RuntimePointStatus]));
  const rows = new Map<string, KeyPointConfig>();
  for (const card of runtime.cards) {
    const key = pointIdentity(card.sceneKey, card.parameterKey);
    if (rows.has(key)) continue;
    const point = points.get(key);
    rows.set(key, {
      tagId: point?.tagId ?? 0,
      serverId: point?.serverId ?? 0,
      bindingStatus: point?.bindingStatus ?? issues.get(key.toLowerCase()) ?? 'unavailable',
      equipCode: card.sceneKey,
      pointKey: card.parameterKey,
      label: point?.label ?? card.parameterKey,
      unit: point?.unit ?? '',
      address: point?.address ?? '',
      referenceRevision: point?.referenceRevision,
      fractionDigits: card.fractionDigits,
    });
  }
  return [...rows.values()];
}
