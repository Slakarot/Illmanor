#!/usr/bin/env node
'use strict';

// Verification suite for v3.0.0 — Commonfolk Labor Pool, Mason-Only Construction & Exile-Shelter Fix
// Usage: node test/test_v30_labor_mason.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

function makeOpenWorld(seed) {
  const { Sim } = loadSim.createSimContext(seed, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const px = world.spawnAnchorX;
  const py = world.spawnAnchorY;
  for (let dy = -12; dy <= 12; dy++) {
    for (let dx = -12; dx <= 12; dx++) {
      if (world.inBounds(px + dx, py + dy)) {
        world.setTile(px + dx, py + dy, T.GRASS);
      }
    }
  }
  world.hour = 10.0;
  world.weather = 'Clear';
  world.day = 3;
  world.tickCount = 300;
  return { Sim, T, world, px, py };
}

test('1. Non-Mason stakes house, Commonfolk hauls wood to site, Mason builds & beneficiary owns home', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3001);
  const npcs = [];
  world._npcsRef = npcs;

  // Non-Mason homeowner commissions a 5x5 wood cottage blueprint
  const owner = new Sim.NPC(1, 'Eira', px, py, { isFemale: 1, traits: ['stoic'] });
  owner.calling = 'Provisioner';
  owner.homeRoomId = 0;
  owner.hunger = 95; owner.warmth = 95; owner.hp = 100;
  const proj = {
    x0: px + 2, y0: py - 2, w: 5, h: 5,
    doorX: px + 4, doorY: py + 2,
    useStone: false, styleName: 'Wood Cottage',
    isAnnex: false, wingRole: 'hearth',
    ticksSpent: 0, lastProgressTick: world.tickCount
  };
  owner.homeProject = proj;
  world.registerConstructionJob(owner, proj);
  npcs.push(owner);
  assert.strictEqual(world.constructionJobs.length, 1, 'commission must register on world.constructionJobs');

  // Strict Mason-only: non-Mason CANNOT build walls even if standing right next to blueprint with wood!
  owner.inventory.wood = 8;
  assert.strictEqual(owner.workOnHomeProject(world, npcs, null), false, 'non-Mason must not execute workOnHomeProject');

  // Commonfolk hauler delivers timber to stagedWood on the staked job
  const hauler = new Sim.NPC(2, 'Toby', px + 4, py + 3, { isCommonfolk: true, isFemale: 0, traits: [] });
  hauler.calling = 'Villager';
  hauler.hunger = 95; hauler.warmth = 95; hauler.hp = 100;
  hauler.inventory.wood = 6;
  npcs.push(hauler);
  assert.strictEqual(hauler.stepCommonfolkLaborPool(world, npcs, null), true, 'Commonfolk must deliver wood to staked job');
  assert.strictEqual(proj.stagedWood, 6, 'stagedWood must receive delivered wood');
  assert.strictEqual(hauler.inventory.wood, 0);

  // Add second batch so Mason can complete all 15 wall segments + 1 door = 16 wood purely from stagedWood
  proj.stagedWood = 16;

  // Mason builds and finishes the commissioned cottage (keeping Mason's own existing home intact!)
  const mason = new Sim.NPC(3, 'Bram', px + 1, py, { isFemale: 0, traits: ['master_mason'] });
  mason.calling = 'Mason';
  mason.homeRoomId = 99;
  mason.houseX = 10; mason.houseY = 10;
  mason.hunger = 95; mason.warmth = 95; mason.hp = 100;
  npcs.push(mason);

  for (let t = 0; t < 200 && world.constructionJobs.length > 0; t++) {
    world.tickCount++;
    mason.moveCooldown = 0;
    mason.x = Math.max(proj.x0 - 1, Math.min(proj.x0 + proj.w, mason.x));
    mason.stepMasonConstructionDuty(world, npcs, null);
  }
  assert.strictEqual(world.constructionJobs.length, 0, 'Mason must complete and remove job from constructionJobs');
  assert.ok(owner.homeRoomId > 0, 'commissioning beneficiary must own the completed cottage');
  assert.strictEqual(mason.homeRoomId, 99, 'Mason must keep their own existing homeId unchanged');
  assert.strictEqual(owner.homeProject, null, 'beneficiary homeProject must clear on completion');
});

