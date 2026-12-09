import type { MockProvider } from './providers/mockBridge';

/**
 * Production stub: real artifacts alias the demo bridge specifier here so
 * the demo package and its entry points never ship in the bundle.
 */
export function createMockDataProvider(): MockProvider {
  throw new Error('演示数据未包含在此产物中');
}
