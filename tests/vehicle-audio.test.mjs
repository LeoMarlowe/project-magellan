import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicleAudio, cycleDrive, CYCLE_WHEEL, synthesizeEffect, synthesizeEngine } from '../vehicle-audio.mjs';
import { createBreakAudio } from '../break-audio.mjs';
import { createThunder } from '../storm.mjs';

// Enough of an AudioContext to run the voices' logic, not their sound.
function fakeContext() {
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), playbackRate: param(), delayTime: param(), pan: param(), connect: next => next, disconnect() {}, start() {}, stop() {} });
  const context = { currentTime: 0, sampleRate: 8000, createBuffer: (channels, length) => ({ getChannelData: () => new Float32Array(length), copyToChannel() {} }) };
  for (const name of ['Gain', 'BiquadFilter', 'Oscillator', 'WaveShaper', 'Convolver', 'Delay', 'StereoPanner', 'BufferSource']) context[`create${name}`] = node;
  return context;
}
const bike = (state = {}) => ({ speed: 50, throttle: 1, grounded: true, surface: 'road', transform: 0, flight: 0, waterDepth: 0, slip: 0, cycle: true, neon: false, jumps: 0, ...state });

test('the Light Cycle glides up in pitch with no gears, and its pulse turns with the wheels', () => {
  let last = 0;
  for (let v = 0; v <= 139; v++) {
    const { pitch } = cycleDrive(v, 1);
    assert.ok(pitch > last, `pitch never drops: ${v} m/s`);
    last = pitch;
  }
  assert.ok(Math.abs(cycleDrive(80, 1).pulse - 80 / (2 * Math.PI * CYCLE_WHEEL)) < 1e-9);
  assert.ok(cycleDrive(0, 0).pulse > 0, 'parked, it still breathes');
});

test('the Light Cycle opens up with power, boost and lean, and rises off the ground', () => {
  const cruise = cycleDrive(50, 0);
  assert.ok(cycleDrive(50, 1).tone > cruise.tone && cycleDrive(50, 1).level > cruise.level);
  assert.ok(cycleDrive(50, 0, { neon: true }).tone > cruise.tone && cycleDrive(50, 0, { neon: true }).pitch > cruise.pitch);
  assert.ok(cycleDrive(50, 0, { lean: 1 }).tone > cruise.tone);
  assert.ok(cycleDrive(50, 1, { grounded: false }).pitch > cycleDrive(50, 1).pitch);
  assert.ok(cycleDrive(50, 0, { wheelie: 1 }).pitch > cruise.pitch);
});

test('the hubs’ pulse never takes the Light Cycle’s level past zero', () => {
  for (let v = 0; v <= 139; v += 3) {
    const { pulseDepth } = cycleDrive(v, .5);
    assert.ok(pulseDepth > 0 && pulseDepth < 1, `${v} m/s: ${pulseDepth}`);
  }
});

test('the Light Cycle’s one-shots sound, stay in range and end silently', () => {
  for (const type of ['neonOn', 'neonOff', 'hop']) {
    const samples = synthesizeEffect(type);
    let peak = 0;
    for (const x of samples) { assert.ok(Number.isFinite(x), type); peak = Math.max(peak, Math.abs(x)); }
    assert.ok(peak > .3 && peak <= 1, `${type} peak ${peak}`);
    assert.ok(Math.abs(samples.at(-1)) < .02, `${type} ends at ${samples.at(-1)}`);
  }
});

test('the boost and a jump each sound once, when they happen', () => {
  const context = fakeContext(), sounds = createVehicleAudio(context, context.createGain());
  sounds.update(bike(), 1 / 60);
  assert.deepEqual(sounds.playedBy, {});
  for (let i = 0; i < 3; i++) sounds.update(bike({ neon: true, jumps: 1 }), 1 / 60);
  assert.deepEqual(sounds.playedBy, { neonOn: 1, hop: 1 });
  sounds.update(bike({ jumps: 1 }), 1 / 60);
  assert.equal(sounds.playedBy.neonOff, 1);
});

test('what the bike did before the sound started, or before a recovery, makes no sound', () => {
  const context = fakeContext(), sounds = createVehicleAudio(context, context.createGain());
  sounds.update(bike({ jumps: 4 }), 1 / 60);
  assert.deepEqual(sounds.playedBy, {});
  sounds.clear();
  sounds.update(bike({ jumps: 4 }), 1 / 60);
  assert.deepEqual(sounds.playedBy, {});
  sounds.update(bike({ jumps: 5 }), 1 / 60);
  assert.deepEqual(sounds.playedBy, { hop: 1 });
});

