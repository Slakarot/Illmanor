'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v287b_woven_rugs.js — Verification suite for v2.8.7b:
//   1. All 24/24 src/*.js parse cleanly, v2.8.7b / ?v=293
//   2. Multi-tile bedchamber detects rug tiles (excluding beds/doors/storage) & computes exact cardinal masks
//   3. drawSeamlessBedchamberRug merges shared edges (0..S) & emits trim strictly on unconnected outer edges
//   4. Muted medieval tapestry palette (5 dyes, no legacy neon trims)
//   5. updateTileHoverTooltip appends '• Woven Rug' on rug floor tiles and omits it on non-rug tiles

const ROOT = path.resolve(__dirname, '..');
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui.js', 'src/main.js'
];

function createSimContext(extraGlobals = {}) {
  const ctx = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
    Map, Set, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    performance: { now: () => 1000 },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    ...extraGlobals
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (let i = 0; i < SRC_ORDER.length - 3; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
    vm.runInContext(code, ctx, { filename: SRC_ORDER[i] });
  }
  return ctx;
}

function makeMockElement(id) {
  return {
    id,
    className: '',
    innerHTML: '',
    textContent: '',
    style: {},
    classList: { add() {}, remove() {}, contains() { return false; }, toggle() { return false; } },
    addEventListener() {},
    setAttribute() {},
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
}

function makeRecordingCtx() {
  const rects = [];
  return {
    rects,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    globalAlpha: 1,
    fillRect(x, y, w, h) {
      rects.push({ x, y, w, h, fill: this.fillStyle });
    },
    clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, fill() {}, stroke() {}, save() {}, restore() {}, setLineDash() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    drawImage() {}, fillText() {}, strokeRect() {}
  };
}

function createHarness() {
  const tooltipEl = makeMockElement('tile-hover-tooltip');
  const doc = {
    head: null,
    getElementById(id) { return id === 'tile-hover-tooltip' ? tooltipEl : null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return makeMockElement(''); },
    addEventListener() {}
  };
  const ctx = createSimContext({ document: doc });
  for (const rel of ['src/renderer.js', 'src/ui.js']) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    new vm.Script(code, { filename: rel });
    vm.runInContext(code, ctx, { filename: rel });
  }
  const App = {
    cfg: ctx.Sim.CONFIG,
    tileTooltipEl: tooltipEl,
    S0: 16,
    world: null,
    npcs: [],
    inMainMenu: false,
    activeTab: 'inspector',
    MAX_PARTICLES: 0, particles: [],
    MAX_DEATH_MARKERS: 0, deathMarkers: [],
    MAX_PINGS: 0, pings: [], PING_COLORS: {},
    MAX_EUREKA_RINGS: 0, eurekaRings: [],
    PIN_PALETTE: [],
    camera: { zoom: 1, x: 0, y: 0, followNpcId: 0 },
    chronicleFilters: { all: true, crime: true, drama: true, life: true, season: true, build: false },
    setSelection() {}, clearSelection() {}, setFollowNpc() {}
  };
  ctx.Sim.initRenderer(App);
  ctx.Sim.initUI(App);
  return { ctx, Sim: ctx.Sim, App, tooltipEl };
}

