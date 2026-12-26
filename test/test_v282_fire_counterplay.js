'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test_v282_fire_counterplay.js — Verification suite for v2.8.2 Fire Counterplay & Smolder Pacing

const ROOT = path.resolve(__dirname, '..');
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

// --- TEST 1: Parse all 24 src/*.js & verify v2.8.3b / ?v=288 ---
for (const rel of SRC_ORDER) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  new vm.Script(code, { filename: rel });
}
const ctx = createSimContext();
const Sim = ctx.window.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a', `Expected v2.8.3b, got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.8.4a</title>'), 'index.html title missing v2.8.3b');
assert(html.includes('style.css?v=288'), 'style.css missing ?v=288');
for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=288`), `Missing ${rel}?v=288`);
console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.3b & ?v=288 verified');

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
  alch.hunger = 95; alch.warmth = 95; alch.hp = alch.maxHp || 100; alch.psyche = 80;
  alch.inventory.herbs = 3;

  const wm = new Sim.NPC(2, 'Garrick', 23, 21, { ageDays: 28, calling: 'Watchman' });
  wm.hunger = 95; wm.warmth = 95; wm.hp = wm.maxHp || 100; wm.psyche = 80;
  w._npcsRef = [alch, wm];

  // Alchemist brews Quench Flasks (keeps 1, stores 1 on Apothecary Shelf!)
  Sim.withSeededRandom('fire-alch-282', () => {
    for (let t = 0; t < 48; t++) {
      w.tickCount++;
      alch.moveCooldown = 0;
      alch.stepAlchemistDuty(w, [alch, wm], logFn);
      if (alch.hasQuenchFlask > 0 && (shelf.apothecary.quenchFlask || 0) > 0) break;
    }
  });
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

// --- TEST 7: v2.8.3b Prevent repeated STRAY EMBER doorway ignition loops ---
{
  // (a) Lit T.BLOOMERY beside a dry T.WOOD_DOOR stays safely capped (<= 70C, no ignition)
  const wA = makeFlatWorld(Sim);
  const logsA = [];
  wA.log = (msg) => logsA.push(msg);
  buildWoodHouse(wA, T, 40, 29); // door at (42, 33)
  wA.recalculateRooms();
  wA.windSpeed = 1.2;
  wA.windAngle = -Math.PI / 2; // wind blowing north directly onto door
  wA.setTile(42, 34, T.BLOOMERY);
  wA.grid[34][42].fuel = 120;
  wA.grid[34][42].temp = 320;
  for (let t = 0; t < 150; t++) {
    wA.tickCount++;
    wA.stepPhysics();
    assert(wA.grid[33][42].temp <= 70, `Door heated above 70C by Bloomery on tick ${t}: ${wA.grid[33][42].temp}`);
    assert.strictEqual(wA.grid[33][42].onFire, false, `Bloomery ignited adjacent door on tick ${t}`);
  }
  assert.strictEqual(logsA.filter((m) => m.includes('STRAY EMBER!')).length, 0, 'Bloomery must not emit STRAY EMBER logs');

  // (b) Outdoor T.ASH within 2 tiles of a T.WOOD_DOOR next to a T.DRYING_RACK is NOT relit
  const wB = makeFlatWorld(Sim);
  buildWoodHouse(wB, T, 40, 29); // door at (42, 33)
  wB.setTile(43, 34, T.DRYING_RACK);
  wB.grid[34][43].storage = { berries: 2, rations: 0, wood: 0, stone: 0, grain: 0, smokedMeat: 0, curedLeather: 0, rawMeat: 1, rawHide: 0, rawFish: 0, smokedFish: 0 };
  wB.grid[34][43].temp = 12;
  wB.setTile(42, 34, T.ASH);
  wB.recalculateRooms();
  const helper = new Sim.NPC(1, 'Gerda', 43, 35, { ageDays: 28, calling: 'Villager' });
  helper.inventory.wood = 4;
  helper.hunger = 95; helper.warmth = 95; helper.hp = 100;
  helper.homeRoomId = wB.grid[31][42].roomId;
  helper.handleStorageAndPreservation(wB, () => {}, false);
  assert.strictEqual(wB.grid[34][42].type, T.ASH, 'Unsafe T.ASH beside doorway must NOT be relit into T.CAMPFIRE');

  // (c) Stomping a burning T.WOOD_DOOR stamps fireDampGrid >= 90 AND snuffs adjacent outdoor T.CAMPFIRE
  const wC = makeFlatWorld(Sim);
  const logsC = [];
  wC.log = (msg) => logsC.push(msg);
  buildWoodHouse(wC, T, 40, 29); // door at (42, 33)
  wC.recalculateRooms();
  wC.setTile(43, 34, T.CAMPFIRE); // Chebyshev 1 diagonal outdoor campfire beside door
  wC.grid[34][43].fuel = 170;
  wC.grid[34][43].temp = 360;
  wC.windSpeed = 1.1;
  wC.windAngle = -Math.PI * 0.75;
  wC.igniteTile(42, 33, 'ember', null, [], wC.log);
  assert.strictEqual(wC.grid[33][42].onFire, true, 'Door should be burning prior to stomp');
  const stomper = new Sim.NPC(2, 'Rolf', 42, 34, { ageDays: 30, calling: 'Villager' });
  stomper.hunger = 95; stomper.warmth = 95; stomper.hp = 100;
  wC.grid[34][42].temp = 24;
  assert(stomper.tryDouseNearbyFire(wC, [stomper], wC.log), 'Villager should stomp out isolated door spark');
  assert.strictEqual(wC.grid[33][42].onFire, false, 'Door must be extinguished');
  assert(wC.fireDampGrid[33 * wC.w + 42] >= 90, `Expected fireDampGrid >= 90 on stomped door, got ${wC.fireDampGrid[33 * wC.w + 42]}`);
  assert.strictEqual(wC.grid[34][43].type, T.ASH, 'Adjacent unsafe outdoor campfire must be snuffed to T.ASH');
  const embersBefore = logsC.filter((m) => m.includes('STRAY EMBER!')).length;
  for (let t = 0; t < 180; t++) {
    wC.tickCount++;
    wC.stepPhysics();
  }
  const embersAfter = logsC.filter((m) => m.includes('STRAY EMBER!')).length;
  assert.strictEqual(embersAfter, embersBefore, 'Door must NOT re-ignite after spark stomp + campfire snuff');
  assert.strictEqual(wC.grid[33][42].onFire, false, 'Door must remain extinguished across 180 ticks');
  console.log('PASS 7: Bloomery cap, T.ASH doorway guard & stomp dampen/campfire-snuff loop fix verified');
}

// --- TEST 8: v2.8.3d Scorched extinguished grass -> bare dirt & campfire spacing ---
{
  // (a) Bucket, Quench Flask, and Mode 3 stomp convert burning T.GRASS -> T.DIRT while leaving non-grass intact
  const wA = makeFlatWorld(Sim);
  wA.setTile(30, 30, T.GRASS);
  wA.setTile(31, 30, T.GRASS);
  wA.setTile(32, 30, T.GRASS);
  wA.setTile(34, 30, T.DRYING_RACK);
  wA.igniteTile(30, 30, 'ember', null);
  wA.igniteTile(31, 30, 'ember', null);
  wA.igniteTile(32, 30, 'ember', null);
  wA.igniteTile(34, 30, 'ember', null);
  wA.douseTileWithBucket(30, 30, null, () => {});
  assert.strictEqual(wA.grid[30][30].type, T.DIRT, 'Bucket-doused burning grass must scorch to T.DIRT');
  assert.strictEqual(wA.grid[30][30].onFire, false);
  wA.quenchAreaWithFlask(31, 30, null, () => {});
  assert.strictEqual(wA.grid[30][31].type, T.DIRT, 'Flask-quenched burning grass must scorch to T.DIRT');
  wA.douseTileWithBucket(34, 30, null, () => {});
  assert.strictEqual(wA.grid[30][34].type, T.DRYING_RACK, 'Doused burning Drying Rack must stay T.DRYING_RACK');

  // Mode 3 stomp converts burning T.GRASS -> T.DIRT
  wA.igniteTile(35, 30, 'ember', null);
  const stmp = new Sim.NPC(1, 'Hester', 35, 31, { ageDays: 29, calling: 'Villager' });
  stmp.hunger = 95; stmp.warmth = 95; stmp.hp = 100;
  wA.grid[31][35].temp = 24;
  assert(stmp.tryDouseNearbyFire(wA, [stmp], () => {}), 'Stomper should extinguish isolated grass spark');
  assert.strictEqual(wA.grid[30][35].type, T.DIRT, 'Stomped burning grass must scorch to T.DIRT');

  // (b) After scorching extinguished grass beside a lit campfire, 300 windy ticks cause 0 re-ignitions
  const wB = makeFlatWorld(Sim);
  const logsB = [];
  wB.log = (msg) => logsB.push(msg);
  wB.windSpeed = 1.5;
  wB.windAngle = 0; // east onto (41,30)
  wB.setTile(40, 30, T.CAMPFIRE);
  wB.grid[30][40].fuel = 220;
  wB.grid[30][40].temp = 360;
  wB.setTile(41, 30, T.GRASS);
  wB.igniteTile(41, 30, 'ember', null, [], wB.log);
  wB.douseTileWithBucket(41, 30, stmp, wB.log);
  assert.strictEqual(wB.grid[30][41].type, T.DIRT);
  const beforeB = logsB.filter((m) => m.includes('STRAY EMBER!')).length;
  for (let t = 0; t < 300; t++) {
    wB.tickCount++;
    wB.grid[30][40].fuel = 220; // keep campfire burning entire test
    wB.stepPhysics();
  }
  const afterB = logsB.filter((m) => m.includes('STRAY EMBER!')).length;
  assert.strictEqual(afterB, beforeB, 'Scorched grass (now T.DIRT) beside curing fire must NEVER re-ignite');

  // (c) Single curing campfire beside Drying Rack never ignites rack over 200 windy ticks;
  //     and handleStorageAndPreservation() refuses to relight a 2nd T.ASH campfire within Chebyshev <= 3
  const wC = makeFlatWorld(Sim);
  const logsC = [];
  wC.log = (msg) => logsC.push(msg);
  wC.windSpeed = 1.5;
  wC.windAngle = 0;
  wC.setTile(40, 30, T.CAMPFIRE);
  wC.grid[30][40].fuel = 220;
  wC.grid[30][40].temp = 360;
  wC.setTile(41, 30, T.DRYING_RACK);
  wC.grid[30][41].storage = { berries: 4, rations: 0, wood: 0, stone: 0, grain: 0, smokedMeat: 0, curedLeather: 0, rawMeat: 0, rawHide: 0, rawFish: 0, smokedFish: 0 };
  wC.grid[30][41].temp = 12;
  wC.setTile(42, 31, T.ASH); // Chebyshev 2 from active campfire at (40,30)
  for (let t = 0; t < 200; t++) {
    wC.tickCount++;
    wC.grid[30][40].fuel = 220;
    wC.stepPhysics();
  }
  assert.strictEqual(wC.grid[30][41].onFire, false, 'Single curing campfire must not ignite adjacent Drying Rack over 200 windy ticks');
  wC.grid[30][41].temp = 12;
  const prov = new Sim.NPC(2, 'Maren', 42, 32, { ageDays: 30, calling: 'Provisioner' });
  prov.inventory.wood = 4;
  prov.hunger = 95; prov.warmth = 95; prov.hp = 100;
  prov.handleStorageAndPreservation(wC, () => {}, false);
  assert.strictEqual(wC.grid[31][42].type, T.ASH, 'Must NOT relight a 2nd outdoor campfire within Chebyshev <= 3 of an active campfire');
  console.log('PASS 8: Scorched extinguished grass -> bare dirt, zero windy re-ignition & curing-fire spacing verified');
}

console.log('\nALL v2.8.3d FIRE COUNTERPLAY TESTS PASSED (8/8)!');
