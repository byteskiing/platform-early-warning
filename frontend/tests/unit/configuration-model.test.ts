import { describe, expect, it } from 'vitest';
import {
  ancestorAssets, appendInstances, applyInstanceEdit, assetsWithinScope, bindingChanges, buildSceneTree, compatibleTemplates,
  defaultConfigTab, draftStatus, equipmentSummary, filterPoints, instanceEditOf, issueTarget, nearestScopeAsset, pageWindow,
  parseConfigTab, pointScopePath, pointStatusGroup, removeInstance, replaceSceneBinding, resolvePointScope, sceneCoverage,
  sceneScope, sceneState, selectedTemplateCoverage, uniqueCompleteTemplate,
} from '@/workspace/configuration/configurationModel';
import type {
  BindingIssue, ImportRequirement, SceneDirectoryEntry, ScenePlanInput, SceneType, ScreenBindings,
} from '@/providers/generated/early-warning-api-client';

const entry = (sceneKey: string, sceneNumber: number, parentSceneKey: string | null = null, extra: Partial<SceneDirectoryEntry> = {}) =>
  ({ sceneKey, sceneNumber, numberLabel: sceneKey, parentSceneKey, inService: true, ...extra });

describe('draft status and tab', () => {
  const active = [{ version: 3, appliedBy: 1, appliedAt: '2026-12-12T00:00:00Z', draftId: 'draft-3' }];

  it('waits for both the draft and the versions before judging', () => {
    expect(draftStatus(undefined, active)).toBe('loading');
    expect(draftStatus({ draftId: 'draft-3' }, undefined)).toBe('loading');
    expect(draftStatus({}, active)).toBe('loading');
    expect(draftStatus({ draftId: 'draft-3' }, [{ version: 3 }])).toBe('loading');
  });

  it('tells a never-published screen, unpublished changes and an in-sync draft apart', () => {
    expect(draftStatus({ draftId: 'draft-1' }, [])).toBe('unpublished');
    expect(draftStatus({ draftId: 'draft-4' }, active)).toBe('pending');
    expect(draftStatus({ draftId: 'draft-3' }, active)).toBe('published');
    expect(defaultConfigTab('pending')).toBe('scenes');
    expect(defaultConfigTab('published')).toBe('points');
    expect(parseConfigTab('points')).toBe('points');
    expect(parseConfigTab('bindings')).toBeUndefined();
  });
});

describe('point scope', () => {
  it('reads the draft while it has unpublished changes and the live version once in sync', () => {
    expect(resolvePointScope(null, 'pending')).toBe('draft');
    expect(resolvePointScope(null, 'unpublished')).toBe('draft');
    expect(resolvePointScope(null, 'published')).toBe('active');
    expect(resolvePointScope('active', 'pending')).toBe('active');
    expect(resolvePointScope('draft', 'published')).toBe('draft');
  });

  it('never offers a live version for a screen that has none', () => {
    expect(resolvePointScope('active', 'unpublished')).toBe('draft');
  });

  it('addresses draft points under the draft id', () => {
    const base = '/api/v1/early-warning/screens/site/bindings';
    expect(pointScopePath('site', 'draft', 'd-1', '/requirements')).toBe(`${base}/draft/d-1/opc-bindings/requirements`);
    expect(pointScopePath('site', 'active', undefined, '/requirements')).toBe(`${base}/opc-bindings/requirements`);
  });

  it('groups every status that is not a Tag choice into issues', () => {
    expect(pointStatusGroup('unbound')).toBe('unbound');
    expect(pointStatusGroup('bound')).toBe('bound');
    for (const status of ['scene_unbound', 'parameter_missing', 'subscription_required', 'tag_inactive', 'unauthorized', undefined]) {
      expect(pointStatusGroup(status)).toBe('issue');
    }
  });
});

