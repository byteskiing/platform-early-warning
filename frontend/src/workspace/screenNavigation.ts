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
): T | undefined {
  const byId = screens.find((screen) => screen.id === segment);
  if (byId) return byId;
  const byTemplate = screens.filter((screen) => screen.templateKey === segment);
  return byTemplate.length === 1 ? byTemplate[0] : undefined;
}

export function screenPath(screenId: string, bindings = false): string {
  return `/early-warning/screens/${encodeURIComponent(screenId)}${bindings ? '/opc-bindings' : ''}`;
}

export function standaloneScreenUrl(baseUrl: string, path: string, listParams: URLSearchParams): string {
  const url = new URL(path, new URL(baseUrl, window.location.origin));
  if (listParams.size) url.searchParams.set('list', listParams.toString());
  return url.href;
}

export function shellScreenListUrl(listParams: URLSearchParams): string {
  const search = listParams.toString();
  return `${getShellHomeUrl().replace(/\/$/, '')}/early-warning${search ? `?${search}` : ''}`;
}
