'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v291_estates_and_parks.js — Verification suite for v2.9.1 (?v=311):
//   1. All 25 src/*.js parse cleanly via vm.Script; BUILD_VERSION === 'v2.9.1'; index.html ?v=311 & #whats-new-modal
//   2. Estate Renovations: Tier 1 -> Tier 2 (Granite ASHLAR_WALLs, hasStoneChimney, warmth/comfort buffs)
//      and Tier 2 -> Tier 3 (Gilded Manor, porch lanterns, _hasTier3Manor, wealth envy, burglar/extortion priority, Sim.Save round-trip)
//   3. Solid Fences: DECOR_FENCE blocksMovement=true & blocks BFS pathing while benches & flowerbeds stay walkable
//   4. Living Park Life: off-duty villager sits on open bench (energy/psyche recovery, no looping),
//      two neighboring seated villagers spark chat, admiring fountain/statue grants buff + cooldown
//   5. Jail-Desk Fix: workstation/desk placement strictly rejects gaol / custody_cell rooms
//   6. PATCH_NOTES includes v2.9.1..v2.8.16 and shouldAutoShowPatchNotes() triggers cleanly

const loadSim = require('./load_sim');
const ROOT = loadSim.ROOT;
const SRC_ORDER = loadSim.getScriptOrder();

function createSimContext(seed = 911) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(renderer.*|ui.*|main)\.js$/] }).ctx;
}

function clearFlatPatch(world, x0, y0, x1, y1) {
  const T = world._T;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false; t.roomId = 0; t.onFire = false; t.temp = 12;
    }
  }
}

