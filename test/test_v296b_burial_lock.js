'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function createFullContext(seed = 960) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] }).ctx;
}

function unlockOpenGrass(world, T, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      world.setTile(x, y, T.GRASS);
      world.grid[y][x].frontierLocked = false;
      world.grid[y][x].isIndoors = false;
    }
  }
}

function countLoopWarns(Sim) {
  const entries = (Sim.Logger && Sim.Logger.getEntries) ? Sim.Logger.getEntries() : ((Sim.Logger && Sim.Logger._ring) || []);
  let n = 0;
  for (let i = 0; i < entries.length; i++) {
    if (entries[i] && entries[i].cat === 'LOOP_WARN') n++;
  }
  return n;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.6b, index.html ?v=327, PATCH_NOTES[0]=v2.9.6b', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const ctx = createFullContext(960);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.6b');
  assert.strictEqual(ctx.Sim.PATCH_NOTES[0].version, 'v2.9.6b');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6b</title>'), 'title must show v2.9.6b');
  const v327 = html.match(/\?v=327/g) || [];
  assert.ok(v327.length >= 33, `expected >= 33 ?v=327 tags, got ${v327.length}`);
  assert.strictEqual((html.match(/\?v=326/g) || []).length, 0, 'no stale ?v=326 tags should remain');
});

test('2. No cemetery consecrated: Gravetender never hauls to cemetery and falls back cleanly to cairn burial', () => {
  const ctx = createFullContext(961);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  unlockOpenGrass(world, T, 55, 35, 85, 60);
  world.cemetery = null;

  const gt = new Sim.NPC(1, 'Ebbe', 65, 45, { ageDays: 32 });
  gt.alive = true;
  gt.calling = 'Gravetender';
  gt.hunger = 90;
  gt.warmth = 90;
  gt.hp = 100;
  gt._world = world;
  gt._npcs = [gt];

  assert.strictEqual(world.hasConsecratedCemetery(), false);

  // Test both null cemetery and exists:false stub
  for (const cemState of [null, { exists: false, consecrated: false, slots: [{ x: 70, y: 45 }] }]) {
    world.cemetery = cemState;
    world.honoredNames = Object.create(null);
    gt.burialTaskLock = null;
    gt.carryingCorpse = {
      caseId: 0,
      victimId: 2,
      victimName: cemState ? 'Talia' : 'Holger',
      woundType: 'oldAge',
      isNaturalCorpse: true,
      isPariah: false,
      mode: 'to_burial',
      _spot: null,
      _spotMode: ''
    };
    let sawCemeteryAction = false;
    for (let t = 0; t < 60 && gt.carryingCorpse; t++) {
      world.tickCount++;
      gt.stepGravetenderCustodyLoop(world, [gt], null);
      if (/to cemetery|at the cemetery/i.test(gt.action || '')) sawCemeteryAction = true;
    }
    assert.strictEqual(sawCemeteryAction, false, `must not mention cemetery when cemState=${JSON.stringify(cemState)}`);
    assert.strictEqual(gt.carryingCorpse, null, 'body should be interred via fallback cairn');
    assert.strictEqual(gt.burialTaskLock, null, 'burialTaskLock must clear immediately on completion');
    assert.strictEqual(Boolean(world.honoredNames[cemState ? 'Talia' : 'Holger']), true, 'deceased must be marked honored');
  }
  assert.strictEqual(countLoopWarns(Sim), 0, 'expected 0 LOOP_WARN entries');
});

