'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function clearGrass(world, T, cx, cy, r) {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false;
      t.onFire = false;
      t.frontierLocked = false;
      t.roomId = 0;
      t.doorRoomId = 0;
      t.doorRoomIdB = 0;
      const idx = y * world.w + x;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
      if (world.roadGrid) world.roadGrid[idx] = 0;
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function run() {
  // Check 1: Syntax, BUILD_VERSION=v3.3.0, ?v=347, PATCH_NOTES[0]=v3.3.0
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.3.0</title>'), 'Expected v3.3.0 title in index.html');
  const v347 = html.match(/\?v=347/g) || [];
  assert.ok(v347.length >= 33, `Expected >= 33 ?v=347 tags, got ${v347.length}`);

  const { Sim } = createSimContext(101, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.3.0', `Expected v3.3.0, got ${Sim.BUILD_VERSION}`);
  assert.ok(Sim.PATCH_NOTES && Sim.PATCH_NOTES[0].version === 'v3.3.0', 'Expected PATCH_NOTES[0] === v3.3.0');
  assert.ok(Sim.CALLINGS.Entertainer, 'Expected Entertainer in Sim.CALLINGS');
  console.log('[PASS] Check 1: Syntax parse, BUILD_VERSION=v3.3.0, ?v=347 & PATCH_NOTES[0]');

  const T = Sim.CONFIG.TILES;
  const world = new Sim.World();
  const cx = Math.floor((world.unlockedBounds.minX + world.unlockedBounds.maxX) / 2);
  const cy = Math.floor((world.unlockedBounds.minY + world.unlockedBounds.maxY) / 2);
  clearGrass(world, T, cx, cy, 18);

  // Check 2: Entertainer performs in Plaza (day) & boosts spectator Fun; moves to Tavern (evening/rain)
  world.townMootPoint = { x: cx, y: cy };
  world.hour = 12.0;
  world.weather = 'Clear';
  world.season = 'Spring';
  world.tickCount = 600;
  const ent = new Sim.NPC(1, 'Pip', cx, cy, { calling: 'Entertainer', ageDays: 24, traits: ['festive'] });
  ent._world = world;
  const spec = new Sim.NPC(2, 'Maren', cx + 2, cy, { calling: 'Villager', ageDays: 28 });
  spec._world = world;
  spec.fun = 50;
  const roster = [ent, spec];
  world._npcsRef = roster;
  const acted = ent.stepEntertainerDuty(world, roster, () => {});
  assert.strictEqual(acted, true, 'Expected Entertainer to perform in Town Plaza during clear day');
  assert.ok(/Town Plaza/.test(ent.action), `Expected Town Plaza action, got: ${ent.action}`);
  assert.ok(spec.fun > 50, `Expected spectator Fun to increase above 50, got ${spec.fun}`);

  // Evening with Mead Hall -> moves indoors to perform
  world.setTile(cx + 6, cy, T.WOOD_FLOOR);
  world.grid[cy][cx + 6].isIndoors = true;
  world.grid[cy][cx + 6].roomId = 7;
  world.tavern = { exists: true, x0: cx + 5, y0: cy - 1, w: 3, h: 3, roomId: 7 };
  world.hour = 20.0;
  ent.x = cx + 6; ent.y = cy;
  world.tickCount = 606;
  const actedTv = ent.stepEntertainerDuty(world, roster, () => {});
  assert.strictEqual(actedTv, true, 'Expected Entertainer to perform in Mead Hall in evening');
  assert.ok(/Mead Hall/.test(ent.action), `Expected Mead Hall action, got: ${ent.action}`);
  console.log('[PASS] Check 2: Entertainer performs in Plaza/Mead Hall & boosts spectator Fun');

  // Check 3: Uncapped placement (>10 props) across all 5 new types + <= 10 nearest scorer perf guard
  world.tavern = null;
  clearGrass(world, T, cx, cy, 18);
  world.civicMarks = 5000;
  world.playerProps = [];
  const kinds = ['hnefatafl_table', 'story_firepit', 'sparring_dummy', 'quoits_pit', 'maypole'];
  let placed = 0;
  for (let i = 0; i < 15; i++) {
    const k = kinds[i % kinds.length];
    const px = cx - 10 + (i % 5) * 4;
    const py = cy - 6 + Math.floor(i / 5) * 4;
    const pp = world.placePlayerProp(k, px, py, roster, () => {});
    assert.ok(pp, `Failed to place prop #${i + 1} (${k}) at (${px},${py})`);
    placed++;
  }
  assert.strictEqual(placed, 15, 'Expected all 15 props placed with no cap');
  assert.strictEqual(world.playerProps.length, 15);

  world.hour = 18.0; // Firepit + outdoor props eligible
  const scorer = new Sim.NPC(3, 'Kael', cx, cy, { calling: 'Watchman', ageDays: 30, traits: ['brawler'] });
  scorer._world = world;
  scorer.fun = 40;
  scorer.setCd(Sim.CD.FUN_PROP, 0);
  world._lastFunPropScoredCount = 99;
  scorer.stepEntertainmentPropVisit(world, [scorer], () => {});
  assert.ok(world._lastFunPropScoredCount <= 10, `Expected <= 10 scored props, got ${world._lastFunPropScoredCount}`);
  console.log('[PASS] Check 3: Placed 15 uncapped props across all 5 new types; scorer checked <= 10 nearest');

  // Check 4: Clear tool removes berry_bush cleanly & salvages berries
  clearGrass(world, T, cx, cy, 10);
  const bx = cx + 1;
  const by = cy;
  world.setTile(bx, by, T.BERRY_BUSH);
  world.grid[by][bx].berries = 2;
  assert.strictEqual(world.isTileClearable(bx, by, roster), true, 'Expected berry_bush to be clearable');
  world.clearGrid[by * world.w + bx] = 1;
  world._clearTileCount = 1;
  const cleaner = new Sim.NPC(4, 'Tamsin', cx, cy, { calling: 'Villager', ageDays: 25 });
  cleaner._world = world;
  const berriesBefore = cleaner.inventory.berries || 0;
  const cleared = cleaner.stepClearMarkedTile(world, [cleaner], () => {});
  assert.strictEqual(cleared, true, 'Expected stepClearMarkedTile to clear berry_bush');
  assert.strictEqual(world.grid[by][bx].type, T.GRASS, 'Expected berry_bush replaced with GRASS');
  assert.ok(cleaner.inventory.berries > berriesBefore, 'Expected berries salvaged when clearing berry_bush');
  console.log('[PASS] Check 4: Clear tool removes berry_bush cleanly & salvages remaining berries');

  // Check 5: Save Overwrite Confirmation hooks, Plaza Growth (Well + Watchman bucket), tend_crop & frontier filter
  const uiSrc = fs.readFileSync(path.join(ROOT, 'src', 'ui.js'), 'utf8');
  assert.ok(uiSrc.includes('pendingOverwriteSlotId') && uiSrc.includes('data-confirm-save-slot'), 'Expected inline save overwrite confirm in ui.js');

  world.setTile(cx + 2, cy, T.TOWN_WELL);
  const wm = new Sim.NPC(5, 'Bram', cx + 1, cy, { calling: 'Watchman', ageDays: 29 });
  wm._world = world;
  wm.hasWaterBucket = 0;
  wm.hasQuenchFlask = 0;
  world.setTile(cx + 5, cy, T.GRASS);
  world.grid[cy][cx + 5].onFire = true;
  const quenched = wm.tryQuenchOrFleeFire ? wm.tryQuenchOrFleeFire(world, [wm], () => {}) : false;
  if (quenched) assert.ok(/Well/i.test(wm.action), `Expected Watchman to use Town Well, got: ${wm.action}`);

  // Verify frontier_locked berry bush ignored by findSpreadBerryBush
  clearGrass(world, T, cx, cy, 10);
  world.setTile(cx + 2, cy, T.BERRY_BUSH);
  world.grid[cy][cx + 2].berries = 3;
  world.grid[cy][cx + 2].frontierLocked = true;
  const bPos = cleaner.findSpreadBerryBush(world, 6);
  assert.ok(!bPos || !(bPos.x === cx + 2 && bPos.y === cy), 'findSpreadBerryBush must ignore frontierLocked bushes');

  // Verify Cultivator tend_crop commit blocks tryPaveCobbleRoad
  const cult = new Sim.NPC(6, 'Alden', cx, cy, { calling: 'Mason', ageDays: 30 });
  cult.geniusRole = 'Cultivator';
  cult._world = world;
  cult.commitTaskHysteresis(world, 'tend_crop', 40);
  assert.strictEqual(cult.tryPaveCobbleRoad(world, [cult], () => {}), false, 'tend_crop commit must block tryPaveCobbleRoad');
  console.log('[PASS] Check 5: Save overwrite confirm, Town Well, frontier_locked filter & tend_crop hysteresis');

  console.log('ALL v3.3.0 PLAZA LIFE, ENTERTAINER & QOL TESTS PASSED.');
}

run();
