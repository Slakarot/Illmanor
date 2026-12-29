'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function createFullContext(seed = 970) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(meta|audio|ui.*|main)\.js$/] }).ctx;
}

function buildRoom(world, T, x0, y0, iw, ih, role = 'hearth', roomId = 1, estateId = 1) {
  const x1 = x0 + iw + 1;
  const y1 = y0 + ih + 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const border = (y === y0 || y === y1 || x === x0 || x === x1);
      world.setTile(x, y, border ? T.WOOD_WALL : T.WOOD_FLOOR);
      if (!border) {
        world.grid[y][x].isIndoors = true;
        world.grid[y][x].roomId = roomId;
      }
    }
  }
  const dx = x0 + ((iw + 1) >> 1);
  world.setTile(dx, y1, T.WOOD_DOOR);
  world.grid[y1][dx].doorRoomId = roomId;
  world.grid[y1][dx].doorRoomIdB = 0;

  const rm = {
    id: roomId, estateId, minX: x0 + 1, maxX: x1 - 1, minY: y0 + 1, maxY: y1 - 1,
    cx: x0 + 1 + (iw >> 1), cy: y0 + 1 + (ih >> 1),
    size: iw * ih, role, doorX: dx, doorY: y1
  };
  world.rooms = [rm];
  world.estates = [{ id: estateId, roomIds: [roomId], roomCount: 1, renovationTier: 1, bedCount: 0 }];
  world.getRoomById = (id) => (id === roomId ? rm : null);
  world.getEstateById = (id) => (id === estateId ? world.estates[0] : null);
  world.getEstateByRoomId = (id) => (id === roomId ? world.estates[0] : null);
  world.getRoomRole = (id) => (id === roomId ? rm.role : '');
  return rm;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.6a, index.html ?v=324, PATCH_NOTES[0]=v2.9.6a', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const ctx = createFullContext(970);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.6a');
  assert.strictEqual(ctx.Sim.PATCH_NOTES[0].version, 'v2.9.6a');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6a</title>'), 'index.html title must show v2.9.6a');
  const v324 = html.match(/\?v=324/g) || [];
  assert.ok(v324.length >= 33, `expected >= 33 ?v=324 tags, got ${v324.length}`);
  assert.strictEqual((html.match(/\?v=323/g) || []).length, 0, 'no stale ?v=323 tags should remain');
});

test('2. Strict hearth-to-bed clearance (Chebyshev >= 2) enforced in both directions', () => {
  const ctx = createFullContext(971);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const rm = buildRoom(world, T, 70, 48, 5, 5, 'hearth', 1, 1);

  // Direction A: Bed already placed -> Hearth cannot be placed within Chebyshev <= 1
  world.setTile(rm.minX, rm.minY, T.BED);
  world.grid[rm.minY][rm.minX].isIndoors = true;
  world.grid[rm.minY][rm.minX].roomId = rm.id;
  const npc = new Sim.NPC(1, 'Tamsin', rm.cx, rm.cy, { ageDays: 28 });
  npc.alive = true; npc._world = world; npc._npcs = [npc];

  assert.strictEqual(npc.isValidHearthBuildSpot(world, rm.minX + 1, rm.minY), false, 'hearth orthogonal to bed must be rejected');
  assert.strictEqual(npc.isValidHearthBuildSpot(world, rm.minX + 1, rm.minY + 1), false, 'hearth diagonal to bed must be rejected');
  assert.strictEqual(npc.isValidHearthBuildSpot(world, rm.maxX, rm.maxY - 1), true, 'hearth far from bed must be allowed');

  // Direction B: Hearth already placed -> stampResidentialBedsInRoom never places bed within Chebyshev <= 1
  const world2 = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const rm2 = buildRoom(world2, T, 70, 48, 5, 5, 'hearth', 1, 1);
  world2.setTile(rm2.minX + 2, rm2.minY, T.HEARTH);
  world2.grid[rm2.minY][rm2.minX + 2].isIndoors = true;
  world2.grid[rm2.minY][rm2.minX + 2].roomId = rm2.id;
  const placed = world2.stampResidentialBedsInRoom(rm2.id, 3, null);
  assert.ok(placed >= 2, `expected >= 2 beds stamped in 5x5 room, got ${placed}`);
  for (let y = rm2.minY; y <= rm2.maxY; y++) {
    for (let x = rm2.minX; x <= rm2.maxX; x++) {
      if (world2.grid[y][x].type === T.BED) {
        const dH = Math.max(Math.abs(x - (rm2.minX + 2)), Math.abs(y - rm2.minY));
        assert.ok(dH >= 2, `bed at (${x},${y}) violates Chebyshev >= 2 clearance from hearth (d=${dH})`);
      }
    }
  }
});

