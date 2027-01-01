#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function clearArea(world, T, x0, y0, x1, y1, unlock = true) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!world.inBounds(x, y)) continue;
      world.setTile(x, y, T.GRASS);
      const t = world.grid[y][x];
      t.isIndoors = false;
      t.onFire = false;
      t.temp = 20;
      t.roomId = 0;
      t.frontierLocked = !unlock;
      t.playerPropId = 0;
      t.industrialWorkshopId = 0;
      const idx = y * world.w + x;
      if (world.roomGrid) world.roomGrid[idx] = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[idx] = 0;
      if (world.lotEstateGrid) world.lotEstateGrid[idx] = 0;
    }
  }
  if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
  if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
}

function makeMemoryStorage() {
  const map = Object.create(null);
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); },
    removeItem: (k) => { delete map[k]; }
  };
}

function main() {
  verifyAllScriptsParse();

  // Check 1: Version, ?v=363 tags, PATCH_NOTES
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>Illmanor — v3.5.1</title>'), 'Expected v3.5.1 title in index.html');
  assert.ok(html.includes('v3.5.1</span>'), 'Expected v3.5.1 menu badge in index.html');
  const v363 = html.match(/\?v=363/g) || [];
  assert.strictEqual(v363.length, 35, `Expected 35 ?v=363 tags (css + 34 scripts), got ${v363.length}`);
  assert.strictEqual((html.match(/\?v=362/g) || []).length, 0, 'No stale ?v=362 tags should remain');

  const memStore = makeMemoryStorage();
  const { ctx, Sim } = createSimContext(3500, { headless: false, localStorage: memStore, exclude: [/^src\/(audio|renderer.*|ui.*|main)\.js$/] });
  assert.strictEqual(Sim.BUILD_VERSION, 'v3.5.1');
  assert.strictEqual(Sim.PATCH_NOTES[0].version, 'v3.5.1');
  assert.strictEqual(Sim.PATCH_NOTES[1].version, 'v3.5.0');
  assert.strictEqual(Sim.Meta.getTotalCount(), 39, 'Expected 39 total Codex entries (36 + 3 secrets)');
  console.log('[PASS] Check 1: All scripts parse, BUILD_VERSION=v3.5.1, 35x ?v=363 & PATCH_NOTES');

  const T = Sim.CONFIG.TILES;

  // Check 2: All 50 SPECIAL_GUESTS valid traits, compatibility, oncePerSave, solitary rule & Anvil lethality
  {
    assert.ok(Array.isArray(Sim.SPECIAL_GUESTS), 'Sim.SPECIAL_GUESTS must be an array');
    assert.strictEqual(Sim.SPECIAL_GUESTS.length, 50, `Expected exactly 50 special guests, got ${Sim.SPECIAL_GUESTS.length}`);
    const ids = new Set();
    const names = new Set();
    for (const g of Sim.SPECIAL_GUESTS) {
      assert.ok(g.id && !ids.has(g.id), `Duplicate or missing guest id: ${g.id}`);
      assert.ok(g.name && !names.has(g.name), `Duplicate or missing guest name: ${g.name}`);
      ids.add(g.id);
      names.add(g.name);
      assert.ok(g.gateBlurb && g.gateBlurb.length > 5, `Missing gateBlurb for ${g.id}`);
      assert.ok(g.signatureAbility && g.signatureAbility.name && g.signatureAbility.desc, `Missing signatureAbility for ${g.id}`);
      assert.ok(g.traits.length <= 4, `Guest ${g.id} has > 4 traits`);
      const seenT = [];
      for (const tid of g.traits) {
        assert.ok(Sim.TRAITS[tid], `Unknown trait '${tid}' on guest ${g.id}`);
        for (const prev of seenT) {
          const prevExcl = Sim.TRAITS[prev].excl || [];
          const curExcl = Sim.TRAITS[tid].excl || [];
          assert.ok(prevExcl.indexOf(tid) < 0 && curExcl.indexOf(prev) < 0,
            `Incompatible traits '${prev}' & '${tid}' on guest ${g.id}`);
        }
        seenT.push(tid);
      }
    }

    // oncePerSave & spawn
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, cx - 12, cy - 12, cx + 12, cy + 12, true);
    for (let i = 0; i < Sim.SPECIAL_GUESTS.length; i++) {
      world.seenSpecialGuests[Sim.SPECIAL_GUESTS[i].id] = true;
    }
    assert.strictEqual(Sim.SpecialAbilities.pickUnseenSpecialGuest(world), null, 'oncePerSave must return null when all guests seen');

    // Solitary rule & murder immunity vs. Anvil lethality
    const guest = new Sim.NPC(1, 'Tosark', cx, cy, { ageDays: 28, isSpecialGuest: true, specialGuestId: 'tosark', traits: ['brawler', 'iron_hide'] });
    guest._world = world;
    guest.homeRoomId = 1;
    const attacker = new Sim.NPC(2, 'Brute', cx + 1, cy, { ageDays: 26, traits: ['bloodthirsty'] });
    attacker._world = world;
    attacker.tool = 'iron_blade';
    world._npcsRef = [guest, attacker];
    guest._npcs = world._npcsRef;
    attacker._npcs = world._npcsRef;
    world.tickCount = 500;

    assert.strictEqual(guest.isMarriageEligible(), false, 'Special Guest must not be marriage eligible');
    world.getEstateIdForRoom = (r) => (r === 1 ? 1 : 0);
    assert.strictEqual(world.getEstateAdultCap(1, world._npcsRef), 1, 'Special Guest estate cap must be 1');

    // Non-anvil lethal attack clamps to 1 HP + incapacitatedUntil (2-3 days)
    const intercepted = Sim.SpecialAbilities.interceptLethalAttack(world, attacker, guest, 'ambush', world._npcsRef, null);
    assert.strictEqual(intercepted, true);
    assert.strictEqual(guest.alive, true, 'Murder must NOT kill Special Guest');
    assert.strictEqual(guest.hp, 1, 'Murder must clamp Special Guest HP to 1');
    assert.ok(guest.incapacitatedUntil >= 500 + 1680 && guest.incapacitatedUntil <= 500 + 2520,
      `Expected 2-3d incapacitation, got ${guest.incapacitatedUntil - 500}t`);

    // Anvil execution kills permanently!
    guest.isCondemned = true;
    guest.condemnedCase = { id: 99, crimeType: 'murder', victimName: 'Test', killerId: guest.id };
    attacker.handleCombatKill(world, world._npcsRef, guest, Sim.CONFIG.TOOLS.iron_blade, 'execution', null);
    assert.strictEqual(guest.alive, false, 'Tribunal Anvil Execution MUST kill Special Guest permanently');
    console.log('[PASS] Check 2: All 50 SPECIAL_GUESTS validated (traits, oncePerSave, solitary, murder clamp, Anvil lethality)');
  }

  // Check 3: Key signature ability contingencies
  {
    const world = new Sim.World();
    const ub = world.unlockedBounds;
    const cx = Math.floor((ub.minX + ub.maxX) / 2);
    const cy = Math.floor((ub.minY + ub.maxY) / 2);
    clearArea(world, T, ub.minX, ub.minY, ub.maxX - 1, ub.maxY - 1, true);
    world.tickCount = 1000;

    // 3a: Geoff Mahdur hiddenByGuest hides corpse from Gravetenders until Watchman/Sleuth uncovers
    world.crimeScenes = [{ id: 1, victimId: 9, victimName: 'Bob', x: cx, y: cy, roomId: 5, bodyRemoved: false, discovered: false, hiddenByGuest: true, custodyStage: 'hidden' }];
    world.grid[cy][cx].isIndoors = true;
    world.grid[cy][cx].roomId = 5;
    assert.strictEqual(world.getUnburiedCorpseInRoom(5), null, 'hiddenByGuest corpse must be hidden from room scans');
    const watch = new Sim.NPC(1, 'Guard', cx, cy, { ageDays: 28, calling: 'Watchman' });
    assert.strictEqual(Sim.SpecialAbilities.tryUncoverHiddenCorpse(world, watch, [watch], null), true);
    assert.strictEqual(world.crimeScenes[0].hiddenByGuest, false, 'Watchman must uncover hidden corpse');
    assert.ok(world.getUnburiedCorpseInRoom(5), 'Uncovered corpse must be visible again');

    // 3b: Laura Loft relicHoles strictly inside unlockedBounds
    const laura = new Sim.NPC(2, 'Laura Loft', cx, cy, { ageDays: 25, isSpecialGuest: true, specialGuestId: 'laura_loft' });
    world.relicHoles = [];
    for (let i = 0; i < 3; i++) {
      const h = Sim.SpecialAbilities.trySpawnRelicHole(world, laura, null);
      assert.ok(h, 'Relic hole should spawn inside unlocked frontier');
      assert.ok(h.x >= ub.minX && h.x < ub.maxX && h.y >= ub.minY && h.y < ub.maxY, 'Relic hole escaped unlockedBounds');
      assert.ok(!world.grid[h.y][h.x].frontierLocked, 'Relic hole must not be frontierLocked');
    }

    // 3c: Gwyneth Sindere Darksign undead capped at 3 & exempt from hunger/cold/sleep
    world.cemetery = { exists: true, cx, cy, x0: cx - 2, y0: cy - 2, hasDarksign: false };
    const roster = [laura, watch];
    world._npcsRef = roster;
    for (let i = 0; i < 5; i++) {
      Sim.SpecialAbilities.tryRaiseDarksignUndead(world, null, roster, null);
    }
    assert.strictEqual(Sim.SpecialAbilities.countUndead(roster), 3, 'Darksign undead must cap strictly at 3');
    const undead = roster.find((n) => n.isUndead);
    undead.hunger = 0; undead.warmth = 0;
    world.grid[undead.y][undead.x].temp = -15;
    undead.step(world, roster, null);
    assert.strictEqual(undead.hunger, 80, 'Undead must be exempt from hunger');
    assert.strictEqual(undead.warmth, 80, 'Undead must be exempt from cold');

    // 3d: Jorge Bathless auto-seated Mayor while alive; normal elections resume after death
    world.day = 10;
    world.council = world.createCouncilState();
    const voters = [];
    for (let i = 0; i < 8; i++) {
      const v = new Sim.NPC(i + 1, `Voter${i}`, cx + i % 3, cy, { ageDays: 25 });
      v._world = world;
      voters.push(v);
    }
    const jorge = new Sim.NPC(9, 'Jorge Bathless', cx, cy, { ageDays: 35, isSpecialGuest: true, specialGuestId: 'jorge_bathless', calling: 'Hearth Priest' });
    jorge._world = world;
    voters.push(jorge);
    world._npcsRef = voters;
    world.evaluateCouncilElections(voters, null, 'full_term', { immediate: true });
    assert.strictEqual(world.council.reeveId, jorge.id, 'Jorge Bathless must always be seated Mayor while alive');
    jorge.alive = false;
    world.evaluateCouncilElections(voters, null, 'full_term', { immediate: true });
    assert.notStrictEqual(world.council.reeveId, jorge.id, 'Normal elections must resume after Jorge dies');

    // 3e: Tosark Smite immunity
    const tosark = new Sim.NPC(10, 'Tosark', cx, cy, { ageDays: 30, isSpecialGuest: true, specialGuestId: 'tosark' });
    world.smiteCooldownUntil = 0;
    const smRes = world.triggerDivineSmite(tosark, [tosark], null);
    assert.strictEqual(smRes.immune, true, 'Tosark must be immune to Divine Smite');
    assert.strictEqual(tosark.alive, true, 'Tosark must survive Divine Smite');

    // 3f: John Darksoul decaying revive (90% -> 80% -> ...)
    const john = new Sim.NPC(11, 'John Darksoul', cx, cy, { ageDays: 28, isSpecialGuest: true, specialGuestId: 'john_darksoul' });
    john._darksoulReviveChance = 0.90;
    const origRand = ctx.Math.random;
    ctx.Math.random = () => 0.1;
    const rev1 = Sim.SpecialAbilities.tryJohnDarksoulRevive(john, world, 'combat', null);
    const rev2 = Sim.SpecialAbilities.tryJohnDarksoulRevive(john, world, 'combat', null);
    ctx.Math.random = origRand;
    assert.strictEqual(rev1, true);
    assert.strictEqual(rev2, true);
    assert.strictEqual(john._darksoulReviveChance, 0.70, 'John Darksoul revive chance must decay 0.90 -> 0.80 -> 0.70');

    // 3g: Greg Shelter Death's Door save
    const greg = new Sim.NPC(12, 'Greg Shelter', cx, cy, { ageDays: 32, isSpecialGuest: true, specialGuestId: 'greg_shelter', calling: 'Healer' });
    const pat = new Sim.NPC(13, 'Patient', cx + 1, cy, { ageDays: 22 });
    pat._world = world;
    const ddRoster = [greg, pat];
    world._npcsRef = ddRoster;
    world._activeGuestTick = -999;
    pat.die('fell', null, world, 'combat');
    assert.strictEqual(pat.alive, true, 'Greg Shelter must hold dying patient at Death\'s Door');
    assert.ok(pat.deathsDoorUntil > world.tickCount, 'deathsDoorUntil must be set');
    console.log('[PASS] Check 3: Geoff hiddenByGuest, Laura frontier holes, Gwyneth undead cap, Jorge auto-Mayor, Tosark immunity, John revive & Greg Death\'s Door');
  }

  // Check 4: Pet Companion System (Cash gate, caps, zero-A* snap, traits & owner-death despawn)
  {
    const world = new Sim.World();
    const cx = 60, cy = 50;
    clearArea(world, T, cx - 20, cy - 20, cx + 20, cy + 20, true);
    const cash = new Sim.NPC(1, 'Cash Etchem', cx, cy, { ageDays: 24, isSpecialGuest: true, specialGuestId: 'cash_etchem' });
    const owner = new Sim.NPC(2, 'Owner', cx + 1, cy, { ageDays: 24 });
    const roster = [cash, owner];
    world._npcsRef = roster;
    world.tickCount = 100;

    // Catching requires living Cash Etchem
    assert.strictEqual(Sim.Pets.isCatchingUnlocked(world, roster), true);
    cash.alive = false;
    world._activeGuestTick = -999;
    assert.strictEqual(Sim.Pets.isCatchingUnlocked(world, roster), false);
    cash.alive = true;
    world._activeGuestTick = -999;

    // Cap enforcement (8 village-wide, 1 per NPC)
    const wilds = [];
    for (let i = 0; i < 10; i++) {
      wilds.push({ id: i + 1, active: true, kind: i % 2 === 0 ? 'deer' : 'boar', x: cx + 2, y: cy });
    }
    const pet1 = Sim.Pets.createPetFromWildlife(world, owner, wilds[0], 'Water Gun', null);
    assert.ok(pet1, 'Should create first pet');
    assert.strictEqual(Sim.Pets.createPetFromWildlife(world, owner, wilds[1], 'Ember', null), null, '1 pet per NPC cap enforced');
    for (let i = 1; i < 9; i++) {
      const dummy = new Sim.NPC(10 + i, `O${i}`, cx, cy, { ageDays: 24 });
      Sim.Pets.createPetFromWildlife(world, dummy, wilds[i], 'Ember', null);
    }
    assert.strictEqual(Sim.Pets.countActivePets(world), 8, 'Village pet cap must be strictly 8');

    // Breadcrumb snap when dist > 10 (zero A*)
    owner.moveToward = () => { throw new Error('Pets must NEVER call moveToward/A*!'); };
    pet1.x = cx + 15; pet1.y = cy;
    world.tickCount = 120;
    Sim.Pets.stepPets(world, roster, null);
    assert.ok(Math.max(Math.abs(pet1.x - owner.x), Math.abs(pet1.y - owner.y)) <= 2, 'Pet must snap back when dist > 10');

    // Water Gun auto-douses adjacent fire
    world.activeBlazes = [{ originX: owner.x + 1, originY: owner.y, lastX: owner.x + 1, lastY: owner.y }];
    world.grid[owner.y][owner.x + 1].onFire = true;
    world.tickCount = 130;
    Sim.Pets.stepPets(world, roster, null);
    assert.strictEqual(world.grid[owner.y][owner.x + 1].onFire, false, 'Water Gun pet must auto-douse adjacent fire');

    // Existing pets survive Cash dying; owner death triggers mourning & despawn
    cash.alive = false;
    world._activeGuestTick = -999;
    assert.strictEqual(pet1.active, true, 'Existing pets must survive Cash dying');
    owner.alive = false;
    world.tickCount = 200;
    Sim.Pets.stepPets(world, roster, null);
    assert.strictEqual(pet1.mourning, true, 'Pet must enter mourning state on owner death');
    world.tickCount = 600;
    Sim.Pets.stepPets(world, roster, null);
    assert.strictEqual(pet1.active, false, 'Pet must despawn cleanly after lingering');
    console.log('[PASS] Check 4: Pet companion system (Cash gate, 1/NPC & 8 cap, snap-back, traits & mourning despawn)');
  }

  // Check 5: Cult Dark Smite quorum, fizzle, execution, cooldown & 3 Codex Meta-Unlocks
  {
    const world = new Sim.World();
    const cx = 60, cy = 50;
    clearArea(world, T, cx - 12, cy - 12, cx + 12, cy + 12, true);
    world.hour = 23;
    world.tickCount = 1000;
    world.darkSmiteCooldownUntil = 0;

    const cult = [];
    for (let i = 0; i < 4; i++) {
      const c = new Sim.NPC(i + 1, `Cultist${i}`, cx, cy, { ageDays: 28 });
      c.societyId = 1; c.societyType = 'cult'; c.societyRank = i === 0 ? 'leader' : 'member';
      cult.push(c);
    }
    const target = new Sim.NPC(5, 'Target', cx + 15, cy, { ageDays: 26 });
    for (const c of cult) c.adjustTrust(target.id, -0.8);
    const guard = new Sim.NPC(6, 'Guard', cx + 30, cy, { ageDays: 28, calling: 'Watchman' });
    const roster = [...cult, target, guard];
    world._npcsRef = roster;
    const soc = { id: 1, active: true, dismantled: false, type: 'cult', name: 'Dusk Vigil', leaderId: 1, memberIds: [1, 2, 3, 4], hqX: cx, hqY: cy, darkSmiteOmen: null, darkSmiteRetryUntil: 0 };
    world.societies = [soc];

    // Open omen
    assert.strictEqual(world.stepCultDarkSmite(soc, roster, null), true);
    assert.ok(soc.darkSmiteOmen && soc.darkSmiteOmen.targetId === target.id, 'Dark Judgment omen must lock onto despised non-cultist');

    // Disrupt via Watchman -> fizzle with 3d retry CD
    guard.x = cx + 1; guard.y = cy;
    assert.strictEqual(world.stepCultDarkSmite(soc, roster, null), false);
    assert.strictEqual(soc.darkSmiteOmen, null, 'Watchman disruption must fizzle omen');
    assert.strictEqual(soc.darkSmiteRetryUntil, 1000 + 3 * Sim.CONFIG.TICKS_PER_DAY, 'Fizzle must set 3d retry cooldown');

    // Re-open and execute after 120 ticks -> kills target, 15-20d CD, unlocks heretic_prophet
    guard.x = cx + 30;
    soc.darkSmiteRetryUntil = 0;
    world.stepCultDarkSmite(soc, roster, null);
    world.tickCount = 1125;
    world.stepCultDarkSmite(soc, roster, null);
    assert.strictEqual(target.alive, false, 'Dark Smite must kill target');
    assert.ok(world.darkSmiteCooldownUntil >= 1125 + 15 * Sim.CONFIG.TICKS_PER_DAY, 'Expected 15-20d global Dark Smite cooldown');
    assert.strictEqual(Sim.Meta.isMetaUnlocked('heretic_prophet'), true, 'Heretic Prophet must unlock after Dark Smite');

    // Apothecary Botanist & Necromancer unlocks persist in localStorage
    const fakeAlch = new Sim.NPC(7, 'Alch', cx, cy, { ageDays: 25 });
    const fakeCult = new Sim.NPC(8, 'Cult', cx, cy, { ageDays: 25 });
    fakeAlch.awakenGenius('Alchemist', world, roster, 'test', null);
    fakeCult.awakenGenius('Cultivator', world, roster, 'test', null);
    assert.strictEqual(Sim.Meta.isMetaUnlocked('apothecary_botanist'), true, 'Apothecary Botanist must unlock');
    Sim.Meta.unlockMeta('necromancer', { world });
    assert.strictEqual(Sim.Meta.isMetaUnlocked('necromancer'), true, 'Necromancer unlock must persist');
    assert.ok(memStore.getItem(Sim.Meta.META_UNLOCKS_KEY), 'metaUnlocks must be saved to localStorage');
    console.log('[PASS] Check 5: Cult Dark Smite quorum/fizzle/execution/CD & all 3 persistent Codex Meta-Unlocks');
  }

  // Check 6: Firefighting bucket-haul abort on no active fire & 150t stall
  {
    const world = new Sim.World();
    const cx = 60, cy = 50;
    clearArea(world, T, cx - 22, cy - 10, cx + 22, cy + 10, true);
    const wm = new Sim.NPC(1, 'Wystan', cx, cy, { ageDays: 30 });
    wm.calling = 'Watchman';
    wm.hasQuenchFlask = 0;
    wm.hasWaterBucket = 1;
    wm.action = 'Hauling bucket to river for fire';
    world.activeBlazes = [];
    wm.step(world, [wm], null);
    assert.strictEqual(wm.hasWaterBucket, 0, 'npc.step() must clear bucket haul when no active fire exists');
    assert.notStrictEqual(wm.action, 'Hauling bucket to river for fire', 'Stale bucket haul action must be cleared');

    world.setTile(cx + 12, cy, T.WOOD_WALL);
    world.grid[cy][cx + 12].onFire = true;
    world.grid[cy][cx + 12].temp = 200;
    world.activeBlazes = [{ originX: cx + 12, originY: cy, lastX: cx + 12, lastY: cy }];
    wm.hasWaterBucket = 0;
    wm.findNearestReachableTile = (w, tt) => (tt === T.WATER ? { x: cx + 20, y: cy } : null);
    wm.moveToward = () => true;
    for (let t = 2000; t <= 2140; t += 10) {
      world.tickCount = t;
      wm.tryDouseNearbyFire(world, [wm], null);
    }
    world.tickCount = 2150;
    assert.strictEqual(wm.tryDouseNearbyFire(world, [wm], null), false, 'Bucket haul must abort after 150t stall');
    console.log('[PASS] Check 6: Firefighting bucket-haul abort on no-fire & 150t stall verified');
  }

  // Check 7: Newly wired live gameplay hooks (Pets, bowling_lane, Gent/Bill/Raul/Pete/Deuce)
  {
    const world = new Sim.World();
    const cx = 60, cy = 50;
    clearArea(world, T, cx - 15, cy - 15, cx + 15, cy + 15, true);
    world.tickCount = 3000;
    world.hour = 22;

    // 7a: Autonomous taming via stepIdleAndSocial when Cash Etchem is alive
    const cash = new Sim.NPC(1, 'Cash Etchem', cx, cy, { ageDays: 25, isSpecialGuest: true, specialGuestId: 'cash_etchem' });
    const deer = { id: 99, active: true, kind: 'deer', x: cx + 1, y: cy };
    world.wildlife = [deer];
    world._npcsRef = [cash];
    world._activeGuestTick = -999;
    Sim.SpecialAbilities.refreshActiveGuests(world, [cash]);
    cash.situation = { nearbyPeers: 0, hasHome: false };
    cash.hunger = 80; cash.warmth = 80;
    const origR7 = ctx.Math.random;
    ctx.Math.random = () => 0.1;
    const tamed = cash.stepLeisureAndSocial(world, [cash], null);
    ctx.Math.random = origR7;
    assert.strictEqual(tamed, true, 'stepLeisureAndSocial should invoke autonomous taming');
    assert.ok(cash.petId > 0, 'Cash Etchem should have tamed the nearby deer');

    // 7b: Intimidate pet blocks Syndicate extortion & Absorb pet grants bonus berry
    const target = new Sim.NPC(2, 'Victim', cx + 1, cy, { ageDays: 26, calling: 'Provisioner' });
    const synd = new Sim.NPC(3, 'Extortionist', cx + 2, cy, { ageDays: 28 });
    synd.societyId = 2; synd.societyType = 'syndicate'; synd.societyRank = 'member';
    synd.hunger = 80; synd.warmth = 80;
    const soc = { id: 2, active: true, dismantled: false, type: 'syndicate', name: 'Red Hand', leaderId: 3, memberIds: [3], hqX: cx, hqY: cy, lastExtortDay: 0, stash: 0 };
    world.societies = [soc];
    const wildI = { id: 100, active: true, kind: 'boar', x: cx + 1, y: cy };
    Sim.Pets.createPetFromWildlife(world, target, wildI, 'Intimidate', null);
    world._npcsRef = [cash, target, synd];
    assert.strictEqual(synd.stepSyndicateDuty(world, world._npcsRef, null), false, 'Intimidate pet must block Syndicate extortion');
    assert.strictEqual(soc.extortions || 0, 0, 'No extortion should occur against Intimidate pet owner');

    // Absorb bonus berry
    const absorbNpc = new Sim.NPC(4, 'Forager', cx, cy + 2, { ageDays: 24 });
    absorbNpc.inventory.berries = 0;
    const wildA = { id: 101, active: true, kind: 'deer', x: cx, y: cy + 2 };
    Sim.Pets.createPetFromWildlife(world, absorbNpc, wildA, 'Absorb', null);
    world.setTile(cx + 1, cy + 2, T.BERRY_BUSH);
    world.grid[cy + 2][cx + 1].berries = 3;
    ctx.Math.random = () => 0.1;
    absorbNpc.seekAndHarvest(world, T.BERRY_BUSH, 'Foraging', null, false, 10);
    ctx.Math.random = origR7;
    assert.strictEqual(absorbNpc.inventory.berries, 3, 'Absorb pet should grant +1 bonus berry (2 + 1 = 3)');

    // 7c: bowling_lane entertainment routing (never falls into archery!)
    world.hour = 14;
    world.unlockedBowlingProp = true;
    const lane = { id: 77, kind: 'bowling_lane', x0: cx + 5, y0: cy, w: 3, h: 1, funAura: 16, activeMode: '', activeNpcId: 0, activeUntilTick: 0 };
    world.playerProps = [lane];
    const bowler = new Sim.NPC(5, 'Nicole Bellis', cx + 4, cy, { ageDays: 26, isSpecialGuest: true, specialGuestId: 'nicole_bellis' });
    bowler.fun = 40;
    world.getPlayerPropById = (id) => (id === 77 ? lane : null);
    assert.strictEqual(bowler.stepEntertainmentPropVisit(world, [bowler], null), true, 'Bowling lane visit must start');
    assert.strictEqual(bowler.entMode, 'bowling', 'bowling_lane must route to entMode=bowling, not archery');
    bowler.entTicksLeft = 0;
    bowler._entMinEndMs = 0;
    const funBefore = bowler.fun;
    bowler.stepActiveEntertainmentSession(world, [bowler], null);
    assert.ok(bowler.fun >= funBefore + 16, 'Bowling completion should grant +16 Fun');

    // 7d: Raul Bunion double wood yield & Bill Bobber build speed helper
    const raul = new Sim.NPC(6, 'Raul Bunion', cx, cy - 3, { ageDays: 32, isSpecialGuest: true, specialGuestId: 'raul_bunion', calling: 'Villager' });
    raul.inventory.wood = 0;
    world.setTile(cx + 1, cy - 3, T.TREE);
    raul.seekAndHarvest(world, T.TREE, 'Chopping', null, false, 10);
    assert.strictEqual(raul.inventory.wood, 6, 'Raul Bunion (Villager) should chop double timber (3*2 = 6)');
    assert.strictEqual(raul.moveCooldown, 1, 'Raul Bunion should chop with moveCooldown=1');

    // 7e: Pete Driver Danger Sense dodges first daily ambush
    const pete = new Sim.NPC(7, 'Pete Driver', cx - 3, cy, { ageDays: 22, isSpecialGuest: true, specialGuestId: 'pete_driver' });
    const assassin = new Sim.NPC(8, 'Gent A. Forth VII', cx - 2, cy, { ageDays: 35, isSpecialGuest: true, specialGuestId: 'gent_a_forth_vii' });
    assassin._world = world;
    pete._world = world;
    assert.strictEqual(assassin.executeSecretMurder(world, [pete, assassin], pete, 'ambush', 1, null, true), false, 'Pete Driver must dodge first daily ambush');
    assert.strictEqual(pete._dangerSenseDodgedDay, world.day, 'Danger Sense daily flag must be set');

    // 7f: Gent A. Forth VII first silent bloodless/scrubbed kill
    const normVictim = new Sim.NPC(9, 'Mark', cx - 2, cy + 1, { ageDays: 30 });
    normVictim._world = world;
    normVictim.hp = 50;
    world.crimeScenes = [];
    assassin.executeSecretMurder(world, [assassin, normVictim], normVictim, 'ambush', 1, null, true);
    assert.ok(world.crimeScenes.length === 1 && world.crimeScenes[0].bloodLevel === 0 && world.crimeScenes[0].scrubbed === true,
      'Gent A. Forth VII first kill must be bloodless & scrubbed');
    assert.strictEqual(assassin.bloodiedTimer || 0, 0, 'Gent A. Forth VII must not be bloodied on first silent kill');

    // 7g: Deuce Lane night vigilante subdues thief & awards +3 Civic Marks
    const deuce = new Sim.NPC(10, 'Deuce Lane', cx, cy + 5, { ageDays: 30, isSpecialGuest: true, specialGuestId: 'deuce_lane' });
    const thief = new Sim.NPC(11, 'Sneak', cx + 2, cy + 5, { ageDays: 25 });
    thief.caughtTheftTimer = 200;
    const vRoster = [deuce, thief];
    world._npcsRef = vRoster;
    world._activeGuestTick = -999;
    world.tickCount = 3030;
    world.civicMarks = 0;
    world.hour = 22;
    Sim.SpecialAbilities.stepWorld(world, vRoster, null);
    assert.ok(thief.stunTimer >= 24 && thief.caughtTheftTimer === 0, 'Deuce Lane must subdue active thief at night');
    assert.ok((world.civicMarks || 0) >= 3, 'Deuce Lane must award +3 Civic Marks');

    console.log('[PASS] Check 7: Live wired hooks verified (auto-tame, Intimidate, Absorb, bowling_lane, Raul, Pete, Gent & Deuce)');
  }

  // Check 8: 50-Guest Blind Codex Discovery Tracker (zero spoilers, Admit-only unlock, turn-away eligibility, persistence)
  {
    const guestStore = makeMemoryStorage();
    const makeStubEl = () => ({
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
    });
    const elMap = Object.create(null);
    const getEl = (id) => (elMap[id] || (elMap[id] = makeStubEl()));
    const mockDoc = {
      body: makeStubEl(),
      documentElement: makeStubEl(),
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => makeStubEl(),
      addEventListener() {}
    };
    const { ctx: uiCtx, Sim: uSim } = createSimContext(3501, {
      headless: false,
      localStorage: guestStore,
      document: mockDoc,
      exclude: [/^src\/(audio|renderer.*|main)\.js$/]
    });
    const uT = uSim.CONFIG.TILES;
    const uWorld = new uSim.World();
    clearArea(uWorld, uT, 55, 45, 70, 60, true);
    const uRoster = [];
    uWorld._npcsRef = uRoster;
    const uApp = {
      Sim: uSim,
      cfg: uSim.CONFIG,
      world: uWorld,
      npcs: uRoster,
      logEl: makeStubEl(),
      inspectorEl: makeStubEl(),
      rosterEl: makeStubEl(),
      rosterListEl: makeStubEl(),
      rosterCountEl: makeStubEl(),
      rosterSearchEl: makeStubEl(),
      rosterPinSummaryEl: makeStubEl(),
      statsEl: makeStubEl(),
      tileTooltipEl: makeStubEl(),
      activeTab: 'inspector',
      selection: null,
      selectedNpc: null,
      selectedNpcId: 0,
      selectedEstate: null,
      selectedProp: null,
      selectedPos: null,
      PIN_PALETTE: ['#ef4444'],
      _suspectScratch: [],
      CHRONICLE_FILTER_KEY: 'cf',
      chronicleFilters: { crime: true, drama: true, life: true, season: true, build: true, blockers: false },
      spawnDeathMarker() {},
      spawnChroniclePing() {},
      clearSelection() {}
    };
    const ui = uSim.initUI(uApp);

    // 8a: Fresh localStorage => 0 / 50 with ZERO leaked guest names, ids, abilities, or blurbs
    assert.strictEqual(uSim.Meta.getDiscoveredGuestCount(), 0, 'Fresh storage must start at 0 discovered guests');
    assert.strictEqual(uSim.Meta.getTotalGuestCount(), 50, 'Total guest count must be 50');
    const lockedHtml = ui.buildSpecialGuestsCodexHtml();
    assert.ok(lockedHtml.includes('Discovered: <b>0 / 50</b>'), 'Codex header must show Discovered: 0 / 50');
    assert.strictEqual((lockedHtml.match(/is-guest-locked/g) || []).length, 50, 'All 50 cards must render locked');
    assert.strictEqual((lockedHtml.match(/A rare visitor yet to cross the Valley Gate\./g) || []).length, 50, 'All 50 locked cards must use blind flavor copy');
    for (const g of uSim.SPECIAL_GUESTS) {
      assert.strictEqual(lockedHtml.includes(g.name), false, `Locked Codex leaked guest name: ${g.name}`);
      assert.strictEqual(lockedHtml.includes(g.id), false, `Locked Codex leaked guest id: ${g.id}`);
      assert.strictEqual(lockedHtml.includes(g.signatureAbility.name), false, `Locked Codex leaked ability name: ${g.signatureAbility.name}`);
      assert.strictEqual(lockedHtml.includes(g.gateBlurb), false, `Locked Codex leaked gateBlurb for: ${g.id}`);
    }

    // 8b: Turning away & auto-resolve MUST NOT unlock or burn seenSpecialGuests
    const testGuest = uSim.SPECIAL_GUESTS[0];
    const gBand = uWorld.createSpecialGuestBand(testGuest, uRoster, { pierced: false });
    uWorld.crossroads = { active: true, eventId: 1, entryX: 60, entryY: 50, bands: [gBand], remainingSec: 20, totalSec: 20, nextWaveDay: 4 };
    uWorld.resolveCrossroads(-1, uRoster, null, false);
    assert.strictEqual(uSim.Meta.isGuestDiscovered(testGuest.id), false, 'Turning away must NOT unlock Codex guest');
    assert.strictEqual(Boolean(uWorld.seenSpecialGuests && uWorld.seenSpecialGuests[testGuest.id]), false, 'Turned-away guest must remain eligible in seenSpecialGuests');

    uWorld.crossroads = { active: true, eventId: 2, entryX: 60, entryY: 50, bands: [gBand], remainingSec: 0, totalSec: 20, nextWaveDay: 4 };
    uWorld.resolveCrossroads(0, uRoster, null, true);
    assert.strictEqual(uSim.Meta.isGuestDiscovered(testGuest.id), false, 'Auto-resolve must NOT unlock Codex guest');
    assert.strictEqual(uSim.Meta.getDiscoveredGuestCount(), 0, 'Count must stay 0 after auto-resolve');

    // 8c: Explicit player Admit unlocks guest, fires toast (X/50), marks seenSpecialGuests, reveals full card while 49 stay locked
    const toasts = [];
    const prevOnDiscover = uSim.Meta.onDiscover;
    uSim.Meta.onDiscover = (entry) => {
      toasts.push(entry);
      if (prevOnDiscover) prevOnDiscover(entry);
    };
    uWorld.seenSpecialGuests = Object.create(null);
    uWorld.day = 5;
    uWorld.crossroads = { active: true, eventId: 3, entryX: 60, entryY: 50, bands: [gBand], remainingSec: 20, totalSec: 20, nextWaveDay: 4 };
    uWorld.resolveCrossroads(0, uRoster, null, false);
    assert.strictEqual(uWorld.seenSpecialGuests[testGuest.id], true, 'Admitted guest must be stamped in seenSpecialGuests');
    assert.strictEqual(uSim.Meta.isGuestDiscovered(testGuest.id), false, 'v3.5.1: Must NOT unlock immediately on Day 0 of admission');
    uWorld.day = 7;
    assert.strictEqual(uWorld.checkSettledSpecialGuestCodexUnlocks(uRoster, null), 0, 'Only 2 days lived — must stay locked');
    uWorld.day = 8;
    assert.strictEqual(uWorld.checkSettledSpecialGuestCodexUnlocks(uRoster, null), 1, 'After 3 full days lived — must unlock');
    assert.strictEqual(uSim.Meta.isGuestDiscovered(testGuest.id), true, 'Player Admit + 3d lived MUST unlock guest in Codex');
    assert.strictEqual(uSim.Meta.getDiscoveredGuestCount(), 1, 'Discovered count must increment to 1');
    assert.ok(toasts.some(t => t.isSpecialGuestToast && t.title.includes(testGuest.name) && t.badge === '1/50'),
      'Unlock must fire Codex achievement toast with guest name and 1/50');
    assert.ok(elMap['codex-toast'].innerHTML.includes('CODEX UNLOCKED:') && elMap['codex-toast'].innerHTML.includes('1/50'),
      'Toast DOM must show CODEX UNLOCKED: ... (1/50)');

    const oneHtml = ui.buildSpecialGuestsCodexHtml();
    assert.ok(oneHtml.includes('Discovered: <b>1 / 50</b>'), 'Codex header must update to 1 / 50');
    assert.strictEqual((oneHtml.match(/is-guest-unlocked/g) || []).length, 1, 'Exactly 1 card must be unlocked');
    assert.strictEqual((oneHtml.match(/is-guest-locked/g) || []).length, 49, 'Exactly 49 cards must stay locked');
    assert.ok(oneHtml.includes(testGuest.name), 'Unlocked card must reveal Name');
    assert.ok(oneHtml.includes(testGuest.signatureAbility.name), 'Unlocked card must reveal Signature Ability name');
    assert.ok(oneHtml.includes(testGuest.signatureAbility.desc), 'Unlocked card must reveal Signature Ability desc');
    assert.ok(oneHtml.includes(testGuest.gateBlurb), 'Unlocked card must reveal Gate Blurb');
    for (let i = 1; i < uSim.SPECIAL_GUESTS.length; i++) {
      const other = uSim.SPECIAL_GUESTS[i];
      assert.strictEqual(oneHtml.includes(other.name), false, `Undiscovered guest #${i + 1} leaked name: ${other.name}`);
      assert.strictEqual(oneHtml.includes(other.signatureAbility.name), false, `Undiscovered guest #${i + 1} leaked ability: ${other.signatureAbility.name}`);
    }

    // 8d: Persistence across reload + clean Reset Codex
    assert.ok(guestStore.getItem(uSim.Meta.DISCOVERED_GUESTS_KEY), 'discoveredGuests must be persisted to localStorage');
    uSim.Meta.load();
    assert.strictEqual(uSim.Meta.isGuestDiscovered(testGuest.id), true, 'Unlocked guest must persist across Sim.Meta.load()');
    assert.strictEqual(uSim.Meta.getDiscoveredGuestCount(), 1, 'Count must persist across reload');
    // Reset Codex clears discoveredGuests cleanly back to 0 / 50
    uSim.Meta.reset();
    assert.strictEqual(uSim.Meta.getDiscoveredGuestCount(), 0, 'Reset Codex must clear discoveredGuests to 0');
    assert.strictEqual(uSim.Meta.isGuestDiscovered(testGuest.id), false, 'Reset Codex must re-lock guest');
    assert.strictEqual(uiCtx.Sim.Meta.getTotalCount(), 39, 'Base archetype count must remain 39');

    console.log('[PASS] Check 8: 50-Guest Blind Codex tracker (0/50 zero-spoiler, Admit-only unlock, turn-away eligible, toast, persistence & reset)');
  }

  // Check 9: Day 61 log fixes (emitLog TDZ in applyCivicDisgraceIfEligible, curing-fire vs berry-stash, frontier-protruding annex cancel)
  {
    const world = new Sim.World();
    const cx = 60, cy = 50;
    clearArea(world, T, cx - 10, cy - 10, cx + 10, cy + 10, true);
    world.tickCount = 5000;
    world.day = 15;

    // 9a: 2nd Stocks stint disgrace on civic-calling villager must NOT throw ReferenceError on emitLog
    const culprit = new Sim.NPC(1, 'Faelan', cx, cy, { ageDays: 30, calling: 'Watchman' });
    culprit._world = world;
    culprit.pilloryCount = 2;
    let sectorLostLogCalled = false;
    world.onSectorManagerLost = (_id, _npcs, logFn) => {
      assert.strictEqual(typeof logFn, 'function', 'onSectorManagerLost must receive initialized emitLog function');
      sectorLostLogCalled = true;
    };
    const logs = [];
    const disgraced = world.applyCivicDisgraceIfEligible(culprit, [culprit], (m) => logs.push(m));
    assert.strictEqual(disgraced, true, 'applyCivicDisgraceIfEligible should disgrace 2nd-stint civic officer');
    assert.strictEqual(sectorLostLogCalled, true, 'onSectorManagerLost should run cleanly without TDZ error');
    assert.strictEqual(culprit.calling, 'Villager', 'Disgraced officer must revert to Villager');
    assert.ok(logs.some(m => m.includes('DISGRACED!')), 'Disgrace log must be emitted');

    // 9b: handleStorageAndPreservation must skip berry stashing while committed to curing_fire_build
    const prov = new Sim.NPC(2, 'Josh', cx, cy, { ageDays: 28, calling: 'Provisioner' });
    prov._world = world;
    prov.inventory.berries = 5;
    prov._actLockDomain = 'curing_wood';
    prov._actLockUntil = world.tickCount + 60;
    prov.hunger = 80; prov.warmth = 80;
    world.setTile(cx + 1, cy, T.CAMPFIRE);
    world.grid[cy][cx + 1].fuel = 100;
    world.setTile(cx + 2, cy, T.WOOD_CRATE);
    world.grid[cy][cx + 2].storage = { berries: 0, rations: 0, wood: 0, stone: 0, smokedMeat: 0, smokedFish: 0, grain: 0, rawMeat: 0, rawFish: 0, rawHide: 0, curedLeather: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, herbs: 0, ownerId: 0 };
    prov.handleStorageAndPreservation(world, [prov], null);
    assert.notStrictEqual(prov.action, 'Stashing berries in camp', 'Must NOT stash berries in camp while building curing fire');

    // 9c: workOnHomeProject cancels frontier_locked protruding blueprint immediately
    const mason = new Sim.NPC(3, 'Bertram', cx, cy, { ageDays: 32, calling: 'Mason' });
    mason._world = world;
    mason.inventory.stone = 5;
    const lockX = cx + 8, lockY = cy;
    world.grid[lockY][lockX].frontierLocked = true;
    mason.homeProject = {
      x0: lockX, y0: lockY, w: 3, h: 3, useStone: true, isAnnex: true, styleName: 'Stone Bedroom Wing',
      doorX: lockX + 1, doorY: lockY, stagedStone: 0, stagedWood: 0, jobId: 0
    };
    mason.moveAdjacentTo = () => false;
    mason.workOnHomeProject(world, [mason], null);
    assert.strictEqual(mason.homeProject, null, 'workOnHomeProject must cancel a blueprint stuck on frontier_locked tile');

    console.log('[PASS] Check 9: Day 61 fixes verified (emitLog TDZ, curing-fire berry stash guard & frontier annex cancel)');
  }

  // Check 10: Special Guest Admit spawn fix (Bill Bobber bypasses maxPopHard, walkable spiral fallback, Main Cast, gold ★ badge & click-to-center)
  {
    const makeDomNode = (tag = 'div') => {
      const node = {
        tagName: tag.toUpperCase(),
        innerHTML: '',
        textContent: '',
        title: '',
        className: '',
        value: '',
        checked: false,
        disabled: false,
        scrollTop: 0,
        style: {},
        dataset: {},
        children: [],
        parentNode: null,
        parentElement: null,
        _listeners: Object.create(null),
        classList: {
          _s: new Set(),
          add(c) { this._s.add(c); },
          remove(c) { this._s.delete(c); },
          toggle(c, f) { if (f === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
          contains(c) { return this._s.has(c); }
        },
        setAttribute() {},
        getAttribute() { return null; },
        appendChild(child) {
          if (child.parentNode && child.parentNode.removeChild) child.parentNode.removeChild(child);
          child.parentNode = node;
          child.parentElement = node;
          node.children.push(child);
          return child;
        },
        insertBefore(child, ref) {
          if (child.parentNode && child.parentNode.removeChild) child.parentNode.removeChild(child);
          child.parentNode = node;
          child.parentElement = node;
          const idx = ref ? node.children.indexOf(ref) : -1;
          if (idx >= 0) node.children.splice(idx, 0, child);
          else node.children.push(child);
          return child;
        },
        removeChild(child) {
          const idx = node.children.indexOf(child);
          if (idx >= 0) node.children.splice(idx, 1);
          child.parentNode = null;
          child.parentElement = null;
          return child;
        },
        addEventListener(type, fn) {
          if (!node._listeners[type]) node._listeners[type] = [];
          node._listeners[type].push(fn);
        },
        dispatchClick(target) {
          const fns = node._listeners.click || [];
          for (let i = 0; i < fns.length; i++) fns[i]({ target });
        },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        closest() { return null; }
      };
      return node;
    };

    const elMap = Object.create(null);
    elMap['roster-list'] = makeDomNode('div');
    elMap['roster'] = makeDomNode('div');
    elMap['roster-count'] = makeDomNode('span');
    elMap['roster-pin-summary'] = makeDomNode('span');
    elMap['tab-roster'] = makeDomNode('div');
    elMap['tab-inspector'] = makeDomNode('div');
    elMap['inspector'] = makeDomNode('div');
    const mockDoc = {
      body: makeDomNode('body'),
      documentElement: makeDomNode('html'),
      getElementById: (id) => (elMap[id] || (elMap[id] = makeDomNode('div'))),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: (tag) => makeDomNode(tag),
      addEventListener() {}
    };
    const { Sim: uSim } = createSimContext(3502, {
      headless: false,
      localStorage: makeMemoryStorage(),
      document: mockDoc,
      exclude: [/^src\/(audio|renderer.*|main)\.js$/]
    });
    const uT = uSim.CONFIG.TILES;
    const world = new uSim.World();
    const cx = 60, cy = 50;
    clearArea(world, uT, cx - 8, cy - 8, cx + 8, cy + 8, true);

    // Pre-fill roster beyond maxPopHard (MAX_POP=60 => maxPopHard=100)
    const roster = [];
    for (let i = 1; i <= 105; i++) {
      const dummy = new uSim.NPC(i, `Hist_${i}`, cx + 1, cy + 1, { ageDays: 40 });
      dummy.alive = i <= 10; // 10 living, 95 dead — historical roster length is 105 >= 100
      dummy._world = world;
      dummy._npcs = roster;
      roster.push(dummy);
    }
    world.npcs = roster;
    world._npcsRef = roster;

    // Make exact Valley Gate entry tile unwalkable water
    world.setTile(cx, cy, uT.WATER);

    const billBand = world.createSpecialGuestBand('bill_bobber', roster);
    assert.ok(billBand && billBand.isSpecialGuestBand, 'Bill Bobber Crossroads band must build');
    world.crossroads = {
      active: true,
      eventId: 99,
      entryX: cx,
      entryY: cy,
      bands: [billBand],
      remainingSec: 20,
      totalSec: 20,
      nextWaveDay: 4
    };

    const ok = world.resolveCrossroads(0, null, null, false);
    assert.strictEqual(ok, true, 'resolveCrossroads must succeed for Bill Bobber');
    const bill = world.npcs.find((n) => n && n.specialGuestId === 'bill_bobber');
    assert.ok(bill, 'Bill Bobber MUST be spawned into world.npcs even when roster.length (105) >= maxPopHard (100)');
    assert.strictEqual(bill.alive, true, 'Bill Bobber must be alive');
    assert.strictEqual(bill.isCommonfolk, false, 'Bill Bobber must have isCommonfolk === false');
    assert.strictEqual(bill.isSpecialGuest, true, 'Bill Bobber must have isSpecialGuest === true');
    assert.strictEqual(bill.x === cx && bill.y === cy, false, 'Bill Bobber must NOT spawn on the water entry tile');
    assert.notStrictEqual(world.grid[bill.y][bill.x].type, uT.WATER, 'Bill Bobber spawn tile must not be water');
    assert.strictEqual(world.grid[bill.y][bill.x].type.walkable, true, 'Bill Bobber spawn tile type must be walkable');
    assert.strictEqual(world.isTileWalkable(world.grid[bill.y][bill.x]), true, 'world.isTileWalkable must be true for Bill Bobber spawn tile');
    assert.ok(Math.max(Math.abs(bill.x - cx), Math.abs(bill.y - cy)) <= 6, 'Bill Bobber must spawn within 6 tiles of entry');

    // Verify Roster gold ★ badge and click-to-center + Inspector open
    let focusedCoords = null;
    const uApp = {
      Sim: uSim,
      cfg: uSim.CONFIG,
      world,
      npcs: roster,
      logEl: elMap['log'],
      inspectorEl: elMap['inspector'],
      rosterEl: elMap['roster'],
      rosterListEl: elMap['roster-list'],
      rosterCountEl: elMap['roster-count'],
      rosterSearchEl: elMap['roster-search'],
      rosterPinSummaryEl: elMap['roster-pin-summary'],
      statsEl: elMap['stats'],
      tileTooltipEl: elMap['tile-tooltip'],
      activeTab: 'roster',
      rosterFilterMode: 'all',
      rosterSearchQuery: '',
      rosterClanFilter: 0,
      rosterRowCache: Object.create(null),
      commonfolkRowCache: Object.create(null),
      selection: null,
      selectedNpc: null,
      selectedNpcId: 0,
      selectedEstate: null,
      selectedProp: null,
      selectedPos: null,
      PIN_PALETTE: ['#ef4444'],
      _suspectScratch: [],
      CHRONICLE_FILTER_KEY: 'cf',
      chronicleFilters: { crime: true, drama: true, life: true, season: true, build: true, blockers: false },
      setSelection(sel) {
        uApp.selection = sel;
        uApp.selectedNpcId = (sel && sel.type === 'npc') ? sel.id : 0;
        uApp.selectedNpc = (sel && sel.type === 'npc') ? sel.npc : null;
      },
      clearSelection() {
        uApp.selection = null;
        uApp.selectedNpcId = 0;
        uApp.selectedNpc = null;
      },
      focusCameraOnTile(gx, gy) {
        focusedCoords = [gx, gy];
      },
      spawnDeathMarker() {},
      spawnChroniclePing() {}
    };
    const ui = uSim.initUI(uApp);
    ui.renderRoster();
    const billRec = uApp.rosterRowCache[bill.id];
    assert.ok(billRec, 'Bill Bobber must have a cached Main Cast roster row');
    assert.ok(billRec.badgeWrap.innerHTML.includes('r-badge-guest') && billRec.badgeWrap.innerHTML.includes('\u2605'),
      'Bill Bobber roster row must render the gold ★ badge');
    elMap['roster-list'].dispatchClick(billRec.nameSpan);
    assert.strictEqual(uApp.selectedNpcId, bill.id, 'Clicking Bill Bobber in Roster must select him and open Inspector');
    assert.deepStrictEqual(focusedCoords, [bill.rx + 0.5, bill.ry + 0.5], 'Clicking Bill Bobber in Roster must center camera on him');

    console.log('[PASS] Check 10: Bill Bobber Admit fix (bypasses maxPopHard, walkable fallback, Main Cast, gold ★ badge & click-to-center)');
  }

  // Check 11: Infinite food-mugging loop fix (smokedFish transfer, immediate eat, 200t cooldown & safe berries guard)
  {
    const world = new Sim.World();
    const cx = 60, cy = 50;
    clearArea(world, T, cx - 10, cy - 10, cx + 10, cy + 10, true);
    world.tickCount = 2000;
    world.day = 28;

    // 11a: Mugging victim carrying ONLY smokedFish
    const mugger = new Sim.NPC(1, 'Fenn', cx, cy, { ageDays: 26 });
    const victim = new Sim.NPC(2, 'Darian', cx + 1, cy, { ageDays: 26 });
    mugger._world = world;
    victim._world = world;
    mugger.hunger = 10;
    mugger.inventory.berries = 0; mugger.inventory.rations = 0; mugger.inventory.grain = 0; mugger.inventory.smokedMeat = 0; mugger.inventory.smokedFish = 0;
    victim.inventory.berries = 0; victim.inventory.rations = 0; victim.inventory.grain = 0; victim.inventory.smokedMeat = 0; victim.inventory.smokedFish = 3;
    mugger.trust = { 2: -0.2 };
    mugger.getCombatPower = () => 20;
    victim.getCombatPower = () => 10;
    const logs = [];
    const emit = (m) => logs.push(m);
    const mRoster = [mugger, victim];
    world._npcsRef = mRoster;
    world.npcs = mRoster;

    assert.strictEqual(mugger.tryDesperationCrime(world, mRoster, emit), true, 'First desperation mugging must succeed');
    assert.strictEqual(victim.inventory.smokedFish, 2, 'Victim smokedFish must decrement from 3 to 2');
    assert.ok(mugger.hunger >= 46, `Mugger must immediately eat stolen smokedFish (+36 hunger), got ${mugger.hunger}`);
    assert.ok((mugger._desperationRaidCooldownUntil || 0) >= world.tickCount + (Sim.CONFIG.RAID_COOLDOWN_TICKS || 200),
      'Mugging must set _desperationRaidCooldownUntil');

    // Advancing 5 ticks and forcing hunger back to 10 must stay blocked by cooldown
    world.tickCount += 5;
    mugger.hunger = 10;
    assert.strictEqual(mugger.tryDesperationCrime(world, mRoster, emit), false, 'Repeat mugging 5 ticks later must be blocked by cooldown');
    assert.strictEqual(victim.inventory.smokedFish, 2, 'Victim smokedFish must not change while mugger is on cooldown');

    // 11b: Larder raid on rival crate containing ONLY smokedFish (berries must stay 0, never negative!)
    const raider = new Sim.NPC(3, 'Lorn', cx - 4, cy, { ageDays: 28 });
    raider._world = world;
    raider.hunger = 10;
    world.setTile(cx - 3, cy, T.WOOD_CRATE);
    const st = { berries: 0, rations: 0, wood: 0, stone: 0, smokedMeat: 0, smokedFish: 2, grain: 0, rawMeat: 0, rawFish: 0, rawHide: 0, curedLeather: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, herbs: 0, ownerId: 2 };
    world.grid[cy][cx - 3].storage = st;
    raider.isFriendlyStorage = () => false;
    assert.strictEqual(raider.tryDesperationCrime(world, [raider, victim], emit), true, 'Desperation raid on smokedFish crate must succeed');
    assert.strictEqual(st.smokedFish, 0, 'Crate smokedFish must decrement cleanly from 2 to 0');
    assert.strictEqual(st.berries, 0, 'Crate berries must stay 0 and never go negative');
    assert.ok(raider.hunger >= 82, `Raider must eat both smokedFish (+72 hunger), got ${raider.hunger}`);

    console.log('[PASS] Check 11: Food mugging & larder raid smokedFish transfer, immediate eat, cooldown & safe berries guard');
  }

  console.log('ALL v3.5.0 SPECIAL GUESTS, PETS, DARK SMITE & CODEX CHECKS PASSED');
}

main();
