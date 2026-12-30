'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function clearGrass(world, cx, cy, r) {
  const T = SimRef.CONFIG.TILES;
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false;
      t.onFire = false;
      t.frontierLocked = false;
      t.roomId = 0;
      t.doorRoomId = 0;
      t.doorRoomIdB = 0;
      const idx = y * world.w + x;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function resetWildlife(world) {
  for (let i = 0; i < world.wildlife.length; i++) {
    const an = world.wildlife[i];
    an.active = false;
    an.id = 0;
    an.targetedById = 0;
    an.grazeCd = 0;
    an.raidTargetX = -1;
    an.raidTargetY = -1;
    an.raidTargetKind = '';
    an.lastRaidedTick = -9999;
    an.lastRaidedX = -1;
    an.lastRaidedY = -1;
    an.bountyUntil = 0;
    an.bountyById = 0;
  }
}

function activateDeer(world, x, y, kind = 'deer') {
  const an = world.wildlife[0];
  an.id = ++world._nextWildlifeId;
  an.active = true;
  an.kind = kind;
  an.x = x; an.y = y; an.rx = x; an.ry = y; an.tx = x; an.ty = y;
  an.hp = 16; an.maxHp = 16;
  an.state = 'grazing';
  an.moveCd = 0;
  an.fleeTicks = 0;
  an.grazeCd = 0;
  an.raidTargetX = -1; an.raidTargetY = -1; an.raidTargetKind = '';
  an.lastRaidedTick = -9999; an.lastRaidedX = -1; an.lastRaidedY = -1;
  an.bountyUntil = 0; an.bountyById = 0;
  an.targetedById = 0;
  return an;
}

let SimRef = null;

