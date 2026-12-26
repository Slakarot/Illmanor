'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// test/test_v284a_polish_fixes.js — Verification suite for v2.8.4a:
//   1. Bloodied Moot Hall doorway lockout (auto-scrub + active civic session exemptions)
//   2. Warmth hysteresis over Council voting (_warmthRetreatLock)
//   3. Late-game Alchemist workshop rebuild after collapse / relocation to compact Rm:4
//   4. Conspiracy wording branched away from hardcoded "murder" (racketeering & dark_cult)
//   5. Sim.Save round-trip & legacy fallback for _warmthRetreatLock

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
    atob: (s) => Buffer.from(s, 'binary').toString('binary'),
    performance: { now: () => Date.now() },
    setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  };
  ctx.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
  ctx.atob = (s) => Buffer.from(s, 'binary').toString('base64'); // overridden below
  ctx.atob = (s) => Buffer.from(s, 'base64').toString('binary');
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

function makeOpenWorld(Sim, seed = 'v284a-open') {
  const T = Sim.CONFIG.TILES;
  const w = Sim.withSeededRandom(seed, () => new Sim.World(null, { mapArchetype: 'classic_valley' }));
  w._generatingMap = true;
  for (let y = 2; y < 38; y++) {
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

function buildEnclosedRoom(w, T, x0, y0, tw, th, wallType, doorX, doorY, withHearth = true) {
  for (let y = y0; y < y0 + th; y++) {
    for (let x = x0; x < x0 + tw; x++) {
      const edge = x === x0 || x === x0 + tw - 1 || y === y0 || y === y0 + th - 1;
      if (x === doorX && y === doorY) w.setTile(x, y, T.WOOD_DOOR);
      else if (edge) w.setTile(x, y, wallType);
      else w.setTile(x, y, T.WOOD_FLOOR);
    }
  }
  if (withHearth) {
    w.setTile(x0 + 1, y0 + 1, T.HEARTH);
    w.grid[y0 + 1][x0 + 1].fuel = 200;
    w.grid[y0 + 1][x0 + 1].temp = 240;
  }
  w.recalculateRooms();
  return w.grid[y0 + 1][x0 + Math.floor(tw / 2)].roomId;
}

function buildMockMootHall(w, T, x0 = 20, y0 = 10) {
  const tw = 11, th = 7;
  const doorX = x0 + 5, doorY = y0 + th - 1;
  for (let y = y0; y < y0 + th; y++) {
    for (let x = x0; x < x0 + tw; x++) {
      const edge = x === x0 || x === x0 + tw - 1 || y === y0 || y === y0 + th - 1;
      if (x === doorX && y === doorY) w.setTile(x, y, T.WOOD_DOOR);
      else if (edge) w.setTile(x, y, T.STONE_WALL);
      else w.setTile(x, y, T.WOOD_FLOOR);
    }
  }
  const daisX = x0 + 5, daisY = y0 + 1;
  const urnX = x0 + 5, urnY = y0 + 2;
  w.setTile(urnX, urnY, T.BALLOT_URN);
  w.setTile(x0 + 3, y0 + 4, T.MOOT_BENCH);
  w.setTile(x0 + 7, y0 + 4, T.MOOT_BENCH);
  w.recalculateRooms();
  const rmId = w.grid[urnY][urnX].roomId;
  const est = w.getEstateByRoomId(rmId);
  est.isMootHall = true;
  w.mootEstateId = est.id;
  w.mootHall = {
    estateId: est.id,
    roomId: rmId,
    daisX, daisY,
    urnX, urnY,
    doorX, doorY,
    benches: [[x0 + 3, y0 + 4], [x0 + 7, y0 + 4]]
  };
  return w.mootHall;
}

// --- TEST 1: Parse all 24/24 src/*.js & verify v2.8.4a / ?v=288 ---
{
  const ctx = createSimContext();
  for (let i = SRC_ORDER.length - 3; i < SRC_ORDER.length; i++) {
    const code = fs.readFileSync(path.join(ROOT, SRC_ORDER[i]), 'utf8');
    new vm.Script(code, { filename: SRC_ORDER[i] });
  }
  const Sim = ctx.Sim;
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.4a');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(html.includes('<title>Illmanor — v2.8.4a</title>'));
  assert(html.includes('style.css?v=288'));
  for (const rel of SRC_ORDER) assert(html.includes(`${rel}?v=288`), `Missing ${rel}?v=288`);
  console.log('PASS 1: All 24/24 src/*.js parse cleanly, v2.8.4a & ?v=288 verified');
}

// --- TEST 2: Bloodied Moot Hall doorway auto-scrub + mid-session exemption ---
{
  const ctx = createSimContext();
  const Sim = ctx.Sim;
  const T = Sim.CONFIG.TILES;
  const w = makeOpenWorld(Sim, 'v284a-moot-blood');
  const mh = buildMockMootHall(w, T, 20, 10);

  const v1 = new Sim.NPC(1, 'Alden', mh.doorX, mh.doorY - 1, { ageDays: 28, traits: ['stoic'] });
  const v2 = new Sim.NPC(2, 'Bryn', mh.doorX, mh.doorY + 1, { ageDays: 26, traits: ['stoic'] });
  const v3 = new Sim.NPC(3, 'Cora', mh.urnX - 1, mh.urnY, { ageDays: 30, traits: ['stoic'] });
  const npcs = [v1, v2, v3];
  w._npcsRef = npcs;
  w.council.formed = true;
  w.council.reeveId = v3.id;

  // Drop a violent bloodstain 1 tile inside the Moot Hall doorway BEFORE session opens
  const cs1 = { id: 101, caseId: 101, victimName: 'Outlaw', x: mh.doorX, y: mh.doorY - 1, bloodLevel: 1.0, scrubbed: false, bodyRemoved: true, custodyStage: 'buried', isNaturalCorpse: false, woundType: 'slash' };
  const csDoor = { id: 102, caseId: 102, victimName: 'Raider', x: mh.doorX, y: mh.doorY, bloodLevel: 0.9, scrubbed: false, bodyRemoved: true, custodyStage: 'buried', isNaturalCorpse: false, woundType: 'slash' };
  w.crimeScenes.push(cs1, csDoor);
  w.grid[cs1.y][cs1.x].crimeScene = cs1;
  w.grid[csDoor.y][csDoor.x].crimeScene = csDoor;
  assert.strictEqual(w.roomHasBloodiedCorpse(mh.roomId), true, 'Precondition: Moot Hall room starts bloodied');

  const sess = w.openVoteSession({ kind: 'election', title: 'Council By-Election' }, npcs, () => {});
  assert(sess && sess.isMootHall, 'Expected Moot Hall vote session');
  assert.strictEqual(cs1.scrubbed, true, 'Opening Council vote must scrub interior Moot Hall bloodstain');
  assert.strictEqual(cs1.bloodLevel, 0);
  assert.strictEqual(csDoor.scrubbed, true, 'Opening Council vote must scrub doorway Moot Hall bloodstain');
  assert.strictEqual(w.roomHasBloodiedCorpse(mh.roomId), false, 'Moot Hall must be clean on session open');

  // Now simulate a fresh violent crime scene dropped INSIDE Moot Hall mid-session
  const csMid = { id: 103, caseId: 103, victimName: 'MidExec', x: mh.doorX, y: mh.doorY - 1, bloodLevel: 1.0, scrubbed: false, bodyRemoved: false, custodyStage: 'scene_secured', isNaturalCorpse: false, woundType: 'slash', discovered: true };
  w.crimeScenes.push(csMid);
  w.grid[csMid.y][csMid.x].crimeScene = csMid;
  // Reset v1's voteSessionId to verify even voters without stamped sessionId are exempt!
  v1.voteSessionId = 0;
  v1.voteStage = 0;
  v1._actLockDomain = 'blood_shelter';
  v1._actLockUntil = w.tickCount + 90;
  assert.strictEqual(v1.isRoomBloodiedForMe(w, mh.roomId), false, 'Active Council voter must be exempt from bloodied Moot Hall');
  assert.strictEqual(v1.handleIndoorCorpseHorror(w, npcs, () => {}), false, 'handleIndoorCorpseHorror must be suppressed during active Moot session');
  assert.strictEqual(v1.seekAlternateShelterFromCorpse(w, npcs, () => {}, false), false, 'seekAlternateShelterFromCorpse must be suppressed during active Moot session');

  sess.doorsOpen = true;
  v1.x = mh.urnX; v1.y = mh.urnY;
  v2.x = mh.urnX; v2.y = mh.urnY;
  let sawBloodShelterAction = false;
  for (let t = 0; t < 25; t++) {
    w.tickCount++;
    v1.stepMootHallVoting(w, npcs, () => {});
    v2.stepMootHallVoting(w, npcs, () => {});
    if ((v1.action || '').includes('bloodied') || (v2.action || '').includes('bloodied')) sawBloodShelterAction = true;
  }
  assert.strictEqual(sawBloodShelterAction, false, 'Voters must never oscillate into bloodied-room shelter action');
  assert(sess.ballotCount >= 2, `Expected voters to cast ballots despite mid-session blood, got ${sess.ballotCount}`);

  // Also verify Tribunal hearing sets inMootHall: true and auto-scrubs Moot Hall blood
  w.activeVoteSession = null;
  const csTrib = { id: 104, caseId: 104, victimName: 'TribBlood', x: mh.doorX, y: mh.doorY - 1, bloodLevel: 1.0, scrubbed: false, bodyRemoved: true, custodyStage: 'buried', isNaturalCorpse: false, woundType: 'slash' };
  w.crimeScenes.push(csTrib);
  w.grid[csTrib.y][csTrib.x].crimeScene = csTrib;
  w.activeCases.push({ id: 201, crimeType: 'murder', victimId: 99, victimName: 'Victim', killerId: v2.id, x: 25, y: 25, resolved: false, createdTick: 1, investigatedBy: { [v1.id]: true }, anchors: Object.create(null), softClues: Object.create(null), coronerVerdict: 'homicide', custodyStage: 'buried' });
  const v4 = new Sim.NPC(4, 'Dael', mh.urnX + 1, mh.urnY, { ageDays: 29, traits: ['stoic'] });
  const v5 = new Sim.NPC(5, 'Ebbe', mh.urnX, mh.urnY + 1, { ageDays: 27, traits: ['stoic'] });
  npcs.push(v4, v5);
  for (const vn of npcs) { vn._world = w; vn._npcs = npcs; }
  w.recordCaseAnchor(201, v2.id, 'eyewitness');
  v1.addSuspicion(201, v2.id, 0.9, 'eyewitness');
  v3.addSuspicion(201, v2.id, 0.9, 'eyewitness');
  v4.addSuspicion(201, v2.id, 0.9, 'eyewitness');
  v5.addSuspicion(201, v2.id, 0.9, 'eyewitness');
  w.evaluateTribunals(npcs, () => {});
  assert(w.activeTribunalHearing && w.activeTribunalHearing.inMootHall === true, 'activeTribunalHearing must set inMootHall: true');
  assert.strictEqual(csTrib.scrubbed, true, 'Opening Tribunal hearing must auto-scrub Moot Hall bloodstains');
  console.log('PASS 2: Moot Hall auto-scrub & Council/Tribunal bloodied-room exemptions verified');
}

// --- TEST 3: Warmth hysteresis holds "Retreating home for warmth" until warmth >= 55 ---
{
  const ctx = createSimContext();
  const Sim = ctx.Sim;
  const T = Sim.CONFIG.TILES;
  const w = makeOpenWorld(Sim, 'v284a-warmth-hyst');
  const mh = buildMockMootHall(w, T, 20, 10);
  const homeRm = buildEnclosedRoom(w, T, 36, 12, 5, 5, T.WOOD_WALL, 38, 16, true);
  w.weather = 'Clear';
  w.season = 'Winter';
  w.ambientTemp = -15.8;

  const npc = new Sim.NPC(1, 'Eira', 31, 14, { ageDays: 28, traits: ['stoic'] });
  npc.homeRoomId = homeRm;
  npc.houseX = 38;
  npc.houseY = 14;
  npc.hunger = 85;
  npc.warmth = 24;
  const npcs = [npc];
  w._npcsRef = npcs;

  const sess = w.openVoteSession({ kind: 'election', title: 'Winter By-Election' }, npcs, () => {});
  sess.doorsOpen = true;

  // Trigger "Retreating home for warmth" via stepIndoorHomeLife
  const movedHome = npc.stepIndoorHomeLife(w, npcs, () => {});
  assert.strictEqual(movedHome, true);
  assert.strictEqual(npc.action, 'Retreating home for warmth');
  assert.strictEqual(npc._warmthRetreatLock, true, 'Cold retreat home must stamp _warmthRetreatLock');

  // Across warmth 24 -> 40 -> 54, stepMootHallVoting MUST stay suppressed (no Moot <-> Home ping-pong!)
  for (const wv of [24, 30, 40, 50, 54]) {
    npc.warmth = wv;
    assert.strictEqual(npc.stepMootHallVoting(w, npcs, () => {}), false, `Must not hijack back to Moot Hall at warmth=${wv}`);
    assert.strictEqual(npc._warmthRetreatLock, true, `Lock must hold at warmth=${wv}`);
  }
  // At warmth >= 55, lock releases and voting resumes cleanly
  npc.warmth = 56;
  const resumed = npc.stepMootHallVoting(w, npcs, () => {});
  assert.strictEqual(resumed, true, 'Must re-acquire Council vote once warmth >= 55');
  assert.strictEqual(npc._warmthRetreatLock, false, 'Lock must clear once warmth >= 55');
  assert(npc.action.includes('Council vote') || npc.action.includes('Moot Hall'), `Expected Council vote action, got: ${npc.action}`);
  console.log('PASS 3: Warmth hysteresis holds home retreat across warmth 24..54 & resumes voting at >= 55');
}

// --- TEST 4: Late-game Alchemist workshop rebuild after collapse & relocation to compact Rm:4 ---
{
  const ctx = createSimContext();
  const Sim = ctx.Sim;
  const T = Sim.CONFIG.TILES;
  const w = makeOpenWorld(Sim, 'v284a-alch-rebuild');
  w.day = 54;
  w.tickCount = 45000;

  // Old workshop estate #1 (intact copy left behind to prove cross-estate bestUnowned never masks rebuild!)
  const rmOld = buildEnclosedRoom(w, T, 10, 10, 6, 5, T.WOOD_WALL, 12, 14, true);
  // New compact late-game relocated room (5x5 -> 3x3 interior floor)
  const rmNew = buildEnclosedRoom(w, T, 22, 10, 5, 5, T.WOOD_WALL, 24, 14, true);
  const estOld = w.getEstateByRoomId(rmOld);
  const estNew = w.getEstateByRoomId(rmNew);
  assert(estOld && estNew && estOld.id !== estNew.id);

  const alch = new Sim.NPC(1, 'Salome', 24, 12, { ageDays: 38, traits: ['stoic'] });
  alch.geniusRole = 'Alchemist';
  alch.calling = 'Healer';
  alch.homeRoomId = rmOld;
  alch.houseX = 12;
  alch.houseY = 12;
  alch.hunger = 85;
  alch.warmth = 85;
  const npcs = [alch];
  w._npcsRef = npcs;

  // Stamp old stations owned by Salome (including builderId!)
  w.setTile(13, 11, T.ALEMBIC, null, alch);
  w.grid[11][13].alchemyOwnerId = alch.id;
  w.setTile(14, 11, T.APOTHECARY_SHELF, null, alch);
  w.grid[11][14].alchemyOwnerId = alch.id;
  w.grid[11][14].apothecary.ownerId = alch.id;
  w.setTile(13, 12, T.ALCHEMY_LEDGER, null, alch);
  w.grid[12][13].alchemyOwnerId = alch.id;
  w.grid[12][13].ledgerAuthorId = alch.id;
  alch.setCd(Sim.CD.PROP_RELOCATE, w.tickCount + 2000);

  // Also test an unenclosed ruin station clears builderId (breach cardinal wall tile, not diagonal corner)
  w.setTile(13, 10, T.DIRT);
  w.recalculateRooms();
  assert.strictEqual(w.grid[11][13].isIndoors, false, 'Precondition: breached room must be unenclosed');
  assert.strictEqual(w.grid[11][13].builderId, 0, 'Unenclosed Alchemist station must clear builderId');
  assert.strictEqual(w.grid[11][13].alchemyOwnerId, 0, 'Unenclosed Alchemist station must clear alchemyOwnerId');

  // Re-enclose old room so its props are intact & unowned in Estate Old (simulating cross-estate prop masking bug)
  w.setTile(13, 10, T.WOOD_WALL);
  w.recalculateRooms();
  // Relocate Salome to compact Rm:New (via assignNpcToEstate)
  const newRmObj = w.getRoomById(rmNew);
  w.assignNpcToEstate(alch, estNew, newRmObj, 24, 12, npcs);
  assert.strictEqual(alch.homeRoomId, rmNew);
  assert.strictEqual(alch.findAlchemistStation(w, T.ALEMBIC, npcs), null, 'Housed Alchemist must NOT match old/other estate Alembic');
  assert.strictEqual(alch.findAlchemistStation(w, T.APOTHECARY_SHELF, npcs), null, 'Housed Alchemist must NOT match old/other estate Shelf');
  assert.strictEqual(alch.findAlchemistStation(w, T.ALCHEMY_LEDGER, npcs), null, 'Housed Alchemist must NOT match old/other estate Formulary Desk');
  assert.strictEqual(alch.onCd(Sim.CD.PROP_RELOCATE, w.tickCount), false, 'Relocation must clear PROP_RELOCATE cooldown');

  // Clear orphaned old-estate props so Alchemist rebuilds fresh inside compact Rm:New
  w.setTile(13, 11, T.WOOD_FLOOR);
  w.setTile(14, 11, T.WOOD_FLOOR);
  w.setTile(13, 12, T.WOOD_FLOOR);
  // Give materials (and test compact full-ish pockets + late-game day 54)
  alch.inventory.stone = 6;
  alch.inventory.wood = 8;
  alch.inventory.berries = 2;
  alch.annexCooldown = 9999; // force compact fallback floor placement inside Rm:New!
  for (let t = 0; t < 40; t++) {
    w.tickCount++;
    alch.moveCooldown = 0;
    alch.stepAlchemistDuty(w, npcs, () => {}, { allowLedgerFallback: true });
    if (alch.findAlchemistStation(w, T.ALEMBIC, npcs) &&
        alch.findAlchemistStation(w, T.APOTHECARY_SHELF, npcs) &&
        alch.findAlchemistStation(w, T.ALCHEMY_LEDGER, npcs)) {
      break;
    }
  }
  const newAlem = alch.findAlchemistStation(w, T.ALEMBIC, npcs);
  const newShelf = alch.findAlchemistStation(w, T.APOTHECARY_SHELF, npcs);
  const newLedger = alch.findAlchemistStation(w, T.ALCHEMY_LEDGER, npcs);
  assert(newAlem && newAlem.tile.roomId === rmNew, 'Alembic must be rebuilt inside compact Rm:New');
  assert(newShelf && newShelf.tile.roomId === rmNew, 'Apothecary Shelf must be rebuilt inside compact Rm:New');
  assert(newLedger && newLedger.tile.roomId === rmNew, 'Formulary Desk must be rebuilt inside compact Rm:New');
  console.log('PASS 4: Stale builderId cleared & late-game Alchemist rebuilt all 3 stations inside compact Rm:New');
}

// --- TEST 5: Conspiracy wording branched away from hardcoded "murder" ---
{
  const ctx = createSimContext();
  const Sim = ctx.Sim;
  const T = Sim.CONFIG.TILES;
  const w = makeOpenWorld(Sim, 'v284a-conspiracy-text');
  Sim.Logger.reset(w);
  const logs = [];
  const log = (m) => logs.push(String(m));

  const reeve = new Sim.NPC(1, 'Alden', 20, 20, { ageDays: 32, traits: ['zealot'] });
  const target = new Sim.NPC(2, 'Maren', 21, 20, { ageDays: 29, traits: ['scapegoat'] });
  const exec = new Sim.NPC(3, 'Bram', 20, 21, { ageDays: 30, calling: 'Watchman', traits: ['stoic'] });
  const acc2 = new Sim.NPC(4, 'Cora', 22, 20, { ageDays: 28, traits: ['stoic'] });
  const acc3 = new Sim.NPC(5, 'Ebbe', 22, 21, { ageDays: 27, traits: ['stoic'] });
  const acc4 = new Sim.NPC(6, 'Dael', 19, 20, { ageDays: 31, traits: ['stoic'] });
  const npcs = [reeve, target, exec, acc2, acc3, acc4];
  for (const n of npcs) { n._world = w; n._npcs = npcs; }
  w._npcsRef = npcs;
  w.council.formed = true;
  w.council.reeveId = reeve.id;

  const recLogs = [];
  const origRec = Sim.Logger.record.bind(Sim.Logger);
  Sim.Logger.record = (cat, msg, data, ww) => {
    recLogs.push({ cat, msg: String(msg || '') });
    return origRec(cat, msg, data, ww);
  };

  const checkCrimeType = (crimeType, expectedSub, victimName) => {
    w.tickCount += 10;
    logs.length = 0;
    const prevRecLen = recLogs.length;
    const cid = 500 + (crimeType === 'racketeering' ? 1 : (crimeType === 'dark_cult' ? 2 : 3));
    const cObj = {
      id: cid, crimeType, victimId: 0, victimName, killerId: reeve.id,
      x: 20, y: 20, resolved: false, createdTick: w.tickCount, investigatedBy: {},
      anchors: Object.create(null), softClues: Object.create(null), panicAccusers: Object.create(null),
      coronerVerdict: 'homicide', custodyStage: 'buried', _mootHearingDone: true
    };
    w.activeCases = [cObj];
    reeve.isCondemned = false;
    reeve.isImprisoned = false;
    reeve.isExiled = false;
    reeve.calling = 'Villager';
    reeve.callingLocked = false;
    // (a) Scapegoat rumor
    reeve.thoughtCooldown = 0;
    reeve.mood = 'Anxious';
    reeve.addSuspicion(cid, target.id, 0.30, null);
    target.accusedCases = {};
    target.journal = [];
    Sim.withSeededRandom('rumor-' + crimeType, () => {
      reeve.spreadMurderGossip(w, npcs, log);
    });
    const rumorLogs = recLogs.slice(prevRecLen).filter((e) => e.cat === 'RUMOR').map((e) => e.msg);
    const targetJournals = target.journal.map((j) => j.text || j);
    assert(rumorLogs.length > 0, `[${crimeType}] Expected RUMOR log entry`);
    for (const rm of rumorLogs.concat(targetJournals)) {
      if (rm.includes(victimName)) {
        if (crimeType !== 'murder') assert(!/murder/i.test(rm), `[${crimeType}] Rumor leaked "murder": ${rm}`);
        assert(rm.toLowerCase().includes(expectedSub), `[${crimeType}] Rumor missing "${expectedSub}": ${rm}`);
      }
    }

    // (b) Tyrant overthrow tribunal
    w.recordCaseAnchor(cid, reeve.id, 'eyewitness');
    for (const a of [exec, acc2, acc3, acc4]) {
      a.addSuspicion(cid, reeve.id, 0.92, 'eyewitness');
    }
    w.council.reeveId = reeve.id;
    w.evaluateTribunals(npcs, log);
    const councilLogs = recLogs.slice(prevRecLen).filter((e) => e.cat === 'COUNCIL').map((e) => e.msg);
    const tyrantLog = councilLogs.find((m) => m.includes('TYRANT OVERTHROWN!'));
    assert(tyrantLog, `[${crimeType}] Expected TYRANT OVERTHROWN log (reeve.alive=${reeve.alive}, exile=${reeve.isExiled}, impr=${reeve.isImprisoned}, cond=${reeve.isCondemned}, topSus=${cObj.topSuspectId}, acc=${cObj.accuserCount}, councilLogs=${JSON.stringify(councilLogs)})`);
    if (crimeType !== 'murder') assert(!/murder/i.test(tyrantLog), `[${crimeType}] Tyrant log leaked "murder": ${tyrantLog}`);
    assert(tyrantLog.toLowerCase().includes(expectedSub), `[${crimeType}] Tyrant log missing "${expectedSub}": ${tyrantLog}`);

    // (c) Fleeing execution banner
    const vic = new Sim.NPC(10, 'Fugitive', 20, 22, { ageDays: 28, traits: ['stoic'] });
    vic._world = w;
    vic._npcs = npcs;
    vic.isCondemned = true;
    vic.fleeingToOutlands = true;
    vic.condemnedCase = { id: cid, crimeType, victimName, killerId: vic.id, leadAccuserId: exec.id };
    vic.hp = 0;
    const prevLogsLen = logs.length;
    exec.handleCombatKill(w, npcs, vic, null, 'execution', log);
    const execBanner = logs.slice(prevLogsLen).find((m) => m.includes('SENTENCE CARRIED OUT!'));
    assert(execBanner, `[${crimeType}] Expected SENTENCE CARRIED OUT banner`);
    assert(execBanner.includes('while fleeing'), `[${crimeType}] Expected "while fleeing" clause: ${execBanner}`);
    if (crimeType !== 'murder') assert(!/murder/i.test(execBanner), `[${crimeType}] Execution banner leaked "murder": ${execBanner}`);
    assert(execBanner.toLowerCase().includes(expectedSub), `[${crimeType}] Execution banner missing "${expectedSub}": ${execBanner}`);
  };

  checkCrimeType('racketeering', 'racketeering', 'Pale Toll');
  checkCrimeType('dark_cult', 'dark conspiracy', 'Night Choir');
  checkCrimeType('murder', 'murder', 'Garrick');
  Sim.Logger.record = origRec;
  console.log('PASS 5: Racketeering, dark_cult & murder wording branched cleanly across rumors, overthrows & executions');
}

// --- TEST 6: Sim.Save round-trip & legacy fallback for _warmthRetreatLock ---
{
  const ctx = createSimContext();
  const Sim = ctx.Sim;
  const w = makeOpenWorld(Sim, 'v284a-save');
  const npc = new Sim.NPC(1, 'Alden', 20, 20, { ageDays: 28 });
  npc._warmthRetreatLock = true;
  const payload = Sim.Save.serialize(w, [npc], 'v284a-test');
  const loaded = Sim.Save.deserialize(payload);
  assert.strictEqual(loaded.npcs[0]._warmthRetreatLock, true, '_warmthRetreatLock must persist across Sim.Save');

  // Legacy payload missing _warmthRetreatLock defaults cleanly to false
  delete payload.npcs[0]._warmthRetreatLock;
  const legacyLoaded = Sim.Save.deserialize(payload);
  assert.strictEqual(legacyLoaded.npcs[0]._warmthRetreatLock, false, 'Legacy payload must default _warmthRetreatLock to false');
  console.log('PASS 6: Sim.Save round-trip & legacy fallback for _warmthRetreatLock verified');
}

console.log('\nALL v2.8.4a POLISH FIXES TESTS PASSED (6/6)!');
