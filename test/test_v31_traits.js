'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function resetTraits(npc, ids) {
  npc.traits = [];
  npc.traitSet = Object.create(null);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    npc.traits.push(id);
    npc.traitSet[id] = 1;
  }
}

function makeNpc(Sim, world, id, x, y, name, opts = {}) {
  const n = new Sim.NPC(id, name, x, y, Object.assign({
    calling: 'Villager',
    isCommonfolk: false,
    ageDays: 25
  }, opts));
  n._world = world;
  n.alive = true;
  n.isOffMap = false;
  n.isExiled = false;
  n.isImprisoned = false;
  n.isCondemned = false;
  n.isSleeping = false;
  n.hunger = 80;
  n.warmth = 80;
  n.hp = 100;
  n.maxHp = 100;
  n.psyche = 75;
  n.fun = 60;
  n.convoCooldown = 0;
  n.thoughtCooldown = 0;
  n.moveCooldown = 0;
  n.dna = n.dna || { sociability: 0.5, aggression: 0.5, empathy: 0.5, caution: 0.5, ambition: 0.5, curiosity: 0.5 };
  return n;
}

function run() {
  // Check 6 (part A): all scripts parse cleanly & version bumped
  verifyAllScriptsParse();
  const { Sim, ctx } = createSimContext(101, { headless: true });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.1.0', 'Expected Sim.BUILD_VERSION === v3.1.0');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.1.0</title>'), 'Expected v3.1.0 title in index.html');
  const v343 = html.match(/\?v=343/g) || [];
  assert.ok(v343.length >= 33, `Expected >= 33 ?v=343 tags in index.html, got ${v343.length}`);
  console.log('[PASS] Check 6: Syntax parse & v3.1.0 / ?v=343 version check');

  // Check 1: Zero no-op traits in Sim.TRAIT_LIST
  const excluded = new Set(['traits.js', 'config.js', 'meta.js', 'appearances.js', 'ui.js', 'ui_tips.js', 'stage_renderer.js', 'renderer.js', 'renderer_overlays.js', 'renderer_sprites.js']);
  const srcFiles = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js') && !excluded.has(f));
  const srcTexts = srcFiles.map((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'));
  const deadTraits = [];
  for (const t of Sim.TRAIT_LIST) {
    const re = new RegExp(`hasTrait\\(['"]${t.id}['"]\\)`);
    const found = srcTexts.some((txt) => re.test(txt));
    if (!found) deadTraits.push(t.id);
  }
  assert.deepStrictEqual(deadTraits, [], `Found traits with zero active hasTrait() hooks: ${deadTraits.join(', ')}`);
  console.log(`[PASS] Check 1: Zero no-op traits (${Sim.TRAIT_LIST.length}/${Sim.TRAIT_LIST.length} hooked)`);

  // Check 2: Trait Friction & Affinity Matrix + trySocialConversation()
  const world = new Sim.World();
  const T = Sim.CONFIG.TILES;
  world.day = 3;
  world.hour = 12;
  world.tickCount = 3000;
  world.weather = 'Clear';
  world.season = 'Spring';
  world.activeCases = [];

  const a = makeNpc(Sim, world, 1, 50, 50, 'Alden');
  const b = makeNpc(Sim, world, 2, 51, 50, 'Bram');
  const c = makeNpc(Sim, world, 3, 52, 50, 'Cora');
  const npcs = [a, b, c];
  world._npcsRef = npcs;

  // All 7 friction pairs
  for (const [t1, t2] of Sim.TRAIT_FRICTION_PAIRS) {
    resetTraits(a, [t1]);
    resetTraits(b, [t2]);
    const res = Sim.evaluateTraitCompatibility(a, b);
    assert.ok(res.frictionCount >= 1 && res.trustDelta < 0, `Expected negative friction for ${t1}/${t2}`);
    assert.strictEqual(Sim.getTraitCompatibilityDelta(a, b), Sim.getTraitCompatibilityDelta(b, a), `Expected symmetry for ${t1}/${t2}`);
  }
  // All 4 affinity pairs
  for (const [t1, t2] of Sim.TRAIT_AFFINITY_PAIRS) {
    resetTraits(a, [t1]);
    resetTraits(b, [t2]);
    const res = Sim.evaluateTraitCompatibility(a, b);
    assert.ok(res.affinityCount >= 1 && res.trustDelta > 0, `Expected positive affinity for ${t1}/${t2}`);
    assert.strictEqual(Sim.getTraitCompatibilityDelta(a, b), Sim.getTraitCompatibilityDelta(b, a), `Expected symmetry for ${t1}/${t2}`);
  }

  // Simulated trySocialConversation() trust drift vs neutral + cooldown throttle
  const origRand = ctx.Math.random;
  ctx.Math.random = () => 0.01;
  try {
    resetTraits(a, ['workaholic']);
    resetTraits(b, ['slothful']);
    a.trust[b.id] = 0; b.trust[a.id] = 0;
    a._traitCompatCdUntil = 0; b._traitCompatCdUntil = 0;
    a.convoCooldown = 0; a.thoughtCooldown = 0; b.convoCooldown = 0; b.thoughtCooldown = 0;
    a.trySocialConversation(world, [a, b]);
    const frictionTrust = a.getTrust(b.id);
    assert.ok(frictionTrust < 0, `Expected friction pair to lose trust, got ${frictionTrust}`);
    // Cooldown throttle prevents immediate second hit
    a.convoCooldown = 0; a.thoughtCooldown = 0; b.convoCooldown = 0; b.thoughtCooldown = 0;
    a.trySocialConversation(world, [a, b]);
    assert.strictEqual(a.getTrust(b.id), frictionTrust, 'Expected _traitCompatCdUntil to throttle friction trust loss');

    resetTraits(a, ['festive']);
    resetTraits(b, ['festive']);
    a.trust[b.id] = 0; b.trust[a.id] = 0;
    a._traitCompatCdUntil = 0; b._traitCompatCdUntil = 0;
    a.convoCooldown = 0; a.thoughtCooldown = 0; b.convoCooldown = 0; b.thoughtCooldown = 0;
    a.trySocialConversation(world, [a, b]);
    const affinityTrust = a.getTrust(b.id);
    assert.ok(affinityTrust > 0, `Expected affinity pair to gain trust, got ${affinityTrust}`);

    resetTraits(a, ['stoic']);
    resetTraits(c, ['stoic']);
    a.trust[c.id] = 0; c.trust[a.id] = 0;
    a._traitCompatCdUntil = 0; c._traitCompatCdUntil = 0;
    a.convoCooldown = 0; a.thoughtCooldown = 0; c.convoCooldown = 0; c.thoughtCooldown = 0;
    a.trySocialConversation(world, [a, c]);
    assert.strictEqual(a.getTrust(c.id), 0, 'Expected neutral pair trust to remain unchanged on compat check');
    assert.ok(affinityTrust > 0 && frictionTrust < 0, 'Expected affinity > neutral > friction');
  } finally {
    ctx.Math.random = origRand;
  }
  console.log('[PASS] Check 2: Trait Friction & Affinity Matrix + throttled social trust drift');

  // Check 3: Witness-Aware Dark Traits & Inquisitor Watchman wider deterrence
  const cx = Math.floor((world.unlockedBounds.minX + world.unlockedBounds.maxX) / 2);
  const cy = Math.floor((world.unlockedBounds.minY + world.unlockedBounds.maxY) / 2);
  for (let y = cy - 16; y <= cy + 16; y++) {
    for (let x = cx - 16; x <= cx + 16; x++) {
      world.grid[y][x].type = T.GRASS;
      world.grid[y][x].onFire = false;
      world.grid[y][x].isIndoors = false;
      world.grid[y][x].storage = null;
      world.grid[y][x].moisture = 0.2;
      world.grid[y][x].frontierLocked = false;
    }
  }
  world.setTile(cx + 1, cy, T.WOOD_CRATE);
  world.grid[cy][cx + 1].storage = { ownerId: 99, berries: 5, rations: 2, wood: 2, stone: 0, grain: 0, smokedMeat: 0 };
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();

  const thief = makeNpc(Sim, world, 10, cx, cy, 'Vex', { calling: 'Drifter' });
  resetTraits(thief, ['covetous']);
  thief.dna.caution = 0.1;
  thief.inventory.berries = 0;
  thief.inventory.rations = 0;
  const guardStd = makeNpc(Sim, world, 11, cx + 1, cy + 1, 'Garr', { calling: 'Watchman' });
  resetTraits(guardStd, ['stoic']);
  const guardInq = makeNpc(Sim, world, 12, cx + 11, cy, 'Inq', { calling: 'Watchman' });
  resetTraits(guardInq, ['inquisitor']);

  // Covetous adjacent standard Watchman defers
  world.tickCount = 4000;
  thief._crimeDeferUntil = 0;
  thief._specialCd = 0;
  assert.strictEqual(thief.tryCovetousPilfer(world, [thief, guardStd], null), false, 'Expected thief to defer with adjacent Watchman');
  assert.ok(thief._crimeDeferUntil > world.tickCount, 'Expected _crimeDeferUntil to be set on Watchman deterrence');

  // Covetous at 10 tiles from target: standard Watchman does NOT deter, Inquisitor Watchman DOES deter
  const guardStdFar = makeNpc(Sim, world, 13, cx + 11, cy, 'GarrFar', { calling: 'Watchman' });
  resetTraits(guardStdFar, ['stoic']);
  const riskStdFar = thief.scanCrimeWitnessRisk(world, [thief, guardStdFar], cx + 1, cy, 0, 4, 7);
  const riskInqFar = thief.scanCrimeWitnessRisk(world, [thief, guardInq], cx + 1, cy, 0, 4, 7);
  assert.strictEqual(riskStdFar.watchmen, 0, 'Standard Watchman at dist 10 should not deter pilfer (rad 7)');
  assert.strictEqual(riskInqFar.inquisitors, 1, 'Inquisitor Watchman at dist 10 SHOULD deter pilfer (rad 11)');

  // Pyromaniac: Watchman at dist 11 -> std (rad 8) = 0, Inquisitor (rad 12) = 1
  const pyro = makeNpc(Sim, world, 14, cx, cy, 'Ash', { calling: 'Villager' });
  resetTraits(pyro, ['pyromaniac']);
  pyro.pyroUrge = 0.95;
  world.season = 'Summer';
  world.weather = 'Clear';
  world.hour = 22.0;
  pyro._crimeDeferUntil = 0;
  pyro._specialCd = 0;
  const pyroInq = makeNpc(Sim, world, 15, cx + 11, cy, 'InqPyro', { calling: 'Watchman' });
  resetTraits(pyroInq, ['inquisitor']);
  assert.strictEqual(pyro.tryPyromaniacArson(world, [pyro, pyroInq], null), false, 'Expected Pyromaniac to defer when Inquisitor Watchman is 11 tiles away');
  assert.ok(pyro._crimeDeferUntil > world.tickCount, 'Expected Pyromaniac _crimeDeferUntil set by Inquisitor Watchman');

  // Bloodthirsty: adjacent Watchman defers
  const killer = makeNpc(Sim, world, 16, cx, cy, 'Kael', { calling: 'Drifter' });
  resetTraits(killer, ['bloodthirsty']);
  killer.darkUrge = 0.95;
  killer._crimeDeferUntil = 0;
  killer.murderCooldown = 0;
  assert.strictEqual(killer.tryBloodthirstyHunt(world, [killer, guardInq], null), false, 'Expected Bloodthirsty to defer with Inquisitor Watchman watching');
  assert.ok(killer._crimeDeferUntil > world.tickCount, 'Expected Bloodthirsty _crimeDeferUntil to be set');
  console.log('[PASS] Check 3: Witness-aware dark traits & Inquisitor wider deterrence');

  // Check 4: Active Behavioral Hooks (Night Owl / Workaholic / Slothful / Recluse / Peacemaker)
  world.constructionJobs = [{
    jobId: 1, x0: cx + 2, y0: cy + 2, w: 3, h: 3, doorX: cx + 3, doorY: cy + 4,
    useStone: false, stagedWood: 0, stagedStone: 0, isRepair: false, isAnnex: false
  }];
  world.countSiteRemainingMaterials = () => ({ wood: 8, stone: 0 });
  const cfOwl = makeNpc(Sim, world, 20, cx, cy, 'Owl', { isCommonfolk: true, calling: 'Villager' });
  resetTraits(cfOwl, ['night_owl']);
  cfOwl.inventory.wood = 2;
  const cfWork = makeNpc(Sim, world, 21, cx, cy, 'Work', { isCommonfolk: true, calling: 'Villager' });
  resetTraits(cfWork, ['workaholic']);
  cfWork.inventory.wood = 2;
  const cfSloth = makeNpc(Sim, world, 22, cx, cy, 'Sloth', { isCommonfolk: true, calling: 'Villager' });
  resetTraits(cfSloth, ['slothful']);
  cfSloth.inventory.wood = 2;

  world.hour = 21.0;
  assert.strictEqual(cfOwl.stepCommonfolkLaborPool(world, [cfOwl], null), true, 'Night Owl Commonfolk should work at 21:00');
  assert.strictEqual(cfWork.stepCommonfolkLaborPool(world, [cfWork], null), false, 'Workaholic should stop by 20:30');
  assert.strictEqual(cfSloth.stepCommonfolkLaborPool(world, [cfSloth], null), false, 'Slothful should not work at 21:00');

  world.hour = 19.5;
  cfWork.x = cx; cfWork.y = cy; cfWork.inventory.wood = 2;
  assert.strictEqual(cfWork.stepCommonfolkLaborPool(world, [cfWork], null), true, 'Workaholic Commonfolk should work at 19:30');
  assert.strictEqual(cfSloth.stepCommonfolkLaborPool(world, [cfSloth], null), false, 'Slothful Commonfolk should NOT work at 19:30');

  // Recluse avoids crowded tavern (curPatrons >= 2)
  world.tavernEstateId = 1;
  world.tavern = { x0: cx - 2, y0: cy - 2, w: 5, h: 5, doorX: cx, doorY: cy + 2 };
  world.tavernAle = 5;
  world.hour = 19.0;
  world.isInsideTavern = (tx, ty) => tx >= cx - 2 && tx <= cx + 2 && ty >= cy - 2 && ty <= cy + 2;
  world.countTavernPatrons = () => 2;
  const rec = makeNpc(Sim, world, 23, cx + 6, cy + 6, 'Hush', { calling: 'Villager' });
  resetTraits(rec, ['recluse']);
  rec._tavernCooldownUntil = 0;
  assert.strictEqual(rec.stepTavernPatronage(world, [rec], null), false, 'Recluse should skip tavern when >= 2 patrons');
  assert.ok(rec._tavernCooldownUntil > world.tickCount, 'Expected Recluse tavern cooldown set');

  // Recluse avoids crowded fun prop (>= 2 peers nearby)
  const prop = { id: 77, kind: 'bard_stage', x0: cx + 8, y0: cy, cx: cx + 8, cy: cy, funAura: 12, activeMode: '', activeUntilTick: 0, activeNpcId: 0 };
  world.playerProps = [prop];
  world.hour = 14.0;
  world.weather = 'Clear';
  rec.fun = 30;
  rec.x = cx + 8; rec.y = cy + 1;
  const peer1 = makeNpc(Sim, world, 24, cx + 9, cy, 'P1');
  const peer2 = makeNpc(Sim, world, 25, cx + 7, cy, 'P2');
  assert.strictEqual(rec.stepEntertainmentPropVisit(world, [rec, peer1, peer2], null), false, 'Recluse should avoid fun prop with >= 2 nearby peers');

  // Any adult Peacemaker (plain Villager calling) can mediate a neighbor feud
  world.feudPairs = { '1:2': 1 };
  world.day = 5;
  world.coolEstateFeudPair = () => { world._feudMediated = true; };
  world.getEstateById = (eid) => ({ id: eid, minX: cx - 1, maxX: cx + 1, minY: cy - 1, maxY: cy + 1 });
  world.getEstateResidentsInfo = (eid) => ({ isAbandoned: false, leadOwnerId: eid === 1 ? 24 : 25 });
  peer1.x = cx; peer1.y = cy; peer2.x = cx + 2; peer2.y = cy;
  const pm = makeNpc(Sim, world, 26, cx, cy, 'Dove', { calling: 'Villager' });
  resetTraits(pm, ['peacemaker']);
  pm._mediateCooldownUntil = 0;
  assert.strictEqual(pm.tryMediateNeighborFeud(world, [peer1, peer2, pm], null), true, 'Plain Villager Peacemaker should mediate neighbor feud');
  assert.strictEqual(world._feudMediated, true, 'Expected feud mediation helper to be invoked');
  console.log('[PASS] Check 4: Active behavioral hooks (shifts, Recluse crowds, Peacemaker mediation)');

  // Check 5: Sim.MAX_TRAITS === 4 cap + Dynamic Trait Awakening (TRAIT_AWAKEN)
  assert.strictEqual(Sim.MAX_TRAITS, 4, 'Expected Sim.MAX_TRAITS === 4');
  const capNpc = makeNpc(Sim, world, 30, cx, cy, 'Cap');
  resetTraits(capNpc, ['stoic', 'loyal', 'workaholic', 'frostborn']);
  assert.strictEqual(capNpc.addTrait('caretaker', world), false, 'addTrait must respect Sim.MAX_TRAITS = 4');
  assert.strictEqual(capNpc.awakenTraumaTrait('caretaker', world, 'Over cap test'), false, 'awakenTraumaTrait must respect Sim.MAX_TRAITS = 4');
  assert.strictEqual(capNpc.traits.length, 4, 'NPC should remain capped at 4 traits');

  // Record TRAIT_AWAKEN logs
  const awakenEvents = [];
  const origRecord = Sim.Logger && Sim.Logger.record;
  if (Sim.Logger) {
    Sim.Logger.record = (cat, msg, meta) => {
      if (cat === 'TRAIT_AWAKEN') awakenEvents.push({ msg, meta });
    };
  }
  try {
    // 5a: Winter cold survival -> Frostborn / Hoarder
    const coldNpc = makeNpc(Sim, world, 31, cx, cy, 'Frosty');
    resetTraits(coldNpc, []);
    world.season = 'Winter';
    coldNpc._winterColdFlag = true;
    coldNpc.warmth = 60;
    coldNpc.hunger = 80;
    coldNpc.energy = 80;
    coldNpc.isSleeping = false;
    coldNpc.step(world, [coldNpc], null);
    assert.ok(coldNpc.hasTrait('frostborn') || coldNpc.hasTrait('hoarder'), 'Winter cold survival should awaken frostborn or hoarder');

    // 5b: Brawl breakup x2 -> Peacemaker
    const refNpc = makeNpc(Sim, world, 1, cx, cy, 'Ref', { calling: 'Watchman' });
    resetTraits(refNpc, []);
    const f1 = makeNpc(Sim, world, 2, cx + 1, cy, 'F1');
    const f2 = makeNpc(Sim, world, 3, cx + 2, cy, 'F2');
    for (let bi = 0; bi < 2; bi++) {
      world.tickCount += 300;
      f1.combatTargetId = f2.id; f1.isNonLethalBrawl = true;
      f2.combatTargetId = f1.id; f2.isNonLethalBrawl = true;
      f1.setCd(Sim.CD.BRAWL_PACIFIED, 0);
      f2.setCd(Sim.CD.BRAWL_PACIFIED, 0);
      refNpc.setCd(Sim.CD.PEACEMAKER_LOCK, 0);
      assert.strictEqual(refNpc.tryPeacemakerIntervene(world, [refNpc, f1, f2], null), true, 'Breakup should succeed');
    }
    assert.ok(refNpc.hasTrait('peacemaker'), '2 brawl breakups should awaken peacemaker');

    // 5c: Brawl wins x3 -> Brawler
    const champ = makeNpc(Sim, world, 1, cx, cy, 'Champ');
    resetTraits(champ, []);
    champ.tool = 'stone_axe';
    const foe = makeNpc(Sim, world, 2, cx + 1, cy, 'Foe');
    resetTraits(foe, []);
    for (let wi = 0; wi < 3; wi++) {
      world.tickCount += 100;
      champ.combatTargetId = foe.id;
      champ.combatTimer = 20;
      champ.isNonLethalBrawl = true;
      champ.moveCooldown = 0;
      foe.hp = 20;
      foe.yieldTimer = 0;
      foe.fleeTarget = null;
      foe.combatTargetId = 0;
      foe.x = champ.x + 1; foe.y = champ.y;
      champ.stepCombat(world, [champ, foe], null);
    }
    assert.ok(champ.hasTrait('brawler'), '3 brawl wins should awaken brawler');

    // 5d: Home fire survival -> pyromaniac / stoic / caretaker
    const homeOwner = makeNpc(Sim, world, 37, cx, cy, 'Homeowner');
    resetTraits(homeOwner, []);
    homeOwner.homeRoomId = 9;
    homeOwner._traumaHomeFireDone = false;
    world.getEstateIdForRoom = (rm) => (rm === 9 ? 9 : 0);
    world.getEstateImpactAt = () => ({ estateId: 9, kind: 'wall' });
    world._estateFireAlertTick = Object.create(null);
    world.getEstateOwnerInfo = () => ({ ownerId: 37, ownerName: 'Homeowner' });
    world.getEstateDisplayName = () => 'Homeowner Cottage';
    world._npcsRef = [homeOwner];
    world.grid[cy][cx].type = T.WOOD_WALL;
    const origR = ctx.Math.random;
    ctx.Math.random = () => 0.10; // inside < 0.45 -> stoic
    try {
      const blaze = { id: 1, cause: 'drought', actorId: 0, estateAlerted: Object.create(null), burnedTiles: 1 };
      world.handleBlazeTileImpact(blaze, cx, cy, false);
    } finally {
      ctx.Math.random = origR;
    }
    assert.ok(homeOwner.hasTrait('stoic') || homeOwner.hasTrait('caretaker') || homeOwner.hasTrait('pyromaniac'),
      'Home-fire survival should awaken stoic, caretaker, or rare pyromaniac');

    assert.ok(awakenEvents.length >= 4, `Expected >= 4 TRAIT_AWAKEN log events, got ${awakenEvents.length}`);
  } finally {
    if (Sim.Logger && origRecord) Sim.Logger.record = origRecord;
  }
  console.log(`[PASS] Check 5: Sim.MAX_TRAITS=4 cap & dynamic awakening (${awakenEvents.length} TRAIT_AWAKEN events)`);
  console.log('ALL v3.1.0 TRAIT OVERHAUL TESTS PASSED.');
}

run();
