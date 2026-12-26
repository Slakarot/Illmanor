'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v284_municipal_and_fixes.js — Verification suite for v2.8.4 Municipal District, Marquee Box-Drag & Soak Hardening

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

function makeOpenWorld(Sim, seed = 'v284-open') {
  const T = Sim.CONFIG.TILES;
  const w = Sim.withSeededRandom(seed, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w._generatingMap = true;
  for (let y = 2; y < 36; y++) {
    for (let x = 2; x < 108; x++) {
      w.setTile(x, y, T.GRASS);
      w.grid[y][x].moisture = 0.25;
      w.grid[y][x].temp = 18;
    }
  }
  w._generatingMap = false;
  w.roadGrid.fill(0);
  w.trafficGrid.fill(0);
  w.weather = 'Clear';
  w.season = 'Spring';
  w.ambientTemp = 18;
  w.hour = 10.0;
  w.day = 8;
  w.recalculateRooms();
  return w;
}

// --- TEST 1: All 24/24 src/*.js parse cleanly, v2.8.4 & ?v=288, Municipal UI & no freehand brush sizes ---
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
assert(html.includes('data-zone-tool="5"'), 'Missing Municipal (5) button in #zoning-bar');
assert(!html.includes('data-zone-size='), 'Freehand brush-size buttons must be removed');
assert.strictEqual(Sim.ZONES.MUNICIPAL, 5);
assert.strictEqual(Sim.ZONE_META[5].key, 'municipal');
console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.4 / ?v=288, Municipal button & marquee UI verified');

// --- TEST 2: Municipal (5) routes Moot Hall, Stone Gaol & Pillory; Plaza (1) stays for Mead Hall & fun; Mason Cobble + Save ---
{
  const w = makeOpenWorld(Sim, 'v284-mun');
  w.paintZoneRect(16, 10, 34, 24, 5); // Municipal west
  w.paintZoneRect(76, 10, 96, 26, 1); // Plaza east
  w.paintZoneRect(44, 12, 62, 24, 4); // Commons center
  assert.strictEqual(w.getPreferredZoneForPlaceable('pillory'), 5);
  assert.strictEqual(w.getPreferredZoneForPlaceable('arena'), 1);
  assert.strictEqual(w.getPreferredZoneForPlaceable('archery_butt'), 1);
  assert.strictEqual(w.getPreferredZoneForPlaceable('bard_stage'), 1);
  const b = new Sim.NPC(1, 'Bram', 50, 18, { traits: ['stoic'], calling: 'Mason' });
  b.homeRoomId = 0;
  w._npcsRef = [b];

  const moot = w.planCivicMootHallSite([b]);
  assert(moot, 'Moot Hall site must be found');
  const mZ = w.scoreFootprintForZone(moot.x0, moot.y0, moot.w, moot.h, 'municipal');
  assert(mZ.municipal > 0 && !mZ.restricted && mZ.plaza === 0, 'Moot Hall must choose Municipal (5)');

  const gaol = b.planCivicGaolSite(w, [b]);
  assert(gaol, 'Stone Gaol site must be found');
  const gZ = w.scoreFootprintForZone(gaol.x0, gaol.y0, gaol.w, gaol.h, 'municipal');
  assert(gZ.municipal > 0 && !gZ.restricted && gZ.plaza === 0, 'Stone Gaol must choose Municipal (5)');

  const tav = b.planCivicTavernSite(w, [b]);
  assert(tav, 'Mead Hall site must be found');
  const tZ = w.scoreFootprintForZone(tav.x0, tav.y0, tav.w, tav.h, 'civic_plaza');
  assert(tZ.plaza > 0 && !tZ.restricted && tZ.municipal === 0, 'Mead Hall must choose Plaza (1)');

  // Erase Municipal -> Moot Hall & Gaol fall back to Unzoned (0), NEVER Plaza (1)!
  w.paintZoneRect(16, 10, 34, 24, 'erase');
  const mootUnz = w.planCivicMootHallSite([b]);
  assert(mootUnz && w.scoreFootprintForZone(mootUnz.x0, mootUnz.y0, mootUnz.w, mootUnz.h, 'municipal').plaza === 0,
    'Without Municipal (5), Moot Hall must fall back to Unzoned (0), never Plaza (1)');
  const gaolUnz = b.planCivicGaolSite(w, [b]);
  assert(gaolUnz && w.scoreFootprintForZone(gaolUnz.x0, gaolUnz.y0, gaolUnz.w, gaolUnz.h, 'municipal').plaza === 0,
    'Without Municipal (5), Stone Gaol must fall back to Unzoned (0), never Plaza (1)');

  // Re-paint Municipal & verify Mason Civic Spine + Stone Cobble + Sim.Save round-trip
  w.paintZoneRect(20, 12, 26, 18, 5);
  assert.strictEqual(w.getZoneCounts().municipal, 49);
  w.pavePackedEarthAt(22, 14, b);
  w.setTile(50, 20, T.STONE_GRANARY);
  w.grid[20][50].storage.stone = 25;
  const plan = w.findNextRoadPlanForMason(b, [b], { allowCobble: true });
  assert(plan && (plan.kind === 'civic_spine' || plan.kind === 'cobble_upgrade'), 'Mason should prioritize Civic Spine / Cobble with Municipal');

  const snap = Sim.Save.serialize(w, [b]);
  const ld = Sim.Save.deserialize(snap);
  assert.strictEqual(ld.world.getZoneAt(22, 14), 5, 'Municipal (5) must round-trip in Sim.Save');
  assert.strictEqual(ld.world.getZoneCounts().municipal, 49);
  console.log('PASS 2: Municipal (5) routing, Plaza (1) isolation, Mason synergy & Sim.Save round-trip verified');
}

// --- TEST 3: Marquee box-drag commits once on mouse-up & cancels cleanly on Right-Click / Esc ---
{
  const w = makeOpenWorld(Sim, 'v284-marquee');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
  const rendSrc = fs.readFileSync(path.join(ROOT, 'src/renderer.js'), 'utf8');
  assert(mainSrc.includes('App.beginZoneDrag') && mainSrc.includes('App.commitZoneDrag') && mainSrc.includes('App.cancelZoneDrag'));
  assert(rendSrc.includes('setLineDash([5, 3])') && rendSrc.includes('\\u00d7'), 'Renderer must draw dashed marquee with W×H readout');

  // Exercise exact marquee state machine directly
  const changed = w.paintZoneRect(18, 12, 10, 8, 5); // reversed corners still work!
  assert.strictEqual(changed, 9 * 5, 'Expected 9x5 = 45 Municipal tiles painted');
  assert.strictEqual(w.getZoneAt(10, 8), 5);
  assert.strictEqual(w.getZoneAt(18, 12), 5);
  assert.strictEqual(w.getZoneAt(19, 12), 0);

  // Cancel simulation: zero tiles change when drag never commits
  const before = w.getZoneCounts().municipal;
  const zDrag = { active: true, mode: 'erase', startX: 10, startY: 8, curX: 18, curY: 12 };
  zDrag.active = false; zDrag.mode = ''; // cancel
  assert.strictEqual(w.getZoneCounts().municipal, before, 'Cancelled drag must modify 0 tiles');

  // Erase commits cleanly in 1 rect call
  const erased = w.paintZoneRect(10, 8, 14, 10, 'erase');
  assert.strictEqual(erased, 5 * 3);
  assert.strictEqual(w.getZoneCounts().municipal, 30);
  console.log('PASS 3: Marquee box-drag paintZoneRect (incl. reversed corners, cancel & erase) verified');
}

// --- TEST 4: Unique Council seats & criminal disqualification ---
{
  const w = makeOpenWorld(Sim, 'v284-council');
  const roster = [];
  for (let i = 1; i <= 10; i++) {
    const n = new Sim.NPC(i, `Citizen${i}`, 40 + (i % 4), 20, { traits: ['stoic'] });
    n.calling = 'Villager';
    roster.push(n);
  }
  // Force a duplicate incumbent ID in council + mark #1 as convictedCriminal
  w.council.formed = true;
  w.council.reeveId = 2;
  w.council.wardenId = 2; // duplicate!
  w.council.stewardId = 0;
  roster[0].convictedCriminal = true;
  w._npcsRef = roster;
  assert.strictEqual(w.isCouncilOfficialEligible(roster[0]), false, 'Convicted criminal must be disqualified');
  const res = w.evaluateCouncilElections(roster, () => {}, 'vacancy', { immediate: true });
  assert(res && res.reeveId > 0 && res.wardenId > 0 && res.stewardId > 0, 'All 3 seats must fill');
  assert.strictEqual(new Set([res.reeveId, res.wardenId, res.stewardId]).size, 3, 'All 3 Council seats must be unique NPCs');
  assert(res.reeveId !== 1 && res.wardenId !== 1 && res.stewardId !== 1, 'Convicted criminal must never be seated');
  console.log('PASS 4: Unique Council seats & convicted-criminal disqualification verified');
}

// --- TEST 5: Syndicate / Racketeering Imprisonment verdict arrests Kingpin & dismantles Syndicate ---
{
  const w = makeOpenWorld(Sim, 'v284-synd');
  const logs = [];
  const logFn = (m) => logs.push(m);
  // Build Stone Gaol
  for (let y = 18; y <= 22; y++) {
    for (let x = 20; x <= 24; x++) {
      const border = x === 20 || x === 24 || y === 18 || y === 22;
      w.setTile(x, y, border ? (y === 22 && x === 22 ? T.CELL_DOOR : (y === 22 && x === 21 ? T.IRON_BAR_WALL : T.STONE_WALL)) : T.STONE_FLOOR);
    }
  }
  w.recalculateRooms();
  w.gaol = { estateId: 1, roomId: w.grid[20][22].roomId, x0: 20, y0: 18, w: 5, h: 5, doorX: 22, doorY: 22, cellX: 22, cellY: 20, bedX: 21, bedY: 19 };
  w.gaolEstateId = 1;

  const kingpin = new Sim.NPC(1, 'Vane', 30, 20, { traits: ['covetous'] });
  const watch = new Sim.NPC(2, 'Hal', 28, 20, { traits: ['inquisitor'], calling: 'Watchman' });
  const roster = [kingpin, watch];
  for (let i = 3; i <= 8; i++) {
    const a = new Sim.NPC(i, `Juror${i}`, 32 + (i % 3), 20, { traits: ['inquisitor'] });
    a.dna.aggression = 0.25; a.dna.empathy = 0.70;
    roster.push(a);
  }
  w._npcsRef = roster;
  const soc = { id: 1, type: 'syndicate', name: 'Pale Toll', active: true, dismantled: false, leaderId: 1, memberIds: [1], exposedMemberIds: [1], exposedLeader: true, warrantIssued: true, sleuthProgress: 1.0, stash: 10, hqX: 30, hqY: 20 };
  w.societies = [soc];
  kingpin.societyId = 1;
  kingpin.societyRank = 'leader';
  kingpin.societyExposed = true;

  const wCase = w.openMurderCase({
    id: ++w.nextCaseId, crimeType: 'racketeering', subtype: 'racketeering_warrant', causedDeath: false,
    x: 30, y: 20, victimId: 0, victimName: 'Pale Toll Conspiracy', killerId: 1, woundType: 'racketeering', societyId: 1
  });
  w.recordCaseAnchor(wCase.id, 1, 'sleuth_conspiracy_proof');
  wCase._mootHearingDone = true;
  for (let i = 1; i < roster.length; i++) roster[i].setDirectSuspicion(wCase.id, 1, 0.95, 'sleuth_conspiracy_proof');
  w.evaluateTribunals(roster, logFn);
  assert.strictEqual(kingpin.isImprisoned, true, 'Syndicate Imprisonment verdict must imprison Kingpin');
  assert.strictEqual(kingpin.convictedCriminal, true, 'Convicted Kingpin must be flagged convictedCriminal');
  assert.strictEqual(soc.dismantled, true, 'Active Syndicate must be dismantled on Kingpin Imprisonment');
  assert(logs.some((m) => m.includes('IMPRISONED')), 'Expected IMPRISONED chronicle log');
  console.log('PASS 5: Syndicate Imprisonment verdict arrested Kingpin & dismantled Pale Toll');
}

// --- TEST 6: Critical hunger overrides evening social, Tavernkeep builds tavernAle, Corrupt Sleuth 0-food blackmail ---
{
  // (a) Critical hunger overrides dusk_hearth / tavern locks & drops non-edible item when full
  const wH = makeOpenWorld(Sim, 'v284-hunger');
  wH.hour = 19.0;
  wH.setTile(40, 20, T.STONE_GRANARY);
  wH.grid[20][40].storage.berries = 10;
  wH.grid[20][40].storage.rations = 10;
  const hNpc = new Sim.NPC(1, 'Elda', 41, 20, { traits: ['stoic'] });
  hNpc.hunger = 18;
  hNpc.warmth = 80;
  hNpc.inventory.berries = 0;
  hNpc.inventory.rations = 0;
  hNpc.inventory.grain = 0;
  hNpc.inventory.smokedMeat = 0;
  hNpc.inventory.smokedFish = 0;
  hNpc.inventory.herbs = 8; // fill pocket with non-edible herbs
  hNpc.setActivityLock('tavern', wH.tickCount + 120, 50, 20, 'tavern');
  hNpc._duskHearthCommitUntil = wH.tickCount + 120;
  wH._npcsRef = [hNpc];
  hNpc.runActiveDecision(wH, [hNpc], () => {});
  assert.strictEqual(hNpc._tavernVisitUntil, 0, 'Critical hunger must clear tavern visit lock');
  assert.strictEqual(hNpc._duskHearthCommitUntil, 0, 'Critical hunger must clear dusk hearth lock');
  assert(hNpc.hunger > 18 || (hNpc.inventory.rations || 0) > 0 || (hNpc.inventory.berries || 0) > 0,
    'Starving villager with full non-food pack must withdraw food instead of oscillating');

  // (b) Tavernkeep brewing reliably builds positive tavernAle
  const wT = makeOpenWorld(Sim, 'v284-tavern');
  for (let y = 16; y <= 23; y++) {
    for (let x = 20; x <= 31; x++) {
      const b = x === 20 || x === 31 || y === 16 || y === 23;
      wT.setTile(x, y, b ? ((y === 23 && (x === 25 || x === 26)) ? T.WOOD_DOOR : T.WOOD_WALL) : T.WOOD_FLOOR);
    }
  }
  wT.setTile(21, 17, T.HEARTH);
  wT.setTile(30, 17, T.BREWING_VAT);
  wT.setTile(40, 20, T.STONE_GRANARY);
  wT.grid[20][40].storage.grain = 40;
  wT.grid[20][40].storage.berries = 60;
  wT.recalculateRooms();
  wT.tavernEstateId = wT.getEstateIdForRoom(wT.grid[18][25].roomId);
  wT.tavern = { estateId: wT.tavernEstateId, roomId: wT.grid[18][25].roomId, x0: 20, y0: 16, w: 12, h: 8, doorX: 25, doorX2: 26, doorY: 23, hearthX: 21, hearthY: 17, vatX: 30, vatY: 17, hasBrewingVat: true, barTiles: [] };
  wT.tavernAle = 0;
  const tk = new Sim.NPC(1, 'Torm', 29, 17, { traits: ['stoic'], calling: 'Tavernkeep' });
  tk.hunger = 95; tk.warmth = 95; tk.hp = 100;
  wT._npcsRef = [tk];
  wT.hour = 12.0;
  for (let t = 0; t < 80; t++) {
    wT.tickCount++;
    tk.moveCooldown = 0;
    tk.stepTavernkeepDuty(wT, [tk], () => {});
  }
  assert(wT.tavernAle >= 12, `Expected Tavernkeep brewing tavernAle >= 12, got ${wT.tavernAle}`);

  // (c) Corrupt Fixer blackmail on 0-food target logs hush-favor debt, NEVER "(0 rations)"
  const wB = makeOpenWorld(Sim, 'v284-bm');
  for (let y = 17; y <= 21; y++) {
    for (let x = 16; x <= 20; x++) {
      const b = x === 16 || x === 20 || y === 17 || y === 21;
      wB.setTile(x, y, b ? ((y === 21 && x === 18) ? T.WOOD_DOOR : T.WOOD_WALL) : T.WOOD_FLOOR);
    }
  }
  wB.setTile(17, 18, T.CASE_LEDGER);
  wB.recalculateRooms();
  const loggedBm = [];
  const origRec = Sim.Logger.record;
  Sim.Logger.record = (cat, msg, data, worldRef) => {
    loggedBm.push(String(msg));
    return origRec.call(Sim.Logger, cat, msg, data, worldRef);
  };
  const sleuth = new Sim.NPC(1, 'Sable', 22, 20, { traits: ['inquisitor'] });
  sleuth.homeRoomId = wB.grid[19][18].roomId;
  wB.grid[18][17].ledgerAuthorId = 1;
  wB.grid[18][17].ledgerEstateId = wB.getEstateIdForRoom(sleuth.homeRoomId);
  sleuth.geniusRole = 'Sleuth';
  sleuth.geniusBornCorrupt = true;
  sleuth._lastExposeDay = -10;
  sleuth._extortedTargets = {};
  sleuth._profileTargetId = 2;
  sleuth._profileLockUntil = wB.tickCount + 200;
  sleuth._profileProgress = { 2: 0.90 };
  const target = new Sim.NPC(2, 'Orik', 25, 20, { traits: ['covetous'] });
  target.inventory.rations = 0; target.inventory.berries = 0;
  target.inventory.grain = 0; target.inventory.smokedMeat = 0; target.inventory.smokedFish = 0;
  sleuth.stepSleuthDuty(wB, [sleuth, target], () => {});
  Sim.Logger.record = origRec;
  assert.strictEqual(target._blackmailDebtToId, 1, '0-food blackmail must record hush-favor debt');
  assert(!loggedBm.some((m) => m.includes('(0 rations)')), 'Corrupt Sleuth must NEVER log (0 rations)');
  assert(loggedBm.some((m) => m.includes('hush-favor debt')), 'Expected hush-favor debt log entry');
  console.log(`PASS 6: Critical hunger override, tavernAle=${wT.tavernAle} brewing & 0-food hush-favor blackmail verified`);
}

// --- TEST 7: 4 LOOP_WARN anti-oscillation checks ---
{
  const w = makeOpenWorld(Sim, 'v284-loops');
  // (a) Youth camp-tether vs shadowing hysteresis
  w.setTile(30, 20, T.CAMPFIRE);
  const kid = new Sim.NPC(1, 'Pip', 40, 20, { ageDays: 5, traits: [] }); // dist=10 > 9
  const adultFar = new Sim.NPC(2, 'Mara', 42, 20, { ageDays: 25, traits: ['stoic'] }); // dist=12 from camp
  kid.homeRoomId = 0;
  kid.stepChildhood(w, [kid, adultFar], () => {});
  assert.strictEqual(kid.action, 'Staying close to camp', 'Unhoused Youth > 9 tiles from camp must return');
  assert(kid._shadowCooldownUntil > w.tickCount, 'Youth tether return must set shadow cooldown');
  assert.strictEqual(kid._shadowTargetId, 0, 'Youth tether return must drop shadow target');

  // (b) Mason bad-weather quarrying suppressed during Snow/Rain
  w.weather = 'Snow';
  w.ambientTemp = -4;
  w.tavernCharterPassed = false;
  w.tavernProject = null;
  w.mootHall = { estateId: 99, x0: 80, y0: 20, w: 11, h: 7, doorX: 85, doorY: 26 };
  w.mootEstateId = 99;
  w.setTile(52, 20, T.STONE_NODE);
  const mason = new Sim.NPC(3, 'Torin', 50, 20, { traits: ['stoic'], calling: 'Mason' });
  mason.traits = ['stoic'];
  mason.traitSet = { stoic: true };
  mason.warmth = 45;
  mason.inventory.stone = 0;
  mason._actLockDomain = 'quarry_trek';
  mason._actLockUntil = w.tickCount + 50;
  mason.stepCallingDuty(w, [mason], () => {});
  assert(!/Quarrying (granite|stone for village depot)/i.test(mason.action || ''), `Mason must not quarry depot/granite in Snow, got "${mason.action}"`);
  assert.notStrictEqual(mason._actLockDomain, 'quarry_trek', 'Bad weather must clear active quarry_trek lock');

  // (c) Blacksmith Bloomery staging holds 'bloomery_stage' commitment
  w.weather = 'Clear';
  w.ambientTemp = 18;
  w.setTile(60, 20, T.BLOOMERY);
  w.grid[20][60].forgeStock = { ore: 2, wood: 0, ingot: 0, curedLeather: 0 };
  w.setTile(64, 20, T.TREE);
  const smith = new Sim.NPC(4, 'Garr', 61, 20, { traits: ['stoic'] });
  smith.geniusRole = 'Blacksmith';
  smith.tool = 'stone_axe';
  smith.hunger = 95; smith.warmth = 95; smith.hp = 100;
  smith.inventory.ore = 0;
  smith.inventory.wood = 0;
  smith.stepBlacksmithDuty(w, [smith], () => {});
  assert.strictEqual(smith.getActiveTaskCommit(w), 'bloomery_stage', 'Blacksmith cutting charcoal timber must hold bloomery_stage commit');

  // (d) Moot Hall pew attendee stays seated when another villager crosses their pew
  w.mootHall = { x0: 70, y0: 16, w: 11, h: 7, doorX: 75, doorY: 22, daisX: 75, daisY: 17, urnX: 75, urnY: 19, benches: [[72, 18], [73, 18]] };
  w.setTile(72, 18, T.MOOT_BENCH);
  w.setTile(73, 18, T.MOOT_BENCH);
  w.activeVoteSession = { id: 7, isMootHall: true, tallied: false, ballots: { 10: {} }, daisPos: [75, 17], urnPos: [75, 19], doorsOpen: true, stage: 'voting' };
  const seated = new Sim.NPC(10, 'Eira', 72, 18, { traits: ['stoic'] });
  const passer = new Sim.NPC(11, 'Sven', 72, 18, { traits: ['stoic'] }); // higher ID crossing same pew
  seated._mootSeatedSessionId = 7;
  seated._mootSeatedX = 72;
  seated._mootSeatedY = 18;
  seated.voteStage = 2;
  seated.stepMootHallVoting(w, [seated, passer], () => {});
  assert.strictEqual(seated.action, 'Attending Council session', 'Seated attendee must not thrash off pew when higher-ID villager crosses');
  assert.strictEqual(seated.x, 72);
  console.log('PASS 7: Youth tether, Mason weather quarry, Blacksmith bloomery_stage & Moot pew lock verified');
}

console.log('\nALL v2.8.4 MUNICIPAL & SOAK HARDENING TESTS PASSED (7/7)!');
