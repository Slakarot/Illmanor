'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeRecordingCtx(counters = null, taintGetImageData = false) {
  let saveDepth = 0;
  let comp = 'source-over';
  let tx = 0, ty = 0, sx = 1, sy = 1, rot = 0, alpha = 1;
  const stack = [];
  const draws = [];
  const ops = [];
  const fills = [];
  const ellipses = [];
  const ctx = {
    get saveDepth() { return saveDepth; },
    get globalCompositeOperation() { return comp; },
    set globalCompositeOperation(v) { comp = v; ops.push(v); },
    get globalAlpha() { return alpha; },
    set globalAlpha(v) { alpha = v; },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    imageSmoothingEnabled: true,
    draws,
    ops,
    fills,
    ellipses,
    _pixelBuf: null,
    reset() {
      draws.length = 0; ops.length = 0; fills.length = 0; ellipses.length = 0;
      saveDepth = 0; stack.length = 0; tx = 0; ty = 0; sx = 1; sy = 1; rot = 0; alpha = 1; comp = 'source-over';
    },
    save() { saveDepth++; stack.push({ tx, ty, sx, sy, rot, alpha, comp }); },
    restore() {
      saveDepth--;
      assert.ok(saveDepth >= 0, 'save/restore stack underflow');
      const s = stack.pop();
      tx = s.tx; ty = s.ty; sx = s.sx; sy = s.sy; rot = s.rot; alpha = s.alpha; comp = s.comp;
    },
    translate(x, y) { tx += x; ty += y; },
    scale(x, y) { sx *= x; sy *= y; },
    rotate(a) { rot += a; },
    transform() {},
    setTransform() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, rect() {}, clip() {}, fill() {}, stroke() {}, setLineDash() {},
    ellipse(x, y, rx, ry) { ellipses.push({ x, y, rx, ry }); },
    fillRect(x, y, w, h) { fills.push({ x, y, w, h, fill: this.fillStyle, comp }); },
    clearRect() {},
    strokeRect() {},
    fillText() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
    getImageData(x, y, w, h) {
      if (taintGetImageData) throw new Error('SecurityError: tainted canvas');
      if (!this._pixelBuf || this._pixelBuf.length !== w * h * 4) {
        const d = new Uint8ClampedArray(w * h * 4);
        // Pixel 0: icy-blue bear fur (107, 136, 204, 255)
        d[0] = 107; d[1] = 136; d[2] = 204; d[3] = 255;
        // Pixel 1: dark outline (24, 24, 24, 255)
        d[4] = 24; d[5] = 24; d[6] = 24; d[7] = 255;
        // Pixel 2: white eye glint (248, 248, 248, 255)
        d[8] = 248; d[9] = 248; d[10] = 248; d[11] = 255;
        this._pixelBuf = d;
      }
      return { data: this._pixelBuf, width: w, height: h };
    },
    putImageData(imgData) {
      this._pixelBuf = imgData.data;
    },
    drawImage(img) {
      if (counters && counters.recordDraws !== false) {
        draws.push({
          img, tx, ty, sx, sy, rot, alpha,
          args: Array.prototype.slice.call(arguments, 1)
        });
      }
    }
  };
  return ctx;
}

function makeMockCanvas(w, h, counters = null, taintGetImageData = false) {
  const c = makeRecordingCtx(counters, taintGetImageData);
  return {
    width: w,
    height: h,
    _ctx: c,
    getContext() { return c; }
  };
}

