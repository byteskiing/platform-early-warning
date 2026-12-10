import { afterEach, describe, expect, it, vi } from 'vitest';
import { screenPath, shellScreenListUrl, standaloneScreenUrl } from '@/workspace/screenNavigation';

vi.mock('@/providers/runtimeConfig', () => ({ getShellHomeUrl: () => 'http://localhost:5173' }));

afterEach(() => vi.unstubAllGlobals());

describe('Early Warning directory handoff', () => {
  it('opens the standalone bindings origin and preserves independent list and bindings views', () => {
    vi.stubGlobal('window', { location: new URL('http://localhost:5173/early-warning') });
    const list = new URLSearchParams({ q: '装置 A', view: 'list' });
    const path = screenPath('a/b', true) + '?view=scenes';
    const url = new URL(standaloneScreenUrl('http://localhost:5199', path, list));

    expect(url.origin).toBe('http://localhost:5199');
    expect(url.pathname).toBe('/early-warning/screens/a%2Fb/opc-bindings');
    expect(url.searchParams.get('view')).toBe('scenes');
    expect(shellScreenListUrl(new URLSearchParams(url.searchParams.get('list') ?? '')))
      .toBe('http://localhost:5173/early-warning?' + list);
  });

  it('opens a cockpit on the deployed origin with no query when the list uses defaults', () => {
    vi.stubGlobal('window', { location: new URL('https://platform.test/early-warning') });
    expect(standaloneScreenUrl('/early-warning', screenPath('screen-1'), new URLSearchParams()))
      .toBe('https://platform.test/early-warning/screens/screen-1');
  });
});
