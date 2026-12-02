import * as THREE from 'three';
import { createTransformation, poseRoadsterWing, thrusterNozzles } from './vehicle-model.mjs?v=review-1';
import { createThrusterPlumes } from './thrusters.mjs?v=roadster-1';
import { createCycleTrail, TRAIL_LIFE } from './cycle-trail.mjs?v=realism-1';

// The garage's showroom: a car on a turntable in a dark studio, drawn by the
// game's renderer in place of the world while the garage is open. Each car is
// a clone of the game's model (sharing its geometry and materials) with a pose
// of its own, so the garage can unfold the ATLAS's wings and boat hull, fire
// the Roadster's thrusters, or ride the Light Cycle in place with its boosted
// wall of light behind it, without touching the car you drive.
const FOV = 26, ELEVATION = .2; // camera: vertical degrees, radians above the horizon
const FORM_RATE = 1 / 1.4; // a form or thruster preview takes 1.4 s
const SPIN = .28, IDLE = 2.5; // rad/s of auto-turn, resuming this long after a drag
const RIDE = { travel: 6, speed: 30, rate: 2.5, fade: 3, pullBack: .35 }; // the bike's ride: m/s the ribbon slides back, the speed it's written at, how fast that comes on, how much faster it ages once off, and how far the camera backs off
const RING = { roadster: '#ff3b2f', lightcycle: '#71e6ff' }; // the turntable's ring, where it isn't the studio's

// Colours as written to the screen (the studio shaders aren't tone mapped),
// for the usual dark green studio and for synthwave's: indigo, with a neon
// grid on the floor.
const STUDIO = {
  plain: { horizon: [.165, .215, .2], top: [.055, .085, .078], pool: [.25, .3, .28], grid: [0, 0, 0], ring: '#e9c98a', sky: '#e4efed', ground: '#3b3a2e', rim: '#a8cad6' },
  synthwave: { horizon: [.2, .05, .32], top: [.045, .012, .12], pool: [.16, .05, .28], grid: [1, .17, .84], ring: '#ff4fb8', sky: '#d2b8ff', ground: '#2a0d4a', rim: '#5ff0ff' },
};
const studio = {
  vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
};
const look = { uHorizon: { value: new THREE.Vector3(...STUDIO.plain.horizon) }, uTop: { value: new THREE.Vector3(...STUDIO.plain.top) }, uPoolColor: { value: new THREE.Vector3(...STUDIO.plain.pool) }, uGrid: { value: new THREE.Vector3() } };
const backdropMaterial = new THREE.ShaderMaterial({
  ...studio, side: THREE.BackSide, depthWrite: false, uniforms: look,
  fragmentShader: `uniform vec3 uHorizon, uTop; varying vec3 vWorld;
    void main(){ float up = normalize(vWorld).y;
      gl_FragColor = vec4(mix(uHorizon, uTop, smoothstep(0., .55, up)), 1.); }`,
});
// The floor fades from a lit pool under the car into the backdrop's horizon;
// a grid of 1.5 m squares (black: none) glows on it near the car.
const floorMaterial = new THREE.ShaderMaterial({
  ...studio, uniforms: { ...look, uPool: { value: 6 } },
  fragmentShader: `uniform float uPool; uniform vec3 uHorizon, uPoolColor, uGrid; varying vec3 vWorld;
    void main(){ float d = length(vWorld.xz) / uPool;
      vec3 c = mix(uPoolColor, uHorizon, smoothstep(.15, 1.6, d));
      vec2 g = vWorld.xz / 1.5, w = fwidth(g), l = 1. - smoothstep(vec2(0.), w * 1.5, abs(fract(g - .5) - .5));
      c = mix(c, uGrid, max(l.x, l.y) * (1. - smoothstep(.25, .8, max(w.x, w.y))) * (1. - smoothstep(.5, 2.2, d)) * .8 * step(.01, uGrid.r + uGrid.g + uGrid.b));
      gl_FragColor = vec4(c, 1.); }`,
});

// Soft dark patches where the bike's thin, round tyres meet the floor. The key
// light throws their shadow away from that point, so without these the bike
// seems to hover. (Radius 1, scaled per patch.)
const contactPatch = opacity => new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uOpacity: { value: opacity } },
  vertexShader: `varying vec2 vAt; void main(){ vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform float uOpacity; varying vec2 vAt; void main(){ float fade = 1. - min(1., length(vAt)); gl_FragColor = vec4(0., 0., 0., uOpacity * fade * fade); }`,
}));

