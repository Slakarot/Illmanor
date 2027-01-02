window.Sim = window.Sim || {};
// Sim.NPC prototype module: Cemetery/Cairn Burials, dieV120/stepCallingDutyV120 Wrappers, Morgue Slab & Undertaker Loop
(() => {
  const { DIRS_4, DIRS_8 } = Sim.NPCHelpers;

  Object.assign(Sim.NPC.prototype, {
  // --- v2.9.6b / v2.9.6e: Burial Target Commitment Lock, Cooldowns & Cemetery Gate Helpers ---

  isBurialTargetOnCooldown(world, key) {
    return Boolean(this._unreachBurialUntil && world && key && world.tickCount < (this._unreachBurialUntil[key] || 0));
  },

  cooldownBurialTarget(world, key, duration = 240) {
    if (!world || !key) return;
    if (!this._unreachBurialUntil) this._unreachBurialUntil = Object.create(null);
    this._unreachBurialUntil[key] = world.tickCount + (duration | 0);
  },

  setBurialTaskLock(world, type, targetId, durationTicks = 260, tx = -1, ty = -1) {
    if (!world) return null;
    const lock = this.burialTaskLock;
    const exp = world.tickCount + durationTicks;
    if (lock) {
      lock.type = type;
      lock.targetId = targetId || 0;
      lock.x = tx;
      lock.y = ty;
      lock.expiresTick = exp;
      return lock;
    }
    this.burialTaskLock = {
      type,
      targetId: targetId || 0,
      x: tx,
      y: ty,
      expiresTick: exp
    };
    return this.burialTaskLock;
  },

  clearBurialTaskLock(expectedType = '') {
    if (!this.burialTaskLock) return;
    if (!expectedType || this.burialTaskLock.type === expectedType) {
      this.burialTaskLock = null;
    }
  },

  getActiveBurialTaskLock(world, npcs = null) {
    const lock = this.burialTaskLock;
    if (!lock || !world) return null;
    // Critical survival or danger interrupts always release the burial lock cleanly
    if (this.hunger < 15 || this.warmth < 15 || this.hp < 25 ||
        this.combatTargetId > 0 || this.isImprisoned || this.isExiled || this.isCondemned) {
      this.burialTaskLock = null;
      return null;
    }
    if (world.tickCount >= lock.expiresTick) {
      const carryAge = (lock.type === 'corpse' && this.carryingCorpse && this.carryingCorpse.carriedSinceTick > 0)
        ? Math.max(0, world.tickCount - this.carryingCorpse.carriedSinceTick)
        : 0;
      if ((lock.type === 'corpse' && this.carryingCorpse && carryAge < 1050) ||
          (lock.type === 'reinter' && this._carryingReinter)) {
        lock.expiresTick = world.tickCount + 180;
      } else {
        this.burialTaskLock = null;
        return null;
      }
    }
    if (lock.type === 'corpse') {
      if (this.carryingCorpse || this.pendingMemorial) return lock;
      const unclaimedSlab = world.findUnclaimedOccupiedMorgueSlab ? world.findUnclaimedOccupiedMorgueSlab(this, npcs) : null;
      if (unclaimedSlab && unclaimedSlab.tile && unclaimedSlab.tile.morgueBody) return lock;
      const slab = world.findMorgueSlabForNpc ? world.findMorgueSlabForNpc(this) : null;
      if (slab && slab.tile && slab.tile.morgueBody) return lock;
      const scenes = world.crimeScenes;
      if (scenes && lock.targetId > 0) {
        for (let i = 0; i < scenes.length; i++) {
          const cs = scenes[i];
          if (!cs || cs.bodyRemoved || cs.hiddenByGuest || cs.custodyStage === 'buried') continue;
          if (world.honoredNames && world.honoredNames[cs.victimName]) continue;
          if (cs.id === lock.targetId || cs.victimId === lock.targetId) {
            return lock;
          }
        }
      }
      this.burialTaskLock = null;
      return null;
    }
    if (lock.type === 'reinter') {
      if (!(world.hasConsecratedCemetery && world.hasConsecratedCemetery())) {
        this.burialTaskLock = null;
        return null;
      }
      if (this._carryingReinter) return lock;
      if (!world.inBounds(lock.x, lock.y)) {
        this.burialTaskLock = null;
        return null;
      }
      const t = world.grid[lock.y][lock.x];
      const T = Sim.CONFIG.TILES;
      if (!t || t.type !== T.MEMORIAL || t.onFire || t.isConsecrated ||
          (world.isTileInCemeteryZone && world.isTileInCemeteryZone(lock.x, lock.y, false)) ||
          (world.findOpenCemeterySlot && !world.findOpenCemeterySlot())) {
        this.burialTaskLock = null;
        return null;
      }
      return lock;
    }
    this.burialTaskLock = null;
    return null;
  },

  hasFreshCorpseWorkForGravetender(world, npcs = null) {
    if (!world) return false;
    if (this.carryingCorpse || this.pendingMemorial) return true;
    const unclaimedSlab = world.findUnclaimedOccupiedMorgueSlab ? world.findUnclaimedOccupiedMorgueSlab(this, npcs) : null;
    if (unclaimedSlab && unclaimedSlab.tile && unclaimedSlab.tile.morgueBody &&
        !this.isBurialTargetOnCooldown(world, 'slab:' + (unclaimedSlab.y * world.w + unclaimedSlab.x))) {
      return true;
    }
    const slab = world.findMorgueSlabForNpc ? world.findMorgueSlabForNpc(this) : null;
    if (slab && slab.tile && slab.tile.morgueBody &&
        (!world.isTileUnlocked || world.isTileUnlocked(slab.x, slab.y)) &&
        !this.isBurialTargetOnCooldown(world, 'slab:' + (slab.y * world.w + slab.x))) {
      return true;
    }
    const scenes = world.crimeScenes;
    if (!scenes || scenes.length === 0) return false;
    for (let i = 0; i < scenes.length; i++) {
      const cs = scenes[i];
      if (!cs || cs.bodyRemoved || cs.hiddenByGuest || cs.carrierId > 0 || cs.custodyStage === 'buried') continue;
      if (world.isCorpseClaimedByOtherGravetender && world.isCorpseClaimedByOtherGravetender(cs, this.id, npcs)) continue;
      if (world.honoredNames && world.honoredNames[cs.victimName]) continue;
      if (!world.inBounds(cs.x, cs.y)) continue;
      if (world.isTileUnlocked && !world.isTileUnlocked(cs.x, cs.y)) continue;
      if (this.isBurialTargetOnCooldown(world, 'corpse:' + (cs.id || cs.victimId || 1))) continue;
      const noWatchInspector = (cs.custodyStage === 'reported' || cs.custodyStage === 'scene_secured') &&
        world.hasReachableInspectorForScene && !world.hasReachableInspectorForScene(cs.x, cs.y, npcs);
      const ready = cs.custodyStage === 'awaiting_pickup' || noWatchInspector || (cs.isNaturalCorpse && cs.discovered);
      if (!ready) continue;
      if (world.hasAnyRiverBridge && !world.hasAnyRiverBridge() &&
          world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, cs.x, cs.y)) {
        continue;
      }
      if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, cs.x, cs.y)) continue;
      return true;
    }
    return false;
  },

  getCorpseBurialActionLabel(victimName, mode, isBurying = false) {
    if (mode === 'hallowed') {
      return isBurying ? `Burying ${victimName} at the cemetery` : `Hauling ${victimName}'s remains to cemetery`;
    }
    if (mode === 'homestead') {
      return isBurying ? `Raising homestead grave for ${victimName}` : `Hauling ${victimName}'s remains to homestead grave`;
    }
    if (mode === 'pariah') {
      return isBurying ? `Raising pariah cairn for ${victimName}` : `Hauling ${victimName}'s remains to wild fringe`;
    }
    return isBurying ? `Raising burial cairn for ${victimName}` : `Hauling ${victimName}'s remains to burial cairn`;
  },

  // --- v1.2.0: HALLOWED CEMETERY RE-INTERMENT, HOMESTEAD GRAVES & PARIAH FRINGE CAIRNS ---

  prefersPrivateHomesteadGrave(world, pm, npcs) {
    if (!world || !pm) return 0;
    const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const targetEstId = pm.homeEstateId > 0 ? pm.homeEstateId : myEstId;
    if (targetEstId <= 0) return 0;

    const opposesRelocation = (m) => Boolean(
      m && m.alive && !m.isOffMap && !m.isExiled && m.getStage() !== 'Child' && m.hasTrait &&
      (m.hasTrait('recluse') || (m.hasTrait('loyal') && m.calling !== 'Hearth Priest' && !m.hasTrait('zealot')))
    );

    if (opposesRelocation(this)) return targetEstId;
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!opposesRelocation(o)) continue;
        const sameEst = o.homeRoomId > 0 && world.getEstateIdForRoom && world.getEstateIdForRoom(o.homeRoomId) === targetEstId;
        const isKin = world.isKinOfMemorial && world.isKinOfMemorial(o, pm, npcs);
        if (sameEst || isKin) return targetEstId;
      }
    }
    return 0;
  },

  stepMemorialBurialV120(world, npcs, log) {
    if (!world || !this.pendingMemorial || this.isOffMapOrOut(world) || this.isImprisoned || this.isCondemned) {
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const pm = this.pendingMemorial;
    if (!pm.name || (world.honoredNames && world.honoredNames[pm.name])) {
      this.pendingMemorial = null;
      return false;
    }
    if (world.canBystanderBuryCorpse && !world.canBystanderBuryCorpse(this, pm.name, npcs)) {
      const csCheck = world.getCorpseRecordByName ? world.getCorpseRecordByName(pm.name) : null;
      if (csCheck && (csCheck.custodyStage === 'in_transit' || csCheck.custodyStage === 'autopsying' || csCheck.custodyStage === 'buried')) {
        this.pendingMemorial = null;
      }
      return false;
    }

    pm.ticks = (pm.ticks || 0) + 1;
    if (pm.ticks > 560) {
      this.pendingMemorial = null;
      return false;
    }

    let deadNpc = (pm.deceasedId > 0 && npcs && npcs[pm.deceasedId - 1]) ? npcs[pm.deceasedId - 1] : null;
    if (!deadNpc && npcs) {
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i] && !npcs[i].alive && npcs[i].name === pm.name) {
          deadNpc = npcs[i];
          break;
        }
      }
    }

    const isPariah = Boolean(
      pm.isPariah || pm.wasCondemned || pm.isExiled ||
      (deadNpc && (deadNpc.wasCondemned || deadNpc.isExiled))
    );
    const homesteadEstId = !isPariah ? this.prefersPrivateHomesteadGrave(world, pm, npcs) : 0;

    let mode = '';
    let spot = null;

    if (isPariah) {
      mode = 'pariah';
      if (pm._spotMode === 'pariah' && pm._spot && world.inBounds(pm._spot.x, pm._spot.y)) {
        const st = world.grid[pm._spot.y][pm._spot.x];
        if (!st.isIndoors && !st.onFire && !world.isTileInCemeteryZone(pm._spot.x, pm._spot.y, true) &&
            (st.type === T.GRASS || st.type === T.DIRT || st.type === T.ASH)) {
          spot = pm._spot;
        }
      }
      if (!spot && world.findPariahFringeSpot) {
        spot = world.findPariahFringeSpot(this.x, this.y, npcs);
      }
    } else if (homesteadEstId > 0) {
      if (pm._spotMode === 'homestead' && pm._spot && world.inBounds(pm._spot.x, pm._spot.y)) {
        const st = world.grid[pm._spot.y][pm._spot.x];
        if (!st.isIndoors && !st.onFire && (st.type === T.GRASS || st.type === T.DIRT)) {
          spot = pm._spot;
          mode = 'homestead';
        }
      }
      if (!spot && world.findHomesteadGraveSpot) {
        spot = world.findHomesteadGraveSpot(homesteadEstId, this.x, this.y);
        if (spot) mode = 'homestead';
      }
    }

    const hasConsecratedCem = Boolean(world.hasConsecratedCemetery && world.hasConsecratedCemetery());
    if (!spot && !isPariah && hasConsecratedCem && world.findOpenCemeterySlot) {
      if (pm._spotMode === 'hallowed' && pm._spot && world.inBounds(pm._spot.x, pm._spot.y)) {
        const st = world.grid[pm._spot.y][pm._spot.x];
        if (!st.isIndoors && !st.onFire && world.isTileInCemeteryZone(pm._spot.x, pm._spot.y, false) &&
            (st.type === T.GRASS || st.type === T.DIRT || st.type === T.ASH)) {
          spot = pm._spot;
          mode = 'hallowed';
        }
      }
      if (!spot) {
        spot = world.findOpenCemeterySlot();
        if (spot) mode = 'hallowed';
      }
    }

    // If no consecrated cemetery exists yet (or village rejected it) and not a pariah/homestead grave:
    // fall back cleanly to outskirts/cairn burial for emergency indoor removals or Gravetenders so bodies never loop!
    if (!spot || !mode) {
      if ((pm.isEmergencyIndoor || this.calling === 'Gravetender') && world.findOutskirtsBurialSpot) {
        const outSpot = world.findOutskirtsBurialSpot(this.x, this.y, npcs);
        if (outSpot) {
          spot = outSpot;
          mode = 'outskirts';
        }
      }
      if (!spot && pm.isEmergencyIndoor) {
        for (let r = 2; r <= 7 && !spot; r++) {
          for (let dy = -r; dy <= r && !spot; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
              const mx = pm.x + dx;
              const my = pm.y + dy;
              if (!world.inBounds(mx, my)) continue;
              const st = world.grid[my][mx];
              if (!st || st.isIndoors || st.onFire) continue;
              if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(mx, my, true)) continue;
              if (st.type === T.GRASS || st.type === T.DIRT || st.type === T.ASH) {
                spot = { x: mx, y: my };
                mode = 'emergency';
                break;
              }
            }
          }
        }
      }
      if (!spot || !mode) return false;
    }

    pm._spot = spot;
    pm._spotMode = mode;

    // Acquire 1 fieldstone if needed (Eureka geniuses skip stone quarrying; graceful fallback after 75 ticks)
    if (this.inventory.stone < 1 && pm.ticks < 75 && !(this.isEurekaChoreExempt && this.isEurekaChoreExempt(world))) {
      if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries--;
      if (this.seekAndHarvest(world, T.STONE_NODE, `Gathering headstone for ${pm.name}`, log, false, 38)) {
        return true;
      }
    }

    const dist = Math.abs(spot.x - this.x) + Math.abs(spot.y - this.y);
    if (dist <= 1) {
      if (this.x === spot.x && this.y === spot.y) {
        this.stepToSafeNeighbor(world);
      }
      if (this.inventory.stone > 0) this.inventory.stone--;

      world.setTile(spot.x, spot.y, T.MEMORIAL, null, this);
      const cTile = world.grid[spot.y][spot.x];
      cTile.memorialFor = pm.name;
      cTile.burialKind = mode;
      cTile.isConsecrated = (mode === 'hallowed');
      cTile.homesteadEstateId = (mode === 'homestead') ? homesteadEstId : 0;
      cTile.memorial = {
        deceasedId: pm.deceasedId || (deadNpc ? deadNpc.id : 0),
        name: pm.name,
        ageDays: pm.ageDays || (deadNpc ? Math.floor(deadNpc.ageDays) : 20),
        gen: pm.gen || (deadNpc ? deadNpc.gen : 1),
        cause: pm.cause || 'oldAge',
        day: world.day,
        erectedBy: this.name,
        burialKind: mode,
        isPariah
      };

      if (world.honoredNames) world.honoredNames[pm.name] = true;
      if (world.markCorpseRemovedByName) world.markCorpseRemovedByName(pm.name);
      world.stats.memorials = (world.stats.memorials || 0) + 1;
      if (mode === 'hallowed') world.stats.consecratedCairns = (world.stats.consecratedCairns || 0) + 1;
      else if (mode === 'homestead') world.stats.homesteadCairns = (world.stats.homesteadCairns || 0) + 1;
      else if (mode === 'pariah') world.stats.pariahCairns = (world.stats.pariahCairns || 0) + 1;

      this.pendingMemorial = null;
      this.clearBurialTaskLock('corpse');
      this.griefTimer = Math.min(this.griefTimer || 0, 35);
      const linkedCsB = world.getCorpseRecordByName ? world.getCorpseRecordByName(pm.name) : null;
      if (linkedCsB) linkedCsB.custodyStage = 'buried';
      if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'burial');
      this._didStationaryWork = true;
      this.moveCooldown = 4;

      if (mode === 'hallowed') {
        this.action = `Laid ${pm.name} to rest in hallowed ground`;
        this.addJournal(world, `Laid ${pm.name} to rest in the consecrated Civic Cemetery`);
        this.say(`Rest in hallowed peace, ${pm.name}.`, 'social', true, 'Buried fallen kin in the cemetery');
        if (typeof log === 'function') {
          log(`${this.name} bore ${pm.name} to the consecrated Civic Cemetery and raised a Hallowed Memorial Cairn at (${spot.x},${spot.y}).`, 'life', { pos: [spot.x, spot.y], npcId: this.id });
        }
      } else if (mode === 'homestead') {
        this.action = `Raised homestead grave for ${pm.name}`;
        const hGraveDisp = world.getEstateDisplayName ? world.getEstateDisplayName(homesteadEstId, npcs) : `Estate #${homesteadEstId}`;
        this.addJournal(world, `Buried ${pm.name} beside ${hGraveDisp}`);
        this.say(`${pm.name} belongs here beside our own hearth and land.`, 'social', true, 'Raised a private homestead grave');
        if (typeof log === 'function') {
          log(`${this.name} raised a private Homestead Family Grave for ${pm.name} beside ${hGraveDisp} at (${spot.x},${spot.y}).`, 'life', { pos: [spot.x, spot.y], npcId: this.id });
        }
      } else {
        this.action = `Stacked pariah cairn for ${pm.name}`;
        this.addJournal(world, `Marked ${pm.name}'s unconsecrated Pariah Cairn on the wild fringe`);
        this.say(`No hallowed ground for ${pm.name}—only cold stones on the wild fringe.`, 'warn', true, 'Stacked an outcast Pariah Cairn');
        if (typeof log === 'function') {
          log(`PARIAH CAIRN: Denied hallowed ground, ${pm.name} was marked with a rough Pariah Cairn on the wild fringe at (${spot.x},${spot.y}).`, 'life', { pos: [spot.x, spot.y], npcId: this.id });
        }
      }
      return true;
    }

    if (this.moveAdjacentTo(world, spot.x, spot.y) || this.moveToward(world, spot.x, spot.y)) {
      this.commitWorkErrand(world, 'memorial_burial', 60, mode, spot.x, spot.y);
      this.action = mode === 'hallowed'
        ? `Bearing ${pm.name} to the cemetery`
        : (mode === 'homestead'
          ? `Laying ${pm.name} to rest by the family homestead`
          : `Marking pariah cairn for ${pm.name} on the wild fringe`);
      return true;
    }

    if (spot && world.inBounds(spot.x, spot.y)) {
      this.blacklistTarget(world, spot.x, spot.y, 180);
    }
    pm._failHits = (pm._failHits || 0) + 1;
    pm._spot = null;
    return false;
  },

  tryClaimEmergencyIndoorBurial(world, npcs, log = null) {
    if (!world || !world.crimeScenes || world.crimeScenes.length === 0) return false;
    if (this.pendingMemorial || this.isOffMapOrOut(world) || this.isExiled || this.isCondemned || this.isImprisoned) return false;
    if (this.getStage() === 'Child' || this.hunger <= 35 || this.warmth <= 30) return false;

    const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const isCivicMortician = this.calling === 'Gravetender';
    if (isCivicMortician) return false; // Gravetenders use stepGravetenderCustodyLoop()!
    const isCivicResponder = this.calling === 'Watchman' || this.calling === 'Hearth Priest';

    let hasOtherLivingGravetender = false;
    if (npcs && this.calling === 'Gravetender') {
      for (let gi = 0; gi < npcs.length; gi++) {
        const g = npcs[gi];
        if (g && g !== this && g.alive && !g.isOffMap && !g.isExiled && !g.isImprisoned && g.calling === 'Gravetender') {
          hasOtherLivingGravetender = true;
          break;
        }
      }
    }

    for (let i = 0; i < world.crimeScenes.length; i++) {
      const cs = world.crimeScenes[i];
      if (!cs || cs.bodyRemoved) continue;
      if (world.honoredNames && world.honoredNames[cs.victimName]) continue;
      if (!world.inBounds(cs.x, cs.y)) continue;
      const tile = world.grid[cs.y][cs.x];
      if (!tile) continue;

      const isOwnVictim = !cs.isNaturalCorpse && (cs.killerId === this.id || Boolean(this.myMurderCases && this.myMurderCases[cs.id]));
      // NEVER let a killer (e.g., bloodthirsty Gravetender) scoop up their own undiscovered victim as routine burial!
      if (isOwnVictim && !cs.discovered) continue;
      // NEVER let ANY responder silently bury an undiscovered murder corpse without opening a murder case first!
      if (!cs.isNaturalCorpse && !cs.discovered) continue;
      if (world.canBystanderBuryCorpse && !world.canBystanderBuryCorpse(this, cs.victimName, npcs)) continue;

      const ageTicks = world.tickCount - (cs.tickCreated || 0);
      let eligibleNow = false;
      if (tile.isIndoors && tile.roomId > 0) {
        const bodyEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(tile.roomId) : 0;
        const isResident = myEstId > 0 && myEstId === bodyEstId;
        eligibleNow = isCivicMortician
          ? (!isOwnVictim ? (cs.discovered || ageTicks >= 40) : (cs.discovered && !hasOtherLivingGravetender && ageTicks > 840))
          : ((isCivicResponder || isResident) && ageTicks > 600);
      } else if (!tile.isIndoors && cs.discovered && !cs.isNaturalCorpse) {
        // Discovered outdoor murder corpse fallback so lone victims eventually receive burial
        eligibleNow = isCivicMortician
          ? (!isOwnVictim ? ageTicks > 240 : (!hasOtherLivingGravetender && ageTicks > 840))
          : (isCivicResponder && ageTicks > 840);
      }
      if (!eligibleNow) continue;

      let alreadyClaimed = false;
      if (npcs) {
        for (let j = 0; j < npcs.length; j++) {
          const o = npcs[j];
          if (o && o !== this && o.alive && !o.isOffMap && o.pendingMemorial && o.pendingMemorial.name === cs.victimName) {
            alreadyClaimed = true;
            break;
          }
        }
      }
      if (alreadyClaimed) continue;

      this.pendingMemorial = {
        name: cs.victimName,
        deceasedId: cs.victimId || 0,
        x: cs.x,
        y: cs.y,
        cause: cs.woundType || 'oldAge',
        ticks: 0,
        isEmergencyIndoor: true
      };
      this.action = `Removing ${cs.victimName}'s body for burial`;
      return this.stepMemorialBurialV120(world, npcs, log);
    }
    return false;
  },

  tryClaimPendingPariahBurial(world) {
    if (!world || !world.pendingPariahBurials || world.pendingPariahBurials.length === 0) return false;
    if (this.pendingMemorial || this.isOffMapOrOut(world) || this.isExiled || this.isCondemned || this.isImprisoned) return false;
    if (this.calling !== 'Watchman' && this.calling !== 'Mason' && this.calling !== 'Hearth Priest' && this.calling !== 'Gravetender') return false;

    while (world.pendingPariahBurials.length > 0) {
      const entry = world.pendingPariahBurials.shift();
      if (!entry || !entry.name || (world.honoredNames && world.honoredNames[entry.name])) continue;
      this.pendingMemorial = {
        deceasedId: entry.deceasedId || 0,
        name: entry.name,
        x: entry.x,
        y: entry.y,
        ageDays: entry.ageDays || 20,
        gen: entry.gen || 1,
        cause: entry.cause || 'execution',
        wasCondemned: Boolean(entry.wasCondemned),
        isExiled: Boolean(entry.isExiled),
        isPariah: true,
        ticks: 0
      };
      return true;
    }
    return false;
  },

  tryReinterStreetCairn(world, npcs, log = null) {
    if (!world || !(world.hasConsecratedCemetery && world.hasConsecratedCemetery()) ||
        this.isOffMapOrOut(world) || this.isExiled || this.isCondemned || this.isImprisoned) {
      this.clearBurialTaskLock('reinter');
      return false;
    }
    if (this.calling !== 'Hearth Priest' && this.calling !== 'Mason' && this.calling !== 'Gravetender') return false;
    const T = Sim.CONFIG.TILES;
    const activeLock = this.getActiveBurialTaskLock(world, npcs);

    // Strict priority: fresh corpse work always beats cairn re-interment unless already carrying lifted cairn stones
    if (!this._carryingReinter) {
      if ((activeLock && activeLock.type === 'corpse') || this.carryingCorpse ||
          (this.calling === 'Gravetender' && this.hasFreshCorpseWorkForGravetender(world, npcs))) {
        return false;
      }
    }

    // Phase 2: Already carrying lifted cairn stones & remains to hallowed ground!
    if (this._carryingReinter) {
      const bundle = this._carryingReinter;
      let slot = (bundle.destX >= 0 && world.inBounds(bundle.destX, bundle.destY) &&
                  (world.grid[bundle.destY][bundle.destX].type === T.GRASS || world.grid[bundle.destY][bundle.destX].type === T.DIRT))
        ? { x: bundle.destX, y: bundle.destY }
        : (world.findOpenCemeterySlot ? world.findOpenCemeterySlot() : null);

      if (!slot) {
        // Cemetery filled mid-walk: restore respectfully at old spot without desecration
        slot = { x: bundle.oldX, y: bundle.oldY };
      }
      bundle.destX = slot.x;
      bundle.destY = slot.y;

      const d = Math.abs(slot.x - this.x) + Math.abs(slot.y - this.y);
      if (d <= 1) {
        if (this.x === slot.x && this.y === slot.y) {
          this.stepToSafeNeighbor(world);
        }
        const intoCemetery = world.isTileInCemeteryZone && world.isTileInCemeteryZone(slot.x, slot.y, false);
        world.setTile(slot.x, slot.y, T.MEMORIAL, null, this);
        const nt = world.grid[slot.y][slot.x];
        nt.memorialFor = bundle.name;
        nt.burialKind = intoCemetery ? 'hallowed' : 'wayside';
        nt.isConsecrated = Boolean(intoCemetery);
        nt.homesteadEstateId = 0;
        nt.memorial = {
          ...(bundle.memorial || { name: bundle.name }),
          burialKind: nt.burialKind,
          reinterredBy: this.name,
          reinterredDay: world.day
        };

        this._carryingReinter = null;
        this.clearWorkErrand('cemetery_reinter');
        this.clearBurialTaskLock('reinter');
        if (intoCemetery) {
          world.stats.reinterredCairns = (world.stats.reinterredCairns || 0) + 1;
          world.stats.consecratedCairns = (world.stats.consecratedCairns || 0) + 1;
          if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'burial');
          this.action = `Re-interred ${bundle.name} in hallowed ground!`;
          this.addJournal(world, `Respectfully re-interred ${bundle.name} into the Civic Cemetery`);
          this.say(`May ${bundle.name} rest peacefully in consecrated earth.`, 'social', true, 'Re-interred a street cairn in hallowed ground');
          if (typeof log === 'function') {
            log(`${this.name} (${this.getRoleLabel()}) respectfully re-interred ${bundle.name}'s wayside cairn into the Civic Cemetery at (${slot.x},${slot.y}).`, 'life', { pos: [slot.x, slot.y], npcId: this.id });
          }
        }
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }

      if (this.moveAdjacentTo(world, slot.x, slot.y)) {
        this.commitWorkErrand(world, 'cemetery_reinter', 80, 'reinter_carry', slot.x, slot.y);
        this.setBurialTaskLock(world, 'reinter', bundle.oldY * world.w + bundle.oldX + 1, 260, slot.x, slot.y);
        this.action = `Re-interring ${bundle.name} in hallowed ground`;
        return true;
      }
      this.cooldownBurialTarget(world, 'spot:' + (slot.y * world.w + slot.x), 240);
      this.cooldownBurialTarget(world, 'cairn:' + (bundle.oldY * world.w + bundle.oldX + 1), 240);
      this.clearBurialTaskLock('reinter');
      return false;
    }

    // Limit concurrent re-interment workers to 1 across the village
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || o.isOffMapOrOut(world)) continue;
        if (o._carryingReinter || (o._errandDomain === 'cemetery_reinter' && world.tickCount < o._errandUntil)) {
          return false;
        }
      }
    }

    const openSlot = world.findOpenCemeterySlot ? world.findOpenCemeterySlot() : null;
    if (!openSlot || !world._activeCairns || world._activeCairns.length === 0) return false;

    let bestCairn = null;
    let bestScore = -9999;

    // Prefer already-locked re-interment target so the worker stays committed instead of oscillating between cairns
    if (activeLock && activeLock.type === 'reinter' && world.inBounds(activeLock.x, activeLock.y) &&
        (!world.isTileUnlocked || world.isTileUnlocked(activeLock.x, activeLock.y)) &&
        !this.isBurialTargetOnCooldown(world, 'cairn:' + (activeLock.y * world.w + activeLock.x + 1))) {
      const lt = world.grid[activeLock.y][activeLock.x];
      if (lt && lt.type === T.MEMORIAL && !lt.onFire && !lt.isConsecrated &&
          !(world.isTileInCemeteryZone && world.isTileInCemeteryZone(activeLock.x, activeLock.y, false)) &&
          lt.burialKind !== 'pariah' && !(lt.memorial && lt.memorial.isPariah) &&
          !(this.isTargetBlacklisted && this.isTargetBlacklisted(world, activeLock.x, activeLock.y))) {
        bestCairn = { x: activeLock.x, y: activeLock.y, tile: lt };
      }
    }

    if (!bestCairn) {
      for (let i = 0; i < world._activeCairns.length; i++) {
        const c = world._activeCairns[i];
        if (!world.inBounds(c.x, c.y)) continue;
        if (world.isTileUnlocked && !world.isTileUnlocked(c.x, c.y)) continue;
        if (this.isBurialTargetOnCooldown(world, 'cairn:' + (c.y * world.w + c.x + 1))) continue;
        const t = world.grid[c.y][c.x];
        if (!t || t.type !== T.MEMORIAL || t.onFire) continue;
        if (t.isConsecrated || (world.isTileInCemeteryZone && world.isTileInCemeteryZone(c.x, c.y, false))) continue;
        if (t.burialKind === 'pariah' || (t.memorial && t.memorial.isPariah)) continue;
        if (world.isHomesteadGraveProtected && world.isHomesteadGraveProtected(c.x, c.y, t, npcs)) continue;

        const isBlocking = Boolean(t._blockedExpansion);
        const isFriction = world.isCairnCausingFriction ? world.isCairnCausingFriction(c.x, c.y) : false;
        const townDist = world.minDistToClanTown ? world.minDistToClanTown(c.x, c.y, npcs) : 99;
        if (!isBlocking && !isFriction && townDist > 11) continue;

        const d = Math.abs(c.x - this.x) + Math.abs(c.y - this.y);
        const sc = (isBlocking ? 60 : 0) + (isFriction ? 35 : 10) - d * 0.65;
        if (sc > bestScore && !this.isTargetBlacklisted(world, c.x, c.y)) {
          bestScore = sc;
          bestCairn = { x: c.x, y: c.y, tile: t };
        }
      }
    }

    if (!bestCairn) {
      this.clearBurialTaskLock('reinter');
      return false;
    }

    const honored = bestCairn.tile.memorialFor || (bestCairn.tile.memorial && bestCairn.tile.memorial.name) || 'Fallen Villager';
    const d = Math.abs(bestCairn.x - this.x) + Math.abs(bestCairn.y - this.y);
    if (d <= 1) {
      const savedMem = bestCairn.tile.memorial ? { ...bestCairn.tile.memorial } : { name: honored, day: world.day };
      const wasBlocking = Boolean(bestCairn.tile._blockedExpansion);
      world._reinterringCairn = true;
      world.setTile(bestCairn.x, bestCairn.y, T.GRASS, null, this);
      world._reinterringCairn = false;
      if (wasBlocking && world.cairnBlockedAnnexCount > 0) {
        world.cairnBlockedAnnexCount--;
      }

      this._carryingReinter = {
        name: honored,
        memorial: savedMem,
        oldX: bestCairn.x,
        oldY: bestCairn.y,
        destX: openSlot.x,
        destY: openSlot.y
      };
      this.commitWorkErrand(world, 'cemetery_reinter', 90, 'reinter_carry', openSlot.x, openSlot.y);
      this.setBurialTaskLock(world, 'reinter', bestCairn.y * world.w + bestCairn.x + 1, 260, openSlot.x, openSlot.y);
      this.action = `Re-interring ${honored} in hallowed ground`;
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }

    if (this.moveAdjacentTo(world, bestCairn.x, bestCairn.y)) {
      this.commitWorkErrand(world, 'cemetery_reinter', 80, 'reinter_pickup', bestCairn.x, bestCairn.y);
      this.setBurialTaskLock(world, 'reinter', bestCairn.y * world.w + bestCairn.x + 1, 260, bestCairn.x, bestCairn.y);
      this.action = `Re-interring ${honored} in hallowed ground`;
      return true;
    }
    this.cooldownBurialTarget(world, 'cairn:' + (bestCairn.y * world.w + bestCairn.x + 1), 240);
    this.blacklistTarget(world, bestCairn.x, bestCairn.y, 240);
    this.clearBurialTaskLock('reinter');
    return false;
  }
  });

  // Wrap die() so deceased metadata (wasCondemned, isExiled, homeEstateId) enriches pendingMemorials & queues Pariah Fringe Cairns
  const _origDieV120 = Sim.NPC.prototype.die;
  if (typeof _origDieV120 === 'function') {
    Sim.NPC.prototype.die = function dieV120(message, log, world, causeKey = 'starvation', extraMeta = null) {
      const w = world || this._world;
      const hadWasCondemned = Boolean(this.isCondemned || this.wasCondemned);
      const hadIsExiled = Boolean(this.isExiled);
      const isPariah = hadWasCondemned || hadIsExiled;
      const deadHomeEstId = (this.homeRoomId > 0 && w && w.getEstateIdForRoom)
        ? w.getEstateIdForRoom(this.homeRoomId)
        : 0;
      const deadX = this.x;
      const deadY = this.y;

      // If a Priest/Mason dies mid-reinterment, safely restore the carried cairn onto the ground!
      if (this._carryingReinter && w) {
        const b = this._carryingReinter;
        this._carryingReinter = null;
        const T = Sim.CONFIG.TILES;
        const dropSlot = (w.findOpenCemeterySlot && w.findOpenCemeterySlot()) ||
                         (w.inBounds(b.oldX, b.oldY) ? { x: b.oldX, y: b.oldY } : null);
        if (dropSlot && w.inBounds(dropSlot.x, dropSlot.y)) {
          w.setTile(dropSlot.x, dropSlot.y, T.MEMORIAL);
          const dt = w.grid[dropSlot.y][dropSlot.x];
          const inCem = w.isTileInCemeteryZone && w.isTileInCemeteryZone(dropSlot.x, dropSlot.y, false);
          dt.memorialFor = b.name;
          dt.burialKind = inCem ? 'hallowed' : 'wayside';
          dt.isConsecrated = Boolean(inCem);
          dt.memorial = { ...(b.memorial || { name: b.name }), burialKind: dt.burialKind };
        }
      }

      const res = _origDieV120.call(this, message, log, world, causeKey, extraMeta);
      this.burialTaskLock = null;
      if (w && w.releaseUndertakerClaims) {
        w.releaseUndertakerClaims(this.id, w._npcsRef);
      }
      if (hadWasCondemned) this.wasCondemned = true;

      if (w && w._npcsRef) {
        let claimedByMourner = false;
        for (let i = 0; i < w._npcsRef.length; i++) {
          const o = w._npcsRef[i];
          if (!o || !o.alive || !o.pendingMemorial) continue;
          if (o.pendingMemorial.name === this.name) {
            o.pendingMemorial.deceasedId = this.id;
            o.pendingMemorial.homeEstateId = deadHomeEstId;
            o.pendingMemorial.wasCondemned = hadWasCondemned;
            o.pendingMemorial.isExiled = hadIsExiled;
            o.pendingMemorial.isPariah = isPariah;
            claimedByMourner = true;
          }
        }
        if (isPariah && !claimedByMourner && w.inBounds(deadX, deadY) &&
            (!w.honoredNames || !w.honoredNames[this.name])) {
          if (!w.pendingPariahBurials) w.pendingPariahBurials = [];
          w.pendingPariahBurials.push({
            deceasedId: this.id,
            name: this.name,
            x: deadX,
            y: deadY,
            ageDays: Math.floor(this.ageDays || 20),
            gen: this.gen || 1,
            cause: causeKey || (hadWasCondemned ? 'execution' : 'combat'),
            wasCondemned: hadWasCondemned,
            isExiled: hadIsExiled,
            isPariah: true
          });
        }
      }
      return res;
    };
  }

  // Extend stepCallingDuty cleanly so Watchmen/Masons prioritize unfinished Civic Stone Gaol, Priests/Masons re-inter obstructing wayside cairns into consecrated cemeteries, Watchmen/Masons mark Pariah Fringe Cairns, and Drifters squat in ghost estates
  const _origStepCallingDuty = Sim.NPC.prototype.stepCallingDuty;
  if (typeof _origStepCallingDuty === 'function') {
    Sim.NPC.prototype.stepCallingDuty = function stepCallingDutyV120(world, npcs, log) {
      const hasConsecratedCem = Boolean(world && world.hasConsecratedCemetery && world.hasConsecratedCemetery());
      const activeLock = this.getActiveBurialTaskLock ? this.getActiveBurialTaskLock(world, npcs) : null;
      const freshCorpsePending = Boolean(
        this.calling === 'Gravetender' && !this._carryingReinter &&
        ((activeLock && activeLock.type === 'corpse') || this.carryingCorpse ||
          (this.hasFreshCorpseWorkForGravetender && this.hasFreshCorpseWorkForGravetender(world, npcs)))
      );
      if (freshCorpsePending && this.stepGravetenderCustodyLoop && this.stepGravetenderCustodyLoop(world, npcs, log)) {
        return true;
      }
      if (this._carryingReinter) {
        if (this.tryReinterStreetCairn(world, npcs, log)) return true;
      }
      if (this.pendingMemorial && this.pendingMemorial.isPariah) {
        if (this.stepMemorialBurialV120(world, npcs, log)) return true;
      }
      if (this.isCivicGaolPriorityReady && this.isCivicGaolPriorityReady(world)) {
        if (this.tryBuildCivicGaol(world, npcs, log)) return true;
      }
      const blockedByCorpseLock = Boolean(freshCorpsePending || (activeLock && activeLock.type === 'corpse') || this.carryingCorpse);
      if (!blockedByCorpseLock && !this.isExiled && !this.isCondemned && hasConsecratedCem &&
          ((activeLock && activeLock.type === 'reinter') || this._errandDomain === 'cemetery_reinter' ||
           this.calling === 'Hearth Priest' || this.calling === 'Gravetender' ||
           (this.calling === 'Mason' && Math.random() < 0.45))) {
        if (this.tryReinterStreetCairn(world, npcs, log)) return true;
      }
      if (!this.isExiled && !this.isCondemned && this.tryClaimPendingPariahBurial(world)) {
        if (this.stepMemorialBurialV120(world, npcs, log)) return true;
      }
      if (this.homeRoomId <= 0 && (this.calling === 'Drifter' || this.isExiled)) {
        if (this.tryIllicitSquat(world, npcs, log)) return true;
      }
      if (_origStepCallingDuty.call(this, world, npcs, log)) return true;
      if (!this.isExiled && !this.isCondemned &&
          (this._roadJob || this._errandDomain === 'cobble_road' ||
           this.calling === 'Mason' || this.hasTrait('pathfinder') || this.hasTrait('master_mason'))) {
        if (this.tryPaveCobbleRoad(world, npcs, log)) return true;
      }
      return false;
    };
  }

  Object.assign(Sim.NPC.prototype, {
    // v3.5.1: 3-tier Morgue Slab placement finder (own estate -> civic indoor hall -> outdoor mortuary pad)
    findMorgueSlabPlacementSite(world, npcs = null) {
      if (!world) return null;
      const T = Sim.CONFIG.TILES;
      const isClearIndoor = (x, y, allowCompact, relaxed = false) => {
        if (!world.inBounds(x, y)) return false;
        const t = world.grid[y][x];
        if (!t || !t.isIndoors || t.onFire || t.type === T.BED || Sim.isAnyDoorTile(t.type)) return false;
        if (!this.isBareInteriorFloorTile(t)) return false;
        if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, x, y)) return false;
        if (world.isTileUnlocked && !world.isTileUnlocked(x, y)) return false;
        if (!relaxed) return this.canPlaceLedgerDeskAt(world, x, y, allowCompact);
        // Relaxed fallback: avoid blocking any adjacent doorway tile
        for (let di = 0; di < DIRS_4.length; di++) {
          const nx = x + DIRS_4[di][0];
          const ny = y + DIRS_4[di][1];
          if (world.inBounds(nx, ny) && Sim.isAnyDoorTile(world.grid[ny][nx].type)) return false;
        }
        return true;
      };

      // Tier 1: Gravetender's own estate (morgue/larder preferred -> main room -> relaxed floor)
      if (this.homeRoomId > 0) {
        const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
        const est = myEstId > 0 && world.getEstateById ? world.getEstateById(myEstId) : null;
        if (est && est.roomIds && est.roomIds.length > 0) {
          let best = null;
          let bestSc = -9999;
          for (let pass = 0; pass < 3 && !best; pass++) {
            const allowCompact = pass >= 1;
            const relaxed = pass === 2;
            for (let ri = 0; ri < est.roomIds.length; ri++) {
              const rm = world.getRoomById(est.roomIds[ri]);
              if (!rm) continue;
              if (pass === 0 && rm.role !== 'morgue' && rm.role !== 'larder' && est.roomIds.length > 1) continue;
              const roomBeds = [];
              for (let by = rm.minY; by <= rm.maxY; by++) {
                for (let bx = rm.minX; bx <= rm.maxX; bx++) {
                  const bt = world.grid[by][bx];
                  if (bt && bt.isIndoors && bt.roomId === rm.id && bt.type === T.BED) roomBeds.push([bx, by]);
                }
              }
              for (let y = rm.minY; y <= rm.maxY; y++) {
                for (let x = rm.minX; x <= rm.maxX; x++) {
                  const t = world.grid[y][x];
                  if (!t || !t.isIndoors || t.roomId !== rm.id) continue;
                  if (!isClearIndoor(x, y, allowCompact, relaxed)) continue;
                  let minBedD = 6;
                  for (let bi = 0; bi < roomBeds.length; bi++) {
                    const bd = Math.abs(roomBeds[bi][0] - x) + Math.abs(roomBeds[bi][1] - y);
                    if (bd < minBedD) minBedD = bd;
                  }
                  const sc = minBedD * 6 + (rm.role === 'bedchamber' ? -45 : 0) + ((rm.hasMorgueSlab || rm.role === 'morgue') ? 30 : 0) + (x === rm.maxX ? 3 : 0);
                  if (sc > bestSc) {
                    bestSc = sc;
                    best = { x, y, estateId: myEstId, isCivicOutdoorSlab: false };
                  }
                }
              }
            }
          }
          if (best) return best;
        }
      }

      // Tier 2: Civic Indoor Fallback (Town Hall or Boarding Halls — never Town Jail cells or Mead Hall bar)
      const civicRooms = [];
      if (world.mootHall && world.mootHall.roomId > 0) civicRooms.push(world.mootHall.roomId);
      if (world.boardingHalls && world.boardingHalls.length > 0) {
        for (let bi = 0; bi < world.boardingHalls.length; bi++) {
          const bh = world.boardingHalls[bi];
          if (bh && bh.roomId > 0) civicRooms.push(bh.roomId);
        }
      }
      for (let ci = 0; ci < civicRooms.length; ci++) {
        const rm = world.getRoomById ? world.getRoomById(civicRooms[ci]) : null;
        if (!rm) continue;
        const estId = world.getEstateIdForRoom ? world.getEstateIdForRoom(rm.id) : 0;
        for (let y = rm.minY; y <= rm.maxY; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (!t || !t.isIndoors || t.roomId !== rm.id) continue;
            if (isClearIndoor(x, y, true, false)) {
              return { x, y, estateId: estId, isCivicOutdoorSlab: false };
            }
          }
        }
      }

      // Tier 3: Civic Outdoor Mortuary Pad Fallback near Cemetery, Town Hall, or Village Core
      const anchors = [];
      if (world.cemetery && world.cemetery.cx >= 0 && world.cemetery.cy >= 0 && world.inBounds(world.cemetery.cx, world.cemetery.cy)) {
        anchors.push([world.cemetery.cx, world.cemetery.cy]);
      }
      if (world.mootHall && world.mootHall.cx >= 0 && world.mootHall.cy >= 0 && world.inBounds(world.mootHall.cx, world.mootHall.cy)) {
        anchors.push([world.mootHall.cx, world.mootHall.cy]);
      }
      anchors.push([
        world.centerX !== undefined ? (world.centerX | 0) : Math.floor(world.w / 2),
        world.centerY !== undefined ? (world.centerY | 0) : Math.floor(world.h / 2)
      ]);
      if (world.inBounds(this.x, this.y)) anchors.push([this.x, this.y]);

      for (let ai = 0; ai < anchors.length; ai++) {
        const ax = anchors[ai][0];
        const ay = anchors[ai][1];
        for (let r = 2; r <= 18; r++) {
          for (let dy = -r; dy <= r; dy++) {
            const y = ay + dy;
            if (y < 2 || y >= world.h - 2) continue;
            for (let dx = -r; dx <= r; dx++) {
              if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
              const x = ax + dx;
              if (x < 2 || x >= world.w - 2) continue;
              const t = world.grid[y][x];
              if (!t || t.isIndoors || t.onFire || t.frontierLocked) continue;
              if (t.type !== T.GRASS && t.type !== T.DIRT) continue;
              if (world.isTileUnlocked && !world.isTileUnlocked(x, y)) continue;
              if (world.roadGrid && world.roadGrid[y * world.w + x] > 0) continue;
              if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, x, y)) continue;
              if (world.overlapsAnyPlannedProject && world.overlapsAnyPlannedProject(x, y, 0, 0)) continue;
              if (world.isTileInAnyCivicZone && world.isTileInAnyCivicZone(x, y)) {
                const inCem = world.isTileInCemeteryZone && world.isTileInCemeteryZone(x, y, false);
                if (!inCem) continue;
              }
              let nearDoor = false;
              for (let di = 0; di < DIRS_4.length; di++) {
                const nx = x + DIRS_4[di][0];
                const ny = y + DIRS_4[di][1];
                if (world.inBounds(nx, ny) && Sim.isAnyDoorTile(world.grid[ny][nx].type)) {
                  nearDoor = true;
                  break;
                }
              }
              if (nearDoor) continue;
              return { x, y, estateId: 0, isCivicOutdoorSlab: true };
            }
          }
        }
      }
      return null;
    },

    tryCraftMorgueSlab(world, npcs, log = null) {
      if (!world || this.calling !== 'Gravetender' || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) {
        return false;
      }
      if (world.tickCount < (this._morgueSlabRetryUntil || 0)) {
        return false;
      }
      // v3.3.3: Finish any unclaimed corpse left on an existing/abandoned slab before crafting a new one
      const leftoverSlab = world.findUnclaimedOccupiedMorgueSlab ? world.findUnclaimedOccupiedMorgueSlab(this, npcs) : null;
      if (leftoverSlab && leftoverSlab.tile && leftoverSlab.tile.morgueBody) {
        this._morgueCraftPool = { stone: 0, wood: 0 };
        this.clearWorkErrand('morgue_slab');
        return false;
      }
      // v2.1.2: Settlement-wide cap of 1 intact Autopsy Morgue Slab (reuse/reassign instead of duplicating)
      const existingSlab = world.findAnyIntactMorgueSlab ? world.findAnyIntactMorgueSlab() : null;
      if (existingSlab) {
        const esIdx = existingSlab.y * world.w + existingSlab.x;
        const esOwnerActive = Boolean(existingSlab.tile && existingSlab.tile.morgueOwnerId > 0 &&
          world.isSpecialistPropOwnerActive(Sim.CONFIG.TILES.MORGUE_SLAB, existingSlab.tile.morgueOwnerId));
        const esMarkedClear = Boolean(existingSlab.tile && !existingSlab.tile.morgueBody && !esOwnerActive &&
          world.clearGrid && world.clearGrid[esIdx] === 1);
        if (!esMarkedClear) {
          if (existingSlab.tile && !esOwnerActive) {
            existingSlab.tile.morgueOwnerId = this.id;
            existingSlab.tile.morgueOwnerName = this.name;
            existingSlab.tile.orphanedSinceTick = 0;
          }
          world._morgueSlabNeeded = false;
          this._morgueCraftPool = { stone: 0, wood: 0 };
          this.clearWorkErrand('morgue_slab');
          return false;
        }
      }
      if (world.findMorgueSlabForNpc && world.findMorgueSlabForNpc(this)) {
        world._morgueSlabNeeded = false;
        this._morgueCraftPool = { stone: 0, wood: 0 };
        this.clearWorkErrand('morgue_slab');
        return false;
      }

      const T = Sim.CONFIG.TILES;
      let slabFloor = null;
      if (this._errandDomain === 'morgue_slab' && world.inBounds(this._errandTx, this._errandTy)) {
        const st = world.grid[this._errandTy][this._errandTx];
        const unlockedOk = !st.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(this._errandTx, this._errandTy));
        if (st && !st.onFire && unlockedOk) {
          if (st.isIndoors && st.roomId > 0 && this.isBareInteriorFloorTile(st) && !Sim.isAnyDoorTile(st.type)) {
            slabFloor = {
              x: this._errandTx,
              y: this._errandTy,
              estateId: world.getEstateIdForRoom ? world.getEstateIdForRoom(st.roomId) : 0,
              isCivicOutdoorSlab: false
            };
          } else if (!st.isIndoors && (st.type === T.GRASS || st.type === T.DIRT)) {
            slabFloor = {
              x: this._errandTx,
              y: this._errandTy,
              estateId: 0,
              isCivicOutdoorSlab: true
            };
          }
        }
      }
      if (!slabFloor) {
        slabFloor = this.findMorgueSlabPlacementSite(world, npcs);
      }
      if (!slabFloor) {
        const altSlab = world.findAccessibleSpecialistProp ? world.findAccessibleSpecialistProp(this, T.MORGUE_SLAB, npcs) : null;
        if (altSlab && altSlab.tile) {
          altSlab.tile.morgueOwnerId = this.id;
          altSlab.tile.morgueOwnerName = this.name;
          world._morgueSlabNeeded = false;
        }
        this.clearWorkErrand('morgue_slab');
        this._morgueSlabRetryUntil = world.tickCount + 150;
        return false;
      }

      if (!this._morgueCraftPool) this._morgueCraftPool = { stone: 0, wood: 0 };
      if (this.tryRelocateOrphanedProp(world, [T.MORGUE_SLAB], this._morgueCraftPool, 2, 1, log)) {
        return true;
      }
      while (this._morgueCraftPool.stone < 2 && this.inventory.stone > 0) {
        this.inventory.stone--;
        this._morgueCraftPool.stone++;
      }
      while (this._morgueCraftPool.wood < 1 && this.inventory.wood > 0) {
        this.inventory.wood--;
        this._morgueCraftPool.wood++;
      }
      const emitLog = typeof log === 'function' ? log : world.log;

      if (this._morgueCraftPool.stone < 2) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 2 - this._morgueCraftPool.stone, 64)) {
          this.commitWorkErrand(world, 'morgue_slab', 160, 'slab', slabFloor.x, slabFloor.y);
          return true;
        }
        if (this.tool === 'none' && !this.hasTrait('pacifist') && this.tryCraftTool && this.tryCraftTool(world, emitLog)) {
          this.commitWorkErrand(world, 'morgue_slab', 160, 'slab', slabFloor.x, slabFloor.y);
          return true;
        }
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries = 1;
        if (this.seekAndHarvest(world, T.STONE_NODE, 'Gathering stone for Morgue Slab', emitLog, false, 48)) {
          this.commitWorkErrand(world, 'morgue_slab', 160, 'slab', slabFloor.x, slabFloor.y);
          return true;
        }
        this.clearWorkErrand('morgue_slab');
        this._morgueSlabRetryUntil = world.tickCount + 150;
        if (world.logTaskBlocked) {
          world.logTaskBlocked(this, 'craft morgue slab', 'missing_materials', 'no accessible stone for morgue slab', [slabFloor.x, slabFloor.y]);
        }
        return false;
      }
      if (this._morgueCraftPool.wood < 1) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 64)) {
          this.commitWorkErrand(world, 'morgue_slab', 160, 'slab', slabFloor.x, slabFloor.y);
          return true;
        }
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries = 1;
        if (this.seekAndHarvest(world, T.TREE, 'Cutting timber for Morgue Slab', emitLog, false, 48)) {
          this.commitWorkErrand(world, 'morgue_slab', 160, 'slab', slabFloor.x, slabFloor.y);
          return true;
        }
        this.clearWorkErrand('morgue_slab');
        this._morgueSlabRetryUntil = world.tickCount + 150;
        return false;
      }
      this.commitWorkErrand(world, 'morgue_slab', 160, 'slab', slabFloor.x, slabFloor.y);

      const d = Math.abs(slabFloor.x - this.x) + Math.abs(slabFloor.y - this.y);
      if (d <= 1) {
        const capSlab = world.findAnyIntactMorgueSlab ? world.findAnyIntactMorgueSlab() : null;
        if (capSlab) {
          if (capSlab.tile && !world.isSpecialistPropOwnerActive(T.MORGUE_SLAB, capSlab.tile.morgueOwnerId)) {
            capSlab.tile.morgueOwnerId = this.id;
            capSlab.tile.morgueOwnerName = this.name;
          }
          world._morgueSlabNeeded = false;
          this._morgueCraftPool = { stone: 0, wood: 0 };
          this.clearWorkErrand('morgue_slab');
          return false;
        }
        const ft = world.grid[slabFloor.y][slabFloor.x];
        const stillValidOutdoor = slabFloor.isCivicOutdoorSlab && ft && !ft.isIndoors && !ft.onFire && (ft.type === T.GRASS || ft.type === T.DIRT);
        const stillValidIndoor = !slabFloor.isCivicOutdoorSlab && ft && ft.isIndoors && !ft.onFire && this.isBareInteriorFloorTile(ft) && !Sim.isAnyDoorTile(ft.type);
        if (!stillValidOutdoor && !stillValidIndoor) {
          this.blacklistTarget(world, slabFloor.x, slabFloor.y, 120);
          this.clearWorkErrand('morgue_slab');
          return false;
        }
        const placedEstId = slabFloor.estateId || 0;
        world.setTile(slabFloor.x, slabFloor.y, T.MORGUE_SLAB, null, this);
        const mt = world.grid[slabFloor.y][slabFloor.x];
        mt.morgueOwnerId = this.id;
        mt.morgueOwnerName = this.name;
        mt.morgueEstateId = placedEstId;
        mt.isCivicOutdoorSlab = Boolean(slabFloor.isCivicOutdoorSlab);
        mt.morgueBody = null;
        world._morgueSlabNeeded = false;
        this.setCd(Sim.CD.PROP_RELOCATE, world.tickCount + 2400);
        this._morgueCraftPool = { stone: 0, wood: 0 };
        this.clearWorkErrand('morgue_slab');
        this._didStationaryWork = true;
        this.moveCooldown = 5;
        if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'prep');
        this.action = 'Built Autopsy Morgue Slab!';
        const locLabel = slabFloor.isCivicOutdoorSlab
          ? 'the outdoor civic mortuary pad'
          : (placedEstId > 0 ? (world.getEstateDisplayName ? world.getEstateDisplayName(placedEstId, npcs) : `Estate #${placedEstId}`) : 'the civic hall');
        this.addJournal(world, `Built a stone Autopsy Morgue Slab at ${locLabel}`);
        this.say('My stone morgue slab is ready—the dead deserve proper examination.', 'thought', true, 'Built Autopsy Morgue Slab');
        if (Sim.Logger) {
          Sim.Logger.record('ESTATE_EXPAND', `${this.name} built an Autopsy Morgue Slab at ${locLabel}`, {
            subtype: 'morgue_slab_crafted',
            owner: this.name,
            ownerId: this.id,
            estateId: placedEstId,
            isCivicOutdoorSlab: Boolean(slabFloor.isCivicOutdoorSlab),
            pos: [slabFloor.x, slabFloor.y]
          }, world);
        }
        if (emitLog) {
          emitLog(`Undertaker ${this.name} installed an Autopsy Morgue Slab at ${locLabel} (${slabFloor.x},${slabFloor.y}).`, 'build', { pos: [slabFloor.x, slabFloor.y], npcId: this.id });
        }
        return true;
      }

      if (this.moveToward(world, slabFloor.x, slabFloor.y)) {
        this.action = 'Installing Autopsy Morgue Slab';
        return true;
      }
      this.blacklistTarget(world, slabFloor.x, slabFloor.y, 120);
      this.clearWorkErrand('morgue_slab');
      this._morgueSlabRetryUntil = world.tickCount + 150;
      return false;
    },

    completeMorgueAutopsy(world, npcs, slabTile, body, log = null) {
      if (!world || !body) return false;
      const emitLog = typeof log === 'function' ? log : world.log;
      const linkedCs = (body.caseId > 0 && world.getCorpseRecordByCaseId)
        ? world.getCorpseRecordByCaseId(body.caseId)
        : (world.getCorpseRecordByName ? world.getCorpseRecordByName(body.victimName) : null);
      const activeCase = body.caseId > 0 && world.getCaseById ? world.getCaseById(body.caseId) : null;

      const isLawfulNonCaseDeath = !activeCase && !(body.killerId > 0) &&
        (body.deathCause === 'execution' || body.deathCause === 'combat' || body.woundType === 'execution' || body.woundType === 'combat');
      if (body.isNaturalCorpse || isLawfulNonCaseDeath) {
        body.stage = 'released_for_burial';
        if (linkedCs) linkedCs.custodyStage = 'released_for_burial';
        if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'autopsy');
        this.action = `Prepared ${body.victimName} for burial`;
        this.say(
          isLawfulNonCaseDeath
            ? `${body.victimName}'s wounds from lawful judgment are dressed—ready for burial.`
            : `${body.victimName} passed of natural causes—ready for the cemetery.`,
          'thought',
          false
        );
        return true;
      }

      const trueKiller = (body.killerId > 0 && npcs) ? npcs[body.killerId - 1] : null;
      const isSelfKiller = Boolean((body.killerId && body.killerId === this.id) || (body.caseId > 0 && this.myMurderCases && this.myMurderCases[body.caseId]));
      const protectsClanKiller = Boolean(
        !isSelfKiller && trueKiller && this.hasDarkTrait && this.hasDarkTrait() &&
        this.isClanmateOf && this.isClanmateOf(trueKiller) &&
        this.getTrust(trueKiller.id) >= 0.65
      );
      const isCorruptReport = isSelfKiller || protectsClanKiller;
      const isPoison = body.woundType === 'poison';
      const weaponLabel = isPoison
        ? 'nightshade toxin (bitter alkaloid discoloration)'
        : (body.woundType === 'iron_blade'
          ? 'iron blade (clean forged blade cut)'
          : (body.woundType === 'iron_cleave'
            ? 'iron axe (heavy iron cleave wound)'
            : (body.woundType === 'slash'
              ? 'stone axe (deep slash wounds)'
              : (body.woundType === 'blight' ? 'blighted ration (poison)' : 'wood club / blunt force'))));
      const ageHours = Math.max(1, Math.round((world.tickCount - (body.tickCreated || world.tickCount)) / (Sim.CONFIG.TICKS_PER_HOUR || 35)));
      const reportX = slabTile ? (body.slabX !== undefined ? body.slabX : this.x) : this.x;
      const reportY = slabTile ? (body.slabY !== undefined ? body.slabY : this.y) : this.y;

      if (isCorruptReport) {
        const protectedId = isSelfKiller ? this.id : (trueKiller ? trueKiller.id : 0);
        if (activeCase) {
          activeCase.scrubbedByGravetender = this.id;
          if (activeCase.anchors && activeCase.anchors[protectedId] && activeCase.anchors[protectedId].length > 0) {
            activeCase._scrubbedClue = activeCase.anchors[protectedId].pop();
          }
          activeCase.coronerVerdict = { by: this.name, byId: this.id, corrupt: true, weapon: 'inconclusive', hoursAgo: ageHours };
        }
        // Plant misleading soft suspicion on a scapegoat or rival weapon-holder (never a hard anchor!)
        let scapegoat = null;
        if (npcs) {
          for (let i = 0; i < npcs.length; i++) {
            const s = npcs[i];
            if (!s || s === this || s.id === protectedId || !s.alive || s.isOffMapOrOut(world) || s.isImprisoned || s.getStage() === 'Child') continue;
            if (!scapegoat || s.hasTrait('scapegoat') || this.getTrust(s.id) < this.getTrust(scapegoat.id)) {
              scapegoat = s;
              if (s.hasTrait('scapegoat')) break;
            }
          }
        }
        if (scapegoat && body.caseId > 0) {
          this.addSuspicion(body.caseId, scapegoat.id, 0.26, null);
        }
        if (slabTile) {
          slabTile.morgueAudit = {
            caseId: body.caseId || 0,
            victimName: body.victimName,
            killerId: body.killerId || 0,
            scrubbedBy: this.id,
            auditedBy: 0,
            expiresTick: world.tickCount + 2520
          };
        }
        this.say('Report logged as inconclusive... best keep this quiet.', 'thought', false);
        if (Sim.Logger) {
          Sim.Logger.record('FORENSICS', `Corrupt Undertaker ${this.name} falsified autopsy on ${body.victimName} (#${body.caseId})`, {
            subtype: 'evidence_scrubbed',
            caseId: body.caseId,
            gravetender: this.name,
            gravetenderId: this.id,
            protectedId,
            scapegoatId: scapegoat ? scapegoat.id : 0,
            woundType: body.woundType,
            pos: [reportX, reportY]
          }, world);
        }
        if (activeCase && !activeCase.coronerVerdict) {
          activeCase.coronerVerdict = {
            by: this.name,
            byId: this.id,
            corrupt: true,
            weapon: 'inconclusive',
            hoursAgo: ageHours,
            primeSuspectId: scapegoat ? scapegoat.id : 0,
            primeSuspectName: scapegoat ? scapegoat.name : ''
          };
        }
        if (world.recordAutopsyHistory) {
          world.recordAutopsyHistory({
            victimName: body.victimName,
            woundType: 'inconclusive',
            hoursAgo: ageHours,
            byId: this.id,
            byName: this.name,
            corrupt: true,
            primeSuspectId: scapegoat ? scapegoat.id : 0,
            primeSuspectName: scapegoat ? scapegoat.name : '',
            caseId: body.caseId || 0,
            slabX: reportX,
            slabY: reportY
          });
        }
        let murkyVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const victimNpc = (body.victimId > 0 && npcs && npcs[body.victimId - 1]) ? npcs[body.victimId - 1] : null;
          const mv = Sim.DVR.recordVignette(world, {
            category: 'forensics',
            subtype: 'coroner_autopsy',
            subMode: 'autopsy',
            badgeText: 'AUTOPSY',
            targetProp: 'morgue_slab',
            stageBackdrop: 'stone_morgue',
            headline: `Coroner's Report: ${body.victimName}`,
            x: reportX,
            y: reportY,
            actor: this,
            target: victimNpc || null,
            weaponUsed: 'lantern',
            evidenceTags: ['Inconclusive', `~${ageHours}h old`],
            verdict: 'MURKY AUTOPSY'
          });
          if (mv) murkyVigId = mv.id;
        }
        if (emitLog) {
          const hint = scapegoat ? ` vaguely noting suspicion around ${scapegoat.name}` : ' citing inconclusive wounds';
          emitLog(`CORONER'S REPORT: Undertaker ${this.name} filed a murky autopsy on ${body.victimName} (${ageHours}h elapsed),${hint}.`, 'crime', { pos: [reportX, reportY], npcId: this.id, vignetteId: murkyVigId });
        }
      } else {
        if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'autopsy');
        const isInq = this.hasTrait('inquisitor');
        const wType = body.woundType || 'blunt';
        const isSlash = wType === 'slash';
        const isIronBlade = wType === 'iron_blade';
        const isIronCleave = wType === 'iron_cleave';
        const isPoisonWound = wType === 'poison';
        const matchingIds = [];
        let primeSuspect = null;
        let primeScore = -1;
        if (npcs) {
          for (let i = 0; i < npcs.length; i++) {
            const s = npcs[i];
            if (!s || s === this || !s.alive || s.isOffMapOrOut(world) || s.isImprisoned || s.getStage() === 'Child') continue;
            if (isPoisonWound) {
              const hasDosingResidue = Boolean(world.matchesNightshadeResidueAnchor && world.matchesNightshadeResidueAnchor(s, body.victimId || 0, body.killerId || 0));
              const hasHerbOrBrewer = ((s.inventory && s.inventory.nightshade) || 0) > 0 || (body.poisonBrewedById > 0 && s.id === body.poisonBrewedById);
              if (hasDosingResidue || hasHerbOrBrewer) {
                matchingIds.push(s.id);
                if (body.caseId > 0) {
                  if (hasDosingResidue) {
                    this.addSuspicion(body.caseId, s.id, isInq ? 0.56 : 0.44, 'nightshade_residue');
                    if (world.recordCaseAnchor) world.recordCaseAnchor(body.caseId, s.id, 'nightshade_residue');
                  } else {
                    this.addSuspicion(body.caseId, s.id, 0.24, null);
                  }
                }
                const sc = (body.caseId > 0 ? this.getSuspicion(body.caseId, s.id) : 0) + (hasDosingResidue ? 0.45 : 0.15);
                if (sc > primeScore) {
                  primeScore = sc;
                  primeSuspect = s;
                }
              }
              continue;
            }
            const matches = Sim.doesToolMatchAutopsyWound
              ? Sim.doesToolMatchAutopsyWound(s.tool, wType)
              : (isIronBlade
                ? (s.tool === 'iron_blade')
                : (isIronCleave
                  ? (s.tool === 'iron_axe')
                  : (isSlash ? (s.tool === 'stone_axe') : (s.tool === 'wood_club' || s.tool === 'none'))));
            if (matches) {
              matchingIds.push(s.id);
              const boost = isInq ? 0.42 : 0.30;
              if (body.caseId > 0) {
                this.addSuspicion(body.caseId, s.id, boost, null);
              }
              const sc = (body.caseId > 0 ? this.getSuspicion(body.caseId, s.id) : 0) + (s.bloodiedTimer > 0 ? 0.5 : 0) + (s.washedBloodTimer > 0 ? 0.35 : 0);
              if (sc > primeScore) {
                primeScore = sc;
                primeSuspect = s;
              }
            } else if (body.caseId > 0) {
              // Exonerate non-matching weapon holders!
              const cur = this.getSuspicion(body.caseId, s.id);
              if (cur > 0 && cur < 0.75) {
                this.setDirectSuspicion(body.caseId, s.id, Math.max(0, cur - 0.22), null);
              }
            }
          }
          if (!isPoisonWound && body.caseId > 0 && primeSuspect && (matchingIds.length === 1 || primeScore >= 0.45 || (isInq && primeSuspect.id === body.killerId))) {
            this.addSuspicion(body.caseId, primeSuspect.id, isInq ? 0.44 : 0.32, 'coroner_autopsy_match');
            if (world.recordCaseAnchor) world.recordCaseAnchor(body.caseId, primeSuspect.id, 'coroner_autopsy_match');
          }
          // Share coroner's take with nearby Watchmen / Reeve / Warden!
          for (let j = 0; j < npcs.length; j++) {
            const auth = npcs[j];
            if (!auth || auth === this || !auth.alive || auth.isOffMapOrOut(world) || auth.isImprisoned) continue;
            const isAuth = auth.calling === 'Watchman' || auth.geniusRole === 'Sleuth' ||
              (world.council && world.council.formed && (auth.id === world.council.reeveId || auth.id === world.council.wardenId));
            if (isAuth && primeSuspect && body.caseId > 0) {
              auth.addSuspicion(body.caseId, primeSuspect.id, isInq ? 0.30 : 0.20, null);
            }
          }
        }
        const coronerWeaponClass = Sim.resolveAutopsyWeaponClass
          ? Sim.resolveAutopsyWeaponClass(body.woundType)
          : (isPoisonWound ? 'poison' : (body.woundType || 'blunt'));
        if (activeCase) {
          activeCase.coronerVerdict = {
            by: this.name,
            byId: this.id,
            corrupt: false,
            weapon: body.woundType,
            weaponClass: coronerWeaponClass,
            toxicologyFinding: isPoisonWound ? 'nightshade toxin (bitter alkaloid discoloration)' : '',
            hoursAgo: ageHours,
            primeSuspectId: primeSuspect ? primeSuspect.id : 0,
            primeSuspectName: primeSuspect ? primeSuspect.name : ''
          };
        }
        const shortWeapon = isPoison
          ? 'nightshade toxin'
          : (body.woundType === 'iron_blade'
            ? 'iron blade'
            : (body.woundType === 'iron_cleave'
              ? 'iron axe'
              : (body.woundType === 'slash'
                ? 'stone axe'
                : (body.woundType === 'blight' ? 'blighted ration' : 'blunt force'))));
        this.say(
          primeSuspect
            ? `Autopsy: ${shortWeapon} (~${ageHours}h). Match: ${primeSuspect.name}.`
            : `Autopsy: ${shortWeapon} (~${ageHours}h).`,
          'eureka',
          true,
          'Completed forensic autopsy report'
        );
        if (Sim.Logger) {
          Sim.Logger.record('FORENSICS', `Undertaker ${this.name} issued coroner report on ${body.victimName} (${weaponLabel}, ~${ageHours}h, ${matchingIds.length} match)`, {
            subtype: 'coroner_report',
            caseId: body.caseId,
            gravetender: this.name,
            gravetenderId: this.id,
            victim: body.victimName,
            weaponClass: coronerWeaponClass,
            hoursAgo: ageHours,
            matchedSuspects: matchingIds.length,
            primeSuspect: primeSuspect ? primeSuspect.name : '',
            primeSuspectId: primeSuspect ? primeSuspect.id : 0,
            pos: [reportX, reportY]
          }, world);
        }
        if (world.recordAutopsyHistory) {
          world.recordAutopsyHistory({
            victimName: body.victimName,
            woundType: body.woundType || 'blunt',
            hoursAgo: ageHours,
            byId: this.id,
            byName: this.name,
            corrupt: false,
            primeSuspectId: primeSuspect ? primeSuspect.id : 0,
            primeSuspectName: primeSuspect ? primeSuspect.name : '',
            caseId: body.caseId || 0,
            slabX: reportX,
            slabY: reportY
          });
        }
        let autVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const victimNpc = (body.victimId > 0 && npcs && npcs[body.victimId - 1]) ? npcs[body.victimId - 1] : null;
          const av = Sim.DVR.recordVignette(world, {
            category: 'forensics',
            subtype: 'coroner_autopsy',
            subMode: 'autopsy',
            badgeText: 'AUTOPSY',
            targetProp: 'morgue_slab',
            stageBackdrop: 'stone_morgue',
            headline: `Coroner's Report: ${body.victimName}`,
            x: reportX,
            y: reportY,
            actor: this,
            target: victimNpc || null,
            weaponUsed: 'lantern',
            evidenceTags: [weaponLabel, `~${ageHours}h old`, `${matchingIds.length} match`],
            verdict: 'AUTOPSY FILED'
          });
          if (av) autVigId = av.id;
        }
        if (emitLog) {
          const pNote = primeSuspect ? ` Prime match: ${primeSuspect.name}.` : '';
          emitLog(`CORONER'S REPORT: Undertaker ${this.name} examined ${body.victimName} — ${weaponLabel}, ~${ageHours}h since death (${matchingIds.length} matching).${pNote}`, 'crime', { pos: [reportX, reportY], npcId: this.id, vignetteId: autVigId });
        }
      }

      body.stage = 'released_for_burial';
      if (linkedCs) linkedCs.custodyStage = 'released_for_burial';
      if (activeCase) activeCase.custodyStage = 'released_for_burial';
      return true;
    },

    tryScrubBloodstainedFloor(world, npcs, log = null) {
      if (!world || !world.crimeScenes || world.crimeScenes.length === 0) return false;
      if (this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      const isGt = this.calling === 'Gravetender';
      const isWatch = this.calling === 'Watchman';
      let targetCs = null;
      let bestScore = 999;
      for (let i = 0; i < world.crimeScenes.length; i++) {
        const cs = world.crimeScenes[i];
        if (!cs || cs.scrubbed || cs.isNaturalCorpse || cs.woundType === 'poison') continue;
        if (!cs.bodyRemoved && cs.custodyStage !== 'buried') continue;
        if (cs.custodyStage === 'undiscovered' || cs.custodyStage === 'reported') continue;
        if ((cs.bloodLevel || 0) <= 0.04) continue;
        if (!world.inBounds(cs.x, cs.y)) continue;
        const t = world.grid[cs.y][cs.x];
        if (!t || !t.isIndoors || t.roomId <= 0 || t.onFire) continue;
        const isMyCabin = this.homeRoomId > 0 && this.isInMyEstate && this.isInMyEstate(world, t.roomId);
        const est = world.getEstateByRoomId ? world.getEstateByRoomId(t.roomId) : null;
        const isCivicHall = Boolean(
          (world.mootHall && t.roomId === world.mootHall.roomId) ||
          (world.tavern && t.roomId === world.tavern.roomId) ||
          (world.gaol && t.roomId === world.gaol.roomId) ||
          Sim.isCivicEstate(est)
        );
        const isTavKeep = this.calling === 'Tavernkeep' && Boolean(world.tavern && t.roomId === world.tavern.roomId);
        if (!isMyCabin && !isGt && !(isWatch && isCivicHall) && !isTavKeep) continue;
        const d = Math.abs(cs.x - this.x) + Math.abs(cs.y - this.y);
        const maxD = isGt ? 52 : (isWatch && isCivicHall ? 48 : (isTavKeep ? 36 : 28));
        const scoreD = isCivicHall ? Math.max(0, d - 12) : d;
        if (d <= maxD && scoreD < bestScore) {
          bestScore = scoreD;
          targetCs = cs;
        }
      }
      if (!targetCs) return false;
      const chebD = Math.max(Math.abs(targetCs.x - this.x), Math.abs(targetCs.y - this.y));
      if (chebD <= 1) {
        targetCs.bloodLevel = 0;
        targetCs.scrubbed = true;
        if (targetCs.custodyStage === 'buried') {
          const tile = world.grid[targetCs.y][targetCs.x];
          if (tile && tile.crimeScene === targetCs) tile.crimeScene = null;
        }
        if (this._activeIntentTag === 'scrub_blood') this._activeIntentTag = '';
        this.action = 'Scrubbing bloodstained floorboards';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      this._activeIntentTag = 'scrub_blood';
      if (this.moveAdjacentTo(world, targetCs.x, targetCs.y) || this.moveToward(world, targetCs.x, targetCs.y)) {
        this.action = 'Scrubbing bloodstained floorboards';
        return true;
      }
      this._activeIntentTag = '';
      return false;
    },

    // v3.5.1: Spiral search for nearest unlocked outdoor tile for emergency corpse burial
    findEmergencyBurialSpot(world, maxRadius = 12) {
      if (!world) return null;
      const T = Sim.CONFIG.TILES;
      const cx = Math.max(1, Math.min(world.w - 2, this.x | 0));
      const cy = Math.max(1, Math.min(world.h - 2, this.y | 0));
      for (let pass = 0; pass < 2; pass++) {
        for (let r = 0; r <= maxRadius; r++) {
          for (let dy = -r; dy <= r; dy++) {
            const y = cy + dy;
            if (y < 1 || y >= world.h - 1) continue;
            for (let dx = -r; dx <= r; dx++) {
              if (r > 0 && Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
              const x = cx + dx;
              if (x < 1 || x >= world.w - 1) continue;
              const t = world.grid[y][x];
              if (!t || t.isIndoors || t.onFire || t.frontierLocked) continue;
              if (world.isTileUnlocked && !world.isTileUnlocked(x, y)) continue;
              if (t.type !== T.GRASS && t.type !== T.DIRT && t.type !== T.ASH) continue;
              if (pass === 0) {
                if (world.roadGrid && world.roadGrid[y * world.w + x] > 0) continue;
                let nearDoor = false;
                for (let di = 0; di < DIRS_4.length; di++) {
                  const nx = x + DIRS_4[di][0];
                  const ny = y + DIRS_4[di][1];
                  if (world.inBounds(nx, ny) && Sim.isAnyDoorTile(world.grid[ny][nx].type)) {
                    nearDoor = true;
                    break;
                  }
                }
                if (nearDoor) continue;
              }
              return { x, y };
            }
          }
        }
      }
      if (world.findNearestPassableCorpseTile) {
        const fb = world.findNearestPassableCorpseTile(cx, cy);
        if (fb && world.inBounds(fb.x, fb.y)) return fb;
      }
      return { x: cx, y: cy };
    },

    // v3.5.1: Hard-watchdog emergency burial so a corpse can NEVER be carried indefinitely
    performEmergencyCorpseBurial(world, npcs, cc, emitLog = null, reason = 'carry_timeout_watchdog') {
      if (!world || !cc) return false;
      const T = Sim.CONFIG.TILES;
      if (cc.mode === 'to_morgue' && this.completeMorgueAutopsy) {
        this.completeMorgueAutopsy(world, npcs, null, cc, emitLog);
      }
      const spot = this.findEmergencyBurialSpot(world, 12);
      if (!spot || !world.inBounds(spot.x, spot.y)) return false;
      if (this.x === spot.x && this.y === spot.y && this.stepToSafeNeighbor) {
        this.stepToSafeNeighbor(world);
      }
      const mode = cc.isPariah ? 'pariah' : 'wayside';
      world.setTile(spot.x, spot.y, T.MEMORIAL, null, this);
      const cTile = world.grid[spot.y][spot.x];
      cTile.memorialFor = cc.victimName;
      cTile.burialKind = mode;
      cTile.isConsecrated = false;
      cTile.homesteadEstateId = 0;
      cTile.memorial = {
        deceasedId: cc.victimId || 0,
        name: cc.victimName,
        ageDays: cc.victimAge || 20,
        gen: cc.victimGen || 1,
        cause: cc.woundType || 'oldAge',
        day: world.day,
        erectedBy: this.name,
        burialKind: mode,
        isPariah: Boolean(cc.isPariah)
      };
      if (world.honoredNames) world.honoredNames[cc.victimName] = true;
      const linkedCs = (cc.caseId > 0 && world.getCorpseRecordByCaseId)
        ? world.getCorpseRecordByCaseId(cc.caseId)
        : (world.getCorpseRecordByName ? world.getCorpseRecordByName(cc.victimName) : null);
      if (linkedCs) {
        linkedCs.custodyStage = 'buried';
        linkedCs.bodyRemoved = true;
        linkedCs.carrierId = 0;
      }
      const burCase = cc.caseId > 0 && world.getCaseById ? world.getCaseById(cc.caseId) : null;
      if (burCase) burCase.custodyStage = 'buried';
      if (world.markCorpseRemovedByName) world.markCorpseRemovedByName(cc.victimName);
      world.stats.memorials = (world.stats.memorials || 0) + 1;
      if (this.setCarryingCorpse) this.setCarryingCorpse(null, world);
      else { this.carryingCorpse = null; this.carryingCorpseId = 0; }
      this.pendingMemorial = null;
      this.clearBurialTaskLock('corpse');
      if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'burial');
      this.action = this.getCorpseBurialActionLabel(cc.victimName, mode, true);
      this.addJournal(world, `Emergency interment for ${cc.victimName} (${reason})`);
      this.say(`No more delay—resting ${cc.victimName} here.`, 'social', true, 'Emergency burial cairn raised');
      if (Sim.Logger) {
        Sim.Logger.record('GRAVETENDER_WATCHDOG', `${this.name} performed emergency burial for ${cc.victimName} (${reason})`, {
          subtype: reason,
          victim: cc.victimName,
          npcId: this.id,
          pos: [spot.x, spot.y]
        }, world);
      }
      if (emitLog) {
        emitLog(`BURIAL: Undertaker ${this.name} laid ${cc.victimName} to rest in an emergency wayside cairn (${spot.x},${spot.y}).`, 'life', { pos: [spot.x, spot.y], npcId: this.id });
      }
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    },

    // v3.5.1: Reconcile ghost, stalled, blizzard-looping, or over-aged carried corpses
    reconcileCarriedCorpseWatchdog(world, npcs, emitLog = null) {
      const cc = this.carryingCorpse;
      if (!cc) return null;
      if (!(cc.carriedSinceTick > 0)) cc.carriedSinceTick = world.tickCount || 1;
      const carryAge = Math.max(0, (world.tickCount || 0) - cc.carriedSinceTick);

      // Ghost / already-buried guard
      const linkedCs = (cc.caseId > 0 && world.getCorpseRecordByCaseId)
        ? world.getCorpseRecordByCaseId(cc.caseId)
        : (world.getCorpseRecordByName ? world.getCorpseRecordByName(cc.victimName) : null);
      if ((world.honoredNames && world.honoredNames[cc.victimName]) || (linkedCs && linkedCs.custodyStage === 'buried')) {
        if (this.setCarryingCorpse) this.setCarryingCorpse(null, world);
        else { this.carryingCorpse = null; this.carryingCorpseId = 0; }
        this.clearBurialTaskLock('corpse');
        return 'cleared';
      }

      // Hard emergency burial ceiling (prevents 30-day corpse carrying!)
      if (cc._forceEmergencyBurial || carryAge >= 1050 || (cc._totalBurialFails || 0) >= 5) {
        this.performEmergencyCorpseBurial(
          world,
          npcs,
          cc,
          emitLog,
          cc._forceEmergencyBurial ? 'world_forced_emergency_burial' : ((cc._totalBurialFails || 0) >= 5 ? 'repeated_burial_failures' : 'carry_timeout_watchdog')
        );
        return 'buried';
      }

      // to_morgue stall escalation -> field autopsy + direct burial
      if (cc.mode === 'to_morgue' && (carryAge >= 360 || (cc._haulFailTicks || 0) >= 2)) {
        if (this.completeMorgueAutopsy) this.completeMorgueAutopsy(world, npcs, null, cc, emitLog);
        cc.mode = 'to_burial';
        cc._spot = null;
        cc._spotMode = '';
      }

      // Blizzard / distance-loop escalation -> avoid distant cemetery (> 16 tiles)
      if (cc.mode === 'to_burial' && ((cc._warmRetreatCount || 0) >= 2 || carryAge >= 650 || (cc._totalBurialFails || 0) >= 3)) {
        cc._avoidDistantCemetery = true;
        if (cc._spot && (Math.abs(cc._spot.x - this.x) + Math.abs(cc._spot.y - this.y)) > 16) {
          cc._spot = null;
          cc._spotMode = '';
        }
      }
      return 'ok';
    },

    stepGravetenderCustodyLoop(world, npcs, log = null) {
      if (!world || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      const T = Sim.CONFIG.TILES;
      const emitLog = typeof log === 'function' ? log : world.log;

      // 0. v3.5.1 Watchdog: reconcile ghost/stalled/blizzard-looping carried corpse immediately
      if (this.carryingCorpse) {
        const wRes = this.reconcileCarriedCorpseWatchdog(world, npcs, emitLog);
        if (wRes === 'cleared') return false;
        if (wRes === 'buried') return true;
      }

      // 1. Carrying a body to the morgue slab (Stage 3 -> Stage 4)
      if (this.carryingCorpse && this.carryingCorpse.mode === 'to_morgue') {
        const cc = this.carryingCorpse;
        if (!this.carryingCorpseId) this.carryingCorpseId = cc.victimId || cc.caseId || 1;
        const slab = world.findMorgueSlabForNpc ? world.findMorgueSlabForNpc(this) : null;
        const slabKey = slab ? ('slab:' + (slab.y * world.w + slab.x)) : '';
        if (slab && slab.tile && !slab.tile.morgueBody &&
            (!world.isTileUnlocked || world.isTileUnlocked(slab.x, slab.y)) &&
            !this.isBurialTargetOnCooldown(world, slabKey)) {
          const sd = Math.abs(slab.x - this.x) + Math.abs(slab.y - this.y);
          if (sd <= 1) {
            slab.tile.morgueBody = {
              caseId: cc.caseId || 0,
              victimId: cc.victimId || 0,
              victimName: cc.victimName,
              victimAge: cc.victimAge || 20,
              victimGen: cc.victimGen || 1,
              killerId: cc.killerId || 0,
              deathCause: cc.deathCause || '',
              woundType: cc.woundType || 'oldAge',
              poisonBrewedById: cc.poisonBrewedById || 0,
              poisonDoseTick: cc.poisonDoseTick || 0,
              tickCreated: cc.tickCreated || world.tickCount,
              isNaturalCorpse: Boolean(cc.isNaturalCorpse),
              isPariah: Boolean(cc.isPariah),
              placedTick: world.tickCount,
              progress: 0,
              stage: 'autopsying',
              slabX: slab.x,
              slabY: slab.y
            };
            const linkedCs = cc.caseId > 0 && world.getCorpseRecordByCaseId ? world.getCorpseRecordByCaseId(cc.caseId) : world.getCorpseRecordByName(cc.victimName);
            if (linkedCs) {
              linkedCs.custodyStage = 'autopsying';
              linkedCs.slabX = slab.x;
              linkedCs.slabY = slab.y;
            }
            const lc = cc.caseId > 0 && world.getCaseById ? world.getCaseById(cc.caseId) : null;
            if (lc) lc.custodyStage = 'autopsying';
            if (this.setCarryingCorpse) this.setCarryingCorpse(null);
            else { this.carryingCorpse = null; this.carryingCorpseId = 0; }
            this._lastGravetenderVocationTick = world.tickCount;
            this.action = `Laid ${cc.victimName} on morgue slab`;
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, slab.x, slab.y)) {
            cc._haulFailTicks = 0;
            this.action = `Hauling ${cc.victimName}'s remains to Morgue Slab`;
            return true;
          }
          this.cooldownBurialTarget(world, slabKey, 240);
          if (world.logTaskBlocked) {
            const stL = world.inBounds(slab.x, slab.y) && world.grid[slab.y][slab.x];
            const isLk = Boolean((stL && stL.frontierLocked) || (world.isTileUnlocked && !world.isTileUnlocked(slab.x, slab.y)));
            world.logTaskBlocked(this, `haul ${cc.victimName} to morgue slab`, isLk ? 'frontier_locked' : 'unreachable', isLk ? 'morgue slab in locked frontier' : 'morgue slab unreachable', [slab.x, slab.y]);
          }
          this.clearBurialTaskLock('corpse');
        }
        // Fallback if no empty slab exists or unreachable: complete coroner report first & switch to direct burial so case never softlocks!
        this.completeMorgueAutopsy(world, npcs, null, cc, emitLog);
        this._morgueSlabRetryUntil = Math.max(this._morgueSlabRetryUntil || 0, world.tickCount + 240);
        cc.mode = 'to_burial';
      }

      // 2. Carrying a released body to Cemetery / Homestead / Outskirts (Stage 5 Burial Procession)
      if (this.carryingCorpse && this.carryingCorpse.mode === 'to_burial') {
        const cc = this.carryingCorpse;
        if (!this.carryingCorpseId) this.carryingCorpseId = cc.victimId || cc.caseId || 1;
        const hasConsecratedCem = Boolean(world.hasConsecratedCemetery && world.hasConsecratedCemetery());
        let spot = cc._spot;
        let mode = cc._spotMode || '';
        if (mode === 'hallowed' && !hasConsecratedCem) {
          spot = null;
          mode = '';
        }
        if (spot && world.inBounds(spot.x, spot.y)) {
          const st = world.grid[spot.y][spot.x];
          const spotKeyCheck = 'spot:' + (spot.y * world.w + spot.x);
          if (!st || st.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(spot.x, spot.y)) ||
              this.isBurialTargetOnCooldown(world, spotKeyCheck) ||
              st.isIndoors || st.onFire || (st.type !== T.GRASS && st.type !== T.DIRT && st.type !== T.ASH)) {
            spot = null;
          }
        } else {
          spot = null;
        }
        if (!spot) {
          const deadNpcRef = (cc.victimId > 0 && npcs) ? npcs[cc.victimId - 1] : null;
          const deadEstId = cc.homeEstateId > 0
            ? cc.homeEstateId
            : ((deadNpcRef && deadNpcRef.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(deadNpcRef.homeRoomId) : 0);
          if (deadEstId > 0) cc.homeEstateId = deadEstId;

          if (cc.isPariah && world.findPariahFringeSpot) {
            const pSpot = world.findPariahFringeSpot(this.x, this.y, npcs);
            if (pSpot && (!cc._avoidDistantCemetery || (Math.abs(pSpot.x - this.x) + Math.abs(pSpot.y - this.y)) <= 16)) {
              spot = pSpot;
              mode = 'pariah';
            }
          } else if (hasConsecratedCem && world.findOpenCemeterySlot && !cc._avoidDistantCemetery) {
            const cSpot = world.findOpenCemeterySlot();
            if (cSpot) {
              spot = cSpot;
              mode = 'hallowed';
            }
          }
          if (!spot && !cc.isPariah && deadEstId > 0 && world.findHomesteadGraveSpot) {
            const hSpot = world.findHomesteadGraveSpot(deadEstId, this.x, this.y);
            if (hSpot && (!cc._avoidDistantCemetery || (Math.abs(hSpot.x - this.x) + Math.abs(hSpot.y - this.y)) <= 16)) {
              spot = hSpot;
              mode = 'homestead';
            }
          }
          if (!spot && world.findOutskirtsBurialSpot && !cc._avoidDistantCemetery) {
            const oSpot = world.findOutskirtsBurialSpot(this.x, this.y, npcs);
            if (oSpot) {
              spot = oSpot;
              mode = 'outskirts';
            }
          }
          if (!spot) {
            spot = this.findEmergencyBurialSpot ? this.findEmergencyBurialSpot(world, 12) : { x: this.x, y: this.y };
            mode = cc.isPariah ? 'pariah' : 'wayside';
          }
          cc._spot = spot;
          cc._spotMode = mode;
        }
        this.setBurialTaskLock(world, 'corpse', cc.caseId || cc.victimId || 1, 260, spot.x, spot.y);
        const bd = Math.abs(spot.x - this.x) + Math.abs(spot.y - this.y);
        if (bd <= 6 && (!world.activeFuneral || world.activeFuneral.victimName !== cc.victimName)) {
          world.activeFuneral = { x: spot.x, y: spot.y, victimName: cc.victimName, victimId: cc.victimId || 0, untilTick: world.tickCount + 95 };
        }
        if (bd <= 1) {
          if (this.x === spot.x && this.y === spot.y) this.stepToSafeNeighbor(world);
          world.setTile(spot.x, spot.y, T.MEMORIAL, null, this);
          const cTile = world.grid[spot.y][spot.x];
          cTile.memorialFor = cc.victimName;
          cTile.burialKind = mode;
          cTile.isConsecrated = (mode === 'hallowed');
          cTile.homesteadEstateId = (mode === 'homestead') ? (cc.homeEstateId || 0) : 0;
          cTile.memorial = {
            deceasedId: cc.victimId || 0,
            name: cc.victimName,
            ageDays: cc.victimAge || 20,
            gen: cc.victimGen || 1,
            cause: cc.woundType || 'oldAge',
            day: world.day,
            erectedBy: this.name,
            burialKind: mode,
            isPariah: Boolean(cc.isPariah)
          };
          if (world.honoredNames) world.honoredNames[cc.victimName] = true;
          const linkedCs = cc.caseId > 0 && world.getCorpseRecordByCaseId ? world.getCorpseRecordByCaseId(cc.caseId) : world.getCorpseRecordByName(cc.victimName);
          if (linkedCs) linkedCs.custodyStage = 'buried';
          const burCase = cc.caseId > 0 && world.getCaseById ? world.getCaseById(cc.caseId) : null;
          if (burCase) burCase.custodyStage = 'buried';
          if (world.markCorpseRemovedByName) world.markCorpseRemovedByName(cc.victimName);
          world.stats.memorials = (world.stats.memorials || 0) + 1;
          if (mode === 'hallowed') world.stats.consecratedCairns = (world.stats.consecratedCairns || 0) + 1;
          else if (mode === 'homestead') world.stats.homesteadCairns = (world.stats.homesteadCairns || 0) + 1;
          else if (mode === 'pariah') world.stats.pariahCairns = (world.stats.pariahCairns || 0) + 1;
          world.activeFuneral = { x: spot.x, y: spot.y, victimName: cc.victimName, victimId: cc.victimId || 0, untilTick: world.tickCount + 90 };
          if (this.setCarryingCorpse) this.setCarryingCorpse(null);
          else { this.carryingCorpse = null; this.carryingCorpseId = 0; }
          this.pendingMemorial = null;
          this.clearBurialTaskLock('corpse');
          if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'burial');
          this.action = this.getCorpseBurialActionLabel(cc.victimName, mode, true);
          this.addJournal(world, `Interred ${cc.victimName} after morgue duties`);
          this.say(`Rest in peace, ${cc.victimName}.`, 'social', true, mode === 'hallowed' ? 'Interred remains at the cemetery' : 'Raised a burial cairn');
          if (emitLog) {
            const locStr = mode === 'hallowed'
              ? 'the consecrated Civic Cemetery'
              : (mode === 'homestead' ? 'the family homestead grave' : (mode === 'pariah' ? 'the wild fringe' : 'the outskirts burial ground'));
            emitLog(`BURIAL: Undertaker ${this.name} interred ${cc.victimName} at ${locStr} (${spot.x},${spot.y}).`, 'life', { pos: [spot.x, spot.y], npcId: this.id });
          }
          this._didStationaryWork = true;
          this.moveCooldown = 5;
          return true;
        }
        if (this.moveAdjacentTo(world, spot.x, spot.y)) {
          cc._burialFailTicks = 0;
          this.action = this.getCorpseBurialActionLabel(cc.victimName, mode, false);
          return true;
        }
        const badSpotKey = 'spot:' + (spot.y * world.w + spot.x);
        this.cooldownBurialTarget(world, badSpotKey, 240);
        if (world.logTaskBlocked) {
          const bTile = world.inBounds(spot.x, spot.y) && world.grid[spot.y][spot.x];
          const isLk = Boolean((bTile && bTile.frontierLocked) || (world.isTileUnlocked && !world.isTileUnlocked(spot.x, spot.y)));
          world.logTaskBlocked(this, `bury ${cc.victimName}`, isLk ? 'frontier_locked' : 'unreachable', isLk ? 'burial plot in locked frontier' : 'burial plot unreachable', [spot.x, spot.y]);
        }
        if (this.blacklistTarget) this.blacklistTarget(world, spot.x, spot.y, 240);
        cc._spot = null;
        cc._spotMode = '';
        cc._burialFailTicks = (cc._burialFailTicks || 0) + 1;
        cc._totalBurialFails = (cc._totalBurialFails || 0) + 1;
        if (cc._totalBurialFails >= 5) {
          return this.performEmergencyCorpseBurial(world, npcs, cc, emitLog, 'repeated_burial_failures');
        }
        if (cc._burialFailTicks >= 2) {
          this.clearBurialTaskLock('corpse');
          cc._burialFailTicks = 0;
        }
        return false;
      }

      if (this.calling !== 'Gravetender') return false;

      // 3. Priority leftover-job pass: finish any unclaimed corpse on an abandoned slab or own occupied Morgue Slab (Stage 4 Autopsy -> Released for Burial)
      let slab = (world.findUnclaimedOccupiedMorgueSlab ? world.findUnclaimedOccupiedMorgueSlab(this, npcs) : null) ||
        (world.findMorgueSlabForNpc ? world.findMorgueSlabForNpc(this) : null);
      if (slab && slab.tile && slab.tile.morgueBody) {
        const s3Key = 'slab:' + (slab.y * world.w + slab.x);
        const slabReachOk = (!world.isTileUnlocked || world.isTileUnlocked(slab.x, slab.y)) &&
                            !this.isBurialTargetOnCooldown(world, s3Key);
        if (slabReachOk) {
          if (!slab.tile.morgueOwnerId || !world.isSpecialistPropOwnerActive ||
              !world.isSpecialistPropOwnerActive(T.MORGUE_SLAB, slab.tile.morgueOwnerId)) {
            slab.tile.morgueOwnerId = this.id;
            slab.tile.morgueOwnerName = this.name;
            slab.tile.orphanedSinceTick = 0;
          }
          const mb = slab.tile.morgueBody;
          const sd = Math.abs(slab.x - this.x) + Math.abs(slab.y - this.y);
          if (sd > 1) {
            if (this.moveAdjacentTo(world, slab.x, slab.y)) {
              this.setBurialTaskLock(world, 'corpse', mb.caseId || mb.victimId || 1, 260, slab.x, slab.y);
              this.action = mb.stage === 'released_for_burial'
                ? `Heading to retrieve ${mb.victimName} for burial`
                : `Heading to morgue slab (${mb.victimName})`;
              return true;
            }
            this.cooldownBurialTarget(world, s3Key, 240);
            if (this.blacklistTarget) this.blacklistTarget(world, slab.x, slab.y, 240);
            this.clearBurialTaskLock('corpse');
          } else if (mb.stage === 'autopsying') {
            this.setBurialTaskLock(world, 'corpse', mb.caseId || mb.victimId || 1, 260, slab.x, slab.y);
            this._lastGravetenderVocationTick = world.tickCount;
            mb.progress = (mb.progress || 0) + 4;
            const req = mb.isNaturalCorpse ? 52 : 100;
            if (mb.progress >= req) {
              this.completeMorgueAutopsy(world, npcs, slab.tile, mb, emitLog);
            } else {
              this.action = mb.isNaturalCorpse
                ? `Preparing ${mb.victimName} for burial`
                : `Performing autopsy on ${mb.victimName}`;
            }
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          } else if (mb.stage === 'released_for_burial') {
            slab.tile.morgueBody = null;
            const hasCemNow = Boolean(world.hasConsecratedCemetery && world.hasConsecratedCemetery());
            const initMode = mb.isPariah ? 'pariah' : (hasCemNow ? 'hallowed' : 'outskirts');
            const carryNext = { ...mb, mode: 'to_burial', _spot: null, _spotMode: '' };
            if (this.setCarryingCorpse) this.setCarryingCorpse(carryNext, world);
            else { this.carryingCorpse = carryNext; this.carryingCorpseId = mb.victimId || mb.caseId || 1; }
            this.setBurialTaskLock(world, 'corpse', mb.caseId || mb.victimId || 1, 260, this.x, this.y);
            this.action = this.getCorpseBurialActionLabel(mb.victimName, initMode, false);
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
        }
      }

      // 4. Collect 'awaiting_pickup' or discovered natural corpses (Stage 3 Pickup)
      if (!world.crimeScenes || world.crimeScenes.length === 0) return false;
      const activeLock = this.getActiveBurialTaskLock(world, npcs);
      const lockTargetId = (activeLock && activeLock.type === 'corpse') ? activeLock.targetId : 0;
      const scanOrder = lockTargetId > 0 ? [true, false] : [false];
      for (let pass = 0; pass < scanOrder.length; pass++) {
        const matchLockOnly = scanOrder[pass];
        for (let i = 0; i < world.crimeScenes.length; i++) {
          const cs = world.crimeScenes[i];
          if (!cs || cs.bodyRemoved || cs.carrierId > 0 || cs.custodyStage === 'buried') continue;
          const csLockKey = cs.id || cs.victimId || 1;
          if (matchLockOnly && cs.id !== lockTargetId && cs.victimId !== lockTargetId) continue;
          if (world.isCorpseClaimedByOtherGravetender && world.isCorpseClaimedByOtherGravetender(cs, this.id, npcs)) continue;
          if (world.honoredNames && world.honoredNames[cs.victimName]) continue;
          const noWatchInspector = (cs.custodyStage === 'reported' || cs.custodyStage === 'scene_secured') &&
            world.hasReachableInspectorForScene && !world.hasReachableInspectorForScene(cs.x, cs.y, npcs);
          const ready = cs.custodyStage === 'awaiting_pickup' || noWatchInspector || (cs.isNaturalCorpse && cs.discovered);
          if (!ready) continue;
          if (!world.inBounds(cs.x, cs.y)) continue;
          if (world.isTileUnlocked && !world.isTileUnlocked(cs.x, cs.y)) continue;
          if (this.isBurialTargetOnCooldown(world, 'corpse:' + csLockKey)) continue;
          if (world.hasAnyRiverBridge && !world.hasAnyRiverBridge() &&
              world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, cs.x, cs.y)) {
            continue;
          }
          if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, cs.x, cs.y)) continue;

          // If housed without a Morgue Slab yet and an unlawful homicide awaits pickup (fresh < 260 ticks), craft home Morgue Slab first (with retry cooldown)!
          if (!slab && !cs.isNaturalCorpse && this.homeRoomId > 0 &&
              !(cs.fieldExamProgress > 0) &&
              world.tickCount >= (this._morgueSlabRetryUntil || 0) &&
              (world.tickCount - (cs.tickCreated || 0)) < 260 &&
              this.tryCraftMorgueSlab && this.tryCraftMorgueSlab(world, npcs, log)) {
            return true;
          }
          slab = world.findMorgueSlabForNpc ? world.findMorgueSlabForNpc(this) : null;

          const chebD = Math.max(Math.abs(cs.x - this.x), Math.abs(cs.y - this.y));
          if (this._corpsePickupTargetId !== cs.id) {
            this._corpsePickupTargetId = cs.id;
            this._corpsePickupBestDist = chebD;
            this._corpsePickupStallTicks = 0;
          } else if (chebD < this._corpsePickupBestDist) {
            this._corpsePickupBestDist = chebD;
            this._corpsePickupStallTicks = 0;
          } else {
            this._corpsePickupStallTicks = (this._corpsePickupStallTicks || 0) + 1;
          }

          const stalledTooLong = (this._corpsePickupStallTicks || 0) >= 24;
          if (chebD > 1 && !(stalledTooLong && chebD <= 2)) {
            if (!stalledTooLong && this.moveAdjacentTo(world, cs.x, cs.y)) {
              this.setBurialTaskLock(world, 'corpse', csLockKey, 260, cs.x, cs.y);
              this.action = `Heading to collect ${cs.victimName}'s remains`;
              return true;
            }
            this.cooldownBurialTarget(world, 'corpse:' + csLockKey, 240);
            if (world.logTaskBlocked) {
              const cTile = world.inBounds(cs.x, cs.y) && world.grid[cs.y][cs.x];
              const isLk = Boolean((cTile && cTile.frontierLocked) || (world.isTileUnlocked && !world.isTileUnlocked(cs.x, cs.y)));
              world.logTaskBlocked(this, `collect ${cs.victimName}'s remains`, isLk ? 'frontier_locked' : 'unreachable', isLk ? 'remains in locked frontier' : 'remains unreachable', [cs.x, cs.y]);
            }
            if (this.blacklistTarget) this.blacklistTarget(world, cs.x, cs.y, 240);
            cs._unreachableCount = (cs._unreachableCount || 0) + 1;
            this._corpsePickupTargetId = 0;
            this._corpsePickupStallTicks = 0;
            if (lockTargetId === cs.id || lockTargetId === cs.victimId) {
              this.clearBurialTaskLock('corpse');
            }
            if (cs._unreachableCount >= 3 && world.findNearestPassableCorpseTile) {
              const np = world.findNearestPassableCorpseTile(cs.x, cs.y);
              if (np && (np.x !== cs.x || np.y !== cs.y)) {
                const oldTile = world.grid[cs.y][cs.x];
                if (oldTile && oldTile.crimeScene === cs) oldTile.crimeScene = null;
                cs.x = np.x;
                cs.y = np.y;
                world.grid[np.y][np.x].crimeScene = cs;
                cs._unreachableCount = 0;
              }
            }
            continue;
          }
          this._corpsePickupTargetId = 0;
          this._corpsePickupStallTicks = 0;
          if (!cs.claimedByGravetenderId) cs.claimedByGravetenderId = this.id;
          this.setBurialTaskLock(world, 'corpse', csLockKey, 260, cs.x, cs.y);

          // Brief initial on-scene wound inspection (autopsy_clue) before physically lifting an unlawful homicide corpse!
          const activeCase = (!cs.isNaturalCorpse && cs.id > 0 && world.getCaseById) ? world.getCaseById(cs.id) : null;
          if (activeCase && !activeCase.resolved && (!activeCase.investigatedBy || !activeCase.investigatedBy[this.id])) {
            cs._initialInspectTicks = (cs._initialInspectTicks || 0) + 6;
            if (cs._initialInspectTicks < 12) {
              this._lastGravetenderVocationTick = world.tickCount;
              this.action = `Examining wounds on ${cs.victimName}`;
              this._didStationaryWork = true;
              this.moveCooldown = 2;
              return true;
            }
            // Run initial scene inspection (`autopsy_clue` / corrupt `evidence_scrubbed`) once before lifting!
            if (this.stepInvestigateMurder) {
              this.stepInvestigateMurder(world, npcs, emitLog);
            } else if (activeCase.investigatedBy) {
              activeCase.investigatedBy[this.id] = 1;
            }
          }

          const hasEmptySlab = Boolean(slab && slab.tile && !slab.tile.morgueBody);
          const deadNpc = (cs.victimId > 0 && npcs) ? npcs[cs.victimId - 1] : null;
          const deadHomeEstId = (deadNpc && deadNpc.homeRoomId > 0 && world.getEstateIdForRoom)
            ? world.getEstateIdForRoom(deadNpc.homeRoomId)
            : 0;
          const isPariah = Boolean(deadNpc && (deadNpc.wasCondemned || deadNpc.isExiled));

          if (!hasEmptySlab) {
            // Homeless Day 1-2 fallback: field examination right at (cs.x, cs.y)
            cs.fieldExamProgress = (cs.fieldExamProgress || 0) + 4;
            const req = cs.isNaturalCorpse ? 40 : 90;
            if (cs.fieldExamProgress < req) {
              this._lastGravetenderVocationTick = world.tickCount;
              this.action = cs.isNaturalCorpse
                ? `Preparing ${cs.victimName} for burial`
                : `Performing field autopsy on ${cs.victimName}`;
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
            const fieldBody = {
              caseId: cs.id || 0,
              victimId: cs.victimId || 0,
              victimName: cs.victimName,
              victimAge: cs.victimAge || (deadNpc ? Math.floor(deadNpc.ageDays) : 20),
              victimGen: cs.victimGen || (deadNpc ? deadNpc.gen : 1),
              killerId: cs.killerId || 0,
              deathCause: cs.deathCause || '',
              woundType: cs.woundType || 'oldAge',
              poisonBrewedById: cs.poisonBrewedById || 0,
              poisonDoseTick: cs.poisonDoseTick || 0,
              tickCreated: cs.tickCreated || world.tickCount,
              homeEstateId: deadHomeEstId,
              isNaturalCorpse: Boolean(cs.isNaturalCorpse),
              isPariah
            };
            this.completeMorgueAutopsy(world, npcs, null, fieldBody, emitLog);
            cs.custodyStage = 'released_for_burial';
            if (activeCase) activeCase.custodyStage = 'released_for_burial';
            cs.bodyRemoved = true;
            cs.carrierId = this.id;
            const hasCemNow = Boolean(world.hasConsecratedCemetery && world.hasConsecratedCemetery());
            const initMode = isPariah ? 'pariah' : (hasCemNow ? 'hallowed' : (deadHomeEstId > 0 ? 'homestead' : 'outskirts'));
            const carryBurial = { ...fieldBody, mode: 'to_burial', _spot: null, _spotMode: '' };
            if (this.setCarryingCorpse) this.setCarryingCorpse(carryBurial, world);
            else { this.carryingCorpse = carryBurial; this.carryingCorpseId = cs.victimId || cs.id || 1; }
            this.setBurialTaskLock(world, 'corpse', csLockKey, 260, this.x, this.y);
            this.action = this.getCorpseBurialActionLabel(cs.victimName, initMode, false);
            return true;
          }

          // Standard Morgue Slab Transport (Stage 3 -> Stage 4)
          cs.custodyStage = 'in_transit';
          cs.bodyRemoved = true;
          cs.carrierId = this.id;
          if (activeCase) activeCase.custodyStage = 'in_transit';
          const carryMorgue = {
            caseId: cs.id || 0,
            victimId: cs.victimId || 0,
            victimName: cs.victimName,
            victimAge: cs.victimAge || (deadNpc ? Math.floor(deadNpc.ageDays) : 20),
            victimGen: cs.victimGen || (deadNpc ? deadNpc.gen : 1),
            killerId: cs.killerId || 0,
            deathCause: cs.deathCause || '',
            woundType: cs.woundType || 'oldAge',
            poisonBrewedById: cs.poisonBrewedById || 0,
            poisonDoseTick: cs.poisonDoseTick || 0,
            tickCreated: cs.tickCreated || world.tickCount,
            homeEstateId: deadHomeEstId,
            isNaturalCorpse: Boolean(cs.isNaturalCorpse),
            isPariah,
            mode: 'to_morgue',
            _haulFailTicks: 0,
            _spot: null,
            _spotMode: ''
          };
          if (this.setCarryingCorpse) this.setCarryingCorpse(carryMorgue, world);
          else { this.carryingCorpse = carryMorgue; this.carryingCorpseId = cs.victimId || cs.id || 1; }
          this.setBurialTaskLock(world, 'corpse', csLockKey, 260, slab.x, slab.y);
          this._lastGravetenderVocationTick = world.tickCount;
          this.action = `Hauling ${cs.victimName}'s remains to Morgue Slab`;
          this.say(`Taking ${cs.victimName} to the morgue slab.`, 'thought', true, 'Hauling remains to Morgue Slab');
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
      }
      return false;
    }
  });
})();
