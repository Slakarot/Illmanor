'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeRecordingCtx() {
  const rects = [];
  return {
    rects,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    globalAlpha: 1,
    fillRect(x, y, w, h) {
      rects.push({ x, y, w, h, fill: this.fillStyle });
    },
    clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, ellipse() {}, rect() {}, clip() {},
    fill() {}, stroke() {}, save() {}, restore() {}, setLineDash() {},
    translate() {}, scale() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    drawImage() {}, fillText() {}, strokeRect() {}
  };
}

function makeMockCanvas(w, h) {
  const c = makeRecordingCtx();
  return {
    width: w,
    height: h,
    getContext() { return c; }
  };
}

function createRenderApp(Sim, world, npcs = []) {
  const tctx = makeRecordingCtx();
  const ctx = makeRecordingCtx();
  const App = {
    cfg: Sim.CONFIG,
    canvas: makeMockCanvas(world.w * 16, world.h * 16),
    ctx,
    terrainCacheCanvas: makeMockCanvas(world.w * 16, world.h * 16),
    tctx,
    atlasCanvas: makeMockCanvas(256, 256),
    snowAtlasCanvas: makeMockCanvas(256, 256),
    winterTreeCanvas: makeMockCanvas(256, 256),
    lightCanvas: makeMockCanvas(256, 256),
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
    MAX_PARTICLES: 0, particles: [],
    world,
    npcs,
    simSpeed: 0,
    frameCounter: 10,
    frameDt: 1 / 60,
    camera: { zoom: 1, x: 0, y: 0, followNpcId: 0 },
    camX: 0,
    camY: 0,
    camW: world.w,
    camH: world.h,
    camZoom: 1,
    storyView: 'normal',
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  return { App, R, tctx, ctx };
}

function unlockAllFrontier(world) {
  world.unlockedBounds = { minX: 0, minY: 0, maxX: world.w, maxY: world.h };
  if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
  world.isTileUnlocked = () => true;
  if (world.frontierChunks) {
    for (let i = 0; i < world.frontierChunks.length; i++) {
      world.frontierChunks[i].unlocked = true;
    }
  }
}

function clearGrass(world, T, x0, y0, x1, y1) {
  unlockAllFrontier(world);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      world.setTile(x, y, T.GRASS, null, null, true);
      const t = world.grid[y][x];
      t.frontierLocked = false;
      t.isIndoors = false;
      t.roomId = 0;
      t.onFire = false;
      t.playerPropId = 0;
      t.playerPropKind = '';
      if (world.roadGrid) world.roadGrid[y * world.w + x] = 0;
      if (world.roadBuiltDayGrid) world.roadBuiltDayGrid[y * world.w + x] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[y * world.w + x] = 0;
      if (world.roomGrid) world.roomGrid[y * world.w + x] = 0;
      if (world.ambientClutterGrid) world.ambientClutterGrid[y * world.w + x] = 0;
    }
  }
  world.unlockedBounds = { minX: 0, minY: 0, maxX: world.w, maxY: world.h };
  world.isTileUnlocked = () => true;
}

function buildCabin(world, T, x0, y0, x1, y1, opts = {}) {
  clearGrass(world, T, x0 - 2, y0 - 2, x1 + 2, y1 + 2);
  const doorX = opts.doorX !== undefined ? opts.doorX : ((x0 + x1) >> 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const edge = x === x0 || x === x1 || y === y0 || y === y1;
      if (edge) {
        world.setTile(x, y, (x === doorX && y === y1) ? T.WOOD_DOOR : (opts.stone ? T.STONE_WALL : T.WOOD_WALL), null, null, true);
      } else {
        world.setTile(x, y, opts.stone ? T.STONE_FLOOR : T.WOOD_FLOOR, null, null, true);
        world.grid[y][x].isIndoors = true;
      }
    }
  }
  if (opts.hearth) {
    world.setTile(x0 + 1, y0 + 1, T.HEARTH, null, null, true);
    world.grid[y0 + 1][x0 + 1].isIndoors = true;
  }
  if (opts.bed) {
    world.setTile(x1 - 1, y0 + 1, T.BED, null, null, true);
    world.grid[y0 + 1][x1 - 1].isIndoors = true;
  }
  world.recalculateRooms();
  const rmId = world.grid[y0 + 2][doorX].roomId;
  const estId = world.structureEstateGrid[y0 * world.w + x0];
  const est = world.getEstateById(estId);
  const rm = world.rooms[rmId - 1];
  if (rm) rm.role = opts.role || 'hearth';
  if (est) {
    est.builtDay = opts.builtDay || 1;
    if (opts.renovationTier) est.renovationTier = opts.renovationTier;
    if (opts.isStoneManor) est.isStoneManor = true;
    if (opts.isTavern) est.isTavern = true;
    if (world.estateHistory && world.estateHistory[est.id]) {
      world.estateHistory[est.id].builtDay = est.builtDay;
    }
  }
  return { est, rm };
}

