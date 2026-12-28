'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function createSimContext(seed = 920) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(renderer.*|ui.*|main)\.js$/] }).ctx;
}

function createFullSimContext(seed = 920) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(ui.*|main)\.js$/] }).ctx;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.2, index.html ?v=315 & DOM hooks, PATCH_NOTES[0]=v2.9.2', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const ctx = createSimContext(920);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.2');
  assert.strictEqual(ctx.Sim.PATCH_NOTES[0].version, 'v2.9.2');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.2</title>'), 'index.html title must show v2.9.2');
  const v315 = html.match(/\?v=315/g) || [];
  assert.ok(v315.length >= 33, `expected >= 33 ?v=315 tags, got ${v315.length}`);
  assert.strictEqual((html.match(/\?v=314/g) || []).length, 0, 'no stale ?v=314 tags should remain');
  assert.ok(html.includes('id="petition-card"'), 'index.html must include #petition-card');
  assert.ok(html.includes('id="marks-breakdown-tip"'), 'index.html must include #marks-breakdown-tip');
});

test('2. Locked Frontier guards reject walkability/footprints/zoning/clearing/pathing & outer chunks seed Hardwood/Granite', () => {
  const ctx = createSimContext(921);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  assert.strictEqual(world.w, 176);
  assert.strictEqual(world.h, 116);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(world.unlockedBounds)), { minX: 32, minY: 24, maxX: 144, maxY: 92 });
  assert.strictEqual(world.frontierChunks.center, true);
  assert.strictEqual(world.frontierChunks.north, false);

  // Pick a grass tile in the locked north chunk and an unlocked border tile right below it
  const lockedX = 80, lockedY = 10;
  const borderX = 80, borderY = 23;
  world.setTile(lockedX, lockedY, T.GRASS);
  world.setTile(borderX, borderY, T.GRASS);
  world.setTile(borderX, 24, T.GRASS);
  world.setTile(lockedX, lockedY - 1, T.TREE);

  assert.strictEqual(world.grid[lockedY][lockedX].frontierLocked, true);
  assert.strictEqual(world.isTileUnlocked(lockedX, lockedY), false);
  assert.strictEqual(world.isTileWalkable(world.grid[lockedY][lockedX]), false);
  assert.strictEqual(world.isFootprintClear(lockedX - 1, lockedY - 1, 3, 3), false);
  assert.strictEqual(world.isTileClearable(lockedX, lockedY - 1), false);

  const painted = world.paintZoneRect(75, 5, 85, 15, 'estates');
  assert.strictEqual(painted, 0, 'paintZoneRect must paint 0 tiles in locked Frontier chunk');

  const npc = new Sim.NPC(1, 'Scout', borderX, 24, { ageDays: 25 });
  assert.strictEqual(npc.isPassableForPath(world.grid[borderY][borderX]), false);
  assert.strictEqual(npc.canStepBetween(world, borderX, 24, borderX, borderY), false);

  // Outer Frontier chunks must contain denser seeded IRONWOOD_TREE and GRANITE_NODE deposits
  let ironwoodOuter = 0;
  let graniteOuter = 0;
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      if (world.isTileUnlocked(x, y)) continue;
      const tp = world.grid[y][x].type;
      if (tp === T.IRONWOOD_TREE) ironwoodOuter++;
      else if (tp === T.GRANITE_NODE) graniteOuter++;
    }
  }
  assert.ok(ironwoodOuter >= 20, `expected >= 20 outer IRONWOOD_TREE deposits, got ${ironwoodOuter}`);
  assert.ok(graniteOuter >= 15, `expected >= 15 outer GRANITE_NODE deposits, got ${graniteOuter}`);
});

