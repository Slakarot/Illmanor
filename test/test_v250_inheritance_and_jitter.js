// test_v250_inheritance_and_jitter.js — Verification suite for v2.5.0 Estate Inheritance, Squatter Eviction & Task-Jitter Cleanup
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

function loadSim() {
  global.window = global;
  global.Sim = {};
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scriptOrder = [];
  const re = /<script src="(src\/[^"?]+)(?:\?v=\d+)?"><\/script>/g;
  let m;
  while ((m = re.exec(html)) !== null) scriptOrder.push(m[1]);
  const headlessSkip = new Set(['src/renderer.js', 'src/ui.js', 'src/main.js']);
  for (const rel of scriptOrder) {
    if (headlessSkip.has(rel)) continue;
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInThisContext(code, { filename: rel });
  }
  return { Sim: global.Sim, html };
}

function buildTestBox(world, x0, y0, w, h, doorOffset = 2, isStone = false) {
  const T = global.Sim.CONFIG.TILES;
  const wallType = isStone ? T.STONE_WALL : T.WOOD_WALL;
  const floorType = isStone ? T.STONE_FLOOR : T.WOOD_FLOOR;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const edge = (x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1);
      if (edge) {
        if (y === y0 + h - 1 && x === x0 + doorOffset) {
          world.grid[y][x] = world.createTile(T.WOOD_DOOR);
        } else {
          world.grid[y][x] = world.createTile(wallType);
        }
      } else {
        world.grid[y][x] = world.createTile(floorType);
      }
    }
  }
  world.grid[y0 + 1][x0 + 1] = world.createTile(T.HEARTH);
  world.grid[y0 + 1][x0 + 1].fuel = 100;
  world.recalculateRooms();
  const rmId = world.roomGrid[(y0 + 2) * world.w + (x0 + 2)];
  const estId = world.getEstateIdForRoom(rmId);
  return { rmId, estId, est: world.getEstateById(estId), fx: x0 + 2, fy: y0 + 2 };
}

function makeNpc(id, name, x, y, extra = {}) {
  const n = new global.Sim.NPC(id, name, x, y, { isFemale: id % 2 === 0 ? 1 : 0 });
  n.alive = true;
  n.isCommonfolk = false;
  n.ageDays = extra.ageDays ?? 25;
  n.lastStage = n.getStage();
  n.hp = extra.hp ?? 100;
  n.hunger = extra.hunger ?? 80;
  n.warmth = extra.warmth ?? 80;
  n.traits = [];
  n.traitSet = Object.create(null);
  if (extra.dna) Object.assign(n.dna, extra.dna);
  if (extra.traits) {
    for (const tr of extra.traits) {
      n.traits.push(tr);
      n.traitSet[tr] = 1;
    }
  }
  return n;
}

