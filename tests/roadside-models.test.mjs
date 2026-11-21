import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWorld, CHUNK } from '../world.mjs';
import { createTerrain } from '../terrain.mjs';
import { buildRoadside } from '../roadside-data.mjs';
import { loadRoadsideModels, ROADSIDE_NAMES, ROADSIDE_FILES, GUARDRAIL_LENGTH, isReflective } from '../roadside-models.mjs';
import { readGlbMeshes } from '../glb-mesh.mjs';
import { fieldPropPath } from '../field-props.mjs';

// The roadside's models (assets/nature/field-props/roadside), read as the
// world worker reads them: without three.js, into plain arrays.
const bytesOf = path => readFile(new URL(`../${path}`, import.meta.url));
const models = await loadRoadsideModels(bytesOf);
const vertex = (model, i) => ({ x: model.position[i * 3], y: model.position[i * 3 + 1], z: model.position[i * 3 + 2], rgb: [...model.color.subarray(i * 3, i * 3 + 3)], normal: [...model.normal.subarray(i * 3, i * 3 + 3)], retro: model.retro[i] });
const vertices = model => Array.from({ length: model.count }, (_, i) => vertex(model, i));
const amber = ({ rgb }) => rgb[0] > .7 && rgb[2] < .3, cream = ({ rgb }) => rgb[0] > .7 && rgb[2] > .5;

test('the eight roadside models load as whole triangles standing on the ground, each file holding the mesh it is named for', async () => {
  assert.equal(ROADSIDE_NAMES.length, 8);
  for (const [folder, name] of ROADSIDE_FILES) {
    const meshes = await readGlbMeshes(await bytesOf(fieldPropPath(folder, name)));
    assert.deepEqual(Object.keys(meshes), [name]);
    const model = models[name], all = vertices(model);
    assert.equal(model.count % 3, 0); assert.ok(model.count >= 27 && model.count < 400, `${name}: ${model.count / 3} triangles`);
    for (const key of ['position', 'normal', 'color']) { assert.equal(model[key].length, model.count * 3); assert.ok(model[key].every(Number.isFinite)); }
    assert.ok(Math.abs(Math.min(...all.map(v => v.y))) < 1e-3, `${name} stands on its origin`);
    assert.ok(all.every(v => Math.abs(Math.hypot(...v.normal) - 1) < .01));
  }
});

test('only flat faces in sign paint are reflective: letters, arrows and reflectors, not posts, boards or steel', () => {
  for (const name of ROADSIDE_NAMES) {
    const all = vertices(models[name]), shining = all.filter(v => v.retro);
    assert.ok(shining.length > 0, `${name} has something to catch the headlights`);
    assert.ok(shining.every(v => isReflective(...v.rgb)), name);
  }
  // A marker post: its two reflectors (four triangles), not its pale body.
  for (const name of ['Marker_White', 'Marker_Amber']) assert.equal(models[name].retro.reduce((a, b) => a + b), 12, name);
  // The guardrail: one reflector, 2 m from an end, on the beam's face.
  const rail = vertices(models.Guardrail_8m), reflector = rail.filter(v => v.retro);
  assert.equal(reflector.length, 12); assert.ok(reflector.every(v => v.z > .08 && Math.abs(v.x + 2.05) < .1));
  assert.ok(isReflective(.85, .81, .66) && isReflective(.85, .43, .05) && isReflective(.54, .06, .05));
  assert.ok(!isReflective(.5, .56, .56) && !isReflective(.02, .03, .04) && !isReflective(.53, .51, .41));
});

test('each model faces +z as the builder expects', () => {
  // The signs' faces look along +z; the stop sign has a plain grey back behind its red sheet.
  for (const name of ['Sign_Stop', 'Sign_Give_Way']) {
    const all = vertices(models[name]), painted = all.filter(v => v.retro);
    assert.ok(painted.every(v => v.normal[2] > .99 && v.z > 0), name);
    const back = all.filter(v => v.normal[2] < -.99 && v.y > 1.5);
    assert.ok(back.length >= 3 && back.every(v => !v.retro && v.rgb[0] < .3 && v.z < Math.min(...painted.map(p => p.z))), `${name} has a dull back`);
  }
  // Chevrons: seen from the front (+x on the right), the left board's arrows
  // point to -x and the right board's to +x; each tip is the arrow's middle.
  for (const [name, toward] of [['Chevron_Left', -1], ['Chevron_Right', 1]]) {
    const arrows = vertices(models[name]).filter(v => amber(v) && v.z > 0);
    const middle = (Math.min(...arrows.map(v => v.y)) + Math.max(...arrows.map(v => v.y))) / 2;
    const tips = arrows.filter(v => Math.abs(v.y - middle) < .02), ends = arrows.filter(v => Math.abs(v.y - middle) > .2);
    const mean = list => list.reduce((sum, v) => sum + v.x, 0) / list.length;
    assert.ok(Math.sign(mean(tips) - mean(ends)) === toward, `${name} points ${toward}`);
    // The back shows the same shapes, so from behind they point the other way.
    assert.equal(vertices(models[name]).filter(v => amber(v) && v.z < 0).length, arrows.length);
  }
  // Marker posts: one reflector each way, the named colour in front.
  for (const [name, front, behind] of [['Marker_White', cream, amber], ['Marker_Amber', amber, cream]]) {
    const shining = vertices(models[name]).filter(v => v.retro);
    assert.ok(shining.filter(v => v.z > 0).every(front) && shining.filter(v => v.z < 0).every(behind), name);
    assert.equal(shining.filter(v => v.z > 0).length, 6); assert.equal(shining.filter(v => v.z < 0).length, 6);
  }
  // The guardrail: 8 m along x, its posts behind the beam (away from the road).
  const rail = vertices(models.Guardrail_8m), xs = rail.map(v => v.x);
  assert.ok(Math.abs(Math.min(...xs) + GUARDRAIL_LENGTH / 2) < .01 && Math.abs(Math.max(...xs) - GUARDRAIL_LENGTH / 2) < .01);
  assert.ok(rail.filter(v => v.y < .02).every(v => v.z < 0 && Math.abs(Math.abs(v.x) - 2) < .1), 'two posts, 2 m from each end, behind the beam');
});

