#!/usr/bin/env node
'use strict';

// v2.4.0b Verification Suite — Housing Overhaul Slice B (Inheritance, Loft Graduation & Estate Inspector)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeMockCtx() {
  return {
    imageSmoothingEnabled: true, fillStyle: '#000', strokeStyle: '#000', globalAlpha: 1, font: '10px monospace',
    textAlign: 'left', textBaseline: 'alphabetic',
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, clearRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {}, drawImage() {}, fillRect() {}, strokeRect() {}
  };
}

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  createElement: () => ({ width: 256, height: 144, getContext: () => makeMockCtx() })
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

// 1. Parse check all 24 src/*.js files
const allSrc = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
for (const f of allSrc) {
  new vm.Script(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), { filename: f });
}
console.log(`[PASS] 1. vm.Script syntax OK (${allSrc.length}/${allSrc.length} src/*.js)`);

const LOAD_ORDER = [
  'src/config.js',
  'src/meta.js',
  'src/logger.js',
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
  'src/dvr.js'
];
for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.4.0b', 'BUILD_VERSION must be v2.4.0b');
assert.strictEqual(Sim.CD.LOFT_GRAD, 31, 'Sim.CD.LOFT_GRAD must be 31');
assert.strictEqual(Sim.CD.COUNT, 32, 'Sim.CD.COUNT must be 32');

function clearGrassPatch(w, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      w.grid[y][x] = w.createTile(T.GRASS);
    }
  }
}

function buildBox(w, x0, y0, x1, y1, wallType, floorType, doorX, doorY) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const isEdge = x === x0 || x === x1 || y === y0 || y === y1;
      if (isEdge) {
        w.grid[y][x] = w.createTile((x === doorX && y === doorY) ? T.WOOD_DOOR : wallType);
      } else {
        w.grid[y][x] = w.createTile(floorType);
      }
    }
  }
}

function makeNpc(id, name, x, y, world, opts = {}) {
  const n = new Sim.NPC(id, name, x, y, opts.traits || [], opts.ageDays !== undefined ? opts.ageDays : 22, opts.calling || 'Villager');
  n.alive = true;
  n.ageDays = opts.ageDays !== undefined ? opts.ageDays : 22;
  n.calling = opts.calling || 'Villager';
  n.isCommonfolk = Boolean(opts.isCommonfolk);
  n.inLodging = Boolean(opts.inLodging);
  n.lodgingEstateId = opts.lodgingEstateId || 0;
  n.lodgingFloor = opts.lodgingFloor || '';
  n.partnerId = opts.partnerId || 0;
  n.bondPartnerId = opts.bondPartnerId || 0;
  n.bondStage = opts.bondStage || 0;
  n.parentIds = opts.parentIds || null;
  n.childIds = opts.childIds || [];
  n.homeRoomId = opts.homeRoomId || 0;
  n.houseX = opts.houseX !== undefined ? opts.houseX : -1;
  n.houseY = opts.houseY !== undefined ? opts.houseY : -1;
  n._world = world;
  return n;
}

