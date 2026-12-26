#!/usr/bin/env node
'use strict';

// v2.4.0a Verification Suite — Housing Overhaul Slice A (Room Roles, Connected Heat & Visual Tiers)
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
assert.strictEqual(Sim.BUILD_VERSION, 'v2.4.0a', 'BUILD_VERSION must be v2.4.0a');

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

// Build a fresh clean world for housing tests
function makeWorld() {
  const w = new Sim.World(null, { mapArchetype: 'classic_valley' });
  w.tickCount = 500;
  w.weather = 'Snow';
  w.ambientTemp = -8;
  clearGrassPatch(w, 10, 10, 65, 35);
  return w;
}

// 2. Estate Tiers (1..4) + Connected Estate Heat + Room Roles
{
  const w = makeWorld();

  // Tier 1: Single timber hut (NO hearth) at x=12..16, y=12..16
  buildBox(w, 12, 12, 16, 16, T.WOOD_WALL, T.WOOD_FLOOR, 14, 16);

  // Tier 2: Single framed homestead WITH hearth at x=20..24, y=12..16
  buildBox(w, 20, 12, 24, 16, T.WOOD_WALL, T.WOOD_FLOOR, 22, 16);
  const t2Hearth = w.createTile(T.HEARTH); t2Hearth.fuel = 120;
  w.grid[14][22] = t2Hearth;

  // Tier 3: 2-room Multi-Room Estate (Hearth + Bedchamber) at x=28..36, y=12..16
  buildBox(w, 28, 12, 32, 16, T.WOOD_WALL, T.WOOD_FLOOR, 30, 16);
  buildBox(w, 32, 12, 36, 16, T.WOOD_WALL, T.WOOD_FLOOR, 32, 14);
  const t3Hearth = w.createTile(T.HEARTH); t3Hearth.fuel = 120;
  w.grid[14][30] = t3Hearth;
  w.grid[14][34] = w.createTile(T.BED);

  // Tier 4: 4-room All-Stone Manor (Hearth + Bedchamber + Larder + Workshop) at x=40..56, y=12..16
  buildBox(w, 40, 12, 44, 16, T.STONE_WALL, T.STONE_FLOOR, 42, 16); // Room A: Hearth
  buildBox(w, 44, 12, 48, 16, T.STONE_WALL, T.STONE_FLOOR, 44, 14); // Room B: Bedchamber
  buildBox(w, 48, 12, 52, 16, T.STONE_WALL, T.STONE_FLOOR, 48, 14); // Room C: Larder
  buildBox(w, 52, 12, 56, 16, T.STONE_WALL, T.STONE_FLOOR, 52, 14); // Room D: Workshop
  const t4Hearth = w.createTile(T.HEARTH); t4Hearth.fuel = 120;
  w.grid[14][42] = t4Hearth;
  w.grid[14][46] = w.createTile(T.BED);
  const t4Crate = w.createTile(T.WOOD_CRATE);
  t4Crate.storage = { berries: 5, rations: 0, wood: 0, stone: 0, grain: 0, smokedMeat: 0, curedLeather: 0, rawMeat: 0, rawHide: 0, rawFish: 0, smokedFish: 0, spoilProgress: 0, dryProgress: 0, meatSmokeProgress: 0, hideTanProgress: 0, fishSmokeProgress: 0 };
  w.grid[14][50] = t4Crate;
  w.grid[14][54] = w.createTile(T.ANVIL);

  w.recalculateRooms();

  const est1 = w.getEstateById(w.getEstateIdForRoom(w.grid[14][14].roomId));
  const est2 = w.getEstateById(w.getEstateIdForRoom(w.grid[14][22].roomId));
  const est3 = w.getEstateById(w.getEstateIdForRoom(w.grid[14][30].roomId));
  const est4 = w.getEstateById(w.getEstateIdForRoom(w.grid[14][42].roomId));

  assert(est1 && est2 && est3 && est4, 'All 4 test estates must resolve');
  assert.strictEqual(est1.tier, 1, `Tier 1 Timber Hut expected, got ${est1.tier} (${est1.tierLabel})`);
  assert.strictEqual(est2.tier, 2, `Tier 2 Framed Homestead expected, got ${est2.tier} (${est2.tierLabel})`);
  assert.strictEqual(est3.tier, 3, `Tier 3 Multi-Room Estate expected, got ${est3.tier} (${est3.tierLabel})`);
  assert.strictEqual(est4.tier, 4, `Tier 4 Stone Manor expected, got ${est4.tier} (${est4.tierLabel})`);
  assert(est1.comfort < est2.comfort && est2.comfort < est3.comfort && est3.comfort < est4.comfort, 'Comfort score must scale strictly across Tiers 1->4');

  // Room roles on Tier 4 Manor
  const rHearth = w.grid[14][42].roomId;
  const rBed = w.grid[14][46].roomId;
  const rLarder = w.grid[14][50].roomId;
  const rWork = w.grid[14][54].roomId;
  assert.strictEqual(w.getRoomRole(rHearth), 'hearth');
  assert.strictEqual(w.getRoomRole(rBed), 'bedchamber');
  assert.strictEqual(w.getRoomRole(rLarder), 'larder');
  assert.strictEqual(w.getRoomRole(rWork), 'workshop');

  // Connected Estate Heat: Hearth lit in Room A -> Bedchamber, Larder, Workshop ALL heated!
  const npc = new Sim.NPC(1, 'Tester', 46, 14, { ageDays: 25 });
  npc.homeRoomId = rHearth;
  npc.houseX = 42; npc.houseY = 14;
  assert.strictEqual(w.roomHasActiveHeat(rBed), true, 'Bedchamber must inherit connected hearth heat');
  assert.strictEqual(w.roomHasActiveHeat(rLarder), true, 'Larder must inherit connected hearth heat');
  assert.strictEqual(w.roomHasActiveHeat(rWork), true, 'Workshop must inherit connected hearth heat');
  assert.strictEqual(npc.roomHasActiveHeat(w, rBed), true, 'NPC.roomHasActiveHeat must agree with World');

  // Extinguish hearth -> ENTIRE estate becomes unheated (preserves v2.2.3d cold-retreat safety!)
  t4Hearth.fuel = 0;
  w._litRoomHearth.fill(0);
  w._litEstateHearth.fill(0);
  assert.strictEqual(w.roomHasActiveHeat(rHearth), false, 'Unlit estate hearth room must be false');
  assert.strictEqual(w.roomHasActiveHeat(rBed), false, 'Unlit estate bedchamber must be false');
  assert.strictEqual(npc.roomHasActiveHeat(w, rBed), false, 'NPC must treat unlit estate wing as unheated');
  t4Hearth.fuel = 120; // restore for save test

  // Larder capacity (+35%) & spoilage (-40%)
  const larderCap = w.getEffectiveStorageCap(t4Crate);
  assert.strictEqual(larderCap, Math.round(T.WOOD_CRATE.cap * 1.35), `Larder cap must be +35%, got ${larderCap}`);
  const outCrate = w.createTile(T.WOOD_CRATE);
  outCrate.temp = 20; outCrate.moisture = 0.2;
  outCrate.storage = { berries: 5, rations: 0, wood: 0, stone: 0, grain: 0, smokedMeat: 0, curedLeather: 0, rawMeat: 0, rawHide: 0, rawFish: 0, smokedFish: 0, spoilProgress: 0, dryProgress: 0, meatSmokeProgress: 0, hideTanProgress: 0, fishSmokeProgress: 0 };
  t4Crate.temp = 20; t4Crate.moisture = 0.2;
  w.grid[20][50] = outCrate;
  assert.strictEqual(w.getEffectiveStorageCap(outCrate), T.WOOD_CRATE.cap, 'Non-larder crate keeps base cap');
  w.stepStoragePhysics(50, 14, t4Crate);
  w.stepStoragePhysics(50, 20, outCrate);
  const spoilRatio = t4Crate.storage.spoilProgress / outCrate.storage.spoilProgress;
  assert(Math.abs(spoilRatio - 0.60) < 0.001, `Larder spoil ratio must be 0.60x (-40%), got ${spoilRatio}`);

  // Workshop +15% bonus
  assert.strictEqual(npc.getHomeWorkshopMult(w, 54, 14), 1.15, 'Home workshop room must grant 1.15x bonus');
  assert.strictEqual(npc.getHomeWorkshopMult(w, 42, 14), 1.0, 'Non-workshop room keeps 1.0x');

  // Bedchamber +25% sleep recovery vs Hearth room
  const sleeperBed = new Sim.NPC(2, 'BedSleeper', 46, 14, { ageDays: 25 });
  const sleeperHearth = new Sim.NPC(3, 'HearthSleeper', 42, 14, { ageDays: 25 });
  for (const s of [sleeperBed, sleeperHearth]) {
    s.homeRoomId = rHearth;
    s.houseX = 42; s.houseY = 14;
    s.isSleeping = true;
    s.energy = 20;
    s.hp = 60; s.maxHp = 100;
    s.hunger = 80; s.warmth = 80;
    s.traits = []; s.traitSet = Object.create(null);
  }
  w.grid[14][42].type = T.BED; // normalize bed type so ONLY room role differs!
  w.grid[14][42].temp = 20; w.grid[14][46].temp = 20;
  w.tickCount = 500;
  sleeperBed.step(w, [sleeperBed, sleeperHearth], () => {});
  sleeperHearth.step(w, [sleeperBed, sleeperHearth], () => {});
  const bedGain = sleeperBed.energy - 20;
  const hearthGain = sleeperHearth.energy - 20;
  assert(bedGain > hearthGain * 1.18, `Bedchamber must recover energy ~25% faster (${bedGain.toFixed(3)} vs ${hearthGain.toFixed(3)})`);

  // Sim.Save round-trip preserves roles, tiers, comfort & connected heat
  w.grid[14][42].type = T.HEARTH; w.grid[14][42].fuel = 120;
  w.recalculateRooms();
  const raw = Sim.Save.serialize(w, [npc]);
  const loaded = Sim.Save.deserialize(raw);
  const lw = loaded.world;
  const lrH = lw.grid[14][42].roomId;
  const lrB = lw.grid[14][46].roomId;
  const lrL = lw.grid[14][50].roomId;
  const lrW = lw.grid[14][54].roomId;
  const lEst4 = lw.getEstateById(lw.getEstateIdForRoom(lrH));
  assert.strictEqual(lEst4.tier, 4, 'Loaded Stone Manor must retain Tier 4');
  assert.strictEqual(lw.getRoomRole(lrB), 'bedchamber', 'Loaded Bedchamber role preserved');
  assert.strictEqual(lw.getRoomRole(lrL), 'larder', 'Loaded Larder role preserved');
  assert.strictEqual(lw.getRoomRole(lrW), 'workshop', 'Loaded Workshop role preserved');
  assert.strictEqual(lw.roomHasActiveHeat(lrB), true, 'Loaded Bedchamber retains connected heat');

  console.log('[PASS] 2. Tiers (1..4), comfort scaling, connected heat, room roles, synergies (+25% bed, -40% spoil/+35% cap, +15% workshop) & Sim.Save OK');
}

console.log('\nALL v2.4.0a HOUSING OVERHAUL SLICE A CHECKS PASSED!');
