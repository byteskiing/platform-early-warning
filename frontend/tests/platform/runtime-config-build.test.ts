import { describe, expect, it, vi } from 'vitest';
import config from '../../rsbuild.config.mjs';

describe('platform build configuration', () => {
  it.each(['dev', 'build'])('does not enable hybrid data via environment in %s', (command) => {
    vi.stubEnv('EARLY_WARNING_MOCK_POINTS', '["R1201/GASIFIER_TEMP"]');
    vi.stubEnv('EARLY_WARNING_MOCK_URL', 'http://192.0.2.10:8299');
    try {
      const result = config({ command, envMode: command === 'dev' ? 'development' : 'production' });
      expect(result.source.define['import.meta.env.EW_STANDALONE']).toBe('"false"');
      expect(result.source.define['import.meta.env.EARLY_WARNING_MOCK_URL']).toBeUndefined();
      expect(result.resolve.alias['@/providers/mockBridge']).toBeUndefined();
      expect(result.server.proxy).toBeUndefined();
      if (command === 'dev') {
        expect(result.dev.assetPrefix).toBe('https://localhost:8041/early-warning/');
        expect(result.source.define['import.meta.env.SHELL_ORIGIN']).toBe('"https://localhost:8041"');
        expect(result.source.define['import.meta.env.AUTH_CLIENT_ID']).toBe('"platform-early-warning-spa"');
      }
    } finally { vi.unstubAllEnvs(); }
  });
});