// Helper to build a fresh clean world with 2-room Estate A (Tier 3), 1-room Estate B (Tier 1), and optional Boarding Hall
function makeTestWorld() {
  const logs = [];
  const log = (msg, cat = 'life') => logs.push({ msg, cat });
  const w = new Sim.World();
  w.tickCount = 1000;
  w.day = 5;
  clearGrassPatch(w, 10, 10, 75, 45);

  // Estate A: 2-room Stone/Wood Multi-Room Estate (Tier 3) at (12..24, 12..18)
  buildBox(w, 12, 12, 18, 18, T.STONE_WALL, T.WOOD_FLOOR, 15, 18);
  buildBox(w, 18, 12, 24, 18, T.STONE_WALL, T.WOOD_FLOOR, 18, 15);
  w.grid[14][14] = w.createTile(T.HEARTH);
  w.grid[14][14].fuel = 80;
  w.grid[14][21] = w.createTile(T.BED);

  // Estate B: 1-room Timber Hut (Tier 1) at (30..35, 12..17)
  buildBox(w, 30, 12, 35, 17, T.WOOD_WALL, T.WOOD_FLOOR, 32, 17);

  // Estate C: 1-room Framed Homestead (Tier 2) at (42..47, 12..17)
  buildBox(w, 42, 12, 47, 17, T.WOOD_WALL, T.WOOD_FLOOR, 44, 17);
  w.grid[14][44] = w.createTile(T.HEARTH);
  w.grid[14][44].fuel = 50;

  // Boarding Hall (7x5 outer -> 5x3 = 15 interior tiles) at (52..58, 12..16)
  buildBox(w, 52, 12, 58, 16, T.WOOD_WALL, T.WOOD_FLOOR, 55, 16);
  w.grid[14][54] = w.createTile(T.LOFT_STAIRS);
  w.grid[14][56] = w.createTile(T.HEARTH);
  w.grid[14][56].fuel = 60;

  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const rmA = w.grid[15][15].roomId;
  const rmB = w.grid[14][32].roomId;
  const rmC = w.grid[14][45].roomId;
  const rmHall = w.grid[15][55].roomId;
  const eidA = w.getEstateIdForRoom(rmA);
  const eidB = w.getEstateIdForRoom(rmB);
  const eidC = w.getEstateIdForRoom(rmC);
  const eidHall = w.getEstateIdForRoom(rmHall);
  assert(eidA > 0 && eidB > 0 && eidC > 0 && eidHall > 0, 'All test estates must be enclosed');
  assert(w.getEstateById(eidA).tier > w.getEstateById(eidB).tier, 'Estate A must outrank Estate B');
  assert(w.getEstateById(eidHall).isBoardingHall, 'Boarding Hall must be detected');

  return { w, logs, log, rmA, rmB, rmC, rmHall, eidA, eidB, eidC, eidHall };
}

// 2. Test 1 — Marriage Consolidation & Civic Vacancy
{
  const { w, log, rmA, rmB, eidA, eidB } = makeTestWorld();
  const alice = makeNpc(1, 'Alice', 15, 15, w, { homeRoomId: rmA, houseX: 15, houseY: 15, bondStage: 2, bondPartnerId: 2 });
  const bob = makeNpc(2, 'Bob', 32, 14, w, { homeRoomId: rmB, houseX: 32, houseY: 14, bondStage: 2, bondPartnerId: 1 });
  const kid = makeNpc(3, 'Pip', 33, 14, w, { ageDays: 6, parentIds: [1, 2], homeRoomId: rmB, houseX: 33, houseY: 14 });
  const npcs = [alice, bob, kid];
  w._npcsRef = npcs;
  w.refreshEstateResidentCache(npcs);

  // Merge initiated by lower-tier partner Bob -> must still consolidate into higher-tier Estate A!
  bob.mergeHouseholds(w, npcs, alice, log);
  w.refreshEstateResidentCache(npcs);

  assert.strictEqual(w.getEstateIdForRoom(alice.homeRoomId), eidA, 'Alice stays in higher-tier Estate A');
  assert.strictEqual(w.getEstateIdForRoom(bob.homeRoomId), eidA, 'Bob moves into higher-tier Estate A');
  assert.strictEqual(w.getEstateIdForRoom(kid.homeRoomId), eidA, 'Dependent child consolidates into Estate A');

  const estB = w.getEstateById(eidB);
  const resB = w.getEstateResidentsInfo(eidB, npcs);
  assert.strictEqual(estB.isVacant, true, 'Vacated Estate B must be marked isVacant');
  assert.strictEqual(estB.owners.length, 0, 'Vacated Estate B must have owners = []');
  assert.strictEqual(resB.isVacant, true, 'Resident cache must report Estate B as vacant');
  assert.strictEqual(estB.tier, 1, 'Vacated Estate B preserves tier');
  console.log('[PASS] 2. Marriage consolidation moves couple+child to higher-tier estate & marks vacated hut Civic Vacancy');
}

