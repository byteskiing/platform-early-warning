import { beforeEach, describe, expect, it, vi } from 'vitest';
import { platformFetch } from '@/providers/platformSession';
import { publishPlatformScreen } from '@/providers/platformScreens';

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

  it('does not submit a draft with no configured scenes', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ draftId, bindings: { scenes: [] } }));

    await expect(publishPlatformScreen(screenId)).rejects.toThrow('请先配置至少一个场景再发布');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
