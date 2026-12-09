import type { DomainSourceMode } from '../contracts/data-source.contract';

interface EarlyWarningRuntimeConfig {
  API_GATEWAY_URL?: string;
  AUTH_AUTHORITY?: string;
  AUTH_CLIENT_ID?: string;
  EARLY_WARNING_MOCK_URL?: string;
}

function runtimeConfig(): EarlyWarningRuntimeConfig | undefined {
  return typeof window === 'undefined'
    ? undefined
    : (window as Window & { __env__?: EarlyWarningRuntimeConfig }).__env__;
}

export const isStandaloneMock = import.meta.env.EW_STANDALONE === 'true';
const modeKey = 'early-warning.data-source';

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
  const url = runtimeConfig()?.EARLY_WARNING_MOCK_URL || import.meta.env.EARLY_WARNING_MOCK_URL;
  return url?.trim().replace(/\/$/, '') || undefined;
}

export function initialSourceMode(): DomainSourceMode {
  if (isStandaloneMock || import.meta.env.EW_DEFAULT_MODE !== 'real') return 'mock';
  try {
    if (getMockUrl() && window.sessionStorage.getItem(modeKey) === 'mock') return 'mock';
  } catch { /* Storage can be unavailable in embedded or private browsing contexts. */ }
  return 'real';
}

export function rememberSourceMode(mode: DomainSourceMode): void {
  try {
    if (!isStandaloneMock) window.sessionStorage.setItem(modeKey, mode);
  } catch { /* The selected mode still applies to the current view. */ }
}
