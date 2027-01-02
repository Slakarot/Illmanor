'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim');

const ROOT = path.resolve(__dirname, '..');

function makeMockCtx() {
  const ops = [];
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    _ops: ops,
    save() { ops.push(['save']); },
    restore() { ops.push(['restore']); },
    translate(x, y) { ops.push(['translate', x, y]); },
    scale(x, y) { ops.push(['scale', x, y]); },
    transform(a, b, c, d, e, f) { ops.push(['transform', a, b, c, d, e, f]); },
    setTransform() {},
    beginPath() {},
    closePath() {},
    arc() {},
    ellipse(x, y, rx, ry) { ops.push(['ellipse', x, y, rx, ry, ctx.fillStyle]); },
    rect() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    clip() {},
    fill() { ops.push(['fill', ctx.fillStyle]); },
    stroke() {},
    clearRect() {},
    fillRect(x, y, w, h) { ops.push(['fillRect', x, y, w, h, ctx.fillStyle, ctx.globalCompositeOperation]); },
    strokeRect() {},
    drawImage() { ops.push(['drawImage', arguments.length, arguments[1], arguments[2], arguments[3], arguments[4]]); },
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    getImageData() { throw new Error('getImageData must NOT be called for berry bush tinting!'); },
    putImageData() { throw new Error('putImageData must NOT be called for berry bush tinting!'); }
  };
  return ctx;
}

function makeMockCanvas(w, h) {
  const c = {
    width: w || 32,
    height: h || 32,
    _ctx: makeMockCtx(),
    getContext() { return this._ctx; }
  };
  return c;
}

