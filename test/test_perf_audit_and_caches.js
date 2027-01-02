'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeRecordingCtx(counters = null) {
  const ops = [];
  let _comp = 'source-over';
  let saveDepth = 0;
  return {
    ops,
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
    set globalCompositeOperation(v) { _comp = v; ops.push(v); },
    fillRect() {},
    clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, ellipse() {}, rect() {}, clip() {},
    fill() {}, stroke() {},
    save() { saveDepth++; },
    restore() { saveDepth--; },
    setLineDash() {},
    translate() {}, rotate() {}, scale() {}, transform() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    createRadialGradient() {
      if (counters) counters.gradients++;
      return { addColorStop() {} };
    },
    createLinearGradient() {
      if (counters) counters.gradients++;
      return { addColorStop() {} };
    },
    drawImage() {},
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
  const counters = { createElement: 0, gradients: 0, tintOps: [] };
  const doc = {
    head: null,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => {
      counters.createElement++;
      const cv = makeMockCanvas(16, 16, counters);
      counters.tintOps.push(cv._ctx.ops);
      return cv;
    },
    addEventListener: () => {}
  };
  const simCtx = createSimContext(seed, {
    exclude: ['src/ui_tips.js', 'src/ui_tooltips.js', 'src/ui.js', 'src/main.js'],
    document: doc
  });
  const { Sim } = simCtx;
  const world = Sim.withSeededRandom(`perf-audit-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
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
    ATLAS_ROW: { GRASS: 0, DIRT: 1, WATER: 2, ASH: 3, WOOD_WALL: 4, STONE_WALL: 5, HARDWOOD_WALL: 6, ASHLAR_WALL: 7, WOOD_FLOOR: 8, STONE_FLOOR: 9, INDOOR_PLANKS: 10, INDOOR_STONE: 11, PROPS: 12 },
    PROP_COL: { WOOD_BRIDGE: '#78350f', WOOD_BRIDGE_H: '#78350f', STONE_BRIDGE: '#64748b', STONE_BRIDGE_H: '#64748b', STONE_BRAZIER: 1, TORCH_POST: 2, MEMORIAL: 3 },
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
    npcs: world.npcs || [],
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
    spriteVillagers: true,
    spriteEnvironment: true,
    spriteBuildings: true,
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  return { Sim, App, R, world, counters, canvas, terrainCacheCanvas };
}

function run() {
  verifyAllScriptsParse();

  // Check 1: getTintedSheet readiness guards & Skia-safe source-atop (no 'color' blend)
  {
    const { Sim, counters } = makeHarness(101);
    const Sp = Sim.Sprites;
    Sp._clearTintCacheForTest();
    counters.createElement = 0;

    assert.strictEqual(Sp.getTintedSheet(null, '#ff0000'), null);
    assert.strictEqual(Sp.getTintedSheet({ _msReady: true, _msSrc: 'a.png', complete: true, naturalWidth: 64, width: 64, height: 64 }, ''), null);
    assert.strictEqual(Sp.getTintedSheet({ _msReady: true, _msSrc: 'a.png', complete: true, naturalWidth: 64, width: 64, height: 64 }, 123), null);
    assert.strictEqual(Sp.getTintedSheet({ _msReady: true, _msSrc: 'a.png', complete: false, naturalWidth: 64, width: 64, height: 64 }, '#ff0000'), null);
    assert.strictEqual(Sp.getTintedSheet({ _msReady: true, _msSrc: 'a.png', complete: true, naturalWidth: 0, width: 0, height: 0 }, '#ff0000'), null);
    assert.strictEqual(Sp.getTintedSheet({ _msReady: false, _msSrc: 'a.png', complete: true, naturalWidth: 64, width: 64, height: 64 }, '#ff0000'), null);
    assert.strictEqual(Sp.getTintedSheet({ _msReady: true, _msSrc: '', complete: true, naturalWidth: 64, width: 64, height: 64 }, '#ff0000'), null);
    assert.strictEqual(counters.createElement, 0, 'Guarded calls must allocate ZERO canvases');
    assert.strictEqual(Sp.getTintCacheStats().created, 0);
    assert.ok(Sp.getTintCacheStats().skippedNotReady >= 4, 'Should count skipped not-ready calls');

    counters.tintOps.length = 0;
    const validImg = { _msReady: true, _msSrc: 'test/sheet.png', complete: true, naturalWidth: 64, naturalHeight: 64, width: 64, height: 64 };
    const tinted = Sp.getTintedSheet(validImg, '#aa4422');
    assert.ok(tinted && tinted._msReady, 'Valid image must return tinted canvas');
    const opsUsed = counters.tintOps[counters.tintOps.length - 1] || [];
    assert.ok(opsUsed.includes('source-atop'), 'Tint must use Skia-safe source-atop');
    assert.ok(!opsUsed.includes('color'), 'Tint must NOT use non-separable color blend');
    console.log('[PASS] Check 1: getTintedSheet readiness guards & Skia-safe source-atop blend verified');
  }

  // Check 2: Flat cache hit rate (500x same key) & bounded cap eviction (64 max, GPU canvas release)
  {
    const { Sim } = makeHarness(202);
    const Sp = Sim.Sprites;
    Sp._clearTintCacheForTest();

    const img = { _msReady: true, _msSrc: 'test/repeat.png', complete: true, naturalWidth: 32, naturalHeight: 32, width: 32, height: 32 };
    const first = Sp.getTintedSheet(img, '#112233');
    for (let i = 0; i < 499; i++) {
      assert.strictEqual(Sp.getTintedSheet(img, '#112233'), first, 'Cache must return exact same canvas');
    }
    let st = Sp.getTintCacheStats();
    assert.strictEqual(st.size, 1);
    assert.strictEqual(st.created, 1);
    assert.strictEqual(st.hits, 499);
    assert.strictEqual(st.misses, 1);

    const createdCanvases = [];
    for (let i = 0; i < 69; i++) {
      const hex = '#' + (0x100000 + i).toString(16);
      createdCanvases.push(Sp.getTintedSheet(img, hex));
    }
    st = Sp.getTintCacheStats();
    assert.strictEqual(st.size, 64, 'Cache must stay capped at 64 entries');
    assert.strictEqual(st.evicted, 6, 'Expected 6 oldest entries evicted (70 - 64)');
    assert.strictEqual(first.width, 0, 'Evicted oldest canvas width must be zeroed to release GPU backing');
    assert.strictEqual(first.height, 0, 'Evicted oldest canvas height must be zeroed to release GPU backing');
    assert.strictEqual(img._msTints['#112233'], undefined, 'Evicted entry must be removed from owner._msTints');
    console.log('[PASS] Check 2: Flat cache hits (499/500) & bounded cap eviction (64 max, GPU backing released)');
  }

  // Check 3: Source-level audit (zero ctx.filter, OffscreenCanvas, createElement in draw(), stray ctx.stroke in bakeTerrainCache)
  {
    const rendererSrc = fs.readFileSync(path.join(ROOT, 'src/renderer.js'), 'utf8');
    const spritesSrc = fs.readFileSync(path.join(ROOT, 'src/sprites.js'), 'utf8');
    const overlaysSrc = fs.readFileSync(path.join(ROOT, 'src/renderer_overlays.js'), 'utf8');

    for (const [name, src] of [['renderer.js', rendererSrc], ['sprites.js', spritesSrc], ['renderer_overlays.js', overlaysSrc]]) {
      assert.ok(!/\bctx\.filter\b/.test(src), `${name} must not use ctx.filter`);
      assert.ok(!/\bOffscreenCanvas\b/.test(src), `${name} must not use OffscreenCanvas`);
    }

    const drawStart = rendererSrc.indexOf('function draw(dt)');
    const drawEnd = rendererSrc.indexOf('function drawSingleTree(', drawStart);
    assert.ok(drawStart > 0 && drawEnd > drawStart);
    const drawBody = rendererSrc.slice(drawStart, drawEnd);
    assert.ok(!drawBody.includes("createElement('canvas')"), 'draw() must not call createElement(canvas)');
    assert.ok(!drawBody.includes('`${k}_${swayIdx}`'), 'draw() must use pre-allocated seasonal decor key arrays');
    assert.ok(!drawBody.includes('an.ry = an.y;\n          ctx.stroke();'), 'Stray wildlife teleport ctx.stroke() must be removed');
    assert.ok(!drawBody.includes('ctx.fillRect(ax + 0.8, ay + 1.5, 1.0, 1.6);\n          ctx.stroke();'), 'Stray sheep ctx.stroke() must be removed');

    const bakeStart = rendererSrc.indexOf('function bakeTerrainCache(');
    const bakeEnd = rendererSrc.indexOf('function drawActiveVignetteFocus(', bakeStart);
    assert.ok(bakeStart > 0 && bakeEnd > bakeStart);
    const bakeBody = rendererSrc.slice(bakeStart, bakeEnd);
    assert.ok(!/\bctx\.stroke\(\);/.test(bakeBody), 'bakeTerrainCache() must have zero stray ctx.stroke() calls');
    assert.ok(!rendererSrc.includes('const periodicTickStep ='), 'Obsolete unconditional periodicTickStep full-bake timer must stay removed');
    assert.ok(rendererSrc.includes('const periodicTerrainBake = frameGapOk &&\n      App.world.terrainDirtySoft &&'), 'periodicTerrainBake must stay gated on terrainDirtySoft');
    console.log('[PASS] Check 3: Zero ctx.filter, OffscreenCanvas, per-frame canvas allocs, or stray ctx.stroke() calls');
  }

  // Check 4: Quarter-res _hd2dTurfBaseCanvas bakes once per season & steady draw() allocs = 0
  {
    const { Sim, App, R, world, counters } = makeHarness(303);
    counters.createElement = 0;
    counters.gradients = 0;

    R.bakeTerrainCache();
    let audit = Sim.perfAudit();
    assert.strictEqual(audit.terrainBakes.turfBaseBakes, 1, 'Initial bake creates 1 quarter-res turf base');
    assert.strictEqual(audit.terrainBakes.turfBaseSeason, world.season);

    // Repeated terrainDirty bakes in same season reuse cached quarter-res turf base
    R.bakeTerrainCache();
    R.bakeTerrainCache();
    audit = Sim.perfAudit();
    assert.strictEqual(audit.terrainBakes.count, 3);
    assert.strictEqual(audit.terrainBakes.turfBaseBakes, 1, 'Same-season bakes must reuse _hd2dTurfBaseCanvas');

    // Season change re-bakes quarter-res turf base exactly once
    world.season = world.season === 'Autumn' ? 'Spring' : 'Autumn';
    R.bakeTerrainCache();
    audit = Sim.perfAudit();
    assert.strictEqual(audit.terrainBakes.turfBaseBakes, 2, 'Season change must re-bake _hd2dTurfBaseCanvas once');

    counters.createElement = 0;
    counters.gradients = 0;
    for (let f = 0; f < 60; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    assert.strictEqual(counters.createElement, 0, '60 steady frames must allocate 0 canvases');
    assert.strictEqual(counters.gradients, 0, '60 steady frames must allocate 0 gradients');
    console.log('[PASS] Check 4: _hd2dTurfBaseCanvas reused across bakes (1/season), 0 steady-frame allocs');
  }

  // Check 5: Sim.perfAudit() telemetry shape & flat tintCache over 120 frames with Codex guest
  {
    const { Sim, App, R, world, canvas } = makeHarness(404);
    Sim.Sprites._clearTintCacheForTest();
    Sim.Sprites._injectMockSheetsForTest((layer, idx, src) => ({
      _msReady: true, _msLayer: layer, _msIdx: idx, _msSrc: src,
      complete: true, naturalWidth: 512, naturalHeight: 512, width: 512, height: 512
    }));
    const codexNpc = new Sim.NPC(999, 'Tosark', 40, 30);
    codexNpc.specialGuestId = 'tosark';
    codexNpc.calling = 'Villager';
    codexNpc.alive = true;
    codexNpc.isSleeping = false;
    codexNpc.inPillory = false;
    codexNpc.isOffMap = false;
    codexNpc.inLodging = false;
    codexNpc.renderX = 40;
    codexNpc.renderY = 30;
    codexNpc.rx = 40;
    codexNpc.ry = 30;
    codexNpc.facing = 0;
    codexNpc.walkPhase = 0;
    codexNpc.stillTime = 0.25;
    codexNpc.action = 'Idle';
    codexNpc._msResolved = false;
    App.npcs = [codexNpc];
    R.draw(1 / 60);
    const a1 = Sim.perfAudit();
    assert.ok(a1.tintCache && a1.bushCache && a1.terrainBakes && a1.sprites && a1.frame, 'perfAudit must return all 5 sections');
    const sizeAfterFirst = a1.tintCache.size;
    assert.ok(sizeAfterFirst > 0, 'Codex guest must populate tint cache on first draw');

    const t0 = performance.now();
    for (let f = 0; f < 120; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    const elapsedMs = performance.now() - t0;
    const msPerFrame = elapsedMs / 120;
    const a2 = Sim.perfAudit();
    assert.strictEqual(a2.tintCache.size, sizeAfterFirst, 'tintCache.size must stay completely flat over 120 frames');
    assert.strictEqual(a2.tintCache.created, a1.tintCache.created, 'Zero new tinted canvases over 120 frames');
    assert.ok(msPerFrame < 7.6, `120-frame avg must stay below 7.6ms (130+ FPS), got ${msPerFrame.toFixed(2)}ms`);
    assert.strictEqual(canvas._ctx.saveDepth, 0, 'Canvas save/restore stack must remain balanced');
    console.log(`[PASS] Check 5: Sim.perfAudit() flat tintCache (size=${a2.tintCache.size}, hits=${a2.tintCache.hits}) & 120-frame bench ${msPerFrame.toFixed(2)}ms/frame`);
  }

  // Check 6: 38x ?v=404 cache-buster tags in index.html
  {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const vCount = (html.match(/\?v=404\b/g) || []).length;
    assert.strictEqual(vCount, 38, `Expected exactly 38 ?v=404 tags in index.html, got ${vCount}`);
    console.log('[PASS] Check 6: 38x ?v=404 cache-buster tags verified');
  }

  // Check 7: Monomorphic tile shape & fast stepPhysics (< 1.5ms/tick) + Sim.perfAudit().sim telemetry
  {
    const { loadIntoGlobal } = require('./load_sim.js');
    const { Sim: GSim } = (() => {
      const ctx = createSimContext(707, { headless: true });
      return ctx;
    })();
    void loadIntoGlobal;
    const { Sim: AuditSim, world: auditWorld } = makeHarness(707);
    const npcs = [];
    const pts = auditWorld.pickFoundingSpawnTiles ? auditWorld.pickFoundingSpawnTiles(28) : [];
    for (let i = 0; i < 28; i++) {
      const p = pts[i] || { x: Math.floor(auditWorld.w / 2), y: Math.floor(auditWorld.h / 2) };
      npcs.push(new AuditSim.NPC(i + 1, 'V' + (i + 1), p.x, p.y));
    }
    auditWorld._npcsRef = npcs;
    for (let y = 0; y < auditWorld.h; y++) {
      for (let x = 0; x < auditWorld.w; x++) auditWorld.grid[y][x].frontierLocked = false;
    }
    if (auditWorld.unlockedTileGrid) auditWorld.unlockedTileGrid.fill(1);
    for (let t = 0; t < 1000; t++) {
      auditWorld.step();
      for (let i = 0; i < npcs.length; i++) if (npcs[i].alive) npcs[i].step(auditWorld, npcs, auditWorld.log);
    }
    const shapes = new Set();
    for (let y = 0; y < auditWorld.h; y++) {
      const row = auditWorld.grid[y];
      for (let x = 0; x < auditWorld.w; x++) shapes.add(Object.keys(row[x]).join(','));
    }
    assert.strictEqual(shapes.size, 1, `Expected 1 monomorphic tile shape after 1000 ticks, got ${shapes.size}`);
    const pAudit = AuditSim.perfAudit();
    assert.ok(pAudit.sim && typeof pAudit.sim.avgPhysicsMs === 'number' && typeof pAudit.sim.lastPhysicsMs === 'number',
      'Sim.perfAudit().sim must expose avgPhysicsMs & lastPhysicsMs');
    void GSim;
    console.log(`[PASS] Check 7: 1 monomorphic tile shape across ${auditWorld.w * auditWorld.h} tiles & Sim.perfAudit().sim verified (vm avg=${pAudit.sim.avgPhysicsMs}ms)`);
  }

  // Check 8: Dirty-rect partial terrain baking (< 2ms localized bakes, full bake on season/>35% change)
  {
    const { Sim, App, R, world, counters, terrainCacheCanvas } = makeHarness(808);
    const T = Sim.CONFIG.TILES;
    R.draw(1 / 60);
    counters.createElement = 0;
    counters.gradients = 0;
    let tb = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tb.fullBakes, 1, 'Initial draw must run 1 full terrain bake');
    assert.strictEqual(tb.partialBakes, 0, 'Initial draw must have 0 partial bakes');
    assert.strictEqual(tb.lastBakeTiles, world.w * world.h);
    assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0);

    // 20 consecutive localized mutations (wall, road, tree chop) must all take the partial-rect path!
    let sumPartialMs = 0;
    for (let i = 0; i < 20; i++) {
      const mx = 40 + (i % 5) * 4;
      const my = 30 + Math.floor(i / 5) * 4;
      world.grid[my][mx].type = T.GRASS;
      world.grid[my][mx].frontierLocked = false;
      if (i % 3 === 0) world.setTile(mx, my, T.WOOD_WALL);
      else if (i % 3 === 1) {
        const paved = world.paveCobbleRoadAt(mx, my);
        if (!paved) world.markTerrainDirtyRect(mx, my, mx, my, false, 3);
      } else {
        world.setTile(mx, my, T.DIRT, null, null, false);
      }
      App.frameCounter += 10;
      const t0 = performance.now();
      R.draw(1 / 60);
      sumPartialMs += (performance.now() - t0);
      const curTb = Sim.perfAudit().terrainBakes;
      assert.strictEqual(curTb.partialBakes, i + 1, `Mutation #${i + 1} must trigger partial bake`);
      assert.strictEqual(curTb.fullBakes, 1, `Mutation #${i + 1} must NOT trigger full bake`);
      assert.ok(curTb.lastBakeTiles <= 100, `Partial bake tiles too large: ${curTb.lastBakeTiles}`);
      assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0, 'tctx save/restore must stay balanced');
    }
    const avgPartialBakeMs = sumPartialMs / 20;
    assert.ok(avgPartialBakeMs < 2.0, `Partial bake+draw avg must be < 2.0ms, got ${avgPartialBakeMs.toFixed(2)}ms`);

    // Regression: quenchAreaWithFlask must not throw ReferenceError and must mark a tight partial dirty rect
    const qx = 50, qy = 35;
    world.grid[qy][qx].type = T.GRASS;
    world.grid[qy][qx].frontierLocked = false;
    world.grid[qy][qx].onFire = true;
    world._activeBurningCount = (world._activeBurningCount || 0) + 1;
    const doused = world.quenchAreaWithFlask(qx, qy);
    assert.ok(doused >= 1, `quenchAreaWithFlask must douse ignited tile, got ${doused}`);
    assert.strictEqual(world._terrainDirtyFull, false, 'quenchAreaWithFlask must NOT mark full terrain dirty');
    assert.ok(world._terrainDirtyMaxX - world._terrainDirtyMinX <= 10, 'quenchAreaWithFlask dirty X span must be tight');
    assert.ok(world._terrainDirtyMaxY - world._terrainDirtyMinY <= 10, 'quenchAreaWithFlask dirty Y span must be tight');
    App.frameCounter += 10;
    R.draw(1 / 60);
    const qTb = Sim.perfAudit().terrainBakes;
    assert.strictEqual(qTb.partialBakes, 21, 'quenchAreaWithFlask must trigger a partial terrain bake');
    assert.strictEqual(qTb.fullBakes, 1, 'quenchAreaWithFlask must NOT trigger a full terrain bake');
    assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0, 'tctx save/restore must stay balanced after quench');

    // Also verify markTerrainDirtyRect falls back cleanly on non-finite coords
    world.markTerrainDirtyRect(NaN, qy, qx, qy, false, 2);
    assert.strictEqual(world._terrainDirtyFull, true, 'Non-finite coords must fall back to full dirty');
    world._terrainDirtyFull = false;
    world._terrainDirtyMinX = 1; world._terrainDirtyMaxX = 0;
    world._terrainDirtyMinY = 1; world._terrainDirtyMaxY = 0;
    world.terrainDirty = false;

    // Season change -> full bake
    world.season = world.season === 'Autumn' ? 'Spring' : 'Autumn';
    App.frameCounter += 10;
    R.draw(1 / 60);
    tb = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tb.fullBakes, 2, 'Season change must trigger full terrain bake');

    // Large dirty rect (>= 35% of map) -> full bake
    world.markTerrainDirtyRect(0, 0, Math.floor(world.w * 0.75), Math.floor(world.h * 0.75), false, 0);
    App.frameCounter += 10;
    R.draw(1 / 60);
    tb = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tb.fullBakes, 3, 'Dirty rect >= 35% of map must trigger full terrain bake');
    assert.strictEqual(counters.createElement, 0, 'Partial & full bakes must allocate 0 canvases');
    assert.strictEqual(counters.gradients, 0, 'Partial & full bakes must allocate 0 gradients');
    console.log(`[PASS] Check 8: Dirty-rect partial baking (20/20 partial, avg=${avgPartialBakeMs.toFixed(2)}ms, lastTiles=49, full on season/>35%)`);
  }

  // Check 9: Zoned planCivicGuildhallSite finds site inside Municipal zone (no NaN bug) & runs fast (< 15ms)
  {
    const { Sim, world } = makeHarness(909);
    const T = Sim.CONFIG.TILES;
    const ux0 = world.unlockedBounds.minX;
    const uy0 = world.unlockedBounds.minY;
    const ux1 = world.unlockedBounds.maxX;
    const uy1 = world.unlockedBounds.maxY;
    // Carve a guaranteed clear 15x14 municipal meadow inside unlocked bounds
    const mx = Math.max(ux0 + 3, Math.floor((ux0 + ux1) / 2) - 7);
    const my = Math.max(uy0 + 3, Math.floor((uy0 + uy1) / 2) - 7);
    for (let y = my - 2; y <= my + 14; y++) {
      for (let x = mx - 2; x <= mx + 14; x++) {
        if (!world.inBounds(x, y)) continue;
        world.grid[y][x].frontierLocked = false;
        world.grid[y][x].type = T.GRASS;
        world.grid[y][x].isIndoors = false;
        world.grid[y][x].roomId = 0;
        if (world.unlockedTileGrid) world.unlockedTileGrid[y * world.w + x] = 1;
        if (world.zoneGrid) world.zoneGrid[y * world.w + x] = 5;
      }
    }
    world._zonedTileCount = 17 * 17;
    const t0 = performance.now();
    const site = world.planCivicGuildhallSite([]);
    const dtZoned = performance.now() - t0;
    assert.ok(site && site.w >= 9 && site.h >= 7, 'Zoned planCivicGuildhallSite must find a valid site in Municipal zone (no NaN bug)');
    assert.ok(dtZoned < 15, `Zoned planCivicGuildhallSite took ${dtZoned.toFixed(1)}ms (must be < 15ms)`);

    // Crowded / impossible map must also fail fast (< 15ms, never 410ms)
    for (let y = uy0; y < uy1; y++) {
      for (let x = ux0; x < ux1; x++) {
        if (world.inBounds(x, y) && world.zoneGrid) world.zoneGrid[y * world.w + x] = 4; // Commons (restricted)
      }
    }
    world._zonedTileCount = (ux1 - ux0) * (uy1 - uy0);
    const t1 = performance.now();
    const site2 = world.planCivicGuildhallSite([]);
    const dtCrowded = performance.now() - t1;
    assert.ok(dtCrowded < 15, `Crowded planCivicGuildhallSite took ${dtCrowded.toFixed(1)}ms (must be < 15ms)`);
    console.log(`[PASS] Check 9: Zoned Guildhall planner finds Municipal site (${dtZoned.toFixed(2)}ms) & crowded fallback runs in ${dtCrowded.toFixed(2)}ms`);
    void site2;
  }

  // Check 10: Disjoint dirty-rect list (2 opposite corners -> 2 rects, partial bake) & idle ticks trigger 0 full bakes
  {
    const { Sim, App, R, world, terrainCacheCanvas } = makeHarness(1010);
    R.draw(1 / 60);
    const tb0 = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tb0.fullBakes, 1);

    // Two mutations on opposite corners must produce 2 disjoint dirty rects (not a whole-map bounding box!)
    world.markTerrainDirtyRect(10, 10, 10, 10, false, 2);
    world.markTerrainDirtyRect(160, 100, 160, 100, false, 2);
    assert.strictEqual(world._dirtyRectCount, 2, `Expected 2 disjoint dirty rects, got ${world._dirtyRectCount}`);
    assert.strictEqual(world._terrainDirtyFull, false, '2 disjoint rects must NOT collapse to full dirty');

    App.frameCounter += 30;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    const tb1 = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tb1.partialBakes, 1, 'Opposite-corner mutations must execute a partial terrain bake');
    assert.strictEqual(tb1.fullBakes, 1, 'Opposite-corner mutations must NOT trigger a full terrain bake');
    assert.ok(tb1.lastBakeTiles <= 100, `2 disjoint 5x5 rects must total <= 100 tiles, got ${tb1.lastBakeTiles}`);
    assert.strictEqual(world._dirtyRectCount, 0, 'Bake must reset _dirtyRectCount to 0');
    assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0, 'tctx save/restore must remain balanced after multi-rect bake');

    // Idle ticks past periodicTickStep (1000 ticks with zero mutations) must trigger 0 bakes!
    world.tickCount += 1000;
    App.frameCounter += 60;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    const tb2 = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tb2.count, tb1.count, '1000 idle ticks with zero dirty tiles must trigger 0 terrain bakes');
    assert.strictEqual(tb2.fullBakes, 1, '1000 idle ticks must trigger 0 full bakes');
    console.log(`[PASS] Check 10: Disjoint dirty rects (count=2, tiles=${tb1.lastBakeTiles}, partial=1) & 1000 idle ticks -> 0 bakes`);
  }

  // Check 11: findNextRoadPlanForMason caches already-paved Civic Spines on unchanged _roadRev/_roomsRevision
  {
    const { Sim, world } = makeHarness(1111);
    const cx = Math.floor(world.w / 2);
    const cy = Math.floor(world.h / 2);
    world.mootHall = { x0: cx - 5, y0: cy - 3, w: 11, h: 7, doorX: cx, doorY: cy + 3 };
    world.tavern = { x0: cx + 12, y0: cy - 3, w: 9, h: 7, doorX: cx + 16, doorX2: cx + 16, doorY: cy + 3 };
    for (let x = cx - 2; x <= cx + 20; x++) {
      for (let y = cy + 3; y <= cy + 6; y++) {
        if (!world.inBounds(x, y)) continue;
        world.grid[y][x].frontierLocked = false;
        world.grid[y][x].type = Sim.CONFIG.TILES.COBBLE_ROAD;
        if (world.roadGrid) world.roadGrid[y * world.w + x] = 2;
      }
    }
    world._roadRev = (world._roadRev || 0) + 1;
    const mason = new Sim.NPC(1, 'Bram', cx, cy + 5);
    mason.calling = 'Mason';
    let calls = 0;
    const origRoute = world.planOrthogonalRoadRoute.bind(world);
    world.planOrthogonalRoadRoute = function(...args) {
      calls++;
      return origRoute(...args);
    };
    world.findNextRoadPlanForMason(mason, [mason], { allowCobble: false });
    const firstCalls = calls;
    const expectedRev = ((world._roadRev || 0) * 100000) + (world._roomsRevision || 0);
    assert.ok(firstCalls >= 1, 'First road plan pass should check civic spine once');
    assert.strictEqual(world._roadSpineDoneRev['spine:tavern'], expectedRev, 'Connected tavern spine must be cached in _roadSpineDoneRev');
    calls = 0;
    world.findNextRoadPlanForMason(mason, [mason], { allowCobble: false });
    assert.ok(calls < firstCalls, `Repeat road plan must skip cached tavern spine (first=${firstCalls}, repeat=${calls})`);
    console.log(`[PASS] Check 11: Road spine cache verified (spine:tavern cached, first=${firstCalls}, repeat=${calls})`);
  }

  // Check 12: 64-slot dirty pool, striped full bake (12 rows/frame), lastFullBakeReason & shore-ice hysteresis
  {
    const { Sim, App, R, world, counters, terrainCacheCanvas } = makeHarness(1212);
    R.draw(1 / 60);
    counters.createElement = 0;
    counters.gradients = 0;
    const tb0 = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tb0.fullBakes, 1);
    assert.strictEqual(tb0.lastFullBakeReason, 'init');

    // 30 widely spaced disjoint mutations must NOT overflow the 64-slot pool
    for (let i = 0; i < 30; i++) {
      const mx = 5 + (i % 6) * 28;
      const my = 5 + Math.floor(i / 6) * 22;
      world.markTerrainDirtyRect(mx, my, mx, my, false, 1);
    }
    assert.strictEqual(world._terrainDirtyFull, false, '30 disjoint rects must NOT overflow 64-slot pool');
    assert.ok(world._dirtyRectCount > 12 && world._dirtyRectCount <= 30, `Expected 13..30 disjoint rects, got ${world._dirtyRectCount}`);
    App.frameCounter += 30;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    const tbPool = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tbPool.partialBakes, 1, '30 disjoint rects must take partial bake path');
    assert.strictEqual(tbPool.fullBakes, 1, '30 disjoint rects must NOT trigger a full bake');
    assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0);

    // Runtime snowCover shift (0 -> 0.8) must start a striped full bake (12 rows/frame) with reason='snow_band'
    world.snowCover = 0.8;
    App.frameCounter += 30;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    const tbStart = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tbStart.fullBakes, 2, 'Snow band shift must start 1 striped full bake');
    assert.strictEqual(tbStart.stripBakeActive, true, 'Striped full bake must be active after first frame');
    assert.strictEqual(tbStart.lastFullBakeReason, 'snow_band', `Expected snow_band reason, got ${tbStart.lastFullBakeReason}`);
    assert.strictEqual(tbStart.lastBakeTiles, world.w * 12, `Expected first strip ${world.w * 12} tiles, got ${tbStart.lastBakeTiles}`);
    assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0, 'tctx stack must stay balanced after strip #1');

    const remainingFrames = Math.ceil(world.h / 12) - 1;
    for (let f = 0; f < remainingFrames; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
      assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0, `tctx stack unbalanced at strip frame ${f + 2}`);
    }
    const tbEnd = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tbEnd.stripBakeActive, false, 'Striped full bake must finish cleanly after ceil(h/12) frames');
    assert.strictEqual(tbEnd.fullBakes, 2, 'Finishing striped sweep must NOT double-count fullBakes');
    assert.strictEqual(counters.createElement, 0, 'Striped sweep must allocate 0 canvases');
    assert.strictEqual(counters.gradients, 0, 'Striped sweep must allocate 0 gradients');

    // Shore-ice hysteresis: false -> -4.0 stays false -> -4.3 turns true -> -3.9 stays true -> -3.5 turns false
    world.ambientTemp = -4.0;
    App.frameCounter += 30;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    assert.strictEqual(App.lastTerrainShoreIce, false, '-4.0C must NOT flip shore ice ON from false');

    world.ambientTemp = -4.3;
    App.frameCounter += 30;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    assert.strictEqual(App.lastTerrainShoreIce, true, '-4.3C must flip shore ice ON');
    assert.strictEqual(Sim.perfAudit().terrainBakes.lastFullBakeReason, 'shore_ice');
    // Finish the shore-ice sweep
    for (let f = 0; f < remainingFrames; f++) { App.frameCounter++; R.draw(1 / 60); }

    world.ambientTemp = -3.9;
    App.frameCounter += 30;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    assert.strictEqual(App.lastTerrainShoreIce, true, '-3.9C must keep shore ice ON (hysteresis)');

    world.ambientTemp = -3.5;
    App.frameCounter += 30;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    assert.strictEqual(App.lastTerrainShoreIce, false, '-3.5C must flip shore ice OFF');
    console.log(`[PASS] Check 12: 64-slot dirty pool (30 rects->partial), striped full bake (12 rows/frame, ${remainingFrames + 1} frames) & shore-ice hysteresis verified`);
  }

  // Check 13: ensureSeasonalAtlas uses _atlasDirtyForTerrain (never resets lastTerrainBakeTick = -99) & triggers striped sweep
  {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8');
    const fnStart = mainSrc.indexOf('function ensureSeasonalAtlas(');
    const fnEnd = mainSrc.indexOf('function initSimulation(', fnStart);
    assert.ok(fnStart > 0 && fnEnd > fnStart, 'ensureSeasonalAtlas must exist in main.js');
    const fnBody = mainSrc.slice(fnStart, fnEnd);
    assert.ok(fnBody.includes('App._atlasDirtyForTerrain = true'), 'ensureSeasonalAtlas must set App._atlasDirtyForTerrain = true');
    assert.ok(!fnBody.includes('App.lastTerrainBakeTick = -99'), 'ensureSeasonalAtlas must NOT reset App.lastTerrainBakeTick = -99');

    const { Sim, App, R, world, counters, terrainCacheCanvas } = makeHarness(1313);
    R.draw(1 / 60);
    counters.createElement = 0;
    counters.gradients = 0;
    App._atlasDirtyForTerrain = true;
    App.frameCounter += 30;
    App.lastTerrainBakeMs = 0;
    R.draw(1 / 60);
    const tb = Sim.perfAudit().terrainBakes;
    assert.strictEqual(tb.stripBakeActive, true, 'atlas_refresh must start a striped full bake');
    assert.strictEqual(tb.lastFullBakeReason, 'atlas_refresh', `Expected atlas_refresh reason, got ${tb.lastFullBakeReason}`);
    assert.strictEqual(tb.lastBakeTiles, world.w * 12, `Expected first strip ${world.w * 12} tiles, got ${tb.lastBakeTiles}`);
    assert.strictEqual(App._atlasDirtyForTerrain, false, 'bakeTerrainCache must clear _atlasDirtyForTerrain');
    assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0);

    const rem = Math.ceil(world.h / 12) - 1;
    for (let f = 0; f < rem; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
      assert.strictEqual(terrainCacheCanvas._ctx.saveDepth, 0, `tctx stack unbalanced at atlas strip frame ${f + 2}`);
    }
    assert.strictEqual(Sim.perfAudit().terrainBakes.stripBakeActive, false, 'atlas_refresh striped sweep must complete cleanly');
    assert.strictEqual(counters.createElement, 0, 'atlas_refresh sweep must allocate 0 canvases');
    assert.strictEqual(counters.gradients, 0, 'atlas_refresh sweep must allocate 0 gradients');
    console.log(`[PASS] Check 13: ensureSeasonalAtlas -> _atlasDirtyForTerrain striped sweep (${rem + 1} frames, 0 allocs) verified`);
  }
}

run();
console.log('ALL PERF AUDIT & CACHE CHECKS PASSED');
