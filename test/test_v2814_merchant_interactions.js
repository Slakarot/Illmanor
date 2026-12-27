#!/usr/bin/env node
'use strict';

// v2.8.14 Verification Suite: Active Traveling Merchant Interactions (Market Call, Impulse Buys, Barter & Barks)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeMockCtx() {
  return {
    imageSmoothingEnabled: true,
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    font: '10px monospace',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, clearRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {}, drawImage() {}, fillRect() {}, strokeRect() {}
  };
}

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  createElement: () => ({ width: 256, height: 144, getContext: () => makeMockCtx() })
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

// 1. Parse check all src/*.js files
const allSrc = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
for (let i = 0; i < allSrc.length; i++) {
  const f = allSrc[i];
  new vm.Script(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), { filename: f });
}
console.log(`[PASS] 1. vm.Script syntax OK (${allSrc.length}/${allSrc.length} src/*.js)`);

const LOAD_ORDER = [
  'src/config.js',
  'src/meta.js',
  'src/logger.js',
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
  'src/renderer.js'
];
for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const T = Sim.CONFIG.TILES;

// 2. Version bump & index.html cache-busting check
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.14', 'BUILD_VERSION must be v2.8.14');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(indexHtml.includes('<title>Illmanor — v2.8.14</title>'), 'index.html title must be v2.8.14');
const v303Matches = indexHtml.match(/\?v=303/g) || [];
assert.strictEqual(v303Matches.length, 25, `Expected 25x ?v=303 in index.html, got ${v303Matches.length}`);
console.log('[PASS] 2. Version v2.8.14 & 25x ?v=303 verified');

function makeOpenMarketWorld() {
  const w = new Sim.World();
  w.w = 112;
  w.h = 68;
  const total = w.w * w.h;
  w.grid = [];
  for (let y = 0; y < w.h; y++) {
    const row = [];
    for (let x = 0; x < w.w; x++) row.push(w.createTile(T.GRASS));
    w.grid.push(row);
  }
  w.roomGrid = new Int16Array(total);
  w.structureEstateGrid = new Int16Array(total);
  w.ruinEstateGrid = new Int16Array(total);
  w.lotEstateGrid = new Int16Array(total);
  w.lotContestedGrid = new Uint8Array(total);
  w.cemeteryGrid = new Uint8Array(total);
  w.zoneGrid = new Uint8Array(total);
  w.clearGrid = new Uint8Array(total);
  w.roadGrid = new Uint8Array(total);
  w.trafficGrid = new Uint16Array(total);
  w.lightGrid = new Uint8Array(total);
  w.porchLanternGrid = new Uint8Array(total);
  w.estates = [];
  w.estateHistory = {};
  w.tickCount = 1000;
  w.day = 12;
  w.hour = 11.0;
  w.marketDay = w.createDefaultMarketDay();
  w.marketDay.active = true;
  w.marketDay.phase = 'open';
  w.marketDay.peddlerName = 'Bramwell';
  w.marketDay.peddlerSeed = 7919;
  w.marketDay.stallX = 40;
  w.marketDay.stallY = 30;
  w.marketDay.x = 40;
  w.marketDay.y = 30;
  w.marketDay.rx = 40;
  w.marketDay.ry = 30;
  w.marketDay.stallOpenTick = 980;
  w.marketDay.stallCloseTick = 1400;
  w.marketDay.stockSweetmeats = 3;
  w.marketDay.stockDecor = 0;
  w.marketDay.stockWhetstone = 0;
  w.marketDay.stockTomes = 0;
  return w;
}

// 3. Concurrent browser cap (<= 4) & survival guards
{
  const w = makeOpenMarketWorld();
  const npcs = [];
  for (let i = 1; i <= 10; i++) {
    const n = new Sim.NPC(i, `Shopper ${i}`, 30 + (i % 5), 30 + Math.floor(i / 5), { ageDays: 24 });
    n.hunger = 80; n.warmth = 80; n.hp = 100; n.psyche = 60; n.coins = 5;
    n._world = w;
    npcs.push(n);
  }
  let entered = 0;
  for (let i = 0; i < npcs.length; i++) {
    if (npcs[i].stepMarketDayVisit(w, npcs, () => {})) entered++;
  }
  assert.strictEqual(entered, 4, `Expected exactly 4 concurrent shoppers due to cap, got ${entered}`);

  // Starving, freezing, injured villagers must NOT be pulled away
  const starving = new Sim.NPC(11, 'Starving', 41, 30, { ageDays: 24 });
  starving.hunger = 25; starving.warmth = 80; starving.hp = 100;
  const freezing = new Sim.NPC(12, 'Freezing', 41, 31, { ageDays: 24 });
  freezing.hunger = 80; freezing.warmth = 20; freezing.hp = 100;
  const injured = new Sim.NPC(13, 'Injured', 39, 30, { ageDays: 24 });
  injured.hunger = 80; injured.warmth = 80; injured.hp = 30;
  assert.strictEqual(starving.stepMarketDayVisit(w, [starving], () => {}), false, 'Starving villager must not browse');
  assert.strictEqual(freezing.stepMarketDayVisit(w, [freezing], () => {}), false, 'Freezing villager must not browse');
  assert.strictEqual(injured.stepMarketDayVisit(w, [injured], () => {}), false, 'Injured villager must not browse');
  console.log('[PASS] 3. Concurrent cap (4/10) and survival guards (hunger/warmth/hp) verified');
}

