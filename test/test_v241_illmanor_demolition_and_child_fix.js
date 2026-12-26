#!/usr/bin/env node
'use strict';

// v2.4.1 Verification Suite — Illmanor Rebrand, Encroachment Grievances & Demolition Drama, Child-Doorway Hotfix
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
assert.strictEqual(Sim.BUILD_VERSION, 'v2.4.1', 'BUILD_VERSION must be v2.4.1');
assert.strictEqual(Sim.CD.CHILD_SHELTER, 32, 'Sim.CD.CHILD_SHELTER must be 32');
assert.strictEqual(Sim.CD.COUNT, 33, 'Sim.CD.COUNT must be 33');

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

// 2. Test 1 — Official Rebrand to Illmanor
{
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor'), 'index.html <title> must use Illmanor');
  assert(html.includes('>ILLMANOR<'), 'index.html header brand must use ILLMANOR');
  const w = new Sim.World();
  const report = Sim.Logger.formatReport(w, [], 60);
  assert(report.includes('ILLMANOR — BLACK BOX FLIGHT RECORDER (v2.4.1)'), 'Flight recorder header must use Illmanor (v2.4.1)');
  console.log('[PASS] 2. Illmanor branding verified in index.html & Black Box Flight Recorder');
}

// 3. Test 2 — Child Doorway Ping-Pong & Starvation Preemption
{
  const w = new Sim.World();
  w.tickCount = 2000;
  w.hour = 12.0;
  w.weather = 'Snow';
  w.ambientTemp = -23;
  clearGrassPatch(w, 35, 32, 52, 48);
  buildBox(w, 40, 36, 44, 40, T.WOOD_WALL, T.WOOD_FLOOR, 42, 40);
  w.grid[38][42] = w.createTile(T.HEARTH);
  w.grid[38][42].fuel = 80;
  w.grid[39][40] = w.createTile(T.WOOD_WALL);
  // Village food crate nearby
  w.grid[43][42] = w.createTile(T.WOOD_CRATE);
  w.grid[43][42].storage = { berries: 6, rations: 6, grain: 0, smokedMeat: 0, smokedFish: 0, rawMeat: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, rawHide: 0, curedLeather: 0, herbs: 0, ownerId: 0 };
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const rm = w.grid[39][42].roomId;
  const child = new Sim.NPC(1, 'Estrid', 42, 39, [], 6, 'Youth');
  child.ageDays = 6; child.homeRoomId = rm; child.houseX = 42; child.houseY = 39;
  child.warmth = 100; child.hunger = 65; child.isCommonfolk = false;
  child.inventory.berries = 0; child.inventory.rations = 0;
  const adult = new Sim.NPC(2, 'Tor', 42, 42, [], 30, 'Hunter');
  adult.ageDays = 30; adult.calling = 'Hunter';
  const npcs = [child, adult];
  w._npcsRef = npcs;

  // Step 30 ticks in -23C snow with adult standing outside -> child stays indoors, zero Shadowing!
  for (let i = 0; i < 30; i++) {
    w.tickCount++;
    child.moveCooldown = 0;
    child.stepChildhood(w, npcs, () => {});
    assert(!String(child.action).startsWith('Shadowing '), `Child must not shadow outdoor adult in -23C snow (action="${child.action}")`);
    assert(w.grid[child.y][child.x].isIndoors, 'Child must remain indoors during lethal snow');
  }
  assert(child.onCd(Sim.CD.CHILD_SHELTER, w.tickCount), 'Sim.CD.CHILD_SHELTER must be active');

  // Starving child override (hunger < 25, warmth >= 25) -> seeks food instead of staying trapped indoors!
  child.hunger = 15;
  child.warmth = 80;
  child.inventory.berries = 0;
  child.inventory.rations = 0;
  child.moveCooldown = 0;
  child.stepChildhood(w, npcs, () => {});
  assert(
    /food|store|crate|berry|berries|forag|eating/i.test(child.action || ''),
    `Starving child must override shelter/shadowing to seek food (got action="${child.action}")`
  );
  console.log('[PASS] 3. Child stays indoors in -23C snow (no doorway ping-pong) & starving child overrides to seek food');
}

