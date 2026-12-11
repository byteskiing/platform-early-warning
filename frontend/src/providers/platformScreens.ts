import {
  BindingsClient,
  ScreensClient,
  SwaggerException,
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

export async function publishPlatformScreen(screenId: string, request?: typeof fetch): Promise<number> {
  const client = platformBindings(request);
  const draft = await client.draftGET(screenId);
  if (!draft?.draftId) throw new Error('未找到驾驶舱场景草稿');
  if (!draft.bindings?.scenes?.length) throw new Error('请先配置至少一个场景再发布');

  const published = await client.apply(screenId, { draftId: draft.draftId });
  if (published?.version == null) throw new Error('未收到发布版本，请重试');
  return published.version;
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
