import { cycleState, stepCycle, cycleCarve, skimWorld, CYCLE_BOOST_SPEED, CYCLE_WATER_GAP } from './cycle-motion.mjs?v=review-1';
// Shared, deterministic world and vehicle simulation. No browser or renderer required.
import { createLakes, lakeRadius } from './lakes.mjs?v=review-1';
import { createRoads, ROAD_HALF, ROAD_REACH, ROAD_CELL } from './roads.mjs?v=review-1';
import { createRivers } from './rivers.mjs?v=review-1';
import { stepAmphibious } from './amphibious-motion.mjs?v=review-1';
import { controlAxis } from './controls.mjs?v=slider-1';
import { stepFlight, wingStrikes } from './flight-motion.mjs?v=review-1';
import { stepCycleFlight, CYCLE_FRAME } from './cycle-flight.mjs?v=review-1';
import { ROADSTER, SUCTION, hoverWorld, overWater, roadsterAcceleration, roadsterDrag, fireThrusters, roadsterState } from './roadster-motion.mjs?v=review-1';
import { clamp, mix, smoothstep, hash, random, noise } from './noise.mjs?v=terrain-1';
import { createLandforms, TREELINE, SNOW_LINE } from './landforms.mjs?v=climate-1';
export { clamp, mix, smoothstep, hash, random, noise };
export const CHUNK = 96;
export const GRID = 4;
export { ROAD_HALF };
export const FIXED_DT = 1 / 120;
export const FEATURE_SPACING = CHUNK * 3;
export const SPEED_LIMIT = 92; // Downhill cap; level-road cruising reaches ~300 km/h.
// Frozen lakes: side grip per second (tarmac 12, a drift 1.9), the share of
// drive and braking the tyres put down, steering authority, and rolling drag
// (tarmac .11, the handbrake 1.6). Packed snow takes these shares off the
// usual grip and drive.
export const ICE = { grip: .9, traction: .2, steer: .75, drag: .04, brakeDrag: .35 };
export const SNOW = { grip: .35, traction: .2 };
// Scenery models the world picks by place, in the nature library's order.
// Cherries stand twice a pine's height of trunk and crown, along the shores.
export const SAKURA_HEIGHT = 10.2;
export const VARIANT = { tree: { snow: 2, stunted: 3, dead: 4, sakura: 5 }, bush: { meadow: 0, desert: 1, juniper: 2 }, outcrop: { granite: 0, sandstone: 1, slab: 2 }, rock: { granite: 0, shale: 1 }, boulder: { granite: 0, sandstone: 1 } };
// Each terrain grid square is split along the diagonal whose two corners are
// nearer in height (a–d or b–c, for corners a (0,0), b (1,0), c (0,1),
// d (1,1)), so ridges, gullies and cliff rims follow triangle edges instead
// of stair-stepping across them. The weights of a, b, c, d at (u, v) in the
// square: the rendered mesh, the physics and the grass all use this.
export function cellWeights(u, v, a, b, c, d) {
  if (Math.abs(a - d) < Math.abs(b - c)) return u >= v ? [1 - u, u - v, 0, v] : [1 - v, 0, v - u, u];
  return u + v <= 1 ? [1 - u - v, u, v, 0] : [0, 1 - v, 1 - u, u + v - 1];
}
export const splitsAlongAD = (a, b, c, d) => Math.abs(a - d) < Math.abs(b - c);
export function createWorld(seed) {
  const land = createLandforms(seed);
  // Synthwave (setSynthwave): palms for pines (props) and no frozen lakes.
  let synthwave = false;
  // The natural land, before roads and ramps shape it: lakes sit in it and
  // roads are routed over it (roads.mjs), so neither depends on the other.
  const natural = (x, z) => land.sample(x, z, 1).height;
  const lakes = createLakes(seed, natural, (x, z) => roadAt(x, z));
  const wet = (x, z) => { const lake = lakes.lakeAt(x, z); return Boolean(lake && lakeRadius(lake, x, z) < 1.1); };
  // Rivers feed the seas (rivers.mjs); roads cross them where they are narrow.
  const rivers = createRivers({ seed, ground: natural, wet, seasNear: lakes.seasNear, mountainAt: land.mountainAt });
  const riverCost = (x, z) => { const r = rivers.riverAt(x, z); return r && r.d < r.width / 2 + 12 ? 6 : 0; };
  const roads = createRoads({ seed, ground: natural, mountainAt: land.mountainAt, woodlandAt, wet, riverCost, riverAt: rivers.riverAt });
  const roadAt = roads.roadAt;
  // The first road runs north from the start; the first ramps stand beside it.
  const starterRoad = roads.edgesFrom(0, 0).find(e => e.id === '0,0>0,1');
  const besideStart = (s, side) => starterRoad ? roads.along(starterRoad, s, side) : { x: side, z: s, heading: 0 };
  // 0 away from the mountains, 1 in a range (see landforms.mjs).
  const mountainAt = land.mountainAt;
  const featureCache = new Map(), spurSpecs = new Map();
  const brokenProps = new Set(), breakEvents = [];
  function breakProp(prop, vx, vz) {
    if (brokenProps.has(prop.id)) return;
    brokenProps.add(prop.id); breakEvents.push({ ...prop, vx, vz });
  }
  // How far a point is from the nearest road of any kind other than a site's
  // own lane (the network, the mountain tracks and the slipways into lakes),
  // and -1 in the water: camps, lookouts and ramps keep clear of them all.
  function clearance(x, z) {
    if (wet(x, z)) return -1;
    let d = Math.min(roads.networkAt(x, z).d, roads.trackDistance(x, z));
    for (const lake of lakes.near(x, z, 700)) {
      // A slipway leaves its road square and bends toward the water, never
      // far from the straight line between its ends.
      const spur = !lake.sea && lakeSpur(lake);
      if (!spur) continue;
      const ax = spur.from.x, az = spur.from.z, dx = spur.to.x - ax, dz = spur.to.z - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z) - 6);
    }
    return d;
  }
  // The start is open ground: the first jump stands about 150 m up the first
  // road and the first roll about 450 m, and no other camp, lookout or ramp
  // stands within OPEN_START of it. Each first ramp and its run-up keep 12 m
  // clear of every road (a highway's embankment across a run-up would throw
  // the car before the lip) and out of the water: the first clear spot near
  // its distance, either side of the road, or failing that the clearest.
  const OPEN_START = 320;
  function starterSpot(at, offset, run) {
    let best = null, bestClear = -Infinity;
    for (let k = 0; k <= 16; k++) for (const side of [-1, 1]) {
      const spot = besideStart(at + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 12, side * (offset + (starterRoad?.extra || 0)));
      let clear = Infinity;
      for (let along = -40; along <= run && clear >= 12; along += 3) { const p = featurePoint(spot, 0, along); clear = Math.min(clear, clearance(p.x, p.z)); }
      if (clear >= 12) return spot;
      if (clear > bestClear) { best = spot; bestClear = clear; }
    }
    return best;
  }
  const startJump = starterSpot(150, 19, 34), startRoll = starterSpot(450, 24, 44);
  const starterRamp = { id: 'first-jump', type: 'ramp', x: startJump.x, z: startJump.z, heading: startJump.heading, width: 10, length: 24, rise: 5.2, back: 10 };
  const twistRamp = { id: 'first-roll', type: 'ramp', x: startRoll.x, z: startRoll.z, heading: startRoll.heading, width: 12, length: 30, rise: 8, back: 14, twist: -1 };
  function featureAtCell(cx, cz) {
    const key = `${cx},${cz}`;
    if (featureCache.has(key)) return featureCache.get(key);
    const rng = random((hash(cx, cz, seed + 303) * 4294967296) >>> 0);
    let x = (cx + .5) * FEATURE_SPACING + (rng() - .5) * 60, z = (cz + .5) * FEATURE_SPACING + (rng() - .5) * 60;
    // Sites stand beside a road when one passes within 150 m, on either side:
    // ramps 36 m off it, camps and lookouts 70–150 m back up a lane of their
    // own (a spur). Away from the roads only a few camps and lookouts remain.
    const road = roads.nearestRoad(x, z, 150), side = hash(cx, cz, seed + 306) < .5 ? -1 : 1, wild = !road && hash(cx, cz, seed + 307) > .25;
    const kind = rng(), back = kind < .58 ? 36 : 70 + 80 * hash(cx, cz, seed + 308);
    if (road) { x = road.x + Math.cos(road.heading) * back * side; z = road.z - Math.sin(road.heading) * back * side; }
    // Never on another road, nor crowding the cell's neighbours.
    if (roads.networkAt(x, z).d < 30) { x = road ? road.x + Math.cos(road.heading) * 60 * side : x; z = road ? road.z - Math.sin(road.heading) * 60 * side : z; }
    x = clamp(x, cx * FEATURE_SPACING + 40, (cx + 1) * FEATURE_SPACING - 40);
    z = clamp(z, cz * FEATURE_SPACING + 40, (cz + 1) * FEATURE_SPACING - 40);
    // Ramps, camps and lookouts need fairly level ground (none on a mountain
    // side, a mesa edge or a dune field's steep faces), clear of every road
    // and the water, and none at the open start.
    let lo = Infinity, hi = -Infinity;
    for (const [dx, dz] of [[0, 0], [28, 0], [-28, 0], [0, 28], [0, -28]]) { const h = land.sample(x + dx, z + dz).height; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    // (Nor within 180 m of a first ramp, where its lane could cross the run-up.)
    const firstRamps = Math.min(Math.hypot(x - starterRamp.x, z - starterRamp.z), Math.hypot(x - twistRamp.x, z - twistRamp.z));
    const type = hi - lo > 9 || wild || Math.hypot(x, z) < OPEN_START || firstRamps < 180 || clearance(x, z) < 25 ? 'none' : !road ? (kind < .6 ? 'camp' : 'lookout') : kind < .58 ? 'ramp' : kind < .82 ? 'camp' : 'lookout';
    const heading = (road ? road.heading : rng() * Math.PI * 2) + (rng() - .5) * .6;
    const feature = { id: `site:${cx},${cz}`, type, x, z, heading, width: 9 + rng() * 3, length: 22 + rng() * 8, rise: 4.5 + rng() * 3, back: 12 };
    if (type === 'ramp' && hash(cx, cz, seed + 804) < .4) {
      feature.twist = hash(cx, cz, seed + 805) < .5 ? -1 : 1;
      feature.rise += 2; feature.width = 12;
    }
    // A bounded cache speeds up terrain sampling without changing revisits.
    if (featureCache.size >= 256) featureCache.delete(featureCache.keys().next().value);
    featureCache.set(key, feature);
    return feature;
  }
  // Spur roads (roads.mjs): a short drive from the road to each camp and
  // lookout beside one, and in places a slipway down into a lake.
  function siteSpur(f) {
    if (spurSpecs.has(f.id)) return spurSpecs.get(f.id);
    let spec = null;
    if (f.type === 'camp' || f.type === 'lookout') {
      const road = roads.nearestRoad(f.x, f.z, 180), d = road?.d;
      // It ends 10 m short of the building, facing it.
      if (d > 20 && d < 170) spec = { id: `spur:${f.id}`, from: { x: road.x, z: road.z }, to: { x: f.x + (road.x - f.x) / d * 10, z: f.z + (road.z - f.z) / d * 10 }, water: null, kind: f.type === 'camp' ? 'dirt' : 'lane' };
    }
    if (spurSpecs.size >= 2048) spurSpecs.delete(spurSpecs.keys().next().value);
    spurSpecs.set(f.id, spec);
    return spec;
  }
  function lakeSpur(lake) {
    if (spurSpecs.has(lake.id)) return spurSpecs.get(lake.id);
    let spec = null;
    const reach = Math.max(lake.rx, lake.rz) + 420, road = hash([...lake.id].reduce((h, c) => h * 31 + c.charCodeAt(0) | 0, 7), 1, seed + 4300) < .75 && roads.nearestRoad(lake.x, lake.z, reach);
    if (road) {
      // From the nearest road straight toward the middle, to the shore and 24 m on into the water.
      const d = Math.hypot(lake.x - road.x, lake.z - road.z), ux = (lake.x - road.x) / d, uz = (lake.z - road.z) / d;
      let t = 0;
      while (t < d && lakeRadius(lake, road.x + ux * t, road.z + uz * t) > 1) t += 2;
      if (t > 12 && t < 400) spec = { id: `spur:${lake.id}`, from: { x: road.x, z: road.z }, to: { x: road.x + ux * (t + 24), z: road.z + uz * (t + 24) }, water: lake.level, kind: 'lane' };
    }
    if (spurSpecs.size >= 2048) spurSpecs.delete(spurSpecs.keys().next().value);
    spurSpecs.set(lake.id, spec);
    return spec;
  }
  roads.setSpurs((x0, z0, x1, z1) => {
    const list = [];
    for (let cx = Math.floor((x0 - 100) / FEATURE_SPACING); cx <= Math.floor((x1 + 100) / FEATURE_SPACING); cx++) {
      for (let cz = Math.floor((z0 - 100) / FEATURE_SPACING); cz <= Math.floor((z1 + 100) / FEATURE_SPACING); cz++) list.push(siteSpur(featureAtCell(cx, cz)));
    }
    for (const lake of lakes.near((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 450)) if (!lake.sea) list.push(lakeSpur(lake));
    return list.filter(Boolean);
  });
  function featuresNear(x, z, radius = 190) {
    const result = [starterRamp, twistRamp];
    for (let cx = Math.floor((x - radius) / FEATURE_SPACING); cx <= Math.floor((x + radius) / FEATURE_SPACING); cx++) {
      for (let cz = Math.floor((z - radius) / FEATURE_SPACING); cz <= Math.floor((z + radius) / FEATURE_SPACING); cz++) result.push(featureAtCell(cx, cz));
    }
    return result.filter(f => f.type !== 'none' && Math.hypot(f.x - x, f.z - z) < radius && !waterAt(f.x, f.z) && !iceAt(f.x, f.z));
  }
  function rampLift(ramp, x, z) {
    if (ramp.type !== 'ramp') return 0;
    const { across, along } = featureLocal(ramp, x, z);
    if (along < 0 || along > ramp.length + ramp.back || Math.abs(across) > ramp.width / 2 + 7) return 0;
    const profile = along <= ramp.length ? Math.pow(along / ramp.length, 1.7) : 1 - smoothstep(0, ramp.back, along - ramp.length);
    // Dirt embankments blend every side into the landscape. The orange deck
    // is rendered on these same triangles, so no invisible ramp collider exists.
    const bank = (ramp.twist || 0) * across * .72 * smoothstep(0, ramp.length, along);
    return Math.max(0, ramp.rise + bank) * profile * (1 - smoothstep(ramp.width / 2, ramp.width / 2 + 7, Math.abs(across)));
  }
  function rampAt(x, z) {
    if (waterAt(x, z)?.depth > .1) return null;
    for (const ramp of [starterRamp, twistRamp, featureAtCell(Math.floor(x / FEATURE_SPACING), Math.floor(z / FEATURE_SPACING))]) {
      if (ramp.type !== 'ramp') continue;
      const p = featureLocal(ramp, x, z);
      if (Math.abs(p.across) < ramp.width / 2 && p.along >= 0 && p.along <= ramp.length + 2) return ramp;
    }
    return null;
  }
  // (A caller testing many points in one area can pass the features near
  // all of them, looked up once.)
  function reserved(x, z, features = featuresNear(x, z, 275)) {
    return features.some(f => {
      const p = featureLocal(f, x, z);
      return f.type === 'ramp' ? Math.abs(p.across) < f.width / 2 + 9 && p.along > -30 && p.along < f.length + 220 : Math.hypot(p.across, p.along) < 18;
    });
  }
  function baseHeight(x, z, road = roadAt(x, z)) {
    // Plains, hills, mountain ranges, dunes and mesas (landforms.mjs); the
    // small rollers calm down under roads.
    let h = land.sample(x, z, smoothstep(9, 34, road.d)).height;
    // Roads are cut and filled to their own smooth profile: level across the
    // road and its shoulders, then a cutting or embankment back to the land,
    // wider the deeper it is. Where two roads run side by side (leaving the
    // same junction up one valley) the land meets both, so they share one
    // level where they overlap. Under a bridge the land is left to the river.
    if (road.d < ROAD_REACH && !road.bridge) {
      // How firmly each road holds the land here, and (more gently, so roads
      // drawing together ease toward one level) how much its level counts.
      const reach = (level, d) => 1 - smoothstep(8, 9 + clamp(Math.abs(level - h) * 2.2, 3, 50), d), weight = d => 1 - smoothstep(4, 20, d);
      const near = road.od < ROAD_REACH, other = near ? weight(road.od) : 0, own = weight(road.d);
      h += ((road.level * own + road.olevel * other) / (own + other || 1) - h) * Math.max(reach(road.level, road.d), near ? reach(road.olevel, road.od) : 0);
    }
    // Dirt tracks are bumpy: up to 15 cm of rise and fall every 10 m or so.
    if (road.kind === 'dirt' && road.d < ROAD_HALF + 2) h += (noise(x * .1, z * .1, seed + 4400) - .5) * .32 * (1 - smoothstep(ROAD_HALF - 1, ROAD_HALF + 2, road.d));
    // Ramps rise out of the land.
    const feature = featureAtCell(Math.floor(x / FEATURE_SPACING), Math.floor(z / FEATURE_SPACING));
    return h + rampLift(feature, x, z) + rampLift(starterRamp, x, z) + rampLift(twistRamp, x, z);
  }
  function computeHeight(x, z) {
    // Lakes and seas carve their basins first; rivers then cut their channels
    // and valleys through the land and sea beaches (sparing roads and bridge
    // approaches, and never building raised banks inside open sea water). Last,
    // a bridge's approaches and abutments are built back up to the road, so the
    // deck meets the land at its own level; only the river's channel and banks
    // stay open beneath it.
    const road = roadAt(x, z);
    let h = lakes.carve(x, z, baseHeight(x, z, road));
    const spared = road.bridge ? 0 : road.approach && road.d < 14 ? 1 : 1 - smoothstep(6, 14, road.d);
    if (spared < 1) {
      let carved = rivers.carve(x, z, h);
      const lake = lakes.lakeAt(x, z);
      if (lake?.sea) {
        const inSea = 1 - smoothstep(.9, 1.04, lakeRadius(lake, x, z));
        if (inSea > 0) carved = mix(carved, Math.min(h, carved), inSea);
      }
      h += (carved - h) * (1 - spared);
    }
    if (road.approach && road.d < 16) {
      const river = rivers.riverAt(x, z), open = river ? smoothstep(river.width / 2 + 1, river.width / 2 + 7, river.d) : 1;
      h += (road.level - h) * (1 - smoothstep(8, 16, road.d)) * open;
    }
    return h;
  }
  // Ponds, lakes and seas in the Frostlands are frozen over, judged at the
  // middle so a lake is all ice or none of it. Rivers keep running, and in
  // synthwave (setSynthwave) every lake is open water.
  const frozenLakes = new WeakMap();
  const frozen = lake => {
    if (synthwave) return false;
    let isFrozen = frozenLakes.get(lake);
    if (isFrozen === undefined) { isFrozen = frostAt(lake.x, lake.z) > .5; frozenLakes.set(lake, isFrozen); }
    return isFrozen;
  };
  // A lake's water here: undefined outside every basin, null on its dry bank.
  function lakeWater(x, z) {
    const lake = lakes.lakeAt(x, z);
    if (!lake || lakeRadius(lake, x, z) > 1.02) return undefined;
    const depth = lake.level - groundSurface(x, z);
    return depth > 0 ? { lake, level: lake.level, depth } : null;
  }
  // Open water to float in (frozen lakes aren't: iceAt has them).
  function waterAt(x, z) {
    const still = lakeWater(x, z);
    if (still !== undefined) return still && !frozen(still.lake) ? still : null;
    // In a river's channel.
    const river = rivers.riverAt(x, z);
    if (!river || river.d > river.width / 2) return null;
    const depth = river.level - groundSurface(x, z);
    return depth > 0 ? { lake: { id: river.id, name: 'THE RIVER', level: river.level, river: true }, level: river.level, depth } : null;
  }
  // The ice over a frozen lake, with the depth of water beneath it.
  function iceAt(x, z) {
    const still = lakeWater(x, z);
    return still && frozen(still.lake) ? still : null;
  }
  // Chunk boundaries revisit most of the same terrain samples. Retain those
  // heights so a faster car doesn't rebuild the whole horizon every 96 m.
  // Eviction is bounded; cache contents never affect procedural generation.
  // Once full, each new sample evicts the oldest, kept in a ring of keys so
  // finding it costs nothing (asking the Map for its first key would skip
  // every deleted entry still at its front). Dropping 16,000 at once cost a
  // frame up to a millisecond every 16,000 samples.
  const HEIGHT_CACHE = 120000, heightCache = new Map(), heightOrder = new Array(HEIGHT_CACHE);
  let heightNext = 0;
  function height(x, z) {
    if (!Number.isInteger(x) || !Number.isInteger(z)) return computeHeight(x, z);
    const key = `${x},${z}`;
    if (heightCache.has(key)) return heightCache.get(key);
    const h = computeHeight(x, z);
    if (heightCache.size >= HEIGHT_CACHE) heightCache.delete(heightOrder[heightNext]);
    heightCache.set(key, h); heightOrder[heightNext] = key; heightNext = (heightNext + 1) % HEIGHT_CACHE;
    return h;
  }
  // Exactly the same triangles as the rendered 4 m terrain grid. This avoids
  // invisible bumps, wheel clipping, or a mismatch between visuals and physics.
  function groundSurface(x, z) {
    const ix = Math.floor(x / GRID) * GRID, iz = Math.floor(z / GRID) * GRID;
    const u = (x - ix) / GRID, v = (z - iz) / GRID;
    const a = height(ix, iz), b = height(ix + GRID, iz), c = height(ix, iz + GRID), d = height(ix + GRID, iz + GRID), w = cellWeights(u, v, a, b, c, d);
    return a * w[0] + b * w[1] + c * w[2] + d * w[3];
  }
  // What a car drives on: the ground, a bridge deck over a river (unless
  // whatever asks is well below the deck, like a boat passing beneath; y is
  // its height, if known), or the ice on a frozen lake.
  function surface(x, z, y = Infinity) {
    const ground = groundSurface(x, z), road = roadAt(x, z);
    if (road.bridge && road.d < ROAD_HALF + .9 && y > road.level - 1.5) return Math.max(ground, road.level);
    const lake = lakes.lakeAt(x, z);
    return lake && lake.level > ground && frozen(lake) && lakeRadius(lake, x, z) <= 1.02 ? lake.level : ground;
  }
  function gradient(x, z, y = Infinity) { return { x: (surface(x + 2, z, y) - surface(x - 2, z, y)) / 4, z: (surface(x, z + 2, y) - surface(x, z - 2, y)) / 4 }; }
  // How far a point sits below the ground around it, in metres: positive in
  // hollows and valleys, negative on rises and ridges.
  function hollow(x, z, r = 24) { return (height(x + r, z) + height(x - r, z) + height(x, z + r) + height(x, z - r)) / 4 - height(x, z); }
  // 0–1: the foot of a slope, where a gentler slope gathers beneath steeper
  // ground and loose rock collects.
  function footOfSlope(x, z, slope = Math.hypot(gradient(x, z).x, gradient(x, z).z)) {
    return smoothstep(.6, 3, hollow(x, z)) * smoothstep(.12, .3, slope) * (1 - smoothstep(.55, .8, slope));
  }
  function woodlandAt(x, z) { return noise(x * .0031 - 13, z * .0031 + 27, seed + 87); }
  // Which stretches of shore have cherries (they grow only along the water).
  function blossomAt(x, z) { return noise(x * .0055 + 51, z * .0055 - 8, seed + 141); }
  // The level of the water a bank overlooks: land a little above a pond's,
  // lake's or sea's surface, within about 20 m of its edge, and well away
  // from any river (null elsewhere). Cherries ring the round waters only.
  function shoreAt(x, z, y) {
    const lake = lakes.lakeAt(x, z);
    if (!lake) return null;
    const out = (lakeRadius(lake, x, z) - 1) * Math.min(lake.rx, lake.rz);
    if (out <= 1 || out >= 22 || y - lake.level <= .3 || y - lake.level >= 5) return null;
    const river = rivers.riverAt(x, z);
    return river && river.d < river.width / 2 + 40 ? null : lake.level;
  }
  // Broad, continuous dry regions, never in the mountains; elevation keeps
  // sand off high ground.
  function desertAt(x, z, elevation = height(x, z)) {
    return land.desertMask(x, z) * (1 - mountainAt(x, z)) * (1 - smoothstep(150, 200, elevation));
  }
  // The Frostlands (0–1): broad cold regions where snow lies at every height,
  // over the valleys, the roads and the frozen lakes (landforms.mjs). Synthwave
  // has none: no snow to slip on, and every road is its neon glass.
  function frostAt(x, z) { return synthwave ? 0 : land.frostMask(x, z); }
  // Low, wide props (rocks, boulders, scree, junipers) sit flat on the ground.
  // On a sharp summit or ridge the 2 m gradient reads level, but the ground
  // falls away on both sides of their footprint and they'd hang in the air:
  // there, where opposite edges of the footprint average well below its
  // centre, they don't grow. (On an even slope opposite edges average out.)
  const FOOTPRINT = { rock: [.9, .18], boulder: [.85, .12], scree: [2.8, .12], bush: [.8, .2] }; // radius and allowed bulge, × size
  function seated(p) {
    const fit = FOOTPRINT[p.type];
    if (!fit) return true;
    const radius = fit[0] * p.size, bulge = fit[1] * p.size;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 4, dx = Math.cos(a) * radius, dz = Math.sin(a) * radius;
      if (p.y - (surface(p.x + dx, p.z + dz) + surface(p.x - dx, p.z - dz)) / 2 > bulge) return false;
    }
    return true;
  }
  // Synthwave (setSynthwave) grows palms where the pines would be
  // (nature-models.mjs): fewer of them, sparsest on open land, and evenly
  // along the paved roads, a pair every PALM_SPACING metres.
  const PALM_SPACING = 48, PALM_SETBACK = 4.5; // m; the setback is past the asphalt
  function roadPalms(cx, cz) {
    const list = [];
    for (const e of roads.roadsNear(cx * CHUNK + CHUNK / 2, cz * CHUNK + CHUNK / 2, CHUNK, true)) {
      if (e.kind !== 'highway' && e.kind !== 'road') continue;
      const offset = ROAD_HALF + e.extra + PALM_SETBACK;
      for (let j = 0, s = 12; s < e.length; j++, s += PALM_SPACING) for (const side of [-1, 1]) {
        const { x, z } = roads.along(e, s, side * offset);
        if (Math.floor(x / CHUNK) !== cx || Math.floor(z / CHUNK) !== cz || Math.hypot(x, z) < 24) continue;
        // Not where another road comes near (junctions, side roads, the
        // inside of a tight bend), on a bridge or its approach, in water,
        // on a ramp's run-up or by a camp, or on a steep bank.
        const road = roadAt(x, z), g = gradient(x, z);
        if (road.d < ROAD_HALF + PALM_SETBACK - 1.5 || road.bridge || road.approach || waterAt(x, z) || iceAt(x, z) || reserved(x, z) || Math.hypot(g.x, g.z) > .7) continue;
        const roll = hash(Math.round(x * 4), Math.round(z * 4), seed + 131), size = 1 + roll * .15;
        // All the tall palm, turned every which way.
        list.push({ id: `palm:${e.id}:${j}:${side}`, type: 'tree', variant: 0, x, z, y: surface(x, z), size, turn: roll * 97 % (Math.PI * 2), r: .24 * size, h: 6.8 * size });
      }
    }
    return list;
  }
  // Stone of the country it lies in, as the outcrops are: sandstone boulders
  // in the desert, granite ones elsewhere; granite stones in the ranges,
  // shale in the desert and a mix of the two in the lowlands (blended across
  // each border by a seeded roll). Synthwave's own stones keep their old
  // choice (by place, in nature-models.mjs).
  function stoneAt({ type, x, z }) {
    if (synthwave) return undefined;
    const roll = hash(Math.round(x * 4), Math.round(z * 4), seed + 157), sand = smoothstep(.15, .45, desertAt(x, z));
    if (type === 'boulder') return roll < sand ? VARIANT.boulder.sandstone : VARIANT.boulder.granite;
    return roll < mix(.35, 1, smoothstep(.1, .35, mountainAt(x, z))) * (1 - sand) ? VARIANT.rock.granite : VARIANT.rock.shale;
  }
  function props(cx, cz) {
    const rng = random((hash(cx, cz, seed + 101) * 4294967296) >>> 0), list = [];
    const add = p => { if (!seated(p)) return; if (p.type === 'rock' || p.type === 'boulder') p.variant = stoneAt(p); list.push(p); };
    // Fixed candidates and clearances make revisited chunks identical.
    for (let i = 0; i < 30; i++) {
      const x = cx * CHUNK + 9 + rng() * (CHUNK - 18), z = cz * CHUNK + 9 + rng() * (CHUNK - 18);
      const chance = rng(), size = .8 + rng() * .65, turn = rng() * Math.PI * 2;
      const woodland = woodlandAt(x, z), mountain = mountainAt(x, z), desert = desertAt(x, z), frost = frostAt(x, z);
      if (Math.hypot(x, z) < 24 || roadAt(x, z).d < 12 || waterAt(x, z) || iceAt(x, z) || reserved(x, z)) continue;
      const g = gradient(x, z), slope = Math.hypot(g.x, g.z), y = surface(x, z), id = `${cx},${cz}:${i}`;
      // A second, independent roll for which tree or bush grows here.
      const pick = hash(Math.round(x * 4), Math.round(z * 4), seed + 111);
      // Outcrops: crags on steep mountain ground, sandstone ledges on mesa
      // walls and desert slopes, slabs on steep hillsides. Big, so spaced out.
      if (slope > .45 && chance < .16 && (mountain > .3 || desert > .3 || slope > .7)) {
        if (!list.some(p => Math.hypot(p.x - x, p.z - z) < 20)) {
          const variant = mountain > .3 ? VARIANT.outcrop.granite : desert > .3 ? VARIANT.outcrop.sandstone : VARIANT.outcrop.slab;
          list.push({ id, type: 'outcrop', variant, x, z, y, size, turn, r: 2.1 * size, h: (variant === VARIANT.outcrop.slab ? 2.2 : 5.5) * size });
        }
        continue;
      }
      if (slope > .9) continue;
      if (list.some(p => Math.hypot(p.x - x, p.z - z) < (p.type === 'outcrop' ? 12 : 7.5))) continue;
      // Boulders, rocks and scree gather at the foot of slopes, in the ranges
      // and beneath the mesas.
      if ((mountain > .15 || desert > .3) && chance < .45 && footOfSlope(x, z, slope) > .35) {
        if (chance < .16) add({ id, type: 'boulder', x, z, y, size: size * 2.3, turn, r: size * 1.5, h: size * 2.6 });
        else if (mountain > .15 && chance < .32) add({ id, type: 'scree', x, z, y, size, turn, r: 0, h: .4 });
        else add({ id, type: 'rock', x, z, y, size, turn, r: 0, h: .65 * size });
        continue;
      }
      // Loose stone on the high, moderately steep mountain slopes.
      if (mountain > .25 && slope > .3 && y > TREELINE - 50 && chance > .8) { add({ id, type: 'scree', x, z, y, size, turn, r: 0, h: .4 }); continue; }
      // Above the treeline: rocks and boulders, and low junipers below the snow.
      const alpine = smoothstep(TREELINE - 30, TREELINE + 10, y);
      if (alpine > .5) {
        if (chance < (y > SNOW_LINE ? .12 : .3)) add({ id, type: chance < .1 ? 'boulder' : 'rock', x, z, y, size: chance < .1 ? size * 2.3 : size, turn, r: chance < .1 ? size * 1.5 : 0, h: chance < .1 ? size * 2.6 : .65 * size });
        else if (y < SNOW_LINE - 10 && chance < .5) add({ id, type: 'bush', variant: VARIANT.bush.juniper, x, z, y, size, turn, r: 0, h: .6 * size });
        continue;
      }
      // Cherries line stretches of lowland shore round ponds, lakes and seas.
      const shore = desert < .05 && frost < .2 && mountain < .2 && y < TREELINE - 90 && blossomAt(x, z) > .5 ? shoreAt(x, z, y) : null, grove = shore !== null;
      if (chance < .1 && mountain > .25) add({ id, type: 'boulder', x, z, y, size: size * 2.3, turn, r: size * 1.5, h: size * 2.6 });
      else if (chance < .22) add({ id, type: 'rock', x, z, y, size, turn, r: 0, h: .65 * size });
      else if (desert > .55) {
        if (chance < .62) add({ id, type: 'cactus', x, z, y, size, turn, r: .38 * size, h: 4.7 * size });
        else if (chance < .76) add({ id, type: 'bush', variant: VARIANT.bush.desert, x, z, y, size, turn, r: 0, h: .9 * size });
        else add({ id, type: 'rock', x, z, y, size: size * .7, turn, r: 0, h: .5 * size });
      }
      else if (chance < (grove ? .8 : mix(.46, .95, smoothstep(.3, .75, woodland)) * (1 - alpine * 1.6)) && mountain < .95) {
        // Snow-dusted pines on the cold upper slopes and all through the
        // Frostlands, wind-stunted ones at the treeline, and dead snags where
        // the land dries out.
        const upper = Math.max(smoothstep(TREELINE - 80, TREELINE - 40, y), smoothstep(.25, .6, frost) * 1.7);
        if (grove && list.some(p => p.type === 'tree' && Math.hypot(p.x - x, p.z - z) < 13)) continue; // room for the broad crowns
        const variant = grove ? VARIANT.tree.sakura : y > TREELINE - 35 ? VARIANT.tree.stunted : pick < upper * .6 ? VARIANT.tree.snow
          : (desert > .12 && pick < .35) || pick < .015 ? VARIANT.tree.dead : undefined;
        // Synthwave's palms in the pines' places: a fifth of them on open
        // land, three quarters in the woods. An empty spot keeps its room,
        // so nothing else moves into it.
        const empty = synthwave && variant !== VARIANT.tree.sakura && variant !== VARIANT.tree.dead && hash(Math.round(x * 4), Math.round(z * 4), seed + 121) > mix(.2, .75, smoothstep(.3, .75, woodland));
        const height = variant === VARIANT.tree.stunted ? 3.4 : variant === VARIANT.tree.dead ? 5.8 : variant === VARIANT.tree.sakura ? SAKURA_HEIGHT : 6.8;
        // A cherry keeps its water's level and the slope it stands on, where its petals land.
        add({ id, type: 'tree', variant, x, z, y, size, turn, r: (variant === VARIANT.tree.sakura ? .6 : .24) * size, h: height * size, ...(grove ? { water: shore, gx: g.x, gz: g.z } : {}), ...(empty ? { empty } : {}) });
      } else add({ id, type: 'bush', variant: desert > .3 ? VARIANT.bush.desert : y > TREELINE - 60 || frost > .4 ? VARIANT.bush.juniper : undefined, x, z, y, size, turn, r: 0, h: size });
    }
    if (synthwave) list.push(...roadPalms(cx, cz));
    for (const f of featuresNear(cx * CHUNK + CHUNK / 2, cz * CHUNK + CHUNK / 2, 100)) {
      if (Math.floor(f.x / CHUNK) !== cx || Math.floor(f.z / CHUNK) !== cz || f.type === 'ramp') continue;
      list.push({ ...f, y: surface(f.x, f.z), size: 1, turn: f.heading, r: f.type === 'camp' ? 3.6 : 2.1, h: f.type === 'camp' ? 5 : 11 });
    }
    return list.filter(p => !p.empty && !brokenProps.has(p.id));
  }
  return { seed, height, surface, groundSurface, gradient, hollow, footOfSlope, mountainAt, woodlandAt, blossomAt, shoreAt, desertAt, frostAt, roadAt, roadsNear: roads.roadsNear, prepareRoads: (x, z, r, ms) => rivers.prepare(x, z, r + 3 * ROAD_CELL, ms / 2) && roads.prepare(x, z, r, ms / 2), riversNear: rivers.riversNear, riverAt: rivers.riverAt, roadMap: roads.roadMap, alongRoad: roads.along, junctionAt: roads.junctionAt, roadEnds: roads.endsOf, startHeading: starterRoad ? roads.along(starterRoad, 0).heading : 0, props, featuresNear, rampLift, rampAt, reserved, starterRamp, twistRamp, waterAt, iceAt, frozen, lakeAt: lakes.lakeAt, lakesNear: lakes.near, seasNear: lakes.seasNear, starterLake: lakes.starter, starterSea: lakes.starterSea, brokenProps, breakProp, drainBreakEvents: () => breakEvents.splice(0), wind: { x: 0, z: 0, turbulence: 0 }, setSynthwave: on => { synthwave = on; }, isSynthwave: () => synthwave };
}

