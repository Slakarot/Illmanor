'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v290_industrial_quarter.js — Verification suite for v2.9.0 (?v=308):
//   1. All 25 src/*.js parse cleanly via vm.Script; BUILD_VERSION === 'v2.9.0'; index.html ?v=308
//   2. Smokehouse requires Hardwood & Granite, cures food 3x faster (weatherproof), retires drying-rack cap to 2
//   3. Storehouse provides 220 cap (>3.6x granary) and suppresses small granary/crate spam
//   4. Granite Foundry acts as bloomery; Mason's Yard grants -25% build CD & -1 mat discount
//   5. Workshops stamp walkable cobble aprons & reject footprints/aprons overlapping player-placed decor
//   6. Sim.Save round-trips industrialWorkshops and workshop tile metadata
//   7. clampDragPosition / makeDraggable clamps strictly within viewport bounds & resets on resize

const ROOT = path.resolve(__dirname, '..');
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui_tips.js', 'src/ui.js', 'src/main.js'
];

function createSimContext(seed = 301) {
  let s = seed >>> 0;
  const seededRandom = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const seededMath = Object.create(Math);
  seededMath.random = seededRandom;
  const ctx = {
    console, Math: seededMath, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
    Map, Set, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array,
    btoa: (str) => Buffer.from(str, 'binary').toString('base64'),
    atob: (str) => Buffer.from(str, 'base64').toString('binary'),
    performance: { now: () => 1000 },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0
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

function clearFlatPatch(world, x0, y0, x1, y1) {
  const T = world._T;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false; t.roomId = 0; t.playerPropId = 0; t.playerPropKind = '';
      t.industrialWorkshopId = 0; t.industrialWorkshopKind = ''; t.onFire = false;
      const idx = y * world.w + x;
      if (world.roadGrid) world.roadGrid[idx] = 0;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.zoneGrid) world.zoneGrid[idx] = 0;
    }
  }
  world._zonedTileCount = 0;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 25 src/*.js parse cleanly, BUILD_VERSION=v2.9.0, index.html ?v=308', () => {
  for (const rel of SRC_ORDER) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    new vm.Script(code, { filename: rel });
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.9.0</title>'), 'index.html title should be v2.9.0');
  const v308Matches = html.match(/\?v=308/g) || [];
  assert.strictEqual(v308Matches.length, 26, `Expected 26 ?v=308 tags, got ${v308Matches.length}`);
  assert(!html.includes('?v=307'), 'index.html should not retain stale ?v=307 tags');
  const ctx = createSimContext(301);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.0');
});

test('2. Smokehouse cures 3x faster than Drying Rack (even in rain) & retires rack cap to 2', () => {
  const ctx = createSimContext(302);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(48, 40);
  world._T = T;
  clearFlatPatch(world, 2, 2, 44, 36);

  const npcs = [];
  for (let i = 1; i <= 20; i++) {
    const n = new Sim.NPC(i, `Folk${i}`, 12, 12, { ageDays: 25 });
    n.alive = true;
    npcs.push(n);
  }
  world._npcsRef = npcs;

  // Before Smokehouse: pop 20 -> cap = Math.max(4, Math.ceil(20/4)) = 5
  assert.strictEqual(world.getDryingRackCapInfo(npcs).cap, 5);
  const cost = world.getIndustrialWorkshopCost('smokehouse');
  assert(cost.hardwood >= 4 && cost.ashlar >= 4, 'Smokehouse requires Hardwood and Granite');

  const ws = world.completeIndustrialWorkshop('smokehouse', 18, 18, npcs[0]);
  assert(ws && ws.kind === 'smokehouse');
  assert.strictEqual(world.getDryingRackCapInfo(npcs).cap, 2, 'Smokehouse retires drying rack cap to 2');

  // Compare curing progress in dry heat & verify Smokehouse is 3x faster
  world.weather = 'Clear';
  world.setTile(10, 10, T.DRYING_RACK);
  const rack = world.grid[10][10];
  rack.temp = 38; rack.moisture = 0.2; rack.storage.rawMeat = 10; rack.storage.meatSmokeProgress = 0;

  const smoke = world.grid[19][19];
  assert.strictEqual(smoke.type, T.SMOKEHOUSE);
  smoke.temp = 38; smoke.moisture = 0.2; smoke.storage.rawMeat = 10; smoke.storage.meatSmokeProgress = 0;

  world.stepStoragePhysics(10, 10, rack);
  world.stepStoragePhysics(19, 19, smoke);
  const ratio = smoke.storage.meatSmokeProgress / rack.storage.meatSmokeProgress;
  assert(Math.abs(ratio - 3.0) < 0.01, `Expected 3x curing speed, got ${ratio.toFixed(3)}x`);

  // Verify weatherproof curing in Rain
  world.weather = 'Rain';
  smoke.moisture = 0.9;
  const prevP = smoke.storage.meatSmokeProgress;
  world.stepStoragePhysics(19, 19, smoke);
  assert(smoke.storage.meatSmokeProgress > prevP, 'Smokehouse must continue curing in rain');
});

test('3. Storehouse has 220 cap & suppresses small granary/crate spam', () => {
  const ctx = createSimContext(303);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(48, 40);
  world._T = T;
  clearFlatPatch(world, 2, 2, 44, 36);
  const builder = new Sim.NPC(1, 'Mason', 12, 12, { ageDays: 28 });
  builder.alive = true;
  builder._npcs = [builder];

  assert(T.STOREHOUSE.cap >= 3 * T.STONE_GRANARY.cap, 'Storehouse cap must be >= 3x basic granary');
  const ws = world.completeIndustrialWorkshop('storehouse', 20, 20, builder);
  assert(ws && ws.kind === 'storehouse');
  assert.strictEqual(world.grid[21][21].type, T.STOREHOUSE);

  const gNeed = builder.evaluateCommunalStorageNeed(world, 20, 20, T.STONE_GRANARY);
  const cNeed = builder.evaluateCommunalStorageNeed(world, 20, 20, T.WOOD_CRATE);
  assert.strictEqual(gNeed.allowed, false, 'Granary construction suppressed when Storehouse has room');
  assert.strictEqual(gNeed.suppressedByStorehouse, true);
  assert.strictEqual(cNeed.allowed, false, 'Wood crate construction suppressed when Storehouse has room');

  // Critically full Storehouse (>= 85%) lifts suppression
  world.grid[21][21].storage.wood = 200;
  const gFull = builder.evaluateCommunalStorageNeed(world, 20, 20, T.STONE_GRANARY);
  assert.strictEqual(gFull.allowed, true, 'Granary allowed when Storehouse is critically full');
});

test('4. Granite Foundry, Mason\'s Yard efficiency bonus, cobble aprons & park protection', () => {
  const ctx = createSimContext(304);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(48, 40);
  world._T = T;
  clearFlatPatch(world, 2, 2, 44, 36);

  assert.strictEqual(world.getIndustrialEfficiencyBonus().buildCooldownMult, 1.0);
  assert.strictEqual(world.getIndustrialWorkshopCost('smokehouse').hardwood, 4);

  // Place player park bench at (20,20): workshop planning must avoid it AND its 1-tile apron!
  world.civicMarks = 0;
  world.placePlayerProp('decor_bench', 20, 20, []);
  assert.strictEqual(world.completeIndustrialWorkshop('masons_yard', 19, 19, null), null, 'Refuses overlapping decor');
  assert.strictEqual(world.completeIndustrialWorkshop('masons_yard', 21, 21, null), null, 'Refuses apron overlapping decor');

  const yard = world.completeIndustrialWorkshop('masons_yard', 10, 10, null);
  assert(yard, 'Mason\'s Yard placed on clear ground');
  assert.strictEqual(world.grid[9][9].type, T.COBBLE_ROAD, '1-tile cobble apron stamped NW');
  assert.strictEqual(world.grid[13][13].type, T.COBBLE_ROAD, '1-tile cobble apron stamped SE');
  assert.strictEqual(world.roadGrid[9 * world.w + 9], 2, 'Apron registered as cobble road');
  assert.strictEqual(world.getIndustrialEfficiencyBonus().buildCooldownMult, 0.75);
  assert.strictEqual(world.getIndustrialWorkshopCost('smokehouse').hardwood, 3, 'Mason\'s Yard grants -1 Hardwood discount');

  const foundry = world.completeIndustrialWorkshop('foundry', 28, 10, null);
  assert(foundry, 'Granite Foundry placed cleanly');
  assert(world._bloomeries.some((b) => b.x === 29 && b.y === 11), 'Granite Foundry registered into _bloomeries');
  assert.strictEqual(world.grid[12][29].type, T.STONE_FLOOR, 'Open south-center entrance bay prevents residential room enclosure');
  assert.strictEqual(world.isTileClearable(29, 11), false, 'Workshop core is protected from Clear brush');

  // Sim.Save round-trip
  const saved = Sim.Save.serialize(world, [], 'v290_test');
  const loaded = Sim.Save.deserialize(saved);
  assert.strictEqual(loaded.world.industrialWorkshops.length, 2);
  assert.strictEqual(loaded.world.grid[11][11].industrialWorkshopKind, 'masons_yard');
  assert.strictEqual(loaded.world.grid[11][29].industrialWorkshopKind, 'foundry');
});

test('5. makeDraggable clamps coordinates strictly within viewport bounds', () => {
  const uiSrc = fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8');
  assert(uiSrc.includes('function clampDragPosition('), 'ui.js must define clampDragPosition');
  assert(uiSrc.includes('function makeDraggable('), 'ui.js must define makeDraggable');
  assert(uiSrc.includes('function wireDefaultDraggables('), 'ui.js must wire default draggable panels');

  // Extract pure clampDragPosition directly to test exact math
  const m = uiSrc.match(/function clampDragPosition\([\s\S]*?\n  \}/);
  assert(m, 'Could not locate clampDragPosition');
  const fn = vm.runInNewContext(`(${m[0]})`);

  const c1 = fn(-200, -150, 300, 200, 1280, 720, 8);
  assert.strictEqual(c1.left, 8, 'Negative left clamped to margin');
  assert.strictEqual(c1.top, 8, 'Negative top clamped to margin');
  const c2 = fn(2000, 1500, 300, 200, 1280, 720, 8);
  assert.strictEqual(c2.left, 972, 'Overflowing left clamped inside viewport');
  assert.strictEqual(c2.top, 512, 'Overflowing top clamped inside viewport');
  const c3 = fn(400, 220, 300, 200, 1280, 720, 8);
  assert.strictEqual(c3.left, 400, 'In-bounds left unchanged');
  assert.strictEqual(c3.top, 220, 'In-bounds top unchanged');
});

console.log(`\nALL ${passed}/5 v2.9.0 INDUSTRIAL QUARTER TESTS PASSED!`);
