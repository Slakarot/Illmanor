'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v288_dollhouse_visuals.js — Verification suite for v2.8.8:
//   1. All 24/24 src/*.js parse cleanly, v2.8.8 / ?v=294
//   2. Dining-table selection skips cramped huts, civic halls, doors & non-floor tiles; picks <=1 walkable tile; tooltip appends '• Dining Table'
//   3. North-wall rack selection picks 1 north perimeter wall above indoor floor, reflects live tools/leather/bottles
//   4. Woodpile tiers (0/1/2/3), [green_thumb] seasonal flowerboxes, [hoarder] corner cluster (distinct from woodpile), [paranoid] shutters/braces
//   5. Zero mutation to world.grid or tile walkability; safe on headless/mocked canvas contexts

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
  const tctx = makeRecordingCtx();
  const App = {
    cfg: ctx.Sim.CONFIG,
    tileTooltipEl: tooltipEl,
    tctx,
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
  return { ctx, Sim: ctx.Sim, App, tooltipEl, tctx };
}

function clearExteriorGrass(w, x0, y0, x1, y1) {
  const T = SimRef.CONFIG.TILES;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      w.setTile(x, y, T.GRASS, null, null, true);
      w.grid[y][x].isIndoors = false;
      w.grid[y][x].playerPropId = 0;
      if (w.roadGrid) w.roadGrid[y * w.w + x] = 0;
      if (w.cemeteryGrid) w.cemeteryGrid[y * w.w + x] = 0;
    }
  }
}

let SimRef = null;

function buildCabin(w, Sim, x0, y0, x1, y1, opts = {}) {
  const T = Sim.CONFIG.TILES;
  clearExteriorGrass(w, x0 - 2, y0 - 2, x1 + 2, y1 + 2);
  const doorX = (opts.doorX !== undefined) ? opts.doorX : ((x0 + x1) >> 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const edge = (x === x0 || x === x1 || y === y0 || y === y1);
      if (edge) {
        w.setTile(x, y, (x === doorX && y === y1) ? T.WOOD_DOOR : (opts.stone ? T.STONE_WALL : T.WOOD_WALL), null, null, true);
      } else {
        w.setTile(x, y, opts.stone ? T.STONE_FLOOR : T.WOOD_FLOOR, null, null, true);
        w.grid[y][x].isIndoors = true;
      }
    }
  }
  if (opts.hearth) {
    w.setTile(x0 + 1, y0 + 1, T.HEARTH, null, null, true);
    w.grid[y0 + 1][x0 + 1].isIndoors = true;
  }
  if (opts.storageWood > 0) {
    w.setTile(x1 - 1, y0 + 1, T.WOOD_CRATE, null, null, true);
    w.grid[y0 + 1][x1 - 1].isIndoors = true;
    w.grid[y0 + 1][x1 - 1].storage = { wood: opts.storageWood, berries: 2 };
  }
  w.recalculateRooms();
  const rmId = w.grid[y0 + 1][x0 + 2] ? w.grid[y0 + 1][x0 + 2].roomId : w.grid[y0 + 1][x0 + 1].roomId;
  const estId = w.structureEstateGrid[y0 * w.w + x0];
  const est = w.getEstateById(estId);
  const rm = w.rooms[rmId - 1];
  if (rm) rm.role = opts.role || 'hearth';
  if (est && opts.civicFlag) est[opts.civicFlag] = true;
  return { est, rm };
}

function snapshotGridWalkability(w) {
  const out = new Uint8Array(w.w * w.h);
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      out[y * w.w + x] = w.grid[y][x].type.id;
    }
  }
  return out;
}

