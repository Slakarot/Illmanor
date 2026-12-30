#!/usr/bin/env node
'use strict';

// Verification suite for v3.0.1 — Labor & Pathing Stabilization
// Usage: node test/test_v301_fixes.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

function makeOpenWorld(seed) {
  const { Sim } = loadSim.createSimContext(seed, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const px = world.spawnAnchorX;
  const py = world.spawnAnchorY;
  for (let dy = -10; dy <= 10; dy++) {
    for (let dx = -10; dx <= 10; dx++) {
      if (world.inBounds(px + dx, py + dy)) {
        world.setTile(px + dx, py + dy, T.GRASS);
      }
    }
  }
  world.hour = 10.0;
  world.weather = 'Clear';
  world.day = 2;
  world.tickCount = 300;
  return { Sim, T, world, px, py };
}

test('1. Case-tagged bloodied_cloak & washed_blood_cuffs do NOT cross-match between Murder A and Murder B', () => {
  const { Sim, world, px, py } = makeOpenWorld(3101);
  const caseA = { id: 101, victimId: 10, victimName: 'VictimA', crimeType: 'murder', resolved: false, tickCreated: world.tickCount, x: px, y: py, anchors: {}, softClues: {} };
  const caseB = { id: 202, victimId: 20, victimName: 'VictimB', crimeType: 'murder', resolved: false, tickCreated: world.tickCount, x: px, y: py, anchors: {}, softClues: {} };
  world.activeCases = [caseA, caseB];

  const suspect = new Sim.NPC(1, 'Corin', px, py, { isFemale: 0 });
  suspect.bloodiedTimer = 300;
  suspect.bloodiedCaseId = 202;
  suspect.bloodiedVictimId = 20;

  assert.strictEqual(world.matchesBloodEvidenceForCase(suspect, caseA, 'bloodied'), false, 'blood from Case B must NOT match Case A');
  assert.strictEqual(world.matchesBloodEvidenceForCase(suspect, caseB, 'bloodied'), true, 'blood from Case B MUST match Case B');

  // Observer sighting tags Case B only
  const wit = new Sim.NPC(2, 'Maren', px + 2, py, { isFemale: 1, traits: ['inquisitor'] });
  wit.calling = 'Watchman';
  wit.lastSawBloodiedId = suspect.id;
  wit.lastSawBloodiedTick = world.tickCount;
  wit.lastSawBloodiedCaseId = 202;
  wit.lastSawBloodiedVictimId = 20;
  assert.strictEqual(world.matchesObservedBloodForCase(wit, suspect.id, caseA), false, 'observed blood from Case B must NOT match Case A');
  assert.strictEqual(world.matchesObservedBloodForCase(wit, suspect.id, caseB), true, 'observed blood from Case B MUST match Case B');

  // Washed blood transfers caseId/victimId properly
  suspect.washedBloodTimer = 350;
  suspect.washedBloodCaseId = 202;
  suspect.washedBloodVictimId = 20;
  suspect.bloodiedTimer = 0;
  suspect.bloodiedCaseId = 0;
  suspect.bloodiedVictimId = 0;
  assert.strictEqual(world.matchesBloodEvidenceForCase(suspect, caseA, 'washed'), false, 'washed blood from Case B must NOT match Case A');
  assert.strictEqual(world.matchesBloodEvidenceForCase(suspect, caseB, 'washed'), true, 'washed blood from Case B MUST match Case B');

  // Tribunal suspect board ignores Case B blood when evaluating Case A (even when suspect is on both boards)
  wit.addSuspicion(caseA.id, suspect.id, 0.45, null);
  wit.addSuspicion(caseB.id, suspect.id, 0.45, null);
  suspect.bloodiedTimer = 300;
  suspect.bloodiedCaseId = 202;
  suspect.bloodiedVictimId = 20;
  const boardA = world.getCaseSuspectBoard(caseA, [suspect, wit]);
  const boardB = world.getCaseSuspectBoard(caseB, [suspect, wit]);
  const rowA = boardA.find((r) => r.id === suspect.id);
  const rowB = boardB.find((r) => r.id === suspect.id);
  assert.ok(rowA && rowB, 'suspect must appear on both boards for badge comparison');
  assert.strictEqual(Boolean(rowA.badges && rowA.badges.some((b) => b.kind === 'blood')), false, 'Case A board must NOT show Bloodstain badge from Case B');
  assert.strictEqual(Boolean(rowB.badges && rowB.badges.some((b) => b.kind === 'blood')), true, 'Case B board MUST show Bloodstain badge for Case B');
});

test('2. Solid firefighting, water bucket, and hearth targets use adjacent-tile pathing (zero goal_solid)', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3102);
  world._lastPathFail = null;

  const wm = new Sim.NPC(1, 'Viggo', px, py, { isFemale: 0 });
  wm.calling = 'Watchman';
  wm.hasQuenchFlask = 0;
  wm.hasWaterBucket = 0;
  wm.hp = 100; wm.hunger = 90; wm.warmth = 90;
  const npcs = [wm];
  world._npcsRef = npcs;

  // Burning solid wood wall + river tile 5 tiles away
  world.setTile(px + 5, py, T.WOOD_WALL);
  world.grid[py][px + 5].onFire = true;
  world.grid[py][px + 5].temp = 260;
  world.activeBlazes = [{ originX: px + 5, originY: py, lastX: px + 5, lastY: py }];
  world.setTile(px - 5, py, T.WATER);
  world.rebuildTileRegistries();

  assert.strictEqual(wm.tryDouseNearbyFire(world, npcs, null), true, 'Watchman must path to river adjacent tile');
  assert.strictEqual(wm.action, 'Hauling bucket to river for fire');
  assert.ok(!world._lastPathFail || world._lastPathFail.failReason !== 'goal_solid', 'river bucket fill must not fail goal_solid');

  // Now carrying water bucket -> path adjacent to burning solid wood wall
  wm.hasWaterBucket = 1;
  wm.x = px; wm.y = py;
  world._lastPathFail = null;
  assert.strictEqual(wm.tryDouseNearbyFire(world, npcs, null), true, 'Watchman must path adjacent to burning wood wall');
  assert.strictEqual(wm.action, 'Rushing water bucket to fire!');
  assert.ok(!world._lastPathFail || world._lastPathFail.failReason !== 'goal_solid', 'fire bucket rush must not fail goal_solid');

  // Hearth lighting / adjacent pathing
  world.setTile(px + 4, py + 4, T.HEARTH);
  world._lastPathFail = null;
  assert.strictEqual(wm.moveAdjacentTo(world, px + 4, py + 4), true, 'solid hearth must resolve via moveAdjacentTo');
  assert.ok(!world._lastPathFail || world._lastPathFail.failReason !== 'goal_solid', 'hearth pathing must not fail goal_solid');
});

