'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v290b_tavern_and_annex_fixes.js — Verification suite for v2.9.0b (?v=310):
//   1. All 25 src/*.js parse cleanly via vm.Script; BUILD_VERSION === 'v2.9.0b'; index.html ?v=310
//   2. stepLightMaintenance() repairs a worn Tavern WOOD_WALL / WOOD_DOOR (integrity < 74%) instead of skipping it.
//   3. Breached Tavern: world.isBreachedTavernTile() protects remaining walls, trySalvageRuin() refuses to salvage them,
//      and tryBuildCivicTavern() plans an in-place repair preserving STONE_WALL/ASHLAR_WALL, IRON_DOOR, and DICE_TABLE,
//      and seals the breach cleanly without opening a second Tavern elsewhere (also skipping redundant door-hanging when intact).
//   4. Duplicate wing_annex prevention:
//      a) Cloned co-builder homeProject objects (simulating Sim.Save round-trip) clear each other via geometry matching,
//         and stale copy on an already-enclosed annex emits 0 duplicate ESTATE_EXPAND (wing_annex) logs.
//      b) On a 2-room estate, planAnnexWingProject() never selects a wing whose interior overlaps an already-enclosed room.
//   5. Civic timber eave shelter slows rot on civic WOOD_WALL/WOOD_DOOR compared to equivalent residential woodwork.

const loadSim = require('./load_sim');
const ROOT = loadSim.ROOT;
const SRC_ORDER = loadSim.getScriptOrder();

function createSimContext(seed = 505) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(renderer.*|ui.*|main)\.js$/] }).ctx;
}

function clearFlatPatch(world, x0, y0, x1, y1) {
  const T = world._T;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false; t.roomId = 0; t.onFire = false; t.temp = 12; t.moisture = 0.2;
    }
  }
}

function buildTavern(world, x0, y0, w, h, opts = {}) {
  const T = world._T;
  const x1 = x0 + w - 1;
  const y1 = y0 + h - 1;
  const doorX = x0 + Math.floor(w / 2) - 1;
  const doorX2 = doorX + 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const onPerim = (x === x0 || x === x1 || y === y0 || y === y1);
      const isCorner = (x === x0 || x === x1) && (y === y0 || y === y1);
      if (y === y1 && (x === doorX || x === doorX2)) {
        world.setTile(x, y, opts.ironDoors ? T.IRON_DOOR : T.WOOD_DOOR);
      } else if (onPerim) {
        if (y === y0 || isCorner || opts.allStone) world.setTile(x, y, T.STONE_WALL);
        else world.setTile(x, y, T.WOOD_WALL);
      } else {
        world.setTile(x, y, opts.stoneFloor ? T.STONE_FLOOR : T.WOOD_FLOOR);
      }
    }
  }
  world.setTile(x0 + 1, y0 + 1, T.HEARTH);
  world.grid[y0 + 1][x0 + 1].fuel = 150;
  world.grid[y0 + 1][x0 + 1].temp = 180;
  world.setTile(x0 + w - 2, y0 + 1, T.BREWING_VAT);
  world.setTile(x0 + 5, y0 + 1, T.BAR_COUNTER);
  world.setTile(x0 + 1, y0 + 4, T.TAVERN_TABLE);
  if (opts.diceTable) world.setTile(x0 + 3, y0 + 4, T.DICE_TABLE);
  world.recalculateRooms();
  return { x0, y0, w, h, x1, y1, doorX, doorX2, doorY: y1 };
}

