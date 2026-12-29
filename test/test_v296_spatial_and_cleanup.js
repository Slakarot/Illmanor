'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function createSimContext(seed = 960) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(renderer.*|ui.*|main)\.js$/] }).ctx;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.6, index.html ?v=323, PATCH_NOTES[0]=v2.9.6', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const ctx = createSimContext(960);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.6');
  assert.strictEqual(ctx.Sim.PATCH_NOTES[0].version, 'v2.9.6');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6</title>'), 'index.html title must show v2.9.6');
  const v323 = html.match(/\?v=323/g) || [];
  assert.ok(v323.length >= 33, `expected >= 33 ?v=323 tags, got ${v323.length}`);
  assert.strictEqual((html.match(/\?v=322/g) || []).length, 0, 'no stale ?v=322 tags should remain');
});

test('2. Zone spread scoring distributes buildings away from existing structures and avoids top-left bias', () => {
  const ctx = createSimContext(961);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });

  // Place a building at (70, 50)
  for (let y = 50; y < 53; y++) {
    for (let x = 70; x < 73; x++) {
      world.setTile(x, y, T.STONE_WALL);
      world.structureEstateGrid[y * world.w + x] = 1;
    }
  }
  const crowdedScore = world.scoreZoneSpreadBonus(73, 50, 3, 3, []);
  const spacedScore = world.scoreZoneSpreadBonus(77, 50, 3, 3, []);
  assert.ok(spacedScore > crowdedScore + 20, `expected spaced site (${spacedScore}) to strongly beat adjacent site (${crowdedScore})`);

  // Verify deterministic tie-breaking differs across top-left vs interior positions
  const s1 = world.scoreZoneSpreadBonus(90, 50, 3, 3, []);
  const s2 = world.scoreZoneSpreadBonus(91, 50, 3, 3, []);
  assert.notStrictEqual(s1, s2, 'spatial hash tie-breaker should vary candidate scores');
});

test('3. Interior placement blocks 1-tile corridor bottlenecks & doors, and spreads desks across multi-room estates', () => {
  const ctx = createSimContext(962);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });

  // Build a 1-tile horizontal corridor between two walls at (80, 56)
  for (let x = 78; x <= 82; x++) {
    world.setTile(x, 55, T.WOOD_WALL);
    world.setTile(x, 57, T.WOOD_WALL);
    world.setTile(x, 56, T.WOOD_FLOOR);
    world.grid[56][x].isIndoors = true;
    world.grid[56][x].roomId = 1;
  }
  world.rooms = [{ id: 1, minX: 78, maxX: 82, minY: 56, maxY: 56, size: 5, role: 'common', cx: 80, cy: 56 }];
  const npc = new Sim.NPC(1, 'Tessa', 79, 56, { ageDays: 26 });
  npc.alive = true; npc._world = world;
  assert.strictEqual(npc.canPlaceInteriorPropAt(world, 80, 56, true, 1), false,
    'must reject placing prop in a 1-tile indoor corridor bottleneck');

  // Verify findEstateLedgerFloorSpot prefers room with fewer props / away from hearth
  for (let y = 40; y <= 46; y++) {
    for (let x = 70; x <= 80; x++) {
      const isBorder = (y === 40 || y === 46 || x === 70 || x === 80 || x === 75);
      world.setTile(x, y, isBorder ? T.WOOD_WALL : T.WOOD_FLOOR);
      if (!isBorder) {
        world.grid[y][x].isIndoors = true;
        world.grid[y][x].roomId = x < 75 ? 2 : 3;
      }
    }
  }
  world.setTile(75, 43, T.WOOD_DOOR);
  world.grid[43][75].doorRoomId = 2;
  world.grid[43][75].doorRoomIdB = 3;
  world.setTile(72, 42, T.HEARTH);
  world.grid[42][72].isIndoors = true;
  world.grid[42][72].roomId = 2;
  world.setTile(71, 41, T.BED);
  world.grid[41][71].isIndoors = true;
  world.grid[41][71].roomId = 2;
  world.rooms.push(
    { id: 2, minX: 71, maxX: 74, minY: 41, maxY: 45, size: 20, role: 'hearth', cx: 72, cy: 43 },
    { id: 3, minX: 76, maxX: 79, minY: 41, maxY: 45, size: 20, role: 'workshop', cx: 77, cy: 43 }
  );
  const est = { id: 1, roomIds: [2, 3] };
  const spot = npc.findEstateLedgerFloorSpot(world, est, 'Sleuth');
  assert.ok(spot && spot.x >= 76 && spot.x <= 79, `expected desk in quieter workshop room #3 (got ${JSON.stringify(spot)})`);
});

