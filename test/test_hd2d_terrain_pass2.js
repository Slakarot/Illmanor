'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeRecordingCtx(counters = null) {
  const rects = [];
  const draws = [];
  let _comp = 'source-over';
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
    get globalCompositeOperation() { return _comp; },
    set globalCompositeOperation(v) { _comp = v; },
    fillRect(x, y, w, h) {
      if (counters && counters.recordRects) rects.push({ x, y, w, h, fill: this.fillStyle, alpha: this.globalAlpha });
    },
    clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, ellipse() {}, rect() {}, clip() {},
    fill() {}, stroke() {}, save() {}, restore() {}, setLineDash() {},
    translate() {}, scale() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    createRadialGradient() {
      if (counters) counters.gradients++;
      return { addColorStop() {} };
    },
    drawImage() {
      draws.push(arguments[0]);
    }, fillText() {}, strokeRect() {}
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
  const counters = { createElement: 0, gradients: 0, recordRects: true };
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
  const world = Sim.withSeededRandom(`hd2d-p2-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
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

  // Check 1: Dirty-flagged terrain cache invalidation & zero redundant re-bakes
  {
    const { Sim, App, R, world, counters } = makeHarness(101);
    const T = Sim.CONFIG.TILES;
    clearGrass(world, T, 10, 10, 30, 30);

    R.draw(1 / 60);
    const b1 = R.getTerrainBakeCount();
    assert.strictEqual(b1, 1, 'Initial draw() should bake terrain cache once');

    counters.createElement = 0;
    counters.gradients = 0;
    counters.recordRects = false;
    for (let f = 0; f < 30; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    assert.strictEqual(R.getTerrainBakeCount(), b1, 'Steady frames must NOT re-bake terrain cache');
    assert.strictEqual(counters.createElement, 0, 'Steady frames must allocate 0 canvases');
    assert.strictEqual(counters.gradients, 0, 'Steady frames must allocate 0 gradients');

    // Laying a road bumps _roadRev -> immediate re-bake
    world.paveCobbleRoadAt(18, 18);
    App.frameCounter++;
    R.draw(1 / 60);
    assert.strictEqual(R.getTerrainBakeCount(), b1 + 1, 'Laying a road must invalidate and re-bake terrain cache');

    // Flipping HD-2D Atmosphere -> immediate re-bake
    App.hd2dAtmosphere = false;
    App.frameCounter++;
    R.draw(1 / 60);
    assert.strictEqual(R.getTerrainBakeCount(), b1 + 2, 'Flipping HD-2D Atmosphere must re-bake terrain cache');
    App.hd2dAtmosphere = true;
    App.frameCounter++;
    R.draw(1 / 60);
    assert.strictEqual(R.getTerrainBakeCount(), b1 + 3, 'Re-enabling HD-2D Atmosphere must re-bake terrain cache');

    // Season change -> immediate re-bake
    world.season = 'Autumn';
    App.frameCounter++;
    R.draw(1 / 60);
    assert.strictEqual(R.getTerrainBakeCount(), b1 + 4, 'Season change must re-bake terrain cache');

    // Snow-cover band shift -> immediate re-bake
    world.snowCover = 0.65;
    App.frameCounter++;
    R.draw(1 / 60);
    assert.strictEqual(R.getTerrainBakeCount(), b1 + 5, 'Snow-cover band shift must re-bake terrain cache');

    // Clearing a tile (sets terrainDirty) at 1x -> immediate re-bake
    world.setTile(18, 18, T.GRASS, null, null, true);
    App.frameCounter++;
    R.draw(1 / 60);
    assert.strictEqual(R.getTerrainBakeCount(), b1 + 6, 'Clearing a tile must re-bake terrain cache');

    // Loading a new world object -> immediate re-bake
    const w2 = Sim.withSeededRandom('hd2d-p2-new', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
    if (w2.unlockedTileGrid) w2.unlockedTileGrid.fill(1);
    App.world = w2;
    App.frameCounter++;
    R.draw(1 / 60);
    assert.strictEqual(R.getTerrainBakeCount(), b1 + 7, 'Loading a new world must re-bake terrain cache');
    console.log('[PASS] Check 1: Dirty-flagged terrain cache invalidation & zero redundant re-bakes');
  }

  // Check 2: Multi-tone deterministic procedural turf noise (4 shades across all seasons + snow)
  {
    const { R } = makeHarness(202);
    const seen = new Set();
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const s = R.sampleTurfShadeIndex(x, y);
        assert.ok(s >= 0 && s <= 3, `Shade index must be 0..3, got ${s}`);
        assert.strictEqual(s, R.sampleTurfShadeIndex(x, y), 'Turf noise must be strictly deterministic');
        seen.add(s);
      }
    }
    assert.strictEqual(seen.size, 4, `Expected all 4 turf shades across 32x32 sample, saw ${Array.from(seen)}`);

    for (const season of ['Spring', 'Summer', 'Autumn', 'Winter']) {
      const c = makeRecordingCtx({ recordRects: true });
      R.drawHd2dTurfNoise(c, 0, 0, 16, 12, 14, 12345, season, 0);
      assert.ok(c.rects.length + c.draws.length >= 1, `${season} turf noise should paint multi-tone rects or soft radial patch`);
    }
    const cs = makeRecordingCtx({ recordRects: true });
    R.drawHd2dTurfNoise(cs, 0, 0, 16, 12, 14, 12345, 'Winter', 8);
    assert.ok(cs.rects.length + cs.draws.length >= 1, 'Winter snow-drift noise should paint rects or soft radial patch');
    console.log('[PASS] Check 2: Multi-tone deterministic 4-shade procedural turf & snow-drift noise');
  }

  // Check 3: Organic 4-bit riverbank bevels, inner/outer corners, foam rim & bridge piling halos
  {
    const { Sim, R, world } = makeHarness(303);
    const T = Sim.CONFIG.TILES;
    clearGrass(world, T, 10, 10, 26, 26);

    // L-shaped water body with inner corner (15,15) touching N+W land and outer corner (16,16)
    world.setTile(15, 15, T.WATER, null, null, true);
    world.setTile(16, 15, T.WATER, null, null, true);
    world.setTile(15, 16, T.WATER, null, null, true);
    world.setTile(16, 16, T.WATER, null, null, true);
    world.setTile(17, 16, T.WATER, null, null, true);
    world.setTile(16, 17, T.WOOD_BRIDGE, null, null, true);

    assert.strictEqual(R.getWaterLandBitmask(world, 15, 15), 9, 'NW inner corner must have N|W (9) bitmask');
    assert.strictEqual(R.getWaterLandBitmask(world, 16, 15), 3, 'NE inner corner must have N|E (3) bitmask');
    assert.strictEqual(R.getWaterLandBitmask(world, 16, 16), 0, 'Interior/outer-bend tile must have cardinal bitmask 0');

    const cInner = makeRecordingCtx({ recordRects: true });
    R.drawHd2dShorelineBevel(cInner, world, 15, 15, 0, 0, 16, 100, T.WATER, 'Summer', 0);
    assert.ok(cInner.rects.some((r) => r.fill === 'rgba(72, 152, 166, 0.34)'), 'Shallow-water rim must render');
    assert.ok(cInner.rects.some((r) => r.fill === 'rgba(224, 246, 255, 0.26)'), 'Faint foam edge must render');

    const cOuter = makeRecordingCtx({ recordRects: true });
    R.drawHd2dShorelineBevel(cOuter, world, 16, 16, 0, 0, 16, 101, T.WATER, 'Summer', 0);
    assert.ok(cOuter.rects.length >= 2, 'Outer bend (NE land diagonal) should draw rounded headland nub');

    const cBridge = makeRecordingCtx({ recordRects: true });
    R.drawHd2dShorelineBevel(cBridge, world, 16, 17, 0, 0, 16, 102, T.WOOD_BRIDGE, 'Summer', 0);
    assert.ok(cBridge.rects.some((r) => r.fill === 'rgba(72, 152, 166, 0.34)'), 'Bridge piling eddy halo must render');
    assert.ok(cBridge.rects.some((r) => r.fill === 'rgba(224, 246, 255, 0.26)'), 'Bridge piling foam arc must render');
    console.log('[PASS] Check 3: 4-bit riverbank bevels, inner/outer corners, foam rim & bridge piling halos');
  }

  // Check 4: Soft deterministic road & path grass-tuft overhang
  {
    const { Sim, R, world } = makeHarness(404);
    const T = Sim.CONFIG.TILES;
    clearGrass(world, T, 10, 10, 26, 26);

    world.paveCobbleRoadAt(15, 15);
    // Bordered by grass on all 4 sides -> should emit overhang tufts on all 4 edges
    const cOpen = makeRecordingCtx({ recordRects: true });
    R.drawHd2dRoadGrassOverhang(cOpen, world, 15, 15, 240, 240, 16, 0x13579, 'Summer', 0, false, false, false, false, 242, 242, 12, 12);
    assert.ok(cOpen.rects.length >= 16, `Expected overhang tufts on all 4 grass seams, got ${cOpen.rects.length}`);
    // Verify tufts never invade road core (center 8x8: x=244..252, y=244..252)
    assert.ok(cOpen.rects.every((r) => r.x < 245 || r.x >= 251 || r.y < 245 || r.y >= 251),
      'Road grass overhang must stay strictly along the outer 1-2px seam');

    // Fully joined / non-grass borders -> zero overhang
    const cJoined = makeRecordingCtx({ recordRects: true });
    R.drawHd2dRoadGrassOverhang(cJoined, world, 15, 15, 240, 240, 16, 0x13579, 'Summer', 0, true, true, true, true, 240, 240, 16, 16);
    assert.strictEqual(cJoined.rects.length, 0, 'Connected road edges must emit zero grass overhang');
    // Heavy snow hides grass overhang
    const cSnow = makeRecordingCtx({ recordRects: true });
    R.drawHd2dRoadGrassOverhang(cSnow, world, 15, 15, 240, 240, 16, 0x13579, 'Winter', 0.8, false, false, false, false, 242, 242, 12, 12);
    assert.strictEqual(cSnow.rects.length, 0, 'Deep snow should suppress grass overhang');
    console.log('[PASS] Check 4: Soft deterministic road grass edge overhang verified');
  }

  // Check 5: Performance floor (>130 FPS) & 38x ?v=404 cache-buster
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
    world.hour = 14.0;
    R.draw(1 / 60);
    counters.createElement = 0;
    counters.gradients = 0;
    counters.recordRects = false;
    const t0 = performance.now();
    for (let f = 0; f < 100; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    const msPerFrame = (performance.now() - t0) / 100;
    assert.strictEqual(counters.createElement, 0, 'Zero per-frame canvas allocations');
    assert.strictEqual(counters.gradients, 0, 'Zero per-frame gradient allocations');
    assert.ok(msPerFrame < 7.0, `Expected <7.0 ms/frame (>140 FPS floor), got ${msPerFrame.toFixed(3)} ms/frame`);

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.strictEqual((html.match(/\?v=404/g) || []).length, 38, 'Expected 38 ?v=404 cache-buster tags');
    console.log(`[PASS] Check 5: 100-frame benchmark ${msPerFrame.toFixed(3)} ms/frame (>${(1000 / Math.max(0.01, msPerFrame)).toFixed(0)} FPS) & 38x ?v=404`);
  }

  console.log('\nALL 5/5 HD-2D TERRAIN PASS 2 TESTS PASSED!');
}

run();
