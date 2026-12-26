// test_v251_stabilization_and_pillory.js — Verification suite for v2.5.1 Soak Stabilization Pass & Pillory Sprite Fix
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
  const re = /<script src="(src\/[^"?]+)(?:\?v=\d+)?"><\/script>/g;
  let m;
  const headlessSkip = new Set(['src/renderer.js', 'src/ui.js', 'src/main.js']);
  while ((m = re.exec(html)) !== null) {
    if (headlessSkip.has(m[1])) continue;
    vm.runInThisContext(fs.readFileSync(path.join(ROOT, m[1]), 'utf8'), { filename: m[1] });
  }
  return { Sim: global.Sim, html };
}

function buildTestBox(world, x0, y0, w, h, doorOffset = 2) {
  const T = global.Sim.CONFIG.TILES;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const edge = (x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1);
      world.grid[y][x] = world.createTile(edge ? (y === y0 + h - 1 && x === x0 + doorOffset ? T.WOOD_DOOR : T.WOOD_WALL) : T.WOOD_FLOOR);
    }
  }
  world.grid[y0 + 1][x0 + 1] = world.createTile(T.HEARTH);
  world.grid[y0 + 1][x0 + 1].fuel = 100;
  world.recalculateRooms();
  const rmId = world.roomGrid[(y0 + 2) * world.w + (x0 + 2)];
  const estId = world.getEstateIdForRoom(rmId);
  return { rmId, estId, est: world.getEstateById(estId), fx: x0 + 2, fy: y0 + 2 };
}

