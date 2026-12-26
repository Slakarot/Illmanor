#!/usr/bin/env node
'use strict';

// test_v260_market_day.js — Verification suite for v2.6.0 Seasonal Traveling Peddler & Market Day
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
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

// 1. Parse all 24 src/*.js files cleanly with vm.Script + version & ?v=266 check
for (const rel of SRC_ORDER) {
  const full = path.join(ROOT, rel);
  new vm.Script(fs.readFileSync(full, 'utf8'), { filename: full });
}
console.log(`PASS 1: All ${SRC_ORDER.length}/${SRC_ORDER.length} src/*.js files parsed cleanly with vm.Script`);

for (const rel of SRC_ORDER) {
  if (rel === 'src/ui.js' || rel === 'src/main.js') continue;
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.6.0', `Expected v2.6.0, got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.6.0</title>'), 'index.html title must be v2.6.0');
assert(html.includes('style.css?v=266'), 'style.css must use ?v=266');
assert(html.includes('id="ui-market"'), 'index.html must include #ui-market HUD pill');
for (const rel of SRC_ORDER) {
  assert(html.includes(`${rel}?v=266`), `index.html missing ${rel}?v=266`);
}
assert(!html.includes('?v=265'), 'No stale ?v=265 tags allowed');
console.log('PASS 2: Version v2.6.0, #ui-market pill & index.html ?v=266 tags verified');

function makeWorld() {
  const w = new Sim.World(64, 48);
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      w.setTile(x, y, T.GRASS, null, null, true);
      w.grid[y][x].temp = 16;
      w.grid[y][x].moisture = 0.35;
    }
  }
  w.spawnAnchorX = 32;
  w.spawnAnchorY = 24;
  w.weather = 'Clear';
  w.ambientTemp = 16;
  w.windSpeed = 0.3;
  w.day = 12;
  w.hour = 8.0;
  w.tickCount = 100;
  return w;
}

