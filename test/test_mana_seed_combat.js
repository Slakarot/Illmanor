'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function readPngDims(filePath) {
  const b = fs.readFileSync(filePath);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function makeRecordingCtx() {
  const draws = [];
  const ops = [];
  let _comp = 'source-over';
  let saveDepth = 0;
  const ctx = {
    draws,
    ops,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    get saveDepth() { return saveDepth; },
    get globalCompositeOperation() { return _comp; },
    set globalCompositeOperation(v) { _comp = v; ops.push(v); },
    reset() { draws.length = 0; ops.length = 0; },
    fillRect() {},
    clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, ellipse() {}, rect() {}, clip() {},
    fill() {}, stroke() {},
    save() { saveDepth++; },
    restore() { saveDepth--; },
    setLineDash() {},
    translate() {}, rotate() {}, scale() {}, transform() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
      draws.push({ img, sx, sy, sw, sh, dx, dy, dw, dh });
    },
    fillText() {}, strokeRect() {}
  };
  return ctx;
}

function makeMockCanvas(w, h) {
  const c = makeRecordingCtx();
  return { width: w, height: h, _ctx: c, getContext() { return c; } };
}

function makeHarness(seed = 101, withImageMock = false) {
  const requestedUrls = [];
  let createCanvasCount = 0;
  const doc = {
    head: null,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => { createCanvasCount++; return makeMockCanvas(16, 16); },
    addEventListener: () => {}
  };
  const opts = {
    exclude: ['src/ui_tips.js', 'src/ui_tooltips.js', 'src/ui.js', 'src/main.js'],
    document: doc
  };
  const simCtx = createSimContext(seed, opts);
  if (withImageMock) {
    simCtx.ctx.Image = class MockImage {
      constructor() { this.width = 512; this.height = 512; this.naturalWidth = 512; this.naturalHeight = 512; this.complete = true; }
      set src(v) {
        this._src = v;
        requestedUrls.push(v);
      }
      get src() { return this._src; }
    };
  }
  const { Sim } = simCtx;
  const world = Sim.withSeededRandom(`ms-combat-${seed}`, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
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
    ATLAS_ROW: { GRASS: 0, DIRT: 1, WATER: 2, ASH: 3, WOOD_WALL: 4, STONE_WALL: 5, HARDWOOD_WALL: 6, ASHLAR_WALL: 7, WOOD_FLOOR: 8, STONE_FLOOR: 9, INDOOR_PLANKS: 10, INDOOR_STONE: 11, PROPS: 12 },
    PROP_COL: { WOOD_BRIDGE: 0, WOOD_BRIDGE_H: 0, STONE_BRIDGE: 0, STONE_BRIDGE_H: 0, STONE_BRAZIER: 1, TORCH_POST: 2, MEMORIAL: 3 },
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
    spriteVillagers: true,
    spriteEnvironment: true,
    spriteBuildings: true,
    tileTooltipEl: null,
    reconcileTrackedNpcDeaths: () => {}
  };
  const R = Sim.initRenderer(App);
  return { Sim, App, R, world, canvas, requestedUrls, getCreateCanvasCount: () => createCanvasCount, resetCanvasCount: () => { createCanvasCount = 0; } };
}

function makeNpc(Sim, id, name, x, y, calling, opts = {}) {
  const n = new Sim.NPC(id, name, x, y);
  n.calling = calling || 'Villager';
  n.alive = true;
  n.isSleeping = false;
  n.inPillory = false;
  n.isOffMap = false;
  n.inLodging = false;
  n.renderX = x;
  n.renderY = y;
  n.rx = x;
  n.ry = y;
  n._visPrevX = x;
  n._visPrevY = y;
  n.facing = opts.facing || 0;
  n.stillTime = opts.stillTime !== undefined ? opts.stillTime : 0.5;
  n.walkPhase = opts.walkPhase || 0;
  n._msIsMoving = Boolean(opts.isMoving);
  n.action = opts.action || 'Idle';
  n.tool = opts.tool || 'none';
  n.hitFlash = opts.hitFlash || 0;
  n.combatTargetId = opts.combatTargetId || 0;
  n.isTavernBrawl = Boolean(opts.isTavernBrawl);
  n.isNonLethalBrawl = Boolean(opts.isNonLethalBrawl);
  n.inArenaBoutId = opts.inArenaBoutId || 0;
  n.entMode = opts.entMode || '';
  n._huntTargetId = opts._huntTargetId || 0;
  n.specialGuestId = opts.specialGuestId || null;
  n.facingX = opts.facingX || 0;
  n.facingY = opts.facingY || 0;
  n._msResolved = false;
  return n;
}

