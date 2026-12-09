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

/**
 * Build-time mock inclusion: `EW_BUNDLE_MOCK=false` production bundles drop
 * the demo package and its entry entirely; the standalone and IIS demo
 * builds keep it. The runtime flag only governs whether the demo entry is
 * selectable in non-production environments.
 */
export const hasMockBundle = import.meta.env.EW_BUNDLE_MOCK !== 'false';
export const demoEntryEnabled =
  isStandaloneMock || (hasMockBundle && import.meta.env.ENABLE_DEMO_MODE !== 'false');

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

/** Standalone demo always starts fully mocked; platform builds default per build mode. */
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
