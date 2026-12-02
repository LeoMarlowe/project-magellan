import { createCycleTrail, createWaterSpray } from './cycle-trail.mjs?v=realism-1';
import { skimWorld, CYCLE_MAX_LEAN } from './cycle-motion.mjs?v=review-1';
import { createTerrain } from './terrain.mjs?v=review-1';
import { createWater } from './water.mjs?v=review-1';
import { FAR_SIZE, FAR_VIEW, NEAR_VIEW, ULTRA_SIZE, ULTRA_VIEW, ULTRA_BLEND_START, ULTRA_BLEND_END, farIndices, farCoverage, ultraIndices, ultraCoverage } from './streaming-layout.mjs?v=review-1';
import { loadVehicleModel, poseRoadsterWing, VEHICLE_NAMES } from './vehicle-model.mjs?v=review-1';
import { createShowroom } from './garage.mjs?v=review-1';
import { vehicleOrder, vehicleForTheme, VEHICLE_SPECS, PREVIEWS } from './vehicle-specs.mjs?v=flight-2';
import { createProfiler } from './profiling.mjs?v=timing-1';
import { createDebris } from './debris.mjs?v=review-1';
import { createDust } from './dust.mjs?v=review-1';
import { createThrusterPlumes, createVapour } from './thrusters.mjs?v=roadster-1';
import { ROADSTER, hoverWorld } from './roadster-motion.mjs?v=review-1';
import { createVehiclePresentation } from './vehicle-presentation.mjs?v=flight-2';
import { followTarget, followValue } from './camera-motion.mjs?v=review-1';
import { createTreeBreakage } from './tree-breakage.mjs?v=realism-1';
import { loadNatureLibrary, palmMaterial } from './nature-models.mjs?v=review-1';
import { keepCoverage } from './sakura-model.mjs?v=review-1';
import { createBreakAudio } from './break-audio.mjs?v=review-1';
import { createVehicleAudio } from './vehicle-audio.mjs?v=review-1';
import { createMusic, volumeGain } from './music.mjs?v=review-1';
import { installSunShadowFade, separateVehicleShadow } from './shadow-fade.mjs?v=review-1';
import { createGrass } from './grass.mjs?v=review-1';
import { createPerfMeter, createGpuTimer } from './perf-meter.mjs?v=perf-2';
import { QUALITY_PRESETS, qualityLevels, presetLevel, autoStartLevel, createAutoQuality } from './quality.mjs?v=blur-1';
import { controlAxis, steerAxis } from './controls.mjs?v=slider-1';
import { readTilt, tiltAxes } from './tilt.mjs?v=tilt-1';
import { toggleFlight, flightAxes, TAKEOFF_SPEED, STALL_SPEED } from './flight-motion.mjs?v=review-1';
import { toggleCycleFlight, CYCLE_LAUNCH_SPEED, CYCLE_STALL_SPEED } from './cycle-flight.mjs?v=review-1';
import { createClouds } from './clouds.mjs?v=review-1';
import { weatherAt, regionWeights } from './weather.mjs?v=review-1';
import { createSky, installAerialHaze } from './sky.mjs?v=review-1';
import { SYNTHWAVE, GRID_CELL, GRID_LINE, SYNTH_GRID_GLSL, synthwaveLight } from './synthwave.mjs?v=synth-1';
import { daylight, advanceClock, clockLabel, startHour } from './daylight.mjs?v=realism-1';
import { createWeatherEffects, toneMappedHorizon } from './weather-effects.mjs?v=review-1';
import { createLightning, createThunder } from './storm.mjs?v=review-1';
import { createPetals, TREES as PETAL_TREES } from './petals.mjs?v=review-1';
import * as THREE from 'three';
import { CHUNK, GRID, ROAD_HALF, FIXED_DT, featurePoint, clamp, mix, smoothstep, hash, createWorld, createVehicle, stepVehicle, recoverVehicle, groundAt, VARIANT, SAKURA_HEIGHT } from './world.mjs?v=review-1';
import { SNOW_LINE } from './landforms.mjs?v=climate-1';
import { ROAD_MAP } from './roads.mjs?v=review-1';
import { buildLandmark, cloneOwnedGeometry, landmarkStandinSteps, landmarkSwapDistance } from './scenery.mjs?v=review-1';
import { createMotionBlur } from './motion-blur.mjs?v=blur-4';
import { createSixteenBit, pixelGrid } from './sixteen-bit.mjs?v=16bit-1';

const $ = id => document.getElementById(id);
const coarse = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
// A phone (not a tablet) is held sideways to play: its short side is under 600 px.
const phone = coarse && Math.min(screen.width, screen.height) < 600;
const landscape = matchMedia('(orientation: landscape)');
const upright = () => phone && !landscape.matches;
const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;
const testMode = ['drive', 'ramp', 'twist', 'smash', 'tree-smash', 'sakura-smash', 'browser', 'water', 'boat', 'fly', 'sea'].includes(new URLSearchParams(location.search).get('test'));
const profiler = createProfiler(testMode);
const bootStarted = performance.now();
if (coarse) document.body.classList.add('touch');
const seedFromUrl = Number(new URLSearchParams(location.search).get('seed'));
const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000;
let seed = Number.isSafeInteger(seedFromUrl) && seedFromUrl > 0 ? seedFromUrl % 2147483647 || 1 : freshSeed();
// The modes (the menu's mode buttons): the everyday world, synthwave's neon
// sunset, and the everyday world as a 16-bit console would run it. Synth remembers
// its own vehicle; the other two share one.
const THEMES = ['normal', 'synthwave', '16bit'];
const vehicleParam = new URLSearchParams(location.search).get('vehicle');
let startTheme = new URLSearchParams(location.search).get('theme'), savedVehicles = {};
if (!testMode) try { savedVehicles = JSON.parse(localStorage.getItem('endless-drive-settings') || '{}') || {}; } catch {}
startTheme ??= savedVehicles.theme;
if (!THEMES.includes(startTheme)) startTheme = 'normal';
const startSynth = startTheme === 'synthwave';
let vehicleKind = vehicleForTheme(vehicleParam ?? (startSynth ? savedVehicles.synthVehicle : savedVehicles.vehicle), startSynth);
let world = createWorld(seed);
world.setSynthwave(startSynth);
let vehicle = createVehicle(world, 0, 0, world.startHeading, vehicleKind);
if (['water', 'boat'].includes(new URLSearchParams(location.search).get('test'))) {
  const lake = world.starterLake, afloat = new URLSearchParams(location.search).get('test') === 'boat';
  vehicle = createVehicle(world, lake.x, afloat ? lake.z : lake.z - lake.rz * 1.12, 0, vehicleKind);
}
// Reproducible launch position used by the browser integration harness.
if (new URLSearchParams(location.search).get('test') === 'ramp') {
  const p = featurePoint(world.starterRamp, 0, -35);
  vehicle = createVehicle(world, p.x, p.z, world.starterRamp.heading, vehicleKind);
}
if (new URLSearchParams(location.search).get('test') === 'twist') {
  const p = featurePoint(world.twistRamp, 0, -35);
  vehicle = createVehicle(world, p.x, p.z, world.twistRamp.heading, vehicleKind);
}
if (new URLSearchParams(location.search).get('test') === 'smash') {
  const prop = world.props(0, 0).find(p => ['cactus', 'tree', 'boulder'].includes(p.type));
  if (prop) vehicle = createVehicle(world, prop.x, prop.z - 32, 0, vehicleKind);
}
// Preview flight directly: already airborne above the spawn road.
if (new URLSearchParams(location.search).get('test') === 'fly') {
  Object.assign(vehicle, { flightMode: true, flight: 1, flying: true, airspeed: 50, climb: 0, grounded: false, vz: 50, speed: 50 });
  vehicle.y += 120;
}
// Preview the starter inland sea from the air, approaching its coast.
if (new URLSearchParams(location.search).get('test') === 'sea') {
  const sea = world.starterSea, heading = Math.atan2(sea.x, sea.z), back = Math.max(sea.rx, sea.rz) * 1.3 + 500;
  vehicle = createVehicle(world, sea.x - Math.sin(heading) * back, sea.z - Math.cos(heading) * back, heading, vehicleKind);
  Object.assign(vehicle, { flightMode: true, flight: 1, flying: true, airspeed: 50, climb: 0, grounded: false, vx: Math.sin(heading) * 50, vz: Math.cos(heading) * 50, speed: 50 });
  vehicle.y += 140;
}
if (new URLSearchParams(location.search).get('test') === 'tree-smash') {
  const prop = world.props(-1, -1).find(p => p.type === 'tree');
  if (prop) vehicle = createVehicle(world, prop.x, prop.z - 32, 0, vehicleKind);
}
// A real-car impact check: the cherry nearest the start (they grow along the
// shores), approached from 32 m up its bank, away from the water.
const sakuraImpactTarget = new URLSearchParams(location.search).get('test') === 'sakura-smash' ? (() => {
  let best = null;
  for (let cx = -6; cx <= 6; cx++) for (let cz = -6; cz <= 6; cz++) for (const p of world.props(cx, cz)) {
    if (p.type === 'tree' && p.variant === VARIANT.tree.sakura && (!best || Math.hypot(p.x, p.z) < Math.hypot(best.x, best.z))) best = p;
  }
  return best;
})() : null;
if (sakuraImpactTarget) {
  const { x, z, gx = 0, gz = 0 } = sakuraImpactTarget, up = Math.hypot(gx, gz) || 1;
  vehicle = createVehicle(world, x + gx / up * 32, z + gz / up * 32, Math.atan2(-gx, -gz), vehicleKind);
}
let contextLost = false; // until the browser restores the graphics context
let running = false, started = false, cameraMode = 0, muted = true, lightsOn = false, lightsChosen = false, bestDistance = 0;
// Sound is on unless you've muted it (M or the speaker button); test modes stay silent.
if (!testMode) try { muted = localStorage.getItem('endless-drive-muted') === '1'; bestDistance = Number(JSON.parse(localStorage.getItem('endless-drive-records') || '{}').distance) || 0; } catch {}
const input = {}, keyStates = new Set(), touchStates = new Map();
// Graphics and touch preferences. Tests use fixed, device-appropriate settings
// unless ?quality= is given, so slow software rendering never changes a level.
const settings = { quality: 'auto', sensitivity: 1, autoLevel: null, musicVolume: 1, sfxVolume: 1 };
if (!testMode) try { Object.assign(settings, JSON.parse(localStorage.getItem('endless-drive-settings') || '{}') || {}); } catch {}
settings.vehicle = vehicleForTheme(startSynth ? settings.vehicle : vehicleKind, false);
settings.synthVehicle = vehicleForTheme(startSynth ? vehicleKind : settings.synthVehicle, true);
const qualityParam = new URLSearchParams(location.search).get('quality');
if (QUALITY_PRESETS.includes(qualityParam)) settings.quality = qualityParam;
else if (testMode) settings.quality = coarse ? 'medium' : 'high';
if (!QUALITY_PRESETS.includes(settings.quality)) settings.quality = 'auto';
settings.sensitivity = clamp(Number(settings.sensitivity) || 1, .5, 1.5);
for (const key of ['musicVolume', 'sfxVolume']) settings[key] = clamp(Number.isFinite(Number(settings[key])) ? Number(settings[key]) : 1, 0, 1);
settings.tilt = coarse && settings.tilt === true;
// Motion blur: off on every device unless you turn it on in Settings (or a
// link does, with ?blur=1). It used to default to on, and every save stored
// that, so a saved "on" counts only if the player chose it.
const blurParam = new URLSearchParams(location.search).get('blur');
if (blurParam !== null) settings.motionBlur = blurParam === '1';
else settings.motionBlur = !testMode && settings.motionBlur === true && settings.motionBlurChosen === true;
// Flight always starts on the full controls; T switches for this visit only
// (an older build remembered simple controls).
delete settings.simpleFlight;
let simpleFlight = false;
// Settings → FPS meter: a frame-rate and frame-time overlay for debugging.
const perfMeter = createPerfMeter(document.body);
perfMeter.setVisible(Boolean(settings.perfMeter));
const saveSettings = () => { if (!testMode) try { localStorage.setItem('endless-drive-settings', JSON.stringify(settings)); } catch {} };
const levels = qualityLevels(coarse);
let auto = null, qualityLevel = 0;
// Where a link turned motion blur on (?blur=1), Auto's first step down is to
// drop it (about 1 ms of GPU a frame at High, more on large screens), before
// resolution or shadows. It stays off for this visit. Blur you turned on
// yourself in Settings is never dropped.
let blurShed = false;
function shedBlur() {
  if (blurShed || !settings.motionBlur || settings.motionBlurChosen) return false;
  blurShed = true; syncSettings(); return true;
}
function startQuality() {
  const saved = Number.isInteger(settings.autoLevel) && settings.autoLevel >= 0 && settings.autoLevel < levels.length ? settings.autoLevel : null;
  auto = settings.quality === 'auto' ? createAutoQuality({ start: saved ?? autoStartLevel(coarse), max: levels.length - 1, shed: shedBlur }) : null;
  return auto ? auto.level : presetLevel(settings.quality);
}
qualityLevel = startQuality();
const keyMap = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'jump', ShiftLeft: 'brake', ShiftRight: 'brake', KeyQ: 'yawLeft', KeyE: 'yawRight' };
// In the air the same keys fly on three axes. W/S throttle; ↑/↓ pitch like a
// flight stick (↓ pulls the nose up), with Space/Shift as climb/dive; A/D or
// ←/→ roll; Q/E yaw. Touch: ↑↓ throttle, the flight ring pitches and rolls.
const flightKeys = {
  throttleUp: ['KeyW'], throttleDown: ['KeyS'], pitchUp: ['Space', 'ArrowDown'], pitchDown: ['ShiftLeft', 'ShiftRight', 'ArrowUp'],
  rollLeft: ['KeyA', 'ArrowLeft'], rollRight: ['KeyD', 'ArrowRight'], yawLeft: ['KeyQ'], yawRight: ['KeyE'],
};
const flightTouch = { throttleUp: 'up', throttleDown: 'down', pitchUp: 'jump', pitchDown: 'brake', rollLeft: 'left', rollRight: 'right' };

installSunShadowFade();
installAerialHaze();
// On computers the scene is multisampled in the motion blur's target (see
// motion-blur.mjs), so the screen needn't be; phones draw straight to it.
const renderer = new THREE.WebGLRenderer({ antialias: coarse, powerPreference: 'high-performance' });
const screenMultisampled = renderer.getContext().getContextAttributes().antialias;
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, levels[qualityLevel].pixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute('aria-label', 'Driving world. WASD to drive, Space to jump, Shift to drift, R to recover, Escape to pause.');
$('game').append(renderer.domElement);
// The FPS meter's GPU time, where the browser can measure it.
let gpuTimer = createGpuTimer(renderer.getContext());
const scene = new THREE.Scene();
// Water fades with the same (altitude-dependent) fog distances as terrain.
const fogUniforms = { uFogNear: { value: 350 }, uFogFar: { value: 1450 } }, streamCenterUniform = { value: new THREE.Vector2() };
// The water reflects the same sky and sun the scene is lit by (see the sky
// dome and sun below; the sun keeps a fixed offset from the car).
const waterSystem = createWater(scene, fogUniforms, streamCenterUniform, { sunDirection: new THREE.Vector3(-65, 100, 45), sunColor: '#fff0d2', skyTop: '#729eaf', skyBottom: '#b9cdd0' });
waterSystem.setDetail(qualityLevel > 0);
const distantWater = scene.getObjectByName('Distant water');
const skyColor = new THREE.Color('#b9cdd0');
scene.background = skyColor;
// Fog is applied after tone mapping, the sky before it. This is the sky's
// horizon colour after ACES at the current exposure, so fully fogged terrain
// disappears into the sky instead of leaving a darker band on the skyline.
const FOG_COLOR = new THREE.Color('#c8d1d3');
scene.fog = new THREE.Fog(FOG_COLOR, 350, 1450);
const CAMERA_FAR = 6400, SKY_RADIUS = 6000, STORM_CULL = 360, FAR_REACH = 1500; // m (the sky dome's radius is sky.mjs's; the far tier reaches 1.5 km at least)
const camera = new THREE.PerspectiveCamera(57, innerWidth / innerHeight, .1, CAMERA_FAR);
const motionBlur = createMotionBlur(renderer);
// 16-bit mode (sixteen-bit.mjs): the drive as a 16-bit console would run it.
// The canvas itself is about 224 rows of pixels (fitRenderer), and what such
// a machine never drew is left out, whatever the Graphics setting: no
// shadows, no grass, one water layer, the fewest rain and snow flakes, edges
// unsmoothed, trees and rocks as their simple stand-ins from 60–75 m off
// (swap, of the usual 260–340 m), and the land drawn only out to a fog a few
// hundred metres off (further from the air). setTheme switches it.
const sixteenBit = createSixteenBit(renderer);
const SIXTEEN_BIT = { name: '16-bit', shadow: 0, farShadow: 0, grass: { density: 0, range: 36, fade: 16, blades: 'simple' }, swap: .22, fogNear: 140, fogFar: 380, fogNearAloft: 700, fogFarAloft: 1700 };
let theme = 'normal', themeReady = false; // (ready: once everything applyQuality sets exists, at the end of this file)
// The canvas: the window's size at the graphics level's share of the
// screen's pixels, or 16-bit mode's few big ones (the last column and row may
// reach a little past the window's edge, cut off there).
function fitRenderer() {
  if (theme === '16bit') {
    const grid = pixelGrid(Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)), shown = grid.pixel / devicePixelRatio;
    renderer.setPixelRatio(1); renderer.setSize(grid.columns, grid.rows, false);
    Object.assign(renderer.domElement.style, { width: `${grid.columns * shown}px`, height: `${grid.rows * shown}px` });
    camera.aspect = grid.columns / grid.rows;
  } else {
    renderer.setPixelRatio(Math.min(devicePixelRatio, levels[qualityLevel].pixelRatio)); renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
  }
  camera.updateProjectionMatrix();
}
// The blur's target is drawn exactly as the screen is, except that three.js
// hands over the fog and the clear (sky) colour in linear terms there: give
// them their on-screen values in it too.
for (const color of [scene.fog.color, skyColor]) {
  const getRGB = color.getRGB.bind(color);
  color.getRGB = (target, colorSpace) => getRGB(target, motionBlur.drawing || sixteenBit.drawing ? THREE.SRGBColorSpace : colorSpace);
}
let drawStats = renderer.info.render; // the scene's draw calls and triangles this frame
const hemisphere = new THREE.HemisphereLight('#b4cbe0', '#787257', 1.5);
scene.add(hemisphere);
const sun = new THREE.DirectionalLight('#fff0d2', 2.5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(levels[qualityLevel].shadow);
// It sits as far toward the sun as the wide map's does: at a low sun the hills
// cast too (buildChunk), from hundreds of metres off, and both maps must see them.
// (The depth fade is a share of near to far, sunShadowCoverage: this far keeps it
// 76 m past the target, where crisp shadows run down-sun on the ground.)
const SUN_REACH = 320;
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: SUN_REACH + 130 });
sun.shadow.bias = -.00008; sun.shadow.normalBias = .04;
scene.add(sun, sun.target);
// A second, coarse shadow map for the same sun reaches about 150 m ahead, so
// trees and rocks cast shadows long before the sharp map around the car
// arrives. Its light adds nothing itself; the shader blends the two maps.
const FAR_SHADOW = 110, FAR_SHADOW_AHEAD = 70;
const farSun = new THREE.DirectionalLight('#fff0d2', 0);
Object.assign(farSun.shadow.camera, { left: -FAR_SHADOW, right: FAR_SHADOW, top: FAR_SHADOW, bottom: -FAR_SHADOW, near: 1, far: 700 });
farSun.shadow.bias = -.0004; farSun.shadow.normalBias = .15;
// A third map holds the vehicle alone, in a box 11 m across that moves with
// it: a crisp shadow that doesn't crawl (see shadow-fade.mjs). It's the third
// directional shadow, so it runs only with the far map.
const VEHICLE_SHADOW = 5.5;
const vehicleSun = new THREE.DirectionalLight('#fff0d2', 0);
Object.assign(vehicleSun.shadow.camera, { left: -VEHICLE_SHADOW, right: VEHICLE_SHADOW, top: VEHICLE_SHADOW, bottom: -VEHICLE_SHADOW, near: 1, far: 320 });
vehicleSun.shadow.mapSize.setScalar(1024); vehicleSun.shadow.bias = -.0002; vehicleSun.shadow.normalBias = .02;
const vehicleShadow = separateVehicleShadow(vehicleSun.shadow.camera);
// The wide map is drawn every third frame (or at once if it has to move far,
// as when the camera swings round): it covers what the sharp map doesn't, out
// past 100 m, where shadows barely move between frames.
farSun.shadow.autoUpdate = false;
const farShadowAt = new THREE.Vector3(Infinity, 0, 0);
let farShadowFrames = 0;
function setFarShadow(size) {
  farSun.castShadow = size > 0; farSun.shadow.needsUpdate = true;
  vehicleSun.castShadow = vehicleShadow.active = size > 0;
  if (size && farSun.shadow.mapSize.x !== size) { farSun.shadow.mapSize.setScalar(size); farSun.shadow.map?.dispose(); farSun.shadow.map = null; }
}
setFarShadow(levels[qualityLevel].farShadow);
scene.add(farSun, farSun.target); // after the sun: it must be the second directional shadow
scene.add(vehicleSun, vehicleSun.target); // and this the third
// Toward the key light: the sun by day, the moon by night (set each frame).
const sunDirection = new THREE.Vector3(-65, 100, 45).normalize();
// Shadow maps move only in whole texels across the light's view, so the
// shadow pattern never slides under the scene and edges don't crawl as the car
// moves. The basis is the shadow camera's own (lookAt with +y up); the light
// turns slowly through the day, so it is rebuilt each time.
const lightRight = new THREE.Vector3(), lightUp = new THREE.Vector3(), worldUp = new THREE.Vector3(0, 1, 0);
function snapToTexels(target, span, size) {
  lightRight.crossVectors(worldUp, sunDirection).normalize(); lightUp.crossVectors(sunDirection, lightRight);
  const texel = span / size, x = target.dot(lightRight), y = target.dot(lightUp);
  target.addScaledVector(lightRight, Math.round(x / texel) * texel - x).addScaledVector(lightUp, Math.round(y / texel) * texel - y);
}
// The sky dome follows the time of day (see sky.mjs and daylight.mjs) and
// travels with the camera, so the horizon never runs out.
const sky = createSky(scene);
// Time of day, in hours. Each world starts at its own seeded time of day or
// night (test modes at mid-morning, so their checks run in daylight);
// ?time=18.5 starts at 18:30.
const timeParam = Number(new URLSearchParams(location.search).get('time'));
const fixedTime = testMode || new URLSearchParams(location.search).has('time');
const worldHour = worldSeed => startHour(hash(17, 29, worldSeed + 5501));
const clock = { hours: Number.isFinite(timeParam) && new URLSearchParams(location.search).has('time') ? ((timeParam % 24) + 24) % 24 : testMode ? 10 : worldHour(seed), seconds: 0 };
// Cloud banks at flying height, seeded per world.
const clouds = createClouds(scene, seed), cloudBanks = scene.getObjectByName('Clouds');

// Weather: weather.mjs picks rain, snow, a snowstorm, a sandstorm or clear for the region
// under the car (re-rolled every couple of minutes); here it eases in and out,
// greys the sky, clouds and water (or browns them, in a sandstorm, or turns
// them to a whiteout in a snowstorm), closes in the fog and dims the sun.
// ?weather=rain|snow|snowstorm|sandstorm|clear forces one.
const weatherFx = createWeatherEffects(scene);
weatherFx.setDensity([.35, .6, .8, 1][qualityLevel]);
// Thunderstorms in heavy rain (storm.mjs): lightning, and thunder after it.
const lightning = createLightning(scene), FLASH = new THREE.Color(.8, .8, 1);
// Petals fall from the cherry trees nearest the camera.
const petals = createPetals(scene);
petals.setDensity([.35, .6, .8, 1][qualityLevel]);
let petalCheck = 0;
function blossomNearby() {
  const cx = Math.floor(camera.position.x / CHUNK), cz = Math.floor(camera.position.z / CHUNK), list = [];
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (const p of chunks.get(`${cx + dx},${cz + dz}`)?.props ?? []) {
    if (p.type !== 'tree' || p.variant !== VARIANT.tree.sakura || world.brokenProps.has(p.id)) continue;
    const d = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
    if (d < 160) list.push({ id: p.id, x: p.x, y: p.y - .08, z: p.z, height: p.size * SAKURA_HEIGHT, gx: p.gx ?? 0, gz: p.gz ?? 0, water: p.water, d });
  }
  return list.sort((a, b) => a.d - b.d).slice(0, PETAL_TREES);
}
const forcedWeather = ['clear', 'rain', 'snow', 'snowstorm', 'sandstorm'].includes(new URLSearchParams(location.search).get('weather')) ? new URLSearchParams(location.search).get('weather') : null;
const SKY = {
  clear: { top: new THREE.Color('#729eaf'), bottom: new THREE.Color('#b9cdd0'), cloud: new THREE.Color('#dde5dd') },
  rain: { top: new THREE.Color('#7b858a'), bottom: new THREE.Color('#a3abad'), cloud: new THREE.Color('#8a9296') },
  snow: { top: new THREE.Color('#a4aeb3'), bottom: new THREE.Color('#c9cfd1'), cloud: new THREE.Color('#d2d7d9') },
  sand: { top: new THREE.Color('#ad8a60'), bottom: new THREE.Color('#c29a6a') },
  blizzard: { top: new THREE.Color('#b7c1c8'), bottom: new THREE.Color('#ccd3d8') },
};
// The ground's colour in the fill light, by region, relative to the meadow
// olive the time of day's colours (daylight.mjs) are made for.
const BOUNCE = Object.fromEntries(Object.entries({ meadow: '#747552', woods: '#626a48', desert: '#a68a62', snow: '#c9ced2', frost: '#b4bcc2' }).map(([region, hex]) => {
  const color = new THREE.Color(hex), base = new THREE.Color('#787257');
  return [region, color.setRGB(color.r / base.r, color.g / base.g, color.b / base.b)];
})), bounce = { check: 0, target: new THREE.Color(1, 1, 1), color: new THREE.Color(1, 1, 1) };
// The blowing sand itself, a little deeper than the sky it hides, and the
// blowing snow, brighter than the whiteout it drives through.
const SAND_GRAIN = new THREE.Color('#b78c5c'), SNOW_DRIFT = new THREE.Color('#e6ecf0'), driftColor = new THREE.Color();
const weather = { clouds: .38, clock: 0, check: 0, target: { kind: 'clear', strength: 0, region: 'meadow' }, rain: 0, snow: 0, sand: 0, blizzard: 0, haze: 0, gust: new THREE.Vector3(), lastCamera: new THREE.Vector3(), cameraVelocity: new THREE.Vector3() };
const weatherColor = new THREE.Color(), skyTop = new THREE.Color(), overcast = { top: new THREE.Color(), bottom: new THREE.Color(), cloud: new THREE.Color() }, duststorm = { top: new THREE.Color(), bottom: new THREE.Color() };
const dayColor = new THREE.Color(), cloudTint = new THREE.Color(), surfaceLight = new THREE.Color(), skyPalette = { zenith: new THREE.Color(), horizon: new THREE.Color(), cloudLit: new THREE.Color(), cloudShade: new THREE.Color() };
let dayLight = daylight(clock.hours);
// Shared by the ground and the roadside: how wet the roads are, how much
// fallen snow lies, how far speed calms the road's fine detail, the sky the
// roads mirror when wet, and the car's headlights (xyz, on: w; and their
// aim), which light up road paint and reflectors.
const roadLook = { uWet: { value: 0 }, uSnowCover: { value: 0 }, uCalm: { value: 0 }, uSkyReflection: { value: new THREE.Color() }, uHeadlight: { value: new THREE.Vector4() }, uHeadlightDir: { value: new THREE.Vector3(0, 0, 1) } };
// Synthwave (synthwave.mjs): an endless neon sunset in place of the day, the
// weather and the land's own colours. The menu's Synth mode / Normal mode
// button switches it (or ?theme=synthwave at load, once the garage exists,
// below); setSynthwave switches it at any time.
const synthwave = { on: false };
const synthLook = { uSynth: { value: 0 }, ...Object.fromEntries(['floor', 'road', 'gridLow', 'gridHigh', 'roadEdge', 'roadCentre'].map(name => [`uSw_${name}`, { value: new THREE.Color(SYNTHWAVE[name]) }])) };
const SYNTH_FOG = new THREE.Color(SYNTHWAVE.fog), SYNTH_WATER = [new THREE.Color(SYNTHWAVE.shallow), new THREE.Color(SYNTHWAVE.deep)];
// The far bank as the water mirrors it: woods, desert sand or snow.
const WATER_BANK = { woods: new THREE.Color('#34432c'), sand: new THREE.Color('#a08660'), snow: new THREE.Color('#c3ccd2') }, waterBank = new THREE.Color();
function setSynthwave(on) {
  // Pines and palms are chosen as the land is built: switching once it has
  // begun to be rebuilds it around the car.
  const regrow = on !== synthwave.on && workers.length > 0;
  synthwave.on = on; synthLook.uSynth.value = on ? 1 : 0; world.setSynthwave(on);
  sky.setSynthwave(on); waterSystem.setColors(...(on ? SYNTH_WATER : []));
  weather.check = 0;
  // The menus follow (style.css).
  document.body.classList.toggle('synthwave', on);
  showroom.setSynthwave(on); syncTime();
  // The cars' paint and glass reflect its sky in place of the studio room.
  for (const loading of vehicleAssets.values()) loading.then(asset => asset.relight(on ? 'synthwave' : 'studio')).catch(() => {});
  if (regrow) beginWorldLoad(running);
}
// The mode: synthwave's world or the everyday one, as it is or as a 16-bit
// console would run it (its canvas and what it leaves out: applyQuality). The menus follow (style.css), and a phone's status bar with
// them; the two mode buttons offer the other two modes.
const THEME_OFFERS = {
  normal: { label: 'Normal mode', aria: 'Play in normal mode', title: 'Back to the everyday world: day and night, weather, pines' },
  synthwave: { label: 'Synth mode', aria: 'Play in synth mode', title: 'Drive through an endless neon sunset' },
  '16bit': { label: '16-bit mode', aria: 'Play in 16-bit mode', title: 'The whole drive as a 16-bit console would draw it' },
};
function setTheme(next) {
  theme = next;
  setSynthwave(theme === 'synthwave');
  document.body.classList.toggle('sixteen-bit', theme === '16bit');
  document.querySelector('meta[name="theme-color"]').content = { normal: '#253d39', synthwave: '#14062a', '16bit': '#1b1b3a' }[theme];
  THEMES.filter(other => other !== theme).forEach((other, i) => {
    const button = document.querySelectorAll('.mode-switch')[i], offer = THEME_OFFERS[other];
    button.dataset.theme = other; button.querySelector('span').textContent = offer.label;
    button.setAttribute('aria-label', offer.aria); button.title = offer.title;
  });
  if (themeReady) applyQuality(qualityLevel);
  motionBlur.reset();
}
const roadLinesGlsl = `
      // Markings: edge lines (around a junction's corners), the centre line
      // (dashed, or a solid double line on bends and crests, ending before
      // each junction), and a stop line across a side road's incoming lane.
      float edge=(1.0-smoothstep(.065,.065+aa,abs(rd-4.13)))*mix(smoothstep(3.9,4.4,otherRoad),1.0,zone);
      float single=(1.0-smoothstep(.065,.065+aaSide,abs(lateral)))*smoothstep(-.06,.06,dashes);
      float twin=1.0-smoothstep(.05,.05+aaSide,abs(abs(lateral)-.16));
      float centre=mix(single,twin,max(solidLine,highway))*smoothstep(.45,.45+aaJunction,junction)*(1.0-step(1.0,d))*(1.0-lineless);
      // A highway's lane lines, dashed, 3.45 m either side of its centre.
      centre=max(centre,(1.0-smoothstep(.065,.065+aaSide,abs(abs(lateral)-3.45)))*smoothstep(-.06,.06,dashes)*highway*smoothstep(.45,.45+aaJunction,junction));
      float approach=info.a*2.0-1.0;
      // Solid at a stop; dashed where it gives way to a roundabout (flagged nearer 0).
      float flag=abs(approach), giveWay=smoothstep(.35,.45,flag)*(1.0-smoothstep(.75,.85,flag)), dashedAcross=smoothstep(.42,.5,fract(d/.9))*(1.0-smoothstep(.92,1.0,fract(d/.9)));
      float stop=(smoothstep(.8,.9,flag)+giveWay*dashedAcross)*smoothstep(.1,.2,lateral*sign(approach))*(1.0-smoothstep(4.2,4.2+aa,d))*(1.0-smoothstep(.25,.25+aaJunction,abs(junction-.27)));`;