test('the fingerpost comes apart into its post and four fingers, each pointing its own way at its own height', () => {
  const post = models.Junction_Fingerpost, { fingers } = post.parts;
  assert.equal(fingers.length, 4);
  const used = new Set([...post.parts.post, ...fingers.flatMap(f => f.vertices)]);
  assert.equal(used.size, post.count, 'every vertex is the post’s or one finger’s');
  assert.equal(post.parts.post.length + fingers.reduce((n, f) => n + f.vertices.length, 0), post.count);
  for (let k = 1; k < 4; k++) assert.ok(fingers[k - 1].y - fingers[k].y > .2, 'top first');
  for (const finger of fingers) {
    // Its vertices reach out from the post the way it says it points.
    const reach = finger.vertices.map(i => vertex(post, i)), far = reach.reduce((a, b) => Math.hypot(b.x, b.z) > Math.hypot(a.x, a.z) ? b : a);
    assert.ok(Math.hypot(far.x, far.z) > 1.4 && Math.hypot(far.x, far.z) < 1.9);
    assert.ok(Math.abs(Math.atan2(Math.sin(Math.atan2(far.x, far.z) - finger.angle), Math.cos(Math.atan2(far.x, far.z) - finger.angle))) < .35, `a finger at ${finger.angle}`);
    assert.ok(reach.every(v => Math.abs(v.y - finger.y) < .15));
  }
  const angles = fingers.map(f => f.angle);
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) assert.ok(Math.abs(Math.atan2(Math.sin(angles[a] - angles[b]), Math.cos(angles[a] - angles[b]))) > .5);
});

test('the builder sets the models down: whole guardrail lengths along the road, and a junction’s fingers up its roads', () => {
  assert.throws(() => buildRoadside(createWorld(3), null, 0, 0), /models/);
  const world = createWorld(9), terrain = createTerrain(world); world.prepareRoads(0, 0, 1200, Infinity);
  let rails = 0, railed = 0, fingerposts = 0;
  for (let cx = -8; cx <= 8; cx++) for (let cz = -8; cz <= 8; cz++) {
    const { mesh, signs, obstacles } = buildRoadside(world, terrain, cx, cz, models);
    rails += obstacles.filter(o => o.type === 'rail').length;
    if (mesh) {
      // Steel grey with the rail's reflector amber: count the reflectors' vertices (six amber a length).
      for (let i = 0; i < mesh.retro.length; i++) if (mesh.retro[i] && mesh.color[i * 3 + 2] < .1 && mesh.position[i * 3 + 1] - world.surface(mesh.position[i * 3], mesh.position[i * 3 + 2]) < .72 && world.roadAt(mesh.position[i * 3], mesh.position[i * 3 + 2]).d < 6.05) railed++;
      assert.ok(mesh.position.every(Number.isFinite) && mesh.normal.every(Number.isFinite));
    }
    for (const sign of signs?.list ?? []) {
      if (sign.id.split(':').length !== 2) continue; // a junction's fingerpost: sign:<junction>
      fingerposts++;
      const junction = world.junctionAt(sign.id.slice(5)), post = models.Junction_Fingerpost, shown = Math.min(4, junction.arms.length);
      assert.equal(sign.count, post.parts.post.length + post.parts.fingers.slice(0, shown).reduce((n, f) => n + f.vertices.length, 0));
      // Each finger's far end lies up its road from the post.
      junction.arms.slice(0, shown).forEach((arm, k) => {
        const from = sign.start + post.parts.post.length + post.parts.fingers.slice(0, k).reduce((n, f) => n + f.vertices.length, 0);
        let far = [0, 0];
        for (let v = from; v < from + post.parts.fingers[k].vertices.length; v++) { const x = signs.position[v * 3], z = signs.position[v * 3 + 2]; if (Math.hypot(x, z) > Math.hypot(...far)) far = [x, z]; }
        const off = Math.atan2(far[0], far[1]) - Math.atan2(arm.dx, arm.dz);
        assert.ok(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < .35, `${sign.id} finger ${k}`);
      });
    }
  }
  assert.ok(fingerposts >= 1, `${fingerposts} fingerposts`);
  // Each 8 m length is four 2 m obstacles and one reflector (six vertices).
  assert.ok(rails >= 16 && rails % (GUARDRAIL_LENGTH / 2) === 0, `${rails} guardrail stretches`);
  assert.equal(railed / 6, rails / (GUARDRAIL_LENGTH / 2));
});
