import type {
  AssetChoice, BindingDraft, BindingIssue, BindingVersion, EquipmentParameterTemplate, HazardBinding, ImportRequirement,
  SceneBinding, SceneDirectoryEntry, SceneInput, ScenePlanInput, SceneTemplateCoverage, SceneTemplateMatch, SceneType,
  ScreenBindings,
} from '../../providers/generated/early-warning-api-client';

export const CONFIG_TABS = ['scenes', 'points', 'publish', 'versions'] as const;
export type ConfigTab = (typeof CONFIG_TABS)[number];

export function parseConfigTab(value: string | null | undefined): ConfigTab | undefined {
  return CONFIG_TABS.find((tab) => tab === value);
}

export type DraftStatus = 'loading' | 'unpublished' | 'pending' | 'published';

/**
 * Versions arrive newest first. The draft is live while its id is the draft that
 * produced the active version; any later draft write leaves unpublished changes.
 */
export function draftStatus(draft?: BindingDraft | null, versions?: BindingVersion[] | null): DraftStatus {
  if (!draft?.draftId || !versions) return 'loading';
  const active = versions[0];
  if (!active) return 'unpublished';
  if (!active.draftId) return 'loading';
  return draft.draftId === active.draftId ? 'published' : 'pending';
}

/** A screen with unpublished work opens on its instances; an in-sync screen opens on its points. */
export function defaultConfigTab(status: DraftStatus): ConfigTab {
  return status === 'published' ? 'points' : 'scenes';
}

export type PointScope = 'draft' | 'active';

export function parsePointScope(value: string | null | undefined): PointScope | undefined {
  return value === 'draft' || value === 'active' ? value : undefined;
}

/** The draft is the working scope while it differs from the live version. A screen without a live version only has a draft. */
export function resolvePointScope(value: string | null | undefined, status: DraftStatus): PointScope {
  const requested = parsePointScope(value);
  if (requested === 'active' && (status === 'published' || status === 'pending')) return 'active';
  if (requested === 'draft') return 'draft';
  return status === 'published' ? 'active' : 'draft';
}

/** Draft points live under `draft/{draftId}`; without it the server reads the live version of a published screen. */
export function pointScopePath(screenId: string, scope: PointScope, draftId: string | undefined, suffix: string): string {
  const base = `/api/v1/early-warning/screens/${encodeURIComponent(screenId)}/bindings`;
  return scope === 'draft' ? `${base}/draft/${encodeURIComponent(draftId ?? '')}/opc-bindings${suffix}` : `${base}/opc-bindings${suffix}`;
}

export const POINT_STATUS_FILTERS = ['all', 'unbound', 'bound', 'issue'] as const;
export type PointStatusFilter = (typeof POINT_STATUS_FILTERS)[number];
export type PointStatusGroup = Exclude<PointStatusFilter, 'all'>;

export function parsePointStatusFilter(value: string | null | undefined): PointStatusFilter {
  return POINT_STATUS_FILTERS.find((filter) => filter === value) ?? 'all';
}

/** Everything that is neither bound nor waiting for a Tag needs attention outside the Tag picker. */
export function pointStatusGroup(status?: string | null): PointStatusGroup {
  return status === 'bound' || status === 'unbound' ? status : 'issue';
}

export interface SceneTreeNode {
  entry: SceneDirectoryEntry;
  depth: number;
}

export interface SceneTree {
  /** Each parent immediately followed by its children. */
  nodes: SceneTreeNode[];
  byKey: Map<string, SceneTreeNode>;
  children: Map<string, string[]>;
}

