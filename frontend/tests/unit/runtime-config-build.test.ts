import { describe, expect, it, vi } from 'vitest';
import config from '../../rsbuild.config.mjs';

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import standaloneConfig from '../../rsbuild.standalone.config.mjs';

const FRONTEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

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

  it('ships the demo bundle in development and excludes it from production artifacts', () => {
    const dev = config({ command: 'dev', envMode: 'development' });
    const production = config({ command: 'build', envMode: 'production' });

    expect(dev.source?.define?.['import.meta.env.EW_BUNDLE_MOCK']).toBe('"true"');
    expect(dev.source?.define?.['import.meta.env.ENABLE_DEMO_MODE']).toBe('"true"');
    expect(dev.resolve?.alias?.['early-warning-mock']).toContain(path.join('mock', 'index.ts'));

    // FR-011: the real artifact carries neither demo data nor its entry; the
    // whole bridge module is replaced so the demo package cannot be reached.
    expect(production.source?.define?.['import.meta.env.EW_BUNDLE_MOCK']).toBe('"false"');
    expect(production.source?.define?.['import.meta.env.ENABLE_DEMO_MODE']).toBe('"false"');
    expect(production.resolve?.alias?.['early-warning-mock']).toContain(path.join('src', 'mock-excluded.ts'));
    expect(String(production.resolve?.alias?.['@/providers/mockBridge'])).toContain(path.join('src', 'providers', 'mockBridge.stub.ts'));
    expect(String(production.resolve?.alias?.[path.join(FRONTEND_ROOT, 'src', 'providers', 'mockBridge.ts')])).toContain('mockBridge.stub.ts');
  });

  it('standalone demo builds keep the in-browser mock bundle', () => {
    const standalone = standaloneConfig as { source?: { define?: Record<string, string> }; resolve?: { alias?: Record<string, string> } };
    expect(standalone.source?.define?.['import.meta.env.EW_STANDALONE']).toBe('"true"');
    expect(standalone.source?.define?.['import.meta.env.EW_BUNDLE_MOCK']).toBe('"true"');
    expect(standalone.source?.define?.['import.meta.env.ENABLE_DEMO_MODE']).toBe('"true"');
    expect(standalone.resolve?.alias?.['early-warning-mock']).toContain(path.join('mock', 'index.ts'));
  });
});
