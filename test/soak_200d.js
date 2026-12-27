#!/usr/bin/env node
'use strict';

// Read-only 200-Day Headless Soak Diagnostic Script (168,000 ticks @ 840 ticks/day)
// Usage: node test/soak_200d.js [seed]   (default seed: 101)
// Does NOT modify any src/*.js simulation files, Sim.BUILD_VERSION, or index.html.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const REPORT_PATH = path.join(ROOT, 'soak_200d_report.txt');
const SEED = Number.parseInt(process.argv[2], 10) || 101;
const TICKS_PER_DAY = 840;
const TOTAL_DAYS = 200;
const REPORT_EVERY_DAYS = 10;
const TOTAL_TICKS = TOTAL_DAYS * TICKS_PER_DAY;
const REPORT_STEP = REPORT_EVERY_DAYS * TICKS_PER_DAY;

// Headless browser globals matching test_regression_harness.js (+ btoa/atob for Sim.Save)
global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
if (typeof global.btoa !== 'function') {
  global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
}
if (typeof global.atob !== 'function') {
  global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
}

const LOAD_ORDER = [
  'src/config.js',
  'src/logger.js',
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
  'src/dvr.js'
];

for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  const code = fs.readFileSync(full, 'utf8');
  vm.runInThisContext(code, { filename: full });
}

const Sim = global.Sim;

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function extractWarnLabel(cat, msg, data) {
  if (data) {
    if (data.actionA && data.actionB) return `${data.actionA} <-> ${data.actionB}`;
    if (data.action) return String(data.action);
  }
  const s = String(msg || '');
  const quotes = s.match(/"([^"]+)"/g);
  if (quotes && quotes.length >= 2) return `${quotes[0].slice(1, -1)} <-> ${quotes[1].slice(1, -1)}`;
  if (quotes && quotes.length === 1) return quotes[0].slice(1, -1);
  return s.replace(/^[^:]+:\s*/, '').slice(0, 72) || cat;
}

function bumpMap(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

function topN(map, n = 5) {
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
}

function countSnapshot(world, npcs) {
  const T = Sim.CONFIG.TILES;
  let alive = 0;
  let mainCast = 0;
  let commonfolk = 0;
  let youth = 0;
  let elder = 0;
  let births = 0;

  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i];
    if (!n) continue;
    if ((n.gen || 1) > 1) births++;
    if (!n.alive) continue;
    alive++;
    if (n.isCommonfolk) commonfolk++;
    else mainCast++;
    const st = n.getStage ? n.getStage() : 'Adult';
    if (st === 'Child') youth++;
    else if (st === 'Elder') elder++;
  }

  let estHomes = 0;
  let estMulti = 0;
  let estManors = 0;
  let estVacant = 0;
  if (world.estates) {
    for (let i = 0; i < world.estates.length; i++) {
      const e = world.estates[i];
      if (!e || e.id <= 0 || e.isGaol || e.isMootHall || e.isTavern || e.isBoardingHall) continue;
      estHomes++;
      if ((e.roomCount || (e.roomIds && e.roomIds.length) || 0) >= 2) estMulti++;
      if (e.isStoneManor) estManors++;
      if (!e.owners || e.owners.length === 0) estVacant++;
    }
  }

  let storedFood = 0;
  let trees = 0;
  let herbs = 0;
  let cemCount = 0;
  let totalCairns = 0;
  const cemGrid = world.cemeteryGrid;
  const W = world.w;
  for (let y = 0; y < world.h; y++) {
    const row = world.grid[y];
    const rOff = y * W;
    for (let x = 0; x < W; x++) {
      const t = row[x];
      if (!t) continue;
      const tp = t.type;
      if (tp === T.TREE || tp === T.IRONWOOD_TREE) trees++;
      else if (tp === T.HERB_PATCH) herbs++;
      else if (tp === T.MEMORIAL) {
        totalCairns++;
        if (cemGrid && cemGrid[rOff + x] === 1) cemCount++;
      }
      const st = t.storage;
      if (st) {
        storedFood += (st.berries || 0) + (st.rations || 0) + (st.grain || 0) + (st.smokedMeat || 0) + (st.smokedFish || 0);
      }
    }
  }

  const dStats = (world.stats && world.stats.deaths) || {};
  const deathsTotal = (world.stats && world.stats.totalDeaths) || 0;
  const saveBytes = Buffer.byteLength(JSON.stringify(Sim.Save.serialize(world, npcs, { label: 'soak' })), 'utf8');

  return {
    day: world.day,
    year: world.year || 1,
    season: String(world.season || 'Spring').slice(0, 3),
    alive, mainCast, commonfolk, youth, elder,
    births,
    deathsTotal,
    dOld: dStats.oldAge || 0,
    dStarv: dStats.starvation || 0,
    dCold: dStats.cold || 0,
    dMurder: (dStats.combat || 0) + (dStats.murder || 0),
    dExec: dStats.execution || 0,
    dFire: dStats.fire || 0,
    estHomes, estMulti, estManors, estVacant,
    storedFood, trees, herbs, cemCount, totalCairns,
    saveKb: saveBytes / 1024
  };
}

