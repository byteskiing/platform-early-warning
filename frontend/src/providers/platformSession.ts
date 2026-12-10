import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts';
import { getAuthConfig, isStandaloneMock } from './runtimeConfig';

export interface PlatformSessionUser {
  displayName: string;
  username?: string;
  accessToken: string;
}

let manager: UserManager | undefined;
let pendingToken: Promise<string> | undefined;
let silentCallback: Promise<void> | undefined;
let redirectCallback: Promise<string> | undefined;
let cachedAccessToken: string | null = null;
const sessionListeners = new Set<(user: PlatformSessionUser | null) => void>();

export class PlatformSessionRequiredError extends Error {
  constructor(readonly cause?: unknown) {
    super('未能连接平台会话');
    this.name = 'PlatformSessionRequiredError';
  }
}

function extractSessionUser(user: User | null | undefined): PlatformSessionUser | null {
  if (!user?.access_token || user.expired) return null;
  const profile = user.profile as Record<string, unknown> | undefined;
  const preferredUsername =
    typeof profile?.preferred_username === 'string' && profile.preferred_username.trim()
      ? profile.preferred_username.trim()
      : undefined;
  const name =
    typeof profile?.name === 'string' && profile.name.trim()
      ? profile.name.trim()
      : undefined;
  const sub =
    typeof profile?.sub === 'string' && profile.sub.trim()
      ? profile.sub.trim()
      : undefined;
  return {
    displayName: name ?? preferredUsername ?? sub ?? 'User',
    username: preferredUsername,
    accessToken: user.access_token,
  };
}

function notifySession(user: PlatformSessionUser | null) {
  cachedAccessToken = user?.accessToken ?? null;
  for (const listener of sessionListeners) {
    listener(user);
  }
}

function getManager() {
  const { authority, clientId } = getAuthConfig();
  if (isStandaloneMock || !authority) throw new Error('平台登录服务尚未配置');

  const base = `${window.location.origin}/early-warning/auth`;
  return manager ??= new UserManager({
    authority,
    client_id: clientId,
    redirect_uri: `${base}/callback`,
    silent_redirect_uri: `${base}/silent-renew`,
    response_type: 'code',
    scope: 'openid profile offline_access',
    automaticSilentRenew: false,
    loadUserInfo: false,
    silentRequestTimeoutInSeconds: 10,
    requestTimeoutInSeconds: 10,
    userStore: new WebStorageStateStore({ store: window.sessionStorage, prefix: 'early-warning.oidc.user.' }),
    stateStore: new WebStorageStateStore({ store: window.localStorage, prefix: 'early-warning.oidc.state.' }),
  });
}

export function getCachedPlatformAccessToken(): string | null {
  return cachedAccessToken;
}

export async function getPlatformSessionUser(): Promise<PlatformSessionUser | null> {
  try {
    const user = await getManager().getUser();
    const extracted = extractSessionUser(user);
    cachedAccessToken = extracted?.accessToken ?? null;
    return extracted;
  } catch {
    cachedAccessToken = null;
    return null;
  }
}

export function subscribePlatformSession(
  listener: (user: PlatformSessionUser | null) => void,
): () => void {
  sessionListeners.add(listener);
  let detachEvents: (() => void) | undefined;

  try {
    const client = getManager();
    const events = (client as unknown as {
      events?: {
        addUserLoaded?: (cb: (user: User) => void) => void;
        removeUserLoaded?: (cb: (user: User) => void) => void;
        addUserUnloaded?: (cb: () => void) => void;
        removeUserUnloaded?: (cb: () => void) => void;
      };
    }).events;

    if (events?.addUserLoaded && events?.addUserUnloaded) {
      const handleLoaded = (user: User) => {
        const extracted = extractSessionUser(user);
        cachedAccessToken = extracted?.accessToken ?? null;
        listener(extracted);
      };
      const handleUnloaded = () => {
        cachedAccessToken = null;
        listener(null);
      };
      events.addUserLoaded(handleLoaded);
      events.addUserUnloaded(handleUnloaded);
      detachEvents = () => {
        events.removeUserLoaded?.(handleLoaded);
        events.removeUserUnloaded?.(handleUnloaded);
      };
    }
  } catch {
    // Standalone mock or unconfigured auth: local listener stays active.
  }

  return () => {
    sessionListeners.delete(listener);
    detachEvents?.();
  };
}

export async function requirePlatformAccessToken(): Promise<string> {
  if (pendingToken) return pendingToken;
  pendingToken = (async () => {
    const client = getManager();
    const current = await client.getUser();
    if (current?.access_token && !current.expired) {
      notifySession(extractSessionUser(current));
      return current.access_token;
    }

    const user = await client.signinSilent().catch((cause: unknown) => {
      throw new PlatformSessionRequiredError(cause);
    });
    if (!user?.access_token) throw new PlatformSessionRequiredError();
    notifySession(extractSessionUser(user));
    return user.access_token;
  })().finally(() => { pendingToken = undefined; });
  return pendingToken;
}

export async function finishSilentSignIn(): Promise<void> {
  return silentCallback ??= getManager().signinSilentCallback();
}

export async function startPlatformSignIn(): Promise<void> {
  const { pathname, search } = window.location;
  await getManager().signinRedirect({ state: { destination: pathname + search } });
}

export async function finishPlatformSignIn(): Promise<string> {
  return redirectCallback ??= getManager().signinRedirectCallback().then((user) => {
    notifySession(extractSessionUser(user));
    const destination = (user.state as { destination?: unknown } | undefined)?.destination;
    if (typeof destination !== 'string' || !destination.startsWith('/early-warning')) return '/early-warning';
    const url = new URL(destination, window.location.origin);
    if (url.origin !== window.location.origin || !/^\/early-warning(?:\/|$)/.test(url.pathname)) return '/early-warning';
    return url.pathname + url.search;
  });
}

export async function signOutPlatformSession(): Promise<void> {
  notifySession(null);
  try {
    const client = getManager() as unknown as {
      signoutRedirect?: (args?: { post_logout_redirect_uri?: string }) => Promise<void>;
      removeUser?: () => Promise<void>;
    };
    if (typeof client.signoutRedirect === 'function') {
      await client.signoutRedirect({
        post_logout_redirect_uri: `${window.location.origin}/early-warning/`,
      });
      return;
    }
    await client.removeUser?.();
  } catch {
    try {
      await (getManager() as unknown as { removeUser?: () => Promise<void> }).removeUser?.();
    } catch {
      // Ignore if auth is not configured.
    }
  }
}

export async function platformFetch(url: RequestInfo, init?: RequestInit): Promise<Response> {
  const token = await requirePlatformAccessToken();
  init?.signal?.throwIfAborted();
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const result = await fetch(url, { ...init, headers });
  if (result.status === 401 && (await getManager().getUser())?.access_token === token) {
    await (getManager() as unknown as { removeUser?: () => Promise<void> }).removeUser?.();
    notifySession(null);
  }
  return result;
}
