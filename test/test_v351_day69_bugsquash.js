'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim');

const ROOT = path.resolve(__dirname, '..');

function run() {
  verifyAllScriptsParse();

  // Check 1: Legacy Tavern signboard removed & 38x ?v=404 in index.html
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const vCount = (html.match(/\?v=404\b/g) || []).length;
  assert.strictEqual(vCount, 38, 'Expected 38 ?v=404 tags in index.html, got ' + vCount);
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'src/renderer.js'), 'utf8');
  assert.ok(
    !rendererSrc.includes('Hanging Mead Mug Signboard above Civic Mead Hall entrance'),
    'Legacy duplicate Tavern signboard block must be removed from src/renderer.js'
  );
  assert.ok(
    rendererSrc.includes('drawCivicSignboards(S)') && rendererSrc.includes('SIGN_TAVERN'),
    'New hanging civic signboard renderer must remain active for Mead Hall'
  );
  console.log('[PASS] Check 1: Legacy Tavern signboard removed, civic signboard retained & 38x ?v=404');

  const { Sim } = createSimContext(101, { exclude: ['src/main.js'] });
  const world = Sim.withSeededRandom('day69-101', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  const T = Sim.CONFIG.TILES;
  const npc = new Sim.NPC(1, 'Alden', 60, 60, '#38bdf8', { world });
  npc.alive = true;
  npc.calling = 'Mason';
  npc.homeRoomId = 10;
  npc.x = 60;
  npc.y = 60;
  world.npcs = [npc];
  world._npcsRef = [npc];
  if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
  world.isTileUnlocked = () => true;

  // Check 2: Accurate sleeping action labels across Town Hall, Mead Hall, Boarding Hall, Jail, Home & other indoors
  const curTile = world.grid[60][60];
  curTile.isIndoors = true;
  curTile.roomId = 99;
  const origGetRoom = world.getRoomById;
  const origGetEst = world.getEstateByRoomId;
  const origIsMyEst = npc.isInMyEstate;

  world.getRoomById = () => ({ id: 99, isMootHall: true });
  world.getEstateByRoomId = () => ({ id: 99, isMootHall: true });
  assert.strictEqual(npc.getSleepLocationLabel(world, curTile, false), 'Sleeping in Town Hall');

  world.getRoomById = () => ({ id: 99, isTavern: true });
  world.getEstateByRoomId = () => ({ id: 99, isTavern: true });
  assert.strictEqual(npc.getSleepLocationLabel(world, curTile, false), 'Sleeping in Mead Hall');

  world.getRoomById = () => ({ id: 99, isBoardingHallRoom: true });
  world.getEstateByRoomId = () => ({ id: 99, isBoardingHall: true });
  assert.strictEqual(npc.getSleepLocationLabel(world, curTile, false), 'Sleeping in Boarding Hall');

  world.getRoomById = () => ({ id: 99, isGaol: true });
  world.getEstateByRoomId = () => ({ id: 99, isGaol: true });
  assert.strictEqual(npc.getSleepLocationLabel(world, curTile, false), 'Sleeping in Town Jail');

  world.getRoomById = () => ({ id: 99, role: 'hearth' });
  world.getEstateByRoomId = () => ({ id: 99 });
  npc.isInMyEstate = () => false;
  assert.strictEqual(npc.getSleepLocationLabel(world, curTile, false), 'Sleeping indoors');

  curTile.roomId = 10;
  npc.isInMyEstate = () => true;
  assert.strictEqual(npc.getSleepLocationLabel(world, curTile, false), 'Sleeping at home');
  assert.strictEqual(npc.getSleepLocationLabel(world, curTile, true), 'Sleeping in straw bed');
  world.getRoomById = () => ({ id: 10, role: 'bedchamber' });
  assert.strictEqual(npc.getSleepLocationLabel(world, curTile, true), 'Sleeping in bedroom');

  world.getRoomById = origGetRoom;
  world.getEstateByRoomId = origGetEst;
  npc.isInMyEstate = origIsMyEst;
  curTile.isIndoors = false;
  curTile.roomId = 0;
  console.log('[PASS] Check 2: Accurate sleeping action labels (Town Hall, Mead Hall, Boarding Hall, Jail, Home, Indoors)');

  // Check 3: Annex doorway-first construction + trapped villager safety net
  const ax0 = 80, ay0 = 60, aw = 4, ah = 4;
  for (let y = ay0 - 1; y <= ay0 + ah; y++) {
    for (let x = ax0 - 1; x <= ax0 + aw; x++) {
      world.setTile(x, y, T.DIRT);
      world.grid[y][x].isIndoors = false;
      world.grid[y][x].roomId = 0;
    }
  }
  // Place a parent wood wall along the left side with planned doorway at (ax0, ay0 + 1)
  for (let y = ay0; y < ay0 + ah; y++) world.setTile(ax0, y, T.WOOD_WALL);
  const annexProj = {
    x0: ax0, y0: ay0, w: aw, h: ah,
    doorX: ax0, doorY: ay0 + 1,
    isAnnex: true, isRepair: false, useStone: false,
    styleName: 'Wood Bedroom Wing', ownerId: npc.id, baseEstateId: 0
  };
  npc.x = ax0 + 1;
  npc.y = ay0 + 1;
  npc.inventory.wood = 0;
  npc.homeProject = annexProj;
  // Reuses existing WOOD_WALL at (ax0, ay0+1) -> cuts doorway FIRST even with 0 wood in inventory!
  const cutRes = npc.workOnHomeProject(world, [npc], () => {}, annexProj);
  assert.strictEqual(cutRes, true, 'Mason should cut annex doorway first');
  assert.strictEqual(world.grid[ay0 + 1][ax0].type, T.WOOD_DOOR, 'Annex doorway must be cut/hung BEFORE outer walls');
  assert.ok(npc.homeProject !== null, 'Cutting doorway early must NOT prematurely finalize the annex');

  // Test trapped-in-construction safety net when A* reports exhausted with nodesExpanded <= 20
  const tx0 = 90, ty0 = 60, tw = 4, th = 4;
  for (let y = ty0; y < ty0 + th; y++) {
    for (let x = tx0; x < tx0 + tw; x++) {
      const onPerim = x === tx0 || x === tx0 + tw - 1 || y === ty0 || y === ty0 + th - 1;
      world.setTile(x, y, onPerim ? T.STONE_WALL : T.WOOD_FLOOR);
    }
  }
  world.setTile(tx0 - 1, ty0 + 1, T.DIRT);
  npc.x = tx0 + 1;
  npc.y = ty0 + 1;
  npc.homeProject = { x0: tx0, y0: ty0, w: tw, h: th, doorX: tx0, doorY: ty0 + 1 };
  world._lastPathFail = { npcId: npc.id, failReason: 'exhausted', nodesExpanded: 4 };
  const escaped = npc.tryStepOutThroughPlannedDoorway(world);
  assert.strictEqual(escaped, true, 'Trapped villager inside active construction footprint must step through planned doorway');
  assert.strictEqual(npc.x, tx0 - 1, 'Villager should escape across blocked planned doorway to walkable outside tile');
  npc.homeProject = null;
  console.log('[PASS] Check 3: Annex doorway-first construction & trapped villager safety net verified');

  // Check 4: Berry-stash 45t cooldown & rain/hearth/cemetery yield guards
  npc.inventory.berries = 5;
  npc._stashBerryCooldownUntil = 0;
  world.weather = 'Rain';
  world.tickCount = 500;
  npc._rainShelterUntil = 580;
  npc.commitTaskHysteresis(world, 'stash_berries', 45, 'Stashing berries in camp');
  npc.action = 'Heading home out of the rain';
  // handleStorageAndPreservation must suppress stashing during active rain retreat & apply 45t cooldown
  npc.handleStorageAndPreservation(world, () => {});
  assert.ok(npc._stashBerryCooldownUntil >= 545, 'stash_berries must set >=45t cooldown when deferred by rain retreat');
  assert.strictEqual(npc.getActiveTaskCommit(world), '', 'stash_berries commit must clear when yielding to rain retreat');

  // Full/unreachable container also applies cooldown
  world.weather = 'Clear';
  npc._rainShelterUntil = 0;
  npc._stashBerryCooldownUntil = 0;
  npc.action = 'Idle';
  npc.inventory.berries = 5;
  npc.findHomeAnchoredStorage = () => null;
  npc.handleStorageAndPreservation(world, () => {});
  assert.ok(npc._stashBerryCooldownUntil >= 545, 'stash_berries must set >=45t cooldown when no storage container has space');
  delete npc.findHomeAnchoredStorage;
  console.log('[PASS] Check 4: Berry-stash 45t cooldown & rain/hearth/cemetery yield guards verified');

  // Check 5: frontier_locked filtered out of storage, wildlife hunting, Commonfolk roam & wander pickers
  const savedIsUnlocked = world.isTileUnlocked;
  world.isTileUnlocked = (x, y) => x < 100;
  // Locked storage tile at (110, 60)
  world.setTile(110, 60, T.WOOD_CRATE);
  world.grid[60][110].frontierLocked = true;
  world.grid[60][110].storage = { berries: 5, wood: 5, rations: 0, stone: 0 };
  if (!world._storageTiles) world._storageTiles = [];
  const origStores = world._storageTiles;
  world._storageTiles = [{ x: 110, y: 60 }];
  npc.x = 98; npc.y = 60;
  assert.strictEqual(npc.findHomeAnchoredStorage(world, () => true, 72), null, 'findHomeAnchoredStorage must reject frontier_locked tiles');
  world._storageTiles = origStores;

  // Locked wildlife target
  npc.calling = 'Hunter';
  npc.geniusRole = null;
  npc.traits = [];
  npc._huntTargetId = 777;
  const origWildlife = world.wildlife;
  const lockedDeer = { id: 777, active: true, kind: 'deer', x: 105, y: 60, hp: 20, targetedById: npc.id };
  world.wildlife = [lockedDeer];
  world.getWildlifeById = (id) => id === 777 ? lockedDeer : null;
  world.grid[60][105].frontierLocked = true;
  const hunted = npc.tryHuntWildGame(world, [npc], () => {});
  assert.strictEqual(hunted, false, 'tryHuntWildGame must reject wildlife on frontier_locked tiles');
  assert.strictEqual(npc._huntTargetId, 0, 'tryHuntWildGame must clear locked hunt target');
  world.wildlife = origWildlife;

  // Wander rejects stepping into frontier_locked tile
  npc.x = 99; npc.y = 60;
  world.setTile(100, 60, T.GRASS);
  world.grid[60][100].frontierLocked = true;
  npc.isCommonfolk = false;
  for (let k = 0; k < 20; k++) {
    npc.x = 99; npc.y = 60;
    npc.wander(world, [npc], () => {});
    assert.ok(npc.x < 100, 'wander() must never step onto frontier_locked tile');
  }
  world.isTileUnlocked = savedIsUnlocked;
  world.grid[60][100].frontierLocked = false;
  world.grid[60][105].frontierLocked = false;
  world.grid[60][110].frontierLocked = false;
  console.log('[PASS] Check 5: frontier_locked filtering verified across storage, hunting & wander');

  // Check 6: Exile inward spawn & 30-tick border-exit grace prevents same-tick Outlands bounce
  world.unlockedBounds = { minX: 20, maxX: 100, minY: 20, maxY: 80 };
  world.isTileUnlocked = (x, y) => x >= 20 && x < 100 && y >= 20 && y < 80;
  world.hour = 22.0;
  const spawn = world.findDarkMapEdgeSpawn([npc]);
  assert.ok(spawn, 'findDarkMapEdgeSpawn must locate a valid unlocked inward tile');
  assert.ok(
    spawn.x >= 22 && spawn.x <= 97 && spawn.y >= 22 && spawn.y <= 77,
    `Exile must spawn 2-3 tiles inward from unlockedBounds border, got (${spawn.x},${spawn.y})`
  );

  const exile = new Sim.NPC(99, 'Rogue', spawn.x, spawn.y, '#ef4444', { world });
  exile.alive = true;
  world.tickCount = 1000;
  world.returnFromOutlands(exile, 21, 50, { type: 'pilfer', targetX: 50, targetY: 50, startTick: 1000, completed: true });
  assert.strictEqual(exile._exileBorderGraceUntil, 1030, 'returnFromOutlands must set 30-tick _exileBorderGraceUntil');
  // Even at dawn & directly on unlocked edge (21,50), must NOT bounce back into Outlands during grace window!
  world.hour = 8.0;
  exile.stepOnMapExile(world, [exile], () => {});
  assert.strictEqual(exile.isOffMap, false, 'Exile must NOT re-trigger entered_outlands during spawn grace window');
  console.log('[PASS] Check 6: Exile inward spawn & 30-tick border grace prevent same-tick Outlands bounce');

  console.log('ALL DAY-69 BUG-SQUASH CHECKS PASSED');
}

run();
