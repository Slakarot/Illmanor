'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROOT, verifyAllScriptsParse } = require('./load_sim.js');

function makeMemoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
    _raw: data
  };
}

function makeStubEl(id, rect) {
  const classes = new Set();
  if (id === 'onboarding-nudge' || id === 'data-tip-tooltip') classes.add('hidden');
  const listeners = {};
  const attrs = {};
  const el = {
    id,
    innerHTML: '',
    textContent: '',
    checked: true,
    offsetWidth: 256,
    offsetHeight: 56,
    style: { left: '0px', top: '0px' },
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, f) => {
        if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); }
        else if (f) classes.add(c); else classes.delete(c);
      },
      contains: (c) => classes.has(c)
    },
    getAttribute: (k) => (attrs[k] !== undefined ? attrs[k] : null),
    setAttribute: (k, v) => { attrs[k] = String(v); },
    addEventListener: (evt, fn) => {
      if (!listeners[evt]) listeners[evt] = [];
      listeners[evt].push(fn);
    },
    dispatch: (evt, evObj) => {
      const list = listeners[evt] || [];
      for (let i = 0; i < list.length; i++) list[i](evObj || { target: el });
    },
    contains: (other) => other === el,
    closest: (sel) => {
      if (sel === '[data-tip]' && attrs['data-tip'] !== undefined) return el;
      if (sel === '[data-tab="roster"]' && id === 'tab-btn-roster') return el;
      if (sel === '[data-tab="stats"]' && id === 'tab-btn-stats') return el;
      if (sel.includes('#decrees-pill') && id === 'decrees-pill') return el;
      if (sel.includes('#btn-codex') && id === 'btn-codex') return el;
      return null;
    },
    getBoundingClientRect: () => rect || { left: 100, top: 100, right: 180, bottom: 130, width: 80, height: 30 }
  };
  return el;
}

