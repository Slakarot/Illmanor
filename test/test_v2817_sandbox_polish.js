'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v2817_sandbox_polish.js — Verification suite for v2.8.17 (?v=306):
//   1. All 25 src/*.js parse cleanly via vm.Script; BUILD_VERSION === 'v2.8.17'; index.html ?v=306
//   2. Drying Rack hard cap Math.max(4, Math.ceil(pop / 4)) + minimum 2-tile spacing
//   3. Player-placed parks & decor protected from building/storage footprints (while remaining walkable)
//   4. All 10 cosmetic decor items cost 0 (maxCount 0), functional placeables retain non-zero cost, UI renders 'Free'
//   5. Smart Clear-zone Xs: Sim.isTileClearable / world.isTileClearable + paint filter + auto-pruning stale Xs
//   6. Civic Disgrace: >= 2 stocks stints strips official post, applies 12-day disqualification, logs DISGRACED!, saves cleanly

const ROOT = path.resolve(__dirname, '..');
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui_tips.js', 'src/ui.js', 'src/main.js'
];

function createSimContext(seed = 101) {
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
  const T = world._T || null;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false;
      t.roomId = 0;
      t.playerPropId = 0;
      t.playerPropKind = '';
      t.arenaId = 0;
      t.onFire = false;
      t.isRoadDirt = false;
      const idx = y * world.w + x;
      if (world.roadGrid) world.roadGrid[idx] = 0;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.ruinEstateGrid) world.ruinEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
      if (world.cemeteryGrid) world.cemeteryGrid[idx] = 0;
      if (world.zoneGrid) world.zoneGrid[idx] = 0;
      if (world.clearGrid) world.clearGrid[idx] = 0;
    }
  }
  world._zonedTileCount = 0;
  world._clearTileCount = 0;
  if (world._zoneCounts) {
    world._zoneCounts.plaza = 0; world._zoneCounts.estates = 0; world._zoneCounts.craft = 0;
    world._zoneCounts.commons = 0; world._zoneCounts.municipal = 0; world._zoneCounts.clear = 0;
  }
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 25 src/*.js parse cleanly, BUILD_VERSION=v2.8.17, index.html ?v=306', () => {
  for (const rel of SRC_ORDER) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    new vm.Script(code, { filename: rel });
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.17</title>'), 'index.html title should be v2.8.17');
  const v306Matches = html.match(/\?v=306/g) || [];
  assert.strictEqual(v306Matches.length, 26, `Expected 26 ?v=306 tags, got ${v306Matches.length}`);
  assert(!html.includes('?v=305'), 'index.html should not retain stale ?v=305 tags');
  const ctx = createSimContext(101);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.8.17');
});

test('2. Drying Rack hard cap Math.max(4, Math.ceil(pop / 4)) and 2-tile spacing', () => {
  const ctx = createSimContext(102);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(48, 40);
  world._T = T;
  clearFlatPatch(world, 2, 2, 44, 36);

  const npcs = [];
  for (let i = 1; i <= 12; i++) {
    const n = new Sim.NPC(i, `Worker${i}`, 12 + (i % 5), 12 + Math.floor(i / 5), { ageDays: 24 });
    n.alive = true;
    npcs.push(n);
  }
  world._npcsRef = npcs;

  // Pop 12 -> cap = Math.max(4, Math.ceil(12/4)) = 4
  let info = world.getDryingRackCapInfo(npcs);
  assert.strictEqual(info.cap, 4, `Expected cap 4 for pop 12, got ${info.cap}`);
  assert.strictEqual(info.count, 0);
  assert.strictEqual(info.atCap, false);

  // Place 1 drying rack at (20, 20) -> adjacent (21,20) and diagonal (21,21) rejected; (22,20) allowed
  world.setTile(20, 20, T.DRYING_RACK);
  const builder = npcs[0];
  builder._npcs = npcs;
  assert.strictEqual(builder.canPlaceOutdoorCommunalStorageAt(world, 21, 20, T.DRYING_RACK, true, npcs), false, 'Orthogonal adjacent rack must be rejected');
  assert.strictEqual(builder.canPlaceOutdoorCommunalStorageAt(world, 21, 21, T.DRYING_RACK, true, npcs), false, 'Diagonal adjacent rack must be rejected');
  assert.strictEqual(builder.canPlaceOutdoorCommunalStorageAt(world, 22, 20, T.DRYING_RACK, true, npcs), true, '2-tile spaced rack must be allowed');

  // Planned drying-rack errand also reserves 2-tile spacing & counts toward cap
  npcs[1]._errandDomain = 'camp_storage';
  npcs[1]._errandStruct = T.DRYING_RACK.name;
  npcs[1]._errandSpotX = 28;
  npcs[1]._errandSpotY = 20;
  npcs[1]._errandUntil = world.tickCount + 50;
  assert.strictEqual(builder.canPlaceOutdoorCommunalStorageAt(world, 29, 20, T.DRYING_RACK, true, npcs), false, 'Adjacent to planned rack must be rejected');
  assert.strictEqual(builder.canPlaceOutdoorCommunalStorageAt(world, 30, 20, T.DRYING_RACK, true, npcs), true, '2-tile away from planned rack must be allowed');

  // Add 2 more completed racks -> 3 completed + 1 planned = 4 === cap!
  world.setTile(22, 20, T.DRYING_RACK);
  world.setTile(24, 20, T.DRYING_RACK);
  info = world.getDryingRackCapInfo(npcs);
  assert.strictEqual(info.completed, 3);
  assert.strictEqual(info.planned, 1);
  assert.strictEqual(info.count, 4);
  assert.strictEqual(info.atCap, true);

  // tryBuildStorageStructure refuses when at cap
  const built = builder.tryBuildStorageStructure(world, { x: 20, y: 18 }, T.DRYING_RACK, 2, 'wood', 1, null);
  assert.strictEqual(built, false, 'tryBuildStorageStructure must refuse drying rack when town cap is reached');

  // Scaling up pop to 20 -> cap = Math.max(4, Math.ceil(20/4)) = 5
  for (let i = 13; i <= 20; i++) {
    const n = new Sim.NPC(i, `Worker${i}`, 14, 14, { ageDays: 24 });
    n.alive = true;
    npcs.push(n);
  }
  info = world.getDryingRackCapInfo(npcs);
  assert.strictEqual(info.cap, 5, `Expected cap 5 for pop 20, got ${info.cap}`);
  assert.strictEqual(info.atCap, false);
});

test('3. Player-placed parks & decor block building footprints while remaining walkable', () => {
  const ctx = createSimContext(103);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(48, 40);
  world._T = T;
  clearFlatPatch(world, 2, 2, 44, 36);
  world.civicMarks = 0;

  const npc = new Sim.NPC(1, 'Planner', 10, 10, { ageDays: 25 });
  npc.alive = true;
  const npcs = [npc];
  world._npcsRef = npcs;
  npc._npcs = npcs;

  const fountain = world.placePlayerProp('decor_fountain', 20, 20, npcs);
  const bench = world.placePlayerProp('decor_bench', 21, 20, npcs);
  const flower = world.placePlayerProp('decor_flower_bed', 22, 20, npcs);
  assert(fountain && bench && flower, 'Free decor must place even with 0 Civic Marks');

  // Walkability preserved for cosmetic walkable decor
  assert.strictEqual(npc.isPassableForPath(world.grid[20][21]), true, 'Bench must remain walkable');
  assert.strictEqual(npc.isPassableForPath(world.grid[20][22]), true, 'Flower bed must remain walkable');
  assert.strictEqual(npc.isPassableForPath(world.grid[20][20]), false, 'Stone fountain stays solid');

  // Building footprint guards reject overlap
  assert.strictEqual(world.isPlayerPlacedPropTile(world.grid[20][21]), true);
  assert.strictEqual(world.hasPlayerPropInFootprint(18, 18, 5, 5), true);
  assert.strictEqual(world.isFootprintClear(19, 19, 5, 5, { alleyPad: 0, npcs }), false, 'isFootprintClear must reject overlapping decor');
  assert.strictEqual(world.isFootprintClear(5, 5, 5, 5, { alleyPad: 0, npcs }), true, 'Empty patch must pass isFootprintClear');
  assert.strictEqual(npc.canPlaceOutdoorCommunalStorageAt(world, 21, 20, T.DRYING_RACK, true, npcs), false, 'Drying rack must reject bench tile');
  assert.strictEqual(npc.canPlaceOutdoorCommunalStorageAt(world, 22, 20, T.WOOD_CRATE, true, npcs), false, 'Wood crate must reject flower bed tile');
  assert.strictEqual(npc.canPlaceOutdoorCommunalStorageAt(world, 10, 25, T.WOOD_CRATE, true, npcs), true, 'Open tile allowed for wood crate');

  // Fill entire map except one clear park band and verify civic/home planners never overlap decor
  const testX = 21, testY = 20;
  // Place flower beds covering a 5x5 region around (30,30)
  for (let dy = 0; dy < 5; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      world.placePlayerProp('decor_flower_bed', 30 + dx, 30 + dy, npcs);
    }
  }
  const moot = world.planCivicMootHallSite(npcs);
  if (moot) {
    assert.strictEqual(world.hasPlayerPropInFootprint(moot.x0, moot.y0, moot.w, moot.h), false, 'Moot Hall must not overlap decor');
  }
  const gaol = npc.planCivicGaolSite(world, npcs);
  if (gaol) {
    assert.strictEqual(world.hasPlayerPropInFootprint(gaol.x0, gaol.y0, gaol.w, gaol.h), false, 'Gaol must not overlap decor');
  }
  const tavern = npc.planCivicTavernSite(world, npcs);
  if (tavern) {
    assert.strictEqual(world.hasPlayerPropInFootprint(tavern.x0, tavern.y0, tavern.w, tavern.h), false, 'Tavern must not overlap decor');
  }
  const hall = npc.planBoardingHallSite(world, npcs);
  if (hall) {
    assert.strictEqual(world.hasPlayerPropInFootprint(hall.x0, hall.y0, hall.w, hall.h), false, 'Boarding Hall must not overlap decor');
  }
  npc.planHomeProject(world, npcs, { x: 32, y: 32 });
  if (npc.homeProject) {
    const hp = npc.homeProject;
    assert.strictEqual(world.hasPlayerPropInFootprint(hp.x0, hp.y0, hp.w, hp.h), false, 'Home project must not overlap decor');
  }
  assert.strictEqual(world.isPlayerPlacedPropTile(world.grid[testY][testX]), true, 'Bench tile remains intact');
});

test('4. Free cosmetic decor (cost=0, unlimited) while functional placeables retain non-zero cost', () => {
  const ctx = createSimContext(104);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const decorDefs = Sim.CONFIG.PLACEABLES.filter((p) => p.category === 'decor');
  assert.strictEqual(decorDefs.length, 10, 'Expected 10 cosmetic decor items');
  for (const d of decorDefs) {
    assert.strictEqual(d.cost, 0, `${d.id} placeable cost must be 0`);
    assert.strictEqual(d.maxCount, 0, `${d.id} must be unlimited`);
    assert.strictEqual(T[d.tileKey].cost, 0, `${d.tileKey} tile cost must be 0`);
  }
  const pillory = Sim.CONFIG.PLACEABLES.find((p) => p.id === 'pillory');
  const arena = Sim.CONFIG.PLACEABLES.find((p) => p.id === 'arena');
  const dice = Sim.CONFIG.PLACEABLES.find((p) => p.id === 'dice_table');
  assert.strictEqual(pillory.cost, 60, 'Stocks/pillory must retain cost 60');
  assert.strictEqual(arena.cost, 100, 'Arena must retain cost 100');
  assert.strictEqual(dice.cost, 35, 'Dice table must retain cost 35');

  const world = new Sim.World(32, 28);
  world._T = T;
  clearFlatPatch(world, 2, 2, 29, 25);
  world.civicMarks = 0;
  assert.strictEqual(world.canPlacePlayerProp('decor_bench', 10, 10, []), true, 'Free bench allowed at 0 Marks');
  assert.strictEqual(world.canPlacePlayerProp('pillory', 12, 10, []), false, 'Paid pillory denied at 0 Marks');
  const placed = world.placePlayerProp('decor_bench', 10, 10, []);
  assert(placed, 'Placed free bench');
  assert.strictEqual(world.civicMarks, 0);
  const logs = [];
  const refund = world.demolishPlayerPropAt(10, 10, [], (m) => logs.push(m));
  assert.strictEqual(refund, 0);
  assert(logs.some((m) => /Removed Wooden Bench/i.test(m) && !/\+0 Marks/i.test(m)), 'Free decor removal should not say +0 Marks refunded');

  const uiSrc = fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8');
  assert(uiSrc.includes("effCost === 0 ? 'Free'"), 'ui.js must display Free for 0-cost placeables');
  assert(uiSrc.includes('free cosmetic props'), 'ui.js decor button tooltip must say free cosmetic props');
});

test('5. Smart Clear-zone Xs: shared isTileClearable, paint filter, and auto-pruning', () => {
  const ctx = createSimContext(105);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(40, 32);
  world._T = T;
  clearFlatPatch(world, 2, 2, 37, 29);

  world.setTile(10, 10, T.TREE);
  world.setTile(11, 10, T.STONE_NODE);
  world.setTile(12, 10, T.BERRY_BUSH);
  world.setTile(13, 10, T.GRASS);
  world.setTile(14, 10, T.WATER);
  world.setTile(15, 10, T.WOOD_WALL); // unclaimed ruin wall
  world.placePlayerProp('decor_bench', 16, 10, []);

  // Claimed wall inside a room/estate
  world.setTile(20, 10, T.WOOD_WALL);
  world.structureEstateGrid[10 * world.w + 20] = 1;
  world.estates = [{ id: 1, ownerId: 1, residents: [1], isVacant: false, condemnedForDemolition: false }];
  world._estateById = { 1: world.estates[0] };

  assert.strictEqual(Sim.isTileClearable(world, 10, 10), true, 'Tree must be clearable');
  assert.strictEqual(Sim.isTileClearable(world, 11, 10), true, 'Stone node must be clearable');
  assert.strictEqual(Sim.isTileClearable(world, 12, 10), false, 'Berry bush must NOT be clearable');
  assert.strictEqual(Sim.isTileClearable(world, 13, 10), false, 'Bare grass must NOT be clearable');
  assert.strictEqual(Sim.isTileClearable(world, 14, 10), false, 'Water must NOT be clearable');
  assert.strictEqual(Sim.isTileClearable(world, 15, 10), true, 'Unclaimed ruin wall must be clearable');
  assert.strictEqual(Sim.isTileClearable(world, 16, 10), false, 'Player-placed decor must NOT be clearable');
  assert.strictEqual(Sim.isTileClearable(world, 20, 10), false, 'Claimed structure wall must NOT be clearable');

  // Drag Clear brush across (10,10)..(20,10): only tree, stone node, and unclaimed ruin wall get X!
  const changed = world.paintZoneRect(10, 10, 20, 10, 'clear');
  assert.strictEqual(changed, 3, `Expected exactly 3 clear marks stamped, got ${changed}`);
  assert.strictEqual(world.clearGrid[10 * world.w + 10], 1);
  assert.strictEqual(world.clearGrid[10 * world.w + 11], 1);
  assert.strictEqual(world.clearGrid[10 * world.w + 12], 0, 'Berry bush must not get X');
  assert.strictEqual(world.clearGrid[10 * world.w + 15], 1);
  assert.strictEqual(world.clearGrid[10 * world.w + 20], 0, 'Claimed wall must not get X');
  assert.strictEqual(world._clearTileCount, 3);

  // Auto-prune when tree is cleared to grass
  world.setTile(10, 10, T.GRASS);
  assert.strictEqual(world.clearGrid[10 * world.w + 10], 0, 'Clearing tree must auto-prune X');
  assert.strictEqual(world._clearTileCount, 2);

  // Auto-prune when unclaimed ruin wall becomes claimed
  world.structureEstateGrid[10 * world.w + 15] = 1;
  const pruned = world.pruneStaleClearMarks([]);
  assert.strictEqual(pruned, 1, 'Claiming ruin wall must prune stale X');
  assert.strictEqual(world.clearGrid[10 * world.w + 15], 0);
  assert.strictEqual(world._clearTileCount, 1);

  // Auto-prune when stone node is replaced with berry bush
  world.setTile(11, 10, T.BERRY_BUSH);
  assert.strictEqual(world.clearGrid[10 * world.w + 11], 0, 'Replacing stone node with berry bush must prune X');
  assert.strictEqual(world._clearTileCount, 0);
});

test('6. Civic Disgrace strips repeat-offender officials after 2 stocks stints & persists in Sim.Save', () => {
  const ctx = createSimContext(106);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(40, 32);
  world._T = T;
  clearFlatPatch(world, 2, 2, 37, 29);
  world.day = 10;
  world.civicMarks = 100;
  world.placePlayerProp('pillory', 15, 15, []);

  const undertaker = new Sim.NPC(1, 'Aldric', 15, 15, { ageDays: 30, calling: 'Gravetender' });
  undertaker.calling = 'Gravetender';
  undertaker.callingLocked = true;
  undertaker.alive = true;
  undertaker.psyche = 70;
  undertaker.mood = 65;
  undertaker.darkUrge = 5;

  const replacement = new Sim.NPC(2, 'Bram', 16, 15, { ageDays: 28, calling: 'Villager' });
  replacement.calling = 'Villager';
  replacement.alive = true;

  const npcs = [undertaker, replacement];
  for (let i = 3; i <= 8; i++) {
    const extra = new Sim.NPC(i, `Folk${i}`, 14 + (i % 4), 16, { ageDays: 26, calling: 'Villager' });
    extra.calling = 'Villager';
    extra.alive = true;
    npcs.push(extra);
  }
  world._npcsRef = npcs;
  const logs = [];
  const emitLog = (msg, cat) => logs.push({ msg, cat });

  // Stint 1: keeps post
  assert.strictEqual(world.lockInPillory(undertaker, 'petty theft', null, npcs, emitLog, { x: 15, y: 15 }, 100), true);
  assert.strictEqual(undertaker.pilloryCount, 1);
  assert.strictEqual(undertaker.calling, 'Gravetender', 'First stocks stint must not disgrace official');
  assert.strictEqual(undertaker.civicDisqualifiedUntilDay, 0);

  world.releaseFromPillory(undertaker, 'term_served', npcs, emitLog);

  // Stint 2: stripped of post, 12-day cooldown, psyche/darkUrge hit, DISGRACED! log, replacement promoted
  const psycheBefore = undertaker.psyche;
  const urgeBefore = undertaker.darkUrge;
  assert.strictEqual(world.lockInPillory(undertaker, 'repeat theft', null, npcs, emitLog, { x: 15, y: 15 }, 100), true);
  assert.strictEqual(undertaker.pilloryCount, 2);
  assert.strictEqual(undertaker.calling, 'Villager', 'Second stocks stint must demote official to Villager');
  assert.strictEqual(undertaker.callingLocked, false);
  assert.strictEqual(undertaker.civicDisqualifiedUntilDay, 22, 'Expected 12-day cooldown (day 10 + 12 = 22)');
  assert(undertaker.psyche < psycheBefore, 'Disgrace must apply psyche hit');
  assert(undertaker.darkUrge > urgeBefore, 'Disgrace must nudge darkUrge/resentment upward');
  assert(logs.some((e) => e.cat === 'crime' && e.msg === 'DISGRACED! Aldric was stripped of their post as Undertaker after repeated stints in the stocks.'), 'Must emit exact DISGRACED! crime Chronicle log');
  assert.strictEqual(Sim.classifyChronicleCategory('DISGRACED! Aldric was stripped of their post as Undertaker after repeated stints in the stocks.'), 'crime');
  assert.strictEqual(world.isCouncilOfficialEligible(undertaker), false, 'Disgraced NPC must be ineligible for Council');
  const newUndertaker = npcs.find((n) => n.id !== undertaker.id && n.calling === 'Gravetender');
  assert(newUndertaker, 'A clean replacement should be promoted into the vacated Undertaker post');
  assert.strictEqual(undertaker.calling, 'Villager', 'Disgraced Aldric must remain Villager');

  // Verify Sim.evaluateCalling refuses civic roles during disqualification cooldown
  world.day = 15;
  undertaker.traits = ['gravekeeper'];
  undertaker.traitSet = { gravekeeper: true };
  assert.notStrictEqual(Sim.evaluateCalling(undertaker, world, npcs), 'Gravetender', 'Disqualified NPC must not re-roll into civic calling');

  // Also test Council seat stripping (Mayor / Reeve)
  world.council = { formed: true, reeveId: 2, wardenId: 0, stewardId: 0 };
  replacement.pilloryCount = 1;
  world.releaseFromPillory(undertaker, 'term_served', npcs, emitLog);
  assert.strictEqual(world.lockInPillory(replacement, 'embezzlement', null, npcs, emitLog, { x: 15, y: 15 }, 100), true);
  assert.strictEqual(world.council.reeveId, 0, 'Disgraced Mayor must be stripped from Council seat');
  assert(logs.some((e) => e.msg.includes('DISGRACED! Bram was stripped of their post as Mayor')));

  // Sim.Save round-trip preserves pilloryCount & civicDisqualifiedUntilDay
  const saved = Sim.Save.serialize(world, npcs, 'v2817_test');
  const loaded = Sim.Save.deserialize(saved);
  const loadedAldric = loaded.npcs.find((n) => n.id === 1);
  assert.strictEqual(loadedAldric.pilloryCount, 2);
  assert.strictEqual(loadedAldric.civicDisqualifiedUntilDay, 22);
});

console.log(`\nALL ${passed}/6 v2.8.17 SANDBOX POLISH TESTS PASSED!`);
