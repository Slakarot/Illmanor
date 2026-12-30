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
      t.isRoadDirt = false;
      t.traffic = 0;
      t.roomId = 0;
      t.doorRoomId = 0;
      t.doorRoomIdB = 0;
      t.playerPropId = 0;
      t.playerPropKind = '';
      const idx = y * world.w + x;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
      if (world.roadGrid) world.roadGrid[idx] = 0;
      if (world.clearGrid) world.clearGrid[idx] = 0;
    }
  }
  world._clearTileCount = 0;
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function run() {
  // Check 1: Syntax, BUILD_VERSION=v3.3.2, ?v=349, PATCH_NOTES[0]=v3.3.2, PACKED_ROAD & player_road
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.3.2</title>'), 'Expected v3.3.2 title in index.html');
  const v349 = html.match(/\?v=349/g) || [];
  assert.ok(v349.length >= 33, `Expected >= 33 ?v=349 tags, got ${v349.length}`);

  const { Sim } = createSimContext(101, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.3.2', `Expected v3.3.2, got ${Sim.BUILD_VERSION}`);
  assert.ok(Sim.PATCH_NOTES && Sim.PATCH_NOTES[0].version === 'v3.3.2', 'Expected PATCH_NOTES[0] === v3.3.2');
  const T = Sim.CONFIG.TILES;
  assert.ok(T.PACKED_ROAD && T.PACKED_ROAD.walkable && T.PACKED_ROAD.isPlayerRoad, 'Expected walkable PACKED_ROAD tile');
  const roadDef = Sim.CONFIG.PLACEABLES.find((p) => p.id === 'player_road');
  assert.ok(roadDef && roadDef.category === 'decor' && roadDef.cost === 0, 'Expected free player_road in decor placeables');
  console.log('[PASS] Check 1: Syntax, BUILD_VERSION=v3.3.2, ?v=349, PATCH_NOTES[0] & PACKED_ROAD');

  // Check 2: Player-placed road preference, speed bonus, decay/prune immunity, and Clear tool removal
  const world = new Sim.World();
  const cx = Math.floor((world.unlockedBounds.minX + world.unlockedBounds.maxX) / 2);
  const cy = Math.floor((world.unlockedBounds.minY + world.unlockedBounds.maxY) / 2);
  clearGrass(world, T, cx, cy, 16);
  world.playerProps = [];
  world.civicMarks = 5000;
  world.stats.cobbleRoads = 0;
  world.stats.dirtPaths = 0;
  world.stats.playerRoadsPlaced = 0;

  // Lay an east-west player road 1 tile north of a straight grass line (cy-1 vs cy)
  const xStart = cx - 8;
  const xEnd = cx + 8;
  const revBefore = world._roadRev || 0;
  for (let x = xStart; x <= xEnd; x++) {
    const p = world.placePlayerProp('player_road', x, cy - 1, [], () => {});
    assert.ok(p, `Expected player_road placement at (${x},${cy - 1})`);
    assert.strictEqual(world.grid[cy - 1][x].type, T.PACKED_ROAD);
    assert.strictEqual(world.roadGrid[(cy - 1) * world.w + x], 2);
  }
  assert.ok((world._roadRev || 0) > revBefore, 'Expected _roadRev to increment on player_road placement');

  // NPC standing at (xStart, cy) heading to (xEnd, cy) should step onto the parallel packed road (y = cy - 1)
  const npc = new Sim.NPC(1, 'Alden', xStart, cy, { age: 25, calling: 'Villager' });
  const step = npc.findNextStepBFS(world, xEnd, cy, 32, false);
  assert.ok(step, 'Expected BFS step to succeed');
  assert.strictEqual(step.y, cy - 1, `Expected A* to prefer parallel PACKED_ROAD (y=${cy - 1}), got (${step.x},${step.y})`);

  // Walking speed bonus (-1 cooldown)
  npc.moveCooldown = 0;
  npc.commitFootstep(world, xStart + 1, cy - 1, 3);
  assert.strictEqual(npc.moveCooldown, 2, `Expected -1 road speed bonus (3 -> 2), got ${npc.moveCooldown}`);

  // Daily road decay & dead-end pruning preserve PACKED_ROAD
  world.stepDailyRoadDecay();
  assert.strictEqual(world.grid[cy - 1][xStart].type, T.PACKED_ROAD, 'Expected PACKED_ROAD to survive daily decay');
  assert.strictEqual(world.roadGrid[(cy - 1) * world.w + xStart], 2, 'Expected roadGrid=2 to persist after daily decay');
  world.pruneDeadEndRoadsNear(xStart, cy - 1, 14);
  assert.strictEqual(world.grid[cy - 1][xStart].type, T.PACKED_ROAD, 'Expected PACKED_ROAD to survive dead-end pruning');

  // Clear tool compatibility & removal
  assert.strictEqual(world.isTileClearable(xStart, cy - 1, [npc]), true, 'Expected PACKED_ROAD to be clearable');
  const clearIdx = (cy - 1) * world.w + xStart;
  world.clearGrid[clearIdx] = 1;
  world._clearTileCount = 1;
  const propsBefore = world.playerProps.length;
  npc.x = xStart;
  npc.y = cy;
  npc.inventory = { berries: 0, wood: 0, stone: 0 };
  const cleared = npc.stepClearMarkedTile(world, [npc]);
  assert.strictEqual(cleared, true, 'Expected stepClearMarkedTile to clear PACKED_ROAD');
  assert.strictEqual(world.grid[cy - 1][xStart].type, T.GRASS, 'Expected cleared PACKED_ROAD to revert to GRASS');
  assert.strictEqual(world.roadGrid[clearIdx], 0, 'Expected roadGrid zeroed after clearing PACKED_ROAD');
  assert.strictEqual(world.playerProps.length, propsBefore - 1, 'Expected playerProps record removed on clear');
  console.log('[PASS] Check 2: Parallel road A* preference, speed bonus, decay/prune immunity & Clear removal');

  // Check 3: Petition eligibility sync (80% Storehouse gate), auto-retirement & road petition
  const storeDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'build_storehouse');
  const stocksDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'stocks_sentence');
  const tavDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'decree_tavern_round');
  const roadPetDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'lay_player_roads');
  assert.ok(storeDef && stocksDef && tavDef && roadPetDef, 'Expected core petition defs');

  // Fake Tier 2 capability + existing Storehouse at 20/220 (< 80%)
  world.hasTier2PetitionPrereq = () => true;
  world.setTile(cx, cy + 4, T.STOREHOUSE);
  world.grid[cy + 4][cx].storage = { berries: 20, driedBerries: 0, rawMeat: 0, curedMeat: 0, rations: 0, grain: 0, herbs: 0, wood: 0, stone: 0 };
  world.industrialWorkshops = [{ id: 1, kind: 'storehouse', cx, cy: cy + 4, w: 3, h: 3, x0: cx - 1, y0: cy + 3 }];
  assert.strictEqual(world.isPetitionEligible(storeDef, [npc]), false, '2nd Storehouse petition must be blocked below 80% fill');

  // Fill to 180/220 (>= 80%) -> eligible!
  world.grid[cy + 4][cx].storage.berries = 180;
  assert.strictEqual(world.isPetitionEligible(storeDef, [npc]), true, '2nd Storehouse petition should unlock at >= 80% fill');

  // Stocks auto-retirement when demolished
  const watchman = new Sim.NPC(2, 'Garrick', cx + 1, cy + 1, { age: 30, calling: 'Watchman' });
  const pillory = world.placePlayerProp('pillory', cx + 4, cy + 4, [npc, watchman], () => {});
  assert.ok(pillory, 'Expected Stocks placement');
  assert.strictEqual(world.isPetitionEligible(stocksDef, [npc, watchman]), true, 'Stocks petition eligible with Stocks + Watchman');
  world.civicPetition = Object.assign(world.createDefaultCivicPetition(), {
    active: true, id: stocksDef.id, title: stocksDef.title, desc: stocksDef.desc, reward: stocksDef.reward, startedDay: world.day || 1, startMetric: 0, target: 1
  });
  world.destroyPlayerProp(pillory, { npcs: [npc, watchman], reason: 'demolished' });
  world.evaluateCivicPetition([npc, watchman], () => {});
  assert.strictEqual(world.civicPetition.active, false, 'Expected Stocks petition to auto-retire when Stocks are destroyed');

  // Tavern Round auto-retirement when Tavern disappears
  world.tavern = { exists: true, cx, cy };
  world.tavernEstateId = 5;
  assert.strictEqual(world.isPetitionEligible(tavDef, [npc, watchman]), true, 'Tavern Round eligible when Tavern exists');
  world.civicPetition = Object.assign(world.createDefaultCivicPetition(), {
    active: true, id: tavDef.id, title: tavDef.title, desc: tavDef.desc, reward: tavDef.reward, startedDay: world.day || 1, startMetric: 0, target: 1
  });
  world.tavern = null;
  world.tavernEstateId = 0;
  world.evaluateCivicPetition([npc, watchman], () => {});
  assert.strictEqual(world.civicPetition.active, false, 'Expected Tavern Round petition to auto-retire when Tavern is gone');

  // lay_player_roads incremental completion
  world.stats.playerRoadsPlaced = 0;
  world.civicPetition = Object.assign(world.createDefaultCivicPetition(), {
    active: true, id: roadPetDef.id, title: roadPetDef.title, desc: roadPetDef.desc, reward: roadPetDef.reward, startedDay: world.day || 1, startMetric: 0, target: roadPetDef.target
  });
  for (let i = 0; i < 8; i++) {
    world.placePlayerProp('player_road', cx - 6 + i, cy + 8, [npc], () => {});
  }
  assert.strictEqual(world.civicPetition.active, false, 'Expected lay_player_roads petition to complete after 8 tiles');
  assert.ok(world.civicPetition.completedIds.includes('lay_player_roads'), 'Expected lay_player_roads recorded in completedIds');
  console.log('[PASS] Check 3: 80% Storehouse eligibility gate, auto-retirement & lay_player_roads completion');

  // Check 4: Overseer wording audit on CIVIC_PETITIONS
  const badPhrases = [
    /^build an industrial/i,
    /^construct an industrial/i,
    /^have villagers clear/i,
    /^see a troublemaker/i
  ];
  for (const def of Sim.CONFIG.CIVIC_PETITIONS) {
    for (const rx of badPhrases) {
      assert.ok(!rx.test(def.desc), `Petition ${def.id} still uses direct/legacy wording: "${def.desc}"`);
    }
  }
  console.log('[PASS] Check 4: Overseer wording audit clean across all', Sim.CONFIG.CIVIC_PETITIONS.length, 'petitions');
}

run();
