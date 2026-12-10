import { UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { getAuthConfig, isStandaloneMock } from './runtimeConfig';

let manager: UserManager | undefined;
let pendingToken: Promise<string> | undefined;
let silentCallback: Promise<void> | undefined;
let redirectCallback: Promise<string> | undefined;

export class PlatformSessionRequiredError extends Error {
  constructor(readonly cause?: unknown) {
    super('未能连接平台会话');
    this.name = 'PlatformSessionRequiredError';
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

export async function requirePlatformAccessToken(): Promise<string> {
  if (pendingToken) return pendingToken;
  pendingToken = (async () => {
    const client = getManager();
    const current = await client.getUser();
    if (current?.access_token && !current.expired) return current.access_token;

    const user = await client.signinSilent().catch((cause: unknown) => {
      throw new PlatformSessionRequiredError(cause);
    });
    if (!user?.access_token) throw new PlatformSessionRequiredError();
    return user.access_token;
  })().finally(() => { pendingToken = undefined; });
  return pendingToken;
}

export async function finishSilentSignIn(): Promise<void> {
  return silentCallback ??= getManager().signinSilentCallback();
}

export async function startPlatformSignIn(): Promise<void> {
  await getManager().signinRedirect({ state: { search: window.location.search } });
}

export async function finishPlatformSignIn(): Promise<string> {
  return redirectCallback ??= getManager().signinRedirectCallback().then((user) => {
    const search = (user.state as { search?: unknown } | undefined)?.search;
    return typeof search === 'string' && search.startsWith('?') ? `/early-warning${search}` : '/early-warning';
  });
}

export async function platformFetch(url: RequestInfo, init?: RequestInit): Promise<Response> {
  const token = await requirePlatformAccessToken();
  init?.signal?.throwIfAborted();
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const result = await fetch(url, { ...init, headers });
  if (result.status === 401 && (await getManager().getUser())?.access_token === token) {
    await getManager().removeUser();
  }
  return result;
}