const headlightGlsl = `uniform vec4 uHeadlight; uniform vec3 uHeadlightDir;
  // How brightly the headlights shine back off a reflective surface here
  // (road paint, reflectors): inside their beam, fading with distance.
  float headlightGlow(vec3 world){vec3 to=world-uHeadlight.xyz;float dist=max(length(to),.001);return uHeadlight.w*smoothstep(.82,.97,dot(to/dist,uHeadlightDir))/(1.0+dist*dist/1600.0);}`;
function updateWeather(dt) {
  const step = running ? dt : 0;
  weather.clock += step;
  if ((weather.check -= step) <= 0 || !started) {
    weather.check = .5; weather.target = weatherAt(world, vehicle.x, vehicle.z, weather.clock, synthwave.on ? 'clear' : forcedWeather);
    const storm = ['sandstorm', 'snowstorm'].includes(weather.target.kind) && weather.target.kind;
    if (storm && storm !== weather.storming && started && !forcedWeather) toast(`${storm === 'sandstorm' ? 'Sandstorm' : 'Snowstorm'} rolling in — visibility dropping`);
    weather.storming = storm;
  }
  // Weather builds and clears over about twenty seconds (at once when forced or before the start).
  const ease = !started || forcedWeather ? 1 : 1 - Math.exp(-step / 9);
  const { kind, strength } = weather.target;
  weather.rain += ((kind === 'rain' ? strength : 0) - weather.rain) * ease;
  // (A snowstorm is snow too: it falls, settles and greys the sky as snow does.)
  weather.snow += ((kind === 'snow' || kind === 'snowstorm' ? strength : 0) - weather.snow) * ease;
  // A sandstorm or snowstorm rolls in a little quicker than rain and blows itself out as slowly.
  weather.sand += ((kind === 'sandstorm' ? strength : 0) - weather.sand) * (!started || forcedWeather ? 1 : 1 - Math.exp(-step / (kind === 'sandstorm' ? 6 : 9)));
  weather.blizzard += ((kind === 'snowstorm' ? strength : 0) - weather.blizzard) * (!started || forcedWeather ? 1 : 1 - Math.exp(-step / (kind === 'snowstorm' ? 6 : 9)));
  // Roads wet within seconds of steady rain and take about a minute to dry.
  const raining = smoothstep(.12, .7, weather.rain), wet = roadLook.uWet;
  wet.value += (raining - wet.value) * (!started || forcedWeather ? 1 : 1 - Math.exp(-step / (raining > wet.value ? 8 : 40)));
  // Falling snow settles over about half a minute and melts in two.
  const snowing = smoothstep(.12, .7, weather.snow), settled = roadLook.uSnowCover;
  settled.value += (snowing - settled.value) * (!started || forcedWeather ? 1 : 1 - Math.exp(-step / (snowing > settled.value ? 25 : 120)));
  // Cloud cover leads the rain (it gathers ahead of it) and clears after.
  weather.clouds += ((weather.target.cloudiness ?? .38) - weather.clouds) * (!started || forcedWeather ? 1 : 1 - Math.exp(-step / 7));
  skyPalette.cloudiness = weather.clouds;
  const rain = smoothstep(0, .85, weather.rain), snow = smoothstep(0, .85, weather.snow), cover = Math.min(1, Math.max(rain, snow) + Math.min(rain, snow) * .5);
  // Heavy rain brings thunderstorms (snow never does): a strike's thunder
  // follows it by its distance at the speed of sound.
  const storm = smoothstep(.72, .92, weather.rain) * (1 - smoothstep(.1, .4, weather.snow));
  const struck = lightning.update(step, storm, camera, (x, z) => world.surface(x, z), renderer.domElement.height), flash = lightning.flash;
  if (struck && audio && !muted) audio.thunder.play(struck, panAt(struck.x, struck.z));
  // How thick the blowing sand or snow is around the camera: a storm hugs the
  // ground, so it thins out a few hundred metres up and you can fly out over
  // the top of it. Either one is the haze; its colour is theirs in proportion.
  const above = camera.position.y - world.surface(camera.position.x, camera.position.z), aloft = 1 - smoothstep(140, 420, above);
  const sand = smoothstep(0, .5, weather.sand) * aloft, whiteout = smoothstep(0, .5, weather.blizzard) * aloft;
  const haze = weather.haze = Math.max(sand, whiteout), snowDrift = sand + whiteout > 0 ? whiteout / (sand + whiteout) : 0;
  // Sky, clouds and fog: blend toward an overcast mixed from rain's and
  // snow's in proportion to how much of each is falling, so crossing from one
  // to the other never switches the colours over in one frame.
  const snowShare = rain + snow > 0 ? snow / (rain + snow) : 0;
  for (const part of ['top', 'bottom', 'cloud']) overcast[part].copy(SKY.rain[part]).lerp(SKY.snow[part], snowShare);
  // Time of day: the clear sky's colours, then the overcast dimmed to match
  // (a grey day by daylight, near black at night, warmed at sunrise and sunset).
  clock.hours = advanceClock(clock.hours, step); clock.seconds += step;
  const light = synthwave.on ? synthwaveLight(world.startHeading) : daylight(clock.hours), lift = light.lift ?? 1, dim = (.06 + .94 * light.day) / lift;
  for (const part of ['top', 'bottom', 'cloud']) overcast[part].multiplyScalar(dim).lerp(dayColor.setRGB(...light.horizon), .25 * (light.golden + light.dusk));
  // In a sandstorm the sky is the sand: a dim brown haze, redder at sunrise
  // and sunset. In a snowstorm it's a whiteout: pale grey all round.
  for (const part of ['top', 'bottom']) duststorm[part].copy(SKY.sand[part]).lerp(SKY.blizzard[part], snowDrift).multiplyScalar((.04 + .96 * light.day) / lift).lerp(dayColor.setRGB(...light.horizon), .2 * (light.golden + light.dusk));
  skyColor.setRGB(...light.horizon).lerp(overcast.bottom, cover).lerp(duststorm.bottom, haze);
  skyTop.setRGB(...light.zenith).lerp(overcast.top, cover).lerp(duststorm.top, haze);
  // A flash lights the whole murk, sky and fog alike, a cold violet-white.
  skyColor.lerp(FLASH, flash * .55); skyTop.lerp(FLASH, flash * .4);
  skyPalette.zenith.copy(skyTop); skyPalette.horizon.copy(skyColor);
  roadLook.uSkyReflection.value.copy(skyColor).lerp(skyTop, .3);
  // The storm's deck of dust (or snow) is the horizon's own colour all the
  // way down, so the fully fogged land melts into it with no skyline.
  skyPalette.cloudLit.setRGB(...light.cloudLit).lerp(overcast.cloud, cover).lerp(duststorm.bottom, haze); skyPalette.cloudShade.setRGB(...light.cloudShade).lerp(cloudTint.copy(overcast.cloud).multiplyScalar(.7), cover).lerp(cloudTint.copy(duststorm.bottom).multiplyScalar(.96), haze);
  // The storm hides the sun's disc and the stars as an overcast would.
  skyPalette.cloudLit.lerp(FLASH, flash * .7);
  const veiled = Math.max(cover, haze * .95);
  sky.update(light, skyPalette, veiled, clock.seconds);
  renderer.toneMappingExposure = light.exposure;
  scene.fog.color.copy(toneMappedHorizon(skyColor, renderer.toneMappingExposure, weatherColor));
  // The synthwave sky isn't tone mapped: the fog is its horizon pink as shown.
  if (synthwave.on) scene.fog.color.copy(SYNTH_FOG);
  // The cloud banks take the sky clouds' lit colour (scaled so a clear day stays white).
  clouds.setShade(rain); clouds.setLight(dayColor.copy(skyPalette.cloudLit).multiplyScalar(1 / .91));
  // The key light (sun or moon) and the sky's fill.
  // The shadow direction follows the sun every frame. (Stepping it 0.15° at a
  // time made every shadow jump at once every 0.6 s; with the maps snapped to
  // their texel grid, the per-frame turn of about 0.004° barely moves an edge.)
  sunDirection.set(...light.keyDirection);
  // Sand in the air dims the sun hard and stains all the light it scatters
  // brown; blowing snow dims it as hard, to a flat, shadowless cold grey.
  sun.color.setRGB(...light.keyColor).lerp(dayColor.copy(SKY.sand.bottom).lerp(SKY.blizzard.bottom, snowDrift).multiplyScalar(1.3), haze * .5); sun.intensity = light.keyIntensity * (1 - .8 * cover) * (1 - .78 * haze);
  // Under an overcast the whole grey sky is the light: the fill turns grey
  // and strengthens as the sun fades behind it, so shadows go soft.
  // (By day; a rainy night keeps its old, dim fill.)
  hemisphere.color.setRGB(...light.hemiSky).lerp(overcast.top, cover * (.5 + .35 * light.day)).lerp(duststorm.bottom, haze * .6);
  hemisphere.intensity = light.hemiIntensity * (1 + cover * (.12 + 1.08 * light.day)) * (1 + .1 * haze);
  // The light thrown back up from the ground takes its colour: bright and
  // neutral off snow, warm off sand, green-olive off meadows (weather.mjs's
  // regions under the car, rechecked twice a second and eased between).
  if ((bounce.check -= step) <= 0 || !started) {
    bounce.check = .5; const weights = regionWeights(world, vehicle.x, vehicle.z); bounce.target.setRGB(0, 0, 0);
    for (const region in BOUNCE) bounce.target.add(dayColor.copy(BOUNCE[region]).multiplyScalar(weights[region] ?? 0));
  }
  bounce.color.lerp(bounce.target, !started ? 1 : 1 - Math.exp(-dt / 1.5));
  hemisphere.groundColor.setRGB(...light.hemiGround); if (!synthwave.on) hemisphere.groundColor.multiply(bounce.color);
  surfaceLight.setRGB(...light.surfaceLight).multiplyScalar((1 - .25 * cover) * (1 - .3 * haze));
  // And the land and the rain in it, from the whole sky at once.
  hemisphere.color.lerp(FLASH, flash); hemisphere.intensity += flash * 2.2; surfaceLight.lerp(FLASH, flash * .6);
  waterSystem.setSky(skyTop, skyColor, (1 - .85 * veiled) * Math.min(1, light.keyIntensity / 2.5 + light.night * .3), sunDirection, sun.color, skyPalette.cloudLit, surfaceLight);
  // The sky's glow and clouds, the land around and rain and wind on the water.
  waterBank.copy(WATER_BANK.woods).lerp(WATER_BANK.sand, world.desertAt(camera.position.x, camera.position.z)).lerp(WATER_BANK.snow, Math.max(world.frostAt(camera.position.x, camera.position.z), roadLook.uSnowCover.value) * .8);
  waterSystem.setWeather(sky.uniforms, synthwave.on ? 0 : 1, waterBank, Math.min(1, rain * .8 + smoothstep(3, 14, Math.hypot(weather.gust.x, weather.gust.z))));
  weatherFx.setLight(surfaceLight); petals.setLight(surfaceLight); dust.setLight(surfaceLight); vapour.setLight(surfaceLight);
  dayLight = light;
  // Rain and snow drift with a little wind, relative to the moving camera.
  if (step > 0) weather.cameraVelocity.subVectors(camera.position, weather.lastCamera).divideScalar(step);
  if (weather.cameraVelocity.length() > 400) weather.cameraVelocity.set(0, 0, 0); // a teleport, not motion
  weather.lastCamera.copy(camera.position);
  // A sandstorm's or snowstorm's wind blows at gale force: some 15–25 m/s,
  // gusting, driving the snow along nearly flat.
  const gale = smoothstep(0, .85, Math.max(weather.sand, weather.blizzard));
  weather.gust.set(Math.sin(weather.clock * .13) * 1.5 + 1.2, 0, Math.cos(weather.clock * .09) * 1.2 + .6).multiplyScalar((1 + snow) * (1 + gale * (8 + 3 * Math.sin(weather.clock * .7) * Math.sin(weather.clock * .23))));
  // The plane flies in the same air: the wind the clouds drift on (never less
  // than the gale at the ground, capped at a strong one), rough in a storm.
  // Synthwave's still sky has none.
  const blowing = Math.hypot(weather.gust.x, weather.gust.z), stormy = Math.max(rain, snow, weather.sand, weather.blizzard);
  const flightWind = synthwave.on || !blowing ? 0 : Math.min(24, Math.max(blowing * 1.3, 5 + 9 * stormy)) / blowing;
  world.wind.x = weather.gust.x * flightWind; world.wind.z = weather.gust.z * flightWind;
  world.wind.turbulence = synthwave.on ? 0 : Math.max(rain * .7, snow * .5, weather.sand, weather.blizzard);
  // The sandstorm's streaks and billows carry spindrift in a snowstorm.
  weatherFx.setSandColor(driftColor.copy(SAND_GRAIN).lerp(SNOW_DRIFT, snowDrift));
  weatherFx.update({ rainAmount: rain, snowAmount: snow, sandAmount: smoothstep(0, .85, Math.max(weather.sand, weather.blizzard)) * aloft, cameraVelocity: weather.cameraVelocity, gust: weather.gust, pixels: renderer.domElement.height, fov: camera.fov }, step);
  if ((petalCheck -= step) <= 0 || !started) { petalCheck = .5; petals.setTrees(blossomNearby()); }
  petals.update({ pixels: renderer.domElement.height, fov: camera.fov }, step);
  return cover;
}

// Paint roads directly onto the terrain surface. Geometry, collision height and
// asphalt share one surface: no raised ribbons, seams or walls. Each terrain
// tile carries its own road map (roads.mjs: distance to the nearest road and
// which side of it, its dash cycle, and how near another road is), and near
// chunks a detail map too (solid lines, dips, junctions), built in the
// worker; its material holds those textures, and every tile shares one
// shader program.
// (uSwapScale: how far off props give way to their stand-ins, of the usual distance: applyQuality.)
const swapScaleUniform = { value: 1 }, streamUniforms = { uStreamCenter: streamCenterUniform, uSwapScale: swapScaleUniform };
const grass = createGrass(streamUniforms.uStreamCenter, levels[qualityLevel].grass, roadLook);
const roadTexture = data => {
  const texture = new THREE.DataTexture(data, ROAD_MAP, ROAD_MAP, THREE.RGBAFormat);
  // No mipmaps: averaging distances would erase thin distant roads (the
  // shader's own antialiasing keeps them a pixel wide instead).
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearFilter; texture.generateMipmaps = false; texture.needsUpdate = true;
  return texture;
};
// Far tiles have no detail map: a blank one stands in (no solid lines, dips or junctions).
const blankRoadInfo = new THREE.DataTexture(new Uint8Array([0, 0, 255, 128]), 1, 1, THREE.RGBAFormat); blankRoadInfo.needsUpdate = true;
function terrainSurface(roadMap, size, roadInfo = null) {
  const texture = roadTexture(roadMap), detail = roadInfo ? roadTexture(roadInfo) : blankRoadInfo;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  material.onBeforeCompile = shader => { compileTerrain(shader); Object.assign(shader.uniforms, { uRoadMap: { value: texture }, uRoadInfo: { value: detail }, uRoadSize: { value: size } }); };
  material.customProgramCacheKey = () => 'terrain-roads-4';
  material.userData.roadMaps = roadInfo ? [texture, detail] : [texture];
  return material;
}
const disposeSurface = material => { material.userData.roadMaps?.forEach(texture => texture.dispose()); material.dispose(); };
// Drawn just in front of the ground it rests on at either end.
const bridgeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
// Geometry is already coarse at the streaming boundary. Moving the boundary
// therefore changes tessellation only, never the silhouette or lighting.
const lodDeclaration = `uniform vec2 uStreamCenter; uniform float uRoadSize; varying vec2 vRoadUV;
attribute float coarseHeight;
attribute vec3 coarseNormal;
attribute vec3 coarseColor;
attribute float ultraHeight;
float terrainBlend(){return smoothstep(220.0,360.0,distance((modelMatrix*vec4(position,1.0)).xz,uStreamCenter));}
float ultraBlend(){return smoothstep(${ULTRA_BLEND_START.toFixed(1)},${ULTRA_BLEND_END.toFixed(1)},distance((modelMatrix*vec4(position,1.0)).xz,uStreamCenter));}
`;