test('3. With consecrated cemetery, fresh corpse beats cairn re-interment and stays locked until interred', () => {
  const ctx = createFullContext(962);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  unlockOpenGrass(world, T, 55, 35, 90, 62);

  // Set up a consecrated Civic Cemetery directly
  const cem = world.consecrateCivicCemetery(null, null, null);
  assert.ok(cem && cem.exists === true && cem.consecrated === true, 'consecrated cemetery must stamp exists/consecrated');
  assert.strictEqual(world.hasConsecratedCemetery(), true);

  const gt = new Sim.NPC(1, 'Ragnhild', 68, 46, { ageDays: 30 });
  gt.alive = true;
  gt.calling = 'Gravetender';
  gt.hunger = 92;
  gt.warmth = 92;
  gt.hp = 100;
  gt.homeRoomId = 0;
  gt._world = world;
  gt._npcs = [gt];

  // Add an eligible unconsecrated wayside cairn right next to the Gravetender (blocking expansion!)
  const cairnX = 69;
  const cairnY = 46;
  world.setTile(cairnX, cairnY, T.MEMORIAL);
  world.grid[cairnY][cairnX].memorialFor = 'OldWayside';
  world.grid[cairnY][cairnX].burialKind = 'wayside';
  world.grid[cairnY][cairnX].isConsecrated = false;
  world.grid[cairnY][cairnX]._blockedExpansion = true;
  world.grid[cairnY][cairnX].memorial = { name: 'OldWayside', day: 1, burialKind: 'wayside' };
  world._activeCairns = [{ x: cairnX, y: cairnY }];

  // Add a fresh unburied natural corpse slightly further away
  const csX = 73;
  const csY = 46;
  const cs = {
    id: 77,
    victimId: 2,
    victimName: 'FreshVictim',
    victimAge: 44,
    victimGen: 1,
    x: csX,
    y: csY,
    woundType: 'oldAge',
    isNaturalCorpse: true,
    discovered: true,
    bodyRemoved: false,
    carrierId: 0,
    custodyStage: 'awaiting_pickup',
    tickCreated: world.tickCount
  };
  world.crimeScenes = [cs];
  world.grid[csY][csX].crimeScene = cs;

  // Step 1: Must prioritize fresh corpse over adjacent blocking cairn!
  let sawCorpseLock = false;
  let switchedToReinterEarly = false;
  for (let t = 0; t < 220; t++) {
    world.tickCount++;
    gt.stepCallingDuty(world, [gt], null);
    if (gt.burialTaskLock && gt.burialTaskLock.type === 'corpse') sawCorpseLock = true;
    if (!world.honoredNames.FreshVictim && /Re-interring/i.test(gt.action || '')) {
      switchedToReinterEarly = true;
    }
    if (world.honoredNames.FreshVictim && !gt.burialTaskLock) break;
  }
  assert.strictEqual(sawCorpseLock, true, 'must acquire corpse burialTaskLock');
  assert.strictEqual(switchedToReinterEarly, false, 'must NOT switch to cairn re-interment while fresh corpse is unburied');
  assert.strictEqual(Boolean(world.honoredNames.FreshVictim), true, 'fresh corpse must be buried in cemetery');
  assert.strictEqual(gt.burialTaskLock, null, 'lock must clear after interment');

  // Step 2: Now that fresh corpse is interred, Gravetender claims and locks onto the wayside cairn
  let sawReinterLock = false;
  for (let t = 0; t < 200; t++) {
    world.tickCount++;
    gt.stepCallingDuty(world, [gt], null);
    if (gt.burialTaskLock && gt.burialTaskLock.type === 'reinter') sawReinterLock = true;
    if ((world.stats.reinterredCairns || 0) >= 1) break;
  }
  assert.strictEqual(sawReinterLock, true, 'must acquire reinter burialTaskLock after fresh corpse is done');
  assert.ok((world.stats.reinterredCairns || 0) >= 1, 'wayside cairn must be re-interred into cemetery');
  assert.strictEqual(gt.burialTaskLock, null, 'reinter lock must clear after completion');
  assert.strictEqual(countLoopWarns(Sim), 0, 'expected 0 LOOP_WARN entries');
});

test('4. Critical survival interrupt (hunger < 15) releases burialTaskLock cleanly', () => {
  const ctx = createFullContext(963);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const gt = new Sim.NPC(1, 'Stig', 65, 45, { ageDays: 30 });
  gt.alive = true;
  gt.calling = 'Gravetender';
  gt.hunger = 80;
  gt.warmth = 80;
  gt.hp = 100;
  gt.setBurialTaskLock(world, 'corpse', 55, 260, 68, 45);
  gt.pendingMemorial = { name: 'TestDead', ticks: 0 };
  assert.ok(gt.getActiveBurialTaskLock(world, [gt]) !== null);
  gt.hunger = 10;
  assert.strictEqual(gt.getActiveBurialTaskLock(world, [gt]), null, 'hunger < 15 must interrupt burialTaskLock');
  assert.strictEqual(gt.burialTaskLock, null);
});

console.log(`\nALL ${passed} v2.9.6b BURIAL LOCK TESTS PASSED!`);
