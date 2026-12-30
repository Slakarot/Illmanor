'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function run() {
  // Check 5: Syntax parse & v3.1.2 / ?v=345 version bump
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.1.2</title>'), 'Expected v3.1.2 title in index.html');
  const v345 = html.match(/\?v=345/g) || [];
  assert.ok(v345.length >= 33, `Expected >= 33 ?v=345 tags, got ${v345.length}`);

  const { Sim } = createSimContext(202, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.1.2', 'Expected Sim.BUILD_VERSION === v3.1.2');
  console.log('[PASS] Check 5: Syntax parse & v3.1.2 / ?v=345 version check');

  const T = Sim.CONFIG.TILES;
  const world = new Sim.World();
  const cx = Math.floor((world.unlockedBounds.minX + world.unlockedBounds.maxX) / 2);
  const cy = Math.floor((world.unlockedBounds.minY + world.unlockedBounds.maxY) / 2);
  for (let y = cy - 12; y <= cy + 12; y++) {
    for (let x = cx - 12; x <= cx + 12; x++) {
      world.setTile(x, y, T.GRASS);
      world.grid[y][x].isIndoors = false;
      world.grid[y][x].onFire = false;
      world.grid[y][x].frontierLocked = false;
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();

  // Check 1: Civic priority over private wing annexes + no stale Town Hall / Mead Hall expiry
  const mootSite = {
    x0: cx + 2, y0: cy - 3, w: 7, h: 5, doorX: cx + 5, doorY: cy + 1,
    stoopX: cx + 5, stoopY: cy + 2, useStone: true, stakedTick: 0, lastProgressTick: 0, unreachFails: 40,
    stagedStone: 0, stagedWood: 0
  };
  const tavernSite = {
    x0: cx - 10, y0: cy - 3, w: 6, h: 5, doorX: cx - 7, doorY: cy + 1,
    stoopX: cx - 7, stoopY: cy + 2, useStone: true, stakedTick: 0, lastProgressTick: 0, unreachFails: 40,
    stagedStone: 0, stagedWood: 0
  };
  world.mootHallProject = mootSite;
  world.tavernProject = tavernSite;
  world.tavernCharterPassed = true;
  world.day = 25;
  world.tickCount = 25 * 840;

  const annexJob = {
    jobId: 99, ownerId: 1, x0: cx, y0: cy + 3, w: 3, h: 3, doorX: cx + 1, doorY: cy + 5,
    isAnnex: true, isRepair: false, useStone: true, stagedStone: 0, stagedWood: 0
  };
  world.constructionJobs = [annexJob];

  const mason = new Sim.NPC(1, 'Mason', cx, cy, { calling: 'Mason', ageDays: 30 });
  mason._world = world;
  mason.homeRoomId = 1;
  mason.hunger = 95; mason.warmth = 95; mason.hp = 100;
  mason.inventory.stone = 4; mason.inventory.wood = 4;
  mason.tool = 'stone_axe';
  let calledMoot = false;
  let calledAnnex = false;
  mason.workOnHomeProject = () => { calledAnnex = true; return true; };
  mason.tryBuildCivicMootHall = () => { calledMoot = true; return true; };
  assert.strictEqual(mason.stepMasonConstructionDuty(world, [mason], null), true);
  assert.strictEqual(calledMoot, true, 'Mason must prioritize Town Hall over private isAnnex');
  assert.strictEqual(calledAnnex, false, 'Mason must NOT work private isAnnex while Town Hall is staked');

  // Unstarted Town Hall & Mead Hall must NOT expire on idle/unreachFails
  delete mason.tryBuildCivicMootHall;
  mason.tryBuildCivicMootHall(world, [mason], null);
  assert.strictEqual(world.mootHallProject, mootSite, 'Town Hall stake must never expire on idle');
  assert.strictEqual(mootSite.unreachFails, 0);
  mason.clearWorkErrand('civic_moot');
  mason.tryBuildCivicTavern(world, [mason], null);
  assert.strictEqual(world.tavernProject, tavernSite, 'Mead Hall stake must never expire on idle');
  assert.strictEqual(tavernSite.unreachFails, 0);

  // Villager hauler prioritizes Town Hall delivery over private isAnnex
  world.tavernProject = null;
  world.countSiteRemainingMaterials = () => ({ stone: 10, wood: 6 });
  const mainVillager = new Sim.NPC(2, 'Grad', cx, cy, { calling: 'Villager', isCommonfolk: false, ageDays: 28 });
  mainVillager._world = world;
  mainVillager.isCommonfolk = false;
  mainVillager.hunger = 95; mainVillager.warmth = 95; mainVillager.hp = 100;
  mainVillager.inventory.stone = 3;
  world.hour = 10;
  assert.strictEqual(mainVillager.stepCommonfolkLaborPool(world, [mason, mainVillager], null), true,
    'Graduated Main Cast Villager must participate in hauling pool');
  assert.strictEqual(mainVillager._cfHaulTargetX, mootSite.doorX, 'Hauler must target Town Hall before private isAnnex');
  console.log('[PASS] Check 1: Civic priority over private annexes & no stale re-staking');

  // Check 2: Carry capacity buff, wood/stone yield buff, and berry surplus throttle (> 120)
  assert.strictEqual(mainVillager.maxCarry(), Sim.CONFIG.MAX_CARRY + 2, 'Villager should get +2 carry capacity');
  mainVillager.inventory.stone = 0;
  mainVillager.inventory.wood = 0;
  mainVillager.inventory.berries = 0;
  mainVillager.tool = 'stone_axe';
  world.setTile(cx + 1, cy, T.STONE_NODE);
  mainVillager.x = cx; mainVillager.y = cy;
  assert.strictEqual(mainVillager.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone', null, false), true);
  assert.strictEqual(mainVillager.inventory.stone, 2, 'Villager quarry yield should be 2 stone');

  world.setTile(cx - 1, cy, T.TREE);
  assert.strictEqual(mainVillager.seekAndHarvest(world, T.TREE, 'Cutting timber', null, false), true);
  assert.strictEqual(mainVillager.inventory.wood, 3, 'Villager chop yield should be 3 wood');

  // With storedBerries > 120, Villager skips Priority 4 berry foraging and pivots to stone quarrying
  world.mootHallProject = null;
  world.constructionJobs = [];
  world.stats.storedBerries = 150;
  world.stats.storedFood = 10;
  world.stats.storedStone = 0;
  world.getVillageStoredStone = () => 0;
  world.getVillageStoredFood = () => 10;
  world.setTile(cx, cy + 1, T.BERRY_BUSH);
  world.grid[cy + 1][cx].berries = 5;
  mainVillager._cfHaulDomain = '';
  mainVillager._cfHaulUntil = 0;
  mainVillager.inventory.stone = 0;
  mainVillager.inventory.wood = 0;
  mainVillager.stepCommonfolkLaborPool(world, [mainVillager], null);
  assert.ok(/Quarry/i.test(mainVillager.action || '') || /stone/i.test(mainVillager.action || ''),
    `Expected stone quarrying when storedBerries=150, got '${mainVillager.action}'`);
  console.log('[PASS] Check 2: Villager labor pool, yield/carry buffs & berry surplus throttle');

  // Check 3: Zoning Overlay Toggle decoupling (source verification + mock runtime)
  const uiSrc = fs.readFileSync(path.join(ROOT, 'src', 'ui.js'), 'utf8');
  const roSrc = fs.readFileSync(path.join(ROOT, 'src', 'renderer_overlays.js'), 'utf8');
  assert.ok(/App\.zoningBarOpen\s*=\s*true;\s*\r?\n\s*App\.showZoneOverlay\s*=\s*true;/.test(uiSrc),
    'Opening Zoning bar should auto-enable App.showZoneOverlay once');
  assert.ok(/if\s*\(!overlayOn\s*&&\s*!hasDrag\)\s*return;/.test(roSrc),
    'drawDistrictZonesOverlay must gate overlay solely on App.showZoneOverlay');
  assert.ok(/if\s*\(overlayOn\s*&&\s*\(w\._zonedTileCount/.test(roSrc),
    '_zoneOverlayCanvas blit must be gated solely on overlayOn');
  console.log('[PASS] Check 3: Zoning overlay toggle cleanly decoupled from zoningBarOpen');

  // Check 4: Turf View static offscreen cache & viewport culling
  assert.ok(/function bakeTurfStaticCache\(/.test(roSrc), 'Expected bakeTurfStaticCache helper');
  assert.ok(/_turfCacheRoadRev/.test(roSrc) && /_roadRev/.test(fs.readFileSync(path.join(ROOT, 'src', 'world.js'), 'utf8')),
    'Expected _roadRev invalidation wired for Turf static cache');
  assert.ok(/ctx\.drawImage\(_turfCacheCanvas,\s*sx,\s*sy,\s*sw,\s*sh,\s*sx,\s*sy,\s*sw,\s*sh\)/.test(roSrc),
    'Expected clipped viewport sub-rect blit for _turfCacheCanvas');
  assert.ok(!/ctx\.fillStyle\s*=\s*'#ef4444';\s*\r?\n\s*ctx\.globalAlpha\s*=\s*0\.30;\s*\r?\n\s*ctx\.stroke\(\);/.test(roSrc),
    'Stray ctx.stroke() inside contested tile loop must be removed');
  console.log('[PASS] Check 4: Turf View cached offscreen layer, roadRev invalidation & viewport culling');

  console.log('ALL v3.1.2 CIVIC/SUPPLY/UI/PERF TESTS PASSED.');
}

run();