function compileTerrain(shader) {
  Object.assign(shader.uniforms, streamUniforms, waterSystem.causticUniforms, roadLook, synthLook);
  shader.vertexShader = lodDeclaration + 'varying vec2 vGroundXZ; varying vec3 vGroundWorld;\n' + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal=mix(objectNormal,coarseNormal,terrainBlend());');
  shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor=mix(vColor,coarseColor,terrainBlend());');
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y=mix(mix(position.y,coarseHeight,terrainBlend()),ultraHeight,ultraBlend());\nvGroundXZ=(modelMatrix*vec4(position,1.0)).xz;vGroundWorld=(modelMatrix*vec4(transformed,1.0)).xyz;vRoadUV=position.xz/uRoadSize;');
  shader.fragmentShader = `varying vec2 vGroundXZ; varying vec3 vGroundWorld; varying vec2 vRoadUV;
    uniform float uTime; uniform vec4 uCausticLake; uniform sampler2D uRoadMap, uRoadInfo; uniform float uWet, uSnowCover, uCalm; uniform vec3 uSkyReflection;
    uniform float uSynth; uniform vec3 uSw_floor, uSw_road, uSw_gridLow, uSw_gridHigh, uSw_roadEdge, uSw_roadCentre;
    ${headlightGlsl}
    ${SYNTH_GRID_GLSL}
    float terrainRough=1.0, terrainMirror=0.0, terrainBump=0.0;
    float grain(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    float smoothGrain(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),mix(grain(i+vec2(0,1)),grain(i+vec2(1,1)),f.x),f.y);}
    // Soft 1D noise up a rock face: its beds, sharper-edged where there are pixels enough to show it.
    float rockBed(float s,float k,float span){float i=floor(s),w=clamp(.12+span*2.0,.12,.5);return mix(grain(vec2(i,k)),grain(vec2(i+1.0,k)),smoothstep(.5-w,.5+w,fract(s)));}
  ` + shader.fragmentShader;
  // The ground's relief (terrainBump, metres): its surface gradient from
  // screen-space derivatives bends the shading normal (no extra samples).
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    {vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1);det=abs(det)<1e-10?1e-10:det;
    vec3 rise=(dFdx(terrainBump)*r1+dFdy(terrainBump)*r2)/det;normal=normalize(normal-rise*min(1.0,.4/max(length(rise),1e-6)));}`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=terrainRough;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    // Wet roads mirror the sky, most at grazing angles.
    if(terrainMirror>0.0){float facing=clamp(dot(normal,normalize(vViewPosition)),0.0,1.0);outgoingLight+=uSkyReflection*terrainMirror*(.04+.96*pow(1.0-facing,5.0));}
    #include <opaque_fragment>`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    // The nearest road, from this tile's road maps: its distance and which
    // side of it, where its centre-line dashes fall, how near another road is,
    // and (near chunks) solid lines, dips and junctions.
    vec2 p=vGroundXZ;
    vec4 road=texture2D(uRoadMap,vRoadUV), info=texture2D(uRoadInfo,vRoadUV);
    float d=road.r*12.75, dashes=road.g*2.0-1.0, otherRoad=road.b*25.5, lateral=(road.a*2.0-1.0)*4.0, junction=(info.b*255.0-128.0)*.05;
    // The road's kind and its centre line (roads.mjs): dashed, solid, a
    // highway (a solid double line and dashed lanes), a roundabout's ring
    // (none), or a dirt track.
    float mode=info.r*255.0, solidLine=smoothstep(28.0,36.0,mode)*(1.0-smoothstep(92.0,100.0,mode)), highway=smoothstep(92.0,100.0,mode)*(1.0-smoothstep(156.0,164.0,mode));
    float lineless=smoothstep(156.0,164.0,mode), dirt=smoothstep(220.0,228.0,mode);
    // Inside a junction the roads join with rounded corners (a smooth union
    // of their distances), and the edge lines follow the curve.
    float zone=1.0-smoothstep(-.4,0.0,junction), join=clamp(.5+.1*(otherRoad-d),0.0,1.0), rd=mix(d,mix(otherRoad,d,join)-5.0*join*(1.0-join),zone);
    // Derivatives outside the branch.
    float aa=max(fwidth(rd),.04), aaSide=max(fwidth(lateral),.02), aaJunction=max(fwidth(junction),.03);
    // Ground metres per pixel. Detail finer than about two pixels can't be
    // shown: sampled anyway, each frame lands on different grains and the
    // ground crawls as you move. So each pattern fades to its average there.
    vec2 fp=fwidth(p);float foot=max(fp.x,fp.y), fine=1.0-smoothstep(.04,.12,foot); float bedSpan=fwidth(vGroundWorld.y);
    float shoulder=0.0;
    // For synthwave: how much is road here, and its edge and centre lines.
    float synthRoad=0.0, synthEdge=0.0, synthCentre=0.0;
    if(uSynth>.5){
      // Only the roads' shape and lines show under its glass.
      if(rd<7.6+aa){
        float asphalt=1.0-smoothstep(4.65-aa-dirt*.15,4.65+aa+dirt*.15,rd);
        ${roadLinesGlsl}
        synthRoad=asphalt; synthEdge=edge*asphalt; synthCentre=max(centre,stop)*asphalt*(1.0-dirt);
      }
    }else{
    // Rain darkens the ground a little and the roads more; wet asphalt and
    // puddles turn glossy and mirror the sky (terrainMirror, after lighting).
    terrainRough=1.0;
    diffuseColor.rgb*=1.0-.18*uWet;
    // Fallen snow dusts the ground (thinner on slopes).
    if(uSnowCover>0.0){float level=abs(normalize(cross(dFdx(vGroundWorld),dFdy(vGroundWorld))).y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.77,.78),uSnowCover*.62*smoothstep(.55,.85,level));}
    // Away from roads (most of the ground) the asphalt work is skipped.
    if(rd<7.6+aa){
      vec3 base=diffuseColor.rgb;
      // The region, from the ground's own colour: sand or snow.
      float sand=smoothstep(.26,.4,base.r-base.b)*smoothstep(.3,.42,base.g), snow=max(smoothstep(.48,.64,min(base.r,min(base.g,base.b))),uSnowCover);
      // How old the road is here: older roads are paler and patched, their paint scuffed.
      float age=smoothGrain(p*.0023+vec2(3.7,1.3));
      // Gravel shoulders, ragged where they meet the grass (sand or snow verges in those regions).
      // At speed the finest, sharpest detail softens (uCalm: 0 below about
      // 40 km/h, 1 above 120): racing past, consecutive frames can no longer
      // be matched up and it would seem to stutter, as the grass would.
      float still=1.0-uCalm;
      float rag=((smoothGrain(p*.9)-.5)*1.1*(.4+.6*still)+(smoothGrain(p*3.1+2.0)-.5)*.5*still)*fine;
      shoulder=1.0-smoothstep(5.7+rag,6.7+rag+uCalm*.8,rd);
      vec3 gravel=vec3(.30,.28,.235)*(.82+.36*still*mix(smoothGrain(p*6.5+11.0),.5,1.0-fine));
      diffuseColor.rgb=mix(base,mix(gravel,base,max(sand*.75,snow*.9)),shoulder*.8*(1.0-.7*dirt));
      // Sand drifts in over the edges in the desert.
      float drift=sand*(smoothGrain(p*.42+5.0)*.7+(.5+(smoothGrain(p*1.6)-.5)*still)*.3), edgeAt=4.65-1.8*drift*drift*drift-dirt*max(rag,0.0)*.8, soft=aa+uCalm*sand*.7+dirt*.15;
      float asphalt=1.0-smoothstep(edgeAt-soft,edgeAt+soft,rd);
      // Dark when new, paler with age, sun-bleached in the desert; 11 cm
      // grains, smoothly blended (hard-edged cells flicker at any range).
      vec3 tarmac=mix(vec3(.105,.124,.12),vec3(.16,.165,.155),age*.75);
      tarmac=mix(tarmac,vec3(.22,.205,.175),sand*.85)+mix(smoothGrain(p*9.0),.5,smoothstep(.03,.08,foot))*.018*still;
      // Repair patches: fresh dark tar or old pale asphalt.
      float pn=smoothGrain(p*.31+17.0)*.62+smoothGrain(p*1.1+4.0)*.38, pw=foot*.4+.006+uCalm*.04, pt=.77-age*.09;
      float patched=smoothstep(pt-pw,pt+pw,pn)*(1.0-.5*zone)*(.4+.6*fine);
      tarmac*=mix(1.0,smoothGrain(p*.031)>.5?.86:1.16,patched*(1.0-.6*uCalm));
      // Two darker, smoother wheel tracks in each lane.
      float tracks=(exp(-pow((d-1.45)/.4,2.0))+exp(-pow((d-3.15)/.4,2.0)))*(1.0-zone);
      tarmac*=1.0-.13*tracks;
      // Grey slush along the edges where snow lies.
      float slush=snow*smoothstep(3.0,4.4,rd+(smoothGrain(p*.8)-.5)*1.4*(.4+.6*still));
      tarmac=mix(tarmac,vec3(.36,.36,.35),slush*.7)*(1.0-.42*uWet);
      // Where snow lies on the land itself (the Frostlands, the peaks), it
      // covers the road too: packed white, worn grey and glassy in the wheel
      // tracks, with the tarmac showing through here and there in them.
      float packed=smoothstep(.5,.66,min(base.r,min(base.g,base.b)));
      if(packed>0.0){
        float worn=tracks*(.55+.45*smoothGrain(p*.21+vec2(2.0,7.0))), bare=smoothstep(.62,.8,smoothGrain(p*.37+4.0)*.6+worn*.5)*worn;
        vec3 pack=mix(vec3(.72,.75,.78),vec3(.5,.53,.56),worn*.8)*(.94+.12*still*mix(smoothGrain(p*4.3),.5,1.0-fine));
        tarmac=mix(tarmac,mix(pack,tarmac,bare*.7),packed);
      }
      // A dirt track: packed earth (or sand, or trodden snow) with two ruts
      // and a strip of the ground's own grass between them, wet to mud in rain.
      if(dirt>0.0){
        float ruts=exp(-pow((abs(lateral)-.85)/.28,2.0)), crown=1.0-smoothstep(.22,.42,abs(lateral));
        vec3 earth=vec3(.31,.26,.19)*(.84+.32*still*mix(smoothGrain(p*5.3+2.0),.5,1.0-fine))*(1.0-.22*ruts);
        earth=mix(earth,base*vec3(.92,.9,.86),max(sand*.8,snow*.75));
        earth=mix(earth,base,crown*.55*(1.0-sand)*(1.0-snow));
        tarmac=mix(tarmac,earth*(1.0-.35*uWet),dirt);
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,tarmac,asphalt);
      ${roadLinesGlsl}
      float wear=clamp(age*.55+(smoothGrain(p*2.3)-.5)*.6+(smoothGrain(p*9.0+3.0)-.5)*.4*fine*still,0.0,1.0);
      float paint=max(edge*.72,max(centre*.88,stop*(1.0-.5*tracks)*.9))*(1.0-.6*wear)*(1.0-.55*patched)*(1.0-.8*slush)*(1.0-.92*packed)*asphalt*(1.0-dirt);
      vec3 paintColor=vec3(.77,.72,.56);
      diffuseColor.rgb=mix(diffuseColor.rgb,paintColor,paint);
      // Road paint is retroreflective: in the headlights it shines back.
      totalEmissiveRadiance+=paintColor*paint*headlightGlow(vGroundWorld);
      // Puddles gather in dips, along the edges and in the wheel tracks.
      float pool=smoothGrain(p*.33+9.0)*.65+smoothGrain(p*1.2)*.35+tracks*.12+smoothstep(3.6,4.6,d)*.1, pp=1.02-uWet*(.22+.5*info.g), ppw=foot*.4+.01;
      float puddle=smoothstep(pp-ppw,pp+ppw,pool)*asphalt*uWet;
      diffuseColor.rgb*=1.0-.5*puddle;
      terrainRough=mix(1.0,mix(mix(.92,.6-.25*tracks,packed),mix(mix(.34,.16,tracks),.55,dirt),uWet),asphalt);
      terrainRough=mix(terrainRough,.05,puddle);
      terrainMirror=min(1.0,asphalt*uWet*(.32+.25*tracks)+puddle*.7);
    }
    // The land off the road, by its region (read from the baked colour,
    // before rain darkens it): meadow, sand, snow, and the rest (dry ground,
    // scree and bare rock), each with its own small-scale texture so no
    // region reads as a smooth 4 m gradient. Every pattern fades to its
    // average where pixels outgrow it, so none can shimmer in the distance.
    vec3 land=vColor.rgb;
    float landSnow=max(smoothstep(.45,.6,min(land.r,min(land.g,land.b))),uSnowCover*.8);
    float landSand=smoothstep(.26,.4,land.r-land.b)*smoothstep(.3,.42,land.g)*(1.0-landSnow);
    float landGreen=smoothstep(.02,.14,(land.g-max(land.r,land.b))/max(land.g,.01))*smoothstep(.3,.5,(land.g-land.b)/max(land.g,.01))*(1.0-landSnow);
    float landRock=max(0.0,1.0-landSand-landSnow-landGreen), offRoad=1.0-shoulder;
    // Map-laid patterns only on ground that faces up: on a steep face they
    // would stretch into streaks (rock faces get strata below instead).
    float upright=abs(normalize((vec4(vNormal,0.0)*viewMatrix).xyz).y), facingUp=smoothstep(.55,.8,upright);
    float seen=distance(cameraPosition,vGroundWorld);
    // Broad lush and dry blotches (18 m and 7.7 m) as far as they can be shown.
    float blotch=.5+(smoothGrain(p*.055)-.5)*.65*(1.0-smoothstep(5.0,13.0,foot))+(smoothGrain(p*.13+3.0)-.5)*.35*(1.0-smoothstep(2.0,5.5,foot));
    // Fine speckle (56 cm and 24 cm), faded out by 140 m: only worked out closer.
    float close=1.0-smoothstep(35.0,140.0,seen), speckA=0.0, speckB=0.0;
    if(close>0.0){speckA=(smoothGrain(p*1.8)-.5)*(1.0-smoothstep(.15,.4,foot))*close;speckB=(smoothGrain(p*4.1+7.0)-.5)*(1.0-smoothstep(.07,.18,foot))*close;}
    // Wind ripples on sand, 1.3 m apart, curving with the blotches and
    // lying in patches; softened at speed (uCalm), where stripes this
    // regular would strobe.
    float ripple=sin(dot(p,vec2(3.86,2.9))+blotch*9.0)*(1.0-smoothstep(.08,.25,foot))*smoothstep(.3,.6,blotch)*(1.0-uCalm);
    // Rock faces (steep, bare): strata below take over from the map-laid patterns.
    float cliff=(1.0-smoothstep(.7,.92,upright))*landRock*offRoad, laidFlat=facingUp*offRoad*(1.0-.75*cliff);
    // Meadow: grass speckle; sand: fine grain and ripples; snow: soft
    // drifts; dry ground, scree and rock: coarser mottling.
    float tone=landGreen*((speckA*.6+speckB*.4)*.2+(blotch-.5)*.16)
      +landSand*((speckA*.3+speckB*.7)*.1+ripple*.035+(blotch-.5)*.12)
      +landSnow*((speckA*.5+speckB*.5)*.05+(blotch-.5)*.08)
      +landRock*((speckA*.7+speckB*.3)*.3+(blotch-.5)*.16);
    diffuseColor.rgb*=1.0+laidFlat*tone;
    // Dry, yellowed patches in the meadows.
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.1,1.05,.82),laidFlat*landGreen*smoothstep(.58,.8,blotch)*.55);
    // The same texture as relief (metres), lit after the shading normal is
    // bent by it: a low sun picks out ripples, drifts and rough ground.
    terrainBump=laidFlat*(landGreen*((speckA*.6+speckB*.4)*.03+(blotch-.5)*.12)
      +landSand*(ripple*.012+(speckA*.3+speckB*.7)*.008+(blotch-.5)*.2)
      +landSnow*((blotch-.5)*.3+(speckA*.5+speckB*.5)*.02)
      +landRock*((speckA*.7+speckB*.3)*.05+(blotch-.5)*.15));
    // Rock faces: beds of harder and softer rock, level across the face and
    // gently warped, 6.5 m and 1.9 m thick. Each fades where a pixel spans
    // much of a bed, and the thin ones before the far terrain's morph.
    if(cliff>0.0){
      float bedY=vGroundWorld.y+(blotch-.5)*2.5, broad=1.0-smoothstep(.15,.45,bedSpan/6.5), thin=(1.0-smoothstep(.15,.45,bedSpan/1.9))*(1.0-smoothstep(150.0,210.0,seen));
      float beds=(rockBed(bedY/6.5,3.0,bedSpan/6.5)-.5)*.6*broad+(rockBed(bedY/1.9,11.0,bedSpan/1.9)-.5)*.4*thin;
      diffuseColor.rgb*=1.0+beds*.65*cliff;
      terrainBump+=beds*cliff*.35;
    }
    // Sunlight focused by the waves dances over the bed of the lake nearest
    // the camera (xy centre, z reach, w surface level; reach 0 turns it off).
    float underwater=uCausticLake.w-vGroundWorld.y;
    if(uCausticLake.z>0.0&&underwater>.02&&distance(p,uCausticLake.xy)<uCausticLake.z){
      float fade=(1.0-smoothstep(35.0,75.0,distance(cameraPosition,vGroundWorld)))*smoothstep(.02,.35,underwater)*exp(-underwater*.16);
      if(fade>.0){
        vec2 q=p*.62; float t=uTime*.9;
        vec2 a=q+vec2(sin(q.y*1.3+t),cos(q.x*1.1-t*.8))*.9, b=q*1.37+vec2(cos(q.y*.9-t*.7),sin(q.x*1.5+t*.6))*.8;
        float c=pow(1.0-abs(sin(a.x)*sin(a.y)),7.0)+pow(1.0-abs(sin(b.x+.7)*sin(b.y-.4)),7.0);
        diffuseColor.rgb*=1.0+c*.42*fade;
      }
    }
    }
    // Synthwave: dark glass ruled by a glowing grid, magenta on the low
    // ground and cyan up the mountains; black, glossy roads with neon lines.
    if(uSynth>.5){
      vec2 grid=synthGrid(p/${GRID_CELL.toFixed(1)},${(GRID_LINE / GRID_CELL).toFixed(5)});
      vec3 neon=mix(uSw_gridLow,uSw_gridHigh,smoothstep(80.0,240.0,vGroundWorld.y));
      diffuseColor.rgb=mix(uSw_floor,uSw_road,synthRoad);
      totalEmissiveRadiance=neon*(grid.x*2.4+grid.y*.15)*(1.0-.9*synthRoad)+uSw_roadEdge*synthEdge*1.1+uSw_roadCentre*synthCentre*1.1;
      terrainRough=mix(1.0,.75,synthRoad); terrainMirror=.25*synthRoad;
    }
  `);
}
let terrain = createTerrain(world);
function geometryFromData(data) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, array] of Object.entries(data)) {
    if (name === 'split') continue; // kept by far tiles for their index lists
    if (name === 'index') geometry.setIndex(new THREE.BufferAttribute(array, 1));
    else geometry.setAttribute(name, new THREE.BufferAttribute(array, name === 'coarseHeight' || name === 'ultraHeight' ? 1 : 3));
  }
  geometry.computeBoundingSphere();
  return geometry;
}
const material = (color, roughness = .85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
// Roadside furniture (roadside-data.mjs): one vertex-coloured mesh per chunk,
// whose reflectors (retro) shine back in the headlights.
const roadsideMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide });
roadsideMaterial.userData.compileKey = 'reflectors-1';
roadsideMaterial.userData.compile = shader => {
  Object.assign(shader.uniforms, roadLook);
  shader.vertexShader = 'attribute float retro; varying float vRetro; varying vec3 vRoadsideWorld;\n' + shader.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvRetro=retro;vRoadsideWorld=(modelMatrix*sceneryPosition).xyz;');
  shader.fragmentShader = 'varying float vRetro; varying vec3 vRoadsideWorld;\n' + headlightGlsl + '\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vRetro*headlightGlow(vRoadsideWorld)*2.5;');
};
let nature = null, natureError = null, standinsNeedBake = false;
// A prop's model: synthwave grows palms in place of the pines (nature-models.mjs).
const variantOf = p => nature.variantFor(p, synthwave.on);
function bakeStandins(library) {
  if (contextLost) { standinsNeedBake = true; return; }
  standinsNeedBake = false;
  standinLooks = natureLooks(library);
  standinLooks.blossom = bakeBlossomStandin(library.variants.tree[VARIANT.tree.sakura]);
  fitStandins(library, standinLooks); buildPendingStandins();
}
loadNatureLibrary().then(library => {
  nature = library; bakeStandins(library);
  treeBreakage = createTreeBreakage(scene, nature.treeSources);
}).catch(error => {
  natureError = error.message;
  $('loadError').hidden = false;
  $('startBtn').firstElementChild.textContent = 'Unable to load scenery';
  console.error('Blender scenery failed to load:', error);
});
// Distant bushes: a squat rounded shape, fitted to each bush model's bounds.
const bushGeo = new THREE.IcosahedronGeometry(1, 0).scale(1.1, .7, .9).translate(0, .45, 0);
const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), upAxis = new THREE.Vector3(0, 1, 0), scaleVec = new THREE.Vector3(), pointVec = new THREE.Vector3();
const fadingMaterials = new WeakSet();
// Real props fade with distance. Trees, cacti, rocks, boulders, bushes and
// posts (swap: true) stay fully opaque and stop at their own swap distance,
// where far-tile stand-ins take over (bushes and posts are too small to need
// one). Landmarks, and every prop on Low graphics, fade out instead over
// 220–350 m, using multisample coverage.
function softenScenery(mat, mode = 'fade') {
  const swap = mode !== 'fade', landmark = mode === 'landmark';
  if (fadingMaterials.has(mat)) return;
  fadingMaterials.add(mat);
  // Each prop its own shade (propTint), except the glowing synthwave ones.
  const tint = mode === 'swap' && !mat.userData.glow;
  // Use stable multisample coverage instead of screen-space noise, which
  // sparkles during motion and on browsers with different pixel ratios.
  // With MSAA they're drawn with the opaque scenery (no blending, so three.js
  // keeps the alpha that sets the coverage, and no sorting, nor a second pass
  // for double-sided ones). Fall back to ordinary, sorted alpha blending.
  const multisampled = screenMultisampled || renderer.capabilities.maxSamples >= 4;
  mat.transparent = !multisampled;
  mat.alphaToCoverage = multisampled;
  mat.blending = multisampled ? THREE.NoBlending : THREE.NormalBlending;
  mat.depthWrite = multisampled;
  const own = mat.userData.compile; // a material's own additions (roadside reflectors)
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, streamUniforms, { uStandins: standinUniform }, tint ? { uSynth: synthLook.uSynth } : {});
    shader.vertexShader = `attribute float groundDelta; ${swap ? 'attribute float swapAt; uniform float uStandins, uSwapScale;' : ''} ${landmark ? 'attribute vec2 swapCenter;' : ''} ${tint ? 'uniform float uSynth; varying vec3 vSceneryTint;' : ''} uniform vec2 uStreamCenter; varying vec2 vSceneryXZ; varying float vSceneryCover;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      vec4 sceneryPosition=vec4(transformed,1.0);
      vec4 sceneryOrigin=vec4(0.0,0.0,0.0,1.0);
      #ifdef USE_INSTANCING
        sceneryPosition=instanceMatrix*sceneryPosition; sceneryOrigin=instanceMatrix[3];
      #endif
      vSceneryXZ=(modelMatrix*sceneryPosition).xz;
      float groundBlend=smoothstep(220.0,360.0,distance(vSceneryXZ,uStreamCenter));
      // Group transforms preserve the vertical axis and have unit scale.
      sceneryPosition.y+=groundDelta*groundBlend;
      vec4 mvPosition=modelViewMatrix*sceneryPosition;
      gl_Position=projectionMatrix*mvPosition;
      vSceneryCover=0.0;
      ${swap ? `// Opaque until the prop's swap distance (measured at its origin, exactly
      // as its stand-in measures it), then gone. Without a swapAt (0), always drawn.
      float sceneryDistance=distance(${landmark ? 'swapCenter' : '(modelMatrix*sceneryOrigin).xz'},uStreamCenter);
      if(uStandins>.5){ vSceneryCover=3.0; if(swapAt>0.0&&sceneryDistance>swapAt*uSwapScale) gl_Position=vec4(2.0,2.0,2.0,1.0); }
      else vSceneryCover=3.0-smoothstep(220.0,350.0,sceneryDistance);` : ''}
      ${tint ? `vSceneryTint=swapAt>0.0?mix(${PROP_TINT_GLSL},vec3(1.0),uSynth):vec3(1.0);` : ''}`);
    shader.fragmentShader = `uniform vec2 uStreamCenter; varying vec2 vSceneryXZ; varying float vSceneryCover; ${tint ? 'varying vec3 vSceneryTint;' : ''}\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
      #include <alphatest_fragment>
      // A per-prop cover arrives as 2 + cover; otherwise fade per pixel.
      float coverage=vSceneryCover>1.5?vSceneryCover-2.0:1.0-smoothstep(220.0,350.0,distance(vSceneryXZ,uStreamCenter));
      if(coverage<=0.001) discard;
      diffuseColor.a*=coverage;${tint ? ' diffuseColor.rgb*=vSceneryTint;' : ''}`);
    own?.(shader);
  };
  mat.customProgramCacheKey = () => `scenery-${mode}-v3${own ? '-' + mat.userData.compileKey : ''}${tint ? '-tint' : ''}`;
  mat.needsUpdate = true;
}
const chunks = new Map();
const view = NEAR_VIEW, farTiles = new Map(), ultraTiles = new Map();
let lastCX = Infinity, lastCZ = Infinity;
// Two workers: one builds the near chunks around the car, the other
// everything further out (far and horizon tiles, lakes). A horizon tile can
// take a few hundred milliseconds; on one worker the ground just ahead
// would queue behind it and arrive late.
let workers = [], generation = 0, jobId = 0, jobs = [], pending = new Map(), completed = [];
const laneOf = job => job.kind === 'near' ? 0 : 1, LANE_JOBS = 2; // jobs in flight per worker
let loading = true, resumeAfterLoad = false, loadingStarted = bootStarted, streamError = null, roadsReady = false;
// Distant water is rebuilt in the worker after every 500 m of travel.
let distantAt = { x: Infinity, z: Infinity }, distantReady = false;
function buildChunk({ cx, cz, ground: groundData, roadMap, roadInfo, river, bridges, props, features, roadside, grass: grassData }) {
  const buildStart = performance.now();
  const group = new THREE.Group(); group.position.set(cx * CHUNK, 0, cz * CHUNK);
  props = props.filter(p => !world.brokenProps.has(p.id));
  const propInstances = new Map(), propMeshes = [];
  const ground = new THREE.Mesh(geometryFromData(groundData), terrainSurface(roadMap, CHUNK, roadInfo));
  ground.geometry.userData.owned = true;
  // The ground casts as well as receives: otherwise a tree's low-sun shadow
  // passes through its own hill and lands beyond it, floating on lit ground.
  // (Drawn by its back faces, as three.js does, so only slopes turned from the
  // sun reach the maps and lit ground can't shadow itself.)
  ground.castShadow = ground.receiveShadow = true; group.add(ground);
  function instances(type, geometry, mat, variant, countAsProp = true, depthMaterial = undefined) {
    const list = props.filter(p => p.type === type && (variant === undefined || variantOf(p) === variant)); if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, mat, list.length);
    if (depthMaterial) mesh.customDepthMaterial = depthMaterial; // the cherry bark's own shadow (sakura-model.mjs)
    list.forEach((p, i) => {
      pointVec.set(p.x - cx * CHUNK, p.y - .08, p.z - cz * CHUNK); quaternion.setFromAxisAngle(upAxis, p.turn); scaleVec.setScalar(p.size); matrix.compose(pointVec, quaternion, scaleVec); mesh.setMatrixAt(i, matrix);
      if (p.id) { if (!propInstances.has(p.id)) propInstances.set(p.id, []); propInstances.get(p.id).push({ mesh, index: i }); }
    });
    mesh.userData.swap = Float32Array.from(list, swapDistance); propMeshes.push(mesh);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.natureKind = variant === undefined || !countAsProp ? null : type; group.add(mesh);
  }
  for (const [kind, variants] of Object.entries(nature.variants)) {
    variants.forEach((model, variant) => {
      (model.parts ?? [model]).forEach(({ geometry, material, depthMaterial }, part) => instances(kind, geometry, material, variant, part === 0, depthMaterial));
    });
  }
  if (roadside?.mesh) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['retro', 1], ['groundDelta', 1]]) geometry.setAttribute(name, new THREE.BufferAttribute(roadside.mesh[name], size));
    geometry.computeBoundingSphere(); geometry.userData.owned = true;
    const mesh = new THREE.Mesh(geometry, roadsideMaterial); mesh.name = 'Roadside'; mesh.castShadow = mesh.receiveShadow = true;
    // World-space vertices: the group's offset is undone.
    mesh.position.set(-cx * CHUNK, 0, -cz * CHUNK); group.add(mesh);
  }
  // Each sign is its own piece standing on its foot, so it can be knocked
  // over (and stays down, as it fell, when the chunk comes back).
  const signs = new Map();
  for (const sign of roadside?.signs?.list || []) {
    const geometry = new THREE.BufferGeometry(), range = (name, size) => roadside.signs[name].slice(sign.start * size, (sign.start + sign.count) * size);
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['retro', 1], ['groundDelta', 1]]) geometry.setAttribute(name, new THREE.BufferAttribute(range(name, size), size));
    geometry.computeBoundingSphere(); geometry.userData.owned = true;
    const mesh = new THREE.Mesh(geometry, roadsideMaterial); mesh.name = 'Sign'; mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(sign.x - cx * CHUNK, sign.y, sign.z - cz * CHUNK);
    if (world.brokenProps.has(sign.id)) mesh.quaternion.setFromAxisAngle(fallenSigns.get(sign.id) || pointVec.set(1, 0, 0), SIGN_DOWN);
    signs.set(sign.id, mesh); group.add(mesh);
  }
  for (const feature of features) {
    const landmark = buildLandmark(feature, world); landmark.userData.feature = feature;
    landmark.position.x -= cx * CHUNK; landmark.position.z -= cz * CHUNK; group.add(landmark);
  }
  group.updateMatrixWorld(true);
  group.traverse(o => {
    if (!o.isMesh || o === ground) return;
    // Match the terrain's gradual height change so distant trees stay rooted
    // (the roadside arrives with its own, worked out in the worker).
    if (o.geometry.getAttribute('groundDelta')) { softenScenery(o.material, 'fade'); return; }
    if (!o.geometry.userData.owned) o.geometry = cloneOwnedGeometry(o.geometry);
    const deltas = [], position = o.geometry.getAttribute('position');
    for (let i = 0; i < (o.isInstancedMesh ? o.count : position.count); i++) {
      if (o.isInstancedMesh) { o.getMatrixAt(i, matrix); pointVec.setFromMatrixPosition(matrix); }
      else pointVec.fromBufferAttribute(position, i);
      pointVec.applyMatrix4(o.matrixWorld);
      deltas.push(terrain.coarseHeight(pointVec.x, pointVec.z) - world.surface(pointVec.x, pointVec.z));
    }
    o.geometry.setAttribute('groundDelta', o.isInstancedMesh ? new THREE.InstancedBufferAttribute(new Float32Array(deltas), 1) : new THREE.Float32BufferAttribute(deltas, 1));
    if (o.userData.swap) o.geometry.setAttribute('swapAt', new THREE.InstancedBufferAttribute(o.userData.swap, 1));
    // Landmarks swap as a whole, at their centre's distance.
    const feature = o.parent?.userData.feature;
    if (feature) {
      const count = o.isInstancedMesh ? o.count : position.count, at = landmarkSwapDistance(feature);
      const make = (values, size) => o.isInstancedMesh ? new THREE.InstancedBufferAttribute(values, size) : new THREE.Float32BufferAttribute(values, size);
      o.geometry.setAttribute('swapAt', make(new Float32Array(count).fill(at), 1));
      o.geometry.setAttribute('swapCenter', make(Float32Array.from({ length: count * 2 }, (_, i) => i % 2 ? feature.z : feature.x), 2));
    }
    softenScenery(o.material, feature ? 'landmark' : o.userData.swap ? 'swap' : 'fade');
  });
  const grassMesh = grassData ? grass.build(grassData) : null;
  if (grassMesh) { grass.update(grassMesh, cx, cz, vehicle.x, vehicle.z); group.add(grassMesh); }
  profiler.record('chunkBuild', performance.now() - buildStart);
  // River water rides in world space (the water shader works in world
  // coordinates), so it sits in the scene beside the chunk's group.
  const riverMesh = river && waterSystem.riverMesh(river);
  if (riverMesh) scene.add(riverMesh);
  // Bridges carry roads over rivers (bridge-data.mjs), also in world space.
  if (bridges) {
    const geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) geometry.setAttribute(name, new THREE.BufferAttribute(bridges[name], 3));
    geometry.computeBoundingSphere(); geometry.userData.owned = true;
    const mesh = new THREE.Mesh(geometry, bridgeMaterial); mesh.name = 'Bridges'; mesh.castShadow = mesh.receiveShadow = true;
    // Placed at the origin; the group's offset is undone so its world-space vertices stay put.
    mesh.position.set(-cx * CHUNK, 0, -cz * CHUNK); group.add(mesh);
  }
  scene.add(group); chunks.set(`${cx},${cz}`, { cx, cz, group, ground, grassMesh, riverMesh, props, barriers: roadside?.obstacles || [], signs, features, propInstances, propMeshes });
}
// Signs knocked over: each is thrown about 20° over at once, the way the car
// was going, then falls faster and faster about its foot, flat in 0.4 s.
const fallingSigns = [], fallenSigns = new Map(), SIGN_DOWN = 1.45, SIGN_KICK = .35;
function updateFallingSigns(dt) {
  for (let i = fallingSigns.length - 1; i >= 0; i--) {
    const fall = fallingSigns[i]; fall.t += dt;
    const k = Math.min(1, fall.t / .4);
    fall.mesh.quaternion.setFromAxisAngle(fall.axis, SIGN_KICK + (SIGN_DOWN - SIGN_KICK) * k * k);
    if (k >= 1) fallingSigns.splice(i, 1);
  }
}
function processBreakage() {
  for (const prop of world.drainBreakEvents()) {
    const chunk = chunks.get(`${Math.floor(prop.x / CHUNK)},${Math.floor(prop.z / CHUNK)}`);
    if (prop.type === 'sign') {
      const speed = Math.hypot(prop.vx, prop.vz) || 1, axis = new THREE.Vector3(prop.vz / speed, 0, -prop.vx / speed);
      fallenSigns.set(prop.id, axis);
      const mesh = chunk?.signs.get(prop.id);
      if (mesh) { mesh.quaternion.setFromAxisAngle(axis, SIGN_KICK); fallingSigns.push({ mesh, axis, t: 0 }); }
      if (!muted && audio) { audio.breaks.play('sign', speed, panAt(prop.x, prop.z)); audio.music.dip(.3); }
      continue;
    }
    for (const { mesh, index } of chunk?.propInstances.get(prop.id) || []) {
      mesh.getMatrixAt(index, matrix); matrix.scale(scaleVec.set(0, 0, 0)); mesh.setMatrixAt(index, matrix); mesh.instanceMatrix.needsUpdate = true;
    }
    const standin = farTiles.get(`${Math.floor(prop.x / FAR_SIZE)},${Math.floor(prop.z / FAR_SIZE)}`)?.userData.impostors?.ids.get(prop.id);
    if (standin) { standin.mesh.getMatrixAt(standin.index, matrix); matrix.scale(scaleVec.set(0, 0, 0)); standin.mesh.setMatrixAt(standin.index, matrix); standin.mesh.instanceMatrix.needsUpdate = true; }
    debris.burst(prop, synthwave.on);
    if (prop.type === 'tree') treeBreakage.burst({ ...prop, variant: variantOf(prop), tint: propTint(Math.fround(swapDistance(prop)), new THREE.Color(1, 1, 1)) });
    if (prop.type === 'tree' && prop.variant === VARIANT.tree.sakura) {
      petals.setTrees(blossomNearby()); petalCheck = .5;
    }
    if (!muted && audio) { audio.breaks.play(prop.type, Math.hypot(prop.vx, prop.vz), panAt(prop.x, prop.z)); audio.music.dip(prop.type === 'boulder' || prop.type === 'tree' ? .45 : .25); }
  }
}
function disposeChunk(chunk) {
  scene.remove(chunk.group);
  chunk.group.traverse(o => { if (o.geometry?.userData.owned) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
  disposeSurface(chunk.ground.material);
  if (chunk.riverMesh) { scene.remove(chunk.riverMesh); chunk.riverMesh.geometry.dispose(); }
}
// Distant forests: one instanced pine silhouette per far tile, placed at the
// same seeded positions as the real trees. They fade in exactly as the real
// trees fade out (220–350 m), so flying away never thins the forest.
// Distant scenery: far tiles carry simple stand-ins for every tree, cactus,
// rock, boulder and bush the near chunks will place, at the same seeded spots. Each
// prop swaps between its real model and its stand-in at its own distance
// (swapDistance, 260–340 m): both are always opaque, so nothing turns ghostly,
// and because the swaps are scattered there is no visible line. Stand-ins are
// fitted to their real model's bounds and coloured like it. Skipped on Low,
// where real props fade out over 220–350 m instead.
const swapDistance = p => 260 + 80 * hash(Math.round(p.x * 4), Math.round(p.z * 4), 9137);
// No two trees (or stones, or cacti) quite alike: each prop's colour is a
// little lighter or darker, warmer or cooler (up to 9% and 5%), stable per
// prop since it comes from its swap distance (a seeded hash of its place),
// which its model's shader (softenScenery), its far stand-in and its broken
// pieces all have. Smooth in that value, so the shader's 32-bit copy of it
// and the stand-in's agree. Not in synthwave.
const PROP_TINT_GLSL = '(1.0+.09*sin((swapAt-260.0)/80.0*61.0+1.3))*vec3(1.0+.05*sin((swapAt-260.0)/80.0*37.0+4.1),1.0,1.0-.05*sin((swapAt-260.0)/80.0*37.0+4.1))';
function propTint(swap, color) {
  if (synthwave.on) return color;
  const h = (swap - 260) / 80, bright = 1 + .09 * Math.sin(h * 61 + 1.3), warm = .05 * Math.sin(h * 37 + 4.1);
  return color.setRGB(color.r * bright * (1 + warm), color.g * bright, color.b * bright * (1 - warm));
}
const tintColor = new THREE.Color();
const standinUniform = { value: qualityLevel > 0 ? 1 : 0 };
const STANDIN_TYPES = ['tree', 'cactus', 'rock', 'boulder', 'bush', 'outcrop'];
const TREE_LIT = .45; // how lit the pine shape's fans are on average (each triangle: the trunk's 0, a tip's 1, the dip between tips' .35)
// Unit shapes: x and z in [-.5, .5], y in [0, 1]; each is scaled to its model.
const standinShapes = (() => {
  // (Each says in its vertex colours where it is lit, 1, and where it is in its own shade, 0: lit all over unless it says otherwise.)
  const shaded = g => g.hasAttribute('color') ? g : g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
  const merge = parts => {
    const merged = new THREE.BufferGeometry(), flat = parts.map(g => shaded(g.index ? g.toNonIndexed() : g));
    for (const name of ['position', 'normal', 'color']) merged.setAttribute(name, new THREE.Float32BufferAttribute(flat.flatMap(g => [...g.getAttribute(name).array]), 3));
    return merged;
  };
  const inShade = g => { const flat = shaded(g.index ? g.toNonIndexed() : g); flat.getAttribute('color').array.fill(0); return flat; }; // (a pine's trunk, under its crown)
  // A tier of a pine's needles: fans drooping from the trunk to a ring of
  // points, as the models' fans do (twelve flat triangles, lit at the tips
  // and in shade in by the trunk; seen from inside it is its own underside,
  // the stand-ins being drawn from both sides).
  const tier = (apex, low, radius, turn, points = 6) => {
    const position = [], color = [], ring = Array.from({ length: points * 2 }, (_, i) => {
      const angle = turn + i / (points * 2) * Math.PI * 2, tip = i % 2 === 0, r = tip ? radius : radius * .55;
      return { at: [Math.cos(angle) * r, tip ? low : low + (apex - low) * .22, Math.sin(angle) * r], light: tip ? 1 : .35 };
    });
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      position.push(0, apex, 0, ...b.at, ...a.at); color.push(0, 0, 0, b.light, b.light, b.light, a.light, a.light, a.light);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.computeVertexNormals();
    return geometry;
  };
  return {
    // A pine: a short trunk and four tiers of fans, narrowing to the top.
    tree: merge([inShade(new THREE.CylinderGeometry(.035, .06, .2, 5, 1, true).translate(0, .1, 0)), tier(.4, .07, .5, 0), tier(.62, .28, .41, .5), tier(.82, .5, .3, 1.1), tier(1, .7, .18, 1.7)]),
    cactus: merge([new THREE.CylinderGeometry(.13, .15, 1, 7).translate(0, .5, 0),
      new THREE.CylinderGeometry(.06, .06, .3, 5).rotateZ(Math.PI / 2).translate(-.24, .38, 0), new THREE.CylinderGeometry(.09, .09, .42, 6).translate(-.38, .57, 0),
      new THREE.CylinderGeometry(.06, .06, .3, 5).rotateZ(Math.PI / 2).translate(.24, .5, 0), new THREE.CylinderGeometry(.09, .09, .36, 6).translate(.38, .66, 0)]),
    // The cherry: two crossed cards showing a picture of the real tree, each
    // face lit as if it faced the sky, so the crown reads as foliage.
    blossom: (() => {
      const position = [], uv = [];
      for (const [ax, az] of [[1, 0], [0, 1]]) for (const quad of [[[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]], [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]]) {
        for (const [u, v] of quad) { position.push((u - .5) * ax, v, (u - .5) * az); uv.push(u, v); }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      return geometry;
    })(),
    // The dead snag: a bare trunk with a few thin limbs reaching up and out.
    snag: merge([new THREE.CylinderGeometry(.025, .07, 1, 5).translate(0, .5, 0),
      ...[[.38, 0], [.5, 2.4], [.62, 4.3], [.74, 1.2], [.85, 3.3]].map(([y, a]) => new THREE.ConeGeometry(.025, .42, 4).translate(0, .21, 0).rotateZ(-.95).translate(0, y, 0).rotateY(a))]),
    rock: merge([new THREE.IcosahedronGeometry(.5, 0).scale(1, 1, 1).translate(0, .5, 0)]),
    boulder: merge([new THREE.IcosahedronGeometry(.5, 1).translate(0, .5, 0)]),
    outcrop: merge([new THREE.IcosahedronGeometry(.5, 1).translate(0, .5, 0)]),
    bush: (() => { const g = bushGeo.clone(); g.computeBoundingBox(); const b = g.boundingBox, size = b.getSize(new THREE.Vector3()); return merge([g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2).scale(1 / size.x, 1 / size.y, 1 / size.z)]); })(),
  };
})();
// A synthwave stand-in fills its model's whole bounding box, which the model
// itself (a stone with a smaller one beside it, a cactus and its arms) fills
// far less of, and seen from afar its thin neon lines light fewer pixels than
// their share of its surface. So its average colour and glow (glowLook) are
// scaled to give off the light the real model does from 150 to 340 m, its
// swapping distance, as measured with the game's renderer settings.
const FAR_LIGHT = { rock: .46, boulder: .34, cactus: .31 };
// From the real models once loaded: each variant's bounds and colour (trees:
// the foliage's), so a stand-in matches the model it replaces.
function natureLooks(library) {
  const looks = {};
  for (const type of STANDIN_TYPES) looks[type] = (library.variants[type] ?? []).map(({ geometry, bounds, standinColor, standinGlow, farColor }) => {
    if (bounds) return { min: bounds.min.clone(), size: bounds.getSize(new THREE.Vector3()), color: standinColor.clone().multiplyScalar(FAR_LIGHT[type] ?? 1), glow: standinGlow?.clone().multiplyScalar(FAR_LIGHT[type] ?? 1) };
    geometry.computeBoundingBox();
    const box = geometry.boundingBox, colors = geometry.getAttribute('color'), positions = geometry.getAttribute('position'), sum = [0, 0, 0];
    const floor = type === 'tree' ? box.min.y + (box.max.y - box.min.y) * .3 : -Infinity;
    let n = 0;
    for (let i = 0; i < colors.count; i++) if (positions.getY(i) >= floor) { sum[0] += colors.getX(i); sum[1] += colors.getY(i); sum[2] += colors.getZ(i); n++; }
    // (A baked model's far colour discounts the shade inside its crown, which can't be seen from afar.)
    return { min: box.min.clone(), size: box.getSize(new THREE.Vector3()), color: farColor?.clone() ?? new THREE.Color(sum[0] / n, sum[1] / n, sum[2] / n) };
  });
  return looks;
}
let standinLooks = null;
const standinMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .94, vertexColors: true, side: THREE.DoubleSide }); // (the shapes' own shading; a pine's tiers are open underneath)
const standinShader = shader => {
  Object.assign(shader.uniforms, streamUniforms);
  shader.vertexShader = 'attribute vec3 groundY; attribute float swapAt; uniform vec2 uStreamCenter; uniform float uSwapScale;\n' + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
    vec4 world = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
    float d = distance((modelMatrix * instanceMatrix[3]).xz, uStreamCenter);
    // Follow the terrain tier actually drawn under the prop: fine, far, horizon.
    world.y += mix(mix(groundY.x, groundY.y, smoothstep(220.0, 360.0, d)), groundY.z, smoothstep(${ULTRA_BLEND_START.toFixed(1)}, ${ULTRA_BLEND_END.toFixed(1)}, d));
    vec4 mvPosition = viewMatrix * world;
    // Drawn only beyond the prop's swap distance, where its real model stops.
    gl_Position = d > swapAt * uSwapScale ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);`);
};
// Two tones: a shape's vertex colour (its red) says how far each corner is
// from its dark inside (0) to its lit outside (1), and each stand-in has a
// colour for both (its instance colour the outside's): a pine's fans go from
// shade by the trunk to their lit, or snow-laden, tips, as its model's do.
standinMaterial.onBeforeCompile = shader => {
  standinShader(shader);
  shader.vertexShader = 'attribute vec3 standinDark;\n' + shader.vertexShader.replace('#include <color_vertex>', 'vColor = mix(standinDark, instanceColor, color.r);');
};
standinMaterial.customProgramCacheKey = () => 'standin-v3';
// Synthwave's far cacti, rocks and boulders glow as their real models do on
// average (glowLook, nature-models.mjs), each by its own amount, so their
// neon doesn't switch on as they come within swapping distance.
const glowStandinMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .94 });
glowStandinMaterial.onBeforeCompile = shader => {
  standinShader(shader);
  shader.vertexShader = 'attribute vec3 standinGlow; varying vec3 vStandinGlow;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvStandinGlow = standinGlow;');
  shader.fragmentShader = 'varying vec3 vStandinGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vStandinGlow;');
};
glowStandinMaterial.customProgramCacheKey = () => 'standin-glow-v1';
// Far palms are their own low models (scripts/build-palm.py, about 60
// triangles), vertex-coloured and glowing as the real ones are, and drawn
// from both sides (each frond is one blade).
const palmStandinMaterial = palmMaterial(), palmGlow = palmStandinMaterial.onBeforeCompile;
palmStandinMaterial.side = THREE.DoubleSide;
palmStandinMaterial.onBeforeCompile = shader => { standinShader(shader); palmGlow(shader); };
palmStandinMaterial.customProgramCacheKey = () => 'standin-palm-v1';
const palmLook = { min: new THREE.Vector3(), size: new THREE.Vector3(1, 1, 1), color: new THREE.Color(1, 1, 1) };
// Far cherries show the real tree: a picture of it, drawn once at load, on
// crossed cards. (A round stand-in read as a pink bubble.) The picture keeps
// the crown's own light and shade: drawn side on under midday light, then
// divided by what a white, sky-facing card gets under the same light, since
// the cards themselves are lit as if they faced the sky. Lit at a quarter of
// the strength, so nothing clips in an ordinary 8-bit picture. The real
// blossom's mipmaps keep its coverage (keepCoverage, sakura-model.mjs), so
// from afar the crown stays in bloom rather than fading to bare branches,
// and the picture's do the same: the two look alike wherever they swap, on
// any size of screen.
const blossomStandinMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .94, alphaTest: .5 });
// Its ragged edges blend as the real crown's do (multisample coverage).
blossomStandinMaterial.alphaToCoverage = screenMultisampled || renderer.capabilities.maxSamples >= 4;
blossomStandinMaterial.onBeforeCompile = standinShader;
blossomStandinMaterial.customProgramCacheKey = () => 'standin-blossom-v3';
function bakeBlossomStandin({ parts, bounds }) {
  const reach = Math.max(-bounds.min.x, bounds.max.x, -bounds.min.z, bounds.max.z), height = bounds.max.y - bounds.min.y, w = 64, h = 48;
  const target = new THREE.WebGLRenderTarget(w, h), light = [new THREE.HemisphereLight('#cfe3ff', '#5d6a3a', 1.1 / 4), new THREE.DirectionalLight('#fff3dc', 3.2 / 4)];
  light[1].position.set(-.4, 1, .6);
  const tree = new THREE.Scene(), side = new THREE.OrthographicCamera(-reach, reach, bounds.max.y, bounds.min.y, .1, reach * 2 + 2);
  side.position.set(0, 0, reach + 1); tree.add(...light);
  const card = new THREE.Scene(), above = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 10);
  above.position.set(0, 5, 0); above.lookAt(0, 0, 0);
  card.add(...light.map(l => l.clone()), new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .94 })));
  const clear = renderer.getClearColor(new THREE.Color()), clearAlpha = renderer.getClearAlpha(), was = renderer.getRenderTarget();
  const lit = new Uint8Array(w * h * 4), white = new Uint8Array(4);
  renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0);
  renderer.clear(); renderer.render(card, above); renderer.readRenderTargetPixels(target, w >> 1, h >> 1, 1, 1, white);
  // Bark and blossom keep their light and shade, as the real crown has them.
  for (const { geometry, material } of parts) {
    tree.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: material.map, alphaTest: material.alphaTest, side: THREE.DoubleSide, color: material.color, roughness: material.roughness })));
  }
  renderer.clear(); renderer.render(tree, side); renderer.readRenderTargetPixels(target, 0, 0, w, h, lit);
  renderer.setRenderTarget(was); renderer.setClearColor(clear, clearAlpha);
  for (const scene of [tree, card]) scene.traverse(o => { if (o.isMesh) o.material.dispose(); });
  card.children.at(-1).geometry.dispose(); target.dispose();
  const pixels = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) pixels[i * 4 + c] = Math.min(255, lit[i * 4 + c] / Math.max(1, white[c]) * 255);
    pixels[i * 4 + 3] = lit[i * 4 + 3] ? 255 : 0;
  }
  // Spread the crown's own colours out into the empty pixels around it, so
  // the smaller mipmaps don't tint its edge with whatever the empty ones held.
  let filled = Uint8Array.from({ length: w * h }, (_, i) => pixels[i * 4 + 3] ? 1 : 0);
  for (let pass = 0; pass < 12; pass++) {
    const next = filled.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (filled[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && filled[j]) { r += pixels[j * 4]; g += pixels[j * 4 + 1]; b += pixels[j * 4 + 2]; n++; }
      if (n) { pixels[i * 4] = r / n; pixels[i * 4 + 1] = g / n; pixels[i * 4 + 2] = b / n; next[i] = 1; }
    }
    filled = next;
  }
  const picture = new THREE.DataTexture(pixels, w, h);
  picture.magFilter = THREE.LinearFilter; keepCoverage(picture, blossomStandinMaterial.alphaTest);
  blossomStandinMaterial.map = picture; blossomStandinMaterial.needsUpdate = true;
  return { min: new THREE.Vector3(-reach, bounds.min.y, -reach), size: new THREE.Vector3(reach * 2, height, reach * 2), color: new THREE.Color(1, 1, 1) };
}
// Each everyday stand-in is fitted to its model by looking at both, once, at
// load: the model and its plain white stand-in are drawn side on from three
// sides under the same daylight, all into one small target that is read back
// once. The stand-in then takes the colour that makes it as bright, on
// average, as the model looks (so a snow-laden pine's stand-in is as white as
// the snow on the faces you see, which an average over its vertices is not),
// and a tree or a bush is resized until it covers as much of the view as its
// model does (a bush's few leaves fill far less of its bounds than a solid
// shape). Where a look can't be measured, it keeps the one worked out from
// the model's vertices.
// (Synthwave's glowing stand-ins keep theirs: FAR_LIGHT.)
function fitStandins(library, looks) {
  const CELL = 48, VIEWS = 3, entries = [];
  const plain = side => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: .94, side });
  const sides = new Map([THREE.FrontSide, THREE.DoubleSide].map(side => [side, plain(side)])), white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .94, side: THREE.DoubleSide });
  for (const type of STANDIN_TYPES) (library.variants[type] ?? []).forEach((model, variant) => {
    // (Not the cherry, which is textured and has its own, below; nor synthwave's, with bounds or a far model of their own.)
    if (!model.geometry || model.bounds || model.standin) return;
    const shape = type === 'tree' && variant === VARIANT.tree.dead ? 'snag' : type;
    entries.push({ look: looks[type][variant], tall: type === 'tree', sparse: type === 'bush', tiers: shape === 'tree', real: [new THREE.Mesh(model.geometry, sides.get(model.material.side) ?? sides.get(THREE.FrontSide))], standin: new THREE.Mesh(standinShapes[shape], white) });
  });
  const cherry = library.variants.tree[VARIANT.tree.sakura], cherryMaterials = [];
  if (cherry?.parts && looks.blossom) {
    const material = map => { const m = new THREE.MeshStandardMaterial({ map: map.map, alphaTest: map.alphaTest, side: THREE.DoubleSide, color: map.color, roughness: map.roughness ?? .94 }); cherryMaterials.push(m); return m; };
    entries.push({ look: looks.blossom, colourOnly: true, real: cherry.parts.map(part => new THREE.Mesh(part.geometry, material(part.material))), standin: new THREE.Mesh(standinShapes.blossom, material(blossomStandinMaterial)) });
  }
  if (!entries.length) return;
  const cells = entries.length * VIEWS * 2, columns = Math.ceil(Math.sqrt(cells)), rows = Math.ceil(cells / columns), width = columns * CELL, height = rows * CELL;
  // Floats where the GPU can draw to them (a dark pine is a few levels of an 8-bit picture); the light is the game's, halved so white doesn't clip.
  const float = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
  const target = new THREE.WebGLRenderTarget(width, height, { type: float ? THREE.FloatType : THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const stage = new THREE.Scene(), holder = new THREE.Group(), sunlight = new THREE.DirectionalLight('#fff0d2', 1.25), view = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 10);
  sunlight.position.set(-65, 100, 45); stage.add(new THREE.HemisphereLight('#b4cbe0', '#787257', .75), sunlight, holder);
  const clear = renderer.getClearColor(new THREE.Color()), clearAlpha = renderer.getClearAlpha(), was = renderer.getRenderTarget(), autoClear = renderer.autoClear, shadows = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false; renderer.autoClear = false; renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(target); renderer.clear();
  const center = new THREE.Vector3(), reach = new THREE.Vector3();
  let cell = 0;
  for (const { look, real, standin } of entries) {
    // Both are seen whole, at the same scale: a view as wide as the model's bounds are across.
    center.copy(look.min).addScaledVector(look.size, .5);
    const radius = Math.max(.5, reach.copy(look.size).multiplyScalar(.5).length(), Math.hypot(center.x, center.z) + Math.hypot(look.size.x, look.size.z) / 2);
    standin.position.set(0, look.min.y, 0); standin.scale.copy(look.size);
    for (let k = 0; k < VIEWS; k++) for (const meshes of [real, [standin]]) {
      holder.clear(); holder.add(...meshes);
      const turn = k / VIEWS * Math.PI * 2 + .4, tilt = .05; // (from the ground, as a driver sees it: nearly level)
      view.left = view.bottom = -radius; view.right = view.top = radius; view.near = .1; view.far = radius * 4 + 1; view.updateProjectionMatrix();
      view.position.set(center.x + Math.sin(turn) * Math.cos(tilt) * radius * 2, center.y + Math.sin(tilt) * radius * 2, center.z + Math.cos(turn) * Math.cos(tilt) * radius * 2); view.lookAt(center);
      target.viewport.set(cell % columns * CELL, Math.floor(cell / columns) * CELL, CELL, CELL); target.scissor.copy(target.viewport); target.scissorTest = true;
      renderer.setRenderTarget(target); renderer.render(stage, view);
      cell++;
    }
  }
  const pixels = float ? new Float32Array(width * height * 4) : new Uint8Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  renderer.setRenderTarget(was); renderer.setClearColor(clear, clearAlpha); renderer.autoClear = autoClear; renderer.shadowMap.enabled = shadows;
  holder.clear(); target.dispose(); white.dispose();
  for (const material of [...sides.values(), ...cherryMaterials]) material.dispose();
  // What a cell holds: how many of its pixels were drawn on, their summed
  // colour, and each one's. Colours are added up as the eye weighs them
  // (gamma-encoded), so a crown of white snow over dark needles averages to
  // the grey it looks, not to the far lighter one its light adds up to.
  const GAMMA = 2.2, seen = value => Math.pow(Math.max(0, value), 1 / GAMMA);
  const read = index => {
    const x0 = index % columns * CELL, y0 = Math.floor(index / columns) * CELL, sum = [0, 0, 0], drawn = [];
    for (let y = y0; y < y0 + CELL; y++) for (let x = x0; x < x0 + CELL; x++) {
      const i = (y * width + x) * 4;
      if (!pixels[i + 3]) continue;
      const rgb = [seen(pixels[i]), seen(pixels[i + 1]), seen(pixels[i + 2])];
      drawn.push(rgb); sum[0] += rgb[0]; sum[1] += rgb[1]; sum[2] += rgb[2];
    }
    return { covered: drawn.length, sum, drawn };
  };
  entries.forEach(({ look, colourOnly, tall, sparse, tiers }, n) => {
    const model = { covered: 0, sum: [0, 0, 0], drawn: [] }, plainOne = { covered: 0, sum: [0, 0, 0] };
    for (let k = 0; k < VIEWS; k++) for (const [into, index] of [[model, (n * VIEWS + k) * 2], [plainOne, (n * VIEWS + k) * 2 + 1]]) {
      const got = read(index); into.covered += got.covered; got.sum.forEach((value, c) => { into.sum[c] += value; }); into.drawn?.push(...got.drawn);
    }
    if (model.covered < 12 || plainOne.covered < 12 || plainOne.sum.some(value => !(value > 0))) return;
    const colour = model.sum.map((value, c) => Math.pow(value / model.covered / (plainOne.sum[c] / plainOne.covered), GAMMA));
    if (!colour.every(Number.isFinite)) return;
    // (The cherry's picture is its own shape already; it only takes the light and shade it is short of.)
    look.color.setRGB(...colour.map(value => Math.min(colourOnly ? 1.8 : 1, Math.max(0, value))));
    if (colourOnly) return;
    // A pine's two tones: its model's darker half (the shade in its crown)
    // and its lighter half (lit needles, or snow), set either side of the
    // colour above so the shape, lit over TREE_LIT of itself, still averages it.
    if (tiers && model.drawn.length > 24) {
      const light = rgb => rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722, sorted = model.drawn.sort((a, b) => light(a) - light(b)), half = sorted.length >> 1;
      const mean = list => [0, 1, 2].map(c => Math.pow(list.reduce((sum, rgb) => sum + rgb[c], 0) / list.length / (plainOne.sum[c] / plainOne.covered), GAMMA));
      const low = mean(sorted.slice(0, half)), high = mean(sorted.slice(half)), spread = high.map((value, c) => value - low[c]);
      const shade = colour.map((value, c) => Math.max(0, value - spread[c] * TREE_LIT));
      look.dark = new THREE.Color(...shade); look.color.setRGB(...shade.map((value, c) => Math.min(1, value + spread[c])));
    }
    // A tree keeps its height (it stands against the sky) and takes the
    // difference in its width; a bush, a few leaves in a lot of air, in all
    // its sizes alike. Stones and cacti fill their bounds much as their
    // shapes do, and keep them.
    const cover = Math.min(1.3, Math.max(.25, model.covered / plainOne.covered));
    if (tall) { look.size.x *= cover; look.size.z *= cover; } else if (sparse) look.size.multiplyScalar(Math.sqrt(Math.min(1, cover)));
  });
}
let impostorsEnabled = qualityLevel > 0;
function buildImpostors(tile, props) {
  if (!standinLooks) { tile.userData.pendingStandins = props; return; } // built once the models load
  // Cherries get their own crown shape (and draw), in the trees' looks, and
  // dead snags theirs. Synthwave's palms are each palm's own far model.
  const byType = new Map([...STANDIN_TYPES, 'blossom', 'snag'].map(t => [t, []]));
  const shapeOf = i => {
    const type = props.type?.[i] ?? 'tree';
    if (type !== 'tree') return type;
    const variant = variantOf({ type, x: props.x[i], z: props.z[i], variant: props.variant?.[i] });
    return variant === VARIANT.tree.sakura ? 'blossom' : variant === VARIANT.tree.dead ? 'snag' : variant >= nature.palms.first ? `palm:${variant}` : type;
  };
  props.id.forEach((id, i) => {
    if (world.brokenProps.has(id)) return;
    const shape = shapeOf(i);
    (byType.get(shape) ?? byType.set(shape, []).get(shape)).push(i);
  });
  const meshes = [], ids = new Map();
  for (const [shape, list] of byType) {
    const palm = shape.startsWith('palm:') ? nature.variants.tree[Number(shape.slice(5))] : null;
    const type = palm || shape === 'blossom' || shape === 'snag' ? 'tree' : shape;
    if (!list.length || !standinLooks[type]?.length) continue;
    const geometry = (palm ? palm.standin : standinShapes[shape]).clone(), groundY = new Float32Array(list.length * 3), swap = new Float32Array(list.length);
    const looks = list.map(i => palm ? palmLook : shape === 'blossom' ? standinLooks.blossom : standinLooks[type][variantOf({ type, x: props.x[i], z: props.z[i], variant: props.variant?.[i] })]);
    const glow = looks.some(look => look.glow) ? new Float32Array(list.length * 3) : null, dark = new Float32Array(list.length * 3);
    const mesh = new THREE.InstancedMesh(geometry, palm ? palmStandinMaterial : shape === 'blossom' ? blossomStandinMaterial : glow ? glowStandinMaterial : standinMaterial, list.length);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
    list.forEach((i, k) => {
      const p = { type, x: props.x[i], z: props.z[i], variant: props.variant?.[i] }, look = looks[k], size = props.size[i];
      if (glow && look.glow) glow.set([look.glow.r, look.glow.g, look.glow.b], k * 3);
      pointVec.set(props.x[i] - tile.position.x, look.min.y * size, props.z[i] - tile.position.z); quaternion.setFromAxisAngle(upAxis, props.turn[i]);
      scaleVec.copy(look.size).multiplyScalar(size); matrix.compose(pointVec, quaternion, scaleVec); mesh.setMatrixAt(k, matrix);
      swap[k] = swapDistance(p);
      mesh.setColorAt(k, palm || look.glow ? look.color : propTint(swap[k], tintColor.copy(look.color)));
      (palm || look.glow ? tintColor.copy(look.color) : propTint(swap[k], tintColor.copy(look.dark ?? look.color))).toArray(dark, k * 3);
      groundY.set([props.fineY[i] - .08, props.coarseY[i] - .08, props.ultraY[i] - .08], k * 3);
      ids.set(props.id[i], { mesh, index: k });
      minX = Math.min(minX, pointVec.x); maxX = Math.max(maxX, pointVec.x); minZ = Math.min(minZ, pointVec.z); maxZ = Math.max(maxZ, pointVec.z);
      minY = Math.min(minY, props.fineY[i], props.coarseY[i], props.ultraY[i]); maxY = Math.max(maxY, props.fineY[i], props.coarseY[i], props.ultraY[i] + scaleVec.y);
    });
    geometry.setAttribute('groundY', new THREE.InstancedBufferAttribute(groundY, 3));
    geometry.setAttribute('swapAt', new THREE.InstancedBufferAttribute(swap, 1));
    geometry.setAttribute('standinDark', new THREE.InstancedBufferAttribute(dark, 3)); // (the plain stand-ins' second tone)
    if (glow) geometry.setAttribute('standinGlow', new THREE.InstancedBufferAttribute(glow, 3));
    // Bounds include the terrain heights the shader adds, so off-screen tiles are culled.
    const box = new THREE.Box3(new THREE.Vector3(minX - 30, minY - 5, minZ - 30), new THREE.Vector3(maxX + 30, maxY + 40, maxZ + 30));
    mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); mesh.boundingBox = box;
    mesh.visible = impostorsEnabled; mesh.name = palm ? `Distant ${palm.name}s` : `Distant ${shape}s`;
    tile.add(mesh); meshes.push(mesh);
  }
  const entry = tile.userData.impostors ??= { meshes: [], ids: new Map() };
  entry.meshes.push(...meshes); for (const [id, ref] of ids) entry.ids.set(id, ref);
}
// Ramps, cabins and lookouts: one merged stand-in mesh per far tile (see
// scenery.mjs), drawn beyond each landmark's swap distance and resting on
// whichever terrain tier is drawn there.
const landmarkStandinMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 });
landmarkStandinMaterial.onBeforeCompile = shader => {
  Object.assign(shader.uniforms, streamUniforms);
  shader.vertexShader = 'attribute vec2 groundDeltas; attribute vec2 swapCenter; attribute float swapAt; uniform vec2 uStreamCenter; uniform float uSwapScale;\n' + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
    vec4 world = modelMatrix * vec4(transformed, 1.0);
    float here = distance(world.xz, uStreamCenter), d = distance(swapCenter, uStreamCenter);
    world.y += mix(groundDeltas.x * smoothstep(220.0, 360.0, here), groundDeltas.y, smoothstep(${ULTRA_BLEND_START.toFixed(1)}, ${ULTRA_BLEND_END.toFixed(1)}, here));
    vec4 mvPosition = viewMatrix * world;
    gl_Position = d > swapAt * uSwapScale ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);`);
};
landmarkStandinMaterial.customProgramCacheKey = () => 'landmark-standin-v1';
const landmarkQueue = [];
// Built one landmark per frame (each takes about a millisecond); a tile's
// pieces are merged into its single mesh once all of them are done.
// Builds a tile's landmark stand-ins until the deadline, resuming next time
// (even part-way through a landmark). True once the tile has them.
function stepLandmarkStandin(tile, deadline) {
  const job = tile.userData.landmarkJob ??= (() => {
    const x0 = tile.position.x, z0 = tile.position.z;
    return { features: world.featuresNear(x0 + FAR_SIZE / 2, z0 + FAR_SIZE / 2, FAR_SIZE * .75).filter(f => f.x >= x0 && f.x < x0 + FAR_SIZE && f.z >= z0 && f.z < z0 + FAR_SIZE), steps: null, parts: [] };
  })();
  while (performance.now() < deadline) {
    if (!job.steps) { const feature = job.features.shift(); if (!feature) break; job.steps = landmarkStandinSteps([feature], world, terrain, tile.position); }
    const step = job.steps.next();
    if (step.done) { if (step.value) job.parts.push(step.value); job.steps = null; }
  }
  if (job.steps || job.features.length) return false;
  delete tile.userData.landmarkJob;
  if (!job.parts.length) return true;
  const geometry = mergeStandinParts(job.parts);
  const mesh = new THREE.Mesh(geometry, landmarkStandinMaterial); mesh.name = 'Distant landmarks'; mesh.visible = impostorsEnabled;
  tile.add(mesh);
  (tile.userData.impostors ??= { meshes: [], ids: new Map() }).meshes.push(mesh);
  return true;
}
function mergeStandinParts(parts) {
  if (parts.length === 1) return parts[0];
  const merged = new THREE.BufferGeometry();
  for (const name of Object.keys(parts[0].attributes)) {
    const size = parts[0].getAttribute(name).itemSize, total = parts.reduce((n, g) => n + g.getAttribute(name).array.length, 0), array = new Float32Array(total);
    let at = 0; for (const g of parts) { array.set(g.getAttribute(name).array, at); at += g.getAttribute(name).array.length; }
    merged.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  for (const g of parts) g.dispose();
  merged.computeBoundingSphere(); merged.boundingSphere.radius += 40;
  return merged;
}
// Stand-ins for tiles that arrived before the models had loaded.
function buildPendingStandins() {
  for (const tile of farTiles.values()) if (tile.userData.pendingStandins) { const props = tile.userData.pendingStandins; delete tile.userData.pendingStandins; buildImpostors(tile, props); }
}
function disposeTile(tile) {
  scene.remove(tile); tile.geometry.dispose(); disposeSurface(tile.material);
  if (tile.userData.river) { scene.remove(tile.userData.river); tile.userData.river.geometry.dispose(); }
  for (const mesh of tile.userData.impostors?.meshes ?? []) { mesh.geometry.dispose(); if (mesh.isInstancedMesh) mesh.dispose(); } // landmark stand-ins are plain meshes
}
function refreshUltraTile(tile) {
  const { cx: tx, cz: tz } = tile.userData, hasFar = (fx, fz) => farTiles.has(`${fx},${fz}`);
  const coverage = ultraCoverage(tx, tz, hasFar);
  if (tile.userData.coverage === coverage) return;
  tile.geometry.setIndex(ultraIndices(tx, tz, hasFar, tile.userData.split));
  tile.userData.coverage = coverage;
}
function refreshFarTile(tx, tz) {
  const tile = farTiles.get(`${tx},${tz}`);
  if (!tile) return;
  const hasFine = (cx, cz) => chunks.get(`${cx},${cz}`)?.group.visible;
  const coverage = farCoverage(tx, tz, hasFine);
  if (tile.userData.coverage === coverage) return;
  tile.geometry.setIndex(farIndices(tx, tz, hasFine, tile.userData.split));
  tile.userData.coverage = coverage;
}
function desired(job) {
  if (job.kind === 'water') return waterSystem.wants(job.lake.id);
  if (job.kind === 'distant-water') return true;
  const cx = Math.floor(vehicle.x / CHUNK), cz = Math.floor(vehicle.z / CHUNK);
  if (job.kind === 'ultra') return Math.max(Math.abs(job.cx - Math.floor(vehicle.x / ULTRA_SIZE)), Math.abs(job.cz - Math.floor(vehicle.z / ULTRA_SIZE))) <= ULTRA_VIEW;
  return job.kind === 'near' ? Math.max(Math.abs(job.cx - cx), Math.abs(job.cz - cz)) <= view + 1
    : Math.max(Math.abs(job.cx - Math.floor(vehicle.x / FAR_SIZE)), Math.abs(job.cz - Math.floor(vehicle.z / FAR_SIZE))) <= FAR_VIEW;
}
function streamWorld(force = false) {
  const cx = Math.floor(vehicle.x / CHUNK), cz = Math.floor(vehicle.z / CHUNK);
  if (!force && cx === lastCX && cz === lastCZ) return;
  const syncStarted = performance.now();
  lastCX = cx; lastCZ = cz;
  const waterJobs = profiler.measure('waterSync', () => waterSystem.sync(world, vehicle.x, vehicle.z));
  const fx = Math.floor(vehicle.x / FAR_SIZE), fz = Math.floor(vehicle.z / FAR_SIZE);
  for (const [key, chunk] of chunks) {
    const ring = Math.max(Math.abs(chunk.cx - cx), Math.abs(chunk.cz - cz));
    chunk.group.visible = ring <= view; if (chunk.riverMesh) chunk.riverMesh.visible = chunk.group.visible;
    if (ring > view + 1) { disposeChunk(chunk); chunks.delete(key); }
  }
  for (const [key, tile] of farTiles) {
    if (Math.max(Math.abs(tile.userData.cx - fx), Math.abs(tile.userData.cz - fz)) > FAR_VIEW) {
      disposeTile(tile); farTiles.delete(key);
    } else refreshFarTile(tile.userData.cx, tile.userData.cz);
  }
  const ux = Math.floor(vehicle.x / ULTRA_SIZE), uz = Math.floor(vehicle.z / ULTRA_SIZE);
  for (const [key, tile] of ultraTiles) {
    if (Math.max(Math.abs(tile.userData.cx - ux), Math.abs(tile.userData.cz - uz)) > ULTRA_VIEW) { disposeTile(tile); ultraTiles.delete(key); }
    else refreshUltraTile(tile);
  }
  const existing = new Set([...pending.values()].map(job => job.kind === 'water' ? `water:${job.lake.id}` : `${job.kind}:${job.cx},${job.cz}`));
  const queuedDistant = jobs.find(job => job.kind === 'distant-water');
  jobs = queuedDistant ? [queuedDistant] : [];
  function enqueue(kind, x, z, priority) {
    if ({ near: chunks, far: farTiles, ultra: ultraTiles }[kind].has(`${x},${z}`) || existing.has(`${kind}:${x},${z}`)) return;
    jobs.push({ kind, cx: x, cz: z, seed, synthwave: synthwave.on, generation, id: ++jobId, priority });
  }
  // Tiles ahead of a fast car or plane load first, in every tier.
  const speed = Math.hypot(vehicle.vx, vehicle.vz), ahead = (dx, dz) => speed > 1 && (dx || dz) ? (dx * vehicle.vx + dz * vehicle.vz) / (Math.hypot(dx, dz) * speed) * Math.min(speed / 40, 1) : 0;
  for (let dx = -view - 1; dx <= view + 1; dx++) for (let dz = -view - 1; dz <= view + 1; dz++) {
    const ring = Math.max(Math.abs(dx), Math.abs(dz));
    enqueue('near', cx + dx, cz + dz, (ring > view ? 100 : 0) + Math.hypot(dx, dz) - ahead(dx, dz) * 1.5);
  }
  // Far and horizon tiles interleave with near chunks instead of waiting for
  // all of them: at flying speed new near chunks never stop arriving.
  for (let dx = -FAR_VIEW; dx <= FAR_VIEW; dx++) for (let dz = -FAR_VIEW; dz <= FAR_VIEW; dz++) enqueue('far', fx + dx, fz + dz, 1 + Math.hypot(dx, dz) * 1.5 - ahead(dx, dz) * 1.5);
  for (let dx = -ULTRA_VIEW; dx <= ULTRA_VIEW; dx++) for (let dz = -ULTRA_VIEW; dz <= ULTRA_VIEW; dz++) enqueue('ultra', ux + dx, uz + dz, .5 + Math.hypot(dx, dz) - ahead(dx, dz));
  for (const lake of waterJobs) if (!existing.has(`water:${lake.id}`)) {
    jobs.push({ kind: 'water', lake, seed, synthwave: synthwave.on, generation, id: ++jobId,
      priority: 2 + Math.max(0, Math.hypot(lake.x - vehicle.x, lake.z - vehicle.z) - Math.max(lake.rx, lake.rz)) / CHUNK });
  }
  if (!queuedDistant && Math.hypot(vehicle.x - distantAt.x, vehicle.z - distantAt.z) > 500 && ![...pending.values()].some(job => job.kind === 'distant-water')) {
    distantAt = { x: vehicle.x, z: vehicle.z };
    jobs.push({ kind: 'distant-water', x: vehicle.x, z: vehicle.z, seed, synthwave: synthwave.on, generation, id: ++jobId, priority: 3 });
  }
  jobs.sort((a, b) => a.priority - b.priority);
  profiler.record('streamSync', performance.now() - syncStarted);
}
function worldReady() {
  for (let dx = -view; dx <= view; dx++) for (let dz = -view; dz <= view; dz++) if (!chunks.has(`${lastCX + dx},${lastCZ + dz}`)) return false;
  return farTiles.size === (FAR_VIEW * 2 + 1) ** 2 && ultraTiles.size === (ULTRA_VIEW * 2 + 1) ** 2 && waterSystem.ready && distantReady;
}
function drivable() {
  // Flight never touches chunk geometry: the surface is procedural. Pausing a
  // plane mid-air while scenery streams would only look like a hitch.
  if (vehicle.flying) return true;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (!chunks.has(`${lastCX + dx},${lastCZ + dz}`)) return false;
  return true;
}
function processStreaming() {
  if (!workers.length || streamError || natureError) return;
  const budgetStart = performance.now();
  // Worker messages are installed within a frame budget, rather than all at
  // once. At most two jobs per worker are in flight, keeping memory and upload work bounded.
  while (nature && completed.length && performance.now() - budgetStart < 4) {
    const job = completed.shift(); pending.delete(job.id);
    if (job.generation !== generation || !desired(job)) continue;
    if (job.kind === 'water') {
      profiler.measure('waterInstall', () => waterSystem.install(job.lake, job.water));
    } else if (job.kind === 'distant-water') {
      profiler.measure('distantWaterInstall', () => waterSystem.installDistant(job.water, job.ranges)); distantReady = true;
    } else if (job.kind === 'near') {
      buildChunk(job);
      { const chunk = chunks.get(`${job.cx},${job.cz}`); chunk.group.visible = Math.max(Math.abs(job.cx - lastCX), Math.abs(job.cz - lastCZ)) <= view; if (chunk.riverMesh) chunk.riverMesh.visible = chunk.group.visible; }
      refreshFarTile(Math.floor(job.cx / 4), Math.floor(job.cz / 4));
    } else if (job.kind === 'ultra') {
      const tile = new THREE.Mesh(geometryFromData(job.ground), terrainSurface(job.roadMap, ULTRA_SIZE, job.roadInfo));
      tile.position.set(job.cx * ULTRA_SIZE, 0, job.cz * ULTRA_SIZE);
      tile.userData = { cx: job.cx, cz: job.cz, split: job.ground.split };
      ultraTiles.set(`${job.cx},${job.cz}`, tile); refreshUltraTile(tile); scene.add(tile);
    } else {
      const tile = new THREE.Mesh(geometryFromData(job.ground), terrainSurface(job.roadMap, FAR_SIZE, job.roadInfo));
      tile.position.set(job.cx * FAR_SIZE, 0, job.cz * FAR_SIZE);
      tile.userData = { cx: job.cx, cz: job.cz, split: job.ground.split }; tile.receiveShadow = true;
      if (job.river) { tile.userData.river = waterSystem.riverMesh(job.river); scene.add(tile.userData.river); }
      farTiles.set(`${job.cx},${job.cz}`, tile); refreshFarTile(job.cx, job.cz); scene.add(tile);
      profiler.measure('propStandins', () => buildImpostors(tile, job.trees));
      landmarkQueue.push(tile); // built in a later frame with time to spare
      const parent = ultraTiles.get(`${Math.floor(job.cx / 4)},${Math.floor(job.cz / 4)}`); if (parent) refreshUltraTile(parent);
    }
  }
  // Landmark stand-ins for newly arrived far tiles: only when this frame's
  // installs left time, and stopping when 2.5 ms of it are gone.
  while (landmarkQueue.length && performance.now() - budgetStart < 1.5) {
    const tile = landmarkQueue[0];
    if (farTiles.get(`${tile.userData.cx},${tile.userData.cz}`) !== tile) { landmarkQueue.shift(); continue; } // already unloaded
    if (profiler.measure('landmarkStandins', () => stepLandmarkStandin(tile, budgetStart + 2.5))) landmarkQueue.shift();
    break;
  }
  profiler.record('streamInstall', performance.now() - budgetStart);
  const busy = [0, 0];
  for (const job of pending.values()) busy[laneOf(job)]++;
  for (let i = 0; i < jobs.length && (busy[0] < LANE_JOBS || busy[1] < LANE_JOBS);) {
    const job = jobs[i], lane = laneOf(job);
    if (!desired(job)) { jobs.splice(i, 1); continue; }
    if (busy[lane] >= LANE_JOBS) { i++; continue; }
    jobs.splice(i, 1); busy[lane]++; pending.set(job.id, job); workers[lane].postMessage(job);
  }
  if (loading) {
    const total = (view * 2 + 1) ** 2 + (FAR_VIEW * 2 + 1) ** 2 + (ULTRA_VIEW * 2 + 1) ** 2;
    const count = [...chunks.values()].filter(chunk => chunk.group.visible).length + farTiles.size + ultraTiles.size;
    // (The narrowest phones show "Preparing · 74%", beside the mode button.)
    $('startBtn').firstElementChild.innerHTML = carError ? 'Unable to load the car' : !nature ? 'Preparing scenery' : worldReady() && !carReady ? 'Preparing your car' : `<span>Preparing<span class="long"> the world</span> · ${Math.min(99, Math.floor(count / total * 100))}%</span>`;
    // (and the roads around the start are worked out, so none is built mid-drive)
    if (worldReady() && carReady && roadsReady) {
      loading = false; $('startBtn').disabled = false; $('startBtn').firstElementChild.textContent = started ? 'Keep exploring' : 'Start exploring';
      resetTiming(); resetCamera(); updateHUD(); drawMap();
      precompileShaders();
      profiler.record('worldLoad', performance.now() - loadingStarted);
      document.dispatchEvent(new Event('worldready'));
      if (resumeAfterLoad) resume();
      resumeAfterLoad = false;
    }
  }
}
// Build every shader while the loading screen is up, including objects not
// drawn yet (debris before the first crash, the car's ground shadow when you
// start in the air, grass when none is in view): three.js otherwise builds a
// shader the first time it is drawn, stalling that frame for 10–50 ms.
// Rivers and bridges are often out of sight at the start: their shaders are
// built at load with everything else.
const bridgeWarmup = new THREE.Mesh(new THREE.BufferGeometry(), bridgeMaterial);
bridgeWarmup.castShadow = bridgeWarmup.receiveShadow = true;
const roadsideWarmup = new THREE.Mesh(new THREE.BufferGeometry(), roadsideMaterial);
roadsideWarmup.castShadow = true;
// Every scenery model's material (and the far cherry's and palm's), as one zero-size instance each: a world
// with no cherry grove near the start would otherwise set up the textured
// cherry's shaders in the frame the first grove streams in (about 300 ms).
function natureWarmup() {
  const group = new THREE.Group(), seen = new Set();
  for (const variants of Object.values(nature.variants)) for (const model of variants) for (const { geometry, material, depthMaterial } of model.parts ?? [model]) {
    if (seen.has(material)) continue;
    seen.add(material); softenScenery(material, 'swap');
    const mesh = new THREE.InstancedMesh(geometry, material, 1);
    if (depthMaterial) mesh.customDepthMaterial = depthMaterial;
    mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  for (const [geometry, material] of [[standinShapes.blossom, blossomStandinMaterial], [nature.variants.tree[nature.palms.first].standin, palmStandinMaterial], [standinShapes.rock, glowStandinMaterial]]) {
    const standin = new THREE.InstancedMesh(geometry, material, 1);
    standin.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); standin.setColorAt(0, new THREE.Color(1, 1, 1));
    standin.frustumCulled = false; group.add(standin);
  }
  return group;
}
function precompileShaders() {
  softenScenery(roadsideMaterial, 'fade');
  const natureWarm = nature && natureWarmup();
  if (natureWarm) scene.add(natureWarm);
  renderer.compile(scene, camera);
  for (const warmup of [grass.warmup, waterSystem.riverWarmup, bridgeWarmup, roadsideWarmup]) renderer.compile(warmup, camera, scene);
  if (theme !== '16bit') motionBlur.compile();
  // Compiling isn't all: each shader finishes setting up on its first real
  // draw, which waits for the GPU (about 50 ms in all). So draw one frame now
  // as driving will: from the chase camera, through the blur, thrusters
  // firing. The menu view is drawn over it in the same task, so it never shows.
  const wasStarted = started; started = true;
  updateDesiredCamera(); camera.position.copy(desiredCamera); camera.lookAt(look); camera.updateMatrixWorld();
  if (plumes) for (const group of Object.values(plumes.groups)) for (const mesh of group.plumes) mesh.visible = true;
  lightning.warm(true); petals.warm(true); cycleTrail.warm(true);
  if (theme === '16bit') sixteenBit.render(scene, camera);
  else motionBlur.render(scene, camera, car, true);
  plumes?.update({}, 1, 0); lightning.warm(false); petals.warm(false); cycleTrail.warm(false);
  if (natureWarm) { scene.remove(natureWarm); natureWarm.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }
  started = wasStarted; resetCamera();
  if (!testMode && !muted) initAudio(false); // (test modes start muted)
}
function beginWorldLoad(continueDriving = false) {
  if (running) pause();
  for (const worker of workers) worker.terminate();
  generation++; pending.clear(); completed = []; jobs = []; landmarkQueue.length = 0;
  loading = true; resumeAfterLoad = continueDriving; running = false; streamError = null; loadingStarted = performance.now(); roadsReady = false;
  $('startBtn').disabled = true; resetTiming();
  for (const chunk of chunks.values()) disposeChunk(chunk); chunks.clear();
  for (const tile of farTiles.values()) disposeTile(tile); farTiles.clear();
  for (const tile of ultraTiles.values()) disposeTile(tile); ultraTiles.clear();
  terrain = createTerrain(world);
  waterSystem.clear(); distantAt = { x: Infinity, z: Infinity }; distantReady = false;
  workers = [0, 1].map(() => new Worker(new URL('./world-worker.mjs?v=review-1', import.meta.url), { type: 'module' }));
  const failed = message => { streamError = message; running = false; $('loadError').hidden = false; $('startBtn').firstElementChild.textContent = 'Unable to prepare the world'; };
  const received = ({ data }) => {
    if (data.generation !== generation) return;
    if (data.error) { failed(data.error); return; }
    profiler.record(data.kind === 'water' ? 'workerWater' : 'workerBuild', data.workMs); completed.push(data);
    // While the world loads there is no drive to keep smooth: install each
    // result as it arrives and hand the workers their next jobs, rather than once
    // per frame. Where frames are slow (software rendering, an old phone),
    // that keeps the workers busy instead of waiting on the screen. As in
    // frame(), the world is drawn once the moment it is ready.
    if (loading) { processStreaming(); if (!loading) render(0); }
  };
  for (const worker of workers) { worker.onerror = error => failed(error.message); worker.onmessage = received; }
  lastCX = lastCZ = Infinity; streamWorld(true);
}
function nearbyObstacles() {
  const cx = Math.floor(vehicle.x / CHUNK), cz = Math.floor(vehicle.z / CHUNK), result = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const chunk = chunks.get(`${cx + dx},${cz + dz}`); if (chunk) result.push(...chunk.props, ...chunk.barriers); }
  return result;
}

// The editable Blender model is exported as a locally bundled, animated glTF rig.
const car = new THREE.Group(); scene.add(car); car.rotation.order = 'YXZ';
let body = new THREE.Group(), wheelPivots = [], wheelSpinners = [];
let headMat = material('#f9efce'), brakeMat = material('#af3c25');
let carReady = false, carError = null, carTriangles = 0, carBatching = [];
let transformation = null, flightRig = null, propeller = null, propellerAngle = 0, turbine = null, turbineAngle = 0;
let shownAsset = null, plumes = null, trailEmitter = null, airBrake = 0, bikeLean = 0, lastFans = true; // the fans stay as you left them across swaps
// Each vehicle's model loads the first time it's chosen and is kept, so
// switching back is instant. The Roadster's thruster plumes are made with it.
const vehicleAssets = new Map(), loadedVehicles = new Set();
function loadVehicle(kind) {
  if (!vehicleAssets.has(kind)) vehicleAssets.set(kind, loadVehicleModel(renderer, kind, synthwave.on ? 'synthwave' : 'studio').then(asset => {
    if (asset.nozzles) asset.plumes = createThrusterPlumes(asset.nozzles);
    asset.model.traverse(o => { o.userData.vehicle = true; }); // into its own shadow map
    loadedVehicles.add(asset);
    return asset;
  }).catch(error => { vehicleAssets.delete(kind); throw error; }));
  return vehicleAssets.get(kind);
}
function showVehicle(asset) {
  if (shownAsset) car.remove(shownAsset.model);
  car.add(asset.model); shownAsset = asset;
  ({ body, wheelPivots, wheelSpinners, headMat, brakeMat, transformation, propeller, plumes } = asset); flightRig = asset.flight; turbine = asset.turbine ?? null;
  carTriangles = asset.triangles; carBatching = asset.batching; carReady = true; carError = null; bikeLean = 0;
  trailEmitter = asset.model.getObjectByName('Trail_Emitter') ?? null;
  if (!natureError && !streamError) $('loadError').hidden = true;
  // The Roadster is low and short: lamps near the nose, a smaller shadow.
  const roadster = asset.kind === 'roadster', cycle = asset.kind === 'lightcycle';
  headlight.position.set(0, cycle ? 1.05 : roadster ? .5 : 1.5, cycle ? 1.65 : roadster ? 2.3 : 2);
  headlight.color.set(cycle ? '#95e7ff' : '#ffe4b1'); setHeadlights(lightsOn);
  contact.scale.set(cycle ? .28 : roadster ? .66 : 1, cycle ? .60 : roadster ? .82 : 1, 1);
  airBrake = 0;
  if (asset.wing) poseRoadsterWing(asset.wing, 0);
  plumes?.update({}, 1, 0); // idle until the thrusters next fire
}
function vehicleFailed(error) {
  carError = error.message;
  $('loadError').hidden = false;
  $('startBtn').firstElementChild.textContent = 'Unable to load the car';
  console.error('Vehicle model failed to load:', error);
}
const bootVehicleKind = vehicleKind;
loadVehicle(bootVehicleKind).then(asset => {
  if (asset.kind !== vehicleKind) return;
  showVehicle(asset);
  setTimeout(() => { const order = availableVehicles(); loadVehicle(order[(order.indexOf(vehicleKind) + 1) % order.length]).catch(() => {}); }, 4000); // ready for V
}).catch(error => { if (!shownAsset && vehicleKind === bootVehicleKind) vehicleFailed(error); });
const headlight = new THREE.SpotLight('#ffe4b1', 0, 60, .5, .5, 1.2); headlight.position.set(0, 1.5, 2);
const lightTarget = new THREE.Object3D(); lightTarget.position.set(0, 0, 25); car.add(headlight, lightTarget); headlight.target = lightTarget;
const headlightAt = new THREE.Vector3(), headlightAim = new THREE.Vector3();
// Headlights come on by themselves at dusk and go off after sunrise, until you
// choose with L for the rest of the visit.
function setHeadlights(on) {
  headlight.intensity = on ? 75 : 0;
  headMat.emissiveIntensity = on ? 2 : .45;
  const shutters = shownAsset?.lampShutters;
  if (shutters) shutters.rotation.x = on ? shutters.userData.openAngle : 0;
}
// Soft contact shadow makes the height of jumps easy to judge.
const shadowCanvas = document.createElement('canvas'); shadowCanvas.width = shadowCanvas.height = 64;
const shadowContext = shadowCanvas.getContext('2d'), shadowGradient = shadowContext.createRadialGradient(32, 32, 2, 32, 32, 32);
shadowGradient.addColorStop(0, 'rgba(20,27,20,.36)'); shadowGradient.addColorStop(1, 'rgba(20,27,20,0)');
shadowContext.fillStyle = shadowGradient; shadowContext.fillRect(0, 0, 64, 64);
const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
contact.rotation.x = -Math.PI / 2; scene.add(contact);

// Left/right placement of a world point as heard from the camera.
const cameraRight = new THREE.Vector3(), shadowAhead = new THREE.Vector3(), farAhead = new THREE.Vector3();
function panAt(x, z) {
  cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
  const dx = x - camera.position.x, dz = z - camera.position.z;
  return Math.max(-1, Math.min(1, (dx * cameraRight.x + dz * cameraRight.z) / Math.max(4, Math.hypot(dx, dz)))) * .8;
}
const heard = { impact: 0, wingStrikes: 0, wingCrashes: 0, landings: vehicle.landings, surface: 'road', surfaceCheck: 0, contact: -10 };
function updateSound(throttle, splashes, dt) {
  const v = vehicle;
  if ((heard.surfaceCheck -= dt) <= 0) {
    heard.surfaceCheck = .25;
    heard.surface = v.onIce ? 'road' : v.onDirt ? 'dirt' : v.onRoad ? 'road' : world.desertAt(v.x, v.z) || world.frostAt(v.x, v.z) > .5 || world.waterAt(v.x, v.z) || world.lakesNear(v.x, v.z, 0).length ? 'sand' : 'dirt';
  }
  const slip = Math.abs(v.vx * Math.cos(v.heading) - v.vz * Math.sin(v.heading));
  audio.vehicle.update({ speed: v.speed, throttle, grounded: v.grounded, floating: v.floating, flying: v.flying, airspeed: v.airspeed, power: v.power, buffet: v.buffet, transform: v.transform, flight: v.flight, slip, surface: heard.surface, waterDepth: v.waterDepth, rain: weather.rain, snow: weather.snow, sand: weather.haze,
    electric: v.kind === 'roadster', cycle: v.kind === 'lightcycle', neon: v.neonBoost, wheelie: (v.wheelie ?? 0) / .68, lean: v.kind === 'lightcycle' ? Math.min(1, Math.abs(v.lean + v.turnLean) / CYCLE_MAX_LEAN) : 0, skimming: v.skimming, jumps: v.jumps, thrust: v.kind === 'roadster' ? Math.min(1, v.boost + v.lift + (v.overWater ? .25 : 0)) : v.kind === 'lightcycle' && v.flying ? Math.min(1, (v.power || 0) * .55 + (v.neonBoost ? .45 : 0)) * v.flight : 0 }, dt);
  // Events: a fresh rise in impact is a landing, bounce or knock; splashes come
  // from the water; the flight model counts wing strikes and scrapes.
  const decayed = heard.impact * Math.exp(-8 * dt);
  // A thump needs a quiet gap since the last contact. Skimming the ground in
  // flight, or a fast car hopping over rough ground, touches many times a
  // second: each touch restarts the gap, so a run of contacts thumps once, on
  // the first, and again only after a real time in the air. A car landing
  // makes no thump at all; only knocks against walls and props do.
  const t = audio.context.currentTime, landed = v.landings !== heard.landings;
  if (v.impact > decayed + .03 && !v.floating && !splashes.length) {
    const quiet = t - heard.contact; heard.contact = t;
    const worth = v.flightMode ? v.impact > .1 && quiet > 1.2 : !landed && v.impact > .1 && quiet > .5;
    if (worth) { audio.vehicle.thump(v.impact); audio.music.dip(v.impact * 1.5); }
  }
  heard.impact = v.impact; heard.landings = v.landings;
  for (const splash of splashes) { audio.vehicle.splash(splash.power, panAt(splash.x, splash.z)); if (splash.power > .5) audio.music.dip(.3); }
  if ((v.wingStrikes || 0) > heard.wingStrikes && v.lastStrike) audio.vehicle.strike(v.lastStrike.heavy, panAt(v.lastStrike.x, v.lastStrike.z));
  if ((v.wingCrashes || 0) > heard.wingCrashes) audio.vehicle.scrape(.8);
  heard.wingStrikes = v.wingStrikes || 0; heard.wingCrashes = v.wingCrashes || 0;
}
let audio = null;
// The music's level at full volume (the default, as are the effects): about
// 4 dB under the engine and road at a 100 km/h cruise and 8 dB under at full
// speed (measured at the output), so it carries the drive without covering
// the car.
const MUSIC_LEVEL = .15;
// Building the sound bank (synthesized engine, effects and breaks) takes
// 70–250 ms. It is built while the world loads, its context suspended until a
// click may start it (browsers require one), so pressing Start doesn't freeze.
// start: false builds it without starting it.
function initAudio(start = true) {
  if (audio) { if (start) audio.context.resume(); return; }
  try {
    const context = new AudioContext(), master = context.createGain(), limiter = context.createDynamicsCompressor();
    master.gain.value = muted ? 0 : 1;
    limiter.threshold.value = -10; limiter.knee.value = 12; limiter.ratio.value = 4;
    master.connect(limiter).connect(context.destination);
    // Two buses into the master (the mute) and its limiter: the effects, and
    // the music, set to sit under the engine and road at full volume.
    const sfx = context.createGain(); sfx.gain.value = running ? volumeGain(settings.sfxVolume) : 0; sfx.connect(master);
    const sounds = createVehicleAudio(context, sfx);
    const music = createMusic(context, master, { base: MUSIC_LEVEL, mood: () => ({ night: dayLight.night, roadster: vehicle.kind === 'roadster', synthwave: synthwave.on }) });
    music.setVolume(settings.musicVolume); music.setMenu(!running);
    audio = { context, master, sfx, music, vehicle: sounds, breaks: createBreakAudio(context, sfx, 8, sounds.echo), thunder: createThunder(context, sfx) };
  } catch {}
}
function syncSound() {
  $('soundBtn').innerHTML = `<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5Z"/>${muted ? '<path d="m16 9 5 6m0-6-5 6"/>' : '<path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>'}</svg>`;
  $('muteBtn').textContent = muted ? 'Muted' : 'Mute';
  $('muteBtn').setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound'); $('muteBtn').setAttribute('aria-pressed', String(muted));
  $('soundPanel').classList.toggle('muted', muted);
  for (const [key, id] of [['musicVolume', 'music'], ['sfxVolume', 'sfx']]) { $(`${id}Volume`).value = Math.round(settings[key] * 100); $(`${id}Value`).textContent = `${Math.round(settings[key] * 100)}%`; }
  syncTrack();
}
function syncTrack() {
  const track = audio?.music.track;
  $('trackTitle').textContent = muted ? 'Sound is muted' : settings.musicVolume <= 0 ? 'Music is off' : track ? track.title : 'Music starts with the drive';
  $('nextTrack').disabled = muted || !track;
}
function toggleSound() {
  muted = !muted; if (!muted) { initAudio(); startMusic(); }
  if (audio) { audio.master.gain.cancelScheduledValues(audio.context.currentTime); audio.master.gain.setValueAtTime(muted ? 0 : 1, audio.context.currentTime); }
  if (muted) audio?.music.stop(); // no streaming what can't be heard
  if (!testMode) try { localStorage.setItem('endless-drive-muted', muted ? '1' : '0'); } catch {} syncSound();
}
// Music starts with the first tap that may start it (Start, or the sound
// panel) and plays on from then, in the menu too. Tests stay quiet unless
// unmuted.
let musicWanted = false;
function startMusic() {
  if (!audio || muted || settings.musicVolume <= 0) return;
  musicWanted = true; audio.context.resume(); audio.music.start(); setTimeout(syncTrack, 50);
}
// The sound panel: opened by the speaker button, closed by it again, a tap
// outside or Escape. Its sliders change the music and effects buses live.
function openSoundPanel(open) {
  $('soundPanel').hidden = !open; $('soundBtn').setAttribute('aria-expanded', String(open));
  if (open) syncSound();
}
$('soundBtn').onclick = () => openSoundPanel($('soundPanel').hidden);
$('muteBtn').onclick = toggleSound;
$('nextTrack').onclick = () => { audio?.music.next(); setTimeout(syncTrack, 50); };
addEventListener('pointerdown', e => { if (!$('soundPanel').hidden && !e.target.closest('.top-actions')) openSoundPanel(false); });
for (const [key, id] of [['musicVolume', 'music'], ['sfxVolume', 'sfx']]) {
  const slider = $(`${id}Volume`);
  slider.addEventListener('input', () => {
    settings[key] = Number(slider.value) / 100; $(`${id}Value`).textContent = `${slider.value}%`;
    if (!muted) initAudio();
    if (audio) {
      if (key === 'musicVolume') { audio.music.setVolume(settings.musicVolume); if (settings.musicVolume > 0) startMusic(); }
      else if (running) audio.sfx.gain.setTargetAtTime(volumeGain(settings.sfxVolume), audio.context.currentTime, .05);
    }
    syncTrack();
  });
  // Let go: save, and hand the keyboard back to the game.
  slider.addEventListener('change', () => { saveSettings(); slider.blur(); });
}
function saveRecord() { bestDistance = Math.max(bestDistance, vehicle.distance); if (!testMode) try { localStorage.setItem('endless-drive-records', JSON.stringify({ distance: bestDistance })); } catch {} }
let toastTimer;
function toast(text) { $('toast').textContent = text; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600); }
function clearInput() { releaseSlider(false); releaseRing(false); keyStates.clear(); touchStates.clear(); for (const k in input) input[k] = false; document.querySelectorAll('[data-control]').forEach(el => el.classList.remove('active')); }
function syncInput() {
  for (const k of ['up', 'down', 'left', 'right', 'jump', 'brake']) input[k] = [...keyStates].some(code => keyMap[code] === k) || [...touchStates.values()].includes(k);
  const touches = [...touchStates.values()];
  for (const [axis, codes] of Object.entries(flightKeys)) input[axis] = codes.some(code => keyStates.has(code)) || touches.includes(flightTouch[axis]);
  input.simpleFlight = simpleFlight;
  // The Roadster's thrusters: hold F (HOVER) to lift, E (BOOST) to boost. The
  // Light Cycle: F for its neon boost, Q / E to lean, A / D to turn.
  const roadster = vehicle.kind === 'roadster', cycle = vehicle.kind === 'lightcycle';
  if (cycle) { input.up = keyStates.has('KeyW') || touches.includes('up'); input.down = keyStates.has('KeyS') || touches.includes('down'); }
  input.wheelieUp = cycle && (keyStates.has('ArrowDown') || touches.includes('wheelieUp')); // pull back to lift the front
  input.wheelieDown = cycle && (keyStates.has('ArrowUp') || touches.includes('wheelieDown'));
  input.lift = roadster && (keyStates.has('KeyF') || touches.includes('lift'));
  input.boost = (roadster || cycle) && (keyStates.has(cycle ? 'KeyF' : 'KeyE') || touches.includes('boost'));
  input.leanLeft = cycle && keyStates.has('KeyQ'); input.leanRight = cycle && keyStates.has('KeyE');
  // Analog axes add to the digital keys; physics clamps the combined value.
  // In the air the ring steers (x) and pitches (y, up climbs); otherwise the slider steers.
  // With tilt steering on, the phone's turn steers (and rolls) and its tilt
  // pitches, unless a finger is on the slider or ring.
  const tilted = tiltActive() ? tiltAxes(tilt.reading, tilt.neutral) : null;
  input.steer = ring.pointer !== null ? steerAxis(ring.x, settings.sensitivity) : slider.pointer !== null ? steerAxis(slider.value, settings.sensitivity) : tilted ? steerAxis(tilted.wheel, settings.sensitivity) : undefined;
  input.pitchAxis = ring.pointer !== null ? steerAxis(ring.y, settings.sensitivity) : tilted && (vehicle.flightMode || vehicle.flying) ? steerAxis(tilted.pitch, settings.sensitivity) : undefined;
}
const throttleInput = () => controlAxis(input.throttle, input.up, input.down);
function resume() {
  if ($('startBtn').disabled || upright() || contextLost) return;
  openSettings(false);
  running = true; started = true; resetTiming(); auto?.reset(performance.now());
  if (settings.tilt) { requestTilt(); tilt.neutral = null; } // re-centre the climb/dive tilt
  $('menu').classList.add('closed'); $('menu').inert = true; $('menu').setAttribute('aria-hidden', 'true');
  $('pauseBtn').hidden = false; $('switchBtn').hidden = false; document.body.classList.add('driving'); renderer.domElement.focus({ preventScroll: true });
  if (!muted) { initAudio(); startMusic(); }
  // The effects come back in; the music clears from behind the menu.
  if (audio) { audio.sfx.gain.setTargetAtTime(volumeGain(settings.sfxVolume), audio.context.currentTime, .05); audio.music.setMenu(false); }
}
function pause() {
  if (!running) return;
  running = false; clearInput(); saveRecord(); document.body.classList.remove('driving');
  // Behind the menu the car falls silent and the music plays on, muffled.
  if (audio) { audio.sfx.gain.setTargetAtTime(0, audio.context.currentTime, .08); audio.music.setMenu(true); }
  $('menu').classList.remove('closed'); $('menu').inert = false; $('menu').removeAttribute('aria-hidden'); $('pauseBtn').hidden = true; $('switchBtn').hidden = true;
  $('menuTitle').innerHTML = 'Room to<br><em>breathe.</em>'; $('menuCopy').innerHTML = 'Your road will still be here.<br>Pick up where you left off.';
  $('startBtn').firstElementChild.textContent = 'Keep exploring'; $('menuStats').hidden = false;
  $('pauseTools').hidden = false; syncTime();
  $('runDistance').textContent = (vehicle.distance / 1000).toFixed(2); $('bestDistance').textContent = (bestDistance / 1000).toFixed(2);
  $('startBtn').focus({ preventScroll: true });
}
function resetTiming() {
  motionBlur.reset();
  accumulator = 0; previousTime = performance.now(); frame.lastNow = previousTime;
  uiTime = mapTime = 0;
  vehiclePresentation.reset(vehicle);
  updateDesiredCamera();
  previousDesiredCamera.copy(desiredCamera); previousLook.copy(look);
  previousTargetFov = camera.fov;
}
// Keep the chase camera above the ground and in sight of the car. On steep
// ground a hillside can rise between them: the camera first moves in along
// its line to the car (keeping the same view angle), and only if that is not
// enough rises until its line of sight clears the terrain by a metre.
const sightPoint = new THREE.Vector3();
function sightBlocked(x, y, z, camX, camY, camZ) {
  let lift = 0;
  for (let i = 1; i < 8; i++) {
    const f = i / 8, py = y + (camY - y) * f;
    lift = Math.max(lift, (world.surface(x + (camX - x) * f, z + (camZ - z) * f) + 1 - py) / f);
  }
  return lift;
}
function keepCameraInView(x, y, z) {
  cameraPosition.y = Math.max(cameraPosition.y, world.surface(cameraPosition.x, cameraPosition.z) + 1.8);
  if (cameraMode === 2 && running) return; // the cockpit view sits in the car
  if (!sightBlocked(x, y, z, cameraPosition.x, cameraPosition.y, cameraPosition.z)) return;
  for (const k of [.85, .7, .55]) {
    sightPoint.set(x, y, z).lerp(cameraPosition, k);
    const lift = sightBlocked(x, y, z, sightPoint.x, sightPoint.y, sightPoint.z);
    if (!lift || k === .55) { cameraPosition.copy(sightPoint); cameraPosition.y += lift; return; }
  }
}
function resetCamera() {
  motionBlur.reset();
  updateDesiredCamera();
  cameraPosition.copy(desiredCamera); cameraTarget.copy(look);
  previousDesiredCamera.copy(desiredCamera); previousLook.copy(look);
  keepCameraInView(vehicle.x, vehicle.y + 1.2, vehicle.z);
  camera.position.copy(cameraPosition); camera.lookAt(cameraTarget);
}
function newWorld() {
  const continueDriving = running || resumeAfterLoad && loading;
  saveRecord(); clearInput(); seed = freshSeed(); world = createWorld(seed); world.setSynthwave(synthwave.on); vehicle = createVehicle(world, 0, 0, world.startHeading, vehicleKind);
  cycleTrail.clear(); debris.clear(); treeBreakage?.clear(); lightning.clear(); dust.clear(); petals.clear(); fallingSigns.length = 0; fallenSigns.clear(); audio?.breaks.clear(); audio?.vehicle.clear(); audio?.thunder.clear(); vapour.clear(); waterSpray.clear();
  const url = new URL(location.href); url.searchParams.set('seed', seed); history.replaceState(null, '', url);
  beginWorldLoad(continueDriving); resetCamera(); syncSeed(); updateHUD(); drawMap();
  reportedLanding = 0; reportedBoat = false; reportedFlying = false; reportedPlane = false; reportedWater = false; reportedEmpty = false; petalCheck = 0;
  Object.assign(telemetry, { vx: 0, vz: 0, at: 0, long: 0, lat: 0 });
  clouds.reset(seed); weather.clock = 0; weather.clouds = .38; if (!fixedTime) clock.hours = worldHour(seed); weather.check = 0; weather.rain = weather.snow = weather.sand = weather.blizzard = weather.haze = 0; $('runDistance').textContent = '0.00'; toast('A new road ahead. World ' + seed);
}
function syncSeed() { $('seedTxt').textContent = String(seed).padStart(6, '0'); }
$('startBtn').onclick = resume; $('pauseBtn').onclick = pause; $('newWorld').onclick = newWorld;
// The mode buttons, beside Start: each switches to another mode (remembered).
// To or from synth mode the land around the car is rebuilt for it, the car
// is that mode's own and the music moves on, and Start waits for you; 16-bit
// mode only draws the everyday world another way.
for (const button of document.querySelectorAll('.mode-switch')) button.onclick = () => {
  const next = button.dataset.theme, synth = next === 'synthwave', wasSynth = synthwave.on;
  if (!THEMES.includes(next) || next === theme) return;
  settings.theme = next; saveSettings();
  setTheme(next);
  if (synth !== wasSynth) {
    cycleTrail.clear();
    switchVehicle(vehicleForTheme(synth ? settings.synthVehicle : settings.vehicle, synth));
    if (audio?.music.playing) { audio.music.next(); setTimeout(syncTrack, 50); }
  }
  syncSettings();
  toast({ normal: 'Normal mode · day and night, weather and the wild', synthwave: 'Synth mode · an endless neon sunset', '16bit': '16-bit mode · big pixels, few colours' }[next]);
};
function recover() {
  if (profiler.measure('recovery', () => recoverVehicle(vehicle, world))) { reportedFlying = vehicle.flying; streamWorld(); resetTiming(); resetCamera(); updateHUD(); toast('Back on your wheels.'); }
  else toast('No clear ground nearby to recover onto.');
}
function toggleFly() {
  // The Light Cycle arms (G): it stays a bike until it is fast enough to leap,
  // then unfolds in the air. Disarmed up there, it folds and lands on its wheels.
  if (vehicle.kind === 'lightcycle') {
    const on = toggleCycleFlight(vehicle), launch = Math.round(CYCLE_LAUNCH_SPEED * 3.6);
    toast(on ? !vehicle.grounded ? 'Flight armed — it unfolds in the air' : Math.abs(vehicle.speed) >= CYCLE_LAUNCH_SPEED ? 'Lift-off' : `Flight armed — it leaps into the air at ${launch} km/h`
      : vehicle.flying ? 'Folding — it lands on its wheels' : 'Flight disarmed');
    updateHUD(); return;
  }
  if (vehicle.kind !== 'atlas') return;
  const on = toggleFlight(vehicle);
  toast(on ? vehicle.grounded || vehicle.floating ? `Wings out — lift off at ${Math.round(TAKEOFF_SPEED * 3.6)} km/h` : 'Wings out — glide!'
    : vehicle.flying ? 'Folding wings — touch down anywhere' : 'Wings stowed');
  updateHUD();
}
// On the Roadster FLY is HOVER, held like the other driving buttons.
$('flyBtn').addEventListener('pointerdown', e => {
  e.preventDefault(); if (!running) return;
  if (vehicle.kind !== 'roadster') { toggleFly(); return; }
  $('flyBtn').setPointerCapture(e.pointerId); touchStates.set(e.pointerId, 'lift'); $('flyBtn').classList.add('active'); syncInput();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) $('flyBtn').addEventListener(type, e => { if (touchStates.delete(e.pointerId)) { $('flyBtn').classList.remove('active'); syncInput(); } });
// 1–4 (or Time of day in the menu) jump to sunrise, noon, sunset or night;
// the clock carries on from there.
const TIME_PRESETS = [['Sunrise', 6.2], ['Noon', 12], ['Sunset', 17.8], ['Night', 22]];
let timePreset = -1;
function setTimeOfDay(index) {
  // Synthwave's sun never moves: whatever the clock says, it's a good time.
  if (synthwave.on) { toast("It's a good time · the sun stays put in synth mode"); return; }
  timePreset = index; const [name, hours] = TIME_PRESETS[index];
  clock.hours = hours; weather.check = 0;
  $('timeBtn').textContent = `${name} · ${clockLabel(hours)}`;
  toast(`${name} · ${clockLabel(hours)}`);
}
// The menu's time chip shows the clock where the drive stands (in synth
// mode, where the sun stays put, that it's a good time).
function syncTime() { $('timeBtn').textContent = synthwave.on ? "It's a good time" : clockLabel(clock.hours); }
$('timeBtn').onclick = () => setTimeOfDay((timePreset + 1) % TIME_PRESETS.length);
// T switches between full three-axis flight and the simple arcade controls
// (bank to turn, climb/dive, levels itself when released) for this visit.
function toggleFlightControls() {
  simpleFlight = !simpleFlight; syncInput();
  toast(simpleFlight ? coarse ? 'Simple flight · ring: sideways turns, up climbs, down dives · ↑↓ throttle' : 'Simple flight · A/D turn · Space/Shift climb and dive · W/S throttle'
    : coarse ? 'Full flight · ring: sideways rolls, up climbs, down dives · ↑↓ throttle' : 'Full flight · ↑/↓ pitch · A/D roll · Q/E yaw · W/S throttle');
  updateHUD();
}
$('simpleBtn').addEventListener('pointerdown', e => { e.preventDefault(); if (running) toggleFlightControls(); });
// Settings → Vehicle swaps among the current mode's vehicles where you are.
// Trip records carry over; from the air (or mid-transformation) the new car
// is set down on nearby clear ground.
const availableVehicles = () => vehicleOrder(synthwave.on);
let vehicleRequest = 0;
function switchVehicle(requested = null) {
  const order = availableVehicles();
  const kind = requested ?? order[(order.indexOf(vehicleKind) + 1) % order.length];
  if (!order.includes(kind) || kind === vehicleKind && carReady) return;
  const request = ++vehicleRequest;
  vehicleKind = kind;
  syncSettings();
  carReady = false;
  if (!loading) { $('startBtn').disabled = true; $('startBtn').firstElementChild.textContent = 'Preparing your car'; }
  loadVehicle(kind).then(asset => {
    if (request !== vehicleRequest || vehicleKind !== kind || !availableVehicles().includes(kind)) return;
    settings[synthwave.on ? 'synthVehicle' : 'vehicle'] = kind; saveSettings();
    showVehicle(asset);
    const was = vehicle, settled = (was.grounded || was.floating) && !was.flying && !(was.transform > 0 && was.transform < 1);
    vehicle = createVehicle(world, was.x, was.z, was.heading, kind);
    for (const key of ['distance', 'bestAir', 'bestJump', 'jumps', 'landings', 'rolls', 'smashed']) vehicle[key] = was[key];
    if (kind === 'roadster') vehicle.fans = lastFans; else if (was.kind === 'roadster') lastFans = was.fans;
    if (!settled) { recoverVehicle(vehicle, world); streamWorld(); }
    reportedBoat = vehicle.boatMode; reportedFlying = vehicle.flying; reportedPlane = vehicle.flightMode; reportedLanding = vehicle.landings;
    reportedWater = Boolean(vehicle.overWater || vehicle.skimming); reportedEmpty = kind === 'roadster' && !vehicle.gas;
    audio?.vehicle.clear(); Object.assign(telemetry, { vx: 0, vz: 0, at: 0, long: 0, lat: 0 });
    clearInput(); vehiclePresentation.reset(vehicle); resetCamera(); updateHUD();
    if (!loading) { $('startBtn').disabled = false; $('startBtn').firstElementChild.textContent = started ? 'Keep exploring' : 'Start exploring'; }
    toast(kind === 'lightcycle' ? 'Light Cycle · F neon boost · G fly · Q/E lean · ↓/↑ wheelie' : kind === 'roadster' ? 'Roadster · hold F to hover, E to boost' : 'ATLAS · it sails and flies');
  }).catch(error => {
    if (request !== vehicleRequest) return;
    if (shownAsset) {
      vehicleKind = shownAsset.kind; carReady = true; syncSettings();
      if (!loading) { $('startBtn').disabled = false; $('startBtn').firstElementChild.textContent = started ? 'Keep exploring' : 'Start exploring'; }
      toast('Unable to load that car — check your connection');
      console.error('Vehicle model failed to load:', error);
    } else vehicleFailed(error);
  });
}
// The garage (View cars on the menu): each car on a turntable, drawn on the
// game's canvas in place of the world while it's open, beside its ratings,
// figures and special features. Some features can be shown on the model.
const showroom = createShowroom(), garage = { open: false, index: 0, last: 0, pointer: null, x: 0, at: 0 };
setTheme(startTheme);
const FEATURE_ICONS = {
  wheelie: 'M4 21a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0ZM7.5 17.5 16 6M19 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7ZM3 21h19',
  lean: 'M3 21h18M16 19 9 5M6 8c2-2.5 5-3.5 8-3M18 8c-1-1.8-2.3-3-4-3',
  jump: 'M3 20h18M6 16l6-12 6 12M8 8l4-4 4 4',
  plane: 'M2 13.5 22 9l-1.5-2L13 9.5 8 4H6l3 6.5-4.5 1.3L3 10H2l1 3.5ZM7 20h12',
  boat: 'M3 14h18l-2.5 4.5h-13L3 14Zm3 0V9h9l3 5M9 9V5.5h4L15 9M2 21c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 4-1',
  climb: 'M2 20h20L14 6l-3.5 5-2-2.5L2 20Zm12-14 2-2.5 2 2.5',
  boost: 'M4 8l4 4-4 4m6-8 4 4-4 4m6-8 4 4-4 4',
  hover: 'M5 15h14l-1.5-4h-11L5 15Zm2 3v3m10-3v3M12 2v6m-3-3 3-3 3 3',
  water: 'M4 13h16l-2-4H6l-2 4ZM2 18c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 4-1M2 22c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 4-1',
  fans: 'M12 12m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 10c0-4 1-7 4-7 2 0 2 3-1 5M14 12c4 0 7 1 7 4 0 2-3 2-5-1M12 14c0 4-1 7-4 7-2 0-2-3 1-5M10 12c-4 0-7-1-7-4 0-2 3-2 5 1',
  wing: 'M3 16h18M5 16l1-6h12l1 6M4 10h16l-1-3H5l-1 3Z',
};
const garageKind = () => availableVehicles()[garage.index];
// A scene to the screen. In 16-bit mode: through its own small target
// (never blurred). Otherwise through the motion blur where asked for
// (blur; car is kept sharp, floorLift: see motion-blur.mjs); on computers
// through its target either way.
function present(target, view, car = null, blur = false, floorLift = 0) {
  if (theme === '16bit') { sixteenBit.render(target, view); motionBlur.reset(); drawStats = sixteenBit.stats; }
  else if (blur || !screenMultisampled) { motionBlur.render(target, view, car, blur, floorLift); drawStats = motionBlur.stats; }
  else { renderer.render(target, view); motionBlur.reset(); drawStats = renderer.info.render; }
}
const drawPlain = (target, view) => present(target, view);
function renderGarage() {
  const now = performance.now(), dt = Math.min(.1, (now - garage.last) / 1000);
  garage.last = now;
  // The showroom has its own lights: not the sunset's exposure lift (daylight.mjs).
  renderer.toneMappingExposure = dayLight.exposure / (dayLight.lift ?? 1);
  for (const asset of loadedVehicles) asset.reflect(1); // the showroom's own light
  showroom.render(drawPlain, dt, { width: innerWidth, height: innerHeight, pixels: renderer.domElement.height }, stage.getBoundingClientRect());
}
function syncGaragePreview() {
  const shown = showroom.kind === garageKind() ? showroom.previewing : null;
  for (const button of $('garageFeatures').querySelectorAll('[data-preview]')) {
    const on = button.dataset.preview === shown;
    button.setAttribute('aria-pressed', String(on)); button.querySelector('em').textContent = on ? 'SHOWING' : 'SHOW ME';
  }
}
function showGarageCar() {
  const kind = garageKind(), spec = VEHICLE_SPECS[kind];
  $('garage').dataset.car = kind; garageScroll.scrollTop = 0; garageScroll.classList.remove('scrolled');
  $('garageCount').textContent = `${garage.index + 1} / ${availableVehicles().length}`;
  $('garageName').textContent = spec.name; $('garageModel').textContent = spec.model; $('garageTagline').textContent = spec.tagline;
  $('garageRatings').innerHTML = spec.ratings.map(r => `<div><dt>${r.label}</dt><dd><span class="meter" role="meter" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${r.score}" aria-label="${r.label}: ${r.score} out of 10">${Array.from({ length: 10 }, (_, i) => `<i${i < r.score ? ' class="on"' : ''} style="--n:${i}"></i>`).join('')}</span><b>${r.score}<small>/10</small></b><small>${r.detail}</small></dd></div>`).join('');
  $('garageFeatures').innerHTML = spec.features.map(f => {
    const shows = PREVIEWS[kind].includes(f.key), tag = shows ? 'button' : 'div';
    return `<li><${tag} class="feature"${shows ? ` type="button" data-preview="${f.key}" aria-pressed="false"` : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${FEATURE_ICONS[f.key]}"/></svg><span><b>${f.title}${f.keys ? `<kbd>${f.keys === 'auto' ? 'AUTOMATIC' : f.keys}</kbd>` : ''}${shows ? '<em>SHOW ME</em>' : ''}</b><span>${f.text}</span></span></${tag}></li>`;
  }).join('');
  const current = kind === vehicleKind;
  $('garageDrive').firstElementChild.textContent = current ? `Your ${kind === 'lightcycle' ? 'bike' : 'car'} · back to menu` : `Choose the ${spec.name}`;
  $('garageDrive').lastElementChild.textContent = current ? '✓' : '↗';
  $('garageLoading').hidden = showroom.kind === kind;
  loadVehicle(kind).then(asset => {
    if (!garage.open || garageKind() !== kind) return;
    showroom.show(asset); $('garageLoading').hidden = true; syncGaragePreview();
  }).catch(() => { if (garageKind() === kind) $('garageLoading').textContent = 'This car couldn’t load.'; });
}
function openGarage() {
  if (garage.open || running) return;
  openSettings(false);
  garage.open = true; garage.index = Math.max(0, availableVehicles().indexOf(vehicleKind)); garage.last = performance.now();
  $('garage').hidden = false; document.body.classList.add('garage'); $('menu').inert = true;
  showGarageCar(); $('garageBack').focus({ preventScroll: true });
}
function closeGarage() {
  if (!garage.open) return;
  garage.open = false; garage.pointer = null;
  $('garage').hidden = true; document.body.classList.remove('garage'); $('menu').inert = false;
  render(0); $('garageBtn').focus({ preventScroll: true });
}
function stepGarage(by) { garage.index = (garage.index + by + availableVehicles().length) % availableVehicles().length; showGarageCar(); }
const garageScroll = $('garage').querySelector('.garage-scroll');
garageScroll.addEventListener('scroll', () => garageScroll.classList.toggle('scrolled', garageScroll.scrollTop > 2), { passive: true });
$('garageBtn').onclick = openGarage; $('garageBack').onclick = closeGarage;
$('garagePrev').onclick = () => stepGarage(-1); $('garageNext').onclick = () => stepGarage(1);
$('garageDrive').onclick = () => { if (garageKind() !== vehicleKind) switchVehicle(garageKind()); closeGarage(); };
$('garageFeatures').addEventListener('click', e => {
  const button = e.target.closest('[data-preview]');
  if (button && showroom.kind === garageKind()) { showroom.preview(button.dataset.preview); syncGaragePreview(); }
});
// Drag the stage to turn the car; a flick keeps it turning for a moment.
const stage = $('garage').querySelector('.garage-stage');
stage.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; garage.pointer = e.pointerId; garage.x = e.clientX; garage.at = e.timeStamp; stage.setPointerCapture(e.pointerId); stage.classList.add('turning'); });
stage.addEventListener('pointermove', e => {
  if (e.pointerId !== garage.pointer) return;
  showroom.drag(e.clientX - garage.x, (e.timeStamp - garage.at) / 1000); garage.x = e.clientX; garage.at = e.timeStamp;
});
const endTurn = e => { if (e.pointerId === garage.pointer) { garage.pointer = null; stage.classList.remove('turning'); } };
stage.addEventListener('pointerup', endTurn); stage.addEventListener('pointercancel', endTurn);
// G (or FANS on touch) switches the Roadster's suction fans: on, it grips
// through corners and up steep faces and stays down over crests; off, it
// handles like any car and leaves crests in big jumps.
function toggleFans() {
  if (vehicle.kind !== 'roadster') return;
  vehicle.fans = !vehicle.fans;
  toast(vehicle.fans ? 'Suction fans on · grip for corners and climbs' : 'Suction fans off · normal grip, big jumps off crests');
  updateHUD();
}
$('fanBtn').addEventListener('pointerdown', e => { e.preventDefault(); if (running) toggleFans(); });
function cycleCamera() {
  cameraMode = (cameraMode + 1) % 3; resetCamera();
  $('cameraBtn').textContent = 'Camera: ' + ['Chase', 'Wide', 'Bonnet'][cameraMode];
  toast(['Chase camera', 'Wide camera', 'Bonnet camera'][cameraMode]);
}
$('recoverBtn').onclick = () => { recover(); resume(); };
$('cameraBtn').onclick = cycleCamera;
document.querySelector('.brand').onclick = e => { e.preventDefault(); if (running) pause(); };
$('copySeed').onclick = async () => {
  const url = new URL(location.href); url.searchParams.set('seed', seed);
  try { await navigator.clipboard.writeText(url.href); toast('World link copied. Bring a friend.'); } catch { history.replaceState(null, '', url); toast('Your world link is in the address bar.'); }
};
addEventListener('keydown', e => {
  // The sound panel keeps its own keys (arrows move a slider); Escape closes it.
  if (!$('soundPanel').hidden) {
    if (e.code === 'Escape') { e.preventDefault(); openSoundPanel(false); $('soundBtn').focus(); return; }
    if (e.target.closest?.('#soundPanel') && e.code !== 'KeyM') return;
  }
  if (garage.open) {
    if (e.code === 'Escape') { e.preventDefault(); closeGarage(); }
    if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !e.repeat) { e.preventDefault(); stepGarage(e.code === 'ArrowRight' ? 1 : -1); }
    if (e.code === 'KeyM' && !e.repeat) toggleSound();
    return;
  }
  if (e.code === 'Escape' && !$('settingsSheet').hidden) { e.preventDefault(); openSettings(false); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); if (!e.repeat && started) running ? pause() : resume(); return; }
  if (keyMap[e.code]) {
    if (running) {
      e.preventDefault();
      // Queue the edge at event time: a quick tap can begin AND end between
      // physics ticks, especially on a slower display or while streaming.
      if (e.code === 'Space' && !e.repeat) vehicle.jumpBuffer = .16;
      keyStates.add(e.code); syncInput();
    }
    return;
  }
  if (e.repeat) return;
  if (e.code === 'KeyM') toggleSound();
  if (!running) return;
  if (e.code === 'KeyC') cycleCamera();
  if (e.code === 'KeyV') switchVehicle();
  if (e.code === 'KeyG') { if (vehicle.kind === 'lightcycle') toggleFly(); else toggleFans(); }
  if (e.code === 'KeyR') recover();
  if (e.code === 'KeyF') {
    if (vehicle.kind === 'lightcycle') vehicle.neonRequested = true; // a quick tap can fall between physics ticks
    if (vehicle.kind !== 'atlas') { keyStates.add(e.code); syncInput(); } else toggleFly();
  }
  if (e.code === 'KeyT') toggleFlightControls();
  const preset = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[e.code];
  if (preset !== undefined) setTimeOfDay(preset);
  if (e.code === 'KeyN') newWorld();
  if (e.code === 'KeyL') { lightsOn = !lightsOn; lightsChosen = true; setHeadlights(lightsOn); toast(lightsOn ? 'Headlights on' : 'Headlights off'); }
});
addEventListener('keyup', e => { keyStates.delete(e.code); syncInput(); });
// Away (another tab or another app, a locked phone): everything stops, music
// included, and picks up again when the page is back in front. Switching
// apps leaves the page visible, so losing focus counts as away too.
function setAway(away) {
  if (away) { pause(); if (audio) { audio.music.stop(); audio.context.suspend(); } }
  else if (audio && !muted && musicWanted) { audio.context.resume(); audio.music.start(); }
}
addEventListener('blur', () => { clearInput(); setAway(true); });
addEventListener('focus', () => { if (!document.hidden) setAway(false); });
document.addEventListener('visibilitychange', () => setAway(document.hidden || !document.hasFocus()));
addEventListener('beforeunload', saveRecord);
for (const el of document.querySelectorAll('[data-control]')) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); if (!running) return; el.setPointerCapture(e.pointerId); if (el.dataset.control === 'jump') vehicle.jumpBuffer = .16; if (el.dataset.control === 'boost' && vehicle.kind === 'lightcycle') vehicle.neonRequested = true; touchStates.set(e.pointerId, el.dataset.control); el.classList.add('active'); syncInput(); });
  const release = e => { touchStates.delete(e.pointerId); el.classList.remove('active'); syncInput(); };
  el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('lostpointercapture', release);
}
// Keep keyboard focus within the visible menu (or garage) without trapping gameplay controls.
for (const dialog of [$('menu'), $('garage')]) dialog.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const buttons = [...dialog.querySelectorAll('button:not([disabled])')].filter(b => b.offsetParent !== null);
  const first = buttons[0], last = buttons.at(-1);
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

