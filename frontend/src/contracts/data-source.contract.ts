export type DataDomain = 'screens' | 'opc' | 'warning' | 'agent';
export type DomainSourceMode = 'real' | 'mock';

export interface EarlyWarningDataMode {
  screens: DomainSourceMode;
  opc: DomainSourceMode;
  warning: DomainSourceMode;
  agent: DomainSourceMode;
}

export type OpcQuality = 'Good' | 'Bad' | 'Uncertain' | 'Unknown';

/** Mirrors OPC.Shared.OpcTelemetrySource */
export interface OpcTelemetrySourceDto {
  gatewayInstanceId: string;
  serverId: number;
  address: string;
  generation: number;
}

/** Mirrors OPC.Shared.TagValue (serverId lives on source.serverId) */
export interface TagValueDto {
  tagId: number;
  address: string;
  value: number | string | boolean | null;
  telemetrySequence: number;
  source?: OpcTelemetrySourceDto | null;
  sourceInvalidated?: boolean;
  statusCode: number; // uint32: Good=0x00000000, Uncertain=0x40000000, Bad=0x80000000
  quality: OpcQuality;
  sourceTimestamp: string;
  serverTimestamp: string;
  assetId: number;
  assetCode?: string | null;
}

/** Mirrors OPC.Shared.OpcConnectionState */
export interface OpcConnectionStateDto {
  serverId: number;
  serverName: string;
  isConnected: boolean;
  errorMessage?: string | null;
  timestamp: string;
}

/** Mirrors OPC.Shared.OpcTelemetrySnapshot */
export interface OpcTelemetrySnapshotDto {
  generatedAt: string;
  values: TagValueDto[];
  connectionStates: OpcConnectionStateDto[];
  gatewayInstanceId: string;
}

/** Mirrors OPC.Shared.Models.OpcTrendPoint */
export interface OpcTrendPointDto {
  timestampUnixMs: number;
  value: number;
  statusCode: number; // Folded 16-bit status: (statusCode & 0xC000) === 0 => Good
  isGood?: boolean;
}

export type HistoryRangePreset = '24h' | '2h' | '1h';

/** Mirrors OPC.Shared.Models.UnifiedTelemetryQueryRequest */
export interface UnifiedTelemetryQueryRequestDto {
  tagIds: number[];
  startTimeUtc: string;
  endTimeUtc: string;
  sourcePreference?: 'LivePreferred' | 'ArchiveOnly';
  samplingMode?: 'Raw';
}

export interface UnifiedTelemetryCoverageDto {
  actualStartUtc?: string | null;
  actualEndUtc?: string | null;
  pointCount: number;
  isComplete: boolean;
  source: string;
}

export interface UnifiedTelemetrySeriesDto {
  tagId: number;
  points: OpcTrendPointDto[];
  coverage: UnifiedTelemetryCoverageDto;
}

/** Mirrors OPC.Shared.Models.UnifiedTelemetryQueryResponse */
export interface UnifiedTelemetryQueryResponseDto {
  resolvedSource: string;
  resolvedProvider: string;
  fallbackReason?: string | null;
  requestedStartUtc: string;
  requestedEndUtc: string;
  series: UnifiedTelemetrySeriesDto[];
}

export type RuntimePointStatus =
  | 'bound'
  | 'unbound'
  | 'scene_unbound'
  | 'parameter_missing'
  | 'tag_missing'
  | 'tag_inactive'
  | 'unavailable';

/** Mirrors EarlyWarning.Application.RuntimeCard. */
export interface RuntimeCardView {
  id: string;
  region: string;
  kind: string;
  fractionDigits?: number | null;
  sceneKey: string;
  parameterKey: string;
}

/** Mirrors EarlyWarning.Application.RuntimePoint. */
export interface RuntimePointView {
  sceneKey: string;
  parameterKey: string;
  label: string;
  unit?: string | null;
  tagId?: number | null;
  serverId?: number | null;
  bindingStatus: RuntimePointStatus;
  referenceRevision: string;
}

export interface SourceIssueView {
  key: string;
  code: string;
}

