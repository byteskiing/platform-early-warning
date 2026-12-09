import type { IDataSourceProvider } from '@/contracts/data-source.contract';

export type MockProvider = IDataSourceProvider & {
  injectTagQuality(tagId: number, quality: 'Bad' | 'Uncertain' | 'Good', value?: number | null): void;
  injectServerDisconnect(serverId: number, connected: boolean, errorMessage?: string): void;
  resetFaults(): void;
  getRuntimeConfig(screen: { id: string; name: string }): unknown;
  isWarningActive(): boolean;
};

/**
 * Production replacement for the demo bridge: real artifacts carry no demo
 * package, so the loader rejects instead of importing anything.
 */
export async function loadMockProvider(): Promise<MockProvider> {
  throw new Error('演示数据未包含在此产物中');
}
