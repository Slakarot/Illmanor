#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function clearArea(world, T, x0, y0, x1, y1, unlock = true) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false;
      t.onFire = false;
      t.temp = 20;
      t.roomId = 0;
      t.frontierLocked = !unlock;
      t.playerPropId = 0;
      t.industrialWorkshopId = 0;
      const idx = y * world.w + x;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
      if (world.zoneGrid) world.zoneGrid[idx] = 0;
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function main() {
  verifyAllScriptsParse();

  // Check 1: Version, ?v=355, PATCH_NOTES[0]
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.4.2</title>'), 'Expected v3.4.2 title in index.html');
  const v355 = html.match(/\?v=355/g) || [];
  assert.ok(v355.length >= 33, `Expected >= 33 ?v=355 tags, got ${v355.length}`);
  assert.strictEqual((html.match(/\?v=354/g) || []).length, 0, 'No stale ?v=354 tags should remain');

  const { Sim } = createSimContext(4242, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.4.2');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v3.4.2');
  assert.strictEqual(Sim.CONFIG.MAX_RESIDENTIAL_SPRAWL_RADIUS, 75);
  console.log('[PASS] Check 1: Scripts parse, BUILD_VERSION=v3.4.2, ?v=355 & PATCH_NOTES[0]');

  const T = Sim.CONFIG.TILES;

  // Check 2: Residential sprawl cap (<= 75 tiles from village core)
  {
    const world = new Sim.World();
    const core = world.getVillageCenter ? world.getVillageCenter() : { x: world.spawnAnchorX, y: world.spawnAnchorY };
    assert.strictEqual(world.isWithinResidentialSprawlCap(core.x, core.y), true, 'Core must be inside sprawl cap');
    assert.strictEqual(world.isWithinResidentialSprawlCap(core.x + 75, core.y), true, 'Distance 75 must be allowed');
    assert.strictEqual(world.isWithinResidentialSprawlCap(core.x + 76, core.y), false, 'Distance 76 must be rejected');
    assert.strictEqual(world.isWithinResidentialSprawlCap(core.x + 80, core.y), false, 'Far-edge > 75 tiles from core must be rejected');

    // Expand unlockedBounds and paint Estates ONLY far away (> 75 tiles from core)
    const farX = Math.min(world.w - 10, core.x + 82);
    const farY = core.y;
    if (Math.abs(farX - core.x) + Math.abs(farY - core.y) > 75) {
      if (world.unlockedBounds) {
        world.unlockedBounds.minX = 2;
        world.unlockedBounds.minY = 2;
        world.unlockedBounds.maxX = world.w - 2;
        world.unlockedBounds.maxY = world.h - 2;
      }
      clearArea(world, T, farX - 5, farY - 5, farX + 5, farY + 5, true);
      world._zonedTileCount = 0;
      for (let y = farY - 3; y <= farY + 3; y++) {
        for (let x = farX - 3; x <= farX + 3; x++) {
          world.zoneGrid[y * world.w + x] = 2;
          world._zonedTileCount++;
        }
      }
      const npc = new Sim.NPC(1, 'SprawlTest', core.x, core.y, { ageDays: 25, isCommonfolk: false });
      npc.alive = true;
      npc.homeRoomId = 0;
      npc.planHomeProject(world, [npc], core);
      if (npc.homeProject) {
        const px = npc.homeProject.x0 + (npc.homeProject.w >> 1);
        const py = npc.homeProject.y0 + (npc.homeProject.h >> 1);
        const dist = Math.abs(px - core.x) + Math.abs(py - core.y);
        assert.ok(dist <= 75, `planHomeProject staked beyond sprawl cap: dist=${dist} at (${px},${py})`);
      }
    }
    console.log('[PASS] Check 2: Residential sprawl cap rejects > 75 tiles from village core');
  }

  // Check 3: Unreachable leisure cooldown on budget_exceeded
  {
    const world = new Sim.World();
    world.tickCount = 1000;
    world.hour = 19.0;
    world.tavernEstateId = 99;
    world.tavern = { x0: 40, y0: 40, w: 6, h: 6, doorX: 42, doorY: 45, stoopX: 42, stoopY: 46 };
    world.tavernAle = 20;
    world.isInsideTavern = () => false;
    world.countTavernPatrons = () => 0;

    const origRand = Math.random;
    Math.random = () => 0.0;
    try {
      const npc = new Sim.NPC(1, 'TavernTest', 50, 50, { ageDays: 28, isCommonfolk: false });
      npc.alive = true; npc.hunger = 80; npc.warmth = 80; npc.psyche = 50;
      npc.moveToward = function () {
        this._lastFailReason = 'budget_exceeded';
        return false;
      };
      const res = npc.stepTavernPatronage(world, [npc], null);
      assert.strictEqual(res, false);
      assert.ok(npc._tavernCooldownUntil >= 1200, `Expected 200t tavern cooldown, got ${npc._tavernCooldownUntil - 1000}`);
      assert.strictEqual(npc._eveningDestKind, 'home_hearth', 'Expected home_hearth fallback commit on budget_exceeded');
    } finally {
      Math.random = origRand;
    }
    console.log('[PASS] Check 3: Mead Hall budget_exceeded applies 200t cooldown & home_hearth commit');
  }

  // Check 4: Frontier-safe Civic Cemetery consecration & isFootprintClear
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const midX = Math.floor((ub.minX + ub.maxX) / 2);
    const midY = Math.floor((ub.minY + ub.maxY) / 2);
    // Mark a patch overlapping the unlocked border as frontierLocked
    const lx = ub.maxX - 3;
    const ly = midY;
    assert.strictEqual(world.isFootprintClear(lx - 2, ly - 2, 5, 5), false, 'isFootprintClear must reject footprints crossing locked border');
    world.grid[midY][midX].frontierLocked = true;
    assert.strictEqual(world.isFootprintClear(midX - 1, midY - 1, 3, 3), false, 'isFootprintClear must reject explicit frontierLocked tiles');
    world.grid[midY][midX].frontierLocked = false;

    const cem = world.consecrateCivicCemetery([], null, null);
    assert.ok(cem, 'Cemetery should consecrate inside unlocked territory');
    for (let y = cem.y0 - 1; y <= cem.y0 + cem.h; y++) {
      for (let x = cem.x0 - 1; x <= cem.x0 + cem.w; x++) {
        assert.ok(x >= ub.minX && x < ub.maxX && y >= ub.minY && y < ub.maxY,
          `Cemetery or its 1-tile perimeter (${x},${y}) breached unlockedBounds`);
        assert.ok(!world.grid[y][x].frontierLocked, `Cemetery tile (${x},${y}) is frontierLocked`);
        if (world.isTileUnlocked) {
          assert.ok(world.isTileUnlocked(x, y), `Cemetery tile (${x},${y}) is locked`);
        }
      }
    }
    console.log('[PASS] Check 4: Civic Cemetery & isFootprintClear reject frontier_locked overlaps');
  }

  // Check 5: Food delivery lock survives Hunter fish-trap/pier scoring, breaks on emergency
  {
    const world = new Sim.World();
    world.tickCount = 500;
    world.hour = 12.0;
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 8, cy - 8, cx + 8, cy + 8, true);

    const hunter = new Sim.NPC(1, 'Hilda', cx, cy, { ageDays: 28, isCommonfolk: false });
    const needy = new Sim.NPC(2, 'Owen', cx + 6, cy, { ageDays: 24, isCommonfolk: false });
    hunter.calling = 'Hunter';
    hunter.alive = true; needy.alive = true;
    hunter.hunger = 80; hunter.warmth = 80; hunter.hp = 90;
    needy.hunger = 25; needy.warmth = 80; needy.hp = 90;
    hunter.partnerId = needy.id;
    hunter.inventory.berries = 4;
    needy.inventory.berries = 0;
    hunter._foodDeliveryTargetId = needy.id;
    hunter.commitWorkErrand(world, 'family_care', 90);

    // Stub calling duty to verify it is NOT reached while food delivery is locked
    let callingReached = false;
    hunter.stepCallingDuty = () => { callingReached = true; return true; };

    hunter.step(world, [hunter, needy], null);
    assert.strictEqual(callingReached, false, 'Food delivery lock must NOT be preempted by Hunter fish-trap/pier calling duty');
    assert.strictEqual(hunter.action, 'Bringing food to Owen', `Expected "Bringing food to Owen", got "${hunter.action}"`);
    assert.strictEqual(hunter._foodDeliveryTargetId, needy.id, 'Delivery lock must stay set until delivered');

    // Emergency override (freezing) must break the lock cleanly
    hunter.moveCooldown = 0;
    hunter.warmth = 10;
    hunter.step(world, [hunter, needy], null);
    assert.strictEqual(hunter._foodDeliveryTargetId, 0, 'Emergency freezing must clear food delivery lock');
    console.log('[PASS] Check 5: Food delivery lock prevents Hunter preemption & breaks on emergency');
  }

  // Check 6: Firefighting & "Fleeing Fire!" never target solid wood_crate or campfire
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 8, cy - 8, cx + 8, cy + 8, true);

    // Burning solid WOOD_CRATE at (cx + 5, cy)
    world.setTile(cx + 5, cy, T.WOOD_CRATE);
    const crate = world.grid[cy][cx + 5];
    crate.onFire = true;
    crate.temp = 540;
    crate.fuel = 80;
    const b = world.createBlaze('ember', cx + 5, cy, null);
    crate.blazeId = b.id;

    const wm = new Sim.NPC(1, 'WatchTest', cx, cy, { ageDays: 28, isCommonfolk: false });
    wm.calling = 'Watchman';
    wm.hp = 100; wm.hasQuenchFlask = 1;
    let movedTo = null;
    wm.moveToward = (w, tx, ty) => { movedTo = { x: tx, y: ty }; return true; };
    const douseStarted = wm.tryDouseNearbyFire(world, [wm], null);
    assert.strictEqual(douseStarted, true, 'Watchman with Quench Flask should engage burning crate');
    assert.ok(movedTo, 'Watchman should path toward a stand tile');
    assert.ok(!(movedTo.x === cx + 5 && movedTo.y === cy), 'Must NOT path directly onto solid burning WOOD_CRATE');
    assert.ok(world.isTileWalkable(world.grid[movedTo.y][movedTo.x]), 'Fire stand tile must be walkable');

    // Campfire placed right at flee vector (cx + 7, cy) -> findSafeFleeDestination must avoid it
    world.setTile(cx + 7, cy, T.CAMPFIRE);
    world.grid[cy][cx + 7].fuel = 200;
    world.grid[cy][cx + 7].temp = 350;
    const safe = wm.findSafeFleeDestination(world, cx - 1, cy, 7);
    assert.ok(safe, 'Must find a safe flee tile');
    assert.ok(world.grid[safe.y][safe.x].type !== T.CAMPFIRE, 'Flee destination must NOT be a CAMPFIRE');
    assert.ok(world.isTileWalkable(world.grid[safe.y][safe.x]), 'Flee destination must be walkable');

    // fleeHazard must reject adjacent CAMPFIRE even if cooler than burning origin
    world.grid[cy][cx].onFire = true;
    world.grid[cy][cx].temp = 540;
    world.setTile(cx + 1, cy, T.CAMPFIRE);
    world.grid[cy][cx + 1].temp = 100;
    world.setTile(cx - 1, cy, T.GRASS);
    world.grid[cy][cx - 1].temp = 120;
    wm.fleeHazard(world, null);
    assert.ok(!(wm.x === cx + 1 && wm.y === cy), 'fleeHazard must never step onto a CAMPFIRE');
    console.log('[PASS] Check 6: Firefighting & Fleeing Fire resolve strictly to walkable non-campfire tiles');
  }

  // Check 7: Arson detection in Town Jail yard & Quartermaster CURE_SURPLUS threshold
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 10, cy - 10, cx + 10, cy + 10, true);
    world.hour = 22.0;
    world.gaolEstateId = 5;
    world.gaol = { x0: cx, y0: cy, w: 6, h: 6, doorX: cx + 2, doorY: cy + 5, stoopX: cx + 2, stoopY: cy + 6, roomId: 9 };

    const pyro = new Sim.NPC(1, 'Pyro', cx + 2, cy + 7, { ageDays: 26, isCommonfolk: false });
    const guard = new Sim.NPC(2, 'Warden', cx + 11, cy + 7, { ageDays: 30, isCommonfolk: false });
    pyro.traits = ['pyromaniac'];
    guard.calling = 'Watchman';
    pyro.alive = true; guard.alive = true;
    guard.isSleeping = false;
    world._npcsRef = [pyro, guard];
    world.activeCases = [];

    const blaze = world.igniteTile(cx + 2, cy + 7, 'arson', pyro, [pyro, guard], null);
    assert.ok(blaze && blaze.arsonCaseId > 0, 'Jail-yard arson must open an arson crime case');
    const ac = world.getCaseById(blaze.arsonCaseId);
    assert.ok(ac && ac.crimeType === 'arson' && ac.killerId === pyro.id, 'Arson case must record pyro as killerId');
    const susp = guard.getSuspicion ? guard.getSuspicion(ac.id, pyro.id) : ((guard.caseSuspicions && guard.caseSuspicions[ac.id] && guard.caseSuspicions[ac.id][pyro.id]) || 0);
    assert.ok(susp >= 0.5, `Watchman near Town Jail arson must gain suspicion (got ${susp})`);

    // CURE_SURPLUS triggers even in Autumn when rawBerries >= 12 and dryStored is low
    world.season = 'Autumn';
    world.stats.storedBerries = 14;
    world.stats.storedRations = 4;
    world.stats.storedSmokedMeat = 0;
    world.stats.storedSmokedFish = 0;
    world.stats.alive = 15;
    const qm = new Sim.NPC(3, 'Quartermaster', cx, cy, { ageDays: 35, isCommonfolk: false });
    qm.calling = 'Provisioner';
    qm.alive = true;
    world.sectorManagers.food = qm.id;
    world.sectorUnlocked.food = true;
    world.evaluateSectorDirectives([pyro, guard, qm], null, 'food');
    assert.strictEqual(world.directives.food.task, 'CURE_SURPLUS', `Expected CURE_SURPLUS directive in Autumn backlog, got "${world.directives.food.task}"`);
    console.log('[PASS] Check 7: Town Jail arson detection & lowered Quartermaster CURE_SURPLUS threshold');

  }

  console.log('ALL v3.4.2 STABILITY CHECKS PASSED');
}

main();