test('3. Burial-plot, resource, fleeHazard, and exile retreat pickers skip frontier_locked tiles', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3103);
  const npc = new Sim.NPC(1, 'Tamsin', px, py, { isFemale: 1 });
  const npcs = [npc];
  world._npcsRef = npcs;

  // Put a berry bush right next to NPC marked frontierLocked -> findNearestReachableTile must skip it
  world.setTile(px + 1, py, T.BERRY_BUSH);
  world.grid[py][px + 1].frontierLocked = true;
  const found = npc.findNearestReachableTile(world, T.BERRY_BUSH, 6);
  if (found) {
    assert.strictEqual(Boolean(world.grid[found.y][found.x].frontierLocked), false, 'resource picker must skip frontierLocked tiles');
  }

  // fleeHazard must not step onto a cooler frontierLocked tile
  world.grid[py][px].temp = 180;
  world.setTile(px - 1, py, T.GRASS);
  world.grid[py][px - 1].temp = 10;
  world.grid[py][px - 1].frontierLocked = true;
  npc.fleeHazard(world, null);
  assert.strictEqual(Boolean(world.grid[npc.y][npc.x].frontierLocked), false, 'fleeHazard must never step into frontierLocked');

  // Cemetery slot picker skips locked slots
  world.cemetery = { exists: true, consecrated: true, slots: [{ x: px + 2, y: py }, { x: px + 3, y: py }] };
  world.grid[py][px + 2].frontierLocked = true;
  const slot = world.findOpenCemeterySlot();
  assert.ok(slot && slot.x === px + 3, 'findOpenCemeterySlot must skip frontierLocked slot');

  // Outskirts & Pariah burial pickers stay inside unlockedBounds
  const outSpot = world.findOutskirtsBurialSpot(px, py, npcs);
  if (outSpot) {
    assert.strictEqual(Boolean(world.grid[outSpot.y][outSpot.x].frontierLocked), false, 'findOutskirtsBurialSpot must skip frontierLocked');
  }
  const parSpot = world.findPariahFringeSpot(px, py, npcs);
  if (parSpot) {
    assert.strictEqual(Boolean(world.grid[parSpot.y][parSpot.x].frontierLocked), false, 'findPariahFringeSpot must skip frontierLocked');
  }

  // startExileRetreat clamps inside unlockedBounds
  world.unlockedBounds = { minX: px - 8, maxX: px + 8, minY: py - 8, maxY: py + 8 };
  npc.x = px + 6; npc.y = py + 6;
  npc.startExileRetreat(world, null);
  assert.ok(npc.fleeTarget.x >= world.unlockedBounds.minX + 2 && npc.fleeTarget.x <= world.unlockedBounds.maxX - 2, 'fleeTarget.x must stay inside unlockedBounds');
  assert.ok(npc.fleeTarget.y >= world.unlockedBounds.minY + 2 && npc.fleeTarget.y <= world.unlockedBounds.maxY - 2, 'fleeTarget.y must stay inside unlockedBounds');
});

