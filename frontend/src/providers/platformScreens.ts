import { ScreensClient, SwaggerException } from './generated/early-warning-api-client';
import type { ScreenSummaryDto } from '../contracts/data-source.contract';
import { platformFetch } from './platformSession';
import { getGatewayUrl } from './runtimeConfig';

export function platformScreens() {
  return new ScreensClient(getGatewayUrl(), { fetch: platformFetch });
}

export async function listPlatformScreens(signal?: AbortSignal): Promise<ScreenSummaryDto[]> {
  const screens = await platformScreens().screensAll(signal);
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

export function screenRequestError(error: unknown, message: string): string {
  if (error instanceof SwaggerException) {
    if (error.status === 401) return '平台会话已失效，请登录平台后重试';
    if (error.status === 403) return '当前账号没有读取此数据的权限';
    if (error.status === 404) return '未找到驾驶舱或生效配置';
    if (error.status === 409) return '配置版本已变更，请刷新页面';
    return message;
  }
  return error instanceof Error ? error.message : message;
}
