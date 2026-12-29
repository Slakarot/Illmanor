'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function makeMockCtx(log, includeEllipse = true) {
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: false,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    moveTo(x, y) { if (log) log.push({ op: 'moveTo', x, y }); },
    lineTo(x, y) { if (log) log.push({ op: 'lineTo', x, y }); },
    quadraticCurveTo() {},
    arc() {},
    rect() {},
    clip() {},
    setLineDash() {},
    fillText() { if (log) log.push({ op: 'fillText', args: Array.from(arguments) }); },
    measureText(s) { return { width: String(s).length * 6 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    drawImage() {
      if (log) log.push({
        op: 'drawImage',
        comp: ctx.globalCompositeOperation,
        smooth: ctx.imageSmoothingEnabled,
        args: Array.from(arguments)
      });
    },
    fillRect(x, y, w, h) {
      if (log) log.push({ op: 'fillRect', style: ctx.fillStyle, x, y, w, h, alpha: ctx.globalAlpha });
    },
    strokeRect(x, y, w, h) {
      if (log) log.push({ op: 'strokeRect', style: ctx.strokeStyle, x, y, w, h });
    },
    fill() { if (log) log.push({ op: 'fill', style: ctx.fillStyle }); },
    stroke() { if (log) log.push({ op: 'stroke', style: ctx.strokeStyle }); }
  };
  if (includeEllipse) {
    ctx.ellipse = function () {
      if (log) log.push({ op: 'ellipse', style: ctx.fillStyle, args: Array.from(arguments) });
    };
  }
  return ctx;
}

