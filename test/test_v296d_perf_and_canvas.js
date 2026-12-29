#!/usr/bin/env node
'use strict';

// Verification suite for v2.9.6d — scoreZoneSpreadBonus 10x Lag Fix & willReadFrequently Canvas Hint
// Usage: node test/test_v296d_perf_and_canvas.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.6d, index.html ?v=329, PATCH_NOTES[0]=v2.9.6d', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { Sim } = loadSim.createSimContext(964, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.9.6d');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v2.9.6d');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6d</title>'), 'index.html title must show v2.9.6d');
  const v329 = html.match(/\?v=329/g) || [];
  assert.ok(v329.length >= 33, `expected >= 33 ?v=329 tags, got ${v329.length}`);
  assert.strictEqual((html.match(/\?v=328/g) || []).length, 0, 'no stale ?v=328 tags should remain');
});

test('2. planIndustrialWorkshopSite + scoreZoneSpreadBonus completes in < 1 ms avg on populated Craft zone & rewards spacing', () => {
  const { Sim } = loadSim.createSimContext(965, { headless: true });
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const ub = world.unlockedBounds;
  const npcs = [];
  world._npcsRef = npcs;

  // Populate 20 mock estates + 20x15 Craft zone + active projects
  world.estates = [];
  for (let i = 0; i < 20; i++) {
    const ex = ub.minX + 6 + (i % 5) * 14;
    const ey = ub.minY + 6 + Math.floor(i / 5) * 12;
    world.estates.push({ id: i + 1, minX: ex, maxX: ex + 4, minY: ey, maxY: ey + 4 });
  }
  const craftX0 = ub.minX + 4;
  const craftY0 = ub.minY + 4;
  for (let y = craftY0; y < craftY0 + 15; y++) {
    for (let x = craftX0; x < craftX0 + 20; x++) {
      world.zoneGrid[y * world.w + x] = 3;
      world._zonedTileCount++;
    }
  }
  world.mootHallProject = { x0: ub.minX + 30, y0: ub.minY + 20, w: 9, h: 6 };
  const smith = new Sim.NPC(1, 'Thoren', world.spawnAnchorX, world.spawnAnchorY, { isFemale: 0 });
  smith.geniusRole = 'Blacksmith';
  smith.inventory.stone = 0;
  smith.inventory.wood = 0;
  npcs.push(smith);

  // Verify spacing preference (far open tile beats adjacent/overlapping tile)
  const e0 = world.estates[0];
  const scoreCramped = world.scoreZoneSpreadBonus(e0.minX - 1, e0.minY - 1, 3, 3, npcs);
  const scoreSpaced = world.scoreZoneSpreadBonus(ub.maxX - 8, ub.maxY - 8, 3, 3, npcs);
  assert.ok(scoreSpaced > scoreCramped + 20, `expected spaced (${scoreSpaced}) >> cramped (${scoreCramped})`);

  // Warmup JIT (5 calls)
  let firstSite = null;
  for (let w = 0; w < 5; w++) {
    world.tickCount++;
    firstSite = world.planIndustrialWorkshopSite('smithy', npcs, smith);
  }
  assert.ok(firstSite, 'expected valid smithy site in Craft zone');

  const runs = 20;
  let maxMs = 0;
  const tStart = process.hrtime.bigint();
  for (let i = 0; i < runs; i++) {
    world.tickCount++;
    const t0 = process.hrtime.bigint();
    const s = world.planIndustrialWorkshopSite('smithy', npcs, smith);
    const dtMs = Number(process.hrtime.bigint() - t0) / 1e6;
    if (dtMs > maxMs) maxMs = dtMs;
    assert.ok(s, `run ${i} expected site`);
  }
  const avgMs = (Number(process.hrtime.bigint() - tStart) / 1e6) / runs;
  console.log(`  [PERF] planIndustrialWorkshopSite avg=${avgMs.toFixed(3)} ms, max=${maxMs.toFixed(3)} ms`);
  assert.ok(avgMs < 1.0, `expected avg < 1.0 ms, got ${avgMs.toFixed(3)} ms`);
  assert.ok(maxMs < 2.0, `expected max < 2.0 ms, got ${maxMs.toFixed(3)} ms`);
});

