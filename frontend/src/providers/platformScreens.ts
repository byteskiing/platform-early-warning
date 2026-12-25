import {
  BindingsClient,
  ScreensClient,
  SwaggerException,
  SystemStatusClient,
  type BindingDraft,
  type BindingImportPreview,
  type BindingImportReceipt,
  type ScenePlanInput,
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

export function platformSystemStatus(request: typeof fetch = platformFetch) {
  return new SystemStatusClient(getGatewayUrl(), { fetch: request });
}

export const SCENE_ISSUES: Record<string, string> = {
  subscription_required: '请在设备管理中启用点位订阅，或更换点位',
  parameter_missing: '模板缺少本次投用参数',
  unbound: '尚未绑定点位',
  duplicate_equipment_measurement: '多个设备使用同一测量点',
  engineering_unit_mismatch: '工程单位不一致',
  data_type_mismatch: '点位数据类型不匹配',
  tag_missing: '点位已删除',
  tag_inactive: '点位已停用',
  unavailable: '上游暂时不可用',
  unauthorized: '无权读取该点位',
  scene_unbound: '场景未指定资产或参数模板',
  planned_equipment_missing: '计划中的设备尚未建立实例',
  equipment_outside_plan: '设备未纳入计划',
  template_unavailable: '参数模板不存在或已停用',
  template_asset_type_mismatch: '参数模板与设备类型不匹配',
  template_parameters_missing: '参数模板缺少此场景使用的参数',
  scene_asset_required: '已投用的设备尚未指定资产',
  parameter_template_required: '已投用的场景尚未选择参数模板',
  parent_not_in_service: '父场景未投用',
  outside_parent_asset: '资产不在父场景的资产范围内',
  invalid_collection_asset: '采集资产不在该设备的上级范围内',
  invalid_scene_asset: '场景资产不可用',
  duplicate_scene_asset: '多个场景使用同一资产',
  invalid_parent: '父场景类型不符',
  duplicate_model_anchor: '同一父场景下的位置重复',
  invalid_model_anchor: '位置不可用',
  factory_asset_mismatch: '全厂资产与驾驶舱根资产不一致',
  single_factory_required: '需要唯一的全厂实例',
  duplicate_display_source: '同一类型的展示来源多于一个',
  invalid_or_duplicate_scene: '请选择有效的场景资产和参数模板',
  invalid_or_duplicate_hazard: '已有隐患引用，请保留对应的场景资产',
  scene_required: '至少投用一个场景',
  hazard_unavailable: '已关联的隐患不可用',
  not_found: '参数模板不可用',
  access_denied: '无权读取参数模板或关联对象',
  upstream_unavailable: '暂时无法读取上游配置',
};

/**
 * Publishes a draft the server has just checked. A scene plan must pass the
 * strict check and is published with exactly the checked binding revision; a
 * fixed-position screen keeps its looser batch commissioning.
 */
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
 * Replaces the draft's scene plan with the result of `build`. The PUT body is
 * strict (unknown members rejected), so a builder changes only the rows it
 * edits and carries every other field verbatim; retained instances keep their
 * sceneInstanceId and scene number. Returns the fresh draft; the draftId
 * rotates on every plan write. Publishing stays a separate step.
 */
export async function saveScenePlan(
  screenId: string,
  expectedDraftId: string | undefined,
  build: (plan: ScenePlanInput) => ScenePlanInput,
  request?: typeof fetch,
): Promise<BindingDraft> {
  if (!expectedDraftId) throw new Error('未找到驾驶舱场景草稿');
  const client = platformBindings(request);
  const plan = await client.editScenePlan(screenId);
  if (plan.draftId !== expectedDraftId) throw new Error('配置版本已变更，请刷新页面');
  return client.scenePlan(screenId, build(plan));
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
