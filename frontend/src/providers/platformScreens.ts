import {
  BindingsClient,
  ScreensClient,
  SwaggerException,
  type BindingDraft,
  type BindingImportPreview,
  type BindingImportReceipt,
} from './generated/early-warning-api-client';
import type { ScreenSummaryDto } from '../contracts/data-source.contract';
import { platformFetch } from './platformSession';
import { getGatewayUrl } from './runtimeConfig';

export function platformScreens(request: typeof fetch = platformFetch) {
  return new ScreensClient(getGatewayUrl(), { fetch: request });
}

/** Shell-hosted pages inject the shell's authenticated fetch; standalone callers keep the EW session. */
export function platformBindings(request: typeof fetch = platformFetch) {
  return new BindingsClient(getGatewayUrl(), { fetch: request });
}

export const SCENE_ISSUES: Record<string, string> = {
  subscription_required: '请在设备管理中启用点位订阅，或更换点位',
  parameter_missing: '模板缺少本次投用参数',
  unbound: '尚未绑定点位',
  duplicate_equipment_measurement: '多个设备使用同一测量点',
  engineering_unit_mismatch: '工程单位不一致',
  data_type_mismatch: '点位数据类型不匹配',
  planned_equipment_missing: '计划中的设备尚未配置',
  equipment_outside_plan: '设备未纳入计划',
  template_unavailable: '参数模板不存在或已停用',
  template_asset_type_mismatch: '参数模板与设备类型不匹配',
  template_parameters_missing: '参数模板缺少此场景使用的参数',
  invalid_or_duplicate_scene: '请选择有效的场景资产和参数模板',
  invalid_or_duplicate_hazard: '已有隐患引用，请保留对应的场景资产',
  scene_required: '至少配置一个场景',
  hazard_unavailable: '已关联的隐患不可用',
  not_found: '参数模板不可用',
  access_denied: '无权读取参数模板或关联对象',
  upstream_unavailable: '暂时无法读取上游配置',
};

export async function publishCheckedDraft(client: BindingsClient, screenId: string, draft: BindingDraft): Promise<number> {
  if (!draft?.draftId) throw new Error('未找到驾驶舱场景草稿');
  if (!draft.bindings?.scenes?.length) throw new Error('请先配置至少一个场景再发布');
  const reference = { draftId: draft.draftId };
  let revision: string | undefined;
  if (draft.bindings.plan) {
    const check = await client.check(screenId, reference);
    if (!check?.canPublish || !check.bindingRevision || check.draftId !== draft.draftId) {
      throw new Error(check?.issues?.map(({ key, code }) => [key, SCENE_ISSUES[code ?? ''] ?? code].filter(Boolean).join(' · '))
        .join('，') || '请重新核对场景与点位');
    }
    revision = check.bindingRevision;
  }
  const published = await client.apply(screenId, { ...reference, bindingRevision: revision });
  if (published?.version == null) throw new Error('未收到发布版本，请重试');
  return published.version;
}

export async function publishPlatformScreen(screenId: string, request?: typeof fetch): Promise<number> {
  const client = platformBindings(request);
  return publishCheckedDraft(client, screenId, await client.draftGET(screenId));
}

/**
 * Commission one scene instance: round-trip the whole scene plan and flip only its
 * inService / optionalParameters. The PUT body is strict (unknown members rejected),
 * so every other SceneInput field is carried over verbatim from GET scene-plan and
 * retained instances keep their sceneInstanceId / scene number. Returns the fresh
 * draft — the draftId rotates on every plan write. Publishing stays a separate step.
 */
export async function saveSceneCommission(
  screenId: string,
  sceneKey: string,
  changes: { inService?: boolean; optionalParameters?: string[] },
  request?: typeof fetch,
): Promise<BindingDraft> {
  const client = platformBindings(request);
  const plan = await client.editScenePlan(screenId);
  const current = plan?.instances;
  if (!current?.length) throw new Error('尚未建立场景计划，无法投用实例');
  if (!current.some((instance) => instance.reference === sceneKey)) {
    throw new Error(`场景 ${sceneKey} 不在当前计划中，请刷新后重试`);
  }
  const instances = current.map((instance) => {
    if (instance.reference !== sceneKey) return instance;
    const next = { ...instance };
    if (changes.inService !== undefined) next.inService = changes.inService;
    if (changes.optionalParameters !== undefined) next.optionalParameters = changes.optionalParameters;
    return next;
  });
  return client.scenePlan(screenId, { ...plan, instances });
}

/** Raw binary download of the OPC import workbook (the typed client returns text). */
export function downloadBindingTemplate(
  screenId: string,
  referenceKeys?: readonly string[],
  signal?: AbortSignal,
  request?: typeof fetch,
): Promise<Response> {
  const base = getGatewayUrl();
  const query = new URLSearchParams();
  for (const key of referenceKeys ?? []) {
    if (key) query.append('referenceKey', key);
  }
  const suffix = query.toString();
  const url = `${base}/api/v1/early-warning/screens/${encodeURIComponent(screenId)}/bindings/opc-bindings/template${suffix ? `?${suffix}` : ''}`;
  return (request ?? platformFetch)(url, { signal });
}

export function previewBindingImport(screenId: string, file: File, request?: typeof fetch): Promise<BindingImportPreview> {
  return platformBindings(request).preview(screenId, { data: file, fileName: file.name });
}

export function applyBindingImport(screenId: string, batchId: string, request?: typeof fetch): Promise<BindingImportReceipt> {
  return platformBindings(request).apply2(screenId, { batchId });
}

export function getBindingImport(screenId: string, batchId: string, request?: typeof fetch): Promise<BindingImportReceipt> {
  return platformBindings(request).imports(screenId, batchId);
}

export function restoreBindingImport(screenId: string, batchId: string, request?: typeof fetch): Promise<BindingImportPreview> {
  return platformBindings(request).restorePreview(screenId, batchId);
}

export async function listPlatformScreens(signal?: AbortSignal, request?: typeof fetch): Promise<ScreenSummaryDto[]> {
  const screens = await platformScreens(request).screensAll(signal);
  return screens.flatMap((screen) => screen.id && screen.templateKey && screen.name && screen.updatedAt ? [{
    id: screen.id,
    templateKey: screen.templateKey,
    name: screen.name,
    description: screen.description ?? '',
    plantName: '',
    rootAssetId: screen.rootAssetId,
    zoneCount: 0,
    unitCount: 0,
    status: screen.activeVersion != null ? 'active' : 'standby',
    updatedAt: screen.updatedAt,
  }] : []);
}

export function screenRequestError(
  error: unknown,
  message: string,
  forbiddenMessage = '当前账号没有读取此数据的权限',
  validationLabels?: Readonly<Record<string, string>>,
): string {
  if (error instanceof SwaggerException) {
    if (error.status === 401) return '平台会话已失效，请登录平台后重试';
    if (error.status === 403) return forbiddenMessage;
    if (error.status === 404) return '未找到驾驶舱或生效配置';
    if (error.status === 409) return '配置版本已变更，请刷新页面';
    if (error.status === 422 && validationLabels) {
      try {
        const problem = JSON.parse(error.response) as { issues?: { key: string; code: string }[] };
        if (problem.issues?.length) {
          return problem.issues.map((issue) => [issue.key, validationLabels[issue.code] ?? issue.code]
            .filter(Boolean).join(' · ')).join('；');
        }
      } catch {
        return message;
      }
    }
    return message;
  }
  return error instanceof Error ? error.message : message;
}
