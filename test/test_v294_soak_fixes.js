'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function createSimContext(seed = 940) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(renderer.*|ui.*|main)\.js$/] }).ctx;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.4, index.html ?v=321, PATCH_NOTES[0]=v2.9.4', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const ctx = createSimContext(940);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.4');
  assert.strictEqual(ctx.Sim.PATCH_NOTES[0].version, 'v2.9.4');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.4</title>'), 'index.html title must show v2.9.4');
  const v321 = html.match(/\?v=321/g) || [];
  assert.ok(v321.length >= 33, `expected >= 33 ?v=321 tags, got ${v321.length}`);
  assert.strictEqual((html.match(/\?v=320/g) || []).length, 0, 'no stale ?v=320 tags should remain');
});

test('2. Armed Watchman never shelters, hunger < 15 breaks shelter, exile aborts at dawn/stall and exits via unlockedBounds', () => {
  const ctx = createSimContext(941);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.day = 5;
  world.tickCount = 4200;
  world.hour = 22.0;

  const ub = world.unlockedBounds;
  assert.ok(ub && ub.minX > 0 && ub.maxX < world.w - 1, 'frontier unlockedBounds should be inside full grid');

  const exile = new Sim.NPC(1, 'Rafe', ub.minX + 10, ub.minY + 10, { ageDays: 28 });
  exile.alive = true; exile.isExiled = true; exile.calling = 'Drifter';
  exile.exileMission = { type: 'pilfer', targetX: ub.minX + 20, targetY: ub.minY + 20, startTick: world.tickCount - 10 };

  // Watchman near exile must NOT shelter
  const guard = new Sim.NPC(2, 'Tamsin', ub.minX + 12, ub.minY + 10, { ageDays: 27 });
  guard.alive = true; guard.calling = 'Watchman'; guard.homeRoomId = 1; guard.hunger = 80; guard.warmth = 80; guard.hp = 90;
  guard._exileShelterUntil = world.tickCount + 120;
  guard._world = world;
  assert.strictEqual(guard.stepShelterFromExileAlert(world), false, 'Watchman must abort shelter');
  assert.strictEqual(guard._exileShelterUntil, 0, 'Watchman _exileShelterUntil must clear');

  // Starving civilian (hunger < 15) must break shelter
  const starving = new Sim.NPC(3, 'Milo', ub.minX + 13, ub.minY + 10, { ageDays: 26 });
  starving.alive = true; starving.calling = 'Villager'; starving.homeRoomId = 1; starving.hunger = 12; starving.warmth = 80; starving.hp = 90;
  starving._exileShelterUntil = world.tickCount + 120;
  starving._world = world;
  assert.strictEqual(starving.stepShelterFromExileAlert(world), false, 'Starving villager must break shelter');
  assert.strictEqual(starving._exileShelterUntil, 0, 'Starving villager _exileShelterUntil must clear');

  // triggerExileSpottedAlert skips Watchman & starving villager for shelter
  const npcs = [exile, guard, starving];
  world._npcsRef = npcs;
  guard.warmth = 10; // fail warmAndFed so it would previously fall into shelter branch!
  world.triggerExileSpottedAlert(guard, exile, npcs, () => {});
  assert.strictEqual(guard._exileShelterUntil || 0, 0, 'Watchman must never enter shelter even when cold/tired');
  assert.strictEqual(starving._exileShelterUntil || 0, 0, 'Starving villager must never enter shelter');

  // findNearestMapEdgeExit respects unlockedBounds
  exile._world = world; exile._npcs = npcs;
  const exit = exile.findNearestMapEdgeExit(world);
  assert.ok(exit.x >= ub.minX + 1 && exit.x <= ub.maxX - 1 && exit.y >= ub.minY + 1 && exit.y <= ub.maxY - 1,
    `exit (${exit.x},${exit.y}) must stay within unlockedBounds`);

  // Dawn forces exile abort even with Tier-2 desperation
  exile.x = ub.minX + 1;
  exile.y = ub.minY + 10;
  exile.exileMission = { type: 'pilfer', targetX: ub.minX + 20, targetY: ub.minY + 20, startTick: world.tickCount };
  exile.getOutcastDesperationTier = () => 2;
  world.hour = 7.0;
  exile.stepOnMapExile(world, npcs, () => {});
  assert.strictEqual(exile.isOffMap, true, 'Exile at unlocked edge must exit to Outlands at dawn');

  // Stall watchdog (>= 140 ticks abort, >= 180 ticks forced exit)
  const exile2 = new Sim.NPC(4, 'Vex', ub.minX + 30, ub.minY + 30, { ageDays: 30 });
  exile2.alive = true; exile2.isExiled = true; exile2.calling = 'Drifter';
  exile2._world = world; exile2._npcs = [exile2];
  exile2.exileMission = { type: 'pilfer', targetX: ub.minX + 40, targetY: ub.minY + 30, startTick: world.tickCount };
  exile2.getOutcastDesperationTier = () => 2;
  world.hour = 23.0;
  exile2._exileStallX = exile2.x; exile2._exileStallY = exile2.y; exile2._exileStallTicks = 139;
  exile2.stepOnMapExile(world, [exile2], () => {});
  assert.strictEqual(exile2.fleeingToOutlands, true, '140 stalled ticks must force fleeingToOutlands');
  assert.strictEqual(exile2.exileMission, null, '140 stalled ticks must clear exileMission');
  exile2._exileStallX = exile2.x; exile2._exileStallY = exile2.y; exile2._exileStallTicks = 179;
  exile2.stepOnMapExile(world, [exile2], () => {});
  assert.strictEqual(exile2.isOffMap, true, '180 stalled ticks must force enterOutlands failsafe');
});

