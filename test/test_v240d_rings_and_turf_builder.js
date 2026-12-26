#!/usr/bin/env node
'use strict';

// v2.4.0d Verification Suite — Distance-Based Housing Rings, [Turf-Builder] Trait & Hearth Pad Polish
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
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, setLineDash() {}, clearRect() {},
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

// 1. Syntax check all src/*.js files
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
assert.strictEqual(Sim.BUILD_VERSION, 'v2.4.0d', 'BUILD_VERSION must be v2.4.0d');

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

// 2. Test 1 — Housing ring classification & Inner Core room cap
{
  const w = new Sim.World();
  w.spawnAnchorX = 56;
  w.spawnAnchorY = 34;
  w.mootEstateId = 0;

  const inner = w.getHousingRingInfo(56 + 10, 34);
  const mid = w.getHousingRingInfo(56 + 22, 34);
  const outer = w.getHousingRingInfo(56 + 34, 34);
  assert.strictEqual(inner.ring, 'inner');
  assert.strictEqual(inner.maxW, 5); assert.strictEqual(inner.maxH, 5); assert.strictEqual(inner.maxRooms, 2);
  assert.strictEqual(mid.ring, 'mid');
  assert.strictEqual(mid.maxW, 6); assert.strictEqual(mid.maxH, 6); assert.strictEqual(mid.maxRooms, 3);
  assert.strictEqual(outer.ring, 'outer');
  assert.strictEqual(outer.maxW, 8); assert.strictEqual(outer.maxH, 6); assert.strictEqual(outer.maxRooms, 4);

  // Build 2-room estate inside Inner Core -> annexing a 3rd room must be rejected by ring cap
  clearGrassPatch(w, 40, 20, 75, 48);
  buildBox(w, 50, 30, 54, 34, T.WOOD_WALL, T.WOOD_FLOOR, 52, 34);
  buildBox(w, 54, 30, 58, 34, T.WOOD_WALL, T.WOOD_FLOOR, 54, 32);
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const rmIn = w.grid[32][52].roomId;
  const estIn = w.getEstateByRoomId(rmIn);
  assert.strictEqual(estIn.roomCount, 2, 'Inner test estate starts with 2 rooms');
  const owner = new Sim.NPC(1, 'Maren', 52, 32, [], 28, 'Mason');
  owner.traits = ['master_mason'];
  owner.calling = 'Mason';
  owner.homeRoomId = rmIn; owner.houseX = 52; owner.houseY = 32;
  owner.inventory.wood = 8; owner.inventory.stone = 8;
  w._npcsRef = [owner];
  assert.strictEqual(owner.planAnnexWingProject(w, [owner], () => {}), false, 'Inner Core estate must cap at 2 rooms');

  console.log('[PASS] 2. Housing ring helper classifies Inner/Mid/Outer & enforces Inner Core 2-room cap');
}

