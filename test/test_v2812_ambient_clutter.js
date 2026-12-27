#!/usr/bin/env node
'use strict';

// v2.8.12 Verification Suite: Living Town Maturity & 20-Piece Ambient Prop Variety
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeMockCtx() {
  let rects = 0;
  return {
    get _rects() { return rects; },
    imageSmoothingEnabled: true,
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    font: '10px monospace',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, clearRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {}, drawImage() { rects++; }, fillRect() { rects++; }, strokeRect() {}
  };
}

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  createElement: () => ({ width: 256, height: 144, getContext: () => makeMockCtx() })
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

// 1. Parse check all src/*.js files
const allSrc = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
for (const f of allSrc) {
  new vm.Script(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), { filename: f });
}
console.log(`[PASS] 1. vm.Script syntax OK (${allSrc.length}/${allSrc.length} src/*.js)`);

const LOAD_ORDER = [
  'src/config.js',
  'src/meta.js',
  'src/logger.js',
  'src/traits.js',
  'src/appearances.js',
  'src/stage_renderer.js',
  'src/world.js',
  'src/world_path.js',
  'src/world_env.js',
  'src/world_estates.js',
  'src/world_politics.js',
  'src/world_crime.js',
  'src/npc.js',
  'src/npc_movement.js',
  'src/npc_survival.js',
  'src/npc_estates.js',
  'src/npc_social.js',
  'src/npc_crime.js',
  'src/save.js',
  'src/dvr.js',
  'src/renderer.js'
];
for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const T = Sim.CONFIG.TILES;

// 2. Version bump & index.html cache-busting check
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.12', 'BUILD_VERSION must be v2.8.12');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(indexHtml.includes('<title>Illmanor — v2.8.12</title>'), 'index.html title must be v2.8.12');
assert(!indexHtml.includes('?v=297'), 'index.html must not contain stale ?v=297');
const v298Count = (indexHtml.match(/\?v=298/g) || []).length;
assert(v298Count >= 25, `expected 25+ ?v=298 refs, got ${v298Count}`);
console.log(`[PASS] 2. Version bump OK (v2.8.12 / ${v298Count}x ?v=298)`);

// 3. Registry check: 20 unique ambient prop keys (1..20)
assert(Array.isArray(Sim.AMBIENT_CLUTTER_KEYS) && Sim.AMBIENT_CLUTTER_KEYS.length === 21);
assert.strictEqual(Sim.AMBIENT_CLUTTER_KEYS[0], '');
const keySet = new Set(Sim.AMBIENT_CLUTTER_KEYS.slice(1));
assert.strictEqual(keySet.size, 20, 'must have 20 unique ambient prop keys');
console.log('[PASS] 3. Sim.AMBIENT_CLUTTER_KEYS contains 20 unique entries (1..20)');

// Build controlled world for deterministic maturity & decay tests
function makeWorld() {
  const w = new Sim.World(null);
  w.w = 32;
  w.h = 32;
  const cells = 32 * 32;
  w.grid = [];
  for (let y = 0; y < 32; y++) {
    const row = [];
    for (let x = 0; x < 32; x++) row.push(w.createTile(T.GRASS));
    w.grid.push(row);
  }
  w.roomGrid = new Int16Array(cells);
  w.structureEstateGrid = new Int16Array(cells);
  w.ruinEstateGrid = new Int16Array(cells);
  w.lotEstateGrid = new Int16Array(cells);
  w.lotContestedGrid = new Uint8Array(cells);
  w.zoneGrid = new Uint8Array(cells);
  w.clearGrid = new Uint8Array(cells);
  w.ambientClutterGrid = new Uint8Array(cells);
  w.lightGrid = new Uint8Array(cells);
  w.porchLanternGrid = new Uint8Array(cells);
  w.trafficGrid = new Uint16Array(cells);
  w.roadGrid = new Uint8Array(cells);
  w.cemeteryGrid = new Uint8Array(cells);
  w.crimeHeatGrid = new Float32Array(cells);
  w.funAuraGrid = new Uint8Array(cells);
  w.snowGrid = new Float32Array(cells);
  w.heatDelta = new Float32Array(cells);
  w.fireSmolderGrid = new Uint16Array(cells);
  w.fireDampGrid = new Uint16Array(cells);
  w.riverY = new Int16Array(32);
  w._roomEstateId = new Int16Array(512);
  w._estateById = new Array(512).fill(null);
  w.estateHistory = Object.create(null);
  w.estates = [];
  w.rooms = [];
  w.abandonedSites = [];
  w.paddocks = [];
  w._estateResCache = Object.create(null);
  w._estateResCacheTick = -999;
  w._generatingMap = true;
  w.initTileRegistries();
  return w;
}

