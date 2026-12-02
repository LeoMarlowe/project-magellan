import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { cloneOwnedGeometry } from '../scenery.mjs';
import { createTerrain, ULTRA_GRID } from '../terrain.mjs';
import { ultraIndices, ultraCoverage, FAR_SIZE, ULTRA_SIZE, FAR_VIEW, ULTRA_BLEND_END } from '../streaming-layout.mjs';
import { createWorld } from '../world.mjs';

test('chunk geometry owns its metadata and instance attributes independently', () => {
  const template = new THREE.BoxGeometry(), a = cloneOwnedGeometry(template), b = cloneOwnedGeometry(template);
  a.setAttribute('groundDelta', new THREE.InstancedBufferAttribute(new Float32Array([1, 2]), 1));
  b.setAttribute('groundDelta', new THREE.InstancedBufferAttribute(new Float32Array([3, 4, 5]), 1));
  assert.equal(template.userData.owned, undefined); assert.notEqual(a.userData, b.userData);
  assert.equal(template.hasAttribute('groundDelta'), false);
  let disposed = 0; b.addEventListener('dispose', () => disposed++); template.addEventListener('dispose', () => disposed++);
  a.dispose(); assert.equal(disposed, 0); assert.equal(b.getAttribute('groundDelta').count, 3);
  b.dispose(); template.dispose();
});
test('synthwave terrain skips the land colours, and switching back brings them back', () => {
  const world = createWorld(100003), terrain = createTerrain(world);
  const everyday = terrain.build(0, 0, 96, 4);
  assert.ok(everyday.color.some(c => c > 0) && everyday.coarseColor.some(c => c > 0));
  world.setSynthwave(true);
  const synth = terrain.build(0, 0, 96, 4);
  assert.ok(synth.color.every(c => c === 0) && synth.coarseColor.every(c => c === 0), 'its shader paints the land');
  assert.deepEqual(synth.position, everyday.position); assert.deepEqual(synth.normal, everyday.normal);
  assert.deepEqual(synth.coarseHeight, everyday.coarseHeight); assert.deepEqual(synth.coarseNormal, everyday.coarseNormal);
  world.setSynthwave(false);
  assert.deepEqual(terrain.build(0, 0, 96, 4).coarseColor, everyday.coarseColor);
});
test('worker terrain retains exact fine triangles and matching coarse boundaries', () => {
  const world = createWorld(100003), terrain = createTerrain(world);
  const a = terrain.build(-96, 0, 96, 4), b = terrain.build(0, 0, 96, 4);
  for (let z = 0; z <= 24; z++) {
    const i = (z * 25 + 24) * 3, j = z * 25 * 3;
    assert.equal(a.position[i + 1], b.position[j + 1]);
    assert.equal(a.position[i + 1], Math.fround(world.height(0, z * 4)));
    assert.equal(a.coarseHeight[z * 25 + 24], b.coarseHeight[z * 25]);
    assert.deepEqual([...a.coarseColor.slice(i, i + 3)], [...b.coarseColor.slice(j, j + 3)]);
  }
});

test('debris remains bounded, falls onto terrain, expires and clears on world reset', async () => {
  const { createDebris } = await import('../debris.mjs');
  const scene = new THREE.Scene(), debris = createDebris(scene, 24);
  const prop = { type: 'tree', x: 0, y: 0, z: 0, size: 1, h: 6, vx: 40, vz: 0 };
  for (let i = 0; i < 10; i++) debris.burst(prop);
  assert.equal(debris.count, 24); assert.equal(scene.children.length, 1);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 100; i++) {
    debris.update(1 / 60, { surface: () => 0 });
    scene.children[0].getMatrixAt(0, matrix);
    assert.ok(matrix.elements.every(Number.isFinite)); assert.ok(matrix.elements[13] >= 0);
  }
  for (let i = 0; i < 150; i++) debris.update(1 / 60, { surface: () => 0 });
  assert.equal(debris.count, 0); assert.equal(scene.children[0].count, 0);
  debris.burst(prop); debris.clear(); assert.equal(debris.count, 0); assert.equal(scene.children[0].count, 0);
});

