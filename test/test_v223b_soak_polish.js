#!/usr/bin/env node
'use strict';

// v2.2.3b Verification Suite — Soak Fixes, Danger Crime Heat & Storyboard Pack #2.5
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
const SR = Sim.StageRenderer;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.2.3b', 'BUILD_VERSION must be v2.2.3b');
assert.strictEqual(Sim.CD.COUNT, 30, 'Sim.CD.COUNT must be 30 with OMERTA_RUMOR and TASK_HYST');

function makeWorld() {
  Sim.DVR.reset();
  const w = new Sim.World(null, { mapArchetype: 'classic_valley' });
  w.tickCount = 600;
  w.day = 6;
  w.hour = 12;
  if (Sim.Logger && Sim.Logger.reset) Sim.Logger.reset(w);
  return w;
}

// 2. formatItemName & formatItemList
assert.strictEqual(Sim.formatItemName('iron_blade'), 'iron blade');
assert.strictEqual(Sim.formatItemName('curedLeather'), 'cured leather');
assert.strictEqual(Sim.formatItemName('smokedMeat'), 'smoked meat');
assert.strictEqual(Sim.formatItemList(['curedLeather', 'curedLeather', 'curedLeather']), '3\u00d7 cured leather');
assert.strictEqual(Sim.formatItemList(['2x ale', 'ale', 'grain']), '3\u00d7 ale, grain');
console.log('[PASS] 2. formatItemName / formatItemList OK');

// 3. syndicate_omerta respects Sim.CD.OMERTA_RUMOR
{
  const w = makeWorld();
  const a = new Sim.NPC(1, 'Spk', 30, 30, { ageDays: 25 });
  const b = new Sim.NPC(2, 'Lst', 31, 30, { ageDays: 25 });
  const mate = new Sim.NPC(3, 'Mate', 42, 30, { ageDays: 25 });
  const dec = new Sim.NPC(4, 'Decoy', 43, 30, { ageDays: 25, traits: ['scapegoat'] });
  a.societyId = 1; a.societyType = 'syndicate'; a.societyExposed = false;
  mate.societyId = 1; mate.societyType = 'syndicate';
  const npcs = [a, b, mate, dec];
  w._npcsRef = npcs;
  const caseObj = { id: 1, crimeType: 'murder', victimName: 'OldBob', resolved: false, topSuspectId: mate.id, killerId: mate.id };
  w.activeCases = [caseObj];
  b.addSuspicion(1, mate.id, 0.4, null);
  a.spreadMurderGossip(w, npcs, w.log);
  assert.strictEqual(a.onCd(Sim.CD.OMERTA_RUMOR, w.tickCount), true, 'OMERTA_RUMOR cooldown must be stamped');
  const firstEnd = a._cd[Sim.CD.OMERTA_RUMOR];
  a.spreadMurderGossip(w, npcs, w.log);
  assert.strictEqual(a._cd[Sim.CD.OMERTA_RUMOR], firstEnd, 'second call during cooldown must not re-fire omerta');
  console.log('[PASS] 3. syndicate_omerta throttled by Sim.CD.OMERTA_RUMOR OK');
}

// 4. Unheated "Warming up indoors" aborts when cold
{
  const w = makeWorld();
  const n = new Sim.NPC(1, 'Shiver', 25, 25, { ageDays: 25 });
  w.grid[25][25] = w.createTile(Sim.CONFIG.TILES.WOOD_FLOOR);
  w.grid[25][25].isIndoors = true;
  w.grid[25][25].roomId = 7;
  w.grid[25][25].temp = 4;
  w._litRoomHearth[7] = 0;
  n.warmth = 24;
  n._prevWarmth = 28;
  n._warmingTarget = { kind: 'indoor', x: 25, y: 25, fireX: -1, fireY: -1, roomId: 7 };
  const kept = n.stepLockedWarmingTarget(w, [n], w.log);
  assert.strictEqual(kept, false, 'unheated cold room must abort "Warming up indoors"');
  assert.strictEqual(n._warmingTarget, null);
  console.log('[PASS] 4. Unheated "Warming up indoors" aborts when cold OK');
}

