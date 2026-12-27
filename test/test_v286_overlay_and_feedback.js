'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v286_overlay_and_feedback.js — Verification suite for v2.8.6:
//   1. All 24/24 src/*.js parse cleanly, v2.8.6 / ?v=290, HUD eye button & Help popover Z entry
//   2. Sim.UI.showZoneOverlay default false, HUD eye + Z toggle, Town-Planning separation & peek opacity
//   3. Z hotkey ignores INPUT / TEXTAREA / SELECT / contentEditable targets & document.activeElement
//   4. Fun-prop placement sparkle burst (kind 7), -X Marks floating label & WebAudio prop_place synth (mute/vol gated)
//   5. Marquee left-drag commit & right-drag erase flash rects (~360ms) & zone_commit / zone_erase SFX
//   6. Headless safety without DOM / AudioContext

const ROOT = path.resolve(__dirname, '..');
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui.js', 'src/main.js'
];

function createSimContext(extraGlobals = {}) {
  const ctx = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
    Map, Set, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    performance: { now: () => 1000 },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    ...extraGlobals
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (let i = 0; i < SRC_ORDER.length - 3; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
    vm.runInContext(code, ctx, { filename: SRC_ORDER[i] });
  }
  return ctx;
}

function makeMockElement(id, tag = 'div') {
  const classes = new Set();
  const attrs = new Map();
  const listeners = new Map();
  return {
    id,
    tagName: tag.toUpperCase(),
    textContent: '',
    innerHTML: '',
    value: '',
    dataset: {},
    style: {},
    children: [],
    offsetWidth: 280,
    offsetHeight: 64,
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      contains(c) { return classes.has(c); },
      toggle(c, force) {
        const next = force === undefined ? !classes.has(c) : Boolean(force);
        if (next) classes.add(c); else classes.delete(c);
        return next;
      }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, ev = {}) {
      const list = listeners.get(type) || [];
      for (const fn of list) fn(ev);
    },
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    contains() { return false; },
    getBoundingClientRect() { return { left: 100, top: 200, width: 80, height: 28 }; }
  };
}

function makeMockCtx() {
  const alphaLog = [];
  const drawImageCalls = [];
  const strokeRectCalls = [];
  const fillRectCalls = [];
  const fillTextCalls = [];
  return {
    alphaLog,
    drawImageCalls,
    strokeRectCalls,
    fillRectCalls,
    fillTextCalls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    _globalAlpha: 1,
    get globalAlpha() { return this._globalAlpha; },
    set globalAlpha(v) { this._globalAlpha = v; alphaLog.push(v); },
    save() {},
    restore() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    drawImage(img, x, y) { drawImageCalls.push({ img, x, y, alpha: this._globalAlpha }); },
    fillRect(x, y, w, h) { fillRectCalls.push({ x, y, w, h, alpha: this._globalAlpha, fill: this.fillStyle }); },
    strokeRect(x, y, w, h) { strokeRectCalls.push({ x, y, w, h, alpha: this._globalAlpha, stroke: this.strokeStyle }); },
    fillText(t, x, y) { fillTextCalls.push({ t, x, y, alpha: this._globalAlpha, fill: this.fillStyle }); }
  };
}

function makeMockCanvas(w = 1280, h = 800) {
  const c = makeMockElement('canvas', 'canvas');
  c.width = w;
  c.height = h;
  const ctx2d = makeMockCtx();
  c.getContext = () => ctx2d;
  c._ctx2d = ctx2d;
  return c;
}

function makeMockAudioContext() {
  const oscillators = [];
  const gains = [];
  const ctx = {
    state: 'running',
    currentTime: 10.0,
    destination: { id: 'dest' },
    oscillators,
    gains,
    resume() { ctx.state = 'running'; return Promise.resolve(); },
    createOscillator() {
      const o = {
        type: 'sine',
        startedAt: null,
        stoppedAt: null,
        disconnected: false,
        onended: null,
        frequency: {
          vals: [],
          ramps: [],
          setValueAtTime(v, t) { o.frequency.vals.push([v, t]); },
          exponentialRampToValueAtTime(v, t) { o.frequency.ramps.push([v, t]); }
        },
        connect() {},
        disconnect() { o.disconnected = true; },
        start(t) { o.startedAt = t; },
        stop(t) { o.stoppedAt = t; }
      };
      oscillators.push(o);
      return o;
    },
    createGain() {
      const g = {
        disconnected: false,
        gain: {
          vals: [],
          linearRamps: [],
          expRamps: [],
          setValueAtTime(v, t) { g.gain.vals.push([v, t]); },
          linearRampToValueAtTime(v, t) { g.gain.linearRamps.push([v, t]); },
          exponentialRampToValueAtTime(v, t) { g.gain.expRamps.push([v, t]); }
        },
        connect() {},
        disconnect() { g.disconnected = true; }
      };
      gains.push(g);
      return g;
    }
  };
  return ctx;
}

