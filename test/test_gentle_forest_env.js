'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim');

const ROOT = path.resolve(__dirname, '..');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.strictEqual(buf.readUInt32BE(0), 0x89504e47, 'Invalid PNG signature: ' + filePath);
  assert.strictEqual(buf.slice(12, 16).toString('ascii'), 'IHDR', 'Missing IHDR: ' + filePath);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function makeRecordingCtx() {
  const drawImages = [];
  const rects = [];
  const rotates = [];
  const transforms = [];
  const translates = [];
  const ellipses = [];
  let saveDepth = 0;
  let _smooth = true;
  const ctx = {
    get imageSmoothingEnabled() { return _smooth; },
    set imageSmoothingEnabled(v) { _smooth = Boolean(v); },
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    _alphaStack: [],
    save() { saveDepth++; this._alphaStack.push(this.globalAlpha); },
    restore() { saveDepth--; if (this._alphaStack.length) this.globalAlpha = this._alphaStack.pop(); },
    translate(x, y) { translates.push({ x, y }); },
    scale() {},
    rotate(a) { rotates.push(a); },
    transform(a, b, c, d, e, f) { transforms.push({ a, b, c, d, e, f }); },
    clearRect() {},
    setTransform() {},
    setLineDash() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse(x, y, rx, ry) { ellipses.push({ x, y, rx, ry, fill: this.fillStyle }); },
    rect() {},
    fill() {},
    stroke() {},
    clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {},
    fillRect(x, y, w, h) { rects.push({ x, y, w, h, fill: this.fillStyle }); },
    strokeRect() {},
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
      drawImages.push({ img, sx, sy, sw, sh, dx, dy, dw, dh, smoothing: _smooth, alpha: this.globalAlpha });
    },
    drawImages,
    rects,
    rotates,
    transforms,
    translates,
    ellipses,
    getSaveDepth: () => saveDepth,
    reset() {
      drawImages.length = 0;
      rects.length = 0;
      rotates.length = 0;
      transforms.length = 0;
      translates.length = 0;
      ellipses.length = 0;
      saveDepth = 0;
      this._alphaStack.length = 0;
      this.globalAlpha = 1;
      _smooth = true;
    }
  };
  return ctx;
}