test('2. Non-Masons cannot build civic blueprints (Town Jail, Mead Hall, Town Hall, Boarding Hall)', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3002);
  const nonMason = new Sim.NPC(1, 'Sera', px, py, { isFemale: 1, traits: ['workaholic'] });
  nonMason.calling = 'Watchman';
  nonMason.hunger = 95; nonMason.warmth = 95; nonMason.hp = 100;
  nonMason.inventory.stone = 6; nonMason.inventory.wood = 6;
  const npcs = [nonMason];
  world._npcsRef = npcs;

  // Pre-seed staked blueprints
  const site = (ox, oy, w, h) => ({
    x0: px + ox, y0: py + oy, w, h,
    doorX: px + ox + (w >> 1), doorY: py + oy + h - 1,
    stoopX: px + ox + (w >> 1), stoopY: py + oy + h,
    stakedTick: world.tickCount, lastProgressTick: world.tickCount, unreachFails: 0, ticksSpent: 0
  });
  world.gaolProject = site(-6, -6, 6, 5);
  world.tavernCharterPassed = true;
  world.tavernProject = site(1, -6, 6, 5);
  world.mootHallProject = site(-6, 1, 7, 5);
  world.boardingHallProject = site(1, 1, 6, 5);

  assert.strictEqual(nonMason.tryBuildCivicGaol(world, npcs, null), false, 'Watchman must not build Gaol walls');
  nonMason.calling = 'Provisioner';
  assert.strictEqual(nonMason.tryBuildCivicTavern(world, npcs, null), false, 'Provisioner must not build Mead Hall');
  assert.strictEqual(nonMason.tryBuildCivicMootHall(world, npcs, null), false, 'Provisioner must not build Town Hall');
  nonMason.isCommonfolk = true;
  nonMason.calling = 'Villager';
  assert.strictEqual(nonMason.tryBuildOrJoinBoardingHall(world, npcs, null), false, 'Commonfolk must not build Boarding Hall');

  // Verify zero walls were laid anywhere in the 4 staked sites
  for (const s of [world.gaolProject, world.tavernProject, world.mootHallProject, world.boardingHallProject]) {
    for (let y = s.y0; y < s.y0 + s.h; y++) {
      for (let x = s.x0; x < s.x0 + s.w; x++) {
        assert.strictEqual(Sim.isWallTile(world.grid[y][x].type), false, `no wall expected at (${x},${y}) from non-Mason`);
      }
    }
  }
});

test('3. Zero-Mason deadlock rescue auto-promotes eligible Commonfolk when blueprints exist', () => {
  const { Sim, world, px, py } = makeOpenWorld(3003);
  const owner = new Sim.NPC(1, 'Alden', px, py, { isFemale: 0 });
  owner.calling = 'Provisioner';
  const cf = new Sim.NPC(2, 'Milo', px + 1, py, { isCommonfolk: true, isFemale: 0, traits: ['workaholic'] });
  cf.calling = 'Villager';
  const npcs = [owner, cf];
  world._npcsRef = npcs;

  // Before any job: no rescue promotion
  assert.strictEqual(world.ensureMasonAvailable(npcs, null), null);

  // Register blueprint with 0 Masons -> Milo auto-promoted!
  world.registerConstructionJob(owner, { x0: px + 3, y0: py, w: 5, h: 5, doorX: px + 5, doorY: py + 4, styleName: 'Wood Cottage', ticksSpent: 0 });
  assert.strictEqual(cf.calling, 'Mason', 'Commonfolk must be auto-promoted to Mason when Mason count is 0');
  assert.strictEqual(cf.isCommonfolk, false, 'promoted Mason must graduate from Commonfolk');
});

