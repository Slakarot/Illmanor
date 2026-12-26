#!/usr/bin/env node
'use strict';

// v2.2.3a Storyboard Pack #2 Verification Suite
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

// Load required modules
const LOAD_ORDER = [
  'src/config.js',
  'src/logger.js',
  'src/traits.js',
  'src/appearances.js',
  'src/stage_renderer.js',
  'src/npc.js',
  'src/dvr.js'
];
for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
const Sim = global.Sim;
const SR = Sim.StageRenderer;
assert.strictEqual(Sim.BUILD_VERSION, 'v2.2.3a', 'BUILD_VERSION must be v2.2.3a');

function renderFrame(vig, frame, totalFrames) {
  const tel = {};
  const ctx = makeMockCtx();
  SR.drawStageScene(ctx, 512, 288, vig, frame / totalFrames, tel);
  return tel;
}

function collectStepIndices(vig, startF, endF, totalF) {
  const steps = new Set();
  for (let f = startF; f <= endF; f++) {
    const tel = renderFrame(vig, f, totalF);
    if (typeof tel.actorStepIdx === 'number') steps.add(tel.actorStepIdx);
  }
  return steps;
}

const snapA = { id: 1, name: 'Alden', calling: 'Gravetender', lookBits: Sim.Appearances.deriveLegacyLookBits(1, 'Alden'), hpBefore: 100, hpAfter: 100, maxHp: 100, forensicFlags: {} };
const snapB = { id: 2, name: 'Brenna', calling: 'Villager', lookBits: Sim.Appearances.deriveLegacyLookBits(2, 'Brenna'), hpBefore: 100, hpAfter: 70, maxHp: 100, forensicFlags: {} };

// 2. Scene 1: coroner_autopsy (155 frames)
{
  const vig = {
    category: 'forensics', subtype: 'coroner_autopsy', subMode: 'autopsy',
    stageBackdrop: 'stone_morgue', weather: 'Rain', isIndoors: true, isNight: true,
    actor: snapA, target: snapB, weaponUsed: 'stone_axe', verdict: 'AUTOPSY FILED'
  };
  const steps = collectStepIndices(vig, 0, 48, 155);
  assert.strictEqual(steps.size, 4, `autopsy walk must hit all 4 stepIdx values, got ${[...steps]}`);

  const f10 = renderFrame(vig, 10, 155);
  const f70 = renderFrame(vig, 70, 155);
  const f116 = renderFrame(vig, 116, 155);
  assert.strictEqual(f10.isIndoor, true);
  assert.strictEqual(f10.fullScreenWeatherDrawn, false, 'stone_morgue must not draw full-screen rain');
  assert.strictEqual(f10.slabRendered, true);
  assert.strictEqual(f10.deceasedHorizontal, true);
  assert.strictEqual(f10.coronerProp, 'lantern', 'Coroner must carry lantern on approach, never axe');
  for (let f = 0; f <= 155; f++) {
    const t = renderFrame(vig, f, 155);
    assert(t.coronerProp !== 'stone_axe' && t.coronerProp !== 'iron_axe', `Coroner must never hold axe (f=${f})`);
  }
  assert.strictEqual(f70.actorPose, 'crouch_rummage');
  assert.strictEqual(f70.lensGlint, true, 'lens glint must fire at f=70');
  assert.strictEqual(f116.waxSealSpark, true, 'red wax seal spark must fire at f=116');
  assert.strictEqual(f116.cameraShake, 1, '1px thud shake at f=116');
  console.log('[PASS] 2. autopsy (155f): slab + horizontal body, dry indoor, lantern->lens->wax seal, 4-frame walk OK');
}

