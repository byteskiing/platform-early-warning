import type {
  AgentQaResponseDto,
  AgentRunDto,
  RuntimeCardView,
  RuntimePointView,
  ScreenSummaryDto,
  WarningEventDto,
} from '../frontend/src/contracts/data-source.contract';
import { SEED_KEY_POINTS } from './seedData';

/**
 * The demo fixture mirrors the packed `templates/coal-to-olefins.json`
 * declaration so the standalone demo resolves the same logical references as
 * the runtime configuration of a real site. Mock tag ids intentionally reuse
 * the well-known demo ids (1001…); real and mock caches stay isolated by
 * data source and screen session.
 */
export const MOCK_TEMPLATE_KEY = 'coal-to-olefins';

export const MOCK_TEMPLATE_CARDS: RuntimeCardView[] = [
  { id: 'factory-total-load', region: 'factory-overview', kind: 'number', fractionDigits: 1, sceneKey: 'factory', parameterKey: 'FACTORY_TOTAL_LOAD' },
  { id: 'factory-health-index', region: 'factory-overview', kind: 'number', fractionDigits: 1, sceneKey: 'factory', parameterKey: 'FACTORY_HEALTH_INDEX' },
  { id: 'r1201-oxygen-coal-ratio', region: 'unit-parameters', kind: 'number', fractionDigits: 2, sceneKey: 'R1201', parameterKey: 'OXYGEN_COAL_RATIO' },
  { id: 'gasifier-temperature', region: 'unit-parameters', kind: 'number', fractionDigits: 0, sceneKey: 'R1201', parameterKey: 'GASIFIER_TEMP' },
  { id: 'r1201-gasifier-pressure', region: 'unit-parameters', kind: 'number', fractionDigits: 2, sceneKey: 'R1201', parameterKey: 'GASIFIER_PRESSURE' },
  { id: 'r1201-quench-level', region: 'unit-parameters', kind: 'number', fractionDigits: 1, sceneKey: 'R1201', parameterKey: 'QUENCH_LEVEL' },
  { id: 'r1201-burner-cooling-flow', region: 'unit-parameters', kind: 'number', fractionDigits: 1, sceneKey: 'R1201', parameterKey: 'BURNER_COOLING_FLOW' },
  { id: 'r1201-carbon-conversion', region: 'unit-parameters', kind: 'number', fractionDigits: 1, sceneKey: 'R1201', parameterKey: 'CARBON_CONVERSION' },
  { id: 'gasifier-temperature-trend', region: 'equipment-details', kind: 'trend', sceneKey: 'R1201', parameterKey: 'GASIFIER_TEMP' },
  { id: 't1301-syngas-output', region: 'unit-parameters', kind: 'number', fractionDigits: 0, sceneKey: 'T1301', parameterKey: 'SYNGAS_OUTPUT' },
  { id: 't1301-scrubber-level', region: 'unit-parameters', kind: 'number', fractionDigits: 1, sceneKey: 'T1301', parameterKey: 'SCRUBBER_LEVEL' },
];

/** Scene keys the demo template declares; the demo binds them to demo assets. */
export const MOCK_TEMPLATE_SCENES = ['factory', 'R1201', 'T1301'];

/** Mock tag id per (sceneKey, parameterKey), derived from the demo point table. */
export const MOCK_POINT_TAGS: Record<string, number> = Object.fromEntries(
  SEED_KEY_POINTS.map((point) => [`${point.equipCode}/${point.pointKey}`, point.tagId]),
);

/**
 * Scenario coverage per scene in the demo: parameters without a demo tag stay
 * unbound so the UI exercises the 未配置 state. SLURRY_CONC and VENTURI_DP are
 * declared for scenes the demo template does not carry, so they stay out.
 */
export const MOCK_UNBOUND_KEYS = new Set(['T1301/SCRUBBER_LEVEL']);

export interface MockRuntimeConfig {
  screenId: string;
  name: string;
  activeVersion: number;
  templateRevision: string;
  bindingRevision: string;
  cards: RuntimeCardView[];
  scenes: Array<{ sceneKey: string; assetId: number }>;
  points: RuntimePointView[];
  issues: Array<{ key: string; code: string }>;
}

const MOCK_TEMPLATE_REVISION = 'demo-fixed-1';

export function buildMockRuntimeConfig(screen: Pick<ScreenSummaryDto, 'id' | 'name'>): MockRuntimeConfig {
  const assets: Record<string, number> = { factory: 300, R1201: 3021, T1301: 3022 };
  const labels: Record<string, string> = Object.fromEntries(
    SEED_KEY_POINTS.map((point) => [point.pointKey, point.label]),
  );
  const units: Record<string, string> = Object.fromEntries(
    SEED_KEY_POINTS.map((point) => [point.pointKey, point.unit]),
  );
  const servers: Record<string, number> = Object.fromEntries(
    SEED_KEY_POINTS.map((point) => [point.pointKey, point.serverId]),
  );

  const points: RuntimePointView[] = [];
  const issues: Array<{ key: string; code: string }> = [];
  const seen = new Set<string>();
  for (const card of MOCK_TEMPLATE_CARDS) {
    const identity = `${card.sceneKey}/${card.parameterKey}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    if (MOCK_UNBOUND_KEYS.has(identity)) {
      issues.push({ key: identity, code: 'unbound' });
      continue;
    }
    const tagId = MOCK_POINT_TAGS[identity];
    if (!tagId) {
      issues.push({ key: identity, code: 'unbound' });
      continue;
    }
    points.push({
      sceneKey: card.sceneKey,
      parameterKey: card.parameterKey,
      label: labels[card.parameterKey] ?? card.parameterKey,
      unit: units[card.parameterKey] ?? '',
      tagId,
      serverId: servers[card.parameterKey] ?? 1,
      bindingStatus: 'bound',
      referenceRevision: `demo-${identity}-${tagId}`,
    });
  }

  return {
    screenId: screen.id,
    name: screen.name,
    activeVersion: 1,
    templateRevision: MOCK_TEMPLATE_REVISION,
    bindingRevision: `demo-${screen.id}`,
    cards: MOCK_TEMPLATE_CARDS,
    scenes: MOCK_TEMPLATE_SCENES.map((sceneKey) => ({ sceneKey, assetId: assets[sceneKey] ?? 0 })),
    points,
    issues,
  };
}

export { buildAgentRun, buildAgentQaResponse } from './seedData';
export type { WarningEventDto, AgentRunDto, AgentQaResponseDto };