export function buildSceneTree(directory: SceneDirectoryEntry[] | null | undefined): SceneTree {
  const entries = [...(directory ?? [])].sort((a, b) => (a.sceneNumber ?? 0) - (b.sceneNumber ?? 0));
  const byKey = new Map(entries.map((entry) => [entry.sceneKey ?? '', { entry, depth: 0 }]));
  const children = new Map<string, string[]>();
  for (const entry of entries) {
    const parent = entry.parentSceneKey;
    if (parent && byKey.has(parent)) children.set(parent, [...(children.get(parent) ?? []), entry.sceneKey ?? '']);
  }
  const nodes: SceneTreeNode[] = [];
  const visit = (key: string, depth: number) => {
    const node = byKey.get(key);
    if (!node) return;
    node.depth = depth;
    nodes.push(node);
    for (const child of children.get(key) ?? []) visit(child, depth + 1);
  };
  for (const entry of entries) {
    const parent = entry.parentSceneKey;
    if (!parent || !byKey.has(parent)) visit(entry.sceneKey ?? '', 0);
  }
  return { nodes, byKey, children };
}

/** The selected instance together with every descendant, so choosing a unit lists all of its devices. */
export function sceneScope(tree: SceneTree, sceneKey: string): Set<string> {
  const keys = new Set<string>();
  const visit = (key: string) => {
    if (keys.has(key)) return;
    keys.add(key);
    for (const child of tree.children.get(key) ?? []) visit(child);
  };
  visit(sceneKey);
  return keys;
}

export interface PointFilters {
  sceneKeys?: Set<string>;
  section?: string;
  needle: string;
}

export function filterPoints(rows: ImportRequirement[], filters: PointFilters): ImportRequirement[] {
  const { sceneKeys, section } = filters;
  const needle = filters.needle.trim().toLowerCase();
  return rows.filter((row) => {
    if (sceneKeys && !row.sceneKeys?.some((key) => sceneKeys.has(key))) return false;
    if (section && row.section !== section && !row.usedSections?.includes(section)) return false;
    if (!needle) return true;
    return [row.label, row.sceneLabel, row.parameterKey, row.assetPath, row.currentTagName, row.templateName,
      ...(row.sceneKeys ?? [])]
      .some((value) => value?.toLowerCase().includes(needle));
  });
}

export interface SceneCoverage {
  total: number;
  covered: number;
  bound: number;
  missing: string[];
  /** The first status that stops the coverage from being counted, such as an unauthorized or unavailable read. */
  blocked?: string;
}

/**
 * Coverage of one scene from the point requirement rows. Scenes without point
 * requirements (pure groups, devices out of service) have no coverage.
 */
export function sceneCoverage(
  rows: ImportRequirement[] | null | undefined, sceneKey: string, binding?: SceneBinding | null,
): SceneCoverage | undefined {
  const own = (rows ?? []).filter((row) => row.sceneKeys?.includes(sceneKey));
  if (!own.length) return undefined;
  const counted = (status?: string | null) => ['bound', 'unbound', 'parameter_missing'].includes(status ?? '');
  const resolved = binding
    ? own.filter((row) => row.assetId === binding.assetId && row.templateId === binding.parameterTemplateId)
    : [];
  // Rows counted under another asset or template say nothing about the current selection.
  if (!resolved.length) {
    return counted(own[0].status) ? undefined
      : { total: own.length, covered: 0, bound: 0, missing: [], blocked: own[0].status ?? 'scene_unbound' };
  }
  const missing = resolved.filter((row) => row.status === 'parameter_missing').map((row) => row.parameterKey ?? '');
  const blocked = resolved.find((row) => !counted(row.status))?.status;
  return {
    total: resolved.length, covered: resolved.length - missing.length, missing,
    bound: resolved.filter((row) => row.status === 'bound').length, blocked,
  };
}

export type SceneState = 'group' | 'unassigned' | 'inservice' | 'outofservice';

/**
 * Structural kinds without points or an asset are groups; equipment and
 * instances with selected points still need an asset. Fixed positions always do.
 */
export function sceneState(
  entry: SceneDirectoryEntry, binding: SceneBinding | undefined, kind?: string | null, fixed = false, needsPoints = false,
): SceneState {
  if (!binding) return fixed || kind === 'equipment' || needsPoints ? 'unassigned' : 'group';
  return entry.inService === false ? 'outofservice' : 'inservice';
}