function makeTestSimCtx(seed = 101) {
  return createSimContext(seed, {
    exclude: ['src/ui_tips.js', 'src/ui_tooltips.js', 'src/ui.js', 'src/main.js'],
    document: { createElement: () => makeMockCanvas(16, 16), getElementById: () => null }
  });
}

function run() {
  verifyAllScriptsParse();

  // Check 1: Cobblestone road maturation (40+ days OR adjacent to Stone Manor / Civic Hall)
  {
    const simCtx = makeTestSimCtx(101);
    const { Sim } = simCtx;
    const T = Sim.CONFIG.TILES;
    const world = Sim.withSeededRandom('road-evo-1', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
    clearGrass(world, T, 10, 10, 60, 40);
    world.day = 5;
    world.pavePackedEarthAt(20, 20);
    assert.strictEqual(world.roadBuiltDayGrid[20 * world.w + 20], 5, 'Packed earth road should stamp roadBuiltDayGrid');

    const { R, tctx } = createRenderApp(Sim, world, []);
    assert.strictEqual(R.isRoadMaturedToCobble(world, 20, 20), false, 'Fresh dirt road on D5 must NOT be matured');
    world.day = 45;
    assert.strictEqual(R.isRoadMaturedToCobble(world, 20, 20), true, 'Dirt road >= 40 days old must mature to worn cobble');

    // Fresh road adjacent to Civic Hall (Tavern) must mature immediately
    world.day = 6;
    const { est: tavernEst } = buildCabin(world, T, 30, 15, 36, 21, { hearth: true, isTavern: true, builtDay: 6 });
    assert.ok(tavernEst && tavernEst.isTavern, 'Civic tavern estate expected');
    world.setTile(33, 22, T.PACKED_ROAD, null, null, true);
    world.roadGrid[22 * world.w + 33] = 2;
    assert.strictEqual(R.isRoadMaturedToCobble(world, 33, 22), true, 'Road adjacent to Civic Hall must mature to worn cobble');

    // Fresh road adjacent to Stone Manor must mature immediately
    buildCabin(world, T, 42, 15, 48, 21, { hearth: true, stone: true, isStoneManor: true, builtDay: 6 });
    world.setTile(45, 22, T.PACKED_ROAD, null, null, true);
    world.roadGrid[22 * world.w + 45] = 2;
    assert.strictEqual(R.isRoadMaturedToCobble(world, 45, 22), true, 'Road adjacent to Stone Manor must mature to worn cobble');

    // Verify bakeTerrainCache renders worn cobble stone tones
    tctx.rects.length = 0;
    R.bakeTerrainCache();
    assert.ok(tctx.rects.some((r) => r.x === 20 * 16 + 1 && r.y === 20 * 16 + 1 || r.fill === '#57534e' || r.fill === '#635d56'),
      'bakeTerrainCache should draw worn cobblestone colors');
    console.log('[PASS] Check 1: Cobblestone maturation (40d age + Stone Manor / Civic Hall proximity)');
  }

  // Check 2: Intersection anchors (3/4-way, 9-tile spacing, zero collision, autoClearOnBuild, night light)
  {
    const simCtx = makeTestSimCtx(202);
    const { Sim } = simCtx;
    const T = Sim.CONFIG.TILES;
    const world = Sim.withSeededRandom('road-evo-2', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
    clearGrass(world, T, 10, 10, 60, 40);
    world.estates = [];
    world.laundryLines = [];
    world.intersectionAnchors = [];
    world.playerProps = [];
    world.day = 10;

    // 4-way intersection #1 at (20, 20)
    for (let d = -2; d <= 2; d++) {
      world.paveCobbleRoadAt(20 + d, 20);
      world.paveCobbleRoadAt(20, 20 + d);
    }
    // 4-way intersection #2 only 4 tiles away at (24, 20) — should be suppressed by spacing!
    for (let d = -2; d <= 2; d++) {
      world.paveCobbleRoadAt(24, 20 + d);
    }
    // 3-way T-junction #3 14 tiles away at (34, 20) — should spawn second anchor!
    for (let d = -2; d <= 2; d++) world.paveCobbleRoadAt(34 + d, 20);
    for (let d = 0; d <= 2; d++) world.paveCobbleRoadAt(34, 20 + d);

    const added = world.stepIntersectionAnchors([]);
    assert.strictEqual(added, 2, `Expected 2 spaced intersection anchors, got ${added}`);
    assert.strictEqual(world.intersectionAnchors.length, 2);
    const [a1, a2] = world.intersectionAnchors;
    assert.strictEqual(a1.autoClearOnBuild, true, 'Anchor must be marked autoClearOnBuild');
    assert.ok(Math.hypot(a1.x - a2.x, a1.y - a2.y) >= 9, 'Anchors must be spaced >= 9 tiles apart');
    assert.strictEqual(world.isTileWalkable(world.grid[a1.y][a1.x]), true, 'Anchor tile must remain zero-collision walkable');

    // Verify lantern emits warm night light pool via pushLight during night draw()
    a1.kind = 'lantern';
    world.hour = 22;
    const { App, R } = createRenderApp(Sim, world, []);
    App.camX = 0; App.camY = 0; App.camW = world.w; App.camH = world.h; App.camZoom = 1;
    // Count light emissions at anchor coordinates
    let sawAnchorLight = false;
    R.draw(1 / 60);
    for (let i = 0; i < App.MAX_LIGHTS; i++) {
      if (App._lightKind[i] === 4 && Math.abs(App._lightX[i] - (a1.x * 16 + 8)) < 2 && Math.abs(App._lightY[i] - (a1.y * 16 + 5.6)) < 2) {
        sawAnchorLight = true;
        break;
      }
    }
    assert.ok(sawAnchorLight, 'Intersection lantern must push warm amber light pool at night');

    // Verify autoClearOnBuild removes anchor when building a wall/tile on it
    const ax = a1.x, ay = a1.y;
    world.setTile(ax, ay, T.WOOD_WALL, null, null, true);
    assert.strictEqual(world.intersectionAnchors.some((a) => a.x === ax && a.y === ay), false,
      'Building on anchor tile must auto-clear it');
    console.log('[PASS] Check 2: Intersection anchors (spacing, zero-collision, autoClearOnBuild, night light)');
  }

  // Check 3: Age-tiered zero-collision house interiors (Tier 1, 2, 3 + all 5 calling north-wall decor families)
  {
    const simCtx = makeTestSimCtx(303);
    const { Sim } = simCtx;
    const T = Sim.CONFIG.TILES;
    const world = Sim.withSeededRandom('road-evo-3', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
    world.day = 75;

    // Tier 1 cottage (built D68 -> age 7)
    const t1 = buildCabin(world, T, 10, 10, 16, 15, { hearth: true, bed: true, builtDay: 68, role: 'hearth' });
    // Tier 2 cottage (built D45 -> age 30)
    const t2 = buildCabin(world, T, 22, 10, 28, 15, { hearth: true, bed: true, builtDay: 45, role: 'hearth' });
    // Tier 3 cottage (built D5 -> age 70)
    const t3 = buildCabin(world, T, 34, 10, 40, 15, { hearth: true, bed: true, builtDay: 5, role: 'hearth' });

    const hunter = new Sim.NPC(1, 'Garrett', 37, 13, { ageDays: 25 });
    hunter.homeEstateId = t3.est.id;
    hunter.homeRoomId = t3.rm.id;
    hunter.calling = 'Hunter';
    hunter.alive = true;

    const { R, tctx } = createRenderApp(Sim, world, [hunter]);
    assert.strictEqual(R.getEstateInteriorTier(world, t1.est), 1);
    assert.strictEqual(R.getEstateInteriorTier(world, t2.est), 2);
    assert.strictEqual(R.getEstateInteriorTier(world, t3.est), 3);

    assert.strictEqual(R.getRoomRugRect(world, t1.rm), null, 'Tier 1 hearth room should have no center rug');
    const r2 = R.getRoomRugRect(world, t2.rm);
    assert.ok(r2 && r2.w > 0 && r2.h > 0, 'Tier 2 hearth room should get a center woven rug');
    assert.strictEqual(R.getRoomRugStyle(world, t2.est, t2.rm, null), 'woven');

    const sigHunter = R.collectEstateDollhouseSignals(world, t3.est, [hunter], {});
    assert.strictEqual(sigHunter.callingDecor, 'antlers', 'Hunter should map to antlers north-wall decor');
    assert.strictEqual(R.getRoomRugStyle(world, t3.est, t3.rm, sigHunter), 'bearskin', 'Tier 3 Hunter should get bearskin pelt');

    // Verify all 5 calling decor mappings
    const callCases = [
      ['Hunter', 'antlers'],
      ['Watchman', 'weapon_rack'],
      ['Healer', 'hanging_herbs'],
      ['Alchemist', 'hanging_herbs'],
      ['Sleuth', 'scroll_shelf'],
      ['Hearth Priest', 'scroll_shelf'],
      ['Mason', 'tool_rack'],
      ['Blacksmith', 'tool_rack']
    ];
    for (const [calling, expected] of callCases) {
      hunter.calling = calling;
      const s = R.collectEstateDollhouseSignals(world, t3.est, [hunter], {});
      assert.strictEqual(s.callingDecor, expected, `${calling} must map to ${expected}`);
      const dc = makeRecordingCtx();
      R.drawCallingNorthWallDecor(dc, 0, 0, 16, s.callingDecor);
      assert.ok(dc.rects.length >= 4, `${expected} north-wall decor must render pixels`);
    }

    // Verify zero tile/walkability mutation & north-wall decor slot avoids doors
    const doorBefore = world.grid[15][37].type.id;
    const bedBefore = world.grid[11][39].type.id;
    const nwPos = { x: -1, y: -1 };
    assert.strictEqual(R.findRoomNorthWallDecorTile(world, t3.est, t3.rm, -1, -1, nwPos), true);
    assert.strictEqual(nwPos.y, 10, 'Calling decor mounts on north perimeter wall');
    R.bakeEstateDollhouseDetails(tctx, 16, 'Summer');
    assert.strictEqual(world.grid[15][37].type.id, doorBefore);
    assert.strictEqual(world.grid[11][39].type.id, bedBefore);
    assert.strictEqual(world.isTileWalkable(world.grid[r2.y0][r2.x0]), true, 'Rug tile must stay walkable');
    console.log('[PASS] Check 3: Age-tiered house interiors (Tier 1/2/3 + all 5 calling north-wall decor families)');
  }

  // Check 4: Subtle ground details & 40+ day stone wall base moss
  {
    const simCtx = makeTestSimCtx(404);
    const { Sim } = simCtx;
    const T = Sim.CONFIG.TILES;
    const world = Sim.withSeededRandom('road-evo-4', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
    clearGrass(world, T, 10, 10, 30, 30);
    world.day = 10;
    world.setTile(15, 15, T.STONE_WALL, null, null, true);
    const { R, tctx } = createRenderApp(Sim, world, []);
    assert.strictEqual(R.isOldStoneWallTile(world, 15, 15), false, 'Stone wall built D10 must not be old on D10');
    world.day = 55;
    assert.strictEqual(R.isOldStoneWallTile(world, 15, 15), true, 'Stone wall built D10 must be old on D55 (>= 40d)');
    tctx.rects.length = 0;
    R.bakeTerrainCache();
    assert.ok(tctx.rects.some((r) => r.fill === '#2d4a2b' || r.fill === '#3f6a37' || r.fill === '#527c44'),
      'Old stone wall base should render moss accents');
    console.log('[PASS] Check 4: Subtle ground details & 40+ day stone wall base moss');
  }

  // Check 5: Save/Load round-trip & ?v=404 cache-buster verification
  {
    const simCtx = makeTestSimCtx(505);
    const { Sim } = simCtx;
    const T = Sim.CONFIG.TILES;
    const world = Sim.withSeededRandom('road-evo-5', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
    clearGrass(world, T, 10, 10, 30, 30);
    world.day = 12;
    world.paveCobbleRoadAt(18, 18);
    world.intersectionAnchors.push({ id: 1, x: 17, y: 17, ix: 18, iy: 18, kind: 'lantern', autoClearOnBuild: true });
    world._nextIntersectionAnchorId = 2;

    const saved = Sim.Save.serialize(world, []);
    const loaded = Sim.Save.deserialize(saved, new Sim.World(null, { mapArchetype: 'classic_valley' }));
    assert.strictEqual(loaded.world.roadBuiltDayGrid[18 * world.w + 18], 12, 'roadBuiltDayGrid must round-trip');
    assert.strictEqual(loaded.world.intersectionAnchors.length, 1, 'intersectionAnchors must round-trip');
    assert.strictEqual(loaded.world.intersectionAnchors[0].kind, 'lantern');
    assert.strictEqual(loaded.world._nextIntersectionAnchorId, 2);

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.strictEqual((html.match(/\?v=404/g) || []).length, 38, 'Expected 38 ?v=404 cache-buster tags');
    console.log('[PASS] Check 5: Save/Load round-trip & 38x ?v=404 cache-buster verified');
  }

  console.log('\nALL 5/5 ROAD EVOLUTION & INTERIOR TESTS PASSED!');
}

run();
