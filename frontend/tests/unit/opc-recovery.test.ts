import { focusManager } from '@tanstack/react-query';
import { HubConnectionState } from '@microsoft/signalr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_REFRESH_INTERVAL_MS, subscribeScreenPoints } from '@/providers/screenRuntime';
import { requirePlatformAccessToken } from '@/providers/platformSession';
import { useEarlyWarningStore } from '@/stores/earlyWarningStore';

const build = vi.hoisted(() => vi.fn());
vi.mock('@microsoft/signalr', async (importOriginal) => ({
  ...await importOriginal<typeof import('@microsoft/signalr')>(),
  HubConnectionBuilder: class {
    withUrl(url: string, options: unknown) {
      expect(url).toMatch(/\/hubs\/opc$/);
      expect(options).toEqual({ accessTokenFactory: requirePlatformAccessToken });
      return this;
    }
    withAutomaticReconnect() { return this; }
    configureLogging() { return this; }
    build() { return build(); }
  },
}));

function createHub() {
  const hub = {
    state: HubConnectionState.Disconnected,
    on: vi.fn(), onreconnecting: vi.fn(), onreconnected: vi.fn(), onclose: vi.fn(),
    start: vi.fn(async () => { hub.state = HubConnectionState.Connected; }),
    stop: vi.fn(async () => { hub.state = HubConnectionState.Disconnected; }),
    invoke: vi.fn(async () => undefined),
  };
  return hub;
}

describe('site OPC subscription recovery', () => {
  let dispose: (() => void) | undefined;
  beforeEach(() => {
    vi.useFakeTimers();
    build.mockReset();
    focusManager.setFocused(true);
    useEarlyWarningStore.getState().setTransportStatus('disconnected');
  });
  afterEach(async () => {
    dispose?.();
    await vi.advanceTimersByTimeAsync(0);
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });

  it('recovers initial and terminal failures with unchanged tags, leaving background pages and reconnecting hubs alone', async () => {
    const failed = createHub();
    failed.start.mockRejectedValue(new Error('Gateway unavailable'));
    const connected = createHub();
    const recovered = createHub();
    build.mockReturnValueOnce(failed).mockReturnValueOnce(connected).mockReturnValueOnce(recovered);
    dispose = subscribeScreenPoints([17]);
    await vi.advanceTimersByTimeAsync(0);
    focusManager.setFocused(false);
    await vi.advanceTimersByTimeAsync(CONFIG_REFRESH_INTERVAL_MS * 2);
    expect(build).toHaveBeenCalledTimes(1);
    focusManager.setFocused(true);
    await vi.advanceTimersByTimeAsync(CONFIG_REFRESH_INTERVAL_MS);
    expect(connected.invoke).toHaveBeenCalledWith('SubscribeToTags', [17]);
    const tagChanged = connected.on.mock.calls.find(([name]) => name === 'OnTagValueChanged')![1];
    tagChanged({ tagId: 17, value: 41, quality: 'Good', statusCode: 0 });
    connected.onreconnecting.mock.calls[0][0]();
    await vi.advanceTimersByTimeAsync(CONFIG_REFRESH_INTERVAL_MS);
    expect(build).toHaveBeenCalledTimes(2);
    expect(useEarlyWarningStore.getState().tagsById[17].sourceInvalidated).toBe(true);
    connected.state = HubConnectionState.Disconnected;
    connected.onclose.mock.calls[0][0]();
    await vi.advanceTimersByTimeAsync(CONFIG_REFRESH_INTERVAL_MS);
    expect(recovered.invoke).toHaveBeenCalledWith('SubscribeToTags', [17]);
    expect(useEarlyWarningStore.getState().transportStatus).toBe('connected');
    await vi.advanceTimersByTimeAsync(CONFIG_REFRESH_INTERVAL_MS);
    expect(build).toHaveBeenCalledTimes(3);
  });

  it('cancels a stalled handshake on rebinding and ignores delayed callbacks from the old screen', async () => {
    const old = createHub();
    const current = createHub();
    old.start.mockImplementation(() => new Promise<void>((_, reject) => {
      old.state = HubConnectionState.Connecting;
      old.stop.mockImplementation(async () => {
        old.state = HubConnectionState.Disconnected;
        reject(new Error('cancelled'));
      });
    }));
    build.mockReturnValueOnce(old).mockReturnValueOnce(current);
    dispose = subscribeScreenPoints([17]);
    await vi.advanceTimersByTimeAsync(CONFIG_REFRESH_INTERVAL_MS * 2);
    expect(build).toHaveBeenCalledTimes(1);
    dispose();
    dispose = subscribeScreenPoints([23]);
    await vi.advanceTimersByTimeAsync(0);
    expect(old.stop).toHaveBeenCalledTimes(1);
    expect(old.invoke).not.toHaveBeenCalled();
    expect(current.invoke).toHaveBeenCalledWith('SubscribeToTags', [23]);
    old.onclose.mock.calls[0][0]();
    await vi.advanceTimersByTimeAsync(CONFIG_REFRESH_INTERVAL_MS);
    expect(useEarlyWarningStore.getState().transportStatus).toBe('connected');
    expect(build).toHaveBeenCalledTimes(2);
  });
});
