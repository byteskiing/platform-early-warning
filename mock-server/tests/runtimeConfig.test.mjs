import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runtimeConfig } from '../runtimeConfig.mjs';
import { createScreenStore } from '../seedData.mjs';

test('demo runtime uses the authored template and resolves shared references once', () => {
  const template = JSON.parse(readFileSync(new URL('../../templates/coal-to-olefins.json', import.meta.url)));
  const screen = createScreenStore().list()[0];
  const runtime = runtimeConfig(screen);

  assert.deepEqual(runtime.cards.map((card) => card.id), template.cards.map((card) => card.id));
  assert.deepEqual(runtime.issues, []);
  const gasifier = runtime.points.filter((point) => point.sceneKey === 'R1201' && point.parameterKey === 'GASIFIER_TEMP');
  assert.equal(gasifier.length, 1);
  assert.equal(gasifier[0].tagId, 1002);
  assert.ok(runtime.points.some((point) => point.sceneKey === 'gasification' && point.parameterKey === 'PLANT_HEALTH_INDEX'));
});
