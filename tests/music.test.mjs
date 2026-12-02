import test from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { TRACKS, CROSSFADE, pickTrack, volumeGain, createMusic } from '../music.mjs';

// A repeatable stand-in for Math.random.
const seeded = (seed = 7) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const share = (mood, samples = 4000) => {
  const random = seeded(), counts = Object.fromEntries(TRACKS.map(t => [t.id, 0]));
  for (let i = 0; i < samples; i++) counts[pickTrack(null, mood, random).id]++;
  for (const id in counts) counts[id] /= samples;
  return counts;
};

test('every track is shipped, levelled and ends after the crossfade begins', async () => {
  assert.equal(TRACKS.length, 5);
  for (const track of TRACKS) {
    const file = await stat(new URL(`../assets/music/${track.id}.m4a`, import.meta.url));
    assert.ok(file.size > 1e6 && file.size < 4e6, `${track.id}: ${file.size} bytes`);
    assert.ok(track.level <= 0 && track.level > -6, `${track.id} is levelled down, not boosted`);
    assert.ok(track.end > CROSSFADE * 10, `${track.id} ends at ${track.end} s`);
  }
});

test('the next track is never the one just played', () => {
  const random = seeded();
  for (const track of TRACKS) for (let i = 0; i < 200; i++) assert.notEqual(pickTrack(track.id, { night: i % 2 }, random).id, track.id);
});

test('night favours Night Drive, the Roadster Redline, and the day the daytime drives', () => {
  const day = share({ night: 0 }), night = share({ night: 1 }), roadster = share({ night: 0, roadster: true });
  assert.ok(night['night-drive'] > .6, `night: ${night['night-drive']}`);
  assert.ok(day['night-drive'] < .1, `day: ${day['night-drive']}`);
  assert.ok(day['golden-hour-highway'] + day['chrome-highway'] > .6);
  assert.ok(roadster.redline > 2 * day.redline, `roadster ${roadster.redline} vs ${day.redline}`);
  for (const id in day) assert.ok(day[id] > 0, `${id} still plays now and then by day`);
});

test('synthwave opens with Synth and mostly comes back to it; other drives play it now and then', () => {
  const random = seeded(), mood = { night: .6, synthwave: true };
  assert.equal(pickTrack(null, mood, random).id, 'synth');
  let again = 0;
  for (let i = 0; i < 4000; i++) if (pickTrack('redline', mood, random).id === 'synth') again++;
  assert.ok(again / 4000 > .6, `after another track: ${again / 4000}`);
  const day = share({ night: 0 });
  assert.ok(day.synth > 0 && day.synth < .15, `day: ${day.synth}`);
});

test('the volume slider maps to a gain that rises smoothly from silence to full', () => {
  assert.equal(volumeGain(0), 0); assert.equal(volumeGain(1), 1);
  assert.equal(volumeGain(-1), 0); assert.equal(volumeGain(2), 1);
  for (let v = .05; v <= 1; v += .05) assert.ok(volumeGain(v) > volumeGain(v - .05));
  assert.ok(Math.abs(20 * Math.log10(volumeGain(.5)) + 12) < .1, 'half the slider is about -12 dB');
});

test('rapid track switches and stop cancel pending crossfade timers so the active deck keeps playing', () => {
  const timers = new Map();
  let nextId = 1;
  const origAudio = globalThis.Audio, origSet = globalThis.setTimeout, origClear = globalThis.clearTimeout;
  const decks = [];
  class FakeAudio {
    constructor() { this.paused = true; this.currentTime = 0; this.src = ''; this.preload = ''; decks.push(this); }
    addEventListener() {}
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), connect: next => next });
  const context = { currentTime: 0, createGain: node, createBiquadFilter: node, createMediaElementSource: node };
  globalThis.Audio = FakeAudio;
  globalThis.setTimeout = (fn) => { const id = nextId++; timers.set(id, fn); return id; };
  globalThis.clearTimeout = (id) => { timers.delete(id); };
  try {
    const music = createMusic(context, node());
    music.start();
    assert.equal(timers.size, 1, 'one fade timer scheduled on start');
    const firstTimer = [...timers.keys()][0];
    // Rapidly switch back to the other deck before the first timer fires.
    music.next();
    assert.equal(timers.has(firstTimer), false, 'previous fade timer cancelled on next()');
    assert.equal(timers.size, 1, 'only latest fade timer remains');
    // Firing the remaining timer pauses only the inactive deck, leaving the active deck playing.
    for (const [id, fn] of [...timers]) { timers.delete(id); fn(); }
    assert.equal(music.playing, true, 'active deck stays playing after crossfade finishes');
    // stop() cancels any pending fade timer and pauses both decks.
    music.next();
    assert.equal(timers.size, 1);
    music.stop();
    assert.equal(timers.size, 0, 'stop() cancels pending fade timer');
    assert.ok(decks.every(d => d.paused));
  } finally {
    globalThis.Audio = origAudio;
    globalThis.setTimeout = origSet;
    globalThis.clearTimeout = origClear;
  }
});
