import { queryOptions, skipToken, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useEarlyWarningStore } from '@/stores/earlyWarningStore';
import { compositeDataProvider } from './compositeDataProvider';
import { isStandaloneMock } from './runtimeConfig';
import { CONFIG_REFRESH_INTERVAL_MS } from './screenRuntime';

export function screenWarningsQuery(screenId?: string, version?: number) {
  return queryOptions({
    queryKey: ['early-warning-hazards', screenId, version],
    queryFn: screenId && version != null
      ? ({ signal }) => compositeDataProvider.readScreenWarnings(screenId, version, signal)
      : skipToken,
    refetchInterval: CONFIG_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    retry: false,
    gcTime: 0,
  });
}

export function useScreenWarnings(screenId?: string, version?: number) {
  const query = useQuery(screenWarningsQuery(isStandaloneMock ? undefined : screenId, version));
  const demoWarnings = useEarlyWarningStore((state) => state.warnings);
  const [demoError, setDemoError] = useState(false);
  useEffect(() => {
    if (!isStandaloneMock || !screenId) return;
    const request = new AbortController();
    setDemoError(false);
    useEarlyWarningStore.getState().setWarnings([]);
    void compositeDataProvider.refreshDemoWarnings(undefined, request.signal).catch(() => {
      if (!request.signal.aborted) setDemoError(true);
    });
    return () => request.abort();
  }, [screenId]);

  if (isStandaloneMock) return { warnings: demoWarnings, issue: demoError ? '无法读取预警记录' : undefined };
  if (!screenId || version == null) return { warnings: [], issue: '预警配置尚未发布' };
  if (query.isPending) return { warnings: [], issue: '正在读取预警记录' };
  if (query.isError) return { warnings: [], issue: '无法读取预警记录' };
  const { warnings, unavailableScenes } = query.data;
  return { warnings, issue: unavailableScenes.length ? `无法读取预警记录（${unavailableScenes.join('、')}）` : undefined };
}
