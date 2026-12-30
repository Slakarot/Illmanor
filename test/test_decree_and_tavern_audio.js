'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROOT, verifyAllScriptsParse } = require('./load_sim.js');

function createAudioSandbox() {
  const created = [];
  class MockAudio {
    constructor(src) {
      this.src = src;
      this.loop = false;
      this.preload = '';
      this.volume = 1;
      this.currentTime = 0;
      this.paused = true;
      this.ended = false;
      this.duration = 24;
      this.playCalls = 0;
      this.pauseCalls = 0;
      this.listeners = {};
      created.push(this);
    }
    addEventListener(evt, fn) {
      this.listeners[evt] = fn;
    }
    play() {
      this.paused = false;
      this.playCalls++;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
      this.pauseCalls++;
    }
  }

  const sandbox = {
    window: null,
    globalThis: null,
    Audio: MockAudio,
    performance: { now: () => 100000 },
    location: { protocol: 'file:' },
    localStorage: {
      getItem: () => null,
      setItem: () => {}
    },
    setInterval: () => 1,
    clearInterval: () => {},
    Math, Number, String, Boolean, Array, Object, Float32Array, Promise, Date
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const audioSrc = fs.readFileSync(path.join(ROOT, 'src', 'audio.js'), 'utf8');
  vm.runInContext(audioSrc, sandbox, { filename: 'src/audio.js' });
  return { Sim: sandbox.Sim, created };
}

function makeMockWorld(withTavern) {
  const w = 60, h = 40;
  const grid = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => ({ type: { id: 1 }, onFire: false, fuel: 0 }))
  );
  return {
    w, h, grid,
    weather: 'Clear',
    season: 'Summer',
    ambientTemp: 20,
    hour: 19,
    _activeBurningCount: 0,
    tavern: withTavern ? { x0: 25, y0: 15, w: 8, h: 6, exists: true } : null,
    tavernEstateId: withTavern ? 7 : 0,
    countTavernPatrons: () => 2
  };
}

