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
  assert.match(runtime.templateRevision, /^[a-f0-9]{16}$/);
  assert.equal(runtime.instances.length, 16);
  for (const card of runtime.cards) {
    assert.match(card.sceneKey, /^S\d{4}$/);
    assert.ok(runtime.points.some((point) => point.sceneKey === card.sceneKey && point.parameterKey === card.parameterKey));
  }
  const gasifier = runtime.points.filter((point) => point.sceneKey === runtime.modelScenes.R1201 && point.parameterKey === 'GASIFIER_TEMP');
  assert.equal(runtime.modelScenes.R1201, 'S0019');
  assert.equal(runtime.modelScenes.T1301, 'S0020');
  assert.equal(runtime.modelScenes.V1305, undefined);
  assert.equal(runtime.points.length, 21);
  assert.equal(new Set(runtime.scenes.map((s) => s.assetId)).size, runtime.instances.length);
  assert.equal(new Set(runtime.instances.map((s) => s.sceneInstanceId)).size, runtime.instances.length);
  assert.ok(runtime.instances.every((n) => n.parentInstanceId === null ||
    runtime.instances.some((p) => p.sceneInstanceId === n.parentInstanceId)));
  assert.ok(runtime.points.some((p) => p.parameterKey === 'UNIT_GAS_HEALTH_INDEX' && p.sceneKey === runtime.modelScenes.gas));
  assert.equal(gasifier.length, 1);
  assert.equal(gasifier[0].tagId, 1002);
  assert.ok(runtime.points.some((point) => point.sceneKey === runtime.modelScenes.gasification && point.parameterKey === 'PLANT_HEALTH_INDEX'));
});
