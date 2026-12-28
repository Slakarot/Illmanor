#!/usr/bin/env node
'use strict';

// v2.8.16 Verification Suite: Crime/Society Bugfixes, Hearth-vs-Dice Loop Fix & Alchemist Desk Priority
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
    lineWidth: 1,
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
  readyState: 'complete',
  body: { classList: { contains: () => false } },
  getElementById: () => null,
  querySelector: () => null,
  createElement: () => ({ width: 256, height: 144, getContext: () => makeMockCtx() }),
  addEventListener: () => {}
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

// 1. Parse check all src/*.js files
const allSrc = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
for (let i = 0; i < allSrc.length; i++) {
  const f = allSrc[i];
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
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.16', 'BUILD_VERSION must be v2.8.16');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(indexHtml.includes('<title>Illmanor — v2.8.16</title>'), 'index.html title must be v2.8.16');
const v305Matches = indexHtml.match(/\?v=305/g) || [];
assert.strictEqual(v305Matches.length, 26, `Expected 26x ?v=305 in index.html, got ${v305Matches.length}`);
console.log('[PASS] 2. Version v2.8.16 & 26x ?v=305 verified');

function makeFlatWorld() {
  const w = new Sim.World();
  w.w = 64;
  w.h = 48;
  const total = w.w * w.h;
  w.grid = [];
  for (let y = 0; y < w.h; y++) {
    const row = [];
    for (let x = 0; x < w.w; x++) row.push(w.createTile(T.GRASS));
    w.grid.push(row);
  }
  w.roomGrid = new Int16Array(total);
  w.structureEstateGrid = new Int16Array(total);
  w.ruinEstateGrid = new Int16Array(total);
  w.lotEstateGrid = new Int16Array(total);
  w.lotContestedGrid = new Uint8Array(total);
  w.cemeteryGrid = new Uint8Array(total);
  w.zoneGrid = new Uint8Array(total);
  w.clearGrid = new Uint8Array(total);
  w.roadGrid = new Uint8Array(total);
  w.trafficGrid = new Uint16Array(total);
  w.lightGrid = new Uint8Array(total);
  w.porchLanternGrid = new Uint8Array(total);
  w.tickCount = 1200;
  w.day = 15;
  w.hour = 14.0;
  w.societies = [];
  w.activeCases = [];
  w.rooms = [];
  w.estates = [];
  w.estateHistory = {};
  return w;
}

// 3. Syndicate leader_lost dismantle & dead-NPC warrant guard
{
  const w = makeFlatWorld();
  const kp = new Sim.NPC(1, 'Kingpin Voss', 20, 20, { ageDays: 32 });
  const mem = new Sim.NPC(2, 'Lackey Ned', 21, 20, { ageDays: 25 });
  const sleuth = new Sim.NPC(3, 'Sleuth Vera', 22, 20, { ageDays: 28 });
  const soc = {
    id: 1, type: 'syndicate', name: 'Ashen Coin', active: true, dismantled: false,
    leaderId: kp.id, memberIds: [kp.id, mem.id], exposedMemberIds: [],
    hqX: 25, hqY: 25, stash: 6, extortions: 2, sleuthProgress: 1.0,
    exposedLeader: false, warrantIssued: false
  };
  w.societies.push(soc);
  kp.societyId = 1; kp.societyType = 'syndicate'; kp.societyRank = 'leader';
  mem.societyId = 1; mem.societyType = 'syndicate'; mem.societyRank = 'member';
  w.setTile(25, 25, T.DEAD_DROP);

  // Kill Kingpin via handleSocietyMemberLoss
  kp.alive = false;
  w.handleSocietyMemberLoss(kp, [kp, mem, sleuth], () => {});
  assert.strictEqual(soc.dismantled, true, 'Syndicate must dismantle on Kingpin death');
  assert.strictEqual(soc.active, false, 'Dismantled syndicate must be inactive');
  assert.strictEqual(soc.leaderId, 0, 'Dismantled syndicate leaderId must be cleared');
  assert.strictEqual(mem.societyId, 0, 'Member societyId must be cleared on collapse');

  // Dead-NPC warrant guard in unmaskSocietyRingleader
  const soc2 = {
    id: 2, type: 'syndicate', name: 'Briar Ring', active: true, dismantled: false,
    leaderId: kp.id, memberIds: [kp.id, mem.id], exposedMemberIds: [],
    hqX: 26, hqY: 26, stash: 0, extortions: 0, sleuthProgress: 1.0,
    exposedLeader: false, warrantIssued: false
  };
  w.societies.push(soc2);
  const casesBefore = w.activeCases.length;
  const issued = w.unmaskSocietyRingleader(soc2, sleuth, [kp, mem, sleuth], () => {});
  assert.strictEqual(issued, false, 'unmaskSocietyRingleader must NOT issue warrant for dead leader');
  assert.strictEqual(soc2.warrantIssued, false, 'warrantIssued must remain false for dead leader');
  assert.strictEqual(soc2.dismantled, true, 'Society with dead leader must dismantle inside unmaskSocietyRingleader');
  assert.strictEqual(w.activeCases.length, casesBefore, 'No warrant case may be opened for dead leader');

  // stepSocieties fallback dismantle if leader died without handleSocietyMemberLoss
  const soc3 = {
    id: 3, type: 'syndicate', name: 'Ghost Crew', active: true, dismantled: false,
    leaderId: kp.id, memberIds: [kp.id, mem.id], exposedMemberIds: [],
    hqX: 27, hqY: 27, stash: 0, extortions: 0
  };
  mem.societyId = 3; mem.societyType = 'syndicate';
  w.societies.push(soc3);
  w.stepSocieties([kp, mem, sleuth], () => {});
  assert.strictEqual(soc3.dismantled, true, 'stepSocieties must dismantle zombie syndicate with dead leader');
  console.log('[PASS] 3. Syndicate leader_lost dismantle (loss + stepSocieties) & dead-NPC warrant guard OK');
}

// 4. Omerta self-shielding exclusion (protectedId !== actor.id)
{
  const w = makeFlatWorld();
  const speaker = new Sim.NPC(1, 'Speaker Rex', 20, 20, { ageDays: 28 });
  const mate = new Sim.NPC(2, 'Mate Pip', 50, 20, { ageDays: 26 });
  const listener = new Sim.NPC(3, 'Listener Nia', 21, 21, { ageDays: 26 });
  const outsider = new Sim.NPC(4, 'Outsider Sol', 52, 20, { ageDays: 26 });
  speaker.societyId = 1; speaker.societyType = 'syndicate'; speaker.societyExposed = false;
  mate.societyId = 1; mate.societyType = 'syndicate'; mate.societyExposed = false;
  listener.societyId = 0; outsider.societyId = 0; outsider.calling = 'Drifter';

  const c = {
    id: 77, crimeType: 'murder', victimName: 'Tomas', killerId: speaker.id,
    topSuspectId: speaker.id, resolved: false, anchors: {}, softClues: {}, panicAccusers: {}
  };
  w.activeCases.push(c);
  speaker.suspicion[77] = { [outsider.id]: 0.50 };
  // Make listener heavily suspect the speaker (and NOT the mate)
  listener.suspicion[77] = { [speaker.id]: 0.70, [mate.id]: 0.05 };
  speaker._world = w;
  const origLogRec = Sim.Logger ? Sim.Logger.record : null;
  const captured = [];
  if (Sim.Logger) {
    Sim.Logger.record = (tag, msg, meta) => { if (tag === 'RUMOR') captured.push(meta); };
  }
  const spokeSelf = speaker.spreadMurderGossip(w, [speaker, mate, listener, outsider]);
  assert.strictEqual(listener.suspicion[77][speaker.id], 0.70, 'Speaker must NEVER lower suspicion on themselves via Omerta');
  assert.ok(captured.every((m) => m.protectedId !== speaker.id), 'Omerta protectedId must never equal actor.id');

  // Now make listener suspect `mate` — Omerta SHOULD shield `mate`
  speaker.setCd(Sim.CD.OMERTA_RUMOR, 0);
  listener.suspicion[77][mate.id] = 0.45;
  speaker.spreadMurderGossip(w, [speaker, mate, listener, outsider]);
  if (Sim.Logger && origLogRec) Sim.Logger.record = origLogRec;
  assert.ok(listener.suspicion[77][mate.id] < 0.45, 'Speaker should shield a different crewmate via Omerta');
  assert.ok(captured.some((m) => m.protectedId === mate.id && m.protectedId !== speaker.id), 'Omerta should record protectedId === mate.id');
  console.log('[PASS] 4. Omerta self-shielding fix verified (never shields speaker, still shields crewmate)');
}

// 5. Strict sleuth_forensic_anchor matching to accusedId
{
  const w = makeFlatWorld();
  const killerA = new Sim.NPC(1, 'Killer A', 20, 20, { ageDays: 28 });
  const innocentB = new Sim.NPC(2, 'Innocent B', 21, 20, { ageDays: 28 });
  const c = {
    id: 99, crimeType: 'murder', victimName: 'Owen', killerId: killerA.id,
    topSuspectId: innocentB.id, resolved: false, anchors: {}, softClues: {}, panicAccusers: {}
  };
  w.activeCases.push(c);

  // Anchor forensic proof on Killer A
  assert.strictEqual(w.recordCaseAnchor(99, killerA.id, 'sleuth_forensic_anchor'), true, 'First sleuth anchor on Killer A succeeds');
  assert.strictEqual(c.sleuthSuspectId, killerA.id, 'case.sleuthSuspectId must lock to Killer A');
  // Attempting to record sleuth_forensic_anchor on Innocent B must be rejected
  assert.strictEqual(w.recordCaseAnchor(99, innocentB.id, 'sleuth_forensic_anchor'), false, 'Cross-suspect sleuth anchor must be rejected');
  assert.ok(w.getCaseAnchors(99, killerA.id).includes('sleuth_forensic_anchor'), 'Killer A retains sleuth_forensic_anchor');
  assert.ok(!w.getCaseAnchors(99, innocentB.id).includes('sleuth_forensic_anchor'), 'Innocent B must NOT have sleuth_forensic_anchor');

  // Even if manually injected onto Innocent B's array, getCaseAnchors & hasCaseAnchor must filter it out!
  c.anchors[innocentB.id] = ['sleuth_forensic_anchor'];
  assert.strictEqual(w.hasCaseAnchor(99, innocentB.id), false, 'hasCaseAnchor must reject mismatched sleuth_forensic_anchor');
  assert.deepStrictEqual(w.getCaseAnchors(99, innocentB.id), [], 'getCaseAnchors must strip mismatched sleuth_forensic_anchor');
  console.log('[PASS] 5. Strict sleuth_forensic_anchor match verified (Killer A proof never leaks to Innocent B)');
}

// 6. build_hearth priority over dice_table (no ping-pong)
{
  const w = makeFlatWorld();
  const diceProp = { id: 1, kind: 'dice_table', x0: 15, y0: 15, w: 1, h: 1 };
  w.playerProps = [diceProp];
  w._diceTables = [{ x: 15, y: 15 }];
  w.getPlayerPropAt = (x, y) => (x === 15 && y === 15 ? diceProp : null);

  const npc = new Sim.NPC(1, 'Builder Tom', 14, 15, { ageDays: 26 });
  npc.fun = 40;
  npc.hunger = 80;
  npc.warmth = 80;
  npc.homeRoomId = 1;
  npc.commitWorkErrand(w, 'home_furnish', 90, 'build_hearth', 20, 20);
  npc.commitTaskHysteresis(w, 'build_hearth', 75, 'Heading home to build hearth');

  assert.strictEqual(npc.stepEntertainmentPropVisit(w, [npc], () => {}), false,
    'Dice table must NOT preempt an NPC committed to build_hearth');
  console.log('[PASS] 6. build_hearth suppresses dice_table preemption (no ping-pong)');
}

// 7. Alchemist Formulary Desk installation priority (Alembic + Shelf built, Desk missing)
{
  const w = makeFlatWorld();
  // Create a 4x4 indoor room for the Alchemist
  for (let y = 10; y <= 13; y++) {
    for (let x = 10; x <= 13; x++) {
      w.setTile(x, y, T.WOOD_FLOOR);
      w.grid[y][x].isIndoors = true;
      w.grid[y][x].roomId = 5;
      w.roomGrid[y * w.w + x] = 5;
      w.structureEstateGrid[y * w.w + x] = 1;
    }
  }
  w.rooms = [{ id: 5, minX: 10, maxX: 13, minY: 10, maxY: 13, estateId: 1 }];
  w.estates = [{ id: 1, roomIds: [5], ownerIds: [1], houseName: 'Alchemy Home' }];
  w.getEstateIdForRoom = (rid) => (rid === 5 ? 1 : 0);
  w.getEstateById = (eid) => (eid === 1 ? w.estates[0] : null);
  w.getRoomById = (rid) => (rid === 5 ? w.rooms[0] : null);

  const alch = new Sim.NPC(1, 'Alchemist Lyra', 12, 12, { ageDays: 29 });
  alch.geniusRole = 'Alchemist';
  alch.homeRoomId = 5;
  alch.hunger = 50;
  alch.warmth = 60;
  alch.inventory.stone = 2;
  alch.inventory.wood = 2;

  // Place Alembic & Apothecary Shelf (no Formulary Desk yet)
  w.setTile(10, 10, T.ALEMBIC);
  w.grid[10][10].alchemyOwnerId = alch.id;
  w.grid[10][10].alchemyEstateId = 1;
  w.setTile(13, 10, T.APOTHECARY_SHELF);
  w.grid[10][13].alchemyOwnerId = alch.id;
  w.grid[10][13].alchemyEstateId = 1;

  assert.strictEqual(alch.needsAlchemistFormularyDesk(w, [alch]), true,
    'Alchemist with Alembic + Shelf and missing Desk must return needsAlchemistFormularyDesk === true');

  // Verify dice table cannot preempt install_formulary_desk
  w._diceTables = [{ x: 12, y: 14 }];
  alch.commitTaskHysteresis(w, 'install_formulary_desk', 80, 'Installing Alchemy Formulary Desk');
  assert.strictEqual(alch.stepEntertainmentPropVisit(w, [alch], () => {}), false,
    'Dice table must NOT preempt install_formulary_desk');

  // Running stepAlchemistDuty installs or walks to install the Formulary Desk
  alch.stepAlchemistDuty(w, [alch], () => {});
  const deskFound = alch.findAlchemistStation(w, T.ALCHEMY_LEDGER, [alch]);
  assert.ok(deskFound || /Formulary Desk/i.test(alch.action || ''),
    `Expected Alchemist to install or head to Formulary Desk, got action="${alch.action}"`);
  console.log(`[PASS] 7. Alchemist Formulary Desk priority verified (action="${alch.action}", deskBuilt=${Boolean(deskFound)})`);
}

console.log('\nALL v2.8.16 CRIME & AI FIX TESTS PASSED (7/7)');
