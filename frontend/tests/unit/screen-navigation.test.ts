import { afterEach, describe, expect, it, vi } from 'vitest';
import { screenPath, shellScreenListUrl, standaloneScreenUrl, switchedScreenUrl, resolveScreenRoute } from '@/workspace/screenNavigation';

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
  it('preserves and restores the real cockpit when switching source', () => {
    const real = new URL('http://localhost:5199/early-warning/screens/real-id?list=view%3Dlist');
    const mock = new URL(switchedScreenUrl(real, 'coal-to-olefins')!);
    expect(mock.pathname).toBe('/early-warning/screens/coal-to-olefins');
    expect(mock.searchParams.get('source')).toBe('mock');
    expect(mock.searchParams.get('realScreen')).toBe('real-id');
    expect(new URLSearchParams(mock.searchParams.get('list')!).get('source')).toBe('mock');
    const restored = new URL(switchedScreenUrl(mock, 'coal-to-olefins')!);
    expect(restored.pathname).toBe('/early-warning/screens/real-id');
    expect(restored.searchParams.has('source')).toBe(false);
    expect(restored.searchParams.has('realScreen')).toBe(false);
    expect(new URLSearchParams(restored.searchParams.get('list')!).get('source')).toBeNull();
  });

  it('returns to the real list when there is no previously selected real screen', () => {
    expect(switchedScreenUrl(new URL('http://localhost:5199/early-warning/screens/mock-id?source=mock'), 'coal-to-olefins')).toBeNull();
  });

  it('passes the mock source across the shell-to-cockpit handoff', () => {
    vi.stubGlobal('window', { location: new URL('http://localhost:5173/early-warning') });
    const url = new URL(standaloneScreenUrl('http://localhost:5199', screenPath('mock-id'), new URLSearchParams('source=mock')));
    expect(url.searchParams.get('source')).toBe('mock');
  });

  it('selects a demo instance by template when switching from a real cockpit', () => {
    const screens = [{ id: 'demo-1', templateKey: 'coal-to-olefins' }, { id: 'demo-2', templateKey: 'coal-to-olefins' }];
    expect(resolveScreenRoute(screens, 'coal-to-olefins')).toBeUndefined();
    expect(resolveScreenRoute(screens, 'coal-to-olefins', true)?.id).toBe('demo-1');
  });

});
