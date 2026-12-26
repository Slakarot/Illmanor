#!/usr/bin/env node
'use strict';

// v2.2.3 Consolidation Verification Suite
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

// Minimal mock canvas context that records draw calls & pixel fills for stage verification
function makeMockCtx() {
  const ops = [];
  return {
    ops,
    imageSmoothingEnabled: true,
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    font: '10px monospace',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    translate() {},
    scale() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    fill() {},
    stroke() {},
    clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {},
    drawImage() {},
    fillRect(x, y, w, h) {
      ops.push({ x: x | 0, y: y | 0, w: w | 0, h: h | 0, col: String(this.fillStyle) });
    }
  };
}

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  createElement: () => ({ width: 256, height: 144, getContext: () => makeMockCtx() })
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

// 1. Verify all src/*.js parse cleanly via vm.Script
const allSrc = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
for (const f of allSrc) {
  const code = fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
  new vm.Script(code, { filename: f });
}
console.log(`[PASS] 1. vm.Script syntax OK (${allSrc.length}/${allSrc.length} src/*.js)`);

// Load headless simulation modules in index.html order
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
assert.strictEqual(Sim.BUILD_VERSION, 'v2.2.3', 'BUILD_VERSION must be v2.2.3');

// 2. Verify zero stray references to migrated cooldown fields
const legacyKeys = Sim.CD_LEGACY_KEYS.map(p => p[0]);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const legacyRe = new RegExp('\\b(' + legacyKeys.map(esc).join('|') + ')\\b');
const strayHits = [];
for (const f of allSrc) {
  const lines = fs.readFileSync(path.join(ROOT, 'src', f), 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (f === 'npc.js' && line.includes('Sim.CD.')) return;
    if (legacyRe.test(line)) strayHits.push(`${f}:${idx + 1}: ${line.trim()}`);
  });
}
assert.strictEqual(strayHits.length, 0, `Stray legacy cooldown references found:\n${strayHits.join('\n')}`);
console.log(`[PASS] 2. Zero stray references across ${allSrc.length} files for all ${legacyKeys.length} migrated Sim.CD slots`);

// Helper to build a minimal valid test world
function makeWorld() {
  Sim.DVR.reset();
  const w = new Sim.World(null, { mapArchetype: 'classic_valley' });
  w.tickCount = 500;
  w.day = 5;
  w.hour = 12;
  return w;
}

// 3. Verify Int32Array _cd, helpers, and Sim.Save round-trip + legacy save migration
{
  const w = makeWorld();
  const a = new Sim.NPC(1, 'Alden', 20, 20, { ageDays: 20, isFemale: 0 });
  const b = new Sim.NPC(2, 'Brenna', 21, 20, { ageDays: 20, isFemale: 1 });
  assert(a._cd instanceof Int32Array, 'npc._cd must be Int32Array');
  assert.strictEqual(a._cd.length, Sim.CD.COUNT, 'npc._cd length must equal Sim.CD.COUNT');
  assert.strictEqual(a.onCd(Sim.CD.FIRE_RETRY, 500), false);
  a.setCd(Sim.CD.FIRE_RETRY, 560);
  a.extendCd(Sim.CD.FIRE_RETRY, 530); // must not shorten
  assert.strictEqual(a._cd[Sim.CD.FIRE_RETRY], 560);
  a.extendCd(Sim.CD.FIRE_RETRY, 610);
  assert.strictEqual(a.onCd(Sim.CD.FIRE_RETRY, 609), true);
  assert.strictEqual(a.onCd(Sim.CD.FIRE_RETRY, 610), false);
  a.setCd(Sim.CD.PEACEMAKER_LOCK, 777);
  a.setCd(Sim.CD.BRAWL_PACIFIED, 888);

  const npcs = [a, b];
  w._npcsRef = npcs;
  const saved = Sim.Save.serialize(w, npcs, 'test');
  assert(Array.isArray(saved.npcs[0]._cd), 'serialized _cd must be plain array');
  assert.strictEqual(saved.npcs[0]._cd.length, Sim.CD.COUNT);

  const loaded = Sim.Save.deserialize(saved);
  const la = loaded.npcs[0];
  assert(la._cd instanceof Int32Array && la._cd.length === Sim.CD.COUNT);
  assert.strictEqual(la._cd[Sim.CD.FIRE_RETRY], 610);
  assert.strictEqual(la._cd[Sim.CD.PEACEMAKER_LOCK], 777);
  assert.strictEqual(la._cd[Sim.CD.BRAWL_PACIFIED], 888);

  // Legacy pre-v2.2.3 save migration test (no _cd array, old named properties present)
  delete saved.npcs[0]._cd;
  saved.npcs[0]._herbDeliverCdUntil = 912;
  saved.npcs[0]._fireRetryCooldownTick = 945;
  const loadedLegacy = Sim.Save.deserialize(saved);
  const lla = loadedLegacy.npcs[0];
  assert(lla._cd instanceof Int32Array && lla._cd.length === Sim.CD.COUNT);
  assert.strictEqual(lla._cd[Sim.CD.HERB_DELIVER], 912);
  assert.strictEqual(lla._cd[Sim.CD.FIRE_RETRY], 945);
  assert.strictEqual(lla._cd[Sim.CD.BRAWL_PACIFIED], 0, 'new slot zero-filled on legacy save');
  assert.strictEqual(Object.prototype.hasOwnProperty.call(lla, '_herbDeliverCdUntil'), false, 'legacy prop must not attach');
  console.log('[PASS] 3. npc._cd Int32Array + helpers + Sim.Save round-trip & legacy migration OK');
}

