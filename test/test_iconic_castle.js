'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim');

const ROOT = path.resolve(__dirname, '..');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.strictEqual(buf.readUInt32BE(0), 0x89504e47, 'Invalid PNG signature: ' + filePath);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function makeRecordingCtx() {
  const drawImages = [];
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
    translate() {}, scale() {}, rotate() {}, clearRect() {}, setTransform() {}, setLineDash() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arc() {}, ellipse() {}, rect() {},
    fill() {}, stroke() {}, clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {}, fillRect() {}, strokeRect() {},
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
      drawImages.push({ img, sx, sy, sw, sh, dx, dy, dw, dh, alpha: this.globalAlpha, smoothing: _smooth });
    },
    drawImages,
    getSaveDepth: () => saveDepth,
    reset() { drawImages.length = 0; saveDepth = 0; this._alphaStack.length = 0; this.globalAlpha = 1; _smooth = true; }
  };
  return ctx;
}

function makeMockCanvas(w, h) {
  const ctx = makeRecordingCtx();
  return { width: w, height: h, _ctx: ctx, getContext: () => ctx };
}

function makeHarness(seed = 101) {
  const store = Object.create(null);
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const doc = {
    head: null,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => makeMockCanvas(16, 16),
    addEventListener: () => {}
  };
  const simCtx = createSimContext(seed, { exclude: ['src/main.js'], document: doc, localStorage });
  const { Sim } = simCtx;
  const world = Sim.withSeededRandom(`castle-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
  world.isTileUnlocked = () => true;
  world.estates = [];
  world.rooms = [];
  if (world.structureEstateGrid) world.structureEstateGrid.fill(0);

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
    ATLAS_ROW: { GRASS: 0, DIRT: 1, WATER: 2, ASH: 3, WOOD_WALL: 4, STONE_WALL: 5, HARDWOOD_WALL: 6, ASHLAR_WALL: 7, WOOD_FLOOR: 8, STONE_FLOOR: 9, INDOOR_STONE: 10, INDOOR_PLANKS: 11, PROPS: 12 },
    PROP_COL: { DOOR_H: 0, DOOR_V: 1, BED_V: 2, BED_H: 3, HEARTH: 4, CRATE: 5, RACK: 6, GRANARY: 7, MEMORIAL: 8, BOULDER_A: 9, BOULDER_B: 10 },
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
    spriteBuildings: true,
    showRoofs: true,
    hoverX: -1,
    hoverY: -1,
    camera: { zoom: 1.5, x: 40, y: 35, w: 60, h: 40, followNpcId: 0 },
    viewMode: 'normal',
    selectedNpcId: 0,
    selectedNpc: null,
    selectedEstateId: 0,
    selectedEstate: null,
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  return { Sim, App, R, world, canvas, terrainCacheCanvas };
}

function stampBox(world, eid, x0, y0, w, h, flags, wallType, floorType) {
  const T = world.grid[0][0].type ? null : null;
  const W = world.w;
  const rmId = eid;
  const rm = { id: rmId, estateId: eid, minX: x0 + 1, maxX: x0 + w - 2, minY: y0 + 1, maxY: y0 + h - 2, ...flags };
  const est = { id: eid, roomIds: [rmId], minX: x0, maxX: x0 + w - 1, minY: y0, maxY: y0 + h - 1, exitDoorX: x0 + (w >> 1), exitDoorY: y0 + h - 1, ...flags };
  world.rooms[rmId - 1] = rm;
  world.estates.push(est);
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const onPerim = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      const isDoor = y === y0 + h - 1 && x === est.exitDoorX;
      const idx = y * W + x;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = onPerim ? eid : 0;
      const t = world.grid[y][x];
      if (isDoor) {
        world.setTile(x, y, flags.doorTile);
        t.isIndoors = false;
        t.roomId = 0;
        t.doorRoomId = rmId;
      } else if (onPerim) {
        world.setTile(x, y, wallType);
        t.isIndoors = false;
        t.roomId = 0;
      } else {
        world.setTile(x, y, floorType);
        t.isIndoors = true;
        t.roomId = rmId;
      }
    }
  }
  return { est, rm };
}

function run() {
  verifyAllScriptsParse();

  // Check 1: All 5 Iconic Castle 2.0 PNGs exist with exact dims & 38x ?v=404
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.strictEqual((html.match(/\?v=404\b/g) || []).length, 38, 'Expected 38 ?v=404 tags in index.html');
  const { Sim, App, R, world, canvas, terrainCacheCanvas } = makeHarness(101);
  const Sp = Sim.Sprites;
  const T = Sim.CONFIG.TILES;

  assert.strictEqual(Sp.CASTLE_MANIFEST.length, 5, 'Expected 5 Castle PNGs in manifest');
  const expectedDims = {
    [Sp.CASTLE_EXT_PATH]: [416, 208],
    [Sp.CASTLE_INT_PATH]: [512, 256],
    [Sp.CASTLE_FURN32_PATH]: [176, 64],
    [Sp.CASTLE_FURN64_PATH]: [208, 64],
    [Sp.CASTLE_THRONE_PATH]: [32, 80]
  };
  for (const rel of Sp.CASTLE_MANIFEST) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), 'Missing Castle PNG: ' + rel);
    const dim = readPngDimensions(full);
    assert.deepStrictEqual([dim.w, dim.h], expectedDims[rel], 'Bad dimensions for ' + rel);
  }
  console.log('[PASS] Check 1: All 5 Iconic Castle 2.0 PNGs verified (exact dims) & 38x ?v=404');

  // Check 2: Classification keeps Mead Hall & timber cottages on Homestead; routes civic & stone estates to Castle
  assert.strictEqual(Sp.isCastleEstate({ isMootHall: true }), true);
  assert.strictEqual(Sp.isCastleEstate({ isGaol: true }), true);
  assert.strictEqual(Sp.isCastleEstate({ isBarracks: true }), true);
  assert.strictEqual(Sp.isCastleEstate({ isArmory: true }), true);
  assert.strictEqual(Sp.isCastleEstate({ isStoneManor: true }), true);
  assert.strictEqual(Sp.isCastleEstate({ isAllStone: true }), true);
  assert.strictEqual(Sp.isCastleEstate({ isTavern: true }), false, 'Mead Hall must remain on Iconic Homestead');
  assert.strictEqual(Sp.isCastleEstate({ isTavern: true, isAllStone: true }), false, 'Stone Mead Hall must remain on Iconic Homestead');
  assert.strictEqual(Sp.isCastleEstate({ tier: 1 }), false, 'Timber cottage must remain on Iconic Homestead');
  console.log('[PASS] Check 2: Castle vs Homestead estate routing verified (Mead Hall & cottages stay Homestead)');

  // Inject mock Homestead + Castle sheets
  Sp._injectMockBldgSheetsForTest((layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }));
  Sp._injectMockCastleSheetsForTest((layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }));

  // Build Moot Hall (1), Town Jail (2), Stone Manor (3), Mead Hall (4), Timber Cottage (5) + Stone Granary
  const mh = stampBox(world, 1, 45, 40, 9, 7, { isMootHall: true, doorTile: T.WOOD_DOOR }, T.STONE_WALL, T.STONE_FLOOR);
  world.mootHall = { x0: 45, y0: 40, w: 9, h: 7, doorX: mh.est.exitDoorX, doorY: mh.est.exitDoorY, daisX: 49, daisY: 41 };
  world.setTile(49, 41, T.COUNCIL_DAIS); world.grid[41][49].isIndoors = true; world.grid[41][49].roomId = 1;
  world.setTile(49, 43, T.BALLOT_URN); world.grid[43][49].isIndoors = true; world.grid[43][49].roomId = 1;
  world.setTile(49, 44, T.HALL_CARPET); world.grid[44][49].isIndoors = true; world.grid[44][49].roomId = 1;
  world.setTile(47, 44, T.MOOT_BENCH); world.grid[44][47].isIndoors = true; world.grid[44][47].roomId = 1;

  const jail = stampBox(world, 2, 56, 40, 6, 5, { isGaol: true, doorTile: T.WOOD_DOOR }, T.STONE_WALL, T.STONE_FLOOR);
  const manor = stampBox(world, 3, 64, 40, 7, 5, { isStoneManor: true, isAllStone: true, doorTile: T.WOOD_DOOR }, T.STONE_WALL, T.STONE_FLOOR);
  const tavern = stampBox(world, 4, 73, 40, 7, 5, { isTavern: true, doorTile: T.WOOD_DOOR }, T.WOOD_WALL, T.WOOD_FLOOR);
  const cottage = stampBox(world, 5, 82, 40, 5, 5, { tier: 1, doorTile: T.WOOD_DOOR }, T.WOOD_WALL, T.WOOD_FLOOR);
  world.gaol = { x0: 56, y0: 40, w: 6, h: 5, doorX: jail.est.exitDoorX, doorY: jail.est.exitDoorY };
  world.tavern = { x0: 73, y0: 40, w: 7, h: 5, doorX: tavern.est.exitDoorX, doorY: tavern.est.exitDoorY };
  world.setTile(43, 43, T.STONE_GRANARY);
  world.getEstateById = (id) => world.estates.find(e => e.id === id) || null;
  world.getRoomById = (id) => world.rooms[id - 1] || null;
  world.terrainDirty = true;

  // Check 3 & Check 5: Baked terrain uses Castle walls, doors, granary, interiors, throne, carpet, benches & banners while Mead Hall & cottage stay Homestead
  const tctx = terrainCacheCanvas._ctx;
  tctx.reset();
  const cctx = canvas._ctx;
  cctx.reset();
  R.draw(1 / 60);

  const terrainDraws = tctx.drawImages.filter(d => d.img && d.img._msLayer);
  const roofDraws = cctx.drawImages.filter(d => d.img && d.img._msLayer);

  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_ext' && d.dx === 45 * 16 && d.dy === 40 * 16), 'Moot Hall wall must use castle_ext');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_ext' && d.dx === 56 * 16 && d.dy === 40 * 16), 'Town Jail wall must use castle_ext');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_ext' && d.dx === 64 * 16 && d.dy === 40 * 16), 'Stone Manor wall must use castle_ext');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_ext' && d.dx === 43 * 16 && d.dy === 43 * 16), 'Stone Granary must use castle_ext masonry');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_ext' && d.sx === 0 && d.sy === 128 && d.dx === mh.est.exitDoorX * 16), 'Moot Hall door must use arched castle door');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'bldg_ext' && d.dx === 73 * 16 && d.dy === 40 * 16), 'Mead Hall wall must remain Homestead bldg_ext');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'bldg_ext' && d.dx === 82 * 16 && d.dy === 40 * 16), 'Timber Cottage wall must remain Homestead bldg_ext');

  assert.ok(roofDraws.some(d => d.img._msLayer === 'castle_ext' && d.dx === 45 * 16), 'Moot Hall roof must use castle_ext slate roof');
  assert.ok(roofDraws.some(d => d.img._msLayer === 'castle_ext' && d.dx === 64 * 16), 'Stone Manor roof must use castle_ext slate roof');
  assert.ok(roofDraws.some(d => d.img._msLayer === 'bldg_ext' && d.dx === 73 * 16), 'Mead Hall roof must remain Homestead bldg_ext');
  console.log('[PASS] Check 3: Castle walls/doors/granaries/slate roofs verified; Mead Hall & cottages stay Homestead');

  // Check 4: Occupied-building auto-cutaway fades Castle roof smoothly & preserves hanging civic signboards
  const occupant = new Sim.NPC(1, 'Mayor', 48, 42);
  occupant.alive = true; occupant.isOffMap = false; occupant.inLodging = false; occupant.isSleeping = false;
  App.npcs = [occupant];
  for (let f = 0; f < 40; f++) R.draw(1 / 60);
  cctx.reset();
  R.draw(1 / 60);
  const mhOccRoof = cctx.drawImages.filter(d => d.img && d.img._msLayer === 'castle_ext' && d.dx === 45 * 16 && d.dy === 40 * 16);
  assert.ok(mhOccRoof.length === 1 && mhOccRoof[0].alpha <= 0.15, 'Occupied Moot Hall castle roof must auto-cutaway to ~0.10 alpha');
  // Exit building -> roof restores to 1.0
  occupant.x = 40; occupant.y = 40;
  for (let f = 0; f < 60; f++) R.draw(1 / 60);
  cctx.reset();
  R.draw(1 / 60);
  const mhEmptyRoof = cctx.drawImages.filter(d => d.img && d.img._msLayer === 'castle_ext' && d.dx === 45 * 16 && d.dy === 40 * 16);
  assert.ok(mhEmptyRoof.length === 1 && mhEmptyRoof[0].alpha >= 0.95, 'Empty Moot Hall castle roof must restore to ~1.0 alpha');
  console.log('[PASS] Check 4: Occupied-building auto-cutaway works smoothly on Castle roofs');

  // Check 5: Castle interiors, Moot Hall dais throne, royal carpet, banners, guard halberd & benches
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_int' && d.dx === 46 * 16 && d.dy === 41 * 16), 'Moot Hall floor must use castle_int');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_int' && d.dx === 57 * 16 && d.dy === 41 * 16), 'Town Jail floor must use castle_int flagstone');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_throne'), 'Moot Hall dais must render castle throne 32x80');
  {
    const throneDraws = [];
    const thMock = { imageSmoothingEnabled: true, drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) { throneDraws.push({ sx, sy, sw, sh, dx, dy, dw, dh }); } };
    assert.strictEqual(Sim.Sprites.drawCastleThrone(thMock, 160, 160, 16), true);
    assert.strictEqual(throneDraws.length, 1);
    assert.ok(throneDraws[0].dy >= 160 - 15, `Throne dy=${throneDraws[0].dy} clips above north wall [144..160]`);
    assert.ok(throneDraws[0].dh <= 30, `Throne dh=${throneDraws[0].dh} too tall for 1-tile north wall`);
  }
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_int' && d.sx === 29 * 16 && d.sy === 8 * 16), 'HALL_CARPET must use castle_int carpet tile');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_furn32' && d.sx === 128 && d.sy === 16), 'MOOT_BENCH must use castle bench');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_furn64' && d.sx === 176), 'Moot Hall dais flanks must render guard halberds');
  assert.ok(terrainDraws.some(d => d.img._msLayer === 'castle_furn32' && d.sx === 96 && d.sy === 32), 'Moot Hall north wall must render banners');
  console.log('[PASS] Check 5: Castle flagstones/diamond floors, stone north wall, dais throne, carpet, benches & banners verified');

  // Toggle OFF suppresses both Castle & Homestead sprites cleanly
  App.spriteBuildings = false;
  world.terrainDirty = true;
  tctx.reset();
  cctx.reset();
  R.draw(1 / 60);
  assert.strictEqual(tctx.drawImages.filter(d => d.img && (d.img._msLayer === 'castle_ext' || d.img._msLayer === 'bldg_ext')).length, 0);
  assert.strictEqual(cctx.drawImages.filter(d => d.img && (d.img._msLayer === 'castle_ext' || d.img._msLayer === 'bldg_ext')).length, 0);
  App.spriteBuildings = true;
  world.terrainDirty = true;
  R.draw(1 / 60);

  // Check 6: 120-frame mixed Castle + Homestead village + 40-villager benchmark
  const crowd = [];
  for (let i = 0; i < 40; i++) {
    const c = new Sim.NPC(100 + i, 'V' + i, 45 + (i % 10) * 3, 45 + Math.floor(i / 10) * 2);
    c.alive = true; c.isOffMap = false; c.inLodging = false; c.isSleeping = false;
    crowd.push(c);
  }
  App.npcs = crowd;
  for (let f = 0; f < 5; f++) R.draw(1 / 60);
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < 120; f++) {
    App.frameCounter++;
    R.draw(1 / 60);
  }
  const avgMs = (Number(process.hrtime.bigint() - t0) / 1e6) / 120;
  assert.ok(avgMs < 7.0, 'Expected avg frame < 7.0 ms (>140 FPS), got ' + avgMs.toFixed(3) + ' ms');
  console.log(`[PASS] Check 6: 120-frame mixed Castle + Homestead + 40-villager benchmark avg=${avgMs.toFixed(3)} ms/frame (~${Math.round(1000 / avgMs)} FPS equivalent)`);
  console.log('ALL ICONIC CASTLE CHECKS PASSED');
}

run();
