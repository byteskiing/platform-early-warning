import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readConfiguredTag } from '@/providers/realOpcProvider';
import { requirePlatformAccessToken } from '@/providers/platformSession';

const hub = vi.hoisted(() => ({
  start: vi.fn(), invoke: vi.fn(), stop: vi.fn(), withUrl: vi.fn(),
}));
vi.mock('@microsoft/signalr', () => ({
  LogLevel: { Warning: 1 },
  HubConnectionBuilder: class {
    withUrl(url: string, options: unknown) { hub.withUrl(url, options); return this; }
    configureLogging() { return this; }
    build() { return hub; }
  },
}));

describe('maintenance point read', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    hub.stop.mockResolvedValue(undefined);
    hub.start.mockResolvedValue(undefined);
  });
  it('uses the signed-in user and releases the one-shot connection after a successful read', async () => {
    const value = { tagId: 27, value: 0, quality: 'Good' };
    hub.invoke.mockResolvedValue(value);
    await expect(readConfiguredTag(27, new AbortController().signal)).resolves.toBe(value);
    expect(hub.withUrl).toHaveBeenCalledWith(expect.stringMatching(/\/hubs\/opc$/), { accessTokenFactory: requirePlatformAccessToken });
    expect(hub.invoke).toHaveBeenCalledWith('ReadConfiguredTag', 27);
    expect(hub.stop).toHaveBeenCalled();
  });
  it('keeps a read failure visible and closes the connection', async () => {
    hub.invoke.mockRejectedValue(new Error('unavailable'));
    await expect(readConfiguredTag(27, new AbortController().signal)).rejects.toThrow('unavailable');
    expect(hub.stop).toHaveBeenCalled();
  });
});