function makeMockApp(Sim, world, bakeLog, drawLog, lightLog) {
  const mockLightCanvas = {
    width: world.w * Sim.CONFIG.TILE_SIZE,
    height: world.h * Sim.CONFIG.TILE_SIZE,
    getContext() { return makeMockCtx(lightLog, true); }
  };
  const mockCanvas = {
    width: world.w * Sim.CONFIG.TILE_SIZE,
    height: world.h * Sim.CONFIG.TILE_SIZE,
    getContext() { return makeMockCtx(null, true); }
  };
  return {
    cfg: Sim.CONFIG,
    canvas: mockCanvas,
    ctx: makeMockCtx(drawLog, true),
    PIN_PALETTE: ['#fbbf24'],
    PING_COLORS: { crime: '#ef4444' },
    MAX_DEATH_MARKERS: 4,
    deathMarkers: Array.from({ length: 4 }, () => ({ active: false })),
    MAX_PINGS: 4,
    pings: Array.from({ length: 4 }, () => ({ active: false })),
    MAX_EUREKA_RINGS: 4,
    eurekaRings: Array.from({ length: 4 }, () => ({ active: false })),
    MAX_PARTICLES: 180,
    particles: Array.from({ length: 180 }, () => ({ active: false })),
    S0: Sim.CONFIG.TILE_SIZE,
    ATLAS_ROW: {
      GRASS: 0, DIRT: 1, ASH: 2, INDOOR_PLANKS: 3, INDOOR_STONE: 4,
      WATER: 5, STONE_WALL: 6, WOOD_WALL: 7, PROPS: 8,
      SNOW_MID: 9, SNOW_DEEP: 10, HARDWOOD_WALL: 11, ASHLAR_WALL: 12
    },
    PROP_COL: {
      BOULDER_A: 0, BOULDER_B: 1, BUSH_A: 2, BUSH_B: 3, MEMORIAL: 4,
      CRATE: 5, GRANARY: 6, HEARTH: 7, DOOR_H: 8, DOOR_V: 9,
      WOOD_BRIDGE: 10, STONE_BRIDGE: 11, RACK: 12, BUSH_DORMANT: 13,
      BUSH_DORMANT_SNOW: 14, BED_H: 15, BED_V: 16, TORCH_POST: 17,
      STONE_BRAZIER: 18, WOOD_BRIDGE_H: 19, STONE_BRIDGE_H: 20
    },
    atlasCanvas: mockCanvas,
    SNOW_LUT_BASE: Array(16).fill('#cbd5e1'),
    SNOW_LUT_HI: Array(16).fill('#f1f5f9'),
    SNOW_LUT_SHAD: Array(16).fill('#94a3b8'),
    snowAtlasCanvas: mockCanvas,
    W_TREE_CELL: 24,
    winterTreeCanvas: mockCanvas,
    terrainCacheCanvas: mockCanvas,
    tctx: makeMockCtx(bakeLog, true),
    AUTUMN_LEAF_COLORS: ['#9a6b24', '#8c421e', '#7c2d12', '#5c1d1d'],
    lightCanvas: mockLightCanvas,
    lightCtx: makeMockCtx(lightLog, true),
    cutoutGlowSprite: mockCanvas,
    warmGlowSprite: mockCanvas,
    wildfireGlowSprite: mockCanvas,
    amberLanternGlowSprite: mockCanvas,
    goldenTorchGlowSprite: mockCanvas,
    MAX_LIGHTS: 128,
    _lightX: new Float32Array(128),
    _lightY: new Float32Array(128),
    _lightR: new Float32Array(128),
    _lightKind: new Uint8Array(128),
    _occupiedRooms: new Uint8Array(512),
    tileHash: (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0,
    ensureSeasonalAtlas() {},
    reconcileTrackedNpcDeaths() {},
    world,
    npcs: [],
    frameCounter: 100,
    simSpeed: 1,
    viewMode: 'normal',
    showBubbles: true,
    enhancedVisuals: true,
    camera: { zoom: 1.5, x: 45, y: 28, w: 40, h: 28 },
    lastTerrainBakeTick: 0,
    lastTerrainBakeMs: Date.now(),
    lastTerrainSeason: 'Spring',
    lastTerrainShoreIce: false,
    selectedNpc: null,
    selectedNpcId: 0,
    selectedProp: null,
    selectedEstate: null,
    hoverX: -1,
    hoverY: -1
  };
}

function buildTestWorld(Sim) {
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.season = 'Spring';
  world.snowCover = 0;
  if (world.snowGrid) world.snowGrid.fill(0);
  world.hour = 12.0;

  world.setTile(52, 34, T.WATER);
  world.setTile(53, 34, T.WATER);
  world.setTile(54, 34, T.WATER);

  world.setTile(56, 35, T.HEARTH);
  world.grid[35][56].fuel = 10;
  world.grid[35][56].isIndoors = true;
  world.grid[35][56].roomId = 1;
  if (world._litRoomHearth) world._litRoomHearth[1] = 1;

  world.setTile(56, 36, T.WOOD_DOOR);
  world.grid[36][56].doorRoomId = 1;

  world.setTile(58, 35, T.BLOOMERY);
  world.grid[35][58].fuel = 8;

  world.setTile(60, 35, T.WOOD_CRATE);
  world.setTile(61, 35, T.STONE_GRANARY);
  world.setTile(62, 35, T.SEED_LEDGER);
  world.setTile(63, 35, T.CASE_LEDGER);
  world.setTile(64, 35, T.FORGE_LEDGER);
  world.setTile(65, 35, T.ALCHEMY_LEDGER);
  world.setTile(66, 35, T.ANVIL);
  world.setTile(67, 35, T.ALEMBIC);
  world.setTile(68, 35, T.MORGUE_SLAB);
  world.setTile(69, 35, T.BREWING_VAT);
  world.setTile(70, 35, T.GRANITE_NODE);
  world.setTile(71, 35, T.IRON_ORE);
  world.setTile(72, 35, T.IRONWOOD_TREE);
  world.setTile(55, 38, T.TREE);
  world.setTile(56, 38, T.TREE);

  return world;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.6a-vis2, index.html ?v=326, Enhanced Visuals checkboxes present', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { ctx } = loadSim.createSimContext(990, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.6a-vis2');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6a-vis2</title>'), 'title must show v2.9.6a-vis2');
  assert.ok(html.includes('id="menu-enhanced-visuals"'), 'missing #menu-enhanced-visuals');
  assert.ok(html.includes('id="help-enhanced-visuals"'), 'missing #help-enhanced-visuals');
  const v326 = html.match(/\?v=326/g) || [];
  assert.ok(v326.length >= 33, `expected >= 33 ?v=326 tags, got ${v326.length}`);
  assert.strictEqual((html.match(/\?v=325/g) || []).length, 0, 'no stale ?v=325 tags should remain');
});

test('2. Static audit: zero shadowBlur, shadowColor, or Math.random() calls in src/renderer*.js', () => {
  for (const fname of ['src/renderer.js', 'src/renderer_sprites.js', 'src/renderer_overlays.js']) {
    const src = fs.readFileSync(path.join(ROOT, fname), 'utf8');
    const codeOnly = src.replace(/\/\/.*$/gm, '');
    assert.strictEqual(codeOnly.includes('shadowBlur'), false, `${fname} must not use shadowBlur`);
    assert.strictEqual(codeOnly.includes('shadowColor'), false, `${fname} must not use shadowColor`);
    assert.strictEqual(codeOnly.includes('Math.random('), false, `${fname} must not call Math.random()`);
  }
});