// --- TEST 1: All 24/24 src/*.js parse cleanly, v2.8.8 / ?v=294 ---
{
  const ctx = createSimContext();
  for (let i = SRC_ORDER.length - 3; i < SRC_ORDER.length; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
  }
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.8.8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.8</title>'), 'index.html title must be v2.8.8');
  assert(html.includes('style.css?v=294'), 'style.css must use ?v=294');
  for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=294`), `Missing ${rel}?v=294`);
  console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.8 / ?v=294 verified');
}

// --- TEST 2: Dining-table selection skips cramped huts, civic halls, doors & updates tooltip ---
{
  const { Sim, App, tooltipEl, tctx } = createHarness();
  SimRef = Sim;
  const w = Sim.withSeededRandom('v288-dining', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  // Spacious 5x4 interior cottage (x=10..16, y=10..15)
  const cozy = buildCabin(w, Sim, 10, 10, 16, 15, { hearth: true, storageWood: 6, role: 'hearth' });
  // Cramped 2x2 interior hut (x=22..25, y=10..13) — only 4 bare tiles (3 without hearth), must be skipped
  const tiny = buildCabin(w, Sim, 22, 10, 25, 13, { hearth: true, role: 'hearth' });
  // Civic Tavern hall (x=30..36, y=10..15) — must be skipped
  const civic = buildCabin(w, Sim, 30, 10, 36, 15, { hearth: true, role: 'hearth', civicFlag: 'isTavern' });

  App.world = w;
  App.npcs = [];
  const before = snapshotGridWalkability(w);

  const pos = { x: -1, y: -1 };
  assert.strictEqual(App.findEstateDiningTableTile(w, cozy.est, pos), true, 'Eligible cottage must get dining table');
  assert.strictEqual(w.grid[pos.y][pos.x].type.walkable, true, 'Dining table tile must stay walkable');
  // Must not be orthogonally adjacent to door at (13, 15)
  const dDist = Math.abs(pos.x - 13) + Math.abs(pos.y - 15);
  assert(dDist > 1, `Dining table at (${pos.x},${pos.y}) must not touch doorway (13,15)`);

  assert.strictEqual(App.findEstateDiningTableTile(w, tiny.est, { x: -1, y: -1 }), false, 'Cramped 1-room hut must NOT get dining table');
  assert.strictEqual(App.findEstateDiningTableTile(w, civic.est, { x: -1, y: -1 }), false, 'Civic tavern must NOT get dining table');

  // Bake dollhouse details & confirm tooltip micro-polish + zero grid mutation
  App.bakeEstateDollhouseDetails(tctx, 16, 'Spring');
  assert.strictEqual(App.isDiningTableTile(w, pos.x, pos.y), true);
  App.updateTileHoverTooltip(pos.x, pos.y, 120, 120);
  assert(tooltipEl.innerHTML.includes('Dining Table'), `Expected Dining Table in tooltip, got: ${tooltipEl.innerHTML}`);

  const after = snapshotGridWalkability(w);
  assert.deepStrictEqual(after, before, 'Dollhouse rendering must never mutate world.grid tile types');
  console.log('PASS 2: Dining-table selection, civic/cramped/door exclusions & tooltip verified');
}

// --- TEST 3: North-wall rack reflects live resident tools, leather & amber vials ---
{
  const { Sim, App, tctx } = createHarness();
  SimRef = Sim;
  const w = Sim.withSeededRandom('v288-rack', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  const { est, rm } = buildCabin(w, Sim, 10, 10, 16, 15, { hearth: true, storageWood: 12, role: 'hearth' });
  const resident = new Sim.NPC(1, 'Alder', 13, 12, { ageDays: 24 });
  resident.homeEstateId = est.id;
  resident.homeRoomId = rm.id;
  resident.tool = 'iron_blade';
  resident.inventory.curedLeather = 2;
  resident.inventory.poultice = 1;
  resident.traits = [];
  resident.traitSet = Object.create(null);
  resident.addTrait('green_thumb');
  resident.addTrait('hoarder');
  resident.addTrait('paranoid');

  const sig = App.collectEstateDollhouseSignals(w, est, [resident], {});
  assert.strictEqual(sig.toolRank, 3);
  assert.strictEqual(sig.hasLeather, true);
  assert.strictEqual(sig.hasBottle, true);
  assert.strictEqual(sig.hasGreenThumb, true);
  assert.strictEqual(sig.hasHoarder, true);
  assert.strictEqual(sig.hasParanoid, true);
  assert.strictEqual(sig.storedWood, 12);

  const rackPos = { x: -1, y: -1 };
  assert.strictEqual(App.findRoomNorthWallRackTile(w, est, rm, rackPos), true);
  assert.strictEqual(rackPos.y, 10, 'North-wall rack must mount on north perimeter wall');
  assert.strictEqual(w.grid[rackPos.y + 1][rackPos.x].isIndoors, true);
  const startLen = tctx.rects.length;
  App.drawNorthWallRack(tctx, rackPos.x * 16, rackPos.y * 16, 16, sig);
  assert(tctx.rects.length > startLen + 6, 'North-wall rack must draw rail, blade, leather & vial');
  console.log('PASS 3: North-wall rack selection & live resident gear rendering verified');
}

// --- TEST 4: Dynamic woodpile tiers, seasonal [green_thumb], [hoarder] corner & [paranoid] wall flair ---
{
  const { Sim, App, tctx } = createHarness();
  SimRef = Sim;
  const w = Sim.withSeededRandom('v288-flair', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  const { est, rm } = buildCabin(w, Sim, 10, 10, 16, 15, { hearth: true, storageWood: 10, role: 'hearth' });
  const before = snapshotGridWalkability(w);

  assert.strictEqual(App.getWoodpileTier(0), 0);
  assert.strictEqual(App.getWoodpileTier(1), 1);
  assert.strictEqual(App.getWoodpileTier(3), 1);
  assert.strictEqual(App.getWoodpileTier(4), 2);
  assert.strictEqual(App.getWoodpileTier(8), 2);
  assert.strictEqual(App.getWoodpileTier(9), 3);

  const wp = { x: -1, y: -1 };
  assert.strictEqual(App.findEstateWoodpileTile(w, est, wp), true);
  const wpIdx = wp.y * w.w + wp.x;
  const hc = { x: -1, y: -1 };
  assert.strictEqual(App.findEstateHoarderCornerTile(w, est, wpIdx, hc), true);
  assert(hc.x !== wp.x || hc.y !== wp.y, '[hoarder] corner cluster must not overlap woodpile');
  assert.strictEqual(w.grid[wp.y][wp.x].type.walkable, true);
  assert.strictEqual(w.grid[hc.y][hc.x].type.walkable, true);

  // Draw all 3 woodpile tiers, seasonal flowerboxes, hoarder cluster & paranoid walls cleanly
  for (const tier of [1, 2, 3]) {
    const c = makeRecordingCtx();
    App.drawYardWoodpile(c, 0, 0, 16, tier);
    assert(c.rects.length >= 4);
  }
  const cSpring = makeRecordingCtx();
  const cWinter = makeRecordingCtx();
  App.drawGreenThumbFlowerbox(cSpring, 0, 0, 16, 'Spring');
  App.drawGreenThumbFlowerbox(cWinter, 0, 0, 16, 'Winter');
  assert(cSpring.rects.some((r) => r.fill === '#f472b6'), 'Spring flowerbox must show bright blooms');
  assert(cWinter.rects.some((r) => r.fill === '#cbd5e1'), 'Winter flowerbox must be snow-dusted');

  App.drawHoarderCornerCluster(tctx, hc.x * 16, hc.y * 16, 16);
  const cPara = makeRecordingCtx();
  App.drawParanoidWallDetails(cPara, w, est, 16);
  assert(cPara.rects.some((r) => r.fill === '#0f172a'), '[paranoid] walls must draw dark shuttered slits / corner braces');

  // Headless full bake call safety
  const resident = new Sim.NPC(1, 'Tamsin', 13, 12, { ageDays: 22 });
  resident.homeEstateId = est.id;
  resident.homeRoomId = rm.id;
  resident.traits = [];
  resident.traitSet = Object.create(null);
  resident.addTrait('green_thumb');
  resident.addTrait('hoarder');
  resident.addTrait('paranoid');
  App.world = w;
  App.npcs = [resident];
  assert.doesNotThrow(() => App.bakeEstateDollhouseDetails(null, 16, 'Autumn'));
  assert.doesNotThrow(() => App.bakeEstateDollhouseDetails(tctx, 16, 'Autumn'));
  assert.deepStrictEqual(snapshotGridWalkability(w), before, 'Flair helpers must never mutate world.grid');
  console.log('PASS 4: Woodpile tiers, [green_thumb]/[hoarder]/[paranoid] flair & headless safety verified');
}

console.log('ALL v2.8.8 DOLLHOUSE INTERIORS & YARD FLAIR TESTS PASSED!');
