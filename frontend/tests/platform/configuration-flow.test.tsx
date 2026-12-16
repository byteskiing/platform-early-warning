// @vitest-environment jsdom
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BindingDraft, BindingVersion, ImportRequirement, SceneInput, SceneInstance, ScreenBindings,
} from '@/providers/generated/early-warning-api-client';
import EarlyWarningWorkspaceLayout from '@/workspace/EarlyWarningWorkspaceLayout';
import { ScreenBindings as ConfigurationPage } from '@/workspace/OpcBindingsPage';
import {
  bindingsPath, liveVersion, planDraft, planOptions, planTypes, screenId, themed,
} from './configuration-fixtures';

// The page measures its container and scrolls its tables; jsdom provides neither.
beforeAll(() => {
  configure({ asyncUtilTimeout: 5000 });
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollTo = () => {};
});
afterEach(cleanup);
// The scene selection memory outlives a test when the fixtures share a screen id.
beforeEach(() => { sessionStorage.clear(); });

interface Call {
  method: string;
  path: string;
  body: any;
}

const sections = { unit: '单元参数' };
const typeOf = (input: { sceneTypeKey?: string | null }) =>
  planTypes.types!.find((type) => type.sceneTypeKey === input.sceneTypeKey);

/** The points a plan requires: every parameter of each in-service device, plus the optional ones it switched on. */
function pointsFor(bindings: ScreenBindings, tags: Record<string, number | null>): ImportRequirement[] {
  const scenes = new Map((bindings.scenes ?? []).map((scene) => [scene.sceneKey ?? '', scene]));
  const rows: ImportRequirement[] = [];
  for (const node of bindings.plan?.instances ?? []) {
    const scene = scenes.get(node.sceneKey ?? '');
    if (node.inService === false || !scene?.parameterTemplateId) continue;
    for (const parameter of typeOf(node)?.parameters ?? []) {
      const parameterKey = parameter.parameterKey ?? '';
      if (!parameter.required && !node.optionalParameters?.includes(parameterKey)) continue;
      const referenceKey = `a${scene.assetId}-t${scene.parameterTemplateId}-${parameterKey}`;
      const tagId = tags[referenceKey] ?? null;
      rows.push({
        referenceKey, sceneKeys: [node.sceneKey ?? ''], assetId: scene.assetId, templateId: scene.parameterTemplateId,
        parameterKey, label: parameter.name, unit: parameter.unit, status: tagId ? 'bound' : 'unbound',
        currentTagId: tagId, currentTagName: tagId ? `PT-${tagId}` : null, section: 'unit', usedSections: ['unit'],
      });
    }
  }
  return rows;
}

function withService(source: ScreenBindings, sceneKey: string, inService: boolean): ScreenBindings {
  return {
    ...source,
    plan: source.plan && {
      ...source.plan,
      instances: (source.plan.instances ?? []).map((node) => (node.sceneKey === sceneKey ? { ...node, inService } : node)),
    },
  };
}

