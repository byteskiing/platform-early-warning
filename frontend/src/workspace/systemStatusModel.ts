import type {
  OpcConnectionStateDto,
  RuntimeCardView,
  RuntimePointView,
  SourceIssueView,
  TagValueDto,
} from '@/contracts/data-source.contract';
import { SCENE_ISSUES } from '@/providers/platformScreens';
import { sceneDisplayName } from '@/screens/coal-to-olefins/points';
import { pointIdentity } from '@/stores/earlyWarningStore';

const OPC_BAD_UNCERTAIN_MASK = 0xc0000000;

export type DiagnosticCategory =
  | 'healthy'
  | 'binding_issue'
  | 'server_disconnected'
  | 'transport_disconnected'
  | 'no_value'
  | 'bad_quality'
  | 'invalidated';

export type DiagnosticStatusFilter = 'all' | 'problems' | 'binding_issue' | 'healthy';

export interface DiagnosticRuntimeInput {
  cards: RuntimeCardView[];
  points: (RuntimePointView & { tagName?: string | null })[];
  issues: SourceIssueView[];
  sceneNames?: Readonly<Record<string, string>>;
}

export interface DiagnosticPointRow {
  key: string;
  sceneKey: string;
  sceneName: string;
  parameterKey: string;
  label: string;
  regions: string[];
  unit: string;
  bindingStatus: string;
  bindingLabel: string;
  tagId: number | null;
  tagName: string;
  serverId: number | null;
  address: string;
  valueText: string;
  quality: string;
  statusCodeHex: string;
  sourceTimestamp: string | null;
  serverTimestamp: string | null;
  telemetrySequence: number | null;
  category: DiagnosticCategory;
  diagnosis: string;
}

export interface DiagnosticSummary {
  total: number;
  bound: number;
  bindingIssues: number;
  healthy: number;
  noValue: number;
  badQuality: number;
  disconnected: number;
}

