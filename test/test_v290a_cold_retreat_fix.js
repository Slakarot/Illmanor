'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v290a_cold_retreat_fix.js — Verification suite for v2.9.0a (?v=309):
//   1. All 25 src/*.js parse cleanly via vm.Script; BUILD_VERSION === 'v2.9.0a'; index.html ?v=309
//   2. Scenario A (Ariel's autopsy): Sheriff with wood=2, warmth=15, unlit home hearth 12 tiles away
//      during a freezing Council By-Election stays out of Moot summons, locks home_hearth, walks in, and lights it!
//   3. Scenario B (wt.kind === 'indoor' handoff): Arriving/heading into an unlit room with wood=2
//      pivots cleanly to lighting the hearth instead of setting UNHEATED_HOME and abandoning shelter.
//   4. Scenario C: At warmth=16 with wood=2 outdoors and only a 30-tile-distant warm room, NPC does NOT
//      march 30 tiles; findWarmIndoorRetreatTile rejects unlit non-home rooms when warmth < 35.

const loadSim = require('./load_sim');
const ROOT = loadSim.ROOT;
const SRC_ORDER = loadSim.getScriptOrder();

function createSimContext(seed = 401) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(renderer.*|ui.*|main)\.js$/] }).ctx;
}

function clearFlatPatch(world, x0, y0, x1, y1) {
  const T = world._T;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false; t.roomId = 0; t.onFire = false; t.temp = -12;
    }
  }
}