export function featureLocal(feature, x, z) {
  const dx = x - feature.x, dz = z - feature.z, s = Math.sin(feature.heading), c = Math.cos(feature.heading);
  return { across: dx * c - dz * s, along: dx * s + dz * c };
}
export function featurePoint(feature, across, along) {
  const s = Math.sin(feature.heading), c = Math.cos(feature.heading);
  return { x: feature.x + across * c + along * s, z: feature.z - across * s + along * c };
}

// y: the car's height, so a boat beneath a bridge isn't lifted onto its deck.
export function groundAt(world, x, z, heading, y, kind = 'atlas') {
  const cycle = kind === 'lightcycle', halfLength = cycle ? 1.095 : 1.36, halfWidth = cycle ? .2 : .96;
  const fx = Math.sin(heading), fz = Math.cos(heading), rx = Math.cos(heading), rz = -Math.sin(heading);
  const f = world.surface(x + fx * halfLength, z + fz * halfLength, y), b = world.surface(x - fx * halfLength, z - fz * halfLength, y);
  const l = world.surface(x + rx * halfWidth, z + rz * halfWidth, y), r = world.surface(x - rx * halfWidth, z - rz * halfWidth, y);
  return { y: Math.max(world.surface(x, z, y), cycle ? (f + b) / 2 : (f + b + l + r) / 4) + (cycle ? .015 : .06), pitch: -Math.atan((f - b) / (2 * halfLength)), roll: Math.atan((l - r) / (2 * halfWidth)) };
}
// ATLAS transforms, Roadster hovers over water, and the Light Cycle rides on it.
export function createVehicle(world, x = 0, z = 0, heading = 0, kind = 'atlas') {
  const roadster = kind === 'roadster';
  const g = groundAt(roadster ? hoverWorld(world) : kind === 'lightcycle' ? skimWorld(world) : world, x, z, heading, undefined, kind);
  const water = world.waterAt?.(x, z), floating = kind === 'atlas' && Boolean(water && water.depth > .9);
  return { kind, ...(kind === 'lightcycle' ? cycleState() : {}), ...(roadster ? roadsterState(overWater(world, x, z)) : {}), x, z, y: floating ? Math.max(g.y, water.level - .52) : g.y, vx: 0, vz: 0, vy: 0, heading, steer: 0, grounded: !floating, groundY: g.y, pitch: floating ? 0 : g.pitch, roll: floating ? 0 : g.roll, rollVelocity: 0, airRoll: 0, rolls: 0, smashed: 0, distance: 0, airtime: 0, bestAir: 0, airDistance: 0, bestJump: 0, landings: 0, jumps: 0, jumpBuffer: 0, coyote: .1, jumpHeld: false, landLock: 0, impact: 0, speed: 0, onRoad: !floating, onDirt: false, time: 0, transform: floating ? 1 : 0, boatMode: floating, floating, waterDepth: water?.depth ?? 0, waterLevel: water?.level ?? null, boatDistance: 0, transformations: 0, flightMode: false, flight: 0, flying: false, airspeed: 0, climb: 0, sink: 0, flights: 0, flightDistance: 0, maxAltitude: 0, climbOut: false, crashFold: false, alpha: 0, power: 0, buffet: 0, load: 1, shadow: 0, shadowVy: 0, qx: 0, qy: Math.sin(heading / 2), qz: 0, qw: Math.cos(heading / 2) };
}
export function resolveObstacles(car, obstacles, world) {
  for (let pass = 0; pass < 3; pass++) for (const o of obstacles) {
    // Small rocks are forgiving ground detail. Trees collide only with their
    // trunks; airborne cars can clear props, and canopies never form walls.
    if (world?.brokenProps?.has(o.id) || car.y + .2 > o.y + o.h || car.y + (car.kind === 'lightcycle' ? 1.8 : 2.3) < o.y) continue;
    const breakable = ['tree', 'cactus', 'rock', 'boulder'].includes(o.type);
    const obstacleRadius = o.r || (o.type === 'rock' ? .55 * o.size : 0);
    if (!obstacleRadius) continue;
    // A guardrail is a segment: the car meets its nearest point.
    let ox = o.x, oz = o.z;
    if (o.type === 'rail') { const ex = o.bx - o.ax, ez = o.bz - o.az, t = clamp(((car.x - o.ax) * ex + (car.z - o.az) * ez) / (ex * ex + ez * ez || 1), 0, 1); ox = o.ax + ex * t; oz = o.az + ez * t; }
    const dx = car.x - ox, dz = car.z - oz, radius = obstacleRadius + (car.kind === 'lightcycle' ? .42 : .93);
    const d = Math.hypot(dx, dz);
    if (d >= radius) continue;
    const nx = d > 1e-6 ? dx / d : -Math.sin(car.heading), nz = d > 1e-6 ? dz / d : -Math.cos(car.heading);
    const impactSpeed = -(car.vx * nx + car.vz * nz);
    if (breakable && world?.breakProp && impactSpeed >= (o.type === 'boulder' ? 26 : 18)) {
      world.breakProp(o, car.vx, car.vz); car.smashed++;
      car.vx *= .88; car.vz *= .88; car.impact = Math.max(car.impact, .2);
      continue;
    }
    // Signs fold over at anything above a crawl, barely slowing the car.
    if (o.type === 'sign' && world?.breakProp && impactSpeed > .5) {
      world.breakProp(o, car.vx, car.vz); car.smashed++;
      car.vx *= .97; car.vz *= .97; car.impact = Math.max(car.impact, .08);
      continue;
    }
    if (!o.r) continue; // Small stones remain forgiving at low speed.
    car.x += nx * (radius - d + .002); car.z += nz * (radius - d + .002);
    const approach = car.vx * nx + car.vz * nz;
    if (approach < 0) { car.vx -= nx * approach * 1.08; car.vz -= nz * approach * 1.08; car.impact = Math.max(car.impact, -approach * .012); }
  }
}
function besideRamp(world, x, z) {
  return (world.featuresNear?.(x, z, 60) || []).some(f => {
    if (f.type !== 'ramp') return false;
    const p = featureLocal(f, x, z);
    return Math.abs(p.across) < f.width / 2 + 8 && p.along > -8 && p.along < f.length + (f.back || 0) + 8;
  });
}
function launchRoll(car, ramp, speed) {
  if (!ramp?.twist || speed < 12) return;
  // One turn over the estimated ballistic flight, with gentle landing recovery.
  car.rollVelocity = ramp.twist * Math.PI * 2 / clamp(2 * car.vy / 22, .85, 2.5);
  car.airRoll = 0;
}
export function stepVehicle(car, input, world, obstacles, dt = FIXED_DT) {
  const roadster = car.kind === 'roadster', cycle = car.kind === 'lightcycle';
  if (!roadster && !cycle && (stepFlight(car, input, world, dt, groundAt) || stepAmphibious(car, input, world, dt, groundAt))) {
    // Space climbs in the air and does nothing afloat: never let a press made
    // there (or one held through the landing) fire a jump on touchdown.
    car.jumpBuffer = 0; car.jumpHeld = !!input.jump;
    car.onIce = false;
    if (car.flight > .3) wingStrikes(car, obstacles, world);
    resolveObstacles(car, obstacles, world); return;
  }
  // The Light Cycle leaps into the air and unfolds into a jet, with a flight
  // model of its own (cycle-flight.mjs). Water is a surface to it there too.
  if (cycle && stepCycleFlight(car, input, skimWorld(world), dt, groundAt)) {
    car.jumpBuffer = 0; car.jumpHeld = !!input.jump; car.onIce = false;
    if (car.flying && car.flight > .3) wingStrikes(car, obstacles, world, CYCLE_FRAME);
    resolveObstacles(car, obstacles, world); return;
  }
  // The Roadster never becomes a boat or a plane. Water is a surface its
  // thrusters hold it above (and drive it across), and its own thrusters
  // boost it forward and lift it into hops and hovers.
  const thrust = roadster ? fireThrusters(car, input, dt) : null;
  if (roadster) {
    const water = world.waterAt?.(car.x, car.z);
    car.time += dt; car.waterDepth = water?.depth ?? 0; car.waterLevel = water?.level ?? null;
    car.overWater = Boolean(water) && water.level + ROADSTER.waterGap > world.surface(car.x, car.z, car.y);
    world = hoverWorld(world);
    if (thrust.lifting && car.grounded) {
      car.grounded = false; car.coyote = 0; car.shadow = 0; car.shadowVy = 0; car.landLock = .2;
      car.airtime = 0; car.airDistance = 0; car.airRoll = 0; car.vy = Math.max(car.vy, 2); car.hops++;
    }
  }
  // The Light Cycle runs on water as on land, boost burning, close enough to touch it.
  if (cycle) {
    const water = world.waterAt?.(car.x, car.z);
    car.time += dt; car.waterDepth = water?.depth ?? 0; car.waterLevel = water?.level ?? null;
    car.overWater = Boolean(water) && water.level + CYCLE_WATER_GAP > world.surface(car.x, car.z, car.y);
    car.skimming = car.overWater && car.y < water.level + 2;
    world = skimWorld(world);
    stepCycle(car, input, dt);
  }
  const throttle = controlAxis(input.throttle, input.up, input.down), brake = !!input.brake;
  const jumpPressed = !!input.jump && !car.jumpHeld;
  car.jumpHeld = !!input.jump;
  car.jumpBuffer = jumpPressed ? .16 : Math.max(0, car.jumpBuffer - dt);
  car.landLock = Math.max(0, car.landLock - dt);
  car.coyote = car.grounded ? .1 : Math.max(0, car.coyote - dt);
  if (car.jumpBuffer > 0 && car.coyote > 0) {
    car.vy = 10 + clamp(car.vy, 0, 2); car.grounded = false; car.coyote = 0; car.shadow = 0; car.shadowVy = 0;
    car.jumpBuffer = 0; car.landLock = .16; car.airtime = 0; car.airDistance = 0; car.airRoll = 0; car.jumps++;
    const launchRamp = world.rampAt?.(car.x, car.z);
    if (launchRamp && featureLocal(launchRamp, car.x, car.z).along > launchRamp.length * .4) launchRoll(car, launchRamp, car.vx * Math.sin(launchRamp.heading) + car.vz * Math.cos(launchRamp.heading));
  }
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const forward = car.vx * fx + car.vz * fz, speed = Math.abs(forward);
  const road = world.roadAt(car.x, car.z), roadDistance = road.d;
  car.onRoad = roadDistance < ROAD_HALF;
  // A dirt track is slower than tarmac and looser than grass.
  car.onDirt = car.onRoad && road.kind === 'dirt';
  // Ice on a frozen lake: the tyres spin, slide and barely stop. Packed snow
  // in the Frostlands grips a good deal less than bare ground or tarmac.
  car.onIce = car.grounded && Boolean(world.iceAt?.(car.x, car.z));
  const snowy = car.grounded && !car.onIce ? world.frostAt?.(car.x, car.z) ?? 0 : 0;
  const traction = car.onIce ? ICE.traction : 1 - SNOW.traction * snowy;
  const highway = (1 - smoothstep(ROAD_HALF - 1, ROAD_HALF + 3, roadDistance)) * (car.onDirt ? .45 : 1);
  const authority = car.grounded ? 1 : .16;
  // Slopes: climbing lowers the top speed (the engine runs out of power), and
  // on faces steeper than about 47° the tyres lose their grip altogether, so
  // the car slides back rather than racing up a mountainside.
  const slope = car.grounded ? world.gradient(car.x, car.z, car.y) : { x: 0, z: 0 }, rise = slope.x * fx + slope.z * fz;
  const climbing = car.grounded ? smoothstep(.15, .9, rise * Math.sign(forward || throttle || 1)) : 0;
  // The Roadster's suction fans grip on land (not over water), when switched on.
  const suction = roadster && car.fans && car.grounded && !car.overWater;
  if (roadster) car.suction = suction;
  const power = 1 - .62 * climbing * (suction ? SUCTION.climbLoss : 1);
  const paved = 1 - smoothstep(ROAD_HALF - 1, ROAD_HALF + 3, roadDistance);
  if ((roadster || cycle) && car.overWater) car.onRoad = car.onDirt = false;
  // Braking or drifting at speed, the Roadster's wing becomes an air brake.
  if (roadster) car.airBrake = (throttle < -.05 && forward > 3) || (brake && speed > 3);
  let acceleration = 0;
  if (roadster) acceleration = roadsterAcceleration(throttle, forward, paved, car.onDirt, power, car.overWater, suction);
  else {
    if (throttle > 0) acceleration = throttle * (forward < -.5 ? 45 : 34 * (1 - smoothstep(mix(56, 72, highway) * power, mix(72, 89.5, highway) * power, forward)));
    if (throttle < 0) acceleration = -throttle * (forward > .5 ? -55 : -18 * (1 - smoothstep(10, 16, -forward)));
  }
  if (car.grounded) acceleration *= traction;
  const uphillPush = rise * Math.sign(acceleration);
  if (car.grounded && uphillPush > 0) acceleration *= 1 - .92 * (suction ? smoothstep(...SUCTION.stall, uphillPush) : smoothstep(.75, 1.2, uphillPush));
  car.vx += fx * acceleration * authority * dt; car.vz += fz * acceleration * authority * dt;
  // Thrust needs no grip: the rear nozzles push as hard in the air.
  if (thrust?.boost) { car.vx += fx * thrust.boost * dt; car.vz += fz * thrust.boost * dt; }
  if (cycle && car.neonBoost) { car.vx += fx * 85 * dt; car.vz += fz * 85 * dt; }
  const targetSteer = controlAxis(input.steer, input.left, input.right);
  // Steer-by-wire answers the Roadster's wheel quicker than the ATLAS's rack.
  car.steer = mix(car.steer, targetSteer, 1 - Math.exp(-(roadster ? ROADSTER.steerRate : cycle ? 16 : 10) * dt));
  // Hovering, the flank nozzles turn the car at any speed (its momentum
  // carries on the way it was going until the tyres touch down again).
  const yawing = roadster && !car.grounded && thrust.lifting;
  car.yaw = yawing ? car.steer : 0;
  if (yawing) car.heading += car.steer * ROADSTER.yawRate * dt;
  else if (suction) car.heading += car.steer * (brake ? SUCTION.turnBrake : SUCTION.turn) * Math.min(speed / 5, 1) / (1 + speed * SUCTION.turnFade) * Math.sign(forward || 1) * dt;
  else car.heading += car.steer * (cycle ? (brake ? 2.4 : 2.15) * cycleCarve(car) : brake ? 2.1 : 1.7) * Math.min(speed / 5, 1) / (1 + speed * .032) * Math.sign(forward || 1) * authority * (car.onIce ? ICE.steer : 1) * dt;
  const nx = Math.sin(car.heading), nz = Math.cos(car.heading), along = car.vx * nx + car.vz * nz;
  // The Roadster's suction fans hold it harder on tarmac; on its air cushion
  // over water it slides like a hovercraft.
  let grip = car.grounded ? (brake ? 1.9 : roadster && car.overWater ? 1.6 : cycle && car.overWater ? 3 : suction ? (car.onDirt ? SUCTION.grip.dirt : car.onRoad ? SUCTION.grip.road : SUCTION.grip.grass) : car.onDirt ? 6.5 : car.onRoad ? (roadster ? 14 : 12) : 8) : .2;
  // (The Roadster's fans press it down harder, so it holds the ice a little better.)
  if (car.onIce) grip = Math.min(grip, ICE.grip * (suction ? 1.8 : 1));
  else grip *= 1 - SNOW.grip * snowy;
  const decay = Math.exp(-grip * dt);
  car.vx = nx * along + (car.vx - nx * along) * decay; car.vz = nz * along + (car.vz - nz * along) * decay;
  const drag = car.onIce ? Math.exp(-(brake ? ICE.brakeDrag : ICE.drag) * dt) : roadster ? roadsterDrag(car, brake, paved, dt) : Math.exp(-(car.grounded ? brake ? 1.6 : car.onDirt ? .15 : car.onRoad ? .11 : .19 : .015) * dt);
  car.vx *= drag; car.vz *= drag;
  if (car.grounded) {
    const g = slope, steep = (7 + 10 * smoothstep(.6, 1.3, Math.hypot(g.x, g.z))) * (suction ? SUCTION.slopePull : 1);
    // Hill hold at rest; on gentle ground the engine comfortably exceeds
    // downhill gravity, and steep faces pull harder. The Roadster's boost
    // drives it like the throttle does (or the hold would swallow each step
    // of its push from a standstill).
    const driven = throttle || thrust?.boost || car.neonBoost;
    if (driven || speed > .5) { car.vx -= g.x * steep * dt; car.vz -= g.z * steep * dt; }
    if (!driven && Math.hypot(car.vx, car.vz) < .35) { car.vx = 0; car.vz = 0; }
  }
  const horizontal = Math.hypot(car.vx, car.vz), limit = roadster ? ROADSTER.speedLimit : cycle ? CYCLE_BOOST_SPEED : SPEED_LIMIT;
  if (cycle && !car.neonBoost && horizontal > SPEED_LIMIT) {
    const coast = (SPEED_LIMIT + (horizontal - SPEED_LIMIT) * Math.exp(-dt * 1.5)) / horizontal;
    car.vx *= coast; car.vz *= coast;
  }
  if (horizontal > limit) { car.vx *= limit / horizontal; car.vz *= limit / horizontal; }
  const oldX = car.x, oldZ = car.z;
  car.x += car.vx * dt; car.z += car.vz * dt;
  if (thrust?.lift && !car.grounded) car.vy += thrust.lift * dt;
  if (!car.grounded) { car.vy -= 22 * dt; car.y += car.vy * dt; car.airtime += dt; car.airDistance += Math.hypot(car.vx, car.vz) * dt; car.bestAir = Math.max(car.bestAir, car.airtime); }
  resolveObstacles(car, obstacles, world);
  let g = groundAt(world, car.x, car.z, car.heading, car.y, car.kind);
  // A face steeper than about 52° is a wall, not a slope: driving into one
  // stops the car (it slides along it) rather than lifting it, which would
  // throw it high off the top. Ramps keep their steep backs and sides to
  // launch from. (Landing counts: no setting down onto a face to be thrown off it.)
  // The climb is measured under the leading wheels (the wheel-averaged ground
  // only sees part of it while the others are still on the flat), and a step
  // ahead, so a wheel meeting the foot of a face mid-step is held there too.
  const moved = Math.hypot(car.x - oldX, car.z - oldZ);
  if ((car.grounded || car.y <= g.y) && moved > 1e-4) {
    const lead = cycle ? 1.095 : 1.36;
    const ax = (car.x - oldX) / moved * lead, az = (car.z - oldZ) / moved * lead, aheadX = 2 * car.x - oldX + ax, aheadZ = 2 * car.z - oldZ + az;
    const climb = world.surface(aheadX, aheadZ, car.y) - world.surface(oldX + ax, oldZ + az, car.y);
    if (climb > 1e-3 && climb > moved * 2 * (suction ? SUCTION.wall : 1.3) && !besideRamp(world, car.x, car.z)) {
      const up = world.gradient(aheadX, aheadZ, car.y), steepness = Math.hypot(up.x, up.z) || 1, nx = up.x / steepness, nz = up.z / steepness, into = car.vx * nx + car.vz * nz;
      car.x = oldX; car.z = oldZ;
      if (into > 0) { car.vx -= nx * into; car.vz -= nz * into; car.impact = Math.max(car.impact, Math.min(.3, into * .012)); }
      g = groundAt(world, car.x, car.z, car.heading, car.y, car.kind);
    }
  }
  const ramp = world.rampAt?.(car.x, car.z);
  const rampPosition = ramp && featureLocal(ramp, car.x, car.z);
  const surfaceVy = clamp((g.y - car.groundY) / dt, -32, 32);
  if (car.grounded) {
    const rampSpeed = ramp ? car.vx * Math.sin(ramp.heading) + car.vz * Math.cos(ramp.heading) : 0;
    if (ramp && rampSpeed > 8 && rampPosition.along >= ramp.length - 1.5 && featureLocal(ramp, oldX, oldZ).along < ramp.length - 1.5) {
      car.grounded = false; car.airtime = 0; car.airDistance = 0; car.airRoll = 0; car.coyote = 0; car.landLock = .06; car.shadow = 0; car.shadowVy = 0;
      car.vy = clamp(Math.max(car.vy, rampSpeed * ramp.rise * 1.7 / ramp.length), 6, 28); car.y = Math.max(car.y, g.y) + .03;
      launchRoll(car, ramp, rampSpeed);
    }
    // Every surface can fall away beneath the car, including ramp backs and
    // sides. Being inside a ramp must never suppress ballistic separation.
    // The ground can push the car up but never pull it down: from the moment
    // the surface drops away faster than gravity, a ballistic "shadow" follows
    // the car's own momentum. Once that path clears the surface by a couple of
    // centimetres the car leaves with its full climbing speed, so a rounded
    // crest launches just like a sharp one, while small bumps never add up.
    // (Just after a touchdown it takes a little more, so landings don't bounce.)
    else {
      const ballistic = (car.shadow ? car.shadowVy : car.vy) - 22 * dt;
      if (horizontal > 9 && surfaceVy < ballistic) {
        if (!car.shadow) car.shadow = 0;
        car.shadowVy = ballistic; car.shadow += (ballistic - surfaceVy) * dt;
      } else car.shadow = 0;
      if (car.shadow > (car.landLock ? .05 : .025)) {
        car.grounded = false; car.airtime = 0; car.airDistance = 0; car.airRoll = 0;
        // Off the land's own crests, taken slowly, the suspension soaks up half
        // the climb (a bank at a crawl is no jump); from about 100 km/h, and
        // off ramps, the car leaves with all of it.
        const ramped = besideRamp(world, car.x, car.z), fast = ramped ? 1 : smoothstep(12, 28, horizontal);
        // The Roadster's fans pull it back down off the land's own crests.
        const hold = suction && !ramped ? SUCTION.crestHold : 1;
        const lift = Math.min(mix(3, 28, fast), Math.max(0, car.shadowVy) * mix(.5, 1, fast) * hold + Math.min(0, car.shadowVy));
        car.vy = clamp(car.shadowVy, -3, lift); car.y = g.y + car.shadow; car.shadow = 0; car.shadowVy = 0;
        launchRoll(car, ramp, Math.abs(rampSpeed));
      } else { car.y = g.y; car.vy = surfaceVy; }
    }
  } else if (car.y <= g.y && (!car.landLock || car.vy < 0)) {
    car.impact = Math.max(car.impact, clamp(-car.vy * .016, 0, .3));
    car.bestJump = Math.max(car.bestJump, car.airDistance); car.landings++;
    // A ballistic gap from before the jump must not relaunch the car.
    car.y = g.y; car.vy = surfaceVy; car.grounded = true; car.landLock = .1; car.shadow = 0; car.shadowVy = 0;
    car.rollVelocity = 0;
    car.roll = Math.atan2(Math.sin(car.roll), Math.cos(car.roll));
  }
  // Rising terrain always supports the car, even during a jump's launch lock.
  car.y = Math.max(car.y, g.y);
  car.groundY = g.y;
  // In the air the car keeps the tilt it left the ground with (nothing pushes
  // it level), drifting only slowly: the nose toward the flight path and the
  // body toward upright. On the ground it settles onto the surface quickly.
  car.pitch = mix(car.pitch, car.grounded ? g.pitch : clamp(-car.vy * .025, -.28, .24), 1 - Math.exp(-(car.grounded ? 14 : .7) * dt));
  if (!car.grounded && car.rollVelocity) {
    const before = Math.floor(car.airRoll / (Math.PI * 2));
    car.roll += car.rollVelocity * dt; car.airRoll += Math.abs(car.rollVelocity) * dt;
    car.rolls += Math.floor(car.airRoll / (Math.PI * 2)) - before;
  } else car.roll = mix(car.roll, car.grounded ? g.roll : 0, 1 - Math.exp(-(car.grounded ? 12 : .5) * dt));
  car.impact *= Math.exp(-8 * dt);
  car.speed = car.vx * nx + car.vz * nz;
  const travelled = Math.hypot(car.x - oldX, car.z - oldZ);
  car.distance += travelled;
  if (roadster && car.overWater) car.waterDistance += travelled;
}
export function recoverVehicle(car, world) {
  const road = world.roadAt(car.x, car.z);
  const origin = road.d < 55 || world.waterAt?.(car.x, car.z) ? road : car;
  // A recovery search repeatedly visits the same few chunk neighborhoods.
  // Scope the cache to this attempt so callers never see stale/mutable props.
  const propCache = new Map();
  const cachedProps = (cx, cz) => {
    const key = `${cx},${cz}`;
    if (!propCache.has(key)) propCache.set(key, world.props(cx, cz));
    return propCache.get(key);
  };
  const place = (x, z) => {
    if (world.waterAt?.(x, z)) return false;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const nearby = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) nearby.push(...cachedProps(cx + dx, cz + dz));
    if (nearby.some(o => o.r && Math.hypot(x - o.x, z - o.z) < o.r + 3)) return false;
    const slope = world.gradient(x, z);
    if (Math.hypot(slope.x, slope.z) > .6) return false;
    const { distance, bestAir, jumps, bestJump, landings, rolls, smashed, boatDistance, transformations, flights, flightDistance, maxAltitude, hops, boostTime, hoverTime, waterDistance, fans, neonCharge } = car;
    Object.assign(car, createVehicle(world, x, z, car.heading, car.kind), { distance, bestAir, jumps, bestJump, landings, rolls, smashed, boatDistance, transformations, flights, flightDistance, maxAltitude },
      car.kind === 'roadster' ? { hops, boostTime, hoverTime, waterDistance, fans } : car.kind === 'lightcycle' ? { neonCharge } : {});
    return true;
  };
  const search = (ox, oz, rings, step) => {
    for (let ring = 0; ring < rings; ring++) for (let i = 0; i < (ring ? 12 : 1); i++) {
      if (place(ox + Math.cos(i * Math.PI / 6) * ring * step, oz + Math.sin(i * Math.PI / 6) * ring * step)) return true;
    }
    return false;
  };
  if (search(origin.x, origin.z, 14, 3)) return true;
  // Far out on an inland sea (no road nearby): step radially to the nearest dry shore.
  const lake = world.lakeAt?.(car.x, car.z);
  if (lake) {
    let dx = car.x - lake.x, dz = car.z - lake.z, d = Math.hypot(dx, dz);
    if (d < 1) { dx = 1; dz = 0; d = 1; }
    const ux = dx / d, uz = dz / d;
    for (let step = 0; step < 120; step++) {
      const sx = car.x + ux * step * 16, sz = car.z + uz * step * 16;
      if (lakeRadius(lake, sx, sz) >= 1.08 && search(sx, sz, 10, 4)) return true;
    }
  }
  return false;
}
