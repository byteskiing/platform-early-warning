import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (state: typeof storeState) => void;

const listeners = new Set<Listener>();
const storeState = {
  accessToken: null as string | null,
  user: null as { displayName?: string; username?: string; id?: string } | null,
  initialize: vi.fn(),
  startLogin: vi.fn(),
  logout: vi.fn(),
  handleUnauthorized: vi.fn(),
};

vi.mock('@shell-shared/stores/auth.store', () => ({
  useAuthStore: {
    getState: () => storeState,
    subscribe: (listener: Listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  },
}));

describe('Early Warning platform session', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    listeners.clear();
    storeState.accessToken = null;
    storeState.user = null;
    vi.stubGlobal('window', {
      location: new URL('https://localhost/early-warning/screens/screen-1?list=view%3Dlist'),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('reports a recoverable session error when shared auth initialization leaves no token', async () => {
    const cause = new Error('login_required');
    storeState.initialize.mockRejectedValue(cause);
    const { requirePlatformAccessToken, PlatformSessionRequiredError } = await import('@/providers/platformSession');

    const attempt = requirePlatformAccessToken();
    await expect(attempt).rejects.toBeInstanceOf(PlatformSessionRequiredError);
    await expect(attempt).rejects.toHaveProperty('cause', cause);
    expect(storeState.startLogin).not.toHaveBeenCalled();
  });

  it('delegates sign-in and sign-out to the shared platform auth store', async () => {
    storeState.startLogin.mockResolvedValue(undefined);
    storeState.logout.mockResolvedValue(undefined);
    const { startPlatformSignIn, signOutPlatformSession } = await import('@/providers/platformSession');

    await startPlatformSignIn();
    expect(storeState.startLogin).toHaveBeenCalledWith('/early-warning/screens/screen-1?list=view%3Dlist');

    await signOutPlatformSession();
    expect(storeState.logout).toHaveBeenCalledOnce();
  });

  it('reads user identity and access token from the shared auth store and notifies subscribers', async () => {
    storeState.accessToken = 'tok-123';
    storeState.user = { displayName: '张三', username: 'zhangsan' };
    const {
      getCachedPlatformAccessToken,
      getPlatformSessionUser,
      subscribePlatformSession,
    } = await import('@/providers/platformSession');

    const user = await getPlatformSessionUser();
    expect(user).toEqual({
      displayName: '张三',
      username: 'zhangsan',
      accessToken: 'tok-123',
    });
    expect(getCachedPlatformAccessToken()).toBe('tok-123');

    const onChange = vi.fn();
    const unsubscribe = subscribePlatformSession(onChange);
    storeState.accessToken = null;
    storeState.user = null;
    listeners.forEach((listener) => listener(storeState));

    expect(onChange).toHaveBeenCalledWith(null);
    unsubscribe();
  });

  it('attaches bearer token in platformFetch and triggers shared unauthorized recovery on 401', async () => {
    storeState.accessToken = 'tok-401';
    storeState.handleUnauthorized.mockResolvedValue(undefined);
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const { platformFetch } = await import('@/providers/platformSession');

    const response = await platformFetch('https://localhost/api/v1/early-warning/screens');
    expect(response.status).toBe(401);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer tok-401');
    expect(storeState.handleUnauthorized).toHaveBeenCalledOnce();
  });
});
