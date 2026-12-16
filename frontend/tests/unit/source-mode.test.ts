import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe('data source mode', () => {
  it.each([
    ['', false], ['?source=real', false], ['?source=mock', true],
  ])('selects mode from the route %s', async (search, expected) => {
    vi.stubGlobal('window', { location: new URL(`https://localhost/early-warning${search}`) });
    const config = await import('@/providers/runtimeConfig');
    expect(config.isMockMode).toBe(expected);
    expect(config.getMockUrl()).toBe('http://127.0.0.1:8299');
  });
});
