#!/usr/bin/env node
'use strict';

// Canonical 5,000-Tick Seeded Regression Harness (v2.2.3)
// Modes:
//   node test/test_regression_harness.js --write-baseline   Writes regression_baseline.json
//   node test/test_regression_harness.js                    Verifies all 3 seeds x 50 checkpoints against baseline

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const BASELINE_PATH = path.join(__dirname, 'regression_baseline.json');
const SEEDS = [101, 202, 303];
const TOTAL_TICKS = 5000;
const CHECKPOINT_STEP = 100;
const WRITE_BASELINE = process.argv.includes('--write-baseline');

// Load headless simulation modules in exact index.html order (native V8 realm for speed)
global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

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

function fnv1aInit() {
  return 2166136261 >>> 0;
}

function fnv1aInt(h, v) {
  let n = v | 0;
  h ^= (n & 0xff); h = Math.imul(h, 16777619) >>> 0;
  h ^= ((n >>> 8) & 0xff); h = Math.imul(h, 16777619) >>> 0;
  h ^= ((n >>> 16) & 0xff); h = Math.imul(h, 16777619) >>> 0;
  h ^= ((n >>> 24) & 0xff); h = Math.imul(h, 16777619) >>> 0;
  return h;
}

function computeCheckpoint(world, npcs) {
  const T = Sim.CONFIG.TILES;
  let alive = 0;
  let deaths = 0;
  let births = 0;
  let bond1 = 0;
  let bond2 = 0;
  let bond3 = 0;
  let pocketFood = 0;
  let pocketWood = 0;
  let pocketStone = 0;

  let h = fnv1aInit();
  h = fnv1aInt(h, world.tickCount);
  h = fnv1aInt(h, npcs.length);

  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i];
    if (!n) continue;
    if (n.alive) alive++;
    else deaths++;
    if ((n.gen || 1) > 1) births++;
    if (n.alive) {
      if (n.bondStage === 1) bond1++;
      else if (n.bondStage === 2) bond2++;
      else if (n.bondStage === 3) bond3++;
    }
    const inv = n.inventory;
    if (inv) {
      pocketFood += (inv.berries || 0) + (inv.rations || 0) + (inv.grain || 0) + (inv.smokedMeat || 0) + (inv.smokedFish || 0);
      pocketWood += (inv.wood || 0) + (inv.hardwood || 0);
      pocketStone += (inv.stone || 0) + (inv.ashlar || 0);
    }
    h = fnv1aInt(h, n.id);
    h = fnv1aInt(h, n.alive ? 1 : 0);
    h = fnv1aInt(h, n.x | 0);
    h = fnv1aInt(h, n.y | 0);
    h = fnv1aInt(h, Math.max(0, Math.min(20, (n.hp / 10) | 0)));
    h = fnv1aInt(h, Math.max(0, Math.min(20, (n.warmth / 10) | 0)));
    h = fnv1aInt(h, Math.max(0, Math.min(20, (n.hunger / 10) | 0)));
    h = fnv1aInt(h, n.bondStage | 0);
  }

  let resRooms = 0;
  let civicRooms = 0;
  if (world.rooms) {
    for (let i = 0; i < world.rooms.length; i++) {
      const r = world.rooms[i];
      if (!r) continue;
      if (r.isBoardingHallRoom || r.isTavernRoom || r.isGaolRoom || r.isMootHallRoom) civicRooms++;
      else resRooms++;
    }
  }

  let storeFood = 0;
  let storeWood = 0;
  let storeStone = 0;
  const storList = world.propsByType && (world.propsByType.storage || world.propsByType.STORAGE);
  if (Array.isArray(storList)) {
    for (let i = 0; i < storList.length; i++) {
      const ref = storList[i];
      const t = ref && world.grid[ref.y] && world.grid[ref.y][ref.x];
      const st = t && t.storage;
      if (!st) continue;
      storeFood += (st.berries || 0) + (st.rations || 0) + (st.grain || 0) + (st.smokedMeat || 0) + (st.smokedFish || 0);
      storeWood += (st.wood || 0) + (st.hardwood || 0);
      storeStone += (st.stone || 0) + (st.ashlar || 0);
    }
  } else {
    for (let y = 0; y < world.h; y++) {
      const row = world.grid[y];
      for (let x = 0; x < world.w; x++) {
        const st = row[x] && row[x].storage;
        if (!st) continue;
        storeFood += (st.berries || 0) + (st.rations || 0) + (st.grain || 0) + (st.smokedMeat || 0) + (st.smokedFish || 0);
        storeWood += (st.wood || 0) + (st.hardwood || 0);
        storeStone += (st.stone || 0) + (st.ashlar || 0);
      }
    }
  }

  const foodTotal = storeFood + pocketFood;
  const woodTotal = storeWood + pocketWood;
  const stoneTotal = storeStone + pocketStone;
  const st = world.stats || {};
  const crimes = (st.murders || 0) + (st.thefts || 0) + (st.arsons || 0);
  const arrests = (st.gaolImprisonments || 0) + (st.imprisonments || 0);
  const tribunals = (st.tribunals || 0);

  h = fnv1aInt(h, alive);
  h = fnv1aInt(h, deaths);
  h = fnv1aInt(h, births);
  h = fnv1aInt(h, bond1);
  h = fnv1aInt(h, bond2);
  h = fnv1aInt(h, bond3);
  h = fnv1aInt(h, resRooms);
  h = fnv1aInt(h, civicRooms);
  h = fnv1aInt(h, foodTotal);
  h = fnv1aInt(h, woodTotal);
  h = fnv1aInt(h, stoneTotal);
  h = fnv1aInt(h, crimes);
  h = fnv1aInt(h, arrests);
  h = fnv1aInt(h, tribunals);

  return {
    tick: world.tickCount,
    hash: h.toString(16).padStart(8, '0'),
    fields: {
      alive,
      deaths,
      births,
      bond1,
      bond2,
      bond3,
      resRooms,
      civicRooms,
      foodTotal,
      woodTotal,
      stoneTotal,
      crimes,
      arrests,
      tribunals
    }
  };
}