// The graphics level (levels[index]), or 16-bit mode's own in place of it.
function applyQuality(index) {
  qualityLevel = index;
  const sixteen = theme === '16bit', level = sixteen ? SIXTEEN_BIT : levels[index];
  fitRenderer();
  sun.castShadow = level.shadow > 0;
  // 16-bit mode gives back what it doesn't draw with: the shadow maps and
  // the motion blur's full-size targets (each is made again when next used).
  if (sixteen) { for (const light of [sun, farSun, vehicleSun]) { light.shadow.map?.dispose(); light.shadow.map = null; } motionBlur.release(); }
  if (level.shadow && sun.shadow.mapSize.x !== level.shadow) {
    sun.shadow.mapSize.setScalar(level.shadow);
    // Three.js only allocates the shadow target once; release it to resize.
    sun.shadow.map?.dispose(); sun.shadow.map = null;
  }
  setFarShadow(level.farShadow);
  grass.setQuality(level.grass);
  // Distant stand-ins are skipped on Low (real props fade out instead).
  impostorsEnabled = index > 0 || sixteen; standinUniform.value = impostorsEnabled ? 1 : 0; swapScaleUniform.value = sixteen ? SIXTEEN_BIT.swap : 1;
  weatherFx.setDensity(sixteen ? .35 : [.35, .6, .8, 1][index]); petals.setDensity(sixteen ? .35 : [.35, .6, .8, 1][index]);
  for (const tile of farTiles.values()) for (const mesh of tile.userData.impostors?.meshes ?? []) mesh.visible = impostorsEnabled;
  // Low draws one wave layer with no reflected clouds, sparkle or caustics.
  waterSystem.setDetail(index > 0 && !sixteen);
  syncSettings();
}
const qualityNames = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' };
// A settings row keeps its label; only its value (the <b>) changes.
const settingValue = (id, text) => { $(id).querySelector('b').textContent = text; };
function syncSettings() {
  const level = levels[qualityLevel].name;
  settingValue('qualityBtn', theme === '16bit' ? '16-bit' : `${qualityNames[settings.quality]}${auto ? ` · ${level === 'medium+' ? 'Medium+' : qualityNames[level]}` : ''}`);
  $('sensitivity').value = Math.round(settings.sensitivity * 100);
  $('sensitivityValue').textContent = `${Math.round(settings.sensitivity * 100)}%`;
  settingValue('tiltBtn', settings.tilt ? 'On' : 'Off'); $('tiltBtn').setAttribute('aria-pressed', String(settings.tilt));
  document.body.classList.toggle('tilt', settings.tilt);
  const roadster = vehicleKind === 'roadster', cycle = vehicleKind === 'lightcycle';
  $('touchGuide').textContent = cycle ? `${settings.tilt ? 'Turn the phone like a steering wheel to steer' : 'Slide the left control to steer'}, and the bike leans with you. LIFT and LOWER above it work the front wheel, with JUMP beside it. ↑ accelerates with BOOST above it for a neon burst to 500 km/h, and ↓ brakes or reverses with DRIFT above it. Water fires the boost and you ride across.` : roadster ? `${settings.tilt ? 'Turn the phone like a steering wheel to steer; Jump and Fans sit at the left.' : 'Slide the left control to steer; Jump and Fans sit just above it.'} ↑ accelerates with BOOST above it for a burst of speed, ↓ brakes or reverses with DRIFT above it, and HOVER beside them lifts you off on the thrusters while held.`
    : settings.tilt ? 'Turn the phone like a steering wheel to steer; Jump and Drift sit at the left. ↑ accelerates, ↓ brakes or reverses, and FLY is beside them. In the air, turn to roll and tilt the top toward you to climb, away to dive; the ring works too.'
    : 'Slide the left control to steer; Jump and Drift sit just above it. ↑ accelerates, ↓ brakes or reverses, and FLY is beside them. In the air the slider becomes a ring: drag up to climb, down to dive, sideways to roll.';
  for (const button of document.querySelectorAll('[data-vehicle]')) button.setAttribute('aria-pressed', String(button.dataset.vehicle === vehicleKind));
  document.body.classList.toggle('roadster', roadster);
  document.body.classList.toggle('lightcycle', cycle);
  const copy = $('menuVehicleCopy');
  if (copy) copy.innerHTML = cycle ? 'Your Light Cycle leaves a wall of light behind it.<br>F neon boost to 500 km/h · G fly · Q/E lean · ↓/↑ front lift.' : roadster ? 'Your Roadster skims lakes on its thrusters.<br>Hold F to hover, E to boost.' : 'Find a lake. Your car becomes a boat.<br>Press F (or FLY) and it takes to the sky.';
  $('menuFly').innerHTML = roadster ? '<kbd>F</kbd> HOVER' : cycle ? '<kbd>G</kbd> FLY' : '<kbd>F</kbd> FLY';
  settingValue('perfBtn', settings.perfMeter ? 'On' : 'Off'); $('perfBtn').setAttribute('aria-pressed', String(Boolean(settings.perfMeter)));
  const blurs = settings.motionBlur && !blurShed && theme !== '16bit'; // (16-bit mode never blurs)
  settingValue('blurBtn', blurs ? 'On' : settings.motionBlur && blurShed ? 'Off (Auto)' : 'Off'); $('blurBtn').setAttribute('aria-pressed', String(blurs));
}
$('qualityBtn').onclick = () => {
  if (theme === '16bit') { toast('16-bit mode has its own graphics · leave it to choose'); return; }
  settings.quality = QUALITY_PRESETS[(QUALITY_PRESETS.indexOf(settings.quality) + 1) % QUALITY_PRESETS.length];
  applyQuality(startQuality()); saveSettings();
  toast(settings.quality === 'auto' ? 'Auto graphics adjust to your device' : `${qualityNames[settings.quality]} graphics`);
};
$('perfBtn').onclick = () => {
  settings.perfMeter = !settings.perfMeter; perfMeter.setVisible(settings.perfMeter); saveSettings(); syncSettings();
  toast(settings.perfMeter ? 'FPS meter on' : 'FPS meter off');
};
// Picking a vehicle in the menu swaps it in.
for (const button of document.querySelectorAll('[data-vehicle]')) button.onclick = () => { if (button.dataset.vehicle !== vehicleKind) switchVehicle(button.dataset.vehicle); };
// The settings sheet: opened from the menu, closed by Done, Escape, a tap
// outside it, starting the drive or opening the garage.
function openSettings(open) {
  if ($('settingsSheet').hidden === !open) return;
  $('settingsSheet').hidden = !open; $('settingsBtn').setAttribute('aria-expanded', String(open)); document.body.classList.toggle('sheet-open', open);
  if (open) $('settingsSheet').querySelector('button.setting').focus({ preventScroll: true });
  else if ($('settingsSheet').contains(document.activeElement)) $('settingsBtn').focus({ preventScroll: true });
}
$('settingsBtn').onclick = () => openSettings($('settingsSheet').hidden);
// Large screens with a mouse have room for Graphics, Motion blur and the FPS
// meter in the menu's own list, a click from the menu rather than two:
// they move there, and the Settings row (with nothing left in its sheet)
// steps aside. Smaller screens keep them in the sheet.
const inlineSettings = matchMedia('(min-width: 900px) and (min-height: 620px) and (hover: hover) and (pointer: fine)');
const menuSettings = ['qualityBtn', 'blurBtn', 'perfBtn'].map($);
function placeSettings() {
  if (inlineSettings.matches) { openSettings(false); $('settingsBtn').before(...menuSettings); }
  else $('settingsSheet').querySelector('.sheet-head').after(...menuSettings);
  document.body.classList.toggle('settings-inline', inlineSettings.matches);
}
inlineSettings.addEventListener('change', placeSettings); placeSettings();
$('settingsClose').onclick = () => openSettings(false);
addEventListener('pointerdown', e => { if (!$('settingsSheet').hidden && !e.target.closest('#settingsSheet, #settingsBtn')) openSettings(false); });
// V or the header's ⇄ button switches cars mid-drive.
$('switchBtn').onclick = () => { if (running) { switchVehicle(); renderer.domElement.focus({ preventScroll: true }); } };
$('blurBtn').onclick = () => {
  if (theme === '16bit') { toast('16-bit mode never blurs'); return; }
  // Pressed while Auto has it off, it comes back on (and Auto leaves it).
  settings.motionBlur = blurShed || !settings.motionBlur; blurShed = false; settings.motionBlurChosen = true; saveSettings(); syncSettings();
  toast(settings.motionBlur ? 'Motion blur on' : 'Motion blur off');
};
$('sensitivity').oninput = e => { settings.sensitivity = clamp(Number(e.target.value) / 100, .5, 1.5); saveSettings(); syncSettings(); };

