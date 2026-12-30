#!/usr/bin/env node
'use strict';

// Verification suite for Civic Fun Prop Balance (?v=339)
// Usage: node test/test_fun_prop_balance.js

const assert = require('assert');
const loadSim = require('./load_sim');

const { Sim } = loadSim.loadIntoGlobal({ headless: true });

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeFlatWorld() {
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.grid = [];
  for (let y = 0; y < world.h; y++) {
    const row = [];
    for (let x = 0; x < world.w; x++) {
      row.push({
        type: T.GRASS,
        temp: 18,
        moisture: 0.4,
        fuel: 0,
        integrity: 100,
        isIndoors: false,
        roomId: 0,
        onFire: false,
        frontierLocked: false
      });
    }
    world.grid.push(row);
  }
  world.unlockedBounds = { minX: 0, maxX: world.w - 1, minY: 0, maxY: world.h - 1 };
  world.unlockedTileGrid = new Uint8Array(world.w * world.h).fill(1);
  world.roadGrid = new Uint8Array(world.w * world.h);
  world.roomGrid = new Int16Array(world.w * world.h);
  world.structureEstateGrid = new Int16Array(world.w * world.h);
  world.lotEstateGrid = new Int16Array(world.w * world.h);
  world.playerProps = [];
  world.arenas = [];
  world.activeArenaBout = null;
  world._bardStages = [];
  world._diceTables = [];
  world._archeryButts = [];
  world._pillories = [];
  world.hour = 14.0;
  world.weather = 'Clear';
  world.day = 5;
  world.tickCount = 500;
  world.spawnAnchorX = 40;
  world.spawnAnchorY = 30;
  world.townMootPoint = { x: 40, y: 30 };
  world.civicMarks = 500;
  world.isTileUnlocked = () => true;
  world.isFootprintClear = () => true;
  world.rebuildTileRegistries = () => {};
  world.recalculateRooms = () => {};
  world.recalculateLandConnectivity = () => {};
  return world;
}

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

test('1. Weighted scoring, trait affinity & recency rotation', () => {
  const w = makeFlatWorld();
  const bard = w.placePlayerProp('bard_stage', 40, 26, []);
  const dice = w.placePlayerProp('dice_table', 40, 34, []);
  assert.ok(bard && dice, 'expected bard_stage and dice_table placed');

  // Neutral NPC equidistant from Bard (+12) and Dice (+8) picks Bard Stage
  const neutral = new Sim.NPC(1, 'Alden', 40, 30, { ageDays: 24, calling: 'Villager', traits: [] });
  neutral.fun = 45;
  neutral.hunger = 80;
  neutral.warmth = 80;
  assert.strictEqual(neutral.stepEntertainmentPropVisit(w, [neutral]), true);
  assert.strictEqual(neutral._funPropTargetKind, 'bard', 'neutral NPC should favor Bard Stage (+12 vs +8)');

  // After using Bard Stage, recency penalty rotates neutral NPC to Dice Table
  neutral.recordFunPropUse('bard', bard.id, w.tickCount);
  neutral._funPropTargetId = 0;
  neutral._funPropTargetKind = '';
  neutral._funPropWalkUntil = 0;
  neutral.setCd(Sim.CD.FUN_PROP, 0);
  neutral.x = 40; neutral.y = 30;
  assert.strictEqual(neutral.stepEntertainmentPropVisit(w, [neutral]), true);
  assert.strictEqual(neutral._funPropTargetKind, 'dice', 'recency penalty should rotate NPC from Bard to Dice');

  // Covetous Commonfolk picks Dice Table even at equal distance
  const gambler = new Sim.NPC(2, 'Corin', 40, 30, { ageDays: 24, calling: 'Commoner', traits: ['covetous'], isCommonfolk: true });
  gambler.isCommonfolk = true;
  gambler.fun = 45; gambler.hunger = 80; gambler.warmth = 80;
  assert.strictEqual(gambler.stepEntertainmentPropVisit(w, [gambler]), true);
  assert.strictEqual(gambler._funPropTargetKind, 'dice', 'covetous Commonfolk should favor Dice Table');

  // Festive/Silver-Tongued villager picks Bard Stage
  const festive = new Sim.NPC(3, 'Maren', 40, 30, { ageDays: 24, calling: 'Villager', traits: ['festive', 'silver_tongued'] });
  festive.fun = 45; festive.hunger = 80; festive.warmth = 80;
  assert.strictEqual(festive.stepEntertainmentPropVisit(w, [festive]), true);
  assert.strictEqual(festive._funPropTargetKind, 'bard', 'festive/silver_tongued NPC should favor Bard Stage');

  // After Arena use, recency rotation favors Bard/Dice instead of repeating Arena
  const brawler = new Sim.NPC(4, 'Tamsin', 40, 30, { ageDays: 26, calling: 'Villager', traits: [] });
  brawler.fun = 45; brawler.hunger = 80; brawler.warmth = 80;
  brawler.recordFunPropUse('arena', 99, w.tickCount);
  assert.strictEqual(brawler.stepEntertainmentPropVisit(w, [brawler]), true);
  assert.ok(brawler._funPropTargetKind === 'bard' || brawler._funPropTargetKind === 'dice');
});

