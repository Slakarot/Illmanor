'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function clearGrass(world, T, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      world.setTile(x, y, T.GRASS, null, null, true);
      const t = world.grid[y][x];
      t.frontierLocked = false;
      t.isIndoors = false;
      t.roomId = 0;
      t.onFire = false;
      t.playerPropId = 0;
      t.playerPropKind = '';
    }
  }
  world.unlockedBounds = { minX: 0, minY: 0, maxX: world.w, maxY: world.h };
  world.isTileUnlocked = () => true;
}

function buildHouse(world, T, estId, x0, y0, w, h, ownerId, builtDay) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const isEdge = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      world.setTile(x, y, isEdge ? T.WOOD_WALL : T.WOOD_FLOOR, null, null, true);
    }
  }
  const est = {
    id: estId,
    ownerId,
    minX: x0,
    minY: y0,
    maxX: x0 + w - 1,
    maxY: y0 + h - 1,
    lotMinX: x0 - 1,
    lotMinY: y0 - 1,
    lotMaxX: x0 + w,
    lotMaxY: y0 + h,
    builtDay,
    isVacant: false,
    derelictForSalvage: false,
    isCivic: false,
    isTavern: false,
    isGaol: false,
    isMootHall: false,
    isBoardingHall: false
  };
  world.estates.push(est);
  world._estateById[estId] = est;
  return est;
}

function stampEstates(world) {
  for (const est of world.estates) {
    world._estateById[est.id] = est;
    for (let y = est.minY; y <= est.maxY; y++) {
      for (let x = est.minX; x <= est.maxX; x++) {
        const isEdge = x === est.minX || x === est.maxX || y === est.minY || y === est.maxY;
        world.structureEstateGrid[y * world.w + x] = est.id;
        if (!isEdge) {
          world.grid[y][x].isIndoors = true;
          world.grid[y][x].roomId = est.id;
          world.roomGrid[y * world.w + x] = est.id;
        }
      }
    }
  }
  world.getEstateResidentsInfo = () => ({ isAbandoned: false, count: 1, adults: 1 });
}