function runSeed(seed) {
  const prevRand = Math.random;
  Math.random = createMulberry32(seed);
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
    const errSamples = [];
    const loopSamples = [];

    const origLog = world.log;
    world.setChronicleListener((ev) => {
      if (ev && ev.text && /ENGINE ERROR/i.test(ev.text)) {
        engineErrs++;
        if (errSamples.length < 5) errSamples.push(`T${world.tickCount}: ${ev.text}`);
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

    const hashes = [];
    const checkpoints = [];
    const t0 = process.hrtime.bigint();

    for (let t = 1; t <= TOTAL_TICKS; t++) {
      try {
        world.step();
        for (let i = 0; i < npcs.length; i++) {
          npcs[i].step(world, npcs, origLog);
        }
      } catch (err) {
        engineErrs++;
        if (errSamples.length < 5) errSamples.push(`T${t}: ${err && err.stack ? err.stack.split('\n')[0] : String(err)}`);
      }
      if (t % CHECKPOINT_STEP === 0) {
        const cp = computeCheckpoint(world, npcs);
        hashes.push(cp.hash);
        checkpoints.push(cp.fields);
      }
    }

    const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
    const msPerTick = elapsedMs / TOTAL_TICKS;

    if (Sim.Logger && Sim.Logger.getEntries) {
      const entries = Sim.Logger.getEntries();
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e && e.cat === 'LOOP_WARN') {
          loopWarns++;
          if (loopSamples.length < 8) loopSamples.push(`T${e.tick}: ${e.msg}`);
        }
      }
    } else if (Sim.Logger && Array.isArray(Sim.Logger._ring)) {
      for (let i = 0; i < Sim.Logger._ring.length; i++) {
        const e = Sim.Logger._ring[i];
        if (e && e.cat === 'LOOP_WARN') {
          loopWarns++;
          if (loopSamples.length < 8) loopSamples.push(`T${e.tick}: ${e.msg}`);
        }
      }
    }

    const finalFields = checkpoints[checkpoints.length - 1];
    return {
      seed,
      hashes,
      checkpoints,
      summary: Object.assign({}, finalFields, {
        day: world.day,
        season: world.season,
        msPerTick: +msPerTick.toFixed(3),
        engineErrs,
        loopWarns,
        errSamples,
        loopSamples
      })
    };
  } finally {
    Math.random = prevRand;
  }
}

