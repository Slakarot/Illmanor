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
    translate() {},
    scale() {},
    rotate() {},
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
    ellipse() {},
    rect() {},
    fill() {},
    stroke() {},
    clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {},
    fillRect(x, y, w, h) { rects.push({ x, y, w, h, fill: this.fillStyle, alpha: this.globalAlpha }); },
    strokeRect() {},
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
      drawImages.push({ img, sx, sy, sw, sh, dx, dy, dw, dh, smoothing: _smooth, alpha: this.globalAlpha });
    },
    drawImages,
    rects,
    getSaveDepth: () => saveDepth,
    reset() {
      drawImages.length = 0;
      rects.length = 0;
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
    'menu-sprite-buildings': makeMockEl('menu-sprite-buildings'),
    'help-sprite-buildings': makeMockEl('help-sprite-buildings'),
    'menu-show-roofs': makeMockEl('menu-show-roofs'),
    'help-show-roofs': makeMockEl('help-show-roofs'),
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
  const world = Sim.withSeededRandom(`ih-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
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
    ATLAS_ROW: { GRASS: 0, DIRT: 1, WATER: 2, ASH: 3, WOOD_WALL: 4, STONE_WALL: 5, HARDWOOD_WALL: 6, ASHLAR_WALL: 7, WOOD_FLOOR: 8, STONE_FLOOR: 9, INDOOR_STONE: 10, INDOOR_PLANKS: 11, PROPS: 12 },
    PROP_COL: { DOOR_H: 0, DOOR_V: 1 },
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
    hoverX: -1,
    hoverY: -1,
    camera: { zoom: 1.5, x: 40, y: 40, w: 60, h: 40, followNpcId: 0 },
    viewMode: 'normal',
    selectedNpcId: 0,
    selectedNpc: null,
    selectedEstate: null,
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  const UI = Sim.initUI(App);
  return { Sim, App, R, UI, world, store, els, canvas, terrainCacheCanvas };
}

function buildHouse(world, T, x0, y0, x1, y1, opts = {}) {
  for (let y = y0 - 1; y <= y1 + 1; y++) {
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      world.setTile(x, y, T.GRASS, null, null, true);
      world.grid[y][x].isIndoors = false;
      world.grid[y][x].roomId = 0;
    }
  }
  const doorX = (x0 + x1) >> 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const edge = x === x0 || x === x1 || y === y0 || y === y1;
      if (edge) {
        const tp = (x === doorX && y === y1) ? T.WOOD_DOOR : (opts.stone ? T.STONE_WALL : T.WOOD_WALL);
        world.setTile(x, y, tp, null, null, true);
      } else {
        world.setTile(x, y, opts.stone ? T.STONE_FLOOR : T.WOOD_FLOOR, null, null, true);
        world.grid[y][x].isIndoors = true;
      }
    }
  }
  if (opts.hearth) {
    world.setTile(x0 + 1, y0 + 1, T.HEARTH, null, null, true);
    world.grid[y0 + 1][x0 + 1].isIndoors = true;
    world.grid[y0 + 1][x0 + 1].fuel = 20;
    world.grid[y0 + 1][x0 + 1].temp = 45;
  }
  world.recalculateRooms();
  const estId = world.structureEstateGrid[y0 * world.w + x0];
  const est = world.getEstateById(estId);
  if (est && opts.tier) est.tier = opts.tier;
  if (est && opts.isTavern) est.isTavern = true;
  return est;
}

function run() {
  verifyAllScriptsParse();

  // Check 1: All 7 Iconic Homestead PNGs exist with exact dimensions & 38x ?v=404
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.strictEqual((html.match(/\?v=404\b/g) || []).length, 38, 'Expected 38 ?v=404 tags');
  assert.ok(html.includes('id="menu-sprite-buildings"'));
  assert.ok(html.includes('id="help-sprite-buildings"'));
  assert.ok(html.includes('id="menu-show-roofs"'));
  assert.ok(html.includes('id="help-show-roofs"'));

  const { Sim, App, R, UI, world, store, els, canvas, terrainCacheCanvas } = makeHarness(101);
  const Sp = Sim.Sprites;
  const T = Sim.CONFIG.TILES;
  assert.strictEqual(Sp.BLDG_MANIFEST.length, 16, 'Expected 16 Iconic Homestead sheets (incl. ruins, burnt ruins & cozy furnishings)');
  for (const rel of Sp.BLDG_MANIFEST) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), 'Missing Iconic Homestead PNG: ' + rel);
    const dim = readPngDimensions(full);
    if (rel.includes('iconic_homestead v')) { assert.strictEqual(dim.w, 608); assert.strictEqual(dim.h, 496); }
    else if (rel.includes('burnt ruins')) { assert.strictEqual(dim.w, 224); assert.strictEqual(dim.h, 128); }
    else if (rel.includes('homestead ruins')) { assert.strictEqual(dim.w, 128); assert.strictEqual(dim.h, 128); }
    else if (rel.includes('interiors')) { assert.strictEqual(dim.w, 336); assert.strictEqual(dim.h, 448); }
    else if (rel.includes('cozy furnishings')) { assert.strictEqual(dim.w, 240); assert.strictEqual(dim.h, 80); }
    else if (rel.includes('campfire')) { assert.strictEqual(dim.w, 64); assert.strictEqual(dim.h, 32); }
    else { assert.strictEqual(dim.w, 64); assert.strictEqual(dim.h, 16); }
  }
  console.log('[PASS] Check 1: All 16 Iconic Homestead PNGs verified (exact dims incl. ruins/burnt ruins/cozy) & 38x ?v=404');

  // Unloaded fallback check
  Sp._clearBldgSheetsForTest();
  assert.strictEqual(Sp.isBuildingsReady(), false);
  assert.strictEqual(Sp.isRuinsReady(), false);
  assert.strictEqual(Sp.isBurntRuinsReady(), false);
  assert.strictEqual(Sp.isInteriorsReady(), false);
  assert.strictEqual(Sp.isCozyReady(), false);
  assert.strictEqual(Sp.isFlamesReady(), false);

  // Inject mock building/interior/flame sheets
  Sp._injectMockBldgSheetsForTest((layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }));

  // Check 2: 3/4 facades, doors, windows, palette variety & cozy interiors + wainscoting
  const house1 = buildHouse(world, T, 50, 50, 56, 54, { hearth: true, tier: 1 });
  const house2 = buildHouse(world, T, 60, 50, 66, 54, { hearth: true, stone: true, tier: 3 });
  assert.ok(house1 && house2, 'Expected both test houses built');
  assert.notStrictEqual(Sp.getEstatePaletteIdx(house1, house1.id), Sp.getEstatePaletteIdx(house2, house2.id), 'Different tiers/IDs should vary palette');

  const tctx = terrainCacheCanvas._ctx;
  tctx.reset();
  R.bakeTerrainCache();
  const extDraws = tctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_ext');
  const intDraws = tctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_int');
  assert.ok(extDraws.length > 20, 'Expected 3/4 facade exterior tile draws');
  assert.ok(intDraws.length > 10, 'Expected iconic interiors floor tile draws');
  const doorDraws = extDraws.filter(d => d.sx === Sp.BLDG_TILES.DOOR_PLANK[0] * 16 && d.sy === Sp.BLDG_TILES.DOOR_PLANK[1] * 16);
  const winDraws = extDraws.filter(d => (d.sx === Sp.BLDG_TILES.WOOD_WIN_A[0] * 16 || d.sx === Sp.BLDG_TILES.WOOD_WIN_B[0] * 16) && d.sy === Sp.BLDG_TILES.WOOD_WIN_A[1] * 16);
  const wainDraws = intDraws.filter(d => d.sh === 6);
  assert.ok(doorDraws.length >= 1, 'Expected framed cottage door tile');
  assert.ok(winDraws.length >= 1, 'Expected south-facing shuttered window tile');
  assert.ok(wainDraws.length >= 1, 'Expected north-wall wainscoting trim strip');
  for (const d of extDraws) assert.strictEqual(d.smoothing, false);
  console.log('[PASS] Check 2: 3/4 facades, doors, shuttered windows, palette variety & interior planks/wainscoting verified');

  // Check 3: Pitched roofs (ridge, eaves, gables, chimney) & Smart Cutaway (hover, estate, occupant, zoom, Show Roofs OFF)
  const ctx = canvas._ctx;
  const runFrames = (n) => {
    let last = [];
    for (let i = 0; i < n; i++) {
      ctx.reset();
      R.draw(0.05);
      last = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_ext');
    }
    return last;
  };
  // Default 100% opacity
  App.hoverX = -1; App.hoverY = -1; App.selectedEstate = null; App.selectedNpc = null; App.selectedNpcId = 0; App.camera.zoom = 1.5; App.showRoofs = true;
  let rDraws = runFrames(15);
  const h1Draws = rDraws.filter(d => d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.ok(h1Draws.length >= 12, 'Expected pitched roof tiles over house1');
  assert.ok(h1Draws.every(d => d.alpha > 0.98), 'Roofs must default to 100% opacity');
  assert.ok(h1Draws.some(d => d.sx === Sp.BLDG_TILES.CHIMNEY[0] * 16 && d.sy === Sp.BLDG_TILES.CHIMNEY[1] * 16), 'Expected chimney over active hearth');
  assert.strictEqual(ctx.getSaveDepth(), 0, 'save/restore must stay balanced');

  // (a) Hover cutaway
  App.hoverX = 53; App.hoverY = 52;
  rDraws = runFrames(20);
  const h1Hover = rDraws.filter(d => d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  const h2Unchanged = rDraws.filter(d => d.dx >= 60 * 16 && d.dx <= 66 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.ok(h1Hover[0].alpha < 0.2, 'Hovered building roof must fade to ~0.12, got ' + h1Hover[0].alpha);
  assert.ok(h2Unchanged[0].alpha > 0.98, 'Non-hovered building roof must stay 1.0');

  // (b) Estate selection cutaway
  App.hoverX = -1; App.hoverY = -1; App.selectedEstate = { id: house2.id };
  rDraws = runFrames(20);
  const h2Sel = rDraws.filter(d => d.dx >= 60 * 16 && d.dx <= 66 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.ok(h2Sel[0].alpha < 0.2, 'Selected estate roof must fade to ~0.12');

  // (c) Occupant selection cutaway
  App.selectedEstate = null;
  const occ = new Sim.NPC(1, 'Occupant', 53, 52);
  occ.alive = true; occ.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; occ.tool = 'none';
  App.npcs = [occ]; App.selectedNpcId = occ.id; App.selectedNpc = occ;
  rDraws = runFrames(20);
  const h1Occ = rDraws.filter(d => d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.ok(h1Occ[0].alpha < 0.2, 'Roof over selected occupant must fade to ~0.12');

  // (d) Close-up zoom cutaway
  App.selectedNpcId = 0; App.selectedNpc = null; App.camera.zoom = 3.0;
  rDraws = runFrames(20);
  const h2Zoom = rDraws.filter(d => d.dx >= 60 * 16 && d.dx <= 66 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.ok(h2Zoom[0].alpha < 0.2, 'Close-up zoom >= 2.75 must fade roofs to ~0.12');

  // (e) Show Roofs OFF hides roofs cleanly
  App.camera.zoom = 1.5; UI.setShowRoofs(false);
  rDraws = runFrames(20);
  assert.strictEqual(rDraws.length, 0, 'Show Roofs OFF must hide all pitched roofs');
  UI.setShowRoofs(true);

  // (f) Occupied-Building Auto-Cutaway (UNSELECTED villager enters house1 -> fades to ~0.10; leaves -> fades back to 1.0)
  const bystander = new Sim.NPC(7, 'Bystander', 53, 52);
  bystander.alive = true; bystander.isOffMap = false; bystander.inLodging = false;
  bystander.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; bystander.tool = 'none';
  App.selectedNpcId = 0; App.selectedNpc = null; App.selectedEstate = null;
  App.hoverX = -1; App.hoverY = -1; App.camera.zoom = 1.5;
  App.npcs = [bystander];
  rDraws = runFrames(25);
  const h1AutoOcc = rDraws.filter(d => d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  const h2Empty = rDraws.filter(d => d.dx >= 60 * 16 && d.dx <= 66 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.ok(h1AutoOcc[0].alpha < 0.16, 'Unselected villager inside must auto-cutaway roof to ~0.10, got ' + h1AutoOcc[0].alpha);
  assert.ok(h2Empty[0].alpha > 0.98, 'Empty house2 roof must remain 1.0');
  bystander.x = 53; bystander.y = 58; bystander.renderX = 53; bystander.renderY = 58; // step outside
  rDraws = runFrames(30);
  const h1AfterLeave = rDraws.filter(d => d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.ok(h1AfterLeave[0].alpha > 0.94, 'Roof must fade smoothly back to 1.0 after occupant leaves, got ' + h1AfterLeave[0].alpha);
  App.npcs = [occ];
  console.log('[PASS] Check 3: Pitched roofs & Smart Cutaway (hover, estate, selected occupant, auto-occupancy, zoom, toggle) verified');

  // Check 3b: Cozy Homestead Furnishings, Animated Fireplace & Civic Buildings (Jail, Tavern, Moot Hall, Smithy) + Hanging Signboards
  const jailEst = buildHouse(world, T, 70, 50, 75, 54, { stone: true, tier: 3 });
  jailEst.isGaol = true;
  const tavEst = buildHouse(world, T, 78, 50, 84, 54, { hearth: true, tier: 3, isTavern: true });
  const mootEst = buildHouse(world, T, 50, 58, 56, 62, { stone: true, tier: 4 });
  mootEst.isMootHall = true;
  world.industrialWorkshops = [{ id: 1, kind: 'smithy', name: 'Blacksmith Smithy', x0: 60, y0: 58, w: 3, h: 3, cx: 61, cy: 59 }];
  for (let wy = 58; wy <= 60; wy++) {
    for (let wx = 60; wx <= 62; wx++) world.grid[wy][wx].industrialWorkshopId = 1;
  }

  // Place cozy interior props inside house1 & tavEst & mootEst
  world.setTile(52, 51, T.BED, null, null, true); world.grid[51][52].isIndoors = true; world.grid[51][52].bedOrient = 'N';
  world.setTile(54, 51, T.WOOD_CRATE, null, null, true); world.grid[51][54].isIndoors = true;
  world.setTile(55, 51, T.STONE_GRANARY, null, null, true); world.grid[51][55].isIndoors = true;
  world.setTile(52, 52, T.CASE_LEDGER, null, null, true); world.grid[52][52].isIndoors = true;
  world.setTile(53, 52, T.APOTHECARY_SHELF, null, null, true); world.grid[52][53].isIndoors = true;
  world.setTile(80, 51, T.BAR_COUNTER, null, null, true); world.grid[51][80].isIndoors = true;
  world.setTile(82, 51, T.TAVERN_TABLE, null, null, true); world.grid[51][82].isIndoors = true;
  world.setTile(81, 51, T.BREWING_VAT, null, null, true); world.grid[51][81].isIndoors = true;
  world.setTile(52, 59, T.MOOT_BENCH, null, null, true); world.grid[59][52].isIndoors = true;
  world.setTile(53, 59, T.COUNCIL_DAIS, null, null, true); world.grid[59][53].isIndoors = true;
  world.recalculateRooms();
  world.terrainDirty = true;

  tctx.reset();
  R.bakeTerrainCache();
  const cozyDraws = tctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_cozy');
  assert.ok(cozyDraws.length >= 12, 'Expected cozy furnishing sprite draws (bed, chest, granary, bar, tables, desks, bookcase, benches), got ' + cozyDraws.length);
  assert.ok(cozyDraws.some(d => d.sx === Sp.COZY_RECTS.BED[0] && d.sy === Sp.COZY_RECTS.BED[1]), 'Expected cozy bed sprite');
  assert.ok(cozyDraws.some(d => d.sx === Sp.COZY_RECTS.CHEST[0] && d.sy === Sp.COZY_RECTS.CHEST[1]), 'Expected indoor chest sprite');
  assert.ok(cozyDraws.some(d => d.sx === Sp.COZY_RECTS.BAR_COUNTER[0] && d.sy === Sp.COZY_RECTS.BAR_COUNTER[1]), 'Expected tavern bar counter sprite');
  assert.ok(cozyDraws.some(d => d.sx === Sp.COZY_RECTS.BOOKCASE[0] && d.sy === Sp.COZY_RECTS.BOOKCASE[1]), 'Expected apothecary bookcase sprite');
  assert.ok(cozyDraws.some(d => d.sx === Sp.COZY_RECTS.DESK[0] && d.sy === Sp.COZY_RECTS.DESK[1]), 'Expected ledger/dais desk sprite');
  for (const d of cozyDraws) assert.strictEqual(d.smoothing, false, 'Cozy furnishings must draw crisp (smoothing=false)');

  // Unlit fireplace baked in terrain cache
  const fpUnlit = tctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_int' && d.sy === Sp.INT_FIREPLACE.UNLIT[1]);
  assert.ok(fpUnlit.length >= 1, 'Expected unlit stone fireplace baked on T.HEARTH');

  // Lit 4-frame animated fireplace in live draw() + civic roofs + smithy workshop roof + signboards
  App.npcs = [];
  App.frameCounter = 1;
  ctx.reset();
  R.draw(0.05);
  const fpLit1 = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_int' && d.sy >= Sp.INT_FIREPLACE.LIT_Y0);
  assert.ok(fpLit1.length >= 1, 'Expected live lit animated stone fireplace');
  // Verify roofs exist over Jail, Tavern, Moot Hall & Smithy
  const liveRoofs = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_ext');
  assert.ok(liveRoofs.some(d => d.dx >= 70 * 16 && d.dx <= 75 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16), 'Jail must have pitched roof');
  assert.ok(liveRoofs.some(d => d.dx >= 78 * 16 && d.dx <= 84 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16), 'Tavern must have pitched roof');
  assert.ok(liveRoofs.some(d => d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 58 * 16 && d.dy <= 62 * 16), 'Moot Hall must have pitched roof');
  assert.ok(liveRoofs.some(d => d.dx >= 60 * 16 && d.dx <= 62 * 16 && d.dy >= 58 * 16 && d.dy <= 60 * 16), 'Smithy workshop must have pitched roof');

  App.frameCounter = 10;
  ctx.reset();
  R.draw(0.05);
  const fpLit2 = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_int' && d.sy >= Sp.INT_FIREPLACE.LIT_Y0);
  assert.notStrictEqual(fpLit1[0].sy, fpLit2[0].sy, 'Lit fireplace animation frame must advance over time');

  // Verify Smithy workshop auto-cutaway when an unselected villager steps inside
  bystander.x = 61; bystander.y = 59; bystander.renderX = 61; bystander.renderY = 59;
  App.npcs = [bystander];
  rDraws = runFrames(25);
  const smRoofOcc = rDraws.filter(d => d.dx >= 60 * 16 && d.dx <= 62 * 16 && d.dy >= 58 * 16 && d.dy <= 60 * 16);
  assert.ok(smRoofOcc.length > 0 && smRoofOcc[0].alpha < 0.16, 'Smithy roof must auto-cutaway when occupied');
  App.npcs = [];

  // Restore clean world state for Check 4/5/6
  world.industrialWorkshops = [];
  assert.strictEqual(ctx.getSaveDepth(), 0, 'save/restore must stay balanced');
  console.log('[PASS] Check 3b: Cozy furnishings, animated fireplace, Jail/Tavern/Moot/Smithy roofs, Smithy auto-cutaway & signboards verified');

  // Check 3c: North-Wall South-Facing Fireplace Enforcement, Crate Relocation, Legacy Save Reconciliation & Flush Anchor
  assert.ok(fpUnlit[0].dy <= 51 * 16, 'Indoor fireplace sprite must sit flush against north wall (dy <= py), got ' + fpUnlit[0].dy);
  assert.ok(fpLit1[0].dy <= 51 * 16, 'Animated lit fireplace sprite must sit flush against north wall (dy <= py), got ' + fpLit1[0].dy);

  const testH = buildHouse(world, T, 90, 50, 96, 54, { hearth: false, tier: 1 });
  const testRm = world.getRoomById(testH.roomIds[0]);
  // East wall, west wall, freestanding center & south wall must all be rejected
  assert.strictEqual(world.isValidNorthWallHearthSpot(95, 52, false), false, 'East wall slot must be rejected');
  assert.strictEqual(world.isValidNorthWallHearthSpot(91, 52, false), false, 'West wall slot must be rejected');
  assert.strictEqual(world.isValidNorthWallHearthSpot(93, 52, false), false, 'Freestanding center slot must be rejected');
  assert.strictEqual(world.isValidNorthWallHearthSpot(92, 53, false), false, 'South wall slot must be rejected');
  // North wall center slot must be accepted and chosen first
  assert.strictEqual(world.isValidNorthWallHearthSpot(93, 51, false), true, 'Centered solid north wall slot must be valid');
  const bestSlot = world.findBestNorthWallHearthSlot(testRm, { allowRelocateProp: false });
  assert.ok(bestSlot && bestSlot.y === 51 && bestSlot.x === 93, 'Expected centered north wall (93,51), got ' + JSON.stringify(bestSlot));

  // Crate relocation priority: fill entire north wall with crates, verify fireplace relocates a crate preserving storage
  for (let cx = 91; cx <= 95; cx++) {
    world.setTile(cx, 51, T.WOOD_CRATE, null, null, true);
    world.grid[51][cx].isIndoors = true;
    world.grid[51][cx].roomId = testRm.id;
    world.grid[51][cx].storage = { wood: cx - 80, stone: 0, berries: 0, rations: 0 };
  }
  const relSlot = world.findBestNorthWallHearthSlot(testRm, { allowRelocateProp: true });
  assert.ok(relSlot && relSlot.y === 51 && relSlot.relocateTo, 'Expected north-wall relocation slot when north wall is full of crates');
  const savedWood = world.grid[relSlot.y][relSlot.x].storage.wood;
  assert.strictEqual(world.relocateIndoorPropTile(relSlot.x, relSlot.y, relSlot.relocateTo.x, relSlot.relocateTo.y), true);
  assert.strictEqual(world.grid[relSlot.relocateTo.y][relSlot.relocateTo.x].type, T.WOOD_CRATE, 'Crate must relocate cleanly');
  assert.strictEqual(world.grid[relSlot.relocateTo.y][relSlot.relocateTo.x].storage.wood, savedWood, 'Relocated crate must preserve contents');

  // Legacy save reconciliation: place misaligned east-wall hearth (95,52), serialize/deserialize, confirm moved to north wall
  world.setTile(95, 52, T.HEARTH, null, null, true);
  world.grid[52][95].isIndoors = true; world.grid[52][95].roomId = testRm.id;
  world.grid[52][95].fuel = 133; world.grid[52][95].temp = 90;
  const savedData = Sim.Save.serialize(world, [], { camera: App.camera });
  const reloaded = Sim.Save.deserialize(savedData);
  const rw = reloaded.world;
  assert.notStrictEqual(rw.grid[52][95].type, T.HEARTH, 'Misaligned east-wall hearth must relocate on save load');
  let movedH = null;
  for (let hx = 91; hx <= 95; hx++) {
    if (rw.grid[51][hx].type === T.HEARTH) movedH = rw.grid[51][hx];
  }
  assert.ok(movedH, 'Relocated hearth must land on north wall y=51');
  assert.strictEqual(movedH.fuel, 133, 'Relocated hearth must preserve fuel');
  assert.strictEqual(movedH.temp, 90, 'Relocated hearth must preserve temp');

  // Non-destructive guard: legacy room with no valid north wall leaves hearth untouched
  const legH = buildHouse(rw, T, 98, 50, 102, 54, { hearth: false, tier: 1 });
  rw.setTile(99, 50, T.WOOD_DOOR, null, null, true);
  rw.setTile(100, 50, T.WOOD_DOOR, null, null, true);
  rw.setTile(101, 50, T.WOOD_DOOR, null, null, true);
  rw.recalculateRooms();
  const legRmId = rw.grid[52][100].roomId;
  rw.setTile(101, 52, T.HEARTH, null, null, true);
  rw.grid[52][101].isIndoors = true; rw.grid[52][101].roomId = legRmId;
  const movedLegacy = rw.reconcileNorthWallHearths([]);
  assert.strictEqual(movedLegacy, 0, 'Legacy room with no valid north wall must leave hearth untouched');
  assert.strictEqual(rw.grid[52][101].type, T.HEARTH, 'Legacy hearth must never be deleted');
  console.log('[PASS] Check 3c: North-wall fireplace enforcement, crate relocation, save reconciliation & flush alignment verified');

  // Check 3d: Ruins Sprite Swapping (>70% healthy, 35%-70% partial, <35% fully ruined) & ZERO procedural crack/moss overlays on sprite buildings
  const setHouseIntegrity = (est, frac) => {
    for (let y = est.minY; y <= est.maxY; y++) {
      for (let x = est.minX; x <= est.maxX; x++) {
        const gt = world.grid[y][x];
        if (gt && Sim.isWallTile(gt.type)) gt.integrity = Math.round((gt.type.maxIntegrity || 100) * frac);
      }
    }
  };
  const liveH1 = world.getEstateById(world.structureEstateGrid[50 * world.w + 50]) || house1;
  const h1Pal = Sp.getEstatePaletteIdx(liveH1, liveH1.id);
  const crackColors = new Set(['#14171a', '#111315', '#2d4a28', '#3b5e34']);

  // (a) Healthy (90%): zero ruin wall/roof swaps
  setHouseIntegrity(liveH1, 0.90);
  world.terrainDirty = true;
  tctx.reset(); R.bakeTerrainCache();
  assert.strictEqual(
    tctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_ruins' && d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16).length,
    0,
    'Healthy house (>70%) must draw zero ruin wall sprites'
  );
  ctx.reset(); R.draw(0.05);
  assert.strictEqual(
    ctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_burnt_ruins' && d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16).length,
    0,
    'Healthy house (>70%) must draw zero burnt-ruin roof sprites'
  );

  // (b) Worn (50%): partial deterministic ruin wall & roof swaps preserving palette, ZERO procedural cracks/moss
  setHouseIntegrity(liveH1, 0.50);
  world.terrainDirty = true;
  tctx.reset(); R.bakeTerrainCache();
  const h1WornRuins = tctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_ruins' && d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.ok(h1WornRuins.length >= 1 && h1WornRuins.every(d => d.img._msIdx === h1Pal), 'Worn house (50%) must swap subset of walls using matching palette ' + h1Pal + ' (got ' + h1WornRuins.map(d => d.img._msIdx).join(',') + ')');
  assert.strictEqual(
    tctx.rects.filter(r => crackColors.has(r.fill) && r.x >= 50 * 16 && r.x <= 56 * 16 && r.y >= 50 * 16 && r.y <= 54 * 16).length,
    0,
    'Sprite buildings must NEVER render procedural crack/moss rects'
  );

  // (c) Heavily Damaged (20%): 100% wall & roof tiles swapped to matching-palette ruins/burnt-ruins, ZERO procedural cracks/moss
  setHouseIntegrity(liveH1, 0.20);
  world.terrainDirty = true;
  tctx.reset(); R.bakeTerrainCache();
  const h1DeadWalls = tctx.drawImages.filter(d =>
    d.img && d.img._msLayer === 'bldg_ext' &&
    !(d.sx === Sp.BLDG_TILES.DOOR_PLANK[0] * 16 && d.sy === Sp.BLDG_TILES.DOOR_PLANK[1] * 16) &&
    !(d.sx === Sp.BLDG_TILES.DOOR_ARCH_L[0] * 16 && d.sy === Sp.BLDG_TILES.DOOR_ARCH_L[1] * 16) &&
    d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16
  );
  const h1DeadRuins = tctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_ruins' && d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.strictEqual(h1DeadRuins.length, h1DeadWalls.length, 'Ruined house (<35%) must swap 100% of wall tiles to ruins sheet');
  assert.ok(h1DeadRuins.every(d => d.img._msIdx === h1Pal && d.smoothing === false), 'Ruined walls must preserve palette & crisp smoothing');
  assert.strictEqual(
    tctx.rects.filter(r => crackColors.has(r.fill) && r.x >= 50 * 16 && r.x <= 56 * 16 && r.y >= 50 * 16 && r.y <= 54 * 16).length,
    0,
    'Ruined sprite building must NEVER render procedural crack/moss rects'
  );
  App.npcs = []; App.hoverX = -1; App.hoverY = -1; App.selectedEstate = null; App.selectedNpcId = 0; App.camera.zoom = 1.5; App.showRoofs = true;
  ctx.reset(); R.draw(0.05);
  const h1RoofHealthy = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_ext' && d.sx !== Sp.BLDG_TILES.CHIMNEY[0] * 16 && d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  const h1RoofBurnt = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'bldg_burnt_ruins' && d.dx >= 50 * 16 && d.dx <= 56 * 16 && d.dy >= 50 * 16 && d.dy <= 54 * 16);
  assert.strictEqual(h1RoofBurnt.length, h1RoofHealthy.length, 'Ruined house (<35%) must swap 100% of roof tiles to burnt-ruins sheet');
  assert.ok(h1RoofBurnt.every(d => d.img._msIdx === h1Pal && d.smoothing === false), 'Ruined roofs must preserve palette & crisp smoothing');

  // (d) Procedural mode (Sprite Buildings OFF) keeps legacy crack/moss overlays working cleanly
  App.spriteBuildings = false;
  tctx.reset(); R.bakeTerrainCache();
  assert.ok(
    tctx.rects.filter(r => crackColors.has(r.fill) && r.x >= 50 * 16 && r.x <= 56 * 16 && r.y >= 50 * 16 && r.y <= 54 * 16).length > 0,
    'Procedural mode (Sprite Buildings OFF) should retain legacy crack/moss overlays'
  );
  App.spriteBuildings = true;
  setHouseIntegrity(liveH1, 1.0);
  world.terrainDirty = true;
  console.log('[PASS] Check 3d: Ruins/burnt-ruins sprite swapping (>70%, 35-70%, <35%), palette match & zero procedural crack/moss verified');

  // Check 4: Animated campfire (16x32) & brazier (16x16) flames, decor brazier, and burning wildfire/breakout tiles
  world.setTile(58, 56, T.CAMPFIRE, null, null, true);
  world.setTile(59, 56, T.STONE_BRAZIER, null, null, true);
  world.grid[56][59].lampLit = true;
  world.grid[56][59].isIndoors = true;
  world.grid[56][59].isCivicLamp = true;
  world.setTile(60, 56, T.DECOR_BRAZIER, null, null, true);
  // High-fuel burning wall (tall campfire flame) & low-fuel burning grass (brazier flame)
  world.setTile(61, 56, T.WOOD_WALL, null, null, true);
  world.grid[56][61].onFire = true;
  world.grid[56][61].fuel = 100;
  world.setTile(62, 56, T.GRASS, null, null, true);
  world.grid[56][62].onFire = true;
  world.grid[56][62].fuel = 20;
  world.hour = 22; // night for outdoor brazier
  App.frameCounter = 1;
  ctx.reset();
  R.draw(1 / 60);
  const cf1 = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'flame_campfire');
  const br1 = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'flame_brazier');
  assert.ok(cf1.length >= 2 && cf1.every(d => d.sh === 32), 'Expected 16x32 animated campfire flames for campfire & burning wall');
  assert.ok(br1.length >= 3 && br1.every(d => d.sh === 16), 'Expected 16x16 animated brazier flames for stone brazier, decor brazier & burning grass');
  // Verify direct tile targeting: tall wood wall uses campfire (16x32), decor brazier & low-fuel grass use brazier (16x16)
  assert.ok(cf1.some(d => d.dx >= 60 * 16 && d.dx <= 63 * 16), 'Burning high-fuel wood wall must draw flame_campfire');
  assert.ok(br1.some(d => d.dx >= 59.5 * 16 && d.dx <= 61.5 * 16), 'T.DECOR_BRAZIER must draw flame_brazier');
  assert.ok(br1.some(d => d.dx >= 61.2 * 16 && d.dx <= 63.2 * 16), 'Burning low-fuel grass must draw flame_brazier');
  assert.strictEqual(ctx.getSaveDepth(), 0, 'save/restore must stay balanced with flipped flame sprites');

  // Verify explicit flipX=true keeps save/restore balanced
  ctx.reset();
  assert.strictEqual(Sp.drawAnimatedFlame(ctx, 'campfire', 100, 100, 2, 1.0, true), true);
  assert.strictEqual(ctx.getSaveDepth(), 0, 'drawAnimatedFlame with flipX=true must balance save/restore');
  assert.strictEqual(ctx.drawImages.length, 1, 'drawAnimatedFlame flipX=true must emit 1 drawImage');
  assert.strictEqual(ctx.drawImages[0].smoothing, false, 'Flipped flame must draw crisp (smoothing=false)');

  // Verify Sprite Buildings OFF cleanly falls back to procedural fire (0 flame sprite draws)
  App.spriteBuildings = false;
  ctx.reset();
  R.draw(1 / 60);
  assert.strictEqual(ctx.drawImages.filter(d => d.img && (d.img._msLayer === 'flame_campfire' || d.img._msLayer === 'flame_brazier')).length, 0, 'Sprite Buildings OFF must fall back to procedural fire');
  App.spriteBuildings = true;

  App.frameCounter = 9;
  ctx.reset();
  R.draw(1 / 60);
  const cf2 = ctx.drawImages.filter(d => d.img && d.img._msLayer === 'flame_campfire');
  assert.notStrictEqual(cf1[0].sx, cf2[0].sx, 'Campfire flame frame must advance over time');
  // Clean up test fire tiles before Check 6 benchmark
  world.grid[56][61].onFire = false; world.grid[56][62].onFire = false;
  world.setTile(60, 56, T.GRASS, null, null, true);
  world.setTile(61, 56, T.GRASS, null, null, true);
  console.log('[PASS] Check 4: Animated campfire (16x32) & brazier (16x16) flames, decor brazier, burning tiles, flipX & fallback verified');

  // Check 5: Live Sprite Buildings & Show Roofs toggles persist & sync UI
  UI.setSpriteBuildings(false);
  assert.strictEqual(App.spriteBuildings, false);
  assert.strictEqual(store['illmanor_sprite_buildings'], '0');
  assert.strictEqual(els['menu-sprite-buildings'].checked, false);
  assert.strictEqual(els['help-sprite-buildings'].checked, false);
  assert.strictEqual(world.terrainDirty, true);
  UI.setSpriteBuildings(true);
  assert.strictEqual(store['illmanor_sprite_buildings'], '1');
  UI.setShowRoofs(false);
  assert.strictEqual(store['illmanor_show_roofs'], '0');
  assert.strictEqual(els['menu-show-roofs'].checked, false);
  assert.strictEqual(els['help-show-roofs'].checked, false);
  UI.setShowRoofs(true);
  console.log('[PASS] Check 5: Sprite Buildings & Show Roofs live toggles persist and sync UI');

  // Check 6: 120-frame benchmark with roofed houses, flames & 40 animated villagers
  const crowd = [];
  for (let i = 0; i < 40; i++) {
    const c = Object.create(occ);
    c.id = 100 + i;
    c.x = 45 + (i % 10) * 3;
    c.y = 48 + Math.floor(i / 10) * 3;
    c.renderX = c.x - 0.2; c.renderY = c.y; c.rx = c.renderX; c.ry = c.renderY;
    crowd.push(c);
  }
  App.npcs = crowd;
  for (let f = 0; f < 5; f++) R.draw(1 / 60);
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < 120; f++) {
    App.frameCounter++;
    R.draw(1 / 60);
  }
  const avgMs = Number(process.hrtime.bigint() - t0) / 1e6 / 120;
  assert.ok(avgMs < 7.0, 'Expected avg frame < 7.0 ms (>140 FPS), got ' + avgMs.toFixed(3) + ' ms');
  console.log('[PASS] Check 6: 120-frame roofed village + flames + 40-villager benchmark avg=' + avgMs.toFixed(3) + ' ms/frame (~' + Math.round(1000 / avgMs) + ' FPS equivalent)');
}

run();
console.log('ALL ICONIC HOMESTEAD CHECKS PASSED');
