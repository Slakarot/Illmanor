#!/usr/bin/env node
'use strict';

// v2.8.13 Verification Suite: Anvil-Drop Executions, Peacemaker Self-Exclusion & Outcast Desperation AI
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
for (const f of allSrc) {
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
const DVR = Sim.DVR;

// 2. Version bump & index.html cache-busting check
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.13', 'BUILD_VERSION must be v2.8.13');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(indexHtml.includes('<title>Illmanor — v2.8.13</title>'), 'index.html title must be v2.8.13');
const v302Matches = indexHtml.match(/\?v=302/g) || [];
assert.strictEqual(v302Matches.length, 25, `Expected 25x ?v=302 in index.html, got ${v302Matches.length}`);
console.log('[PASS] 2. Version v2.8.13 & 25x ?v=302 verified');

function makeTestWorld() {
  const w = new Sim.World(null, { mapArchetype: 'classic_valley' });
  w.tickCount = 500;
  w.hour = 22.0;
  w.day = 4;
  return w;
}

// 3. Forced execution DVR vignette, deterministic barks, JUSTICE DROPPED! log & overworld anvilFx
{
  DVR.reset();
  const w = makeTestWorld();
  const exec = new Sim.NPC(1, 'Sheriff Hale', 20, 20, { ageDays: 30, calling: 'Watchman' });
  const vic = new Sim.NPC(2, 'Grim Ned', 21, 20, { ageDays: 28, calling: 'Villager' });
  exec.tool = 'iron_axe';
  vic.isCondemned = true;
  vic.condemnedCase = { id: 1, crimeType: 'murder', victimName: 'Tomas', killerId: vic.id, leadAccuserId: exec.id };
  vic.hp = 10;
  exec._world = w; vic._world = w;
  exec._npcs = [exec, vic]; vic._npcs = [exec, vic];

  // Warm a minor-event pursuit cooldown on the exact same pair
  const p1 = DVR.recordVignette(w, { category: 'pursuit', actor: exec, target: vic, x: 21, y: 20 });
  assert.ok(p1, 'First pursuit vignette should record');
  const p2 = DVR.recordVignette(w, { category: 'pursuit', actor: exec, target: vic, x: 21, y: 20 });
  assert.strictEqual(p2, null, 'Second pursuit vignette within 400t should be throttled');
  // Forced priority bypass works even on throttled category
  const p3 = DVR.recordVignette(w, { category: 'pursuit', force: true, actor: exec, target: vic, x: 21, y: 20 });
  assert.ok(p3, 'force:true must bypass pursuit cooldown');

  const logs = [];
  exec.handleCombatKill(w, [exec, vic], vic, Sim.CONFIG.TOOLS.iron_axe, 'execution', (msg, cat, meta) => {
    logs.push({ msg, cat, meta });
  });

  assert.strictEqual(vic.alive, false, 'Victim must be dead after execution');
  assert.ok(logs.length >= 1, 'Execution must emit Chronicle log');
  assert.ok(/JUSTICE DROPPED!/i.test(logs[0].msg) && /Town Anvil/i.test(logs[0].msg), `Unexpected exec log: ${logs[0].msg}`);
  assert.strictEqual(logs[0].cat, 'crime', 'Execution log must be categorized as crime');
  assert.ok(logs[0].meta && logs[0].meta.vignetteId > 0, 'Execution log must link vignetteId');

  const ev = DVR.getById(logs[0].meta.vignetteId);
  assert.ok(ev && ev.category === 'execution', 'Execution DVR vignette must exist');
  assert.strictEqual(ev.verdict, 'JUSTICE DROPPED!', 'Execution verdict must be JUSTICE DROPPED!');
  assert.strictEqual(ev.weaponUsed, 'none', 'Execution weaponUsed must be none');

  // Verify deterministic execution barks (zero Math.random)
  const expectedBarks = new Set([
    '"Wait, why did they paint an X right here?"',
    '"Is that shadow... getting bigger?"',
    '"Look, I can explain—"',
    '"Note to self: don\'t stand under heavy iron."'
  ]);
  const b1 = DVR.pickTraitBark('execution', exec, vic, { tick: 500 });
  const b2 = DVR.pickTraitBark('execution', exec, vic, { tick: 500 });
  assert.strictEqual(b1, b2, 'Execution bark must be deterministic for same tick+actorId');
  assert.ok(expectedBarks.has(b1), `Unexpected execution bark: ${b1}`);

  // Verify world.anvilDrops stamped and Sim.Renderer anvilFx renders & fades cleanly
  assert.strictEqual(w.anvilDrops[0].active, true, 'world.anvilDrops slot must be activated');
  assert.strictEqual(w.anvilDrops[0].x, 21, 'anvilDrop x must match victim.x');
  assert.strictEqual(w.anvilDrops[0].victimId, vic.id, 'anvilDrop victimId must match victim.id');

  const mockParticles = Array.from({ length: 180 }, () => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, colorIdx: 0 }));
  const mockApp = {
    cfg: Sim.CONFIG,
    world: w,
    npcs: [exec, vic],
    simSpeed: 1,
    frameDt: 0.05,
    ctx: makeMockCtx(),
    MAX_PARTICLES: 180,
    particles: mockParticles
  };
  const R = Sim.initRenderer(mockApp);
  R.clearAnvilFx();
  // Step through shadow, drop, impact dust, and full 1.5s fade-out (total ~2.02s)
  for (let step = 0; step < 50; step++) {
    R.drawAnvilDrops(16, 0.05);
  }
  const anyStillActive = R._anvilFxPool.some(s => s.active);
  assert.strictEqual(anyStillActive, false, 'anvilFx should fade out and deactivate after ~2.02s');
  console.log('[PASS] 3. Execution force-emits DVR vignette, logs JUSTICE DROPPED!, deterministic barks & anvilFx OK');
}

