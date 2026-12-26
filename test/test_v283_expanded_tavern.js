'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test_v283_expanded_tavern.js — Verification suite for v2.8.3 Expanded Grand Mead Hall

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

function makeFlatWorld(Sim, seed = 88) {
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
  w.civicMarks = 300;
  w.tavernCharterPassed = true;
  w.mootHall = null;
  w.tavern = null;
  w.tavernEstateId = 0;
  w.tavernProject = null;
  w._generatingMap = false;
  w.recalculateRooms();
  return w;
}

function stampTavernFromSite(w, T, site) {
  const doorX2 = site.doorX2 !== undefined ? site.doorX2 : site.doorX;
  for (let y = site.y0; y < site.y0 + site.h; y++) {
    for (let x = site.x0; x < site.x0 + site.w; x++) {
      const onPerim = x === site.x0 || x === site.x0 + site.w - 1 || y === site.y0 || y === site.y0 + site.h - 1;
      const isCorner = (x === site.x0 || x === site.x0 + site.w - 1) && (y === site.y0 || y === site.y0 + site.h - 1);
      if (onPerim) {
        if (y === site.doorY && (x === site.doorX || x === doorX2)) w.setTile(x, y, T.WOOD_DOOR);
        else w.setTile(x, y, (y === site.y0 || isCorner) ? T.STONE_WALL : T.WOOD_WALL);
      } else {
        w.setTile(x, y, T.WOOD_FLOOR);
      }
    }
  }
  w.setTile(site.hearthX, site.hearthY, T.HEARTH);
  w.grid[site.hearthY][site.hearthX].fuel = 180;
  w.setTile(site.vatX, site.vatY, T.BREWING_VAT);
  for (const [bx, by] of site.bars) w.setTile(bx, by, T.BAR_COUNTER);
  for (const [tx, ty] of site.tables) w.setTile(tx, ty, T.TAVERN_TABLE);
  w.recalculateRooms();
}

