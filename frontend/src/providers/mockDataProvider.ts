import type {
  AgentQaResponseDto,
  AgentRunDto,
  IDataSourceProvider,
  OpcBatchUpdate,
  OpcQuality,
  ScreenSummaryDto,
  UnifiedTelemetryQueryRequestDto,
  UnifiedTelemetryQueryResponseDto,
  WarningEventDto,
} from '@/contracts/data-source.contract';
import { subscribeSignalROpc } from '@/providers/realOpcProvider';
import { getMockUrl } from '@/providers/runtimeConfig';

function resolveMockBaseUrl(): string {
  const configured = getMockUrl();
  if (configured === undefined) throw new Error('Mock 服务地址尚未配置');
  return configured;
}

async function mockFetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = resolveMockBaseUrl();
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(`${base}${path}`, { ...init, headers, credentials: 'omit' });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `Mock server HTTP ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}

export class MockDataProvider implements IDataSourceProvider {
  readonly kind = 'mock' as const;

  async subscribeOpc(
    assetIds: number[],
    tagIds: number[],
    onBatch: (update: OpcBatchUpdate) => void,
    onTransportStatus?: (status: 'connected' | 'reconnecting' | 'disconnected', error?: string) => void,
  ): Promise<() => Promise<void>> {
    const base = resolveMockBaseUrl();
    const hubUrl = base ? `${base}/hubs/opc` : '/hubs/opc';
    return subscribeSignalROpc(hubUrl, assetIds, tagIds, onBatch, onTransportStatus);
  }

  async queryHistory(
    request: UnifiedTelemetryQueryRequestDto,
  ): Promise<UnifiedTelemetryQueryResponseDto> {
    return mockFetchJson<UnifiedTelemetryQueryResponseDto>('/api/v1/opc/history/query', {
      method: 'POST',
      body: JSON.stringify({
        tagIds: request.tagIds,
        startTimeUtc: request.startTimeUtc,
        endTimeUtc: request.endTimeUtc,
        sourcePreference: request.sourcePreference ?? 'LivePreferred',
        samplingMode: request.samplingMode ?? 'Raw',
      }),
    });
  }

  async fetchWarnings(unitId?: string): Promise<WarningEventDto[]> {
    const query = unitId ? `?unitId=${encodeURIComponent(unitId)}` : '';
    return mockFetchJson<WarningEventDto[]>(`/api/v1/early-warning/warnings${query}`);
  }

  async triggerWarning(equipCode?: string): Promise<WarningEventDto> {
    return mockFetchJson<WarningEventDto>('/api/v1/early-warning/warnings/trigger', {
      method: 'POST',
      body: JSON.stringify({ equipCode }),
    });
  }

  async recoverWarnings(): Promise<void> {
    await mockFetchJson<{ ok: boolean }>('/api/v1/early-warning/warnings/recover', {
      method: 'POST',
    });
  }

  async fetchAgentRun(
    level: 'factory' | 'plant' | 'unit',
    unitId: string,
    warningActive: boolean,
  ): Promise<AgentRunDto> {
    const params = new URLSearchParams({
      level,
      unitId,
      warningActive: String(warningActive),
    });
    return mockFetchJson<AgentRunDto>(`/api/v1/early-warning/agent/run?${params.toString()}`);
  }

  async askAgent(prompt: string, unitId: string): Promise<AgentQaResponseDto> {
    return mockFetchJson<AgentQaResponseDto>('/api/v1/early-warning/agent/qa', {
      method: 'POST',
      body: JSON.stringify({ prompt, unitId }),
    });
  }

  async listScreens(signal?: AbortSignal): Promise<ScreenSummaryDto[]> {
    return mockFetchJson<ScreenSummaryDto[]>('/api/v1/early-warning/screens', { signal });
  }

  async createScreen(input: {
    name: string;
    description?: string;
    plantName?: string;
    templateKey?: string;
  }): Promise<ScreenSummaryDto> {
    return mockFetchJson<ScreenSummaryDto>('/api/v1/early-warning/screens', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async updateScreen(
    id: string,
    patch: Partial<Pick<ScreenSummaryDto, 'name' | 'description' | 'plantName' | 'status'>>,
  ): Promise<ScreenSummaryDto> {
    return mockFetchJson<ScreenSummaryDto>(
      `/api/v1/early-warning/screens/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }

  async deleteScreen(id: string): Promise<void> {
    await mockFetchJson<{ ok: boolean }>(
      `/api/v1/early-warning/screens/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      },
    );
  }

  async injectTagQuality(
    tagId: number,
    quality: Exclude<OpcQuality, 'Unknown'>,
    value?: number | null,
  ): Promise<void> {
    await mockFetchJson<{ ok: boolean }>('/api/v1/early-warning/faults/tag-quality', {
      method: 'POST',
      body: JSON.stringify({ tagId, quality, value }),
    });
  }

  async injectServerDisconnect(
    serverId: number,
    connected: boolean,
    errorMessage?: string,
  ): Promise<void> {
    await mockFetchJson<{ ok: boolean }>('/api/v1/early-warning/faults/server-disconnect', {
      method: 'POST',
      body: JSON.stringify({ serverId, connected, errorMessage }),
    });
  }

  async resetFaults(): Promise<void> {
    await mockFetchJson<{ ok: boolean }>('/api/v1/early-warning/faults/reset', {
      method: 'POST',
    });
  }
}

export const mockDataProvider = new MockDataProvider();
