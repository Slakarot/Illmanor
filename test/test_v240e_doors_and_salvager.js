#!/usr/bin/env node
'use strict';

// v2.4.0e Verification Suite — Door Connectivity Invariant & [Salvager] Trait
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

// 1. Parse check all src/*.js files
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
assert.strictEqual(Sim.BUILD_VERSION, 'v2.4.0e', 'BUILD_VERSION must be v2.4.0e');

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

function countExtDoorsForEstate(w, est) {
  let c = 0;
  for (let y = Math.max(0, est.minY); y <= Math.min(w.h - 1, est.maxY); y++) {
    for (let x = Math.max(0, est.minX); x <= Math.min(w.w - 1, est.maxX); x++) {
      if (!Sim.isAnyDoorTile(w.grid[y][x].type)) continue;
      const isIn = (ax, ay) => w.inBounds(ax, ay) && w.grid[ay][ax].isIndoors && w.getEstateIdForRoom(w.grid[ay][ax].roomId) === est.id;
      const isOut = (ax, ay) => w.inBounds(ax, ay) && !w.grid[ay][ax].isIndoors && w.grid[ay][ax].type.walkable && w.grid[ay][ax].type !== T.WATER;
      if ((isIn(x, y - 1) || isIn(x, y + 1) || isIn(x - 1, y) || isIn(x + 1, y)) &&
          (isOut(x, y - 1) || isOut(x, y + 1) || isOut(x - 1, y) || isOut(x + 1, y))) {
        c++;
      }
    }
  }
  return c;
}

// 2. Test 1 — Door-overwrite prevention during wall building & upgrades
{
  const w = new Sim.World();
  w.tickCount = 500;
  clearGrassPatch(w, 10, 10, 32, 28);
  buildBox(w, 14, 14, 18, 18, T.WOOD_WALL, T.WOOD_FLOOR, 16, 18);
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const mason = new Sim.NPC(1, 'Toren', 16, 19, [], 30, 'Mason');
  mason.traits = ['master_mason'];
  mason.calling = 'Mason';
  mason.homeRoomId = w.grid[16][16].roomId;
  mason.houseX = 16; mason.houseY = 16;
  mason.inventory.stone = 5;
  w._npcsRef = [mason];

  // Point a stone-upgrade project straight over the existing door coordinate (16, 18)
  mason.homeProject = {
    x0: 14, y0: 14, w: 5, h: 5, doorX: 14, doorY: 16,
    useStone: true, styleName: 'Stone Cottage', isAnnex: false, isRepair: false,
    ticksSpent: 0, lastProgressTick: w.tickCount
  };
  for (let i = 0; i < 6; i++) {
    mason.moveCooldown = 0;
    mason.workOnHomeProject(w, [mason], () => {});
  }
  assert(Sim.isAnyDoorTile(w.grid[18][16].type), 'Existing exterior WOOD_DOOR at (16,18) must NEVER be overwritten by walls');
  console.log('[PASS] 2. Existing DOOR tiles are never overwritten during wall building/upgrades');
}

// 3. Test 2 — ensureEstateConnectivity repairs sealed multi-room estate + Sim.Save load auto-repair
{
  const w = new Sim.World();
  w.tickCount = 600;
  clearGrassPatch(w, 10, 10, 40, 30);
  // Build 2-room estate with exterior door at (17, 18) and interior door at (20, 15)
  buildBox(w, 14, 12, 20, 18, T.STONE_WALL, T.WOOD_FLOOR, 17, 18);
  buildBox(w, 20, 12, 26, 18, T.STONE_WALL, T.WOOD_FLOOR, 20, 15);
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  // Brick BOTH doors shut directly (simulating corrupted/legacy save bypassing setTile recalc)
  w.grid[18][17] = w.createTile(T.STONE_WALL);
  w.grid[15][20] = w.createTile(T.STONE_WALL);
  const est = w.getEstateByRoomId(w.grid[15][17].roomId);
  assert.strictEqual(countExtDoorsForEstate(w, est), 0, 'Precondition: estate has 0 exterior doors');

  const repaired = w.ensureEstateConnectivity(est.id);
  assert.strictEqual(repaired, true, 'ensureEstateConnectivity must report repair performed');
  const estAfter = w.getEstateById(est.id);
  assert(countExtDoorsForEstate(w, estAfter) >= 1, 'Repaired estate must have >= 1 exterior door');
  // Verify interior door punched on shared wall x=20, y=13..17
  let hasIntDoor = false;
  for (let y = 13; y <= 17; y++) {
    if (Sim.isAnyDoorTile(w.grid[y][20].type)) hasIntDoor = true;
  }
  assert(hasIntDoor, 'Repaired 2-room estate must have an interior connecting door');

  // Verify Sim.Save auto-repairs bricked manor on load
  w.grid[18][17] = w.createTile(T.STONE_WALL);
  const raw = JSON.stringify(Sim.Save.serialize(w, []));
  const restored = Sim.Save.deserialize(raw);
  const rEst = restored.world.getEstateByRoomId(restored.world.grid[15][17].roomId);
  assert(countExtDoorsForEstate(restored.world, rEst) >= 1, 'Sim.Save.deserialize must auto-repair sealed estate connectivity');
  console.log('[PASS] 3. ensureEstateConnectivity punches exterior & interior doors and auto-repairs on Sim.Save load');
}

