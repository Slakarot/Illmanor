'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim');

const ROOT = path.resolve(__dirname, '..');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.strictEqual(buf.readUInt32BE(0), 0x89504e47, 'Invalid PNG signature: ' + filePath);
  assert.strictEqual(buf.readUInt32BE(4), 0x0d0a1a0a, 'Invalid PNG signature tail: ' + filePath);
  const ihdr = buf.slice(12, 16).toString('ascii');
  assert.strictEqual(ihdr, 'IHDR', 'Missing IHDR chunk: ' + filePath);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function makeRecordingCtx() {
  const drawImages = [];
  const ellipses = [];
  const strokes = [];
  const rotates = [];
  const texts = [];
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
    _inEllipse: false,
    _lastEllipse: null,
    _alphaStack: [],
    save() { saveDepth++; this._alphaStack.push(this.globalAlpha); },
    restore() { saveDepth--; if (this._alphaStack.length) this.globalAlpha = this._alphaStack.pop(); },
    translate() {},
    scale() {},
    rotate(a) { rotates.push(a); },
    clearRect() {},
    setTransform() {},
    setLineDash() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() { this._inEllipse = false; this._lastEllipse = null; },
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse(x, y, rx, ry) {
      this._inEllipse = true;
      this._lastEllipse = { x, y, rx, ry, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle };
    },
    rect() {},
    fill() {
      if (this._inEllipse && this._lastEllipse) {
        ellipses.push({ ...this._lastEllipse, kind: 'fill', fillStyle: this.fillStyle });
      }
    },
    stroke() {
      if (this._inEllipse && this._lastEllipse) {
        strokes.push({ ...this._lastEllipse, strokeStyle: this.strokeStyle });
      }
    },
    clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText(t, x, y) { texts.push({ t, x, y }); },
    fillRect() {},
    strokeRect() {},
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
      drawImages.push({ img, sx, sy, sw, sh, dx, dy, dw, dh, smoothing: _smooth, alpha: this.globalAlpha });
    },
    drawImages,
    ellipses,
    strokes,
    rotates,
    texts,
    getSaveDepth: () => saveDepth,
    reset() {
      drawImages.length = 0;
      ellipses.length = 0;
      strokes.length = 0;
      rotates.length = 0;
      texts.length = 0;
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
  const world = Sim.withSeededRandom(`sprites-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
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
  return { Sim, App, R, UI, world, store, els, canvas };
}

function run() {
  // 0. Syntax & HTML cache-buster verification
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const vCount = (html.match(/\?v=404\b/g) || []).length;
  assert.strictEqual(vCount, 38, 'Expected exactly 38 ?v=404 tags in index.html, got ' + vCount);
  assert.ok(html.indexOf('src/sprites.js?v=404') < html.indexOf('src/renderer.js?v=404'), 'src/sprites.js must load before src/renderer.js');
  assert.ok(html.includes('id="menu-sprite-villagers"'), 'Missing #menu-sprite-villagers checkbox');
  assert.ok(html.includes('id="help-sprite-villagers"'), 'Missing #help-sprite-villagers checkbox');

  const { Sim, App, R, UI, world, store, els, canvas } = makeHarness(101);
  const Sp = Sim.Sprites;
  assert.ok(Sp, 'Sim.Sprites must be initialized');

  // 1. Check 1: Zero 404 Manifest & 512x512 PNG Integrity across ALL 9 mana_seed_full packs (p1..p4 + 6tla + pon1_v11a)
  assert.ok(Sp.MANIFEST.length > 800, 'Expected full mana_seed_full p1..p4 manifest (>800 sheets), got ' + Sp.MANIFEST.length);
  const seen = new Set();
  let sawPon1V11a = false;
  let toolCount = 0;
  for (let i = 0; i < Sp.MANIFEST.length; i++) {
    const rel = Sp.MANIFEST[i];
    assert.ok(!seen.has(rel), 'Duplicate manifest entry: ' + rel);
    seen.add(rel);
    if (rel.includes('4har_pon1_v11a.png')) sawPon1V11a = true;
    assert.ok(!rel.includes('4har_pon1_v11.png'), '4har_pon1_v11.png does not exist on disk — must use v11a!');
    if (rel.includes('/6tla/')) toolCount++;
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), 'Missing sprite PNG (404 risk): ' + rel);
    const dim = readPngDimensions(full);
    assert.strictEqual(dim.w, 512, 'Expected 512w for ' + rel);
    assert.strictEqual(dim.h, 512, 'Expected 512h for ' + rel);
  }
  assert.strictEqual(sawPon1V11a, true, 'Manifest must include 4har_pon1_v11a.png quirk mapping');
  assert.strictEqual(toolCount, 5, 'Expected 5 6tla tool sheets (wood, mine, farm, roda, smth), got ' + toolCount);
  console.log('[PASS] Check 1: All ' + Sp.MANIFEST.length + ' mana_seed_full p1..p4 PNGs exist & are valid 512x512 sheets (incl. pon1_v11a & 5 6tla)');

  // 2. Check 2: Deterministic Calling Wardrobe (all 6 outfits, cloaks, goggles, hoods) & 7 Hairstyles
  world.sectorManagers = { culture: 9, security: 14 };
  const samples = [
    { id: 1, lookBits: 0x00210042, calling: 'Villager', stage: 'Adult' },
    { id: 2, lookBits: 0x00000013, calling: 'Watchman', stage: 'Adult' },
    { id: 3, lookBits: 0x00200025, calling: 'Hunter', stage: 'Adult' },
    { id: 4, lookBits: 0x00000031, calling: 'Cultivator', geniusRole: 'Cultivator', stage: 'Adult' },
    { id: 5, lookBits: 0x00200044, calling: 'Alchemist', geniusRole: 'Alchemist', stage: 'Adult' },
    { id: 6, lookBits: 0x00000052, calling: 'Hearth Priest', stage: 'Adult' },
    { id: 7, lookBits: 0x00000063, calling: 'Villager', societyType: 'cult', stage: 'Adult' },
    { id: 8, lookBits: 0x00200074, calling: 'Provisioner', stage: 'Adult' },
    { id: 9, lookBits: 0x00000081, calling: 'Entertainer', stage: 'Adult' }, // Ringleader
    { id: 10, lookBits: 0x00000090, calling: 'Mason', stage: 'Adult' },
    { id: 11, lookBits: 0x002000A5, calling: 'Villager', stage: 'Elder' },
    { id: 12, lookBits: 0x000000B2, calling: 'Villager', stage: 'Child' },
    { id: 13, lookBits: 0x000000C1, calling: 'Blacksmith', geniusRole: 'Blacksmith', stage: 'Adult' },
    { id: 14, lookBits: 0x000000D2, calling: 'Watchman', stage: 'Adult' }, // Watch Captain
    { id: 15, lookBits: 0x000000E3, calling: 'Villager', societyType: 'syndicate', stage: 'Adult' },
    { id: 16, lookBits: 0x000000F4, calling: 'Villager', isExiled: true, stage: 'Adult' },
    { id: 17, lookBits: 0x00000105, calling: 'Gravetender', stage: 'Adult' },
    { id: 18, lookBits: 0x00200116, calling: 'Healer', geniusRole: 'Healer', stage: 'Adult' },
    { id: 19, lookBits: 0x00000127, calling: 'Foreman', stage: 'Adult' }
  ];

  for (const s of samples) {
    Sp.resolveNpcSprites(s, s.stage, world);
    assert.ok(s._msSkin >= 0 && s._msSkin < 10, 'skin out of bounds');
    assert.ok(s._msOutStyle >= 0 && s._msOutStyle < Sp.OUTFIT_STYLE_COUNT, 'outStyle out of bounds');
    assert.ok(s._msOutVar >= 0 && s._msOutVar < 5, 'outVar out of bounds');
    assert.ok(s._msCloakStyle >= 0 && s._msCloakStyle <= 2, 'cloakStyle out of bounds');
    assert.ok(s._msFacStyle >= 0 && s._msFacStyle <= 1, 'facStyle out of bounds');
    assert.ok(s._msHairStyle >= 0 && s._msHairStyle < Sp.HAIR_STYLE_COUNT, 'hairStyle out of bounds');
    assert.ok(s._msHairVar >= 0 && s._msHairVar < 13, 'hairVar out of bounds');
    assert.ok(s._msHatStyle >= 0 && s._msHatStyle < Sp.HAT_STYLE_COUNT, 'hatStyle out of bounds');
    assert.strictEqual(s._msResolved, true);
  }
  assert.strictEqual(samples[1]._msOutStyle, Sp.OUT_FSTR, 'Watchman should use fstr');
  assert.strictEqual(samples[2]._msOutStyle, Sp.OUT_FSTR, 'Hunter should use fstr');
  assert.strictEqual(samples[2]._msOutVar, 4, 'Hunter should wear forest green fstr_v05');
  assert.strictEqual(samples[4]._msOutStyle, Sp.OUT_ALCH, 'Alchemist should wear alch coat');
  assert.strictEqual(samples[4]._msFacStyle, Sp.FAC_GOGL, 'Alchemist should wear goggles');
  assert.strictEqual(samples[5]._msOutStyle, Sp.OUT_ALCH, 'Hearth Priest should wear alch coat');
  assert.strictEqual(samples[5]._msHatStyle, Sp.HAT_PNTY, 'Hearth Priest should wear pnty hat');
  assert.strictEqual(samples[6]._msCloakStyle, Sp.CLO_LNPL, 'Cultist should wear long cloak lnpl');
  assert.strictEqual(samples[6]._msHatStyle, Sp.HAT_HDPL, 'Cultist should wear pulled-up hood hdpl');
  assert.strictEqual(samples[6]._msHatVar, samples[6]._msCloakVar, 'Cultist hood must match cloak color');
  assert.strictEqual(samples[7]._msOutStyle, Sp.OUT_ANGL, 'Provisioner should wear angl gear');
  assert.strictEqual(samples[8]._msCloakStyle, Sp.CLO_LNPL, 'Ringleader should wear crimson long cloak');
  assert.strictEqual(samples[8]._msHatStyle, Sp.HAT_PFHT, 'Ringleader should wear pfht hat');
  assert.strictEqual(samples[9]._msOutStyle, Sp.OUT_BKSM, 'Mason should wear bksm apron');
  assert.strictEqual(samples[10]._msHairVar === 0 || samples[10]._msHairVar === 9, true, 'Elder should have grey/silver hair');
  assert.strictEqual(samples[11]._msHatStyle, Sp.HAT_NONE, 'Child should not wear hat');
  assert.strictEqual(samples[11]._msCloakStyle, Sp.CLO_NONE, 'Child should not wear cloak');
  assert.strictEqual(samples[11]._msFacStyle, Sp.FAC_NONE, 'Child should not wear goggles');
  assert.strictEqual(samples[12]._msOutStyle, Sp.OUT_BKSM, 'Blacksmith should wear bksm apron');
  assert.strictEqual(samples[13]._msCloakStyle, Sp.CLO_MNPL, 'Watch Captain should wear mantle mnpl');
  assert.ok(samples[14]._msCloakStyle > 0 && (samples[14]._msHatStyle === Sp.HAT_HDPL || samples[14]._msHatStyle === Sp.HAT_HDDN), 'Syndicate should wear cloak & hood');
  assert.strictEqual(samples[15]._msCloakStyle, Sp.CLO_LNPL, 'Exiled should wear long cloak');
  assert.strictEqual(samples[15]._msHatStyle, Sp.HAT_HDPL, 'Exiled should wear hood up');
  assert.strictEqual(samples[16]._msCloakStyle, Sp.CLO_LNPL, 'Gravetender should wear long cloak');
  assert.strictEqual(samples[16]._msHatStyle, Sp.HAT_HDDN, 'Gravetender should wear hood down');
  assert.strictEqual(samples[17]._msOutStyle, Sp.OUT_ALCH, 'Healer should wear alch coat');
  assert.strictEqual(samples[17]._msFacStyle, Sp.FAC_NONE, 'Healer should not wear goggles');
  assert.strictEqual(samples[18]._msOutStyle, Sp.OUT_BKSM, 'Foreman should wear bksm apron');

  // Verify all 7 hairstyles are reachable across varied genetics
  const seenHair = new Set();
  for (let i = 0; i < 120; i++) {
    const tmp = { id: 200 + i, lookBits: (((i & 1) << 21) | ((i & 0xF) << 6) | (i << 3)) >>> 0, calling: 'Villager' };
    Sp.resolveNpcSprites(tmp, 'Adult', world);
    seenHair.add(tmp._msHairStyle);
  }
  assert.strictEqual(seenHair.size, 7, 'Expected all 7 hairstyles to be reachable, got ' + seenHair.size);

  const snap = JSON.stringify(samples.map(s => [s._msSkin, s._msOutStyle, s._msOutVar, s._msCloakStyle, s._msCloakVar, s._msFacStyle, s._msHairStyle, s._msHairVar, s._msHatStyle, s._msHatVar]));
  for (const s of samples) { s._msResolved = false; Sp.resolveNpcSprites(s, s.stage, world); }
  const snap2 = JSON.stringify(samples.map(s => [s._msSkin, s._msOutStyle, s._msOutVar, s._msCloakStyle, s._msCloakVar, s._msFacStyle, s._msHairStyle, s._msHairVar, s._msHatStyle, s._msHatVar]));
  assert.strictEqual(snap, snap2, 'Sprite mapping must be 100% deterministic');
  samples[0].calling = 'Alchemist';
  Sp.resolveNpcSprites(samples[0], 'Adult', world);
  assert.strictEqual(samples[0]._msOutStyle, Sp.OUT_ALCH, 'Changing calling to Alchemist must update outfit');
  assert.strictEqual(samples[0]._msFacStyle, Sp.FAC_GOGL, 'Changing calling to Alchemist must add goggles');
  console.log('[PASS] Check 2: Deterministic 6-outfit calling wardrobe, cloaks/hoods/goggles, all 7 hairstyles & cache invalidation');

  // 3. Check 3: Seamless Fallback When Unloaded + Exact Layer Order (0bot->0bas->1out->2clo->3fac->4har->5hat) + Hood-Up Hair Omit
  Sp._clearSheetsForTest();
  assert.strictEqual(Sp.isNpcReady(samples[4]), false, 'Unloaded sheets must report not ready (seamless fallback)');

  const recCtx = canvas._ctx;
  const n = new Sim.NPC(1, 'Alden', 65, 60, '#38bdf8', { world });
  n.x = 65; n.y = 60; n.rx = 65; n.ry = 60;
  n.calling = 'Alchemist'; n.geniusRole = 'Alchemist';
  n.alive = true;
  n.isSleeping = false; n.inPillory = false; n.isOffMap = false; n.inLodging = false;
  n.bloodiedTimer = 0; n._crateDisguise = false; n.isPresidingOnDais = false;
  n.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 };
  n.tool = 'none'; n.convoFrames = 0; n.hitFlash = 0; n.eurekaBadgeTicks = 0;
  App.npcs = [n];
  world.npcs = [n];

  // Unloaded fallback
  recCtx.reset();
  R.draw(1 / 60);
  assert.strictEqual(recCtx.drawImages.filter(d => d.img && d.img._msLayer).length, 0, 'Unloaded sheets must fall back to procedural pawns');

  // Inject mock ready sheets across all 4 pages
  Sp._injectMockSheetsForTest((layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }));
  assert.strictEqual(Sp.isNpcReady(n), true);

  // Alchemist stationary idle facing down (full 64x64 cell at row 0, col 0; layers 0bas, 1out, 3fac, 4har[, 5hat])
  n.x = 65; n.y = 60; n.rx = 65; n.ry = 60; n.facing = 0; n.facingY = 0; n._fishCastX = -1; n._fishCastY = -1; n.action = 'Idle';
  recCtx.reset();
  R.draw(1 / 60);
  let layers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(layers.length >= 4 && layers.length <= 5, 'Alchemist must blit 4 or 5 layers (0bas, 1out_alch, 3fac_gogl, 4har[, 5hat_pnty]), got ' + layers.length);
  assert.strictEqual(layers[0].img._msLayer, 'p1_0bas', 'Layer 0 must be p1_0bas');
  assert.strictEqual(layers[1].img._msLayer, 'p1_1out_alch', 'Layer 1 must be p1_1out_alch');
  assert.strictEqual(layers[2].img._msLayer, 'p1_3fac_gogl', 'Layer 2 must be p1_3fac_gogl');
  assert.ok(layers[3].img._msLayer.startsWith('p1_4har_'), 'Layer 3 must be p1_4har_*');
  assert.strictEqual(layers[0].sw, 64, 'Full 64x64 cell width must be drawn');
  assert.strictEqual(layers[0].sh, 64, 'Full 64x64 cell height must be drawn');
  assert.strictEqual(layers[0].sy, 0, 'Idle down must use row 0');
  assert.strictEqual(layers[0].sx, 0, 'Idle must use col 0');
  for (const l of layers) assert.strictEqual(l.smoothing, false, 'Sprite blits must use imageSmoothingEnabled=false');
  const contactShadows = recCtx.ellipses.filter(e => e.kind === 'fill' && e.fillStyle === 'rgba(0, 0, 0, 0.34)');
  assert.ok(contactShadows.length >= 1, 'Expected soft dark elliptical contact shadow under sprite villager');

  // Verify Cultist exact cloak order (0bot -> 0bas -> 1out -> 2clo -> 5hat_hdpl; 4har omitted under hood-up!)
  const cultNpc = Object.assign(Object.create(n), { id: 7, calling: 'Villager', geniusRole: null, societyType: 'cult', action: 'Idle', _msResolved: false });
  App.npcs = [cultNpc];
  recCtx.reset();
  R.draw(1 / 60);
  layers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.deepStrictEqual(
    layers.map(l => l.img._msLayer),
    ['p1_0bot_lnpl', 'p1_0bas', 'p1_1out_fstr', 'p1_2clo_lnpl', 'p1_5hat_hdpl'],
    'Cultist hood-up must draw exact order 0bot->0bas->1out->2clo->5hat (hair omitted)'
  );
  App.npcs = [n];

  // 4-directional walking rows (down=4, up=5, right=6, left=7)
  const dirCases = [
    { dx: 0, dy: 0.5, expectedRow: 4, label: 'down' },
    { dx: 0, dy: -0.5, expectedRow: 5, label: 'up' },
    { dx: 0.5, dy: 0, expectedRow: 6, label: 'right' },
    { dx: -0.5, dy: 0, expectedRow: 7, label: 'left' }
  ];
  for (const dc of dirCases) {
    n.x = 65; n.y = 60;
    n.renderX = 65 - dc.dx; n.renderY = 60 - dc.dy;
    n.rx = n.renderX; n.ry = n.renderY;
    n.walkPhase = 3.2;
    recCtx.reset();
    R.draw(1 / 60);
    layers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
    assert.strictEqual(layers[0].sy, dc.expectedRow * 64, 'Walk ' + dc.label + ' must use row ' + dc.expectedRow);
    assert.strictEqual(layers[0].sx, 3 * 64, 'Walk phase 3.x must use col 3');
  }
  console.log('[PASS] Check 3: Full 64x64 stack (0bot->0bas->1out->2clo->3fac->4har->5hat), hood-up hair omit, 4-dir walk & fallback');

  // 4. Check 4: Live Settings Toggle + localStorage Persistence
  assert.strictEqual(UI.isSpriteVillagersEnabled(), true);
  UI.setSpriteVillagers(false);
  assert.strictEqual(App.spriteVillagers, false);
  assert.strictEqual(store['illmanor_sprite_villagers'], '0');
  assert.strictEqual(els['menu-sprite-villagers'].checked, false);
  assert.strictEqual(els['help-sprite-villagers'].checked, false);
  n.x = 65; n.y = 60; n.renderX = 65; n.renderY = 60; n.rx = 65; n.ry = 60; n.walkPhase = 0;
  recCtx.reset();
  R.draw(1 / 60);
  assert.strictEqual(recCtx.drawImages.filter(d => d.img && d.img._msLayer).length, 0, 'Toggle OFF must render procedural pawns');
  const restoredRings = recCtx.strokes.filter(s => s.rx >= 4.0 && s.rx <= 6.2 && s.ry >= 1.9 && s.ry <= 3.0 && Math.abs(s.x - (n.rx * 16 + 8)) < 2 && Math.abs(s.y - (n.ry * 16 + 12.2)) < 3);
  assert.ok(restoredRings.length >= 1, 'Toggle OFF must restore classic procedural pawn ring');
  UI.setSpriteVillagers(true);
  assert.strictEqual(App.spriteVillagers, true);
  assert.strictEqual(store['illmanor_sprite_villagers'], '1');
  assert.strictEqual(els['menu-sprite-villagers'].checked, true);
  assert.strictEqual(els['help-sprite-villagers'].checked, true);
  console.log('[PASS] Check 4: Sprite Villagers live toggle persists & syncs both checkboxes cleanly');

  // 5. Check 5: Flat Visual Fields, Save-Load Defaults & Scale Calibration
  const freshNpc = new Sim.NPC(99, 'Mira', 22, 33);
  assert.strictEqual(freshNpc.renderX, 22);
  assert.strictEqual(freshNpc.renderY, 33);
  assert.strictEqual(freshNpc.facing, 0);
  assert.strictEqual(freshNpc.walkPhase, 0);
  world.npcs = [freshNpc];
  const saved = Sim.Save.serialize(world, world.npcs, { camera: App.camera });
  delete saved.npcs[0].renderX;
  delete saved.npcs[0].renderY;
  delete saved.npcs[0].facing;
  delete saved.npcs[0].walkPhase;
  const loaded = Sim.Save.deserialize(saved);
  assert.strictEqual(loaded.npcs[0].renderX, 22);
  assert.strictEqual(loaded.npcs[0].renderY, 33);
  assert.strictEqual(loaded.npcs[0].facing, 0);
  assert.strictEqual(loaded.npcs[0].walkPhase, 0);
  const bodyRatio = (Sp.BODY_PX_H * Sp.ADULT_SCALE) / 16;
  assert.ok(bodyRatio >= 1.15 && bodyRatio <= 1.25, 'Adult sprite body ratio must be in [1.15, 1.25], got ' + bodyRatio.toFixed(3));
  console.log('[PASS] Check 5: Flat NPC visual fields, legacy save defaults & calibrated scale (' + bodyRatio.toFixed(2) + 'x tile height)');

  // 6. Check 6: Frame-Rate Independent Glide, Speed Scaling, Teleport Snap & Pause Freeze
  const g = new Sim.NPC(2, 'Gale', 60, 60);
  g.alive = true; g.isOffMap = false; g.inLodging = false; g.isSleeping = false; g.inPillory = false;
  g.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; g.tool = 'none';
  App.npcs = [g]; world.npcs = [g];
  App.simSpeed = 1;
  g.x = 62; g.y = 60; g.renderX = 60; g.renderY = 60; g.rx = 60; g.ry = 60; g.walkPhase = 0;
  R.draw(0.05);
  const step1x = g.renderX - 60;
  assert.ok(step1x > 0.1 && step1x < 0.8);
  assert.strictEqual(g.facing, 2);
  assert.ok(g.walkPhase > 0);
  g.x = 62; g.y = 60; g.renderX = 60; g.renderY = 60; g.rx = 60; g.ry = 60; g.walkPhase = 0;
  App.simSpeed = 2;
  R.draw(0.05);
  const step2x = g.renderX - 60;
  assert.ok(step2x > step1x * 1.5);
  const pX = g.renderX, pY = g.renderY, pW = g.walkPhase;
  App.simSpeed = 0;
  R.draw(0.05); R.draw(0.05);
  assert.strictEqual(g.renderX, pX);
  assert.strictEqual(g.renderY, pY);
  assert.strictEqual(g.walkPhase, pW);
  App.simSpeed = 1;
  g.x = 75; g.y = 60;
  R.draw(1 / 60);
  assert.strictEqual(g.renderX, 75);
  assert.strictEqual(g.walkPhase, 0);
  g.renderX = 74.995; g.renderY = 60;
  R.draw(1 / 60);
  assert.strictEqual(g.renderX, 75);
  console.log('[PASS] Check 6: Smooth dt-scaled glide, pause freeze, teleport & arrival snaps');

  // 7. Check 7: Zero-Alloc Y-Sorting by renderY
  const back = new Sim.NPC(3, 'Back', 64, 60);
  const front = new Sim.NPC(4, 'Front', 64, 61);
  back.renderX = 64; back.renderY = 60.2; back.rx = 64; back.ry = 60.2;
  front.renderX = 64; front.renderY = 60.8; front.rx = 64; front.ry = 60.8;
  back.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; back.tool = 'none';
  front.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; front.tool = 'none';
  App.npcs = [front, back];
  App.simSpeed = 0;
  recCtx.reset();
  R.draw(1 / 60);
  const baseDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer === 'p1_0bas');
  assert.strictEqual(baseDraws.length, 2);
  assert.ok(baseDraws[0].dy < baseDraws[1].dy);
  console.log('[PASS] Check 7: In-place Y-sorting draws smaller renderY behind larger renderY');

  // 8. Check 8: Real char_a_p4 Sleeping (NO rotate!), Downed (r4 c4, NO rotate!) & Dead Corpse (dimmed)
  const sleeper = new Sim.NPC(5, 'Soren', 65, 60);
  sleeper.calling = 'Alchemist'; sleeper.geniusRole = 'Alchemist';
  sleeper.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; sleeper.tool = 'none';
  sleeper.isSleeping = true; sleeper.action = 'Sleeping in bed';
  sleeper.x = 65; sleeper.y = 60; sleeper.renderX = 65; sleeper.renderY = 60; sleeper.rx = 65; sleeper.ry = 60;
  // Ensure hat is present by forcing a role with guaranteed hat (Hearth Priest: alch + mnpl + pnty)
  sleeper.calling = 'Hearth Priest'; sleeper.geniusRole = null;
  App.npcs = [sleeper]; world.npcs = [sleeper];

  recCtx.reset();
  R.draw(1 / 60);
  let spLayers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(spLayers[0].img._msLayer.startsWith('p4_'), 'Sleeping must use real char_a_p4 sheet, got ' + spLayers[0].img._msLayer);
  assert.ok(!spLayers.some(l => l.img._msLayer.includes('5hat')), 'Sleeping must omit 5hat');
  assert.strictEqual(spLayers[0].sx, 7 * 64, 'Real p4 sleep pose must use col 7');
  assert.ok([4 * 64, 6 * 64, 7 * 64].includes(spLayers[0].sy), 'Real p4 sleep pose must use row 4, 6, or 7');
  assert.strictEqual(recCtx.rotates.length, 0, 'Real p4 sleep pose must NOT call ctx.rotate()');
  assert.ok(recCtx.texts.some(tx => tx.t === 'z') && recCtx.texts.some(tx => tx.t === 'Z'), 'Sleeping sprite must draw floating zZz');
  assert.strictEqual(recCtx.getSaveDepth(), 0);

  // Downed / incapacitated -> real p4 r4 c4, keeps hat, NO rotate
  sleeper.isSleeping = false; sleeper.action = 'Idle';
  sleeper.incapacitatedUntil = (world.tickCount || 0) + 500;
  recCtx.reset();
  R.draw(1 / 60);
  spLayers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(spLayers[0].img._msLayer.startsWith('p4_'), 'Downed must use p4');
  assert.ok(spLayers.some(l => l.img._msLayer.includes('5hat')), 'Downed must keep 5hat');
  assert.strictEqual(spLayers[0].sy, 4 * 64, 'Real p4 downed pose must use row 4');
  assert.strictEqual(spLayers[0].sx, 4 * 64, 'Real p4 downed pose must use col 4');
  assert.strictEqual(recCtx.rotates.length, 0, 'Real p4 downed pose must NOT call ctx.rotate()');
  assert.strictEqual(recCtx.getSaveDepth(), 0);

  // Dead corpse -> real p4 r4 c4 dimmed, NO rotate
  sleeper.alive = false; sleeper.incapacitatedUntil = 0;
  world.crimeScenes = [{ victimId: sleeper.id, victimName: sleeper.name, x: 65, y: 60, bloodLevel: 0.8, isNaturalCorpse: false }];
  recCtx.reset();
  R.draw(1 / 60);
  spLayers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(spLayers[0].img._msLayer.startsWith('p4_'), 'Dead corpse must use p4');
  assert.strictEqual(spLayers[0].sy, 4 * 64, 'Corpse must use p4 row 4');
  assert.strictEqual(spLayers[0].sx, 4 * 64, 'Corpse must use p4 col 4');
  assert.ok(spLayers[0].alpha < 0.85, 'Dead corpse must be dimmed');
  assert.strictEqual(recCtx.rotates.length, 0, 'Real p4 corpse must NOT call ctx.rotate()');
  assert.strictEqual(recCtx.getSaveDepth(), 0);
  world.crimeScenes = [];
  console.log('[PASS] Check 8: Real char_a_p4 sleeping (hat off + zZz), downed (r4 c4, hat on) & corpse (dimmed) — ZERO ctx.rotate()');

  // 9. Check 9: State-Driven Job/Fishing/Sitting/Drinking/Smithing Animations + p1 Fallback When p2..p4 Unloaded
  const actor = new Sim.NPC(6, 'Kael', 65, 60);
  actor.alive = true; actor.isSleeping = false; actor.inPillory = false; actor.isOffMap = false; actor.inLodging = false;
  actor.x = 65; actor.y = 60; actor.renderX = 65; actor.renderY = 60; actor.rx = 65; actor.ry = 60;
  actor.facing = 2; actor.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; actor.tool = 'iron_axe';
  App.npcs = [actor]; world.npcs = [actor];
  App.simSpeed = 1; App.paused = false; App.frameCounter = 16;

  const animCases = [
    { act: 'Chopping oak timber', prefix: 'p2_', toolLayer: 'p2_6tla_' + Sp.TOOL_WOOD, label: 'chop' },
    { act: 'Quarrying stone outcrop', prefix: 'p2_', toolLayer: 'p2_6tla_' + Sp.TOOL_MINE, label: 'mine' },
    { act: 'Tending cultivated crop furrows', prefix: 'p2_', toolLayer: 'p2_6tla_' + Sp.TOOL_FARM, label: 'till' },
    { act: 'Harvesting golden crop plot!', prefix: 'p2_', toolLayer: null, label: 'harvest' },
    { act: 'Forging Iron Blade!', prefix: 'p4_', toolLayer: 'p4_6tla_' + Sp.TOOL_SMTH, label: 'smith' },
    { act: 'Drinking mead at the Tavern', prefix: 'p4_', toolLayer: 'p4_6tla_' + Sp.TOOL_SMTH, row: 3, label: 'drink' },
    { act: 'Resting on a park bench', prefix: 'p4_', toolLayer: null, row: 6, col: 3, label: 'sit_bench' },
    { act: 'Warming up by Tavern hearth', prefix: 'p4_', toolLayer: null, row: 6, col: 5, label: 'rest_hearth' }
  ];
  for (const ac of animCases) {
    actor._fishCastX = -1; actor._fishCastY = -1;
    actor.action = ac.act;
    recCtx.reset();
    R.draw(1 / 60);
    spLayers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
    assert.ok(spLayers[0].img._msLayer.startsWith(ac.prefix), ac.label + ' must use ' + ac.prefix + ', got ' + spLayers[0].img._msLayer);
    if (ac.toolLayer) {
      assert.ok(spLayers.some(l => l.img._msLayer === ac.toolLayer), ac.label + ' must composite ' + ac.toolLayer);
    }
    if (typeof ac.row === 'number') assert.strictEqual(spLayers[0].sy, ac.row * 64, ac.label + ' row mismatch');
    if (typeof ac.col === 'number') assert.strictEqual(spLayers[0].sx, ac.col * 64, ac.label + ' col mismatch');
  }

  // Fishing (p3 + 6tla_roda) across all 4 cast directions
  const fishDirs = [
    { fx: 65, fy: 62, validRows: [0], label: 'down' },
    { fx: 65, fy: 58, validRows: [3], label: 'up' },
    { fx: 67, fy: 60, validRows: [4, 5], label: 'right' },
    { fx: 63, fy: 60, validRows: [6, 7], label: 'left' }
  ];
  for (const fd of fishDirs) {
    actor.action = 'Angling by river';
    actor._fishCastX = fd.fx; actor._fishCastY = fd.fy;
    recCtx.reset();
    R.draw(1 / 60);
    spLayers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
    assert.ok(spLayers[0].img._msLayer.startsWith('p3_'), 'Fishing ' + fd.label + ' must use p3');
    assert.ok(spLayers.some(l => l.img._msLayer === 'p3_6tla_' + Sp.TOOL_RODA), 'Fishing must include 6tla_roda');
    assert.ok(fd.validRows.includes(spLayers[0].sy / 64), 'Fishing ' + fd.label + ' bad row ' + (spLayers[0].sy / 64));
  }

  // Clean fallback to p1 when p2..p4 haven't finished loading yet
  Sp._clearSheetsForTest();
  Sp._injectMockSheetsForTest(
    (layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }),
    { skipPages: [Sp.PAGE_P2, Sp.PAGE_P3, Sp.PAGE_P4] }
  );
  actor.action = 'Chopping oak timber';
  recCtx.reset();
  R.draw(1 / 60);
  spLayers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(spLayers.length > 0 && spLayers[0].img._msLayer.startsWith('p1_'), 'Unloaded p2 must fall back cleanly to p1 (never procedural blob)');
  // Prone fallback to rotated p1 when p4 unloaded
  actor.isSleeping = true; actor.action = 'Sleeping in bed';
  recCtx.reset();
  R.draw(1 / 60);
  spLayers = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(spLayers.length > 0 && spLayers[0].img._msLayer.startsWith('p1_'), 'Unloaded p4 sleep must fall back cleanly to p1');
  assert.ok(recCtx.rotates.some(a => Math.abs(a - Math.PI * 0.5) < 1e-6), 'p1 sleep fallback should rotate 90deg');

  // Re-inject all 4 pages for benchmark
  Sp._injectMockSheetsForTest((layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }));
  console.log('[PASS] Check 9: p2 work, p3 4-dir fishing, p4 smith/drink/sit/rest animations & clean p1 fallback when p2..p4 unloaded');

  // 10. Check 10: Performance Benchmark (120 frames with 40 animated sprite villagers)
  const crowd = [];
  for (let i = 0; i < 40; i++) {
    const clone = Object.create(n);
    clone.id = 100 + i;
    clone.alive = true;
    clone.isOffMap = false;
    clone.inLodging = false;
    clone.isSleeping = false;
    clone.inPillory = false;
    clone._crateDisguise = false;
    clone.x = 55 + (i % 10) * 2;
    clone.y = 50 + Math.floor(i / 10) * 2;
    clone.renderX = clone.x - 0.3;
    clone.renderY = clone.y;
    clone.rx = clone.renderX;
    clone.ry = clone.renderY;
    clone.facing = 2;
    clone.walkPhase = (i % 6);
    clone.action = (i % 3 === 0) ? 'Chopping oak timber' : ((i % 3 === 1) ? 'Resting on a park bench' : 'Idle');
    clone._fishCastX = -1; clone._fishCastY = -1;
    crowd.push(clone);
  }
  App.npcs = crowd;
  App.simSpeed = 1;
  App.spriteVillagers = true;
  for (let f = 0; f < 5; f++) R.draw(1 / 60);
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < 120; f++) {
    App.frameCounter++;
    for (let i = 0; i < 40; i++) { crowd[i].renderX = crowd[i].x - 0.25; crowd[i].rx = crowd[i].renderX; }
    R.draw(1 / 60);
  }
  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  const avgMs = elapsedMs / 120;
  assert.ok(avgMs < 7.0, 'Expected avg frame < 7.0 ms (>140 FPS), got ' + avgMs.toFixed(3) + ' ms');
  console.log('[PASS] Check 10: 120-frame / 40-sprite-villager benchmark avg=' + avgMs.toFixed(3) + ' ms/frame (~' + Math.round(1000 / avgMs) + ' FPS equivalent)');

  // 11. Check 11: Inspector Portrait, Chronicle Stage Actors (incl. silhouetteMode privacy) & Pillory Mana Seed routing
  const pCtx = makeRecordingCtx();
  const cultPortraitNpc = Object.assign(Object.create(n), {
    id: 7, calling: 'Villager', geniusRole: null, societyType: 'cult', alive: true, _msResolved: false
  });
  Sim.App = App;
  App.spriteVillagers = true;
  pCtx.reset();
  Sim.Appearances.drawPortrait(pCtx, 0, 0, 64, cultPortraitNpc, { world });
  const pLayers = pCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.deepStrictEqual(
    pLayers.map(d => d.img._msLayer),
    ['p1_0bot_lnpl', 'p1_0bas', 'p1_1out_fstr', 'p1_2clo_lnpl', 'p1_5hat_hdpl'],
    'Inspector portrait must draw exact cropped Mana Seed layer order (hair omitted under hood-up)'
  );
  assert.strictEqual(pLayers[0].sx, Sp.PORTRAIT_SRC_X);
  assert.strictEqual(pLayers[0].sy, Sp.PORTRAIT_SRC_Y);
  assert.strictEqual(pLayers[0].sw, Sp.PORTRAIT_SRC_W);
  assert.strictEqual(pLayers[0].sh, Sp.PORTRAIT_SRC_H);
  assert.ok(pLayers.every(d => d.smoothing === false), 'Portrait layers must disable image smoothing');
  assert.strictEqual(pCtx.getSaveDepth(), 0);

  // Toggle OFF -> portrait falls back cleanly to procedural (zero Mana Seed blits)
  App.spriteVillagers = false;
  pCtx.reset();
  Sim.Appearances.drawPortrait(pCtx, 0, 0, 64, cultPortraitNpc, { world });
  assert.strictEqual(pCtx.drawImages.filter(d => d.img && d.img._msLayer).length, 0, 'Toggle OFF portrait must fall back to procedural');
  App.spriteVillagers = true;

  // Stage figure uses Mana Seed sprite + preserves socket return + keeps silhouetteMode private
  const sCtx = makeRecordingCtx();
  const sock = Sim.StageRenderer.drawStageFigure(sCtx, 128, 120, 1, cultPortraitNpc, 'walk', { facing: 1, stepIdx: 2 });
  const sLayers = sCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(sLayers.length >= 4 && sLayers[0].img._msLayer === 'p1_0bot_lnpl', 'Stage figure must draw Mana Seed sprite stack');
  assert.strictEqual(sock.cx, 128);
  assert.strictEqual(sock.footY, 120);
  assert.strictEqual(sock.stepIdx, 2);
  assert.strictEqual(sCtx.getSaveDepth(), 0);

  sCtx.reset();
  Sim.StageRenderer.drawStageFigure(sCtx, 128, 120, 1, cultPortraitNpc, 'idle_guard', { facing: 1, silhouetteMode: true });
  assert.strictEqual(sCtx.drawImages.filter(d => d.img && d.img._msLayer).length, 0, 'silhouetteMode must keep killer identity hidden (no Mana Seed color layers)');

  // Pillory villager renders Mana Seed sprite behind oak yoke
  const pilNpc = Object.assign(Object.create(n), {
    id: 42, x: 65, y: 60, renderX: 65, renderY: 60, rx: 65, ry: 60,
    alive: true, isSleeping: false, isOffMap: false, inLodging: false, inPillory: true,
    calling: 'Villager', geniusRole: null, societyType: null, _msResolved: false
  });
  App.npcs = [pilNpc];
  recCtx.reset();
  R.draw(1 / 60);
  const pilBasDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer === 'p1_0bas');
  assert.ok(pilBasDraws.length >= 2, `Pillory villager must render lower-body & forward head Mana Seed passes (got ${pilBasDraws.length})`);
  assert.ok(!recCtx.saveDepth || recCtx.saveDepth === 0, 'Pillory render must keep save/restore stack balanced');
  console.log('[PASS] Check 11: Inspector portrait, Stage actors (+ silhouette privacy) & Pillory Mana Seed routing verified');

  // 12. Check 12: Comprehensive Elder Mana Seed Pipeline (all 7 hairstyles, calling & retired, 'Elder'/'elder', fallback & all poses)
  assert.ok(Sp.ELDER_SCALE > Sp.CHILD_SCALE && Sp.ELDER_SCALE < Sp.ADULT_SCALE, 'ELDER_SCALE must sit between CHILD_SCALE and ADULT_SCALE');

  // 12a: Verify silver/grey hair variant (0 or 9) & active calling outfits across all 7 hairstyles + both 'Elder' & 'elder'
  const elderCallings = ['Villager', 'Mason', 'Alchemist', 'Watchman', 'Tavernkeep'];
  const seenElderHair = new Set();
  for (let i = 0; i < 140; i++) {
    const eStage = (i & 1) === 0 ? 'Elder' : 'elder';
    const eCall = elderCallings[i % elderCallings.length];
    const tmpE = {
      id: 500 + i,
      lookBits: (((i & 1) << 21) | ((i & 0xF) << 6) | (i << 3)) >>> 0,
      calling: eCall,
      geniusRole: eCall === 'Alchemist' ? 'Alchemist' : null,
      getStage: () => eStage
    };
    Sp.resolveNpcSprites(tmpE, eStage, world);
    assert.strictEqual(tmpE._msStageKey, 'Elder', 'Stage must normalize to Elder for ' + eStage);
    assert.ok(tmpE._msHairVar === 0 || tmpE._msHairVar === 9, 'Elder hair variant must be 0 (v01) or 9 (v10), got ' + tmpE._msHairVar);
    assert.strictEqual(Number.isInteger(tmpE._msHairVar), true, 'Elder hair variant must be cached as flat integer');
    seenElderHair.add(tmpE._msHairStyle);
    if (eCall === 'Mason') assert.strictEqual(tmpE._msOutStyle, Sp.OUT_BKSM, 'Elder Mason must keep blacksmith/mason apron');
    if (eCall === 'Alchemist') assert.strictEqual(tmpE._msOutStyle, Sp.OUT_ALCH, 'Elder Alchemist must keep alchemist coat');
    if (eCall === 'Watchman') assert.strictEqual(tmpE._msOutStyle, Sp.OUT_FSTR, 'Elder Watchman must keep forester/watch tunic');
  }
  assert.strictEqual(seenElderHair.size, 7, 'All 7 hairstyles must be reachable for Elders, got ' + seenElderHair.size);

  // 12b: Resilient p1 fallback — ONLY core bob1/dap1 + 0bas + 1out ready; pack hair/cloaks/hats unloaded
  Sp._clearSheetsForTest();
  Sp._injectMockSheetsForTest((layer, idx, src) => {
    if (
      layer === 'p1_4har_bob2' || layer === 'p1_4har_flat' ||
      layer === 'p1_4har_fro1' || layer === 'p1_4har_pon1' ||
      layer === 'p1_4har_spk2' || layer.indexOf('p1_2clo_') === 0 ||
      layer.indexOf('p1_5hat_') === 0
    ) return null;
    return { _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src };
  }, { skipPages: [Sp.PAGE_P2, Sp.PAGE_P3, Sp.PAGE_P4] });

  let packHairElder = null;
  for (let i = 0; i < 60; i++) {
    const cand = Object.assign(Object.create(n), {
      id: 700 + i,
      lookBits: (((i & 1) << 21) | ((i & 0xF) << 6) | (i << 3)) >>> 0,
      calling: 'Villager',
      geniusRole: null,
      societyType: null,
      alive: true,
      isSleeping: false,
      inPillory: false,
      isOffMap: false,
      inLodging: false,
      x: 65, y: 60, renderX: 65, renderY: 60, rx: 65, ry: 60,
      facing: 2, walkPhase: 1, _msIsMoving: true,
      action: 'Idle',
      getStage: () => 'Elder',
      _msResolved: false
    });
    Sp.resolveNpcSprites(cand, 'Elder', world);
    if (cand._msHairStyle >= Sp.HAR_BOB2) { packHairElder = cand; break; }
  }
  assert.ok(packHairElder, 'Must locate an Elder with a Hairstyle Pack style');
  assert.strictEqual(Sp.isNpcReady(packHairElder), true, 'Elder with unloaded pack hair must stay Mana Seed ready via core fallback');
  App.spriteVillagers = true;
  App.npcs = [packHairElder];
  recCtx.reset();
  R.draw(1 / 60);
  const fbDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(fbDraws.some(d => d.img._msLayer === 'p1_0bas'), 'Elder fallback must draw Mana Seed base (no procedural blob)');
  assert.ok(fbDraws.some(d => d.img._msLayer === 'p1_4har_bob1' || d.img._msLayer === 'p1_4har_dap1'), 'Elder fallback must substitute core silver hair');

  // 12c: Full 4-page Elder rendering at ELDER_SCALE across walk, work, tavern sit, sleep, portrait & stage
  Sp._injectMockSheetsForTest((layer, idx, src) => ({ _msReady: true, _msFailed: false, _msLayer: layer, _msIdx: idx, _msSrc: src }));
  const elder = Object.assign(Object.create(n), {
    id: 801,
    lookBits: 0x00000091,
    calling: 'Mason',
    geniusRole: null,
    societyType: null,
    alive: true,
    isSleeping: false,
    inPillory: false,
    isOffMap: false,
    inLodging: false,
    x: 65, y: 60, renderX: 64.7, renderY: 60, rx: 64.7, ry: 60,
    facing: 2, walkPhase: 2, _msIsMoving: true,
    action: 'Idle',
    _fishCastX: -1, _fishCastY: -1,
    getStage: () => 'elder', // lowercase stage string check
    _msResolved: false
  });
  const expectedElderDw = 64 * Sp.ELDER_SCALE;
  App.npcs = [elder];

  // Walking (p1 rows 4..7)
  recCtx.reset();
  R.draw(1 / 60);
  let eDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(eDraws.length >= 3 && eDraws[0].img._msLayer === 'p1_0bas', 'Elder walk must draw p1 Mana Seed stack');
  assert.ok(eDraws[0].sy >= 4 * 64 && eDraws[0].sy <= 7 * 64, 'Elder walk must use p1 walk row');
  assert.ok(Math.abs(eDraws[0].dw - expectedElderDw) < 0.01, 'Elder walk must use ELDER_SCALE');
  assert.ok(eDraws.some(d => d.img._msLayer.indexOf('p1_4har_') === 0 && (d.img._msIdx === 0 || d.img._msIdx === 9)), 'Elder walk must draw silver/grey hair');

  // Working / chopping (p2) — settled past 0.16s arrival gate
  elder.renderX = elder.x; elder.rx = elder.x; elder._msIsMoving = false;
  elder.stillTime = 0.25; elder._targetX = -1; elder._targetY = -1;
  elder.action = 'Chopping oak timber';
  recCtx.reset();
  R.draw(1 / 60);
  eDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(eDraws.some(d => d.img._msLayer === 'p2_0bas'), 'Elder working must draw p2 Mana Seed work sheet');
  assert.ok(Math.abs(eDraws[0].dw - expectedElderDw) < 0.01, 'Elder work must use ELDER_SCALE');

  // Tavern sitting (p4 col 3)
  elder.action = 'Sheltering at the Mead Hall';
  recCtx.reset();
  R.draw(1 / 60);
  eDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(eDraws.some(d => d.img._msLayer === 'p4_0bas' && d.sx === 3 * 64), 'Elder tavern sitting must draw p4 col 3');
  assert.ok(Math.abs(eDraws[0].dw - expectedElderDw) < 0.01, 'Elder tavern sit must use ELDER_SCALE');

  // Sleeping (p4 col 7, hat omitted, silver hair preserved)
  elder.isSleeping = true;
  elder.action = 'Napping by the hearth';
  elder._msHatStyle = Sp.HAT_PFHT;
  elder._msHatVar = 0;
  recCtx.reset();
  R.draw(1 / 60);
  eDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(eDraws.some(d => d.img._msLayer === 'p4_0bas' && d.sx === 7 * 64), 'Elder sleeping must draw p4 col 7');
  assert.ok(!eDraws.some(d => d.img._msLayer.indexOf('p4_5hat_') === 0), 'Elder sleeping must omit hat');
  assert.ok(eDraws.some(d => d.img._msLayer.indexOf('p4_4har_') === 0 && (d.img._msIdx === 0 || d.img._msIdx === 9)), 'Elder sleeping must preserve silver/grey hair');
  assert.ok(Math.abs(eDraws[0].dw - expectedElderDw) < 0.01, 'Elder sleep must use ELDER_SCALE');

  // Inspector portrait & Stage figure for Elder
  pCtx.reset();
  Sim.Appearances.drawPortrait(pCtx, 0, 0, 64, elder, { world });
  const epDraws = pCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(epDraws.some(d => d.img._msLayer === 'p1_0bas'), 'Elder Inspector portrait must draw Mana Seed sprite');
  assert.ok(epDraws.some(d => d.img._msLayer.indexOf('p1_4har_') === 0 && (d.img._msIdx === 0 || d.img._msIdx === 9)), 'Elder Inspector portrait must draw silver/grey hair');

  sCtx.reset();
  Sim.StageRenderer.drawStageFigure(sCtx, 128, 120, 1, elder, 'idle_guard', { facing: 1 });
  const esDraws = sCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(esDraws.some(d => d.img._msLayer === 'p1_0bas'), 'Elder Stage actor must draw Mana Seed sprite');
  assert.ok(esDraws.some(d => d.img._msLayer.indexOf('p1_4har_') === 0 && (d.img._msIdx === 0 || d.img._msIdx === 9)), 'Elder Stage actor must draw silver/grey hair');
  assert.ok(Math.abs(esDraws[0].dw - 64 * 1.01) < 0.01, 'Elder Stage actor must use 1.01 Elder scale');
  console.log('[PASS] Check 12: Elder Mana Seed pipeline (7 hairstyles, silver hair, resilient p1 fallback, walk/work/sit/sleep/portrait/stage) verified');

  // 13. Check 13: Anti-Flash Walk Handoff (stillTime >= 0.16s + arrival) & Facing-Direction Hysteresis
  const wkr = new Sim.NPC(901, 'Bram', 60, 60);
  wkr.alive = true; wkr.isSleeping = false; wkr.inPillory = false; wkr.isOffMap = false; wkr.inLodging = false;
  wkr.x = 60; wkr.y = 60; wkr.renderX = 60; wkr.renderY = 60; wkr.rx = 60; wkr.ry = 60;
  wkr._visPrevX = 60; wkr._visPrevY = 60; wkr.facing = 2; wkr.stillTime = 0.25; wkr.dirHoldTimer = 0;
  wkr.inventory = { wood: 0, stone: 0, rations: 0, berries: 0 }; wkr.tool = 'iron_axe';
  wkr._fishCastX = -1; wkr._fishCastY = -1;
  wkr._targetX = 68; wkr._targetY = 60; wkr._lastStepMode = 'adjacent';
  App.npcs = [wkr]; world.npcs = [wkr];
  App.simSpeed = 1; App.paused = false;

  // 13a: Step x: 60->61 and glide to arrival — must NOT flash p2/p3/p4 during tile handoff (stillTime < 0.16s)
  for (const jobAct of ['Chopping oak timber', 'Quarrying stone outcrop', 'Building cottage', 'Angling by river']) {
    wkr.action = jobAct;
    wkr.x = 60; wkr.y = 60; wkr.renderX = 60; wkr.renderY = 60; wkr._visPrevX = 60; wkr._visPrevY = 60;
    wkr.stillTime = 0.25; wkr.walkPhase = 2;
    wkr._targetX = -1; wkr._targetY = -1;
    wkr.x = 61;
    // First frame sets stillTime=0 and glides; force sub-tile handoff arrival with stillTime=0.05
    recCtx.reset();
    R.draw(0.05);
    wkr.renderX = 61; wkr.rx = 61; wkr._msIsMoving = false; wkr.stillTime = 0.05;
    recCtx.reset();
    R.draw(0.016);
    const handoffDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
    assert.ok(handoffDraws.length > 0 && handoffDraws[0].img._msLayer.startsWith('p1_'), jobAct + ' must stay on p1 walk during handoff (stillTime<0.16)');
    assert.ok(handoffDraws[0].sy >= 4 * 64 && handoffDraws[0].sy <= 7 * 64, jobAct + ' handoff must use walk row 4..7');
  }

  // 13b: Even with stillTime >= 0.16, active distant path target prevents work-animation flash
  wkr.x = 61; wkr.y = 60; wkr.renderX = 61; wkr.renderY = 60; wkr._visPrevX = 61; wkr._visPrevY = 60;
  wkr.stillTime = 0.5; wkr.action = 'Chopping oak timber';
  wkr._targetX = 68; wkr._targetY = 60; wkr._lastStepMode = 'adjacent';
  recCtx.reset();
  R.draw(0.016);
  let aDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(aDraws[0].img._msLayer.startsWith('p1_'), 'Distant active walk target must keep villager in p1 walk cycle');

  // 13c: Once arrived adjacent to tree (62,60) AND stillTime >= 0.16s, play p2 chopping & face East (2)
  wkr._targetX = 62; wkr._targetY = 60; wkr._lastStepMode = 'adjacent';
  wkr.stillTime = 0.0; wkr.facing = 0;
  for (let f = 0; f < 4; f++) R.draw(0.05);
  recCtx.reset();
  R.draw(0.016);
  aDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
  assert.ok(aDraws[0].img._msLayer.startsWith('p2_'), 'Arrived & settled villager must play p2 chop animation');
  assert.ok(aDraws.some(d => d.img._msLayer === 'p2_6tla_' + Sp.TOOL_WOOD), 'Arrived chop must composite wood axe');
  assert.strictEqual(wkr.facing, 2, 'Arrived villager must face adjacent work node (East=2)');

  // 13d: Staircase 90-deg hysteresis holds East across E -> S within 0.05s, but 180-deg W reverses immediately
  wkr._targetX = -1; wkr._targetY = -1;
  wkr.x = 60; wkr.y = 60; wkr.renderX = 60; wkr.renderY = 60; wkr._visPrevX = 60; wkr._visPrevY = 60;
  wkr.facing = 0; wkr.dirHoldTimer = 0; wkr.stillTime = 0.25;
  wkr.x = 61; R.draw(0.05); // step E -> sets facing=2, dirHoldTimer=0.15
  assert.strictEqual(wkr.facing, 2, 'Step E must face right (2)');
  wkr.y = 61; R.draw(0.05); // step S within 0.15s -> 90-deg staircase hold!
  assert.strictEqual(wkr.facing, 2, 'Staircase E->S within dirHoldTimer must hold right (2)');
  wkr.x = 60; R.draw(0.05); // 180-deg W reversal -> immediate flip!
  assert.strictEqual(wkr.facing, 3, '180-deg E->W reversal must flip immediately to left (3)');

  // 13e: No arrival snap-back jitter from stale facingY = -1
  wkr.x = 60; wkr.y = 60; wkr.renderX = 60; wkr.renderY = 60; wkr._visPrevX = 60; wkr._visPrevY = 60;
  wkr.facing = 2; wkr.facingY = -1; wkr.stillTime = 0.25; wkr.convoFrames = 0; wkr.isPresidingOnDais = false;
  wkr.x = 61; R.draw(0.05);
  wkr.renderX = 61; wkr.rx = 61; wkr._visPrevX = 61; wkr.stillTime = 0.25;
  R.draw(0.05);
  assert.strictEqual(wkr.facing, 2, 'Stopping after walking East with stale facingY=-1 must NOT snap to up (1)');
  console.log('[PASS] Check 13: Anti-flash walk handoff (stillTime/target), arrival work transition & facing hysteresis verified');

  // 14. Check 14: Codex Wardrobe Recipes (50/50), Lazy Offscreen Tint Cache, hair:'none', Default Skin & Pixel Accents
  assert.ok(Sim.CODEX_WARDROBE && typeof Sim.drawCodexAccent === 'function', 'Sim.CODEX_WARDROBE & Sim.drawCodexAccent must load');
  const guestIds = (Sim.SPECIAL_GUESTS || []).map(g => g.id);
  assert.strictEqual(guestIds.length, 50, 'Expected 50 SPECIAL_GUESTS');
  for (const gid of guestIds) {
    assert.ok(Sim.CODEX_WARDROBE[gid], 'Missing CODEX_WARDROBE recipe for ' + gid);
  }
  const skinOmitted = ['tosark', 'thomas_quizzle', 'ivy_nox', 'gwyneth_sindere', 'cooper_sky'];
  const hairNone = ['tosark', 'wilt_blanco', 'gent_a_forth_vii', 'cooper_sky'];

  // Verify zero startup pre-baking of tinted canvases
  const tStart = Sp.getTintCacheStats().created;
  assert.strictEqual(tStart, 0, 'Tint cache must stay empty until a Codex guest actually renders (got ' + tStart + ')');

  // Resolve & check all 5 skin-omitted entries default to _msSkin === 1
  for (const gid of skinOmitted) {
    const gNpc = Object.assign(Object.create(n), {
      id: 950, specialGuestId: gid, calling: 'Villager', geniusRole: null, societyType: null,
      alive: true, isSleeping: false, inPillory: false, isOffMap: false, inLodging: false,
      x: 65, y: 60, renderX: 65, renderY: 60, rx: 65, ry: 60, _visPrevX: 65, _visPrevY: 60,
      facing: 0, stillTime: 0.25, action: 'Idle', _msResolved: false
    });
    Sp.resolveNpcSprites(gNpc, 'Adult', world);
    assert.strictEqual(gNpc._msSkin, 1, gid + ' omitting skin must default to _msSkin=1');
    assert.ok(gNpc._msSkinTint, gid + ' should have skinTint');
    assert.strictEqual(Sp.isNpcReady(gNpc), true, gid + ' must report ready');
  }

  // Verify hair:'none' omits 4har while remaining ready
  for (const gid of hairNone) {
    const gNpc = Object.assign(Object.create(n), {
      id: 951, specialGuestId: gid, calling: 'Villager', geniusRole: null, societyType: null,
      alive: true, isSleeping: false, inPillory: false, isOffMap: false, inLodging: false,
      x: 65, y: 60, renderX: 65, renderY: 60, rx: 65, ry: 60, _visPrevX: 65, _visPrevY: 60,
      facing: 0, stillTime: 0.25, action: 'Idle', _msResolved: false
    });
    App.npcs = [gNpc];
    recCtx.reset();
    R.draw(1 / 60);
    const gDraws = recCtx.drawImages.filter(d => d.img && d.img._msLayer);
    assert.ok(gDraws.some(d => d.img._msLayer === 'p1_0bas'), gid + ' must draw p1_0bas');
    assert.ok(!gDraws.some(d => d.img._msLayer.indexOf('p1_4har_') === 0), gid + ' with hair:"none" must omit 4har');
  }

  // Verify lazy tint cache creates on first draw & performs ZERO new allocations over 60 subsequent frames
  const tosark = Object.assign(Object.create(n), {
    id: 960, name: 'Tosark', specialGuestId: 'tosark', calling: 'Hunter', geniusRole: null, societyType: null,
    alive: true, isSleeping: false, inPillory: false, isOffMap: false, inLodging: false,
    x: 65, y: 60, renderX: 65, renderY: 60, rx: 65, ry: 60, _visPrevX: 65, _visPrevY: 60,
    facing: 0, stillTime: 0.25, action: 'Idle', _fishCastX: -1, _fishCastY: -1, _msResolved: false
  });
  App.npcs = [tosark];
  App.simSpeed = 1; App.paused = false;
  recCtx.reset();
  R.draw(1 / 60);
  const tAfterFirst = Sp.getTintCacheStats().created;
  assert.ok(tAfterFirst > 0, 'First Codex draw must lazily create tinted offscreen sheets');
  for (let f = 0; f < 60; f++) {
    App.frameCounter++;
    R.draw(1 / 60);
  }
  assert.strictEqual(Sp.getTintCacheStats().created, tAfterFirst, 'Subsequent 60 frames must allocate ZERO new tinted canvases');

  // Verify tinted skin + outfit layers drawn on Tosark + portrait & Stage snapshot parity + sleeping suppresses upright accent
  recCtx.reset();
  R.draw(1 / 60);
  const tDraws = recCtx.drawImages.filter(d => d.img && d.img._msTint);
  assert.ok(tDraws.some(d => d.img._msTint === '#e2e4e8'), 'Tosark skinTint #e2e4e8 must be applied');
  assert.ok(tDraws.some(d => d.img._msTint === '#5c3b28'), 'Tosark outfitTint #5c3b28 must be applied');

  // Accent rendering across all 29 unique accents (both down and up directions) without error
  const accCtx = makeRecordingCtx();
  const seenAcc = new Set();
  for (const gid of guestIds) {
    const r = Sim.CODEX_WARDROBE[gid];
    if (r.accent && !seenAcc.has(r.accent)) {
      seenAcc.add(r.accent);
      Sim.drawCodexAccent(accCtx, r.accent, 0, 0, 0, 0);
      Sim.drawCodexAccent(accCtx, r.accent, 0, 0, 1, 0);
    }
  }
  assert.strictEqual(seenAcc.size, 29, 'Expected all 29 distinct Codex accents tested');

  // Portrait & Stage snapshot carry specialGuestId & render tinted Codex layers
  const snapT = Sim.Appearances.captureSnapshot(tosark, { world });
  assert.strictEqual(snapT.specialGuestId, 'tosark', 'captureSnapshot must preserve specialGuestId');
  pCtx.reset();
  Sim.Appearances.drawPortrait(pCtx, 0, 0, 64, tosark, { world });
  assert.ok(pCtx.drawImages.some(d => d.img && d.img._msTint === '#e2e4e8'), 'Inspector portrait must use Codex skinTint');
  sCtx.reset();
  Sim.StageRenderer.drawStageFigure(sCtx, 128, 120, 1, snapT, 'idle_guard', { facing: 1 });
  assert.ok(sCtx.drawImages.some(d => d.img && d.img._msTint === '#e2e4e8'), 'Stage figure must use Codex skinTint');

  // Ensure sleeping/facing-north do not throw and sleeping skips upright accent path
  tosark.isSleeping = true;
  tosark.action = 'Sleeping in bed';
  recCtx.reset();
  R.draw(1 / 60);
  assert.ok(recCtx.drawImages.some(d => d.img && d.img._msLayer === 'p4_0bas'), 'Sleeping Codex guest must use p4 sheet');
  console.log('[PASS] Check 14: 50/50 Codex wardrobe, lazy tint cache (0 per-frame allocs), hair:none, skin default & 29 accents verified');
}

run();
console.log('ALL MANA SEED SPRITE CHECKS PASSED');
