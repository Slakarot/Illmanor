#!/usr/bin/env node
'use strict';

// Verification suite for v2.9.6g — Craft-Zone Grain Silo Facility, 80% Expansion Gate & Indoor Granary Cap
// Usage: node test/test_v296g_grain_silo_and_indoor_cap.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

function buildSimpleHome(world, T, x0, y0) {
  for (let y = y0; y <= y0 + 5; y++) {
    for (let x = x0; x <= x0 + 6; x++) {
      const border = y === y0 || y === y0 + 5 || x === x0 || x === x0 + 6;
      if (border) {
        if (x === x0 + 3 && y === y0 + 5) world.setTile(x, y, T.WOOD_DOOR);
        else world.setTile(x, y, T.WOOD_WALL);
      } else {
        world.setTile(x, y, T.WOOD_FLOOR);
      }
    }
  }
  world.setTile(x0 + 3, y0 + 1, T.HEARTH);
  world.grid[y0 + 1][x0 + 3].fuel = 200;
  world.grid[y0 + 1][x0 + 3].temp = 240;
  world.recalculateRooms();
  return {
    rmId: world.grid[y0 + 2][x0 + 3].roomId,
    cx: x0 + 3, cy: y0 + 2,
    doorX: x0 + 3, doorY: y0 + 5,
    hearthX: x0 + 3, hearthY: y0 + 1
  };
}

function paintCraftRect(world, T, x0, y0, w, h) {
  for (let y = y0 - 2; y < y0 + h + 2; y++) {
    for (let x = x0 - 2; x < x0 + w + 2; x++) {
      if (world.inBounds(x, y)) world.setTile(x, y, T.GRASS);
    }
  }
  let added = 0;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const idx = y * world.w + x;
      if (world.zoneGrid[idx] !== 3) {
        world.zoneGrid[idx] = 3;
        world._zonedTileCount++;
        added++;
      }
    }
  }
  world._zoneCounts.craft = (world._zoneCounts.craft || 0) + added;
  world._zoneOverlayDirty = true;
  world._craftBbox = null;
}

