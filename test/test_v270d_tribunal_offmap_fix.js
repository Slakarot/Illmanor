#!/usr/bin/env node
'use strict';

// test_v270d_tribunal_offmap_fix.js — Regression test for v2.7.0d TRIBUNAL CONVENED infinite loop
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

// 1. Parse all 24 src/*.js files cleanly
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
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a');

function setupScenario(suspectStartsOffMap) {
  const w = new Sim.World(null, { skipGenerate: true });
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      w.setTile(x, y, T.GRASS, null, null, true);
    }
  }
  w.day = 6;
  w.tickCount = 4200;
  w.mootEstateId = 1;
  w.mootHall = { daisX: 30, daisY: 30, urnX: 30, urnY: 31, roomId: 1 };

  const npcs = [];
  const suspect = new Sim.NPC(1, 'Gifford', 1, 1, { isFemale: 0, ageDays: 28, calling: 'Villager' });
  suspect.isExiled = true;
  suspect.isOffMap = suspectStartsOffMap;
  if (!suspectStartsOffMap) {
    suspect.x = 12;
    suspect.y = 12;
  }
  npcs.push(suspect);

  for (let i = 2; i <= 6; i++) {
    const a = new Sim.NPC(i, `Citizen${i}`, 30 + (i % 3), 30 + Math.floor(i / 3), { isFemale: i % 2, ageDays: 25, calling: i === 2 ? 'Watchman' : 'Villager' });
    a.alive = true;
    npcs.push(a);
  }
  w._npcsRef = npcs;

  const c = w.openMurderCase({
    id: 1,
    crimeType: 'murder',
    victimId: 99,
    victimName: 'Ariel',
    killerId: suspect.id,
    x: 30,
    y: 30,
    tickCreated: 3000
  });
  c.coronerVerdict = 'homicide';
  c.custodyStage = 'released_for_burial';
  w.recordCaseAnchor(c.id, suspect.id, 'eyewitness');
  for (let i = 1; i < npcs.length; i++) {
    npcs[i].suspicion[c.id] = { [suspect.id]: 1.0 };
  }
  return { w, npcs, suspect, c };
}

// 2. Off-map exiled suspect must resolve in absentia with 0 "TRIBUNAL CONVENED" spam
{
  const { w, npcs, suspect, c } = setupScenario(true);
  const logs = [];
  const log = (m) => logs.push(m);
  for (let t = 0; t < 48; t++) {
    w.tickCount++;
    if (w.activeTribunalHearing) w.stepActiveTribunalHearing(npcs, log);
    if (w.tickCount % 12 === 0) w.evaluateTribunals(npcs, log);
  }
  const convened = logs.filter((m) => m.includes('TRIBUNAL CONVENED'));
  assert.strictEqual(convened.length, 0, `Expected 0 TRIBUNAL CONVENED logs for off-map exile, got ${convened.length}`);
  assert.strictEqual(c.resolved, true, 'Case against off-map exile must resolve in absentia');
  assert.strictEqual(w.activeTribunalHearing, null, 'activeTribunalHearing must remain null');
  for (let i = 1; i < npcs.length; i++) {
    assert.notStrictEqual(npcs[i].combatTargetId, suspect.id, 'Watchmen/accusers must not chase off-map exile');
  }
  console.log('PASS 2: Off-map exiled suspect resolved in absentia (0 TRIBUNAL CONVENED, 0 ghost chases)');
}

