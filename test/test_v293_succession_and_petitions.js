'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const loadSim = require('./load_sim');

const ROOT = loadSim.ROOT;

function createSimContext(seed = 930) {
  return loadSim.createSimContext(seed, { exclude: [/^src\/(renderer.*|ui.*|main)\.js$/] }).ctx;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. All 32 src/*.js parse, BUILD_VERSION=v2.9.3, index.html ?v=320 & Dismiss UI, PATCH_NOTES[0]=v2.9.3', () => {
  const parsed = loadSim.verifyAllScriptsParse();
  assert.strictEqual(parsed.length, 32, `expected 32 src/*.js files, got ${parsed.length}`);
  const ctx = createSimContext(930);
  assert.strictEqual(ctx.Sim.BUILD_VERSION, 'v2.9.3');
  assert.strictEqual(ctx.Sim.PATCH_NOTES[0].version, 'v2.9.3');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v2.9.3</title>'), 'index.html title must show v2.9.3');
  const v320 = html.match(/\?v=320/g) || [];
  assert.ok(v320.length >= 33, `expected >= 33 ?v=320 tags, got ${v320.length}`);
  assert.strictEqual((html.match(/\?v=319/g) || []).length, 0, 'no stale ?v=319 tags should remain');
  assert.ok(html.includes('id="btn-petition-dismiss"') && html.includes('>Dismiss</button>'), 'must have labeled Dismiss button');
  assert.ok(html.includes('id="petition-expiry"'), 'must have #petition-expiry countdown');
});

test('2. Killing an established Blacksmith returns iron_axe, keeps Tier 2 access, and promotes apprentice within 2 days', () => {
  const ctx = createSimContext(931);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.day = 10;
  world.tickCount = 8400;

  // Set up Smithy stations (Bloomery + Anvil + Armory Rack)
  world.setTile(80, 56, T.BLOOMERY);
  world.setTile(81, 56, T.ANVIL);
  world.setTile(82, 56, T.ARMORY_RACK);
  const smith = new Sim.NPC(1, 'Bran', 80, 57, { ageDays: 34 });
  smith.alive = true; smith.geniusRole = 'Blacksmith'; smith.calling = 'Blacksmith'; smith.tool = 'iron_axe';
  const bt = world.grid[56][80]; bt.forgeOwnerId = smith.id; bt.forgeOwnerName = smith.name;
  const at = world.grid[56][81]; at.forgeOwnerId = smith.id; at.forgeOwnerName = smith.name;
  const rt = world.grid[56][82]; rt.forgeOwnerId = smith.id; if (rt.armory) rt.armory.ownerId = smith.id;
  world.markInstitutionEstablished('blacksmith', 80, 56);

  // Candidates: Mayor (council penalty), ordinary villager, and smithy apprentice
  const mayor = new Sim.NPC(2, 'Hal', 80, 58, { ageDays: 40 });
  mayor.alive = true; mayor.calling = 'Villager'; mayor.smithyAffinity = 1;
  world.council = { formed: true, reeveId: mayor.id, wardenId: 0, stewardId: 0 };

  const apprentice = new Sim.NPC(3, 'Kira', 81, 58, { ageDays: 24 });
  apprentice.alive = true; apprentice.calling = 'Villager'; apprentice.smithyAffinity = 4;

  const ordinary = new Sim.NPC(4, 'Odo', 83, 58, { ageDays: 26 });
  ordinary.alive = true; ordinary.calling = 'Mason'; ordinary.smithyAffinity = 0;

  const npcs = [smith, mayor, apprentice, ordinary];
  world._npcsRef = npcs;
  for (const n of npcs) { n._world = world; n._npcs = npcs; }

  const logs = [];
  const emitLog = (msg, cat) => logs.push({ msg, cat });
  world.log = emitLog;

  // Kill the Blacksmith -> iron_axe returns to Armory Rack, Tier 2 access remains true during handover
  smith.alive = false;
  world.transferDeceasedOwnership(smith, npcs, emitLog);
  world.cleanupDeadOrExiledNpcRefs(smith.id, npcs, false, 0);
  assert.strictEqual(rt.armory.ironAxes, 1, 'Forged iron_axe must return to nearest Armory Rack');
  assert.strictEqual(world.establishedInstitutions.blacksmith, true);
  assert.strictEqual(world.establishedInstitutions.blacksmithVacantSinceDay, 10);
  assert.strictEqual(world.hasTier2ToolCapability(npcs), true, 'Tier 2 capability must persist during handover gap');
  assert.ok(logs.some((e) => e.msg.includes('Smithy stands silent')), 'Should log vacant Smithy notice');

  // Day 11: succession promotes Apprentice Kira to Blacksmith and transfers station ownership
  world.day = 11;
  const ok = world.evaluateSpecialistSuccession(npcs, emitLog);
  assert.strictEqual(ok, true, 'Succession must trigger on Day 11 (1 day after vacancy)');
  assert.strictEqual(apprentice.geniusRole, 'Blacksmith', 'Apprentice must be prioritized over Mayor/ordinary villager');
  assert.strictEqual(apprentice.calling, 'Blacksmith');
  assert.strictEqual(apprentice.tool, 'iron_axe');
  assert.strictEqual(bt.forgeOwnerId, apprentice.id, 'Bloomery ownership must transfer to successor');
  assert.strictEqual(at.forgeOwnerId, apprentice.id, 'Anvil ownership must transfer to successor');
  assert.strictEqual(rt.forgeOwnerId, apprentice.id, 'Armory Rack ownership must transfer to successor');
  assert.strictEqual(world.establishedInstitutions.blacksmithVacantSinceDay, 0);
  assert.ok(logs.some((e) => e.msg.includes('SUCCESSION!') && e.msg.includes('Kira')), 'Should log SUCCESSION entry');
});

test('3. Killing an established Alchemist promotes a successor within 2 days and transfers desk ownership', () => {
  const ctx = createSimContext(932);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.day = 12;
  world.tickCount = 10080;

  world.setTile(78, 54, T.ALCHEMY_LEDGER);
  world.setTile(79, 54, T.ALEMBIC);
  const alch = new Sim.NPC(1, 'Maren', 78, 55, { ageDays: 32 });
  alch.alive = true; alch.geniusRole = 'Alchemist'; alch.calling = 'Alchemist';
  world.grid[54][78].alchemyOwnerId = alch.id;
  world.grid[54][79].alchemyOwnerId = alch.id;
  world.markInstitutionEstablished('alchemist', 78, 54);

  const helper = new Sim.NPC(2, 'Sera', 79, 55, { ageDays: 25 });
  helper.alive = true; helper.calling = 'Villager'; helper.alchemyAffinity = 3;
  const other = new Sim.NPC(3, 'Jem', 85, 60, { ageDays: 28 });
  other.alive = true; other.calling = 'Villager'; other.alchemyAffinity = 0;

  const npcs = [alch, helper, other];
  world._npcsRef = npcs;
  for (const n of npcs) { n._world = world; n._npcs = npcs; }

  alch.alive = false;
  world.cleanupDeadOrExiledNpcRefs(alch.id, npcs, false, 0);
  assert.strictEqual(world.establishedInstitutions.alchemistVacantSinceDay, 12);

  world.day = 13;
  const ok = world.evaluateSpecialistSuccession(npcs, null);
  assert.strictEqual(ok, true, 'Alchemist succession must trigger within 1-2 days');
  assert.strictEqual(helper.geniusRole, 'Alchemist');
  assert.strictEqual(world.grid[54][78].alchemyOwnerId, helper.id);
  assert.strictEqual(world.grid[54][79].alchemyOwnerId, helper.id);
  assert.strictEqual(world.establishedInstitutions.alchemistVacantSinceDay, 0);
});

test('4. Tier 2 petitions (Smokehouse/Storehouse) are gated before Blacksmith/Hardwood/Granite prereqs', () => {
  const ctx = createSimContext(933);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npcs = [new Sim.NPC(1, 'Ada', 80, 56, { ageDays: 25 })];
  npcs[0].alive = true; npcs[0].tool = 'stone_axe';
  world._npcsRef = npcs;

  assert.strictEqual(world.hasTier2PetitionPrereq(npcs), false);
  const seenPre = new Set();
  for (let d = 2; d <= 30; d++) {
    world.day = d;
    world.civicPetition.active = false;
    world.civicPetition.id = '';
    const p = world.offerNextCivicPetition(null, npcs);
    assert.ok(p && p.active, 'Should always find an eligible non-Tier-2 petition');
    seenPre.add(p.id);
    assert.notStrictEqual(p.id, 'build_smokehouse', 'Must NOT roll build_smokehouse before Tier 2 prereq');
    assert.notStrictEqual(p.id, 'build_storehouse', 'Must NOT roll build_storehouse before Tier 2 prereq');
  }
  assert.ok(seenPre.size >= 4, 'Non-Tier-2 petition pool should still rotate cleanly');

  // Once Blacksmith/Hardwood prereq exists, Tier 2 petitions unlock
  world.markInstitutionEstablished('blacksmith', 80, 56);
  assert.strictEqual(world.hasTier2PetitionPrereq(npcs), true);
  const smDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'build_smokehouse');
  const stDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'build_storehouse');
  assert.strictEqual(world.isPetitionEligible(smDef, npcs), true);
  assert.strictEqual(world.isPetitionEligible(stDef, npcs), true);

  // Tavern round decree & petition must wait until a Tavern is built
  const tavDef = Sim.CONFIG.CIVIC_PETITIONS.find((p) => p.id === 'decree_tavern_round');
  world.tavern = null;
  world.tavernEstateId = 0;
  assert.strictEqual(world.isPetitionEligible(tavDef, npcs), false, 'Tavern round petition must be gated before Tavern exists');
  const rNoTav = world.enactTavernRoundDecree(npcs, null);
  assert.strictEqual(rNoTav.ok, false);
  assert.strictEqual(rNoTav.reason, 'no_tavern');
  world.tavern = { doorX: 80, doorY: 56 };
  world.tavernEstateId = 1;
  assert.strictEqual(world.isPetitionEligible(tavDef, npcs), true, 'Tavern round petition unlocks once Tavern exists');
  assert.strictEqual(world.enactTavernRoundDecree(npcs, null).ok, true);
});

test('5. Dismiss clears petition with zero penalty + 2-day cooldown; fresh petition rolls after cooldown', () => {
  const ctx = createSimContext(934);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npc = new Sim.NPC(1, 'Ada', 80, 56, { ageDays: 25 });
  npc.alive = true; npc.psyche = 70;
  world._npcsRef = [npc];
  world.day = 5;
  world.offerNextCivicPetition(null, [npc]);
  const marksBefore = world.civicMarks;
  const logs = [];
  const dismissed = world.dismissCivicPetition((msg, cat) => logs.push({ msg, cat }));
  assert.strictEqual(dismissed, true);
  assert.strictEqual(world.civicPetition.active, false);
  assert.strictEqual(world.civicPetition.dismissedCount, 1);
  assert.strictEqual(world.civicPetition.nextOfferDay, 7);
  assert.strictEqual(world.civicMarks, marksBefore, 'Zero mark penalty on dismiss');
  assert.strictEqual(npc.psyche, 70, 'Zero psyche penalty on dismiss');
  assert.ok(logs.some((e) => e.msg.includes('TOWN PETITION DISMISSED')));

  world.day = 6;
  world.evaluateCivicPetition([npc], null);
  assert.strictEqual(world.civicPetition.active, false, 'Must respect cooldown before Day 7');
  world.day = 7;
  world.evaluateCivicPetition([npc], null);
  assert.strictEqual(world.civicPetition.active, true, 'Fresh petition must roll on Day 7');
});

test('6. Uncompleted petition auto-expires after 10 days and queues a fresh roll', () => {
  const ctx = createSimContext(935);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  const npc = new Sim.NPC(1, 'Ada', 80, 56, { ageDays: 25 });
  npc.alive = true;
  world._npcsRef = [npc];
  world.day = 3;
  world.offerNextCivicPetition(null, [npc]);
  assert.strictEqual(world.civicPetition.active, true);
  assert.strictEqual(world.civicPetition.startedDay, 3);

  world.day = 12; // 9 days elapsed -> still active
  world.evaluateCivicPetition([npc], null);
  assert.strictEqual(world.civicPetition.active, true, 'Should not expire before 10 days');

  const logs = [];
  world.day = 13; // 10 days elapsed -> auto-expire
  world.evaluateCivicPetition([npc], (msg, cat) => logs.push({ msg, cat }));
  assert.strictEqual(world.civicPetition.active, false, 'Must auto-expire after 10 days');
  assert.strictEqual(world.civicPetition.expiredCount, 1);
  assert.strictEqual(world.civicPetition.nextOfferDay, 14);
  assert.ok(logs.some((e) => e.msg.includes('TOWN PETITION EXPIRED')));

  world.day = 14;
  world.evaluateCivicPetition([npc], null);
  assert.strictEqual(world.civicPetition.active, true, 'Fresh petition must roll after auto-expiry');
});

test('7. establishedInstitutions and civicPetition.expiredCount survive Sim.Save round-trip', () => {
  const ctx = createSimContext(936);
  const { Sim } = ctx;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.establishedInstitutions = {
    blacksmith: true, blacksmithEstablishedDay: 8, blacksmithVacantSinceDay: 14, blacksmithStationX: 80, blacksmithStationY: 56,
    alchemist: true, alchemistEstablishedDay: 11, alchemistVacantSinceDay: 0, alchemistStationX: 78, alchemistStationY: 54
  };
  world.civicPetition.expiredCount = 2;

  const saved = Sim.Save.serialize(world, [], [], null);
  const loaded = Sim.Save.deserialize(saved);
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(loaded.world.establishedInstitutions)),
    {
      blacksmith: true, blacksmithEstablishedDay: 8, blacksmithVacantSinceDay: 14, blacksmithStationX: 80, blacksmithStationY: 56,
      alchemist: true, alchemistEstablishedDay: 11, alchemistVacantSinceDay: 0, alchemistStationX: 78, alchemistStationY: 54
    }
  );
  assert.strictEqual(loaded.world.civicPetition.expiredCount, 2);
});

test("8. Newly awakened Blacksmith builds 4x3 Craft-Zone Smithy workshop & slots Anvil/Armory/Ledger inside it", () => {
  const ctx = createSimContext(937);
  const { Sim } = ctx;
  const T = Sim.CONFIG.TILES;
  const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
  world.day = 5;
  world.tickCount = 4200;
  // Clear a flat open patch inside the starter valley and paint it Craft Zone
  for (let y = 50; y <= 62; y++) {
    for (let x = 74; x <= 90; x++) {
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false; t.roomId = 0; t.onFire = false; t.temp = 15;
    }
  }
  const painted = world.paintZoneRect(76, 52, 86, 60, 'craft');
  assert.ok(painted > 0, 'Craft zone must paint cleanly');

  const smith = new Sim.NPC(1, 'Garth', 80, 56, { ageDays: 30 });
  smith.alive = true; smith.geniusRole = 'Blacksmith'; smith.calling = 'Blacksmith';
  smith.tool = 'stone_axe'; smith.hunger = 90; smith.warmth = 90;
  smith.inventory.stone = 4; smith.inventory.wood = 2;
  world._npcsRef = [smith];
  smith._world = world; smith._npcs = [smith];

  // Plan & build via stepBlacksmithDuty
  const site = world.planIndustrialWorkshopSite('smithy', [smith], smith);
  assert.ok(site && site.w === 4 && site.h === 3, 'Should find a 4x3 Craft-Zone Smithy site');
  assert.strictEqual(world.zoneGrid[site.cy * world.w + site.cx], 3, 'Smithy site must lie inside Craft Zone');
  smith.x = site.cx; smith.y = site.cy + 1;
  const built = smith.stepBlacksmithDuty(world, [smith], null);
  assert.strictEqual(built, true);
  assert.strictEqual(world.countIndustrialWorkshops('smithy'), 1, 'Should register 1 smithy workshop');
  const ws = world.industrialWorkshops[0];
  assert.strictEqual(world.grid[ws.y0][ws.x0].type, T.STONE_WALL, 'North wall must be fireproof STONE_WALL');
  assert.strictEqual(world.grid[ws.y0 + 1][ws.x0 + 1].type, T.BLOOMERY, 'Core tile must be BLOOMERY');
  assert.strictEqual(world.establishedInstitutions.blacksmith, true, 'Smithy must mark blacksmith institution established');
  assert.strictEqual(world.grid[ws.y0 - 1][ws.x0].type, T.COBBLE_ROAD, 'Should stamp cobble apron around Smithy');

  // Verify Anvil, Armory & Forge Ledger slots resolve inside the Smithy workshop
  const anvilSlot = smith.findSmithyWorkshopSlot(world, 'anvil');
  const armorySlot = smith.findSmithyWorkshopSlot(world, 'armory');
  const ledgerSlot = smith.findSmithyWorkshopSlot(world, 'ledger');
  assert.ok(anvilSlot && anvilSlot.wsId === ws.id, 'Anvil slot must live in Smithy');
  assert.ok(armorySlot && armorySlot.wsId === ws.id, 'Armory slot must live in Smithy');
  assert.ok(ledgerSlot && ledgerSlot.wsId === ws.id, 'Ledger slot must live in Smithy');
  assert.notStrictEqual(`${anvilSlot.x},${anvilSlot.y}`, `${armorySlot.x},${armorySlot.y}`);
  assert.notStrictEqual(`${armorySlot.x},${armorySlot.y}`, `${ledgerSlot.x},${ledgerSlot.y}`);

  // Fallback when no Craft Zone exists
  const ctx2 = loadSim.createSimContext(938, { exclude: [/^src\/(ui.*|main)\.js$/] }).ctx;
  const w2 = new ctx2.Sim.World(null, { mapArchetype: 'classic_valley' });
  const fbSite = w2.planIndustrialWorkshopSite('smithy', [], null);
  assert.ok(fbSite && fbSite.w === 4 && fbSite.h === 3, 'Unzoned fallback must still find a 4x3 Smithy site');

  // Renderer smoke test for drawIndustrialWorkshops with 'smithy'
  const mockCtx2d = {
    font: '', textAlign: '', textBaseline: '', fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    save() {}, restore() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, arcTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {},
    scale() {}, translate() {}, rotate() {}, rect() {}, clip() {},
    fill() {}, stroke() {}, setLineDash() {}, fillText() {}, clearRect() {}, drawImage() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {}
  };
  const makeCanvas = (w, h) => ({ width: w, height: h, getContext: () => mockCtx2d });
  ctx2.document = { createElement: () => makeCanvas(64, 64) };
  w2.completeIndustrialWorkshop('smithy', fbSite.x0, fbSite.y0, null, null);
  const r2 = ctx2.Sim.initRenderer({
    cfg: ctx2.Sim.CONFIG, T: ctx2.Sim.CONFIG.TILES, world: w2, npcs: [], viewMode: 'normal', showBubbles: false,
    simSpeed: 1, frameCounter: 3, frameDt: 1 / 60, TILE_SIZE: 16, S0: 16, ATLAS_ROW: {}, PROP_COL: {},
    canvas: makeCanvas(1792, 1088), ctx: mockCtx2d, atlasCanvas: makeCanvas(64, 64), snowAtlasCanvas: makeCanvas(64, 64),
    winterTreeCanvas: makeCanvas(64, 64), terrainCacheCanvas: makeCanvas(2816, 1856), tctx: mockCtx2d,
    lightCanvas: makeCanvas(1792, 1088), lightCtx: mockCtx2d, cutoutGlowSprite: makeCanvas(32, 32),
    warmGlowSprite: makeCanvas(32, 32), wildfireGlowSprite: makeCanvas(32, 32), amberLanternGlowSprite: makeCanvas(32, 32),
    goldenTorchGlowSprite: makeCanvas(32, 32), SNOW_LUT_BASE: [], SNOW_LUT_HI: [], SNOW_LUT_SHAD: [], W_TREE_CELL: 32,
    MAX_LIGHTS: 64, _lightX: new Float32Array(64), _lightY: new Float32Array(64), _lightR: new Float32Array(64), _lightKind: new Uint8Array(64),
    particles: Array.from({ length: 16 }, () => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, colorIdx: 0 })), MAX_PARTICLES: 16
  });
  r2.drawIndustrialWorkshops(16);
});

console.log(`\nALL ${passed}/8 v2.9.3 SUCCESSION & PETITIONS TESTS PASSED!`);
