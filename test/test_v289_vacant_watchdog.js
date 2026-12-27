'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v289_vacant_watchdog.js — Verification suite for v2.8.9:
//   1. All 24/24 src/*.js parse cleanly, v2.8.9 / ?v=295 & Deed UI markup/CSS
//   2. Vacant estate stays untouched Days 0-14, flips derelictForSalvage=true at Day 15+, evacuates storage, logs Chronicle; claim resets state
//   3. Strict exclusions: civic halls, living pendingHeirId, condemned estates, unburied corpse / active crime scene
//   4. [Salvager] dismantles derelict estate (walls/door/hearth/bed/floors), hauls to depot, clears footprint & flags, zero PATH_WARN
//   5. Sim.Save round-trips vacantSinceDay & derelictForSalvage + legacy vacant estate grace period

const ROOT = path.resolve(__dirname, '..');
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui.js', 'src/main.js'
];

function createSimContext(extraGlobals = {}) {
  const ctx = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
    Map, Set, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    performance: { now: () => 1000 },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    ...extraGlobals
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (let i = 0; i < SRC_ORDER.length - 3; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
    vm.runInContext(code, ctx, { filename: SRC_ORDER[i] });
  }
  return ctx;
}

function buildCabin(w, Sim, x0, y0, x1, y1, opts = {}) {
  const T = Sim.CONFIG.TILES;
  for (let y = y0 - 2; y <= y1 + 2; y++) {
    for (let x = x0 - 2; x <= x1 + 2; x++) {
      w.setTile(x, y, T.GRASS, null, null, true);
      w.grid[y][x].isIndoors = false;
      if (w.roadGrid) w.roadGrid[y * w.w + x] = 0;
      if (w.cemeteryGrid) w.cemeteryGrid[y * w.w + x] = 0;
    }
  }
  const doorX = (x0 + x1) >> 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const edge = (x === x0 || x === x1 || y === y0 || y === y1);
      if (edge) {
        w.setTile(x, y, (x === doorX && y === y1) ? T.WOOD_DOOR : (opts.stone ? T.STONE_WALL : T.WOOD_WALL), null, null, true);
      } else {
        w.setTile(x, y, opts.stone ? T.STONE_FLOOR : T.WOOD_FLOOR, null, null, true);
        w.grid[y][x].isIndoors = true;
      }
    }
  }
  if (opts.hearth) {
    w.setTile(x0 + 1, y0 + 1, T.HEARTH, null, null, true);
    w.grid[y0 + 1][x0 + 1].isIndoors = true;
  }
  if (opts.bed) {
    w.setTile(x1 - 1, y0 + 1, T.BED, null, null, true);
    w.grid[y0 + 1][x1 - 1].isIndoors = true;
  }
  if (opts.crateItems) {
    w.setTile(x0 + 1, y1 - 1, T.WOOD_CRATE, null, null, true);
    w.grid[y1 - 1][x0 + 1].isIndoors = true;
    w.grid[y1 - 1][x0 + 1].storage = { ...opts.crateItems, isEstateLarder: true };
  }
  w.recalculateRooms();
  const estId = w.structureEstateGrid[y0 * w.w + x0];
  const est = w.getEstateById(estId);
  if (est && opts.civicFlag) est[opts.civicFlag] = true;
  return est;
}