function main() {
  const { Sim, html } = loadSim();
  const rendererSrc = fs.readFileSync(path.join(SRC_DIR, 'renderer.js'), 'utf8');

  // 1. Syntax & version checks
  const srcFiles = fs.readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).sort();
  assert(srcFiles.length >= 24, `Expected >= 24 src/*.js files, got ${srcFiles.length}`);
  for (const f of srcFiles) {
    new vm.Script(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'), { filename: `src/${f}` });
  }
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.5.1', `Expected v2.5.1, got ${Sim.BUILD_VERSION}`);
  assert(html.includes('<title>Illmanor — v2.5.1</title>'), 'index.html missing v2.5.1 title');
  assert(html.includes('src/main.js?v=261'), 'index.html missing ?v=261');
  console.log(`PASS 1: All ${srcFiles.length}/${srcFiles.length} src/*.js parse cleanly, v2.5.1 / ?v=261 verified`);

  const T = Sim.CONFIG.TILES;
  const { world } = Sim.createSeededValley({ mapArchetype: 'classic_valley', seed: 'v251-test-1', vibe: 'standard' });
  for (let y = 8; y < 32; y++) for (let x = 16; x < 56; x++) world.grid[y][x] = world.createTile(T.GRASS);
  world.recalculateRooms();

  const b1 = buildTestBox(world, 20, 10, 6, 5, 2);
  const b2 = buildTestBox(world, 32, 10, 6, 5, 2);
  b1.est = world.getEstateById(b1.estId);
  b2.est = world.getEstateById(b2.estId);

  // 2. Alchemist stale-station recovery (destroyed shelf & moved home) + bloodied-room guard
  const alch = new Sim.NPC(1, 'Elara', b2.fx, b2.fy, { isFemale: 1 });
  alch.alive = true;
  alch.isCommonfolk = false;
  alch.geniusRole = 'Alchemist';
  alch.calling = 'Alchemist';
  alch.ageDays = 30;
  alch.lastStage = 'Adult';
  alch.hunger = 90;
  alch.warmth = 90;
  alch.inventory.wood = 4;
  alch.inventory.stone = 4;
  world._npcsRef = [alch];
  world.assignNpcToEstate(alch, b2.est, world.getRoomById(b2.rmId), b2.fx, b2.fy, [alch]);

  // Place stale Apothecary Shelf owned by Alchemist inside old estate b1
  world.setTile(b1.fx + 1, b1.fy, T.APOTHECARY_SHELF, null, alch);
  const oldShelf = world.grid[b1.fy][b1.fx + 1];
  oldShelf.alchemyOwnerId = alch.id;
  oldShelf.alchemyEstateId = b1.estId;
  if (oldShelf.apothecary) { oldShelf.apothecary.ownerId = alch.id; oldShelf.apothecary.estateId = b1.estId; }
  world.rebuildTileRegistries();

  const foundMoved = world.findAccessibleSpecialistProp(alch, T.APOTHECARY_SHELF, [alch]);
  assert.strictEqual(foundMoved, null, 'Moved Alchemist must clear stale shelf from prior estate and return null');
  assert.strictEqual(oldShelf.alchemyOwnerId, 0, 'Stale alchemyOwnerId must be cleared');

  // Lock PROP_RELOCATE cooldown and verify stepAlchemistDuty clears it to rebuild
  alch.setCd(Sim.CD.PROP_RELOCATE, world.tickCount + 2000);
  alch.stepAlchemistDuty(world, [alch], () => {});
  assert.strictEqual(alch.onCd(Sim.CD.PROP_RELOCATE, world.tickCount), false, 'stepAlchemistDuty must clear stale PROP_RELOCATE cooldown');

  // Bloodied-room suppression on workstation inside b2
  world.setTile(b2.fx + 1, b2.fy, T.ALEMBIC, null, alch);
  const alemTile = world.grid[b2.fy][b2.fx + 1];
  alemTile.alchemyOwnerId = alch.id;
  alemTile.alchemyEstateId = b2.estId;
  world.rebuildTileRegistries();
  assert(world.findAccessibleSpecialistProp(alch, T.ALEMBIC, [alch]), 'Clean Alembic should be accessible');
  const origBloodFn = world.roomHasBloodiedCorpse;
  world.roomHasBloodiedCorpse = (rid) => rid === b2.rmId;
  assert.strictEqual(world.isWorkstationRoomBloodiedForNpc(alch, alemTile), true, 'Bloodied room must flag interior workstation');
  assert.strictEqual(world.findAccessibleSpecialistProp(alch, T.ALEMBIC, [alch]), null, 'Bloodied room must suppress Alembic lookup');
  world.roomHasBloodiedCorpse = origBloodFn;
  console.log('PASS 2: Alchemist stale-station recovery, cooldown clear & bloodied-room workstation suppression verified');

  // 3. Hunter starting-tool hunting, Healer civic vacancy, Cult exposure sleuthProgress, Grain -> tavernAle & Brawl gate
  const hunter = new Sim.NPC(2, 'Torin', 40, 20, { isFemale: 0 });
  hunter.alive = true;
  hunter.isCommonfolk = false;
  hunter.calling = 'Hunter';
  hunter.traits = [];
  hunter.traitSet = Object.create(null);
  hunter.tool = 'none';
  hunter.ageDays = 26;
  hunter.lastStage = 'Adult';
  hunter.hunger = 80;
  hunter.warmth = 80;
  hunter.inventory = { berries: 0, rations: 0, wood: 0, stone: 0, grain: 0, smokedMeat: 0, curedLeather: 0, rawMeat: 0, rawHide: 0, rawFish: 0, smokedFish: 0, herbs: 0, nightshade: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, poultice: 0, frostTonic: 0, calmingDraught: 0, poisonVial: 0 };
  // Give only 1 free carry slot
  hunter.inventory.wood = Math.max(0, hunter.freeCarrySpace() - 1);
  assert.strictEqual(hunter.freeCarrySpace(), 1, 'Expected exactly 1 free carry slot');
  world.wildlife = [{ id: 99, active: true, kind: 'deer', x: 41, y: 20, hp: 10, maxHp: 20, targetedById: 0, fleeTicks: 0 }];
  world.getWildlifeById = (id) => world.wildlife.find((w) => w.id === id) || null;
  const hunted = hunter.tryHuntWildGame(world, [hunter], () => {});
  assert.strictEqual(hunted, true, 'Primary Hunter with starting tool (none) and 1 free slot must be able to hunt wild game');

  // Healer civic vacancy backfill
  const villList = [];
  for (let i = 0; i < 8; i++) {
    const v = new Sim.NPC(i + 1, `Vill${i + 1}`, 25 + i, 22, { isFemale: i % 2 });
    v.alive = true;
    v.isCommonfolk = false;
    v.calling = 'Villager';
    v.ageDays = 25;
    v.lastStage = 'Adult';
    v.dna.empathy = 0.8;
    villList.push(v);
  }
  const vacRes = world.evaluateCivicCallingVacancies(villList, () => {});
  assert(vacRes && vacRes.healer && vacRes.healer.calling === 'Healer', 'evaluateCivicCallingVacancies must backfill Healer vacancy');

  // Exposed cultist advances sleuthProgress directly
  const cultSoc = {
    id: 55,
    name: 'Hollow Choir',
    type: 'cult',
    active: true,
    dismantled: false,
    warrantIssued: false,
    leaderId: villList[0].id,
    memberIds: [villList[0].id],
    exposedMemberIds: [],
    flippedMemberIds: [],
    auditedClueKeys: [],
    sleuthProgress: 0,
    hqX: 30,
    hqY: 28
  };
  world.societies = [cultSoc];
  world._npcsRef = villList;
  villList[0].societyId = 55;
  villList[0].societyType = 'cult';
  villList[0].societyExposed = false;
  world.exposeSocietyMember(villList[0], villList[1], 'caught_at_shrine', () => {});
  assert(cultSoc.sleuthProgress >= 0.25, `Expected shrine exposure to advance sleuthProgress >= 0.25, got ${cultSoc.sleuthProgress}`);

  // Grain -> tavernAle brewing & brawl gate
  world.setTile(24, 24, T.WOOD_CRATE);
  world.grid[24][24].storage = { berries: 10, rations: 10, grain: 10, smokedMeat: 5, smokedFish: 0, rawMeat: 0, rawHide: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, curedLeather: 0, herbs: 0, nightshade: 0 };
  world.rebuildTileRegistries();
  const brewed = world.consumeSurplusRawForBrewing(2, 24, 24, 20);
  assert.strictEqual(brewed, 2, 'Expected consumeSurplusRawForBrewing to draw 2 units from surplus Grain');
  assert.strictEqual(world.grid[24][24].storage.grain, 8, 'Grain must be prioritized before raw berries when brewing');
  assert.strictEqual(world.grid[24][24].storage.berries, 10, 'Berries should remain untouched when Grain satisfies brewing');

  world.tavern = { x0: 20, y0: 20, w: 6, h: 6, vatX: 22, vatY: 22, doorX: 22, doorY: 25, hearthX: 21, hearthY: 21 };
  world.tavernEstateId = b1.estId;
  world.tavernAle = 0;
  world.isInsideTavern = () => true;
  villList[2].intoxication = 0.6;
  villList[3].intoxication = 0.6;
  villList[2]._lastAleDrinkTick = 0;
  villList[2].adjustTrust(villList[3].id, -0.8);
  assert.strictEqual(villList[2].tryTriggerTavernBrawl(world, villList, () => {}), false, 'Tavern brawl must be blocked when tavernAle === 0 and no ale was drunk');
  console.log('PASS 3: Hunter starting tools, Healer vacancy, Cult sleuthProgress, Grain brewing & Brawl ale gate verified');

  // 4. Anti-ping-pong circuit breaker, Youth rawStored fallback, Homeless feud label & Pillory sprite layering
  const walker = new Sim.NPC(20, 'Pip', 25, 25, { isFemale: 0 });
  walker.alive = true;
  walker.isCommonfolk = false;
  walker.ageDays = 8;
  walker.lastStage = 'Child';
  walker.hunger = 15;
  walker.warmth = 18;
  walker.x = 25; walker.y = 25;
  walker._prev2X = 26; walker._prev2Y = 25;
  walker._oscCount = 3;
  world.tickCount = 500;
  walker.commitFootstep(world, 26, 25, 2);
  assert.strictEqual(walker.avoidTileX, 25, 'oscCount >= 4 must stamp avoidTileX');
  assert.strictEqual(walker.avoidTileY, 25, 'oscCount >= 4 must stamp avoidTileY');
  assert(walker.avoidUntilTick > world.tickCount, 'avoidUntilTick must be set in the future');

  // Save/Load round-trip of avoidTileX/Y/UntilTick & _lastAleDrinkTick
  walker._lastAleDrinkTick = 420;
  const loaded = Sim.Save.deserialize(Sim.Save.serialize(world, [walker], 'v251'));
  assert.strictEqual(loaded.npcs[0].avoidTileX, 25);
  assert.strictEqual(loaded.npcs[0]._lastAleDrinkTick, 420);

  // Youth critical hunger withdraws rawStored berries when dryStored === 0
  world.grid[24][24].storage = { berries: 5, rations: 0, grain: 0, smokedMeat: 0, smokedFish: 0, rawMeat: 0, rawHide: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, curedLeather: 0, herbs: 0, nightshade: 0 };
  walker.x = 24; walker.y = 25;
  walker.inventory.berries = 0;
  walker.inventory.rations = 0;
  walker.hunger = 15;
  const drew = walker.withdrawFoodFromStorage(world);
  assert.strictEqual(drew, true, 'Starving Youth must withdraw rawStored berries when dryStored === 0');
  assert.strictEqual(walker.inventory.berries, 2, 'Expected starving Youth to receive raw berries from storage');

  // Homeless feud side label never leaks Estate #1000+ (and normal estate side label resolves cleanly without throwing)
  world._npcsRef = villList;
  const sideInfo = world.formatFeudSideLabel(1000 + villList[0].id, villList);
  assert.strictEqual(sideInfo.isHomeless, true);
  assert(!/Estate\s*#10\d\d/.test(sideInfo.label), `Leaked synthetic Estate ID: ${sideInfo.label}`);
  assert(sideInfo.label.includes(villList[0].name), 'Homeless feud label should include encroacher name');
  const estSideInfo = world.formatFeudSideLabel(b1.estId, villList);
  assert.strictEqual(estSideInfo.isHomeless, false);
  assert.strictEqual(estSideInfo.shortLabel, `Estate #${b1.estId}`);
  const feudLogs = [];
  const fk = world.getFeudPairKey(b1.estId, 1000 + villList[0].id);
  world.feudPairs[fk] = world.day - 20;
  assert.strictEqual(world.coolEstateFeudPair(b1.estId, 1000 + villList[0].id, 'cooled', null, villList, (m) => feudLogs.push(m)), true, 'coolEstateFeudPair should succeed cleanly');

  // Pillory yoke sprite layering in renderer.js
  assert(rendererSrc.includes('if (npc.inPillory)'), 'Missing dedicated npc.inPillory draw branch in renderer.js');
  const pilIdx = rendererSrc.indexOf('if (npc.inPillory)');
  const pilBlock = rendererSrc.slice(pilIdx, pilIdx + 5000);
  assert(pilBlock.includes('continue;'), 'npc.inPillory block must skip held weapon/tool pass via continue');
  assert(pilBlock.includes("px0 + 1, py0 + 4, 14, 6"), 'Missing crossbar yoke drawn over neck & arms');
  console.log('PASS 4: Anti-ping-pong circuit breaker, Save round-trip, Youth rawStored fallback, homeless feud labels & Pillory sprite verified');

  // 5. Hotfix: block claiming active civic projects & never mass-evict Commonfolk/builders on claim
  const claimLogs = [];
  const claimLog = (m) => claimLogs.push(m);
  const bhBox = buildTestBox(world, 42, 10, 6, 5, 2);
  bhBox.est = world.getEstateById(bhBox.estId);
  world.boardingHallProject = { x0: 42, y0: 10, w: 6, h: 5 };
  assert.strictEqual(world.overlapsActiveCivicProject(bhBox.est), true, 'Estate overlapping boardingHallProject must be detected');
  assert.strictEqual(world.isResidentialEstate(bhBox.est), false, 'Half-built Boarding Hall must not be treated as residential');
  const claimer = new Sim.NPC(30, 'Corin', bhBox.fx, bhBox.fy, { isFemale: 0 });
  claimer.alive = true; claimer.isCommonfolk = false; claimer.ageDays = 26; claimer.lastStage = 'Adult';
  claimer.homeRoomId = 0; claimer.hp = 100; claimer.dna.aggression = 0.9;
  claimer.traitSet.brawler = 1; claimer.traits.push('brawler');
  const cfBystanders = [];
  for (let i = 0; i < 4; i++) {
    const cf = new Sim.NPC(31 + i, `CF${i}`, bhBox.fx, bhBox.fy, { isCommonfolk: true, isFemale: i % 2 });
    cf.alive = true; cf.ageDays = 24; cf.lastStage = 'Adult'; cf.homeRoomId = 0; cf.squatEstateId = 0;
    cfBystanders.push(cf);
  }
  const claimRoster = [claimer, ...cfBystanders];
  world._npcsRef = claimRoster;
  const claimedAny = claimer.tryClaimEmptyHome(world, claimRoster, claimLog);
  const claimedEstId = claimer.homeRoomId > 0 ? world.getEstateIdForRoom(claimer.homeRoomId) : 0;
  assert.notStrictEqual(claimedEstId, bhBox.estId, 'tryClaimEmptyHome must NEVER claim an active boardingHallProject');
  assert.strictEqual(claimLogs.filter((m) => m.includes('SQUATTER EVICTION!')).length, 0, 'Zero evictions allowed on rejected civic project');
  // Also confirm bhBox itself stays unowned while active civic project exists
  assert.strictEqual((bhBox.est.owners || []).length, 0, 'Active boardingHallProject must remain unowned');
  void claimedAny;

  // Clear civic project & verify Commonfolk bystanders inside a claimed cottage are NOT evicted as squatters,
  // and multiple real squatters only trigger AT MOST 1 porch brawl in a single tick.
  world.boardingHallProject = null;
  const realSq1 = new Sim.NPC(40, 'Sq1', bhBox.fx, bhBox.fy, { isFemale: 0 });
  const realSq2 = new Sim.NPC(41, 'Sq2', bhBox.fx, bhBox.fy, { isFemale: 0 });
  for (const s of [realSq1, realSq2]) {
    s.alive = true; s.isCommonfolk = false; s.isExiled = true; s.ageDays = 28; s.lastStage = 'Adult';
    s.hp = 100; s.homeRoomId = 0; s.squatEstateId = bhBox.estId;
  }
  const fullClaimRoster = [claimer, ...cfBystanders, realSq1, realSq2];
  world._npcsRef = fullClaimRoster;
  world.assignNpcToEstate(claimer, bhBox.est, world.getRoomById(bhBox.rmId), bhBox.fx, bhBox.fy, fullClaimRoster);
  assert.strictEqual(world.findEstateSquatter(bhBox.estId, [claimer, ...cfBystanders], claimer.id), null, 'Innocent Commonfolk bystanders must never be flagged as squatters');
  claimer.homeRoomId = 0;
  bhBox.est.owners = []; bhBox.est.isVacant = true;
  world._estateResCacheTick = -999;
  claimer.tryClaimEmptyHome(world, fullClaimRoster, claimLog);
  const brawlEvictions = claimLogs.filter((m) => m.includes('brawled on the porch'));
  assert(brawlEvictions.length <= 1, `Expected at most 1 porch brawl per claim, got ${brawlEvictions.length}`);
  assert.strictEqual(realSq1.squatEstateId, 0, 'Real squatter 1 must be cleared');
  assert.strictEqual(realSq2.squatEstateId, 0, 'Real squatter 2 must be cleared/relocated without chaining brawls');
  console.log('PASS 5: Active civic project claim blocked, Commonfolk safe from eviction, porch brawl capped to 1');

  console.log('ALL v2.5.1 STABILIZATION & PILLORY CHECKS PASSED (5/5)');
}

main();
