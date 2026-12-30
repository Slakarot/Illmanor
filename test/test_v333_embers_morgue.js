'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function clearGrass(world, T, cx, cy, r) {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false;
      t.onFire = false;
      t.blazeId = 0;
      t.lastBlazeId = 0;
      t.frontierLocked = false;
      t.roomId = 0;
      t.doorRoomId = 0;
      t.doorRoomIdB = 0;
      t.morgueBody = null;
      t.morgueOwnerId = 0;
      t.morgueOwnerName = '';
      const idx = y * world.w + x;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
      if (world.roadGrid) world.roadGrid[idx] = 0;
      if (world.clearGrid) world.clearGrid[idx] = 0;
      if (world.fireDampGrid) world.fireDampGrid[idx] = 0;
      if (world.fireSmolderGrid) world.fireSmolderGrid[idx] = 0;
    }
  }
  world._clearTileCount = 0;
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function run() {
  // Check 1: Syntax, BUILD_VERSION=v3.3.3, ?v=350, PATCH_NOTES[0]=v3.3.3
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.3.3</title>'), 'Expected v3.3.3 title in index.html');
  const v350 = html.match(/\?v=350/g) || [];
  assert.ok(v350.length >= 33, `Expected >= 33 ?v=350 tags, got ${v350.length}`);

  const { Sim } = createSimContext(101, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.3.3', `Expected v3.3.3, got ${Sim.BUILD_VERSION}`);
  assert.ok(Sim.PATCH_NOTES && Sim.PATCH_NOTES[0].version === 'v3.3.3', 'Expected PATCH_NOTES[0] === v3.3.3');
  const T = Sim.CONFIG.TILES;
  console.log('[PASS] Check 1: Syntax, BUILD_VERSION=v3.3.3, ?v=350 & PATCH_NOTES[0]');

  // Check 2: Locked-frontier fire/ember suppression & border-breach notification
  const world = new Sim.World();
  const logs = [];
  const logFn = (msg, cat, meta) => logs.push({ msg, cat, meta });
  world.log = logFn;
  if (Sim.Logger && Sim.Logger.clear) Sim.Logger.clear();

  // Locate a locked tile adjacent to an unlocked tile along the west/north frontier edge
  const b = world.unlockedBounds;
  const ux = b.minX;
  const uy = Math.floor((b.minY + b.maxY) / 2);
  const lx = ux - 1;
  const ly = uy;
  assert.ok(world.inBounds(lx, ly) && world.inBounds(ux, uy), 'Expected valid frontier border tiles');
  world.setTile(lx, ly, T.GRASS);
  world.setTile(ux, uy, T.GRASS);
  world.setTile(ux + 1, uy, T.GRASS);
  world.grid[ly][lx].frontierLocked = true;
  world.grid[ly][lx].isIndoors = false;
  world.grid[uy][ux].frontierLocked = false;
  world.grid[uy][ux].isIndoors = false;
  world.grid[uy][ux + 1].frontierLocked = false;
  world.grid[uy][ux + 1].isIndoors = false;
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  assert.strictEqual(world.isTileUnlocked(lx, ly), false, 'Expected locked frontier tile');
  assert.strictEqual(world.isTileUnlocked(ux, uy), true, 'Expected unlocked border tile');

  // Stray ember & drought wildfire in locked frontier -> strictly suppressed
  world.weather = 'Drought';
  const emberRes = world.igniteTile(lx, ly, 'ember', null, [], logFn);
  const droughtRes = world.igniteTile(lx, ly, 'drought', null, [], logFn);
  assert.strictEqual(emberRes, null, 'Stray ember must not ignite in locked frontier');
  assert.strictEqual(droughtRes, null, 'Drought wildfire must not ignite in locked frontier');
  assert.strictEqual(world.grid[ly][lx].onFire, false, 'Locked frontier tile must not be onFire');
  assert.strictEqual(logs.length, 0, `Expected 0 Chronicle logs for locked frontier checks, got ${logs.length}`);
  if (Sim.Logger && Sim.Logger.getEntries) {
    const foCount = Sim.Logger.getEntries().filter((e) => e.type === 'FIRE_ORIGIN').length;
    assert.strictEqual(foCount, 0, `Expected 0 FIRE_ORIGIN entries, got ${foCount}`);
  }

  // Watchman firefighting must ignore burning tiles inside locked frontier
  const fBlaze = world.createBlaze('drought', lx, ly, null);
  assert.strictEqual(fBlaze.villageNotified, false, 'Frontier blaze must start with villageNotified=false');
  world.grid[ly][lx].onFire = true;
  world.grid[ly][lx].blazeId = fBlaze.id;
  world.fireSmolderGrid[ly * world.w + lx] = 0;
  const watchman = new Sim.NPC(9, 'Torin', ux + 1, uy, { age: 30, calling: 'Watchman' });
  watchman.hasWaterBucket = 1;
  const dousedLocked = watchman.tryDouseNearbyFire(world, [watchman], logFn);
  assert.strictEqual(dousedLocked, false, 'Watchman must not respond to locked frontier fire');
  assert.strictEqual(logs.length, 0, 'Still zero logs while fire stays in locked frontier');

  // Spread across frontier border into unlocked territory -> exactly 1 alert, no repeat on second unlocked tile
  const sp1 = world.igniteTile(ux, uy, 'spread', null, [], logFn);
  assert.ok(sp1 && sp1.id === fBlaze.id, 'Spread should attach to parent frontier blaze');
  assert.strictEqual(world.grid[uy][ux].onFire, true, 'Unlocked border tile should ignite');
  assert.strictEqual(fBlaze.villageNotified, true, 'villageNotified must flip true on entry');
  assert.strictEqual(logs.length, 1, `Expected exactly 1 border-breach log, got ${logs.length}: ${JSON.stringify(logs)}`);
  world.igniteTile(ux + 1, uy, 'spread', null, [], logFn);
  assert.strictEqual(logs.length, 1, 'Second spread inside unlocked territory must not re-emit border-breach alert');
  console.log('[PASS] Check 2: Locked-frontier ember/drought suppression, Watchman ignore & single border-breach alert');

  // Check 3: Undertaker death / calling loss, successor leftover-body handoff & clearable empty abandoned slab
  const cx = Math.floor((b.minX + b.maxX) / 2);
  const cy = Math.floor((b.minY + b.maxY) / 2);
  clearGrass(world, T, cx, cy, 14);
  world.activeBlazes = [];
  world.weather = 'Clear';

  // Build Estate A (a tiny 3x3 enclosed room holding an Autopsy Morgue Slab)
  const roomId = 77;
  const estId = 77;
  const sx = cx;
  const sy = cy;
  world.setTile(sx, sy, T.MORGUE_SLAB);
  const st = world.grid[sy][sx];
  st.isIndoors = true;
  st.roomId = roomId;
  st.morgueOwnerId = 1;
  st.morgueOwnerName = 'Maren';
  st.morgueEstateId = estId;
  const sIdx = sy * world.w + sx;
  world.roomGrid[sIdx] = roomId;
  world.structureEstateGrid[sIdx] = estId;
  world._morgueSlabs = [{ x: sx, y: sy }];
  world.rooms = [{ id: roomId, estateId: estId, minX: sx - 1, maxX: sx + 1, minY: sy - 1, maxY: sy + 1, hasMorgueSlab: true, role: 'morgue' }];
  world.estates = [{ id: estId, roomIds: [roomId], ownerIds: [1], houseName: 'Maren Cottage' }];

  const underA = new Sim.NPC(1, 'Maren', sx + 1, sy, { age: 40, calling: 'Gravetender' });
  const underB = new Sim.NPC(2, 'Oskar', sx + 3, sy, { age: 28, calling: 'Gravetender' });
  const heir = new Sim.NPC(3, 'Sigrid', sx + 4, sy, { age: 24, calling: 'Villager' });
  underA.homeRoomId = roomId;
  underB.homeRoomId = 0;
  heir.homeRoomId = roomId;
  const npcs = [underA, underB, heir];
  world._npcsRef = npcs;
  underA._world = world; underA._npcs = npcs;
  underB._world = world; underB._npcs = npcs;
  heir._world = world; heir._npcs = npcs;

  // Put an autopsying natural corpse on Undertaker A's slab
  const victimName = 'Bram';
  st.morgueBody = {
    caseId: 0,
    victimId: 99,
    victimName,
    victimAge: 55,
    victimGen: 1,
    killerId: 0,
    deathCause: 'oldAge',
    woundType: 'oldAge',
    tickCreated: world.tickCount,
    isNaturalCorpse: true,
    isPariah: false,
    placedTick: world.tickCount,
    progress: 48,
    stage: 'autopsying',
    slabX: sx,
    slabY: sy,
    claimedById: underA.id
  };
  world.crimeScenes = [{
    id: 0, victimId: 99, victimName, x: sx, y: sy,
    isNaturalCorpse: true, discovered: true, bodyRemoved: true,
    carrierId: underA.id, claimedByGravetenderId: underA.id,
    custodyStage: 'autopsying', tickCreated: world.tickCount
  }];

  // Kill Undertaker A -> slab ownership released (NOT handed to non-Gravetender heir!), occupied slab NOT clearable
  underA.die('old age', () => {}, world, 'oldAge');
  assert.strictEqual(st.morgueOwnerId, 0, `Expected morgueOwnerId=0 after Undertaker death, got ${st.morgueOwnerId}`);
  assert.strictEqual(st.morgueOwnerName, '', 'Expected morgueOwnerName cleared on death');
  assert.strictEqual(st.morgueBody.claimedById, 0, 'Expected corpse claim cleared on death');
  assert.strictEqual(world.isTileClearable(sx, sy, npcs), false, 'Occupied Morgue Slab must NEVER be clearable');

  // Successor Undertaker B discovers the leftover body, completes exam, lifts it, and buries it
  const foundLeftover = world.findUnclaimedOccupiedMorgueSlab(underB, npcs);
  assert.ok(foundLeftover && foundLeftover.x === sx && foundLeftover.y === sy, 'Expected successor to find unclaimed occupied slab');
  assert.strictEqual(underB.hasFreshCorpseWorkForGravetender(world, npcs), true, 'Expected leftover slab body to flag pending work');
  underB.x = sx + 1;
  underB.y = sy;
  // Step 1: finish autopsy (progress 48 + 4 = 52 -> released_for_burial)
  underB.stepGravetenderCustodyLoop(world, npcs, () => {});
  assert.strictEqual(st.morgueBody.stage, 'released_for_burial', 'Expected successor to finish autopsy');
  assert.strictEqual(st.morgueOwnerId, underB.id, 'Expected successor to adopt slab while working leftover corpse');
  // Step 2: lift corpse off slab
  underB.stepGravetenderCustodyLoop(world, npcs, () => {});
  assert.strictEqual(st.morgueBody, null, 'Expected slab to be emptied after lifting released corpse');
  assert.ok(underB.carryingCorpse && underB.carryingCorpse.mode === 'to_burial', 'Expected successor carrying corpse to burial');
  // Step 3: step until burial completes
  for (let step = 0; step < 80 && underB.carryingCorpse; step++) {
    underB.moveCooldown = 0;
    underB.stepGravetenderCustodyLoop(world, npcs, () => {});
  }
  assert.ok(world.honoredNames && world.honoredNames[victimName], 'Expected leftover corpse to be fully buried');

  // Active Undertaker B's empty slab is NOT clearable yet
  assert.strictEqual(world.isTileClearable(sx, sy, npcs), false, 'Active Undertaker slab must be protected from Clear');

  // Calling loss releases slab ownership -> empty abandoned slab becomes clearable!
  underB.calling = 'Villager';
  world.releaseUndertakerClaims(underB.id, npcs);
  assert.strictEqual(st.morgueOwnerId, 0, 'Expected morgueOwnerId=0 after calling loss');
  assert.strictEqual(world.isTileClearable(sx, sy, npcs), true, 'Empty abandoned Morgue Slab must be clearable');

  // Clear tool removes indoor slab cleanly -> restores WOOD_FLOOR, keeps isIndoors/roomId, salvages +1 stone
  world.clearGrid[sIdx] = 1;
  world._clearTileCount = 1;
  heir.x = sx + 1;
  heir.y = sy;
  heir.inventory = { berries: 0, wood: 0, stone: 0 };
  const clearedSlab = heir.stepClearMarkedTile(world, npcs);
  assert.strictEqual(clearedSlab, true, 'Expected stepClearMarkedTile to remove abandoned empty Morgue Slab');
  assert.strictEqual(world.grid[sy][sx].type, T.WOOD_FLOOR, 'Expected indoor cleared slab to restore WOOD_FLOOR');
  assert.strictEqual(world.grid[sy][sx].isIndoors, true, 'Expected isIndoors preserved');
  assert.strictEqual(world.grid[sy][sx].roomId, roomId, 'Expected roomId preserved');
  assert.strictEqual(heir.inventory.stone, 1, 'Expected +1 stone salvage from cleared slab');
  console.log('[PASS] Check 3: Undertaker death/calling-loss release, successor handoff & clearable empty indoor slab');
}

run();