function injectAll(Sp) {
  const mk = (layer, idx, src) => ({
    _msReady: true, _msLayer: layer, _msIdx: idx, _msSrc: src,
    complete: true, naturalWidth: 512, naturalHeight: 512, width: 512, height: 512
  });
  Sp._injectMockSheetsForTest(mk);
  Sp._injectMockCombatSheetsForTest(mk);
}

function run() {
  verifyAllScriptsParse();

  // Check 1: All 543 COMBAT_MANIFEST PNGs exist & are 512x512 + 38x ?v=404 in index.html
  {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const vCount = (html.match(/\?v=404\b/g) || []).length;
    assert.strictEqual(vCount, 38, `Expected 38 ?v=404 tags in index.html, got ${vCount}`);

    const { Sim } = makeHarness(101);
    const Sp = Sim.Sprites;
    assert.strictEqual(Sp.COMBAT_MANIFEST.length, 543, `Expected 543 combat sheets, got ${Sp.COMBAT_MANIFEST.length}`);
    const seen = new Set();
    for (const rel of Sp.COMBAT_MANIFEST) {
      assert.ok(!seen.has(rel), `Duplicate combat manifest path: ${rel}`);
      seen.add(rel);
      const full = path.join(ROOT, rel);
      assert.ok(fs.existsSync(full), `Missing combat PNG: ${rel}`);
      const d = readPngDims(full);
      assert.strictEqual(d.w, 512, `Expected 512w for ${rel}`);
      assert.strictEqual(d.h, 512, `Expected 512h for ${rel}`);
    }
    assert.strictEqual(Sp.getCombatLoadStats().requested, 0, 'Startup must request ZERO combat sheets');
    console.log('[PASS] Check 1: All 543 COMBAT_MANIFEST PNGs verified (512x512, 0 404s) & 38x ?v=404');
  }

  // Check 2: Lazy loading — unarmed villager requests 0 combat sheets; armed patrol requests only needed sheets
  {
    const { Sim, App, R, requestedUrls } = makeHarness(202, true);
    const Sp = Sim.Sprites;
    Sp._injectMockSheetsForTest((layer, idx, src) => ({
      _msReady: true, _msLayer: layer, _msIdx: idx, _msSrc: src,
      complete: true, naturalWidth: 512, naturalHeight: 512, width: 512, height: 512
    }));

    const unarmed = makeNpc(Sim, 1, 'Bram', 40, 30, 'Villager', { action: 'Idle' });
    App.npcs = [unarmed];
    R.draw(1 / 60);
    assert.strictEqual(Sp.getCombatLoadStats().requested, 0, 'Unarmed villager must request 0 combat sheets');

    const guard = makeNpc(Sim, 2, 'Alden', 42, 30, 'Watchman', { action: 'Patrolling village streets' });
    App.npcs = [unarmed, guard];
    R.draw(1 / 60);
    const reqAfterGuard = Sp.getCombatLoadStats().requested;
    assert.ok(reqAfterGuard > 0 && reqAfterGuard <= 6, `Guard patrol should lazily request only 1 base+out+hair+hat+weap (got ${reqAfterGuard})`);
    assert.ok(requestedUrls.some(u => u.includes('pPOL2')), 'Guard patrol must lazily load pPOL2');
    console.log(`[PASS] Check 2: Lazy loading verified (0 for unarmed, ${reqAfterGuard} for patrolling Watchman)`);
  }

  // Check 3: Hunter bow & quiver (pBOW2 stalk/patrol + pBOW3 shoot-straight during hunt & archery butt)
  {
    const { Sim, App, R, canvas } = makeHarness(303);
    const Sp = Sim.Sprites;
    injectAll(Sp);

    // Archery practice -> pBOW3 row 4+1 (facing UP = 5*64 = 320), bo* + qv01
    const archer = makeNpc(Sim, 3, 'Rowan', 40, 30, 'Hunter', { entMode: 'archery', action: 'Practicing archery' });
    App.npcs = [archer];
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.startsWith('pBOW3_6tla_bo0') && d.sy === 5 * 64), 'Archery practice must draw pBOW3 bow facing UP (row 5)');
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'pBOW3_7tlb_qv01'), 'Archery practice must draw quiver qv01');

    // Wildlife hunt moving -> pBOW2 stalk; stationary -> pBOW3 shoot
    const hunterStalk = makeNpc(Sim, 4, 'Gareth', 42, 30, 'Hunter', { _huntTargetId: 99, action: 'Hunting wild deer', isMoving: true, stillTime: 0.05 });
    App.npcs = [hunterStalk];
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.startsWith('pBOW2_6tla_bo0')), 'Stalking hunter must draw pBOW2');

    const hunterShoot = makeNpc(Sim, 5, 'Gareth', 42, 30, 'Hunter', { _huntTargetId: 99, action: 'Hunting wild deer', stillTime: 0.5 });
    App.npcs = [hunterShoot];
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.startsWith('pBOW3_6tla_bo0')), 'Stationary hunter must shoot pBOW3');
    console.log('[PASS] Check 3: Hunter bow & quiver (pBOW2 stalk, pBOW3 shoot straight + UP archery butt)');
  }

  // Check 4: Watch Captain (pONE sw01 + sh02) & Watchmen (pPOL hb01/sp01/sp02) on patrol, attack & hurt
  {
    const { Sim, App, R, world, canvas } = makeHarness(404);
    const Sp = Sim.Sprites;
    injectAll(Sp);
    world.sectorManagers = { security: 10 };

    const capt = makeNpc(Sim, 10, 'Captain Vane', 40, 30, 'Watchman', { action: 'Patrolling village streets' });
    const guard = makeNpc(Sim, 12, 'Hal', 42, 30, 'Watchman', { action: 'Patrolling village streets' });
    App.npcs = [capt, guard];
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'pONE2_6tla_sw01'), 'Watch Captain patrol must carry sw01 sword');
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'pONE2_7tlb_sh02'), 'Watch Captain patrol must carry sh02 shield');
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'pPOL2_6tla_hb01'), 'Even Watchman patrol must carry hb01 halberd');

    // Combat swing (pONE3 / pPOL3) and hurt frame (pPOL1 c5)
    capt.combatTargetId = 12;
    capt.action = 'Fighting Hal!';
    guard.hitFlash = 5;
    guard.combatTargetId = 10;
    guard.action = 'Fighting Captain Vane!';
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'pONE3_6tla_sw01'), 'Watch Captain in combat must swing pONE3 sw01');
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'pPOL1_6tla_hb01' && d.sx === 5 * 64), 'Hit Watchman must render pPOL1 hurt frame (col 5)');
    console.log('[PASS] Check 4: Watch Captain (sw01+sh02) & Watchman (hb01) patrol, combat swing & hurt frame verified');
  }

  // Check 5: Arena duels (pONE3 armed), Sparring Dummy (pONE3), Tavern fistfight (unarmed pONE3)
  {
    const { Sim, App, R, canvas } = makeHarness(505);
    const Sp = Sim.Sprites;
    injectAll(Sp);

    const duelist = makeNpc(Sim, 1, 'Darian', 40, 30, 'Villager', { inArenaBoutId: 7, action: 'Fighting in Arena bout vs Fenn', tool: 'iron_blade' });
    const sparrer = makeNpc(Sim, 2, 'Tamsin', 42, 30, 'Villager', { entMode: 'sparring', action: 'Sparring with training dummy', tool: 'iron_axe' });
    const brawler = makeNpc(Sim, 3, 'Fenn', 44, 30, 'Villager', { isTavernBrawl: true, combatTargetId: 1, action: 'Bar brawl with Darian!' });
    App.npcs = [duelist, sparrer, brawler];
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'pONE3_6tla_sw01'), 'Arena duelist must swing pONE3 sw01');
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'pONE3_6tla_ax01'), 'Sparring dummy villager must swing pONE3 ax01');
    // Tavern brawler renders pONE3_0bas with NO weapon/shield layers drawn for that NPC
    const brawlerBaseDraws = canvas._ctx.draws.filter(d => d.img && d.img._msLayer === 'pONE3_0bas');
    assert.strictEqual(brawlerBaseDraws.length, 3, 'All 3 pONE3 combatants must draw body');
    const mcDraws = canvas._ctx.draws.filter(d => d.img && d.img._msLayer === 'pONE3_6tla_mc01');
    assert.strictEqual(mcDraws.length, 0, 'Unarmed tavern brawler must NOT draw mace weapon');
    console.log('[PASS] Check 5: Arena duel (sw01), Sparring dummy (ax01) & unarmed Tavern fistfight verified');
  }

  // Check 6: Non-combat outfit & Codex character fallbacks + clean return to p1 + unloaded fallback
  {
    const { Sim, App, R, canvas } = makeHarness(606);
    const Sp = Sim.Sprites;
    Sp._clearTintCacheForTest();
    injectAll(Sp);

    assert.strictEqual(Sp.mapCombatOutStyle(Sp.OUT_ALCH), 0, 'Alchemist must fall back to fstr (0)');
    assert.strictEqual(Sp.mapCombatOutStyle(Sp.OUT_BKSM), 0, 'Blacksmith must fall back to fstr (0)');
    assert.strictEqual(Sp.mapCombatOutStyle(Sp.OUT_ANGL), 0, 'Angler must fall back to fstr (0)');
    assert.strictEqual(Sp.mapCombatOutStyle(Sp.OUT_PFDR), 1, 'Peasant Dress must fall back to pfpn (1)');
    assert.strictEqual(Sp.mapCombatHairStyle(Sp.HAR_PON1), 0, 'Ponytail must fall back to bob1 (0)');
    assert.strictEqual(Sp.mapCombatHairStyle(Sp.HAR_SPK2), 1, 'Spiky must fall back to dap1 (1)');

    const codex = makeNpc(Sim, 99, 'Tosark', 40, 30, 'Villager', { specialGuestId: 'tosark', combatTargetId: 1, action: 'Fighting enemy!', tool: 'iron_blade' });
    App.npcs = [codex];
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msTint === '#e2e4e8' && d.img._msLayer === 'pONE3_0bas'), 'Codex skinTint must stay intact on combat sheet');
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msTint === '#5c3b28' && d.img._msLayer === 'pONE3_1out_fstr'), 'Codex outfitTint must stay intact on fallback fstr combat outfit');

    // Return to Idle -> cleanly resumes char_a_p1
    codex.combatTargetId = 0;
    codex.action = 'Idle';
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'p1_0bas'), 'Ending combat must return cleanly to char_a_p1');
    assert.ok(!canvas._ctx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.startsWith('pONE')), 'Idle villager must not draw pONE sheet');

    // Unloaded combat sheets -> graceful char_a_p1 fallback (never invisible!)
    Sp._clearCombatSheetsForTest();
    codex.combatTargetId = 1;
    codex.action = 'Fighting enemy!';
    canvas._ctx.reset();
    R.draw(1 / 60);
    assert.ok(canvas._ctx.draws.some(d => d.img && d.img._msLayer === 'p1_0bas'), 'Unloaded combat sheet must fall back to char_a_p1');
    console.log('[PASS] Check 6: Non-combat/Codex outfit+tint fallbacks, clean p1 return & unloaded fallback verified');
  }

  // Check 7: 120-frame mixed combat village benchmark (tintCache flat <= 64, 0 allocs, < 7.6ms/frame)
  {
    const { Sim, App, R, world, canvas, resetCanvasCount, getCreateCanvasCount } = makeHarness(707);
    const Sp = Sim.Sprites;
    Sp._clearTintCacheForTest();
    injectAll(Sp);
    world.sectorManagers = { security: 10 };

    App.npcs = [
      makeNpc(Sim, 10, 'Captain', 40, 30, 'Watchman', { action: 'Patrolling village streets' }),
      makeNpc(Sim, 11, 'GuardA', 41, 30, 'Watchman', { combatTargetId: 13, action: 'Fighting GuardB!' }),
      makeNpc(Sim, 12, 'HunterA', 42, 30, 'Hunter', { _huntTargetId: 9, action: 'Hunting wild boar' }),
      makeNpc(Sim, 13, 'DuelistA', 43, 30, 'Villager', { inArenaBoutId: 1, action: 'Fighting in Arena bout vs B', tool: 'iron_blade' }),
      makeNpc(Sim, 14, 'Brawler', 44, 30, 'Villager', { isTavernBrawl: true, combatTargetId: 15, action: 'Bar brawl with Bob!' }),
      makeNpc(Sim, 15, 'Tosark', 45, 30, 'Villager', { specialGuestId: 'tosark', combatTargetId: 14, action: 'Fighting Brawler!', tool: 'iron_axe' }),
      makeNpc(Sim, 16, 'Archer', 46, 30, 'Hunter', { entMode: 'archery', action: 'Practicing archery' }),
      makeNpc(Sim, 17, 'Sparrer', 47, 30, 'Villager', { entMode: 'sparring', action: 'Sparring with training dummy' })
    ];
    // Warm up frame 1 (lazy tint cache populates once)
    R.draw(1 / 60);
    const warmAudit = Sim.perfAudit();
    resetCanvasCount();

    const t0 = performance.now();
    for (let f = 0; f < 120; f++) {
      App.frameCounter++;
      R.draw(1 / 60);
    }
    const avgMs = (performance.now() - t0) / 120;
    const endAudit = Sim.perfAudit();
    assert.strictEqual(getCreateCanvasCount(), 0, '120 mixed combat frames must allocate 0 canvases');
    assert.ok(endAudit.tintCache.size <= 64, `tintCache.size must stay <= 64, got ${endAudit.tintCache.size}`);
    assert.strictEqual(endAudit.tintCache.size, warmAudit.tintCache.size, 'tintCache.size must stay flat across 120 combat frames');
    assert.strictEqual(endAudit.tintCache.created, warmAudit.tintCache.created, 'Zero new tinted sheets during combat loop');
    assert.ok(avgMs < 7.6, `120-frame mixed combat avg must stay < 7.6ms (130+ FPS), got ${avgMs.toFixed(2)}ms`);
    assert.strictEqual(canvas._ctx.saveDepth, 0, 'Canvas save/restore stack must remain balanced');
    console.log(`[PASS] Check 7: 120-frame mixed combat bench avg=${avgMs.toFixed(2)} ms/frame (~${Math.round(1000 / Math.max(0.01, avgMs))} FPS), tintCache.size=${endAudit.tintCache.size}/64`);
  }

  // Check 8: Stage Replay Weapon-to-Limb Synchronization (native pONE/pPOL/pBOW + limb-synced fallback)
  {
    const { Sim } = makeHarness(808);
    const Sp = Sim.Sprites;
    injectAll(Sp);
    const makeStageCtx = () => {
      const draws = [];
      const fills = [];
      const xforms = [];
      let saveDepth = 0;
      return {
        draws, fills, xforms,
        fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
        textBaseline: 'alphabetic', textAlign: 'left',
        globalAlpha: 1, imageSmoothingEnabled: false,
        get saveDepth() { return saveDepth; },
        reset() { draws.length = 0; fills.length = 0; xforms.length = 0; saveDepth = 0; },
        save() { saveDepth++; },
        restore() { saveDepth--; },
        translate(x, y) { xforms.push({ op: 't', x, y }); },
        scale(sx, sy) { xforms.push({ op: 's', sx, sy }); },
        rotate(a) { xforms.push({ op: 'r', a }); },
        clearRect() {}, setLineDash() {}, beginPath() {}, closePath() {},
        moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arc() {}, ellipse() {},
        rect() {}, clip() {}, fill() {}, stroke() {}, fillText() {}, strokeRect() {},
        measureText(s) { return { width: String(s || '').length * 6 }; },
        drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
          draws.push({ img, sx, sy, sw, sh, dx, dy, dw, dh });
        },
        fillRect(x, y, w, h) { fills.push({ x, y, w, h, fill: this.fillStyle }); }
      };
    };
    const sCtx = makeStageCtx();
    const fighter = makeNpc(Sim, 20, 'Caleb', 40, 30, 'Villager', { action: 'Fighting!' });
    fighter.lookBits = 0x00000000;
    fighter._msResolved = false;
    const guard = makeNpc(Sim, 22, 'Alden', 40, 30, 'Watchman', { action: 'Patrolling' });

    // 8a: Native pONE sword sync across idle_guard, walk, crouch_windup, lunge_strike & hit_recoil (0 duplicate proc weapon rects)
    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'idle_guard', heldProp: 'iron_blade', animTick: 0 }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'pONE2_6tla_sw01'), 'Stage idle_guard iron_blade must use native pONE2 sw01');
    assert.strictEqual(sCtx.fills.filter(f => f.fill === '#cbd5e1' || f.fill === '#d97706').length, 0, 'Native combat weapon must not draw duplicate procedural blade');
    assert.strictEqual(sCtx.saveDepth, 0);

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'walk', stepIdx: 1, heldProp: 'iron_blade' }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'pONE2_6tla_sw01' && d.sx === 5 * 64), 'Stage walk iron_blade must use pONE2 col 4+stepIdx&1');

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'crouch_windup', heldProp: 'iron_blade' }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'pONE2_6tla_sw01' && d.sy === 6 * 64 && d.sx === 0), 'Stage crouch_windup iron_blade must use pONE2 row 4+dir col 0');

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'lunge_strike', heldProp: 'iron_blade', animTick: 0 }, { facing: 1 });
    const l0 = sCtx.draws.find(d => d.img && d.img._msLayer === 'pONE3_6tla_sw01');
    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'lunge_strike', heldProp: 'iron_blade', animTick: 4 }, { facing: 1 });
    const l1 = sCtx.draws.find(d => d.img && d.img._msLayer === 'pONE3_6tla_sw01');
    assert.ok(l0 && l1 && l0.sx !== l1.sx, 'Stage lunge_strike iron_blade must advance pONE3 frame with animTick');

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, guard, { pose: 'hit_recoil', heldProp: 'iron_blade' }, { facing: -1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'pONE1_6tla_sw01' && d.sx === 5 * 64), 'Stage hit_recoil iron_blade must use pONE1 hurt col 5');
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'pONE1_7tlb_sh01'), 'Watchman iron_blade must pair with shield sh01');

    // 8b: Native pBOW hunting_bow + quiver across stalk_creep, crouch_windup & lunge_strike
    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'stalk_creep', stepIdx: 0, heldProp: 'hunting_bow' }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.startsWith('pBOW2_6tla_bo0')), 'Stage stalk_creep bow must use pBOW2');
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'pBOW2_7tlb_qv01'), 'Stage stalk_creep bow must include quiver qv01');

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'crouch_windup', heldProp: 'hunting_bow', animTick: 0 }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.startsWith('pBOW3_6tla_bo0') && d.sx === 2 * 64), 'Stage crouch_windup bow must draw pBOW3 aimed frame');

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'lunge_strike', heldProp: 'hunting_bow', animTick: 2 }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.startsWith('pBOW3_6tla_bo0') && d.sx === 5 * 64), 'Stage lunge_strike bow must release pBOW3 arrow frame');

    // 8c: Stone axe & wood club native mapping + silhouette privacy + unarmed p1 preserved
    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'lunge_strike', heldProp: 'stone_axe' }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'pONE3_6tla_ax01'), 'Stage stone_axe must use pONE3 ax01');

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'lunge_strike', heldProp: 'wood_club' }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'pONE3_6tla_mc01'), 'Stage wood_club must use pONE3 mc01');

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'lunge_strike', heldProp: 'iron_blade' }, { facing: 1, silhouetteMode: true });
    assert.strictEqual(sCtx.draws.filter(d => d.img && d.img._msLayer).length, 0, 'Stage silhouetteMode must hide Mana Seed color layers');

    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose: 'idle_guard', heldProp: 'none' }, { facing: 1 });
    assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer === 'p1_0bas'), 'Unarmed Stage actor must stay on p1');

    // 8d: Non-combat prop ('wood_torch') & unloaded combat sheet fallback track limb pose and flip facing cleanly
    const getPropPose = (pose, stepIdx, facing, propId) => {
      sCtx.reset();
      Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, fighter, { pose, stepIdx, heldProp: propId }, { facing });
      const ts = sCtx.xforms.filter(x => x.op === 't');
      const rs = sCtx.xforms.filter(x => x.op === 'r');
      const ss = sCtx.xforms.filter(x => x.op === 's');
      assert.strictEqual(sCtx.saveDepth, 0, `saveDepth must stay 0 for ${pose}/${propId}`);
      return { t: ts[0], r: rs[0], s: ss[0] };
    };
    const wStrike = getPropPose('lunge_strike', 0, 1, 'wood_torch');
    const wWindup = getPropPose('crouch_windup', 0, 1, 'wood_torch');
    const wStep0 = getPropPose('walk', 0, 1, 'wood_torch');
    const wStep2 = getPropPose('walk', 2, 1, 'wood_torch');
    const wLeft = getPropPose('lunge_strike', 0, -1, 'wood_torch');
    assert.ok(wStrike.t.x !== wWindup.t.x && wStrike.r.a !== wWindup.r.a, 'Torch hand position & rotation must track lunge vs windup');
    assert.ok(wStep0.t.x !== wStep2.t.x && wStep0.r.a !== wStep2.r.a, 'Torch hand position & rotation must track walk step 0 vs step 2');
    assert.ok(wLeft.s && wLeft.s.sx === -1 && wLeft.s.sy === 1, 'Left-facing procedural prop must flip horizontally');

    Sp._clearCombatSheetsForTest();
    const fbStrike = getPropPose('lunge_strike', 0, 1, 'iron_blade');
    const fbWindup = getPropPose('crouch_windup', 0, 1, 'iron_blade');
    assert.ok(fbStrike.t && fbWindup.t && fbStrike.t.x !== fbWindup.t.x && fbStrike.r.a !== fbWindup.r.a, 'Unloaded combat blade fallback must track limb pose');

    // 8e: Non-combat wardrobe (Provisioner in OUT_ANGL + HAT_RNHT) never morphs to pONE/fstr/pfht across poses
    injectAll(Sp);
    let angler = null;
    for (let aid = 1; aid < 200; aid++) {
      const cand = makeNpc(Sim, aid, 'Fisher', 40, 30, 'Provisioner', { action: 'Idle' });
      cand.lookBits = 0x00000000;
      cand._msResolved = false;
      Sp.resolveNpcSprites(cand, 'Adult', null);
      if (cand._msOutStyle === Sp.OUT_ANGL && cand._msHatStyle === Sp.HAT_RNHT) { angler = cand; break; }
    }
    assert.ok(angler, 'Expected deterministic Provisioner with OUT_ANGL + HAT_RNHT');
    assert.strictEqual(Sp.hasNativeCombatWardrobe(angler), false, 'OUT_ANGL + HAT_RNHT must not swap to mismatched combat sheets');
    for (const [poseName, stepIdx, tick] of [['walk', 0, 0], ['crouch_windup', 0, 0], ['lunge_strike', 0, 2], ['kneel_salute', 0, 0]]) {
      sCtx.reset();
      Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, angler, { pose: poseName, stepIdx, heldProp: 'wood_club', animTick: tick }, { facing: 1 });
      assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.endsWith('_1out_angl')), `Provisioner ${poseName} must keep real angl outfit`);
      assert.ok(sCtx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.endsWith('_5hat_rnht')), `Provisioner ${poseName} must keep real rain hat`);
      assert.ok(!sCtx.draws.some(d => d.img && d.img._msLayer && d.img._msLayer.startsWith('pONE')), `Provisioner ${poseName} must never morph to pONE`);
      assert.strictEqual(sCtx.saveDepth, 0);
    }
    const angL0 = getPropPose.call(null, 'lunge_strike', 0, 1, 'wood_club');
    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, angler, { pose: 'lunge_strike', heldProp: 'wood_club', animTick: 0 }, { facing: 1 });
    const p2a = sCtx.draws.find(d => d.img && d.img._msLayer === 'p2_0bas');
    sCtx.reset();
    Sim.StageRenderer.drawStageFigure(sCtx, 120, 120, 1, angler, { pose: 'lunge_strike', heldProp: 'wood_club', animTick: 4 }, { facing: 1 });
    const p2b = sCtx.draws.find(d => d.img && d.img._msLayer === 'p2_0bas');
    assert.ok(p2a && p2b && p2a.sx !== p2b.sx && angL0, 'Provisioner p2 lunge_strike must advance frames with animTick');
    console.log('[PASS] Check 8: Stage replay weapon-to-limb sync (native pONE/pBOW + limb-synced fallback, wardrobe lock & flip) verified');
  }
}

run();
console.log('ALL MANA SEED COMBAT ANIMATION CHECKS PASSED');