// 5. Gaol pacing does NOT emit LOOP_WARN
{
  const w = makeWorld();
  const p = new Sim.NPC(1, 'Inmate', 20, 20, { ageDays: 25 });
  p.isImprisoned = true;
  p.action = 'Peering through gaol bars';
  p._prev2X = 21; p._prev2Y = 20; p._oscCount = 7;
  w.grid[20][20] = w.createTile(Sim.CONFIG.TILES.STONE_FLOOR);
  w.grid[20][21] = w.createTile(Sim.CONFIG.TILES.STONE_FLOOR);
  p.commitFootstep(w, 21, 20, 1);
  p.action = 'Pacing in Stone Gaol';
  p._prev2X = 20; p._prev2Y = 20; p._oscCount = 7;
  p.commitFootstep(w, 20, 20, 1);
  const entries = (Sim.Logger && Sim.Logger.getEntries) ? Sim.Logger.getEntries() : ((Sim.Logger && Sim.Logger._ring) || []);
  const loops = entries.filter(e => e && e.cat === 'LOOP_WARN');
  assert.strictEqual(loops.length, 0, 'gaol pacing must never emit LOOP_WARN');
  console.log('[PASS] 5. Gaol pacing excluded from LOOP_WARN OK');
}

// 6. Civic vacancy skips same-calling NPCs (no Hunter -> Hunter)
{
  const w = makeWorld();
  w.tavern = null; w.tavernEstateId = 0; w.gaol = null; w.gaolEstateId = 0;
  const h1 = new Sim.NPC(1, 'HuntOne', 30, 30, { ageDays: 24 });
  h1.calling = 'Hunter';
  h1.callingLocked = false;
  h1._callingRetentionUntil = 0;
  const v1 = new Sim.NPC(2, 'Vill', 31, 30, { ageDays: 24 });
  v1.calling = 'Villager';
  v1.callingLocked = false;
  v1._callingRetentionUntil = 0;
  const npcs = [h1, v1];
  w._npcsRef = npcs;
  const logs = [];
  w.evaluateCivicCallingVacancies(npcs, (m) => logs.push(m));
  const entries = (Sim.Logger && Sim.Logger.getEntries) ? Sim.Logger.getEntries() : ((Sim.Logger && Sim.Logger._ring) || []);
  const sameRole = entries.filter(e => e && e.cat === 'CALLING' && /\(Hunter -> Hunter\)/.test(e.msg || ''));
  assert.strictEqual(sameRole.length, 0, 'civic vacancy must never fill Hunter -> Hunter');
  console.log('[PASS] 6. Civic vacancy skips same-calling candidates OK');
}

// 7. Danger heatmap crime heat stamping & severity tiers
{
  const w = makeWorld();
  w.crimeHeatGrid.fill(0);
  w.stampCrimeHeat(20, 20, 'high');   // murder / arson / active fire
  w.stampCrimeHeat(40, 20, 'medium'); // mugging / extortion / brawl
  w.stampCrimeHeat(60, 20, 'low');    // theft / smuggling
  const hHigh = w.crimeHeatGrid[20 * w.w + 20];
  const hMed = w.crimeHeatGrid[20 * w.w + 40];
  const hLow = w.crimeHeatGrid[20 * w.w + 60];
  const hEdgeHigh = w.crimeHeatGrid[20 * w.w + 24]; // 4 tiles away inside r=5
  assert(hHigh >= 0.90, `high severity must be red tier (>=0.90), got ${hHigh}`);
  assert(hMed >= 0.42 && hMed < 0.90, `medium severity must be orange tier, got ${hMed}`);
  assert(hLow >= 0.08 && hLow < 0.42, `low severity must be yellow tier, got ${hLow}`);
  assert(hEdgeHigh > 0, 'high severity must fall off across 3-5 tile radius');
  console.log(`[PASS] 7. Crime heat tiers OK (high=${hHigh.toFixed(2)}, med=${hMed.toFixed(2)}, low=${hLow.toFixed(2)}, r4=${hEdgeHigh.toFixed(2)})`);
}