// 4. Impulse buy, barter fallback, window-shopping barks, 15-25t dwell & departure summary
{
  const w = makeOpenMarketWorld();
  const buyer = new Sim.NPC(1, 'Buyer Ada', 41, 30, { ageDays: 26 });
  buyer.coins = 5; buyer.psyche = 50; buyer.fun = 50; buyer.hunger = 80; buyer.warmth = 80; buyer.hp = 100;
  const barterer = new Sim.NPC(2, 'Barter Ben', 39, 30, { ageDays: 26 });
  barterer.coins = 0; barterer.psyche = 50; barterer.fun = 50; barterer.hunger = 80; barterer.warmth = 80; barterer.hp = 100;
  barterer.inventory.herbs = 2;
  const looker = new Sim.NPC(3, 'Looker Cora', 40, 31, { ageDays: 26 });
  looker.coins = 0; looker.psyche = 50; looker.fun = 50; looker.hunger = 80; looker.warmth = 80; looker.hp = 100;
  looker.inventory = { wood: 0, berries: 0, herbs: 0, rawFish: 0, smokedFish: 0, smokedMeat: 0, curedLeather: 0, ingot: 0, rawHide: 0 };

  const npcs = [buyer, barterer, looker];
  // Step 30 ticks to cover full 15-25 tick dwell + trade execution + cooldown stamp
  for (let t = 0; t < 32; t++) {
    w.tickCount = 1000 + t;
    for (let i = 0; i < npcs.length; i++) {
      npcs[i].stepMarketDayVisit(w, npcs, () => {});
    }
  }
  assert.ok(buyer.coins < 5, `Buyer should spend coin on impulse buy, still has ${buyer.coins}`);
  assert.ok(buyer.psyche >= 56, `Buyer psyche should boost +6..+10, got ${buyer.psyche}`);
  assert.ok(barterer.coins >= 2, `Barterer should earn coins from herbs swap, got ${barterer.coins}`);
  assert.strictEqual(barterer.inventory.herbs, 1, 'Barterer should trade 1 herb');
  assert.strictEqual(looker.coins, 0, 'Window shopper coins stay 0');
  assert.strictEqual(w.marketDay.visitorsCount, 3, `Expected 3 visitors, got ${w.marketDay.visitorsCount}`);
  assert.strictEqual(w.marketDay.tradesCount, 2, `Expected 2 trades (buy + barter), got ${w.marketDay.tradesCount}`);
  assert.strictEqual(w.marketDay.barterCount, 1, 'Expected 1 barter trade');
  assert.ok(w.marketDay.speechText.length > 0, 'Merchant should emit speech response on trade');
  assert.strictEqual(buyer.onCd(Sim.CD.MARKET_VISIT, w.tickCount), true, 'Buyer should enter visit cooldown after dwelling');

  // Verify departure summary Chronicle text
  const logs = [];
  w.beginPeddlerDeparture(false, '', (msg, cat) => logs.push({ msg, cat }));
  assert.ok(logs.length >= 1 && /packed up after 2 trades with the townsfolk/i.test(logs[0].msg),
    `Unexpected departure log: ${logs[0] && logs[0].msg}`);

  // Verify drawMarketDay zero-GC rendering (floating label + golden sparkles + merchant speech)
  w.marketDay.active = true;
  w.marketDay.phase = 'open';
  const mockParticles = Array.from({ length: 180 }, () => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, colorIdx: 0 }));
  const mockApp = {
    cfg: Sim.CONFIG, world: w, npcs, simSpeed: 1, frameDt: 0.016,
    showBubbles: true, ctx: makeMockCtx(), MAX_PARTICLES: 180, particles: mockParticles,
    lightX: new Float32Array(64), lightY: new Float32Array(64), lightR: new Float32Array(64),
    _lightX: new Float32Array(64), _lightY: new Float32Array(64), _lightR: new Float32Array(64), _lightKind: new Uint8Array(64),
    MAX_LIGHTS: 64, _lightCount: 0
  };
  const R = Sim.initRenderer(mockApp);
  R.drawMarketDay(16, 0.016);
  w.marketDay.lastTradeTick = w.tickCount + 1;
  w.marketDay.lastTradeLabel = '+3c';
  R.drawMarketDay(16, 0.016);
  const floatActive = R._floatLabelsPool.some(f => f.active);
  assert.strictEqual(floatActive, true, 'drawMarketDay must trigger floating coin/trade label');
  const sparkActive = mockParticles.some(p => p.active && p.kind === 7);
  assert.strictEqual(sparkActive, true, 'drawMarketDay must emit golden sparkle particles');
  console.log('[PASS] 4. Impulse buy, barter fallback, window shopping, dwell, departure summary & trade VFX OK');
}

// 5. Sim.Save round-trip for npc.coins & marketDay trade counters
{
  const w = makeOpenMarketWorld();
  const n = new Sim.NPC(1, 'Coin Tester', 40, 31, { ageDays: 25 });
  n.coins = 17;
  w.marketDay.tradesCount = 4;
  w.marketDay.visitorsCount = 6;
  w.marketDay.impulseCount = 3;
  w.marketDay.barterCount = 1;
  const serialized = Sim.Save.serialize(w, [n], 'Merchant Test');
  const parsed = Sim.Save.deserialize(serialized);
  assert.strictEqual(parsed.npcs[0].coins, 17, 'npc.coins must round-trip through Sim.Save');
  assert.strictEqual(parsed.world.marketDay.tradesCount, 4, 'marketDay.tradesCount must round-trip');
  assert.strictEqual(parsed.world.marketDay.visitorsCount, 6, 'marketDay.visitorsCount must round-trip');
  assert.strictEqual(parsed.world.marketDay.barterCount, 1, 'marketDay.barterCount must round-trip');
  console.log('[PASS] 5. Sim.Save round-trip for npc.coins & marketDay counters verified');
}

console.log('\nALL v2.8.14 TRAVELING MERCHANT INTERACTION TESTS PASSED (5/5)');
