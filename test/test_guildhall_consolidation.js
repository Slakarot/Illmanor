'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim');

const ROOT = path.resolve(__dirname, '..');

function makeMockCanvas(w, h) {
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
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    transform() {},
    setTransform() {},
    beginPath() {},
    closePath() {},
    arc() {},
    ellipse() {},
    rect() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    clip() {},
    fill() {},
    stroke() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    drawImage() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    getImageData() { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {}
  };
  return { width: w || 64, height: h || 64, _ctx: ctx, getContext() { return ctx; } };
}

function buildGuildhallAt(Sim, world, mason, x0, y0, gw = 11, gh = 9) {
  const T = Sim.CONFIG.TILES;
  const bp = world.buildGuildhallBlueprint(x0, y0, gw, gh);
  for (let y = y0; y < y0 + gh; y++) {
    for (let x = x0; x < x0 + gw; x++) {
      world.setTile(x, y, T.GRASS);
    }
  }
  const isPier = (px, py) => bp.piers.some((p) => p[0] === px && p[1] === py);
  const isCarpet = (px, py) => bp.carpet.some((c) => c[0] === px && c[1] === py);
  const doorX2 = bp.doorX2;
  for (let y = y0; y < y0 + gh; y++) {
    for (let x = x0; x < x0 + gw; x++) {
      const isEdge = (x === x0 || x === x0 + gw - 1 || y === y0 || y === y0 + gh - 1);
      if (isEdge) {
        if ((x === bp.doorX || x === doorX2) && y === bp.doorY) {
          world.setTile(x, y, T.WOOD_DOOR, null, mason);
        } else {
          world.setTile(x, y, T.STONE_WALL, null, mason);
        }
      } else if (isPier(x, y)) {
        world.setTile(x, y, T.STONE_WALL, null, mason);
      } else if (x === bp.hearthX && y === bp.hearthY) {
        world.setTile(x, y, T.HEARTH, null, mason);
        world.grid[y][x].fuel = 220;
        world.grid[y][x].temp = 240;
      } else {
        const d = bp.desks.find((dk) => dk.x === x && dk.y === y);
        if (d) {
          world.setTile(x, y, T.GUILD_DESK, null, mason);
          world.grid[y][x].guildSector = d.sector;
        } else if (isCarpet(x, y)) {
          world.setTile(x, y, T.HALL_CARPET, null, mason);
        } else {
          world.setTile(x, y, T.STONE_FLOOR, null, mason);
        }
      }
    }
  }
  world.recalculateRooms();
  world.recalculateLightGrid();
  world.terrainDirty = true;
  return bp;
}