test('horizon tiles cut out loaded far tiles, and far tiles meet them with identical heights', () => {
  // A horizon tile has 32 × 32 squares (48 m), 8 × 8 under each far tile.
  const split = new Uint8Array(32 * 32);
  assert.equal(ultraIndices(0, 0, () => false, split).length, 32 * 32 * 6);
  assert.equal(ultraIndices(-1, 2, (fx, fz) => fx === -4 && fz === 8, split).length, (1024 - 64) * 6);
  assert.equal(ultraCoverage(0, 0, (fx, fz) => fx === 3 && fz === 3), 1 << 15);
  // The blend to horizon heights completes before the far tiles end.
  assert.ok(ULTRA_BLEND_END < FAR_VIEW * FAR_SIZE);
  const world = createWorld(100003), terrain = createTerrain(world);
  const horizon = terrain.build(0, 0, ULTRA_SIZE, ULTRA_GRID), far = terrain.build(FAR_SIZE, 0, FAR_SIZE, 24);
  // Along the far tile's whole outline, its fully blended height is the
  // horizon tile's own triangle surface: no cracks between the tiers.
  const ultraAt = (x, z) => terrain.ultraSample(x, z).height;
  for (let k = 0; k <= 16; k++) for (const [ix, iz] of [[k, 0], [k, 16], [0, k], [16, k]]) {
    const i = iz * 17 + ix, x = FAR_SIZE + ix * 24, z = iz * 24;
    assert.ok(Math.abs(far.ultraHeight[i] - ultraAt(x, z)) < 1e-4);
  }
  for (let iz = 0; iz <= 32; iz++) for (let ix = 0; ix <= 32; ix++) {
    assert.equal(horizon.position[(iz * 33 + ix) * 3 + 1], Math.fround(world.height(ix * ULTRA_GRID, iz * ULTRA_GRID)));
    assert.ok(Math.abs(ultraAt(ix * ULTRA_GRID, iz * ULTRA_GRID) - world.height(ix * ULTRA_GRID, iz * ULTRA_GRID)) < 1e-4);
  }
  // Every square is cut along its diagonal nearer in height, in the mesh and its index lists alike.
  assert.deepEqual([...ultraIndices(0, 0, () => false, horizon.split)], [...horizon.index]);
});

test('coarseHeight and ultraHeight match coarseSample and ultraSample exactly', () => {
  const world = createWorld(100003), terrain = createTerrain(world);
  for (const [x, z] of [[0, 0], [17.3, -42.8], [-191.5, 312.4], [960, -1440], [1488.2, 2305.7]]) {
    assert.equal(terrain.coarseHeight(x, z), terrain.coarseSample(x, z).height, `coarse (${x}, ${z})`);
    assert.equal(terrain.ultraHeight(x, z), terrain.ultraSample(x, z).height, `ultra (${x}, ${z})`);
  }
});

