'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeMockClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cs) => cs.forEach((c) => set.add(c)),
    remove: (...cs) => cs.forEach((c) => set.delete(c)),
    contains: (c) => set.has(c),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return Boolean(force);
    }
  };
}

function makeMockElement(id, opts = {}) {
  const listeners = Object.create(null);
  const el = {
    id,
    style: Object.assign({}, opts.style || {}),
    classList: makeMockClassList(opts.classes || []),
    dataset: Object.assign({}, opts.dataset || {}),
    children: [],
    parentNode: null,
    textContent: '',
    innerHTML: '',
    scrollTop: 0,
    scrollHeight: 1000,
    clientHeight: 300,
    getBoundingClientRect: () => ({
      left: parseFloat(el.style.left) || (opts.rect ? opts.rect.left : 20),
      top: parseFloat(el.style.top) || (opts.rect ? opts.rect.top : 20),
      width: parseFloat(el.style.width) || (opts.rect ? opts.rect.width : 356),
      height: parseFloat(el.style.height) || (opts.rect ? opts.rect.height : 420)
    }),
    addEventListener: (type, fn) => {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    emit: (type, ev) => {
      const list = listeners[type] || [];
      for (let i = 0; i < list.length; i++) list[i](ev);
    },
    querySelector: (sel) => (opts.childrenMap && opts.childrenMap[sel]) || null,
    querySelectorAll: () => [],
    appendChild: (ch) => { ch.parentNode = el; el.children.push(ch); },
    insertBefore: (ch, ref) => {
      const idx = el.children.indexOf(ch);
      if (idx >= 0) el.children.splice(idx, 1);
      ch.parentNode = el;
      const rIdx = ref ? el.children.indexOf(ref) : -1;
      if (rIdx >= 0) el.children.splice(rIdx, 0, ch);
      else el.children.push(ch);
    },
    removeChild: (ch) => {
      const idx = el.children.indexOf(ch);
      if (idx >= 0) { el.children.splice(idx, 1); ch.parentNode = null; }
    },
    setAttribute: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    closest: () => null
  };
  return el;
}

function run() {
  // Check 5: Syntax & version bump
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const mainJs = fs.readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.1.1</title>'), 'Expected v3.1.1 title in index.html');
  const v344 = html.match(/\?v=344/g) || [];
  assert.ok(v344.length >= 33, `Expected >= 33 ?v=344 tags in index.html, got ${v344.length}`);

  // Check 1: Window reset, persistence & viewport clamping
  const winListeners = Object.create(null);
  const store = Object.create(null);
  const mockLocalStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const inspDockBtn = makeMockElement('btn-inspector-dock');
  const inspResizer = makeMockElement('insp-resizer');
  const inspHandle = makeMockElement('insp-tabs');
  const inspPanel = makeMockElement('insp-panel', {
    childrenMap: { '#btn-inspector-dock': inspDockBtn, '.panel-resize-handle': inspResizer },
    rect: { left: 900, top: 60, width: 356, height: 420 }
  });
  const logDockBtn = makeMockElement('btn-chronicle-dock');
  const logResizer = makeMockElement('log-resizer');
  const logHandle = makeMockElement('log-tabs');
  const logPanel = makeMockElement('log-panel', {
    childrenMap: { '#btn-chronicle-dock': logDockBtn, '.panel-resize-handle': logResizer },
    rect: { left: 900, top: 500, width: 356, height: 220 }
  });
  const rosterEl = makeMockElement('roster-content');
  const rosterListEl = makeMockElement('roster-list');
  const resetBtn = makeMockElement('btn-reset-windows');
  const helpResetBtn = makeMockElement('btn-help-reset-windows');
  const menuResetBtn = makeMockElement('btn-menu-reset-windows');

  const elementsById = {
    'roster-content': rosterEl,
    'roster-list': rosterListEl,
    'btn-reset-windows': resetBtn,
    'btn-help-reset-windows': helpResetBtn,
    'btn-menu-reset-windows': menuResetBtn,
    'btn-inspector-dock': inspDockBtn,
    'btn-chronicle-dock': logDockBtn
  };
  const elementsBySel = {
    '.inspector-panel': inspPanel,
    '.inspector-panel .sidebar-tabs': inspHandle,
    '.log-panel': logPanel,
    '.log-panel .log-header-row': logHandle
  };
  const mockDoc = {
    body: makeMockElement('body'),
    getElementById: (id) => elementsById[id] || null,
    querySelector: (sel) => elementsBySel[sel] || null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    createElement: (tag) => makeMockElement(tag)
  };
  const { Sim, ctx } = createSimContext(101, {
    document: mockDoc,
    localStorage: mockLocalStorage,
    exclude: [/^src\/(meta|audio|renderer.*|main|ui_tips)\.js$/]
  });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.1.1', 'Expected Sim.BUILD_VERSION === v3.1.1');
  console.log('[PASS] Check 5: Syntax parse & v3.1.1 / ?v=344 version check');

  // Wire window event hooks inside sandbox
  ctx.innerWidth = 1280;
  ctx.innerHeight = 720;
  ctx.addEventListener = (t, fn) => {
    if (!winListeners[t]) winListeners[t] = [];
    winListeners[t].push(fn);
  };
  const emitWin = (t, ev) => {
    const arr = winListeners[t] || [];
    for (let i = 0; i < arr.length; i++) arr[i](ev);
  };

  // Pre-seed an off-screen persisted layout for inspector
  store.illmanor_window_layout = JSON.stringify({
    inspector: { moved: true, left: 2500, top: 1800, width: 900, height: 800 },
    chronicle: { moved: true, left: -200, top: -50, width: 320, height: 260 }
  });
  const world = new Sim.World();
  const App = {
    cfg: Sim.CONFIG,
    world,
    npcs: [],
    selectedNpcId: 0,
    rosterRowCache: Object.create(null),
    rosterSearchQuery: '',
    rosterFilterMode: 'all',
    rosterClanFilter: 0,
    activeTab: 'roster',
    _suspectScratch: new Uint8Array(256),
    simSpeed: 1,
    rosterEl,
    rosterListEl
  };
  const ui = Sim.initUI(App);

  // Verify load-time clamping kept both panels inside 1280x720
  assert.ok(inspPanel.classList.contains('is-floated'), 'Expected inspector restored as floated');
  assert.ok(parseFloat(inspPanel.style.left) + parseFloat(inspPanel.style.width) <= 1280, 'Inspector must clamp horizontally inside 1280px');
  assert.ok(parseFloat(inspPanel.style.top) + parseFloat(inspPanel.style.height) <= 720, 'Inspector must clamp vertically inside 720px');
  assert.ok(parseFloat(logPanel.style.left) >= 8, 'Chronicle left must clamp >= 8px');
  assert.ok(parseFloat(logPanel.style.top) >= 8, 'Chronicle top must clamp >= 8px');

  // Shrink viewport and emit resize -> clamps further
  ctx.innerWidth = 800;
  ctx.innerHeight = 500;
  emitWin('resize', {});
  assert.ok(parseFloat(inspPanel.style.left) + parseFloat(inspPanel.style.width) <= 800, 'Inspector must re-clamp on shrink width');
  assert.ok(parseFloat(inspPanel.style.top) + parseFloat(inspPanel.style.height) <= 500, 'Inspector must re-clamp on shrink height');

  // Start a drag and hit blur -> cancels .is-dragging
  inspHandle.emit('pointerdown', { button: 0, pointerId: 1, clientX: 50, clientY: 50, target: inspHandle });
  emitWin('pointermove', { pointerId: 1, clientX: 90, clientY: 90, preventDefault: () => {} });
  assert.ok(inspPanel.classList.contains('is-dragging'), 'Expected is-dragging while dragging');
  emitWin('blur', {});
  assert.ok(!inspPanel.classList.contains('is-dragging'), 'Expected blur to cancel is-dragging');

  // Reset Windows clears localStorage & snaps both panels back to docked state
  ui.resetAllWindows();
  assert.strictEqual(store.illmanor_window_layout, undefined, 'resetAllWindows must clear illmanor_window_layout');
  assert.ok(!inspPanel.classList.contains('is-floated'), 'Inspector must be docked after resetAllWindows');
  assert.ok(!logPanel.classList.contains('is-floated'), 'Chronicle must be docked after resetAllWindows');
  assert.strictEqual(inspPanel.style.position, '', 'Inspector position restored after resetAllWindows');
  assert.strictEqual(logPanel.style.position, '', 'Chronicle position restored after resetAllWindows');
  console.log('[PASS] Check 1: Window persistence, viewport clamping, blur cancel & resetAllWindows');

  // Check 2: Menu + Inspector Docking HTML/CSS + Roster Scroll Lock & Wheel Guard
  assert.ok(html.includes('id="btn-inspector-dock"'), 'Expected #btn-inspector-dock in index.html');
  assert.ok(html.includes('id="btn-reset-windows"'), 'Expected #btn-reset-windows in index.html');
  assert.ok(html.includes('id="btn-menu-reset-windows"'), 'Expected #btn-menu-reset-windows in index.html');
  assert.ok(html.includes('id="btn-help-reset-windows"'), 'Expected #btn-help-reset-windows in index.html');
  assert.ok(/\.roster-view\s*\{[\s\S]*?overflow-y:\s*auto/m.test(css), 'Expected .roster-view overflow-y: auto');
  assert.ok(/\.roster-view\s*\{[\s\S]*?overscroll-behavior:\s*contain/m.test(css), 'Expected .roster-view overscroll-behavior: contain');
  assert.ok(/body\.in-main-menu\s+\.panel\.is-floated/.test(css), 'Expected floated panels hidden on Main Menu');
  assert.ok(/e\.target\s*!==\s*canvas/.test(mainJs), 'Expected canvas wheel listener guarded by e.target !== canvas');
  assert.ok(/e\.key\s*===\s*'R'\s*\|\|\s*e\.key\s*===\s*'r'/.test(mainJs), 'Expected Shift+R Reset Windows hotkey in main.js');
  // Preserve scrollTop across renderRoster()
  const n1 = new Sim.NPC(1, 'Ada', 88, 58, { calling: 'Villager', ageDays: 25 });
  const n2 = new Sim.NPC(2, 'Ben', 89, 58, { calling: 'Villager', ageDays: 25 });
  n1.alive = true; n2.alive = true;
  App.npcs = [n1, n2];
  rosterEl.scrollTop = 180;
  rosterEl.scrollHeight = 1200;
  rosterEl.clientHeight = 300;
  ui.renderRoster();
  assert.strictEqual(rosterEl.scrollTop, 180, 'renderRoster must preserve scrollTop across live re-renders');
  console.log('[PASS] Check 2: Menu+Inspector docking, CSS scroll containers, wheel guard & scrollTop preservation');

  // Check 3: Speech bubble sanitizer
  assert.strictEqual(Sim.sanitizeSpeechText(['First valid line', 'Second']), 'First valid line');
  assert.strictEqual(Sim.sanitizeSpeechText({ a: 1 }), '');
  assert.strictEqual(Sim.sanitizeSpeechText('[object Object]'), '');
  assert.strictEqual(Sim.sanitizeSpeechText('{"key":"value"}'), '');
  assert.strictEqual(Sim.sanitizeSpeechText('raw_internal_error_key_12345'), '');
  assert.strictEqual(Sim.sanitizeSpeechText('estate:12:broken_key_token'), '');
  assert.strictEqual(Sim.sanitizeSpeechText('undefined'), '');
  const longLine = 'This is a deliberately very long line of villager dialogue that should be cleanly truncated at a word boundary without spilling across the screen.';
  const trunc = Sim.sanitizeSpeechText(longLine, 78);
  assert.ok(trunc.length <= 78 && trunc.endsWith('\u2026'), `Expected truncated <=78 chars ending in ellipsis, got (${trunc.length}): ${trunc}`);
  assert.strictEqual(Sim.sanitizeSpeechText('Quiet day—don\'t jinx it.'), 'Quiet day—don\'t jinx it.');
  const speaker = new Sim.NPC(3, 'Clara', 88, 58, { calling: 'Villager', ageDays: 25 });
  speaker._world = world;
  speaker.isCommonfolk = false;
  speaker.bubble = null;
  speaker.say('raw_internal_key_token_99999', 'thought', true);
  assert.strictEqual(speaker.bubble, null, 'NPC.say() must drop malformed raw key strings');
  speaker.say('Hello neighbor!', 'social', true);
  assert.ok(speaker.bubble && speaker.bubble.text === 'Hello neighbor!', 'NPC.say() must accept clean dialogue');
  console.log('[PASS] Check 3: Speech bubble sanitizer & truncation');

  // Check 4: Undertaker no-slab loop prevention
  const T = Sim.CONFIG.TILES;
  const cx = Math.floor((world.unlockedBounds.minX + world.unlockedBounds.maxX) / 2);
  const cy = Math.floor((world.unlockedBounds.minY + world.unlockedBounds.maxY) / 2);
  for (let y = cy - 4; y <= cy + 4; y++) {
    for (let x = cx - 4; x <= cx + 4; x++) {
      world.setTile(x, y, T.GRASS);
      world.grid[y][x].isIndoors = false;
      world.grid[y][x].frontierLocked = false;
      world.grid[y][x].onFire = false;
    }
  }
  world._morgueSlabs = [];
  const undertaker = new Sim.NPC(1, 'Mort', cx, cy, { calling: 'Gravetender', ageDays: 30 });
  undertaker._world = world;
  undertaker.homeRoomId = 5;
  undertaker.tool = 'none';
  undertaker.inventory.stone = 0;
  undertaker.inventory.wood = 0;
  undertaker.traits = ['pacifist'];
  undertaker.traitSet = { pacifist: 1 };
  undertaker._morgueSlabRetryUntil = 0;
  world.getEstateIdForRoom = (rm) => (rm === 5 ? 5 : 0);
  world.getEstateById = (eid) => (eid === 5 ? { id: 5, roomIds: [5] } : null);
  world.getRoomById = (rm) => (rm === 5 ? { id: 5, role: 'common', minX: cx, maxX: cx, minY: cy, maxY: cy } : null);
  world.grid[cy][cx].isIndoors = true;
  world.grid[cy][cx].roomId = 5;
  world.grid[cy][cx].type = T.WOOD_FLOOR;
  undertaker.canPlaceLedgerDeskAt = () => true;
  undertaker.withdrawMaterialFromStorage = () => false;
  world.tickCount = 1000;

  assert.strictEqual(undertaker.tryCraftMorgueSlab(world, [undertaker], null), false, 'Should bail cleanly when no stone/tool');
  assert.ok(undertaker._morgueSlabRetryUntil > world.tickCount, 'Should set _morgueSlabRetryUntil cooldown');
  assert.notStrictEqual(undertaker._errandDomain, 'morgue_slab', 'Must not keep stuck morgue_slab errand');

  // Carrying corpse to missing slab must immediately complete autopsy & flip to to_burial
  undertaker.carryingCorpse = {
    caseId: 0, victimId: 9, victimName: 'Victim', victimAge: 25, victimGen: 1,
    deathCause: 'oldAge', woundType: 'oldAge', isNaturalCorpse: true, isPariah: false,
    mode: 'to_morgue', _spot: { x: cx + 2, y: cy }, _spotMode: 'outskirts'
  };
  undertaker.carryingCorpseId = 9;
  world.findOutskirtsBurialSpot = () => ({ x: cx + 2, y: cy });
  const okStep = undertaker.stepGravetenderCustodyLoop(world, [undertaker], null);
  assert.strictEqual(okStep, true, 'Missing slab should smoothly advance corpse to burial');
  assert.ok(!undertaker.carryingCorpse || undertaker.carryingCorpse.mode === 'to_burial', 'Corpse must switch to to_burial immediately');
  console.log('[PASS] Check 4: Undertaker no-slab cooldown & immediate to_burial fallback');
  console.log('ALL v3.1.1 PLAYTESTER FIX TESTS PASSED.');
}

run();