function addEstate(w, id, x0, y0, x1, y1, builtDay = 1) {
  const est = {
    id, roomIds: [id], roomCount: 1, tier: 1, comfort: 20,
    isGaol: false, isMootHall: false, isTavern: false, isBoardingHall: false,
    isVacant: false, vacantSinceDay: 0, derelictForSalvage: false,
    builtDay, owners: [], ownerId: 0,
    minX: x0, minY: y0, maxX: x1, maxY: y1,
    lotMinX: x0 - 2, lotMinY: y0 - 2, lotMaxX: x1 + 2, lotMaxY: y1 + 2
  };
  // Place wood walls & one south door
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = y * w.w + x;
      if (x === x0 || x === x1 || y === y0 || y === y1) {
        const isDoor = (y === y1 && x === ((x0 + x1) >> 1));
        w.setTile(x, y, isDoor ? T.WOOD_DOOR : T.WOOD_WALL);
        w.structureEstateGrid[idx] = id;
      } else {
        w.setTile(x, y, T.WOOD_FLOOR);
        w.grid[y][x].isIndoors = true;
        w.roomGrid[idx] = id;
      }
    }
  }
  for (let y = est.lotMinY; y <= est.lotMaxY; y++) {
    for (let x = est.lotMinX; x <= est.lotMaxX; x++) {
      w.lotEstateGrid[y * w.w + x] = id;
    }
  }
  w.estates.push(est);
  w._estateById[id] = est;
  w.estateHistory[id] = Object.assign({}, est);
  return est;
}

const w = makeWorld();
const e1 = addEstate(w, 1, 4, 4, 6, 6, 1);   // door at (5,6), stoop at (5,7)
const e2 = addEstate(w, 2, 14, 4, 16, 6, 1); // door at (15,6), stoop at (15,7)
// Fishing dock built on Day 1
w.setTile(24, 5, T.FISHING_DOCK);
w.grid[5][24].builtDay = 1;
// Bloomery & anvil
w.setTile(4, 18, T.BLOOMERY);
w.setTile(8, 18, T.ANVIL);
// Crop plot anchor
w.setTile(16, 18, T.CROP_PLOT);
w.grid[18][16].plotMinX = 16; w.grid[18][16].plotMinY = 18;
// Tavern & Town Hall boxes
w.tavern = { x0: 22, y0: 16, w: 3, h: 3 };
w.mootHall = { x0: 22, y0: 24, w: 3, h: 3 };
// Cobble road intersection at (12, 24)
w.roadGrid[24 * 32 + 12] = 2;
w.roadGrid[23 * 32 + 12] = 2;
w.roadGrid[24 * 32 + 13] = 2;
w.roadGrid[25 * 32 + 12] = 2;
w.roadGrid[24 * 32 + 11] = 2;

w.getEstateResidentsInfo = () => ({ isAbandoned: false, adults: [], damagedOwners: [], youths: [], leadOwnerName: 'Test' });

function countInLot(world, est) {
  let cnt = 0;
  const ids = [];
  for (let y = est.lotMinY; y <= est.lotMaxY; y++) {
    for (let x = est.lotMinX; x <= est.lotMaxX; x++) {
      const v = world.ambientClutterGrid[y * world.w + x];
      if (v >= 1 && v <= 10) { cnt++; ids.push(v); }
    }
  }
  return { cnt, ids };
}

// 4. Test deterministic progression across Day 3, Day 10, Day 20 with Math.random disabled
const origRandom = Math.random;
Math.random = () => { throw new Error('Math.random() must NOT be called by stepDailyAmbientMaturity!'); };
try {
  w.day = 3;
  w.stepDailyAmbientMaturity([]);
  assert.strictEqual(countInLot(w, e1).cnt, 1, 'D3 estate should have 1 residential prop');
  assert.strictEqual(countInLot(w, e2).cnt, 1, 'D3 estate 2 should have 1 residential prop');

  w.day = 10;
  w.stepDailyAmbientMaturity([]);
  const d10e1 = countInLot(w, e1);
  assert.strictEqual(d10e1.cnt, 2, 'D10 estate should have 2 residential props');
  assert.strictEqual(new Set(d10e1.ids).size, 2, 'props within same estate must be distinct');

  w.day = 20;
  w.stepDailyAmbientMaturity([]);
  const d20e1 = countInLot(w, e1);
  const d20e2 = countInLot(w, e2);
  assert.strictEqual(d20e1.cnt, 3, 'D20 estate should have 3 residential props');
  assert.strictEqual(d20e2.cnt, 3, 'D20 estate 2 should have 3 residential props');
  assert.strictEqual(new Set(d20e1.ids).size, 3, 'all 3 props in estate 1 must be distinct');

  // Verify door stoops stay empty & all cluttered tiles remain walkable
  assert.strictEqual(w.ambientClutterGrid[7 * 32 + 5], 0, 'door stoop (5,7) must remain clear');
  assert.strictEqual(w.ambientClutterGrid[7 * 32 + 15], 0, 'door stoop (15,7) must remain clear');
  assert.strictEqual(w.ambientClutterGrid[24 * 32 + 12], 0, 'road intersection must remain clear');

  let hasWaterfront = false, hasCoal = false, hasQuench = false, hasHay = false, hasTav = false, hasHall = false;
  for (let i = 0; i < w.ambientClutterGrid.length; i++) {
    const v = w.ambientClutterGrid[i];
    if (v === 0) continue;
    const x = i % 32, y = (i / 32) | 0;
    assert.strictEqual(w.grid[y][x].type.walkable, true, `clutter ${v} at (${x},${y}) must sit on walkable tile`);
    if (v === 11 || v === 12) hasWaterfront = true;
    if (v === 13) hasCoal = true;
    if (v === 14) hasQuench = true;
    if (v === 15) hasHay = true;
    if (v === 16 || v === 17) hasTav = true;
    if (v === 18) hasHall = true;
  }
  assert(hasWaterfront, 'expected waterfront prop (11/12) near 5+ day dock');
  assert(hasCoal && hasQuench, 'expected smithy props (13 & 14) near bloomery & anvil');
  assert(hasHay, 'expected hay bale (15) near crop plot');
  assert(hasTav && hasHall, 'expected civic props near Tavern & Town Hall');
} finally {
  Math.random = origRandom;
}
console.log('[PASS] 4. stepDailyAmbientMaturity() grows D3/D10/D20 yards, work-yards, docks & civic props deterministically');

