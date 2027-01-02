// src/npc_crime.js — Dark Urges, Murder, Arson, Theft, Combat, Forensics & Outcast Exile
(() => {
  const { DIRS_4, DIRS_8 } = Sim.NPCHelpers;
  const _crimeRiskBuf = {
    witnesses: 0,
    watchmen: 0,
    inquisitors: 0,
    totalRisk: 0,
    closestWatchDist: 999
  };
  const _poachRiskOut = {
    blocked: false,
    watchmen: 0,
    hunters: 0,
    witnesses: 0,
    isNight: false
  };

  const CRIME_BARKS_JAIL_HUNGRY = Object.freeze([
    'Guard! Any rations, or are we doing intermittent fasting?',
    'The food in here is a crime against humanity.',
    'Guard! Any rations for the cell?!'
  ]);
  const CRIME_BARKS_JAIL_WAIT = Object.freeze([
    'I demand a recount.',
    'Counting bricks... yep, still 47.',
    'Note to self: next time, run faster.',
    'Counting the hours behind iron bars...'
  ]);
  const CRIME_BARKS_THIEF_ENVY = Object.freeze([
    "Look, nobody was watching it.",
    'Just borrowing this indefinitely.',
    "Three rooms and a full pantry... they won't miss a bit."
  ]);
  const CRIME_BARKS_GUARD_ALERT = Object.freeze([
    'Guard!! Thief!!',
    'Not on my shift! Thief!!'
  ]);
  Object.assign(Sim.NPC.prototype, {

  recordBrawlWin(world) {
    this._brawlWins = (this._brawlWins || 0) + 1;
    if (this._brawlWins >= 3 && !this.hasTrait('brawler') && !this.hasTrait('pacifist') &&
        this.getStage() !== 'Child' && this.awakenTraumaTrait) {
      this.awakenTraumaTrait('brawler', world, 'Hardened by winning repeated village brawls', { triggerType: 'brawl_wins', wins: this._brawlWins });
    }
  },
  getSuspicion(caseId, suspectId) {
    const table = this.suspicion[caseId];
    return table ? (table[suspectId] || 0) : 0;
  },

  setDirectSuspicion(caseId, suspectId, val, anchorReason = 'eyewitness') {
    if (!caseId || !suspectId || suspectId === this.id) return;
    const world = this._world;
    if (val > 0 && world && world.hasJailAlibiForCase && world.hasJailAlibiForCase(caseId, suspectId)) return;
    if (!this.suspicion[caseId]) this.suspicion[caseId] = Object.create(null);
    // v1.2.1: 'Iron Law' Reeve intimidates [Coward] witnesses from openly accusing the Reeve until non-coward investigators rally hard physical proof!
    if (world && world.council && world.council.formed &&
        world.council.regime === 'Iron Law' && suspectId === world.council.reeveId &&
        this.hasTrait('coward')) {
      const existingHard = world.getCaseAnchors ? world.getCaseAnchors(caseId, suspectId) : [];
      if (existingHard.length === 0) {
        this.suspicion[caseId][suspectId] = Math.min(0.42, Math.max(0, val));
        if (this.thoughtCooldown <= 0) {
          this.say('If I accuse the Mayor, I am dead... keep quiet!', 'warn', false, 'Coward intimidated by Iron Law Mayor!');
        }
        return;
      }
    }
    if (world && anchorReason && val > 0) {
      world.recordCaseAnchor(caseId, suspectId, anchorReason);
    }
    this.suspicion[caseId][suspectId] = Math.max(0, Math.min(1.0, val));
  },

  addSuspicion(caseId, suspectId, delta, anchorReason = null) {
    if (!caseId || !suspectId || suspectId === this.id) return;
    const npcs = this._npcs;
    const world = this._world;
    if (delta > 0 && world && world.hasJailAlibiForCase && world.hasJailAlibiForCase(caseId, suspectId)) return;
    let suspect = null;
    if (npcs) {
      suspect = npcs[suspectId - 1];
      if (!suspect || !suspect.alive || suspect.getStage() === 'Child') return;
    }

    const isHardReason = Boolean(world && anchorReason && world.isHardAnchorReason && world.isHardAnchorReason(anchorReason));

    // v1.2.1: Under 'Iron Law', [Coward] villagers are too terrified to accuse or spread rumors against the seated Reeve
    // unless non-coward investigators have already logged hard physical forensics on the case!
    if (world && world.council && world.council.formed &&
        world.council.regime === 'Iron Law' && suspectId === world.council.reeveId &&
        this.hasTrait('coward') && delta > 0) {
      const existingAnchors = world.getCaseAnchors ? world.getCaseAnchors(caseId, suspectId) : [];
      let hasPhysicalProof = false;
      for (let i = 0; i < existingAnchors.length; i++) {
        if (existingAnchors[i] !== 'zealot_doomsayer_panic' && existingAnchors[i] !== 'spotted_near_crime_scene') {
          hasPhysicalProof = true;
          break;
        }
      }
      if (!hasPhysicalProof) {
        if (!this.suspicion[caseId]) this.suspicion[caseId] = Object.create(null);
        const curS = this.suspicion[caseId][suspectId] || 0;
        if (!isHardReason) {
          if (this.thoughtCooldown <= 0 && Math.random() < 0.25 && suspect) {
            this.say(`Too afraid of Mayor ${suspect.name} to repeat such whispers...`, 'warn', false);
          }
          return;
        }
        this.suspicion[caseId][suspectId] = Math.min(0.42, curS + delta * 0.35);
        return;
      }
    }

    // Loyal villagers refuse unverified hearth rumors against their Partner or Best Friend!
    if (this.hasTrait('loyal') && delta > 0 && !isHardReason) {
      if (this.partnerId === suspectId || this.getTrust(suspectId) >= 0.60) return;
    }

    if (world && anchorReason && delta > 0) {
      world.recordCaseAnchor(caseId, suspectId, anchorReason);
    }

    if (!this.suspicion[caseId]) this.suspicion[caseId] = Object.create(null);
    let modDelta = delta;
    if (delta > 0 && !isHardReason && delta < 0.50) {
      const tr = this.getTrust(suspectId);
      if (this.partnerId === suspectId || tr > 0.65) modDelta *= 0.42;
      else if (tr < -0.25) modDelta *= 1.28;

      // Social Alibi Cover (Hearth Priest -35%, Healer -30%, Watchman/Gravetender -15%, Drifter +30%) & Scapegoat (+35%)!
      // v1.4.2: Stripped (0% shield) if target's dark trait has been publicly exposed OR investigator is an honest ✦ Sleuth!
      if (suspect) {
        const cDef = Sim.CALLINGS && Sim.CALLINGS[suspect.calling];
        const isExposed = Boolean(suspect.exposedDarkTraits && suspect.exposedDarkTraits.length > 0);
        const sleuthPierces = this.geniusRole === 'Sleuth' && (!this.isBornCorruptGenius || !this.isBornCorruptGenius());
        if (cDef && typeof cDef.rumorSuspMod === 'number') {
          if (cDef.rumorSuspMod >= 1.0 || (!isExposed && !sleuthPierces)) {
            modDelta *= cDef.rumorSuspMod;
          }
        }
        if (suspect.hasTrait && suspect.hasTrait('scapegoat')) {
          modDelta *= 1.35;
        }
      }
    }
    const prev = this.suspicion[caseId][suspectId] || 0;
    let next = Math.max(0, Math.min(1.0, prev + modDelta));

    // v1.0.2: Pure hearth gossip & minor weapon_match modifiers soft-cap at 0.58 unless a HARD forensic/behavioral anchor exists!
    const hasHardAnchor = isHardReason || Boolean(world && world.hasCaseAnchor && world.hasCaseAnchor(caseId, suspectId));
    if (delta > 0 && !hasHardAnchor) {
      const cap = Math.max(prev, 0.58);
      if (next > cap) next = cap;
    }

    this.suspicion[caseId][suspectId] = next;
  },

  // v2.8.13: Deterministic outcast desperation tier (0 = Cautious, 1 = Bold Raider, 2 = Nothing Left to Lose)
  getOutcastDesperationTier() {
    const psyche = this.psyche !== undefined ? this.psyche : 72;
    const hunger = this.hunger !== undefined ? this.hunger : 80;
    const warmth = this.warmth !== undefined ? this.warmth : 80;
    if (psyche < 25 || hunger < 20 || warmth < 22) return 2;
    if (psyche < 50 || hunger < 42 || warmth < 42) return 1;
    return 0;
  },

  canExileApproachTown(world, npcs) {
    if (!this.isExiled) return true;
    if (this.getOutcastDesperationTier() >= 1) return true;
    if ((this.squatEstateId || 0) > 0) return true;
    const isNight = world.hour >= 20.5 || world.hour < 5.0;
    if (isNight && this.hunger < 25) return true;
    const stormOrFreeze = isNight || world.weather === 'Snow' || world.weather === 'Rain' || this.warmth < 48;
    if (stormOrFreeze && world.estates && world.estates.length > 0) {
      for (let e = 0; e < world.estates.length; e++) {
        const eid = world.estates[e].id;
        if (world.countEstateAdults && world.countEstateAdults(eid, npcs) === 0) {
          return true;
        }
      }
    }
    if (this.hasTrait('vengeful') && this.vendettaTargetId > 0 && this.murderCooldown <= 0 && npcs) {
      const vt = npcs[this.vendettaTargetId - 1];
      if (vt && !vt.isOffMapOrOut(world) && !vt.isImprisoned) return true;
    }
    return false;
  },

  stepExileBufferRetreat(world, npcs) {
    if (this.isOffMapOrOut(world)) return false;
    if (this.isExiled && this.homeRoomId <= 0 && this.tryIllicitSquat &&
        (world.weather === 'Snow' || world.weather === 'Rain' || (world.isNightDark && world.isNightDark()) || this.warmth < 48 || this.hunger < 38)) {
      if (this.tryIllicitSquat(world, npcs, null)) return true;
    }
    if (!this.isExiled || this.canExileApproachTown(world, npcs)) return false;
    const distToTown = world.minDistToClanTown ? world.minDistToClanTown(this.x, this.y, npcs) : 999;
    if (distToTown >= 16) return false;

    // Pick a stable outcast camp anchor >= 20 tiles from village hearths/cottages (preferring reachable same-bank outskirts if river isn't bridged)
    let ox = this.homeX;
    let oy = this.homeY;
    const curAnchorDist = world.minDistToClanTown ? world.minDistToClanTown(ox, oy, npcs) : 999;
    if (!world.inBounds(ox, oy) || !this.isPassableForPath(world.grid[oy][ox]) || curAnchorDist < 20 || this.isTargetBlacklisted(world, ox, oy)) {
      let bestScore = -9999;
      let bestX = -1;
      let bestY = -1;
      const ub = world.unlockedBounds || { minX: 0, minY: 0, maxX: world.w, maxY: world.h };
      const spanX = Math.max(1, (ub.maxX - ub.minX) - 6);
      const spanY = Math.max(1, (ub.maxY - ub.minY) - 6);
      for (let i = 0; i < 28; i++) {
        const tx = ub.minX + 3 + ((this.id * 13 + i * 19 + world.tickCount) % spanX);
        const ty = ub.minY + 3 + ((this.id * 7 + i * 11 + (world.tickCount >> 2)) % spanY);
        if (this.isTargetBlacklisted(world, tx, ty)) continue;
        const tt = world.grid[ty][tx];
        if (!this.isPassableForPath(tt) || tt.isIndoors) continue;
        const dTown = world.minDistToClanTown ? world.minDistToClanTown(tx, ty, npcs) : 25;
        if (dTown < 18) continue;
        const sameBankBonus = (world.isSameRiverBank && world.isSameRiverBank(this.x, this.y, tx, ty)) ? 18 : 0;
        const dMe = Math.abs(tx - this.x) + Math.abs(ty - this.y);
        const sc = Math.min(30, dTown) * 2 + sameBankBonus - dMe * 0.45;
        if (sc > bestScore) {
          bestScore = sc;
          bestX = tx;
          bestY = ty;
        }
      }
      if (bestX >= 0) {
        ox = bestX;
        oy = bestY;
        this.homeX = ox;
        this.homeY = oy;
      }
    }

    if (this._exileLogCd <= 0 && Sim.Logger) {
      this._exileLogCd = 180;
      Sim.Logger.record('EXILE', `Outcast ${this.name} retreated from village 16-tile perimeter (dist=${distToTown.toFixed(1)})`, {
        npc: this.name,
        npcId: this.id,
        pos: [this.x, this.y],
        retreatTo: [ox, oy],
        distToTown: +distToTown.toFixed(1),
        hunger: +this.hunger.toFixed(1)
      }, world);
    }

    if (world.inBounds(ox, oy) && (ox !== this.x || oy !== this.y)) {
      if (this.moveToward(world, ox, oy)) {
        this.action = 'Keeping clear of village perimeter';
        return true;
      }
      this.blacklistTarget(world, ox, oy, 150);
    }

    // Fallback: step directly toward whichever passable neighbor increases distance from village town centers!
    let awayX = -1;
    let awayY = -1;
    let bestAwayD = distToTown;
    for (let i = 0; i < 8; i++) {
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      if (world.grid[ny][nx].isIndoors) continue;
      const nd = world.minDistToClanTown ? world.minDistToClanTown(nx, ny, npcs) : 99;
      if (nd > bestAwayD) {
        bestAwayD = nd;
        awayX = nx;
        awayY = ny;
      }
    }
    if (awayX >= 0) {
      this._targetX = awayX;
      this._targetY = awayY;
      this.commitFootstep(world, awayX, awayY, 2);
      this.action = 'Keeping clear of village perimeter';
      return true;
    }
    return false;
  },

  getCrimeSightRanges(world, crimeX, crimeY, witnessNpc) {
    const isNight = Boolean(world && world.isNightDark && world.isNightDark());
    const lightVal = (world && world.getLightLevelAt) ? world.getLightLevelAt(crimeX, crimeY) : 0;
    const isLit = lightVal > 0;
    const keenEye = Boolean(
      witnessNpc && (witnessNpc.hasTrait('night_owl') || witnessNpc.hasTrait('inquisitor') || witnessNpc.calling === 'Watchman')
    );

    // Nighttime darkness shrinks sight radius UNLESS the crime tile is illuminated (lightGrid > 0 -> full daytime visibility + spotlight contrast!)
    if (isNight && !isLit) {
      return {
        isNight,
        isLit: false,
        lightVal: 0,
        eyeSight: keenEye ? 7 : 5,
        periphSight: (keenEye ? 10 : 8) + ((this.serialKillCount || 0) >= 3 ? 1 : 0),
        theftSight: (witnessNpc && witnessNpc.calling === 'Watchman') ? 6 : 4
      };
    }

    const brightBonus = (isNight && lightVal >= 110) ? 1 : 0;
    return {
      isNight,
      isLit,
      lightVal,
      eyeSight: (keenEye ? 8 : 7) + brightBonus,
      periphSight: (keenEye ? 12 : 10) + (isNight && isLit ? 2 : 0) + ((this.serialKillCount || 0) >= 3 ? 1 : 0),
      theftSight: (witnessNpc && witnessNpc.calling === 'Watchman') ? (8 + brightBonus) : ((isNight && isLit) ? 7 : 6)
    };
  },

  canSnuffLamps() {
    return this.hasTrait('bloodthirsty') ||
           this.hasTrait('night_owl') ||
           this.hasTrait('cold_blooded') ||
           this.hasTrait('covetous') ||
           this.hasTrait('vengeful') ||
           this.calling === 'Gravetender';
  },

  // v1.1.7 / v1.1.8: Deliberate Lamp Snuffing before a nighttime crime (capped at <= 2 lamps per hunt window to eliminate snuff<->stalk loops!)
  trySnuffLampBeforeCrime(world, npcs, crimeX, crimeY, victimId = 0) {
    if (!world || this.isOffMapOrOut(world) || !world.inBounds(crimeX, crimeY)) return false;
    if (!world.isNightDark || !world.isNightDark() || !world.snuffLampAt) return false;
    if (!this.canSnuffLamps()) return false;
    if (world.tickCount >= (this._snuffWindowUntil || 0)) {
      this.snuffedCountThisHunt = 0;
    }
    if ((this.snuffedCountThisHunt || 0) >= 2 || world.tickCount < (this._snuffGiveUpUntil || 0)) {
      return false;
    }
    if (world.getLightLevelAt(crimeX, crimeY) <= 0) return false;

    const T = Sim.CONFIG.TILES;
    const pg = world.porchLanternGrid;
    let bestLamp = null;
    let bestD = 999;

    const minY = Math.max(1, crimeY - 4);
    const maxY = Math.min(world.h - 2, crimeY + 4);
    const minX = Math.max(1, crimeX - 4);
    const maxX = Math.min(world.w - 2, crimeX + 4);

    for (let y = minY; y <= maxY; y++) {
      const rOff = y * world.w;
      for (let x = minX; x <= maxX; x++) {
        const t = world.grid[y][x];
        if (t.onFire) continue;
        const isLitPost = (t.type === T.TORCH_POST || t.type === T.STONE_BRAZIER) &&
                          (world.isLampPostActive ? world.isLampPostActive(x, y, rOff + x) : t.lampLit);
        const isLitPorch = pg && pg[rOff + x] === 1 && world.isPorchLanternActive(x, y, rOff + x);
        if (!isLitPost && !isLitPorch) continue;
        if (this.countWitnessesNear(npcs, x, y, victimId, 4, world) > 0) continue;

        const d = Math.abs(x - this.x) + Math.abs(y - this.y);
        if (d < bestD) {
          bestD = d;
          bestLamp = { x, y, isPorch: Boolean(isLitPorch) };
        }
      }
    }

    if (!bestLamp) {
      this._snuffGiveUpUntil = world.tickCount + 75;
      return false;
    }

    if (bestD <= 1) {
      if (world.snuffLampAt(bestLamp.x, bestLamp.y, this)) {
        this.snuffedCountThisHunt = (this.snuffedCountThisHunt || 0) + 1;
        this._snuffWindowUntil = world.tickCount + 180;
        if (this.snuffedCountThisHunt >= 2) {
          this._snuffGiveUpUntil = world.tickCount + 180;
        }
        this.action = 'Snuffing lantern';
        this._didStationaryWork = true;
        if (this.thoughtCooldown <= 0) {
          this.say('Out goes the lantern... let the dark hide my work.', 'danger', false, 'Secretly snuffed a lantern before a crime!');
        }
        if (Sim.Logger) {
          Sim.Logger.record('CRIME', `${this.name} (${this.calling}) snuffed ${bestLamp.isPorch ? 'porch lantern' : 'streetlamp'} at (${bestLamp.x},${bestLamp.y}) before striking`, {
            type: 'sabotage',
            subtype: 'snuff_lantern',
            actor: this.name,
            actorId: this.id,
            snuffedCountThisHunt: this.snuffedCountThisHunt,
            isPorch: bestLamp.isPorch,
            pos: [bestLamp.x, bestLamp.y]
          }, world);
        }
        this.moveCooldown = 2;
        return true;
      }
      this._snuffGiveUpUntil = world.tickCount + 90;
      return false;
    }

    if (this.moveAdjacentTo(world, bestLamp.x, bestLamp.y)) {
      this._snuffWindowUntil = Math.max(this._snuffWindowUntil || 0, world.tickCount + 90);
      this._activeIntentTag = 'sneak_sabotage';
      this.action = 'Creeping toward lantern...';
      return true;
    }
    this._snuffGiveUpUntil = world.tickCount + 90;
    return false;
  },

  canVillagerWitnessTheft(world, w, crimeX, crimeY, burgledRoomId = 0, burgledEstateId = 0) {
    if (!w || w === this || w.isOffMapOrOut(world) || w.isImprisoned || w.getStage() === 'Child') return false;
    const dist = Math.abs(w.x - crimeX) + Math.abs(w.y - crimeY);
    const isHomeowner = (burgledRoomId > 0 && w.homeRoomId === burgledRoomId) ||
      (burgledEstateId > 0 && w.homeRoomId > 0 && world.getEstateIdForRoom && world.getEstateIdForRoom(w.homeRoomId) === burgledEstateId);
    if (w.isSleeping && !isHomeowner) return false;
    const sightInfo = this.getCrimeSightRanges(world, crimeX, crimeY, w);
    const detectRange = isHomeowner ? 9 : sightInfo.theftSight;
    if (dist > detectRange) return false;
    if (isHomeowner) return true;
    const wCur = world.inBounds(w.x, w.y) ? world.grid[w.y][w.x] : null;
    const sameIndoorEstate = Boolean(
      burgledEstateId > 0 && wCur && wCur.isIndoors && wCur.roomId > 0 &&
      world.getEstateIdForRoom && world.getEstateIdForRoom(wCur.roomId) === burgledEstateId
    );
    if (sameIndoorEstate) return true;
    return !world.hasLineOfSight || world.hasLineOfSight(w.x, w.y, crimeX, crimeY);
  },

  countLineOfSightTheftWitnesses(world, npcs, crimeX, crimeY) {
    if (!world || !npcs) return 0;
    const crimeTile = world.inBounds(crimeX, crimeY) ? world.grid[crimeY][crimeX] : null;
    const burgledRoomId = (crimeTile && crimeTile.isIndoors) ? crimeTile.roomId : 0;
    const burgledEstateId = burgledRoomId > 0 && world.getEstateIdForRoom
      ? world.getEstateIdForRoom(burgledRoomId)
      : (world.getLotEstateAt ? world.getLotEstateAt(crimeX, crimeY) : 0);
    let count = 0;
    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (this.canVillagerWitnessTheft(world, w, crimeX, crimeY, burgledRoomId, burgledEstateId)) {
        count++;
      }
    }
    return count;
  },

  countImmediateThiefCautionWitnesses(world, npcs, crimeX, crimeY, maxRad = 2) {
    if (!world || !npcs) return 0;
    let count = 0;
    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (!w || w === this || w.isOffMapOrOut(world) || w.isImprisoned || w.isSleeping || w.getStage() === 'Child') continue;
      const d = Math.abs(w.x - crimeX) + Math.abs(w.y - crimeY);
      if (d > maxRad) continue;
      if (!world.hasLineOfSight || world.hasLineOfSight(this.x, this.y, w.x, w.y) || world.hasLineOfSight(crimeX, crimeY, w.x, w.y)) {
        count++;
      }
    }
    return count;
  },

  shouldPersonallyConfront(world, npcs, target, context = 'general') {
    if (this.calling === 'Watchman' && this.geniusRole !== 'Sleuth') return true;
    if (!world || !world.hasAvailableWatchman || !world.hasAvailableWatchman(npcs)) return true;
    if (target && target.combatTargetId === this.id) return true;
    if (this.hasTrait('brawler') || this.hasTrait('bloodthirsty')) return true;
    if (this.hasTrait('vengeful') && target &&
        (this.vendettaTargetId === target.id || this.getTrust(target.id) <= -0.55)) {
      return true;
    }
    if ((context === 'bedchamber' || context === 'larder') &&
        (this.hasTrait('paranoid') || this.hasTrait('hoarder'))) {
      return true;
    }
    return false;
  },

  alertWitnessesAndDefenders(world, npcs, victimId, crimeX, crimeY, isStorageRaid, log, vigId = 0) {
    let defendersRallied = false;
    let watchDispatched = false;
    let witnessesSpotted = 0;
    let firstWitness = null;
    let directWatchman = null;
    let directWatchmanD = 9999;
    const crimeTile = world.inBounds(crimeX, crimeY) ? world.grid[crimeY][crimeX] : null;
    const burgledRoomId = (isStorageRaid && crimeTile && crimeTile.isIndoors) ? crimeTile.roomId : 0;
    const burgledEstateId = burgledRoomId > 0 && world.getEstateIdForRoom
      ? world.getEstateIdForRoom(burgledRoomId)
      : (isStorageRaid && world.getLotEstateAt ? world.getLotEstateAt(crimeX, crimeY) : 0);

    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (!w || w === this || w.isOffMapOrOut(world) || w.isImprisoned) continue;
      const isHomeowner = (burgledRoomId > 0 && w.homeRoomId === burgledRoomId) ||
        (burgledEstateId > 0 && w.homeRoomId > 0 && world.getEstateIdForRoom && world.getEstateIdForRoom(w.homeRoomId) === burgledEstateId);
      if (!this.canVillagerWitnessTheft(world, w, crimeX, crimeY, burgledRoomId, burgledEstateId)) continue;
      // v2.2.1a: Never rally defenders against someone visiting their own courting/betrothed/sworn partner!
      if (!isStorageRaid && w.isBondedOrCourting && w.isBondedOrCourting(this)) continue;
      if (!isStorageRaid && this.bondStage >= 1 && (this.partnerId > 0 || this.bondPartnerId > 0)) {
        const myPid = this.partnerId || this.bondPartnerId;
        const myP = npcs[myPid - 1];
        if (myP && myP.alive && !myP.isOffMapOrOut(world) &&
            ((Math.abs(myP.x - crimeX) + Math.abs(myP.y - crimeY) <= 10) ||
             (burgledEstateId > 0 && myP.homeRoomId > 0 && world.getEstateIdForRoom && world.getEstateIdForRoom(myP.homeRoomId) === burgledEstateId))) {
          continue;
        }
      }

      witnessesSpotted++;
      if (!firstWitness) firstWitness = w;
      if (w.calling === 'Watchman' && w.getStage() !== 'Child') {
        const wd = Math.max(Math.abs(w.x - this.x), Math.abs(w.y - this.y));
        if (wd < directWatchmanD) {
          directWatchmanD = wd;
          directWatchman = w;
        }
      }
      w.adjustTrust(this.id, -0.50);

      const isVictim = w.id === victimId || isHomeowner;
      const vicObj = victimId > 0 ? npcs[victimId - 1] : null;
      const isClanmateOfVictim = Boolean(vicObj && w.isClanmateOf && w.isClanmateOf(vicObj));
      const trustsVictim = victimId > 0 && w.getTrust(victimId) > 0.30;
      const guardsCamp = isStorageRaid && (w.calling === 'Watchman' || ((Math.abs(w.homeX - crimeX) + Math.abs(w.homeY - crimeY) <= 8) && w.getTrust(this.id) < 0.20));

      if (isVictim || trustsVictim || isClanmateOfVictim || guardsCamp) {
        w.adjustTrust(this.id, -0.65);
        if (w.getStage() !== 'Child' && w.hp >= 30 && !w.hasTrait('pacifist') &&
            !(this.isYieldingState && this.isYieldingState()) &&
            !(!this.isCondemned && !this.isExiled && this.fleeTarget) &&
            (isVictim || isClanmateOfVictim || w.calling === 'Watchman' || (victimId > 0 && w.getTrust(victimId) > 0.35) || guardsCamp)) {
          const wCanFight = w.shouldPersonallyConfront
            ? w.shouldPersonallyConfront(world, npcs, this, isHomeowner ? 'larder' : 'thief')
            : true;
          if (!wCanFight && world.reportToWatch) {
            if (!watchDispatched) {
              world.reportToWatch(w, this, 'thief', crimeX, crimeY, npcs, log);
              watchDispatched = true;
            }
            if (w.thoughtCooldown <= 0) {
              w.say(Sim.pickBark(CRIME_BARKS_GUARD_ALERT, w, world, 3), 'danger', true, 'Summoned Guard on a thief!');
            }
          } else {
            w.combatTargetId = this.id;
            w.combatTimer = 28;
            w.fleeTarget = null;
            if (isHomeowner) {
              w.say('Get out of my house, thief!!', 'danger', true, 'Get out of my house, thief!!');
            } else {
              w.say('Thief!! Get back!', 'danger', true, 'Thief!! Get back!');
            }
            defendersRallied = true;
            if (this.combatTargetId === 0) {
              this.combatTargetId = w.id;
              this.combatTimer = 22;
            }
          }
        }
      }
    }

    // v1.0.5 + v1.2.1: Track witnessed thefts per repeat offender -> >= 3 witnessed thefts triggers Theft Tribunal!
    if (witnessesSpotted > 0 || defendersRallied) {
      this.caughtTheftTimer = 360;
      if (world.tickCount - this._lastWitnessedTheftTick > 15) {
        this._lastWitnessedTheftTick = world.tickCount;
        this.witnessedThefts = (this.witnessedThefts || 0) + 1;
        if (!this.isExiled && this.witnessedThefts >= 3) {
          world.hasPendingThiefTribunal = true;
        }
      }
      if (!defendersRallied && firstWitness) {
        firstWitness.say(`Caught ${this.name} stealing!!`, 'danger', true, 'Spotted a thief in the act!');
        if (vigId <= 0 && Sim.DVR && Sim.DVR.recordVignette) {
          const wv = Sim.DVR.recordVignette(world, {
            category: 'theft',
            subtype: 'larder_theft',
            subMode: 'spotted',
            badgeText: 'THEFT',
            targetProp: 'chest',
            headline: `Theft Spotted: ${this.name}`,
            x: crimeX,
            y: crimeY,
            actor: this,
            target: firstWitness,
            weaponUsed: 'stolen_loot',
            stolenItems: 'stores'
          });
          if (wv) vigId = wv.id;
        }
        if (typeof log === 'function') {
          log(
            `THEFT WITNESSED! ${firstWitness.name} caught ${this.name} pilfering stores at (${crimeX},${crimeY}) (${this.witnessedThefts} witnessed theft${this.witnessedThefts === 1 ? '' : 's'})!`,
            'crime',
            { pos: [crimeX, crimeY], npcId: this.id, vignetteId: vigId }
          );
        }
      }
      // v2.0.0i: Caught red-handed with an open Stone Gaol cell -> return loot & initiate physical Watchman pursuit/escort!
      if (isStorageRaid && !this.isExiled && !this.isImprisoned && !this.isCondemned &&
          (this.detainedById || 0) === 0 && world.hasOpenGaolCell && world.hasOpenGaolCell(npcs) &&
          world.initiateGaolArrest) {
        const started = world.initiateGaolArrest(this, 2, 'caught stealing', directWatchman, npcs, log, {
          dropStolenTile: crimeTile,
          stolenCount: 2
        });
        if (started) {
          for (let ci = 0; ci < npcs.length; ci++) {
            const cw = npcs[ci];
            if (cw && cw.combatTargetId === this.id) {
              cw.combatTargetId = 0;
              cw.combatTimer = 0;
            }
          }
          this.combatTargetId = 0;
          this.combatTimer = 0;
          defendersRallied = false;
        }
      }
    }

    if (defendersRallied) {
      world.stats.skirmishes++;
      // If caught stealing/pilfering a murder victim's stores or skirmishing near a fresh murder scene, record behavioral hard anchor!
      if (world.activeCases && world.activeCases.length > 0) {
        for (let ci = 0; ci < world.activeCases.length; ci++) {
          const ac = world.activeCases[ci];
          if (!ac.resolved && (world.tickCount - ac.tickCreated) <= 900) {
            const nearScene = Math.abs(ac.x - crimeX) + Math.abs(ac.y - crimeY) <= 9;
            if (victimId === ac.victimId || nearScene) {
              world.recordCaseAnchor(ac.id, this.id, 'caught_pilfering_victim');
              for (let wi = 0; wi < npcs.length; wi++) {
                const wit = npcs[wi];
                if (wit && !wit.isOffMapOrOut(world) && !wit.isImprisoned && wit !== this && Math.abs(wit.x - crimeX) + Math.abs(wit.y - crimeY) <= 8) {
                  wit.addSuspicion(ac.id, this.id, 0.38, 'caught_pilfering_victim');
                }
              }
            }
          }
        }
      }
      if (burgledRoomId > 0 && vigId <= 0 && Sim.DVR && Sim.DVR.recordVignette) {
        const dv = Sim.DVR.recordVignette(world, {
          category: 'theft',
          subtype: 'larder_theft',
          subMode: 'spotted',
          badgeText: 'THEFT',
          targetProp: 'chest',
          headline: `Burglary Spotted: ${this.name}`,
          x: crimeX,
          y: crimeY,
          actor: this,
          target: firstWitness,
          weaponUsed: 'stolen_loot',
          stolenItems: 'stores'
        });
        if (dv) vigId = dv.id;
      }
      log(
        burgledRoomId > 0
          ? `Homeowners caught ${this.name} burgling an indoor store at (${crimeX},${crimeY})!`
          : `Camp defenders rallied to drive off ${this.name} at (${crimeX},${crimeY})!`,
        'crime',
        { pos: [crimeX, crimeY], npcId: this.id, vignetteId: burgledRoomId > 0 ? vigId : null }
      );
    }
  },

  tryDesperationCrime(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    if (this.hunger >= 25) return false;
    if (world.tickCount < (this._desperationRaidCooldownUntil || 0)) return false;
    if (this.freeCarrySpace() <= 0 && this.hunger >= 25) return false;

    // 1. Raid an unallied camp's crate / granary / drying rack!
    const rivalStore = this.findNearestReachableStorage(world, 24, (tile, sx, sy) => {
      const st = tile.storage;
      if (!st || Sim.NPCHelpers.countEdibleFood(st) <= 0) return false;
      return !this.isFriendlyStorage(world, tile, sx, sy);
    });

    if (rivalStore) {
      const d = Math.abs(rivalStore.x - this.x) + Math.abs(rivalStore.y - this.y);
      if (d <= 1) {
        const tile = world.grid[rivalStore.y][rivalStore.x];
        const st = tile.storage;
        const preRaidHunger = +this.hunger.toFixed(1);
        let stolen = 0;
        const maxSteal = 2;
        while (stolen < maxSteal && Sim.NPCHelpers.countEdibleFood(st) > 0) {
          let ate = false;
          if ((st.smokedMeat || 0) > 0) {
            st.smokedMeat--;
            if (this.hunger < 92) { this.hunger = Math.min(100, this.hunger + 38); ate = true; }
            else if (this.freeCarrySpace() > 0) this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1;
            else { this.hunger = Math.min(100, this.hunger + 38); ate = true; }
          } else if ((st.smokedFish || 0) > 0) {
            st.smokedFish--;
            if (this.hunger < 92) { this.hunger = Math.min(100, this.hunger + 36); ate = true; }
            else if (this.freeCarrySpace() > 0) this.inventory.smokedFish = (this.inventory.smokedFish || 0) + 1;
            else { this.hunger = Math.min(100, this.hunger + 36); ate = true; }
          } else if ((st.grain || 0) > 0) {
            st.grain--;
            if (this.hunger < 92) { this.hunger = Math.min(100, this.hunger + 32); ate = true; }
            else if (this.freeCarrySpace() > 0) this.inventory.grain = (this.inventory.grain || 0) + 1;
            else { this.hunger = Math.min(100, this.hunger + 32); ate = true; }
          } else if ((st.rations || 0) > 0) {
            st.rations--;
            if (this.hunger < 92) { this.hunger = Math.min(100, this.hunger + 34); ate = true; }
            else if (this.freeCarrySpace() > 0) this.inventory.rations++;
            else { this.hunger = Math.min(100, this.hunger + 34); ate = true; }
          } else if ((st.berries || 0) > 0) {
            st.berries--;
            if (this.hunger < 92) { this.hunger = Math.min(100, this.hunger + 28); ate = true; }
            else if (this.freeCarrySpace() > 0) this.inventory.berries++;
            else { this.hunger = Math.min(100, this.hunger + 28); ate = true; }
          } else {
            break;
          }
          if (ate && this.adjustPsyche) this.adjustPsyche(2);
          stolen++;
        }
        if (stolen > 0) {
          this._desperationRaidCooldownUntil = world.tickCount + (Sim.CONFIG.RAID_COOLDOWN_TICKS || 200);
          world.stats.thefts++;
          if (world.recordStoryEvent) world.recordStoryEvent(3, rivalStore.x, rivalStore.y, this.id);
          const myEstR = this.homeRoomId > 0 && world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
          const victEstR = tile.roomId > 0 && world.getEstateIdForRoom ? world.getEstateIdForRoom(tile.roomId) : world.getLotEstateAt(rivalStore.x, rivalStore.y);
          if (myEstR > 0 && victEstR > 0 && myEstR !== victEstR && world.recordSevereFeudEscalation) {
            world.recordSevereFeudEscalation(myEstR, victEstR);
          }
          if (Sim.Logger) {
            Sim.Logger.record('CRIME', `${this.name} (${this.calling}) raided ${stolen} food from ${tile.type.name} at (${rivalStore.x},${rivalStore.y})`, {
              type: 'theft',
              subtype: 'desperation_raid',
              actor: this.name,
              actorId: this.id,
              calling: this.calling,
              traits: [...this.traits],
              hunger: preRaidHunger,
              hungerAfter: +this.hunger.toFixed(1),
              itemsTaken: stolen,
              targetOwnerId: st.ownerId || 0,
              witnessCount: this.countWitnessesNear(npcs, rivalStore.x, rivalStore.y, 0, 6),
              pos: [rivalStore.x, rivalStore.y]
            }, world);
          }
          this.action = `Raided ${tile.type.name}!`;
          this.say('Taking what I need to survive!', 'danger', true);
          const outTag = this.isExiled ? ' (Outcast)' : '';
          let raidVigId = 0;
          if (Sim.DVR && Sim.DVR.recordVignette) {
            const witCount = this.countWitnessesNear(npcs, rivalStore.x, rivalStore.y, 0, 6);
            const ownerObj = (st.ownerId > 0 && npcs[st.ownerId - 1] && npcs[st.ownerId - 1].alive) ? npcs[st.ownerId - 1] : null;
            const rv = Sim.DVR.recordVignette(world, {
              category: 'theft',
              subtype: 'larder_theft',
              subMode: witCount > 0 ? 'spotted' : 'stealth',
              badgeText: 'THEFT',
              targetProp: 'chest',
              headline: `Desperation Raid: ${this.name}`,
              x: rivalStore.x,
              y: rivalStore.y,
              actor: this,
              target: ownerObj !== this ? ownerObj : null,
              weaponUsed: 'stolen_loot',
              stolenItems: `${stolen} food`
            });
            if (rv) raidVigId = rv.id;
          }
          log(`Starving ${this.name}${outTag} raided ${stolen} food from a rival ${tile.type.name.toLowerCase()} at (${rivalStore.x},${rivalStore.y})!`, 'crime', { pos: [rivalStore.x, rivalStore.y], npcId: this.id, vignetteId: raidVigId });
          this.alertWitnessesAndDefenders(world, npcs, st.ownerId || 0, rivalStore.x, rivalStore.y, true, log, raidVigId);
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
      } else if (this.moveAdjacentTo(world, rivalStore.x, rivalStore.y)) {
        this._activeIntentTag = 'sneak_pilfer';
        this.action = 'Sneaking to raid rival stores';
        return true;
      } else {
        this.blacklistTarget(world, rivalStore.x, rivalStore.y, 150);
      }
    }

    // 2. Mug a nearby stranger carrying food
    let target = null;
    let bestDist = 99;
    const myPower = this.getCombatPower();
    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned || other.getStage() === 'Child') continue;
      if (this.getTrust(other.id) >= 0.10) continue;
      if (Sim.NPCHelpers.countEdibleFood(other.inventory) <= 0) continue;
      if (myPower < other.getCombatPower() * 0.80) continue;
      const d = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
      if (d <= 12 && d < bestDist) {
        bestDist = d;
        target = other;
      }
    }

    if (target) {
      if (bestDist <= 1) {
        let tookFood = false;
        let hungerGain = 0;
        let foodKey = '';
        if ((target.inventory.smokedMeat || 0) > 0) {
          target.inventory.smokedMeat = Math.max(0, target.inventory.smokedMeat - 1);
          tookFood = true; hungerGain = 38; foodKey = 'smokedMeat';
        } else if ((target.inventory.smokedFish || 0) > 0) {
          target.inventory.smokedFish = Math.max(0, target.inventory.smokedFish - 1);
          tookFood = true; hungerGain = 36; foodKey = 'smokedFish';
        } else if ((target.inventory.grain || 0) > 0) {
          target.inventory.grain = Math.max(0, target.inventory.grain - 1);
          tookFood = true; hungerGain = 32; foodKey = 'grain';
        } else if ((target.inventory.rations || 0) > 0) {
          target.inventory.rations = Math.max(0, target.inventory.rations - 1);
          tookFood = true; hungerGain = 34; foodKey = 'rations';
        } else if ((target.inventory.berries || 0) > 0) {
          target.inventory.berries = Math.max(0, target.inventory.berries - 1);
          tookFood = true; hungerGain = 28; foodKey = 'berries';
        }
        if (!tookFood) return false;
        if (this.hunger < 92 || this.freeCarrySpace() <= 0) {
          this.hunger = Math.min(100, this.hunger + hungerGain);
          if (this.adjustPsyche) this.adjustPsyche(2);
        } else {
          this.inventory[foodKey] = (this.inventory[foodKey] || 0) + 1;
        }
        this._desperationRaidCooldownUntil = world.tickCount + (Sim.CONFIG.RAID_COOLDOWN_TICKS || 200);
        const preTargetHp = Math.round(target.hp || 100);
        const toolDef = Sim.CONFIG.TOOLS[this.tool] || Sim.CONFIG.TOOLS.none;
        const lethalMug = this.hasTrait('bloodthirsty') || this.vendettaTargetId === target.id ||
                          (this.tool === 'stone_axe' && Math.random() < 0.15);
        let shoveDmg = Math.max(3, Math.round(toolDef.dmg * 0.5));
        if (!lethalMug && target.hp - shoveDmg < 8) {
          target.hp = Math.min(target.hp, 8);
          target.stunTimer = 10;
        } else {
          target.hp -= shoveDmg;
        }
        target.lastDamageSource = 'combat';
        target.hitFlash = 14;
        world.stats.thefts++;
        if (world.recordStoryEvent) world.recordStoryEvent(3, target.x, target.y, this.id);
        if (world.stampCrimeHeat) world.stampCrimeHeat(target.x, target.y, 'medium');
        this.action = `Mugged ${target.name}!`;
        this.say('Hand over that food!', 'danger', true);
        const mugTag = this.isExiled ? ' (Outcast)' : '';
        let mugVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const mv = Sim.DVR.recordVignette(world, {
            category: 'theft',
            subtype: 'mugging',
            subMode: 'mugging',
            badgeText: 'MUGGING',
            targetProp: 'none',
            headline: `Mugging: ${this.name} vs ${target.name}`,
            x: target.x,
            y: target.y,
            actor: this,
            target,
            hpBefore: preTargetHp,
            hpAfter: Math.max(0, Math.round(target.hp || 0)),
            weaponUsed: this.tool || 'none',
            stolenItems: '1 food'
          });
          if (mv) mugVigId = mv.id;
        }
        log(`Desperate ${this.name}${mugTag} mugged ${target.name} for food at (${target.x},${target.y})!`, 'crime', { pos: [target.x, target.y], npcId: this.id, vignetteId: mugVigId });
        this.alertWitnessesAndDefenders(world, npcs, target.id, target.x, target.y, false, log, mugVigId);
        if (target.hp <= 0) {
          this.handleCombatKill(world, npcs, target, toolDef, 'mugging_kill', log);
        }
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      if (!this.moveToward(world, target.x, target.y)) return false;
      this._stalkTargetId = target.id;
      this._stalkTetherUntil = world.tickCount + 24;
      this._activeIntentTag = 'sneak_murder';
      this.action = `Stalking ${target.name} for food`;
      return true;
    }

    return false;
  },

  tryTurfWarRetaliation(world, npcs, log) {
    if (this.isOffMapOrOut(world) || this.hasTrait('pacifist') || this.hasTrait('coward') || this.hasTrait('peacemaker')) return false;
    const isNight = world.hour >= 19.5 || world.hour < 5.5;
    if (!isNight) return false;

    let rival = null;
    for (const rIdStr in this.turfFeuds) {
      const rObj = npcs[Number(rIdStr) - 1];
      if (rObj && !rObj.isOffMapOrOut(world) && rObj.homeRoomId > 0 && this.getTrust(rObj.id) <= -0.35 &&
          !(world.isOnBrawlTruce && world.isOnBrawlTruce(this, rObj))) {
        const rEstCheck = world.getEstateIdForRoom ? world.getEstateIdForRoom(rObj.homeRoomId) : 0;
        if (this.isSameClanFaction && this.isSameClanFaction(world, rObj) &&
            this.shouldAllowTurfConflict && !this.shouldAllowTurfConflict(world, this, rObj, rEstCheck)) {
          continue;
        }
        rival = rObj;
        break;
      }
    }
    if (!rival) return false;

    const T = Sim.CONFIG.TILES;
    const rivalEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(rival.homeRoomId) : 0;
    if (rivalEstId <= 0) return false;

    // 1. Covetous / Poacher Midnight Larder Raid on feuding rival's stores!
    if ((this.hasTrait('covetous') || this.hasTrait('poacher') || this.hunger < 55) && this.freeCarrySpace() >= 1) {
      const larderPos = this.findNearestReachableStorage(world, 22, (tile) => {
        if (!tile.storage) return false;
        const tEst = tile.roomId > 0
          ? world.getEstateIdForRoom(tile.roomId)
          : (world.inBounds(rival.houseX, rival.houseY) ? world.getLotEstateAt(rival.houseX, rival.houseY) : 0);
        const ownedByRival = tile.storage.ownerId === rival.id || (tile.roomId > 0 && tEst === rivalEstId);
        if (!ownedByRival) return false;
        return (Sim.NPCHelpers.countEdibleFood(tile.storage) + tile.storage.stone + tile.storage.wood) > 0;
      });
      if (larderPos && this.countWitnessesNear(npcs, larderPos.x, larderPos.y, 0, 5, world) === 0) {
        const d = Math.abs(larderPos.x - this.x) + Math.abs(larderPos.y - this.y);
        if (d <= 4 && this.trySnuffLampBeforeCrime(world, npcs, larderPos.x, larderPos.y, 0)) {
          return true;
        }
        if (d > 1) {
          if (this.moveAdjacentTo(world, larderPos.x, larderPos.y)) {
            this._activeIntentTag = 'sneak_pilfer';
            this.action = `Sneaking to raid ${rival.name}'s pantry`;
            return true;
          }
        } else {
          const st = world.grid[larderPos.y][larderPos.x].storage;
          let looted = 0;
          const cap = Math.min(2, this.freeCarrySpace());
          while (looted < cap && (Sim.NPCHelpers.countEdibleFood(st) + st.stone + st.wood) > 0) {
            if ((st.smokedMeat || 0) > 0) { st.smokedMeat--; this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1; }
            else if ((st.smokedFish || 0) > 0) { st.smokedFish--; this.inventory.smokedFish = (this.inventory.smokedFish || 0) + 1; }
            else if ((st.grain || 0) > 0) { st.grain--; this.inventory.grain = (this.inventory.grain || 0) + 1; }
            else if ((st.rations || 0) > 0) { st.rations--; this.inventory.rations++; }
            else if ((st.berries || 0) > 0) { st.berries--; this.inventory.berries++; }
            else if ((st.stone || 0) > 0) { st.stone--; this.inventory.stone++; }
            else if ((st.wood || 0) > 0) { st.wood--; this.inventory.wood++; }
            else { break; }
            looted++;
          }
          if (looted > 0) {
            world.stats.thefts++;
            if (world.recordStoryEvent) world.recordStoryEvent(3, larderPos.x, larderPos.y, this.id);
            const myEstL = this.homeRoomId > 0 && world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
            if (myEstL > 0 && rivalEstId > 0 && world.recordSevereFeudEscalation) {
              world.recordSevereFeudEscalation(myEstL, rivalEstId);
            }
            this._specialCd = 340;
            this.action = `Raided ${rival.name}'s pantry!`;
            this._didStationaryWork = true;
            this.addJournal(world, `Raided feuding neighbor ${rival.name}'s pantry at night`);
            if (Sim.Logger) {
              Sim.Logger.record('TERRITORY_DISPUTE', `${this.name} raided ${looted} items from feuding rival ${rival.name}'s pantry at (${larderPos.x},${larderPos.y})`, {
                subtype: 'feud_larder_raid',
                actor: this.name,
                actorId: this.id,
                rival: rival.name,
                rivalId: rival.id,
                itemsTaken: looted,
                pos: [larderPos.x, larderPos.y]
              }, world);
            }
            let raidVigId = 0;
            if (Sim.DVR && Sim.DVR.recordVignette) {
              const rv = Sim.DVR.recordVignette(world, {
                category: 'theft',
                subtype: 'larder_theft',
                subMode: 'stealth',
                badgeText: 'THEFT',
                targetProp: 'chest',
                headline: `Turf Raid: ${this.name} raided ${rival.name}`,
                x: larderPos.x,
                y: larderPos.y,
                actor: this,
                target: rival,
                weaponUsed: 'stolen_loot',
                stolenItems: `${looted} goods`
              });
              if (rv) raidVigId = rv.id;
            }
            if (typeof log === 'function') {
              log(`TURF WAR RAID! ${this.name} snuck into feuding neighbor ${rival.name}'s pantry at night and stole ${looted} goods!`, 'crime', { pos: [larderPos.x, larderPos.y], npcId: this.id, vignetteId: raidVigId });
            }
            this.alertWitnessesAndDefenders(world, npcs, rival.id, larderPos.x, larderPos.y, true, log, raidVigId);
            this.moveCooldown = 3;
            return true;
          }
        }
      }
    }

    // 2. Vengeful / Brawler Midnight Wall & Annex Sabotage! (Active Watchmen/Wardens never sabotage neighbor walls)
    if (this.calling !== 'Watchman' && !(this.isLawKeeper && this.isLawKeeper(world)) &&
        (this.hasTrait('vengeful') || this.hasTrait('brawler') || this.dna.aggression > 0.65) &&
        world.inBounds(rival.houseX, rival.houseY)) {
      let sabX = -1, sabY = -1, bestD = 99;
      const minY = Math.max(1, rival.houseY - 7);
      const maxY = Math.min(world.h - 2, rival.houseY + 7);
      const minX = Math.max(1, rival.houseX - 7);
      const maxX = Math.min(world.w - 2, rival.houseX + 7);
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const t = world.grid[y][x];
          if (t.onFire || (t.type !== T.WOOD_WALL && t.type !== T.WOOD_CRATE)) continue;
          const bRm = world.wallBordersIndoorRoom(x, y);
          const inLot = world.getLotEstateAt(x, y) === rivalEstId;
          if ((bRm > 0 && world.getEstateIdForRoom(bRm) === rivalEstId) || inLot) {
            const d = Math.abs(x - this.x) + Math.abs(y - this.y);
            if (d <= 20 && d < bestD && this.countWitnessesNear(npcs, x, y, 0, 5, world) === 0) {
              bestD = d;
              sabX = x;
              sabY = y;
            }
          }
        }
      }
      if (sabX >= 0) {
        if (bestD <= 4 && this.trySnuffLampBeforeCrime(world, npcs, sabX, sabY, 0)) {
          return true;
        }
        if (bestD > 1) {
          if (this.moveAdjacentTo(world, sabX, sabY)) {
            this._activeIntentTag = 'sneak_sabotage';
            this.action = `Creeping toward ${rival.name}'s boundary wall`;
            return true;
          }
        } else {
          const targetT = world.grid[sabY][sabX];
          const oldName = targetT.type.name.toLowerCase();
          targetT.integrity -= 75;
          const collapsed = targetT.integrity <= 0;
          if (collapsed) {
            world.setTile(sabX, sabY, T.DIRT);
          }
          this._specialCd = 460;
          this.action = `Sabotaged ${rival.name}'s ${oldName}!`;
          this._didStationaryWork = true;
          this.say(`Take your encroaching walls off my line, ${rival.name}!`, 'danger', false, 'Sabotaged a feuding neighbor\'s wall!');
          this.addJournal(world, `Sabotaged feuding neighbor ${rival.name}'s ${oldName}`);
          if (Sim.Logger) {
            Sim.Logger.record('TERRITORY_DISPUTE', `${this.name} sabotaged ${rival.name}'s ${oldName} at (${sabX},${sabY}) (collapsed=${collapsed})`, {
              subtype: 'annex_sabotage',
              actor: this.name,
              actorId: this.id,
              rival: rival.name,
              rivalId: rival.id,
              collapsed,
              pos: [sabX, sabY]
            }, world);
          }
          const isCrateOrProp = !targetT.type.isWall;
          let sabVigId = 0;
          if (Sim.DVR && Sim.DVR.recordVignette) {
            const sv = Sim.DVR.recordVignette(world, {
              category: 'sabotage',
              subtype: 'turf_sabotage',
              subMode: isCrateOrProp ? 'crate_smash' : 'wall_smash',
              badgeText: 'SABOTAGE',
              targetKind: isCrateOrProp ? 'wood_crate' : 'wood_wall',
              targetProp: isCrateOrProp ? 'smashed_crate' : 'wall_section',
              headline: isCrateOrProp
                ? `Property Vandalism: ${this.name} smashed ${rival.name}'s ${oldName}`
                : `Turf Sabotage: ${this.name} hacked ${rival.name}'s ${oldName}`,
              x: sabX,
              y: sabY,
              actor: this,
              target: rival,
              weaponUsed: this.tool || 'stone_axe'
            });
            if (sv) sabVigId = sv.id;
          }
          if (typeof log === 'function') {
            log(
              `TURF SABOTAGE! ${this.name} hacked at feuding neighbor ${rival.name}'s ${oldName} at (${sabX},${sabY})${collapsed ? ', smashing it down!' : '!'}`,
              'crime',
              { pos: [sabX, sabY], npcId: this.id, vignetteId: sabVigId }
            );
          }
          this.alertWitnessesAndDefenders(world, npcs, rival.id, sabX, sabY, false, log, sabVigId);
          this.moveCooldown = 4;
          return true;
        }
      }
    }
    return false;
  },

  checkCampTrespassers(world, npcs, log) {
    if (this.isCommonfolk || this.isOffMapOrOut(world) || this.hasTrait('pacifist') || this.hasTrait('coward') || this.geniusRole === 'Sleuth') return false;
    if (this.pruneGhostTurfFeuds && (world.tickCount % 120) === (this.id % 120)) {
      this.pruneGhostTurfFeuds(world, npcs);
    }
    const isVigilant = this.calling === 'Watchman' || this.calling === 'Hunter' || this.hasTrait('paranoid');
    const farFromHomeHunter = this.calling === 'Hunter' && this.calling !== 'Watchman' && !this.hasTrait('paranoid') &&
      (Math.abs(this.x - ((this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY)) ? this.houseX : this.homeX)) +
       Math.abs(this.y - ((this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY)) ? this.houseY : this.homeY)) > 11);
    const anchorX = (this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY)) ? this.houseX : this.homeX;
    const anchorY = (this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY)) ? this.houseY : this.homeY;
    if (!isVigilant && (Math.abs(this.x - anchorX) + Math.abs(this.y - anchorY) > 11)) return false;
    const myEstateId = this.homeRoomId > 0 && world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;

    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned || other.getStage() === 'Child' || other.fleeTarget) continue;
      if (!world.inBounds(other.x, other.y)) continue;
      if (farFromHomeHunter && !other.isExiled) continue;
      if (!other.isCondemned && other.isYieldingState && other.isYieldingState()) continue;
      const tr = this.getTrust(other.id);
      const hatedExile = !this.isExiled && other.isExiled && tr <= -0.35;

      const otherTile = world.grid[other.y][other.x];
      if (world.isInsideTavern && (world.isInsideTavern(other.x, other.y) || world.isInsideTavern(this.x, this.y))) {
        continue;
      }
      if (myEstateId > 0 && world.hasWarrantForIndoorCorpse && world.hasWarrantForIndoorCorpse(other, myEstateId)) {
        continue;
      }
      if (other.geniusRole === 'Sleuth' &&
          !(this.isActivelyCommittingCrimeOnEstate && this.isActivelyCommittingCrimeOnEstate(world, other, this, myEstateId))) {
        continue;
      }
      const otherCellIdx = other.y * world.w + other.x;
      // v1.2.2: Public Right-of-Way Easement (Cobble Roads always; worn Dirt Paths outside Chebyshev 1 of private doors/larders/racks)
      const onPublicRoad = world.isPublicRightOfWay
        ? world.isPublicRightOfWay(other.x, other.y)
        : Boolean(world.roadGrid && world.roadGrid[otherCellIdx] > 0);
      const otherRmId = otherTile.isIndoors ? otherTile.roomId : 0;
      const inOurEstate = myEstateId > 0 && otherRmId > 0 && !this.isInMyEstate(world, other.homeRoomId) &&
                          world.getEstateIdForRoom(otherRmId) === myEstateId;
      const intrudedRoom = inOurEstate ? world.getRoomById(otherRmId) : null;

      // 0. v1.1.8 Illicit Squatter Eviction: Watchmen & legitimate owners evict Exiles squatting inside abandoned or newly reclaimed estates!
      const squatEstId = (!this.isExiled && other.isExiled && other.homeRoomId <= 0)
        ? ((otherTile.isIndoors && otherRmId > 0)
            ? world.getEstateIdForRoom(otherRmId)
            : ((world.ruinEstateGrid && world.ruinEstateGrid[otherCellIdx] > 0) ? world.ruinEstateGrid[otherCellIdx] : (other.squatEstateId || 0)))
        : 0;
      const caughtExileSquatter = squatEstId > 0 &&
        (otherTile.isIndoors || (world.ruinEstateGrid && world.ruinEstateGrid[otherCellIdx] > 0)) &&
        (this.calling === 'Watchman' || (myEstateId > 0 && myEstateId === squatEstId));

      const sameClan = Boolean(this.isSameClanFaction && this.isSameClanFaction(world, other));
      const activeEstateCrime = Boolean(this.isActivelyCommittingCrimeOnEstate &&
        this.isActivelyCommittingCrimeOnEstate(world, other, this, myEstateId));
      // v2.2.1a: Mutual estate/camp visitor immunity for Courting / Betrothed / Sworn partners!
      if (!activeEstateCrime) {
        if (this.isBondedOrCourting && this.isBondedOrCourting(other)) continue;
        const opId = other.partnerId || (other.bondStage >= 1 ? other.bondPartnerId : 0);
        if (opId > 0) {
          const op = npcs[opId - 1];
          if (op && op.alive && !op.isOffMapOrOut(world)) {
            const opInMyEst = myEstateId > 0 && op.homeRoomId > 0 && world.getEstateIdForRoom && world.getEstateIdForRoom(op.homeRoomId) === myEstateId;
            const opNearCamp = (Math.abs(op.x - other.x) + Math.abs(op.y - other.y) <= 10) ||
                               (Math.abs(op.homeX - anchorX) + Math.abs(op.homeY - anchorY) <= 10);
            if (opInMyEst || opNearCamp) continue;
          }
        }
      }
      if (other.isCommonfolk && !activeEstateCrime && !otherTile.isIndoors) continue;
      const inMigrantGrace = world.tickCount < (other._migrantGraceUntil || 0);
      if (inMigrantGrace && !activeEstateCrime && !caughtExileSquatter) continue;

      const defenderNearMyYard = myEstateId > 0 && world.isNearEstateYard
        ? world.isNearEstateYard(myEstateId, this.x, this.y, 2)
        : false;
      const otherNearMyYard = myEstateId > 0 && world.isNearEstateYard
        ? world.isNearEstateYard(myEstateId, other.x, other.y, 2)
        : false;

      const allowTurfConflict = !sameClan ||
        (this.shouldAllowTurfConflict ? this.shouldAllowTurfConflict(world, other, this, myEstateId) : true);
      const isWelcomedKinOrAlly = sameClan && !activeEstateCrime && !this.turfFeuds[other.id] && tr > -0.55 &&
        (this.partnerId === other.id || ((this.isCloseKin && this.isCloseKin(other)) && tr >= -0.2) || tr >= 0.20);

      // 1. v1.1.0 Private Bedchamber Intrusion & Spouse Affair Suspicion!
      const inPrivateBedchamber = Boolean(intrudedRoom && intrudedRoom.role === 'bedchamber' && tr < 0.55);
      // 2. General interior trespass (Larder Annex or Hearth Room by distrusted stranger)
      const inLarderTrespass = Boolean(intrudedRoom && intrudedRoom.role === 'larder' && tr < 0.20);
      const onTruce = Boolean(world.isOnBrawlTruce && world.isOnBrawlTruce(this, other));
      const suspiciousTrespasser = inPrivateBedchamber || inLarderTrespass ||
        Boolean(inOurEstate && !onTruce && (!sameClan || allowTurfConflict) && tr < (isVigilant ? 0.0 : -0.35));

      // 3. v1.3.3 Calm Yard Boundary Brawls (exempts DIRT_PATH & COBBLE_ROAD Public Right-of-Way!)
      const turfBrawlReady = !onTruce && !onPublicRoad &&
                             (world.tickCount - (this._lastTurfBrawlTick || -999)) >= 300 &&
                             (world.tickCount - (other._lastTurfBrawlTick || -999)) >= 300;
      const onOurYard = turfBrawlReady && myEstateId > 0 && defenderNearMyYard && !otherTile.isIndoors &&
                        !Sim.isAnyDoorTile(otherTile.type) &&
                        world.getLotEstateAt && world.getLotEstateAt(other.x, other.y) === myEstateId &&
                        (!other.homeRoomId || world.getEstateIdForRoom(other.homeRoomId) !== myEstateId);
      const isTurfEnemyOnYard = Boolean(
        onOurYard && this.canTriggerYardBoundaryBrawl && this.canTriggerYardBoundaryBrawl(world, other, this, myEstateId)
      );

      const otherAnchorX = other.homeRoomId > 0 ? other.houseX : other.homeX;
      const otherAnchorY = other.homeRoomId > 0 ? other.houseY : other.homeY;
      const isOutsiderCamp = other.isExiled || Math.hypot(otherAnchorX - anchorX, otherAnchorY - anchorY) >= 16;
      const hostileOutsider = !onPublicRoad && isOutsiderCamp &&
                              (other.isExiled ? tr <= (this.hasTrait('paranoid') ? -0.42 : -0.55) : tr <= -0.55);

      if (!caughtExileSquatter && !hatedExile && !suspiciousTrespasser && !isTurfEnemyOnYard && !hostileOutsider) continue;
      const d = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
      const engageDist = caughtExileSquatter ? (this.calling === 'Watchman' ? 11 : 8) : ((hatedExile || inPrivateBedchamber || isTurfEnemyOnYard) ? 7 : (isVigilant ? 5 : 4));
      if (d <= engageDist) {
        const confCtx = inPrivateBedchamber ? 'bedchamber'
          : (inLarderTrespass ? 'larder'
            : (caughtExileSquatter ? 'squatter'
              : (other.isExiled ? 'exile' : 'trespasser')));
        if (this.shouldPersonallyConfront && !this.shouldPersonallyConfront(world, npcs, other, confCtx)) {
          if (world.reportToWatch) {
            const dispKind = caughtExileSquatter ? 'squatter' : (other.isExiled ? 'exile' : 'trespasser');
            world.reportToWatch(this, other, dispKind, other.x, other.y, npcs, log);
          }
          if ((world.tickCount - (this._lastWatchReportTick || -999)) >= 60) {
            this._lastWatchReportTick = world.tickCount;
            const repMsg = caughtExileSquatter
              ? `Guard! Squatter in ${world.getEstateDisplayName ? world.getEstateDisplayName(squatEstId, npcs) : `Estate #${squatEstId}`}!`
              : (other.isExiled ? `Guard! Exile ${other.name} spotted!` : `Guard! Trespasser on our lot!`);
            this.say(repMsg, 'danger', true, repMsg);
          }
          if (other.isExiled && this.homeRoomId > 0) {
            this._exileShelterUntil = world.tickCount + 80;
          }
          return false;
        }
        if (caughtExileSquatter) {
          other.squatEstateId = 0;
          this._evictingSquatterUntil = world.tickCount + 36;
          this.adjustTrust(other.id, -0.55);
          const sqDisp = world.getEstateDisplayName ? world.getEstateDisplayName(squatEstId, npcs) : `Estate #${squatEstId}`;
          this.say(`Out of ${sqDisp}, squatter ${other.name}!!`, 'danger', true, 'Evicted an exile squatter!');
          if (typeof log === 'function') {
            log(`SQUATTER EVICTION! ${this.name} (${this.getRoleLabel()}) caught Outcast ${other.name} squatting inside ${sqDisp} and clashed to evict them!`, 'drama', { pos: [other.x, other.y], npcId: this.id });
          }
        } else if (inPrivateBedchamber) {
          const mySpouse = this.getLivingPartner(npcs);
          const spouseInBedroom = Boolean(
            mySpouse && mySpouse !== other && !mySpouse.isOffMapOrOut(world) &&
            world.inBounds(mySpouse.x, mySpouse.y) &&
            world.grid[mySpouse.y][mySpouse.x].roomId === intrudedRoom.id
          );
          if (spouseInBedroom) {
            this.adjustTrust(other.id, -0.80);
            this.adjustTrust(mySpouse.id, -0.45);
            this.addJournal(world, `Caught ${other.name} inside our private bedroom with ${mySpouse.name}!`);
            this.say(`What are you doing in our bedroom with ${mySpouse.name}, ${other.name}?!`, 'danger', true, 'Caught an intruder in the bedroom!');
            if (typeof log === 'function') {
              log(`BEDROOM SCANDAL! ${this.name} caught ${other.name} inside their private bedroom wing with spouse ${mySpouse.name}!`, 'drama', { pos: [other.x, other.y], npcId: this.id });
            }
          } else {
            this.adjustTrust(other.id, -0.55);
            this.say(`Out of our private bedroom, ${other.name}!!`, 'danger', true, 'Drove intruder out of bedroom!');
            if (typeof log === 'function') {
              log(`${this.name} caught ${other.name} trespassing inside their private bedroom wing!`, 'drama', { pos: [other.x, other.y], npcId: this.id });
            }
          }
        } else if (isTurfEnemyOnYard && !this.onCd(Sim.CD.BRAWL_PACIFIED, world.tickCount) && !other.onCd(Sim.CD.BRAWL_PACIFIED, world.tickCount)) {
          this._lastTurfBrawlTick = world.tickCount;
          other._lastTurfBrawlTick = world.tickCount;
          if (world.recordBrawlTruce) world.recordBrawlTruce(this, other, 300);
          const otherEstId = (other.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(other.homeRoomId) : 0;
          const alreadyFeuding = Boolean(this.hasActiveEstateFeudWith && this.hasActiveEstateFeudWith(world, myEstateId, otherEstId));
          const isNewFeud = (activeEstateCrime || tr <= -0.55 || alreadyFeuding)
            ? this.ensureTurfFeudCounted(world, npcs, myEstateId, other)
            : false;
          this.adjustTrust(other.id, -0.25);
          other.adjustTrust(this.id, -0.25);
          this.say(`Off our homestead lot, ${other.name}!!`, 'danger', true, 'Fought a homestead boundary brawl!');
          if (isNewFeud) {
            this.addJournal(world, `Clashed with ${other.name} in a homestead boundary feud`);
            other.addJournal(world, `Fought ${this.name} on a contested homestead lot`);
          }
          if (Sim.Logger) {
            Sim.Logger.record('TERRITORY_DISPUTE', `Boundary brawl: ${this.name} confronted feuding neighbor ${other.name} on Estate #${myEstateId} yard at (${other.x},${other.y})`, {
              subtype: 'boundary_brawl',
              defender: this.name,
              trespasser: other.name,
              estateId: myEstateId,
              newFeudCounted: isNewFeud,
              totalTurfFeuds: world.stats.turfFeuds || 0,
              pos: [other.x, other.y]
            }, world);
          }
          let brawlRes = null;
          if (this.resolveBrawl) {
            brawlRes = this.resolveBrawl(world, npcs, other, { isTavern: false, lethal: false }, log);
          }
          if (world.stampCrimeHeat) world.stampCrimeHeat(other.x, other.y, 'medium');
          let bbVigId = 0;
          if (Sim.DVR && Sim.DVR.recordVignette) {
            const bv = Sim.DVR.recordVignette(world, {
              category: 'boundary_brawl',
              headline: `Boundary Brawl: ${this.name} vs ${other.name}`,
              x: other.x,
              y: other.y,
              actor: this,
              target: other,
              isMutual: brawlRes ? brawlRes.isMutual : true,
              roundMask: brawlRes ? brawlRes.roundMask : 0,
              roundCount: brawlRes ? brawlRes.roundCount : 3,
              dmgLeft: brawlRes ? brawlRes.dmgLeft : 0,
              dmgRight: brawlRes ? brawlRes.dmgRight : 0,
              winnerSlot: brawlRes ? brawlRes.winnerSlot : 1,
              actorHpBefore: brawlRes ? brawlRes.actorHpBefore : this.hp,
              actorHpAfter: brawlRes ? brawlRes.actorHpAfter : this.hp,
              hpBefore: brawlRes ? brawlRes.targetHpBefore : other.hp,
              hpAfter: brawlRes ? brawlRes.targetHpAfter : Math.max(15, other.hp - 18)
            });
            if (bv) bbVigId = bv.id;
          }
          if (typeof log === 'function') {
            log(`BOUNDARY BRAWL! ${this.name} clashed with neighbor ${other.name} on their homestead yard at (${other.x},${other.y})!`, 'drama', { pos: [other.x, other.y], npcId: this.id, vignetteId: bbVigId });
          }
        } else {
          const allowHomeBark = inOurEstate || (defenderNearMyYard && otherNearMyYard);
          const homeBark = hatedExile
            ? `Banished outcast!! Drive ${other.name} back!`
            : (allowHomeBark ? 'Out of our home—now!' : 'Stay away from our camp!');
          const homeThought = hatedExile
            ? 'Attacked a returning banished outcast!'
            : 'Stay away from our camp!';
          this.say(homeBark, 'danger', true, homeThought);
          if (typeof log === 'function') {
            const otherLabel = other.isExiled ? `${other.name} (Outcast)` : `trespasser ${other.name}`;
            log(`${this.name} confronted ${otherLabel} near the village!`, 'drama', { pos: [this.x, this.y], npcId: this.id });
          }
        }

        const alreadyFighting = other.combatTargetId === this.id;
        this.combatTargetId = other.id;
        this.combatTimer = 26;
        this.isNonLethalBrawl = Boolean(caughtExileSquatter || ((suspiciousTrespasser || isTurfEnemyOnYard) && !other.isExiled));
        if (!alreadyFighting) {
          world.stats.skirmishes++;
        }
        const fought = this.stepCombat(world, npcs, log);
        if (caughtExileSquatter || world.tickCount < (this._evictingSquatterUntil || 0)) {
          this.action = 'Evicting squatter from abandoned estate!';
        }
        return fought;
      }
    }
    return false;
  },

  findWalkableFleeTile(world, idealX, idealY, dirX = 0, dirY = 0) {
    if (!world) return { x: this.x, y: this.y };
    const T = Sim.CONFIG.TILES;
    const isValid = (cx, cy) => {
      if (!world.inBounds(cx, cy)) return false;
      if (world.isTileUnlocked && !world.isTileUnlocked(cx, cy)) return false;
      const t = world.grid[cy][cx];
      if (!t || t.onFire || t.frontierLocked || t.type === T.WATER) return false;
      return world.isTileWalkable(t) && (!this.isPassableForPath || this.isPassableForPath(t));
    };
    const ix = Math.max(1, Math.min(world.w - 2, idealX | 0));
    const iy = Math.max(1, Math.min(world.h - 2, idealY | 0));
    if (isValid(ix, iy)) return { x: ix, y: iy };
    for (let r = 1; r <= 8; r++) {
      let bestX = -1, bestY = -1, bestAlign = -999;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const cx = ix + dx, cy = iy + dy;
          if (!isValid(cx, cy)) continue;
          const align = (cx - this.x) * dirX + (cy - this.y) * dirY;
          if (align > bestAlign) { bestAlign = align; bestX = cx; bestY = cy; }
        }
      }
      if (bestX >= 0) return { x: bestX, y: bestY };
    }
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const cx = this.x + dx, cy = this.y + dy;
          if (isValid(cx, cy)) return { x: cx, y: cy };
        }
      }
    }
    return { x: this.x, y: this.y };
  },

  startExileRetreat(world, enemy) {
    this.combatTargetId = 0;
    this.combatTimer = 0;
    const anchorX = (world && world.spawnAnchorX !== undefined) ? world.spawnAnchorX : (world.w >> 1);
    const anchorY = (world && world.spawnAnchorY !== undefined) ? world.spawnAnchorY : (world.h >> 1);
    const awayDx = enemy ? Math.sign(this.x - enemy.x) : Math.sign(this.x - anchorX);
    const awayDy = enemy ? Math.sign(this.y - enemy.y) : Math.sign(this.y - anchorY);
    const dirX = (awayDx || (Math.random() < 0.5 ? -1 : 1));
    const dirY = (awayDy || (Math.random() < 0.5 ? -1 : 1));
    let rawX;
    let rawY;
    if (this.isExiled && this.findNearestMapEdgeExit) {
      const edge = this.findNearestMapEdgeExit(world);
      rawX = edge.x;
      rawY = edge.y;
    } else {
      const ub = world.unlockedBounds || { minX: 0, maxX: world.w - 1, minY: 0, maxY: world.h - 1 };
      const minX = Math.max(2, (ub.minX | 0) + 2);
      const maxX = Math.min(world.w - 3, (ub.maxX | 0) - 2);
      const minY = Math.max(2, (ub.minY | 0) + 2);
      const maxY = Math.min(world.h - 3, (ub.maxY | 0) - 2);
      rawX = Math.max(minX, Math.min(maxX, this.x + dirX * 12));
      rawY = Math.max(minY, Math.min(maxY, this.y + dirY * 10));
    }
    const safe = this.findWalkableFleeTile(world, rawX, rawY, dirX, dirY);
    const targetX = safe.x;
    const targetY = safe.y;
    this.fleeTarget = { x: targetX, y: targetY, ticks: 26 };
    this.homeX = targetX;
    this.homeY = targetY;
    if (world && world.day - this.lastSkirmishDay >= 2) {
      this.lastSkirmishDay = world.day;
      this.addJournal(world, 'Survived a fierce skirmish');
    }
    this.action = 'Fleeing into exile!';
    this.say('Mercy! Falling back!!', 'danger', true);
  },

  // v1.0.5: Lawful defense check — ONLY tribunal executions, Watchmen stopping active caught thieves, or fending off banished Outcasts are lawful!
  isLawfulDefenseKill(victim) {
    if (!victim) return true;
    if (victim.isCondemned) return true;
    if (victim.isExiled) return true;
    if (!this.isExiled && this.calling === 'Watchman' && victim.caughtTheftTimer > 0) return true;
    return false;
  },

  // v1.7.8c: Canonical unlawful-homicide forensic initializer shared by secret murders & unlawful combat manslaughter
  registerUnlawfulHomicideScene(world, npcs, victim, opts = null) {
    const o = opts || {};
    const killerWeapon = o.killerWeapon || this.tool || 'none';
    const kwDef = (Sim.CONFIG.TOOLS && Sim.CONFIG.TOOLS[killerWeapon]) || (Sim.CONFIG.TOOLS && Sim.CONFIG.TOOLS.none) || {};
    const woundType = o.woundType || kwDef.woundType || (killerWeapon === 'stone_axe' ? 'slash' : 'blunt');
    const isBloodless = woundType === 'poison' || o.bloodless === true;
    const killerId = o.killerIdOverride !== undefined ? o.killerIdOverride : this.id;
    const dropPos = world.findNearestPassableCorpseTile ? world.findNearestPassableCorpseTile(victim.x, victim.y) : { x: victim.x, y: victim.y };
    const mx = dropPos.x;
    const my = dropPos.y;
    const snuffedNear = (!isBloodless && world.findRecentSnuffedLampNear) ? world.findRecentSnuffedLampNear(mx, my, 5, 520) : null;
    const sceneLightLevel = world.getLightLevelAt ? world.getLightLevelAt(mx, my) : 0;
    const snappedLowPsyche = Boolean(o.snappedLowPsyche);
    const cs = {
      id: ++world.nextCaseId,
      subtype: o.subtype || 'secret_murder',
      motive: o.motive || '',
      x: mx,
      y: my,
      victimId: victim.id,
      victimName: victim.name,
      victimGen: victim.gen,
      victimAge: Math.floor(victim.ageDays),
      killerId,
      woundType,
      poisonBrewedById: o.poisonBrewedById || 0,
      poisonDoseTick: o.poisonDoseTick || 0,
      poisonerId: o.poisonerId || killerId,
      tickCreated: world.tickCount,
      dayCreated: world.day,
      bloodLevel: isBloodless ? 0.0 : 1.0,
      litAtTimeOfCrime: sceneLightLevel > 0,
      snuffedLamp: snuffedNear,
      snappedLowPsyche,
      occultSigil: Boolean(o.occultSigil),
      societyId: o.societyId || 0,
      discovered: false,
      custodyStage: 'undiscovered',
      sceneInspectTicks: 0,
      carrierId: 0,
      claimedByGravetenderId: 0,
      bodyRemoved: false,
      scrubbed: false,
      isNaturalCorpse: false,
      isSkeletal: false,
      spottedByMap: Object.create(null),
      alibiJailedIds: (() => {
        const ids = [];
        const rosterSnap = npcs || world._npcsRef;
        if (rosterSnap) {
          for (let ji = 0; ji < rosterSnap.length; ji++) {
            const jn = rosterSnap[ji];
            if (jn && jn.alive && jn.isImprisoned && !jn.isOffMap) ids.push(jn.id);
          }
        }
        return ids;
      })()
    };

    const csTile = world.grid[my][mx];
    csTile.crimeScene = cs;
    world.crimeScenes.push(cs);
    world.stats.murders++;
    if (snappedLowPsyche) {
      world.stats.psycheSnaps = (world.stats.psycheSnaps || 0) + 1;
    }
    if (world.recordStoryEvent) world.recordStoryEvent(1, cs.x, cs.y, killerId);
    if (world.recordSevereFeudEscalation && killerId === this.id) {
      const kEst = this.homeRoomId > 0 ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const vEst = victim.homeRoomId > 0 ? world.getEstateIdForRoom(victim.homeRoomId) : 0;
      if (kEst > 0 && vEst > 0 && kEst !== vEst) world.recordSevereFeudEscalation(kEst, vEst);
    }
    if (killerId === this.id && this.myMurderCases) {
      this.myMurderCases[cs.id] = 1;
    }
    if (!isBloodless) {
      this.bloodiedTimer = o.bloodiedTicks || 420;
      this.bloodiedCaseId = cs.id || 0;
      this.bloodiedVictimId = victim ? (victim.id || 0) : 0;
    }
    if (killerId === this.id && this.vendettaTargetId === victim.id) {
      this.vendettaTargetId = 0;
    }

    const logFn = o.log || null;
    const activateScene = (reporterNpc) => {
      const hasInsp = world.hasReachableInspectorForScene ? world.hasReachableInspectorForScene(mx, my, npcs) : true;
      cs.discovered = true;
      if (!cs.custodyStage || cs.custodyStage === 'undiscovered') {
        cs.custodyStage = hasInsp ? 'reported' : 'awaiting_pickup';
      }
      const cObj = world.openMurderCase(cs);
      if (cObj) cObj.custodyStage = cs.custodyStage;
      if (cs.custodyStage === 'reported' && world.reportToWatch) {
        world.reportToWatch(reporterNpc, null, 'crime_scene', mx, my, npcs, logFn, cs.id);
      }
      return cObj;
    };

    return { cs, mx, my, woundType, activateScene };
  },

  runPreventiveWatchCheck(world, npcs, mx, my, cs, activateScene) {
    if ((this.exposedDarkTraits && this.exposedDarkTraits.length > 0) || world.tickCount < (this._watchedByWatchmanUntil || 0)) {
      for (let wi = 0; wi < npcs.length; wi++) {
        const wm = npcs[wi];
        if (!wm || wm === this || wm.isOffMapOrOut(world) || wm.isImprisoned || wm.calling !== 'Watchman') continue;
        if ((Math.abs(wm.x - mx) + Math.abs(wm.y - my)) <= 14) {
          activateScene(wm);
          wm.setDirectSuspicion(cs.id, this.id, 0.88, 'eyewitness');
          return true;
        }
      }
    }
    return false;
  },

  // v1.0.5: Close the "Lethal Brawl License-to-Kill" loophole — unlawful skirmish kills are Manslaughter / Murder!
  handleCombatKill(world, npcs, victim, toolDef, motiveLabel, log) {
    if (!victim || !victim.alive) return;

    // v1.2.0: Single combined Execution Banner, executioner journal entry & separate deaths.execution telemetry!
    if (victim.isCondemned || victim.wasCondemned) {
      const tc = victim.condemnedCase;
      const wasFleeing = Boolean(
        victim.fleeTarget ||
        victim.fleeingToOutlands ||
        /Fleeing/i.test(victim.action || '')
      );
      const isArson = Boolean(tc && tc.crimeType === 'arson');
      const isGuilty = tc ? (victim.id === tc.killerId) : true;

      if (tc && world && world.stats) {
        if (!tc._verdictTruthCounted) {
          tc._verdictTruthCounted = true;
          if (isGuilty) world.stats.tribunalGuilty++;
          else world.stats.tribunalInnocent++;
        }

        if (!isGuilty && npcs) {
          const grudgeTarget = (tc.leadAccuserId > 0 && npcs[tc.leadAccuserId - 1] && npcs[tc.leadAccuserId - 1].alive)
            ? npcs[tc.leadAccuserId - 1]
            : this;
          for (let ki = 0; ki < npcs.length; ki++) {
            const kin = npcs[ki];
            if (!kin || !kin.alive || kin === victim || kin === grudgeTarget) continue;
            const isImmediateFamily = kin.partnerId === victim.id ||
              (kin.parentIds && (kin.parentIds[0] === victim.id || kin.parentIds[1] === victim.id)) ||
              (victim.parentIds && (victim.parentIds[0] === kin.id || victim.parentIds[1] === kin.id));
            if (isImmediateFamily) {
              kin.adjustTrust(grudgeTarget.id, -0.80);
              if (kin !== this) kin.adjustTrust(this.id, -0.55);
              if (kin.awakenTraumaTrait && Math.random() < 0.55) {
                kin.awakenTraumaTrait('vengeful', world, `Swore blood vengeance on ${grudgeTarget.name} for wrongfully executing ${victim.name}`, {
                  cause: 'wrongful_execution',
                  target: grudgeTarget.name,
                  executedKin: victim.name
                });
                if (kin.setVendetta) kin.setVendetta(grudgeTarget.id);
              }
            }
          }
        }
      }

      // Clear isCondemned/condemnedCase BEFORE victim.die() so die() suppresses the old duplicate JUSTICE SERVED / SALEM TRAGEDY toast!
      victim.isCondemned = false;
      victim.condemnedCase = null;
      victim.wasCondemned = true;

      this.addJournal(world, `Carried out the trial execution of ${victim.name}`);
      this.action = `Executed condemned ${victim.name}`;

      const execRole = this.getRoleLabel ? this.getRoleLabel() : (this.calling || 'Villager');
      const execLabel = `${this.name} (${execRole})`;
      const fleeClause = wasFleeing ? ' while fleeing' : '';
      let banner = '';
      if (tc) {
        const isRacket = tc.crimeType === 'racketeering';
        const isCult = tc.crimeType === 'dark_cult';
        const crimePhrase = isRacket
          ? `${tc.victimName}'s racketeering`
          : (isCult
            ? `${tc.victimName}'s dark conspiracy`
            : (isArson ? `torching ${tc.victimName}` : `${tc.victimName}'s murder`));
        if (isGuilty) {
          const truthLabel = isRacket ? 'True Racketeer' : (isCult ? 'True Cultist' : (isArson ? 'True Arsonist' : 'True Killer'));
          banner = `JUSTICE DROPPED! ${victim.name} was officially flattened by the Town Anvil${fleeClause} under ${execLabel}'s supervision for ${crimePhrase} (${truthLabel})!`;
        } else {
          const realCulpritWord = isRacket ? 'racketeer' : (isCult ? 'heretic' : (isArson ? 'arsonist' : 'killer'));
          banner = `JUSTICE DROPPED (WRONGFUL EXECUTION)! Innocent ${victim.name} was officially flattened by the Town Anvil${fleeClause} under ${execLabel}'s supervision for ${crimePhrase} — the real ${realCulpritWord} remains at large!`;
        }
      } else {
        banner = `JUSTICE DROPPED! Condemned outlaw ${victim.name} was officially flattened by the Town Anvil${fleeClause} under ${execLabel}'s supervision!`;
      }

      if (npcs && world.inBounds(victim.x, victim.y)) {
        for (let wi = 0; wi < npcs.length; wi++) {
          const w = npcs[wi];
          if (!w || w.isOffMapOrOut(world) || w.isImprisoned || w === this || w === victim || w.getStage() === 'Child') continue;
          if (w.isCloseKin && w.isCloseKin(victim)) continue;
          if (w.partnerId === victim.id) continue;
          if (Math.abs(w.x - victim.x) + Math.abs(w.y - victim.y) <= 9 && w.adjustPsyche) {
            w.adjustPsyche(-18, 'duty');
          }
        }
      }
      const execHpBefore = Math.max(1, Math.round(victim.hp || 100));
      let execVigId = 0;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const ev = Sim.DVR.recordVignette(world, {
          category: 'execution',
          force: true,
          priority: true,
          headline: `Justice Dropped: ${victim.name} Flattened by Town Anvil`,
          x: victim.x,
          y: victim.y,
          originX: this.x,
          originY: this.y,
          actor: this,
          target: victim,
          hpBefore: execHpBefore,
          hpAfter: 0,
          weaponUsed: 'none',
          verdict: 'JUSTICE DROPPED!'
        });
        if (ev) execVigId = ev.id;
      }
      if (world && world.recordAnvilDrop) {
        world.recordAnvilDrop(victim.x, victim.y, victim.id);
      }
      victim.die(banner, log, world, 'execution', { vignetteId: execVigId });
      victim.wasCondemned = true;
      return;
    }

    if (this.isLawfulDefenseKill(victim)) {
      if (victim.isSpecialGuest && !victim.isCondemned && !victim.wasCondemned &&
          Sim.SpecialAbilities && Sim.SpecialAbilities.interceptLethalAttack(world, this, victim, motiveLabel || 'combat', npcs, log)) {
        return;
      }
      const vicLabel = victim.isExiled ? `${victim.name} (Outcast)` : victim.name;
      const myLabel = this.isExiled ? `${this.name} (Outcast)` : this.name;
      victim.die(`${vicLabel} was slain in combat by ${myLabel} wielding ${toolDef.name}!`, log, world, 'combat');
      return;
    }

    if (victim.isSpecialGuest && !victim.isCondemned && !victim.wasCondemned &&
        Sim.SpecialAbilities && Sim.SpecialAbilities.interceptLethalAttack(world, this, victim, motiveLabel || 'skirmish', npcs, log)) {
      return;
    }

    const killerWeapon = this.tool || 'none';
    const curPsyche = this.psyche !== undefined ? this.psyche : 72;
    const snappedLowPsyche = Boolean((this.isCleanTraited ? this.isCleanTraited() : false) && curPsyche < 20);
    if (!world.inBounds(victim.x, victim.y)) {
      victim.die(`${victim.name} was slain in combat by ${this.name} wielding ${toolDef.name}!`, log, world, 'combat');
      return;
    }
    const hom = this.registerUnlawfulHomicideScene(world, npcs, victim, {
      subtype: 'brawl_manslaughter',
      motive: motiveLabel || 'skirmish',
      killerWeapon,
      snappedLowPsyche,
      bloodiedTicks: 220,
      log
    });
    const { cs, mx, my, woundType, activateScene } = hom;
    this.addJournal(world, `Killed ${victim.name} in a lethal street skirmish`);

    const spottedByMap = cs.spottedByMap;
    let witnessCount = 0;
    let firstWitness = null;

    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (!w || w.isOffMapOrOut(world) || w.isImprisoned || w === this || w === victim || w.getStage() === 'Child' || w.isSleeping) continue;
      const wd = Math.abs(w.x - mx) + Math.abs(w.y - my);
      const sInfo = this.getCrimeSightRanges(world, mx, my, w);
      const sight = sInfo.eyeSight + 1; // Open street brawl shouts carry +1 tile further than stealth ambushes
      if (wd <= sight) {
        // v3.5.0: Theodore Mundy witnesses are 50% less likely to report him
        if (this.specialGuestId === 'theodore_mundy' && Math.random() < 0.50) {
          continue;
        }
        witnessCount++;
        if (!firstWitness) firstWitness = w;
        w.adjustTrust(this.id, -0.98);
        if (w.adjustPsyche) {
          const isWitKin = w.partnerId === victim.id || (w.isCloseKin && w.isCloseKin(victim));
          w.adjustPsyche(-18, isWitKin ? 'personal' : 'duty');
        }
      } else if (wd <= sInfo.periphSight + 1) {
        spottedByMap[w.id] = this.id;
      }
    }

    // v1.4.2 Preventive Watch: if killer was already exposed & Watchman-watched, nearby Watchmen lock immediate high suspicion!
    this.runPreventiveWatchCheck(world, npcs, mx, my, cs, activateScene);

    if (firstWitness) {
      activateScene(firstWitness);
      world.recordCaseAnchor(cs.id, this.id, 'eyewitness');
      world.broadcastMurderDiscovery(cs, npcs, firstWitness);
      for (let i = 0; i < npcs.length; i++) {
        const w = npcs[i];
        if (!w || w.isOffMapOrOut(world) || w.isImprisoned || w === this || w === victim || w.getStage() === 'Child' || w.isSleeping) continue;
        const wd = Math.abs(w.x - mx) + Math.abs(w.y - my);
        const sInfo = this.getCrimeSightRanges(world, mx, my, w);
        if (wd <= sInfo.eyeSight + 1) {
          w.setDirectSuspicion(cs.id, this.id, 1.0, 'eyewitness');
          const isImmediateKin = w.partnerId === victim.id || victim.partnerId === w.id ||
            (victim.parentIds && (victim.parentIds[0] === w.id || victim.parentIds[1] === w.id)) ||
            (w.parentIds && (w.parentIds[0] === victim.id || w.parentIds[1] === victim.id));
          if (isImmediateKin && w.hasTrait('vengeful')) {
            w.setVendetta(this.id);
          }
        }
      }
      firstWitness.say(`MURDER!! ${this.name} struck down ${victim.name} in front of us!!`, 'danger', true, 'Witnessed a murder firsthand!!');
    }

    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `${this.name} (${this.calling}) killed clanmate ${victim.name} in skirmish (${motiveLabel}, ${woundType}) at (${mx},${my})`, {
        type: 'murder',
        subtype: 'brawl_manslaughter',
        caseId: cs.id,
        killer: this.name,
        killerId: this.id,
        calling: this.calling,
        traits: [...this.traits],
        victim: victim.name,
        victimId: victim.id,
        motive: motiveLabel,
        trust: +this.getTrust(victim.id).toFixed(2),
        weapon: killerWeapon,
        woundType,
        witnessCount,
        snapped_low_psyche: Boolean(snappedLowPsyche),
        psyche: Math.round(curPsyche),
        pos: [mx, my]
      }, world);
    }
    let msVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const mv = Sim.DVR.recordVignette(world, {
        category: 'murder',
        headline: `Slain: ${this.name} Killed ${victim.name}`,
        x: mx,
        y: my,
        originX: this.x,
        originY: this.y,
        actor: this,
        target: victim,
        hpBefore: Math.max(1, Math.round(victim.hp || 60)),
        hpAfter: 0,
        weaponUsed: killerWeapon,
        actorFlags: { bloodied: true }
      });
      if (mv) msVigId = mv.id;
    }
    if (Sim.Audio && Sim.Audio.playStinger) Sim.Audio.playStinger('slash');

    const roleTag = this.isExiled
      ? ' (Outcast)'
      : ((this.calling && this.calling !== 'Villager') ? ` (${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(this.calling) : this.calling})` : '');
    victim.dieMurdered(world);
    if (victim.notifySwornPartnerOfAttack) victim.notifySwornPartnerOfAttack(world, npcs, this, 'murder');
    if (typeof log === 'function') {
      log(
        `MANSLAUGHTER! ${this.name}${roleTag} slew ${victim.name} with ${toolDef.name} at (${mx},${my})${witnessCount > 0 ? ` (${witnessCount} eyewitnesses!)` : ''}!`,
        'crime',
        { pos: [mx, my], npcId: this.id, vignetteId: msVigId }
      );
    }
  },

  // v2.0.0i: Physical Watchman Pursuit, Apprehension & Paired Stone Gaol Escort
  _hasActiveFlameNear(world, radius = 2) {
    if (!world || !world.grid) return false;
    const minY = Math.max(0, this.y - radius);
    const maxY = Math.min(world.h - 1, this.y + radius);
    const minX = Math.max(0, this.x - radius);
    const maxX = Math.min(world.w - 1, this.x + radius);
    for (let y = minY; y <= maxY; y++) {
      const row = world.grid[y];
      for (let x = minX; x <= maxX; x++) {
        if (row[x] && row[x].onFire) return true;
      }
    }
    return false;
  },

  stepEscortDuty(world, npcs, log) {
    if (this.escortPrisonerId <= 0) return false;
    const prisoner = npcs ? npcs[this.escortPrisonerId - 1] : null;
    const gaol = world && world.gaol;
    if (!prisoner || !prisoner.alive || prisoner.isImprisoned || prisoner.isOffMap || !gaol) {
      if (prisoner && prisoner.detainedById === this.id) {
        prisoner.detainedById = 0;
        prisoner._escortTicks = 0;
      }
      this.escortPrisonerId = 0;
      this._escortTicks = 0;
      return false;
    }

    // Emergent interruption: officer stunned, severely wounded, or fleeing active flames -> prisoner breaks free!
    if ((this.stunTimer || 0) > 0 || (this.hp || 0) < 18 || this._hasActiveFlameNear(world, 2)) {
      if (prisoner.detainedById === this.id) {
        prisoner.detainedById = 0;
        prisoner._escortTicks = 0;
        prisoner.say('I broke free!', 'danger', true, 'Broke free when escort faltered!');
      }
      this.escortPrisonerId = 0;
      this._escortTicks = 0;
      return false;
    }

    this.isSleeping = false;
    this.combatTargetId = 0;
    this.homeProject = null;
    this.bridgeTarget = null;

    // 1. Pursuit Phase (not yet detained)
    if (prisoner.detainedById !== this.id) {
      if (prisoner.detainedById > 0 || world.tickCount >= (prisoner.arrestWantedUntil || 0)) {
        this.escortPrisonerId = 0;
        this._escortTicks = 0;
        return false;
      }
      const pDist = Math.max(Math.abs(prisoner.x - this.x), Math.abs(prisoner.y - this.y));
      if (pDist <= 1) {
        // v2.2.1: Standard villagers yield; cornered murderers / syndicate / bloodthirsty / wrathful / vengeful may resist arrest!
        const canResist = Boolean(
          !prisoner.hasTrait('pacifist') && !prisoner.hasTrait('coward') && prisoner.hp >= 35 &&
          (prisoner.serialKillCount > 0 || (prisoner._pendingRemandCaseId || 0) > 0 ||
           prisoner.societyType === 'syndicate' || prisoner.hasTrait('bloodthirsty') ||
           prisoner.hasTrait('wrathful') || prisoner.hasTrait('vengeful') || prisoner._forceResistArrest)
        );
        const resisted = canResist && (Boolean(prisoner._forceResistArrest) || Math.random() < 0.60);
        let arrestBrawl = null;
        if (resisted && this.resolveBrawl) {
          prisoner._forceResistArrest = false;
          arrestBrawl = this.resolveBrawl(world, npcs, prisoner, { isWatchmanArrest: true, resistedArrest: true, lethal: false }, log);
          if (arrestBrawl.winnerSlot === 2) {
            // Outlaw broke free in resisting clash!
            this.stunTimer = Math.max(this.stunTimer || 0, 14);
            prisoner.arrestWantedUntil = world.tickCount + 240;
            this.action = `Staggered by resisting ${prisoner.name}!`;
            prisoner.action = `Broke free from ${this.name}!`;
            this.say(`Dammit—${prisoner.name} fought off the arrest!`, 'danger', true);
            let resVigId = 0;
            if (Sim.DVR && Sim.DVR.recordVignette) {
              const rv = Sim.DVR.recordVignette(world, {
                category: 'apprehension',
                headline: `Resisted Arrest: ${prisoner.name} fought off ${this.name}`,
                x: prisoner.x, y: prisoner.y,
                actor: this, target: prisoner,
                isMutual: true, resistedArrest: true,
                roundMask: arrestBrawl.roundMask, roundCount: arrestBrawl.roundCount,
                dmgLeft: arrestBrawl.dmgLeft, dmgRight: arrestBrawl.dmgRight,
                winnerSlot: 2,
                actorHpBefore: arrestBrawl.actorHpBefore, actorHpAfter: arrestBrawl.actorHpAfter,
                hpBefore: arrestBrawl.targetHpBefore, hpAfter: arrestBrawl.targetHpAfter,
                verdict: 'RESISTED ARREST'
              });
              if (rv) resVigId = rv.id;
            }
            const emitRes = typeof log === 'function' ? log : world.log;
            if (emitRes) emitRes(`RESISTED ARREST! ${prisoner.name} fought off ${this.name} and bolted!`, 'crime', { pos: [prisoner.x, prisoner.y], npcId: prisoner.id, vignetteId: resVigId });
            return true;
          }
          // Watchman subdued resisting outlaw -> add resisting charge!
          prisoner._pendingJailDays = (prisoner._pendingJailDays || 2) + 1;
          prisoner._pendingJailReason = `${prisoner._pendingJailReason || 'crimes'} + resisting arrest`;
        }
        prisoner.detainedById = this.id;
        prisoner._escortTicks = 0;
        this._escortTicks = 0;
        prisoner.combatTargetId = 0;
        prisoner.combatTimer = 0;
        prisoner.fleeTarget = null;
        prisoner.isSleeping = false;
        prisoner.homeProject = null;
        prisoner.bridgeTarget = null;
        prisoner.journeyLock = null;
        if (prisoner.dropCarriedCorpse) prisoner.dropCarriedCorpse(world);
        if (prisoner.clearWorkErrand) prisoner.clearWorkErrand();
        this.action = `Escorting ${prisoner.name} to Town Jail`;
        prisoner.action = `Marched to Town Jail by ${this.name}`;
        this.say(resisted ? `Subdued you, ${prisoner.name}! Resisting adds a day in irons!` : `Got you, ${prisoner.name}! To the Town Jail!`, 'danger', true, `Apprehended ${prisoner.name}`);
        let appVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const av = Sim.DVR.recordVignette(world, {
            category: 'apprehension',
            headline: resisted ? `Subdued & Apprehended: ${prisoner.name}` : `Apprehended: ${prisoner.name}`,
            x: prisoner.x,
            y: prisoner.y,
            actor: this,
            target: prisoner,
            targetFlags: { inIrons: true },
            isMutual: Boolean(arrestBrawl),
            resistedArrest: resisted,
            roundMask: arrestBrawl ? arrestBrawl.roundMask : 0,
            roundCount: arrestBrawl ? arrestBrawl.roundCount : 0,
            dmgLeft: arrestBrawl ? arrestBrawl.dmgLeft : 0,
            dmgRight: arrestBrawl ? arrestBrawl.dmgRight : 0,
            winnerSlot: 1,
            actorHpBefore: arrestBrawl ? arrestBrawl.actorHpBefore : this.hp,
            actorHpAfter: arrestBrawl ? arrestBrawl.actorHpAfter : this.hp,
            hpBefore: arrestBrawl ? arrestBrawl.targetHpBefore : prisoner.hp,
            hpAfter: arrestBrawl ? arrestBrawl.targetHpAfter : prisoner.hp,
            verdict: resisted ? 'RESISTED — SUBDUED' : 'APPREHENDED'
          });
          if (av) appVigId = av.id;
        }
        const emitLog = typeof log === 'function' ? log : world.log;
        if (emitLog) {
          emitLog(
            resisted
              ? `APPREHENDED! ${prisoner.name} resisted arrest, but ${this.name} subdued them and began marching them to Town Jail (+1 day).`
              : `APPREHENDED! ${this.name} caught ${prisoner.name} and began marching them to Town Jail.`,
            'crime',
            { pos: [prisoner.x, prisoner.y], npcId: prisoner.id, vignetteId: appVigId }
          );
        }
        return true;
      }
      this._escortTicks = (this._escortTicks || 0) + 1;
      if (this._escortTicks > 360) {
        this.escortPrisonerId = 0;
        this._escortTicks = 0;
        return false;
      }
      this.moveToward(world, prisoner.x, prisoner.y);
      this.moveCooldown = 1;
      this.action = `Pursuing suspect ${prisoner.name}!`;
      return true;
    }

    // 2. Paired Escort Phase -> walk tile-by-tile to Stone Gaol entrance
    const doorX = gaol.doorX >= 0 ? gaol.doorX : gaol.cellX;
    const doorY = gaol.doorY >= 0 ? gaol.doorY : gaol.cellY;
    const offDoorD = Math.max(Math.abs(this.x - doorX), Math.abs(this.y - doorY));
    const offCellD = Math.max(Math.abs(this.x - gaol.cellX), Math.abs(this.y - gaol.cellY));
    const prDoorD = Math.max(Math.abs(prisoner.x - doorX), Math.abs(prisoner.y - doorY));
    const prCellD = Math.max(Math.abs(prisoner.x - gaol.cellX), Math.abs(prisoner.y - gaol.cellY));

    const arrived = (Math.min(offDoorD, offCellD) <= 1 && Math.min(prDoorD, prCellD) <= 2) ||
                    Math.min(prDoorD, prCellD) <= 1;
    if (arrived || (this._escortTicks || 0) >= 300) {
      const days = prisoner._pendingJailDays || 2;
      const reason = prisoner._pendingJailReason || 'village crimes';
      const isShort = Boolean(prisoner._pendingJailShort);
      const remandId = prisoner._pendingRemandCaseId || 0;
      this.escortPrisonerId = 0;
      this._escortTicks = 0;
      world.imprisonConvict(prisoner, days, reason, this, npcs, log, {
        shortDetention: isShort,
        remandCaseId: remandId
      });
      this.action = `Locked ${prisoner.name} in Town Jail`;
      return true;
    }

    this._escortTicks = (this._escortTicks || 0) + 1;
    const pairDist = Math.max(Math.abs(this.x - prisoner.x), Math.abs(this.y - prisoner.y));
    if (pairDist > 3) {
      this.moveToward(world, prisoner.x, prisoner.y);
      this.moveCooldown = 1;
      this.action = `Escorting ${prisoner.name} to Town Jail`;
      return true;
    }
    if (pairDist > 2) {
      this.moveCooldown = 1;
      this._didStationaryWork = true;
      this.action = `Escorting ${prisoner.name} to Town Jail`;
      return true;
    }
    if (!this.moveToward(world, doorX, doorY)) {
      this.moveAdjacentTo(world, doorX, doorY);
    }
    this.moveCooldown = 2;
    this.action = `Escorting ${prisoner.name} to Town Jail`;
    return true;
  },

  stepDetainedOrWanted(world, npcs, log) {
    // 1. Detained prisoner marches behind/beside escorting officer
    if (this.detainedById > 0) {
      const escort = npcs ? npcs[this.detainedById - 1] : null;
      if (!escort || !escort.alive || escort.isOffMap || (escort.stunTimer || 0) > 0 ||
          escort.escortPrisonerId !== this.id || this._hasActiveFlameNear(world, 2)) {
        if (escort && escort.escortPrisonerId === this.id) {
          escort.escortPrisonerId = 0;
          escort._escortTicks = 0;
        }
        this.detainedById = 0;
        this._escortTicks = 0;
        return false;
      }
      this.isSleeping = false;
      this.combatTargetId = 0;
      this.fleeTarget = null;
      const dist = Math.max(Math.abs(this.x - escort.x), Math.abs(this.y - escort.y));
      if (dist > 1) {
        this.moveToward(world, escort.x, escort.y);
        this.moveCooldown = 1;
      } else {
        this.moveCooldown = 1;
        this._didStationaryWork = true;
      }
      this.action = `Marched to Town Jail by ${escort.name}`;
      return true;
    }

    // 2. Wanted suspect attempts to flee pursuing officer (slower than Watchman sprint!)
    if (world.tickCount < (this.arrestWantedUntil || 0)) {
      let pursuer = null;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (o && o.alive && !o.isOffMap && o.escortPrisonerId === this.id) {
          pursuer = o;
          break;
        }
      }
      if (!pursuer && world.tickCount % 15 === this.id % 15 && world.hasOpenGaolCell && world.hasOpenGaolCell(npcs)) {
        const off = world.findArrestEscortOfficer ? world.findArrestEscortOfficer(this, null, npcs) : null;
        if (off) {
          off.escortPrisonerId = this.id;
          off._escortTicks = 0;
          pursuer = off;
        }
      }
      if (!pursuer) return false;
      const pd = Math.abs(pursuer.x - this.x) + Math.abs(pursuer.y - this.y);
      if (pd > 24) return false;

      let bestX = -1;
      let bestY = -1;
      let bestScore = pd;
      for (let k = 0; k < 4; k++) {
        const d = DIRS_4[k];
        const nx = this.x + d[0];
        const ny = this.y + d[1];
        if (!world.inBounds(nx, ny) || !this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
        const sc = Math.abs(pursuer.x - nx) + Math.abs(pursuer.y - ny);
        if (sc > bestScore) {
          bestScore = sc;
          bestX = nx;
          bestY = ny;
        }
      }
      if (bestX >= 0) {
        this.commitFootstep(world, bestX, bestY, 2);
      } else {
        this.moveCooldown = 2;
      }
      this.action = 'Fleeing after caught crime!';
      return true;
    }
    return false;
  },

  // v1.1.6: Condemned Fugitive AI & Active Watchman / Accuser Execution Pursuit
  stepCondemnedFugitive(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return true;
    this.isSleeping = false;
    this.homeProject = null;
    this.bridgeTarget = null;
    this.journeyLock = null;
    if (this.clearWorkErrand) this.clearWorkErrand();

    // Find closest active pursuer / Watchman
    let nearestPursuer = null;
    let nearestD = 999;
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isExiled || o.isCondemned || o.getStage() === 'Child') continue;
        if (o.combatTargetId === this.id || o.calling === 'Watchman') {
          const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
          if (d < nearestD) {
            nearestD = d;
            nearestPursuer = o;
          }
        }
      }
    }

    // If fugitive reached the valley map perimeter cleanly clear of pursuers & town, convert into permanent Outcast!
    // (v1.1.8: Repeat-offender Outlaws already exiled near the border must survive >= 95 ticks of active bounty pursuit before escaping!)
    const ubFug = world.unlockedBounds || { minX: 0, maxX: world.w - 1, minY: 0, maxY: world.h - 1 };
    const atMapEdge = this.x <= (ubFug.minX | 0) + 2 || this.x >= (ubFug.maxX | 0) - 3 ||
                      this.y <= (ubFug.minY | 0) + 2 || this.y >= (ubFug.maxY | 0) - 3;
    const distFromTown = world.minDistToClanTown ? world.minDistToClanTown(this.x, this.y, npcs) : 99;
    const outlawPursuitElapsed = !this.wasAlreadyExiledOutlaw || (260 - (this.condemnedTimer || 0)) >= 95;
    if (atMapEdge && nearestD > 5 && distFromTown >= 20 && outlawPursuitElapsed) {
      this.completeCondemnedEscapeIntoExile(world, log);
      return true;
    }

    // If indoors, bolt out the door immediately!
    const cur = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    if (cur && cur.isIndoors) {
      this._indoorDwellUntil = 0;
      if (this.stepExitIndoorsFirst(world, 'Fleeing execution!')) return true;
    }

    // Check if an executioner has cornered us at melee range (dist <= 1) with no safe step that increases distance!
    if (nearestPursuer && nearestD <= 1) {
      let bestEscX = -1;
      let bestEscY = -1;
      let bestMinP = -1;
      for (let k = 0; k < 8; k++) {
        const nx = this.x + DIRS_8[k][0];
        const ny = this.y + DIRS_8[k][1];
        if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
        if (world.grid[ny][nx].isIndoors) continue;
        let minPD = 999;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (o && !o.isOffMapOrOut(world) && !o.isImprisoned && o !== this && (o.combatTargetId === this.id || o.calling === 'Watchman')) {
            const pd = Math.abs(o.x - nx) + Math.abs(o.y - ny);
            if (pd < minPD) minPD = pd;
          }
        }
        if (minPD > 1 && minPD > bestMinP) {
          bestMinP = minPD;
          bestEscX = nx;
          bestEscY = ny;
        }
      }

      if (bestEscX < 0 && !this.hasTrait('pacifist') && !this.hasTrait('coward')) {
        // Cornered with nowhere to run -> fight back in desperation!
        this.fleeTarget = null;
        this.combatTargetId = nearestPursuer.id;
        this.combatTimer = 14;
        this.isNonLethalBrawl = false;
        this.stepCombat(world, npcs, log);
        this.action = 'Cornered—fighting executioners!';
        return true;
      }
      if (bestEscX >= 0) {
        this.combatTargetId = 0;
        this.commitFootstep(world, bestEscX, bestEscY, 2);
        this.action = 'Fleeing execution!';
        return true;
      }
    }

    // Pick the farthest walkable map-border corner away from town & pursuers
    const corners = [
      [2, 2], [world.w - 3, 2], [2, world.h - 3], [world.w - 3, world.h - 3],
      [world.w >> 1, 2], [world.w >> 1, world.h - 3]
    ];
    let escX = 2;
    let escY = 2;
    let bestCornerScore = -9999;
    for (let i = 0; i < corners.length; i++) {
      let cx = corners[i][0];
      let cy = corners[i][1];
      if (!world.inBounds(cx, cy) || !this.isPassableForPath(world.grid[cy][cx])) {
        // Nudge 1-2 tiles inward if a tree/boulder/river sits on the exact corner
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (world.inBounds(cx + dx, cy + dy) && this.isPassableForPath(world.grid[cy + dy][cx + dx])) {
              cx += dx;
              cy += dy;
              dy = 9;
              break;
            }
          }
        }
      }
      const townD = world.minDistToClanTown ? world.minDistToClanTown(cx, cy, npcs) : 25;
      const pD = nearestPursuer ? (Math.abs(cx - nearestPursuer.x) + Math.abs(cy - nearestPursuer.y)) : 20;
      const sc = townD * 1.4 + pD * 0.9 - (Math.abs(cx - this.x) + Math.abs(cy - this.y)) * 0.25;
      if (sc > bestCornerScore) {
        bestCornerScore = sc;
        escX = cx;
        escY = cy;
      }
    }

    this.combatTargetId = 0;
    if (this.moveToward(world, escX, escY)) {
      this.action = 'Fleeing execution!';
      return true;
    }

    // Fallback away-step from pursuer or town
    let awayX = -1;
    let awayY = -1;
    let bestD = -1;
    const refX = nearestPursuer ? nearestPursuer.x : (world.w >> 1);
    const refY = nearestPursuer ? nearestPursuer.y : (world.h >> 1);
    for (let k = 0; k < 8; k++) {
      const nx = this.x + DIRS_8[k][0];
      const ny = this.y + DIRS_8[k][1];
      if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      if (world.grid[ny][nx].isIndoors) continue;
      const d = Math.abs(nx - refX) + Math.abs(ny - refY);
      if (d > bestD) {
        bestD = d;
        awayX = nx;
        awayY = ny;
      }
    }
    if (awayX >= 0) {
      this.commitFootstep(world, awayX, awayY, 2);
    }
    this.action = 'Fleeing execution!';
    return true;
  },

  stepPursuingCondemned(world, npcs, log) {
    if (!npcs || this.warmth < 25 || this.hunger < 18 || this.isOffMapOrOut(world) || this.isExiled || this.isCondemned || this.hasTrait('pacifist') || this.hasTrait('coward')) return false;
    if (this.geniusRole === 'Sleuth' && this.hasOtherLivingWatchman && this.hasOtherLivingWatchman(world, npcs)) return false;

    let target = null;
    let bestD = 999;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || !o.isCondemned) continue;
      const tc = o.condemnedCase;
      const isDuty = this.calling === 'Watchman' ||
                     this.hasTrait('inquisitor') ||
                     this.hasTrait('zealot') ||
                     (tc && (tc.leadAccuserId === this.id || this.getSuspicion(tc.id, o.id) >= 0.60));
      if (!isDuty) continue;
      const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
      if (d <= 60 && d < bestD) {
        bestD = d;
        target = o;
      }
    }
    if (!target) return false;

    if (bestD >= 2 && Sim.DVR && Sim.DVR.recordVignette) {
      const pv = Sim.DVR.recordVignette(world, {
        category: 'pursuit',
        subMode: 'manhunt',
        headline: `Manhunt: ${this.name} pursuing ${target.name}`,
        x: target.x,
        y: target.y,
        originX: this.x,
        originY: this.y,
        actor: this,
        target
      });
      const emitPursuit = typeof log === 'function' ? log : world.log;
      if (pv && pv.id > 0 && emitPursuit) {
        emitPursuit(`MANHUNT! ${this.name} set off in pursuit of condemned ${target.name}!`, 'crime', { pos: [target.x, target.y], npcId: this.id, vignetteId: pv.id });
      }
    }
    this.fleeTarget = null;
    this.journeyLock = null;
    if (this.clearWorkErrand) this.clearWorkErrand();
    this.combatTargetId = target.id;
    this.combatTimer = Math.max(this.combatTimer, 120);
    this.isNonLethalBrawl = false;
    this._lethalFightTargetId = target.id;
    if (world.inBounds(this.x, this.y) && world.grid[this.y][this.x].isIndoors) {
      this._indoorDwellUntil = 0;
      if (this.stepExitIndoorsFirst(world, `Pursuing condemned ${target.name}!`)) return true;
    }
    return this.stepCombat(world, npcs, log);
  },

  haltAllNonLethalAttackersOnYield(world, npcs, yieldedNpc) {
    if (!npcs || !yieldedNpc) return;
    let arrestingWatchman = null;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o.isOffMapOrOut(world) || o === yieldedNpc) continue;
      if (o.combatTargetId === yieldedNpc.id && !o.canFinishYieldingOpponent(yieldedNpc)) {
        if (!arrestingWatchman && o.calling === 'Watchman') {
          arrestingWatchman = o;
        }
        o.combatTargetId = 0;
        o.combatTimer = 0;
        o.isNonLethalBrawl = false;
        o._lethalFightTargetId = 0;
        if (world && world.recordBrawlTruce) {
          world.recordBrawlTruce(o, yieldedNpc, 300);
        }
      }
    }
    // v1.1.9 + v2.0.0i: Watchman subduing a repeat thief with an open Stone Gaol cell initiates physical escort!
    if (arrestingWatchman && world && world.hasOpenGaolCell && world.hasOpenGaolCell(npcs) &&
        !yieldedNpc.isExiled && !yieldedNpc.isImprisoned && !yieldedNpc.isCondemned &&
        yieldedNpc.caughtTheftTimer > 0 && (yieldedNpc.witnessedThefts || 0) >= 2) {
      const days = 3 + Math.floor(Math.random() * 2);
      world.initiateGaolArrest(yieldedNpc, days, 'repeat thievery', arrestingWatchman, npcs, world.log);
    }
  },

  // v2.2.1: Structured two-way brawl resolver (2-4 exchange rounds, weapon tiers, traits, mutual HP loss & initiator can lose!)
  resolveBrawl(world, npcs, opponent, opts = null, log = null) {
    const o = opts || {};
    const tierFor = (toolId) => {
      if (o.isTavern) return 1;
      if (toolId === 'iron_blade') return 5;
      if (toolId === 'iron_axe') return 4;
      if (toolId === 'stone_axe') return 3;
      if (toolId === 'wood_club') return 2;
      return 1;
    };
    const isDeferentialArrest = Boolean(o.isWatchmanArrest && !o.resistedArrest);
    if (!o.lethal && !o.isWatchmanArrest && opponent &&
        (this.onCd(Sim.CD.BRAWL_PACIFIED, world.tickCount) || opponent.onCd(Sim.CD.BRAWL_PACIFIED, world.tickCount))) {
      return {
        isMutual: false,
        resistedArrest: false,
        roundMask: 0,
        roundCount: 0,
        dmgLeft: 0,
        dmgRight: 0,
        winnerSlot: 1,
        actorHpBefore: Math.round(this.hp || 100),
        actorHpAfter: Math.round(this.hp || 100),
        targetHpBefore: Math.round((opponent && opponent.hp) || 100),
        targetHpAfter: Math.round((opponent && opponent.hp) || 100)
      };
    }
    const isMutual = Boolean(
      !o.stealthAmbush &&
      !isDeferentialArrest &&
      opponent &&
      !opponent.isSleeping &&
      !(opponent.hasTrait && opponent.hasTrait('pacifist'))
    );
    const floor = o.lethal ? 0 : (o.isTavern ? 12 : 10);
    const actorHpBefore = Math.round(this.hp || 100);
    const targetHpBefore = Math.round((opponent && opponent.hp) || 100);
    const maxRounds = o.rounds || (2 + (((this.id + ((opponent && opponent.id) || 0) + ((world && world.tickCount) || 0)) >>> 0) % 3));
    const leftTier = tierFor(this.tool);
    const rightTier = opponent ? tierFor(opponent.tool) : 1;
    const armCfg = Sim.CONFIG.ARMOR || {};

    let leftMult = (this.hasTrait('brawler') ? 1.25 : 1.0) * (this.hasTrait('bloodthirsty') ? 1.20 : 1.0) * ((this.hasTrait('wrathful') || this.hasTrait('vengeful')) ? 1.15 : 1.0);
    let rightMult = opponent ? ((opponent.hasTrait('brawler') ? 1.25 : 1.0) * (opponent.hasTrait('bloodthirsty') ? 1.20 : 1.0) * ((opponent.hasTrait('wrathful') || opponent.hasTrait('vengeful')) ? 1.15 : 1.0)) : 1.0;
    const leftMit = (this.hasTrait('iron_hide') ? 0.78 : 1.0) * ((armCfg[this.armor] && armCfg[this.armor].dmgMult) || 1.0);
    const rightMit = opponent ? ((opponent.hasTrait('iron_hide') ? 0.78 : 1.0) * ((armCfg[opponent.armor] && armCfg[opponent.armor].dmgMult) || 1.0)) : 1.0;

    let dmgLeft = 0, dmgRight = 0, roundMask = 0, actualRounds = 0;
    for (let r = 0; r < maxRounds; r++) {
      actualRounds++;
      const lHpFrac = Math.max(0.45, (this.hp || 1) / (this.maxHp || 100));
      const rHpFrac = opponent ? Math.max(0.45, (opponent.hp || 1) / (opponent.maxHp || 100)) : 1.0;
      const hitOnRight = Math.max(3, Math.round((3.5 + leftTier * 2.2) * leftMult * lHpFrac * rightMit));
      const hitOnLeft = isMutual ? Math.max(3, Math.round((3.5 + rightTier * 2.2) * rightMult * rHpFrac * leftMit)) : 0;

      if (opponent) {
        const appliedR = Math.min(Math.max(0, opponent.hp - floor), hitOnRight);
        opponent.hp = Math.max(floor, opponent.hp - hitOnRight);
        dmgRight += appliedR > 0 ? appliedR : Math.min(hitOnRight, 1);
      }
      if (isMutual && hitOnLeft > 0) {
        const appliedL = Math.min(Math.max(0, this.hp - floor), hitOnLeft);
        this.hp = Math.max(floor, this.hp - hitOnLeft);
        dmgLeft += appliedL > 0 ? appliedL : Math.min(hitOnLeft, 1);
      }
      if (hitOnRight >= hitOnLeft) roundMask |= (1 << r);
      if ((opponent && opponent.hp <= floor) || this.hp <= floor) break;
    }

    const winnerSlot = (!opponent || opponent.hp <= floor || (this.hp > opponent.hp && dmgRight >= dmgLeft)) ? 1 : 2;
    this.lastDamageSource = o.isTavern ? 'tavern_brawl' : 'combat';
    this.hitFlash = dmgLeft > 0 ? 12 : this.hitFlash;
    if (opponent) {
      opponent.lastDamageSource = o.isTavern ? 'tavern_brawl' : 'combat';
      opponent.hitFlash = dmgRight > 0 ? 12 : opponent.hitFlash;
      if (opponent.notifySwornPartnerOfAttack && dmgRight >= 14) {
        opponent.notifySwornPartnerOfAttack(world, npcs, this, 'assault');
      }
    }
    if (isMutual && this.notifySwornPartnerOfAttack && dmgLeft >= 14) {
      this.notifySwornPartnerOfAttack(world, npcs, opponent, 'assault');
    }
    if (!o.lethal && !o.isWatchmanArrest && opponent) {
      if (winnerSlot === 2) {
        this.yieldTimer = Math.max(this.yieldTimer || 0, 55);
        this.combatTargetId = 0;
        this.isNonLethalBrawl = false;
        if (this.startExileRetreat) this.startExileRetreat(world, opponent);
      } else {
        opponent.yieldTimer = Math.max(opponent.yieldTimer || 0, 55);
      }
    }
    return {
      isMutual,
      resistedArrest: Boolean(o.resistedArrest),
      roundMask,
      roundCount: actualRounds,
      dmgLeft,
      dmgRight,
      winnerSlot,
      actorHpBefore,
      actorHpAfter: Math.round(this.hp || 0),
      targetHpBefore,
      targetHpAfter: Math.round((opponent && opponent.hp) || 0)
    };
  },

  stepCombat(world, npcs, log) {
    if (this.isOffMapOrOut(world)) {
      this.combatTargetId = 0;
      this._lethalFightTargetId = 0;
      this.fleeTarget = null;
      return false;
    }
    if (this.fleeTarget) {
      this.fleeTarget.ticks--;
      const ftTile = world.inBounds(this.fleeTarget.x, this.fleeTarget.y) ? world.grid[this.fleeTarget.y][this.fleeTarget.x] : null;
      if (this.fleeTarget.ticks <= 0 || !ftTile || ftTile.type === Sim.CONFIG.TILES.WATER || !world.isTileWalkable(ftTile) ||
          (Math.abs(this.x - this.fleeTarget.x) + Math.abs(this.y - this.fleeTarget.y) <= 2)) {
        this.fleeTarget = null;
        return false;
      }
      if (!this.moveToward(world, this.fleeTarget.x, this.fleeTarget.y)) {
        this.fleeTarget = null;
        return false;
      }
      this._activeIntentTag = this.yieldTimer > 0 ? 'yielding' : (this.isExiled ? 'exile_retreat' : 'flee_skirmish');
      this.action = this.yieldTimer > 0 ? 'Knocked down & yielding!' : (this.isExiled ? 'Retreating to Outlands' : 'Retreating from skirmish');
      return true;
    }

    if (this.combatTargetId <= 0) return false;
    this.combatTimer--;

    let enemy = npcs[this.combatTargetId - 1];
    if (!enemy || enemy.id !== this.combatTargetId) {
      enemy = null;
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i].id === this.combatTargetId) {
          enemy = npcs[i];
          break;
        }
      }
    }

    if (!enemy || enemy === this || enemy.id === this.id || enemy.isOffMapOrOut(world) || enemy.isImprisoned || this.combatTimer <= 0) {
      this.combatTargetId = 0;
      this._lethalFightTargetId = 0;
      return false;
    }

    const canKillYielding = this.canFinishYieldingOpponent(enemy);

    // v1.1.6 / v3.0.1: Strictly respect "Knocked down & yielding!" and "Fleeing into exile!" in non-Bloodthirsty / non-vendetta skirmishes!
    const enemyYielding = Boolean((enemy.isYieldingState && enemy.isYieldingState()) || enemy.hp <= 10 || enemy.action === 'Knocked down & yielding!');
    const enemyFleeing = Boolean(!enemy.isCondemned && !enemy.isExiled && (enemy.fleeTarget || enemy.action === 'Fleeing into exile!'));
    if (!canKillYielding && (enemyYielding || enemyFleeing)) {
      if (enemy.hp <= 10 && (!enemy.isYieldingState || !enemy.isYieldingState())) {
        enemy.yieldTimer = 95;
        enemy.stunTimer = Math.max(enemy.stunTimer, 10);
        if (enemy.adjustPsyche) enemy.adjustPsyche(-8, (this.isExiled || this.isCondemned || this.caughtTheftTimer > 0) ? 'duty' : 'general');
        enemy.skirmishKnockdowns = (enemy.skirmishKnockdowns || 0) + 1;
        enemy.startExileRetreat(world, this);
        enemy._activeIntentTag = 'yielding';
        enemy.action = 'Knocked down & yielding!';
      }
      if (world && world.recordBrawlTruce) world.recordBrawlTruce(this, enemy, 300);
      this.haltAllNonLethalAttackersOnYield(world, npcs, enemy);
      this.combatTargetId = 0;
      this.combatTimer = 0;
      this.isNonLethalBrawl = false;
      this._lethalFightTargetId = 0;
      this.action = enemyYielding ? `Spared yielding ${enemy.name}` : `Let fleeing ${enemy.name} go`;
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    const dist = Math.abs(enemy.x - this.x) + Math.abs(enemy.y - this.y);
    const maxChase = enemy.isCondemned ? 60 : 10;
    if (dist > maxChase || (!enemy.isCondemned && dist > 5 && enemy.fleeTarget)) {
      this.combatTargetId = 0;
      this._lethalFightTargetId = 0;
      return false;
    }

    // Pacifists & Cowards flee skirmishes; surviving a near-lethal crime/murder attempt (HP <= 15) can awaken Paranoid or Stoic trauma!
    if (!this._traumaCombatDone && canKillYielding && this.hp > 0 && this.hp <= 15) {
      this._traumaCombatDone = true;
      const tPick = Math.random() < 0.60 ? 'paranoid' : 'stoic';
      this.awakenTraumaTrait(tPick, world, 'Survived a near-fatal attack below 15 HP');
    }

    const isCorruptSleuth = Boolean(this.isBornCorruptGenius && this.isBornCorruptGenius());
    if (this.geniusRole === 'Sleuth' && (!isCorruptSleuth || (!canKillYielding && !this.hasTrait('brawler') && !this.hasTrait('bloodthirsty') && !this.hasTrait('vengeful')))) {
      this.lastSawBloodiedId = enemy.id;
      this.lastSawBloodiedTick = world.tickCount;
      if (world.activeCases && world.activeCases.length > 0) {
        for (let ci = 0; ci < world.activeCases.length; ci++) {
          const ac = world.activeCases[ci];
          if (ac && !ac.resolved && (ac.killerId === enemy.id || ac.topSuspectId === enemy.id)) {
            this.setDirectSuspicion(ac.id, enemy.id, 0.88, 'eyewitness');
          }
        }
      }
      this.combatTargetId = 0;
      this.combatTimer = 0;
      this.isNonLethalBrawl = false;
      this.isTavernBrawl = false;
      this._lethalFightTargetId = 0;
      this.startExileRetreat(world, enemy);
      this.moveToward(world, this.fleeTarget.x, this.fleeTarget.y);
      this.action = 'Disengaging & logging witness proof';
      if (this.thoughtCooldown <= 0) {
        this.say('I gather evidence, not bruises—noting every detail!', 'warn', false);
      }
      return true;
    }

    if (this.hasTrait('pacifist') || (this.hasTrait('coward') && this.hp < 72)) {
      this.isNonLethalBrawl = false;
      this._lethalFightTargetId = 0;
      this.startExileRetreat(world, enemy);
      this.moveToward(world, this.fleeTarget.x, this.fleeTarget.y);
      return true;
    }

    // Low-HP retreat check (< 30 HP and cautious or outnumbered) — desperate Tier-2 outcasts stand their ground!
    const desperateOutcastStand = Boolean(this.isExiled && this.getOutcastDesperationTier && this.getOutcastDesperationTier() >= 2);
    if (this.hp < 30 && !desperateOutcastStand) {
      let alliesNear = 0;
      let foesNear = 0;
      for (let i = 0; i < npcs.length; i++) {
        const p = npcs[i];
        if (!p || p === this || p.isOffMapOrOut(world) || p.isImprisoned || p.getStage() === 'Child') continue;
        if (Math.abs(p.x - this.x) + Math.abs(p.y - this.y) <= 5) {
          if (p.combatTargetId === this.id || this.getTrust(p.id) <= -0.35) foesNear++;
          else if (this.getTrust(p.id) >= 0.30) alliesNear++;
        }
      }
      if (this.dna.caution > 0.32 || foesNear > alliesNear || this.hp < 18) {
        this.isNonLethalBrawl = false;
        this._lethalFightTargetId = 0;
        this.startExileRetreat(world, enemy);
        this.moveToward(world, this.fleeTarget.x, this.fleeTarget.y);
        return true;
      }
    }

    const inTavernBrawl = Boolean(
      this.isTavernBrawl || enemy.isTavernBrawl ||
      (world.isInsideTavern && (world.isInsideTavern(this.x, this.y) || world.isInsideTavern(enemy.x, enemy.y)))
    );
    const isLethalThisFight = inTavernBrawl ? false : canKillYielding;

    if (dist <= 1) {
      const toolDef = inTavernBrawl
        ? Sim.CONFIG.TOOLS.none
        : (Sim.CONFIG.TOOLS[this.tool] || Sim.CONFIG.TOOLS.none);
      const armorDef = (Sim.CONFIG.ARMOR && Sim.CONFIG.ARMOR[enemy.armor]) || { dmgMult: 1.0 };
      const baseToolDmg = (this.specialGuestId === 'charles_ironsr' && toolDef.dmg < 29) ? 29 : toolDef.dmg;
      let dmg = Math.round(baseToolDmg * (this.hasTrait('brawler') ? 1.25 : 1.0));
      if (Sim.SpecialAbilities && Sim.SpecialAbilities.getCombatDamageMult) {
        dmg = Math.round(dmg * Sim.SpecialAbilities.getCombatDamageMult(this, enemy, inTavernBrawl));
      }
      if (!inTavernBrawl) {
        dmg = Math.max(2, Math.round(dmg * (enemy.armorSabotaged ? 0.96 : (armorDef.dmgMult || 1.0))));
        // v1.7.0 Sabotaged Blacksmith gear shatter forensics!
        if (this.toolSabotaged && this.tool !== 'none' && Math.random() < 0.28) {
          const brokenName = toolDef.name;
          const sabId = this._sabotagedById || 0;
          this.tool = 'none';
          this.toolSabotaged = false;
          this._sabotagedById = 0;
          dmg = Math.max(2, Math.round(dmg * 0.4));
          this.say(`My ${brokenName.toLowerCase()} shattered—shoddy forgework!!`, 'danger', true, 'Sabotaged weapon shattered mid-fight!');
          if (sabId > 0) this.adjustTrust(sabId, -0.55);
          if (Sim.Logger) {
            Sim.Logger.record('FORENSICS', `${this.name}'s sabotaged ${brokenName} shattered in combat (forged by #${sabId})`, {
              subtype: 'sabotaged_temper', item: brokenName, victim: this.name, victimId: this.id, sabotagedById: sabId, pos: [this.x, this.y]
            }, world);
          }
          if (typeof log === 'function') {
            log(`SABOTAGED BLADE! ${this.name}'s ${brokenName} shattered mid-fight—slag flaws point to the forge!`, 'crime', { pos: [this.x, this.y], npcId: sabId || this.id });
          }
        }
        if (enemy.armorSabotaged && enemy.armor !== 'none' && Math.random() < 0.30) {
          const sabIdE = enemy._sabotagedById || 0;
          enemy.armor = 'none';
          enemy.armorSabotaged = false;
          enemy._sabotagedById = 0;
          enemy.say('My mail links split apart—sabotaged forgework!!', 'danger', true, 'Sabotaged armor cracked!');
          if (sabIdE > 0) enemy.adjustTrust(sabIdE, -0.55);
          if (Sim.Logger) {
            Sim.Logger.record('FORENSICS', `${enemy.name}'s sabotaged armor split apart (forged by #${sabIdE})`, {
              subtype: 'sabotaged_temper', item: 'iron_mail', victim: enemy.name, victimId: enemy.id, sabotagedById: sabIdE, pos: [enemy.x, enemy.y]
            }, world);
          }
          if (typeof log === 'function') {
            log(`SABOTAGED ARMOR! ${enemy.name}'s mail split apart under blow—defective rivets point to the forge!`, 'crime', { pos: [enemy.x, enemy.y], npcId: sabIdE || enemy.id });
          }
        }
      }

      // v1.5.0 Weapons-Checked Non-Lethal Tavern Fistfight Rule (clamp min HP >= 12, never brawl_manslaughter!)
      if (inTavernBrawl && (enemy.hp - dmg) <= 12) {
        enemy.hp = Math.max(12, Math.min(enemy.hp, 12));
        enemy.lastDamageSource = 'tavern_brawl';
        enemy.hitFlash = 12;
        enemy.stunTimer = 10;
        enemy.yieldTimer = 60;
        enemy.adjustTrust(this.id, -0.18);
        if (enemy.adjustPsyche) enemy.adjustPsyche(-4, 'general');
        enemy.combatTargetId = 0;
        enemy.combatTimer = 0;
        enemy.isNonLethalBrawl = false;
        enemy.isTavernBrawl = false;
        enemy._lethalFightTargetId = 0;
        enemy.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 260);
        enemy.action = 'Knocked down in bar scuffle';
        enemy.say('Oof—that mug went straight to my head!', 'social', false);

        if (world && world.recordBrawlTruce) world.recordBrawlTruce(this, enemy, 260);
        this.combatTargetId = 0;
        this.combatTimer = 0;
        this.isNonLethalBrawl = false;
        this.isTavernBrawl = false;
        this._lethalFightTargetId = 0;
        this.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 260);
        this.action = `Scuffled with ${enemy.name} at the Tavern`;
        this.recordBrawlWin(world);
        this._didStationaryWork = true;
        this.moveCooldown = 5;
        return true;
      }

      // v1.1.6 + v1.3.3: Non-lethal yield/knockdown at hp <= 10 (requires 2 knockdowns before awakening [paranoid] trauma!)
      if (!isLethalThisFight && (enemy.hp - dmg) <= 10) {
        enemy.hp = Math.min(enemy.hp, 10);
        enemy.lastDamageSource = 'combat';
        enemy.hitFlash = 14;
        enemy.stunTimer = 12;
        enemy.yieldTimer = 95;
        enemy.adjustTrust(this.id, -0.28);
        if (enemy.adjustPsyche) enemy.adjustPsyche(-8, (this.isExiled || this.isCondemned || this.caughtTheftTimer > 0) ? 'duty' : 'general');
        enemy.skirmishKnockdowns = (enemy.skirmishKnockdowns || 0) + 1;
        if (enemy.addBattleScar && Math.random() < 0.55) enemy.addBattleScar(3);
        if (!enemy._traumaCombatDone && enemy.skirmishKnockdowns >= 2 && enemy.getStage() !== 'Child') {
          enemy._traumaCombatDone = true;
          const assailantName = (this && this.id !== enemy.id && this.name !== enemy.name) ? this.name : 'a rival attacker';
          enemy.awakenTraumaTrait(Math.random() < 0.60 ? 'paranoid' : 'stoic', world, `Knocked down in repeated skirmishes by ${assailantName}`);
        }
        enemy.isNonLethalBrawl = false;
        enemy._lethalFightTargetId = 0;
        enemy.startExileRetreat(world, this);
        enemy._activeIntentTag = 'yielding';
        enemy.action = 'Knocked down & yielding!';
        enemy.say('Yield!! Spare me!', 'danger', true);

        if (world && world.recordBrawlTruce) world.recordBrawlTruce(this, enemy, 300);
        this.haltAllNonLethalAttackersOnYield(world, npcs, enemy);

        const wasBrawl = Boolean(this.isNonLethalBrawl);
        this.combatTargetId = 0;
        this.combatTimer = 0;
        this.isNonLethalBrawl = false;
        this._lethalFightTargetId = 0;
        this.action = `Knocked down ${enemy.name}`;
        this.say(`Stay down, ${enemy.name}!`, 'danger', true, 'Won a tavern/street brawl!');
        if (wasBrawl) this.recordBrawlWin(world);
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }

      if (dmg > 0) {
        // v3.5.0: Mick Taisin first-hit Knockout Punch & Monsieur G Lightning Prosthetic stun & Thundershock Pet defense
        if (this.specialGuestId === 'mick_taisin' && !this._mickKoUsedOnId && Math.random() < 0.65) {
          this._mickKoUsedOnId = enemy.id;
          enemy.yieldTimer = 110;
          enemy.stunTimer = Math.max(enemy.stunTimer || 0, 18);
          if (enemy.startExileRetreat) enemy.startExileRetreat(world, this);
          if (this.say) this.say('KNOCKOUT!', 'danger', true);
          this.combatTargetId = 0;
          this.isNonLethalBrawl = false;
          return true;
        }
        if (this.tool === 'lightning_prosthetic' && !inTavernBrawl) {
          enemy.stunTimer = Math.max(enemy.stunTimer || 0, 16);
        }
        if (Sim.Pets && Sim.Pets.triggerThundershockDefense) {
          Sim.Pets.triggerThundershockDefense(world, enemy, this);
        }
        // v3.5.0: Charles Ironsr cannot be knocked out in a 1v1 tavern fight
        if (inTavernBrawl && enemy.specialGuestId === 'charles_ironsr') {
          enemy.hp = Math.max(25, enemy.hp - Math.round(dmg * 0.5));
        } else {
          enemy.hp -= dmg;
        }
        enemy.lastDamageSource = 'combat';
        enemy.hitFlash = 14;
        if (enemy.adjustPsyche) enemy.adjustPsyche(-3.5, (this.isExiled || this.isCondemned || this.caughtTheftTimer > 0) ? 'duty' : 'general');
        if (enemy.notifySwornPartnerOfAttack && dmg >= 14) {
          enemy.notifySwornPartnerOfAttack(world, npcs, this, 'assault');
        }
        // v2.2.1: Active non-pacifist, awake, non-yielding opponents counter-strike in live combat!
        const deferringToWatch = Boolean(this.calling === 'Watchman' && !(enemy.serialKillCount > 0 || enemy.hasTrait('bloodthirsty') || enemy.hasTrait('wrathful') || enemy.societyType === 'syndicate'));
        if (!inTavernBrawl && !deferringToWatch && enemy.hp > 10 && !enemy.isSleeping &&
            !enemy.hasTrait('pacifist') && !enemy.hasTrait('coward') && !(enemy.isYieldingState && enemy.isYieldingState())) {
          const eToolDef = Sim.CONFIG.TOOLS[enemy.tool] || Sim.CONFIG.TOOLS.none;
          const myArmDef = (Sim.CONFIG.ARMOR && Sim.CONFIG.ARMOR[this.armor]) || { dmgMult: 1.0 };
          const cDmg = Math.max(2, Math.round(eToolDef.dmg * 0.65 * (enemy.hasTrait('brawler') ? 1.2 : 1.0) * (this.hasTrait('iron_hide') ? 0.78 : 1.0) * (myArmDef.dmgMult || 1.0)));
          const myFloor = this.isNonLethalBrawl ? 10 : 1;
          if (this.hp > myFloor) {
            this.hp = Math.max(myFloor, this.hp - cDmg);
            this.lastDamageSource = 'combat';
            this.hitFlash = 10;
          }
        }
      }
      enemy.adjustTrust(this.id, this.isNonLethalBrawl ? -0.22 : -0.40);

      if (inTavernBrawl) {
        enemy.hp = Math.max(12, enemy.hp);
      } else if (enemy.hp <= 0) {
        this.handleCombatKill(world, npcs, enemy, toolDef, this.caughtTheftTimer > 0 ? 'caught_thief_kill' : 'lethal_skirmish', log);
        this.combatTargetId = 0;
        this.isNonLethalBrawl = false;
        this._lethalFightTargetId = 0;
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        this.say('The threat is ended.', 'danger', true);
        return true;
      }

      if (!enemy._traumaCombatDone && isLethalThisFight && enemy.hp > 0 && enemy.hp < 20 && enemy.getStage() !== 'Child') {
        enemy._traumaCombatDone = true;
        if (enemy.addBattleScar) enemy.addBattleScar(3);
        enemy.awakenTraumaTrait(Math.random() < 0.60 ? 'paranoid' : 'stoic', world, `Survived a near-fatal attack by ${this.name}`);
      }

      if (this.isNonLethalBrawl && !enemy.isCondemned && enemy.hp <= 22) {
        if (world && world.recordBrawlTruce) world.recordBrawlTruce(this, enemy, 300);
        enemy.yieldTimer = Math.max(enemy.yieldTimer || 0, 75);
        this.haltAllNonLethalAttackersOnYield(world, npcs, enemy);
        this.combatTargetId = 0;
        this.isNonLethalBrawl = false;
        this._lethalFightTargetId = 0;
        if (enemy.combatTargetId === this.id) {
          enemy.combatTargetId = 0;
          enemy.isNonLethalBrawl = false;
          enemy._lethalFightTargetId = 0;
        }
        this.action = `Won brawl against ${enemy.name}`;
        this.say(`Stay out of my face, ${enemy.name}!`, 'danger', true, 'Won a tavern/street brawl!');
        this.recordBrawlWin(world);
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }

      if (enemy.getStage() !== 'Child' && !enemy.fleeTarget && enemy.combatTargetId === 0 && !enemy.hasTrait('pacifist')) {
        enemy.combatTargetId = this.id;
        enemy.combatTimer = 22;
        enemy.isNonLethalBrawl = this.isNonLethalBrawl;
      }
      this.action = this.isNonLethalBrawl ? `Brawling with ${enemy.name}!` : `Fighting ${enemy.name} (${toolDef.name})!`;
      this._didStationaryWork = true;
      this.moveCooldown = 4;

      if (enemy.hp < 30 && (enemy.dna.caution > 0.30 || enemy.hp < 20 || enemy.hasTrait('coward'))) {
        enemy.startExileRetreat(world, this);
      }
      return true;
    }

    // v2.5.3: Break mutual chase ring oscillations during brawls before tripping LOOP_WARN
    if ((this._oscCount || 0) >= 3 && dist > 1) {
      if (this.isNonLethalBrawl || inTavernBrawl) {
        this.combatTargetId = 0;
        this.combatTimer = 0;
        this.isNonLethalBrawl = false;
        this.isTavernBrawl = false;
        this._lethalFightTargetId = 0;
        this._oscCount = 0;
        if (this.extendCd) this.extendCd(Sim.CD.TAVERN_BRAWL, (world.tickCount || 0) + 60);
        if (world && world.recordBrawlTruce) world.recordBrawlTruce(this, enemy, 45);
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        this.action = 'Stepping back from brawl scrum';
        return true;
      } else if ((this._oscCount || 0) >= 4) {
        if (this.stepToSafeNeighbor) this.stepToSafeNeighbor(world);
        this.combatTargetId = 0;
        this._lethalFightTargetId = 0;
        this._oscCount = 0;
        return true;
      }
    }

    if (!this.moveToward(world, enemy.x, enemy.y)) {
      this.combatTargetId = 0;
      this._lethalFightTargetId = 0;
      return false;
    }
    this.action = enemy.isCondemned ? `Pursuing condemned ${enemy.name}!` : `Chasing ${enemy.name}!`;
    return true;
  },

  stepWashBlood(world) {
    const bank = this.findNearestWaterBank(world, 34);
    if (!bank) return false;
    if (bank.x === this.x && bank.y === this.y) {
      this.washedBloodCaseId = this.bloodiedCaseId || 0;
      this.washedBloodVictimId = this.bloodiedVictimId || 0;
      this.bloodiedTimer = 0;
      this.bloodiedCaseId = 0;
      this.bloodiedVictimId = 0;
      const meticulousScrub = this.calling === 'Gravetender' || this.hasTrait('cold_blooded');
      // v1.1.1: Damp blood-stained cuffs/boots persist longer on repeat serial killers (detectable by Inquisitor, Watchman, or Vengeful kin!)
      this.washedBloodTimer = meticulousScrub
        ? (340 + Math.min(240, (this.serialKillCount || 0) * 80))
        : (520 + Math.min(300, (this.serialKillCount || 0) * 90));
      this.action = 'Washing blood in river';
      this._didStationaryWork = true;
      this.say('Washing blood off in the river...', 'thought', false, 'Washed blood off in the river.');
      this.moveCooldown = 4;
      return true;
    }
    if (!this.moveToward(world, bank.x, bank.y)) return false;
    this.action = 'Hurrying to river...';
    return true;
  },

  countWitnessesNear(npcs, tx, ty, victimId, radius, world = null, noDarkShrink = false) {
    let effRadius = radius;
    const wRef = world || this._world;
    if (wRef && wRef.isNightDark && wRef.isNightDark()) {
      const lit = wRef.getLightLevelAt ? wRef.getLightLevelAt(tx, ty) > 0 : false;
      // Under night lamps, culprits feel exposed to full daytime+1 witness reach; in pitch darkness, cover shrinks by 1 tile unless methodical!
      effRadius = lit ? (radius + 1) : (noDarkShrink ? radius : Math.max(3, radius - 1));
    }
    let count = 0;
    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (!w || w.isOffMapOrOut(wRef) || w.isImprisoned || w === this || w.id === victimId || w.isSleeping) continue;
      const d1 = Math.abs(w.x - tx) + Math.abs(w.y - ty);
      const d2 = Math.abs(w.x - this.x) + Math.abs(w.y - this.y);
      const wBonus = w.calling === 'Watchman'
        ? ((w.hasTrait && w.hasTrait('inquisitor')) ? 4 : 2)
        : 0;
      if (d1 <= effRadius + wBonus || d2 <= effRadius + wBonus) count++;
    }
    return count;
  },

  scanCrimeWitnessRisk(world, npcs, tx, ty, victimId = 0, baseWitnessRadius = 6, baseWatchRadius = 8, out = null) {
    const res = out || { witnesses: 0, watchmen: 0, inquisitors: 0, totalRisk: 0, closestWatchDist: 999 };
    res.witnesses = 0;
    res.watchmen = 0;
    res.inquisitors = 0;
    res.totalRisk = 0;
    res.closestWatchDist = 999;
    if (!npcs) return res;
    const wRef = world || this._world;
    const isDark = Boolean(wRef && wRef.isNightDark && wRef.isNightDark());
    const lit = Boolean(wRef && wRef.getLightLevelAt && wRef.getLightLevelAt(tx, ty) > 0);
    const effWitRad = (isDark && !lit) ? Math.max(3, baseWitnessRadius - 1) : (lit ? baseWitnessRadius + 1 : baseWitnessRadius);

    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (!w || w === this || w.id === victimId || w.isOffMapOrOut(wRef) || w.isImprisoned || w.isSleeping) continue;
      if (w.getStage && w.getStage() === 'Child') continue;
      const d1 = Math.abs(w.x - tx) + Math.abs(w.y - ty);
      const d2 = Math.abs(w.x - this.x) + Math.abs(w.y - this.y);
      const d = d1 < d2 ? d1 : d2;

      if (w.calling === 'Watchman') {
        const isInq = Boolean(w.hasTrait && w.hasTrait('inquisitor'));
        const wRad = baseWatchRadius + (isInq ? 4 : 0) + (lit ? 1 : 0);
        if (d <= wRad && (d <= 3 || !wRef || !wRef.hasLineOfSight ||
            wRef.hasLineOfSight(tx, ty, w.x, w.y) || wRef.hasLineOfSight(this.x, this.y, w.x, w.y))) {
          res.watchmen++;
          if (isInq) {
            res.inquisitors++;
            res.totalRisk += 3;
          } else {
            res.totalRisk += 2;
          }
          if (d < res.closestWatchDist) res.closestWatchDist = d;
        }
        continue;
      }

      if (baseWitnessRadius > 0 && d <= effWitRad && (d <= 2 || !wRef || !wRef.hasLineOfSight ||
          wRef.hasLineOfSight(tx, ty, w.x, w.y) || wRef.hasLineOfSight(this.x, this.y, w.x, w.y))) {
        res.witnesses++;
        res.totalRisk += 1;
      }
    }
    return res;
  },

  executeSecretMurder(world, npcs, target, motive, checkRadius, log, snappedLowPsyche = false, extraOpts = null) {
    if (typeof checkRadius === 'function') {
      snappedLowPsyche = Boolean(log);
      log = checkRadius;
      checkRadius = 6;
    } else {
      snappedLowPsyche = Boolean(snappedLowPsyche);
    }
    if (this.isOffMapOrOut(world) || !target || target.isOffMapOrOut(world) || target.isImprisoned || !world.inBounds(target.x, target.y)) {
      return false;
    }
    // v3.5.0: Special Guest targeting filters (Theodore Mundy -> female only; Morgan Deckstur -> confirmed criminals only)
    if (this.specialGuestId === 'theodore_mundy' && !target.isFemale) {
      this._stalkingMurderActive = false;
      return false;
    }
    if (this.specialGuestId === 'morgan_deckstur') {
      const isConfirmedCrim = Boolean((target.serialKillCount || 0) > 0 || target.societyType === 'syndicate' || target.convictedCriminal || target.isCondemned);
      if (!isConfirmedCrim) {
        this._stalkingMurderActive = false;
        return false;
      }
    }
    // v3.5.0: Pete Driver Danger Sense (dodges first ambush per day)
    if (target.specialGuestId === 'pete_driver' && target._dangerSenseDodgedDay !== world.day) {
      target._dangerSenseDodgedDay = world.day;
      if (target.say) target.say('Danger sense tingling!', 'warn', true);
      this._stalkingMurderActive = false;
      this.murderCooldown = 480;
      return false;
    }
    // v3.5.0: Global Special Guest murder immunity ("The Anvil Kills All")
    if (target.isSpecialGuest && !target.isCondemned && !target.wasCondemned &&
        Sim.SpecialAbilities && Sim.SpecialAbilities.interceptLethalAttack(world, this, target, motive || 'ambush', npcs, log)) {
      this._stalkingMurderActive = false;
      this.murderCooldown = 900;
      return true;
    }
    const curPsyche = this.psyche !== undefined ? this.psyche : 80;
    const isCoverOfDarkNow = world.hour >= 19.5 || world.hour < 5.8 || world.weather === 'Snow' || world.weather === 'Rain';
    const strictWitnessClear = !snappedLowPsyche && curPsyche >= 25;
    if (strictWitnessClear && !this.isExiled && !isCoverOfDarkNow) {
      this._stalkingMurderActive = false;
      return false;
    }
    const targetLitNow = (strictWitnessClear && world.getLightLevelAt) ? (world.getLightLevelAt(target.x, target.y) > 0) : false;
    const finalCheckRadius = strictWitnessClear ? Math.max(checkRadius, targetLitNow ? 12 : 9) : checkRadius;
    if (this.countWitnessesNear(npcs, target.x, target.y, target.id, finalCheckRadius, world, strictWitnessClear) > 0) {
      this._stalkingMurderActive = false;
      return false;
    }

    // v1.0.2 / v1.7.0: Capture killerWeapon & woundType dynamically from Sim.CONFIG.TOOLS BEFORE looting victim's tool!
    const killerWeapon = this.tool || 'none';
    const kwDef = (Sim.CONFIG.TOOLS && Sim.CONFIG.TOOLS[killerWeapon]) || Sim.CONFIG.TOOLS.none;
    const woundType = kwDef.woundType || (killerWeapon === 'stone_axe' ? 'slash' : 'blunt');

    // Loot carried edible food, wood, and superior weapon/tool!
    while (this.freeCarrySpace() <= 0 && this.inventory.stone > 0 &&
           (Sim.NPCHelpers.countEdibleFood(target.inventory) + target.inventory.wood) > 0) {
      this.inventory.stone = Math.max(0, this.inventory.stone - 1);
    }
    if ((target.inventory.smokedMeat || 0) > 0 && this.freeCarrySpace() > 0) {
      const takeM = Math.min(this.freeCarrySpace(), target.inventory.smokedMeat);
      target.inventory.smokedMeat = Math.max(0, target.inventory.smokedMeat - takeM);
      this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + takeM;
    }
    if ((target.inventory.smokedFish || 0) > 0 && this.freeCarrySpace() > 0) {
      const takeF = Math.min(this.freeCarrySpace(), target.inventory.smokedFish);
      target.inventory.smokedFish = Math.max(0, target.inventory.smokedFish - takeF);
      this.inventory.smokedFish = (this.inventory.smokedFish || 0) + takeF;
    }
    if ((target.inventory.grain || 0) > 0 && this.freeCarrySpace() > 0) {
      const takeG = Math.min(this.freeCarrySpace(), target.inventory.grain);
      target.inventory.grain = Math.max(0, target.inventory.grain - takeG);
      this.inventory.grain = (this.inventory.grain || 0) + takeG;
    }
    const takeR = Math.min(this.freeCarrySpace(), Math.max(0, target.inventory.rations || 0));
    target.inventory.rations = Math.max(0, (target.inventory.rations || 0) - takeR);
    this.inventory.rations += takeR;

    const takeB = Math.min(this.freeCarrySpace(), Math.max(0, target.inventory.berries || 0));
    target.inventory.berries = Math.max(0, (target.inventory.berries || 0) - takeB);
    this.inventory.berries += takeB;

    const takeW = Math.min(this.freeCarrySpace(), Math.max(0, target.inventory.wood || 0));
    target.inventory.wood = Math.max(0, (target.inventory.wood || 0) - takeW);
    this.inventory.wood += takeW;

    const myRank = (Sim.CONFIG.TOOLS[this.tool] && Sim.CONFIG.TOOLS[this.tool].rank) || 0;
    const tgtRank = (Sim.CONFIG.TOOLS[target.tool] && Sim.CONFIG.TOOLS[target.tool].rank) || 0;
    if (tgtRank > myRank) {
      this.tool = target.tool;
      this.toolSabotaged = Boolean(target.toolSabotaged);
      this._sabotagedById = target._sabotagedById || 0;
      target.tool = 'none';
      target.toolSabotaged = false;
    }
    const myArmRank = (Sim.CONFIG.ARMOR && Sim.CONFIG.ARMOR[this.armor] && Sim.CONFIG.ARMOR[this.armor].rank) || 0;
    const tgtArmRank = (Sim.CONFIG.ARMOR && Sim.CONFIG.ARMOR[target.armor] && Sim.CONFIG.ARMOR[target.armor].rank) || 0;
    if (tgtArmRank > myArmRank) {
      this.armor = target.armor;
      this.armorSabotaged = Boolean(target.armorSabotaged);
      target.armor = 'none';
      target.armorSabotaged = false;
    }

    const preUrge = +this.darkUrge.toFixed(2);
    const preTrust = +this.getTrust(target.id).toFixed(2);

    const murderHpBefore = Math.max(1, Math.round(target.hp || 100));
    const isSilentFirst = Boolean(this.specialGuestId === 'gent_a_forth_vii' && !this._silentAssassinFirstUsed);
    if (isSilentFirst) this._silentAssassinFirstUsed = true;
    const isMorganClean = Boolean(this.specialGuestId === 'morgan_deckstur');
    const hom = this.registerUnlawfulHomicideScene(world, npcs, target, {
      subtype: 'secret_murder',
      motive,
      killerWeapon,
      woundType,
      snappedLowPsyche,
      occultSigil: Boolean(extraOpts && extraOpts.occultSigil),
      societyId: (extraOpts && extraOpts.societyId) || 0,
      bloodless: isSilentFirst,
      bloodiedTicks: (isSilentFirst || isMorganClean) ? 0 : 420,
      log
    });
    const { cs, mx, my, activateScene } = hom;
    if (isSilentFirst && cs) {
      cs.scrubbed = true;
      cs.bloodLevel = 0;
      this.bloodiedTimer = 0;
    }
    let murderVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const mv = Sim.DVR.recordVignette(world, {
        category: 'murder',
        subMode: (motive === 'crime_of_passion') ? 'crime_of_passion' : 'ambush',
        motive: String(motive || 'ambush'),
        headline: `Murder in the ${world.hour >= 20 || world.hour < 6 ? 'Dark' : 'Valley'}: ${target.name}`,
        x: mx,
        y: my,
        originX: this.x,
        originY: this.y,
        actor: this,
        target,
        hpBefore: murderHpBefore,
        hpAfter: 0,
        weaponUsed: killerWeapon,
        actorFlags: { bloodied: true }
      });
      if (mv) {
        murderVigId = mv.id;
        if (cs) cs.vignetteId = mv.id;
      }
    }
    if (target.notifySwornPartnerOfAttack) target.notifySwornPartnerOfAttack(world, npcs, this, 'murder');

    this.serialKillCount = (this.serialKillCount || 0) + 1;
    this.murderCooldown = 1350;
    this._stalkingMurderActive = false;
    if (this.hasTrait('bloodthirsty')) {
      this.darkUrge = 0.05;
    }
    this.action = 'Slipping away from ambush';
    const jMsg = motive === 'dark urge'
      ? `Slaked a secret bloodthirsty urge on ${target.name} while living as a ${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(this.calling) : this.calling}`
      : (motive === 'vengeance'
        ? `Took blood vengeance on ${target.name}`
        : `Killed & robbed ${target.name} in secret`);
    this.addJournal(world, jMsg);

    // Check light-vs-shadow eyewitness & peripheral detection ranges!
    const spottedByMap = cs.spottedByMap;
    let witnessCount = 0;
    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (!w || w.isOffMapOrOut(world) || w.isImprisoned || w === this || w === target || w.getStage() === 'Child' || w.isSleeping) continue;
      const wd = Math.abs(w.x - mx) + Math.abs(w.y - my);
      const sInfo = this.getCrimeSightRanges(world, mx, my, w);
      const sight = sInfo.eyeSight;
      const periphRadius = sInfo.periphSight;
      if (wd <= sight) {
        // v3.5.0: Theodore Mundy witnesses are 50% less likely to report him
        if (this.specialGuestId === 'theodore_mundy' && Math.random() < 0.50) {
          continue;
        }
        witnessCount++;
        activateScene(w);
        world.recordCaseAnchor(cs.id, this.id, 'eyewitness');
        world.broadcastMurderDiscovery(cs, npcs, w);
        w.setDirectSuspicion(cs.id, this.id, 1.0, 'eyewitness');
        w.adjustTrust(this.id, -0.98);
        if (w.adjustPsyche) {
          const isWitKin = w.partnerId === target.id || (w.isCloseKin && w.isCloseKin(target));
          w.adjustPsyche(-18, isWitKin ? 'personal' : 'duty');
        }
        w.say(`GODS—I saw ${this.name} murder ${target.name}!!`, 'danger', true, 'Witnessed a murder firsthand!!');
        if (log) {
          const lightNote = (sInfo.isNight && sInfo.isLit) ? ' under the lantern light' : ' from the shadows';
          log(`EYEWITNESS! ${w.name} (${w.getRoleLabel()}) saw ${this.name}${this.isExiled ? ' (Outcast)' : ''} murder ${target.name}${lightNote}!`, 'crime', { pos: [mx, my], npcId: this.id });
        }
      } else if (wd <= periphRadius) {
        // Lit night scenes sharply boost peripheral spotting certainty (100% under lamps vs 65% in pitch dark)!
        if (!sInfo.isNight || sInfo.isLit || Math.random() < 0.65) {
          spottedByMap[w.id] = this.id;
        }
      }
    }

    // v1.4.2 Preventive Watch: if killer was already exposed & Watchman-watched, nearby Watchmen lock immediate high suspicion!
    this.runPreventiveWatchCheck(world, npcs, mx, my, cs, activateScene);

    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `${this.name} (${this.calling}) murdered ${target.name} (${motive}, ${woundType}) at (${mx},${my})`, {
        type: 'murder',
        caseId: cs.id,
        killer: this.name,
        killerId: this.id,
        calling: this.calling,
        traits: [...this.traits],
        victim: target.name,
        victimId: target.id,
        motive,
        darkUrge: preUrge,
        trust: preTrust,
        weapon: killerWeapon,
        lootedWeapon: this.tool !== killerWeapon ? this.tool : null,
        woundType,
        occultSigil: Boolean(cs.occultSigil),
        societyId: cs.societyId || 0,
        witnessCount,
        snapped_low_psyche: Boolean(snappedLowPsyche),
        psyche: Math.round(this.psyche !== undefined ? this.psyche : 72),
        pos: [mx, my]
      }, world);
    }
    if (Sim.Audio && Sim.Audio.playStinger) Sim.Audio.playStinger('slash');

    target.dieMurdered(world);
    // v3.5.0: Persistent Codex Meta-Unlock — Necromancer (Bloodthirsty Gravetender commits 3+ uncaught murders in one run)
    if (witnessCount === 0 && this.calling === 'Gravetender' && this.hasTrait && this.hasTrait('bloodthirsty') &&
        !this.convictedCriminal && !this.isImprisoned && !this.isCondemned) {
      this._uncaughtGravetenderMurders = (this._uncaughtGravetenderMurders || 0) + 1;
      if (this._uncaughtGravetenderMurders >= 3 && Sim.Meta && Sim.Meta.unlockMeta) {
        Sim.Meta.unlockMeta('necromancer', { world, log });
      }
    }
    if (world.recordSevereFeudEscalation) {
      const kEst = this.homeRoomId > 0 ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const vEst = target.homeRoomId > 0 ? world.getEstateIdForRoom(target.homeRoomId) : 0;
      if (kEst > 0 && vEst > 0 && kEst !== vEst) world.recordSevereFeudEscalation(kEst, vEst);
    }
    if (log) {
      const roleTag = this.isExiled
        ? ' (Outcast)'
        : ((this.calling && this.calling !== 'Villager') ? ` (${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(this.calling) : this.calling})` : '');
      log(`MURDER IN THE SHADOWS! ${this.name}${roleTag} ambushed ${target.name} (${motive}, ${woundType} wound) at (${mx},${my})!`, 'crime', { pos: [mx, my], npcId: this.id, vignetteId: murderVigId });
    }

    const washes = this.dna.caution > 0.45 || this.hasTrait('silver_tongued') ||
                   this.hasTrait('cold_blooded') || this.calling === 'Gravetender' ||
                   this.calling === 'Hearth Priest' || this.calling === 'Healer' || this.calling === 'Watchman';
    this.snuffedCountThisHunt = 0;
    this._snuffGiveUpUntil = 0;
    if (washes) {
      this.stepWashBlood(world);
    } else {
      this.stepToSafeNeighbor(world);
      this.moveCooldown = 3;
    }
    return true;
  },

  tryBloodthirstyHunt(world, npcs, log) {
    if (this.isOffMapOrOut(world) || this.hasTrait('pacifist') || this.hasTrait('coward')) return false;
    if (world.tickCount < (this._crimeDeferUntil || 0)) {
      this._stalkingMurderActive = false;
      return false;
    }
    if (this.isBloodlustSated && this.isBloodlustSated(world)) {
      this._stalkingMurderActive = false;
      return false;
    }
    const huntRisk = this.scanCrimeWitnessRisk(world, npcs, this.x, this.y, 0, 0, 8, _crimeRiskBuf);
    if (huntRisk.watchmen > 0) {
      this._stalkingMurderActive = false;
      this._crimeDeferUntil = world.tickCount + (huntRisk.inquisitors > 0 ? 110 : 70);
      this.murderCooldown = Math.max(this.murderCooldown || 0, 65);
      return false;
    }
    const isCoverOfDark = world.hour >= 19.5 || world.hour < 5.8 || world.weather === 'Snow' || world.weather === 'Rain';
    const isMethodical = this.calling === 'Gravetender' || this.hasTrait('cold_blooded') || this.hasTrait('silver_tongued') || this.dna.caution > 0.40;
    const curPsyche = this.psyche !== undefined ? this.psyche : 80;
    const snappedLowPsyche = curPsyche < 25;
    // Sane village predators (psyche >= 25) wait for darkness or storm cover rather than hunting in broad daylight!
    if (!snappedLowPsyche && !isCoverOfDark && !this.isExiled) {
      if (this._stalkingMurderActive) this._stalkingMurderActive = false;
      return false;
    }
    const strictStealth = !snappedLowPsyche;
    // Sane killers require >= 9-11 tiles witness clearance (exceeding night peripheral sight); repeat serial-killer hubris (>=3 kills) narrows by 1 tile (min 9).
    const baseCheck = strictStealth ? (isMethodical ? 11 : 10) : 6;
    const checkRadius = strictStealth
      ? Math.max(9, baseCheck - ((this.serialKillCount || 0) >= 3 ? 1 : 0))
      : 5;
    const huntRange = isCoverOfDark ? 24 : 14;
    const canSnuffNow = this.canSnuffLamps() && (this.snuffedCountThisHunt || 0) < 2 && world.tickCount >= (this._snuffGiveUpUntil || 0);

    let bestTarget = null;
    let bestDist = 999;
    let bestScore = -999;

    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned || other.getStage() === 'Child') continue;
      if (!world.inBounds(other.x, other.y)) continue;
      if (other.id === this.partnerId) continue;
      if (this.hasTrait('loyal') && this.isCloseKin(other)) continue;

      const d = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
      if (d > huntRange) continue;

      const otherTile = world.grid[other.y][other.x];
      // Prefer outdoor/isolated targets unless totally alone indoors
      if (!isCoverOfDark && otherTile.isIndoors && this.darkUrge < 1.05) continue;
      if (this.countWitnessesNear(npcs, other.x, other.y, other.id, checkRadius, world, strictStealth) > 0) continue;

      const tr = this.getTrust(other.id);
      const tileLit = (isCoverOfDark && world.getLightLevelAt) ? (world.getLightLevelAt(other.x, other.y) > 0) : false;
      if (strictStealth && tileLit && !canSnuffNow &&
          this.countWitnessesNear(npcs, other.x, other.y, other.id, 13, world, true) > 0) continue;
      // Night predators strongly favor dark unlit targets (or targets whose nearby lamp they can snuff!)
      const darkBonus = isCoverOfDark ? (tileLit ? 5 : 14) : 4;
      const vipBonus = (other.geniusRole && (!this.isClanmateOf || !this.isClanmateOf(other)) &&
        (this.hasTrait('covetous') || this.hasTrait('bloodthirsty') || this.hasTrait('vengeful') || this.hasTrait('zealot') || this.hasTrait('doomsayer')))
        ? 12 : 0;
      const score = darkBonus + vipBonus - tr * 10 - d * 0.7;
      if (score > bestScore) {
        bestScore = score;
        bestTarget = other;
        bestDist = d;
      }
    }

    if (!bestTarget) {
      if (this._stalkingMurderActive) {
        this._stalkingMurderActive = false;
        this.murderCooldown = Math.max(this.murderCooldown, 85);
      }
      return false;
    }

    if (bestDist <= 4 && this.trySnuffLampBeforeCrime(world, npcs, bestTarget.x, bestTarget.y, bestTarget.id)) {
      return true;
    }

    if (bestDist > 1) {
      if (!this.moveToward(world, bestTarget.x, bestTarget.y)) {
        this._stalkingMurderActive = false;
        return false;
      }
      this._stalkingMurderActive = true;
      this._stalkTargetId = bestTarget.id;
      this._stalkTetherUntil = world.tickCount + 24;
      this._activeIntentTag = 'sneak_murder';
      this.action = isCoverOfDark ? `Prowling in the dark...` : `Walking toward ${bestTarget.name}`;
      return true;
    }

    if ((this.inventory.poisonVial || 0) >= 1 && (bestTarget.poisonedTicks || 0) <= 0 && this.executeCovertPoisonDose) {
      return this.executeCovertPoisonDose(world, npcs, bestTarget, 'dark urge', log);
    }
    return this.executeSecretMurder(world, npcs, bestTarget, 'dark urge', checkRadius, log, snappedLowPsyche);
  },

  tryPremeditatedMurder(world, npcs, log) {
    if (this.isOffMapOrOut(world) || this.hasTrait('pacifist') || this.hasTrait('coward')) return false;
    if (world.tickCount < (this._crimeDeferUntil || 0)) {
      this._stalkingMurderActive = false;
      return false;
    }
    // v1.3.0 Rational Composure & v1.4.0 Duty Hardening: clean Geniuses & non-dark Watchmen/Wardens never snap into premeditated murder
    if (this.geniusRole && (!this.isBornCorruptGenius || !this.isBornCorruptGenius())) return false;
    if (this.isDutyHardenedNonSnapper && this.isDutyHardenedNonSnapper(world)) return false;
    const pmRisk = this.scanCrimeWitnessRisk(world, npcs, this.x, this.y, 0, 0, 8, _crimeRiskBuf);
    if (pmRisk.watchmen > 0) {
      this._stalkingMurderActive = false;
      this._crimeDeferUntil = world.tickCount + (pmRisk.inquisitors > 0 ? 110 : 70);
      this.murderCooldown = Math.max(this.murderCooldown || 0, 65);
      return false;
    }

    const curPsyche = this.psyche !== undefined ? this.psyche : 80;
    const isSaneKiller = curPsyche >= 25;
    const isCoverOfDark = world.hour >= 19.5 || world.hour < 5.8 || world.weather === 'Snow' || world.weather === 'Rain';
    // Sane village killers (psyche >= 25) wait for nightfall or storm cover instead of ambushing in broad daylight!
    if (isSaneKiller && !isCoverOfDark && !this.isExiled) {
      if (this._stalkingMurderActive) this._stalkingMurderActive = false;
      return false;
    }

    const isCleanNpc = this.isCleanTraited ? this.isCleanTraited() : false;
    const isVengefulTrait = this.hasTrait('vengeful');
    const sated = Boolean(this.isBloodlustSated && this.isBloodlustSated(world));
    const isCarefulDoubleLife = this.dna.caution >= 0.40 || this.hasTrait('cold_blooded') || this.hasTrait('silver_tongued') ||
      this.calling === 'Gravetender' || this.calling === 'Watchman' || this.calling === 'Hearth Priest' || this.calling === 'Healer';
    // Sane killers check >= 9-11 tiles (matching/exceeding peripheral witness sight); only unhinged (<25 psyche) killers take reckless 5-6 tile risks!
    const checkRadius = isSaneKiller ? (isCarefulDoubleLife ? 11 : 9) : (this.dna.caution < 0.22 ? 5 : 6);
    const canSnuffNow = this.canSnuffLamps() && (this.snuffedCountThisHunt || 0) < 2 && world.tickCount >= (this._snuffGiveUpUntil || 0);

    // Lethal robbery is NEVER unlocked by [bloodthirsty] or early-day building hunger, nor when wild/communal food exists!
    let desperateRobbery = false;
    const carriedEdible = Sim.NPCHelpers.countEdibleFood(this.inventory);
    if (!isCleanNpc && !this.hasTrait('bloodthirsty') && (this.isExiled || this.hasTrait('covetous')) &&
        world.day >= 8 && this.hunger < 18 && carriedEdible === 0 &&
        this.dna.aggression > 0.65 && this.dna.empathy < 0.32) {
      const st = world.stats;
      const villageStoredFood = st ? ((st.storedBerries || 0) + (st.storedRations || 0) + (st.storedGrain || 0) + (st.storedSmokedMeat || 0)) : 0;
      const campHasFood = !this.isExiled && ((this.situation && this.situation.campFoodPerPerson >= 0.5) || villageStoredFood >= 2);
      if (!campHasFood) {
        const T = Sim.CONFIG.TILES;
        const wildBush = this.findNearestReachableTile(world, T.BERRY_BUSH, 24, (t) => !t.isIndoors && t.berries > 0);
        const friendlyStore = (!wildBush && !this.isExiled)
          ? this.findNearestReachableStorage(world, 28, (t, sx, sy) =>
              t.storage && Sim.NPCHelpers.countEdibleFood(t.storage) > 0 &&
              this.isFriendlyStorage(world, t, sx, sy))
          : null;
        desperateRobbery = !wildBush && !friendlyStore;
      }
    }

    let target = null;
    let motive = '';
    let isSnap = false;
    let bestDist = 99;

    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned || other.getStage() === 'Child') continue;
      if (!world.inBounds(other.x, other.y)) continue;
      if (other.id === this.partnerId) continue;

      const d = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
      if (d > (isVengefulTrait && other.id === this.vendettaTargetId ? 24 : 15)) continue;

      const tr = this.getTrust(other.id);
      let isVendetta = false;
      let snapHit = false;
      if (isCleanNpc) {
        // v1.3.0 Psyche Snap Gate: clean-traited NPCs cannot commit premeditated murder from low trust alone!
        // They only snap into murder at a catastrophic breaking point: deep grudge (<= -0.85) AND Psyche < 20.
        if (!sated && tr <= -0.85 && curPsyche < 20) {
          isVendetta = true;
          snapHit = true;
        }
      } else if (sated) {
        // While bloodlust is sated from hunting wild game, only genuine active blood-feud retaliation can fire!
        isVendetta = (isVengefulTrait && other.id === this.vendettaTargetId) ||
                     Boolean(this.turfFeuds && this.turfFeuds[other.id]);
      } else {
        isVendetta = (isVengefulTrait && (other.id === this.vendettaTargetId || tr < -0.78)) ||
                     (!isVengefulTrait && tr < -0.68 && this.dna.aggression > 0.62 && this.dna.empathy < 0.38);
      }
      const hasEdibleLoot = Sim.NPCHelpers.countEdibleFood(other.inventory) > 0;
      const isRobbery = !sated && desperateRobbery && (this.isExiled || tr < -0.25) && hasEdibleLoot;

      if (!isVendetta && !isRobbery) continue;

      const tileLit = world.getLightLevelAt ? (world.getLightLevelAt(other.x, other.y) > 0) : false;
      const reqClearRadius = isSaneKiller
        ? ((!isCoverOfDark || (tileLit && !canSnuffNow)) ? 14 : checkRadius)
        : checkRadius;
      if (this.countWitnessesNear(npcs, other.x, other.y, other.id, reqClearRadius, world, isSaneKiller) > 0) continue;

      const vipBias = Boolean(other.geniusRole && (!this.isClanmateOf || !this.isClanmateOf(other)) &&
        (this.hasTrait('covetous') || this.hasTrait('bloodthirsty') || this.hasTrait('vengeful') || this.hasTrait('zealot') || this.hasTrait('doomsayer')));
      const effDist = vipBias ? Math.max(0, d - 12) : d;
      if (effDist < bestDist || (other.id === this.vendettaTargetId && target && target.id !== this.vendettaTargetId)) {
        bestDist = effDist;
        target = other;
        motive = snapHit ? 'psyche breaking point' : (isVendetta ? 'vengeance' : 'robbery');
        isSnap = snapHit;
      }
    }

    if (!target) {
      if (this._stalkingMurderActive) {
        this._stalkingMurderActive = false;
        this.murderCooldown = Math.max(this.murderCooldown, 85);
      }
      return false;
    }

    if (bestDist <= 4 && this.trySnuffLampBeforeCrime(world, npcs, target.x, target.y, target.id)) {
      return true;
    }

    if (bestDist > 1) {
      if (!this.moveToward(world, target.x, target.y)) {
        this._stalkingMurderActive = false;
        return false;
      }
      this._stalkingMurderActive = true;
      this._stalkTargetId = target.id;
      this._stalkTetherUntil = world.tickCount + 24;
      this._activeIntentTag = 'sneak_murder';
      this.action = isSnap ? `Snapping! Stalking ${target.name}` : `Stalking ${target.name} unseen`;
      return true;
    }

    if ((this.inventory.poisonVial || 0) >= 1 && (target.poisonedTicks || 0) <= 0 && this.executeCovertPoisonDose) {
      return this.executeCovertPoisonDose(world, npcs, target, motive, log);
    }
    return this.executeSecretMurder(world, npcs, target, motive, checkRadius, log, isSnap);
  },

  dieMurdered(world) {
    const prevAction = this.action;
    this.alive = false;
    this.isImprisoned = false;
    this.jailedSinceTick = 0;
    this.isOffMap = false;
    this._inOutlands = false;
    this.bubble = null;
    this.isSleeping = false;
    this.convoFrames = 0;
    this.combatTargetId = 0;
    this.fleeTarget = null;
    this.homeProject = null;
    this.clearWorkErrand();
    if (this.clearActivityLock) this.clearActivityLock();
    this.dropCarriedCorpse(world || this._world);
    this.action = 'Murdered';
    if (Sim.Logger) {
      Sim.Logger.record('AUTOPSY', `${this.name} (G${this.gen} ${this.getStage()}) died [murder] at (${this.x},${this.y})`, {
        npc: this.name,
        npcId: this.id,
        gen: this.gen,
        ageDays: +this.ageDays.toFixed(1),
        calling: this.calling,
        traits: [...this.traits],
        cause: 'murder',
        hunger: +this.hunger.toFixed(1),
        warmth: +this.warmth.toFixed(1),
        hp: +this.hp.toFixed(1),
        lastAction: prevAction,
        pos: [this.x, this.y],
        isExiled: this.isExiled,
        homeRoomId: this.homeRoomId
      }, world || this._world);
    }
    const mw = world || this._world;
    const allNpcs = this._npcs || (mw && mw.npcs);
    if (allNpcs) {
      for (let i = 0; i < allNpcs.length; i++) {
        const o = allNpcs[i];
        if (!o || !o.alive || o === this) continue;
        const isPartner = o.partnerId === this.id || this.partnerId === o.id;
        const isKin = (this.parentIds && (this.parentIds[0] === o.id || this.parentIds[1] === o.id)) ||
          (o.parentIds && (o.parentIds[0] === this.id || o.parentIds[1] === this.id)) ||
          (this.isCloseKin && this.isCloseKin(o));
        if (isPartner) {
          o.partnerId = 0;
          o.latePartnerName = this.name;
        }
        if (o.isOffMapOrOut && mw && o.isOffMapOrOut(mw)) continue;
        if (isPartner || isKin) {
          if (o.adjustPsyche) o.adjustPsyche(-25);
          o.griefTimer = 380;
          o.griefTargetName = this.name;
          o.addJournal(mw, `Grieved the murder of ${isPartner ? 'partner' : 'kin'} ${this.name}`);
        } else if (o.getTrust && o.getTrust(this.id) > 0.60) {
          if (o.adjustPsyche) o.adjustPsyche(-12);
          o.griefTimer = 240;
          o.griefTargetName = this.name;
        }
      }
    }
    if (mw && mw.removeFromOutlands) {
      mw.removeFromOutlands(this);
    }
    if (mw && mw.transferDeceasedOwnership) {
      mw.transferDeceasedOwnership(this, this._npcs);
    } else if (mw && mw.cleanupDeadOrExiledNpcRefs) {
      mw.cleanupDeadOrExiledNpcRefs(this.id, this._npcs, false, 0);
    }
    if (mw && mw.recordDeath) {
      mw.recordDeath('combat', this.ageDays, this.name);
    }
  },

  checkCrimeSceneDiscovery(world, npcs, log) {
    if (!this._world) this._world = world;
    if (this.isOffMapOrOut(world)) return false;
    if (Sim.SpecialAbilities && Sim.SpecialAbilities.tryUncoverHiddenCorpse &&
        Sim.SpecialAbilities.tryUncoverHiddenCorpse(world, this, npcs, log)) {
      return true;
    }
    const discRad = (this.calling === 'Watchman' || this.hasTrait('inquisitor') || this.hasTrait('pathfinder')) ? 9 : 7;
    for (let i = 0; i < world.crimeScenes.length; i++) {
      const cs = world.crimeScenes[i];
      if (cs.hiddenByGuest || cs.discovered || cs.killerId === this.id || (this.myMurderCases && this.myMurderCases[cs.id])) continue;
      const d = Math.abs(cs.x - this.x) + Math.abs(cs.y - this.y);
      if (d <= discRad) {
        if (cs.bodyRemoved || (world.honoredNames && world.honoredNames[cs.victimName])) continue;
        cs.discovered = true;
        this.isSleeping = false;
        if (!this._panickedCorpseIds) this._panickedCorpseIds = Object.create(null);
        this._panickedCorpseIds[cs.id] = true;
        if (cs.isNaturalCorpse || !(cs.killerId > 0)) {
          cs.custodyStage = 'awaiting_pickup';
          if (this.adjustPsyche) this.adjustPsyche(-12, 'corpse');
          this.action = 'Horrified by corpse indoors!';
          this.say(`Oh gods—${cs.victimName} lies dead inside!`, 'danger', true, 'Horrified by corpse indoors!');
          if (log) {
            log(`CORPSE FOUND: ${this.name} discovered ${cs.victimName}'s unburied body indoors at (${cs.x},${cs.y})!`, 'life', { pos: [cs.x, cs.y], npcId: this.id });
          }
          if (this.seekAlternateShelterFromCorpse && world.inBounds(this.x, this.y) && world.grid[this.y][this.x].isIndoors) {
            this.seekAlternateShelterFromCorpse(world, npcs, log, false);
          }
          this.moveCooldown = 4;
          return true;
        }
        if (this.adjustPsyche) {
          const deadVic = cs.victimId > 0 ? npcs[cs.victimId - 1] : null;
          const isVicKin = Boolean(deadVic && (this.partnerId === deadVic.id || (this.isCloseKin && this.isCloseKin(deadVic))));
          this.adjustPsyche(-18, isVicKin ? 'personal' : 'corpse');
        }
        const isPoisonScene = cs.woundType === 'poison';
        this.investigatingTimer = 150;
        this.action = `Found ${cs.victimName}'s body!`;
        if (!world.canEmitForensicBark || world.canEmitForensicBark(cs, 'body_found', 2, 180)) {
          this.say(
            isPoisonScene
              ? `A body! ${cs.victimName} collapsed with no wounds—call the Undertaker!`
              : `Guard! A body! ${cs.victimName} was murdered!!`,
            'danger',
            true,
            isPoisonScene ? 'Discovered a suspicious sudden death!' : 'Discovered a murder scene!!'
          );
        }
        const hasInsp = world.hasReachableInspectorForScene ? world.hasReachableInspectorForScene(cs.x, cs.y, npcs) : false;
        cs.custodyStage = hasInsp ? 'reported' : 'awaiting_pickup';
        const c = world.openMurderCase(cs);
        if (c) c.custodyStage = cs.custodyStage;
        if (cs.custodyStage === 'reported' && world.reportToWatch) {
          world.reportToWatch(this, null, 'crime_scene', cs.x, cs.y, npcs, log, cs.id);
        }
        world.broadcastMurderDiscovery(cs, npcs, this);

        // Peripheral witnesses who noticed someone skulking within 10-12 tiles at time of death connect the dot! (Not on bloodless delayed poison collapses!)
        if (!isPoisonScene && cs.spottedByMap) {
          for (const widStr in cs.spottedByMap) {
            const wid = Number(widStr);
            const wit = npcs[wid - 1];
            const spottedId = cs.spottedByMap[widStr];
            if (wit && wit.alive && spottedId > 0) {
              wit.addSuspicion(c.id, spottedId, 0.52, 'spotted_near_crime_scene');
            }
          }
        }

        // Immediate concrete clues noticed by the discoverer (no omniscience, and ZERO blood-cloak guesses on poison deaths!)
        if (!isPoisonScene) {
          if (this.lastSawBloodiedId > 0 && (world.tickCount - this.lastSawBloodiedTick) < 620 &&
              (!world.matchesObservedBloodForCase || world.matchesObservedBloodForCase(this, this.lastSawBloodiedId, c))) {
            this.addSuspicion(c.id, this.lastSawBloodiedId, 0.60, 'bloodied_cloak');
          }
          const isFreshDeath = (world.tickCount - cs.tickCreated) <= 320;
          for (let j = 0; j < npcs.length; j++) {
            const o = npcs[j];
            if (!o || o.isOffMapOrOut(world) || o.isImprisoned || o === this || o.getStage() === 'Child') continue;
            const od = Math.abs(o.x - cs.x) + Math.abs(o.y - cs.y);
            if (od <= 10) {
              const hasGravetenderAlibi = o.calling === 'Gravetender' &&
                !(o.exposedDarkTraits && o.exposedDarkTraits.length > 0) &&
                this.geniusRole !== 'Sleuth';
              if (!hasGravetenderAlibi && o.bloodiedTimer > 0 &&
                  (!world.matchesBloodEvidenceForCase || world.matchesBloodEvidenceForCase(o, c, 'bloodied'))) {
                this.addSuspicion(c.id, o.id, 0.68, 'bloodied_at_scene');
              } else if (!hasGravetenderAlibi && (this.hasTrait('inquisitor') || this.calling === 'Watchman' || this.hasTrait('vengeful')) &&
                         o.washedBloodTimer > 0 &&
                         (!world.matchesBloodEvidenceForCase || world.matchesBloodEvidenceForCase(o, c, 'washed'))) {
                this.addSuspicion(c.id, o.id, 0.56, 'washed_blood_cuffs');
              } else if (o.combatTargetId > 0 || o.fleeTarget) {
                this.addSuspicion(c.id, o.id, 0.42, 'spotted_near_crime_scene');
              } else if (isFreshDeath && o.id !== this.partnerId && this.getTrust(o.id) < 0.30) {
                this.addSuspicion(c.id, o.id, 0.40, 'spotted_near_crime_scene');
              } else if (this.getTrust(o.id) < 0.15) {
                this.addSuspicion(c.id, o.id, 0.16, null);
              }
            }
          }
        }

        if (log) {
          const skeletalNote = (!isPoisonScene && (cs.isSkeletal || (cs.bloodLevel || 0) <= 0.04));
          log(
            isPoisonScene
              ? `UNWOUNDED DEATH FOUND! ${this.name} discovered ${cs.victimName} collapsed with no visible wounds at (${cs.x},${cs.y})—awaiting Undertaker toxicology!`
              : (skeletalNote
                ? `CRIME SCENE FOUND! ${this.name} discovered the weathered remains of ${cs.victimName} at (${cs.x},${cs.y})—the village opens an investigation!`
                : `CRIME SCENE FOUND! ${this.name} discovered ${cs.victimName} murdered at (${cs.x},${cs.y})—the village opens an investigation!`),
            'crime',
            { pos: [cs.x, cs.y], npcId: this.id }
          );
        }
        this.moveCooldown = 4;
        return true;
      }
    }
    return false;
  },

  tryCrossInspectMorgueSlab(world, npcs, log) {
    if (!world || !world._morgueSlabs || world._morgueSlabs.length === 0) return false;
    if (this.geniusRole !== 'Sleuth' && !(this.calling === 'Watchman' && this.hasTrait('inquisitor'))) return false;
    const T = Sim.CONFIG.TILES;
    for (let i = 0; i < world._morgueSlabs.length; i++) {
      const sl = world._morgueSlabs[i];
      if (!world.inBounds(sl.x, sl.y)) continue;
      const t = world.grid[sl.y][sl.x];
      if (!t || t.type !== T.MORGUE_SLAB || !t.morgueAudit) continue;
      const aud = t.morgueAudit;
      if (!aud.scrubbedBy || aud.auditedBy || world.tickCount >= (aud.expiresTick || 0)) continue;
      const d = Math.abs(sl.x - this.x) + Math.abs(sl.y - this.y);
      if (d > 2) {
        if (this.moveAdjacentTo(world, sl.x, sl.y) || this.moveToward(world, sl.x, sl.y)) {
          this.action = 'Cross-inspecting morgue slab';
          return true;
        }
        continue;
      }
      aud.auditedBy = this.id;
      const corruptGt = aud.scrubbedBy > 0 ? npcs[aud.scrubbedBy - 1] : null;
      const killerObj = aud.killerId > 0 ? npcs[aud.killerId - 1] : null;
      const reasonKey = this.geniusRole === 'Sleuth' ? 'sleuth_forensic_anchor' : 'falsified_autopsy';
      if (aud.caseId > 0) {
        if (aud.killerId > 0 && aud.killerId !== this.id) {
          if (reasonKey === 'sleuth_forensic_anchor' && world.getCaseById) {
            const acRef = world.getCaseById(aud.caseId);
            if (acRef && (!acRef.sleuthSuspectId || acRef.sleuthSuspectId === aud.killerId)) acRef.sleuthSuspectId = aud.killerId;
          }
          this.setDirectSuspicion(aud.caseId, aud.killerId, 0.90, reasonKey);
          if (world.recordCaseAnchor) world.recordCaseAnchor(aud.caseId, aud.killerId, reasonKey);
          if (this.geniusRole === 'Sleuth') this.sleuthCasesAnchored = (this.sleuthCasesAnchored || 0) + 1;
        }
        if (aud.scrubbedBy > 0 && aud.scrubbedBy !== this.id) {
          this.setDirectSuspicion(aud.caseId, aud.scrubbedBy, Math.max(0.86, this.getSuspicion(aud.caseId, aud.scrubbedBy)), 'falsified_autopsy');
          if (world.recordCaseAnchor) world.recordCaseAnchor(aud.caseId, aud.scrubbedBy, 'falsified_autopsy');
        }
      }
      const cName = corruptGt ? corruptGt.name : 'the Undertaker';
      this.action = 'Exposed falsified autopsy!';
      this.say(`The coroner's report on ${aud.victimName} was falsified by ${cName}!`, 'eureka', true, 'Overruled a falsified autopsy!');
      if (Sim.Logger) {
        Sim.Logger.record('FORENSICS', `${this.name} overruled ${cName}'s falsified autopsy on ${aud.victimName} (#${aud.caseId})`, {
          subtype: 'coroner_overruled',
          caseId: aud.caseId,
          auditor: this.name,
          auditorId: this.id,
          corruptGravetender: cName,
          corruptGravetenderId: aud.scrubbedBy,
          killer: killerObj ? killerObj.name : '',
          killerId: aud.killerId,
          victim: aud.victimName,
          pos: [sl.x, sl.y]
        }, world);
      }
      let coVigId = 0;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const cv = Sim.DVR.recordVignette(world, {
          category: 'forensics',
          subtype: 'coroner_overruled',
          subMode: 'coroner_overruled',
          badgeText: 'FORENSICS',
          targetProp: 'morgue_slab',
          stageBackdrop: 'stone_morgue',
          headline: `Coroner Overruled: ${aud.victimName}`,
          x: sl.x,
          y: sl.y,
          actor: this,
          target: corruptGt || killerObj || null,
          evidenceTags: ['Falsified Autopsy', killerObj ? `Killer: ${killerObj.name}` : 'Slab Cross-Check'],
          verdict: 'OVERRULED'
        });
        if (cv) coVigId = cv.id;
      }
      if (typeof log === 'function') {
        log(`CORONER OVERRULED! ${this.name} cross-inspected the morgue slab and exposed Undertaker ${cName}'s falsified autopsy on ${aud.victimName}!`, 'crime', { pos: [sl.x, sl.y], npcId: aud.scrubbedBy || this.id, vignetteId: coVigId });
      }
      this._didStationaryWork = true;
      this.moveCooldown = 5;
      return true;
    }
    return false;
  },

  stepInvestigateMurder(world, npcs, log) {
    if (!this._world) this._world = world;
    if (this.isOffMapOrOut(world)) return false;
    if (this.tryCrossInspectMorgueSlab && this.tryCrossInspectMorgueSlab(world, npcs, log)) return true;
    const isWatchOrSleuth = this.calling === 'Watchman' || this.geniusRole === 'Sleuth';
    const covInv = world.getSpecialistCoverage ? world.getSpecialistCoverage(npcs) : { freeNonSleuthWatchmen: 0, freeSleuths: 0 };
    const noWatchOrSleuth = covInv.freeNonSleuthWatchmen === 0 && covInv.freeSleuths === 0;
    let targetCase = null;
    for (let i = 0; i < world.activeCases.length; i++) {
      const c = world.activeCases[i];
      if (c.resolved) continue;
      const linkedCs = world.getCorpseRecordByCaseId ? world.getCorpseRecordByCaseId(c.id) : null;
      const stg = (linkedCs && linkedCs.custodyStage) || c.custodyStage || '';
      const needsSceneSecuring = c.crimeType !== 'arson' && (stg === 'reported' || stg === 'scene_secured');
      if (c.investigatedBy[this.id] && !(isWatchOrSleuth && needsSceneSecuring)) continue;
      if (this.calling === 'Gravetender' && (c.crimeType !== 'murder' || !(c.victimId > 0))) continue;
      if (this.calling === 'Gravetender' && linkedCs && world.isCorpseClaimedByOtherGravetender && world.isCorpseClaimedByOtherGravetender(linkedCs, this.id, npcs)) continue;
      if (this.calling === 'Gravetender' && c.autopsyClueLogged > 0 && c.autopsyClueLogged !== this.id) continue;
      if (this.calling === 'Gravetender' && needsSceneSecuring && !noWatchOrSleuth) continue;
      const canCorruptScrub = this.calling === 'Gravetender' && !c.examinedByWatchOrSleuth && !c.scrubbedByGravetender;
      if (this.myMurderCases[c.id] && !canCorruptScrub) continue;
      const ot = world.inBounds(c.x, c.y) ? world.grid[c.y][c.x] : null;
      if (ot && (ot.onFire || ot.temp >= 95)) continue; // Wait until flames cool before approaching origin!
      if (isWatchOrSleuth && needsSceneSecuring) {
        targetCase = c;
        break;
      }
      if (canCorruptScrub && this.myMurderCases[c.id]) {
        targetCase = c;
        break;
      }
      if (!targetCase) targetCase = c;
    }
    if (!targetCase) return false;

    const isArson = targetCase.crimeType === 'arson';
    const linkedCs = world.getCorpseRecordByCaseId ? world.getCorpseRecordByCaseId(targetCase.id) : null;
    const isStage2Securing = !isArson && linkedCs &&
      (linkedCs.custodyStage === 'reported' || linkedCs.custodyStage === 'scene_secured') &&
      (isWatchOrSleuth || (this.calling === 'Gravetender' && noWatchOrSleuth));
    const walkLabel = isArson
      ? 'Investigating arson scene'
      : (isStage2Securing ? 'Heading to secure crime scene' : (this.calling === 'Gravetender' ? `Examining wounds on ${targetCase.victimName}` : 'Investigating murder scene'));
    const d = Math.abs(targetCase.x - this.x) + Math.abs(targetCase.y - this.y);
    const chebD = Math.max(Math.abs(targetCase.x - this.x), Math.abs(targetCase.y - this.y));
    this.investigatingTimer = 90;

    if (d > 2 && chebD > 2) {
      if ((this.isActionBlocked && this.isActionBlocked(world, walkLabel)) ||
          (this.isTargetBlacklisted && this.isTargetBlacklisted(world, targetCase.x, targetCase.y))) {
        return false;
      }
      if (!(this.moveAdjacentTo(world, targetCase.x, targetCase.y) || this.moveToward(world, targetCase.x, targetCase.y))) {
        if (this.blacklistTarget) this.blacklistTarget(world, targetCase.x, targetCase.y, 180);
        return false;
      }
      this._activeIntentTag = 'investigate_crime';
      this.action = walkLabel;
      return true;
    }

    if (isStage2Securing) {
      linkedCs.custodyStage = 'scene_secured';
      targetCase.custodyStage = 'scene_secured';
      linkedCs.sceneInspectTicks = (linkedCs.sceneInspectTicks || 0) + 4;
      targetCase.sceneInspectTicks = linkedCs.sceneInspectTicks;
      if (linkedCs.sceneInspectTicks < 72) {
        this.action = 'Securing crime scene & logging tracks';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      linkedCs.custodyStage = 'awaiting_pickup';
      targetCase.custodyStage = 'awaiting_pickup';
      if (world.watchDispatchKind === 'crime_scene' && world.watchDispatchCaseId === targetCase.id) {
        world.watchDispatchKind = '';
        world.watchDispatchCaseId = 0;
        world.watchDispatchUntil = 0;
      }
      if (this.patrolTarget && this.patrolTarget.dispatchKind === 'crime_scene') {
        this.patrolTarget = null;
      }
      this.say('Scene logged—Undertaker, collect the body!', 'thought', true, 'Secured crime scene & logged tracks.');
      if (typeof log === 'function') {
        log(`SCENE SECURED: ${this.name} (${this.getRoleLabel()}) finished logging tracks at ${targetCase.victimName}'s scene (${targetCase.x},${targetCase.y}) — awaiting Undertaker pickup.`, 'crime', { pos: [targetCase.x, targetCase.y], npcId: this.id });
      }
    }

    targetCase.investigatedBy[this.id] = 1;
    this.investigatingTimer = 180;
    this.action = isArson
      ? 'Inspecting arson origin'
      : (this.calling === 'Gravetender'
          ? `Examining wounds on ${targetCase.victimName}`
          : (this.geniusRole === 'Sleuth' ? 'Inspecting crime scene' : `Examining ${targetCase.victimName}'s wounds`));
    this._didStationaryWork = true;

    const tile = world.inBounds(targetCase.x, targetCase.y) ? world.grid[targetCase.y][targetCase.x] : null;
    const victim = targetCase.victimId > 0 ? npcs[targetCase.victimId - 1] : null;
    const isInq = this.hasTrait('inquisitor');

    if (this.calling === 'Watchman' || this.geniusRole === 'Sleuth') {
      targetCase.examinedByWatchOrSleuth = true;
    }

    // v1.4.2 Gravetender Corrupt Cover-Up vs. Honest Autopsy
    if (this.calling === 'Gravetender' && !targetCase.examinedByWatchOrSleuth && !targetCase.scrubbedByGravetender) {
      const trueKiller = targetCase.killerId > 0 ? npcs[targetCase.killerId - 1] : null;
      const isSelfKiller = targetCase.killerId === this.id || Boolean(this.myMurderCases[targetCase.id]);
      const protectsClanKiller = Boolean(
        !isSelfKiller && trueKiller && this.hasDarkTrait() &&
        this.isClanmateOf && this.isClanmateOf(trueKiller) &&
        this.getTrust(trueKiller.id) >= 0.65
      );
      if (isSelfKiller || protectsClanKiller) {
        const protectedId = isSelfKiller ? this.id : trueKiller.id;
        targetCase.scrubbedByGravetender = this.id;
        if (tile && tile.crimeScene) {
          tile.crimeScene.bloodLevel = +(Math.max(0.05, (tile.crimeScene.bloodLevel || 0.4) * 0.25)).toFixed(2);
          tile.crimeScene.snuffedLamp = false;
        }
        if (targetCase.anchors && targetCase.anchors[protectedId] && targetCase.anchors[protectedId].length > 0) {
          targetCase._scrubbedClue = targetCase.anchors[protectedId].pop();
        }
        this.say('Cleaning the body before the Watch arrives...', 'thought', false);
        if (Sim.Logger) {
          Sim.Logger.record('FORENSICS', `Corrupt Undertaker ${this.name} scrubbed forensic evidence on ${targetCase.victimName}'s case (#${targetCase.id})`, {
            subtype: 'evidence_scrubbed',
            caseId: targetCase.id,
            gravetender: this.name,
            gravetenderId: this.id,
            protectedId,
            scrubbedClue: targetCase._scrubbedClue || 'blood_scene',
            pos: [targetCase.x, targetCase.y]
          }, world);
        }
        this.moveCooldown = 5;
        return true;
      }
    }

    const snuffedClue = (tile && tile.crimeScene && tile.crimeScene.snuffedLamp) ||
                        (world.findRecentSnuffedLampNear ? world.findRecentSnuffedLampNear(targetCase.x, targetCase.y, 5, 900) : null);

    // v1.4.2 / v2.5.2 Honest Gravetender Autopsy Forensics (strictly real murder cases with a physical victim!)
    const isPoisonCase = targetCase.woundType === 'poison';
    const isRealMurder = targetCase.crimeType === 'murder' && (targetCase.victimId || 0) > 0;
    if (this.calling === 'Gravetender' && isRealMurder && !targetCase.autopsyClueLogged) {
      targetCase.autopsyClueLogged = this.id;
      if (linkedCs && !linkedCs.claimedByGravetenderId) linkedCs.claimedByGravetenderId = this.id;
      if (this.applyGravetenderSublimation) {
        this.applyGravetenderSublimation(world, 'autopsy');
      }
      const weaponClass = Sim.resolveAutopsyWeaponClass
        ? Sim.resolveAutopsyWeaponClass(targetCase.woundType)
        : (isPoisonCase ? 'poison' : (targetCase.woundType === 'iron_blade' ? 'iron_blade' : (targetCase.woundType === 'iron_cleave' ? 'iron_cleave' : (targetCase.woundType === 'slash' ? 'slash' : 'blunt'))));
      let matchedSuspects = 0;
      for (let i = 0; i < npcs.length; i++) {
        const s = npcs[i];
        if (!s || s.isOffMapOrOut(world) || s.isImprisoned || s === this || s.getStage() === 'Child') continue;
        if (Math.abs(s.x - targetCase.x) + Math.abs(s.y - targetCase.y) > 36) continue;
        const matches = isPoisonCase
          ? Boolean(world.matchesNightshadeResidueAnchor && world.matchesNightshadeResidueAnchor(s, targetCase.victimId || 0, targetCase.killerId || 0))
          : (Sim.doesToolMatchAutopsyWound
            ? Sim.doesToolMatchAutopsyWound(s.tool, targetCase.woundType)
            : (weaponClass === 'iron_blade' ? s.tool === 'iron_blade'
              : (weaponClass === 'iron_cleave' ? s.tool === 'iron_axe'
                : (weaponClass === 'slash' ? s.tool === 'stone_axe' : (s.tool === 'wood_club' || s.tool === 'none')))));
        if (matches) {
          this.addSuspicion(targetCase.id, s.id, isPoisonCase ? 0.42 : 0.25, isPoisonCase ? 'nightshade_residue' : 'autopsy_clue');
          matchedSuspects++;
        }
      }
      if (Sim.Logger) {
        Sim.Logger.record('FORENSICS', `Undertaker ${this.name} examined ${isPoisonCase ? 'toxin signs' : 'wounds'} on ${targetCase.victimName} (${weaponClass}, ${matchedSuspects} suspects matched)`, {
          subtype: 'autopsy_clue',
          caseId: targetCase.id,
          gravetender: this.name,
          gravetenderId: this.id,
          victim: targetCase.victimName,
          weaponClass,
          matchedSuspects,
          pos: [targetCase.x, targetCase.y]
        }, world);
      }
    }

    // v2.0.0a Occult Sigil forensic clue: only links to ALREADY-exposed Cult members!
    if (targetCase.occultSigil && !targetCase._occultSigilLogged) {
      targetCase._occultSigilLogged = true;
      let linkedExposed = 0;
      for (let i = 0; i < npcs.length; i++) {
        const s = npcs[i];
        if (!s || !s.alive || s.isOffMapOrOut(world) || s === this) continue;
        if (s.societyType === 'cult' && s.societyExposed) {
          this.addSuspicion(targetCase.id, s.id, 0.45, 'occult_sigil');
          linkedExposed++;
        }
      }
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const sv = Sim.DVR.recordVignette(world, {
          category: 'forensics',
          subtype: 'occult_sigil',
          subMode: 'sigil',
          badgeText: 'OCCULT SIGIL',
          targetProp: 'occult_sigil',
          headline: `Occult Sigil Found (${targetCase.victimName})`,
          x: targetCase.x,
          y: targetCase.y,
          actor: this,
          evidenceTags: ['Occult Sigil', `Exposed Linked: ${linkedExposed}`],
          verdict: 'SIGIL LOGGED'
        });
        const emitSig = typeof log === 'function' ? log : world.log;
        if (sv && sv.id > 0 && emitSig) {
          emitSig(`FORENSICS: ${this.name} uncovered a carved occult sigil at ${targetCase.victimName}'s crime scene!`, 'crime', { pos: [targetCase.x, targetCase.y], npcId: this.id, vignetteId: sv.id });
        }
      }
      if (Sim.Logger) {
        Sim.Logger.record('FORENSICS', `${this.name} found a carved occult sigil at ${targetCase.victimName}'s murder scene (exposed cultists linked=${linkedExposed})`, {
          subtype: 'occult_sigil',
          caseId: targetCase.id,
          investigator: this.name,
          victim: targetCase.victimName,
          linkedExposed,
          pos: [targetCase.x, targetCase.y]
        }, world);
      }
    }

    // v1.4.2 Honest ✦ Sleuth Breakthrough: pierces scrubbed cover-ups & Calling Alibi Cover!
    if (this.geniusRole === 'Sleuth' && (!this.isBornCorruptGenius || !this.isBornCorruptGenius()) && targetCase.killerId > 0) {
      const killerObj = npcs[targetCase.killerId - 1];
      if (killerObj && !killerObj.isOffMapOrOut(world)) {
        if (!targetCase.sleuthSuspectId || targetCase.sleuthSuspectId === killerObj.id) {
          targetCase.sleuthSuspectId = killerObj.id;
        }
        this.setDirectSuspicion(targetCase.id, killerObj.id, Math.max(0.84, this.getSuspicion(targetCase.id, killerObj.id)), 'sleuth_forensic_anchor');
        this.sleuthCasesAnchored = (this.sleuthCasesAnchored || 0) + 1;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const slv = Sim.DVR.recordVignette(world, {
            category: 'forensics',
            subtype: 'crime_scene_clue',
            subMode: 'sleuth',
            badgeText: 'FORENSICS',
            targetProp: 'clue_marker',
            headline: `Sleuth Breakthrough: ${killerObj.name}`,
            x: targetCase.x,
            y: targetCase.y,
            actor: this,
            target: killerObj,
            evidenceTags: ['Sleuth Forensic Anchor', targetCase.scrubbedByGravetender ? 'Pierced Cover-Up' : 'Direct Proof'],
            verdict: 'PROOF ANCHORED'
          });
          const emitSl = typeof log === 'function' ? log : world.log;
          if (slv && slv.id > 0 && emitSl) {
            emitSl(`SLEUTH BREAKTHROUGH! \u2726 Sleuth ${this.name} anchored forensic proof on ${killerObj.name}!`, 'crime', { pos: [targetCase.x, targetCase.y], npcId: this.id, vignetteId: slv.id });
          }
        }
        if (Sim.Logger) {
          Sim.Logger.record('FORENSICS', `✦ Sleuth ${this.name} pierced cover-ups & anchored forensic proof on ${killerObj.name} (#${targetCase.id})`, {
            subtype: 'sleuth_breakthrough',
            caseId: targetCase.id,
            sleuth: this.name,
            sleuthId: this.id,
            suspect: killerObj.name,
            suspectId: killerObj.id,
            piercedScrub: Boolean(targetCase.scrubbedByGravetender),
            pos: [targetCase.x, targetCase.y]
          }, world);
        }
      }
    }

    if (isArson) {
      if (!world.canEmitForensicBark || world.canEmitForensicBark(targetCase, 'arson_origin', 1, 420)) {
        this.say(
          snuffedClue
            ? 'Lantern snuffed out beside charred flint tinder—cold, calculated arson!'
            : 'Charred flint tinder at the origin... someone set this fire deliberately!',
          'eureka',
          true,
          'Found deliberate arson tinder at fire origin!'
        );
      }
      const spotsSoot = isInq || this.calling === 'Watchman' || this.hasTrait('vengeful') || this.hasTrait('paranoid');
      for (let i = 0; i < npcs.length; i++) {
        const s = npcs[i];
        if (!s || s.isOffMapOrOut(world) || s.isImprisoned || s === this || s.getStage() === 'Child') continue;
        if (Math.abs(s.x - targetCase.x) + Math.abs(s.y - targetCase.y) > 38) continue;
        if (victim && ((victim.turfFeuds && victim.turfFeuds[s.id]) || victim.getTrust(s.id) <= -0.45)) {
          this.addSuspicion(targetCase.id, s.id, 0.26, null);
        }
        if (spotsSoot && s.sootHandsTimer > 0) {
          this.addSuspicion(targetCase.id, s.id, isInq ? 0.74 : 0.64, 'soot_stained_hands');
        }
        if (snuffedClue && spotsSoot && (s.snuffedLampTimer || 0) > 0) {
          this.addSuspicion(targetCase.id, s.id, 0.58, 'lamp_snuffer_oil');
        }
      }
      this.moveCooldown = 5;
      return true;
    }

    if (isPoisonCase) {
      const hasCoroner = Boolean(targetCase.coronerVerdict && !targetCase.coronerVerdict.corrupt);
      if (!hasCoroner) {
        if (!world.canEmitForensicBark || world.canEmitForensicBark(targetCase, 'poison_wait', 1, 420)) {
          this.say(`No blood or wounds on ${targetCase.victimName}... awaiting the Undertaker's autopsy!`, 'thought', false, 'Noted unwounded sudden death.');
        }
        this.moveCooldown = 5;
        return true;
      }
      if (!world.canEmitForensicBark || world.canEmitForensicBark(targetCase, 'poison_clue', 1, 420)) {
        this.say(`Toxicology points to nightshade alkaloid on ${targetCase.victimName}... checking for residue!`, 'eureka', true, 'Investigating nightshade poisoning!');
      }
      for (let i = 0; i < npcs.length; i++) {
        const s = npcs[i];
        if (!s || s.isOffMapOrOut(world) || s.isImprisoned || s === this || s.getStage() === 'Child') continue;
        if (Math.abs(s.x - targetCase.x) + Math.abs(s.y - targetCase.y) > 36) continue;
        if (world.matchesNightshadeResidueAnchor && world.matchesNightshadeResidueAnchor(s, targetCase.victimId || 0, targetCase.killerId || 0)) {
          this.addSuspicion(targetCase.id, s.id, isInq ? 0.68 : 0.56, 'nightshade_residue');
        } else if (victim && victim.getTrust(s.id) <= -0.45) {
          this.addSuspicion(targetCase.id, s.id, 0.22, null);
        }
      }
      this.moveCooldown = 5;
      return true;
    }

    const bloodLvl = (tile && tile.crimeScene) ? tile.crimeScene.bloodLevel : 0.15;

    if (!world.canEmitForensicBark || world.canEmitForensicBark(targetCase, 'wound_clue', 1, 420)) {
      if (snuffedClue && bloodLvl >= 0.18) {
        this.say(`Nearby lantern was pinched out right before ${targetCase.victimName} was attacked!`, 'eureka', true, 'Noticed a snuffed lantern at a crime scene!');
      } else if (bloodLvl < 0.18) {
        this.say('Weather washed the tracks... hard to read the scene.', 'thought', false, 'Examined washed-out crime scene.');
      } else if (targetCase.woundType === 'iron_blade') {
        this.say(`Precision iron-blade wounds on ${targetCase.victimName}... suspect carries an iron blade!`, 'eureka', true, 'Deduced killer used an iron blade!');
      } else if (targetCase.woundType === 'iron_cleave') {
        this.say(`Heavy iron-axe cleave wounds on ${targetCase.victimName}... suspect carries an iron axe!`, 'eureka', true, 'Deduced killer used an iron axe!');
      } else if (targetCase.woundType === 'slash') {
        this.say(`Deep axe cuts on ${targetCase.victimName}... suspect wields a stone axe!`, 'eureka', true, 'Deduced killer used a stone axe!');
      } else {
        this.say(`Heavy blunt wounds on ${targetCase.victimName}... club or bare force!`, 'eureka', true, 'Deduced killer used blunt force!');
      }
    }

    const clarity = (0.55 + bloodLvl * 0.55) * (isInq ? 1.45 : 1.0);
    for (let i = 0; i < npcs.length; i++) {
      const s = npcs[i];
      if (!s || s.isOffMapOrOut(world) || s.isImprisoned || s === this || s.getStage() === 'Child') continue;
      if (Math.abs(s.x - targetCase.x) + Math.abs(s.y - targetCase.y) > 36) continue;

      // 1. v1.0.2 / v2.9.6h: Forensic weapon match is ONLY a minor +0.10 modifier (does NOT set hasHardAnchor = true!)
      const hasIronBlade = s.tool === 'iron_blade';
      const hasIronAxe = s.tool === 'iron_axe';
      const hasAxe = s.tool === 'stone_axe';
      const hasClub = s.tool === 'wood_club';
      const weaponMatched = Sim.doesToolMatchAutopsyWound
        ? Sim.doesToolMatchAutopsyWound(s.tool, targetCase.woundType)
        : (targetCase.woundType === 'slash' ? hasAxe : (hasClub || !hasAxe));
      if (targetCase.woundType === 'iron_blade') {
        if (hasIronBlade) this.addSuspicion(targetCase.id, s.id, 0.10, 'weapon_match:iron_blade');
        else this.addSuspicion(targetCase.id, s.id, isInq ? -0.26 : -0.16, null);
      } else if (targetCase.woundType === 'iron_cleave') {
        if (hasIronAxe) this.addSuspicion(targetCase.id, s.id, 0.10, 'weapon_match:iron_axe');
        else this.addSuspicion(targetCase.id, s.id, isInq ? -0.26 : -0.16, null);
      } else if (targetCase.woundType === 'slash') {
        if (hasAxe) this.addSuspicion(targetCase.id, s.id, 0.10, 'weapon_match:stone_axe');
        else this.addSuspicion(targetCase.id, s.id, isInq ? -0.26 : -0.16, null);
      } else {
        if (hasClub) this.addSuspicion(targetCase.id, s.id, 0.10, 'weapon_match:wood_club');
        else if (!hasAxe && !hasIronAxe && !hasIronBlade) this.addSuspicion(targetCase.id, s.id, 0.08 * clarity, null);
        else this.addSuspicion(targetCase.id, s.id, isInq ? -0.18 : -0.10, null);
      }

      // 2. Victim's known bitter grudges (circumstantial motive rumor—subject to 0.58 soft cap unless anchored!)
      if (victim && victim.getTrust(s.id) <= -0.45) {
        this.addSuspicion(targetCase.id, s.id, 0.24, null);
      }

      // 3. Physical blood evidence on tunic (or faint washed residue / pinched lamp-oil soot caught by an Inquisitor, Watchman, Sleuth, or Vengeful kin!)
      const spotsWashedCuffs = isInq || this.calling === 'Watchman' || this.geniusRole === 'Sleuth' || this.hasTrait('vengeful');
      const hasGravetenderBloodAlibi = s.calling === 'Gravetender' &&
        !(s.exposedDarkTraits && s.exposedDarkTraits.length > 0) &&
        this.geniusRole !== 'Sleuth';
      const matchBlood = (!world.matchesBloodEvidenceForCase || world.matchesBloodEvidenceForCase(s, targetCase, 'bloodied'));
      const matchObsBlood = (!world.matchesObservedBloodForCase || world.matchesObservedBloodForCase(this, s.id, targetCase));
      const matchWashed = (!world.matchesBloodEvidenceForCase || world.matchesBloodEvidenceForCase(s, targetCase, 'washed'));
      if (!hasGravetenderBloodAlibi && (matchBlood || matchObsBlood)) {
        this.addSuspicion(targetCase.id, s.id, weaponMatched ? 0.74 : 0.62, 'bloodied_cloak');
      } else if (!hasGravetenderBloodAlibi && spotsWashedCuffs && matchWashed) {
        this.addSuspicion(targetCase.id, s.id, weaponMatched ? 0.72 : 0.58, 'washed_blood_cuffs');
      }
      if (snuffedClue) {
        if ((spotsWashedCuffs || this.hasTrait('paranoid')) && (s.snuffedLampTimer || 0) > 0) {
          this.addSuspicion(targetCase.id, s.id, weaponMatched ? 0.64 : 0.52, 'lamp_snuffer_oil');
        } else if (s.canSnuffLamps && s.canSnuffLamps()) {
          this.addSuspicion(targetCase.id, s.id, 0.12, 'snuffed_lantern');
        }
      }
    }

    this.moveCooldown = 5;
    return true;
  },

  tryCovetousPilfer(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    if (world.tickCount < (this._crimeDeferUntil || 0)) return false;
    const myHousing = this.getHousingTierInfo(world);
    // v1.1.0 / v2.9.1 Housing Envy: burglars & Covetous villagers prioritize renovated Tier 3/2 estates, then multi-room manors!
    let targetStore = null;
    let enviedManor = false;
    targetStore = this.findNearestReachableStorage(world, 28, (tile) => {
      if (!tile.storage || tile.storage.ownerId === this.id) return false;
      if (tile.roomId > 0 && this.isInMyEstate(world, tile.roomId)) return false;
      const tEst = (tile.roomId > 0 && world.getEstateByRoomId) ? world.getEstateByRoomId(tile.roomId) : null;
      if (!tEst || Sim.isCivicEstate(tEst)) return false;
      if ((tEst.renovationTier || 1) < 3) return false;
      const st = tile.storage;
      return (Sim.NPCHelpers.countEdibleFood(st) + st.stone + st.wood + (st.hardwood || 0) + (st.ashlar || 0)) > 0;
    });
    if (!targetStore) {
      targetStore = this.findNearestReachableStorage(world, 26, (tile) => {
        if (!tile.storage || tile.storage.ownerId === this.id) return false;
        if (tile.roomId > 0 && this.isInMyEstate(world, tile.roomId)) return false;
        const tEst = (tile.roomId > 0 && world.getEstateByRoomId) ? world.getEstateByRoomId(tile.roomId) : null;
        if (!tEst || Sim.isCivicEstate(tEst)) return false;
        if ((tEst.renovationTier || 1) < 2) return false;
        const st = tile.storage;
        return (Sim.NPCHelpers.countEdibleFood(st) + st.stone + st.wood + (st.hardwood || 0) + (st.ashlar || 0)) > 0;
      });
    }
    if (targetStore) enviedManor = true;
    if (!targetStore && myHousing.tierRank < 2) {
      targetStore = this.findNearestReachableStorage(world, 24, (tile) => {
        if (!tile.storage || tile.storage.ownerId === this.id) return false;
        if (tile.roomId > 0 && this.isInMyEstate(world, tile.roomId)) return false;
        const tEst = (tile.roomId > 0 && world.getEstateByRoomId) ? world.getEstateByRoomId(tile.roomId) : null;
        if (!tEst || tEst.tierRank <= myHousing.tierRank || tEst.roomCount < 2) return false;
        const st = tile.storage;
        return (Sim.NPCHelpers.countEdibleFood(st) + st.stone + st.wood) > 0;
      });
      if (targetStore) enviedManor = true;
    }
    if (!targetStore) {
      targetStore = this.findNearestReachableStorage(world, 20, (tile) => {
        if (!tile.storage) return false;
        if (tile.roomId > 0 && this.isInMyEstate(world, tile.roomId)) return false;
        if (tile.storage.ownerId === this.id) return false;
        const st = tile.storage;
        return (Sim.NPCHelpers.countEdibleFood(st) + st.stone + st.wood) > 0;
      });
    }
    if (!targetStore) return false;

    // v3.5.0: Intimidate pet & Pete Driver Danger Sense deterrence
    const storeTile0 = world.grid[targetStore.y][targetStore.x];
    const storeOwnerId = (storeTile0 && storeTile0.storage && storeTile0.storage.ownerId) || 0;
    const storeOwner = storeOwnerId > 0 && npcs ? npcs[storeOwnerId - 1] : null;
    if (storeOwner && (storeOwner.petId || 0) > 0 && Sim.Pets && Sim.Pets.isProtectedByIntimidate(world, storeOwner, npcs)) {
      this._crimeDeferUntil = world.tickCount + 90;
      return false;
    }
    if (storeOwner && storeOwner.specialGuestId === 'pete_driver' && storeOwner._dangerSenseDodgedDay !== world.day) {
      storeOwner._dangerSenseDodgedDay = world.day;
      if (storeOwner.say) storeOwner.say('Danger sense tingling!', 'warn', true);
      this._crimeDeferUntil = world.tickCount + 120;
      return false;
    }

    // v1.2.1 + v3.1.0: Witness- & Watchman-aware thief caution (Inquisitor Watchmen deter at wider range!)
    const cautionRad = this.dna.caution > 0.68 ? 3 : 2;
    const pilferRisk = this.scanCrimeWitnessRisk(world, npcs, targetStore.x, targetStore.y, 0, cautionRad + 2, 7, _crimeRiskBuf);
    const cooperBold = this.specialGuestId === 'cooper_sky' && pilferRisk.watchmen === 0 && Math.random() < 0.60;
    if (pilferRisk.watchmen > 0 ||
        (!cooperBold && pilferRisk.witnesses > 0 && (this.dna.caution > 0.30 || (world.hour >= 6 && world.hour < 19.5) || Math.random() < 0.80))) {
      const deferTicks = pilferRisk.inquisitors > 0 ? 110 : (pilferRisk.watchmen > 0 ? 75 : 50);
      this._crimeDeferUntil = world.tickCount + deferTicks;
      this._specialCd = Math.max(this._specialCd || 0, Math.min(deferTicks, 90));
      if (pilferRisk.watchmen > 0 && this.thoughtCooldown <= 0) {
        this.say('Guard nearby... better wait for nightfall.', 'thought', false);
      }
      return false;
    }

    const d = Math.abs(targetStore.x - this.x) + Math.abs(targetStore.y - this.y);
    if (d <= 4 && this.trySnuffLampBeforeCrime(world, npcs, targetStore.x, targetStore.y, 0)) {
      return true;
    }
    if (d > 1) {
      if (!this.moveAdjacentTo(world, targetStore.x, targetStore.y)) return false;
      this._activeIntentTag = 'sneak_pilfer';
      this.action = enviedManor ? 'Eyeing wealthy manor pantry...' : 'Walking past neighbor stores...';
      if (enviedManor && this.thoughtCooldown <= 0 && Math.random() < 0.25) {
        this.say(Sim.pickBark(CRIME_BARKS_THIEF_ENVY, this, world, 5), 'thought', false, 'Envied a wealthy multi-room manor!');
      }
      return true;
    }

    const st = world.grid[targetStore.y][targetStore.x].storage;
    let took = 0;
    const cap = Math.min(2, this.freeCarrySpace());
    while (took < cap && (Sim.NPCHelpers.countEdibleFood(st) + st.stone + st.wood) > 0) {
      if ((st.smokedMeat || 0) > 0) { st.smokedMeat--; this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1; }
      else if ((st.smokedFish || 0) > 0) { st.smokedFish--; this.inventory.smokedFish = (this.inventory.smokedFish || 0) + 1; }
      else if ((st.grain || 0) > 0) { st.grain--; this.inventory.grain = (this.inventory.grain || 0) + 1; }
      else if ((st.rations || 0) > 0) { st.rations--; this.inventory.rations++; }
      else if ((st.stone || 0) > 0) { st.stone--; this.inventory.stone++; }
      else if ((st.wood || 0) > 0) { st.wood--; this.inventory.wood++; }
      else if ((st.berries || 0) > 0) { st.berries--; this.inventory.berries++; }
      else { break; }
      took++;
    }
    if (took > 0) {
      world.stats.thefts++;
      if (world.recordStoryEvent) world.recordStoryEvent(3, targetStore.x, targetStore.y, this.id);
      const actualWitnesses = this.countLineOfSightTheftWitnesses(world, npcs, targetStore.x, targetStore.y);
      if (Sim.Logger) {
        Sim.Logger.record('CRIME', `Covetous ${this.name} (${this.calling}) pilfered ${took} items at (${targetStore.x},${targetStore.y})`, {
          type: 'theft',
          subtype: 'covetous_pilfer',
          actor: this.name,
          actorId: this.id,
          calling: this.calling,
          traits: [...this.traits],
          hunger: +this.hunger.toFixed(1),
          itemsTaken: took,
          targetOwnerId: st.ownerId || 0,
          witnessCount: actualWitnesses,
          pos: [targetStore.x, targetStore.y]
        }, world);
      }
      let thVigId = 0;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        let witNpc = (st.ownerId > 0 && npcs[st.ownerId - 1] && npcs[st.ownerId - 1].alive) ? npcs[st.ownerId - 1] : null;
        if (actualWitnesses > 0 && (!witNpc || witNpc === this)) {
          for (let wi = 0; wi < npcs.length; wi++) {
            const w = npcs[wi];
            if (w && w !== this && w.alive && !w.isOffMapOrOut(world) && !w.isSleeping && Math.abs(w.x - targetStore.x) + Math.abs(w.y - targetStore.y) <= 8) {
              witNpc = w; break;
            }
          }
        }
        const tv = Sim.DVR.recordVignette(world, {
          category: 'theft',
          subtype: 'larder_theft',
          subMode: actualWitnesses > 0 ? 'spotted' : 'stealth',
          badgeText: 'THEFT',
          targetProp: 'chest',
          headline: actualWitnesses > 0 ? `Theft Spotted: ${this.name}` : `Pilfering: ${this.name}`,
          x: targetStore.x,
          y: targetStore.y,
          actor: this,
          target: actualWitnesses > 0 ? witNpc : null,
          weaponUsed: 'stolen_loot',
          stolenItems: `${took} goods`
        });
        if (tv) thVigId = tv.id;
      }
      this._specialCd = 360;
      this.action = 'Quietly pocketing goods';
      this._didStationaryWork = true;
      this.addJournal(world, 'Quietly pilfered unguarded neighbor stores');
      const pilferTag = this.isExiled ? ' (Outcast)' : '';
      if (log && this.isExiled) {
        log(`Outcast ${this.name}${pilferTag} snuck back into town and pilfered ${took} goods at (${targetStore.x},${targetStore.y})!`, 'crime', { pos: [targetStore.x, targetStore.y], npcId: this.id, vignetteId: thVigId });
      }
      // v3.5.0: Cooper Sky slips away unseen 60% of the time
      const cooperSlipped = this.specialGuestId === 'cooper_sky' && Math.random() < 0.60;
      if (cooperSlipped) {
        this.combatTargetId = 0;
        if (this.say) this.say('Gone with the wind...', 'thought', false);
      } else {
        // Still check if a 6-tile homeowner spotted the theft!
        this.alertWitnessesAndDefenders(world, npcs, st.ownerId || 0, targetStore.x, targetStore.y, true, log, thVigId);
      }
      this.moveCooldown = 3;
      return true;
    }
    return false;
  },

  hasWatchmanNear(npcs, tx, ty, radius = 8) {
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o.isOffMapOrOut(this._world) || o.isImprisoned || o === this || o.isSleeping || o.calling !== 'Watchman') continue;
      if (Math.abs(o.x - tx) + Math.abs(o.y - ty) <= radius) return true;
    }
    return false;
  },

  tryPyromaniacArson(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    if (world.tickCount < (this._crimeDeferUntil || 0)) {
      this._arsonTarget = null;
      return false;
    }
    if (this.isBloodlustSated && this.isBloodlustSated(world)) {
      this._arsonTarget = null;
      return false;
    }
    if (world.weather === 'Rain' || world.weather === 'Snow') {
      this._arsonTarget = null;
      return false;
    }
    const drySeason = world.season === 'Summer' || world.weather === 'Drought';
    const isNight = world.hour >= 19.5 || world.hour < 5.5;
    const distressed = this.mood === 'Anxious' || this.mood === 'Grieving' || this.anxiousTimer > 0 || this.griefTimer > 0;
    if ((this.pyroUrge || 0) < 0.85 && !(drySeason && isNight) && !distressed) {
      return false;
    }

    // Watchman patrol deterrence (8 tiles standard, 12 tiles for Inquisitor Watchmen!) + witness check
    const pyroSelfRisk = this.scanCrimeWitnessRisk(world, npcs, this.x, this.y, 0, 5, 8, _crimeRiskBuf);
    if (pyroSelfRisk.watchmen > 0 || pyroSelfRisk.witnesses > 0) {
      if (pyroSelfRisk.watchmen > 0) {
        this.pyroUrge = Math.max(0.42, (this.pyroUrge || 0.85) - 0.25);
        this.action = 'Hiding flint from Guard patrol';
        if (this.thoughtCooldown <= 0) {
          this.say('Guard on patrol... hiding the flint for later.', 'thought', false);
        }
      }
      this._arsonTarget = null;
      const deferTicks = pyroSelfRisk.inquisitors > 0 ? 160 : 95;
      this._crimeDeferUntil = world.tickCount + deferTicks;
      this._specialCd = Math.max(this._specialCd || 0, pyroSelfRisk.inquisitors > 0 ? 180 : 120);
      return false;
    }

    const T = Sim.CONFIG.TILES;
    const homeAnchorX = this.homeRoomId > 0 ? this.houseX : this.homeX;
    const homeAnchorY = this.homeRoomId > 0 ? this.houseY : this.homeY;

    // Validate persisted arson target while sneaking toward it
    let spot = null;
    if (this._arsonTarget && this._arsonTarget.ticks > 0) {
      this._arsonTarget.ticks--;
      const ax = this._arsonTarget.x;
      const ay = this._arsonTarget.y;
      if (world.inBounds(ax, ay)) {
        const at = world.grid[ay][ax];
        const flammable = at.type === T.TREE || at.type === T.GRASS || at.type === T.BERRY_BUSH ||
                          at.type === T.DRYING_RACK || at.type === T.WOOD_CRATE ||
                          (at.type === T.WOOD_WALL && world.wallBordersIndoorRoom(ax, ay) !== this.homeRoomId);
        if (!at.isIndoors && !at.onFire && at.moisture <= 0.58 && flammable) {
          const valRisk = this.scanCrimeWitnessRisk(world, npcs, ax, ay, 0, 6, 8, _crimeRiskBuf);
          if (valRisk.watchmen === 0 && valRisk.witnesses === 0) {
            spot = this._arsonTarget;
          }
        }
      }
      if (!spot) this._arsonTarget = null;
    }

    // Pick a feuding rival's encroaching wooden structure first (Turf War Arson!), else dry brush/outer wood >= 10 tiles from own home!
    if (!spot) {
      for (const rIdStr in this.turfFeuds) {
        const rObj = npcs[Number(rIdStr) - 1];
        if (!rObj || rObj.isOffMapOrOut(world) || rObj.homeRoomId <= 0 || !world.inBounds(rObj.houseX, rObj.houseY)) continue;
        const rEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(rObj.homeRoomId) : 0;
        if (rEstId <= 0) continue;
        for (let wy = Math.max(2, rObj.houseY - 6); wy <= Math.min(world.h - 3, rObj.houseY + 6) && !spot; wy++) {
          for (let wx = Math.max(2, rObj.houseX - 6); wx <= Math.min(world.w - 3, rObj.houseX + 6); wx++) {
            const wt = world.grid[wy][wx];
            if (wt.isIndoors || wt.onFire || wt.moisture > 0.58) continue;
            if (wt.type !== T.WOOD_WALL && wt.type !== T.WOOD_CRATE && wt.type !== T.DRYING_RACK) continue;
            const bRm = world.wallBordersIndoorRoom(wx, wy);
            if ((bRm > 0 && world.getEstateIdForRoom(bRm) === rEstId) || world.getLotEstateAt(wx, wy) === rEstId) {
              if (Math.abs(wx - homeAnchorX) + Math.abs(wy - homeAnchorY) < 5) continue;
              const turfRisk = this.scanCrimeWitnessRisk(world, npcs, wx, wy, 0, 6, 8, _crimeRiskBuf);
              if (turfRisk.watchmen > 0 || turfRisk.witnesses > 0) continue;
              spot = { x: wx, y: wy, ticks: 36 };
              this._arsonTarget = spot;
              break;
            }
          }
        }
        if (spot) break;
      }
    }

    if (!spot) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const ang = (attempt / 20) * Math.PI * 2 + Math.random() * 0.35;
        const rad = 10 + Math.floor(Math.random() * 10);
        const tx = Math.round(homeAnchorX + Math.cos(ang) * rad);
        const ty = Math.round(homeAnchorY + Math.sin(ang) * rad);
        if (!world.inBounds(tx, ty)) continue;
        const t = world.grid[ty][tx];
        if (t.isIndoors || t.onFire || t.moisture > 0.56) continue;
        const isOuterWoodStruct = (t.type === T.DRYING_RACK || t.type === T.WOOD_CRATE ||
                                  (t.type === T.WOOD_WALL && world.wallBordersIndoorRoom(tx, ty) !== this.homeRoomId));
        const isBrush = (t.type === T.TREE || t.type === T.GRASS || t.type === T.BERRY_BUSH);
        if (!isBrush && !isOuterWoodStruct) continue;
        if (Math.abs(tx - homeAnchorX) + Math.abs(ty - homeAnchorY) < 10) continue;
        const brushRisk = this.scanCrimeWitnessRisk(world, npcs, tx, ty, 0, 6, 8, _crimeRiskBuf);
        if (brushRisk.watchmen > 0 || brushRisk.witnesses > 0) continue;
        spot = { x: tx, y: ty, ticks: 36 };
        this._arsonTarget = spot;
        break;
      }
    }

    if (!spot) {
      this._specialCd = 120;
      return false;
    }

    if (world.inBounds(this.x, this.y) && world.grid[this.y][this.x].isIndoors && this.stepExitIndoorsFirst(world, 'Slipping outside in the dark...')) {
      return true;
    }

    const d = Math.abs(spot.x - this.x) + Math.abs(spot.y - this.y);
    if (d > 1) {
      if (!this.moveAdjacentTo(world, spot.x, spot.y)) {
        this._arsonTarget = null;
        this._specialCd = 90;
        return false;
      }
      this._activeIntentTag = 'sneak_arson';
      this.action = 'Sneaking toward dry tinder...';
      return true;
    }

    const witnessClearRad = (this.pyroUrge || 0) >= 1.05 ? 4 : 6;
    const finalPyroRisk = this.scanCrimeWitnessRisk(world, npcs, spot.x, spot.y, 0, witnessClearRad, 8, _crimeRiskBuf);
    if (finalPyroRisk.watchmen > 0 || finalPyroRisk.witnesses > 0) {
      this._arsonTarget = null;
      this.pyroUrge = Math.max(0.50, (this.pyroUrge || 0.85) - 0.20);
      const deferTicks = finalPyroRisk.inquisitors > 0 ? 160 : 95;
      this._crimeDeferUntil = world.tickCount + deferTicks;
      this._specialCd = Math.max(this._specialCd || 0, finalPyroRisk.inquisitors > 0 ? 180 : 120);
      return false;
    }

    const targetTile = world.grid[spot.y][spot.x];
    const targetKind = (targetTile.type === T.DRYING_RACK || targetTile.type === T.WOOD_CRATE || targetTile.type === T.WOOD_WALL)
      ? targetTile.type.name.toLowerCase()
      : 'dry brush';
    this.pyroUrge = 0.06;
    this._arsonTarget = null;
    this._specialCd = 1050;
    this.action = 'Admiring rising sparks...';
    this.addJournal(world, `Secretly torched ${targetKind} in the night`);
    this.say('Watch how hungry the embers dance...', 'danger', false, 'Pyromaniac secretly set a brushfire!');
    if (world.igniteTile) {
      world.igniteTile(spot.x, spot.y, 'arson', this, npcs, log);
    } else if (world.igniteArsonFire) {
      world.igniteArsonFire(this, spot.x, spot.y, npcs, log);
    }
    // v3.5.0: Lady Azul "Blue Flame" accelerates blaze intensity & spread
    if (this.specialGuestId === 'lady_azul' && world.inBounds(spot.x, spot.y)) {
      const bt = world.grid[spot.y][spot.x];
      bt.temp = Math.max(bt.temp || 0, 520);
      const dirsA = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (let ai = 0; ai < 4; ai++) {
        const ax = spot.x + dirsA[ai][0];
        const ay = spot.y + dirsA[ai][1];
        if (!world.inBounds(ax, ay)) continue;
        const at = world.grid[ay][ax];
        if (at && !at.onFire && at.fuel > 0 && at.type !== T.WATER) {
          at.onFire = true;
          at.temp = Math.max(at.temp || 0, 420);
          break;
        }
      }
    }
    if (((this.exposedDarkTraits && this.exposedDarkTraits.length > 0) || world.tickCount < (this._watchedByWatchmanUntil || 0)) &&
        world.activeCases && world.activeCases.length > 0) {
      const latestArson = world.activeCases[world.activeCases.length - 1];
      if (latestArson && latestArson.crimeType === 'arson' && latestArson.killerId === this.id) {
        for (let wi = 0; wi < npcs.length; wi++) {
          const wm = npcs[wi];
          if (!wm || wm === this || wm.isOffMapOrOut(world) || wm.isImprisoned || wm.calling !== 'Watchman') continue;
          if ((Math.abs(wm.x - spot.x) + Math.abs(wm.y - spot.y)) <= 14) {
            wm.setDirectSuspicion(latestArson.id, this.id, 0.88, 'eyewitness');
            break;
          }
        }
      }
    }
    this.fleeHazard(world, log);
    this.moveCooldown = 3;
    return true;
  },

  checkPoacherWitnessRisk(world, npcs, tx, ty) {
    const out = _poachRiskOut;
    out.blocked = false;
    out.watchmen = 0;
    out.hunters = 0;
    out.witnesses = 0;
    const wRef = world || this._world;
    const hr = wRef ? (wRef.hour || 0) : 12;
    out.isNight = hr >= 19.0 || hr < 6.0;
    if (!npcs) return out;
    const risk = this.scanCrimeWitnessRisk(wRef, npcs, tx, ty, 0, 6, 9, _crimeRiskBuf);
    out.watchmen = risk.watchmen;
    out.witnesses = risk.witnesses;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive || o.calling !== 'Hunter') continue;
      if (o.isOffMapOrOut(wRef) || o.isImprisoned || o.isSleeping) continue;
      const d1 = Math.abs(o.x - tx) + Math.abs(o.y - ty);
      const d2 = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
      const d = d1 < d2 ? d1 : d2;
      if (d <= 9 && (d <= 3 || !wRef || !wRef.hasLineOfSight ||
          wRef.hasLineOfSight(tx, ty, o.x, o.y) || wRef.hasLineOfSight(this.x, this.y, o.x, o.y))) {
        out.hunters++;
      }
    }
    out.blocked = out.watchmen > 0 || out.hunters > 0 || (!out.isNight && out.witnesses >= 2);
    return out;
  },

  tryPoacherSkim(world, npcs, log = null) {
    if (this.isOffMapOrOut(world)) return false;
    if (world.tickCount < (this._crimeDeferUntil || 0)) return false;
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcs || world._npcsRef || [];
    const emitLog = typeof log === 'function' ? log : world.log;
    // 1. Poach rawFish from another villager's stocked Wicker Fish Trap on the shoreline!
    const traps = world._fishTraps || [];
    for (let i = 0; i < traps.length; i++) {
      const tp = traps[i];
      if (!world.inBounds(tp.x, tp.y)) continue;
      const tTile = world.grid[tp.y][tp.x];
      if (!tTile || tTile.type !== T.FISH_TRAP || !tTile.fishTrap || (tTile.fishTrap.rawFish || 0) <= 0) continue;
      const trapOwnerId = tTile.fishTrap.ownerId || 0;
      if (trapOwnerId === this.id) continue;
      const d = Math.abs(tp.x - this.x) + Math.abs(tp.y - this.y);
      if (d > 20) continue;
      if (d > 1) {
        const risk = this.checkPoacherWitnessRisk(world, roster, tp.x, tp.y);
        if (risk.blocked) {
          this._crimeDeferUntil = world.tickCount + 80 + ((this.id * 13) % 50);
          continue;
        }
        if (this.moveAdjacentTo(world, tp.x, tp.y)) {
          this._activeIntentTag = 'sneak_poach';
          this.action = 'Sneaking toward wicker fish trap';
          return true;
        }
        continue;
      }
      const take = Math.min(this.freeCarrySpace(), tTile.fishTrap.rawFish || 0);
      if (take > 0) {
        tTile.fishTrap.rawFish -= take;
        this.inventory.rawFish = (this.inventory.rawFish || 0) + take;
        if (world.stats) {
          world.stats.fishTrapRaids = (world.stats.fishTrapRaids || 0) + 1;
          world.stats.poachings = (world.stats.poachings || 0) + 1;
        }
        // Check if a Hunter, Watchman, Sleuth, or trap owner catches the raid!
        let witness = null;
        let bestWDist = 999;
        for (let wi = 0; wi < roster.length; wi++) {
          const wNpc = roster[wi];
          if (!wNpc || wNpc === this || !wNpc.alive || wNpc.isOffMapOrOut(world) || wNpc.isSleeping || wNpc.isImprisoned) continue;
          if (wNpc.getStage() === 'Child') continue;
          const isAuth = wNpc.calling === 'Watchman' || wNpc.calling === 'Hunter' ||
            wNpc.geniusRole === 'Sleuth' || (trapOwnerId > 0 && wNpc.id === trapOwnerId);
          if (!isAuth) continue;
          const sightRange = (this.getCrimeSightRanges ? (this.getCrimeSightRanges(world, tp.x, tp.y, wNpc).theftSight || 8) : 8) + 2;
          const wd = Math.abs(wNpc.x - tp.x) + Math.abs(wNpc.y - tp.y);
          if (wd <= sightRange && wd < bestWDist &&
              (wd <= 3 || !world.hasLineOfSight || world.hasLineOfSight(tp.x, tp.y, wNpc.x, wNpc.y))) {
            bestWDist = wd;
            witness = wNpc;
          }
        }
        let trVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const trv = Sim.DVR.recordVignette(world, {
            category: 'theft',
            subtype: 'trap_raid',
            subMode: witness ? 'spotted' : 'trap_raid',
            badgeText: 'THEFT',
            stageBackdrop: 'riverbank',
            targetProp: 'fish_trap',
            headline: `Trap Raided: ${this.name} emptied fish trap`,
            x: tp.x,
            y: tp.y,
            actor: this,
            target: witness || null,
            weaponUsed: 'silver_fish',
            stolenItems: `${take} rawFish`
          });
          if (trv && trv.id > 0) trVigId = trv.id;
        }
        if (Sim.Logger) {
          Sim.Logger.record('CRIME', `${this.name} [Poacher] raided a wicker fish trap (${witness ? 'spotted by ' + witness.name : 'unseen'})`, {
            subtype: 'trap_raid',
            poacher: this.name,
            poacherId: this.id,
            spotted: Boolean(witness),
            witness: witness ? witness.name : '',
            witnessId: witness ? witness.id : 0,
            pos: [tp.x, tp.y]
          }, world);
        }
        if (witness) {
          if (world.stats) world.stats.thefts = (world.stats.thefts || 0) + 1;
          this.witnessedThefts = (this.witnessedThefts || 0) + 1;
          this.caughtTheftTimer = 180;
          witness.adjustTrust(this.id, -0.45);
          if (trapOwnerId > 0 && trapOwnerId !== witness.id) {
            for (let ri = 0; ri < roster.length; ri++) {
              const rNpc = roster[ri];
              if (rNpc && rNpc.alive && rNpc.id === trapOwnerId) {
                rNpc.adjustTrust(this.id, -0.35);
                break;
              }
            }
          }
          witness.say(`Poacher! Hands off that fish trap, ${this.name}!`, 'danger', true, 'Caught a poacher raiding a fish trap!');
          this.say('Just borrowing a fish for supper!', 'danger', true);
          if (emitLog) {
            emitLog(`POACHING SPOTTED! ${witness.name} caught ${this.name} raiding a fish trap at (${tp.x},${tp.y})!`, 'crime', { pos: [tp.x, tp.y], npcId: this.id, vignetteId: trVigId });
          }
          if (world.reportToWatch) {
            world.reportToWatch(witness, this, 'thief', tp.x, tp.y, roster, emitLog);
          }
          if (world._pillories && world._pillories.length > 0 &&
              !this.isImprisoned && !this.inPillory && !this.pendingPillory && world.initiateGaolArrest) {
            world.initiateGaolArrest(this, 1, 'poaching', witness, roster, emitLog, { shortDetention: true, pilloryTicks: 420, arrestSubtype: 'poaching_arrest' });
          } else if (!witness.hasTrait('pacifist') && !witness.hasTrait('coward') && witness.geniusRole !== 'Sleuth' &&
              witness.hp >= 45 && witness.combatTargetId <= 0) {
            witness.combatTargetId = this.id;
            witness.combatTimer = 24;
            witness.isNonLethalBrawl = true;
            if (world.stats) world.stats.skirmishes = (world.stats.skirmishes || 0) + 1;
          }
        } else if (trVigId > 0 && emitLog) {
          emitLog(`TRAP RAIDED! ${this.name} raided a fish trap at (${tp.x},${tp.y})!`, 'crime', { pos: [tp.x, tp.y], npcId: this.id, vignetteId: trVigId });
        }
        this._specialCd = 260;
        this.action = 'Poaching catch from fish trap';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
    }
    const rack = this.findNearestReachableStorage(world, 20, (tile, sx, sy) => {
      if (tile.type !== T.DRYING_RACK || !tile.storage) return false;
      if (tile.storage.ownerId === this.id) return false;
      return (tile.storage.rations + tile.storage.berries) > 0 && this.countWitnessesNear(roster, sx, sy, 0, 4) === 0;
    });
    if (rack) {
      const d = Math.abs(rack.x - this.x) + Math.abs(rack.y - this.y);
      if (d <= 1) {
        const st = world.grid[rack.y][rack.x].storage;
        if (st.rations > 0) { st.rations--; this.inventory.rations++; }
        else if (st.berries > 0) { st.berries--; this.inventory.berries++; }
        this._specialCd = 260;
        this.action = 'Skimming snack off outer rack';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, rack.x, rack.y)) {
        this._activeIntentTag = 'sneak_poach';
        this.action = 'Ambling toward outer racks';
        return true;
      }
    }
    return false;
  },

  // --- v1.1.9: STONE GAOL CUSTODY, REHABILITATION & OFF-MAP EXILE INCURSIONS ---

  findGaolBarsStandSpot(world) {
    if (!world || !world.gaol) return null;
    const gaol = world.gaol;
    const anchors = [
      [gaol.barX, gaol.barY],
      [gaol.doorX, gaol.doorY]
    ];
    let best = null;
    let bestD = 999;
    for (let a = 0; a < anchors.length; a++) {
      const ax = anchors[a][0];
      const ay = anchors[a][1];
      if (!world.inBounds(ax, ay)) continue;
      for (let k = 0; k < 4; k++) {
        const nx = ax + DIRS_4[k][0];
        const ny = ay + DIRS_4[k][1];
        if (!world.inBounds(nx, ny)) continue;
        const nt = world.grid[ny][nx];
        if (nt.isIndoors || nt.type.isDoor || !this.isPassableForPath(nt)) continue;
        const d = Math.abs(nx - this.x) + Math.abs(ny - this.y);
        if (d < bestD) {
          bestD = d;
          best = { x: nx, y: ny };
        }
      }
    }
    return best;
  },

  // v3.4.3: Pick a valid walkable interior cell floor tile, strictly excluding barPos & wall/bar tiles
  findWalkableGaolCellTile(world, gaol, npcs, nearBar = false) {
    if (!world || !gaol) return null;
    const T = Sim.CONFIG.TILES;
    const isOk = (tx, ty) => {
      if (!world.inBounds(tx, ty)) return false;
      if (tx === gaol.barX && ty === gaol.barY) return false;
      const nt = world.grid[ty][tx];
      if (!nt || !nt.isIndoors || nt.roomId !== gaol.roomId) return false;
      if (nt.type.isDoor || nt.type === T.IRON_BAR_WALL || Sim.isWallTile(nt.type)) return false;
      if (!world.isTileWalkable(nt) || !this.isPassableForPath(nt)) return false;
      if (npcs && this.isTileOccupiedByOther && this.isTileOccupiedByOther(npcs, tx, ty, false)) return false;
      return true;
    };
    if (nearBar && world.inBounds(gaol.barX, gaol.barY)) {
      let bestX = -1, bestY = -1, bestD = 999999;
      for (let i = 0; i < 4; i++) {
        const nx = gaol.barX + DIRS_4[i][0];
        const ny = gaol.barY + DIRS_4[i][1];
        if (!isOk(nx, ny)) continue;
        const d = Math.abs(nx - this.x) + Math.abs(ny - this.y);
        if (d < bestD) { bestD = d; bestX = nx; bestY = ny; }
      }
      if (bestX >= 0) return { x: bestX, y: bestY };
    }
    const startDir = Math.floor(Math.random() * 4);
    for (let k = 0; k < 4; k++) {
      const d = DIRS_4[(startDir + k) & 3];
      const nx = this.x + d[0];
      const ny = this.y + d[1];
      if (!isOk(nx, ny)) continue;
      if (this.canStepBetween && !this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      return { x: nx, y: ny };
    }
    return null;
  },

  stepImprisonedInmate(world, npcs, log) {
    const T = Sim.CONFIG.TILES;
    this._canTraverseCellDoor = false;
    this.combatTargetId = 0;
    this.fleeTarget = null;
    this.journeyLock = null;

    // 1. Eat delivered ration / cultivated meal / berries when hungry
    if (this.hunger < 74 && Sim.NPCHelpers.countEdibleFood(this.inventory) > 0) {
      this.isSleeping = false;
      if ((this.inventory.smokedMeat || 0) > 0) {
        this.inventory.smokedMeat = Math.max(0, this.inventory.smokedMeat - 1);
        this.hunger = Math.min(100, this.hunger + 56);
      } else if ((this.inventory.smokedFish || 0) > 0) {
        this.inventory.smokedFish = Math.max(0, this.inventory.smokedFish - 1);
        this.hunger = Math.min(100, this.hunger + 52);
      } else if ((this.inventory.grain || 0) > 0) {
        this.inventory.grain = Math.max(0, this.inventory.grain - 1);
        this.hunger = Math.min(100, this.hunger + 48);
      } else if ((this.inventory.rations || 0) > 0) {
        this.inventory.rations = Math.max(0, this.inventory.rations - 1);
        this.hunger = Math.min(100, this.hunger + 44);
      } else if ((this.inventory.berries || 0) > 0) {
        this.inventory.berries = Math.max(0, this.inventory.berries - 1);
        this.hunger = Math.min(100, this.hunger + 35);
      } else {
        return false;
      }
      this.action = 'Eating prisoner ration';
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    // 1b. v1.3.3 Emergency Gaol Ration Floor: never let a jailed convict starve to death if no ration arrived
    if (this.hunger < 12 && Sim.NPCHelpers.countEdibleFood(this.inventory) === 0) {
      this.isSleeping = false;
      this.hunger = 32;
      if (this.adjustPsyche) this.adjustPsyche(-3);
      this.action = 'Eating meager prison crust';
      this._didStationaryWork = true;
      if (this.thoughtCooldown <= 0) {
        this.say('Stale prison crust... barely keeps me standing.', 'thought', false, 'Ate emergency prison crust.');
      }
      this.moveCooldown = 4;
      return true;
    }

    const gaol = world.gaol;
    if (!gaol) {
      this.action = 'Pacing in Town Jail';
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    // Safety tether: if terrain edits ever nudged an inmate outside the cell, return them inside immediately
    const cur = world.grid[this.y] && world.grid[this.y][this.x];
    if (!cur || !cur.isIndoors || cur.roomId !== gaol.roomId) {
      if (world.inBounds(gaol.cellX, gaol.cellY)) {
        this.x = gaol.cellX;
        this.y = gaol.cellY;
        this.rx = gaol.cellX;
        this.ry = gaol.cellY;
      }
    }

    // 2. Sleep on prisoner straw pallet at night
    if (this.isSleepHour(world) && this.hunger >= 28) {
      if (world.inBounds(gaol.bedX, gaol.bedY) &&
          (this.x === gaol.bedX && this.y === gaol.bedY || !this.isTileOccupiedByOther(npcs, gaol.bedX, gaol.bedY, false))) {
        if (this.x !== gaol.bedX || this.y !== gaol.bedY) {
          if (this.moveToward(world, gaol.bedX, gaol.bedY)) {
            this.action = 'Retiring to jail bunk';
            return true;
          }
        }
        this.isSleeping = true;
        this.action = 'Sleeping in jail cell';
        this._didStationaryWork = true;
        this.moveCooldown = 7;
        return true;
      }
      this.isSleeping = true;
      this.action = 'Sleeping in jail cell';
      this._didStationaryWork = true;
      this.moveCooldown = 7;
      return true;
    }

    this.isSleeping = false;

    // 3. Daytime cell routine: pace inside cell & peer out through IRON_BAR_WALL window (never target barPos!)
    if (world.inBounds(gaol.barX, gaol.barY) && Math.random() < 0.48) {
      const bd = Math.abs(this.x - gaol.barX) + Math.abs(this.y - gaol.barY);
      if (bd === 1 && !(this.x === gaol.barX && this.y === gaol.barY)) {
        this.action = 'Peering through jail bars';
        this._didStationaryWork = true;
        if (this.thoughtCooldown <= 0 && Math.random() < 0.14) {
          if ((this.jailRehabBonus || 0) >= 0.14) {
            this.say('Okay, maybe I went too far. Time to mend my ways.', 'thought', false);
          } else if (this.hunger < 30) {
            this.say(Sim.pickBark(CRIME_BARKS_JAIL_HUNGRY, this, world, 7), 'danger', false);
          } else {
            this.say(Sim.pickBark(CRIME_BARKS_JAIL_WAIT, this, world, 11), 'thought', false);
          }
        }
        this.moveCooldown = 5;
        return true;
      }
      const barStand = this.findWalkableGaolCellTile(world, gaol, npcs, true);
      if (barStand && this.moveToward(world, barStand.x, barStand.y)) {
        this.action = 'Pacing in Town Jail';
        this.moveCooldown = 4;
        return true;
      }
    }

    // Step to an adjacent walkable interior cell tile (strictly excluding barPos, walls & bars)
    const paceTile = this.findWalkableGaolCellTile(world, gaol, npcs, false);
    if (paceTile) {
      this.commitFootstep(world, paceTile.x, paceTile.y, 4);
      this.action = 'Pacing in Town Jail';
      return true;
    }

    this.action = 'Pacing in Town Jail';
    this._didStationaryWork = true;
    this.moveCooldown = 5;
    return true;
  },

  tryDeliverPrisonerRation(world, npcs, log = null) {
    if (!world || !world.gaol || world.gaolEstateId <= 0) return false;
    if (this.isExiled || this.isImprisoned || this.isCondemned || this.getStage() === 'Child') return false;
    if (this._errandDomain !== 'gaol_custody' && this.onCd(Sim.CD.GAOL_SCAN, world.tickCount)) return false;
    const isCustodian = (this.calling === 'Watchman' && !(this.geniusRole === 'Sleuth' && this.hasOtherLivingWatchman && this.hasOtherLivingWatchman(world, npcs))) ||
                        this.hasTrait('caretaker') || this.calling === 'Healer';
    if (!isCustodian) return false;

    const inmates = world.getActiveInmates(npcs);
    if (inmates.length === 0) return false;

    let hungryInmate = null;
    for (let i = 0; i < inmates.length; i++) {
      const inm = inmates[i];
      const inmFood = Sim.NPCHelpers.countEdibleFood(inm.inventory);
      if (inmFood > 0 || (inm.jailLastFedDay >= world.day && inm.hunger >= 62)) continue;
      if (inm._rationDeliveryClaimedBy > 0 && inm._rationDeliveryClaimedBy !== this.id &&
          world.tickCount < (inm._rationDeliveryClaimUntil || 0)) {
        const claimer = npcs[inm._rationDeliveryClaimedBy - 1];
        if (claimer && claimer.alive && !claimer.isOffMapOrOut(world) && !claimer.isImprisoned &&
            (claimer._errandDomain === 'gaol_custody' || claimer.action === 'Delivering prisoner ration')) {
          continue;
        }
        inm._rationDeliveryClaimedBy = 0;
        inm._rationDeliveryClaimUntil = 0;
      }
      if (inm._rationDeliveryClaimedBy === this.id) {
        hungryInmate = inm;
        break;
      }
      if (!hungryInmate) hungryInmate = inm;
    }
    if (!hungryInmate) return false;

    const releaseClaim = () => {
      if (hungryInmate._rationDeliveryClaimedBy === this.id) {
        hungryInmate._rationDeliveryClaimedBy = 0;
        hungryInmate._rationDeliveryClaimUntil = 0;
      }
      if (this._gaolRationTargetId === hungryInmate.id) {
        this._gaolRationTargetId = 0;
      }
    };
    const lockClaim = () => {
      hungryInmate._rationDeliveryClaimedBy = this.id;
      hungryInmate._rationDeliveryClaimUntil = world.tickCount + 240;
      this._gaolRationTargetId = hungryInmate.id;
    };

    const myFood = Sim.NPCHelpers.countEdibleFood(this.inventory);
    const canSpare = myFood >= 2 || (myFood === 1 && this.hunger >= 55);
    if (!canSpare) {
      if (this.freeCarrySpace() > 0 && this.withdrawFoodFromStorage(world)) {
        lockClaim();
        this.commitWorkErrand(world, 'gaol_custody', 75);
        if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'gaol_ration', 45);
        this.action = 'Delivering prisoner ration';
        return true;
      }
      if (this.freeCarrySpace() > 0 && world.season !== 'Winter' &&
          this.seekAndHarvest(world, Sim.CONFIG.TILES.BERRY_BUSH, 'Delivering prisoner ration', log, false, 18)) {
        lockClaim();
        this.commitWorkErrand(world, 'gaol_custody', 75);
        if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'gaol_ration', 45);
        return true;
      }
      releaseClaim();
      this.clearWorkErrand('gaol_custody');
      if (this.clearTaskCommit) this.clearTaskCommit('gaol_ration');
      this.setCd(Sim.CD.GAOL_SCAN, world.tickCount + 75);
      return false;
    }

    const gaol = world.gaol;
    const atBars = (world.inBounds(gaol.barX, gaol.barY) && (Math.abs(this.x - gaol.barX) + Math.abs(this.y - gaol.barY) <= 1)) ||
                   (world.inBounds(gaol.doorX, gaol.doorY) && (Math.abs(this.x - gaol.doorX) + Math.abs(this.y - gaol.doorY) <= 1));
    if (atBars) {
      if ((this.inventory.rations || 0) > 0) {
        this.inventory.rations = Math.max(0, this.inventory.rations - 1);
        if (hungryInmate.freeCarrySpace() > 0) hungryInmate.inventory.rations++;
        else hungryInmate.hunger = Math.min(100, hungryInmate.hunger + 44);
      } else if ((this.inventory.berries || 0) > 0) {
        this.inventory.berries = Math.max(0, this.inventory.berries - 1);
        if (hungryInmate.freeCarrySpace() > 0) hungryInmate.inventory.berries++;
        else hungryInmate.hunger = Math.min(100, hungryInmate.hunger + 35);
      } else if ((this.inventory.grain || 0) > 0) {
        this.inventory.grain = Math.max(0, this.inventory.grain - 1);
        if (hungryInmate.freeCarrySpace() > 0) hungryInmate.inventory.grain = (hungryInmate.inventory.grain || 0) + 1;
        else hungryInmate.hunger = Math.min(100, hungryInmate.hunger + 48);
      } else if ((this.inventory.smokedMeat || 0) > 0) {
        this.inventory.smokedMeat = Math.max(0, this.inventory.smokedMeat - 1);
        if (hungryInmate.freeCarrySpace() > 0) hungryInmate.inventory.smokedMeat = (hungryInmate.inventory.smokedMeat || 0) + 1;
        else hungryInmate.hunger = Math.min(100, hungryInmate.hunger + 56);
      } else if ((this.inventory.smokedFish || 0) > 0) {
        this.inventory.smokedFish = Math.max(0, this.inventory.smokedFish - 1);
        if (hungryInmate.freeCarrySpace() > 0) hungryInmate.inventory.smokedFish = (hungryInmate.inventory.smokedFish || 0) + 1;
        else hungryInmate.hunger = Math.min(100, hungryInmate.hunger + 52);
      } else {
        releaseClaim();
        this.clearWorkErrand('gaol_custody');
        return false;
      }

      hungryInmate.jailLastFedDay = world.day;
      hungryInmate.jailRehabBonus = Math.min(0.38, (hungryInmate.jailRehabBonus || 0) + 0.06);
      hungryInmate.adjustTrust(this.id, 0.14);
      releaseClaim();
      this.clearWorkErrand('gaol_custody');
      if (this.clearTaskCommit) this.clearTaskCommit('gaol_ration');
      this.action = 'Delivering prisoner ration';
      this._didStationaryWork = true;
      this.say(`Daily ration through the bars, ${hungryInmate.name}.`, 'social', false, 'Delivered a prisoner ration.');
      hungryInmate.say('Grateful for the ration.', 'social', false);
      this.startConvoLink(hungryInmate, 32, 'social');
      this.moveCooldown = 4;
      return true;
    }

    const stand = this.findGaolBarsStandSpot(world);
    if (stand && this.moveToward(world, stand.x, stand.y)) {
      lockClaim();
      this.commitWorkErrand(world, 'gaol_custody', 75);
      if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'gaol_ration', 45);
      this.action = 'Delivering prisoner ration';
      return true;
    }
    releaseClaim();
    this.clearWorkErrand('gaol_custody');
    if (this.clearTaskCommit) this.clearTaskCommit('gaol_ration');
    this.setCd(Sim.CD.GAOL_SCAN, world.tickCount + 75);
    return false;
  },

  tryCounselPrisoner(world, npcs, log = null) {
    if (!world || !world.gaol || world.gaolEstateId <= 0) return false;
    if (this.isExiled || this.isImprisoned || this.isCondemned || this.getStage() === 'Child') return false;
    const isCounselor = this.calling === 'Hearth Priest' || this.hasTrait('peacemaker') || this.hasTrait('caretaker');
    const holdingCounsel = this._errandDomain === 'gaol_counsel' && world.tickCount < (this._errandUntil || 0);
    const minHunger = holdingCounsel ? 34 : 58;
    const minWarmth = holdingCounsel ? 32 : 50;
    if (!isCounselor || this.hunger < minHunger || this.warmth < minWarmth) {
      if (holdingCounsel) this.clearWorkErrand('gaol_counsel');
      return false;
    }

    const inmates = world.getActiveInmates(npcs);
    if (inmates.length === 0) {
      this.clearWorkErrand('gaol_counsel');
      return false;
    }

    let targetInmate = null;
    for (let i = 0; i < inmates.length; i++) {
      const inm = inmates[i];
      if ((world.tickCount - (inm._lastCounseledTick || -9999)) >= 180) {
        targetInmate = inm;
        break;
      }
    }
    if (!targetInmate) {
      this.clearWorkErrand('gaol_counsel');
      return false;
    }

    const gaol = world.gaol;
    const curTile = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const isExteriorHere = Boolean(curTile && !curTile.isIndoors && !curTile.type.isDoor);
    const atBars = isExteriorHere && (
      (world.inBounds(gaol.barX, gaol.barY) && Math.max(Math.abs(this.x - gaol.barX), Math.abs(this.y - gaol.barY)) <= 1) ||
      (world.inBounds(gaol.doorX, gaol.doorY) && (Math.abs(this.x - gaol.doorX) + Math.abs(this.y - gaol.doorY) <= 1))
    );
    if (atBars) {
      targetInmate._lastCounseledTick = world.tickCount;
      const bonusStep = this.calling === 'Hearth Priest' ? 0.14 : 0.10;
      targetInmate.jailRehabBonus = Math.min(0.38, (targetInmate.jailRehabBonus || 0) + bonusStep);
      targetInmate.darkUrge = Math.max(0, (targetInmate.darkUrge || 0) - 0.22);
      targetInmate.pyroUrge = Math.max(0, (targetInmate.pyroUrge || 0) - 0.25);
      targetInmate.anxiousTimer = 0;
      targetInmate.griefTimer = Math.max(0, (targetInmate.griefTimer || 0) - 60);
      targetInmate.adjustTrust(this.id, 0.18);
      this.adjustTrust(targetInmate.id, 0.08);
      this.clearWorkErrand('gaol_counsel');
      this.action = 'Counseling prisoner';
      this._didStationaryWork = true;
      this.say(`Reflect and mend your spirit, ${targetInmate.name}—the hearth forgives those who change.`, 'social', true, 'Counseled a prisoner at the jail bars.');
      targetInmate.say('Your counsel steadies my mind...', 'social', true);
      this.startConvoLink(targetInmate, 42, 'social');
      this.moveCooldown = 5;
      return true;
    }

    const stand = this.findGaolBarsStandSpot(world);
    if (stand && this.moveToward(world, stand.x, stand.y)) {
      this.commitWorkErrand(world, 'gaol_counsel', 95, 'counsel', stand.x, stand.y);
      this.action = 'Counseling prisoner';
      return true;
    }
    this.clearWorkErrand('gaol_counsel');
    return false;
  },

  completeGaolSentenceAndRelease(world, npcs, log = null) {
    if (!this.isImprisoned) return false;
    if (this.remandCaseId > 0) {
      const rc = world && world.getCaseById ? world.getCaseById(this.remandCaseId) : null;
      if (rc && !rc.resolved && (rc.ticksOpen || 0) < 1400) {
        this.jailTicksRemaining = 120;
        return false;
      }
      if (rc && rc.remandedSuspectId === this.id) rc.remandedSuspectId = 0;
      this.remandCaseId = 0;
      this.isImprisoned = false;
      this.jailedSinceTick = 0;
      this.jailTicksRemaining = 0;
      this.jailShortDetention = false;
      this.jailReason = '';
      this._canTraverseCellDoor = false;
      if (this.tool === 'none' && this.confiscatedTool && this.confiscatedTool !== 'none') {
        this.tool = this.confiscatedTool;
        this.confiscatedTool = 'none';
      }
      if (world && world.ejectNpcToClearExterior) world.ejectNpcToClearExterior(this, false);
      this.action = 'Released from remand';
      return true;
    }
    const emitLog = (typeof log === 'function') ? log : (world && world.log ? world.log : null);

    // Step prisoner cleanly out past CELL_DOOR onto the exterior stoop
    this.isImprisoned = false;
    this.jailedSinceTick = 0;
    this.jailTicksRemaining = 0;
    this.isSleeping = false;
    this._canTraverseCellDoor = false;
    this.witnessedThefts = 0;
    this.caughtTheftTimer = 0;
    this.bloodiedTimer = 0;
    this.bloodiedCaseId = 0;
    this.bloodiedVictimId = 0;
    this.washedBloodTimer = 0;
    this.washedBloodCaseId = 0;
    this.washedBloodVictimId = 0;
    this.sootHandsTimer = 0;
    this.snuffedLampTimer = 0;

    if (world && world.ejectNpcToClearExterior) {
      world.ejectNpcToClearExterior(this, false);
    } else if (world && world.gaol && world.inBounds(world.gaol.doorX, world.gaol.doorY)) {
      for (let k = 0; k < 4; k++) {
        const nx = world.gaol.doorX + DIRS_4[k][0];
        const ny = world.gaol.doorY + DIRS_4[k][1];
        if (!world.inBounds(nx, ny)) continue;
        const nt = world.grid[ny][nx];
        if (!nt.isIndoors && !nt.type.isDoor && world.isTileWalkable(nt)) {
          this.x = nx;
          this.y = ny;
          this.rx = nx;
          this.ry = ny;
          break;
        }
      }
    }

    const wasStarved = (this.jailStarvedTicks || 0) >= 90 || this.hunger < 18;
    const bonus = this.jailRehabBonus || 0;
    this.jailRehabBonus = 0;
    this.jailStarvedTicks = 0;
    this.jailReason = '';
    if (world) world._estateResCacheTick = -1;

    // Neglected / starved inmate skips rehab and risks awakening Stoic or Paranoid!
    if (wasStarved) {
      let awakened = null;
      if (Math.random() < 0.70) {
        const pick = Math.random() < 0.5 ? 'stoic' : 'paranoid';
        if (this.awakenTraumaTrait(pick, world, 'Left starving behind iron jail bars', { cause: 'gaol_starvation_neglect' })) {
          awakened = pick;
        }
      }
      this.confiscatedTool = 'none';
      this.action = 'Released from Town Jail';
      this.addJournal(world, 'Released from the Town Jail gaunt after being neglected behind bars');
      this.say('Left to starve behind iron bars... I forget nothing.', 'danger', true);
      if (Sim.Logger) {
        Sim.Logger.record('REHAB', `${this.name} released from Town Jail WITHOUT rehab due to starvation neglect${awakened ? ` (awakened ${awakened})` : ''}`, {
          npc: this.name,
          npcId: this.id,
          reformed: false,
          neglected: true,
          awakenedTrait: awakened,
          hunger: +this.hunger.toFixed(1),
          traits: [...this.traits]
        }, world);
      }
      if (emitLog) {
        emitLog(`${this.name} completed their jail sentence gaunt and unrepentant after going hungry behind bars.`, 'life', { pos: [this.x, this.y], npcId: this.id });
      }
      return true;
    }

    // Roll for Rehabilitation: base 45%, boosted up to ~80% by Hearth Priest counseling & staying fed; reduced for Bloodthirsty
    const fedBonus = this.hunger >= 45 ? 0.05 : 0;
    const bloodPenalty = this.hasTrait('bloodthirsty') ? 0.22 : 0;
    const rehabChance = Math.max(0.12, Math.min(0.82, 0.45 + bonus + fedBonus - bloodPenalty));

    const standardRemovable = ['covetous', 'pyromaniac', 'brawler', 'vengeful', 'poacher'];
    const candidates = [];
    for (let i = 0; i < standardRemovable.length; i++) {
      if (this.hasTrait(standardRemovable[i])) candidates.push(standardRemovable[i]);
    }
    if (candidates.length === 0 && this.hasTrait('bloodthirsty') && Math.random() < 0.50) {
      candidates.push('bloodthirsty');
    }

    let reformed = false;
    let lostId = '';
    let lostName = '';
    if (candidates.length > 0 && Math.random() < rehabChance) {
      lostId = candidates[Math.floor(Math.random() * candidates.length)];
      lostName = (Sim.TRAITS && Sim.TRAITS[lostId]) ? Sim.TRAITS[lostId].name : lostId;
      if (this.removeTrait(lostId)) {
        reformed = true;
        if (world && world.stats) {
          world.stats.rehabilitated = (world.stats.rehabilitated || 0) + 1;
        }
      }
    }

    // Return confiscated work tool if reformed or no longer carrying dark traits
    if (this.confiscatedTool && this.confiscatedTool !== 'none') {
      if ((reformed || !this.hasDarkTrait()) && !this.hasTrait('pacifist')) {
        this.tool = this.confiscatedTool;
      }
      this.confiscatedTool = 'none';
    }

    this.action = 'Released from Town Jail';

    if (reformed) {
      if (Sim.Meta) {
        Sim.Meta.discover('milestone_reformed_soul', { world });
        Sim.Meta.incrementStat('reformsCompleted', 1);
      }
      this.addJournal(world, `Completed jail sentence and reformed (lost [${lostName}])`);
      this.say(`Free at last—I am leaving my [${lostName}] ways behind!`, 'eureka', true, 'Reformed after serving a jail sentence!');
      if (Sim.Logger) {
        Sim.Logger.record('REHAB', `${this.name} completed their jail sentence and reformed (lost [${lostName}])!`, {
          npc: this.name,
          npcId: this.id,
          reformed: true,
          lostTrait: lostId,
          lostTraitName: lostName,
          rehabChance: +rehabChance.toFixed(2),
          rehabBonus: +bonus.toFixed(2),
          remainingTraits: [...this.traits]
        }, world);
      }
      if (emitLog) {
        emitLog(
          `${this.name} completed their jail sentence and reformed (lost [${lostName}])!`,
          'life',
          { pos: [this.x, this.y], npcId: this.id }
        );
      }
    } else {
      this.addJournal(world, 'Completed jail sentence and returned to the clan');
      this.say('Out from behind iron bars at last.', 'thought', false);
      if (Sim.Logger) {
        Sim.Logger.record('REHAB', `${this.name} completed their jail sentence (reformed=false, chance=${rehabChance.toFixed(2)})`, {
          npc: this.name,
          npcId: this.id,
          reformed: false,
          rehabChance: +rehabChance.toFixed(2),
          rehabBonus: +bonus.toFixed(2),
          traits: [...this.traits]
        }, world);
      }
      if (emitLog) {
        emitLog(
          `${this.name} completed their sentence in the Town Jail and returned to the village.`,
          'life',
          { pos: [this.x, this.y], npcId: this.id }
        );
      }
    }
    return true;
  },

  findNearestMapEdgeExit(world) {
    const W = world.w;
    const H = world.h;
    const ub = world.unlockedBounds || { minX: 0, maxX: W - 1, minY: 0, maxY: H - 1 };
    const edgeMinX = Math.max(1, (ub.minX | 0) + 1);
    const edgeMaxX = Math.min(W - 2, (ub.maxX | 0) - 1);
    const edgeMinY = Math.max(1, (ub.minY | 0) + 1);
    const edgeMaxY = Math.min(H - 2, (ub.maxY | 0) - 1);
    const isSafe = (tx, ty) => {
      if (tx < edgeMinX || tx > edgeMaxX || ty < edgeMinY || ty > edgeMaxY) return false;
      if (world.isTileFrontierLocked && world.isTileFrontierLocked(tx, ty)) return false;
      if (world.isSafeWalkableBorderTile) return world.isSafeWalkableBorderTile(tx, ty);
      if (!world.inBounds(tx, ty)) return false;
      const t = world.grid[ty][tx];
      return Boolean(t && !t.isIndoors && this.isPassableForPath(t));
    };
    const clampY = Math.max(edgeMinY, Math.min(edgeMaxY, this.y));
    const clampX = Math.max(edgeMinX, Math.min(edgeMaxX, this.x));
    const candidates = [
      [edgeMinX, clampY],
      [edgeMaxX, clampY],
      [clampX, edgeMinY],
      [clampX, edgeMaxY]
    ];
    let best = null;
    let bestD = 9999;
    for (let c = 0; c < candidates.length; c++) {
      const bx = candidates[c][0];
      const by = candidates[c][1];
      for (let off = -12; off <= 12; off++) {
        const tx = (bx === edgeMinX || bx === edgeMaxX) ? bx : Math.max(edgeMinX, Math.min(edgeMaxX, bx + off));
        const ty = (by === edgeMinY || by === edgeMaxY) ? by : Math.max(edgeMinY, Math.min(edgeMaxY, by + off));
        if (!isSafe(tx, ty)) continue;
        const d = Math.abs(tx - this.x) + Math.abs(ty - this.y);
        if (d < bestD) {
          bestD = d;
          best = { x: tx, y: ty };
        }
      }
    }
    if (!best) {
      // Full-perimeter safe fallback inside unlockedBounds so exiles never target water, rock corners, or locked frontier
      const checkEdge = (tx, ty) => {
        if (!isSafe(tx, ty)) return;
        const d = Math.abs(tx - this.x) + Math.abs(ty - this.y);
        if (d < bestD) { bestD = d; best = { x: tx, y: ty }; }
      };
      for (let x = edgeMinX; x <= edgeMaxX; x++) { checkEdge(x, edgeMinY); checkEdge(x, edgeMaxY); }
      for (let y = edgeMinY; y <= edgeMaxY; y++) { checkEdge(edgeMinX, y); checkEdge(edgeMaxX, y); }
    }
    return best || { x: world.spawnAnchorX || ((edgeMinX + edgeMaxX) >> 1), y: world.spawnAnchorY || ((edgeMinY + edgeMaxY) >> 1) };
  },

  checkExileSpottedByVillage(world, npcs, log = null) {
    if (!world || !npcs || !this.isExiled || this.isOffMapOrOut(world)) return false;
    // v1.3.0: Per-exile cooldown (140 ticks) prevents broadcast alert spam
    if ((world.tickCount - (this._lastExileAlertTick || -9999)) < (Sim.CONFIG.EXILE_ALERT_COOLDOWN || 140)) {
      return false;
    }
    // Allow freshly banished convicts a brief walk-out grace window before triggering a returning-exile Town Alert!
    if (this.fleeingToOutlands && !this.exileMission && world.tickCount < (this._banishGraceUntil || 0)) {
      return false;
    }
    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (!w || w === this || w.isOffMapOrOut(world) || w.isExiled || w.isImprisoned || w.isCondemned || w.isSleeping) {
        continue;
      }
      const d = Math.abs(w.x - this.x) + Math.abs(w.y - this.y);
      if (d > 11) continue;
      // Stepping onto a lit streetlamp / porch-lantern tile (lightGrid > 0) exposes the sneaking Exile to full daytime sight!
      const sInfo = this.getCrimeSightRanges(world, this.x, this.y, w);
      const sightRange = w.getStage() === 'Child' ? Math.max(4, sInfo.eyeSight - 1) : sInfo.eyeSight;
      if (d <= sightRange) {
        world.triggerExileSpottedAlert(w, this, npcs, log);
        return true;
      }
    }
    return false;
  },

  stepObsessiveVendettaStalk(world, npcs, log) {
    if (!world || !npcs || this.isOffMapOrOut(world) || !this.hasTrait('vengeful') || !this.vendettaTargetId) return false;
    if (this.hasTrait('pacifist') || this.hasTrait('coward')) return false;
    const target = npcs[this.vendettaTargetId - 1];
    if (!target || !target.alive || target.isOffMapOrOut(world) || target.isImprisoned) return false;
    if (this.murderCooldown <= 0 && this.tryPremeditatedMurder(world, npcs, log)) {
      return true;
    }
    const d = Math.abs(target.x - this.x) + Math.abs(target.y - this.y);
    if (d > 5 && d <= 34) {
      if (this.moveToward(world, target.x, target.y)) {
        this._stalkTargetId = target.id;
        this._stalkTetherUntil = world.tickCount + 24;
        this.action = `Obsessively stalking ${target.name} [Vengeful]`;
        return true;
      }
    }
    return false;
  },

  stepInwardTowardRaidTarget(world, tx, ty) {
    if (!world || !world.inBounds(tx, ty)) return false;
    let bestNx = -1;
    let bestNy = -1;
    let bestScore = -99999;
    const curDist = Math.abs(tx - this.x) + Math.abs(ty - this.y);
    for (let k = 0; k < 8; k++) {
      const nx = this.x + DIRS_8[k][0];
      const ny = this.y + DIRS_8[k][1];
      if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      const nt = world.grid[ny][nx];
      if (nt.isIndoors && (nx !== tx || ny !== ty)) continue;
      const nd = Math.abs(tx - nx) + Math.abs(ty - ny);
      const edgeClear = Math.min(nx, world.w - 1 - nx, ny, world.h - 1 - ny);
      const lightPen = (world.getLightLevelAt && world.getLightLevelAt(nx, ny) > 0) ? 6 : 0;
      const sc = (curDist - nd) * 8 + Math.min(4, edgeClear) * 2 - lightPen;
      if (sc > bestScore) {
        bestScore = sc;
        bestNx = nx;
        bestNy = ny;
      }
    }
    if (bestNx >= 0) {
      this._targetX = tx;
      this._targetY = ty;
      this.commitFootstep(world, bestNx, bestNy, 2);
      return true;
    }
    return false;
  },

  stepOnMapExile(world, npcs, log = null) {
    if (this.isOffMapOrOut(world)) return true;
    // 1. Check if any clan villager spots this Exile (full daytime visibility if caught on a lit lightGrid > 0 tile!)
    this.checkExileSpottedByVillage(world, npcs, log);

    const despTier = this.getOutcastDesperationTier ? this.getOutcastDesperationTier() : 0;
    let nearestGuard = null;
    let nearestGuardD = 999;
    if (npcs) {
      for (let gi = 0; gi < npcs.length; gi++) {
        const go = npcs[gi];
        if (!go || !go.alive || go === this || go.isOffMapOrOut(world) || go.isImprisoned || go.isExiled || go.isCondemned) continue;
        if (go.calling !== 'Watchman') continue;
        const gd = Math.abs(go.x - this.x) + Math.abs(go.y - this.y);
        if (gd < nearestGuardD) {
          nearestGuardD = gd;
          nearestGuard = go;
        }
      }
    }

    // v2.9.4: Track stationary stall ticks so spotted/raiding exiles never deadlock against village alerts
    if (this.x === this._exileStallX && this.y === this._exileStallY) {
      this._exileStallTicks = (this._exileStallTicks || 0) + 1;
    } else {
      this._exileStallX = this.x;
      this._exileStallY = this.y;
      this._exileStallTicks = 0;
    }
    const isDawnOrDay = world.hour >= 4.2 && world.hour < 19.5;
    const isStalledOut = (this._exileStallTicks || 0) >= 140;
    if (isDawnOrDay || isStalledOut) {
      this.exileMission = null;
      this.combatTargetId = 0;
      this._lethalFightTargetId = 0;
      this.fleeingToOutlands = true;
      if ((this._exileStallTicks || 0) >= 180) {
        this._exileStallTicks = 0;
        world.enterOutlands(this, log);
        return true;
      }
    }

    // 2. Desperate Tier-2 outcasts disable border-flee and brawl intercepting Guards (unless dawn/stall forced abort)!
    if (!isDawnOrDay && !isStalledOut && despTier >= 2 && nearestGuard && nearestGuardD <= 7) {
      this.fleeingToOutlands = false;
      this.combatTargetId = nearestGuard.id;
      this.combatTimer = Math.max(this.combatTimer || 0, 36);
      this.isNonLethalBrawl = true;
      this.action = 'Nothing left to lose—brawling Guard!';
      return this.stepCombat(world, npcs, log);
    }

    // If engaged in melee at <= 1 tile and unable to break free, fight for life!
    if (!isDawnOrDay && !isStalledOut && this.combatTargetId > 0) {
      const foe = npcs[this.combatTargetId - 1];
      if (foe && !foe.isOffMapOrOut(world) && !foe.isImprisoned && (Math.abs(foe.x - this.x) + Math.abs(foe.y - this.y) <= 1)) {
        if (despTier >= 2 || !this.fleeingToOutlands || Math.random() < 0.45) {
          return this.stepCombat(world, npcs, log);
        }
      }
    }

    const m = this.exileMission;
    const guardClose = Boolean(nearestGuard && nearestGuardD <= 7);
    const alertChasingMe = (world.exileAlertTimer > 0 && world.exileAlertTargetId === this.id) &&
      (despTier === 0 || (despTier === 1 && guardClose));
    const inEntryGrace = Boolean(
      m && !isDawnOrDay && !isStalledOut && !alertChasingMe &&
      (world.tickCount - (m.startTick || 0)) < 24
    );
    const inRaidGrace = Boolean(
      m && !m.completed && !isDawnOrDay && !isStalledOut && !alertChasingMe &&
      (world.tickCount < (this._raidGraceUntil || 0) || inEntryGrace)
    );
    if (!isDawnOrDay && !isStalledOut && despTier >= 2 && ((m && !m.completed) || guardClose)) {
      this.fleeingToOutlands = false;
    } else if (despTier === 1 && guardClose) {
      this.fleeingToOutlands = true;
    } else if (inRaidGrace && !alertChasingMe) {
      this.fleeingToOutlands = false;
    }
    const shouldLeaveMap = isDawnOrDay || isStalledOut || (despTier >= 2
      ? (!m || (Boolean(m.completed) && !inEntryGrace && !guardClose))
      : (!m || (despTier === 1 && guardClose) || (!inRaidGrace && this.fleeingToOutlands) || (Boolean(m.completed) && !inEntryGrace)));

    // 3. Flee / Retreat across the nearest unlocked valley edge into world.outlands (zero perimeter rubber-banding!)
    if (shouldLeaveMap) {
      this.fleeingToOutlands = true;
      this.squatEstateId = 0;
      this.isSleeping = false;
      this.combatTargetId = 0;
      this._lethalFightTargetId = 0;
      if (this.evaluateEscapeWatchdog && this.evaluateEscapeWatchdog(world, log)) {
        return true;
      }

      const inBorderSpawnGrace = world.tickCount < (this._exileBorderGraceUntil || 0);
      const ub = world.unlockedBounds || { minX: 0, maxX: world.w - 1, minY: 0, maxY: world.h - 1 };
      const atUnlockedEdge = (
        this.x <= (ub.minX | 0) + 1 ||
        this.x >= (ub.maxX | 0) - 2 ||
        this.y <= (ub.minY | 0) + 1 ||
        this.y >= (ub.maxY | 0) - 2
      );
      if (!inBorderSpawnGrace && !inRaidGrace && !inEntryGrace && atUnlockedEdge) {
        this._exileStallTicks = 0;
        world.enterOutlands(this, log);
        return true;
      }

      if (world.inBounds(this.x, this.y) && (world.grid[this.y][this.x].isIndoors || world.grid[this.y][this.x].type.isDoor)) {
        this._indoorDwellUntil = 0;
        this._activeIntentTag = 'exile_retreat';
        if (this.stepExitIndoorsFirst(world, 'Retreating to Outlands')) return true;
      }

      const exitSpot = this.findNearestMapEdgeExit(world);
      if (this.moveToward(world, exitSpot.x, exitSpot.y)) {
        this._activeIntentTag = 'exile_retreat';
        this.action = 'Retreating to Outlands';
        return true;
      }

      // Greedy step toward closest unlocked border if A* radius exceeded from center of map
      let bestNx = -1;
      let bestNy = -1;
      let bestEdgeDist = 999;
      for (let k = 0; k < 8; k++) {
        const nx = this.x + DIRS_8[k][0];
        const ny = this.y + DIRS_8[k][1];
        if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
        if (world.grid[ny][nx].isIndoors) continue;
        const edgeD = Math.min(nx - (ub.minX | 0), (ub.maxX | 0) - nx, ny - (ub.minY | 0), (ub.maxY | 0) - ny);
        if (edgeD < bestEdgeDist) {
          bestEdgeDist = edgeD;
          bestNx = nx;
          bestNy = ny;
        }
      }
      if (bestNx >= 0) {
        this.commitFootstep(world, bestNx, bestNy, 2);
        this._activeIntentTag = 'exile_retreat';
        this.action = 'Retreating to Outlands';
        return true;
      }
      // Emergency safeguard if completely boxed in at border (never bounce during spawn grace window)
      if (!inBorderSpawnGrace && (isStalledOut || (m && world.tickCount - (m.startTick || 0) > 260))) {
        this._exileStallTicks = 0;
        world.enterOutlands(this, log);
      }
      return true;
    }

    // 4. Active Nocturnal Sneak-In Raid ('pilfer' | 'squat' | 'ambush') preferring dark unlit tiles (lightGrid === 0)
    if (m.type === 'pilfer') {
      if (!world.inBounds(m.targetX, m.targetY)) {
        m.completed = true;
        this.fleeingToOutlands = true;
        return true;
      }
      const stTile = world.grid[m.targetY][m.targetX];
      const ft = stTile && stTile.fishTrap;
      const st = stTile && stTile.storage;
      if (ft) {
        if ((ft.rawFish || 0) <= 0) {
          m.completed = true;
          this.fleeingToOutlands = true;
          return true;
        }
        const dTrap = Math.abs(m.targetX - this.x) + Math.abs(m.targetY - this.y);
        if (dTrap <= 1) {
          const tookFish = Math.min(2, ft.rawFish || 0);
          ft.rawFish -= tookFish;
          if (this.freeCarrySpace() > 0) this.inventory.rawFish = (this.inventory.rawFish || 0) + Math.min(this.freeCarrySpace(), tookFish);
          world.stats.thefts++;
          world.stats.fishTrapRaids = (world.stats.fishTrapRaids || 0) + 1;
          if (world.recordStoryEvent) world.recordStoryEvent(3, m.targetX, m.targetY, this.id);
          m.completed = true;
          this.fleeingToOutlands = true;
          this.action = 'Raided fish trap—fleeing to Outlands!';
          this._didStationaryWork = true;
          let trapVigId = 0;
          if (Sim.DVR && Sim.DVR.recordVignette) {
            const trv = Sim.DVR.recordVignette(world, {
              category: 'theft',
              subtype: 'trap_raid',
              subMode: 'trap_raid',
              badgeText: 'THEFT',
              targetProp: 'fish_trap',
              headline: `Trap Raid: ${this.name}`,
              x: m.targetX,
              y: m.targetY,
              actor: this,
              weaponUsed: 'stolen_loot',
              stolenItems: `${tookFish} fish`
            });
            if (trv) trapVigId = trv.id;
          }
          if (typeof log === 'function') {
            log(`OUTLANDS RAID! Banished ${this.name} (Outcast) raided ${tookFish} fish from a Wicker Fish Trap at (${m.targetX},${m.targetY})!`, 'crime', { pos: [m.targetX, m.targetY], npcId: this.id, vignetteId: trapVigId });
          }
          this.alertWitnessesAndDefenders(world, npcs, ft.ownerId || 0, m.targetX, m.targetY, true, log, trapVigId);
          this.moveCooldown = 2;
          return true;
        }
        if (this.moveAdjacentTo(world, m.targetX, m.targetY) ||
            (inRaidGrace && this.stepInwardTowardRaidTarget(world, m.targetX, m.targetY))) {
          this._activeIntentTag = 'sneak_pilfer';
          this.action = 'Sneaking toward shoreline fish trap';
          return true;
        }
        m.completed = true;
        this.fleeingToOutlands = true;
        return true;
      }
      if (!st || Sim.NPCHelpers.countEdibleFood(st) <= 0) {
        m.completed = true;
        this.fleeingToOutlands = true;
        return true;
      }
      const d = Math.abs(m.targetX - this.x) + Math.abs(m.targetY - this.y);
      if (d <= 4 && this.trySnuffLampBeforeCrime(world, npcs, m.targetX, m.targetY, 0)) {
        return true;
      }
      if (d <= 1) {
        let took = 0;
        while (took < 2 && Sim.NPCHelpers.countEdibleFood(st) > 0) {
          if ((st.smokedMeat || 0) > 0) {
            st.smokedMeat--;
            if (this.freeCarrySpace() > 0) this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1;
            else this.hunger = Math.min(100, this.hunger + 56);
          } else if ((st.smokedFish || 0) > 0) {
            st.smokedFish--;
            if (this.freeCarrySpace() > 0) this.inventory.smokedFish = (this.inventory.smokedFish || 0) + 1;
            else this.hunger = Math.min(100, this.hunger + 52);
          } else if ((st.grain || 0) > 0) {
            st.grain--;
            if (this.freeCarrySpace() > 0) this.inventory.grain = (this.inventory.grain || 0) + 1;
            else this.hunger = Math.min(100, this.hunger + 48);
          } else if (st.rations > 0) {
            st.rations--;
            if (this.freeCarrySpace() > 0) this.inventory.rations++;
            else this.hunger = Math.min(100, this.hunger + 40);
          } else if (st.berries > 0) {
            st.berries--;
            if (this.freeCarrySpace() > 0) this.inventory.berries++;
            else this.hunger = Math.min(100, this.hunger + 32);
          }
          took++;
        }
        world.stats.thefts++;
        if (world.recordStoryEvent) world.recordStoryEvent(3, m.targetX, m.targetY, this.id);
        m.completed = true;
        this.fleeingToOutlands = true;
        this.action = 'Pilfered larder—fleeing to Outlands!';
        this._didStationaryWork = true;
        if (Sim.Logger) {
          Sim.Logger.record('CRIME', `Outcast ${this.name} snuck in from Outlands and pilfered ${took} food at (${m.targetX},${m.targetY})`, {
            type: 'theft',
            subtype: 'outlands_exile_raid',
            actor: this.name,
            actorId: this.id,
            itemsTaken: took,
            pos: [m.targetX, m.targetY]
          }, world);
        }
        let outVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const ov = Sim.DVR.recordVignette(world, {
            category: 'theft',
            subtype: 'larder_theft',
            subMode: 'stealth',
            badgeText: 'THEFT',
            targetProp: 'chest',
            headline: `Outlands Raid: ${this.name}`,
            x: m.targetX,
            y: m.targetY,
            actor: this,
            weaponUsed: 'stolen_loot',
            stolenItems: `${took} stores`
          });
          if (ov) outVigId = ov.id;
        }
        if (typeof log === 'function') {
          log(`OUTLANDS RAID! Banished ${this.name} (Outcast) snuck in under cover of darkness and pilfered ${took} stores at (${m.targetX},${m.targetY})!`, 'crime', { pos: [m.targetX, m.targetY], npcId: this.id, vignetteId: outVigId });
        }
        this.alertWitnessesAndDefenders(world, npcs, st.ownerId || 0, m.targetX, m.targetY, true, log, outVigId);
        this.moveCooldown = 2;
        return true;
      }
      if (this.moveAdjacentTo(world, m.targetX, m.targetY) ||
          (inRaidGrace && this.stepInwardTowardRaidTarget(world, m.targetX, m.targetY))) {
        this._activeIntentTag = 'sneak_pilfer';
        this.action = 'Sneaking toward unlit pantry';
        return true;
      }
      m.completed = true;
      this.fleeingToOutlands = true;
      return true;
    }

    if (m.type === 'squat') {
      const est = world.getEstateById ? world.getEstateById(m.estateId) : null;
      const res = (est && world.getEstateResidentsInfo) ? world.getEstateResidentsInfo(est.id, npcs) : null;
      if (!est || Sim.isCivicEstate(est) || !res || !res.isAbandoned) {
        m.completed = true;
        this.fleeingToOutlands = true;
        return true;
      }
      this.squatEstateId = est.id; // Keep homeRoomId === 0 so exterior Porch Lanterns stay DARK!
      if (this.x === m.targetX && this.y === m.targetY) {
        this.isSleeping = true;
        this.warmth = Math.min(100, this.warmth + 0.65);
        this.action = 'Squatting in dark abandoned estate';
        this._didStationaryWork = true;
        this.moveCooldown = 5;
        return true;
      }
      if (this.moveToward(world, m.targetX, m.targetY) ||
          (inRaidGrace && this.stepInwardTowardRaidTarget(world, m.targetX, m.targetY))) {
        this.action = 'Sneaking into abandoned estate';
        return true;
      }
      m.completed = true;
      this.fleeingToOutlands = true;
      return true;
    }

    if (m.type === 'ambush') {
      let victim = m.targetId > 0 ? npcs[m.targetId - 1] : null;
      const victimInvalid = !victim || victim.isOffMapOrOut(world) || victim.isImprisoned ||
          !world.inBounds(victim.x, victim.y) || world.grid[victim.y][victim.x].isIndoors;
      if (victimInvalid) {
        // 1. Retarget another exposed outdoor non-child villager if one exists
        let alt = null;
        let bestPri = -999;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === this || o.isOffMapOrOut(world) || o.isExiled || o.isImprisoned || o.getStage() === 'Child') continue;
          if (!world.inBounds(o.x, o.y) || world.grid[o.y][o.x].isIndoors || o.isSleeping) continue;
          const tr = this.getTrust ? this.getTrust(o.id) : 0;
          const pri = (this.vendettaTargetId === o.id ? 100 : 0) + (o.geniusRole ? 20 : 0) - tr * 15 - (Math.abs(o.x - this.x) + Math.abs(o.y - this.y)) * 0.2;
          if (pri > bestPri) {
            bestPri = pri;
            alt = o;
          }
        }
        if (alt) {
          victim = alt;
          m.targetId = alt.id;
          m.targetX = alt.x;
          m.targetY = alt.y;
          m.completed = false;
        } else {
          // 2. Fall back to nocturnal 'pilfer' against the best unlit storage with edible food
          const stores = world._storageTiles || [];
          let bestSx = -1;
          let bestSy = -1;
          let bestScore = -9999;
          for (let si = 0; si < stores.length; si++) {
            const sx = stores[si].x;
            const sy = stores[si].y;
            if (!world.inBounds(sx, sy) || sx < 2 || sy < 2 || sx >= world.w - 2 || sy >= world.h - 2) continue;
            const stTile = world.grid[sy][sx];
            if (!stTile || stTile.onFire || !stTile.type.isStorage || !stTile.storage) continue;
            const food = Sim.NPCHelpers.countEdibleFood(stTile.storage);
            if (food <= 0) continue;
            const light = world.getLightLevelAt ? world.getLightLevelAt(sx, sy) : 0;
            const dist = Math.abs(sx - this.x) + Math.abs(sy - this.y);
            const score = (light === 0 ? 45 : -25) + Math.min(20, food * 3) - dist * 0.4;
            if (score > bestScore) {
              bestScore = score;
              bestSx = sx;
              bestSy = sy;
            }
          }
          if (bestSx >= 0) {
            m.type = 'pilfer';
            m.targetId = 0;
            m.targetX = bestSx;
            m.targetY = bestSy;
            m.completed = false;
            this.fleeingToOutlands = false;
            if (this.moveAdjacentTo(world, bestSx, bestSy) ||
                (inRaidGrace && this.stepInwardTowardRaidTarget(world, bestSx, bestSy))) {
              this._activeIntentTag = 'sneak_pilfer';
              this.action = 'Sneaking toward unlit pantry';
              return true;
            }
            return true;
          }
          // 3. No outdoor target & no food storage: prowl inward during nocturnal window before leaving
          if ((world.tickCount - (m.startTick || 0)) < 120 && !isDawnOrDay) {
            const px = world.inBounds(m.targetX, m.targetY) ? m.targetX : (world.w >> 1);
            const py = world.inBounds(m.targetX, m.targetY) ? m.targetY : (world.h >> 1);
            if (Math.abs(px - this.x) + Math.abs(py - this.y) > 2 &&
                (this.moveToward(world, px, py) || this.stepInwardTowardRaidTarget(world, px, py))) {
              this.fleeingToOutlands = false;
              this._activeIntentTag = 'sneak_murder';
              this.action = 'Prowling village edge from the dark';
              return true;
            }
            this.action = 'Lurking in the shadows';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          m.completed = true;
          this.fleeingToOutlands = true;
          return true;
        }
      }
      const d = Math.abs(victim.x - this.x) + Math.abs(victim.y - this.y);
      if (d <= 4 && this.trySnuffLampBeforeCrime(world, npcs, victim.x, victim.y, victim.id)) {
        return true;
      }
      if (d <= 1) {
        if (this.countWitnessesNear(npcs, victim.x, victim.y, victim.id, 6, world) === 0 && this.executeSecretMurder) {
          this.executeSecretMurder(world, npcs, victim, 'vengeful Outlands ambush', 6, log);
        } else {
          this.combatTargetId = victim.id;
          this.combatTimer = 28;
          this.isNonLethalBrawl = false;
          this._lethalFightTargetId = victim.id;
          this.stepCombat(world, npcs, log);
        }
        m.completed = true;
        this.fleeingToOutlands = true;
        return true;
      }
      if (this.moveToward(world, victim.x, victim.y) ||
          (inRaidGrace && this.stepInwardTowardRaidTarget(world, victim.x, victim.y))) {
        this._activeIntentTag = 'sneak_murder';
        this.action = `Stalking ${victim.name} from the dark`;
        this._stalkTargetId = victim.id;
        this._stalkTetherUntil = world.tickCount + 24;
        return true;
      }
      if (inEntryGrace && this.stepInwardTowardRaidTarget(world, victim.x, victim.y)) {
        this._activeIntentTag = 'sneak_murder';
        this.action = `Stalking ${victim.name} from the dark`;
        return true;
      }
      m.completed = true;
      this.fleeingToOutlands = true;
      return true;
    }

    m.completed = true;
    this.fleeingToOutlands = true;
    return true;
  },

  // v3.0.0: Bounded exile temporary shelter/camp (2-day duration, 1-day rebuild cooldown, >=22-tile town exclusion)
  stepExileTemporaryShelter(world, npcs, log = null) {
    if (!world || !this.isExiled || this.isOffMapOrOut(world)) return false;
    const tpd = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const campDuration = tpd * 2;
    const campCooldown = tpd;
    const T = Sim.CONFIG.TILES;

    // Expire or invalidate existing camp
    if (this._exileCampX >= 0 && this._exileCampY >= 0) {
      const ct = world.inBounds(this._exileCampX, this._exileCampY) ? world.grid[this._exileCampY][this._exileCampX] : null;
      const dTownCamp = world.minDistToClanTown ? world.minDistToClanTown(this._exileCampX, this._exileCampY, npcs) : 99;
      if (world.tickCount >= (this._exileCampUntil || 0) || !ct || ct.onFire || ct.isIndoors || dTownCamp < 20) {
        this._exileCampX = -1;
        this._exileCampY = -1;
        this._exileCampUntil = 0;
        this._exileCampCooldownUntil = world.tickCount + campCooldown;
        return false;
      }
      const dCamp = Math.abs(this._exileCampX - this.x) + Math.abs(this._exileCampY - this.y);
      if (dCamp <= 1) {
        this.action = 'Resting at outcast camp';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      if (this.moveToward(world, this._exileCampX, this._exileCampY)) {
        this.action = 'Returning to outcast camp';
        return true;
      }
      this._exileCampX = -1;
      this._exileCampY = -1;
      this._exileCampUntil = 0;
      this._exileCampCooldownUntil = world.tickCount + campCooldown;
      return false;
    }

    if (world.tickCount < (this._exileCampCooldownUntil || 0)) return false;
    const curTownDist = world.minDistToClanTown ? world.minDistToClanTown(this.x, this.y, npcs) : 99;
    if (curTownDist < 22) return false;

    const ub = world.unlockedBounds || { minX: 0, maxX: world.w - 1, minY: 0, maxY: world.h - 1 };
    const t = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    if (!t || t.isIndoors || t.onFire || (t.type !== T.GRASS && t.type !== T.DIRT)) return false;
    if (this.x <= ub.minX || this.x >= ub.maxX || this.y <= ub.minY || this.y >= ub.maxY) return false;
    if (world.isTileInAnyCivicZone && world.isTileInAnyCivicZone(this.x, this.y, '', 0, 0, 0, 0, 1, true)) return false;
    if (world.structureEstateGrid && world.structureEstateGrid[this.y * world.w + this.x] > 0) return false;
    if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(this.x, this.y, 1)) return false;

    this._exileCampX = this.x;
    this._exileCampY = this.y;
    this._exileCampUntil = world.tickCount + campDuration;
    this.action = 'Setting up temporary outcast camp';
    this._didStationaryWork = true;
    this.moveCooldown = 4;
    return true;
  },

  stepShelterFromExileAlert(world) {
    if (!world || this.isOffMapOrOut(world) || this.homeRoomId <= 0 ||
        this.hunger < 22 || this.warmth < 20 ||
        this.calling === 'Watchman' || this.combatTargetId > 0 || this.tool === 'iron_blade') {
      this._exileShelterUntil = 0;
      return false;
    }
    if ((world.exileAlertTimer || 0) <= 0) {
      this._exileShelterUntil = 0;
      return false;
    }
    if (world.exileAlertTargetId > 0 && world._npcsRef) {
      const ex = world._npcsRef[world.exileAlertTargetId - 1];
      if (!ex || !ex.alive || ex.isOffMap || !ex.isExiled ||
          (Math.abs(ex.x - this.x) + Math.abs(ex.y - this.y)) > 30) {
        this._exileShelterUntil = 0;
        return false;
      }
    }
    const cur = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    if (cur && cur.isIndoors && !cur.type.isDoor && this.isInMyEstate(world, cur.roomId)) {
      this.action = 'Sheltering indoors—exile spotted!';
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }
    const homeDest = this.findHomeTile(world, 'shelter');
    if (homeDest && this.moveToward(world, homeDest.x, homeDest.y)) {
      this.action = 'Sheltering indoors—exile spotted!';
      return true;
    }
    this._exileShelterUntil = 0;
    return false;
  },

  stepHuntSpottedExile(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world) || this._huntingExileId <= 0) return false;
    if (this.geniusRole === 'Sleuth' && this.hasOtherLivingWatchman && this.hasOtherLivingWatchman(world, npcs)) {
      this._huntingExileId = 0;
      this._huntingExileUntil = 0;
      return false;
    }
    if (this.warmth < 25 || this.hunger < 18) {
      this._huntingExileId = 0;
      this._huntingExileUntil = 0;
      return false;
    }
    const exile = npcs[this._huntingExileId - 1];
    if (!exile || exile.isOffMapOrOut(world) || !exile.isExiled) {
      this._huntingExileId = 0;
      this._huntingExileUntil = 0;
      return false;
    }

    if (world.inBounds(this.x, this.y) && world.grid[this.y][this.x].isIndoors) {
      this._indoorDwellUntil = 0;
      if (this.stepExitIndoorsFirst(world, 'Hunting spotted exile!')) {
        this.action = 'Hunting spotted exile!';
        return true;
      }
    }

    const d = Math.abs(exile.x - this.x) + Math.abs(exile.y - this.y);
    if (d <= 1) {
      this.combatTargetId = exile.id;
      this.combatTimer = 30;
      this.isNonLethalBrawl = false;
      this._lethalFightTargetId = exile.id;
      this.stepCombat(world, npcs, log);
      this.action = 'Hunting spotted exile!';
      return true;
    }

    if (this.moveToward(world, exile.x, exile.y)) {
      this.action = 'Hunting spotted exile!';
      return true;
    }
    return false;
  },

  tryCorruptBlacksmithSchemes(world, npcs, log = null) {
    if (!world || this.geniusRole !== 'Blacksmith' || !this.isBornCorruptGenius || !this.isBornCorruptGenius()) return false;
    if (this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
    const isNight = world.hour >= 18.5 || world.hour < 5.5;
    if (!isNight) return false;
    const T = Sim.CONFIG.TILES;
    const emitLog = typeof log === 'function' ? log : world.log;

    // 1. melted_evidence: melt incriminating iron murder weapon back into 1 ingot at a Bloomery!
    const bloom = this.findBlacksmithStation ? this.findBlacksmithStation(world, T.BLOOMERY, 24) : null;
    const hasMurderGuilt = Boolean(this.bloodiedTimer > 0 || Sim.NPCHelpers.hasAnyOwnKey(this.myMurderCases));
    if (bloom && hasMurderGuilt && (this.tool === 'iron_blade' || this.tool === 'iron_axe')) {
      if (Math.abs(bloom.x - this.x) + Math.abs(bloom.y - this.y) > 1) {
        if (this.moveAdjacentTo(world, bloom.x, bloom.y) || this.moveToward(world, bloom.x, bloom.y)) {
          this.action = 'Sneaking blade to Bloomery';
          return true;
        }
      } else {
        const meltedWeapon = this.tool;
        this.tool = 'none';
        this.bloodiedTimer = 0;
        this.bloodiedCaseId = 0;
        this.bloodiedVictimId = 0;
        this.washedBloodTimer = 0;
        this.washedBloodCaseId = 0;
        this.washedBloodVictimId = 0;
        this.inventory.ingot = (this.inventory.ingot || 0) + 1;
        bloom.tile.fuel = Math.max(bloom.tile.fuel || 0, 140);
        bloom.tile.temp = 320;
        world.lightDirty = true;
        this._specialCd = 180;
        this.action = 'Melted incriminating blade';
        this.say('Back into raw iron—no proof left to find.', 'thought', false);
        for (let wi = 0; wi < npcs.length; wi++) {
          const w = npcs[wi];
          if (!w || w === this || w.isOffMapOrOut(world) || w.isImprisoned || w.isSleeping) continue;
          if ((w.calling === 'Watchman' || w.geniusRole === 'Sleuth') && (Math.abs(w.x - bloom.x) + Math.abs(w.y - bloom.y)) <= 8) {
            const cid = Sim.NPCHelpers.firstNumericKey(this.myMurderCases);
            if (cid > 0) {
              w.setDirectSuspicion(cid, this.id, 0.90, w.geniusRole === 'Sleuth' ? 'sleuth_forensic_anchor' : 'eyewitness');
              if (world.recordCaseAnchor) world.recordCaseAnchor(cid, this.id, w.geniusRole === 'Sleuth' ? 'sleuth_forensic_anchor' : 'eyewitness');
            }
            break;
          }
        }
        if (Sim.Logger) {
          Sim.Logger.record('FORENSICS', `Corrupt Blacksmith ${this.name} melted murder weapon (${meltedWeapon}) into an ingot`, {
            subtype: 'melted_evidence', smith: this.name, smithId: this.id, weapon: meltedWeapon, pos: [bloom.x, bloom.y]
          }, world);
        }
        if (emitLog) emitLog(`MELTED EVIDENCE: Someone stoked the forge late at night—a weapon vanished into molten iron at (${bloom.x},${bloom.y}).`, 'crime', { pos: [bloom.x, bloom.y], npcId: this.id });
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
    }

    // 2. black_market_blade: quietly arm dark-traited buyers / enforcers / Outcasts with unlogged iron blades!
    const armory = this.findBlacksmithStation ? this.findBlacksmithStation(world, T.ARMORY_RACK, 24) : null;
    const hasSpareBlade = (armory && armory.tile.armory && (armory.tile.armory.ironBlades || 0) >= 1) || (this.inventory.ingot || 0) >= 1;
    if (!hasSpareBlade) return false;
    let buyer = null;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.getStage() === 'Child') continue;
      const bRank = (Sim.CONFIG.TOOLS[o.tool] && Sim.CONFIG.TOOLS[o.tool].rank) || 0;
      if (bRank >= 4) continue;
      if (o.calling === 'Watchman' && (!this.isClanmateOf || !this.isClanmateOf(o))) continue;
      const isDarkBuyer = o.isExiled || o.hasTrait('bloodthirsty') || o.hasTrait('vengeful') || o.hasTrait('covetous') ||
        (this.isClanmateOf && this.isClanmateOf(o) && o.dna.aggression > 0.55);
      if (!isDarkBuyer) continue;
      if (Math.abs(o.x - this.x) + Math.abs(o.y - this.y) <= 22) {
        buyer = o;
        break;
      }
    }
    if (!buyer) return false;
    if (Math.abs(buyer.x - this.x) + Math.abs(buyer.y - this.y) > 2) {
      if (this.moveToward(world, buyer.x, buyer.y)) {
        this.action = 'Meeting black-market buyer';
        return true;
      }
      return false;
    }
    if (armory && armory.tile.armory && (armory.tile.armory.ironBlades || 0) >= 1) {
      armory.tile.armory.ironBlades--;
    } else if ((this.inventory.ingot || 0) >= 1) {
      this.inventory.ingot = Math.max(0, this.inventory.ingot - 1);
    } else {
      return false;
    }
    buyer.tool = 'iron_blade';
    buyer.toolSabotaged = false;
    const payR = Math.min(2, buyer.inventory.rations || 0);
    if (payR > 0) {
      buyer.inventory.rations = Math.max(0, (buyer.inventory.rations || 0) - payR);
      this.inventory.rations += payR;
    } else if ((buyer.inventory.berries || 0) > 0) {
      const payB = Math.min(2, buyer.inventory.berries);
      buyer.inventory.berries = Math.max(0, (buyer.inventory.berries || 0) - payB);
      this.inventory.berries += payB;
    }
    this.adjustTrust(buyer.id, 0.25);
    buyer.adjustTrust(this.id, 0.25);
    this._specialCd = 220;
    this.action = 'Traded black-market blade';
    this.say('Keep that iron quiet, friend.', 'thought', false);
    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `Corrupt Blacksmith ${this.name} sold an unlogged iron blade to ${buyer.name}`, {
        subtype: 'black_market_blade', smith: this.name, smithId: this.id, buyer: buyer.name, buyerId: buyer.id, pos: [this.x, this.y]
      }, world);
    }
    if (emitLog) emitLog(`BLACK MARKET: Rumors whisper that an unlogged iron blade changed hands in the dark near (${this.x},${this.y})!`, 'crime', { pos: [this.x, this.y], npcId: this.id });
    this._didStationaryWork = true;
    this.moveCooldown = 4;
    return true;
  },

  // v1.8.0b: Corrupt ✦ Alchemist black-market poison supply (strict discipline + corruption guard)
  tryCorruptAlchemistSchemes(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
    if (this.geniusRole !== 'Alchemist') return false;
    if (!this.isBornCorruptGenius || !this.isBornCorruptGenius()) return false;
    const hasDealLock = this._poisonBuyerId > 0 && world.tickCount < (this._poisonMeetUntil || 0);
    if (!hasDealLock && this._specialCd > 0) return false;
    const T = Sim.CONFIG.TILES;
    const emitLog = typeof log === 'function' ? log : (world.log || null);
    const shelf = this.findAlchemistStation ? this.findAlchemistStation(world, T.APOTHECARY_SHELF, npcs) : null;
    const shelfVials = (shelf && shelf.tile && shelf.tile.apothecary) ? (shelf.tile.apothecary.poisonVial || 0) : 0;
    const hasPocketVial = (this.inventory.poisonVial || 0) >= 1;
    if (!hasPocketVial && shelfVials < 1) {
      if (hasDealLock) {
        this._poisonBuyerId = 0;
        this._poisonMeetUntil = 0;
        if (this.clearActivityLock) this.clearActivityLock('poison_deal');
      }
      return false;
    }

    let buyer = null;
    if (hasDealLock) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o.id !== this._poisonBuyerId) continue;
        if (o.alive && !o.isOffMapOrOut(world) && !o.isImprisoned && !o.inLodging &&
            o.getStage() !== 'Child' && (((o.inventory && o.inventory.poisonVial) || 0) === 0) &&
            (Math.abs(o.x - this.x) + Math.abs(o.y - this.y) <= 32)) {
          buyer = o;
        }
        break;
      }
      if (!buyer) {
        this._poisonBuyerId = 0;
        this._poisonMeetUntil = 0;
        if (this.clearActivityLock) this.clearActivityLock('poison_deal');
        this._specialCd = 90;
        return false;
      }
    } else {
      let bestDist = 999;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.inLodging || o.getStage() === 'Child') continue;
        if (((o.inventory && o.inventory.poisonVial) || 0) > 0) continue;
        if (o.calling === 'Watchman' && (!this.isClanmateOf || !this.isClanmateOf(o))) continue;
        const isDarkBuyer = o.isExiled || o.hasTrait('vengeful') || o.hasTrait('cold_blooded') || (o.darkUrge || 0) >= 0.55 || (o.vendettaTargetId || 0) > 0;
        if (!isDarkBuyer) continue;
        const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
        if (d > 22 || d >= bestDist) continue;
        if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, o.x, o.y)) continue;
        if (d > 2 && this.canReachTileBFS && !this.canReachTileBFS(world, o.x, o.y, 36)) continue;
        bestDist = d;
        buyer = o;
      }
      if (!buyer) return false;
      this._poisonBuyerId = buyer.id;
      this._poisonMeetUntil = world.tickCount + 90;
      if (this.setActivityLock) {
        this.setActivityLock('poison_deal', world.tickCount + 90, buyer.x, buyer.y, 'Meeting black-market poison buyer');
      }
    }
    if (Math.abs(buyer.x - this.x) + Math.abs(buyer.y - this.y) > 2) {
      if (this.moveToward(world, buyer.x, buyer.y) || this.moveAdjacentTo(world, buyer.x, buyer.y)) {
        if (this.setActivityLock) {
          this.setActivityLock('poison_deal', this._poisonMeetUntil, buyer.x, buyer.y, 'Meeting black-market poison buyer');
        }
        this.action = 'Meeting black-market poison buyer';
        return true;
      }
      this._poisonBuyerId = 0;
      this._poisonMeetUntil = 0;
      if (this.clearActivityLock) this.clearActivityLock('poison_deal');
      this._specialCd = 90;
      return false;
    }
    this._poisonBuyerId = 0;
    this._poisonMeetUntil = 0;
    if (this.clearActivityLock) this.clearActivityLock('poison_deal');
    if (hasPocketVial) {
      this.inventory.poisonVial = Math.max(0, (this.inventory.poisonVial || 0) - 1);
      if (this.inventory.poisonVial <= 0) this.poisonVialBrewedById = 0;
    } else if (shelf && shelf.tile && shelf.tile.apothecary && shelf.tile.apothecary.poisonVial >= 1) {
      shelf.tile.apothecary.poisonVial--;
    } else {
      return false;
    }
    buyer.inventory.poisonVial = (buyer.inventory.poisonVial || 0) + 1;
    buyer.poisonVialBrewedById = this.id;
    const payR = Math.min(2, buyer.inventory.rations || 0);
    if (payR > 0) {
      buyer.inventory.rations = Math.max(0, (buyer.inventory.rations || 0) - payR);
      this.inventory.rations = (this.inventory.rations || 0) + payR;
    } else if ((buyer.inventory.berries || 0) > 0) {
      const payB = Math.min(2, buyer.inventory.berries);
      buyer.inventory.berries = Math.max(0, (buyer.inventory.berries || 0) - payB);
      this.inventory.berries = (this.inventory.berries || 0) + payB;
    }
    this.adjustTrust(buyer.id, 0.25);
    buyer.adjustTrust(this.id, 0.25);
    this.poisonsSold = (this.poisonsSold || 0) + 1;
    if (world.stats) world.stats.poisonsSold = (world.stats.poisonsSold || 0) + 1;
    let bmVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const bmv = Sim.DVR.recordVignette(world, {
        category: 'black_market_poison',
        subtype: 'black_market_poison',
        badgeText: 'BLACK MARKET',
        targetProp: 'none',
        headline: `Dark Deal: ${this.name} Sold Poison to ${buyer.name}`,
        x: this.x,
        y: this.y,
        actor: this,
        target: buyer,
        weaponUsed: 'poison_vial'
      });
      if (bmv) bmVigId = bmv.id;
    }
    const ledger = this.findAlchemistStation ? this.findAlchemistStation(world, T.ALCHEMY_LEDGER, npcs) : null;
    if (ledger && ledger.tile && ledger.tile.alchemyStats) {
      const ls = ledger.tile.alchemyStats;
      ls.poisonsSold = (ls.poisonsSold || 0) + 1;
      ls.missingTinctures = (ls.missingTinctures || 0) + 1;
      ls.auditSuspectId = this.id;
    }
    this._specialCd = 220;
    this.action = 'Traded black-market poison vial';
    this.say('One drop in their cup—no blood, no noise.', 'thought', false);
    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `Corrupt ✦ Alchemist ${this.name} sold a nightshade poison vial to ${buyer.name}`, {
        subtype: 'black_market_poison',
        alchemist: this.name,
        alchemistId: this.id,
        buyer: buyer.name,
        buyerId: buyer.id,
        pos: [this.x, this.y]
      }, world);
    }
    if (emitLog) {
      emitLog(`BLACK MARKET: Rumors whisper that a sealed glass vial changed hands near (${this.x},${this.y})!`, 'crime', { pos: [this.x, this.y], npcId: this.id, vignetteId: bmVigId });
    }
    this._didStationaryWork = true;
    this.moveCooldown = 4;
    return true;
  },

  // v1.8.0b: Covert delayed stealth dosing (zero blood-cloak, zero alarm, zero combat)
  executeCovertPoisonDose(world, npcs, target, motive = 'vengeance', log = null) {
    if (!world || !target || !target.alive || target.isOffMap || (target.poisonedTicks || 0) > 0) return false;
    if (((this.inventory && this.inventory.poisonVial) || 0) < 1) return false;
    const emitLog = typeof log === 'function' ? log : (world.log || null);
    this.inventory.poisonVial = Math.max(0, (this.inventory.poisonVial || 0) - 1);
    const brewerId = this.poisonVialBrewedById || (this.geniusRole === 'Alchemist' ? this.id : 0);
    if (this.inventory.poisonVial <= 0) this.poisonVialBrewedById = 0;

    const delayTicks = 180 + Math.floor(Math.random() * 141);
    target.poisonedTicks = delayTicks;
    target.poisonerId = this.id;
    target.poisonerName = this.name;
    target.poisonBrewedById = brewerId;
    target.poisonDoseTick = world.tickCount;
    target.poisonMotive = motive || 'vengeance';
    target._poisonDistressSaid = false;

    this.nightshadeResidueTimer = Math.max(this.nightshadeResidueTimer || 0, 560);
    this.nightshadeDosedVictimId = target.id;
    this.nightshadeDosedTick = world.tickCount;
    if (this.hasTrait('bloodthirsty')) this.darkUrge = Math.max(0, (this.darkUrge || 0) - 0.55);
    this.murderCooldown = 260;
    this.setCd(Sim.CD.POISON_DOSE, world.tickCount + 360);
    this._stalkingMurderActive = false;
    this._stalkTargetId = 0;
    this.action = 'Stepping away casually';
    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `${this.name} covertly dosed ${target.name} with nightshade (${delayTicks}t delay, motive:${target.poisonMotive})`, {
        subtype: 'nightshade_dose',
        killer: this.name,
        killerId: this.id,
        victim: target.name,
        victimId: target.id,
        brewedById: brewerId,
        delayTicks,
        motive: target.poisonMotive,
        pos: [target.x, target.y]
      }, world);
    }
    if (emitLog) {
      emitLog(`WHISPER: Someone lingered near ${target.name}'s cup near (${target.x},${target.y})...`, 'drama', { pos: [target.x, target.y], npcId: target.id });
    }
    this._didStationaryWork = true;
    this.moveCooldown = 3;
    return true;
  },

  tryCovertPoisonAttack(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
    if (((this.inventory && this.inventory.poisonVial) || 0) < 1) return false;
    if (this.onCd(Sim.CD.POISON_DOSE, world.tickCount)) return false;
    let target = null;
    let motive = '';
    let bestD = 19;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.getStage() === 'Child') continue;
      if ((o.poisonedTicks || 0) > 0 || o.id === this.partnerId) continue;
      const tr = this.getTrust(o.id);
      const isVend = o.id === this.vendettaTargetId || tr <= -0.55;
      const sated = Boolean(this.isBloodlustSated && this.isBloodlustSated(world));
      const isDark = !sated && ((this.darkUrge || 0) >= 0.65 || (this.geniusRole === 'Alchemist' && this.isBornCorruptGenius && this.isBornCorruptGenius() && tr <= -0.25));
      if (!isVend && !isDark) continue;
      const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
      if (d <= 18 && d < bestD && this.countWitnessesNear(npcs, o.x, o.y, o.id, 5, world, true) <= 1) {
        bestD = d;
        target = o;
        motive = isVend ? 'vengeance' : 'dark_alchemy';
      }
    }
    if (!target) return false;
    if (bestD <= 1) return this.executeCovertPoisonDose(world, npcs, target, motive, log);
    if (this.moveToward(world, target.x, target.y)) {
      this._activeIntentTag = 'sneak_poison';
      this.action = `Slipping close to ${target.name}`;
      return true;
    }
    return false;
  },

  completeFatalPoisonCollapse(world, npcs, log = null) {
    const emitLog = typeof log === 'function' ? log : (world.log || null);
    if (this.isSpecialGuest && !this.isCondemned && !this.wasCondemned && Sim.SpecialAbilities) {
      const killerNpc = (this.poisonerId > 0 && npcs) ? npcs[this.poisonerId - 1] : null;
      if (Sim.SpecialAbilities.interceptLethalAttack(world, killerNpc, this, 'poisoning', npcs, emitLog)) {
        return null;
      }
    }
    const killer = (this.poisonerId > 0 && npcs) ? npcs[this.poisonerId - 1] : null;
    const invoker = killer || this;
    const hom = invoker.registerUnlawfulHomicideScene(world, npcs, this, {
      killerWeapon: 'poison',
      woundType: 'poison',
      subtype: 'nightshade_poisoning',
      motive: this.poisonMotive || 'poison',
      bloodless: true,
      bloodiedTicks: 0,
      killerIdOverride: this.poisonerId || 0,
      poisonBrewedById: this.poisonBrewedById || 0,
      poisonDoseTick: this.poisonDoseTick || 0,
      poisonerId: this.poisonerId || 0,
      log: emitLog
    });
    if (world.stats) world.stats.poisonMurders = (world.stats.poisonMurders || 0) + 1;
    const kId = this.poisonerId || 0;
    const bId = this.poisonBrewedById || 0;
    const motive = this.poisonMotive || 'poison';
    this.poisonedTicks = 0;
    const poisHpBefore = Math.max(1, Math.round(this.hp || 100));
    this.die(`${this.name} collapsed dead from nightshade poisoning.`, emitLog, world, 'poison');
    const poisKiller = kId > 0 && npcs ? npcs[kId - 1] : (bId > 0 && npcs ? npcs[bId - 1] : null);
    let poisVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const pv = Sim.DVR.recordVignette(world, {
        category: 'murder',
        headline: `Poisoned Collapse: ${this.name}`,
        x: hom.mx,
        y: hom.my,
        actor: poisKiller || this,
        target: this,
        hpBefore: poisHpBefore,
        hpAfter: 0,
        weaponUsed: 'poison_vial'
      });
      if (pv) poisVigId = pv.id;
    }
    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `${this.name} collapsed dead from delayed nightshade poisoning at (${hom.mx},${hom.my})`, {
        subtype: 'nightshade_poisoning',
        caseId: hom.cs.id,
        victim: this.name,
        victimId: this.id,
        killerId: kId,
        brewedById: bId,
        woundType: 'poison',
        motive,
        pos: [hom.mx, hom.my]
      }, world);
    }
    if (emitLog) {
      emitLog(`SUDDEN COLLAPSE! ${this.name} fell lifeless at (${hom.mx},${hom.my}) with no visible wounds—foul play suspected!`, 'crime', { pos: [hom.mx, hom.my], npcId: this.id, vignetteId: poisVigId });
    }
    return hom;
  },

  auditAlchemyLedgerForPoisonCase(world, npcs, activeCase, log = null) {
    if (!world || !activeCase || activeCase.woundType !== 'poison' || activeCase.poisonAuditedBySleuth) return false;
    if (!world._alchemyLedgers || world._alchemyLedgers.length === 0) return false;
    const emitLog = typeof log === 'function' ? log : (world.log || null);
    let ledRef = null;
    for (let i = 0; i < world._alchemyLedgers.length; i++) {
      const ref = world._alchemyLedgers[i];
      if (!ref || !world.inBounds(ref.x, ref.y)) continue;
      const t = world.grid[ref.y][ref.x];
      if (t && t.type === Sim.CONFIG.TILES.ALCHEMY_LEDGER && !t.onFire) {
        ledRef = { x: ref.x, y: ref.y, tile: t };
        break;
      }
    }
    if (!ledRef) return false;
    const ld = Math.abs(ledRef.x - this.x) + Math.abs(ledRef.y - this.y);
    if (ld > 1) {
      if (this.moveToward(world, ledRef.x, ledRef.y)) {
        this.action = 'Auditing Alchemy Formulary Desk';
        return true;
      }
      return false;
    }
    const ls = ledRef.tile.alchemyStats || {};
    const hasDiscrepancy = (ls.unaccountedNightshade || 0) > 0 || (ls.missingTinctures || 0) > 0 || (ls.toxinsBrewed || 0) > 0 || (activeCase.poisonBrewedById || 0) > 0;
    if (!hasDiscrepancy) return false;
    const supplierId = activeCase.poisonBrewedById || ls.auditSuspectId || 0;
    const culpritId = activeCase.killerId || 0;
    activeCase.poisonAuditedBySleuth = this.id;
    ls.auditedBySleuthId = this.id;
    this.sleuthCasesAnchored = (this.sleuthCasesAnchored || 0) + 1;

    const shareAnchor = (sid, reason, conf) => {
      if (!sid || sid === this.id) return;
      const so = npcs[sid - 1];
      if (!so || !so.alive || so.isOffMap) return;
      this.setDirectSuspicion(activeCase.id, sid, Math.max(conf, this.getSuspicion(activeCase.id, sid)), reason);
      if (world.recordCaseAnchor) world.recordCaseAnchor(activeCase.id, sid, reason);
      for (let wi = 0; wi < npcs.length; wi++) {
        const auth = npcs[wi];
        if (!auth || auth === this || auth.id === sid || !auth.alive || auth.isOffMap || auth.isImprisoned) continue;
        const isAuth = auth.calling === 'Watchman' || auth.calling === 'Gravetender' ||
          (world.council && world.council.formed && (auth.id === world.council.reeveId || auth.id === world.council.wardenId));
        if (isAuth) auth.setDirectSuspicion(activeCase.id, sid, Math.max(conf, auth.getSuspicion(activeCase.id, sid)), reason);
      }
    };

    const isChain = Boolean(supplierId > 0 && culpritId > 0 && supplierId !== culpritId);
    if (culpritId > 0) shareAnchor(culpritId, 'alchemy_ledger_audit', 0.88);
    if (isChain) {
      const sup = npcs[supplierId - 1];
      activeCase.poisonSupplierId = supplierId;
      activeCase.poisonSupplierName = sup ? sup.name : '';
      shareAnchor(supplierId, 'black_market_poison_link', 0.82);
      if (sup) {
        if (!sup.exposedDarkTraits) sup.exposedDarkTraits = [];
        if (sup.exposedDarkTraits.indexOf('corrupt_alchemy') === -1) sup.exposedDarkTraits.push('corrupt_alchemy');
      }
    }
    const cul = culpritId > 0 ? npcs[culpritId - 1] : null;
    const supName = (supplierId > 0 && npcs[supplierId - 1]) ? npcs[supplierId - 1].name : 'unknown';
    this.action = 'Cross-checked Alchemy Formulary!';
    this.say(
      isChain
        ? `Formulary mismatch! ${supName} supplied the nightshade vial ${cul ? cul.name : 'someone'} used!`
        : `Missing nightshade entries trace straight to ${cul ? cul.name : supName}!`,
      'eureka',
      true,
      'Audited Alchemy Formulary Desk'
    );
    if (Sim.Logger) {
      Sim.Logger.record('FORENSICS', `✦ Sleuth ${this.name} audited Alchemy Ledger for Case #${activeCase.id} (culprit:${cul ? cul.name : culpritId}, supplier:${supName})`, {
        subtype: 'alchemy_ledger_audit',
        caseId: activeCase.id,
        sleuth: this.name,
        sleuthId: this.id,
        culpritId,
        supplierId,
        isBlackMarketChain: isChain,
        pos: [ledRef.x, ledRef.y]
      }, world);
    }
    if (emitLog) {
      emitLog(
        isChain
          ? `FORMULARY AUDIT! \u2726 Sleuth ${this.name} traced unaccounted nightshade on the Alchemy Ledger from supplier ${supName} to buyer ${cul ? cul.name : 'suspect'} (Case #${activeCase.id})!`
          : `FORMULARY AUDIT! \u2726 Sleuth ${this.name} matched missing nightshade tinctures directly to ${cul ? cul.name : supName} (Case #${activeCase.id})!`,
        'crime',
        { pos: [ledRef.x, ledRef.y], npcId: this.id }
      );
    }
    this._didStationaryWork = true;
    this.moveCooldown = 4;
    return true;
  },

  // v1.3.0: Corrupt Genius (covetous / cold_blooded / hoarder Cultivator) covertly slips blighted rations to rivals
  tryCorruptCultivatorSabotage(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
    if (this.geniusRole !== 'Cultivator') return false;
    if (!this.isBornCorruptGenius || !this.isBornCorruptGenius()) return false;
    if (world.tickCount < (this._sabotageCooldownUntil || 0)) return false;

    let rival = null;
    let bestD = 17;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.getStage() === 'Child') continue;
      if ((o.foodSicknessTimer || 0) > 0) continue;
      if (this.isCloseKin && this.isCloseKin(o)) continue;
      if (o.id === this.partnerId) continue;
      const tr = this.getTrust(o.id);
      if (tr > -0.45) continue;
      const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
      if (d <= 16 && d < bestD) {
        bestD = d;
        rival = o;
      }
    }
    if (!rival) return false;

    let hasGiftBait = (this.inventory.grain || 0) >= 1 || (this.inventory.rations || 0) >= 1 || (this.inventory.berries || 0) >= 1;
    if (!hasGiftBait) {
      if (this.homeRoomId > 0 && this.freeCarrySpace() >= 1) {
        const baitStore = this.findNearestReachableStorage(world, 22, (tile) => {
          if (!tile.storage || !tile.isIndoors || !this.isInMyEstate(world, tile.roomId)) return false;
          return (tile.storage.grain || 0) > 0 || (tile.storage.rations || 0) > 0 || (tile.storage.berries || 0) > 0;
        });
        if (!baitStore) return false;
        const bd = Math.abs(baitStore.x - this.x) + Math.abs(baitStore.y - this.y);
        if (bd <= 1) {
          const st = world.grid[baitStore.y][baitStore.x].storage;
          if ((st.grain || 0) > 0) { st.grain--; this.inventory.grain = (this.inventory.grain || 0) + 1; }
          else if ((st.rations || 0) > 0) { st.rations--; this.inventory.rations = (this.inventory.rations || 0) + 1; }
          else if ((st.berries || 0) > 0) { st.berries--; this.inventory.berries = (this.inventory.berries || 0) + 1; }
          hasGiftBait = (this.inventory.grain || 0) >= 1 || (this.inventory.rations || 0) >= 1 || (this.inventory.berries || 0) >= 1;
        } else if (this.moveAdjacentTo(world, baitStore.x, baitStore.y)) {
          this.action = 'Fetching blighted grain from pantry';
          return true;
        } else {
          return false;
        }
      }
      if (!hasGiftBait) return false;
    }

    if (bestD <= 1) {
      if ((this.inventory.grain || 0) > 0) this.inventory.grain = Math.max(0, this.inventory.grain - 1);
      else if ((this.inventory.rations || 0) > 0) this.inventory.rations = Math.max(0, this.inventory.rations - 1);
      else if ((this.inventory.berries || 0) > 0) this.inventory.berries = Math.max(0, this.inventory.berries - 1);
      else return false;

      rival.foodSicknessTimer = 280;
      if (rival.adjustPsyche) rival.adjustPsyche(-10);
      this._sabotageCooldownUntil = world.tickCount + 420;
      this.action = `Slipped blighted ration to ${rival.name}`;
      this.say('Try some surplus grain—compliments of the harvest.', 'social', false);
      if (Sim.Logger) {
        Sim.Logger.record('CRIME', `Corrupt Cultivator ${this.name} slipped a blighted ration to ${rival.name}`, {
          type: 'sabotage',
          subtype: 'blighted_ration_gift',
          actor: this.name,
          actorId: this.id,
          target: rival.name,
          targetId: rival.id,
          pos: [this.x, this.y]
        }, world);
      }
      const witnesses = this.countWitnessesNear(npcs, rival.x, rival.y, rival.id, 4, world);
      let sabVigId = 0;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const sv = Sim.DVR.recordVignette(world, {
          category: 'sabotage',
          subtype: 'blighted_ration',
          subMode: witnesses > 0 ? 'spotted' : 'blighted_ration',
          badgeText: 'SABOTAGE',
          targetProp: 'tainted_ration',
          headline: `Food Sabotage: ${this.name}`,
          x: rival.x,
          y: rival.y,
          actor: this,
          target: rival,
          weaponUsed: 'tainted_ration'
        });
        if (sv) sabVigId = sv.id;
      }
      if (witnesses > 0) {
        rival.adjustTrust(this.id, -0.40);
        if (typeof log === 'function') {
          log(`SABOTAGE! Corrupt Cultivator ${this.name} was spotted slipping blighted grain to ${rival.name}!`, 'crime', { pos: [rival.x, rival.y], npcId: this.id, vignetteId: sabVigId });
        }
        if ((world.hasActivePillory ? world.hasActivePillory() : (world._pillories && world._pillories.length > 0)) && !this.isImprisoned && !this.inPillory && !this.pendingPillory && world.initiateGaolArrest) {
          world.initiateGaolArrest(this, 1, 'food sabotage', null, npcs, log, { shortDetention: true, pilloryTicks: 380 });
        }
      }
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    if (this.moveToward(world, rival.x, rival.y)) {
      this.action = `Bringing blighted gift to ${rival.name}`;
      return true;
    }
    return false;
  },

  getUnexposedDarkTrait(target) {
    if (!target || !target.hasTrait) return '';
    const dangerTraits = ['bloodthirsty', 'pyromaniac', 'covetous', 'homewrecker', 'poacher'];
    const exposed = target.exposedDarkTraits || [];
    for (let i = 0; i < dangerTraits.length; i++) {
      const tid = dangerTraits[i];
      if (target.hasTrait(tid) && exposed.indexOf(tid) === -1) return tid;
    }
    return '';
  },

  stepSleuthCrimeAndProfiling(world, npcs, log = null, hasCaseLedger = false, caseLedgerPos = null, opts = null) {
    if (!world || !npcs || this.isOffMapOrOut(world) || this.geniusRole !== 'Sleuth') return false;
    const allowLedgerFallback = !opts || opts.allowLedgerFallback !== false;
    const isCorruptFixer = Boolean(this.isBornCorruptGenius && this.isBornCorruptGenius());
    const T = Sim.CONFIG.TILES;
    if (hasCaseLedger && !caseLedgerPos && this.homeRoomId > 0 && world.getEstateIdForRoom && world.getEstateById) {
      const estId = world.getEstateIdForRoom(this.homeRoomId);
      const est = estId > 0 ? world.getEstateById(estId) : null;
      if (est && est.roomIds) {
        for (let ri = 0; ri < est.roomIds.length && !caseLedgerPos; ri++) {
          const rm = world.getRoomById(est.roomIds[ri]);
          if (!rm) continue;
          for (let y = rm.minY; y <= rm.maxY && !caseLedgerPos; y++) {
            for (let x = rm.minX; x <= rm.maxX; x++) {
              const t = world.grid[y][x];
              if (t && t.isIndoors && t.roomId === rm.id && !t.onFire && t.type === T.CASE_LEDGER) {
                caseLedgerPos = { x, y };
                break;
              }
            }
          }
        }
      }
    }

    // 1. Active Unsolved Crime Case Phase
    let activeCase = null;
    if (world.activeCases && world.activeCases.length > 0) {
      for (let i = 0; i < world.activeCases.length; i++) {
        if (!world.activeCases[i].resolved) {
          activeCase = world.activeCases[i];
          break;
        }
      }
    }

    const foulSleuthWeather = Boolean(
      world.weather === 'Rain' || world.weather === 'Snow' || world.ambientTemp < -8 ||
      (this.shouldStaySheltered && this.shouldStaySheltered(world))
    );
    const analyzeAtCaseLedger = () => {
      if (!hasCaseLedger || !caseLedgerPos) return false;
      const ld = Math.abs(caseLedgerPos.x - this.x) + Math.abs(caseLedgerPos.y - this.y);
      if (ld > 1) {
        if (this.moveToward(world, caseLedgerPos.x, caseLedgerPos.y)) {
          this.action = 'Heading to Case Ledger';
          return true;
        }
        return false;
      }
      this.action = 'Analyzing clues at Case Ledger';
      this._didStationaryWork = true;
      this.moveCooldown = 6;
      if (activeCase && !isCorruptFixer) {
        const sid = activeCase.killerId || 0;
        if (sid > 0 && sid !== this.id) {
          if (!activeCase.sleuthSuspectId || activeCase.sleuthSuspectId === sid) {
            activeCase.sleuthSuspectId = sid;
          }
          const curS = this.getSuspicion(activeCase.id, sid);
          this.setDirectSuspicion(activeCase.id, sid, Math.min(0.88, curS + 0.16), 'sleuth_forensic_anchor');
        }
      } else if ((world.day - (this._lastExposeDay !== undefined ? this._lastExposeDay : -99)) >= 4) {
        let cand = (this._profileTargetId > 0 && npcs[this._profileTargetId - 1]) ? npcs[this._profileTargetId - 1] : null;
        if (!cand || cand === this || cand.isOffMapOrOut(world) || !this.getUnexposedDarkTrait(cand)) {
          cand = null;
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isExiled || o.getStage() === 'Child') continue;
            if (this.getUnexposedDarkTrait(o)) { cand = o; break; }
          }
        }
        if (cand) {
          this._profileTargetId = cand.id;
          this._profileLockUntil = world.tickCount + 120;
          if (isCorruptFixer) {
            // Prep dossier up to 0.90 without erasing progress or wasting cooldown — finish in person via blackmail_extortion!
            this._profileProgress[cand.id] = Math.min(0.90, (this._profileProgress[cand.id] || 0) + 0.18);
          } else {
            this._profileProgress[cand.id] = (this._profileProgress[cand.id] || 0) + 0.18;
            if (this._profileProgress[cand.id] >= 1.0) {
              const trId = this.getUnexposedDarkTrait(cand);
              delete this._profileProgress[cand.id];
              this._profileTargetId = 0;
              this._profileLockUntil = 0;
              this._lastExposeDay = world.day;
              if (trId) {
                if (!cand.exposedDarkTraits) cand.exposedDarkTraits = [];
                if (cand.exposedDarkTraits.indexOf(trId) === -1) cand.exposedDarkTraits.push(trId);
                cand.exposedDarkDay = world.day;
                const tDef = (Sim.TRAITS && Sim.TRAITS[trId]) ? Sim.TRAITS[trId] : { name: trId };
                for (let ai = 0; ai < npcs.length; ai++) {
                  const v = npcs[ai];
                  if (!v || v === cand || !v.alive || v.isOffMap || v.getStage() === 'Child') continue;
                  v.adjustTrust(cand.id, -0.20);
                }
                this.say(`Beware ${cand.name}—every ledger note points to a [${tDef.name}] nature!`, 'danger', true, `Exposed ${cand.name}'s hidden dark trait!`);
              }
            }
          }
        }
      }
      return true;
    };

    if (activeCase && isCorruptFixer) {
      // Corrupt Fixer: shield allied Clanmates & frame hated rivals (trust <= -0.50) even in foul weather
      for (let i = 0; i < npcs.length; i++) {
        const s = npcs[i];
        if (!s || s === this || s.isOffMapOrOut(world) || s.getStage() === 'Child') continue;
        if (this.isClanmateOf && this.isClanmateOf(s) && this.getTrust(s.id) >= 0.40) {
          for (let pi = 0; pi < npcs.length; pi++) {
            const peer = npcs[pi];
            if (peer && peer.alive && !peer.isOffMap && peer.suspicion && peer.suspicion[activeCase.id] &&
                (peer.suspicion[activeCase.id][s.id] || 0) > 0) {
              peer.suspicion[activeCase.id][s.id] = Math.max(0, peer.suspicion[activeCase.id][s.id] - 0.35);
            }
          }
        }
      }
      if (!activeCase._framedBySleuth) {
        let rival = null;
        let worstTrust = -0.49;
        for (let i = 0; i < npcs.length; i++) {
          const r = npcs[i];
          if (!r || r === this || r.isOffMapOrOut(world) || r.isImprisoned || r.isExiled || r.getStage() === 'Child') continue;
          if (this.isClanmateOf && this.isClanmateOf(r)) continue;
          const tr = this.getTrust(r.id);
          if (tr <= -0.50 && tr < worstTrust) {
            worstTrust = tr;
            rival = r;
          }
        }
        if (rival) {
          activeCase._framedBySleuth = this.id;
          activeCase._framedTargetId = rival.id;
          activeCase._framedTargetName = rival.name;
          world.recordCaseAnchor(activeCase.id, rival.id, 'framed_suspect');
          for (let wi = 0; wi < npcs.length; wi++) {
            const w = npcs[wi];
            if (!w || w === this || w === rival || w.isOffMapOrOut(world) || w.getStage() === 'Child') continue;
            if ((Math.abs(w.x - this.x) + Math.abs(w.y - this.y)) <= 16) {
              w.setDirectSuspicion(activeCase.id, rival.id, Math.max(0.76, w.getSuspicion(activeCase.id, rival.id)), 'framed_suspect');
            }
          }
          this.action = `Planting evidence against ${rival.name}`;
          if (Sim.Logger) {
            Sim.Logger.record('FORENSICS', `Corrupt Fixer ✦ Sleuth ${this.name} planted fabricated clues framing ${rival.name} (#${activeCase.id})`, {
              subtype: 'framed_suspect',
              caseId: activeCase.id,
              sleuth: this.name,
              sleuthId: this.id,
              framed: rival.name,
              framedId: rival.id,
              pos: [this.x, this.y]
            }, world);
          }
          this.moveCooldown = 4;
          return true;
        }
      }
      if (!foulSleuthWeather) return false;
    }

    if (foulSleuthWeather && hasCaseLedger && caseLedgerPos) {
      const severeShelter = world.ambientTemp < -10 || this.warmth < 55;
      if ((allowLedgerFallback || severeShelter) && analyzeAtCaseLedger()) return true;
      if (severeShelter) return false;
    }

    if (activeCase) {
      if (isCorruptFixer) {
        return false;
      }

      // Honest Sleuth Active Case Loop: Scene -> Alchemy Ledger Audit (poison cases!) -> Questioning Witnesses -> Shadowing Prime Suspect
      if (activeCase.woundType === 'poison' && !activeCase.poisonAuditedBySleuth && this.auditAlchemyLedgerForPoisonCase &&
          this.auditAlchemyLedgerForPoisonCase(world, npcs, activeCase, log)) {
        return true;
      }
      if (!activeCase.investigatedBy[this.id] && !this.myMurderCases[activeCase.id]) {
        if (this.stepInvestigateMurder(world, npcs, log)) return true;
      }

      const suspectId = activeCase.topSuspectId || activeCase.killerId || 0;
      const mySusp = suspectId > 0 ? this.getSuspicion(activeCase.id, suspectId) : 0;
      if (suspectId > 0 && mySusp >= 0.55) {
        let witness = null;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === this || o.id === suspectId || o.isOffMapOrOut(world) || o.isImprisoned || o.isSleeping || o.getStage() === 'Child') continue;
          if (o.getSuspicion(activeCase.id, suspectId) >= 0.72) continue;
          if ((Math.abs(o.x - this.x) + Math.abs(o.y - this.y)) <= 16) {
            witness = o;
            break;
          }
        }
        if (witness) {
          const wd = Math.abs(witness.x - this.x) + Math.abs(witness.y - this.y);
          if (wd <= 2) {
            const matchReason = (activeCase.sleuthSuspectId > 0 && activeCase.sleuthSuspectId === suspectId) ? 'sleuth_forensic_anchor' : null;
            witness.setDirectSuspicion(activeCase.id, suspectId, Math.max(0.76, mySusp), matchReason);
            this.action = 'Questioning witnesses';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveToward(world, witness.x, witness.y)) {
            this.action = 'Questioning witnesses';
            return true;
          }
        }

        const suspect = npcs[suspectId - 1];
        if (suspect && !suspect.isOffMapOrOut(world) && !suspect.isImprisoned && suspect !== this) {
          const sd = Math.abs(suspect.x - this.x) + Math.abs(suspect.y - this.y);
          if (sd <= 3) {
            const hasPhysicalCarry = suspect.bloodiedTimer > 0 || suspect.washedBloodTimer > 0 ||
              suspect.sootHandsTimer > 0 || (suspect.snuffedLampTimer || 0) > 0 ||
              (suspect.exposedDarkTraits && suspect.exposedDarkTraits.length > 0);
            if (suspect.id === activeCase.killerId) {
              if (!activeCase.sleuthSuspectId || activeCase.sleuthSuspectId === suspect.id) {
                activeCase.sleuthSuspectId = suspect.id;
              }
              this.setDirectSuspicion(activeCase.id, suspect.id, 0.88, 'sleuth_forensic_anchor');
            } else if (hasPhysicalCarry) {
              const matchSleuthBlood = (!world.matchesBloodEvidenceForCase || world.matchesBloodEvidenceForCase(suspect, activeCase, 'bloodied'));
              this.setDirectSuspicion(activeCase.id, suspect.id, 0.88, matchSleuthBlood ? 'bloodied_cloak' : null);
            }
            this.action = `Shadowing ${suspect.name}`;
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveToward(world, suspect.x, suspect.y)) {
            this.action = `Shadowing ${suspect.name}`;
            return true;
          }
        }
      }
      return false;
    }

    // 1b. v2.0.0b: Secret Society Conspiracy Web & Ringleader Unmasking
    if (!isCorruptFixer && this.stepSocietyInvestigation &&
        this.stepSocietyInvestigation(world, npcs, log, hasCaseLedger, caseLedgerPos, false)) {
      return true;
    }

    // 2. Peacetime Preemptive Behavioral Profiling (requires Case Ledger Desk + ~4-day exposure cooldown)
    if (!hasCaseLedger) return false;
    if ((world.day - (this._lastExposeDay !== undefined ? this._lastExposeDay : -99)) < 4) return false;

    let target = null;
    if (this._profileTargetId > 0 && world.tickCount < (this._profileLockUntil || 0)) {
      const cand = npcs[this._profileTargetId - 1];
      if (cand && !cand.isOffMapOrOut(world) && !cand.isImprisoned && !cand.isExiled && cand.getStage() !== 'Child' &&
          this.getUnexposedDarkTrait(cand)) {
        target = cand;
      } else {
        this._profileTargetId = 0;
      }
    }
    const inEveningTavern = !isCorruptFixer && Boolean(world.tavern && world.tavernEstateId > 0 && world.hour >= 18.0 && world.hour < 22.5);
    if (!target) {
      let bestScore = -9999;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isExiled || o.isSleeping || o.getStage() === 'Child') continue;
        if (!this.getUnexposedDarkTrait(o)) continue;
        if (isCorruptFixer && this._extortedTargets && (world.day - (this._extortedTargets[o.id] || -99)) < 6) continue;
        const od = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
        const looseLipsInside = inEveningTavern && (o.intoxication || 0) >= 0.30 && world.isInsideTavern(o.x, o.y);
        if (od <= (looseLipsInside ? 42 : 28)) {
          const score = (looseLipsInside ? 35 : 0) - od;
          if (score > bestScore) {
            bestScore = score;
            target = o;
          }
        }
      }
      if (target) {
        this._profileTargetId = target.id;
        this._profileLockUntil = world.tickCount + 120;
      }
    }
    if (!target) {
      // Honest Sleuth stakes out a busy evening Tavern even before identifying a specific tipsy suspect
      if (inEveningTavern && world.countTavernPatrons && world.countTavernPatrons(npcs) >= 2 &&
          !world.isInsideTavern(this.x, this.y)) {
        const tvE = world.tavern;
        let eavesX = tvE.doorX;
        let eavesY = tvE.doorY;
        const spotsE = world.getTavernSeatSpots ? world.getTavernSeatSpots() : null;
        if (spotsE && spotsE.length > 0) {
          const sp = spotsE[this.id % spotsE.length];
          eavesX = sp[0];
          eavesY = sp[1];
        } else if (world.inBounds(tvE.doorX, tvE.doorY - 1) && world.isInsideTavern(tvE.doorX, tvE.doorY - 1)) {
          eavesX = tvE.doorX;
          eavesY = tvE.doorY - 1;
        }
        if (this.moveToward(world, eavesX, eavesY)) {
          this.action = 'Eavesdropping in the Tavern';
          return true;
        }
      }
      if (allowLedgerFallback && hasCaseLedger && caseLedgerPos && analyzeAtCaseLedger()) return true;
      return false;
    }

    const traitId = this.getUnexposedDarkTrait(target);
    if (!traitId) return false;

    const dist = Math.abs(target.x - this.x) + Math.abs(target.y - this.y);
    if (dist > 4) {
      if (this.moveToward(world, target.x, target.y)) {
        this.action = (inEveningTavern && world.isInsideTavern(target.x, target.y))
          ? 'Eavesdropping in the Tavern'
          : `Observing ${target.name}'s habits`;
        return true;
      }
      return false;
    }
    const targetInTavernNow = Boolean(world.isInsideTavern && world.isInsideTavern(target.x, target.y));
    if (!targetInTavernNow && dist < 3) {
      let stepBack = null;
      let bestBackDist = dist;
      for (let d = 0; d < 4; d++) {
        const bx = this.x + DIRS_4[d][0];
        const by = this.y + DIRS_4[d][1];
        if (!world.inBounds(bx, by) || !this.canStepBetween(world, this.x, this.y, bx, by)) continue;
        const nd = Math.abs(target.x - bx) + Math.abs(target.y - by);
        if (nd > bestBackDist && nd <= 4) {
          bestBackDist = nd;
          stepBack = { x: bx, y: by };
        }
      }
      if (stepBack) {
        this.x = stepBack.x;
        this.y = stepBack.y;
        this.rx = stepBack.x;
        this.ry = stepBack.y;
      }
    }

    const looseLipsActive = Boolean(
      !isCorruptFixer && world.tavern && world.tavernEstateId > 0 &&
      (target.intoxication || 0) >= 0.30 &&
      world.isInsideTavern(target.x, target.y) &&
      world.isInsideTavern(this.x, this.y)
    );
    const profStep = looseLipsActive ? 0.50 : 0.25;
    this._profileProgress[target.id] = (this._profileProgress[target.id] || 0) + profStep;
    this.action = looseLipsActive ? 'Eavesdropping in the Tavern' : `Observing ${target.name}'s habits`;
    this._didStationaryWork = true;

    if (this._profileProgress[target.id] >= 1.0) {
      delete this._profileProgress[target.id];
      this._profileTargetId = 0;
      this._profileLockUntil = 0;
      this._lastExposeDay = world.day;
      const tDef = (Sim.TRAITS && Sim.TRAITS[traitId]) ? Sim.TRAITS[traitId] : { name: traitId };

      if (isCorruptFixer) {
        let taken = 0;
        let takenLabel = 'rations';
        const tributeKeys = [
          ['rations', 'rations'],
          ['smokedMeat', 'smoked meat'],
          ['smokedFish', 'smoked fish'],
          ['grain', 'grain'],
          ['berries', 'berries']
        ];
        for (let ki = 0; ki < tributeKeys.length && taken === 0; ki++) {
          const [key, label] = tributeKeys[ki];
          if ((target.inventory[key] || 0) > 0) {
            const g = Math.min(2, target.inventory[key]);
            target.inventory[key] = Math.max(0, target.inventory[key] - g);
            this.inventory[key] = (this.inventory[key] || 0) + g;
            taken = g;
            takenLabel = label;
          }
        }
        this._extortedTargets[target.id] = world.day;
        this._lastBlackmailTargetId = target.id;
        this._lastBlackmailTargetName = target.name;
        this._lastBlackmailTrait = traitId;
        this._lastBlackmailDay = world.day;
        if (taken > 0) {
          target.adjustTrust(this.id, -0.25);
          this.action = `Extorting hush-tribute from ${target.name}`;
          this.say(`Nice little secret, ${target.name}. Keep the tribute flowing.`, 'warn', false);
          if (Sim.Logger) {
            Sim.Logger.record('FORENSICS', `Corrupt Fixer ✦ Sleuth ${this.name} blackmailed ${target.name} over hidden [${tDef.name}] (${taken} ${takenLabel})`, {
              subtype: 'blackmail_extortion',
              sleuth: this.name,
              sleuthId: this.id,
              target: target.name,
              targetId: target.id,
              trait: traitId,
              tribute: taken,
              tributeKind: takenLabel,
              pos: [this.x, this.y]
            }, world);
          }
        } else {
          target.adjustTrust(this.id, -0.30);
          target._blackmailDebtToId = this.id;
          this.action = `Extracting hush-favor from ${target.name}`;
          this.say(`You owe me a quiet favor, ${target.name}—don't forget it.`, 'warn', false);
          if (Sim.Logger) {
            Sim.Logger.record('FORENSICS', `Corrupt Fixer ✦ Sleuth ${this.name} blackmailed ${target.name} over hidden [${tDef.name}] (hush-favor debt)`, {
              subtype: 'blackmail_debt',
              sleuth: this.name,
              sleuthId: this.id,
              target: target.name,
              targetId: target.id,
              trait: traitId,
              tribute: 0,
              pos: [this.x, this.y]
            }, world);
          }
        }
      } else {
        if (!target.exposedDarkTraits) target.exposedDarkTraits = [];
        if (target.exposedDarkTraits.indexOf(traitId) === -1) target.exposedDarkTraits.push(traitId);
        target.exposedDarkDay = world.day;
        for (let ai = 0; ai < npcs.length; ai++) {
          const v = npcs[ai];
          if (!v || v === target || !v.alive || v.isOffMap || v.getStage() === 'Child') continue;
          v.adjustTrust(target.id, -0.20);
        }
        this.addJournal(world, `Exposed ${target.name}'s hidden [${tDef.name}] nature`);
        target.addJournal(world, `Secret [${tDef.name}] trait exposed by ✦ Sleuth ${this.name}`);
        this.say(`Beware ${target.name}—every habit points to a [${tDef.name}] nature!`, 'danger', true, `Exposed ${target.name}'s hidden dark trait!`);
        if (Sim.Logger) {
          Sim.Logger.record('FORENSICS', `✦ Sleuth ${this.name} exposed ${target.name}'s hidden [${tDef.name}] trait`, {
            subtype: 'dark_nature_exposed',
            sleuth: this.name,
            sleuthId: this.id,
            target: target.name,
            targetId: target.id,
            trait: traitId,
            pos: [this.x, this.y]
          }, world);
        }
        const emitLog = typeof log === 'function' ? log : world.log;
        if (emitLog) {
          emitLog(`PROFILED! \u2726 Sleuth ${this.name} exposed ${target.name}'s hidden [${tDef.name}] nature—Guards alerted & alibi shield stripped!`, 'crime', { pos: [target.x, target.y], npcId: target.id });
        }
      }
    }
    this.moveCooldown = 4;
    return true;
  },

  // --- v1.5.0: WEAPONS-CHECKED NON-LETHAL BAR BRAWLS & WATCHMAN DRUNK & DISORDERLY ARRESTS ---

  tryTriggerTavernBrawl(world, npcs, log = null) {
    if (this.isOffMapOrOut(world) || !world || !world.tavern || world.tavernEstateId <= 0) return false;
    if (this.isExiled || this.isCondemned || this.isImprisoned || this.getStage() === 'Child') return false;
    if (this.hasTrait('pacifist') || this.hasTrait('coward') || this.geniusRole === 'Sleuth') return false;
    if ((this.intoxication || 0) < 0.28 || this.combatTargetId > 0) return false;
    const thisDrankRecently = (this._lastAleDrinkTick || 0) > 0 && (world.tickCount - this._lastAleDrinkTick) <= 240;
    const hasAleEvidence = thisDrankRecently && ((world.tavernAle || 0) > 0 || (world.tickCount - this._lastAleDrinkTick) <= 180);
    if (!hasAleEvidence) return false;
    if (this.onCd(Sim.CD.TAVERN_BRAWL, world.tickCount) || this.onCd(Sim.CD.BRAWL_PACIFIED, world.tickCount)) return false;
    if (!world.isInsideTavern || !world.isInsideTavern(this.x, this.y)) return false;

    let opponent = null;
    let tavernkeepHere = null;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isExiled || o.getStage() === 'Child') continue;
      if (!world.isInsideTavern(o.x, o.y)) continue;
      if (o.calling === 'Tavernkeep') {
        tavernkeepHere = o;
        continue;
      }
      if (o.geniusRole === 'Sleuth') continue;
      if ((o.intoxication || 0) < 0.28 || o.combatTargetId > 0) continue;
      const oppDrankRecently = (o._lastAleDrinkTick || 0) > 0 && (world.tickCount - o._lastAleDrinkTick) <= 240;
      if (!oppDrankRecently || ((world.tavernAle || 0) <= 0 && (world.tickCount - o._lastAleDrinkTick) > 180)) continue;
      if (o.onCd(Sim.CD.TAVERN_BRAWL, world.tickCount) || o.onCd(Sim.CD.BRAWL_PACIFIED, world.tickCount)) continue;
      if (o.hasTrait('pacifist') || (o.isYieldingState && o.isYieldingState())) continue;
      if (world.isOnBrawlTruce && world.isOnBrawlTruce(this, o)) continue;

      const tr = this.getTrust(o.id);
      const lowFunBoost = ((this.fun ?? 65) < 25 || (o.fun ?? 65) < 25) ? 0.25 : 0;
      const clanFeud = (this.clanId > 0 && o.clanId > 0 && this.clanId !== o.clanId && tr <= (0.15 + lowFunBoost));
      const vengefulGrudge = (this.hasTrait('vengeful') || o.hasTrait('vengeful')) &&
        (this.vendettaTargetId === o.id || o.vendettaTargetId === this.id || tr <= (-0.10 + lowFunBoost));
      const brawlerFriction = (this.hasTrait('brawler') || o.hasTrait('brawler')) && tr <= (0.20 + lowFunBoost);
      if (tr <= (-0.20 + lowFunBoost) || clanFeud || vengefulGrudge || brawlerFriction) {
        opponent = o;
        break;
      }
    }
    if (!opponent) return false;

    // Give present Tavernkeep & active Entertainer a chance to defuse before punches fly
    let entertainerHere = false;
    for (let ei = 0; ei < npcs.length; ei++) {
      const en = npcs[ei];
      if (en && en.alive && en.calling === 'Entertainer' && (world.tickCount - (en._entPerfTick || -9999)) <= 12 &&
          world.isInsideTavern(en.x, en.y)) {
        entertainerHere = true;
        break;
      }
    }
    if (entertainerHere && Math.random() < 0.50) {
      this.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 140);
      opponent.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 140);
      return false;
    }
    if (tavernkeepHere && tavernkeepHere.id !== this.id && tavernkeepHere.id !== opponent.id) {
      const defuseChance = Math.min(
        0.75,
        0.35 + (tavernkeepHere.hasTrait('peacemaker') ? 0.22 : 0) + (tavernkeepHere.hasTrait('silver_tongued') ? 0.12 : 0)
      );
      if (Math.random() < defuseChance) {
        this.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 180);
        opponent.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 180);
        tavernkeepHere.action = 'Calming rowdy patrons';
        tavernkeepHere.say(`Settle down, ${this.name} and ${opponent.name}—keep your mugs on the table!`, 'social', false);
        return false;
      }
    }

    this.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 300);
    opponent.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 300);
    this._tavernBrawlCount = (this._tavernBrawlCount || 0) + 1;
    this._lastTavernBrawlTick = world.tickCount;
    this._tavernBrawlInstigator = true;
    opponent._tavernBrawlInstigator = false;

    this.combatTargetId = opponent.id;
    this.combatTimer = 55;
    this.isNonLethalBrawl = true;
    this.isTavernBrawl = true;
    this._lethalFightTargetId = 0;

    opponent.combatTargetId = this.id;
    opponent.combatTimer = 55;
    opponent.isNonLethalBrawl = true;
    opponent.isTavernBrawl = true;
    opponent._lethalFightTargetId = 0;

    if (world.stats) world.stats.tavernBrawls = (world.stats.tavernBrawls || 0) + 1;
    this.action = `Bar brawl with ${opponent.name}!`;
    opponent.action = `Bar brawl with ${this.name}!`;
    this.say(`Say that again after another mug, ${opponent.name}!!`, 'danger', true, 'Started a drunken bar brawl!');

    if (Sim.Logger) {
      Sim.Logger.record('DRAMA', `Drunken bar brawl between ${this.name} and ${opponent.name} inside the Mead Hall`, {
        subtype: 'tavern_brawl',
        instigator: this.name,
        instigatorId: this.id,
        opponent: opponent.name,
        opponentId: opponent.id,
        pos: [this.x, this.y]
      }, world);
    }
    let tbRes = null;
    if (this.resolveBrawl) {
      tbRes = this.resolveBrawl(world, npcs, opponent, { isTavern: true, lethal: false }, log);
    }
    if (world.stampCrimeHeat) world.stampCrimeHeat(this.x, this.y, 'medium');
    let brawlVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const bv = Sim.DVR.recordVignette(world, {
        category: 'tavern_brawl',
        headline: `Mead Hall Brawl: ${this.name} vs ${opponent.name}`,
        x: this.x,
        y: this.y,
        stageBackdrop: 'mead_hall',
        actor: this,
        target: opponent,
        isMutual: tbRes ? tbRes.isMutual : true,
        roundMask: tbRes ? tbRes.roundMask : 0,
        roundCount: tbRes ? tbRes.roundCount : 3,
        dmgLeft: tbRes ? tbRes.dmgLeft : 0,
        dmgRight: tbRes ? tbRes.dmgRight : 0,
        winnerSlot: tbRes ? tbRes.winnerSlot : 1,
        actorHpBefore: tbRes ? tbRes.actorHpBefore : Math.max(20, Math.round(this.hp || 100)),
        actorHpAfter: tbRes ? tbRes.actorHpAfter : Math.max(15, Math.round((this.hp || 100) - 10)),
        hpBefore: tbRes ? tbRes.targetHpBefore : Math.max(20, Math.round(opponent.hp || 100)),
        hpAfter: tbRes ? tbRes.targetHpAfter : Math.max(15, Math.round((opponent.hp || 100) - 22)),
        weaponUsed: 'ale_mug'
      });
      if (bv) brawlVigId = bv.id;
    }
    const emitLog = typeof log === 'function' ? log : world.log;
    if (emitLog) {
      emitLog(`BAR BRAWL! Tipsy ${this.name} and ${opponent.name} traded fists inside the Mead Hall at (${this.x},${this.y})!`, 'drama', { pos: [this.x, this.y], npcId: this.id, vignetteId: brawlVigId });
    }
    if ((world.hasActivePillory ? world.hasActivePillory() : (world._pillories && world._pillories.length > 0)) && world.initiateGaolArrest && !this.isImprisoned && !this.inPillory && !this.pendingPillory) {
      let watchNearby = null;
      for (let wi = 0; wi < npcs.length; wi++) {
        const wn = npcs[wi];
        if (!wn || !wn.alive || wn === this || wn.isOffMapOrOut(world) || wn.isImprisoned) continue;
        if (wn.calling === 'Watchman' && (Math.abs(wn.x - this.x) + Math.abs(wn.y - this.y)) <= 14) {
          watchNearby = wn;
          break;
        }
      }
      const officerOrKeep = watchNearby || tavernkeepHere;
      if (officerOrKeep && Math.random() < (watchNearby ? 0.88 : 0.72)) {
        world.initiateGaolArrest(this, 1, 'Drunk & Disorderly', officerOrKeep, npcs, log, { shortDetention: true, pilloryTicks: 420 });
      }
    }
    return true;
  },

  tryArrestTavernBrawler(world, npcs, log = null) {
    if (this.calling !== 'Watchman' || this.isOffMapOrOut(world)) return false;
    const hasPillory = Boolean(world.hasActivePillory ? world.hasActivePillory() : (world._pillories && world._pillories.length > 0));
    const canHold = Boolean((world.hasOpenGaolCell && world.hasOpenGaolCell(npcs)) || hasPillory);
    if (!world || !world.tavern || !canHold) return false;

    let suspect = null;
    let bestD = 999;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isExiled || o.isCondemned || o.inPillory || o.pendingPillory) continue;
      if (!o._tavernBrawlInstigator) continue;
      const activeBrawl = Boolean(o.isTavernBrawl && o.combatTargetId > 0);
      const sinceBrawl = world.tickCount - (o._lastTavernBrawlTick || -9999);
      const repeatRecent = (o._tavernBrawlCount || 0) >= 2 && sinceBrawl < 360;
      const firstPilloryRecent = hasPillory && sinceBrawl < 240;
      if (!activeBrawl && !repeatRecent && !firstPilloryRecent) continue;
      const nearTavern = world.isInsideTavern(o.x, o.y) ||
        (Math.abs(o.x - world.tavern.doorX) + Math.abs(o.y - world.tavern.doorY) <= 4);
      if (!nearTavern) continue;
      const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
      if (d <= 28 && d < bestD) {
        bestD = d;
        suspect = o;
      }
    }
    if (!suspect) return false;

    if (bestD > 2) {
      if (this.moveToward(world, suspect.x, suspect.y)) {
        this.action = `Halting disorderly brawl (${suspect.name})`;
        return true;
      }
      return false;
    }

    suspect._tavernBrawlInstigator = false;
    suspect._tavernBrawlCount = 0;
    suspect.isTavernBrawl = false;
    suspect.isNonLethalBrawl = false;
    suspect.combatTargetId = 0;
    suspect.combatTimer = 0;
    world.initiateGaolArrest(suspect, 1, 'Drunk & Disorderly', this, npcs, log, { shortDetention: true });
    if (suspect.inPillory) {
      this.action = `Locked ${suspect.name} in the Stocks`;
    } else if (suspect.pendingPillory) {
      this.action = `Cited ${suspect.name} for morning Stocks`;
    } else {
      this.action = suspect.detainedById === this.id
        ? `Escorting ${suspect.name} to Town Jail`
        : `Detained ${suspect.name} (Drunk & Disorderly)`;
      const emitLog = typeof log === 'function' ? log : world.log;
      if (emitLog) {
        emitLog(`SLEEP IT OFF! Guard ${this.name} apprehended disorderly brawler ${suspect.name} for the Town Jail (1 day).`, 'crime', { pos: [suspect.x, suspect.y], npcId: suspect.id });
      }
    }
    return true;
  }
  });

  // v1.1.9c: Defensive Outlands guard on Healer wound-triage locks
  const _origTryHealWounded = Sim.NPC.prototype.tryHealWounded;
  if (typeof _origTryHealWounded === 'function') {
    Sim.NPC.prototype.tryHealWounded = function tryHealWoundedGuarded(world, npcs, log) {
      if (this.isOffMapOrOut(world)) return false;
      if (this.healTargetId > 0 && npcs) {
        const pt = npcs[this.healTargetId - 1];
        if (!pt || pt.isOffMapOrOut(world) || pt.isImprisoned) {
          this.healTargetId = 0;
          this.healLockUntil = 0;
        }
      }
      return _origTryHealWounded.call(this, world, npcs, log);
    };
  }

  // v1.2.0: Wrap stepGriefAndMemorial (defined in npc_social.js) so cemetery, homestead, and pariah burials route through stepMemorialBurialV120!
  const _origStepGriefAndMemorial = Sim.NPC.prototype.stepGriefAndMemorial;
  if (typeof _origStepGriefAndMemorial === 'function') {
    Sim.NPC.prototype.stepGriefAndMemorial = function stepGriefAndMemorialV120(world, npcs, log) {
      const pmCheck = this.pendingMemorial;
      if (pmCheck && world && world.canBystanderBuryCorpse && !world.canBystanderBuryCorpse(this, pmCheck.name, npcs)) {
        const csCheck = world.getCorpseRecordByName ? world.getCorpseRecordByName(pmCheck.name) : null;
        if (csCheck && (csCheck.custodyStage === 'in_transit' || csCheck.custodyStage === 'autopsying' || csCheck.custodyStage === 'buried')) {
          this.pendingMemorial = null;
        }
        return false;
      }
      if (this.pendingMemorial && this.stepMemorialBurialV120 && this.stepMemorialBurialV120(world, npcs, log)) {
        return true;
      }
      const pm = this.pendingMemorial;
      if (pm && !pm.isPariah && !pm.wasCondemned && !pm.isExiled &&
          world && world.cemetery && world.findOpenCemeterySlot && world.findOpenCemeterySlot()) {
        return false;
      }
      const prevMemName = this.pendingMemorial ? this.pendingMemorial.name : '';
      const prevDeceasedId = this.pendingMemorial ? (this.pendingMemorial.deceasedId || 0) : 0;
      const handled = _origStepGriefAndMemorial.call(this, world, npcs, log);
      if (handled && this.applyGravetenderSublimation) {
        this.applyGravetenderSublimation(world);
      }
      if (handled && prevMemName && !this.pendingMemorial && world && world._activeCairns && world._activeCairns.length > 0) {
        const lastC = world._activeCairns[world._activeCairns.length - 1];
        if (lastC && world.inBounds(lastC.x, lastC.y)) {
          const ct = world.grid[lastC.y][lastC.x];
          if (ct && ct.memorialFor === prevMemName && !ct.burialKind) {
            ct.burialKind = 'wayside';
            if (ct.memorial && !ct.memorial.deceasedId && prevDeceasedId > 0) {
              ct.memorial.deceasedId = prevDeceasedId;
            }
          }
        }
      }
      return handled;
    };
  }
  Sim.NPC.prototype.seekAlternateShelterFromCorpse = function seekAlternateShelterFromCorpse(world, npcs, log = null, forSleep = false) {
    if (!world || this.isOffMapOrOut(world) || !world.inBounds(this.x, this.y)) return false;
    if (this.isExemptForActiveMootSession && this.isExemptForActiveMootSession(world, 0)) return false;
    this._warmingTarget = null;
    this._shelteringIndoors = false;
    const curTile = world.grid[this.y] && world.grid[this.y][this.x];
    const curRoomId = (curTile && curTile.isIndoors) ? (curTile.roomId || 0) : 0;
    const isBloodiedRoom = (rid) => rid > 0 && Boolean(world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(rid));
    // 0. Prefer an unbloodied wing room inside our own multi-room estate before fleeing town
    if (this.homeRoomId > 0 && this.findHomeTile) {
      const altWing = this.findHomeTile(world, forSleep ? 'sleep' : 'shelter');
      const altWT = (altWing && world.inBounds(altWing.x, altWing.y)) ? world.grid[altWing.y][altWing.x] : null;
      if (altWing && altWT && altWT.roomId > 0 && altWT.roomId !== curRoomId && !isBloodiedRoom(altWT.roomId) &&
          !this.isTargetBlacklisted(world, altWing.x, altWing.y)) {
        if (this.moveToward(world, altWing.x, altWing.y)) {
          this.setActivityLock('blood_shelter', world.tickCount + 120, altWing.x, altWing.y, 'blood_shelter');
          this._activeIntentTag = 'corpse_evac';
          this.action = 'Seeking shelter away from bloodied room';
          return true;
        }
      }
    }
    // 1. Civic Mead Hall / Tavern shelter (skip if the Mead Hall itself has a bloodied violent corpse!)
    const tavernHasBlood = Boolean(world.tavernEstateId > 0 && world.estateHasBloodiedCorpse && world.estateHasBloodiedCorpse(world.tavernEstateId));
    if (!tavernHasBlood && world.tavern && world.tavernEstateId > 0 && world.inBounds(world.tavern.doorX, world.tavern.doorY)) {
      const tv = world.tavern;
      const isDoorHere = Boolean(curTile && curTile.type && ((Sim.isAnyDoorTile && Sim.isAnyDoorTile(curTile.type)) || curTile.type.isDoor));
      const trulyInsideTavern = Boolean(curTile && curTile.isIndoors && !isDoorHere && world.isInsideTavern && world.isInsideTavern(this.x, this.y));

      // Zero-alloc interior target picker: prefer walkable indoor tile next to Mead Hall hearth, then seat spot, then indoor door neighbor
      let shelterX = -1;
      let shelterY = -1;
      const dirs = (Sim.NPCHelpers && Sim.NPCHelpers.DIRS_4) || null;
      if (tv.hearthX >= 0 && tv.hearthY >= 0 && dirs) {
        for (let di = 0; di < dirs.length; di++) {
          const nx = tv.hearthX + dirs[di][0];
          const ny = tv.hearthY + dirs[di][1];
          if (!world.inBounds(nx, ny)) continue;
          const nt = world.grid[ny][nx];
          if (!nt || !nt.isIndoors || !nt.type.walkable || nt.onFire || nt.type.isDoor) continue;
          if (this.isTargetBlacklisted(world, nx, ny)) continue;
          shelterX = nx;
          shelterY = ny;
          break;
        }
      }
      if (shelterX < 0 && world.getTavernSeatSpots) {
        const spots = world.getTavernSeatSpots();
        if (spots) {
          for (let si = 0; si < spots.length; si++) {
            const sx = spots[si][0];
            const sy = spots[si][1];
            if (!world.inBounds(sx, sy)) continue;
            const st = world.grid[sy][sx];
            if (!st || !st.isIndoors || !st.type.walkable || st.onFire || st.type.isDoor) continue;
            if (this.isTargetBlacklisted(world, sx, sy)) continue;
            shelterX = sx;
            shelterY = sy;
            break;
          }
        }
      }
      if (shelterX < 0 && dirs) {
        for (let di = 0; di < dirs.length; di++) {
          const nx = tv.doorX + dirs[di][0];
          const ny = tv.doorY + dirs[di][1];
          if (!world.inBounds(nx, ny)) continue;
          const nt = world.grid[ny][nx];
          if (!nt || !nt.isIndoors || !nt.type.walkable || nt.onFire || nt.type.isDoor) continue;
          if (this.isTargetBlacklisted(world, nx, ny)) continue;
          shelterX = nx;
          shelterY = ny;
          break;
        }
      }

      if (trulyInsideTavern) {
        if (this.warmth < 55 && tv.hearthX >= 0 && shelterX >= 0) {
          const distH = Math.max(Math.abs(this.x - tv.hearthX), Math.abs(this.y - tv.hearthY));
          if (distH > 2 && this.moveToward(world, shelterX, shelterY)) {
            this.setActivityLock('blood_shelter', world.tickCount + 120, shelterX, shelterY, 'blood_shelter');
            this.action = 'Warming up at the Mead Hall hearth';
            return true;
          }
        }
        this._targetX = -1;
        this._targetY = -1;
        this.setActivityLock('blood_shelter', world.tickCount + 120, this.x, this.y, 'blood_shelter');
        this.action = 'Sheltering at the Mead Hall';
        this._didStationaryWork = true;
        this.moveCooldown = 5;
        return true;
      }
      if (shelterX >= 0 && this.moveToward(world, shelterX, shelterY)) {
        this.setActivityLock('blood_shelter', world.tickCount + 120, shelterX, shelterY, 'blood_shelter');
        this._activeIntentTag = 'corpse_evac';
        this.action = 'Seeking shelter away from bloodied room';
        return true;
      }
    }
    // 2. Friendly Clan/allied hearth with no corpse in estate (never pick current tile or current bloodied room!)
    if (npcs) {
      let bestHearth = null;
      let bestD = 9999;
      for (let i = 0; i < npcs.length; i++) {
        const ally = npcs[i];
        if (!ally || ally === this || !ally.alive || ally.isOffMap || ally.homeRoomId <= 0) continue;
        if (ally.homeRoomId === curRoomId) continue;
        if (this.getTrust(ally.id) < 0.25) continue;
        const aEst = world.getEstateIdForRoom ? world.getEstateIdForRoom(ally.homeRoomId) : 0;
        if (aEst > 0 && world.estateHasBloodiedCorpse && world.estateHasBloodiedCorpse(aEst)) continue;
        if (!world.inBounds(ally.houseX, ally.houseY)) continue;
        if (ally.houseX === this.x && ally.houseY === this.y) continue;
        if (this.isTargetBlacklisted(world, ally.houseX, ally.houseY)) continue;
        const at = world.grid[ally.houseY] && world.grid[ally.houseY][ally.houseX];
        if (at && isBloodiedRoom(at.roomId)) continue;
        const d = Math.abs(ally.houseX - this.x) + Math.abs(ally.houseY - this.y);
        if (d < bestD && d <= 28) {
          bestD = d;
          bestHearth = { x: ally.houseX, y: ally.houseY };
        }
      }
      if (bestHearth) {
        if (bestD <= 1 && curRoomId > 0 && !isBloodiedRoom(curRoomId)) {
          this._targetX = -1;
          this._targetY = -1;
          this.setActivityLock('blood_shelter', world.tickCount + 120, bestHearth.x, bestHearth.y, 'blood_shelter');
          this.action = 'Sheltering at neighbor\'s hearth';
          this._didStationaryWork = true;
          this.moveCooldown = 5;
          return true;
        }
        if (this.moveAdjacentTo(world, bestHearth.x, bestHearth.y)) {
          this.setActivityLock('blood_shelter', world.tickCount + 120, bestHearth.x, bestHearth.y, 'blood_shelter');
          this._activeIntentTag = 'corpse_evac';
          this.action = 'Seeking shelter away from bloodied room';
          return true;
        }
      }
    }
    // 3. Step outside onto an exterior tile unless lethal freeze (< -12C) with no alternate shelter
    if (world.ambientTemp < -12) {
      const altOwn = this.findHomeTile ? this.findHomeTile(world, forSleep ? 'sleep' : 'shelter') : null;
      const altTile = (altOwn && world.inBounds(altOwn.x, altOwn.y)) ? world.grid[altOwn.y][altOwn.x] : null;
      const altValid = Boolean(
        altOwn && altTile &&
        (altOwn.x !== this.x || altOwn.y !== this.y) &&
        altTile.roomId !== curRoomId &&
        !isBloodiedRoom(altTile.roomId) &&
        !this.isTargetBlacklisted(world, altOwn.x, altOwn.y)
      );
      if (altValid && this.moveToward(world, altOwn.x, altOwn.y)) {
        this._activeIntentTag = 'corpse_evac';
        this.action = 'Seeking shelter away from bloodied room';
        return true;
      }
      if (this.adjustPsyche && (world.tickCount % 15 === 0)) {
        this.adjustPsyche(-1.5, 'corpse');
      }
      this._targetX = -1;
      this._targetY = -1;
      this.action = 'Enduring corpse dread in the freeze';
      this._didStationaryWork = true;
      this.moveCooldown = 5;
      return true;
    }
    if (curTile && (curTile.isIndoors || curTile.type.isDoor) &&
        this.stepExitIndoorsFirst && this.stepExitIndoorsFirst(world, 'Seeking shelter away from bloodied room')) {
      this._activeIntentTag = 'corpse_evac';
      return true;
    }
    return false;
  };

  Sim.NPC.prototype.handleIndoorCorpseHorror = function handleIndoorCorpseHorror(world, npcs, log = null) {
    if (!world || !world.getBloodiedCorpseInRoom || this.isOffMapOrOut(world)) return false;
    if (!world.inBounds(this.x, this.y)) return false;
    const cur = world.grid[this.y][this.x];
    if (!cur || !cur.isIndoors || cur.roomId <= 0) return false;
    // Quietly mark peaceful natural & bloodless poison corpses discovered without triggering bloodied-room panic!
    if (world.getUnburiedCorpseInRoom) {
      const anyCs = world.getUnburiedCorpseInRoom(cur.roomId);
      if (anyCs && anyCs.isNaturalCorpse && !anyCs.discovered) {
        anyCs.discovered = true;
        if (!anyCs.custodyStage || anyCs.custodyStage === 'undiscovered') {
          anyCs.custodyStage = 'awaiting_pickup';
        }
      } else if (anyCs && anyCs.woundType === 'poison' && !anyCs.discovered && !anyCs.bodyRemoved) {
        anyCs.discovered = true;
        if (!anyCs.custodyStage || anyCs.custodyStage === 'undiscovered') {
          const hasInsp = world.hasReachableInspectorForScene ? world.hasReachableInspectorForScene(anyCs.x, anyCs.y, npcs) : false;
          anyCs.custodyStage = hasInsp ? 'reported' : 'awaiting_pickup';
          const cObj = world.openMurderCase(anyCs);
          if (cObj) cObj.custodyStage = anyCs.custodyStage;
          if (anyCs.custodyStage === 'reported' && world.reportToWatch) {
            world.reportToWatch(this, null, 'crime_scene', anyCs.x, anyCs.y, npcs, log, anyCs.id);
          }
          if (world.broadcastMurderDiscovery) world.broadcastMurderDiscovery(anyCs, npcs, this);
          if (log) {
            log(`UNWOUNDED DEATH FOUND! ${this.name} found ${anyCs.victimName} lifeless indoors at (${anyCs.x},${anyCs.y}) with no blood—awaiting Undertaker toxicology!`, 'crime', { pos: [anyCs.x, anyCs.y], npcId: this.id });
          }
        }
      }
    }
    if (this.isSpecialGuest && Sim.SpecialAbilities && Sim.SpecialAbilities.isCorpseTraumaImmune(this)) return false;
    const cs = world.getBloodiedCorpseInRoom(cur.roomId);
    if (!cs) return false;
    if (this.hasTrait('bloodthirsty') || this.hasTrait('cold_blooded')) return false;
    if (this.myMurderCases && this.myMurderCases[cs.id]) return false;
    if (this.calling === 'Gravetender') return false;
    if (this._activeIntentTag === 'scrub_blood') return false;
    if (this.pendingMemorial && this.pendingMemorial.name === cs.victimName) return false;
    if (this.investigatingTimer > 0 || this._activeIntentTag === 'investigate_crime' || this._arrivedIntentTag === 'investigate_crime') {
      return false;
    }
    if (this.isRoomBloodiedForMe && !this.isRoomBloodiedForMe(world, cur.roomId)) {
      return false;
    }
    if (this.isExemptForActiveMootSession && this.isExemptForActiveMootSession(world, cur.roomId)) {
      return false;
    }
    const isCaseInvestigator = this.calling === 'Watchman' || this.geniusRole === 'Sleuth' ||
      this.hasTrait('inquisitor') || this.getStage() === 'Elder' || this.dna.caution > 0.60;
    if (isCaseInvestigator && world.activeCases) {
      for (let i = 0; i < world.activeCases.length; i++) {
        const c = world.activeCases[i];
        if (!c || c.resolved) continue;
        const sameScene = (c.id === cs.caseId) || (c.id === cs.id) || (Math.abs(c.x - cs.x) + Math.abs(c.y - cs.y) <= 2);
        if (!sameScene) continue;
        const needsSecuring = (this.calling === 'Watchman' || this.geniusRole === 'Sleuth') &&
          c.crimeType !== 'arson' && (cs.custodyStage === 'reported' || cs.custodyStage === 'scene_secured');
        if (!c.investigatedBy[this.id] || needsSecuring) {
          return false;
        }
      }
    }
    this.isSleeping = false;
    if (!this._panickedCorpseIds) this._panickedCorpseIds = Object.create(null);
    if (!this._panickedCorpseIds[cs.id]) {
      this._panickedCorpseIds[cs.id] = true;
      const wasUndiscovered = !cs.discovered;
      cs.discovered = true;
      if (wasUndiscovered || !cs.custodyStage || cs.custodyStage === 'undiscovered') {
        if (cs.killerId > 0 && !cs.isNaturalCorpse) {
          const hasInsp = world.hasReachableInspectorForScene ? world.hasReachableInspectorForScene(cs.x, cs.y, npcs) : false;
          cs.custodyStage = hasInsp ? 'reported' : 'awaiting_pickup';
          const cObj = world.openMurderCase(cs);
          if (cObj) cObj.custodyStage = cs.custodyStage;
          if (cs.custodyStage === 'reported' && world.reportToWatch) {
            world.reportToWatch(this, null, 'crime_scene', cs.x, cs.y, npcs, log, cs.id);
          }
          if (world.broadcastMurderDiscovery) world.broadcastMurderDiscovery(cs, npcs, this);
          if (log) {
            log(`CRIME SCENE FOUND! ${this.name} discovered ${cs.victimName} murdered indoors at (${cs.x},${cs.y})—the village opens an investigation!`, 'crime', { pos: [cs.x, cs.y], npcId: this.id });
          }
        } else {
          cs.custodyStage = 'awaiting_pickup';
        }
      }
      if (this.adjustPsyche) this.adjustPsyche(-12, 'corpse');
      this.say(`Horrified! ${cs.victimName}'s body is in here!`, 'danger', true, 'Horrified by corpse indoors!');
    }
    // Never trap an NPC in an inner annex wing while they are already walking outward toward an exterior destination!
    if (this.exitTarget && world.tickCount < this.exitTarget.expireTick) {
      return false;
    }
    if (this.journeyLock && world.inBounds(this.journeyLock.tx, this.journeyLock.ty)) {
      const destT = world.grid[this.journeyLock.ty][this.journeyLock.tx];
      if (destT && !destT.isIndoors && !Sim.isAnyDoorTile(destT.type)) {
        return false;
      }
    }
    this._workPostUntil = 0;
    if (this.clearActivityLock && this._actLockDomain === 'healer_post') {
      this.clearActivityLock('healer_post');
      this.extendCd(Sim.CD.APOTHECARY_POST, world.tickCount + 180);
    }
    if (this.setActivityLock) {
      this.setActivityLock('blood_shelter', world.tickCount + 90);
    }
    return this.seekAlternateShelterFromCorpse(world, npcs, log, this.isSleepHour ? this.isSleepHour(world) : false);
  };

  // --- v2.0.0a: SECRET SOCIETY OPERATIONS (SYNDICATE & CULT) ---

  Sim.NPC.prototype.tryRecruitSocietyMember = function tryRecruitSocietyMember(world, npcs, log) {
    if (!world || !npcs || this.societyId <= 0 || this.isExiled || this.isImprisoned || this.inLodging) return false;
    if (world.isNearBoardingHallZone && world.isNearBoardingHallZone(this.x, this.y, 3)) return false;
    if (this.onCd(Sim.CD.SOCIETY, world.tickCount)) return false;
    const soc = world.getSocietyById ? world.getSocietyById(this.societyId) : null;
    if (!soc || !soc.active || soc.memberIds.length >= 6) return false;
    const isCultCharisma = soc.type === 'cult' && (this.specialGuestId === 'james_jonah' || this.specialGuestId === 'chuck_mason');
    if (!isCultCharisma && this.societyRank !== 'leader' && Math.random() >= 0.35) return false;

    let bestTarget = null;
    let bestScore = -1;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.isSleeping || o.inLodging) continue;
      if (world.isNearBoardingHallZone && world.isNearBoardingHallZone(o.x, o.y, 3)) continue;
      if (o.societyId > 0 || o.getStage() !== 'Adult') continue;
      if (o.hasTrait && o.hasTrait('pacifist')) continue;
      if (o.geniusRole === 'Sleuth' && !(o.isBornCorruptGenius && o.isBornCorruptGenius())) continue;
      const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
      if (d > 6) continue;

      let sc = 0;
      if (soc.type === 'syndicate') {
        if (o.isBornCorruptGenius && o.isBornCorruptGenius()) sc += 40;
        if (o.hasTrait) {
          if (o.hasTrait('covetous')) sc += 25;
          if (o.hasTrait('poacher')) sc += 22;
          if (o.hasTrait('hoarder')) sc += 16;
          if (o.hasTrait('brawler')) sc += 14;
          if (o.hasTrait('silver_tongued')) sc += 18;
          if (o.hasTrait('cold_blooded')) sc += 14;
        }
        if (o.isCommonfolk) sc += 10;
      } else {
        if (o.hasTrait) {
          if (o.hasTrait('zealot')) sc += 28;
          if (o.hasTrait('doomsayer')) sc += 24;
          if (o.hasTrait('bloodthirsty')) sc += 22;
          if (o.hasTrait('pyromaniac')) sc += 20;
          if (o.hasTrait('recluse')) sc += 14;
          if (o.hasTrait('paranoid')) sc += 12;
        }
        if ((o.psyche || 70) < 56) sc += 18;
        if (o.isCommonfolk) sc += 10;
      }
      sc += Math.round((this.getTrust ? this.getTrust(o.id) : 0) * 10);
      if (isCultCharisma) sc += 14;
      if (sc >= 10 && sc > bestScore) {
        bestScore = sc;
        bestTarget = o;
      }
    }
    if (!bestTarget) return false;
    if (world.inductSocietyMember && world.inductSocietyMember(soc, bestTarget, this, npcs, log)) {
      this.setCd(Sim.CD.SOCIETY, world.tickCount + (isCultCharisma ? 180 : 360));
      if (!this.isCommonfolk) {
        this.say(soc.type === 'syndicate' ? 'Keep quiet and you share the take.' : 'Walk with us under the dark sky.', 'thought', false);
      }
      this.action = soc.type === 'syndicate' ? `Recruiting for ${soc.name}` : `Indoctrinating for ${soc.name}`;
      return true;
    }
    return false;
  };

  // v3.4.3: Clamp Syndicate contraband-fencing targets strictly inside unlocked frontier bounds
  Sim.NPC.prototype.findSyndicateFenceBorderTile = function findSyndicateFenceBorderTile(world, soc = null) {
    if (!world || !world.grid) return null;
    const ub = world.unlockedBounds || { minX: 2, minY: 2, maxX: world.w - 2, maxY: world.h - 2 };
    const minX = Math.max(1, ub.minX | 0);
    const minY = Math.max(1, ub.minY | 0);
    const maxX = Math.min(world.w - 1, ub.maxX | 0);
    const maxY = Math.min(world.h - 1, ub.maxY | 0);
    if (minX >= maxX - 2 || minY >= maxY - 2) return null;

    const isValidFenceTile = (cx, cy) => {
      if (!world.inBounds(cx, cy)) return false;
      if (cx < minX || cx >= maxX || cy < minY || cy >= maxY) return false;
      if (world.isTileUnlocked && !world.isTileUnlocked(cx, cy)) return false;
      const t = world.grid[cy][cx];
      if (!t || t.frontierLocked || t.onFire || t.isIndoors) return false;
      return world.isTileWalkable(t) && (!this.isPassableForPath || this.isPassableForPath(t));
    };

    if (soc && world.inBounds(soc.hqX, soc.hqY)) {
      const hqNearBorder =
        soc.hqX <= minX + 4 || soc.hqX >= maxX - 5 ||
        soc.hqY <= minY + 4 || soc.hqY >= maxY - 5;
      if (hqNearBorder && isValidFenceTile(soc.hqX, soc.hqY)) {
        return { x: soc.hqX, y: soc.hqY };
      }
    }

    const clampX = Math.max(minX + 1, Math.min(maxX - 2, this.x | 0));
    const clampY = Math.max(minY + 1, Math.min(maxY - 2, this.y | 0));
    const edges = [
      { id: 0, d: clampX - (minX + 1) },
      { id: 1, d: (maxX - 2) - clampX },
      { id: 2, d: clampY - (minY + 1) },
      { id: 3, d: (maxY - 2) - clampY }
    ];
    edges.sort((a, b) => a.d - b.d);

    for (let ei = 0; ei < 4; ei++) {
      const edge = edges[ei].id;
      for (let inward = 0; inward <= 3; inward++) {
        for (let off = 0; off <= 4; off++) {
          const signs = off === 0 ? 1 : 2;
          for (let si = 0; si < signs; si++) {
            const delta = si === 0 ? off : -off;
            let cx = clampX;
            let cy = clampY;
            if (edge === 0) { cx = minX + 1 + inward; cy = clampY + delta; }
            else if (edge === 1) { cx = maxX - 2 - inward; cy = clampY + delta; }
            else if (edge === 2) { cx = clampX + delta; cy = minY + 1 + inward; }
            else { cx = clampX + delta; cy = maxY - 2 - inward; }
            if (isValidFenceTile(cx, cy)) return { x: cx, y: cy };
          }
        }
      }
    }
    return null;
  };

  Sim.NPC.prototype.stepSyndicateDuty = function stepSyndicateDuty(world, npcs, log) {
    if (!world || !npcs || this.societyId <= 0 || this.societyType !== 'syndicate' || this.isExiled || this.isImprisoned) return false;
    if (this.hunger < 38 || this.warmth < 38) return false;
    const soc = world.getSocietyById ? world.getSocietyById(this.societyId) : null;
    if (!soc || !soc.active) return false;

    const checkExposedAt = (reason) => {
      const lit = world.getLightLevelAt ? world.getLightLevelAt(this.x, this.y) : 0;
      const rad = lit > 0 ? 4 : 2;
      for (let i = 0; i < npcs.length; i++) {
        const w = npcs[i];
        if (!w || w === this || !w.alive || w.isOffMapOrOut(world) || w.isSleeping || w.isImprisoned || w.getStage() === 'Child') continue;
        if (w.societyId === soc.id) continue;
        if ((Math.abs(w.x - this.x) + Math.abs(w.y - this.y)) <= rad) {
          if (world.exposeSocietyMember) world.exposeSocietyMember(this, w, reason, log);
          return w;
        }
      }
      return null;
    };

    // A. Outlands Contraband Fencing (stash >= 8 -> smuggle iron_blade / leather_jerkin / Outlands poisonVial)
    const canSmuggleStash = (soc.stash || 0) >= 8 &&
                            (world.day - (soc.lastFenceDay || -99)) >= 1 &&
                            world.tickCount >= (this._syndFenceCooldownUntil || 0);
    const canTruceDeal = !canSmuggleStash && this.societyRank === 'leader' && world.outlands && world.outlands.length > 0 &&
                         (world.day - (soc.lastFenceDay || -99)) >= 2;
    if (canSmuggleStash && world.inBounds(soc.hqX, soc.hqY)) {
      const fenceDest = this.findSyndicateFenceBorderTile(world, soc);
      if (!fenceDest) {
        this._syndFenceCooldownUntil = world.tickCount + 300;
        this.setCd(Sim.CD.SOCIETY, world.tickCount + 300);
        return false;
      }
      const destX = fenceDest.x;
      const destY = fenceDest.y;
      const d = Math.abs(this.x - destX) + Math.abs(this.y - destY);
      if (d > 3) {
        if (this.moveToward(world, destX, destY)) {
          this.action = `Smuggling contraband (${soc.name})`;
          return true;
        }
        this._syndFenceCooldownUntil = world.tickCount + 300;
        this.setCd(Sim.CD.SOCIETY, world.tickCount + 300);
        return false;
      } else {
        soc.stash -= 8;
        soc.lastFenceDay = world.day;
        soc.fencedDeals = (soc.fencedDeals || 0) + 1;
        soc.smuggledGearCount = (soc.smuggledGearCount || 0) + 1;
        world._syndicateExileTruceUntil = world.tickCount + 2520;
        let smuggledItem = '';
        if (this.tool !== 'iron_blade' || (soc.ironBlades || 0) === 0) {
          if (this.tool !== 'iron_blade') this.tool = 'iron_blade';
          else soc.ironBlades = (soc.ironBlades || 0) + 1;
          smuggledItem = 'iron_blade';
        } else if (!this.armor || this.armor === 'none' || (soc.leatherArmors || 0) === 0) {
          if (!this.armor || this.armor === 'none') this.armor = 'leather_jerkin';
          else soc.leatherArmors = (soc.leatherArmors || 0) + 1;
          smuggledItem = 'leather_jerkin';
        } else {
          soc.poisonVials = (soc.poisonVials || 0) + 1;
          smuggledItem = 'poisonVial';
        }
        this.setCd(Sim.CD.SOCIETY, world.tickCount + 300);
        if (world.stampCrimeHeat) world.stampCrimeHeat(this.x, this.y, 'low');
        checkExposedAt('caught_at_dead_drop');
        const smuggledLabel = Sim.formatItemName ? Sim.formatItemName(smuggledItem) : smuggledItem.replace(/_/g, ' ');
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const cfv = Sim.DVR.recordVignette(world, {
            category: 'underworld',
            subtype: 'contraband_fenced',
            subMode: 'contraband',
            badgeText: 'SMUGGLING',
            stageBackdrop: 'forest',
            targetProp: 'contraband_crate',
            headline: `Smuggled ${smuggledLabel} (${soc.name})`,
            x: this.x,
            y: this.y,
            actor: this,
            weaponUsed: smuggledItem === 'poisonVial' ? 'poison_vial' : 'iron_blade',
            stolenItems: smuggledLabel,
            verdict: 'CONTRABAND'
          });
          const emitCf = typeof log === 'function' ? log : world.log;
          if (cfv && cfv.id > 0 && emitCf) {
            emitCf(`SMUGGLING! ${this.name} fenced contraband (${smuggledLabel}) at the valley border!`, 'crime', { pos: [this.x, this.y], npcId: this.id, vignetteId: cfv.id });
          }
        }
        if (Sim.Logger) {
          Sim.Logger.record('SOCIETY', `${this.name} fenced 8 stash at the valley border to smuggle ${smuggledLabel} for "${soc.name}"`, {
            subtype: 'contraband_fenced',
            societyId: soc.id,
            name: soc.name,
            actor: this.name,
            actorId: this.id,
            item: smuggledLabel,
            origin: 'outlands',
            poisonBrewedById: 0,
            stashRemaining: soc.stash
          }, world);
        }
        this.action = `Smuggled ${smuggledLabel} (${soc.name})`;
        return true;
      }
    } else if (canTruceDeal && world.inBounds(soc.hqX, soc.hqY)) {
      const d = Math.abs(this.x - soc.hqX) + Math.abs(this.y - soc.hqY);
      if (d > 2) {
        if (this.moveToward(world, soc.hqX, soc.hqY)) {
          this.action = `Meeting Outlands fence (${soc.name})`;
          return true;
        }
      } else {
        soc.lastFenceDay = world.day;
        soc.fencedDeals = (soc.fencedDeals || 0) + 1;
        soc.ironBlades = (soc.ironBlades || 0) + 1;
        if (Math.random() < 0.5) soc.poisonVials = (soc.poisonVials || 0) + 1;
        world._syndicateExileTruceUntil = world.tickCount + 2520;
        this.setCd(Sim.CD.SOCIETY, world.tickCount + 300);
        if (world.stampCrimeHeat) world.stampCrimeHeat(this.x, this.y, 'low');
        checkExposedAt('caught_at_dead_drop');
        if (Sim.Logger) {
          Sim.Logger.record('SOCIETY', `${this.name} fenced contraband with Outlands exiles for "${soc.name}"`, {
            subtype: 'fenced_deal',
            societyId: soc.id,
            name: soc.name,
            actor: this.name,
            actorId: this.id,
            ironBlades: soc.ironBlades,
            poisonVials: soc.poisonVials
          }, world);
        }
        this.action = `Banking fenced contraband (${soc.name})`;
        return true;
      }
    }

    // A2. Tribunal Tampering / Witness Payoff (Kingpin spends 5 stash)
    if (this.societyRank === 'leader' && (soc.stash || 0) >= 5 &&
        world.trySyndicateTribunalTampering && world.trySyndicateTribunalTampering(soc, this, npcs, log)) {
      this.setCd(Sim.CD.SOCIETY, world.tickCount + 300);
      this.action = `Bribing trial witness (${soc.name})`;
      return true;
    }

    // B. High-Tier Shakedowns (2-3 high-value items from pockets/stations + enforceable syndicateDebt)
    if ((soc.lastExtortDay || 0) < world.day && !this.inLodging &&
        !(world.isNearBoardingHallZone && world.isNearBoardingHallZone(this.x, this.y, 3))) {
      let victim = null;
      let hasAnyRenovatedEstate = Boolean(world._hasTier3Manor);
      if (!hasAnyRenovatedEstate && world.estates) {
        for (let ei = 0; ei < world.estates.length; ei++) {
          const eChk = world.estates[ei];
          if (eChk && !Sim.isCivicEstate(eChk) && (eChk.renovationTier || 1) >= 2) {
            hasAnyRenovatedEstate = true;
            break;
          }
        }
      }
      if (hasAnyRenovatedEstate) {
        let bestScore = -9999;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.isSleeping || o.inLodging) continue;
          if (world.isNearBoardingHallZone && world.isNearBoardingHallZone(o.x, o.y, 3)) continue;
          if (o.onCd(Sim.CD.EXTORTED, world.tickCount)) continue;
          if (o.societyId === soc.id || o.getStage() === 'Child') continue;
          const oEst = (o.homeRoomId > 0 && world.getEstateByRoomId) ? world.getEstateByRoomId(o.homeRoomId) : null;
          const oRenTier = (oEst && !Sim.isCivicEstate(oEst)) ? (oEst.renovationTier || 1) : 1;
          const isStdTarget = o.calling === 'Provisioner' || o.calling === 'Tavernkeep' || o.isCommonfolk;
          if (!isStdTarget && oRenTier < 2) continue;
          if ((o.petId || 0) > 0 && Sim.Pets && Sim.Pets.isProtectedByIntimidate(world, o, npcs)) continue;
          const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
          if (d > (oRenTier >= 2 ? 7 : 5)) continue;
          const sc = (oRenTier >= 3 ? 30 : (oRenTier >= 2 ? 15 : 0)) - d;
          if (sc > bestScore) { bestScore = sc; victim = o; }
        }
      } else {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.isSleeping || o.inLodging) continue;
          if (world.isNearBoardingHallZone && world.isNearBoardingHallZone(o.x, o.y, 3)) continue;
          if (o.onCd(Sim.CD.EXTORTED, world.tickCount)) continue;
          if (o.societyId === soc.id || o.getStage() === 'Child') continue;
          if (o.calling !== 'Provisioner' && o.calling !== 'Tavernkeep' && !o.isCommonfolk) continue;
          if ((o.petId || 0) > 0 && Sim.Pets && Sim.Pets.isProtectedByIntimidate(world, o, npcs)) continue;
          const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
          if (d <= 5) { victim = o; break; }
        }
      }
      if (victim) {
        soc.lastExtortDay = world.day;
        soc.extortions = (soc.extortions || 0) + 1;
        world.stats.societyExtortions = (world.stats.societyExtortions || 0) + 1;
        victim.setCd(Sim.CD.EXTORTED, world.tickCount + 2520);
        let itemsTaken = 0;
        let stashGain = 0;
        const takenParts = [];
        const takePocket = (key, value, label) => {
          while (itemsTaken < 3 && (victim.inventory[key] || 0) > 0) {
            victim.inventory[key] = Math.max(0, (victim.inventory[key] || 0) - 1);
            this.inventory[key] = (this.inventory[key] || 0) + 1;
            itemsTaken++;
            stashGain += value;
            takenParts.push(label);
          }
        };
        takePocket('smokedMeat', 2, 'smokedMeat');
        takePocket('poultice', 2, 'poultice');
        takePocket('curedLeather', 2, 'curedLeather');
        takePocket('grain', 2, 'grain');
        takePocket('rations', 1, 'ration');
        if (itemsTaken < 3 && victim.calling === 'Tavernkeep' && (world.tavernAle || 0) >= 2) {
          world.tavernAle -= 2;
          itemsTaken += 2;
          stashGain += 3;
          takenParts.push('2x ale');
        }
        // Skim nearby non-member estate larder / curing rack if pockets were light
        if (itemsTaken < 2 && world._storageTiles && world._storageTiles.length > 0) {
          for (let si = 0; si < world._storageTiles.length && itemsTaken < 3; si++) {
            const ref = world._storageTiles[si];
            if (!ref || !world.inBounds(ref.x, ref.y)) continue;
            if (Math.abs(ref.x - victim.x) + Math.abs(ref.y - victim.y) > 6) continue;
            const stTile = world.grid[ref.y][ref.x];
            if (!stTile || stTile.onFire || !stTile.storage) continue;
            const st = stTile.storage;
            const stOwner = st.ownerId > 0 ? npcs[st.ownerId - 1] : null;
            if (stOwner && stOwner.societyId === soc.id) continue;
            const skimKey = (k, val, lbl) => {
              while (itemsTaken < 3 && (st[k] || 0) > 0) {
                st[k]--;
                itemsTaken++;
                stashGain += val;
                takenParts.push(lbl);
              }
            };
            skimKey('smokedMeat', 2, 'smokedMeat');
            skimKey('curedLeather', 2, 'curedLeather');
            skimKey('grain', 2, 'grain');
            skimKey('rations', 1, 'ration');
          }
        }
        if (itemsTaken === 0 && (victim.inventory.berries || 0) > 0) {
          victim.inventory.berries = Math.max(0, (victim.inventory.berries || 0) - 1);
          this.inventory.berries = (this.inventory.berries || 0) + 1;
          itemsTaken++;
          stashGain += 1;
          takenParts.push('berries');
        }
        let takenSummary = '';
        if (itemsTaken > 0) {
          soc.stash = (soc.stash || 0) + stashGain;
          takenSummary = Sim.formatItemList ? Sim.formatItemList(takenParts) : takenParts.join(', ');
        } else {
          victim.syndicateDebt = (victim.syndicateDebt || 0) + 2;
          takenSummary = 'debt';
        }
        if (world.stampCrimeHeat) world.stampCrimeHeat(this.x, this.y, 'medium');
        if (victim.adjustTrust) victim.adjustTrust(this.id, -0.22);
        this.setCd(Sim.CD.SOCIETY, world.tickCount + 260);
        const extortSpotter = checkExposedAt('caught_extorting');
        if (extortSpotter && (world.hasActivePillory ? world.hasActivePillory() : (world._pillories && world._pillories.length > 0)) &&
            !this.isImprisoned && !this.inPillory && !this.pendingPillory && world.initiateGaolArrest) {
          world.initiateGaolArrest(this, 1, 'petty extortion', extortSpotter, npcs, log, { shortDetention: true, pilloryTicks: 380 });
        }
        if (!this.isCommonfolk) {
          this.say(itemsTaken > 0
            ? `Quiet tribute keeps your shelves intact, ${victim.name}.`
            : `Remember what you owe us, ${victim.name}.`, 'danger', false);
        }
        if (Sim.Logger) {
          Sim.Logger.record('SOCIETY', `${this.name} extorted ${victim.name} for "${soc.name}" (${takenSummary})`, {
            subtype: 'syndicate_extortion',
            societyId: soc.id,
            name: soc.name,
            actor: this.name,
            actorId: this.id,
            victim: victim.name,
            victimId: victim.id,
            taken: takenSummary,
            stashGain,
            stash: soc.stash || 0,
            syndicateDebt: victim.syndicateDebt || 0,
            pos: [this.x, this.y]
          }, world);
        }
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const exv = Sim.DVR.recordVignette(world, {
            category: 'extortion',
            subtype: 'extortion',
            badgeText: 'EXTORTION',
            targetProp: 'none',
            headline: `Shakedown: ${this.name} Extorted ${victim.name}`,
            x: this.x,
            y: this.y,
            actor: this,
            target: victim,
            stolenItems: takenSummary,
            weaponUsed: (takenSummary && /ale/i.test(takenSummary)) ? 'ale_mug' : 'stolen_loot'
          });
          const emitEx = typeof log === 'function' ? log : world.log;
          if (exv && exv.id > 0 && emitEx) {
            emitEx(`EXTORTION! ${this.name} shook down ${victim.name} for ${takenSummary || 'tribute'}!`, 'crime', { pos: [this.x, this.y], npcId: this.id, vignetteId: exv.id });
          }
        }
        this.action = `Collecting tribute (${soc.name})`;
        return true;
      }
    }

    // B2. Enforceable Syndicate Debt Collection (larder seizure or non-lethal beating)
    if (!this.inLodging && !(world.isNearBoardingHallZone && world.isNearBoardingHallZone(this.x, this.y, 3))) {
      let debtor = null;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.inLodging) continue;
        if (o.societyId === soc.id || (o.syndicateDebt || 0) <= 0) continue;
        if (world.isNearBoardingHallZone && world.isNearBoardingHallZone(o.x, o.y, 3)) continue;
        debtor = o;
        break;
      }
      if (debtor) {
        const dEst = (debtor.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(debtor.homeRoomId) : 0;
        const dEstObj = (dEst > 0 && world.getEstateById) ? world.getEstateById(dEst) : null;
        const hasPrivateEstate = Boolean(!debtor.isCommonfolk && dEst > 0 && dEstObj && !dEstObj.isBoardingHall);
        let debtStore = null;
        let debtStoreX = -1;
        let debtStoreY = -1;
        if (hasPrivateEstate && world._storageTiles && world._storageTiles.length > 0) {
          for (let si = 0; si < world._storageTiles.length; si++) {
            const ref = world._storageTiles[si];
            if (!ref || !world.inBounds(ref.x, ref.y)) continue;
            if (world.isNearBoardingHallZone && world.isNearBoardingHallZone(ref.x, ref.y, 3)) continue;
            if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, ref.x, ref.y)) continue;
            const stTile = world.grid[ref.y][ref.x];
            if (!stTile || stTile.onFire || !stTile.storage) continue;
            if (stTile.isIndoors && stTile.roomId > 0 && world.rooms && world.rooms[stTile.roomId - 1] && world.rooms[stTile.roomId - 1].isBoardingHallRoom) continue;
            const st = stTile.storage;
            const matches = (st.ownerId === debtor.id) || (dEst > 0 && st.estateId === dEst);
            if (!matches) continue;
            if ((st.smokedMeat || 0) + (st.grain || 0) + (st.rations || 0) + (st.curedLeather || 0) > 0) {
              debtStore = st;
              debtStoreX = ref.x;
              debtStoreY = ref.y;
              break;
            }
          }
        }
        if (debtStore) {
          const sd = Math.abs(this.x - debtStoreX) + Math.abs(this.y - debtStoreY);
          if (sd <= 2) {
            let seized = 0;
            const seizeKey = (k, val) => {
              while (seized < debtor.syndicateDebt && (debtStore[k] || 0) > 0) {
                debtStore[k]--;
                seized++;
                soc.stash = (soc.stash || 0) + val;
              }
            };
            seizeKey('smokedMeat', 2);
            seizeKey('curedLeather', 2);
            seizeKey('grain', 2);
            seizeKey('rations', 1);
            if (seized > 0) {
              debtor.syndicateDebt = Math.max(0, debtor.syndicateDebt - seized);
              this.setCd(Sim.CD.SOCIETY, world.tickCount + 260);
              if (Sim.Logger) {
                Sim.Logger.record('SOCIETY', `${this.name} seized ${seized} items from ${debtor.name}'s pantry for owed debt ("${soc.name}")`, {
                  subtype: 'debt_collected',
                  mode: 'larder_seizure',
                  societyId: soc.id,
                  name: soc.name,
                  debtor: debtor.name,
                  debtorId: debtor.id,
                  seized,
                  remainingDebt: debtor.syndicateDebt,
                  stash: soc.stash || 0
                }, world);
              }
              this.action = `Seizing ${debtor.name}'s pantry debt (${soc.name})`;
              return true;
            }
          } else if (sd <= 14 && this.moveToward(world, debtStoreX, debtStoreY)) {
            this.action = `Collecting debt at ${debtor.name}'s pantry`;
            return true;
          }
        } else {
          const dd = Math.abs(this.x - debtor.x) + Math.abs(this.y - debtor.y);
          if (dd <= 4) {
            debtor.hp = Math.max(18, debtor.hp - 14);
            if (debtor.adjustPsyche) debtor.adjustPsyche(-10, 'personal');
            if (debtor.adjustTrust) debtor.adjustTrust(this.id, -0.35);
            debtor.syndicateDebt = Math.max(0, debtor.syndicateDebt - 1);
            this.setCd(Sim.CD.SOCIETY, world.tickCount + 260);
            if (Sim.Logger) {
              Sim.Logger.record('SOCIETY', `${this.name} roughed up ${debtor.name} over unpaid Syndicate debt ("${soc.name}")`, {
                subtype: 'debt_collected',
                mode: 'shakedown_beating',
                societyId: soc.id,
                name: soc.name,
                debtor: debtor.name,
                debtorId: debtor.id,
                remainingDebt: debtor.syndicateDebt
              }, world);
            }
            this.action = `Enforcing debt on ${debtor.name} (${soc.name})`;
            return true;
          }
        }
      }
    }

    // C. Dead-Drop stash banking / contraband blade, leather armor, or vial pickup
    const hasDraw = (soc.ironBlades > 0 && this.tool !== 'iron_blade') ||
                    ((soc.leatherArmors || 0) > 0 && (!this.armor || this.armor === 'none')) ||
                    (soc.poisonVials > 0 && (this.inventory.poisonVial || 0) === 0);
    const hasDeposit = (this.inventory.poisonVial || 0) > 1;
    if ((hasDraw || hasDeposit) && world.inBounds(soc.hqX, soc.hqY)) {
      const d = Math.abs(this.x - soc.hqX) + Math.abs(this.y - soc.hqY);
      if (d > 2) {
        if (this.moveToward(world, soc.hqX, soc.hqY)) {
          this.action = `Slipping to Dead Drop (${soc.name})`;
          return true;
        }
      } else {
        if (hasDeposit) {
          this.inventory.poisonVial = Math.max(0, (this.inventory.poisonVial || 0) - 1);
          soc.poisonVials = (soc.poisonVials || 0) + 1;
        } else if (soc.ironBlades > 0 && this.tool !== 'iron_blade') {
          soc.ironBlades--;
          this.tool = 'iron_blade';
        } else if ((soc.leatherArmors || 0) > 0 && (!this.armor || this.armor === 'none')) {
          soc.leatherArmors--;
          this.armor = 'leather_jerkin';
        } else if (soc.poisonVials > 0 && (this.inventory.poisonVial || 0) === 0) {
          soc.poisonVials--;
          this.inventory.poisonVial = 1;
          this._poisonBrewedById = 0; // Outlands origin
        }
        this.setCd(Sim.CD.SOCIETY, world.tickCount + 280);
        checkExposedAt('caught_at_dead_drop');
        this.action = `Working Dead Drop (${soc.name})`;
        return true;
      }
    }

    // D. Snitch & Accuser Intimidation (non-lethal low-witness beatdown silencing testimony for ~3 days)
    const canIntimidate = this.societyRank === 'leader' ||
                          (this.hasTrait && (this.hasTrait('brawler') || this.hasTrait('cold_blooded') || this.hasTrait('vengeful')));
    if (canIntimidate && !this.inLodging && !(world.isNearBoardingHallZone && world.isNearBoardingHallZone(this.x, this.y, 3))) {
      let snitch = null;
      const snitchIds = Array.isArray(soc.snitchWitnessIds) ? soc.snitchWitnessIds : [];
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.inLodging) continue;
        if (o.societyId === soc.id || o.getStage() === 'Child') continue;
        if (world.tickCount < (o._intimidatedUntil || 0)) continue;
        if (world.isNearBoardingHallZone && world.isNearBoardingHallZone(o.x, o.y, 3)) continue;
        let isTarget = snitchIds.indexOf(o.id) >= 0;
        if (!isTarget && world.activeCases && soc.leaderId > 0) {
          for (let ci = 0; ci < world.activeCases.length; ci++) {
            const ac = world.activeCases[ci];
            if (ac && !ac.resolved && o.getSuspicion && o.getSuspicion(ac.id, soc.leaderId) >= 0.85) {
              isTarget = true;
              break;
            }
          }
        }
        if (!isTarget) continue;
        // Require low-witness spot (<= 1 other awake non-member adult within d <= 5)
        let bystanders = 0;
        for (let bi = 0; bi < npcs.length; bi++) {
          const b = npcs[bi];
          if (!b || b === this || b === o || !b.alive || b.isOffMapOrOut(world) || b.isSleeping || b.isImprisoned) continue;
          if (b.societyId === soc.id || b.getStage() === 'Child') continue;
          if (Math.abs(b.x - o.x) + Math.abs(b.y - o.y) <= 5) bystanders++;
        }
        if (bystanders <= 1) { snitch = o; break; }
      }
      if (snitch) {
        const sd = Math.abs(this.x - snitch.x) + Math.abs(this.y - snitch.y);
        if (sd <= 2) {
          snitch.hp = Math.max(18, snitch.hp - 16);
          if (snitch.adjustPsyche) snitch.adjustPsyche(-18, 'personal');
          if (snitch.adjustTrust) snitch.adjustTrust(this.id, -0.40);
          snitch._intimidatedUntil = world.tickCount + 2520;
          snitch._intimidatedBySocietyId = soc.id;
          soc.intimidationsCount = (soc.intimidationsCount || 0) + 1;
          const sIdx = snitchIds.indexOf(snitch.id);
          if (sIdx >= 0) snitchIds.splice(sIdx, 1);
          this.setCd(Sim.CD.SOCIETY, world.tickCount + 300);
          if (Sim.DVR && Sim.DVR.recordVignette) {
            const wiv = Sim.DVR.recordVignette(world, {
              category: 'underworld',
              subtype: 'witness_intimidated',
              subMode: 'intimidation',
              badgeText: 'INTIMIDATION',
              targetProp: 'none',
              headline: `Witness Intimidated: ${snitch.name}`,
              x: snitch.x,
              y: snitch.y,
              actor: this,
              target: snitch,
              weaponUsed: this.tool || 'wood_club',
              hpBefore: snitch.hp + 16,
              hpAfter: snitch.hp,
              verdict: 'SILENCED'
            });
            const emitWi = typeof log === 'function' ? log : world.log;
            if (wiv && wiv.id > 0 && emitWi) {
              emitWi(`INTIMIDATION! ${this.name} cornered and silenced witness ${snitch.name}!`, 'crime', { pos: [snitch.x, snitch.y], npcId: this.id, vignetteId: wiv.id });
            }
          }
          if (Sim.Logger) {
            Sim.Logger.record('SOCIETY', `${this.name} intimidated witness ${snitch.name} into silence for "${soc.name}"`, {
              subtype: 'witness_intimidated',
              societyId: soc.id,
              name: soc.name,
              enforcer: this.name,
              enforcerId: this.id,
              witness: snitch.name,
              witnessId: snitch.id,
              intimidatedUntil: snitch._intimidatedUntil
            }, world);
          }
          if (!this.isCommonfolk) {
            this.say(`Forget what you saw, ${snitch.name} — or next time is worse.`, 'danger', false);
          }
          this.action = `Intimidating witness ${snitch.name}`;
          return true;
        }
        if (sd <= 14 && this.moveToward(world, snitch.x, snitch.y)) {
          this.action = `Cornering snitch ${snitch.name}`;
          return true;
        }
      }
    }
    return false;
  };

  Sim.NPC.prototype.stepCultVigil = function stepCultVigil(world, npcs, log) {
    if (!world || !npcs || this.societyId <= 0 || this.societyType !== 'cult' || this.isExiled || this.isImprisoned) return false;
    if (world.hour < 0 || world.hour >= 4) return false;
    if ((world.weather === 'Snow' && world.ambientTemp <= -18) || this.warmth < 28 || this.hunger < 26) {
      if (this.clearActivityLock) this.clearActivityLock('cult_vigil');
      return false;
    }
    const soc = world.getSocietyById ? world.getSocietyById(this.societyId) : null;
    if (!soc || !soc.active || !world.inBounds(soc.hqX, soc.hqY)) return false;

    const d = Math.abs(this.x - soc.hqX) + Math.abs(this.y - soc.hqY);
    const holdingVigilLock = this._actLockDomain === 'cult_vigil' && world.tickCount < (this._actLockUntil || 0);
    const ritualActiveOrReady = Boolean(
      (soc.darkSmiteOmen && soc.darkSmiteOmen.active) ||
      (Array.isArray(soc.memberIds) && soc.memberIds.length >= 4 &&
       world.tickCount >= (world.darkSmiteCooldownUntil || 0) &&
       world.tickCount >= (soc.darkSmiteRetryUntil || 0))
    );
    // v2.2.3: Deterministic per-cultist night-hash attendance roll (full quorum when Dark Smite is ready/active)
    if (d > 2 && !holdingVigilLock && !ritualActiveOrReady && Array.isArray(soc.memberIds) && soc.memberIds.length > 2) {
      const daySeed = (world.day | 0) * 2654435761;
      const socSeed = (soc.id | 0) * 3266489917;
      const myHash = ((daySeed ^ ((this.id | 0) * 2246822519) ^ socSeed) >>> 0);
      const maxTonight = ((world.day % 3 === 0) || (soc.memberIds.length >= 4 && (world.day & 1) === 0)) ? 2 : 1;
      let lowerRank = 0;
      for (let mi = 0; mi < soc.memberIds.length; mi++) {
        const mid = soc.memberIds[mi];
        if (mid === this.id) continue;
        const m = npcs[mid - 1];
        if (!m || !m.alive || m.isExiled || m.isImprisoned || m.societyId !== soc.id) continue;
        const mHash = ((daySeed ^ ((mid | 0) * 2246822519) ^ socSeed) >>> 0);
        if (mHash < myHash || (mHash === myHash && mid < this.id)) lowerRank++;
      }
      if (lowerRank >= maxTonight) {
        this.setCd(Sim.CD.SOCIETY, world.tickCount + 120);
        return false;
      }
    }

    if (this.setActivityLock) this.setActivityLock('cult_vigil', world.tickCount + 120);

    if (d > 2) {
      // Optional lamp snuffing along the nocturnal path to the shrine
      if (this.trySnuffLampBeforeCrime && Math.random() < 0.25 && this.trySnuffLampBeforeCrime(world, npcs, this.x, this.y, 0)) {
        return true;
      }
      if (this.moveToward(world, soc.hqX, soc.hqY)) {
        this.action = (soc.darkSmiteOmen && soc.darkSmiteOmen.active)
          ? `Rushing to Dark Judgment (${soc.name})`
          : `Slipping to shrine vigil (${soc.name})`;
        return true;
      }
      return false;
    }

    if (soc.darkSmiteOmen && soc.darkSmiteOmen.active && d <= 3) {
      this.action = `Chanting Dark Judgment (${soc.name})`;
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    // At the Occult Shrine
    this.psyche = Math.min(100, (this.psyche || 50) + 10);
    const lit = world.getLightLevelAt ? world.getLightLevelAt(this.x, this.y) : 0;
    const rad = lit > 0 ? 4 : 2;
    for (let i = 0; i < npcs.length; i++) {
      const w = npcs[i];
      if (!w || w === this || !w.alive || w.isOffMapOrOut(world) || w.isSleeping || w.isImprisoned || w.getStage() === 'Child') continue;
      if (w.societyId === soc.id) continue;
      if ((Math.abs(w.x - this.x) + Math.abs(w.y - this.y)) <= rad) {
        if (world.exposeSocietyMember) world.exposeSocietyMember(this, w, 'caught_at_shrine', log);
        break;
      }
    }

    if (soc.lastVigilDay !== world.day) {
      soc.lastVigilDay = world.day;
      soc.ritualCount = (soc.ritualCount || 0) + 1;
      world.stats.societyRituals = (world.stats.societyRituals || 0) + 1;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const cv = Sim.DVR.recordVignette(world, {
          category: 'underworld',
          subtype: 'cult_vigil',
          subMode: 'cult_vigil',
          badgeText: 'CULT VIGIL',
          targetProp: 'occult_shrine',
          headline: `Nocturnal Vigil: ${soc.name}`,
          x: soc.hqX,
          y: soc.hqY,
          actor: this,
          weaponUsed: 'wood_torch',
          verdict: 'CULT VIGIL'
        });
        const emitCv = typeof log === 'function' ? log : world.log;
        if (cv && cv.id > 0 && emitCv) {
          emitCv(`CULT VIGIL! Torchlight flickered at a secret backwoods shrine (${soc.name}).`, 'crime', { pos: [soc.hqX, soc.hqY], npcId: this.id, vignetteId: cv.id });
        }
      }
      if (Sim.Logger) {
        Sim.Logger.record('SOCIETY', `${this.name} kept nocturnal shrine vigil for "${soc.name}"`, {
          subtype: 'vigil',
          societyId: soc.id,
          name: soc.name,
          actor: this.name,
          actorId: this.id,
          ritualCount: soc.ritualCount,
          pos: [soc.hqX, soc.hqY]
        }, world);
      }
    }

    // Escalation once cell reaches >= 3 acolytes (every >= 3 days): ritual arson or ritual homicide with occultSigil
    if (this.societyRank === 'leader' && soc.memberIds.length >= 3 && (world.day - (soc.lastRitualCrimeDay || 0)) >= 3) {
      soc.lastRitualCrimeDay = world.day;
      let target = null;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || o.inLodging || o.getStage() === 'Child') continue;
        if (world.isNearBoardingHallZone && world.isNearBoardingHallZone(o.x, o.y, 3)) continue;
        if (o.societyId === soc.id) continue;
        if (Math.abs(o.x - soc.hqX) + Math.abs(o.y - soc.hqY) <= 10) {
          target = o;
          break;
        }
      }
      if (target && this.executeSecretMurder) {
        soc.sacrifices = (soc.sacrifices || 0) + 1;
        this.executeSecretMurder(world, npcs, target, 'cult ritual', 6, log, false, { occultSigil: true, societyId: soc.id });
      } else if (world.igniteTile) {
        const ax = Math.max(2, Math.min(world.w - 3, soc.hqX + (Math.random() < 0.5 ? 2 : -2)));
        const ay = Math.max(2, Math.min(world.h - 3, soc.hqY + (Math.random() < 0.5 ? 2 : -2)));
        const at = world.grid[ay][ax];
        if (at && at.type.fuel > 0 && !at.onFire && world.igniteTile(ax, ay, 'cult_pyre', this, npcs, log)) {
          if (Sim.Logger) {
            Sim.Logger.record('SOCIETY', `"${soc.name}" lit a ritual cult pyre at (${ax},${ay})`, {
              subtype: 'cult_pyre',
              societyId: soc.id,
              name: soc.name,
              leader: this.name,
              pos: [ax, ay]
            }, world);
          }
        }
      }
    }

    this.setCd(Sim.CD.SOCIETY, world.tickCount + 220);
    if (this.clearActivityLock) this.clearActivityLock('cult_vigil');
    this.action = `Keeping vigil (${soc.name})`;
    return true;
  };

  // v2.0.0b: Sleuth (& fallback Watchman [inquisitor]) Conspiracy Investigation Web
  Sim.NPC.prototype.stepSocietyInvestigation = function stepSocietyInvestigation(world, npcs, log, hasCaseLedger, caseLedgerPos, isFallbackInquisitor = false) {
    if (!world || !npcs || !world.societies || world.societies.length === 0) return false;
    if (this.isExiled || this.isImprisoned || this.inLodging) return false;
    if (this.isBornCorruptGenius && this.isBornCorruptGenius()) return false;

    let soc = null;
    for (let i = 0; i < world.societies.length; i++) {
      const s = world.societies[i];
      if (!s || !s.active || s.dismantled || s.warrantIssued) continue;
      if (this.societyId > 0 && this.societyId === s.id) continue;
      soc = s;
      break;
    }
    if (!soc) return false;

    if (!Array.isArray(soc.flippedMemberIds)) soc.flippedMemberIds = [];
    if (!Array.isArray(soc.auditedClueKeys)) soc.auditedClueKeys = [];
    const mult = isFallbackInquisitor ? 0.60 : 1.0;

    // Path 1: Flip / Interrogate Exposed or Imprisoned Foot Soldiers (+0.35 * mult)
    let flipTarget = null;
    for (let i = 0; i < soc.memberIds.length; i++) {
      const mid = soc.memberIds[i];
      if (mid === soc.leaderId || soc.flippedMemberIds.indexOf(mid) >= 0) continue;
      const m = npcs[mid - 1];
      if (!m || !m.alive || m.isOffMap || m.isExiled) continue;
      if (m.societyExposed || m.isImprisoned) {
        flipTarget = m;
        break;
      }
    }
    if (flipTarget) {
      // v3.5.0: James Jonah cult charisma halves informant-flip probability
      if (soc.type === 'cult' && (world._activeGuestCount || 0) > 0 && Sim.SpecialAbilities) {
        const jj = Sim.SpecialAbilities.getActiveGuest(world, 'james_jonah', npcs);
        if (jj && jj.societyId === soc.id && Math.random() < 0.50) {
          this.setCd(Sim.CD.SOCIETY, world.tickCount + 120);
          return false;
        }
      }
      const useLedger = Boolean(flipTarget.isImprisoned && hasCaseLedger && caseLedgerPos);
      const tx = useLedger ? caseLedgerPos.x : flipTarget.x;
      const ty = useLedger ? caseLedgerPos.y : flipTarget.y;
      const d = Math.abs(this.x - tx) + Math.abs(this.y - ty);
      if (d <= (useLedger ? 1 : 3)) {
        soc.flippedMemberIds.push(flipTarget.id);
        this.action = `Interrogating ${flipTarget.name} (${soc.name})`;
        this._didStationaryWork = true;
        this.moveCooldown = 6;
        let flipVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const fv = Sim.DVR.recordVignette(world, {
            category: 'forensics',
            subtype: 'informant_flipped',
            subMode: 'informant',
            badgeText: 'INFORMANT',
            targetProp: 'none',
            headline: `Informant Flipped: ${flipTarget.name} (${soc.name})`,
            x: flipTarget.x,
            y: flipTarget.y,
            actor: this,
            target: flipTarget,
            weaponUsed: 'ballot_scroll',
            verdict: 'CONSPIRACY LEAD'
          });
          if (fv) flipVigId = fv.id;
        }
        if (typeof log === 'function') {
          log(`INFORMANT FLIPPED! ${this.name} interrogated ${flipTarget.name} for leads on "${soc.name}"!`, 'crime', { pos: [flipTarget.x, flipTarget.y], npcId: this.id, vignetteId: flipVigId });
        }
        if (world.advanceSocietyInvestigation) {
          world.advanceSocietyInvestigation(soc, this, 0.35 * mult, 'society_link_traced', `Flipped ${flipTarget.name}`, npcs, log);
        }
        return true;
      }
      if (this.moveToward(world, tx, ty)) {
        this.action = useLedger ? `Reviewing ${flipTarget.name}'s confession at Case Ledger` : `Trailing exposed suspect ${flipTarget.name}`;
        return true;
      }
    }

    // Path 2: Crime-Scene & Ledger Pattern Matching (+0.25 * mult)
    if (hasCaseLedger && caseLedgerPos) {
      let clueKey = '';
      let clueDetail = '';
      let isExtortClue = false;
      let isTamperClue = false;

      // (0) Tribunal tampering payoff audit trail (+0.30)
      if (soc.type === 'syndicate' && (soc.tamperingCount || 0) > (soc.auditedTamperingCount || 0)) {
        const k = `tamper:${soc.tamperingCount}`;
        if (soc.auditedClueKeys.indexOf(k) < 0) {
          clueKey = k;
          clueDetail = 'Traced Syndicate trial tampering payoff';
          isTamperClue = true;
        }
      }

      // (a) Occult sigil cases linked to society
      const checkLists = [world.activeCases || [], world.recentClosedCases || []];
      for (let li = 0; li < checkLists.length && !clueKey; li++) {
        const arr = checkLists[li];
        for (let ci = 0; ci < arr.length; ci++) {
          const ac = arr[ci];
          if (ac && ac.occultSigil && ac.societyId === soc.id) {
            const k = `occult:${ac.id}`;
            if (soc.auditedClueKeys.indexOf(k) < 0) {
              clueKey = k;
              clueDetail = `Matched occult sigil on Case #${ac.id}`;
              break;
            }
          }
        }
      }
      // (b) Repeated extortion reports
      if (!clueKey && soc.type === 'syndicate' && (soc.extortions || 0) >= (soc.auditedExtortionCount || 0) + 2) {
        const k = `extort:${soc.extortions}`;
        if (soc.auditedClueKeys.indexOf(k) < 0) {
          clueKey = k;
          clueDetail = `Cross-referenced ${soc.extortions} extortion tributes`;
          isExtortClue = true;
        }
      }
      // (c) Alchemy ledger missing nightshade / poison sales tied to society member
      if (!clueKey && world._alchemyLedgers && world._alchemyLedgers.length > 0) {
        let hasPoisonMember = false;
        for (let i = 0; i < soc.memberIds.length; i++) {
          const mn = npcs[soc.memberIds[i] - 1];
          if (mn && mn.alive && (((mn.inventory && mn.inventory.poisonVial) || 0) > 0 || mn.geniusRole === 'Alchemist')) {
            hasPoisonMember = true;
            break;
          }
        }
        if (hasPoisonMember) {
          for (let ai = 0; ai < world._alchemyLedgers.length; ai++) {
            const ref = world._alchemyLedgers[ai];
            const at = (ref && world.inBounds(ref.x, ref.y)) ? world.grid[ref.y][ref.x] : null;
            const st = at && at.alchemyStats;
            if (st && ((st.unaccountedNightshade || 0) > 0 || (st.poisonsSold || 0) > 0)) {
              const k = `alchemy:${Math.floor(world.day / 2)}`;
              if (soc.auditedClueKeys.indexOf(k) < 0) {
                clueKey = k;
                clueDetail = 'Matched missing nightshade ledger entries';
                break;
              }
            }
          }
        }
      }

      if (clueKey) {
        const ld = Math.abs(this.x - caseLedgerPos.x) + Math.abs(this.y - caseLedgerPos.y);
        if (ld <= 1) {
          soc.auditedClueKeys.push(clueKey);
          if (isExtortClue) soc.auditedExtortionCount = soc.extortions || 0;
          if (isTamperClue) soc.auditedTamperingCount = soc.tamperingCount || 0;
          this.action = 'Cross-referencing conspiracy notes at Case Ledger';
          this._didStationaryWork = true;
          this.moveCooldown = 6;
          if (world.advanceSocietyInvestigation) {
            world.advanceSocietyInvestigation(soc, this, (isTamperClue ? 0.30 : 0.25) * mult, 'society_link_traced', clueDetail, npcs, log);
          }
          return true;
        }
        if (this.moveToward(world, caseLedgerPos.x, caseLedgerPos.y)) {
          this.action = 'Heading to Case Ledger with conspiracy clues';
          return true;
        }
      }
    }

    // Path 3: HQ Surveillance / Discovery (+0.45 * mult)
    if (!soc.hqDiscovered && world.inBounds(soc.hqX, soc.hqY)) {
      const hd = Math.abs(this.x - soc.hqX) + Math.abs(this.y - soc.hqY);
      const shouldSeekHq = hd <= 5 || (soc.sleuthProgress || 0) >= 0.25 || (soc.exposedMemberIds && soc.exposedMemberIds.length > 0);
      if (shouldSeekHq) {
        if (hd <= 3) {
          soc.hqDiscovered = true;
          if (soc.auditedClueKeys.indexOf('hq') < 0) soc.auditedClueKeys.push('hq');
          this.action = `Documenting ${soc.name} HQ`;
          this._didStationaryWork = true;
          this.moveCooldown = 6;
          if (world.advanceSocietyInvestigation) {
            world.advanceSocietyInvestigation(
              soc, this, 0.45 * mult, 'society_hq_discovered',
              `Located ${soc.type === 'syndicate' ? 'Dead Drop' : 'Occult Shrine'} at (${soc.hqX},${soc.hqY})`,
              npcs, log
            );
          }
          return true;
        }
        const hasExposedMembers = Boolean(soc.exposedMemberIds && soc.exposedMemberIds.length > 0);
        if ((!isFallbackInquisitor || hasExposedMembers) && this.moveToward(world, soc.hqX, soc.hqY)) {
          this.action = 'Tracking covert trail in backwoods';
          return true;
        }
      }
    }

    return false;
  };

  // v2.6.0: Market Day Syndicate contraband fencing & petty stall theft with law enforcement response
  Sim.NPC.prototype.tryMarketFencingOrTheft = function tryMarketFencingOrTheft(world, npcs, log = null) {
    const md = world && world.marketDay;
    if (!md || !md.active || md.phase !== 'open') return false;
    const emitLog = typeof log === 'function' ? log : world.log;
    const findWitness = (maxDist) => {
      if (!npcs) return null;
      for (let i = 0; i < npcs.length; i++) {
        const w = npcs[i];
        if (!w || w === this || !w.alive || w.isOffMap || w.isImprisoned || w.isSleeping) continue;
        if (w.calling !== 'Watchman' && w.geniusRole !== 'Sleuth') continue;
        if (Math.abs(w.x - md.stallX) + Math.abs(w.y - md.stallY) <= maxDist) return w;
      }
      return null;
    };

    // 1. Syndicate contraband fencing
    if (this.societyType === 'syndicate' && this.societyId > 0 && world.getSocietyById) {
      const soc = world.getSocietyById(this.societyId);
      if (soc && soc.active && !soc.dismantled &&
          ((soc.stash || 0) >= 2 || (this.inventory.poisonVial || 0) > 0 || this.toolSabotaged)) {
        const witness = findWitness(9);
        const caught = Boolean(witness && (Math.abs(witness.x - md.stallX) + Math.abs(witness.y - md.stallY) <= 7 || Math.random() < 0.25));
        if (caught) {
          md.theftsCaught = (md.theftsCaught || 0) + 1;
          if (world.exposeSocietyMember) world.exposeSocietyMember(this, 'market contraband fencing', witness, npcs, emitLog);
          if (world.stampCrimeHeat) world.stampCrimeHeat(md.stallX, md.stallY, 'medium');
          if (emitLog) {
            emitLog(`MARKET FENCING! ${witness.name} caught ${this.name} fencing contraband at ${md.peddlerName}'s Market Stall!`, 'crime', { pos: [md.stallX, md.stallY], npcId: this.id });
          }
          if (world.initiateGaolArrest) {
            world.initiateGaolArrest(this, 'fencing contraband at Market Stall', witness, npcs, emitLog, { isMinorOffense: true, pilloryTicks: 380 });
          }
          this.action = 'Caught fencing contraband!';
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
        md.fencedCount = (md.fencedCount || 0) + 1;
        soc.fencedDeals = (soc.fencedDeals || 0) + 1;
        soc.stash = (soc.stash || 0) + 2;
        if (this.adjustFun) this.adjustFun(10);
        this.action = `Fencing contraband at ${md.peddlerName}'s stall`;
        this._didStationaryWork = true;
        this.moveCooldown = 5;
        return true;
      }
    }

    // 2. Petty stall theft by [covetous] / [silver_tongued] / [hoarder] / [poacher] villagers
    const isLaw = this.isLawKeeper && this.isLawKeeper(world);
    const thiefTraits = this.hasTrait && (this.hasTrait('covetous') || this.hasTrait('silver_tongued'));
    const minorTraits = this.hasTrait && (this.hasTrait('hoarder') || this.hasTrait('poacher'));
    if (!isLaw && (thiefTraits || minorTraits) && world.getMarketRemainingWares && world.getMarketRemainingWares() > 0) {
      const attemptChance = thiefTraits ? 0.35 : 0.18;
      if (Math.random() < attemptChance) {
        const nearestWatch = findWitness(9);
        const spotChance = 0.35 + (nearestWatch ? 0.30 : 0) - (this.hasTrait('silver_tongued') ? 0.12 : 0);
        if (Math.random() < spotChance) {
          md.theftsCaught = (md.theftsCaught || 0) + 1;
          if (world.stampCrimeHeat) world.stampCrimeHeat(md.stallX, md.stallY, 'low');
          if (emitLog) {
            emitLog(`MARKET THEFT! ${this.name} was caught pilfering from ${md.peddlerName}'s Market Stall!`, 'crime', { pos: [md.stallX, md.stallY], npcId: this.id });
          }
          if (world.initiateGaolArrest) {
            world.initiateGaolArrest(this, 'pilfering market stall', nearestWatch, npcs, emitLog, { isMinorOffense: true, pilloryTicks: 380 });
          }
          if (md.theftsCaught >= 2 && world.beginPeddlerDeparture) {
            world.beginPeddlerDeparture(true, 'repeated stall thefts', emitLog);
          }
          this.action = 'Caught stealing from Market Stall!';
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
        if (this.adjustFun) this.adjustFun(14);
        if (this.freeCarrySpace && this.freeCarrySpace() > 0) {
          this.inventory.rations = (this.inventory.rations || 0) + 1;
        }
        this.action = `Pilfered goods from ${md.peddlerName}'s stall`;
        this._didStationaryWork = true;
        this.moveCooldown = 5;
        return true;
      }
    }
    return false;
  };
})();