describe('scene tree', () => {
  // Deliberately unordered, with one orphan whose parent is not in the directory.
  const tree = buildSceneTree([
    entry('S0019', 19, 'S0015', { sceneTypeKey: 'gasifier' }),
    entry('S0011', 11, null, { sceneTypeKey: 'factory' }),
    entry('S0021', 21, 'S0015', { sceneTypeKey: 'scrubber', inService: false }),
    entry('S0012', 12, 'S0011', { sceneTypeKey: 'plant' }),
    entry('S0015', 15, 'S0012', { sceneTypeKey: 'unit' }),
    entry('S0040', 40, 'S0999', { sceneTypeKey: 'gasifier' }),
  ]);

  it('places each parent right before its children and records the depth', () => {
    expect(tree.nodes.map((node) => node.entry.sceneKey)).toEqual(['S0011', 'S0012', 'S0015', 'S0019', 'S0021', 'S0040']);
    expect(tree.nodes.map((node) => node.depth)).toEqual([0, 1, 2, 3, 3, 0]);
  });

  it('scopes a container to itself and every descendant', () => {
    expect([...sceneScope(tree, 'S0012')]).toEqual(['S0012', 'S0015', 'S0019', 'S0021']);
    expect([...sceneScope(tree, 'S0019')]).toEqual(['S0019']);
    expect([...sceneScope(tree, 'missing')]).toEqual(['missing']);
  });

  it('filters points by the scoped scenes, the primary or any used section, and the search text', () => {
    const rows = [
      { referenceKey: 'a', sceneKeys: ['S0019'], section: 'unit-parameters', usedSections: ['unit-parameters', 'equipment-details'], label: '气化炉温度', parameterKey: 'GASIFIER_TEMP' },
      { referenceKey: 'b', sceneKeys: ['S0021'], section: 'equipment-details', label: '洗涤塔液位', currentTagName: 'LT-01' },
      { referenceKey: 'c', sceneKeys: ['S0040'], section: 'unit-parameters', label: '另一台炉温度', templateName: '炉模板' },
    ] as ImportRequirement[];
    expect(filterPoints(rows, { sceneKeys: sceneScope(tree, 'S0012'), needle: '' }).map((row) => row.referenceKey)).toEqual(['a', 'b']);
    expect(filterPoints(rows, { section: 'equipment-details', needle: '' }).map((row) => row.referenceKey)).toEqual(['a', 'b']);
    expect(filterPoints(rows, { needle: 'LT-01' }).map((row) => row.referenceKey)).toEqual(['b']);
    expect(filterPoints(rows, { needle: '炉模板' }).map((row) => row.referenceKey)).toEqual(['c']);
    expect(filterPoints(rows, { sceneKeys: sceneScope(tree, 'S0019'), needle: '液位' })).toEqual([]);
  });
});