// Tilt steering (phones): turn the phone like a steering wheel. The reading
// comes from deviceorientation (see tilt.mjs); iPhones only send it once the
// player allows motion access, which must be asked from a tap.
const tilt = { reading: null, neutral: null, at: 0, permitted: typeof DeviceOrientationEvent === 'undefined' ? false : typeof DeviceOrientationEvent.requestPermission !== 'function' };
// Fresh readings only: a sensor that stops sending stops steering.
const tiltActive = () => settings.tilt && tilt.reading !== null && performance.now() - tilt.at < 500;
const screenAngle = () => ((screen.orientation?.angle ?? window.orientation ?? 0) % 360 + 360) % 360;
async function requestTilt() {
  if (tilt.permitted || typeof DeviceOrientationEvent === 'undefined') return tilt.permitted;
  try { tilt.permitted = await DeviceOrientationEvent.requestPermission() === 'granted'; } catch { tilt.permitted = false; }
  return tilt.permitted;
}
addEventListener('deviceorientation', e => {
  if (!settings.tilt || e.beta === null || e.gamma === null) return;
  const next = readTilt(e.beta, e.gamma, screenAngle());
  // Light smoothing takes the jitter out of cheaper sensors (about 50 ms).
  if (tilt.reading && performance.now() - tilt.at < 200) for (const k of ['wheel', 'lean', 'grip']) next[k] = tilt.reading[k] + (next[k] - tilt.reading[k]) * .4;
  tilt.reading = next; tilt.at = performance.now(); tilt.neutral ??= next.lean;
  syncInput();
});
$('tiltBtn').onclick = async () => {
  if (settings.tilt) { settings.tilt = false; tilt.reading = null; saveSettings(); syncSettings(); syncInput(); toast('Tilt steering off · slide to steer'); return; }
  if (!await requestTilt()) { toast('Tilt needs motion access · allow it in your browser settings'); return; }
  settings.tilt = true; tilt.neutral = null; saveSettings(); syncSettings();
  toast('Tilt steering on · turn the phone like a wheel');
  setTimeout(() => { if (settings.tilt && tilt.reading === null) { settings.tilt = false; saveSettings(); syncSettings(); toast('No tilt sensor found on this device'); } }, 1500);
};

