'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function clearGrass(world, T, cx, cy, r) {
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
      t.playerPropId = 0;
      t.playerPropKind = '';
      t.industrialWorkshopId = 0;
      const idx = y * world.w + x;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
      if (world.roadGrid) world.roadGrid[idx] = 0;
      if (world.zoneGrid) world.zoneGrid[idx] = 0;
    }
  }
  world._zonedTileCount = 0;
  if (world._zoneCounts) {
    world._zoneCounts.plaza = 0; world._zoneCounts.estates = 0;
    world._zoneCounts.craft = 0; world._zoneCounts.commons = 0; world._zoneCounts.municipal = 0;
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function run() {
  // Check 1: Syntax, BUILD_VERSION=v3.4.0, ?v=351, PATCH_NOTES[0], Foreman & 3 Municipal Offices
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.4.0</title>'), 'Expected v3.4.0 title in index.html');
  const v351 = html.match(/\?v=351/g) || [];
  assert.ok(v351.length >= 33, `Expected >= 33 ?v=351 tags, got ${v351.length}`);

  const { Sim } = createSimContext(101, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.4.0', `Expected v3.4.0, got ${Sim.BUILD_VERSION}`);
  assert.ok(Sim.PATCH_NOTES && Sim.PATCH_NOTES[0].version === 'v3.4.0', 'Expected PATCH_NOTES[0] === v3.4.0');
  assert.ok(Sim.CALLINGS.Foreman && Sim.CALLINGS.Foreman.milestoneGated, 'Expected milestone-gated Foreman calling');
  const T = Sim.CONFIG.TILES;
  assert.ok(T.WORKS_OFFICE && T.TALLY_HOUSE && T.WATCHHOUSE, 'Expected 3 Municipal Office tile defs');
  assert.ok(Sim.CONFIG.INDUSTRIAL_WORKSHOPS.works_office && Sim.CONFIG.INDUSTRIAL_WORKSHOPS.tally_house && Sim.CONFIG.INDUSTRIAL_WORKSHOPS.watchhouse, 'Expected 3 Municipal Office workshop defs');
  console.log('[PASS] Check 1: Syntax, BUILD_VERSION=v3.4.0, ?v=351, PATCH_NOTES[0], Foreman & 3 Municipal Offices');

  const world = new Sim.World();
  const b = world.unlockedBounds;
  const cx = Math.floor((b.minX + b.maxX) / 2);
  const cy = Math.floor((b.minY + b.maxY) / 2);
  clearGrass(world, T, cx, cy, 18);
  world.playerProps = [];
  world.industrialWorkshops = [];
  world.civicMarks = 5000;

  // Check 2: Visual store fill tiers 0..3
  assert.strictEqual(Sim.getVisualStoreFillTier(0, 100), 0, '0/100 -> tier 0');
  assert.strictEqual(Sim.getVisualStoreFillTier(1, 100), 1, '1/100 -> tier 1');
  assert.strictEqual(Sim.getVisualStoreFillTier(25, 100), 1, '25/100 -> tier 1');
  assert.strictEqual(Sim.getVisualStoreFillTier(26, 100), 2, '26/100 -> tier 2');
  assert.strictEqual(Sim.getVisualStoreFillTier(70, 100), 2, '70/100 -> tier 2');
  assert.strictEqual(Sim.getVisualStoreFillTier(71, 100), 3, '71/100 -> tier 3');
  assert.strictEqual(Sim.getVisualStoreFillTier(100, 100), 3, '100/100 -> tier 3');
  console.log('[PASS] Check 2: Visual store fill tier helper returns 0..3 cleanly');

  // Check 3: Foreman directive QUARRY_STONE (2.5x) & Villager labor priority
  const foreman = new Sim.NPC(1, 'Ebbe', cx, cy, { ageDays: 35, calling: 'Villager', traits: ['silver_tongued'] });
  const peerA = new Sim.NPC(2, 'Talia', cx + 1, cy, { ageDays: 28, calling: 'Mason' });
  const peerB = new Sim.NPC(3, 'Bram', cx + 2, cy, { ageDays: 26, calling: 'Villager', traits: ['festive'] });
  const peerC = new Sim.NPC(4, 'Runa', cx + 3, cy, { ageDays: 25, calling: 'Villager' });
  const npcs = [foreman, peerA, peerB, peerC];
  world._npcsRef = npcs;
  for (const n of npcs) { n._world = world; n._npcs = npcs; n.hunger = 90; n.warmth = 90; n.hp = 100; }

  world.seatSectorManager('industry', foreman, npcs, () => {}, 'test');
  assert.strictEqual(foreman.calling, 'Foreman', 'Seated industry manager must become Foreman');
  world.stats.storedStone = 2;
  world.evaluateSectorDirectives(npcs, () => {}, 'industry');
  assert.strictEqual(world.directives.industry.task, 'QUARRY_STONE', 'Depleted stone should trigger QUARRY_STONE directive');
  assert.strictEqual(world.getDirectivePriorityMult('industry', 'QUARRY_STONE'), 2.5, 'Active directive must grant 2.5x multiplier');

  // Put a stone node nearby and verify Villager prioritizes quarrying under active QUARRY_STONE directive
  world.weather = 'Clear';
  world.hour = 10.0;
  world.setTile(cx + 5, cy, T.STONE_NODE);
  peerC.traits = [];
  peerC.tool = 'stone_axe';
  const didLabor = peerC.stepCommonfolkLaborPool(world, npcs, () => {});
  assert.strictEqual(didLabor, true, 'Expected Villager to act on QUARRY_STONE directive');
  assert.ok(/Quarrying stone/i.test(peerC.action), `Expected quarrying action, got "${peerC.action}"`);
  console.log('[PASS] Check 3: Foreman QUARRY_STONE directive (2.5x) drives Villager stone quarrying');

  // Check 4: Office Caucus contingencies (venue fallback, zero-attendance remote tally, mid-caucus death, zero-candidate cancel)
  world.mootHall = null;
  world.mootEstateId = 0;
  assert.strictEqual(world.resolveSectorCaucusVenue('industry').venueKind, 'town_square', 'Fallback to Town Square when Office & Town Hall unbuilt');
  world.mootHall = { doorX: cx + 2, doorY: cy + 2, daisX: cx + 2, daisY: cy + 1 };
  world.mootEstateId = 5;
  assert.strictEqual(world.resolveSectorCaucusVenue('industry').venueKind, 'town_hall', 'Fallback to Town Hall when Office unbuilt');

  // Kill Foreman -> triggers Office Caucus at town_hall
  foreman.die('accident', () => {}, world, 'combat');
  assert.ok(world.sectorCaucuses.industry && !world.sectorCaucuses.industry.tallied, 'Killing Foreman must open an Office Caucus');
  assert.strictEqual(world.sectorCaucuses.industry.venueKind, 'town_hall', 'Caucus should pick Town Hall fallback venue');

  // Mid-caucus death of one candidate (peerA) -> zero-attendance hard timeout remote tally awards seat to living runner-up!
  peerA.die('fever', () => {}, world, 'starvation');
  world.tickCount = world.sectorCaucuses.industry.deadlineTick;
  world.stepSectorCaucuses(npcs, () => {});
  assert.strictEqual(world.sectorCaucuses.industry, null, 'Caucus must finish at 180t timeout');
  const newMgrId = world.sectorManagers.industry;
  assert.ok(newMgrId === peerB.id || newMgrId === peerC.id, `Expected living runner-up seated, got id=${newMgrId}`);

  // Kill remaining eligible candidates -> clean cancellation with 0 candidates
  peerB.die('fall', () => {}, world, 'combat');
  peerC.die('fall', () => {}, world, 'combat');
  const cancelRes = world.openSectorCaucus('industry', npcs, () => {});
  assert.strictEqual(cancelRes, null, '0 eligible candidates must cancel cleanly');
  assert.strictEqual(world.sectorManagers.industry, 0, 'Seat must stay vacant with 0 candidates');
  console.log('[PASS] Check 4: Office Caucus venue fallback, remote tally, mid-caucus death & zero-candidate cancel');

  // Check 5: Municipal Offices eligible & stake inside Municipal (zone=5)
  const freshMgr = new Sim.NPC(5, 'Sven', cx, cy + 4, { age: 30, calling: 'Foreman' });
  const freshFood = new Sim.NPC(6, 'Ingrid', cx + 1, cy + 4, { age: 30, calling: 'Provisioner' });
  const freshSec = new Sim.NPC(7, 'Garrick', cx + 2, cy + 4, { age: 30, calling: 'Watchman' });
  npcs.push(freshMgr, freshFood, freshSec);
  world.sectorManagers = { industry: freshMgr.id, food: freshFood.id, security: freshSec.id };
  assert.strictEqual(world.canBuildNextFacility('works_office'), true, 'Works Office eligible with active Foreman');
  assert.strictEqual(world.canBuildNextFacility('tally_house'), true, 'Tally House eligible with active Quartermaster');
  assert.strictEqual(world.canBuildNextFacility('watchhouse'), true, 'Watchhouse eligible with active Watch Captain');
  for (let y = cy + 6; y <= cy + 10; y++) {
    for (let x = cx - 4; x <= cx + 2; x++) {
      world.zoneGrid[y * world.w + x] = Sim.ZONES.MUNICIPAL;
    }
  }
  world._zonedTileCount = 35;
  world._zoneCounts.municipal = 35;
  const officeSite = world.planIndustrialWorkshopSite('works_office', npcs);
  assert.ok(officeSite, 'Expected Works Office site plan');
  assert.strictEqual(world.zoneGrid[officeSite.cy * world.w + officeSite.cx], Sim.ZONES.MUNICIPAL, 'Works Office must stake inside Municipal zone');
  console.log('[PASS] Check 5: Municipal Offices eligible and stake inside Municipal zone');

  // Check 6: Low-Pop Traveling Caravan threshold & cooldown
  const crowd = [];
  for (let i = 1; i <= 20; i++) {
    crowd.push(new Sim.NPC(i, `C${i}`, cx, cy, { age: 25, calling: 'Villager' }));
  }
  world.crossroads = world.createDefaultCrossroads();
  world.lowPopCaravanNextDay = 0;
  assert.strictEqual(world.canTriggerLowPopCaravan(crowd), false, 'Caravan must NOT trigger above alivePop > 18');
  const smallPop = crowd.slice(0, 10);
  assert.strictEqual(world.canTriggerLowPopCaravan(smallPop), true, 'Caravan eligible at alivePop=10');
  const opened = world.evaluateLowPopCaravan(smallPop, () => {}, true);
  assert.strictEqual(opened, true, 'Expected caravan to open');
  assert.ok(world.crossroads.bands[0].travelers.length >= 4 && world.crossroads.bands[0].travelers.length <= 6, 'Expected 4-6 Commonfolk in caravan');
  assert.ok(world.lowPopCaravanNextDay >= (world.day + 25), 'Expected 25-30d cooldown');
  world.crossroads.active = false;
  assert.strictEqual(world.canTriggerLowPopCaravan(smallPop), false, 'Caravan must respect cooldown');
  console.log('[PASS] Check 6: Low-Pop Commonfolk Caravan pop gate, 4-6 settlers & 25-30d cooldown');

  // Check 7: "Hearth & Kin" Council Decree
  world.stats.alive = 15;
  const festReeve = new Sim.NPC(30, 'Freya', cx, cy, { age: 30, calling: 'Villager', traits: ['festive'] });
  const reg = world.deriveReeveRegime(festReeve, false);
  assert.strictEqual(reg.regime, 'Hearth & Kin', `Expected Hearth & Kin decree, got ${reg.regime}`);
  world.council = Object.assign(world.createCouncilState(), { formed: true, regime: 'Hearth & Kin' });
  assert.strictEqual(world.isHearthAndKinDecreeActive(), true, 'Expected Hearth & Kin active flag');
  console.log('[PASS] Check 7: Hearth & Kin (Baby Boom) Council Decree active');

  // Check 8: Bresenham click-and-drag road stroke (gapless + silently skips obstacle)
  const rx0 = cx - 10;
  const ry0 = cy - 8;
  const rx1 = cx - 2;
  const ry1 = cy - 4;
  // Place a solid obstacle mid-line to verify silent skip
  world.setTile(cx - 6, cy - 6, T.STONE_NODE);
  const painted = world.paintRoadStroke(rx0, ry0, rx1, ry1, [], () => {});
  const linePts = Sim.getBresenhamLineTiles(rx0, ry0, rx1, ry1);
  assert.strictEqual(painted, linePts.length - 1, `Expected ${linePts.length - 1} painted road tiles (skipping 1 obstacle), got ${painted}`);
  for (const pt of linePts) {
    if (pt.x === cx - 6 && pt.y === cy - 6) {
      assert.strictEqual(world.grid[pt.y][pt.x].type, T.STONE_NODE, 'Obstacle must remain untouched');
    } else {
      assert.strictEqual(world.grid[pt.y][pt.x].type, T.PACKED_ROAD, `Expected PACKED_ROAD at (${pt.x},${pt.y})`);
    }
  }
  console.log('[PASS] Check 8: Bresenham drag road stroke paints gapless line & skips obstacle silently');
}

run();
