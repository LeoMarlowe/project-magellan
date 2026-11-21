// The roadside's models (assets/nature/field-props/roadside), as the
// roadside builder (roadside-data.mjs) sets them down: each one's triangles
// as plain arrays, with which of its vertices shine back in the headlights,
// and the fingerpost taken apart into its post and its four fingers, so each
// finger can point up its own road.
//
// Every model stands on its origin with its front toward +z: a sign's face,
// a chevron board's first side (its other side shows the arrows the other
// way round, as the back of a board does), a marker post's first reflector
// (Marker_White's is white with amber behind, Marker_Amber's the reverse),
// and the face of the guardrail's beam, which runs 4 m either way along x
// with a post 2 m from each end and one reflector.
import { FIELD_TAG, fieldPropPath } from './field-props.mjs?v=field-1';
import { readGlbMeshes } from './glb-mesh.mjs?v=field-1';

export const ROADSIDE_NAMES = ['Sign_Stop', 'Sign_Give_Way', 'Chevron_Left', 'Chevron_Right', 'Junction_Fingerpost', 'Marker_White', 'Marker_Amber', 'Guardrail_8m'];
export const ROADSIDE_FILES = ROADSIDE_NAMES.map(name => ['roadside', name]);
export const GUARDRAIL_LENGTH = 8; // metres, along x

// Sign paint and reflectors shine back (retroreflective): the flat faces in
// cream white, the ambers and the red. Posts, steel, a board's dark faces
// and a marker post's own pale body don't.
export const isReflective = (r, g, b) => (r > .7 && r - b > .1) || (r > .4 && g < .15);

// The separate pieces of a mesh (triangles joined by a shared corner), each
// as its vertex numbers, with its bounds and whether it is one flat face.
function pieces({ position, normal }) {
  const count = position.length / 3, parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const at = new Map();
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(position[i * 3] * 8192)},${Math.round(position[i * 3 + 1] * 8192)},${Math.round(position[i * 3 + 2] * 8192)}`;
    if (at.has(key)) parent[find(i)] = find(at.get(key)); else at.set(key, i);
  }
  for (let i = 0; i < count; i += 3) { parent[find(i + 1)] = find(i); parent[find(i + 2)] = find(i); }
  const found = new Map();
  for (let i = 0; i < count; i++) {
    const id = find(i), piece = found.get(id) ?? found.set(id, { vertices: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], flat: true }).get(id);
    const first = piece.vertices[0] ?? i;
    piece.flat &&= normal[i * 3] * normal[first * 3] + normal[i * 3 + 1] * normal[first * 3 + 1] + normal[i * 3 + 2] * normal[first * 3 + 2] > .999;
    piece.vertices.push(i);
    for (let k = 0; k < 3; k++) { piece.min[k] = Math.min(piece.min[k], position[i * 3 + k]); piece.max[k] = Math.max(piece.max[k], position[i * 3 + k]); }
  }
  return [...found.values()];
}

// The fingerpost's post (the piece standing on the ground) and its fingers,
// top first: each a board with its end plates and stripes, all at one
// height, and the way it points (radians from +z toward +x, as headings).
function fingerpost(model) {
  const all = pieces(model), post = all.filter(piece => piece.min[1] < .5), rest = all.filter(piece => piece.min[1] >= .5);
  rest.sort((a, b) => a.min[1] + a.max[1] - b.min[1] - b.max[1]);
  const fingers = [];
  for (const piece of rest) {
    const y = (piece.min[1] + piece.max[1]) / 2, last = fingers.at(-1);
    if (last && y - last.y < .15) last.pieces.push(piece); else fingers.push({ y, pieces: [piece] });
  }
  return {
    post: post.flatMap(piece => piece.vertices),
    fingers: fingers.reverse().map(({ y, pieces: own }) => {
      const board = own.reduce((a, b) => b.vertices.length > a.vertices.length ? b : a);
      return { y, angle: Math.atan2((board.min[0] + board.max[0]) / 2, (board.min[2] + board.max[2]) / 2), vertices: own.flatMap(piece => piece.vertices) };
    }),
  };
}

// The stop sign's board is a single sheet, red on both sides as modelled:
// seen from behind it gets a plain back, the grey of the give-way sign's,
// just behind the sheet.
const SIGN_BACK = [.25, .3, .33];
function withBack(mesh) {
  const flat = pieces(mesh).filter(piece => piece.flat && mesh.normal[piece.vertices[0] * 3 + 2] > .99);
  if (!flat.length) return mesh;
  const board = flat.reduce((a, b) => (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) > (a.max[0] - a.min[0]) * (a.max[1] - a.min[1]) ? b : a);
  const position = [...mesh.position], normal = [...mesh.normal], color = [...mesh.color];
  for (let t = 0; t < board.vertices.length; t += 3) for (const i of [board.vertices[t], board.vertices[t + 2], board.vertices[t + 1]]) {
    position.push(mesh.position[i * 3], mesh.position[i * 3 + 1], mesh.position[i * 3 + 2] - .012); normal.push(0, 0, -1); color.push(...SIGN_BACK);
  }
  return { position: new Float32Array(position), normal: new Float32Array(normal), color: new Float32Array(color) };
}

// meshes: each model by name, { position, normal, color } (glb-mesh.mjs).
export function prepareRoadside(meshes) {
  const models = {};
  for (const name of ROADSIDE_NAMES) {
    if (!meshes[name]) throw new Error(`The roadside model ${name} is missing`);
    const mesh = name === 'Sign_Stop' ? withBack(meshes[name]) : meshes[name];
    const count = mesh.position.length / 3, retro = new Float32Array(count);
    for (const piece of pieces(mesh)) if (piece.flat) for (const i of piece.vertices) retro[i] = isReflective(mesh.color[i * 3], mesh.color[i * 3 + 1], mesh.color[i * 3 + 2]) ? 1 : 0;
    models[name] = { ...mesh, retro, count };
  }
  models.Junction_Fingerpost.parts = fingerpost(models.Junction_Fingerpost);
  if (models.Junction_Fingerpost.parts.fingers.length !== 4 || !models.Junction_Fingerpost.parts.post.length) throw new Error('The fingerpost model should be a post and four fingers');
  return models;
}

// read(path, tag): a model file's bytes, by its path from the game's folder.
export async function loadRoadsideModels(read) {
  const loaded = await Promise.all(ROADSIDE_FILES.map(async ([folder, name]) => readGlbMeshes(await read(fieldPropPath(folder, name), FIELD_TAG))));
  return prepareRoadside(Object.assign({}, ...loaded));
}
