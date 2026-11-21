// Loads the scenery's model files for the asset tests, as the game does
// (nature-models.mjs, loadNatureLibrary): each file parsed, and their scenes
// joined into one for the assembly functions.
import { readFile } from 'node:fs/promises';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/libs/meshopt_decoder.module.js';
import * as THREE from 'three';
import { fieldPropPath, joinScenes } from '../nature-models.mjs';
import { assembleSakura } from '../sakura-model.mjs';

// files: [folder, name] pairs (NATURE_FILES, PALM_FILES, SYNTH_PROP_FILES).
// Returns the joined scene, and each file's path, bytes and glTF JSON.
export async function loadFieldProps(files) {
  const loaded = await Promise.all(files.map(async ([folder, name]) => {
    const path = fieldPropPath(folder, name), bytes = await readFile(new URL(`../${path}`, import.meta.url));
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    return { path, bytes, json: JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()), scene };
  }));
  return { scene: joinScenes(loaded.map(file => file.scene)), files: loaded.map(({ path, bytes, json }) => ({ path, bytes, json })) };
}

// The cherry (sakura-model.mjs), which has textures: its mesh buffers decoded
// without a browser image decoder. Textures get real THREE.Texture placeholders;
// browser checks cover image loading. makeScene() is a fresh scene for assembleSakura.
const bytes = await readFile(new URL('../assets/nature/sakura-shoreline/shoreline-cherry.glb', import.meta.url));
const jsonLength = bytes.readUInt32LE(12);
export const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength));
const binary = bytes.subarray(28 + jsonLength);
// The buffers are packed for the download (scripts/compress-models.mjs).
await MeshoptDecoder.ready;
function unpacked(view) {
  const packed = view.extensions?.EXT_meshopt_compression;
  if (!packed) return binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  const data = new Uint8Array(packed.count * packed.byteStride);
  MeshoptDecoder.decodeGltfBuffer(data, packed.count, packed.byteStride, binary.subarray(packed.byteOffset, packed.byteOffset + packed.byteLength), packed.mode, packed.filter ?? 'NONE');
  return data;
}
export function attribute(index) {
  const a = gltf.accessors[index], view = gltf.bufferViews[a.bufferView];
  const sizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const types = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array };
  const Type = types[a.componentType], size = sizes[a.type];
  if (view.byteStride && view.byteStride !== size * Type.BYTES_PER_ELEMENT) throw new Error('Interleaved buffer views are not read here');
  const start = a.byteOffset || 0;
  const data = unpacked(view).subarray(start, start + a.count * size * Type.BYTES_PER_ELEMENT);
  return new THREE.BufferAttribute(new Type(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), size);
}
export function makeScene() {
  const scene = new THREE.Group();
  for (const node of gltf.nodes.filter(n => n.name === 'Sakura_Trunk_Branches' || n.name === 'Sakura_Blossom_Canopy')) {
    const primitive = gltf.meshes[node.mesh].primitives[0], geometry = new THREE.BufferGeometry();
    for (const [key, name] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['TEXCOORD_0', 'uv']]) geometry.setAttribute(name, attribute(primitive.attributes[key]));
    geometry.setIndex(attribute(primitive.indices));
    const m = gltf.materials[primitive.material];
    const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide, alphaTest: m.alphaMode === 'MASK' ? m.alphaCutoff : 0 });
    const mesh = new THREE.Mesh(geometry, material); mesh.name = node.name;
    if (node.translation) mesh.position.fromArray(node.translation);
    if (node.rotation) mesh.quaternion.fromArray(node.rotation);
    if (node.scale) mesh.scale.fromArray(node.scale);
    scene.add(mesh);
  }
  return scene;
}

// The cherry in the library's place for it, as loadNatureLibrary gives assembleNatureLibrary.
export const cherry = () => new Map([['Sakura_Blossom', assembleSakura(makeScene())]]);