export interface EquipmentSummary {
  /** `null` while the plan does not confirm its scope. */
  planned: number | null;
  assigned: number;
  inService: number;
}

/** Mirrors the server's equipment coverage: only equipment kinds count, groups never do. */
export function equipmentSummary(
  tree: SceneTree, bindings: SceneBinding[] | null | undefined, types: SceneType[] | null | undefined,
  planned: number[] | null | undefined,
): EquipmentSummary {
  const equipmentKinds = new Set((types ?? []).filter((type) => type.kind === 'equipment').map((type) => type.sceneTypeKey));
  const assigned = new Map((bindings ?? []).map((binding) => [binding.sceneKey, binding]));
  const equipment = tree.nodes.filter(({ entry }) => equipmentKinds.has(entry.sceneTypeKey));
  const bound = equipment.filter(({ entry }) => assigned.has(entry.sceneKey));
  return {
    planned: planned?.length ?? null,
    assigned: bound.length,
    inService: bound.filter(({ entry }) => entry.inService !== false).length,
  };
}

export function selectedTemplateCoverage(required: string[] | null | undefined, match?: SceneTemplateMatch | null) {
  if (!required || !match || match.error || !match.missingParameterKeys) return undefined;
  return {
    total: required.length,
    covered: required.length - match.missingParameterKeys.length,
    missing: match.missingParameterKeys,
    bound: match.boundCount ?? 0,
  };
}

/** Suggests a template only when it is the single candidate that covers every required key. */
export function uniqueCompleteTemplate(coverage?: SceneTemplateCoverage | null) {
  if (!coverage?.requiredParameterKeys?.length || !coverage.templates?.length) return undefined;
  if (coverage.templates.some((match) => match.error || !match.missingParameterKeys)) return undefined;
  const complete = coverage.templates.filter((match) => match.missingParameterKeys?.length === 0);
  return complete.length === 1 ? complete[0].templateId : undefined;
}

/** Rewrites one fixed-position mapping and keeps every other scene binding as it is. */
export function replaceSceneBinding(
  bindings: ScreenBindings | null | undefined, sceneKey: string, assetId: number | null, parameterTemplateId: number | null,
): ScreenBindings {
  const scenes = (bindings?.scenes ?? []).filter((scene) => scene.sceneKey !== sceneKey);
  if (assetId !== null) scenes.push({ sceneKey, assetId, parameterTemplateId });
  return { scenes, hazards: bindings?.hazards ?? [] };
}

export function instanceEditOf(input: SceneInput): InstanceEdit {
  return {
    assetId: input.assetId ?? null,
    parameterTemplateId: input.parameterTemplateId ?? null,
    displayName: input.displayName ?? null,
    inService: input.inService !== false,
    optionalParameters: [...(input.optionalParameters ?? [])],
    collectionAssetId: input.collectionAssetId ?? null,
    anchorKey: input.anchorKey ?? null,
  };
}

export interface InstanceEdit {
  assetId: number | null;
  parameterTemplateId: number | null;
  /** Blank keeps the asset or type name. */
  displayName: string | null;
  inService: boolean;
  optionalParameters: string[];
  collectionAssetId: number | null;
  anchorKey: string | null;
}

function findInstance(plan: ScenePlanInput, sceneKey: string): SceneInput {
  const instance = plan.instances?.find((row) => row.reference === sceneKey);
  if (!instance) throw new Error(`场景 ${sceneKey} 不在当前计划中，请刷新后重试`);
  return instance;
}

/**
 * Rewrites one instance and carries every other field of the plan verbatim: the
 * request body rejects unknown members and the server keeps the instance identity.
 */
export function applyInstanceEdit(plan: ScenePlanInput, sceneKey: string, edit: InstanceEdit): ScenePlanInput {
  findInstance(plan, sceneKey);
  return {
    ...plan,
    instances: (plan.instances ?? []).map((row) => row.reference !== sceneKey ? row : {
      ...row,
      assetId: edit.assetId,
      parameterTemplateId: edit.parameterTemplateId,
      displayName: edit.displayName,
      inService: edit.inService,
      optionalParameters: [...edit.optionalParameters],
      collectionAssetId: edit.collectionAssetId,
      anchorKey: edit.anchorKey,
    }),
  };
}