function run() {
  const prevRand = Math.random;
  Math.random = createMulberry32(SEED);
  const lines = [];
  const emit = (line) => {
    lines.push(line);
    console.log(line);
  };

  try {
    if (Sim._stampGrid) {
      Sim._stampGrid.fill(0);
      Sim._stampId = 1;
    }
    if (Sim.DVR && Sim.DVR.reset) Sim.DVR.reset();
    if (Sim.resetCustomNames) Sim.resetCustomNames();

    const cfg = Sim.CONFIG;
    const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
    const npcs = [];
    world._npcsRef = npcs;
    if (Sim.Logger && Sim.Logger.reset) Sim.Logger.reset(world);

    let engineErrs = 0;
    let loopWarns = 0;
    let pathWarns = 0;
    const loopLabels = new Map();
    const pathLabels = new Map();
    const errSamples = [];

    // Intercept Sim.Logger.record in-memory so zero warns are lost if the 6000-slot ring wraps
    const origRecord = Sim.Logger && Sim.Logger.record;
    if (Sim.Logger && typeof origRecord === 'function') {
      Sim.Logger.record = function soakLoggerWrap(cat, msg, data, w) {
        const c = String(cat || '');
        if (c === 'ENGINE_ERR') {
          engineErrs++;
          if (errSamples.length < 8) errSamples.push(`D${w ? w.day : world.day} T${w ? w.tickCount : world.tickCount}: ${msg}`);
        } else if (c === 'LOOP_WARN') {
          loopWarns++;
          bumpMap(loopLabels, extractWarnLabel(c, msg, data));
        } else if (c === 'PATH_WARN') {
          pathWarns++;
          bumpMap(pathLabels, extractWarnLabel(c, msg, data));
        }
        return origRecord.call(this, cat, msg, data, w);
      };
    }

    const origLog = world.log;
    world.setChronicleListener((ev) => {
      if (ev && ev.text && /ENGINE ERROR/i.test(ev.text)) {
        engineErrs++;
        if (errSamples.length < 8) errSamples.push(`D${world.day} T${world.tickCount}: ${ev.text}`);
      }
    });

    const mainCastCount = cfg.MAIN_CAST_INITIAL || 12;
    const targetInitial = cfg.INITIAL_NPCS || 26;
    const spawnSpots = world.pickFoundingSpawnTiles ? world.pickFoundingSpawnTiles(targetInitial) : [];
    for (let si = 0; si < spawnSpots.length && npcs.length < targetInitial; si++) {
      const sp = spawnSpots[si];
      const wantGender = (npcs.length % 2 === 0) ? 'F' : 'M';
      const pickedName = Sim.pickUniqueName
        ? Sim.pickUniqueName(npcs, world, { isFounderOrMigrant: true, gender: wantGender })
        : cfg.NAMES[npcs.length % cfg.NAMES.length];
      const isFemale = (Sim.Appearances && Sim.Appearances.getGenderForName)
        ? (Sim.Appearances.getGenderForName(pickedName) === 'F' ? 1 : 0)
        : (wantGender === 'F' ? 1 : 0);
      const isCommonfolk = npcs.length >= mainCastCount;
      npcs.push(new Sim.NPC(npcs.length + 1, pickedName, sp.x, sp.y, isCommonfolk ? { isCommonfolk: true, isFemale } : { isFemale }));
    }
    if (world.seedInitialAcquaintanceJitter) world.seedInitialAcquaintanceJitter(npcs);
    if (Sim.balanceMainCastFounders) Sim.balanceMainCastFounders(world, npcs, Math.min(mainCastCount, npcs.length));
    if (Sim.ensureStartingFestiveCommonfolk) Sim.ensureStartingFestiveCommonfolk(npcs);

    let peakPop = npcs.length;
    let minPop = npcs.length;

    emit(`=== Illmanor 200-Day Headless Soak (${Sim.BUILD_VERSION || 'unknown'}) | seed=${SEED} | ticks=${TOTAL_TICKS} (${TICKS_PER_DAY}/day) ===`);
    emit('Day | Yr/Sea | Pop(MC/CF/Y/E)   | Bir | Deaths(o/s/c/m/e)   | Est(h/m/M/v)  | Food  | Tree | Hrb | Cem/Crn | E/L/P       | ms/t  | SaveKB');
    emit('----+--------+------------------+-----+---------------------+---------------+-------+------+-----+---------+-------------+-------+-------');

    const runT0 = process.hrtime.bigint();
    let winT0 = runT0;
    let lastSnap = null;

    for (let t = 1; t <= TOTAL_TICKS; t++) {
      try {
        world.step();
        for (let i = 0; i < npcs.length; i++) {
          npcs[i].step(world, npcs, origLog);
        }
      } catch (err) {
        engineErrs++;
        if (errSamples.length < 8) {
          errSamples.push(`D${world.day} T${t}: ${err && err.stack ? err.stack.split('\n')[0] : String(err)}`);
        }
      }

      if (t % 100 === 0) {
        let aliveNow = 0;
        for (let i = 0; i < npcs.length; i++) {
          if (npcs[i] && npcs[i].alive) aliveNow++;
        }
        if (aliveNow > peakPop) peakPop = aliveNow;
        if (aliveNow < minPop) minPop = aliveNow;
      }

      if (t % REPORT_STEP === 0) {
        const nowHr = process.hrtime.bigint();
        const winMs = Number(nowHr - winT0) / 1e6;
        const winMsPerTick = winMs / REPORT_STEP;
        winT0 = nowHr;

        const snap = countSnapshot(world, npcs);
        lastSnap = snap;
        const rowDay = Math.round(t / TICKS_PER_DAY);
        const popStr = `${snap.alive}(${snap.mainCast}/${snap.commonfolk}/${snap.youth}/${snap.elder})`;
        const dthStr = `${snap.deathsTotal}(${snap.dOld}/${snap.dStarv}/${snap.dCold}/${snap.dMurder}/${snap.dExec})`;
        const estStr = `${snap.estHomes}/${snap.estMulti}/${snap.estManors}/${snap.estVacant}`;
        const elpStr = `${engineErrs}/${loopWarns}/${pathWarns}`;
        emit(
          `${String(rowDay).padStart(3)} | Y${String(snap.year).padStart(1)} ${snap.season} | ` +
          `${popStr.padEnd(16)} | ${String(snap.births).padStart(3)} | ` +
          `${dthStr.padEnd(19)} | ${estStr.padEnd(13)} | ` +
          `${String(snap.storedFood).padStart(5)} | ${String(snap.trees).padStart(4)} | ${String(snap.herbs).padStart(3)} | ` +
          `${`${snap.cemCount}/${snap.totalCairns}`.padStart(7)} | ${elpStr.padEnd(11)} | ` +
          `${winMsPerTick.toFixed(3).padStart(5)} | ${snap.saveKb.toFixed(1).padStart(6)}`
        );
      }
    }

    const totalMs = Number(process.hrtime.bigint() - runT0) / 1e6;
    const totalSec = totalMs / 1000;
    const overallMsPerTick = totalMs / TOTAL_TICKS;
    const finalSnap = lastSnap || countSnapshot(world, npcs);

    emit('');
    emit('=== Final 200-Day Soak Summary ===');
    emit(`Seed: ${SEED} | Build: ${Sim.BUILD_VERSION || 'unknown'} | Runtime: ${totalSec.toFixed(2)}s (${overallMsPerTick.toFixed(3)} ms/tick)`);
    emit(`Population: final=${finalSnap.alive} (MC=${finalSnap.mainCast}, CF=${finalSnap.commonfolk}, Y=${finalSnap.youth}, E=${finalSnap.elder}) | peak=${peakPop} | min=${minPop}`);
    emit(`Births: ${finalSnap.births} | Deaths: ${finalSnap.deathsTotal} (oldAge=${finalSnap.dOld}, starvation=${finalSnap.dStarv}, cold=${finalSnap.dCold}, murder/combat=${finalSnap.dMurder}, execution=${finalSnap.dExec}, fire=${finalSnap.dFire})`);
    emit(`Estates: homes=${finalSnap.estHomes}, multiRoom=${finalSnap.estMulti}, stoneManors=${finalSnap.estManors}, vacant=${finalSnap.estVacant}`);
    emit(`Economy & Ecology: storedFood=${finalSnap.storedFood}, trees=${finalSnap.trees}, herbs=${finalSnap.herbs}, cemetery/cairns=${finalSnap.cemCount}/${finalSnap.totalCairns}`);
    emit(`Final Save Size: ${finalSnap.saveKb.toFixed(1)} KB`);
    emit(`Diagnostics: ENGINE_ERR=${engineErrs}, LOOP_WARN=${loopWarns}, PATH_WARN=${pathWarns}`);

    const topLoop = topN(loopLabels, 5);
    emit('Top 5 LOOP_WARN labels:');
    if (topLoop.length === 0) emit('  (none)');
    else for (const [lbl, cnt] of topLoop) emit(`  ${cnt}x  ${lbl}`);

    const topPath = topN(pathLabels, 5);
    emit('Top 5 PATH_WARN labels:');
    if (topPath.length === 0) emit('  (none)');
    else for (const [lbl, cnt] of topPath) emit(`  ${cnt}x  ${lbl}`);

    if (errSamples.length > 0) {
      emit('Sample ENGINE_ERR entries:');
      for (const s of errSamples) emit(`  ${s}`);
    }

    fs.writeFileSync(REPORT_PATH, lines.join('\n') + '\n', 'utf8');
    console.log(`\nReport written to: ${REPORT_PATH}`);
  } finally {
    Math.random = prevRand;
  }
}

run();