// 5. Verify setTile() clears clutter and estate vacancy clears residential clutter
const sampleIdx = (() => {
  for (let y = e1.lotMinY; y <= e1.lotMaxY; y++) {
    for (let x = e1.lotMinX; x <= e1.lotMaxX; x++) {
      if (w.ambientClutterGrid[y * 32 + x] >= 1) return y * 32 + x;
    }
  }
  return -1;
})();
assert(sampleIdx >= 0);
w.setTile(sampleIdx % 32, (sampleIdx / 32) | 0, T.WOOD_WALL);
assert.strictEqual(w.ambientClutterGrid[sampleIdx], 0, 'setTile() building over clutter must clear it');

w.markEstateVacant(e2.id, [], null, 'vacated');
assert.strictEqual(countInLot(w, e2).cnt, 0, 'vacant estate must clear its residential yard clutter');
console.log('[PASS] 5. setTile() and markEstateVacant() clear ambient clutter cleanly');

// 6. Sim.Save round-trip & legacy fallback
const saved = Sim.Save.serialize(w, [], 'v2.8.12-test');
const loaded = Sim.Save.deserialize(JSON.stringify(saved), makeWorld());
let matchCount = 0;
for (let i = 0; i < w.ambientClutterGrid.length; i++) {
  assert.strictEqual(loaded.world.ambientClutterGrid[i], w.ambientClutterGrid[i]);
  if (w.ambientClutterGrid[i] > 0) matchCount++;
}
assert(matchCount > 0, 'saved world should carry non-zero ambient clutter tiles');
delete saved.world.typedArrays.ambientClutterGrid;
const loadedLegacy = Sim.Save.deserialize(saved, makeWorld());
assert(loadedLegacy.world.ambientClutterGrid instanceof Uint8Array);
assert.strictEqual(loadedLegacy.world.ambientClutterGrid.reduce((a, b) => a + b, 0), 0);
console.log(`[PASS] 6. Sim.Save round-tripped ${matchCount} ambient clutter tiles & defaulted legacy saves to zeros`);

// 7. Renderer smoke test: bake all 20 IDs across Spring, Autumn, Winter
const mockCtx = makeMockCtx();
const mockApp = {
  cfg: Sim.CONFIG, world: w, npcs: [], camera: { x: 0, y: 0, zoom: 1 },
  ctx: mockCtx, tctx: mockCtx, terrainCacheCanvas: { width: 512, height: 512 },
  canvas: { width: 512, height: 512 },
  reconcileTrackedNpcDeaths() {}, clearSelection() {}
};
const ren = Sim.initRenderer(mockApp);
// Stamp all 20 IDs explicitly so every single sprite branch executes
for (let id = 1; id <= 20; id++) {
  w.ambientClutterGrid[id] = id;
}
ren.ensurePropSprites(16);
ren.bakeAmbientClutterLayer(mockCtx, 16, 'Spring');
ren.bakeAmbientClutterLayer(mockCtx, 16, 'Autumn');
ren.bakeAmbientClutterLayer(mockCtx, 16, 'Winter');
assert(mockCtx._rects > 0, 'ambient clutter baking should draw sprites');
console.log('[PASS] 7. All 20 ambient prop sprites (+seasonal variants) baked cleanly on headless canvas');

console.log('\nALL v2.8.12 AMBIENT CLUTTER CHECKS PASSED!');
