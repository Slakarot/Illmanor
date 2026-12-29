#!/usr/bin/env node
'use strict';

// Verification suite for v2.9.6h — Stocks Routing, Smokehouse Trigger, Autopsy Weapon Fix, Rain Hysteresis & Grain Utilization
// Usage: node test/test_v296h_stocks_smokehouse_autopsy_rain_grain.js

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
  for (let y = y0; y <= y0 + 5; y++) {
    for (let x = x0; x <= x0 + 6; x++) {
      const border = y === y0 || y === y0 + 5 || x === x0 || x === x0 + 6;
      if (border) {
        if (x === x0 + 3 && y === y0 + 5) world.setTile(x, y, T.WOOD_DOOR);
        else world.setTile(x, y, T.WOOD_WALL);
      } else {
        world.setTile(x, y, T.WOOD_FLOOR);
      }
    }
  }
  world.setTile(x0 + 3, y0 + 1, T.HEARTH);
  world.grid[y0 + 1][x0 + 3].fuel = 200;
  world.grid[y0 + 1][x0 + 3].temp = 240;
  world.recalculateRooms();
  return {
    rmId: world.grid[y0 + 2][x0 + 3].roomId,
    cx: x0 + 3, cy: y0 + 2,
    doorX: x0 + 3, doorY: y0 + 5,
    hearthX: x0 + 3, hearthY: y0 + 1
  };
}

function placeStocksAndJail(world, T, sx, sy, jx, jy) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (world.inBounds(sx + dx, sy + dy)) world.setTile(sx + dx, sy + dy, T.GRASS);
      if (world.inBounds(jx + dx, jy + dy)) world.setTile(jx + dx, jy + dy, T.STONE_FLOOR);
    }
  }
  world.setTile(sx, sy, T.PILLORY);
  world.playerProps = world.playerProps || [];
  world.playerProps.push({ id: 99, kind: 'pillory', name: 'Stocks', x0: sx, y0: sy, w: 1, h: 1, cx: sx, cy: sy });
  // Ensure open gaol cell exists
  world.gaol = { cellX: jx, cellY: jy, doorX: jx, doorY: jy + 1, x0: jx - 1, y0: jy - 1, w: 3, h: 3 };
  world.gaolEstateId = 99;
}