// 3. Test 2 — Resource respect vs [Turf-Builder] encroachment + Save round-trip
{
  const w = new Sim.World();
  w.spawnAnchorX = 50;
  w.spawnAnchorY = 34;
  w.mootEstateId = 0;
  w.tickCount = 600;
  w.day = 4;
  clearGrassPatch(w, 10, 8, 100, 58);

  // Dense berry grove + herb patch cluster along the east-mid/outer ring (x=66..74, y=30..38)
  for (let y = 30; y <= 38; y++) {
    for (let x = 66; x <= 74; x++) {
      w.grid[y][x] = w.createTile((x + y) % 2 === 0 ? T.BERRY_BUSH : T.HERB_PATCH);
    }
  }
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const hotScore = w.scorePlotResourceCluster(67, 31, 6, 5);
  const clearScore = w.scorePlotResourceCluster(30, 31, 6, 5);
  assert(hotScore.score >= 4, `Expected high resource score on cluster, got ${hotScore.score}`);
  assert.strictEqual(clearScore.score, 0, 'Expected 0 resource score on open grass');

  const normalNpc = new Sim.NPC(1, 'Nora', 50, 34, [], 25, 'Villager');
  normalNpc.traits = [];
  normalNpc.calling = 'Villager';
  normalNpc.homeRoomId = 0;
  normalNpc.dna.sociability = 0.6;
  normalNpc.dna.caution = 0.3;

  const origRand = Math.random;
  Math.random = () => 0.1;
  try {
    normalNpc.planHomeProject(w, [normalNpc], { x: 50, y: 34 }, () => {});
  } finally {
    Math.random = origRand;
  }
  assert(normalNpc.homeProject, 'Normal villager should stake a plot');
  const normRes = w.scorePlotResourceCluster(normalNpc.homeProject.x0, normalNpc.homeProject.y0, normalNpc.homeProject.w, normalNpc.homeProject.h);
  assert.strictEqual(normalNpc.homeProject.encroachedResource, false, 'Normal villager must not flag encroachedResource');
  assert.strictEqual(normRes.score, 0, `Normal villager should avoid resource cluster (got score=${normRes.score})`);

  // [Turf-Builder] intentionally targets the dense grove/herb cluster
  const logs = [];
  const tbNpc = new Sim.NPC(2, 'Garrick', 50, 34, [], 30, 'Villager');
  tbNpc.traits = ['turf_builder'];
  tbNpc.traitSet = { turf_builder: 1 };
  tbNpc.calling = 'Villager';
  tbNpc.homeRoomId = 0;
  tbNpc.dna.sociability = 0.6;

  // deterministic angle scan hits east ring around cluster
  Math.random = () => 0.25;
  try {
    tbNpc.planHomeProject(w, [tbNpc], { x: 50, y: 34 }, (msg) => logs.push(msg));
  } finally {
    Math.random = origRand;
  }
  assert(tbNpc.homeProject, 'Turf-Builder must stake a plot');
  assert.strictEqual(tbNpc.homeProject.encroachedResource, true, 'Turf-Builder must mark encroachedResource = true');
  assert(tbNpc.action.includes('[Turf-Builder]'), `Expected [Turf-Builder] action intent, got "${tbNpc.action}"`);
  assert(logs.some(m => m.includes('[Turf-Builder]')), 'Expected chronicle log mentioning [Turf-Builder]');

  // Stamp completed estate with encroachedResource & verify Sim.Save round-trip
  const p = tbNpc.homeProject;
  buildBox(w, p.x0, p.y0, p.x0 + p.w - 1, p.y0 + p.h - 1, T.WOOD_WALL, T.WOOD_FLOOR, p.doorX, p.doorY);
  w.rebuildTileRegistries();
  w.recalculateRooms();
  const tbRm = w.grid[p.y0 + 2][p.x0 + 2].roomId;
  const tbEst = w.getEstateByRoomId(tbRm);
  tbEst.encroachedResource = true;
  w.estateHistory[tbEst.id].encroachedResource = true;
  tbNpc.homeRoomId = tbRm; tbNpc.houseX = p.x0 + 2; tbNpc.houseY = p.y0 + 2; tbNpc._graduatedFromLoft = true;
  const restored = Sim.Save.deserialize(JSON.stringify(Sim.Save.serialize(w, [tbNpc])));
  assert.strictEqual(restored.world.estateHistory[tbEst.id].encroachedResource, true, 'Sim.Save must preserve encroachedResource');
  assert.strictEqual(restored.npcs[0]._graduatedFromLoft, true, 'Sim.Save must preserve _graduatedFromLoft');

  console.log('[PASS] 3. Normal villagers respect resource clusters; [Turf-Builder] encroaches, logs intent & persists encroachedResource');
}

// 4. Test 3 — Upsizing from capped Inner Core cottage to Outer Frontier & Civic Vacancy
{
  const w = new Sim.World();
  w.spawnAnchorX = 50;
  w.spawnAnchorY = 34;
  w.mootEstateId = 0;
  clearGrassPatch(w, 6, 6, 104, 60);
  buildBox(w, 46, 30, 50, 34, T.WOOD_WALL, T.WOOD_FLOOR, 48, 34);
  buildBox(w, 50, 30, 54, 34, T.WOOD_WALL, T.WOOD_FLOOR, 50, 32);
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();
  const oldRm = w.grid[32][48].roomId;
  const oldEid = w.getEstateIdForRoom(oldRm);

  const lord = new Sim.NPC(1, 'Cedric', 48, 32, [], 34, 'Mason');
  lord.traits = ['turf_builder'];
  lord.traitSet = { turf_builder: 1 };
  lord.calling = 'Mason';
  lord.homeRoomId = oldRm; lord.houseX = 48; lord.houseY = 32;
  lord.inventory.wood = 6; lord.inventory.stone = 6;
  w._npcsRef = [lord];

  const origRand = Math.random;
  Math.random = () => 0.25;
  try {
    lord.planHomeProject(w, [lord], { x: 50, y: 34 }, () => {}, { forceOuterFrontier: true, isUpsize: true, upsizeFromEstateId: oldEid });
  } finally {
    Math.random = origRand;
  }
  assert(lord.homeProject, 'Upsize must stake Outer Frontier plot');
  const outRing = w.getHousingRingInfo(lord.homeProject.x0 + lord.homeProject.w * 0.5, lord.homeProject.y0 + lord.homeProject.h * 0.5);
  assert.strictEqual(outRing.ring, 'outer', `Upsize plot must be in outer frontier (r=${outRing.r.toFixed(1)})`);
  assert.strictEqual(lord.homeProject.upsizeFromEstateId, oldEid, 'Upsize project remembers previous estate');

  console.log('[PASS] 4. High-status Inner Core owner upsizes cleanly to Outer Frontier plot');
}

