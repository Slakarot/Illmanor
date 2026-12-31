'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add(...cls) { cls.forEach((c) => { if (c) set.add(c); }); },
    remove(...cls) { cls.forEach((c) => set.delete(c)); },
    contains(c) { return set.has(c); },
    toggle(c, force) {
      if (typeof force === 'boolean') {
        if (force) set.add(c); else set.delete(c);
        return force;
      }
      if (set.has(c)) { set.delete(c); return false; }
      set.add(c); return true;
    },
    toString() { return Array.from(set).join(' '); }
  };
}

function makeStubEl(tag = 'div', opts = {}) {
  const listeners = Object.create(null);
  return {
    tagName: tag.toUpperCase(),
    id: opts.id || '',
    className: opts.className || '',
    classList: makeClassList((opts.className || '').split(/\s+/).filter(Boolean)),
    style: {},
    dataset: opts.dataset || {},
    innerHTML: '',
    textContent: '',
    title: '',
    value: '',
    disabled: false,
    scrollTop: 0,
    _listeners: listeners,
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener() {},
    setAttribute() {},
    getAttribute() { return ''; },
    appendChild() {},
    contains() { return false; },
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() {
      return opts.rect || { left: 0, top: 0, width: 356, height: 700 };
    },
    setPointerCapture() {},
    releasePointerCapture() {}
  };
}