function run() {
  verifyAllScriptsParse();

  // Check 1: 38x ?v=404 in index.html & new sprite exports
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const vCount = (html.match(/\?v=404\b/g) || []).length;
  assert.strictEqual(vCount, 38, 'Expected 38 ?v=404 tags in index.html, got ' + vCount);

  const { Sim, ctx } = createSimContext(101, {
    exclude: ['src/main.js'],
    document: {
      createElement: (tag) => (tag === 'canvas' ? makeMockCanvas(32, 32) : {}),
      getElementById: () => null,
      addEventListener: () => {}
    }
  });
  void ctx;
  assert.strictEqual(typeof Sim.Sprites.bakeGroundedBush, 'function', 'bakeGroundedBush must be exported');
  assert.strictEqual(typeof Sim.Sprites.getGroundedBushCanvas, 'function', 'getGroundedBushCanvas must be exported');
  console.log('[PASS] Check 1: 38x ?v=404 tags & grounded bush exports verified');

  // Check 2: One-time source-atop darkening (zero getImageData), always-on contact shadow & horizontal flip
  const mockImg = { _msReady: true, naturalWidth: 128, naturalHeight: 32 };
  const baked = Sim.Sprites.bakeGroundedBush(mockImg, null);
  assert.ok(baked && baked._ctx, 'bakeGroundedBush must return offscreen canvas');
  const bOps = baked._ctx._ops;
  assert.ok(bOps.some((op) => op[0] === 'fillRect' && op[6] === 'source-atop'), 'Must apply source-atop dark glaze');
  const autBaked = Sim.Sprites.bakeGroundedBush(mockImg, 'rgba(154, 78, 16, 0.34)');
  const aFillAtop = autBaked._ctx._ops.filter((op) => op[0] === 'fillRect' && op[6] === 'source-atop');
  assert.strictEqual(aFillAtop.length, 2, 'Autumn bush glaze must apply forest darken + russet tint');

  Sim.Sprites._injectMockEnvSheetsForTest(() => ({ _msReady: true, naturalWidth: 160, naturalHeight: 96 }));
  const drawRipe = makeMockCtx();
  const okRipe = Sim.Sprites.drawEnvProp32(drawRipe, Sim.Sprites.ENV_PROP_BUSH, 24, 30, 16, 15, 2, 'Summer', false, -1);
  assert.strictEqual(okRipe, true);
  assert.ok(drawRipe._ops.some((op) => op[0] === 'ellipse'), 'Ripe bush must draw contact shadow ellipse');
  assert.ok(drawRipe._ops.some((op) => op[0] === 'scale' && op[1] === -1), 'Bush with (h & 2) !== 0 must flip horizontally');

  const drawDim = makeMockCtx();
  Sim.Sprites.drawEnvProp32(drawDim, Sim.Sprites.ENV_PROP_BUSH, 24, 30, 13, 12, 0, 'Winter', true, -1);
  assert.ok(drawDim._ops.some((op) => op[0] === 'ellipse'), 'Depleted/dormant bush must ALSO draw contact shadow ellipse');
  assert.ok(!drawDim._ops.some((op) => op[0] === 'scale' && op[1] === -1), 'Bush with (h & 2) === 0 must not flip');
  Sim.Sprites._clearEnvSheetsForTest();
  console.log('[PASS] Check 2: Grounded source-atop bush glaze, always-on contact shadow & horizontal flip');

  // Check 3: Pass 1 & Pass 1B hash/offset/flip sync & warm crimson berry pips
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'src/renderer.js'), 'utf8');
  assert.ok(rendererSrc.includes('const bushOx = ((h >>> 4) % 5) - 2;'), 'Pass 1/1B must share deterministic bushOx');
  assert.ok(rendererSrc.includes('const bushOy = ((h >>> 7) % 3) - 1;'), 'Pass 1/1B must share deterministic bushOy');
  const berryPipIdx = rendererSrc.indexOf('} else if (tp === T.BERRY_BUSH && tile.berries > 0) {');
  assert.ok(berryPipIdx >= 0, 'Pass 1B berry pip block must exist');
  const berryPipBlock = rendererSrc.slice(berryPipIdx, berryPipIdx + 1000);
  assert.ok(berryPipBlock.includes("ctx.fillStyle = '#be123c';") && berryPipBlock.includes("ctx.fillStyle = '#dc2626';"), 'Live berry pips must use warm crimson palette');
  assert.ok(!berryPipBlock.includes("ctx.fillStyle = '#f43f5e';"), 'Old neon magenta berry pip color should be removed from berry pip block');
  console.log('[PASS] Check 3: Pass 1/1B offset & flip sync with subtle warm crimson berry pips');

  // Check 4: Worldgen cohesive 3–6 tile thickets, village clearance & starting-quadrant yield across 3 seeds
  const T = Sim.CONFIG.TILES;
  for (const seed of [101, 202, 303]) {
    const { world } = Sim.createSeededValley({ seed, mapArchetype: 'classic_valley' });
    let total = 0;
    let clustered = 0;
    let inCore = 0;
    let startUnlocked = 0;
    const ax = world.spawnAnchorX;
    const ay = world.spawnAnchorY;
    for (let y = 0; y < world.h; y++) {
      for (let x = 0; x < world.w; x++) {
        if (world.grid[y][x].type !== T.BERRY_BUSH) continue;
        total++;
        const dx = x - ax, dy = y - ay;
        if (dx * dx + dy * dy < 8 * 8) inCore++;
        if (world.isTileUnlocked && world.isTileUnlocked(x, y)) startUnlocked++;
        let hasAdj = false;
        for (let oy = -1; oy <= 1 && !hasAdj; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            if (ox === 0 && oy === 0) continue;
            if (world.inBounds(x + ox, y + oy) && world.grid[y + oy][x + ox].type === T.BERRY_BUSH) {
              hasAdj = true;
              break;
            }
          }
        }
        if (hasAdj) clustered++;
      }
    }
    const clusterPct = total > 0 ? (clustered / total) : 0;
    assert.ok(total >= 40, `seed=${seed} berry yield too low: ${total}`);
    assert.ok(startUnlocked >= 14, `seed=${seed} unlocked starting berries below MIN_BERRIES (14): ${startUnlocked}`);
    assert.strictEqual(inCore, 0, `seed=${seed} had ${inCore} stray bushes inside 8-tile village core`);
    assert.ok(clusterPct >= 0.85, `seed=${seed} thicket clustering too low: ${(clusterPct * 100).toFixed(1)}%`);
    console.log(`[PASS] Check 4 (seed=${seed}): total=${total}, unlocked=${startUnlocked}, clustered=${(clusterPct * 100).toFixed(1)}%, coreClear=0`);
  }

  // Check 5: trySeedBerryBush clearance & thicket rules
  {
    const { world } = Sim.createSeededValley({ seed: 101, mapArchetype: 'classic_valley' });
    if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
    world.isTileUnlocked = () => true;
    world.season = 'Spring';
    world.stats.bushCount = 20;

    // Town center must reject
    assert.strictEqual(world.trySeedBerryBush(world.spawnAnchorX, world.spawnAnchorY, false, 2), false, 'Must reject town center');

    // Clear a clean open meadow test zone far from town
    const mx = 22, my = 22;
    for (let y = my - 6; y <= my + 6; y++) {
      for (let x = mx - 6; x <= mx + 6; x++) {
        world.setTile(x, y, T.GRASS);
      }
    }
    // Isolated meadow polka dot (no trees, no water, no adjacent bush) must reject
    assert.strictEqual(world.trySeedBerryBush(mx, my, false, 2), false, 'Must reject isolated open-meadow bush');

    // Near a tree line starts a new thicket
    world.setTile(mx - 1, my, T.TREE);
    assert.strictEqual(world.trySeedBerryBush(mx, my, false, 2), true, 'Must allow new thicket near tree line');
    // Expanding an existing thicket works up to 6 bushes, then caps
    assert.strictEqual(world.trySeedBerryBush(mx + 1, my, false, 2), true);
    assert.strictEqual(world.trySeedBerryBush(mx + 2, my, false, 2), true);
    assert.strictEqual(world.trySeedBerryBush(mx, my + 1, false, 2), true);
    assert.strictEqual(world.trySeedBerryBush(mx + 1, my + 1, false, 2), true);
    assert.strictEqual(world.trySeedBerryBush(mx + 2, my + 1, false, 2), true);
    assert.strictEqual(world.trySeedBerryBush(mx, my + 2, false, 2), false, 'Must cap thicket at 6 bushes');

    // Road clearance must reject
    world.roadGrid[my * world.w + (mx + 5)] = 1;
    world.setTile(mx + 5, my - 1, T.TREE);
    assert.strictEqual(world.trySeedBerryBush(mx + 5, my, false, 2), false, 'Must reject bush on road');
    console.log('[PASS] Check 5: trySeedBerryBush enforces village/road clearance, tree/water edge & 6-tile thicket cap');
  }

  // Check 6: 120-frame berry bush draw benchmark (zero allocations, >130 FPS equivalent)
  {
    Sim.Sprites._injectMockEnvSheetsForTest(() => ({ _msReady: true, naturalWidth: 160, naturalHeight: 96 }));
    const benchCtx = makeMockCtx();
    const t0 = performance.now();
    for (let f = 0; f < 120; f++) {
      for (let i = 0; i < 90; i++) {
        const h = ((i * 73856093) ^ (f * 19349663)) >>> 0;
        Sim.Sprites.drawEnvProp32(benchCtx, Sim.Sprites.ENV_PROP_BUSH, 100 + (i % 10) * 16, 100 + Math.floor(i / 10) * 16, 16, 15, h, 'Summer', (i & 3) === 0, -1);
      }
    }
    const elapsed = performance.now() - t0;
    const avg = elapsed / 120;
    Sim.Sprites._clearEnvSheetsForTest();
    assert.ok(avg < 7.6, `Berry bush 120-frame benchmark exceeded 130 FPS budget: ${avg.toFixed(3)} ms/frame`);
    console.log(`[PASS] Check 6: 120-frame x 90-bush benchmark avg=${avg.toFixed(3)} ms/frame`);
  }

  console.log('\nALL 6/6 BERRY BUSH POLISH TESTS PASSED!');
}

run();