test('2. Bard Stage allows solo performance by plain Commonfolk & pulls audience', () => {
  const w = makeFlatWorld();
  const bard = w.placePlayerProp('bard_stage', 40, 30, []);
  const performer = new Sim.NPC(1, 'Jory', 40, 30, { ageDays: 22, calling: 'Commoner', traits: [], isCommonfolk: true });
  performer.isCommonfolk = true;
  performer.fun = 50; performer.hunger = 80; performer.warmth = 80;
  const listener = new Sim.NPC(2, 'Willa', 40, 31, { ageDays: 22, calling: 'Commoner', traits: [], isCommonfolk: true });
  listener.isCommonfolk = true;
  listener.fun = 60; listener.hunger = 80; listener.warmth = 80;

  assert.strictEqual(performer.stepEntertainmentPropVisit(w, [performer, listener]), true);
  assert.strictEqual(performer.entMode, 'bard', 'plain Commonfolk should take open Bard Stage solo');
  assert.ok(performer.entTicksLeft >= 24, `expected solo Bard session >= 24 ticks, got ${performer.entTicksLeft}`);
  assert.strictEqual(bard.useCount, 1);

  assert.strictEqual(listener.stepEntertainmentPropVisit(w, [performer, listener]), true);
  assert.strictEqual(listener.entMode, 'bard_listen', 'nearby low-fun villager should join as audience');
  assert.strictEqual(bard.spectatorCount, 1);
  assert.strictEqual(bard.useCount, 1, 'listener must not inflate performance useCount');
});

test('3. Dice Table invite/wait -> solo roll & mid-session partner join', () => {
  const w = makeFlatWorld();
  const dice = w.placePlayerProp('dice_table', 40, 30, []);
  const p1 = new Sim.NPC(1, 'Bram', 40, 31, { ageDays: 25, calling: 'Villager', traits: [] });
  p1.fun = 50; p1.hunger = 80; p1.warmth = 80;

  // Start solo: invites players first instead of aborting
  assert.strictEqual(p1.startEntertainmentSession(w, dice, 'dice', 40, 31, [p1]), true);
  assert.strictEqual(p1._entWaitTicks, 12);
  assert.strictEqual(p1.action, 'Inviting players to Dice Table');
  assert.strictEqual(dice.useCount, 1);

  // Advance until wait expires -> rolls solo cleanly and completes with fun reward
  let sawSoloRoll = false;
  for (let i = 0; i < 40 && p1.entPropId > 0; i++) {
    w.tickCount++;
    assert.strictEqual(p1.stepActiveEntertainmentSession(w, [p1]), true);
    if (p1.action === 'Rolling dice solo at game table') sawSoloRoll = true;
  }
  assert.strictEqual(sawSoloRoll, true, 'solo Dice player should transition to rolling solo');
  assert.strictEqual(p1.entPropId, 0, 'solo Dice session should complete cleanly');
  assert.ok(p1.fun >= 65, `expected fun reward after solo dice, got ${p1.fun}`);

  // Partner join mid-wait
  const p2 = new Sim.NPC(2, 'Sera', 41, 30, { ageDays: 24, calling: 'Villager', traits: [] });
  p2.fun = 50; p2.hunger = 80; p2.warmth = 80;
  p1.setCd(Sim.CD.FUN_PROP, 0);
  p1.startEntertainmentSession(w, dice, 'dice', 40, 31, [p1, p2]);
  assert.strictEqual(p1._entWaitTicks, 12);
  p2.startEntertainmentSession(w, dice, 'dice', 41, 30, [p1, p2]);
  assert.strictEqual(p1._entDicePartnerId, p2.id);
  assert.strictEqual(p2._entDicePartnerId, p1.id);
  assert.strictEqual(p1._entWaitTicks, 0);
  assert.strictEqual(p2.action, 'Playing dice at game table');
});

