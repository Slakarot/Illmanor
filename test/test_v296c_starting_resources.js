#!/usr/bin/env node
'use strict';

// Verification suite for v2.9.6c — Guaranteed Starting-Quadrant Resources & Civic Site Protection
// Usage: node test/test_v296c_starting_resources.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.6c, index.html ?v=328, PATCH_NOTES[0]=v2.9.6c', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { Sim } = loadSim.createSimContext(960, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.9.6c');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v2.9.6c');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6c</title>'), 'index.html title must show v2.9.6c');
  const v328 = html.match(/\?v=328/g) || [];
  assert.ok(v328.length >= 33, `expected >= 33 ?v=328 tags, got ${v328.length}`);
  assert.strictEqual((html.match(/\?v=327/g) || []).length, 0, 'no stale ?v=327 tags should remain');
});

test('2. 20-seed world_gen audit across all archetypes guarantees >= 12 accessible stone, timber & berries inside unlocked starter area', () => {
  const { Sim } = loadSim.createSimContext(961, { headless: true });
  const T = Sim.CONFIG.TILES;
  const archetypes = ['classic_valley', 'river_isle', 'crag_pass', 'twin_rivers', 'confluence', 'random'];

  for (let i = 0; i < 20; i++) {
    const seed = 500 + i * 37;
    const arch = archetypes[i % archetypes.length];
    const { Sim: sSim } = loadSim.createSimContext(seed, { headless: true });
    const world = new sSim.World(null, { mapArchetype: arch });
    const ub = world.unlockedBounds;
    assert.ok(ub && ub.maxX > ub.minX && ub.maxY > ub.minY, `seed=${seed} missing unlockedBounds`);
    const comp = world.landCompGrid;
    const ug = world.unlockedTileGrid;
    const spawnComp = comp[world.spawnAnchorY * world.w + world.spawnAnchorX] || world._primaryLandComp;
    assert.ok(spawnComp > 0, `seed=${seed} invalid spawnComp`);

    const countAccessible = (tileDef, allowSelfWalkable) => {
      let c = 0;
      for (let y = ub.minY; y < ub.maxY; y++) {
        for (let x = ub.minX; x < ub.maxX; x++) {
          const t = world.grid[y][x];
          if (!t || t.frontierLocked || t.type !== tileDef) continue;
          if (ug && ug[y * world.w + x] === 0) continue;
          if (allowSelfWalkable && comp[y * world.w + x] === spawnComp) {
            c++;
            continue;
          }
          let adjOk = false;
          for (let d = 0; d < 4; d++) {
            const nx = d === 0 ? x + 1 : (d === 1 ? x - 1 : x);
            const ny = d === 2 ? y + 1 : (d === 3 ? y - 1 : y);
            if (!world.inBounds(nx, ny)) continue;
            const nIdx = ny * world.w + nx;
            const nt = world.grid[ny][nx];
            if (!nt || nt.frontierLocked || (ug && ug[nIdx] === 0)) continue;
            if (nt.type && nt.type.walkable && comp[nIdx] === spawnComp) {
              adjOk = true;
              break;
            }
          }
          if (adjOk) c++;
        }
      }
      return c;
    };

    const st = sSim.CONFIG.TILES.STONE_NODE;
    const tr = sSim.CONFIG.TILES.TREE;
    const br = sSim.CONFIG.TILES.BERRY_BUSH;
    const accStone = countAccessible(st, false);
    const accTrees = countAccessible(tr, false);
    const accBerries = countAccessible(br, true);

    assert.ok(accStone >= 12, `seed=${seed} arch=${arch} only ${accStone} accessible stones`);
    assert.ok(accTrees >= 40, `seed=${seed} arch=${arch} only ${accTrees} accessible trees`);
    assert.ok(accBerries >= 12, `seed=${seed} arch=${arch} only ${accBerries} accessible berries`);

    // Immediate spawn core must remain free of stone obstacles
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const cx = world.spawnAnchorX + dx;
        const cy = world.spawnAnchorY + dy;
        if (!world.inBounds(cx, cy)) continue;
        assert.notStrictEqual(world.grid[cy][cx].type, st, `seed=${seed} stone stamped inside spawn core`);
      }
    }
  }
  assert.ok(T.STONE_NODE);
});