test('1. Indoor granary spam fixed: tryBuildStorageStructure never builds indoors and maintainAndFurnishHome enforces unified <= 2 cap', () => {
  const { Sim } = loadSim.createSimContext(991, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const hx0 = world.spawnAnchorX - 3;
  const hy0 = world.spawnAnchorY - 2;
  for (let dy = -2; dy <= 8; dy++) {
    for (let dx = -2; dx <= 10; dx++) {
      if (world.inBounds(hx0 + dx, hy0 + dy)) world.setTile(hx0 + dx, hy0 + dy, T.GRASS);
    }
  }
  const home = buildSimpleHome(world, T, hx0, hy0);
  // Paint Craft zone far to the east so hasZones=true triggers the old indoor-home shortcut path
  const craftX = world.spawnAnchorX + 12;
  const craftY = world.spawnAnchorY - 3;
  paintCraftRect(world, T, craftX, craftY, 6, 5);

  const owner = new Sim.NPC(1, 'Tamsin', home.cx, home.cy, { isFemale: 1 });
  owner.homeRoomId = home.rmId;
  owner.houseX = home.cx;
  owner.houseY = home.cy;
  owner.inventory.stone = 5;
  owner.inventory.wood = 5;
  owner.hunger = 95;
  owner.warmth = 95;
  owner.hp = 100;
  npcs.push(owner);

  // tryBuildStorageStructure must pick a tile OUTSIDE the house (Craft zone), never inside homeRoomId
  const started = owner.tryBuildStorageStructure(world, { x: home.hearthX, y: home.hearthY }, T.STONE_GRANARY, 3, 'stone', 4, null);
  assert.strictEqual(started, true, 'must find outdoor Craft spot');
  assert.strictEqual(world.grid[owner._errandSpotY][owner._errandSpotX].isIndoors, false, 'communal Stone Granary MUST NOT be placed indoors');
  assert.strictEqual(world.zoneGrid[owner._errandSpotY * world.w + owner._errandSpotX], 3, 'communal Stone Granary must target Craft zone');

  // Unified indoor cap: place 2 full Stone Granaries inside the house; maintainAndFurnishHome must NOT add a 3rd
  world.setTile(hx0 + 1, hy0 + 1, T.STONE_GRANARY);
  world.grid[hy0 + 1][hx0 + 1].storage = { berries: 10, rations: 2, wood: 0, stone: 0, ownerId: owner.id };
  world.setTile(hx0 + 5, hy0 + 1, T.STONE_GRANARY);
  world.grid[hy0 + 1][hx0 + 5].storage = { berries: 10, rations: 2, wood: 0, stone: 0, ownerId: owner.id };
  const est = world.getEstateByRoomId(home.rmId);
  if (est) est.larderRoomId = home.rmId; // raise desiredStores to 2 (or 3)
  owner.clearWorkErrand('camp_storage');
  const builtThird = owner.maintainAndFurnishHome(world, npcs, null);
  let indoorStores = 0;
  for (let y = hy0 + 1; y <= hy0 + 4; y++) {
    for (let x = hx0 + 1; x <= hx0 + 5; x++) {
      const tp = world.grid[y][x].type;
      if (tp === T.STONE_GRANARY || tp === T.WOOD_CRATE) indoorStores++;
    }
  }
  assert.strictEqual(indoorStores, 2, `indoor WOOD_CRATE + STONE_GRANARY count must stay capped at 2 (builtThird=${builtThird})`);
});

test('2. Grain Silo is strictly Craft-zone only and builds from wood + stone with cap 240', () => {
  const { Sim } = loadSim.createSimContext(992, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  // Give grain need so emergent check passes
  world.stats.storedGrain = 12;

  // Without Craft zone: MUST refuse
  assert.strictEqual(world.canBuildNextFacility('grain_silo'), false, 'must refuse grain_silo when no Craft zone is painted');
  assert.strictEqual(world.planIndustrialWorkshopSite('grain_silo', npcs), null, 'must return null site with no Craft zone');

  const craftX = world.spawnAnchorX + 8;
  const craftY = world.spawnAnchorY - 4;
  paintCraftRect(world, T, craftX, craftY, 10, 6);

  assert.strictEqual(world.canBuildNextFacility('grain_silo'), true, 'must allow first grain_silo once Craft zone & grain exist');
  const site = world.planIndustrialWorkshopSite('grain_silo', npcs);
  assert.ok(site, 'must find valid 3x3 Craft-zone site for grain_silo');
  assert.strictEqual(world.zoneGrid[site.cy * world.w + site.cx], 3, 'grain_silo center must be in Craft zone');

  const mason = new Sim.NPC(1, 'Bram', site.cx, site.cy, { isFemale: 0 });
  mason.calling = 'Mason';
  mason.inventory.wood = 6;
  mason.inventory.stone = 6;
  mason.hunger = 95;
  mason.warmth = 95;
  mason.hp = 100;
  npcs.push(mason);

  const built = mason.tryBuildIndustrialWorkshop(world, npcs, null);
  assert.strictEqual(built, true, 'Mason must build Grain Silo in Craft zone from wood + stone');
  assert.strictEqual(world.countIndustrialWorkshops('grain_silo'), 1);
  const ws = world.industrialWorkshops[0];
  const coreTile = world.grid[ws.cy][ws.cx];
  assert.strictEqual(coreTile.type, T.GRAIN_SILO, 'core tile must be T.GRAIN_SILO');
  assert.strictEqual(coreTile.type.cap, 240, 'Grain Silo capacity must be 240');
});

test('3. 80% full gate blocks subsequent Grain Silos and Storehouses until existing ones hit >= 80%', () => {
  const { Sim } = loadSim.createSimContext(993, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const craftX = world.spawnAnchorX + 8;
  const craftY = world.spawnAnchorY - 4;
  paintCraftRect(world, T, craftX, craftY, 14, 8);
  world.stats.storedGrain = 10;

  const ws1 = world.completeIndustrialWorkshop('grain_silo', craftX, craftY, null, null);
  assert.ok(ws1, 'first grain_silo built');
  const t1 = world.grid[ws1.cy][ws1.cx];

  // 0% full -> blocked
  assert.strictEqual(world.canBuildNextFacility('grain_silo'), false, '0% full must block 2nd grain_silo');

  // 191/240 (79.58%) -> blocked
  t1.storage.grain = 191;
  assert.strictEqual(world.canBuildNextFacility('grain_silo'), false, '191/240 (79.6%) must block 2nd grain_silo');

  // Suppresses small outdoor STONE_GRANARY while below 80%
  const worker = new Sim.NPC(1, 'Aldric', craftX, craftY + 3, { isFemale: 0 });
  worker.inventory.wood = 8;
  worker.inventory.stone = 8;
  worker.inventory.hardwood = 8;
  worker.inventory.ashlar = 8;
  npcs.push(worker);
  const gNeed = worker.evaluateCommunalStorageNeed(world, craftX, craftY, T.STONE_GRANARY);
  assert.strictEqual(gNeed.allowed, false, 'small STONE_GRANARY must be suppressed while Grain Silo < 80%');
  assert.strictEqual(gNeed.suppressedByGrainSilo, true);

  // 192/240 (80.0%) -> unlocked!
  t1.storage.grain = 192;
  assert.strictEqual(world.canBuildNextFacility('grain_silo'), true, '192/240 (80.0%) must unlock 2nd grain_silo');

  // Storehouse 80% gate check
  const sh1 = world.completeIndustrialWorkshop('storehouse', craftX + 5, craftY, null, null);
  assert.ok(sh1, 'first storehouse built');
  const sht1 = world.grid[sh1.cy][sh1.cx];
  sht1.storage.berries = 175; // 175/220 = 79.5%
  assert.strictEqual(world.canBuildNextFacility('storehouse'), false, '175/220 must block 2nd storehouse');
  sht1.storage.berries = 176; // 176/220 = 80.0%
  assert.strictEqual(world.canBuildNextFacility('storehouse'), true, '176/220 must unlock 2nd storehouse');
});

test('4. Cultivator deposits grain into Grain Silo first, hungry NPC withdraws it, and Sim.Save round-trips cleanly', () => {
  const { Sim } = loadSim.createSimContext(994, { headless: true });
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [];
  world._npcsRef = npcs;

  const craftX = world.spawnAnchorX + 8;
  const craftY = world.spawnAnchorY - 4;
  paintCraftRect(world, T, craftX, craftY, 8, 6);
  const ws = world.completeIndustrialWorkshop('grain_silo', craftX, craftY, null, null);
  assert.ok(ws, 'Grain Silo created');

  const cult = new Sim.NPC(1, 'Elda', ws.cx, ws.cy + 1, { isFemale: 1 });
  cult.geniusRole = 'Cultivator';
  cult.inventory.grain = 5;
  cult.hunger = 95;
  npcs.push(cult);

  const deposited = cult.tryDepositCultivatorHarvest(world);
  assert.strictEqual(deposited, true, 'Cultivator must deposit grain into Grain Silo');
  const siloTile = world.grid[ws.cy][ws.cx];
  assert.ok((siloTile.storage.grain || 0) >= 4, `expected >= 4 grain in silo, got ${siloTile.storage.grain}`);

  const hungry = new Sim.NPC(2, 'Rory', ws.cx, ws.cy + 1, { isFemale: 0 });
  hungry.hunger = 20;
  hungry.inventory.berries = 0;
  npcs.push(hungry);
  const withdrew = hungry.withdrawFoodFromStorage(world);
  assert.strictEqual(withdrew, true, 'hungry NPC must withdraw grain from Grain Silo');
  assert.ok((hungry.inventory.grain || 0) >= 1, 'NPC must receive grain from Grain Silo');

  // Save/load round-trip
  const payload = Sim.Save.serialize(world, npcs, 'silo_test');
  const loaded = new Sim.World(null, { mapArchetype: 'classic_valley' });
  Sim.Save.deserialize(JSON.stringify(payload), loaded);
  assert.strictEqual(loaded.countIndustrialWorkshops('grain_silo'), 1, 'Grain Silo must survive save/load');
  assert.strictEqual(loaded.grid[ws.cy][ws.cx].type.id, T.GRAIN_SILO.id, 'GRAIN_SILO tile id must survive save/load');
  assert.ok((loaded.grid[ws.cy][ws.cx].storage.grain || 0) >= 1, 'stored grain must survive save/load');
});

test('5. All 32 src/*.js parse, BUILD_VERSION=v2.9.6g, index.html ?v=333, PATCH_NOTES[0]=v2.9.6g', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const { Sim } = loadSim.createSimContext(995, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.9.6g');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v2.9.6g');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.6g</title>'), 'index.html title must show v2.9.6g');
  const v333 = html.match(/\?v=333/g) || [];
  assert.ok(v333.length >= 33, `expected >= 33 ?v=333 tags, got ${v333.length}`);
  assert.strictEqual((html.match(/\?v=332/g) || []).length, 0, 'no stale ?v=332 tags should remain');
});

test('6. drawIndustrialWorkshops renders grain_silo (with fill gauge) without ReferenceError', () => {
  const ctxObj = loadSim.createSimContext(996, { headless: true });
  const { Sim } = ctxObj;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const craftX = world.spawnAnchorX + 8;
  const craftY = world.spawnAnchorY - 4;
  paintCraftRect(world, T, craftX, craftY, 8, 6);
  const ws = world.completeIndustrialWorkshop('grain_silo', craftX, craftY, null, null);
  assert.ok(ws, 'Grain Silo created for render smoke test');
  world.grid[ws.cy][ws.cx].storage.grain = 192; // 80% full -> green bar

  const overlaysSrc = fs.readFileSync(path.join(ROOT, 'src', 'renderer_overlays.js'), 'utf8');
  vm.runInContext(overlaysSrc, ctxObj.ctx, { filename: 'src/renderer_overlays.js' });

  const fillCalls = [];
  let lastFillStyle = '';
  const mockCtx = {
    get fillStyle() { return lastFillStyle; },
    set fillStyle(v) { lastFillStyle = v; },
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    save() {},
    restore() {},
    fillRect(x, y, w, h) { fillCalls.push({ x, y, w, h, color: lastFillStyle }); },
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    arc() {},
    stroke() {}
  };
  const App = {
    cfg: Sim.CONFIG,
    canvas: { width: 800, height: 600 },
    ctx: mockCtx,
    world,
    npcs: [],
    frameCounter: 0,
    enhancedVisuals: true,
    simSpeed: 1,
    camera: { x: 0, y: 0, w: 50, h: 40, zoom: 1 },
    PIN_PALETTE: [],
    MAX_DEATH_MARKERS: 0, deathMarkers: [],
    MAX_PINGS: 0, pings: [],
    MAX_EUREKA_RINGS: 0, eurekaRings: []
  };
  const state = {
    drawRoundedRect() {},
    spawnParticle() {},
    pushLight() {},
    blitPropSprite() {},
    getTimberFenceMask() { return 0; },
    FENCE_SPRITE_KEYS: []
  };

  const overlays = Sim.initRendererOverlays(App, state);
  assert.strictEqual(typeof overlays.drawIndustrialWorkshops, 'function');
  overlays.drawIndustrialWorkshops(16);

  const greenGaugeBar = fillCalls.find((c) => c.color === '#22c55e' && c.h === 3 && c.w > 0);
  assert.ok(greenGaugeBar, 'expected green >=80% fill-gauge bar drawn for grain_silo');
});

console.log('ALL v2.9.6g TESTS PASSED!');