export interface NewInstance {
  parentReference: string;
  sceneTypeKey: string;
  assetId: number | null;
  parameterTemplateId: number | null;
  displayName?: string | null;
  anchorKey: string | null;
}

/** Appends instances that start out of service, so an unfinished device never blocks the next publish. */
export function appendInstances(plan: ScenePlanInput, rows: NewInstance[]): ScenePlanInput {
  const references = new Set((plan.instances ?? []).map((row) => row.reference));
  const additions = rows.map((row, index) => {
    let reference = `new-${index + 1}`;
    while (references.has(reference)) reference += '-x';
    references.add(reference);
    return {
      reference, parentReference: row.parentReference, sceneTypeKey: row.sceneTypeKey,
      assetId: row.assetId, parameterTemplateId: row.parameterTemplateId, displayName: row.displayName ?? null,
      sortOrder: 0, inService: false, optionalParameters: [], collectionAssetId: null, displaySource: false,
      anchorKey: row.anchorKey,
    };
  });
  return { ...plan, instances: [...(plan.instances ?? []), ...additions] };
}

/** A parent can only be removed once its children are gone; the server rejects dangling parents. */
export function removeInstance(plan: ScenePlanInput, sceneKey: string): ScenePlanInput {
  findInstance(plan, sceneKey);
  if (plan.instances?.some((row) => row.parentReference === sceneKey)) throw new Error('请先移除该实例下的子实例');
  return { ...plan, instances: (plan.instances ?? []).filter((row) => row.reference !== sceneKey) };
}

/** The server admits a template when it has no target type or matches the asset's node type, ignoring case. */
export function compatibleTemplates(
  templates: EquipmentParameterTemplate[] | null | undefined, assetNodeTypeCode?: string | null,
): EquipmentParameterTemplate[] {
  return (templates ?? []).filter((item) => !item.targetAssetNodeTypeCode ||
    item.targetAssetNodeTypeCode.toLowerCase() === assetNodeTypeCode?.toLowerCase());
}

/** A collection asset must be an authorized ancestor of the business asset. */
export function ancestorAssets(assets: AssetChoice[] | null | undefined, assetId: number | null | undefined): AssetChoice[] {
  const byId = new Map((assets ?? []).map((asset) => [asset.id, asset]));
  const chain: AssetChoice[] = [];
  const seen = new Set<number>();
  let current = byId.get(assetId ?? undefined);
  while (current?.parentId && !seen.has(current.parentId)) {
    seen.add(current.parentId);
    const parent = byId.get(current.parentId);
    if (!parent) break;
    chain.push(parent);
    current = parent;
  }
  return chain;
}

/**
 * The asset of the nearest assigned instance at or above `startKey`. An
 * instance's own asset has to sit below it, so the server accepts the tree.
 */
export function nearestScopeAsset(
  tree: SceneTree, scenesByKey: ReadonlyMap<string, SceneBinding>, startKey: string, includeSelf: boolean,
): number | undefined {
  let key = includeSelf ? startKey : tree.byKey.get(startKey)?.entry.parentSceneKey ?? undefined;
  const seen = new Set<string>();
  while (key && !seen.has(key)) {
    seen.add(key);
    const assetId = scenesByKey.get(key)?.assetId;
    if (assetId) return assetId;
    key = tree.byKey.get(key)?.entry.parentSceneKey ?? undefined;
  }
  return undefined;
}

/** Assets at or below the scope asset. Without a scope every asset qualifies. */
export function assetsWithinScope(assets: AssetChoice[] | null | undefined, scopeAssetId: number | undefined): AssetChoice[] {
  if (!scopeAssetId) return [...(assets ?? [])];
  const byId = new Map((assets ?? []).map((asset) => [asset.id, asset]));
  return (assets ?? []).filter((asset) => {
    const seen = new Set<number>();
    let current: AssetChoice | undefined = asset;
    while (current && !seen.has(current.id!)) {
      if (current.id === scopeAssetId) return true;
      seen.add(current.id!);
      current = byId.get(current.parentId ?? undefined);
    }
    return false;
  });
}