describe('coverage', () => {
  const binding = { sceneKey: 'S0019', assetId: 286, parameterTemplateId: 2 };
  const row = (parameterKey: string, status: string, extra: Partial<ImportRequirement> = {}) =>
    ({ referenceKey: parameterKey, sceneKeys: ['S0019'], assetId: 286, templateId: 2, parameterKey, status, ...extra }) as ImportRequirement;

  it('has no coverage for scenes without point requirements', () => {
    expect(sceneCoverage([], 'S0011', undefined)).toBeUndefined();
    expect(sceneCoverage(undefined, 'S0019', binding)).toBeUndefined();
  });

  it('counts covered, bound and missing parameters of the resolved template', () => {
    const rows = [row('GASIFIER_TEMP', 'bound'), row('OXYGEN_COAL_RATIO', 'unbound'), row('CARBON_CONVERSION', 'parameter_missing')];
    expect(sceneCoverage(rows, 'S0019', binding)).toEqual({ total: 3, covered: 2, bound: 1, missing: ['CARBON_CONVERSION'], blocked: undefined });
  });

  it('names the status that blocks a count instead of hiding it', () => {
    expect(sceneCoverage([row('A', 'unauthorized')], 'S0019', binding)?.blocked).toBe('unauthorized');
    expect(sceneCoverage([row('A', 'engineering_unit_mismatch')], 'S0019', binding)?.blocked).toBe('engineering_unit_mismatch');
  });

  it('reports unresolved scene rows and stays silent about rows counted for another asset or template', () => {
    const unresolved = [{ sceneKeys: ['S0012'], parameterKey: 'PLANT_TOTAL_LOAD', status: 'scene_unbound', assetId: 0 }] as ImportRequirement[];
    expect(sceneCoverage(unresolved, 'S0012', undefined)).toEqual({ total: 1, covered: 0, bound: 0, missing: [], blocked: 'scene_unbound' });
    expect(sceneCoverage([row('A', 'bound')], 'S0019', { ...binding, parameterTemplateId: 9 })).toBeUndefined();
    expect(sceneCoverage([{ ...row('A', 'unauthorized'), templateId: 9 }], 'S0019', { ...binding, parameterTemplateId: 9 })?.blocked).toBe('unauthorized');
  });

  it('separates groups, unassigned devices and the in-service state', () => {
    expect(sceneState(entry('S0011', 11), undefined, 'factory')).toBe('group');
    expect(sceneState(entry('S0015', 15), undefined, 'unit')).toBe('group');
    expect(sceneState(entry('S0015', 15), undefined, 'unit', false, true)).toBe('unassigned');
    expect(sceneState(entry('S0021', 21), undefined, 'equipment')).toBe('unassigned');
    expect(sceneState(entry('S0019', 19), binding, 'equipment')).toBe('inservice');
    expect(sceneState(entry('S0021', 21, null, { inService: false }), { ...binding, sceneKey: 'S0021' }, 'equipment')).toBe('outofservice');
    // A fixed position has no grouping kind: every unmapped scene still needs an asset.
    expect(sceneState(entry('R1201', 1201), undefined, 'unit', true)).toBe('unassigned');
  });

  it('suggests a template only when exactly one readable candidate covers every required key', () => {
    expect(selectedTemplateCoverage(['A', 'B'], { templateId: 1, missingParameterKeys: ['B'], boundCount: 3 }))
      .toEqual({ total: 2, covered: 1, missing: ['B'], bound: 3 });
    expect(selectedTemplateCoverage(['A'], { templateId: 1, missingParameterKeys: [] }))
      .toEqual({ total: 1, covered: 1, missing: [], bound: 0 });
    // Coverage the server could not read is unknown, not complete.
    expect(selectedTemplateCoverage(['A'], { templateId: 1 })).toBeUndefined();
    expect(selectedTemplateCoverage(['A'], { templateId: 1, error: 'unauthorized' })).toBeUndefined();
    expect(selectedTemplateCoverage(null, { templateId: 1, missingParameterKeys: [] })).toBeUndefined();

    const coverage = { requiredParameterKeys: ['A', 'B'], templates: [
      { templateId: 1, missingParameterKeys: ['B'] }, { templateId: 2, missingParameterKeys: [] },
    ] };
    expect(uniqueCompleteTemplate(coverage)).toBe(2);
    // Two complete candidates and an unreadable candidate both leave the choice to the operator.
    expect(uniqueCompleteTemplate({ ...coverage, templates: [{ templateId: 1 }, { templateId: 2, missingParameterKeys: [] }] })).toBeUndefined();
    expect(uniqueCompleteTemplate({ ...coverage, templates: [
      { templateId: 1, missingParameterKeys: [] }, { templateId: 2, missingParameterKeys: [] },
    ] })).toBeUndefined();
    expect(uniqueCompleteTemplate({ ...coverage, templates: [{ templateId: 1, missingParameterKeys: ['B'] }] })).toBeUndefined();
    expect(uniqueCompleteTemplate({ requiredParameterKeys: [], templates: [{ templateId: 1, missingParameterKeys: [] }] })).toBeUndefined();
    expect(uniqueCompleteTemplate(undefined)).toBeUndefined();
  });

  it('rewrites one fixed-position mapping and leaves the other scenes and hazards alone', () => {
    const before: ScreenBindings = {
      scenes: [{ sceneKey: 'R1201', assetId: 17, parameterTemplateId: 5 }, { sceneKey: 'T1301', assetId: 18 }],
      hazards: [{ sceneKey: 'T1301', assetId: 18, hazardId: 'hazard-1' }],
    };
    expect(replaceSceneBinding(before, 'R1201', 19, 6)).toEqual({
      scenes: [{ sceneKey: 'T1301', assetId: 18 }, { sceneKey: 'R1201', assetId: 19, parameterTemplateId: 6 }],
      hazards: before.hazards,
    });
    expect(replaceSceneBinding(before, 'T1301', null, null)).toEqual({ scenes: [before.scenes![0]], hazards: before.hazards });
    expect(replaceSceneBinding(undefined, 'X1301', 20, null)).toEqual({ scenes: [{ sceneKey: 'X1301', assetId: 20, parameterTemplateId: null }], hazards: [] });
  });

  it('counts equipment only and leaves the plan unconfirmed while it is absent', () => {
    const types = [
      { sceneTypeKey: 'factory', kind: 'factory' }, { sceneTypeKey: 'unit', kind: 'unit' }, { sceneTypeKey: 'gasifier', kind: 'equipment' },
    ] as SceneType[];
    const tree = buildSceneTree([
      entry('S0011', 11, null, { sceneTypeKey: 'factory' }), entry('S0015', 15, 'S0011', { sceneTypeKey: 'unit' }),
      entry('S0019', 19, 'S0015', { sceneTypeKey: 'gasifier' }), entry('S0021', 21, 'S0015', { sceneTypeKey: 'gasifier', inService: false }),
    ]);
    const bindings = [{ sceneKey: 'S0011', assetId: 1 }, { sceneKey: 'S0019', assetId: 286 }, { sceneKey: 'S0021', assetId: 303 }];
    expect(equipmentSummary(tree, bindings, types, undefined)).toEqual({ planned: null, assigned: 2, inService: 1 });
    expect(equipmentSummary(tree, bindings, types, [286, 303, 310])).toEqual({ planned: 3, assigned: 2, inService: 1 });
  });
});