// 4. Peacemaker self-exclusion fix
{
  const w = makeTestWorld();
  const pm = new Sim.NPC(1, 'Peacemaker Ada', 30, 30, { ageDays: 26, calling: 'Hearth Priest' });
  pm.traits = ['peacemaker'];
  pm.traitSet = { peacemaker: true };
  const rival = new Sim.NPC(2, 'Rival Ben', 31, 30, { ageDays: 26, calling: 'Villager' });
  const other = new Sim.NPC(3, 'Other Cora', 32, 30, { ageDays: 26, calling: 'Villager' });

  // Case A: Peacemaker IS `foe` (rival attacks pm, pm has combatTargetId = 0)
  rival.combatTargetId = pm.id;
  rival.combatTimer = 20;
  rival.isNonLethalBrawl = true;
  pm.combatTargetId = 0;
  assert.strictEqual(pm.tryPeacemakerIntervene(w, [pm, rival, other], () => {}), false,
    'Peacemaker must NOT break up a brawl where they are the foe');
  assert.strictEqual(rival.combatTargetId, pm.id, 'Rival combatTargetId must remain untouched');

  // Case B: Peacemaker IS `fighter` (combatTargetId > 0)
  pm.combatTargetId = rival.id;
  pm.combatTimer = 20;
  pm.isNonLethalBrawl = true;
  assert.strictEqual(pm.tryPeacemakerIntervene(w, [pm, rival, other], () => {}), false,
    'Peacemaker must NOT break up their own fight');

  // Case C: Two OTHER villagers brawling nearby — Peacemaker DOES break it up!
  pm.combatTargetId = 0;
  pm.combatTimer = 0;
  rival.combatTargetId = other.id;
  rival.isNonLethalBrawl = true;
  other.combatTargetId = rival.id;
  other.isNonLethalBrawl = true;
  const intervened = pm.tryPeacemakerIntervene(w, [pm, rival, other], () => {});
  assert.strictEqual(intervened, true, 'Peacemaker should break up a brawl between two other villagers');
  assert.strictEqual(rival.combatTargetId, 0, 'Rival brawl should be cleared');
  assert.strictEqual(other.combatTargetId, 0, 'Other brawl should be cleared');
  console.log('[PASS] 4. Peacemaker self-exclusion fix verified (skips own fights, breaks up others)');
}