function buildRoomBox(world, x0, y0, w, h, doorX, doorY, useStone = false) {
  const T = world._T;
  const wallT = useStone ? T.STONE_WALL : T.WOOD_WALL;
  const floorT = useStone ? T.STONE_FLOOR : T.WOOD_FLOOR;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const onPerim = (x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1);
      if (x === doorX && y === doorY) world.setTile(x, y, T.WOOD_DOOR);
      else if (onPerim) world.setTile(x, y, wallT);
      else world.setTile(x, y, floorT);
    }
  }
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 25 src/*.js parse cleanly, BUILD_VERSION=v2.9.0b, index.html ?v=310', () => {
  for (const rel of SRC_ORDER) {
    new vm.Script(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { filename: rel });
  }
  const ctx = createSimContext(501);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.0b');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('v2.9.0b'), 'index.html title should show v2.9.0b');
  const matches = html.match(/\?v=310/g) || [];
  assert.ok(matches.length >= 26, `expected >= 26 ?v=310 tags in index.html, got ${matches.length}`);
  assert.strictEqual((html.match(/\?v=309/g) || []).length, 0, 'no stale ?v=309 tags should remain');
});

test('2. stepLightMaintenance() repairs worn Tavern WOOD_WALL / WOOD_DOOR instead of skipping it', () => {
  const ctx = createSimContext(502);
  const { Sim } = ctx;
  const world = new Sim.World(112, 68);
  const T = Sim.CONFIG.TILES;
  world._T = T;
  world.day = 5; world.hour = 10; world.tickCount = 500;
  clearFlatPatch(world, 36, 20, 62, 42);
  const tv = buildTavern(world, 40, 24, 12, 8);
  assert.ok(world.tavern && world.tavernEstateId > 0, 'Tavern should be recognized');
  const hist = world.estateHistory[world.tavernEstateId];
  assert.strictEqual(hist.isTavern, true, 'estateHistory should record isTavern=true');

  // Wear down a side WOOD_WALL below 74% integrity
  const wx = tv.x0, wy = tv.y0 + 3;
  world.grid[wy][wx].integrity = Math.floor(T.WOOD_WALL.maxIntegrity * 0.50);

  const npc = new Sim.NPC(1, 'Bram', wx - 1, wy);
  npc.alive = true; npc.hunger = 90; npc.warmth = 90; npc.hp = 100;
  npc.inventory.wood = 2;
  world._npcsRef = [npc];

  const acted = npc.stepLightMaintenance(world, null, false);
  assert.strictEqual(acted, true, 'NPC should perform light maintenance on worn civic tavern wall');
  assert.ok(
    world.grid[wy][wx].integrity > Math.floor(T.WOOD_WALL.maxIntegrity * 0.50),
    `expected tavern wall integrity to increase after maintenance, got ${world.grid[wy][wx].integrity}`
  );

  // Also verify worn WOOD_DOOR is repaired when standing adjacent
  world.grid[tv.doorY][tv.doorX].integrity = Math.floor(T.WOOD_DOOR.maxIntegrity * 0.50);
  npc.x = tv.doorX; npc.y = tv.doorY + 1;
  npc.inventory.wood = 2;
  npc._lightRepairCooldownUntil = 0;
  npc.clearWorkErrand('light_repair');
  const actedDoor = npc.stepLightMaintenance(world, null, false);
  assert.strictEqual(actedDoor, true, 'NPC should repair worn civic tavern door');
  assert.ok(world.grid[tv.doorY][tv.doorX].integrity > Math.floor(T.WOOD_DOOR.maxIntegrity * 0.50));
});

test('3. Breached Tavern: anti-salvage protection & in-place repair preserving STONE_WALL, IRON_DOOR, DICE_TABLE', () => {
  const ctx = createSimContext(503);
  const { Sim } = ctx;
  const world = new Sim.World(112, 68);
  const T = Sim.CONFIG.TILES;
  world._T = T;
  world.day = 8; world.hour = 10; world.tickCount = 800;
  world.tavernCharterPassed = true;
  world.tavernAle = 27;
  clearFlatPatch(world, 34, 18, 66, 44);

  const tv = buildTavern(world, 40, 24, 12, 8, { ironDoors: true, stoneFloor: true, diceTable: true });
  // Upgrade one side wall to STONE_WALL to ensure in-place repair never downgrades it
  world.setTile(tv.x0, tv.y0 + 2, T.STONE_WALL);
  world.recalculateRooms();
  assert.ok(world.tavern && world.tavernEstateId > 0);

  // Breach one side WOOD_WALL -> enclosure collapses -> world.tavern becomes null
  const breachX = tv.x1, breachY = tv.y0 + 3;
  world.setTile(breachX, breachY, T.DIRT);
  world.recalculateRooms();
  assert.strictEqual(world.tavern, null, 'Breached tavern should lose active world.tavern');
  assert.strictEqual(world.isBreachedTavernTile(breachX, breachY, 1), true, 'isBreachedTavernTile must recognize breached tavern shell');
  assert.strictEqual(world.isBreachedTavernTile(tv.x0, tv.y0 + 3, 1), true, 'Surviving tavern wall must be protected');

  // Salvager/builder must refuse to salvage any surviving wall of the breached Tavern
  const salv = new Sim.NPC(1, 'Hakon', tv.x0 - 1, tv.y0 + 3);
  salv.alive = true; salv.hunger = 90; salv.warmth = 90; salv.hp = 100;
  salv.inventory.wood = 2; salv.inventory.stone = 2;
  salv.calling = 'Mason';
  const npcs = [salv];
  world._npcsRef = npcs;
  const salvaged = salv.trySalvageRuin(world, npcs, 'wood', null);
  assert.strictEqual(salvaged, false, 'trySalvageRuin must NOT dismantle surviving breached tavern walls');
  assert.strictEqual(world.grid[tv.y0 + 3][tv.x0].type, T.WOOD_WALL, 'Tavern side wall must remain intact');

  // Builder calls tryBuildCivicTavern() -> plans in-place repair at EXACT original (x0, y0, w, h)
  salv.x = breachX + 1; salv.y = breachY;
  salv.inventory.wood = 3;
  const r1 = salv.tryBuildCivicTavern(world, npcs, null);
  assert.strictEqual(r1, true, 'tryBuildCivicTavern should start repairing the breached tavern');
  assert.ok(world.tavernProject && world.tavernProject.isRepair === true, 'tavernProject should be marked isRepair');
  assert.strictEqual(world.tavernProject.x0, tv.x0);
  assert.strictEqual(world.tavernProject.y0, tv.y0);
  assert.strictEqual(world.tavernProject.w, tv.w);
  assert.strictEqual(world.tavernProject.h, tv.h);

  // r1 seals the breach (which immediately re-encloses the tavern via setTile -> recalculateRooms)!
  // r2 sees world.tavern restored, clears tavernProject, and emits civic_tavern_repaired.
  salv.moveCooldown = 0;
  salv.inventory.wood = 2;
  salv.tryBuildCivicTavern(world, npcs, null);
  assert.strictEqual(world.grid[breachY][breachX].type, T.WOOD_WALL, 'Breach should be re-sealed');
  assert.strictEqual(world.grid[tv.y0 + 2][tv.x0].type, T.STONE_WALL, 'Upgraded STONE_WALL must NOT be downgraded');
  assert.strictEqual(world.grid[tv.doorY][tv.doorX].type, T.IRON_DOOR, 'IRON_DOOR must NOT be downgraded');
  assert.strictEqual(world.grid[tv.doorY][tv.doorX2].type, T.IRON_DOOR, 'Second IRON_DOOR must NOT be downgraded');
  assert.strictEqual(world.grid[tv.y0 + 4][tv.x0 + 3].type, T.DICE_TABLE, 'DICE_TABLE must be preserved');
  assert.strictEqual(world.grid[tv.y0 + 2][tv.x0 + 2].type, T.STONE_FLOOR, 'STONE_FLOOR must be preserved');
  assert.ok(world.tavern && world.tavernEstateId > 0, 'Tavern must be restored after repair');
  assert.strictEqual(world.tavernProject, null, 'tavernProject should clear on completion');
  assert.strictEqual(world.tavernAle, 27, 'Existing ale reserve should not be reset on repair');
});

test('4. Duplicate wing_annex prevention: cloned co-builder projects + idempotent completion + overlap rejection', () => {
  const ctx = createSimContext(504);
  const { Sim } = ctx;
  const world = new Sim.World(112, 68);
  const T = Sim.CONFIG.TILES;
  world._T = T;
  world.day = 12; world.hour = 10; world.tickCount = 53904;
  clearFlatPatch(world, 38, 8, 66, 30);

  // Real annex flow: base room (49,12,5,5) north door (51,12), annex (49,16,5,5) sharing SOLID wall y=16 until Step 3 hangs door (51,16)!
  clearFlatPatch(world, 38, 8, 66, 30);
  buildRoomBox(world, 49, 12, 5, 5, 51, 12, true);
  buildRoomBox(world, 49, 16, 5, 5, -1, -1, true);
  // Leave one exterior wall open so Dagmar lays it on Tick 1, then hangs the shared partition door (51,16) on Tick 2
  world.setTile(53, 18, T.DIRT);
  world.recalculateRooms();
  const baseRoomId = world.grid[14][51].roomId;
  assert.ok(baseRoomId > 0, 'Base room must be enclosed');

  const dagmar = new Sim.NPC(1, 'Dagmar', 54, 18);
  const talia = new Sim.NPC(2, 'Talia', 54, 19);
  for (const n of [dagmar, talia]) {
    n.alive = true; n.hunger = 90; n.warmth = 90; n.hp = 100;
    n.homeRoomId = baseRoomId;
    n.houseX = 51; n.houseY = 14;
    n.inventory.stone = 2; n.inventory.wood = 2;
  }
  const npcs = [dagmar, talia];
  world._npcsRef = npcs;

  const projOrig = {
    x0: 49, y0: 16, w: 5, h: 5, doorX: 51, doorY: 16,
    useStone: true, styleName: 'Stone Pantry Annex',
    isAnnex: true, wingRole: 'larder',
    baseEstateId: world.getEstateIdForRoom(baseRoomId),
    parentRoomX: 50, parentRoomY: 13,
    ticksSpent: 10, lastProgressTick: world.tickCount
  };
  // Simulate Sim.Save round-trip splitting object identity between Dagmar and Talia!
  dagmar.homeProject = projOrig;
  talia.homeProject = JSON.parse(JSON.stringify(projOrig));
  assert.notStrictEqual(dagmar.homeProject, talia.homeProject, 'Projects must be distinct object instances');

  Sim.Logger.reset(world);
  // Tick 1: Dagmar lays the final wall at (53,18) -> Step 2 (wall placed)
  assert.strictEqual(dagmar.workOnHomeProject(world, npcs, null), true);
  assert.strictEqual(world.grid[18][53].type, T.STONE_WALL);
  // Tick 2: Dagmar steps adjacent to the shared partition wall (51,16) and hangs the interior door!
  dagmar.x = 51; dagmar.y = 17; dagmar.moveCooldown = 0;
  world.tickCount += 1;
  assert.strictEqual(dagmar.workOnHomeProject(world, npcs, null), true);
  assert.strictEqual(world.grid[16][51].type, T.WOOD_DOOR, 'Shared partition door should be hung');
  assert.strictEqual(dagmar.homeProject, null, 'Dagmar project should clear');
  assert.strictEqual(talia.homeProject, null, 'Talia cloned project must be cleared by geometry match!');

  const expands1 = Sim.Logger.entries.slice(0, Sim.Logger.count).filter((e) => e.cat === 'ESTATE_EXPAND' && e.data && e.data.subtype === 'wing_annex');
  assert.strictEqual(expands1.length, 1, `Expected 1 wing_annex log from Dagmar, got ${expands1.length}`);

  // Even if Talia somehow still held a stale copy on an already-enclosed annex, ZERO duplicate logs may emit!
  talia.homeProject = JSON.parse(JSON.stringify(projOrig));
  world.tickCount = 54139;
  assert.strictEqual(talia.workOnHomeProject(world, npcs, null), true);
  assert.strictEqual(talia.homeProject, null, 'Stale annex copy should clear silently');
  const expands2 = Sim.Logger.entries.slice(0, Sim.Logger.count).filter((e) => e.cat === 'ESTATE_EXPAND' && e.data && e.data.subtype === 'wing_annex');
  assert.strictEqual(expands2.length, 1, `Expected NO duplicate wing_annex log from stale copy, got ${expands2.length}`);

  // Verify planAnnexWingProject() never overlaps an existing enclosed room on the same estate
  talia.calling = 'Provisioner';
  talia.inventory.stone = 5;
  talia.inventory.wood = 5;
  talia.annexCooldown = 0;
  const planned = talia.planAnnexWingProject(world, npcs, null);
  if (planned && talia.homeProject) {
    const p = talia.homeProject;
    for (let iy = p.y0 + 1; iy < p.y0 + p.h - 1; iy++) {
      for (let ix = p.x0 + 1; ix < p.x0 + p.w - 1; ix++) {
        assert.strictEqual(world.grid[iy][ix].isIndoors, false, `Planned annex interior (${ix},${iy}) must NOT overlap an indoor room!`);
      }
    }
  }
});

test('5. Civic timber eave shelter slows rot rate compared to residential wall', () => {
  const ctx = createSimContext(505);
  const { Sim } = ctx;
  const world = new Sim.World(112, 68);
  const T = Sim.CONFIG.TILES;
  world._T = T;
  world.windSpeed = 1.3;
  world.weather = 'Rain';
  world.ambientTemp = 10;
  clearFlatPatch(world, 20, 15, 70, 40);

  const tv = buildTavern(world, 24, 20, 12, 8);
  buildRoomBox(world, 48, 20, 5, 5, 50, 24, false);
  world.recalculateRooms();

  const civicWall = world.grid[tv.y0 + 3][tv.x0];
  const resWall = world.grid[22][48];
  civicWall.integrity = 100;
  resWall.integrity = 100;
  civicWall.moisture = 0.85;
  resWall.moisture = 0.85;

  // Step physics directly with zero ambient drying bias by setting moisture high
  world.stepPhysics(1);
  const civicLoss = 100 - civicWall.integrity;
  const resLoss = 100 - resWall.integrity;
  assert.ok(civicLoss > 0 && resLoss > 0, 'Both walls should experience positive weather rot');
  assert.ok(civicLoss < resLoss * 0.85, `Expected civic wall rot (${civicLoss.toFixed(5)}) to be slower than residential (${resLoss.toFixed(5)})`);
});

console.log(`\nALL ${passed}/5 v2.9.0b TESTS PASSED`);
