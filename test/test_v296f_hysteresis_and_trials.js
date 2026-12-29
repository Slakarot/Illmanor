#!/usr/bin/env node
'use strict';

// Verification suite for v2.9.6f — Warmth Hysteresis, Snow-Shelter Hunger Override, Trial Deduplication & Crate-Haul Lock
// Usage: node test/test_v296f_hysteresis_and_trials.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

function buildSimpleHome(world, T, x0, y0) {
  // 5x5 enclosed wood home with south door at (x0+2, y0+4) and lit hearth at (x0+2, y0+1)
  for (let y = y0; y <= y0 + 4; y++) {
    for (let x = x0; x <= x0 + 4; x++) {
      const border = y === y0 || y === y0 + 4 || x === x0 || x === x0 + 4;
      if (border) {
        if (x === x0 + 2 && y === y0 + 4) {
          world.setTile(x, y, T.WOOD_DOOR);
        } else {
          world.setTile(x, y, T.WOOD_WALL);
        }
      } else {
        world.setTile(x, y, T.WOOD_FLOOR);
      }
    }
  }
  world.setTile(x0 + 2, y0 + 1, T.HEARTH);
  world.grid[y0 + 1][x0 + 2].fuel = 200;
  world.grid[y0 + 1][x0 + 2].temp = 240;
  world.recalculateRooms();
  const rmId = world.grid[y0 + 2][x0 + 2].roomId;
  return { rmId, cx: x0 + 2, cy: y0 + 2, doorX: x0 + 2, doorY: y0 + 4, hearthX: x0 + 2, hearthY: y0 + 1 };
}

