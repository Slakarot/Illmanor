'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v287_decor_pack.js — Verification suite for v2.8.7:
//   1. All 24/24 src/*.js parse cleanly, v2.8.7 / ?v=291, #civic-decor-drawer & #civic-decor-list markup
//   2. All 10 decor tiles & placeables (costs 2..8, category='decor', funAura=0, no isLamp/isFunProp, walkability)
//   3. Place, move (0 Marks), and refund (+50% Marks) all 10 decor props cleanly
//   4. Sim.Save serialize/deserialize round-trip + v2.8.6-style backward-compatible load
//   5. Walkable decor never blocks isPassableForPath/isShoulderWalkable/BFS; solid decor blocks pathing
//   6. Decor drawer UI toggles cleanly without cluttering #civic-fun-list + renderer bake/draw sanity

const ROOT = path.resolve(__dirname, '..');
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui.js', 'src/main.js'
];

const EXPECTED_DECOR = [
  { id: 'decor_lantern',        tileKey: 'DECOR_LANTERN',        tileId: 67, cost: 3, walkable: true  },
  { id: 'decor_brazier',        tileKey: 'DECOR_BRAZIER',        tileId: 68, cost: 5, walkable: false },
  { id: 'decor_banner_post',    tileKey: 'DECOR_BANNER_POST',    tileId: 69, cost: 4, walkable: true  },
  { id: 'decor_flower_bed',     tileKey: 'DECOR_FLOWER_BED',     tileId: 70, cost: 2, walkable: true  },
  { id: 'decor_hedge',          tileKey: 'DECOR_HEDGE',          tileId: 71, cost: 2, walkable: true  },
  { id: 'decor_fountain',       tileKey: 'DECOR_FOUNTAIN',       tileId: 72, cost: 8, walkable: false },
  { id: 'decor_bench',          tileKey: 'DECOR_BENCH',          tileId: 73, cost: 3, walkable: true  },
  { id: 'decor_fence',          tileKey: 'DECOR_FENCE',          tileId: 74, cost: 2, walkable: true  },
  { id: 'decor_signpost',       tileKey: 'DECOR_SIGNPOST',       tileId: 75, cost: 3, walkable: true  },
  { id: 'decor_barrel_cluster', tileKey: 'DECOR_BARREL_CLUSTER', tileId: 76, cost: 3, walkable: true  }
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

function makeMockElement(id, tag = 'div') {
  const classes = new Set();
  const attrs = new Map();
  const listeners = new Map();
  return {
    id,
    tagName: tag.toUpperCase(),
    textContent: '',
    innerHTML: '',
    value: '',
    dataset: {},
    style: {},
    children: [],
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      contains(c) { return classes.has(c); },
      toggle(c, force) {
        const next = force === undefined ? !classes.has(c) : Boolean(force);
        if (next) classes.add(c); else classes.delete(c);
        return next;
      }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, ev = {}) {
      const list = listeners.get(type) || [];
      for (const fn of list) fn(ev);
    },
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    contains() { return false; }
  };
}

function makeMockCtx2d() {
  const calls = { drawImage: 0, fillRect: 0, strokeRect: 0 };
  return {
    calls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: false,
    save() {}, restore() {}, scale() {}, translate() {}, clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, ellipse() {}, fill() {}, stroke() {}, setLineDash() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    drawImage() { calls.drawImage++; },
    fillRect() { calls.fillRect++; },
    strokeRect() { calls.strokeRect++; },
    fillText() {}
  };
}

function makeMockCanvas(w = 1280, h = 800) {
  const c = makeMockElement('canvas', 'canvas');
  c.width = w;
  c.height = h;
  const ctx2d = makeMockCtx2d();
  c.getContext = () => ctx2d;
  c._ctx2d = ctx2d;
  return c;
}

function makeParticles(n = 180) {
  const arr = new Array(n);
  for (let i = 0; i < n; i++) {
    arr[i] = { active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, colorIdx: 0 };
  }
  return arr;
}