// 4. Verify zero-overhead world._intentTrace gating
{
  const w = makeWorld();
  const a = new Sim.NPC(1, 'Alden', 30, 30, { ageDays: 20, isFemale: 0 });
  const b = new Sim.NPC(2, 'Brenna', 31, 30, { ageDays: 20, isFemale: 1 });
  a.warmth = 32;
  a.hunger = 55;
  a.action = 'Warming by campfire';
  const npcs = [a, b];
  w._npcsRef = npcs;

  // Unselected: MUST perform ZERO writes
  w.selectedNpcId = 0;
  w._intentTraceNpcId = 999;
  w._intentTraceCount = 0;
  a.moveCooldown = 0;
  a.step(w, npcs, w.log);
  assert.strictEqual(w._intentTraceNpcId, 999, 'unselected NPC must not touch _intentTraceNpcId');
  assert.strictEqual(w._intentTraceCount, 0, 'unselected NPC must not push intent trace');

  // Selected different NPC: MUST still perform ZERO writes
  w.selectedNpcId = b.id;
  a.moveCooldown = 0;
  a.step(w, npcs, w.log);
  assert.strictEqual(w._intentTraceNpcId, 999, 'non-matching selectedNpcId must not touch trace');

  // Selected matching NPC: MUST populate selected + runner-up/blocked entries
  w.selectedNpcId = a.id;
  a.moveCooldown = 0;
  a.step(w, npcs, w.log);
  assert.strictEqual(w._intentTraceNpcId, a.id);
  assert(w._intentTraceCount >= 2 && w._intentTraceCount <= 4, `expected 2..4 trace entries, got ${w._intentTraceCount}`);
  assert.strictEqual(w._intentTrace[0].status, 'selected', 'first trace entry must be selected intent');
  assert(w._intentTrace[0].label.length > 0 && w._intentTrace[0].reason.length > 0);
  console.log(`[PASS] 4. Intent Provenance zero-overhead gating OK (${w._intentTraceCount} entries when selected, 0 writes unselected)`);
}

// 5. Verify PEACEMAKER! clears brawl state & blocks duplicate breakups on same pair
{
  const w = makeWorld();
  const f1 = new Sim.NPC(1, 'Alden', 40, 40, { ageDays: 22, isFemale: 0, traits: ['brawler'] });
  const f2 = new Sim.NPC(2, 'Brenna', 41, 40, { ageDays: 22, isFemale: 1, traits: ['brawler'] });
  const pm = new Sim.NPC(3, 'Cael', 41, 41, { ageDays: 30, isFemale: 0, traits: ['peacemaker'] });
  f1.combatTargetId = f2.id; f1.combatTimer = 30; f1.isNonLethalBrawl = true; f1.isTavernBrawl = true;
  f2.combatTargetId = f1.id; f2.combatTimer = 30; f2.isNonLethalBrawl = true; f2.isTavernBrawl = true;
  const npcs = [f1, f2, pm];
  w._npcsRef = npcs;
  const logs = [];
  const capLog = (msg, cat, meta) => logs.push({ msg, cat, meta });

  const first = pm.tryPeacemakerIntervene(w, npcs, capLog);
  assert.strictEqual(first, true, 'first peacemaker intervene must succeed');
  assert.strictEqual(f1.combatTargetId, 0);
  assert.strictEqual(f2.combatTargetId, 0);
  assert.strictEqual(f1.isNonLethalBrawl, false);
  assert.strictEqual(f2.isNonLethalBrawl, false);
  assert.strictEqual(f1.isTavernBrawl, false);
  assert.strictEqual(f2.isTavernBrawl, false);
  assert.strictEqual(f1.onCd(Sim.CD.BRAWL_PACIFIED, w.tickCount), true);
  assert.strictEqual(f2.onCd(Sim.CD.BRAWL_PACIFIED, w.tickCount), true);
  assert.strictEqual(pm.onCd(Sim.CD.PEACEMAKER_LOCK, w.tickCount), true);

  // Even if fighters' flags get re-set immediately, duplicate intervention must be blocked
  f1.combatTargetId = f2.id; f1.isNonLethalBrawl = true;
  f2.combatTargetId = f1.id; f2.isNonLethalBrawl = true;
  assert.strictEqual(pm.tryPeacemakerIntervene(w, npcs, capLog), false, 'duplicate peacemaker intervene must be blocked');
  assert.strictEqual(logs.filter(l => l.msg.includes('PEACEMAKER!')).length, 1);
  console.log('[PASS] 5. PEACEMAKER! brawl clear + BRAWL_PACIFIED + PEACEMAKER_LOCK OK');
}

