#!/usr/bin/env node
'use strict';

// Verification suite for v2.9.6e — BFS Unreachable-Target Cache, Burial Lock Release & Craft-Zone Fix
// Usage: node test/test_v296e_bfs_and_craft.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.6e, index.html ?v=330, PATCH_NOTES[0]=v2.9.6e', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { Sim } = loadSim.createSimContext(970, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.9.6e');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v2.9.6e');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6e</title>'), 'index.html title must show v2.9.6e');
  const v330 = html.match(/\?v=330/g) || [];
  assert.ok(v330.length >= 33, `expected >= 33 ?v=330 tags, got ${v330.length}`);
  assert.strictEqual((html.match(/\?v=329/g) || []).length, 0, 'no stale ?v=329 tags should remain');
});

test('2. Unreachable walled-off target BFS + stepGravetenderCustodyLoop across 200 ticks takes < 5 ms, releases lock & invalidates on terrain change', () => {
  const { Sim } = loadSim.createSimContext(971, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  // Pick a clear open spot inside unlocked bounds and wall off a 1x1 interior tile
  const bx = world.spawnAnchorX + 10;
  const by = world.spawnAnchorY;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      world.setTile(bx + dx, by + dy, T.GRASS);
    }
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      world.setTile(bx + dx, by + dy, T.STONE_WALL);
    }
  }

  const grave = new Sim.NPC(1, 'Elda', world.spawnAnchorX, world.spawnAnchorY, { isFemale: 1 });
  grave.calling = 'Gravetender';
  grave.hunger = 95;
  grave.warmth = 95;
  grave.hp = 100;
  npcs.push(grave);

  // Add one corpse inside the walled-off pocket and one inside a locked Frontier chunk
  world.crimeScenes = [
    { id: 101, victimId: 99, victimName: 'Walled Victim', x: bx, y: by, isNaturalCorpse: true, discovered: true, custodyStage: 'awaiting_pickup', bodyRemoved: false, carrierId: 0 },
    { id: 102, victimId: 98, victimName: 'Frontier Victim', x: 5, y: 5, isNaturalCorpse: true, discovered: true, custodyStage: 'awaiting_pickup', bodyRemoved: false, carrierId: 0 }
  ];
  grave.setBurialTaskLock(world, 'corpse', 101, 260, bx, by);

  // Warmup JIT once (separate target) so we measure the 200-tick loop cleanly
  const t0 = process.hrtime.bigint();
  for (let tick = 1; tick <= 200; tick++) {
    world.tickCount = tick;
    const moved = grave.moveAdjacentTo(world, bx, by);
    assert.strictEqual(moved, false, 'walled-off target must be unreachable');
    grave.stepGravetenderCustodyLoop(world, npcs, null);
  }
  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(`  [PERF] 200 ticks unreachable moveAdjacentTo + stepGravetenderCustodyLoop = ${elapsedMs.toFixed(3)} ms`);
  assert.ok(elapsedMs < 5.0, `expected < 5.0 ms total, got ${elapsedMs.toFixed(3)} ms`);
  assert.strictEqual(grave.burialTaskLock, null, 'unreachable burialTaskLock must be released');
  assert.strictEqual(grave.isPathTargetUnreachable(world, bx, by, true), true, 'target must be in negative path cache');

  // Opening a wall tile increments world._pathRev and immediately invalidates the negative path cache
  const prevRev = world._pathRev;
  world.setTile(bx - 1, by, T.GRASS);
  assert.ok(world._pathRev > prevRev, 'world._pathRev must increment when wall changes');
  assert.strictEqual(grave.isPathTargetUnreachable(world, bx, by, true), false, 'cache must invalidate on terrain change');
  assert.strictEqual(grave.moveAdjacentTo(world, bx, by), true, 'target must now be reachable');
});

test('3. Painted standard & compact Craft zones accept Smithy, Drying Rack & Stone Granary without Frontier (1,1) early-return', () => {
  const { Sim } = loadSim.createSimContext(972, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  // Prepare clear flat grass patch inside unlocked bounds
  const cx0 = world.spawnAnchorX + 8;
  const cy0 = world.spawnAnchorY - 4;
  for (let y = cy0 - 2; y < cy0 + 10; y++) {
    for (let x = cx0 - 2; x < cx0 + 12; x++) {
      world.setTile(x, y, T.GRASS);
    }
  }

  // Case A: Standard 10x8 Craft zone
  for (let y = cy0; y < cy0 + 8; y++) {
    for (let x = cx0; x < cx0 + 10; x++) {
      world.zoneGrid[y * world.w + x] = 3;
      world._zonedTileCount++;
    }
  }
  world._zoneCounts.craft = 80;
  world._zoneOverlayDirty = true;
  world._craftBbox = null;

  const smith = new Sim.NPC(1, 'Bram', world.spawnAnchorX, world.spawnAnchorY, { isFemale: 0 });
  smith.geniusRole = 'Blacksmith';
  smith.hunger = 95;
  smith.warmth = 95;
  smith.inventory.stone = 6;
  smith.inventory.wood = 4;
  smith._npcs = npcs;
  npcs.push(smith);

  const stdSite = world.planIndustrialWorkshopSite('smithy', npcs, smith);
  assert.ok(stdSite, 'standard Craft zone must yield a valid Smithy site');
  assert.ok(stdSite.x0 >= cx0 - 1 && stdSite.x0 < cx0 + 10 && stdSite.y0 >= cy0 - 1 && stdSite.y0 < cy0 + 8, 'Smithy site must lie in Craft zone');

  // Verify Blacksmith resets retry cooldown when zoning count changes
  smith._smithyPlanRetryTick = 99999;
  smith._smithyLastZonedCount = 0;
  world.tickCount = 50;
  smith.stepBlacksmithDuty(world, npcs, null);
  assert.ok(smith._smithySite !== null, 'Blacksmith must wake immediately after Craft zone is painted');

  // Verify tryBuildStorageStructure (DRYING_RACK) builds inside Craft zone instead of returning false at locked (1,1)
  assert.strictEqual(world.grid[1][1].frontierLocked, true, 'tile (1,1) must be frontierLocked on starter map');
  const campX = cx0 + 4;
  const campY = cy0 + 4;
  world.setTile(campX, campY, T.CAMPFIRE);
  const rackDid = smith.tryBuildStorageStructure(world, { x: campX, y: campY }, T.DRYING_RACK, 2, 'wood', 1, null);
  assert.strictEqual(rackDid, true, 'tryBuildStorageStructure must find a Craft-zone tile instead of aborting on (1,1)');
  assert.ok(smith._errandSpotX >= cx0 && smith._errandSpotX < cx0 + 10, 'drying rack must be staked inside Craft zone');

  // Case B: Compact 4x3 Craft zone (tight fallback)
  world.zoneGrid.fill(0);
  world._zonedTileCount = 0;
  for (let y = cy0; y < cy0 + 3; y++) {
    for (let x = cx0; x < cx0 + 4; x++) {
      world.zoneGrid[y * world.w + x] = 3;
      world._zonedTileCount++;
    }
  }
  world._zoneCounts.craft = 12;
  world._zoneOverlayDirty = true;
  world._craftBbox = null;
  world.setTile(campX, campY, T.GRASS); // clear campfire from Case A
  const compactSite = world.planIndustrialWorkshopSite('smithy', npcs, smith);
  assert.ok(compactSite, 'compact 4x3 Craft zone must still yield a valid Smithy site via tight fallback');
  assert.strictEqual(compactSite.x0, cx0);
  assert.strictEqual(compactSite.y0, cy0);
});
