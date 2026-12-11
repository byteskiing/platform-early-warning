import { InfiniteQueryObserver, QueryClient, QueryObserver } from '@tanstack/react-query';
import type { HubConnection } from '@microsoft/signalr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HAZARDS_CHANGED_EVENT,
  hazardEventsQueryKey,
  hazardListQueryKey,
  subscribeHazardNotifications,
  type HazardNotifyStatus,
} from '@/providers/hazardNotifications';

type Handler = (...args: never[]) => void;

/** Records the SignalR surface the subscription uses so tests drive it by hand. */
function fakeHub(options: { startError?: Error; invokeError?: Error } = {}) {
  const handlers = new Map<string, Handler>();
  const lifecycle = { reconnecting: undefined as Handler | undefined, reconnected: undefined as Handler | undefined, close: undefined as Handler | undefined };
  let starts = 0;
  let stops = 0;
  const invocations: unknown[][] = [];
  const connection = {
    on: (event: string, handler: Handler) => { handlers.set(event, handler); },
    onreconnecting: (handler: Handler) => { lifecycle.reconnecting = handler; },
    onreconnected: (handler: Handler) => { lifecycle.reconnected = handler; },
    onclose: (handler: Handler) => { lifecycle.close = handler; },
    start: async () => {
      starts++;
      if (options.startError) throw options.startError;
    },
    stop: async () => { stops++; },
    invoke: async (method: string, ...args: unknown[]) => {
      invocations.push([method, ...args]);
      if (options.invokeError) throw options.invokeError;
    },
  } as unknown as HubConnection;
  return {
    connection,
    invocations,
    get starts() { return starts; },
    get stops() { return stops; },
    notify: (payload: unknown) => handlers.get(HAZARDS_CHANGED_EVENT)?.(payload as never),
    reconnect: () => lifecycle.reconnected?.(),
    close: () => lifecycle.close?.(),
  };
}

