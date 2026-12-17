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

export function screenPath(screenId: string): string {
  return `/early-warning/screens/${encodeURIComponent(screenId)}`;
}

/**
 * The shell hosts the cockpit data configuration inside the directory document,
 * so it travels as `?screen=<id>` URL state instead of a deep link the IIS
 * shell-root fallback would send to the standalone cockpit document. The
 * configuration page owns the listed state parameters; none of them collide
 * with the directory's own q/view search and mode parameters.
 */
export const SETTINGS_PARAM = 'screen';
export const SETTINGS_STATE_PARAMS = ['tab', 'pq', 'section', 'status', 'batch', 'scene', 'page', 'pageSize', 'scope', 'add', 'parent', 'plan'] as const;

export function withSettingsScreen(search: URLSearchParams, screenId: string, tab?: 'scenes'): URLSearchParams {
  const next = new URLSearchParams(search);
  for (const key of SETTINGS_STATE_PARAMS) next.delete(key);
  next.set(SETTINGS_PARAM, screenId);
  if (tab) next.set('tab', tab);
  return next;
}

/** Drops the configuration marker and every parameter the configuration page owns. */
export function withoutSettings(search: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(search);
  next.delete(SETTINGS_PARAM);
  for (const key of SETTINGS_STATE_PARAMS) next.delete(key);
  return next;
}

function directorySearch(params: URLSearchParams): string {
  const list = new URLSearchParams();
  for (const key of ['q', 'view']) {
    const value = params.get(key);
    if (value) list.set(key, value);
  }
  return list.toString();
}

export function standaloneScreenUrl(baseUrl: string, path: string, listParams: URLSearchParams): string {
  const url = new URL(path, new URL(baseUrl, window.location.origin));
  const search = directorySearch(listParams);
  if (search) url.searchParams.set('list', search);
  return url.href;
}

export function shellScreenListUrl(listParams: URLSearchParams): string {
  const search = directorySearch(listParams);
  return `${getShellHomeUrl().replace(/\/$/, '')}/early-warning${search ? `?${search}` : ''}`;
}