function main() {
  // 1. Metadata, parse, index.html & CSS checks
  const parseRes = verifyAllScriptsParse();
  const parsedCount = Array.isArray(parseRes) ? parseRes.length : (parseRes && parseRes.count) || 0;
  assert.ok(parsedCount >= 30 || parseRes === true || parseRes === undefined, 'All scripts should parse cleanly');

  const { ctx, Sim } = createSimContext(101, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.4.1', 'Sim.BUILD_VERSION must be v3.4.1');
  assert.ok(Sim.PATCH_NOTES && Sim.PATCH_NOTES[0] && Sim.PATCH_NOTES[0].version === 'v3.4.1', 'PATCH_NOTES[0] must be v3.4.1');

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('<title>Illmanor — v3.4.1</title>'), 'index.html title must be v3.4.1');
  assert.ok(!indexHtml.includes('?v=353'), 'index.html must not contain stale ?v=353 query strings');
  const v354Matches = indexHtml.match(/\?v=354/g) || [];
  assert.ok(v354Matches.length >= 33, `Expected >= 33 ?v=354 tags, got ${v354Matches.length}`);

  const inspIdx = indexHtml.indexOf('class="panel inspector-panel"');
  const splitIdx = indexHtml.indexOf('id="sidebar-splitter"');
  const logIdx = indexHtml.indexOf('class="panel log-panel"');
  assert.ok(inspIdx > 0 && splitIdx > inspIdx && logIdx > splitIdx, '#sidebar-splitter must sit directly between .inspector-panel and .log-panel');
  console.log('[PASS] Check 1: Scripts parse, BUILD_VERSION=v3.4.1, ?v=352 tags & splitter DOM order');

  // 2. CSS contract checks
  const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(!/\.inspector-panel\s*\{[^}]*min-height:\s*58vh/s.test(styleCss), '.inspector-panel must not lock min-height: 58vh');
  assert.ok(!/\.inspector-panel\s*\{[^}]*min-height:\s*310px/s.test(styleCss), '.inspector-panel must not lock min-height: 310px');
  for (const sel of ['.sidebar-splitter', '.npc-subtabs', '.npc-subtab-btn', '.vitals-grid-2col', '.sector-lead-badge', '.trait-pill-btn', '.trait-pill-detail']) {
    assert.ok(styleCss.includes(sel), `style.css must define ${sel}`);
  }
  assert.ok(styleCss.includes('cursor: ns-resize'), 'style.css splitter must use ns-resize cursor');
  console.log('[PASS] Check 2: style.css splitter, sub-tabs, vitals grid, trait pills & sector badges');

  // 3. Clean Caucus Copy (Chronicle + Personal Life Journal)
  const world = new Sim.World();
  world.stats = world.stats || {};
  const bnds = world.unlockedBounds;
  const cx = Math.floor((bnds.minX + bnds.maxX) / 2);
  const cy = Math.floor((bnds.minY + bnds.maxY) / 2);
  const npcs = [];
  for (let i = 1; i <= 4; i++) {
    const n = new Sim.NPC(i, cx + i, cy, { ageDays: 25 + i, isCommonfolk: false });
    n.name = `Candidate${i}`;
    n.calling = 'Grove Tender';
    n.alive = true;
    n.isOffMap = false;
    n.isExiled = false;
    n.isImprisoned = false;
    n.isCondemned = false;
    npcs.push(n);
  }
  world._npcsRef = npcs;
  const logs = [];
  const logFn = (msg, cat) => logs.push({ msg, cat });

  const reasons = [
    { key: 'caucus_vote', expect: 'elected by caucus vote' },
    { key: 'remote_tally', expect: 'chosen by absentee tally' },
    { key: 'sole_candidate', expect: 'appointed uncontested' },
    { key: 'milestone_unlock', expect: "named the town's first Quartermaster" }
  ];
  const forbidden = ['(180t)', 'remote_tally', 'sole_candidate', 'solo_candidate', 'caucus_vote', 'milestone_unlock', 'initial_unlock'];

  for (let i = 0; i < reasons.length; i++) {
    const r = reasons[i];
    logs.length = 0;
    const cand = npcs[i];
    cand.journal = [];
    world.seatSectorManager('food', cand, npcs, logFn, r.key);
    assert.ok(logs.length > 0, `seatSectorManager(${r.key}) must emit a Chronicle log`);
    const chronMsg = logs[0].msg;
    assert.ok(chronMsg.includes(r.expect), `Expected "${r.expect}" in Chronicle "${chronMsg}"`);
    for (const bad of forbidden) {
      assert.ok(!chronMsg.includes(bad), `Chronicle leaked raw token "${bad}": ${chronMsg}`);
    }
    const jText = (cand.journal || []).map((e) => (typeof e === 'string' ? e : (e && e.text) || '')).join(' | ');
    assert.ok(jText.length > 0, `Journal entry expected for ${r.key}`);
    for (const bad of forbidden) {
      assert.ok(!jText.includes(bad), `Journal leaked raw token "${bad}": ${jText}`);
    }
  }

  logs.length = 0;
  const caucus = world.openSectorCaucus('food', npcs, logFn);
  assert.ok(caucus && !caucus.tallied, 'openSectorCaucus should open a caucus with 4 candidates');
  assert.ok(logs.length > 0, 'openSectorCaucus must emit summons Chronicle line');
  const summonMsg = logs[0].msg;
  assert.ok(summonMsg.startsWith('OFFICE CAUCUS: Summoning '), `Unexpected summons copy: ${summonMsg}`);
  assert.ok(!summonMsg.includes('(180t)'), `Summons copy leaked (180t): ${summonMsg}`);
  assert.ok(!summonMsg.includes('town_square') && !summonMsg.includes('town_hall') && !summonMsg.includes('tally_house'), `Summons copy leaked raw venue key: ${summonMsg}`);
  assert.strictEqual(world.formatSectorVenueLabel('works_office'), 'Works Office');
  assert.strictEqual(world.formatSectorVenueLabel('tally_house'), 'Tally House');
  assert.strictEqual(world.formatSectorVenueLabel('watchhouse'), 'Watchhouse');
  console.log('[PASS] Check 3: Clean Office Caucus Chronicle & Personal Life Journal copy');

  // 4. Live UI smoke test: 3 sub-tabs, persistence across NPC switch, Sector Lead badge add/remove, splitter clamp & undock-hide
  const vm = require('vm');
  const mockStore = Object.create(null);
  const sidebarEl = makeStubEl('aside', { className: 'sidebar', rect: { left: 0, top: 0, width: 356, height: 800 } });
  const inspPanelEl = makeStubEl('section', { className: 'panel inspector-panel', rect: { left: 0, top: 0, width: 356, height: 440 } });
  const logPanelEl = makeStubEl('section', { className: 'panel log-panel', rect: { left: 0, top: 448, width: 356, height: 352 } });
  const splitterEl = makeStubEl('div', { id: 'sidebar-splitter', className: 'sidebar-splitter', rect: { left: 0, top: 440, width: 356, height: 8 } });
  const inspectorContentEl = makeStubEl('div', { id: 'inspector-content' });

  const byId = {
    'sidebar-splitter': splitterEl,
    'inspector-content': inspectorContentEl
  };
  const bySel = {
    '.sidebar': sidebarEl,
    '.inspector-panel': inspPanelEl,
    '.log-panel': logPanelEl,
    '#sidebar-splitter': splitterEl
  };

  ctx.localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(mockStore, k) ? mockStore[k] : null; },
    setItem(k, v) { mockStore[k] = String(v); },
    removeItem(k) { delete mockStore[k]; }
  };
  ctx.innerWidth = 1440;
  ctx.innerHeight = 900;
  ctx.addEventListener = () => {};
  ctx.removeEventListener = () => {};
  ctx.document = {
    body: makeStubEl('body'),
    head: makeStubEl('head'),
    activeElement: null,
    createElement: (t) => makeStubEl(t),
    getElementById: (id) => byId[id] || null,
    querySelector: (sel) => bySel[sel] || null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {}
  };

  const uiTipsCode = fs.readFileSync(path.join(ROOT, 'src/ui_tips.js'), 'utf8');
  const uiCode = fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8');
  vm.runInContext(uiTipsCode, ctx, { filename: 'src/ui_tips.js' });
  vm.runInContext(uiCode, ctx, { filename: 'src/ui.js' });

  // Give candidate 1 rich data for all 3 sub-tabs
  const a = npcs[0];
  a.ageDays = 42.5;
  a.traits = ['caretaker', 'silver_tongued', 'paranoid'];
  a.addJournal(world, 'Saved the orchard during frost');
  a.huntsCompleted = 3;
  a.fishCaught = 2;
  const b = npcs[1];
  b.ageDays = 30.2;
  b.traits = ['festive'];
  b.addJournal(world, 'Played lute at the square');

  world.sectorManagers.food = a.id;
  world.sectorUnlocked.food = true;

  const App = {
    Sim,
    cfg: Sim.CONFIG,
    world,
    npcs,
    logEl: makeStubEl('div'),
    inspectorEl: inspectorContentEl,
    rosterEl: makeStubEl('div'),
    rosterListEl: makeStubEl('div'),
    rosterCountEl: makeStubEl('span'),
    rosterSearchEl: makeStubEl('input'),
    rosterPinSummaryEl: makeStubEl('button'),
    statsEl: makeStubEl('div'),
    tileTooltipEl: makeStubEl('div'),
    activeTab: 'inspector',
    selection: { type: 'npc' },
    selectedNpc: a,
    selectedNpcId: a.id,
    selectedEstate: null,
    selectedProp: null,
    selectedPos: null,
    PIN_PALETTE: ['#ef4444'],
    _suspectScratch: [],
    CHRONICLE_FILTER_KEY: 'cf',
    chronicleFilters: { crime: true, drama: true, life: true, season: true, blockers: false },
    spawnDeathMarker() {},
    spawnChroniclePing() {},
    clearSelection() {}
  };

  const ui = Sim.initUI(App);

  // Default tab: overview
  ui.renderInspector();
  let html = inspectorContentEl.innerHTML;
  assert.strictEqual(ui.getNpcInspectorTab(), 'overview');
  assert.ok(html.includes('sector-lead-badge sector-food') && html.includes('Quartermaster'), 'Active Quartermaster badge must render');
  assert.ok(html.includes('Grove Tender'), 'Base calling must still render alongside Sector Lead badge');
  assert.ok(html.includes('vitals-grid-2col'), 'Overview must render 2-column vitals grid');
  assert.ok(html.includes('trait-pill-btn') && html.includes('title="'), 'Traits must render as compact hover-tooltip pills');
  assert.ok(html.includes('Intent Provenance'), 'Overview must keep collapsible Intent Provenance');
  assert.ok(!html.includes('Personal Life Journal'), 'Personal Life Journal belongs in Social & Journal tab');

  // Switch to Social & Journal tab -> persists across NPC switch
  ui.setNpcInspectorTab('social');
  html = inspectorContentEl.innerHTML;
  assert.ok(html.includes('Closest Bonds &amp; Social Ledger'), 'Social tab must render bonds ledger');
  assert.ok(html.includes('Saved the orchard during frost'), 'Social tab must render Personal Life Journal');
  assert.ok(html.includes('Quartermaster'), 'Pinned calling + Sector Lead badge stays visible on Social tab');

  App.selectedNpc = b;
  App.selectedNpcId = b.id;
  ui.renderInspector();
  assert.strictEqual(ui.getNpcInspectorTab(), 'social', 'Selected sub-tab must persist across NPC switches');
  html = inspectorContentEl.innerHTML;
  assert.ok(html.includes('Played lute at the square'), 'Social tab must update to newly selected NPC journal');
  assert.ok(!html.includes('sector-lead-badge'), 'Non-manager NPC must NOT show a Sector Lead badge');

  // Lose role -> badge auto-removed immediately
  App.selectedNpc = a;
  App.selectedNpcId = a.id;
  world.sectorManagers.food = 0;
  ui.renderInspector();
  assert.ok(!inspectorContentEl.innerHTML.includes('sector-lead-badge'), 'Demoted NPC must lose Sector Lead badge immediately');

  // Mind & Gear tab
  ui.setNpcInspectorTab('mind');
  html = inspectorContentEl.innerHTML;
  assert.ok(html.includes('Fire Fear') && html.includes('Cold Prep') && html.includes('Rot Know.') && html.includes('Spoil Know.'), 'Mind tab must show trauma bars');
  assert.ok(html.includes('Empathy:') && html.includes('Aggression:') && html.includes('Tool:') && html.includes('Hunts: 3'), 'Mind tab must show DNA, gear, carry & hunter stats');

  // Splitter sync: docked 55%/45%, undock hide + 100% expand, reset
  ui.syncSidebarSplitter(true);
  assert.ok(!splitterEl.classList.contains('hidden'), 'Splitter must be visible when both panes are docked');
  const initH = parseInt(inspPanelEl.style.height, 10);
  assert.ok(initH >= 430 && initH <= 445, `Expected ~436px (55% of 792px), got ${initH}`);

  inspPanelEl.classList.add('is-floated');
  ui.syncSidebarSplitter(false);
  assert.ok(splitterEl.classList.contains('hidden'), 'Splitter must hide when Inspector is undocked');
  assert.strictEqual(logPanelEl.style.flex, '1 1 0', 'Remaining docked Chronicle must expand to fill sidebar');

  inspPanelEl.classList.remove('is-floated');
  logPanelEl.classList.add('is-floated');
  ui.syncSidebarSplitter(false);
  assert.ok(splitterEl.classList.contains('hidden'), 'Splitter must hide when Chronicle is undocked');
  assert.strictEqual(inspPanelEl.style.flex, '1 1 0', 'Remaining docked Inspector must expand to fill sidebar');

  logPanelEl.classList.remove('is-floated');
  ui.resetAllWindows();
  assert.ok(!splitterEl.classList.contains('hidden'), 'Splitter must reappear after resetAllWindows()');
  assert.strictEqual(mockStore.illmanor_sidebar_split, undefined, 'resetAllWindows() must clear saved splitter ratio');
  console.log('[PASS] Check 4: Tabbed Inspector, badge lifecycle, persistence & docked splitter behavior');

  console.log('ALL v3.4.1 CHECKS PASSED');
}

main();
