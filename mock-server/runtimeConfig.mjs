import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SEED_KEY_POINTS } from './seedData.mjs';

const file = (suffix) => readFileSync(new URL(`../templates/coal-to-olefins${suffix}.json`, import.meta.url), 'utf8')
  .replace(/^\uFEFF/, '').replace(/\r\n?|[\u0085\u2028\u2029\f]/g, '\n');
const manifest = file('');
const layout = file('.positions');
const definition = file('.scenes');
// Same content identity as ScreenTemplateCatalog and SceneTypeCatalog, independent of Git line endings.
const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const templateRevision = digest([digest(manifest).toUpperCase(), definition, layout].join('|'));
const template = JSON.parse(manifest);
const { positions, anchors } = JSON.parse(layout);
const types = new Map(JSON.parse(definition).types.map((type) => [type.sceneTypeKey, type]));
const models = new Map([
  ...positions.map((p) => [p.sceneTypeKey, { sceneTypeKey: p.sceneTypeKey, modelKey: p.sceneKey }]),
  ...anchors.map((p) => [p.anchorKey, p]),
]);
const fixtures = new Map(SEED_KEY_POINTS.map((p) => [`${p.equipCode.toLowerCase()}/${p.pointKey}`, p]));
const owner = new Map(positions.flatMap((p) =>
  [p.sceneTypeKey, ...(p.overviewTypes ?? [])].map((type) => [type, p.sceneKey])));

// Mock identities live exclusively in this process. Keep stable numbers even when order changes.
const slots = [
  [11, 'factory', 300], [12, 'gasification-plant', 302],
  [13, 'coal-grinding-unit', 401], [14, 'slurry-preparation-unit', 402],
  [15, 'gasification-unit', 403], [16, 'flash-unit', 404],
  [17, 'grey-water-unit', 405], [18, 'shift-unit', 406],
  [19, 'gasifier', 3021], [20, 'syngas-scrubber', 3022], [21, 'venturi-scrubber', 3023],
  [25, 'slurry-tank', 3025], [26, 'mill', 3029], [27, 'high-pressure-flash-tank', 3026],
  [29, 'clarifier', 3027], [31, 'shift-reactor', 3028],
];

function mockId(screen, anchor) {
  const hex = createHash('sha256').update(`${screen}/${anchor}`).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), '8' + hex.slice(13, 16), 'a' + hex.slice(17, 20), hex.slice(20, 32)].join('-');
}

export function runtimeConfig(screen) {
  const points = new Map();
  const scenes = [];
  const issues = new Map();
  const modelScenes = {};
  const sceneByType = new Map();
  const instances = slots.map(([sceneNumber, anchorKey, assetId]) => {
    const { sceneTypeKey, modelKey } = models.get(anchorKey);
    const type = types.get(sceneTypeKey);
    const sceneKey = 'S' + String(sceneNumber).padStart(4, '0');
    if (sceneByType.has(sceneTypeKey)) throw new Error(`Ambiguous mock source: ${sceneTypeKey}`);
    sceneByType.set(sceneTypeKey, sceneKey);
    modelScenes[modelKey] = sceneKey;
    scenes.push({ sceneKey, assetId });
    return {
      sceneKey, sceneNumber, sceneTypeKey, anchorKey, sceneInstanceId: mockId(screen.id, anchorKey),
      parentInstanceId: type.parentTypes.length ? mockId(screen.id, type.parentTypes[0]) : null,
      displayName: type.kind === 'equipment' ? `${type.name} ${modelKey}` : type.name,
      inService: true, sortOrder: sceneNumber, displaySource: false,
      optionalParameters: type.parameters.filter((p) => !p.required).map((p) => p.parameterKey),
    };
  });
  const cards = template.cards.map(({ source, ...card }) => {
    const sceneKey = sceneByType.get(source.sceneKey);
    const parameterKey = source.parameterKey;
    if (!sceneKey) throw new Error(`Missing mock scene: ${source.sceneKey}`);
    const key = `${sceneKey}/${parameterKey}`;
    const point = fixtures.get(`${owner.get(source.sceneKey).toLowerCase()}/${parameterKey}`);
    if (point) {
      points.set(key, {
        sceneKey, parameterKey,
        label: point.label, unit: point.unit, tagId: point.tagId, address: point.address,
        serverId: point.serverId, bindingStatus: 'bound',
        referenceRevision: `mock-${screen.id}-${templateRevision}-${key}-${point.tagId}`,
      });
    } else {
      issues.set(key, { key, code: 'unbound' });
    }
    return { ...card, sceneKey, parameterKey };
  });

  return {
    screen: { ...screen, activeVersion: 1 },
    templateRevision, bindingRevision: templateRevision,
    instances, modelScenes, cards, points: [...points.values()], scenes, issues: [...issues.values()],
  };
}