test('4. Boarding Hall shared door allows residents & adult visitors, and LOFT_STAIRS is walkable', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3104);
  world.setTile(px, py + 2, T.WOOD_DOOR);
  world.setTile(px, py + 1, T.WOOD_FLOOR);
  world.setTile(px + 2, py + 1, T.LOFT_STAIRS);
  world.rooms = [{ id: 1, estateId: 1, isBoardingHallRoom: true, minX: px - 2, maxX: px + 2, minY: py - 2, maxY: py + 1 }];
  world.grid[py + 2][px].doorRoomId = 1;
  world.grid[py + 1][px].isIndoors = true;
  world.grid[py + 1][px].roomId = 1;
  world.grid[py + 1][px + 2].isIndoors = true;
  world.grid[py + 1][px + 2].roomId = 1;

  const visitor = new Sim.NPC(1, 'Alden', px, py + 3, { isFemale: 0 });
  visitor.calling = 'Provisioner';
  assert.strictEqual(visitor.isPassableForPath(world.grid[py + 1][px + 2]), true, 'LOFT_STAIRS must be passable in A*');
  assert.strictEqual(visitor.canStepBetween(world, px, py + 3, px, py + 2), true, 'non-exiled adult visitor must enter Boarding Hall door');

  const exile = new Sim.NPC(2, 'Varg', px, py + 3, { isFemale: 0 });
  exile.isExiled = true;
  assert.strictEqual(exile.canStepBetween(world, px, py + 3, px, py + 2), false, 'exile must remain blocked from Boarding Hall door');
});

test('5. Non-Bloodthirsty / non-vendetta skirmisher spares yielding & fleeing targets', () => {
  const { Sim, world, px, py } = makeOpenWorld(3105);
  const attacker = new Sim.NPC(1, 'Dunstan', px, py, { isFemale: 0, traits: ['cold_blooded'] });
  const target = new Sim.NPC(2, 'Lief', px + 1, py, { isFemale: 0, traits: [] });
  target.hp = 30;
  target.fleeTarget = { x: px + 10, y: py, ticks: 20 };
  target.action = 'Fleeing into exile!';
  attacker.combatTargetId = target.id;
  attacker.combatTimer = 40;
  const npcs = [attacker, target];
  world._npcsRef = npcs;

  assert.strictEqual(attacker.canFinishYieldingOpponent(target), false, 'cold_blooded without bloodthirsty/vendetta must NOT execute yielding/fleeing target');
  assert.strictEqual(attacker.stepCombat(world, npcs, null), true);
  assert.strictEqual(attacker.combatTargetId, 0, 'attacker must disengage from fleeing target');
  assert.strictEqual(target.hp, 30, 'fleeing target must not take extra damage');
  assert.strictEqual(attacker.action, 'Let fleeing Lief go');
});

test('6. Commonfolk stone-supply priority, gather commitment lock & Days 1-3 starter shelter boost', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3106);
  const cf = new Sim.NPC(1, 'Pip', px, py, { isCommonfolk: true, isFemale: 0, traits: [] });
  cf.calling = 'Villager';
  cf.tool = 'stone_axe';
  cf.hunger = 95; cf.warmth = 95; cf.hp = 100;
  const npcs = [cf];
  world._npcsRef = npcs;

  // Low depot stone + stone node nearby -> stone quarrying beats berry foraging
  world.stats.storedStone = 2;
  world.stats.storedFood = 30;
  world.setTile(px + 2, py, T.STONE_NODE);
  world.setTile(px - 2, py, T.BERRY_BUSH);
  cf.tryPaveCobbleRoad = () => false; // isolate Priority 4 stone-vs-berry ordering
  assert.strictEqual(cf.stepCommonfolkLaborPool(world, npcs, null), true);
  assert.strictEqual(cf.action, 'Quarrying stone for village depot', 'stone quarrying must beat routine berry foraging when stone is low');

  // Faster Days 1-3 starter wood shelter build cooldown
  world.day = 2;
  const mason = new Sim.NPC(2, 'Bram', px + 2, py + 1, { isFemale: 0 });
  mason.calling = 'Mason';
  mason.wantsStone = () => false;
  mason.inventory.wood = 5;
  const proj = { x0: px + 3, y0: py + 1, w: 5, h: 5, doorX: px + 5, doorY: py + 5, useStone: false, isAnnex: false, styleName: 'Wood Cottage', ticksSpent: 0 };
  mason.homeProject = proj;
  assert.strictEqual(mason.workOnHomeProject(world, [mason], null, proj), true);
  assert.strictEqual(mason.moveCooldown, 1, `Days 1-3 starter wood shelter wall placement should use fast 1-tick cooldown (action=${mason.action}, useStone=${proj.useStone})`);
});

test('7. All 32 src/*.js parse, BUILD_VERSION=v3.0.1, index.html ?v=342, PATCH_NOTES[0]=v3.0.1', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { Sim } = loadSim.createSimContext(3107, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.0.1');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v3.0.1');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.0.1</title>'), 'index.html title must show v3.0.1');
  const v342 = html.match(/\?v=342/g) || [];
  assert.ok(v342.length >= 33, `expected >= 33 ?v=342 tags, got ${v342.length}`);
  assert.strictEqual((html.match(/\?v=341/g) || []).length, 0, 'no stale ?v=341 tags should remain');
});

console.log('ALL v3.0.1 FIXES TESTS PASSED!');