test('4. Commonfolk haul cured food from Drying Rack to Granary and ore to Smithy, respecting survival', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3004);
  const cf = new Sim.NPC(1, 'Pip', px, py, { isCommonfolk: true, isFemale: 0, traits: [] });
  cf.calling = 'Villager';
  cf.hunger = 90; cf.warmth = 90; cf.hp = 100;
  const npcs = [cf];
  world._npcsRef = npcs;

  // Low hunger aborts labor pool immediately (survival first!)
  cf.hunger = 25;
  cf.inventory.rations = 4;
  assert.strictEqual(cf.stepCommonfolkLaborPool(world, npcs, null), false, 'hungry Commonfolk must prioritize survival over labor');

  // Place Drying Rack with cured rations + outdoor Stone Granary
  world.setTile(px + 2, py, T.DRYING_RACK);
  world.grid[py][px + 2].storage = { berries: 0, rations: 4, smokedMeat: 0, smokedFish: 0, grain: 0, wood: 0, stone: 0, lastCheckedTick: 0 };
  world.setTile(px - 1, py, T.STONE_GRANARY);
  world.grid[py][px - 1].storage = { berries: 0, rations: 0, smokedMeat: 0, smokedFish: 0, grain: 0, wood: 0, stone: 0, lastCheckedTick: 0 };
  world.rebuildTileRegistries();

  // Healthy Commonfolk deposits surplus cured rations into Granary
  cf.hunger = 90;
  assert.strictEqual(cf.stepCommonfolkLaborPool(world, npcs, null), true, 'Commonfolk must deposit cured rations to Granary');
  assert.strictEqual(world.grid[py][px - 1].storage.rations, 4, 'Granary must receive all 4 rations when well-fed');

  // Collect cured food from Drying Rack when empty-handed
  assert.strictEqual(cf.stepCommonfolkLaborPool(world, npcs, null), true, 'Commonfolk must head to collect cured food from rack');
  assert.strictEqual(cf.action, 'Heading to collect cured food');

  // Deliver ore to Smithy bloomery when carrying ore
  world.setTile(px + 1, py, T.BLOOMERY);
  world.grid[py][px + 1].forgeStock = { ore: 0, wood: 8, ingot: 0, curedLeather: 0 };
  world.rebuildTileRegistries();
  cf.inventory.ore = 3;
  assert.strictEqual(cf.stepCommonfolkLaborPool(world, npcs, null), true, 'Commonfolk must deliver ore to Smithy');
  assert.strictEqual(world.grid[py][px + 1].forgeStock.ore, 3, 'Bloomery forgeStock.ore must increase');
  assert.strictEqual(cf.action, 'Delivered ore to Smithy');

  // Only Festive Commonfolk decorate
  assert.strictEqual(cf.stepFestiveDecorating(world, npcs, null), false, 'non-Festive Commonfolk must not decorate');
});

test('5. Exile-shelter duration cap, cooldown, and temporary outcast camp bounds', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3005);
  const spotter = new Sim.NPC(1, 'Guard', px, py, { isFemale: 0 });
  spotter.calling = 'Watchman';
  const civ = new Sim.NPC(2, 'Nell', px + 2, py, { isFemale: 1, traits: ['coward'] });
  civ.homeRoomId = 1;
  civ.hunger = 80; civ.warmth = 80;
  const exile = new Sim.NPC(3, 'Varg', px + 4, py, { isFemale: 0 });
  exile.isExiled = true;
  exile._exileCampX = px + 30;
  exile._exileCampY = py;
  exile._exileCampUntil = world.tickCount + 1200;
  const npcs = [spotter, civ, exile];
  world._npcsRef = npcs;

  // Trigger exile alert -> civilian gets 90t shelter + 260t cooldown; exile loses camp + 1d cooldown
  assert.strictEqual(world.triggerExileSpottedAlert(spotter, exile, npcs, null), true);
  assert.strictEqual(civ._exileShelterUntil, world.tickCount + 90, 'shelter duration must cap at 90 ticks');
  assert.strictEqual(civ._exileShelterCdUntil, world.tickCount + 260, 'shelter cooldown must be 260 ticks');
  assert.strictEqual(exile._exileCampX, -1, 'spotted exile must lose temporary camp');
  assert.ok(exile._exileCampCooldownUntil >= world.tickCount + 840, 'spotted exile must enter 1-day camp rebuild cooldown');

  // Repeated alert while on cooldown must NOT extend civilian shelter
  world.tickCount += 150;
  assert.strictEqual(world.triggerExileSpottedAlert(spotter, exile, npcs, null), true);
  assert.ok(civ._exileShelterUntil < world.tickCount, 'cooldown must block infinite re-sheltering');

  // Exile temporary camp rejects <22 tiles from town and enforces duration + rebuild cooldown
  world.tickCount = 2000;
  exile._exileCampCooldownUntil = 0;
  world.minDistToClanTown = () => 12;
  assert.strictEqual(exile.stepExileTemporaryShelter(world, npcs, null), false, 'camp must reject <22 tiles from town');

  world.minDistToClanTown = () => 28;
  exile.x = px; exile.y = py;
  world.setTile(px, py, T.GRASS);
  world.unlockedBounds = { minX: 0, maxX: world.w - 1, minY: 0, maxY: world.h - 1 };
  assert.strictEqual(exile.stepExileTemporaryShelter(world, npcs, null), true, 'camp establishes cleanly >=22 tiles away');
  assert.strictEqual(exile._exileCampUntil, world.tickCount + 1680, 'camp duration must be 2 days (1680 ticks)');

  // Expire camp -> triggers 1-day rebuild cooldown
  world.tickCount += 1680;
  assert.strictEqual(exile.stepExileTemporaryShelter(world, npcs, null), false, 'expired camp tears down');
  assert.strictEqual(exile._exileCampX, -1);
  assert.strictEqual(exile._exileCampCooldownUntil, world.tickCount + 840, 'expired camp starts 1-day cooldown');

  // Civilian shelter auto-clears immediately when exile leaves range
  civ._exileShelterUntil = world.tickCount + 80;
  world.exileAlertTimer = 50;
  world.exileAlertTargetId = exile.id;
  exile.x = px + 40; exile.y = py + 40;
  assert.strictEqual(civ.stepShelterFromExileAlert(world), false, 'shelter must clear when exile >30 tiles away');
  assert.strictEqual(civ._exileShelterUntil, 0);
});

