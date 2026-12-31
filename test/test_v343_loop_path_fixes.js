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
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function main() {
  verifyAllScriptsParse();

  // Check 1: Version, ?v=356, PATCH_NOTES[0]
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.4.3</title>'), 'Expected v3.4.3 title in index.html');
  const v356 = html.match(/\?v=356/g) || [];
  assert.ok(v356.length >= 33, `Expected >= 33 ?v=356 tags, got ${v356.length}`);
  assert.strictEqual((html.match(/\?v=355/g) || []).length, 0, 'No stale ?v=355 tags should remain');

  const { Sim } = createSimContext(4343, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.4.3');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v3.4.3');
  console.log('[PASS] Check 1: Scripts parse, BUILD_VERSION=v3.4.3, ?v=356 & PATCH_NOTES[0]');

  const T = Sim.CONFIG.TILES;

  // Check 2: Syndicate border-fencing target clamped strictly inside unlocked frontier bounds
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, ub.minX, ub.minY, ub.maxX - 1, ub.maxY - 1, true);

    const thug = new Sim.NPC(1, 'Rask', cx, cy, { ageDays: 28, isCommonfolk: false });
    thug.societyId = 1;
    thug.societyType = 'syndicate';
    const soc = { id: 1, active: true, name: 'Iron Ring', stash: 10, lastFenceDay: -99, hqX: cx, hqY: cy };
    world.getSocietyById = () => soc;

    const target = thug.findSyndicateFenceBorderTile(world, soc);
    assert.ok(target, 'Should find valid unlocked border tile');
    assert.ok(target.x >= ub.minX && target.x < ub.maxX && target.y >= ub.minY && target.y < ub.maxY,
      `Fence target (${target.x},${target.y}) breached unlockedBounds`);
    assert.ok(!world.grid[target.y][target.x].frontierLocked, 'Fence target must not be frontierLocked');
    assert.ok(target.x !== 2 && target.x !== world.w - 3, 'Must not pick hardcoded locked map edges x=2/x=173');

    // Unreachable border contingency -> 300-tick cooldown
    thug.findSyndicateFenceBorderTile = () => null;
    world.tickCount = 500;
    const res = thug.stepSyndicateDuty(world, [thug], null);
    assert.strictEqual(res, false);
    assert.ok(thug._syndFenceCooldownUntil >= 800, `Expected 300t fence cooldown, got ${thug._syndFenceCooldownUntil - 500}`);
    console.log('[PASS] Check 2: Syndicate contraband fencing clamped inside unlocked frontier with 300t fallback cooldown');
  }

  // Check 3: "Stashing berries in camp" suppressed during snow/cold retreat
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 8, cy - 8, cx + 8, cy + 8, true);

    // Place a friendly camp crate nearby
    world.setTile(cx + 4, cy, T.WOOD_CRATE);
    world.grid[cy][cx + 4].storage = { berries: 2, rations: 0, wood: 0, stone: 0, ownerId: 1 };
    if (world._storageTiles) world._storageTiles.push({ x: cx + 4, y: cy });

    const n = new Sim.NPC(1, 'Tove', cx, cy, { ageDays: 26, isCommonfolk: false });
    n.inventory.berries = 5;
    n.memory.spoilAwareness = 0.8;
    n.warmth = 32;
    world.weather = 'Snow';
    world.season = 'Winter';
    n._warmthRetreatLock = true;
    n.action = 'Heading home out of the snow';

    n.handleStorageAndPreservation(world, null, false);
    assert.notStrictEqual(n.action, 'Stashing berries in camp', 'Must NOT stash berries in camp while retreating from snow');
    console.log('[PASS] Check 3: "Stashing berries in camp" suppressed during snow/cold retreat');
  }

  // Check 4: Frostward Tonic pickup & immediate consumption at Apothecary Shelf
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 6, cy - 6, cx + 6, cy + 6, true);
    world.tickCount = 1000;
    world.season = 'Winter';
    world.ambientTemp = -6;
    world.stats.storedFrostTonics = 2;

    const shelfX = cx + 2;
    const shelfY = cy;
    world.setTile(shelfX, shelfY, T.APOTHECARY_SHELF);
    const shelfTile = world.grid[shelfY][shelfX];
    shelfTile.apothecary = { poultice: 0, calmingDraught: 0, frostTonic: 2 };
    shelfTile.isIndoors = true;
    shelfTile.roomId = 7;
    world.grid[cy][cx + 1].isIndoors = true;
    world.grid[cy][cx + 1].roomId = 7;

    const v = new Sim.NPC(1, 'Gerd', cx + 1, cy, { ageDays: 28, isCommonfolk: false });
    v.warmth = 42;
    v.findAccessibleApothecaryShelf = () => ({ x: shelfX, y: shelfY, tile: shelfTile });

    const drank = v.tryUseOrDrawRemedy(world, [v], null);
    assert.strictEqual(drank, true, 'Villager at Apothecary Shelf must consume Frostward Tonic immediately');
    assert.strictEqual(shelfTile.apothecary.frostTonic, 1, 'Shelf frostTonic count must decrement by 1');
    assert.strictEqual(world.stats.storedFrostTonics, 1, 'world.stats.storedFrostTonics must decrement by 1');
    assert.ok(v._frostwardUntil >= 1600, 'Frostward buff must be applied (~600t)');
    assert.strictEqual(v.action, 'Drinking Frostward Tonic');
    assert.strictEqual(v._remedyFetchItem || '', '', 'Remedy fetch task must clear cleanly');

    // Empty shelf contingency -> 180t cooldown
    shelfTile.apothecary.frostTonic = 0;
    v._frostwardUntil = 0;
    v.warmth = 42;
    v.setCd(Sim.CD.REMEDY_FETCH, 0);
    const emptyRes = v.tryUseOrDrawRemedy(world, [v], null);
    assert.strictEqual(emptyRes, false);
    assert.ok(v.onCd(Sim.CD.REMEDY_FETCH, 1000), 'Empty shelf must apply REMEDY_FETCH cooldown');
    console.log('[PASS] Check 4: Frostward Tonic consumed on arrival, buff applied, task cleared & empty cooldown set');
  }

  // Check 5: Town Jail barPos exclusion during prisoner pacing
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 4, cy - 4, cx + 4, cy + 4, true);
    const gaol = { x0: cx - 2, y0: cy - 2, w: 5, h: 5, roomId: 42, cellX: cx, cellY: cy, bedX: cx - 1, bedY: cy - 1, barX: cx + 1, barY: cy };
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        world.setTile(x, y, T.STONE_FLOOR);
        world.grid[y][x].isIndoors = true;
        world.grid[y][x].roomId = 42;
      }
    }
    world.setTile(gaol.barX, gaol.barY, T.IRON_BAR_WALL);
    world.grid[gaol.barY][gaol.barX].isIndoors = true;
    world.grid[gaol.barY][gaol.barX].roomId = 42;
    world.gaol = gaol;
    world.gaolEstateId = 12;

    const inmate = new Sim.NPC(1, 'Varg', cx, cy, { ageDays: 30, isCommonfolk: false });
    inmate.isImprisoned = true;
    for (let i = 0; i < 40; i++) {
      const p1 = inmate.findWalkableGaolCellTile(world, gaol, [inmate], false);
      const p2 = inmate.findWalkableGaolCellTile(world, gaol, [inmate], true);
      if (p1) assert.ok(!(p1.x === gaol.barX && p1.y === gaol.barY), 'Pacing tile must NEVER be barPos');
      if (p2) assert.ok(!(p2.x === gaol.barX && p2.y === gaol.barY), 'Bar-view stand tile must NEVER be barPos');
    }
    console.log('[PASS] Check 5: Town Jail pacing strictly excludes barPos and wall/bar tiles');
  }

  // Check 6: Mead Hall seat spots & Tavernkeep interior fixture stand tiles + Peacemaker threshold = 5
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 5, cy - 5, cx + 5, cy + 5, true);
    for (let y = cy - 2; y <= cy + 2; y++) {
      for (let x = cx - 2; x <= cx + 2; x++) {
        world.setTile(x, y, T.WOOD_FLOOR);
      }
    }
    world.setTile(cx, cy - 1, T.BREWING_VAT);
    world.setTile(cx - 1, cy - 1, T.HEARTH);
    for (let y = cy - 2; y <= cy + 2; y++) {
      for (let x = cx - 2; x <= cx + 2; x++) {
        world.grid[y][x].isIndoors = true;
        world.grid[y][x].roomId = 55;
        world.grid[y][x].frontierLocked = false;
      }
    }
    world.tavernEstateId = 55;
    world.tavern = { x0: cx - 3, y0: cy - 3, w: 7, h: 7, roomId: 55, vatX: cx, vatY: cy - 1, hearthX: cx - 1, hearthY: cy - 1, tables: [[cx + 1, cy]], bars: [[cx, cy]] };
    world.isInsideTavern = (tx, ty) => world.grid[ty] && world.grid[ty][tx] && world.grid[ty][tx].roomId === 55;

    const spots = world.getTavernSeatSpots();
    assert.ok(spots && spots.length > 0, 'Should return walkable Mead Hall seat spots');
    for (const [sx, sy] of spots) {
      const st = world.grid[sy][sx];
      assert.ok(st.type !== T.BREWING_VAT && st.type !== T.HEARTH && st.type !== T.BAR_COUNTER,
        `Seat spot (${sx},${sy}) must not be a solid fixture`);
      assert.ok(world.isTileWalkable(st), `Seat spot (${sx},${sy}) must be walkable`);
    }

    const keeper = new Sim.NPC(1, 'Alda', cx + 2, cy + 2, { ageDays: 32, isCommonfolk: false });
    keeper.calling = 'Tavernkeep';
    const vatStand = keeper.findTavernStandTileNear(world, world.tavern, cx, cy - 1, 2);
    assert.ok(vatStand && !(vatStand.x === cx && vatStand.y === cy - 1), 'Vat stand tile must be walkable & adjacent');
    assert.ok(world.isTileWalkable(world.grid[vatStand.y][vatStand.x]));

    // Peacemaker awakening threshold: 2/3/4 brawls must NOT awaken; 5 must awaken!
    const pm = new Sim.NPC(2, 'Mira', cx, cy, { ageDays: 29, isCommonfolk: false });
    const f1 = new Sim.NPC(3, 'Tor', cx, cy, { ageDays: 25, isCommonfolk: false });
    const f2 = new Sim.NPC(4, 'Hal', cx + 1, cy, { ageDays: 25, isCommonfolk: false });
    pm.traits = [];
    pm.dna.empathy = 0.9;
    world.tickCount = 200;
    for (let b = 1; b <= 4; b++) {
      world.tickCount += 200;
      f1.combatTargetId = f2.id; f1.isNonLethalBrawl = true;
      f2.combatTargetId = f1.id; f2.isNonLethalBrawl = true;
      f1.setCd(Sim.CD.BRAWL_PACIFIED, 0);
      f2.setCd(Sim.CD.BRAWL_PACIFIED, 0);
      pm.setCd(Sim.CD.PEACEMAKER_LOCK, 0);
      pm.tryPeacemakerIntervene(world, [pm, f1, f2], null);
      assert.strictEqual(pm._brawlsBroken, b, `Expected _brawlsBroken=${b}`);
      assert.strictEqual(pm.hasTrait('peacemaker'), false, `Peacemaker must NOT awaken at ${b} brawl(s)`);
    }
    world.tickCount += 200;
    f1.combatTargetId = f2.id; f1.isNonLethalBrawl = true;
    f2.combatTargetId = f1.id; f2.isNonLethalBrawl = true;
    f1.setCd(Sim.CD.BRAWL_PACIFIED, 0);
    f2.setCd(Sim.CD.BRAWL_PACIFIED, 0);
    pm.setCd(Sim.CD.PEACEMAKER_LOCK, 0);
    pm.tryPeacemakerIntervene(world, [pm, f1, f2], null);
    assert.strictEqual(pm._brawlsBroken, 5, 'Expected _brawlsBroken=5');
    assert.strictEqual(pm.hasTrait('peacemaker'), true, 'Peacemaker MUST awaken at 5 brawls');
    console.log('[PASS] Check 6: Mead Hall walkable seat/vat spots & Peacemaker threshold raised to 5');
  }

  // Check 7: Fire-bucket haul diagonal riverbank fill, no-fire abort & 150-tick stall abort
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 22, cy - 10, cx + 22, cy + 10, true);
    world.tickCount = 2000;

    // 7a: Watchman diagonally adjacent to water fills bucket instead of deadlocking (Manhattan=2, Chebyshev=1)
    world.setTile(cx + 2, cy, T.WATER);
    world.setTile(cx + 12, cy, T.WOOD_WALL);
    world.grid[cy][cx + 12].onFire = true;
    world.grid[cy][cx + 12].temp = 200;
    world.activeBlazes = [{ originX: cx + 12, originY: cy, lastX: cx + 12, lastY: cy }];
    world._townWells = [];

    const wm = new Sim.NPC(1, 'Wystan', cx + 1, cy + 1, { ageDays: 30, isCommonfolk: false });
    wm.calling = 'Watchman';
    wm.hasQuenchFlask = 0;
    wm.hasWaterBucket = 0;
    wm.findNearestReachableTile = (w, tileType) => (tileType === T.WATER ? { x: cx + 2, y: cy } : null);

    const filled = wm.tryDouseNearbyFire(world, [wm], null);
    assert.strictEqual(filled, true, 'Watchman diagonally adjacent to water should fill bucket');
    assert.strictEqual(wm.hasWaterBucket, 1, 'hasWaterBucket must become 1 on diagonal adjacency');
    assert.strictEqual(wm.action, 'Filling fire bucket at river');

    // 7b: Active bucket haul aborts cleanly when no active blaze exists
    wm.action = 'Hauling bucket to river for fire';
    world.activeBlazes = [];
    const noFireRes = wm.tryDouseNearbyFire(world, [wm], null);
    assert.strictEqual(noFireRes, false);
    assert.strictEqual(wm.hasWaterBucket, 0, 'Bucket haul must reset hasWaterBucket when no active fire exists');
    assert.strictEqual(wm.action, '', 'Bucket haul action must clear when no active fire exists');

    // 7c: Stationary stall for >= 150 ticks aborts bucket haul and sets 180t cooldown
    world.activeBlazes = [{ originX: cx + 12, originY: cy, lastX: cx + 12, lastY: cy }];
    wm.x = cx;
    wm.y = cy;
    wm.hasWaterBucket = 0;
    wm._bucketHaulCooldownUntil = 0;
    wm.findNearestReachableTile = (w, tileType) => (tileType === T.WATER ? { x: cx + 20, y: cy } : null);
    wm.moveToward = () => true;

    let res = false;
    for (let t = 2000; t <= 2140; t += 10) {
      world.tickCount = t;
      res = wm.tryDouseNearbyFire(world, [wm], null);
      assert.strictEqual(res, true, `Should still be attempting bucket haul at t=${t}`);
    }
    world.tickCount = 2150;
    res = wm.tryDouseNearbyFire(world, [wm], null);
    assert.strictEqual(res, false, 'Bucket haul must abort after 150-tick stationary stall');
    assert.strictEqual(wm.hasWaterBucket, 0, 'hasWaterBucket must be 0 after stall abort');
    assert.strictEqual(wm.action, '', 'Bucket haul action must clear after stall abort');
    assert.strictEqual(wm._bucketHaulCooldownUntil, 2330, 'Expected 180t bucket-haul cooldown (2150+180)');

    world.tickCount = 2160;
    const cdRes = wm.tryDouseNearbyFire(world, [wm], null);
    assert.strictEqual(cdRes, false, 'Bucket haul must remain skipped during cooldown');
    console.log('[PASS] Check 7: Fire-bucket diagonal fill, no-fire abort & 150t stall abort verified');
  }

  console.log('ALL v3.4.3 LOOP & PATH CHECKS PASSED');
}

main();