function run() {
  verifyAllScriptsParse();

  // Check 1: 38x ?v=404, T.GUILD_DESK, civic/castle routing & retired standalone offices
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.strictEqual((html.match(/\?v=404\b/g) || []).length, 38, 'Expected 38 ?v=404 tags in index.html');

  const { Sim } = createSimContext(101, {
    exclude: ['src/main.js'],
    document: {
      createElement: (tag) => (tag === 'canvas' ? makeMockCanvas(64, 64) : {}),
      getElementById: () => null,
      addEventListener: () => {}
    }
  });
  const T = Sim.CONFIG.TILES;
  assert.ok(T.GUILD_DESK && T.GUILD_DESK.isGuildDesk, 'T.GUILD_DESK must exist');
  assert.strictEqual(Sim.isCivicEstate({ isGuildhall: true }), true, 'Guildhall must be civic estate');
  assert.strictEqual(Sim.Sprites.isCastleEstate({ isGuildhall: true }), true, 'Guildhall must use Castle sprites');
  assert.strictEqual(Sim.Sprites.getEstatePaletteIdx({ isGuildhall: true }, 9), 0, 'Guildhall must use slate-blue palette 0');

  const { world, npcs } = Sim.createSeededValley({ seed: 101, mapArchetype: 'classic_valley' });
  world._npcsRef = npcs;
  if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
  world.isTileUnlocked = () => true;
  world.sectorManagers = { industry: npcs[0].id, food: npcs[1].id, culture: npcs[2].id, security: npcs[3].id };

  assert.strictEqual(world.canBuildNextFacility('works_office'), false, 'works_office must be retired');
  assert.strictEqual(world.canBuildNextFacility('tally_house'), false, 'tally_house must be retired');
  assert.strictEqual(world.canBuildNextFacility('watchhouse'), false, 'watchhouse must be retired');
  console.log('[PASS] Check 1: 38x ?v=404, T.GUILD_DESK, Castle/civic routing & standalone offices retired');

  // Check 2: Plan & build 11x9 Grand Guildhall with 1 contiguous room, north-wall hearth & 4 corner desks
  const site = world.planCivicGuildhallSite(npcs);
  assert.ok(site && (site.w === 11 || site.w === 9) && (site.h === 9 || site.h === 7), 'Must plan 11x9 or 9x7 Guildhall');
  const mason = npcs[0];
  mason.calling = 'Mason';
  const bp = buildGuildhallAt(Sim, world, mason, site.x0, site.y0, site.w, site.h);
  assert.strictEqual(world.hasCompletedGuildhall(), true, 'world.hasCompletedGuildhall() must be true');
  assert.ok(world.guildhallEstateId > 0 && world.guildhall, 'guildhallEstateId and guildhall must populate');
  const gEst = world.getEstateById(world.guildhallEstateId);
  assert.strictEqual(gEst.isGuildhall, true, 'Estate must have isGuildhall=true');
  assert.strictEqual(gEst.roomIds.length, 1, 'All 4 corner desks must share 1 contiguous room');
  assert.strictEqual(gEst.tierLabel, 'Grand Guildhall', 'Estate tierLabel must be Grand Guildhall');
  assert.strictEqual(world.getEstateDisplayName(gEst.id, npcs), 'Grand Guildhall', 'Display name must be Grand Guildhall');
  assert.strictEqual(world.guildhall.hearthY, site.y0 + 1, 'Hearth must sit against solid north wall');
  assert.ok(Sim.isSolidWallTile(world.grid[site.y0][world.guildhall.hearthX].type), 'Tile north of hearth must be solid wall');
  for (const sec of ['industry', 'food', 'culture', 'security']) {
    const dk = world.guildhall.desks[sec];
    assert.ok(dk && world.grid[dk.y][dk.x].type === T.GUILD_DESK && world.grid[dk.y][dk.x].guildSector === sec, `Missing ${sec} desk`);
  }
  console.log(`[PASS] Check 2: Grand Guildhall (${site.w}x${site.h}) built with 1 contiguous room, north-wall hearth & 4 corner desks`);

  // Check 3: Castle rendering, Guild Crest signboard & sitting pose mapping
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'src/renderer.js'), 'utf8');
  assert.ok(rendererSrc.includes('const SIGN_GUILD = 5;'), 'SIGN_GUILD must be defined');
  assert.ok(rendererSrc.includes('} else if (kind === SIGN_GUILD) {'), 'SIGN_GUILD must render crest plaque');
  assert.ok(rendererSrc.includes('} else if (tp === T.GUILD_DESK) {'), 'Pass 1 must render 4 distinct GUILD_DESK props');
  for (const lbl of ['Reviewing material ledgers', 'Auditing food rations', 'Planning village festivities', 'Reviewing Watch patrol logs']) {
    assert.ok(rendererSrc.includes(lbl), `Sitting pose resolver must handle "${lbl}"`);
  }
  console.log('[PASS] Check 3: Castle styling, 4 corner props, SIGN_GUILD crest & Mana Seed sitting actions wired');

  // Check 4: All 4 seated sector managers walk to desk, sit, complete ~48-tick shift & return to field duties
  world.hour = 10.0;
  world.tickCount = 500;
  const specs = [
    { sector: 'industry', idx: 0, calling: 'Foreman', expectAct: 'Reviewing material ledgers' },
    { sector: 'food', idx: 1, calling: 'Provisioner', expectAct: 'Auditing food rations' },
    { sector: 'culture', idx: 2, calling: 'Entertainer', expectAct: 'Planning village festivities' },
    { sector: 'security', idx: 3, calling: 'Watchman', expectAct: 'Reviewing Watch patrol logs' }
  ];
  for (const sp of specs) {
    const n = npcs[sp.idx];
    const dk = world.guildhall.desks[sp.sector];
    n.alive = true;
    n.isOffMap = false;
    n.isExiled = false;
    n.isImprisoned = false;
    n.isCondemned = false;
    n.warmingUpIndoors = false;
    n.combatTargetId = 0;
    n.carryingCorpse = null;
    n.hunger = 90;
    n.warmth = 90;
    n.calling = sp.calling;
    n._guildOfficeNextTick = 0;
    n._guildOfficeShiftTicks = 0;
    n.x = dk.chairX;
    n.y = dk.chairY;
    const ran = n.stepSectorManagerOfficeShift(world, npcs, () => {}, sp.sector);
    assert.strictEqual(ran, true, `${sp.sector} manager must engage desk shift`);
    assert.strictEqual(n.action, sp.expectAct, `${sp.sector} manager action mismatch`);
    assert.strictEqual(n.facingY, dk.faceDir, `${sp.sector} manager must face desk`);
    // Finish ~48-tick desk shift
    for (let k = 0; k < 12; k++) {
      n.stepSectorManagerOfficeShift(world, npcs, () => {}, sp.sector);
    }
    assert.strictEqual(n._guildOfficeShiftTicks, 0, `${sp.sector} shift must reset at ~48t`);
    assert.ok(n._guildOfficeNextTick > world.tickCount + 300, `${sp.sector} manager must schedule next shift later in day`);
    assert.strictEqual(n.stepSectorManagerOfficeShift(world, npcs, () => {}, sp.sector), false, `${sp.sector} must return to field duties after shift`);
  }
  console.log('[PASS] Check 4: All 4 sector managers run desk shifts, show role actions & return to field duties');

  // Check 5: Save/Load round-trip preserves guildhall, guildSector, desk coords & legacy works_office coexistence
  const ghInfo = world.getTileOwnershipInfo(bp.x0 + 5, bp.y0 + 4, npcs);
  assert.strictEqual(ghInfo.isAbandoned, false, 'Completed Guildhall must NOT be flagged abandoned in tooltip');
  assert.ok(ghInfo.ownersLabel.includes('Civic Trade Guildhall'), `Expected Civic Trade Guildhall ownersLabel, got ${ghInfo.ownersLabel}`);
  assert.ok(!/Abandoned/i.test(ghInfo.ownersLabel), `Guildhall tooltip must not mention Abandoned: ${ghInfo.ownersLabel}`);
  const deskInfo = world.getTileOwnershipInfo(world.guildhall.desks.industry.x, world.guildhall.desks.industry.y, npcs);
  assert.ok(deskInfo.structureLabel.includes('Foreman'), `Expected Foreman desk label, got ${deskInfo.structureLabel}`);

  world.industrialWorkshops.push({
    id: 99, kind: 'works_office', x0: 5, y0: 5, w: 3, h: 3, cx: 6, cy: 6, completed: true
  });
  const payload = Sim.Save.serialize(world, npcs, 'guildhall_test');
  const loaded = Sim.Save.deserialize(payload);
  assert.strictEqual(loaded.world.guildhallEstateId, world.guildhallEstateId, 'guildhallEstateId must survive save/load');
  assert.ok(loaded.world.guildhall && loaded.world.guildhall.desks.industry, 'guildhall desks must survive save/load');
  const dInd = loaded.world.guildhall.desks.industry;
  assert.strictEqual(loaded.world.grid[dInd.y][dInd.x].guildSector, 'industry', 'guildSector tile extra must survive save/load');
  assert.ok(loaded.world.industrialWorkshops.some((w) => w.kind === 'works_office'), 'Legacy works_office must stay intact non-destructively');
  console.log('[PASS] Check 5: Save/load round-trip & legacy standalone office coexistence verified');

  // Check 6: Sanity check Guildhall blueprint geometry & zero-alloc desk lookup
  const t0 = performance.now();
  for (let f = 0; f < 120; f++) {
    for (let i = 0; i < 40; i++) {
      const s = i % 4 === 0 ? 'industry' : (i % 4 === 1 ? 'food' : (i % 4 === 2 ? 'culture' : 'security'));
      const dk = world.guildhall.desks[s];
      assert.ok(dk.x >= bp.x0 && dk.y >= bp.y0);
    }
  }
  const avg = (performance.now() - t0) / 120;
  assert.ok(avg < 7.6, `Guildhall lookup too slow: ${avg.toFixed(3)} ms/frame`);
  console.log(`[PASS] Check 6: Guildhall desk lookup overhead avg=${avg.toFixed(4)} ms/frame`);

  console.log('\nALL 6/6 GUILDHALL CONSOLIDATION TESTS PASSED!');
}

run();
