import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const manager = vi.hoisted(() => ({
  getUser: vi.fn(),
  signinSilent: vi.fn(),
  signinRedirect: vi.fn(),
  signinRedirectCallback: vi.fn(),
  signoutRedirect: vi.fn(),
  removeUser: vi.fn(),
}));

vi.mock('oidc-client-ts', () => ({
  UserManager: class { constructor() { return manager; } },
  WebStorageStateStore: class {},
}));
vi.mock('@/providers/runtimeConfig', () => ({
  isStandaloneMock: false,
  getAuthConfig: () => ({ authority: 'https://localhost:8041', clientId: 'platform-early-warning-spa' }),
}));

describe('Early Warning platform session', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    vi.stubGlobal('window', {
      location: new URL('http://localhost:5199/early-warning/?view=list'),
      sessionStorage: {},
      localStorage: {},
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('reports a recoverable session error when silent sign-in fails', async () => {
    const cause = new Error('login_required');
    manager.getUser.mockResolvedValue(null);
    manager.signinSilent.mockRejectedValue(cause);
    const { requirePlatformAccessToken, PlatformSessionRequiredError } = await import('@/providers/platformSession');
    const attempt = requirePlatformAccessToken();
    await expect(attempt).rejects.toBeInstanceOf(PlatformSessionRequiredError);
    await expect(attempt).rejects.toHaveProperty('cause', cause);
    expect(manager.signinRedirect).not.toHaveBeenCalled();
  });

  it('restores the standalone detail path and directory return state after processing the callback once', async () => {
    const destination = '/early-warning/screens/screen-1/opc-bindings?view=scenes&list=view%3Dlist';
    vi.stubGlobal('window', { ...window, location: new URL(destination, window.location.origin) });
    manager.signinRedirect.mockResolvedValue(undefined);
    manager.signinRedirectCallback.mockResolvedValue({ state: { destination } });
    const { startPlatformSignIn, finishPlatformSignIn } = await import('@/providers/platformSession');
    await startPlatformSignIn();
    expect(manager.signinRedirect).toHaveBeenCalledWith({ state: { destination } });
    await expect(Promise.all([finishPlatformSignIn(), finishPlatformSignIn()]))
      .resolves.toEqual([destination, destination]);
    expect(manager.signinRedirectCallback).toHaveBeenCalledOnce();
  });

  it('extracts profile info for active sessions and calls signoutRedirect on sign-out', async () => {
    manager.getUser.mockResolvedValue({
      access_token: 'tok-123',
      expired: false,
      profile: { name: '张三', preferred_username: 'zhangsan' },
    });
    manager.signoutRedirect.mockResolvedValue(undefined);
    const {
      getCachedPlatformAccessToken,
      getPlatformSessionUser,
      signOutPlatformSession,
    } = await import('@/providers/platformSession');

    const user = await getPlatformSessionUser();
    expect(user).toEqual({
      displayName: '张三',
      username: 'zhangsan',
      accessToken: 'tok-123',
    });
    expect(getCachedPlatformAccessToken()).toBe('tok-123');

    await signOutPlatformSession();
    expect(getCachedPlatformAccessToken()).toBeNull();
    expect(manager.signoutRedirect).toHaveBeenCalledWith({
      post_logout_redirect_uri: 'http://localhost:5199/early-warning/',
    });
  });
});
