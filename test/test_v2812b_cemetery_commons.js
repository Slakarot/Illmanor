#!/usr/bin/env node
'use strict';

// v2.8.12b Verification Suite: Expanded Civic Cemetery & Commons Zone Routing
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
  'src/dvr.js',
  'src/renderer.js'
];
for (const rel of LOAD_ORDER) {
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;
const T = Sim.CONFIG.TILES;
const Z = Sim.ZONES;

// 2. Version bump & index.html cache-busting check
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.12b', 'BUILD_VERSION must be v2.8.12b');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(indexHtml.includes('<title>Illmanor — v2.8.12b</title>'), 'index.html title must be v2.8.12b');
const v300Matches = indexHtml.match(/\?v=300/g) || [];
assert.strictEqual(v300Matches.length, 25, `Expected 25x ?v=300 in index.html, got ${v300Matches.length}`);
console.log('[PASS] 2. Version v2.8.12b & 25x ?v=300 verified');

// Helper: create a clean open-grass world with zero water/cliffs so landCompGrid connects everywhere
function makeOpenWorld() {
  const w = new Sim.World();
  w.w = 112;
  w.h = 68;
  const total = w.w * w.h;
  w.grid = [];
  for (let y = 0; y < w.h; y++) {
    const row = [];
    for (let x = 0; x < w.w; x++) {
      row.push(w.createTile(T.GRASS));
    }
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
  w.landCompGrid = new Uint8Array(total);
  w.lightGrid = new Uint8Array(total);
  w.porchLanternGrid = new Uint8Array(total);
  w._zonedTileCount = 0;
  w.cemetery = null;
  w.estates = [];
  w.estateHistory = {};
  w.fishShoals = [];
  w._clanCenterCount = 1;
  w._clanCenterX = new Float32Array([56]);
  w._clanCenterY = new Float32Array([20]);
  w.updateClanCenters = () => {
    w._clanCenterCount = 1;
    w._clanCenterX[0] = 56;
    w._clanCenterY[0] = 20;
  };
  w.isTileInAnyCivicZone = () => false;
  w.isTileInCultivatorPlotZone = () => false;
  w.overlapsAnyPlannedProject = () => false;
  w.recalculateLandConnectivity();
  return w;
}

// 3. scoreFootprintForZone(..., 'cemetery') unit check
{
  const w = makeOpenWorld();
  w.paintZoneRect(10, 10, 19, 19, Z.COMMONS);
  w.paintZoneRect(22, 10, 31, 19, Z.MUNICIPAL);
  w.paintZoneRect(34, 10, 43, 19, Z.PLAZA);
  w.paintZoneRect(46, 10, 55, 19, Z.ESTATES);
  w.paintZoneRect(58, 10, 67, 19, Z.CRAFT);

  const zCom = w.scoreFootprintForZone(11, 11, 8, 6, 'cemetery');
  assert.strictEqual(zCom.restricted, false, 'Commons must NOT be restricted for cemetery');
  assert.ok(zCom.bonus > 200, `Commons should have strong positive bonus, got ${zCom.bonus}`);

  const zUnz = w.scoreFootprintForZone(75, 11, 8, 6, 'cemetery');
  assert.strictEqual(zUnz.restricted, false, 'Unzoned must NOT be restricted for cemetery');
  assert.strictEqual(zUnz.bonus, 0, `Unzoned should have neutral bonus 0, got ${zUnz.bonus}`);

  for (const [label, x0, zoneId] of [
    ['Municipal', 23, Z.MUNICIPAL],
    ['Plaza', 35, Z.PLAZA],
    ['Estates', 47, Z.ESTATES],
    ['Craft', 59, Z.CRAFT]
  ]) {
    const zf = w.scoreFootprintForZone(x0, 11, 8, 6, 'cemetery');
    assert.strictEqual(zf.restricted, true, `${label} (${zoneId}) must be hard-rejected for cemetery`);
    assert.strictEqual(zf.encroachedZone, zoneId, `${label} encroachedZone mismatch`);
    assert.ok(zf.bonus < 0, `${label} bonus should be negative, got ${zf.bonus}`);
  }
  console.log('[PASS] 3. scoreFootprintForZone(..., "cemetery") rewards Commons, allows Unzoned, rejects M/P/E/C');
}

// 4. Far-corner Commons routing & primary 8x6 / 7x7 footprint
{
  const w = makeOpenWorld();
  // Paint Municipal around the village hub (56, 20)
  w.paintZoneRect(40, 8, 72, 32, Z.MUNICIPAL);
  // Paint a Commons (4) patch in a far corner (96..107, 52..62)
  w.paintZoneRect(96, 52, 107, 62, Z.COMMONS);
  w.recalculateLandConnectivity();

  const cem = w.consecrateCivicCemetery([], null, null);
  assert.ok(cem, 'Cemetery should be consecrated');
  const isPrimary = (cem.w === 8 && cem.h === 6) || (cem.w === 7 && cem.h === 7);
  assert.ok(isPrimary, `Expected primary 8x6 or 7x7 cemetery, got ${cem.w}x${cem.h}`);
  assert.ok(cem.x0 >= 96 && cem.x0 + cem.w - 1 <= 107 && cem.y0 >= 52 && cem.y0 + cem.h - 1 <= 62,
    `Expected cemetery inside far-corner Commons (96..107, 52..62), got (${cem.x0},${cem.y0}) ${cem.w}x${cem.h}`);
  assert.ok(cem.slots.length >= 24, `Expected >= 24 interior grave slots, got ${cem.slots.length}`);

  // Verify zero overlap with forbidden zones and cemeteryGrid stamped cleanly (1 interior, 2 border)
  for (let y = cem.y0 - 1; y <= cem.y0 + cem.h; y++) {
    for (let x = cem.x0 - 1; x <= cem.x0 + cem.w; x++) {
      const inside = (x >= cem.x0 && x < cem.x0 + cem.w && y >= cem.y0 && y < cem.y0 + cem.h);
      assert.strictEqual(w.cemeteryGrid[y * w.w + x], inside ? 1 : 2, `cemeteryGrid stamp mismatch at (${x},${y})`);
      if (inside) {
        assert.strictEqual(w.zoneGrid[y * w.w + x], Z.COMMONS, `Interior tile (${x},${y}) must be Commons`);
      }
    }
  }
  console.log(`[PASS] 4. Far-corner Commons routing placed ${cem.w}x${cem.h} cemetery at (${cem.x0},${cem.y0}) with ${cem.slots.length} slots`);
}

// 5. Resource-cluster preference inside Commons (open meadow beats dense berry/herb grove)
{
  const w = makeOpenWorld();
  w.paintZoneRect(10, 40, 42, 56, Z.COMMONS);
  // Fill closer right half (x=27..42) with dense berry bushes & herbs
  for (let y = 40; y <= 56; y++) {
    for (let x = 27; x <= 42; x++) {
      w.setTile(x, y, ((x + y) % 2 === 0) ? T.BERRY_BUSH : T.HERB_PATCH);
    }
  }
  w.recalculateLandConnectivity();

  const cem = w.consecrateCivicCemetery([], null, null);
  assert.ok(cem, 'Cemetery should be consecrated inside Commons');
  assert.ok(cem.x0 + cem.w - 1 <= 26,
    `Expected cemetery on open grass meadow half (x <= 26) instead of berry/herb grove, got (${cem.x0},${cem.y0}) ${cem.w}x${cem.h}`);
  console.log(`[PASS] 5. Open meadow Commons (${cem.x0},${cem.y0}) chosen over dense berry/herb grove`);
}

// 6. Forbidden-zone hard rejection & Unzoned outskirts fallback (no Commons painted)
{
  const w = makeOpenWorld();
  // Blanket the whole hub area in all 4 forbidden zones (no Commons anywhere)
  w.paintZoneRect(24, 6, 48, 34, Z.PLAZA);
  w.paintZoneRect(49, 6, 68, 34, Z.MUNICIPAL);
  w.paintZoneRect(69, 6, 88, 34, Z.ESTATES);
  w.paintZoneRect(24, 35, 88, 48, Z.CRAFT);
  w.recalculateLandConnectivity();

  const cem = w.consecrateCivicCemetery([], null, null);
  assert.ok(cem, 'Cemetery should fall back to Unzoned outskirts');
  const isPrimary = (cem.w === 8 && cem.h === 6) || (cem.w === 7 && cem.h === 7);
  assert.ok(isPrimary, `Expected primary 8x6 or 7x7 fallback cemetery, got ${cem.w}x${cem.h}`);
  for (let y = cem.y0; y < cem.y0 + cem.h; y++) {
    for (let x = cem.x0; x < cem.x0 + cem.w; x++) {
      const z = w.zoneGrid[y * w.w + x];
      assert.strictEqual(z, 0, `Unzoned fallback cemetery overlapped forbidden zone ${z} at (${x},${y})`);
    }
  }
  console.log(`[PASS] 6. Forbidden zones hard-rejected; placed ${cem.w}x${cem.h} cemetery in Unzoned outskirts (${cem.x0},${cem.y0})`);
}

// 7. Commons tooltip strings in src/config.js & index.html mention Civic Cemetery
{
  const desc = Sim.ZONE_META[Z.COMMONS].desc;
  assert.ok(/Civic Cemetery/i.test(desc), `ZONE_META[4].desc must mention Civic Cemetery, got: ${desc}`);
  const btnMatch = indexHtml.match(/data-zone-tool="4"[^>]*title="([^"]+)"/);
  assert.ok(btnMatch && /Civic Cemetery/i.test(btnMatch[1]), 'index.html Commons button title must mention Civic Cemetery');
  console.log('[PASS] 7. Commons / Preserve tooltips mention Civic Cemetery');
}

console.log('\nALL v2.8.12b CEMETERY & COMMONS TESTS PASSED (7/7)');
