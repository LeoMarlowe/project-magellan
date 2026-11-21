// A GLB file's meshes as plain arrays, without three.js: for the world
// worker (and Node), which need only the triangles of a few small models
// (roadside-models.mjs). Reads what the game's own models are made of:
// one binary buffer, packed with EXT_meshopt_compression or not
// (scripts/compress-models.mjs), float positions, normals and colours, and
// triangle lists. Nodes are taken as they are modelled (not moved or turned).
import { MeshoptDecoder } from './vendor/libs/meshopt_decoder.module.js';

const EXTENSION = 'EXT_meshopt_compression';
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

// buffer: the file's bytes (an ArrayBuffer or a view of one). Returns each
// mesh by its node's name: { position, normal, color }, three numbers a
// vertex and three vertices a triangle (unindexed), as Float32Arrays.
export async function readGlbMeshes(buffer) {
  const bytes = ArrayBuffer.isView(buffer) ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) : new Uint8Array(buffer);
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 28 || header.getUint32(0, true) !== 0x46546c67) throw new Error('Not a GLB file');
  const jsonLength = header.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  const binary = bytes.subarray(28 + jsonLength);
  await MeshoptDecoder.ready;
  const views = new Map();
  const viewBytes = index => {
    if (views.has(index)) return views.get(index);
    const view = json.bufferViews[index], packed = view.extensions?.[EXTENSION];
    let data;
    if (packed) {
      data = new Uint8Array(packed.count * packed.byteStride);
      MeshoptDecoder.decodeGltfBuffer(data, packed.count, packed.byteStride, binary.subarray(packed.byteOffset ?? 0, (packed.byteOffset ?? 0) + packed.byteLength), packed.mode, packed.filter ?? 'NONE');
    } else data = binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    views.set(index, data);
    return data;
  };
  const read = index => {
    const accessor = json.accessors[index], Type = TYPES[accessor.componentType], size = SIZES[accessor.type];
    if (!Type || !size) throw new Error(`Unsupported accessor ${accessor.componentType} ${accessor.type}`);
    const view = json.bufferViews[accessor.bufferView], stride = view.extensions?.[EXTENSION]?.byteStride ?? view.byteStride;
    if (stride && stride !== size * Type.BYTES_PER_ELEMENT) throw new Error('Interleaved vertex data is not read here');
    const data = viewBytes(accessor.bufferView), start = data.byteOffset + (accessor.byteOffset ?? 0);
    return { values: new Type(data.buffer.slice(start, start + accessor.count * size * Type.BYTES_PER_ELEMENT)), size, count: accessor.count };
  };
  const meshes = {};
  for (const node of json.nodes ?? []) {
    if (node.mesh === undefined) continue;
    const position = [], normal = [], color = [];
    for (const primitive of json.meshes[node.mesh].primitives) {
      if ((primitive.mode ?? 4) !== 4) throw new Error(`${node.name} is not made of triangles`);
      const { POSITION, NORMAL, COLOR_0 } = primitive.attributes;
      if (POSITION === undefined || NORMAL === undefined || COLOR_0 === undefined) throw new Error(`${node.name} needs positions, normals and vertex colours`);
      const p = read(POSITION), n = read(NORMAL), c = read(COLOR_0);
      if (!(c.values instanceof Float32Array)) throw new Error(`${node.name}: vertex colours must be floats`);
      const order = primitive.indices === undefined ? Array.from({ length: p.count }, (_, i) => i) : read(primitive.indices).values;
      for (const i of order) {
        position.push(p.values[i * 3], p.values[i * 3 + 1], p.values[i * 3 + 2]);
        normal.push(n.values[i * 3], n.values[i * 3 + 1], n.values[i * 3 + 2]);
        color.push(c.values[i * c.size], c.values[i * c.size + 1], c.values[i * c.size + 2]);
      }
    }
    meshes[node.name] = { position: new Float32Array(position), normal: new Float32Array(normal), color: new Float32Array(color) };
  }
  return meshes;
}