// 6. Verify Cultist shrine scatter & staggered night-hash attendance
{
  const w = makeWorld();
  w.hour = 1.5;
  w.day = 5;
  const soc = { id: 1, type: 'cult', name: 'Ashen Veil', active: true, hqX: 40, hqY: 40, memberIds: [1, 2, 3, 4], exposedMemberIds: [], lastVigilDay: 0 };
  w.societies = [soc];
  const npcs = [
    new Sim.NPC(1, 'A', 40, 40, { ageDays: 24 }),
    new Sim.NPC(2, 'B', 42, 41, { ageDays: 24 }),
    new Sim.NPC(3, 'C', 43, 39, { ageDays: 24 }),
    new Sim.NPC(4, 'D', 38, 42, { ageDays: 24 }),
    new Sim.NPC(5, 'Witness', 41, 40, { ageDays: 28 })
  ];
  for (let i = 0; i < 4; i++) {
    npcs[i].societyId = 1;
    npcs[i].societyType = 'cult';
    npcs[i].societyRank = i === 0 ? 'leader' : 'member';
  }
  w._npcsRef = npcs;
  w.exposeSocietyMember(npcs[0], npcs[4], 'caught_at_shrine', w.log);
  const dirs = new Set();
  for (let i = 0; i < 4; i++) {
    assert(npcs[i].fleeTarget, `cultist ${i + 1} within 8 tiles must scatter`);
    assert(npcs[i].onCd(Sim.CD.SOCIETY, w.tickCount), `cultist ${i + 1} must get society cooldown`);
    const dx = Math.sign(npcs[i].fleeTarget.x - npcs[i].x);
    const dy = Math.sign(npcs[i].fleeTarget.y - npcs[i].y);
    dirs.add(`${dx},${dy}`);
  }
  assert(dirs.size >= 3, `expected distinct scatter directions, got ${dirs.size}`);

  // Staggered night-hash roll for 4 far-off cultists on ordinary night (same bank, clear grass path)
  const w2 = makeWorld();
  w2.hour = 1.5;
  w2.day = 7;
  for (let gy = 8; gy <= 22; gy++) {
    for (let gx = 20; gx <= 48; gx++) {
      w2.grid[gy][gx] = w2.createTile(Sim.CONFIG.TILES.GRASS);
    }
  }
  const soc2 = { id: 2, type: 'cult', name: 'Dusk Circle', active: true, hqX: 44, hqY: 16, memberIds: [1, 2, 3, 4], exposedMemberIds: [], lastVigilDay: 0 };
  w2.societies = [soc2];
  const far = [
    new Sim.NPC(1, 'C1', 26, 16, { ageDays: 24 }),
    new Sim.NPC(2, 'C2', 27, 16, { ageDays: 24 }),
    new Sim.NPC(3, 'C3', 28, 16, { ageDays: 24 }),
    new Sim.NPC(4, 'C4', 29, 16, { ageDays: 24 })
  ];
  far.forEach((m, idx) => { m.societyId = 2; m.societyType = 'cult'; m.societyRank = idx === 0 ? 'leader' : 'member'; });
  w2._npcsRef = far;
  let attending = 0;
  for (const m of far) {
    if (m.stepCultVigil(w2, far, w2.log)) attending++;
  }
  assert(attending >= 1 && attending <= 2, `expected 1..2 cult attendees on ordinary night, got ${attending}`);
  console.log(`[PASS] 6. Shrine scatter (${dirs.size} distinct dirs) & staggered attendance (${attending}/4) OK`);
}