test('3. stepBlacksmithDuty & tryBuildIndustrialWorkshop cache sites and throttle failed scans with 180-tick cooldown', () => {
  const { Sim } = loadSim.createSimContext(966, { headless: true });
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const smith = new Sim.NPC(1, 'Garrett', world.spawnAnchorX, world.spawnAnchorY, { isFemale: 0 });
  smith.geniusRole = 'Blacksmith';
  smith.hunger = 95;
  smith.warmth = 95;
  smith.inventory.stone = 0;
  smith.inventory.wood = 0;
  smith.tool = 'iron_axe';
  npcs.push(smith);

  let planCalls = 0;
  const origPlan = world.planIndustrialWorkshopSite.bind(world);
  world.planIndustrialWorkshopSite = function wrappedPlan(...args) {
    planCalls++;
    return origPlan(...args);
  };

  // Call 1 plans and caches; Call 2 reuses cache without re-scanning
  world.tickCount = 100;
  smith.stepBlacksmithDuty(world, npcs, null);
  assert.strictEqual(planCalls, 1, 'initial smithy duty should plan once');
  world.tickCount = 101;
  smith.stepBlacksmithDuty(world, npcs, null);
  assert.strictEqual(planCalls, 1, 'cached smithy site must prevent re-scan on next tick');

  // Force failed scan -> retry cooldown blocks re-scan for 180 ticks
  smith._smithySite = null;
  smith._smithyPlanRetryTick = 0;
  world.planIndustrialWorkshopSite = function failPlan() {
    planCalls++;
    return null;
  };
  world.tickCount = 200;
  smith.stepBlacksmithDuty(world, npcs, null);
  assert.strictEqual(planCalls, 2);
  assert.strictEqual(smith._smithyPlanRetryTick, 380);
  world.tickCount = 250;
  smith.stepBlacksmithDuty(world, npcs, null);
  assert.strictEqual(planCalls, 2, 'failed scan must stay on cooldown');

  // Tier 2 workshop failed-scan cooldown
  world.stats.storedHardwood = 20;
  world.stats.storedAshlar = 20;
  smith.calling = 'Mason';
  smith.inventory.hardwood = 20;
  smith.inventory.ashlar = 20;
  let wsCalls = 0;
  world.planIndustrialWorkshopSite = function failWs() {
    wsCalls++;
    return null;
  };
  world.tickCount = 300;
  smith.tryBuildIndustrialWorkshop(world, npcs, null);
  assert.strictEqual(wsCalls, 1);
  world.tickCount = 350;
  smith.tryBuildIndustrialWorkshop(world, npcs, null);
  assert.strictEqual(wsCalls, 1, 'workshop failed scan must stay on cooldown');
});

test('4. stage_renderer.js sets willReadFrequently:true on offscreen pixel-readback buffers & renderer*.js has 0 getImageData calls', () => {
  const srCode = fs.readFileSync(path.join(ROOT, 'src', 'stage_renderer.js'), 'utf8');
  assert.ok(
    srCode.includes("_actorBuf.getContext('2d', { willReadFrequently: true })"),
    '_actorBuf must request { willReadFrequently: true }'
  );
  assert.ok(
    srCode.includes("_tmpBuf.getContext('2d', { willReadFrequently: true })"),
    '_tmpBuf must request { willReadFrequently: true }'
  );
  for (const rel of ['renderer.js', 'renderer_sprites.js', 'renderer_overlays.js']) {
    const code = fs.readFileSync(path.join(ROOT, 'src', rel), 'utf8');
    assert.strictEqual(code.includes('getImageData'), false, `${rel} must not call getImageData`);
    assert.strictEqual(code.includes('applySilhouetteOutline'), false, `${rel} must not invoke applySilhouetteOutline`);
  }
});
