import { createWorld, CHUNK, GRID } from './world.mjs?v=flight-2';
import { createTerrain, ULTRA_GRID } from './terrain.mjs?v=flight-2';
import { buildGrass } from './grass-data.mjs?v=flight-2';
import { buildWaterData, buildDistantWater, buildRiverWater } from './water-data.mjs?v=realism-1';
import { buildBridges } from './bridge-data.mjs?v=classes-2';
import { buildRoadside } from './roadside-data.mjs?v=field-1';
import { loadRoadsideModels } from './roadside-models.mjs?v=field-1';
import { FAR_SIZE, ULTRA_SIZE } from './streaming-layout.mjs?v=flight-2';
let world, terrain;
// The roadside's models (roadside-models.mjs), fetched as the worker starts.
// Jobs wait for them, in the order they came; if they can't be had, the near
// chunks, which need them, say so.
const roadsideModels = loadRoadsideModels((path, tag) => fetch(new URL(`./${path}?v=${tag}`, import.meta.url)).then(response => {
  if (!response.ok) throw new Error(`${path} could not be loaded (${response.status})`);
  return response.arrayBuffer();
}));
const settled = roadsideModels.then(() => {}, () => {});
self.onmessage = async ({ data: job }) => {
  await settled;
  try {
    const models = job.kind === 'near' ? await roadsideModels : null;
    if (!world || world.seed !== job.seed) { world = createWorld(job.seed); terrain = createTerrain(world); }
    world.setSynthwave(Boolean(job.synthwave)); // its palms and open lakes (world.mjs)
    const start = performance.now();
    if (job.kind === 'distant-water') {
      const water = buildDistantWater(world, terrain, job.x, job.z), { ranges, ...arrays } = water;
      self.postMessage({ ...job, ranges, water: arrays, workMs: performance.now() - start }, Object.values(arrays).map(array => array.buffer));
      return;
    }
    if (job.kind === 'water') {
      const water = buildWaterData(world, job.lake, terrain);
      self.postMessage({ ...job, water, workMs: performance.now() - start }, Object.values(water).map(array => array.buffer));
      return;
    }
    const size = job.kind === 'near' ? CHUNK : job.kind === 'ultra' ? ULTRA_SIZE : FAR_SIZE;
    const wx = job.cx * size, wz = job.cz * size;
    const ground = terrain.build(wx, wz, size, job.kind === 'near' ? GRID : job.kind === 'ultra' ? ULTRA_GRID : 24);
    // The tile's road maps, for the ground shader to paint its roads from
    // (classes, solid lines, dips, junctions), and its river water (near
    // chunks and far tiles).
    const maps = world.roadMap(wx, wz, size, undefined, job.kind === 'near');
    const result = { ...job, ground, roadMap: maps.map, roadInfo: maps.info };
    if (job.kind !== 'ultra') result.river = buildRiverWater(world, terrain, wx, wz, size, job.kind === 'near' ? 0 : 1, job.kind === 'near' ? 1 : 3);
    if (job.kind === 'near') result.bridges = buildBridges(world, wx, wz, size);
    if (job.kind === 'near') {
      if (!job.synthwave) result.grass = buildGrass(world, job.cx, job.cz, ground); // synthwave's grid lies bare
      result.props = world.props(job.cx, job.cz);
      result.features = world.featuresNear(wx + CHUNK / 2, wz + CHUNK / 2, 100).filter(f => Math.floor(f.x / CHUNK) === job.cx && Math.floor(f.z / CHUNK) === job.cz);
      // Marker posts, guardrails, chevrons and signs (roadside-data.mjs).
      result.roadside = buildRoadside(world, terrain, job.cx, job.cz, models);
    }
    if (job.kind === 'far') {
      // Distant scenery: the same seeded trees, cacti, rocks, boulders, bushes
      // and outcrops the near chunks will place (with the model each one
      // uses), so each stand-in swaps with its real model in place and the
      // landscape never changes shape.
      const trees = { id: [], type: [], variant: [], x: [], z: [], size: [], turn: [], fineY: [], coarseY: [], ultraY: [] };
      for (let dz = 0; dz < 4; dz++) for (let dx = 0; dx < 4; dx++) {
        for (const p of world.props(job.cx * 4 + dx, job.cz * 4 + dz)) {
          if (!['tree', 'cactus', 'rock', 'boulder', 'bush', 'outcrop'].includes(p.type)) continue;
          trees.id.push(p.id); trees.type.push(p.type); trees.variant.push(p.variant ?? -1); trees.x.push(p.x); trees.z.push(p.z); trees.size.push(p.size); trees.turn.push(p.turn);
          trees.fineY.push(p.y); trees.coarseY.push(terrain.coarseSample(p.x, p.z).height); trees.ultraY.push(terrain.ultraSample(p.x, p.z).height);
        }
      }
      result.trees = trees;
    }
    result.workMs = performance.now() - start;
    self.postMessage(result, [...Object.values(ground), ...Object.values(result.grass || {}), ...Object.values(result.river || {}), ...Object.values(result.bridges || {}), ...Object.values(result.roadside?.mesh || {}), ...Object.values(result.roadside?.signs || {}).filter(v => ArrayBuffer.isView(v)), result.roadMap, result.roadInfo].map(array => array.buffer));
  } catch (error) { self.postMessage({ id: job.id, generation: job.generation, error: error.message }); }
};
