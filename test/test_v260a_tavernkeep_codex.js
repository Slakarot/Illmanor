#!/usr/bin/env node
'use strict';

// test_v260a_tavernkeep_codex.js — Verification suite for v2.6.0a Tavernkeep Codex unlock hotfix
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

const _memStore = Object.create(null);
global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
};
global.localStorage = {
  getItem: (k) => (_memStore[k] !== undefined ? _memStore[k] : null),
  setItem: (k, v) => { _memStore[k] = String(v); },
  removeItem: (k) => { delete _memStore[k]; }
};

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

for (const rel of SRC_ORDER) {
  if (rel === 'src/ui.js' || rel === 'src/main.js') continue;
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;

// 2. Verify version, ?v=267 cache tags & updated Codex hint
assert.strictEqual(Sim.BUILD_VERSION, 'v2.6.0a', `Expected v2.6.0a, got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.6.0a</title>'), 'index.html title must be v2.6.0a');
assert(html.includes('style.css?v=267'), 'style.css must use ?v=267');
for (const rel of SRC_ORDER) {
  assert(html.includes(`${rel}?v=267`), `index.html missing ${rel}?v=267`);
}
assert(!html.includes('?v=266'), 'No stale ?v=266 tags allowed');

const tkEntry = Sim.Meta.CODEX_ENTRIES.find((e) => e.id === 'calling_tavernkeep');
assert(tkEntry, 'calling_tavernkeep entry must exist');
assert.strictEqual(tkEntry.hint, "Witness a villager become the Mead Hall's Tavernkeep.");
console.log('PASS 2: Version v2.6.0a, ?v=267 tags & updated Tavernkeep Codex hint verified');

function resetMeta() {
  if (Sim.Meta.reset) {
    Sim.Meta.reset();
  } else {
    delete _memStore['emergent_sim_meta_v1'];
    Sim.Meta.load();
  }
}

// 3. Promoting a Tavernkeep via evaluateCivicCallingVacancies unlocks calling_tavernkeep
{
  resetMeta();
  assert.strictEqual(Boolean(Sim.Meta.getState().discovered['calling_tavernkeep']), false, 'Should start locked after reset');
  const w = new Sim.World(64, 48);
  w.tavern = { x0: 20, y0: 20, w: 9, h: 7 };
  w.tavernEstateId = 1;
  w.tickCount = 500;
  const cand = new Sim.NPC(1, 'Alden', 22, 22, { isFemale: 0, ageDays: 22 });
  cand.calling = 'Villager';
  cand.callingLocked = false;
  cand._callingRetentionUntil = 0;
  cand.isCommonfolk = false;
  cand.geniusRole = '';
  const res = w.evaluateCivicCallingVacancies([cand], () => {});
  assert(res && res.tavernkeep === cand, 'evaluateCivicCallingVacancies should appoint Tavernkeep');
  assert.strictEqual(cand.calling, 'Tavernkeep');
  assert.strictEqual(Boolean(Sim.Meta.getState().discovered['calling_tavernkeep']), true, 'Appointment must unlock calling_tavernkeep in Sim.Meta');
  console.log('PASS 3: evaluateCivicCallingVacancies() Tavernkeep appointment unlocks calling_tavernkeep');
}

// 4. Daily SNAPSHOT fallback unlocks calling_tavernkeep for existing save with living Tavernkeep & Mead Hall
{
  resetMeta();
  assert.strictEqual(Boolean(Sim.Meta.getState().discovered['calling_tavernkeep']), false, 'Should start locked after reset');
  const w = new Sim.World(64, 48);
  w.tavern = { x0: 20, y0: 20, w: 9, h: 7 };
  w.tavernEstateId = 1;
  const tk = new Sim.NPC(1, 'Bryn', 22, 22, { isFemale: 1, ageDays: 24 });
  tk.calling = 'Tavernkeep';
  tk.alive = true;
  Sim.Logger.recordDailySnapshot(w, [tk]);
  assert.strictEqual(Boolean(Sim.Meta.getState().discovered['calling_tavernkeep']), true, 'Daily snapshot fallback must unlock calling_tavernkeep');
  console.log('PASS 4: Sim.Logger.recordDailySnapshot() fallback unlocks calling_tavernkeep');
}

// 5. npc.refreshCalling() transitioning 'Villager' -> 'Tavernkeep' also unlocks calling_tavernkeep
{
  resetMeta();
  assert.strictEqual(Boolean(Sim.Meta.getState().discovered['calling_tavernkeep']), false, 'Should start locked after reset');
  const origEval = Sim.evaluateCalling;
  Sim.evaluateCalling = () => 'Tavernkeep';
  try {
    const w = new Sim.World(64, 48);
    const v = new Sim.NPC(1, 'Corin', 22, 22, { isFemale: 0, ageDays: 20 });
    v.calling = 'Villager';
    v.callingLocked = false;
    v._callingRetentionUntil = 0;
    v.refreshCalling(w, [v], true);
    assert.strictEqual(v.calling, 'Tavernkeep');
    assert.strictEqual(Boolean(Sim.Meta.getState().discovered['calling_tavernkeep']), true, 'Villager -> Tavernkeep refreshCalling must unlock calling_tavernkeep');
  } finally {
    Sim.evaluateCalling = origEval;
  }
  console.log('PASS 5: npc.refreshCalling() Villager -> Tavernkeep unlocks calling_tavernkeep');
}

console.log('ALL v2.6.0a TESTS PASSED!');
