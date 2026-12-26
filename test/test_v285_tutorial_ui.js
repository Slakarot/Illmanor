'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v285_tutorial_ui.js — Verification suite for v2.8.5:
//   1. All 24/24 src/*.js parse cleanly, v2.8.5 / ?v=289, HUD markup & scrubCanvasWrap whitelist
//   2. Rich Town-Planning tooltips (+ consistent control footer) & fun-prop cost/desc definitions
//   3. Right-drag active-layer erase ('erase_only:<layer>') in world.paintZoneRect()
//   4. 5-step Sim.Tutorial progression, persistence (illmanor_tutorial_done) & replay in DOM-mocked env
//   5. Headless safety when document & localStorage are absent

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
    atob: (s) => Buffer.from(s, 'binary').toString('base64'),
    performance: { now: () => Date.now() },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    ...extraGlobals
  };
  ctx.atob = (s) => Buffer.from(s, 'base64').toString('binary');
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
    querySelector() { return null; },
    querySelectorAll() { return []; },
    contains() { return false; },
    getBoundingClientRect() { return { left: 100, top: 200, width: 80, height: 28 }; }
  };
}

function makeMockStorage() {
  const map = new Map();
  return {
    map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function createMockDom() {
  const els = new Map();
  const ids = [
    'tutorial-card', 'tutorial-progress', 'tutorial-steps-list', 'tutorial-complete',
    'btn-tutorial-skip', 'btn-tutorial-done',
    'btn-help', 'help-popover', 'btn-help-close', 'btn-help-replay-tutorial',
    'hud-rich-tooltip', 'zoning-bar', 'civic-fun-bar', 'civic-fun-list'
  ];
  for (const id of ids) {
    const el = makeMockElement(id);
    if (id === 'tutorial-card' || id === 'tutorial-complete' || id === 'help-popover' || id === 'hud-rich-tooltip') {
      el.classList.add('hidden');
    }
    els.set(id, el);
  }
  const doc = {
    head: null,
    getElementById(id) { return els.get(id) || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return makeMockElement('', tag); },
    addEventListener() {}
  };
  return { doc, els };
}

function createUiInstance(store, dom) {
  const ctx = createSimContext({
    document: dom ? dom.doc : undefined,
    localStorage: store || undefined
  });
  for (const rel of ['src/renderer.js', 'src/ui.js']) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    new vm.Script(code, { filename: rel });
    vm.runInContext(code, ctx, { filename: rel });
  }
  const App = {
    cfg: ctx.Sim.CONFIG,
    world: null,
    npcs: [],
    inMainMenu: false,
    activeTab: 'inspector',
    camera: { zoom: 1, x: 0, y: 0, followNpcId: 0 },
    chronicleFilters: { all: true, crime: true, drama: true, life: true, season: true, build: false },
    setSelection() {},
    clearSelection() {},
    setFollowNpc() {}
  };
  const ui = ctx.Sim.initUI(App);
  return { ctx, Sim: ctx.Sim, App, ui };
}

// --- TEST 1: All 24/24 src/*.js parse cleanly, v2.8.5 / ?v=289 & HUD markup ---
{
  const ctx = createSimContext({ localStorage: makeMockStorage() });
  for (let i = SRC_ORDER.length - 3; i < SRC_ORDER.length; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
  }
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.8.5');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.5</title>'), 'index.html title must be v2.8.5');
  assert(html.includes('style.css?v=289'), 'style.css must use ?v=289');
  for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=289`), `Missing ${rel}?v=289`);
  for (const id of ['btn-help', 'help-popover', 'tutorial-card', 'hud-rich-tooltip', 'btn-tutorial-skip', 'btn-tutorial-done', 'btn-help-replay-tutorial']) {
    assert(html.includes(`id="${id}"`), `Missing #${id} in index.html`);
  }
  const uiSrc = fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8');
  assert(uiSrc.includes("ch.id !== 'tutorial-card'"), 'scrubCanvasWrap must whitelist #tutorial-card');
  console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.5 / ?v=289 & tutorial/help markup verified');
}

