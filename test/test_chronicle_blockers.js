#!/usr/bin/env node
'use strict';

// Verification suite for Chronicle "Blockers" tab & centralized throttled TASK_BLOCKED logger
// Usage: node test/test_chronicle_blockers.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

test('1. index.html, style.css, main.js, and ui.js include Build and Blockers (replacing Build/Rot)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('data-chronicle-cat="blockers"'), 'index.html must include blockers filter chip');
  assert.ok(html.includes('<span>Blockers</span>'), 'index.html must label tab Blockers');
  assert.ok(html.includes('data-chronicle-cat="build"'), 'index.html must include restored build filter chip');
  assert.strictEqual(html.includes('Build/Rot'), false, 'Build/Rot label must be replaced');

  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(css.includes('.log-entry.blockers'), 'style.css must style .log-entry.blockers');
  assert.ok(css.includes('.cat-blockers .cat-dot'), 'style.css must style .cat-blockers .cat-dot');

  const v354 = html.match(/\?v=354/g) || [];
  assert.ok(v354.length >= 33, `expected >= 33 ?v=354 tags, got ${v354.length}`);
  assert.strictEqual((html.match(/\?v=341/g) || []).length, 0, 'no stale ?v=341 tags should remain');
});

test('2. Routine rot spam is suppressed while build completions route to build and blockers stay on blockers', () => {
  const { Sim } = loadSim.createSimContext(1201, { headless: true });
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  assert.deepStrictEqual(Array.from(Sim.CHRONICLE_CATEGORIES), ['crime', 'drama', 'life', 'season', 'build', 'blockers']);
  assert.strictEqual(Sim.classifyChronicleCategory('Completed Grand Town Hall!', 'build'), 'build');
  assert.strictEqual(Sim.classifyChronicleCategory('Bram blocked', 'blockers'), 'blockers');
  assert.strictEqual(world.addLog('Fresh berries rotted inside a wood crate at (12,14)!', 'build', { pos: [12, 14] }), null, 'routine berry rot spam must be suppressed');
  assert.strictEqual(world.addLog('Wood wall rotted apart at (10,10)', 'build', { pos: [10, 10] }), null, 'routine wall rot spam must be suppressed');
  const major = world.addLog('Town Hall built at (50,50)', 'build', { pos: [50, 50] });
  assert.ok(major && major.category === 'build', 'construction completions must route to build category');
});

test('3. world.logTaskBlocked dual-emits Chronicle + TASK_BLOCKED and throttles within 420 ticks', () => {
  const { Sim } = loadSim.createSimContext(1202, { headless: true });
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  Sim.Logger.reset(world);
  const npc = new Sim.NPC(7, 'Bram', 84, 52, { isFemale: 0 });
  npc.calling = 'Mason';

  world.tickCount = 100;
  const first = world.logTaskBlocked(npc, 'build wall', 'blocked_tile', 'blocked by berry bush', [84, 52]);
  assert.strictEqual(first, true);
  assert.strictEqual(world.chronicle.length, 1);
  assert.strictEqual(world.chronicle[0].category, 'blockers');
  assert.deepStrictEqual(Array.from(world.chronicle[0].pos), [84, 52]);
  assert.ok(world.chronicle[0].text.includes("Bram couldn't build wall at (84,52)"));
  assert.ok(world.chronicle[0].text.includes('blocked by berry bush'));

  // Immediate repeat within 420t must be suppressed
  world.tickCount = 250;
  const second = world.logTaskBlocked(npc, 'build wall', 'blocked_tile', 'blocked by berry bush', [84, 52]);
  assert.strictEqual(second, false);
  assert.strictEqual(world.chronicle.length, 1);

  // After 420t cooldown expires -> emits again
  world.tickCount = 521;
  const third = world.logTaskBlocked(npc, 'build wall', 'blocked_tile', 'blocked by berry bush', [84, 52]);
  assert.strictEqual(third, true);
  assert.strictEqual(world.chronicle.length, 2);

  // Verify Black Box TASK_BLOCKED payload
  let found = null;
  for (let i = 0; i < Sim.Logger.count; i++) {
    const e = Sim.Logger.entries[i];
    if (e && e.cat === 'TASK_BLOCKED') { found = e; break; }
  }
  assert.ok(found, 'Black Box must record TASK_BLOCKED');
  assert.strictEqual(found.data.npcId, 7);
  assert.strictEqual(found.data.calling, 'Mason');
  assert.strictEqual(found.data.reasonKey, 'blocked_tile');
  assert.deepStrictEqual(Array.from(found.data.pos), [84, 52]);
});