function diffFields(exp, act) {
  const diffs = [];
  const keys = Object.keys(exp || {});
  for (const k of keys) {
    if (exp[k] !== act[k]) diffs.push(`${k}: expected=${exp[k]} actual=${act[k]}`);
  }
  return diffs;
}

function main() {
  const results = {};
  let totalErrs = 0;
  let totalLoops = 0;

  console.log(`[Regression Harness] ${Sim.BUILD_VERSION} | seeds=${SEEDS.join(',')} | ticks=${TOTAL_TICKS} | step=${CHECKPOINT_STEP}`);

  for (const seed of SEEDS) {
    const r = runSeed(seed);
    results[String(seed)] = {
      hashes: r.hashes,
      checkpoints: r.checkpoints,
      summary: r.summary
    };
    totalErrs += r.summary.engineErrs;
    totalLoops += r.summary.loopWarns;
    const s = r.summary;
    console.log(
      `  seed=${seed} | ${s.msPerTick.toFixed(3)} ms/tick | D${s.day} ${s.season} | alive=${s.alive} deaths=${s.deaths} births=${s.births} ` +
      `bonds=${s.bond1}/${s.bond2}/${s.bond3} rooms=${s.resRooms}/${s.civicRooms} crimes=${s.crimes} ` +
      `ENGINE_ERR=${s.engineErrs} LOOP_WARN=${s.loopWarns} | final=${r.hashes[r.hashes.length - 1]}`
    );
    if (s.errSamples.length) console.log('    ERR samples:', s.errSamples);
    if (s.loopSamples.length) console.log('    LOOP samples:', s.loopSamples);
  }

  if (WRITE_BASELINE) {
    if (totalErrs > 0) {
      console.error(`FAIL: Cannot write baseline with ENGINE_ERR=${totalErrs}`);
      process.exit(1);
    }
    const payload = {
      version: Sim.BUILD_VERSION,
      ticks: TOTAL_TICKS,
      step: CHECKPOINT_STEP,
      seeds: results
    };
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    console.log(`WROTE baseline -> ${BASELINE_PATH} (ENGINE_ERR=${totalErrs}, LOOP_WARN=${totalLoops})`);
    if (totalLoops > 0) process.exit(2);
    process.exit(0);
  }

  if (!fs.existsSync(BASELINE_PATH)) {
    console.error(`FAIL: Missing baseline file ${BASELINE_PATH}. Run with --write-baseline first.`);
    process.exit(1);
  }

  const base = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  let failed = false;
  for (const seed of SEEDS) {
    const sk = String(seed);
    const bSeed = base.seeds && base.seeds[sk];
    const rSeed = results[sk];
    if (!bSeed) {
      console.error(`FAIL: seed=${seed} missing from baseline`);
      failed = true;
      continue;
    }
    for (let i = 0; i < rSeed.hashes.length; i++) {
      if (rSeed.hashes[i] !== bSeed.hashes[i]) {
        const tick = (i + 1) * CHECKPOINT_STEP;
        const diffs = diffFields(bSeed.checkpoints[i], rSeed.checkpoints[i]);
        console.error(
          `FAIL DRIFT: seed=${seed} tick=${tick} expected=${bSeed.hashes[i]} actual=${rSeed.hashes[i]}` +
          (diffs.length ? `\n  field diffs: ${diffs.join(', ')}` : '\n  field diffs: (position/vital bucket drift inside NPC loop)')
        );
        failed = true;
        break;
      }
    }
  }
  if (totalErrs > 0 || totalLoops > 0) {
    console.error(`FAIL: Runtime health issues ENGINE_ERR=${totalErrs} LOOP_WARN=${totalLoops}`);
    failed = true;
  }
  if (failed) process.exit(1);
  console.log(`PASS: 100% deterministic match across ${SEEDS.length} seeds x ${TOTAL_TICKS / CHECKPOINT_STEP} checkpoints (ENGINE_ERR=0, LOOP_WARN=0)`);
}

main();
