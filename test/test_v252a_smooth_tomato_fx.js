#!/usr/bin/env node
'use strict';

// test_v252a_smooth_tomato_fx.js — Verification suite for v2.5.2a render-rate pillory tomato projectiles
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

// Minimal headless browser globals
global.window = global;
global.performance = { now: () => 0 };
global.document = {
  getElementById: () => null,
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const SRC_ORDER = [
  'src/config.js',
  'src/meta.js',
  'src/logger.js',
  'src/audio.js',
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
  'src/renderer.js',
  'src/ui.js',
  'src/main.js'
];

// 1. Parse all 24 src/*.js files cleanly with vm.Script
for (const rel of SRC_ORDER) {
  const full = path.join(ROOT, rel);
  const code = fs.readFileSync(full, 'utf8');
  new vm.Script(code, { filename: full });
}
console.log(`PASS 1: All ${SRC_ORDER.length}/${SRC_ORDER.length} src/*.js files parsed cleanly with vm.Script`);

// 2. Load simulation + renderer modules (exclude main.js auto-boot)
for (const rel of SRC_ORDER) {
  if (rel === 'src/main.js' || rel === 'src/ui.js') continue;
  const full = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const Sim = global.Sim;

// Check version & index.html cache-busting tags
assert.strictEqual(Sim.BUILD_VERSION, 'v2.5.2a', `Expected Sim.BUILD_VERSION === 'v2.5.2a', got ${Sim.BUILD_VERSION}`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('<title>Illmanor — v2.5.2a</title>'), 'index.html title must be v2.5.2a');
assert(html.includes('style.css?v=263'), 'index.html style.css must use ?v=263');
for (const rel of SRC_ORDER) {
  assert(html.includes(`${rel}?v=263`), `index.html missing ${rel}?v=263`);
}
assert(!html.includes('?v=262'), 'index.html must not contain stale ?v=262 tags');
console.log('PASS 2: Version v2.5.2a and index.html ?v=263 tags verified');

// 3. Build mock App & 2D Canvas context to drive drawTomatoThrows() at 60 FPS with frozen world.tickCount
const calls = {
  translates: [],
  rotates: [],
  scales: [],
  ellipses: 0,
  arcs: 0,
  rects: 0
};
const mockCtx = {
  globalAlpha: 1,
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  save() {},
  restore() {},
  translate(x, y) { calls.translates.push({ x, y }); },
  rotate(a) { calls.rotates.push(a); },
  scale(sx, sy) { calls.scales.push({ sx, sy }); },
  beginPath() {},
  arc() { calls.arcs++; },
  ellipse() { calls.ellipses++; },
  fill() {},
  fillRect() { calls.rects++; },
  stroke() {},
  moveTo() {},
  lineTo() {},
  closePath() {}
};

const MAX_PARTICLES = 180;
const particles = new Array(MAX_PARTICLES);
for (let i = 0; i < MAX_PARTICLES; i++) {
  particles[i] = { active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, colorIdx: 0 };
}

const world = new Sim.World(64, 48);
world.tickCount = 100;
const thrower = new Sim.NPC(1, 'Alden', 20, 20, { isFemale: 0 });
thrower.rx = 20.25;
thrower.ry = 20.1;
const prisoner = new Sim.NPC(2, 'Ragna', 25, 22, { isFemale: 1 });
prisoner.rx = 25;
prisoner.ry = 22;
world.playerProps = [{ id: 1, kind: 'pillory', x0: 25, y0: 22, w: 1, h: 1, tomatoCount: 0, useCount: 0, lastUsedTick: -1 }];

const mockApp = {
  cfg: Sim.CONFIG,
  canvas: { width: 1024, height: 768 },
  ctx: mockCtx,
  PIN_PALETTE: [],
  PING_COLORS: {},
  MAX_DEATH_MARKERS: 8,
  deathMarkers: [],
  MAX_PINGS: 8,
  pings: [],
  MAX_EUREKA_RINGS: 8,
  eurekaRings: [],
  MAX_PARTICLES,
  particles,
  S0: 16,
  ATLAS_ROW: {},
  PROP_COL: {},
  atlasCanvas: null,
  SNOW_LUT_BASE: [],
  SNOW_LUT_HI: [],
  SNOW_LUT_SHAD: [],
  snowAtlasCanvas: null,
  W_TREE_CELL: 16,
  winterTreeCanvas: null,
  terrainCacheCanvas: null,
  tctx: mockCtx,
  AUTUMN_LEAF_COLORS: ['#664514', '#5c2911', '#4f1b0a', '#3b1111'],
  lightCanvas: null,
  lightCtx: mockCtx,
  cutoutGlowSprite: null,
  warmGlowSprite: null,
  wildfireGlowSprite: null,
  amberLanternGlowSprite: null,
  goldenTorchGlowSprite: null,
  MAX_LIGHTS: 64,
  _lightX: new Float32Array(64),
  _lightY: new Float32Array(64),
  _lightR: new Float32Array(64),
  _lightKind: new Uint8Array(64),
  _occupiedRooms: new Uint8Array(512),
  tileHash: () => 0,
  ensureSeasonalAtlas: () => {},
  world,
  npcs: [thrower, prisoner],
  simSpeed: 1,
  frameDt: 1 / 60
};

const renderer = Sim.initRenderer(mockApp);
assert.strictEqual(typeof renderer.drawTomatoThrows, 'function', 'Sim.Renderer.drawTomatoThrows must be exported');
assert.strictEqual(typeof renderer.clearTomatoFx, 'function', 'Sim.Renderer.clearTomatoFx must be exported');
assert(Array.isArray(renderer._tomatoFxPool) && renderer._tomatoFxPool.length === 24, 'Expected 24-slot _tomatoFxPool');

// Spawn a single tomato throw via the real simulation method
const spawned = world.spawnTomatoThrow(thrower, prisoner);
assert.strictEqual(spawned, true, 'spawnTomatoThrow must return true');
const tmBefore = Object.assign({}, world.tomatoThrows[0]);
const tmKeysBefore = Object.keys(tmBefore).sort().join(',');

// Step 30 frames at 60 FPS with world.tickCount FROZEN at 100
const S = Sim.CONFIG.TILE_SIZE;
const dt = 1 / 60;
let prevElapsed = -1;
let maxScale = 0;
let minScale = Infinity;
let distinctPositions = new Set();
let flightSamples = [];

for (let f = 0; f < 30; f++) {
  calls.translates.length = 0;
  calls.rotates.length = 0;
  calls.scales.length = 0;
  renderer.drawTomatoThrows(S, dt);
  const fx = renderer._tomatoFxPool[0];
  assert(fx.active, `Frame ${f}: tomato FX must remain active during flight`);
  assert(fx.elapsed > prevElapsed, `Frame ${f}: fx.elapsed must strictly increase (${prevElapsed} -> ${fx.elapsed})`);
  prevElapsed = fx.elapsed;

  assert.strictEqual(calls.translates.length, 1, `Frame ${f}: expected 1 tomato translate call`);
  const pos = calls.translates[0];
  distinctPositions.add(`${pos.x.toFixed(3)},${pos.y.toFixed(3)}`);
  flightSamples.push({ x: pos.x, y: pos.y, elapsed: fx.elapsed, rot: calls.rotates[0], scale: calls.scales[0].sx });
  if (calls.scales[0].sx > maxScale) maxScale = calls.scales[0].sx;
  if (calls.scales[0].sx < minScale) minScale = calls.scales[0].sx;
}

assert.strictEqual(distinctPositions.size, 30, 'Every render frame during flight must produce a distinct smooth position');
assert.strictEqual(world.tickCount, 100, 'world.tickCount stayed frozen during all 30 frames');
// Verify parabolic arc: mid-flight y must be significantly above straight line between start and end
const firstY = flightSamples[0].y;
const lastY = flightSamples[flightSamples.length - 1].y;
const midSample = flightSamples[Math.floor(flightSamples.length / 2)];
const midLinearY = (firstY + lastY) * 0.5;
assert(midSample.y < midLinearY - S * 0.35, `Expected parabolic apex lift above linear chord (midY=${midSample.y.toFixed(2)}, chord=${midLinearY.toFixed(2)})`);
assert(maxScale > 1.15 && maxScale > minScale, `Expected perspective scale peak > 1.15 (min=${minScale.toFixed(2)}, max=${maxScale.toFixed(2)})`);
assert(Math.abs(flightSamples[flightSamples.length - 1].rot - flightSamples[0].rot) > 2.0, 'Expected continuous tomato spin rotation across flight');
console.log(`PASS 3: Smooth 60 FPS parabolic flight verified (${distinctPositions.size} distinct frames, maxScale=${maxScale.toFixed(2)}, frozen tick=${world.tickCount})`);

// 4. Verify pause (simSpeed = 0) freezes fx.elapsed cleanly
mockApp.simSpeed = 0;
const pausedElapsed = renderer._tomatoFxPool[0].elapsed;
renderer.drawTomatoThrows(S, dt);
renderer.drawTomatoThrows(S, dt);
assert.strictEqual(renderer._tomatoFxPool[0].elapsed, pausedElapsed, 'simSpeed=0 must freeze tomato FX elapsed');
mockApp.simSpeed = 1;
console.log('PASS 4: Pause (simSpeed=0) freezes tomato FX elapsed');

// 5. Continue through arrival & splat phase; verify single-shot 5 kind=6 droplets & clean deactivation
let splatFrames = 0;
for (let f = 0; f < 60; f++) {
  renderer.drawTomatoThrows(S, dt);
  if (renderer._tomatoFxPool[0].splatted) splatFrames++;
}
assert(splatFrames > 0, 'Tomato FX must enter splatted state on arrival');
assert.strictEqual(renderer._tomatoFxPool[0].active, false, 'Tomato FX must deactivate after flightDur + splatDur');

const kind6Count = particles.filter(p => p.active && p.kind === 6).length;
assert.strictEqual(kind6Count, 5, `Expected exactly 5 kind=6 splat droplets, got ${kind6Count}`);

// Verify world.tomatoThrows[0] stays active and completely unmutated, and calling drawTomatoThrows again does NOT re-spawn
assert.strictEqual(world.tomatoThrows[0].active, true, 'Sim-side tomatoThrows[0].active must remain untouched by renderer');
assert.strictEqual(Object.keys(world.tomatoThrows[0]).sort().join(','), tmKeysBefore, 'world.tomatoThrows[0] keys must not change');
assert.deepStrictEqual(world.tomatoThrows[0], tmBefore, 'world.tomatoThrows[0] values must remain completely unmutated');

renderer.drawTomatoThrows(S, dt);
renderer.drawTomatoThrows(S, dt);
const anyActiveAfter = renderer._tomatoFxPool.some(fx => fx.active);
assert.strictEqual(anyActiveAfter, false, 'Already-played active sim slot must not re-spawn duplicate tomato FX');
console.log('PASS 5: Single-shot splat (5 kind=6 droplets), deduplication & zero sim-state mutation verified');

// 6. Verify clearTomatoFx resets the pool cleanly
renderer.clearTomatoFx();
assert.strictEqual(renderer._tomatoFxPool.some(fx => fx.active), false, 'clearTomatoFx must clear all active slots');
console.log('PASS 6: clearTomatoFx pool reset verified');
console.log('ALL v2.5.2a TESTS PASSED!');
