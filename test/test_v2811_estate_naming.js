#!/usr/bin/env node
'use strict';

// v2.8.11 Verification Suite: Dynamic Estate Naming & Custom House Renaming
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeMockCtx() {
  return {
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
    fillText() {}, drawImage() {}, fillRect() {}, strokeRect() {}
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
  'src/dvr.js'
];
for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const T = Sim.CONFIG.TILES;

// 2. Version bump & index.html cache-busting check
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.11', 'BUILD_VERSION must be v2.8.11');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(indexHtml.includes('<title>Illmanor — v2.8.11</title>'), 'index.html title must be v2.8.11');
assert(!indexHtml.includes('?v=296'), 'index.html must not contain stale ?v=296');
const v297Count = (indexHtml.match(/\?v=297/g) || []).length;
assert(v297Count >= 25, `expected 25+ ?v=297 refs, got ${v297Count}`);
console.log(`[PASS] 2. Version bump OK (v2.8.11 / ${v297Count}x ?v=297)`);

// Helper to construct a lightweight test world + mock estate
function makeTestWorld() {
  const w = new Sim.World(null);
  w.w = 24;
  w.h = 24;
  w.grid = [];
  for (let y = 0; y < 24; y++) {
    const row = [];
    for (let x = 0; x < 24; x++) {
      row.push(w.createTile(T.GRASS));
    }
    w.grid.push(row);
  }
  w.roomGrid = new Int16Array(24 * 24);
  w.structureEstateGrid = new Int16Array(24 * 24);
  w.ruinEstateGrid = new Int16Array(24 * 24);
  w.lotEstateGrid = new Int16Array(24 * 24);
  w.lotContestedGrid = new Uint8Array(24 * 24);
  w.zoneGrid = new Uint8Array(24 * 24);
  w.lightGrid = new Uint8Array(24 * 24);
  w.porchLanternGrid = new Uint8Array(24 * 24);
  w.trafficGrid = new Uint16Array(24 * 24);
  w.roadGrid = new Uint8Array(24 * 24);
  w.cemeteryGrid = new Uint8Array(24 * 24);
  w.crimeHeatGrid = new Float32Array(24 * 24);
  w.funAuraGrid = new Uint8Array(24 * 24);
  w.clearGrid = new Uint8Array(24 * 24);
  w.snowGrid = new Float32Array(24 * 24);
  w.heatDelta = new Float32Array(24 * 24);
  w.fireSmolderGrid = new Uint16Array(24 * 24);
  w.fireDampGrid = new Uint16Array(24 * 24);
  w.riverY = new Int16Array(24);
  w._roomEstateId = new Int16Array(512);
  w.initTileRegistries();
  w.estates = [];
  w._estateById = new Array(512).fill(null);
  w.estateHistory = Object.create(null);
  w._generatingMap = true;
  w.rooms = [];
  w._clanById = Object.create(null);
  w._estateResCache = Object.create(null);
  w._estateResCacheTick = -999;
  w.day = 10;
  return w;
}

function addMockEstate(w, opts) {
  const est = Object.assign({
    id: opts.id,
    roomIds: [opts.id],
    roomCount: 1,
    tier: 1,
    comfort: 25,
    isStoneManor: false,
    isGaol: false,
    isMootHall: false,
    isTavern: false,
    isBoardingHall: false,
    isVacant: false,
    vacantSinceDay: 0,
    derelictForSalvage: false,
    owners: [],
    ownerId: 0,
    founderId: 0,
    founderName: '',
    houseName: '',
    customName: '',
    minX: 10, minY: 10, maxX: 12, maxY: 12,
    lotMinX: 9, lotMinY: 9, lotMaxX: 13, lotMaxY: 13,
    tierLabel: 'Timber Hut (1 Rm)'
  }, opts);
  w.estates.push(est);
  w._estateById[est.id] = est;
  w.estateHistory[est.id] = Object.assign({}, est, {
    lastOwnerNames: opts.lastOwnerNames || '',
    lastOwnerIds: opts.lastOwnerIds || []
  });
  return est;
}

function makeNpc(id, name, roomId, clanId = 0) {
  const n = new Sim.NPC(id, 11, 11, null);
  n.name = name;
  n.alive = true;
  n.isOffMap = false;
  n.isExiled = false;
  n.isImprisoned = false;
  n.homeRoomId = roomId;
  n.clanId = clanId;
  n.ageTicks = 999999;
  n.getStage = () => 'Adult';
  return n;
}

// 3. Test every priority tier of getEstateDisplayName() with Math.random() disabled
const w = makeTestWorld();
const nAriel = makeNpc(1, 'Ariel', 1);
const nBram = makeNpc(2, 'Bram', 2);
const nCora = makeNpc(3, 'Cora', 2);
const nAlden = makeNpc(4, 'Alden', 4, 1);
const nHale = makeNpc(5, 'Hale', 5);
const npcs = [nAriel, nBram, nCora, nAlden, nHale];
w._npcsRef = npcs;
w._clanById[1] = { id: 1, name: 'Ironhearth' };
w.rooms = [
  { id: 1, estateId: 1, minX: 10, minY: 10, maxX: 12, maxY: 12, role: 'hearth' },
  { id: 2, estateId: 2, minX: 10, minY: 10, maxX: 12, maxY: 12, role: 'hearth' },
  { id: 3, estateId: 3, minX: 10, minY: 10, maxX: 12, maxY: 12, role: 'hearth' },
  { id: 4, estateId: 4, minX: 10, minY: 10, maxX: 12, maxY: 12, role: 'hearth' },
  { id: 5, estateId: 5, minX: 10, minY: 10, maxX: 12, maxY: 12, role: 'hearth' }
];
for (let i = 1; i <= 5; i++) w._roomEstateId[i] = i;

// Solo T1 Cabin & T2 Cottage
const eSolo = addMockEstate(w, { id: 1, tier: 1, roomCount: 1, owners: [1] });
// Couple Place
const eCouple = addMockEstate(w, { id: 2, tier: 2, roomCount: 1, owners: [2, 3] });
// 2-room Homestead
nAlden.homeRoomId = 3;
const eHomestead = addMockEstate(w, { id: 3, tier: 3, roomCount: 2, owners: [4], founderName: 'Alden' });
// Clan Manor (T4)
const eManor = addMockEstate(w, { id: 4, tier: 4, roomCount: 3, isStoneManor: true, owners: [4], founderName: 'Alden' });
// Specialist Smithy (place Bloomery on e5)
const eSpec = addMockEstate(w, { id: 5, tier: 2, roomCount: 1, owners: [5] });
w.setTile(11, 11, T.BLOOMERY);
w.structureEstateGrid[11 * 24 + 11] = 5;

// Civic buildings
const eMoot = addMockEstate(w, { id: 6, isMootHall: true });
const eTav = addMockEstate(w, { id: 7, isTavern: true });
const eJail = addMockEstate(w, { id: 8, isGaol: true });
const eBoard = addMockEstate(w, { id: 9, isBoardingHall: true });

// Vacant, derelict, landmark fallbacks
const eVac = addMockEstate(w, { id: 10, isVacant: true, vacantSinceDay: 2, lastOwnerNames: 'Hale' });
const eDer = addMockEstate(w, { id: 11, isVacant: true, vacantSinceDay: 1, derelictForSalvage: true, lastOwnerNames: 'Bram' });
const eDerAnon = addMockEstate(w, { id: 12, isVacant: true, vacantSinceDay: 1, derelictForSalvage: true });
// Water fallback (place water at 2,2 near estate 13 at 3,3)
w.setTile(2, 2, T.WATER);
const eRiver = addMockEstate(w, { id: 13, isVacant: true, minX: 3, minY: 3, maxX: 4, maxY: 4 });
// Plaza fallback
w.zoneGrid[20 * 24 + 2] = 1;
const ePlaza = addMockEstate(w, { id: 14, isVacant: true, minX: 2, minY: 20, maxX: 4, maxY: 21 });
// Cliff fallback
w.setTile(22, 2, T.CLIFF);
const eCliff = addMockEstate(w, { id: 15, isVacant: true, minX: 20, minY: 2, maxX: 21, maxY: 4 });
// Pinewood Hut fallback
const ePine = addMockEstate(w, { id: 16, isVacant: true, minX: 19, minY: 19, maxX: 20, maxY: 20 });

// Stub getEstateResidentsInfo cleanly for unit assertions
w.getEstateResidentsInfo = (eid) => {
  if (eid === 1) return { isAbandoned: false, adults: [nAriel], damagedOwners: [], youths: [], leadOwnerName: 'Ariel' };
  if (eid === 2) return { isAbandoned: false, adults: [nBram, nCora], damagedOwners: [], youths: [], leadOwnerName: 'Bram' };
  if (eid === 3) return { isAbandoned: false, adults: [nAlden], damagedOwners: [], youths: [], leadOwnerName: 'Alden' };
  if (eid === 4) return { isAbandoned: false, adults: [nAlden], damagedOwners: [], youths: [], leadOwnerName: 'Alden' };
  if (eid === 5) return { isAbandoned: false, adults: [nHale], damagedOwners: [], youths: [], leadOwnerName: 'Hale' };
  return { isAbandoned: true, adults: [], damagedOwners: [], youths: [], leadOwnerName: '' };
};

const origRandom = Math.random;
Math.random = () => { throw new Error('Math.random() must NOT be called during estate name resolution!'); };
try {
  assert.strictEqual(w.getEstateDisplayName(1, npcs), "Ariel's Cabin");
  eSolo.tier = 2;
  assert.strictEqual(w.getEstateDisplayName(1, npcs), "Ariel's Cottage");
  assert.strictEqual(w.getEstateDisplayName(2, npcs), "Bram & Cora's Place");
  assert.strictEqual(w.getEstateDisplayName(3, npcs), 'The Alden Homestead');
  assert.strictEqual(w.getEstateDisplayName(4, npcs), 'Ironhearth Manor');
  nAlden.clanId = 0;
  assert.strictEqual(w.getEstateDisplayName(4, npcs), 'Alden Manor');
  nAlden.clanId = 1;
  assert.strictEqual(w.getEstateDisplayName(5, npcs), "Hale's Smithy");

  // Apothecary, Farmstead, Workshop specialist flavors
  w.setTile(11, 11, T.ALEMBIC);
  assert.strictEqual(w.getEstateDisplayName(5, npcs), "Hale's Apothecary");
  w.setTile(11, 11, T.SEED_LEDGER);
  assert.strictEqual(w.getEstateDisplayName(5, npcs), "Hale's Farmstead");
  w.setTile(11, 11, T.MORGUE_SLAB);
  assert.strictEqual(w.getEstateDisplayName(5, npcs), "Hale's Workshop");

  // Civic halls
  assert.strictEqual(w.getEstateDisplayName(6, npcs), 'Town Hall');
  assert.strictEqual(w.getEstateDisplayName(7, npcs), 'Tavern');
  assert.strictEqual(w.getEstateDisplayName(8, npcs), 'Town Jail');
  assert.strictEqual(w.getEstateDisplayName(9, npcs), 'Boarding Hall');

  // Vacant, derelict & coordinate landmark fallbacks
  assert.strictEqual(w.getEstateDisplayName(10, npcs), 'Old Hale Place');
  assert.strictEqual(w.getEstateDisplayName(11, npcs), 'Derelict Bram Cabin');
  assert.strictEqual(w.getEstateDisplayName(12, npcs), 'Derelict Cabin');
  assert.strictEqual(w.getEstateDisplayName(13, npcs), 'Riverside Cottage');
  assert.strictEqual(w.getEstateDisplayName(14, npcs), 'Square-Side House');
  assert.strictEqual(w.getEstateDisplayName(15, npcs), 'Hillside Cabin');
  assert.strictEqual(w.getEstateDisplayName(16, npcs), 'Pinewood Hut');

  // Verify zero 'Estate #' leaks across all 16 estates
  for (let id = 1; id <= 16; id++) {
    const nm = w.getEstateDisplayName(id, npcs);
    assert(!nm.includes('Estate #'), `unexpected raw Estate # leak for #${id}: ${nm}`);
  }
} finally {
  Math.random = origRandom;
}
console.log('[PASS] 3. getEstateDisplayName() resolves all 4 priority tiers deterministically with zero Math.random() or Estate # leaks');

// 4. Test renameEstate(), 24-char clamp, revert on empty string, and _estateNameRev bump
const rev0 = w._estateNameRev || 0;
assert.strictEqual(w.renameEstate(1, '   Whispering   Pines   Manor Extra Long Name  '), true);
assert.strictEqual(eSolo.customName, 'Whispering Pines Manor E', 'must collapse spaces and clamp to 24 chars');
assert.strictEqual(w.getEstateDisplayName(1, npcs), 'Whispering Pines Manor E');
assert.strictEqual(w._estateNameRev, rev0 + 1);
assert.strictEqual(w.renameEstate(1, ''), true, 'empty string should revert to auto name');
assert.strictEqual(eSolo.customName, '');
assert.strictEqual(w.getEstateDisplayName(1, npcs), "Ariel's Cottage");
assert.strictEqual(w._estateNameRev, rev0 + 2);
console.log('[PASS] 4. renameEstate() clamps to 24 chars, reverts on blank input, and bumps _estateNameRev');

// 5. Test Sim.Save round-trip + backward-compatible default
w.renameEstate(1, 'Mossy Gables');
const saved = Sim.Save.serialize(w, npcs, 'v2.8.11-test');
const rawJson = JSON.stringify(saved);
const loaded = Sim.Save.deserialize(rawJson);
assert.strictEqual(loaded.world.estateHistory[1].customName, 'Mossy Gables', 'Sim.Save must preserve customName');

// Legacy save missing customName
delete saved.world.estateHistory[2].customName;
const loadedLegacy = Sim.Save.deserialize(saved);
assert.strictEqual(loadedLegacy.world.estateHistory[2].customName, '', 'legacy save missing customName must hydrate to empty string');
console.log('[PASS] 5. Sim.Save round-trips customName and defaults legacy saves cleanly');

// Test getTileOwnershipInfo() has zero raw Estate # leaks
w._roomEstateId[5] = 5;
w.roomGrid[11 * 24 + 11] = 5;
w.grid[11][11].isIndoors = true;
const info = w.getTileOwnershipInfo(11, 11, npcs);
assert(info && typeof info.estateLabel === 'string');
assert(!info.estateLabel.includes('Estate #'), `tooltip leaked raw Estate #: ${info.estateLabel}`);
assert(info.estateLabel.includes("Hale's Workshop"), `expected Hale's Workshop in tooltip, got: ${info.estateLabel}`);
console.log('[PASS] 6. getTileOwnershipInfo() uses human-readable estate display names');

console.log('\nALL v2.8.11 ESTATE NAMING CHECKS PASSED!');
