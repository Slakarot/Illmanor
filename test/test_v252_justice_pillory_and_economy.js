// test_v252_justice_pillory_and_economy.js — Verification suite for v2.5.2 Justice, Autopsies, Pillory Tomato Buff, Loops & Preservation
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

function loadSim() {
  global.window = global;
  global.Sim = {};
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const re = /<script src="(src\/[^"?]+)(?:\?v=\d+)?"><\/script>/g;
  let m;
  const headlessSkip = new Set(['src/renderer.js', 'src/ui.js', 'src/main.js']);
  while ((m = re.exec(html)) !== null) {
    if (headlessSkip.has(m[1])) continue;
    vm.runInThisContext(fs.readFileSync(path.join(ROOT, m[1]), 'utf8'), { filename: m[1] });
  }
  return { Sim: global.Sim, html };
}

function makeNpc(id, name, x, y, extra = {}) {
  const n = new global.Sim.NPC(id, name, x, y, { isFemale: id % 2 });
  n.alive = true;
  n.isCommonfolk = Boolean(extra.isCommonfolk);
  n.ageDays = extra.ageDays ?? 26;
  n.lastStage = n.getStage();
  n.hp = extra.hp ?? 100;
  n.hunger = extra.hunger ?? 80;
  n.warmth = extra.warmth ?? 80;
  n.fun = extra.fun ?? 65;
  n.calling = extra.calling ?? 'Villager';
  n.traits = [];
  n.traitSet = Object.create(null);
  if (extra.traits) {
    for (const tr of extra.traits) {
      n.traits.push(tr);
      n.traitSet[tr] = 1;
    }
  }
  return n;
}

