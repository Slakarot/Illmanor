#!/usr/bin/env node
'use strict';

// v2.2.3c Permanent Full-Roster DVR Storyboard Anti-Stub Verification Suite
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
const DVR = Sim.DVR;
const SR = Sim.StageRenderer;

assert(/^v2\./.test(Sim.BUILD_VERSION), `BUILD_VERSION must be v2.x, got ${Sim.BUILD_VERSION}`);
assert(Sim.CD.COUNT >= 31, `Sim.CD.COUNT must be >= 31, got ${Sim.CD.COUNT}`);
assert(Array.isArray(DVR.EVENT_ROSTER) && DVR.EVENT_ROSTER.length >= 40, 'Sim.DVR.EVENT_ROSTER must be exported');

// 2. Dynamic Codebase Callsite Coverage Audit
// Scans every src/*.js file for Sim.DVR.recordVignette( callsites and confirms 100% map to EVENT_ROSTER.
{
  const srcDir = path.join(ROOT, 'src');
  const rosterCats = new Set(DVR.EVENT_ROSTER.map(e => e.category));
  const rosterSubtypes = new Set(DVR.EVENT_ROSTER.map(e => e.subtype));
  let totalCallsites = 0;
  const uncovered = [];
  for (const f of allSrc) {
    const txt = fs.readFileSync(path.join(srcDir, f), 'utf8');
    const re = /recordVignette\s*\(/g;
    let m;
    while ((m = re.exec(txt)) !== null) {
      const chunk = txt.slice(m.index, m.index + 520);
      if (f === 'dvr.js' && chunk.startsWith('recordVignette(world, spec)')) continue; // definition
      totalCallsites++;
      const line = txt.slice(0, m.index).split('\n').length;
      const cat = (chunk.match(/category:\s*(['"`])([^'"`]+)\1/) || [])[2] || '';
      const subMode = (chunk.match(/subMode:\s*(['"`])([^'"`]+)\1/) || [])[2] || '';
      const subtype = (chunk.match(/subtype:\s*(['"`])([^'"`]+)\1/) || [])[2] || '';
      if (!cat) {
        uncovered.push(`${f}:${line} (missing static category)`);
        continue;
      }
      const resolvedSub = subtype && !subtype.endsWith('_') ? subtype : DVR.resolveSubtype(cat, subMode, '');
      const coveredByCat = rosterCats.has(cat);
      const coveredBySub = rosterSubtypes.has(resolvedSub) || subtype.startsWith('eureka_');
      if (!coveredByCat || !coveredBySub) {
        uncovered.push(`${f}:${line} cat=${cat} subMode=${subMode} resolved=${resolvedSub}`);
      }
    }
  }
  assert.strictEqual(uncovered.length, 0, `Uncovered recordVignette callsites:\n${uncovered.join('\n')}`);
  console.log(`[PASS] 2. Dynamic callsite audit: ${totalCallsites}/${totalCallsites} recordVignette callsites covered by EVENT_ROSTER (${DVR.EVENT_ROSTER.length} entries)`);
}

function makeSnap(id, name, calling, hpBefore = 100, hpAfter = 100) {
  return {
    id,
    name,
    calling,
    lookBits: Sim.Appearances.deriveLegacyLookBits(id, name),
    hpBefore,
    hpAfter,
    maxHp: 100,
    forensicFlags: {}
  };
}

function buildVig(entry) {
  const actor = makeSnap(1, 'Alden', entry.category === 'forensics' ? 'Gravetender' : 'Watchman', 100, entry.isMutual ? 72 : 100);
  const target = entry.hasActorB ? makeSnap(2, 'Brenna', 'Villager', 100, entry.category === 'murder' || entry.category === 'execution' ? 0 : (entry.category === 'arena_bout' ? 20 : 65)) : null;
  const actorC = entry.hasActorC ? makeSnap(4, 'Corin', 'Villager', 100, 82) : null;
  const official = (entry.category === 'tribunal' || entry.category === 'election') ? makeSnap(3, 'Magistrate', 'Hearth Priest', 100, 100) : null;
  return {
    category: entry.category,
    subtype: entry.subtype,
    subMode: entry.subMode,
    targetKind: entry.targetKind,
    stageBackdrop: entry.stageBackdrop,
    badgeText: DVR.resolveBadgeText(entry.category, entry.subtype),
    targetProp: DVR.resolveTargetProp(entry.category, entry.subtype, entry.targetKind),
    isNight: true,
    isIndoors: SR.isBackdropIndoor(entry.stageBackdrop),
    weather: SR.isBackdropIndoor(entry.stageBackdrop) ? 'Rain' : 'Clear',
    snowCover: 0,
    actor,
    target,
    actorC,
    official,
    weaponUsed: entry.weaponUsed || 'none',
    verdict: entry.verdict || '',
    discipline: entry.discipline || '',
    clanName: entry.clanName || '',
    clanColor: entry.clanName ? '#38bdf8' : '',
    clanTrim: '#fde047',
    isMutual: Boolean(entry.isMutual),
    resistedArrest: Boolean(entry.resistedArrest),
    dmgLeft: entry.isMutual ? 28 : 0,
    dmgRight: entry.isMutual ? 35 : 0,
    winnerSlot: 1,
    quorumRatio: 0.85
  };
}

function renderFrame(vig, f, tot) {
  const tel = {};
  SR.drawStageScene(makeMockCtx(), 512, 288, vig, f / tot, tel);
  return tel;
}

// 3. Full-Roster Frame-by-Frame Anti-Stub Verification
const LOCOMOTION_POSES = new Set(['walk', 'sprint', 'stalk_creep', 'sneak']);
const BURST_OR_RECOIL_POSES = new Set(['lunge_strike', 'hit_recoil', 'recoil']);
const failures = [];

for (const entry of DVR.EVENT_ROSTER) {
  const vig = buildVig(entry);
  const dur = entry.durationFrames || 150;
  const actorPoses = new Set();
  const targetPoses = new Set();
  const actorLocoSteps = new Set();
  const targetLocoSteps = new Set();
  let actorLocoMinX = Infinity, actorLocoMaxX = -Infinity;
  let targetLocoMinX = Infinity, targetLocoMaxX = -Infinity;
  let actorCLocoMinX = Infinity, actorCLocoMaxX = -Infinity;
  let actorNonBurstMinX = Infinity, actorNonBurstMaxX = -Infinity;
  let targetNonBurstMinX = Infinity, targetNonBurstMaxX = -Infinity;
  let actorDrawnFrames = 0;
  let targetDrawnFrames = 0;
  let actorCDrawnFrames = 0;
  const actorCLocoSteps = new Set();
  const aSeq = [], bSeq = [], cSeq = [];

  try {
    for (let f = 0; f <= dur; f++) {
      const tel = renderFrame(vig, f, dur);
      aSeq.push(Boolean(tel.actorDrawn));
      bSeq.push(Boolean(tel.targetDrawn));
      cSeq.push(Boolean(tel.actorCDrawn));
      if (tel.actorDrawn) {
        actorDrawnFrames++;
        if (tel.actorPose) actorPoses.add(tel.actorPose);
        if (LOCOMOTION_POSES.has(tel.actorPose)) {
          actorLocoSteps.add(tel.actorStepIdx);
          if (tel.actorX < actorLocoMinX) actorLocoMinX = tel.actorX;
          if (tel.actorX > actorLocoMaxX) actorLocoMaxX = tel.actorX;
        }
        if (!BURST_OR_RECOIL_POSES.has(tel.actorPose)) {
          if (tel.actorX < actorNonBurstMinX) actorNonBurstMinX = tel.actorX;
          if (tel.actorX > actorNonBurstMaxX) actorNonBurstMaxX = tel.actorX;
        }
      }
      if (tel.targetDrawn) {
        targetDrawnFrames++;
        if (tel.targetPose) targetPoses.add(tel.targetPose);
        if (LOCOMOTION_POSES.has(tel.targetPose)) {
          targetLocoSteps.add(tel.targetStepIdx);
          if (tel.targetX < targetLocoMinX) targetLocoMinX = tel.targetX;
          if (tel.targetX > targetLocoMaxX) targetLocoMaxX = tel.targetX;
        }
        if (!BURST_OR_RECOIL_POSES.has(tel.targetPose)) {
          if (tel.targetX < targetNonBurstMinX) targetNonBurstMinX = tel.targetX;
          if (tel.targetX > targetNonBurstMaxX) targetNonBurstMaxX = tel.targetX;
        }
      }
      if (tel.actorCDrawn) {
        actorCDrawnFrames++;
        if (LOCOMOTION_POSES.has(tel.actorCPose)) {
          actorCLocoSteps.add(tel.actorCStepIdx);
          if (tel.actorCX < actorCLocoMinX) actorCLocoMinX = tel.actorCX;
          if (tel.actorCX > actorCLocoMaxX) actorCLocoMaxX = tel.actorCX;
        }
      }
    }
  } catch (err) {
    failures.push(`${entry.id}: runtime error: ${err.message}`);
    continue;
  }

  // Anti-1-Framer
  if (actorDrawnFrames === 0) failures.push(`${entry.id}: Actor A never drawn`);
  if (actorPoses.size < 2) {
    failures.push(`${entry.id}: Anti-1-Framer FAIL — only ${actorPoses.size} actor pose(s): [${[...actorPoses]}]`);
  }

  // Anti-Blink continuity check (no 1-frame blink or vanish-then-reappear gap)
  const checkContinuity = (seq, label) => {
    let seenTrue = false;
    let droppedAt = -1;
    for (let f = 0; f < seq.length; f++) {
      if (f > 0 && f < seq.length - 1 && seq[f - 1] && !seq[f] && seq[f + 1]) {
        failures.push(`${entry.id}: Anti-Blink FAIL (${label}) — 1-frame drop at f=${f}`);
        break;
      }
      if (seq[f]) {
        if (droppedAt >= 0) {
          failures.push(`${entry.id}: Anti-Blink FAIL (${label}) — disappeared at f=${droppedAt} and reappeared at f=${f}`);
          break;
        }
        seenTrue = true;
      } else if (seenTrue && droppedAt < 0) {
        droppedAt = f;
      }
    }
  };
  checkContinuity(aSeq, 'Actor A');
  if (entry.hasActorB) checkContinuity(bSeq, 'Actor B');
  if (entry.hasActorC) checkContinuity(cSeq, 'Actor C');

  // Anti-Slide (Actor A)
  const aLocoSpan = actorLocoMaxX > actorLocoMinX ? (actorLocoMaxX - actorLocoMinX) : 0;
  if (aLocoSpan >= 12 && actorLocoSteps.size < 4) {
    failures.push(`${entry.id}: Anti-Slide FAIL (Actor A) — moved ${aLocoSpan}px in locomotion but hit only stepIdx [${[...actorLocoSteps]}]`);
  }
  const aNbSpan = actorNonBurstMaxX > actorNonBurstMinX ? (actorNonBurstMaxX - actorNonBurstMinX) : 0;
  if (aNbSpan >= 12 && actorLocoSteps.size < 4) {
    failures.push(`${entry.id}: Anti-Slide FAIL (Actor A non-burst) — moved ${aNbSpan}px without full 4-frame stride [${[...actorLocoSteps]}]`);
  }

  // Actor B Presence + Anti-Slide (Actor B)
  if (entry.hasActorB) {
    if (targetDrawnFrames === 0) {
      failures.push(`${entry.id}: Actor B Presence FAIL — hasActorB=true but targetDrawnFrames=0`);
    }
    const tLocoSpan = targetLocoMaxX > targetLocoMinX ? (targetLocoMaxX - targetLocoMinX) : 0;
    if (tLocoSpan >= 12 && targetLocoSteps.size < 4) {
      failures.push(`${entry.id}: Anti-Slide FAIL (Actor B) — moved ${tLocoSpan}px in locomotion but hit only stepIdx [${[...targetLocoSteps]}]`);
    }
  }
  if (entry.hasActorC) {
    if (actorCDrawnFrames === 0) {
      failures.push(`${entry.id}: Actor C Presence FAIL — hasActorC=true but actorCDrawnFrames=0`);
    }
    const cLocoSpan = actorCLocoMaxX > actorCLocoMinX ? (actorCLocoMaxX - actorCLocoMinX) : 0;
    if (cLocoSpan >= 12 && actorCLocoSteps.size < 4) {
      failures.push(`${entry.id}: Anti-Slide FAIL (Actor C) — moved ${cLocoSpan}px in locomotion but hit only stepIdx [${[...actorCLocoSteps]}]`);
    }
  }
}

assert.strictEqual(failures.length, 0, `Full-roster storyboard failures:\n - ${failures.join('\n - ')}`);
console.log(`[PASS] 3. Full-roster simulation: ${DVR.EVENT_ROSTER.length}/${DVR.EVENT_ROSTER.length} events passed Anti-1-Framer, Anti-Slide & Actor-B Presence!`);

// 4. Explicit Spec Verification for Scenes A (poaching), B (charter_vote), C (witness_intimidated)
{
  // Scene A: poaching (150f)
  const pEntry = DVR.EVENT_ROSTER.find(e => e.id === 'poaching');
  const pVig = buildVig(pEntry);
  const pf0 = renderFrame(pVig, 0, 150);
  const pf34 = renderFrame(pVig, 34, 150);
  const pf48 = renderFrame(pVig, 48, 150);
  const pf110 = renderFrame(pVig, 110, 150);
  const pf148 = renderFrame(pVig, 148, 150);
  assert.strictEqual(pf0.actorX, 40, 'poaching starts at x=40');
  assert.strictEqual(pf34.actorX, 104, 'poaching creeps to x=104');
  assert.strictEqual(pf48.arrowFired, true, 'poaching arrow must fire at f=48');
  assert.strictEqual(pf48.gameDowned, true, 'poaching quadruped must drop at f=48');
  assert.strictEqual(pf48.hitstopActive, true, 'poaching 2f hitstop at f=48..49');
  assert.strictEqual(pf110.targetDrawn, true, 'poaching estate owner must charge in');
  assert.strictEqual(pf148.actorDir, -1, 'poaching poacher must bolt left');
  assert(pf148.actorX <= 24, `poaching poacher must bolt off-stage left, got ${pf148.actorX}`);

  // Scene B: charter_vote (150f, moot_hall indoor)
  const cEntry = DVR.EVENT_ROSTER.find(e => e.id === 'charter_vote_passed');
  const cVig = buildVig(cEntry);
  const cf0 = renderFrame(cVig, 0, 150);
  const cf45 = renderFrame(cVig, 45, 150);
  const cf72 = renderFrame(cVig, 72, 150);
  const cf74 = renderFrame(cVig, 74, 150);
  assert.strictEqual(cf0.isIndoor, true, 'charter_vote must be moot_hall indoor');
  assert.strictEqual(cf0.fullScreenWeatherDrawn, false, 'charter_vote must clip outdoor weather');
  assert.strictEqual(cf0.lecternRendered, true, 'charter_vote must render centered lectern');
  assert.strictEqual(cf0.actorX, 58, 'charter_vote speaker starts at x=58');
  assert.strictEqual(cf45.actorX, 124, 'charter_vote speaker walks to x=124');
  assert.strictEqual(cf72.gavelStrike, true, 'charter_vote gavel strike at f=72');
  assert.strictEqual(cf74.hitstopActive, true, 'charter_vote 3f hitstop at f=72..74');
  assert.strictEqual(cf72.cameraShake, 1, 'charter_vote 1px shake on strike');
  assert.strictEqual(cf72.targetDrawn, true, 'charter_vote delegate Actor B visible');

  // Scene C: witness_intimidated (155f)
  const wEntry = DVR.EVENT_ROSTER.find(e => e.id === 'witness_intimidated');
  const wVig = buildVig(wEntry);
  const wf0 = renderFrame(wVig, 0, 155);
  const wf46 = renderFrame(wVig, 46, 155);
  const wf52 = renderFrame(wVig, 52, 155);
  const wf100 = renderFrame(wVig, 100, 155);
  const wf140 = renderFrame(wVig, 140, 155);
  assert.strictEqual(wf0.actorX, 50, 'witness_intimidated starts at x=50');
  assert.strictEqual(wf46.actorX, 114, 'witness_intimidated walks to x=114');
  assert.strictEqual(wf52.cameraShake, 1, 'witness_intimidated 1px threat shake at f=52');
  assert.strictEqual(wf100.targetPose, 'stagger_kneel', 'witness slumps defensively');
  assert.strictEqual(wf100.targetX, 172, 'witness recoils to x=172');
  assert.strictEqual(wf140.actorDir, -1, 'intimidator turns left to strut away');
  assert.strictEqual(wf140.actorX, 64, 'intimidator struts to x=64');
  console.log('[PASS] 4. Explicit Scene A (poaching), Scene B (charter_vote), Scene C (witness_intimidated) specs OK');
}

// 5. v2.2.3d Specs: 3-Actor brawl_breakup, Multi-Exchange arena_bout & Unheated-Doorway Fix
{
  // 5a. 3-Actor brawl_breakup (150f)
  const bbEntry = DVR.EVENT_ROSTER.find(e => e.id === 'brawl_breakup');
  const bbVig = buildVig(bbEntry);
  const bf10 = renderFrame(bbVig, 10, 150);
  const bf20 = renderFrame(bbVig, 20, 150);
  const bf70 = renderFrame(bbVig, 70, 150);
  const bf120 = renderFrame(bbVig, 120, 150);
  assert.strictEqual(bf10.actorDrawn && bf10.targetDrawn && bf10.actorCDrawn, true, 'brawl_breakup must render all 3 actors');
  assert.strictEqual(bf10.targetPose, 'lunge_strike', 'Actor B throws punch at f=10');
  assert.strictEqual(bf10.actorCPose, 'hit_recoil', 'Actor C recoils at f=10');
  assert.strictEqual(bf20.actorCPose, 'lunge_strike', 'Actor C returns punch at f=20');
  assert.strictEqual(bf20.targetPose, 'hit_recoil', 'Actor B recoils at f=20');
  assert.strictEqual(bf70.actorX, 148, 'Peacemaker steps directly between B & C');
  assert.strictEqual(bf70.actorPose, 'raise_banner', 'Peacemaker raises hands at f=70');
  assert.strictEqual(bf120.actorPose, 'idle_guard', 'Peacemaker idle at stand-down');
  assert.strictEqual(bf120.targetPose, 'idle_guard', 'Actor B idle flanking');
  assert.strictEqual(bf120.actorCPose, 'idle_guard', 'Actor C idle flanking');

  // 5b. Multi-Exchange arena_bout (180f)
  const abEntry = DVR.EVENT_ROSTER.find(e => e.id === 'arena_bout');
  const abVig = buildVig(abEntry);
  let aAttacked = false, bAttacked = false;
  for (let f = 0; f <= 180; f++) {
    const t = renderFrame(abVig, f, 180);
    if (t.actorAAttacked) aAttacked = true;
    if (t.actorBAttacked) bAttacked = true;
  }
  assert.strictEqual(aAttacked, true, 'arena_bout must animate Actor A attacks');
  assert.strictEqual(bAttacked, true, 'arena_bout must animate Actor B counter-attack');
  const af0 = renderFrame(abVig, 0, 180);
  const af43 = renderFrame(abVig, 43, 180);
  const af87 = renderFrame(abVig, 87, 180);
  const af126 = renderFrame(abVig, 126, 180);
  const af160 = renderFrame(abVig, 160, 180);
  assert.strictEqual(af43.hitstopActive, true, 'Exchange 1 hitstop at f=43..44');
  assert(af43.rightHp < af0.rightHp && af43.rightHp > 20, `Exchange 1 must drain B partway, got ${af43.rightHp}`);
  assert.strictEqual(af87.hitstopActive, true, 'Exchange 2 hitstop at f=87..88');
  assert(af87.leftHp < af0.leftHp, `Exchange 2 must drain A HP, got ${af87.leftHp}`);
  assert.strictEqual(af126.hitstopActive, true, 'Exchange 3 finisher hitstop at f=126..128');
  assert.strictEqual(af126.cameraShake, 1, 'Exchange 3 1px camera shake');
  assert.strictEqual(af126.rightHp, 20, 'Exchange 3 must drop B to ending yield HP (20)');
  assert.strictEqual(af160.targetPose, 'kneel_salute', 'Actor B yields in kneel_salute');

  // 5c. Unheated-room doorway tug-of-war regression check
  const w = new Sim.World(null, { mapArchetype: 'classic_valley' });
  w.tickCount = 900;
  w.weather = 'Snow';
  w.ambientTemp = -8;
  const rmId = 9;
  const T = Sim.CONFIG.TILES;
  for (let y = 24; y <= 26; y++) {
    for (let x = 24; x <= 26; x++) {
      const tile = w.createTile(T.WOOD_FLOOR);
      tile.isIndoors = true;
      tile.roomId = rmId;
      tile.temp = 2;
      w.grid[y][x] = tile;
    }
  }
  const doorTile = w.createTile(T.WOOD_DOOR);
  doorTile.isIndoors = false;
  doorTile.doorRoomId = rmId;
  doorTile.temp = -5;
  w.grid[27][25] = doorTile;
  w.rooms = [{ id: rmId, minX: 24, maxX: 26, minY: 24, maxY: 26, hasHearth: true, isGaolRoom: false, isBoardingHallRoom: false }];
  w._litRoomHearth[rmId] = 0;

  const v = new Sim.NPC(1, 'Frosty', 25, 25, { ageDays: 25 });
  v.homeRoomId = rmId;
  v.houseX = 25; v.houseY = 25;
  v.warmth = 24; v._prevWarmth = 28;
  v.inventory.wood = 0;
  v._warmingTarget = { kind: 'indoor', x: 25, y: 25, fireX: -1, fireY: -1, roomId: rmId };
  assert.strictEqual(v.roomHasActiveHeat(w, rmId), false, 'unheated room must report false');
  assert.strictEqual(v.stepLockedWarmingTarget(w, [v], () => {}), false, 'must abort unheated Warming up indoors');
  assert.strictEqual(v.onCd(Sim.CD.UNHEATED_HOME, w.tickCount), true, 'UNHEATED_HOME cooldown must be stamped');
  // Place villager right on the doorway tile and verify they do NOT route back into unheated homeRoomId
  v.x = 25; v.y = 27;
  const alt = v.findWarmIndoorRetreatTile(w, [v]);
  if (alt) {
    assert(!(alt.x >= 24 && alt.x <= 26 && alt.y >= 24 && alt.y <= 26), 'findWarmIndoorRetreatTile must skip unheated homeRoomId');
  }
  assert.strictEqual(v.stepIndoorHomeLife(w, [v], () => {}), false, 'stepIndoorHomeLife must not re-enter unheated homeRoomId on doorway tile');
  console.log('[PASS] 5. v2.2.3d Specs OK (3-actor brawl_breakup, 180f 3-exchange arena_bout, unheated-doorway fix)');
}

// 6. v2.8.12a Spec: exile_alert Border-Sighting Storyboard (no combat clash, no HP bars, no PREVAILS)
{
  const exEntry = DVR.EVENT_ROSTER.find(e => e.id === 'exile_alert');
  assert(exEntry && exEntry.isMutual === false && exEntry.weaponUsed === 'none', 'exile_alert roster entry must be non-combat');
  const exVig = buildVig(exEntry);
  const ef10 = renderFrame(exVig, 10, 150);
  const ef70 = renderFrame(exVig, 70, 150);
  const ef125 = renderFrame(exVig, 125, 150);
  assert.strictEqual(ef10.actorPose, 'stalk_creep', 'Beat 1: exile should stalk_creep');
  assert.strictEqual(ef10.targetPose, 'walk', 'Beat 1: witness should walk with lantern');
  assert.strictEqual(ef10.useTwoWayHUD, false, 'exile_alert must not use two-way combat HUD');
  assert.strictEqual(ef70.alarmRippleActive, true, 'Beat 2: alarm ripple must be active');
  assert(ef70.actorPose === 'hit_recoil' || ef70.actorPose === 'idle_guard', 'Beat 2: exile flinches/halts');
  assert.strictEqual(ef125.actorPose, 'sprint', 'Beat 3: exile sprints back left');
  assert.strictEqual(ef125.actorDir, -1, 'Beat 3: exile faces left while retreating');
  assert.strictEqual(ef125.bannerText, 'EXILE SPOTTED!', 'Beat 3 banner must be EXILE SPOTTED!');
  assert(!/PREVAILS/i.test(ef125.bannerText), 'exile_alert banner must never say PREVAILS');
  console.log('[PASS] 6. v2.8.12a exile_alert Border-Sighting storyboard verified (3 beats, non-combat HUD, EXILE SPOTTED!)');
}

// 7. v2.8.13 Spec: 160-frame execution Anvil-Drop Storyboard
{
  const execEntry = DVR.EVENT_ROSTER.find(e => e.id === 'execution');
  assert(execEntry && execEntry.durationFrames === 160 && execEntry.isMutual === false && execEntry.weaponUsed === 'none', 'execution roster entry must be 160f non-combat');
  const execVig = buildVig(execEntry);
  const xf10 = renderFrame(execVig, 10, 160);
  const xf36 = renderFrame(execVig, 36, 160);
  const xf70 = renderFrame(execVig, 70, 160);
  const xf96 = renderFrame(execVig, 96, 160);
  const xf120 = renderFrame(execVig, 120, 160);
  assert.strictEqual(xf10.useTwoWayHUD, false, 'execution must not use two-way combat HUD');
  assert.strictEqual(xf10.activePhase, 'exec_chalk_x', 'Beat 1 must be exec_chalk_x');
  assert.strictEqual(xf36.actorPose, 'walk', 'Official must walk back out of drop zone');
  assert.strictEqual(xf36.actorDir, -1, 'Official must face left while stepping back');
  assert.strictEqual(xf70.activePhase, 'exec_look_up', 'Beat 2 must be exec_look_up');
  assert.strictEqual(xf70.targetDrawn, true, 'Convict still visible during Beat 2');
  assert.strictEqual(xf96.hitstopActive, true, 'Beat 3 impact hitstop at f=95..98');
  assert.strictEqual(xf96.cameraShake, 2, 'Beat 3 2px vertical camera shake');
  assert.strictEqual(xf120.targetDrawn, false, 'Convict replaced by anvil during Beat 4');
  assert.strictEqual(xf120.bannerText, 'JUSTICE DROPPED!', 'Beat 4 banner must be JUSTICE DROPPED!');
  console.log('[PASS] 7. v2.8.13 execution Anvil-Drop storyboard verified (160f, 4f hitstop, 2px shake, JUSTICE DROPPED!)');
}

console.log('\nALL v2.2.3d + v2.8.12a + v2.8.13 FULL-ROSTER DVR STORYBOARD ANTI-STUB CHECKS PASSED!');