export interface ChangeLabels {
  asset: (id?: number | null) => string;
  template: (id?: number | null) => string;
  parameter: (sceneTypeKey: string | null | undefined, parameterKey: string) => string;
}

export interface SceneChange {
  sceneKey: string;
  changes: string[];
}

function assignmentChanges(labels: ChangeLabels, before?: SceneBinding, after?: SceneBinding): string[] {
  if (!before && after) return [
    `指定资产 ${labels.asset(after.assetId)}`,
    ...(after.parameterTemplateId ? [`选择模板 ${labels.template(after.parameterTemplateId)}`] : []),
  ];
  if (before && !after) return [`移除资产 ${labels.asset(before.assetId)}`];
  if (!before || !after) return [];
  const changes: string[] = [];
  if (before.assetId !== after.assetId) changes.push(`资产 ${labels.asset(before.assetId)} → ${labels.asset(after.assetId)}`);
  if (before.parameterTemplateId !== after.parameterTemplateId) {
    changes.push(`模板 ${labels.template(before.parameterTemplateId)} → ${labels.template(after.parameterTemplateId)}`);
  }
  return changes;
}

function appendHazardChanges(changes: SceneChange[], before?: HazardBinding[] | null, after?: HazardBinding[] | null) {
  const identity = (item: HazardBinding) => JSON.stringify([item.sceneKey, item.assetId, item.hazardId]);
  const oldKeys = new Set((before ?? []).map(identity));
  const newKeys = new Set((after ?? []).map(identity));
  const counts = new Map<string, { added: number; removed: number }>();
  const count = (item: HazardBinding, kind: 'added' | 'removed') => {
    const key = item.sceneKey ?? '';
    const entry = counts.get(key) ?? { added: 0, removed: 0 };
    entry[kind]++;
    counts.set(key, entry);
  };
  for (const item of after ?? []) if (!oldKeys.has(identity(item))) count(item, 'added');
  for (const item of before ?? []) if (!newKeys.has(identity(item))) count(item, 'removed');
  for (const [sceneKey, { added, removed }] of counts) {
    let entry = changes.find((item) => item.sceneKey === sceneKey);
    if (!entry) { entry = { sceneKey, changes: [] }; changes.push(entry); }
    if (added) entry.changes.push(`新增隐患关联 ${added} 项`);
    if (removed) entry.changes.push(`移除隐患关联 ${removed} 项`);
  }
}