function main() {
  const { Sim, html } = loadSim();
  const T = Sim.CONFIG.TILES;

  // 1. All src/*.js parse cleanly & version check
  const srcFiles = fs.readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).sort();
  for (const f of srcFiles) {
    new vm.Script(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'), { filename: `src/${f}` });
  }
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.5.2', `Expected v2.5.2, got ${Sim.BUILD_VERSION}`);
  assert(html.includes('<title>Illmanor — v2.5.2</title>'), 'index.html missing v2.5.2 title');
  assert(html.includes('src/main.js?v=262'), 'index.html missing ?v=262');
  console.log(`PASS 1: All ${srcFiles.length}/${srcFiles.length} src/*.js parse cleanly, v2.5.2 / ?v=262 verified`);

  const { world } = Sim.createSeededValley({ mapArchetype: 'classic_valley', seed: 'v252-test-1', vibe: 'standard' });
  for (let y = 10; y < 34; y++) for (let x = 18; x < 54; x++) world.grid[y][x] = world.createTile(T.GRASS);
  world.recalculateRooms();

  // 2. Tribunal Imprisonment overrides active Oak Pillory sentence & dismantles Syndicate
  const kingpin = makeNpc(1, 'Malakor', 25, 25, { calling: 'Villager' });
  const warden = makeNpc(2, 'Alden', 26, 25, { calling: 'Watchman' });
  const member = makeNpc(3, 'Vex', 27, 25, { calling: 'Villager' });
  const roster = [kingpin, warden, member];
  world._npcsRef = roster;
  world.gaol = { cellX: 20, cellY: 20, doorX: 21, doorY: 20, barX: 20, barY: 21, x0: 19, y0: 19, w: 4, h: 4 };
  world.gaolEstateId = 99;
  const soc = {
    id: 1,
    name: 'Iron Debtors',
    type: 'syndicate',
    active: true,
    dismantled: false,
    warrantIssued: true,
    leaderId: kingpin.id,
    memberIds: [kingpin.id, member.id],
    exposedMemberIds: [kingpin.id],
    flippedMemberIds: [],
    auditedClueKeys: [],
    sleuthProgress: 1.0,
    hqX: 30,
    hqY: 30
  };
  world.societies = [soc];
  kingpin.societyId = 1;
  kingpin.societyType = 'syndicate';
  kingpin.societyRank = 'leader';
  kingpin.inPillory = true;
  kingpin.pilloryX = 25;
  kingpin.pilloryY = 25;
  kingpin.pilloryUntilTick = 9999;

  const arrested = world.initiateGaolArrest(kingpin, 4, 'racketeering conspiracy', warden, roster, () => {}, {
    tribunalSentence: true,
    overridePillory: true
  });
  assert.strictEqual(arrested, true, 'Tribunal arrest must override active pillory');
  assert.strictEqual(kingpin.inPillory, false, 'Pillory lock must be cleared on Tribunal imprisonment');
  assert.strictEqual(kingpin.isImprisoned, true, 'Convict must be transferred to Stone Gaol');
  assert.strictEqual(soc.dismantled, true, 'Syndicate must be dismantled when its leader is imprisoned');
  console.log('PASS 2: Tribunal Imprisonment overrides Oak Pillory, jails convict & dismantles syndicate');

  // 3. Gravetender autopsies strictly ignore non-murder conspiracy/racketeering cases
  const gt = makeNpc(4, 'Yrsa', 28, 25, { calling: 'Gravetender' });
  const foreLogs = [];
  const prevRec = Sim.Logger && Sim.Logger.record;
  if (Sim.Logger) Sim.Logger.record = (cat, msg) => foreLogs.push(`${cat}: ${msg}`);
  const conspCase = {
    id: 77,
    crimeType: 'racketeering',
    victimId: 0,
    victimName: 'Iron Debtors Conspiracy',
    x: 28,
    y: 25,
    resolved: false,
    investigatedBy: {},
    autopsyClueLogged: 0
  };
  world.activeCases = [conspCase];
  const gtRes = gt.stepInvestigateMurder(world, [...roster, gt], () => {});
  if (Sim.Logger) Sim.Logger.record = prevRec;
  assert.strictEqual(gtRes, false, 'Gravetender must ignore non-murder racketeering conspiracy cases');
  assert.strictEqual(conspCase.autopsyClueLogged, 0, 'Conspiracy case must never log an autopsy');
  assert(!foreLogs.some((l) => l.includes('examined wounds on Iron Debtors')), 'No autopsy log for abstract conspiracy');
  console.log('PASS 3: Gravetender forensic autopsies strictly reject non-murder conspiracy cases');

  // 4. Occupied pillory attracts nearby villager to throw tomato & boost Fun
  world.setTile(30, 22, T.PILLORY);
  world._pillories = [{ x: 30, y: 22 }];
  world.playerProps = [{ id: 1, kind: 'pillory', x0: 30, y0: 22, w: 1, h: 1, tomatoCount: 0, useCount: 0, lastUsedTick: -1 }];
  const prisoner = makeNpc(5, 'Thief', 30, 22);
  prisoner.inPillory = true;
  prisoner.pilloryX = 30;
  prisoner.pilloryY = 22;
  const thrower = makeNpc(6, 'Pip', 32, 22, { traits: ['festive'], fun: 40 });
  const beforeThrows = world.stats.tomatoThrows || 0;
  world.tickCount = 600;
  const threw = thrower.tryThrowTomatoAtPillory(world, [prisoner, thrower], () => {});
  assert.strictEqual(threw, true, 'Nearby [festive] villager must throw tomato at occupied pillory');
  assert((world.stats.tomatoThrows || 0) > beforeThrows, 'world.stats.tomatoThrows must increment');
  assert(thrower.fun > 40, 'Throwing a tomato must boost Fun');
  assert.strictEqual(thrower.onCd(Sim.CD.TOMATO, world.tickCount), true, 'Thrower must enter short TOMATO cooldown');
  console.log('PASS 4: Occupied pillory tomato-throwing buff verified (tomatoThrows + Fun + cooldown)');

  // 5. Loop cleanup: Frostward Tonic cooldown on warmth override & task-commit locks
  const coldNpc = makeNpc(7, 'Bram', 25, 25, { warmth: 22, hunger: 80 });
  coldNpc.setActivityLock('remedy_fetch', world.tickCount + 80, 26, 25, 'remedy_fetch');
  coldNpc._remedyFetchItem = 'frostTonic';
  coldNpc.handleWarmthNeed(world, [coldNpc], () => {});
  assert.strictEqual(coldNpc.onCd(Sim.CD.REMEDY_FETCH, world.tickCount), true, 'Warming up must set REMEDY_FETCH retry cooldown');
  assert.strictEqual(coldNpc._remedyFetchItem, '', 'Active frostTonic fetch must clear when warming up');
  console.log('PASS 5: Frostward Tonic interruption sets 80t REMEDY_FETCH cooldown');

  // 6. Drying-rack batch curing, Berry-mead fallback & strict drunken brawl gate
  world.setTile(35, 22, T.DRYING_RACK);
  const rackTile = world.grid[22][35];
  rackTile.temp = 45;
  rackTile.moisture = 0.2;
  world.weather = 'Clear';
  rackTile.storage = {
    berries: 4, rations: 0, grain: 0, smokedMeat: 0, smokedFish: 0,
    rawMeat: 4, rawHide: 0, rawFish: 4, wood: 0, stone: 0, ore: 0, ingot: 0,
    hardwood: 0, ashlar: 0, curedLeather: 0, herbs: 0, nightshade: 0,
    meatSmokeProgress: 0.99, fishSmokeProgress: 0.99, dryProgress: 0.99, spoilProgress: 0, hideTanProgress: 0, smokemasterUntil: 9999
  };
  world.stepStoragePhysics(35, 22, rackTile);
  assert.strictEqual(rackTile.storage.smokedMeat, 2, 'Expected batch curing of 2 rawMeat -> smokedMeat');
  assert.strictEqual(rackTile.storage.smokedFish, 2, 'Expected batch curing of 2 rawFish -> smokedFish');
  assert.strictEqual(rackTile.storage.rations, 2, 'Expected batch curing of 2 berries -> rations');

  // Berry-mead fallback when grain === 0 and surplus berries exist
  world.setTile(36, 22, T.WOOD_CRATE);
  world.grid[22][36].storage = {
    berries: 24, rations: 0, grain: 0, smokedMeat: 0, smokedFish: 0,
    rawMeat: 0, rawHide: 0, rawFish: 0, wood: 0, stone: 0, ore: 0, ingot: 0,
    hardwood: 0, ashlar: 0, curedLeather: 0, herbs: 0, nightshade: 0
  };
  world.rebuildTileRegistries();
  const tk = makeNpc(8, 'Oda', 37, 22, { calling: 'Tavernkeep' });
  world.tavern = { x0: 34, y0: 20, w: 6, h: 6, vatX: 37, vatY: 22, doorX: 37, doorY: 25, hearthX: 35, hearthY: 21 };
  world.tavernEstateId = 50;
  world.tavernAle = 0;
  world.hour = 12;
  tk._brewCooldownUntil = 0;
  tk.stepTavernkeepDuty(world, [tk], () => {});
  assert.strictEqual(world.tavernAle, 2, 'Berry-mead fallback must brew 2 tavernAle when grain === 0');

  // Drunken brawl strictly gated on recent ale consumption & ale availability
  world.tavernAle = 0;
  world.isInsideTavern = () => true;
  const dr1 = makeNpc(9, 'Rurik', 37, 22, { traits: ['brawler'] });
  const dr2 = makeNpc(10, 'Sven', 38, 22, { traits: ['brawler'] });
  dr1.intoxication = 0.7; dr2.intoxication = 0.7;
  dr1._lastAleDrinkTick = 0; dr2._lastAleDrinkTick = 0;
  dr1.adjustTrust(dr2.id, -0.8);
  assert.strictEqual(dr1.tryTriggerTavernBrawl(world, [dr1, dr2], () => {}), false, 'Drunken brawl must NOT fire when tavernAle === 0 and no ale was drunk');
  console.log('PASS 6: Batch drying-rack curing, berry-mead fallback & strict drunken brawl gate verified');

  console.log('ALL v2.5.2 JUSTICE, PILLORY & ECONOMY CHECKS PASSED (6/6)');
}

main();