/** What the bindings API makes of one draft: enough of the contract to walk the whole loop in a browser-like DOM. */
function startServer(initial: { draft?: BindingDraft; versions?: BindingVersion[]; failVersions?: boolean; failTypes?: boolean } = {}) {
  // v1 was published before either scrubber was added to the plan.
  const older: ScreenBindings = {
    ...planDraft.bindings!,
    scenes: (planDraft.bindings!.scenes ?? []).filter((scene) => !['S0021', 'S0022'].includes(scene.sceneKey ?? '')),
    plan: { ...planDraft.bindings!.plan!, instances: (planDraft.bindings!.plan!.instances ?? []).filter((node) => !['S0021', 'S0022'].includes(node.sceneKey ?? '')) },
  };
  const state = {
    draft: initial.draft ?? planDraft,
    versions: initial.versions ?? [liveVersion],
    published: { [liveVersion.version!]: planDraft.bindings!, 1: older } as Record<number, ScreenBindings>,
    tags: { 'a286-t2-GASIFIER_TEMP': 71, 'a286-t2-OXYGEN_COAL_RATIO': 72 } as Record<string, number>,
  };
  let draftNumber = 9;
  let version = state.versions[0]?.version ?? 0;
  let checkNumber = 0;
  let sceneNumber = 40;
  const calls: Call[] = [];
  const staged = new Map<string, { referenceKey: string; targetTagId: number; label?: string | null; parameterKey?: string | null }>();

  const respond = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  const conflict = () => respond({ status: 409 }, 409);
  const base = bindingsPath;
  const draftId = () => state.draft.draftId!;
  const current = (requested: string) => (requested === draftId() ? null : conflict());
  const parentOf = (instances: SceneInstance[], sceneKey: string | null | undefined) => {
    const parentId = instances.find((row) => row.sceneKey === sceneKey)?.parentInstanceId;
    return instances.find((row) => row.sceneInstanceId === parentId)?.sceneKey ?? null;
  };

  const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input), 'http://platform.test');
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: url.pathname + url.search, body });
    const path = url.pathname;
    const draftPoint = path.match(new RegExp(`^${base}/draft/([^/]+)/opc-bindings/(.+)$`));
    const livePoint = path.match(new RegExp(`^${base}/opc-bindings/(.+)$`));

    if (method === 'GET') {
      if (path === `${base}/draft`) return respond(state.draft);
      if (path === `${base}/scene-types`) return initial.failTypes ? respond({ error: 'unavailable' }, 503) : respond(planTypes);
      if (path === `${base}/versions`) return initial.failVersions ? respond({ error: 'unavailable' }, 503) : respond(state.versions);
      if (path === `${base}/options/scenes`) {
        const plan = state.draft.bindings?.plan;
        return respond({
          ...planOptions,
          directory: plan ? (plan.instances ?? []).map((node) => ({
            sceneKey: node.sceneKey, sceneNumber: node.sceneNumber, numberLabel: node.sceneKey, sceneTypeKey: node.sceneTypeKey,
            displayName: node.displayName, parentSceneKey: parentOf(plan.instances ?? [], node.sceneKey), inService: node.inService,
          })) : [{ sceneKey: 'R1201', sceneNumber: 1, numberLabel: 'R1201', sceneTypeKey: 'gasifier', inService: true }],
        });
      }
      if (path === `${base}/scene-plan`) {
        const plan = state.draft.bindings?.plan;
        const scenes = new Map((state.draft.bindings?.scenes ?? []).map((scene) => [scene.sceneKey, scene]));
        return respond({
          draftId: draftId(), templateRevision: plan?.templateRevision, plannedEquipmentAssetIds: plan?.plannedEquipmentAssetIds,
          instances: (plan?.instances ?? []).map((node) => ({
            reference: node.sceneKey, parentReference: parentOf(plan!.instances ?? [], node.sceneKey),
            sceneTypeKey: node.sceneTypeKey, assetId: scenes.get(node.sceneKey ?? '')?.assetId ?? null,
            parameterTemplateId: scenes.get(node.sceneKey ?? '')?.parameterTemplateId ?? null, displayName: node.displayName,
            sceneInstanceId: node.sceneInstanceId, sortOrder: node.sortOrder, inService: node.inService,
            optionalParameters: node.optionalParameters, collectionAssetId: node.collectionAssetId,
            displaySource: node.displaySource, anchorKey: node.anchorKey,
          })),
        });
      }
      const published = path.match(new RegExp(`^${base}/versions/(\\d+)$`));
      if (published) {
        return respond({ version: state.versions.find((item) => item.version === Number(published[1])), bindings: state.published[Number(published[1])] });
      }
      if (draftPoint) {
        const rejected = current(draftPoint[1]);
        if (rejected) return rejected;
        if (draftPoint[2] === 'requirements') {
          return respond({ bindingRevision: `draft-${draftId()}`, sections, rows: pointsFor(state.draft.bindings!, state.tags) });
        }
      }
      if (livePoint && livePoint[1] === 'requirements') {
        return respond({ bindingRevision: `live-${version}`, sections, rows: pointsFor(state.published[version] ?? {}, state.tags) });
      }
      if (livePoint && livePoint[1] === 'imports/old-batch') {
        return respond({ batchId: 'old-batch', status: 'previewed', rows: [] });
      }
      if ((draftPoint && draftPoint[2].endsWith('/tags')) || (livePoint && livePoint[1].endsWith('/tags'))) {
        return respond([{ id: 77, name: 'PT-303-DP', assetPath: '气化装置 / 文丘里洗涤器 A', engineeringUnits: 'kPa' }]);
      }
      const coverage = path.match(new RegExp(`^${base}/options/scenes/([^/]+)/assets/(\\d+)/coverage$`));
      if (coverage) {
        const sceneKey = decodeURIComponent(coverage[1]);
        if (sceneKey === 'R1201') return respond({ requiredParameterKeys: [], templates: [] });
        if (sceneKey === 'S0019') {
          const override = url.searchParams.get('overrideOptional') === 'true';
          const optional = override ? url.searchParams.getAll('optionalParameter') : ['OXYGEN_COAL_RATIO'];
          const required = ['GASIFIER_TEMP', ...optional];
          return respond({
            requiredParameterKeys: required,
            templates: [{ templateId: 2, missingParameterKeys: optional.includes('OXYGEN_COAL_RATIO') ? ['OXYGEN_COAL_RATIO'] : [], boundCount: 1 }],
          });
        }
        return respond({
          requiredParameterKeys: ['VENTURI_DP'],
          templates: [{ templateId: 4, missingParameterKeys: [], boundCount: 1 }, { templateId: 2, missingParameterKeys: ['VENTURI_DP'], boundCount: 0 }],
        });
      }
    }

    if (method === 'PUT' && path === `${base}/draft`) {
      const rejected = current(body.draftId);
      if (rejected) return rejected;
      state.draft = { draftId: `draft-${++draftNumber}`, bindings: body.bindings };
      return respond(state.draft);
    }

    if (method === 'PUT' && path === `${base}/scene-plan`) {
      const rejected = current(body.draftId);
      if (rejected) return rejected;
      const previous = state.draft.bindings!;
      const plan = previous.plan!;
      const instances: SceneInput[] = (body.instances ?? []).map((row: SceneInput) => {
        const reference = row.reference?.startsWith('new-') ? `S00${sceneNumber++}` : row.reference!;
        return { ...row, reference, sceneInstanceId: plan.instances?.find((node) => node.sceneKey === reference)?.sceneInstanceId ?? `id-${reference}` };
      });
      const scenes = instances
        .filter((row) => row.assetId != null)
        .map((row) => ({ sceneKey: row.reference, assetId: row.assetId!, parameterTemplateId: row.parameterTemplateId ?? null }));
      state.draft = {
        draftId: `draft-${++draftNumber}`,
        bindings: {
          ...previous, scenes,
          plan: {
            ...plan, plannedEquipmentAssetIds: body.plannedEquipmentAssetIds,
            instances: instances.map((row) => ({
              sceneKey: row.reference, sceneInstanceId: row.sceneInstanceId, sceneNumber: Number(row.reference!.slice(1)),
              sceneTypeKey: row.sceneTypeKey, parentInstanceId: instances.find((item) => item.reference === row.parentReference)?.sceneInstanceId,
              displayName: row.displayName, sortOrder: row.sortOrder, inService: row.inService, optionalParameters: row.optionalParameters,
              collectionAssetId: row.collectionAssetId, displaySource: row.displaySource, anchorKey: row.anchorKey,
            })),
          },
        },
      };
      return respond(state.draft);
    }

    if (method === 'POST' && draftPoint && draftPoint[2] === 'preview') {
      return respond({ error: 'invalid workbook' }, 422);
    }
    if (method === 'POST' && draftPoint && draftPoint[2] === 'preview-point') {
      const rejected = current(draftPoint[1]);
      if (rejected) return rejected;
      const point = pointsFor(state.draft.bindings!, state.tags).find((row) => row.referenceKey === body.referenceKey)!;
      const row = { referenceKey: point.referenceKey!, parameterKey: point.parameterKey, label: point.label, targetTagId: body.tagId };
      staged.set('batch-1', row);
      return respond({ batchId: 'batch-1', rows: [{ ...row, currentTagId: point.currentTagId, currentTagName: point.currentTagName, targetTagName: 'PT-303-DP' }] });
    }
    if (method === 'POST' && ((draftPoint && draftPoint[2] === 'apply') || (livePoint && livePoint[1] === 'apply'))) {
      const row = staged.get(body.batchId);
      if (!row) return respond({ status: 404 }, 404);
      state.tags[row.referenceKey] = row.targetTagId;
      return respond({ batchId: body.batchId, status: 'applied' });
    }
    if (method === 'POST' && path === `${base}/check`) {
      const rejected = current(body.draftId);
      if (rejected) return rejected;
      const bindings = state.draft.bindings!;
      const rows = pointsFor(bindings, state.tags);
      const assigned = new Set((bindings.scenes ?? []).map((scene) => scene.sceneKey));
      const equipment = (bindings.plan?.instances ?? []).filter((node) => typeOf(node)?.kind === 'equipment');
      const issues = [
        ...rows.filter((row) => row.status !== 'bound')
          .map((row) => ({ sheet: 'Points', key: `${row.sceneKeys![0]}/${row.parameterKey}`, code: 'unbound' })),
        ...equipment.filter((node) => node.inService !== false && !assigned.has(node.sceneKey))
          .map((node) => ({ sheet: 'Scenes', key: node.sceneKey, code: 'scene_asset_required' })),
      ];
      return respond({
        draftId: draftId(), canPublish: issues.length === 0, bindingRevision: `checked-${++checkNumber}`,
        requiredPoints: rows.length, boundPoints: rows.filter((row) => row.status === 'bound').length, issues,
        equipmentCoverage: {
          plannedCount: bindings.plan?.plannedEquipmentAssetIds?.length ?? null,
          assignedCount: equipment.filter((node) => assigned.has(node.sceneKey ?? '')).length,
          inServiceCount: equipment.filter((node) => node.inService !== false).length,
        },
      });
    }
    if (method === 'POST' && path === `${base}/apply`) {
      const rejected = current(body.draftId);
      if (rejected) return rejected;
      if (state.draft.bindings?.plan && body.bindingRevision !== `checked-${checkNumber}`) return conflict();
      const published: BindingVersion = { version: ++version, appliedBy: 7, appliedAt: '2026-12-12T09:30:00Z', draftId: draftId() };
      state.versions.unshift(published);
      state.published[published.version!] = structuredClone(state.draft.bindings!);
      return respond(published);
    }
    const restore = path.match(new RegExp(`^${base}/versions/(\\d+)/restore-draft$`));
    if (method === 'POST' && restore) {
      const rejected = current(body.draftId);
      if (rejected) return rejected;
      state.draft = { draftId: `draft-${++draftNumber}`, bindings: structuredClone(state.published[Number(restore[1])]) };
      return respond(state.draft);
    }
    return respond({ status: 404 }, 404);
  });

  const called = (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path);
  return { request, calls, called, state, base };
}