describe('instance editing', () => {
  const plan: ScenePlanInput = {
    draftId: 'draft', templateRevision: 'rev', plannedEquipmentAssetIds: [286],
    instances: [
      { reference: 'S0015', parentReference: 'S0012', sceneTypeKey: 'unit', assetId: 15, sceneInstanceId: 'id-15', sortOrder: 2 },
      { reference: 'S0019', parentReference: 'S0015', sceneTypeKey: 'gasifier', assetId: 286, parameterTemplateId: 2, sceneInstanceId: 'id-19',
        sortOrder: 8, inService: true, optionalParameters: ['OXYGEN_COAL_RATIO'], collectionAssetId: 285, displaySource: true, anchorKey: 'furnace' },
      { reference: 'S0021', parentReference: 'S0015', sceneTypeKey: 'scrubber', assetId: 303, parameterTemplateId: 4, sceneInstanceId: 'id-21', inService: false },
    ],
  };

  it('reads an editable view of an instance', () => {
    expect(instanceEditOf(plan.instances![1])).toEqual({
      assetId: 286, parameterTemplateId: 2, displayName: null, inService: true, optionalParameters: ['OXYGEN_COAL_RATIO'],
      collectionAssetId: 285, anchorKey: 'furnace',
    });
  });

  it('changes only the edited instance and carries the rest of the plan verbatim', () => {
    const next = applyInstanceEdit(plan, 'S0021', { ...instanceEditOf(plan.instances![2]), inService: true, optionalParameters: ['SCRUBBER_DP'] });
    expect(next.draftId).toBe('draft');
    expect(next.plannedEquipmentAssetIds).toEqual([286]);
    expect(next.instances![0]).toBe(plan.instances![0]);
    expect(next.instances![1]).toBe(plan.instances![1]);
    expect(next.instances![2]).toMatchObject({
      reference: 'S0021', sceneTypeKey: 'scrubber', assetId: 303, parameterTemplateId: 4, sceneInstanceId: 'id-21',
      inService: true, optionalParameters: ['SCRUBBER_DP'],
    });
  });

  it('can give an instance without an asset its first asset and template', () => {
    const bare: ScenePlanInput = { ...plan, instances: [{ reference: 'S0030', sceneTypeKey: 'gasifier' }] };
    const next = applyInstanceEdit(bare, 'S0030', { ...instanceEditOf(bare.instances![0]), assetId: 310, parameterTemplateId: 2 });
    expect(next.instances![0]).toMatchObject({ reference: 'S0030', assetId: 310, parameterTemplateId: 2, inService: true });
  });

  it('refuses to edit or remove a scene that is not in the plan', () => {
    expect(() => applyInstanceEdit(plan, 'S0099', instanceEditOf({}))).toThrow('S0099');
    expect(() => removeInstance(plan, 'S0099')).toThrow('S0099');
  });

  it('appends new instances out of service with references unique in the plan', () => {
    const next = appendInstances({ ...plan, instances: [{ reference: 'new-1', sceneTypeKey: 'unit' }, ...plan.instances!] }, [
      { parentReference: 'S0015', sceneTypeKey: 'gasifier', assetId: 310, parameterTemplateId: 2, displayName: '3 号气化炉', anchorKey: null },
      { parentReference: 'S0015', sceneTypeKey: 'gasifier', assetId: 311, parameterTemplateId: null, displayName: undefined, anchorKey: null },
    ]);
    expect(next.instances).toHaveLength(6);
    expect(next.instances!.slice(4).map((row) => row.reference)).toEqual(['new-1-x', 'new-2']);
    expect(next.instances![4]).toEqual({
      reference: 'new-1-x', parentReference: 'S0015', sceneTypeKey: 'gasifier', assetId: 310, parameterTemplateId: 2, displayName: '3 号气化炉',
      sortOrder: 0, inService: false, optionalParameters: [], collectionAssetId: null, displaySource: false, anchorKey: null,
    });
    expect(next.instances![5].displayName).toBeNull();
    expect(next.plannedEquipmentAssetIds).toEqual([286]);
  });

  it('removes a leaf but keeps its planned equipment and its parent until the children are gone', () => {
    const next = removeInstance(plan, 'S0019');
    expect(next.instances!.map((row) => row.reference)).toEqual(['S0015', 'S0021']);
    expect(next.plannedEquipmentAssetIds).toEqual([286]);
    expect(() => removeInstance(plan, 'S0015')).toThrow('请先移除该实例下的子实例');
  });

  it('offers templates that fit the asset type and the ancestors allowed as collection assets', () => {
    const templates = [
      { id: 1, name: '通用', targetAssetNodeTypeCode: null }, { id: 2, name: '气化炉运行参数', targetAssetNodeTypeCode: 'Equipment' },
      { id: 3, name: '洗涤塔', targetAssetNodeTypeCode: 'Scrubber' },
    ];
    expect(compatibleTemplates(templates, 'equipment').map((item) => item.id)).toEqual([1, 2]);
    expect(compatibleTemplates(templates, undefined).map((item) => item.id)).toEqual([1]);
    const assets = [
      { id: 286, parentId: 285 }, { id: 285, parentId: 1 }, { id: 1, parentId: null }, { id: 9, parentId: 9 },
    ];
    expect(ancestorAssets(assets, 286).map((asset) => asset.id)).toEqual([285, 1]);
    expect(ancestorAssets(assets, 1)).toEqual([]);
    expect(ancestorAssets(assets, null)).toEqual([]);
  });

  it('limits a new asset to the scope of the nearest assigned ancestor', () => {
    const tree = buildSceneTree([
      entry('S0011', 11, null, { sceneTypeKey: 'factory' }), entry('S0012', 12, 'S0011', { sceneTypeKey: 'plant' }),
      entry('S0015', 15, 'S0012', { sceneTypeKey: 'unit' }), entry('S0019', 19, 'S0015', { sceneTypeKey: 'gasifier' }),
    ]);
    const scenesByKey = new Map([
      ['S0011', { sceneKey: 'S0011', assetId: 1 }], ['S0012', { sceneKey: 'S0012', assetId: 285 }], ['S0019', { sceneKey: 'S0019', assetId: 286 }],
    ]);
    // A new child of the unit sits below the plant asset, which is the nearest assigned ancestor.
    expect(nearestScopeAsset(tree, scenesByKey, 'S0015', false)).toBe(285);
    // Editing an existing device keeps its own scope, so the current asset stays selectable.
    expect(nearestScopeAsset(tree, scenesByKey, 'S0019', true)).toBe(286);
    expect(nearestScopeAsset(tree, scenesByKey, 'S0012', false)).toBe(1);
    expect(nearestScopeAsset(tree, new Map(), 'S0019', false)).toBeUndefined();
    expect(nearestScopeAsset(tree, scenesByKey, 'S4040', false)).toBeUndefined();

    const assets = [
      { id: 1, parentId: null, name: '全厂' }, { id: 285, parentId: 1, name: '气化装置' }, { id: 286, parentId: 285, name: '气化炉' },
      { id: 303, parentId: 285, name: '洗涤器' }, { id: 400, parentId: 1, name: '甲醇装置' },
    ];
    expect(assetsWithinScope(assets, 285).map((asset) => asset.id)).toEqual([285, 286, 303]);
    expect(assetsWithinScope(assets, 286).map((asset) => asset.id)).toEqual([286]);
    expect(assetsWithinScope(assets, undefined).map((asset) => asset.id)).toEqual([1, 285, 286, 303, 400]);
    expect(assetsWithinScope(undefined, 285)).toEqual([]);
  });
});

