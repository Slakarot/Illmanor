'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test_v281_mason_roads.js — Verification suite for v2.8.1 Mason-Built Hub-and-Spoke Roads

const ROOT = path.resolve(__dirname, '..');
const SRC_ORDER = [
  'src/config.js', 'src/meta.js', 'src/logger.js', 'src/audio.js', 'src/traits.js',
  'src/appearances.js', 'src/stage_renderer.js', 'src/world.js', 'src/world_path.js',
  'src/world_env.js', 'src/world_estates.js', 'src/world_politics.js', 'src/world_crime.js',
  'src/npc.js', 'src/npc_movement.js', 'src/npc_survival.js', 'src/npc_estates.js',
  'src/npc_social.js', 'src/npc_crime.js', 'src/save.js', 'src/dvr.js', 'src/renderer.js',
  'src/ui.js', 'src/main.js'
];

function createSimContext() {
  const ctx = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
    Map, Set, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    performance: { now: () => Date.now() },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (let i = 0; i < SRC_ORDER.length - 3; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
    vm.runInContext(code, ctx, { filename: SRC_ORDER[i] });
  }
  return ctx;
}

function makeFlatWorld(Sim, seed = 42) {
  const T = Sim.CONFIG.TILES;
  const w = new Sim.World(Sim.CONFIG.GRID_W, Sim.CONFIG.GRID_H, { seed, mapArchetype: 'classic_valley' });
  w._generatingMap = true;
  for (let y = 0; y < w.h; y++) {
    for (let x = 0; x < w.w; x++) {
      w.setTile(x, y, T.GRASS);
    }
  }
  w.roadGrid.fill(0);
  w.trafficGrid.fill(0);
  w.zoneGrid.fill(0);
  w.clearGrid.fill(0);
  w._zonedTileCount = 0;
  w._clearTileCount = 0;
  w._zoneCounts = { plaza: 0, estates: 0, craft: 0, commons: 0, clear: 0 };
  w.stats.dirtPaths = 0;
  w.stats.cobbleRoads = 0;
  w.mootHall = null;
  w.tavern = null;
  w.gaol = null;
  w.boardingHalls = [];
  w._generatingMap = false;
  w.recalculateRooms();
  return w;
}

function buildHouse(w, T, x0, y0, doorOffX = 2, isMoot = false, isTavern = false) {
  const ww = isMoot ? 11 : 5;
  const hh = isMoot ? 7 : 5;
  for (let y = y0; y < y0 + hh; y++) {
    for (let x = x0; x < x0 + ww; x++) {
      const border = x === x0 || x === x0 + ww - 1 || y === y0 || y === y0 + hh - 1;
      if (border) {
        if (y === y0 + hh - 1 && x === x0 + doorOffX) w.setTile(x, y, T.WOOD_DOOR);
        else w.setTile(x, y, isMoot ? T.STONE_WALL : T.WOOD_WALL);
      } else {
        w.setTile(x, y, isMoot ? T.STONE_FLOOR : T.WOOD_FLOOR);
      }
    }
  }
  if (isMoot) {
    w.setTile(x0 + 5, y0 + 1, T.COUNCIL_DAIS);
    w.setTile(x0 + 5, y0 + 3, T.BALLOT_URN);
  }
  if (isTavern) {
    w.setTile(x0 + 1, y0 + 1, T.BREWING_VAT);
    w.setTile(x0 + 2, y0 + 1, T.BAR_COUNTER);
    w.setTile(x0 + 3, y0 + 2, T.HEARTH);
  }
}

