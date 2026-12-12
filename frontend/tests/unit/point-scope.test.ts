import { beforeEach, describe, expect, it, vi } from 'vitest';
import { platformFetch } from '@/providers/platformSession';
import { downloadPointTemplate, pointBindings } from '@/workspace/configuration/pointScope';

vi.mock('@/providers/platformSession', () => ({ platformFetch: vi.fn() }));
vi.mock('@/providers/runtimeConfig', () => ({ getGatewayUrl: () => 'https://gateway.test' }));

const fetchMock = vi.mocked(platformFetch);
const screenId = '101c5714-8d93-42db-b482-5a895ae4e55e';
const draftId = '93d55be4-c833-4d2b-8e6b-cd10e41f7742';
const base = `https://gateway.test/api/v1/early-warning/screens/${screenId}/bindings`;
const draftBase = `${base}/draft/${draftId}/opc-bindings`;

function json(body: unknown) {
  fetchMock.mockResolvedValueOnce(Response.json(body));
}

const lastCall = () => fetchMock.mock.calls[fetchMock.mock.calls.length - 1];

beforeEach(() => { fetchMock.mockReset(); });

describe('point access by scope', () => {
  it('addresses every draft read and write by the draft id, so a published screen can bind its next batch', async () => {
    const draft = pointBindings(screenId, 'draft', draftId);

    json({ bindingRevision: 'draft-rev', rows: [], sections: {} });
    await draft.requirements();
    expect(fetchMock).toHaveBeenLastCalledWith(`${draftBase}/requirements`, expect.objectContaining({ method: 'GET' }));

    json([]);
    await draft.tags('a286-t2-p1', 'TC10');
    expect(String(lastCall()[0])).toContain(`${draftBase}/options/a286-t2-p1/tags?`);
    expect(String(lastCall()[0])).toContain('query=TC10');

    json({ batchId: 'batch-1' });
    await draft.previewPoint({ referenceKey: 'a286-t2-p1', tagId: 7, bindingRevision: 'draft-rev' });
    expect(fetchMock).toHaveBeenLastCalledWith(`${draftBase}/preview-point`, expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse((lastCall()[1] as RequestInit).body as string))
      .toEqual({ referenceKey: 'a286-t2-p1', tagId: 7, bindingRevision: 'draft-rev' });
  });

  it('reads the live version without a draft id', async () => {
    const active = pointBindings(screenId, 'active', draftId);

    json({ bindingRevision: 'live-rev', rows: [], sections: {} });
    await active.requirements();
    expect(fetchMock).toHaveBeenLastCalledWith(`${base}/opc-bindings/requirements`, expect.objectContaining({ method: 'GET' }));

    json([]);
    await active.tags('a286-t2-p1', undefined);
    expect(String(lastCall()[0])).toBe(`${base}/opc-bindings/options/a286-t2-p1/tags`);

    json({ batchId: 'batch-1' });
    await active.previewPoint({ referenceKey: 'a286-t2-p1', tagId: 7 });
    expect(fetchMock).toHaveBeenLastCalledWith(`${base}/opc-bindings/preview-point`, expect.objectContaining({ method: 'POST' }));
  });

  it('builds the workbook download for the same scope', () => {
    expect(pointBindings(screenId, 'draft', draftId).templateUrl()).toBe(`${draftBase}/template`);
    expect(pointBindings(screenId, 'active', draftId).templateUrl(['a1', 'b2']))
      .toBe(`${base}/opc-bindings/template?referenceKey=a1&referenceKey=b2`);
  });

  it('can be built before the draft has loaded, and never falls back to the live version without a draft id', () => {
    const loading = pointBindings(screenId, 'draft', undefined);
    expect(() => loading.templateUrl()).toThrow('未找到驾驶舱场景草稿');
    expect(() => loading.requirements()).toThrow('未找到驾驶舱场景草稿');
    expect(() => loading.tags('a286-t2-p1', undefined)).toThrow('未找到驾驶舱场景草稿');
    expect(() => loading.previewPoint({ referenceKey: 'a286-t2-p1', tagId: 7 })).toThrow('未找到驾驶舱场景草稿');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('downloads the workbook as a raw response', async () => {
    const response = new Response(new Blob(['workbook']));
    fetchMock.mockResolvedValueOnce(response);

    await expect(downloadPointTemplate(`${draftBase}/template`)).resolves.toBe(response);
    expect(fetchMock).toHaveBeenCalledWith(`${draftBase}/template`, { signal: undefined });
  });
});
