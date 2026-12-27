#!/usr/bin/env node
'use strict';

// v2.8.10 Verification Suite: Plain-English Terminology & Witty Villager Barks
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

// 1. Syntax check all src/*.js files
const allSrc = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
for (const f of allSrc) {
  new vm.Script(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), { filename: f });
}
console.log(`[PASS] 1. vm.Script syntax OK (${allSrc.length}/${allSrc.length} src/*.js)`);

// Load core runtime modules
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

// 2. Version bump & index.html cache-busting check
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.10', 'Sim.BUILD_VERSION must be v2.8.10');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(indexHtml.includes('<title>Illmanor — v2.8.10</title>'), 'index.html title must be v2.8.10');
assert(!indexHtml.includes('?v=295'), 'index.html must not contain stale ?v=295');
const v296Matches = indexHtml.match(/\?v=296/g) || [];
assert(v296Matches.length >= 25, `index.html should have 25+ ?v=296 references, got ${v296Matches.length}`);
console.log(`[PASS] 2. Version bump OK (v2.8.10 / ${v296Matches.length}x ?v=296)`);

// 3. Display-layer calling & council mappings (internal keys untouched)
assert(Sim.CALLINGS['Watchman'] && Sim.CALLINGS['Gravetender'] && Sim.CALLINGS['Hearth Priest'] && Sim.CALLINGS['Tavernkeep'], 'Internal calling keys must remain intact');
assert.strictEqual(Sim.getCallingDisplayName('Watchman'), 'Guard');
assert.strictEqual(Sim.getCallingDisplayName('Gravetender'), 'Undertaker');
assert.strictEqual(Sim.getCallingDisplayName('Hearth Priest'), 'Chaplain');
assert.strictEqual(Sim.getCallingDisplayName('Tavernkeep'), 'Bartender');
assert.strictEqual(Sim.getCouncilTitleDisplayName('Reeve'), 'Mayor');
assert.strictEqual(Sim.getCouncilTitleDisplayName('Warden'), 'Sheriff');
assert.strictEqual(Sim.getCouncilTitleDisplayName('Steward'), 'Treasurer');
assert.strictEqual(Sim.getCouncilTitleDisplayName('reeve'), 'Mayor');
console.log('[PASS] 3. Display-layer calling & council mappings verified (internal keys intact)');

// 4. Config display names & internal tile IDs
const T = Sim.CONFIG.TILES;
assert.strictEqual(T.MOOT_BENCH.id, 53);
assert.strictEqual(T.MOOT_BENCH.name, 'Town Hall Pew');
assert.strictEqual(T.HALL_CARPET.id, 54);
assert.strictEqual(T.HALL_CARPET.name, 'Town Hall Runner');
assert.strictEqual(T.PILLORY.id, 64);
assert.strictEqual(T.PILLORY.name, 'Stocks');
const pilloryPlaceable = Sim.CONFIG.PLACEABLES.find(p => p.id === 'pillory');
assert(pilloryPlaceable && pilloryPlaceable.name === 'Stocks' && pilloryPlaceable.shortName === 'Stocks', 'pillory placeable display name must be Stocks');
assert(Sim.ZONE_META[5].desc.includes('Town Hall') && Sim.ZONE_META[5].desc.includes('Town Jail') && Sim.ZONE_META[5].desc.includes('Stocks'));
console.log('[PASS] 4. Config display names updated while tile/placeable IDs remain unchanged');

// 5. DVR badges, deterministic pickTraitBark & zero-RNG Sim.pickBark
const origRandom = Math.random;
Math.random = () => { throw new Error('Math.random() must NOT be called by bark helpers!'); };
try {
  assert.strictEqual(Sim.DVR.resolveBadgeText('imprisoned', 'gaol_lockup'), 'TOWN JAIL');
  assert.strictEqual(Sim.DVR.resolveBadgeText('pillory_pelting', 'pillory_pelting'), 'STOCKS');
  assert.strictEqual(Sim.DVR.resolveBadgeText('tribunal', 'tribunal'), 'TRIAL');

  const sampleList = Object.freeze(['Alpha', 'Beta', 'Gamma']);
  const outA = Sim.pickBark(sampleList, { id: 3 }, { tickCount: 10 }, 0);
  const outB = Sim.pickBark(sampleList, { id: 3 }, { tickCount: 10 }, 0);
  assert.strictEqual(outA, outB, 'Sim.pickBark must be deterministic');
  const seen = new Set([
    Sim.pickBark(sampleList, { id: 1 }, { tickCount: 0 }),
    Sim.pickBark(sampleList, { id: 1 }, { tickCount: 1 }),
    Sim.pickBark(sampleList, { id: 1 }, { tickCount: 2 })
  ]);
  assert.strictEqual(seen.size, 3, 'Sim.pickBark should cycle across all variants');

  const b1 = Sim.DVR.pickTraitBark('pillory_pelting', { id: 2, name: 'Alden' }, { id: 5, name: 'Bram' }, { tick: 42 });
  const b2 = Sim.DVR.pickTraitBark('pillory_pelting', { id: 2, name: 'Alden' }, { id: 5, name: 'Bram' }, { tick: 42 });
  assert.strictEqual(b1, b2, 'pickTraitBark must be deterministic');
  assert(b1.length > 0);
  const jailBark = Sim.DVR.pickTraitBark('imprisoned', { id: 1, name: 'Alden' }, { id: 4, name: 'Bram' }, { subMode: 'remand', tick: 99 });
  assert(jailBark.toLowerCase().includes('jail'), `expected plain-English jail bark, got: ${jailBark}`);
} finally {
  Math.random = origRandom;
}
console.log('[PASS] 5. DVR badges, pickTraitBark & Sim.pickBark are 100% deterministic with zero Math.random()');