test('4. Arena equalized cooldown, fun gate & recency stamping', () => {
  const w = makeFlatWorld();
  const arena = w.placePlayerProp('arena', 38, 28, []);
  const bard = w.placePlayerProp('bard_stage', 48, 30, []);
  assert.ok(arena && bard);

  const a = new Sim.NPC(1, 'Viggo', 40, 30, { ageDays: 26, calling: 'Watchman', traits: ['brawler'] });
  const b = new Sim.NPC(2, 'Hilde', 41, 30, { ageDays: 26, calling: 'Hunter', traits: [] });
  a.hp = 100; b.hp = 100; a.hunger = 80; b.hunger = 80; a.warmth = 80; b.warmth = 80;
  a.fun = 85; b.fun = 85;
  w._npcsRef = [a, b];

  // High fun & neutral trust -> Arena must NOT auto-schedule
  w.tickCount = 600;
  w._nextArenaBoutTick = 0;
  w.stepDuelingArenas([a, b]);
  assert.strictEqual(w.activeArenaBout, null, 'Arena must not pull high-fun non-rivals');

  // Drop fun -> bout schedules and resolves cleanly, stamping recency & 520t cooldown
  a.fun = 50; b.fun = 50;
  w.tickCount = 625;
  w.stepDuelingArenas([a, b]);
  assert.ok(w.activeArenaBout, 'Arena should schedule bout when fighters need fun');
  // Place inside ring and run to completion
  a.x = arena.x0 + 1; a.y = arena.y0 + 2;
  b.x = arena.x0 + 3; b.y = arena.y0 + 2;
  for (let t = 0; t < 260 && w.activeArenaBout; t++) {
    w.tickCount++;
    w.stepDuelingArenas([a, b]);
  }
  assert.strictEqual(w.activeArenaBout, null, 'Arena bout should finish');
  assert.strictEqual(a._lastFunPropKind, 'arena');
  assert.strictEqual(b._lastFunPropKind, 'arena');
  assert.ok(w._nextArenaBoutTick >= w.tickCount + 500, 'Arena post-bout cooldown must be >= 520t');
  assert.ok(arena.lastUsedTick > 0);
  // Immediately trying again within 480t must be rejected
  w._nextArenaBoutTick = 0;
  w.tickCount += 25;
  a.hp = 100; b.hp = 100; a.fun = 40; b.fun = 40;
  w.stepDuelingArenas([a, b]);
  assert.strictEqual(w.activeArenaBout, null, 'Arena per-prop 480t cooldown must block immediate repeat');
});