// 3. Test 2 — Death Inheritance Priority (spouse -> eldest child -> Civic Vacancy)
{
  // 2a: Spouse priority over child
  const { w, logs, log, rmA, rmB, rmC, eidA, eidB, eidC } = makeTestWorld();
  const dad = makeNpc(1, 'Alden', 15, 15, w, { ageDays: 50, homeRoomId: rmA, houseX: 15, houseY: 15, partnerId: 2, bondPartnerId: 2, bondStage: 3, childIds: [3, 4] });
  const mom = makeNpc(2, 'Bera', 16, 15, w, { ageDays: 48, homeRoomId: rmA, houseX: 16, houseY: 15, partnerId: 1, bondPartnerId: 1, bondStage: 3, childIds: [3, 4] });
  const eldest = makeNpc(3, 'Cade', 32, 14, w, { ageDays: 24, parentIds: [1, 2], homeRoomId: 0 });
  const younger = makeNpc(4, 'Dina', 33, 14, w, { ageDays: 19, parentIds: [1, 2], homeRoomId: 0 });
  const npcs = [dad, mom, eldest, younger];
  w._npcsRef = npcs;
  for (const n of npcs) n._npcs = npcs;
  w.refreshEstateResidentCache(npcs);

  dad.die('Old age', log, w, 'natural');
  w.refreshEstateResidentCache(npcs);
  assert.strictEqual(w.getEstateById(eidA).isVacant, false, 'Estate A stays occupied when spouse inherits');
  assert(w.getEstateById(eidA).owners.includes(mom.id), 'Spouse must own Estate A');
  assert(logs.some(l => l.msg === `Estate #${eidA} passed to Bera.`), 'Expected spouse inheritance log');

  // 2b: Eldest child priority when widowed
  logs.length = 0;
  mom.die('Old age', log, w, 'natural');
  w.refreshEstateResidentCache(npcs);
  assert.strictEqual(w.getEstateIdForRoom(eldest.homeRoomId), eidA, 'Eldest child inherits and moves into Estate A');
  assert(w.getEstateById(eidA).owners.includes(eldest.id), 'Eldest child listed as Estate A owner');
  assert(logs.some(l => l.msg === `Estate #${eidA} passed to Cade.`), 'Expected eldest child inheritance log');

  // 2c: No heirs -> Civic Vacancy
  logs.length = 0;
  const loner = makeNpc(5, 'Eamon', 45, 14, w, { ageDays: 60, homeRoomId: rmC, houseX: 45, houseY: 14 });
  npcs.push(loner);
  loner._npcs = npcs;
  w._estateResCacheTick = -999;
  w.refreshEstateResidentCache(npcs);
  loner.die('Old age', log, w, 'natural');
  w._estateResCacheTick = -999;
  w.refreshEstateResidentCache(npcs);

  const estC = w.getEstateById(eidC);
  assert.strictEqual(estC.isVacant, true, 'Childless owner death must mark Estate C vacant');
  assert.strictEqual(estC.owners.length, 0, 'Vacant Estate C owners must be empty');
  assert.strictEqual(estC.tier, 2, 'Vacant Estate C preserves built tier');
  assert(estC.hasHearth, 'Vacant Estate C preserves hearth');
  assert(logs.some(l => l.msg === `Estate #${eidC} fell vacant.`), 'Expected vacancy chronicle log');
  console.log('[PASS] 3. Death inheritance follows spouse -> eldest child -> Civic Vacancy');
}