// 3. Scene 2: tribunal (160 frames)
{
  const vigGuilty = {
    category: 'tribunal', stageBackdrop: 'moot_hall', weather: 'Snow', isIndoors: true, isNight: false,
    actor: snapA, target: snapB, official: snapA, // intentionally pass same ID as actor to verify no cloning!
    verdict: 'IMPRISONMENT', quorumRatio: 0.85
  };
  const steps = collectStepIndices(vigGuilty, 0, 45, 160);
  assert.strictEqual(steps.size, 4, `tribunal accuser walk must hit all 4 stepIdx values, got ${[...steps]}`);

  const f62 = renderFrame(vigGuilty, 62, 160);
  const f80 = renderFrame(vigGuilty, 80, 160);
  const f120 = renderFrame(vigGuilty, 120, 160);
  assert.strictEqual(f62.isIndoor, true);
  assert.strictEqual(f62.fullScreenWeatherDrawn, false, 'moot_hall must not draw full-screen snow');
  assert.strictEqual(f62.lecternRendered, true);
  assert.strictEqual(f62.magistrateDistinct, true, 'Magistrate must never clone Actor A');
  assert.notStrictEqual(f62.magistrateId, snapA.id);
  assert.strictEqual(f62.hitstopActive, true, 'gavel strike 1 hitstop at f=62');
  assert.strictEqual(f80.hitstopActive, true, 'gavel strike 2 hitstop at f=80');
  assert.strictEqual(f120.targetPose, 'stagger_kneel', 'guilty verdict must slump accused');

  const vigAcq = Object.assign({}, vigGuilty, { verdict: 'ACQUITTED', official: null });
  const f120a = renderFrame(vigAcq, 120, 160);
  assert.strictEqual(f120a.magistrateDistinct, true);
  assert.strictEqual(f120a.targetPose, 'cheer_hop', 'acquittal must celebrate in relief');
  console.log('[PASS] 3. tribunal (160f): central lectern + distinct Magistrate, double gavel hitstop, guilty/acquitted reactions OK');
}

// 4. Scene 3: eureka (150 frames)
{
  const vigBs = { category: 'eureka', subtype: 'eureka_blacksmith', discipline: 'Blacksmith', actor: snapA, weaponUsed: 'smith_hammer', stageBackdrop: 'wood_cabin', isIndoors: true };
  const f20 = renderFrame(vigBs, 20, 150);
  const f63 = renderFrame(vigBs, 63, 150);
  const f110 = renderFrame(vigBs, 110, 150);
  assert.strictEqual(f20.eurekaPropKind, 'anvil');
  assert.strictEqual(f20.actorPose, 'lunge_strike');
  assert.strictEqual(f63.starburstActive, true, 'golden starburst must fire f=56..82');
  assert.strictEqual(f63.actorHopDy, -2, '2px celebratory hop must fire');
  assert.strictEqual(f110.actorPose, 'raise_banner', 'mastery pose after landing');

  const fCult = renderFrame(Object.assign({}, vigBs, { discipline: 'Cultivator', stageBackdrop: 'homestead_yard', isIndoors: false }), 20, 150);
  const fAlch = renderFrame(Object.assign({}, vigBs, { discipline: 'Alchemist' }), 20, 150);
  assert.strictEqual(fCult.eurekaPropKind, 'furrow');
  assert.strictEqual(fAlch.eurekaPropKind, 'apothecary_bench');
  console.log('[PASS] 4. eureka (150f): 2-beat craft props (anvil/furrow/apothecary_bench), starburst + 2px hop, mastery pose OK');
}

// 5. Scene 4: extortion (160 frames)
{
  const vig = { category: 'extortion', subtype: 'extortion', stageBackdrop: 'town_plaza', actor: snapA, target: snapB, weaponUsed: 'stolen_loot' };
  const steps = collectStepIndices(vig, 0, 46, 160);
  assert.strictEqual(steps.size, 4, `extortion walk-in must hit all 4 stepIdx values, got ${[...steps]}`);

  const f10 = renderFrame(vig, 10, 160);
  const f60 = renderFrame(vig, 60, 160);
  const f88 = renderFrame(vig, 88, 160);
  const f140 = renderFrame(vig, 140, 160);
  assert.strictEqual(f10.pouchOwner, 'victim', 'coin pouch must NOT start in Actor A hand');
  assert.strictEqual(f60.targetX, 170, 'victim must recoil 4px to x=170');
  assert.strictEqual(f88.pouchOwner, 'transfer', 'coin pouch transfers mid-scene');
  assert(f88.pouchX > 126 && f88.pouchX < 154, `expected mid-transfer pouchX, got ${f88.pouchX}`);
  assert.strictEqual(f140.pouchOwner, 'actor');
  assert.strictEqual(f140.actorDir, -1, 'extortionist turns dir=-1 to strut off');
  assert(f140.actorX < 100, `expected strut walk-off x<100, got ${f140.actorX}`);
  console.log('[PASS] 5. extortion (160f): 4-frame swagger walk, recoil, mid-scene pouch transfer, strut walk-off OK');
}