// --- TEST 1: All 24/24 src/*.js parse cleanly, v2.8.9 / ?v=295 & Deed UI markup ---
{
  const ctx = createSimContext();
  for (let i = SRC_ORDER.length - 3; i < SRC_ORDER.length; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
  }
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.8.9');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.9</title>'), 'index.html title must be v2.8.9');
  assert(html.includes('style.css?v=295'), 'style.css must use ?v=295');
  for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=295`), `Missing ${rel}?v=295`);
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert(css.includes('.estate-derelict-pill'), 'Missing .estate-derelict-pill CSS');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8');
  assert(uiSrc.includes('Derelict &bull; Marked for Salvage') && uiSrc.includes('/15d)'), 'Missing Deed UI vacancy/derelict pills');
  console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.9 / ?v=295 & Deed UI verified');
}

// --- TEST 2: 15-day countdown, evacuation, Chronicle log & reset on claim ---
{
  const { Sim } = createSimContext();
  const T = Sim.CONFIG.TILES;
  const w = Sim.withSeededRandom('v289-watchdog', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  // Build communal depot crate outside to receive evacuated items
  w.setTile(28, 22, T.WOOD_CRATE, null, null, true);
  w.grid[22][28].storage = { wood: 1, berries: 0, isEstateLarder: false };
  w._storageTiles = [{ x: 28, y: 22 }];

  const est = buildCabin(w, Sim, 10, 10, 14, 14, { hearth: true, bed: true, crateItems: { berries: 7, wood: 4 } });
  w._storageTiles.push({ x: 11, y: 13 });
  const logs = [];
  const logFn = (msg, cat) => logs.push({ msg, cat });

  w.day = 5;
  w.markEstateVacant(est.id, [], logFn, 'death');
  assert.strictEqual(est.isVacant, true);
  assert.strictEqual(est.vacantSinceDay, 5);
  assert.strictEqual(est.derelictForSalvage, false);

  // Days 5..19 (elapsed 0..14) must NOT flag derelict
  w.day = 19;
  assert.strictEqual(w.evaluateVacantEstateWatchdog([], logFn), 0);
  assert.strictEqual(est.derelictForSalvage, false);

  // Claiming before Day 15 resets vacantSinceDay=0 & derelictForSalvage=false
  const claimant = new Sim.NPC(1, 'Alder', 12, 12, { ageDays: 22 });
  const spot = w.findEstateFloorTile(est);
  w.assignNpcToEstate(claimant, est, spot.room, spot.fx, spot.fy, [claimant]);
  assert.strictEqual(est.isVacant, false);
  assert.strictEqual(est.vacantSinceDay, 0);
  assert.strictEqual(est.derelictForSalvage, false);

  // Re-vacate on Day 20 -> untouched at Day 34, flips derelict at Day 35!
  w.day = 20;
  w.markEstateVacant(est.id, [], logFn, 'vacated');
  assert.strictEqual(est.vacantSinceDay, 20);
  w.day = 34;
  assert.strictEqual(w.evaluateVacantEstateWatchdog([], logFn), 0);
  assert.strictEqual(est.derelictForSalvage, false);

  w.day = 35;
  const flagged = w.evaluateVacantEstateWatchdog([], logFn);
  assert.strictEqual(flagged, 1);
  assert.strictEqual(est.derelictForSalvage, true);
  assert.strictEqual(w.estateHistory[est.id].derelictForSalvage, true);
  assert.strictEqual(w._derelictEstateCount, 1);
  assert.strictEqual(w.grid[22][28].storage.berries, 7, 'Stored berries must evacuate to village depot');
  assert.strictEqual(w.grid[22][28].storage.wood, 5, 'Stored wood must evacuate to village depot');
  assert(logs.some((l) => l.cat === 'build' && l.msg.includes('15 days') && l.msg.includes('[Salvager]')), 'Missing Chronicle reclamation log');
  console.log('PASS 2: 15-day countdown, claim reset, storage evacuation & Chronicle log verified');
}

// --- TEST 3: Strict exclusions (civic halls, living pendingHeirId, condemned, corpse/crime scene) ---
{
  const { Sim } = createSimContext();
  const w = Sim.withSeededRandom('v289-excl', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w.day = 1;
  const moot = buildCabin(w, Sim, 8, 8, 12, 12, { civicFlag: 'isMootHall' });
  const tav = buildCabin(w, Sim, 16, 8, 20, 12, { civicFlag: 'isTavern' });
  const gaol = buildCabin(w, Sim, 24, 8, 28, 12, { civicFlag: 'isGaol' });
  const bh = buildCabin(w, Sim, 32, 8, 36, 12, { civicFlag: 'isBoardingHall' });
  const trustEst = buildCabin(w, Sim, 8, 18, 12, 22, { bed: true });
  const condEst = buildCabin(w, Sim, 16, 18, 20, 22, { bed: true });
  const crimeEst = buildCabin(w, Sim, 24, 18, 28, 22, { bed: true });

  const youthHeir = new Sim.NPC(1, 'Orin', 10, 20, { ageDays: 6 });
  for (const e of [moot, tav, gaol, bh, trustEst, condEst, crimeEst]) {
    e.isVacant = true;
    e.vacantSinceDay = 1;
  }
  trustEst.pendingHeirId = youthHeir.id;
  condEst.condemnedForDemolition = true;
  w.crimeScenes = [{ x: 26, y: 20, roomId: crimeEst.roomIds[0], buried: false }];

  w.day = 40;
  assert.strictEqual(w.evaluateVacantEstateWatchdog([youthHeir], () => {}), 0);
  for (const e of [moot, tav, gaol, bh, trustEst, condEst, crimeEst]) {
    assert.strictEqual(Boolean(e.derelictForSalvage), false, `Estate #${e.id} must NEVER be flagged derelict`);
  }
  console.log('PASS 3: Strict exclusions (civic, Youth heir, condemned, crime scene) verified');
}