// 6. Save/load & getCouncilTitle internal key preservation
const world = new Sim.World(64, 48);
world.council.formed = true;
world.council.reeveId = 1;
world.council.wardenId = 2;
world.council.stewardId = 3;
assert.strictEqual(world.getCouncilTitle(1), 'Reeve');
assert.strictEqual(world.getCouncilTitle(2), 'Warden');
assert.strictEqual(world.getCouncilTitle(3), 'Steward');
const npc = new Sim.NPC(1, 10, 10, world);
npc.calling = 'Watchman';
npc.geniusRole = '';
npc.isImprisoned = false;
npc.isCondemned = false;
npc.isExiled = false;
npc.isOffMap = false;
npc.ageTicks = 999999; // Adult
npc.getStage = () => 'Adult';
assert.strictEqual(npc.getRoleLabel(), 'Guard', 'getRoleLabel should display Guard for Watchman');
assert.strictEqual(npc.calling, 'Watchman', 'internal npc.calling must remain Watchman');

const serialized = Sim.Save.serialize(world, [npc], [], 1, false, '');
const json = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
assert.strictEqual(json.npcs[0].calling, 'Watchman', 'Sim.Save must preserve internal calling key');
assert.strictEqual(json.world.council.reeveId, 1, 'Sim.Save must preserve council.reeveId');
console.log('[PASS] 6. Internal council/calling keys preserved through getRoleLabel() and Sim.Save.serialize()');

// 7. Automated Event-Tracker / Chronicle / Journal / Logger jargon audit across all src/*.js
const JARGON_RE = /\b(Reeve|Warden|Steward|Stone Gaol|Gaol|Moot Hall|Town Moot|MOOT SUMMONS|Tribunal|Pillory|Bedchamber|Larder|Sworn Bond|Betrothed|Watchman|Watchmen|Gravetender|Hearth Priest|Tavernkeep)\b/i;
const EMIT_RE = /\b(emitLog|world\.log|addJournal|Logger\.record|log)\s*\(/g;
const violations = [];
for (const f of allSrc) {
  const txt = fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
  const lines = txt.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*\/\//.test(line)) continue;
    EMIT_RE.lastIndex = 0;
    const m = EMIT_RE.exec(line);
    if (!m) continue;
    // Skip function definitions / non-call occurrences / console.log / world.js classifier
    if (/\bfunction\s+log\s*\(/.test(line) || /console\.log\(/.test(line)) continue;
    // Inspect this line and up to 2 continuation lines for string literals
    const chunk = lines.slice(i, i + 3).join('\n');
    const strRe = /`([^`]*)`|'([^']*)'|"([^"]*)"/g;
    let sm;
    while ((sm = strRe.exec(chunk)) !== null) {
      const val = sm[1] !== undefined ? sm[1] : (sm[2] !== undefined ? sm[2] : sm[3]);
      if (!val || val.length < 12) continue; // skip short category/subtype tags like 'TRIBUNAL', 'GAOL', 'reeve_pardon'
      if (JARGON_RE.test(val)) {
        // Ignore internal expression interpolations like ${...} (including nested template literals)
        const stripped = val.replace(/\$\{[^}]*\}?/g, '');
        if (JARGON_RE.test(stripped)) {
          violations.push(`${f}:${i + 1}: ${stripped.trim().slice(0, 140)}`);
        }
      }
    }
  }
}
assert.strictEqual(violations.length, 0, `Found archaic jargon in Event Tracker / Journal / Logger strings:\n${violations.join('\n')}`);
console.log('[PASS] 7. Event-Tracker, Chronicle, Journal & Logger jargon audit clean (0 violations)');

console.log('\nALL v2.8.10 TERMINOLOGY & BARKS CHECKS PASSED!');
