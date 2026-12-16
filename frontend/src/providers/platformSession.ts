import { useAuthStore } from '@shell-shared/stores/auth.store';

export interface PlatformSessionUser {
  displayName: string;
  username?: string;
  accessToken: string;
}

export class PlatformSessionRequiredError extends Error {
  constructor(readonly cause?: unknown) {
    super('未能连接平台会话');
    this.name = 'PlatformSessionRequiredError';
  }
}

interface AuthStoreSnapshot {
  accessToken: string | null;
  user: {
    displayName?: string | null;
    username?: string | null;
    id?: string | number | null;
  } | null;
}

function extractSessionUser(state: AuthStoreSnapshot): PlatformSessionUser | null {
  if (!state.accessToken) return null;
  const username =
    typeof state.user?.username === 'string' && state.user.username.trim()
      ? state.user.username.trim()
      : undefined;
  const displayName =
    typeof state.user?.displayName === 'string' && state.user.displayName.trim()
      ? state.user.displayName.trim()
      : username ?? (state.user?.id != null ? String(state.user.id) : 'User');
  return {
    displayName,
    username,
    accessToken: state.accessToken,
  };
}

export function getCachedPlatformAccessToken(): string | null {
  return useAuthStore.getState().accessToken ?? null;
}

export async function getPlatformSessionUser(): Promise<PlatformSessionUser | null> {
  return extractSessionUser(useAuthStore.getState());
}

export function subscribePlatformSession(
  listener: (user: PlatformSessionUser | null) => void,
): () => void {
  let lastToken = getCachedPlatformAccessToken();
  return useAuthStore.subscribe((state) => {
    const nextToken = state.accessToken ?? null;
    if (nextToken === lastToken && !nextToken) return;
    lastToken = nextToken;
    listener(extractSessionUser(state));
  });
}

export async function requirePlatformAccessToken(): Promise<string> {
  const existing = useAuthStore.getState().accessToken;
  if (existing) return existing;

  try {
    await useAuthStore.getState().initialize();
  } catch (cause) {
    throw new PlatformSessionRequiredError(cause);
  }

  const token = useAuthStore.getState().accessToken;
  if (!token) throw new PlatformSessionRequiredError();
  return token;
}

export async function startPlatformSignIn(): Promise<void> {
  const { pathname, search } = window.location;
  await useAuthStore.getState().startLogin(pathname + search);
}

export async function signOutPlatformSession(): Promise<void> {
  await useAuthStore.getState().logout();
}

export async function platformFetch(url: RequestInfo, init?: RequestInit): Promise<Response> {
  const token = await requirePlatformAccessToken();
  init?.signal?.throwIfAborted();
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const result = await fetch(url, { ...init, headers });
  if (result.status === 401 && useAuthStore.getState().accessToken === token) {
    await useAuthStore.getState().handleUnauthorized();
  }
  return result;
}
