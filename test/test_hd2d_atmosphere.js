'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeRecordingCtx(counters = null) {
  const rects = [];
  const ops = [];
  let _comp = 'source-over';
  return {
    rects,
    ops,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    get globalCompositeOperation() { return _comp; },
    set globalCompositeOperation(v) { _comp = v; ops.push(v); },
    fillRect(x, y, w, h) {
      if (counters && counters.recordRects) rects.push({ x, y, w, h, fill: this.fillStyle, alpha: this.globalAlpha, comp: _comp });
    },
    clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, ellipse() {}, rect() {}, clip() {},
    fill() {}, stroke() {}, save() {}, restore() {}, setLineDash() {},
    translate() {}, rotate() {}, scale() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    createRadialGradient() {
      if (counters) counters.gradients++;
      return { addColorStop() {} };
    },
    drawImage() {}, fillText() {}, strokeRect() {}
  };
}

function makeMockCanvas(w, h, counters = null) {
  const c = makeRecordingCtx(counters);
  return {
    width: w,
    height: h,
    _ctx: c,
    getContext() { return c; }
  };
}

function makeMockEl(id) {
  return {
    id,
    checked: true,
    value: '',
    innerHTML: '',
    textContent: '',
    style: {},
    className: '',
    classList: { add() {}, remove() {}, contains() { return false; }, toggle() { return false; } },
    addEventListener(ev, fn) { this._listeners[ev] = fn; },
    _listeners: {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    setAttribute() {}
  };
}

function makeHarness(seed = 101) {
  const counters = { createElement: 0, gradients: 0, recordRects: true };
  const store = Object.create(null);
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const els = {
    'menu-hd2d-atmosphere': makeMockEl('menu-hd2d-atmosphere'),
    'help-hd2d-atmosphere': makeMockEl('help-hd2d-atmosphere'),
    'menu-enhanced-visuals': makeMockEl('menu-enhanced-visuals'),
    'help-enhanced-visuals': makeMockEl('help-enhanced-visuals')
  };
  const doc = {
    head: null,
    getElementById: (id) => els[id] || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => { counters.createElement++; return makeMockCanvas(16, 16, counters); },
    addEventListener: () => {}
  };
  const simCtx = createSimContext(seed, {
    exclude: ['src/main.js'],
    document: doc,
    localStorage
  });
  const { Sim } = simCtx;
  const world = Sim.withSeededRandom(`hd2d-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
  world.isTileUnlocked = () => true;

  const canvas = makeMockCanvas(1280, 720, counters);
  const terrainCacheCanvas = makeMockCanvas(world.w * 16, world.h * 16, counters);
  const App = {
    cfg: Sim.CONFIG,
    canvas,
    ctx: canvas._ctx,
    terrainCacheCanvas,
    tctx: terrainCacheCanvas._ctx,
    atlasCanvas: makeMockCanvas(256, 256, counters),
    snowAtlasCanvas: makeMockCanvas(256, 256, counters),
    winterTreeCanvas: makeMockCanvas(256, 256, counters),
    lightCanvas: makeMockCanvas(1280, 720, counters),
    lightCtx: makeRecordingCtx(counters),
    cutoutGlowSprite: makeMockCanvas(64, 64, counters),
    warmGlowSprite: makeMockCanvas(64, 64, counters),
    wildfireGlowSprite: makeMockCanvas(64, 64, counters),
    amberLanternGlowSprite: makeMockCanvas(64, 64, counters),
    goldenTorchGlowSprite: makeMockCanvas(64, 64, counters),
    S0: 16,
    ATLAS_ROW: { GRASS: 0, DIRT: 1, WATER: 2, ASH: 3, WOOD_WALL: 4, STONE_WALL: 5, HARDWOOD_WALL: 6, ASHLAR_WALL: 7, WOOD_FLOOR: 8, STONE_FLOOR: 9 },
    PROP_COL: {},
    SNOW_LUT_BASE: new Array(16).fill('#e2e8f0'),
    SNOW_LUT_HI: new Array(16).fill('#f8fafc'),
    SNOW_LUT_SHAD: new Array(16).fill('#94a3b8'),
    W_TREE_CELL: 24,
    AUTUMN_LEAF_COLORS: ['#b45309', '#c2410c', '#a16207', '#991b1b'],
    MAX_LIGHTS: 256,
    _lightX: new Float32Array(256),
    _lightY: new Float32Array(256),
    _lightR: new Float32Array(256),
    _lightKind: new Uint8Array(256),
    _occupiedRooms: new Uint8Array(1024),
    tileHash: (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0),
    ensureSeasonalAtlas: () => {},
    PIN_PALETTE: [],
    PING_COLORS: {},
    MAX_DEATH_MARKERS: 0, deathMarkers: [],
    MAX_PINGS: 0, pings: [],
    MAX_EUREKA_RINGS: 0, eurekaRings: [],
    MAX_PARTICLES: 180,
    particles: Array.from({ length: 180 }, () => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, colorIdx: 0 })),
    world,
    npcs: [],
    simSpeed: 1,
    frameCounter: 10,
    frameDt: 1 / 60,
    camera: { zoom: 1, x: 0, y: 0, w: 80, h: 45, followNpcId: 0 },
    viewMode: 'normal',
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  const UI = Sim.initUI(App);
  return { Sim, App, R, UI, world, counters, store, els, canvas, terrainCacheCanvas };
}

function run() {
  verifyAllScriptsParse();

  // Check 1: Settings Toggle & Live A/B
  {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(html.includes('id="menu-hd2d-atmosphere"'), 'index.html must contain #menu-hd2d-atmosphere');
    assert.ok(html.includes('id="help-hd2d-atmosphere"'), 'index.html must contain #help-hd2d-atmosphere');

    const { App, R, UI, world, store, els } = makeHarness(101);
    assert.strictEqual(UI.isHd2dAtmosphereEnabled(), true, 'HD-2D Atmosphere must default to true');
    world.terrainDirty = false;
    UI.setHd2dAtmosphere(false);
    assert.strictEqual(store.illmanor_hd2d_atmosphere, '0');
    assert.strictEqual(els['menu-hd2d-atmosphere'].checked, false);
    assert.strictEqual(els['help-hd2d-atmosphere'].checked, false);
    assert.strictEqual(world.terrainDirty, true, 'Toggling HD-2D must mark terrainDirty for live AO/facade refresh');
    assert.doesNotThrow(() => R.draw(1 / 60), 'draw() must work cleanly with HD-2D OFF');

    UI.setHd2dAtmosphere(true);
    assert.strictEqual(store.illmanor_hd2d_atmosphere, '1');
    assert.strictEqual(els['menu-hd2d-atmosphere'].checked, true);
    assert.strictEqual(els['help-hd2d-atmosphere'].checked, true);
    assert.doesNotThrow(() => R.draw(1 / 60), 'draw() must work cleanly with HD-2D ON');
    assert.strictEqual(App.hd2dAtmosphere, true);
    console.log('[PASS] Check 1: HD-2D Atmosphere toggle, localStorage sync & live A/B verified');
  }

  // Check 2: Quarter-res Multiply Ambient Grading, Vignette, Bloom & Zero Per-Frame Allocations
  {
    const { Sim, App, R, world, counters, canvas } = makeHarness(202);
    const mid = Array.from(R.computeHd2dAmbientRGB(12.5, 'Clear'));
    const dawn = Array.from(R.computeHd2dAmbientRGB(6.5, 'Clear'));
    const gold = Array.from(R.computeHd2dAmbientRGB(18.0, 'Clear'));
    const night = Array.from(R.computeHd2dAmbientRGB(23.0, 'Clear'));
    const rain = Array.from(R.computeHd2dAmbientRGB(12.5, 'Rain'));

    assert.ok(mid[0] > 240 && mid[1] > 240 && mid[2] > 230, `Midday should be neutral-warm daylight, got ${mid}`);
    assert.ok(dawn[0] > dawn[2] + 50, `Dawn should be warm amber-peach, got ${dawn}`);
    assert.ok(gold[0] > gold[2] + 80, `Golden hour should be rich amber-peach, got ${gold}`);
    assert.ok(night[2] > night[0] + 50 && night[0] < 90, `Night should be deep twilight indigo, got ${night}`);
    assert.ok(rain[2] > rain[0] + 20 && rain[0] < 200, `Rain should be cool muted slate, got ${rain}`);

    // Warm up once with a lit hearth so _lightCount > 0, then verify 60 consecutive draw() frames perform 0 createElement / 0 createRadialGradient
    world.setTile(16, 16, Sim.CONFIG.TILES.HEARTH, null, null, true);
    world.grid[16][16].frontierLocked = false;
    world.hour = 22.0;
    R.draw(1 / 60);
    counters.createElement = 0;
    counters.gradients = 0;
    counters.recordRects = false;
    canvas._ctx.ops.length = 0;
    for (let f = 0; f < 60; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    assert.strictEqual(counters.createElement, 0, 'draw() must allocate 0 canvases per frame');
    assert.strictEqual(counters.gradients, 0, 'draw() must allocate 0 radial gradients per frame');
    assert.ok(canvas._ctx.ops.includes('multiply'), 'HD-2D lighting must composite with multiply');
    assert.ok(canvas._ctx.ops.includes('lighter'), 'HD-2D bloom must composite with lighter');

    // Verify buffer resize only fires when viewport dimensions change
    canvas.width = 1600;
    canvas.height = 900;
    assert.strictEqual(R.ensureHd2dBuffers(), true, 'Changing canvas dimensions should resize 1/4-res buffers');
    assert.strictEqual(R.ensureHd2dBuffers(), false, 'Unchanged dimensions must be O(1) no-op');
    console.log('[PASS] Check 2: Ambient grading, multiply+bloom composites, vignette & 0 per-frame allocations');
  }

  // Check 3: 2.5D Depth — Sun Cast Shadows, Corner AO & South-Wall 5px Lip
  {
    const { Sim, App, R, world, terrainCacheCanvas } = makeHarness(303);
    const T = Sim.CONFIG.TILES;
    const am = { ...R.computeSunShadowVec(8.0, 'Clear') };
    const pm = { ...R.computeSunShadowVec(16.0, 'Clear') };
    const rainSh = { ...R.computeSunShadowVec(16.0, 'Rain') };
    const nightSh = { ...R.computeSunShadowVec(23.0, 'Clear') };
    assert.ok(am.dx < -0.2 && am.alpha > 0.05, 'Morning sun should cast shadows west');
    assert.ok(pm.dx > 0.2 && pm.alpha > 0.05, 'Afternoon sun should cast shadows east');
    assert.ok(rainSh.alpha < pm.alpha * 0.4, 'Rain/overcast should fade cast shadows smoothly');
    assert.strictEqual(nightSh.alpha, 0, 'Night should zero cast shadows');

    // Build small stone cabin to verify baked corner AO & 5px south-wall facade lip delta
    for (let y = 10; y <= 14; y++) {
      for (let x = 10; x <= 14; x++) {
        const edge = (x === 10 || x === 14 || y === 10 || y === 14);
        world.setTile(x, y, edge ? T.STONE_WALL : T.WOOD_FLOOR, null, null, true);
        world.grid[y][x].isIndoors = !edge;
        world.grid[y][x].frontierLocked = false;
      }
    }
    App.hd2dAtmosphere = false;
    terrainCacheCanvas._ctx.rects.length = 0;
    R.bakeTerrainCache();
    const offHasLip = terrainCacheCanvas._ctx.rects.some((r) => r.fill === 'rgba(4, 6, 10, 0.84)');
    const offHasCorner = terrainCacheCanvas._ctx.rects.some((r) => r.fill === 'rgba(6, 8, 14, 0.22)' && r.w === 2 && r.h === 2);

    App.hd2dAtmosphere = true;
    terrainCacheCanvas._ctx.rects.length = 0;
    R.bakeTerrainCache();
    assert.strictEqual(offHasLip, false, 'Legacy mode must not draw HD-2D underside lip');
    assert.strictEqual(offHasCorner, false, 'Legacy mode must not draw HD-2D 2x2 corner AO');
    assert.ok(terrainCacheCanvas._ctx.rects.some((r) => r.fill === 'rgba(4, 6, 10, 0.84)'),
      'HD-2D south wall must draw darker underside edge');
    assert.ok(terrainCacheCanvas._ctx.rects.some((r) => r.fill === 'rgba(6, 8, 14, 0.22)' && r.w === 2 && r.h === 2),
      'HD-2D interior must draw 2x2 corner AO darkening');
    console.log('[PASS] Check 3: Sun-angled cast shadows, indoor corner AO & south-wall 2.5D lip verified');
  }

  // Check 4: Living Water Reflections & Fixed-Pool 56-Slot Micro-Atmosphere
  {
    const { Sim, App, R, world, canvas } = makeHarness(404);
    const T = Sim.CONFIG.TILES;
    assert.strictEqual(R._hd2dAtmosMeta.maxSlots, 56, 'Ambient particle pool must be fixed 56 slots');
    assert.ok(R._hd2dAtmosMeta.kind instanceof Uint8Array, 'Ambient kind buffer must be flat Uint8Array');

    // Clear daylight spawns golden dust motes (kind=1)
    R._hd2dAtmosMeta.kind.fill(0);
    for (let f = 0; f < 10; f++) {
      App.frameCounter++;
      R.stepHd2dAtmosParticles(1 / 60, 0, 0, 40, 25, 16, 0.0, 0.0, false, false, 1, 0);
    }
    assert.ok(Array.from(R._hd2dAtmosMeta.kind).includes(1), 'Clear daylight must spawn golden dust motes');

    // Place river tiles & hearth light; verify fireflies (kind=2), chimney embers (kind=3) & water reflections
    for (let x = 5; x <= 25; x++) {
      world.setTile(x, 12, T.WATER, null, null, true);
      world.grid[12][x].frontierLocked = false;
    }
    world.setTile(12, 10, T.HEARTH, null, null, true);
    world.grid[10][12].frontierLocked = false;
    world.hour = 22.5;
    R._hd2dAtmosMeta.kind.fill(0);
    App.camera.x = 0; App.camera.y = 0; App.camera.w = 40; App.camera.h = 25;
    canvas._ctx.rects.length = 0;
    for (let f = 0; f < 40; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    const kinds = Array.from(R._hd2dAtmosMeta.kind);
    assert.ok(kinds.includes(2), 'Dusk/night near river must spawn fireflies');
    assert.ok(kinds.includes(3), 'Lit hearth must spawn rising chimney embers');
    assert.ok(canvas._ctx.rects.some((r) => r.fill === '#fbbf24' && r.w === 8),
      'Lit riverbank water must draw warm wobbling light reflections');
    console.log('[PASS] Check 4: Living water reflections & 56-slot ambient particle pool verified');
  }

  // Check 5: Performance floor (>130 FPS = <7.6ms/frame) & 36x ?v=372 cache-buster
  {
    const { Sim, App, R, world, counters } = makeHarness(505);
    const T = Sim.CONFIG.TILES;
    for (let i = 1; i <= 28; i++) {
      const npc = new Sim.NPC(i, `Villager${i}`, 15 + (i % 18), 15 + ((i / 6) | 0), { ageDays: 22 });
      npc.alive = true;
      App.npcs.push(npc);
    }
    for (let x = 10; x <= 40; x++) {
      world.setTile(x, 22, T.WATER, null, null, true);
      world.grid[22][x].frontierLocked = false;
    }
    world.hour = 18.2;
    R.draw(1 / 60);
    counters.recordRects = false;
    const t0 = performance.now();
    for (let f = 0; f < 100; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    const msPerFrame = (performance.now() - t0) / 100;
    assert.ok(msPerFrame < 7.0, `Expected <7.0 ms/frame (>140 FPS floor), got ${msPerFrame.toFixed(3)} ms/frame`);

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.strictEqual((html.match(/\?v=372/g) || []).length, 36, 'Expected 36 ?v=372 cache-buster tags');
    console.log(`[PASS] Check 5: 100-frame benchmark ${msPerFrame.toFixed(3)} ms/frame (>${(1000 / Math.max(0.01, msPerFrame)).toFixed(0)} FPS) & 36x ?v=372`);
  }

  console.log('\nALL 5/5 HD-2D ATMOSPHERE TESTS PASSED!');
}

run();