// 7. Verify "pilfering stores", "mugged", and same-tick high-priority crime DVR bindings
{
  const w = makeWorld();
  const thief = new Sim.NPC(1, 'Thief', 50, 50, { ageDays: 25, isFemale: 0, traits: ['covetous'] });
  const vic = new Sim.NPC(2, 'Victim', 51, 50, { ageDays: 25, isFemale: 1 });
  const npcs = [thief, vic];
  w._npcsRef = npcs;
  thief.hunger = 15;
  thief.dna.aggression = 0.8;
  thief.dna.empathy = 0.1;
  thief.trust[vic.id] = -0.3;
  vic.inventory.berries = 2;
  const logs = [];
  const capLog = (msg, cat, meta) => logs.push({ msg, cat, meta });

  // Mugging emits vignetteId > 0
  thief.tryDesperationCrime(w, npcs, capLog);
  const mugLog = logs.find(l => l.msg.includes('mugged'));
  assert(mugLog && mugLog.meta && mugLog.meta.vignetteId > 0, '"mugged" log must carry vignetteId > 0');

  // "pilfering stores" emits vignetteId > 0 even when alertWitnessesAndDefenders called with default vigId=0
  const wit = new Sim.NPC(3, 'Bystander', 52, 50, { ageDays: 28, isFemale: 1, traits: ['pacifist'] });
  thief.alertWitnessesAndDefenders(w, [thief, wit], 99, 50, 50, true, capLog, 0);
  const pilfLog = logs.find(l => l.msg.includes('pilfering stores'));
  assert(pilfLog && pilfLog.meta && pilfLog.meta.vignetteId > 0, '"pilfering stores" log must carry vignetteId > 0');

  // Multiple same-tick high-priority crimes are never throttled
  const cats = ['theft', 'mugging', 'murder', 'arson'];
  const ids = cats.map(cat => {
    const v = Sim.DVR.recordVignette(w, { category: cat, x: 50, y: 50, actor: thief, target: vic });
    return v && v.id;
  });
  assert(ids.every(id => id > 0), 'all same-tick high-priority crimes must return vignetteId > 0');
  assert.strictEqual(new Set(ids).size, cats.length, 'all same-tick crimes must receive distinct IDs');
  console.log('[PASS] 7. DVR bindings ("mugged", "pilfering stores", same-tick high-priority crimes) OK');
}

// 8. Verify named brawl banners & clan flag pixel sigils
{
  const bLeft = Sim.StageRenderer.resolveBrawlBanner({
    category: 'tavern_brawl',
    actor: { name: 'Alden', hpAfter: 72 },
    target: { name: 'Baird', hpAfter: 24 },
    verdict: 'BRAWL WON'
  }, true);
  const bRight = Sim.StageRenderer.resolveBrawlBanner({
    category: 'boundary_brawl',
    actor: { name: 'Alden', hpAfter: 18 },
    target: { name: 'Baird', hpAfter: 66 },
    verdict: 'DEFEATED'
  }, false);
  const bKo = Sim.StageRenderer.resolveBrawlBanner({
    category: 'tavern_brawl',
    actor: { name: 'Alden', hpAfter: 60 },
    target: { name: 'Baird', hpAfter: 0 },
    verdict: ''
  }, true);
  assert.strictEqual(bLeft, 'ALDEN PREVAILS');
  assert.strictEqual(bRight, 'ALDEN DRIVEN BACK');
  assert.strictEqual(bKo, 'BAIRD DEFEATED');

  const sigSun = Sim.StageRenderer.resolveClanSigilKind('Sunstone Pact');
  const sigIron = Sim.StageRenderer.resolveClanSigilKind('Ironforge Kin');
  const sigFb = Sim.StageRenderer.resolveClanSigilKind('Quiet Valefolk');
  assert.strictEqual(sigSun, 'sun_gem');
  assert.strictEqual(sigIron, 'anvil_hammer');
  assert(['chevron', 'lozenge', 'cross'].includes(sigFb), `unexpected fallback sigil: ${sigFb}`);

  const c1 = makeMockCtx();
  const c2 = makeMockCtx();
  const c3 = makeMockCtx();
  Sim.StageRenderer.drawClanStandard(c1, 100, 120, '#38bdf8', 1, 0.5, 'Sunstone Pact', '#e0f2fe');
  Sim.StageRenderer.drawClanStandard(c2, 100, 120, '#f59e0b', 1, 0.5, 'Ironforge Kin', '#fef3c7');
  Sim.StageRenderer.drawClanStandard(c3, 100, 120, '#10b981', 1, 0.5, 'Quiet Valefolk', '#d1fae5');
  assert(c1.ops.length > 6 && c2.ops.length > 6 && c3.ops.length > 6);
  assert.notStrictEqual(JSON.stringify(c1.ops), JSON.stringify(c2.ops), 'Sunstone and Ironforge flags must differ visually');
  assert.notStrictEqual(JSON.stringify(c1.ops), JSON.stringify(c3.ops), 'Sunstone and fallback flags must differ visually');
  console.log(`[PASS] 8. Named brawl banners (${bLeft} / ${bRight} / ${bKo}) & clan sigils (${sigSun}, ${sigIron}, ${sigFb}) OK`);
}

console.log('\nALL v2.2.3 CONSOLIDATION CHECKS PASSED!');
