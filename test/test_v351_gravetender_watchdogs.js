'use strict';

const assert = require('assert');
const { createSimContext, verifyAllScriptsParse } = require('./load_sim');

function makeTestWorld(seed) {
  const { Sim } = createSimContext(seed, { exclude: ['src/main.js'] });
  const created = Sim.createSeededValley({ seed, mapArchetype: 'classic_valley' });
  const world = created.world;
  const npcs = created.npcs;
  if (world.unlockedTileGrid) world.unlockedTileGrid.fill(1);
  world.isTileUnlocked = () => true;
  world._npcsRef = npcs;
  return { Sim, world, npcs };
}

function makeGravetender(Sim, world, npcs, opts = {}) {
  const gt = npcs[0];
  gt.alive = true;
  gt.isOffMap = false;
  gt.isExiled = false;
  gt.isImprisoned = false;
  gt.isCommonfolk = false;
  gt.calling = 'Gravetender';
  gt.ageDays = opts.ageDays !== undefined ? opts.ageDays : 30;
  gt.hunger = 95;
  gt.energy = 95;
  gt.hp = 100;
  gt.warmth = opts.warmth !== undefined ? opts.warmth : 90;
  gt.homeRoomId = opts.homeRoomId !== undefined ? opts.homeRoomId : 0;
  gt.warmingUpIndoors = false;
  gt._warmingUp = false;
  gt._warmFailTicks = 0;
  gt.carryingCorpse = null;
  gt.carryingCorpseId = 0;
  gt.burialTaskLock = null;
  gt.combatTargetId = 0;
  gt.tool = opts.tool !== undefined ? opts.tool : 'stone_axe';
  gt.traits = Array.isArray(opts.traits) ? opts.traits.slice() : [];
  gt.traitSet = Object.create(null);
  for (let i = 0; i < gt.traits.length; i++) gt.traitSet[gt.traits[i]] = true;
  gt._world = world;
  gt.inventory = Object.assign(gt.inventory || {}, {
    wood: opts.wood !== undefined ? opts.wood : 0,
    stone: opts.stone !== undefined ? opts.stone : 0,
    berries: 2,
    rations: 2
  });
  return gt;
}