// 8. Accidental STRUCTURE FIRE! emits NO vignetteId
{
  const w = makeWorld();
  const captured = [];
  w.log = (text, cat, meta) => captured.push({ text, cat, meta });
  w.getEstateImpactAt = () => ({ estateId: 3, kind: 'wall' });
  w.getEstateOwnerInfo = () => ({ ownerId: 1, ownerName: 'Alden' });
  const blaze = { id: 10, cause: 'ember', actorId: 0, vignetteId: 77, estateAlerted: Object.create(null) };
  w.handleBlazeTileImpact(blaze, 22, 22, false);
  const sf = captured.find(c => c.text.includes('STRUCTURE FIRE!'));
  assert(sf, 'STRUCTURE FIRE! should log');
  assert(!sf.meta || !sf.meta.vignetteId, 'accidental STRUCTURE FIRE! must NOT emit vignetteId');
  console.log('[PASS] 8. Accidental STRUCTURE FIRE! emits clickable map log with zero vignetteId OK');
}

// 9. Storyboard Pack #2.5: bribe, smuggling, and plaza arson kindling pile
{
  const snapA = { id: 1, name: 'Alden', calling: 'Villager', lookBits: Sim.Appearances.deriveLegacyLookBits(1, 'Alden'), hpBefore: 100, hpAfter: 100, maxHp: 100, forensicFlags: {} };
  const snapB = { id: 2, name: 'Reeve', calling: 'Hearth Priest', lookBits: Sim.Appearances.deriveLegacyLookBits(2, 'Reeve'), hpBefore: 100, hpAfter: 100, maxHp: 100, forensicFlags: {} };
  const renderFrame = (vig, f, tot) => {
    const tel = {};
    SR.drawStageScene(makeMockCtx(), 512, 288, vig, f / tot, tel);
    return tel;
  };

  // bribe (150f)
  const bVig = { category: 'underworld', subtype: 'council_bribe', subMode: 'bribe', stageBackdrop: 'moot_hall', isIndoors: true, actor: snapA, target: snapB };
  const bSteps = new Set();
  for (let f = 0; f <= 42; f++) bSteps.add(renderFrame(bVig, f, 150).actorStepIdx);
  assert.strictEqual(bSteps.size, 4, `bribe walk must cycle all 4 stepIdx values, got ${[...bSteps]}`);
  assert.strictEqual(renderFrame(bVig, 52, 150).lookBackActive, true, 'bribe shoulder-check must trigger');
  assert.strictEqual(renderFrame(bVig, 125, 150).pouchDelivered, true, 'bribe pouch must deliver');

  // smuggling (150f)
  const sVig = { category: 'underworld', subtype: 'contraband_fenced', subMode: 'contraband', stageBackdrop: 'forest', isNight: true, actor: snapA };
  const sSteps = new Set();
  for (let f = 0; f <= 46; f++) sSteps.add(renderFrame(sVig, f, 150).actorStepIdx);
  assert.strictEqual(sSteps.size, 4, `smuggling creep must cycle all 4 stepIdx values, got ${[...sSteps]}`);
  assert.strictEqual(renderFrame(sVig, 70, 150).metallicGlint, true, 'smuggling crate glint must fire');
  assert.strictEqual(renderFrame(sVig, 94, 150).crateOpenAmt, 0, 'smuggling crate lid must snap shut');
  assert.strictEqual(renderFrame(sVig, 120, 150).actorDir, -1, 'smuggling actor must slip back left');

  // plaza arson kindling pile
  const aPlaza = renderFrame({ category: 'arson', subtype: 'brush_arson', targetKind: 'brush', stageBackdrop: 'town_plaza', actor: snapA }, 80, 150);
  const aForest = renderFrame({ category: 'arson', subtype: 'brush_arson', targetKind: 'brush', stageBackdrop: 'forest', actor: snapA }, 80, 150);
  assert.strictEqual(aPlaza.arsonPropKind, 'stacked_kindling');
  assert.strictEqual(aForest.arsonPropKind, 'dry_brush');
  console.log('[PASS] 9. Storyboard Pack #2.5 (bribe, smuggling, plaza stacked kindling) OK');
}

console.log('\nALL v2.2.3b SOAK POLISH & HEATMAP CHECKS PASSED!');