function buildCabin(world, x0, y0, w, h, useStone = false, doorKind = null) {
  const T = world._T;
  const wallT = useStone ? T.STONE_WALL : T.WOOD_WALL;
  const floorT = useStone ? T.STONE_FLOOR : T.WOOD_FLOOR;
  const dx = x0 + (w >> 1);
  const dy = y0 + h - 1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const edge = (x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1);
      if (x === dx && y === dy) world.setTile(x, y, doorKind || T.WOOD_DOOR);
      else if (edge) world.setTile(x, y, wallT);
      else world.setTile(x, y, floorT);
    }
  }
  return { dx, dy, inX: dx, inY: y0 + 2 };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 25 src/*.js parse cleanly, BUILD_VERSION=v2.9.1, index.html ?v=311 & #whats-new-modal', () => {
  for (const rel of SRC_ORDER) {
    new vm.Script(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { filename: rel });
  }
  const ctx = createSimContext(911);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.1');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.1</title>'), 'index.html title must show v2.9.1');
  const matches = html.match(/\?v=311/g) || [];
  assert.ok(matches.length >= 26, `expected >= 26 ?v=311 tags, got ${matches.length}`);
  assert.strictEqual((html.match(/\?v=310/g) || []).length, 0, 'no stale ?v=310 tags should remain');
  assert.ok(html.includes('id="whats-new-modal"'), 'index.html must include #whats-new-modal');
  assert.ok(html.includes('id="menu-version-badge"'), 'index.html must include #menu-version-badge');
});

test('2. Estate Renovations: Tier 1 -> Tier 2 -> Tier 3, buffs, envy, crime target priority & Save round-trip', () => {
  const ctx = createSimContext(912);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(112, 68);
  world._T = T;
  world.day = 14; world.hour = 10; world.tickCount = 12000;
  clearFlatPatch(world, 20, 12, 68, 42);

  // Build home & town depot stocked with Hardwood + Granite (Ashlar)
  const home = buildCabin(world, 30, 20, 5, 5, false);
  world.setTile(32, 21, T.HEARTH);
  world.setTile(31, 22, T.WOOD_CRATE);
  world.setTile(28, 22, T.STOREHOUSE);
  const storeT = world.grid[22][28];
  storeT.storage = { berries: 5, rations: 2, wood: 10, stone: 10, hardwood: 12, ashlar: 12 };
  world._syncTileRegistry(28, 22, storeT);
  world.recalculateRooms();

  const rmId = world.grid[home.inY][home.inX].roomId;
  assert.ok(rmId > 0, 'Home room must be enclosed');
  const est = world.getEstateByRoomId(rmId);
  assert.ok(est, 'Estate must exist');
  assert.strictEqual(est.renovationTier, 1);

  const owner = new Sim.NPC(1, 'Alder', home.inX, home.inY, { ageDays: 30 });
  owner.alive = true; owner.hunger = 90; owner.warmth = 90; owner.psyche = 70;
  owner.homeRoomId = rmId; owner.houseX = home.inX; owner.houseY = home.inY;
  owner.coins = 50; // wealthy enough for both Tier 2 (12) + Tier 3 (24) = 36
  owner.inventory.hardwood = 0; owner.inventory.ashlar = 0;
  est.ownerId = owner.id; est.owners = [owner.id];
  const larderT = world.grid[22][31];
  larderT.storage = { berries: 4, rations: 0, wood: 2, stone: 2, hardwood: 0, ashlar: 0, ownerId: owner.id };

  const poor = new Sim.NPC(2, 'Orin', 32, 25, { ageDays: 28 });
  poor.alive = true; poor.hunger = 80; poor.warmth = 80; poor.psyche = 70; poor.coins = 2;
  poor.addTrait('covetous', null, null);
  const npcs = [owner, poor];
  world._npcsRef = npcs;

  // Upgrade Tier 1 -> Tier 2
  const r2 = owner.tryRenovateHomeEstate(world, npcs, null);
  assert.strictEqual(r2, true, 'Owner should renovate Tier 1 -> Tier 2');
  const est2 = world.getEstateByRoomId(rmId);
  assert.strictEqual(est2.renovationTier, 2);
  assert.strictEqual(est2.hasStoneChimney, true);
  assert.strictEqual(world.grid[20][30].type, T.ASHLAR_WALL, 'Walls should upgrade to cut Granite ASHLAR_WALL');
  assert.strictEqual(owner.coins, 38, 'Should deduct 12 coin for Tier 2');
  assert.strictEqual(world.getVillageStockpileCount('hardwood'), 8, 'Should consume 4 hardwood');
  assert.strictEqual(world.getVillageStockpileCount('ashlar'), 8, 'Should consume 4 ashlar');

  // Verify Tier 3 fails when on cooldown, then succeeds after cooldown expires
  assert.strictEqual(owner.tryRenovateHomeEstate(world, npcs, null), false, 'Cooldown should block instant double-upgrade');
  owner.setCd(Sim.CD.RENOVATE, 0);
  const r3 = owner.tryRenovateHomeEstate(world, npcs, null);
  assert.strictEqual(r3, true, 'Wealthy owner should renovate Tier 2 -> Tier 3 Gilded Manor');
  const est3 = world.getEstateByRoomId(rmId);
  assert.strictEqual(est3.renovationTier, 3);
  assert.strictEqual(world._hasTier3Manor, true, '_hasTier3Manor flag must be true');
  assert.strictEqual(owner.coins, 14, 'Should deduct 24 coin for Tier 3');

  // Verify daily comfort mood buff & Proud status
  owner._comfortBuffDay = 0; owner.psyche = 70; owner.moveCooldown = 0;
  owner.step(world, npcs, null);
  assert.strictEqual(owner._comfortBuffDay, world.day, 'Daily comfort buff should stamp _comfortBuffDay');
  assert.ok(owner.psyche >= 76, `Expected Tier 3 daily comfort psyche boost, got ${owner.psyche}`);

  // Verify wealth envy tick on poor passerby standing on Tier 3 manor yard
  poor.x = 32; poor.y = 25; poor.psyche = 70; poor.darkUrge = 0; poor.moveCooldown = 0;
  const lotAtPoor = world.lotEstateGrid[poor.y * world.w + poor.x];
  assert.strictEqual(lotAtPoor, est3.id, 'Passerby should be on Tier 3 manor lot');
  poor.setCd(Sim.CD.MANOR_ENVY, 0);
  poor.step(world, npcs, null);
  assert.ok(poor.psyche < 70, 'Poor passerby should take wealth envy psyche hit');
  assert.ok(poor.darkUrge > 0, 'Wealth envy should nudge darkUrge upward');

  // Verify Sim.Save round-trip preserves renovationTier=3
  const saved = Sim.Save.serialize(world, npcs, 'test-v291');
  const world2 = new Sim.World(112, 68);
  const loaded = Sim.Save.deserialize(saved, world2);
  const loadedNpcs = Array.isArray(loaded) ? loaded : ((loaded && loaded.npcs) || []);
  world2.recalculateRooms();
  const estReload = world2.getEstateById(est3.id);
  assert.ok(estReload && estReload.renovationTier === 3, 'Save round-trip must preserve renovationTier=3');
  assert.strictEqual(world2._hasTier3Manor, true, 'Reloaded world must rebuild _hasTier3Manor');
  assert.ok(loadedNpcs.length === 2);

  // Verify Covetous burglar prioritizes Tier 3 estate storage over closer Tier 1 storage
  buildCabin(world, 38, 20, 5, 5, false);
  world.setTile(40, 22, T.WOOD_CRATE);
  world.grid[22][40].storage = { berries: 3, rations: 0, wood: 1, stone: 1, ownerId: 99 };
  world.recalculateRooms();
  poor.x = 39; poor.y = 25; // closer to Tier 1 crate (40,22) than Tier 3 crate (31,22)
  poor.dna.caution = 0.2;
  const pilfered = poor.tryCovetousPilfer(world, npcs, null);
  assert.strictEqual(pilfered, true, 'Burglar should act toward a storage target');
  assert.ok(String(poor.action || '').includes('wealthy manor'), `Expected burglar to prioritize Tier 3 manor over closer Tier 1 crate, got: ${poor.action}`);
});

test('3. Solid Fences: DECOR_FENCE blocks movement while benches & flowerbeds remain walkable', () => {
  const ctx = createSimContext(913);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  assert.strictEqual(T.DECOR_FENCE.walkable, false);
  assert.strictEqual(T.DECOR_FENCE.blocksMovement, true);
  assert.strictEqual(T.DECOR_BENCH.walkable, true);
  assert.strictEqual(T.DECOR_FLOWER_BED.walkable, true);

  const world = new Sim.World(112, 68);
  world._T = T;
  clearFlatPatch(world, 20, 20, 40, 35);
  world.setTile(25, 25, T.DECOR_FENCE);
  world.setTile(26, 25, T.DECOR_BENCH);
  world.setTile(27, 25, T.DECOR_FLOWER_BED);

  const npc = new Sim.NPC(1, 'Bram', 24, 25);
  npc.alive = true;
  assert.strictEqual(npc.isPassableForPath(world.grid[25][25]), false, 'Fence must block isPassableForPath');
  assert.strictEqual(npc.isPassableForPath(world.grid[25][26]), true, 'Bench must remain walkable');
  assert.strictEqual(npc.isPassableForPath(world.grid[25][27]), true, 'Flower Bed must remain walkable');
  assert.strictEqual(npc.canStepBetween(world, 24, 25, 25, 25), false, 'Cannot step onto fence');

  // Verify sealed fence pen blocks BFS egress
  for (let x = 30; x <= 32; x++) {
    world.setTile(x, 24, T.DECOR_FENCE);
    world.setTile(x, 26, T.DECOR_FENCE);
  }
  world.setTile(30, 25, T.DECOR_FENCE);
  world.setTile(32, 25, T.DECOR_FENCE);
  npc.x = 31; npc.y = 25;
  assert.strictEqual(npc.canReachTileBFS(world, 35, 25, 16), false, 'Sealed fence pen must block BFS');
});

test('4. Living Park Interactions: bench rest, neighbor chat & fountain/statue admire', () => {
  const ctx = createSimContext(914);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(112, 68);
  world._T = T;
  world.day = 6; world.hour = 14; world.tickCount = 5000;
  clearFlatPatch(world, 20, 20, 40, 35);

  // Place two neighboring benches + a fountain
  world.setTile(25, 25, T.DECOR_BENCH);
  world.setTile(26, 25, T.DECOR_BENCH);
  world.setTile(28, 25, T.DECOR_FOUNTAIN);
  world.playerProps = [
    { id: 1, kind: 'decor_bench', x0: 25, y0: 25, w: 1, h: 1 },
    { id: 2, kind: 'decor_bench', x0: 26, y0: 25, w: 1, h: 1 },
    { id: 3, kind: 'decor_fountain', x0: 28, y0: 25, w: 1, h: 1 }
  ];

  const a = new Sim.NPC(1, 'Elara', 25, 25);
  const b = new Sim.NPC(2, 'Rowan', 26, 25);
  for (const n of [a, b]) {
    n.alive = true; n.hunger = 80; n.warmth = 80; n.energy = 60; n.psyche = 60; n.fun = 50; n.coins = 5;
  }
  const npcs = [a, b];
  world._npcsRef = npcs;

  // Claim & sit on bench 1
  const sa = a.stepBenchRestAndParkAdmire(world, npcs, null);
  assert.strictEqual(sa, true);
  assert.strictEqual(a._benchPropId, 1, 'NPC A should claim bench #1');
  assert.strictEqual(a.action, 'Resting on a park bench');
  // Claim & sit on bench 2 -> should spark chat with NPC A within 2 tiles!
  const sb = b.stepBenchRestAndParkAdmire(world, npcs, null);
  assert.strictEqual(sb, true);
  assert.strictEqual(b._benchPropId, 2, 'NPC B should claim bench #2');
  const trustBefore = b.getTrust(a.id);
  const eBefore = b.energy;
  b.stepBenchRestAndParkAdmire(world, npcs, null);
  assert.ok(b.energy > eBefore, 'Sitting on bench must recover energy');
  assert.ok(b.getTrust(a.id) > trustBefore, 'Neighboring seated villagers must spark social chat (+trust)');

  // Release after bench timer expires (no infinite loop!)
  world.tickCount = a._benchUntil + 1;
  assert.strictEqual(a.stepBenchRestAndParkAdmire(world, npcs, null), false, 'Should release bench cleanly when timer expires');
  assert.strictEqual(a._benchPropId, 0);

  // Admire nearby fountain (with cooldown)
  const c = new Sim.NPC(3, 'Maren', 28, 27);
  c.alive = true; c.hunger = 90; c.warmth = 90; c.energy = 95; c.fun = 85; c.psyche = 60; c.coins = 3;
  const admired = c.stepBenchRestAndParkAdmire(world, [c], null);
  assert.strictEqual(admired, true, 'Villager near fountain should pause to admire or wish');
  assert.ok(c.psyche > 60, 'Admiring fountain must boost psyche');
  assert.ok(c.onCd(Sim.CD.ADMIRE, world.tickCount), 'Admire cooldown must be set');
});

test('5. Jail-Desk Fix: workstation placement strictly rejects jail & custody_cell rooms', () => {
  const ctx = createSimContext(915);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(112, 68);
  world._T = T;
  clearFlatPatch(world, 20, 15, 45, 35);

  const cell = buildCabin(world, 24, 20, 6, 5, true, T.CELL_DOOR);
  world.setTile(25, 21, T.BED);
  world.recalculateRooms();
  const gaolRmId = world.grid[cell.inY][cell.inX].roomId;
  assert.ok(gaolRmId > 0, 'Jail room should exist');
  const gaolEst = world.getEstateByRoomId(gaolRmId);
  assert.ok(gaolEst && gaolEst.isGaol, 'Estate must be classified as gaol');

  const cult = new Sim.NPC(1, 'Talia', 26, 22);
  cult.alive = true; cult.homeRoomId = gaolRmId; cult.geniusRole = 'Cultivator'; cult.cultivatorHarvests = 4;
  assert.strictEqual(cult.isRoomForbiddenForWorkstation(world, gaolRmId, gaolEst, 27, 22), true);
  assert.strictEqual(cult.canPlaceLedgerDeskAt(world, 27, 22, true), false, 'canPlaceLedgerDeskAt must reject jail cell');
  assert.strictEqual(cult.findEstateLedgerFloorSpot(world, gaolEst, 'Cultivator'), null, 'findEstateLedgerFloorSpot must reject jail estate');
  assert.strictEqual(cult.tryCraftEurekaLedgerDesk(world, [cult], null), false, 'Cultivator must NOT craft Seed Ledger in jail');

  // Also test explicit custody_cell role
  const rmObj = world.getRoomById(gaolRmId);
  rmObj.isGaolRoom = false; rmObj.role = 'custody_cell';
  assert.strictEqual(cult.isRoomForbiddenForWorkstation(world, gaolRmId, null, -1, -1), true, 'custody_cell role must be forbidden');
});

test('6. PATCH_NOTES includes v2.9.1..v2.8.16 and version comparison triggers cleanly', () => {
  const ctx = createSimContext(916);
  const { Sim } = ctx;
  const notes = Sim.PATCH_NOTES;
  assert.ok(Array.isArray(notes) && notes.length >= 5);
  const vers = notes.map((n) => n.version);
  for (const v of ['v2.9.1', 'v2.9.0', 'v2.8.18', 'v2.8.17', 'v2.8.16']) {
    assert.ok(vers.includes(v), `PATCH_NOTES must include ${v}`);
  }
  assert.strictEqual(Sim.shouldAutoShowPatchNotes('v2.9.1', ''), true);
  assert.strictEqual(Sim.shouldAutoShowPatchNotes('v2.9.1', null), true);
  assert.strictEqual(Sim.shouldAutoShowPatchNotes('v2.9.1', 'v2.9.0b'), true);
  assert.strictEqual(Sim.shouldAutoShowPatchNotes('v2.9.1', 'v2.9.0'), true);
  assert.strictEqual(Sim.shouldAutoShowPatchNotes('v2.9.1', 'v2.9.1'), false);
  assert.strictEqual(Sim.shouldAutoShowPatchNotes('v2.9.1', 'v2.9.2'), false);
});

console.log(`\nALL ${passed}/6 v2.9.1 TESTS PASSED`);
