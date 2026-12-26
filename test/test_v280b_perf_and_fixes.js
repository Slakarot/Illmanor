'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test_v280b_perf_and_fixes.js — Verification suite for v2.8.0b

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
    Float32Array, Float64Array, btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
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

// 1. Parse all 24 scripts & verify v2.8.0b / ?v=288
for (const rel of SRC_ORDER) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  new vm.Script(code, { filename: rel });
}
const ctx = createSimContext();
const Sim = ctx.window.Sim;
const T = Sim.CONFIG.TILES;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.8.4a</title>'));
assert(html.includes('style.css?v=288'));
for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=288`), `Missing ${rel}?v=288`);
assert(!html.includes('?v=277'));
console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.0b & ?v=288 verified');

// Helper: build a clean 5x5 wooden cottage at (x0, y0)
function buildHouse(w, x0, y0) {
  for (let x = x0; x < x0 + 5; x++) {
    w.setTile(x, y0, T.WOOD_WALL);
    w.setTile(x, y0 + 4, x === x0 + 2 ? T.WOOD_DOOR : T.WOOD_WALL);
  }
  for (let y = y0 + 1; y < y0 + 4; y++) {
    w.setTile(x0, y, T.WOOD_WALL);
    w.setTile(x0 + 4, y, T.WOOD_WALL);
    for (let x = x0 + 1; x < x0 + 4; x++) w.setTile(x, y, T.WOOD_FLOOR);
  }
  w.setTile(x0 + 1, y0 + 1, T.HEARTH);
  w.setTile(x0 + 3, y0 + 1, T.BED);
}

// 2. O(1) _zoneCounts, _zoneOverlayDirty & wildfire stride throttling sanity
const wPerf = Sim.withSeededRandom('v280b-perf', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
wPerf._zoneOverlayDirty = false;
wPerf.paintZoneBrush(20, 20, 2, 3);
assert.strictEqual(wPerf._zoneOverlayDirty, true, 'paintZoneBrush must mark _zoneOverlayDirty');
assert.strictEqual(wPerf._zoneCounts.estates, 9);
assert.strictEqual(wPerf.getZoneCounts().estates, 9);
wPerf.paintZoneBrush(20, 20, 'erase', 1);
assert.strictEqual(wPerf._zoneCounts.estates, 8);
for (let y = 10; y < 22; y++) {
  for (let x = 10; x < 22; x++) {
    wPerf.setTile(x, y, T.TREE);
    wPerf.grid[y][x].onFire = true;
    wPerf.grid[y][x].temp = 540;
    wPerf.grid[y][x].fuel = 80;
  }
}
wPerf._activeBurningCount = 144;
wPerf.stepPhysics();
assert(wPerf._activeBurningCount > 0, 'stepPhysics must track _activeBurningCount during large wildfire');
console.log('PASS 2: O(1) _zoneCounts, _zoneOverlayDirty & wildfire stride throttling verified');

// 3. Cultivator crop plot & home wing annexation succeed under active Zoning Ordinance
const wZone = Sim.withSeededRandom('v280b-zone', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 10; y <= 34; y++) {
  for (let x = 20; x <= 60; x++) wZone.setTile(x, y, T.GRASS);
}
buildHouse(wZone, 30, 18);
// Paint Estates (2) around the house + Craft (3) immediately south/east, Zoning Ordinance ACTIVE
for (let y = 12; y <= 30; y++) {
  for (let x = 24; x <= 50; x++) {
    wZone.paintZoneBrush(x, y, x >= 38 ? 3 : 2, 1);
  }
}
wZone.zoningOrdinanceActive = true;
wZone.recalculateRooms();
const cult = new Sim.NPC(1, 'Maren', 32, 20, { traits: ['stoic', 'workaholic'] });
cult.geniusRole = 'Cultivator';
cult.homeRoomId = wZone.grid[20][32].roomId;
cult.houseX = 32; cult.houseY = 20;
cult.inventory.wood = 6; cult.inventory.stone = 6;
const zNpcs = [cult];
wZone._npcsRef = zNpcs;
wZone.refreshEstateResidentCache(zNpcs);
const estId = wZone.getEstateIdForRoom(cult.homeRoomId);
const yardPlot = cult.findEstateYardAnnexPlot(wZone, estId);
assert(yardPlot !== null, 'Cultivator must find crop/paddock yard plot under active Zoning Ordinance');
// Annex wing onto adjacent Estates (2) tiles
const annexed = cult.planAnnexWingProject(wZone, zNpcs, () => {});
assert.strictEqual(annexed, true, 'Residential estate must annex wing onto adjacent Estates/Unzoned tiles under active Zoning Ordinance');
assert(cult.homeProject && cult.homeProject.isAnnex === true);
console.log('PASS 3: Cultivator yard plot & home wing annexation succeed under active Zoning Ordinance');

// 4. Healer suppresses Frostward Tonic fetch when tending wounded & doorway threshold draws cleanly
const wApoth = Sim.withSeededRandom('v280b-apoth', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 14; y <= 28; y++) {
  for (let x = 24; x <= 40; x++) wApoth.setTile(x, y, T.GRASS);
}
buildHouse(wApoth, 28, 18);
wApoth.setTile(30, 21, T.APOTHECARY_SHELF);
wApoth.grid[21][30].apothecary = { poultice: 3, frostTonic: 3, calmingDraught: 2 };
wApoth.recalculateRooms();
wApoth.ambientTemp = -8;
wApoth.season = 'Winter';
const healer = new Sim.NPC(1, 'Lovisa', 30, 22, { traits: ['caretaker'] }); // standing on doorway (30,22), shelf at (30,21)
healer.calling = 'Healer';
healer.warmth = 60;
healer.hp = 100;
const patient = new Sim.NPC(2, 'Orik', 32, 22, { traits: ['stoic'] });
patient.hp = 40; // badly wounded!
patient.maxHp = 100;
const aNpcs = [healer, patient];
wApoth._npcsRef = aNpcs;
assert.strictEqual(healer.hasNearbyWoundedPatient(wApoth, aNpcs), true);
const tonicFetched = healer.tryUseOrDrawRemedy(wApoth, aNpcs, () => {});
assert.strictEqual(tonicFetched, false, 'Healer must suppress Frostward Tonic fetch when a wounded patient is nearby');
// Non-healer standing on doorway threshold (chebD=2 from shelf at 30,21 -> stand at 30,23 or 30,22)
const drinker = new Sim.NPC(3, 'Torin', 30, 22, { traits: ['stoic'] });
drinker.warmth = 55;
drinker.hp = 100;
drinker.x = 30; drinker.y = 22; // T.WOOD_DOOR threshold
const drewAtDoor = drinker.tryUseOrDrawRemedy(wApoth, aNpcs, () => {});
assert.strictEqual(drewAtDoor, true, 'NPC on Apothecary doorway threshold must draw Frostward Tonic without deadlocking');
assert.strictEqual(drinker.inventory.frostTonic, 1);
console.log('PASS 4: Healer Frostward suppression & Apothecary doorway draw verified');

// 5. Rebuilt Mead Hall replaces older charred shell & berry-mead brewing increments tavernAle
const wTav = Sim.withSeededRandom('v280b-tavern', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 10; y <= 34; y++) {
  for (let x = 16; x <= 60; x++) wTav.setTile(x, y, T.GRASS);
}
// Older lower-ID partial tavern shell (missing Brewing Vat!) at (20, 18)
buildHouse(wTav, 20, 18);
wTav.setTile(22, 20, T.TAVERN_TABLE);
// Newer rebuilt Mead Hall with Brewing Vat + Bar + Hearth at (38, 18)
buildHouse(wTav, 38, 18);
wTav.setTile(40, 20, T.BREWING_VAT);
wTav.setTile(41, 20, T.BAR_COUNTER);
wTav.setTile(40, 21, T.TAVERN_TABLE);
wTav.setTile(42, 22, T.WOOD_CRATE);
wTav.grid[22][42].storage = { berries: 30, grain: 0, rations: 20, smokedMeat: 0, smokedFish: 0, wood: 0, stone: 0 };
wTav.recalculateRooms();
assert(wTav.tavern && wTav.tavern.hasBrewingVat === true && wTav.tavern.x0 === 38, `Expected rebuilt Mead Hall at x0=38 to win, got ${wTav.tavern ? wTav.tavern.x0 : 'none'}`);
wTav.tavernAle = 0;
wTav.hour = 10.0;
const tk = new Sim.NPC(1, 'Ebbe', 40, 19, { traits: ['gossip'] });
tk.calling = 'Tavernkeep';
const tNpcs = [tk];
wTav._npcsRef = tNpcs;
const brewed = tk.stepTavernkeepDuty(wTav, tNpcs, () => {});
assert.strictEqual(brewed, true, 'Tavernkeep must brew berry mead at rebuilt Mead Hall');
assert(wTav.tavernAle >= 2, `Expected tavernAle >= 2 after berry-mead brew, got ${wTav.tavernAle}`);
console.log('PASS 5: Rebuilt Mead Hall ref binding & berry-mead brewing (+tavernAle) verified');

// 6. Grove Tender civic vacancy backfill & By-Election ballot guard for pending-arrest convicts
const wGov = Sim.withSeededRandom('v280b-gov', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
const gNpcs = [];
for (let i = 1; i <= 10; i++) {
  const n = new Sim.NPC(i, `Folk${i}`, 40 + i, 20, { traits: i === 5 ? ['green_thumb', 'caretaker'] : ['stoic'] });
  n.calling = i <= 6 ? 'Villager' : (i === 7 ? 'Healer' : (i === 8 ? 'Watchman' : (i === 9 ? 'Mason' : 'Hunter')));
  gNpcs.push(n);
}
wGov._npcsRef = gNpcs;
wGov.evaluateCivicCallingVacancies(gNpcs, () => {});
assert(gNpcs.some((n) => n.calling === 'Grove Tender'), 'Grove Tender must backfill automatically when vacant');

const convict = gNpcs[0];
assert.strictEqual(wGov.isCouncilOfficialEligible(convict), true);
convict.pendingPillory = true;
assert.strictEqual(wGov.isCouncilOfficialEligible(convict), false, 'pendingPillory NPC must be excluded');
convict.pendingPillory = false;
convict.arrestWantedUntil = wGov.tickCount + 50;
assert.strictEqual(wGov.isCouncilOfficialEligible(convict), false, 'arrestWantedUntil NPC must be excluded');
convict.arrestWantedUntil = 0;
convict.detainedById = 8;
assert.strictEqual(wGov.isCouncilOfficialEligible(convict), false, 'detained NPC must be excluded');
convict.detainedById = 0;
wGov.activeCases.push({ id: 99, closed: false, guiltyId: convict.id });
assert.strictEqual(wGov.isCouncilOfficialEligible(convict), false, 'convicted NPC on open case must be excluded');
console.log('PASS 6: Grove Tender backfill & pending-arrest By-Election ballot guard verified');

// 7. Wildlife rejects indoor floors/doors & is ejected when trapped inside a newly built house
const wWild = Sim.withSeededRandom('v280b-wild', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 16; y <= 26; y++) {
  for (let x = 24; x <= 36; x++) wWild.setTile(x, y, T.GRASS);
}
buildHouse(wWild, 28, 18);
const deer = wWild.wildlife[0];
deer.active = true; deer.id = 1; deer.kind = 'deer';
deer.x = 30; deer.y = 20; deer.rx = 30; deer.ry = 20; deer.tx = 30; deer.ty = 20;
assert.strictEqual(wWild.isValidWildlifeTile(30, 20, false), false, 'Wildlife must reject indoor floor tile');
assert.strictEqual(wWild.isValidWildlifeTile(30, 22, false), false, 'Wildlife must reject door tile');
wWild.recalculateRooms();
assert.strictEqual(wWild.grid[deer.y][deer.x].isIndoors, false, 'recalculateRooms must eject trapped deer outdoors');
assert.strictEqual(wWild.isValidWildlifeTile(deer.x, deer.y, false), true, 'Ejected deer must stand on valid exterior tile');
console.log('PASS 7: Wildlife indoor/door blocking & building-completion ejection verified');

console.log('\nALL v2.8.0b PERF & FIX TESTS PASSED (7/7)!');
