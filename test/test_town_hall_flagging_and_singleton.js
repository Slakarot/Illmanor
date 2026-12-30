#!/usr/bin/env node
'use strict';

// Verification suite for Town Hall Floor-Flagging Stall & Stale Re-Staking fix
// Usage: node test/test_town_hall_flagging_and_singleton.js

const assert = require('assert');
const loadSim = require('./load_sim');

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

function clearRect(world, T, x0, y0, w, h) {
  for (let y = y0 - 2; y < y0 + h + 4; y++) {
    for (let x = x0 - 2; x < x0 + w + 2; x++) {
      if (world.inBounds(x, y)) world.setTile(x, y, T.GRASS);
    }
  }
}

function makeMootSite(x0, y0, w = 11, h = 7) {
  const cx = x0 + Math.floor(w / 2);
  const doorY = y0 + h - 1;
  const benches = [];
  for (let ry = y0 + 2; ry <= y0 + 4; ry++) benches.push([x0 + 2, ry], [x0 + 3, ry], [x0 + 7, ry], [x0 + 8, ry]);
  return {
    x0, y0, w, h, doorX: cx, doorX2: cx, doorY, doors: [[cx, doorY]],
    stoopX: cx, stoopY: doorY + 1,
    forecourt: { minX: cx - 2, maxX: cx + 2, minY: doorY + 1, maxY: doorY + 2 },
    daisX: cx, daisY: y0 + 1, urnX: cx, urnY: y0 + 3,
    braziers: [[x0 + 1, y0 + 1], [x0 + w - 2, y0 + 1]],
    outerBraziers: [[cx - 2, doorY + 2], [cx + 2, doorY + 2]],
    benches, carpet: [[cx, y0 + 2], [cx, y0 + 4], [cx, y0 + 5]],
    stakedTick: 0, lastProgressTick: 0, unreachFails: 0, ticksSpent: 0
  };
}