// Steering slider in place of the ← → buttons. The track is fixed: the value
// is read from its center, and the knob stops at either end however far the
// finger travels.
const slider = { el: $('steerSlider'), pointer: null, value: 0 };
function releaseSlider(sync = true) {
  if (slider.pointer === null) return;
  slider.pointer = null; slider.value = 0;
  slider.el.classList.remove('active'); slider.el.querySelector('i').style.transform = ''; slider.el.setAttribute('aria-valuenow', '0');
  if (sync) syncInput();
}
function moveSlider(e) {
  const track = slider.el.getBoundingClientRect(), travel = (track.width - slider.el.querySelector('i').offsetWidth) / 2;
  slider.value = clamp((e.clientX - (track.left + track.width / 2)) / travel, -1, 1);
  slider.el.querySelector('i').style.transform = `translateX(${slider.value * travel}px)`;
  slider.el.setAttribute('aria-valuenow', String(Math.round(slider.value * 100)));
  syncInput();
}
slider.el.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (!running || slider.pointer !== null) return;
  slider.el.setPointerCapture(e.pointerId); slider.pointer = e.pointerId;
  slider.el.classList.add('active'); moveSlider(e);
});
slider.el.addEventListener('pointermove', e => { if (e.pointerId === slider.pointer) moveSlider(e); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) slider.el.addEventListener(type, e => { if (e.pointerId === slider.pointer) releaseSlider(); });
// The flight ring replaces the slider in the air. Its base is fixed: the knob
// follows the finger inside the ring and stops at its edge.
const ring = { el: $('flightRing'), pointer: null, x: 0, y: 0 };
function releaseRing(sync = true) {
  if (ring.pointer === null) return;
  ring.pointer = null; ring.x = ring.y = 0;
  ring.el.classList.remove('active'); ring.el.querySelector('i').style.transform = ''; ring.el.setAttribute('aria-valuenow', '0');
  if (sync) syncInput();
}
function moveRing(e) {
  const box = ring.el.getBoundingClientRect(), reach = (box.width - ring.el.querySelector('i').offsetWidth) / 2;
  let x = (e.clientX - (box.left + box.width / 2)) / reach, y = (e.clientY - (box.top + box.height / 2)) / reach;
  const length = Math.hypot(x, y); if (length > 1) { x /= length; y /= length; }
  ring.x = x; ring.y = y;
  ring.el.querySelector('i').style.transform = `translate(${x * reach}px, ${y * reach}px)`;
  ring.el.setAttribute('aria-valuenow', String(Math.round(-y * 100)));
  syncInput();
}
ring.el.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (!running || ring.pointer !== null) return;
  ring.el.setPointerCapture(e.pointerId); ring.pointer = e.pointerId;
  ring.el.classList.add('active'); moveRing(e);
});
ring.el.addEventListener('pointermove', e => { if (e.pointerId === ring.pointer) moveRing(e); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) ring.el.addEventListener(type, e => { if (e.pointerId === ring.pointer) releaseRing(); });

// Phones in landscape play fullscreen. Browsers only allow it from a tap, so
// the next tap (on anything) asks for it; turning back to portrait leaves it.
// (iPhone Safari has no page fullscreen: added to the home screen, the game
// opens fullscreen instead.)
const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement;
function enterFullscreen() {
  if (!coarse || !landscape.matches || fullscreenElement() || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) return;
  const root = document.documentElement, request = root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen?.();
  request?.catch?.(() => {});
}
addEventListener('pointerdown', enterFullscreen, { capture: true });
landscape.addEventListener('change', () => { if (!landscape.matches && fullscreenElement()) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)?.catch?.(() => {}); });
// Phones don't play upright: a notice asks to turn the phone sideways, and
// the drive pauses until it is.
function syncOrientation() {
  document.body.classList.toggle('upright', upright());
  if (upright()) pause();
}
landscape.addEventListener('change', syncOrientation); syncOrientation();

