'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v2818_player_agency.js — Verification suite for v2.8.18 (?v=307):
//   1. All 25 src/*.js parse cleanly via vm.Script; BUILD_VERSION === 'v2.8.18'; index.html ?v=307
//   2. Divine Smite: causeOfDeath='divine_smite', non-murder, 15d CD, leader_lost syndicate dismantle,
//      witness scatter/psyche hit, rival schadenfreude, DVR vignette, Chronicle entry, scorch mark
//   3. Player-thrown tomato at pilloried villager (throwerId=-1, hits++, embarrassment tick)
//   4. Toss Shiny Coin (walkable check, 1d CD, villager pickup +1c, rival/greedy scuffle check)
//   5. Stoke Fire & Shake Berry Bush (fuel/temp/warmth boost; 1-2 berries + 2d per-bush CD)
//   6. All 3 Town Decrees (independent 4d CDs, active timers/anchors, Sim.Save round-trip)
//   7. First-click UI tip 'player_decrees_smite' exists

const ROOT = path.resolve(__dirname, '..');
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui_tips.js', 'src/ui.js', 'src/main.js'
];

function createSimContext(seed = 101) {
  let s = seed >>> 0;
  const seededRandom = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const seededMath = Object.create(Math);
  seededMath.random = seededRandom;

  const ctx = {
    console, Math: seededMath, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
    Map, Set, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array,
    btoa: (str) => Buffer.from(str, 'binary').toString('base64'),
    atob: (str) => Buffer.from(str, 'base64').toString('binary'),
    performance: { now: () => 1000 },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (let i = 0; i < SRC_ORDER.length - 3; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
    vm.runInContext(code, ctx, { filename: SRC_ORDER[i] });
  }
  return ctx;
}

function clearFlatPatch(world, x0, y0, x1, y1) {
  const T = world._T;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false; t.roomId = 0; t.playerPropId = 0; t.playerPropKind = '';
      t.onFire = false; t.crimeScene = null;
    }
  }
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 25 src/*.js parse cleanly, BUILD_VERSION=v2.8.18, index.html ?v=307', () => {
  for (const rel of SRC_ORDER) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    new vm.Script(code, { filename: rel });
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.18</title>'), 'index.html title should be v2.8.18');
  const v307Matches = html.match(/\?v=307/g) || [];
  assert.strictEqual(v307Matches.length, 26, `Expected 26 ?v=307 tags, got ${v307Matches.length}`);
  assert(!html.includes('?v=306'), 'index.html should not retain stale ?v=306 tags');
  const ctx = createSimContext(101);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.8.18');
});

test('2. Divine Smite: non-murder, 15d CD, syndicate leader_lost, witness/rival reactions, DVR & log', () => {
  const ctx = createSimContext(201);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(40, 32);
  world._T = T;
  clearFlatPatch(world, 2, 2, 37, 29);
  world.day = 5;
  world.tickCount = 1000;

  const kingpin = new Sim.NPC(1, 'Malakor', 20, 15, { ageDays: 35 });
  const witness = new Sim.NPC(2, 'Maren', 22, 15, { ageDays: 24 });
  const rival = new Sim.NPC(3, 'Torin', 24, 15, { ageDays: 28 });
  const npcs = [kingpin, witness, rival];
  for (const n of npcs) { n.alive = true; n._world = world; n._npcs = npcs; }
  world._npcsRef = npcs;

  // Give rival a grudge against kingpin
  rival.mood = 50;
  rival.adjustTrust(kingpin.id, -0.55);
  const rivalMoodBefore = rival.mood;
  const witnessPsycheBefore = witness.psyche;

  // Active syndicate led by kingpin
  const syn = { id: 1, kind: 'syndicate', name: 'Black Ledger', leaderId: 1, memberIds: [1, 2], exposedMemberIds: [], active: true, collapsed: false };
  kingpin.societyId = 1;
  kingpin.societyRank = 'leader';
  world.societies = [syn];

  const logs = [];
  const emitLog = (msg, cat) => logs.push({ msg, cat });
  const res = world.triggerDivineSmite(kingpin, npcs, emitLog);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(kingpin.alive, false);
  assert.strictEqual(kingpin.causeOfDeath, 'divine_smite');
  assert.strictEqual(world.activeCases.length, 0, 'Divine Smite must NOT open a murder case');
  const cs = world.crimeScenes.find((c) => c && c.victimId === kingpin.id);
  assert(cs && cs.isNaturalCorpse === true && cs.killerId === 0, 'Corpse must be non-murder');
  assert.strictEqual(syn.active, false, 'Syndicate must dismantle on leader_lost');
  assert(logs.some((e) => e.msg === 'SMITTEN! A bolt from a clear sky struck down Malakor where they stood.'), 'Exact SMITTEN! Chronicle entry required');
  assert(res.vignetteId > 0, 'Divine Smite must emit a forced DVR vignette');
  assert(world.smiteStrikes.some((s) => s.active && s.x === 20 && s.y === 15), 'Smite VFX recorded');
  assert(world.scorchMarks.some((m) => m.active && m.x === 20 && m.y === 15 && m.endTick === 1000 + 3 * 840), '3-day scorch mark recorded');
  assert(witness.psyche < witnessPsycheBefore, 'Witness must receive psyche jolt');
  assert(witness.fleeTarget && witness.fleeTarget.ticks > 0, 'Witness must scatter briefly');
  assert(rival.mood > rivalMoodBefore, 'Rival must receive schadenfreude mood boost');
  assert.strictEqual(rival.griefTimer, 0, 'Rival must not grieve smitten enemy');

  // 15-day cooldown enforced
  assert.strictEqual(world.getDivineSmiteCooldownTicks(), 15 * 840);
  const res2 = world.triggerDivineSmite(witness, npcs, emitLog);
  assert.strictEqual(res2.ok, false);
  assert.strictEqual(res2.reason, 'cooldown');
  assert.strictEqual(witness.alive, true);
});

test('3. Player-thrown tomato hits pilloried villager cleanly without crashing', () => {
  const ctx = createSimContext(202);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(32, 28);
  world._T = T;
  clearFlatPatch(world, 2, 2, 29, 25);
  world.civicMarks = 100;
  world.placePlayerProp('pillory', 15, 15, []);

  const culprit = new Sim.NPC(1, 'Pip', 15, 15, { ageDays: 22 });
  culprit.alive = true; culprit.mood = 50; culprit.psyche = 60;
  world.lockInPillory(culprit, 'petty theft', null, [culprit], null, { x: 15, y: 15 }, 200);
  const tr = world.throwPlayerTomato(culprit, [culprit], null);
  assert.strictEqual(tr.ok, true);
  assert.strictEqual(culprit.pilloryTomatoesHit, 1);
  assert(culprit.mood < 50, 'Tomato hit causes tiny embarrassment mood tick');
  assert(world.tomatoThrows.some((tm) => tm.active && tm.throwerId === -1 && tm.targetId === culprit.id), 'Player tomato throw enqueued in VFX pool');
});

test('4. Toss Shiny Coin validates terrain, enforces 1d CD, villager pickup & scuffle', () => {
  const ctx = createSimContext(203);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(32, 28);
  world._T = T;
  clearFlatPatch(world, 2, 2, 29, 25);
  world.setTile(10, 10, T.WATER);

  assert.strictEqual(world.tossShinyCoin(10, 10, []).ok, false, 'Water tile rejected for coin toss');
  const tossed = world.tossShinyCoin(15, 15, []);
  assert.strictEqual(tossed.ok, true);
  assert.strictEqual(world._activeDroppedCoinCount, 1);
  assert.strictEqual(world.tossShinyCoin(16, 15, []).reason, 'cooldown', '1d cooldown enforced');

  const n1 = new Sim.NPC(1, 'Garrick', 15, 15, { ageDays: 25, traits: ['covetous', 'brawler'] });
  const n2 = new Sim.NPC(2, 'Oskar', 16, 15, { ageDays: 26, traits: ['covetous'] });
  n1.alive = true; n2.alive = true; n1.coins = 0; n2.coins = 0;
  const npcs = [n1, n2];
  n1._npcs = npcs; n2._npcs = npcs;
  const logs = [];
  assert.strictEqual(n1.stepDroppedCoinSeek(world, npcs, (m) => logs.push(m)), true);
  assert.strictEqual(n1.coins, 1, 'Villager gained +1 coin');
  assert.strictEqual(world._activeDroppedCoinCount, 0, 'Coin cleared after pickup');
  assert(n1.combatTargetId === n2.id, 'Greedy brawler triggers coin scuffle with rival nearby');
  assert(logs.some((m) => m.includes('COIN SCUFFLE!')), 'Scuffle logged to Chronicle');
});

test('5. Stoke Fire boosts temp/fuel/warmth; Shake Berry Bush yields 1-2 berries on 2d CD', () => {
  const ctx = createSimContext(204);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(32, 28);
  world._T = T;
  clearFlatPatch(world, 2, 2, 29, 25);
  world.setTile(12, 12, T.CAMPFIRE);
  const fire = world.grid[12][12];
  fire.fuel = 40;
  fire.temp = 120;

  const npc = new Sim.NPC(1, 'Bryn', 13, 12, { ageDays: 23 });
  npc.alive = true; npc.warmth = 40; npc.inventory.berries = 0;
  const sr = world.stokeFireAt(12, 12, [npc]);
  assert.strictEqual(sr.ok, true);
  assert(fire.fuel > 40 && fire.temp > 120, 'Fire fuel and temp increased');
  assert(npc.warmth > 40, 'Nearby villager warmed');

  world.setTile(14, 12, T.BERRY_BUSH);
  const br = world.shakeBerryBushAt(14, 12, [npc]);
  assert.strictEqual(br.ok, true);
  assert(br.berries === 1 || br.berries === 2, `Expected 1-2 berries, got ${br.berries}`);
  assert.strictEqual(npc.inventory.berries, br.berries, 'Nearby villager received shaken berries');
  assert.strictEqual(world.shakeBerryBushAt(14, 12, [npc]).reason, 'cooldown', '2d per-bush cooldown enforced');
});

test('6. All 3 Town Decrees activate cleanly, enforce 4d CDs & round-trip in Sim.Save', () => {
  const ctx = createSimContext(205);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(36, 30);
  world._T = T;
  clearFlatPatch(world, 2, 2, 33, 27);
  world.tickCount = 500;
  const logs = [];
  const emitLog = (m, c) => logs.push({ m, c });

  const d1 = world.enactTavernRoundDecree([], emitLog);
  assert.strictEqual(d1.ok, true);
  assert.strictEqual(world.enactTavernRoundDecree([], emitLog).reason, 'cooldown');

  const d2 = world.enactPlazaBellDecree([], emitLog);
  assert.strictEqual(d2.ok, true);
  assert(world.inBounds(d2.x, d2.y));
  assert.strictEqual(world.enactPlazaBellDecree([], emitLog).reason, 'cooldown');

  const d3 = world.enactPatrolSurgeDecree(18, 14, [], emitLog);
  assert.strictEqual(d3.ok, true);
  assert.strictEqual(world.playerDecrees.patrolSurgeUntil, 500 + 2 * 840);
  assert.strictEqual(world.enactPatrolSurgeDecree(18, 14, [], emitLog).reason, 'cooldown');

  const saved = Sim.Save.serialize(world, [], 'v2818_test');
  const loaded = Sim.Save.deserialize(saved);
  assert.strictEqual(loaded.world.playerDecrees.patrolSurgeX, 18);
  assert.strictEqual(loaded.world.playerDecrees.patrolSurgeY, 14);
  assert.strictEqual(loaded.world.playerDecrees.tavernRoundCooldownUntil, 500 + 4 * 840);
  assert.strictEqual(loaded.world.playerDecrees.plazaBellCooldownUntil, 500 + 4 * 840);
  assert(logs.length === 3, 'All 3 decrees emitted Chronicle logs');
});

test('7. First-click UI tip player_decrees_smite exists in src/ui_tips.js', () => {
  const ctx = createSimContext(206);
  const tipsCode = fs.readFileSync(path.join(ROOT, 'src/ui_tips.js'), 'utf8');
  vm.runInContext(tipsCode, ctx, { filename: 'src/ui_tips.js' });
  const tip = ctx.Sim.UITips.TIPS.player_decrees_smite;
  assert(tip && tip.title && tip.body, 'player_decrees_smite tip must have title and body');
});

console.log(`\nALL ${passed}/7 v2.8.18 PLAYER AGENCY TESTS PASSED!`);
