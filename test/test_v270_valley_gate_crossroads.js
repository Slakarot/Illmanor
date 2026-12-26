#!/usr/bin/env node
'use strict';

// test_v270_valley_gate_crossroads.js — Verification suite for v2.7.0c Uncurated Random Valley Gate Bands
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const SRC_ORDER = [
  'src/config.js',
  'src/meta.js',
  'src/logger.js',
  'src/audio.js',
  'src/traits.js',
  'src/appearances.js',
  'src/stage_renderer.js',
  'src/world.js',
  'src/world_path.js',
  'src/world_env.js',
  'src/world_estates.js',
  'src/world_politics.js',
  'src/world_crime.js',
  'src/npc.js',
  'src/npc_movement.js',
  'src/npc_survival.js',
  'src/npc_estates.js',
  'src/npc_social.js',
  'src/npc_crime.js',
  'src/save.js',
  'src/dvr.js',
  'src/renderer.js',
  'src/ui.js',
  'src/main.js'
];

// 1. Parse all 24 src/*.js files cleanly with vm.Script
for (const rel of SRC_ORDER) {
  const full = path.join(ROOT, rel);
  new vm.Script(fs.readFileSync(full, 'utf8'), { filename: full });
}
console.log(`PASS 1: All ${SRC_ORDER.length}/${SRC_ORDER.length} src/*.js files parsed cleanly with vm.Script`);

for (const rel of SRC_ORDER) {
  if (rel === 'src/ui.js' || rel === 'src/main.js') continue;
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a', `Expected v2.8.3a, got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.8.4a</title>'), 'index.html title must be v2.8.3a');
assert(html.includes('style.css?v=288'), 'style.css must use ?v=288');
assert(html.includes('id="crossroads-overlay"'), 'index.html must include #crossroads-overlay');
assert(html.includes('id="btn-cr-bar-gate"'), 'index.html must include #btn-cr-bar-gate');
assert(html.includes('id="chk-cr-pause-arrive"'), 'index.html must include #chk-cr-pause-arrive');
assert(html.includes('id="btn-cr-pause-now"'), 'index.html must include #btn-cr-pause-now');
for (const rel of SRC_ORDER) {
  assert(html.includes(`${rel}?v=288`), `index.html missing ${rel}?v=288`);
}
assert(!html.includes('?v=277'), 'No stale ?v=277 tags allowed');
console.log('PASS 2: Version v2.8.3a, #crossroads-overlay markup & index.html ?v=288 tags verified');

function makeWorld() {
  const w = new Sim.World(null, { skipGenerate: true });
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      w.setTile(x, y, T.GRASS, null, null, true);
      w.grid[y][x].temp = 16;
      w.grid[y][x].moisture = 0.35;
    }
  }
  w.spawnAnchorX = Math.floor(w.w / 2);
  w.spawnAnchorY = Math.floor(w.h / 2);
  w.weather = 'Clear';
  w.ambientTemp = 16;
  w.day = 12;
  w.hour = 0;
  w.tickCount = 840 * 11;
  w.crossroadsUiAttached = false;
  return w;
}

function makeMockCtx() {
  let fillCalls = 0;
  return {
    get calls() { return fillCalls; },
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    imageSmoothingEnabled: false,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    clearRect() {},
    fillRect() { fillCalls++; },
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() { fillCalls++; },
    stroke() {},
    arc() {},
    ellipse() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; }
  };
}

function isVolatile(tid) {
  return tid === 'cold_blooded' || Boolean(Sim.TRAITS[tid] && Sim.TRAITS[tid].category === 'dark');
}