test('dust retires expired puffs and skips idle uploads, petals clear resets slots, and shadow fade uses -1 drawRange', async () => {
  const { createDust } = await import('../dust.mjs');
  const { createPetals } = await import('../petals.mjs');
  const { separateVehicleShadow } = await import('../shadow-fade.mjs');
  const { createWeatherEffects } = await import('../weather-effects.mjs');

  const scene = new THREE.Scene(), dust = createDust(scene, 16);
  const points = scene.getObjectByName('Dust');
  dust.puff(0, 0, 0, 1, 0, 0, .5, 1, new THREE.Color(1, 1, 1));
  dust.update(.1, { x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, grounded: true }, false, new THREE.Color(1, 1, 1), 720, 60);
  assert.equal(dust.count, 1); assert.equal(points.visible, true);
  dust.update(.5, { x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, grounded: true }, false, new THREE.Color(1, 1, 1), 720, 60);
  assert.equal(dust.count, 0); assert.equal(points.visible, false);
  const versionAfterExpire = points.geometry.attributes.position.version;
  dust.update(.1, { x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, grounded: true }, false, new THREE.Color(1, 1, 1), 720, 60);
  assert.equal(points.geometry.attributes.position.version, versionAfterExpire, 'no buffer re-upload once idle');

  const petals = createPetals(scene);
  petals.setTrees([{ id: 'sakura:1', x: 0, y: 0, z: 0, height: 8, gx: 0, gz: 0, water: -10 }]);
  petals.update({ pixels: 720, fov: 60 }, .5);
  assert.ok(petals.count > 0 && petals.points.visible);
  petals.clear();
  assert.equal(petals.count, 0); assert.equal(petals.points.visible, false);

  const THREE_NS = await import('three');
  const vehicleCam = new THREE_NS.OrthographicCamera();
  const prevBefore = THREE_NS.Mesh.prototype.onBeforeShadow, prevAfter = THREE_NS.Mesh.prototype.onAfterShadow;
  try {
    const splitter = separateVehicleShadow(vehicleCam);
    splitter.active = true;
    const mesh = new THREE_NS.Mesh(new THREE_NS.BoxGeometry(), new THREE_NS.MeshBasicMaterial());
    mesh.geometry.drawRange.count = 36;
    mesh.onBeforeShadow(null, mesh, null, vehicleCam, mesh.geometry);
    assert.equal(mesh.geometry.drawRange.count, -1, 'non-vehicle mesh skipped via -1 in vehicle shadow map');
    mesh.onAfterShadow(null, mesh, null, vehicleCam, mesh.geometry);
    assert.equal(mesh.geometry.drawRange.count, 36, 'drawRange restored after shadow pass');
    mesh.geometry.dispose(); mesh.material.dispose();
  } finally {
    THREE_NS.Mesh.prototype.onBeforeShadow = prevBefore;
    THREE_NS.Mesh.prototype.onAfterShadow = prevAfter;
  }

  const weatherScene = new THREE_NS.Scene(), weather = createWeatherEffects(weatherScene);
  const rain = weatherScene.getObjectByName('Rain'), snow = weatherScene.getObjectByName('Snow');
  assert.match(rain.material.vertexShader, /max\(rush,\s*\.001\)/);
  assert.match(snow.material.vertexShader, /max\(-view\.z,\s*\.1\)/);
  // Zero relative rain velocity (camera diving at rain fall speed) and sand wrap stay finite and exact.
  weather.update({ rainAmount: 1, snowAmount: 0, sandAmount: 0, cameraVelocity: new THREE_NS.Vector3(0, -9, 0), gust: { x: 0, z: 0 }, pixels: 720, fov: 60 }, .5);
  weather.update({ rainAmount: 0, snowAmount: 0, sandAmount: 1, cameraVelocity: new THREE_NS.Vector3(0, 0, 0), gust: { x: 25, z: -15 }, pixels: 720, fov: 60 }, 10);
  const grit = weatherScene.getObjectByName('Sand'), billows = weatherScene.getObjectByName('SandBillows');
  assert.equal(grit.material.uniforms.uOffset.value.x, 250, 'grit wraps on 10× box period (400 m), not 40 m');
  weather.update({ rainAmount: 0, snowAmount: 0, sandAmount: 1, cameraVelocity: new THREE_NS.Vector3(0, 0, 0), gust: { x: 25, z: -15 }, pixels: 720, fov: 60 }, 10);
  assert.equal(grit.material.uniforms.uOffset.value.x, 100, '500 m wraps cleanly to 100 m modulo 400 m');
  for (const obj of [grit, billows]) {
    const o = obj.material.uniforms.uOffset.value;
    assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.z), `${obj.name} offset finite`);
  }
});
