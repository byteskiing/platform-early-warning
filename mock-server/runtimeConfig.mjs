import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SEED_KEY_POINTS } from './seedData.mjs';

const manifest = readFileSync(new URL('../templates/coal-to-olefins.json', import.meta.url));
const template = JSON.parse(manifest);
const templateRevision = createHash('sha256').update(manifest).digest('hex');
const fixtures = new Map(SEED_KEY_POINTS.map((point) => [`${point.equipCode.toLowerCase()}/${point.pointKey}`, point]));

export function runtimeConfig(screen) {
  const points = new Map();
  const scenes = new Map();
  const issues = new Map();
  const cards = template.cards.map(({ source, ...card }) => {
    const key = `${source.sceneKey.toLowerCase()}/${source.parameterKey}`;
    const point = fixtures.get(key);
    if (point) {
      scenes.set(source.sceneKey, { sceneKey: source.sceneKey, assetId: point.assetId });
      points.set(key, {
        ...source,
        label: point.label,
        unit: point.unit,
        tagId: point.tagId,
        address: point.address,
        serverId: point.serverId,
        bindingStatus: 'bound',
        referenceRevision: `mock-${templateRevision}-${point.tagId}`,
      });
    } else {
      issues.set(key, { key: `${source.sceneKey}/${source.parameterKey}`, code: 'unbound' });
    }
    return { ...card, ...source };
  });

  return {
    screen: { ...screen, activeVersion: 1 },
    templateRevision,
    bindingRevision: templateRevision,
    cards,
    points: [...points.values()],
    scenes: [...scenes.values()],
    issues: [...issues.values()],
  };
}