test('3. Active civic sites are protected from salvage, abandoned registration, Clear-zone, and premature multi-builder expiry', () => {
  const { Sim } = loadSim.createSimContext(962, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const ax = world.spawnAnchorX;
  const ay = world.spawnAnchorY;
  const x0 = ax - 2;
  const y0 = ay - 2;
  world.mootHallProject = {
    x0, y0, w: 6, h: 5,
    doorX: x0 + 3, doorX2: x0 + 3, doorY: y0 + 4,
    stoopX: x0 + 3, stoopY: y0 + 5,
    forecourt: { minX: x0 + 1, maxX: x0 + 5, minY: y0 + 5, maxY: y0 + 6 },
    daisX: x0 + 3, daisY: y0 + 1, urnX: x0 + 3, urnY: y0 + 3,
    braziers: [], outerBraziers: [], benches: [], carpet: [],
    stakedTick: world.tickCount, lastProgressTick: world.tickCount,
    ticksSpent: 0, unreachFails: 0
  };
  world.setTile(x0, y0, T.STONE_WALL);

  // Active civic wall cannot be registered abandoned, counted salvageable, or cleared
  assert.strictEqual(world.isTileInActiveCivicProject(x0, y0, 0), true);
  assert.strictEqual(world.isTileInActiveCivicProject(x0 + 3, y0 + 5, 0), true, 'forecourt must be protected');
  assert.strictEqual(world.registerAbandonedSite({ x0, y0, w: 6, h: 5 }, 1, 'stalled', npcs), null);
  assert.strictEqual(world.countSiteSalvageableTiles({ x0, y0, w: 6, h: 5, salvageable: true }, npcs), 0);
  assert.strictEqual(world.isTileOwnedOrOccupied(x0, y0, npcs), true);

  // Forced abandoned site entry still yields zero work to Salvager
  world.abandonedSites.push({ id: 99, x0, y0, w: 6, h: 5, salvageable: true, reason: 'test' });
  const masonA = new Sim.NPC(1, 'Alden', x0, y0 + 5, { isFemale: 0 });
  masonA.calling = 'Mason';
  masonA.hunger = 90;
  masonA.warmth = 90;
  masonA.inventory.stone = 0;
  masonA.addTrait('salvager');
  const masonB = new Sim.NPC(2, 'Bram', x0 + 1, y0 + 5, { isFemale: 0 });
  masonB.calling = 'Mason';
  masonB.hunger = 90;
  masonB.warmth = 90;
  masonB.inventory.stone = 0;
  npcs.push(masonA, masonB);

  const salvDid = masonA.stepSalvagerDuty(world, npcs, null);
  assert.strictEqual(salvDid, false, 'salvager must not dismantle active civic site');
  assert.strictEqual(world.grid[y0][x0].type, T.STONE_WALL, 'civic wall must remain intact');

  // Multi-builder calls in the same tick only increment ticksSpent once
  world.tickCount = 500;
  world.day = 5;
  masonA.tryBuildCivicMootHall(world, npcs, null);
  const afterFirst = world.mootHallProject.ticksSpent;
  masonB.tryBuildCivicMootHall(world, npcs, null);
  assert.strictEqual(world.mootHallProject.ticksSpent, afterFirst, 'ticksSpent must be deduplicated per tick');

  // Waiting 5 days for materials without unreachFails must NOT expire the site
  world.tickCount = 500 + 840 * 5;
  masonA.tryBuildCivicMootHall(world, npcs, null);
  assert.ok(world.mootHallProject !== null, 'active civic project waiting on materials must not expire at 5 days');
});

test('4. Expired civic site applies 10-day coordinate cooldown, skips re-staking same tile, and persists through Sim.Save', () => {
  const { Sim } = loadSim.createSimContext(963, { headless: true });
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const x0 = world.spawnAnchorX - 2;
  const y0 = world.spawnAnchorY - 2;

  world.tickCount = 1000;
  world.recordCivicSiteCooldown('gaol', x0, y0, 5, 4, 10);
  assert.strictEqual(world.civicSiteCooldowns.length, 1);
  assert.strictEqual(world.getCivicSiteCooldownPenalty('gaol', x0, y0, 5, 4), Infinity, 'exact origin must be hard-skipped');
  assert.strictEqual(world.getCivicSiteCooldownPenalty('gaol', x0 + 1, y0 + 1, 5, 4), Infinity, 'near-exact origin must be hard-skipped');
  assert.strictEqual(world.getCivicSiteCooldownPenalty('tavern', x0, y0, 5, 4), 0, 'cooldown is scoped by civic kind');

  // Save/load round-trip preserves civicSiteCooldowns
  const payload = Sim.Save.serialize(world, [], 'test');
  const loadedWorld = new Sim.World(null, { skipGenerate: true });
  Sim.Save.deserialize(JSON.stringify(payload), loadedWorld);
  assert.ok(Array.isArray(loadedWorld.civicSiteCooldowns), 'civicSiteCooldowns must hydrate as array');
  assert.strictEqual(loadedWorld.civicSiteCooldowns.length, 1);
  assert.strictEqual(loadedWorld.getCivicSiteCooldownPenalty('gaol', x0, y0, 5, 4), Infinity);

  // After 10 days expire, origin is clear again
  loadedWorld.tickCount = 1000 + 840 * 10 + 5;
  assert.strictEqual(loadedWorld.getCivicSiteCooldownPenalty('gaol', x0, y0, 5, 4), 0);
});