test('4. Real callsites emit throttled TASK_BLOCKED entries cleanly', () => {
  const { Sim } = loadSim.createSimContext(1203, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  Sim.Logger.reset(world);
  const npcs = [];
  world._npcsRef = npcs;

  // A. planIndustrialWorkshopSite fail -> zone_mismatch on craftOnly grain_silo with no Craft zone
  const noSite = world.planIndustrialWorkshopSite('grain_silo', npcs);
  assert.strictEqual(noSite, null);
  assert.strictEqual(world._lastWsPlanFailReason, 'zone_mismatch');

  // B. Town Hall flagging missing stone -> no_materials
  const x0 = world.spawnAnchorX - 5;
  const y0 = world.spawnAnchorY - 3;
  for (let y = y0 - 2; y < y0 + 10; y++) {
    for (let x = x0 - 2; x < x0 + 13; x++) {
      if (world.inBounds(x, y)) world.setTile(x, y, T.GRASS);
    }
  }
  // Strip stone nodes inside unlocked area so acquireCivicTavernMaterial fails cleanly
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      if (world.grid[y][x].type === T.STONE_NODE) world.setTile(x, y, T.GRASS);
    }
  }
  world.mootHallProject = {
    x0, y0, w: 11, h: 7, doorX: x0 + 5, doorX2: x0 + 5, doorY: y0 + 6,
    stoopX: x0 + 5, stoopY: y0 + 7, daisX: x0 + 5, daisY: y0 + 1, urnX: x0 + 5, urnY: y0 + 3,
    braziers: [], benches: [], carpet: [], stakedTick: 0, lastProgressTick: 0, unreachFails: 0
  };
  world.day = 5;
  const reidar = new Sim.NPC(1, 'Reidar', x0 + 1, y0 + 1, { isFemale: 0 });
  reidar.calling = 'Mason';
  reidar.hunger = 95;
  reidar.warmth = 95;
  reidar.hp = 100;
  reidar.inventory.stone = 0;
  reidar.inventory.wood = 0;
  npcs.push(reidar);
  reidar.tryBuildCivicMootHall(world, npcs, null);
  const matBlocker = world.chronicle.find((e) => e.category === 'blockers' && /no_materials|missing stone/i.test(e.text));
  assert.ok(matBlocker, 'Town Hall missing stone must log a blockers entry');

  // C. Unreachable locked Frontier target -> frontier_locked
  let lx = -1, ly = -1;
  for (let y = 0; y < world.h && lx < 0; y++) {
    for (let x = 0; x < world.w; x++) {
      if (world.grid[y][x].frontierLocked) { lx = x; ly = y; break; }
    }
  }
  assert.ok(lx >= 0, 'expected a locked frontier tile');
  reidar.action = 'Heading to quarry stone';
  reidar.recordUnreachablePathTarget(world, lx, ly, false, 90);
  const fBlocker = world.chronicle.find((e) => e.category === 'blockers' && /locked frontier/i.test(e.text));
  assert.ok(fBlocker, 'locked frontier target must log a frontier_locked blockers entry');

  // Verify all 32 scripts parse cleanly
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32);
});

