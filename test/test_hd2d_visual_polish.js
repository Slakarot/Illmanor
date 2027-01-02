'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeRecordingCtx(counters = null) {
  const rects = [];
  const draws = [];
  let _comp = 'source-over';
  let saveDepth = 0;
  return {
    rects,
    draws,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    get saveDepth() { return saveDepth; },
    get globalCompositeOperation() { return _comp; },
    set globalCompositeOperation(v) { _comp = v; },
    fillRect(x, y, w, h) {
      if (counters && counters.recordRects) rects.push({ x, y, w, h, fill: this.fillStyle, alpha: this.globalAlpha });
    },
    clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, ellipse() {}, rect() {}, clip() {},
    fill() {}, stroke() {},
    save() { saveDepth++; },
    restore() { saveDepth--; },
    setLineDash() {},
    translate() {}, rotate() {}, scale() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    createRadialGradient() {
      if (counters) counters.radialGradients++;
      return { addColorStop() {} };
    },
    createLinearGradient() {
      if (counters) counters.linearGradients++;
      return { addColorStop() {} };
    },
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
      if (counters && counters.recordDraws) {
        draws.push({ img, argsLen: arguments.length, w: arguments.length === 5 ? sw : dw, h: arguments.length === 5 ? sh : dh, comp: _comp });
      }
    },
    fillText() {}, strokeRect() {}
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

