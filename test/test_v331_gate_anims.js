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
      t.playerPropId = 0;
      t.playerPropKind = '';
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
  // Check 1: Syntax, BUILD_VERSION=v3.3.1, ?v=348, PATCH_NOTES[0]=v3.3.1, WOOD_GATE placeable
  verifyAllScriptsParse();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.3.1</title>'), 'Expected v3.3.1 title in index.html');
  const v348 = html.match(/\?v=348/g) || [];
  assert.ok(v348.length >= 33, `Expected >= 33 ?v=348 tags, got ${v348.length}`);

  const { Sim } = createSimContext(101, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.3.1', `Expected v3.3.1, got ${Sim.BUILD_VERSION}`);
  assert.ok(Sim.PATCH_NOTES && Sim.PATCH_NOTES[0].version === 'v3.3.1', 'Expected PATCH_NOTES[0] === v3.3.1');
  const T = Sim.CONFIG.TILES;
  assert.ok(T.WOOD_GATE && T.WOOD_GATE.walkable && !T.WOOD_GATE.blocksMovement, 'Expected walkable WOOD_GATE tile');
  const gateDef = Sim.CONFIG.PLACEABLES.find((p) => p.id === 'wood_gate');
  assert.ok(gateDef && gateDef.category === 'decor', 'Expected wood_gate in decor placeables');
  console.log('[PASS] Check 1: Syntax, BUILD_VERSION=v3.3.1, ?v=348, PATCH_NOTES[0] & WOOD_GATE');

  // Check 2: Cultivator paths straight through wood_gate; deer & boar strictly blocked
  const world = new Sim.World();
  const cx = Math.floor((world.unlockedBounds.minX + world.unlockedBounds.maxX) / 2);
  const cy = Math.floor((world.unlockedBounds.minY + world.unlockedBounds.maxY) / 2);
  clearGrass(world, T, cx, cy, 14);
  world.playerProps = [];
  world.civicMarks = 5000;

  world.setTile(cx, cy, T.CROP_PLOT);
  world.grid[cy][cx].cropStage = 0.85;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (dx === 0 && dy === 1) {
        const g = world.placePlayerProp('wood_gate', cx + dx, cy + dy, [], () => {});
        assert.ok(g, 'Expected wood_gate placement to succeed');
      } else {
        const f = world.placePlayerProp('decor_fence', cx + dx, cy + dy, [], () => {});
        assert.ok(f, 'Expected decor_fence placement to succeed');
      }
    }
  }
  const gateTile = world.grid[cy + 1][cx];
  assert.strictEqual(gateTile.type, T.WOOD_GATE);

  // Cultivator passes through gate into fenced crop plot
  const cult = new Sim.NPC(1, 'Alden', cx, cy + 2, { calling: 'Provisioner', ageDays: 28 });
  cult.geniusRole = 'Cultivator';
  cult._world = world;
  assert.strictEqual(cult.isPassableForPath(gateTile), true, 'Cultivator must find wood_gate passable');
  assert.strictEqual(world.isTileWalkable(gateTile), true, 'world.isTileWalkable must be true for wood_gate');
  const nextStep = cult.findNextStepBFS(world, cx, cy, 12);
  assert.ok(nextStep, 'Cultivator BFS must find path through wood_gate to crop plot');
  assert.strictEqual(nextStep.x, cx);
  assert.strictEqual(nextStep.y, cy + 1, 'Cultivator BFS must step directly onto wood_gate');
  assert.strictEqual(cult.moveToward(world, cx, cy), true, 'Cultivator must move onto wood_gate');
  assert.strictEqual(cult.moveToward(world, cx, cy), true, 'Cultivator must step through wood_gate onto crop plot');
  assert.strictEqual(cult.x, cx);
  assert.strictEqual(cult.y, cy, 'Cultivator reached enclosed Golden Grain plot via wood_gate');

  // Deer & boar strictly blocked by wood_gate
  assert.strictEqual(world.isWildlifeFenceOrGate(T.WOOD_GATE), true, 'wood_gate must block wildlife');
  assert.strictEqual(world.isTileEnclosedForWildlife(cx, cy, 160), true, 'Fenced+gated plot must be enclosed for wildlife');
  assert.strictEqual(world.canWildlifeStep(cx, cy + 2, cx, cy + 1), false, 'Wildlife cannot step onto wood_gate');
  assert.strictEqual(world.findWildlifeNextStep(cx, cy + 2, cx, cy, 260, false), null, 'Wildlife BFS cannot enter via wood_gate');

  for (let i = 0; i < world.wildlife.length; i++) world.wildlife[i].active = false;
  const boar = world.wildlife[0];
  boar.id = ++world._nextWildlifeId;
  boar.active = true; boar.kind = 'boar';
  boar.x = cx; boar.y = cy + 2; boar.rx = cx; boar.ry = cy + 2; boar.tx = cx; boar.ty = cy + 2;
  boar.hp = 26; boar.maxHp = 26; boar.grazeCd = 0; boar.moveCd = 0; boar.fleeTicks = 0;
  for (let i = 0; i < 40; i++) {
    world.tickCount++;
    world.stepWildlife([]);
  }
  assert.strictEqual(world.grid[cy][cx].cropStage, 0.85, 'Fenced+gated crop plot must remain untouched by wildlife');
  assert.ok(!(boar.x === cx && boar.y === cy), 'Boar must never enter fenced+gated plot');
  console.log('[PASS] Check 2: Cultivator paths through wood_gate; deer & boar strictly blocked');

  // Check 3: All 5 new entertainment props set & advance active animation state + renderers wired
  clearGrass(world, T, cx, cy, 14);
  world.playerProps = [];
  world.tickCount = 2000;
  const specs = [
    ['hnefatafl_table', 'hnefatafl'],
    ['story_firepit',   'firepit'],
    ['sparring_dummy',  'sparring'],
    ['quoits_pit',      'quoits'],
    ['maypole',         'maypole']
  ];
  for (let i = 0; i < specs.length; i++) {
    const [kind, mode] = specs[i];
    const px = cx - 8 + i * 4;
    const py = cy;
    const prop = world.placePlayerProp(kind, px, py, [], () => {});
    assert.ok(prop, `Failed to place ${kind}`);
    const actor = new Sim.NPC(10 + i, `Tester${i}`, px, py + 1, { calling: 'Villager', ageDays: 25 });
    actor._world = world;
    actor.fun = 40;
    actor.warmth = 80;
    actor.hunger = 80;
    const started = actor.startEntertainmentSession(world, prop, mode, px, py + 1, [actor]);
    assert.strictEqual(started, true, `Expected session start for ${mode}`);
    assert.strictEqual(prop.activeMode, mode, `Expected prop.activeMode === ${mode}`);
    for (let t = 0; t < 3; t++) {
      world.tickCount++;
      actor.stepActiveEntertainmentSession(world, [actor], () => {});
    }
    assert.ok(actor.entPhase >= 3, `Expected entPhase >= 3 for ${mode}, got ${actor.entPhase}`);
    assert.ok(prop.activeUntilTick >= world.tickCount, `Expected activeUntilTick live for ${mode}`);
  }

  const ovSrc = fs.readFileSync(path.join(ROOT, 'src', 'renderer_overlays.js'), 'utf8');
  const renSrc = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
  for (const [, mode] of specs) {
    assert.ok(ovSrc.includes(`mode === '${mode}'`), `Expected renderer_overlays.js animation for ${mode}`);
    assert.ok(renSrc.includes(`npc.entMode === '${mode}'`), `Expected renderer.js pawn sync for ${mode}`);
  }
  assert.ok(renSrc.includes('wood_gate_v_open') && renSrc.includes('wood_gate_h_open'), 'Expected open-swing gate render');
  assert.ok(renSrc.includes("npc._entPerfMode === 'juggling'") && renSrc.includes("npc._entPerfMode === 'dancing'"), 'Expected Entertainer animations');
  console.log('[PASS] Check 3: All 5 prop active animation states & Canvas render hooks verified');

  console.log('ALL v3.3.1 PROP ANIMATION & GATE TESTS PASSED.');
}

run();
