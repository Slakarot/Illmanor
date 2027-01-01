#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeMemoryStorage() {
  const map = Object.create(null);
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); },
    removeItem: (k) => { delete map[k]; }
  };
}

function makeStubEl() {
  return {
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    style: {},
    dataset: {},
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() {},
    setAttribute() {},
    getAttribute() { return ''; },
    closest() { return null; }
  };
}

function clearArea(world, T, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false;
      t.onFire = false;
      t.temp = 20;
      t.roomId = 0;
      t.frontierLocked = false;
      t.playerPropId = 0;
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function main() {
  verifyAllScriptsParse();

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('Custom seeds disable Codex unlocks.'), 'Menu must show custom-seed Codex note');
  assert.strictEqual((html.match(/\?v=362/g) || []).length, 35, 'Expected 35 ?v=362 tags');

  const store = makeMemoryStorage();
  const elMap = Object.create(null);
  const mockDoc = {
    body: makeStubEl(),
    documentElement: makeStubEl(),
    getElementById: (id) => (elMap[id] || (elMap[id] = makeStubEl())),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => makeStubEl(),
    addEventListener() {}
  };
  const { ctx, Sim } = createSimContext(3510, {
    headless: false,
    localStorage: store,
    document: mockDoc,
    exclude: [/^src\/(audio|renderer.*|main)\.js$/]
  });
  const T = Sim.CONFIG.TILES;

  // Check 1: Ringleader sector lead seats cleanly & all 4 Sector Leads render in Council card
  {
    const world = new Sim.World();
    const cx = 60, cy = 50;
    clearArea(world, T, cx - 10, cy - 10, cx + 10, cy + 10);
    const ent = new Sim.NPC(1, 'Jesterella', cx, cy, { ageDays: 26, calling: 'Entertainer', traits: ['festive'] });
    const fm = new Sim.NPC(2, 'Bramwell', cx + 1, cy, { ageDays: 30, calling: 'Foreman' });
    const qm = new Sim.NPC(3, 'Maren', cx + 2, cy, { ageDays: 28, calling: 'Provisioner' });
    const wc = new Sim.NPC(4, 'Torin', cx + 3, cy, { ageDays: 32, calling: 'Watchman' });
    const roster = [ent, fm, qm, wc];
    world._npcsRef = roster;
    world.tavern = { doorX: cx, doorY: cy };
    world.tavernEstateId = 1;
    assert.strictEqual(world.getSectorTitleLabel('culture'), 'Ringleader');
    assert.strictEqual(world.isSectorMilestoneMet('culture', roster), true, 'Culture milestone should be met with tavern/Entertainer');
    world.evaluateSectorManagers(roster, null);
    assert.strictEqual(world.sectorManagers.culture, ent.id, 'Ringleader should seat the Entertainer');
    world.sectorManagers.industry = fm.id;
    world.sectorManagers.food = qm.id;
    world.sectorManagers.security = 0; // Vacant check

    const statsEl = makeStubEl();
    const uApp = {
      Sim, cfg: Sim.CONFIG, world, npcs: roster,
      logEl: makeStubEl(), inspectorEl: makeStubEl(), rosterEl: makeStubEl(),
      rosterListEl: makeStubEl(), rosterCountEl: makeStubEl(), rosterSearchEl: makeStubEl(),
      rosterPinSummaryEl: makeStubEl(), statsEl, tileTooltipEl: makeStubEl(),
      activeTab: 'stats', selection: null, selectedNpc: null, selectedNpcId: 0,
      PIN_PALETTE: ['#ef4444'], _suspectScratch: [], CHRONICLE_FILTER_KEY: 'cf',
      chronicleFilters: { crime: true, drama: true, life: true, season: true, build: true, blockers: false },
      spawnDeathMarker() {}, spawnChroniclePing() {}, clearSelection() {}
    };
    const ui = Sim.initUI(uApp);
    ui.setWorldStatsTab('civic');
    ui.renderWorldStats();
    const out = statsEl.innerHTML;
    assert.ok(out.includes('sector-leads-strip'), 'Council card must render Sector Leads strip');
    assert.ok(out.includes('[FOREMAN]') && out.includes('Bramwell'), 'FOREMAN link must render');
    assert.ok(out.includes('[QUARTERMASTER]') && out.includes('Maren'), 'QUARTERMASTER link must render');
    assert.ok(out.includes('[WATCH CAPT]') && out.includes('Vacant'), 'Unseated WATCH CAPT must render Vacant');
    assert.ok(out.includes('[RINGLEADER]') && out.includes('Jesterella'), 'RINGLEADER link must render');
    console.log('[PASS] Check 1: Ringleader seats cleanly & all 4 Sector Leads render in Council card');
  }

  // Check 2: Special Guest odds scaling (5% Y1, 10% Y2, 15% Y3+) & +2.5% pity bump capped at 25%
  {
    const world = new Sim.World();
    world.day = 5; world.crossroadsWavesWithoutGuest = 0;
    assert.strictEqual(world.getSpecialGuestRollChance(), 0.05);
    world.day = 30; world.crossroadsWavesWithoutGuest = 0;
    assert.strictEqual(world.getSpecialGuestRollChance(), 0.10);
    world.day = 55; world.crossroadsWavesWithoutGuest = 0;
    assert.strictEqual(world.getSpecialGuestRollChance(), 0.15);
    world.crossroadsWavesWithoutGuest = 2;
    assert.strictEqual(world.getSpecialGuestRollChance(), 0.20);
    world.crossroadsWavesWithoutGuest = 10;
    assert.strictEqual(world.getSpecialGuestRollChance(), 0.25, 'Pity bump must cap strictly at 25%');

    // Reset pity to 0 on arrival
    const origR = ctx.Math.random;
    ctx.Math.random = () => 0.01;
    world.generateCrossroadsBands([], { pierced: false });
    ctx.Math.random = origR;
    assert.strictEqual(world.crossroadsWavesWithoutGuest, 0, 'Pity counter must reset to 0 on Special Guest arrival');
    console.log('[PASS] Check 2: Special Guest odds scale Y1/Y2/Y3+ with +2.5% pity capped at 25%');
  }

  // Check 3: Anti-scum guardrails (custom seed lockout, early-abandon suppression, 3d settled-in Codex unlock)
  {
    Sim.Meta.reset();
    const customW = new Sim.World(null, { seed: 'MY_CUSTOM_SEED' });
    assert.strictEqual(customW.isCustomSeed, true);
    assert.strictEqual(Sim.Meta.unlockMeta('heretic_prophet', { world: customW }), false, 'Custom seed must block metaUnlocks');
    assert.strictEqual(Sim.Meta.unlockDiscoveredGuest(Sim.SPECIAL_GUESTS[0].id, { world: customW }), false, 'Custom seed must block guest unlocks');
    assert.strictEqual(Sim.Meta.getDiscoveredGuestCount(), 0);

    // Early-abandon lockout: lastRunPeakDay < 10 suppresses Day 5 guest roll, resumes Day 12+
    const earlyW = new Sim.World(null, { isCustomSeed: false, suppressEarlyGuestRoll: true });
    earlyW.day = 5;
    const origR = ctx.Math.random;
    ctx.Math.random = () => 0.0;
    const bandsD5 = earlyW.generateCrossroadsBands([], { pierced: false });
    assert.ok(!bandsD5.some(b => b.kind === 'special_guest' || (b.travelers && b.travelers.some(t => t.isSpecialGuest))),
      'Day 5 guest roll must be suppressed after early abandon');
    earlyW.day = 12;
    const bandsD12 = earlyW.generateCrossroadsBands([], { pierced: false });
    ctx.Math.random = origR;
    assert.ok(bandsD12.some(b => b.kind === 'special_guest' || (b.travelers && b.travelers.some(t => t.isSpecialGuest))),
      'Day 12+ guest roll must resume normally');

    // Admission + 3 full days lived requirement
    const w3 = new Sim.World(null, { isCustomSeed: false });
    clearArea(w3, T, 55, 45, 65, 55);
    const g = Sim.SPECIAL_GUESTS[2];
    const gBand = w3.createSpecialGuestBand(g, [], { pierced: false });
    const roster = [];
    w3._npcsRef = roster;
    w3.day = 10;
    w3.crossroads = { active: true, eventId: 1, entryX: 60, entryY: 50, bands: [gBand], remainingSec: 20, totalSec: 20, nextWaveDay: 10 };
    w3.resolveCrossroads(0, roster, null, false);
    assert.strictEqual(Sim.Meta.isGuestDiscovered(g.id), false, 'Must NOT unlock immediately on Day 10 admission');
    w3.day = 12;
    assert.strictEqual(w3.checkSettledSpecialGuestCodexUnlocks(roster, null), 0, '2 days lived must remain locked');
    w3.day = 13;
    assert.strictEqual(w3.checkSettledSpecialGuestCodexUnlocks(roster, null), 1, '3 full days lived must unlock');
    assert.strictEqual(Sim.Meta.isGuestDiscovered(g.id), true);
    Sim.Meta.reset();
    console.log('[PASS] Check 3: Custom seed lockout, early-abandon suppression & 3d settled-in unlock verified');
  }

  // Check 4: Flee / Yield water filter, berry-stash 45t commit window & interior doorway clearance
  {
    const world = new Sim.World();
    const cx = 60, cy = 50;
    clearArea(world, T, cx - 18, cy - 18, cx + 18, cy + 18);
    // Flood the whole flee-vector east band with water
    for (let y = cy - 14; y <= cy + 14; y++) {
      for (let x = cx + 6; x <= cx + 16; x++) world.setTile(x, y, T.WATER);
    }
    const runner = new Sim.NPC(1, 'Runner', cx, cy, { ageDays: 25 });
    const foe = new Sim.NPC(2, 'Foe', cx - 1, cy, { ageDays: 26 });
    runner._world = world;
    runner.startExileRetreat(world, foe);
    assert.ok(runner.fleeTarget, 'fleeTarget must be assigned');
    const destTile = world.grid[runner.fleeTarget.y][runner.fleeTarget.x];
    assert.notStrictEqual(destTile.type, T.WATER, 'Flee destination must NEVER be a water tile');
    assert.strictEqual(world.isTileWalkable(destTile), true, 'Flee destination must be walkable land');

    // Berry-stash 45-tick commit window blocks fun-prop interruption
    runner.fleeTarget = null;
    world.tickCount = 2000;
    world.hour = 19;
    runner.commitTaskHysteresis(world, 'stash_berries', 45, 'Stashing berries in camp');
    runner.fun = 20;
    world.playerProps = [{ id: 1, kind: 'story_firepit', x0: cx + 1, y0: cy, w: 1, h: 1, funAura: 12 }];
    assert.strictEqual(runner.stepEntertainmentPropVisit(world, [runner], null), false,
      'Active stash_berries commit must block Storyteller Firepit interruption');

    // Interior doorway clearance rejects prop directly behind a door
    world.setTile(cx, cy + 2, T.WOOD_DOOR);
    world.setTile(cx, cy + 1, T.WOOD_FLOOR);
    world.grid[cy + 1][cx].isIndoors = true;
    world.grid[cy + 1][cx].roomId = 1;
    assert.strictEqual(runner.blocksAnyDoorway(world, cx, cy + 1), true, 'Tile adjacent to WOOD_DOOR must be blocked');
    assert.strictEqual(runner.canPlaceInteriorPropAt(world, cx, cy + 1, true), false, 'Cannot place solid prop behind door');
    console.log('[PASS] Check 4: Flee water filter, berry-stash 45t commit & interior doorway clearance verified');
  }

  console.log('ALL v3.5.1 RINGLEADER, ANTI-SCUM & DAY-120 FIX CHECKS PASSED');
}

main();
