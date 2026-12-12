import { beforeEach, describe, expect, it, vi } from 'vitest';
import { platformFetch } from '@/providers/platformSession';
import { platformBindings, publishPlatformScreen } from '@/providers/platformScreens';

vi.mock('@/providers/platformSession', () => ({ platformFetch: vi.fn() }));

const fetchMock = vi.mocked(platformFetch);
const screenId = '101c5714-8d93-42db-b482-5a895ae4e55e';
const draftId = '93d55be4-c833-4d2b-8e6b-cd10e41f7742';
const bindingsPath = `/api/v1/early-warning/screens/${screenId}/bindings`;

describe('publishPlatformScreen', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('loads the current scene draft and publishes that revision', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({
      draftId,
      bindings: { scenes: [{ sceneKey: 'R1201', assetId: 17, parameterTemplateId: 5 }] },
    }));
    fetchMock.mockResolvedValueOnce(Response.json({ version: 2 }));

    await expect(publishPlatformScreen(screenId)).resolves.toBe(2);

    expect(fetchMock).toHaveBeenNthCalledWith(1, `${bindingsPath}/draft`, expect.objectContaining({ method: 'GET' }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, `${bindingsPath}/apply`, expect.objectContaining({
      method: 'POST', body: JSON.stringify({ draftId }),
    }));
  });

  it('checks the typed draft and publishes the exact approved binding revision', async () => {
    const bindings = { plan: { instances: [{ sceneKey: 'S0019' }] }, scenes: [{ sceneKey: 'S0019', assetId: 286 }] };
    fetchMock.mockResolvedValueOnce(Response.json({ draftId, bindings }))
      .mockResolvedValueOnce(Response.json({ draftId, canPublish: true, bindingRevision: 'reviewed' }))
      .mockResolvedValueOnce(Response.json({ version: 4 }));
    await expect(publishPlatformScreen(screenId)).resolves.toBe(4);
    expect(fetchMock).toHaveBeenNthCalledWith(2, `${bindingsPath}/check`, expect.objectContaining({
      method: 'POST', body: JSON.stringify({ draftId }),
    }));
    expect(fetchMock).toHaveBeenNthCalledWith(3, `${bindingsPath}/apply`, expect.objectContaining({
      method: 'POST', body: JSON.stringify({ draftId, bindingRevision: 'reviewed' }),
    }));
  });

  it.each([
    { draftId, canPublish: false, issues: [{ key: 'S0019/GASIFIER_TEMP', code: 'unbound' }] },
    { draftId: 'stale', canPublish: true, bindingRevision: 'another draft' },
    { draftId, canPublish: true },
  ])('does not publish an unconfirmed or obsolete plan', async (check) => {
    fetchMock.mockResolvedValueOnce(Response.json({
      draftId, bindings: { plan: {}, scenes: [{ sceneKey: 'S0019', assetId: 286 }] },
    })).mockResolvedValueOnce(Response.json(check));
    await expect(publishPlatformScreen(screenId)).rejects.toThrow(check.canPublish ? '请重新核对' : 'S0019/GASIFIER_TEMP');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not submit a draft with no configured scenes', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ draftId, bindings: { scenes: [] } }));

    await expect(publishPlatformScreen(screenId)).rejects.toThrow('请先配置至少一个场景再发布');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('publishes through the injected host fetch when the shell provides one', async () => {
    const injected = vi.fn()
      .mockResolvedValueOnce(Response.json({
        draftId,
        bindings: { scenes: [{ sceneKey: 'R1201', assetId: 17, parameterTemplateId: 5 }] },
      }))
      .mockResolvedValueOnce(Response.json({ version: 3 }));

    await expect(publishPlatformScreen(screenId, injected as unknown as typeof fetch)).resolves.toBe(3);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(injected).toHaveBeenCalledTimes(2);
  });

  it('routes bindings clients through the injected host fetch', async () => {
    const injected = vi.fn().mockResolvedValue(Response.json({ rows: [], sections: {} }));

    await platformBindings(injected as unknown as typeof fetch).requirements(screenId);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(injected).toHaveBeenCalledTimes(1);
  });
});