function makeMockDom() {
  const els = new Map();
  const ids = [
    'zoning-pill', 'zoning-bar', 'btn-zoning-hide', 'btn-zone-overlay',
    'btn-zone-overlay-hud', 'zone-ordinance-pill', 'survey-banner',
    'tutorial-card', 'tutorial-progress', 'tutorial-steps-list', 'tutorial-complete',
    'btn-tutorial-skip', 'btn-tutorial-done',
    'btn-help', 'help-popover', 'btn-help-close', 'btn-help-replay-tutorial',
    'hud-rich-tooltip', 'civic-fun-bar', 'civic-fun-list'
  ];
  for (const id of ids) {
    const el = makeMockElement(id, id.startsWith('btn-') ? 'button' : 'div');
    if (id === 'zoning-bar' || id === 'survey-banner' || id === 'tutorial-card' ||
        id === 'tutorial-complete' || id === 'help-popover' || id === 'hud-rich-tooltip' || id === 'civic-fun-bar') {
      el.classList.add('hidden');
    }
    els.set(id, el);
  }
  const doc = {
    head: null,
    activeElement: null,
    getElementById(id) { return els.get(id) || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) {
      if (tag === 'canvas') return makeMockCanvas(256, 256);
      return makeMockElement('', tag);
    },
    addEventListener() {}
  };
  return { doc, els };
}

function makeParticles(n = 180) {
  const arr = new Array(n);
  for (let i = 0; i < n; i++) {
    arr[i] = { active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, colorIdx: 0 };
  }
  return arr;
}

function createFullHarness(extraGlobals = {}) {
  let fakeNow = 1000;
  const dom = extraGlobals.document === undefined && !('document' in extraGlobals)
    ? makeMockDom()
    : (extraGlobals.document ? { doc: extraGlobals.document, els: new Map() } : null);
  const store = new Map();
  const mockStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };
  const canvas = makeMockCanvas(1280, 800);
  const ctx = createSimContext({
    performance: { now: () => fakeNow },
    localStorage: mockStorage,
    document: dom ? dom.doc : undefined,
    ...extraGlobals
  });
  for (const rel of ['src/renderer.js', 'src/ui.js']) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    new vm.Script(code, { filename: rel });
    vm.runInContext(code, ctx, { filename: rel });
  }
  const particles = makeParticles(180);
  const App = {
    cfg: ctx.Sim.CONFIG,
    canvas,
    ctx: canvas._ctx2d,
    S0: 16,
    MAX_PARTICLES: 180,
    particles,
    MAX_DEATH_MARKERS: 8,
    deathMarkers: [],
    MAX_PINGS: 8,
    pings: [],
    PING_COLORS: {},
    MAX_EUREKA_RINGS: 4,
    eurekaRings: [],
    PIN_PALETTE: [],
    world: null,
    npcs: [],
    inMainMenu: false,
    simSpeed: 1,
    activeTab: 'inspector',
    zoningTool: '',
    zoningBarOpen: false,
    showZoneOverlay: false,
    hoverX: -1,
    hoverY: -1,
    zoneDrag: { active: false, mode: '', startX: -1, startY: -1, curX: -1, curY: -1, button: 0, eraseActive: false },
    camera: { zoom: 1, x: 0, y: 0, followNpcId: 0 },
    chronicleFilters: { all: true, crime: true, drama: true, life: true, season: true, build: false },
    setSelection() {},
    clearSelection() {},
    setFollowNpc() {}
  };
  ctx.Sim.initRenderer(App);
  ctx.Sim.initUI(App);
  return {
    ctx,
    Sim: ctx.Sim,
    App,
    dom,
    canvas,
    advanceNow(ms) { fakeNow += ms; }
  };
}