test('3. Multi-prop rooms spread furniture across more than just the north wall', () => {
  const ctx = createFullContext(972);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const rm = buildRoom(world, T, 70, 48, 5, 5, 'hearth', 1, 1);

  // Put a hearth on the North wall center
  world.setTile(rm.minX + 2, rm.minY, T.HEARTH);
  world.grid[rm.minY][rm.minX + 2].isIndoors = true;
  world.grid[rm.minY][rm.minX + 2].roomId = rm.id;
  world.stampResidentialBedsInRoom(rm.id, 2, null);

  let nonNorthBeds = 0;
  for (let y = rm.minY; y <= rm.maxY; y++) {
    for (let x = rm.minX; x <= rm.maxX; x++) {
      if (world.grid[y][x].type === T.BED && y !== rm.minY) nonNorthBeds++;
    }
  }
  assert.ok(nonNorthBeds >= 1, 'at least one bed should spread off the North wall when North wall already has hearth');
});

test('4. Wall-locked bed orientation matches anchor wall and persists through Sim.Save', () => {
  const ctx = createFullContext(973);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const rm = buildRoom(world, T, 70, 48, 5, 5, 'bedchamber', 1, 1);

  // N/S walls -> vertical ('N'/'S'), E/W walls -> horizontal ('E'/'W') (avoid South door center at minX+2)
  assert.strictEqual(world.resolveBedOrientation(rm.minX + 2, rm.minY), 'N');
  assert.strictEqual(world.resolveBedOrientation(rm.minX + 1, rm.maxY), 'S');
  assert.strictEqual(world.resolveBedOrientation(rm.minX, rm.minY + 2), 'W');
  assert.strictEqual(world.resolveBedOrientation(rm.maxX, rm.minY + 2), 'E');

  world.setTile(rm.minX + 1, rm.maxY, T.BED);
  world.grid[rm.maxY][rm.minX + 1].isIndoors = true;
  world.grid[rm.maxY][rm.minX + 1].roomId = rm.id;
  world.grid[rm.maxY][rm.minX + 1].bedOrient = world.resolveBedOrientation(rm.minX + 1, rm.maxY);

  const saved = Sim.Save.serialize(world, []);
  const loaded = Sim.Save.deserialize(saved, new Sim.World(null, { mapArchetype: 'classic_valley' }));
  assert.strictEqual(loaded.world.grid[rm.maxY][rm.minX + 1].bedOrient, 'S', 'bedOrient must round-trip through Sim.Save');
});

test('5. Bedroom & Tier 3 Manor rugs form clean exact rectangles (2x2, 3x2, 2x3) with >= 1-tile wall border', () => {
  const ctx = createFullContext(974);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const mockApp = { world: null, cfg: Sim.CONFIG, ctx: loadSim.makeDefaultMockCtx ? loadSim.makeDefaultMockCtx() : {} };
  const renderer = Sim.initRenderer(mockApp);

  const cases = [
    { iw: 4, ih: 4, expW: 2, expH: 2 },
    { iw: 5, ih: 4, expW: 3, expH: 2 },
    { iw: 4, ih: 5, expW: 2, expH: 3 },
    { iw: 5, ih: 5, expW: 3, expH: 2 }
  ];
  for (const tc of cases) {
    const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
    const rm = buildRoom(world, T, 70, 48, tc.iw, tc.ih, 'bedchamber', 1, 1);
    world.setTile(rm.minX, rm.minY, T.BED);
    world.grid[rm.minY][rm.minX].isIndoors = true;
    world.grid[rm.minY][rm.minX].roomId = rm.id;
    const rect = renderer.getRoomRugRect(world, rm);
    assert.ok(rect, `expected rug rect for ${tc.iw}x${tc.ih} bedchamber`);
    assert.strictEqual(rect.w, tc.expW, `${tc.iw}x${tc.ih} rug width should be ${tc.expW}`);
    assert.strictEqual(rect.h, tc.expH, `${tc.iw}x${tc.ih} rug height should be ${tc.expH}`);
    assert.ok(rect.x0 > rm.minX && rect.x1 < rm.maxX && rect.y0 > rm.minY && rect.y1 < rm.maxY,
      'rug must preserve >= 1-tile floor border from walls');

    // Verify exact rectangle fill (no L/T stubs!)
    let rugTiles = 0;
    for (let y = rm.minY; y <= rm.maxY; y++) {
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const isR = renderer.isBedchamberRugTile(world, x, y, rm);
        const inR = (x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1);
        assert.strictEqual(isR, inR, `rug membership mismatch at (${x},${y})`);
        if (isR) rugTiles++;
      }
    }
    assert.strictEqual(rugTiles, tc.expW * tc.expH, 'rug tile count must equal exact w*h');
  }
});

console.log(`\nALL ${passed}/5 v2.9.6a INTERIOR LAYOUT TESTS PASSED!`);