// --- TEST 1: Parse all 24 src/*.js & verify v2.8.3 / ?v=288 ---
for (const rel of SRC_ORDER) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  new vm.Script(code, { filename: rel });
}
const ctx = createSimContext();
const Sim = ctx.window.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a', `Expected v2.8.3a, got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.8.4a</title>'), 'index.html title missing v2.8.3');
assert(html.includes('style.css?v=288'), 'style.css missing ?v=288');
for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=288`), `Missing ${rel}?v=288`);
console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.3 & ?v=288 verified');

// --- TEST 2: Expanded 12x8 blueprint, north-wall service, 2-tile south entrance & wildlife door guard ---
{
  const w = makeFlatWorld(Sim);
  const mason = new Sim.NPC(1, 'Bram', 30, 30, { ageDays: 26, calling: 'Mason' });
  const site = mason.planCivicTavernSite(w, [mason]);
  assert(site && site.w === 12 && site.h === 8, `Expected 12x8 Mead Hall site, got ${site && site.w}x${site && site.h}`);
  assert.strictEqual(site.doorX2, site.doorX + 1, 'Expected 2-tile-wide south entrance');
  assert.strictEqual(site.hearthY, site.y0 + 1, 'Hearth must be flush against north wall');
  assert.strictEqual(site.vatY, site.y0 + 1, 'Brewing Vat must be flush against north wall');
  assert(site.bars.every(([, by]) => by === site.y0 + 1), 'All bar counters must sit flush against north wall');

  stampTavernFromSite(w, T, site);
  assert(w.tavern && w.tavern.w === 12 && w.tavern.h === 8, 'recalculateRooms must bind 12x8 Mead Hall');
  assert.strictEqual(w.tavern.doorX2, w.tavern.doorX + 1, 'world.tavern must expose double door doorX2');
  assert.strictEqual(w.grid[site.doorY][site.doorX].type, T.WOOD_DOOR);
  assert.strictEqual(w.grid[site.doorY][site.doorX2].type, T.WOOD_DOOR);
  assert.strictEqual(w.isValidWildlifeTile(site.doorX, site.doorY), false, 'Wildlife must reject left entrance door');
  assert.strictEqual(w.isValidWildlifeTile(site.doorX2, site.doorY), false, 'Wildlife must reject right entrance door');
  assert.strictEqual(w.isValidWildlifeTile(site.x0 + 5, site.y0 + 4), false, 'Wildlife must reject tavern interior');
  console.log(`PASS 2: Expanded 12x8 Mead Hall, north-wall service, double door (${site.doorX}/${site.doorX2},${site.doorY}) & wildlife guard verified`);
}

// --- TEST 3: 2 Dice Tables (full 4-seat clearance) + 1 indoor Bard Stage + 8 simultaneous players ---
{
  const w = makeFlatWorld(Sim);
  const mason = new Sim.NPC(1, 'Bram', 30, 30, { ageDays: 26, calling: 'Mason' });
  const site = mason.planCivicTavernSite(w, [mason]);
  stampTavernFromSite(w, T, site);

  const dt1x = site.x0 + 3, dt1y = site.y0 + 4;
  const dt2x = site.x0 + 8, dt2y = site.y0 + 4;
  const bsX = site.x0 + 5, bsY = site.y0 + 2; // 2x1 indoor Bard Stage with open front audience lane
  assert(w.canPlacePlayerProp('dice_table', dt1x, dt1y, [mason]), `Dice Table #1 should fit: ${w.getPlaceableBlockReason('dice_table', dt1x, dt1y, [mason])}`);
  assert(w.canPlacePlayerProp('dice_table', dt2x, dt2y, [mason]), `Dice Table #2 should fit: ${w.getPlaceableBlockReason('dice_table', dt2x, dt2y, [mason])}`);
  assert(w.canPlacePlayerProp('bard_stage', bsX, bsY, [mason]), `Indoor Bard Stage should fit: ${w.getPlaceableBlockReason('bard_stage', bsX, bsY, [mason])}`);

  const p1 = w.placePlayerProp('dice_table', dt1x, dt1y, [mason]);
  const p2 = w.placePlayerProp('dice_table', dt2x, dt2y, [mason]);
  const p3 = w.placePlayerProp('bard_stage', bsX, bsY, [mason]);
  assert(p1 && p2 && p3, 'All 3 indoor props must place cleanly');
  assert(w.grid[bsY][bsX].isIndoors && w.grid[bsY][bsX + 1].isIndoors, 'Indoor Bard Stage must preserve room enclosure');

  // Verify 4 open cardinal seats around BOTH Dice Tables
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [tx, ty] of [[dt1x, dt1y], [dt2x, dt2y]]) {
    for (const [dx, dy] of dirs) {
      assert(w.isInsideTavern(tx + dx, ty + dy), `Seat (${tx + dx},${ty + dy}) must be inside Tavern`);
      assert(w.grid[ty + dy][tx + dx].type.walkable, `Seat (${tx + dx},${ty + dy}) must be walkable`);
    }
  }

  // Seat 4 villagers at Table #1 and verify villagers #5..#8 route to Table #2 (no deadlock!)
  const players = [];
  for (let i = 0; i < 4; i++) {
    const n = new Sim.NPC(i + 1, `P${i + 1}`, dt1x + dirs[i][0], dt1y + dirs[i][1], { ageDays: 22 });
    n.fun = 40;
    n.startEntertainmentSession(w, p1, 'dice', n.x, n.y);
    players.push(n);
  }
  const extra = [];
  for (let i = 0; i < 4; i++) {
    const n = new Sim.NPC(i + 5, `Q${i + 1}`, dt2x + dirs[i][0], dt2y + dirs[i][1], { ageDays: 22 });
    n.fun = 40;
    extra.push(n);
  }
  const all = players.concat(extra);
  for (let i = 0; i < extra.length; i++) {
    assert(extra[i].stepEntertainmentPropVisit(w, all), `Extra villager ${extra[i].name} should claim seat at Table #2`);
    assert.strictEqual(extra[i].entPropId, p2.id, `Extra villager ${extra[i].name} must route to open Table #2, got prop ${extra[i].entPropId}`);
  }
  console.log('PASS 3: 2 Dice Tables (4 seats each) + indoor 2x1 Bard Stage + 8 simultaneous players verified');
}