const flush = async (rounds = 4) => {
  for (let round = 0; round < rounds; round++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

/** Active readers for one screen version: the hazard snapshot and an opened history. */
function openReaders(list: (signal: AbortSignal) => Promise<unknown>, events: () => Promise<unknown>) {
  const client = new QueryClient();
  client.mount();
  const snapshot = new QueryObserver(client, {
    queryKey: hazardListQueryKey('screen1', 4),
    queryFn: ({ signal }) => list(signal),
    retry: false,
    gcTime: 0,
  });
  const history = new InfiniteQueryObserver(client, {
    queryKey: [...hazardEventsQueryKey('screen1', 4), 'h1'],
    queryFn: ({ pageParam }) => pageParam === undefined ? events() : Promise.resolve({ items: [], nextCursor: null }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page: { nextCursor?: string | null }) => page.nextCursor ?? undefined,
    retry: false,
    gcTime: 0,
  });
  const stopSnapshot = snapshot.subscribe(() => undefined);
  const stopHistory = history.subscribe(() => undefined);
  return {
    client,
    snapshotData: () => client.getQueryData(hazardListQueryKey('screen1', 4)),
    close: () => {
      stopSnapshot();
      stopHistory();
      client.unmount();
      client.clear();
    },
  };
}

const clients: Array<() => void> = [];
afterEach(() => {
  clients.forEach((close) => close());
  clients.length = 0;
  vi.useRealTimers();
});

function readers(list: (signal: AbortSignal) => Promise<unknown>, events: () => Promise<unknown>) {
  const open = openReaders(list, events);
  clients.push(open.close);
  return open;
}

describe('Hazard live notifications', () => {
  it('subscribes to the shown version and re-reads the snapshot and the open history', async () => {
    const list = vi.fn(async () => [{ id: 'h1' }]);
    const events = vi.fn(async () => ({ items: [{ eventId: 'e1' }], nextCursor: null }));
    const views = readers(list, events);
    await flush();
    list.mockClear();
    events.mockClear();
    const hub = fakeHub();
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await flush();

    // The handler is in place before the subscription; the first read covers the gap to it.
    expect(hub.invocations).toEqual([['SubscribeScreen', 'screen1', 4]]);
    expect(list).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(['connecting', 'connected']);
    list.mockClear();
    events.mockClear();

    hub.notify({ screenId: 'screen1', version: 4 });
    await flush();
    expect(list).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledTimes(1);
    expect(views.snapshotData()).toEqual([{ id: 'h1' }]);
    list.mockClear();
    events.mockClear();

    // Another screen or another version never refreshes the view that is shown.
    hub.notify({ screenId: 'screen2', version: 4 });
    hub.notify({ screenId: 'screen1', version: 5 });
    await flush();
    expect(list).not.toHaveBeenCalled();
    expect(events).not.toHaveBeenCalled();

    await stop();
    expect(hub.stops).toBe(1);
  });

  it('cancels a running read and keeps only the read that follows the notification', async () => {
    let calls = 0;
    let runningSignal: AbortSignal | undefined;
    let finishRunning: (value: unknown) => void = () => undefined;
    const list = vi.fn(async (signal: AbortSignal) => {
      calls++;
      if (calls === 2) {
        // The read that is in flight when the change arrives; it answers late and ignores the abort.
        runningSignal = signal;
        return new Promise((resolve) => { finishRunning = resolve; });
      }
      return [{ id: calls < 2 ? 'initial' : 'after-change' }];
    });
    const views = readers(list, async () => ({ items: [], nextCursor: null }));
    await flush();
    const hub = fakeHub();
    const stop = subscribeHazardNotifications({ screenId: 'screen1', version: 4, queryClient: views.client, buildConnection: () => hub.connection });
    await flush();
    expect(calls).toBe(2);

    hub.notify({ screenId: 'screen1', version: 4 });
    await flush();

    expect(calls).toBe(3);
    expect(runningSignal?.aborted).toBe(true);
    expect(views.snapshotData()).toEqual([{ id: 'after-change' }]);
    finishRunning([{ id: 'stale' }]);
    await flush();
    // The late response of the cancelled read cannot roll the view back.
    expect(views.snapshotData()).toEqual([{ id: 'after-change' }]);
    await stop();
  });

  it('re-reads after a reconnect, which subscribes again before anything is delivered', async () => {
    const list = vi.fn(async () => [{ id: 'h1' }]);
    const views = readers(list, async () => ({ items: [], nextCursor: null }));
    await flush();
    const hub = fakeHub();
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await flush();
    list.mockClear();

    // What changed while the channel was down is covered by this read.
    await hub.reconnect();
    await flush();

    expect(hub.invocations).toEqual([['SubscribeScreen', 'screen1', 4], ['SubscribeScreen', 'screen1', 4]]);
    expect(list).toHaveBeenCalledTimes(1);
    await stop();
  });

  it.each(['binding_conflict', 'access_denied', 'not_found'])(
    'ends the subscription on %s instead of retrying it',
    async (code) => {
      const views = readers(async () => [], async () => ({ items: [], nextCursor: null }));
      await flush();
      vi.useFakeTimers();
      const hub = fakeHub({ invokeError: new Error(code) });
      const statuses: HazardNotifyStatus[] = [];
      const stop = subscribeHazardNotifications({
        screenId: 'screen1', version: 4, queryClient: views.client,
        onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
      });
      await vi.advanceTimersByTimeAsync(120_000);

      // The runtime read brings the next version or the access error; this channel stops.
      expect(statuses).toEqual(['connecting', 'unauthorized']);
      expect(hub.stops).toBe(1);
      expect(hub.starts).toBe(1);
      await stop();
    },
  );

  it('restarts later when the channel cannot start or closes, without giving up', async () => {
    const views = readers(async () => [], async () => ({ items: [], nextCursor: null }));
    await flush();
    vi.useFakeTimers();
    const hub = fakeHub({ startError: new Error('WebSocket failed to connect.') });
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await vi.advanceTimersByTimeAsync(0);

    // Polling keeps the view correct while the channel is down.
    expect(statuses).toEqual(['connecting', 'unavailable']);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(hub.starts).toBe(2);

    hub.close();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(hub.starts).toBe(3);
    await stop();
  });

  it('ignores notifications and restarts that arrive after the screen or version was switched away', async () => {
    const list = vi.fn(async () => []);
    const views = readers(list, async () => ({ items: [], nextCursor: null }));
    await flush();
    vi.useFakeTimers();
    const hub = fakeHub();
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await vi.advanceTimersByTimeAsync(0);
    list.mockClear();

    await stop();
    hub.notify({ screenId: 'screen1', version: 4 });
    hub.close();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(list).not.toHaveBeenCalled();
    expect(hub.starts).toBe(1);
    expect(statuses).not.toContain('unavailable');
  });
});