test('6. All 32 src/*.js parse, BUILD_VERSION=v3.0.0, index.html ?v=341, PATCH_NOTES[0]=v3.0.0', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { Sim } = loadSim.createSimContext(3006, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.0.0');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v3.0.0');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.0.0</title>'), 'index.html title must show v3.0.0');
  const v341 = html.match(/\?v=341/g) || [];
  assert.ok(v341.length >= 33, `expected >= 33 ?v=341 tags, got ${v341.length}`);
  assert.strictEqual((html.match(/\?v=340/g) || []).length, 0, 'no stale ?v=340 tags should remain');
});

test('7. Strict 1-job-per-owner guard & Sim.Save auto-heal of duplicate constructionJobs', () => {
  const { Sim, T, world, px, py } = makeOpenWorld(3007);
  const owner = new Sim.NPC(1, 'Eira', px, py, { isFemale: 1 });
  owner.calling = 'Provisioner';
  owner.homeRoomId = 0;
  const mason = new Sim.NPC(2, 'Bram', px + 1, py, { isFemale: 0 });
  mason.calling = 'Mason';
  const npcs = [owner, mason];
  world._npcsRef = npcs;

  // Calling planHomeProject repeatedly must never create more than 1 job for Eira
  owner.planHomeProject(world, npcs, { x: px, y: py });
  assert.ok(owner.homeProject, 'first planHomeProject must stake blueprint');
  const firstJob = owner.homeProject;
  owner.homePlanCooldown = 0;
  owner.planHomeProject(world, npcs, { x: px, y: py });
  assert.strictEqual(owner.homeProject, firstJob, 'active homeProject must not be overwritten');
  assert.strictEqual(world.constructionJobs.length, 1, 'strictly 1 job per owner');

  // Inject duplicate orphaned jobs (simulating a pre-hotfix autosave) -> save/load heals automatically
  world.constructionJobs.push({ jobId: 99, ownerId: 1, ownerName: 'Eira', x0: px + 6, y0: py + 6, w: 5, h: 5, doorX: px + 8, doorY: py + 10, stagedWood: 0, stagedStone: 0, stakedTick: world.tickCount, lastProgressTick: world.tickCount });
  world.constructionJobs.push({ jobId: 100, ownerId: 1, ownerName: 'Eira', x0: px - 8, y0: py + 6, w: 5, h: 5, doorX: px - 6, doorY: py + 10, stagedWood: 0, stagedStone: 0, stakedTick: world.tickCount, lastProgressTick: world.tickCount });
  const saved = Sim.Save.serialize(world, npcs, 'dup_test');
  const loaded = Sim.Save.deserialize(JSON.stringify(saved));
  assert.strictEqual(loaded.world.constructionJobs.length, 1, 'deserialize must prune duplicate orphaned constructionJobs');
});

console.log('ALL v3.0.0 LABOR & MASON TESTS PASSED!');