test('5. 20-day headless soak with 1 Arena, 1 Bard Stage, 1 Dice Table', () => {
  const savedRandom = Math.random;
  Math.random = makeRng(101);
  let engineErrs = 0;
  let loopWarns = 0;
  try {
    if (Sim._stampGrid) {
      Sim._stampGrid.fill(0);
      Sim._stampId = 1;
    }
    if (Sim.DVR && Sim.DVR.reset) Sim.DVR.reset();
    if (Sim.resetCustomNames) Sim.resetCustomNames();

    const cfg = Sim.CONFIG;
    const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
    const npcs = [];
    world._npcsRef = npcs;
    if (Sim.Logger && Sim.Logger.reset) Sim.Logger.reset(world);
    const origLog = world.log;

    const mainCastCount = cfg.MAIN_CAST_INITIAL || 12;
    const targetInitial = cfg.INITIAL_NPCS || 26;
    const spawnSpots = world.pickFoundingSpawnTiles ? world.pickFoundingSpawnTiles(targetInitial) : [];
    for (let si = 0; si < spawnSpots.length && npcs.length < targetInitial; si++) {
      const sp = spawnSpots[si];
      const wantGender = (npcs.length % 2 === 0) ? 'F' : 'M';
      const pickedName = Sim.pickUniqueName
        ? Sim.pickUniqueName(npcs, world, { isFounderOrMigrant: true, gender: wantGender })
        : cfg.NAMES[npcs.length % cfg.NAMES.length];
      const isFemale = (Sim.Appearances && Sim.Appearances.getGenderForName)
        ? (Sim.Appearances.getGenderForName(pickedName) === 'F' ? 1 : 0)
        : (wantGender === 'F' ? 1 : 0);
      const isCommonfolk = npcs.length >= mainCastCount;
      npcs.push(new Sim.NPC(npcs.length + 1, pickedName, sp.x, sp.y, isCommonfolk ? { isCommonfolk: true, isFemale } : { isFemale }));
    }
    if (world.seedInitialAcquaintanceJitter) world.seedInitialAcquaintanceJitter(npcs);
    if (Sim.balanceMainCastFounders) Sim.balanceMainCastFounders(world, npcs, Math.min(mainCastCount, npcs.length));
    if (Sim.ensureStartingFestiveCommonfolk) Sim.ensureStartingFestiveCommonfolk(npcs);
    world.civicMarks = 500;

    // Helper: find clear walkable spot near spawn inside unlocked bounds
    const findClear = (prefX, prefY, w, h) => {
      const T = Sim.CONFIG.TILES;
      const kind = w === 5 ? 'arena' : (w === 2 ? 'bard_stage' : 'dice_table');
      for (let rad = 0; rad <= 26; rad++) {
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dx = -rad; dx <= rad; dx++) {
            if (Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
            const x0 = prefX + dx;
            const y0 = prefY + dy;
            if (x0 < 2 || y0 < 2 || x0 + w >= world.w - 2 || y0 + h >= world.h - 2) continue;
            if (world.canPlacePlayerProp(kind, x0, y0, npcs)) {
              return { x0, y0 };
            }
          }
        }
      }
      // Clear a flat patch near spawn if terrain is dense
      for (let dy = 0; dy < h + 2; dy++) {
        for (let dx = 0; dx < w + 2; dx++) {
          const tx = Math.max(2, Math.min(world.w - 3, prefX + dx));
          const ty = Math.max(2, Math.min(world.h - 3, prefY + dy));
          if (world.grid[ty] && world.grid[ty][tx]) {
            world.setTile(tx, ty, T.GRASS, null, null, true);
          }
        }
      }
      return { x0: prefX, y0: prefY };
    };

    const sx = world.spawnAnchorX || Math.floor(world.w / 2);
    const sy = world.spawnAnchorY || Math.floor(world.h / 2);
    const aPos = findClear(sx + 6, sy - 4, 5, 5);
    const arena = world.placePlayerProp('arena', aPos.x0, aPos.y0, npcs);
    const bPos = findClear(sx - 5, sy + 2, 2, 1);
    const bard = world.placePlayerProp('bard_stage', bPos.x0, bPos.y0, npcs);
    const dPos = findClear(sx + 2, sy + 5, 1, 1);
    const dice = world.placePlayerProp('dice_table', dPos.x0, dPos.y0, npcs);
    assert.ok(arena && bard && dice, `expected all 3 props placed: arena=${!!arena}, bard=${!!bard}, dice=${!!dice}`);

    const loopWarnSamples = [];
    let funPropLoopWarns = 0;
    const origRecord = Sim.Logger ? Sim.Logger.record.bind(Sim.Logger) : null;
    if (Sim.Logger && origRecord) {
      Sim.Logger.record = (type, msg, data, wRef) => {
        if (type === 'ENGINE_ERR') engineErrs++;
        if (type === 'LOOP_WARN') {
          loopWarns++;
          if (/arena|bard|dice|archery|fun prop/i.test(String(msg || ''))) funPropLoopWarns++;
          if (loopWarnSamples.length < 20) loopWarnSamples.push(`T${wRef ? wRef.tickCount : '?'} ${msg}`);
        }
        return origRecord(type, msg, data, wRef);
      };
    }

    const totalTicks = 20 * 840; // 20 full days
    for (let t = 0; t < totalTicks; t++) {
      try {
        world.step();
        for (let i = 0; i < npcs.length; i++) {
          npcs[i].step(world, npcs, origLog);
        }
      } catch (err) {
        engineErrs++;
        console.error(`ENGINE_ERR at T${world.tickCount}:`, err.message);
        break;
      }
    }

    if (Sim.Logger && origRecord) Sim.Logger.record = origRecord;

    const aUses = arena.useCount || 0;
    const aSpecs = arena.spectatorCount || 0;
    const bUses = bard.useCount || 0;
    const bSpecs = bard.spectatorCount || 0;
    const dUses = dice.useCount || 0;
    const maxUse = Math.max(aUses, bUses, dUses);
    const minUse = Math.min(aUses, bUses, dUses);
    console.log(`SOAK 20d (seed 101): Arena=${aUses} (${aSpecs} specs) | Bard=${bUses} (${bSpecs} listeners) | Dice=${dUses} | ratio=${minUse > 0 ? (maxUse / minUse).toFixed(2) : 'Inf'}x | ENGINE_ERR=${engineErrs} | LOOP_WARN=${loopWarns} (funProp=${funPropLoopWarns})`);
    if (loopWarnSamples.length > 0) {
      console.log('LOOP_WARN samples:');
      for (const s of loopWarnSamples) console.log('  ' + s);
    }

    assert.strictEqual(engineErrs, 0, `expected 0 ENGINE_ERR, got ${engineErrs}`);
    assert.strictEqual(funPropLoopWarns, 0, `expected 0 fun-prop LOOP_WARN, got ${funPropLoopWarns}`);
    assert.ok(aUses >= 4, `expected Arena uses >= 4, got ${aUses}`);
    assert.ok(bUses >= 6, `expected Bard Stage uses >= 6, got ${bUses}`);
    assert.ok(dUses >= 6, `expected Dice Table uses >= 6, got ${dUses}`);
    assert.ok(bSpecs >= 3, `expected Bard listeners >= 3, got ${bSpecs}`);
    assert.ok(maxUse <= minUse * 3, `expected balanced ratio <= 3x, got Arena=${aUses}, Bard=${bUses}, Dice=${dUses}`);
  } finally {
    Math.random = savedRandom;
  }
});

console.log('ALL FUN PROP BALANCE TESTS PASSED!');