// --- TEST 2: Rich Town-Planning tooltips (+ consistent control footer) & prop cost/desc ---
{
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const footer = 'Left-drag: Paint &bull; Right-drag: Erase active layer &bull; Esc: Cancel';
  const expected = [
    ['5', 'Moot Hall, Stone Gaol, Oak Pillory'],
    ['1', 'Mead Hall, Market Stalls, Arena, Bard Stage, Archery Butt, Festival Decor'],
    ['2', 'Private cottages and multi-room stone manors'],
    ['3', 'Drying Racks, Curing Fires, Forges, Bloomeries, Granaries'],
    ['4', 'Protected open green space (no buildings)'],
    ['clear', 'Marks ruins, rubble, stray torches/props, and unwanted roads'],
    ['erase', 'Clears districts and salvage marks']
  ];
  for (const [tool, phrase] of expected) {
    const re = new RegExp(`data-zone-tool="${tool}"[^>]*title="([^"]+)"`);
    const m = html.match(re);
    assert(m, `Missing title tooltip for data-zone-tool="${tool}"`);
    assert(m[1].includes(phrase), `Tooltip for ${tool} missing "${phrase}": ${m[1]}`);
    assert(m[1].includes(footer), `Tooltip for ${tool} missing control footer: ${m[1]}`);
  }
  const ctx = createSimContext({ localStorage: makeMockStorage() });
  const placeables = ctx.Sim.CONFIG.PLACEABLES;
  assert(Array.isArray(placeables) && placeables.length >= 6);
  for (const p of placeables) {
    assert(typeof p.cost === 'number' && p.cost > 0, `Placeable ${p.id} must have numeric cost`);
    assert(typeof p.desc === 'string' && p.desc.trim().length > 10, `Placeable ${p.id} must have summary desc`);
  }
  console.log('PASS 2: All 7 Town-Planning tooltips (+ footer) & all fun-prop cost/desc entries verified');
}