test('3. Chunk purchase escalation (50->100->175->250), corner prereqs, unlockedBounds & Sim.Save round-trip', () => {
  const ctx = createSimContext(922);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.civicMarks = 700;

  const initAvail = Array.from(world.getPurchasableFrontierChunks().map((c) => c.id)).sort();
  assert.deepStrictEqual(initAvail, ['east', 'north', 'south', 'west']);
  assert.strictEqual(world.isFrontierChunkPurchasable('nw'), false);

  const pN = world.purchaseFrontierChunk('north');
  assert.strictEqual(pN.ok, true);
  assert.strictEqual(pN.cost, 50);
  assert.strictEqual(world.civicMarks, 650);
  assert.strictEqual(world.unlockedBounds.minY, 0);
  assert.strictEqual(world.isFrontierChunkPurchasable('nw'), false, 'nw must still require west');

  // Verify north tiles are now unlocked, walkable, clearable, and zoneable
  world.setTile(80, 10, T.GRASS);
  world.setTile(81, 10, T.TREE);
  assert.strictEqual(world.isTileUnlocked(80, 10), true);
  assert.strictEqual(world.isTileWalkable(world.grid[10][80]), true);
  assert.strictEqual(world.isTileClearable(81, 10), true);
  assert.ok(world.paintZoneRect(78, 8, 82, 12, 'craft') > 0, 'unlocked north tiles must be zoneable');

  const pW = world.purchaseFrontierChunk('west');
  assert.strictEqual(pW.ok, true);
  assert.strictEqual(pW.cost, 100);
  assert.strictEqual(world.unlockedBounds.minX, 0);
  assert.strictEqual(world.isFrontierChunkPurchasable('nw'), true, 'nw unlocks once north + west owned');

  const pE = world.purchaseFrontierChunk('east');
  assert.strictEqual(pE.ok, true);
  assert.strictEqual(pE.cost, 175);
  assert.strictEqual(world.unlockedBounds.maxX, 176);

  const pS = world.purchaseFrontierChunk('south');
  assert.strictEqual(pS.ok, true);
  assert.strictEqual(pS.cost, 250);
  assert.strictEqual(world.unlockedBounds.maxY, 116);
  assert.strictEqual(world.civicMarks, 125);
  assert.strictEqual(world.getNextFrontierCost(), 325);

  // Save/Load round-trip
  world.civicMarksBreakdown.petitions = 20;
  world.civicMarksBreakdown.milestones = 30;
  world.completedMilestones.first_tribunal = 7;
  world.civicPetition.active = true;
  world.civicPetition.id = 'clear_forest';
  world.civicPetition.title = 'Clear 10 Trees';
  world.civicPetition.reward = 20;
  world.civicPetition.target = 10;
  const serialized = Sim.Save.serialize(world, [], [], null);
  const loaded = Sim.Save.deserialize(serialized);
  assert.strictEqual(loaded.world.frontierPurchasedCount, 4);
  assert.strictEqual(loaded.world.frontierChunks.north, true);
  assert.strictEqual(loaded.world.frontierChunks.nw, false);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(loaded.world.unlockedBounds)), { minX: 0, minY: 0, maxX: 176, maxY: 116 });
  assert.strictEqual(loaded.world.isTileUnlocked(80, 10), true);
  assert.strictEqual(loaded.world.isTileUnlocked(10, 10), false);
  assert.strictEqual(loaded.world.civicMarksBreakdown.petitions, 20);
  assert.strictEqual(loaded.world.civicMarksBreakdown.milestones, 30);
  assert.strictEqual(loaded.world.completedMilestones.first_tribunal, 7);
  assert.strictEqual(loaded.world.civicPetition.id, 'clear_forest');
});