// 5. Test 4 — Sim.Meta Codex entry + tightened hearth pad renderer check
{
  assert.strictEqual(Sim.Meta.TRAIT_TO_ENTRY.turf_builder, 'trait_turf_builder', 'turf_builder mapped in Sim.Meta.TRAIT_TO_ENTRY');
  assert.strictEqual(Sim.Meta.getTotalCount(), 35, 'Codex must now contain 35 entries');
  Sim.Meta.reset();
  assert.strictEqual(Sim.Meta.discoverTrait('turf_builder'), true, 'discoverTrait(turf_builder) must unlock entry');
  assert.strictEqual(Boolean(Sim.Meta.getState().discovered.trait_turf_builder), true, 'trait_turf_builder must be marked discovered');

  const w = new Sim.World();
  w.hour = 12.0;
  clearGrassPatch(w, 10, 10, 26, 26);
  buildBox(w, 12, 12, 16, 16, T.WOOD_WALL, T.WOOD_FLOOR, 14, 16);
  w.grid[13][14] = w.createTile(T.HEARTH);
  w.grid[13][14].fuel = 60;
  w.rebuildTileRegistries();
  w._landCompDirty = true;
  if (w.recalculateLandConnectivity) w.recalculateLandConnectivity();
  w.recalculateRooms();

  const bakeOps = [];
  const drawOps = [];
  const mockCanvas = { width: 112 * 16, height: 68 * 16, getContext: () => makeMockCtx(drawOps) };
  const renderer = Sim.initRenderer({
    cfg: Sim.CONFIG, canvas: mockCanvas, ctx: makeMockCtx(drawOps),
    PIN_PALETTE: ['#fbbf24'], PING_COLORS: { life: '#34d399', crime: '#ef4444', build: '#60a5fa' },
    MAX_DEATH_MARKERS: 4, deathMarkers: Array.from({ length: 4 }, () => ({ active: false })),
    MAX_PINGS: 4, pings: Array.from({ length: 4 }, () => ({ active: false })),
    MAX_EUREKA_RINGS: 4, eurekaRings: Array.from({ length: 4 }, () => ({ active: false })),
    MAX_PARTICLES: 16, particles: Array.from({ length: 16 }, () => ({ active: false })),
    S0: 16,
    ATLAS_ROW: { GRASS: 0, DIRT: 1, WATER: 2, INDOOR_PLANKS: 3, INDOOR_STONE: 4, WOOD_WALL: 5, STONE_WALL: 6, HARDWOOD_WALL: 7, ASHLAR_WALL: 8, PROPS: 9 },
    PROP_COL: { DOOR_H: 0, DOOR_V: 1, BED_H: 2, BED_V: 3, HEARTH: 4, CRATE: 5, RACK: 6, GRANARY: 7, TORCH_POST: 8, STONE_BRAZIER: 9, WOOD_BRIDGE: 10, WOOD_BRIDGE_H: 11, STONE_BRIDGE: 12, STONE_BRIDGE_H: 13 },
    atlasCanvas: mockCanvas, SNOW_LUT_BASE: Array(16).fill('#dbeafe'), SNOW_LUT_HI: Array(16).fill('#f8fafc'), SNOW_LUT_SHAD: Array(16).fill('#94a3b8'),
    snowAtlasCanvas: mockCanvas, W_TREE_CELL: 16, winterTreeCanvas: mockCanvas,
    terrainCacheCanvas: mockCanvas, tctx: makeMockCtx(bakeOps),
    AUTUMN_LEAF_COLORS: ['#f97316'], lightCanvas: mockCanvas, lightCtx: makeMockCtx(),
    cutoutGlowSprite: mockCanvas, warmGlowSprite: mockCanvas, wildfireGlowSprite: mockCanvas, amberLanternGlowSprite: mockCanvas, goldenTorchGlowSprite: mockCanvas,
    MAX_LIGHTS: 64, _lightX: new Float32Array(64), _lightY: new Float32Array(64), _lightR: new Float32Array(64), _lightKind: new Uint8Array(64),
    _occupiedRooms: new Uint8Array(512), tileHash: (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0,
    ensureSeasonalAtlas: () => {}, reconcileTrackedNpcDeaths: () => {},
    world: w, npcs: [], frameCounter: 1, simSpeed: 1, viewMode: 'normal',
    camX: 0, camY: 0, camZoom: 1, viewW: 112 * 16, viewH: 68 * 16,
    selectedNpc: null, selectedProp: null, selectedEstateId: 0, hoverX: -1, hoverY: -1
  });
  renderer.bakeTerrainCache();
  renderer.draw();
  const bakedColors = new Set(bakeOps.filter(o => o.op === 'fillRect').map(o => o.args[4]));
  assert(bakedColors.has('#334155'), 'Expected dark warm-slate hearth tile base');
  assert(bakedColors.has('#3b4252'), 'Expected tightened 4px ashlar hearth lip south of firebox');
  assert(!bakedColors.has('#7c3f2c'), 'Old 3x3 bright terracotta hearth apron must be gone');

  console.log('[PASS] 5. Sim.Meta Codex registers turf_builder (35 entries) & renderer draws tightened hearth pad');
}

console.log('\nALL v2.4.0d RINGS, TURF-BUILDER & HEARTH PAD TESTS PASSED!');