// 4. Test 3 — Encroachment Grievances, Demolition Charter (Blocked -> Razing & Approved), Dismantling & Depot Refund
{
  const w = new Sim.World();
  w.tickCount = 3000;
  w.day = 10;
  w.season = 'Winter';
  w.hour = 12.0;
  clearGrassPatch(w, 10, 10, 55, 40);

  // Encroaching estate #1 (4x4 outer? use 5x5 so cleanly enclosed)
  buildBox(w, 14, 14, 18, 18, T.WOOD_WALL, T.WOOD_FLOOR, 16, 18);
  // Encroaching estate #2 for clean Approved Charter test
  buildBox(w, 30, 14, 34, 18, T.WOOD_WALL, T.WOOD_FLOOR, 32, 18);
  // Village depot crate
  w.grid[22][22] = w.createTile(T.WOOD_CRATE);
  w.grid[22][22].storage = { berries: 0, rations: 0, grain: 0, smokedMeat: 0, smokedFish: 0, rawMeat: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, rawHide: 0, curedLeather: 0, herbs: 0, ownerId: 0 };
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const rm1 = w.grid[16][16].roomId;
  const rm2 = w.grid[16][32].roomId;
  const est1 = w.getEstateByRoomId(rm1);
  const est2 = w.getEstateByRoomId(rm2);
  est1.encroachedResource = true;
  w.estateHistory[est1.id].encroachedResource = true;
  est2.encroachedResource = true;
  w.estateHistory[est2.id].encroachedResource = true;

  const owner = new Sim.NPC(1, 'Garrick', 16, 16, [], 34, 'Villager');
  owner.traits = ['turf_builder']; owner.traitSet = { turf_builder: 1 };
  owner.homeRoomId = rm1; owner.houseX = 16; owner.houseY = 16;
  const hunter = new Sim.NPC(2, 'Freya', 22, 16, [], 26, 'Hunter');
  hunter.calling = 'Hunter'; hunter.traits = [];
  const alch = new Sim.NPC(3, 'Milo', 23, 16, [], 28, 'Alchemist');
  alch.geniusRole = 'Alchemist'; alch.traits = [];
  const salvager = new Sim.NPC(4, 'Rurik', 16, 19, [], 30, 'Villager');
  salvager.traits = ['salvager']; salvager.traitSet = { salvager: 1 };
  salvager.isCommonfolk = false;
  salvager.inventory.wood = 0; salvager.inventory.stone = 0;
  const owner2 = new Sim.NPC(5, 'Soren', 32, 16, [], 32, 'Villager');
  owner2.traits = ['turf_builder']; owner2.traitSet = { turf_builder: 1 };
  owner2.homeRoomId = rm2; owner2.houseX = 32; owner2.houseY = 16;
  const npcs = [owner, hunter, alch, salvager, owner2];
  w._npcsRef = npcs;
  w._estateResCacheTick = -999;
  w.refreshEstateResidentCache(npcs);

  const logs = [];
  const emitLog = (m) => logs.push(m);
  const startTrust = hunter.getTrust(owner.id);
  w.evaluateEncroachmentGrievances(npcs, emitLog);
  assert(est1.encroachmentGrievance > 0, 'Encroaching estate must accumulate grievance');
  assert(hunter.getTrust(owner.id) < startTrust, 'Impacted villager must lose trust toward encroaching owner');

  // Force BLOCKED Demolition Charter via heavy bribe/lobby bias
  est1.encroachmentGrievance = 8;
  w.council.formed = true;
  w.council.lobbyBias.demolition = { [est1.id]: -8 };
  w.evaluateDemolitionCharterProposal(est1.id, npcs, emitLog, { immediate: true });
  assert.strictEqual(est1.demolitionBlockedCount, 1, 'Blocked charter must increment demolitionBlockedCount');
  assert.strictEqual(est1.condemnedForDemolition, false, 'Blocked charter must not condemn estate yet');
  assert(logs.some(m => m.includes('DEMOLITION CHARTER BLOCKED')), 'Expected blocked charter chronicle log');

  // Breaking point during Winter scarcity -> Village Razing!
  est1.encroachmentGrievance = 11;
  w.evaluateEncroachmentGrievances(npcs, emitLog);
  assert.strictEqual(est1.condemnedForDemolition, true, 'Blocked estate during scarcity must trigger Village Razing');
  assert.strictEqual(owner.homeRoomId, 0, 'Razed estate owner must be evicted');
  assert(logs.some(m => m.includes('VILLAGE RAZING')), 'Expected VILLAGE RAZING chronicle log');

  // [Salvager] dismantles condemned estate walls and refunds wood to village crate
  for (let step = 0; step < 120; step++) {
    salvager.moveCooldown = 0;
    const busy = salvager.stepSalvagerDuty(w, npcs, emitLog);
    if (!busy && w.abandonedSites.length === 0 && (salvager.inventory.wood || 0) === 0 && (salvager.inventory.stone || 0) === 0) break;
  }
  assert(w.grid[14][14].type === T.GRASS && w.grid[18][16].type === T.GRASS, 'Condemned manor walls must be dismantled to GRASS');
  assert(w.grid[22][22].storage.wood > 0, 'Village depot crate must receive refunded timber from condemned manor');
  assert.strictEqual(w.abandonedSites.length, 0, 'Demolition site must be cleared once all walls are dismantled');

  // Clean Approved Demolition Charter test on Estate #2 (re-fetch fresh estate ref after recalc)
  w.activeVoteSession = null;
  const est2Fresh = w.getEstateById(est2.id);
  w.council.lobbyBias.demolition = { [est2Fresh.id]: 8 };
  w.evaluateDemolitionCharterProposal(est2Fresh.id, npcs, emitLog, { immediate: true });
  assert.strictEqual(w.getEstateById(est2.id).condemnedForDemolition, true, 'Approved Demolition Charter must condemn Estate #2');
  assert.strictEqual(owner2.homeRoomId, 0, 'Condemned Estate #2 owner must be evicted');

  console.log('[PASS] 4. Encroachment grievances -> Demolition Charter (Blocked/Approved) -> Village Razing -> dismantle & depot refund');
}