// 3. Full Peddler lifecycle: Outlands arrival -> plaza setup -> Fun aura -> barter -> dusk departure
{
  const w = makeWorld();
  const logs = [];
  const emitLog = (msg, cat) => logs.push({ msg, cat });
  w.log = emitLog;

  const started = w.startMarketDayVisit([], emitLog, { stallX: 32, stallY: 24, entryX: 18, entryY: 24, allFour: true });
  assert.strictEqual(started, true, 'Peddler must spawn and start arriving');
  assert.strictEqual(w.marketDay.phase, 'arriving');
  assert.strictEqual(w.marketDay.stockDecor > 0 && w.marketDay.stockWhetstone > 0 && w.marketDay.stockSweetmeats > 0 && w.marketDay.stockTomes > 0, true, 'allFour visit must stock all 4 wares');

  for (let t = 0; t < 120 && w.marketDay.phase === 'arriving'; t++) {
    w.tickCount++;
    w.stepMarketDay([], emitLog);
  }
  assert.strictEqual(w.marketDay.phase, 'open', 'Peddler must reach plaza and open Market Stall');
  assert.strictEqual(w.isMarketStallAt(32, 24), true, 'isMarketStallAt must report true at stall coords');
  assert(logs.some((l) => /Market Day! Traveling peddler/.test(l.msg)), 'Arrival banner must be logged');

  w.recomputeFunAuraGrid();
  assert(w.funAuraGrid[24 * w.w + 32] >= 8, 'Open Market Stall must project positive Fun aura');

  // Build cabin for Luxury Manor Decor purchase
  const owner = new Sim.NPC(1, 'Alden', 31, 24, { isFemale: 0 });
  owner.inventory.smokedMeat = 4;
  owner.inventory.berries = 0;
  owner.fun = 40;
  owner.traits = [];
  owner.traitSet = Object.create(null);
  for (let y = 14; y < 19; y++) {
    for (let x = 20; x < 25; x++) {
      const edge = (x === 20 || x === 24 || y === 14 || y === 18);
      w.setTile(x, y, edge ? T.WOOD_WALL : T.WOOD_FLOOR, null, owner, true);
    }
  }
  w.setTile(22, 18, T.WOOD_DOOR, null, owner, true);
  w.recalculateRooms();
  owner.homeRoomId = w.grid[16][22].roomId;
  const est = w.getEstateById(w.getEstateIdForRoom(owner.homeRoomId));
  const beforeComfort = est.comfort;

  // Export surplus + buy Luxury Tapestry
  const exported = w.tryExportSurplusAtMarket(owner, [owner]);
  assert.strictEqual(exported, 2, 'Peddler must buy 2 surplus smokedMeat from villager');
  assert.strictEqual(owner.inventory.smokedMeat, 2, 'Must keep surplus safely clamped without negative counts');
  const bought1 = w.tryBuyMarketWare(owner, [owner], emitLog);
  assert.strictEqual(bought1, 'Luxury Tapestry', 'Estate owner must buy Luxury Tapestry');
  assert.strictEqual(est.luxuryDecorCount, 1);
  assert(est.comfort > beforeComfort, 'Luxury Tapestry must increase estate comfort');
  assert(owner.fun > 40, 'Market ware must boost Fun');

  // Hunter buys Fine Whetstone -> 3-day efficiency boost
  const hunter = new Sim.NPC(2, 'Ragna', 33, 24, { isFemale: 1 });
  hunter.calling = 'Hunter';
  hunter.traits = [];
  hunter.traitSet = Object.create(null);
  const bought2 = w.tryBuyMarketWare(hunter, [owner, hunter], emitLog);
  assert.strictEqual(bought2, 'Fine Whetstone', 'Hunter must buy Fine Whetstone');
  assert(hunter.whetstoneBoostUntil > w.tickCount, 'Fine Whetstone must grant active work boost');

  // Non-commonfolk buys Traveler's Tome -> curio counter increases
  const scholar = new Sim.NPC(3, 'Maren', 32, 25, { isFemale: 1 });
  scholar.calling = 'Mason';
  scholar.traits = [];
  scholar.traitSet = Object.create(null);
  scholar.whetstoneBoostUntil = w.tickCount + 500;
  const bought3 = w.tryBuyMarketWare(scholar, [owner, hunter, scholar], emitLog);
  assert.strictEqual(bought3, 'Traveler\'s Tome');
  assert.strictEqual(scholar.marketCurioCount, 1);

  // Commonfolk buys Spiced Sweetmeats -> Fun + Hunger boost
  const cf = new Sim.NPC(4, 'Ove', 32, 23, { isFemale: 0, isCommonfolk: true });
  cf.fun = 35;
  cf.hunger = 50;
  cf.traits = [];
  cf.traitSet = Object.create(null);
  const bought4 = w.tryBuyMarketWare(cf, [owner, hunter, scholar, cf], emitLog);
  assert.strictEqual(bought4, 'Spiced Sweetmeats');
  assert(cf.fun >= 55 && cf.hunger >= 62);

  // Market browsing & inventory clamp check
  const browser = new Sim.NPC(5, 'Bryn', 38, 24, { isFemale: 1 });
  browser.hunger = 80;
  browser.warmth = 80;
  browser.fun = 45;
  browser.traits = [];
  browser.traitSet = Object.create(null);
  assert.strictEqual(browser.stepMarketDayVisit(w, [browser], emitLog), true, 'Nearby villager must walk to Market Stall');
  assert.strictEqual(browser.getActiveTaskCommit(w), 'market_browse', 'Must commit market_browse hysteresis');
  assert.strictEqual(browser.inventory.berries >= 0, true, 'Inventory must stay non-negative');

  // Dusk departure -> packs up & walks back off-map to idle
  w.tickCount = w.marketDay.stallCloseTick;
  w.stepMarketDay([], emitLog);
  assert.strictEqual(w.marketDay.phase, 'departing');
  assert(logs.some((l) => /MARKET DEPARTURE:/.test(l.msg)), 'Departure summary must be logged');
  assert(w.marketDay.nextMarketDay >= w.day + 12 && w.marketDay.nextMarketDay <= w.day + 15, 'Next Market Day must be scheduled 12-15d out');

  for (let t = 0; t < 120 && w.marketDay.active; t++) {
    w.tickCount++;
    w.stepMarketDay([], emitLog);
  }
  assert.strictEqual(w.marketDay.active, false, 'Peddler must walk off-map and deactivate');
  assert.strictEqual(w.marketDay.phase, 'idle');
  console.log('PASS 3: Full Market Day lifecycle, Fun aura, 4 exotic wares, surplus export & dusk departure verified');
}

