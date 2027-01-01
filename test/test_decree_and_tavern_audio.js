'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROOT, verifyAllScriptsParse } = require('./load_sim.js');

function createAudioSandbox() {
  const created = [];
  let nowMs = 100000;
  let nextTimerId = 1;
  const timeouts = new Map();
  const intervals = new Map();
  const docListeners = {};

  const doc = {
    hidden: false,
    getElementById: () => null,
    addEventListener(evt, fn) {
      if (!docListeners[evt]) docListeners[evt] = [];
      docListeners[evt].push(fn);
    },
    setHidden(flag) {
      doc.hidden = Boolean(flag);
      const list = docListeners.visibilitychange || [];
      for (let i = 0; i < list.length; i++) list[i]();
    }
  };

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
      this.nextPlayReject = null;
      this.listeners = {};
      created.push(this);
    }
    addEventListener(evt, fn) {
      if (!this.listeners[evt]) this.listeners[evt] = [];
      this.listeners[evt].push(fn);
    }
    emit(evt) {
      if (evt === 'ended') {
        this.ended = true;
        this.paused = true;
      }
      const list = this.listeners[evt] || [];
      for (let i = 0; i < list.length; i++) list[i]();
    }
    play() {
      if (this.nextPlayReject) {
        const err = this.nextPlayReject;
        this.nextPlayReject = null;
        return Promise.reject(err);
      }
      this.ended = false;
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
    document: doc,
    Audio: MockAudio,
    performance: { now: () => nowMs },
    location: { protocol: 'file:' },
    localStorage: {
      getItem: () => null,
      setItem: () => {}
    },
    setTimeout: (fn, delay) => {
      const id = nextTimerId++;
      timeouts.set(id, { fn, delay: Number(delay) || 0, runAt: nowMs + (Number(delay) || 0) });
      return id;
    },
    clearTimeout: (id) => {
      timeouts.delete(id);
    },
    setInterval: (fn, delay) => {
      const id = nextTimerId++;
      intervals.set(id, { fn, delay: Math.max(1, Number(delay) || 1), nextRun: nowMs + Math.max(1, Number(delay) || 1) });
      return id;
    },
    clearInterval: (id) => {
      intervals.delete(id);
    },
    Math, Number, String, Boolean, Array, Object, Float32Array, Promise, Date
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const audioSrc = fs.readFileSync(path.join(ROOT, 'src', 'audio.js'), 'utf8');
  vm.runInContext(audioSrc, sandbox, { filename: 'src/audio.js' });

  const advanceTime = (ms) => {
    const target = nowMs + ms;
    let guard = 0;
    while (guard++ < 500) {
      let earliest = target + 1;
      let kind = '';
      let tid = -1;
      for (const [id, rec] of timeouts.entries()) {
        if (rec.runAt <= target && rec.runAt < earliest) {
          earliest = rec.runAt;
          kind = 'timeout';
          tid = id;
        }
      }
      for (const [id, rec] of intervals.entries()) {
        if (rec.nextRun <= target && rec.nextRun < earliest) {
          earliest = rec.nextRun;
          kind = 'interval';
          tid = id;
        }
      }
      if (!kind) break;
      nowMs = earliest;
      if (kind === 'timeout') {
        const rec = timeouts.get(tid);
        timeouts.delete(tid);
        if (rec) rec.fn();
      } else {
        const rec = intervals.get(tid);
        if (rec) {
          rec.nextRun = nowMs + rec.delay;
          rec.fn();
        }
      }
    }
    nowMs = target;
  };

  return { Sim: sandbox.Sim, created, doc, timeouts, intervals, advanceTime, getNow: () => nowMs };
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

async function run() {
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

  // Check 4: 3-Track Shuffled BGM Playlist (bgm.ogg, bgm2.ogg, bgm3.ogg)
  const bgmFiles = ['bgm.ogg', 'bgm2.ogg', 'bgm3.ogg'];
  for (const f of bgmFiles) {
    const p = path.join(ROOT, 'assets', f);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 0, `Missing or empty BGM asset: ${p}`);
  }

  const bEnv = createAudioSandbox();
  const bSim = bEnv.Sim;
  bSim.Audio.init();
  const playlist = bSim.Audio._getBgmPlaylistForTest();
  assert.strictEqual(playlist.length, 3, 'Expected 3 BGM playlist tracks');
  assert.deepStrictEqual(
    Array.from(playlist, (t) => t.src),
    ['./assets/bgm.ogg', './assets/bgm2.ogg', './assets/bgm3.ogg'],
    'BGM playlist must use ./assets/bgm.ogg, bgm2.ogg, bgm3.ogg'
  );
  assert.ok(playlist.every((t) => t.el && t.el.loop === false), 'Every BGM track must have loop=false');
  assert.ok(playlist.every((t) => t.el.playCalls === 0), 'init() must not call play() before user-gesture unlock()');

  // Unlock starts chosen track at volume 0 and fades smoothly over 1.8s
  bSim.Audio.unlock();
  const startState = bSim.Audio._getBgmStateForTest();
  assert.ok(startState.currentIdx >= 0 && startState.currentIdx < 3, 'Starting track index must be 0..2');
  const firstEl = playlist[startState.currentIdx].el;
  assert.strictEqual(firstEl.paused, false, 'unlock() must start active BGM track');
  assert.strictEqual(firstEl.volume, 0, 'BGM track must start fade-in at volume 0');
  const targetVol1 = bSim.Audio.getState().bgmGain;
  bEnv.advanceTime(900);
  assert.ok(firstEl.volume > 0 && firstEl.volume < targetVol1, `Expected mid-fade volume (0 < ${firstEl.volume} < ${targetVol1})`);

  // Changing volume mid-fade scales active track immediately
  bSim.Audio.setBgmVolume(80);
  const targetVol2 = bSim.Audio.getState().bgmGain;
  assert.ok(targetVol2 > targetVol1, 'Raising BGM volume must increase target gain');
  bEnv.advanceTime(1000);
  assert.ok(Math.abs(firstEl.volume - targetVol2) < 0.001, `Expected fade-in to reach ${targetVol2}, got ${firstEl.volume}`);

  // 25 ended transitions: 4-8s gap every time, no back-to-back repeats, all 3 tracks visited
  const visited = new Set([startState.currentIdx]);
  let prevIdx = startState.currentIdx;
  for (let step = 0; step < 25; step++) {
    const curEl = playlist[prevIdx].el;
    curEl.emit('ended');
    const gapSt = bSim.Audio._getBgmStateForTest();
    assert.strictEqual(gapSt.waitingInGap, true, 'Track end must enter inter-track gap');
    assert.strictEqual(gapSt.hasGapTimer, true, 'Track end must schedule gap timer');
    const tRec = Array.from(bEnv.timeouts.values())[0];
    assert.ok(tRec && tRec.delay >= 4000 && tRec.delay <= 8000, `Gap delay must be 4000-8000ms, got ${tRec && tRec.delay}`);
    bEnv.advanceTime(tRec.delay + 10);
    const nextSt = bSim.Audio._getBgmStateForTest();
    assert.notStrictEqual(nextSt.currentIdx, prevIdx, `Track ${prevIdx} repeated back-to-back on transition ${step}`);
    assert.strictEqual(nextSt.waitingInGap, false, 'Gap flag must clear after transition');
    const nextEl = playlist[nextSt.currentIdx].el;
    assert.strictEqual(nextEl.paused, false, 'Next BGM track must start playing after gap');
    visited.add(nextSt.currentIdx);
    prevIdx = nextSt.currentIdx;
  }
  assert.strictEqual(visited.size, 3, 'Shuffle must visit all 3 BGM tracks');

  // Mute during inter-track gap cancels pending timer; unmute starts cleanly
  playlist[prevIdx].el.emit('ended');
  assert.strictEqual(bSim.Audio._getBgmStateForTest().hasGapTimer, true, 'Gap timer active before mute');
  bSim.Audio.toggleMute();
  assert.strictEqual(bSim.Audio._getBgmStateForTest().hasGapTimer, false, 'Mute must cancel pending gap timer');
  assert.strictEqual(bSim.Audio._getBgmStateForTest().waitingInGap, false, 'Mute must clear waitingInGap');
  assert.ok(playlist.every((t) => t.el.paused && t.el.volume === 0), 'Mute must pause and zero all BGM tracks');
  bSim.Audio.toggleMute();
  const postUnmuteIdx = bSim.Audio._getBgmStateForTest().currentIdx;
  assert.strictEqual(playlist[postUnmuteIdx].el.paused, false, 'Unmute must resume BGM playback');

  // Mute mid-track pauses active track and zeroes volume
  bEnv.advanceTime(2000);
  bSim.Audio.toggleMute();
  assert.strictEqual(playlist[postUnmuteIdx].el.paused, true, 'Mid-track mute must pause active track');
  assert.strictEqual(playlist[postUnmuteIdx].el.volume, 0, 'Mid-track mute must zero active volume');
  bSim.Audio.toggleMute();
  assert.strictEqual(playlist[postUnmuteIdx].el.paused, false, 'Unmute must resume active track');

  // Tab visibility hidden cancels pending gap timer & pauses; visible resumes cleanly
  const visIdx = bSim.Audio._getBgmStateForTest().currentIdx;
  playlist[visIdx].el.emit('ended');
  assert.strictEqual(bSim.Audio._getBgmStateForTest().hasGapTimer, true);
  bEnv.doc.setHidden(true);
  assert.strictEqual(bSim.Audio._getBgmStateForTest().hasGapTimer, false, 'Hidden tab must cancel pending gap timer');
  bEnv.doc.setHidden(false);
  const visResIdx = bSim.Audio._getBgmStateForTest().currentIdx;
  assert.strictEqual(playlist[visResIdx].el.paused, false, 'Visible tab must resume BGM cleanly');
  bEnv.doc.setHidden(true);
  assert.strictEqual(playlist[visResIdx].el.paused, true, 'Hidden tab must pause active BGM track');
  bEnv.doc.setHidden(false);
  assert.strictEqual(playlist[bSim.Audio._getBgmStateForTest().currentIdx].el.paused, false, 'Visible tab must resume active BGM track');

  // Error handling: NotAllowedError must NOT mark broken; load/play errors mark broken & advance gracefully
  const eEnv = createAudioSandbox();
  const eSim = eEnv.Sim;
  eSim.Audio.init();
  const eList = eSim.Audio._getBgmPlaylistForTest();
  const firstEIdx = eSim.Audio._getBgmStateForTest().currentIdx;
  eList[firstEIdx].el.nextPlayReject = { name: 'NotAllowedError', message: 'autoplay blocked' };
  eSim.Audio.unlock();
  await Promise.resolve();
  assert.strictEqual(eList[firstEIdx].broken, false, 'NotAllowedError must NOT mark BGM track broken');

  const secondEIdx = (firstEIdx + 1) % 3;
  eList[firstEIdx].el.nextPlayReject = { name: 'NotSupportedError', message: 'decode failed' };
  eSim.Audio.setBgmVolume(50);
  await Promise.resolve();
  await Promise.resolve();
  assert.strictEqual(eList[firstEIdx].broken, true, 'NotSupportedError must mark failing track broken');
  const recoveredIdx = eSim.Audio._getBgmStateForTest().currentIdx;
  assert.notStrictEqual(recoveredIdx, firstEIdx, 'Playback error must advance to another track');
  assert.strictEqual(eList[recoveredIdx].el.paused, false, 'Replacement track must play after error');

  // Media error event on active track also marks broken & advances to the remaining healthy track
  eList[recoveredIdx].el.emit('error');
  assert.strictEqual(eList[recoveredIdx].broken, true, 'error event must mark active track broken');
  const lastHealthyIdx = eSim.Audio._getBgmStateForTest().currentIdx;
  assert.ok(lastHealthyIdx !== firstEIdx && lastHealthyIdx !== recoveredIdx, `Expected advance to healthy track (${secondEIdx}), got ${lastHealthyIdx}`);
  assert.strictEqual(eList[lastHealthyIdx].el.paused, false, 'Remaining healthy track must play');

  console.log('[PASS] Check 4: 3-track BGM playlist (no repeats, 4-8s gap, 1.8s fade, mute/visibility/error handling)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