function run() {
  // Check 1: Syntax, BUILD_VERSION=v3.2.0, ?v=346, PATCH_NOTES[0]=v3.2.0
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.2.0</title>'), 'Expected v3.2.0 title in index.html');
  const v346 = html.match(/\?v=346/g) || [];
  assert.ok(v346.length >= 33, `Expected >= 33 ?v=346 tags, got ${v346.length}`);

  const { Sim } = createSimContext(101, { headless: true });
  SimRef = Sim;
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.2.0', `Expected v3.2.0, got ${Sim.BUILD_VERSION}`);
  assert.ok(Sim.PATCH_NOTES && Sim.PATCH_NOTES[0].version === 'v3.2.0', 'Expected PATCH_NOTES[0].version === v3.2.0');
  console.log('[PASS] Check 1: Syntax parse, BUILD_VERSION=v3.2.0, ?v=346 & PATCH_NOTES[0]');

  const T = Sim.CONFIG.TILES;
  const world = new Sim.World();
  const cx = Math.floor((world.unlockedBounds.minX + world.unlockedBounds.maxX) / 2);
  const cy = Math.floor((world.unlockedBounds.minY + world.unlockedBounds.maxY) / 2);
  clearGrass(world, cx, cy, 18);

  // Check 2: Golden Grain preferred over closer Berry Bush + graze cooldown prevents stripping
  resetWildlife(world);
  const berryX = cx + 2;
  const berryY = cy;
  world.setTile(berryX, berryY, T.BERRY_BUSH);
  world.grid[berryY][berryX].berries = 3;

  const cropX = cx + 6;
  const cropY = cy;
  world.setTile(cropX, cropY, T.CROP_PLOT);
  const cropTile = world.grid[cropY][cropX];
  cropTile.cropStage = 0.85;
  cropTile.frontierLocked = false;

  const deer = activateDeer(world, cx, cy, 'deer');
  const picked = world.pickWildlifeForageTarget(deer);
  assert.strictEqual(picked, true, 'Expected deer to pick a forage target');
  assert.strictEqual(deer.raidTargetKind, 'crop', `Expected deer to prefer Golden Grain over Berry Bush, got ${deer.raidTargetKind}`);
  assert.strictEqual(deer.raidTargetX, cropX, 'Expected raidTargetX to be crop plot');
  assert.strictEqual(deer.raidTargetY, cropY, 'Expected raidTargetY to be crop plot');

  world.tickCount = 500;
  for (let i = 0; i < 60 && cropTile.cropStage >= 0.85; i++) {
    world.tickCount++;
    world.stepWildlife([]);
  }
  assert.ok(cropTile.cropStage < 0.85, `Expected deer to graze cropStage below 0.85, got ${cropTile.cropStage}`);
  assert.ok(cropTile.lastGrazedTick > 0, 'Expected cropTile.lastGrazedTick to be stamped');
  assert.ok(deer.grazeCd >= 160, `Expected grazeCd cooldown >= 160, got ${deer.grazeCd}`);
  assert.ok((world.stats.cropRaids || 0) >= 1, 'Expected stats.cropRaids to increment');
  const stageAfterFirstRaid = cropTile.cropStage;
  for (let i = 0; i < 15; i++) {
    world.tickCount++;
    world.stepWildlife([]);
  }
  assert.strictEqual(cropTile.cropStage, stageAfterFirstRaid, 'Expected graze cooldown to prevent rapid re-stripping');
  console.log('[PASS] Check 2: Wildlife prefers unfenced Golden Grain over Berry Bushes with graze cooldown');

  // Check 3: Hard fence & gate deterrence (no entry, no corner-cut, no spawn inside, clean fallback)
  clearGrass(world, cx, cy, 18);
  resetWildlife(world);
  const fCropX = cx;
  const fCropY = cy;
  world.setTile(fCropX, fCropY, T.CROP_PLOT);
  const fCropTile = world.grid[fCropY][fCropX];
  fCropTile.cropStage = 0.90;
  fCropTile.frontierLocked = false;
  // Ring of Timber Fences with a Wood Door gate on the South side
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      world.setTile(fCropX + dx, fCropY + dy, (dx === 0 && dy === 1) ? T.WOOD_DOOR : T.DECOR_FENCE);
    }
  }
  assert.strictEqual(world.isWildlifeFenceOrGate(T.DECOR_FENCE), true);
  assert.strictEqual(world.isWildlifeFenceOrGate(T.WOOD_DOOR), true);
  assert.strictEqual(world.isTileEnclosedForWildlife(fCropX, fCropY, 160), true, 'Fenced plot must be enclosed for wildlife');
  assert.strictEqual(world.findWildlifeNextStep(cx + 3, cy, fCropX, fCropY, 260, false), null, 'Wildlife must not path into fenced plot');
  assert.strictEqual(world.canWildlifeStep(cx + 1, cy + 2, cx, cy + 1), false, 'Diagonal corner-cut into gate/fence blocked');
  // Test diagonal corner cut between two corner-adjacent fences
  world.setTile(cx + 8, cy, T.DECOR_FENCE);
  world.setTile(cx + 9, cy + 1, T.DECOR_FENCE);
  assert.strictEqual(world.canWildlifeStep(cx + 8, cy + 1, cx + 9, cy), false, 'Wildlife must not cut diagonal fence corners');

  const outsideDeer = activateDeer(world, cx + 3, cy, 'deer');
  const blockedBefore = world.chronicle.filter((c) => c && c.cat === 'blockers').length;
  for (let i = 0; i < 60; i++) {
    world.tickCount++;
    world.stepWildlife([]);
  }
  assert.strictEqual(fCropTile.cropStage, 0.90, 'Fenced crop plot must remain untouched');
  assert.ok(!(outsideDeer.x === fCropX && outsideDeer.y === fCropY), 'Deer must never enter fenced plot');
  const blockedAfter = world.chronicle.filter((c) => c && c.cat === 'blockers').length;
  assert.strictEqual(blockedAfter, blockedBefore, 'Enclosed plots must not emit TASK_BLOCKED events');
  console.log('[PASS] Check 3: Hard fence & gate deterrence blocks entry, corner-cuts & spawns with zero TASK_BLOCKED');

  // Check 4: Villager-to-Hunter complaint, priority hunt, resolution & neglect trust dip
  clearGrass(world, cx, cy, 18);
  resetWildlife(world);
  world.hunterComplaints = [];
  const rCropX = cx;
  const rCropY = cy;
  world.setTile(rCropX, rCropY, T.CROP_PLOT);
  world.grid[rCropY][rCropX].cropStage = 0.65;
  const raider = activateDeer(world, rCropX, rCropY, 'boar');
  raider.state = 'raiding';
  raider.raidTargetKind = 'crop';
  raider.raidTargetX = rCropX;
  raider.raidTargetY = rCropY;
  raider.lastRaidedTick = world.tickCount;
  raider.lastRaidedX = rCropX;
  raider.lastRaidedY = rCropY;

  const cult = new Sim.NPC(1, 'Alden', cx - 2, cy, { calling: 'Provisioner', ageDays: 28 });
  cult.geniusRole = 'Cultivator';
  cult._world = world;
  cult._forceCropComplaintScan = true;
  cult.trust[2] = 0.20;

  const hunter = new Sim.NPC(2, 'Rowan', cx - 3, cy, { calling: 'Hunter', ageDays: 30 });
  hunter._world = world;
  hunter.tool = 'iron_axe';

  const roster = [cult, hunter];
  world._npcsRef = roster;
  const lodged = cult.stepCropRaidComplaint(world, roster, () => {});
  assert.strictEqual(lodged, true, 'Expected Cultivator to lodge crop raid complaint');
  assert.strictEqual(world.hunterComplaints.length, 1, 'Expected 1 complaint recorded');
  assert.strictEqual(hunter._priorityHuntAnimalId, raider.id, 'Expected Hunter priority target to match raiding boar');
  assert.ok((raider.bountyUntil || 0) > world.tickCount, 'Expected raiding boar to carry bountyUntil');

  // Test Hunter resolves complaint on kill and trust rises
  world.resolveHunterComplaintsForAnimal(raider.id, hunter, roster);
  assert.strictEqual(world.hunterComplaints[0].resolved, true, 'Expected complaint resolved on kill');
  assert.ok(cult.getTrust(hunter.id) > 0.20, 'Expected complainant trust boost after Hunter resolves raid');

  // Test unanswered complaint expiry causes trust dip
  world.hunterComplaints = [];
  const trustBeforeNeglect = cult.getTrust(hunter.id);
  const comp2 = world.lodgeCropRaidComplaint(cult, hunter, null, rCropX, rCropY, 'deer', () => {});
  assert.ok(comp2 && !comp2.resolved, 'Expected open complaint before expiry');
  world.tickCount = comp2.expiresTick + 10;
  world.stepHunterComplaints(roster);
  assert.ok(cult.getTrust(hunter.id) < trustBeforeNeglect, `Expected trust dip on unanswered complaint (${trustBeforeNeglect} -> ${cult.getTrust(hunter.id)})`);
  console.log('[PASS] Check 4: Villager-to-Hunter complaint, priority hunt & neglect trust dip');

  // Check 5: Active witness-aware Poacher loop (defers near Watchman/Hunter, succeeds unseen, caught = crime + trust drop)
  clearGrass(world, cx, cy, 18);
  resetWildlife(world);
  world.tickCount = 1000;
  world.hour = 22.0; // Night window
  world._pillories = [];
  world.setTile(cx + 1, cy, T.FISH_TRAP);
  const trapTile = world.grid[cy][cx + 1];
  trapTile.fishTrap = { rawFish: 2, cap: 2, progress: 0, ownerId: 2, ownerName: 'Rowan' };
  world._fishTraps = [{ x: cx + 1, y: cy }];

  const poacher = new Sim.NPC(3, 'Vane', cx + 4, cy, { calling: 'Drifter', ageDays: 26, traits: ['poacher'] });
  poacher._world = world;
  poacher._crimeDeferUntil = 0;

  const watchman = new Sim.NPC(4, 'Garrick', cx + 1, cy + 4, { calling: 'Watchman', ageDays: 32 });
  watchman._world = world;
  watchman.hp = 100;
  watchman.trust[3] = 0.25;

  // 5a: Approaching with Watchman watching -> defers
  const deferred = poacher.tryPoacherSkim(world, [poacher, watchman, hunter], () => {});
  assert.strictEqual(deferred, false, 'Poacher should defer approaching fish trap while Watchman has LOS');
  assert.ok((poacher._crimeDeferUntil || 0) > world.tickCount, 'Expected _crimeDeferUntil to be set');

  // 5b: Catch in the act at d=1 by Watchman -> crime log, stats & trust drop
  poacher.x = cx; poacher.y = cy;
  poacher._crimeDeferUntil = 0;
  const poachBefore = world.stats.poachings || 0;
  const trustBeforeCatch = watchman.getTrust(poacher.id);
  const raided = poacher.tryPoacherSkim(world, [poacher, watchman], () => {});
  assert.strictEqual(raided, true, 'Expected fish trap raid to execute at d=1');
  assert.ok((world.stats.poachings || 0) > poachBefore, 'Expected stats.poachings increment');
  assert.ok(watchman.getTrust(poacher.id) < trustBeforeCatch, 'Expected Watchman trust drop on catching poacher');

  // 5c: Wild game hunting without Hunter leave -> blocked near Hunter, succeeds unseen at night
  poacher._crimeDeferUntil = 0;
  poacher.x = cx; poacher.y = cy + 6;
  hunter.x = cx + 2; hunter.y = cy + 6;
  poacher.setCd(Sim.CD.HUNT, 0);
  const wildTarget = activateDeer(world, cx + 4, cy + 6, 'deer');
  const blockedByHunter = poacher.tryHuntWildGame(world, [poacher, hunter], () => {});
  assert.strictEqual(blockedByHunter, false, 'Poacher must defer wild-game hunt near awake Hunter');
  assert.ok((poacher._crimeDeferUntil || 0) > world.tickCount, 'Expected _crimeDeferUntil after Hunter spotted stalk');

  // Move Hunter far away -> poacher cleanly takes unseen wild game at night
  hunter.x = cx - 16; hunter.y = cy - 16;
  poacher._crimeDeferUntil = 0;
  poacher.setCd(Sim.CD.HUNT, 0);
  poacher.x = cx + 3; poacher.y = cy + 6;
  wildTarget.hp = 5;
  const poachBefore2 = world.stats.poachings || 0;
  const unseenKill = poacher.tryHuntWildGame(world, [poacher, hunter], () => {});
  assert.strictEqual(unseenKill, true, 'Expected poacher to harvest wild game unseen at night');
  assert.ok((world.stats.poachings || 0) > poachBefore2, 'Expected unauthorized wild-game poaching to increment stats.poachings');
  console.log('[PASS] Check 5: Active witness-aware Poacher loop (deferral, caught report/trust drop & stealth hunt)');

  console.log('ALL v3.2.0 WILDLIFE, CROP-RAIDING & POACHER TESTS PASSED.');
}

run();
