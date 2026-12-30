'use strict';

const assert = require('assert');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function setWetTile(world, x, y, type) {
  world.setTile(x, y, type);
  const t = world.grid[y][x];
  t.moisture = 0.92;
  t.integrity = type.maxIntegrity;
  t.onFire = false;
  t.frontierLocked = false;
  return t;
}

function makeWetEnv(world) {
  world.weather = 'Rain';
  world.windSpeed = 1.5;
  world.ambientTemp = 12;
}

function clearArea(world, cx, cy, r) {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!world.inBounds(x, y)) continue;
      world.grid[y][x].isIndoors = false;
      world.grid[y][x].onFire = false;
      world.grid[y][x].frontierLocked = false;
      world.grid[y][x].roomId = 0;
      world.grid[y][x].doorRoomId = 0;
      world.grid[y][x].doorRoomIdB = 0;
    }
  }
}

function run() {
  // Check 4: All src/*.js files parse cleanly
  verifyAllScriptsParse();
  console.log('[PASS] Check 4: All src/*.js scripts parse cleanly');

  const { Sim } = createSimContext(202, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World();
  const cx = Math.floor((world.unlockedBounds.minX + world.unlockedBounds.maxX) / 2);
  const cy = Math.floor((world.unlockedBounds.minY + world.unlockedBounds.maxY) / 2);
  clearArea(world, cx, cy, 18);
  for (let y = cy - 18; y <= cy + 18; y++) {
    for (let x = cx - 18; x <= cx + 18; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      world.grid[y][x].frontierLocked = false;
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();

  // Check 1: Unfinished Mead Hall (world.tavernProject) takes 0 decay over 3 rainy days, then decays once complete
  const tvSite = {
    x0: cx - 10, y0: cy - 4, w: 6, h: 5,
    doorX: cx - 7, doorY: cy,
    stoopX: cx - 7, stoopY: cy + 1,
    useStone: false, stakedTick: 0, lastProgressTick: 0
  };
  world.tavernProject = tvSite;
  const tvWall = setWetTile(world, tvSite.x0, tvSite.y0, T.WOOD_WALL);
  const tvDoor = setWetTile(world, tvSite.doorX, tvSite.doorY, T.WOOD_DOOR);
  const tvFloor = setWetTile(world, tvSite.x0 + 1, tvSite.y0 + 1, T.WOOD_FLOOR);
  assert.strictEqual(world.hasAnyActiveConstructionSite(), true, 'Expected active construction site for tavernProject');
  assert.strictEqual(world.isTileInActiveConstructionSite(tvSite.x0, tvSite.y0, 0), true);
  assert.strictEqual(world.isTileInActiveConstructionSite(tvSite.doorX, tvSite.doorY, 0), true);
  assert.strictEqual(world.isTileInActiveConstructionSite(tvSite.x0 + 1, tvSite.y0 + 1, 0), true);

  // Control wall outside blueprint MUST decay during the same ticks
  const ctrlWall = setWetTile(world, cx - 14, cy - 4, T.WOOD_WALL);

  makeWetEnv(world);
  const threeDays = 3 * 840;
  for (let i = 0; i < threeDays; i++) {
    makeWetEnv(world);
    world.tickCount++;
    if (i % 10 === 0) {
      tvWall.moisture = 0.92;
      tvDoor.moisture = 0.92;
      tvFloor.moisture = 0.92;
      ctrlWall.moisture = 0.92;
    }
    world.stepPhysics();
  }
  assert.strictEqual(tvWall.integrity, T.WOOD_WALL.maxIntegrity, `Mead Hall wall decayed while active: ${tvWall.integrity}`);
  assert.strictEqual(tvDoor.integrity, T.WOOD_DOOR.maxIntegrity, `Mead Hall door decayed while active: ${tvDoor.integrity}`);
  assert.strictEqual(tvFloor.integrity, T.WOOD_FLOOR.maxIntegrity, `Mead Hall floor decayed while active: ${tvFloor.integrity}`);
  assert.ok(ctrlWall.integrity < T.WOOD_WALL.maxIntegrity, `Control wall outside blueprint should have decayed: ${ctrlWall.integrity}`);

  // Mark Mead Hall complete (clear tavernProject) -> decay must resume
  world.tavernProject = null;
  assert.strictEqual(world.isTileInActiveConstructionSite(tvSite.x0, tvSite.y0, 0), false);
  for (let i = 0; i < 200; i++) {
    makeWetEnv(world);
    world.tickCount++;
    tvWall.moisture = 0.92;
    tvDoor.moisture = 0.92;
    tvFloor.moisture = 0.92;
    world.stepPhysics();
  }
  assert.ok(tvWall.integrity < T.WOOD_WALL.maxIntegrity, `Completed Mead Hall wall should decay: ${tvWall.integrity}`);
  assert.ok(tvDoor.integrity < T.WOOD_DOOR.maxIntegrity, `Completed Mead Hall door should decay: ${tvDoor.integrity}`);
  assert.ok(tvFloor.integrity < T.WOOD_FLOOR.maxIntegrity, `Completed Mead Hall floor should decay: ${tvFloor.integrity}`);
  console.log('[PASS] Check 1: Unfinished Mead Hall takes 0 decay for 3 rainy days, then decays on completion');

  // Check 2: Unfinished residential cottage in world.constructionJobs takes 0 decay, then decays once removed
  const job = {
    jobId: 777, ownerId: 1,
    x0: cx + 2, y0: cy - 4, w: 5, h: 4,
    doorX: cx + 4, doorY: cy - 1,
    isAnnex: false, isRepair: false, useStone: false
  };
  world.constructionJobs = [job];
  const cotWall = setWetTile(world, job.x0, job.y0, T.WOOD_WALL);
  const cotDoor = setWetTile(world, job.doorX, job.doorY, T.WOOD_DOOR);
  const cotFloor = setWetTile(world, job.x0 + 1, job.y0 + 1, T.WOOD_FLOOR);
  assert.strictEqual(world.hasAnyActiveConstructionSite(), true);
  assert.strictEqual(world.isTileInActiveConstructionSite(job.x0, job.y0, 0), true);

  for (let i = 0; i < threeDays; i++) {
    makeWetEnv(world);
    world.tickCount++;
    cotWall.moisture = 0.92;
    cotDoor.moisture = 0.92;
    cotFloor.moisture = 0.92;
    world.stepPhysics();
  }
  assert.strictEqual(cotWall.integrity, T.WOOD_WALL.maxIntegrity, `Cottage wall decayed while active: ${cotWall.integrity}`);
  assert.strictEqual(cotDoor.integrity, T.WOOD_DOOR.maxIntegrity, `Cottage door decayed while active: ${cotDoor.integrity}`);
  assert.strictEqual(cotFloor.integrity, T.WOOD_FLOOR.maxIntegrity, `Cottage floor decayed while active: ${cotFloor.integrity}`);

  if (world.removeConstructionJob) {
    world.removeConstructionJob(job);
  } else {
    world.constructionJobs = [];
  }
  assert.strictEqual(world.isTileInActiveConstructionSite(job.x0, job.y0, 0), false);
  for (let i = 0; i < 200; i++) {
    makeWetEnv(world);
    world.tickCount++;
    cotWall.moisture = 0.92;
    cotDoor.moisture = 0.92;
    cotFloor.moisture = 0.92;
    world.stepPhysics();
  }
  assert.ok(cotWall.integrity < T.WOOD_WALL.maxIntegrity, `Completed cottage wall should decay: ${cotWall.integrity}`);
  assert.ok(cotDoor.integrity < T.WOOD_DOOR.maxIntegrity, `Completed cottage door should decay: ${cotDoor.integrity}`);
  assert.ok(cotFloor.integrity < T.WOOD_FLOOR.maxIntegrity, `Completed cottage floor should decay: ${cotFloor.integrity}`);
  console.log('[PASS] Check 2: Unfinished residential blueprint takes 0 decay for 3 rainy days, then decays on completion');

  // Check 3: stepLightMaintenance() ignores damaged walls/doors inside an active blueprint, then repairs them once cleared
  const rx = cx - 2;
  const ry = cy + 6;
  // Build a tiny 3x3 enclosed cabin with damaged north wall and damaged south door
  for (let y = ry; y <= ry + 2; y++) {
    for (let x = rx; x <= rx + 2; x++) {
      const edge = (x === rx || x === rx + 2 || y === ry || y === ry + 2);
      world.setTile(x, y, edge ? T.WOOD_WALL : T.WOOD_FLOOR);
    }
  }
  world.setTile(rx + 1, ry + 2, T.WOOD_DOOR);
  world.recalculateRooms();
  const dmgWall = world.grid[ry][rx + 1];
  const dmgDoor = world.grid[ry + 2][rx + 1];
  dmgWall.integrity = 30;
  dmgDoor.integrity = 30;

  const mason = new Sim.NPC(99, 'Bram', rx + 1, ry + 3, { calling: 'Mason', ageDays: 30 });
  mason._world = world;
  mason.inventory.wood = 10;
  mason.homeRoomId = world.grid[ry + 1][rx + 1].roomId;
  world._npcsRef = [mason];

  const repairJob = {
    jobId: 888, ownerId: mason.id,
    x0: rx, y0: ry, w: 3, h: 3,
    doorX: rx + 1, doorY: ry + 2,
    isAnnex: false, isRepair: true, useStone: false
  };
  world.constructionJobs = [repairJob];
  const ignoredWhileActive = mason.stepLightMaintenance(world, () => {});
  assert.strictEqual(ignoredWhileActive, false, 'Expected stepLightMaintenance() to ignore tiles in active blueprint');
  assert.strictEqual(dmgWall.integrity, 30, 'Damaged wall in active blueprint should not be patched');
  assert.strictEqual(dmgDoor.integrity, 30, 'Damaged door in active blueprint should not be patched');

  // Also test Tavernkeep upkeep loop ignores Mead Hall tiles while world.tavernProject is active
  const tk = new Sim.NPC(100, 'Tilda', rx + 1, ry + 3, { calling: 'Tavernkeep', ageDays: 30 });
  tk._world = world;
  tk.inventory.wood = 10;
  world.tavern = {
    exists: true, x0: rx, y0: ry, w: 3, h: 3,
    doorX: rx + 1, doorY: ry + 2, roomId: mason.homeRoomId, estateId: 0,
    hearthX: -1, hearthY: -1, vatX: -1, vatY: -1
  };
  world.tavernProject = { x0: rx, y0: ry, w: 3, h: 3, doorX: rx + 1, doorY: ry + 2, isRepair: true };
  world.hour = 10;
  world.constructionJobs = [];
  const tkAct = tk.stepTavernkeepDuty ? tk.stepTavernkeepDuty(world, () => {}) : false;
  assert.notStrictEqual(tk.action, 'Repairing Mead Hall', `Tavernkeep should not repair active tavernProject (got ${tkAct}, ${tk.action})`);
  assert.strictEqual(dmgWall.integrity, 30, 'Tavernkeep should not patch wall inside active tavernProject');
  assert.strictEqual(dmgDoor.integrity, 30, 'Tavernkeep should not patch door inside active tavernProject');
  world.tavernProject = null;

  // Now that both blueprints are cleared, stepLightMaintenance MUST repair the adjacent damaged door or wall (+55 integrity)
  const actedAfterComplete = mason.stepLightMaintenance(world, () => {});
  assert.strictEqual(actedAfterComplete, true, 'Expected stepLightMaintenance() to repair damaged tile after blueprint cleared');
  assert.ok(dmgDoor.integrity > 30 || dmgWall.integrity > 30,
    `Expected damaged door (${dmgDoor.integrity}) or wall (${dmgWall.integrity}) to be patched after blueprint cleared`);
  console.log('[PASS] Check 3: Repair scanners ignore active unfinished blueprints and resume on completion');

  console.log('ALL CONSTRUCTION DECAY PAUSE CHECKS PASSED');
}

run();