function makeMockCanvas(w, h) {
  const ctx = makeRecordingCtx();
  return { width: w, height: h, _ctx: ctx, getContext: () => ctx };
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
  const store = Object.create(null);
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const els = {
    'menu-sprite-environment': makeMockEl('menu-sprite-environment'),
    'help-sprite-environment': makeMockEl('help-sprite-environment'),
    'menu-sprite-villagers': makeMockEl('menu-sprite-villagers'),
    'help-sprite-villagers': makeMockEl('help-sprite-villagers'),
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
    createElement: () => makeMockCanvas(16, 16),
    addEventListener: () => {}
  };
  const simCtx = createSimContext(seed, {
    exclude: ['src/main.js'],
    document: doc,
    localStorage
  });
  const { Sim } = simCtx;
  const world = Sim.withSeededRandom(`gf-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
  world.isTileUnlocked = () => true;

  const canvas = makeMockCanvas(1280, 720);
  const terrainCacheCanvas = makeMockCanvas(world.w * 16, world.h * 16);
  const App = {
    cfg: Sim.CONFIG,
    canvas,
    ctx: canvas._ctx,
    terrainCacheCanvas,
    tctx: terrainCacheCanvas._ctx,
    atlasCanvas: makeMockCanvas(256, 256),
    snowAtlasCanvas: makeMockCanvas(256, 256),
    winterTreeCanvas: makeMockCanvas(256, 256),
    lightCanvas: makeMockCanvas(1280, 720),
    lightCtx: makeRecordingCtx(),
    cutoutGlowSprite: makeMockCanvas(64, 64),
    warmGlowSprite: makeMockCanvas(64, 64),
    wildfireGlowSprite: makeMockCanvas(64, 64),
    amberLanternGlowSprite: makeMockCanvas(64, 64),
    goldenTorchGlowSprite: makeMockCanvas(64, 64),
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
    showBubbles: false,
    camera: { zoom: 1.5, x: 40, y: 40, w: 60, h: 40, followNpcId: 0 },
    viewMode: 'normal',
    selectedNpcId: 0,
    selectedNpc: null,
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  const UI = Sim.initUI(App);
  return { Sim, App, R, UI, world, store, els, canvas, terrainCacheCanvas };
}

function clearArea(world, T, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      world.setTile(x, y, T.GRASS, null, null, true);
      const t = world.grid[y][x];
      t.isIndoors = false;
      t.onFire = false;
      t.hadTreeStump = false;
      if (world.roadGrid) world.roadGrid[y * world.w + x] = 0;
    }
  }
}

function run() {
  verifyAllScriptsParse();

  // Check 1: Zero 404 Manifest, exact PNG dimensions, index.html toggle & 38x ?v=404
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.strictEqual((html.match(/\?v=404\b/g) || []).length, 38, 'Expected 38 ?v=404 tags');
  assert.ok(html.includes('id="menu-sprite-environment"'), 'Missing #menu-sprite-environment');
  assert.ok(html.includes('id="help-sprite-environment"'), 'Missing #help-sprite-environment');

  const { Sim, App, R, UI, world, store, els, canvas, terrainCacheCanvas } = makeHarness(101);
  const Sp = Sim.Sprites;
  const T = Sim.CONFIG.TILES;
  assert.strictEqual(Sp.ENV_MANIFEST.length, 9, 'Expected 9 Gentle Forest sheets');
  for (const rel of Sp.ENV_MANIFEST) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), 'Missing Gentle Forest PNG: ' + rel);
    const dim = readPngDimensions(full);
    if (rel.includes('80x96')) { assert.strictEqual(dim.w, 160); assert.strictEqual(dim.h, 96); }
    else if (rel.includes('32x32')) { assert.strictEqual(dim.w, 128); assert.strictEqual(dim.h, 32); }
    else { assert.strictEqual(dim.w, 256); assert.strictEqual(dim.h, 256); }
  }
  console.log('[PASS] Check 1: All 9 Gentle Forest PNGs verified (160x96, 128x32, 256x256) & 38x ?v=404');

  // Check 2: Tree scale (2.5x-3.2x tile height), seasonal mapping, crisp smoothing & fallback
  const minTreeRatio = (Sp.TREE_CELL_H * Sp.TREE_BASE_SCALE * 0.87) / 16;
  const maxTreeRatio = (Sp.TREE_CELL_H * Sp.TREE_BASE_SCALE * 1.10) / 16;
  assert.ok(minTreeRatio >= 2.5 && maxTreeRatio <= 3.2, `Tree height ratio [${minTreeRatio.toFixed(2)}, ${maxTreeRatio.toFixed(2)}] must sit inside [2.5, 3.2]`);
  assert.strictEqual(Sp.getEnvSeasonIdx('Winter', 0, false), 2, 'Winter uses v03');
  assert.strictEqual(Sp.getEnvSeasonIdx('Spring', 0, true), 2, 'Ironwood uses v03');
  assert.strictEqual(Sp.getEnvSeasonIdx('Autumn', 0, false), 1, 'Autumn uses v02');
  Sp._clearEnvSheetsForTest();
  assert.strictEqual(Sp.isEnvTreesReady(), false, 'Unloaded env trees report not ready (fallback)');
  assert.strictEqual(Sp.isEnvPropsReady(), false, 'Unloaded env props report not ready (fallback)');
  console.log('[PASS] Check 2: Tree height ratio [' + minTreeRatio.toFixed(2) + 'x, ' + maxTreeRatio.toFixed(2) + 'x], seasonal palette & unloaded fallback');

  // Inject mock ready character + Gentle Forest sheets
  Sp._injectMockSheetsForTest((layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }));
  Sp._injectMockEnvSheetsForTest((layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }));

  // Check 3: Natural props baked into terrainCacheCanvas (bush full/depleted, boulder, granite, iron ore, herb, stump)
  clearArea(world, T, 50, 50, 75, 70);
  world.setTile(55, 55, T.BERRY_BUSH, null, null, true);
  world.grid[55][55].berries = 3;
  world.setTile(56, 55, T.BERRY_BUSH, null, null, true);
  world.grid[55][56].berries = 0;
  world.setTile(57, 55, T.STONE_NODE, null, null, true);
  world.setTile(58, 55, T.GRANITE_NODE, null, null, true);
  world.setTile(59, 55, T.IRON_ORE, null, null, true);
  world.setTile(60, 55, T.HERB_PATCH, null, null, true);
  world.grid[55][60].charges = 3;
  // Wild unzoned dirt stump (should draw low-profile cut stump, NOT tall cell-0 trunk)
  world.setTile(61, 55, T.DIRT, null, null, true);
  world.grid[55][61].hadTreeStump = true;
  world.grid[55][61].traffic = 0;
  // Regrown grass & estate-lot dirt with hadTreeStump must draw ZERO stump/trunk
  world.grid[55][63].hadTreeStump = true; // grass
  world.setTile(64, 55, T.DIRT, null, null, true);
  world.grid[55][64].hadTreeStump = true;
  if (world.lotEstateGrid) world.lotEstateGrid[55 * world.w + 64] = 99;
  world.setTile(62, 55, T.IRONWOOD_TREE, null, null, true);

  const tctx = terrainCacheCanvas._ctx;
  tctx.reset();
  R.bakeTerrainCache();
  const propDraws = tctx.drawImages.filter(d => d.img && d.img._msLayer === 'env_prop32');
  const tallTrunkDraws = propDraws.filter(d => d.sx === Sp.ENV_PROP_STUMP * 32);
  const boulderDraws = propDraws.filter(d => d.sx === Sp.ENV_PROP_BOULDER * 32);
  const bushDraws = propDraws.filter(d => d.sx === Sp.ENV_PROP_BUSH * 32);
  const fernDraws = propDraws.filter(d => d.sx === Sp.ENV_PROP_FERN * 32);
  assert.ok(bushDraws.length >= 2, 'Expected >=2 Gentle Forest bush draws');
  assert.ok(boulderDraws.length >= 3, 'Expected >=3 Gentle Forest boulder/granite/ore draws');
  assert.ok(fernDraws.length >= 1, 'Expected >=1 Gentle Forest herb fern draw');
  assert.strictEqual(tallTrunkDraws.length, 0, 'Must NOT blit tall cell-0 dead trunk across yards/stumps');
  const cutStumpTop = tctx.rects.filter(r => r.fill === '#c2a06b' && r.x >= 61 * 16 && r.x < 62 * 16 && r.y >= 55 * 16 && r.y < 56 * 16);
  const grassStumpTop = tctx.rects.filter(r => r.fill === '#c2a06b' && r.x >= 63 * 16 && r.x < 64 * 16 && r.y >= 55 * 16 && r.y < 56 * 16);
  const lotStumpTop = tctx.rects.filter(r => r.fill === '#c2a06b' && r.x >= 64 * 16 && r.x < 65 * 16 && r.y >= 55 * 16 && r.y < 56 * 16);
  assert.strictEqual(cutStumpTop.length, 1, 'Expected low-profile cut stump on wild unzoned dirt');
  assert.strictEqual(grassStumpTop.length, 0, 'Must NOT draw stump on regrown grass');
  assert.strictEqual(lotStumpTop.length, 0, 'Must NOT draw stump inside estate lot');
  assert.ok(bushDraws.some(d => d.alpha < 0.8), 'Depleted berry bush must draw dimmed');
  const rockShadows = tctx.ellipses.filter(e => e.fill === 'rgba(0, 0, 0, 0.32)');
  assert.ok(rockShadows.length >= 3, 'Expected >=3 elliptical contact shadows under rock/ore/granite nodes, got ' + rockShadows.length);
  assert.ok(boulderDraws.every(d => (d.dy + d.dh) >= Math.floor(d.dy / 16) * 16 + 15), 'Rocks/nodes must be grounded flush at bottom of tile');
  for (const d of propDraws) assert.strictEqual(d.smoothing, false, 'Env prop blits must use imageSmoothingEnabled=false');
  if (world.lotEstateGrid) world.lotEstateGrid[55 * world.w + 64] = 0;
  console.log('[PASS] Check 3: Natural props & clean low-profile cut stumps (zero tall yard trunks) verified');

  // Check 4: Unified Y-sorting (Trees + Villagers) & Canopy Occlusion Alpha (~0.72)
  clearArea(world, T, 35, 35, 105, 85);
  world.setTile(60, 60, T.TREE, null, null, true);
  world.setTile(64, 60, T.IRONWOOD_TREE, null, null, true);
  const npcNorth = new Sim.NPC(1, 'North', 60, 59);
  npcNorth.renderX = 60; npcNorth.renderY = 59.3; npcNorth.rx = 60; npcNorth.ry = 59.3;
  npcNorth.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; npcNorth.tool = 'none';
  const npcSouth = new Sim.NPC(2, 'South', 60, 61);
  npcSouth.renderX = 60; npcSouth.renderY = 60.4; npcSouth.rx = 60; npcSouth.ry = 60.4;
  npcSouth.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; npcSouth.tool = 'none';
  App.npcs = [npcSouth, npcNorth];
  App.simSpeed = 0;

  const ctx = canvas._ctx;
  ctx.reset();
  R.draw(1 / 60);
  const seq = ctx.drawImages.filter(d => d.img && (d.img._msLayer === 'env_tree' || d.img._msLayer === 'p1_0bas'));
  assert.strictEqual(seq.length, 4, 'Expected 2 trees (T.TREE + T.IRONWOOD_TREE) + 2 villagers');
  assert.strictEqual(seq[0].img._msLayer, 'p1_0bas', 'North villager (59.3) must draw BEFORE tree (60)');
  assert.strictEqual(seq[1].img._msLayer, 'env_tree', 'Tree at y=60 must draw AFTER north villager');
  assert.ok(Math.abs(seq[1].alpha - 0.72) < 0.05, 'Tree occluding north villager must fade alpha to ~0.72, got ' + seq[1].alpha);
  assert.strictEqual(seq[2].img._msLayer, 'env_tree', 'Ironwood tree at y=60 must draw before south villager');
  assert.strictEqual(seq[2].alpha, 1.0, 'Unoccluded ironwood tree must stay alpha=1.0');
  assert.strictEqual(seq[3].img._msLayer, 'p1_0bas', 'South villager (60.4) must draw AFTER tree trunk (60)');
  assert.strictEqual(ctx.getSaveDepth(), 0, 'save/restore must stay balanced');
  // Verify zero main-canvas fillRect tint overlays across every season & burning state + trunk-pinned shear sway
  const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'];
  for (const sName of seasons) {
    ctx.reset();
    Sp.drawEnvTree(ctx, 100, 100, 0.48, 7, sName, 0.85, sName === 'Winter' ? 0.9 : 0.0, false, false, 1.0, 0.025);
    assert.strictEqual(ctx.rects.length, 0, 'Zero fillRect tint boxes allowed around tree in ' + sName);
    assert.strictEqual(ctx.transforms.length, 1, 'Expected trunk-pinned shear transform');
    assert.strictEqual(ctx.transforms[0].a, 1);
    assert.strictEqual(ctx.transforms[0].c, 0.025);
    assert.strictEqual(ctx.translates[0].x, 100);
    assert.strictEqual(ctx.getSaveDepth(), 0);
  }
  ctx.reset();
  Sp.drawEnvTree(ctx, 100, 100, 0.48, 7, 'Summer', 0.5, 0.0, true, false, 1.0, 0.02);
  assert.strictEqual(ctx.rects.length, 0, 'Zero fillRect boxes allowed around burning tree');
  // Verify live draw() pins trunk translate X identically across animated frames
  App.simSpeed = 1;
  ctx.reset(); R.draw(0.05);
  const txFrame1 = ctx.translates.map(tr => tr.x);
  ctx.reset(); R.draw(0.05);
  const txFrame2 = ctx.translates.map(tr => tr.x);
  assert.deepStrictEqual(txFrame1, txFrame2, 'Tree trunk base X must stay completely planted across frames');
  assert.ok(ctx.transforms.some(tr => Math.abs(tr.c) > 0 && Math.abs(tr.c) <= 0.06), 'Expected gentle shear sway in live draw()');
  console.log('[PASS] Check 4: Unified Y-sorting, zero bounding-box tints & trunk-pinned shear sway verified');

  // Check 5: Live Sprite Environment toggle
  assert.strictEqual(UI.isSpriteEnvironmentEnabled(), true);
  UI.setSpriteEnvironment(false);
  assert.strictEqual(App.spriteEnvironment, false);
  assert.strictEqual(store['illmanor_sprite_environment'], '0');
  assert.strictEqual(els['menu-sprite-environment'].checked, false);
  assert.strictEqual(els['help-sprite-environment'].checked, false);
  assert.strictEqual(world.terrainDirty, true, 'Toggling Sprite Environment must mark terrainDirty');
  ctx.reset();
  R.draw(1 / 60);
  assert.strictEqual(ctx.drawImages.filter(d => d.img && d.img._msLayer === 'env_tree').length, 0, 'Toggle OFF must fall back to procedural trees');
  UI.setSpriteEnvironment(true);
  assert.strictEqual(App.spriteEnvironment, true);
  assert.strictEqual(store['illmanor_sprite_environment'], '1');
  assert.strictEqual(els['menu-sprite-environment'].checked, true);
  assert.strictEqual(els['help-sprite-environment'].checked, true);
  console.log('[PASS] Check 5: Sprite Environment toggle persists, syncs UI, invalidates terrain & falls back cleanly');

  // Check 6: Performance benchmark (120 frames, dense grove + 40 animated villagers)
  for (let y = 45; y < 65; y += 3) {
    for (let x = 45; x < 90; x += 3) {
      world.setTile(x, y, T.TREE, null, null, true);
    }
  }
  const crowd = [];
  for (let i = 0; i < 40; i++) {
    const c = Object.create(npcNorth);
    c.id = 100 + i;
    c.x = 50 + (i % 10) * 3;
    c.y = 48 + Math.floor(i / 10) * 3;
    c.renderX = c.x - 0.25; c.renderY = c.y; c.rx = c.renderX; c.ry = c.renderY;
    c.alive = true; c.isOffMap = false; c.inLodging = false; c.isSleeping = false; c.inPillory = false;
    crowd.push(c);
  }
  App.npcs = crowd;
  App.simSpeed = 1;
  for (let f = 0; f < 5; f++) R.draw(1 / 60);
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < 120; f++) {
    App.frameCounter++;
    for (let i = 0; i < 40; i++) { crowd[i].renderX = crowd[i].x - 0.2; crowd[i].rx = crowd[i].renderX; }
    R.draw(1 / 60);
  }
  const avgMs = Number(process.hrtime.bigint() - t0) / 1e6 / 120;
  assert.ok(avgMs < 7.0, 'Expected avg frame < 7.0 ms (>140 FPS), got ' + avgMs.toFixed(3) + ' ms');
  console.log('[PASS] Check 6: 120-frame dense forest + 40-villager benchmark avg=' + avgMs.toFixed(3) + ' ms/frame (~' + Math.round(1000 / avgMs) + ' FPS equivalent)');
}

run();
console.log('ALL GENTLE FOREST ENVIRONMENT CHECKS PASSED');