test('4. Civic Petitions (complete & zero-penalty dismiss), one-time Milestones & marksPopups queue', () => {
  const ctx = createSimContext(923);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [new Sim.NPC(1, 'Alder', 80, 56, { ageDays: 30 })];
  world._npcsRef = npcs;
  const baseMarks = world.civicMarks || 0;

  // Complete zone_craft petition via paintZoneRect
  const zDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'zone_craft');
  assert.ok(zDef, 'zone_craft petition def must exist');
  world.civicPetition = Object.assign(world.createDefaultCivicPetition(), {
    active: true, id: zDef.id, title: zDef.title, desc: zDef.desc,
    reward: zDef.reward, category: zDef.category, startedDay: 1, startMetric: 0, progress: 0, target: zDef.target
  });
  world.paintZoneRect(70, 50, 82, 58, 'craft');
  assert.strictEqual(world.civicPetition.active, false, 'zone_craft petition must auto-complete');
  assert.strictEqual(world.civicMarks, baseMarks + zDef.reward);
  assert.strictEqual(world.civicMarksBreakdown.petitions, zDef.reward);

  // Dismissing active petition has zero penalty
  const tDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'decree_tavern_round');
  world.civicPetition = Object.assign(world.createDefaultCivicPetition(), {
    active: true, id: tDef.id, title: tDef.title, desc: tDef.desc,
    reward: tDef.reward, category: tDef.category, startedDay: 2, startMetric: 0, progress: 0, target: tDef.target
  });
  const marksBeforeDismiss = world.civicMarks;
  const psycheBefore = npcs[0].psyche;
  assert.strictEqual(world.dismissCivicPetition(), true);
  assert.strictEqual(world.civicPetition.active, false);
  assert.strictEqual(world.civicMarks, marksBeforeDismiss);
  assert.strictEqual(npcs[0].psyche, psycheBefore);

  // Completing decree_tavern_round via stats hook
  world.civicPetition = Object.assign(world.createDefaultCivicPetition(), {
    active: true, id: tDef.id, title: tDef.title, desc: tDef.desc,
    reward: tDef.reward, category: tDef.category, startedDay: 2, startMetric: 0, progress: 0, target: tDef.target
  });
  world.stats.tavernRoundsBought = 1;
  assert.strictEqual(world.evaluateCivicPetition(npcs), true);
  assert.strictEqual(world.civicMarksBreakdown.petitions, zDef.reward + tDef.reward);

  // One-time milestones (never double-pay)
  world.stats.tribunalsCompleted = 1;
  world.stats.syndicatesDismantled = 1;
  const m1 = world.evaluateCivicMilestones(npcs);
  const tribDef = Sim.CONFIG.CIVIC_MILESTONES.find((m) => m.id === 'first_tribunal');
  const synDef = Sim.CONFIG.CIVIC_MILESTONES.find((m) => m.id === 'syndicate_dismantled');
  assert.strictEqual(m1, tribDef.reward + synDef.reward);
  assert.strictEqual(world.civicMarksBreakdown.milestones, tribDef.reward + synDef.reward);
  assert.strictEqual(world.evaluateCivicMilestones(npcs), 0, 'milestones must never double-pay');

  // marksPopups ring buffer must have queued entries
  let queued = 0;
  for (let i = 0; i < world.marksPopups.length; i++) {
    if (world.marksPopups[i].active) queued++;
  }
  assert.ok(queued >= 3, `expected >= 3 queued marksPopups, got ${queued}`);
});

