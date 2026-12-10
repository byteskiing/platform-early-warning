import { getShellHomeUrl } from '../providers/runtimeConfig';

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
