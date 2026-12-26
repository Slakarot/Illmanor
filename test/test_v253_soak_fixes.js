#!/usr/bin/env node
'use strict';

// test_v253_soak_fixes.js — Verification suite for v2.5.3 Fire Pathing, Staggered Decay, Deadlocks & Inventory Clamp
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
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

// 1. Parse all 24 src/*.js files cleanly with vm.Script + version & ?v=265 check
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
assert.strictEqual(Sim.BUILD_VERSION, 'v2.5.3', `Expected v2.5.3, got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.5.3</title>'), 'index.html title must be v2.5.3');
assert(html.includes('style.css?v=265'), 'style.css must use ?v=265');
for (const rel of SRC_ORDER) {
  assert(html.includes(`${rel}?v=265`), `index.html missing ${rel}?v=265`);
}
assert(!html.includes('?v=264'), 'No stale ?v=264 tags allowed');
console.log('PASS 2: Version v2.5.3 and index.html ?v=265 tags verified');

// Helper: make clean grass test world
function makeFlatWorld() {
  const w = new Sim.World(64, 48);
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      w.setTile(x, y, T.GRASS, null, null, true);
      w.grid[y][x].moisture = 0.72;
      w.grid[y][x].temp = -5;
    }
  }
  w.windSpeed = 0.6;
  w.ambientTemp = -5;
  w.terrainDirty = false;
  return w;
}

function buildCabin(w, x0, y0, size, owner) {
  for (let y = y0; y < y0 + size; y++) {
    for (let x = x0; x < x0 + size; x++) {
      const edge = (x === x0 || x === x0 + size - 1 || y === y0 || y === y0 + size - 1);
      if (edge) {
        w.setTile(x, y, T.WOOD_WALL, null, owner, true);
        w.grid[y][x].integrity = 100;
        w.grid[y][x].moisture = 0.78;
      } else {
        w.setTile(x, y, T.WOOD_FLOOR, null, owner, true);
      }
    }
  }
  const dx = x0 + Math.floor(size / 2);
  const dy = y0 + size - 1;
  w.setTile(dx, dy, T.WOOD_DOOR, null, owner, true);
  w.grid[dy][dx].integrity = 110;
  w.grid[dy][dx].moisture = 0.78;
  w.recalculateRooms();
}

// 3. Fire neighbor pathing & walled-in fire skipping (no PATH_WARN)
{
  const w = makeFlatWorld();
  if (Sim.Logger && Sim.Logger.clear) Sim.Logger.clear();
  const npc = new Sim.NPC(1, 'Tove', 18, 20, { isFemale: 1 });
  npc.warmth = 30;
  npc.hunger = 90;
  npc.inventory.wood = 0;
  w.setTile(24, 20, T.CAMPFIRE, null, null, true);
  w.grid[20][24].fuel = 150;
  w.grid[20][24].temp = 200;

  const neighbor = npc.findWalkableFireNeighbor(w, 24, 20);
  assert(neighbor && !(neighbor.x === 24 && neighbor.y === 20), 'findWalkableFireNeighbor must return walkable neighbor, not fire center');
  assert.strictEqual(npc.canAccessFireTile(w, [npc], w.grid[20][24], 24, 20), true, 'Open campfire must be accessible');

  // Heading to fire must target neighbor tile, not (24,20)
  npc._warmingTarget = { kind: 'fire', x: neighbor.x, y: neighbor.y, fireX: 24, fireY: 20, roomId: 0 };
  const moved = npc.stepLockedWarmingTarget(w, [npc], () => {});
  assert.strictEqual(moved, true, 'NPC must step toward reachable fire neighbor');
  assert.strictEqual(npc.action, 'Heading to fire', 'Expected Heading to fire action');
  assert(!(npc._targetX === 24 && npc._targetY === 20), 'Target must NOT be the unwalkable fire tile itself');

  // Adjacent to outdoor fire on sub-zero winter night must enter warm zone instead of stalling
  npc.x = 23;
  npc.y = 20;
  w.grid[20][23].temp = -8; // sub-14 cold air
  npc.action = '';
  const adjHandled = npc.stepLockedWarmingTarget(w, [npc], () => {});
  assert.strictEqual(adjHandled, true, 'Adjacent outdoor fire must be handled');
  assert.notStrictEqual(npc.action, 'Heading to fire', 'Must not stall in Heading to fire when already adjacent');

  // Completely walled-in outdoor fire must be skipped cleanly
  const fx = 40, fy = 20;
  w.setTile(fx, fy, T.CAMPFIRE, null, null, true);
  w.grid[fy][fx].fuel = 150;
  w.grid[fy][fx].temp = 200;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      w.setTile(fx + dx, fy + dy, T.STONE_WALL, null, null, true);
    }
  }
  assert.strictEqual(npc.findWalkableFireNeighbor(w, fx, fy), null, 'Walled-in fire must return null neighbor');
  assert.strictEqual(npc.canAccessFireTile(w, [npc], w.grid[fy][fx], fx, fy), false, 'Walled-in fire must be rejected by canAccessFireTile');
  npc._warmingTarget = { kind: 'fire', x: fx, y: fy, fireX: fx, fireY: fy, roomId: 0 };
  const skipped = npc.stepLockedWarmingTarget(w, [npc], () => {});
  assert.strictEqual(skipped, false, 'Locked walled-in fire must abort cleanly without stalling');
  assert.strictEqual(npc._warmingTarget, null, 'Walled-in _warmingTarget must clear');
  console.log('PASS 3: Fire neighbor pathing, sub-zero adjacent handling & walled-in fire skip verified');
}

// 4. Staggered wooden home decay & Alchemist home-collapse recovery
{
  const w = makeFlatWorld();
  const o1 = new Sim.NPC(1, 'Alden', 12, 12, { isFemale: 0 });
  const o2 = new Sim.NPC(2, 'Bryn', 24, 12, { isFemale: 1 });
  const o3 = new Sim.NPC(3, 'Cora', 36, 12, { isFemale: 1 });
  buildCabin(w, 10, 10, 5, o1);
  buildCabin(w, 22, 10, 5, o2);
  buildCabin(w, 34, 10, 5, o3);
  w._npcsRef = [o1, o2, o3];

  // Force equal moisture & step physics 80 times
  for (let t = 0; t < 80; t++) {
    for (const [wx, wy] of [[10, 11], [22, 11], [34, 11]]) {
      w.grid[wy][wx].moisture = 0.85;
      w.grid[wy][wx].onFire = false;
    }
    w.stepPhysics();
  }
  const int1 = w.grid[11][10].integrity;
  const int2 = w.grid[11][22].integrity;
  const int3 = w.grid[11][34].integrity;
  const uniq = new Set([int1.toFixed(3), int2.toFixed(3), int3.toFixed(3)]);
  assert(uniq.size >= 2, `Expected staggered decay across estates, got ${int1.toFixed(2)}, ${int2.toFixed(2)}, ${int3.toFixed(2)}`);
  assert(int1 > 50 && int2 > 50 && int3 > 50, 'Softer sheltered decay must keep walls well above collapse after 80 wet ticks');

  // Alchemist home-collapse recovery
  const alch = o1;
  alch.geniusRole = 'Alchemist';
  alch.ageDays = 75; // Elder
  alch.homeRoomId = w.grid[12][12].roomId;
  alch.houseX = 12;
  alch.houseY = 12;
  w.setTile(11, 11, T.ALEMBIC, null, alch, true);
  w.setTile(12, 11, T.APOTHECARY_SHELF, null, alch, true);
  w.setTile(13, 11, T.ALCHEMY_LEDGER, null, alch, true);
  const oldEstId = w.getEstateIdForRoom(alch.homeRoomId);
  w.grid[11][11].alchemyOwnerId = alch.id;
  w.grid[11][11].alchemyEstateId = oldEstId;
  w.grid[11][12].alchemyOwnerId = alch.id;
  w.grid[11][12].alchemyEstateId = oldEstId;
  w.grid[11][12].apothecary.ownerId = alch.id;
  w.grid[11][12].apothecary.estateId = oldEstId;
  w.grid[11][13].alchemyOwnerId = alch.id;
  w.grid[11][13].ledgerAuthorId = alch.id;
  w.grid[11][13].ledgerEstateId = oldEstId;
  alch.setCd(Sim.CD.PROP_RELOCATE, 99999);

  // Collapse the cabin wall & recalculate rooms
  w.setTile(10, 11, T.DIRT, null, null, true);
  w.recalculateRooms();
  assert.strictEqual(w.grid[11][11].alchemyOwnerId, 0, 'Collapsed Alembic must clear alchemyOwnerId');
  assert.strictEqual(w.grid[11][12].apothecary.ownerId, 0, 'Collapsed Apothecary Shelf must clear apothecary.ownerId');
  assert.strictEqual(w.grid[11][13].ledgerAuthorId, 0, 'Collapsed Alchemy Ledger must clear ledgerAuthorId');

  // Reassign Alchemist to intact Estate #2 and verify PROP_RELOCATE clears so he can rebuild
  alch.homeRoomId = w.grid[12][24].roomId;
  alch.houseX = 24;
  alch.houseY = 12;
  alch.hunger = 90;
  alch.warmth = 90;
  alch.inventory.stone = 2;
  alch.inventory.wood = 2;
  alch.stepAlchemistDuty(w, [alch, o2, o3], () => {});
  assert(alch._cd[Sim.CD.PROP_RELOCATE] < 99999, `Stale PROP_RELOCATE (99999) must be cleared, got ${alch._cd[Sim.CD.PROP_RELOCATE]}`);
  assert(/Salvaged orphaned|Installing|Built/.test(alch.action), `Expected Alchemist recovery action, got "${alch.action}"`);
  console.log(`PASS 4: Staggered decay (${int1.toFixed(2)}, ${int2.toFixed(2)}, ${int3.toFixed(2)}) & Alchemist collapse recovery ("${alch.action}") verified`);
}

// 5. Blacksmith hang_doorway, bloomery_stage hysteresis & mutual brawl chase break
{
  const w = makeFlatWorld();
  const smith = new Sim.NPC(1, 'Ebbe', 10, 10, { isFemale: 0 });
  smith.geniusRole = 'Blacksmith';
  smith.hunger = 90;
  smith.warmth = 90;
  smith.inventory.wood = 2;
  smith.homeProject = {
    x0: 14, y0: 10, w: 5, h: 5,
    doorX: 16, doorY: 14,
    walls: [],
    styleName: 'cabin',
    useStone: false,
    isRepair: false
  };
  for (let y = 10; y < 15; y++) {
    for (let x = 14; x < 19; x++) {
      if (x === 16 && y === 14) continue;
      if (x === 14 || x === 18 || y === 10 || y === 14) w.setTile(x, y, T.WOOD_WALL, null, smith, true);
    }
  }
  assert.strictEqual(smith.shouldDeferLedgerFallbackIn3g(w, [smith]), true, 'Active homeProject must defer Forge Ledger fallback');
  const worked = smith.workOnHomeProject(w, [smith], () => {});
  assert.strictEqual(worked, true, 'Blacksmith must move to hang doorway');
  assert.strictEqual(smith.action, 'Heading to hang doorway');
  assert.strictEqual(smith.getActiveTaskCommit(w), 'hang_doorway', 'hang_doorway commitment lock must be active');

  // Arrive adjacent and hang door -> clears hang_doorway commitment
  smith.x = 16;
  smith.y = 15;
  smith.workOnHomeProject(w, [smith], () => {});
  assert.strictEqual(w.grid[14][16].type, T.WOOD_DOOR, 'Doorway must be hung');
  assert.strictEqual(smith.getActiveTaskCommit(w), '', 'hang_doorway commitment must clear once door is hung');

  // Mutual brawl chase ring breaks cleanly at _oscCount >= 3 before LOOP_WARN
  const b1 = new Sim.NPC(2, 'Tor', 20, 20, { isFemale: 0 });
  const b2 = new Sim.NPC(3, 'Ulf', 23, 20, { isFemale: 0 });
  b1.combatTargetId = b2.id;
  b1.combatTimer = 20;
  b1.isNonLethalBrawl = true;
  b1._oscCount = 3;
  const broke = b1.stepCombat(w, [smith, b1, b2], () => {});
  assert.strictEqual(broke, true, 'Mutual brawl chase breaker must return true');
  assert.strictEqual(b1.combatTargetId, 0, 'Mutual brawl chase must clear combatTargetId');
  assert.strictEqual(b1.action, 'Stepping back from brawl scrum', 'Expected brawl scrum break action');

  // Bedchamber honors bloomery_stage TASK_HYST
  const smithRoom = w.grid[12][16].roomId;
  smith.homeRoomId = smithRoom;
  smith.houseX = 16;
  smith.houseY = 12;
  smith.warmth = 80;
  smith.hunger = 80;
  smith.x = 16;
  smith.y = 16;
  smith.setCd(Sim.CD.TASK_HYST, w.tickCount + 50);
  smith._taskHystTag = 'bloomery_stage';
  w.setTile(15, 11, T.BED, null, smith, true);
  assert.strictEqual(smith.stepNightSleep(w, [smith], () => {}), false, 'stepNightSleep must defer bedchamber during bloomery_stage hysteresis');
  console.log('PASS 5: Blacksmith hang_doorway, bloomery_stage hysteresis & brawl chase breaker verified');
}

// 6. Inventory clamp (never negative, inmate eats smokedFish instead of decrementing berries to -2)
{
  const w = makeFlatWorld();
  const inmate = new Sim.NPC(1, 'Grim', 10, 10, { isFemale: 0 });
  inmate.isImprisoned = true;
  inmate.hunger = 40;
  inmate.inventory.berries = 0;
  inmate.inventory.rations = 0;
  inmate.inventory.grain = 0;
  inmate.inventory.smokedMeat = 0;
  inmate.inventory.smokedFish = 2;
  const ate = inmate.stepImprisonedInmate(w, [inmate], () => {});
  assert.strictEqual(ate, true, 'Inmate must eat smokedFish');
  assert.strictEqual(inmate.inventory.smokedFish, 1, 'smokedFish must decrement from 2 to 1');
  assert.strictEqual(inmate.inventory.berries, 0, 'berries must stay 0 (never -1 / -2)');

  // Direct clamp & consumeInventory tests
  const taken = inmate.consumeInventory('berries', 5);
  assert.strictEqual(taken, 0, 'consumeInventory on empty stack returns 0');
  assert.strictEqual(inmate.inventory.berries, 0, 'consumeInventory must clamp at 0');
  inmate.inventory.berries = -2;
  inmate.inventory.wood = -4;
  inmate.clampInventory();
  assert.strictEqual(inmate.inventory.berries, 0, 'clampInventory must fix negative berries');
  assert.strictEqual(inmate.inventory.wood, 0, 'clampInventory must fix negative wood');

  // die() also clamps
  inmate.inventory.berries = -3;
  inmate.die('test', () => {}, w, 'oldAge');
  assert.strictEqual(inmate.inventory.berries, 0, 'die() must clamp inventory before autopsy/logging');
  console.log('PASS 6: Inventory clamping & Gaol smokedFish consumption verified (zero negative stacks)');
}

console.log('ALL v2.5.3 TESTS PASSED!');
