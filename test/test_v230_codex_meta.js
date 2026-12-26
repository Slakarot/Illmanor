#!/usr/bin/env node
'use strict';

// v2.3.0 Verification Suite — Archetypal Codex, Opt-In Meta Unlocks & Final DVR Polish
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeMockCtx() {
  return {
    imageSmoothingEnabled: true, fillStyle: '#000', strokeStyle: '#000', globalAlpha: 1, font: '10px monospace',
    textAlign: 'left', textBaseline: 'alphabetic',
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
// Intentionally omit localStorage first to verify headless in-memory safety!
delete global.localStorage;

// 1. Parse check all 24 src/*.js files
const allSrc = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
for (const f of allSrc) {
  new vm.Script(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), { filename: f });
}
assert.strictEqual(allSrc.length, 24, `Expected 24 src/*.js files (incl. meta.js), got ${allSrc.length}`);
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
  'src/dvr.js'
];
for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const Meta = Sim.Meta;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.3.0', 'BUILD_VERSION must be v2.3.0');
assert.strictEqual(Meta.getTotalCount(), 34, 'Codex must contain 34 canonical entries (10+10+8+6)');

// 2. Safe headless / throwing localStorage fallback + deduplication + exact perk thresholds
{
  Meta.reset();
  assert.strictEqual(Meta.getDiscoveredCount(), 0);
  assert.strictEqual(Meta.hasUnseen(), false);
  assert.strictEqual(Meta.isUnlocked('civic_treasury'), false);

  let toastCount = 0;
  Meta.onDiscover = () => { toastCount++; };

  // Discover 1 entry twice -> deduplicated, count === 2, toast fired once
  assert.strictEqual(Meta.discover('calling_cultivator', { stamp: 'Y1 Spring D1' }), true);
  assert.strictEqual(Meta.discover('calling_cultivator', { stamp: 'Y1 Spring D2' }), false);
  assert.strictEqual(Meta.getDiscoveredCount(), 1);
  assert.strictEqual(Meta.getState().discovered.calling_cultivator.count, 2);
  assert.strictEqual(toastCount, 1);
  assert.strictEqual(Meta.hasUnseen(), true);
  Meta.markViewed();
  assert.strictEqual(Meta.hasUnseen(), false);

  // Verify throwing localStorage never breaks save/load
  global.localStorage = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('denied'); }
  };
  assert.strictEqual(Meta.discover('calling_blacksmith'), true);
  assert.strictEqual(Meta.getDiscoveredCount(), 2);

  // Walk up exact unlock thresholds: 6, 12, 18, 24
  const ids = Meta.CODEX_ENTRIES.map(e => e.id);
  for (let i = 0; i < 5; i++) Meta.discover(ids[i], { silent: true });
  assert.strictEqual(Meta.getDiscoveredCount(), 5);
  assert.strictEqual(Meta.isUnlocked('civic_treasury'), false);
  assert.strictEqual(Meta.setPerkActive('civic_treasury', true), false, 'locked perk cannot be enabled');

  Meta.discover(ids[5], { silent: true });
  assert.strictEqual(Meta.getDiscoveredCount(), 6);
  assert.strictEqual(Meta.isUnlocked('civic_treasury'), true);
  assert.strictEqual(Meta.isPerkActive('civic_treasury'), false, 'perks must default OFF even when unlocked');

  for (let i = 6; i < 12; i++) Meta.discover(ids[i], { silent: true });
  assert.strictEqual(Meta.isUnlocked('frontier_grounds'), true);
  assert.strictEqual(Meta.isUnlocked('seasoned_founders'), false);

  for (let i = 12; i < 18; i++) Meta.discover(ids[i], { silent: true });
  assert.strictEqual(Meta.isUnlocked('seasoned_founders'), true);
  assert.strictEqual(Meta.isUnlocked('high_drama_seed'), false);

  for (let i = 18; i < 24; i++) Meta.discover(ids[i], { silent: true });
  assert.strictEqual(Meta.isUnlocked('high_drama_seed'), true);

  console.log('[PASS] 2. Sim.Meta headless/throwing storage, deduplication, unseen dot & thresholds (6/12/18/24) OK');
}

