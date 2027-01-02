window.Sim = window.Sim || {};
// Sim.World prototype module: Cases, Forensics, Gaol, Outlands/Exiles, Tribunals & Secret Societies
(() => {
  // v2.9.6h: Shared autopsy weapon-class resolver & tool matcher used by both `autopsy_clue` and `coroner_report`
  Sim.resolveAutopsyWeaponClass = function resolveAutopsyWeaponClass(woundType) {
    if (woundType === 'poison') return 'poison';
    if (woundType === 'iron_blade') return 'iron_blade';
    if (woundType === 'iron_cleave') return 'iron_cleave';
    if (woundType === 'slash') return 'slash';
    return 'blunt';
  };
  Sim.doesToolMatchAutopsyWound = function doesToolMatchAutopsyWound(tool, woundType) {
    if (woundType === 'iron_blade') return tool === 'iron_blade';
    if (woundType === 'iron_cleave') return tool === 'iron_axe';
    if (woundType === 'slash') return tool === 'stone_axe';
    return tool === 'wood_club' || tool === 'none' || tool === 'fishing_rod';
  };

  Object.assign(Sim.World.prototype, {
  // v3.0.1: Case-tagged blood evidence matching so blood from Murder B cannot convict for Murder A
  matchesBloodEvidenceForCase(suspect, caseObj, mode = 'bloodied') {
    if (!suspect) return false;
    const isWashed = mode === 'washed';
    const timer = isWashed ? (suspect.washedBloodTimer || 0) : (suspect.bloodiedTimer || 0);
    if (timer <= 0) return false;
    const cId = isWashed ? (suspect.washedBloodCaseId || 0) : (suspect.bloodiedCaseId || 0);
    const vId = isWashed ? (suspect.washedBloodVictimId || 0) : (suspect.bloodiedVictimId || 0);
    if (cId > 0) return Boolean(caseObj && caseObj.id === cId);
    if (vId > 0 && caseObj && caseObj.victimId > 0) return vId === caseObj.victimId;
    return true;
  },

  matchesObservedBloodForCase(observer, suspectId, caseObj) {
    if (!observer || observer.lastSawBloodiedId !== suspectId) return false;
    if ((this.tickCount - (observer.lastSawBloodiedTick ?? -9999)) >= 620) return false;
    const cId = observer.lastSawBloodiedCaseId || 0;
    const vId = observer.lastSawBloodiedVictimId || 0;
    if (cId > 0) return Boolean(caseObj && caseObj.id === cId);
    if (vId > 0 && caseObj && caseObj.victimId > 0) return vId === caseObj.victimId;
    return true;
  },

  openMurderCase(cs) {
    if (!cs) return null;
    if (!cs.custodyStage || cs.custodyStage === 'undiscovered') {
      cs.custodyStage = this.hasReachableInspectorForScene(cs.x, cs.y, this._npcsRef) ? 'reported' : 'awaiting_pickup';
    }
    for (let i = 0; i < this.activeCases.length; i++) {
      if (this.activeCases[i].id === cs.id) {
        if (!this.activeCases[i].custodyStage || this.activeCases[i].custodyStage === 'undiscovered') {
          this.activeCases[i].custodyStage = cs.custodyStage;
        }
        return this.activeCases[i];
      }
    }
    if (this.activeCases.length >= 3) {
      this.activeCases.shift();
    }
    const openH = Math.floor(this.hour || 0);
    const openM = Math.floor(((this.hour || 0) % 1) * 60);
    const timeOpened = `${String(openH).padStart(2, '0')}:${String(openM).padStart(2, '0')}`;
    const c = {
      id: cs.id,
      crimeType: cs.crimeType || 'murder',
      subtype: cs.subtype || '',
      causedDeath: Boolean(cs.causedDeath),
      x: cs.x,
      y: cs.y,
      victimId: cs.victimId,
      victimName: cs.victimName,
      victimGen: cs.victimGen || 1,
      victimAge: cs.victimAge || 20,
      killerId: cs.killerId, // Strictly for ground-truth stats audit on verdict; NEVER read by NPC AI!
      woundType: cs.woundType || (cs.crimeType === 'arson' ? 'arson' : 'blunt'),
      tickCreated: cs.tickCreated || this.tickCount,
      dayOpened: this.day,
      hourOpened: this.hour || 0,
      timeOpened,
      ticksOpen: 0,
      custodyStage: cs.custodyStage || 'reported',
      sceneInspectTicks: cs.sceneInspectTicks || 0,
      coronerVerdict: null,
      remandedSuspectId: 0,
      autopsyClueLogged: 0,
      poisonBrewedById: cs.poisonBrewedById || 0,
      poisonDoseTick: cs.poisonDoseTick || 0,
      poisonAuditedBySleuth: 0,
      poisonSupplierId: 0,
      poisonSupplierName: '',
      occultSigil: Boolean(cs.occultSigil),
      societyId: cs.societyId || 0,
      _occultSigilLogged: false,
      investigatedBy: Object.create(null),
      anchors: Object.create(null),      // suspectId -> Array<string> of HARD forensic/behavioral anchors ONLY
      softClues: Object.create(null),    // suspectId -> Array<string> of minor modifiers (e.g. weapon_match)
      panicAccusers: Object.create(null),// suspectId -> Array<npcId> of distinct Zealots/Doomsayers piling on
      leadAccuserId: 0,
      topSuspectId: 0,
      topSuspectName: '',
      topSuspectConf: 0,
      accuserCount: 0,
      resolved: false
    };
      // v2.9.4: Snapshot NPCs imprisoned at crime time for airtight jail alibis
      let alibiJailedIds = [];
      if (Array.isArray(cs.alibiJailedIds)) {
        alibiJailedIds = cs.alibiJailedIds.slice();
      } else if (this._npcsRef) {
        for (let ji = 0; ji < this._npcsRef.length; ji++) {
          const jn = this._npcsRef[ji];
          if (jn && jn.alive && jn.isImprisoned && !jn.isOffMap) alibiJailedIds.push(jn.id);
        }
      }
      c.alibiJailedIds = alibiJailedIds;
      this.activeCases.push(c);
      return c;
  },

  getCaseById(caseId) {
    for (let i = 0; i < this.activeCases.length; i++) {
      if (this.activeCases[i].id === caseId) return this.activeCases[i];
    }
    return null;
  },

  archiveClosedCase(c, outcomeLabel, convictedNpc = null, wasGuilty = null) {
    if (!c) return;
    if (!this.recentClosedCases) this.recentClosedCases = [];
    for (let i = 0; i < this.recentClosedCases.length; i++) {
      if (this.recentClosedCases[i].id === c.id) return;
    }
    this.recentClosedCases.unshift({
      id: c.id,
      crimeType: c.crimeType || 'murder',
      victimName: c.victimName || 'Unknown',
      woundType: c.woundType || 'blunt',
      x: c.x,
      y: c.y,
      dayOpened: c.dayOpened || this.day,
      timeOpened: c.timeOpened || '',
      dayClosed: this.day,
      outcome: outcomeLabel || 'Closed',
      convictedId: convictedNpc ? convictedNpc.id : 0,
      convictedName: convictedNpc ? convictedNpc.name : (c.topSuspectName || ''),
      wasGuilty,
      coronerVerdict: c.coronerVerdict ? { ...c.coronerVerdict } : null
    });
    if (this.recentClosedCases.length > 6) {
      this.recentClosedCases.length = 6;
    }
  },

  recordAutopsyHistory(entry) {
    if (!entry) return;
    if (!this.recentAutopsies) this.recentAutopsies = [];
    this.recentAutopsies.unshift({
      day: this.day,
      victimName: entry.victimName || 'Unknown',
      woundType: entry.woundType || 'blunt',
      hoursAgo: entry.hoursAgo || 0,
      byId: entry.byId || 0,
      byName: entry.byName || 'Gravetender',
      corrupt: Boolean(entry.corrupt),
      primeSuspectId: entry.primeSuspectId || 0,
      primeSuspectName: entry.primeSuspectName || '',
      caseId: entry.caseId || 0,
      slabX: entry.slabX !== undefined ? entry.slabX : -1,
      slabY: entry.slabY !== undefined ? entry.slabY : -1
    });
    if (this.recentAutopsies.length > 6) {
      this.recentAutopsies.length = 6;
    }
  },

  // On-demand UI helper ONLY (never called in sim ticks): builds ranked Suspect Board with anchor/alibi/dispatch badges.
  getCaseSuspectBoard(c, npcs) {
    if (!c || !npcs) return [];
    let clanAdults = 0;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.alive || n.getStage() === 'Child' || n.isExiled) continue;
      if (Math.abs(n.x - c.x) + Math.abs(n.y - c.y) <= 38) clanAdults++;
    }
    const cv = c.coronerVerdict || null;
    const rows = [];
    for (let si = 0; si < npcs.length; si++) {
      const s = npcs[si];
      if (!s || !s.alive || s.getStage() === 'Child') continue;
      if (this.hasJailAlibiForCase && this.hasJailAlibiForCase(c, s.id)) continue;
      const anchors = this.getCaseAnchors ? this.getCaseAnchors(c.id, s.id) : [];
      const softClues = this.getCaseSoftClues ? this.getCaseSoftClues(c.id, s.id) : [];
      const hasAnchor = anchors.length > 0;
      let sumTop = 0;
      let voters = 0;
      let peak = 0;
      let accusers = 0;
      let watchPursuing = false;
      for (let ai = 0; ai < npcs.length; ai++) {
        const a = npcs[ai];
        if (!a || !a.alive || a.getStage() === 'Child' || a === s) continue;
        if (a.calling === 'Watchman' && (a.combatTargetId === s.id || a._arrestTargetId === s.id)) {
          watchPursuing = true;
        }
        if (a.isExiled) continue;
        const val = a.getSuspicion ? a.getSuspicion(c.id, s.id) : 0;
        if (val > 0.05) {
          let cWeight = (Sim.CALLINGS && Sim.CALLINGS[a.calling]) ? Sim.CALLINGS[a.calling].tribunalWeight : 1.0;
          if (this.council && this.council.formed) {
            if (a.id === this.council.reeveId) cWeight *= 1.75;
            else if (a.id === this.council.wardenId) cWeight *= 1.65;
          }
          sumTop += val * cWeight;
          voters++;
          if (val > peak) peak = val;
        }
        if (val >= 0.75) accusers++;
      }
      const isPrimeCoroner = Boolean(cv && cv.primeSuspectId === s.id);
      const isFramed = Boolean(c._framedTargetId === s.id);
      if (voters === 0 && !hasAnchor && softClues.length === 0 && !isPrimeCoroner && !isFramed) continue;

      const conf = voters > 0
        ? Math.min(1.0, Math.max((sumTop / Math.max(2, Math.min(4, clanAdults || 2))) * 0.82 + peak * 0.25, peak * 0.85))
        : (hasAnchor ? 0.50 : 0.12);

      const badges = [];
      const pushBadge = (kind, label) => {
        for (let bi = 0; bi < badges.length; bi++) {
          if (badges[bi].kind === kind && badges[bi].label === label) return;
        }
        badges.push({ kind, label });
      };
      const hasA = (name) => anchors.indexOf(name) >= 0;
      const hasSoftPrefix = (prefix) => {
        for (let ki = 0; ki < softClues.length; ki++) {
          if (String(softClues[ki]).indexOf(prefix) === 0) return true;
        }
        return false;
      };
      if ((s.exposedDarkTraits && s.exposedDarkTraits.length > 0) || hasA('sleuth_forensic_anchor')) {
        pushBadge('exposed', 'EXPOSED');
      }
      if (hasA('bloodied_cloak') || hasA('bloodied_at_scene') || hasA('washed_blood_cuffs') ||
          (this.matchesBloodEvidenceForCase ? this.matchesBloodEvidenceForCase(s, c, 'bloodied') : (s.bloodiedTimer || 0) > 0)) {
        pushBadge('blood', 'Bloodstain');
      }
      if (hasA('coroner_autopsy_match') || hasSoftPrefix('weapon_match')) {
        pushBadge('weapon', 'Weapon Match');
      }
      if (hasA('eyewitness') || hasA('spotted_near_crime_scene') || hasA('caught_pilfering_victim')) {
        pushBadge('witness', 'Scene Witness');
      }
      if (hasA('lamp_snuffer_oil') || hasA('soot_stained_hands')) {
        pushBadge('tracks', 'Tracks / Lamp Oil');
      }
      if (hasA('nightshade_residue')) {
        pushBadge('tracks', 'Nightshade Trace');
      }
      if (hasA('alchemy_ledger_audit') || hasA('black_market_poison_link')) {
        pushBadge('exposed', 'Formulary Audit');
      }
      if (hasA('falsified_autopsy') || hasA('framed_suspect') || hasA('zealot_doomsayer_panic') || isFramed) {
        pushBadge('alibi', 'Falsified Alibi');
      } else if (cv && !cv.corrupt && cv.weapon && cv.weapon !== 'poison' && !hasAnchor) {
        const wType = cv.weapon;
        const toolMatches = wType === 'iron_blade'
          ? (s.tool === 'iron_blade')
          : (wType === 'iron_cleave'
            ? (s.tool === 'iron_axe')
            : (wType === 'slash' ? (s.tool === 'stone_axe') : (s.tool === 'wood_club' || s.tool === 'none')));
        if (!toolMatches) {
          pushBadge('cleared', 'Cleared Alibi');
        }
      }
      const watchDispatched = Boolean(
        s.isCondemned ||
        s.isImprisoned ||
        (this.watchDispatchTargetId === s.id && this.watchDispatchUntil > this.tickCount) ||
        watchPursuing
      );
      rows.push({
        id: s.id,
        name: s.name,
        calling: s.calling || 'Villager',
        conf,
        peak,
        accusers,
        hasAnchor,
        badges,
        watchDispatched,
        isCondemned: Boolean(s.isCondemned),
        isImprisoned: Boolean(s.isImprisoned)
      });
    }
    rows.sort((a, b) => {
      if (a.hasAnchor !== b.hasAnchor) return a.hasAnchor ? -1 : 1;
      if (Math.abs(b.conf - a.conf) > 0.001) return b.conf - a.conf;
      return b.accusers - a.accusers;
    });
    return rows.slice(0, 5);
  },

  matchesNightshadeResidueAnchor(suspect, victimId, killerId = 0) {
    if (!suspect || (suspect.nightshadeResidueTimer || 0) <= 0) return false;
    const dosedId = suspect.nightshadeDosedVictimId || 0;
    if (dosedId <= 0) return false;
    if (victimId > 0 && dosedId === victimId) return true;
    if (killerId > 0 && suspect.id === killerId) return true;
    return false;
  },

  isHardAnchorReason(reason) {
    return reason === 'eyewitness' ||
           reason === 'bloodied_cloak' ||
           reason === 'bloodied_at_scene' ||
           reason === 'washed_blood_cuffs' ||
           reason === 'soot_stained_hands' ||
           reason === 'lamp_snuffer_oil' ||
           reason === 'spotted_near_crime_scene' ||
           reason === 'caught_pilfering_victim' ||
           reason === 'zealot_doomsayer_panic' ||
           reason === 'sleuth_forensic_anchor' ||
           reason === 'framed_suspect' ||
           reason === 'coroner_autopsy_match' ||
           reason === 'falsified_autopsy' ||
           reason === 'nightshade_residue' ||
           reason === 'alchemy_ledger_audit' ||
           reason === 'black_market_poison_link' ||
           reason === 'occult_sigil' ||
           reason === 'sleuth_conspiracy_proof';
  },

  openArsonCase(blaze, tx, ty, targetLabel, victimId = 0, announce = true) {
    if (!blaze || !blaze.actorId) return null;
    if (blaze.arsonCaseId > 0) {
      return this.getCaseById(blaze.arsonCaseId);
    }
    const caseId = ++this.nextCaseId;
    const c = this.openMurderCase({
      id: caseId,
      crimeType: 'arson',
      causedDeath: Boolean(blaze.causedDeath),
      x: blaze.originX,
      y: blaze.originY,
      victimId,
      victimName: targetLabel || 'village homestead',
      killerId: blaze.actorId,
      woundType: 'arson',
      tickCreated: this.tickCount
    });
    if (!c) return null;
    blaze.arsonCaseId = c.id;

    const roster = this._npcsRef;
    if (roster) {
      const culprit = roster[blaze.actorId - 1];
      if (culprit && culprit.myMurderCases) {
        culprit.myMurderCases[c.id] = 1;
      }
      for (let i = 0; i < blaze.witnessIds.length; i++) {
        const w = roster[blaze.witnessIds[i] - 1];
        if (w && w.alive && w.id !== blaze.actorId && w.setDirectSuspicion) {
          w.setDirectSuspicion(c.id, blaze.actorId, 1.0, 'eyewitness');
        }
      }
      for (let i = 0; i < blaze.nearbyIds.length; i++) {
        const w = roster[blaze.nearbyIds[i] - 1];
        if (w && w.alive && w.id !== blaze.actorId && w.addSuspicion) {
          w.addSuspicion(c.id, blaze.actorId, 0.50, 'spotted_near_crime_scene');
        }
      }
      // Homeowner / injured victim suspects known turf-feud enemies (soft motive rumor, subject to 0.58 cap unless anchored!)
      if (victimId > 0) {
        const vic = roster[victimId - 1];
        if (vic && vic.alive && vic.addSuspicion) {
          for (let i = 0; i < roster.length; i++) {
            const s = roster[i];
            if (!s || !s.alive || s === vic || s.getStage() === 'Child') continue;
            if ((vic.turfFeuds && vic.turfFeuds[s.id]) || vic.getTrust(s.id) <= -0.45) {
              vic.addSuspicion(c.id, s.id, 0.28, null);
            }
          }
        }
      }
    }

    if (announce && this.log) {
      this.log(
        `ARSON CASE OPENED! Guards & villagers are investigating who set the blaze striking ${c.victimName} at (${tx},${ty})!`,
        'crime',
        { pos: [tx, ty] }
      );
    }
    return c;
  },

  notifyArsonInjury(blaze, victimNpc, isFatal = false) {
    if (!blaze || blaze.cause !== 'arson' || !victimNpc || victimNpc.id === blaze.actorId) return;
    if (isFatal) {
      blaze.causedDeath = true;
      this.stats.murders++;
    }
    const existing = blaze.arsonCaseId > 0 ? this.getCaseById(blaze.arsonCaseId) : null;
    if (existing) {
      if (isFatal) existing.causedDeath = true;
    } else {
      this.openArsonCase(
        blaze,
        victimNpc.x,
        victimNpc.y,
        isFatal ? `${victimNpc.name} (fatal arson)` : `${victimNpc.name} (burned in arson)`,
        victimNpc.id,
        true
      );
    }
  },

  // v2.9.5: Deduplicate forensic/crime/accusation barks per case and globally so the whole town never parrots the same line
  canEmitForensicBark(caseOrKey, barkKey, maxPerCase = 1, globalCdTicks = 300) {
    if (!barkKey) return true;
    if (!this._forensicBarkTick) this._forensicBarkTick = Object.create(null);
    const now = this.tickCount || 0;
    const lastGlobal = this._forensicBarkTick[barkKey];
    if (lastGlobal !== undefined && (now - lastGlobal) < globalCdTicks) return false;
    if (caseOrKey && typeof caseOrKey === 'object') {
      if (!caseOrKey._barkCounts) caseOrKey._barkCounts = Object.create(null);
      const cur = caseOrKey._barkCounts[barkKey] || 0;
      if (cur >= maxPerCase) return false;
      caseOrKey._barkCounts[barkKey] = cur + 1;
    }
    this._forensicBarkTick[barkKey] = now;
    return true;
  },

  // v2.9.4: Airtight in-jail alibi check for murder/arson cases
  hasJailAlibiForCase(caseOrId, suspectId) {
    if (!caseOrId || !suspectId) return false;
    const c = typeof caseOrId === 'object' ? caseOrId : this.getCaseById(caseOrId);
    if (!c) return false;
    const cType = c.crimeType || 'murder';
    if (cType !== 'murder' && cType !== 'arson') return false;
    if (c.alibiJailedIds && c.alibiJailedIds.indexOf(suspectId) >= 0) return true;
    const roster = this._npcsRef;
    const s = roster && roster[suspectId - 1];
    if (s && s.isImprisoned && s.jailedSinceTick > 0 && s.jailedSinceTick <= (c.tickCreated || 0)) return true;
    return false;
  },

  // v2.9.4: Centralized exile title cleanup so unreformed exiles never keep civic/craft callings
  applyExileStatusCleanup(npc) {
    if (!npc) return;
    const prevCalling = npc.calling;
    if (prevCalling && prevCalling !== 'Drifter') {
      npc.formerCalling = prevCalling;
    }
    npc.calling = 'Drifter';
    npc.callingLocked = true;
      if (prevCalling === 'Gravetender') {
        if (npc.dropCarriedCorpse) npc.dropCarriedCorpse(this);
        if (this.releaseUndertakerClaims) this.releaseUndertakerClaims(npc.id, this._npcsRef);
      }
      if (this.onSectorManagerLost) this.onSectorManagerLost(npc.id, this._npcsRef, this.log);
    if (npc.geniusRole) npc.geniusRole = '';
    npc.warmingUpIndoors = false;
    npc._eveningDestKind = '';
    npc._eveningDestUntil = 0;
    npc._matPickupKey = '';
    npc._matPickupUntil = 0;
  },

  recordCaseAnchor(caseId, suspectId, reason) {
    if (!caseId || !suspectId || !reason) return false;
    const c = this.getCaseById(caseId);
    if (!c || c.resolved) return false;
    if (this.hasJailAlibiForCase(c, suspectId)) return false;
    if (!this.isHardAnchorReason(reason)) {
      let soft = c.softClues[suspectId];
      if (!soft) {
        soft = [];
        c.softClues[suspectId] = soft;
      }
      if (soft.indexOf(reason) === -1) soft.push(reason);
      return false;
    }
    if (reason === 'sleuth_forensic_anchor') {
      if (c.sleuthSuspectId > 0 && c.sleuthSuspectId !== suspectId) return false;
      if (!c.sleuthSuspectId) c.sleuthSuspectId = suspectId;
    }
    let list = c.anchors[suspectId];
    if (!list) {
      list = [];
      c.anchors[suspectId] = list;
    }
    if (list.indexOf(reason) === -1) {
      list.push(reason);
    }
    return true;
  },

  recordPanicPileOn(caseId, suspectId, accuserId, isEligibleScapegoat) {
    if (!caseId || !suspectId || !accuserId || !isEligibleScapegoat) return false;
    const c = this.getCaseById(caseId);
    if (!c || c.resolved) return false;
    if (this.hasJailAlibiForCase(c, suspectId)) return false;
    // v2.9.4: Sleuth hard forensic anchor strictly blocks panic pile-on against any other suspect
    if (c.sleuthSuspectId > 0 && c.sleuthSuspectId !== suspectId) {
      const ss = this._npcsRef && this._npcsRef[c.sleuthSuspectId - 1];
      if (ss && ss.alive && !this.hasJailAlibiForCase(c, ss.id)) {
        const sAnch = this.getCaseAnchors(c.id, ss.id);
        if (sAnch.indexOf('sleuth_forensic_anchor') >= 0) return false;
      }
    }
    let fanatics = c.panicAccusers[suspectId];
    if (!fanatics) {
      fanatics = [];
      c.panicAccusers[suspectId] = fanatics;
    }
    if (fanatics.indexOf(accuserId) === -1) {
      fanatics.push(accuserId);
    }
    // v1.0.2: Only breaks past 0.58 rumor cap if >= 2 distinct Zealots/Doomsayers pile onto a Scapegoat/Drifter!
    if (fanatics.length >= 2) {
      this.recordCaseAnchor(caseId, suspectId, 'zealot_doomsayer_panic');
      return true;
    }
    return false;
  },

  hasCaseAnchor(caseId, suspectId) {
    const c = this.getCaseById(caseId);
    if (!c) return false;
    const list = this.getCaseAnchors(caseId, suspectId);
    return Boolean(list && list.length > 0);
  },

  getCaseAnchors(caseId, suspectId) {
    const c = this.getCaseById(caseId);
    if (!c || !c.anchors[suspectId]) return [];
    const raw = c.anchors[suspectId];
    if (c.sleuthSuspectId > 0 && c.sleuthSuspectId !== suspectId && raw.indexOf('sleuth_forensic_anchor') >= 0) {
      return raw.filter((r) => r !== 'sleuth_forensic_anchor');
    }
    return raw;
  },

  getCaseSoftClues(caseId, suspectId) {
    const c = this.getCaseById(caseId);
    if (!c || !c.softClues || !c.softClues[suspectId]) return [];
    return c.softClues[suspectId];
  },

  isHighVillageAnxiety(npcs) {
    if (!npcs) return false;
    let adults = 0;
    let stressed = 0;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.alive || n.isExiled || n.getStage() === 'Child') continue;
      adults++;
      if (n.mood === 'Anxious' || n.mood === 'Grieving' || n.mood === 'Desperate' || n.anxiousTimer > 0) {
        stressed++;
      }
    }
    return stressed >= 3 || (adults > 0 && (stressed / adults) >= 0.32);
  },

  broadcastMurderDiscovery(cs, npcs, discoverer) {
    if (!cs || !npcs) return;
    let bestMourner = null;
    let bestBondScore = -999;
    const victim = npcs[cs.victimId - 1];

    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o.alive || o.myMurderCases[cs.id]) continue;

      const isPartner = (victim && (o.partnerId === victim.id || victim.partnerId === o.id));
      const isParentOfDead = victim && victim.parentIds && (victim.parentIds[0] === o.id || victim.parentIds[1] === o.id);
      const isChildOfDead = o.parentIds && (o.parentIds[0] === cs.victimId || o.parentIds[1] === cs.victimId);
      const tr = o.getTrust(cs.victimId);
      const dist = Math.abs(o.x - cs.x) + Math.abs(o.y - cs.y);
      const isCloseFriend = tr > 0.55;
      const isNearby = dist <= 12 && tr >= -0.10;

      if (!isPartner && !isParentOfDead && !isChildOfDead && !isCloseFriend && !isNearby && o !== discoverer) continue;

      if (isPartner) {
        o.partnerId = 0;
        o.latePartnerName = cs.victimName;
      }

      o.griefTimer = (isPartner || isParentOfDead || isChildOfDead) ? 400 : 250;
      o.griefTargetName = cs.victimName;
      o.addJournal(this, `Mourned the murder of ${cs.victimName}`);
      // v1.0.1: Only Partner/Parent/Child of a murder victim roll a 45% chance to awaken [Vengeful]
      if ((isPartner || isParentOfDead || isChildOfDead) && o.awakenTraumaTrait && Math.random() < 0.45) {
        o.awakenTraumaTrait('vengeful', this, `Swore blood vengeance for the murder of ${cs.victimName}`, {
          cause: 'kin_murdered',
          victim: cs.victimName
        });
      }
      o.updateMood(this);

      if (o.getStage() !== 'Child' && !o.pendingMemorial) {
        const isKiller = !cs.isNaturalCorpse && (o.id === cs.killerId || Boolean(o.myMurderCases && o.myMurderCases[cs.id]));
        if (isKiller) continue;
        const bondScore = (isPartner ? 55 : (isParentOfDead || isChildOfDead ? 42 : tr * 25)) - dist * 0.5;
        if (bondScore > bestBondScore) {
          bestBondScore = bondScore;
          bestMourner = o;
        }
      }
    }

    if (bestMourner && (!this.honoredNames || !this.honoredNames[cs.victimName]) &&
        !(this.hasAvailableCustodyOfficer && this.hasAvailableCustodyOfficer(npcs))) {
      bestMourner.pendingMemorial = {
        deceasedId: cs.victimId || 0,
        name: cs.victimName,
        x: cs.x,
        y: cs.y,
        ageDays: cs.victimAge || 20,
        gen: cs.victimGen || 1,
        cause: 'murder',
        homeEstateId: (victim && victim.homeRoomId > 0) ? this.getEstateIdForRoom(victim.homeRoomId) : 0,
        wasCondemned: Boolean(victim && victim.wasCondemned),
        isExiled: Boolean(victim && victim.isExiled),
        isPariah: Boolean(victim && (victim.wasCondemned || victim.isExiled)),
        ticks: 0
      };
    }
  },

  getActiveInmates(npcs = null) {
    const roster = npcs || this._npcsRef;
    const out = [];
    if (!roster) return out;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (n && n.alive && !n.isOffMap && n.isImprisoned) out.push(n);
    }
    return out;
  },

  hasOpenGaolCell(npcs = null) {
    if (this.gaolEstateId <= 0 || !this.gaol) return false;
    const est = this.getEstateById(this.gaolEstateId);
    if (!est || !est.isGaol) return false;
    const roster = npcs || this._npcsRef || [];
    let reserved = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      if (o.isImprisoned || o.detainedById > 0) reserved++;
    }
    return reserved < 2;
  },

  findArrestEscortOfficer(culprit, preferredOfficer = null, npcs = null) {
    const roster = npcs || this._npcsRef || [];
    if (!culprit) return null;
    const isFree = (o) => Boolean(
      o && o.alive && o.id !== culprit.id && !o.isOffMap && !o.isImprisoned &&
      !o.isExiled && !o.isCondemned && (o.detainedById || 0) === 0 &&
      ((o.escortPrisonerId || 0) === 0 || o.escortPrisonerId === culprit.id) &&
      (!o.getStage || o.getStage() !== 'Child') && (o.stunTimer || 0) <= 0
    );

    let freeWatchCount = 0;
    let bestWatch = null;
    let bestWatchD = 99999;
    let bestCitizen = null;
    let bestCitizenD = 99999;
    const reeveId = (this.council && this.council.formed) ? (this.council.reeveId || 0) : 0;
    let freeReeve = null;

    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!isFree(o)) continue;
      const d = Math.max(Math.abs(o.x - culprit.x), Math.abs(o.y - culprit.y));
      if (o.calling === 'Watchman') {
        freeWatchCount++;
        if (d < bestWatchD) {
          bestWatchD = d;
          bestWatch = o;
        }
      } else if ((o.hp || 0) >= 40) {
        if (reeveId > 0 && o.id === reeveId) freeReeve = o;
        if (d < bestCitizenD) {
          bestCitizenD = d;
          bestCitizen = o;
        }
      }
    }

    if (preferredOfficer && isFree(preferredOfficer) &&
        (preferredOfficer.calling === 'Watchman' || freeWatchCount === 0)) {
      return preferredOfficer;
    }
    if (bestWatch) return bestWatch;
    // Zero-Watchman citizen's arrest fallback: Reeve first, then nearest healthy adult
    if (freeReeve) return freeReeve;
    return bestCitizen;
  },

  isPilloryWeatherAndHourSafe() {
    const h = this.hour !== undefined ? this.hour : 12;
    const temp = this.ambientTemp !== undefined ? this.ambientTemp : 10;
    return Boolean(h >= 7.5 && h < 20.5 && temp > -10 && !(this.weather === 'Snow' && temp <= -8));
  },

  hasActivePillory() {
    const T = Sim.CONFIG.TILES;
    const list = this._pillories;
    if (list && list.length > 0) {
      for (let i = 0; i < list.length; i++) {
        const ref = list[i];
        if (!ref || !this.inBounds(ref.x, ref.y)) continue;
        const t = this.grid[ref.y][ref.x];
        if (t && t.type === T.PILLORY && !t.onFire) return true;
      }
    }
    const props = this.playerProps;
    if (props && props.length > 0) {
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (!p || (p.kind !== 'pillory' && p.kind !== 'stocks')) continue;
        const px = p.x0 !== undefined ? p.x0 : p.cx;
        const py = p.y0 !== undefined ? p.y0 : p.cy;
        if (!this.inBounds(px, py)) continue;
        const t = this.grid[py][px];
        if (!t || t.onFire) continue;
        if (t.type === T.PILLORY || p.kind === 'pillory' || p.kind === 'stocks') {
          if (this._pillories) {
            let exists = false;
            for (let j = 0; j < this._pillories.length; j++) {
              if (this._pillories[j].x === px && this._pillories[j].y === py) { exists = true; break; }
            }
            if (!exists) this._pillories.push({ x: px, y: py });
          }
          return true;
        }
      }
    }
    return false;
  },

  initiateGaolArrest(culprit, sentenceDays, reason, preferredOfficer = null, npcs = null, log = null, opts = null) {
    const isTribunalOrOverride = Boolean(opts && (opts.tribunalSentence || opts.overridePillory));
    const convertingRemand = Boolean(isTribunalOrOverride && culprit && culprit.isImprisoned && (culprit.remandCaseId > 0 || (opts && opts.fromRemand)));
    if (!culprit || !culprit.alive || (culprit.isImprisoned && !convertingRemand)) return false;
    if (culprit.inPillory && !isTribunalOrOverride) return false;
    const roster = npcs || this._npcsRef || [];
    if (convertingRemand) {
      return this.imprisonConvict(culprit, sentenceDays, reason, preferredOfficer, roster, log, opts);
    }
    if (culprit.inPillory && isTribunalOrOverride) {
      if (this.releaseFromPillory) {
        this.releaseFromPillory(culprit, 'tribunal_override', roster, log);
      }
      culprit.inPillory = false;
      culprit.pilloryX = -1;
      culprit.pilloryY = -1;
      culprit.pilloryUntilTick = 0;
      culprit.pilloryReason = '';
      culprit.pendingPillory = false;
      culprit.pendingPilloryReason = '';
      culprit.pendingPilloryTicks = 0;
      culprit.pendingPilloryUntilTick = 0;
      opts = Object.assign({}, opts || {}, { immediate: true });
    }
    const isMinorOffense = Boolean(
      !isTribunalOrOverride &&
      !(opts && opts.remandCaseId) &&
      ((opts && opts.shortDetention) || /drunk|pilfer|theft|poach|disorderly|extort|sabotage/i.test(String(reason || '')))
    );
    const isIronLaw = Boolean(this.council && this.council.formed && this.council.regime === 'Iron Law');
    const repeatMinorUnderIronLaw = Boolean(isIronLaw && (culprit.pilloryCount || 0) >= 2);
    const pilSafeNow = this.isPilloryWeatherAndHourSafe();
    const hasAnyPillory = this.hasActivePillory ? this.hasActivePillory() : Boolean(this._pillories && this._pillories.length > 0);
    if (isMinorOffense && !repeatMinorUnderIronLaw && hasAnyPillory && this.findOpenPillory && this.lockInPillory) {
      if (opts && opts.dropStolenTile && opts.dropStolenTile.storage && culprit.inventory) {
        const st = opts.dropStolenTile.storage;
        const inv = culprit.inventory;
        let rem = opts.stolenCount || 2;
        const keys = ['smokedMeat', 'smokedFish', 'grain', 'rations', 'stone', 'wood', 'berries'];
        for (let ki = 0; ki < keys.length && rem > 0; ki++) {
          const k = keys[ki];
          while (rem > 0 && (inv[k] || 0) > 0) {
            inv[k] = Math.max(0, (inv[k] || 0) - 1);
            st[k] = (st[k] || 0) + 1;
            rem--;
          }
        }
      }
      const pilTerm = (opts && opts.pilloryTicks > 0) ? opts.pilloryTicks : 420;
      const openPil = this.findOpenPillory(roster);
      if (pilSafeNow && openPil) {
        return this.lockInPillory(culprit, reason, preferredOfficer, roster, log, openPil, pilTerm);
      }
      // v2.9.6h: Defer Pillory stocks until daytime (07:30-20:30) and non-blizzard ambient temp (> -10C).
      // Do NOT fall through into Town Jail and wipe pendingPillory!
      culprit.pendingPillory = true;
      culprit.pendingPilloryReason = reason || 'minor offense';
      culprit.pendingPilloryTicks = pilTerm;
      culprit.pendingPilloryUntilTick = this.tickCount + 1260;
      culprit.arrestWantedUntil = 0;
      culprit.detainedById = 0;
      culprit._pendingJailDays = 0;
      culprit._pendingJailReason = '';
      culprit._pendingJailShort = false;
      culprit._pendingRemandCaseId = 0;
      const emitLog = typeof log === 'function' ? log : this.log;
      if (emitLog) {
        emitLog(`${culprit.name} was cited for morning Stocks (${culprit.pendingPilloryReason}).`, 'crime', { pos: [culprit.x, culprit.y], npcId: culprit.id });
      }
      return true;
    }
    if (!this.gaol) return false;
    const gaol = this.gaol;

    // Return loot immediately when caught stealing so culprit doesn't keep stolen goods
    if (opts && opts.dropStolenTile && opts.dropStolenTile.storage && culprit.inventory) {
      const st = opts.dropStolenTile.storage;
      const inv = culprit.inventory;
      let rem = opts.stolenCount || 2;
      const keys = ['smokedMeat', 'smokedFish', 'grain', 'rations', 'stone', 'wood', 'berries'];
      for (let ki = 0; ki < keys.length && rem > 0; ki++) {
        const k = keys[ki];
        while (rem > 0 && (inv[k] || 0) > 0) {
          inv[k]--;
          st[k] = (st[k] || 0) + 1;
          rem--;
        }
      }
    }

    const doorX = gaol.doorX >= 0 ? gaol.doorX : gaol.cellX;
    const doorY = gaol.doorY >= 0 ? gaol.doorY : gaol.cellY;
    const distDoor = Math.max(Math.abs(culprit.x - doorX), Math.abs(culprit.y - doorY));
    const distCell = Math.max(Math.abs(culprit.x - gaol.cellX), Math.abs(culprit.y - gaol.cellY));
    if ((opts && opts.immediate === true) || distDoor <= 1 || distCell <= 1) {
      return this.imprisonConvict(culprit, sentenceDays, reason, preferredOfficer, roster, log, opts);
    }

    if (!this.hasOpenGaolCell(roster)) return false;

    const isShort = Boolean(opts && opts.shortDetention);
    const remandCaseId = (opts && opts.remandCaseId) ? opts.remandCaseId : 0;
    culprit._pendingJailDays = sentenceDays || (isShort ? 1 : 2);
    culprit._pendingJailReason = reason || 'village crimes';
    culprit._pendingJailShort = isShort;
    culprit._pendingRemandCaseId = remandCaseId;
    culprit.arrestWantedUntil = Math.max(culprit.arrestWantedUntil || 0, this.tickCount + 420);

    const officer = this.findArrestEscortOfficer(culprit, preferredOfficer, roster);
    if (!officer) {
      if (opts && opts.tribunalSentence && this.gaol) {
        return this.imprisonConvict(culprit, sentenceDays, reason, preferredOfficer, roster, log, Object.assign({}, opts, { immediate: true }));
      }
      return false;
    }

    officer.isSleeping = false;
    officer.homeProject = null;
    officer.bridgeTarget = null;
    officer.journeyLock = null;
    if (officer.combatTargetId === culprit.id) {
      officer.combatTargetId = 0;
      officer.combatTimer = 0;
    }
    officer.escortPrisonerId = culprit.id;
    officer._escortTicks = 0;

    const offDist = Math.max(Math.abs(officer.x - culprit.x), Math.abs(officer.y - culprit.y));
    const emitLog = typeof log === 'function' ? log : this.log;
    if (offDist <= 2) {
      culprit.detainedById = officer.id;
      culprit._escortTicks = 0;
      culprit.combatTargetId = 0;
      culprit.combatTimer = 0;
      culprit.fleeTarget = null;
      culprit.isSleeping = false;
      culprit.homeProject = null;
      culprit.bridgeTarget = null;
      culprit.journeyLock = null;
      if (culprit.dropCarriedCorpse) culprit.dropCarriedCorpse(this);
      if (culprit.clearWorkErrand) culprit.clearWorkErrand();
      officer.action = `Escorting ${culprit.name} to Town Jail`;
      culprit.action = `Marched to Town Jail by ${officer.name}`;
      officer.say(`Hold it, ${culprit.name}—off to the Town Jail!`, 'danger', true, `Detained ${culprit.name} for Jail escort`);
      let appVigId = 0;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const av = Sim.DVR.recordVignette(this, {
          category: 'apprehension',
          headline: `Apprehended: ${culprit.name}`,
          x: culprit.x,
          y: culprit.y,
          actor: officer,
          target: culprit,
          targetFlags: { inIrons: true },
          verdict: 'APPREHENDED'
        });
        if (av) appVigId = av.id;
      }
      if (emitLog) {
        emitLog(`ARREST! ${officer.name} detained ${culprit.name} (${culprit._pendingJailReason}) and began escorting them to Town Jail.`, 'crime', { pos: [culprit.x, culprit.y], npcId: culprit.id, vignetteId: appVigId });
      }
    } else {
      officer.action = `Pursuing suspect ${culprit.name}!`;
      officer.say(`Halt, ${culprit.name}!`, 'danger', true, `Pursuing ${culprit.name} for arrest`);
      let pVigId = 0;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const pv = Sim.DVR.recordVignette(this, {
          category: 'pursuit',
          subMode: 'arrest_chase',
          headline: `Hot Pursuit: ${officer.name} chasing ${culprit.name}`,
          x: culprit.x,
          y: culprit.y,
          originX: officer.x,
          originY: officer.y,
          actor: officer,
          target: culprit
        });
        if (pv) pVigId = pv.id;
      }
      if (emitLog) {
        emitLog(`PURSUIT! ${officer.name} set off after ${culprit.name} (${culprit._pendingJailReason})!`, 'crime', { pos: [culprit.x, culprit.y], npcId: culprit.id, vignetteId: pVigId });
      }
    }
    return true;
  },

  imprisonConvict(convict, sentenceDays, reason, wardenNpc = null, npcs = null, log = null, opts = null) {
    if (!convict || !convict.alive || !this.gaol) return false;
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcsRef || [];
    const gaol = this.gaol;
    const isShortDetention = Boolean(opts && opts.shortDetention);
    const remandCaseId = (opts && opts.remandCaseId) ? opts.remandCaseId : 0;
    const alreadyInCell = Boolean(
      convict.isImprisoned && this.inBounds(convict.x, convict.y) &&
      this.grid[convict.y] && this.grid[convict.y][convict.x] &&
      this.grid[convict.y][convict.x].roomId === gaol.roomId
    );
    const clampedDays = isShortDetention
      ? Math.max(1, Math.min(2, sentenceDays || 1))
      : Math.max(2, Math.min(8, sentenceDays || 4));
    const totalTicks = Math.round(clampedDays * 24 * (Sim.CONFIG.TICKS_PER_HOUR || 25));

    // Halt any ongoing combat targeting or initiated by the newly imprisoned convict
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive) continue;
      if (o.combatTargetId === convict.id) {
        o.combatTargetId = 0;
        o.combatTimer = 0;
        o._lethalFightTargetId = 0;
      }
      if (o.escortPrisonerId === convict.id) {
        o.escortPrisonerId = 0;
        o._escortTicks = 0;
      }
    }

    // v2.5.2: Tribunal / Gaol imprisonment always overrides and clears an active Oak Pillory sentence
    if (convict.inPillory && this.releaseFromPillory) {
      this.releaseFromPillory(convict, 'imprisoned', roster, log);
    }
    convict.inPillory = false;
    convict.pilloryX = -1;
    convict.pilloryY = -1;
    convict.pilloryUntilTick = 0;
    convict.pilloryReason = '';
    if (!(opts && opts.preservePendingPillory && !isTribunalOrOverride)) {
      convict.pendingPillory = false;
      convict.pendingPilloryReason = '';
      convict.pendingPilloryTicks = 0;
      convict.pendingPilloryUntilTick = 0;
    }

    convict.isImprisoned = true;
    convict.jailedSinceTick = this.tickCount;
    convict.arrestWantedUntil = 0;
    convict.warmingUpIndoors = false;
    convict._eveningDestKind = '';
    convict._eveningDestUntil = 0;
    convict._matPickupKey = '';
    convict._matPickupUntil = 0;
    convict.detainedById = 0;
    convict._escortTicks = 0;
    convict._pendingJailDays = 0;
    convict._pendingJailReason = '';
    convict._pendingJailShort = false;
    convict._pendingRemandCaseId = 0;
    convict.isCondemned = false;
    convict.condemnedTimer = 0;
    convict.condemnedCase = null;
    convict.isExiled = false;
    convict.isOffMap = false;
    convict.fleeingToOutlands = false;
    convict.exileMission = null;
    convict.combatTargetId = 0;
    convict.combatTimer = 0;
    convict._lethalFightTargetId = 0;
    convict.fleeTarget = null;
    convict.journeyLock = null;
    convict.homeProject = null;
    convict.bridgeTarget = null;
    if (convict.dropCarriedCorpse) convict.dropCarriedCorpse(this);
    convict.isSleeping = false;
    convict.squatEstateId = 0;
    convict.witnessedThefts = 0;
    convict.caughtTheftTimer = 0;
    if (convict.clearWorkErrand) convict.clearWorkErrand();

    convict.jailTicksRemaining = totalTicks;
    convict.jailTotalTicks = totalTicks;
    convict.jailShortDetention = isShortDetention;
    convict.remandCaseId = remandCaseId;
    convict.jailRehabBonus = 0;
    convict.jailStarvedTicks = 0;
    convict.jailLastFedDay = this.day - 1;
    convict.jailReason = reason || 'village crimes';
    const PUBLIC_TRUST_CALLINGS = ['Gravetender', 'Watchman', 'Hearth Priest', 'Healer', 'Tavernkeep'];
    const isSeriousJail = Boolean(remandCaseId > 0 || !isShortDetention || /murder|arson|extort|racket|cult|poison/i.test(reason || ''));
    if (isSeriousJail || (opts && opts.tribunalSentence)) {
      convict.convictedCriminal = true;
    }
    if (isSeriousJail && !convict.geniusRole && PUBLIC_TRUST_CALLINGS.indexOf(convict.calling) !== -1) {
      const strippedRole = convict.calling;
      convict.calling = 'Drifter';
      convict.callingLocked = true;
      convict._callingRetentionUntil = 0;
      if (strippedRole === 'Gravetender') {
        if (convict.dropCarriedCorpse) convict.dropCarriedCorpse(this);
        if (this.releaseUndertakerClaims) this.releaseUndertakerClaims(convict.id, this._npcsRef);
      }
      if (this.onSectorManagerLost) this.onSectorManagerLost(convict.id, this._npcsRef, this.log);
      if (convict.addJournal) convict.addJournal(this, `Stripped of ${strippedRole} office upon imprisonment`);
      if (Sim.Logger) {
        Sim.Logger.record('CALLING', `${convict.name} stripped of ${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(strippedRole) : strippedRole} office upon Town Jail confinement (${convict.jailReason})`, {
          subtype: 'civic_calling_stripped',
          npc: convict.name,
          npcId: convict.id,
          prevCalling: strippedRole,
          calling: 'Drifter',
          remandCaseId
        }, this);
      }
    }
    if (convict.adjustPsyche) convict.adjustPsyche(-12);
    if (convict.tool && convict.tool !== 'none') {
      convict.confiscatedTool = convict.tool;
      convict.tool = 'none';
    }

    // Place convict onto an unoccupied interior cell tile (keep current cell tile if converting an active remand)
    let destX = alreadyInCell ? convict.x : gaol.cellX;
    let destY = alreadyInCell ? convict.y : gaol.cellY;
    const rm = this.getRoomById(gaol.roomId);
    if (!alreadyInCell && rm && rm.tiles && rm.tiles.length > 0) {
      let picked = false;
      for (let i = 0; i < rm.tiles.length; i++) {
        const idx = rm.tiles[i];
        const tx = idx % this.w;
        const ty = (idx / this.w) | 0;
        const tp = this.grid[ty][tx].type;
        if (!tp.walkable || tp.isDoor) continue;
        let occ = false;
        for (let j = 0; j < roster.length; j++) {
          const o = roster[j];
          if (o && o !== convict && o.alive && !o.isOffMap && o.x === tx && o.y === ty) {
            occ = true;
            break;
          }
        }
        if (!occ) {
          destX = tx;
          destY = ty;
          picked = true;
          if (tp !== T.BED) break;
        }
      }
      if (!picked && gaol.bedX >= 0) {
        destX = gaol.bedX;
        destY = gaol.bedY;
      }
    }

    convict.x = destX;
    convict.y = destY;
    convict.rx = destX;
    convict.ry = destY;
    if (remandCaseId > 0) {
      convict.action = 'Remanded in Town Jail (pending autopsy)';
      convict.say('Waiting in jail until the coroner finishes...', 'danger', true, 'Remanded pending Coroner\'s Report!');
      convict.addJournal(this, `Remanded in the Town Jail pending autopsy (${convict.jailReason})`);
    } else {
      convict.action = `Locked in Town Jail (${clampedDays}d sentence)`;
      convict.say('Okay, maybe I went too far...', 'danger', true, 'Locked inside the Town Jail!');
      convict.addJournal(this, `Imprisoned in the Town Jail for ${clampedDays} days (${convict.jailReason})`);
      if (convict.societyId > 0 && this.dismantleSociety) {
        const cSoc = this.getSocietyById(convict.societyId);
        if (cSoc && !cSoc.dismantled && (convict.societyRank === 'leader' || cSoc.leaderId === convict.id)) {
          this.dismantleSociety(cSoc, 'leader_imprisoned', wardenNpc, roster, log);
        }
      }
    }

    // Escorting Watchman / lead authority steps outside the cell door / iron bars
    let escort = wardenNpc;
    if (!escort || !escort.alive || escort.calling !== 'Watchman') {
      for (let i = 0; i < roster.length; i++) {
        const w = roster[i];
        if (w && w.alive && !w.isOffMap && !w.isExiled && !w.isImprisoned && w.calling === 'Watchman') {
          escort = w;
          break;
        }
      }
      if (!escort && wardenNpc && wardenNpc.alive) escort = wardenNpc;
    }
    if (escort && escort !== convict && gaol.doorX >= 0) {
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (let di = 0; di < 4; di++) {
        const nx = gaol.doorX + dirs[di][0];
        const ny = gaol.doorY + dirs[di][1];
        if (!this.inBounds(nx, ny)) continue;
        const nt = this.grid[ny][nx];
        if (!nt.isIndoors && nt.type.walkable && !nt.type.isDoor) {
          escort.x = nx;
          escort.y = ny;
          escort.rx = nx;
          escort.ry = ny;
          break;
        }
      }
      escort.action = remandCaseId > 0 ? `Remanded ${convict.name} pending autopsy` : `Escorted ${convict.name} to Town Jail`;
      escort.say(
        remandCaseId > 0
          ? `Held in custody, ${convict.name}, until the coroner's report is filed!`
          : `Into the cell, ${convict.name}! ${clampedDays} days behind bars!`,
        'warn',
        true,
        remandCaseId > 0 ? 'Remanded suspect pending autopsy!' : 'Locked a convict in the Town Jail!'
      );
    }

    if (remandCaseId <= 0) {
      this.stats.imprisonments = (this.stats.imprisonments || 0) + 1;
    }
    this._estateResCacheTick = -1;

    if (Sim.Logger) {
      if (remandCaseId > 0) {
        Sim.Logger.record('GAOL', `${convict.name} remanded in Town Jail pending autopsy (${convict.jailReason})`, {
          subtype: 'remanded_pending_autopsy',
          caseId: remandCaseId,
          convict: convict.name,
          convictId: convict.id,
          calling: convict.calling,
          traits: convict.traits ? [...convict.traits] : [],
          jailTicks: totalTicks,
          reason: convict.jailReason,
          warden: escort ? escort.name : null,
          pos: [destX, destY]
        }, this);
      } else {
        const shortSubtype = (opts && opts.arrestSubtype)
          ? opts.arrestSubtype
          : (/poach/i.test(convict.jailReason) ? 'poaching_arrest' : (/theft|pilfer|steal|market/i.test(convict.jailReason) ? 'theft_arrest' : 'drunk_disorderly_arrest'));
        Sim.Logger.record(isShortDetention ? 'GAOL' : 'IMPRISONED', `${convict.name} locked in Town Jail for ${clampedDays}d (${convict.jailReason})`, {
          subtype: isShortDetention ? shortSubtype : 'imprisoned',
          convict: convict.name,
          convictId: convict.id,
          calling: convict.calling,
          traits: convict.traits ? [...convict.traits] : [],
          sentenceDays: clampedDays,
          jailTicks: totalTicks,
          reason: convict.jailReason,
          warden: escort ? escort.name : null,
          pos: [destX, destY]
        }, this);
      }
    }

    let impVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const iv = Sim.DVR.recordVignette(this, {
        category: 'imprisoned',
        subtype: remandCaseId > 0 ? 'gaol_remand' : 'gaol_lockup',
        subMode: remandCaseId > 0 ? 'remand' : 'gaol',
        badgeText: remandCaseId > 0 ? 'REMAND' : 'TOWN JAIL',
        targetProp: 'cell_bars',
        headline: remandCaseId > 0 ? `Remanded: ${convict.name}` : `Imprisoned: ${convict.name}`,
        x: destX,
        y: destY,
        stageBackdrop: 'stone_gaol',
        actor: escort || convict,
        target: convict,
        targetFlags: { inIrons: true },
        verdict: remandCaseId > 0 ? 'REMANDED FOR AUTOPSY' : `TOWN JAIL \u2022 ${clampedDays} DAY${clampedDays === 1 ? '' : 'S'}`
      });
      if (iv) impVigId = iv.id;
    }

    const emitLog = log || this.log;
    if (emitLog) {
      const escortName = escort ? escort.name : 'The Guards';
      if (remandCaseId > 0) {
        emitLog(
          `REMANDED! ${escortName} detained ${convict.name} in the Town Jail pending the Coroner's Report (${convict.jailReason})!`,
          'crime',
          { pos: [destX, destY], npcId: convict.id, vignetteId: impVigId }
        );
      } else {
        emitLog(
          `IMPRISONED! ${escortName} locked ${convict.name} in the Town Jail for ${clampedDays} days (${convict.jailReason})!`,
          'crime',
          { pos: [destX, destY], npcId: convict.id, vignetteId: impVigId }
        );
      }
    }
    return true;
  },

  releaseRemandedSuspect(caseObj, npcs = null, log = null) {
    if (!caseObj || !(caseObj.remandedSuspectId > 0)) return false;
    const roster = npcs || this._npcsRef || [];
    const s = roster[caseObj.remandedSuspectId - 1];
    const oldRemandId = caseObj.remandedSuspectId;
    caseObj.remandedSuspectId = 0;
    if (!s || !s.alive || !s.isImprisoned || s.remandCaseId !== caseObj.id) return false;
    s.isImprisoned = false;
    s.jailedSinceTick = 0;
    s.remandCaseId = 0;
    s.jailTicksRemaining = 0;
    s.jailShortDetention = false;
    s.jailReason = '';
    s._canTraverseCellDoor = false;
    if (s.tool === 'none' && s.confiscatedTool && s.confiscatedTool !== 'none') {
      s.tool = s.confiscatedTool;
      s.confiscatedTool = 'none';
    }
    if (this.ejectNpcToClearExterior) {
      this.ejectNpcToClearExterior(s, false);
    }
    s.action = 'Released from remand';
    this._estateResCacheTick = -1;
    const emitLog = log || this.log;
    if (emitLog) {
      emitLog(`RELEASED: ${s.name} was released from Town Jail remand on Case #${oldRemandId}.`, 'life', { pos: [s.x, s.y], npcId: s.id });
    }
    return true;
  },

  recordUniqueExile(npc, isTribunal = false) {
    if (!npc) return;
    if (isTribunal) {
      this.stats.tribunalExiles = (this.stats.tribunalExiles || 0) + 1;
    }
    if (!npc._countedAsExile) {
      npc._countedAsExile = true;
      this.stats.exiles = (this.stats.exiles || 0) + 1;
    }
  },

  removeFromOutlands(npc) {
    if (!npc || !this.outlands) return false;
    let removed = false;
    for (let i = this.outlands.length - 1; i >= 0; i--) {
      if (this.outlands[i] === npc || this.outlands[i].id === npc.id) {
        this.outlands.splice(i, 1);
        removed = true;
      }
    }
    this.stats.outlandsExiles = this.outlands.length;
    return removed;
  },

  enterOutlands(npc, log = null, opts = null) {
    if (!npc || !npc.alive) return false;
    const fromTribunal = Boolean(opts && opts.fromTribunal);
    // v1.9.0a: Prevent housed Geniuses, Council officials, and manor-owning specialists from voluntarily walking out into Outlands!
    if (!fromTribunal && !npc.isExiled && !npc.isCondemned) {
      const isCouncil = Boolean(this.council && this.council.formed &&
        (this.council.reeveId === npc.id || this.council.wardenId === npc.id || this.council.stewardId === npc.id));
      const isAnchoredSpecialist = Boolean(npc.geniusRole || isCouncil || (npc.homeRoomId > 0 && npc.calling && npc.calling !== 'Drifter'));
      if (isAnchoredSpecialist) return false;
      if (npc.homeRoomId > 0 && npc.hunger >= 18) return false;
    }
    const lastX = this.inBounds(npc.x, npc.y) ? npc.x : 0;
    const lastY = this.inBounds(npc.x, npc.y) ? npc.y : 0;
    const roster = this._npcsRef || [];

    this.cleanupDeadOrExiledNpcRefs(npc.id, roster, true, 0);
    this.recordUniqueExile(npc, false);

    this.applyExileStatusCleanup(npc);
    npc.isExiled = true;
    npc.isImprisoned = false;
    npc.jailedSinceTick = 0;
    npc.isCondemned = false;
    npc.condemnedTimer = 0;
    npc.isOffMap = true;
    npc.fleeingToOutlands = false;
    npc.exileMission = null;
    npc.isSleeping = false;
    npc.bubble = null;
    npc.combatTargetId = 0;
    npc.combatTimer = 0;
    npc._lethalFightTargetId = 0;
    npc.fleeTarget = null;
    npc.journeyLock = null;
    npc.homeProject = null;
    npc.squatEstateId = 0;
    npc.homeRoomId = 0;
    if (Array.isArray(this.estates)) {
      for (let ei = 0; ei < this.estates.length; ei++) {
        const est = this.estates[ei];
        if (!est) continue;
        if (Array.isArray(est.owners)) est.owners = est.owners.filter((id) => id !== npc.id);
        if (Array.isArray(est.residents)) {
          est.residents = est.residents.filter((r) => ((r && typeof r === 'object') ? r.id : r) !== npc.id);
        }
        if (est.ownerId === npc.id) {
          est.ownerId = (Array.isArray(est.owners) && est.owners.length > 0) ? est.owners[0] : 0;
        }
        const noOwners = (!est.ownerId || est.ownerId <= 0) && (!Array.isArray(est.owners) || est.owners.length === 0);
        const noRes = !Array.isArray(est.residents) || est.residents.length === 0;
        if (noOwners && noRes && !Sim.isCivicEstate(est)) {
          est.isVacant = true;
          if (!est.vacantSinceDay) est.vacantSinceDay = this.day || 1;
        }
      }
    }
    if (npc.dropCarriedCorpse) npc.dropCarriedCorpse(this);
    npc._lastValleyEdgeX = lastX;
    npc._lastValleyEdgeY = lastY;
    npc.x = -999;
    npc.y = -999;
    npc.rx = -999;
    npc.ry = -999;
    npc.action = 'Surviving in the distant Outlands';

    let exists = false;
    for (let i = 0; i < this.outlands.length; i++) {
      if (this.outlands[i].id === npc.id) {
        exists = true;
        break;
      }
    }
    if (!exists) {
      this.outlands.push(npc);
    }
    this.stats.outlandsExiles = this.outlands.length;
    this._estateResCacheTick = -1;

    if (Sim.Logger) {
      Sim.Logger.record('EXILE', `${npc.name} crossed the valley border into the off-map Outlands`, {
        subtype: 'entered_outlands',
        npc: npc.name,
        npcId: npc.id,
        outlandsCount: this.outlands.length,
        exitPos: [lastX, lastY]
      }, this);
    }
    return true;
  },

  returnFromOutlands(npc, entryX, entryY, mission) {
    if (!npc || !npc.alive) return false;
    this.removeFromOutlands(npc);
    this.applyExileStatusCleanup(npc);
    npc.isExiled = true;
    npc.isOffMap = false;
    npc.fleeingToOutlands = false;
    npc.isSleeping = false;
    npc.combatTargetId = 0;
    npc.combatTimer = 0;
    npc.fleeTarget = null;
    npc.journeyLock = null;
    npc.x = entryX;
    npc.y = entryY;
    npc.rx = entryX;
    npc.ry = entryY;
    if (typeof npc.renderX === 'number') npc.renderX = entryX;
    if (typeof npc.renderY === 'number') npc.renderY = entryY;
    // v1.2.1 / v3.5.1: 30-tick unconditional border-exit grace (no same-tick Outlands bounce) + 90-tick raid grace + 2-day solo cooldown!
    npc._exileBorderGraceUntil = this.tickCount + 30;
    npc._raidGraceUntil = this.tickCount + 90;
    npc._nextRaidAllowedDay = this.day + 2;
    npc.exileMission = mission || { type: 'pilfer', targetX: -1, targetY: -1, targetId: 0, startTick: this.tickCount };
    npc.action = `Sneaking in from Outlands (${npc.exileMission.type})`;
    this.stats.exileIncursions = (this.stats.exileIncursions || 0) + 1;

    if (Sim.Logger) {
      Sim.Logger.record('EXILE', `${npc.name} snuck back from Outlands at (${entryX},${entryY}) on nocturnal ${npc.exileMission.type} raid`, {
        subtype: 'nocturnal_incursion',
        npc: npc.name,
        npcId: npc.id,
        mission: npc.exileMission.type,
        entryPos: [entryX, entryY]
      }, this);
    }
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const watch = this.getCouncilOfficial ? (this.getCouncilOfficial('warden', this._npcsRef || []) || this.getCouncilOfficial('reeve', this._npcsRef || [])) : null;
      const exl = Sim.DVR.recordVignette(this, {
        category: 'exile_alert',
        headline: `Outlaw Incursion: ${npc.name} Returns`,
        x: entryX,
        y: entryY,
        actor: npc,
        target: watch || null,
        weaponUsed: npc.tool || 'stone_axe'
      });
      if (exl && exl.id > 0 && this.log) {
        this.log(`OUTLAW INCURSION! Exiled ${npc.name} crept back across the valley border!`, 'crime', { pos: [entryX, entryY], npcId: npc.id, vignetteId: exl.id });
      }
    }
    return true;
  },

  stepOutlandsDaily(log = null) {
    if (!this.outlands || this.outlands.length === 0) {
      this.stats.outlandsExiles = 0;
      return;
    }
    const emitLog = log || this.log;
    for (let i = this.outlands.length - 1; i >= 0; i--) {
      const npc = this.outlands[i];
      if (!npc || !npc.alive || !npc.isOffMap) {
        this.outlands.splice(i, 1);
        continue;
      }

      // Daily off-map aging (+1.0 day per midnight tick, zero per-tick CPU!)
      npc.ageDays = (npc.ageDays || 20) + 1.0;
      if (npc.ageDays >= (npc.maxLifespan || 72)) {
        this.outlands.splice(i, 1);
        npc.isOffMap = false;
        npc.x = npc._lastValleyEdgeX || 0;
        npc.y = npc._lastValleyEdgeY || 0;
        npc.die(`${npc.name} (Outcast) perished of old age in the distant Outlands.`, emitLog, this, 'oldAge');
        continue;
      }

      // Harsh Outlands Winter survival check
      if (this.season === 'Winter') {
        let winterHazard = 0.12;
        if (this.weather === 'Snow') winterHazard += 0.05;
        if (npc.hp < 55) winterHazard += 0.06;
        if (npc.hasTrait && (npc.hasTrait('frostborn') || npc.hasTrait('stoic'))) winterHazard *= 0.45;
        if (npc.formerCalling === 'Pathfinder' || npc.calling === 'Pathfinder') winterHazard *= 0.65;
        if (npc.hasTrait && npc.hasTrait('cold_blooded')) winterHazard *= 1.35;

        if (Math.random() < winterHazard) {
          this.outlands.splice(i, 1);
          npc.isOffMap = false;
          npc.x = npc._lastValleyEdgeX || 0;
          npc.y = npc._lastValleyEdgeY || 0;
          npc.warmth = 0;
          npc.die(`${npc.name} (Outcast) froze to death in the harsh Outlands winter.`, emitLog, this, 'cold');
          continue;
        }
      }

      // Rough wilderness sustenance for surviving Outcasts
      npc.hunger = Math.max(46, Math.min(82, (npc.hunger || 60) * 0.92 + 6));
      npc.warmth = this.season === 'Winter' ? Math.max(44, (npc.warmth || 60) * 0.9) : 78;
      npc.hp = Math.min(npc.maxHp || 100, (npc.hp || 80) + 7);
    }
    this.stats.outlandsExiles = this.outlands.length;
  },

  findDarkMapEdgeSpawn(npcs) {
    const W = this.w;
    const H = this.h;
    const roster = npcs || this._npcsRef || [];
    let bestX = -1;
    let bestY = -1;
    let bestScore = -9999;

    const scoreCandidate = (ex, ey, requireDark, minClanDist) => {
      if (!this.inBounds(ex, ey)) return;
      if (this.isTileUnlocked && !this.isTileUnlocked(ex, ey)) return;
      const T = Sim.CONFIG.TILES;
      const tile = this.grid[ey][ex];
      if (!tile || tile.frontierLocked || !this.isTileWalkable(tile) || tile.type === T.WATER ||
          tile.onFire || tile.isIndoors || (this.isAnyDoorTile && this.isAnyDoorTile(tile.type)) ||
          (this.isHardNaturalObstacle && this.isHardNaturalObstacle(tile.type))) {
        return;
      }
      if (this._landCompDirty && this.recalculateLandConnectivity) this.recalculateLandConnectivity();
      if (this.landCompGrid && this._primaryLandComp > 0 &&
          this.landCompGrid[ey * W + ex] !== this._primaryLandComp) {
        return;
      }
      const light = this.getLightLevelAt(ex, ey);
      if (requireDark && light > 0) return;

      let nearestClan = 999;
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isOffMap || o.isExiled) continue;
        const d = Math.abs(o.x - ex) + Math.abs(o.y - ey);
        if (d < nearestClan) nearestClan = d;
      }
      if (nearestClan < minClanDist) return;

      const score = Math.min(28, nearestClan) + (light === 0 ? 8 : 0) + Math.random() * 4;
      if (score > bestScore) {
        bestScore = score;
        bestX = ex;
        bestY = ey;
      }
    };

    // Sample perimeter candidates 2-3 tiles inward from unlockedBounds so exiles never spawn inside atUnlockedEdge
    const ub = this.unlockedBounds || { minX: 0, minY: 0, maxX: W, maxY: H };
    const uW = Math.max(1, ub.maxX - ub.minX);
    const uH = Math.max(1, ub.maxY - ub.minY);
    const inset = (uW >= 10 && uH >= 10) ? 3 : 2;
    const minInX = Math.min(ub.maxX - 1 - inset, ub.minX + inset);
    const maxInX = Math.max(minInX, ub.maxX - 1 - inset);
    const minInY = Math.min(ub.maxY - 1 - inset, ub.minY + inset);
    const maxInY = Math.max(minInY, ub.maxY - 1 - inset);
    const spanX = Math.max(1, maxInX - minInX + 1);
    const spanY = Math.max(1, maxInY - minInY + 1);
    for (let attempt = 0; attempt < 40; attempt++) {
      const side = (attempt + this.tickCount) & 3;
      let ex = minInX;
      let ey = minInY;
      if (side === 0) {
        ex = minInX + Math.floor(Math.random() * spanX);
        ey = minInY;
      } else if (side === 1) {
        ex = minInX + Math.floor(Math.random() * spanX);
        ey = maxInY;
      } else if (side === 2) {
        ex = minInX;
        ey = minInY + Math.floor(Math.random() * spanY);
      } else {
        ex = maxInX;
        ey = minInY + Math.floor(Math.random() * spanY);
      }
      if (this.isTileUnlocked && !this.isTileUnlocked(ex, ey)) continue;
      scoreCandidate(ex, ey, true, 9);
    }

    // Deterministic unlocked-border fallback scan (inset 2 -> inset 1 inside ub; never locked frontier!)
    if (bestX < 0) {
      for (let fbInset = 2; fbInset >= 1 && bestX < 0; fbInset--) {
        const fx0 = Math.max(1, ub.minX + fbInset);
        const fx1 = Math.min(W - 2, ub.maxX - 1 - fbInset);
        const fy0 = Math.max(1, ub.minY + fbInset);
        const fy1 = Math.min(H - 2, ub.maxY - 1 - fbInset);
        if (fx1 < fx0 || fy1 < fy0) continue;
        for (let pass = 0; pass < 2 && bestX < 0; pass++) {
          const reqDark = pass === 0;
          const minClan = pass === 0 ? 9 : 4;
          for (let x = fx0; x <= fx1; x += 2) {
            if (!this.isTileUnlocked || this.isTileUnlocked(x, fy0)) scoreCandidate(x, fy0, reqDark, minClan);
            if (!this.isTileUnlocked || this.isTileUnlocked(x, fy1)) scoreCandidate(x, fy1, reqDark, minClan);
          }
          for (let y = fy0; y <= fy1; y += 2) {
            if (!this.isTileUnlocked || this.isTileUnlocked(fx0, y)) scoreCandidate(fx0, y, reqDark, minClan);
            if (!this.isTileUnlocked || this.isTileUnlocked(fx1, y)) scoreCandidate(fx1, y, reqDark, minClan);
          }
        }
      }
    }
    return bestX >= 0 ? { x: bestX, y: bestY } : null;
  },

  trySpawnNocturnalExileIncursion(npcs, log = null) {
    if (!this.outlands || this.outlands.length === 0) return false;
    if (!(this.hour >= 19.0 || this.hour < 3.5)) return false;
    if (this.exileAlertTimer > 0) return false;

    const roster = npcs || this._npcsRef || [];
    // At most 1 active nocturnal incursion on-map at a time
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (o && o.alive && !o.isOffMap && o.isExiled) return false;
    }

    const stormCover = this.weather === 'Snow' || this.weather === 'Rain';
    const raidChance = stormCover ? 0.28 : 0.17;
    if (Math.random() > raidChance) return false;

    const eligibleRaiders = [];
    for (let i = 0; i < this.outlands.length; i++) {
      const ex = this.outlands[i];
      if (!ex || !ex.alive) continue;
      if ((ex._nextRaidAllowedDay || 0) > this.day) continue;
      eligibleRaiders.push(ex);
    }
    if (eligibleRaiders.length === 0) return false;

    if (this.lightDirty) this.recalculateLightGrid();
    const spawn = this.findDarkMapEdgeSpawn(roster);
    if (!spawn) return false;

    const exile = eligibleRaiders[Math.floor(Math.random() * eligibleRaiders.length)];
    if (!exile || !exile.alive) return false;

    this.refreshEstateResidentCache();
    const T = Sim.CONFIG.TILES;

    // Select single nocturnal mission: 'ambush' | 'squat' | 'pilfer'
    let mission = null;

    // 1. Vengeful / Bloodthirsty ambush against an exposed OUTDOOR hated accuser, rival Genius, or isolated rival
    if (exile.hasTrait && (exile.hasTrait('vengeful') || exile.hasTrait('bloodthirsty') || exile.hasTrait('covetous'))) {
      let target = null;
      let bestPri = -999;
      const truceActive = this.tickCount < (this._syndicateExileTruceUntil || 0);
      for (let i = 0; i < roster.length; i++) {
        const v = roster[i];
        if (!v || !v.alive || v.isOffMap || v.isExiled || v.isImprisoned || v.getStage() === 'Child') continue;
        if (truceActive && v.societyId > 0 && v.societyType === 'syndicate') continue;
        if (!this.inBounds(v.x, v.y) || this.grid[v.y][v.x].isIndoors || v.isSleeping) continue;
        const tr = exile.getTrust ? exile.getTrust(v.id) : 0;
        const isVendetta = exile.vendettaTargetId === v.id;
        const isVip = Boolean(v.geniusRole);
        if (!isVendetta && tr >= 0.05 && !isVip && !exile.hasTrait('bloodthirsty')) continue;
        const pri = (isVendetta ? 100 : 0) + (isVip ? 22 : 0) - tr * 18;
        if (pri > bestPri) {
          bestPri = pri;
          target = v;
        }
      }
      if (target) {
        mission = {
          type: 'ambush',
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          startTick: this.tickCount,
          completed: false
        };
      }
    }

    // 1b. Covetous / Bloodthirsty raid on an unlit Armory Rack
    if (!mission && this._armoryRacks && this._armoryRacks.length > 0 &&
        exile.hasTrait && (exile.hasTrait('covetous') || exile.hasTrait('bloodthirsty'))) {
      for (let ai = 0; ai < this._armoryRacks.length; ai++) {
        const ar = this._armoryRacks[ai];
        if (!this.inBounds(ar.x, ar.y)) continue;
        const at = this.grid[ar.y][ar.x];
        if (!at || !at.armory) continue;
        const stock = (at.armory.ironAxes || 0) + (at.armory.ironBlades || 0) + (at.armory.leatherJerkins || 0) + (at.armory.ironMails || 0);
        if (stock > 0) {
          mission = { type: 'raid_armory', targetX: ar.x, targetY: ar.y, targetId: 0, startTick: this.tickCount, completed: false };
          break;
        }
      }
    }

    // 2. Cold / storm night -> squat in an abandoned dark ghost estate until dawn
    if (!mission && (stormCover || this.ambientTemp < 7 || this.season === 'Winter')) {
      for (let ei = 0; ei < this.estates.length; ei++) {
        const est = this.estates[ei];
        if (!est || est.isGaol) continue;
        const res = this.getEstateResidentsInfo(est.id, roster);
        if (!res || !res.isAbandoned || (res.squatterIds && res.squatterIds.length > 0)) continue;
        const rm = this.getRoomById(est.roomIds[0]);
        if (!rm || !rm.tiles || rm.tiles.length === 0) continue;
        const midIdx = rm.tiles[(rm.tiles.length / 2) | 0];
        const mx = midIdx % this.w;
        const my = (midIdx / this.w) | 0;
        mission = {
          type: 'squat',
          estateId: est.id,
          targetX: mx,
          targetY: my,
          targetId: 0,
          startTick: this.tickCount,
          completed: false
        };
        break;
      }
    }

    // 3. Pilfer an unlit larder / storage crate / drying rack OR stocked shoreline Wicker Fish Trap
    if (!mission) {
      let bestSx = -1;
      let bestSy = -1;
      let bestScore = -9999;
      const stores = this._storageTiles || [];
      const trucePilfer = this.tickCount < (this._syndicateExileTruceUntil || 0);
      for (let si = 0; si < stores.length; si++) {
        const x = stores[si].x;
        const y = stores[si].y;
        if (x < 2 || y < 2 || x >= this.w - 2 || y >= this.h - 2) continue;
        const stTile = this.grid[y][x];
        if (!stTile || stTile.onFire || !stTile.type.isStorage || !stTile.storage) continue;
        if (trucePilfer && stTile.storage.ownerId > 0 && roster[stTile.storage.ownerId - 1]) {
          const ownNpc = roster[stTile.storage.ownerId - 1];
          if (ownNpc && ownNpc.alive && ownNpc.societyId > 0 && ownNpc.societyType === 'syndicate') continue;
        }
        const food = Sim.NPCHelpers && Sim.NPCHelpers.countEdibleFood
          ? Sim.NPCHelpers.countEdibleFood(stTile.storage)
          : ((stTile.storage.rations || 0) + (stTile.storage.berries || 0));
        if (food <= 0) continue;
        const light = this.getLightLevelAt(x, y);
        const dist = Math.abs(x - spawn.x) + Math.abs(y - spawn.y);
        const score = (light === 0 ? 45 : -25) + Math.min(20, food * 3) - dist * 0.4;
        if (score > bestScore) {
          bestScore = score;
          bestSx = x;
          bestSy = y;
        }
      }
      const traps = this._fishTraps || [];
      for (let ti = 0; ti < traps.length; ti++) {
        const x = traps[ti].x;
        const y = traps[ti].y;
        if (!this.inBounds(x, y)) continue;
        const trTile = this.grid[y][x];
        if (!trTile || trTile.onFire || !trTile.fishTrap || (trTile.fishTrap.rawFish || 0) <= 0) continue;
        const light = this.getLightLevelAt(x, y);
        const dist = Math.abs(x - spawn.x) + Math.abs(y - spawn.y);
        const score = (light === 0 ? 48 : -20) + trTile.fishTrap.rawFish * 5 - dist * 0.35;
        if (score > bestScore) {
          bestScore = score;
          bestSx = x;
          bestSy = y;
        }
      }
      if (bestSx >= 0) {
        mission = {
          type: 'pilfer',
          targetX: bestSx,
          targetY: bestSy,
          targetId: 0,
          startTick: this.tickCount,
          completed: false
        };
      }
    }

    // Fallback if no stocked larder or abandoned estate exists yet
    if (!mission) return false;

    return this.returnFromOutlands(exile, spawn.x, spawn.y, mission);
  },

  hasReachableInspectorForScene(x, y, npcs = null) {
    const cov = this.getSpecialistCoverage(npcs);
    if (cov.freeNonSleuthWatchmen === 0 && cov.freeSleuths === 0) return false;
    if (this.hasAnyRiverBridge()) return true;
    const roster = npcs || this._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned) continue;
      if (o.getStage && o.getStage() === 'Child') continue;
      if (o.calling !== 'Watchman' && o.geniusRole !== 'Sleuth') continue;
      const fit = (o.hp === undefined || o.hp >= 35) &&
                  (o.warmth === undefined || o.warmth >= 28) &&
                  (o.hunger === undefined || o.hunger >= 20);
      if (!fit) continue;
      if (this.isSameRiverBank(o.x, o.y, x, y)) return true;
    }
    return false;
  },

  hasPendingGravetenderDuty() {
    if (this._morgueSlabs && this._morgueSlabs.length > 0) {
      for (let i = 0; i < this._morgueSlabs.length; i++) {
        const sl = this._morgueSlabs[i];
        if (!this.inBounds(sl.x, sl.y)) continue;
        const st = this.grid[sl.y][sl.x];
        if (st && st.morgueBody && (st.morgueBody.stage === 'autopsying' || st.morgueBody.stage === 'released_for_burial')) {
          return true;
        }
      }
    }
    if (this.crimeScenes && this.crimeScenes.length > 0) {
      for (let i = 0; i < this.crimeScenes.length; i++) {
        const cs = this.crimeScenes[i];
        if (!cs || cs.bodyRemoved || cs.carrierId > 0 || cs.custodyStage === 'buried') continue;
        if (this.honoredNames && this.honoredNames[cs.victimName]) continue;
        if (cs.custodyStage === 'awaiting_pickup' || (cs.isNaturalCorpse && cs.discovered)) return true;
      }
    }
    return false;
  },

  hasAvailableWatchman(npcs = null) {
    return this.getSpecialistCoverage(npcs).freeNonSleuthWatchmen >= 1;
  },

  hasAvailableGravetender(npcs = null) {
    return this.getSpecialistCoverage(npcs).freeGravetenders >= 1;
  },

  hasAvailableCustodyOfficer(npcs = null) {
    const cov = this.getSpecialistCoverage(npcs);
    return cov.freeNonSleuthWatchmen >= 1 || cov.freeGravetenders >= 1 || cov.freeSleuths >= 1;
  },

  getCorpseRecordByName(victimName) {
    if (!victimName || !this.crimeScenes) return null;
    for (let i = 0; i < this.crimeScenes.length; i++) {
      const cs = this.crimeScenes[i];
      if (!cs || cs.victimName !== victimName) continue;
      if (cs.custodyStage === 'buried') continue;
      return cs;
    }
    return null;
  },

  getCorpseRecordByCaseId(caseId) {
    if (!caseId || !this.crimeScenes) return null;
    for (let i = 0; i < this.crimeScenes.length; i++) {
      const cs = this.crimeScenes[i];
      if (cs && cs.id === caseId) return cs;
    }
    return null;
  },

  canBystanderBuryCorpse(npc, victimName, npcs = null) {
    const cs = this.getCorpseRecordByName(victimName);
    if (!cs) return true;
    if (cs.custodyStage === 'in_transit' || cs.custodyStage === 'autopsying' || cs.custodyStage === 'buried') {
      return false;
    }
    if (npc && npc.calling === 'Gravetender') {
      return cs.custodyStage === 'released_for_burial' ||
        Boolean(cs.isNaturalCorpse && cs.custodyStage === 'awaiting_pickup' && !this.findMorgueSlabForNpc(npc));
    }
    const cov = this.getSpecialistCoverage(npcs);
    let sameBankGt = cov.freeGravetenders;
    let sameBankInsp = cov.freeNonSleuthWatchmen + cov.freeSleuths;
    if ((sameBankGt > 0 || sameBankInsp > 0) && !this.hasAnyRiverBridge()) {
      sameBankGt = 0;
      sameBankInsp = 0;
      const roster = npcs || this._npcsRef || [];
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned) continue;
        if (o.getStage && o.getStage() === 'Child') continue;
        if (!this.isSameRiverBank(o.x, o.y, cs.x, cs.y)) continue;
        if (o.calling === 'Gravetender') sameBankGt++;
        if (o.calling === 'Watchman' || o.geniusRole === 'Sleuth') sameBankInsp++;
      }
    }
    const age = this.tickCount - (cs.tickCreated || 0);
    if (!cs.isNaturalCorpse) {
      if ((sameBankInsp >= 1 || sameBankGt >= 1) &&
          cs.custodyStage !== 'released_for_burial' && age < 2520) {
        return false;
      }
      if (cs.custodyStage === 'released_for_burial' && sameBankGt >= 1 && age < 1680) {
        return false;
      }
      return true;
    }
    if (sameBankGt >= 1 && age <= 1260) return false;
    return true;
  },

  reportToWatch(reporter, target, kind, x, y, npcs = null, log = null, caseId = 0) {
    const roster = npcs || this._npcsRef || [];
    const maxDispatch = kind === 'exile' ? 2 : 1;
    const hasBridge = this.hasAnyRiverBridge();
    let firstWm = null;
    let secondWm = null;
    let bestD1 = 9999;
    let bestD2 = 9999;
    for (let i = 0; i < roster.length; i++) {
      const wm = roster[i];
      if (!wm || !wm.alive || wm.isOffMap || wm.isExiled || wm.isImprisoned || wm.isCondemned) continue;
      if (wm.calling !== 'Watchman' || wm.geniusRole) continue;
      if (target && wm.id === target.id) continue;
      if ((wm.hp !== undefined && wm.hp < 35) || (wm.warmth !== undefined && wm.warmth < 28) || (wm.hunger !== undefined && wm.hunger < 20)) continue;
      if (reporter && wm.id === reporter.id && target && wm.combatTargetId === target.id) continue;
      if (!hasBridge && !this.isSameRiverBank(wm.x, wm.y, x, y)) {
        if (kind === 'crime_scene') continue;
      }
      const bankPen = (!hasBridge && !this.isSameRiverBank(wm.x, wm.y, x, y)) ? 200 : 0;
      const d = Math.abs(wm.x - x) + Math.abs(wm.y - y) + bankPen;
      if (d < bestD1) {
        bestD2 = bestD1;
        secondWm = firstWm;
        bestD1 = d;
        firstWm = wm;
      } else if (d < bestD2) {
        bestD2 = d;
        secondWm = wm;
      }
    }
    if (!firstWm) return null;

    this.watchDispatchKind = kind || 'trespasser';
    this.watchDispatchTargetId = target ? target.id : 0;
    this.watchDispatchCaseId = caseId || 0;
    this.watchDispatchX = x;
    this.watchDispatchY = y;
    this.watchDispatchUntil = this.tickCount + (kind === 'crime_scene' ? 240 : 160);
    this.watchDispatchReporterId = reporter ? reporter.id : 0;

    const assign = (wm) => {
      if (!wm) return;
      if (wm._errandDomain && wm._errandDomain !== 'gaol_custody' && wm.clearWorkErrand) {
        wm.clearWorkErrand();
      }
      wm.journeyLock = null;
      wm.exitTarget = null;
      wm.isSleeping = false;
      wm._workPostUntil = 0;
      wm.patrolTarget = {
        x,
        y,
        ticks: kind === 'crime_scene' ? 95 : 55,
        watchName: target ? target.name : kind,
        dispatchTargetId: target ? target.id : 0,
        dispatchCaseId: caseId || 0,
        dispatchKind: kind || 'trespasser'
      };
      if (kind === 'exile' && target) {
        wm._huntingExileId = target.id;
        wm._huntingExileUntil = this.tickCount + 165;
        wm._exileShelterUntil = 0;
      }
    };
    assign(firstWm);
    if (maxDispatch >= 2 && secondWm) assign(secondWm);
    return firstWm;
  },

  triggerExileSpottedAlert(spotter, exile, npcs = null, log = null) {
    if (!spotter || !exile || !spotter.alive || !exile.alive || exile.isOffMap) return false;
    const cd = Sim.CONFIG.EXILE_ALERT_COOLDOWN || 140;
    const lastAlert = this._lastAlertedExileTick[exile.id] || -9999;
    const lastExileSelfAlert = exile._lastExileAlertTick !== undefined ? exile._lastExileAlertTick : -9999;
    if ((this.tickCount - lastAlert) < cd || (this.tickCount - lastExileSelfAlert) < cd) return false;
    this._lastAlertedExileTick[exile.id] = this.tickCount;
    exile._lastExileAlertTick = this.tickCount;

    this.exileAlertTimer = 175;
    this.exileAlertTargetId = exile.id;
    this.exileAlertX = exile.x;
    this.exileAlertY = exile.y;
    this.stats.exileAlerts = (this.stats.exileAlerts || 0) + 1;
    this.recordStoryEvent(4, exile.x, exile.y, exile.id);

    const litTile = this.getLightLevelAt(exile.x, exile.y) > 0;
    spotter.say(`Spotted banished ${exile.name}!`, 'danger', true, 'Spotted a banished exile!');

    const roster = npcs || this._npcsRef || [];
    let huntersRallied = 0;
    let shelteredCount = 0;

    let hasNonSleuthWatchman = false;
    for (let wi = 0; wi < roster.length; wi++) {
      const wo = roster[wi];
      if (wo && wo.alive && !wo.isOffMap && !wo.isExiled && !wo.isImprisoned && !wo.isCondemned &&
          wo.calling === 'Watchman' && wo.geniusRole !== 'Sleuth') {
        hasNonSleuthWatchman = true;
        break;
      }
    }

    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned) continue;
      const dist = Math.abs(o.x - exile.x) + Math.abs(o.y - exile.y);
      const stage = o.getStage();
      const isChild = stage === 'Child';
      const isCoward = o.hasTrait && (o.hasTrait('coward') || o.hasTrait('pacifist'));
      const isSleuth = o.geniusRole === 'Sleuth';
      const isWatchman = o.calling === 'Watchman' && !(isSleuth && hasNonSleuthWatchman);
      const isBrawler = o.hasTrait && (o.hasTrait('brawler') || o.hasTrait('bloodthirsty'));
      const isVengefulGrudge = o.hasTrait && o.hasTrait('vengeful') && (o.getTrust ? o.getTrust(exile.id) : 0) <= -0.45;
      const isWronged = (o.getTrust ? o.getTrust(exile.id) : 0) <= -0.35;
      const warmAndFed = (o.warmth === undefined || o.warmth >= 30) && (o.hunger === undefined || o.hunger >= 22);
      const citizenShouldHunt = hasNonSleuthWatchman
        ? (isWatchman || isBrawler || isVengefulGrudge)
        : (isWatchman || isBrawler || isVengefulGrudge || isWronged);

      const isArmedDefender = isWatchman || o.combatTargetId > 0 || o.tool === 'iron_blade' || (o.calling === 'Hunter' && !o.hasTrait('coward'));
      if (warmAndFed && !(isSleuth && hasNonSleuthWatchman) && citizenShouldHunt && !isChild && !isCoward && o.hp >= 36 && dist <= 34) {
        o._huntingExileId = exile.id;
        o._huntingExileUntil = this.tickCount + 165;
        o._exileShelterUntil = 0;
        o.isSleeping = false;
        o.journeyLock = null;
        if (o.clearWorkErrand) o.clearWorkErrand();
        o.action = 'Hunting spotted exile!';
        huntersRallied++;
      } else if (!isArmedDefender && o.hunger >= 22 && o.warmth >= 20 &&
                 this.tickCount >= (o._exileShelterUntil || 0) &&
                 this.tickCount >= (o._exileShelterCdUntil || 0) &&
                 (isChild || isCoward || hasNonSleuthWatchman || (!isWatchman && o.dna.aggression < 0.52)) &&
                 o.homeRoomId > 0 && dist <= 28) {
        // v3.0.0: Cap shelter at 90t with 260t cooldown so repeated exile alerts never freeze civilians indoors
        o._exileShelterUntil = this.tickCount + 90;
        o._exileShelterCdUntil = this.tickCount + 260;
        o._huntingExileId = 0;
        o.journeyLock = null;
        if (o.clearWorkErrand) o.clearWorkErrand();
        o.action = 'Sheltering indoors—exile spotted!';
        shelteredCount++;
      }
    }

    // v3.0.0: Spotted exile loses any temporary camp and starts 1-day rebuild cooldown
    if (exile._exileCampX >= 0 || exile._exileCampUntil > 0) {
      exile._exileCampX = -1;
      exile._exileCampY = -1;
      exile._exileCampUntil = 0;
      exile._exileCampCooldownUntil = Math.max(exile._exileCampCooldownUntil || 0, this.tickCount + ((Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840));
    }

    // v2.8.13: Desperation-tiered outcast reaction (0 = Cautious flee, 1 = Bold ignore civilians / flee Guards, 2 = Stand & brawl Guards)
    exile.squatEstateId = 0;
    exile.isSleeping = false;
    const despTier = exile.getOutcastDesperationTier ? exile.getOutcastDesperationTier() : 0;
    let nearestGuard = null;
    let nearestGuardD = 999;
    for (let gi = 0; gi < roster.length; gi++) {
      const go = roster[gi];
      if (!go || !go.alive || go.isOffMap || go.isExiled || go.isImprisoned || go.isCondemned) continue;
      if (go.calling !== 'Watchman') continue;
      const gd = Math.abs(go.x - exile.x) + Math.abs(go.y - exile.y);
      if (gd < nearestGuardD) {
        nearestGuardD = gd;
        nearestGuard = go;
      }
    }
    const guardClose = Boolean(spotter.calling === 'Watchman' || (nearestGuard && nearestGuardD <= 7));
    if (despTier >= 2) {
      exile.fleeingToOutlands = false;
      const fightTarget = (spotter.calling === 'Watchman' && Math.abs(spotter.x - exile.x) + Math.abs(spotter.y - exile.y) <= 7)
        ? spotter
        : ((nearestGuard && nearestGuardD <= 7) ? nearestGuard : null);
      if (fightTarget) {
        exile.combatTargetId = fightTarget.id;
        exile.combatTimer = Math.max(exile.combatTimer || 0, 36);
        exile.isNonLethalBrawl = true;
        exile.action = 'Cornered outcast—brawling Guard!';
        exile.say('Done running! Bring it on!', 'danger', true);
      } else {
        exile.action = 'Desperate raid—refusing to flee!';
        exile.say('I have nothing left to lose!', 'danger', true);
      }
    } else if (despTier === 1) {
      if (guardClose) {
        exile.fleeingToOutlands = true;
        exile.action = 'Guard spotted—falling back!';
        exile.say('A Guard! Pulling back!', 'danger', true);
      } else {
        exile.fleeingToOutlands = false;
        exile.action = 'Pushing past civilians to raid!';
        exile.say('Out of my way—I need supplies!', 'danger', true);
      }
    } else if (!exile.combatTargetId) {
      exile.fleeingToOutlands = true;
      exile.action = 'Spotted—sprinting for the border!';
      exile.say('Curse that lantern—spotted!!', 'danger', true);
    }

    if (Sim.Logger) {
      Sim.Logger.record('ALERT', `Exile ${exile.name} spotted by ${spotter.name} at (${exile.x},${exile.y}) [lit=${litTile}, hunters=${huntersRallied}, sheltering=${shelteredCount}]`, {
        spotter: spotter.name,
        spotterId: spotter.id,
        exile: exile.name,
        exileId: exile.id,
        litTile,
        mission: exile.exileMission ? exile.exileMission.type : 'unknown',
        huntersRallied,
        shelteredCount,
        pos: [exile.x, exile.y]
      }, this);
    }

    const emitLog = log || this.log;
    if (emitLog) {
      emitLog(
        `ALERT! ${spotter.name} spotted banished ${exile.name} sneaking${litTile ? ' under lantern light' : ''} at (${exile.x},${exile.y})!`,
        'crime',
        { pos: [exile.x, exile.y], npcId: exile.id }
      );
    }
    return true;
  },

  evaluateTribunals(npcs, log) {
    if ((this.activeCases.length === 0 && !this.hasPendingThiefTribunal) || this._lastTribunalTick === this.tickCount) return;
    this._lastTribunalTick = this.tickCount;

    for (let ci = 0; ci < this.activeCases.length; ci++) {
      const c = this.activeCases[ci];
      if (c.resolved) continue;

      let clanAdults = 0;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n.alive || n.getStage() === 'Child' || n.isExiled) continue;
        if (Math.abs(n.x - c.x) + Math.abs(n.y - c.y) <= 38) {
          clanAdults++;
        }
      }
      if (clanAdults < 2) continue;

      let bestSuspect = null;
      let bestMaxSusp = 0;
      let bestAccuserCount = 0;
      let bestWeightedAccusers = 0;
      let bestWeightedConf = 0;
      let bestHasAnchor = false;
      let bestHasSleuthAnchor = false;

      let displaySuspect = null;
      let displayConf = 0;
      let displayAccusers = 0;
      let displayHasSleuth = false;

      // v2.9.4: Pre-resolve living suspect holding Sleuth hard forensic anchor for strict tribunal precedence
      let sleuthAnchoredId = 0;
      if (c.sleuthSuspectId > 0) {
        const ss = npcs[c.sleuthSuspectId - 1];
        if (ss && ss.alive && ss.getStage() !== 'Child' && !this.hasJailAlibiForCase(c, ss.id)) {
          const sAnch = this.getCaseAnchors(c.id, ss.id);
          if (sAnch.indexOf('sleuth_forensic_anchor') >= 0) sleuthAnchoredId = ss.id;
        }
      }

      for (let si = 0; si < npcs.length; si++) {
        const s = npcs[si];
        if (!s.alive || s.getStage() === 'Child') continue;
        if (this.hasJailAlibiForCase(c, s.id)) continue;

        const anchorsForS = this.getCaseAnchors(c.id, s.id);
        const hasAnchor = anchorsForS.length > 0;
        const hasSleuthAnchor = (sleuthAnchoredId > 0 && s.id === sleuthAnchoredId);
        let accusers = 0;
        let weightedAccusers = 0;
        let sumTop = 0;
        let voters = 0;
        let peak = 0;

        for (let ai = 0; ai < npcs.length; ai++) {
          const a = npcs[ai];
          if (!a.alive || a.getStage() === 'Child' || a === s || a.isExiled) continue;
          // v2.0.0a/b: Syndicate Omerta & witness intimidation — suppress testimony unless conspiracy warrant / leader exposed
          const isConspCase1 = c.crimeType === 'racketeering' || c.crimeType === 'dark_cult';
          const sSoc1 = s.societyId > 0 ? this.getSocietyById(s.societyId) : null;
          if (!isConspCase1 && !(sSoc1 && sSoc1.warrantIssued) &&
              this.tickCount < (a._intimidatedUntil || 0) &&
              s.societyId > 0 && a._intimidatedBySocietyId === s.societyId) continue;
          if (!isConspCase1 && !(sSoc1 && sSoc1.exposedLeader) &&
              a.societyId > 0 && a.societyType === 'syndicate' && !a.societyExposed && a.societyId === s.societyId) continue;
          const val = a.getSuspicion(c.id, s.id);
          let cWeight = (Sim.CALLINGS && Sim.CALLINGS[a.calling]) ? Sim.CALLINGS[a.calling].tribunalWeight : 1.0;
          if (this.council && this.council.formed) {
            if (a.id === this.council.reeveId) cWeight *= 1.75;
            else if (a.id === this.council.wardenId) cWeight *= 1.65;
          }
          if (val > 0.05) {
            sumTop += val * cWeight;
            voters++;
            if (val > peak) peak = val;
          }
          if (val >= 0.75) {
            accusers++;
            weightedAccusers += cWeight;
          }
        }

        if (voters === 0) continue;
        let conf = Math.min(1.0, (sumTop / Math.max(2, Math.min(4, clanAdults))) * 0.82 + peak * 0.25);
        // v3.5.0: Theodore Mundy charming alibi deflects non-forensic suspicion
        if (s.specialGuestId === 'theodore_mundy' && !hasSleuthAnchor) conf *= 0.72;

        if ((hasSleuthAnchor && !displayHasSleuth) || (hasSleuthAnchor === displayHasSleuth && conf > displayConf)) {
          displayConf = Math.max(conf, peak * 0.85);
          displaySuspect = s;
          displayAccusers = accusers;
          displayHasSleuth = hasSleuthAnchor;
        }

        // v1.0.1: Tribunal conviction REQUIRES at least one concrete physical/circumstantial/Zealot-panic anchor!
        if (!hasAnchor) continue;

        // v2.9.4: Panic-only mob accusations cannot override a Sleuth's hard forensic anchor
        if (sleuthAnchoredId > 0 && !hasSleuthAnchor) {
          let isPanicOnly = true;
          for (let pai = 0; pai < anchorsForS.length; pai++) {
            if (anchorsForS[pai] !== 'zealot_doomsayer_panic') {
              isPanicOnly = false;
              break;
            }
          }
          if (isPanicOnly) continue;
        }

        const beatsBest = (hasSleuthAnchor && !bestHasSleuthAnchor) ||
          (hasSleuthAnchor === bestHasSleuthAnchor && (
            weightedAccusers > bestWeightedAccusers ||
            (weightedAccusers === bestWeightedAccusers && conf > bestWeightedConf)
          ));
        if (beatsBest) {
          bestHasSleuthAnchor = hasSleuthAnchor;
          bestAccuserCount = accusers;
          bestWeightedAccusers = weightedAccusers;
          bestWeightedConf = conf;
          bestMaxSusp = peak;
          bestSuspect = s;
          bestHasAnchor = true;
        }
      }

      if (bestSuspect && bestAccuserCount > 0) {
        c.topSuspectId = bestSuspect.id;
        c.topSuspectName = bestSuspect.name;
        c.topSuspectConf = Math.max(bestWeightedConf, bestMaxSusp * 0.85);
        c.accuserCount = bestAccuserCount;
      } else if (displaySuspect) {
        c.topSuspectId = displaySuspect.id;
        c.topSuspectName = displaySuspect.name;
        c.topSuspectConf = displayConf;
        c.accuserCount = displayAccusers;
        continue;
      } else {
        c.topSuspectId = 0;
        c.topSuspectName = '';
        c.topSuspectConf = 0;
        c.accuserCount = 0;
        continue;
      }

      // v1.2.1 Fix #2a: Skip/merge duplicate pending non-fatal arson cases if the accused is ALREADY serving time in Stone Gaol!
      // v1.2.3: Also prevent double-convicting a suspect ALREADY condemned on an earlier case on the same tick!
      if (bestSuspect && ((bestSuspect.isImprisoned && c.crimeType === 'arson' && !c.causedDeath) || bestSuspect.isCondemned)) {
        c.resolved = true;
        this.archiveClosedCase(c, 'Merged / Closed', bestSuspect, null);
        continue;
      }

      // v1.0.1 + v1.2.1: Dynamic quorum scales smoothly; 'Iron Law' Reeve lowers conviction quorum by -1 (min 3), increasing Salem scapegoat danger!
      const councilFormed = Boolean(this.council && this.council.formed);
      const isAccusedSeatedReeve = Boolean(councilFormed && bestSuspect && bestSuspect.id === this.council.reeveId);
      let quorum = clanAdults >= 7
        ? Math.max(3, Math.min(5, Math.ceil(clanAdults * 0.42)))
        : Math.max(2, Math.min(4, Math.ceil(clanAdults * 0.40)));
      if (councilFormed && this.council.regime === 'Iron Law' && !isAccusedSeatedReeve && quorum > 3) {
        quorum = Math.max(3, quorum - 1);
      }
      const hasQuorum = bestHasAnchor && (
        bestAccuserCount >= quorum ||
        (clanAdults >= 4 && bestAccuserCount >= 2 && bestWeightedAccusers >= quorum + 0.35)
      );
      if (hasQuorum) {
        const isConspiracyCase = c.crimeType === 'racketeering' || c.crimeType === 'dark_cult';
        // v1.7.8c: Gate ALL unlawful murder tribunals behind the MORGUE_SLAB Coroner's Report (with Rule #1 anti-softlock fallback)!
        if (c.crimeType !== 'arson' && !isConspiracyCase) {
          const linkedCs = this.getCorpseRecordByCaseId(c.id);
          const stg = (linkedCs && linkedCs.custodyStage) || c.custodyStage || '';
          const autopsyComplete = Boolean(c.coronerVerdict || stg === 'released_for_burial' || stg === 'buried');
          const covTrib = this.getSpecialistCoverage(npcs);
          let autopsyWaitExpired = (c.ticksOpen || 0) >= 1400;
          if (!autopsyWaitExpired && covTrib.freeGravetenders === 0) {
            if (!c.gravetenderVacancySinceTick) c.gravetenderVacancySinceTick = this.tickCount;
            let hasEligibleSuccessor = false;
            if (npcs) {
              for (let ei = 0; ei < npcs.length; ei++) {
                const en = npcs[ei];
                if (!en || !en.alive || en.isOffMap || en.isExiled || en.isCondemned || en.isImprisoned) continue;
                if (en.getStage && en.getStage() === 'Child') continue;
                if (en.geniusRole) continue;
                if (bestSuspect && en.id === bestSuspect.id) continue;
                if (this.council && this.council.formed && this.council.reeveId === en.id) continue;
                const ec = en.calling || 'Villager';
                if (ec === 'Healer' || ec === 'Watchman' || ec === 'Tavernkeep' || ec === 'Mason') continue;
                hasEligibleSuccessor = true;
                break;
              }
            }
            if (hasEligibleSuccessor && (this.tickCount - c.gravetenderVacancySinceTick) < 240) {
              if (!c._lastGtVacEvalTick || (this.tickCount - c._lastGtVacEvalTick) >= 60) {
                c._lastGtVacEvalTick = this.tickCount;
                this.evaluateCivicCallingVacancies(npcs, log);
              }
            } else {
              autopsyWaitExpired = true;
            }
          } else if (covTrib.freeGravetenders > 0) {
            c.gravetenderVacancySinceTick = 0;
          }
          if (!autopsyComplete && !autopsyWaitExpired) {
            if (bestSuspect && !bestSuspect.isImprisoned && !bestSuspect.isCondemned && !bestSuspect.isExiled &&
                (bestSuspect.detainedById || 0) === 0 && !c.remandedSuspectId &&
                this.hasOpenGaolCell(npcs) && covTrib.freeNonSleuthWatchmen > 0) {
              const remandCrimePhrase = c.crimeType === 'racketeering'
                ? `${c.victimName}'s racketeering`
                : (c.crimeType === 'dark_cult'
                  ? `${c.victimName}'s dark conspiracy`
                  : (c.crimeType === 'arson' ? `torching ${c.victimName}` : `${c.victimName}'s murder`));
              this.initiateGaolArrest(bestSuspect, 2, remandCrimePhrase, null, npcs, log, { shortDetention: true, remandCaseId: c.id });
              c.remandedSuspectId = bestSuspect.id;
            }
            continue;
          }
        }
        if (c.remandedSuspectId > 0 && c.remandedSuspectId !== bestSuspect.id) {
          this.releaseRemandedSuspect(c, npcs, log);
        }
        const isRemandedForThisCase = Boolean(bestSuspect.isImprisoned && bestSuspect.remandCaseId === c.id);

        // v2.0.1: Convene Tribunal hearing inside the Civic Moot Hall before delivering verdict!
        // v2.7.0d: Never summon an off-map exiled suspect to the Moot Hall (prevents 12-tick cancel/re-convene loop)
        let hearingOfficer = null;
        if (this.mootEstateId > 0 && this.mootHall && !c._mootHearingDone) {
          if (bestSuspect.isOffMap) {
            c._mootHearingDone = true;
          } else if (!this.activeTribunalHearing) {
            let bestWatch = null;
            let bestWatchD = 9999;
            let bestAcc = null;
            let bestAccS = -1;
            const dX = this.mootHall.daisX;
            const dY = this.mootHall.daisY;
            for (let hi = 0; hi < npcs.length; hi++) {
              const hn = npcs[hi];
              if (!hn || !hn.alive || hn.isOffMap || hn.isExiled || hn.isImprisoned || hn === bestSuspect) continue;
              if (hn.getStage && hn.getStage() === 'Child') continue;
              const hd = Math.abs(hn.x - dX) + Math.abs(hn.y - dY);
              if (hn.calling === 'Watchman' && hd < bestWatchD) {
                bestWatchD = hd;
                bestWatch = hn;
              }
              const hs = hn.getSuspicion ? hn.getSuspicion(c.id, bestSuspect.id) : 0;
              if (hs > bestAccS) {
                bestAccS = hs;
                bestAcc = hn;
              }
            }
            const cForm = this.council && this.council.formed;
            this.activeTribunalHearing = {
              caseId: c.id,
              accusedId: bestSuspect.id,
              officerId: bestWatch ? bestWatch.id : 0,
              leadAccuserId: bestAcc ? bestAcc.id : 0,
              reeveId: (cForm && this.council.reeveId !== bestSuspect.id) ? this.council.reeveId : 0,
              wardenId: (cForm && this.council.wardenId !== bestSuspect.id) ? this.council.wardenId : 0,
              stewardId: (cForm && this.council.stewardId !== bestSuspect.id) ? this.council.stewardId : 0,
              daisPos: [dX, dY],
              urnPos: [this.mootHall.urnX, this.mootHall.urnY],
              roomId: this.mootHall.roomId,
              inMootHall: true,
              startTick: this.tickCount,
              deadlineTick: this.tickCount + 72
            };
            if (this.scrubMootHallBloodstains) this.scrubMootHallBloodstains();
            if (log) {
              log(`TRIAL CONVENED: ${bestSuspect.name} summoned before the Town Hall for ${c.victimName}'s case!`, 'crime', { pos: [dX, dY], npcId: bestSuspect.id });
            }
            continue;
          }
          if (!bestSuspect.isOffMap && this.activeTribunalHearing && this.activeTribunalHearing.caseId === c.id) {
            const h = this.activeTribunalHearing;
            const dX = h.daisPos[0];
            const dY = h.daisPos[1];
            const accusedPresent = bestSuspect.isImprisoned || bestSuspect.inPillory || (Math.max(Math.abs(bestSuspect.x - dX), Math.abs(bestSuspect.y - dY)) <= 4);
            const offObj = h.officerId > 0 ? npcs[h.officerId - 1] : null;
            const accObj = h.leadAccuserId > 0 ? npcs[h.leadAccuserId - 1] : null;
            const offPresent = Boolean(offObj && offObj.alive && Math.max(Math.abs(offObj.x - dX), Math.abs(offObj.y - dY)) <= 4);
            const accPresent = Boolean(accObj && accObj.alive && Math.max(Math.abs(accObj.x - dX), Math.abs(accObj.y - dY)) <= 4);
            if (this.tickCount < h.deadlineTick && !(accusedPresent && (offPresent || accPresent))) {
              continue;
            }
            hearingOfficer = offPresent ? offObj : null;
            c._mootHearingDone = true;
            this.activeTribunalHearing = null;
            for (let pi = 0; pi < npcs.length; pi++) {
              if (npcs[pi] && npcs[pi].isPresidingOnDais) npcs[pi].isPresidingOnDais = false;
            }
          }
        }

        c.resolved = true;
        const wasGuilty = (bestSuspect.id === c.killerId);
        this.stats.tribunals++;
        if (Sim.Meta) Sim.Meta.incrementStat('tribunalsHeld', 1);
        if (wasGuilty) {
          this.stats.tribunalGuilty++;
          if (Sim.Meta) Sim.Meta.discover('milestone_justice_served', { world: this });
        } else this.stats.tribunalInnocent++;
        c._verdictTruthCounted = true;

        let sumEmp = 0;
        let sumAgg = 0;
        let mobWeight = 0;
        let leadAccuser = null;
        let leadVoice = -1;
        const accuserList = [];

        for (let ai = 0; ai < npcs.length; ai++) {
          const a = npcs[ai];
          if (!a.alive || a.getStage() === 'Child' || a === bestSuspect || a.isExiled) continue;
          // v2.0.0a/b: Syndicate Omerta & witness intimidation — suppress testimony unless conspiracy warrant / leader exposed
          const sSoc2 = bestSuspect.societyId > 0 ? this.getSocietyById(bestSuspect.societyId) : null;
          if (!isConspiracyCase && !(sSoc2 && sSoc2.warrantIssued) &&
              this.tickCount < (a._intimidatedUntil || 0) &&
              bestSuspect.societyId > 0 && a._intimidatedBySocietyId === bestSuspect.societyId) continue;
          if (!isConspiracyCase && !(sSoc2 && sSoc2.exposedLeader) &&
              a.societyId > 0 && a.societyType === 'syndicate' && !a.societyExposed && a.societyId === bestSuspect.societyId) continue;
          const suspVal = a.getSuspicion(c.id, bestSuspect.id);
          if (suspVal >= 0.75) {
            let cWeight = (Sim.CALLINGS && Sim.CALLINGS[a.calling]) ? Sim.CALLINGS[a.calling].tribunalWeight : 1.0;
            if (councilFormed) {
              if (a.id === this.council.reeveId) cWeight *= 1.75;
              else if (a.id === this.council.wardenId) cWeight *= 1.65;
            }
            let empVote = a.dna.empathy;
            let aggVote = a.dna.aggression;
            if (a.hasTrait && a.hasTrait('zealot')) aggVote += 0.55;
            if (a.hasTrait && (a.hasTrait('peacemaker') || a.hasTrait('pacifist'))) empVote += 0.55;

            sumEmp += empVote * cWeight;
            sumAgg += aggVote * cWeight;
            mobWeight += cWeight;
            accuserList.push({
              name: a.name,
              calling: a.calling,
              susp: +suspVal.toFixed(2),
              weight: +cWeight.toFixed(2)
            });
            const voice = suspVal * cWeight + (a.hasTrait && a.hasTrait('zealot') ? 0.35 : 0);
            if (voice > leadVoice) {
              leadVoice = voice;
              leadAccuser = a;
            }
          }
        }

        c.leadAccuserId = leadAccuser ? leadAccuser.id : 0;
        let avgEmp = mobWeight > 0 ? (sumEmp / mobWeight) : 0.5;
        let avgAgg = mobWeight > 0 ? (sumAgg / mobWeight) : 0.5;
        if (councilFormed && !isAccusedSeatedReeve) {
          const clemencyBias = (this.council.lobbyBias && this.council.lobbyBias.clemency) || 0;
          if (this.council.regime === 'Iron Law') {
            avgAgg += 0.30;
          } else if (this.council.regime === 'Merciful Order') {
            avgEmp += 0.28;
          }
          // v1.2.2 Judicial Independence: public clemency lobbying ONLY bends sentencing through a compromised Reeve/Warden!
          const benchRv = this.getCouncilOfficial('reeve', npcs);
          const benchWd = this.getCouncilOfficial('warden', npcs);
          let clemencyApplied = false;
          for (let bi = 0; bi < 2; bi++) {
            const off = bi === 0 ? benchRv : benchWd;
            if (!off || off === bestSuspect) continue;
            const corr = this.getOfficialCorruption(off);
            if (!corr.compromised) continue;
            let vector = '';
            let effect = '';
            if (!clemencyApplied && Math.abs(clemencyBias) >= 0.5 &&
                (corr.venal || (corr.spineless && clemencyBias < 0) || corr.selfDealing)) {
              avgEmp += Math.max(-0.35, Math.min(0.35, clemencyBias * 0.10));
              clemencyApplied = true;
              vector = corr.venal ? 'venal_lobby_sway' : (corr.spineless ? 'spineless_mob_pressure' : 'self_dealing_lobby_sway');
              effect = clemencyBias > 0 ? 'leniency' : 'harshness';
            }
            if (corr.selfDealing) {
              const isKinOfOff = off.partnerId === bestSuspect.id || (off.isCloseKin && off.isCloseKin(bestSuspect));
              const hatesSuspect = off.getTrust && off.getTrust(bestSuspect.id) <= -0.50;
              if (isKinOfOff) {
                avgEmp += 0.60;
                vector = 'self_dealing_kin_shield';
                effect = 'shielded kin';
                const vic = c.victimId > 0 ? npcs[c.victimId - 1] : null;
                if (vic) {
                  for (let ki = 0; ki < npcs.length; ki++) {
                    const kin = npcs[ki];
                    if (!kin || !kin.alive || kin === off || kin === bestSuspect) continue;
                    if (kin.partnerId === vic.id || (kin.isCloseKin && kin.isCloseKin(vic))) kin.adjustTrust(off.id, -0.45);
                  }
                }
              } else if (hatesSuspect) {
                avgAgg += 0.50;
                vector = 'self_dealing_railroad';
                effect = 'railroaded hated rival';
              }
            }
            if (vector) {
              this.stats.corruptRulings = (this.stats.corruptRulings || 0) + 1;
              const offTitle = this.getCouncilTitle(off.id) || 'Councilor';
              if (Sim.Logger) {
                Sim.Logger.record('COUNCIL', `${corr.label} ${Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(offTitle) : offTitle} ${off.name} bent the trial of ${bestSuspect.name} (${effect})`, {
                  subtype: 'corrupt_interference',
                  vector,
                  official: off.name,
                  officialId: off.id,
                  officialTitle: offTitle,
                  accused: bestSuspect.name,
                  accusedId: bestSuspect.id,
                  caseId: c.id,
                  effect,
                  clemencyBias: +clemencyBias.toFixed(2)
                }, this);
              }
              if (log && (vector === 'self_dealing_kin_shield' || vector === 'self_dealing_railroad')) {
                log(
                  `CORRUPT SENTENCING! ${Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(offTitle) : offTitle} ${off.name} ${vector === 'self_dealing_kin_shield' ? `shielded kin ${bestSuspect.name}` : `railroaded hated rival ${bestSuspect.name}`} at the trial!`,
                  'crime',
                  { pos: [off.x, off.y], npcId: off.id }
                );
              }
            }
          }
        }

        const isArsonCase = c.crimeType === 'arson';
        const isManslaughterCase = c.subtype === 'brawl_manslaughter';
        const isLethalCrime = (!isArsonCase && !isConspiracyCase) || Boolean(c.causedDeath);
        const alreadyExiledOutlaw = Boolean(bestSuspect.isExiled || (bestSuspect.isImprisoned && !isRemandedForThisCase));
        const gaolAvailable = !alreadyExiledOutlaw && !isAccusedSeatedReeve && (isRemandedForThisCase || this.hasOpenGaolCell(npcs));

        // v1.2.1 Fix #2b: Repeat killers (priorMurderConvictions >= 1) face mandatory Execution or Exile on a 2nd lethal conviction
        // (unless explicitly commuted to Stone Gaol by a corrupt 'Self-Serving' Reeve for kin/friend)!
        const isRepeatKiller = isLethalCrime && (bestSuspect.priorMurderConvictions || 0) >= 1;
        if (isLethalCrime) {
          bestSuspect.priorMurderConvictions = (bestSuspect.priorMurderConvictions || 0) + 1;
        }
        const reeveObj = councilFormed ? this.getCouncilOfficial('reeve', npcs) : null;
        const corruptCommutation = Boolean(
          isRepeatKiller && gaolAvailable && councilFormed && this.council.regime === 'Self-Serving' &&
          reeveObj && reeveObj.id !== bestSuspect.id &&
          ((reeveObj.isCloseKin && reeveObj.isCloseKin(bestSuspect)) ||
           reeveObj.partnerId === bestSuspect.id ||
           (reeveObj.getTrust && reeveObj.getTrust(bestSuspect.id) >= 0.55))
        );

        let eligibleForGaol = gaolAvailable && (
          corruptCommutation ||
          isConspiracyCase ||
          (!isRepeatKiller && (
            (isArsonCase && !c.causedDeath) ||
            isManslaughterCase ||
            (avgAgg < avgEmp && bestSuspect.dna.aggression < 0.62) ||
            (councilFormed && this.council.regime === 'Merciful Order' && avgEmp >= avgAgg - 0.08 && (bestSuspect.priorMurderConvictions || 0) <= 1)
          ))
        );

        // v1.2.1: TYRANT OVERTHROW TRIBUNAL — when hard forensic proof exposes a murderous/arsonist Reeve, depose them immediately!
        if (isAccusedSeatedReeve) {
          eligibleForGaol = false;
          this.council.reeveId = 0;
          this.council.overthrows = (this.council.overthrows || 0) + 1;
          this.stats.tyrantOverthrows = (this.stats.tyrantOverthrows || 0) + 1;
          if (Sim.Logger) {
            const tyrantCrimeLabel = c.crimeType === 'racketeering'
              ? 'racketeering'
              : (c.crimeType === 'dark_cult' ? 'dark conspiracy' : (isArsonCase ? 'arson' : 'murder'));
            Sim.Logger.record('COUNCIL', `TYRANT OVERTHROWN! Seated Mayor ${bestSuspect.name} deposed by hard forensic trial for ${tyrantCrimeLabel}!`, {
              subtype: 'tyrant_overthrow',
              deposedReeve: bestSuspect.name,
              deposedReeveId: bestSuspect.id,
              regime: this.council.regime,
              caseId: c.id,
              victim: c.victimName,
              crimeType: c.crimeType || 'murder',
              anchors: [...this.getCaseAnchors(c.id, bestSuspect.id)],
              accuserCount: bestAccuserCount
            }, this);
          }
          if (log) {
            log(
              `TYRANT OVERTHROWN! Hard forensic proof exposed Mayor ${bestSuspect.name}—the clan deposed their corrupt leader!`,
              'crime',
              { pos: [bestSuspect.x, bestSuspect.y], npcId: bestSuspect.id }
            );
          }
        } else if (councilFormed) {
          if (bestSuspect.id === this.council.wardenId) this.council.wardenId = 0;
          if (bestSuspect.id === this.council.stewardId) this.council.stewardId = 0;
        }

        if (corruptCommutation) {
          if (Sim.Logger) {
            Sim.Logger.record('COUNCIL', `Corrupt Self-Serving Mayor ${reeveObj.name} commuted repeat killer ${bestSuspect.name} to Town Jail`, {
              subtype: 'corrupt_commutation',
              reeve: reeveObj.name,
              reeveId: reeveObj.id,
              convict: bestSuspect.name,
              convictId: bestSuspect.id,
              priorMurderConvictions: bestSuspect.priorMurderConvictions
            }, this);
          }
          if (log) {
            log(
              `CORRUPT COMMUTATION! Self-Serving Mayor ${reeveObj.name} shielded repeat killer ${bestSuspect.name} from death/exile with a light Jail stint!`,
              'crime',
              { pos: [bestSuspect.x, bestSuspect.y], npcId: reeveObj.id }
            );
          }
        }

        const isExecution = !eligibleForGaol && (Boolean(bestSuspect.isExiled) || isAccusedSeatedReeve || (
          (isArsonCase && !c.causedDeath)
            ? (avgAgg >= avgEmp + 0.20)
            : (avgAgg >= avgEmp)
        ));
        const isImprisonment = !isExecution && eligibleForGaol && gaolAvailable;
        const gaolDays = isImprisonment
          ? (isConspiracyCase ? 6 : (isManslaughterCase ? (4 + Math.floor(Math.random() * 3)) : (3 + Math.floor(Math.random() * 4))))
          : 0;
        if (alreadyExiledOutlaw) {
          bestSuspect.wasAlreadyExiledOutlaw = true;
        }
        const verdictLabel = isExecution ? 'Execution' : (isImprisonment ? 'Imprisonment' : 'Exile');
        if (wasGuilty || isExecution || isImprisonment || isConspiracyCase) {
          bestSuspect.convictedCriminal = true;
        }
        this.archiveClosedCase(c, isExecution ? 'Executed' : (isImprisonment ? 'Imprisoned' : 'Exiled'), bestSuspect, wasGuilty);
        const trueKillerObj = npcs[c.killerId - 1];
        const rawAnchorReasons = this.getCaseAnchors(c.id, bestSuspect.id);
        const anchorReasons = (c.sleuthSuspectId > 0 && c.sleuthSuspectId !== bestSuspect.id)
          ? rawAnchorReasons.filter((r) => r !== 'sleuth_forensic_anchor')
          : rawAnchorReasons;
        const softClues = this.getCaseSoftClues(c.id, bestSuspect.id);
        const crimeDesc = c.crimeType === 'racketeering'
          ? `racketeering for ${c.victimName}`
          : (c.crimeType === 'dark_cult'
            ? `leading ${c.victimName}`
            : (isArsonCase ? `torching ${c.victimName}` : `${c.victimName}'s murder`));

        const tribPos = (this.mootEstateId > 0 && this.mootHall)
          ? [this.mootHall.daisX, this.mootHall.daisY]
          : [bestSuspect.x, bestSuspect.y];
        let tribVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const evTags = [];
          for (let ei = 0; ei < anchorReasons.length && evTags.length < 4; ei++) {
            evTags.push(String(anchorReasons[ei]).replace(/_/g, ' '));
          }
          for (let si = 0; si < softClues.length && evTags.length < 4; si++) {
            evTags.push(String(softClues[si]).replace(/_/g, ' '));
          }
          if (evTags.length === 0) evTags.push(wasGuilty ? 'Eyewitness Account' : 'Mob Suspicion');
          const tribActor = leadAccuser || bestSuspect;
          const tribOfficial = (reeveObj && (!tribActor || reeveObj.id !== tribActor.id) && reeveObj.id !== bestSuspect.id) ? reeveObj : null;
          const tv = Sim.DVR.recordVignette(this, {
            category: 'tribunal',
            headline: `Trial Verdict: ${bestSuspect.name} (${verdictLabel})`,
            x: tribPos[0],
            y: tribPos[1],
            stageBackdrop: (this.mootEstateId > 0 && this.mootHall) ? 'moot_hall' : 'town_plaza',
            actor: tribActor,
            target: bestSuspect,
            official: tribOfficial,
            targetFlags: { inIrons: true },
            evidenceTags: evTags,
            verdict: verdictLabel,
            quorumRatio: quorum > 0 ? Math.min(1, bestWeightedAccusers / quorum) : 0.75,
            quorumAccusers: Math.round(bestWeightedAccusers * 10) / 10,
            quorumNeeded: Math.round(quorum * 10) / 10
          });
          if (tv) tribVigId = tv.id;
        }
        if (Sim.Logger) {
          Sim.Logger.record('TRIBUNAL', `Trial convicted ${bestSuspect.name} (${verdictLabel}, guilty=${wasGuilty}) for ${crimeDesc}`, {
            subtype: 'tribunal_verdict',
            caseId: c.id,
            crimeType: c.crimeType || 'murder',
            victim: c.victimName,
            accused: bestSuspect.name,
            accusedId: bestSuspect.id,
            accusedCalling: bestSuspect.calling,
            accusedTraits: bestSuspect.traits ? [...bestSuspect.traits] : [],
            trueKiller: trueKillerObj ? trueKillerObj.name : 'Unknown',
            trueKillerId: c.killerId,
            isGuilty: wasGuilty,
            clanAdults,
            quorum,
            accuserCount: bestAccuserCount,
            weightedAccusers: +bestWeightedAccusers.toFixed(2),
            leadAccuser: leadAccuser ? leadAccuser.name : null,
            accuserList,
            hasPhysicalClue: anchorReasons.length > 0,
            anchorReasons: [...anchorReasons],
            softClues: [...softClues],
            avgAgg: +avgAgg.toFixed(2),
            avgEmp: +avgEmp.toFixed(2),
            verdict: verdictLabel,
            pos: tribPos
          }, this);
        }

        if (log) {
          const suspectRole = bestSuspect.isExiled ? 'Outcast' : (Sim.getCallingDisplayName ? Sim.getCallingDisplayName(bestSuspect.calling || 'Villager') : (bestSuspect.calling || 'Villager'));
          const tribBanner = c.crimeType === 'racketeering'
            ? `TRIAL (RACKETEERING)! The village accuses ${bestSuspect.name} (${suspectRole}) of extortion conspiracy for ${c.victimName} (${bestAccuserCount}/${quorum} accusers)!`
            : (c.crimeType === 'dark_cult'
              ? `TRIAL (HERESY)! The village accuses ${bestSuspect.name} (${suspectRole}) of dark conspiracy for ${c.victimName} (${bestAccuserCount}/${quorum} accusers)!`
              : (isArsonCase
                ? `TRIAL (ARSON)! The village accuses ${bestSuspect.name} (${suspectRole}) of torching ${c.victimName} (${bestAccuserCount}/${quorum} accusers)!`
                : `TRIAL! The village accuses ${bestSuspect.name} (${suspectRole}) of murdering ${c.victimName} (${bestAccuserCount}/${quorum} accusers)!`));
          log(
            tribBanner,
            'crime',
            { pos: tribPos, npcId: bestSuspect.id, vignetteId: tribVigId }
          );
        }

        if (isExecution) {
          if (isRemandedForThisCase) {
            bestSuspect.isImprisoned = false;
            bestSuspect.jailedSinceTick = 0;
            bestSuspect.remandCaseId = 0;
            bestSuspect.jailTicksRemaining = 0;
            c.remandedSuspectId = 0;
            if (this.ejectNpcToClearExterior) this.ejectNpcToClearExterior(bestSuspect, false);
          }
          // High-aggression / Zealot mob verdict: EXECUTION HUNT
          // Family immediately resents false leadAccuser (-0.60); 45% [Vengeful] roll happens if execution kills them in die()!
          if (!wasGuilty && leadAccuser) {
            for (let ki = 0; ki < npcs.length; ki++) {
              const kin = npcs[ki];
              if (!kin.alive || kin === bestSuspect || kin === leadAccuser) continue;
              const isImmediateFamily = kin.partnerId === bestSuspect.id ||
                (kin.parentIds && (kin.parentIds[0] === bestSuspect.id || kin.parentIds[1] === bestSuspect.id)) ||
                (bestSuspect.parentIds && (bestSuspect.parentIds[0] === kin.id || bestSuspect.parentIds[1] === kin.id));
              if (isImmediateFamily) {
                kin.adjustTrust(leadAccuser.id, -0.60);
              }
            }
          }

          // v1.1.6: Immediately strip Watchman / Hearth Priest / village authority, evict from home, and abort all chores!
          bestSuspect.isCondemned = true;
          bestSuspect.wasCondemned = true;
          bestSuspect.formerCalling = bestSuspect.calling || 'Villager';
          bestSuspect.calling = 'Drifter';
          bestSuspect.callingLocked = true;
          if (bestSuspect.formerCalling === 'Gravetender') {
            if (bestSuspect.dropCarriedCorpse) bestSuspect.dropCarriedCorpse(this);
            if (this.releaseUndertakerClaims) this.releaseUndertakerClaims(bestSuspect.id, npcs || this._npcsRef);
          }
          if (this.onSectorManagerLost) this.onSectorManagerLost(bestSuspect.id, npcs || this._npcsRef, this.log);
          bestSuspect.condemnedTimer = 260;
          bestSuspect.condemnedCase = c;
          bestSuspect.homeRoomId = 0;
          bestSuspect.houseX = -1;
          bestSuspect.houseY = -1;
          bestSuspect.bedX = -1;
          bestSuspect.bedY = -1;
          bestSuspect.homeProject = null;
          bestSuspect.bridgeTarget = null;
          bestSuspect.journeyLock = null;
          bestSuspect.savedHomeShells = null;
          bestSuspect.isSleeping = false;
          if (bestSuspect.clearWorkErrand) bestSuspect.clearWorkErrand();
          const condVerb = c.crimeType === 'racketeering'
            ? `racketeering for ${c.victimName}`
            : (c.crimeType === 'dark_cult'
              ? `dark conspiracy for ${c.victimName}`
              : (isArsonCase ? `torching ${c.victimName}` : `murdering ${c.victimName}`));
          const condNoun = c.crimeType === 'racketeering'
            ? `${c.victimName}'s extortion conspiracy`
            : (c.crimeType === 'dark_cult'
              ? `${c.victimName}'s dark conspiracy`
              : (isArsonCase ? `torching ${c.victimName}` : `${c.victimName}'s murder`));
          bestSuspect.addJournal(this, wasGuilty
            ? `Condemned to death by trial for ${condVerb}`
            : `Falsely condemned to death for ${condNoun}!`);

          // Rally ALL living Watchmen, lead accuser, and high-suspicion accusers to pursue & carry out the execution!
          for (let ai = 0; ai < npcs.length; ai++) {
            const a = npcs[ai];
            if (!a.alive || a.getStage() === 'Child' || a === bestSuspect || a.isExiled || a.isCondemned) continue;
            const isTownWatch = a.calling === 'Watchman';
            const isAccuser = a === leadAccuser || a.getSuspicion(c.id, bestSuspect.id) >= 0.60;
            if (isTownWatch || isAccuser) {
              a.adjustTrust(bestSuspect.id, -0.95);
              const refusesExecution = a.hasTrait && (a.hasTrait('pacifist') || a.hasTrait('coward'));
              if (!bestSuspect.isOffMap && a.hp >= 35 && !refusesExecution) {
                a.combatTargetId = bestSuspect.id;
                a.combatTimer = 220;
                a.isNonLethalBrawl = false;
                a._lethalFightTargetId = bestSuspect.id;
                a.fleeTarget = null;
                a.journeyLock = null;
                a.isSleeping = false;
                if (a.clearWorkErrand) a.clearWorkErrand();
              }
            }
          }

          if (leadAccuser) {
            leadAccuser.say(`Trial verdict: DEATH to ${bestSuspect.name} for ${c.victimName}!!`, 'danger', true, 'Trial sentenced suspect to death!');
          }
          const denyVerb = c.crimeType === 'racketeering'
            ? `extort for ${c.victimName}`
            : (c.crimeType === 'dark_cult'
              ? `conspire in ${c.victimName}`
              : (isArsonCase ? `burn ${c.victimName}` : `kill ${c.victimName}`));
          const tribKindLabel = c.crimeType === 'racketeering'
            ? 'racketeering'
            : (c.crimeType === 'dark_cult' ? 'heresy' : (isArsonCase ? 'arson' : 'murder'));
          bestSuspect.say(
            wasGuilty
              ? 'Back off—you will never take me alive!!'
              : `NO!! I am innocent—I did not ${denyVerb}!!`,
            'danger',
            true,
            wasGuilty ? `Defied a ${tribKindLabel} trial!` : 'Pleaded innocence at a town trial!'
          );
          bestSuspect.startExileRetreat(this, leadAccuser);
        } else if (isImprisonment) {
          if (isRemandedForThisCase) c.remandedSuspectId = 0;
          // v1.1.9: Civic Stone Gaol custody sentence (3-6 days) with chance to rehabilitate!
          if (!wasGuilty && leadAccuser) {
            for (let ki = 0; ki < npcs.length; ki++) {
              const kin = npcs[ki];
              if (!kin.alive || kin === bestSuspect || kin === leadAccuser) continue;
              const isImmediateFamily = kin.partnerId === bestSuspect.id ||
                (kin.parentIds && (kin.parentIds[0] === bestSuspect.id || kin.parentIds[1] === bestSuspect.id)) ||
                (bestSuspect.parentIds && (bestSuspect.parentIds[0] === kin.id || bestSuspect.parentIds[1] === kin.id));
              if (isImmediateFamily) {
                kin.adjustTrust(leadAccuser.id, -0.35);
              }
            }
          }

          const arrested = this.initiateGaolArrest(bestSuspect, gaolDays, crimeDesc, hearingOfficer || leadAccuser, npcs, log, {
            tribunalSentence: true,
            overridePillory: true,
            fromRemand: isRemandedForThisCase,
            immediate: Boolean(bestSuspect.inPillory || isRemandedForThisCase || isConspiracyCase || (c._mootHearingDone && !bestSuspect.isOffMap))
          });
          if (this.stats) this.stats.tribunalsCompleted = (this.stats.tribunalsCompleted || 0) + 1;
          if (this.evaluateCivicMilestones) this.evaluateCivicMilestones(npcs, log);
          if (!arrested && this.gaol && !bestSuspect.isImprisoned) {
            this.imprisonConvict(bestSuspect, gaolDays, crimeDesc, hearingOfficer || leadAccuser, npcs, log, {
              tribunalSentence: true,
              overridePillory: true,
              fromRemand: isRemandedForThisCase,
              immediate: true
            });
          }
          const convSocId = c.societyId || bestSuspect.societyId || 0;
          if (convSocId > 0 && this.dismantleSociety) {
            const convSoc = this.getSocietyById(convSocId);
            if (convSoc && !convSoc.dismantled &&
                (isConspiracyCase || convSoc.leaderId === bestSuspect.id || bestSuspect.societyRank === 'leader')) {
              this.dismantleSociety(convSoc, 'leader_imprisoned', hearingOfficer || leadAccuser, npcs, log);
            }
          }
        } else {
          if (isRemandedForThisCase) {
            bestSuspect.isImprisoned = false;
            bestSuspect.jailedSinceTick = 0;
            bestSuspect.remandCaseId = 0;
            bestSuspect.jailTicksRemaining = 0;
            c.remandedSuspectId = 0;
            if (this.ejectNpcToClearExterior) this.ejectNpcToClearExterior(bestSuspect, true);
          }
          // Higher-empathy clan verdict (when no Gaol cell open): BANISHMENT INTO OFF-MAP OUTLANDS EXILE
          this.recordUniqueExile(bestSuspect, true);

          // v1.0.1: Wrongful non-lethal Exile drops family trust by -0.60 with ONLY a 10% chance to awaken [Vengeful]!
          if (!wasGuilty && leadAccuser) {
            for (let ki = 0; ki < npcs.length; ki++) {
              const kin = npcs[ki];
              if (!kin.alive || kin === bestSuspect || kin === leadAccuser) continue;
              const isImmediateFamily = kin.partnerId === bestSuspect.id ||
                (kin.parentIds && (kin.parentIds[0] === bestSuspect.id || kin.parentIds[1] === bestSuspect.id)) ||
                (bestSuspect.parentIds && (bestSuspect.parentIds[0] === kin.id || bestSuspect.parentIds[1] === kin.id));
              if (isImmediateFamily) {
                kin.adjustTrust(leadAccuser.id, -0.60);
                if (kin.awakenTraumaTrait && Math.random() < 0.10) {
                  kin.awakenTraumaTrait('vengeful', this, `Swore vengeance on ${leadAccuser.name} for wrongfully banishing ${bestSuspect.name}`, {
                    cause: 'wrongful_exile',
                    target: leadAccuser.name,
                    exiledKin: bestSuspect.name
                  });
                  if (kin.setVendetta) kin.setVendetta(leadAccuser.id);
                }
              }
            }
          }

          bestSuspect.homeRoomId = 0;
          bestSuspect.houseX = -1;
          bestSuspect.houseY = -1;
          bestSuspect.bedX = -1;
          bestSuspect.bedY = -1;
          bestSuspect.homeProject = null;
          bestSuspect.savedHomeShells = null;
          this.applyExileStatusCleanup(bestSuspect);
          bestSuspect.isExiled = true;
          if (bestSuspect.societyId > 0 && bestSuspect.societyRank === 'leader' && this.dismantleSociety) {
            this.dismantleSociety(this.getSocietyById(bestSuspect.societyId), 'leader_exiled', leadAccuser, npcs, log);
          }
          if (bestSuspect.clearWorkErrand) bestSuspect.clearWorkErrand();
          if (bestSuspect.clearActivityLock) bestSuspect.clearActivityLock();
          this.cleanupDeadOrExiledNpcRefs(bestSuspect.id, npcs, true, 0);
          if (Sim.Logger) {
            Sim.Logger.record('EXILE', `${bestSuspect.name} banished into exile by trial (guilty=${wasGuilty})`, {
              npc: bestSuspect.name,
              npcId: bestSuspect.id,
              victim: c.victimName,
              wasGuilty,
              leadAccuser: leadAccuser ? leadAccuser.name : null,
              pos: [bestSuspect.x, bestSuspect.y]
            }, this);
          }
          if (bestSuspect.partnerId > 0) {
            const sp = npcs[bestSuspect.partnerId - 1];
            if (sp && sp.alive) {
              sp.partnerId = 0;
              sp.addJournal(this, `Partner ${bestSuspect.name} was banished by trial`);
            }
            bestSuspect.partnerId = 0;
          }

          for (let ai = 0; ai < npcs.length; ai++) {
            const a = npcs[ai];
            if (!a.alive || a === bestSuspect || a.isExiled) continue;
            if (a.getSuspicion(c.id, bestSuspect.id) >= 0.50) {
              a.adjustTrust(bestSuspect.id, -0.88);
            }
          }

          if (leadAccuser) {
            leadAccuser.say(`Begone, ${bestSuspect.name}! You are banished across the river!`, 'danger', true, 'Trial banished suspect into exile!');
          }
          bestSuspect.say(
            wasGuilty ? 'Curse this village... I will survive alone!' : 'You banish an innocent soul into the cold...',
            'danger',
            true
          );
          const exileVerb = c.crimeType === 'racketeering'
            ? `racketeering for ${c.victimName}`
            : (c.crimeType === 'dark_cult'
              ? `dark conspiracy for ${c.victimName}`
              : (isArsonCase ? `torching ${c.victimName}` : `murdering ${c.victimName}`));
          const exileNoun = c.crimeType === 'racketeering'
            ? `${c.victimName}'s extortion conspiracy`
            : (c.crimeType === 'dark_cult'
              ? `${c.victimName}'s dark conspiracy`
              : (isArsonCase ? `torching ${c.victimName}` : `${c.victimName}'s murder`));
          bestSuspect.addJournal(this, wasGuilty
            ? `Banished into exile for ${exileVerb}`
            : `Wrongfully banished for ${exileNoun}`);
          bestSuspect.fleeingToOutlands = true;
          bestSuspect._banishGraceUntil = this.tickCount + 110;
          if (this.inBounds(bestSuspect.x, bestSuspect.y)) {
            const bt = this.grid[bestSuspect.y][bestSuspect.x];
            if (bt.isIndoors || bt.type.isDoor) {
              this.ejectNpcToClearExterior(bestSuspect, true);
            }
          }
          bestSuspect.startExileRetreat(this, leadAccuser);
          if (bestSuspect.fleeTarget) bestSuspect.fleeTarget.ticks = 45;

          if (log) {
            const exileCulprit = c.crimeType === 'racketeering'
              ? `racketeer behind ${c.victimName}`
              : (c.crimeType === 'dark_cult'
                ? `heretic behind ${c.victimName}`
                : (isArsonCase ? `arsonist who torched ${c.victimName}` : `killer of ${c.victimName}`));
            const exileCulpritShort = c.crimeType === 'racketeering'
              ? `racketeer behind ${c.victimName}`
              : (c.crimeType === 'dark_cult'
                ? `heretic behind ${c.victimName}`
                : (isArsonCase ? `arsonist behind ${c.victimName}` : `killer of ${c.victimName}`));
            if (wasGuilty) {
              log(
                `JUSTICE BY EXILE: The town trial spared ${bestSuspect.name}'s life and banished the true ${exileCulprit}!`,
                'crime',
                { pos: [bestSuspect.x, bestSuspect.y], npcId: bestSuspect.id }
              );
            } else {
              log(
                `SALEM TRAGEDY (EXILE): Innocent ${bestSuspect.name} was wrongfully banished—the real ${exileCulpritShort} remains at large!`,
                'crime',
                { pos: [bestSuspect.x, bestSuspect.y], npcId: bestSuspect.id }
              );
            }
          }
        }
      }
    }

    if (this.hasPendingThiefTribunal) {
      this.evaluateTheftTribunals(npcs, log);
    }
  },

  hasPendingArrestOrWarrant(npc, npcs) {
    if (!npc || !npc.alive || npc.isImprisoned || npc.isCondemned || npc.isExiled) return true;
    if ((npc.detainedById || 0) > 0) return true;
    if (this.tickCount < (npc.arrestWantedUntil || 0)) return true;
    if ((npc._pendingJailDays || 0) > 0) return true;
    if (npc.inPillory || npc.pendingPillory) return true;
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (o && o.alive && o.escortPrisonerId === npc.id) return true;
      }
    }
    return false;
  },

  evaluateTheftTribunals(npcs, log) {
    let stillPending = false;
    for (let ti = 0; ti < npcs.length; ti++) {
      const thief = npcs[ti];
      if (!thief.alive || thief.isExiled || thief.isCondemned || thief.isImprisoned || thief.getStage() === 'Child') continue;
      const theftCount = thief.witnessedThefts || 0;
      if (theftCount < 3) continue;
      if (this.hasPendingArrestOrWarrant(thief, npcs)) continue;
      if (this.tickCount < (thief._theftTrialCooldownUntil || 0)) {
        stillPending = true;
        continue;
      }

      let clanAdults = 0;
      let leadAuthority = null;
      let bestVoice = -999;
      let distrustingAdults = 0;

      for (let i = 0; i < npcs.length; i++) {
        const a = npcs[i];
        if (!a.alive || a === thief || a.isExiled || a.getStage() === 'Child') continue;
        if (Math.abs(a.x - thief.x) + Math.abs(a.y - thief.y) > 40) continue;
        clanAdults++;
        const tr = a.getTrust(thief.id);
        if (tr <= -0.25) distrustingAdults++;
        const isAuth = a.calling === 'Watchman' || a.calling === 'Hearth Priest';
        const voice = (isAuth ? 10 : (a.getStage() === 'Elder' ? 4 : 1)) - tr * 2;
        if (voice > bestVoice) {
          bestVoice = voice;
          leadAuthority = a;
        }
      }

      const hasAuth = leadAuthority && (leadAuthority.calling === 'Watchman' || leadAuthority.calling === 'Hearth Priest');
      const quorum = Math.max(2, Math.min(4, Math.ceil(clanAdults * 0.35)));
      if (clanAdults < 2 || (!hasAuth && distrustingAdults < quorum)) {
        stillPending = true;
        continue;
      }

      // v1.1.9 Repeat-Offender Theft Tribunal: Imprisonment (3-5 days) when Stone Gaol has an open cell, else Off-Map Outlands Exile!
      this.stats.tribunals++;
      this.stats.tribunalGuilty++;
      this.stats.theftTribunals = (this.stats.theftTribunals || 0) + 1;

      const leadLabel = leadAuthority
        ? `${leadAuthority.name} (${leadAuthority.isExiled ? 'Outcast' : (leadAuthority.calling || 'Villager')})`
        : 'Village elders';

      if (this.hasOpenGaolCell(npcs)) {
        const gaolDays = 3 + Math.floor(Math.random() * 3); // 3-5 days
        if (Sim.Logger) {
          Sim.Logger.record('TRIBUNAL', `Theft Trial sentenced repeat thief ${thief.name} to ${gaolDays}d in Town Jail (${theftCount} witnessed thefts)`, {
            subtype: 'repeat_theft_imprisonment',
            accused: thief.name,
            accusedId: thief.id,
            accusedCalling: thief.calling,
            accusedTraits: thief.traits ? [...thief.traits] : [],
            witnessedThefts: theftCount,
            isGuilty: true,
            clanAdults,
            distrustingAdults,
            leadAccuser: leadAuthority ? leadAuthority.name : null,
            leadCalling: leadAuthority ? leadAuthority.calling : null,
            sentenceDays: gaolDays,
            verdict: 'Imprisonment'
          }, this);
        }
        this.initiateGaolArrest(thief, gaolDays, `${theftCount} witnessed thefts`, leadAuthority, npcs, log, {
          tribunalSentence: true,
          overridePillory: true,
          immediate: Boolean(thief.inPillory)
        });
        thief._theftTrialCooldownUntil = this.tickCount + 600;
        if (this.stats) this.stats.tribunalsCompleted = (this.stats.tribunalsCompleted || 0) + 1;
        if (this.evaluateCivicMilestones) this.evaluateCivicMilestones(npcs, log);
        continue;
      }

      thief._theftTrialCooldownUntil = this.tickCount + 600;
      this.recordUniqueExile(thief, true);
      if (thief.societyId > 0 && thief.societyRank === 'leader' && this.dismantleSociety) {
        this.dismantleSociety(this.getSocietyById(thief.societyId), 'leader_exiled', leadAuthority, npcs, log);
      }
      thief.homeRoomId = 0;
      thief.houseX = -1;
      thief.houseY = -1;
      thief.homeProject = null;
      this.applyExileStatusCleanup(thief);
      thief.isExiled = true;
      thief.fleeingToOutlands = true;
      thief._banishGraceUntil = this.tickCount + 110;
      thief.combatTargetId = 0;

      if (thief.partnerId > 0) {
        const sp = npcs[thief.partnerId - 1];
        if (sp && sp.alive) {
          sp.partnerId = 0;
          sp.addJournal(this, `Partner ${thief.name} was banished for repeat theft`);
        }
        thief.partnerId = 0;
      }

      for (let i = 0; i < npcs.length; i++) {
        const a = npcs[i];
        if (!a.alive || a === thief || a.isExiled) continue;
        if (a.getTrust(thief.id) < 0.15) {
          a.adjustTrust(thief.id, -0.70);
        }
      }

      if (Sim.Logger) {
        Sim.Logger.record('TRIBUNAL', `Theft Banishment Trial exiled repeat thief ${thief.name} (${theftCount} witnessed thefts)`, {
          subtype: 'repeat_theft_exile',
          accused: thief.name,
          accusedId: thief.id,
          accusedCalling: thief.calling,
          accusedTraits: thief.traits ? [...thief.traits] : [],
          witnessedThefts: theftCount,
          isGuilty: true,
          clanAdults,
          distrustingAdults,
          leadAccuser: leadAuthority ? leadAuthority.name : null,
          leadCalling: leadAuthority ? leadAuthority.calling : null,
          verdict: 'Exile'
        }, this);
        Sim.Logger.record('EXILE', `${thief.name} banished into exile for ${theftCount} witnessed thefts`, {
          npc: thief.name,
          npcId: thief.id,
          reason: 'repeat_theft',
          witnessedThefts: theftCount,
          leadAccuser: leadAuthority ? leadAuthority.name : null,
          pos: [thief.x, thief.y]
        }, this);
      }

      if (leadAuthority) {
        leadAuthority.say(`Enough thievery, ${thief.name}! Pack your bags—you're banished!`, 'danger', true, 'Trial banished a repeat thief!');
      }
      thief.say('Fine—keep your hoarded scraps! I will live in the wilds!', 'danger', true);
      thief.addJournal(this, `Banished into exile after ${theftCount} witnessed thefts`);
      if (this.inBounds(thief.x, thief.y)) {
        const tt = this.grid[thief.y][thief.x];
        if (tt.isIndoors || tt.type.isDoor) {
          this.ejectNpcToClearExterior(thief, true);
        }
      }
      thief.startExileRetreat(this, leadAuthority);
      if (thief.fleeTarget) thief.fleeTarget.ticks = 45;

      if (log) {
        log(
          `TRIAL (THEFT)! ${leadLabel} & the clan banished repeat thief ${thief.name} into exile after ${theftCount} witnessed thefts!`,
          'crime',
          { pos: [thief.x, thief.y], npcId: thief.id }
        );
      }
    }
    this.hasPendingThiefTribunal = stillPending;
  },

  hasProtectedCorpseOrCrimeScene(x, y) {
    if (!this.inBounds(x, y)) return false;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[y][x];
    if (!tile) return false;
    if (tile.type === T.MORGUE_SLAB) return true;
    if (!tile.crimeScene) return false;
    const cs = tile.crimeScene;
    if (cs.custodyStage === 'reported' || cs.custodyStage === 'scene_secured' || cs.custodyStage === 'awaiting_pickup') {
      return true;
    }
    const isBuried = Boolean(cs.bodyRemoved || (this.honoredNames && this.honoredNames[cs.victimName]));
    if (!isBuried) return true;
    return !cs.discovered && (cs.bloodLevel || 0) > 0.02;
  },

  isCorpseClaimedByOtherGravetender(cs, npcId, npcs = null) {
    if (!cs || !cs.claimedByGravetenderId || cs.claimedByGravetenderId === npcId) return false;
    const roster = npcs || this._npcsRef || [];
    const holder = roster[cs.claimedByGravetenderId - 1];
    if (!holder || !holder.alive || holder.isOffMap || holder.isExiled || holder.isImprisoned || holder.calling !== 'Gravetender') {
      cs.claimedByGravetenderId = 0;
      return false;
    }
    return true;
  },

  markCorpseRemovedByName(victimName) {
    if (!victimName || !this.crimeScenes) return false;
    let changed = false;
    for (let i = this.crimeScenes.length - 1; i >= 0; i--) {
      const cs = this.crimeScenes[i];
      if (!cs || cs.victimName !== victimName) continue;
      cs.bodyRemoved = true;
      cs.bloodLevel = Math.min(cs.bloodLevel || 0, 0.14);
      changed = true;
      if (cs.isNaturalCorpse) {
        const tile = this.inBounds(cs.x, cs.y) ? this.grid[cs.y][cs.x] : null;
        if (tile && tile.crimeScene === cs) tile.crimeScene = null;
        this.crimeScenes.splice(i, 1);
      }
    }
    return changed;
  },

  hasWarrantForIndoorCorpse(npc, estateId) {
    if (!npc || !estateId || estateId <= 0) return false;
    if (!this.estateHasUnburiedCorpse(estateId)) return false;
    return Boolean(
      npc.calling === 'Gravetender' ||
      npc.calling === 'Watchman' ||
      npc.geniusRole === 'Sleuth' ||
      (npc.pendingMemorial && npc.pendingMemorial.isEmergencyIndoor)
    );
  },

  stepCrimeScenes() {
    if (this.activeFuneral && this.tickCount >= this.activeFuneral.untilTick) {
      this.activeFuneral = null;
    }
    if (this.crimeScenes.length === 0 && this.activeCases.length === 0 && (!this._morgueSlabs || this._morgueSlabs.length === 0)) return;

    const cov = this.getSpecialistCoverage(this._npcsRef);
    const precip = this.weather === 'Rain' || this.weather === 'Snow';
    for (let i = this.crimeScenes.length - 1; i >= 0; i--) {
      const cs = this.crimeScenes[i];
      const tile = (this.grid[cs.y] && this.grid[cs.y][cs.x]) ? this.grid[cs.y][cs.x] : null;
      const exposed = !tile || !tile.isIndoors;
      const inCustody = cs.custodyStage === 'in_transit' || cs.custodyStage === 'autopsying' || cs.custodyStage === 'released_for_burial';
      const isBuried = Boolean(cs.custodyStage === 'buried' || (!inCustody && (cs.bodyRemoved || (this.honoredNames && this.honoredNames[cs.victimName]))));
      if (cs.custodyStage === 'buried') {
        cs.bodyRemoved = true;
      }
      if (cs.discovered && (!cs.custodyStage || cs.custodyStage === 'undiscovered')) {
        if (cs.isNaturalCorpse || !cs.killerId) {
          cs.custodyStage = 'awaiting_pickup';
        } else {
          cs.custodyStage = this.hasReachableInspectorForScene(cs.x, cs.y, this._npcsRef) ? 'reported' : 'awaiting_pickup';
          const lc0 = this.getCaseById(cs.id);
          if (lc0) lc0.custodyStage = cs.custodyStage;
        }
      }
      if (!cs.isNaturalCorpse && (cs.custodyStage === 'reported' || cs.custodyStage === 'scene_secured')) {
        const noInspector = !this.hasReachableInspectorForScene(cs.x, cs.y, this._npcsRef);
        if (noInspector || (this.tickCount - (cs.tickCreated || 0)) > 420) {
          cs.custodyStage = 'awaiting_pickup';
          const lc = this.getCaseById(cs.id);
          if (lc) lc.custodyStage = 'awaiting_pickup';
        }
      }
      if (cs.isNaturalCorpse && isBuried) {
        if (tile && tile.crimeScene === cs) tile.crimeScene = null;
        this.crimeScenes.splice(i, 1);
        continue;
      }
      let decay = (precip && exposed) ? 0.0017 : 0.00040;
      if (!exposed && cs.custodyStage !== 'undiscovered' && cs.custodyStage !== 'reported') {
        decay = Math.max(decay, (cs.bodyRemoved || isBuried) ? 0.0011 : 0.00080);
      }
      if (tile && (tile.onFire || tile.temp > 90)) {
        decay = Math.max(decay, 0.006);
      }
      cs.bloodLevel = Math.max(0, cs.bloodLevel - decay);

      const ageTicks = this.tickCount - (cs.tickCreated || 0);
      cs.isSkeletal = Boolean(!isBuried && !inCustody && ((cs.woundType !== 'poison' && cs.bloodLevel <= 0.04) || ageTicks >= 1680 || (tile && (tile.onFire || tile.temp > 120))));
      if (isBuried && !inCustody && cs.bloodLevel <= 0.02) {
        if (tile && tile.crimeScene === cs) {
          tile.crimeScene = null;
        }
        this.crimeScenes.splice(i, 1);
      }
    }

    if (this._morgueSlabs && this._morgueSlabs.length > 0) {
      for (let si = 0; si < this._morgueSlabs.length; si++) {
        const sl = this._morgueSlabs[si];
        if (!this.inBounds(sl.x, sl.y)) continue;
        const st = this.grid[sl.y][sl.x];
        if (!st || !st.morgueBody) continue;
        const mb = st.morgueBody;
        if (mb.stage !== 'released_for_burial' &&
            (cov.freeGravetenders === 0 || (this.tickCount - (mb.placedTick || 0)) > 1260)) {
          mb.stage = 'released_for_burial';
          const linkedCs = mb.caseId > 0 ? this.getCorpseRecordByCaseId(mb.caseId) : this.getCorpseRecordByName(mb.victimName);
          if (linkedCs) linkedCs.custodyStage = 'released_for_burial';
          const lc = mb.caseId > 0 ? this.getCaseById(mb.caseId) : null;
          if (lc) lc.custodyStage = 'released_for_burial';
        }
      }
    }

    for (let i = this.activeCases.length - 1; i >= 0; i--) {
      const c = this.activeCases[i];
      c.ticksOpen++;
      if (c.resolved || c.ticksOpen > 8400) {
        if (!c.resolved) {
          if (c.remandedSuspectId > 0) this.releaseRemandedSuspect(c, this._npcsRef, this.log);
          if (this.log) {
            this.archiveClosedCase(c, 'Cold Case', null, null);
            const kindStr = c.crimeType === 'arson' ? 'arson investigation' : 'murder investigation';
            this.log(`COLD CASE: The ${kindStr} of ${c.victimName} went cold without a trial verdict.`, 'crime', { pos: [c.x, c.y] });
          }
        }
        this.activeCases.splice(i, 1);
      }
    }
  },

  getSocietyById(id) {
    if (!id || !this.societies) return null;
    for (let i = 0; i < this.societies.length; i++) {
      const s = this.societies[i];
      if (s && s.id === id) return s;
    }
    return null;
  },

  getActiveSocietyByType(type) {
    if (!type || !this.societies) return null;
    for (let i = 0; i < this.societies.length; i++) {
      const s = this.societies[i];
      if (s && s.active && s.type === type) return s;
    }
    return null;
  },

  findBackwoodsSecretSite(npcs, preferredCenterX = -1, preferredCenterY = -1) {
    const T = Sim.CONFIG.TILES;
    if (this.lightDirty) this.recalculateLightGrid();

    let cx = preferredCenterX;
    let cy = preferredCenterY;
    if (cx < 0 || cy < 0) {
      let sumX = 0;
      let sumY = 0;
      let cnt = 0;
      if (npcs) {
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          if (!n || !n.alive || n.isOffMap || n.isExiled) continue;
          sumX += n.x;
          sumY += n.y;
          cnt++;
        }
      }
      cx = cnt > 0 ? Math.round(sumX / cnt) : Math.floor(this.w / 2);
      cy = cnt > 0 ? Math.round(sumY / cnt) : Math.floor(this.h / 2);
    }

    const corePoints = [{ x: cx, y: cy }];
    if (this.tavern && this.tavern.completed) {
      corePoints.push({ x: this.tavern.x || cx, y: this.tavern.y || cy });
    }
    if (this.boardingHalls) {
      for (let i = 0; i < this.boardingHalls.length; i++) {
        const bh = this.boardingHalls[i];
        if (bh && typeof bh.stairsX === 'number') corePoints.push({ x: bh.stairsX, y: bh.stairsY });
      }
    }

    const passes = [16, 12];
    for (let p = 0; p < passes.length; p++) {
      const minCoreDist = passes[p];
      let bestX = -1;
      let bestY = -1;
      let bestScore = -9999;

      for (let y = 3; y < this.h - 3; y += 2) {
        const rOff = y * this.w;
        for (let x = 3; x < this.w - 3; x += 2) {
          const idx = rOff + x;
          const t = this.grid[y][x];
          if (!t || t.onFire || t.isIndoors || t.crimeScene) continue;
          if (this.roomGrid && this.roomGrid[idx] > 0) continue;
          if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) continue;
          if (this.lotEstateGrid && this.lotEstateGrid[idx] > 0) continue;
          if (this.roadGrid && this.roadGrid[idx] > 0) continue;
          if (this.cemeteryGrid && this.cemeteryGrid[idx] > 0) continue;
          if (this.lightGrid && this.lightGrid[idx] > 0) continue;

          const tp = t.type;
          if (tp === T.WATER || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) continue;
          if (Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp) || Sim.isHardObstacleTile(tp) || Sim.isSpecialistPropTile(tp) || Sim.isStorageTile(tp)) continue;
          if (tp !== T.GRASS && tp !== T.DIRT && tp !== T.ASH && tp !== T.TREE && tp !== T.BERRY_BUSH) continue;

          let minD = 999;
          for (let ci = 0; ci < corePoints.length; ci++) {
            const d = Math.abs(x - corePoints[ci].x) + Math.abs(y - corePoints[ci].y);
            if (d < minD) minD = d;
          }
          if (minD < minCoreDist) continue;
          if (minD > 42) continue;

          const treesNear = (this.inBounds(x + 1, y) && this.grid[y][x + 1].type === T.TREE ? 1 : 0) +
                            (this.inBounds(x - 1, y) && this.grid[y][x - 1].type === T.TREE ? 1 : 0) +
                            (this.inBounds(x, y + 1) && this.grid[y + 1][x].type === T.TREE ? 1 : 0) +
                            (this.inBounds(x, y - 1) && this.grid[y - 1][x].type === T.TREE ? 1 : 0);
          const openBonus = (tp === T.GRASS || tp === T.DIRT) ? 6 : 0;
          const sc = openBonus + treesNear * 3 - Math.abs(minD - 22) * 0.6;
          if (sc > bestScore) {
            bestScore = sc;
            bestX = x;
            bestY = y;
          }
        }
      }
      if (bestX >= 0) return { x: bestX, y: bestY };
    }
    return null;
  },

  createSociety(type, founder, npcs, log) {
    if (!founder || !founder.alive || founder.isCommonfolk || founder.societyId > 0) return null;
    if (this.getActiveSocietyByType(type)) return null;
    const site = this.findBackwoodsSecretSite(npcs, -1, -1);
    if (!site) return null;

    const T = Sim.CONFIG.TILES;
    const propType = type === 'syndicate' ? T.DEAD_DROP : T.OCCULT_SHRINE;
    const pool = (type === 'syndicate' ? Sim.CONFIG.SYNDICATE_NAMES : Sim.CONFIG.CULT_NAMES) ||
                 (type === 'syndicate' ? ['Ashen Coin'] : ['Dusk Vigil']);
    const name = pool[(this.nextSocietyId - 1 + Math.floor(Math.random() * pool.length)) % pool.length];

    const soc = {
      id: this.nextSocietyId++,
      type,
      name,
      leaderId: founder.id,
      memberIds: [founder.id],
      exposedMemberIds: [],
      hqX: site.x,
      hqY: site.y,
      foundedDay: this.day,
      active: true,
      extortions: 0,
      fencedDeals: 0,
      ironBlades: 0,
      poisonVials: 0,
      ritualCount: 0,
      sacrifices: 0,
      lastVigilDay: 0,
      lastRitualCrimeDay: 0,
      lastExtortDay: 0,
      lastFenceDay: 0,
      sleuthProgress: 0,
      linkedClueCount: 0,
      flippedMemberIds: [],
      warrantIssued: false,
      exposedLeader: false,
      dismantled: false,
      dismantledDay: 0,
      hqDiscovered: false,
      auditedExtortionCount: 0,
      auditedClueKeys: [],
      stash: 0,
      leatherArmors: 0,
      smuggledGearCount: 0,
      tamperingCount: 0,
      auditedTamperingCount: 0,
      intimidationsCount: 0,
      snitchWitnessIds: []
    };
    this.societies.push(soc);

    this.setTile(site.x, site.y, propType);
    const tile = this.grid[site.y][site.x];
    tile.societyId = soc.id;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(site.x, site.y, site.x, site.y, false, 2);
    else this.terrainDirty = true;

    founder.societyId = soc.id;
    founder.societyType = type;
    founder.societyRank = 'leader';
    founder.societyExposed = false;
    founder.setCd(Sim.CD.SOCIETY, this.tickCount + 120);
    if (type === 'cult') {
      founder.psyche = Math.min(100, (founder.psyche || 50) + 12);
    }

    this.stats.societiesFounded = (this.stats.societiesFounded || 0) + 1;
    if (founder.addJournal) {
      founder.addJournal(this, type === 'syndicate'
        ? `Secretly founded the ${name} Syndicate at (${site.x},${site.y})`
        : `Established the ${name} Cult shrine at (${site.x},${site.y})`);
    }
    if (Sim.Logger) {
      Sim.Logger.record('SOCIETY', `${founder.name} founded ${type} "${name}" at (${site.x},${site.y})`, {
        subtype: 'founded',
        societyId: soc.id,
        type,
        name,
        leader: founder.name,
        leaderId: founder.id,
        hq: [site.x, site.y],
        day: this.day
      }, this);
    }
    const emit = (typeof log === 'function') ? log : this.log;
    if (emit) {
      emit(
        type === 'syndicate'
          ? `WHISPERS: Rumors speak of a covert ring called "${name}" forming in the backwoods...`
          : `OMEN: Candle wax and ash gather at a hidden shrine — "${name}" awakens in the dark woods.`,
        'crime',
        { pos: [site.x, site.y], npcId: founder.id }
      );
    }
    return soc;
  },

  inductSocietyMember(society, target, recruiter, npcs, log) {
    if (!society || !society.active || !target || !target.alive || target.isExiled || target.isImprisoned) return false;
    if (target.societyId > 0 || target.getStage() === 'Child') return false;
    if (target.hasTrait && target.hasTrait('pacifist')) return false;
    if (target.geniusRole === 'Sleuth' && !(target.isBornCorruptGenius && target.isBornCorruptGenius())) return false;
    if (society.memberIds.length >= 6) return false;

    // Crucial v2.0.0a rule: recruited Commonfolk KEEP isCommonfolk = true (silent rank-and-file)!
    target.societyId = society.id;
    target.societyType = society.type;
    target.societyRank = 'member';
    target.societyExposed = false;
    target.setCd(Sim.CD.SOCIETY, this.tickCount + 220);
    society.memberIds.push(target.id);
    if (society.type === 'cult') {
      target.psyche = Math.min(100, (target.psyche || 50) + 12);
    }
    if (target.addJournal) {
      target.addJournal(this, society.type === 'syndicate'
        ? `Inducted into the ${society.name} Syndicate by ${recruiter ? recruiter.name : 'a whisper'}`
        : `Swore nocturnal vows to the ${society.name} Cult`);
    }
    if (Sim.Logger) {
      Sim.Logger.record('SOCIETY', `${target.name} inducted into ${society.type} "${society.name}" (commonfolk=${target.isCommonfolk})`, {
        subtype: 'recruited',
        societyId: society.id,
        type: society.type,
        name: society.name,
        member: target.name,
        memberId: target.id,
        isCommonfolk: Boolean(target.isCommonfolk),
        recruiter: recruiter ? recruiter.name : null,
        size: society.memberIds.length
      }, this);
    }
    return true;
  },

  exposeSocietyMember(npc, witness, reason, log) {
    if (!npc || npc.societyId <= 0 || npc.societyExposed) return false;
    const soc = this.getSocietyById(npc.societyId);
    npc.societyExposed = true;
    if (soc && soc.exposedMemberIds.indexOf(npc.id) < 0) {
      soc.exposedMemberIds.push(npc.id);
    }
    if (soc && soc.type === 'syndicate' && witness && witness.id > 0 && witness.societyId !== soc.id) {
      if (!Array.isArray(soc.snitchWitnessIds)) soc.snitchWitnessIds = [];
      if (soc.snitchWitnessIds.indexOf(witness.id) < 0 && soc.snitchWitnessIds.length < 8) {
        soc.snitchWitnessIds.push(witness.id);
      }
    }
    this.stats.societyExposures = (this.stats.societyExposures || 0) + 1;
    if (witness && witness.adjustTrust) {
      witness.adjustTrust(npc.id, -0.35);
    }
    const reasonLabel = String(reason || '').replace(/_/g, ' ');
    if (npc.addJournal) {
      npc.addJournal(this, `Secret allegiance to ${soc ? soc.name : npc.societyType} exposed (${reasonLabel})`);
    }
    if (Sim.Logger) {
      Sim.Logger.record('SOCIETY', `${npc.name} exposed as ${npc.societyType} (${reasonLabel}) by ${witness ? witness.name : 'unknown'}`, {
        subtype: 'exposed',
        societyId: npc.societyId,
        type: npc.societyType,
        name: soc ? soc.name : '',
        npc: npc.name,
        npcId: npc.id,
        witness: witness ? witness.name : null,
        reason
      }, this);
    }
    const emit = (typeof log === 'function') ? log : this.log;
    if (emit) {
      emit(
        `EXPOSED! ${witness ? witness.name : 'A villager'} caught ${npc.name} serving the ${soc ? soc.name : npc.societyType} (${reasonLabel})!`,
        'crime',
        { pos: [npc.x, npc.y], npcId: npc.id }
      );
    }
    // v2.5.1: Exposed members (especially cultists caught at shrines) directly advance Watch/Sleuth progress toward warrants
    if (soc && soc.active && !soc.dismantled && !soc.warrantIssued && this.advanceSocietyInvestigation) {
      const leadDelta = reason === 'caught_at_shrine' ? 0.28 : 0.20;
      this.advanceSocietyInvestigation(soc, witness, leadDelta, 'society_exposure_lead', `Exposed ${npc.name} (${reasonLabel})`, this._npcsRef, log);
    }
    // v2.2.3: When a cultist is caught at the shrine, immediately broadcast abort/scatter to nearby cellmates (<= 8 tiles)
    if (reason === 'caught_at_shrine' && soc && soc.type === 'cult') {
      const shrineX = soc.hqX >= 0 ? soc.hqX : npc.x;
      const shrineY = soc.hqY >= 0 ? soc.hqY : npc.y;
      const dirs = (Sim.NPCHelpers && Sim.NPCHelpers.DIRS_8) ? Sim.NPCHelpers.DIRS_8 : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
      let scatterIdx = 0;
      const roster = this._npcsRef || [];
      for (let i = 0; i < roster.length; i++) {
        const m = roster[i];
        if (!m || !m.alive || m.isOffMap || m.isImprisoned || m.isExiled || m.societyId !== soc.id) continue;
        const dShrine = Math.abs(m.x - shrineX) + Math.abs(m.y - shrineY);
        const dCaught = Math.abs(m.x - npc.x) + Math.abs(m.y - npc.y);
        if (m !== npc && dShrine > 8 && dCaught > 8) continue;
        if (m.clearActivityLock) m.clearActivityLock('cult_vigil');
        m.journeyLock = null;
        if (m.setCd) m.setCd(Sim.CD.SOCIETY, this.tickCount + 360);
        const dVec = dirs[(scatterIdx++) & 7];
        const fx = Math.max(2, Math.min(this.w - 3, m.x + dVec[0] * 9));
        const fy = Math.max(2, Math.min(this.h - 3, m.y + dVec[1] * 9));
        m.fleeTarget = { x: fx, y: fy, timer: 26 };
        m.action = 'Scattering from exposed shrine!';
      }
    }
    return true;
  },

  advanceSocietyInvestigation(soc, investigator, delta, clueKind, detail, npcs, log) {
    if (!soc || !soc.active || soc.dismantled || soc.warrantIssued) return false;
    soc.sleuthProgress = Math.min(1.0, +((soc.sleuthProgress || 0) + delta).toFixed(3));
    soc.linkedClueCount = (soc.linkedClueCount || 0) + 1;
    if (Sim.Logger) {
      Sim.Logger.record('FORENSICS', `${investigator ? investigator.name : 'Village'} traced ${soc.name} lead (${Math.round(soc.sleuthProgress * 100)}%) — ${detail}`, {
        subtype: clueKind,
        societyId: soc.id,
        type: soc.type,
        name: soc.name,
        investigator: investigator ? investigator.name : 'Village',
        progress: soc.sleuthProgress,
        detail
      }, this);
    }
    if (soc.sleuthProgress >= 1.0 && !soc.warrantIssued) {
      this.unmaskSocietyRingleader(soc, investigator, npcs, log);
    }
    return true;
  },

  unmaskSocietyRingleader(soc, investigator, npcs, log) {
    if (!soc || soc.dismantled || soc.warrantIssued) return false;
    const roster = npcs || this._npcsRef || [];
    const leader = soc.leaderId > 0 ? roster[soc.leaderId - 1] : null;
    if (!leader || !leader.alive || leader.isExiled) {
      this.dismantleSociety(soc, 'leader_lost', leader, roster, log);
      return false;
    }
    soc.exposedLeader = true;
    soc.warrantIssued = true;
    leader.societyExposed = true;
    if (soc.exposedMemberIds.indexOf(leader.id) < 0) soc.exposedMemberIds.push(leader.id);
    this.stats.ringleadersUnmasked = (this.stats.ringleadersUnmasked || 0) + 1;
    const isSynd = soc.type === 'syndicate';
    const wCase = leader ? this.openMurderCase({
      id: ++this.nextCaseId,
      crimeType: isSynd ? 'racketeering' : 'dark_cult',
      subtype: isSynd ? 'racketeering_warrant' : 'dark_cult_warrant',
      causedDeath: false,
      x: leader.x,
      y: leader.y,
      victimId: 0,
      victimName: `${soc.name} Conspiracy`,
      killerId: leader.id,
      woundType: isSynd ? 'racketeering' : 'dark_cult',
      societyId: soc.id,
      custodyStage: 'closed'
    }) : null;
    if (wCase && leader) {
      this.recordCaseAnchor(wCase.id, leader.id, 'sleuth_conspiracy_proof');
      if (investigator && investigator.setDirectSuspicion) {
        investigator.setDirectSuspicion(wCase.id, leader.id, 0.95, 'sleuth_conspiracy_proof');
      }
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isOffMap || o.isExiled || o === leader) continue;
        if (o.getStage && o.getStage() === 'Child') continue;
        if (o.societyId === soc.id && !o.societyExposed) continue;
        if (o.setDirectSuspicion) {
          o.setDirectSuspicion(wCase.id, leader.id, Math.max(o.getSuspicion(wCase.id, leader.id), 0.84), 'sleuth_conspiracy_proof');
        }
      }
    }
    if (Sim.Logger) {
      Sim.Logger.record('SOCIETY', `RINGLEADER UNMASKED! ${leader ? leader.name : 'Unknown'} exposed as ${isSynd ? 'Kingpin' : 'High Herald'} of "${soc.name}" — warrant issued!`, {
        subtype: 'ringleader_unmasked',
        societyId: soc.id,
        type: soc.type,
        name: soc.name,
        leader: leader ? leader.name : null,
        leaderId: leader ? leader.id : 0,
        investigator: investigator ? investigator.name : 'Village',
        caseId: wCase ? wCase.id : 0
      }, this);
      Sim.Logger.record('FORENSICS', `Conspiracy breakthrough: ${investigator ? investigator.name : 'Village'} built warrant proof against ${leader ? leader.name : 'Unknown'} (${soc.name})`, {
        subtype: 'ringleader_unmasked',
        societyId: soc.id,
        name: soc.name,
        caseId: wCase ? wCase.id : 0
      }, this);
    }
    const emit = (typeof log === 'function') ? log : this.log;
    if (emit) {
      emit(
        `WARRANT ISSUED! ${investigator ? investigator.name : 'The Watch'} unmasked ${leader ? leader.name : 'the ringleader'} as ${isSynd ? 'Kingpin' : 'High Herald'} of "${soc.name}"!`,
        'crime',
        { pos: leader ? [leader.x, leader.y] : [soc.hqX, soc.hqY], npcId: leader ? leader.id : 0 }
      );
    }
    return true;
  },

  dismantleSociety(soc, reason, actorNpc, npcs, log) {
    if (!soc || soc.dismantled) return false;
    const roster = npcs || this._npcsRef || [];
    const oldLeaderId = soc.leaderId;
    const oldMembers = soc.memberIds ? [...soc.memberIds] : [];
    if (oldLeaderId > 0 && oldMembers.indexOf(oldLeaderId) < 0) oldMembers.push(oldLeaderId);

    soc.dismantled = true;
    soc.active = false;
    soc.dismantledDay = this.day;
    soc.memberIds.length = 0;
    soc.leaderId = 0;
    if (soc.type === 'syndicate' && this.stats) {
      this.stats.syndicatesDismantled = (this.stats.syndicatesDismantled || 0) + 1;
      if (this.evaluateCivicMilestones) this.evaluateCivicMilestones(roster, log);
    }

    for (let i = 0; i < oldMembers.length; i++) {
      const m = roster[oldMembers[i] - 1];
      if (!m) continue;
      if (m.societyId === soc.id || oldMembers[i] === oldLeaderId) {
        const wasCult = soc.type === 'cult';
        m.societyId = 0;
        m.societyType = '';
        m.societyRank = '';
        m.societyExposed = false;
        m.setCd(Sim.CD.SOCIETY, this.tickCount + (wasCult ? 2520 : 3360));
        if (wasCult && m.alive && m.adjustPsyche) {
          m.adjustPsyche(-10, 'personal');
        }
      }
    }

    // Seize / purge HQ prop & clear intimidation / debt markers tied to collapsed society
    for (let ri = 0; ri < roster.length; ri++) {
      const o = roster[ri];
      if (!o) continue;
      if (o._intimidatedBySocietyId === soc.id) {
        o._intimidatedUntil = 0;
        o._intimidatedBySocietyId = 0;
      }
      if (soc.type === 'syndicate' && (o.syndicateDebt || 0) > 0) {
        o.syndicateDebt = 0;
      }
    }
    const T = Sim.CONFIG.TILES;
    let recoveredRations = 0;
    if (this.inBounds(soc.hqX, soc.hqY)) {
      const hqTile = this.grid[soc.hqY][soc.hqX];
      if (soc.type === 'syndicate' && hqTile && hqTile.type === T.DEAD_DROP) {
        recoveredRations = Math.max(0, Math.min(18, (soc.stash || 0) + (soc.extortions || 0)));
        soc.stash = 0;
        if (recoveredRations > 0 && this._storageTiles && this._storageTiles.length > 0) {
          let bestSt = null;
          let bestD = 9999;
          for (let si = 0; si < this._storageTiles.length; si++) {
            const ref = this._storageTiles[si];
            if (!ref || !this.inBounds(ref.x, ref.y)) continue;
            const stTile = this.grid[ref.y][ref.x];
            if (!stTile || stTile.onFire || !stTile.storage) continue;
            const d = Math.abs(ref.x - soc.hqX) + Math.abs(ref.y - soc.hqY);
            if (d < bestD) { bestD = d; bestSt = stTile.storage; }
          }
          if (bestSt) bestSt.rations = (bestSt.rations || 0) + recoveredRations;
        }
        hqTile.societyId = 0;
        this.setTile(soc.hqX, soc.hqY, T.GRASS);
        if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(soc.hqX, soc.hqY, soc.hqX, soc.hqY, false, 2);
        else this.terrainDirty = true;
      } else if (soc.type === 'cult' && hqTile && hqTile.type === T.OCCULT_SHRINE) {
        hqTile.societyId = 0;
        this.setTile(soc.hqX, soc.hqY, T.GRASS);
        if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(soc.hqX, soc.hqY, soc.hqX, soc.hqY, false, 2);
        else this.terrainDirty = true;
      }
    }

    if (soc.type === 'syndicate') this._syndicateReformCdUntilDay = this.day + 12;
    else this._cultReformCdUntilDay = this.day + 12;

    this.stats.societiesDismantled = (this.stats.societiesDismantled || 0) + 1;
    if (Sim.Meta) {
      if (soc.type === 'syndicate') {
        Sim.Meta.discover('milestone_syndicate_dismantled', { world: this });
        Sim.Meta.incrementStat('syndicatesDismantled', 1);
      } else if (soc.type === 'cult') {
        Sim.Meta.discover('milestone_cult_purged', { world: this });
      }
    }
    if (Sim.Logger) {
      Sim.Logger.record('SOCIETY', `${soc.type} "${soc.name}" DISMANTLED (${reason}) — ${recoveredRations > 0 ? `recovered ${recoveredRations} rations` : 'shrine purged'}`, {
        subtype: 'dismantled',
        societyId: soc.id,
        type: soc.type,
        name: soc.name,
        reason,
        actor: actorNpc ? actorNpc.name : null,
        recoveredRations,
        reformCdUntilDay: soc.type === 'syndicate' ? this._syndicateReformCdUntilDay : this._cultReformCdUntilDay
      }, this);
    }
    const emit = (typeof log === 'function') ? log : this.log;
    if (emit) {
      emit(
        `COLLAPSE! "${soc.name}" shattered after losing its leader (${String(reason || '').replace(/_/g, ' ')})${recoveredRations > 0 ? ` — ${recoveredRations} stolen rations seized back!` : ' — hidden shrine purged!'}`,
        'crime',
        { pos: [soc.hqX, soc.hqY] }
      );
    }
    return true;
  },

  trySyndicateTribunalTampering(soc, kingpin, npcs, log) {
    if (!soc || !soc.active || soc.dismantled || soc.type !== 'syndicate' || (soc.stash || 0) < 5) return false;
    const roster = npcs || this._npcsRef || [];
    let targetMem = null;
    let openCase = null;
    // Check if any member is imprisoned (non-remand) or under active suspicion >= 0.55
    for (let mi = 0; mi < soc.memberIds.length; mi++) {
      const m = roster[soc.memberIds[mi] - 1];
      if (!m || !m.alive || m.isOffMap || m.isExiled) continue;
      if (m.isImprisoned && !m.remandCaseId && (m.jailTicksRemaining || 0) > 120) {
        targetMem = m;
        break;
      }
    }
    if (!targetMem && this.activeCases && this.activeCases.length > 0) {
      for (let ci = 0; ci < this.activeCases.length && !openCase; ci++) {
        const c = this.activeCases[ci];
        if (!c || c.resolved) continue;
        for (let mi = 0; mi < soc.memberIds.length; mi++) {
          const m = roster[soc.memberIds[mi] - 1];
          if (!m || !m.alive) continue;
          let heat = (c.topSuspectId === m.id);
          if (!heat) {
            for (let ai = 0; ai < roster.length; ai++) {
              const a = roster[ai];
              if (!a || !a.alive || a.societyId === soc.id || a.getStage() === 'Child') continue;
              if (a.getSuspicion && a.getSuspicion(c.id, m.id) >= 0.55) { heat = true; break; }
            }
          }
          if (heat) { openCase = c; targetMem = m; break; }
        }
      }
    }
    if (!targetMem) return false;

    soc.stash -= 5;
    soc.tamperingCount = (soc.tamperingCount || 0) + 1;

    // Path A: Bribe a receptive Council official
    if (this.council && this.council.formed) {
      const seats = ['reeve', 'warden', 'steward'];
      for (let si = 0; si < seats.length; si++) {
        const off = this.getCouncilOfficial ? this.getCouncilOfficial(seats[si], roster) : null;
        if (!off || !off.alive || off === kingpin || off.societyId === soc.id) continue;
        if (off.hasTrait && off.hasTrait('ascetic')) continue;
        const corr = this.getOfficialCorruption ? this.getOfficialCorruption(off) : { compromised: false };
        const greedy = Boolean(off.hasTrait && (off.hasTrait('covetous') || off.hasTrait('hoarder') || off.hasTrait('glutton')));
        if (corr.compromised || greedy) {
          if (!this.council.lobbyBias) this.council.lobbyBias = { clemency: 0 };
          this.council.lobbyBias.clemency = (this.council.lobbyBias.clemency || 0) + 2.5;
          if (targetMem.isImprisoned && !targetMem.remandCaseId && (targetMem.jailTicksRemaining || 0) > 120) {
            targetMem.jailTicksRemaining = Math.max(60, Math.floor(targetMem.jailTicksRemaining * 0.5));
          }
          if (Sim.Meta) Sim.Meta.discover('milestone_council_bribed', { world: this });
          if (Sim.DVR && Sim.DVR.recordVignette) {
            const cbv = Sim.DVR.recordVignette(this, {
              category: 'underworld',
              subtype: 'council_bribe',
              subMode: 'bribe',
              badgeText: 'BRIBE',
              targetProp: 'none',
              headline: `Syndicate Bribe: Councilor ${off.name}`,
              x: off.x,
              y: off.y,
              actor: kingpin || off,
              target: off,
              weaponUsed: 'stolen_loot',
              verdict: 'COUNCIL BRIBE'
            });
            if (cbv && cbv.id > 0 && this.log) {
              this.log(`BRIBE! Underworld whispers say Councilor ${off.name} took Syndicate coin to shield ${targetMem.name}!`, 'crime', { pos: [off.x, off.y], npcId: off.id, vignetteId: cbv.id });
            }
          }
          if (Sim.Logger) {
            Sim.Logger.record('SOCIETY', `Syndicate "${soc.name}" bribed Councilor ${off.name} (5 stash) to shield ${targetMem.name}`, {
              subtype: 'tribunal_tampering',
              mode: 'official_bribe',
              societyId: soc.id,
              name: soc.name,
              official: off.name,
              officialId: off.id,
              protectedMember: targetMem.name,
              stashRemaining: soc.stash
            }, this);
          }
          return true;
        }
      }
    }

    // Path B: Pay off a non-Watchman, non-Sleuth adult accuser
    if (openCase) {
      for (let ai = 0; ai < roster.length; ai++) {
        const a = roster[ai];
        if (!a || !a.alive || a.isOffMap || a.isExiled || a.isImprisoned) continue;
        if (a.societyId === soc.id || a.getStage() === 'Child') continue;
        if (a.calling === 'Watchman' || a.geniusRole === 'Sleuth') continue;
        const val = a.getSuspicion ? a.getSuspicion(openCase.id, targetMem.id) : 0;
        if (val >= 0.55) {
          if (a.suspicion && a.suspicion[openCase.id]) {
            a.suspicion[openCase.id][targetMem.id] = 0.15;
          }
          a.inventory.rations = (a.inventory.rations || 0) + 2;
          if (Sim.Logger) {
            Sim.Logger.record('SOCIETY', `Syndicate "${soc.name}" paid off witness ${a.name} (5 stash) to drop suspicion on ${targetMem.name}`, {
              subtype: 'tribunal_tampering',
              mode: 'accuser_payoff',
              societyId: soc.id,
              name: soc.name,
              witness: a.name,
              witnessId: a.id,
              caseId: openCase.id,
              protectedMember: targetMem.name,
              stashRemaining: soc.stash
            }, this);
          }
          return true;
        }
      }
    }

    // Refund if no valid official or accuser found
    soc.stash += 5;
    soc.tamperingCount--;
    return false;
  },

  handleSocietyMemberLoss(npc, npcs, log) {
    if (!npc) return;
    let soc = npc.societyId > 0 ? this.getSocietyById(npc.societyId) : null;
    if (!soc && this.societies) {
      for (let i = 0; i < this.societies.length; i++) {
        const cand = this.societies[i];
        if (cand && cand.active && !cand.dismantled && cand.leaderId === npc.id) {
          soc = cand;
          break;
        }
      }
    }
    if (!soc || soc.dismantled) return;
    const idx = soc.memberIds.indexOf(npc.id);
    if (idx >= 0) soc.memberIds.splice(idx, 1);
    const exIdx = soc.exposedMemberIds.indexOf(npc.id);
    if (exIdx >= 0) soc.exposedMemberIds.splice(exIdx, 1);

    if (soc.leaderId === npc.id) {
      this.dismantleSociety(soc, 'leader_lost', npc, npcs, log);
      return;
    }
    npc.societyId = 0;
    npc.societyType = '';
    npc.societyRank = '';
    npc.societyExposed = false;
  },

  stepCultDarkSmite(soc, npcs, log = null) {
    if (!soc || !soc.active || soc.dismantled || soc.type !== 'cult') return false;
    const roster = npcs || this._npcsRef || [];
    const now = this.tickCount || 0;
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const emitLog = (typeof log === 'function') ? log : this.log;

    const getFreeAttendeesNearHq = (rad) => {
      const out = [];
      for (let i = 0; i < soc.memberIds.length; i++) {
        const m = roster[soc.memberIds[i] - 1];
        if (!m || !m.alive || m.isOffMap || m.isExiled || m.isImprisoned || m.inPillory || m.detainedById > 0) continue;
        if (now < (m.incapacitatedUntil || 0)) continue;
        if ((Math.abs(m.x - soc.hqX) + Math.abs(m.y - soc.hqY)) <= rad) out.push(m);
      }
      return out;
    };

    const hasLawDisruptor = (rad) => {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isSleeping) continue;
        if (o.societyId === soc.id) continue;
        if (o.calling !== 'Watchman' && o.geniusRole !== 'Sleuth') continue;
        if ((Math.abs(o.x - soc.hqX) + Math.abs(o.y - soc.hqY)) <= rad) return o;
      }
      return null;
    };

    // Active Omen Countdown
    const omen = soc.darkSmiteOmen;
    if (omen && omen.active) {
      const target = omen.targetId > 0 ? roster[omen.targetId - 1] : null;
      if (!target || !target.alive || target.isOffMap) {
        soc.darkSmiteOmen = null;
        if (emitLog) emitLog(`DARK OMEN FADED: ${soc.name}'s intended target vanished before the ritual finished.`, 'crime', { pos: [soc.hqX, soc.hqY] });
        return false;
      }
      const leader = soc.leaderId > 0 ? roster[soc.leaderId - 1] : null;
      const leaderFree = Boolean(leader && leader.alive && !leader.isOffMap && !leader.isExiled && !leader.isImprisoned && !leader.inPillory && !(leader.detainedById > 0) && now >= (leader.incapacitatedUntil || 0));
      const disruptor = hasLawDisruptor(5);
      const attendees = getFreeAttendeesNearHq(5);
      if (!leaderFree || disruptor || attendees.length < 3) {
        soc.darkSmiteOmen = null;
        soc.darkSmiteRetryUntil = now + 3 * TICKS_PER_DAY;
        for (let ai = 0; ai < attendees.length; ai++) {
          const att = attendees[ai];
          if (att && att.startExileRetreat) att.startExileRetreat(this, disruptor || att);
          else if (att) att.fleeTarget = { x: soc.hqX, y: soc.hqY, ticks: 24 };
        }
        if (emitLog) {
          emitLog(`DARK RITUAL FIZZLED! ${soc.name}'s Dark Judgment against ${target.name} was disrupted${disruptor ? ` by ${disruptor.name}` : ''} (3d retry cooldown).`, 'crime', { pos: [soc.hqX, soc.hqY] });
        }
        if (Sim.Logger) {
          Sim.Logger.record('SOCIETY', `Dark Smite fizzled for "${soc.name}"`, {
            subtype: 'dark_smite_fizzled', societyId: soc.id, leaderFree, disruptedBy: disruptor ? disruptor.name : '', attendeeCount: attendees.length
          }, this);
        }
        return false;
      }

      if (now < omen.executeTick) {
        return true;
      }

      // Execute Dark Smite!
      soc.darkSmiteOmen = null;
      this.darkSmiteCooldownUntil = now + (15 + Math.floor(Math.random() * 6)) * TICKS_PER_DAY;
      const tx = target.x | 0;
      const ty = target.y | 0;
      if (this.smiteStrikes && this.smiteStrikes.length > 0) {
        const sh = (this._smiteStrikeHead | 0) % this.smiteStrikes.length;
        const slot = this.smiteStrikes[sh];
        this._smiteStrikeHead = (sh + 1) % this.smiteStrikes.length;
        slot.active = true;
        slot.x = tx;
        slot.y = ty;
        slot.startTick = now;
        slot.victimId = target.id;
        slot.isDarkSmite = true;
      }
      if (this.scorchMarks && this.scorchMarks.length > 0) {
        const mh = (this._scorchMarkHead | 0) % this.scorchMarks.length;
        const mSlot = this.scorchMarks[mh];
        this._scorchMarkHead = (mh + 1) % this.scorchMarks.length;
        mSlot.active = true;
        mSlot.x = tx;
        mSlot.y = ty;
        mSlot.startTick = now;
        mSlot.endTick = now + 4 * TICKS_PER_DAY;
      }
      if (Sim.Audio && Sim.Audio.playDecreeSfx) {
        Sim.Audio.playDecreeSfx('smite_decree', { playbackRate: 0.72 });
      }
      if (target.specialGuestId === 'tosark') {
        if (target.say) target.say('YOUR DARK GODS HIT LIKE KITTENS!', 'danger', true);
        if (emitLog) emitLog(`SPARTAN RAGE! Crimson lightning struck Tosark—and shattered harmlessly against him!`, 'drama', { pos: [tx, ty], npcId: target.id });
      } else {
        target.inPillory = false;
        target.die(`DARK SMITE! Crimson lightning summoned by ${soc.name} struck down ${target.name}!`, emitLog, this, 'dark_smite');
      }
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isOffMap || o.societyId === soc.id) continue;
        if (o.adjustPsyche) o.adjustPsyche(-14, 'witness');
        o.anxiousTimer = Math.max(o.anxiousTimer || 0, 140);
      }
      if (this.reportToWatch) {
        this.reportToWatch(null, null, 'cult_shrine', soc.hqX, soc.hqY, roster, emitLog, 0);
      }
      if (this.advanceSocietyInvestigation) {
        this.advanceSocietyInvestigation(soc, null, 0.35, 'dark_smite_executed', 'Crimson bolt traced toward occult shrine', roster, emitLog);
      }
      if (Sim.Meta && Sim.Meta.unlockMeta) {
        Sim.Meta.unlockMeta('heretic_prophet', { world: this, log: emitLog });
      }
      if (Sim.Logger) {
        Sim.Logger.record('SOCIETY', `DARK SMITE executed by "${soc.name}" on ${target.name} at (${tx},${ty})`, {
          subtype: 'dark_smite_executed', societyId: soc.id, targetId: target.id, pos: [tx, ty], cooldownUntil: this.darkSmiteCooldownUntil
        }, this);
      }
      return true;
    }

    // Attempt to initiate Dark Judgment omen
    const isNight = (this.hour >= 22 || this.hour < 4);
    if (!isNight || now < (this.darkSmiteCooldownUntil || 0) || now < (soc.darkSmiteRetryUntil || 0)) return false;
    const leader = soc.leaderId > 0 ? roster[soc.leaderId - 1] : null;
    if (!leader || !leader.alive || leader.isOffMap || leader.isExiled || leader.isImprisoned || leader.inPillory || now < (leader.incapacitatedUntil || 0)) return false;
    const attendees = getFreeAttendeesNearHq(4);
    if (attendees.length < 4) return false;

    let bestTarget = null;
    let lowestTrustSum = Infinity;
    for (let i = 0; i < roster.length; i++) {
      const cand = roster[i];
      if (!cand || !cand.alive || cand.isOffMap || cand.isExiled || cand.isUndead) continue;
      if (cand.societyId === soc.id) continue;
      if (cand.getStage && cand.getStage() === 'Child') continue;
      let negCount = 0;
      let sumTrust = 0;
      for (let ai = 0; ai < attendees.length; ai++) {
        const tr = attendees[ai].getTrust ? attendees[ai].getTrust(cand.id) : 0;
        if (tr < 0) negCount++;
        sumTrust += tr;
      }
      if (negCount / attendees.length >= 0.75 && sumTrust < lowestTrustSum) {
        lowestTrustSum = sumTrust;
        bestTarget = cand;
      }
    }
    if (!bestTarget) return false;

    soc.darkSmiteOmen = {
      active: true,
      targetId: bestTarget.id,
      targetName: bestTarget.name,
      startTick: now,
      executeTick: now + 120,
      hqX: soc.hqX,
      hqY: soc.hqY
    };
    if (leader.say) leader.say(`Dark Judgment upon ${bestTarget.name}...`, 'danger', true);
    if (emitLog) {
      emitLog(`DARK OMEN! Crimson static coils above a hidden shrine as ${soc.name} chants a Dark Judgment against ${bestTarget.name}!`, 'crime', { pos: [soc.hqX, soc.hqY], npcId: bestTarget.id });
    }
    if (soc.hqDiscovered || hasLawDisruptor(20)) {
      if (this.reportToWatch) {
        this.reportToWatch(null, null, 'cult_shrine', soc.hqX, soc.hqY, roster, emitLog, 0);
      }
    }
    if (Sim.Logger) {
      Sim.Logger.record('SOCIETY', `DARK OMEN opened by "${soc.name}" against ${bestTarget.name} (120t)`, {
        subtype: 'dark_smite_omen', societyId: soc.id, targetId: bestTarget.id, attendees: attendees.length, pos: [soc.hqX, soc.hqY]
      }, this);
    }
    return true;
  },

  stepSocieties(npcs, log) {
    if (!npcs || npcs.length === 0) return;

    // 1. Prune dead/exiled entries cleanly & dismantle any society whose leader died or was exiled
    for (let si = 0; si < this.societies.length; si++) {
      const soc = this.societies[si];
      if (!soc || !soc.active || soc.dismantled) continue;
      const leader = soc.leaderId > 0 ? npcs[soc.leaderId - 1] : null;
      if (!leader || !leader.alive || leader.isExiled) {
        this.dismantleSociety(soc, 'leader_lost', leader, npcs, log);
        continue;
      }
      for (let mi = soc.memberIds.length - 1; mi >= 0; mi--) {
        const mem = npcs[soc.memberIds[mi] - 1];
        if (!mem || !mem.alive || mem.isExiled) {
          soc.memberIds.splice(mi, 1);
        }
      }
      if (soc.memberIds.length === 0) {
        soc.active = false;
        continue;
      }
      if (!this.inBounds(soc.hqX, soc.hqY)) continue;
      const T = Sim.CONFIG.TILES;
      const expected = soc.type === 'syndicate' ? T.DEAD_DROP : T.OCCULT_SHRINE;
      if (this.grid[soc.hqY][soc.hqX].type !== expected) {
        const nextSite = this.findBackwoodsSecretSite(npcs, -1, -1);
        if (nextSite) {
          soc.hqX = nextSite.x;
          soc.hqY = nextSite.y;
          this.setTile(nextSite.x, nextSite.y, expected);
          this.grid[nextSite.y][nextSite.x].societyId = soc.id;
          if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(nextSite.x, nextSite.y, nextSite.x, nextSite.y, false, 2);
          else this.terrainDirty = true;
        }
      }
    }

    // v3.5.0: Check Cult Dark Smite ritual initiation/countdown inside society tick
    for (let si = 0; si < this.societies.length; si++) {
      const soc = this.societies[si];
      if (soc && soc.active && !soc.dismantled && soc.type === 'cult') {
        this.stepCultDarkSmite(soc, npcs, log);
      }
    }

    // 2. Shadow Syndicate founding gate (Day 8+ & post-collapse cooldown, max 1)
    if (this.day >= Math.max(8, this._syndicateReformCdUntilDay || 0) && !this.getActiveSocietyByType('syndicate')) {
      let bestFounder = null;
      let bestScore = -1;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.isCondemned) continue;
        if (n.isCommonfolk || n.societyId > 0 || n.getStage() !== 'Adult') continue;
        if (n.hasTrait && n.hasTrait('pacifist')) continue;
        if (n.geniusRole === 'Sleuth' && !(n.isBornCorruptGenius && n.isBornCorruptGenius())) continue;
        let sc = 0;
        if (n.isBornCorruptGenius && n.isBornCorruptGenius()) sc += 45;
        if (n.hasTrait) {
          if (n.hasTrait('covetous')) sc += 32;
          if (n.hasTrait('poacher')) sc += 26;
          if (n.hasTrait('silver_tongued')) sc += 24;
          if (n.hasTrait('hoarder')) sc += 18;
          if (n.hasTrait('brawler')) sc += 12;
          if (n.hasTrait('cold_blooded')) sc += 16;
          if (n.hasTrait('vengeful')) sc += 10;
        }
        if (n.witnessedThefts > 0) sc += 15;
        if (sc >= 30 && sc > bestScore) {
          bestScore = sc;
          bestFounder = n;
        }
      }
      const quizzleMult = ((this._activeGuestCount || 0) > 0 && Sim.SpecialAbilities && Sim.SpecialAbilities.getActiveGuest(this, 'thomas_quizzle', npcs)) ? 2.0 : 1.0;
      if (bestFounder && Math.random() < 0.28 * quizzleMult) {
        this.createSociety('syndicate', bestFounder, npcs, log);
      }
    }

    // 3. Twilight Cult founding gate (Day 10+ & post-collapse cooldown, broadened unrest catalysts, max 1)
    if (this.day >= Math.max(10, this._cultReformCdUntilDay || 0) && !this.getActiveSocietyByType('cult')) {
      let sumPsyche = 0;
      let living = 0;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || !n.alive || n.isOffMap || n.isExiled) continue;
        sumPsyche += (typeof n.psyche === 'number' ? n.psyche : 70);
        living++;
      }
      const avgPsyche = living > 0 ? sumPsyche / living : 70;
      const crimeUnrest = (this.stats.thefts || 0) + (this.stats.societyExtortions || 0);
      const pardonOutrage = (this.stats.councilPardons || 0) >= 1 || (this.stats.corruptRulings || 0) >= 1;
      const feudUnrest = (this.stats.turfFeuds || 0) >= 2;
      const dreadReady = (this.stats.totalDeaths >= 2) || (avgPsyche < 62) ||
                         (this.season === 'Winter' && (this.stats.murders || 0) >= 1) ||
                         (crimeUnrest >= 4) || pardonOutrage || feudUnrest;
      if (dreadReady) {
        let bestFounder = null;
        let bestScore = -1;
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.isCondemned) continue;
          if (n.isCommonfolk || n.societyId > 0 || n.getStage() !== 'Adult') continue;
          if (n.hasTrait && n.hasTrait('pacifist')) continue;
          if (n.geniusRole === 'Sleuth' && !(n.isBornCorruptGenius && n.isBornCorruptGenius())) continue;
          let sc = 0;
          if (n.hasTrait) {
            if (n.hasTrait('zealot')) sc += 38;
            if (n.hasTrait('doomsayer')) sc += 32;
            if (n.hasTrait('bloodthirsty')) sc += 26;
            if (n.hasTrait('pyromaniac')) sc += 24;
            if (n.hasTrait('recluse')) sc += 14;
            if (n.hasTrait('paranoid')) sc += 12;
          }
          if ((n.psyche || 70) < 48) sc += 18;
          if (n.isBornCorruptGenius && n.isBornCorruptGenius()) sc += 15;
          if (sc >= 32 && sc > bestScore) {
            bestScore = sc;
            bestFounder = n;
          }
        }
        const quizzleMultC = ((this._activeGuestCount || 0) > 0 && Sim.SpecialAbilities && Sim.SpecialAbilities.getActiveGuest(this, 'thomas_quizzle', npcs)) ? 2.0 : 1.0;
        if (bestFounder && Math.random() < 0.28 * quizzleMultC) {
          this.createSociety('cult', bestFounder, npcs, log);
        }
      }
    }
  },

  stepActiveTribunalHearing(npcs, log = null) {
    const h = this.activeTribunalHearing;
    if (!h) return;
    const roster = npcs || this._npcsRef || [];
    const c = this.getCaseById ? this.getCaseById(h.caseId) : null;
    const acc = h.accusedId > 0 ? roster[h.accusedId - 1] : null;
    if (!c || c.resolved || !acc || !acc.alive) {
      this.activeTribunalHearing = null;
      for (let pi = 0; pi < roster.length; pi++) {
        if (roster[pi] && roster[pi].isPresidingOnDais) roster[pi].isPresidingOnDais = false;
      }
      return;
    }
    if (acc.isOffMap) {
      c._mootHearingDone = true;
      this.activeTribunalHearing = null;
      for (let pi = 0; pi < roster.length; pi++) {
        if (roster[pi] && roster[pi].isPresidingOnDais) roster[pi].isPresidingOnDais = false;
      }
      this.evaluateTribunals(roster, log || this.log);
      return;
    }
    const dX = h.daisPos[0];
    const dY = h.daisPos[1];
    const accusedPresent = acc.isImprisoned || acc.inPillory || (Math.max(Math.abs(acc.x - dX), Math.abs(acc.y - dY)) <= 4);
    const offObj = h.officerId > 0 ? roster[h.officerId - 1] : null;
    const accObj = h.leadAccuserId > 0 ? roster[h.leadAccuserId - 1] : null;
    const offPresent = Boolean(offObj && offObj.alive && Math.max(Math.abs(offObj.x - dX), Math.abs(offObj.y - dY)) <= 4);
    const accPresent = Boolean(accObj && accObj.alive && Math.max(Math.abs(accObj.x - dX), Math.abs(accObj.y - dY)) <= 4);
    if (this.tickCount >= h.deadlineTick || (accusedPresent && (offPresent || accPresent))) {
      this.evaluateTribunals(roster, log || this.log);
    }
  },

  getPilloryOccupant(px, py, npcs = null) {
    const roster = npcs || this._npcsRef;
    if (!roster) return null;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (n && n.alive && n.inPillory && n.pilloryX === px && n.pilloryY === py) return n;
    }
    return null;
  },

  findOpenPillory(npcs = null) {
    const T = Sim.CONFIG.TILES;
    const list = this._pillories || [];
    for (let i = 0; i < list.length; i++) {
      const ref = list[i];
      if (!ref || !this.inBounds(ref.x, ref.y)) continue;
      const t = this.grid[ref.y][ref.x];
      if (!t || t.type !== T.PILLORY || t.onFire) continue;
      if (!this.getPilloryOccupant(ref.x, ref.y, npcs)) return { x: ref.x, y: ref.y };
    }
    // v2.9.6h: Fallback scan over playerProps (no distance cap from Town Square/Town Hall)
    const props = this.playerProps;
    if (props && props.length > 0) {
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (!p || (p.kind !== 'pillory' && p.kind !== 'stocks')) continue;
        const px = p.x0 !== undefined ? p.x0 : p.cx;
        const py = p.y0 !== undefined ? p.y0 : p.cy;
        if (!this.inBounds(px, py)) continue;
        const t = this.grid[py][px];
        if (!t || t.onFire) continue;
        if (!this.getPilloryOccupant(px, py, npcs)) return { x: px, y: py };
      }
    }
    return null;
  },

  lockInPillory(culprit, reason, officer = null, npcs = null, log = null, spot = null, customTicks = 0) {
    if (!culprit || !culprit.alive || culprit.inPillory) return false;
    const roster = npcs || this._npcsRef || [];
    const pil = spot || this.findOpenPillory(roster);
    if (!pil) return false;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive) continue;
      if (o.combatTargetId === culprit.id) { o.combatTargetId = 0; o.combatTimer = 0; }
      if (o.escortPrisonerId === culprit.id) { o.escortPrisonerId = 0; o._escortTicks = 0; }
    }
    culprit.inPillory = true;
    culprit.pilloryX = pil.x;
    culprit.pilloryY = pil.y;
    const term = (customTicks > 0) ? customTicks : (380 + Math.floor(Math.random() * 80));
    culprit.pilloryUntilTick = this.tickCount + term;
    culprit.pilloryReason = reason || 'minor offense';
    culprit.pilloryTomatoesHit = 0;
    culprit.pendingPillory = false;
    culprit.pendingPilloryReason = '';
    culprit.pendingPilloryTicks = 0;
    culprit.pendingPilloryUntilTick = 0;
    culprit._pendingJailDays = 0;
    culprit._pendingJailReason = '';
    culprit._pendingJailShort = false;
    culprit._pendingRemandCaseId = 0;
    culprit.arrestWantedUntil = 0;
    culprit.detainedById = 0;
    culprit.combatTargetId = 0;
    culprit.combatTimer = 0;
    culprit.fleeTarget = null;
    culprit.isSleeping = false;
    culprit.homeProject = null;
    culprit.bridgeTarget = null;
    culprit.journeyLock = null;
    if (culprit.dropCarriedCorpse) culprit.dropCarriedCorpse(this);
    if (culprit.clearWorkErrand) culprit.clearWorkErrand();
    culprit.x = pil.x;
    culprit.y = pil.y;
    culprit.rx = pil.x;
    culprit.ry = pil.y;
    culprit.action = `In Stocks (${culprit.pilloryReason})`;
    if (this.stats) this.stats.pillorySentences = (this.stats.pillorySentences || 0) + 1;
    if (this.evaluateCivicPetition) this.evaluateCivicPetition(npcs || this._npcsRef, log);
    const pilProp = this.getPlayerPropAt ? this.getPlayerPropAt(pil.x, pil.y) : null;
    if (pilProp) {
      pilProp.useCount = (pilProp.useCount || 0) + 1;
      pilProp.lastUsedTick = this.tickCount;
    }
    const emitLog = typeof log === 'function' ? log : this.log;
    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `${culprit.name} locked in Stocks for "${culprit.pilloryReason}" (${term}t)`, {
        subtype: 'pillory_sentence', culpritId: culprit.id, officerId: officer ? officer.id : 0, pos: [pil.x, pil.y]
      }, this);
    }
    let pilVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const pilTile = (this.grid && this.grid[pil.y]) ? this.grid[pil.y][pil.x] : null;
      const pilBd = (pilTile && pilTile.type === Sim.CONFIG.TILES.COBBLE_ROAD) ? 'town_plaza' : 'homestead_yard';
      const pv = Sim.DVR.recordVignette(this, {
        category: 'imprisoned',
        subtype: 'pillory_stocks',
        subMode: 'pillory',
        badgeText: 'STOCKS',
        targetProp: 'pillory',
        headline: `Stocks: ${culprit.name}`,
        x: pil.x,
        y: pil.y,
        stageBackdrop: pilBd,
        actor: officer || culprit,
        target: culprit,
        targetFlags: { inStocks: true },
        verdict: 'PUBLIC STOCKS'
      });
      if (pv) pilVigId = pv.id;
    }
    if (emitLog) {
      emitLog(`STOCKS! ${officer ? `${officer.name} locked ` : ''}${culprit.name} in the Stocks (${culprit.pilloryReason})! Townsfolk may pelt them with rotten tomatoes.`, 'crime', { pos: [pil.x, pil.y], npcId: culprit.id, vignetteId: pilVigId });
    }
    culprit.pilloryCount = (culprit.pilloryCount || 0) + 1;
    this.applyCivicDisgraceIfEligible(culprit, roster, emitLog);
    return true;
  },

  applyCivicDisgraceIfEligible(culprit, npcs = null, log = null) {
    if (!culprit || !culprit.alive || (culprit.pilloryCount || 0) < 2) return false;
    const CIVIC_CALLINGS = {
      'Gravetender': 1, 'Watchman': 1, 'Healer': 1, 'Tavernkeep': 1,
      'Hearth Priest': 1, 'Mason': 1, 'Grove Tender': 1
    };
    let heldSeatKey = '';
    if (this.council && this.council.formed) {
      if (this.council.reeveId === culprit.id) heldSeatKey = 'Reeve';
      else if (this.council.wardenId === culprit.id) heldSeatKey = 'Warden';
      else if (this.council.stewardId === culprit.id) heldSeatKey = 'Steward';
    }
    const heldCalling = (culprit.calling && CIVIC_CALLINGS[culprit.calling]) ? culprit.calling : '';
    if (!heldSeatKey && !heldCalling) return false;
    const emitLog = typeof log === 'function' ? log : this.log;

    const roleDisplay = heldSeatKey
      ? (Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(heldSeatKey) : heldSeatKey)
      : (Sim.getCallingDisplayName ? Sim.getCallingDisplayName(heldCalling) : heldCalling);

    if (this.council && this.council.formed) {
      if (this.council.reeveId === culprit.id) this.council.reeveId = 0;
      if (this.council.wardenId === culprit.id) this.council.wardenId = 0;
      if (this.council.stewardId === culprit.id) this.council.stewardId = 0;
    }
    if (heldCalling) {
      culprit.formerCalling = heldCalling;
      culprit.calling = 'Villager';
      culprit.callingLocked = false;
      culprit._callingRetentionUntil = 0;
      if (heldCalling === 'Gravetender') {
        if (culprit.dropCarriedCorpse) culprit.dropCarriedCorpse(this);
        if (this.releaseUndertakerClaims) this.releaseUndertakerClaims(culprit.id, npcs || this._npcsRef);
      }
      if (this.onSectorManagerLost) this.onSectorManagerLost(culprit.id, npcs || this._npcsRef, emitLog);
    }
    culprit.civicDisqualifiedUntilDay = (this.day || 1) + 12;
    if (culprit.adjustPsyche) culprit.adjustPsyche(-12, 'personal');
    culprit.anxiousTimer = Math.max(culprit.anxiousTimer || 0, 120);
    culprit.mood = 'Anxious';
    if (typeof culprit.darkUrge === 'number') culprit.darkUrge = Math.min(100, culprit.darkUrge + 12);
    if (culprit.addJournal) {
      culprit.addJournal(this, `Disgraced and stripped of post as ${roleDisplay} after repeated stints in the stocks.`);
    }

    if (emitLog) {
      emitLog(`DISGRACED! ${culprit.name} was stripped of their post as ${roleDisplay} after repeated stints in the stocks.`, 'crime', { pos: [culprit.x, culprit.y], npcId: culprit.id });
    }
    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `DISGRACED! ${culprit.name} stripped of ${roleDisplay} (pilloryCount=${culprit.pilloryCount}, cooldownDay=${culprit.civicDisqualifiedUntilDay})`, {
        subtype: 'civic_disgrace', npcId: culprit.id, role: roleDisplay, prevCalling: heldCalling, seat: heldSeatKey, pos: [culprit.x, culprit.y]
      }, this);
    }
    if (this.evaluateCivicCallingVacancies) {
      this.evaluateCivicCallingVacancies(npcs || this._npcsRef || [], emitLog);
    }
    if ((culprit.geniusRole === 'Blacksmith' || culprit.geniusRole === 'Alchemist') && this.onSpecialistVacancyCheck) {
      this.onSpecialistVacancyCheck(npcs || this._npcsRef || [], emitLog);
    }
    return true;
  },

  releaseFromPillory(culprit, reason = 'term_served', npcs = null, log = null) {
    if (!culprit || !culprit.inPillory) return false;
    const px = culprit.pilloryX;
    const py = culprit.pilloryY;
    culprit.inPillory = false;
    culprit.pilloryX = -1;
    culprit.pilloryY = -1;
    culprit.pilloryUntilTick = 0;
    culprit.caughtTheftTimer = 0;
    const hits = culprit.pilloryTomatoesHit || 0;
    if (hits > 0 && culprit.darkUrge > 0) {
      culprit.darkUrge = Math.max(0, culprit.darkUrge * 0.85);
    }
    if (hits > 0 && culprit.adjustPsyche) {
      culprit.adjustPsyche(Math.min(10, 4 + hits));
    }
    // Step to an adjacent walkable tile so stocks look empty on release
    if (this.inBounds(px, py)) {
      const dirs = [[0, 1], [1, 0], [-1, 0], [0, -1]];
      for (let d = 0; d < 4; d++) {
        const nx = px + dirs[d][0];
        const ny = py + dirs[d][1];
        if (this.inBounds(nx, ny) && this.grid[ny][nx].type.walkable && !this.grid[ny][nx].onFire) {
          culprit.x = nx;
          culprit.y = ny;
          culprit.rx = nx;
          culprit.ry = ny;
          break;
        }
      }
    }
    culprit.action = reason === 'weather_mercy' ? 'Released early from Stocks (blizzard)' : 'Released from Stocks';
    if (this.stats && hits > 0) this.stats.rehabilitated = (this.stats.rehabilitated || 0) + 1;
    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog) {
      emitLog(
        reason === 'weather_mercy'
          ? `${culprit.name} was released early from the Stocks to avoid hypothermia.`
          : `${culprit.name} was released from the Stocks (${hits} tomatoes endured).`,
        'drama',
        { pos: [culprit.x, culprit.y], npcId: culprit.id }
      );
    }
    return true;
  },

  spawnTomatoThrow(thrower, culprit) {
    if (!thrower || !culprit || !this.tomatoThrows || this.tomatoThrows.length === 0) return false;
    const slot = this.tomatoThrows[this._tomatoThrowHead];
    this._tomatoThrowHead = (this._tomatoThrowHead + 1) % this.tomatoThrows.length;
    slot.active = true;
    slot.fromX = thrower.x;
    slot.fromY = thrower.y;
    slot.toX = culprit.x;
    slot.toY = culprit.y;
    slot.startTick = this.tickCount;
    slot.durationTicks = 14;
    slot.throwerId = thrower.id;
    slot.targetId = culprit.id;
    culprit.pilloryTomatoesHit = (culprit.pilloryTomatoesHit || 0) + 1;
    culprit.hitFlash = 4;
    if (this.stats) this.stats.tomatoThrows = (this.stats.tomatoThrows || 0) + 1;
    if (culprit.pilloryTomatoesHit === 1 && Sim.DVR && Sim.DVR.recordVignette) {
      const ppv = Sim.DVR.recordVignette(this, {
        category: 'pillory_pelting',
        headline: `Stocks Pelting: ${culprit.name} in the Stocks`,
        x: culprit.x,
        y: culprit.y,
        originX: thrower.x,
        originY: thrower.y,
        actor: thrower,
        target: culprit,
        targetFlags: { inStocks: true },
        weaponUsed: 'rotten_tomato'
      });
      if (ppv && ppv.id > 0 && this.log) {
        this.log(`STOCKS PELTING! ${thrower.name} hurled a rotten tomato at ${culprit.name} in the stocks!`, 'drama', { pos: [culprit.x, culprit.y], npcId: culprit.id, vignetteId: ppv.id });
      }
    }
    const pilProp = this.getPlayerPropAt ? this.getPlayerPropAt(culprit.x, culprit.y) : null;
    if (pilProp) {
      pilProp.tomatoCount = (pilProp.tomatoCount || 0) + 1;
      pilProp.lastUsedTick = this.tickCount;
    }
    return true;
  },

  // v2.8.0a: Zoning Ordinance petty-violation enforcement (halt encroachment + 5-Mark fine + repeat Pillory/detention)
  handleZoningViolation(offender, zoneId, x, y, npcs = null, log = null) {
    if (!this.zoningOrdinanceActive || !offender || !offender.alive) return null;
    if (zoneId !== 1 && zoneId !== 3 && zoneId !== 4 && zoneId !== 5) return null;
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : this.log;
    const zoneName = zoneId === 1 ? 'Revelry Plaza' : (zoneId === 3 ? 'Craft District' : (zoneId === 5 ? 'Municipal Quarter' : 'Commons Preserve'));

    if (this.stats) this.stats.zoningViolations = (this.stats.zoningViolations || 0) + 1;
    offender._zoningOffenses = (offender._zoningOffenses || 0) + 1;
    if (offender.homeProject) offender.homeProject = null;

    const fine = 5;
    if (this.awardCivicMarks) this.awardCivicMarks(fine, 'fine', false, [x, y]);
    else this.civicMarks = (this.civicMarks || 0) + fine;
    const isRepeat = offender._zoningOffenses >= 2;
    if (isRepeat && this.initiateGaolArrest) {
      this.initiateGaolArrest(offender, 1, `zoning violation in ${zoneName}`, null, roster, emitLog, {
        shortDetention: true,
        pilloryTicks: 240,
        arrestSubtype: 'zoning_violation'
      });
      if (emitLog) {
        emitLog(`ZONING VIOLATION! Repeat encroacher ${offender.name} cited for building in ${zoneName} (+${fine} Marks fine) — Guards dispatched for Stocks!`, 'crime', { pos: [x, y], npcId: offender.id });
      }
    } else if (emitLog) {
      emitLog(`ZONING VIOLATION! Guards halted ${offender.name}'s encroachment in ${zoneName} and levied a ${fine}-Mark fine.`, 'crime', { pos: [x, y], npcId: offender.id });
    }
    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `Zoning violation: ${offender.name} encroached on ${zoneName} (offense #${offender._zoningOffenses})`, {
        subtype: 'zoning_violation', zoneId, zoneName, fine, repeat: isRepeat, pos: [x, y]
      }, this);
    }
    return { enforced: true, repeat: isRepeat, fine, zoneId, zoneName };
  },

  // --- v2.8.18: PLAYER-TRIGGERED DIVINE SMITE, TACTILE MAP INTERACTIONS & COOLDOWN TOWN DECREES ---

  getDivineSmiteCooldownTicks() {
    return Math.max(0, (this.smiteCooldownUntil || 0) - (this.tickCount || 0));
  },

  triggerDivineSmite(targetNpc, npcs = null, log = null) {
    if (!targetNpc || !targetNpc.alive || targetNpc.isOffMap) {
      return { ok: false, reason: 'invalid_target' };
    }
    const rem = this.getDivineSmiteCooldownTicks();
    if (rem > 0) {
      return { ok: false, reason: 'cooldown', remainingTicks: rem };
    }
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const now = this.tickCount || 0;
    const tx = targetNpc.x | 0;
    const ty = targetNpc.y | 0;
    const tId = targetNpc.id;
    const tName = targetNpc.name;
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : this.log;

    this.smiteCooldownUntil = now + 15 * TICKS_PER_DAY;
    if (this.smiteStrikes && this.smiteStrikes.length > 0) {
      const sh = (this._smiteStrikeHead | 0) % this.smiteStrikes.length;
      const slot = this.smiteStrikes[sh];
      this._smiteStrikeHead = (sh + 1) % this.smiteStrikes.length;
      slot.active = true;
      slot.x = tx;
      slot.y = ty;
      slot.startTick = now;
      slot.victimId = tId;
      slot.isDarkSmite = false;
    }
    if (this.scorchMarks && this.scorchMarks.length > 0) {
      const mh = (this._scorchMarkHead | 0) % this.scorchMarks.length;
      const mSlot = this.scorchMarks[mh];
      this._scorchMarkHead = (mh + 1) % this.scorchMarks.length;
      mSlot.active = true;
      mSlot.x = tx;
      mSlot.y = ty;
      mSlot.startTick = now;
      mSlot.endTick = now + 3 * TICKS_PER_DAY;
    }

    if (targetNpc.specialGuestId === 'tosark') {
      if (targetNpc.say) targetNpc.say('Is that all the sky has?!', 'danger', true);
      if (emitLog) emitLog(`SPARTAN RAGE! Divine lightning struck Tosark—and shattered harmlessly against him!`, 'drama', { pos: [tx, ty], npcId: tId });
      return { ok: true, immune: true, victimId: tId, x: tx, y: ty, cooldownUntil: this.smiteCooldownUntil };
    }

    let smVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const sv = Sim.DVR.recordVignette(this, {
        category: 'divine_smite',
        subtype: 'divine_smite',
        badgeText: 'DIVINE WRATH',
        headline: `Divine Smite: ${tName}`,
        x: tx,
        y: ty,
        actor: targetNpc,
        target: targetNpc,
        verdict: 'SMITTEN!',
        force: true
      });
      if (sv) smVigId = sv.id;
    }

    targetNpc.inPillory = false;
    targetNpc.die(
      `SMITTEN! A bolt from a clear sky struck down ${tName} where they stood.`,
      emitLog,
      this,
      'divine_smite',
      { vignetteId: smVigId }
    );

    const witnessBarks = [
      'The heavens had enough of them!',
      "I swear I'll pay my taxes!",
      'Was that... aimed?!',
      'Note to self: stay indoors.'
    ];
    const schadBarks = [
      "Couldn't have happened to a nicer menace.",
      'The heavens finally did our job.',
      'Well... problem solved.'
    ];

    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.id === tId) continue;
      const tr = o.getTrust ? o.getTrust(tId) : 0;
      const isRival = (tr < -0.15) || (o.vendettaTargetId === tId);
      const dist = Math.abs(o.x - tx) + Math.abs(o.y - ty);
      if (isRival) {
        o.prideTimer = Math.max(o.prideTimer || 0, 80);
        o.mood = 'Proud';
        if (o.adjustPsyche) o.adjustPsyche(6, 'personal');
        o.griefTimer = 0;
        if (o.addJournal) o.addJournal(this, `Secretly relieved when lightning struck down rival ${tName}.`);
        if (dist <= 14 && o.say) {
          o.say(schadBarks[((now + o.id) >>> 0) % schadBarks.length], 'thought', true);
        }
      } else if (dist <= 10 && !o.isImprisoned && !o.inPillory) {
        o.fleeTarget = { x: tx, y: ty, ticks: 22 };
        if (o.clearActivityLock) o.clearActivityLock();
        if (o.adjustPsyche) o.adjustPsyche(-10, 'witness');
        if (o.addJournal) o.addJournal(this, `Witnessed Divine Wrath strike down ${tName}!`);
        if (o.say) {
          o.say(witnessBarks[((now + o.id) >>> 0) % witnessBarks.length], 'alarm', true);
        }
      }
    }

    if (Sim.Logger) {
      Sim.Logger.record('CRIME', `DIVINE SMITE struck down ${tName} at (${tx},${ty}) [cd=${this.smiteCooldownUntil}]`, {
        subtype: 'divine_smite', victimId: tId, pos: [tx, ty], vignetteId: smVigId
      }, this);
    }
    return { ok: true, victimId: tId, x: tx, y: ty, vignetteId: smVigId, cooldownUntil: this.smiteCooldownUntil };
  },

  throwPlayerTomato(culprit, npcs = null, log = null) {
    if (!culprit || !culprit.alive || !culprit.inPillory) return { ok: false, reason: 'not_in_stocks' };
    if (!this.tomatoThrows || this.tomatoThrows.length === 0) return { ok: false, reason: 'no_pool' };
    const slot = this.tomatoThrows[this._tomatoThrowHead];
    this._tomatoThrowHead = (this._tomatoThrowHead + 1) % this.tomatoThrows.length;
    const fx = Math.max(0, Math.min(this.w - 1, culprit.x + (((this.tickCount + culprit.pilloryTomatoesHit) & 1) ? -2 : 2)));
    const fy = Math.max(0, Math.min(this.h - 1, culprit.y + 2));
    slot.active = true;
    slot.fromX = fx;
    slot.fromY = fy;
    slot.toX = culprit.x;
    slot.toY = culprit.y;
    slot.startTick = this.tickCount || 0;
    slot.durationTicks = 12;
    slot.throwerId = -1;
    slot.targetId = culprit.id;
    culprit.pilloryTomatoesHit = (culprit.pilloryTomatoesHit || 0) + 1;
    culprit.hitFlash = 4;
    culprit.anxiousTimer = Math.max(culprit.anxiousTimer || 0, 40);
    culprit.mood = 'Anxious';
    if (culprit.adjustPsyche) culprit.adjustPsyche(-1, 'personal');
    const barks = ['Hey! Who threw that?!', 'Watch the face!', 'Not another tomato!', 'Where did THAT come from?!'];
    if (culprit.say) culprit.say(barks[culprit.pilloryTomatoesHit % barks.length], 'alarm', true);
    if (this.stats) this.stats.tomatoThrows = (this.stats.tomatoThrows || 0) + 1;
    const pilProp = this.getPlayerPropAt ? this.getPlayerPropAt(culprit.x, culprit.y) : null;
    if (pilProp) {
      pilProp.tomatoCount = (pilProp.tomatoCount || 0) + 1;
      pilProp.lastUsedTick = this.tickCount || 0;
    }
    return { ok: true, targetId: culprit.id, hits: culprit.pilloryTomatoesHit };
  },

  tossShinyCoin(tx, ty, npcs = null, log = null) {
    if (!this.inBounds(tx, ty)) return { ok: false, reason: 'out_of_bounds' };
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[ty][tx];
    if (!tile || tile.onFire || !tile.type || !tile.type.walkable || tile.type === T.WATER || Sim.isWallTile(tile.type)) {
      return { ok: false, reason: 'blocked' };
    }
    const now = this.tickCount || 0;
    const rem = Math.max(0, (this.coinTossCooldownUntil || 0) - now);
    if (rem > 0) return { ok: false, reason: 'cooldown', remainingTicks: rem };
    if (!this.droppedCoins || this.droppedCoins.length === 0) return { ok: false, reason: 'no_pool' };

    let slot = null;
    let oldest = this.droppedCoins[0];
    for (let i = 0; i < this.droppedCoins.length; i++) {
      const c = this.droppedCoins[i];
      if (!c.active) { slot = c; break; }
      if (c.startTick < oldest.startTick) oldest = c;
    }
    if (!slot) {
      slot = oldest;
    } else {
      this._activeDroppedCoinCount = (this._activeDroppedCoinCount || 0) + 1;
    }
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    slot.active = true;
    slot.id = this._nextDroppedCoinId++;
    slot.x = tx | 0;
    slot.y = ty | 0;
    slot.startTick = now;
    slot.expireTick = now + 420;
    slot.claimedById = 0;
    this.coinTossCooldownUntil = now + TICKS_PER_DAY;
    return { ok: true, coin: slot, x: slot.x, y: slot.y, cooldownUntil: this.coinTossCooldownUntil };
  },

  stokeFireAt(tx, ty, npcs = null, log = null) {
    if (!this.inBounds(tx, ty)) return { ok: false, reason: 'out_of_bounds' };
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[ty][tx];
    if (!tile || tile.onFire || (tile.type !== T.HEARTH && tile.type !== T.CAMPFIRE)) {
      return { ok: false, reason: 'not_fire' };
    }
    if ((tile.fuel || 0) <= 0 && (tile.temp || 0) < 30) {
      return { ok: false, reason: 'unlit' };
    }
    tile.fuel = Math.min((tile.type.fuel || 180) + 60, (tile.fuel || 0) + 18);
    tile.temp = Math.min(420, Math.max(tile.temp || 0, 180) + 35);
    const roster = npcs || this._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      if (Math.abs(o.x - tx) + Math.abs(o.y - ty) <= 3) {
        o.warmth = Math.min(100, (o.warmth || 50) + 6);
      }
    }
    return { ok: true, x: tx, y: ty, temp: tile.temp, fuel: tile.fuel };
  },

  shakeBerryBushAt(tx, ty, npcs = null, log = null) {
    if (!this.inBounds(tx, ty)) return { ok: false, reason: 'out_of_bounds' };
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[ty][tx];
    if (!tile || tile.onFire || tile.type !== T.BERRY_BUSH) {
      return { ok: false, reason: 'not_bush' };
    }
    if (!this.bushShakeCooldowns) this.bushShakeCooldowns = Object.create(null);
    const key = `${tx},${ty}`;
    const now = this.tickCount || 0;
    const until = this.bushShakeCooldowns[key] || 0;
    if (now < until) {
      return { ok: false, reason: 'cooldown', remainingTicks: until - now };
    }
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    this.bushShakeCooldowns[key] = now + 2 * TICKS_PER_DAY;
    const yieldCount = 1 + (((tx * 13 + ty * 7 + now) >>> 0) & 1);

    let delivered = false;
    const roster = npcs || this._npcsRef || [];
    let bestNpc = null;
    let bestD = 7;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isImprisoned || o.inPillory) continue;
      const d = Math.abs(o.x - tx) + Math.abs(o.y - ty);
      if (d < bestD && o.freeCarrySpace && o.freeCarrySpace() > 0) {
        bestD = d;
        bestNpc = o;
      }
    }
    if (bestNpc && bestNpc.inventory) {
      const add = Math.min(yieldCount, bestNpc.freeCarrySpace());
      bestNpc.inventory.berries = (bestNpc.inventory.berries || 0) + add;
      if (bestNpc.say) bestNpc.say('Free berries? Nice!', 'thought', true);
      delivered = true;
    } else if (this._storageTiles && this._storageTiles.length > 0) {
      let bestStore = null;
      let bestSD = 13;
      for (let i = 0; i < this._storageTiles.length; i++) {
        const ref = this._storageTiles[i];
        if (!ref || !this.inBounds(ref.x, ref.y)) continue;
        const st = this.grid[ref.y][ref.x];
        if (!st || !st.storage || st.onFire) continue;
        const d = Math.abs(ref.x - tx) + Math.abs(ref.y - ty);
        const cap = (st.type && st.type.cap) || 30;
        const used = this.getStorageUsed ? this.getStorageUsed(st.storage) : (st.storage.berries || 0);
        if (d < bestSD && used < cap) {
          bestSD = d;
          bestStore = st;
        }
      }
      if (bestStore) {
        bestStore.storage.berries = (bestStore.storage.berries || 0) + yieldCount;
        delivered = true;
      }
    }
    if (!delivered) {
      tile.berries = Math.min(10, (tile.berries || 0) + yieldCount);
    }
    return { ok: true, x: tx, y: ty, berries: yieldCount, delivered, cooldownUntil: this.bushShakeCooldowns[key] };
  },

  enactTavernRoundDecree(npcs = null, log = null) {
    const hasTavern = Boolean(this.tavern && this.tavernEstateId > 0);
    if (!hasTavern) {
      return { ok: false, reason: 'no_tavern' };
    }
    if (!this.playerDecrees) this.playerDecrees = { tavernRoundCooldownUntil: 0, tavernRoundUntil: 0, plazaBellCooldownUntil: 0, plazaBellUntil: 0, plazaBellX: -1, plazaBellY: -1, patrolSurgeCooldownUntil: 0, patrolSurgeUntil: 0, patrolSurgeX: -1, patrolSurgeY: -1, patrolSurgeRadius: 10 };
    const d = this.playerDecrees;
    const now = this.tickCount || 0;
    if (now < (d.tavernRoundCooldownUntil || 0)) {
      return { ok: false, reason: 'cooldown', remainingTicks: d.tavernRoundCooldownUntil - now };
    }
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    d.tavernRoundUntil = now + 320;
    d.tavernRoundCooldownUntil = now + 4 * TICKS_PER_DAY;
    this.tavernAle = Math.max(this.tavernAle || 0, 6);
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (this.stats) this.stats.tavernRoundsBought = (this.stats.tavernRoundsBought || 0) + 1;
    if (emitLog) {
      emitLog('TOWN DECREE! A free round was bought at the Tavern—townsfolk are pouring in for a drink!', 'drama');
    }
    if (this.evaluateCivicPetition) this.evaluateCivicPetition(npcs || this._npcsRef, emitLog);
    return { ok: true, untilTick: d.tavernRoundUntil, cooldownUntil: d.tavernRoundCooldownUntil, hasTavern };
  },

  enactPlazaBellDecree(npcs = null, log = null) {
    if (!this.playerDecrees) this.playerDecrees = { tavernRoundCooldownUntil: 0, tavernRoundUntil: 0, plazaBellCooldownUntil: 0, plazaBellUntil: 0, plazaBellX: -1, plazaBellY: -1, patrolSurgeCooldownUntil: 0, patrolSurgeUntil: 0, patrolSurgeX: -1, patrolSurgeY: -1, patrolSurgeRadius: 10 };
    const d = this.playerDecrees;
    const now = this.tickCount || 0;
    if (now < (d.plazaBellCooldownUntil || 0)) {
      return { ok: false, reason: 'cooldown', remainingTicks: d.plazaBellCooldownUntil - now };
    }
    let ax = -1, ay = -1;
    if (this.marketDay && this.marketDay.active && this.marketDay.phase === 'open' && this.inBounds(this.marketDay.stallX, this.marketDay.stallY)) {
      ax = this.marketDay.stallX; ay = this.marketDay.stallY;
    } else if (this._zonedTileCount > 0 && this.zoneGrid) {
      let sx = 0, sy = 0, sc = 0;
      for (let y = 0; y < this.h; y++) {
        const off = y * this.w;
        for (let x = 0; x < this.w; x++) {
          if (this.zoneGrid[off + x] === 1) { sx += x; sy += y; sc++; }
        }
      }
      if (sc > 0) { ax = Math.round(sx / sc); ay = Math.round(sy / sc); }
    }
    if (!this.inBounds(ax, ay)) {
      if (this.mootHall && this.inBounds(this.mootHall.doorX, this.mootHall.doorY + 1)) {
        ax = this.mootHall.doorX; ay = this.mootHall.doorY + 1;
      } else if (this.tavern && this.inBounds(this.tavern.doorX, this.tavern.doorY + 1)) {
        ax = this.tavern.doorX; ay = this.tavern.doorY + 1;
      } else {
        const vc = (this.getVillageCenter && this.getVillageCenter()) || { x: Math.floor(this.w / 2), y: Math.floor(this.h / 2) };
        ax = vc.x; ay = vc.y;
      }
    }
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    d.plazaBellUntil = now + 260;
    d.plazaBellX = ax | 0;
    d.plazaBellY = ay | 0;
    d.plazaBellCooldownUntil = now + 4 * TICKS_PER_DAY;
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (this.stats) this.stats.plazaBellsRung = (this.stats.plazaBellsRung || 0) + 1;
    if (emitLog) {
      emitLog('TOWN DECREE! The Plaza Bell rang out—villagers are gathering in the square.', 'drama', { pos: [d.plazaBellX, d.plazaBellY] });
    }
    if (this.evaluateCivicPetition) this.evaluateCivicPetition(npcs || this._npcsRef, emitLog);
    return { ok: true, x: d.plazaBellX, y: d.plazaBellY, untilTick: d.plazaBellUntil, cooldownUntil: d.plazaBellCooldownUntil };
  },

  enactPatrolSurgeDecree(tx, ty, npcs = null, log = null) {
    if (!this.inBounds(tx, ty)) return { ok: false, reason: 'out_of_bounds' };
    if (!this.playerDecrees) this.playerDecrees = { tavernRoundCooldownUntil: 0, tavernRoundUntil: 0, plazaBellCooldownUntil: 0, plazaBellUntil: 0, plazaBellX: -1, plazaBellY: -1, patrolSurgeCooldownUntil: 0, patrolSurgeUntil: 0, patrolSurgeX: -1, patrolSurgeY: -1, patrolSurgeRadius: 10 };
    const d = this.playerDecrees;
    const now = this.tickCount || 0;
    if (now < (d.patrolSurgeCooldownUntil || 0)) {
      return { ok: false, reason: 'cooldown', remainingTicks: d.patrolSurgeCooldownUntil - now };
    }
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    d.patrolSurgeUntil = now + 2 * TICKS_PER_DAY;
    d.patrolSurgeX = tx | 0;
    d.patrolSurgeY = ty | 0;
    d.patrolSurgeRadius = 10;
    d.patrolSurgeCooldownUntil = now + 4 * TICKS_PER_DAY;
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      emitLog(`TOWN DECREE! Guard Patrol Surge ordered around (${d.patrolSurgeX}, ${d.patrolSurgeY}) for 2 days.`, 'drama', { pos: [d.patrolSurgeX, d.patrolSurgeY] });
    }
    return { ok: true, x: d.patrolSurgeX, y: d.patrolSurgeY, untilTick: d.patrolSurgeUntil, cooldownUntil: d.patrolSurgeCooldownUntil };
  }
  });
})();