test('3. Jail alibis block anchors, panic pile-on, suspicions, and tribunal selection; save/load preserves fields', () => {
  const ctx = createSimContext(942);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.tickCount = 5000;
  world.day = 6;

  const prisoner = new Sim.NPC(1, 'Bram', 80, 56, { ageDays: 30 });
  prisoner.alive = true; prisoner.isImprisoned = true; prisoner.jailedSinceTick = 4500;
  const accuser = new Sim.NPC(2, 'Nell', 81, 56, { ageDays: 29 });
  accuser.alive = true;
  const accuser2 = new Sim.NPC(3, 'Giles', 82, 56, { ageDays: 32 });
  accuser2.alive = true;
  const other = new Sim.NPC(4, 'Sera', 83, 56, { ageDays: 25 });
  other.alive = true;
  const npcs = [prisoner, accuser, accuser2, other];
  world._npcsRef = npcs;
  for (const n of npcs) { n._world = world; n._npcs = npcs; }

  const c = world.openMurderCase({ id: 99, crimeType: 'murder', x: 85, y: 55, victimId: 10, victimName: 'Old Tom', killerId: 4, tickCreated: 5000 });
  assert.ok(c.alibiJailedIds.includes(prisoner.id), 'case must snapshot jailed NPC id into alibiJailedIds');
  assert.strictEqual(world.hasJailAlibiForCase(c, prisoner.id), true);
  assert.strictEqual(world.hasJailAlibiForCase(c, other.id), false);

  assert.strictEqual(world.recordCaseAnchor(c.id, prisoner.id, 'eyewitness'), false, 'jailed suspect cannot receive anchor');
  assert.strictEqual(world.recordPanicPileOn(c.id, prisoner.id, accuser.id, true), false, 'jailed suspect cannot be panic-piled');
  accuser.addSuspicion(c.id, prisoner.id, 0.9, 'eyewitness');
  assert.strictEqual(accuser.getSuspicion(c.id, prisoner.id), 0, 'addSuspicion must reject jailed suspect');
  accuser.setDirectSuspicion(c.id, prisoner.id, 0.9, 'eyewitness');
  assert.strictEqual(accuser.getSuspicion(c.id, prisoner.id), 0, 'setDirectSuspicion must reject jailed suspect');

  const board = world.getCaseSuspectBoard(c, npcs);
  assert.strictEqual(board.some((r) => r.id === prisoner.id), false, 'jailed suspect excluded from suspect board');

  // Save/load round-trip preserves jailedSinceTick and alibiJailedIds
  const saved = Sim.Save.serialize(world, npcs);
  const loaded = Sim.Save.deserialize(saved, new Sim.World(null, { mapArchetype: 'classic_valley' }));
  const loadedPrisoner = loaded.npcs[0];
  assert.strictEqual(loadedPrisoner.jailedSinceTick, 4500, 'jailedSinceTick must persist across save/load');
  const loadedCase = loaded.world.activeCases.find((x) => x.id === 99);
  assert.ok(loadedCase && loadedCase.alibiJailedIds.includes(prisoner.id), 'alibiJailedIds must persist across save/load');
});