// 5. Test 4 — Sim.Save round-trip for new estate fields
{
  const w = new Sim.World();
  clearGrassPatch(w, 10, 10, 26, 26);
  buildBox(w, 14, 14, 18, 18, T.WOOD_WALL, T.WOOD_FLOOR, 16, 18);
  w.rebuildTileRegistries();
  w.recalculateRooms();
  const est = w.getEstateByRoomId(w.grid[16][16].roomId);
  est.encroachedResource = true;
  est.encroachmentGrievance = 7.5;
  est.condemnedForDemolition = true;
  est.demolitionBlockedCount = 2;
  const h = w.estateHistory[est.id];
  h.encroachedResource = true;
  h.encroachmentGrievance = 7.5;
  h.condemnedForDemolition = true;
  h.demolitionBlockedCount = 2;

  const restored = Sim.Save.deserialize(JSON.stringify(Sim.Save.serialize(w, [])));
  const rh = restored.world.estateHistory[est.id];
  assert.strictEqual(rh.encroachmentGrievance, 7.5, 'encroachmentGrievance round-trip');
  assert.strictEqual(rh.condemnedForDemolition, true, 'condemnedForDemolition round-trip');
  assert.strictEqual(rh.demolitionBlockedCount, 2, 'demolitionBlockedCount round-trip');
  console.log('[PASS] 5. Sim.Save round-trips encroachmentGrievance, condemnedForDemolition & demolitionBlockedCount');
}

console.log('\nALL v2.4.1 ILLMANOR TESTS PASSED!');
