import type { IDataSourceProvider } from '../contracts/data-source.contract';
import type { MockControls } from 'early-warning-mock';

export type MockProvider = IDataSourceProvider & MockControls;

let loading: Promise<MockProvider> | null = null;

declare global {
  interface Window {
    /** Demo fault injection surface for tests and the demo console. */
    __ewMockControls__?: MockProvider;
  }
}

/**
 * The only import site of the demo package. Production bundles alias this
 * specifier to a stub, so the demo code never ships with the real artifact.
 * The loaded provider also exposes the demo fault injection surface that the
 * browser tests use instead of the retired 8299 endpoints.
 */
export function loadMockProvider(): Promise<MockProvider> {
  return (loading ??= import('early-warning-mock').then((mod) => {
    const provider = mod.createMockDataProvider();
    if (typeof window !== 'undefined') {
      window.__ewMockControls__ = provider;
    }
    return provider;
  }));
}