// 3. Uncurated independent band variance across 40 deterministic Crossroads rolls
const origRand = Math.random;
try {
  Sim.withSeededRandom('cr-uncurated-v270c', () => {
    const w = makeWorld();
    const npcs = [];
    const logs = [];
    w._npcsRef = npcs;
    w.crossroadsUiAttached = true;

    let sawTwoBands = false;
    let sawThreeBands = false;
    let sawZeroCleanWave = false;
    let sawMultiSameKind = false;
    let sawOrganicBribe = false;
    const seenSizes = new Set();
    const kindTotals = { clean: 0, mixed: 0, volatile: 0 };
    const mockCtx = makeMockCtx();

    let savedPayoutWave = null;
    let savedPayoutBandIdx = -1;

    for (let r = 0; r < 40; r++) {
      w.openCrossroadsEvent(npcs, (msg) => logs.push(msg), { keepOpen: true });
      const bands = w.crossroads.bands;
      assert(bands.length === 2 || bands.length === 3, `Expected 2-3 bands, got ${bands.length}`);
      if (bands.length === 2) sawTwoBands = true;
      if (bands.length === 3) sawThreeBands = true;

      const waveKinds = { clean: 0, mixed: 0, volatile: 0 };
      const seenNames = new Set();
      for (let bi = 0; bi < bands.length; bi++) {
        const band = bands[bi];
        assert(['clean', 'mixed', 'volatile'].includes(band.kind), `Unexpected band kind: ${band.kind}`);
        waveKinds[band.kind]++;
        kindTotals[band.kind]++;
        assert(band.travelers.length >= 1 && band.travelers.length <= 3, `Unexpected group size ${band.travelers.length}`);
        seenSizes.add(band.travelers.length);

        let actualDark = 0;
        let actualDarkTravelers = 0;
        for (const tr of band.travelers) {
          const nk = tr.name.toLowerCase();
          assert(!seenNames.has(nk), `Duplicate traveler name in wave: ${tr.name}`);
          seenNames.add(nk);
          let hasDarkHere = false;
          for (let xi = 0; xi < tr.traits.length; xi++) {
            const tid = tr.traits[xi];
            assert(Sim.TRAITS[tid], `Unknown trait ID ${tid}`);
            if (isVolatile(tid)) {
              actualDark++;
              hasDarkHere = true;
            }
            const prior = tr.traits.slice(0, xi);
            assert(Sim.areTraitsCompatible(prior, tid), `Incompatible traits on ${tr.name}: ${tr.traits.join(', ')}`);
          }
          if (hasDarkHere) actualDarkTravelers++;
          if (tr.maskedTraitIndex >= 0) {
            assert(isVolatile(tr.traits[tr.maskedTraitIndex]), 'Masked trait must be volatile/dark');
            assert.strictEqual(tr.revealedBy, '', 'Without Watchman/Sleuth, masked trait stays hidden');
          }
          if (r === 0) {
            const before = mockCtx.calls;
            Sim.Appearances.drawPortrait(mockCtx, 0, 0, 44, {
              id: 0, name: tr.name, isFemale: tr.isFemale, lookBits: tr.lookBits,
              ageDays: tr.ageDays, calling: tr.preferredCalling, traits: tr.traits,
              color: tr.color, isCommonfolk: tr.isCommonfolk, alive: true
            }, { hour: 12 });
            assert(mockCtx.calls > before, `drawPortrait rendered nothing for ${tr.name}`);
          }
        }
        assert.strictEqual(band.darkCount, actualDark, 'band.darkCount must match rolled volatile traits');
        if (band.kind === 'clean') {
          assert.strictEqual(actualDark, 0, 'clean band must have 0 volatile traits');
          assert.strictEqual(band.marksPayout, 0, 'clean band must not offer bribe payout');
        } else if (band.kind === 'mixed') {
          assert(actualDark >= 1 && (actualDark === 1 || (actualDarkTravelers < band.travelers.length && actualDark <= 2)), `mixed classification mismatch: dark=${actualDark}, darkTr=${actualDarkTravelers}, len=${band.travelers.length}`);
        } else {
          assert(actualDark >= 2 && (actualDarkTravelers === band.travelers.length || actualDark >= 3), `volatile classification mismatch: dark=${actualDark}, darkTr=${actualDarkTravelers}, len=${band.travelers.length}`);
        }
        if (band.marksPayout > 0) {
          sawOrganicBribe = true;
          assert(band.kind !== 'clean', 'Only mixed/volatile bands should offer bribes');
          if (!savedPayoutWave) {
            savedPayoutWave = JSON.parse(JSON.stringify(w.crossroads));
            savedPayoutBandIdx = bi;
          }
        }
      }
      if (waveKinds.clean === 0) sawZeroCleanWave = true;
      if (waveKinds.clean >= 2 || waveKinds.mixed >= 2 || waveKinds.volatile >= 2) sawMultiSameKind = true;
    }

    assert(sawTwoBands && sawThreeBands, `Expected both 2-band and 3-band waves (2=${sawTwoBands}, 3=${sawThreeBands})`);
    assert(seenSizes.has(1) && seenSizes.has(2) && seenSizes.has(3), `Expected sizes 1,2,3; saw ${[...seenSizes].sort().join(',')}`);
    assert(sawZeroCleanWave, 'Expected at least one wave with 0 clean bands across 40 rolls');
    assert(sawMultiSameKind, 'Expected at least one wave with multiple bands of the same risk tier');
    assert(sawOrganicBribe, 'Expected at least one organic Civic Marks bribe across 40 rolls');
    assert(kindTotals.clean > 0 && kindTotals.mixed > 0 && kindTotals.volatile > 0, `Expected all emergent tiers across 40 rolls: ${JSON.stringify(kindTotals)}`);
    console.log(`PASS 3: Uncurated variance verified across 40 waves (clean=${kindTotals.clean}, mixed=${kindTotals.mixed}, volatile=${kindTotals.volatile}, zeroCleanWave=${sawZeroCleanWave})`);

    // 4. Admit rolled bribe band payout/spawn 1:1 parity + Bar the Gate (0 spawns)
    assert(savedPayoutWave && savedPayoutBandIdx >= 0, 'Expected a captured payout band');
    w.crossroads = savedPayoutWave;
    const chosenBand = w.crossroads.bands[savedPayoutBandIdx];
    const expectedPayout = chosenBand.marksPayout;
    const expectedFirst = chosenBand.travelers[0];
    const startMarks = w.civicMarks;
    w.resolveCrossroads(savedPayoutBandIdx, npcs, (msg) => logs.push(msg), false);
    assert.strictEqual(w.crossroads.active, false);
    assert.strictEqual(w.civicMarks, startMarks + expectedPayout, 'Civic Marks payout mismatch');
    assert.strictEqual(npcs.length, chosenBand.travelers.length, 'Spawned traveler count mismatch');
    assert.strictEqual(npcs[0].name, expectedFirst.name);
    assert.strictEqual(npcs[0].lookBits, expectedFirst.lookBits, 'Spawned villager lookBits must match portrait 1:1');
    assert.strictEqual(npcs[0].color, expectedFirst.color, 'Spawned villager tunic color must match portrait 1:1');
    assert.deepStrictEqual(npcs[0].traits, expectedFirst.traits, 'Spawned villager traits must match card 1:1');
    assert(logs.some((m) => m.includes('VALLEY GATE CROSSROADS: Admitted')), 'Admit log missing');

    // Bar the Gate
    w.openCrossroadsEvent(npcs, (msg) => logs.push(msg), { keepOpen: true });
    const countBeforeBar = npcs.length;
    const dayBeforeBar = w.day;
    w.resolveCrossroads(-1, npcs, (msg) => logs.push(msg), false);
    assert.strictEqual(w.crossroads.active, false);
    assert.strictEqual(npcs.length, countBeforeBar, 'Bar the Gate must spawn 0 villagers');
    assert.strictEqual(w.stats.crossroadsBarred, 1);
    assert(w.crossroads.nextWaveDay > dayBeforeBar, 'nextWaveDay must advance after Bar the Gate');
    assert(logs.some((m) => m.includes('VALLEY GATE BARRED')), 'Bar the Gate log missing');
    console.log(`PASS 4: Rolled bribe payout (+${expectedPayout} Marks), 1:1 spawn parity & Bar the Gate verified`);

    // 5. Fog-of-War piercing by Watchman & Sleuth (find first masked traveler across rolls)
    const scoutNone = w.getCrossroadsScoutInfo(npcs);
    assert.strictEqual(scoutNone.pierced, false, 'Expected no scout initially');

    const watch = new Sim.NPC(npcs.length + 1, 'Garrick', 20, 20, { calling: 'Watchman', isFemale: 0 });
    watch.alive = true;
    npcs.push(watch);
    assert.strictEqual(w.getCrossroadsScoutInfo(npcs).by, 'watchman');
    let sawWatchReveal = false;
    for (let i = 0; i < 15 && !sawWatchReveal; i++) {
      w.openCrossroadsEvent(npcs, () => {}, { keepOpen: true });
      for (const b of w.crossroads.bands) {
        for (const tr of b.travelers) {
          if (tr.maskedTraitIndex >= 0) {
            assert.strictEqual(tr.revealedBy, 'watchman');
            sawWatchReveal = true;
          }
        }
      }
    }
    assert(sawWatchReveal, 'Expected Watchman to pierce at least one masked trait');

    const sleuth = new Sim.NPC(npcs.length + 1, 'Elena', 21, 20, { calling: 'Watchman', isFemale: 1 });
    sleuth.alive = true;
    sleuth.geniusRole = 'Sleuth';
    npcs.push(sleuth);
    assert.strictEqual(w.getCrossroadsScoutInfo(npcs).by, 'sleuth');
    let sawSleuthReveal = false;
    for (let i = 0; i < 15 && !sawSleuthReveal; i++) {
      w.openCrossroadsEvent(npcs, () => {}, { keepOpen: true });
      for (const b of w.crossroads.bands) {
        for (const tr of b.travelers) {
          if (tr.maskedTraitIndex >= 0) {
            assert.strictEqual(tr.revealedBy, 'sleuth');
            sawSleuthReveal = true;
          }
        }
      }
    }
    assert(sawSleuthReveal, 'Expected Sleuth to pierce at least one masked trait');
    console.log('PASS 5: Watchman & Sleuth fog-of-war piercing verified');

    // 6. Headless auto-resolve & Sim.Save round-trip (pending Crossroads + legacy save hydration)
    const savedPending = Sim.Save.serialize(w, npcs);
    const loadedPending = Sim.Save.deserialize(savedPending);
    assert.strictEqual(loadedPending.world.crossroads.active, true, 'Pending Crossroads must persist across save/load');
    assert(loadedPending.world.crossroads.bands.length >= 2, 'Pending bands must persist across save/load');
    assert.strictEqual(loadedPending.world.crossroadsUiAttached, false, 'crossroadsUiAttached must remain false in headless deserialize');

    const legacy = JSON.parse(JSON.stringify(savedPending));
    delete legacy.world.crossroads;
    const loadedLegacy = Sim.Save.deserialize(legacy);
    assert.strictEqual(loadedLegacy.world.crossroads.active, false);
    assert(loadedLegacy.world.crossroads.nextWaveDay >= loadedLegacy.world.day + 2, 'Legacy save must get safe nextWaveDay default');

    const wHeadless = makeWorld();
    const hNpcs = [];
    wHeadless._npcsRef = hNpcs;
    wHeadless.day = 4;
    wHeadless.crossroads = wHeadless.createDefaultCrossroads();
    wHeadless.crossroadsUiAttached = false;
    const triggered = wHeadless.evaluateCrossroadsArrival(hNpcs, () => {});
    assert.strictEqual(triggered, true, 'Headless evaluateCrossroadsArrival should trigger on nextWaveDay');
    assert.strictEqual(wHeadless.crossroads.active, false, 'Headless Crossroads must auto-resolve immediately without stalling');
    assert(wHeadless.crossroads.nextWaveDay > 4, 'Headless auto-resolve must schedule nextWaveDay');
    console.log('PASS 6: Headless auto-resolve & Sim.Save pending/legacy round-trip verified');

    // 7. Healthy, zero-death village cadence (Day 4-5 initial, 8-10d recurring, CROSSROADS_MAX_POP=42 cap)
    const wCadence = makeWorld();
    const cNpcs = [];
    wCadence._npcsRef = cNpcs;
    wCadence.crossroadsUiAttached = false;
    wCadence.crossroads = wCadence.createDefaultCrossroads();
    wCadence.day = 1;
    for (let i = 0; i < 26; i++) {
      const f = new Sim.NPC(i + 1, `Citizen${i + 1}`, 20 + (i % 6), 20 + Math.floor(i / 6), { isFemale: i % 2 });
      f.alive = true;
      cNpcs.push(f);
    }
    const waveDays = [];
    for (let d = 1; d <= 20; d++) {
      wCadence.day = d;
      if (wCadence.evaluateCrossroadsArrival(cNpcs, () => {})) {
        waveDays.push(d);
      }
    }
    assert(waveDays.length >= 2, `Expected >=2 Crossroads waves in 20 days for healthy town, got ${JSON.stringify(waveDays)}`);
    assert(waveDays[0] >= 4 && waveDays[0] <= 5, `First Crossroads wave must arrive on Day 4-5, got Day ${waveDays[0]}`);
    const gap = waveDays[1] - waveDays[0];
    assert(gap >= 8 && gap <= 10, `Follow-up Crossroads wave must be 8-10 days later, got ${gap}`);

    while (cNpcs.length < (Sim.CONFIG.CROSSROADS_MAX_POP || 42)) {
      const extra = new Sim.NPC(cNpcs.length + 1, `Extra${cNpcs.length + 1}`, 24, 24, { isFemale: 0 });
      extra.alive = true;
      cNpcs.push(extra);
    }
    wCadence.day = 40;
    wCadence.crossroads.nextWaveDay = 40;
    assert.strictEqual(wCadence.evaluateCrossroadsArrival(cNpcs, () => {}), false, 'Crossroads must pause when pop >= CROSSROADS_MAX_POP');
    console.log(`PASS 7: Healthy village cadence verified (waves on Day ${waveDays.join(', ')}; paused at pop=${cNpcs.length})`);

    // 8. scrubCanvasWrap whitelist & browser mode holds pending Crossroads open across sim ticks
    const uiSrc = fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8');
    assert(uiSrc.includes("ch.id !== 'crossroads-overlay'"), 'scrubCanvasWrap must preserve #crossroads-overlay');
    assert(uiSrc.includes("ch.id !== 'vignette-pill'"), 'scrubCanvasWrap must preserve #vignette-pill');

    const prevDoc = global.document;
    try {
      global.document = {
        getElementById: (id) => (id === 'crossroads-overlay' ? { id } : null),
        body: { classList: { contains: () => false } }
      };
      const wBrowser = makeWorld();
      const bNpcs = [];
      wBrowser._npcsRef = bNpcs;
      wBrowser.crossroadsUiAttached = true;
      wBrowser.crossroads = wBrowser.createDefaultCrossroads();
      wBrowser.day = 4;
      assert.strictEqual(wBrowser.isHeadlessCrossroadsEnv(), false);
      assert.strictEqual(wBrowser.evaluateCrossroadsArrival(bNpcs, () => {}), true);
      assert.strictEqual(wBrowser.crossroads.active, true);
      assert.strictEqual(bNpcs.length, 0);
      for (let t = 0; t < 25; t++) wBrowser.step();
      assert.strictEqual(wBrowser.crossroads.active, true);
      assert.strictEqual(wBrowser.crossroads.remainingSec, 20);

      global.document = undefined;
      const wNoDoc = makeWorld();
      wNoDoc.crossroadsUiAttached = false;
      assert.strictEqual(wNoDoc.isHeadlessCrossroadsEnv(), true);
      wNoDoc.day = 4;
      const nNpcs = [];
      wNoDoc._npcsRef = nNpcs;
      wNoDoc.evaluateCrossroadsArrival(nNpcs, () => {});
      assert.strictEqual(wNoDoc.crossroads.active, false);
    } finally {
      global.document = prevDoc;
    }
    console.log('PASS 8: scrubCanvasWrap whitelist, browser hold across sim ticks & true headless detection verified');
  });
} finally {
  Math.random = origRand;
}

console.log('\nALL v2.7.0c VALLEY GATE CROSSROADS TESTS PASSED (8/8)!');