// --- TEST 3: Right-drag active-layer erase ('erase_only:<layer>') ---
{
  const ctx = createSimContext({ localStorage: makeMockStorage() });
  const Sim = ctx.Sim;
  const w = Sim.withSeededRandom('v285-erase-only', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w.paintZoneRect(10, 10, 12, 12, '1'); // Plaza
  w.paintZoneRect(13, 10, 14, 12, '2'); // Estates
  w.paintZoneRect(10, 10, 14, 12, 'clear'); // Clear marks across both
  const idx = (x, y) => y * w.w + x;
  assert.strictEqual(w.zoneGrid[idx(11, 11)], 1);
  assert.strictEqual(w.zoneGrid[idx(13, 11)], 2);
  assert.strictEqual(w.clearGrid[idx(11, 11)], 1);
  assert.strictEqual(w.clearGrid[idx(13, 11)], 1);

  // Right-drag erase active Plaza layer across whole box -> ONLY Plaza (1) clears; Estates (2) & clearGrid stay intact!
  const erasedPlaza = w.paintZoneRect(10, 10, 14, 12, 'erase_only:1');
  assert.strictEqual(erasedPlaza, 9);
  assert.strictEqual(w.zoneGrid[idx(11, 11)], 0, 'Plaza tile must be erased');
  assert.strictEqual(w.zoneGrid[idx(13, 11)], 2, 'Estates tile must remain untouched');
  assert.strictEqual(w.clearGrid[idx(11, 11)], 1, 'Clear mark must remain untouched when erasing zone layer');

  // Right-drag erase active Clear layer -> ONLY clearGrid clears; Estates (2) stays intact!
  const erasedClear = w.paintZoneRect(10, 10, 14, 12, 'erase_only:clear');
  assert.strictEqual(erasedClear, 15);
  assert.strictEqual(w.clearGrid[idx(13, 11)], 0, 'Clear mark must be erased');
  assert.strictEqual(w.zoneGrid[idx(13, 11)], 2, 'Estates tile must remain untouched when erasing clear layer');
  console.log('PASS 3: Right-drag active-layer erase leaves other zones & clearGrid untouched');
}

// --- TEST 4: 5-Step Tutorial progression, persistence & replay in DOM-mocked env ---
{
  const store = makeMockStorage();
  const dom = createMockDom();
  const { Sim, App, ui } = createUiInstance(store, dom);
  const Tut = Sim.Tutorial;
  assert(Tut, 'Sim.Tutorial must be exposed');
  assert.strictEqual(Tut.isDismissed(), false, 'Fresh session must start with tutorial visible');
  assert.strictEqual(dom.els.get('tutorial-card').classList.contains('hidden'), false, 'Tutorial card must be visible on fresh session');
  assert.strictEqual(dom.els.get('tutorial-progress').textContent, '0/5');

  // Main menu guard ignores actions while in Main Menu
  App.inMainMenu = true;
  assert.strictEqual(Tut.onAction('camera_pan'), false);
  App.inMainMenu = false;

  // Step 1: Explore the Valley
  assert.strictEqual(Tut.onAction('camera_pan'), true);
  assert.strictEqual(Tut.getState().doneCount, 1);
  assert.strictEqual(dom.els.get('tutorial-progress').textContent, '1/5');

  // Step 2: Meet the Locals
  assert.strictEqual(Tut.onAction('inspect_npc'), true);
  assert.strictEqual(Tut.getState().doneCount, 2);

  // Step 3: Plan a District
  assert.strictEqual(Tut.onAction('zone_left_drag'), true);
  assert.strictEqual(Tut.getState().doneCount, 3);

  // Step 4: Trim with Right-Drag
  assert.strictEqual(Tut.onAction('zone_right_drag'), true);
  assert.strictEqual(Tut.getState().doneCount, 4);

  // Step 5: Boost Morale
  assert.strictEqual(Tut.onAction('place_prop'), true);
  assert.strictEqual(Tut.isComplete(), true);
  assert.strictEqual(dom.els.get('tutorial-progress').textContent, '5/5');
  assert.strictEqual(dom.els.get('tutorial-complete').classList.contains('hidden'), false, 'Celebratory completion block must be shown at 5/5');

  // Dismiss persists to localStorage
  dom.els.get('btn-tutorial-done').dispatchEvent('click');
  assert.strictEqual(Tut.isDismissed(), true);
  assert.strictEqual(store.getItem('illmanor_tutorial_done'), '1');
  assert.strictEqual(dom.els.get('tutorial-card').classList.contains('hidden'), true);

  // Fresh UI boot with same localStorage stays dismissed
  const dom2 = createMockDom();
  const inst2 = createUiInstance(store, dom2);
  assert.strictEqual(inst2.Sim.Tutorial.isDismissed(), true);
  assert.strictEqual(dom2.els.get('tutorial-card').classList.contains('hidden'), true);

  // Open ? popover & Replay Tutorial resets all 5 steps & clears storage
  dom2.els.get('btn-help').dispatchEvent('click');
  assert.strictEqual(inst2.ui.isHelpPopoverOpen(), true);
  dom2.els.get('btn-help-replay-tutorial').dispatchEvent('click');
  assert.strictEqual(inst2.ui.isHelpPopoverOpen(), false);
  assert.strictEqual(inst2.Sim.Tutorial.isDismissed(), false);
  assert.strictEqual(inst2.Sim.Tutorial.getState().doneCount, 0);
  assert.strictEqual(store.getItem('illmanor_tutorial_done'), null);
  assert.strictEqual(dom2.els.get('tutorial-card').classList.contains('hidden'), false);
  assert.strictEqual(dom2.els.get('tutorial-progress').textContent, '0/5');
  // Verify Esc cancel also completes Step 4
  assert.strictEqual(inst2.Sim.Tutorial.onAction('zone_cancel_esc'), true);
  assert.strictEqual(inst2.Sim.Tutorial.getState().completed[3], true);
  console.log('PASS 4: 5-step Tutorial progression, persistence, Help popover & Replay verified');
}

// --- TEST 5: Headless safety (no document / no localStorage) ---
{
  const { Sim } = createUiInstance(null, null);
  assert.doesNotThrow(() => {
    Sim.Tutorial.onAction('speed_change');
    Sim.Tutorial.onAction('inspect_npc');
    Sim.Tutorial.completeStep('plan_district');
    Sim.Tutorial.render();
    Sim.Tutorial.dismiss();
    Sim.Tutorial.replay();
  });
  console.log('PASS 5: Headless safety verified with document & localStorage undefined');
}

console.log('\nALL v2.8.5 TUTORIAL & TOOLTIP UI TESTS PASSED (5/5)!');
