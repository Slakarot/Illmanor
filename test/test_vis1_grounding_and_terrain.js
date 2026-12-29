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
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    rect() {},
    clip() {},
    setLineDash() {},
    fillText() { if (log) log.push({ op: 'fillText', args: Array.from(arguments) }); },
    measureText(s) { return { width: String(s).length * 6 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    drawImage() { if (log) log.push({ op: 'drawImage', style: ctx.fillStyle }); },
    fillRect(x, y, w, h) {
      if (log) log.push({ op: 'fillRect', style: ctx.fillStyle, x, y, w, h });
    },
    strokeRect(x, y, w, h) {
      if (log) log.push({ op: 'strokeRect', style: ctx.strokeStyle, x, y, w, h });
    },
    fill() { if (log) log.push({ op: 'fill', style: ctx.fillStyle }); },
    stroke() { if (log) log.push({ op: 'stroke', style: ctx.strokeStyle }); }
  };
  if (includeEllipse) {
    ctx.ellipse = function () {
      if (log) log.push({ op: 'ellipse', style: ctx.fillStyle });
    };
  }
  return ctx;
}

function makeMockApp(Sim, world, bakeLog, drawLog, includeEllipse = true) {
  const mockCanvas = {
    width: world.w * Sim.CONFIG.TILE_SIZE,
    height: world.h * Sim.CONFIG.TILE_SIZE,
    getContext() { return makeMockCtx(null, includeEllipse); }
  };
  return {
    cfg: Sim.CONFIG,
    canvas: mockCanvas,
    ctx: makeMockCtx(drawLog, includeEllipse),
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
    tctx: makeMockCtx(bakeLog, includeEllipse),
    AUTUMN_LEAF_COLORS: ['#9a6b24', '#8c421e', '#7c2d12', '#5c1d1d'],
    lightCanvas: mockCanvas,
    lightCtx: makeMockCtx(null, includeEllipse),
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
    frameCounter: 12,
    simSpeed: 1,
    viewMode: 'normal',
    showBubbles: true,
    camera: { zoom: 1.0, x: 40, y: 24, w: 60, h: 40 },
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

function buildRichTestWorld(Sim) {
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.season = 'Spring';
  world.snowCover = 0;
  if (world.snowGrid) world.snowGrid.fill(0);
  world.hour = 12.0;

  // Grass-to-dirt edge patch
  for (let y = 30; y <= 34; y++) {
    for (let x = 48; x <= 53; x++) {
      world.setTile(x, y, (y >= 31 && y <= 33 && x >= 49 && x <= 52) ? T.DIRT : T.GRASS);
    }
  }
  // River shoreline bends (N/S/E/W + diagonal corners)
  for (let y = 36; y <= 40; y++) {
    for (let x = 48; x <= 54; x++) {
      const isWater = (y === 38 && x >= 49 && x <= 53) || (y === 39 && x >= 50 && x <= 52) || (y === 37 && x === 51);
      world.setTile(x, y, isWater ? T.WATER : T.GRASS);
    }
  }
  // Cobble road turn + dead-end + packed dirt lane
  const roadPts = [[56, 30], [57, 30], [58, 30], [58, 31], [58, 32], [58, 33]];
  for (const [rx, ry] of roadPts) {
    world.setTile(rx, ry, T.COBBLE_ROAD);
    if (world.roadGrid) world.roadGrid[ry * world.w + rx] = 2;
  }
  world.setTile(59, 32, T.DIRT);
  if (world.roadGrid) world.roadGrid[32 * world.w + 59] = 1;
  world.setTile(60, 32, T.DIRT);
  if (world.roadGrid) world.roadGrid[32 * world.w + 60] = 1;

  // Wood, Stone, Hardwood, and Ashlar walls with exposed south facades + doors
  const mats = [T.WOOD_WALL, T.STONE_WALL, T.HARDWOOD_WALL, T.ASHLAR_WALL];
  for (let i = 0; i < mats.length; i++) {
    const bx = 62 + i * 3;
    world.setTile(bx, 30, mats[i]);
    world.setTile(bx + 1, 30, mats[i]);
    world.setTile(bx, 31, i === 0 ? T.WOOD_DOOR : (i === 1 ? T.IRON_DOOR : (i === 2 ? T.CELL_DOOR : T.STONE_FLOOR)));
    world.grid[31][bx + 1].type = T.STONE_FLOOR;
    world.grid[31][bx + 1].isIndoors = true;
    world.grid[31][bx + 1].roomId = 1;
  }

  // Cliff, granite/iron outcrops, props & stations
  world.setTile(62, 34, T.CLIFF);
  world.setTile(63, 34, T.CLIFF);
  world.setTile(64, 35, T.GRANITE_NODE);
  world.setTile(65, 35, T.IRON_ORE);
  world.setTile(66, 35, T.STONE_NODE);
  world.setTile(67, 35, T.IRONWOOD_TREE);
  world.setTile(68, 35, T.WOOD_CRATE);
  world.setTile(69, 35, T.HEARTH);
  world.setTile(70, 35, T.STONE_GRANARY);
  world.setTile(71, 35, T.DRYING_RACK);
  world.setTile(72, 35, T.SEED_LEDGER);
  world.setTile(73, 35, T.CASE_LEDGER);
  world.setTile(74, 35, T.FORGE_LEDGER);
  world.setTile(75, 35, T.ALCHEMY_LEDGER);
  world.setTile(76, 35, T.BLOOMERY);
  world.setTile(77, 35, T.ANVIL);
  world.setTile(78, 35, T.ALEMBIC);
  world.setTile(79, 35, T.MORGUE_SLAB);
  world.setTile(80, 35, T.BREWING_VAT);
  world.setTile(81, 35, T.ARENA_SAND);
  world.setTile(82, 35, T.DECOR_BENCH);
  world.setTile(83, 35, T.DECOR_FOUNTAIN);
  world.setTile(84, 35, T.DECOR_LANTERN);
  world.setTile(85, 35, T.DECOR_BRAZIER);
  world.setTile(86, 35, T.DECOR_BARREL_CLUSTER);
  world.setTile(87, 35, T.MEMORIAL);
  world.setTile(88, 35, T.TORCH_POST);
  world.setTile(89, 35, T.STONE_BRAZIER);

  // Trees & wildlife inside camera view
  world.setTile(50, 42, T.TREE);
  world.setTile(51, 42, T.TREE);
  world.setTile(52, 42, T.TREE);
  world.setTile(53, 42, T.TREE);
  world.wildlife = [
    { id: 1, kind: 'deer', active: true, x: 54, y: 44, rx: 54, ry: 44, facing: 1, hp: 10, maxHp: 10, fleeTicks: 0 },
    { id: 2, kind: 'boar', active: true, x: 56, y: 44, rx: 56, ry: 44, facing: -1, hp: 12, maxHp: 12, fleeTicks: 0 }
  ];
  world.paddocks = [
    { animals: [{ kind: 'sheep', x: 58, y: 44 }, { kind: 'goat', x: 59, y: 44 }] }
  ];
  return world;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse cleanly, BUILD_VERSION=v2.9.6a, index.html ?v=325', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { ctx } = loadSim.createSimContext(980, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.6a');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6a</title>'), 'title must stay v2.9.6a');
  const v325 = html.match(/\?v=325/g) || [];
  assert.ok(v325.length >= 33, `expected >= 33 ?v=325 tags, got ${v325.length}`);
  assert.strictEqual((html.match(/\?v=324/g) || []).length, 0, 'no stale ?v=324 tags should remain');
});