function buildBedchamberTestWorld(Sim) {
  const w = Sim.withSeededRandom('v287b-rugs', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  const T = Sim.CONFIG.TILES;
  // Build a clean 5x4 interior bedchamber (walls at x=10..16, y=10..15 -> interior x=11..15, y=11..14)
  for (let y = 10; y <= 15; y++) {
    for (let x = 10; x <= 16; x++) {
      const isEdge = (x === 10 || x === 16 || y === 10 || y === 15);
      if (isEdge) {
        w.setTile(x, y, (x === 13 && y === 15) ? T.WOOD_DOOR : T.WOOD_WALL, null, null, true);
      } else {
        w.setTile(x, y, T.WOOD_FLOOR, null, null, true);
        w.grid[y][x].isIndoors = true;
      }
    }
  }
  // Place a bed at (11,11) — excluded from rug itself, makes nearby tiles rug-eligible!
  w.setTile(11, 11, T.BED, null, null, true);
  w.grid[11][11].isIndoors = true;
  // Place a storage crate at (15,14) — excluded from rug
  w.setTile(15, 14, T.WOOD_CRATE, null, null, true);
  w.grid[15][14].isIndoors = true;
  w.recalculateRooms();
  const rmId = w.grid[12][13].roomId;
  assert(rmId > 0, 'Expected enclosed roomId');
  const rm = w.rooms[rmId - 1];
  rm.role = 'bedchamber';
  rm.cx = 13;
  rm.cy = 12;
  w.grid[11][11].roomId = rmId;
  w.grid[15][14].roomId = rmId;
  return { w, rm, rmId };
}

// --- TEST 1: All 24/24 src/*.js parse cleanly, v2.8.7b / ?v=293 ---
{
  const ctx = createSimContext();
  for (let i = SRC_ORDER.length - 3; i < SRC_ORDER.length; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
  }
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.8.7b');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.7b</title>'), 'index.html title must be v2.8.7b');
  assert(html.includes('style.css?v=293'), 'style.css must use ?v=293');
  for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=293`), `Missing ${rel}?v=293`);
  console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.7b / ?v=293 verified');
}

// --- TEST 2: Bedchamber rug eligibility & cardinal auto-join mask ---
{
  const { Sim, App } = createHarness();
  const { w, rm } = buildBedchamberTestWorld(Sim);
  App.world = w;

  assert.strictEqual(App.isBedchamberRugTile(w, 11, 11, rm), false, 'Bed tile must NOT draw rug');
  assert.strictEqual(App.isBedchamberRugTile(w, 13, 15, rm), false, 'Door tile must NOT draw rug');
  assert.strictEqual(App.isBedchamberRugTile(w, 15, 14, rm), false, 'Storage crate must NOT draw rug');
  assert.strictEqual(App.isBedchamberRugTile(w, 12, 12, rm), true, 'Floor adjacent to bed & center must be rug');
  assert.strictEqual(App.isBedchamberRugTile(w, 13, 12, rm), true, 'Room center floor must be rug');
  assert.strictEqual(App.isBedchamberRugTile(w, 14, 12, rm), true, 'Floor east of center must be rug');
  assert.strictEqual(App.isBedchamberRugTile(w, 12, 11, rm), true, 'Floor east of bed must be rug');
  assert.strictEqual(App.isBedchamberRugTile(w, 11, 12, rm), true, 'Floor south of bed must be rug');

  // (12,12) has N=(12,11), E=(13,12), S=false, W=(11,12) -> 1|2|8 = 11
  assert.strictEqual(App.getRugNeighborMask(w, 12, 12, rm), 11, 'Unexpected rug mask at (12,12)');
  // (13,12) has N=false, E=(14,12), S=false, W=(12,12) -> 2|8 = 10
  assert.strictEqual(App.getRugNeighborMask(w, 13, 12, rm), 10, 'Unexpected rug mask at center (13,12)');
  // (14,12) has only W=(13,12) -> 8
  assert.strictEqual(App.getRugNeighborMask(w, 14, 12, rm), 8, 'Unexpected rug mask at east end (14,12)');
  console.log('PASS 2: Bedchamber rug eligibility & cardinal auto-join masks verified');
}

// --- TEST 3: Seamless fill bounds (0..S) & outer-only trim ---
{
  const { App } = createHarness();
  const S = 16;
  const pal = App._rugPalette;

  // Isolated rug (mask 0): inset hem (2..14), all 4 trim sides drawn
  const c0 = makeRecordingCtx();
  App.drawSeamlessBedchamberRug(c0, 0, 0, S, 0, 0);
  assert(c0.rects.some((r) => r.fill === pal.outer[0] && r.x === 2 && r.y === 2 && r.w === 12 && r.h === 12));
  assert(c0.rects.filter((r) => r.fill === pal.trim[0]).length === 4, 'Isolated rug must draw 4 outer trim edges');

  // Horizontal middle tile (mask = E|W = 10): full width 0..16, only N & S trim drawn
  const cEW = makeRecordingCtx();
  App.drawSeamlessBedchamberRug(cEW, 0, 0, S, 1, 10);
  assert(cEW.rects.some((r) => r.fill === pal.inner[1] && r.x === 0 && r.w === S), 'Shared E-W edge must span full tile width');
  const ewTrims = cEW.rects.filter((r) => r.fill === pal.trim[1]);
  assert.strictEqual(ewTrims.length, 2, 'Middle E-W tile must draw ONLY N & S trims');
  assert(ewTrims.every((r) => r.w === S && r.h === 1), 'Horizontal trims must run full width across tile');

  // Interior tile surrounded on all 4 sides (mask = 15): full 0..16 x 0..16, ZERO trim lines
  const cAll = makeRecordingCtx();
  App.drawSeamlessBedchamberRug(cAll, 0, 0, S, 2, 15);
  assert(cAll.rects.some((r) => r.fill === pal.inner[2] && r.x === 0 && r.y === 0 && r.w === S && r.h === S));
  assert.strictEqual(cAll.rects.filter((r) => r.fill === pal.trim[2]).length, 0, 'Interior mask=15 tile must draw ZERO outer trim');

  // Corner tile (mask = E|S = 6): only N & W trim drawn
  const cCorner = makeRecordingCtx();
  App.drawSeamlessBedchamberRug(cCorner, 0, 0, S, 3, 6);
  assert.strictEqual(cCorner.rects.filter((r) => r.fill === pal.trim[3]).length, 2, 'NW corner tile must draw ONLY N & W trims');
  console.log('PASS 3: Seamless rug fill bounds (0..S) & outer-only trim verified');
}

// --- TEST 4: Warm medieval tapestry palette (no neon primaries) ---
{
  const { App } = createHarness();
  const pal = App._rugPalette;
  assert.strictEqual(pal.outer.length, 5);
  assert.strictEqual(pal.inner.length, 5);
  assert.strictEqual(pal.trim.length, 5);
  for (const neon of ['#fca5a5', '#93c5fd', '#fde68a', '#991b1b', '#274c77', '#a16207']) {
    assert(!pal.inner.includes(neon) && !pal.trim.includes(neon), `Neon/legacy color ${neon} must be replaced`);
  }
  console.log('PASS 4: Warm 5-dye medieval tapestry palette verified');
}

// --- TEST 5: Hover tooltip appends '• Woven Rug' only on rug floor tiles ---
{
  const { Sim, App, tooltipEl } = createHarness();
  const { w } = buildBedchamberTestWorld(Sim);
  App.world = w;

  App.updateTileHoverTooltip(13, 12, 100, 100);
  assert(tooltipEl.innerHTML.includes('Woven Rug'), 'Rug floor tile tooltip must include Woven Rug');
  App.updateTileHoverTooltip(11, 11, 100, 100);
  assert(!tooltipEl.innerHTML.includes('Woven Rug'), 'Bed tile tooltip must NOT include Woven Rug');
  App.updateTileHoverTooltip(15, 14, 100, 100);
  assert(!tooltipEl.innerHTML.includes('Woven Rug'), 'Storage tile tooltip must NOT include Woven Rug');
  console.log('PASS 5: Hover tooltip "• Woven Rug" micro-polish verified');
}

console.log('ALL v2.8.7b COHESIVE WOVEN RUG TESTS PASSED!');
