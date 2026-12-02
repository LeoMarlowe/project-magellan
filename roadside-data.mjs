// Roadside furniture, built in the worker for each near chunk: white marker
// posts with reflectors, guardrails on tight bends and high embankments,
// chevron boards round the outside of the sharpest bends, stop signs on side
// roads (give-way signs at roundabouts) and a fingerpost at each junction.
// Each piece is one of the roadside models (roadside-models.mjs: they reach
// the worker as plain arrays), set down where the road network says, so
// neighbouring chunks agree, and each piece belongs to the chunk it stands
// in. It draws as one vertex-coloured mesh per chunk, in world space, except
// the signs: each is its own small piece (positions from its foot), so a car
// can knock it over. The models' reflective faces shine back in the
// headlights. Guardrails and signs are also obstacles.
import { CHUNK } from './world.mjs?v=review-1';
import { GUARDRAIL_LENGTH } from './roadside-models.mjs?v=field-1';

const TIGHT = 1 / 170, SHARP = 1 / 110; // bend curvature (1/m) for guardrails, and for chevrons too

// models: the roadside models, prepared (roadside-models.mjs, loadRoadsideModels).
export function buildRoadside(world, terrain, cx, cz, models) {
  if (!models) throw new Error('The roadside needs its models (roadside-models.mjs)');
  const x0 = cx * CHUNK, z0 = cz * CHUNK, mine = (x, z) => x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK;
  const parts = () => ({ position: [], normal: [], color: [], retro: [], groundDelta: [] });
  const fixed = parts(), signParts = parts(), signs = [], obstacles = [];
  let out = fixed, origin = [0, 0, 0];
  // Distant terrain is coarser: each piece rides with the ground under its base.
  let delta = 0;
  const rest = (x, z) => { delta = (terrain.coarseHeight ? terrain.coarseHeight(x, z) : terrain.coarseSample(x, z).height) - world.surface(x, z); };
  // A model stood at a point, its front (+z) turned to heading (and its +x
  // to heading's right-hand side): all of it, or only these of its vertices.
  const stamp = (model, px, py, pz, heading, vertices = null) => {
    const s = Math.sin(heading), c = Math.cos(heading), { position: p, normal: n, color: rgb, retro } = model;
    const vertex = i => {
      const x = p[i * 3], z = p[i * 3 + 2], nx = n[i * 3], nz = n[i * 3 + 2];
      out.position.push(px + c * x + s * z - origin[0], py + p[i * 3 + 1] - origin[1], pz - s * x + c * z - origin[2]);
      out.normal.push(c * nx + s * nz, n[i * 3 + 1], -s * nx + c * nz);
      out.color.push(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]); out.retro.push(retro[i]); out.groundDelta.push(delta);
    };
    if (vertices) for (const i of vertices) vertex(i); else for (let i = 0; i < model.count; i++) vertex(i);
  };
  // A sign: its own piece, built by draw(y) in world space and kept relative
  // to its foot, and an obstacle that breaks (falls) when hit.
  const sign = (id, x, z, height, draw) => {
    if (Math.hypot(x, z) < 30) return; // the car starts at a junction: keep its way clear
    const y = world.surface(x, z), start = signParts.position.length / 3;
    rest(x, z); out = signParts; origin = [x, y, z];
    draw(y);
    out = fixed; origin = [0, 0, 0];
    signs.push({ id, x, y, z, start, count: signParts.position.length / 3 - start });
    obstacles.push({ type: 'sign', id, x, z, y, h: height, r: .5 }); // its board, not just its post
  };

  const roads = world.roadsNear(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK);
  for (const road of roads) {
    if (road.ring) continue; // a roundabout's ring: kerbed island, no bend furniture
    const w = road.extra; // set out by the road's own width
    const unit = road.length / (road.count - 1), p = road.points;
    // The stretch of this road that matters here: within 70 m of the chunk.
    let s0 = Infinity, s1 = -Infinity;
    for (let k = 0; k < road.count; k++) {
      const x = p[k * 2], z = p[k * 2 + 1];
      if (x > x0 - 70 && x < x0 + CHUNK + 70 && z > z0 - 70 && z < z0 + CHUNK + 70) { s0 = Math.min(s0, k * unit); s1 = Math.max(s1, k * unit); }
    }
    if (s0 > s1) continue;
    s0 = Math.max(0, s0 - 60); s1 = Math.min(road.length, s1 + 60);
    const [startArm, endArm] = world.roadEnds(road);
    const curveAt = s => { const f = Math.min(s / road.length, 1) * (road.count - 1), k = Math.min(Math.floor(f), road.count - 2); return road.curve[k] + (road.curve[k + 1] - road.curve[k]) * (f - k); };
    const levelAt = s => { const f = Math.min(s / road.length, 1) * (road.count - 1), k = Math.min(Math.floor(f), road.count - 2); return road.level[k] + (road.level[k + 1] - road.level[k]) * (f - k); };
    // Clear of junctions and bridge decks (which have their own railings).
    const open = (s, margin) => s > (startArm ? startArm.setback + margin : 4) && s < road.length - (endArm ? endArm.setback + margin : 4)
      && !road.bridges.some(b => s > (b.i0 - .6) * unit - 2 && s < (b.i1 + .6) * unit + 2);
    // Stands beside this road alone (not on another road).
    const clear = (x, z, gap) => { const here = world.roadAt(x, z); return here.id === road.id && here.od > gap; };

    // Guardrails, 6 m out: on the outside of tight bends, and wherever the
    // ground falls away more than 2.4 m beside the road. Runs under 20 m are
    // dropped, and each runs on 8 m past where it is needed. The rail is the
    // 8 m model end to end, on a grid measured along the road (so every
    // chunk lays the same lengths): a length goes where all of it is wanted,
    // bent to the road's line and laid on the ground under it, its beam's
    // face (+z) toward the road. The chunk its middle stands in draws it;
    // each 2 m of it is an obstacle of the chunk that stretch stands in.
    for (const side of [-1, 1]) {
      const STEP = 2, first = Math.floor(s0 / STEP), last = Math.ceil(s1 / STEP), need = [];
      for (let i = first; i <= last; i++) {
        const s = i * STEP, curve = curveAt(s), out = world.alongRoad(road, s, side * (13 + w));
        need.push(open(s, 10) && ((Math.abs(curve) > TIGHT && Math.sign(curve) === -side) || levelAt(s) - world.groundSurface(out.x, out.z) > 2.4));
      }
      const railed = need.map(() => false);
      for (let i = 0; i < need.length;) {
        if (!need[i]) { i++; continue; }
        let j = i; while (j < need.length && need[j]) j++;
        if ((j - i) * STEP >= 20) for (let k = Math.max(0, i - 4); k < Math.min(need.length, j + 4); k++) railed[k] = open((first + k) * STEP, 4);
        i = j;
      }
      const rail = models.Guardrail_8m, steps = GUARDRAIL_LENGTH / STEP, line = side * (6.1 + w);
      for (let piece = Math.ceil(first * STEP / GUARDRAIL_LENGTH); (piece + 1) * GUARDRAIL_LENGTH <= last * STEP; piece++) {
        const from = piece * GUARDRAIL_LENGTH, at = piece * steps - first;
        let wanted = true;
        for (let j = 0; j <= steps; j++) wanted &&= railed[at + j];
        if (!wanted) continue;
        // The rail's line every 2 m, with the ground under it.
        const posts = Array.from({ length: steps + 1 }, (_, j) => { const p = world.alongRoad(road, from + j * STEP, line); return { x: p.x, z: p.z, y: world.surface(p.x, p.z) }; });
        const stretches = posts.slice(1).map((b, j) => ({ a: posts[j], b, x: (posts[j].x + b.x) / 2, z: (posts[j].z + b.z) / 2 }));
        if (!stretches.every(stretch => clear(stretch.x, stretch.z, 7))) continue;
        const middle = posts[steps / 2];
        if (mine(middle.x, middle.z)) {
          rest(middle.x, middle.z);
          const { position: p, normal: n, color: rgb, retro } = rail, placed = new Map();
          for (let i = 0; i < rail.count; i++) {
            // Along the road from the length's middle (the model's +x runs
            // with the road on this side, against it on the other), and in
            // from the rail's line toward the road by the model's z.
            const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], along = from + GUARDRAIL_LENGTH / 2 + x * side, key = x * 4096 + z;
            const spot = placed.get(key) ?? placed.set(key, world.alongRoad(road, along, line - side * z)).get(key);
            const t = Math.min(steps - 1e-6, Math.max(0, (along - from) / STEP)), j = Math.floor(t), ground = posts[j].y + (posts[j + 1].y - posts[j].y) * (t - j);
            // (A post's foot goes 20 cm into the ground, so it stands in it where the ground dips between the ends.)
            fixed.position.push(spot.x, ground + (y < .02 ? -.2 : y), spot.z);
            const turn = spot.heading - side * Math.PI / 2, s = Math.sin(turn), c = Math.cos(turn), nx = n[i * 3], nz = n[i * 3 + 2];
            fixed.normal.push(c * nx + s * nz, n[i * 3 + 1], -s * nx + c * nz);
            fixed.color.push(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]); fixed.retro.push(retro[i]); fixed.groundDelta.push(delta);
          }
        }
        for (const { a, b, x, z } of stretches) if (mine(x, z)) obstacles.push({ type: 'rail', ax: a.x, az: a.z, bx: b.x, bz: b.z, x, z, y: Math.min(a.y, b.y), h: .8, r: .12 });
      }
    }

    // Chevron boards, 7.6 m out round the outside of the sharpest bends,
    // every 20 m, facing both ways; each board's arrows point into the bend.
    for (let s = Math.ceil(s0 / 20) * 20; s <= s1; s += 20) {
      const curve = curveAt(s);
      if (Math.abs(curve) < SHARP || !open(s, 15)) continue;
      const side = -Math.sign(curve), at = world.alongRoad(road, s, side * (7.6 + w));
      if (!mine(at.x, at.z) || !clear(at.x, at.z, 9)) continue;
      // The board's two sides show the arrows opposite ways, so whoever
      // faces it, from either direction, sees them point into the bend.
      sign(`sign:${road.id}:${s}`, at.x, at.z, 2.1, y => stamp(side > 0 ? models.Chevron_Left : models.Chevron_Right, at.x, y, at.z, at.heading));
    }

    // White marker posts every 42 m on both sides, with a reflector facing
    // each way: whichever way you drive, the posts on your right show amber
    // and those on your left white. None where a guardrail runs.
    for (let s = 21; s < road.length - 21; s += 42) {
      if (s < s0 || s > s1 || road.kind === 'dirt') continue; // (tracks go without)
      for (const side of [-1, 1]) {
        const at = world.alongRoad(road, s, side * (6.4 + w));
        if (!mine(at.x, at.z) || world.roadAt(at.x, at.z).d < 5.8 || obstacles.some(o => o.type === 'rail' && Math.hypot(o.x - at.x, o.z - at.z) < 4)) continue;
        rest(at.x, at.z);
        // (Its front looks up the road, so those driving up the road see its back.)
        stamp(side > 0 ? models.Marker_Amber : models.Marker_White, at.x, world.surface(at.x, at.z), at.z, at.heading);
      }
    }
  }

  // At each junction: a stop sign beside every side road's stop line (lanes
  // included), on its incoming lane's right, and one fingerpost on the
  // widest corner with a board pointing up each road.
  const seen = new Set(), placed = [];
  for (const road of roads) for (const id of road.id.split('>')) {
    if (seen.has(id)) continue; seen.add(id);
    const junction = world.junctionAt(id);
    if (!junction || junction.arms.length < 3) continue;
    for (const arm of junction.arms) {
      if (arm.main) continue;
      const s = arm.start ? arm.setback + 1.5 : arm.e.length - arm.setback - 1.5, at = world.alongRoad(arm.e, s, (arm.start ? 1 : -1) * (6.7 + arm.e.extra));
      // One sign per corner, where two arms share a corridor.
      if (!mine(at.x, at.z) || placed.some(([x, z]) => Math.hypot(x - at.x, z - at.z) < 4)) continue;
      placed.push([at.x, at.z]);
      // It faces the cars coming toward the junction: a give-way triangle
      // at a roundabout, a stop sign otherwise.
      sign(`sign:${arm.e.id}:${arm.start ? 'start' : 'end'}`, at.x, at.z, 3.1, y => stamp(arm.ring ? models.Sign_Give_Way : models.Sign_Stop, at.x, y, at.z, arm.start ? at.heading : at.heading + Math.PI));
    }
    // A fingerpost (not at a lane's T junction), in the widest gap between neighbouring roads.
    if (junction.tee) continue;
    const angles = junction.arms.map(a => Math.atan2(a.dx, a.dz)).sort((a, b) => a - b);
    let gap = -1, mid = 0;
    for (let k = 0; k < angles.length; k++) {
      const a = angles[k], b = k + 1 < angles.length ? angles[k + 1] : angles[0] + Math.PI * 2;
      if (b - a > gap) { gap = b - a; mid = (a + b) / 2; }
    }
    // (At a roundabout it stands in the middle of the island.)
    const out = 13 + Math.max(...junction.arms.map(arm => arm.e.extra)), x = junction.ring ? junction.x : junction.x + Math.sin(mid) * out, z = junction.ring ? junction.z : junction.z + Math.cos(mid) * out;
    if (!mine(x, z) || (!junction.ring && world.roadAt(x, z).d < 7)) continue;
    // The post, and a finger turned to point up each road (the first four), the first road's highest.
    sign(`sign:${junction.id}`, x, z, 3.3, y => {
      const post = models.Junction_Fingerpost;
      stamp(post, x, y, z, 0, post.parts.post);
      junction.arms.slice(0, post.parts.fingers.length).forEach((arm, k) => stamp(post, x, y, z, Math.atan2(arm.dx, arm.dz) - post.parts.fingers[k].angle, post.parts.fingers[k].vertices));
    });
  }

  const arrays = p => ({ position: new Float32Array(p.position), normal: new Float32Array(p.normal), color: new Float32Array(p.color), retro: new Float32Array(p.retro), groundDelta: new Float32Array(p.groundDelta) });
  return { mesh: fixed.position.length ? arrays(fixed) : null, signs: signs.length ? { ...arrays(signParts), list: signs } : null, obstacles };
}
