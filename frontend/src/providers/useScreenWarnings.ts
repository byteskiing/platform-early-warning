import { queryOptions, skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useEarlyWarningStore } from '@/stores/earlyWarningStore';
import { compositeDataProvider } from './compositeDataProvider';
import { refreshHazardQueries, subscribeHazardNotifications } from './hazardNotifications';
import { SwaggerException } from './generated/early-warning-api-client';
import { PlatformSessionRequiredError } from './platformSession';
import { isMockMode } from './runtimeConfig';
import { CONFIG_REFRESH_INTERVAL_MS } from './screenRuntime';

export function screenWarningsQuery(screenId?: string, version?: number) {
  return queryOptions({
    queryKey: ['early-warning-hazards', screenId, version],
    queryFn: screenId && version != null
      ? async ({ signal }) => {
          try {
            return await compositeDataProvider.readScreenWarnings(screenId, version, signal);
          } catch (error) {
            // Replace the cache on loss of scope. A later outage must not reveal the old result.
            if (error instanceof PlatformSessionRequiredError ||
                (error instanceof SwaggerException && [401, 403, 404, 409].includes(error.status))) {
              return { warnings: [], unavailableScenes: [], denied: true as const };
            }
            throw error;
          }
        }
      : skipToken,
    // Polling stays as the fallback for a lost notification, a dropped channel or a hidden tab.
    refetchInterval: CONFIG_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    retry: false,
    gcTime: 0,
  });
}

/** Keeps the live channel on one active screen version; the demo keeps its own event source. */
export function useHazardNotifications(screenId?: string, version?: number) {
  const queryClient = useQueryClient();
  const setNotifyStatus = useEarlyWarningStore((state) => state.setHazardNotifyStatus);
  useEffect(() => {
    if (isMockMode || !screenId || version == null) return;
    // The notification only times a re-read of this exact screen version; the snapshot
    // and any open history are read again through the authorized REST paths.
    const stop = subscribeHazardNotifications({ screenId, version, queryClient, onStatus: setNotifyStatus });
    // Switching the screen or the version deactivates the previous subscription.
    return () => { void stop(); };
  }, [screenId, version, queryClient, setNotifyStatus]);
}

export function useScreenWarnings(screenId?: string, version?: number) {
  useHazardNotifications(screenId, version);
  const client = useQueryClient();
  const query = useQuery(screenWarningsQuery(isMockMode ? undefined : screenId, version));
  const demoWarnings = useEarlyWarningStore((state) => state.warnings);
  const [demoError, setDemoError] = useState(false);
  useEffect(() => {
    if (!isMockMode || !screenId) return;
    const request = new AbortController();
    setDemoError(false);
    useEarlyWarningStore.getState().setWarnings([]);
    void compositeDataProvider.refreshDemoWarnings(undefined, request.signal).catch(() => {
      if (!request.signal.aborted) setDemoError(true);
    });
    return () => request.abort();
  }, [screenId]);

  const refresh = !isMockMode && screenId && version != null
    ? () => refreshHazardQueries(client, screenId, version) : undefined;
  const state = { refresh, refreshing: query.isFetching, updatedAt: undefined as number | undefined };
  if (isMockMode) return { ...state, warnings: demoWarnings, issue: demoError ? '无法读取预警记录' : undefined };
  if (!screenId || version == null) return { ...state, warnings: [], issue: '预警配置尚未发布' };
  if (query.isPending) return { ...state, warnings: [], issue: '正在读取预警记录' };
  if (!query.data || 'denied' in query.data) return { ...state, warnings: [], issue: '无法读取预警记录' };
  const { warnings, unavailableScenes } = query.data;
  const issue = query.isError ? '隐患数据已过期' :
    unavailableScenes.length ? `无法读取预警记录（${unavailableScenes.join('、')}）` : undefined;
  return { ...state, warnings, issue, updatedAt: query.dataUpdatedAt };
}