// 4. Early threat flee + Syndicate fencing crime response
{
  const w = makeWorld();
  const logs = [];
  const emitLog = (msg, cat) => logs.push({ msg, cat });
  w.startMarketDayVisit([], emitLog, { stallX: 32, stallY: 24, entryX: 31, entryY: 24, allFour: true });
  w.stepMarketDay([], emitLog);
  assert.strictEqual(w.marketDay.phase, 'open');

  // Syndicate fencing caught by Watchman at stall
  const synd = {
    id: 1, name: 'Seamus', active: true, dismantled: false, stash: 6, fencedDeals: 0,
    memberIds: [1], exposedMemberIds: []
  };
  w.societies = [synd];
  w.getSocietyById = (id) => (id === 1 ? synd : null);
  w.exposeSocietyMember = () => {};
  w.initiateGaolArrest = () => true;
  const crook = new Sim.NPC(1, 'Seamus', 32, 25, { isFemale: 0 });
  crook.societyId = 1;
  crook.societyType = 'syndicate';
  crook.traits = [];
  crook.traitSet = Object.create(null);
  const watch = new Sim.NPC(2, 'Tor', 33, 25, { isFemale: 0 });
  watch.calling = 'Watchman';
  watch.isSleeping = false;
  assert.strictEqual(crook.tryMarketFencingOrTheft(w, [crook, watch], emitLog), true, 'Syndicate fencing must trigger');
  assert.strictEqual(w.marketDay.theftsCaught, 1, 'Spotted fencing must increment theftsCaught');
  assert(logs.some((l) => /MARKET FENCING!/.test(l.msg)), 'Spotted fencing must log crime');

  // Nearby exile threat triggers early flee
  const exile = new Sim.NPC(3, 'Varg', 34, 24, { isFemale: 0 });
  exile.isExiled = true;
  w.tickCount = 105;
  w.stepMarketDay([crook, watch, exile], emitLog);
  assert.strictEqual(w.marketDay.phase, 'fleeing', 'Nearby exile must trigger early flee departure');
  assert(logs.some((l) => /MARKET CLOSED EARLY!/.test(l.msg)), 'Early flee must log drama banner');
  console.log('PASS 4: Syndicate fencing detection & threat-triggered early flee verified');
}

// 5. Sim.Save round-trip (active, inactive & legacy save without marketDay)
{
  const w = makeWorld();
  w.startMarketDayVisit([], () => {}, { stallX: 32, stallY: 24, entryX: 31, entryY: 24, allFour: true });
  w.stepMarketDay([], () => {});
  w.marketDay.tradesCount = 3;
  const n1 = new Sim.NPC(1, 'Alden', 32, 25, { isFemale: 0 });
  n1.whetstoneBoostUntil = 9999;
  n1.marketCurioCount = 2;
  const savedActive = Sim.Save.serialize(w, [n1], 'mkt-active');
  const loadedActive = Sim.Save.deserialize(savedActive);
  assert.strictEqual(loadedActive.world.marketDay.active, true);
  assert.strictEqual(loadedActive.world.marketDay.phase, 'open');
  assert.strictEqual(loadedActive.world.marketDay.tradesCount, 3);
  assert.strictEqual(loadedActive.world.marketDay.stallX, 32);
  assert.strictEqual(loadedActive.npcs[0].whetstoneBoostUntil, 9999);
  assert.strictEqual(loadedActive.npcs[0].marketCurioCount, 2);

  // Legacy save missing marketDay
  const legacy = JSON.parse(JSON.stringify(savedActive));
  delete legacy.world.marketDay;
  delete legacy.npcs[0].whetstoneBoostUntil;
  delete legacy.npcs[0].marketCurioCount;
  const loadedLegacy = Sim.Save.deserialize(legacy);
  assert.strictEqual(loadedLegacy.world.marketDay.active, false);
  assert.strictEqual(loadedLegacy.world.marketDay.phase, 'idle');
  assert(loadedLegacy.world.marketDay.nextMarketDay >= 12);
  assert.strictEqual(loadedLegacy.npcs[0].whetstoneBoostUntil, 0);
  assert.strictEqual(loadedLegacy.npcs[0].marketCurioCount, 0);
  console.log('PASS 5: Sim.Save round-trip (active + legacy defaults) verified');
}

console.log('ALL v2.6.0 TESTS PASSED!');