test('5. A* failure diagnostics populate from/to/failReason/nodesExpanded/nodeCap/goalTile on TASK_BLOCKED and Chronicle', () => {
  const { Sim } = loadSim.createSimContext(1204, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  Sim.Logger.reset(world);
  const cx = world.spawnAnchorX;
  const cy = world.spawnAnchorY;
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      if (world.inBounds(cx + dx, cy + dy)) world.setTile(cx + dx, cy + dy, T.GRASS);
    }
  }
  const npc = new Sim.NPC(9, 'Soren', cx, cy, { isFemale: 0 });
  npc.action = 'Building Wood Cottage';

  const latestTb = () => {
    for (let i = Sim.Logger.count - 1; i >= 0; i--) {
      const e = Sim.Logger.entries[i];
      if (e && e.cat === 'TASK_BLOCKED') return e;
    }
    return null;
  };

  // A. goal_solid (moveAdjacentTo a solid tile whose 4 cardinal neighbors are also solid walls)
  const sx = cx + 3, sy = cy;
  world.setTile(sx, sy, T.STONE_WALL);
  world.setTile(sx - 1, sy, T.STONE_WALL);
  world.setTile(sx + 1, sy, T.STONE_WALL);
  world.setTile(sx, sy - 1, T.STONE_WALL);
  world.setTile(sx, sy + 1, T.STONE_WALL);
  world.tickCount = 100;
  npc.moveAdjacentTo(world, sx, sy);
  assert.strictEqual(world._lastPathFail.failReason, 'goal_solid');
  const tbGs = latestTb();
  assert.ok(tbGs && tbGs.data.failReason === 'goal_solid', 'goal_solid TASK_BLOCKED recorded');
  assert.ok(world.chronicle[0].text.includes('[goal_solid]'));
  // Clean up neighbors before part B
  world.setTile(sx, sy, T.GRASS);
  world.setTile(sx - 1, sy, T.GRASS);
  world.setTile(sx + 1, sy, T.GRASS);
  world.setTile(sx, sy - 1, T.GRASS);
  world.setTile(sx, sy + 1, T.GRASS);

  // B. exhausted (NPC genuinely walled off inside a small stone room -> queue empties before budget)
  const gx = cx + 4, gy = cy + 3;
  world.setTile(gx, gy, T.GRASS);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      world.setTile(cx + dx, cy + dy, T.STONE_WALL);
    }
  }
  world.tickCount = 700;
  npc.moveToward(world, gx, gy);
  const tbEx = latestTb();
  assert.ok(tbEx, 'exhausted TASK_BLOCKED recorded');
  assert.strictEqual(tbEx.data.failReason, 'exhausted');
  assert.deepStrictEqual(Array.from(tbEx.data.from), [cx, cy]);
  assert.deepStrictEqual(Array.from(tbEx.data.to), [gx, gy]);
  assert.ok(tbEx.data.nodesExpanded >= 0 && tbEx.data.nodeCap > 0, 'nodesExpanded and nodeCap populated');
  assert.ok(tbEx.data.goalTile.includes('grass'), `expected grass goalTile, got ${tbEx.data.goalTile}`);
  assert.ok(world.chronicle[0].text.includes('[exhausted]'), `expected [exhausted] tag in Chronicle: ${world.chronicle[0].text}`);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      world.setTile(cx + dx, cy + dy, T.GRASS);
    }
  }

  // C. budget_exceeded (tiny nodeCap on open field)
  world.tickCount = 1400;
  const openX = cx - 5, openY = cy - 5;
  const rCap = npc._findNextStepBFSPass(world, openX, openY, 36, false, 3, false, false);
  assert.strictEqual(rCap, null);
  assert.strictEqual(world._lastPathFail.failReason, 'budget_exceeded');
  assert.strictEqual(world._lastPathFail.nodeCap, 3);
  world.logTaskBlocked(npc, 'reach far target', 'unreachable', 'no walkable path found', [openX, openY]);
  const tbBud = latestTb();
  assert.strictEqual(tbBud.data.failReason, 'budget_exceeded');
  assert.strictEqual(tbBud.data.nodeCap, 3);
  assert.ok(world.chronicle[0].text.includes('[budget_exceeded]'));

  // D. frontier_locked
  let lx = -1, ly = -1;
  for (let y = 0; y < world.h && lx < 0; y++) {
    for (let x = 0; x < world.w; x++) {
      if (world.grid[y][x].frontierLocked) { lx = x; ly = y; break; }
    }
  }
  world.tickCount = 2100;
  npc.moveToward(world, lx, ly);
  const tbFl = latestTb();
  assert.strictEqual(tbFl.data.failReason, 'frontier_locked');
  assert.ok(tbFl.data.goalTile.includes('frontier_locked'));
  assert.ok(world.chronicle[0].text.includes('[frontier_locked]'));
});

console.log('ALL CHRONICLE BLOCKERS TESTS PASSED!');