// 4. Test 3 — Stalled-site detection (>= 3 days) & [Salvager] reclamation + depot refund
{
  const w = new Sim.World();
  const tpd = Sim.CONFIG.TICKS_PER_DAY || 840;
  w.tickCount = tpd * 4;
  w.day = 5;
  clearGrassPatch(w, 10, 10, 48, 34);

  // Completed intact estate nearby (must NEVER be dismantled by Salvager!)
  buildBox(w, 14, 14, 18, 18, T.WOOD_WALL, T.WOOD_FLOOR, 16, 18);

  // Village crate depot nearby
  w.grid[24][24] = w.createTile(T.WOOD_CRATE);
  w.grid[24][24].storage = { berries: 0, rations: 0, grain: 0, smokedMeat: 0, smokedFish: 0, rawMeat: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, rawHide: 0, curedLeather: 0, herbs: 0, ownerId: 0 };

  // Abandoned unfinished foundation (2 wood walls + 2 stone walls) at (28..32, 18..22)
  w.setTile(28, 18, T.WOOD_WALL);
  w.setTile(29, 18, T.WOOD_WALL);
  w.setTile(30, 18, T.STONE_WALL);
  w.setTile(31, 18, T.STONE_WALL);

  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const owner = new Sim.NPC(1, 'Elda', 16, 16, [], 25, 'Villager');
  owner.traits = [];
  owner.homeProject = {
    x0: 28, y0: 18, w: 5, h: 5, doorX: 30, doorY: 22,
    useStone: false, styleName: 'Wood Cottage', isAnnex: false,
    ticksSpent: 20, lastProgressTick: w.tickCount - tpd * 3 - 5
  };
  const salvager = new Sim.NPC(2, 'Rurik', 28, 19, [], 28, 'Villager');
  salvager.traits = ['salvager'];
  salvager.traitSet = { salvager: 1 };
  salvager.calling = 'Villager';
  salvager.isCommonfolk = false;
  salvager.homeRoomId = w.grid[16][16].roomId;
  salvager.houseX = 16; salvager.houseY = 16;
  salvager.inventory.wood = 0; salvager.inventory.stone = 0;
  const npcs = [owner, salvager];
  w._npcsRef = npcs;

  const flagged = w.evaluateAbandonedBuildSites(npcs, () => {});
  assert.strictEqual(flagged, 1, 'Stalled site (>=3 days) must be flagged salvageable');
  assert.strictEqual(owner.homeProject, null, 'Owner detached from stalled site');
  assert.strictEqual(w.abandonedSites.length, 1, 'World tracks 1 abandoned site');

  const logs = [];
  for (let step = 0; step < 60; step++) {
    salvager.moveCooldown = 0;
    const busy = salvager.stepSalvagerDuty(w, npcs, (m) => logs.push(m));
    if (!busy && w.abandonedSites.length === 0 && (salvager.inventory.wood || 0) === 0 && (salvager.inventory.stone || 0) === 0) break;
  }

  assert.strictEqual(w.abandonedSites.length, 0, 'Salvager must clear abandoned site record');
  for (let x = 28; x <= 31; x++) {
    assert.strictEqual(w.grid[18][x].type, T.GRASS, `Abandoned wall at (${x},18) must be cleared to GRASS`);
  }
  const crateSt = w.grid[24][24].storage;
  assert.strictEqual(crateSt.wood, 2, 'Depot crate must receive 2 recovered wood');
  assert.strictEqual(crateSt.stone, 2, 'Depot crate must receive 2 recovered stone');
  assert(logs.some(m => m.includes('salvaged an abandoned foundation for the village stores.')), 'Expected concise salvage chronicle log');
  assert.strictEqual(w.grid[14][14].type, T.WOOD_WALL, 'Completed intact estate must remain untouched');
  console.log('[PASS] 4. Stalled-site scanner & [Salvager] dismantle walls, refund depot wood/stone, & protect active estates');
}

// 5. Test 4 — Sim.Meta Codex & Sim.Save lastProgressTick round-trip
{
  assert.strictEqual(Sim.Meta.TRAIT_TO_ENTRY.salvager, 'trait_salvager', 'salvager mapped in Sim.Meta.TRAIT_TO_ENTRY');
  assert.strictEqual(Sim.Meta.getTotalCount(), 36, 'Codex must contain 36 entries');
  Sim.Meta.reset();
  assert.strictEqual(Sim.Meta.discoverTrait('salvager'), true, 'discoverTrait(salvager) must unlock entry');
  assert.strictEqual(Boolean(Sim.Meta.getState().discovered.trait_salvager), true, 'trait_salvager recorded in Codex');

  const w = new Sim.World();
  w.tickCount = 1500;
  clearGrassPatch(w, 10, 10, 30, 30);
  const n = new Sim.NPC(1, 'Bryn', 15, 15, [], 22, 'Villager');
  n.homeProject = {
    x0: 18, y0: 18, w: 5, h: 5, doorX: 20, doorY: 22,
    useStone: false, styleName: 'Wood Cottage', isAnnex: false,
    ticksSpent: 10, lastProgressTick: 1234
  };
  w.abandonedSites = [{ id: 7, x0: 12, y0: 12, w: 5, h: 5, doorX: 14, doorY: 16, isAnnex: false, ownerId: 1, lastProgressTick: 500, flaggedTick: 1400, salvageable: true, reason: 'stalled' }];
  const restored = Sim.Save.deserialize(JSON.stringify(Sim.Save.serialize(w, [n])));
  assert.strictEqual(restored.npcs[0].homeProject.lastProgressTick, 1234, 'Sim.Save must round-trip homeProject.lastProgressTick');
  assert.strictEqual(restored.world.abandonedSites.length, 1, 'Sim.Save must round-trip abandonedSites');
  assert.strictEqual(restored.world.abandonedSites[0].lastProgressTick, 500, 'Sim.Save must preserve site lastProgressTick');
  console.log('[PASS] 5. Sim.Meta Codex registers salvager (36 entries) & Sim.Save round-trips lastProgressTick + abandonedSites');
}

console.log('\nALL v2.4.0e DOOR CONNECTIVITY & SALVAGER TESTS PASSED!');