test('the other vehicles don’t make the bike’s sounds, and it doesn’t pop like the V8', () => {
  const context = fakeContext(), sounds = createVehicleAudio(context, context.createGain());
  sounds.update(bike({ cycle: false, electric: true }), 1 / 60);
  sounds.update(bike({ cycle: false, electric: true, neon: true, jumps: 3 }), 1 / 60);
  assert.deepEqual(sounds.playedBy, {});
  const random = Math.random;
  Math.random = () => 0; // the pop fires whenever it can
  try {
    for (let i = 0; i < 120; i++) sounds.update(bike({ speed: 90, throttle: 1 }), 1 / 30);
    for (let i = 0; i < 30; i++) sounds.update(bike({ speed: 90, throttle: 0 }), 1 / 30);
  } finally { Math.random = random; }
  assert.equal(sounds.playedBy.pop, undefined);
});

test('engine synthesis wraps cleanly, thump fires at t=0, clear silences LFO depths, and voice stop releases once', () => {
  const engine = synthesizeEngine(8000, 4);
  let peak = 0;
  for (const x of engine) { assert.ok(Number.isFinite(x)); peak = Math.max(peak, Math.abs(x)); }
  assert.ok(Math.abs(peak - .9) < 1e-5, `normalized engine peak ${peak}`);

  const gains = [], sources = [], allNodes = [];
  const param = (v = 0) => ({
    value: v,
    setTargetAtTime(target) { this.value = target; },
    setValueAtTime(target) { this.value = target; },
    cancelScheduledValues() {},
  });
  const makeNode = (kind) => {
    const n = {
      kind, disconnects: 0, onended: null,
      gain: param(1), frequency: param(), Q: param(), playbackRate: param(1), delayTime: param(), pan: param(),
      connect(next) { return next; },
      disconnect() { this.disconnects++; },
      start() {},
      stop() { this.onended?.(); },
    };
    allNodes.push(n);
    if (kind === 'Gain') gains.push(n);
    if (kind === 'BufferSource') sources.push(n);
    return n;
  };
  const context = {
    currentTime: 0, sampleRate: 8000,
    createBuffer: (channels, length) => ({ getChannelData: () => new Float32Array(length), copyToChannel() {} }),
  };
  for (const kind of ['Gain', 'BiquadFilter', 'Oscillator', 'WaveShaper', 'Convolver', 'Delay', 'StereoPanner', 'BufferSource']) {
    context[`create${kind}`] = () => makeNode(kind);
  }
  const output = makeNode('Output');
  const sounds = createVehicleAudio(context, output);

  // Thump fires immediately at currentTime === 0 (no 180 ms startup blackout).
  sounds.thump(.8);
  assert.equal(sounds.playedBy.thump, 1);
  // Drive every LFO depth & weather gain non-zero, then clear().
  const initialGains = gains.map(g => g.gain.value);
  sounds.update({ speed: 60, airspeed: 60, throttle: 1, power: 1, grounded: true, floating: true, flying: true, surface: 'dirt', transform: 0, flight: 1, waterDepth: 1, slip: 5, buffet: 1, rain: 1, snow: 1, sand: 1 }, 1 / 60);
  sounds.update({ speed: 40, airspeed: 40, throttle: 1, power: 1, grounded: true, floating: false, flying: false, surface: 'dirt', transform: 0, flight: 0, waterDepth: .5, slip: 5, rain: 1, snow: 1, sand: 1 }, 1 / 60);
  const activeBeforeClear = sounds.active;
  assert.ok(activeBeforeClear > 0);
  sounds.clear();
  assert.equal(sounds.active, 0);
  // Every dynamic gain (except fixed-const routing gains that started non-zero, e.g. echoSend/wobbleDepth/engineBus) must be 0, and engineBus back at 1.
  // Specifically, any gain initialized to 0 that became non-zero during update() must return to 0 after clear() (excluding galeBend which modulates frequency, not gain).
  const leaked = gains.filter((g, i) => initialGains[i] === 0 && g.gain.value !== 0 && g.gain.value < 10);
  assert.deepEqual(leaked.map(g => g.gain.value), [], 'no LFO depth gain leaked after clear()');
  // Every stopped one-shot source disconnected exactly once (no double release via onended).
  const oneShots = sources.filter(s => s.disconnects > 0);
  assert.ok(oneShots.length >= activeBeforeClear);
  for (const s of oneShots) assert.equal(s.disconnects, 1, 'vehicle one-shot disconnects once on stop');

  // Break audio: voice.stop() clears onended so disconnect runs once.
  const beforeBreak = sources.length;
  const brk = createBreakAudio(context, output, 4, output);
  brk.play('tree', 30);
  assert.equal(brk.active, 1);
  brk.clear();
  assert.equal(brk.active, 0);
  assert.equal(sources[beforeBreak].disconnects, 1, 'break audio disconnects once on stop');

  // Thunder: play() tracks voices and clear() disconnects source, filter, gain, and panner.
  const beforeThunder = allNodes.length;
  const thunder = createThunder(context, output);
  thunder.play({ distance: 500, close: true }, .2);
  assert.equal(thunder.active, 1);
  thunder.clear();
  assert.equal(thunder.active, 0);
  const thunderNodes = allNodes.slice(beforeThunder);
  assert.equal(thunderNodes.length, 4);
  for (const n of thunderNodes) assert.equal(n.disconnects, 1, `thunder ${n.kind} disconnected once`);
});