// 3. Suspect flees off-map mid-hearing: convenes once, then resolves in absentia cleanly
{
  const { w, npcs, suspect, c } = setupScenario(false);
  const logs = [];
  const log = (m) => logs.push(m);
  w.tickCount = 4212;
  w.evaluateTribunals(npcs, log);
  assert(w.activeTribunalHearing, 'Expected hearing to convene while suspect is on-map');
  assert.strictEqual(logs.filter((m) => m.includes('TRIBUNAL CONVENED')).length, 1);

  // Accused escapes off-map mid-hearing
  suspect.isOffMap = true;
  for (let t = 0; t < 48; t++) {
    w.tickCount++;
    if (w.activeTribunalHearing) w.stepActiveTribunalHearing(npcs, log);
    if (w.tickCount % 12 === 0) w.evaluateTribunals(npcs, log);
  }
  const convened = logs.filter((m) => m.includes('TRIBUNAL CONVENED'));
  assert.strictEqual(convened.length, 1, `Expected exactly 1 TRIBUNAL CONVENED log, got ${convened.length}`);
  assert.strictEqual(c.resolved, true, 'Case must resolve in absentia when accused flees off-map mid-hearing');
  assert.strictEqual(w.activeTribunalHearing, null, 'activeTribunalHearing must clear cleanly');
  console.log('PASS 3: Mid-hearing off-map escape resolved in absentia (1 TRIBUNAL CONVENED, no loop)');
}

// 4. v2.7.0e: Squatter brawl eviction ejects outdoors, sets cooldown & respects Peacemaker truce
{
  const w = new Sim.World(null, { skipGenerate: true });
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) w.setTile(x, y, T.GRASS, null, null, true);
  }
  w.tickCount = 5000;
  // Build a simple walled estate #2 at (20..24, 20..24) with door at (22, 24)
  for (let x = 20; x <= 24; x++) {
    w.setTile(x, 20, T.WOOD_WALL, null, null, true);
    w.setTile(x, 24, x === 22 ? T.WOOD_DOOR : T.WOOD_WALL, null, null, true);
  }
  for (let y = 21; y <= 23; y++) {
    w.setTile(20, y, T.WOOD_WALL, null, null, true);
    w.setTile(24, y, T.WOOD_WALL, null, null, true);
  }
  for (let y = 21; y <= 23; y++) {
    for (let x = 21; x <= 23; x++) w.setTile(x, y, T.WOOD_FLOOR, null, null, true);
  }
  w.recalculateRooms();
  const est = w.estates[0];
  assert(est, 'Expected estate to be created');

  const owner = new Sim.NPC(1, 'Marenna', 22, 25, { isFemale: 1, traits: ['brawler'] });
  owner.homeRoomId = est.roomIds[0];
  owner.hp = 100;
  const squatter = new Sim.NPC(2, 'Salome', 22, 22, { isFemale: 1, calling: 'Drifter' });
  squatter.homeRoomId = 0;
  squatter.calling = 'Drifter';
  squatter.squatEstateId = est.id;
  squatter.hp = 100;
  const npcs = [owner, squatter];
  w._npcsRef = npcs;

  const logs = [];
  const log = (m) => logs.push(m);
  const fired = owner.checkInheritedEstateSquatter(w, npcs, log);
  assert.strictEqual(fired, true, 'Owner should confront indoor squatter');
  assert.strictEqual(owner.combatTargetId, squatter.id, 'Brawl should target squatter');
  assert.strictEqual(squatter.combatTargetId, owner.id, 'Squatter should fight back');
  const sqTileAfter = w.grid[squatter.y][squatter.x];
  assert(!sqTileAfter.isIndoors, `Squatter must be ejected outdoors before brawl (pos=${squatter.x},${squatter.y})`);
  assert(owner._evictingSquatterUntil >= w.tickCount + 100, 'Eviction cooldown must be stamped');

  // Simulate Peacemaker breaking up brawl and squatter stepping back indoors
  owner.combatTargetId = 0;
  squatter.combatTargetId = 0;
  w.recordBrawlTruce(owner, squatter, 300);
  squatter.x = 22;
  squatter.y = 22;
  squatter.squatEstateId = est.id;

  // Within cooldown -> no repeat eviction
  w.tickCount += 10;
  assert.strictEqual(owner.checkInheritedEstateSquatter(w, npcs, log), false, 'Cooldown must block repeat eviction');

  // After cooldown expires, truce still prevents re-brawling and quietly pushes squatter out
  w.tickCount += 150;
  assert.strictEqual(owner.checkInheritedEstateSquatter(w, npcs, log), false, 'Active truce must block repeat eviction brawl');
  assert.strictEqual(owner.combatTargetId, 0, 'Truce must prevent starting combat');
  assert(!w.grid[squatter.y][squatter.x].isIndoors, 'Truce check must quietly relocate squatter outdoors');
  assert.strictEqual(logs.filter((m) => m.includes('SQUATTER EVICTION!')).length, 1, 'Expected exactly 1 SQUATTER EVICTION log');
  console.log('PASS 4: Squatter brawl ejects outdoors, sets cooldown & respects Peacemaker truce (1 log total)');
}

