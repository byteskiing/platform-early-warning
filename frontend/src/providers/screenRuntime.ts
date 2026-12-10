import { useLayoutEffect, useMemo } from 'react';
import { focusManager, useQuery } from '@tanstack/react-query';
import type { KeyPointConfig, RuntimeCardView, RuntimePointStatus, RuntimePointView, ScreenSummaryDto } from '@/contracts/data-source.contract';
import { SwaggerException, type RuntimeConfiguration } from '@/providers/generated/early-warning-api-client';
import { compositeDataProvider } from '@/providers/compositeDataProvider';
import { platformScreens, screenRequestError } from '@/providers/platformScreens';
import { PlatformSessionRequiredError } from '@/providers/platformSession';
import { getMockPointAllowlist, isStandaloneMock } from '@/providers/runtimeConfig';
import { pointIdentity, useEarlyWarningStore, type ScreenRuntimeState } from '@/stores/earlyWarningStore';

export interface ScreenRuntimeView {
  status: 'loading' | 'ready' | 'unavailable';
  runtime: ScreenRuntimeState | null;
  error?: string;
  signInRequired?: boolean;
}

export const CONFIG_REFRESH_INTERVAL_MS = 30_000;

type ScreenIdentity = Pick<ScreenSummaryDto, 'id' | 'name' | 'templateKey'>;

const mockPointAllowlist = getMockPointAllowlist();

export function useScreenRuntime(screen: ScreenIdentity | null): ScreenRuntimeView {
  const setRuntimeConfig = useEarlyWarningStore((state) => state.setRuntimeConfig);
  const screenId = screen?.id;
  const query = useQuery({
    queryKey: ['early-warning-runtime', screenId],
    enabled: Boolean(screenId),
    refetchInterval: isStandaloneMock ? false : () =>
      document.visibilityState === 'visible' ? CONFIG_REFRESH_INTERVAL_MS : false,
    refetchOnWindowFocus: !isStandaloneMock,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!screen) return null;
      const config = isStandaloneMock
        ? await (await compositeDataProvider.mockDataSource()).getRuntimeConfig(screen.id, signal)
        : await platformScreens().runtimeConfig(screen.id, signal);
      return normalizeRuntime(config, screen, isStandaloneMock ? 'mock' : 'real');
    },
  });

  const signInRequired = query.error instanceof PlatformSessionRequiredError;
  const accessFailed = signInRequired ||
    (query.error instanceof SwaggerException && [401, 403, 404].includes(query.error.status));
  const platformRuntime = accessFailed ? null : query.data ?? null;
  const templateKey = screen?.templateKey ?? 'coal-to-olefins';
  const needsMock = !isStandaloneMock && Boolean(platformRuntime?.issues.some((issue) =>
    issue.code === 'unbound' && mockPointAllowlist.has(issue.key.toLowerCase())));
  const fixtures = useQuery({
    queryKey: ['early-warning-mock-fixtures', screenId, templateKey],
    enabled: needsMock,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => (await compositeDataProvider.mockDataSource())
      .getRuntimeConfig(templateKey, AbortSignal.any([signal, AbortSignal.timeout(5000)])),
  });
  const runtime = useMemo(() => platformRuntime && needsMock && fixtures.data
    ? applyMockPoints(platformRuntime, fixtures.data, mockPointAllowlist)
    : platformRuntime, [platformRuntime, needsMock, fixtures.data]);

  useLayoutEffect(() => {
    setRuntimeConfig(runtime);
  }, [runtime, setRuntimeConfig]);
  useLayoutEffect(() => () => setRuntimeConfig(null), [setRuntimeConfig]);

  const tagRevisions = (source: 'real' | 'mock') => JSON.stringify(
    (runtime?.points ?? []).flatMap((point) => point.source === source && point.bindingStatus === 'bound' && point.tagId != null
      ? [[point.tagId, point.referenceRevision]] : []),
  );
  const primaryKey = tagRevisions(isStandaloneMock ? 'mock' : 'real');
  const mockKey = tagRevisions('mock');

  useLayoutEffect(() => {
    const ids = subscriptionTagIds(primaryKey);
    if (!screenId || ids.length === 0) return;
    return subscribeScreenPoints(ids, !isStandaloneMock);
  }, [screenId, primaryKey]);

  useLayoutEffect(() => {
    const ids = subscriptionTagIds(mockKey);
    if (!screenId || isStandaloneMock || ids.length === 0) return;
    const request = new AbortController();
    let stop: (() => Promise<void>) | undefined;
    void compositeDataProvider.startMockPointStream(ids, request.signal).then((dispose) => {
      if (request.signal.aborted) void dispose();
      else stop = dispose;
    }).catch(() => undefined);
    return () => {
      request.abort();
      void stop?.();
    };
  }, [screenId, mockKey]);

  return {
    status: runtime ? 'ready' : query.isPending && screenId ? 'loading' : 'unavailable',
    runtime,
    error: query.isError ? screenRequestError(query.error, '无法读取驾驶舱运行配置') : undefined,
    signInRequired,
  };
}

export function subscribeScreenPoints(ids: number[], retryOnDisconnect: boolean) {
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
  const timer = retryOnDisconnect ? setInterval(retry, CONFIG_REFRESH_INTERVAL_MS) : undefined;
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
  source: 'real' | 'mock',
): ScreenRuntimeState {
  return {
    screenId: screen.id,
    name: config.screen?.name ?? screen.name,
    activeVersion: config.screen?.activeVersion ?? undefined,
    templateRevision: config.templateRevision ?? '',
    bindingRevision: config.bindingRevision ?? undefined,
    cards: (config.cards ?? []).filter((card): card is RuntimeCardView => Boolean(
      card.id && card.region && card.kind && card.sceneKey && card.parameterKey,
    )),
    points: (config.points ?? []).filter((point): point is RuntimePointView => Boolean(
      point.sceneKey && point.parameterKey && point.label && point.bindingStatus && point.referenceRevision,
    )).map((point) => ({ ...point, source })),
    issues: (config.issues ?? []).flatMap((issue) => issue.key && issue.code ? [{ key: issue.key, code: issue.code }] : []),
  };
}

export function applyMockPoints(
  runtime: ScreenRuntimeState,
  fixtures: RuntimeConfiguration,
  allowlist: ReadonlySet<string>,
): ScreenRuntimeState {
  const mock = normalizeRuntime(fixtures, { id: runtime.screenId, name: runtime.name }, 'mock');
  const boundKeys = new Set(runtime.points.filter((point) => point.bindingStatus === 'bound')
    .map((point) => pointIdentity(point.sceneKey, point.parameterKey).toLowerCase()));
  const unboundKeys = new Set(runtime.issues.filter((issue) => issue.code === 'unbound')
    .map((issue) => issue.key.toLowerCase()));
  const mockPoints = mock.points.filter((point) => {
    const key = pointIdentity(point.sceneKey, point.parameterKey).toLowerCase();
    return point.bindingStatus === 'bound' && point.tagId != null && !boundKeys.has(key) &&
      unboundKeys.has(key) && allowlist.has(key);
  });
  return { ...runtime, points: [...runtime.points, ...mockPoints] };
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
      source: point?.source,
      fractionDigits: card.fractionDigits,
    });
  }
  return [...rows.values()];
}
