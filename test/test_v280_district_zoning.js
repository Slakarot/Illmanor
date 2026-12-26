'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test_v280_district_zoning.js — Verification suite for v2.8.0 District Zoning ("Town-Planning Brush")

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

// 1. Parse all 24 scripts, verify version v2.8.0 / ?v=276, HTML & scrubCanvasWrap whitelist
for (const rel of SRC_ORDER) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  new vm.Script(code, { filename: rel });
}
const ctx = createSimContext();
const Sim = ctx.window.Sim;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.8.4a</title>'));
assert(html.includes('style.css?v=288'));
for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=288`), `Missing ${rel}?v=288`);
assert(!html.includes('?v=277'), 'No stale ?v=277 tags allowed');
assert(html.includes('id="zoning-pill"') && html.includes('id="zoning-bar"') && html.includes('id="survey-banner"'));
assert(html.includes('id="menu-survey-checkbox"') && html.includes('id="nw-survey-checkbox"'));
const uiSrc = fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8');
assert(uiSrc.includes("ch.id !== 'zoning-pill'"), 'zoning-pill must be whitelisted in scrubCanvasWrap');
assert(uiSrc.includes("ch.id !== 'zoning-bar'"), 'zoning-bar must be whitelisted in scrubCanvasWrap');
assert(uiSrc.includes("ch.id !== 'survey-banner'"), 'survey-banner must be whitelisted in scrubCanvasWrap');
console.log('PASS 1: 24/24 scripts parse, v2.8.0b / ?v=288, markup & scrubCanvasWrap whitelist verified');

// 2. Flat Uint8Array(112 * 68) layers, zero-alloc paint/erase/clear & brush sizes (1x1, 3x3, 5x5)
assert.strictEqual(Sim.ZONES.PLAZA, 1);
assert.strictEqual(Sim.ZONES.ESTATES, 2);
assert.strictEqual(Sim.ZONES.CRAFT, 3);
assert.strictEqual(Sim.ZONES.COMMONS, 4);
const w = Sim.withSeededRandom('zoning-280', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
assert(w.zoneGrid instanceof Uint8Array && w.zoneGrid.length === 112 * 68);
assert(w.clearGrid instanceof Uint8Array && w.clearGrid.length === 112 * 68);
assert.strictEqual(w._zonedTileCount, 0);
assert.strictEqual(w._clearTileCount, 0);

w.paintZoneBrush(20, 20, 1, 1);
assert.strictEqual(w.getZoneAt(20, 20), 1);
assert.strictEqual(w._zonedTileCount, 1);

w.paintZoneBrush(30, 20, 2, 3);
assert.strictEqual(w.getZoneAt(29, 19), 2);
assert.strictEqual(w.getZoneAt(31, 21), 2);
assert.strictEqual(w._zonedTileCount, 10);

w.paintZoneBrush(45, 20, 3, 5);
assert.strictEqual(w._zonedTileCount, 35);

// Clear skips water & cliff
const T = Sim.CONFIG.TILES;
w.setTile(60, 20, T.WATER);
w.setTile(61, 20, T.TREE);
w.paintZoneBrush(60, 20, 'clear', 3);
assert.strictEqual(w.isMarkedForClear(60, 20), false, 'clear must skip WATER');
assert.strictEqual(w.isMarkedForClear(61, 20), true, 'clear must mark land tile');

// Erase wipes BOTH zone & clear
w.paintZoneBrush(61, 20, 4, 1);
assert.strictEqual(w.getZoneAt(61, 20), 4);
w.paintZoneBrush(61, 20, 'erase', 1);
assert.strictEqual(w.getZoneAt(61, 20), 0);
assert.strictEqual(w.isMarkedForClear(61, 20), false);
const zCounts = w.getZoneCounts();
assert.strictEqual(zCounts.plaza, 1);
assert.strictEqual(zCounts.estates, 9);
assert.strictEqual(zCounts.craft, 25);
console.log('PASS 2: Flat Uint8Array(112*68) paint/erase/clear brushes (1x1, 3x3, 5x5) verified');

// 3. Residential Estates preference, Plaza/Commons avoidance, & safe fallback when all land is zoned out
const wPref = Sim.withSeededRandom('zoning-pref', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
// Make a clean flat meadow around (56, 20)
for (let y = 10; y <= 34; y++) {
  for (let x = 26; x <= 86; x++) {
    wPref.setTile(x, y, T.GRASS);
  }
}
const npcs = [];
wPref._npcsRef = npcs;
// Paint Estates block at (42..50, 14..22), Plaza at (55..63, 14..22)
for (let y = 14; y <= 22; y++) {
  for (let x = 42; x <= 50; x++) wPref.paintZoneBrush(x, y, 2, 1);
  for (let x = 55; x <= 63; x++) wPref.paintZoneBrush(x, y, 1, 1);
}
const builder = new Sim.NPC(1, 'Bram', 56, 20, { traits: ['stoic'] });
builder.homeRoomId = 0;
builder.homeProject = null;
npcs.push(builder);
const scEst = wPref.scoreFootprintForZone(43, 15, 5, 5, 'residential');
assert(scEst.bonus > 20 && !scEst.restricted, `Expected strong positive Estates score, got ${scEst.bonus}`);
const scPlaza = wPref.scoreFootprintForZone(56, 15, 5, 5, 'residential');
assert(scPlaza.bonus < -30 && scPlaza.restricted && scPlaza.encroachedZone === 1, 'Expected Plaza restriction for residential');
builder.planHomeProject(wPref, npcs, () => {});
assert(builder.homeProject, 'Builder should stake a home project');
const projZone = wPref.scoreFootprintForZone(builder.homeProject.x0, builder.homeProject.y0, builder.homeProject.w, builder.homeProject.h, 'residential');
assert.strictEqual(projZone.plaza, 0, 'Builder must avoid Plaza');
assert.strictEqual(projZone.craft, 0, 'Builder must avoid Craft');
assert.strictEqual(projZone.commons, 0, 'Builder must avoid Commons');
assert(projZone.estates > 0, 'Builder must choose Estates over unzoned ground when valid Estates exists');

// Safety fallback: zone entire map as Commons (4), ensure villager STILL finds a housing site instead of deadlocking
const wAll = Sim.withSeededRandom('zoning-fallback', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 0; y < wAll.h; y++) {
  for (let x = 0; x < wAll.w; x++) {
    wAll.paintZoneBrush(x, y, 4, 1);
  }
}
for (let y = 15; y <= 26; y++) {
  for (let x = 50; x <= 64; x++) wAll.setTile(x, y, T.GRASS);
}
wAll.zoningOrdinanceActive = true;
const fbNpc = new Sim.NPC(1, 'Alda', 56, 20, { traits: ['stoic'] });
const fbNpcs = [fbNpc];
wAll._npcsRef = fbNpcs;
fbNpc.planHomeProject(wAll, fbNpcs, () => {});
assert(fbNpc.homeProject !== null, 'Safety fallback must prevent housing deadlock when all land is zoned out');
console.log('PASS 3: Estates preference, Plaza/Commons avoidance & full-map safety fallback verified');

// 4. Clear / Salvage duty targets unclaimed ruins/clutter, strictly skips owned homes, and auto-clears flag
const wClr = Sim.withSeededRandom('zoning-clear', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 18; y <= 28; y++) {
  for (let x = 40; x <= 56; x++) wClr.setTile(x, y, T.GRASS);
}
// Build an owned home at (42..46, 20..24)
for (let x = 42; x <= 46; x++) {
  wClr.setTile(x, 20, T.WOOD_WALL);
  wClr.setTile(x, 24, x === 44 ? T.WOOD_DOOR : T.WOOD_WALL);
}
for (let y = 21; y <= 23; y++) {
  wClr.setTile(42, y, T.WOOD_WALL);
  wClr.setTile(46, y, T.WOOD_WALL);
  for (let x = 43; x <= 45; x++) wClr.setTile(x, y, T.WOOD_FLOOR);
}
wClr.setTile(43, 21, T.HEARTH);
wClr.recalculateRooms();
const owner = new Sim.NPC(1, 'Hilda', 44, 22, { traits: ['stoic'] });
const rmId = wClr.grid[22][44].roomId;
owner.homeRoomId = rmId;
const estId = wClr.getEstateIdForRoom(rmId);
assert(rmId > 0 && estId > 0, 'Test home must form a valid room/estate');
// Place unclaimed ruin wall + wild tree nearby
wClr.setTile(52, 22, T.WOOD_WALL);
wClr.setTile(53, 22, T.TREE);
wClr.paintZoneBrush(42, 20, 'clear', 1); // owned home wall!
wClr.paintZoneBrush(52, 22, 'clear', 1); // unclaimed wall!
wClr.paintZoneBrush(53, 22, 'clear', 1); // wild tree!
const salv = new Sim.NPC(2, 'Torin', 51, 22, { traits: ['salvager'] });
const clrNpcs = [owner, salv];
wClr._npcsRef = clrNpcs;
wClr.refreshEstateResidentCache(clrNpcs);
assert.strictEqual(wClr.isTileOwnedOrOccupied(42, 20, clrNpcs), true, 'Owned home wall must be protected');
assert.strictEqual(wClr.isClearableTargetTile(42, 20, clrNpcs), false, 'Clear/Salvage must never target owned home');
assert.strictEqual(wClr.isClearableTargetTile(52, 22, clrNpcs), true, 'Clear/Salvage must target unclaimed wall');
assert.strictEqual(wClr.isClearableTargetTile(53, 22, clrNpcs), true, 'Clear/Salvage must target wild tree');

const acted = salv.stepClearMarkedTile(wClr, clrNpcs, () => {});
assert.strictEqual(acted, true, 'Salvager must act on marked unclaimed wall');
assert.strictEqual(wClr.grid[22][52].type, T.GRASS, 'Marked wall should be cleared to GRASS');
assert.strictEqual(wClr.isMarkedForClear(52, 22), false, 'clearGrid flag must auto-clear when tile becomes GRASS');
assert.strictEqual(wClr.grid[20][42].type, T.WOOD_WALL, 'Owned home wall must remain intact');
console.log('PASS 4: Clear/Salvage duty clears unclaimed ruin, auto-clears flag & protects owned homes');

// 5. Moot Hall Zoning Ordinance charter pass/enforcement (fine + repeat Pillory) & repeal reversion
const wLaw = Sim.withSeededRandom('zoning-law', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
const lawNpcs = [];
for (let i = 1; i <= 10; i++) {
  const traits = (i <= 7) ? ['inquisitor', 'peacemaker', 'loyal'] : ['turf_builder', 'covetous'];
  const n = new Sim.NPC(i, `Voter${i}`, 50 + (i % 4), 22, { traits });
  n.calling = i <= 4 ? 'Watchman' : (i <= 7 ? 'Mason' : 'Villager');
  n.homeRoomId = 0;
  lawNpcs.push(n);
}
wLaw._npcsRef = lawNpcs;
wLaw.council.formed = true;
wLaw.council.reeveId = 1;
wLaw.council.stewardId = 2;
wLaw.council.wardenId = 3;
wLaw.paintZoneBrush(40, 20, 1, 5); // 25 Plaza tiles
assert.strictEqual(wLaw.zoningOrdinanceActive, false);
const passRes = wLaw.evaluateZoningOrdinanceProposal(lawNpcs, () => {}, { forceEligible: true, immediate: true });
assert.strictEqual(passRes.approved, true, 'Pro-law council should pass Zoning Ordinance');
assert.strictEqual(wLaw.zoningOrdinanceActive, true, 'zoningOrdinanceActive must be true after passing');

const marksBefore = wLaw.civicMarks;
const scofflaw = lawNpcs[8];
scofflaw.homeProject = { x0: 40, y0: 20, w: 5, h: 5 };
const v1 = wLaw.handleZoningViolation(scofflaw, 1, 40, 20, lawNpcs, () => {});
assert(v1 && v1.enforced && !v1.repeat && v1.fine === 5);
assert.strictEqual(scofflaw.homeProject, null, 'Violation must halt illegal project');
assert.strictEqual(wLaw.civicMarks, marksBefore + 5, 'Fine must add +5 Civic Marks');
assert.strictEqual(wLaw.stats.zoningViolations, 1);

const v2 = wLaw.handleZoningViolation(scofflaw, 4, 42, 22, lawNpcs, () => {});
assert(v2 && v2.enforced && v2.repeat === true, 'Second offense must escalate to repeat enforcement');
assert.strictEqual(wLaw.stats.zoningViolations, 2);

// Now shift majority to repealers and verify repeal reverts to advisory mode with zones intact
for (let i = 0; i < 8; i++) {
  lawNpcs[i].calling = 'Drifter';
  lawNpcs[i].traits = ['turf_builder', 'covetous', 'recluse'];
  lawNpcs[i].traitSet = { turf_builder: true, covetous: true, recluse: true };
}
const repRes = wLaw.evaluateZoningOrdinanceProposal(lawNpcs, () => {}, { forceEligible: true, isRepeal: true, immediate: true });
assert.strictEqual(repRes.approved, true, 'Pro-repeal council should repeal Zoning Ordinance');
assert.strictEqual(wLaw.zoningOrdinanceActive, false, 'Repeal must revert to advisory mode');
assert.strictEqual(wLaw.getZoneAt(40, 20), 1, 'Repeal must keep painted district map intact');
console.log('PASS 5: Zoning Ordinance pass, enforcement (fine + repeat) & repeal reversion verified');

// 6. Pre-Spawn Survey mode holds simulation & Sim.Save round-trip preserves zone/clear/ordinance/survey state
const wSrv = Sim.withSeededRandom('zoning-save', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
wSrv.surveyMode = true;
const tickBefore = wSrv.tickCount;
wSrv.step();
assert.strictEqual(wSrv.tickCount, tickBefore, 'World.step() must be a no-op during surveyMode');
wSrv.paintZoneBrush(15, 15, 2, 3);
wSrv.paintZoneBrush(25, 25, 'clear', 1);
wSrv.zoningOrdinanceActive = true;
wSrv.zoningOrdinanceCooldownUntilDay = 19;
wSrv.stats.zoningViolations = 3;
wSrv.stats.clearTilesReclaimed = 7;

const saved = Sim.Save.serialize(wSrv, [scofflaw]);
const loaded = Sim.Save.deserialize(saved);
assert.strictEqual(loaded.world.getZoneAt(15, 15), 2, 'zoneGrid must round-trip in Sim.Save');
assert.strictEqual(loaded.world.isMarkedForClear(25, 25), true, 'clearGrid must round-trip in Sim.Save');
assert.strictEqual(loaded.world._zonedTileCount, 9, '_zonedTileCount must recount cleanly on load');
assert.strictEqual(loaded.world._clearTileCount, 1, '_clearTileCount must recount cleanly on load');
assert.strictEqual(loaded.world.zoningOrdinanceActive, true, 'zoningOrdinanceActive must round-trip');
assert.strictEqual(loaded.world.surveyMode, true, 'surveyMode must round-trip');
assert.strictEqual(loaded.world.stats.zoningViolations, 3);
assert.strictEqual(loaded.world.stats.clearTilesReclaimed, 7);
assert.strictEqual(loaded.npcs[0]._zoningOffenses, 2, 'npc._zoningOffenses must round-trip');

// Legacy v2.7.x save fallback (no zoneGrid/clearGrid/ordinance fields)
delete saved.world.typedArrays.zoneGrid;
delete saved.world.typedArrays.clearGrid;
delete saved.world.zoningOrdinanceActive;
delete saved.world.surveyMode;
const leg = Sim.Save.deserialize(saved);
assert.strictEqual(leg.world._zonedTileCount, 0);
assert.strictEqual(leg.world._clearTileCount, 0);
assert.strictEqual(leg.world.zoningOrdinanceActive, false);
assert.strictEqual(leg.world.surveyMode, false);
console.log('PASS 6: Survey pause guard, Sim.Save round-trip & legacy v2.7.x fallback verified');

// 7. v2.8.0a: Normal villager standing inside Commons/Plaza/Craft NEVER violates & picks far Estates; multi-tile footprint cannot straddle border
const wStrict = Sim.withSeededRandom('zoning-strict-280a', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 4; y <= 34; y++) {
  for (let x = 4; x <= 106; x++) {
    wStrict.setTile(x, y, T.GRASS);
  }
}
// Huge Commons/Plaza/Craft around villager at (30, 18), plus a 4-wide Estates strip bordered by Commons (cannot fit 5x5 without bleeding!)
for (let y = 6; y <= 30; y++) {
  for (let x = 6; x <= 60; x++) {
    wStrict.paintZoneBrush(x, y, x < 26 ? 4 : (x < 44 ? 1 : 3), 1);
  }
}
// Narrow 4-wide Estates strip at x=64..67 bordered by Commons at x=68..74 (must NOT straddle!)
for (let y = 8; y <= 26; y++) {
  for (let x = 64; x <= 67; x++) wStrict.paintZoneBrush(x, y, 2, 1);
  for (let x = 68; x <= 74; x++) wStrict.paintZoneBrush(x, y, 4, 1);
}
// Valid 10x10 Estates district far away at x=82..91, y=10..19
for (let y = 10; y <= 19; y++) {
  for (let x = 82; x <= 91; x++) wStrict.paintZoneBrush(x, y, 2, 1);
}
const strictNpc = new Sim.NPC(1, 'Elda', 20, 18, { traits: ['stoic'] }); // standing deep inside Commons!
strictNpc.homeRoomId = 0;
strictNpc.homeProject = null;
const strictNpcs = [strictNpc];
wStrict._npcsRef = strictNpcs;
// Confirm multi-tile straddle check explicitly rejects 5x5 straddling x=64..68 (4 Estates + 1 Commons)
const straddleScore = wStrict.scoreFootprintForZone(64, 12, 5, 5, 'residential');
assert(straddleScore.estates > 0 && straddleScore.commons > 0 && straddleScore.restricted === true, 'Partial 1-tile bleed into Commons must mark footprint restricted');
strictNpc.planHomeProject(wStrict, strictNpcs, () => {});
assert(strictNpc.homeProject, 'Strict villager must still find far legal Estates plot');
const sProj = strictNpc.homeProject;
const sZone = wStrict.scoreFootprintForZone(sProj.x0, sProj.y0, sProj.w, sProj.h, 'residential');
assert.strictEqual(sZone.commons, 0, 'Normal villager must NOT overlap Commons');
assert.strictEqual(sZone.plaza, 0, 'Normal villager must NOT overlap Plaza');
assert.strictEqual(sZone.craft, 0, 'Normal villager must NOT overlap Craft');
assert(sZone.estates > 0 && sProj.x0 >= 82, `Expected far valid Estates plot (>=82), got (${sProj.x0},${sProj.y0})`);
console.log('PASS 7: Hard default filtering, far Estates scan & zero partial-bleed multi-tile check verified');

// 8. v2.8.4: Moot Hall chooses Municipal (5) (falling back to Unzoned 0, never Plaza 1), while Mead Hall & Market Stall choose Plaza (1)
const wCivic = Sim.withSeededRandom('zoning-civic-280a', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 4; y <= 34; y++) {
  for (let x = 10; x <= 102; x++) wCivic.setTile(x, y, T.GRASS);
}
// Paint Municipal far west (x=14..28, y=10..22), Plaza far east (x=80..96, y=10..24), Commons near center (x=48..62, y=12..22)
wCivic.paintZoneRect(14, 10, 28, 22, 5);
wCivic.paintZoneRect(80, 10, 96, 24, 1);
wCivic.paintZoneRect(48, 12, 62, 22, 4);
const cNpc = new Sim.NPC(1, 'Orik', 55, 18, { traits: ['stoic'] });
const cNpcs = [cNpc];
wCivic._npcsRef = cNpcs;
const mootSite = wCivic.planCivicMootHallSite(cNpcs);
assert(mootSite, 'Moot Hall site must be found');
const mootZ = wCivic.scoreFootprintForZone(mootSite.x0, mootSite.y0, mootSite.w, mootSite.h, 'municipal');
assert(mootZ.municipal > 0 && !mootZ.restricted && mootZ.plaza === 0 && mootZ.commons === 0 && mootZ.estates === 0, `Moot Hall must choose Municipal (5) without bleeding, got m=${mootZ.municipal} p=${mootZ.plaza} c=${mootZ.commons} e=${mootZ.estates}`);
// Erase Municipal -> Moot Hall falls back to Unzoned (0), NOT Plaza (1)
wCivic.paintZoneRect(14, 10, 28, 22, 'erase');
const mootUnz = wCivic.planCivicMootHallSite(cNpcs);
assert(mootUnz, 'Moot Hall unzoned fallback site must be found');
const mootUnzZ = wCivic.scoreFootprintForZone(mootUnz.x0, mootUnz.y0, mootUnz.w, mootUnz.h, 'municipal');
assert.strictEqual(mootUnzZ.plaza, 0, 'Without Municipal (5), Moot Hall must fall back to Unzoned (0), never Plaza (1)');
const tavSite = cNpc.planCivicTavernSite(wCivic, cNpcs);
assert(tavSite, 'Mead Hall site must be found');
const tavZ = wCivic.scoreFootprintForZone(tavSite.x0, tavSite.y0, tavSite.w, tavSite.h, 'civic_plaza');
assert(tavZ.plaza > 0 && !tavZ.restricted && tavZ.commons === 0 && tavZ.estates === 0, `Mead Hall must choose Plaza without bleeding, got p=${tavZ.plaza} c=${tavZ.commons} e=${tavZ.estates}`);
// Market stall also picks Plaza
const mktSpot = wCivic.findMarketPlazaSpot();
assert(mktSpot && wCivic.getZoneAt(mktSpot.x, mktSpot.y) === 1, 'Market stall must pick Plaza');
console.log('PASS 8: Civic Moot Hall (Municipal 5 -> Unzoned 0), Mead Hall & Market Stall Plaza-first selection verified');

// 9. v2.8.0a: Outdoor Craft storage & Bloomery yard choose Craft (3) and hard-reject Commons (4) & Estates (2)
const wCraft = Sim.withSeededRandom('zoning-craft-280a', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
for (let y = 8; y <= 30; y++) {
  for (let x = 20; x <= 75; x++) wCraft.setTile(x, y, T.GRASS);
}
for (let y = 12; y <= 24; y++) {
  for (let x = 28; x <= 44; x++) wCraft.paintZoneBrush(x, y, 2, 1); // Estates around NPC
  for (let x = 45; x <= 55; x++) wCraft.paintZoneBrush(x, y, 4, 1); // Commons adjacent
  for (let x = 58; x <= 64; x++) wCraft.paintZoneBrush(x, y, 3, 1); // Craft further away
}
const smith = new Sim.NPC(1, 'Garr', 36, 18, { traits: ['stoic'] });
smith.homeRoomId = 0;
smith.homeX = 36; smith.homeY = 18;
smith.houseX = -1; smith.houseY = -1;
const craftNpcs = [smith];
wCraft._npcsRef = craftNpcs;
const forgeSpot = smith.findOutdoorForgeYardSpot(wCraft, 8);
assert(forgeSpot && wCraft.getZoneAt(forgeSpot.x, forgeSpot.y) === 3, `Bloomery yard must choose Craft (3), got zone=${forgeSpot ? wCraft.getZoneAt(forgeSpot.x, forgeSpot.y) : 'none'}`);
console.log('PASS 9: Craft zone priority & Commons/Estates rejection for outdoor forge yard verified');

// 10. v2.8.3a: Clear / Salvage removes outdoor torches, braziers, seasonal decor & stray benches while protecting owned/civic/player props
{
  const wClr = Sim.withSeededRandom('clear-props-283a', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  wClr._generatingMap = true;
  for (let y = 10; y <= 30; y++) {
    for (let x = 20; x <= 45; x++) wClr.setTile(x, y, T.GRASS);
  }
  wClr._generatingMap = false;
  wClr.recalculateRooms();
  wClr.civicMarks = 200;

  // 4 outdoor clearable targets
  wClr.setTile(24, 20, T.TORCH_POST);
  wClr.setTile(26, 20, T.STONE_BRAZIER);
  wClr.setTile(28, 20, T.MOOT_BENCH);
  wClr.setTile(30, 20, T.GRASS);
  const placedDec = wClr.placeSeasonalDecor('spring_bunting_post', 30, 20, null);
  assert(placedDec, 'Expected seasonal decor placed at (30,20)');

  // Protected player-placed prop (must NOT be clearable)
  const dice = wClr.placePlayerProp('dice_table', 34, 20, []);
  assert(dice, 'Expected player dice_table placed at (34,20)');

  // Protected core civic Moot Hall tile
  wClr.mootHall = { estateId: 99, x0: 38, y0: 18, w: 5, h: 5, doorX: 40, doorY: 22 };
  wClr.setTile(40, 20, T.TORCH_POST);

  wClr.paintZoneBrush(24, 20, 'clear', 1);
  wClr.paintZoneBrush(26, 20, 'clear', 1);
  wClr.paintZoneBrush(28, 20, 'clear', 1);
  wClr.paintZoneBrush(30, 20, 'clear', 1);
  wClr.paintZoneBrush(34, 20, 'clear', 1);
  wClr.paintZoneBrush(40, 20, 'clear', 1);

  const worker = new Sim.NPC(1, 'Tove', 24, 21, { traits: ['salvager'] });
  worker.inventory.wood = 0;
  worker.inventory.stone = 0;
  assert.strictEqual(wClr.isClearableTargetTile(24, 20, [worker]), true, 'Outdoor Torch Post must be clearable');
  assert.strictEqual(wClr.isClearableTargetTile(26, 20, [worker]), true, 'Outdoor Stone Brazier must be clearable');
  assert.strictEqual(wClr.isClearableTargetTile(28, 20, [worker]), true, 'Stray outdoor bench must be clearable');
  assert.strictEqual(wClr.isClearableTargetTile(30, 20, [worker]), true, 'Seasonal decor tile must be clearable');
  assert.strictEqual(wClr.isClearableTargetTile(34, 20, [worker]), false, 'Player-placed dice_table must stay protected');
  assert.strictEqual(wClr.isClearableTargetTile(40, 20, [worker]), false, 'Prop inside core Moot Hall footprint must stay protected');

  for (const [tx, ty] of [[24, 20], [26, 20], [28, 20], [30, 20]]) {
    worker.x = tx; worker.y = ty + 1;
    assert(worker.stepClearMarkedTile(wClr, [worker]), `Worker should clear (${tx},${ty})`);
    assert.strictEqual(wClr.grid[ty][tx].type, T.GRASS, `(${tx},${ty}) must become T.GRASS`);
    assert.strictEqual(wClr.isMarkedForClear(tx, ty), false, `clearGrid at (${tx},${ty}) must auto-clear`);
    assert.strictEqual(wClr.canPlaceRoadTile(tx, ty), true, `(${tx},${ty}) must be road-placeable after clearing`);
    assert.strictEqual(wClr.pavePackedEarthAt(tx, ty, worker), true, `Mason/worker must be able to pave (${tx},${ty}) immediately`);
  }
  assert.strictEqual(wClr.seasonalDecorGrid[20 * wClr.w + 30], 0, 'seasonalDecorGrid must be cleared');
  assert.strictEqual(wClr.seasonalDecor.length, 0, 'seasonalDecor array must have no stale entry');
  assert(worker.inventory.wood >= 2, `Expected reclaimed wood from torch/bench, got ${worker.inventory.wood}`);
  assert(worker.inventory.stone >= 1, `Expected reclaimed stone from brazier, got ${worker.inventory.stone}`);
  console.log('PASS 10: Clear/Salvage removes torches, braziers, benches & seasonal decor, reclaims scrap & frees road path');
}

// 11. v2.8.3c: Drying Racks, Curing Fires, Granaries & Forges choose Craft (3) over Plaza (1) even 30+ tiles away
{
  const wUtil = Sim.withSeededRandom('zoning-util-283c', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  wUtil._generatingMap = true;
  for (let y = 4; y <= 34; y++) {
    for (let x = 6; x <= 104; x++) wUtil.setTile(x, y, T.GRASS);
  }
  wUtil._generatingMap = false;
  wUtil.recalculateRooms();
  wUtil.zoningOrdinanceActive = true;
  wUtil.day = 3;
  // Paint Plaza (1) around center/camp (x=24..50, y=10..26), Craft (3) far east (x=76..92, y=12..24)
  for (let y = 10; y <= 26; y++) {
    for (let x = 24; x <= 50; x++) wUtil.paintZoneBrush(x, y, 1, 1);
  }
  for (let y = 12; y <= 24; y++) {
    for (let x = 76; x <= 92; x++) wUtil.paintZoneBrush(x, y, 3, 1);
  }

  // (a) scoreFootprintForZone(..., 'craft') hard-rejects Plaza (1)
  const plazaCraftScore = wUtil.scoreFootprintForZone(30, 15, 3, 3, 'craft');
  assert.strictEqual(plazaCraftScore.restricted, true, 'Plaza (1) must be restricted for craft category');
  assert.strictEqual(plazaCraftScore.encroachedZone, 1, 'Expected encroachedZone=1 for Plaza');

  // Place a tempting lit campfire INSIDE Plaza (1) plus a cold drying rack & ASH inside Plaza
  wUtil.setTile(35, 18, T.CAMPFIRE);
  wUtil.grid[18][35].fuel = 180;
  wUtil.grid[18][35].temp = 360;
  wUtil.setTile(38, 18, T.DRYING_RACK);
  wUtil.grid[18][38].storage = { berries: 6, rations: 0, wood: 0, stone: 0, grain: 0, smokedMeat: 0, curedLeather: 0, rawMeat: 0, rawHide: 0, rawFish: 0, smokedFish: 0 };
  wUtil.grid[18][38].temp = 12;
  wUtil.setTile(39, 18, T.ASH);

  const worker = new Sim.NPC(1, 'Tove', 36, 18, { traits: ['stoic'] });
  worker.calling = 'Provisioner';
  worker.inventory.wood = 6;
  worker.inventory.stone = 6;
  worker.hunger = 95; worker.warmth = 95; worker.hp = 100;
  worker.memory.spoilAwareness = 0.8;
  wUtil._npcsRef = [worker];
  worker._npcs = [worker];

  // (b) T.ASH inside Plaza (1) must NOT be relit into a curing campfire
  worker.handleStorageAndPreservation(wUtil, () => {}, false);
  assert.strictEqual(wUtil.grid[18][39].type, T.ASH, 'T.ASH inside Plaza (1) must NOT be relit as a curing fire');

  // (c) New communal Curing Fire places inside Craft (3), NOT Plaza (1)
  worker.clearWorkErrand();
  worker._tendCuringCooldownUntil = 99999;
  worker._didStationaryWork = false;
  worker.action = '';
  worker.x = 36; worker.y = 19;
  // Walk worker through curing fire placement (or check errand/target coordinates)
  worker.handleStorageAndPreservation(wUtil, () => {}, false);
  const fireTargetX = worker._actLockX >= 0 ? worker._actLockX : worker._targetX;
  const fireTargetY = worker._actLockY >= 0 ? worker._actLockY : worker._targetY;
  assert(fireTargetX >= 0 && wUtil.getZoneAt(fireTargetX, fireTargetY) === 3,
    `Curing fire must target Craft (3), got (${fireTargetX},${fireTargetY}) zone=${fireTargetX >= 0 ? wUtil.getZoneAt(fireTargetX, fireTargetY) : 'none'}`);

  // (d) Drying Rack & Stone Granary place inside Craft (3), never inside Plaza (1)
  worker.clearWorkErrand();
  worker._targetX = -1; worker._targetY = -1;
  assert(worker.tryBuildStorageStructure(wUtil, { x: 35, y: 18 }, T.DRYING_RACK, 2, 'wood', 1, () => {}), 'Drying rack build should pick a Craft spot');
  assert.strictEqual(wUtil.getZoneAt(worker._errandSpotX, worker._errandSpotY), 3,
    `Drying Rack must choose Craft (3), got (${worker._errandSpotX},${worker._errandSpotY}) zone=${wUtil.getZoneAt(worker._errandSpotX, worker._errandSpotY)}`);

  worker.clearWorkErrand();
  assert(worker.tryBuildStorageStructure(wUtil, { x: 35, y: 18 }, T.STONE_GRANARY, 3, 'stone', 4, () => {}), 'Stone Granary build should pick a Craft spot');
  assert.strictEqual(wUtil.getZoneAt(worker._errandSpotX, worker._errandSpotY), 3,
    `Stone Granary must choose Craft (3), got (${worker._errandSpotX},${worker._errandSpotY}) zone=${wUtil.getZoneAt(worker._errandSpotX, worker._errandSpotY)}`);

  // (e) Outdoor forge yard (Bloomery/Anvil) chooses distant Craft (3) (> 24 tiles away!)
  const smithSpot = worker.findOutdoorForgeYardSpot(wUtil, 8);
  assert(smithSpot && wUtil.getZoneAt(smithSpot.x, smithSpot.y) === 3,
    `Outdoor forge yard must choose distant Craft (3), got ${smithSpot ? `(${smithSpot.x},${smithSpot.y}) z=${wUtil.getZoneAt(smithSpot.x, smithSpot.y)}` : 'null'}`);

  // (f) Without any Craft (3) painted, forge yard & Drying Rack fall back to Unzoned (0) — NEVER Plaza (1)!
  for (let y = 12; y <= 24; y++) {
    for (let x = 76; x <= 92; x++) wUtil.paintZoneBrush(x, y, 'erase', 1);
  }
  const unzForge = worker.findOutdoorForgeYardSpot(wUtil, 8);
  assert(unzForge && wUtil.getZoneAt(unzForge.x, unzForge.y) === 0,
    `Forge yard without Craft must pick Unzoned (0), never Plaza (1), got ${unzForge ? `(${unzForge.x},${unzForge.y}) z=${wUtil.getZoneAt(unzForge.x, unzForge.y)}` : 'null'}`);
  worker.clearWorkErrand();
  assert(worker.tryBuildStorageStructure(wUtil, { x: 35, y: 18 }, T.DRYING_RACK, 2, 'wood', 1, () => {}), 'Drying Rack without Craft should pick Unzoned');
  assert.strictEqual(wUtil.getZoneAt(worker._errandSpotX, worker._errandSpotY), 0,
    `Drying Rack without Craft must pick Unzoned (0), never Plaza (1), got zone=${wUtil.getZoneAt(worker._errandSpotX, worker._errandSpotY)}`);
  console.log('PASS 11: Drying Racks, Curing Fires, Granaries & Forges choose Craft (3) and hard-reject Plaza (1)');
}

// 12. v2.8.3c: Normal villagers (incl. Hunter Gerda with Traits: [] & high-aggression DNA) NEVER build in Craft (3)
{
  const wRes = Sim.withSeededRandom('zoning-no-craft-leak-283c', () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  wRes._generatingMap = true;
  for (let y = 4; y <= 34; y++) {
    for (let x = 4; x <= 106; x++) wRes.setTile(x, y, T.GRASS);
  }
  wRes._generatingMap = false;
  wRes.recalculateRooms();
  // Paint Craft (3) around the NPCs (x=28..56, y=10..26), Plaza (1) adjacent (x=57..70), Commons (4) west (x=10..27), leave Estates (2) / Unzoned (0) elsewhere
  for (let y = 8; y <= 28; y++) {
    for (let x = 10; x <= 27; x++) wRes.paintZoneBrush(x, y, 4, 1);
    for (let x = 28; x <= 56; x++) wRes.paintZoneBrush(x, y, 3, 1);
    for (let x = 57; x <= 70; x++) wRes.paintZoneBrush(x, y, 1, 1);
  }
  // Test both ordinance active AND advisory mode across 4 callings with Traits: []
  const cast = [
    { name: 'Gerda', calling: 'Hunter', aggr: 0.85, emp: 0.15 }, // DNA previously tripped isLandGreedyBuilder()!
    { name: 'Torin', calling: 'Mason', aggr: 0.72, emp: 0.25 },
    { name: 'Alden', calling: 'Watchman', aggr: 0.80, emp: 0.20 },
    { name: 'Mirella', calling: 'Healer', aggr: 0.60, emp: 0.30 }
  ];
  for (const ordActive of [true, false]) {
    wRes.zoningOrdinanceActive = ordActive;
    for (let trial = 0; trial < 5; trial++) {
      for (let i = 0; i < cast.length; i++) {
        const spec = cast[i];
        const npc = new Sim.NPC(100 + trial * 10 + i, spec.name, 42, 18, { traits: [], calling: spec.calling });
        npc.traits = [];
        npc.traitSet = {};
        npc.dna.aggression = spec.aggr;
        npc.dna.empathy = spec.emp;
        npc.homeRoomId = 0;
        npc.homeProject = null;
        wRes._npcsRef = [npc];
        npc.planHomeProject(wRes, [npc], { x: 42, y: 18 }, () => {});
        assert(npc.homeProject, `${spec.name} (${spec.calling}, ord=${ordActive}) must still find a valid residential plot`);
        const p = npc.homeProject;
        const zs = wRes.scoreFootprintForZone(p.x0, p.y0, p.w, p.h, 'residential');
        assert.strictEqual(zs.craft, 0, `${spec.name} (${spec.calling}, ord=${ordActive}) leaked into Craft (3) at (${p.x0},${p.y0})`);
        assert.strictEqual(zs.plaza, 0, `${spec.name} (${spec.calling}, ord=${ordActive}) leaked into Plaza (1) at (${p.x0},${p.y0})`);
        assert.strictEqual(zs.commons, 0, `${spec.name} (${spec.calling}, ord=${ordActive}) leaked into Commons (4) at (${p.x0},${p.y0})`);
      }
    }
  }
  console.log('PASS 12: Normal villagers (incl. Hunter Gerda Traits: [] w/ high-aggr DNA, Mason, Watchman, Healer) 0/40 Craft/Plaza/Commons leaks');
}

console.log('\nALL v2.8.3c DISTRICT ZONING TESTS PASSED (12/12)!');