export function formatStatusCodeHex(statusCode: number | null | undefined): string {
  if (statusCode == null || !Number.isFinite(statusCode)) return '—';
  return `0x${(statusCode >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

export function formatOpcValue(
  value: number | string | boolean | null | undefined,
  unit?: string | null,
): string {
  if (value === null || value === undefined || value === '') return '—';
  const raw = typeof value === 'number'
    ? (Number.isFinite(value) ? String(Number(value.toFixed(4))) : String(value))
    : typeof value === 'boolean'
      ? (value ? 'true' : 'false')
      : String(value);
  return unit ? `${raw} ${unit}` : raw;
}

export function formatUptime(uptimeSeconds?: number | null): string {
  if (uptimeSeconds == null || !Number.isFinite(uptimeSeconds)) return '—';
  const total = Math.max(0, Math.floor(uptimeSeconds));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小时 ${minutes} 分钟`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分钟`;
  return `${minutes} 分钟`;
}

export function formatMegabytes(bytes?: number | null): string {
  if (bytes == null || !Number.isFinite(bytes)) return '—';
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

export function buildDiagnosticRows(
  runtime: DiagnosticRuntimeInput | null,
  tagsById: Readonly<Record<number, TagValueDto & { serverDisconnected?: boolean }>>,
  serverStatesById: Readonly<Record<number, OpcConnectionStateDto>>,
  transportStatus: 'connected' | 'reconnecting' | 'disconnected',
  transportError?: string | null,
): DiagnosticPointRow[] {
  if (!runtime) return [];

  const pointMap = new Map<string, RuntimePointView & { tagName?: string | null }>();
  for (const point of runtime.points) {
    pointMap.set(pointIdentity(point.sceneKey, point.parameterKey), point);
  }
  const issueMap = new Map<string, string>();
  for (const issue of runtime.issues) {
    issueMap.set(issue.key.toLowerCase(), issue.code);
  }

  const orderedKeys: string[] = [];
  const regionsByKey = new Map<string, Set<string>>();
  const metaByKey = new Map<string, { sceneKey: string; parameterKey: string }>();

  for (const card of runtime.cards) {
    const key = pointIdentity(card.sceneKey, card.parameterKey);
    if (!metaByKey.has(key)) {
      orderedKeys.push(key);
      metaByKey.set(key, { sceneKey: card.sceneKey, parameterKey: card.parameterKey });
      regionsByKey.set(key, new Set());
    }
    regionsByKey.get(key)!.add(card.region);
  }

  for (const point of runtime.points) {
    const key = pointIdentity(point.sceneKey, point.parameterKey);
    if (!metaByKey.has(key)) {
      orderedKeys.push(key);
      metaByKey.set(key, { sceneKey: point.sceneKey, parameterKey: point.parameterKey });
      regionsByKey.set(key, new Set());
    }
  }

  return orderedKeys.map((key) => {
    const { sceneKey, parameterKey } = metaByKey.get(key)!;
    const point = pointMap.get(key);
    const bindingStatus = point?.bindingStatus ?? issueMap.get(key.toLowerCase()) ?? 'unavailable';
    const bindingLabel = bindingStatus === 'bound'
      ? '已绑定'
      : (SCENE_ISSUES[bindingStatus] ?? bindingStatus);
    const sceneName = runtime.sceneNames?.[sceneKey] ?? sceneDisplayName(sceneKey);
    const regions = Array.from(regionsByKey.get(key) ?? []);
    const tagId = point?.tagId ?? null;
    const tag = tagId != null ? tagsById[tagId] : undefined;
    const serverId = tag?.source?.serverId ?? point?.serverId ?? null;
    const serverState = serverId != null ? serverStatesById[serverId] : undefined;
    const unit = point?.unit ?? '';
    const address = tag?.address || point?.address || '';
    const tagName = point?.tagName ?? '';

    let category: DiagnosticCategory;
    let diagnosis: string;

    if (bindingStatus !== 'bound' || tagId == null || tagId <= 0) {
      category = 'binding_issue';
      diagnosis = bindingLabel;
    } else if (tag?.source && point?.serverId != null && tag.source.serverId !== point.serverId) {
      category = 'binding_issue';
      diagnosis = '点位所属 OPC 服务器已变更，请刷新配置';
    } else if (serverState && serverState.isConnected === false) {
      category = 'server_disconnected';
      diagnosis = serverState.errorMessage
        ? `OPC 服务器断开：${serverState.errorMessage}`
        : `OPC 服务器 #${serverId} 已断开`;
    } else if (tag?.serverDisconnected) {
      category = 'server_disconnected';
      diagnosis = 'OPC 服务器断开后尚未收到新读数';
    } else if (transportStatus === 'disconnected' && !tag) {
      category = 'transport_disconnected';
      diagnosis = transportError
        ? `OPC 实时链路未连接：${transportError}`
        : 'OPC 实时链路未连接';
    } else if (!tag) {
      category = 'no_value';
      diagnosis = transportStatus === 'reconnecting'
        ? 'OPC 实时链路重连中，等待读数'
        : '已订阅但尚未收到 OPC 读数（请检查采集点或 OPC 网关）';
    } else if (tag.sourceInvalidated) {
      category = 'invalidated';
      diagnosis = '实时链路中断超时，上次读数已失效';
    } else if (tag.quality !== 'Good' || (((tag.statusCode >>> 0) & OPC_BAD_UNCERTAIN_MASK) !== 0)) {
      category = 'bad_quality';
      diagnosis = `OPC 质量异常：${tag.quality} (${formatStatusCodeHex(tag.statusCode)})`;
    } else if (tag.value === null || tag.value === undefined || tag.value === '') {
      category = 'no_value';
      diagnosis = '收到 Good 状态但读数为 null';
    } else {
      category = 'healthy';
      diagnosis = '正常';
    }

    return {
      key,
      sceneKey,
      sceneName,
      parameterKey,
      label: point?.label ?? parameterKey,
      regions,
      unit,
      bindingStatus,
      bindingLabel,
      tagId,
      tagName,
      serverId,
      address,
      valueText: tag ? formatOpcValue(tag.value, unit) : '—',
      quality: tag?.quality ?? '—',
      statusCodeHex: tag ? formatStatusCodeHex(tag.statusCode) : '—',
      sourceTimestamp: tag?.sourceTimestamp ?? null,
      serverTimestamp: tag?.serverTimestamp ?? null,
      telemetrySequence: tag?.telemetrySequence ?? null,
      category,
      diagnosis,
    };
  });
}

export function summarizeDiagnostics(rows: readonly DiagnosticPointRow[]): DiagnosticSummary {
  let bound = 0;
  let bindingIssues = 0;
  let healthy = 0;
  let noValue = 0;
  let badQuality = 0;
  let disconnected = 0;

  for (const row of rows) {
    if (row.bindingStatus === 'bound' && row.tagId != null && row.tagId > 0) {
      bound++;
    } else {
      bindingIssues++;
    }
    switch (row.category) {
      case 'healthy':
        healthy++;
        break;
      case 'no_value':
        noValue++;
        break;
      case 'bad_quality':
        badQuality++;
        break;
      case 'server_disconnected':
      case 'transport_disconnected':
      case 'invalidated':
        disconnected++;
        break;
      case 'binding_issue':
        break;
    }
  }

  return {
    total: rows.length,
    bound,
    bindingIssues,
    healthy,
    noValue,
    badQuality,
    disconnected,
  };
}

export function filterDiagnosticRows(
  rows: readonly DiagnosticPointRow[],
  filter: { status: DiagnosticStatusFilter; scene: string; query: string },
): DiagnosticPointRow[] {
  const q = filter.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter.status === 'problems' && row.category === 'healthy') return false;
    if (filter.status === 'binding_issue' && row.category !== 'binding_issue') return false;
    if (filter.status === 'healthy' && row.category !== 'healthy') return false;
    if (filter.scene && row.sceneKey !== filter.scene) return false;
    if (!q) return true;
    return [
      row.sceneKey,
      row.sceneName,
      row.parameterKey,
      row.label,
      row.address,
      row.tagName,
      row.tagId != null ? String(row.tagId) : '',
      row.diagnosis,
      row.bindingStatus,
    ].some((field) => field.toLowerCase().includes(q));
  });
}
