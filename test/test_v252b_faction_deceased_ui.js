#!/usr/bin/env node
'use strict';

// test_v252b_faction_deceased_ui.js — Verification suite for v2.5.2b deceased syndicate/faction UI formatting
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeMockElement(tag = 'div') {
  const classes = new Set();
  const children = [];
  const el = {
    tagName: String(tag).toUpperCase(),
    className: '',
    innerHTML: '',
    textContent: '',
    value: '',
    dataset: {},
    style: {},
    attributes: {},
    children,
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) { classes.delete(c); return false; }
          classes.add(c); return true;
        }
        if (force) classes.add(c); else classes.delete(c);
        return Boolean(force);
      },
      contains(c) { return classes.has(c); }
    },
    addEventListener() {},
    removeEventListener() {},
    appendChild(child) { children.push(child); return child; },
    removeChild() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getAttribute(k) { return this.attributes[k] || null; },
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getContext() { return null; },
    width: 0,
    height: 0
  };
  return el;
}

const inspectorEl = makeMockElement('div');
const byId = {
  'inspector-content': inspectorEl,
  'roster-content': makeMockElement('div'),
  'roster-list': makeMockElement('div'),
  'stats-content': makeMockElement('div'),
  'tile-hover-tooltip': makeMockElement('div')
};

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: (id) => byId[id] || null,
  querySelectorAll: () => [],
  querySelector: () => null,
  createElement: (tag) => makeMockElement(tag),
  addEventListener: () => {},
  head: null
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const SRC_ORDER = [
  'src/config.js',
  'src/meta.js',
  'src/logger.js',
  'src/audio.js',
  'src/traits.js',
  'src/appearances.js',
  'src/stage_renderer.js',
  'src/world.js',
  'src/world_path.js',
  'src/world_env.js',
  'src/world_estates.js',
  'src/world_politics.js',
  'src/world_crime.js',
  'src/npc.js',
  'src/npc_movement.js',
  'src/npc_survival.js',
  'src/npc_estates.js',
  'src/npc_social.js',
  'src/npc_crime.js',
  'src/save.js',
  'src/dvr.js',
  'src/renderer.js',
  'src/ui.js',
  'src/main.js'
];

// 1. Parse all 24 src/*.js files cleanly with vm.Script
for (const rel of SRC_ORDER) {
  const full = path.join(ROOT, rel);
  new vm.Script(fs.readFileSync(full, 'utf8'), { filename: full });
}
console.log(`PASS 1: All ${SRC_ORDER.length}/${SRC_ORDER.length} src/*.js files parsed cleanly with vm.Script`);

