interface EarlyWarningRuntimeConfig {
  API_GATEWAY_URL?: string;
  AUTH_AUTHORITY?: string;
  AUTH_CLIENT_ID?: string;
  SHELL_ORIGIN?: string;
}

function runtimeConfig(): EarlyWarningRuntimeConfig | undefined {
  return typeof window === 'undefined'
    ? undefined
    : (window as Window & { __env__?: EarlyWarningRuntimeConfig }).__env__;
}

export const isStandaloneMock = import.meta.env.EW_STANDALONE === 'true';
export function equipmentParameterTemplateUrl(templateId?: number): string {
  const origin = runtimeConfig()?.SHELL_ORIGIN || import.meta.env.SHELL_ORIGIN || '';
  const route = templateId === undefined ? 'new' : `${templateId}/edit`;
  return origin.replace(/\/$/, '') + `/equipment/config/parameter-catalog/${route}`;
}

export function getGatewayUrl(): string {
  return (runtimeConfig()?.API_GATEWAY_URL || import.meta.env.API_GATEWAY_URL || '').replace(/\/$/, '');
}

export function getAuthConfig() {
  return {
    authority: runtimeConfig()?.AUTH_AUTHORITY || import.meta.env.AUTH_AUTHORITY,
    clientId: runtimeConfig()?.AUTH_CLIENT_ID || 'platform-early-warning-spa',
  };
}

export function getMockUrl(): string | undefined {
  if (isStandaloneMock) return '';
  return import.meta.env.EARLY_WARNING_MOCK_URL || undefined;
}

export function getMockPointAllowlist(): ReadonlySet<string> {
  const points: string[] = JSON.parse(import.meta.env.EARLY_WARNING_MOCK_POINTS || '[]');
  return new Set(points.map((point) => point.toLowerCase()));
}