// --- TEST 1: All 24/24 src/*.js parse cleanly, v2.8.6 / ?v=290 & HUD markup ---
{
  const ctx = createSimContext();
  for (let i = SRC_ORDER.length - 3; i < SRC_ORDER.length; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
  }
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.8.6');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.6</title>'), 'index.html title must be v2.8.6');
  assert(html.includes('style.css?v=290'), 'style.css must use ?v=290');
  for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=290`), `Missing ${rel}?v=290`);
  assert(html.includes('id="btn-zone-overlay-hud"'), 'Missing #btn-zone-overlay-hud eye button');
  assert(html.includes('title="Toggle District Overlay (Z)"'), 'Missing HUD eye button tooltip');
  assert(html.includes('<kbd>Z</kbd>') && html.includes('Toggle District Overlay'), 'Missing Z hotkey row in #help-popover');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert(css.includes('.zone-eye-btn') && css.includes('.zone-eye-btn.active'), 'Missing .zone-eye-btn styles');
  console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.6 / ?v=290, HUD eye button & Help popover Z row verified');
}

// --- TEST 2: Sim.UI.showZoneOverlay default, HUD eye toggle, Town-Planning separation & peek opacity ---
{
  const { Sim, App, dom, canvas } = createFullHarness();
  const w = Sim.withSeededRandom('v286-overlay', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w.paintZoneRect(10, 10, 14, 14, '1');
  App.world = w;

  assert.strictEqual(Sim.UI.showZoneOverlay, false, 'Sim.UI.showZoneOverlay must default to false');
  assert.strictEqual(App.showZoneOverlay, false);
  const eyeBtn = dom.els.get('btn-zone-overlay-hud');
  const barEl = dom.els.get('zoning-bar');
  const pillEl = dom.els.get('zoning-pill');

  // When both Town-Planning and peek are off, overlay must NOT draw
  canvas._ctx2d.drawImageCalls.length = 0;
  App.drawDistrictZonesOverlay(16);
  assert.strictEqual(canvas._ctx2d.drawImageCalls.length, 0, 'Overlay must not draw when closed and showZoneOverlay is false');

  // Clicking HUD eye button enables peek overlay cleanly at reduced opacity (< 1.0)
  eyeBtn.dispatchEvent('click');
  assert.strictEqual(Sim.UI.showZoneOverlay, true);
  assert.strictEqual(App.showZoneOverlay, true);
  assert.strictEqual(eyeBtn.classList.contains('active'), true);
  assert.strictEqual(eyeBtn.getAttribute('aria-pressed'), 'true');
  canvas._ctx2d.drawImageCalls.length = 0;
  App.drawDistrictZonesOverlay(16);
  assert.strictEqual(canvas._ctx2d.drawImageCalls.length, 1, 'Peek overlay must draw cached offscreen canvas');
  assert(canvas._ctx2d.drawImageCalls[0].alpha > 0 && canvas._ctx2d.drawImageCalls[0].alpha < 1, 'Peek overlay must draw at subtle opacity < 1');

  // Toggling eye off clears peek overlay
  eyeBtn.dispatchEvent('click');
  assert.strictEqual(Sim.UI.showZoneOverlay, false);
  assert.strictEqual(eyeBtn.classList.contains('active'), false);
  assert.strictEqual(eyeBtn.getAttribute('aria-pressed'), 'false');

  // Opening Town-Planning renders overlay automatically at full opacity (1.0) WITHOUT clobbering showZoneOverlay
  pillEl.dispatchEvent('click');
  assert.strictEqual(barEl.classList.contains('hidden'), false);
  assert.strictEqual(App.zoningBarOpen, true);
  assert.strictEqual(Sim.UI.showZoneOverlay, false, 'Opening Town-Planning must not clobber showZoneOverlay');
  canvas._ctx2d.drawImageCalls.length = 0;
  App.drawDistrictZonesOverlay(16);
  assert.strictEqual(canvas._ctx2d.drawImageCalls.length, 1);
  assert.strictEqual(canvas._ctx2d.drawImageCalls[0].alpha, 1, 'Town-Planning overlay must draw at full opacity 1.0');

  // Toggling Z while Town-Planning is open flips showZoneOverlay without closing Town-Planning
  App.toggleZoneOverlay();
  assert.strictEqual(Sim.UI.showZoneOverlay, true);
  assert.strictEqual(App.zoningBarOpen, true);
  assert.strictEqual(barEl.classList.contains('hidden'), false);

  // Closing Town-Planning leaves peek state intact and switches cleanly to peek opacity
  pillEl.dispatchEvent('click');
  assert.strictEqual(App.zoningBarOpen, false);
  assert.strictEqual(Sim.UI.showZoneOverlay, true);
  canvas._ctx2d.drawImageCalls.length = 0;
  App.drawDistrictZonesOverlay(16);
  assert.strictEqual(canvas._ctx2d.drawImageCalls.length, 1);
  assert(canvas._ctx2d.drawImageCalls[0].alpha < 1, 'Closing Town-Planning with showZoneOverlay=true must render at peek opacity');
  console.log('PASS 2: Sim.UI.showZoneOverlay, HUD eye toggle, Town-Planning separation & peek opacity verified');
}

// --- TEST 3: Z hotkey ignores editable targets & document.activeElement ---
{
  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
  assert(mainSrc.includes("if (k === 'z' || k === 'Z')"), 'main.js must bind Z hotkey');
  assert(mainSrc.includes('App.toggleZoneOverlay'), 'Z hotkey must invoke App.toggleZoneOverlay');
  assert(mainSrc.includes('document.activeElement'), 'isEditableTarget must check document.activeElement');
  // Execute the exact keydown logic snippet extracted by verifying all guard clauses directly
  const isEditableStart = mainSrc.indexOf('function isEditableTarget(');
  assert(isEditableStart >= 0, 'Missing isEditableTarget in main.js');
  const isEditableEnd = mainSrc.indexOf('if (window.addEventListener)', isEditableStart);
  assert(isEditableEnd > isEditableStart, 'Missing keydown block after isEditableTarget');
  const isEditableSrc = mainSrc.slice(isEditableStart, isEditableEnd);
  const doc = { activeElement: null };
  const sandbox = { document: doc };
  vm.runInNewContext(isEditableSrc, sandbox);
  assert.strictEqual(sandbox.isEditableTarget({ tagName: 'INPUT' }), true);
  assert.strictEqual(sandbox.isEditableTarget({ tagName: 'TEXTAREA' }), true);
  assert.strictEqual(sandbox.isEditableTarget({ tagName: 'SELECT' }), true);
  assert.strictEqual(sandbox.isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.strictEqual(sandbox.isEditableTarget({ tagName: 'DIV' }), false);
  doc.activeElement = { tagName: 'INPUT' };
  assert.strictEqual(sandbox.isEditableTarget({ tagName: 'BODY' }), true, 'Active INPUT must block Z hotkey');
  doc.activeElement = { tagName: 'TEXTAREA' };
  assert.strictEqual(sandbox.isEditableTarget({ tagName: 'BODY' }), true, 'Active TEXTAREA must block Z hotkey');
  console.log('PASS 3: Z hotkey binding & editable target/activeElement guards verified');
}

// --- TEST 4: Fun-prop placement burst, floating cost label & WebAudio synth (mute/volume gating) ---
{
  let lastAudioCtx = null;
  function FakeAudioContext() {
    lastAudioCtx = makeMockAudioContext();
    return lastAudioCtx;
  }
  const { Sim, App, canvas, advanceNow } = createFullHarness({ AudioContext: FakeAudioContext });
  Sim.Audio._unlockForTest();
  Sim.Audio.setAmbVolume(50);

  // Simulate main.js triggerPropPlacementFeedback contract
  App.spawnPlacementBurst(12, 18, 2, 1);
  App.spawnFloatingLabel(13, 18.15, '-15 Marks', '#fde68a', 1100);
  const sfxOk = Sim.Audio.playUiSfx('prop_place');
  assert.strictEqual(sfxOk, true, 'prop_place SFX must succeed when unlocked and unmuted');
  assert(lastAudioCtx && lastAudioCtx.oscillators.length >= 2, 'prop_place must schedule two-note chime');

  // Verify sparkle particles (kind 7) queued in existing pool
  const sparkles = App.particles.filter((p) => p.active && p.kind === 7);
  assert(sparkles.length >= 10, `Expected golden sparkle burst, got ${sparkles.length}`);

  // Verify floating label queued & renders with ~1.1s lifetime
  const activeLabels = App._floatLabelsPool.filter((f) => f.active);
  assert.strictEqual(activeLabels.length, 1);
  assert.strictEqual(activeLabels[0].text, '-15 Marks');
  assert.strictEqual(activeLabels[0].durationMs, 1100);
  canvas._ctx2d.fillTextCalls.length = 0;
  App.drawFloatingLabels(16);
  assert.strictEqual(canvas._ctx2d.fillTextCalls.length, 1);
  assert.strictEqual(canvas._ctx2d.fillTextCalls[0].t, '-15 Marks');
  advanceNow(1200);
  App.drawFloatingLabels(16);
  assert.strictEqual(activeLabels[0].active, false, 'Floating label must deactivate after durationMs');

  // Verify mute & zero-volume gating
  const oscBeforeMute = lastAudioCtx.oscillators.length;
  Sim.Audio.toggleMute();
  assert.strictEqual(Sim.Audio.playUiSfx('prop_place'), false, 'SFX must be muted when master mute is on');
  assert.strictEqual(lastAudioCtx.oscillators.length, oscBeforeMute);
  Sim.Audio.toggleMute();
  Sim.Audio.setAmbVolume(0);
  assert.strictEqual(Sim.Audio.playUiSfx('zone_commit'), false, 'SFX must be muted when ambVol is 0');
  Sim.Audio.setAmbVolume(45);
  console.log('PASS 4: Prop placement sparkle burst, -15 Marks floating label & WebAudio synth gating verified');
}

// --- TEST 5: Marquee commit & right-drag erase flash rects + SFX ---
{
  let lastAudioCtx = null;
  function FakeAudioContext() {
    lastAudioCtx = makeMockAudioContext();
    return lastAudioCtx;
  }
  const { Sim, App, canvas, advanceNow } = createFullHarness({ AudioContext: FakeAudioContext });
  Sim.Audio._unlockForTest();
  Sim.Audio.setAmbVolume(45);

  App.spawnZoneFlash(4, 5, 8, 9, '2', false); // Estates commit
  App.spawnZoneFlash(6, 7, 9, 10, 'erase_only:2', true); // Right-drag erase
  assert.strictEqual(Sim.Audio.playUiSfx('zone_commit'), true);
  assert.strictEqual(Sim.Audio.playUiSfx('zone_erase'), true);
  assert(lastAudioCtx.oscillators.length >= 2);

  const flashes = App._zoneFlashesPool.filter((f) => f.active);
  assert.strictEqual(flashes.length, 2);
  assert.strictEqual(flashes[0].isErase, false);
  assert.strictEqual(flashes[0].border, Sim.ZONE_META[2].border);
  assert.strictEqual(flashes[1].isErase, true);
  assert.strictEqual(flashes[1].border, '#fb7185');

  canvas._ctx2d.strokeRectCalls.length = 0;
  App.drawZoneFlashes(16);
  assert(canvas._ctx2d.strokeRectCalls.length >= 3, 'Both commit & erase flashes must stroke');

  advanceNow(400);
  App.drawZoneFlashes(16);
  assert.strictEqual(App._zoneFlashesPool.filter((f) => f.active).length, 0, 'Flashes must expire after ~360ms');
  console.log('PASS 5: Marquee commit & right-drag erase flash rects and SFX verified');
}

// --- TEST 6: Headless safety without DOM or AudioContext ---
{
  const { Sim, App } = createFullHarness({ document: undefined, AudioContext: undefined });
  assert.doesNotThrow(() => {
    assert.strictEqual(Sim.UI.showZoneOverlay, false);
    assert.strictEqual(App.toggleZoneOverlay(), true);
    assert.strictEqual(Sim.UI.showZoneOverlay, true);
    assert.strictEqual(Sim.Audio.playUiSfx('prop_place'), false);
    App.spawnPlacementBurst(2, 2, 1, 1);
    App.spawnFloatingLabel(2.5, 2.1, '-10 Marks');
    App.spawnZoneFlash(1, 1, 3, 3, '1', false);
    App.drawZoneFlashes(16);
    App.drawFloatingLabels(16);
    App.clearFloatingLabels();
    App.clearZoneFlashes();
  });
  console.log('PASS 6: Headless safety without DOM or AudioContext verified');
}

console.log('ALL v2.8.6 OVERLAY & FEEDBACK TESTS PASSED!');
