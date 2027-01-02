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
  if (world.isTileUnlocked) world.isTileUnlocked = () => true;
}

function run() {
  verifyAllScriptsParse();

  const { Sim } = createSimContext(4400, { headless: true });
  const T = Sim.CONFIG.TILES;

  // Check 1: Sim.computeDragLineTiles orthogonal straight & L-shaped geometry + buffer reuse
  const buf = [];
  const single = Sim.computeDragLineTiles(10, 10, 10, 10, '', buf);
  assert.strictEqual(single, buf, 'computeDragLineTiles must reuse outBuf');
  assert.strictEqual(single.length, 1);
  assert.strictEqual(single[0].x, 10);
  assert.strictEqual(single[0].y, 10);

  const horiz = Sim.computeDragLineTiles(5, 8, 9, 8, 'x');
  assert.strictEqual(horiz.length, 5);
  assert.deepStrictEqual(Array.from(horiz, (p) => `${p.x},${p.y}`), ['5,8', '6,8', '7,8', '8,8', '9,8']);

  const vert = Sim.computeDragLineTiles(5, 10, 5, 6, 'y');
  assert.strictEqual(vert.length, 5);
  assert.deepStrictEqual(Array.from(vert, (p) => `${p.x},${p.y}`), ['5,10', '5,9', '5,8', '5,7', '5,6']);

  const lX = Sim.computeDragLineTiles(2, 2, 4, 4, 'x');
  assert.strictEqual(lX.length, 5, 'X-first L-shape must have no duplicate corner');
  assert.deepStrictEqual(Array.from(lX, (p) => `${p.x},${p.y}`), ['2,2', '3,2', '4,2', '4,3', '4,4']);

  const lY = Sim.computeDragLineTiles(2, 2, 4, 4, 'y');
  assert.strictEqual(lY.length, 5, 'Y-first L-shape must have no duplicate corner');
  assert.deepStrictEqual(Array.from(lY, (p) => `${p.x},${p.y}`), ['2,2', '2,3', '2,4', '3,4', '4,4']);
  console.log('[PASS] Check 1: Sim.computeDragLineTiles geometry, L-shape axes & zero-alloc buffer reuse');

  // Check 2: Road line-drag skips water/blocked tiles, commits valid tiles in one batch, single-click works
  const world = new Sim.World();
  clearGrass(world, T, 50, 40, 80, 70);
  world.civicMarks = 200;
  world.setTile(54, 45, T.WATER, null, null, true); // middle obstacle
  const roadLogs = [];
  const rRes = world.commitPlaceableLine('player_road', 52, 45, 56, 45, 'x', [], (m) => roadLogs.push(m));
  assert.strictEqual(rRes.placedCount, 4, 'Road line must place 4 valid tiles and skip water tile');
  assert.strictEqual(rRes.skippedCount, 1, 'Road line must count 1 skipped water tile');
  assert.strictEqual(world.grid[45][52].type, T.PACKED_ROAD);
  assert.strictEqual(world.grid[45][54].type, T.WATER, 'Water tile must remain water');
  assert.strictEqual(world.grid[45][56].type, T.PACKED_ROAD);
  assert.strictEqual(roadLogs.length, 1, 'Batch commit must emit 1 summary log');

  // Single-tile click (start === end)
  const rSingle = world.commitPlaceableLine('player_road', 52, 47, 52, 47, '', [], () => {});
  assert.strictEqual(rSingle.placedCount, 1, 'Single-click road placement must work');
  console.log('[PASS] Check 2: Road line-drag skips water, batches summary log & supports single click');

  // Check 3: Fence L-shaped line-drag skips invalid tiles and enforces Civic Marks budget
  world.setTile(62, 48, T.WATER, null, null, true);
  const origCost = world.getEffectivePlaceableCost.bind(world);
  world.getEffectivePlaceableCost = (k) => (k === 'decor_fence' ? 5 : origCost(k));
  world.civicMarks = 15; // Enough for exactly 3 fences at 5 Marks each
  const fRes = world.commitPlaceableLine('decor_fence', 60, 48, 63, 50, 'x', [], () => {});
  assert.strictEqual(fRes.placedCount, 3, 'Fence line-drag must stop placing when Civic Marks run out');
  assert.strictEqual(fRes.spentMarks, 15, 'Spent Marks must match 3 x 5 = 15');
  assert.strictEqual(world.civicMarks, 0, 'Remaining Marks must be 0');
  assert.strictEqual(world.grid[48][62].type, T.WATER, 'Water tile must be skipped during fence line-drag');
  world.getEffectivePlaceableCost = origCost;
  console.log('[PASS] Check 3: Fence line-drag skips invalid tiles and enforces Civic Marks budget');

  // Check 4: Box-drag Remove Decor clears decor & fences ONLY (never houses, walls, roads, Stocks, or Arena)
  const w2 = new Sim.World();
  clearGrass(w2, T, 40, 40, 75, 70);
  w2.civicMarks = 500;
  // Place removable decor & fences
  assert.ok(w2.placePlayerProp('decor_fence', 45, 45, [], null));
  assert.ok(w2.placePlayerProp('decor_fence', 46, 45, [], null));
  assert.ok(w2.placePlayerProp('wood_gate', 47, 45, [], null));
  assert.ok(w2.placePlayerProp('decor_bench', 45, 46, [], null));
  assert.ok(w2.placePlayerProp('decor_flower_bed', 46, 46, [], null));
  assert.ok(w2.placePlayerProp('decor_lantern', 47, 46, [], null));
  // Place protected items inside the exact same rectangle (44..55, 44..55)
  assert.ok(w2.placePlayerProp('player_road', 48, 45, [], null));
  assert.ok(w2.placePlayerProp('pillory', 49, 45, [], null));
  assert.ok(w2.placePlayerProp('arena', 50, 46, [], null));
  w2.setTile(45, 48, T.WOOD_WALL, null, null, true);
  w2.setTile(46, 48, T.WOOD_FLOOR, null, null, true);

  const preview = w2.getRemovableDecorInRect(44, 44, 55, 55);
  assert.strictEqual(preview.length, 6, `Expected strictly 6 removable decor/fence props, got ${preview.length}`);
  assert.ok(preview.every((p) => p.kind !== 'player_road' && p.kind !== 'pillory' && p.kind !== 'arena'),
    'Preview must exclude roads, Stocks, and Arena');

  const rmLogs = [];
  const rmRes = w2.removeDecorInRect(44, 44, 55, 55, [], (m) => rmLogs.push(m));
  assert.strictEqual(rmRes.removedCount, 6, 'Must remove all 6 decor/fence props in one batch');
  assert.strictEqual(rmLogs.length, 1, 'Batch remove must emit 1 summary log');
  assert.strictEqual(w2.grid[45][45].type, T.GRASS);
  assert.strictEqual(w2.grid[45][46].type, T.GRASS);
  assert.strictEqual(w2.grid[45][47].type, T.GRASS);
  assert.strictEqual(w2.grid[46][45].type, T.GRASS);
  assert.strictEqual(w2.grid[46][46].type, T.GRASS);
  assert.strictEqual(w2.grid[46][47].type, T.GRASS);
  // Verify protected tiles survived completely untouched
  assert.strictEqual(w2.grid[45][48].type, T.PACKED_ROAD, 'Road must NOT be removed by Remove Decor');
  assert.strictEqual(w2.grid[45][49].type, T.PILLORY, 'Stocks must NOT be removed by Remove Decor');
  assert.strictEqual(w2.grid[46][50].type.propKind, 'arena', 'Arena perimeter must NOT be removed by Remove Decor');
  assert.strictEqual(w2.grid[47][51].type, T.ARENA_SAND, 'Arena interior sand must NOT be removed by Remove Decor');
  assert.strictEqual(w2.grid[48][45].type, T.WOOD_WALL, 'Building wall must NOT be removed by Remove Decor');
  assert.strictEqual(w2.grid[48][46].type, T.WOOD_FLOOR, 'House floor must NOT be removed by Remove Decor');
  console.log('[PASS] Check 4: Box-drag Remove Decor clears decor/fences while protecting roads, buildings & civic props');

  // Check 5: UI & main.js cancel safety wiring + ?v=404 check
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.strictEqual((html.match(/\?v=404/g) || []).length, 38, 'Expected 38 ?v=404 tags');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'src', 'ui.js'), 'utf8');
  assert.ok(uiSrc.includes('data-place-kind="remove_decor"'), 'Decor drawer must include Remove Decor button');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8');
  assert.ok(mainSrc.includes('App.cancelLineDrag()'), 'main.js must wire cancelLineDrag on Esc/right-click/blur');
  assert.ok(mainSrc.includes('App.cancelDecorRemoveDrag()'), 'main.js must wire cancelDecorRemoveDrag on Esc/right-click/blur');
  console.log('[PASS] Check 5: UI Remove Decor button, Escape/right-click cancel wiring & 38x ?v=404');

  // Check 6: Top-level Decor button split, mutual exclusivity, complete non-overlapping partition & scrubCanvasWrap safety
  assert.ok(html.includes('id="canvas-bottom-pills"'), 'index.html must wrap bottom pills in #canvas-bottom-pills');
  const civicPillPos = html.indexOf('id="civic-fun-pill"');
  const decorPillPos = html.indexOf('id="decor-pill"');
  const zoningPillPos = html.indexOf('id="zoning-pill"');
  assert.ok(civicPillPos > 0 && decorPillPos > civicPillPos && zoningPillPos > decorPillPos,
    '#decor-pill must sit immediately between #civic-fun-pill and #zoning-pill');
  assert.ok(html.includes('id="decor-pill" class="decor-pill"') && html.includes('data-tip="Town Decorations'),
    '#decor-pill must include data-tip hover tooltip');
  assert.ok(html.indexOf('id="civic-decor-drawer"') > html.indexOf('id="btn-civic-fun-hide"'),
    '#civic-decor-drawer must be promoted outside #civic-fun-bar');
  assert.ok(uiSrc.includes("ch.id !== 'canvas-bottom-pills'") && uiSrc.includes("ch.id !== 'civic-decor-drawer'"),
    'scrubCanvasWrap must allowlist #canvas-bottom-pills and #civic-decor-drawer');

  // Verify live Sim.initUI partition & mutual exclusivity with stub DOM
  const makeStubNode = (id, initHidden = false) => {
    const classes = new Set(initHidden ? ['hidden'] : []);
    const listeners = {};
    const attrs = {};
    let queriedBtns = [];
    const node = {
      id,
      innerHTML: '',
      textContent: '',
      value: '',
      checked: false,
      disabled: false,
      style: {},
      dataset: {},
      children: [],
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, f) => {
          if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); }
          else if (f) classes.add(c); else classes.delete(c);
        },
        contains: (c) => classes.has(c)
      },
      setAttribute: (k, v) => { attrs[k] = String(v); },
      getAttribute: (k) => (attrs[k] !== undefined ? attrs[k] : null),
      addEventListener: (evt, fn) => {
        if (!listeners[evt]) listeners[evt] = [];
        listeners[evt].push(fn);
      },
      dispatchClick: () => {
        const list = listeners.click || [];
        for (let i = 0; i < list.length; i++) list[i]({ target: node });
      },
      querySelector: () => null,
      querySelectorAll: (sel) => {
        if (sel === '[data-place-kind]') {
          const out = [];
          const srcHtml = id === 'civic-fun-bar' ? (elMap['civic-fun-list'].innerHTML) : (elMap['civic-decor-list'].innerHTML);
          const re = /data-place-kind="([^"]+)"/g;
          let m;
          while ((m = re.exec(srcHtml)) !== null) {
            const key = m[1];
            let btn = queriedBtns.find((b) => b.dataset.placeKind === key);
            if (!btn) {
              btn = makeStubNode(`btn-${key}`);
              btn.dataset.placeKind = key;
              queriedBtns.push(btn);
            }
            out.push(btn);
          }
          return out;
        }
        return [];
      },
      closest: () => null,
      appendChild: () => {},
      removeChild: () => {}
    };
    return node;
  };
  const elMap = {
    'civic-fun-pill': makeStubNode('civic-fun-pill', false),
    'civic-fun-bar': makeStubNode('civic-fun-bar', true),
    'civic-fun-list': makeStubNode('civic-fun-list', false),
    'decor-pill': makeStubNode('decor-pill', false),
    'civic-decor-drawer': makeStubNode('civic-decor-drawer', true),
    'civic-decor-list': makeStubNode('civic-decor-list', false),
    'zoning-pill': makeStubNode('zoning-pill', false),
    'zoning-bar': makeStubNode('zoning-bar', true),
    'decrees-pill': makeStubNode('decrees-pill', false),
    'decrees-bar': makeStubNode('decrees-bar', true),
    'inspector-content': makeStubNode('inspector-content', false),
    'roster-content': makeStubNode('roster-content', true),
    'stats-content': makeStubNode('stats-content', true),
    'event-log': makeStubNode('event-log', false)
  };
  const mockDoc = {
    body: makeStubNode('body', false),
    head: null,
    getElementById: (id) => elMap[id] || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => makeStubNode(tag, false),
    addEventListener: () => {}
  };
  const { Sim: uSim } = createSimContext(4401, {
    headless: false,
    document: mockDoc,
    exclude: [/^src\/(audio|renderer.*|main)\.js$/]
  });
  const uWorld = new uSim.World();
  uWorld.civicMarks = 100;
  uWorld.unlockedBowlingProp = false;
  const uApp = {
    Sim: uSim,
    cfg: uSim.CONFIG,
    world: uWorld,
    npcs: [],
    logEl: elMap['event-log'],
    inspectorEl: elMap['inspector-content'],
    rosterEl: elMap['roster-content'],
    statsEl: elMap['stats-content'],
    placementTool: '',
    movingPropId: 0,
    decorDrawerOpen: false,
    activeTab: 'inspector',
    PIN_PALETTE: ['#ef4444'],
    _suspectScratch: [],
    CHRONICLE_FILTER_KEY: 'cf',
    chronicleFilters: { crime: true, drama: true, life: true, season: true, build: true, blockers: false },
    clearSelection: () => {},
    spawnDeathMarker: () => {},
    spawnChroniclePing: () => {}
  };
  const ui = uSim.initUI(uApp);
  const coreHtml = elMap['civic-fun-list'].innerHTML;
  const decorHtml = elMap['civic-decor-list'].innerHTML;
  assert.strictEqual(coreHtml.includes('id="btn-decor-drawer"'), false, 'Nested #btn-decor-drawer must be removed from #civic-fun-list');
  const extractKinds = (s) => Array.from(s.matchAll(/data-place-kind="([^"]+)"/g), (m) => m[1]);
  const coreKinds = extractKinds(coreHtml);
  const decorKinds = extractKinds(decorHtml);
  for (const p of uSim.CONFIG.PLACEABLES) {
    const inCore = coreKinds.includes(p.id);
    const inDecor = decorKinds.includes(p.id);
    assert.strictEqual(inCore !== inDecor, true, `Placeable ${p.id} must appear in EXACTLY ONE drawer (core=${inCore}, decor=${inDecor})`);
    if (p.category === 'decor') assert.strictEqual(inDecor, true, `Decor item ${p.id} must be in Decor drawer`);
    else assert.strictEqual(inCore, true, `Civic/Fun item ${p.id} must be in Civic & Fun drawer`);
  }
  // Mutual exclusivity while preserving active placementTool
  uApp.placementTool = 'decor_fence';
  elMap['decor-pill'].dispatchClick();
  assert.strictEqual(elMap['civic-decor-drawer'].classList.contains('hidden'), false, 'Decor click must open Decor drawer');
  assert.strictEqual(elMap['civic-fun-bar'].classList.contains('hidden'), true, 'Decor click must keep Civic & Fun closed');
  elMap['civic-fun-pill'].dispatchClick();
  assert.strictEqual(elMap['civic-fun-bar'].classList.contains('hidden'), false, 'Civic & Fun click must open Civic & Fun bar');
  assert.strictEqual(elMap['civic-decor-drawer'].classList.contains('hidden'), true, 'Civic & Fun click must close Decor drawer');
  assert.strictEqual(uApp.placementTool, 'decor_fence', 'Switching drawers must preserve active placementTool');
  assert.strictEqual(elMap['decor-pill'].classList.contains('has-active-tool'), true, 'Decor pill must highlight when a decor tool is active');
  // Unlock flag syncing works inside Civic & Fun
  uApp.syncPlacementToolbarUi();
  const bowlBtn = elMap['civic-fun-bar'].querySelectorAll('[data-place-kind]').find((b) => b.dataset.placeKind === 'bowling_lane');
  if (bowlBtn) {
    assert.strictEqual(bowlBtn.classList.contains('hidden'), true, 'Locked bowling_lane must stay hidden');
    uWorld.unlockedBowlingProp = true;
    uApp.syncPlacementToolbarUi();
    assert.strictEqual(bowlBtn.classList.contains('hidden'), false, 'Unlocked bowling_lane must show');
  }
  console.log('[PASS] Check 6: Decor split cleanly next to Civic & Fun (complete partition, mutual exclusivity & unlock sync)');
  console.log('ALL LINE-DRAG & REMOVE-DECOR CHECKS PASSED');
}

run();