function run() {
  verifyAllScriptsParse();

  // Check 1: All 6 .ogg files exist in assets/
  const requiredFiles = [
    'bar_decree.ogg',
    'bell_decree.ogg',
    'coin_decree.ogg',
    'smite_decree.ogg',
    'patrol_decree.ogg',
    'amb_tavern.ogg'
  ];
  for (const f of requiredFiles) {
    const p = path.join(ROOT, 'assets', f);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 0, `Missing or empty audio asset: ${p}`);
  }
  console.log('[PASS] Check 1: All 6 .ogg assets present in assets/');

  // Check 2: One-shot decree SFX mapping, autoplay unlock, mute, rapid retriggers
  const { Sim, created } = createAudioSandbox();
  Sim.Audio.init();
  const tavernElsAfterInit1 = created.filter((a) => a.src.endsWith('amb_tavern.ogg')).length;
  Sim.Audio.init(); // single-instance guard
  const tavernElsAfterInit2 = created.filter((a) => a.src.endsWith('amb_tavern.ogg')).length;
  assert.strictEqual(tavernElsAfterInit2, tavernElsAfterInit1, 'init() must never spawn duplicate amb_tavern.ogg instances');

  // Autoplay locked: decree SFX must fail silently without playing
  assert.strictEqual(Sim.Audio.playUiSfx('tavern_cheer'), false, 'Decree SFX must stay silent before unlock()');
  Sim.Audio.unlock();

  const mapping = [
    ['tavern_cheer', 'bar_decree.ogg'],
    ['plaza_bell', 'bell_decree.ogg'],
    ['coin_toss', 'coin_decree.ogg'],
    ['smite_thunder', 'smite_decree.ogg'],
    ['patrol_horn', 'patrol_decree.ogg']
  ];
  for (const [alias, file] of mapping) {
    const ok = Sim.Audio.playUiSfx(alias);
    assert.strictEqual(ok, true, `Expected playUiSfx('${alias}') to return true`);
    const last = Sim.Audio._getLastDecreeForTest();
    assert.ok(last.src.endsWith(file), `Expected ${alias} -> ${file}, got ${last.src}`);
    const pool = Sim.Audio._getDecreePoolForTest(alias);
    assert.ok(pool && pool.els.every((e) => e.loop === false), `Expected non-looping pool for ${file}`);
  }

  // Rapid back-to-back retriggers rotate pool slots & reset currentTime=0
  const coinPool = Sim.Audio._getDecreePoolForTest('coin_toss');
  coinPool.els[0].currentTime = 1.25;
  for (let i = 0; i < 4; i++) {
    assert.strictEqual(Sim.Audio.playUiSfx('coin_toss'), true);
  }
  const totalCoinPlays = coinPool.els.reduce((s, e) => s + e.playCalls, 0);
  assert.ok(totalCoinPlays >= 5, `Expected rapid retriggers to all fire, got ${totalCoinPlays}`);
  assert.strictEqual(coinPool.els[0].currentTime, 0, 'Expected currentTime reset to 0 on reuse');

  // Respect mute state
  Sim.Audio.toggleMute();
  assert.strictEqual(Sim.Audio.playUiSfx('bar_decree'), false, 'Muted state must block decree SFX');
  Sim.Audio.toggleMute();
  console.log('[PASS] Check 2: All 5 decree SFX map cleanly, respect unlock/mute, and survive rapid retriggers');

  // Check 3: Zoom- & proximity-gated amb_tavern.ogg smooth fade & lifecycle resets
  const tvStem = Sim.Audio._getStemForTest('tavern');
  assert.ok(tvStem && tvStem.el, 'Expected tavern stem initialized');

  // No tavern
  Sim.Audio.updateAmbience(makeMockWorld(false), { simSpeed: 1, camera: { x: 20, y: 12, w: 18, h: 12, zoom: 2.2 } }, true);
  assert.strictEqual(Sim.Audio.getState().stemTarget.tavern, 0, 'No tavern -> target 0');

  const wTav = makeMockWorld(true);
  // Zoomed out (< 1.35)
  Sim.Audio.updateAmbience(wTav, { simSpeed: 1, camera: { x: 10, y: 5, w: 40, h: 30, zoom: 1.2 } }, true);
  assert.strictEqual(Sim.Audio.getState().stemTarget.tavern, 0, 'zoom < 1.35 -> target 0');

  // Panned away while zoomed in
  Sim.Audio.updateAmbience(wTav, { simSpeed: 1, camera: { x: 0, y: 0, w: 12, h: 10, zoom: 2.4 } }, true);
  assert.strictEqual(Sim.Audio.getState().stemTarget.tavern, 0, 'Panned away -> target 0');

  // Paused or Main Menu while zoomed in on tavern
  Sim.Audio.updateAmbience(wTav, { simSpeed: 0, camera: { x: 21, y: 12, w: 16, h: 12, zoom: 2.2 } }, true);
  assert.strictEqual(Sim.Audio.getState().stemTarget.tavern, 0, 'Paused -> target 0');
  Sim.Audio.updateAmbience(wTav, { simSpeed: 1, inMainMenu: true, camera: { x: 21, y: 12, w: 16, h: 12, zoom: 2.2 } }, true);
  assert.strictEqual(Sim.Audio.getState().stemTarget.tavern, 0, 'Main Menu -> target 0');

  // Zoomed in directly on completed Mead Hall -> fades in smoothly
  const st1 = Sim.Audio.updateAmbience(wTav, { simSpeed: 1, camera: { x: 21, y: 12, w: 16, h: 12, zoom: 2.2 } }, true);
  const cur1 = Sim.Audio.getState().stemCurrent.tavern;
  assert.ok(st1.tavern > 0.3, `Expected audible target zoomed in on tavern, got ${st1.tavern}`);
  assert.ok(cur1 > 0 && cur1 < st1.tavern, `Expected smooth fade-in (0 < ${cur1} < ${st1.tavern})`);
  assert.strictEqual(tvStem.el.paused, false, 'Expected amb_tavern.ogg playing when faded in');

  // Zooming back out -> smoothly fades down to 0 and pauses
  let lastCur = cur1;
  for (let i = 0; i < 30; i++) {
    Sim.Audio.updateAmbience(wTav, { simSpeed: 1, camera: { x: 10, y: 5, w: 40, h: 30, zoom: 1.0 } }, true);
    lastCur = Sim.Audio.getState().stemCurrent.tavern;
  }
  assert.strictEqual(lastCur, 0, `Expected smooth fade-out to 0, got ${lastCur}`);
  assert.strictEqual(tvStem.el.paused, true, 'Expected amb_tavern.ogg paused at gain 0');

  // resetAmbience cleanly stops, zeroes, and rewinds without creating new instances
  Sim.Audio.updateAmbience(wTav, { simSpeed: 1, camera: { x: 21, y: 12, w: 16, h: 12, zoom: 2.2 } }, true);
  assert.strictEqual(tvStem.el.paused, false, 'Playing again before reset');
  Sim.Audio.resetAmbience();
  assert.strictEqual(Sim.Audio.getState().stemCurrent.tavern, 0, 'resetAmbience zeroes current');
  assert.strictEqual(Sim.Audio.getState().stemTarget.tavern, 0, 'resetAmbience zeroes target');
  assert.strictEqual(tvStem.el.paused, true, 'resetAmbience pauses amb_tavern.ogg');
  assert.strictEqual(tvStem.el.currentTime, 0, 'resetAmbience rewinds amb_tavern.ogg');
  assert.strictEqual(tvStem.el.volume, 0, 'resetAmbience zeroes volume');
  console.log('[PASS] Check 3: amb_tavern.ogg zoom/proximity/pause/menu gating, smooth fade & resetAmbience clean');
}

run();
