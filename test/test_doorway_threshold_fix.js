'use strict';

const assert = require('assert');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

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
      if (world.ruinEstateGrid) world.ruinEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
      if (world.roadGrid) world.roadGrid[idx] = 0;
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
}

function run() {
  verifyAllScriptsParse();
  const { Sim } = createSimContext(101, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World();
  const b = world.unlockedBounds;
  const cx = Math.floor((b.minX + b.maxX) / 2);
  const cy = Math.floor((b.minY + b.maxY) / 2);
  clearGrass(world, T, cx, cy, 16);
  world.playerProps = [];
  world.civicMarks = 5000;

  // 1. Live WOOD_DOOR, IRON_DOOR (Town Hall), CELL_DOOR
  world.setTile(cx, cy, T.WOOD_DOOR);
  world.grid[cy][cx].doorRoomId = 10;
  world.setTile(cx + 4, cy, T.IRON_DOOR);
  world.grid[cy][cx + 4].doorRoomId = 11;
  world.setTile(cx + 8, cy, T.CELL_DOOR);
  world.grid[cy][cx + 8].doorRoomId = 12;

  // Walkable player_road directly in front of all three doors succeeds
  assert.strictEqual(world.getPlaceableBlockReason('player_road', cx, cy + 1, []), '', 'player_road allowed in front of WOOD_DOOR');
  assert.ok(world.placePlayerProp('player_road', cx, cy + 1, [], () => {}), 'player_road placed in front of WOOD_DOOR');
  assert.strictEqual(world.getPlaceableBlockReason('player_road', cx + 4, cy + 1, []), '', 'player_road allowed in front of IRON_DOOR');
  assert.ok(world.placePlayerProp('player_road', cx + 4, cy + 1, [], () => {}), 'player_road placed in front of IRON_DOOR');
  assert.strictEqual(world.getPlaceableBlockReason('player_road', cx + 8, cy + 1, []), '', 'player_road allowed in front of CELL_DOOR');

  // Solid props blocked cardinally in front of live WOOD_DOOR, allowed diagonally
  assert.strictEqual(world.getPlaceableBlockReason('decor_fence', cx, cy - 1, []), 'Blocked (doorway entrance)', 'decor_fence blocked at live WOOD_DOOR');
  assert.strictEqual(world.getPlaceableBlockReason('decor_brazier', cx - 1, cy, []), 'Blocked (doorway entrance)', 'decor_brazier blocked at live WOOD_DOOR');
  assert.strictEqual(world.getPlaceableBlockReason('carved_lantern', cx + 1, cy, []), 'Blocked (doorway entrance)', 'carved_lantern blocked at live WOOD_DOOR');
  assert.strictEqual(world.getPlaceableBlockReason('decor_fence', cx + 1, cy + 1, []), '', 'decor_fence allowed diagonally from WOOD_DOOR');
  assert.strictEqual(world.getPlaceableBlockReason('decor_brazier', cx - 1, cy - 1, []), '', 'decor_brazier allowed diagonally from WOOD_DOOR');

  // 2. WOOD_GATE & DECOR_LANTERN never trigger doorway entrance block
  const gx = cx - 6;
  const gy = cy;
  assert.ok(world.placePlayerProp('wood_gate', gx, gy, [], () => {}), 'wood_gate placed');
  assert.strictEqual(world.getPlaceableBlockReason('decor_fence', gx + 1, gy, []), '', 'decor_fence allowed next to wood_gate');
  assert.strictEqual(world.getPlaceableBlockReason('decor_brazier', gx, gy + 1, []), '', 'decor_brazier allowed next to wood_gate');
  assert.ok(world.placePlayerProp('decor_lantern', gx - 3, gy, [], () => {}), 'decor_lantern placed');
  assert.strictEqual(world.getPlaceableBlockReason('decor_fence', gx - 2, gy, []), '', 'decor_fence allowed next to decor_lantern');

  // 3. Stale estate exitDoorX/Y & dead ruin door & orphaned outdoor stairs do NOT trigger doorway block
  const rx = cx;
  const ry = cy + 6;
  world.estates = [{ id: 99, exitDoorX: rx, exitDoorY: ry, roomIds: [] }];
  assert.strictEqual(world.getPlaceableBlockReason('decor_fence', rx, ry + 1, []), '', 'stale estate exitDoor must not block fence');
  world.setTile(rx, ry, T.WOOD_DOOR);
  world.ruinEstateGrid[ry * world.w + rx] = 99;
  world.structureEstateGrid[ry * world.w + rx] = 0;
  world.grid[ry][rx].doorRoomId = 0;
  world.grid[ry][rx].doorRoomIdB = 0;
  assert.strictEqual(world.isDoorwayThresholdTile(rx, ry + 1), false, 'dead ruin door must not trigger doorway threshold');
  assert.strictEqual(world.getPlaceableBlockReason('decor_fence', rx, ry + 1, []), '', 'decor_fence allowed beside dead ruin door');

  const sx = cx + 4;
  const sy = cy + 6;
  world.setTile(sx, sy, T.LOFT_STAIRS);
  world.grid[sy][sx].isIndoors = false;
  world.grid[sy][sx].roomId = 0;
  assert.strictEqual(world.isDoorwayThresholdTile(sx, sy + 1), false, 'orphaned outdoor LOFT_STAIRS must not trigger doorway threshold');

  // 4. Bridge approach stays distinct from doorway entrance; player_road allowed, solid props report bridge approach
  const bx = cx - 6;
  const by = cy + 6;
  world.setTile(bx, by, T.WOOD_BRIDGE);
  assert.strictEqual(world.isDoorwayThresholdTile(bx, by + 1), false, 'bridge approach must not report as doorway threshold');
  assert.strictEqual(world.getPlaceableBlockReason('player_road', bx, by + 1, []), '', 'player_road allowed at bridge approach');
  assert.strictEqual(world.getPlaceableBlockReason('decor_fence', bx, by + 1, []), 'Blocked (bridge approach)', 'solid prop blocked at bridge approach with accurate message');

  console.log('[PASS] Doorway threshold fix: live doors only, WOOD_GATE excluded, cardinal-only, player_road & bridge approaches clean');
}

run();