// --- TEST 4: Full-footprint zoning & Civic Spine snapping to 2-tile entrance ---
{
  const w = makeFlatWorld(Sim);
  w.spawnAnchorX = 40; w.spawnAnchorY = 30;
  w.townMootPoint = { x: 40, y: 30 };
  // Paint a Plaza (1) zone at (60..76, 20..32) and Commons (4) near spawn side (32..48, 34..42)
  for (let y = 20; y <= 32; y++) for (let x = 60; x <= 76; x++) w.paintZoneBrush(x, y, 'plaza', 1);
  for (let y = 34; y <= 42; y++) for (let x = 32; x <= 48; x++) w.paintZoneBrush(x, y, 'commons', 1);
  const mason = new Sim.NPC(1, 'Bram', 40, 30, { ageDays: 26, calling: 'Mason' });
  const site = mason.planCivicTavernSite(w, [mason]);
  assert(site && site.w === 12 && site.h === 8, 'Expected 12x8 Mead Hall inside painted Plaza');
  for (let y = site.y0; y < site.y0 + site.h; y++) {
    for (let x = site.x0; x < site.x0 + site.w; x++) {
      assert.strictEqual(w.zoneGrid[y * w.w + x], 1, `Mead Hall tile (${x},${y}) must sit in Plaza zone`);
    }
  }
  stampTavernFromSite(w, T, site);
  const roadPlan = w.findNextRoadPlanForMason(mason, [mason], { allowCobble: false });
  assert(roadPlan && roadPlan.kind === 'civic_spine', `Expected civic_spine plan linking Mead Hall, got ${roadPlan && roadPlan.kind}`);
  const touchesEntrance = roadPlan.tiles.some(([rx, ry]) =>
    ry === site.doorY + 1 && (rx === site.doorX || rx === site.doorX2)
  );
  assert(touchesEntrance, 'Civic Spine must connect to the 2-tile Mead Hall entrance stoop');
  console.log('PASS 4: Full-footprint Plaza zoning & double-door Civic Spine anchor verified');
}

// --- TEST 5: Rebuild sync binds new bar/vat/doors and Tavernkeep brews berry mead ---
{
  const w = makeFlatWorld(Sim);
  const mason = new Sim.NPC(1, 'Bram', 20, 20, { ageDays: 26, calling: 'Mason' });
  const site1 = {
    x0: 20, y0: 20, w: 12, h: 8, doorX: 25, doorX2: 26, doorY: 27,
    hearthX: 21, hearthY: 21, vatX: 30, vatY: 21,
    bars: [[25, 21], [26, 21], [27, 21]], tables: [[21, 24], [30, 24]]
  };
  stampTavernFromSite(w, T, site1);
  // Destroy old Mead Hall
  for (let y = 20; y < 28; y++) for (let x = 20; x < 32; x++) w.setTile(x, y, T.GRASS);
  w.recalculateRooms();
  assert.strictEqual(w.tavern, null, 'Destroyed Mead Hall should clear world.tavern');

  // Rebuild new 12x8 Mead Hall elsewhere
  const site2 = {
    x0: 50, y0: 30, w: 12, h: 8, doorX: 55, doorX2: 56, doorY: 37,
    hearthX: 51, hearthY: 31, vatX: 60, vatY: 31,
    bars: [[55, 31], [56, 31], [57, 31]], tables: [[51, 34], [60, 34]]
  };
  stampTavernFromSite(w, T, site2);
  assert(w.tavern && w.tavern.vatX === 60 && w.tavern.vatY === 31, 'Rebuilt Mead Hall must bind new Brewing Vat coords');
  assert.strictEqual(w.tavern.doorX2, 56);

  w.setTile(58, 35, T.WOOD_CRATE);
  w.grid[35][58].storage = { berries: 30, grain: 0, rations: 20, smokedMeat: 0, smokedFish: 0, wood: 0, stone: 0 };
  w.hour = 10.0;
  const tk = new Sim.NPC(2, 'Oswin', 60, 32, { ageDays: 30, calling: 'Tavernkeep' });
  tk.hunger = 90; tk.warmth = 90; tk.hp = 100;
  w.tavernAle = 0;
  w._npcsRef = [mason, tk];
  for (let t = 0; t < 20; t++) {
    w.tickCount++;
    tk.moveCooldown = 0;
    tk.stepTavernkeepDuty(w, [mason, tk], () => {});
    if (w.tavernAle > 0) break;
  }
  assert(w.tavernAle > 0, `Tavernkeep must brew berry mead at rebuilt Mead Hall (tavernAle=${w.tavernAle})`);
  console.log(`PASS 5: Rebuilt 12x8 Mead Hall bound cleanly; Tavernkeep brewed ale=${w.tavernAle}`);
}