test('1. Stocks routing: daytime, overnight & Iron Law first-offense Drunk & Disorderly go to Stocks (not Town Jail)', () => {
  const { Sim } = loadSim.createSimContext(1001, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const sx = world.spawnAnchorX + 2;
  const sy = world.spawnAnchorY + 2;
  const jx = world.spawnAnchorX - 6;
  const jy = world.spawnAnchorY - 4;
  placeStocksAndJail(world, T, sx, sy, jx, jy);

  // Force Iron Law regime
  world.council = { formed: true, regime: 'Iron Law', reeveId: 99, wardenId: 0, stewardId: 0 };

  // Test daytime arrest (incl. 19:45 early evening within widened 07:30-20:30 window)
  world.hour = 19.75;
  world.ambientTemp = 12;
  world.weather = 'Clear';
  const brawler = new Sim.NPC(1, 'Toby', sx + 2, sy, { isFemale: 0 });
  const guard = new Sim.NPC(2, 'Maren', sx + 1, sy, { isFemale: 1 });
  guard.calling = 'Watchman';
  npcs.push(brawler, guard);

  // Also test fallback when _pillories registry is empty but playerProps has kind='stocks'
  world._pillories.length = 0;
  world.playerProps[0].kind = 'stocks';
  assert.strictEqual(world.hasActivePillory(), true, 'hasActivePillory must detect playerProps kind="stocks"');

  const okDay = world.initiateGaolArrest(brawler, 1, 'Drunk & Disorderly', guard, npcs, null, { shortDetention: true, pilloryTicks: 420 });
  assert.strictEqual(okDay, true);
  assert.strictEqual(brawler.inPillory, true, 'first-time Drunk & Disorderly under Iron Law must enter Stocks');
  assert.strictEqual(brawler.isImprisoned, false, 'must NOT enter Town Jail');
  assert.strictEqual(world.stats.pillorySentences, 1, 'pillorySentences must increment to 1');

  // Test overnight arrest (22:30): must queue pendingPillory and NOT fall through into Town Jail!
  world.hour = 22.5;
  const brawler2 = new Sim.NPC(3, 'Haldor', jx, jy, { isFemale: 0 });
  npcs.push(brawler2);
  const logs = [];
  const emitLog = (msg) => logs.push(msg);
  const okNight = world.initiateGaolArrest(brawler2, 1, 'Drunk & Disorderly', guard, npcs, emitLog, { shortDetention: true, pilloryTicks: 420 });
  assert.strictEqual(okNight, true);
  assert.strictEqual(brawler2.isImprisoned, false, 'overnight Drunk & Disorderly must NOT be swallowed by Town Jail');
  assert.strictEqual(brawler2.pendingPillory, true, 'overnight Drunk & Disorderly must queue pendingPillory for morning');

  // Release first occupant and advance to 08:05 morning -> pendingPillory executes into Stocks!
  world.releaseFromPillory(brawler, 'term_served', npcs, emitLog);
  world.hour = 8.08;
  world.tickCount += 10;
  brawler2.step(world, npcs, emitLog);
  assert.strictEqual(brawler2.inPillory, true, 'queued overnight brawler must lock into Stocks at morning');
  assert.strictEqual(brawler2.pendingPillory, false, 'pendingPillory cleared upon locking into Stocks');
  assert.ok((world.stats.pillorySentences || 0) >= 2, `expected >= 2 pillorySentences, got ${world.stats.pillorySentences}`);
});

test('2. Smokehouse trigger decoupled from rawMeat === 0 and prioritized by Provisioner (with Tier-1 fallback)', () => {
  const { Sim } = loadSim.createSimContext(1002, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  // Clear a patch near spawn with no Craft zone painted to test unzoned compact fallback too
  const px = world.spawnAnchorX;
  const py = world.spawnAnchorY;
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      if (world.inBounds(px + dx, py + dy)) world.setTile(px + dx, py + dy, T.GRASS);
    }
  }
  world.day = 1;
  world.hour = 10.0;
  world.stats.storedRawMeat = 0;
  world.stats.hunts = 12; // mature hunting activity despite 0 live rawMeat
  world.stats.storedHardwood = 0;
  world.stats.storedAshlar = 0;

  assert.strictEqual(world.isSmokehouseMature(), true, 'hunts >= 3 must mark Smokehouse mature even with rawMeat === 0');
  assert.strictEqual(world.canBuildNextFacility('smokehouse'), true, 'canBuildNextFacility("smokehouse") must return true');

  const prov = new Sim.NPC(1, 'Gwen', px, py, { isFemale: 1 });
  prov.calling = 'Provisioner';
  prov.hunger = 95;
  prov.warmth = 95;
  prov.hp = 100;
  prov.inventory.wood = 8;
  prov.inventory.stone = 8;
  prov.inventory.berries = 4; // competing berry task!
  npcs.push(prov);

  // Step Provisioner calling duty until Smokehouse is built (walking to planned site + placing)
  for (let t = 0; t < 40 && world.countIndustrialWorkshops('smokehouse') === 0; t++) {
    world.tickCount++;
    prov.moveCooldown = 0;
    prov.stepCallingDuty(world, npcs, null);
  }
  assert.strictEqual(world.countIndustrialWorkshops('smokehouse'), 1, 'Provisioner must stake and build first Smokehouse with rawMeat === 0');
});