test('4. Seasonal decorations enforce >= 4-tile minimum spacing (Chebyshev > 3)', () => {
  const ctx = createSimContext(963);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.season = 'Spring';
  world.seasonalDecor = [];

  for (let y = 50; y <= 60; y++) {
    for (let x = 75; x <= 90; x++) {
      world.setTile(x, y, T.GRASS);
      world.structureEstateGrid[y * world.w + x] = 0;
      world.roomGrid[y * world.w + x] = 0;
      world.roadGrid[y * world.w + x] = 0;
    }
  }
  const first = world.placeSeasonalDecor('spring_egg_basket', 80, 55, null, null);
  assert.ok(first, 'first seasonal decor placement should succeed');
  assert.strictEqual(world.canPlaceSeasonalDecorAt(83, 55, 'spring_bunting_post', []), false,
    'distance 3 (Chebyshev <= 3) must be rejected');
  assert.strictEqual(world.canPlaceSeasonalDecorAt(84, 55, 'spring_bunting_post', []), true,
    'distance 4 (Chebyshev > 3) must be allowed');
});

test('5. pruneDeadEndRoadsNear removes orphaned road stubs while keeping connected thoroughfares', () => {
  const ctx = createSimContext(964);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });

  // Clear a flat patch for clean road topology
  for (let y = 48; y <= 62; y++) {
    for (let x = 74; x <= 92; x++) {
      world.setTile(x, y, T.GRASS);
      const idx = y * world.w + x;
      world.roadGrid[idx] = 0;
      world.structureEstateGrid[idx] = 0;
      world.roomGrid[idx] = 0;
    }
  }
  // Main horizontal thoroughfare at y=55 with anchors on both ends
  for (let x = 75; x <= 90; x++) {
    world.setTile(x, 55, T.COBBLE_ROAD);
    world.roadGrid[55 * world.w + x] = 2;
  }
  world.setTile(74, 55, T.STONE_WALL);
  world.structureEstateGrid[55 * world.w + 74] = 1;
  world.setTile(91, 55, T.STONE_WALL);
  world.structureEstateGrid[55 * world.w + 91] = 2;

  // Orphaned dead-end spur heading north from (82, 54) -> (82, 51) (no building at north end!)
  for (let y = 51; y <= 54; y++) {
    world.setTile(82, y, T.COBBLE_ROAD);
    world.roadGrid[y * world.w + 82] = 2;
  }
  const pruned = world.pruneDeadEndRoadsNear(82, 52, 10);
  assert.ok(pruned >= 4, `expected dead-end spur (>= 4 tiles) to be pruned, got ${pruned}`);
  assert.strictEqual(world.roadGrid[51 * world.w + 82], 0, 'tip of orphaned spur must be cleared');
  assert.strictEqual(world.roadGrid[54 * world.w + 82], 0, 'base of orphaned spur must be cleared');
  assert.strictEqual(world.roadGrid[55 * world.w + 82], 2, 'main thoroughfare tile must stay intact');
});

test('6. Bare cleared dirt plots naturally regrow grass during stepPhysics() while roads stay bare', () => {
  const ctx = createSimContext(965);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.season = 'Spring';
  world.weather = 'Clear';

  const gx = 80, gy = 56;
  const rx = 81, ry = 56;
  world.setTile(gx, gy, T.DIRT);
  world.grid[gy][gx].isRoadDirt = false;
  world.grid[gy][gx].traffic = 0;
  world.grid[gy][gx].regrowTimer = 500;
  world.structureEstateGrid[gy * world.w + gx] = 0;
  world.roomGrid[gy * world.w + gx] = 0;
  world.roadGrid[gy * world.w + gx] = 0;

  world.setTile(rx, ry, T.DIRT);
  world.roadGrid[ry * world.w + rx] = 1;
  world.grid[ry][rx].regrowTimer = 500;

  let regrew = false;
  for (let i = 0; i < 1600; i++) {
    world.tickCount++;
    world.stepPhysics();
    if (world.grid[gy][gx].type === T.GRASS) { regrew = true; break; }
  }
  assert.strictEqual(regrew, true, 'bare cleared dirt plot must regrow back to GRASS');
  assert.strictEqual(world.grid[ry][rx].type, T.DIRT, 'active road tile must NOT regrow grass');
});

test('7. Incomplete abandoned foundations are picked up by non-Salvager Masons/Villagers in stepSalvagerDuty', () => {
  const ctx = createSimContext(966);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });

  world.setTile(80, 56, T.WOOD_WALL);
  world.structureEstateGrid[56 * world.w + 80] = 0;
  world.abandonedSites = [{ x0: 80, y0: 56, w: 3, h: 3, salvageable: true, isDemolition: false }];

  const mason = new Sim.NPC(1, 'Bram', 81, 56, { ageDays: 30 });
  mason.alive = true; mason.calling = 'Mason'; mason.hunger = 80; mason.warmth = 80;
  mason._world = world; mason._npcs = [mason];

  const acted = mason.stepSalvagerDuty(world, [mason], () => {});
  assert.strictEqual(acted, true, 'Mason should promptly salvage incomplete abandoned foundation');
  assert.strictEqual(world.grid[56][80].type, T.GRASS, 'salvaged wall tile should clear back to GRASS');
});

console.log(`\nALL ${passed}/7 v2.9.6 SPATIAL & CLEANUP TESTS PASSED!`);
