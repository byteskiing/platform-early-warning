import { getShellHomeUrl } from '../providers/runtimeConfig';

/**
 * A cockpit route segment is either a stored screen id or a registered template
 * key. A template key resolves only while exactly one stored screen uses that
 * template, so `/early-warning/screens/coal-to-olefins` opens the screen the
 * user actually created instead of the unconfigured template.
 */
export function resolveScreenRoute<T extends { id: string; templateKey?: string }>(
  screens: readonly T[],
  segment: string,
  firstTemplateMatch = false,
): T | undefined {
  const byId = screens.find((screen) => screen.id === segment);
  if (byId) return byId;
  const byTemplate = screens.filter((screen) => screen.templateKey === segment);
  return byTemplate.length === 1 || firstTemplateMatch ? byTemplate[0] : undefined;
}

export function screenPath(screenId: string, bindings = false): string {
  return `/early-warning/screens/${encodeURIComponent(screenId)}${bindings ? '/opc-bindings' : ''}`;
}

export function standaloneScreenUrl(baseUrl: string, path: string, listParams: URLSearchParams): string {
  const url = new URL(path, new URL(baseUrl, window.location.origin));
  if (listParams.size) url.searchParams.set('list', listParams.toString());
  if (listParams.get('source') === 'mock') url.searchParams.set('source', 'mock');
  return url.href;
}

export function shellScreenListUrl(listParams: URLSearchParams): string {
  const search = listParams.toString();
  return `${getShellHomeUrl().replace(/\/$/, '')}/early-warning${search ? `?${search}` : ''}`;
}

/** A source change reloads the page so subscriptions and cached readings cannot cross modes. */
export function switchedScreenUrl(current: URL, templateKey: string): string | null {
  const next = new URL(current.href);
  if (next.searchParams.get('source') === 'mock') {
    const realScreen = next.searchParams.get('realScreen');
    if (!realScreen) return null;
    next.pathname = screenPath(realScreen);
    next.searchParams.delete('source');
    next.searchParams.delete('realScreen');
  } else {
    const segment = next.pathname.split('/').pop();
    if (!segment) return null;
    next.searchParams.set('realScreen', decodeURIComponent(segment));
    next.searchParams.set('source', 'mock');
    next.pathname = screenPath(templateKey);
  }
  const list = new URLSearchParams(next.searchParams.get('list') ?? '');
  if (next.searchParams.get('source') === 'mock') list.set('source', 'mock');
  else list.delete('source');
  if (list.size) next.searchParams.set('list', list.toString());
  else next.searchParams.delete('list');
  return next.href;
}
