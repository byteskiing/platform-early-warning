import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TagValueDto, WarningEventDto } from '@/contracts/data-source.contract';
import { runtimePointRows } from '@/providers/screenRuntime';
import { activeHazardsByUnit } from '@/screens/coal-to-olefins/hazardSelection';
import { LeftOperationsPanel } from '@/screens/coal-to-olefins/components/LeftOperationsPanel';
import { useEarlyWarningStore, type ScreenRuntimeState } from '@/stores/earlyWarningStore';

vi.mock('@/stores/earlyWarningStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/earlyWarningStore')>();
  const useStore = actual.useEarlyWarningStore;
  return { ...actual, useEarlyWarningStore: Object.assign(
    (select: (state: ReturnType<typeof useStore.getState>) => unknown) => select(useStore.getState()),
    useStore,
  ) };
});

describe('Original gasifier temperature panel', () => {
  const client = new QueryClient();
  function render(tagId: number, value: number, quality: TagValueDto['quality'] = 'Good', connected = true, warning?: WarningEventDto): string {
    const runtime: ScreenRuntimeState = {
      screenId: 'site-screen', name: '气化装置', activeVersion: 1, templateRevision: 'template',
      cards: [{
        id: warning ? 'r1201-oxygen-coal-ratio' : 'gasifier-temperature', region: 'unit-parameters', kind: 'number', fractionDigits: 0,
        sceneKey: 'R1201', parameterKey: 'GASIFIER_TEMP',
      }],
      points: [{
        sceneKey: 'R1201', parameterKey: 'GASIFIER_TEMP', label: '气化炉温度', unit: '°C',
        tagId, serverId: 11, bindingStatus: 'bound', referenceRevision: String(tagId), source: 'real',
      }],
      issues: [],
    };
    const timestamp = new Date().toISOString();
    const tag: TagValueDto = {
      tagId, address: 'test-tag', value, telemetrySequence: 1, statusCode: quality === 'Bad' ? 0x80000000 : 0, quality,
      sourceTimestamp: timestamp, serverTimestamp: timestamp, assetId: 12,
    };
    const store = useEarlyWarningStore.getState();
    store.setRuntimeConfig(runtime);
    store.applyOpcBatch({ tags: [tag], connectionStates: [{
      serverId: 11, serverName: 'Gateway unit test', isConnected: connected, timestamp,
    }], receivedAt: Date.now() });

    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <LeftOperationsPanel
          level="unit" unitTitle="气化单元总览" selectedUnit="gas" onSelectUnit={() => undefined}
          activeByUnit={activeHazardsByUnit(warning ? [warning] : [])} warnings={warning ? [warning] : []} demoWarning={false} points={runtimePointRows(runtime)}
        />
      </QueryClientProvider>,
    );
  }

  it('judges the field oxygen/coal ratio from the measurement even during an active hazard', () => {
    const warning: WarningEventDto = {
      id: 'water', status: 'active', title: '灰水隐患', equipCode: 'V1403', unitId: 'water',
      unitName: '灰水', code: 'H1', severity: 'P2', time: '', durationSec: 0, summary: '',
      riskStatement: '', causes: [], consequences: [], actions: [],
    };
    expect(render(8803, 405, 'Good', true, warning)).not.toContain('偏高');
    expect(render(8804, 405, 'Good', true, { ...warning, equipCode: 'R1201' })).not.toContain('偏高');
    expect(render(8805, 413, 'Good', true, warning)).toContain('偏高');
  });

  it('renders live values from both configured Tag IDs in the same original card', () => {
    expect(render(8701, 1337)).toContain('1,337');
    const after = render(8802, 1375);
    expect(after).toContain('data-testid="gasifier-temperature"');
    expect(after).toContain('1,375');
    expect(after).not.toContain('1,337');
  });
  it('shows source quality and connection faults instead of a cached temperature', () => {
    const bad = render(8802, 1375, 'Bad');
    expect(bad).toContain('Quality Bad');
    expect(bad).not.toContain('1,375');
    const offline = render(8802, 1375, 'Good', false);
    expect(offline).toContain('OPC Server 11 disconnected');
    expect(offline).not.toContain('1,375');
  });
});