const mapContext = $('minimap').getContext('2d');
function drawMap() {
  const mapStarted = performance.now();
  // The map zooms out as the plane climbs, so the view below stays useful.
  const altitude = Math.max(0, vehicle.y - world.surface(vehicle.x, vehicle.z));
  const ctx = mapContext, w = 288, h = 240, range = 155 * (1 + Math.min(1.6, altitude / 120)), scale = w / (2 * range), step = 12;
  // Synthwave draws it in neon: dark violet land, teal on the heights, pink water and cyan roads.
  const neon = synthwave.on, water = neon ? '#b02a74' : '#548c99', ice = neon ? '#e07ab4' : '#a8cad6';
  ctx.fillStyle = neon ? '#140726' : '#32493b'; ctx.fillRect(0, 0, w, h);
  for (let iy = 0; iy < h; iy += step) for (let ix = 0; ix < w; ix += step) {
    // Sampled at the nearest 4 m grid point, whose height is cached: between
    // grid points every sample was a full terrain evaluation (480 a redraw).
    // Sampled at the nearest 4 m grid point, whose height is cached: between
    // grid points every sample was a full terrain evaluation (480 a redraw).
    const x = Math.round((vehicle.x - (ix - w / 2) / scale) / GRID) * GRID, z = Math.round((vehicle.z - (iy - h / 2) / scale) / GRID) * GRID, elev = world.height(x, z);
    // Lighter with height; the square root keeps plains varied and peaks below white.
    const band = Math.floor(Math.sqrt(Math.max(0, elev)) * 1.2), sand = neon ? 0 : world.desertAt(x, z, elev);
    const frost = world.frostAt(x, z);
    ctx.fillStyle = world.waterAt(x, z) ? water : world.iceAt(x, z) ? ice : !neon && frost > .5 ? `hsl(205 ${8 + band * .3}% ${58 + band * 1.2}%)` : neon ? `hsl(${mix(272, 195, smoothstep(8, 22, band))} 55% ${8 + band * 1.1}%)` : `hsl(${mix(89 - band * 1.5, 40, sand)} ${mix(16, 38, sand)}% ${25 + band * 1.7 + sand * 13}%)`; ctx.fillRect(ix, iy, step + 1, step + 1);
  }
  const toMap = (x, z) => [w / 2 - (x - vehicle.x) * scale, h / 2 - (z - vehicle.z) * scale];
  // Rivers beneath the roads, as wide as they are (at least a line).
  ctx.strokeStyle = water; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const river of world.riversNear(vehicle.x, vehicle.z, range * 1.5 + 40)) {
    ctx.lineWidth = Math.max(1.6, river.width[river.count - 1] * scale);
    ctx.beginPath();
    for (let k = 0; k < river.count; k += 2) { const [mx, my] = toMap(river.points[k * 2], river.points[k * 2 + 1]); if (k) ctx.lineTo(mx, my); else ctx.moveTo(mx, my); }
    ctx.stroke();
  }
  for (const road of world.roadsNear(vehicle.x, vehicle.z, range * 1.5 + 40)) {
    // Highways bold, dirt tracks thin and dashed.
    ctx.strokeStyle = neon ? road.kind === 'highway' ? '#28e2ff' : road.kind === 'dirt' ? '#a868e0' : '#86ecff' : road.kind === 'highway' ? '#f0e2b0' : road.kind === 'dirt' ? '#b8a27a' : '#d6c99c';
    ctx.lineWidth = road.kind === 'highway' ? 3.6 : road.kind === 'dirt' ? 1.6 : 2.4; ctx.setLineDash(road.kind === 'dirt' ? [4, 3] : []);
    // About one point per two map pixels, however far the map has zoomed out.
    const every = Math.max(1, Math.round(2 / (scale * 10)));
    ctx.beginPath();
    for (let k = 0; k < road.count; k += every) { const [mx, my] = toMap(road.points[k * 2], road.points[k * 2 + 1]); if (k) ctx.lineTo(mx, my); else ctx.moveTo(mx, my); }
    const [ex, ey] = toMap(road.points[road.count * 2 - 2], road.points[road.count * 2 - 1]); ctx.lineTo(ex, ey);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = neon ? '#ff2bd650' : '#eee7cc18'; ctx.lineWidth = 1;
  for (let i = 24; i < w; i += 48) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke(); }
  for (let i = 24; i < h; i += 48) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke(); }
  for (const f of world.featuresNear(vehicle.x, vehicle.z, range * 1.4)) {
    const mx = w / 2 - (f.x - vehicle.x) * scale, my = h / 2 - (f.z - vehicle.z) * scale;
    ctx.save(); ctx.translate(mx, my); ctx.fillStyle = f.type === 'ramp' ? f.twist ? '#c69bf0' : '#ffb15e' : '#d8e4ce'; ctx.strokeStyle = neon ? '#140726' : '#24382e'; ctx.lineWidth = 2;
    if (f.type === 'ramp') { ctx.rotate(-f.heading); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(7, 5); ctx.lineTo(-7, 5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else { ctx.fillRect(-4, -4, 8, 8); ctx.strokeRect(-4, -4, 8, 8); }
    ctx.restore();
  }
  ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(-vehicle.heading);
  ctx.fillStyle = neon ? '#ffe85a' : '#f6e3b7'; ctx.shadowBlur = 10; ctx.shadowColor = neon ? '#ff2bd6aa' : '#eaca8688';
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 9); ctx.lineTo(0, 5); ctx.lineTo(-7, 9); ctx.closePath(); ctx.fill(); ctx.restore();
  profiler.record('minimap', performance.now() - mapStarted);
}
// The Roadster's telemetry: thruster pressure (the tank's 10,000 psi when
// full), pedals, a g-meter of the car's own acceleration, and aero states.
const telemetry = { vx: 0, vz: 0, at: 0, long: 0, lat: 0 };
function updateTelemetry() {
  const v = vehicle, now = performance.now(), dt = (now - telemetry.at) / 1000;
  $('gasBar').style.width = v.gas * 100 + '%'; $('gasRow').classList.toggle('low', v.gas < .2);
  $('gasPsi').textContent = `${(Math.round(v.gas * 100) * 100).toLocaleString('en-US')} PSI`;
  if (dt > 0 && dt < .5) {
    const ax = (v.vx - telemetry.vx) / dt, az = (v.vz - telemetry.vz) / dt, fx = Math.sin(v.heading), fz = Math.cos(v.heading), ease = 1 - Math.exp(-dt * 6);
    telemetry.long += (ax * fx + az * fz - telemetry.long) * ease; telemetry.lat += (ax * fz - az * fx - telemetry.lat) * ease;
  }
  Object.assign(telemetry, { vx: v.vx, vz: v.vz, at: now });
  const g = Math.hypot(telemetry.long, telemetry.lat) / 9.81, scale = Math.min(1, 5 / Math.max(g, 1e-6)) * 36 / 5 / 9.81;
  // The dot moves as you're thrown: back under acceleration, out of a turn (±5 g at the rim).
  $('tmDot').setAttribute('cx', 40 + telemetry.lat * scale); $('tmDot').setAttribute('cy', 40 + telemetry.long * scale);
  $('tmG').textContent = g.toFixed(1);
  const throttle = throttleInput(), braking = Math.max(throttle < 0 ? -throttle : 0, input.brake ? 1 : 0), accel = Math.max(0, throttle);
  $('tmBrake').textContent = `${Math.round(braking * 100)}%`; $('tmBrakeBar').style.width = braking * 100 + '%';
  $('tmAccel').textContent = `${Math.round(accel * 100)}%`; $('tmAccelBar').style.width = accel * 100 + '%';
  $('tmWing').textContent = v.airBrake ? 'AIR BRAKE' : v.grounded ? 'HIGH DOWNFORCE' : 'LOW DRAG';
  $('tmFan').textContent = v.overWater ? 'THRUSTER LIFT' : !v.fans ? 'OFF' : v.suction ? 'MAX GRIP' : 'IDLE';
  $('fanBtn').setAttribute('aria-pressed', String(v.fans)); $('fanAction').textContent = v.fans ? 'fans off' : 'fans on';
  $('tmThrust').textContent = v.boost ? 'BOOST' : v.lift && !v.grounded ? 'HOVER' : !v.gas ? 'REFILLING' : v.gas === 1 ? 'BOOST READY' : `${Math.round(v.gas * 100)}%`;
}
// The Light Cycle's instruments: boost level, lean, front lift and its wall of light.
function updateCycleTelemetry() {
  // As the jet, the lean gauge reads its bank (as far as the dial goes) and the throttle bar its engine.
  const v = vehicle, charge = Math.round(v.neonCharge * 100), lean = (v.flying ? clamp(Math.atan2(Math.sin(-v.roll), Math.cos(v.roll)), -Math.PI / 2, Math.PI / 2) : clamp(v.lean + v.turnLean, -CYCLE_MAX_LEAN, CYCLE_MAX_LEAN)) * 180 / Math.PI;
  $('neonBar').style.width = v.neonCharge * 100 + '%'; $('neonLevel').textContent = `${charge}%`;
  $('neonRow').classList.toggle('low', v.neonCharge < .25); $('neonRow').classList.toggle('active', v.neonBoost);
  $('ctNeedle').setAttribute('transform', `rotate(${(-lean).toFixed(1)} 40 48)`);
  $('ctLean').textContent = `${Math.abs(lean) < 1 ? '' : lean > 0 ? 'L ' : 'R '}${Math.round(Math.abs(lean))}°`;
  const accel = v.flying ? v.power || 0 : Math.max(0, throttleInput()), lift = v.wheelie / .68;
  $('ctAccel').textContent = `${Math.round(accel * 100)}%`; $('ctAccelBar').style.width = accel * 100 + '%';
  $('ctLift').textContent = `${Math.round(lift * 100)}%`; $('ctLiftBar').style.width = lift * 100 + '%';
  $('ctBoost').textContent = v.neonBoost ? v.neonForced ? 'WATER FIRED' : 'ACTIVE' : charge === 100 ? 'READY' : v.neonCharge >= .25 ? `READY ${charge}%` : 'CHARGING';
  $('ctTrail').textContent = `${Math.round(cycleTrail.length)} M`;
  $('ctSurface').textContent = v.flying ? 'AIR' : v.overWater ? 'WATER' : v.onIce ? 'ICE' : v.onDirt ? 'DIRT' : v.onRoad ? 'ROAD' : synthwave.on ? 'GRID' : 'WILD';
}
let flyArmed = false; // the Light Cycle's FLY button is lit while its flight is armed
function updateHUD() {
  const hudStarted = performance.now();
  if (!$('soundPanel').hidden) syncTrack(); // the track can change while it is open
  // (The Light Cycle armed on the ground is still a bike, with a bike's controls.)
  const flying = vehicle.flying, planeMode = vehicle.kind === 'lightcycle' ? flying : vehicle.flightMode || flying;
  const unfolding = vehicle.flight > 0 && vehicle.flight < 1, taxiing = vehicle.flightMode && vehicle.flight === 1 && !flying;
  const speed = Math.abs(flying ? vehicle.airspeed : vehicle.speed) * 3.6;
  const roadster = vehicle.kind === 'roadster', hovering = roadster && vehicle.lift > 0 && !vehicle.grounded;
  $('speed').textContent = Math.round(speed); $('speedBar').style.width = clamp(speed / (roadster ? ROADSTER.speedLimit * 3.6 : vehicle.kind === 'lightcycle' ? 500 : 340) * 100, 0, 100) + '%';
  const cycle = vehicle.kind === 'lightcycle';
  if (roadster) updateTelemetry();
  if (cycle) updateCycleTelemetry();
  document.body.classList.toggle('neon-on', cycle && vehicle.neonBoost);
  $('gear').textContent = flying ? 'A' : vehicle.boatMode ? 'B' : speed < 1 ? 'N' : vehicle.speed < 0 ? 'R' : 'D';
  $('distance').textContent = (vehicle.distance / 1000).toFixed(2);
  const transforming = vehicle.transform > 0 && vehicle.transform < 1;
  $('modeKey').textContent = vehicle.floating && !planeMode ? 'W / S' : 'SPACE';
  $('modeAction').textContent = planeMode ? 'climb' : vehicle.floating ? 'throttle' : 'jump';
  $('brakeAction').textContent = planeMode ? 'dive' : vehicle.floating ? 'slow' : 'drift';
  $('flyAction').textContent = roadster ? 'hover' : planeMode ? 'land' : 'fly';
  const touchJump = document.querySelector('[data-control="jump"]');
  touchJump.disabled = vehicle.floating && !planeMode;
  touchJump.textContent = 'JUMP'; touchJump.setAttribute('aria-label', 'Jump'); // hidden in the air: the ring pitches
  if (!planeMode) releaseRing();
  const touchBrake = document.querySelector('[data-control="brake"]');
  touchBrake.textContent = vehicle.floating ? 'SLOW' : 'DRIFT';
  touchBrake.setAttribute('aria-label', vehicle.floating ? 'Slow boat' : 'Drift');
  document.body.classList.toggle('plane-mode', planeMode);
  const armed = cycle && vehicle.flightMode && !flying;
  $('flyBtn').textContent = roadster ? 'HOVER' : planeMode ? 'LAND' : armed ? 'ARMED' : 'FLY'; $('flyBtn').setAttribute('aria-label', roadster ? 'Hover on the thrusters' : planeMode ? 'Land' : armed ? 'Disarm flight' : 'Fly');
  // Only when it changes: on the Roadster the same class marks HOVER being held.
  if (armed !== flyArmed) { flyArmed = armed; $('flyBtn').classList.toggle('active', armed); }
  $('cycleFlyAction').textContent = armed ? 'disarm' : 'fly'; $('landKey').textContent = cycle ? 'G' : 'F';
  const simple = simpleFlight;
  $('simpleBtn').classList.toggle('active', simple); $('simpleBtn').setAttribute('aria-pressed', String(simple));
  $('flightHint').classList.toggle('simple', simple);
  const altitude = vehicle.y - world.surface(vehicle.x, vehicle.z);
  if (roadster) {
    $('surfaceState').textContent = !vehicle.gas && (input.lift || input.boost) ? 'THRUSTERS EMPTY — REFILLING' : hovering ? 'HOVERING ON THRUSTERS' : vehicle.boost ? 'BOOST' : vehicle.overWater ? 'SKIMMING THE WATER'
      : !vehicle.grounded ? 'A LITTLE AIR' : input.brake && speed > 10 ? 'TAKE IT SIDEWAYS' : vehicle.onIce ? 'ON THIN ICE' : vehicle.onDirt ? 'ON THE TRACK' : vehicle.onRoad ? 'ON THE ROAD' : 'OFF THE BEATEN PATH';
    $('airtime').textContent = hovering ? `HOVER · ${Math.max(0, vehicle.y - vehicle.groundY).toFixed(1)} M` : vehicle.overWater ? `${vehicle.waterDepth.toFixed(1)} M BELOW` : `GAS ${Math.round(vehicle.gas * 100)}% · BEST JUMP ${Math.round(vehicle.bestJump)} M`;
  } else if (cycle) {
    const launch = Math.round(CYCLE_LAUNCH_SPEED * 3.6);
    $('surfaceState').textContent = flying ? !vehicle.flightMode ? 'FOLDING — COMING DOWN' : unfolding ? 'UNFOLDING' : vehicle.buffet > .15 || vehicle.airspeed < CYCLE_STALL_SPEED ? 'STALL WARNING — LOWER THE NOSE' : vehicle.neonBoost ? 'AFTERBURNER' : 'FLYING'
      : unfolding ? 'FOLDING WINGS' : vehicle.flightMode ? `FLIGHT ARMED — ${launch} KM/H` : vehicle.skimming ? 'RIDING ON WATER' : vehicle.neonBoost ? 'NEON BOOST' : !vehicle.grounded ? 'A LITTLE AIR' : input.brake && speed > 10 ? 'TAKE IT SIDEWAYS' : vehicle.onIce ? 'ON THIN ICE' : vehicle.onDirt ? 'ON THE TRACK' : vehicle.onRoad ? 'ON THE ROAD' : 'OFF THE BEATEN PATH';
    $('airtime').textContent = flying ? `ALT ${Math.round(altitude)} M · ${vehicle.vy >= 0 ? '+' : '−'}${Math.abs(vehicle.vy).toFixed(0)} M/S · ${(vehicle.load ?? 1).toFixed(1).replace('-', '−')} G`
      : vehicle.overWater ? `${vehicle.waterDepth.toFixed(1)} M BELOW` : `BEST JUMP ${Math.round(vehicle.bestJump)} M`;
  } else {
  $('surfaceState').textContent = flying ? !vehicle.flightMode ? 'WINGS FOLDED — COMING DOWN' : vehicle.buffet > .15 || vehicle.airspeed < STALL_SPEED ? 'STALL WARNING — LOWER THE NOSE' : 'FLYING'
    : unfolding ? vehicle.flightMode ? 'WINGS UNFOLDING' : 'FOLDING WINGS' : taxiing ? 'TAXIING' : transforming ? vehicle.boatMode ? 'DEPLOYING BOAT HULL' : 'RETURNING TO WHEELS' : vehicle.boatMode ? 'BOAT MODE' : !vehicle.grounded ? 'A LITTLE AIR' : input.brake && speed > 10 ? 'TAKE IT SIDEWAYS' : vehicle.onIce ? 'ON THIN ICE' : vehicle.onDirt ? 'ON THE TRACK' : vehicle.onRoad ? 'ON THE ROAD' : 'OFF THE BEATEN PATH';
  $('airtime').textContent = flying ? `ALT ${Math.round(altitude)} M · ${vehicle.vy >= 0 ? '+' : '−'}${Math.abs(vehicle.vy).toFixed(0)} M/S · ${(vehicle.load ?? 1).toFixed(1).replace('-', '−')} G`
    : unfolding ? `WINGS · ${Math.round(vehicle.flight * 100)}%` : taxiing ? `LIFT-OFF AT ${Math.round(TAKEOFF_SPEED * 3.6)} KM/H` : transforming ? `TRANSFORMING · ${Math.round((vehicle.boatMode ? vehicle.transform : 1 - vehicle.transform) * 100)}%` : vehicle.floating ? `${vehicle.waterDepth.toFixed(1)} M WATER · W/S THROTTLE` : !vehicle.grounded ? `${Math.round(vehicle.airDistance)} M · ${vehicle.airtime.toFixed(1)} S AIR` : vehicle.bestJump > 5 ? 'BEST JUMP ' + Math.round(vehicle.bestJump) + ' M' : vehicle.bestAir > .4 ? 'BEST AIR ' + vehicle.bestAir.toFixed(1) + ' S' : 'READY TO ROAM';
  }
  const lake = world.lakesNear(vehicle.x, vehicle.z, 700).sort((a, b) => Math.hypot(a.x - vehicle.x, a.z - vehicle.z) - Math.hypot(b.x - vehicle.x, b.z - vehicle.z))[0];
  if (lake) {
    const angle = Math.atan2(lake.x - vehicle.x, lake.z - vehicle.z) - vehicle.heading;
    const arrow = Math.cos(angle) < -.5 ? '↓' : Math.sin(angle) > .2 ? '↖' : Math.sin(angle) < -.2 ? '↗' : '↑';
    $('lakeHint').textContent = vehicle.floating ? 'RETURN TO SHORE TO DRIVE' : `${arrow} ${world.frozen(lake) ? 'FROZEN ' : ''}${lake.sea ? 'SEA' : 'LAKE'} ${Math.round(Math.max(0, Math.hypot(lake.x - vehicle.x, lake.z - vehicle.z) - Math.min(lake.rx, lake.rz)))} M · ${world.frozen(lake) ? 'SLIPPERY' : roadster ? 'HOVER ACROSS' : cycle ? 'RIDE ACROSS' : 'AUTO BOAT'}`;
  } else $('lakeHint').textContent = roadster ? 'THRUSTERS CARRY YOU OVER WATER' : cycle ? 'WATER FIRES THE NEON BOOST' : 'DEEP WATER TRANSFORMS YOUR CAR';
  const ramps = world.featuresNear(vehicle.x, vehicle.z, 450).filter(f => f.type === 'ramp').sort((a, b) => Math.hypot(a.x - vehicle.x, a.z - vehicle.z) - Math.hypot(b.x - vehicle.x, b.z - vehicle.z));
  if (ramps.length) {
    const ramp = ramps[0], angle = Math.atan2(ramp.x - vehicle.x, ramp.z - vehicle.z) - vehicle.heading;
    $('rampHint').textContent = `${Math.sin(angle) > .2 ? '↖' : Math.sin(angle) < -.2 ? '↗' : Math.cos(angle) < 0 ? '↓' : '↑'} ${ramp.twist ? 'ROLL RAMP' : 'RAMP'} ${Math.round(Math.hypot(ramp.x - vehicle.x, ramp.z - vehicle.z))} M`;
  } else $('rampHint').textContent = 'EXPLORE FOR MORE RAMPS';
  const headings = ['N', 'NW', 'W', 'SW', 'S', 'SE', 'E', 'NE'];
  $('headingTxt').textContent = headings[((Math.round(vehicle.heading / (Math.PI / 4)) % 8) + 8) % 8];
  const ice = world.iceAt(vehicle.x, vehicle.z);
  $('biomeTxt').textContent = vehicle.waterDepth > 0 ? world.waterAt(vehicle.x, vehicle.z)?.lake.name ?? 'THE LAKES' : ice ? `${ice.lake.name} · ICE` : world.surface(vehicle.x, vehicle.z) > SNOW_LINE ? 'THE PEAKS' : world.frostAt(vehicle.x, vehicle.z) > .55 ? 'THE FROSTLANDS' : world.desertAt(vehicle.x, vehicle.z) > .55 ? 'THE SANDLANDS' : world.mountainAt(vehicle.x, vehicle.z) > .62 ? 'THE HIGHLANDS' : world.woodlandAt(vehicle.x, vehicle.z) > .58 ? synthwave.on ? 'PALM COUNTRY' : 'PINE COUNTRY' : 'OPEN MEADOW';
  if (weather.sand > .3) $('biomeTxt').textContent += ' · SANDSTORM';
  else if (weather.blizzard > .3) $('biomeTxt').textContent += ' · SNOWSTORM';
  else if (weather.rain > .3 || weather.snow > .3) $('biomeTxt').textContent += weather.snow > weather.rain ? ' · SNOW' : ' · RAIN';
  $('biomeTxt').textContent += ` · ${clockLabel(clock.hours)}`;
  // Headlights come on at dusk, and in a thick sandstorm or snowstorm.
  const gloomy = dayLight.day < .45 || weather.haze > .5;
  if (!lightsChosen && lightsOn !== gloomy) { lightsOn = gloomy; setHeadlights(lightsOn); }
  $('coordinates').textContent = `${Math.round(Math.abs(vehicle.x))} ${vehicle.x < 0 ? 'E' : 'W'} · ${Math.round(Math.abs(vehicle.z))} ${vehicle.z >= 0 ? 'N' : 'S'}`;
  $('elevation').textContent = Math.round(flying ? vehicle.y : vehicle.floating ? vehicle.waterLevel : world.surface(vehicle.x, vehicle.z)) + ' M';
  profiler.record('hud', performance.now() - hudStarted);
}
const vehiclePosition = new THREE.Vector3(), cameraPosition = new THREE.Vector3(), cameraTarget = new THREE.Vector3(), desiredCamera = new THREE.Vector3(), forward = new THREE.Vector3(), look = new THREE.Vector3();
const previousDesiredCamera = new THREE.Vector3(), previousLook = new THREE.Vector3(), attitude = new THREE.Quaternion();
let previousTargetFov = camera.fov;
const debris = createDebris(scene), rollPivot = new THREE.Vector3();
let onGround = 1; // eased: whether the car stands on the ground (for its slope lift)
// Dust off dirt tracks: sandy in the desert, earthy elsewhere; none in the wet.
const dust = createDust(scene), dustColor = new THREE.Color(), earthDust = new THREE.Color(.5, .43, .33), sandDust = new THREE.Color(.74, .64, .46);
// The Roadster's thruster vapour and water spray: its own pool of puffs.
const vapour = createDust(scene, 260), emitVapour = createVapour(vapour), hoverPose = {};
const cycleTrail = createCycleTrail(scene), trailTop = new THREE.Vector3(), trailBase = new THREE.Vector3();
const trailGround = (x, z) => supportWorld().surface(x, z, vehiclePresentation.pose.y);
const waterSpray = createDust(scene, 200, .55), emitWaterSpray = createWaterSpray(waterSpray);
const cycleAxle = new THREE.Vector3(0, .616, -1.1), cycleAxleLean = new THREE.Vector3(), cycleAxleRest = new THREE.Vector3(), cycleRest = new THREE.Euler(0, 0, 0, 'YXZ');
let treeBreakage = null;
// The ground under the drawn car: for the Roadster, water counts as ground.
const supportWorld = () => vehicle.kind === 'roadster' ? hoverWorld(world) : vehicle.kind === 'lightcycle' ? skimWorld(world) : world;
const vehiclePresentation = createVehiclePresentation(vehicle, (x, z, heading) => groundAt(supportWorld(), x, z, heading, vehicle.y, vehicle.kind).y);
let previousTime = performance.now(), accumulator = 0, uiTime = 0, mapTime = 0, idleRenderAt = 0, reportedLanding = 0;
let reportedBoat = vehicle.boatMode, reportedFlying = vehicle.flying, reportedPlane = vehicle.flightMode, reportedWater = Boolean(vehicle.overWater), reportedEmpty = false;
// Per second: how quickly the camera, its aim and its field of view follow.
// The Roadster's are quicker: at its speeds the ATLAS's easy follow (0.2 s,
// 0.125 s, 0.4 s) left the view trailing behind the car's turns.
const CAMERA_RATES = { atlas: { camera: 5, look: 8, fov: 2.45 }, roadster: { camera: 7, look: 13, fov: 4 }, lightcycle: { camera: 8, look: 13, fov: 4 } };
const cameraRates = () => CAMERA_RATES[vehicle.kind] ?? CAMERA_RATES.atlas;
// Seconds the chase camera and its aim trail the car at speed, times the
// vehicle's framing scale: midway between the ATLAS's old loose follow (0.2 s,
// 0.125 s), which left it far behind at speed, and the Roadster's old tight
// one (0.04 s, 0.02 s to the same scale), which hardly fell back at all.
const CAMERA_TRAIL = { camera: .111, look: .073 };
function updateDesiredCamera(pose = vehicle) {
  vehiclePosition.set(pose.x, pose.y, pose.z);
  // In flight the camera follows the nose in three dimensions, so it stays
  // behind the plane through climbs, dives and loops (and never rolls).
  if (pose.useAttitude ?? pose.flying) forward.set(0, 0, 1).applyQuaternion(attitude.set(pose.qx, pose.qy, pose.qz, pose.qw));
  else forward.set(Math.sin(pose.heading), 0, Math.cos(pose.heading));
  if (!started) {
    desiredCamera.set(pose.x - 8.5, pose.y + 4.6, pose.z - 11.8);
    look.set(pose.x + 2.7, pose.y + 1.2, pose.z + 3.5);
  } else if (cameraMode === 2 && running) {
    const low = vehicle.kind !== 'atlas', cycle = vehicle.kind === 'lightcycle';
    desiredCamera.copy(vehiclePosition).addScaledVector(forward, cycle ? .38 : low ? .2 : .7); desiredCamera.y += cycle ? 1.65 : low ? 1.02 : 1.91;
    look.copy(vehiclePosition).addScaledVector(forward, 25); look.y += cycle ? 1.5 : low ? .9 : 1.65;
  } else {
    const compact = camera.aspect < .85;
    // Wings out, the camera pulls back and up so the whole span stays in view.
    const wings = pose.flight ?? 0;
    // The Roadster is as long as the ATLAS but under half its height: the
    // camera closes in and drops, so it fills about as much of the view (the
    // Light Cycle likewise). Every vehicle then falls back the same way with
    // speed: scale × (10.6 + 0.138 m per m/s), so each shrinks in the view by
    // the same ratio at the same speed. 0.027 of that is in the target; the
    // rest is the camera trailing its target by CAMERA_TRAIL seconds. The
    // follow below trails by 1 ÷ rate on its own (0.2 s for the ATLAS, 0.14 s
    // for the Roadster), so the target leads the car by the difference, and
    // the aim likewise, reversing included.
    const low = vehicle.kind !== 'atlas', cycle = vehicle.kind === 'lightcycle', scale = cycle ? .64 : low ? .7 : 1;
    const distance = ((cameraMode === 1 ? 18 : 10.6 + Math.abs(pose.speed) * .027) * scale + wings * (cameraMode === 1 ? 8 : 7) * (cycle ? .64 : 1)) * (compact ? 1.4 : 1);
    desiredCamera.copy(vehiclePosition).addScaledVector(forward, -distance); desiredCamera.y += (cameraMode === 1 ? 10 : compact ? 5.8 : 4.7) * (cycle ? .64 : low ? .62 : 1) + wings * 2.2 * (cycle ? .64 : 1);
    look.copy(vehiclePosition).addScaledVector(forward, (cameraMode === 1 ? 5 : 7) + wings * 8 * (cycle ? .64 : 1)); look.y += cycle ? 1.1 : low ? .8 : 1.4;
    const rates = cameraRates();
    desiredCamera.addScaledVector(forward, pose.speed * (1 / rates.camera - scale * CAMERA_TRAIL.camera)); look.addScaledVector(forward, pose.speed * (1 / rates.look - scale * CAMERA_TRAIL.look));
  }
}
const viewAhead = new THREE.Vector3();
let cameraBank = 0; // radians the view is rolled with the plane
function render(dt) {
  if (garage.open) { renderGarage(); return; } // the showroom, in place of the world
  const pose = vehiclePresentation.sample(running ? accumulator / FIXED_DT : 1);
  streamUniforms.uStreamCenter.value.set(pose.x, pose.z);
  // (In 16-bit mode, chunks whose every prop has given way to its stand-in
  // skip their props' meshes altogether: all but the few around the car. The
  // margin allows for the shader's centre lagging the car.)
  const propReach = 340 * swapScaleUniform.value + 24;
  for (const chunk of chunks.values()) {
    grass.update(chunk.grassMesh, chunk.cx, chunk.cz, pose.x, pose.z);
    const shown = swapScaleUniform.value >= 1 || Math.hypot(Math.max(chunk.cx * CHUNK - pose.x, 0, pose.x - (chunk.cx + 1) * CHUNK), Math.max(chunk.cz * CHUNK - pose.z, 0, pose.z - (chunk.cz + 1) * CHUNK)) < propReach;
    for (const mesh of chunk.propMeshes) mesh.visible = shown;
  }
  // Grass sways with the weather's wind (harder in a storm) and parts for the car.
  const breeze = Math.hypot(weather.gust.x, weather.gust.z) || 1, storm = 1 + .7 * Math.max(weather.rain, weather.snow, weather.sand, weather.blizzard);
  // The simulation clock, so pausing freezes the grass like everything else.
  if (!synthwave.on) grass.animate(pose.time, pose.x, pose.y, pose.z, weather.gust.x / breeze * storm, weather.gust.z / breeze * storm, Math.abs(pose.speed));
  roadLook.uCalm.value = smoothstep(11, 33, Math.abs(pose.speed)); // the road's fine detail softens at speed, like the grass
  if (pose.useAttitude) car.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
  else {
    bikeLean = vehicle.kind === 'lightcycle' ? -clamp(vehicle.lean + vehicle.turnLean, -CYCLE_MAX_LEAN, CYCLE_MAX_LEAN) : 0;
    car.rotation.set(pose.pitch - (vehicle.wheelie || 0), pose.heading, pose.roll + bikeLean, 'YXZ');
  }
  rollPivot.set(0, 1, 0).applyQuaternion(car.quaternion);
  // The body turns about its middle, 1 m up; held straight above the ground
  // contact, tilting it would sink the wheels (1/cos − 1: 22 cm on a 35°
  // climb). Lift it by that while it sits on the ground, easing in and out
  // over a tenth of a second: in the air (rolls, flight) it turns freely.
  onGround += ((vehicle.grounded && !vehicle.flying && !vehicle.floating ? 1 : 0) - onGround) * (1 - Math.exp(-dt * 12));
  const upright = rollPivot.y, lift = upright > .5 ? Math.min(.45, 1 / upright - 1) * onGround : 0;
  car.position.set(pose.x - rollPivot.x, pose.y + 1 - rollPivot.y + lift, pose.z - rollPivot.z);
  if (vehicle.kind === 'lightcycle') {
    // Wheelies and leans turn it about the rear axle, which stays where it was.
    cycleAxleLean.copy(cycleAxle).applyQuaternion(car.quaternion);
    cycleAxleRest.copy(cycleAxle).applyEuler(cycleRest.set(pose.pitch, pose.heading, pose.roll));
    car.position.set(pose.x + cycleAxleRest.x - cycleAxleLean.x, pose.y + cycleAxleRest.y - cycleAxleLean.y, pose.z + cycleAxleRest.z - cycleAxleLean.z);
    // As the jet it turns about its middle instead (the flight model's pivot), easing over as it unfolds.
    if (pose.useAttitude && pose.flight > 0) {
      rollPivot.set(0, .8, 0).applyQuaternion(car.quaternion);
      car.position.lerp(cycleAxleRest.set(pose.x - rollPivot.x, pose.y + .8 - rollPivot.y, pose.z - rollPivot.z), smoothstep(0, 1, pose.flight));
    }
  }
  if (transformation || flightRig) profiler.measure('transformAnimation', () => { transformation?.update(pose.transform); flightRig?.update(pose.flight); });
  // The propeller turns with the engine: ticking over, winding up with the
  // throttle, and windmilling a little in the air it flies through.
  if (propeller) { propellerAngle += dt * pose.flight * (10 + (vehicle.power || 0) * 50 + (vehicle.airspeed || Math.abs(pose.speed)) * .25); propeller.rotation.z = propellerAngle; }
  // The Light Cycle's exhaust blades turn with its jet: ticking over, faster
  // with the throttle and faster again on the afterburner. Slow enough to be
  // seen turning: three blades at a real turbine's speed would stand still on screen.
  if (turbine) { turbineAngle += dt * (vehicle.flying ? pose.flight : 0) * (9 + (vehicle.power || 0) * 20 + (vehicle.neonBoost ? 7 : 0)); turbine.rotation.z = turbineAngle; }
  // Braking, the Roadster's rear wing swings up about 55° as an air brake.
  if (shownAsset?.wing) {
    airBrake += ((vehicle.airBrake ? 1 : 0) - airBrake) * (1 - Math.exp(-dt * 7));
    poseRoadsterWing(shownAsset.wing, airBrake, Math.max(vehicle.boost, vehicle.lift));
  }
  // Skimming water, the corner nozzles idle at a third, holding the car up.
  if (plumes) plumes.update({ rear: vehicle.boost, lift: Math.max(vehicle.lift, vehicle.overWater && vehicle.grounded ? .3 : 0), yawL: Math.max(0, vehicle.yaw), yawR: Math.max(0, -vehicle.yaw) }, dt, pose.time, surfaceLight);
  body.position.y = -pose.impact * .3 * (1 - pose.transform);
  body.rotation.z = -pose.steer * Math.min(Math.abs(pose.speed) / 25, 1) * .055 * (1 - pose.transform) * (1 - pose.flight);
  // With the wings out (taxiing or flying) the throttle is the flight axis:
  // on the full controls ↑/↓ pitch and Shift dives, none of them throttle or
  // brakes, so the engine sound and brake lamps follow W/S alone.
  const wingsActive = vehicle.flying || (vehicle.flightMode && vehicle.flight === 1);
  const throttle = wingsActive ? flightAxes(input).throttle : throttleInput();
  body.rotation.x = (throttle > 0 ? -.012 * throttle : -.024 * throttle) * (1 - pose.transform);
  if (vehicle.kind === 'lightcycle') body.rotation.set(0, 0, 0);
  if (vehicle.kind === 'lightcycle' && shownAsset?.kind === 'lightcycle' && trailEmitter) {
    // From the ground under the tail up to the emitter, in the bike's own pose.
    trailEmitter.getWorldPosition(trailTop);
    car.localToWorld(car.worldToLocal(trailBase.copy(trailTop)).setY(.03));
    // The wall of light is the bike's: it ends where the bike leaves the ground
    // and starts again where it lands. (A speed of 0 is how the trail is told to
    // stop: what is already written fades out as it would behind a parked bike.)
    cycleTrail.update(running ? dt : 0, { top: trailTop, base: trailBase, heading: pose.heading, speed: vehicle.flying ? 0 : pose.speed, boost: vehicle.neonBoost, pixels: renderer.domElement.height, groundAt: trailGround, daylight: synthwave.on ? 0 : dayLight.day });
  } else cycleTrail.clear();
  wheelSpinners.forEach((w, i) => w.rotation.x = pose.wheelAngle * (vehicle.kind === 'lightcycle' ? .604 / (i === 0 ? .594 : .614) : 1));
  wheelPivots.forEach(p => { if (p.name.startsWith('Wheel_F')) p.rotation.y = pose.steer * .4 * (1 - pose.transform) * (1 - pose.flight); });
  brakeMat.emissiveIntensity = throttle < -.05 || (input.brake && !wingsActive) ? 2 : .25;
  // The room the paint and glass reflect is lit as a showroom is: out here
  // it dims with the daylight (to a floor at night, so the paint isn't dead)
  // and as rain, snow or blowing sand dim the sun (as of the last frame).
  // Synthwave's own sky reflects in full.
  shownAsset?.reflect(synthwave.on ? 1 : mix(.2, 1, dayLight.day) * mix(.55, 1, dayLight.keyIntensity > .01 ? Math.min(1, sun.intensity / dayLight.keyIntensity) : 1) / (dayLight.lift ?? 1)); // (not the sunset's exposure lift)
  car.visible = cameraMode !== 2 || !running;
  // The soft shadow lies on the ground's own slope, both ways (as the wheels
  // meet it): tilted only fore and aft, on a sideways slope half of it sank
  // into the ground and cut a straight line along the car.
  const underneath = groundAt(supportWorld(), pose.x, pose.z, pose.heading, pose.y, vehicle.kind);
  contact.position.set(pose.x, underneath.y - .025, pose.z);
  contact.rotation.set(underneath.pitch, pose.heading, underneath.roll, 'YXZ'); contact.rotateX(-Math.PI / 2);
  // The contact shadow helps judge jumps; high above the ground it fades out.
  const height = pose.y - pose.groundY;
  contact.material.opacity = clamp(1 - height * .13, .25, 1) * (1 - smoothstep(8, 30, height));
  updateDesiredCamera(pose);
  const rates = cameraRates();
  if (!started || running || cameraMode === 2) {
    followTarget(cameraPosition, previousDesiredCamera, desiredCamera, rates.camera, !started || cameraMode === 2 && running ? 0 : dt);
    keepCameraInView(pose.x, pose.y + 1.2, pose.z);
    followTarget(cameraTarget, previousLook, look, rates.look, !started ? 0 : dt);
  }
  camera.position.copy(cameraPosition);
  camera.lookAt(cameraTarget);
  // In a bank the horizon tips part of the way with the wings (never all the
  // way: through a roll or a loop the view stays the right way up), and a wing
  // near the stall shakes the view. Neither with reduced motion.
  const wingRise = pose.useAttitude && !reducedMotion ? 2 * (pose.qx * pose.qy + pose.qw * pose.qz) : 0; // + left wing up
  if (running) cameraBank += (-.3 * wingRise - cameraBank) * (1 - Math.exp(-dt * 4));
  const shake = pose.useAttitude && !reducedMotion ? vehicle.buffet || 0 : 0, beat = pose.time * 71;
  if (shake) { camera.position.x += shake * .05 * Math.sin(beat * 1.31); camera.position.y += shake * .07 * Math.sin(beat); }
  if (Math.abs(cameraBank) > 1e-4 || shake) camera.rotateZ(cameraBank + shake * .006 * Math.sin(beat * .83));
  if (!started || running) {
    const targetFov = cameraMode === 2 ? 67 : 57 + (reducedMotion ? 0 : Math.min(Math.abs(pose.speed) * .15, 8) + (vehicle.neonBoost ? 6 : 0));
    const nextFov = followValue(camera.fov, previousTargetFov, targetFov, rates.fov, dt);
    previousTargetFov = targetFov;
    if (Math.abs(camera.fov - nextFov) > 1e-6) { camera.fov = nextFov; camera.updateProjectionMatrix(); }
  }
  sky.mesh.position.copy(camera.position);
  sky.shootingStars(dt, camera.getWorldDirection(viewAhead));
  // Cloud banks drift with the weather's wind, faster aloft and in storms.
  const aloftWind = Math.hypot(weather.gust.x, weather.gust.z) || 1, windSpeed = 7 + 9 * Math.max(weather.rain, weather.snow, weather.sand, weather.blizzard);
  // (Synthwave has none: hidden, and not worked out either.)
  if (!synthwave.on) clouds.update(camera, running ? dt : 0, weather.gust.x / aloftWind * windSpeed, weather.gust.z / aloftWind * windSpeed, weather.clouds);
  // From the air, see further: fog recedes onto the horizon terrain tier as
  // the camera climbs, and the near plane moves out to keep depth precision.
  const aloft = smoothstep(40, 320, camera.position.y - world.surface(camera.position.x, camera.position.z));
  // Rain and snow close the fog in; a sandstorm or snowstorm closes it right
  // in, to under a hundred metres in a heavy one (blended in proportion, so
  // it creeps in).
  const cover = updateWeather(dt), murk = 1 - .5 * cover, haze = weather.haze, stormFar = 65 + 230 * (1 - Math.min(1, Math.max(weather.sand, weather.blizzard)));
  // Synthwave keeps the far mountains in view, fading into pink only at the horizon.
  const clearNear = synthwave.on ? 500 + aloft * 900 : (350 + aloft * 900) * murk, clearFar = synthwave.on ? 4200 + aloft * 300 : (1450 + aloft * 2900) * (1 - .35 * cover);
  // (Negative: with the aerial haze and the low sun's warmth in it, see sky.mjs; not in synthwave.)
  // 16-bit mode draws the land only out to a fog of its own, a few hundred
  // metres off (further from the air), where the weather's isn't closer.
  const short = theme === '16bit', weatherNear = clearNear * (1.5 / clearNear) ** haze, weatherFar = clearFar * (stormFar / clearFar) ** haze;
  scene.fog.near = fogUniforms.uFogNear.value = (synthwave.on ? 1 : -1) * (short ? Math.min(weatherNear, SIXTEEN_BIT.fogNear + aloft * SIXTEEN_BIT.fogNearAloft) : weatherNear);
  scene.fog.far = fogUniforms.uFogFar.value = short ? Math.min(weatherFar, SIXTEEN_BIT.fogFar + aloft * SIXTEEN_BIT.fogFarAloft) : weatherFar;
  const near = cameraMode === 2 && running ? .1 : .1 + aloft * 1.4;
  // Inside a thick sandstorm or snowstorm nothing past the fog can be seen,
  // so nothing past it is drawn. The sky turns to plain dust (or snow) first (matching the fully fogged
  // land), then, once the fog is closer than the near chunks reach (384 m at
  // least), the camera's range shrinks to just past it, taking the sky dome
  // in with it, and the far and horizon tiers (with their stand-ins), distant
  // water and cloud banks are skipped. Near chunks past the fog are culled by
  // the shorter range.
  // (16-bit mode's own fog shortens the camera's range the same way, and
  // while it is within the far tier's reach the horizon tier, distant water
  // and cloud banks are skipped too; its sky stays.)
  sky.setDust(1 - smoothstep(STORM_CULL, STORM_CULL * 2, weatherFar));
  const stormCulled = weatherFar < STORM_CULL, closeIn = stormCulled || short && scene.fog.far <= FAR_REACH, far = stormCulled || short ? Math.ceil((scene.fog.far + 40) / 10) * 10 : CAMERA_FAR;
  if (Math.abs(camera.near - near) > .02 || camera.far !== far) { camera.near = near; camera.far = far; camera.updateProjectionMatrix(); }
  sky.mesh.scale.setScalar(Math.min(1, far * .9 / SKY_RADIUS));
  for (const tile of farTiles.values()) tile.visible = !stormCulled;
  for (const tile of ultraTiles.values()) tile.visible = !closeIn;
  distantWater.visible = !closeIn; cloudBanks.visible = !closeIn && !synthwave.on;
  // The 96 m shadow map sits 18 m ahead of the car along the view, where the
  // ground is actually seen, so shadows fade in well ahead even at speed.
  camera.getWorldDirection(shadowAhead).setY(0);
  if (shadowAhead.lengthSq() < 1e-4) shadowAhead.set(Math.sin(pose.heading), 0, Math.cos(pose.heading));
  shadowAhead.normalize().multiplyScalar(18).add(car.position);
  snapToTexels(shadowAhead, 96, sun.shadow.mapSize.x);
  sun.target.position.copy(shadowAhead); sun.position.copy(shadowAhead).addScaledVector(sunDirection, SUN_REACH); sun.target.updateMatrixWorld();
  vehicleSun.target.position.copy(car.position); vehicleSun.position.copy(car.position).addScaledVector(sunDirection, 80); vehicleSun.target.updateMatrixWorld();
  if (farSun.castShadow) {
    camera.getWorldDirection(farAhead).setY(0);
    if (farAhead.lengthSq() < 1e-4) farAhead.set(Math.sin(pose.heading), 0, Math.cos(pose.heading));
    farAhead.normalize().multiplyScalar(FAR_SHADOW_AHEAD).add(car.position);
    snapToTexels(farAhead, FAR_SHADOW * 2, farSun.shadow.mapSize.x);
    farSun.target.position.copy(farAhead); farSun.position.copy(farAhead).addScaledVector(sunDirection, SUN_REACH); farSun.target.updateMatrixWorld();
    if (++farShadowFrames >= 3 || farAhead.distanceToSquared(farShadowAt) > 36) { farSun.shadow.needsUpdate = true; farShadowFrames = 0; farShadowAt.copy(farAhead); }
  }
  // The water feels the Roadster's air cushion as if its hull were in it.
  const waterPose = vehicle.kind === 'roadster' && vehicle.overWater ? Object.assign(hoverPose, pose, { y: pose.y - ROADSTER.waterGap - .1 }) : pose;
  profiler.measure('waterUpdate', () => waterSystem.update(world, waterPose, dt));
  const splashes = waterSystem.drainSplashes();
  if (audio && running && !muted) profiler.measure('audio', () => updateSound(throttle, splashes, dt));
  headlight.getWorldPosition(headlightAt); lightTarget.getWorldPosition(headlightAim);
  roadLook.uHeadlight.value.set(headlightAt.x, headlightAt.y, headlightAt.z, headlight.intensity > 0 ? .35 + .65 * dayLight.night : 0);
  roadLook.uHeadlightDir.value.copy(headlightAim.sub(headlightAt).normalize());
  const renderStarted = performance.now();
  const timed = perfMeter.visible && gpuTimer;
  if (timed) gpuTimer.begin();
  // Through the motion blur while driving or flying (on the menus nothing moves).
  present(scene, camera, car.visible ? car : null, settings.motionBlur && !blurShed && running, Math.abs(Math.sin(bikeLean)) * .2);
  if (timed) gpuTimer.end();
  profiler.record('renderCPU', performance.now() - renderStarted, testMode ? { time: pose.time, transform: pose.transform, wakes: waterSystem.wakeCount } : undefined);
}
function frame(now) {
  requestAnimationFrame(frame);
  const frameStarted = performance.now();
  // Test mode catches up to real time even at software-rendering frame rates
  // (~4 fps); physics still advances in identical fixed steps.
  const dt = clamp((now - previousTime) / 1000, 0, testMode ? .5 : .1); previousTime = now;
  if (document.hidden || contextLost) return;
  if (running) profiler.record('frame', (now - (frame.lastNow || now)));
  // Auto quality reacts to sustained frame intervals while actually driving.
  if (auto && theme !== '16bit' && running && !loading && drivable() && frame.lastNow) {
    const next = auto.sample(now - frame.lastNow, now);
    if (next !== null) { applyQuality(next); settings.autoLevel = next; saveSettings(); }
  }
  frame.lastNow = now;
  // Work out the roads ahead a little at a time (the workers have their own
  // copies), so driving into new country never waits on routing. Loading
  // waits for those within 1.6 km (with more time a frame for them).
  roadsReady = profiler.measure('roadPrep', () => loading ? world.prepareRoads(vehicle.x, vehicle.z, 1600, 30) : world.prepareRoads(vehicle.x, vehicle.z, 3000, 1.5));
  const wasLoading = loading;
  processStreaming();
  // Loading completion resets the clock; do not apply this frame’s old delta.
  if (wasLoading && !loading) { render(0); return; }
  if (!running && !garage.open) { if (now - idleRenderAt < (loading ? 100 : 200)) return; idleRenderAt = now; }
  if (running && carReady && drivable()) {
    const physicsStarted = performance.now();
    accumulator += dt;
    const obstacles = nearbyObstacles();
    while (accumulator >= FIXED_DT) {
      stepVehicle(vehicle, input, world, obstacles);
      vehiclePresentation.advance(vehicle, FIXED_DT); accumulator -= FIXED_DT;
    }
    profiler.record('physics', performance.now() - physicsStarted);
    processBreakage(); debris.update(dt, world); treeBreakage.update(dt, world); updateFallingSigns(dt);
    dustColor.copy(earthDust).lerp(sandDust, world.desertAt(vehicle.x, vehicle.z));
    dust.update(dt, vehicle, vehicle.onDirt && roadLook.uWet.value < .3 && roadLook.uSnowCover.value < .3 && world.frostAt(vehicle.x, vehicle.z) < .3, dustColor, renderer.domElement.height, camera.fov);
    if (shownAsset?.nozzles && vehicle.kind === 'roadster') { const hover = hoverWorld(world); emitVapour(dt, vehicle, shownAsset.nozzles, (x, z) => hover.surface(x, z)); }
    if (vehicle.kind === 'lightcycle') {
      emitWaterSpray(dt, vehicle);
      if (vehicle.skimming !== reportedWater) { reportedWater = vehicle.skimming; if (reportedWater) toast('Over the water — the neon boost fires and you ride across'); }
    }
    vapour.update(dt, vehicle, false, dustColor, renderer.domElement.height, camera.fov);
    waterSpray.update(dt, vehicle, false, dustColor, renderer.domElement.height, camera.fov);
    if (vehicle.kind === 'roadster') {
      if (vehicle.overWater !== reportedWater) { reportedWater = vehicle.overWater; if (reportedWater) toast('Over the water — the thrusters hold you up'); }
      if (!vehicle.gas && !reportedEmpty) toast('Thrusters empty — they refill as you drive');
      reportedEmpty = !vehicle.gas;
    }
    if (vehicle.boatMode !== reportedBoat) {
      reportedBoat = vehicle.boatMode;
      toast(reportedBoat ? 'Deep water — deploying boat hull' : 'Shore reached — returning to wheels');
    }
    // Tilt pitch is measured from how the phone is held when the wings come out.
    if (vehicle.flightMode !== reportedPlane) { reportedPlane = vehicle.flightMode; if (reportedPlane && tilt.reading) tilt.neutral = tilt.reading.lean; }
    if (vehicle.flying !== reportedFlying) {
      reportedFlying = vehicle.flying;
      if (vehicle.kind === 'lightcycle') toast(reportedFlying ? coarse ? 'Airborne · drag the ring to climb, dive and roll · BOOST is the afterburner · LAND folds it' : 'Airborne · Space climbs · Shift dives · F afterburner · T simple controls · G lands' : 'Back on your wheels');
      else toast(reportedFlying ? coarse ? settings.tilt ? 'Airborne · turn the phone to roll · tilt toward you to climb, away to dive · LAND folds the wings' : 'Airborne · drag the ring to climb, dive and roll · SIMPLE for easy controls · LAND folds the wings' : 'Airborne · Space climbs · Shift dives · T simple controls · F lands'
        : vehicle.floating ? 'Splashdown — back to boat' : 'Touchdown');
    }
    if (vehicle.landings > reportedLanding) {
      reportedLanding = vehicle.landings;
      if (vehicle.airDistance > 25) toast(`${vehicle.airRoll > Math.PI ? 'Barrel roll! · ' : ''}${Math.round(vehicle.airDistance)} m jump · ${vehicle.airtime.toFixed(1)} seconds of air`);
    }
    streamWorld(); uiTime += dt; mapTime += dt;
    if (uiTime > .12) { uiTime = 0; updateHUD(); }
    if (!coarse && mapTime > .3) { mapTime = 0; drawMap(); } // phones have no minimap
  }
  render(running ? dt : 0);
  const frameCPU = performance.now() - frameStarted;
  if (running) profiler.record('frameCPU', frameCPU);
  if (perfMeter.visible) perfMeter.frame(frameCPU, now, { draws: drawStats.calls, triangles: drawStats.triangles, level: theme === '16bit' ? '16-bit' : qualityNames[levels[qualityLevel].name] ?? 'Medium+', pixelRatio: renderer.domElement.height / (innerHeight || 1), paused: !running }, gpuTimer ? gpuTimer.drain() : null);
}
addEventListener('resize', fitRenderer); // (moving between displays can change devicePixelRatio too)
// Phones drop the graphics context when you switch apps. Three.js rebuilds its
// GPU state when the browser hands it back (geometry and textures re-upload
// from memory; shadow maps and the blur's targets are redrawn every frame),
// so only the cars' baked reflections need making again. The drive carries
// on from the pause menu, where it stopped.
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); pause(); contextLost = true; toast('Graphics paused · restoring…'); });
renderer.domElement.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  gpuTimer = createGpuTimer(renderer.getContext());
  if (standinsNeedBake && nature) bakeStandins(nature);
  for (const loading of vehicleAssets.values()) loading.then(asset => asset.relight()).catch(() => {});
  motionBlur.reset(); render(0);
  toast('Graphics restored · pick up where you left off');
});

