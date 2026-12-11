import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe('data source mode', () => {
  it.each([
    ['', false], ['?source=real', false], ['?source=mock', true],
  ])('selects mode from the route %s', async (search, expected) => {
    vi.stubEnv('EW_STANDALONE', 'false');
    vi.stubGlobal('window', { location: new URL(`http://localhost:5173/early-warning${search}`) });
    const config = await import('@/providers/runtimeConfig');
    expect(config.isMockMode).toBe(expected);
    expect(config.getMockUrl()).toBe('http://127.0.0.1:8299');
  });

  it('keeps the independent demo in mock mode regardless of the route', async () => {
    vi.stubEnv('EW_STANDALONE', 'true');
    vi.stubGlobal('window', { location: new URL('http://localhost:5199/early-warning?source=real') });
    const config = await import('@/providers/runtimeConfig');
    expect(config.isMockMode).toBe(true);
    expect(config.getMockUrl()).toBe('');
  });
});
