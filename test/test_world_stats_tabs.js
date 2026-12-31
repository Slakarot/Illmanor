#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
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
    children: [],
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener() {},
    setAttribute() {},
    getAttribute() { return ''; },
    appendChild(c) { if (c) this.children.push(c); return c; },
    insertBefore(c) { if (c) this.children.push(c); return c; },
    removeChild(c) { const idx = this.children.indexOf(c); if (idx !== -1) this.children.splice(idx, 1); return c; },
    contains() { return false; },
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 356, height: 700 }; },
    _fireClick(target) {
      const arr = listeners.click || [];
      for (let i = 0; i < arr.length; i++) arr[i]({ target, stopPropagation() {}, preventDefault() {} });
    }
  };
}

function main() {
  verifyAllScriptsParse();

  // Check 1: index.html cache busters & style.css classes
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const v354 = html.match(/\?v=354/g) || [];
  assert.ok(v354.length >= 33, `Expected >= 33 ?v=354 tags, got ${v354.length}`);
  assert.strictEqual((html.match(/\?v=353/g) || []).length, 0, 'No stale ?v=353 tags should remain');

  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  for (const sel of ['.world-stats-subtabs', '.world-stats-summary', '.wss-row', '.world-stats-pane']) {
    assert.ok(css.includes(sel), `style.css must define ${sel}`);
  }
  console.log('[PASS] Check 1: ?v=354 tags & World Stats CSS classes');

  // Check 2: All 4 sub-tabs preserve 100% of metrics & pinned summary strip + persistence across sidebar switches
  const { ctx, Sim } = createSimContext(3030, { headless: true });
  const world = new Sim.World();
  const s = world.stats;
  s.bushCount = 24; s.ripeBerries = 18; s.treeCount = 40; s.saplingsPlanted = 3;
  s.storedBerries = 50; s.storedRations = 22; s.storedGrain = 14; s.storedSmokedMeat = 9;
  s.lifetimeCured = 31; s.lifetimeRotted = 4; s.storedLeather = 6; s.storedWood = 28; s.storedStone = 19;
  s.wildGame = 7; s.hunts = 5; s.storedRawMeat = 2; s.storedRawHide = 1; s.poachings = 1;
  s.fishShoals = 4; s.fishCatches = 11; s.storedSmokedFish = 8; s.storedRawFish = 3; s.fishingDocks = 2; s.fishTraps = 3; s.fishTrapRaids = 1;
  s.storedOre = 10; s.storedIngots = 4; s.storedHardwood = 12; s.storedAshlar = 6; s.ironArmsCrafted = 2;
  s.storedHerbs = 9; s.herbPatches = 3; s.storedPoultices = 2; s.storedFrostTonics = 1; s.storedCalmingDraughts = 1; s.remediesDistilled = 4;
  s.eurekaAwakenings = 3; s.cropPlots = 2; s.paddocks = 1; s.seedLedgers = 1; s.knowledgeLost = 1; s.psycheSnaps = 2;
  s.enclosedHomes = 6; s.totalRooms = 9; s.multiRoomEstates = 2; s.stoneManors = 1; s.bedsBuilt = 14; s.turfFeuds = 1;
  s.porchLanterns = 5; s.streetLamps = 4; s.litLamps = 7; s.snuffedLamps = 1; s.cobbleRoads = 18; s.dirtPaths = 12;
  s.giftsShared = 9; s.thefts = 2; s.skirmishes = 3;
  s.murders = 1; s.exiles = 2; s.tribunals = 3; s.tribunalGuilty = 2; s.tribunalInnocent = 1;
  s.imprisonments = 2; s.rehabilitated = 1; s.tavernBrawls = 1; s.tavernMugsServed = 15;
  s.pillorySentences = 2; s.tomatoThrows = 6; s.arenaBouts = 4;
  s.exileIncursions = 2; s.exileAlerts = 3; s.consecratedCairns = 1; s.reinterredCairns = 1; s.homesteadCairns = 2; s.pariahCairns = 1;
  s.totalDeaths = 4; s.sumDeathAge = 180;
  s.deaths = { starvation: 1, cold: 1, fire: 0, oldAge: 1, combat: 1, execution: 0 };
  s.marketVisits = 2; s.marketTrades = 7; s.marketExports = 3;
  s.crossroadsEvents = 2; s.crossroadsAdmitted = 4; s.crossroadsBarred = 1;
  s.zoningViolations = 1; s.memorials = 3;
  s.bubbleCounts = { 'Warm hearth!': 12 };
  world.civicMarks = 42;
  world.council = { formed: true, termNumber: 2, nextElectionDay: 14, regime: 'Merciful Order', decree: 'Hearth & Kin', reeveId: 1, wardenId: 2, stewardId: 3 };
  world.activeCases = [{ victimName: 'Mara', crimeType: 'murder', woundType: 'blade', topSuspectName: 'Rurik', topSuspectConf: 0.72 }];

  const npcs = [
    new Sim.NPC(1, 50, 30, { ageDays: 30, isCommonfolk: false }),
    new Sim.NPC(2, 51, 30, { ageDays: 32, isCommonfolk: false }),
    new Sim.NPC(3, 52, 30, { ageDays: 28, isCommonfolk: false })
  ];
  npcs[0].name = 'Edda'; npcs[0].calling = 'Foreman'; npcs[0].homeRoomId = 1; npcs[0].fun = 80;
  npcs[1].name = 'Bram'; npcs[1].calling = 'Entertainer'; npcs[1].homeRoomId = 1; npcs[1].fun = 70;
  npcs[2].name = 'Soren'; npcs[2].calling = 'Mason'; npcs[2].homeRoomId = 0; npcs[2].fun = 60;

  const statsEl = makeStubEl('div', { id: 'stats-content', className: 'stats-view hidden' });
  const inspectorEl = makeStubEl('div', { id: 'inspector-content' });
  const rosterEl = makeStubEl('div', { id: 'roster-content' });

  ctx.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  ctx.innerWidth = 1440;
  ctx.innerHeight = 900;
  ctx.addEventListener = () => {};
  ctx.removeEventListener = () => {};
  ctx.document = {
    body: makeStubEl('body'),
    head: makeStubEl('head'),
    activeElement: null,
    createElement: (t) => makeStubEl(t),
    getElementById: (id) => (id === 'stats-content' ? statsEl : (id === 'inspector-content' ? inspectorEl : (id === 'roster-content' ? rosterEl : null))),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {}
  };

  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/ui_tips.js'), 'utf8'), ctx, { filename: 'src/ui_tips.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8'), ctx, { filename: 'src/ui.js' });

  const App = {
    Sim,
    cfg: Sim.CONFIG,
    world,
    npcs,
    logEl: makeStubEl('div'),
    inspectorEl,
    rosterEl,
    rosterListEl: makeStubEl('div'),
    rosterCountEl: makeStubEl('span'),
    rosterSearchEl: makeStubEl('input'),
    rosterPinSummaryEl: makeStubEl('button'),
    statsEl,
    tileTooltipEl: makeStubEl('div'),
    activeTab: 'stats',
    rosterRowCache: Object.create(null),
    PIN_PALETTE: ['#ef4444'],
    _suspectScratch: [],
    CHRONICLE_FILTER_KEY: 'cf',
    chronicleFilters: { crime: true, drama: true, life: true, season: true, build: true, blockers: false },
    spawnDeathMarker() {},
    spawnChroniclePing() {},
    clearSelection() {}
  };

  const ui = Sim.initUI(App);

  const checkPinned = (out, tab) => {
    assert.ok(out.includes('world-stats-summary'), `Pinned summary missing on ${tab}`);
    assert.ok(out.includes('3</b> Adults') && out.includes('2/3</b> Housed'), `Adults/Housed missing on ${tab}`);
    assert.ok(out.includes('Avg Fun') && out.includes('70'), `Avg Fun missing on ${tab}`);
    assert.ok(out.includes('Marks') && out.includes('42'), `Marks missing on ${tab}`);
    assert.ok(out.includes('Merciful Order') && out.includes('Term 2'), `Council status missing on ${tab}`);
    for (const sub of ['civic', 'economy', 'town', 'law']) {
      assert.ok(out.includes(`data-stats-subtab="${sub}"`), `Sub-tab button ${sub} missing on ${tab}`);
    }
  };

  // Default: Civic
  ui.renderWorldStats();
  assert.strictEqual(ui.getWorldStatsTab(), 'civic');
  let out = statsEl.innerHTML;
  checkPinned(out, 'civic');
  for (const label of ['Illmanor Council', 'Regime Decree', 'Village Callings', 'Foreman', 'Entertainer', 'Community Mood &amp; Spirit', 'Content:', 'Desperate:', 'Civic Props:', 'Holidays, Market &amp; Gate', 'Market Days:', 'Valley Gate:', 'Zoning:', '[Festive]:']) {
    assert.ok(out.includes(label), `Civic tab missing "${label}"`);
  }

  // Economy
  ui.setWorldStatsTab('economy');
  out = statsEl.innerHTML;
  checkPinned(out, 'economy');
  for (const label of ['Ecosystem &amp; Carrying Capacity', 'Bushes:', 'Trees:', 'Need vs Yield:', 'Cured / Rot:', 'Leather:', 'Depots:', 'Food &amp; Harvest', 'Wild Game:', 'Fishing:', 'Piers/Traps:', 'Crafts &amp; Science', 'Metallurgy:', 'Alchemy:', 'Ingenuity:', 'Lost Knowledge:', 'Psyche Snaps:']) {
    assert.ok(out.includes(label), `Economy tab missing "${label}"`);
  }

  // Town
  ui.setWorldStatsTab('town');
  out = statsEl.innerHTML;
  checkPinned(out, 'town');
  for (const label of ['Homesteads &amp; Estates', 'Estates:', 'Multi-Rm:', 'Stone Manors:', 'Housed / Beds:', 'Turf Feuds:', 'Infrastructure &amp; Safety', 'Night Lamps:', 'Trade Roads:', 'Fire Safety:', 'Preservation:', 'Stone Mason:', 'Gifts Shared:', 'Civic Venues', 'Civic Tavern:', 'Stocks Terms:', 'Tomatoes:', 'Arena Bouts:']) {
    assert.ok(out.includes(label), `Town tab missing "${label}"`);
  }

  // Click delegation -> Law & Lore
  const fakeLawBtn = { dataset: { statsSubtab: 'law' }, closest: (sel) => (sel.includes('[data-stats-subtab]') ? fakeLawBtn : null) };
  statsEl._fireClick(fakeLawBtn);
  assert.strictEqual(ui.getWorldStatsTab(), 'law', 'Delegated click must switch to Law & Lore tab');
  out = statsEl.innerHTML;
  checkPinned(out, 'law');
  for (const label of ['Intrigue &amp; Threats', 'Secret Societies:', 'Hidden Threats Alive:', 'Thefts / Raids:', 'Skirmishes:', 'Crime, Town Jail &amp; Outlands Exiles', 'Murders:', 'Trials:', 'Town Jail:', 'Outlands Exiles:', 'Burial Custom:', 'Investigating:', 'Mara', 'Mortality (4 Deaths', 'Starved:', 'Slain in Combat:', 'Executed:', 'Top 6 Thought &amp; Speech Bubbles', 'Warm hearth!']) {
    assert.ok(out.includes(label), `Law & Lore tab missing "${label}"`);
  }

  // Persistence across Inspector -> Roster -> World Stats
  ui.setSidebarTab('inspector');
  ui.setSidebarTab('roster');
  ui.setSidebarTab('stats');
  assert.strictEqual(ui.getWorldStatsTab(), 'law', 'World Stats sub-tab must persist across main sidebar tab switches');
  assert.ok(statsEl.innerHTML.includes('Intrigue &amp; Threats'), 'Persisted Law & Lore content must remain rendered');

  console.log('[PASS] Check 2: Pinned summary strip, all 4 sub-tabs (zero data loss), delegated click & sidebar persistence');
  console.log('ALL WORLD STATS TABS CHECKS PASSED');
}

main();