function makeHarness(seed = 404, taintGetImageData = false) {
  const counters = { createElement: 0, recordDraws: true, createdCanvases: [] };
  const doc = {
    head: null,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => {
      counters.createElement++;
      const cv = makeMockCanvas(16, 16, counters, taintGetImageData);
      counters.createdCanvases.push(cv);
      return cv;
    },
    addEventListener: () => {}
  };
  const simCtx = createSimContext(seed, {
    exclude: ['src/ui_tips.js', 'src/ui_tooltips.js', 'src/ui.js', 'src/main.js'],
    document: doc
  });
  const { Sim } = simCtx;
  const world = Sim.withSeededRandom(`wildlife-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
  world.isTileUnlocked = () => true;
  world.wildlife = [];
  world.pets = [];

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
    lightCanvas: makeMockCanvas(320, 180, counters),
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
    camera: { zoom: 1, x: 20, y: 20, w: 80, h: 45, followNpcId: 0 },
    viewMode: 'normal',
    hd2dAtmosphere: true,
    spriteEnvironment: true,
    spriteVillagers: false,
    spriteBuildings: false,
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  const mockSheet = { _msReady: true, complete: true, naturalWidth: 512, naturalHeight: 193, width: 512, height: 193 };
  return { Sim, App, R, world, counters, canvas, mockSheet };
}

function run() {
  verifyAllScriptsParse();

  // Check 1: animals.png exists (512x193 RGBA with alpha) & 38x ?v=404 in index.html
  {
    const sheetPath = path.join(ROOT, 'assets', 'sprites', 'animals.png');
    assert.ok(fs.existsSync(sheetPath), 'assets/sprites/animals.png must exist');
    const buf = fs.readFileSync(sheetPath);
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    const colorType = buf[25];
    assert.strictEqual(w, 512, `Expected width 512, got ${w}`);
    assert.strictEqual(h, 193, `Expected height 193, got ${h}`);
    assert.strictEqual(colorType, 6, 'Expected RGBA colorType=6');

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const vCount = (html.match(/\?v=404\b/g) || []).length;
    assert.strictEqual(vCount, 38, `Expected exactly 38 ?v=404 tags in index.html, got ${vCount}`);
    console.log('[PASS] Check 1: animals.png (512x193 RGBA) & 38x ?v=404 cache-buster tags verified');
  }

  // Check 2: Load-time slicing (6 species, tight bboxes, Hawk shadow stripped), Bear grizzly recolor & file:// fallback
  {
    const { Sim, counters, mockSheet } = makeHarness(101, false);
    const Sp = Sim.Sprites;
    const beforeCanv = counters.createElement;
    assert.strictEqual(Sp._injectMockWildlifeSheetForTest(mockSheet), true);
    assert.strictEqual(Sp.isWildlifeReady(), true);
    assert.strictEqual(counters.createElement - beforeCanv, 6, 'Must slice strictly 6 cached species canvases once at load time');

    const hawk = Sp.getWildlifeSlice('hawk');
    assert.strictEqual(hawk.w, 21);
    assert.strictEqual(hawk.h, 26, 'Hawk must crop out detached shadow rows (y>=40)');
    assert.strictEqual(Sp.getWildlifeSlice('slime'), null, 'Must never slice fantasy monster cells');

    const bear = Sp.getWildlifeSlice('bear');
    const bData = bear.canvas._ctx._pixelBuf;
    assert.ok(bData[0] > bData[2] + 30, `Bear fur pixel must shift from icy-blue to warm brown, got (${bData[0]},${bData[1]},${bData[2]})`);
    assert.strictEqual(bData[4], 24, 'Bear dark outline must stay untouched');
    assert.strictEqual(bData[8], 248, 'Bear white eye glint must stay untouched');

    // file:// SecurityError fallback uses Skia-safe source-atop (never 'color' blend)
    const fH = makeHarness(102, true);
    assert.strictEqual(fH.Sim.Sprites._injectMockWildlifeSheetForTest(fH.mockSheet), true);
    const fBear = fH.Sim.Sprites.getWildlifeSlice('bear');
    assert.ok(fBear.canvas._ctx.ops.includes('source-atop'), 'Tainted fallback must use source-atop blend');
    assert.ok(!fBear.canvas._ctx.ops.includes('color'), 'Must NEVER use color blend mode');
    console.log('[PASS] Check 2: 6 species tight-sliced once, Hawk shadow cropped, Bear grizzly recolor & source-atop fallback verified');
  }

  // Check 3: Directional flip, anchored ground shadow + hop bob, idle breathing, downed carcass & toggle-OFF fallback
  {
    const { Sim, App, R, world, canvas, mockSheet } = makeHarness(202);
    Sim.Sprites._injectMockWildlifeSheetForTest(mockSheet);
    const cctx = canvas._ctx;

    // Deer (nativeDir = -1) moving RIGHT -> must flip horizontally (sx < 0)
    const deer = { id: 1, active: true, kind: 'deer', x: 52, y: 40, rx: 50, ry: 40, facing: 1, facingLeft: false, hp: 16, maxHp: 16, fleeTicks: 10 };
    // Wolf (nativeDir = +1) moving LEFT -> must flip horizontally (sx < 0)
    const wolf = { id: 2, active: true, kind: 'wolf', x: 56, y: 40, rx: 58, ry: 40, facing: -1, facingLeft: true, hp: 20, maxHp: 20, fleeTicks: 0 };
    // Bear idle -> breathing pulse, no rotation
    const bear = { id: 3, active: true, kind: 'bear', x: 64, y: 40, rx: 64, ry: 40, facing: 1, facingLeft: false, hp: 36, maxHp: 36, fleeTicks: 0 };
    // Downed boar carcass -> rotated 90deg + dimmed alpha
    const boar = { id: 4, active: true, kind: 'boar', x: 70, y: 40, rx: 70, ry: 40, facing: 1, facingLeft: false, hp: 0, maxHp: 26, isCarcass: true, fleeTicks: 0 };
    world.wildlife = [deer, wolf, bear, boar];

    App.frameCounter = 11;
    cctx.reset();
    R.draw(1 / 60);
    const footY = (40 + 0.78) * 16;
    const deerDraw = cctx.draws.find(d => d.img === Sim.Sprites.getWildlifeSlice('deer').canvas);
    const wolfDraw = cctx.draws.find(d => d.img === Sim.Sprites.getWildlifeSlice('wolf').canvas);
    const bearDraw = cctx.draws.find(d => d.img === Sim.Sprites.getWildlifeSlice('bear').canvas);
    const boarDraw = cctx.draws.find(d => d.img === Sim.Sprites.getWildlifeSlice('boar').canvas);

    assert.ok(deerDraw && deerDraw.sx < 0, 'Deer (native left) moving right must mirror horizontally');
    assert.ok(deerDraw.ty < footY, `Fleeing deer must hop above ground shadow (ty=${deerDraw.ty}, footY=${footY})`);
    assert.ok(wolfDraw && wolfDraw.sx < 0, 'Wolf (native right) moving left must mirror horizontally');
    assert.ok(bearDraw && Math.abs(bearDraw.rot) < 0.001 && bearDraw.sy !== 1, 'Idle bear must show subtle breathing scaleY with 0 rotation');
    assert.ok(boarDraw && Math.abs(boarDraw.rot - Math.PI * 0.5) < 0.001 && boarDraw.alpha < 0.8, 'Downed carcass must rotate 90deg and dim alpha');
    assert.strictEqual(cctx.saveDepth, 0, 'Canvas save/restore stack must remain balanced');

    // Toggle OFF falls back cleanly to legacy procedural rendering
    App.spriteEnvironment = false;
    cctx.reset();
    R.draw(1 / 60);
    const spSlices = cctx.draws.filter(d => d.img && d.img === Sim.Sprites.getWildlifeSlice('deer').canvas);
    assert.strictEqual(spSlices.length, 0, 'spriteEnvironment=false must fall back cleanly to procedural wildlife');
    App.spriteEnvironment = true;
    console.log('[PASS] Check 3: Directional flips, hop-bob + pinned shadow, idle breathing, carcass pose & toggle-OFF fallback verified');
  }

  // Check 4: Unified Y-sorting orders wildlife & pets with villagers
  {
    const { Sim, App, R, world, canvas, mockSheet } = makeHarness(303);
    Sim.Sprites._injectMockWildlifeSheetForTest(mockSheet);
    const cctx = canvas._ctx;

    const northDeer = { id: 10, active: true, kind: 'deer', x: 50, y: 38, rx: 50, ry: 38, facing: 1, facingLeft: false, hp: 16, maxHp: 16, fleeTicks: 0 };
    const southBoar = { id: 11, active: true, kind: 'boar', x: 50, y: 42, rx: 50, ry: 42, facing: 1, facingLeft: false, hp: 26, maxHp: 26, fleeTicks: 0 };
    world.wildlife = [southBoar, northDeer];
    const pet = { id: 1, active: true, ownerId: 1, kind: 'boar', trait: 'Ember', x: 50, y: 40, rx: 50, ry: 40, facing: 1, sparTicks: 0 };
    world.pets = [pet];

    cctx.reset();
    R.draw(1 / 60);
    const ys = cctx.draws
      .filter(d => d.img && (d.img === Sim.Sprites.getWildlifeSlice('deer').canvas || d.img === Sim.Sprites.getWildlifeSlice('boar').canvas))
      .map(d => d.ty);
    assert.strictEqual(ys.length, 3, 'Expected 2 wildlife + 1 pet sprite draws');
    assert.ok(ys[0] < ys[1] && ys[1] < ys[2], `Unified Y-sort out of order: ${ys.join(', ')}`);
    console.log('[PASS] Check 4: Unified Y-sorting orders wildlife & pets strictly by base Y');
  }

  // Check 5: 120-frame x 24 wildlife + 8 pets benchmark (< 7.6ms/frame, 0 allocs, tintCache=0)
  {
    const { Sim, App, R, world, counters, canvas, mockSheet } = makeHarness(505);
    Sim.Sprites._injectMockWildlifeSheetForTest(mockSheet);
    R.draw(1 / 60); // warm terrain cache

    const kinds = ['deer', 'boar', 'wolf', 'bear', 'hawk', 'cat'];
    world.wildlife = Array.from({ length: 24 }, (_, i) => ({
      id: i + 1, active: true, kind: kinds[i % kinds.length],
      x: 35 + (i % 8) * 5, y: 30 + Math.floor(i / 8) * 5,
      rx: 34.6 + (i % 8) * 5, ry: 30 + Math.floor(i / 8) * 5,
      facing: 1, facingLeft: false, hp: 20, maxHp: 20, fleeTicks: i % 3 === 0 ? 12 : 0
    }));
    world.pets = Array.from({ length: 8 }, (_, i) => ({
      id: i + 1, active: true, ownerId: i + 1, kind: i % 2 === 0 ? 'deer' : 'boar',
      trait: 'Ember', x: 40 + i * 3, y: 45, rx: 39.7 + i * 3, ry: 45, facing: 1, sparTicks: 0
    }));

    counters.createElement = 0;
    counters.recordDraws = false;
    const t0 = performance.now();
    for (let f = 0; f < 120; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    const avgMs = (performance.now() - t0) / 120;
    const audit = Sim.perfAudit();
    assert.strictEqual(counters.createElement, 0, '120 live frames must allocate 0 canvases');
    assert.strictEqual(audit.tintCache.size, 0, 'Wildlife slicing must not churn tintCache');
    assert.strictEqual(audit.sprites.wildlifeLoaded, 6, 'perfAudit must report 6 loaded wildlife species');
    assert.strictEqual(canvas._ctx.saveDepth, 0, 'save/restore stack must remain balanced');
    assert.ok(avgMs < 7.6, `120-frame avg must stay below 7.6ms (130+ FPS), got ${avgMs.toFixed(2)}ms`);
    console.log(`[PASS] Check 5: 120-frame x 24 wildlife + 8 pets avg=${avgMs.toFixed(3)} ms/frame (~${Math.round(1000 / avgMs)} FPS), 0 allocs, tintCache=0`);
  }

  console.log('\nALL 5/5 WILDLIFE SPRITE TESTS PASSED!');
}

run();