// --- TEST 1: Parse all 24 src/*.js & verify v2.8.1a / ?v=288 ---
for (const rel of SRC_ORDER) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  new vm.Script(code, { filename: rel });
}
const ctx = createSimContext();
const Sim = ctx.window.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a', `Expected v2.8.3a, got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.8.4a</title>'), 'index.html title missing v2.8.1a');
assert(html.includes('style.css?v=288'), 'style.css missing ?v=288');
for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=288`), `Missing ${rel}?v=288`);
console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.1a & ?v=288 verified');

// --- TEST 2: Normal NPC walking no longer generates desire paths on grass ---
{
  const w = makeFlatWorld(Sim);
  const walker = new Sim.NPC(1, 'Alder', 30, 30, { ageDays: 22 });
  for (let i = 0; i < 320; i++) {
    const tx = 30 + (i % 2 === 0 ? 1 : 0);
    walker.commitFootstep(w, tx, 30, 2);
    w.recordFootstep(tx, 30, 3, 2.5);
  }
  assert.strictEqual(w.grid[30][30].type, T.GRASS, 'Grass must remain T.GRASS after 320 steps');
  assert.strictEqual(w.grid[30][31].type, T.GRASS, 'Adjacent grass must remain T.GRASS');
  assert.strictEqual(w.roadGrid[30 * w.w + 30], 0, 'roadGrid must remain 0');
  assert.strictEqual(w.trafficGrid[30 * w.w + 30], 0, 'trafficGrid must remain 0');
  assert.strictEqual(w.stats.dirtPaths, 0, 'dirtPaths must remain 0');
  console.log('PASS 2: Zero foot-traffic desire-path wear confirmed after 320 steps');
}

// --- TEST 3: Orthogonal low-turn routing, existing road snapping & Commons avoidance ---
{
  const w = makeFlatWorld(Sim);
  const len = w.planOrthogonalRoadRoute(20, 20, { targetX: 40, targetY: 28, stopAdjacent: false });
  assert(len > 10, `Expected valid route, got len=${len}`);
  let turns = 0;
  let prevDx = 0, prevDy = 0;
  for (let i = 1; i < len; i++) {
    const dx = w._roadOutX[i] - w._roadOutX[i - 1];
    const dy = w._roadOutY[i] - w._roadOutY[i - 1];
    assert.strictEqual(Math.abs(dx) + Math.abs(dy), 1, `Step ${i} must be strictly cardinal (got ${dx},${dy})`);
    if (i > 1 && (dx !== prevDx || dy !== prevDy)) turns++;
    prevDx = dx; prevDy = dy;
  }
  assert(turns <= 2, `Expected low-turn route (<=2 turns) on open ground, got ${turns}`);

  // Road snapping: parallel road at y=22 should catch spur from (30,25) straight north
  for (let x = 15; x <= 45; x++) w.pavePackedEarthAt(x, 22);
  const snapLen = w.planOrthogonalRoadRoute(30, 25, { snapToExistingRoad: true });
  assert(snapLen > 0, 'Expected snap route to existing road');
  assert.strictEqual(w._roadOutY[snapLen - 1], 22, 'Spur must snap onto existing road at y=22');
  assert.strictEqual(w._roadOutX[snapLen - 1], 30, 'Spur must go straight up x=30 to nearest road');

  // Commons avoidance: paint a Commons (4) wall blocking straight line from (20,40) to (34,40)
  for (let y = 37; y <= 43; y++) {
    for (let x = 25; x <= 29; x++) {
      w.paintZoneBrush(x, y, 'commons', 1);
    }
  }
  const detourLen = w.planOrthogonalRoadRoute(20, 40, { targetX: 34, targetY: 40 });
  assert(detourLen > 14, 'Expected detour route around Commons block');
  let commonsHits = 0;
  for (let i = 0; i < detourLen; i++) {
    if (w.zoneGrid[w._roadOutY[i] * w.w + w._roadOutX[i]] === 4) commonsHits++;
  }
  assert.strictEqual(commonsHits, 0, `Route must avoid Commons (4) when alternate ground exists, hit ${commonsHits}`);
  console.log(`PASS 3: Orthogonal routing verified (turns=${turns}, snap=(30,22), Commons hits=0)`);
}

// --- TEST 4: Civic Spine first & Door-to-Nearest-Road spurs ---
{
  const w = makeFlatWorld(Sim);
  buildHouse(w, T, 25, 20, 5, true, false);   // Moot Hall (door at 30,26)
  buildHouse(w, T, 45, 20, 2, false, true);   // Mead Hall (door at 47,24)
  buildHouse(w, T, 34, 38, 2, false, false);  // Detached cottage (door at 36,42)
  w.recalculateRooms();
  const mason = new Sim.NPC(1, 'Bram', 30, 30, { ageDays: 26, calling: 'Mason' });
  mason.inventory.stone = 0;

  const p1 = w.findNextRoadPlanForMason(mason, [mason]);
  assert(p1 && p1.kind === 'civic_spine', `Expected civic_spine first, got ${p1 && p1.kind}`);
  assert.strictEqual(p1.wantCobble, false, 'With 0 stone (< 18 reserve), spine should grade packed-earth first');

  // Pave the civic spine plan completely
  for (let i = 0; i < p1.tiles.length; i++) {
    assert(w.pavePackedEarthAt(p1.tiles[i][0], p1.tiles[i][1], mason), 'Spine tile should pave packed-earth');
  }
  let safety = 0;
  while (safety++ < 6) {
    const nxt = w.findNextRoadPlanForMason(mason, [mason]);
    if (!nxt || nxt.kind !== 'civic_spine') break;
    for (let i = 0; i < nxt.tiles.length; i++) w.pavePackedEarthAt(nxt.tiles[i][0], nxt.tiles[i][1], mason);
  }

  const p2 = w.findNextRoadPlanForMason(mason, [mason]);
  assert(p2 && p2.kind === 'door_spur', `Expected door_spur once spine is built, got ${p2 && p2.kind}`);
  console.log(`PASS 4: Priority order verified (civic_spine -> door_spur, spur len=${p2.tiles.length})`);
}

// --- TEST 5: Two-tier progression, stone reserve floor & midnight persistence ---
{
  const w = makeFlatWorld(Sim);
  const mason = new Sim.NPC(1, 'Bram', 30, 29, { ageDays: 26, calling: 'Mason' });
  mason.inventory.stone = 0;
  w.pavePackedEarthAt(30, 30, mason);
  w.pavePackedEarthAt(31, 30, mason);
  w.pavePackedEarthAt(32, 30, mason);
  assert.strictEqual(w.roadGrid[30 * w.w + 30], 1, 'Expected packed-earth roadGrid=1');
  assert.strictEqual(w.grid[30][30].isRoadDirt, true, 'Expected isRoadDirt=true');
  assert.strictEqual(w.stats.dirtPaths, 3);

  // Midnight sync must NOT decay Mason-built packed-earth lanes!
  w.season = 'Spring';
  w.weather = 'Clear';
  w.trafficGrid.fill(0);
  w.stepDailyRoadDecay();
  assert.strictEqual(w.roadGrid[30 * w.w + 30], 1, 'Midnight decay must preserve packed-earth lanes');
  assert.strictEqual(w.stats.dirtPaths, 3, 'stats.dirtPaths must remain 3 after midnight');

  // Put stone granary with stone = 10 (< 18 reserve) -> must NOT trigger cobble_upgrade
  w.setTile(28, 30, T.STONE_GRANARY);
  w.grid[30][28].storage.stone = 10;
  assert.strictEqual(w.getVillageStoredStone(), 10);
  assert.strictEqual(w.findNextRoadPlanForMason(mason, [mason]), null, 'Should not upgrade to cobble below 18 stone reserve');

  // Raise stone to 24 (>= 18 reserve) & paint Plaza zone on lane centered at hub anchor -> triggers cobble_upgrade
  w.spawnAnchorX = 31;
  w.spawnAnchorY = 30;
  w.townMootPoint = { x: 31, y: 30 };
  w.grid[30][28].storage.stone = 24;
  w.paintZoneBrush(31, 30, 'plaza', 3);
  const up = w.findNextRoadPlanForMason(mason, [mason]);
  assert(up && up.kind === 'cobble_upgrade' && up.wantCobble === true, `Expected cobble_upgrade, got ${up && up.kind}`);
  assert(w.paveCobbleRoadAt(up.tiles[0][0], up.tiles[0][1], mason), 'Cobble upgrade should succeed');
  assert.strictEqual(w.grid[up.tiles[0][1]][up.tiles[0][0]].type, T.COBBLE_ROAD);
  assert.strictEqual(w.roadGrid[up.tiles[0][1] * w.w + up.tiles[0][0]], 2);
  console.log('PASS 5: Two-tier progression, stone reserve floor (18), and midnight persistence verified');
}

// --- TEST 6: Clear / Salvage road removal & Save/Load round-trip ---
{
  const w = makeFlatWorld(Sim);
  const mason = new Sim.NPC(1, 'Bram', 20, 21, { ageDays: 26, calling: 'Mason' });
  w.pavePackedEarthAt(20, 20, mason);
  w.paveCobbleRoadAt(21, 20, mason);
  w.paintZoneBrush(20, 20, 'clear', 1);
  w.paintZoneBrush(21, 20, 'clear', 1);
  assert(w.isClearableTargetTile(20, 20, [mason]), 'Marked packed-earth lane must be clearable');
  assert(w.isClearableTargetTile(21, 20, [mason]), 'Marked cobble road must be clearable');

  // Clear packed-earth lane
  mason.inventory.stone = 0;
  assert(mason.stepClearMarkedTile(w, [mason]), 'Should clear first marked road tile');
  assert.strictEqual(w.grid[20][20].type, T.GRASS);
  assert.strictEqual(w.roadGrid[20 * w.w + 20], 0);
  assert.strictEqual(w.clearGrid[20 * w.w + 20], 0);

  // Clear cobble road (reclaims +1 stone!)
  mason.x = 21; mason.y = 21;
  assert(mason.stepClearMarkedTile(w, [mason]), 'Should clear cobble road tile');
  assert.strictEqual(w.grid[20][21].type, T.GRASS);
  assert.strictEqual(w.roadGrid[20 * w.w + 21], 0);
  assert.strictEqual(w.clearGrid[20 * w.w + 21], 0);
  assert.strictEqual(mason.inventory.stone, 1, 'Clearing cobble road should reclaim +1 stone');

  // Save/Load round-trip: preserves roadGrid, isRoadDirt, _roadJob, and zeroes legacy trafficGrid
  w.pavePackedEarthAt(25, 25, mason);
  w.trafficGrid[25 * w.w + 25] = 444;
  mason._roadJob = { kind: 'door_spur', tiles: [[26, 25], [27, 25]], idx: 1, wantCobble: false, skipped: 0 };
  const snap = Sim.Save.serialize(w, [mason], []);
  const loaded = Sim.Save.deserialize(snap);
  assert.strictEqual(loaded.world.roadGrid[25 * w.w + 25], 1, 'Loaded roadGrid must keep packed-earth=1');
  assert.strictEqual(loaded.world.grid[25][25].isRoadDirt, true, 'Loaded tile must keep isRoadDirt=true');
  assert.strictEqual(loaded.world.trafficGrid[25 * w.w + 25], 0, 'Loaded legacy trafficGrid must be zeroed');
  assert(loaded.npcs[0]._roadJob && loaded.npcs[0]._roadJob.kind === 'door_spur' && loaded.npcs[0]._roadJob.idx === 1, 'Loaded NPC must preserve _roadJob');
  console.log('PASS 6: Clear/Salvage road removal & Sim.Save round-trip verified');
}

// --- TEST 7: Idle Commonfolk packed-earth continuation & Mason-only cobble upgrades ---
{
  const w = makeFlatWorld(Sim);
  w.hour = 10.0;
  w.spawnAnchorX = 30;
  w.spawnAnchorY = 30;
  w.townMootPoint = { x: 30, y: 30 };
  for (let x = 28; x <= 32; x++) w.pavePackedEarthAt(x, 30);
  buildHouse(w, T, 34, 38, 2, false, false); // door at (36, 42)
  w.recalculateRooms();
  const commoner = new Sim.NPC(1, 'Alder', 36, 43, { ageDays: 24, isCommonfolk: true, calling: 'Villager' });
  commoner.hunger = 95;
  commoner.warmth = 95;
  commoner.inventory.stone = 0;
  w._npcsRef = [commoner];

  // Claim & finish multiple consecutive packed-earth spur tiles via live runActiveDecision/tryPaveCobbleRoad loop
  let pavedByCommoner = 0;
  for (let t = 0; t < 160; t++) {
    w.tickCount = t;
    w.hour = 10.0;
    commoner.hunger = 95;
    commoner.warmth = 95;
    if (commoner.moveCooldown > 0) { commoner.moveCooldown--; continue; }
    commoner.runActiveDecision(w, [commoner], null);
    pavedByCommoner = w.stats.dirtPaths - 5;
    if (pavedByCommoner >= 4 && !commoner._roadJob) break;
  }
  assert(pavedByCommoner >= 4, `Expected idle Commonfolk to lay >=4 consecutive packed-earth tiles, got ${pavedByCommoner}`);
  assert.strictEqual(w.stats.cobbleRoads, 0, 'Commonfolk must never lay Stone Cobble roads');

  // Now connect cottage completely and add plenty of stone (>= 18 reserve) -> only Mason gets cobble_upgrade!
  for (let i = 0; i < 3; i++) {
    const nxt = w.findNextRoadPlanForMason(commoner, [commoner], { allowCobble: false });
    if (!nxt) break;
    for (let k = 0; k < nxt.tiles.length; k++) w.pavePackedEarthAt(nxt.tiles[k][0], nxt.tiles[k][1], commoner);
  }
  w.setTile(28, 30, T.STONE_GRANARY);
  w.grid[30][28].storage.stone = 30;
  w.paintZoneBrush(30, 30, 'plaza', 3);
  const mason = new Sim.NPC(2, 'Bram', 30, 31, { ageDays: 26, calling: 'Mason' });
  assert.strictEqual(w.findNextRoadPlanForMason(commoner, [commoner, mason], { allowCobble: false }), null, 'Commonfolk must not receive cobble_upgrade');
  const masonUp = w.findNextRoadPlanForMason(mason, [commoner, mason], { allowCobble: true });
  assert(masonUp && masonUp.kind === 'cobble_upgrade', `Expected Mason to receive cobble_upgrade, got ${masonUp && masonUp.kind}`);
  console.log(`PASS 7: Commonfolk laid ${pavedByCommoner} packed-earth tiles continuously; cobble reserved for Masons`);
}

// --- TEST 8: Unreachable door skip/backoff never stalls the queue ---
{
  const w = makeFlatWorld(Sim);
  w.tickCount = 100;
  w.spawnAnchorX = 20;
  w.spawnAnchorY = 20;
  w.townMootPoint = { x: 20, y: 20 };
  for (let x = 18; x <= 22; x++) w.pavePackedEarthAt(x, 20);
  buildHouse(w, T, 25, 22, 2, false, false); // closer cottage (est 1)
  buildHouse(w, T, 40, 22, 2, false, false); // farther reachable cottage (est 2)
  w.recalculateRooms();
  const blockedEst = w.estates.find((e) => e.minX >= 25 && e.minX <= 30);
  const openEst = w.estates.find((e) => e.minX >= 40 && e.minX <= 45);
  assert(blockedEst && openEst, 'Expected two distinct estates');
  // Seal the closer cottage completely inside an impassable cliff ring
  for (let y = 21; y <= 28; y++) {
    for (let x = 24; x <= 30; x++) {
      if (y === 21 || y === 28 || x === 24 || x === 30) w.setTile(x, y, T.CLIFF);
    }
  }
  const mason = new Sim.NPC(1, 'Bram', 25, 29, { ageDays: 26, calling: 'Mason' });
  const plan = w.findNextRoadPlanForMason(mason, [mason], { allowCobble: false });
  assert(plan && plan.kind === 'door_spur', `Expected door_spur for open cottage, got ${plan && plan.kind}`);
  assert.strictEqual(plan.targetKey, `est:${openEst.id}`, `Expected open cottage est:${openEst.id}, got ${plan.targetKey}`);
  assert((w._roadSkipUntil[`est:${blockedEst.id}`] || 0) > w.tickCount, 'Blocked cottage must be placed on _roadSkipUntil backoff');
  console.log(`PASS 8: Unreachable door est:${blockedEst.id} backed off; open cottage ${plan.targetKey} selected immediately`);
}

// --- TEST 9: Live Day 15–17 soak — multi-anchor & multi-cottage road network ---
{
  let engErr = 0;
  let totalRoads = 0;
  let connectedEstates = 0;
  Sim.withSeededRandom('202', () => {
    const w = new Sim.World(null, { mapArchetype: 'classic_valley', seed: '202' });
    const npcs = [];
    w._npcsRef = npcs;
    Sim.Logger.reset(w);
    const spots = w.pickFoundingSpawnTiles(26);
    for (let i = 0; i < 26; i++) {
      const sp = spots[i];
      const name = Sim.pickUniqueName(npcs, w, { isFounderOrMigrant: true, gender: i % 2 === 0 ? 'F' : 'M' });
      const isFem = Sim.Appearances.getGenderForName(name) === 'F' ? 1 : 0;
      npcs.push(new Sim.NPC(i + 1, name, sp.x, sp.y, i >= 12 ? { isCommonfolk: true, isFemale: isFem } : { isFemale: isFem }));
    }
    Sim.balanceMainCastFounders(w, npcs, 12);
    if (Sim.ensureStartingFestiveCommonfolk) Sim.ensureStartingFestiveCommonfolk(npcs);
    const origRec = Sim.Logger.record.bind(Sim.Logger);
    Sim.Logger.record = (cat, msg, data, ww) => {
      if (cat === 'ENGINE_ERR') engErr++;
      return origRec(cat, msg, data, ww);
    };
    const ticks = 13500; // ~Day 17
    for (let t = 0; t < ticks; t++) {
      w.step();
      for (let i = 0; i < npcs.length; i++) npcs[i].step(w, npcs, w.log);
    }
    Sim.Logger.record = origRec;
    totalRoads = (w.stats.dirtPaths || 0) + (w.stats.cobbleRoads || 0);
    for (let ei = 0; ei < w.estates.length; ei++) {
      const est = w.estates[ei];
      if (!est) continue;
      if (w.inBounds(est.exitDoorX, est.exitDoorY) && w.hasNearbyRoadTile(est.exitDoorX, est.exitDoorY, 2)) {
        connectedEstates++;
      }
    }
    console.log(`  Soak stats (seed=202, D${w.day}): dirt=${w.stats.dirtPaths} cobble=${w.stats.cobbleRoads} totalRoads=${totalRoads} estates=${w.estates.length} connected=${connectedEstates} ENGINE_ERR=${engErr}`);
  });
  assert.strictEqual(engErr, 0, `Expected 0 ENGINE_ERR in Day 17 soak, got ${engErr}`);
  assert(totalRoads >= 20, `Expected >= 20 built road tiles by Day 17, got ${totalRoads}`);
  assert(connectedEstates >= 2, `Expected >= 2 connected estates/civic buildings by Day 17, got ${connectedEstates}`);
  console.log(`PASS 9: Day 17 live soak built ${totalRoads} road tiles connecting ${connectedEstates} buildings (ENGINE_ERR=0)`);
}

console.log('\nALL v2.8.1a MASON ROAD TESTS PASSED (9/9)!');