test('2. Zero Math.random() calls during ensurePropSprites() and bakeTerrainCache()', () => {
  const { ctx } = loadSim.createSimContext(981, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  const { Sim } = ctx;
  const world = buildRichTestWorld(Sim);
  const bakeLog = [];
  const drawLog = [];
  const app = makeMockApp(Sim, world, bakeLog, drawLog, true);
  const renderer = Sim.initRenderer(app);

  let randCalls = 0;
  const origRand = Math.random;
  Math.random = () => { randCalls++; return origRand(); };
  try {
    renderer.ensurePropSprites(Sim.CONFIG.TILE_SIZE);
    renderer.bakeTerrainCache();
  } finally {
    Math.random = origRand;
  }
  assert.strictEqual(randCalls, 0, `expected 0 Math.random calls in bake/sprites, got ${randCalls}`);
  assert.ok(bakeLog.length > 500, 'expected substantial terrain bake draw ops');
});

test('3. bakeTerrainCache() emits micro-noise, shoreline tints, road curbs, 2.5D wall facades, stepped AO, and prop outlines', () => {
  const { ctx } = loadSim.createSimContext(982, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  const { Sim } = ctx;
  const world = buildRichTestWorld(Sim);
  const bakeLog = [];
  const drawLog = [];
  const app = makeMockApp(Sim, world, bakeLog, drawLog, true);
  const renderer = Sim.initRenderer(app);
  renderer.bakeTerrainCache();

  const fillStyles = new Set(bakeLog.filter((e) => e.op === 'fillRect').map((e) => e.style));
  const strokeStyles = new Set(bakeLog.filter((e) => e.op === 'strokeRect').map((e) => e.style));
  const ellipses = bakeLog.filter((e) => e.op === 'ellipse');

  assert.ok(fillStyles.has('rgba(44, 110, 130, 0.34)'), 'expected shallow-water shoreline tint');
  assert.ok(fillStyles.has('#5c4d3c'), 'expected sandy shoreline bank lip');
  assert.ok(fillStyles.has('#5a626d') && fillStyles.has('#2a2f36'), 'expected cobble road curb edges');
  assert.ok(fillStyles.has('rgba(4,6,10,0.34)') && fillStyles.has('rgba(4,6,10,0.03)'), 'expected stepped wall-base AO bands');
  assert.ok(fillStyles.has('rgba(4,6,10,0.46)'), 'expected stepped cliff-base AO band');
  assert.ok(fillStyles.has('rgba(4, 6, 10, 0.76)'), 'expected 2.5D wall south foundation grounding line');
  assert.ok(fillStyles.has('rgba(14, 20, 28, 0.42)'), 'expected 2.5D stone wall south vertical face');
  assert.ok(fillStyles.has('rgba(18, 9, 4, 0.46)'), 'expected 2.5D wood wall south vertical face');
  assert.ok(fillStyles.has('rgba(6, 8, 12, 0.28)'), 'expected doorway threshold sill shadow');
  assert.ok(fillStyles.has('#c9ad7c') && fillStyles.has('#8a6d42'), 'expected sand micro-noise');
  assert.ok(strokeStyles.has('rgba(10, 14, 20, 0.72)'), 'expected crisp 1px dark station outlines');
  assert.ok(ellipses.length >= 10, `expected soft elliptical shadows for atlas props, got ${ellipses.length}`);
});

test('4. bakeTerrainCache() falls back cleanly on mock canvas without ctx.ellipse()', () => {
  const { ctx } = loadSim.createSimContext(983, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  const { Sim } = ctx;
  const world = buildRichTestWorld(Sim);
  const bakeLog = [];
  const drawLog = [];
  const app = makeMockApp(Sim, world, bakeLog, drawLog, false);
  const renderer = Sim.initRenderer(app);
  renderer.bakeTerrainCache();
  assert.ok(bakeLog.length > 500, 'fallback bakeTerrainCache without ellipse must succeed');
});

test('5. draw() runs cleanly at zoomed-in and zoomed-out 10x speed with micro-detail culling and bubble cap', () => {
  const { ctx } = loadSim.createSimContext(984, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] });
  const { Sim } = ctx;
  const world = buildRichTestWorld(Sim);
  const bakeLog = [];
  const drawLog = [];
  const app = makeMockApp(Sim, world, bakeLog, drawLog, true);

  const npcs = [];
  for (let i = 0; i < 4; i++) {
    const n = new Sim.NPC(i + 1, `V${i + 1}`, 55 + i, 42, { ageDays: 30 });
    n.alive = true;
    n.isCommonfolk = false;
    n.rx = n.x;
    n.ry = n.y;
    n.tool = i === 0 ? 'iron_blade' : (i === 1 ? 'iron_axe' : 'stone_axe');
    n.clanId = 1;
    n.facingY = 1;
    n.bubble = { text: `Thought ${i + 1}`, tone: 'thought', frames: 90, priority: false, boxW: 60 };
    npcs.push(n);
  }
  app.npcs = npcs;

  const renderer = Sim.initRenderer(app);
  renderer.bakeTerrainCache();

  // High detail pass (same viewport: zoom=1.0, simSpeed=1 -> no micro-detail cull)
  drawLog.length = 0;
  app.camera = { zoom: 1.0, x: 45, y: 30, w: 30, h: 20 };
  app.simSpeed = 1;
  renderer.draw(1 / 60);
  const hiOps = drawLog.length;
  const hiBubbles = drawLog.filter((e) => e.op === 'fillText' && String(e.args[0]).includes(': Thought ')).length;

  // Reset bubble frames for fair comparison
  for (let i = 0; i < npcs.length; i++) npcs[i].bubble.frames = 90;

  // Zoomed-out 10x cull pass (same viewport: zoom=1.0, simSpeed=10 -> micro-detail cull active)
  drawLog.length = 0;
  app.camera = { zoom: 1.0, x: 45, y: 30, w: 30, h: 20 };
  app.simSpeed = 10;
  renderer.draw(1 / 60);
  const loOps = drawLog.length;
  const loBubbles = drawLog.filter((e) => e.op === 'fillText' && String(e.args[0]).includes(': Thought ')).length;

  assert.strictEqual(hiBubbles, 3, `expected 3 ambient bubbles at normal zoom/speed, got ${hiBubbles}`);
  assert.strictEqual(loBubbles, 2, `expected 2 ambient bubbles at zoomed-out 10x speed, got ${loBubbles}`);
  assert.ok(loOps < hiOps, `expected fewer micro-detail draw ops at zoomed-out 10x (${loOps}) vs high detail (${hiOps})`);
});

console.log(`\nALL ${passed} VISUAL OVERHAUL PASS 1 TESTS PASSED!`);