export function createShowroom() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, .1, 400);
  const backdrop = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), backdropMaterial); backdrop.renderOrder = -2;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(140, 64).rotateX(-Math.PI / 2), floorMaterial); floor.renderOrder = -1;
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(14, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .5 }));
  shadow.receiveShadow = true; shadow.position.y = .002;
  const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.012, 128).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e9c98a', transparent: true, opacity: .45, depthWrite: false }));
  ring.position.y = .004;
  const key = new THREE.DirectionalLight('#fff0d2', 2.6); key.position.set(-6, 11, 7); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
  key.shadow.mapSize.setScalar(2048); key.shadow.bias = -.0002; key.shadow.normalBias = .02; key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight('#a8cad6', 1.3); rim.position.set(5, 4, -9);
  const fill = new THREE.HemisphereLight('#e4efed', '#3b3a2e', 1.1);
  scene.add(backdrop, floor, shadow, ring, fill, key, rim);
  let palette = STUDIO.plain;
  const turntable = new THREE.Group(); scene.add(turntable);

  const stands = new Map();
  let stand = null, angle = .7, spin = 0, idle = IDLE, arrive = 0, time = 0;
  const target = new THREE.Vector3(), framing = { radius: 3, y: 1 }, box = new THREE.Box3(), size = new THREE.Vector3();
  // The model's extent in its own frame, as drawn now (bounding boxes, not vertices).
  function measure(model) {
    const turn = turntable.rotation.y; turntable.rotation.y = 0; model.position.y = 0;
    model.updateMatrixWorld(true); box.makeEmpty();
    model.traverseVisible(o => { if (o.isMesh && !o.name.startsWith('Plume_')) box.expandByObject(o); });
    turntable.rotation.y = turn;
    return { min: box.min.y, radius: box.getSize(size).length() / 2, y: box.getCenter(size).y - box.min.y };
  }
  function makeStand(asset) {
    const model = asset.model.clone(), dropped = [];
    // Leave the game's plumes and vehicle-only shadow marks with the game's model.
    model.traverse(o => { delete o.userData.vehicle; if (o.name.startsWith('Plume_')) dropped.push(o); });
    for (const o of dropped) o.removeFromParent();
    const body = model.getObjectByName('Body');
    body.position.y = 0; body.rotation.set(0, 0, 0);
    // As if parked. Measured turned, a wheel's bounding box reaches below the
    // tyre (up to 25 cm on the bike's), which would stand the model above the floor.
    model.traverse(o => { if (/^Wheel_F/.test(o.name)) o.rotation.y = 0; if (/^Spinner_/.test(o.name)) o.rotation.x = 0; });
    const atlas = asset.kind === 'atlas';
    const s = { kind: asset.kind, model, preview: null, lift: 0, bank: 0, power: { rear: 0, lift: 0 }, wing: model.getObjectByName('Rear_Wing'), propeller: model.getObjectByName('Propeller'), propellerAngle: 0, forms: {} };
    if (atlas) for (const [name, clip] of [['boat', 'Transform_To_Boat'], ['plane', 'Transform_To_Plane']]) s.forms[name] = { rig: createTransformation(model, asset.clips, clip), progress: 0 };
    // The bike's wheels become its jet: the intake and the exhaust turn in the plane form.
    if (asset.kind === 'lightcycle') { s.forms.plane = { rig: createTransformation(model, asset.clips, 'Transform_To_Plane'), progress: 0 }; s.fans = ['Spinner_Front', 'Spinner_Rear'].map(name => model.getObjectByName(name)); s.turbine = model.getObjectByName('Flight_Tail')?.children.find(part => /^Flight_Tail__Machined/.test(part.name)); }
    if (s.wing) {
      s.airBrake = 0;
      poseRoadsterWing(s.wing, 0);
      model.getObjectByName('Lamp_Shutters').rotation.x = 0;
    }
    for (const form of Object.values(s.forms)) form.rig.update(0);
    s.plumes = asset.kind === 'roadster' ? createThrusterPlumes(thrusterNozzles(model)) : null;
    s.plumes?.update({}, 1, 0);
    // Framing for each form, measured once: the camera eases between them.
    s.base = measure(model);
    for (const [name, form] of Object.entries(s.forms)) { form.rig.update(1); form.frame = measure(model); form.rig.update(0); }
    model.position.y = -s.base.min;
    if (asset.kind === 'lightcycle') {
      const under = contactPatch(.55); under.scale.set(.5, 1, 2.4); under.position.y = s.base.min + .005;
      model.add(under); s.patches = [under];
      for (const name of ['Wheel_Front', 'Wheel_Rear']) {
        const patch = contactPatch(.9), wheel = model.getObjectByName(name).getWorldPosition(new THREE.Vector3());
        patch.scale.set(.26, 1, .8); patch.position.set(wheel.x, s.base.min + .006, wheel.z + (model.position.z || 0));
        model.add(patch); s.patches.push(patch);
      }
    }
    if (asset.kind === 'lightcycle') {
      s.ride = { trail: createCycleTrail(turntable), emitter: model.getObjectByName('Trail_Emitter').getWorldPosition(new THREE.Vector3()), power: 0, travel: 0, off: TRAIL_LIFE, top: new THREE.Vector3(), base: new THREE.Vector3(), wheels: [] };
      model.traverse(o => { if (/^Spinner_/.test(o.name)) s.ride.wheels.push(o); });
    }
    return s;
  }
  // The bike rides in place: the ribbon is written ahead of the turntable's
  // centre and slid back as far, so it stays behind the bike however it turns.
  function ride(s, dt, pixels) {
    const r = s.ride, on = s.preview === 'boost';
    r.power += ((on ? 1 : 0) - r.power) * (1 - Math.exp(-dt * RIDE.rate));
    r.off = on ? 0 : r.off + dt * RIDE.fade;
    if (r.off >= TRAIL_LIFE) { // run out
      if (r.travel) { r.trail.clear(); r.travel = r.power = 0; r.trail.mesh.position.z = 0; }
      return;
    }
    r.travel += r.power * RIDE.travel * dt;
    r.trail.mesh.position.z = -r.travel;
    r.top.copy(r.emitter); r.top.z += r.travel;
    r.base.copy(r.top); r.base.y = .03;
    r.trail.update(on ? dt : dt * RIDE.fade, { top: r.top, base: r.base, heading: 0, speed: on ? r.power * RIDE.speed : 0, boost: on, pixels, groundAt: () => 0, daylight: 0 });
    for (const wheel of r.wheels) wheel.rotation.x += r.power * RIDE.speed / .6 * dt;
  }
  function show(asset) {
    if (!stands.has(asset.kind)) stands.set(asset.kind, makeStand(asset));
    if (stand) turntable.remove(stand.model, stand.ride?.trail.mesh);
    stand = stands.get(asset.kind); turntable.add(stand.model);
    if (stand.ride) turntable.add(stand.ride.trail.mesh);
    ring.material.color.set(RING[asset.kind] ?? palette.ring);
    arrive = 1;
    return stand;
  }
  // Toggle a feature preview (see PREVIEWS in vehicle-specs.mjs); null for none.
  function preview(key) { if (stand) stand.preview = stand.preview === key ? null : key; return stand?.preview ?? null; }
  function update(dt, pixels) {
    time += dt;
    idle += dt;
    if (idle > IDLE) spin += (SPIN - spin) * (1 - Math.exp(-dt * 1.5));
    else spin *= Math.exp(-dt * 3); // a drag's flick, slowing
    angle += spin * dt; turntable.rotation.y = angle;
    if (!stand) return;
    const s = stand, step = dt * FORM_RATE, toward = (value, goal) => value + Math.max(-step, Math.min(step, goal - value));
    let lift = 0;
    for (const [name, form] of Object.entries(s.forms)) {
      const goal = s.preview === name ? 1 : 0;
      // Only one form at a time: the other folds away first.
      const other = Object.entries(s.forms).some(([n, f]) => n !== name && f.progress > 0);
      if (goal === 0 || !other) form.progress = toward(form.progress, goal);
      form.rig.update(form.progress);
    }
    if (s.forms.plane) {
      const p = s.forms.plane.progress, eased = p * p * (3 - 2 * p);
      lift = eased * (1.6 + Math.sin(time * 1.3) * .12); s.bank = eased * Math.sin(time * .7) * .12;
      s.propellerAngle += dt * eased * 30;
      if (s.propeller) s.propeller.rotation.z = s.propellerAngle;
      if (s.fans) for (const fan of s.fans) fan.rotation.x = s.propellerAngle;
      if (s.turbine) s.turbine.rotation.z = s.propellerAngle * .8; // the exhaust blades, slow enough to see
    }
    if (s.plumes) {
      const hover = s.preview === 'hover';
      s.power.rear = toward(s.power.rear, s.preview === 'boost' ? 1 : 0);
      s.lift += ((hover ? 1 : 0) - s.lift) * (1 - Math.exp(-dt * 2.4));
      lift = s.lift * (1.25 + Math.sin(time * 1.8) * .07);
      s.plumes.update({ rear: s.power.rear, lift: hover ? .55 + Math.sin(time * 9) * .05 : 0 }, dt, time);
      s.airBrake += ((s.preview === 'wing' ? 1 : 0) - s.airBrake) * (1 - Math.exp(-dt * 5));
      poseRoadsterWing(s.wing, s.airBrake, Math.max(s.lift, s.power.rear));
    }
    if (s.ride) ride(s, dt, pixels);
    arrive *= Math.exp(-dt * 7);
    s.model.position.y = -s.base.min + lift; s.model.rotation.z = s.bank;
    // The tyres' contact patches belong to the floor: as the plane form lifts
    // off they fade away, rather than rising with it as a dark bar in the air.
    if (s.patches) {
      const aloft = s.forms.plane?.progress ?? 0, shown = 1 - Math.min(1, aloft * 5);
      for (const patch of s.patches) {
        patch.visible = shown > 0; patch.material.uniforms.uOpacity.value = (patch.userData.opacity ??= patch.material.uniforms.uOpacity.value) * shown;
        patch.position.y = (patch.userData.floor ??= patch.position.y) - lift; // and stay on the floor while they do
        patch.rotation.z = -s.bank;
      }
    }
    s.model.scale.setScalar(1 - arrive * .08);
    shadow.material.opacity = .5 / (1 + lift * .6);
    // The camera eases toward the frame of the form being shown.
    let goal = s.base;
    for (const form of Object.values(s.forms)) if (form.progress > 0) goal = { radius: s.base.radius + (form.frame.radius - s.base.radius) * form.progress, y: s.base.y + (form.frame.y - s.base.y) * form.progress };
    if (s.ride && s.ride.power > 0) goal = { radius: goal.radius * (1 + s.ride.power * RIDE.pullBack), y: goal.y }; // back a little, to see more of the wall
    const ease = 1 - Math.exp(-dt * 4);
    framing.radius += (goal.radius - framing.radius) * ease; framing.y += (goal.y + lift - framing.y) * ease;
    ring.scale.setScalar(s.base.radius * .92);
    floorMaterial.uniforms.uPool.value = s.base.radius * 2.2;
  }
  // view: the screen's size (and its height in device pixels), and area the
  // part of it left for the car (in CSS pixels: left, top, right, bottom). The
  // car is centred and fitted there.
  function render(draw, dt, view, area) {
    update(dt, view.pixels);
    const width = Math.max(1, view.width), height = Math.max(1, view.height), areaWidth = Math.max(1, area.right - area.left), areaHeight = Math.max(1, area.bottom - area.top);
    camera.aspect = width / height;
    camera.setViewOffset(width, height, width / 2 - (area.left + area.right) / 2, height / 2 - (area.top + area.bottom) / 2, width, height);
    // Fit the car's bounding sphere in that area, both ways.
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2)), half = Math.atan(tan * Math.min(areaWidth, areaHeight) / height);
    const distance = framing.radius / Math.sin(half) * 1.2;
    target.set(0, framing.y * .85, 0);
    camera.position.set(0, target.y + Math.sin(ELEVATION) * distance, Math.cos(ELEVATION) * distance);
    camera.lookAt(target); camera.updateProjectionMatrix();
    draw(scene, camera);
  }
  // Synthwave's studio in place of the usual one (on or off).
  function setSynthwave(on) {
    palette = on ? STUDIO.synthwave : STUDIO.plain;
    look.uHorizon.value.set(...palette.horizon); look.uTop.value.set(...palette.top); look.uPoolColor.value.set(...palette.pool); look.uGrid.value.set(...palette.grid);
    fill.color.set(palette.sky); fill.groundColor.set(palette.ground); rim.color.set(palette.rim);
    ring.material.color.set(RING[stand?.kind] ?? palette.ring);
  }
  return {
    show, preview, render, setSynthwave,
    get kind() { return stand?.kind ?? null; },
    get previewing() { return stand?.preview ?? null; },
    get trail() { return stand?.ride?.trail ?? null; }, // what the tests look at
    // Dragging turns the car; a flick keeps it turning for a moment.
    drag(dx, dt) { idle = 0; const turn = dx * .009; angle += turn; spin = dt > 0 ? Math.max(-6, Math.min(6, turn / dt)) : spin; },
  };
}
