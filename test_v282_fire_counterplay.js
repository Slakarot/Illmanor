'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test_v282_fire_counterplay.js — Verification suite for v2.8.2 Fire Counterplay & Smolder Pacing

const ROOT = __dirname;
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui.js', 'src/main.js'
];

function createSimContext() {
  const ctx = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
    Map, Set, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    performance: { now: () => Date.now() },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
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

function makeFlatWorld(Sim, seed = 77) {
  const T = Sim.CONFIG.TILES;
  const w = new Sim.World(Sim.CONFIG.GRID_W, Sim.CONFIG.GRID_H, { seed, mapArchetype: 'classic_valley' });
  w._generatingMap = true;
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      w.setTile(x, y, T.GRASS);
      w.grid[y][x].moisture = 0.05;
      w.grid[y][x].temp = 24;
    }
  }
  w.roadGrid.fill(0);
  w.trafficGrid.fill(0);
  w.fireSmolderGrid.fill(0);
  w.fireDampGrid.fill(0);
  w.mootQuenchFlasks = 0;
  w.weather = 'Clear';
  w.season = 'Summer';
  w.ambientTemp = 26;
  w.windSpeed = 0.2;
  w.activeBlazes = [];
  w._generatingMap = false;
  w.recalculateRooms();
  return w;
}

function buildWoodHouse(w, T, x0, y0) {
  for (let y = y0; y < y0 + 5; y++) {
    for (let x = x0; x < x0 + 5; x++) {
      const border = x === x0 || x === x0 + 4 || y === y0 || y === y0 + 4;
      if (border) {
        w.setTile(x, y, (y === y0 + 4 && x === x0 + 2) ? T.WOOD_DOOR : T.WOOD_WALL);
      } else {
        w.setTile(x, y, T.WOOD_FLOOR);
      }
    }
  }
}

