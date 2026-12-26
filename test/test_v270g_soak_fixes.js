#!/usr/bin/env node
'use strict';

// test_v270g_soak_fixes.js — Verification suite for v2.7.0g Gaol Remand, Births, Role Integrity & Soak Polish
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
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js',
  'src/renderer.js', 'src/ui.js', 'src/main.js'
];

// 1. Syntax check & version tags
for (const rel of SRC_ORDER) {
  const full = path.join(ROOT, rel);
  new vm.Script(fs.readFileSync(full, 'utf8'), { filename: full });
}
for (const rel of SRC_ORDER) {
  if (rel === 'src/ui.js' || rel === 'src/main.js') continue;
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
const Sim = global.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.8.4a</title>'));
assert(html.includes('style.css?v=288'));
for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=288`), `Missing ${rel}?v=288`);
assert(!html.includes('?v=277'));
console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.0b & ?v=288 verified');

function makeFlatWorld() {
  const w = new Sim.World(null, { skipGenerate: true });
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      w.setTile(x, y, T.GRASS, null, null, true);
      w.grid[y][x].temp = 15;
    }
  }
  w.day = 32;
  w.tickCount = 26000;
  return w;
}

function buildEnclosedRoom(w, x0, y0, x1, y1, wallTile, doorX, doorY) {
  for (let x = x0; x <= x1; x++) {
    w.setTile(x, y0, wallTile, null, null, true);
    w.setTile(x, y1, (x === doorX && y1 === doorY) ? T.WOOD_DOOR : wallTile, null, null, true);
  }
  for (let y = y0 + 1; y < y1; y++) {
    w.setTile(x0, y, wallTile, null, null, true);
    w.setTile(x1, y, wallTile, null, null, true);
    for (let x = x0 + 1; x < x1; x++) w.setTile(x, y, T.WOOD_FLOOR, null, null, true);
  }
}

// 2. Remand-to-Imprisonment handoff keeps convict confined and emits [IMPRISONED]
{
  const w = makeFlatWorld();
  buildEnclosedRoom(w, 20, 20, 24, 24, T.STONE_WALL, 22, 24);
  w.recalculateRooms();
  const est = w.estates[0];
  w.gaolEstateId = est.id;
  w.gaol = { estateId: est.id, roomId: est.roomIds[0], cellX: 22, cellY: 22, bedX: 21, bedY: 22, doorX: 22, doorY: 24 };

  const kristen = new Sim.NPC(1, 'Kristen', 22, 22, { isFemale: 1 });
  kristen.dna.aggression = 0.25;
  const watch = new Sim.NPC(2, 'Halvard', 22, 25, { isFemale: 0, calling: 'Watchman' });
  const acc2 = new Sim.NPC(3, 'Maren', 23, 25, { isFemale: 1 });
  const acc3 = new Sim.NPC(4, 'Tove', 21, 25, { isFemale: 1 });
  [watch, acc2, acc3].forEach((a) => { a.dna.empathy = 0.95; a.dna.aggression = 0.05; });
  const npcs = [kristen, watch, acc2, acc3];
  w._npcsRef = npcs;

  // Remand suspect in cell pending autopsy
  const c = w.openMurderCase({
    id: 1, crimeType: 'murder', victimId: 99, victimName: 'Ove', killerId: kristen.id, x: 22, y: 22, tickCreated: 24000
  });
  const logs = [];
  const logRecs = [];
  const origRec = Sim.Logger.record.bind(Sim.Logger);
  Sim.Logger.record = (cat, msg, data, ww) => { logRecs.push({ cat, msg, data }); return origRec(cat, msg, data, ww); };
  try {
    w.initiateGaolArrest(kristen, 2, "Ove's murder", watch, npcs, (m) => logs.push(m), { shortDetention: true, remandCaseId: c.id, immediate: true });
    assert.strictEqual(kristen.isImprisoned, true);
    assert.strictEqual(kristen.remandCaseId, c.id);
    assert.strictEqual(w.stats.imprisonments, 0, 'Remand alone must not increment imprisonments');

    // Complete autopsy & convene verdict -> Imprisonment
    c.coronerVerdict = 'homicide';
    c.custodyStage = 'released_for_burial';
    c.remandedSuspectId = kristen.id;
    c._mootHearingDone = true;
    w.recordCaseAnchor(c.id, kristen.id, 'eyewitness');
    [watch, acc2, acc3].forEach((a) => { a.suspicion[c.id] = { [kristen.id]: 1.0 }; });
    w.tickCount += 12;
    w.evaluateTribunals(npcs, (m) => logs.push(m));

    assert.strictEqual(c.resolved, true, 'Case must resolve');
    assert.strictEqual(kristen.isImprisoned, true, 'Convict must stay confined in Stone Gaol');
    assert.strictEqual(kristen.remandCaseId, 0, 'remandCaseId must clear on post-conviction handoff');
    assert.strictEqual(kristen.jailShortDetention, false, 'Post-conviction sentence must not remain short detention');
    assert(kristen.jailTicksRemaining >= 24 * (Sim.CONFIG.TICKS_PER_HOUR || 35) * 3, 'Must receive full multi-day sentence');
    assert.strictEqual(w.stats.imprisonments, 1, 'stats.imprisonments must increment on verdict handoff');
    assert(logRecs.some((r) => r.cat === 'IMPRISONED' && r.data && r.data.subtype === 'imprisoned'), 'Must emit IMPRISONED logger event');
    assert(logs.some((m) => m.startsWith('IMPRISONED!')), 'Must emit IMPRISONED chronicle log');

    // Verify poaching short detention logs poaching_arrest subtype
    const poacher = new Sim.NPC(5, 'Ulf', 22, 25, { isFemale: 0, traits: ['poacher'] });
    npcs.push(poacher);
    w.imprisonConvict(poacher, 1, 'poaching', watch, npcs, (m) => logs.push(m), { shortDetention: true });
    assert(logRecs.some((r) => r.cat === 'GAOL' && r.data && r.data.subtype === 'poaching_arrest' && r.data.convict === 'Ulf'), 'Poaching arrest must log poaching_arrest subtype');
  } finally {
    Sim.Logger.record = origRec;
  }
  console.log('PASS 2: Remand-to-Imprisonment handoff & poaching_arrest subtype verified');
}

// 3. Births demographic cliff fix: Stage 3 Sworn Bond (incl. Commonfolk spouse) with smoked meat/grain reserves conceives
{
  const w = makeFlatWorld();
  buildEnclosedRoom(w, 10, 10, 14, 14, T.WOOD_WALL, 12, 14);
  w.recalculateRooms();
  const est = w.estates[0];
  w.stats.storedSmokedMeat = 20;
  w.stats.storedGrain = 10;
  w.season = 'Summer';

  const a = new Sim.NPC(1, 'Alden', 12, 12, { isFemale: 0, ageDays: 22 });
  const b = new Sim.NPC(2, 'Bryn', 13, 12, { isFemale: 1, ageDays: 22, isCommonfolk: true });
  a.homeRoomId = est.roomIds[0]; b.homeRoomId = est.roomIds[0];
  a.houseX = 12; a.houseY = 12; b.houseX = 12; b.houseY = 12;
  a.bondStage = 3; b.bondStage = 3;
  a.partnerId = b.id; b.partnerId = a.id;
  a.bondPartnerId = b.id; b.bondPartnerId = a.id;
  a.reproCooldown = 0; b.reproCooldown = 0;
  a.hp = 65; b.hp = 65;
  a.hunger = 55; b.hunger = 55;
  a.warmth = 52; b.warmth = 52;
  const npcs = [a, b];
  w._npcsRef = npcs;

  const born = a.tryReproduce(w, npcs, () => {});
  assert.strictEqual(born, true, 'Sworn Bond couple with private home & smoked meat/grain reserves must conceive');
  assert.strictEqual(npcs.length, 3, 'Newborn child should be pushed to npcs');
  assert.strictEqual(npcs[2].getStage(), 'Child');
  console.log('PASS 3: Births fix verified (Stage 3 Sworn Bond w/ Commonfolk spouse + smokedMeat/grain conceived child)');
}

// 4. Role integrity: Watchman blocked from annex_sabotage & short-jailed Tavernkeep not duplicated
{
  const w = makeFlatWorld();
  buildEnclosedRoom(w, 30, 30, 34, 34, T.WOOD_WALL, 32, 34);
  w.recalculateRooms();
  const est = w.estates[0];
  w.tavernEstateId = est.id;
  w.tavern = { estateId: est.id, roomId: est.roomIds[0], doorX: 32, doorY: 34, hearthX: 31, hearthY: 32 };

  const wm = new Sim.NPC(1, 'Garrick', 32, 35, { isFemale: 0, calling: 'Watchman', traits: ['vengeful', 'brawler'] });
  wm.dna.aggression = 0.95;
  const rival = new Sim.NPC(2, 'Torsten', 40, 40, { isFemale: 0 });
  rival.homeRoomId = est.roomIds[0];
  rival.houseX = 32; rival.houseY = 32;
  wm.turfFeuds[rival.id] = 10;
  const npcs = [wm, rival];
  w._npcsRef = npcs;
  assert.strictEqual(wm.tryTurfWarRetaliation(w, npcs, () => {}), false, 'Active Watchman must not run annex_sabotage');

  // Short-jailed Tavernkeep must not spawn a duplicate Tavernkeep
  const tk = new Sim.NPC(3, 'Meadric', 32, 32, { isFemale: 0, calling: 'Tavernkeep' });
  tk.isImprisoned = true;
  tk.jailShortDetention = true;
  tk.remandCaseId = 0;
  const vill = new Sim.NPC(4, 'Hilda', 35, 35, { isFemale: 1, calling: 'Villager' });
  const r2 = [wm, rival, tk, vill];
  w.evaluateCivicCallingVacancies(r2, () => {});
  assert.strictEqual(r2.filter((n) => n.calling === 'Tavernkeep').length, 1, 'Short-detained Tavernkeep must not trigger duplicate backfill');
  console.log('PASS 4: Watchman annex_sabotage block & short-arrest Tavernkeep protection verified');
}

// 5. Wilds hunting (estateId === 0) never flags poaching & Year 2 rollover always rolls non-zero festival mask
{
  const w = makeFlatWorld();
  const nonHunter = new Sim.NPC(1, 'Skadi', 50, 50, { isFemale: 1, calling: 'Villager', traits: ['poacher'] });
  nonHunter.inventory.rawMeat = 0;
  nonHunter.hp = 100;
  const witness = new Sim.NPC(2, 'Halvard', 51, 50, { isFemale: 0, calling: 'Watchman' });
  const npcs = [nonHunter, witness];
  w._npcsRef = npcs;
  w.wildlife[0] = { slot: 0, id: 1, active: true, kind: 'deer', x: 50, y: 51, rx: 50, ry: 51, tx: 50, ty: 51, hp: 5, maxHp: 20, state: 'grazing', moveCd: 0, fleeTicks: 0, facing: 1, targetedById: 0, spawnDay: 1 };
  const logs = [];
  nonHunter.tryHuntWildGame(w, npcs, (m) => logs.push(m));
  assert.strictEqual(w.stats.poachings || 0, 0, 'Hunting on unowned wilds (estateId === 0) must not count as poaching');
  assert(!logs.some((m) => m.includes('POACHING')), 'No POACHING log allowed on unowned wilds');

  // Year 2 festival rollover across 20 deterministic trials
  Sim.withSeededRandom('festival-y2-v270g', () => {
    for (let i = 0; i < 20; i++) {
      w.day = 29;
      w.year = 1;
      w.festivalMaskYear = 1;
      w.yearFestivalMask = 0;
      w.updateSeasonFromDay(false);
      assert.strictEqual(w.year, 2);
      assert(w.yearFestivalMask > 0 && w.yearFestivalMask <= 15, `Year 2 must roll non-zero yearFestivalMask, got ${w.yearFestivalMask}`);
    }
  });
  console.log('PASS 5: Wilds hunting (estateId=0) clean & Year 2 festival mask non-zero across 20 trials');
}

// 6. Food-delivery target lock & Watch dispatch priority suppression
{
  const w = makeFlatWorld();
  const carer = new Sim.NPC(1, 'Alden', 20, 20, { isFemale: 0 });
  carer.inventory.rations = 4;
  carer.hunger = 90;
  const needyA = new Sim.NPC(2, 'Maren', 24, 20, { isFemale: 1 });
  needyA.hunger = 30;
  const needyB = new Sim.NPC(3, 'Torsten', 22, 20, { isFemale: 0 });
  needyB.hunger = 15; // hungrier & closer!
  const npcs = [carer, needyA, needyB];
  w._npcsRef = npcs;

  // Lock onto needyA first
  carer._foodDeliveryTargetId = needyA.id;
  carer.tryGiftFood(w, npcs, () => {});
  assert.strictEqual(carer.action, 'Bringing food to Maren', 'Must stay locked onto Maren despite closer/hungrier Torsten');
  assert.strictEqual(carer._foodDeliveryTargetId, needyA.id);

  // Sim.Save round-trip preserves _foodDeliveryTargetId
  const saved = Sim.Save.serialize(w, npcs);
  const loaded = Sim.Save.deserialize(saved);
  assert.strictEqual(loaded.npcs[0]._foodDeliveryTargetId, needyA.id, 'Sim.Save must persist _foodDeliveryTargetId');

  // Watch dispatch suppresses Frostward Tonic shelf fetch & entertainment props
  const wm = new Sim.NPC(4, 'Halvard', 10, 10, { isFemale: 0, calling: 'Watchman' });
  wm.warmth = 45;
  wm.fun = 20;
  w.ambientTemp = -5;
  w.season = 'Winter';
  w.watchDispatchUntil = w.tickCount + 120;
  wm.patrolTarget = { dispatchTargetId: 2, dispatchKind: 'thief' };
  assert.strictEqual(wm.hasActiveWatchPriority(w), true);
  assert.strictEqual(wm.stepEntertainmentPropVisit(w, npcs, () => {}), false, 'Watch dispatch must suppress entertainment props');
  assert.strictEqual(wm.tryUseOrDrawRemedy(w, npcs, () => {}), false, 'Watch dispatch must suppress Frostward Tonic shelf detours');
  console.log('PASS 6: _foodDeliveryTargetId lock (incl. Sim.Save) & Watch dispatch priority suppression verified');
}

console.log('\nALL v2.7.0g SOAK FIX TESTS PASSED (6/6)!');