themeReady = true; if (theme === '16bit') applyQuality(qualityLevel);
syncSeed(); syncSound(); syncSettings(); syncTime(); beginWorldLoad(); resetCamera(); updateHUD(); drawMap(); render(0);
requestAnimationFrame(frame);

profiler.record('initialLoad', performance.now() - bootStarted);
if (testMode) window.__driveTest = { resetMetrics: () => profiler.reset(), sakuraImpact: () => {
  if (!sakuraImpactTarget) return null;
  const refs = chunks.get(`${Math.floor(sakuraImpactTarget.x / CHUNK)},${Math.floor(sakuraImpactTarget.z / CHUNK)}`)?.propInstances.get(sakuraImpactTarget.id) ?? [];
  return { id: sakuraImpactTarget.id, broken: world.brokenProps.has(sakuraImpactTarget.id), surfaces: refs.length, hidden: refs.length > 0 && refs.every(({ mesh, index }) => { mesh.getMatrixAt(index, matrix); return matrix.elements[0] === 0 && matrix.elements[5] === 0 && matrix.elements[10] === 0; }), emitting: blossomNearby().some(p => p.x === sakuraImpactTarget.x && p.z === sakuraImpactTarget.z) };
}, snapshot: () => {
  const visibleGrass = [...chunks.values()].filter(c => c.group.visible && c.grassMesh?.visible);
  const tufts = visibleGrass.reduce((n, c) => n + c.grassMesh.geometry.instanceCount, 0);
  const grassStats = { range: grass.range, meshes: visibleGrass.length, tufts, triangles: tufts * grass.trianglesPerTuft };
  let carMeshes = 0, carDraws = 0; car.traverse(o => { if (o.isMesh) carMeshes++; }); car.traverseVisible(o => { if (o.isMesh) carDraws++; });
  let hiddenProps = 0;
  for (const chunk of chunks.values()) for (const [id, refs] of chunk.propInstances) {
    if (!world.brokenProps.has(id)) continue;
    const hidden = refs.every(({ mesh, index }) => { mesh.getMatrixAt(index, matrix); return matrix.elements[0] === 0 && matrix.elements[5] === 0 && matrix.elements[10] === 0; });
    if (hidden) hiddenProps++;
  }
  const natureInstances = {};
  for (const chunk of chunks.values()) if (chunk.group.visible) chunk.group.traverse(o => { if (o.isInstancedMesh && o.userData.natureKind) natureInstances[o.userData.natureKind] = (natureInstances[o.userData.natureKind] || 0) + o.count; });
  const impostorCount = [...farTiles.values()].reduce((n, t) => n + (t.userData.impostors?.meshes ?? []).reduce((m, mesh) => m + (mesh.isInstancedMesh ? mesh.count : 0), 0), 0);
  return { clouds: { cloudiness: weather.clouds, drift: clouds.drift.toArray(), banks: clouds.count }, time: { hours: clock.hours, clock: clockLabel(clock.hours), day: dayLight.day, night: dayLight.night, sunHeight: dayLight.sun[1], key: sun.intensity, exposure: renderer.toneMappingExposure, headlights: lightsOn }, weather: { kind: weather.target.kind, region: weather.target.region, chance: weather.target.chance, rain: weather.rain, snow: weather.snow, sand: weather.sand, blizzard: weather.blizzard, haze: weather.haze, particles: weatherFx.counts, petals: petals.count, strikes: lightning.strikes, flash: lightning.flash, fogColor: '#' + scene.fog.color.getHexString(), sun: sun.intensity }, horizon: { ultraTiles: ultraTiles.size, impostors: impostorCount, impostorsVisible: impostorsEnabled, distantWater: waterSystem.distantCount, fogNear: scene.fog.near, fogFar: scene.fog.far, cameraNear: camera.near, cameraFar: camera.far, stormCulled: camera.far < CAMERA_FAR }, flight: { mode: vehicle.flightMode, progress: vehicle.flight, flying: vehicle.flying, simpleControls: simpleFlight, airspeed: vehicle.airspeed, power: vehicle.power, load: vehicle.load, buffet: vehicle.buffet, wind: [world.wind.x, world.wind.z, world.wind.turbulence], cameraBank, altitude: vehicle.y - world.surface(vehicle.x, vehicle.z), propeller: propellerAngle, turbine: turbineAngle, trail: cycleTrail.count, trailLit: cycleTrail.samples().at(-1)?.strength ?? 0, wingsVisible: car.getObjectByName('WingSeg1_L')?.visible ?? false, wingspan: car.getObjectByName('WingTip_L') ? car.getObjectByName('WingTip_L').getWorldPosition(new THREE.Vector3()).distanceTo(car.getObjectByName('WingTip_R').getWorldPosition(new THREE.Vector3())) : 0, clouds: clouds.count }, quality: { preset: settings.quality, level: levels[qualityLevel].name, pixelRatio: renderer.getPixelRatio(), shadow: sun.shadow.mapSize.x, farShadow: farSun.castShadow ? farSun.shadow.mapSize.x : 0, grassDensity: grass.density }, controls: { sensitivity: settings.sensitivity, tilt: settings.tilt, tiltActive: tiltActive(), pitchAxis: input.pitchAxis ?? null, steer: input.steer ?? null, throttle: throttleInput() }, water: { lakes: waterSystem.count, wakes: waterSystem.wakeCount }, natureAsset: { ready: Boolean(nature), error: natureError, assets: nature?.stats ?? [], instances: natureInstances }, grass: grassStats, metrics: profiler.snapshot(), draws: drawStats.calls, triangles: drawStats.triangles, motionBlur: settings.motionBlur, carMeshes, carDraws, carAsset: { ready: carReady, error: carError, kind: shownAsset?.kind ?? null, name: VEHICLE_SPECS[shownAsset?.kind]?.model ?? null, lean: bikeLean, trailPoints: cycleTrail.count, rider: Boolean(shownAsset?.model.getObjectByName('Rider')), plumes: plumes?.visible ?? 0, vapour: vapour.count, wingAngle: shownAsset?.wing?.rotation.x ?? null, animationDuration: transformation?.duration, hullSpan: car.getObjectByName('Hull_R')?.position.x - car.getObjectByName('Hull_L')?.position.x, triangles: carTriangles, wheelPivots: wheelPivots.map(p => p.parent.position.toArray()), wheelSteer: wheelPivots.map(p => p.rotation.y), wheelSpin: wheelSpinners.map(p => p.rotation.x), headlights: headMat.emissiveIntensity, brakes: brakeMat.emissiveIntensity }, chunks: chunks.size, farTiles: farTiles.size, loading, generation, streamError, pending: pending.size, stalePending: [...pending.values()].filter(job => job.generation !== generation).length, queued: jobs.length, carBatching: carBatching.map(({ before, after }) => ({ before, after })), vehicle: { ...vehicle }, renderPose: { ...vehiclePresentation.pose }, debris: debris.count, fallingTrees: treeBreakage?.count ?? 0, sound: audio ? { muted, played: audio.breaks.played, active: audio.breaks.active, effects: audio.vehicle.played, effectTypes: audio.vehicle.playedBy, gear: audio.vehicle.gear, masterGain: audio.master.gain.value, sfxGain: audio.sfx.gain.value, music: { track: audio.music.track?.id ?? null, playing: audio.music.playing, level: audio.music.level, started: audio.music.started, time: audio.music.time } } : null, brokenProps: world.brokenProps.size, hiddenProps, accumulator, cameraError: cameraPosition.distanceTo(desiredCamera) + cameraTarget.distanceTo(look), camera: cameraPosition.toArray(), target: cameraTarget.toArray(), garage: { open: garage.open, kind: showroom.kind, preview: showroom.previewing } };
} };