function main() {
  const { Sim, html } = loadSim();

  // 1. Syntax check across all src/*.js
  const srcFiles = fs.readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).sort();
  assert(srcFiles.length >= 24, `Expected >= 24 src/*.js files, got ${srcFiles.length}`);
  for (const f of srcFiles) {
    new vm.Script(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'), { filename: `src/${f}` });
  }
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.5.0', `Expected v2.5.0, got ${Sim.BUILD_VERSION}`);
  assert(html.includes('<title>Illmanor — v2.5.0</title>'), 'index.html missing v2.5.0 title');
  assert(html.includes('src/main.js?v=260'), 'index.html missing ?v=260');
  assert.strictEqual(Sim.CD.TASK_COMMIT, 33, 'Expected Sim.CD.TASK_COMMIT = 33');
  assert.strictEqual(Sim.CD.COUNT, 34, 'Expected Sim.CD.COUNT = 34');
  console.log(`PASS 1: All ${srcFiles.length}/${srcFiles.length} src/*.js parse cleanly, v2.5.0 / ?v=260 / Sim.CD.TASK_COMMIT verified`);

  // 2. Inheritance priority: Spouse > Adult Child > Youth pendingHeirId > Clan Kin (Multi-room) + Contested Claims + Heirless vacancy
  const logs = [];
  const log = (msg, cat) => logs.push({ msg, cat });
  const { world } = Sim.createSeededValley({ mapArchetype: 'classic_valley', seed: 'v250-inherit-1', vibe: 'standard' });
  const T = Sim.CONFIG.TILES;
  // Clear a flat grass patch near (20..60, 10..26) for clean deterministic estates
  for (let y = 8; y < 30; y++) {
    for (let x = 18; x < 64; x++) {
      world.grid[y][x] = world.createTile(T.GRASS);
    }
  }
  world.recalculateRooms();

  const b1 = buildTestBox(world, 20, 10, 6, 5, 2, true);
  const b2 = buildTestBox(world, 30, 10, 5, 5, 2, false);
  const b3 = buildTestBox(world, 40, 10, 5, 5, 2, false);
  const b4 = buildTestBox(world, 50, 10, 6, 5, 2, true);
  const b5 = buildTestBox(world, 20, 20, 5, 5, 2, false);
  // Refresh estate references after final recalculateRooms()
  b1.est = world.getEstateById(b1.estId);
  b2.est = world.getEstateById(b2.estId);
  b3.est = world.getEstateById(b3.estId);
  b4.est = world.getEstateById(b4.estId);
  b5.est = world.getEstateById(b5.estId);
  b1.est.roomCount = 2;
  b1.est.isStoneManor = true;
  b1.est.tier = 4;
  b4.est.roomCount = 2;
  b4.est.isStoneManor = true;
  b4.est.tier = 4;

  const npcs = [];
  const owner1 = makeNpc(1, 'Alden', b1.fx, b1.fy, { ageDays: 45 });
  const spouse1 = makeNpc(2, 'Maren', b1.fx, b1.fy, { ageDays: 42 });
  const adultKid = makeNpc(3, 'Torin', b2.fx, b2.fy, { ageDays: 22 });
  const youthKid = makeNpc(4, 'Pip', b3.fx, b3.fy, { ageDays: 6 });
  const clanHeir = makeNpc(5, 'Freya', b4.fx, b4.fy, { ageDays: 30 });
  const clanRival = makeNpc(6, 'Garrick', b4.fx, b4.fy, { ageDays: 29, traits: ['turf_builder', 'vengeful'] });
  const loner = makeNpc(7, 'Odo', b5.fx, b5.fy, { ageDays: 35 });
  const squatter = makeNpc(8, 'Vex', b3.fx, b3.fy, { ageDays: 26, dna: { aggression: 0.2 } });
  const brawlSquat = makeNpc(9, 'Brut', b3.fx, b3.fy, { ageDays: 26, traits: ['brawler'], dna: { aggression: 0.85 } });
  npcs.push(owner1, spouse1, adultKid, youthKid, clanHeir, clanRival, loner, squatter, brawlSquat);
  world._npcsRef = npcs;

  // Assign estates & family links
  world.assignNpcToEstate(owner1, b1.est, world.getRoomById(b1.rmId), b1.fx, b1.fy, npcs);
  world.assignNpcToEstate(spouse1, b1.est, world.getRoomById(b1.rmId), b1.fx, b1.fy, npcs);
  owner1.partnerId = spouse1.id;
  spouse1.partnerId = owner1.id;
  owner1.childIds = [adultKid.id, youthKid.id];
  adultKid.parentIds = [owner1.id, spouse1.id];
  youthKid.parentIds = [owner1.id, spouse1.id];

  // 2a. Spouse inherits over adult child
  owner1.alive = false;
  const h1 = world.transferDeceasedOwnership(owner1, npcs, log);
  assert.strictEqual(h1, spouse1.id, `Expected spouse (${spouse1.id}) to inherit over adult child, got ${h1}`);
  assert(logs.some((l) => l.msg.includes('Maren inherited Alden\'s Stone Manor')), 'Missing spouse inheritance log');

  // 2b. Adult child inherits over youth when spouse dies (and releases smaller cottage b2!)
  world.assignNpcToEstate(adultKid, b2.est, world.getRoomById(b2.rmId), b2.fx, b2.fy, npcs);
  spouse1.alive = false;
  const h2 = world.transferDeceasedOwnership(spouse1, npcs, log);
  assert.strictEqual(h2, adultKid.id, `Expected adult child (${adultKid.id}) to inherit, got ${h2}`);
  assert.strictEqual(b2.est.isVacant, true, 'Adult child previous smaller cottage must become a Civic Vacancy');

  // 2c. Youth-only heir sets pendingHeirId on b3
  const b3Mom = makeNpc(10, 'Elda', b3.fx, b3.fy, { ageDays: 38 });
  npcs.push(b3Mom);
  world.assignNpcToEstate(b3Mom, b3.est, world.getRoomById(b3.rmId), b3.fx, b3.fy, npcs);
  b3Mom.childIds = [youthKid.id];
  youthKid.parentIds = [b3Mom.id];
  b3Mom.alive = false;
  const h3 = world.transferDeceasedOwnership(b3Mom, npcs, log);
  assert.strictEqual(h3, 0, 'Youth-only heir should hold estate in trust, not immediately transfer');
  assert.strictEqual(b3.est.pendingHeirId, youthKid.id, 'Expected b3.est.pendingHeirId = youthKid.id');
  assert.strictEqual(world.estateHistory[b3.estId].pendingHeirId, youthKid.id, 'estateHistory must mirror pendingHeirId');
  assert.strictEqual(world.findBestVacantEstate(loner, npcs)?.est?.id !== b3.estId, true, 'Reserved youth estate must be skipped by findBestVacantEstate');

  // Save/Load round-trip of pendingHeirId
  const ser = Sim.Save.serialize(world, npcs, 'v250-test');
  const loaded = Sim.Save.deserialize(ser);
  assert.strictEqual(loaded.world.estateHistory[b3.estId].pendingHeirId, youthKid.id, 'Sim.Save must round-trip pendingHeirId');

  // 2d. Clan kin inheritance on multi-room Stone Manor + Contested Claim trust drop / feud
  const manorOwner = makeNpc(11, 'Haldor', b4.fx, b4.fy, { ageDays: 55 });
  npcs.push(manorOwner);
  manorOwner.clanId = 7;
  clanHeir.clanId = 7;
  clanRival.clanId = 7;
  manorOwner.adjustTrust(clanHeir.id, 0.85);
  clanHeir.adjustTrust(manorOwner.id, 0.85);
  manorOwner.adjustTrust(clanRival.id, 0.25);
  clanRival.adjustTrust(manorOwner.id, 0.25);
  world.assignNpcToEstate(manorOwner, b4.est, world.getRoomById(b4.rmId), b4.fx, b4.fy, npcs);
  b4.est.roomCount = 2;
  b4.est.isStoneManor = true;
  clanHeir.homeRoomId = 0; // lives separately
  clanRival.homeRoomId = 0;
  const beforeRivalTrust = clanRival.getTrust(clanHeir.id);
  manorOwner.alive = false;
  const h4 = world.transferDeceasedOwnership(manorOwner, npcs, log);
  assert.strictEqual(h4, clanHeir.id, `Expected high-trust clan kin (${clanHeir.id}) to inherit manor, got ${h4}`);
  assert(clanRival.getTrust(clanHeir.id) < beforeRivalTrust - 0.3, 'Rival [Turf-Builder]/[Vengeful] kin must take sharp trust penalty');
  assert(logs.some((l) => l.msg.includes('CONTESTED INHERITANCE!')), 'Missing contested inheritance drama log');

  // 2e. Heirless loner leaves estate vacant
  world.assignNpcToEstate(loner, b5.est, world.getRoomById(b5.rmId), b5.fx, b5.fy, npcs);
  loner.alive = false;
  const h5 = world.transferDeceasedOwnership(loner, npcs, log);
  assert.strictEqual(h5, 0, 'Heirless loner should have no heir');
  assert.strictEqual(b5.est.isVacant, true, 'Heirless loner estate must remain vacant');
  console.log('PASS 2: Succession priority, upsizing vacancy, youth pendingHeirId, clan kin, contested claim, heirless vacancy & Sim.Save round-trip verified');

  // 3. Squatter eviction drama (peaceful, watchman, brawl) + Youth coming-of-age claim
  squatter.homeRoomId = 0;
  squatter.squatEstateId = b3.estId;
  squatter.x = b3.fx;
  squatter.y = b3.fy;
  youthKid.ageDays = 16; // comes of age
  youthKid.traits = [];
  youthKid.traitSet = Object.create(null);
  youthKid.dna.aggression = 0.2;
  const claimed = world.claimPendingInheritedEstate(youthKid, npcs, log);
  assert(claimed && claimed.id === b3.estId, 'Youth heir must claim pending estate on coming of age');
  assert.strictEqual(b3.est.pendingHeirId, 0, 'pendingHeirId must clear once claimed');
  assert.strictEqual(b3.est.ownerId, youthKid.id, 'ownerId must transfer to youth heir');
  assert.strictEqual(squatter.squatEstateId, 0, 'Squatter must be cleared on peaceful eviction');
  assert(logs.some((l) => l.msg.includes('yielded Estate') && l.msg.includes('peacefully')), 'Expected peaceful eviction log');

  // Watchman summons path
  squatter.squatEstateId = b3.estId;
  squatter.x = b3.fx;
  squatter.y = b3.fy;
  youthKid.traits = ['lawful'];
  youthKid.traitSet = Object.create(null);
  youthKid.traitSet.lawful = 1;
  const watchRes = youthKid.confrontEstateSquatter(world, b3.est, squatter, npcs, log);
  assert.strictEqual(watchRes, 'watchman', `Expected watchman path, got ${watchRes}`);
  assert(logs.some((l) => l.msg.includes('summoned a Watchman')), 'Expected watchman summons log');

  // Porch brawl path
  brawlSquat.homeRoomId = 0;
  brawlSquat.squatEstateId = b3.estId;
  brawlSquat.x = b3.fx;
  brawlSquat.y = b3.fy;
  youthKid.traits = ['brawler'];
  youthKid.traitSet = Object.create(null);
  youthKid.traitSet.brawler = 1;
  youthKid.dna.aggression = 0.85;
  const brawlRes = youthKid.confrontEstateSquatter(world, b3.est, brawlSquat, npcs, log);
  assert.strictEqual(brawlRes, 'brawl', `Expected brawl path, got ${brawlRes}`);
  assert.strictEqual(youthKid.combatTargetId, brawlSquat.id, 'Porch brawl must engage combatTargetId');
  assert(logs.some((l) => l.msg.includes('brawled on the porch')), 'Expected porch brawl log');
  console.log('PASS 3: Youth coming-of-age claim & all 3 squatter eviction paths (peaceful, watchman, brawl) verified');

  // 4. Task-commitment hysteresis (raw fish, bridge repair, foraging, idle stroll blocking & emergency breaks)
  const worker = makeNpc(12, 'Bram', 25, 25, { ageDays: 28 });
  worker.isCommonfolk = true;
  world.tickCount = 500;
  worker.commitTaskHysteresis(world, 'haul_raw_fish', 38);
  assert.strictEqual(worker.getActiveTaskCommit(world), 'haul_raw_fish', 'Expected active haul_raw_fish commit');
  // Idle stroll must be blocked while committed
  assert.strictEqual(worker.stepCommonfolkAmbientRoam(world, [worker], log), false, 'Strolling valley paths must not preempt active task commit');
  // Still committed at +20 ticks
  world.tickCount = 520;
  assert.strictEqual(worker.getActiveTaskCommit(world), 'haul_raw_fish', 'Task commit should persist within 38-tick window');
  // Expires cleanly at +39 ticks
  world.tickCount = 539;
  assert.strictEqual(worker.getActiveTaskCommit(world), '', 'Task commit should expire cleanly');

  // Critical hunger (<25) breaks commit immediately
  worker.commitTaskHysteresis(world, 'bridge_repair', 38);
  worker.hunger = 20;
  assert.strictEqual(worker.getActiveTaskCommit(world), '', 'Critical hunger (<25) must immediately break task commit');
  worker.hunger = 80;

  // Critical warmth (<25) breaks commit immediately
  worker.commitTaskHysteresis(world, 'forage_berry', 34, 'Foraging berries');
  worker.warmth = 20;
  assert.strictEqual(worker.getActiveTaskCommit(world), '', 'Critical warmth (<25) must immediately break task commit');
  worker.warmth = 80;

  // Active Moot Hall vote breaks commit immediately
  worker.commitTaskHysteresis(world, 'haul_raw_fish', 38);
  world.activeVoteSession = { tallied: false };
  assert.strictEqual(worker.getActiveTaskCommit(world), '', 'Active Moot Hall vote must immediately break task commit');
  world.activeVoteSession = null;

  console.log('PASS 4: Sim.CD.TASK_COMMIT hysteresis holds commitments, blocks idle strolls, and breaks on critical survival/votes');
  console.log('ALL v2.5.0 INHERITANCE, SQUATTER & TASK-JITTER CHECKS PASSED (4/4)');
}

main();
