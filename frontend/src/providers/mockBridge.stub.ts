import type { MockProvider } from './mockBridge';

export type { MockProvider };

export async function loadMockProvider(): Promise<MockProvider> {
  throw new Error('演示数据源未配置');
}