type Server = ReturnType<typeof startServer>;
let location = '';
function LocationProbe() {
  location = useLocation().search;
  return null;
}

function open(server: Server, search = '') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  return {
    ...render(
      themed(client,
        <MemoryRouter initialEntries={[`/early-warning/screens/${screenId}/opc-bindings${search}`]}>
          <Routes>
            <Route path="/early-warning" element={<EarlyWarningWorkspaceLayout />}>
              <Route path="screens/:screenId/opc-bindings" element={<><ConfigurationPage screenId={screenId} request={server.request as unknown as typeof fetch} /><LocationProbe /></>} />
            </Route>
          </Routes>
        </MemoryRouter>),
    ),
    client,
  };
}

const taskLink = (name: string) => screen.getByRole('link', { name });
const treeItem = (name: RegExp | string) => screen.getByRole('treeitem', { name });
const treeItemEventually = (name: RegExp | string) => screen.findByRole('treeitem', { name });

describe('configuration loop on a published screen', () => {
  it('binds the points of a batch that exists only in the draft, then checks and publishes it', async () => {
    // v2 is live without the scrubber. The draft has put the scrubber in service, so it has one unbound point.
    const server = startServer({ draft: { draftId: 'draft-9', bindings: withService(planDraft.bindings!, 'S0021', true) } });
    open(server);
    expect(await screen.findByText(/草稿待发布/)).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    await waitFor(() => expect(location).toBe('?tab=scenes'));
    expect(taskLink('场景实例').getAttribute('aria-current')).toBe('page');

    fireEvent.click(taskLink('参数与点位'));
    expect(await screen.findByText('洗涤器差压')).toBeTruthy();
    // The dead end of the old page: it read the live version, where the new device does not exist.
    expect(server.called('GET', `${server.base}/draft/draft-9/opc-bindings/requirements`)).toHaveLength(1);
    expect(server.called('GET', `${server.base}/opc-bindings/requirements`)).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: '绑定 Tag 洗涤器差压' }));
    const dialog = await screen.findByRole('dialog', { name: '洗涤器差压 · 绑定 Tag' });
    fireEvent.mouseDown(within(dialog).getByRole('combobox'));
    fireEvent.click(await screen.findByRole('option', { name: /PT-303-DP/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: '预览变更' }));
    expect(await within(dialog).findByText('待应用')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: '应用绑定' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '应用绑定' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(server.called('POST', `${server.base}/opc-bindings/apply`)[0].body).toEqual({ batchId: 'batch-1' });
    expect(server.state.tags['a303-t4-VENTURI_DP']).toBe(77);
    // The draft is still unpublished: its points keep being read by draft id.
    expect(server.called('GET', `${server.base}/draft/draft-9/opc-bindings/requirements`).length).toBeGreaterThan(1);
    expect(server.called('GET', `${server.base}/opc-bindings/requirements`)).toHaveLength(0);

    fireEvent.click(taskLink('质检与发布'));
    expect(await screen.findByText('质检通过，没有待处理问题')).toBeTruthy();
    expect(screen.getByText('本次发布变更（1）')).toBeTruthy();
    expect(screen.getByText('已绑定 3 / 共 3')).toBeTruthy();
    expect(server.called('POST', `${server.base}/check`)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '发布' }));
    expect(await screen.findByText('已发布 v3')).toBeTruthy();
    const apply = server.called('POST', `${server.base}/apply`);
    expect(apply).toHaveLength(1);
    // Published with the exact revision the operator just reviewed, without silently re-checking first.
    expect(apply[0].body.draftId).toBe('draft-9');
    expect(apply[0].body.bindingRevision).toBe('checked-1');
    await waitFor(() => expect(screen.getAllByText('生效版 v3').length).toBeGreaterThan(0));

    // The draft is now the live version: the page reads points without a draft id.
    fireEvent.click(taskLink('参数与点位'));
    await waitFor(() => expect(server.called('GET', `${server.base}/opc-bindings/requirements`)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText('草稿')).toBeNull());
    expect(await screen.findByText('PT-77')).toBeTruthy();
  }, 30000);

  it('creates and enables a group without an asset from a new screen', async () => {
    const bindings: ScreenBindings = {
      scenes: [{ sceneKey: 'S0011', assetId: 1 }], hazards: [],
      plan: { ...planDraft.bindings!.plan!, plannedEquipmentAssetIds: null,
        instances: planDraft.bindings!.plan!.instances!.filter((node) => node.sceneKey === 'S0011') },
    };
    const server = startServer({ draft: { draftId: 'draft-9', bindings }, versions: [] });
    open(server);
    fireEvent.click(await screen.findByRole('button', { name: '新增实例' }));
    const drawer = await screen.findByRole('dialog', { name: '新增实例' });
    fireEvent.click(await within(drawer).findByRole('checkbox', { name: '暂不指定资产' }));
    const name = within(drawer).getByRole('textbox', { name: '显示名称' });
    fireEvent.change(name, { target: { value: 'A ' } });
    expect(name).toHaveProperty('value', 'A ');
    fireEvent.change(name, { target: { value: 'A 区' } });
    fireEvent.click(within(drawer).getByRole('button', { name: '保存草稿' }));

    const groupNode = await treeItemEventually(/S0040/);
    const added = server.called('PUT', `${server.base}/scene-plan`)[0].body.instances.find(
      (item: { reference: string }) => item.reference === 'new-1',
    );
    expect(added).toMatchObject({ parentReference: 'S0011', sceneTypeKey: 'gasification-plant', assetId: null, displayName: 'A 区', inService: false });

    fireEvent.click(groupNode);
    await screen.findByRole('heading', { name: 'S0040 A 区' });
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));
    await waitFor(() => expect(server.called('PUT', `${server.base}/scene-plan`)).toHaveLength(2));
    const enabled = server.called('PUT', `${server.base}/scene-plan`)[1].body.instances.find(
      (item: { reference: string }) => item.reference === 'S0040',
    );
    expect(enabled).toMatchObject({ parentReference: 'S0011', assetId: null, inService: true });
  }, 30000);

  it('remaps the asset of a fixed screen position', async () => {
    const server = startServer({ draft: { draftId: 'draft-9', bindings: {
      scenes: [{ sceneKey: 'R1201', assetId: 286, parameterTemplateId: 2 }], hazards: [],
    } } });
    open(server, '?tab=scenes');
    fireEvent.click(await treeItemEventually(/R1201/));
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '资产' }));
    fireEvent.click(await screen.findByRole('option', { name: /文丘里洗涤器 A/ }));
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));
    await waitFor(() => expect(server.called('PUT', `${server.base}/draft`)).toHaveLength(1));
    expect(server.called('PUT', `${server.base}/draft`)[0].body.bindings.scenes)
      .toEqual([{ sceneKey: 'R1201', assetId: 303, parameterTemplateId: null }]);
  }, 30000);

  it('edits the planned equipment independently of the scene instances', async () => {
    const server = startServer();
    open(server);
    fireEvent.click(await screen.findByRole('button', { name: '计划范围' }));
    const dialog = await screen.findByRole('dialog', { name: '计划范围' });
    expect(location).toContain('plan=1');
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: '计划设备' }));
    fireEvent.click(await screen.findByRole('option', { name: /备用设备/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: '保存草稿' }));
    await waitFor(() => expect(server.called('PUT', `${server.base}/scene-plan`)).toHaveLength(1));
    const saved = server.called('PUT', `${server.base}/scene-plan`)[0].body;
    expect(saved.plannedEquipmentAssetIds).toEqual([286, 303, 310, 400]);
    expect(saved.instances).toHaveLength(planDraft.bindings!.plan!.instances!.length);
    await waitFor(() => expect(location).not.toContain('plan=1'));
    expect(await screen.findByText('设备投用 1 / 2 已建，计划 4')).toBeTruthy();
  }, 30000);

  it('commissions a device from its detail view, which rotates the draft and reloads its points', async () => {
    const server = startServer();
    open(server);
    expect(await screen.findByText('设备投用 1 / 2 已建，计划 3')).toBeTruthy();

    fireEvent.click(treeItem(/S0021/));
    await screen.findByRole('heading', { name: 'S0021 文丘里洗涤器 A' });
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    const serviceSwitch = screen.getByRole('switch');
    expect(serviceSwitch).toHaveProperty('checked', false);
    // An assigned instance keeps its asset; moving it to another device is a new instance.
    expect(screen.queryByRole('combobox', { name: '资产' })).toBeNull();
    expect(screen.getByText('文丘里洗涤器 A · 0802 装置 / 气化装置 / 文丘里洗涤器 A')).toBeTruthy();
    fireEvent.click(serviceSwitch);
    expect(serviceSwitch).toHaveProperty('checked', true);
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));

    await waitFor(() => expect(screen.queryByRole('switch')).toBeNull());
    const put = server.called('PUT', `${server.base}/scene-plan`);
    expect(put).toHaveLength(1);
    const sent = put[0].body.instances.find((item: { reference: string }) => item.reference === 'S0021');
    expect(sent).toMatchObject({ inService: true, sceneInstanceId: 'id-21', assetId: 303, parentReference: 'S0015' });
    expect(put[0].body.templateRevision).toBe('rev-1');
    expect(put[0].body.plannedEquipmentAssetIds).toEqual([286, 303, 310]);
    expect(put[0].body.instances.find((item: { reference: string }) => item.reference === 'S0019'))
      .toMatchObject({ inService: true, sceneInstanceId: 'id-19' });
    // Publishing stays a separate step.
    expect(server.called('POST', `${server.base}/apply`)).toHaveLength(0);
    await screen.findByText('设备投用 2 / 2 已建，计划 3');

    // The write returned a new draft id; the points follow it, and the new device now has a point to bind.
    fireEvent.click(taskLink('参数与点位'));
    expect(await screen.findByText('洗涤器差压')).toBeTruthy();
    expect(server.called('GET', `${server.base}/draft/draft-10/opc-bindings/requirements`).length).toBeGreaterThan(0);
    expect(server.called('GET', `${server.base}/opc-bindings/requirements`)).toHaveLength(0);
  }, 30000);

  it('rejects a stale instance editor without overwriting a newer draft', async () => {
    const server = startServer();
    open(server);
    fireEvent.click(await treeItemEventually(/S0021/));
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    fireEvent.click(screen.getByRole('switch'));
    server.state.draft = { ...server.state.draft, draftId: 'someone-elses-draft' };
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));
    expect(await screen.findByText('配置版本已变更，请刷新页面')).toBeTruthy();
    expect(server.called('PUT', `${server.base}/scene-plan`)).toHaveLength(0);
    expect(server.state.draft.draftId).toBe('someone-elses-draft');
  }, 30000);

  it('restores an older version as a new draft and takes the operator to the check', async () => {
    const server = startServer({ draft: { draftId: 'draft-3', bindings: planDraft.bindings! }, versions: [liveVersion, { version: 1, appliedBy: 1, appliedAt: '2026-12-11T08:00:00Z', draftId: 'draft-1' }] });
    open(server, '?tab=versions');
    fireEvent.click(within(await screen.findByRole('row', { name: /^v1/ })).getByRole('button', { name: '恢复为草稿' }));
    const dialog = await screen.findByRole('dialog', { name: '恢复为草稿' });
    fireEvent.click(within(dialog).getByRole('button', { name: '恢复为草稿' }));
    expect(server.called('POST', `${server.base}/versions/1/restore-draft`)[0].body).toEqual({ draftId: 'draft-3' });
    await screen.findByRole('table', { name: '质检问题' });
    await screen.findByText('本次发布变更（2）');
    expect(screen.getAllByText('移除实例')).toHaveLength(2);
    expect(location).toBe('?tab=publish');
    // The live version is untouched until the restored draft passes the check again.
    expect(server.state.versions[0].version).toBe(2);
  }, 30000);

  it('does not overwrite a draft changed while version restoration is being confirmed', async () => {
    const server = startServer({
      draft: { draftId: 'draft-3', bindings: planDraft.bindings! },
      versions: [liveVersion, { version: 1, appliedBy: 1, draftId: 'draft-1' }],
    });
    const { client } = open(server, '?tab=versions');
    fireEvent.click(within(await screen.findByRole('row', { name: /^v1/ })).getByRole('button', { name: '恢复为草稿' }));
    const dialog = await screen.findByRole('dialog', { name: '恢复为草稿' });
    const newer = { ...server.state.draft, draftId: 'someone-elses-draft' };
    server.state.draft = newer;
    act(() => { client.setQueryData(['early-warning-scene-configuration', screenId], (current: any) => ({ ...current, draft: newer })); });
    fireEvent.click(within(dialog).getByRole('button', { name: '恢复为草稿' }));
    expect(await within(dialog).findByText('配置版本已变更，请刷新页面')).toBeTruthy();
    expect(server.called('POST', `${server.base}/versions/1/restore-draft`)[0].body).toEqual({ draftId: 'draft-3' });
    expect(server.state.draft.draftId).toBe('someone-elses-draft');
  }, 30000);

  it('keeps selections explicit under filters and clears them on scope change', async () => {
    const server = startServer({ draft: { draftId: 'draft-9', bindings: withService(planDraft.bindings!, 'S0021', true) } });
    open(server, '?tab=points');
    fireEvent.click(await screen.findByRole('checkbox', { name: '选择点位 气化炉温度' }));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '点位状态' }));
    fireEvent.click(await screen.findByRole('option', { name: '待绑 Tag 1' }));
    expect(screen.getByText('（1 项不在筛选内）')).toBeTruthy();
    expect(screen.getByRole('button', { name: '导出所选点位表（1 项）' })).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '点位作用域' }));
    fireEvent.click(await screen.findByRole('option', { name: '生效版 v2' }));
    await waitFor(() => expect(server.called('GET', `${server.base}/opc-bindings/requirements`).length).toBeGreaterThan(0));
    expect(screen.queryByText('（1 项不在筛选内）')).toBeNull();
    expect(screen.getByRole('button', { name: '导出全部点位表（Excel）' })).toBeTruthy();
  }, 30000);

  it('drops an old staged batch before a replacement workbook fails', async () => {
    const server = startServer();
    open(server, '?tab=points&batch=old-batch');
    expect(await screen.findByRole('button', { name: '应用绑定' })).toBeTruthy();
    expect(screen.getByText('应用后共用此绑定的画面立即生效。')).toBeTruthy();
    const file = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(file, { target: { files: [new File(['bad'], 'bad.xlsx')] } });
    expect(await screen.findByText('无法解析工作簿，请重新导出点位表')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '应用绑定' })).toBeNull();
    expect(location).not.toContain('batch=');
    expect(server.called('POST', `${server.base}/opc-bindings/apply`)).toHaveLength(0);
  }, 30000);

  it('reports a failed scene catalog instead of treating every instance as a group', async () => {
    const server = startServer({ failTypes: true });
    open(server, '?tab=scenes');
    expect(await screen.findByText('无法读取场景类型')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '新增实例' })).toBeNull();
    expect(screen.queryByText('设备投用 0 / 0 已建，计划 3')).toBeNull();
    fireEvent.click(taskLink('质检与发布'));
    await waitFor(() => expect(server.called('POST', `${server.base}/check`).length).toBeGreaterThan(0));
    expect(screen.getByRole('button', { name: '发布' })).toHaveProperty('disabled', true);
  }, 30000);

  it('reports a failed version lookup and does not publish without knowing the live version', async () => {
    const server = startServer({ failVersions: true });
    open(server, '?tab=publish');
    expect(await screen.findByText('无法读取版本列表')).toBeTruthy();
    await waitFor(() => expect(server.called('POST', `${server.base}/check`).length).toBeGreaterThan(0));
    expect(screen.getByRole('button', { name: '发布' })).toHaveProperty('disabled', true);
    expect(server.called('POST', `${server.base}/apply`)).toHaveLength(0);
  }, 30000);

  it('waits for the requested point scope before fetching or clamping a deep-linked page', async () => {
    const server = startServer();
    let releaseVersions!: () => void;
    const gate = new Promise<void>((resolve) => { releaseVersions = resolve; });
    const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith(`${server.base}/versions`)) await gate;
      return server.request(input, init);
    });
    open({ ...server, request }, '?tab=points&scope=active&page=2&pageSize=10');
    expect(await screen.findByText('正在读取点位清单…')).toBeTruthy();
    expect(location).toContain('page=2');
    expect(server.called('GET', `${server.base}/draft/draft-9/opc-bindings/requirements`)).toHaveLength(0);
    expect(server.called('GET', `${server.base}/opc-bindings/requirements`)).toHaveLength(0);
    releaseVersions();
    await screen.findByRole('table', { name: '当前点位绑定' });
    expect(server.called('GET', `${server.base}/opc-bindings/requirements`)).toHaveLength(1);
    expect(server.called('GET', `${server.base}/draft/draft-9/opc-bindings/requirements`)).toHaveLength(0);
    await waitFor(() => expect(location).toContain('page=1'));
  }, 30000);

  it('clears point filters when the operator opens versions from the navigation', async () => {
    const server = startServer();
    open(server, '?tab=points&scene=S0015&status=unbound&page=2');
    await screen.findByRole('table', { name: '当前点位绑定' });
    expect(location).toContain('status=unbound');
    fireEvent.click(taskLink('版本'));
    await screen.findByRole('table', { name: '已发布版本' });
    expect(location).toBe('?tab=versions');
  }, 30000);

  it('refreshes the publish check on a 409 revision conflict instead of overwriting newer bindings', async () => {
    const server = startServer({ draft: { draftId: 'draft-9', bindings: withService(planDraft.bindings!, 'S0021', true) } });
    server.state.tags['a303-t4-VENTURI_DP'] = 77;
    let rejectFirstApply = true;
    const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://platform.test');
      if ((init?.method ?? 'GET').toUpperCase() === 'POST' && url.pathname === `${server.base}/apply` && rejectFirstApply) {
        rejectFirstApply = false;
        return new Response(JSON.stringify({ status: 409 }), { status: 409, headers: { 'Content-Type': 'application/json' } });
      }
      return server.request(input, init);
    });
    open({ ...server, request }, '?tab=publish');
    expect(await screen.findByText('质检通过，没有待处理问题')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '发布' }));
    expect(await screen.findByText('配置或点位绑定已变更，已重新质检，请复核后再发布')).toBeTruthy();
    await waitFor(() => expect(server.called('POST', `${server.base}/check`).length).toBeGreaterThanOrEqual(2));
  }, 30000);

  it('lets the operator return from a failed point preview and recovers from an interrupted apply', async () => {
    const server = startServer({ draft: { draftId: 'draft-9', bindings: withService(planDraft.bindings!, 'S0021', true) } });
    let failPreview = true;
    let interruptApply = true;
    let appliedOnServer = false;
    const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://platform.test');
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'POST' && url.pathname.endsWith('/preview-point') && failPreview) {
        failPreview = false;
        return new Response(JSON.stringify({
          batchId: null,
          rows: [{ parameterKey: 'VENTURI_DP', label: '洗涤器差压', targetTagName: 'PT-303-DP', issueCode: 'duplicate_equipment_measurement' }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (method === 'POST' && url.pathname === `${server.base}/opc-bindings/apply` && interruptApply) {
        interruptApply = false;
        appliedOnServer = true;
        server.state.tags['a303-t4-VENTURI_DP'] = 77;
        return new Response('timeout', { status: 504 });
      }
      if (method === 'GET' && url.pathname === `${server.base}/opc-bindings/imports/batch-1` && appliedOnServer) {
        return new Response(JSON.stringify({ batchId: 'batch-1', status: 'applied', rows: [] }), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        });
      }
      return server.request(input, init);
    });
    open({ ...server, request }, '?tab=points');
    fireEvent.click(await screen.findByRole('button', { name: '绑定 Tag 洗涤器差压' }));
    const dialog = await screen.findByRole('dialog', { name: '洗涤器差压 · 绑定 Tag' });

    fireEvent.mouseDown(within(dialog).getByRole('combobox'));
    fireEvent.click(await screen.findByRole('option', { name: /PT-303-DP/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: '预览变更' }));
    expect(await within(dialog).findByText('变更未通过校验，未生成批次。')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: '预览变更' })).toBeNull();
    const back = within(dialog).getByRole('button', { name: '返回' });
    fireEvent.click(back);

    fireEvent.mouseDown(within(dialog).getByRole('combobox'));
    fireEvent.click(await screen.findByRole('option', { name: /PT-303-DP/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: '预览变更' }));
    expect(await within(dialog).findByText('待应用')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '应用绑定' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(server.state.tags['a303-t4-VENTURI_DP']).toBe(77);
  }, 30000);

  it('keeps an existing unassigned-template instance clean on open, handles unavailable fields safely, and previews live optional parameters', async () => {
    const customDraft: BindingDraft = {
      draftId: 'draft-9',
      bindings: {
        ...planDraft.bindings!,
        scenes: [
          { sceneKey: 'S0012', assetId: 285 },
          { sceneKey: 'S0019', assetId: 286, parameterTemplateId: 999 },
          { sceneKey: 'S0021', assetId: 303 },
        ],
        plan: {
          ...planDraft.bindings!.plan!,
          instances: planDraft.bindings!.plan!.instances!.map((node) => (
            node.sceneKey === 'S0019' ? { ...node, collectionAssetId: 888, optionalParameters: ['OXYGEN_COAL_RATIO'] } : node
          )),
        },
      },
    };
    const server = startServer({ draft: customDraft });
    open(server, '?tab=scenes');

    // Opening S0021 (has asset, no template) stays clean even after coverage resolves, and disables assigned assets on S0022.
    fireEvent.click(await treeItemEventually(/S0021/));
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    await waitFor(() => expect(server.called('GET', `${server.base}/options/scenes/S0021/assets/303/coverage?overrideOptional=true`).length).toBeGreaterThan(0));
    expect(screen.getByRole('button', { name: '保存草稿' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog', { name: '放弃未保存的修改？' })).toBeNull();

    // Unavailable collectionAssetId (888) and incompatible/missing templateId (999) render safely without crashing,
    // and toggling an optional parameter re-queries coverage with the updated parameter list.
    fireEvent.click(treeItem(/S0019/));
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    expect(screen.getByText('资产 888（不可用）')).toBeTruthy();
    expect(screen.getByText('模板 999（不可用）')).toBeTruthy();
    await waitFor(() => expect(server.calls.some((call) => call.path.includes('/scenes/S0019/assets/286/coverage?overrideOptional=true&optionalParameter=OXYGEN_COAL_RATIO'))).toBe(true));
    fireEvent.click(screen.getByRole('checkbox', { name: /氧煤比/ }));
    await waitFor(() => expect(server.calls.some((call) => call.path.endsWith('/scenes/S0019/assets/286/coverage?overrideOptional=true'))).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    fireEvent.click(await screen.findByRole('button', { name: '放弃' }));

    // Unassigned instance disables assets already assigned to other instances.
    fireEvent.click(treeItem(/S0022/));
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '资产' }));
    const assignedOption = await screen.findByRole('option', { name: /气化炉 A/ });
    expect(assignedOption.getAttribute('aria-disabled')).toBe('true');
  }, 30000);

  it('guards unsaved inline edits when switching tree nodes and pre-fills parent when adding child instances', async () => {
    const server = startServer();
    open(server, '?tab=scenes&scene=S0015');
    fireEvent.click(await screen.findByRole('button', { name: '新增子实例' }));
    const drawer = await screen.findByRole('dialog', { name: '新增实例' });
    expect(within(drawer).getByText(/S0015.*气化单元/)).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: '取消' }));

    fireEvent.click(treeItem(/S0021/));
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(treeItem(/S0019/));
    const discard = await screen.findByRole('dialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(discard).getByRole('button', { name: '继续编辑' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('heading', { name: 'S0021 文丘里洗涤器 A' })).toBeTruthy();

    fireEvent.click(treeItem(/S0019/));
    const confirmDiscard = await screen.findByRole('dialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(confirmDiscard).getByRole('button', { name: '放弃' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('heading', { name: 'S0019 水煤浆气化炉' })).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  }, 30000);

  it('guards a dirty instance when leaving from the header or the workspace navigation', async () => {
    open(startServer(), '?tab=scenes&scene=S0021');
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: '返回驾驶舱' }));
    fireEvent.click(await screen.findByRole('button', { name: '继续编辑' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('switch')).toHaveProperty('checked', true);
    fireEvent.click(taskLink('版本'));
    expect(location).toBe('?tab=scenes&scene=S0021');
    fireEvent.click(await screen.findByRole('button', { name: '放弃' }));
    await screen.findByRole('table', { name: '已发布版本' });
    expect(location).toBe('?tab=versions');
  }, 30000);

  it('uses the live version instance tree when PointsTab is switched to active scope', async () => {
    const prunedDraft: BindingDraft = {
      draftId: 'draft-9',
      bindings: {
        ...planDraft.bindings!,
        scenes: (planDraft.bindings!.scenes ?? []).filter((scene) => scene.sceneKey !== 'S0021'),
        plan: {
          ...planDraft.bindings!.plan!,
          instances: (planDraft.bindings!.plan!.instances ?? []).filter((node) => node.sceneKey !== 'S0021'),
        },
      },
    };
    const server = startServer({ draft: prunedDraft });
    // Add S0021 into the live v2 published plan so live has S0021 while draft removed it.
    server.state.published[2] = withService(planDraft.bindings!, 'S0021', true);
    server.state.tags['a303-t4-VENTURI_DP'] = 77;
    open(server, '?tab=points&scope=active');
    expect(await screen.findByText('洗涤器差压')).toBeTruthy();
    const s21Node = await screen.findByRole('treeitem', { name: /文丘里洗涤器 A.*S0021/ });
    fireEvent.click(s21Node);
    expect(location).toContain('scene=S0021');
    expect(screen.getByText('洗涤器差压')).toBeTruthy();
    expect(screen.queryByText('气化炉温度')).toBeNull();
  }, 30000);
});