// 5. Outcast Desperation AI (Tier 0 cautious -> Tier 1 bold -> Tier 2 stand & brawl Guard)
{
  const w = makeTestWorld();
  const exile = new Sim.NPC(1, 'Outcast Vex', 30, 30, { ageDays: 28, calling: 'Drifter' });
  exile.isExiled = true;
  exile.exileMission = { type: 'pilfer', targetX: 40, targetY: 30, startTick: 490, completed: false };
  const civ = new Sim.NPC(2, 'Civ Mara', 33, 30, { ageDays: 24, calling: 'Villager' });
  const guard = new Sim.NPC(3, 'Guard Tor', 34, 30, { ageDays: 30, calling: 'Watchman' });
  guard.hp = 100;

  // Tier 0: stable psyche >= 50, fed, warm -> flees on civilian sight
  exile.psyche = 70; exile.hunger = 80; exile.warmth = 80;
  exile.fleeingToOutlands = false; exile.combatTargetId = 0;
  assert.strictEqual(exile.getOutcastDesperationTier(), 0, 'Expected Tier 0 for stable outcast');
  w._lastAlertedExileTick = {};
  w.triggerExileSpottedAlert(civ, exile, [exile, civ], () => {});
  assert.strictEqual(exile.fleeingToOutlands, true, 'Tier 0 outcast must flee when spotted by civilian');

  // Tier 1: hungry or psyche < 50 -> ignores civilian witness, flees close Guard
  exile.psyche = 40; exile.hunger = 35; exile.warmth = 70;
  exile.fleeingToOutlands = false; exile.combatTargetId = 0; exile._lastExileAlertTick = -9999;
  w._lastAlertedExileTick = {};
  assert.strictEqual(exile.getOutcastDesperationTier(), 1, 'Expected Tier 1 for hungry/low-psyche outcast');
  assert.strictEqual(exile.canExileApproachTown(w, [exile, civ]), true, 'Tier 1 outcast can approach town');
  w.triggerExileSpottedAlert(civ, exile, [exile, civ], () => {});
  assert.strictEqual(exile.fleeingToOutlands, false, 'Tier 1 outcast must ignore civilian spotter and keep raiding');

  exile._lastExileAlertTick = -9999; w._lastAlertedExileTick = {};
  w.triggerExileSpottedAlert(guard, exile, [exile, civ, guard], () => {});
  assert.strictEqual(exile.fleeingToOutlands, true, 'Tier 1 outcast must pull back when Guard intercepts');

  // Tier 2: starving/critical cold/psyche < 25 -> disables border-flee and brawls Guard!
  exile.psyche = 20; exile.hunger = 15; exile.warmth = 60;
  exile.fleeingToOutlands = true; exile.combatTargetId = 0; exile._lastExileAlertTick = -9999;
  w._lastAlertedExileTick = {};
  assert.strictEqual(exile.getOutcastDesperationTier(), 2, 'Expected Tier 2 for starving/desperate outcast');
  w.triggerExileSpottedAlert(guard, exile, [exile, civ, guard], () => {});
  assert.strictEqual(exile.fleeingToOutlands, false, 'Tier 2 outcast must disable border-flee');
  assert.strictEqual(exile.combatTargetId, guard.id, 'Tier 2 outcast must stand and brawl intercepting Guard');
  assert.strictEqual(exile.isNonLethalBrawl, true, 'Tier 2 outcast Guard clash should start as brawl');
  console.log('[PASS] 5. Outcast Desperation AI verified (Tier 0 flee -> Tier 1 ignore civ/flee Guard -> Tier 2 brawl Guard)');
}

console.log('\nALL v2.8.13 ANVIL-DROP, PEACEMAKER & OUTCAST TESTS PASSED (5/5)');