function run() {
  verifyAllScriptsParse();

  // TEST 1: Warmth Hysteresis — No Freeze-Bounce Loop (stays warming until >= 84 when carrying corpse in Snow)
  {
    const { Sim, world, npcs } = makeTestWorld(101);
    const T = Sim.CONFIG.TILES;
    const gt = makeGravetender(Sim, world, npcs, { warmth: 24, wood: 2 });
    world.weather = 'Snow';
    world.season = 'Winter';
    world.ambientTemp = -15;
    world.hour = 10;

    // Place a lit hearth & clear floor tile near GT
    const hx = Math.max(10, Math.min(world.w - 10, gt.x));
    const hy = Math.max(10, Math.min(world.h - 10, gt.y));
    world.setTile(hx + 1, hy, T.HEARTH);
    world.grid[hy][hx + 1].fuel = 200;
    world.grid[hy][hx + 1].temp = 240;
    world.grid[hy][hx + 1].isIndoors = true;
    world.grid[hy][hx + 1].roomId = 777;
    world.setTile(hx, hy, T.WOOD_FLOOR);
    world.grid[hy][hx].isIndoors = true;
    world.grid[hy][hx].roomId = 777;
    world.grid[hy][hx].temp = 24;
    if (world.roomGrid) {
      world.roomGrid[hy * world.w + hx] = 777;
      world.roomGrid[hy * world.w + (hx + 1)] = 777;
    }
    gt.x = hx;
    gt.y = hy;
    gt.homeRoomId = 0;

    const cc = {
      caseId: 901,
      victimId: 99,
      victimName: 'Frozen Test Victim',
      mode: 'to_burial',
      _spot: { x: Math.min(world.w - 5, hx + 25), y: hy },
      _spotMode: 'hallowed'
    };
    gt.setCarryingCorpse(cc, world);
    assert.strictEqual(gt.getWarmupExitTarget(world), 84, 'Corpse-carry/Snow warmup exit target should be 84');

    // Step through rising warmth values 24 -> 37 -> 50 -> 65 -> 75 -> 83 -> 85
    const testWarmths = [24, 37, 45, 55, 65, 75, 83];
    for (let i = 0; i < testWarmths.length; i++) {
      gt.warmth = testWarmths[i];
      gt.step(world, npcs, () => {});
      assert.strictEqual(
        gt.warmingUpIndoors,
        true,
        `GT must stay warmingUpIndoors at warmth=${testWarmths[i]} (< 84) instead of bouncing outside!`
      );
      assert.ok(
        gt.x === hx && gt.y === hy,
        `GT prematurely left warm tile at warmth=${testWarmths[i]} (moved to ${gt.x},${gt.y})`
      );
    }

    // Transient warmth-failure guard: extinguishing hearth for 3 ticks must NOT drop warmingUpIndoors
    gt.warmth = 50;
    gt.inventory.wood = 0;
    gt._warmingTarget = null;
    gt._warmFailTicks = 0;
    const origHandleWarmth = gt.handleWarmthNeed;
    gt.handleWarmthNeed = () => false;
    for (let t = 0; t < 3; t++) {
      gt.step(world, npcs, () => {});
      assert.strictEqual(gt.warmingUpIndoors, true, 'Transient 3-tick handleWarmthNeed miss must NOT drop warmingUpIndoors');
    }
    gt.handleWarmthNeed = origHandleWarmth;

    // Once warmth reaches >= 84, warmingUpIndoors clears cleanly and custody resumes
    gt.warmth = 85;
    gt.step(world, npcs, () => {});
    assert.strictEqual(gt.warmingUpIndoors, false, 'warmingUpIndoors must clear once warmth >= 84');
    assert.strictEqual(cc._warmRetreatCount >= 1, true, 'Corpse _warmRetreatCount must increment on cold retreat');
    console.log('[PASS] Test 1: Warmth hysteresis holds to 84 in Snow/corpse-carry with transient-fail guard');
  }

  // TEST 2: Corpse-Carry Duration & Distance-Loop Watchdog (no 30-day carrying!)
  {
    const { Sim, world, npcs } = makeTestWorld(202);
    const T = Sim.CONFIG.TILES;
    const gt = makeGravetender(Sim, world, npcs, { warmth: 90 });
    world.tickCount = 2000;
    const victimName = 'Stalled Victim';
    const cs = {
      id: 501,
      victimId: 88,
      victimName,
      x: gt.x,
      y: gt.y,
      bodyRemoved: true,
      carrierId: gt.id,
      custodyStage: 'in_transit',
      isNaturalCorpse: true
    };
    world.crimeScenes.push(cs);

    // Sub-case A: carryAge >= 1050 triggers hard emergency burial
    const cc = {
      caseId: 501,
      victimId: 88,
      victimName,
      mode: 'to_burial',
      carriedSinceTick: world.tickCount - 1100,
      _spot: { x: 2, y: 2 },
      _spotMode: 'hallowed'
    };
    gt.setCarryingCorpse(cc, world);
    assert.strictEqual(gt.stepGravetenderCustodyLoop(world, npcs, () => {}), true);
    assert.strictEqual(gt.carryingCorpse, null, 'Corpse must be cleared after emergency burial');
    assert.strictEqual(gt.carryingCorpseId, 0, 'carryingCorpseId must be 0 after emergency burial');
    assert.strictEqual(Boolean(world.honoredNames[victimName]), true, 'Victim must be marked honored');
    assert.strictEqual(cs.custodyStage, 'buried', 'Crime scene custodyStage must be buried');

    // Sub-case B: >= 2 warm retreats triggers _avoidDistantCemetery and drops distant spot
    const cc2 = {
      caseId: 502,
      victimId: 89,
      victimName: 'Blizzard Loop Victim',
      mode: 'to_burial',
      carriedSinceTick: world.tickCount - 200,
      _warmRetreatCount: 2,
      _spot: { x: Math.min(world.w - 3, gt.x + 35), y: gt.y },
      _spotMode: 'hallowed'
    };
    gt.setCarryingCorpse(cc2, world);
    const res = gt.reconcileCarriedCorpseWatchdog(world, npcs, () => {});
    assert.strictEqual(res, 'ok');
    assert.strictEqual(cc2._avoidDistantCemetery, true, '2+ warm retreats must enable _avoidDistantCemetery');
    assert.strictEqual(cc2._spot, null, 'Distant cemetery spot (>16 tiles) must be cleared');

    // Sub-case C: to_morgue stall >= 360 ticks auto-completes field autopsy and switches to to_burial
    const cc3 = {
      caseId: 503,
      victimId: 90,
      victimName: 'Morgue Stall Victim',
      mode: 'to_morgue',
      isNaturalCorpse: true,
      carriedSinceTick: world.tickCount - 400
    };
    gt.setCarryingCorpse(cc3, world);
    gt.reconcileCarriedCorpseWatchdog(world, npcs, () => {});
    assert.strictEqual(cc3.mode, 'to_burial', 'Stalled to_morgue must escalate to to_burial');

    // Ensure emergency burial tile is a valid T.MEMORIAL
    let foundMem = false;
    for (let y = Math.max(0, gt.y - 12); y <= Math.min(world.h - 1, gt.y + 12); y++) {
      for (let x = Math.max(0, gt.x - 12); x <= Math.min(world.w - 1, gt.x + 12); x++) {
        if (world.grid[y][x].type === T.MEMORIAL && world.grid[y][x].memorialFor === victimName) foundMem = true;
      }
    }
    assert.strictEqual(foundMem, true, 'Emergency burial must place T.MEMORIAL cairn for victim');
    console.log('[PASS] Test 2: Corpse-carry timeout, blizzard-loop escalation & to_morgue stall watchdog');
  }

  // TEST 3: Ghost / Already-Buried, Orphaned in_transit & Elder Gravetender Custody
  {
    const { Sim, world, npcs } = makeTestWorld(303);
    const gt = makeGravetender(Sim, world, npcs, { ageDays: 72, warmth: 90 });

    // Already-buried ghost carryingCorpse clears immediately
    world.honoredNames['Already Buried'] = true;
    gt.setCarryingCorpse({ caseId: 601, victimId: 77, victimName: 'Already Buried', mode: 'to_burial' }, world);
    world.evaluateGravetenderWatchdog(npcs, () => {});
    assert.strictEqual(gt.carryingCorpse, null, 'Already-buried ghost corpse must be cleared');

    // Orphaned in_transit crime scene resets cleanly to awaiting_pickup
    const orphanCs = {
      id: 602,
      victimId: 78,
      victimName: 'Orphaned Transit Victim',
      x: gt.x,
      y: gt.y,
      bodyRemoved: true,
      carrierId: 999,
      custodyStage: 'in_transit'
    };
    world.crimeScenes.push(orphanCs);
    world.evaluateGravetenderWatchdog(npcs, () => {});
    assert.strictEqual(orphanCs.custodyStage, 'awaiting_pickup', 'Orphaned in_transit scene must reset to awaiting_pickup');
    assert.strictEqual(orphanCs.carrierId, 0, 'Orphaned carrierId must reset to 0');
    assert.strictEqual(orphanCs.bodyRemoved, false, 'Orphaned bodyRemoved must reset to false');

    // Elder Gravetender holding a corpse is NOT ignored by step()
    world.crimeScenes.length = 0;
    world.tickCount = 2000;
    world.hour = 12;
    gt.ageDays = 72;
    assert.strictEqual(gt.getStage(), 'Elder', 'Test Gravetender must be Elder stage');
    gt.setCarryingCorpse({
      caseId: 603,
      victimId: 79,
      victimName: 'Elder Duty Victim',
      mode: 'to_burial',
      carriedSinceTick: world.tickCount - 1100
    }, world);
    gt.step(world, npcs, () => {});
    assert.strictEqual(gt.carryingCorpse, null, 'Elder Gravetender must complete carried corpse custody/burial');
    console.log('[PASS] Test 3: Ghost clear, orphaned in_transit reconciliation & Elder Gravetender custody');
  }

  // TEST 4: Guaranteed Morgue Slab Routine Watchdog (homeless, pacifist/no-tool, destroyed & dead-owner reassignment)
  {
    const { Sim, world, npcs } = makeTestWorld(101);
    const T = Sim.CONFIG.TILES;
    // Remove any pre-existing slabs
    if (world._morgueSlabs) world._morgueSlabs.length = 0;

    const gt = makeGravetender(Sim, world, npcs, {
      homeRoomId: 0,
      tool: 'none',
      traits: ['pacifist'],
      stone: 2,
      wood: 1
    });
    gt._morgueSlabRetryUntil = world.tickCount + 9999; // stale backoff must be cleared by watchdog!
    gt._morgueSlabWatchdogPingUntil = 0;

    world.evaluateGravetenderWatchdog(npcs, () => {});
    assert.strictEqual(world._morgueSlabNeeded, true, 'Watchdog must flag _morgueSlabNeeded when slab missing');
    assert.strictEqual(gt._morgueSlabRetryUntil, 0, 'Watchdog must clear stale _morgueSlabRetryUntil backoff');

    // Homeless pacifist Gravetender finds Tier 2/3 placement site and builds slab
    const site = gt.findMorgueSlabPlacementSite(world, npcs);
    assert.ok(site && world.inBounds(site.x, site.y), 'Homeless Gravetender must find valid Tier 2/3 slab site');
    gt.x = site.x;
    gt.y = site.y;
    const built = gt.tryCraftMorgueSlab(world, npcs, () => {});
    assert.strictEqual(built, true, 'Homeless pacifist Gravetender must craft Morgue Slab');
    const slab = world.findAnyIntactMorgueSlab();
    assert.ok(slab && slab.tile && slab.tile.type === T.MORGUE_SLAB, 'findAnyIntactMorgueSlab must recognize crafted slab');
    assert.strictEqual(slab.tile.morgueOwnerId, gt.id, 'Slab must be owned by Gravetender');
    assert.strictEqual(world._morgueSlabNeeded, false, '_morgueSlabNeeded must clear once slab built');

    // Dead-owner reassignment
    slab.tile.morgueOwnerId = 9999;
    slab.tile.morgueOwnerName = 'Former Undertaker';
    world.evaluateGravetenderWatchdog(npcs, () => {});
    assert.strictEqual(slab.tile.morgueOwnerId, gt.id, 'Watchdog must reassign unowned/dead-owner slab to living Gravetender');

    // Destroy slab & verify watchdog re-flags it
    world.setTile(slab.x, slab.y, T.GRASS);
    world.evaluateGravetenderWatchdog(npcs, () => {});
    assert.strictEqual(world.findAnyIntactMorgueSlab(), null, 'Destroyed slab must no longer be intact');
    assert.strictEqual(world._morgueSlabNeeded, true, 'Watchdog must re-flag _morgueSlabNeeded after destruction');

    // Verify no-tool pacifist Gravetender can still harvest stone without softlocking
    const gt2Site = gt.findMorgueSlabPlacementSite(world, npcs);
    assert.ok(gt2Site, 'Replacement slab site must be found');
    gt._morgueCraftPool = { stone: 0, wood: 0 };
    gt.inventory.stone = 0;
    gt.inventory.wood = 1;
    // Place a stone node nearby to ensure seekAndHarvest succeeds
    world.setTile(gt.x + 1, gt.y, T.STONE_NODE);
    const gathering = gt.tryCraftMorgueSlab(world, npcs, () => {});
    assert.strictEqual(gathering, true, 'Pacifist tool=none Gravetender must still attempt gathering stone instead of softlocking');
    console.log('[PASS] Test 4: Guaranteed Morgue Slab watchdog (homeless, pacifist, reassignment & rebuild)');
  }

  // TEST 5: Stalled Morgue Slab Body Watchdog (autopsying -> released_for_burial -> auto-interred)
  {
    const { Sim, world, npcs } = makeTestWorld(202);
    const T = Sim.CONFIG.TILES;
    const gt = makeGravetender(Sim, world, npcs);
    const sx = Math.max(8, Math.min(world.w - 8, gt.x + 2));
    const sy = Math.max(8, Math.min(world.h - 8, gt.y));
    world.setTile(sx, sy, T.MORGUE_SLAB);
    const st = world.grid[sy][sx];
    st.isCivicOutdoorSlab = true;
    st.morgueOwnerId = gt.id;
    st.morgueOwnerName = gt.name;
    world.tickCount = 3000;
    st.morgueBody = {
      caseId: 701,
      victimId: 66,
      victimName: 'Slab Stall Victim',
      stage: 'autopsying',
      placedTick: world.tickCount - 750
    };
    const cs = { id: 701, victimId: 66, victimName: 'Slab Stall Victim', x: sx, y: sy, custodyStage: 'autopsying', bodyRemoved: true };
    world.crimeScenes.push(cs);

    world.evaluateGravetenderWatchdog(npcs, () => {});
    assert.strictEqual(st.morgueBody.stage, 'released_for_burial', 'Stalled autopsy (>=700t) must auto-release for burial');
    assert.strictEqual(cs.custodyStage, 'released_for_burial', 'Crime scene must sync to released_for_burial');

    st.morgueBody.placedTick = world.tickCount - 1450;
    world.evaluateGravetenderWatchdog(npcs, () => {});
    assert.strictEqual(st.morgueBody, null, 'Stalled released_for_burial body (>=1400t) must auto-inter and free slab');
    assert.strictEqual(Boolean(world.honoredNames['Slab Stall Victim']), true, 'Auto-interred victim must be honored');
    assert.strictEqual(cs.custodyStage, 'buried', 'Auto-interred crime scene must be buried');
    console.log('[PASS] Test 5: Stalled Morgue Slab body auto-releases and auto-inters');
  }

  // TEST 6: Multi-seed 4,000-tick soak (zero 30-day corpse carries, zero ENGINE_ERR, zero GT LOOP_WARN)
  {
    for (const seed of [101, 202]) {
      const { Sim, world, npcs } = makeTestWorld(seed);
      let engineErr = 0;
      let maxCarryAge = 0;
      let gtLoopWarn = 0;
      const origRecord = Sim.Logger && Sim.Logger.record ? Sim.Logger.record.bind(Sim.Logger) : null;
      if (origRecord) {
        Sim.Logger.record = (type, msg, meta, w) => {
          if (type === 'ENGINE_ERR') engineErr++;
          if (type === 'LOOP_WARN' && msg && /gravetender|corpse|morgue|burial/i.test(msg)) gtLoopWarn++;
          return origRecord(type, msg, meta, w);
        };
      }
      for (let t = 0; t < 4000; t++) {
        world.step();
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          if (n && n.alive) {
            n.step(world, npcs, world.log);
            if (n.carryingCorpse && n.carryingCorpse.carriedSinceTick > 0) {
              const age = world.tickCount - n.carryingCorpse.carriedSinceTick;
              if (age > maxCarryAge) maxCarryAge = age;
            }
          }
        }
      }
      if (origRecord) Sim.Logger.record = origRecord;
      assert.strictEqual(engineErr, 0, `seed=${seed} must have 0 ENGINE_ERR, got ${engineErr}`);
      assert.strictEqual(gtLoopWarn, 0, `seed=${seed} must have 0 Gravetender LOOP_WARN, got ${gtLoopWarn}`);
      assert.ok(maxCarryAge < 1500, `seed=${seed} max corpse carry age must stay < 1500 ticks, got ${maxCarryAge}`);
      console.log(`[PASS] Test 6 (seed=${seed}): 4000 ticks ok (maxCarryAge=${maxCarryAge}, ENGINE_ERR=0, GT_LOOP_WARN=0)`);
    }
  }

  console.log('\nALL GRAVETENDER WATCHDOG TESTS PASSED (6/6).');
}

run();