// 6. Scene 5: cult_vigil (150 frames)
{
  const vig = { category: 'underworld', subtype: 'cult_vigil', subMode: 'cult_vigil', stageBackdrop: 'forest', isNight: true, actor: snapA, weaponUsed: 'wood_torch' };
  const steps = collectStepIndices(vig, 0, 50, 150);
  assert.strictEqual(steps.size, 4, `cult_vigil walk-in must hit all 4 stepIdx values, got ${[...steps]}`);

  const f25 = renderFrame(vig, 25, 150);
  const f75 = renderFrame(vig, 75, 150);
  const f102 = renderFrame(vig, 102, 150);
  const f135 = renderFrame(vig, 135, 150);
  assert.strictEqual(f25.actorPose, 'walk');
  assert.strictEqual(f75.actorPose, 'kneel_salute');
  assert.strictEqual(f75.shrinePulseActive, false);
  assert.strictEqual(f102.shrinePulseActive, true);
  assert.strictEqual(f102.cameraShake, 1);
  assert(f135.shrinePulseRadius > f102.shrinePulseRadius, 'shrine pulse ring must expand');
  console.log(`[PASS] 6. cult_vigil (150f): walk -> kneel_salute -> shrine pulse (${f102.shrinePulseRadius}->${f135.shrinePulseRadius}) + tremor OK`);
}

// 7. Scene 6: mugging (150 frames) + confirm larder_theft still routes separately
{
  const vig = { category: 'theft', subtype: 'mugging', subMode: 'mugging', stageBackdrop: 'town_plaza', actor: snapA, target: snapB, weaponUsed: 'none' };
  const steps = collectStepIndices(vig, 0, 38, 150);
  assert.strictEqual(steps.size, 4, `mugging sprint-in must hit all 4 stepIdx values, got ${[...steps]}`);

  const f20 = renderFrame(vig, 20, 150);
  const f42 = renderFrame(vig, 42, 150);
  const f56 = renderFrame(vig, 56, 150);
  const f75 = renderFrame(vig, 75, 150);
  const f125 = renderFrame(vig, 125, 150);
  assert.strictEqual(f20.actorPose, 'sprint');
  assert.strictEqual(f20.actorDir, 1);
  assert.strictEqual(f42.hitstopActive, true, '3-frame hitstop on shove');
  assert.strictEqual(f42.actorX, 136, '2-frame burst shove to 136');
  assert.strictEqual(f56.targetX, 174, 'victim staggered back to 174');
  assert.strictEqual(f75.sackCarry, true, 'mugger snatches food bundle');
  assert.strictEqual(f125.actorDir, -1, 'mugger reverses dir=-1 to flee');
  assert.strictEqual(f125.actorPose, 'sprint');
  assert(f125.actorX < 80, `expected mugger fleeing left x<80, got ${f125.actorX}`);

  // Confirm larder_theft was NOT shadowed by mugging
  const vigTheft = { category: 'theft', subtype: 'larder_theft', subMode: 'stealth', stageBackdrop: 'wood_cabin', actor: snapA };
  const fTheft = renderFrame(vigTheft, 70, 165);
  assert.strictEqual(fTheft.actorPose, 'crouch_rummage', 'larder_theft must remain intact');
  console.log('[PASS] 7. mugging (150f): sprint -> shove burst + hitstop -> snatch -> reverse sprint; larder_theft intact OK');
}

console.log('\nALL v2.2.3a STORYBOARD PACK #2 CHECKS PASSED!');