function makeHarness(seed = 101) {
  const counters = { createElement: 0, radialGradients: 0, linearGradients: 0, recordRects: true, recordDraws: true };
  const doc = {
    head: null,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => { counters.createElement++; return makeMockCanvas(16, 16, counters); },
    addEventListener: () => {}
  };
  const simCtx = createSimContext(seed, {
    exclude: ['src/ui_tips.js', 'src/ui_tooltips.js', 'src/ui.js', 'src/main.js'],
    document: doc
  });
  const { Sim } = simCtx;
  const world = Sim.withSeededRandom(`hd2d-pol-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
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
    ATLAS_ROW: { GRASS: 0, DIRT: 1, WATER: 2, ASH: 3, WOOD_WALL: 4, STONE_WALL: 5, HARDWOOD_WALL: 6, ASHLAR_WALL: 7, WOOD_FLOOR: 8, STONE_FLOOR: 9, INDOOR_PLANKS: 10, INDOOR_STONE: 11 },
    PROP_COL: { WOOD_BRIDGE: '#78350f', WOOD_BRIDGE_H: '#78350f', STONE_BRIDGE: '#64748b', STONE_BRIDGE_H: '#64748b' },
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
    lastTerrainBakeTick: -99,
    lastTerrainBakeMs: 0,
    lastTerrainSeason: '',
    lastTerrainShoreIce: false,
    camera: { zoom: 1, x: 0, y: 0, w: 80, h: 45, followNpcId: 0 },
    viewMode: 'normal',
    hd2dAtmosphere: true,
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  return { Sim, App, R, world, counters, canvas, terrainCacheCanvas };
}

function clearGrass(world, T, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      world.setTile(x, y, T.GRASS, null, null, true);
      const t = world.grid[y][x];
      t.frontierLocked = false;
      t.isIndoors = false;
      t.traffic = 0;
      if (world.roadGrid) world.roadGrid[y * world.w + x] = 0;
    }
  }
}

function run() {
  verifyAllScriptsParse();

  // Check 1: Smooth multi-tile baked turf layer (zero per-tile grass squares)
  {
    const { Sim, App, R, world, terrainCacheCanvas } = makeHarness(101);
    const T = Sim.CONFIG.TILES;
    clearGrass(world, T, 0, 0, world.w - 1, world.h - 1);
    App.hd2dAtmosphere = true;

    terrainCacheCanvas._ctx.draws.length = 0;
    terrainCacheCanvas._ctx.rects.length = 0;
    R.bakeTerrainCache();

    const perTileGrassBlits = terrainCacheCanvas._ctx.draws.filter((d) => d.img === App.atlasCanvas);
    const turfBase = R._hd2dTurfBaseCanvas;
    assert.ok(turfBase && turfBase._ctx, 'Expected quarter-res _hd2dTurfBaseCanvas to be cached');
    const softTurfBlits = turfBase._ctx.draws.filter((d) => d.img !== App.atlasCanvas && d.w >= 12 && d.h >= 12);
    const cachedFullMapBlit = terrainCacheCanvas._ctx.draws.filter((d) => d.img === turfBase && d.w === world.w * 16 && d.h === world.h * 16);
    assert.strictEqual(perTileGrassBlits.length, 0, `HD-2D must NOT blit per-tile grass squares, saw ${perTileGrassBlits.length}`);
    assert.ok(softTurfBlits.length >= 200, `Expected 200+ large soft-edged turf patches baked onto quarter-res turf base, saw ${softTurfBlits.length}`);
    assert.strictEqual(cachedFullMapBlit.length, 1, `Expected 1 full-map blit of cached _hd2dTurfBaseCanvas, saw ${cachedFullMapBlit.length}`);
    assert.ok(turfBase._ctx.rects.some((r) => r.w === world.w * 4 && r.h === world.h * 4 && r.fill === '#253d24'),
      'Expected cohesive quarter-res base grass fill');
    console.log(`[PASS] Check 1: Smooth baked turf (${softTurfBlits.length} large soft patches on quarter-res cache, 1 blit/bake, 0 per-tile grass squares)`);
  }

  // Check 2: Pre-baked feathered sunbeams & 0 per-frame gradient/canvas allocations
  {
    const { App, R, world, counters, canvas } = makeHarness(202);
    assert.ok(R._hd2dSunbeamSprite, 'Feathered _hd2dSunbeamSprite must be pre-baked at startup');
    assert.ok(counters.linearGradients >= 2, 'Sunbeam sprite must bake perpendicular & vertical linear gradients at init');

    world.hour = 18.2; // Golden hour peak
    world.weather = 'Clear';
    R.draw(1 / 60);

    counters.createElement = 0;
    counters.radialGradients = 0;
    counters.linearGradients = 0;
    counters.recordRects = false;
    canvas._ctx.draws.length = 0;
    for (let f = 0; f < 60; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    assert.strictEqual(counters.createElement, 0, 'draw() must allocate 0 canvases per frame');
    assert.strictEqual(counters.radialGradients, 0, 'draw() must allocate 0 radial gradients per frame');
    assert.strictEqual(counters.linearGradients, 0, 'draw() must allocate 0 linear gradients per frame');
    const beamDraws = canvas._ctx.draws.filter((d) => d.img === R._hd2dSunbeamSprite && d.comp === 'lighter');
    assert.strictEqual(beamDraws.length, 60 * 4, `Expected 4 feathered sunbeams per frame across 60 frames, got ${beamDraws.length}`);
    assert.strictEqual(canvas._ctx.saveDepth, 0, 'Canvas save/restore stack must remain balanced');
    console.log('[PASS] Check 2: Feathered sunbeams (pre-baked gradients, 0 per-frame allocs, balanced stack)');
  }

  // Check 3: Ground speckles dialed back ~70%+ & muted low-contrast colors
  {
    const { Sim, App, R, world, terrainCacheCanvas } = makeHarness(303);
    const T = Sim.CONFIG.TILES;
    clearGrass(world, T, 0, 0, world.w - 1, world.h - 1);
    world.season = 'Spring';
    world.snowCover = 0;

    App.hd2dAtmosphere = false;
    terrainCacheCanvas._ctx.rects.length = 0;
    R.bakeTerrainCache();
    const legacyFlowers = terrainCacheCanvas._ctx.rects.filter((r) => r.fill === '#dbeafe' || r.fill === '#fef3c7' || r.fill === '#fbcfe8').length;

    App.hd2dAtmosphere = true;
    terrainCacheCanvas._ctx.rects.length = 0;
    R.bakeTerrainCache();
    const hdFlowers = terrainCacheCanvas._ctx.rects.filter((r) =>
      r.fill === 'rgba(210, 220, 194, 0.38)' || r.fill === 'rgba(222, 210, 174, 0.34)' || r.fill === 'rgba(214, 192, 200, 0.34)'
    ).length;
    const legacyBrightLeft = terrainCacheCanvas._ctx.rects.filter((r) => r.fill === '#dbeafe' || r.fill === '#fef3c7' || r.fill === '#fbcfe8').length;
    assert.strictEqual(legacyBrightLeft, 0, 'HD-2D turf must have zero glaring high-contrast flower dots');
    assert.ok(hdFlowers < legacyFlowers * 0.35, `Expected >=65% reduction in meadow flower speckles (${hdFlowers} vs ${legacyFlowers})`);
    console.log(`[PASS] Check 3: Ground speckles dialed back (${legacyFlowers} -> ${hdFlowers}, ${Math.round((1 - hdFlowers / legacyFlowers) * 100)}% reduction)`);
  }

  // Check 4: Deterministic tree sub-tile jitter (-3..+3px) & canopy scale (0.88..1.14), visual-only
  {
    const { Sim, App, R, world, canvas } = makeHarness(404);
    const T = Sim.CONFIG.TILES;
    clearGrass(world, T, 10, 10, 30, 30);

    let minOx = 99, maxOx = -99, minOy = 99, maxOy = -99, minS = 99, maxS = -99;
    for (let y = 0; y < 30; y++) {
      for (let x = 0; x < 30; x++) {
        const tf = { ...R.getTreeVisualTransform(x, y) };
        const tf2 = R.getTreeVisualTransform(x, y);
        assert.strictEqual(tf.ox, tf2.ox, 'Tree X jitter must be deterministic');
        assert.strictEqual(tf.oy, tf2.oy, 'Tree Y jitter must be deterministic');
        assert.strictEqual(tf.scale, tf2.scale, 'Tree scale must be deterministic');
        assert.ok(tf.ox >= -3.0 && tf.ox <= 3.0, `ox out of range: ${tf.ox}`);
        assert.ok(tf.oy >= -3.0 && tf.oy <= 3.0, `oy out of range: ${tf.oy}`);
        assert.ok(tf.scale >= 0.88 && tf.scale <= 1.14, `scale out of range: ${tf.scale}`);
        minOx = Math.min(minOx, tf.ox); maxOx = Math.max(maxOx, tf.ox);
        minOy = Math.min(minOy, tf.oy); maxOy = Math.max(maxOy, tf.oy);
        minS = Math.min(minS, tf.scale); maxS = Math.max(maxS, tf.scale);
      }
    }
    assert.ok(minOx < -2.2 && maxOx > 2.2, `Expected full -3..+3 X jitter spread, got [${minOx.toFixed(2)}, ${maxOx.toFixed(2)}]`);
    assert.ok(minOy < -2.2 && maxOy > 2.2, `Expected full -3..+3 Y jitter spread, got [${minOy.toFixed(2)}, ${maxOy.toFixed(2)}]`);
    assert.ok(minS < 0.92 && maxS > 1.10, `Expected full 0.88..1.14 scale spread, got [${minS.toFixed(2)}, ${maxS.toFixed(2)}]`);

    // Draw a grove of pines & hardwoods and ensure balanced save/restore + zero grid mutation
    for (let y = 12; y <= 20; y++) {
      for (let x = 12; x <= 20; x++) world.setTile(x, y, T.TREE, null, null, true);
    }
    const saveBefore = canvas._ctx.saveDepth;
    world.hour = 15.0;
    R.draw(1 / 60);
    assert.strictEqual(canvas._ctx.saveDepth, saveBefore, 'Tree scaling must keep ctx.save/restore strictly balanced');
    assert.strictEqual(world.grid[15][15].type, T.TREE, 'Tree jitter must never mutate logical grid tiles');
    console.log(`[PASS] Check 4: Organic tree jitter [${minOx.toFixed(2)}, ${maxOx.toFixed(2)}]px & scale [${minS.toFixed(2)}, ${maxS.toFixed(2)}]`);
  }

  // Check 5: Performance floor (>130 FPS) & 36x ?v=371 cache-buster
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
      world.paveCobbleRoadAt(x, 18);
    }
    world.hour = 18.2;
    R.draw(1 / 60);
    counters.createElement = 0;
    counters.radialGradients = 0;
    counters.linearGradients = 0;
    counters.recordRects = false;
    counters.recordDraws = false;
    const t0 = performance.now();
    for (let f = 0; f < 100; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    const msPerFrame = (performance.now() - t0) / 100;
    assert.strictEqual(counters.createElement, 0, 'Zero per-frame canvas allocations');
    assert.strictEqual(counters.radialGradients, 0, 'Zero per-frame radial gradient allocations');
    assert.strictEqual(counters.linearGradients, 0, 'Zero per-frame linear gradient allocations');
    assert.ok(msPerFrame < 7.0, `Expected <7.0 ms/frame (>140 FPS floor), got ${msPerFrame.toFixed(3)} ms/frame`);

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.strictEqual((html.match(/\?v=404/g) || []).length, 38, 'Expected 38 ?v=404 cache-buster tags');
    console.log(`[PASS] Check 5: 100-frame benchmark ${msPerFrame.toFixed(3)} ms/frame (>${(1000 / Math.max(0.01, msPerFrame)).toFixed(0)} FPS) & 38x ?v=404`);
  }

  // Check 6: Feathered cloud shadow sprite & smooth wind-shift-safe drift
  {
    const { App, R, world, counters, canvas } = makeHarness(606);
    assert.ok(R._hd2dCloudSprite, 'Feathered _hd2dCloudSprite must be pre-baked at startup');
    assert.strictEqual(R._cloudMeta.count, 3);
    world.hour = 13.0;
    world.weather = 'Clear';
    App.simSpeed = 1;
    App.frameCounter = 25000;
    R.draw(1 / 60);

    counters.createElement = 0;
    counters.radialGradients = 0;
    counters.linearGradients = 0;
    counters.recordDraws = true;
    canvas._ctx.draws.length = 0;

    const windSwings = [0, Math.PI, -1.5, 2.8, 0.4, -2.4, 1.9, -0.7];
    let prevX = Array.from(R._cloudMeta.x);
    let prevY = Array.from(R._cloudMeta.y);
    let maxStep = 0;
    for (let f = 0; f < 40; f++) {
      world.windAngle = windSwings[f % windSwings.length];
      App.frameCounter++;
      R.draw(1 / 60);
      for (let ci = 0; ci < R._cloudMeta.count; ci++) {
        const d = Math.hypot(R._cloudMeta.x[ci] - prevX[ci], R._cloudMeta.y[ci] - prevY[ci]);
        if (d < 100 && d > maxStep) maxStep = d;
        prevX[ci] = R._cloudMeta.x[ci];
        prevY[ci] = R._cloudMeta.y[ci];
      }
    }
    assert.strictEqual(counters.createElement, 0, 'Cloud shadows must allocate 0 canvases per frame');
    assert.strictEqual(counters.radialGradients, 0, 'Cloud shadows must allocate 0 radial gradients per frame');
    assert.ok(maxStep > 0.05 && maxStep < 1.5, `Cloud step must stay smooth (<1.5px) across sharp wind shifts, got ${maxStep.toFixed(3)}px`);
    assert.ok(canvas._ctx.draws.some((d) => d.img === R._hd2dCloudSprite), 'Daytime draw() must blit _hd2dCloudSprite');

    // Verify clouds hold completely still while paused
    App.simSpeed = 0;
    const pX = Array.from(R._cloudMeta.x);
    const pY = Array.from(R._cloudMeta.y);
    for (let f = 0; f < 5; f++) { App.frameCounter++; R.draw(1 / 60); }
    assert.deepStrictEqual(Array.from(R._cloudMeta.x), pX, 'Clouds must pause cleanly when simSpeed === 0');
    assert.deepStrictEqual(Array.from(R._cloudMeta.y), pY, 'Clouds must pause cleanly when simSpeed === 0');
    console.log(`[PASS] Check 6: Feathered cloud sprite & smooth drift (maxStep=${maxStep.toFixed(3)}px across violent wind swings)`);
  }

  console.log('\nALL 6/6 HD-2D VISUAL POLISH TESTS PASSED!');
}

run();