// 4. Test 3 — Boarding-Loft Graduation (Priority 1 Vacancy + Priority 2 Timber Hut)
{
  const { w, logs, log, rmB, rmHall, eidA, eidB, eidC, eidHall } = makeTestWorld();
  const hallObj = w.boardingHalls.find(h => h.estateId === eidHall);
  assert(hallObj, 'Boarding hall descriptor must exist');

  // Occupy A and C so only B is vacant
  const keeperA = makeNpc(1, 'Gwen', 15, 15, w, { homeRoomId: w.grid[15][15].roomId, houseX: 15, houseY: 15 });
  const keeperC = makeNpc(2, 'Hugh', 45, 14, w, { homeRoomId: w.grid[14][45].roomId, houseX: 45, houseY: 14 });
  // Mark B vacant explicitly
  w.markEstateVacant(eidB, [keeperA, keeperC], null, '');
  const lodger1 = makeNpc(3, 'Ivor', 54, 14, w, {
    calling: 'Mason', isCommonfolk: true, inLodging: true,
    lodgingEstateId: eidHall, lodgingFloor: 'upper',
    homeRoomId: rmHall, houseX: 54, houseY: 14
  });
  const lodger2 = makeNpc(4, 'Juno', 54, 14, w, {
    calling: 'Villager', isCommonfolk: true, inLodging: true,
    lodgingEstateId: eidHall, lodgingFloor: 'lower',
    homeRoomId: rmHall, houseX: 54, houseY: 14
  });
  const npcs = [keeperA, keeperC, lodger1, lodger2];
  w._npcsRef = npcs;
  w.refreshEstateResidentCache(npcs);

  const occBefore = w.getBoardingHallOccupants(eidHall, npcs);
  assert.strictEqual(occBefore.upper.length + occBefore.lower.length, 2, 'Boarding hall starts with 2 lodged residents');

  const gradCount = w.evaluateBoardingLoftGraduation(npcs, log);
  w.refreshEstateResidentCache(npcs);

  assert.strictEqual(gradCount, 1, 'Only calling-holding lodger should graduate');
  assert.strictEqual(w.getEstateIdForRoom(lodger1.homeRoomId), eidB, 'Graduated lodger claims vacant Estate B');
  assert.strictEqual(lodger1.inLodging, false, 'Graduated lodger clears inLodging');
  assert.strictEqual(lodger1.lodgingEstateId, 0, 'Graduated lodger clears lodgingEstateId');
  assert.strictEqual(lodger1.lodgingFloor, '', 'Graduated lodger clears lodgingFloor');
  assert.strictEqual(lodger1.isCommonfolk, false, 'Graduated lodger promotes out of Commonfolk');
  assert.strictEqual(w.getEstateById(eidB).isVacant, false, 'Claimed Estate B no longer vacant');
  assert(w.getEstateById(eidB).owners.includes(lodger1.id), 'Claimed Estate B lists lodger as owner');

  const occAfter = w.getBoardingHallOccupants(eidHall, npcs);
  assert.strictEqual(occAfter.upper.length + occAfter.lower.length, 1, 'Boarding hall occupancy decremented cleanly');
  assert.strictEqual(lodger2.inLodging, true, 'Unqualified lodger stays in Boarding Loft');

  // Priority 2: no vacancies left -> calling lodger with timber stakes a new Tier 1 Timber Hut
  lodger2.calling = 'Hunter';
  lodger2.inventory.wood = 8;
  lodger2.setCd(Sim.CD.LOFT_GRAD, 0);
  w.spawnAnchorX = 35;
  w.spawnAnchorY = 30;
  clearGrassPatch(w, 15, 22, 65, 44);
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  const gradCount2 = w.evaluateBoardingLoftGraduation(npcs, log);
  if (lodger2.homeProject) {
    assert.strictEqual(gradCount2, 1, 'Priority 2 graduate should count');
    assert.strictEqual(lodger2.inLodging, false, 'Priority 2 graduate clears inLodging');
    assert.strictEqual(lodger2.lodgingEstateId, 0, 'Priority 2 graduate clears lodgingEstateId');
    assert.strictEqual(lodger2.isCommonfolk, false, 'Priority 2 graduate promotes out of Commonfolk');
  } else {
    assert.fail('Expected Priority 2 graduate to stake a new Tier 1 Timber Hut on open grass');
  }
  console.log('[PASS] 4. Boarding-Loft graduation claims open vacancy first, stakes new hut when none exist, and updates occupancy');
}

// 5. Test 4 — Sim.Save Round-Trip
{
  const { w, rmA, rmB, eidA, eidB } = makeTestWorld();
  const owner = makeNpc(1, 'Kael', 15, 15, w, { homeRoomId: rmA, houseX: 15, houseY: 15 });
  const npcs = [owner];
  w._npcsRef = npcs;
  w.refreshEstateResidentCache(npcs);
  w.markEstateVacant(eidB, npcs, null, '');
  w.refreshEstateResidentCache(npcs);

  const raw = JSON.stringify(Sim.Save.serialize(w, npcs));
  const restored = Sim.Save.deserialize(raw);
  const rW = restored.world;
  const rNpcs = restored.npcs;
  const rEstA = rW.getEstateById(rW.getEstateIdForRoom(rNpcs[0].homeRoomId));
  const rEstB = rW.getEstateById(eidB);

  assert.strictEqual(rEstA.isVacant, false, 'Restored occupied estate stays non-vacant');
  assert(rEstA.owners.includes(owner.id), 'Restored occupied estate preserves owners');
  assert.strictEqual(rEstB.isVacant, true, 'Restored vacant estate preserves isVacant');
  assert.strictEqual(rEstB.owners.length, 0, 'Restored vacant estate preserves empty owners');
  assert.strictEqual(rW.estateHistory[eidB].isVacant, true, 'Restored estateHistory preserves isVacant');
  assert.strictEqual(rNpcs[0]._cd.length, Sim.CD.COUNT, 'Restored NPC _cd has full Sim.CD.COUNT length');
  console.log('[PASS] 5. Sim.Save round-trip preserves estate vacancy, owners, history & Sim.CD.COUNT');
}

console.log('\nALL v2.4.0b HOUSING SLICE B TESTS PASSED!');