describe('publish changes', () => {
  const labels = {
    asset: (id?: number | null) => (id === 286 ? '气化炉' : id === 310 ? '新炉' : id === 15 ? '单元' : `资产 ${id}`),
    template: (id?: number | null) => (id === 2 ? '炉模板' : id === 5 ? '新模板' : '未选择'),
    parameter: (_type: string | null | undefined, key: string) => `参数 ${key}`,
  };
  const live: ScreenBindings = {
    scenes: [{ sceneKey: 'S0015', assetId: 15 }, { sceneKey: 'S0019', assetId: 286, parameterTemplateId: 2 }],
    plan: {
      templateKey: 'coal-to-olefins', templateRevision: 'rev',
      instances: [
        { sceneKey: 'S0015', sceneInstanceId: 'a', sceneNumber: 15, displayName: '气化单元', inService: true, optionalParameters: [] },
        { sceneKey: 'S0019', sceneInstanceId: 'b', sceneNumber: 19, displayName: '水煤浆气化炉', inService: true, optionalParameters: [] },
        { sceneKey: 'S0030', sceneInstanceId: 'c', sceneNumber: 30, displayName: '旧设备', inService: false, optionalParameters: [] },
      ],
    },
  };
  const instance = (sceneKey: string, id: string, number: number, name: string, inService: boolean, optional: string[] = []) =>
    ({ sceneKey, sceneInstanceId: id, sceneNumber: number, displayName: name, inService, optionalParameters: optional });
  const draft: ScreenBindings = {
    scenes: [{ sceneKey: 'S0015', assetId: 15 }, { sceneKey: 'S0019', assetId: 310, parameterTemplateId: 5 }, { sceneKey: 'S0031', assetId: 320 }],
    plan: {
      templateKey: 'coal-to-olefins', templateRevision: 'rev',
      instances: [
        instance('S0015', 'a', 15, '气化单元', true),
        instance('S0019', 'b', 19, '1 号气化炉', true, ['OXYGEN_COAL_RATIO']),
        instance('S0031', 'd', 31, '新设备', false),
      ],
    },
  };

  it('lists what publishing the draft changes per instance', () => {
    expect(bindingChanges(live, draft, labels)).toEqual([
      { sceneKey: 'S0019', changes: ['资产 气化炉 → 新炉', '模板 炉模板 → 新模板', '启用 参数 OXYGEN_COAL_RATIO', '改名'] },
      { sceneKey: 'S0031', changes: ['新增实例', '指定资产 资产 320'] },
      { sceneKey: 'S0030', changes: ['移除实例'] },
    ]);
  });

  it('reports commissioning in both directions', () => {
    const on = { ...live, plan: { ...live.plan!, instances: live.plan!.instances.map((node) => node.sceneKey === 'S0030' ? { ...node, inService: true } : node) } };
    expect(bindingChanges(live, on, labels)).toEqual([{ sceneKey: 'S0030', changes: ['投用'] }]);
    expect(bindingChanges(on, live, labels)).toEqual([{ sceneKey: 'S0030', changes: ['取消投用'] }]);
    const off = { ...live, plan: { ...live.plan!, instances: live.plan!.instances.map((node) => node.sceneKey === 'S0019' ? { ...node, inService: false } : node) } };
    expect(bindingChanges(live, off, labels)).toEqual([{ sceneKey: 'S0019', changes: ['取消投用'] }]);
  });

  it('shows asset assignment, collection, position and plan changes for existing instances', () => {
    const changed: ScreenBindings = {
      ...live,
      scenes: [...live.scenes!, { sceneKey: 'S0030', assetId: 320, parameterTemplateId: 5 }],
      plan: { ...live.plan!, plannedEquipmentAssetIds: [286, 320], instances: live.plan!.instances!.map((node) => (
        node.sceneKey === 'S0019' ? {
          ...node, parentInstanceId: 'a', sortOrder: 2, anchorKey: 'gasifier', collectionAssetId: 15, displaySource: true,
        } : node
      )) },
    };
    expect(bindingChanges(live, changed, labels)).toEqual([
      { sceneKey: 'S0019', changes: [
        '调整父实例', '调整排序', '位置 未指定 → gasifier', '采集资产 随资产 → 单元', '启用展示来源',
      ] },
      { sceneKey: 'S0030', changes: ['指定资产 资产 320', '选择模板 新模板'] },
      { sceneKey: '', changes: ['计划范围变更'] },
    ]);
  });

  it('includes hazard-reference differences even when scene mappings are unchanged', () => {
    const before: ScreenBindings = { ...live, hazards: [{ sceneKey: 'S0019', assetId: 286, hazardId: 'old' }] };
    const after: ScreenBindings = { ...live, hazards: [{ sceneKey: 'S0019', assetId: 286, hazardId: 'new' }] };
    expect(bindingChanges(before, after, labels)).toEqual([
      { sceneKey: 'S0019', changes: ['新增隐患关联 1 项', '移除隐患关联 1 项'] },
    ]);
  });

  it('treats every instance as new before the first publish', () => {
    expect(bindingChanges(undefined, live, labels)).toEqual([
      { sceneKey: 'S0015', changes: ['新增实例', '投用', '指定资产 单元'] },
      { sceneKey: 'S0019', changes: ['新增实例', '投用', '指定资产 气化炉', '选择模板 炉模板'] },
      { sceneKey: 'S0030', changes: ['新增实例'] },
    ]);
    expect(bindingChanges(live, live, labels)).toEqual([]);
    expect(bindingChanges(live, undefined, labels)).toEqual([]);
  });

  it('compares fixed-position mappings by scene', () => {
    const before: ScreenBindings = { scenes: [{ sceneKey: 'R1201', assetId: 1, parameterTemplateId: 2 }, { sceneKey: 'T1301', assetId: 3, parameterTemplateId: 4 }] };
    const after: ScreenBindings = { scenes: [{ sceneKey: 'R1201', assetId: 1, parameterTemplateId: 5 }, { sceneKey: 'X1301', assetId: 7, parameterTemplateId: 4 }] };
    expect(bindingChanges(before, after, labels)).toEqual([
      { sceneKey: 'R1201', changes: ['模板 炉模板 → 新模板'] },
      { sceneKey: 'X1301', changes: ['新增映射'] },
      { sceneKey: 'T1301', changes: ['移除映射'] },
    ]);
  });
});