test('3. autopsy_clue logs weaponClass "iron_cleave" for iron_axe murder (matching coroner_report)', () => {
  const { Sim } = loadSim.createSimContext(1003, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const cx = world.spawnAnchorX;
  const cy = world.spawnAnchorY;
  world.setTile(cx, cy, T.GRASS);

  const undertaker = new Sim.NPC(1, 'Bram', cx, cy, { isFemale: 0 });
  undertaker.calling = 'Gravetender';
  const ironKiller = new Sim.NPC(2, 'Kael', cx + 2, cy, { isFemale: 0 });
  ironKiller.tool = 'iron_axe';
  const clubInnocent = new Sim.NPC(3, 'Milo', cx - 2, cy, { isFemale: 0 });
  clubInnocent.tool = 'wood_club';
  const victim = new Sim.NPC(4, 'Vera', cx, cy, { isFemale: 1 });
  victim.alive = false;
  npcs.push(undertaker, ironKiller, clubInnocent, victim);

  assert.strictEqual(Sim.resolveAutopsyWeaponClass('iron_cleave'), 'iron_cleave');
  assert.strictEqual(Sim.resolveAutopsyWeaponClass('iron_blade'), 'iron_blade');
  assert.strictEqual(Sim.doesToolMatchAutopsyWound('iron_axe', 'iron_cleave'), true);
  assert.strictEqual(Sim.doesToolMatchAutopsyWound('wood_club', 'iron_cleave'), false);

  const cs = {
    id: 55,
    crimeType: 'murder',
    victimId: victim.id,
    victimName: victim.name,
    killerId: ironKiller.id,
    woundType: 'iron_cleave',
    x: cx, y: cy,
    bloodLevel: 0.9,
    discovered: true
  };
  world.grid[cy][cx].crimeScene = cs;
  const activeCase = world.openMurderCase(cs);
  assert.ok(activeCase);

  Sim.Logger.reset(world);
  undertaker.stepInvestigateMurder(world, npcs, null);

  let clueEv = null;
  for (let i = 0; i < Sim.Logger.count; i++) {
    const e = Sim.Logger.entries[i];
    if (e && e.data && e.data.subtype === 'autopsy_clue') { clueEv = e; break; }
  }
  assert.ok(clueEv, 'autopsy_clue event must be logged');
  assert.strictEqual(clueEv.data.weaponClass, 'iron_cleave', `expected weaponClass='iron_cleave', got '${clueEv.data.weaponClass}'`);
  assert.strictEqual(clueEv.data.matchedSuspects, 1, 'must match ONLY the iron_axe holder');
  assert.ok(undertaker.getSuspicion(activeCase.id, ironKiller.id) > 0, 'iron_axe suspect must receive autopsy suspicion');
  assert.strictEqual(undertaker.getSuspicion(activeCase.id, clubInnocent.id), 0, 'wood_club holder must NOT match iron_cleave');
});

test('4. Rain-shelter hysteresis keeps Enid indoors while raining instead of oscillating to "Visiting [NPC]"', () => {
  const { Sim } = loadSim.createSimContext(1004, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const hx0 = world.spawnAnchorX - 3;
  const hy0 = world.spawnAnchorY - 2;
  for (let dy = -2; dy <= 10; dy++) {
    for (let dx = -2; dx <= 16; dx++) {
      if (world.inBounds(hx0 + dx, hy0 + dy)) world.setTile(hx0 + dx, hy0 + dy, T.GRASS);
    }
  }
  const home = buildSimpleHome(world, T, hx0, hy0);
  world.weather = 'Rain';
  world.hour = 14.0;
  world.tickCount = 500;

  const enid = new Sim.NPC(1, 'Enid', home.doorX, home.doorY + 1, { isFemale: 1 });
  enid.homeRoomId = home.rmId;
  enid.houseX = home.cx;
  enid.houseY = home.cy;
  enid.dna.sociability = 0.95;
  enid.mood = 'Lonely';
  enid.warmth = 68; // above skipDayRain 55 threshold!
  enid.hunger = 80;
  const friend = new Sim.NPC(2, 'Soren', home.doorX + 6, home.doorY + 2, { isFemale: 0 });
  enid.adjustTrust(friend.id, 0.8);
  npcs.push(enid, friend);

  // Trigger "Heading home out of the rain"
  const retreated = enid.stepIndoorHomeLife(world, npcs, null);
  assert.strictEqual(retreated, true);
  assert.strictEqual(enid.action, 'Heading home out of the rain');
  assert.ok(enid._rainShelterUntil > world.tickCount, '_rainShelterUntil lock must be latched');
  assert.strictEqual(Sim.shouldStaySheltered(enid, world), true, 'shouldStaySheltered must hold true during rain lock');

  // Now test that stepLeisureAndSocial does NOT pull Enid out to visit Soren outdoors!
  enid.x = home.cx;
  enid.y = home.cy;
  enid.action = 'Dry indoors while it rains';
  enid._indoorDwellUntil = 0;
  enid.situation = { hasHome: true, campFoodPerPerson: 5 };
  enid.stepLeisureAndSocial(world, npcs, null);
  assert.ok(!/^Visiting Soren|^Seeking out Soren/.test(enid.action || ''), `must NOT leave rain shelter to visit outdoor friend, got '${enid.action}'`);
});

test('5. Grain utilization: communal Grain Silo stays unprivatized, Commonfolk eat/draw grain, Provisioner bakes grain into rations', () => {
  const { Sim } = loadSim.createSimContext(1005, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const craftX = world.spawnAnchorX + 8;
  const craftY = world.spawnAnchorY - 4;
  for (let y = craftY - 2; y < craftY + 8; y++) {
    for (let x = craftX - 2; x < craftX + 10; x++) {
      if (world.inBounds(x, y)) world.setTile(x, y, T.GRASS);
    }
  }
  for (let y = craftY; y < craftY + 6; y++) {
    for (let x = craftX; x < craftX + 8; x++) {
      world.zoneGrid[y * world.w + x] = 3;
      world._zonedTileCount++;
    }
  }
  world._zoneCounts.craft = 48;
  const ws = world.completeIndustrialWorkshop('grain_silo', craftX, craftY, null, null);
  assert.ok(ws);
  const siloTile = world.grid[ws.cy][ws.cx];

  const cult = new Sim.NPC(1, 'Elda', ws.cx, ws.cy + 1, { isFemale: 1 });
  cult.geniusRole = 'Cultivator';
  cult.homeRoomId = 5;
  cult.inventory.grain = 6;
  npcs.push(cult);

  assert.strictEqual(cult.tryDepositCultivatorHarvest(world), true);
  assert.strictEqual(siloTile.storage.ownerId, 0, 'communal Grain Silo must NEVER be privatized to Cultivator ownerId');
  assert.strictEqual(siloTile.storage.estateId, 0, 'communal Grain Silo must NEVER be stamped with private estateId');

  // Fill surplus grain & empty rations -> Commonfolk can withdraw and eat grain
  siloTile.storage.grain = 40;
  world.stats.storedGrain = 40;
  world.stats.storedRations = 0;

  const worker = new Sim.NPC(2, 'Pip', ws.cx, ws.cy + 1, { isFemale: 0 });
  worker.isCommonfolk = true;
  worker.hunger = 40;
  worker.inventory.berries = 0;
  worker.inventory.rations = 0;
  worker.inventory.grain = 0;
  npcs.push(worker);

  assert.strictEqual(worker.canCommonfolkEatGrainNow(world), true, 'Commonfolk must be allowed to eat surplus grain when dryStored is 0');
  assert.strictEqual(worker.withdrawFoodFromStorage(world), true, 'Commonfolk must withdraw grain from communal Grain Silo');
  assert.ok((worker.inventory.grain || 0) >= 1, 'Commonfolk must receive grain');
  assert.strictEqual(worker.consumeCarriedMeal(world, null, false), true, 'Commonfolk must eat carried grain');
  assert.ok(worker.hunger > 40, 'eating grain must restore hunger');

  // Provisioner bakes carried grain into 2 rations next to a lit hearth when storedRations < 20
  const hx = ws.cx - 4;
  const hy = ws.cy;
  world.setTile(hx, hy, T.HEARTH);
  world.grid[hy][hx].fuel = 200;
  world.grid[hy][hx].temp = 240;
  const prov = new Sim.NPC(3, 'Dora', hx + 1, hy, { isFemale: 1 });
  prov.calling = 'Provisioner';
  prov.inventory.grain = 2;
  prov.inventory.rations = 0;
  prov.inventory.berries = 0;
  npcs.push(prov);
  const baked = prov.handleStorageAndPreservation(world, null, false);
  assert.strictEqual(baked, true);
  assert.strictEqual(prov.inventory.rations, 2, 'baking 1 grain must produce 2 rations');
  assert.strictEqual(prov.inventory.grain, 1, 'baking must consume 1 grain');
});

test('6. All 32 src/*.js parse, BUILD_VERSION=v2.9.6h, index.html ?v=334, PATCH_NOTES[0]=v2.9.6h', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { Sim } = loadSim.createSimContext(1006, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.9.6h');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v2.9.6h');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6h</title>'), 'index.html title must show v2.9.6h');
  const v334 = html.match(/\?v=334/g) || [];
  assert.ok(v334.length >= 33, `expected >= 33 ?v=334 tags, got ${v334.length}`);
  assert.strictEqual((html.match(/\?v=333/g) || []).length, 0, 'no stale ?v=333 tags should remain');
});

console.log('ALL v2.9.6h TESTS PASSED!');
