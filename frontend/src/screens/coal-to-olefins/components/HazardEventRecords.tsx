import { useInfiniteQuery } from '@tanstack/react-query';
import { SwaggerException } from '@/providers/generated/early-warning-api-client';
import { hazardEventsQueryKey } from '@/providers/hazardNotifications';
import { platformScreens } from '@/providers/platformScreens';
import { CONFIG_REFRESH_INTERVAL_MS } from '@/providers/screenRuntime';

export interface HazardEventContext {
  screenId: string;
  version: number;
}

export function HazardEventRecords({
  screenId, version, hazardId,
}: HazardEventContext & { hazardId: string }) {
  const events = useInfiniteQuery({
    // Keyed by the screen version so a notification resets the whole cursor chain, never one page.
    queryKey: [...hazardEventsQueryKey(screenId, version), hazardId],
    queryFn: ({ pageParam, signal }) => platformScreens().events(screenId, hazardId, version, pageParam, 25, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    // Periodic refresh stays as the fallback for a lost notification; a hidden page stops reading.
    refetchInterval: () => typeof document !== 'undefined' && document.visibilityState !== 'hidden'
      ? CONFIG_REFRESH_INTERVAL_MS
      : false,
    gcTime: 0,
    retry: false,
  });

  if (events.isPending) return <p role="status">正在读取分析记录</p>;
  const invalidScope = events.error instanceof SwaggerException && [401, 403, 404, 409].includes(events.error.status);
  if (invalidScope || (events.isError && !events.isFetchNextPageError)) return <p role="status">无法读取分析记录</p>;

  const records = events.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  if (records.length === 0) return <p role="status">暂无分析记录</p>;

  return (
    <section className="detail-section">
      <div className="section-title"><span>隐患事件</span></div>
      <ol className="consequence-list">
        {records.map((event) => (
          <li key={event.eventId}>
            <time dateTime={event.receivedAt}>
              {event.receivedAt ? new Date(event.receivedAt).toLocaleString() : '时间未提供'}
            </time>
            <p>{event.equipmentEventName ?? ''}</p>
            <em>{event.isActive === true ? '触发' : event.isActive === false ? '解除' : event.phase || '状态未提供'}</em>
          </li>
        ))}
      </ol>
      {events.isFetchNextPageError && <p role="status">无法读取更多分析记录</p>}
      {events.hasNextPage && (
        <button type="button" className="analysis-record-button" disabled={events.isFetchingNextPage}
          onClick={() => void events.fetchNextPage()}>
          {events.isFetchingNextPage ? '正在读取' : '加载更多'}
        </button>
      )}
    </section>
  );
}