describe('issue location', () => {
  it('opens the instance for scene structure and the draft point for point problems', () => {
    expect(issueTarget({ sheet: 'Scenes', key: 'S0021', code: 'scene_asset_required' }))
      .toEqual({ tab: 'scenes', params: { scene: 'S0021' } });
    expect(issueTarget({ sheet: 'Scenes', key: '', code: 'scene_required' })).toEqual({ tab: 'scenes', params: {} });
    expect(issueTarget({ sheet: 'Points', key: 'S0021/VENTURI_DP', code: 'unbound' }))
      .toEqual({ tab: 'points', params: { scope: 'draft', status: 'all', scene: 'S0021', pq: 'VENTURI_DP' } });
    expect(issueTarget({ sheet: 'Equipment', key: 'asset/285', code: 'planned_equipment_missing' }))
      .toEqual({ tab: 'scenes', params: { add: '1' } });
    expect(issueTarget({ sheet: 'Equipment', key: 'asset/285', code: 'equipment_outside_plan' }))
      .toEqual({ tab: 'scenes', params: { plan: '1' } });
  });
});

describe('paging', () => {
  it('clamps the page into the result set and falls back to the first page for an unreadable number', () => {
    expect(pageWindow(0, 3, 10)).toEqual({ page: 1, lastPage: 1 });
    expect(pageWindow(24, 9, 10)).toEqual({ page: 3, lastPage: 3 });
    expect(pageWindow(24, 0, 10)).toEqual({ page: 1, lastPage: 3 });
    expect(pageWindow(24, null, 10)).toEqual({ page: 1, lastPage: 3 });
  });
});