function createTooltipSandbox(storage, opts = {}) {
  const vw = opts.vw || 1280;
  const vh = opts.vh || 720;
  let nowMs = 1000;
  let nextTimerId = 1;
  const timeouts = new Map();
  const docListeners = {};

  const els = {
    'onboarding-nudge': makeStubEl('onboarding-nudge', { left: 0, top: 0, right: 256, bottom: 56, width: 256, height: 56 }),
    'onboarding-nudge-text': makeStubEl('onboarding-nudge-text'),
    'btn-onboarding-nudge-dismiss': makeStubEl('btn-onboarding-nudge-dismiss'),
    'data-tip-tooltip': makeStubEl('data-tip-tooltip', { left: 0, top: 0, right: 220, bottom: 48, width: 220, height: 48 }),
    'menu-tips-enabled': makeStubEl('menu-tips-enabled'),
    'help-tips-enabled': makeStubEl('help-tips-enabled'),
    'btn-menu-reset-tips': makeStubEl('btn-menu-reset-tips'),
    'btn-help-reset-tips': makeStubEl('btn-help-reset-tips'),
    'event-log': makeStubEl('event-log', { left: 920, top: 420, right: 1260, bottom: 700, width: 340, height: 280 }),
    'tab-btn-roster': makeStubEl('tab-btn-roster', { left: 1010, top: 58, right: 1100, bottom: 84, width: 90, height: 26 }),
    'tab-btn-stats': makeStubEl('tab-btn-stats', { left: 1110, top: 58, right: 1200, bottom: 84, width: 90, height: 26 }),
    'decrees-pill': makeStubEl('decrees-pill', { left: 140, top: 678, right: 240, bottom: 708, width: 100, height: 30 }),
    'ui-council': makeStubEl('ui-council', { left: 520, top: 10, right: 620, bottom: 32, width: 100, height: 22 }),
    'btn-codex': makeStubEl('btn-codex', { left: 740, top: 10, right: 800, bottom: 34, width: 60, height: 24 })
  };

  const doc = {
    readyState: 'complete',
    body: makeStubEl('body'),
    getElementById: (id) => els[id] || null,
    querySelector: (sel) => {
      if (sel.includes('#event-log') || sel.includes('.log-header-row')) return els['event-log'];
      if (sel.includes('#tab-btn-roster') || sel.includes('[data-tab="roster"]')) return els['tab-btn-roster'];
      if (sel.includes('[data-tab="stats"]')) return els['tab-btn-stats'];
      if (sel.includes('#decrees-pill')) return els['decrees-pill'];
      if (sel.includes('#ui-council')) return els['ui-council'];
      if (sel.includes('#btn-codex')) return els['btn-codex'];
      return null;
    },
    addEventListener: (evt, fn) => {
      if (!docListeners[evt]) docListeners[evt] = [];
      docListeners[evt].push(fn);
    },
    emit: (evt, evObj) => {
      const list = docListeners[evt] || [];
      for (let i = 0; i < list.length; i++) list[i](evObj);
    }
  };

  const win = {
    innerWidth: vw,
    innerHeight: vh,
    addEventListener: () => {}
  };

  const sandbox = {
    window: null,
    globalThis: null,
    document: doc,
    localStorage: storage,
    performance: { now: () => nowMs },
    setTimeout: (fn, delay) => {
      const id = nextTimerId++;
      timeouts.set(id, { fn, runAt: nowMs + (Number(delay) || 0) });
      return id;
    },
    clearTimeout: (id) => { timeouts.delete(id); },
    Object, Array, String, Number, Boolean, Math, JSON, Date
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.innerWidth = vw;
  sandbox.innerHeight = vh;
  sandbox.addEventListener = win.addEventListener;

  vm.createContext(sandbox);
  const src = fs.readFileSync(path.join(ROOT, 'src', 'ui_tooltips.js'), 'utf8');
  vm.runInContext(src, sandbox, { filename: 'src/ui_tooltips.js' });

  const advance = (ms) => {
    const target = nowMs + ms;
    while (true) {
      let earliest = target + 1;
      let tid = -1;
      for (const [id, rec] of timeouts.entries()) {
        if (rec.runAt <= target && rec.runAt < earliest) {
          earliest = rec.runAt;
          tid = id;
        }
      }
      if (tid < 0) break;
      nowMs = earliest;
      const rec = timeouts.get(tid);
      timeouts.delete(tid);
      if (rec) rec.fn();
    }
    nowMs = target;
  };

  return { Sim: sandbox.Sim, els, doc, timeouts, advance, getNow: () => nowMs };
}

function run() {
  verifyAllScriptsParse();

  // Check 1: index.html wiring, load order & data-tip coverage
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="onboarding-nudge"'), 'index.html must include #onboarding-nudge');
  assert.ok(html.includes('id="data-tip-tooltip"'), 'index.html must include #data-tip-tooltip');
  assert.ok(html.includes('src/ui_tooltips.js?v=372'), 'index.html must load src/ui_tooltips.js?v=372');
  assert.ok(html.indexOf('src/ui_tips.js?v=372') < html.indexOf('src/ui_tooltips.js?v=372'), 'ui_tooltips.js must load after ui_tips.js');
  assert.ok(html.indexOf('src/ui_tooltips.js?v=372') < html.indexOf('src/ui.js?v=372'), 'ui_tooltips.js must load before ui.js');
  assert.strictEqual((html.match(/\?v=372/g) || []).length, 36, 'Expected 36 ?v=372 tags (1 css + 35 scripts)');
  assert.ok(html.includes('id="ui-marks" class="marks-hud-pill" data-tip='), 'Marks pill must carry data-tip');
  assert.ok(html.includes('id="decrees-pill" class="decrees-pill" data-tip='), 'Decrees pill must carry data-tip');
  assert.ok(html.includes('data-speed="0" data-tip='), 'Speed buttons must carry data-tip');
  assert.ok(html.includes('>Reset Hints</button>'), 'Settings/Help must expose Reset Hints button');
  console.log('[PASS] Check 1: index.html load order, DOM elements, 36x ?v=372 & data-tip wiring');

  // Check 2: Trigger timing, early-interaction suppression & strictly max 1 active nudge
  const store = makeMemoryStorage();
  const env = createTooltipSandbox(store);
  const Tips = env.Sim.UITooltips;

  const world = { day: 1, council: { formed: false, reeveId: 0 }, stats: { crossroadsEvents: 0, eurekas: 0 }, crossroads: { active: false } };
  // Clicking Roster on Day 1 prevents roster_tab nudge from EVER firing on Day 2+
  env.doc.emit('click', { target: env.els['tab-btn-roster'] });
  assert.strictEqual(Tips.hasInteracted('roster_tab'), true, 'Early click on Roster must mark interacted');

  // 10s into Day 1: inspector_names should NOT trigger yet
  assert.strictEqual(Tips.evaluate(world, { inMainMenu: false }, 1000), '');
  assert.strictEqual(Tips.evaluate(world, { inMainMenu: false }, 11000), '');
  assert.strictEqual(Tips.getActiveNudgeId(), '', 'inspector_names must wait until 25s');

  // Jump to Day 3 with Council seated & Valley Gate active + 25s elapsed
  world.day = 3;
  world.council.formed = true;
  world.council.reeveId = 2;
  world.stats.crossroadsEvents = 1;
  assert.strictEqual(Tips.evaluate(world, { inMainMenu: false }, 26500), 'inspector_names', 'inspector_names should trigger at 25s');
  assert.strictEqual(env.els['onboarding-nudge'].classList.contains('hidden'), false, 'Nudge element must be visible');

  // Max 1 nudge at a time: calling evaluate again keeps inspector_names active
  assert.strictEqual(Tips.evaluate(world, { inMainMenu: false }, 28000), 'inspector_names', 'Must keep only 1 active nudge at a time');

  // Dismiss via × button -> skips roster_tab (pre-clicked Day 1!) and shows world_stats_tab next
  env.els['btn-onboarding-nudge-dismiss'].dispatch('click', { stopPropagation() {} });
  assert.strictEqual(Tips.hasSeen('inspector_names'), true, 'Dismiss must mark inspector_names seen');
  assert.strictEqual(Tips.getActiveNudgeId(), '', 'Dismiss must clear active nudge');
  env.advance(250);
  assert.strictEqual(env.els['onboarding-nudge'].classList.contains('hidden'), true, 'Dismissed nudge must fade out and hide');

  assert.strictEqual(Tips.evaluate(world, { inMainMenu: false }, 30000), 'world_stats_tab', 'Pre-clicked roster_tab must be skipped forever');
  // Auto-complete by clicking target tab
  env.doc.emit('click', { target: env.els['tab-btn-stats'] });
  assert.strictEqual(Tips.hasInteracted('world_stats_tab'), true);
  assert.strictEqual(Tips.evaluate(world, { inMainMenu: false }, 31000), 'council_decrees', 'council_decrees fires when Council seated');
  Tips.dismissActive();
  assert.strictEqual(Tips.evaluate(world, { inMainMenu: false }, 32000), 'codex_unlocks', 'codex_unlocks fires on first Valley Gate / Eureka');
  console.log('[PASS] Check 2: Progressive trigger timing, early-click suppression & max 1 active nudge');

  // Check 3: localStorage persistence across reload, disable toggle & Reset Hints
  assert.ok(store.getItem(Tips.STORAGE_KEY), 'Onboarding state must persist to localStorage');
  const envReload = createTooltipSandbox(store);
  const Tips2 = envReload.Sim.UITooltips;
  assert.strictEqual(Tips2.hasSeen('inspector_names'), true, 'Seen state must survive reload');
  assert.strictEqual(Tips2.hasInteracted('roster_tab'), true, 'Interacted state must survive reload');
  assert.strictEqual(Tips2.hasSeen('council_decrees'), true, 'Dismissed council_decrees must survive reload');
  assert.strictEqual(Tips2.evaluate(world, { inMainMenu: false }, 50000), 'codex_unlocks', 'Only unseen codex_unlocks should remain');

  // Disable toggle silences & hides
  Tips2.setEnabled(false);
  assert.strictEqual(Tips2.isEnabled(), false);
  assert.strictEqual(Tips2.evaluate(world, { inMainMenu: false }, 52000), '');
  assert.strictEqual(envReload.els['onboarding-nudge'].classList.contains('hidden'), true);

  // Reset Hints clears progress & re-enables
  envReload.els['btn-menu-reset-tips'].dispatch('click');
  assert.strictEqual(Tips2.isEnabled(), true);
  assert.strictEqual(Tips2.hasSeen('inspector_names'), false);
  assert.strictEqual(Tips2.hasInteracted('roster_tab'), false);
  Tips2.notifyEureka();
  assert.strictEqual(Tips2.evaluate({ day: 1, council: {}, stats: {} }, { inMainMenu: false }, 1000), 'codex_unlocks', 'Eureka should trigger codex_unlocks');
  console.log('[PASS] Check 3: localStorage persistence, disable toggle, Reset Hints & Eureka trigger');

  // Check 4: Shared [data-tip] hover tooltip (250ms delay, cancel on mouseout, HTML escape, 4-corner viewport clamping)
  const tipTarget = makeStubEl('tip-btn', { left: 1200, top: 690, right: 1275, bottom: 718, width: 75, height: 28 });
  tipTarget.setAttribute('data-tip', 'Iron Law\nRaises watch vigilance & <strict> justice.');
  envReload.doc.emit('mouseover', { target: tipTarget });
  assert.strictEqual(envReload.els['data-tip-tooltip'].classList.contains('hidden'), true, 'Tooltip must NOT show before 250ms');
  envReload.advance(120);
  envReload.doc.emit('mouseout', { target: tipTarget, relatedTarget: null });
  envReload.advance(200);
  assert.strictEqual(envReload.els['data-tip-tooltip'].classList.contains('hidden'), true, 'Mouseout before 250ms must cancel tooltip');

  envReload.doc.emit('mouseover', { target: tipTarget });
  envReload.advance(260);
  const tipEl = envReload.els['data-tip-tooltip'];
  assert.strictEqual(tipEl.classList.contains('hidden'), false, 'Tooltip must show after 250ms hover');
  assert.ok(tipEl.innerHTML.includes('Iron Law') && tipEl.innerHTML.includes('&lt;strict&gt;'), 'Tooltip must format & escape HTML');

  const corners = [
    { left: 0, top: 0, right: 20, bottom: 20, width: 20, height: 20 },
    { left: 1260, top: 0, right: 1280, bottom: 20, width: 20, height: 20 },
    { left: 0, top: 700, right: 20, bottom: 720, width: 20, height: 20 },
    { left: 1260, top: 700, right: 1280, bottom: 720, width: 20, height: 20 }
  ];
  for (const r of corners) {
    const pos = Tips2._clampHoverTipPos(r, 220, 48, 1280, 720);
    assert.ok(pos.left >= 8 && pos.left + 220 <= 1272, `Tooltip left clipped: ${pos.left}`);
    assert.ok(pos.top >= 8 && pos.top + 48 <= 712, `Tooltip top clipped: ${pos.top}`);
  }
  console.log('[PASS] Check 4: data-tip hover tooltip (250ms delay, cancel, HTML escape & 4-corner viewport clamping)');
  console.log('ALL ONBOARDING NUDGE & DATA-TIP TOOLTIP CHECKS PASSED');
}

run();