/** What publishing the draft would change compared with the live version, per scene. */
export function bindingChanges(
  active: ScreenBindings | null | undefined, draft: ScreenBindings | null | undefined, labels: ChangeLabels,
): SceneChange[] {
  if (!draft) return [];
  const liveScenes = new Map((active?.scenes ?? []).map((scene) => [scene.sceneKey ?? '', scene]));
  const nextScenes = new Map((draft.scenes ?? []).map((scene) => [scene.sceneKey ?? '', scene]));
  const changes: SceneChange[] = [];

  if (draft.plan) {
    const live = new Map((active?.plan?.instances ?? []).map((node) => [node.sceneKey ?? '', node]));
    for (const node of draft.plan.instances ?? []) {
      const key = node.sceneKey ?? '';
      const before = live.get(key);
      const list: string[] = [];
      if (!before) list.push('新增实例');
      if ((!before && node.inService !== false) || (before && (before.inService !== false) !== (node.inService !== false))) {
        list.push(node.inService === false ? '取消投用' : '投用');
      }
      if (before) list.push(...assignmentChanges(labels, liveScenes.get(key), nextScenes.get(key)));
      const was = new Set(before?.optionalParameters ?? []);
      const now = new Set(node.optionalParameters ?? []);
      for (const parameter of now) if (!was.has(parameter)) list.push(`启用 ${labels.parameter(node.sceneTypeKey, parameter)}`);
      for (const parameter of was) if (!now.has(parameter)) list.push(`停用 ${labels.parameter(node.sceneTypeKey, parameter)}`);
      if (before) {
        if (before.displayName !== node.displayName) list.push('改名');
        if (before.parentInstanceId !== node.parentInstanceId) list.push('调整父实例');
        if ((before.sortOrder ?? 0) !== (node.sortOrder ?? 0)) list.push('调整排序');
        if ((before.anchorKey ?? null) !== (node.anchorKey ?? null)) {
          list.push(`位置 ${before.anchorKey || '未指定'} → ${node.anchorKey || '未指定'}`);
        }
        if ((before.collectionAssetId ?? null) !== (node.collectionAssetId ?? null)) {
          const collection = (id?: number | null) => id ? labels.asset(id) : '随资产';
          list.push(`采集资产 ${collection(before.collectionAssetId)} → ${collection(node.collectionAssetId)}`);
        }
        if (Boolean(before.displaySource) !== Boolean(node.displaySource)) {
          list.push(node.displaySource ? '启用展示来源' : '停用展示来源');
        }
      }
      if (list.length) changes.push({ sceneKey: key, changes: list });
    }
    const retained = new Set((draft.plan.instances ?? []).map((node) => node.sceneKey));
    for (const key of live.keys()) if (!retained.has(key)) changes.push({ sceneKey: key, changes: ['移除实例'] });
    if (active?.plan) {
      const before = active.plan.plannedEquipmentAssetIds;
      const after = draft.plan.plannedEquipmentAssetIds;
      const oldIds = new Set(before ?? []);
      const nextIds = new Set(after ?? []);
      if ((before == null) !== (after == null) || oldIds.size !== nextIds.size || [...oldIds].some((id) => !nextIds.has(id))) {
        changes.push({ sceneKey: '', changes: ['计划范围变更'] });
      }
    }
    appendHazardChanges(changes, active?.hazards, draft.hazards);
    return changes;
  }

  for (const [key, after] of nextScenes) {
    const before = liveScenes.get(key);
    const list = before ? assignmentChanges(labels, before, after) : ['新增映射'];
    if (list.length) changes.push({ sceneKey: key, changes: list });
  }
  for (const key of liveScenes.keys()) if (!nextScenes.has(key)) changes.push({ sceneKey: key, changes: ['移除映射'] });
  appendHazardChanges(changes, active?.hazards, draft.hazards);
  return changes;
}

export interface IssueTarget {
  tab: 'scenes' | 'points';
  params: Record<string, string>;
}

/** Where an operator fixes an issue: scene structure opens the instance, point problems filter the draft points. */
export function issueTarget(issue: BindingIssue): IssueTarget | undefined {
  const key = issue.key ?? '';
  if (issue.sheet === 'Points') {
    const [sceneKey, parameterKey] = key.split(/\/(.+)/);
    return {
      tab: 'points',
      params: { scope: 'draft', status: 'all', ...(sceneKey ? { scene: sceneKey } : {}), ...(parameterKey ? { pq: parameterKey } : {}) },
    };
  }
  if (issue.sheet === 'Scenes') return { tab: 'scenes', params: key ? { scene: key } : {} };
  if (issue.sheet === 'Equipment' && issue.code === 'planned_equipment_missing') return { tab: 'scenes', params: { add: '1' } };
  if (issue.sheet === 'Equipment' && issue.code === 'equipment_outside_plan') return { tab: 'scenes', params: { plan: '1' } };
  return undefined;
}

export const POINT_PAGE_SIZES = [10, 25, 50, 100];

/** Keeps the requested page inside the result set; an unreadable page number falls back to the first. */
export function pageWindow(total: number, requestedPage: number | null, pageSize: number): { page: number; lastPage: number } {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(Math.max(1, requestedPage!), lastPage) : 1;
  return { page, lastPage };
}
