import { describe, expect, it } from 'vitest';
import type { OpcConnectionStateDto, TagValueDto } from '@/contracts/data-source.contract';
import {
  buildDiagnosticRows,
  filterDiagnosticRows,
  formatOpcValue,
  formatStatusCodeHex,
  summarizeDiagnostics,
  type DiagnosticRuntimeInput,
} from '@/workspace/systemStatusModel';

const sampleRuntime: DiagnosticRuntimeInput = {
  sceneNames: {
    R1201: '1# 气化炉',
    R1202: '2# 气化炉',
  },
  cards: [
    { id: 'c1', region: 'kpi', kind: 'value', sceneKey: 'R1201', parameterKey: 'TEMP' },
    { id: 'c2', region: 'kpi', kind: 'value', sceneKey: 'R1201', parameterKey: 'PRESSURE' },
    { id: 'c3', region: 'kpi', kind: 'value', sceneKey: 'R1201', parameterKey: 'FLOW' },
    { id: 'c4', region: 'kpi', kind: 'value', sceneKey: 'R1202', parameterKey: 'TEMP' },
    { id: 'c5', region: 'kpi', kind: 'value', sceneKey: 'R1202', parameterKey: 'LEVEL' },
  ],
  points: [
    {
      sceneKey: 'R1201',
      parameterKey: 'TEMP',
      label: '炉温',
      unit: '°C',
      tagId: 101,
      serverId: 1,
      bindingStatus: 'bound',
      referenceRevision: 'rev1',
      address: 'ns=2;s=R1201.TEMP',
      tagName: 'TI_1201',
    },
    {
      sceneKey: 'R1201',
      parameterKey: 'PRESSURE',
      label: '炉压',
      unit: 'MPa',
      tagId: 102,
      serverId: 1,
      bindingStatus: 'bound',
      referenceRevision: 'rev2',
      address: 'ns=2;s=R1201.PRESSURE',
      tagName: 'PI_1201',
    },
    {
      sceneKey: 'R1201',
      parameterKey: 'FLOW',
      label: '流量',
      unit: 'Nm³/h',
      tagId: 103,
      serverId: 1,
      bindingStatus: 'bound',
      referenceRevision: 'rev3',
      address: 'ns=2;s=R1201.FLOW',
      tagName: 'FI_1201',
    },
    {
      sceneKey: 'R1202',
      parameterKey: 'TEMP',
      label: '炉温',
      unit: '°C',
      tagId: 201,
      serverId: 2,
      bindingStatus: 'bound',
      referenceRevision: 'rev4',
      address: 'ns=2;s=R1202.TEMP',
      tagName: 'TI_1202',
    },
  ],
  issues: [
    { key: 'R1202/LEVEL', code: 'subscription_required' },
  ],
};

function makeTag(overrides: Partial<TagValueDto> & { tagId: number }): TagValueDto {
  return {
    address: 'ns=2;s=TEST',
    value: 123.45,
    telemetrySequence: 10,
    source: { gatewayInstanceId: 'gw-1', serverId: 1, address: 'ns=2;s=TEST', generation: 1 },
    statusCode: 0,
    quality: 'Good',
    sourceTimestamp: '2026-12-25T07:00:00Z',
    serverTimestamp: '2026-12-25T07:00:01Z',
    assetId: 10,
    ...overrides,
  };
}

describe('systemStatusModel', () => {
  it('classifies healthy, no-value, bad-quality, server-disconnected, and binding-issue rows', () => {
    const tags: Record<number, TagValueDto> = {
      101: makeTag({ tagId: 101, address: 'ns=2;s=R1201.TEMP', value: 1320.5 }),
      102: makeTag({ tagId: 102, address: 'ns=2;s=R1201.PRESSURE', value: 4.12, quality: 'Bad', statusCode: 0x80340000 }),
    };
    const servers: Record<number, OpcConnectionStateDto> = {
      1: { serverId: 1, serverName: 'OPC-1', isConnected: true, timestamp: '2026-12-25T07:00:00Z' },
      2: { serverId: 2, serverName: 'OPC-2', isConnected: false, errorMessage: 'Connection refused', timestamp: '2026-12-25T07:00:00Z' },
    };

    const rows = buildDiagnosticRows(sampleRuntime, tags, servers, 'connected');
    expect(rows).toHaveLength(5);

    const byKey = new Map(rows.map((r) => [r.key, r]));
    expect(byKey.get('r1201/TEMP')).toMatchObject({
      category: 'healthy',
      valueText: '1320.5 °C',
      tagName: 'TI_1201',
      address: 'ns=2;s=R1201.TEMP',
      diagnosis: '正常',
    });
    expect(byKey.get('r1201/PRESSURE')).toMatchObject({
      category: 'bad_quality',
      statusCodeHex: '0x80340000',
    });
    expect(byKey.get('r1201/FLOW')).toMatchObject({
      category: 'no_value',
      valueText: '—',
      address: 'ns=2;s=R1201.FLOW',
    });
    expect(byKey.get('r1202/TEMP')).toMatchObject({
      category: 'server_disconnected',
      diagnosis: 'OPC 服务器断开：Connection refused',
    });
    expect(byKey.get('r1202/LEVEL')).toMatchObject({
      category: 'binding_issue',
      bindingStatus: 'subscription_required',
    });

    const summary = summarizeDiagnostics(rows);
    expect(summary).toEqual({
      total: 5,
      bound: 4,
      bindingIssues: 1,
      healthy: 1,
      noValue: 1,
      badQuality: 1,
      disconnected: 1,
    });
  });

  it('filters by status, scene, and search query', () => {
    const tags: Record<number, TagValueDto> = {
      101: makeTag({ tagId: 101, address: 'ns=2;s=R1201.TEMP', value: 1320.5 }),
    };
    const rows = buildDiagnosticRows(sampleRuntime, tags, {}, 'connected');

    expect(filterDiagnosticRows(rows, { status: 'healthy', scene: '', query: '' })).toHaveLength(1);
    expect(filterDiagnosticRows(rows, { status: 'problems', scene: '', query: '' })).toHaveLength(4);
    expect(filterDiagnosticRows(rows, { status: 'binding_issue', scene: '', query: '' })).toHaveLength(1);
    expect(filterDiagnosticRows(rows, { status: 'all', scene: 'R1202', query: '' })).toHaveLength(2);
    expect(filterDiagnosticRows(rows, { status: 'all', scene: '', query: 'TI_1201' })).toHaveLength(1);
  });

  it('formats OPC values and status codes cleanly', () => {
    expect(formatOpcValue(12.34567, 'MPa')).toBe('12.3457 MPa');
    expect(formatOpcValue(null, 'MPa')).toBe('—');
    expect(formatOpcValue(true)).toBe('true');
    expect(formatStatusCodeHex(0)).toBe('0x00000000');
    expect(formatStatusCodeHex(0x80000000)).toBe('0x80000000');
  });
});