function run() {
  verifyAllScriptsParse();

  const { Sim } = createSimContext(5500, { headless: false, exclude: [/^src\/(audio|main|ui.*)\.js$/] });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World();
  clearGrass(world, T, 40, 40, 90, 75);
  world.estates = [];
  world._estateById.fill(null);
  world.laundryLines = [];
  world.civicMarks = 200;

  const ownerA = new Sim.NPC(1, 'Alina', 52, 52, { ageDays: 28 });
  const ownerB = new Sim.NPC(2, 'Bram', 59, 52, { ageDays: 30 });
  ownerA.color = '#3b82f6'; ownerA.homeRoomId = 10;
  ownerB.color = '#ef4444'; ownerB.homeRoomId = 11;
  const roster = [ownerA, ownerB];
  world._npcsRef = roster;
  world.npcs = roster;

  // Two residential houses with a 3-tile clear gap: x=54 is wall A, gap=55,56,57, x=58 is wall B
  buildHouse(world, T, 10, 50, 50, 5, 5, 1, 1);
  buildHouse(world, T, 11, 58, 50, 5, 5, 2, 1);
  stampEstates(world);

  // Check 1: Does NOT spawn before 15 days lived; spawns cleanly on Day 16+
  world.day = 10;
  assert.strictEqual(world.stepBetweenHouseLaundryLines(roster), 0, 'Must NOT spawn laundry line before 15 days lived');
  assert.strictEqual(world.laundryLines.length, 0);

  world.day = 16;
  const added = world.stepBetweenHouseLaundryLines(roster);
  assert.strictEqual(added, 1, 'Must spawn 1 laundry line across 3-tile gap after 15+ days');
  assert.strictEqual(world.laundryLines.length, 1);
  const ln = world.laundryLines[0];
  assert.strictEqual(ln.autoClearOnBuild, true, 'Laundry line must be flagged autoClearOnBuild');
  assert.strictEqual(ln.gap, 3, 'Laundry line gap must equal 3 tiles');
  assert.ok(ln.garments.length >= 2 && ln.garments.length <= 4, `Expected 2-4 garments, got ${ln.garments.length}`);

  // Zero collision: all span tiles stay freely walkable
  for (let x = 55; x <= 57; x++) {
    assert.strictEqual(world.isTileWalkable(world.grid[ln.y1][x]), true, 'Span tile underneath laundry line must remain walkable');
  }
  console.log('[PASS] Check 1: Laundry line spawns after 15+ days across 2-5 tile gap with zero collision');

  // Check 2: Density cap (1 per 8-tile radius) & rejects water/civic gaps
  assert.strictEqual(world.stepBetweenHouseLaundryLines(roster), 0, 'Density cap must block duplicate laundry line within 8 tiles');
  // Build two houses across water farther away
  buildHouse(world, T, 12, 70, 50, 5, 5, 1, 1);
  buildHouse(world, T, 13, 78, 50, 5, 5, 2, 1);
  for (let y = 50; y <= 54; y++) world.setTile(76, y, T.WATER, null, null, true);
  stampEstates(world);
  assert.strictEqual(world.stepBetweenHouseLaundryLines(roster), 0, 'Laundry line must NOT span across water');
  console.log('[PASS] Check 2: 8-tile density cap and water-gap exclusion verified');

  // Check 3: Auto-clear on road placement, blueprint rect clear & wall build without blocking
  const midX = Math.round((ln.x1 + ln.x2) * 0.5);
  const midY = ln.y1;
  world.ambientClutterGrid[midY * world.w + midX] = 3; // soft yard clutter underneath
  assert.strictEqual(world.isFootprintClear(midX, midY, 1, 1, { alleyPad: 0, allowLotYard: true }), true, 'Laundry line + ambient clutter must NOT block blueprints');
  assert.strictEqual(world.canPlacePlayerProp('player_road', midX, midY, roster), true, 'Laundry line must NOT block player_road');
  const road = world.placePlayerProp('player_road', midX, midY, roster, null);
  assert.ok(road, 'Placing road over laundry line must succeed');
  assert.strictEqual(world.laundryLines.length, 0, 'Overlapping laundry line must auto-clear immediately on road placement');
  assert.strictEqual(world.ambientClutterGrid[midY * world.w + midX], 0, 'Overlapping soft ambient clutter must auto-clear');

  // Re-spawn and verify orphan cleanup on anchor wall demolition
  world.setTile(midX, midY, T.GRASS, null, null, true);
  stampEstates(world);
  assert.strictEqual(world.stepBetweenHouseLaundryLines(roster), 1, 'Laundry line re-spawns cleanly once clear');
  const ln2 = world.laundryLines[0];
  world.setTile(ln2.x1, ln2.y1, T.GRASS, null, null, true);
  assert.strictEqual(world.laundryLines.length, 0, 'Demolishing anchor wall must immediately prune orphaned laundry line');
  console.log('[PASS] Check 3: Instant auto-clear on build/road & orphan cleanup on anchor wall demolition');

  // Check 4: Save/load WORLD_STRUCTS persistence & drawLaundryLines storm retraction
  world.setTile(ln2.x1, ln2.y1, T.WOOD_WALL, null, null, true);
  stampEstates(world);
  assert.strictEqual(world.stepBetweenHouseLaundryLines(roster), 1);
  const saveData = Sim.Save.serialize(world, roster, 'laundry_test');
  assert.ok(Array.isArray(saveData.world.laundryLines) && saveData.world.laundryLines.length === 1, 'Save must serialize laundryLines');
  const loaded = Sim.Save.deserialize(saveData);
  assert.ok(loaded && loaded.world && loaded.world.laundryLines.length === 1, 'Load must restore laundryLines');

  // Renderer smoke check: garments drawn in Clear, retracted (rope-only) in Rain/Snow
  let fillCalls = 0;
  let strokeCalls = 0;
  const mockCtx = {
    imageSmoothingEnabled: true,
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    fill() { fillCalls++; }, stroke() { strokeCalls++; }, fillRect() {}, strokeRect() {},
    arc() {}, ellipse() {}, rect() {}, clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {}, drawImage() {}
  };
  const rApp = {
    cfg: Sim.CONFIG,
    canvas: { width: 1280, height: 720, getContext: () => mockCtx },
    ctx: mockCtx,
    world,
    npcs: roster,
    camera: { x: 40, y: 40, w: 40, h: 25, zoom: 1 },
    PIN_PALETTE: ['#ef4444'],
    MAX_DEATH_MARKERS: 0, deathMarkers: [],
    MAX_PINGS: 0, pings: [],
    MAX_EUREKA_RINGS: 0, eurekaRings: []
  };
  const ov = Sim.initRendererOverlays(rApp, {
    drawRoundedRect() {}, spawnParticle() {}, pushLight() {},
    blitPropSprite() {}, getTimberFenceMask: () => 0, FENCE_SPRITE_KEYS: []
  });
  world.weather = 'Clear';
  ov.drawLaundryLines(16, true);
  assert.ok(fillCalls >= 2, 'Clear weather must draw cloth garments on laundry line');
  const clearStrokes = strokeCalls;
  fillCalls = 0; strokeCalls = 0;
  world.weather = 'Rain';
  ov.drawLaundryLines(16, true);
  assert.strictEqual(fillCalls, 0, 'Rainstorm must retract hanging garments (rope only)');
  assert.strictEqual(strokeCalls, 1, 'Rainstorm must still draw bare rope');
  assert.ok(clearStrokes >= strokeCalls);
  console.log('[PASS] Check 4: Save/load persistence & overhead drawLaundryLines storm retraction verified');

  // Check 5: ?v=372 check
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.strictEqual((html.match(/\?v=372/g) || []).length, 36, 'Expected 36 ?v=372 tags');
  console.log('[PASS] Check 5: 36x ?v=372 cache-buster tags verified');
  console.log('ALL LAUNDRY LINE & AUTO-CLEAR CHECKS PASSED');
}

run();