// --- TEST 4: [Salvager] dismantles derelict estate, hauls to depot & clears footprint ---
{
  const { Sim } = createSimContext();
  const T = Sim.CONFIG.TILES;
  const w = Sim.withSeededRandom('v289-salvage', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w.setTile(18, 12, T.WOOD_CRATE, null, null, true);
  w.grid[12][18].storage = { wood: 0, stone: 0, isEstateLarder: false };
  w._storageTiles = [{ x: 18, y: 12 }];

  const est = buildCabin(w, Sim, 10, 10, 13, 13, { hearth: true, bed: true });
  w.day = 1;
  w.markEstateVacant(est.id, [], null, 'death');
  w.day = 20;
  assert.strictEqual(w.evaluateVacantEstateWatchdog([], null), 1);
  assert.strictEqual(w._derelictEstateCount, 1);

  const salvager = new Sim.NPC(1, 'Bram', 14, 12, { ageDays: 25 });
  salvager.traits = [];
  salvager.traitSet = Object.create(null);
  salvager.addTrait('salvager');
  const pathWarns = [];
  const origRec = Sim.Logger && Sim.Logger.record;
  if (Sim.Logger) {
    Sim.Logger.record = (cat, msg, data, ww) => {
      if (cat === 'PATH_WARN') pathWarns.push(msg);
      if (origRec) origRec.call(Sim.Logger, cat, msg, data, ww);
    };
  }
  try {
    let steps = 0;
    while (w._derelictEstateCount > 0 && steps < 600) {
      salvager.stepSalvagerDuty(w, [salvager], null);
      steps++;
    }
  } finally {
    if (Sim.Logger && origRec) Sim.Logger.record = origRec;
  }
  assert.strictEqual(w._derelictEstateCount, 0, 'Derelict estate must be fully reclaimed');
  assert.strictEqual(w.estateHistory[est.id].derelictForSalvage, false);
  assert.strictEqual(w.estateHistory[est.id].vacantSinceDay, 0);
  const reclaimedTotal = (w.grid[12][18].storage.wood || 0) + (w.grid[12][18].storage.stone || 0) +
                         (salvager.inventory.wood || 0) + (salvager.inventory.stone || 0);
  assert(reclaimedTotal >= 10, `Expected reclaimed materials hauled to depot/pack, got ${reclaimedTotal}`);
  assert.strictEqual(pathWarns.length, 0, `Expected 0 PATH_WARN, got: ${pathWarns.join('; ')}`);
  console.log(`PASS 4: [Salvager] dismantled derelict estate (${reclaimedTotal} mats reclaimed, 0 PATH_WARN)`);
}

// --- TEST 5: Sim.Save round-trip + legacy vacant estate grace period ---
{
  const { Sim } = createSimContext();
  const w = Sim.withSeededRandom('v289-save', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  const est = buildCabin(w, Sim, 10, 10, 14, 14, { hearth: true, bed: true });
  w.day = 12;
  w.markEstateVacant(est.id, [], null, 'death');
  w.estateHistory[est.id].derelictForSalvage = true;
  est.derelictForSalvage = true;
  w.refreshDerelictEstateCount();

  const saved = JSON.parse(JSON.stringify(Sim.Save.serialize(w, [], { label: 'v289' })));
  const loaded = Sim.Save.deserialize(saved);
  const lHist = loaded.world.estateHistory[est.id];
  assert.strictEqual(lHist.vacantSinceDay, 12);
  assert.strictEqual(lHist.derelictForSalvage, true);
  assert.strictEqual(loaded.world._derelictEstateCount, 1);

  // Legacy save: isVacant=true with missing/0 vacantSinceDay gets fresh grace period = world.day
  saved.world.estateHistory[est.id].derelictForSalvage = false;
  saved.world.estateHistory[est.id].vacantSinceDay = 0;
  saved.world.day = 25;
  const legacy = Sim.Save.deserialize(saved);
  assert.strictEqual(legacy.world.estateHistory[est.id].vacantSinceDay, 25);
  assert.strictEqual(legacy.world.estateHistory[est.id].derelictForSalvage, false);
  assert.strictEqual(legacy.world._derelictEstateCount, 0);
  console.log('PASS 5: Sim.Save round-trip & legacy vacant grace period verified');
}

console.log('ALL v2.8.9 VACANT ESTATE WATCHDOG TESTS PASSED!');
