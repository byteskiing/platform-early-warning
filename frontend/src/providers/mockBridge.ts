import type { IDataSourceProvider, ScreenCrudPort } from '@/contracts/data-source.contract';
import type { RuntimeConfiguration } from '@/providers/generated/early-warning-api-client';
import { subscribeSignalROpc } from '@/providers/realOpcProvider';
import { getMockUrl } from '@/providers/runtimeConfig';

export type MockProvider = IDataSourceProvider & ScreenCrudPort & {
  getRuntimeConfig(screenId: string, signal?: AbortSignal): Promise<RuntimeConfiguration>;
};

let provider: MockProvider | undefined;

export async function loadMockProvider(): Promise<MockProvider> {
  const base = getMockUrl();
  if (provider) return provider;

  const screens = '/api/v1/early-warning/screens';
  const warnings = '/api/v1/early-warning/warnings';
  const agents = '/api/v1/early-warning/agent';
  async function request<T>(route: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(base + route, { ...init, credentials: 'omit' });
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      throw new Error('无法连接模拟服务，请启动 Mock Server 后重试');
    }
    if (!response.ok) throw new Error(`演示服务请求失败 (${response.status})`);
    return response.json() as Promise<T>;
  }
  function json(method: string, body: unknown): RequestInit {
    return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  }

  provider = {
    kind: 'mock',
    subscribeOpc: (assetIds, tagIds, onBatch, onStatus, signal) =>
      subscribeSignalROpc(base + '/hubs/opc', assetIds, tagIds, onBatch, onStatus, undefined, signal),
    queryHistory: (input, signal) => request('/api/v1/opc/history/query', { ...json('POST', input), signal }),
    listScreens: (signal) => request(screens, { signal }),
    createScreen: (input) => request(screens, json('POST', input)),
    updateScreen: (id, input) => request(screens + '/' + encodeURIComponent(id), json('PATCH', input)),
    deleteScreen: async (id) => { await request(screens + '/' + encodeURIComponent(id), { method: 'DELETE' }); },
    getRuntimeConfig: (id, signal) => request(screens + '/' + encodeURIComponent(id) + '/runtime-config', { signal }),
    fetchWarnings: (unitId) => request(warnings + (unitId ? '?unitId=' + encodeURIComponent(unitId) : '')),
    triggerWarning: (equipCode) => request(warnings + '/trigger', json('POST', { equipCode })),
    recoverWarnings: async () => { await request(warnings + '/recover', { method: 'POST' }); },
    fetchAgentRun: (level, unitId, warningActive) =>
      request(agents + '/run?' + new URLSearchParams({ level, unitId, warningActive: String(warningActive) })),
    askAgent: (prompt, unitId) => request(agents + '/qa', json('POST', { prompt, unitId })),
  };
  return provider;
}
