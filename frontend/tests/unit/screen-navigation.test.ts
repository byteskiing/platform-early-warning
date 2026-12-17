import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  screenPath, shellScreenListUrl, standaloneScreenUrl,
  withSettingsScreen, withoutSettings,
} from '@/workspace/screenNavigation';

vi.mock('@/providers/runtimeConfig', () => ({ getShellHomeUrl: () => 'http://localhost:5173' }));

afterEach(() => vi.unstubAllGlobals());

describe('Early Warning directory handoff', () => {
  it('hands the cockpit off to the standalone origin with only the directory list state', () => {
    vi.stubGlobal('window', { location: new URL('http://localhost:5173/early-warning') });
    const directory = new URLSearchParams('q=装置 A&view=list&screen=a%2Fb&tab=bindings&pq=x');
    const url = new URL(standaloneScreenUrl('http://localhost:5199', screenPath('a/b'), withoutSettings(directory)));

    expect(url.origin).toBe('http://localhost:5199');
    expect(url.pathname).toBe('/early-warning/screens/a%2Fb');
    const list = new URLSearchParams(url.searchParams.get('list') ?? '');
    expect(list.get('q')).toBe('装置 A');
    expect(list.get('view')).toBe('list');
    expect(list.get('screen')).toBeNull();
    expect(list.get('tab')).toBeNull();
    expect(list.get('pq')).toBeNull();
    const back = new URL(shellScreenListUrl(list));
    expect(back.origin + back.pathname).toBe('http://localhost:5173/early-warning');
    expect(back.searchParams.get('q')).toBe('装置 A');
  });

  it('keeps shell-hosted settings state off the directory search and mode parameters', () => {
    const opened = withSettingsScreen(new URLSearchParams('q=装置 A&view=list'), 'a/b');
    expect(opened.get('screen')).toBe('a/b');
    expect(opened.get('q')).toBe('装置 A');
    expect(opened.get('view')).toBe('list');

    const reopened = withSettingsScreen(new URLSearchParams('screen=old&tab=scenes&pq=x&page=3&plan=1&view=list'), 'new-id', 'scenes');
    expect(reopened.get('screen')).toBe('new-id');
    expect(reopened.get('tab')).toBe('scenes');
    expect(reopened.get('pq')).toBeNull();
    expect(reopened.get('page')).toBeNull();
    expect(reopened.get('plan')).toBeNull();
    expect(reopened.get('view')).toBe('list');

    const closed = withoutSettings(reopened);
    expect(closed.get('screen')).toBeNull();
    expect(closed.get('tab')).toBeNull();
    expect(closed.get('view')).toBe('list');
  });

  it('opens a cockpit on the deployed origin with no query when the list uses defaults', () => {
    vi.stubGlobal('window', { location: new URL('https://platform.test/early-warning') });
    expect(standaloneScreenUrl('/early-warning', screenPath('screen-1'), new URLSearchParams()))
      .toBe('https://platform.test/early-warning/screens/screen-1');
  });
  it('drops obsolete data source options when opening a cockpit', () => {
    vi.stubGlobal('window', { location: new URL('http://localhost:5173/early-warning') });
    const url = new URL(standaloneScreenUrl('http://localhost:5199', screenPath('screen-id'), new URLSearchParams('source=mock&settings=data-source&view=list')));
    expect(url.searchParams.has('source')).toBe(false);
    expect(url.searchParams.get('list')).toBe('view=list');
    expect(new URL(shellScreenListUrl(new URLSearchParams('source=mock&view=list'))).search).toBe('?view=list');
  });

});
