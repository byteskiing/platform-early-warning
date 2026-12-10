import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../../rsbuild.config.mjs';

const development = { command: 'dev', envMode: 'development' };
const production = { command: 'build', envMode: 'production' };

afterEach(() => vi.unstubAllEnvs());

describe('platform build configuration', () => {
  it('uses platform data in an ordinary development session', () => {
    vi.stubEnv('EARLY_WARNING_MOCK_POINTS', '');
    const dev = config(development);
    expect(dev.source.define['import.meta.env.EARLY_WARNING_MOCK_URL']).toBe('""');
    expect(dev.resolve.alias['@/providers/mockBridge']).toContain('mockBridge.stub.ts');
  });

  it('proxies explicit development fixtures and excludes the bridge in production', () => {
    vi.stubEnv('EARLY_WARNING_MOCK_POINTS', '["R1201/GASIFIER_TEMP"]');
    vi.stubEnv('EARLY_WARNING_MOCK_URL', 'http://127.0.0.1:18301');
    const dev = config(development);
    expect(dev.resolve.alias['@/providers/mockBridge']).toBeUndefined();
    expect(dev.source.define['import.meta.env.EARLY_WARNING_MOCK_URL']).toBe('"/__early-warning-mock"');
    expect(dev.server.proxy).toContainEqual(expect.objectContaining({
      pathFilter: ['/__early-warning-mock'],
      target: 'http://127.0.0.1:18301',
      ws: true,
    }));

    const build = config(production);
    expect(build.source.define['import.meta.env.EARLY_WARNING_MOCK_URL']).toBe('""');
    expect(build.resolve.alias['@/providers/mockBridge']).toContain('mockBridge.stub.ts');
    expect(build.output.distPath.root).toBe('dist');
  });

  it('rejects an invalid point allowlist and off-host Mock upstream', () => {
    vi.stubEnv('EARLY_WARNING_MOCK_POINTS', '["GASIFIER_TEMP"]');
    expect(() => config(development)).toThrow(/sceneKey\/parameterKey/);
    vi.stubEnv('EARLY_WARNING_MOCK_POINTS', '["R1201/GASIFIER_TEMP"]');
    vi.stubEnv('EARLY_WARNING_MOCK_URL', 'http://192.0.2.10:8299');
    expect(() => config(development)).toThrow(/loopback/);
  });
});