test('4. sleuth_forensic_anchor strictly beats zealot_doomsayer_panic mob votes in evaluateTribunals', () => {
  const ctx = createSimContext(943);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.day = 8;
  world.tickCount = 6720;

  const killer = new Sim.NPC(1, 'Corvus', 80, 56, { ageDays: 30 });
  const scapegoat = new Sim.NPC(2, 'Pip', 81, 56, { ageDays: 24 });
  const sleuth = new Sim.NPC(3, 'Vesper', 82, 56, { ageDays: 34 });
  sleuth.geniusRole = 'Sleuth';
  const mob1 = new Sim.NPC(4, 'Zeal1', 83, 56, { ageDays: 31 });
  const mob2 = new Sim.NPC(5, 'Zeal2', 84, 56, { ageDays: 28 });
  const mob3 = new Sim.NPC(6, 'Zeal3', 85, 56, { ageDays: 29 });
  const npcs = [killer, scapegoat, sleuth, mob1, mob2, mob3];
  world._npcsRef = npcs;
  for (const n of npcs) { n.alive = true; n._world = world; n._npcs = npcs; }

  const c = world.openMurderCase({ id: 77, crimeType: 'murder', x: 80, y: 56, victimId: 9, victimName: 'Ada', killerId: 1, tickCreated: 6600 });
  world.recordCaseAnchor(c.id, killer.id, 'sleuth_forensic_anchor');
  assert.strictEqual(world.recordPanicPileOn(c.id, scapegoat.id, mob1.id, true), false, 'panic pile-on must be blocked once sleuth anchors killer');

  // Force a stale panic anchor on scapegoat with 3x mob votes vs 1 sleuth vote on killer
  c.anchors[scapegoat.id] = ['zealot_doomsayer_panic'];
  sleuth.setDirectSuspicion(c.id, killer.id, 0.92, 'sleuth_forensic_anchor');
  mob1.setDirectSuspicion(c.id, scapegoat.id, 0.95, null);
  mob2.setDirectSuspicion(c.id, scapegoat.id, 0.95, null);
  mob3.setDirectSuspicion(c.id, scapegoat.id, 0.95, null);

  world.evaluateTribunals(npcs, () => {});
  assert.strictEqual(c.topSuspectId, killer.id, 'sleuth_forensic_anchor must beat zealot_doomsayer_panic mob votes');
});

test('5. Exile transitions & die() autopsy clear former civic/craft callings to Drifter', () => {
  const ctx = createSimContext(944);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.day = 9;
  world.tickCount = 7560;

  const npc = new Sim.NPC(1, 'Jorah', 80, 56, { ageDays: 40 });
  npc.alive = true; npc.calling = 'Gravetender'; npc.geniusRole = 'Sleuth';
  world._npcsRef = [npc];
  npc._world = world; npc._npcs = [npc];

  world.enterOutlands(npc, () => {}, { fromTribunal: true });
  assert.strictEqual(npc.isExiled, true);
  assert.strictEqual(npc.calling, 'Drifter', 'enterOutlands must clear calling to Drifter');
  assert.strictEqual(npc.formerCalling, 'Gravetender', 'formerCalling should preserve prior role');
  assert.strictEqual(npc.geniusRole, '', 'exile must clear geniusRole');

  // Also test die() safety net if calling was somehow mutated back while isExiled=true
  npc.calling = 'Gravetender';
  npc.isOffMap = false;
  npc.die('Test death', () => {}, world, 'cold');
  assert.strictEqual(npc.calling, 'Drifter', 'die() must normalize exiled NPC calling to Drifter before autopsy');
});

test('6. Outdoor campfire rejects < 2-tile proximity to wood walls/doors; bucket douse sets >= 660t ember cooldown', () => {
  const ctx = createSimContext(945);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.tickCount = 2000;

  const fx = 80, fy = 56;
  world.setTile(fx, fy, T.DIRT);
  world.setTile(fx + 1, fy, T.WOOD_DOOR);
  const npc = new Sim.NPC(1, 'Lark', fx - 1, fy, { ageDays: 25 });
  npc.alive = true; npc.inventory.wood = 4; npc._world = world;
  assert.strictEqual(npc.igniteCampfireAt(world, fx, fy, () => {}, false), false,
    'outdoor campfire must reject tile within 2 tiles of WOOD_DOOR');

  // Farther spot (>= 3 tiles clear) succeeds
  world.setTile(fx + 1, fy, T.DIRT);
  world.setTile(fx + 2, fy, T.DIRT);
  assert.strictEqual(npc.igniteCampfireAt(world, fx, fy, () => {}, false), true,
    'outdoor campfire should succeed when >= 2 tiles clear of walls/doors');

  // Bucket dousing a burning WOOD_DOOR sets >= 660 tick damp cooldown and snuffs adjacent outdoor campfire
  world.setTile(fx + 1, fy, T.WOOD_DOOR);
  const dt = world.grid[fy][fx + 1];
  dt.onFire = true;
  world.douseTileWithBucket(fx + 1, fy, npc, () => {});
  const dIdx = fy * world.w + (fx + 1);
  assert.ok(world.fireDampGrid[dIdx] >= 660, `expected fireDampGrid >= 660, got ${world.fireDampGrid[dIdx]}`);
  assert.strictEqual(world.grid[fy][fx].type, T.ASH, 'adjacent outdoor campfire must be snuffed when dousing burning door');
});