describe('scene selection across configuration tabs', () => {
  it('keeps the middle selection when switching between the instance and point tabs', async () => {
    const server = startServer({ draft: { draftId: 'draft-9', bindings: withService(planDraft.bindings!, 'S0021', true) } });
    open(server, '?tab=scenes&scene=S0021');
    await screen.findByRole('heading', { name: 'S0021 文丘里洗涤器 A' });
    fireEvent.click(taskLink('参数与点位'));
    await waitFor(() => expect(location).toBe('?tab=points&scene=S0021'));
    expect(await screen.findByText('洗涤器差压')).toBeTruthy();
    expect(screen.queryByText('气化炉温度')).toBeNull();
    fireEvent.click(taskLink('场景实例'));
    await waitFor(() => expect(location).toBe('?tab=scenes&scene=S0021'));
    expect(await screen.findByRole('heading', { name: 'S0021 文丘里洗涤器 A' })).toBeTruthy();
  }, 30000);

  it('restores the selection after the versions tab drops it from the address bar', async () => {
    const server = startServer();
    open(server, '?tab=scenes&scene=S0021');
    await screen.findByRole('heading', { name: 'S0021 文丘里洗涤器 A' });
    fireEvent.click(taskLink('版本'));
    await screen.findByRole('table', { name: '已发布版本' });
    expect(location).toBe('?tab=versions');
    fireEvent.click(taskLink('场景实例'));
    await waitFor(() => expect(location).toBe('?tab=scenes&scene=S0021'));
    expect(await screen.findByRole('heading', { name: 'S0021 文丘里洗涤器 A' })).toBeTruthy();
  }, 30000);

  it('reads a scene that left the tree as an empty selection', async () => {
    const server = startServer();
    open(server, '?tab=scenes&scene=S0099');
    expect(await screen.findByText('未找到所选场景')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /S0019|S0021/ })).toBeNull();
  }, 30000);

  it('drops the remembered selection when the point list resets to all scenes', async () => {
    const server = startServer({ draft: { draftId: 'draft-9', bindings: withService(planDraft.bindings!, 'S0021', true) } });
    open(server, '?tab=points&scene=S0021');
    expect(await screen.findByText('洗涤器差压')).toBeTruthy();
    expect(screen.queryByText('气化炉温度')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '重置筛选' }));
    await waitFor(() => expect(location).toBe('?tab=points'));
    expect(await screen.findByText('气化炉温度')).toBeTruthy();
    fireEvent.click(taskLink('场景实例'));
    await screen.findByRole('tree');
    expect(location).toBe('?tab=scenes');
    fireEvent.click(taskLink('参数与点位'));
    await screen.findByText('气化炉温度');
    expect(location).toBe('?tab=points');
  }, 30000);
});