function buildCabin(world, x0, y0, w, h, hearthFuel = 0, hearthTemp = -10) {
  const T = world._T;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tx = x0 + dx, ty = y0 + dy;
      const onEdge = (dx === 0 || dx === w - 1 || dy === 0 || dy === h - 1);
      if (dx === (w >> 1) && dy === h - 1) world.setTile(tx, ty, T.WOOD_DOOR);
      else if (onEdge) world.setTile(tx, ty, T.WOOD_WALL);
      else world.setTile(tx, ty, T.WOOD_FLOOR);
    }
  }
  const hx = x0 + (w >> 1), hy = y0 + 1;
  world.setTile(hx, hy, T.HEARTH);
  world.grid[hy][hx].fuel = hearthFuel;
  world.grid[hy][hx].temp = hearthTemp;
  world.recalculateRooms();
  const rmId = world.grid[y0 + 2][x0 + (w >> 1)].roomId;
  return { rmId, hx, hy, doorX: x0 + (w >> 1), doorY: y0 + h - 1, standX: x0 + (w >> 1), standY: y0 + 2 };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 25 src/*.js parse cleanly, BUILD_VERSION=v2.9.0a, index.html ?v=309', () => {
  for (const rel of SRC_ORDER) {
    new vm.Script(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { filename: rel });
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.9.0a</title>'), 'index.html title should be v2.9.0a');
  const v309Matches = html.match(/\?v=309/g) || [];
  assert.strictEqual(v309Matches.length, 26, `Expected 26 ?v=309 tags, got ${v309Matches.length}`);
  assert(!html.includes('?v=308'), 'index.html should not retain stale ?v=308 tags');
  const ctx = createSimContext(401);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.0a');
});

test('2. Scenario A (Ariel autopsy): Moot summons yields to freezing cold; Sheriff lights unlit home hearth 12 tiles away', () => {
  const ctx = createSimContext(402);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(56, 44);
  world._T = T;
  clearFlatPatch(world, 2, 2, 52, 40);
  world.weather = 'Snow';
  world.ambientTemp = -14;
  world.day = 22;
  world.tickCount = 18490;

  const home = buildCabin(world, 20, 12, 5, 5, 0, -8);
  assert(home.rmId > 0, 'Cabin must enclose into a valid room');

  // Place Ariel 12 tiles south of her unlit home hearth carrying wood: 2
  const ariel = new Sim.NPC(1, 'Ariel', home.standX, home.hy + 12, { ageDays: 28, calling: 'Watchman' });
  ariel.alive = true;
  ariel.homeRoomId = home.rmId;
  ariel.houseX = home.standX;
  ariel.houseY = home.standY;
  ariel.warmth = 15;
  ariel.hunger = 65;
  ariel.inventory.wood = 2;
  ariel.inventory.berries = 2;
  ariel._world = world;
  ariel._npcs = [ariel];
  world._npcsRef = [ariel];
  world.activeVoteSession = { id: 1, kind: 'council_by_election', tallied: false, doorsOpen: true, urnPos: [40, 30], daisPos: [40, 28], eligibleIds: [1] };

  // Moot summons MUST refuse to pull her out in freezing Snow at warmth 15 (and even at warmth 28!)
  ariel.warmth = 28;
  assert.strictEqual(ariel.stepMootHallVoting(world, [ariel]), false, 'Must refuse Moot summons at warmth 28 in Snow');
  assert.strictEqual(ariel._warmthRetreatLock, true, 'Must set _warmthRetreatLock');

  ariel.warmth = 15;
  ariel._warmingTarget = null;
  const acted = ariel.handleWarmthNeed(world, [ariel]);
  assert.strictEqual(acted, true, 'handleWarmthNeed must act');
  assert(ariel._warmingTarget && ariel._warmingTarget.kind === 'home_hearth', `Expected home_hearth lock, got ${JSON.stringify(ariel._warmingTarget)}`);

  // Step her straight into her cabin and verify she lights the hearth using her carried wood!
  let lit = false;
  for (let i = 0; i < 30; i++) {
    ariel.handleWarmthNeed(world, [ariel]);
    if (world.grid[home.hy][home.hx].fuel > 0) { lit = true; break; }
  }
  assert.strictEqual(lit, true, 'Ariel must arrive home and light her unlit hearth');
  assert.strictEqual(ariel.inventory.wood, 1, 'Should consume exactly 1 wood to light hearth');
  assert.strictEqual(world.grid[home.hy][home.hx].temp, 240, 'Lit hearth should reach 240C');
});

test('3. Scenario B: wt.kind="indoor" hands off to lighting unlit hearth when carrying wood', () => {
  const ctx = createSimContext(403);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(48, 40);
  world._T = T;
  clearFlatPatch(world, 2, 2, 44, 36);
  world.weather = 'Snow';
  world.ambientTemp = -10;
  world.tickCount = 5000;

  const home = buildCabin(world, 15, 15, 5, 5, 0, 15);
  const npc = new Sim.NPC(1, 'Bryn', home.standX, home.standY, { ageDays: 25 });
  npc.alive = true;
  npc.homeRoomId = home.rmId;
  npc.houseX = home.standX;
  npc.houseY = home.standY;
  npc.warmth = 22;
  npc._prevWarmth = 24;
  npc.inventory.wood = 2;
  npc._world = world;
  npc._npcs = [npc];
  npc._warmingTarget = { kind: 'indoor', x: home.standX, y: home.standY, fireX: -1, fireY: -1, roomId: home.rmId };

  const acted = npc.stepLockedWarmingTarget(world, [npc]);
  assert.strictEqual(acted, true, 'Must hand off to hearth lighting instead of aborting');
  assert(world.grid[home.hy][home.hx].fuel > 0, 'Hearth must be lit directly');
  assert.strictEqual(npc.inventory.wood, 1, 'Consumed 1 wood');
  assert.strictEqual(npc.onCd(Sim.CD.UNHEATED_HOME, world.tickCount), false, 'Must NOT flag UNHEATED_HOME when wood is available');
});

test('4. Scenario C: Distant warm room skipped for emergency fire at warmth<20; unlit non-home room rejected at warmth<35', () => {
  const ctx = createSimContext(404);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(60, 40);
  world._T = T;
  clearFlatPatch(world, 2, 2, 56, 36);
  world.weather = 'Snow';
  world.ambientTemp = -15;

  // Unlit non-home room with residual warm floor (16C)
  const unlitOther = buildCabin(world, 10, 10, 5, 5, 0, 16);
  world.grid[unlitOther.standY][unlitOther.standX].temp = 16;

  // Distant lit room 30+ tiles away (within 40-tile search cap, > 14 tiles)
  const farLit = buildCabin(world, 36, 10, 5, 5, 200, 240);

  const npc = new Sim.NPC(1, 'Cael', 12, 22, { ageDays: 26 });
  npc.alive = true;
  npc.homeRoomId = 0;
  npc.warmth = 16;
  npc.inventory.wood = 2;
  npc._world = world;
  npc._npcs = [npc];

  // findWarmIndoorRetreatTile must skip the unlit residual-warm room and only return farLit
  const pick = npc.findWarmIndoorRetreatTile(world, [npc]);
  assert(pick && world.grid[pick.y][pick.x].roomId === farLit.rmId, 'Must reject unlit non-home room when warmth < 35');

  // With warmth=16 & wood=2 & farLit > 14 tiles away, handleWarmthNeed must NOT lock wt.kind='indoor' to farLit!
  npc._warmingTarget = null;
  npc.handleWarmthNeed(world, [npc]);
  assert(!npc._warmingTarget || npc._warmingTarget.kind !== 'indoor', 'Must NOT lock a 30-tile indoor march at warmth 16 with wood >= 2');
});

console.log(`\nALL ${passed}/4 v2.9.0a COLD-RETREAT FIX TESTS PASSED!`);