test('5. Renderer overlay smoke test: drawFrontierOverlay & drawFloatingLabels drain marksPopups without throwing', () => {
  const ctx = createFullSimContext(924);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.civicMarks = 60;
  world.awardCivicMarks(20, 'petition', false, [80, 56]);

  const mockCtx2d = {
    font: '', textAlign: '', textBaseline: '', fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    save() {}, restore() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, arcTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {},
    scale() {}, translate() {}, rotate() {}, rect() {}, clip() {},
    fill() {}, stroke() {}, setLineDash() {}, fillText() {}, clearRect() {}, drawImage() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {}
  };
  const makeCanvas = (w, h) => ({ width: w, height: h, getContext: () => mockCtx2d });
  const mockApp = {
    cfg: Sim.CONFIG, T: Sim.CONFIG.TILES,
    world, npcs: [], viewMode: 'normal', showBubbles: false, simSpeed: 1, frameCounter: 1,
    TILE_SIZE: 16, S0: 16, ATLAS_ROW: {}, PROP_COL: {},
    canvas: makeCanvas(1792, 1088), ctx: mockCtx2d,
    atlasCanvas: makeCanvas(256, 256), snowAtlasCanvas: makeCanvas(256, 256),
    winterTreeCanvas: makeCanvas(256, 256), terrainCacheCanvas: makeCanvas(2816, 1856),
    tctx: mockCtx2d, lightCanvas: makeCanvas(1792, 1088), lightCtx: mockCtx2d,
    cutoutGlowSprite: makeCanvas(64, 64), warmGlowSprite: makeCanvas(64, 64),
    wildfireGlowSprite: makeCanvas(64, 64), amberLanternGlowSprite: makeCanvas(64, 64),
    goldenTorchGlowSprite: makeCanvas(64, 64),
    SNOW_LUT_BASE: [], SNOW_LUT_HI: [], SNOW_LUT_SHAD: [], W_TREE_CELL: 32,
    MAX_LIGHTS: 256, _lightX: new Float32Array(256), _lightY: new Float32Array(256), _lightR: new Float32Array(256), _lightKind: new Uint8Array(256),
    _occupiedRooms: new Uint8Array(512),
    ensureSeasonalAtlas() {},
    reconcileTrackedNpcDeaths() {},
    particles: [], MAX_PARTICLES: 0,
    deathMarkers: [], MAX_DEATH_MARKERS: 0,
    pings: [], MAX_PINGS: 0,
    eurekaRings: [], MAX_EUREKA_RINGS: 0,
    AUTUMN_LEAF_COLORS: ['#b45309'],
    PIN_PALETTE: ['#fbbf24'],
    tileHash: (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0,
    frameDt: 1 / 60,
    camera: { x: 32, y: 24, w: 112, h: 68, zoom: 1.0 },
    frontierSignHits: Array.from({ length: 8 }, () => ({ active: false })),
    hoverFrontierChunkId: '',
    lastTerrainBakeTick: 0, lastTerrainBakeMs: 0
  };
  ctx.document = {
    createElement() { return makeCanvas(64, 64); }
  };
  const r = Sim.initRenderer(mockApp);
  r.drawFrontierOverlay(16);
  const activeSigns = Array.from(mockApp.frontierSignHits.filter((h) => h.active).map((h) => h.chunkId)).sort();
  assert.deepStrictEqual(activeSigns, ['east', 'north', 'south', 'west']);

  world.marketDay = { active: true, phase: 'open', x: 80, y: 56, stallX: 80, stallY: 56, rx: 80, ry: 56, facing: 1, stockDecor: 2 };
  r.drawMarketDay(16, 0.016);
  // Exercise full draw() across all 3 viewModes to catch missing cross-module renderer exports
  for (const vm of ['normal', 'danger', 'turf']) {
    mockApp.viewMode = vm;
    r.draw();
  }
  r.drawFloatingLabels(16);
  let remaining = 0;
  for (let i = 0; i < world.marksPopups.length; i++) {
    if (world.marksPopups[i].active) remaining++;
  }
  assert.strictEqual(remaining, 0, 'drawFloatingLabels must drain world.marksPopups');
  const activeFloats = r._floatLabelsPool.filter((f) => f.active);
  assert.ok(activeFloats.length >= 1, 'drained marksPopup must spawn a floating label');

  // Regression: throwPlayerTomato must keep culprit.mood as a string (never NaN) and drop psyche
  const pil = new Sim.NPC(2, 'Pip', 80, 56, { ageDays: 22 });
  pil.alive = true; pil.inPillory = true; pil.mood = 'Content'; pil.psyche = 60;
  const pBefore = pil.psyche;
  const tRes = world.throwPlayerTomato(pil, [pil], null);
  assert.strictEqual(tRes.ok, true);
  assert.strictEqual(typeof pil.mood, 'string', 'throwPlayerTomato must keep mood as a string');
  assert.ok(pil.psyche < pBefore, 'throwPlayerTomato must reduce psyche');
});

console.log(`\nALL ${passed}/5 v2.9.2 FRONTIER & PETITIONS TESTS PASSED!`);