// --- TEST 1: Parse all 24 src/*.js & verify v2.8.2 / ?v=281 ---
for (const rel of SRC_ORDER) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  new vm.Script(code, { filename: rel });
}
const ctx = createSimContext();
const Sim = ctx.window.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.2', `Expected v2.8.2, got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.8.2</title>'), 'index.html title missing v2.8.2');
assert(html.includes('style.css?v=281'), 'style.css missing ?v=281');
for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=281`), `Missing ${rel}?v=281`);
console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.2 & ?v=281 verified');

// --- TEST 2: Smolder grace period blocks early jump, then spreads after grace expires ---
{
  const w = makeFlatWorld(Sim);
  w.windSpeed = 1.2;
  w.windAngle = 0; // east (+x)
  // Surround (30,30) with dry wood wall/timber downwind so it definitely spreads after smolder ends
  for (let y = 28; y <= 32; y++) {
    for (let x = 28; x <= 32; x++) {
      w.setTile(x, y, T.WOOD_WALL);
      w.grid[y][x].moisture = 0.01;
      w.grid[y][x].fuel = 240;
    }
  }
  const b = w.igniteTile(30, 30, 'ember', null);
  assert(b && w.activeBlazes.length === 1, 'Expected active blaze immediately on ignition');
  assert.strictEqual(w.fireSmolderGrid[30 * w.w + 30], Sim.CONFIG.FIRE_SMOLDER_TICKS, 'Expected initial smolder grace ticks');

  // Step 65 ticks -> origin burns visibly, 0 neighbors ignited!
  for (let t = 0; t < 65; t++) {
    w.tickCount++;
    w.stepPhysics();
  }
  let adjBurningDuringSmolder = 0;
  for (let y = 28; y <= 32; y++) {
    for (let x = 28; x <= 32; x++) {
      if ((x !== 30 || y !== 30) && w.grid[y][x].onFire) adjBurningDuringSmolder++;
    }
  }
  assert.strictEqual(adjBurningDuringSmolder, 0, `Fire must not jump during smolder grace, saw ${adjBurningDuringSmolder} burning neighbors`);
  assert(w.grid[30][30].onFire, 'Origin tile should still be visibly burning during smolder grace');

  // Step another 240 ticks -> fire spreads naturally after smolder grace ends!
  for (let t = 0; t < 240; t++) {
    w.tickCount++;
    w.stepPhysics();
  }
  let adjBurningAfter = 0;
  for (let y = 28; y <= 32; y++) {
    for (let x = 28; x <= 32; x++) {
      if ((x !== 30 || y !== 30) && (w.grid[y][x].onFire || w.grid[y][x].type === T.ASH)) adjBurningAfter++;
    }
  }
  assert(adjBurningAfter > 0, 'Unopposed fire should spread to neighbors after smolder grace window expires');
  console.log(`PASS 2: Smolder grace blocked spread for 65t; spread to ${adjBurningAfter} neighbors afterward`);
}

// --- TEST 3: Hard Stone Firebreaks (Stone Cobble & Stone Wall) ---
{
  const w = makeFlatWorld(Sim);
  w.windSpeed = 1.4;
  w.windAngle = 0;
  // Fire pocket at x=40, y=28..32 flanked by Stone Wall (x=38) on west and Stone Cobble road (x=42) on east
  for (let y = 26; y <= 34; y++) {
    for (let x = 35; x <= 45; x++) {
      w.setTile(x, y, T.WOOD_WALL);
      w.grid[y][x].moisture = 0.01;
      w.grid[y][x].fuel = 260;
    }
  }
  for (let y = 24; y <= 36; y++) {
    w.setTile(38, y, T.STONE_WALL);
    w.setTile(42, y, T.COBBLE_ROAD);
  }
  // Confirm direct ignition on firebreaks is rejected
  assert.strictEqual(w.igniteTile(38, 30, 'arson', null), null, 'Stone wall must reject direct ignition');
  assert.strictEqual(w.igniteTile(42, 30, 'ember', null), null, 'Stone cobble road must reject direct ignition');

  // Ignite central dry timber pocket & run 360 ticks
  for (let y = 29; y <= 31; y++) {
    for (let x = 39; x <= 41; x++) {
      w.igniteTile(x, y, 'ember', null);
      w.fireSmolderGrid[y * w.w + x] = 0; // immediate active blaze stress test
    }
  }
  for (let t = 0; t < 360; t++) {
    w.tickCount++;
    w.stepPhysics();
  }
  let breachWest = 0, breachEast = 0, breakLit = 0;
  for (let y = 24; y <= 36; y++) {
    if (w.grid[y][38].onFire || w.grid[y][42].onFire) breakLit++;
    for (let x = 35; x <= 37; x++) if (w.grid[y][x].onFire || w.grid[y][x].type === T.ASH) breachWest++;
    for (let x = 43; x <= 45; x++) if (w.grid[y][x].onFire || w.grid[y][x].type === T.ASH) breachEast++;
  }
  assert.strictEqual(breakLit, 0, 'Stone walls and cobble roads must never ignite');
  assert.strictEqual(breachWest, 0, `Fire jumped across Stone Wall (${breachWest} tiles)`);
  assert.strictEqual(breachEast, 0, `Fire jumped across Stone Cobble road (${breachEast} tiles)`);
  console.log('PASS 3: Hard Stone Wall & Stone Cobble firebreaks held across 360 active fire ticks');
}

// --- TEST 4: Alchemist Quench Flask brewing, Watchman pre-carry & 3x3 extinguish + damp ---
{
  const w = makeFlatWorld(Sim);
  const logs = [];
  const logFn = (msg) => logs.push(msg);
  buildWoodHouse(w, T, 20, 20);
  w.setTile(21, 21, T.ALEMBIC);
  w.setTile(22, 21, T.APOTHECARY_SHELF);
  w.recalculateRooms();
  const shelf = w.grid[21][22];
  shelf.apothecary.poultice = 4;
  shelf.apothecary.frostTonic = 4;
  shelf.apothecary.calmingDraught = 4;
  shelf.apothecary.herbs = 4;

  const alch = new Sim.NPC(1, 'Elara', 21, 22, { ageDays: 26, calling: 'Villager' });
  alch.geniusRole = 'Alchemist';
  alch.homeRoomId = w.grid[22][22].roomId;
  alch.hunger = 95; alch.warmth = 95; alch.hp = 100;
  alch.inventory.herbs = 3;

  const wm = new Sim.NPC(2, 'Garrick', 23, 21, { ageDays: 28, calling: 'Watchman' });
  wm.hunger = 95; wm.warmth = 95; wm.hp = 100;
  w._npcsRef = [alch, wm];

  // Alchemist brews Quench Flasks (keeps 1, stores 1 on Apothecary Shelf!)
  for (let t = 0; t < 36; t++) {
    w.tickCount++;
    alch.moveCooldown = 0;
    alch.stepAlchemistDuty(w, [alch, wm], logFn);
    if (alch.hasQuenchFlask > 0 && (shelf.apothecary.quenchFlask || 0) > 0) break;
  }
  assert.strictEqual(alch.hasQuenchFlask, 1, 'Alchemist should pocket 1 brewed Quench Flask');
  assert((shelf.apothecary.quenchFlask || 0) >= 1, 'Apothecary Shelf should store surplus brewed Quench Flask');

  // Watchman pockets 1 flask during downtime
  assert(wm.tryPocketQuenchFlask(w, [alch, wm]), 'Watchman should pre-carry 1 Quench Flask from shelf');
  assert.strictEqual(wm.hasQuenchFlask, 1, 'Watchman must carry Quench Flask after pre-carry');

  // Ignite a 3x3 fire patch and have Watchman throw flask from safe range (chebD = 3)
  for (let y = 30; y <= 32; y++) {
    for (let x = 30; x <= 32; x++) {
      w.setTile(x, y, T.TREE);
      w.grid[y][x].fuel = 200;
      w.igniteTile(x, y, 'ember', null, [alch, wm], logFn);
    }
  }
  wm.x = 34; wm.y = 31; // chebD = 3 from center (31,31)
  wm.moveCooldown = 0;
  assert(wm.tryDouseNearbyFire(w, [alch, wm], logFn), 'Watchman should throw Quench Flask at burning patch');
  // Since Watchman threw at nearest burning tile (32,31), center (31,31) tests direct quenchAreaWithFlask too:
  w.quenchAreaWithFlask(31, 31, wm, logFn);
  let stillLit = 0;
  for (let y = 30; y <= 32; y++) {
    for (let x = 30; x <= 32; x++) {
      if (w.grid[y][x].onFire) stillLit++;
      assert(w.fireDampGrid[y * w.w + x] > 0, `Tile (${x},${y}) must be dampened after Quench Flask`);
    }
  }
  assert.strictEqual(stillLit, 0, 'Quench Flask must extinguish entire 3x3 patch');
  assert.strictEqual(wm.hasQuenchFlask, 0, 'Thrown Quench Flask must be consumed');
  assert.strictEqual(w.igniteTile(31, 31, 'ember', null), null, 'Damped tile must resist immediate re-ignition');
  assert(logs.some((m) => m.includes('FIRE QUENCHED!')), 'Expected FIRE QUENCHED! chronicle log');
  console.log('PASS 4: Alchemist brewing, Watchman pre-carry, 3x3 Quench Flask throw & damp immunity verified');
}

// --- TEST 5: Watchman water-bucket fallback when no Quench Flasks exist ---
{
  const w = makeFlatWorld(Sim);
  w.setTile(28, 30, T.WATER);
  w.setTile(32, 30, T.TREE);
  w.grid[30][32].fuel = 200;
  w.igniteTile(32, 30, 'ember', null);
  const wm = new Sim.NPC(1, 'Bram', 29, 30, { ageDays: 28, calling: 'Watchman' });
  wm.hunger = 95; wm.warmth = 95; wm.hp = 100;
  wm.hasQuenchFlask = 0;
  wm.hasWaterBucket = 0;
  assert.strictEqual(w.getStoredQuenchFlaskCount(), 0);

  // Adjacent to river -> fills bucket
  assert(wm.tryDouseNearbyFire(w, [wm]), 'Watchman should fill water bucket at river');
  assert.strictEqual(wm.hasWaterBucket, 1, 'Expected Watchman to hold filled bucket');

  // Move adjacent to burning tree -> douses 1 tile
  wm.x = 31; wm.y = 30;
  assert(wm.tryDouseNearbyFire(w, [wm]), 'Watchman should douse flame with river bucket');
  assert.strictEqual(wm.hasWaterBucket, 0, 'Bucket empties after dousing');
  assert.strictEqual(w.grid[30][32].onFire, false, 'Flame must be extinguished by bucket');
  assert(w.fireDampGrid[30 * w.w + 32] > 0, 'Bucket-doused tile should be temporarily damp');
  assert.strictEqual(w.stats.bucketDouses, 1);
  console.log('PASS 5: Watchman river-water bucket fallback verified');
}

// --- TEST 6: Sim.Save round-trip & legacy v2.8.1a hydration ---
{
  const w = makeFlatWorld(Sim);
  w.setTile(22, 21, T.APOTHECARY_SHELF);
  w.grid[21][22].apothecary.quenchFlask = 3;
  w.mootQuenchFlasks = 2;
  w.alchemyFormulas.quenchFlask = true;
  w.fireSmolderGrid[30 * w.w + 30] = 55;
  w.fireDampGrid[31 * w.w + 31] = 190;
  w.stats.firesQuenched = 4;
  w.stats.bucketDouses = 7;
  const wm = new Sim.NPC(1, 'Garrick', 23, 21, { ageDays: 28, calling: 'Watchman' });
  wm.hasQuenchFlask = 1;
  wm.hasWaterBucket = 0;

  const snap = Sim.Save.serialize(w, [wm], '');
  const ld = Sim.Save.deserialize(snap);
  assert.strictEqual(ld.world.mootQuenchFlasks, 2);
  assert.strictEqual(ld.world.grid[21][22].apothecary.quenchFlask, 3);
  assert.strictEqual(ld.world.alchemyFormulas.quenchFlask, true);
  assert.strictEqual(ld.world.fireSmolderGrid[30 * w.w + 30], 55);
  assert.strictEqual(ld.world.fireDampGrid[31 * w.w + 31], 190);
  assert.strictEqual(ld.world.stats.firesQuenched, 4);
  assert.strictEqual(ld.world.stats.bucketDouses, 7);
  assert.strictEqual(ld.npcs[0].hasQuenchFlask, 1);

  // Legacy save missing v2.8.2 fields hydrates cleanly with zeroed defaults
  const legacy = JSON.parse(JSON.stringify(snap));
  delete legacy.world.typedArrays.fireSmolderGrid;
  delete legacy.world.typedArrays.fireDampGrid;
  delete legacy.world.mootQuenchFlasks;
  delete legacy.npcs[0].hasQuenchFlask;
  delete legacy.npcs[0].hasWaterBucket;
  const ldLegacy = Sim.Save.deserialize(legacy);
  assert.strictEqual(ldLegacy.world.mootQuenchFlasks, 0);
  assert.strictEqual(ldLegacy.world.fireSmolderGrid[30 * w.w + 30], 0);
  assert.strictEqual(ldLegacy.world.fireDampGrid[31 * w.w + 31], 0);
  assert.strictEqual(ldLegacy.npcs[0].hasQuenchFlask, 0);
  assert.strictEqual(ldLegacy.npcs[0].hasWaterBucket, 0);
  console.log('PASS 6: Sim.Save round-trip & legacy v2.8.1a zero-default hydration verified');
}

console.log('\nALL v2.8.2 FIRE COUNTERPLAY TESTS PASSED (6/6)!');
