import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { assembleNatureLibrary, addPalms, addSynthProps, glowLook, NATURE_FILES, PALM_FILES, SYNTH_PROP_FILES } from '../nature-models.mjs';
import { createDebris } from '../debris.mjs';
import { loadFieldProps, cherry } from './field-props.mjs';

const everyday = async () => assembleNatureLibrary((await loadFieldProps(NATURE_FILES)).scene, cherry());
const plain = await everyday();
const props = await loadFieldProps(SYNTH_PROP_FILES);
const library = addSynthProps(addPalms(await everyday(), (await loadFieldProps(PALM_FILES)).scene), props.scene);
const KINDS = ['cactus', 'rock', 'boulder'];

test('synthwave has a cactus, rock and boulder for each everyday one, the same size, dark with glowing neon', () => {
  for (const { path, json } of props.files) { assert.ok(json.asset.generator.includes('Blender'), path); assert.equal(json.images?.length ?? 0, 0, path); }
  assert.ok(props.files.reduce((sum, file) => sum + file.bytes.length, 0) < 100 * 1024);
  for (const kind of KINDS) {
    const first = library.synthProps[kind];
    assert.equal(first, plain.variants[kind].length);
    assert.equal(library.variants[kind].length, first * 2);
    library.variants[kind].slice(first).forEach(({ name, geometry, material, bounds, standinColor, standinGlow }, i) => {
      assert.equal(material.name, 'Synth_Glow'); assert.equal(material.vertexColors, true); assert.equal(material.side, THREE.DoubleSide);
      assert.ok(bounds && standinColor && standinGlow, 'far off, a stand-in sized, coloured and glowing for it');
      // It glows from afar as the model does up close: its neon's colour, not a dark violet.
      const peak = c => Math.max(c.r, c.g, c.b);
      assert.ok(peak(standinGlow) > .05 && peak(standinGlow) < .8, `${name} glows ${standinGlow.getHexString()} far off`);
      const { position, normal, color } = geometry.attributes;
      assert.equal(position.count, color.count); assert.equal(normal.count, position.count);
      assert.ok(position.count / 3 < 600, `${name}: ${position.count / 3} triangles`);
      assert.ok([...color.array].every(c => c >= 0 && c <= 1));
      // As tall as the everyday model it stands in for, and rooted like it.
      const own = geometry.boundingBox, everyday = plain.variants[kind][i].geometry.boundingBox;
      assert.ok(Math.abs(own.max.y - everyday.max.y) < .2, `${name} stands ${own.max.y} m, the everyday one ${everyday.max.y} m`);
      assert.ok(own.min.y > -.2 && own.min.y <= .05, `${name} sits at ground level`);
      let bright = 0, dark = 0;
      for (let k = 0; k < color.count; k++) {
        const peak = Math.max(color.getX(k), color.getY(k), color.getZ(k));
        if (peak > .6) bright++; else if (peak < .1) dark++;
      }
      assert.ok(bright > 60 && dark > 60, `${name}: ${bright} bright, ${dark} dark`);
    });
  }
});

test('only synthwave grows them: everyday choices are unchanged, and each takes its own variant’s place', () => {
  for (let i = -60; i <= 60; i++) for (const type of [...KINDS, 'tree', 'bush']) {
    const prop = { type, x: i * 7.3, z: i * 3.1 }, everyday = plain.variantFor(prop);
    assert.equal(library.variantFor(prop), everyday);
    if (KINDS.includes(type)) assert.equal(library.variantFor(prop, true), library.synthProps[type] + everyday);
  }
});

test('synthwave debris is dark violet with one piece in three neon, which glows', () => {
  const scene = new THREE.Scene(), debris = createDebris(scene), flat = { surface: () => 0 };
  debris.burst({ type: 'rock', x: 0, y: 0, z: 0, size: 1, h: .6, vx: 0, vz: 20 }, true);
  debris.update(0, flat);
  const mesh = scene.children.find(o => o.isInstancedMesh), colorAt = i => { const c = new THREE.Color(); mesh.getColorAt(i, c); return c; };
  const colors = Array.from({ length: mesh.count }, (_, i) => colorAt(i));
  const bright = colors.filter(c => Math.max(c.r, c.g, c.b) > .6).length;
  assert.equal(colors.length, 12); assert.equal(bright, 4);
  assert.ok(colors.every(c => Math.max(c.r, c.g, c.b) > .6 || Math.max(c.r, c.g, c.b) < .05));
  // Everyday debris stays too dark to glow.
  debris.clear(); debris.burst({ type: 'cactus', x: 0, y: 0, z: 0, size: 1, h: 4, vx: 0, vz: 20 }); debris.update(0, flat);
  for (let i = 0; i < mesh.count; i++) { const c = colorAt(i); assert.ok(Math.max(c.r, c.g, c.b) < .3); }
});

test('a far look averages colour and glow over the surface the eye sees, not the underside', () => {
  // A unit square of dark violet on top, a quarter of it neon cyan, over a hidden neon base.
  const quad = (x0, x1, y, up) => up ? [x0, y, 0, x0, y, 1, x1, y, 1, x0, y, 0, x1, y, 1, x1, y, 0] : [x0, y, 0, x1, y, 1, x0, y, 1, x0, y, 0, x1, y, 0, x1, y, 1];
  const position = [...quad(0, .75, 1, true), ...quad(.75, 1, 1, true), ...quad(0, 1, 0, false)];
  const dark = [.05, .02, .1], neon = [0, .9, 1], color = [...Array(6).fill(dark), ...Array(6).fill(neon), ...Array(6).fill(neon)].flat();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  const { color: average, glow } = glowLook(geometry);
  assert.ok(Math.abs(average.b - (.75 * .1 + .25 * 1)) < 1e-6 && Math.abs(average.g - (.75 * .02 + .25 * .9)) < 1e-6);
  assert.ok(Math.abs(glow.b - .25 * 1.6) < 1e-6 && glow.r === 0, 'only the neon glows, as in the material');
});