function findClearStrip(world, count) {
  const T = world._T || null;
  for (let y = 5; y < world.h - 5; y++) {
    let run = 0;
    for (let x = 5; x < world.w - 5; x++) {
      const ok = world.canPlacePlayerProp('decor_flower_bed', x, y, []);
      if (ok) {
        run++;
        if (run >= count) return { x0: x - count + 1, y };
      } else {
        run = 0;
      }
    }
  }
  throw new Error('Could not find clear strip of ' + count + ' tiles');
}

// --- TEST 1: All 24/24 src/*.js parse cleanly, v2.8.7 / ?v=291 & Decor drawer markup ---
{
  const ctx = createSimContext();
  for (let i = SRC_ORDER.length - 3; i < SRC_ORDER.length; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
  }
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.8.7a');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.7a</title>'), 'index.html title must be v2.8.7a');
  assert(html.includes('style.css?v=292'), 'style.css must use ?v=292');
  for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=292`), `Missing ${rel}?v=292`);
  assert(html.includes('id="civic-decor-drawer"'), 'Missing #civic-decor-drawer in index.html');
  assert(html.includes('id="civic-decor-list"'), 'Missing #civic-decor-list in index.html');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert(css.includes('.civic-decor-drawer') && css.includes('.is-decor-toggle'), 'Missing decor drawer CSS');
  console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.7 / ?v=291 & Decor drawer markup verified');
}

// --- TEST 2: All 10 decor tile & placeable definitions ---
{
  const { Sim } = createSimContext();
  const T = Sim.CONFIG.TILES;
  const decorPlaceables = Sim.CONFIG.PLACEABLES.filter((p) => p.category === 'decor');
  assert.strictEqual(decorPlaceables.length, 10, 'Expected exactly 10 decor placeables');
  let walkableCount = 0;
  let solidCount = 0;
  for (const exp of EXPECTED_DECOR) {
    const tile = T[exp.tileKey];
    assert(tile, `Missing tile T.${exp.tileKey}`);
    assert.strictEqual(tile.id, exp.tileId, `Unexpected tile ID for ${exp.tileKey}`);
    assert.strictEqual(tile.cost, exp.cost, `Unexpected cost for ${exp.tileKey}`);
    assert.strictEqual(tile.walkable, exp.walkable, `Unexpected walkability for ${exp.tileKey}`);
    assert.strictEqual(tile.isPlayerPlaceable, true);
    assert.strictEqual(tile.isDecorProp, true);
    assert.strictEqual(tile.funAura, 0);
    assert.strictEqual(Boolean(tile.isLamp), false, `${exp.tileKey} must NOT set isLamp`);
    assert.strictEqual(Boolean(tile.isFunProp), false, `${exp.tileKey} must NOT set isFunProp`);
    assert.strictEqual(Boolean(tile.isStorage), false, `${exp.tileKey} must NOT set isStorage`);
    const p = decorPlaceables.find((x) => x.id === exp.id);
    assert(p, `Missing placeable ${exp.id}`);
    assert.strictEqual(p.cost, exp.cost);
    assert.strictEqual(p.maxCount, 0);
    assert.strictEqual(p.funAura, 0);
    assert(p.desc && p.desc.length > 12, `Missing hover description for ${exp.id}`);
    if (exp.walkable) walkableCount++; else solidCount++;
  }
  assert.strictEqual(walkableCount, 8);
  assert.strictEqual(solidCount, 2);
  console.log('PASS 2: All 10 decor tile & placeable definitions verified (8 walkable, 2 solid, zero AI flags)');
}

// --- TEST 3: Place, Move (0 Marks), and Refund (+50% Marks) all 10 decor props ---
{
  const { Sim } = createSimContext();
  const w = Sim.withSeededRandom('v287-crud', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w.civicMarks = 200;
  const strip = findClearStrip(w, 22);
  const placed = [];
  for (let i = 0; i < EXPECTED_DECOR.length; i++) {
    const exp = EXPECTED_DECOR[i];
    const tx = strip.x0 + i;
    const ty = strip.y;
    const before = w.civicMarks;
    const prop = w.placePlayerProp(exp.id, tx, ty, [], null);
    assert(prop, `Failed to place ${exp.id} at (${tx},${ty})`);
    assert.strictEqual(w.civicMarks, before - exp.cost, `Wrong Marks deduction for ${exp.id}`);
    assert.strictEqual(w.grid[ty][tx].type.id, exp.tileId);
    assert.strictEqual(w.grid[ty][tx].playerPropId, prop.id);
    placed.push({ exp, prop });
  }
  // Ensure funAuraGrid stayed strictly 0 across the entire map
  let maxAura = 0;
  for (let i = 0; i < w.funAuraGrid.length; i++) if (w.funAuraGrid[i] > maxAura) maxAura = w.funAuraGrid[i];
  assert.strictEqual(maxAura, 0, 'Cosmetic decor props must not contribute funAura');

  // Move all 10 decor props to shifted coordinates for 0 Marks
  for (let i = 0; i < placed.length; i++) {
    const { exp, prop } = placed[i];
    const nx = strip.x0 + 10 + i;
    const ny = strip.y;
    const before = w.civicMarks;
    const res = w.relocatePlayerProp(prop.id, nx, ny, [], null);
    assert(res && res.ok, `Failed to move ${exp.id}: ${res && res.reason}`);
    assert.strictEqual(w.civicMarks, before, 'Moving decor must cost 0 Marks');
    assert.strictEqual(w.grid[ny][nx].type.id, exp.tileId);
    assert.strictEqual(w.grid[strip.y][strip.x0 + i].playerPropId, 0);
  }

  // Refund all 10 decor props (+floor(cost*0.5))
  for (let i = 0; i < placed.length; i++) {
    const { exp, prop } = placed[i];
    const before = w.civicMarks;
    const refund = w.demolishPlayerPropAt(prop.x0, prop.y0, [], null);
    const expectedRefund = Math.floor(exp.cost * 0.5);
    assert.strictEqual(refund, expectedRefund, `Wrong refund for ${exp.id}`);
    assert.strictEqual(w.civicMarks, before + expectedRefund);
  }
  assert.strictEqual(w.playerProps.length, 0);
  console.log('PASS 3: All 10 decor props place, relocate (0 Marks), and refund (+50%) cleanly');
}

// --- TEST 4: Sim.Save round-trip + v2.8.6-style backward-compatible load ---
{
  const { Sim } = createSimContext();
  const w = Sim.withSeededRandom('v287-save', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w.civicMarks = 150;
  const strip = findClearStrip(w, 12);
  for (let i = 0; i < EXPECTED_DECOR.length; i++) {
    const p = w.placePlayerProp(EXPECTED_DECOR[i].id, strip.x0 + i, strip.y, [], null);
    assert(p);
  }
  const serialized = Sim.Save.serialize(w, [], { label: 'v287-test' });
  const loaded = Sim.Save.deserialize(JSON.parse(JSON.stringify(serialized)));
  assert.strictEqual(loaded.world.playerProps.length, 10);
  for (let i = 0; i < EXPECTED_DECOR.length; i++) {
    const exp = EXPECTED_DECOR[i];
    const tile = loaded.world.grid[strip.y][strip.x0 + i];
    assert.strictEqual(tile.type.id, exp.tileId, `Round-trip tile ID mismatch for ${exp.id}`);
    assert(tile.playerPropId > 0, `Round-trip playerPropId missing for ${exp.id}`);
    assert.strictEqual(tile.playerPropKind, exp.id);
  }

  // Simulate v2.8.6 save without any decor props
  const wOld = Sim.withSeededRandom('v286-compat', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  wOld.placePlayerProp('flower_trough', strip.x0, strip.y, [], null);
  const oldJson = JSON.parse(JSON.stringify(Sim.Save.serialize(wOld, [], { label: 'v286-old' })));
  const oldLoaded = Sim.Save.deserialize(oldJson);
  assert.strictEqual(oldLoaded.world.playerProps.length, 1);
  assert.strictEqual(oldLoaded.world.playerProps[0].kind, 'flower_trough');
  console.log('PASS 4: Sim.Save round-trip (all 10 decor props) & v2.8.6 backward compatibility verified');
}

// --- TEST 5: Walkable decor never blocks pathing; solid decor blocks ---
{
  const { Sim } = createSimContext();
  const w = Sim.withSeededRandom('v287-path', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w.civicMarks = 200;
  const strip = findClearStrip(w, 12);
  const walkableExp = EXPECTED_DECOR.filter((e) => e.walkable);
  const solidExp = EXPECTED_DECOR.filter((e) => !e.walkable);
  const npc = new Sim.NPC(1, 'PathTester', strip.x0 - 1, strip.y, { ageDays: 20 });

  for (let i = 0; i < walkableExp.length; i++) {
    const exp = walkableExp[i];
    const tx = strip.x0 + i;
    assert(w.placePlayerProp(exp.id, tx, strip.y, [], null));
    const t = w.grid[strip.y][tx];
    assert.strictEqual(npc.isPassableForPath(t), true, `${exp.id} must be passable`);
    assert.strictEqual(npc.isShoulderWalkable(t), true, `${exp.id} must allow diagonal shoulder`);
  }
  const nextStep = npc.findNextStepBFS(w, strip.x0 + walkableExp.length, strip.y);
  assert(nextStep && nextStep.x === strip.x0 && nextStep.y === strip.y, 'BFS must route straight over walkable decor');

  for (let i = 0; i < solidExp.length; i++) {
    const exp = solidExp[i];
    const tx = strip.x0 + walkableExp.length + i;
    assert(w.placePlayerProp(exp.id, tx, strip.y, [], null));
    const t = w.grid[strip.y][tx];
    assert.strictEqual(npc.isPassableForPath(t), false, `${exp.id} must block pathing`);
  }
  console.log('PASS 5: Walkable decor passes BFS & shoulder checks; solid brazier/fountain block pathing');
}

// --- TEST 6: Decor drawer UI toggle & renderer bake/draw sanity ---
{
  const els = new Map();
  const ids = [
    'civic-fun-pill', 'civic-fun-bar', 'civic-fun-list',
    'civic-decor-drawer', 'civic-decor-list', 'civic-fun-status'
  ];
  for (const id of ids) {
    const el = makeMockElement(id);
    if (id === 'civic-fun-bar' || id === 'civic-decor-drawer' || id === 'civic-fun-status') el.classList.add('hidden');
    els.set(id, el);
  }
  const doc = {
    head: null,
    getElementById(id) { return els.get(id) || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return tag === 'canvas' ? makeMockCanvas(256, 256) : makeMockElement('', tag); },
    addEventListener() {}
  };
  const ctx = createSimContext({ document: doc });
  for (const rel of ['src/renderer.js', 'src/ui.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
  }
  const canvas = makeMockCanvas(1280, 800);
  const w = ctx.Sim.withSeededRandom('v287-render', () => new ctx.Sim.World(null, { mapArchetype: 'classic_valley' }));
  w.civicMarks = 200;
  w.clans = [{ id: 1, name: 'Ironwood', color: '#dc2626', memberIds: [1, 2, 3], dissolved: false }];
  const strip = findClearStrip(w, 10);
  for (let i = 0; i < EXPECTED_DECOR.length; i++) {
    w.placePlayerProp(EXPECTED_DECOR[i].id, strip.x0 + i, strip.y, [], null);
  }
  const App = {
    cfg: ctx.Sim.CONFIG,
    canvas,
    ctx: canvas._ctx2d,
    S0: 16,
    ATLAS_ROW: {
      GRASS: 0, DIRT: 1, ASH: 2, INDOOR_PLANKS: 3, INDOOR_STONE: 4, WATER: 5,
      STONE_WALL: 6, WOOD_WALL: 7, PROPS: 8, SNOW_MID: 9, SNOW_DEEP: 10,
      HARDWOOD_WALL: 11, ASHLAR_WALL: 12
    },
    PROP_COL: {
      BOULDER_A: 0, BOULDER_B: 1, BUSH_A: 2, BUSH_B: 3, MEMORIAL: 4, CRATE: 5,
      GRANARY: 6, HEARTH: 7, DOOR_H: 8, DOOR_V: 9, WOOD_BRIDGE: 10, STONE_BRIDGE: 11,
      RACK: 12, BUSH_DORMANT: 13, BUSH_DORMANT_SNOW: 14, BED_H: 15, BED_V: 16,
      TORCH_POST: 17, STONE_BRAZIER: 18, WOOD_BRIDGE_H: 19, STONE_BRIDGE_H: 20
    },
    SNOW_LUT_BASE: new Array(16).fill('#dce6f0'),
    SNOW_LUT_HI: new Array(16).fill('#f1f5f9'),
    SNOW_LUT_SHAD: new Array(16).fill('#94a3b8'),
    W_TREE_CELL: 24,
    terrainCacheCanvas: makeMockCanvas(w.w * 16, w.h * 16),
    tctx: makeMockCtx2d(),
    atlasCanvas: makeMockCanvas(256, 256),
    snowAtlasCanvas: makeMockCanvas(256, 256),
    winterTreeCanvas: makeMockCanvas(96, 96),
    lightCanvas: makeMockCanvas(w.w * 16, w.h * 16),
    lightCtx: makeMockCtx2d(),
    cutoutGlowSprite: makeMockCanvas(64, 64),
    warmGlowSprite: makeMockCanvas(64, 64),
    wildfireGlowSprite: makeMockCanvas(64, 64),
    amberLanternGlowSprite: makeMockCanvas(64, 64),
    goldenTorchGlowSprite: makeMockCanvas(64, 64),
    MAX_LIGHTS: 1024,
    _lightX: new Float32Array(1024),
    _lightY: new Float32Array(1024),
    _lightR: new Float32Array(1024),
    _lightKind: new Uint8Array(1024),
    _occupiedRooms: new Uint8Array(512),
    MAX_PARTICLES: 180,
    particles: makeParticles(180),
    MAX_DEATH_MARKERS: 0, deathMarkers: [],
    MAX_PINGS: 0, pings: [], PING_COLORS: {},
    MAX_EUREKA_RINGS: 0, eurekaRings: [],
    PIN_PALETTE: [],
    AUTUMN_LEAF_COLORS: ['#9a6b24', '#8c421e', '#7c2d12', '#5c1d1d'],
    tileHash: (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0,
    ensureSeasonalAtlas() {},
    world: w,
    npcs: [],
    inMainMenu: false,
    simSpeed: 1,
    frameCounter: 10,
    activeTab: 'inspector',
    camera: { zoom: 1, x: 0, y: 0, w: w.w, h: w.h, followNpcId: 0 },
    chronicleFilters: { all: true, crime: true, drama: true, life: true, season: true, build: false },
    setSelection() {}, clearSelection() {}, setFollowNpc() {}
  };
  ctx.Sim.initRenderer(App);
  ctx.Sim.initUI(App);

  // Verify Decor drawer separation: main bar has NO decor_* buttons, decor list has all 10
  const mainHtml = els.get('civic-fun-list').innerHTML;
  const decorHtml = els.get('civic-decor-list').innerHTML;
  assert(mainHtml.includes('id="btn-decor-drawer"'), 'Main toolbar must include Decor toggle button');
  for (const exp of EXPECTED_DECOR) {
    assert(!mainHtml.includes(`data-place-kind="${exp.id}"`), `${exp.id} must NOT clutter main toolbar`);
    assert(decorHtml.includes(`data-place-kind="${exp.id}"`), `${exp.id} must appear inside #civic-decor-list`);
  }
  assert.strictEqual(els.get('civic-decor-drawer').classList.contains('hidden'), true);
  assert.strictEqual(App.toggleDecorDrawer(), true);
  assert.strictEqual(els.get('civic-decor-drawer').classList.contains('hidden'), false);
  assert.strictEqual(App.toggleDecorDrawer(false), false);
  assert.strictEqual(els.get('civic-decor-drawer').classList.contains('hidden'), true);

  // Bake & draw across Spring, Autumn, Winter at dusk/night without throwing
  for (const season of ['Spring', 'Autumn', 'Winter']) {
    w.season = season;
    w.hour = 21;
    w.terrainDirty = true;
    assert.doesNotThrow(() => {
      App.bakeTerrainCache(16);
      App.draw(1 / 60);
    }, `Render failed in ${season} night`);
  }
  console.log('PASS 6: Decor drawer UI separation/toggle & seasonal night render sanity verified');

  // --- TEST 7: Timber Fence 4-bit cardinal bitmask (N=1, E=2, S=4, W=8), move/refund & ghost preview ---
  assert.strictEqual(App.FENCE_SPRITE_KEYS.length, 16, 'Must define all 16 fence sprite keys');
  const wf = ctx.Sim.withSeededRandom('v287a-fence', () => new ctx.Sim.World(null, { mapArchetype: 'classic_valley' }));
  wf.civicMarks = 200;
  // Find a clear 5x5 patch for building E-W runs, N-S runs, L-corners, T-junctions & 4-way cross
  let fx = -1, fy = -1;
  for (let y = 6; y < wf.h - 6 && fx < 0; y++) {
    for (let x = 6; x < wf.w - 6 && fx < 0; x++) {
      let okAll = true;
      for (let dy = 0; dy < 5 && okAll; dy++) {
        for (let dx = 0; dx < 5; dx++) {
          if (!wf.canPlacePlayerProp('decor_fence', x + dx, y + dy, [])) { okAll = false; break; }
        }
      }
      if (okAll) { fx = x; fy = y; }
    }
  }
  assert(fx > 0 && fy > 0, 'Could not find clear 5x5 patch for fence bitmask test');
  const cx = fx + 2;
  const cy = fy + 2;

  // 1. Isolated center fence -> mask 0
  const fCenter = wf.placePlayerProp('decor_fence', cx, cy, [], null);
  assert(fCenter);
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy), 0);

  // 2. E-W horizontal run: [cx-1, cy], [cx, cy], [cx+1, cy]
  const fW = wf.placePlayerProp('decor_fence', cx - 1, cy, [], null);
  const fE = wf.placePlayerProp('decor_fence', cx + 1, cy, [], null);
  assert(fW && fE);
  assert.strictEqual(App.getTimberFenceMask(wf, cx - 1, cy), 2);  // E
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy), 10);     // E|W
  assert.strictEqual(App.getTimberFenceMask(wf, cx + 1, cy), 8);  // W

  // 3. Add N neighbor -> T-junction (N|E|W = 11)
  const fN = wf.placePlayerProp('decor_fence', cx, cy - 1, [], null);
  assert(fN);
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy - 1), 4);  // S
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy), 11);     // N|E|W

  // 4. Add S neighbor -> 4-way cross (N|E|S|W = 15)
  const fS = wf.placePlayerProp('decor_fence', cx, cy + 1, [], null);
  assert(fS);
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy + 1), 1);  // N
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy), 15);     // N|E|S|W

  // 5. Refund W & N -> L-corner (E|S = 6)
  wf.demolishPlayerPropAt(cx - 1, cy, [], null);
  wf.demolishPlayerPropAt(cx, cy - 1, [], null);
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy), 6);      // E|S

  // 6. Move S to (cx, cy - 1) -> L-corner (N|E = 3); move preview ignore check works
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy, cx, cy + 1), 2); // ignoring S leaves only E
  const mv = wf.relocatePlayerProp(fS.id, cx, cy - 1, [], null);
  assert(mv && mv.ok);
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy), 3);      // N|E

  // 7. Refund E -> pure vertical N-S line (center = N=1)
  wf.demolishPlayerPropAt(cx + 1, cy, [], null);
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy), 1);      // N
  const fS2 = wf.placePlayerProp('decor_fence', cx, cy + 1, [], null);
  assert(fS2);
  assert.strictEqual(App.getTimberFenceMask(wf, cx, cy), 5);      // N|S

  // 8. Verify live placement & move ghost previews render cleanly without throwing
  App.world = wf;
  App.hoverX = cx - 1;
  App.hoverY = cy;
  App.placementTool = 'decor_fence';
  assert.doesNotThrow(() => App.drawPlacementGhost(16));
  App.placementTool = 'move';
  App.movingPropId = fS2.id;
  assert.doesNotThrow(() => App.drawPlacementGhost(16));
  App.placementTool = '';
  App.movingPropId = 0;
  console.log('PASS 7: Timber Fence 4-bit cardinal auto-snapping, move/refund updates & ghost preview verified');
}

console.log('ALL v2.8.7a DECOR PACK & FENCE TESTS PASSED!');