// --- TEST 6: Mason Stone-Wall Fortification (reserve gated, preserves double door, acts as firebreak) ---
{
  const w = makeFlatWorld(Sim);
  const logs = [];
  const logFn = (m) => logs.push(m);
  const site = {
    x0: 30, y0: 30, w: 12, h: 8, doorX: 35, doorX2: 36, doorY: 37,
    hearthX: 31, hearthY: 31, vatX: 40, vatY: 31,
    bars: [[35, 31], [36, 31], [37, 31]], tables: [[31, 34], [40, 34]]
  };
  stampTavernFromSite(w, T, site);
  w.setTile(28, 30, T.STONE_GRANARY);
  w.grid[30][28].storage.stone = 10; // below 24 reserve

  const mason = new Sim.NPC(1, 'Bram', 30, 38, { ageDays: 28, calling: 'Mason' });
  mason.inventory.stone = 0;
  mason.hunger = 95; mason.warmth = 95; mason.hp = 100;
  w._npcsRef = [mason];

  // Below reserve -> must NOT start fortifying Mead Hall walls
  mason.stepCallingDuty(w, [mason], logFn);
  assert(!String(mason.action || '').includes('Fortifying Mead Hall'), 'Mason must wait until stone >= 24 reserve');

  // Raise village stone >= 24 & give Mason carried stone -> fortifies all timber walls into Stone Firebreaks!
  w.grid[30][28].storage.stone = 40;
  for (let step = 0; step < 300; step++) {
    w.tickCount++;
    mason.inventory.stone = Math.max(mason.inventory.stone, 4);
    mason.moveCooldown = 0;
    mason.stepCallingDuty(w, [mason], logFn);
    if (w.tavern.isStoneFortified) break;
  }
  assert.strictEqual(w.tavern.isStoneFortified, true, 'Expected Mason to finish fortifying Mead Hall in stone');
  assert.strictEqual(w.grid[site.doorY][site.doorX].type, T.WOOD_DOOR, 'Left entrance door must remain intact');
  assert.strictEqual(w.grid[site.doorY][site.doorX2].type, T.WOOD_DOOR, 'Right entrance door must remain intact');
  assert(w.isHardFirebreakTile(w.grid[33][30].type), 'Fortified Mead Hall wall must be a hard stone firebreak');
  assert(logs.some((m) => m.includes('MEAD HALL FORTIFIED!')), 'Expected MEAD HALL FORTIFIED! Chronicle log');
  console.log('PASS 6: Mason Mead Hall stone fortification & v2.8.2 firebreak synergy verified');
}

// --- TEST 7: Sim.Save round-trip & legacy v2.8.2 9x7 single-door Mead Hall compatibility ---
{
  const w = makeFlatWorld(Sim);
  const site = {
    x0: 30, y0: 30, w: 12, h: 8, doorX: 35, doorX2: 36, doorY: 37,
    hearthX: 31, hearthY: 31, vatX: 40, vatY: 31,
    bars: [[35, 31], [36, 31], [37, 31]], tables: [[31, 34], [40, 34]]
  };
  stampTavernFromSite(w, T, site);
  // Fortify outer walls so recalculateRooms recomputes isStoneFortified = true faithfully on load
  for (let y = site.y0; y < site.y0 + site.h; y++) {
    for (let x = site.x0; x < site.x0 + site.w; x++) {
      if (w.grid[y][x].type === T.WOOD_WALL) w.setTile(x, y, T.STONE_WALL);
    }
  }
  w.recalculateRooms();
  w.placePlayerProp('dice_table', 33, 34, []);
  w.placePlayerProp('bard_stage', 35, 32, []);
  assert.strictEqual(w.tavern.isStoneFortified, true);
  const snap = Sim.Save.serialize(w, [], '');
  const ld = Sim.Save.deserialize(snap);
  assert.strictEqual(ld.world.tavern.w, 12);
  assert.strictEqual(ld.world.tavern.doorX2, 36);
  assert.strictEqual(ld.world.tavern.isStoneFortified, true);
  assert.strictEqual(ld.world.playerProps.length, 2);

  // Legacy 9x7 single-door save without doorX2 / isStoneFortified / doors
  const wOld = makeFlatWorld(Sim);
  const oldSite = {
    x0: 30, y0: 30, w: 9, h: 7, doorX: 34, doorX2: 34, doorY: 36,
    hearthX: 31, hearthY: 32, vatX: 37, vatY: 31,
    bars: [[35, 31], [36, 31]], tables: [[32, 33], [35, 33]]
  };
  stampTavernFromSite(wOld, T, oldSite);
  const legacy = JSON.parse(JSON.stringify(Sim.Save.serialize(wOld, [], '')));
  delete legacy.world.tavern.doorX2;
  delete legacy.world.tavern.isStoneFortified;
  delete legacy.world.tavern.doors;
  const ldLegacy = Sim.Save.deserialize(legacy);
  assert.strictEqual(ldLegacy.world.tavern.w, 9);
  assert.strictEqual(ldLegacy.world.tavern.doorX2, ldLegacy.world.tavern.doorX);
  assert.strictEqual(ldLegacy.world.tavern.isStoneFortified, false);
  assert(Array.isArray(ldLegacy.world.tavern.doors) && ldLegacy.world.tavern.doors.length >= 1);
  console.log('PASS 7: Sim.Save round-trip & legacy v2.8.2 9x7 Mead Hall compatibility verified');
}

console.log('\nALL v2.8.3 EXPANDED MEAD HALL TESTS PASSED (7/7)!');