// 3. Opt-in perks default OFF and apply cleanly when enabled
{
  // Perks OFF -> no-op
  const wOff = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const baseMarks = wOff.civicMarks;
  assert.strictEqual(wOff.applyMetaPerks(Meta.getActivePerks(), []), false);
  assert.strictEqual(wOff.civicMarks, baseMarks);
  assert.strictEqual(wOff.frontierGroundsVoucher, 0);

  // Enable all 4 unlocked perks
  Meta.setPerkActive('civic_treasury', true);
  Meta.setPerkActive('frontier_grounds', true);
  Meta.setPerkActive('seasoned_founders', true);
  Meta.setPerkActive('high_drama_seed', true);

  const wOn = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const n1 = new Sim.NPC(1, 'Artisan', 30, 30, { ageDays: 24, traits: [] });
  const n2 = new Sim.NPC(2, 'Spark', 31, 30, { ageDays: 24, traits: [] });
  n1.traits = []; n1.traitSet = Object.create(null); n1.dna.craft = 0.2; n1.dna.diligence = 0.2;
  n2.traits = []; n2.traitSet = Object.create(null);
  assert.strictEqual(wOn.applyMetaPerks(Meta.getActivePerks(), [n1, n2]), true);
  assert.strictEqual(wOn.civicMarks, baseMarks + 25, 'Civic Treasury must add +25 Marks');
  assert.strictEqual(wOn.frontierGroundsVoucher, 1, 'Frontier Grounds must grant voucher');
  assert.strictEqual(wOn.getEffectivePlaceableCost('arena'), 0, 'Arena must cost 0 with voucher');
  assert.strictEqual(wOn.getEffectivePlaceableCost('pillory'), 0, 'Pillory must cost 0 with voucher');
  assert.strictEqual(wOn.getEffectivePlaceableCost('flower_trough'), 15, 'Non-arena/pillory cost unchanged');
  assert(n1.dna.craft >= 0.92 && (n1.hasTrait('master_mason') || n1.hasTrait('smokemaster')), 'Seasoned Founders must boost artisan');
  assert(n2.hasDarkTrait(), 'High-Drama Seed must add +1 dark catalyst trait');

  // Verify voucher clears on placement
  const px = 20, py = 20;
  for (let y = py - 2; y <= py + 2; y++) {
    for (let x = px - 2; x <= px + 2; x++) {
      wOn.grid[y][x] = wOn.createTile(Sim.CONFIG.TILES.GRASS);
    }
  }
  const placed = wOn.placePlayerProp('pillory', px, py, [n1, n2], null);
  assert(placed, 'Free Pillory should place cleanly with voucher');
  assert.strictEqual(wOn.frontierGroundsVoucher, 0, 'Voucher must be consumed after free placement');
  assert.strictEqual(wOn.getEffectivePlaceableCost('arena'), 100, 'Arena reverts to 100 Marks after voucher consumed');

  Meta.reset();
  console.log('[PASS] 3. Opt-in perks default OFF and apply cleanly (Marks, voucher consumption, artisan, dark catalyst) OK');
}

// 4. "Camp defenders rallied..." log emits vignetteId: null (zero bleed)
{
  const w = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const thief = new Sim.NPC(1, 'Thief', 25, 25, { ageDays: 24 });
  const def = new Sim.NPC(2, 'Guard', 26, 25, { ageDays: 24 });
  const logs = [];
  thief.alertWitnessesAndDefenders(w, [thief, def], def.id, 25, 25, false, (msg, cat, meta) => {
    logs.push({ msg, cat, meta });
  }, 99); // pass an existing non-zero theft vignetteId
  const rally = logs.find(l => l.msg.includes('Camp defenders rallied'));
  assert(rally, 'Camp defenders rallied log should emit');
  assert.strictEqual(rally.meta.vignetteId, null, 'Camp defenders rallied must pass vignetteId: null');
  console.log('[PASS] 4. "Camp defenders rallied..." passes vignetteId: null (zero bleed) OK');
}

console.log('\nALL v2.3.0 CODEX, META & DVR POLISH CHECKS PASSED!');