test('7. Hungry Main Cast villagers eat raw berries when dried rations empty in Winter; high raw surplus boosts curing', () => {
  const ctx = createSimContext(946);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.season = 'Winter';
  world.stats.storedRations = 0;
  world.stats.storedSmokedMeat = 0;
  world.stats.storedSmokedFish = 0;
  world.stats.storedGrain = 0;
  world.stats.storedBerries = 180;

  const mc = new Sim.NPC(1, 'Elowen', 80, 56, { ageDays: 28, isCommonfolk: false });
  mc.alive = true; mc.hunger = 50; mc.inventory.berries = 2; mc._world = world;
  assert.strictEqual(mc.canEatRawBerriesNow(world), true, 'Main Cast must eat raw berries at hunger=50 in Winter when rations are empty');
  assert.strictEqual(mc.consumeCarriedMeal(world, null, true), true, 'Main Cast consumeCarriedMeal must consume carried raw berries');
  assert.ok(mc.hunger > 50, 'eating raw berries must restore hunger');

  // Curing throughput scales upward when raw surplus > 100
  world.setTile(82, 56, T.DRYING_RACK);
  const rt = world.grid[56][82];
  rt.temp = 40; rt.moisture = 0.2;
  rt.storage = { berries: 10, rations: 0, dryProgress: 0, rawMeat: 0, smokedMeat: 0, rawFish: 0, smokedFish: 0, rawHide: 0, curedLeather: 0 };
  world.stats.storedBerries = 0;
  world.stepStoragePhysics(82, 56, rt);
  const progLow = rt.storage.dryProgress;
  rt.storage.dryProgress = 0;
  world.stats.storedBerries = 180;
  world.stepStoragePhysics(82, 56, rt);
  const progHigh = rt.storage.dryProgress;
  assert.ok(progHigh > progLow * 1.3, `expected boosted curing speed at rawSurplus=180 (${progHigh} vs ${progLow})`);
});

test('8. Anti-oscillation guards: Hunter fish_trap lock blocks patrol; civic_moot/civic_tavern mutually respect stint', () => {
  const ctx = createSimContext(947);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.tickCount = 3000;
  world.hour = 10.0;

  const hunter = new Sim.NPC(1, 'Rowan', 80, 56, { ageDays: 26 });
  hunter.alive = true; hunter.calling = 'Hunter'; hunter.hunger = 80; hunter.warmth = 80;
  hunter.tool = 'fishing_rod'; hunter.inventory.wood = 8; // skip tool crafting & hunting/fishing so execution reaches outer patrol guard
  hunter._world = world; hunter._npcs = [hunter];
  hunter.setActivityLock('fish_trap', world.tickCount + 70, 82, 56, 'Heading to set fish trap');
  const hRes = hunter.stepCallingDuty(world, [hunter], () => {});
  assert.notStrictEqual(hunter.action, 'Patrolling outer hunting grounds',
    'Hunter with active fish_trap lock must not switch into outer woodland patrol');
  assert.strictEqual(hRes, false,
    `expected false when Hunter only has outer patrol left (got action=${hunter.action})`);

  // Civic build mutual hysteresis
  world.tavernCharterPassed = true;
  world.mootHallProject = { x0: 70, y0: 50, w: 7, h: 5, doorX: 73, doorY: 54, ticksSpent: 10 };
  world.tavernProject = { x0: 90, y0: 50, w: 7, h: 5, doorX: 93, doorY: 54, ticksSpent: 10 };
  const builder = new Sim.NPC(2, 'Maeve', 75, 55, { ageDays: 30 });
  builder.alive = true; builder.calling = 'Mason'; builder.hunger = 80; builder.warmth = 80;
  builder._world = world; builder._npcs = [builder];

  builder.commitWorkErrand(world, 'civic_moot', 120);
  assert.strictEqual(builder.tryBuildCivicTavern(world, [builder], () => {}), false,
    'builder locked on civic_moot must not abandon for civic_tavern');
  builder.commitWorkErrand(world, 'civic_tavern', 120);
  assert.strictEqual(builder.tryBuildCivicMootHall(world, [builder], () => {}), false,
    'builder locked on civic_tavern must not abandon for civic_moot');
});

console.log(`\nALL ${passed}/8 v2.9.4 SOAK FIX TESTS PASSED!`);