test('1. Warmth hysteresis holds freezing Gravetender warming until warmth >= 65 and Mead Hall lock prevents hearth ping-pong', () => {
  const { Sim } = loadSim.createSimContext(981, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;
  world.weather = 'Snow';
  world.ambientTemp = -8;

  const hx0 = world.spawnAnchorX - 2;
  const hy0 = world.spawnAnchorY - 2;
  for (let dy = -3; dy <= 7; dy++) {
    for (let dx = -3; dx <= 7; dx++) {
      if (world.inBounds(hx0 + dx, hy0 + dy)) world.setTile(hx0 + dx, hy0 + dy, T.GRASS);
    }
  }
  const home = buildSimpleHome(world, T, hx0, hy0);

  const grave = new Sim.NPC(1, 'Elda', home.cx, home.cy, { isFemale: 1 });
  grave.calling = 'Gravetender';
  grave.homeRoomId = home.rmId;
  grave.houseX = home.cx;
  grave.houseY = home.cy;
  grave.hunger = 90;
  grave.hp = 100;
  grave.warmth = 20;
  grave.carryingCorpse = { caseId: 1, victimId: 99, victimName: 'Aldric', woundType: 'blunt' };
  grave.setBurialTaskLock(world, 'corpse', 1, 500, hx0 + 9, hy0 + 2);
  world.crimeScenes = [{ id: 1, victimId: 99, victimName: 'Aldric', x: home.cx, y: home.cy, isNaturalCorpse: true, discovered: true, custodyStage: 'carried', bodyRemoved: true, carrierId: grave.id }];
  world.cemetery = { exists: true, consecrated: true, cx: hx0 + 9, cy: hy0 + 2, minX: hx0 + 7, maxX: hx0 + 11, minY: hy0, maxY: hy0 + 4 };
  npcs.push(grave);

  // At warmth 20: latches warmingUpIndoors and stays warming
  world.tickCount = 100;
  grave.runActiveDecision(world, npcs, null, 'Adult', world.grid[grave.y][grave.x]);
  assert.strictEqual(grave.warmingUpIndoors, true, 'must latch warmingUpIndoors at warmth <= 25');
  assert.strictEqual(/Hauling/.test(grave.action || ''), false, 'must not haul corpse outdoors while warmth=20');
  assert.ok(grave.carryingCorpse, 'must preserve carryingCorpse across warm-up');

  // At warmth 25, 40, 58: must remain locked warming up, NOT resume hauling
  for (const wVal of [25, 40, 58]) {
    world.tickCount++;
    grave.warmth = wVal;
    grave.x = home.cx; grave.y = home.cy;
    grave.runActiveDecision(world, npcs, null, 'Adult', world.grid[grave.y][grave.x]);
    assert.strictEqual(grave.warmingUpIndoors, true, `must keep warmingUpIndoors at warmth=${wVal}`);
    assert.strictEqual(/Hauling/.test(grave.action || ''), false, `must not resume outdoor corpse haul at warmth=${wVal}`);
  }

  // At warmth 65: releases warmingUpIndoors and resumes corpse hauling!
  world.tickCount++;
  grave.warmth = 65;
  grave.x = home.cx; grave.y = home.cy;
  grave.runActiveDecision(world, npcs, null, 'Adult', world.grid[grave.y][grave.x]);
  assert.strictEqual(grave.warmingUpIndoors, false, 'must release warmingUpIndoors at warmth >= 65');

  // Mead Hall vs home hearth 80-tick commitment lock
  const patron = new Sim.NPC(2, 'Oswin', home.cx, home.doorY + 2, { isFemale: 0 });
  patron.homeRoomId = home.rmId;
  patron.houseX = home.cx;
  patron.houseY = home.cy;
  patron.hunger = 85;
  patron.warmth = 60;
  patron.hp = 100;
  world.hour = 19.0;
  world.tavernEstateId = 999;
  world.tavern = { estateId: 999, roomId: 999, doorX: home.doorX + 6, doorY: home.doorY, stoopX: home.doorX + 6, stoopY: home.doorY + 1, minX: home.doorX + 4, maxX: home.doorX + 8, minY: home.doorY - 2, maxY: home.doorY };
  patron._eveningDestKind = 'home_hearth';
  patron._eveningDestUntil = world.tickCount + 80;
  npcs.push(patron);
  assert.strictEqual(patron.stepTavernPatronage(world, npcs, null), false, 'home_hearth lock must block switching to Tavern');

  // Conversely, when locked to mead_hall, evening hearth block must not pull NPC to home hearth
  patron._eveningDestKind = 'mead_hall';
  patron._eveningDestUntil = world.tickCount + 80;
  patron.action = 'Heading to the Tavern';
  patron.runActiveDecision(world, npcs, null, 'Adult', world.grid[patron.y][patron.x]);
  assert.notStrictEqual(patron.action, 'Returning to hearth for evening', 'mead_hall lock must block switching to Returning to hearth for evening');
});

test('2. Critical hunger (< 15) breaks "Sheltering indoors from snow" for both Child and Adult', () => {
  const { Sim } = loadSim.createSimContext(982, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;
  world.weather = 'Snow';
  world.ambientTemp = -8;
  world.hour = 12.0;

  const hx0 = world.spawnAnchorX - 2;
  const hy0 = world.spawnAnchorY - 2;
  for (let dy = -3; dy <= 7; dy++) {
    for (let dx = -3; dx <= 7; dx++) {
      if (world.inBounds(hx0 + dx, hy0 + dy)) world.setTile(hx0 + dx, hy0 + dy, T.GRASS);
    }
  }
  const home = buildSimpleHome(world, T, hx0, hy0);
  // Place a friendly crate with berries just outside the door
  const crateX = home.doorX;
  const crateY = home.doorY + 2;
  world.setTile(crateX, crateY, T.WOOD_CRATE);
  world.grid[crateY][crateX].storage = { berries: 10, rations: 4, wood: 0, stone: 0, ownerId: 1, campX: home.cx, campY: home.cy };
  world.roomGrid[crateY * world.w + crateX] = 0;

  // Child case
  const child = new Sim.NPC(1, 'Pip', home.cx, home.cy, { isFemale: 0 });
  child.ageDays = 4;
  child.homeRoomId = home.rmId;
  child.houseX = home.cx;
  child.houseY = home.cy;
  child.hunger = 10;
  child.warmth = 20;
  child.hp = 100;
  child.inventory.berries = 0;
  child._shelteringIndoors = true;
  child._indoorDwellUntil = 9999;
  npcs.push(child);

  world.tickCount = 50;
  child.stepChildhood(world, npcs, null);
  assert.notStrictEqual(child.action, 'Sheltering indoors from snow', 'starving child must break out of snow shelter');
  assert.strictEqual(child._shelteringIndoors, false, 'child _shelteringIndoors must clear at hunger < 15');

  // Adult case
  const adult = new Sim.NPC(2, 'Mira', home.cx, home.cy, { isFemale: 1 });
  adult.ageDays = 24;
  adult.homeRoomId = home.rmId;
  adult.houseX = home.cx;
  adult.houseY = home.cy;
  adult.hunger = 10;
  adult.warmth = 20;
  adult.hp = 100;
  adult.inventory.berries = 0;
  adult._shelteringIndoors = true;
  adult._warmthRetreatLock = true;
  adult.warmingUpIndoors = true;
  adult._warmingUp = true;
  adult._shelterCommitUntil = 9999;
  npcs.push(adult);

  world.tickCount = 51;
  adult.runActiveDecision(world, npcs, null, 'Adult', world.grid[adult.y][adult.x]);
  assert.notStrictEqual(adult.action, 'Sheltering indoors from snow', 'starving adult must break out of snow shelter');
  assert.strictEqual(adult._shelteringIndoors, false, 'adult _shelteringIndoors must clear at hunger < 15');
  assert.strictEqual(adult.warmingUpIndoors, false, 'adult warmingUpIndoors must clear at hunger < 15');
});

test('3. Theft trial deduplication blocks repeat trials during active warrant & nightshade_residue requires victim dosing taint', () => {
  const { Sim } = loadSim.createSimContext(983, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  // Build simple jail so hasOpenGaolCell returns true
  const gx0 = world.spawnAnchorX + 8;
  const gy0 = world.spawnAnchorY - 2;
  for (let y = gy0; y <= gy0 + 4; y++) {
    for (let x = gx0; x <= gx0 + 4; x++) {
      world.setTile(x, y, (y === gy0 || y === gy0 + 4 || x === gx0 || x === gx0 + 4) ? T.STONE_WALL : T.STONE_FLOOR);
    }
  }
  world.setTile(gx0 + 2, gy0 + 4, T.WOOD_DOOR);
  world.recalculateRooms();
  const gaolRm = world.grid[gy0 + 2][gx0 + 2].roomId;
  world.gaolEstateId = world.getEstateIdForRoom(gaolRm);
  world.gaol = { estateId: world.gaolEstateId, roomId: gaolRm, cellX: gx0 + 2, cellY: gy0 + 2, doorX: gx0 + 2, doorY: gy0 + 4 };

  const thief = new Sim.NPC(1, 'Rory', world.spawnAnchorX, world.spawnAnchorY, { isFemale: 0 });
  thief.witnessedThefts = 3;
  thief.ageDays = 25;
  const guard = new Sim.NPC(2, 'Tamsin', world.spawnAnchorX + 4, world.spawnAnchorY, { isFemale: 1 });
  guard.calling = 'Watchman';
  guard.ageDays = 28;
  guard.adjustTrust(thief.id, -0.8);
  const elder = new Sim.NPC(3, 'Bram', world.spawnAnchorX + 1, world.spawnAnchorY + 1, { isFemale: 0 });
  elder.ageDays = 40;
  elder.adjustTrust(thief.id, -0.6);
  npcs.push(thief, guard, elder);

  world.tickCount = 200;
  world.hasPendingThiefTribunal = true;
  world.evaluateTheftTribunals(npcs, null);
  assert.strictEqual(world.stats.theftTribunals, 1, 'first theft trial must convene');
  assert.strictEqual(world.hasPendingArrestOrWarrant(thief, npcs), true, 'thief must have active warrant/escort after sentencing');

  // Re-calling evaluateTheftTribunals while warrant/escort is active must NOT fire duplicate trial
  thief.witnessedThefts = 3;
  world.hasPendingThiefTribunal = true;
  world.tickCount = 210;
  world.evaluateTheftTribunals(npcs, null);
  world.tickCount = 220;
  world.evaluateTheftTribunals(npcs, null);
  assert.strictEqual(world.stats.theftTribunals, 1, 'must NOT convene duplicate theft trials while arrest warrant is active');

  // Nightshade residue anchor test
  const victim = new Sim.NPC(4, 'Lina', world.spawnAnchorX + 2, world.spawnAnchorY, { isFemale: 1 });
  victim.ageDays = 26;
  const poisoner = new Sim.NPC(5, 'Corvus', world.spawnAnchorX + 2, world.spawnAnchorY + 1, { isFemale: 0 });
  poisoner.ageDays = 29;
  poisoner.inventory.poisonVial = 1;
  const innocentVialHolder = new Sim.NPC(6, 'Nora', world.spawnAnchorX + 3, world.spawnAnchorY, { isFemale: 1 });
  innocentVialHolder.ageDays = 24;
  innocentVialHolder.inventory.poisonVial = 1;
  const alchemistBrewer = new Sim.NPC(7, 'Soren', world.spawnAnchorX + 3, world.spawnAnchorY + 1, { isFemale: 0 });
  alchemistBrewer.ageDays = 35;
  alchemistBrewer.geniusRole = 'Alchemist';
  alchemistBrewer.nightshadeResidueTimer = 420; // brewed vial, never dosed victim
  alchemistBrewer.nightshadeDosedVictimId = 0;
  npcs.push(victim, poisoner, innocentVialHolder, alchemistBrewer);

  assert.strictEqual(poisoner.executeCovertPoisonDose(world, npcs, victim, 'vengeance', null), true, 'poisoner doses victim');
  assert.strictEqual(poisoner.nightshadeDosedVictimId, victim.id, 'poisoner must record nightshadeDosedVictimId');
  assert.strictEqual(world.matchesNightshadeResidueAnchor(poisoner, victim.id, poisoner.id), true, 'actual poisoner MUST match nightshade_residue');
  assert.strictEqual(world.matchesNightshadeResidueAnchor(innocentVialHolder, victim.id, poisoner.id), false, 'innocent vial holder must NOT match nightshade_residue');
  assert.strictEqual(world.matchesNightshadeResidueAnchor(alchemistBrewer, victim.id, poisoner.id), false, 'brewing alchemist without dosing taint must NOT match nightshade_residue');
  assert.strictEqual(world.matchesNightshadeResidueAnchor(poisoner, 999, 999), false, 'poisoner must NOT falsely anchor an unrelated victim case');

  // Verify crime-scene forensic check via investigator does NOT tag innocent or brewer
  const sleuth = new Sim.NPC(8, 'Hester', victim.x, victim.y, { isFemale: 1 });
  sleuth.ageDays = 30;
  sleuth.calling = 'Watchman';
  npcs.push(sleuth);
  const pCase = world.openMurderCase({
    id: 500, crimeType: 'murder', victimId: victim.id, victimName: victim.name,
    killerId: poisoner.id, x: victim.x, y: victim.y, woundType: 'poison',
    coronerVerdict: { corrupt: false, weapon: 'poison' }
  });
  pCase.coronerVerdict = { corrupt: false, weapon: 'poison' };
  pCase.custodyStage = 'awaiting_pickup';
  sleuth.stepInvestigateMurder(world, npcs, null);
  assert.ok(sleuth.getSuspicion(pCase.id, poisoner.id) >= 0.56, `actual poisoner must receive nightshade_residue suspicion (caseId=${pCase.id}, got=${sleuth.getSuspicion(pCase.id, poisoner.id)}, action=${sleuth.action})`);
  assert.strictEqual(sleuth.getSuspicion(pCase.id, innocentVialHolder.id), 0, 'innocent vial holder must receive 0 nightshade_residue suspicion');
  assert.strictEqual(sleuth.getSuspicion(pCase.id, alchemistBrewer.id), 0, 'brewing alchemist must receive 0 nightshade_residue suspicion');
});

test('4. Wood Crate vs Wood Depot commitment lock completes wood pickup cleanly without toggling', () => {
  const { Sim } = loadSim.createSimContext(984, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const bx = world.spawnAnchorX;
  const by = world.spawnAnchorY;
  for (let dy = -3; dy <= 5; dy++) {
    for (let dx = -3; dx <= 12; dx++) {
      if (world.inBounds(bx + dx, by + dy)) world.setTile(bx + dx, by + dy, T.GRASS);
    }
  }
  // Place wood depot 6 tiles east with wood
  const depotX = bx + 6;
  const depotY = by;
  world.setTile(depotX, depotY, T.WOOD_CRATE);
  world.grid[depotY][depotX].storage = { berries: 0, rations: 0, wood: 10, stone: 0, ownerId: 1, campX: bx, campY: by };

  const builder = new Sim.NPC(1, 'Garret', bx, by, { isFemale: 0 });
  builder.ageDays = 26;
  builder.hunger = 90;
  builder.warmth = 90;
  builder.hp = 100;
  builder.inventory.wood = 1;
  builder.inventory.berries = 0;
  builder.homeX = bx;
  builder.homeY = by;
  npcs.push(builder);

  // Target build spot 3 tiles west
  const buildX = bx - 2;
  const buildY = by + 2;
  builder.commitWorkErrand(world, 'camp_storage', 90, T.WOOD_CRATE.name, buildX, buildY);

  world.tickCount = 100;
  const started = builder.tryBuildStorageStructure(world, { x: bx, y: by }, T.WOOD_CRATE, 2, 'wood', 3, null);
  assert.strictEqual(started, true, 'must begin wood pickup for Wood Crate');
  assert.strictEqual(builder.action, 'Heading to wood depot', 'must head to wood depot');
  assert.strictEqual(builder._matPickupKey, 'wood', 'must latch _matPickupKey = wood');
  assert.strictEqual(builder._matPickupNeed, 2, 'must target need = 2 total wood');

  // Step committed pickup until wood reaches 2 — must never toggle back to 'Heading to build Wood Crate' while wood < 2
  const actions = [builder.action];
  for (let t = 101; t <= 120; t++) {
    world.tickCount = t;
    if (!builder._matPickupKey) break;
    builder.stepCommittedMaterialPickup(world);
    if (builder.inventory.wood < 2) {
      assert.notStrictEqual(builder.action, 'Heading to build Wood Crate', 'must NOT oscillate to build before pickup completes');
    }
    actions.push(builder.action);
  }
  assert.strictEqual(builder.inventory.wood, 2, `must hold 2 wood after depot pickup, got ${builder.inventory.wood} (actions: ${actions.join(' -> ')})`);
  assert.strictEqual(builder._matPickupKey, '', 'pickup lock must clear once wood is withdrawn');

  // Next call should head cleanly to build Wood Crate
  world.tickCount = 125;
  const buildStep = builder.tryBuildStorageStructure(world, { x: bx, y: by }, T.WOOD_CRATE, 2, 'wood', 3, null);
  assert.strictEqual(buildStep, true);
  assert.strictEqual(builder.action, 'Heading to build Wood Crate', 'must transition straight to building Wood Crate after pickup');
});

test('5. All 32 src/*.js parse, BUILD_VERSION=v2.9.6f, index.html ?v=331, PATCH_NOTES[0]=v2.9.6f', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { Sim } = loadSim.createSimContext(985, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.9.6f');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v2.9.6f');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6f</title>'), 'index.html title must show v2.9.6f');
  const v331 = html.match(/\?v=331/g) || [];
  assert.ok(v331.length >= 33, `expected >= 33 ?v=331 tags, got ${v331.length}`);
  assert.strictEqual((html.match(/\?v=330/g) || []).length, 0, 'no stale ?v=330 tags should remain');
});

console.log('ALL v2.9.6f TESTS PASSED!');