// 2. Load modules (exclude main.js auto-boot)
for (const rel of SRC_ORDER) {
  if (rel === 'src/main.js') continue;
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;

// Check version & index.html cache-busting tags
assert.strictEqual(Sim.BUILD_VERSION, 'v2.5.2b', `Expected Sim.BUILD_VERSION === 'v2.5.2b', got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.5.2b</title>'), 'index.html title must be v2.5.2b');
assert(html.includes('style.css?v=264'), 'index.html style.css must use ?v=264');
for (const rel of SRC_ORDER) {
  assert(html.includes(`${rel}?v=264`), `index.html missing ${rel}?v=264`);
}
assert(!html.includes('?v=263'), 'index.html must not contain stale ?v=263 tags');
console.log('PASS 2: Version v2.5.2b and index.html ?v=264 tags verified');

// 3. Initialize Sim.UI headlessly with mock App
const world = new Sim.World(64, 48);
const T = Sim.CONFIG.TILES;
const ariel = new Sim.NPC(1, 'Ariel', 20, 20, { isFemale: 1 });
const astrid = new Sim.NPC(2, 'Astrid', 21, 20, { isFemale: 1 });
const morag = new Sim.NPC(3, 'Morag', 22, 20, { isFemale: 1, isCommonfolk: true });
const seamus = new Sim.NPC(4, 'Seamus', 23, 20, { isFemale: 0 });
const namelessDead = new Sim.NPC(5, '', 24, 20, { isFemale: 0 });

// Simulate deceased ringleader whose societyRank was cleared on death
ariel.alive = false;
ariel.societyId = 1;
ariel.societyType = 'syndicate';
ariel.societyRank = '';
ariel.societyExposed = true;

// Deceased rank-and-file member
astrid.alive = false;
astrid.societyId = 1;
astrid.societyType = 'syndicate';
astrid.societyRank = '';
astrid.societyExposed = false;

// Living Commonfolk member (exposed via society array)
morag.alive = true;
morag.societyId = 1;
morag.societyType = 'syndicate';
morag.societyRank = 'member';
morag.societyExposed = false;

// Living cult member
seamus.alive = true;
seamus.societyId = 2;
seamus.societyType = 'cult';
seamus.societyRank = 'leader';
seamus.societyExposed = false;

namelessDead.alive = false;
namelessDead.name = undefined;

const npcs = [ariel, astrid, morag, seamus, namelessDead];
world.societies = [
  {
    id: 1,
    name: 'Iron Debtors',
    type: 'syndicate',
    active: true,
    dismantled: false,
    foundedDay: 8,
    hqX: 30,
    hqY: 20,
    leaderId: 1,
    memberIds: [1, 2, 3],
    exposedMemberIds: [1, 3],
    flippedMemberIds: [],
    stash: 18,
    extortions: 6,
    smuggledGearCount: 0,
    tamperingCount: 0,
    intimidationsCount: 0,
    fencedDeals: 0,
    ironBlades: 0,
    leatherArmors: 0,
    poisonVials: 0,
    sleuthProgress: 0.45,
    linkedClueCount: 2,
    warrantIssued: false,
    hqDiscovered: true
  },
  {
    id: 2,
    name: 'Night Choir',
    type: 'cult',
    active: true,
    dismantled: false,
    foundedDay: 5,
    hqX: 32,
    hqY: 20,
    leaderId: 4,
    memberIds: [4, 2],
    exposedMemberIds: [],
    flippedMemberIds: [],
    ritualCount: 3,
    sacrifices: 0,
    sleuthProgress: 0.1,
    linkedClueCount: 0,
    warrantIssued: false,
    hqDiscovered: false
  },
  {
    id: 3,
    name: 'Empty Circle',
    type: 'cult',
    active: true,
    dismantled: false,
    foundedDay: 9,
    hqX: 34,
    hqY: 20,
    leaderId: 0,
    memberIds: [],
    exposedMemberIds: [],
    flippedMemberIds: [],
    ritualCount: 0,
    sacrifices: 0,
    sleuthProgress: 0,
    linkedClueCount: 0,
    warrantIssued: false,
    hqDiscovered: false
  }
];
world.getSocietyById = (id) => world.societies.find((s) => s.id === id) || null;
world.getActiveSocietyByType = (t) => world.societies.find((s) => s.type === t && s.active) || null;
world.grid[20][30].type = T.DEAD_DROP;
world.grid[20][30].societyId = 1;
world.grid[20][32].type = T.OCCULT_SHRINE;
world.grid[20][32].societyId = 2;
world.grid[20][34].type = T.OCCULT_SHRINE;
world.grid[20][34].societyId = 3;

const mockApp = {
  cfg: Sim.CONFIG,
  logEl: makeMockElement('div'),
  inspectorEl,
  rosterEl: byId['roster-content'],
  rosterListEl: byId['roster-list'],
  rosterCountEl: makeMockElement('span'),
  rosterSearchEl: makeMockElement('input'),
  rosterPinSummaryEl: makeMockElement('button'),
  statsEl: byId['stats-content'],
  tileTooltipEl: byId['tile-hover-tooltip'],
  PIN_PALETTE: ['#f59e0b'],
  _suspectScratch: new Uint8Array(64),
  CHRONICLE_FILTER_KEY: 'test_cf',
  chronicleFilters: {},
  world,
  npcs,
  activeTab: 'inspector',
  selectedNpc: null,
  selectedNpcId: 0,
  selectedEstate: null,
  selectedStorage: null,
  selectedMemorial: null,
  selectedCrimeScene: null,
  selectedProp: null,
  selectedRoad: null,
  clearSelection() {
    this.selectedNpc = null;
    this.selectedNpcId = 0;
    this.selectedProp = null;
  },
  spawnChroniclePing() {},
  getDangerForecast() { return null; }
};

const ui = Sim.initUI(mockApp);

// 4. Test escapeLogHtml, formatNpcLink & formatNpcLinkLiveSuffix
assert.strictEqual(ui.escapeLogHtml(undefined), '', 'escapeLogHtml(undefined) must return empty string');
assert.strictEqual(ui.escapeLogHtml(null), '', 'escapeLogHtml(null) must return empty string');
assert.strictEqual(ui.escapeLogHtml('<b>ok</b>'), '&lt;b&gt;ok&lt;/b&gt;');

const deadLink = ui.formatNpcLink(ariel, undefined);
assert(deadLink.includes('Ariel †'), `Expected "Ariel †" in ${deadLink}`);
assert(!/undefined|null/i.test(deadLink), `No undefined/null allowed in deadLink: ${deadLink}`);

const deadById = ui.formatNpcLink(1);
assert(deadById.includes('Ariel †'), `Numeric ID should resolve deceased Ariel †: ${deadById}`);

const deadNameless = ui.formatNpcLink(namelessDead);
assert(deadNameless.includes('Unknown †'), `Missing name should fall back to Unknown †: ${deadNameless}`);
assert(!/undefined|null/i.test(deadNameless), `No undefined/null in nameless link: ${deadNameless}`);

const liveSuffixDead = ui.formatNpcLinkLiveSuffix(ariel, 'test-stat', undefined);
assert(liveSuffixDead.includes('Ariel †'), `Expected "Ariel †" in ${liveSuffixDead}`);
assert(!/undefined|null/i.test(liveSuffixDead), `No undefined/null in liveSuffixDead: ${liveSuffixDead}`);

const liveBtn = ui.formatNpcLink(morag, ' (Member)');
assert(liveBtn.includes('Morag (Member)'), `Living NPC button mismatch: ${liveBtn}`);
console.log('PASS 3: escapeLogHtml, formatNpcLink & formatNpcLinkLiveSuffix safe fallbacks verified');

// 5. Test formatSocietyMemberRow directly
const synd = world.societies[0];
const leaderRow = ui.formatSocietyMemberRow(ariel, synd);
assert(leaderRow.includes('Ariel †') && leaderRow.includes('★') && leaderRow.includes('[Exposed]'),
  `Deceased ringleader row should preserve ★ and show Exposed cleanly: ${leaderRow}`);
assert(!/undefined|null/i.test(leaderRow), `No undefined/null in leaderRow: ${leaderRow}`);

const memberRow = ui.formatSocietyMemberRow(astrid, synd);
assert(memberRow.includes('Astrid †') && !memberRow.includes('★') && memberRow.includes('[Hidden]'),
  `Deceased member row should render cleanly without ★: ${memberRow}`);
assert(!/undefined|null/i.test(memberRow), `No undefined/null in memberRow: ${memberRow}`);

const cfRow = ui.formatSocietyMemberRow(3, synd);
assert(cfRow.includes('Morag') && cfRow.includes('[Exposed]') && cfRow.includes('(Commonfolk)'),
  `Living Commonfolk row should resolve by numeric ID and expose flag: ${cfRow}`);
assert(!/undefined|null/i.test(cfRow), `No undefined/null in cfRow: ${cfRow}`);
console.log('PASS 4: formatSocietyMemberRow handles deceased ringleader, deceased member & living Commonfolk cleanly');

// 6. Test full renderInspector() on Syndicate Dead Drop (Iron Debtors)
mockApp.selection = { type: 'prop', x: 30, y: 20, kind: 'dead_drop' };
ui.renderInspector();
const syndHtml = inspectorEl.innerHTML;
assert(syndHtml.includes('Iron Debtors'), 'Syndicate inspector must render Iron Debtors');
assert(syndHtml.includes('Ariel †'), 'Syndicate inspector must render deceased Ariel †');
assert(syndHtml.includes('(Deceased)'), 'Deceased ringleader line must show (Deceased)');
assert(syndHtml.includes('★'), 'Deceased ringleader row must preserve ★');
assert(syndHtml.includes('Astrid †'), 'Syndicate inspector must render deceased Astrid †');
assert(syndHtml.includes('Morag'), 'Syndicate inspector must render living Morag');
assert(!/undefined|null/i.test(syndHtml), `Syndicate inspector HTML must not contain undefined/null: ${syndHtml}`);

// Cult Shrine with mixed living leader & deceased member
mockApp.selection = { type: 'prop', x: 32, y: 20, kind: 'occult_shrine' };
ui.renderInspector();
const cultHtml = inspectorEl.innerHTML;
assert(cultHtml.includes('Night Choir'), 'Cult inspector must render Night Choir');
assert(cultHtml.includes('Seamus') && cultHtml.includes('★'), 'Cult inspector must render living leader Seamus ★');
assert(cultHtml.includes('Astrid †'), 'Cult inspector must render deceased member Astrid †');
assert(!/undefined|null/i.test(cultHtml), `Cult inspector HTML must not contain undefined/null: ${cultHtml}`);

// Empty member list fallback
mockApp.selection = { type: 'prop', x: 34, y: 20, kind: 'occult_shrine' };
ui.renderInspector();
const emptyHtml = inspectorEl.innerHTML;
assert(emptyHtml.includes('No living members'), 'Empty society must show No living members');
assert(emptyHtml.includes('Vacant'), 'Leaderless society must show Vacant');
assert(!/undefined|null/i.test(emptyHtml), `Empty society HTML must not contain undefined/null: ${emptyHtml}`);

console.log('PASS 5: Full renderInspector() for Syndicate & Cult props renders deceased members cleanly with zero undefined/null');
console.log('ALL v2.5.2b TESTS PASSED!');
