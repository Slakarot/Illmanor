#!/usr/bin/env node
'use strict';

// v2.4.0c Verification Suite — Distinct Housing Tier Visuals, Room-Role Interiors & Starvation Hotfix
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeMockCtx(recorder = null) {
  const rec = (op, args) => { if (recorder) recorder.push({ op, args }); };
  return {
    imageSmoothingEnabled: true, fillStyle: '#000', strokeStyle: '#000', globalAlpha: 1, font: '10px monospace',
    lineWidth: 1, textAlign: 'left', textBaseline: 'alphabetic', globalCompositeOperation: 'source-over',
    save() { rec('save', []); }, restore() { rec('restore', []); },
    translate() {}, scale() {}, rotate() {}, setLineDash() {},
    clearRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {}, drawImage() { rec('drawImage', []); },
    fillRect(x, y, w, h) { rec('fillRect', [x, y, w, h, this.fillStyle]); },
    strokeRect() {}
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
  'src/dvr.js',
  'src/renderer.js'
];
for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.4.0c', 'BUILD_VERSION must be v2.4.0c');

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

// 2. Test 1 — Emergency eat-from-inventory guard & no foraging while hungry with food in pocket
{
  const w = new Sim.World();
  w.tickCount = 1000;
  w.hour = 12.0;
  clearGrassPatch(w, 10, 10, 35, 30);

  // Put distant crate with rations (triggers Main Cast canEatRawBerriesNow trap before fix)
  w.grid[20][28] = w.createTile(T.WOOD_CRATE);
  w.grid[20][28].storage = { berries: 0, rations: 5, grain: 0, smokedMeat: 0, smokedFish: 0, rawMeat: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, rawHide: 0, curedLeather: 0, herbs: 0, ownerId: 0 };
  // Put ripe berry bush 2 tiles away
  w.grid[15][17] = w.createTile(T.BERRY_BUSH);
  w.grid[15][17].berries = 5;
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const n = new Sim.NPC(1, 'Sera', 15, 15, [], 24, 'Villager');
  n.isCommonfolk = false;
  n.hunger = 12;
  n.warmth = 80;
  n.hp = 90;
  n.inventory.berries = 4;
  n._world = w;
  n._npcs = [n];
  w._npcsRef = [n];
  n.assessSituation(w, [n]);

  assert.strictEqual(n.canEatRawBerriesNow(w), true, 'canEatRawBerriesNow must allow eating below hunger 25');
  n.runActiveDecision(w, [n], () => {}, 'Adult', w.grid[15][15]);
  assert.strictEqual(n.inventory.berries, 3, 'Starving NPC must consume carried berry immediately');
  assert(n.hunger > 25, `Expected hunger > 25 after eating berry, got ${n.hunger}`);
  assert.notStrictEqual(n.action, 'Foraging berries', 'Starving NPC holding berries must not enter Foraging berries');

  // Verify step() reflex guard before starvation damage when hunger === 0
  n.hunger = 0;
  n.hp = 50;
  n.moveCooldown = 5;
  n.inventory.berries = 2;
  n.step(w, [n], () => {});
  assert.strictEqual(n.inventory.berries, 1, 'step() emergency guard must eat carried berry even during moveCooldown');
  assert(n.hunger >= 30, 'step() emergency guard must restore hunger before starvation HP drain');
  assert.strictEqual(n.hp, 50, 'No starvation HP damage when emergency berry was eaten');

  // Verify hunger < 40 with berries skips Foraging berries
  n.hunger = 32;
  n.moveCooldown = 0;
  n.inventory.berries = 2;
  n.assessSituation(w, [n]);
  n.runActiveDecision(w, [n], () => {}, 'Adult', w.grid[15][15]);
  assert.notStrictEqual(n.action, 'Foraging berries', 'Hungry NPC (<40) with carried berries must not forage');

  console.log('[PASS] 2. Emergency eat-from-inventory guard eats immediately (<25) & skips foraging (<40 w/ pocket food)');
}

// 3. Test 2 — Stone-wall gating by estate tier & Mason/Councilor status
{
  const w = new Sim.World();
  w.tickCount = 1200;
  w.day = 10;
  w.hour = 12.0;
  clearGrassPatch(w, 10, 10, 70, 45);

  // 1-room Timber Hut (Tier 1/2)
  buildBox(w, 12, 12, 17, 17, T.WOOD_WALL, T.WOOD_FLOOR, 14, 17);
  w.grid[14][14] = w.createTile(T.HEARTH);
  w.grid[14][14].fuel = 60;

  // 2-room Multi-Room Estate (Tier 3)
  buildBox(w, 25, 12, 31, 18, T.WOOD_WALL, T.WOOD_FLOOR, 28, 18);
  buildBox(w, 31, 12, 37, 18, T.WOOD_WALL, T.WOOD_FLOOR, 31, 15);
  w.grid[14][27] = w.createTile(T.HEARTH);
  w.grid[14][27].fuel = 60;
  w.grid[14][34] = w.createTile(T.BED);

  // 1-room Mason Hut
  buildBox(w, 42, 12, 47, 17, T.WOOD_WALL, T.WOOD_FLOOR, 44, 17);
  // 1-room Councilor Hut
  buildBox(w, 52, 12, 57, 17, T.WOOD_WALL, T.WOOD_FLOOR, 54, 17);

  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const rm1 = w.grid[14][15].roomId;
  const rm2 = w.grid[14][28].roomId;
  const rmM = w.grid[14][44].roomId;
  const rmC = w.grid[14][54].roomId;
  const est1 = w.getEstateByRoomId(rm1);
  const est2 = w.getEstateByRoomId(rm2);
  const estM = w.getEstateByRoomId(rmM);
  const estC = w.getEstateByRoomId(rmC);

  const regular = new Sim.NPC(1, 'Tessa', 15, 15, ['workaholic'], 25, 'Provisioner');
  regular.traits = ['workaholic'];
  regular.calling = 'Provisioner';
  regular.memory.fireFear = 0.9;
  regular.homeRoomId = rm1; regular.houseX = 15; regular.houseY = 15;
  regular.inventory.stone = 5;

  const owner2 = new Sim.NPC(2, 'Orin', 28, 15, [], 30, 'Villager');
  owner2.traits = [];
  owner2.calling = 'Villager';
  owner2.homeRoomId = rm2; owner2.houseX = 28; owner2.houseY = 15;
  owner2.inventory.stone = 5;

  const mason = new Sim.NPC(3, 'Bram', 44, 14, [], 30, 'Mason');
  mason.traits = [];
  mason.calling = 'Mason';
  mason.homeRoomId = rmM; mason.houseX = 44; mason.houseY = 14;
  mason.inventory.stone = 5;

  const reeve = new Sim.NPC(4, 'Hilda', 54, 14, [], 35, 'Villager');
  reeve.traits = [];
  reeve.calling = 'Villager';
  reeve.homeRoomId = rmC; reeve.houseX = 54; reeve.houseY = 14;
  reeve.inventory.stone = 5;
  w.council.formed = true;
  w.council.reeveId = reeve.id;

  const npcs = [regular, owner2, mason, reeve];
  w._npcsRef = npcs;
  w._estateResCacheTick = -999;
  w.refreshEstateResidentCache(npcs);

  assert.strictEqual(regular.wantsStone(), true, 'Provisioner with high fireFear wants stone');
  assert.strictEqual(w.canEstateUseStoneWalls(est1, regular, npcs), false, 'Standard 1-room hut must NOT unlock stone walls');
  assert.strictEqual(w.canEstateUseStoneWalls(est2, owner2, npcs), true, '2+ room estate unlocks stone walls');
  assert.strictEqual(w.canEstateUseStoneWalls(estM, mason, npcs), true, 'Mason 1-room home unlocks stone walls');
  assert.strictEqual(w.canEstateUseStoneWalls(estC, reeve, npcs), true, 'Councilor/Reeve 1-room home unlocks stone walls');

  // Verify regular villager does NOT upgrade 1-room wood walls to stone
  regular.maintainAndFurnishHome(w, npcs, () => {});
  let est1StoneCount = 0;
  for (let y = 12; y <= 17; y++) {
    for (let x = 12; x <= 17; x++) {
      if (w.grid[y][x].type === T.STONE_WALL) est1StoneCount++;
    }
  }
  assert.strictEqual(est1StoneCount, 0, 'Standard 1-room hut must remain timber after maintainAndFurnishHome');

  console.log('[PASS] 3. Stone-wall upgrades gated to 2+ room estates & Mason/Councilor homes');
}

// 4. Test 3 — Renderer smoke test across all 4 tiers & all 4 room roles (day + dusk/night)
{
  const w = new Sim.World();
  w.tickCount = 500;
  w.day = 12;
  w.hour = 21.0; // dusk/night for lit window & doorway lantern pass
  clearGrassPatch(w, 8, 8, 76, 42);

  // Tier 1 Timber Hut
  buildBox(w, 10, 10, 15, 15, T.WOOD_WALL, T.WOOD_FLOOR, 12, 15);
  // Tier 2 Framed Homestead (lit hearth)
  buildBox(w, 18, 10, 23, 15, T.WOOD_WALL, T.WOOD_FLOOR, 20, 15);
  w.grid[12][20] = w.createTile(T.HEARTH); w.grid[12][20].fuel = 80;
  // Tier 3 Multi-Room Estate (hearth + bedchamber + larder)
  buildBox(w, 26, 10, 32, 16, T.WOOD_WALL, T.WOOD_FLOOR, 29, 16);
  buildBox(w, 32, 10, 38, 16, T.WOOD_WALL, T.WOOD_FLOOR, 32, 13);
  w.grid[12][28] = w.createTile(T.HEARTH); w.grid[12][28].fuel = 80;
  w.grid[12][35] = w.createTile(T.BED);
  w.grid[14][35] = w.createTile(T.WOOD_CRATE);
  w.grid[14][35].storage = { berries: 2, rations: 2, grain: 0, smokedMeat: 0, smokedFish: 0, rawMeat: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, rawHide: 0, curedLeather: 0, herbs: 0, ownerId: 0 };
  buildBox(w, 32, 16, 38, 22, T.WOOD_WALL, T.WOOD_FLOOR, 35, 16);
  w.grid[19][35] = w.createTile(T.STONE_GRANARY);
  w.grid[19][35].storage = { berries: 0, rations: 4, grain: 0, smokedMeat: 0, smokedFish: 0, rawMeat: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, rawHide: 0, curedLeather: 0, herbs: 0, ownerId: 0 };
  // Tier 4 Stone Manor (3 rooms, all stone, hearth + workshop w/ anvil & alembic)
  buildBox(w, 44, 10, 50, 16, T.STONE_WALL, T.STONE_FLOOR, 47, 16);
  buildBox(w, 50, 10, 56, 16, T.STONE_WALL, T.STONE_FLOOR, 50, 13);
  buildBox(w, 44, 16, 50, 22, T.STONE_WALL, T.STONE_FLOOR, 47, 16);
  w.grid[12][46] = w.createTile(T.HEARTH); w.grid[12][46].fuel = 80;
  w.grid[12][53] = w.createTile(T.ANVIL);
  w.grid[19][47] = w.createTile(T.ALEMBIC);

  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const lord = new Sim.NPC(1, 'Alaric', 47, 13, [], 35, 'Blacksmith');
  lord.homeRoomId = w.grid[13][47].roomId; lord.houseX = 47; lord.houseY = 13;
  lord.clanId = 1;
  w.clans = [{ id: 1, name: 'Ironoak', color: '#ef4444' }];
  w._clanById = { 1: w.clans[0] };
  w._npcsRef = [lord];
  w._estateResCacheTick = -999;
  w.refreshEstateResidentCache([lord]);

  const bakeOps = [];
  const drawOps = [];
  const mockCanvas = { width: 112 * 16, height: 68 * 16, getContext: () => makeMockCtx(drawOps) };
  const makeParticlePool = (n) => Array.from({ length: n }, () => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1 }));
  const mockApp = {
    cfg: Sim.CONFIG,
    canvas: mockCanvas,
    ctx: makeMockCtx(drawOps),
    PIN_PALETTE: ['#fbbf24'],
    PING_COLORS: { life: '#34d399', crime: '#ef4444', build: '#60a5fa' },
    MAX_DEATH_MARKERS: 8, deathMarkers: Array.from({ length: 8 }, () => ({ active: false })),
    MAX_PINGS: 8, pings: Array.from({ length: 8 }, () => ({ active: false })),
    MAX_EUREKA_RINGS: 4, eurekaRings: Array.from({ length: 4 }, () => ({ active: false })),
    MAX_PARTICLES: 32, particles: makeParticlePool(32),
    S0: 16,
    ATLAS_ROW: { GRASS: 0, DIRT: 1, WATER: 2, INDOOR_PLANKS: 3, INDOOR_STONE: 4, WOOD_WALL: 5, STONE_WALL: 6, HARDWOOD_WALL: 7, ASHLAR_WALL: 8, PROPS: 9 },
    PROP_COL: { DOOR_H: 0, DOOR_V: 1, BED_H: 2, BED_V: 3, HEARTH: 4, CRATE: 5, RACK: 6, GRANARY: 7, TORCH_POST: 8, STONE_BRAZIER: 9, WOOD_BRIDGE: 10, WOOD_BRIDGE_H: 11, STONE_BRIDGE: 12, STONE_BRIDGE_H: 13 },
    atlasCanvas: mockCanvas,
    SNOW_LUT_BASE: Array(16).fill('#dbeafe'),
    SNOW_LUT_HI: Array(16).fill('#f8fafc'),
    SNOW_LUT_SHAD: Array(16).fill('#94a3b8'),
    snowAtlasCanvas: mockCanvas,
    W_TREE_CELL: 16,
    winterTreeCanvas: mockCanvas,
    terrainCacheCanvas: mockCanvas,
    tctx: makeMockCtx(bakeOps),
    AUTUMN_LEAF_COLORS: ['#f97316'],
    lightCanvas: mockCanvas,
    lightCtx: makeMockCtx(),
    cutoutGlowSprite: mockCanvas,
    warmGlowSprite: mockCanvas,
    wildfireGlowSprite: mockCanvas,
    amberLanternGlowSprite: mockCanvas,
    goldenTorchGlowSprite: mockCanvas,
    MAX_LIGHTS: 128,
    _lightX: new Float32Array(128),
    _lightY: new Float32Array(128),
    _lightR: new Float32Array(128),
    _lightKind: new Uint8Array(128),
    _occupiedRooms: new Uint8Array(512),
    tileHash: (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0,
    ensureSeasonalAtlas: () => {},
    reconcileTrackedNpcDeaths: () => {},
    world: w,
    npcs: [lord],
    frameCounter: 10,
    simSpeed: 1,
    viewMode: 'normal',
    camX: 0, camY: 0, camZoom: 1,
    viewW: 112 * 16, viewH: 68 * 16,
    selectedNpc: null, selectedProp: null, selectedEstateId: 0,
    hoverX: -1, hoverY: -1
  };

  const renderer = Sim.initRenderer(mockApp);
  renderer.bakeTerrainCache();
  assert(bakeOps.length > 0, 'bakeTerrainCache must issue draw calls');
  // Verify room-role palette colors executed during bakeTerrainCache
  const bakedColors = new Set(bakeOps.filter(o => o.op === 'fillRect').map(o => o.args[4]));
  assert(bakedColors.has('#7c3f2c'), 'Expected terracotta hearth apron color');
  assert(bakedColors.has('rgba(30, 58, 86, 0.22)'), 'Expected cool slate larder overlay');
  assert(bakedColors.has('rgba(234, 88, 12, 0.22)') || bakedColors.has('rgba(20, 184, 166, 0.22)'), 'Expected workshop calling-bench accent');

  // Night draw pass (lit windows + doorway lantern glow + Tier 4 clan banner + hearth radial floor glow)
  w.hour = 21.0;
  renderer.draw();
  const nightColors = new Set(drawOps.filter(o => o.op === 'fillRect').map(o => o.args[4]));
  assert(nightColors.has('#fbbf24'), 'Expected warm amber window pane glow at night');
  assert(nightColors.has('#ef4444'), 'Expected Tier 4 clan banner pennant color');

  // Daytime draw pass
  drawOps.length = 0;
  w.hour = 12.0;
  renderer.draw();
  assert(drawOps.length > 0, 'Daytime draw() must execute cleanly');

  console.log('[PASS] 4. renderer.js bakeTerrainCache() & draw() cleanly render all 4 housing tiers & 4 room roles');
}

console.log('\nALL v2.4.0c HOUSING VISUALS & STARVATION HOTFIX TESTS PASSED!');