// 5. v2.7.0f: Mead Hall doorway is NOT inside tavern; freezing evacuee steps indoors to the lit hearth
{
  const w = new Sim.World(null, { skipGenerate: true });
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) w.setTile(x, y, T.GRASS, null, null, true);
  }
  w.tickCount = 6000;
  // Build enclosed 7x5 Mead Hall at x=20..26, y=20..24 with door at (23,24) and lit hearth at (21,22)
  for (let x = 20; x <= 26; x++) {
    w.setTile(x, 20, T.STONE_WALL, null, null, true);
    w.setTile(x, 24, x === 23 ? T.WOOD_DOOR : T.STONE_WALL, null, null, true);
  }
  for (let y = 21; y <= 23; y++) {
    w.setTile(20, y, T.STONE_WALL, null, null, true);
    w.setTile(26, y, T.STONE_WALL, null, null, true);
  }
  for (let y = 21; y <= 23; y++) {
    for (let x = 21; x <= 25; x++) w.setTile(x, y, T.WOOD_FLOOR, null, null, true);
  }
  w.setTile(21, 22, T.HEARTH, null, null, true);
  w.grid[22][21].fuel = 200;
  w.grid[22][21].temp = 190;
  w.recalculateRooms();
  const est = w.estates[0];
  assert(est, 'Expected Mead Hall estate');
  w.tavernEstateId = est.id;
  w.tavern = { estateId: est.id, roomId: est.roomIds[0], doorX: 23, doorY: 24, hearthX: 21, hearthY: 22, tables: [], bars: [], seatSpots: [] };

  assert.strictEqual(w.isInsideTavern(23, 24), false, 'Mead Hall door threshold must NOT count as inside tavern');
  assert.strictEqual(w.isInsideTavern(20, 20), false, 'Mead Hall stone wall must NOT count as inside tavern');
  assert.strictEqual(w.isInsideTavern(22, 22), true, 'Interior tile next to hearth must count as inside tavern');

  const ragna = new Sim.NPC(1, 'Ragna', 23, 24, { isFemale: 0, calling: 'Hunter' });
  ragna.warmth = 18;
  ragna.hp = 80;
  const npcs = [ragna];
  w._npcsRef = npcs;

  // Step seekAlternateShelterFromCorpse until Ragna walks indoors to the hearth
  for (let step = 0; step < 12; step++) {
    ragna.moveCooldown = 0;
    ragna.seekAlternateShelterFromCorpse(w, npcs, null, false);
  }
  const finalTile = w.grid[ragna.y][ragna.x];
  assert(finalTile.isIndoors && !finalTile.type.isDoor, `Ragna must step off doorway indoors (at ${ragna.x},${ragna.y})`);
  assert(Math.max(Math.abs(ragna.x - 21), Math.abs(ragna.y - 22)) <= 2, `Ragna must warm up beside the hearth (at ${ragna.x},${ragna.y})`);
  assert.strictEqual(ragna.action, 'Sheltering at the Mead Hall');
  console.log(`PASS 5: Mead Hall doorway fix verified (Ragna moved from door 23,24 to interior ${ragna.x},${ragna.y} near hearth 21,22)`);
}

console.log('\nALL v2.7.0f FIX TESTS PASSED (5/5)!');