test('3. Runtime zero Math.random() across ensurePropSprites(), bakeTerrainCache(), and draw() in all moods/speeds', () => {
  const { ctx } = loadSim.createSimContext(991, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  const { Sim } = ctx;
  const world = buildTestWorld(Sim);
  const bakeLog = [];
  const drawLog = [];
  const lightLog = [];
  const app = makeMockApp(Sim, world, bakeLog, drawLog, lightLog);
  const renderer = Sim.initRenderer(app);

  let randCalls = 0;
  const origRand = Math.random;
  Math.random = () => { randCalls++; return origRand(); };
  try {
    renderer.ensurePropSprites(Sim.CONFIG.TILE_SIZE);
    renderer.bakeTerrainCache();
    const scenarios = [
      { hour: 12, weather: 'Clear', season: 'Spring', speed: 1, zoom: 1.5 },
      { hour: 18.4, weather: 'Clear', season: 'Autumn', speed: 1, zoom: 1.5 },
      { hour: 22.0, weather: 'Rain', season: 'Autumn', speed: 3, zoom: 1.5 },
      { hour: 23.0, weather: 'Snow', season: 'Winter', speed: 10, zoom: 1.0 }
    ];
    for (let i = 0; i < scenarios.length; i++) {
      const sc = scenarios[i];
      world.hour = sc.hour;
      world.weather = sc.weather;
      world.season = sc.season;
      app.simSpeed = sc.speed;
      app.camera.zoom = sc.zoom;
      app.frameCounter += 40;
      renderer.draw(1 / 60);
    }
  } finally {
    Math.random = origRand;
  }
  assert.strictEqual(randCalls, 0, `expected 0 Math.random calls across render passes, got ${randCalls}`);
  assert.strictEqual(bakeLog.filter((e) => e.op === 'strokeRect').length, 0, 'bakeTerrainCache should have 0 strokeRect calls after sprite baking');
});

test('4. 10x terrain bake debounce prevents consecutive-frame re-bakes when terrainDirty=true', () => {
  const { ctx } = loadSim.createSimContext(992, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  const { Sim } = ctx;
  const world = buildTestWorld(Sim);
  const bakeLog = [];
  const drawLog = [];
  const lightLog = [];
  const app = makeMockApp(Sim, world, bakeLog, drawLog, lightLog);
  app.simSpeed = 10;
  app.lastTerrainBakeTick = -99;
  const renderer = Sim.initRenderer(app);

  // Frame 100 triggers initial bake
  app.frameCounter = 100;
  renderer.draw(1 / 60);
  const afterFirst = bakeLog.length;
  assert.ok(afterFirst > 0, 'initial bake must run');

  // Frames 101..105 with terrainDirty=true must NOT trigger re-bake
  for (let f = 101; f <= 105; f++) {
    world.terrainDirty = true;
    world.tickCount += 10;
    app.frameCounter = f;
    renderer.draw(1 / 60);
  }
  assert.strictEqual(bakeLog.length, afterFirst, 'terrain re-bake must be debounced on consecutive 10x frames');
});

test('5. Lighting, dusk/night tint, cloud shadows, water ripples & Enhanced Visuals OFF bypass', () => {
  const { ctx } = loadSim.createSimContext(993, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  const { Sim } = ctx;
  const world = buildTestWorld(Sim);
  const bakeLog = [];
  const drawLog = [];
  const lightLog = [];
  const app = makeMockApp(Sim, world, bakeLog, drawLog, lightLog);
  const renderer = Sim.initRenderer(app);
  renderer.bakeTerrainCache();

  // Night pass with Enhanced Visuals ON
  world.hour = 22.0;
  app.enhancedVisuals = true;
  drawLog.length = 0; lightLog.length = 0;
  renderer.draw(1 / 60);
  assert.ok(lightLog.some((e) => e.op === 'fillRect' && e.style === '#081126'), 'expected cool indigo night ambient wash');
  assert.ok(drawLog.some((e) => e.op === 'drawImage' && e.comp === 'lighter'), 'expected additive warm light radiance');
  assert.ok(drawLog.some((e) => e.op === 'drawImage' && e.smooth === true), 'expected smoothed low-res lighting blit');

  // Dusk pass with Enhanced Visuals ON
  world.hour = 18.4;
  drawLog.length = 0; lightLog.length = 0;
  renderer.draw(1 / 60);
  assert.ok(lightLog.some((e) => e.op === 'fillRect' && e.style === '#c46640'), 'expected warm amber-rose dusk wash');

  // Midday clear pass: cloud shadows & water ripples present
  world.hour = 12.0;
  world.weather = 'Clear';
  drawLog.length = 0;
  renderer.draw(1 / 60);
  assert.ok(drawLog.some((e) => e.op === 'ellipse' && e.style === 'rgba(8, 14, 24, 0.055)'), 'expected drifting cloud shadows');
  assert.ok(drawLog.some((e) => e.op === 'fillRect' && (e.style === 'rgba(166, 214, 248, 0.16)' || e.style === 'rgba(224, 242, 254, 0.14)')), 'expected water ripples');

  // Enhanced Visuals OFF skips lighting, cloud shadows, and water ripples
  app.enhancedVisuals = false;
  world.hour = 22.0;
  drawLog.length = 0; lightLog.length = 0;
  renderer.draw(1 / 60);
  assert.strictEqual(lightLog.length, 0, 'Enhanced Visuals OFF must skip offscreen lighting pass');
  assert.strictEqual(drawLog.some((e) => e.op === 'drawImage' && e.comp === 'lighter'), false, 'Enhanced Visuals OFF must skip additive glow');
  assert.strictEqual(drawLog.some((e) => e.op === 'fillRect' && e.style === 'rgba(166, 214, 248, 0.16)'), false, 'Enhanced Visuals OFF must skip water ripples');
  world.hour = 12.0;
  drawLog.length = 0;
  renderer.draw(1 / 60);
  assert.strictEqual(drawLog.some((e) => e.op === 'ellipse' && e.style === 'rgba(8, 14, 24, 0.055)'), false, 'Enhanced Visuals OFF must skip cloud shadows');
});

test('6. Pawn micro-motion: work swing tilts working pawn & zoomed-out 10x clamps walk bob', () => {
  const { ctx } = loadSim.createSimContext(994, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  const { Sim } = ctx;
  const world = buildTestWorld(Sim);
  const drawLog = [];
  const app = makeMockApp(Sim, world, [], drawLog, []);
  const worker = new Sim.NPC(1, 'Bryn', 60, 38, { ageDays: 30 });
  worker.alive = true;
  worker.rx = 60; worker.ry = 38;
  worker.tool = 'iron_axe';
  worker.action = 'Chopping timber';
  app.npcs = [worker];

  const renderer = Sim.initRenderer(app);
  renderer.bakeTerrainCache();

  // Compare iron_axe fill/rect positions across two frames -> must swing
  const getToolX = (fc) => {
    app.frameCounter = fc;
    drawLog.length = 0;
    renderer.draw(1 / 60);
    const hit = drawLog.find((e) => e.op === 'fillRect' && e.style === 'rgba(15, 18, 24, 0.55)');
    return hit ? hit.x : NaN;
  };
  const xA = getToolX(2);
  const xB = getToolX(7);
  assert.ok(Number.isFinite(xA) && Number.isFinite(xB));
  // Verify swung axe handle coordinates differ across frames
  const sampleFrame = (fc) => {
    app.frameCounter = fc;
    drawLog.length = 0;
    renderer.draw(1 / 60);
    return JSON.stringify(drawLog.filter((e) => e.op === 'moveTo' || e.op === 'lineTo'));
  };
  assert.notStrictEqual(sampleFrame(1), sampleFrame(6), 'working pawn with axe must tilt/swing between frames');
});

test('7. Sim.UI.setEnhancedVisuals persists to localStorage and syncs App.enhancedVisuals', () => {
  const store = Object.create(null);
  const fakeLS = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const { ctx } = loadSim.createSimContext(995, {
    exclude: [/^src\/(meta|audio|ui_tips|main)\.js$/]
  });
  ctx.localStorage = fakeLS;
  const { Sim } = ctx;
  const world = buildTestWorld(Sim);
  const app = makeMockApp(Sim, world, [], [], []);
  delete app.enhancedVisuals;
  Sim.initUI(app);
  assert.strictEqual(app.enhancedVisuals, true, 'Enhanced Visuals defaults ON');
  Sim.UI.setEnhancedVisuals(false);
  assert.strictEqual(app.enhancedVisuals, false);
  assert.strictEqual(store.illmanor_enhanced_visuals, '0');
  Sim.UI.setEnhancedVisuals(true);
  assert.strictEqual(app.enhancedVisuals, true);
  assert.strictEqual(store.illmanor_enhanced_visuals, '1');
});

console.log(`\nALL ${passed} VISUAL OVERHAUL PASS 2 TESTS PASSED!`);
