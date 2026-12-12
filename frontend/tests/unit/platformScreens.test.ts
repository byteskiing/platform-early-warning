import { beforeEach, describe, expect, it, vi } from 'vitest';
import { platformFetch } from '@/providers/platformSession';
import { platformBindings, publishPlatformScreen, saveScenePlan } from '@/providers/platformScreens';
import { applyInstanceEdit, instanceEditOf, removeInstance } from '@/workspace/configuration/configurationModel';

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

describe('saveScenePlan', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  const plan = {
    draftId,
    templateRevision: 'rev-1',
    plannedEquipmentAssetIds: [286],
    instances: [
      { reference: 'S0019', parentReference: 'S0015', sceneTypeKey: 'gasifier', assetId: 286, parameterTemplateId: 2, sceneInstanceId: 'id-19', sortOrder: 8, inService: true, optionalParameters: [] },
      { reference: 'S0021', parentReference: 'S0015', sceneTypeKey: 'venturi-scrubber', assetId: 303, parameterTemplateId: 4, sceneInstanceId: 'id-21', sortOrder: 10, inService: false, optionalParameters: [] },
    ],
  };

  it('reads the current plan, sends what the builder changed and returns the fresh draft', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(plan))
      .mockResolvedValueOnce(Response.json({ draftId: 'fresh-draft', bindings: { scenes: [] } }));

    const saved = await saveScenePlan(screenId, draftId, (current) => applyInstanceEdit(current, 'S0021', {
      ...instanceEditOf(current.instances![1]), inService: true, optionalParameters: ['VENTURI_DP'],
    }));

    expect(saved.draftId).toBe('fresh-draft');
    expect(fetchMock).toHaveBeenNthCalledWith(1, `${bindingsPath}/scene-plan`, expect.objectContaining({ method: 'GET' }));
    const put = fetchMock.mock.calls[1];
    expect(put[0]).toBe(`${bindingsPath}/scene-plan`);
    expect((put[1] as RequestInit).method).toBe('PUT');
    const body = JSON.parse((put[1] as RequestInit).body as string);
    expect(body.draftId).toBe(draftId);
    expect(body.templateRevision).toBe('rev-1');
    expect(body.plannedEquipmentAssetIds).toEqual([286]);
    const untouched = body.instances.find((item: { reference: string }) => item.reference === 'S0019');
    const changed = body.instances.find((item: { reference: string }) => item.reference === 'S0021');
    expect(untouched.inService).toBe(true);
    expect(untouched.sceneInstanceId).toBe('id-19');
    expect(changed.inService).toBe(true);
    expect(changed.optionalParameters).toEqual(['VENTURI_DP']);
    expect(changed.sceneInstanceId).toBe('id-21');
    expect(changed.assetId).toBe(303);
  });

  it('refuses to write when the scene is not in the current plan', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({
      draftId, templateRevision: 'rev-1', instances: [plan.instances[0]],
    }));
    const edit = instanceEditOf(plan.instances[0]);
    await expect(saveScenePlan(screenId, draftId, (current) => applyInstanceEdit(current, 'S0099', edit))).rejects.toThrow('S0099');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never applies an edit to a newer draft', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...plan, draftId: 'changed-draft' }));
    const build = vi.fn((current) => current);
    await expect(saveScenePlan(screenId, draftId, build)).rejects.toThrow('配置版本已变更');
    expect(build).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses to remove a parent while it still has children', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...plan, instances: [
      { reference: 'S0015', parentReference: 'S0012', sceneTypeKey: 'gasification-unit' }, ...plan.instances,
    ] }));
    await expect(saveScenePlan(screenId, draftId, (current) => removeInstance(current, 'S0015'))).rejects.toThrow('请先移除该实例下的子实例');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
