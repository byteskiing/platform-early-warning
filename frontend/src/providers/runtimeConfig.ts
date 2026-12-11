interface EarlyWarningRuntimeConfig {
  API_GATEWAY_URL?: string;
  AUTH_AUTHORITY?: string;
  AUTH_CLIENT_ID?: string;
  SHELL_ORIGIN?: string;
  HELP_BASE_URL?: string;
}

function runtimeConfig(): EarlyWarningRuntimeConfig | undefined {
  return typeof window === 'undefined'
    ? undefined
    : (window as Window & { __env__?: EarlyWarningRuntimeConfig }).__env__;
}

export const isStandaloneMock = import.meta.env.EW_STANDALONE === 'true';
export const isMockMode = isStandaloneMock || (typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('source') === 'mock');
export function equipmentParameterTemplateUrl(templateId?: number): string {
  const origin = runtimeConfig()?.SHELL_ORIGIN || import.meta.env.SHELL_ORIGIN || '';
  const route = templateId === undefined ? 'new' : `${templateId}/edit`;
  return origin.replace(/\/$/, '') + `/equipment/config/parameter-catalog/${route}`;
}

export function getShellHomeUrl(): string {
  const origin = (runtimeConfig()?.SHELL_ORIGIN || import.meta.env.SHELL_ORIGIN || '').trim().replace(/\/$/, '');
  return origin || '/';
}

export function getPlatformHelpUrl(): string {
  const configured = runtimeConfig()?.HELP_BASE_URL?.trim().replace(/\/$/, '');
  if (configured) {
    return `${configured}/getting-started/overview`;
  }
  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
    return `${window.location.protocol}//${window.location.hostname}:5192/getting-started/overview`;
  }
  return '/help/getting-started/overview';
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

export function getMockUrl(): string {
  return isStandaloneMock ? '' : 'http://127.0.0.1:8299';
}