export interface KeyPointConfig {
  tagId: number;
  /** Logical identity of the point: sceneKey/parameterKey drive the unified data entry. */
  bindingStatus?: RuntimePointStatus | 'demo' | 'unconfigured';
  pointKey: string;       // e.g. 'OXYGEN_COAL_RATIO', 'GASIFIER_TEMP', 'SLURRY_CONC'
  address: string;        // OPC UA NodeId or DA ItemId
  label: string;          // Display name e.g. '氧煤比'
  unit: string;           // e.g. 'Nm³/m³', '°C', '%', 'MPa'
  equipCode: string;      // e.g. 'R1201', 'T1301', 'X1301'
  unitId: 'coal' | 'slurry' | 'gas' | 'flash' | 'water' | 'shift';
  assetId: number;
  assetCode: string;
  serverId: number;
  nominal: number;
  lowLimit?: number;
  highLimit?: number;
}

export interface WarningConsequenceDto {
  text: string;
  severity: '严重' | '较重' | '一般';
  likelihood: '高' | '中' | '低';
}

export interface WarningEventDto {
  id: string;
  code: string;
  severity: 'P1' | 'P2' | 'P3';
  title: string;
  status: 'active' | 'acknowledged' | 'recovered';
  unitId: string;
  unitName: string;
  equipCode?: string;
  time: string;
  durationSec: number;
  summary: string;
  riskStatement: string;
  causes: string[];
  consequences: WarningConsequenceDto[];
  actions: string[];
}

export interface AgentStepDto {
  id: string;
  label: string;
  detail?: string;
  durationMs?: number;
}

export interface AgentRunDto {
  status: 'working' | 'done' | 'stopped' | 'error';
  label: string;
  detail?: string;
  startedAt: number;
  steps: AgentStepDto[];
}

export interface AgentQaResponseDto {
  answer: string;
  metrics: Array<{ label: string; value: string; unit?: string }>;
  trendBars: Array<{ primary: number; secondary: number }>;
}

export interface ScreenSummaryDto {
  id: string;
  templateKey: string;
  name: string;
  description: string;
  plantName: string;
  rootAssetId?: number;
  status: 'active' | 'standby';
  zoneCount: number;
  unitCount: number;
  updatedAt: string;
}

export interface OpcBatchUpdate {
  tags: TagValueDto[];
  connectionStates: OpcConnectionStateDto[];
  receivedAt: number;
}

export interface ScreenCrudPort {
  listScreens(signal?: AbortSignal): Promise<ScreenSummaryDto[]>;
  createScreen(input: {
    name: string;
    description?: string;
    plantName?: string;
    templateKey?: string;
  }): Promise<ScreenSummaryDto>;
  updateScreen(
    id: string,
    patch: Partial<Pick<ScreenSummaryDto, 'name' | 'description' | 'plantName' | 'status'>>,
  ): Promise<ScreenSummaryDto>;
  deleteScreen(id: string): Promise<void>;
}

export interface IDataSourceProvider {
  readonly kind: DomainSourceMode;
  /** Demo providers manage the cockpit catalog; real screens come from the platform API. */
  listScreens?(signal?: AbortSignal): Promise<ScreenSummaryDto[]>;
  createScreen?(input: {
    name: string;
    description?: string;
    plantName?: string;
    templateKey?: string;
  }): Promise<ScreenSummaryDto>;
  updateScreen?(
    id: string,
    patch: Partial<Pick<ScreenSummaryDto, 'name' | 'description' | 'plantName' | 'status'>>,
  ): Promise<ScreenSummaryDto>;
  deleteScreen?(id: string): Promise<void>;
  subscribeOpc(
    assetIds: number[],
    tagIds: number[],
    onBatch: (update: OpcBatchUpdate) => void,
    onTransportStatus?: (status: 'connected' | 'reconnecting' | 'disconnected', error?: string) => void,
  ): Promise<() => Promise<void>>;
  queryHistory(request: UnifiedTelemetryQueryRequestDto): Promise<UnifiedTelemetryQueryResponseDto>;
  fetchWarnings(unitId?: string): Promise<WarningEventDto[]>;
  triggerWarning(equipCode?: string): Promise<WarningEventDto>;
  recoverWarnings(): Promise<void>;
  fetchAgentRun(level: 'factory' | 'plant' | 'unit', unitId: string, warningActive: boolean): Promise<AgentRunDto>;
  askAgent(prompt: string, unitId: string): Promise<AgentQaResponseDto>;
}