test('1. Town Hall completes cleanly with pre-existing fixtures, doorway, and prop inside interior (no flagging deadlock)', () => {
  const { Sim } = loadSim.createSimContext(1101, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const x0 = world.spawnAnchorX - 5;
  const y0 = world.spawnAnchorY - 3;
  clearRect(world, T, x0, y0, 11, 7);
  const mp = makeMootSite(x0, y0, 11, 7);
  world.mootHallProject = mp;
  world.day = 5;

  // Pre-populate walls + all interior stone/fixtures except 1 dirt tile, plus an interior player prop on a bare tile
  for (let y = y0; y < y0 + 7; y++) {
    for (let x = x0; x < x0 + 11; x++) {
      const edge = (x === x0 || x === x0 + 10 || y === y0 || y === y0 + 6);
      if (edge) {
        if (!(x === mp.doorX && y === mp.doorY)) world.setTile(x, y, T.STONE_WALL);
      } else {
        world.setTile(x, y, T.STONE_FLOOR);
      }
    }
  }
  world.setTile(mp.daisX, mp.daisY, T.COUNCIL_DAIS);
  world.setTile(mp.urnX, mp.urnY, T.BALLOT_URN);
  for (const [bx, by] of mp.braziers) world.setTile(bx, by, T.STONE_BRAZIER);
  for (const [px, py] of mp.benches) world.setTile(px, py, T.MOOT_BENCH);
  for (const [rx, ry] of mp.carpet) world.setTile(rx, ry, T.HALL_CARPET);
  // Put a player-placed decor prop on an interior floor tile so old flagging logic would deadlock on it!
  world.setTile(x0 + 1, y0 + 3, T.DIRT);
  world.grid[y0 + 3][x0 + 1].playerPropId = 777;
  // Leave one real unflagged tile
  world.setTile(x0 + 1, y0 + 4, T.DIRT);

  const mason = new Sim.NPC(1, 'Alden', mp.doorX, mp.doorY + 1, { isFemale: 0 });
  mason.calling = 'Mason';
  mason.hunger = 95;
  mason.warmth = 95;
  mason.hp = 100;
  mason.inventory.stone = 6;
  mason.inventory.wood = 4;
  npcs.push(mason);

  for (let t = 0; t < 40 && !(world.mootEstateId > 0 && world.mootHall); t++) {
    world.tickCount++;
    mason.moveCooldown = 0;
    mason.tryBuildCivicMootHall(world, npcs, null);
  }
  assert.ok(world.mootEstateId > 0 && world.mootHall, 'Town Hall must finish and enclose cleanly');
  assert.strictEqual(world.mootHallProject, null, 'mootHallProject must clear on completion');
  const est = world.estates.find((e) => e && e.id === world.mootEstateId);
  assert.ok(est && est.isMootHall === true, 'completed Town Hall estate must have isMootHall=true');
});

test('2. Town Hall material fetch commits civic_moot (not civic_tavern) even with active tavernProject', () => {
  const { Sim } = loadSim.createSimContext(1102, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const x0 = world.spawnAnchorX - 5;
  const y0 = world.spawnAnchorY - 3;
  clearRect(world, T, x0, y0, 11, 7);
  const mp = makeMootSite(x0, y0, 11, 7);
  world.mootHallProject = mp;
  world.tavernCharterPassed = true;
  world.tavernProject = { x0: x0 + 20, y0, w: 6, h: 5, doorX: x0 + 23, doorY: y0 + 4 };
  world.day = 5;

  // Put a stone node right next to the builder so acquireCivicTavernMaterial succeeds cleanly
  world.setTile(x0 - 1, y0 + 1, T.STONE_NODE);
  const builder = new Sim.NPC(1, 'Tessa', x0, y0 + 1, { isFemale: 1 });
  builder.calling = 'Mason';
  builder.hunger = 95;
  builder.warmth = 95;
  builder.hp = 100;
  builder.inventory.stone = 0;
  builder.inventory.wood = 0;
  npcs.push(builder);

  const ok = builder.tryBuildCivicMootHall(world, npcs, null);
  assert.strictEqual(ok, true);
  assert.strictEqual(builder._errandDomain, 'civic_moot', `expected _errandDomain='civic_moot', got '${builder._errandDomain}'`);
  assert.ok(!/Mead Hall/i.test(builder.action || ''), `Town Hall builder must NOT switch action to Mead Hall: '${builder.action}'`);
  assert.ok(/Town Hall/i.test(builder.action || ''), `expected Town Hall action, got '${builder.action}'`);
});

test('3. Validly staked Town Hall NEVER expires or re-stakes on idle/unreachFails', () => {
  const { Sim } = loadSim.createSimContext(1103, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const x0 = world.spawnAnchorX - 5;
  const y0 = world.spawnAnchorY - 3;
  clearRect(world, T, x0, y0, 11, 7);
  const mp = makeMootSite(x0, y0, 11, 7);
  mp.stakedTick = 0;
  mp.lastProgressTick = 0;
  mp.unreachFails = 25;
  world.mootHallProject = mp;
  world.tickCount = 9000; // > 10 days idle
  world.day = 11;

  const builder = new Sim.NPC(1, 'Rowan', x0, y0 + 8, { isFemale: 0 });
  builder.calling = 'Mason';
  builder.hunger = 95;
  builder.warmth = 95;
  builder.hp = 100;
  builder.inventory.stone = 1;
  npcs.push(builder);

  // Unstarted stake (0 built tiles) -> MUST NOT expire in v3.1.2 (keep original site active)
  assert.strictEqual(world.hasCivicProjectConstructionProgress(mp), false);
  builder.tryBuildCivicMootHall(world, npcs, null);
  assert.strictEqual(world.mootHallProject, mp, 'validly staked Town Hall MUST NOT expire or re-stake on idle');
  assert.strictEqual(mp.unreachFails, 0, 'unreachFails resets when preserving original Town Hall stake');

  // Partially built stake (1 stone wall placed) -> MUST NOT expire!
  const mp2 = makeMootSite(x0, y0, 11, 7);
  mp2.stakedTick = 0;
  mp2.lastProgressTick = 0;
  mp2.unreachFails = 25;
  world.setTile(x0, y0, T.STONE_WALL);
  world.mootHallProject = mp2;
  world.tickCount = 19000;
  assert.strictEqual(world.hasCivicProjectConstructionProgress(mp2), true);
  builder.setCd(Sim.CD.MOOT_SCAN, 0);
  builder.tryBuildCivicMootHall(world, npcs, null);
  assert.strictEqual(world.mootHallProject, mp2, 'partially built Town Hall MUST NOT expire');
  assert.strictEqual(mp2.unreachFails, 0, 'unreachFails resets when preserving partially built shell');
});

test('4. findUnfinishedMootHallShell resumes existing unenclosed Town Hall shell instead of staking a duplicate', () => {
  const { Sim } = loadSim.createSimContext(1104, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const x0 = world.spawnAnchorX - 5;
  const y0 = world.spawnAnchorY - 3;
  clearRect(world, T, x0, y0, 11, 7);
  for (let x = x0; x < x0 + 11; x++) world.setTile(x, y0, T.STONE_WALL);
  for (let y = y0; y < y0 + 7; y++) {
    world.setTile(x0, y, T.STONE_WALL);
    world.setTile(x0 + 10, y, T.STONE_WALL);
  }
  world.setTile(x0 + 5, y0 + 1, T.COUNCIL_DAIS);
  world.setTile(x0 + 5, y0 + 3, T.BALLOT_URN);
  world.mootHallProject = null;
  world.mootHall = null;
  world.mootEstateId = 0;

  const resumed = world.findUnfinishedMootHallShell();
  assert.ok(resumed, 'must detect unenclosed Town Hall shell');
  assert.strictEqual(resumed.isResume, true);
  assert.strictEqual(resumed.x0, x0, 'resumed x0 must match existing shell');
  assert.strictEqual(resumed.y0, y0, 'resumed y0 must match existing shell');

  const builder = new Sim.NPC(1, 'Elda', x0 + 5, y0 + 7, { isFemale: 1 });
  builder.calling = 'Mason';
  builder.hunger = 95;
  builder.warmth = 95;
  builder.hp = 100;
  builder.inventory.stone = 2;
  npcs.push(builder);
  world.day = 5;
  builder.tryBuildCivicMootHall(world, npcs, null);
  assert.ok(world.mootHallProject && world.mootHallProject.isResume, 'tryBuildCivicMootHall must resume existing shell');
  assert.strictEqual(world.mootHallProject.x0, x0);
  assert.strictEqual(world.mootHallProject.y0, y0);
});

console.log('ALL TOWN HALL FLAGGING & SINGLETON TESTS PASSED!');
