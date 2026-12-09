import { describe, expect, it, vi } from 'vitest';
import config from '../../rsbuild.config.mjs';

describe('Early Warning build configuration', () => {
  it('defaults development to mock data and production to authenticated platform data', () => {
    vi.stubEnv('EARLY_WARNING_MOCK_URL', '');
    try {
      const dev = config({ command: 'dev', envMode: 'development' });
      const production = config({ command: 'build', envMode: 'production' });
      expect(dev.source?.define?.['import.meta.env.EW_DEFAULT_MODE']).toBe('"mock"');
      expect(dev.source?.define?.['import.meta.env.EARLY_WARNING_MOCK_URL']).toBe('"http://127.0.0.1:8299"');
      expect(production.source?.define?.['import.meta.env.EW_DEFAULT_MODE']).toBe('"real"');
      expect(production.source?.define?.['import.meta.env.EARLY_WARNING_MOCK_URL']).toBe('""');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
