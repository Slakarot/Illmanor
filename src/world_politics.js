window.Sim = window.Sim || {};
// Sim.World prototype module: Council, Elections, Charter Votes, Decrees, Pardons, Feuds & Emergent Clans
(() => {
  Object.assign(Sim.World.prototype, {
  createCouncilState() {
    return {
      formed: false,
      reeveId: 0,
      wardenId: 0,
      stewardId: 0,
      regime: 'Unseated',
      decree: 'No Council seated yet',
      lastElectionDay: 0,
      nextElectionDay: 0,
      termNumber: 0,
      electionsHeld: 0,
      pardonsIssued: 0,
      tithesSkimmed: 0,
      overthrows: 0,
      lastPardonDay: -10,
      lastTitheDay: -10,
      lobbyBias: {
        cemetery: 0,
        clemency: 0,
        relief: 0,
        tavern: 0,
        demolition: Object.create(null),
        inmatePardonBias: Object.create(null),
        caseSeverityBias: Object.create(null)
      }
    };
  },

  getOfficialCorruption(off) {
    const r = { venal: false, spineless: false, selfDealing: false, compromised: false, label: '' };
    if (!off || !off.hasTrait) return r;
    r.venal = off.hasTrait('covetous') || off.hasTrait('glutton') || off.hasTrait('hoarder');
    r.spineless = off.hasTrait('coward');
    const darkSelfish = off.hasTrait('bloodthirsty') || off.hasTrait('covetous') || off.hasTrait('glutton') ||
      off.hasTrait('pyromaniac') || off.hasTrait('cold_blooded') || off.hasTrait('homewrecker') ||
      off.hasTrait('vengeful') || off.hasTrait('hoarder');
    r.selfDealing = off.hasTrait('homewrecker') || off.hasTrait('bloodthirsty') ||
      (off.hasTrait('silver_tongued') && darkSelfish);
    r.compromised = r.venal || r.spineless || r.selfDealing;
    r.label = r.venal ? 'Venal' : (r.selfDealing ? 'Self-Dealing' : (r.spineless ? 'Spineless' : 'Principled'));
    return r;
  },

  isOfficialCompromised(off) {
    return this.getOfficialCorruption(off).compromised;
  },

  getEmergencyReliefCut() {
    if (!this.council || !this.council.formed) return 28;
    if (this.council.regime === 'Merciful Order') return 38;
    const relief = (this.council.lobbyBias && this.council.lobbyBias.relief) || 0;
    return relief >= 2.0 ? 34 : 28;
  },

  pruneCouncilDockets(npcs = null) {
    if (!this.council || !this.council.lobbyBias) return;
    const roster = npcs || this._npcsRef;
    const pb = this.council.lobbyBias.inmatePardonBias;
    if (!pb || !roster) return;
    for (const idStr in pb) {
      const n = roster[Number(idStr) - 1];
      if (!n || !n.alive || !n.isImprisoned) delete pb[idStr];
    }
  },

  isCemeteryReferendumOpen() {
    if (this.cemetery) return false;
    if (this.day < (this.cemeteryReferendumTabledUntilDay || 0)) return false;
    const hasCairnIssue = (this.countFrictionCairns && this.countFrictionCairns() >= 1) ||
      (this._activeCairns && this._activeCairns.length >= 2) ||
      (this.cairnBlockedAnnexCount || 0) > 0;
    if (hasCairnIssue && !(this._cemeteryIssueFirstDay > 0)) {
      this._cemeteryIssueFirstDay = this.day;
    }
    return Boolean(hasCairnIssue);
  },

  // Modular civic approval hook (self-contained so v1.2.1 elected Council/Steward votes can plug directly into options!)
  evaluateCemeteryProposal(npcs = null, log = null, options = null) {
    if (this.cemetery) {
      return { eligible: false, alreadyConsecrated: true, approved: true, cemetery: this.cemetery };
    }
    const roster = npcs || this._npcsRef || [];
    const frictionCairns = this.countFrictionCairns();
    const blockedAnnexes = this.cairnBlockedAnnexCount || 0;
    const forceEligible = Boolean(options && options.forceEligible);
    if (!forceEligible && this.day < (this.cemeteryReferendumTabledUntilDay || 0)) {
      return {
        eligible: false,
        approved: false,
        tabledUntilDay: this.cemeteryReferendumTabledUntilDay,
        frictionCairns,
        blockedAnnexes
      };
    }

    const openPastDay8 = this.day >= 8 && this.isCemeteryReferendumOpen();
    const eligible = forceEligible ||
      openPastDay8 ||
      frictionCairns >= 3 ||
      (frictionCairns + blockedAnnexes) >= 3 ||
      (blockedAnnexes >= 1 && this._activeCairns && this._activeCairns.length >= 3);

    if (!eligible) {
      return {
        eligible: false,
        approved: false,
        frictionCairns,
        blockedAnnexes,
        forScore: 0,
        againstScore: 0,
        supporters: 0,
        opponents: 0
      };
    }

    if (!(options && (options.dryRun || options.immediate))) {
      if (this.hasCompletedMootHall && !this.hasCompletedMootHall() && this.day < 10) {
        return { eligible: false, deferredForMootHall: true };
      }
      const opened = this.openVoteSession({
        kind: 'charter',
        charterType: 'cemetery',
        title: 'Cemetery Charter',
        frictionCairns,
        blockedAnnexes
      }, roster, log);
      if (opened) {
        return { eligible: true, pendingSession: true, sessionId: opened.id, urnPos: opened.urnPos };
      }
      return { eligible: false, pendingSession: Boolean(this.activeVoteSession) };
    }

    const voterFilter = (options && typeof options.voterFilter === 'function') ? options.voterFilter : null;
    const voteWeightFn = (options && typeof options.voteWeightFn === 'function') ? options.voteWeightFn : null;

    let forScore = 0;
    let againstScore = 0;
    let supporters = 0;
    let opponents = 0;
    let voters = 0;

    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isCondemned || o.getStage() === 'Child') continue;
      if (voterFilter && !voterFilter(o, this)) continue;
      voters++;

      let wFor = 0;
      let wAgainst = 0;

      // Callings & civic-order advocates FOR hallowed burial
      if (o.calling === 'Hearth Priest') wFor += 2.4;
      else if (o.calling === 'Mason' || o.calling === 'Healer') wFor += 1.5;

      if (o.hasTrait) {
        if (o.hasTrait('zealot')) wFor += 1.8;
        if (o.hasTrait('caretaker')) wFor += 1.3;
        if (o.hasTrait('master_mason')) wFor += 1.3;
        if (o.hasTrait('peacemaker')) wFor += 1.1;

        // Rattled / superstitious citizens push FOR relocating graves off the streets
        const isRattled = (o._rattledByGravesUntil || 0) > this.tickCount;
        if (isRattled) {
          wFor += 1.35;
        } else if (o.hasTrait('paranoid') || o.hasTrait('doomsayer') || o.hasTrait('coward')) {
          wFor += 0.95;
        }

        // Pragmatic, stoic, slothful & private homesteaders weigh AGAINST communal cemetery labor/land
        if (o.hasTrait('stoic')) wAgainst += 1.85;
        if (o.hasTrait('cold_blooded')) wAgainst += 1.85;
        if (o.hasTrait('slothful')) wAgainst += 1.65;
        if (o.hasTrait('recluse')) wAgainst += 1.80;
      }

      // v1.2.1: Seated Council Steward (3.2x), Reeve (2.4x), and Warden (1.35x) carry major civic weight on Cemetery consecration!
      if (this.council && this.council.formed) {
        if (o.id === this.council.stewardId) {
          wFor *= 3.2;
          wAgainst *= 3.2;
        } else if (o.id === this.council.reeveId) {
          wFor *= 2.4;
          wAgainst *= 2.4;
        } else if (o.id === this.council.wardenId) {
          wFor *= 1.35;
          wAgainst *= 1.35;
        }
      }

      if (voteWeightFn) {
        const adj = voteWeightFn(o, { wFor, wAgainst }, this);
        if (adj && typeof adj === 'object') {
          if (typeof adj.wFor === 'number') wFor = adj.wFor;
          if (typeof adj.wAgainst === 'number') wAgainst = adj.wAgainst;
        }
      }

      forScore += wFor;
      againstScore += wAgainst;
      if (wFor > wAgainst + 0.15) supporters++;
      else if (wAgainst > wFor + 0.15) opponents++;
    }

    // v1.2.1: Add accumulated Citizen Lobbying & Ration-Bribe sway on Cemetery Consecration!
    let lobbyOffset = 0;
    if (this.council && this.council.formed && this.council.lobbyBias) {
      lobbyOffset = this.council.lobbyBias.cemetery || 0;
      if (lobbyOffset > 0) forScore += lobbyOffset;
      else if (lobbyOffset < 0) againstScore += Math.abs(lobbyOffset);
    }

    const approved = voters > 0 && forScore > againstScore;
    const result = {
      day: this.day,
      eligible: true,
      approved,
      voters,
      forScore: +forScore.toFixed(2),
      againstScore: +againstScore.toFixed(2),
      lobbyBias: +lobbyOffset.toFixed(2),
      supporters,
      opponents,
      frictionCairns,
      blockedAnnexes
    };
    this.lastCemeteryVote = result;

    if (this.council && this.council.formed && !(options && options.dryRun) && Sim.Logger) {
      const stew = this.getCouncilOfficial('steward', roster);
      const rve = this.getCouncilOfficial('reeve', roster);
      Sim.Logger.record('COUNCIL', `Council Cemetery vote ${approved ? 'APPROVED' : 'REJECTED'} [for=${result.forScore} vs against=${result.againstScore}, lobby=${result.lobbyBias}]`, {
        subtype: 'cemetery_decree',
        approved,
        steward: stew ? stew.name : null,
        reeve: rve ? rve.name : null,
        forScore: result.forScore,
        againstScore: result.againstScore,
        lobbyBias: result.lobbyBias,
        frictionCairns,
        blockedAnnexes
      }, this);
    }

    if (!(options && options.dryRun)) {
      if (approved) {
        this._cemeteryIssueFirstDay = 0;
        if (this.council && this.council.lobbyBias) this.council.lobbyBias.cemetery = 0;
        this.consecrateCivicCemetery(roster, log || this.log, result);
      } else {
        this.cemeteryReferendumTabledUntilDay = this.day + 15;
        this._cemeteryIssueFirstDay = 0;
        this.cairnBlockedAnnexCount = 0;
        if (this.council && this.council.lobbyBias) this.council.lobbyBias.cemetery = 0;
        result.tabledUntilDay = this.cemeteryReferendumTabledUntilDay;
        const emitLog = log || this.log;
        if (emitLog) {
          emitLog('COUNCIL REFERENDUM: Homestead Graves prevailed — Cemetery consecration tabled for 15 days.', 'drama');
        }
      }
    }
    return result;
  },

  isTavernCharterLobbyOpen(npcs = null) {
    if (this.tavern || this.tavernEstateId > 0 || this.tavernProject || this.tavernCharterPassed) return false;
    if (!(this.council && this.council.formed)) return false;
    if (this.day < (this.tavernCharterCooldownUntilDay || 0)) return false;
    const roster = npcs || this._npcsRef || [];
    let livingAdults = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isCondemned || o.isImprisoned) continue;
      if (o.getStage && o.getStage() !== 'Child') livingAdults++;
    }
    if (livingAdults < 12) return false;
    const foodInfo = this.getTotalVillageEdibleFood ? this.getTotalVillageEdibleFood() : { total: 0 };
    return (foodInfo.total || 0) >= 90;
  },

  evaluateDemolitionCharterProposal(estateId, npcs = null, log = null, opts = null) {
    if (this.activeVoteSession && !this.activeVoteSession.tallied) return null;
    const est = this.getEstateById ? this.getEstateById(estateId) : null;
    if (!est || !est.encroachedResource || est.condemnedForDemolition) return null;
    const roster = npcs || this._npcsRef || [];
    const emitLog = log || this.log;
    const sess = this.openVoteSession({
      kind: 'charter',
      charterType: 'demolition',
      targetEstateId: est.id,
      title: `Demolition Charter: ${this.getEstateDisplayName ? this.getEstateDisplayName(est.id, roster) : `Estate #${est.id}`}`,
      durationTicks: 150
    }, roster, emitLog);
    if (sess && opts && opts.immediate) {
      return this.resolveActiveVoteSession(roster, emitLog);
    }
    return sess;
  },

  evaluateZoningOrdinanceProposal(npcs = null, log = null, options = null) {
    const forceEligible = Boolean(options && options.forceEligible);
    const isRepeal = (options && options.isRepeal !== undefined)
      ? Boolean(options.isRepeal)
      : Boolean(this.zoningOrdinanceActive && !forceEligible && (this.stats && this.stats.zoningViolations >= 2));

    if (!forceEligible) {
      if ((this._zonedTileCount || 0) < 12) return { eligible: false, reason: 'insufficient_zones' };
      if (!(this.council && this.council.formed)) return { eligible: false, reason: 'no_council' };
      if (this.day < (this.zoningOrdinanceCooldownUntilDay || 0)) {
        return { eligible: false, cooldownUntilDay: this.zoningOrdinanceCooldownUntilDay };
      }
      if (this.activeVoteSession && !this.activeVoteSession.tallied) {
        return { eligible: false, pendingSession: true };
      }
    }
    if (this.zoningOrdinanceActive && !isRepeal) {
      return { eligible: false, alreadyActive: true };
    }
    if (!this.zoningOrdinanceActive && isRepeal) {
      return { eligible: false, alreadyRepealed: true };
    }
    if (!forceEligible && !(options && options.immediate) &&
        this.hasCompletedMootHall && !this.hasCompletedMootHall() && this.day < 10) {
      return { eligible: false, deferredForMootHall: true };
    }

    const roster = npcs || this._npcsRef || [];
    const emitLog = log || this.log;
    const sess = this.openVoteSession({
      kind: 'charter',
      charterType: 'zoning',
      isRepeal,
      title: isRepeal ? 'Repeal Zoning Ordinance' : 'Zoning Ordinance Charter',
      durationTicks: 150
    }, roster, emitLog);
    if (!sess) return { eligible: false, pendingSession: Boolean(this.activeVoteSession) };
    if (options && options.immediate) {
      const res = this.resolveActiveVoteSession(roster, emitLog);
      return Object.assign({ eligible: true, isRepeal }, res || {}, this.lastZoningVote || {});
    }
    return { eligible: true, pendingSession: true, sessionId: sess.id, isRepeal, urnPos: sess.urnPos };
  },

  evaluateTavernCharterProposal(npcs = null, log = null, options = null) {
    if (this.tavern || this.tavernEstateId > 0 || this.tavernProject || this.tavernCharterPassed) {
      return { eligible: false, alreadyBuiltOrPassed: true, approved: true };
    }
    const roster = npcs || this._npcsRef || [];
    const forceEligible = Boolean(options && options.forceEligible);
    if (!forceEligible && this.day < (this.tavernCharterCooldownUntilDay || 0)) {
      return { eligible: false, approved: false, cooldownUntilDay: this.tavernCharterCooldownUntilDay };
    }
    if (!forceEligible && !(this.council && this.council.formed)) {
      return { eligible: false, approved: false, reason: 'no_council' };
    }

    let livingAdults = 0;
    let livingPop = 0;
    let sumPsyche = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      livingPop++;
      if (!o.isExiled && !o.isCondemned && !o.isImprisoned && o.getStage() !== 'Child') {
        livingAdults++;
        sumPsyche += (typeof o.psyche === 'number' ? o.psyche : 72);
      }
    }
    const foodInfo = this.getTotalVillageEdibleFood();
    if (!forceEligible && (livingAdults < 12 || foodInfo.total < 110)) {
      return {
        eligible: false,
        approved: false,
        livingAdults,
        foodTotal: foodInfo.total
      };
    }

    if (!(options && (options.dryRun || options.immediate))) {
      if (this.hasCompletedMootHall && !this.hasCompletedMootHall() && this.day < 10) {
        return { eligible: false, deferredForMootHall: true };
      }
      const opened = this.openVoteSession({
        kind: 'charter',
        charterType: 'tavern',
        title: 'Tavern Charter'
      }, roster, log);
      if (opened) {
        return { eligible: true, pendingSession: true, sessionId: opened.id, urnPos: opened.urnPos };
      }
      return { eligible: false, pendingSession: Boolean(this.activeVoteSession) };
    }

    const avgPsyche = livingAdults > 0 ? (sumPsyche / livingAdults) : 72;
    const foodPerCapita = foodInfo.total / Math.max(1, livingPop);
    const rottedCount = (this.stats && this.stats.lifetimeRotted) ? this.stats.lifetimeRotted : 0;

    let yesScore = 0;
    let noScore = 0;
    let supporters = 0;
    let opponents = 0;

    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isCondemned || o.getStage() === 'Child') continue;

      let wYes = 0.25 + ((o.dna && o.dna.sociability) || 0.5) * 0.75;
      let wNo = 0.20 + ((o.dna && o.dna.caution) || 0.5) * 0.65;

      if (o.calling === 'Provisioner') wYes += 1.5;
      else if (o.calling === 'Drifter') wYes += 1.7;

      if (o.hasTrait) {
        if (o.hasTrait('glutton')) wYes += 2.6;
        if (o.hasTrait('brawler')) wYes += 2.2;
        if (o.hasTrait('gossip')) wYes += 2.2;
        if (o.hasTrait('peacemaker')) wYes += 1.9;
        if (o.hasTrait('silver_tongued')) wYes += 1.1;

        if (o.hasTrait('ascetic')) wNo += 2.8;
        if (o.hasTrait('zealot')) wNo += 2.5;
        if (o.hasTrait('hoarder')) wNo += 2.4;
        if (o.hasTrait('recluse')) wNo += 2.3;
        if (o.hasTrait('stoic')) wNo += 2.0;
        if (o.hasTrait('workaholic')) wNo += 0.9;
      }

      if (avgPsyche < 55) {
        wYes += Math.min(2.0, (55 - avgPsyche) * 0.04);
      }
      if (rottedCount >= 12) {
        wYes += 0.85;
      }
      if (foodPerCapita < 6.0) {
        wNo += Math.min(3.0, (6.0 - foodPerCapita) * 0.75);
      }

      if (this.council && this.council.formed) {
        if (o.id === this.council.reeveId) {
          wYes *= 2.5;
          wNo *= 2.5;
        } else if (o.id === this.council.stewardId) {
          wYes *= 2.0;
          wNo *= 2.0;
        } else if (o.id === this.council.wardenId) {
          wYes *= 1.35;
          wNo *= 1.35;
        }
      }

      yesScore += wYes;
      noScore += wNo;
      if (wYes > wNo + 0.15) supporters++;
      else if (wNo > wYes + 0.15) opponents++;
    }

    const lobbyOffset = (this.council && this.council.formed && this.council.lobbyBias)
      ? (this.council.lobbyBias.tavern || 0)
      : 0;
    if (lobbyOffset > 0) yesScore += lobbyOffset;
    else if (lobbyOffset < 0) noScore += Math.abs(lobbyOffset);

    const approved = livingAdults > 0 && yesScore > noScore;
    const result = {
      day: this.day,
      eligible: true,
      approved,
      livingAdults,
      foodTotal: foodInfo.total,
      avgPsyche: +avgPsyche.toFixed(1),
      foodPerCapita: +foodPerCapita.toFixed(2),
      yesScore: +yesScore.toFixed(2),
      noScore: +noScore.toFixed(2),
      lobbyBias: +lobbyOffset.toFixed(2),
      supporters,
      opponents
    };
    this.lastTavernVote = result;

    if (!(options && options.dryRun)) {
      if (this.council && this.council.lobbyBias) this.council.lobbyBias.tavern = 0;
      const reeve = this.getCouncilOfficial('reeve', roster);
      const emitLog = log || this.log;
      if (approved) {
        this.tavernCharterPassed = true;
        this.stats.tavernVotesPassed = (this.stats.tavernVotesPassed || 0) + 1;
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `Council passed Tavern Charter (${result.yesScore} YES vs ${result.noScore} NO, lobby=${result.lobbyBias}) — villagers cleared to build Civic Mead Hall!`, {
            subtype: 'tavern_charter_passed',
            reeve: reeve ? reeve.name : null,
            yesScore: result.yesScore,
            noScore: result.noScore,
            lobbyBias: result.lobbyBias,
            supporters,
            opponents,
            avgPsyche: result.avgPsyche,
            foodTotal: foodInfo.total
          }, this);
        }
        if (emitLog) {
          emitLog(`TAVERN CHARTER PASSED! ${reeve ? `Mayor ${reeve.name} and the Council` : 'The Village Council'} approved building a Grand Mead Hall (${result.yesScore} vs ${result.noScore})!`, 'drama');
        }
      } else {
        this.tavernCharterCooldownUntilDay = this.day + 10;
        this.stats.tavernVotesRejected = (this.stats.tavernVotesRejected || 0) + 1;
        result.cooldownUntilDay = this.tavernCharterCooldownUntilDay;
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `Council rejected Tavern Charter (${result.yesScore} YES vs ${result.noScore} NO, lobby=${result.lobbyBias}) — 10-day cooldown until Day ${this.tavernCharterCooldownUntilDay}`, {
            subtype: 'tavern_charter_rejected',
            reeve: reeve ? reeve.name : null,
            yesScore: result.yesScore,
            noScore: result.noScore,
            lobbyBias: result.lobbyBias,
            supporters,
            opponents,
            avgPsyche: result.avgPsyche,
            foodTotal: foodInfo.total,
            cooldownUntilDay: this.tavernCharterCooldownUntilDay
          }, this);
        }
        if (emitLog) {
          emitLog(`TAVERN CHARTER REJECTED: Council voted down the Mead Hall (${result.yesScore} vs ${result.noScore}) — re-proposal cooled for 10 days.`, 'drama');
        }
      }
    }
    return result;
  },

  isCouncilOfficialEligible(npc) {
    if (!npc || !npc.alive || npc.isOffMap || npc.isExiled ||
        npc.isCondemned || npc.isImprisoned || npc.inPillory || npc.pendingPillory) {
      return false;
    }
    if ((this.day || 1) < (npc.civicDisqualifiedUntilDay || 0)) return false;
    if (npc.convictedCriminal || (npc.priorMurderConvictions || 0) > 0) return false;
    if ((npc.detainedById || 0) > 0 || (npc.remandCaseId || 0) > 0 || (npc._pendingJailDays || 0) > 0) return false;
    if ((npc.arrestWantedUntil || 0) > (this.tickCount || 0)) return false;
    if ((npc.jailSentenceUntil || 0) > (this.tickCount || 0)) return false;
    if (npc.societyId > 0 && npc.societyExposed && npc.societyRank === 'leader') return false;
    if (npc.getStage && npc.getStage() === 'Child') return false;
    if (this.activeCases && this.activeCases.length > 0) {
      for (let i = 0; i < this.activeCases.length; i++) {
        const c = this.activeCases[i];
        if (!c || c.closed) continue;
        if (c.guiltyId === npc.id) return false;
        if ((c.crimeType === 'racketeering' || c.crimeType === 'dark_cult') && c.killerId === npc.id) return false;
      }
    }
    return true;
  },

  getCouncilTitle(npcId) {
    if (!npcId || !this.council || !this.council.formed) return '';
    if (this.council.reeveId === npcId) return 'Reeve';
    if (this.council.wardenId === npcId) return 'Warden';
    if (this.council.stewardId === npcId) return 'Steward';
    return '';
  },

  getCouncilOfficial(seat, npcs = null) {
    if (!this.council || !this.council.formed) return null;
    const roster = npcs || this._npcsRef;
    if (!roster) return null;
    const id = seat === 'reeve'
      ? this.council.reeveId
      : (seat === 'warden' ? this.council.wardenId : this.council.stewardId);
    if (!id || id <= 0) return null;
    const npc = roster[id - 1];
    return this.isCouncilOfficialEligible(npc) ? npc : null;
  },

  deriveReeveRegime(reeve, highFear = false) {
    if (!reeve || !reeve.hasTrait) {
      return { regime: 'Unseated', decree: 'No Council seated yet' };
    }
    if (reeve.hasTrait('bloodthirsty') || reeve.hasTrait('inquisitor') ||
        reeve.hasTrait('vengeful') || reeve.hasTrait('cold_blooded') ||
        (reeve.hasTrait('zealot') && highFear)) {
      return {
        regime: 'Iron Law',
        decree: 'Iron Law — Swift Execution & Harsh Quorums'
      };
    }
    if (reeve.hasTrait('covetous') || reeve.hasTrait('glutton')) {
      return {
        regime: 'Self-Serving',
        decree: 'Hearth Tithe & Patronage — Favors for Friends'
      };
    }
    if (reeve.hasTrait('peacemaker') || reeve.hasTrait('caretaker') ||
        reeve.hasTrait('pacifist') || reeve.calling === 'Healer') {
      return {
        regime: 'Merciful Order',
        decree: 'Merciful Order — Jail Rehab & Winter Relief'
      };
    }
    // v3.4.0: "Hearth & Kin" Baby Boom Decree (boosts courtship, lowers birth thresholds & shortens cooldown)
    const alivePop = (this.stats && typeof this.stats.alive === 'number') ? this.stats.alive : 99;
    if (!highFear && (reeve.hasTrait('festive') || reeve.hasTrait('loyal') || (alivePop <= 22 && !reeve.hasTrait('recluse')))) {
      return {
        regime: 'Hearth & Kin',
        decree: 'Hearth & Kin — Baby Boom, Courtship & Fertility Boost'
      };
    }
    return {
      regime: 'Civic Industry',
      decree: 'Civic Industry — Masonry, Roads & Granaries'
    };
  },

  isHearthAndKinDecreeActive() {
    return Boolean(this.council && this.council.formed && this.council.regime === 'Hearth & Kin');
  },

  hasActiveCouncilIssueFor(npc, npcs = null) {
    if (!this.council || !this.council.formed || !npc) return false;
    const roster = npcs || this._npcsRef || [];
    if (this.isCemeteryReferendumOpen()) {
      return true;
    }
    if (this.activeCases && this.activeCases.length > 0) return true;
    if (this.getActiveInmates(roster).length > 0) return true;
    if ((this.council.nextElectionDay - this.day) <= 2) return true;
    return false;
  },

  applyCitizenLobbySway(lobbyist, official, issue, npcs = null, log = null, isPassing = false) {
    if (!this.council || !this.council.formed || !lobbyist || !official || !issue) return false;
    const title = this.getCouncilTitle(official.id) || 'Councilor';
    const titleDisp = Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(title) : title;
    let power = isPassing ? 0.38 : 0.62;
    if (lobbyist.hasTrait && lobbyist.hasTrait('silver_tongued')) {
      power *= 2.0;
    }
    const tr = official.getTrust ? official.getTrust(lobbyist.id) : 0;
    const clanBonus = (official.isClanmateOf && official.isClanmateOf(lobbyist)) ? 0.35 : 0;
    power *= Math.max(0.45, 1.0 + (tr + clanBonus) * 0.65);

    let bribed = false;
    let bribeItem = '';
    const officialGreedy = official.hasTrait && (official.hasTrait('covetous') || official.hasTrait('glutton') || official.hasTrait('hoarder'));
    const lobbyistScrupulous = lobbyist.hasTrait && lobbyist.hasTrait('peacemaker') && lobbyist.hasTrait('loyal');
    if (!isPassing && officialGreedy && !lobbyistScrupulous &&
        ((lobbyist.inventory.smokedMeat || 0) > 0 || (lobbyist.inventory.grain || 0) > 0 ||
         (lobbyist.inventory.rations || 0) > 0 || (lobbyist.inventory.berries || 0) > 0)) {
      if ((lobbyist.inventory.smokedMeat || 0) > 0) {
        lobbyist.inventory.smokedMeat = Math.max(0, lobbyist.inventory.smokedMeat - 1);
        bribeItem = 'smoked meat';
        if (official.freeCarrySpace && official.freeCarrySpace() > 0) {
          official.inventory.smokedMeat = (official.inventory.smokedMeat || 0) + 1;
        } else {
          official.hunger = Math.min(100, official.hunger + 44);
        }
      } else if ((lobbyist.inventory.grain || 0) > 0) {
        lobbyist.inventory.grain = Math.max(0, lobbyist.inventory.grain - 1);
        bribeItem = 'cured grain';
        if (official.freeCarrySpace && official.freeCarrySpace() > 0) {
          official.inventory.grain = (official.inventory.grain || 0) + 1;
        } else {
          official.hunger = Math.min(100, official.hunger + 36);
        }
      } else if ((lobbyist.inventory.rations || 0) > 0) {
        lobbyist.inventory.rations = Math.max(0, lobbyist.inventory.rations - 1);
        bribeItem = 'ration';
        if (official.freeCarrySpace && official.freeCarrySpace() > 0) official.inventory.rations++;
        else official.hunger = Math.min(100, official.hunger + 34);
      } else if ((lobbyist.inventory.berries || 0) > 0) {
        lobbyist.inventory.berries = Math.max(0, lobbyist.inventory.berries - 1);
        bribeItem = 'berries';
        if (official.freeCarrySpace && official.freeCarrySpace() > 0) official.inventory.berries++;
        else official.hunger = Math.min(100, official.hunger + 26);
      }
      bribed = true;
      power *= 2.35;
      if (official.adjustTrust) official.adjustTrust(lobbyist.id, 0.22);
      this.stats.councilBribes = (this.stats.councilBribes || 0) + 1;
    }

    // v1.2.2 Judicial Independence: principled Reeves & Wardens ignore public pardon/justice pressure;
    // only Venal (bribes/cronies), Spineless (mob pressure) or Self-Dealing (kin/cronies) officials can be bent!
    const isJudicialIssue = issue.domain === 'pardon' || issue.domain === 'justice';
    let corruptVector = '';
    if (isJudicialIssue) {
      const corr = this.getOfficialCorruption(official);
      const roster = npcs || this._npcsRef;
      const subject = (issue.domain === 'pardon' && issue.subjectId > 0 && roster) ? roster[issue.subjectId - 1] : null;
      const lobbyistKin = Boolean(subject && (lobbyist.partnerId === subject.id || (lobbyist.isCloseKin && lobbyist.isCloseKin(subject))));
      const mobPressure = Boolean(lobbyist.hasTrait && (lobbyist.hasTrait('vengeful') || lobbyist.hasTrait('inquisitor') || lobbyist.hasTrait('brawler')));
      const crony = tr >= 0.45;
      if (corr.venal && (bribed || crony)) corruptVector = bribed ? 'venal_bribe' : 'venal_crony';
      else if (corr.spineless && mobPressure) corruptVector = 'spineless_mob_pressure';
      else if (corr.selfDealing && (crony || lobbyistKin)) corruptVector = 'self_dealing_favor';
      if (!corruptVector) {
        this.stats.councilLobbyActs = (this.stats.councilLobbyActs || 0) + 1;
    const minCd = 3 * ((Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840);
    lobbyist._lobbyCooldownUntil = Math.max(lobbyist._lobbyCooldownUntil || 0, this.tickCount + minCd);
        if (official.say && (official.thoughtCooldown || 0) <= 0 && Math.random() < 0.4) {
          official.say('The verdict follows the evidence, not the crowd.', 'social', false);
        }
        return { sway: 0, bribed, title, rebuffed: true };
      }
    }

    const dir = issue.direction >= 0 ? 1 : -1;
    const signed = dir * power;
    const bias = this.council.lobbyBias;
    if (issue.domain === 'cemetery') {
      bias.cemetery = Math.max(-8, Math.min(8, (bias.cemetery || 0) + signed));
    } else if (issue.domain === 'tavern') {
      bias.tavern = Math.max(-8, Math.min(8, (bias.tavern || 0) + signed));
    } else if (issue.domain === 'demolition' && issue.subjectId > 0) {
      if (!bias.demolition) bias.demolition = Object.create(null);
      bias.demolition[issue.subjectId] = Math.max(-8, Math.min(8, (bias.demolition[issue.subjectId] || 0) + signed));
    } else if (issue.domain === 'relief') {
      bias.relief = Math.max(-6, Math.min(6, (bias.relief || 0) + signed));
    } else if (issue.domain === 'pardon' && issue.subjectId > 0) {
      bias.inmatePardonBias[issue.subjectId] = Math.max(-6, Math.min(6, (bias.inmatePardonBias[issue.subjectId] || 0) + signed));
      bias.clemency = Math.max(-6, Math.min(6, (bias.clemency || 0) + signed * 0.5));
    } else {
      bias.clemency = Math.max(-6, Math.min(6, (bias.clemency || 0) + signed));
    }

    if (corruptVector && Sim.Logger) {
      Sim.Logger.record('COUNCIL', `${titleDisp} ${official.name} was bent by ${lobbyist.name} on ${issue.label} (${corruptVector})`, {
        subtype: 'corrupt_interference',
        vector: corruptVector,
        official: official.name,
        officialId: official.id,
        officialTitle: title,
        lobbyist: lobbyist.name,
        lobbyistId: lobbyist.id,
        issue: issue.label,
        sway: +signed.toFixed(2),
        pos: [official.x, official.y]
      }, this);
    }

    this.stats.councilLobbyActs = (this.stats.councilLobbyActs || 0) + 1;
    const minCd = 3 * ((Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840);
    lobbyist._lobbyCooldownUntil = Math.max(lobbyist._lobbyCooldownUntil || 0, this.tickCount + minCd);

    if (Sim.Logger) {
      Sim.Logger.record('COUNCIL', `${lobbyist.name} lobbied ${titleDisp} ${official.name} on ${issue.label} [sway=${signed >= 0 ? '+' : ''}${signed.toFixed(2)}${bribed ? ', BRIBE=' + bribeItem : ''}]`, {
        subtype: bribed ? 'bribe' : (isPassing ? 'passing_lobby' : 'lobby'),
        lobbyist: lobbyist.name,
        lobbyistId: lobbyist.id,
        lobbyistTraits: lobbyist.traits ? [...lobbyist.traits] : [],
        official: official.name,
        officialId: official.id,
        officialTitle: title,
        officialTraits: official.traits ? [...official.traits] : [],
        domain: issue.domain,
        issue: issue.label,
        sway: +signed.toFixed(2),
        bribed,
        bribeItem: bribeItem || null,
        pos: [lobbyist.x, lobbyist.y]
      }, this);
    }

    const bribeFmt = bribeItem && Sim.formatItemName ? Sim.formatItemName(bribeItem) : (bribeItem || 'gift');
    let brVigId = 0;
    if (bribed && Sim.Meta) Sim.Meta.discover('milestone_council_bribed', { world: this });
    if (bribed && Sim.DVR && Sim.DVR.recordVignette) {
      const bv = Sim.DVR.recordVignette(this, {
        category: 'underworld',
        subtype: 'council_bribe',
        subMode: 'bribe',
        badgeText: 'BRIBE',
        targetProp: 'none',
        headline: `Council Bribe: ${official.name}`,
        x: official.x,
        y: official.y,
        actor: lobbyist,
        target: official,
        weaponUsed: bribeItem === 'ale' ? 'ale_mug' : 'stolen_loot',
        stolenItems: bribeFmt,
        verdict: 'BRIBE PASSED'
      });
      if (bv) brVigId = bv.id;
    }
    if (bribed && (log || this.log) && Math.random() < 0.45) {
      const emit = log || this.log;
      emit(
        `COUNCIL BRIBE! ${lobbyist.name} slipped a ${bribeFmt} gift to ${titleDisp} ${official.name} while lobbying on ${issue.label}!`,
        'drama',
        { pos: [official.x, official.y], npcId: official.id, vignetteId: brVigId }
      );
    }
    return { sway: signed, bribed, title };
  },

  // --- v2.0.1: STATEFUL PHYSICAL MOOT HALL VOTING SESSIONS ---

  openVoteSession(spec, npcs = null, log = null) {
    if (this.activeVoteSession && !this.activeVoteSession.tallied) return null;
    const roster = npcs || this._npcsRef || [];
    const eligibleIds = [];
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isCondemned || o.isImprisoned) continue;
      if (o.getStage && o.getStage() === 'Child') continue;
      eligibleIds.push(o.id);
    }
    if (eligibleIds.length === 0) return null;

    const site = this.getMootAssemblySite ? this.getMootAssemblySite(roster) : {
      isMootHall: false, estateId: 0, roomId: 0,
      daisPos: [Math.floor(this.w / 2), Math.floor(this.h / 2)],
      urnPos: [Math.floor(this.w / 2), Math.floor(this.h / 2)],
      doorPos: [Math.floor(this.w / 2), Math.floor(this.h / 2)]
    };

    const sessId = this._nextVoteSessionId || 1;
    this._nextVoteSessionId = sessId + 1;
    const duration = (spec && spec.durationTicks) || 168;
    let hasAvailableSeatedCouncil = false;
    if (site.isMootHall && this.council && this.council.formed) {
      const seatIds = [this.council.reeveId, this.council.wardenId, this.council.stewardId];
      for (let i = 0; i < seatIds.length; i++) {
        const sid = seatIds[i];
        if (!sid) continue;
        const cNpc = roster[sid - 1];
        if (!cNpc || !cNpc.alive || cNpc.isOffMap || cNpc.isExiled || cNpc.isCondemned || cNpc.isImprisoned) continue;
        if ((cNpc.detainedById || 0) > 0 || (cNpc.escortPrisonerId || 0) > 0 || (cNpc.combatTargetId || 0) > 0) continue;
        if (cNpc.hunger < 22 || cNpc.warmth < 22) continue;
        if (cNpc.hasUncontrolledFireNear && cNpc.hasUncontrolledFireNear(this, 2)) continue;
        if (eligibleIds.indexOf(sid) !== -1) {
          hasAvailableSeatedCouncil = true;
          break;
        }
      }
    }
    const sess = {
      id: sessId,
      kind: (spec && spec.kind) || 'charter',
      charterType: (spec && spec.charterType) || '',
      isRepeal: Boolean(spec && spec.isRepeal),
      targetEstateId: (spec && spec.targetEstateId) || 0,
      forceReason: (spec && spec.forceReason) || '',
      fullTermDue: Boolean(spec && spec.fullTermDue),
      highFear: Boolean(spec && spec.highFear),
      frictionCairns: (spec && spec.frictionCairns) || 0,
      blockedAnnexes: (spec && spec.blockedAnnexes) || 0,
      title: (spec && spec.title) || 'Council Vote',
      startTick: this.tickCount,
      deadlineTick: this.tickCount + duration,
      doorsOpen: !(site.isMootHall && hasAvailableSeatedCouncil),
      doorsOpenDeadlineTick: this.tickCount + 80,
      daisPos: [site.daisPos[0], site.daisPos[1]],
      urnPos: [site.urnPos[0], site.urnPos[1]],
      doorPos: [site.doorPos[0], site.doorPos[1]],
      roomId: site.roomId || 0,
      isMootHall: Boolean(site.isMootHall),
      eligibleIds,
      ballots: Object.create(null),
      lobbyEvents: [],
      ballotCount: 0,
      tallied: false
    };
    this.activeVoteSession = sess;
    this.lightDirty = true;
    if (sess.isMootHall && this.scrubMootHallBloodstains) this.scrubMootHallBloodstains();

    const venueName = sess.isMootHall ? 'Town Hall' : 'Town Square';
    if (Sim.Logger) {
      Sim.Logger.record('COUNCIL', `Town summons opened for ${sess.title} at ${venueName} (${sess.urnPos[0]},${sess.urnPos[1]}) — ${eligibleIds.length} eligible voters`, {
        subtype: 'moot_summons',
        sessionId: sess.id,
        kind: sess.kind,
        charterType: sess.charterType,
        isMootHall: sess.isMootHall,
        eligibleCount: eligibleIds.length,
        daisPos: sess.daisPos,
        urnPos: sess.urnPos,
        pos: sess.urnPos
      }, this);
    }
    const emitLog = log || this.log;
    if (emitLog) {
      emitLog(`TOWN SUMMONS: Villagers summoned to the ${venueName} for ${sess.title}!`, 'drama', { pos: [sess.urnPos[0], sess.urnPos[1]] });
    }
    return sess;
  },

  computeNpcBallot(npc, sess, roster) {
    if (!npc || !sess) return { choice: 'abstain', label: 'abstain', castTick: this.tickCount };
    const lobbyDelta = npc._voteLobbyNudge || 0;
    const isCouncil = this.council && this.council.formed;
    if (sess.kind === 'charter' && sess.charterType === 'tavern') {
      let livingPop = 0, livingAdults = 0, sumPsyche = 0;
      for (let i = 0; i < roster.length; i++) {
        const r = roster[i];
        if (!r || !r.alive || r.isOffMap) continue;
        livingPop++;
        if (!r.isExiled && !r.isCondemned && !r.isImprisoned && (!r.getStage || r.getStage() !== 'Child')) {
          livingAdults++;
          sumPsyche += (typeof r.psyche === 'number' ? r.psyche : 72);
        }
      }
      const foodInfo = this.getTotalVillageEdibleFood ? this.getTotalVillageEdibleFood() : { total: 0 };
      const avgPsyche = livingAdults > 0 ? (sumPsyche / livingAdults) : 72;
      const foodPerCapita = (foodInfo.total || 0) / Math.max(1, livingPop);
      const rottedCount = (this.stats && this.stats.lifetimeRotted) || 0;

      let wYes = 0.25 + ((npc.dna && npc.dna.sociability) || 0.5) * 0.75;
      let wNo = 0.20 + ((npc.dna && npc.dna.caution) || 0.5) * 0.65;
      if (npc.calling === 'Provisioner') wYes += 1.5;
      else if (npc.calling === 'Drifter') wYes += 1.7;
      if (npc.hasTrait) {
        if (npc.hasTrait('glutton')) wYes += 2.6;
        if (npc.hasTrait('brawler')) wYes += 2.2;
        if (npc.hasTrait('gossip')) wYes += 2.2;
        if (npc.hasTrait('peacemaker')) wYes += 1.9;
        if (npc.hasTrait('silver_tongued')) wYes += 1.1;
        if (npc.hasTrait('ascetic')) wNo += 2.8;
        if (npc.hasTrait('zealot')) wNo += 2.5;
        if (npc.hasTrait('hoarder')) wNo += 2.4;
        if (npc.hasTrait('recluse')) wNo += 2.3;
        if (npc.hasTrait('stoic')) wNo += 2.0;
        if (npc.hasTrait('workaholic')) wNo += 0.9;
      }
      if (avgPsyche < 55) wYes += Math.min(2.0, (55 - avgPsyche) * 0.04);
      if (rottedCount >= 12) wYes += 0.85;
      if (foodPerCapita < 6.0) wNo += Math.min(3.0, (6.0 - foodPerCapita) * 0.75);
      if (lobbyDelta > 0) wYes += lobbyDelta;
      else if (lobbyDelta < 0) wNo += Math.abs(lobbyDelta);
      if (isCouncil) {
        if (npc.id === this.council.reeveId) { wYes *= 2.5; wNo *= 2.5; }
        else if (npc.id === this.council.stewardId) { wYes *= 2.0; wNo *= 2.0; }
        else if (npc.id === this.council.wardenId) { wYes *= 1.35; wNo *= 1.35; }
      }
      const aye = wYes >= wNo;
      return {
        choice: aye ? 'aye' : 'nay',
        label: aye ? 'Aye on Tavern Charter' : 'Nay on Tavern Charter',
        wYes: +wYes.toFixed(2),
        wNo: +wNo.toFixed(2),
        lobbyDelta: +lobbyDelta.toFixed(2),
        castTick: this.tickCount
      };
    }

    if (sess.kind === 'charter' && sess.charterType === 'demolition') {
      const targetEid = sess.targetEstateId || 0;
      const myEid = (npc.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(npc.homeRoomId) : 0;
      let wFor = 0.35;
      let wAgainst = 0.35;
      if (targetEid > 0 && myEid === targetEid) wAgainst += 6.0;
      if (npc.hasTrait) {
        if (npc.hasTrait('turf_builder')) wAgainst += 2.4;
        if (npc.hasTrait('covetous')) wAgainst += 1.6;
        if (npc.hasTrait('green_thumb')) wFor += 2.2;
        if (npc.hasTrait('peacemaker')) wFor += 0.8;
      }
      if (npc.calling === 'Hunter' || npc.calling === 'Grove Tender') wFor += 3.0;
      if (npc.geniusRole === 'Alchemist' || npc.geniusRole === 'Cultivator') wFor += 2.8;
      if (npc.hunger < 55) wFor += 2.0;
      if (lobbyDelta > 0) wFor += lobbyDelta;
      else if (lobbyDelta < 0) wAgainst += Math.abs(lobbyDelta);
      if (isCouncil) {
        if (npc.id === this.council.reeveId) { wFor *= 2.5; wAgainst *= 2.5; }
        else if (npc.id === this.council.stewardId) { wFor *= 2.0; wAgainst *= 2.0; }
        else if (npc.id === this.council.wardenId) { wFor *= 1.35; wAgainst *= 1.35; }
      }
      const aye = wFor > wAgainst;
      return {
        choice: aye ? 'aye' : 'nay',
        label: aye ? 'Aye on Demolition Charter' : 'Nay on Demolition Charter',
        wFor: +wFor.toFixed(2),
        wAgainst: +wAgainst.toFixed(2),
        lobbyDelta: +lobbyDelta.toFixed(2),
        castTick: this.tickCount
      };
    }

    if (sess.kind === 'charter' && sess.charterType === 'cemetery') {
      let wFor = 0, wAgainst = 0;
      if (npc.calling === 'Hearth Priest') wFor += 2.4;
      else if (npc.calling === 'Mason' || npc.calling === 'Healer') wFor += 1.5;
      if (npc.hasTrait) {
        if (npc.hasTrait('zealot')) wFor += 1.8;
        if (npc.hasTrait('caretaker')) wFor += 1.3;
        if (npc.hasTrait('master_mason')) wFor += 1.3;
        if (npc.hasTrait('peacemaker')) wFor += 1.1;
        const isRattled = (npc._rattledByGravesUntil || 0) > this.tickCount;
        if (isRattled) wFor += 1.35;
        else if (npc.hasTrait('paranoid') || npc.hasTrait('doomsayer') || npc.hasTrait('coward')) wFor += 0.95;
        if (npc.hasTrait('stoic')) wAgainst += 1.85;
        if (npc.hasTrait('cold_blooded')) wAgainst += 1.85;
        if (npc.hasTrait('slothful')) wAgainst += 1.65;
        if (npc.hasTrait('recluse')) wAgainst += 1.80;
      }
      if (lobbyDelta > 0) wFor += lobbyDelta;
      else if (lobbyDelta < 0) wAgainst += Math.abs(lobbyDelta);
      if (isCouncil) {
        if (npc.id === this.council.stewardId) { wFor *= 3.2; wAgainst *= 3.2; }
        else if (npc.id === this.council.reeveId) { wFor *= 2.4; wAgainst *= 2.4; }
        else if (npc.id === this.council.wardenId) { wFor *= 1.35; wAgainst *= 1.35; }
      }
      const aye = wFor >= wAgainst;
      return {
        choice: aye ? 'aye' : 'nay',
        label: aye ? 'Aye on Cemetery Charter' : 'Nay on Cemetery Charter',
        wFor: +wFor.toFixed(2),
        wAgainst: +wAgainst.toFixed(2),
        lobbyDelta: +lobbyDelta.toFixed(2),
        castTick: this.tickCount
      };
    }

    if (sess.kind === 'charter' && sess.charterType === 'zoning') {
      let wLaw = 0.55;
      let wFree = 0.35;
      if (npc.calling === 'Watchman' || npc.calling === 'Mason' || npc.calling === 'Hearth Priest') wLaw += 2.1;
      else if (npc.calling === 'Drifter') wFree += 1.9;
      if (npc.hasTrait) {
        if (npc.hasTrait('inquisitor')) wLaw += 2.0;
        if (npc.hasTrait('peacemaker')) wLaw += 1.4;
        if (npc.hasTrait('caretaker')) wLaw += 1.2;
        if (npc.hasTrait('master_mason')) wLaw += 1.5;
        if (npc.hasTrait('green_thumb')) wLaw += 1.2;
        if (npc.hasTrait('loyal')) wLaw += 1.1;
        if (npc.hasTrait('turf_builder')) wFree += 2.6;
        if (npc.hasTrait('covetous')) wFree += 1.9;
        if (npc.hasTrait('recluse')) wFree += 1.6;
        if (npc.hasTrait('brawler')) wFree += 1.3;
        if (npc.hasTrait('slothful')) wFree += 1.1;
      }
      if (isCouncil) {
        if (npc.id === this.council.reeveId) { wLaw *= 2.5; wFree *= 2.5; }
        else if (npc.id === this.council.stewardId) { wLaw *= 2.0; wFree *= 2.0; }
        else if (npc.id === this.council.wardenId) { wLaw *= 1.5; wFree *= 1.5; }
      }
      const wFor = (sess.isRepeal ? wFree : wLaw) + (lobbyDelta > 0 ? lobbyDelta : 0);
      const wAgainst = (sess.isRepeal ? wLaw : wFree) + (lobbyDelta < 0 ? Math.abs(lobbyDelta) : 0);
      const aye = wFor > wAgainst;
      return {
        choice: aye ? 'aye' : 'nay',
        label: sess.isRepeal
          ? (aye ? 'Aye to Repeal Zoning Ordinance' : 'Nay on Repeal')
          : (aye ? 'Aye on Zoning Ordinance' : 'Nay on Zoning Ordinance'),
        wFor: +wFor.toFixed(2),
        wAgainst: +wAgainst.toFixed(2),
        lobbyDelta: +lobbyDelta.toFixed(2),
        castTick: this.tickCount
      };
    }

    // Election ballot: voter scores eligible candidates for reeve, warden, steward
    const highFear = Boolean(sess.highFear);
    const lobbyCandId = npc._voteLobbyCandidateId || 0;
    const scoreFor = (cand, seat) => {
      let sc = cand.getStage && cand.getStage() === 'Elder' ? 1.2 : 0.45;
      if (cand !== npc) {
        let vt = npc.getTrust ? npc.getTrust(cand.id) : 0;
        if (npc.isClanmateOf && npc.isClanmateOf(cand)) vt += 0.35;
        sc += vt * 6.2;
      }
      if (lobbyCandId > 0 && cand.id === lobbyCandId) sc += lobbyDelta;
      if (cand.hasTrait && cand.hasTrait('silver_tongued')) sc += 2.2;
      if (cand.calling === 'Drifter') sc -= 2.0;
      if ((cand.witnessedThefts || 0) >= 2 || (cand.caughtTheftTimer || 0) > 0) sc -= 2.6;
      if (cand.exposedDarkTraits && cand.exposedDarkTraits.length > 0) sc -= 6.5;
      if (seat === 'reeve') {
        if (cand.calling === 'Hearth Priest') sc += 2.3;
        else if (cand.calling === 'Watchman') sc += 1.65;
        else if (cand.calling === 'Mason' || cand.calling === 'Healer') sc += 1.45;
        if (highFear && cand.hasTrait && (cand.hasTrait('inquisitor') || cand.hasTrait('iron_hide') || cand.hasTrait('vengeful') || cand.hasTrait('zealot'))) sc += 2.45;
        else if (!highFear && cand.hasTrait && (cand.hasTrait('peacemaker') || cand.hasTrait('caretaker') || cand.hasTrait('master_mason'))) sc += 2.15;
      } else if (seat === 'warden') {
        if (cand.calling === 'Watchman') sc += 3.4;
        if (cand.hasTrait && cand.hasTrait('inquisitor')) sc += 2.1;
        if (cand.hasTrait && (cand.hasTrait('iron_hide') || cand.hasTrait('brawler') || cand.hasTrait('loyal'))) sc += 1.5;
        if (cand.hasTrait && (cand.hasTrait('coward') || cand.hasTrait('pacifist'))) sc -= 2.8;
      } else if (seat === 'steward') {
        if (cand.calling === 'Mason') sc += 2.8;
        else if (cand.calling === 'Provisioner') sc += 2.5;
        else if (cand.calling === 'Grove Tender') sc += 2.0;
        if (cand.hasTrait && (cand.hasTrait('master_mason') || cand.hasTrait('smokemaster') || cand.hasTrait('workaholic'))) sc += 1.85;
        if (cand.hasTrait && cand.hasTrait('slothful')) sc -= 2.3;
      }
      return sc;
    };
    const pick = (seat, exA, exB) => {
      let best = null, bestSc = -99999;
      for (let i = 0; i < roster.length; i++) {
        const cand = roster[i];
        if (!this.isCouncilOfficialEligible(cand)) continue;
        if (cand.id === exA || cand.id === exB) continue;
        if (seat === 'warden' && cand.geniusRole === 'Sleuth') continue;
        const sc = scoreFor(cand, seat);
        if (sc > bestSc) { bestSc = sc; best = cand; }
      }
      return best;
    };
    const rPick = pick('reeve', 0, 0);
    const wPick = pick('warden', rPick ? rPick.id : 0, 0);
    const sPick = pick('steward', rPick ? rPick.id : 0, wPick ? wPick.id : 0);
    return {
      reeveId: rPick ? rPick.id : 0,
      wardenId: wPick ? wPick.id : 0,
      stewardId: sPick ? sPick.id : 0,
      weight: 1.0,
      label: rPick ? `for ${rPick.name}` : 'blank ballot',
      lobbyDelta: +lobbyDelta.toFixed(2),
      castTick: this.tickCount
    };
  },

  getCouncilDaisSlot(npc, daisPos = null) {
    if (!npc || !this.council || !this.council.formed) return null;
    if (this.hasCompletedMootHall && !this.hasCompletedMootHall()) return null;
    const c = this.council;
    let role = '';
    let prefOff = 0;
    if (npc.id === c.reeveId) { role = 'Reeve'; prefOff = 0; }
    else if (npc.id === c.wardenId) { role = 'Warden'; prefOff = -1; }
    else if (npc.id === c.stewardId) { role = 'Steward'; prefOff = 1; }
    else return null;
    const dX = daisPos ? daisPos[0] : (this.mootHall ? this.mootHall.daisX : -1);
    const dY = daisPos ? daisPos[1] : (this.mootHall ? this.mootHall.daisY : -1);
    if (!this.inBounds(dX, dY)) return null;
    const offs = prefOff === 0 ? [0, -1, 1, -2, 2] : (prefOff < 0 ? [-1, -2, 1, 2, 0] : [1, 2, -1, -2, 0]);
    for (let i = 0; i < offs.length; i++) {
      const tx = dX + offs[i];
      if (!this.inBounds(tx, dY)) continue;
      const t = this.grid[dY][tx];
      if (t && t.type && t.type.walkable && !t.onFire) {
        return { x: tx, y: dY, role };
      }
    }
    return { x: dX, y: dY, role };
  },

  recordPhysicalBallot(npc, sess, roster) {
    if (!npc || !sess || sess.tallied) return false;
    const key = String(npc.id);
    if (!sess.ballots) sess.ballots = Object.create(null);
    if (sess.ballots[key]) return false;
    const ballot = this.computeNpcBallot(npc, sess, roster);
    sess.ballots[key] = ballot;
    sess.ballotCount = (sess.ballotCount || 0) + 1;
    return true;
  },

  stepActiveVoteSession(npcs = null, log = null) {
    const sess = this.activeVoteSession;
    if (!sess || sess.tallied) return;
    const roster = npcs || this._npcsRef || [];
    if (sess.doorsOpen === false) {
      let availableCouncilors = 0;
      let seatedCouncilors = 0;
      let speaker = null;
      if (this.council && this.council.formed) {
        const seatIds = [this.council.reeveId, this.council.wardenId, this.council.stewardId];
        for (let i = 0; i < seatIds.length; i++) {
          const sid = seatIds[i];
          if (!sid) continue;
          const cNpc = roster[sid - 1];
          if (!cNpc || !cNpc.alive || cNpc.isOffMap || cNpc.isExiled || cNpc.isCondemned || cNpc.isImprisoned) continue;
          if ((cNpc.detainedById || 0) > 0 || (cNpc.escortPrisonerId || 0) > 0 || (cNpc.combatTargetId || 0) > 0) continue;
          if (cNpc.hunger < 22 || cNpc.warmth < 22) continue;
          if (cNpc.hasUncontrolledFireNear && cNpc.hasUncontrolledFireNear(this, 2)) continue;
          availableCouncilors++;
          if (cNpc.isPresidingOnDais) {
            seatedCouncilors++;
            if (!speaker) speaker = cNpc;
          }
        }
      }
      if (availableCouncilors === 0 || seatedCouncilors >= availableCouncilors || this.tickCount >= (sess.doorsOpenDeadlineTick || 0)) {
        sess.doorsOpen = true;
        sess.deadlineTick = Math.max(sess.deadlineTick, this.tickCount + 168);
        this.lightDirty = true;
        if (speaker && !speaker.isCommonfolk && speaker.say) {
          speaker.say('The Council is seated\u2014open the Town Hall doors!', 'social', false);
        }
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `Town Hall doors opened for ${sess.title} (${seatedCouncilors}/${availableCouncilors} Councilors seated)`, {
            subtype: 'moot_doors_open',
            sessionId: sess.id,
            seatedCouncilors,
            availableCouncilors,
            pos: sess.doorPos
          }, this);
        }
      }
      return;
    }
    let activeEligible = 0;
    const eIds = sess.eligibleIds || [];
    for (let i = 0; i < eIds.length; i++) {
      const o = roster[eIds[i] - 1];
      if (o && o.alive && !o.isOffMap && !o.isExiled && !o.isCondemned && !o.isImprisoned) {
        activeEligible++;
      }
    }
    if ((activeEligible > 0 && (sess.ballotCount || 0) >= activeEligible) || this.tickCount >= sess.deadlineTick) {
      this.resolveActiveVoteSession(roster, log || this.log);
    }
  },

  resolveActiveVoteSession(npcs = null, log = null) {
    const sess = this.activeVoteSession;
    if (!sess || sess.tallied) return null;
    sess.tallied = true;
    const roster = npcs || this._npcsRef || [];
    const emitLog = log || this.log;
    const urnPos = [sess.urnPos[0], sess.urnPos[1]];
    const eIds = sess.eligibleIds || [];

    // Count living free eligible & apply absentee quorum fallback (0.5x) only if severe weather kept voters away
    let activeEligible = 0;
    for (let i = 0; i < eIds.length; i++) {
      const o = roster[eIds[i] - 1];
      if (o && o.alive && !o.isOffMap && !o.isExiled && !o.isCondemned && !o.isImprisoned) activeEligible++;
    }
    const minQuorum = Math.max(2, Math.ceil(activeEligible * 0.35));
    const physicalBallots = sess.ballotCount || 0;
    const ballots = sess.ballots || Object.create(null);
    if (physicalBallots < minQuorum) {
      for (let i = 0; i < eIds.length; i++) {
        const key = String(eIds[i]);
        if (ballots[key]) continue;
        const o = roster[eIds[i] - 1];
        if (!o || !o.alive || o.isOffMap || o.isExiled || o.isCondemned || o.isImprisoned) continue;
        const ab = this.computeNpcBallot(o, sess, roster);
        ab.absentee = true;
        ab.weight = 0.5;
        if (typeof ab.wYes === 'number') { ab.wYes *= 0.5; ab.wNo *= 0.5; }
        if (typeof ab.wFor === 'number') { ab.wFor *= 0.5; ab.wAgainst *= 0.5; }
        ballots[key] = ab;
      }
    }

    const presider = (this.council && this.council.formed ? this.getCouncilOfficial('reeve', roster) : null) ||
      roster.find((o) => o && o.alive && !o.isOffMap && !o.isExiled && !o.isImprisoned && (!o.getStage || o.getStage() !== 'Child')) || null;

    let outcomeLabel = '';
    if (sess.kind === 'charter' && sess.charterType === 'tavern') {
      let yesScore = 0, noScore = 0, supporters = 0, opponents = 0;
      for (const k in ballots) {
        const b = ballots[k];
        yesScore += (b.wYes || 0);
        noScore += (b.wNo || 0);
        if (b.choice === 'aye') supporters++; else opponents++;
      }
      const lobbyOffset = (this.council && this.council.formed && this.council.lobbyBias) ? (this.council.lobbyBias.tavern || 0) : 0;
      if (lobbyOffset > 0) yesScore += lobbyOffset; else if (lobbyOffset < 0) noScore += Math.abs(lobbyOffset);
      if (this.council && this.council.lobbyBias) this.council.lobbyBias.tavern = 0;
      const approved = yesScore > noScore;
      this.lastTavernVote = {
        day: this.day, eligible: true, approved, livingAdults: activeEligible,
        yesScore: +yesScore.toFixed(2), noScore: +noScore.toFixed(2),
        lobbyBias: +lobbyOffset.toFixed(2), supporters, opponents, physicalBallots
      };
      if (approved) {
        this.tavernCharterPassed = true;
        this.stats.tavernVotesPassed = (this.stats.tavernVotesPassed || 0) + 1;
        outcomeLabel = `PASSED (${yesScore.toFixed(1)} vs ${noScore.toFixed(1)})`;
        if (presider && presider.say) presider.say('The gavel falls—the Tavern Charter passes!', 'eureka', true);
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `Council passed Tavern Charter (${yesScore.toFixed(2)} YES vs ${noScore.toFixed(2)} NO, ballots=${physicalBallots})`, {
            subtype: 'tavern_charter_passed', reeve: presider ? presider.name : null,
            yesScore: +yesScore.toFixed(2), noScore: +noScore.toFixed(2),
            physicalBallots, lobbyCount: (sess.lobbyEvents && sess.lobbyEvents.length) || 0,
            daisPos: sess.daisPos, urnPos, pos: urnPos
          }, this);
        }
        let chVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const cv = Sim.DVR.recordVignette(this, {
            category: 'charter_vote',
            headline: `Tavern Charter ${approved ? 'PASSED' : 'REJECTED'}`,
            x: urnPos[0],
            y: urnPos[1],
            stageBackdrop: (this.mootEstateId > 0 && this.mootHall) ? 'moot_hall' : 'town_plaza',
            actor: presider || null,
            verdict: outcomeLabel,
            quorumRatio: (yesScore + noScore) > 0 ? Math.min(1, yesScore / (yesScore + noScore)) : 0.5
          });
          if (cv) chVigId = cv.id;
        }
        if (emitLog) emitLog(`TAVERN CHARTER ${approved ? 'PASSED! Ballots counted at the urn (' + yesScore.toFixed(1) + ' vs ' + noScore.toFixed(1) + ', ' + physicalBallots + ' cast) — Civic Mead Hall approved!' : 'REJECTED (' + yesScore.toFixed(1) + ' vs ' + noScore.toFixed(1) + ', ' + physicalBallots + ' cast) — re-proposal cooled for 10 days.'}`, 'drama', { pos: urnPos, vignetteId: chVigId });
      } else {
        this.tavernCharterCooldownUntilDay = this.day + 10;
        this.stats.tavernVotesRejected = (this.stats.tavernVotesRejected || 0) + 1;
        outcomeLabel = `REJECTED (${yesScore.toFixed(1)} vs ${noScore.toFixed(1)})`;
        if (presider && presider.say) presider.say('The gavel falls—the Tavern Charter fails.', 'social', true);
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `Council rejected Tavern Charter (${yesScore.toFixed(2)} YES vs ${noScore.toFixed(2)} NO, ballots=${physicalBallots})`, {
            subtype: 'tavern_charter_rejected', reeve: presider ? presider.name : null,
            yesScore: +yesScore.toFixed(2), noScore: +noScore.toFixed(2),
            physicalBallots, lobbyCount: (sess.lobbyEvents && sess.lobbyEvents.length) || 0,
            cooldownUntilDay: this.tavernCharterCooldownUntilDay,
            daisPos: sess.daisPos, urnPos, pos: urnPos
          }, this);
        }
        if (emitLog) emitLog(`TAVERN CHARTER REJECTED (${yesScore.toFixed(1)} vs ${noScore.toFixed(1)}, ${physicalBallots} cast) — re-proposal cooled for 10 days.`, 'drama', { pos: urnPos });
      }
    } else if (sess.kind === 'charter' && sess.charterType === 'cemetery') {
      let forScore = 0, againstScore = 0, supporters = 0, opponents = 0;
      for (const k in ballots) {
        const b = ballots[k];
        forScore += (b.wFor || 0);
        againstScore += (b.wAgainst || 0);
        if (b.choice === 'aye') supporters++; else opponents++;
      }
      const lobbyOffset = (this.council && this.council.formed && this.council.lobbyBias) ? (this.council.lobbyBias.cemetery || 0) : 0;
      if (lobbyOffset > 0) forScore += lobbyOffset; else if (lobbyOffset < 0) againstScore += Math.abs(lobbyOffset);
      if (this.council && this.council.lobbyBias) this.council.lobbyBias.cemetery = 0;
      const approved = forScore > againstScore;
      this.lastCemeteryVote = {
        day: this.day, eligible: true, approved, voters: activeEligible,
        forScore: +forScore.toFixed(2), againstScore: +againstScore.toFixed(2),
        lobbyBias: +lobbyOffset.toFixed(2), supporters, opponents, physicalBallots
      };
      if (approved) {
        this._cemeteryIssueFirstDay = 0;
        outcomeLabel = `APPROVED (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)})`;
        if (presider && presider.say) presider.say('The gavel falls—our Cemetery Charter passes!', 'eureka', true);
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `Council Cemetery vote APPROVED [for=${forScore.toFixed(2)} vs against=${againstScore.toFixed(2)}, ballots=${physicalBallots}]`, {
            subtype: 'cemetery_decree', approved: true, forScore: +forScore.toFixed(2), againstScore: +againstScore.toFixed(2),
            physicalBallots, daisPos: sess.daisPos, urnPos, pos: urnPos
          }, this);
        }
        this.consecrateCivicCemetery(roster, emitLog, this.lastCemeteryVote);
      } else {
        this.cemeteryReferendumTabledUntilDay = this.day + 15;
        this._cemeteryIssueFirstDay = 0;
        this.cairnBlockedAnnexCount = 0;
        outcomeLabel = `REJECTED (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)})`;
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `Council Cemetery vote REJECTED [for=${forScore.toFixed(2)} vs against=${againstScore.toFixed(2)}, ballots=${physicalBallots}]`, {
            subtype: 'cemetery_decree', approved: false, forScore: +forScore.toFixed(2), againstScore: +againstScore.toFixed(2),
            physicalBallots, daisPos: sess.daisPos, urnPos, pos: urnPos
          }, this);
        }
        if (emitLog) emitLog(`COUNCIL REFERENDUM: Homestead Graves prevailed (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)}, ${physicalBallots} cast) — tabled 15 days.`, 'drama', { pos: urnPos });
      }
    } else if (sess.kind === 'charter' && sess.charterType === 'demolition') {
      const targetEid = sess.targetEstateId || 0;
      let forScore = 0, againstScore = 0;
      for (const k in ballots) {
        const b = ballots[k];
        forScore += (b.wFor || 0);
        againstScore += (b.wAgainst || 0);
      }
      const demBiasMap = (this.council && this.council.lobbyBias && this.council.lobbyBias.demolition) || null;
      const lobbyOffset = (demBiasMap && targetEid > 0) ? (demBiasMap[targetEid] || 0) : 0;
      if (lobbyOffset > 0) forScore += lobbyOffset;
      else if (lobbyOffset < 0) againstScore += Math.abs(lobbyOffset);
      if (demBiasMap && targetEid > 0) demBiasMap[targetEid] = 0;
      const approved = forScore > againstScore;
      const targetEst = (targetEid > 0 && this.getEstateById) ? this.getEstateById(targetEid) : null;
      if (approved && targetEst) {
        outcomeLabel = `APPROVED (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)})`;
        if (this.condemnEstateForDemolition) this.condemnEstateForDemolition(targetEid, roster, emitLog, 'charter');
      } else {
        outcomeLabel = `BLOCKED (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)})`;
        if (targetEst) {
          targetEst.demolitionBlockedCount = (targetEst.demolitionBlockedCount || 0) + 1;
          targetEst.encroachmentGrievance = Math.min(20, (targetEst.encroachmentGrievance || 0) + 3);
          if (this.estateHistory && this.estateHistory[targetEid]) {
            this.estateHistory[targetEid].demolitionBlockedCount = targetEst.demolitionBlockedCount;
            this.estateHistory[targetEid].encroachmentGrievance = targetEst.encroachmentGrievance;
          }
        }
        if (emitLog) {
          emitLog(`DEMOLITION CHARTER BLOCKED! ${this.getEstateDisplayName ? this.getEstateDisplayName(targetEid, roster) : `Estate #${targetEid}`} survived the vote (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)}) — anger swells across Illmanor.`, 'drama', { pos: urnPos, vignetteId: null });
        }
      }
    } else if (sess.kind === 'charter' && sess.charterType === 'zoning') {
      let forScore = 0, againstScore = 0;
      for (const k in ballots) {
        const b = ballots[k];
        forScore += (b.wFor || 0);
        againstScore += (b.wAgainst || 0);
      }
      const isRepeal = Boolean(sess.isRepeal);
      const approved = forScore > againstScore;
      this.lastZoningVote = {
        day: this.day,
        isRepeal,
        approved,
        forScore: +forScore.toFixed(2),
        againstScore: +againstScore.toFixed(2),
        physicalBallots
      };
      if (isRepeal) {
        if (approved) {
          this.zoningOrdinanceActive = false;
          this.zoningOrdinanceCooldownUntilDay = this.day + 12;
          outcomeLabel = `REPEALED (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)})`;
          if (emitLog) emitLog(`ZONING ORDINANCE REPEALED! (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)}, ${physicalBallots} cast) — painted districts revert to advisory preference magnets.`, 'drama', { pos: urnPos });
        } else {
          this.zoningOrdinanceCooldownUntilDay = this.day + 10;
          outcomeLabel = `UPHELD (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)})`;
          if (emitLog) emitLog(`ZONING ORDINANCE UPHELD! (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)}, ${physicalBallots} cast) — district boundaries remain binding law.`, 'drama', { pos: urnPos });
        }
      } else {
        if (approved) {
          this.zoningOrdinanceActive = true;
          this.zoningOrdinanceCooldownUntilDay = this.day + 12;
          outcomeLabel = `PASSED (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)})`;
          let zVigId = 0;
          if (Sim.DVR && Sim.DVR.recordVignette) {
            const zv = Sim.DVR.recordVignette(this, {
              category: 'charter_vote',
              headline: 'Zoning Ordinance PASSED',
              x: urnPos[0],
              y: urnPos[1],
              stageBackdrop: (this.mootEstateId > 0 && this.mootHall) ? 'moot_hall' : 'town_plaza',
              actor: presider || null,
              verdict: outcomeLabel,
              quorumRatio: (forScore + againstScore) > 0 ? Math.min(1, forScore / (forScore + againstScore)) : 0.5
            });
            if (zv) zVigId = zv.id;
          }
          if (emitLog) emitLog(`ZONING ORDINANCE PASSED! (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)}, ${physicalBallots} cast) — painted Plaza, Estates, Craft & Commons districts are now binding law!`, 'drama', { pos: urnPos, vignetteId: zVigId });
        } else {
          this.zoningOrdinanceActive = false;
          this.zoningOrdinanceCooldownUntilDay = this.day + 10;
          outcomeLabel = `REJECTED (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)})`;
          if (emitLog) emitLog(`ZONING ORDINANCE REJECTED (${forScore.toFixed(1)} vs ${againstScore.toFixed(1)}, ${physicalBallots} cast) — painted districts remain advisory preference magnets.`, 'drama', { pos: urnPos });
        }
      }
      if (Sim.Logger) {
        Sim.Logger.record('COUNCIL', `Zoning Ordinance ${isRepeal ? (approved ? 'REPEALED' : 'UPHELD') : (approved ? 'PASSED' : 'REJECTED')} (${forScore.toFixed(2)} vs ${againstScore.toFixed(2)})`, {
          subtype: isRepeal ? 'zoning_repeal' : 'zoning_charter',
          approved, forScore: +forScore.toFixed(2), againstScore: +againstScore.toFixed(2), physicalBallots, pos: urnPos
        }, this);
      }
    } else {
      // Election tally
      const reeveVotes = Object.create(null);
      const wardenVotes = Object.create(null);
      const stewardVotes = Object.create(null);
      for (const k in ballots) {
        const b = ballots[k];
        const wt = b.weight || 1.0;
        if (b.reeveId > 0) reeveVotes[b.reeveId] = (reeveVotes[b.reeveId] || 0) + wt;
        if (b.wardenId > 0) wardenVotes[b.wardenId] = (wardenVotes[b.wardenId] || 0) + wt;
        if (b.stewardId > 0) stewardVotes[b.stewardId] = (stewardVotes[b.stewardId] || 0) + wt;
      }
      const topId = (map, exA, exB) => {
        let bId = 0, bV = -1;
        for (const idStr in map) {
          const id = Number(idStr);
          if (id === exA || id === exB) continue;
          const obj = roster[id - 1];
          if (!this.isCouncilOfficialEligible(obj)) continue;
          if (map[idStr] > bV) { bV = map[idStr]; bId = id; }
        }
        if (bId > 0) return bId;
        for (let i = 0; i < roster.length; i++) {
          const cand = roster[i];
          if (this.isCouncilOfficialEligible(cand) && cand.id !== exA && cand.id !== exB) return cand.id;
        }
        return 0;
      };
      const c = this.council || (this.council = this.createCouncilState());
      const curR = this.getCouncilOfficial('reeve', roster);
      const curW = this.getCouncilOfficial('warden', roster);
      const curS = this.getCouncilOfficial('steward', roster);
      const keepR = (!sess.fullTermDue && curR) ? curR.id : 0;
      const keepW = (!sess.fullTermDue && curW && curW.id !== keepR) ? curW.id : 0;
      const keepS = (!sess.fullTermDue && curS && curS.id !== keepR && curS.id !== keepW) ? curS.id : 0;
      const jorge = (Sim.SpecialAbilities && Sim.SpecialAbilities.findActiveJorgeBathless)
        ? Sim.SpecialAbilities.findActiveJorgeBathless(this, roster)
        : null;
      const forceJorge = Boolean(jorge && this.isCouncilOfficialEligible(jorge));
      const nextReeveId = forceJorge ? jorge.id : (keepR || topId(reeveVotes, keepW, keepS));
      const nextWardenId = (keepW && keepW !== nextReeveId) ? keepW : topId(wardenVotes, nextReeveId, keepS);
      const nextStewardId = (keepS && keepS !== nextReeveId && keepS !== nextWardenId) ? keepS : topId(stewardVotes, nextReeveId, nextWardenId);
      const nextReeve = nextReeveId > 0 ? roster[nextReeveId - 1] : null;
      const nextWarden = nextWardenId > 0 ? roster[nextWardenId - 1] : null;
      const nextSteward = nextStewardId > 0 ? roster[nextStewardId - 1] : null;
      if (nextReeve) {
        const termDays = (Sim.CONFIG && Sim.CONFIG.COUNCIL_TERM_DAYS) || 15;
        c.formed = true;
        c.reeveId = nextReeve.id;
        c.wardenId = nextWarden ? nextWarden.id : 0;
        c.stewardId = nextSteward ? nextSteward.id : 0;
        if (nextReeve.isCommonfolk && nextReeve.promoteFromCommonfolk) nextReeve.promoteFromCommonfolk(this, 'elected Mayor', emitLog);
        if (nextWarden && nextWarden.isCommonfolk && nextWarden.promoteFromCommonfolk) nextWarden.promoteFromCommonfolk(this, 'elected Sheriff', emitLog);
        if (nextSteward && nextSteward.isCommonfolk && nextSteward.promoteFromCommonfolk) nextSteward.promoteFromCommonfolk(this, 'elected Treasurer', emitLog);
        // v2.4.0d: Holding Council office can awaken [Turf-Builder] political ambition
        const newCouncilOfficials = [nextReeve, nextWarden, nextSteward];
        for (let ci = 0; ci < newCouncilOfficials.length; ci++) {
          const offNpc = newCouncilOfficials[ci];
          if (offNpc && offNpc.alive && !offNpc.hasTrait('turf_builder') && Math.random() < 0.18) {
            offNpc.addTrait('turf_builder', this, 'Council office awakened [Turf-Builder] ambition');
          }
        }
        const regInfo = this.deriveReeveRegime(nextReeve, sess.highFear);
        c.regime = regInfo.regime;
        c.decree = regInfo.decree;
        c.electionsHeld++;
        this.stats.councilElections = (this.stats.councilElections || 0) + 1;
        if (sess.fullTermDue) {
          c.termNumber++;
          c.lastElectionDay = this.day;
          c.nextElectionDay = this.day + termDays;
          c.lobbyBias.cemetery *= 0.5;
          c.lobbyBias.clemency *= 0.5;
          c.lobbyBias.tavern = (c.lobbyBias.tavern || 0) * 0.5;
        }
        outcomeLabel = `Mayor ${nextReeve.name} (${c.regime})`;
        let elVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const ev = Sim.DVR.recordVignette(this, {
            category: 'election',
            headline: `Council Elected: Mayor ${nextReeve.name}`,
            x: (this.mootHall && this.mootHall.daisX) || nextReeve.x,
            y: (this.mootHall && this.mootHall.daisY) || nextReeve.y,
            stageBackdrop: (this.mootEstateId > 0 && this.mootHall) ? 'moot_hall' : 'town_plaza',
            actor: nextReeve,
            target: nextWarden || null,
            official: nextSteward || null,
            verdict: `MAYOR ${nextReeve.name.toUpperCase()} — ${c.regime.toUpperCase()}`
          });
          if (ev) elVigId = ev.id;
        }
        if (nextReeve.addJournal) nextReeve.addJournal(this, `Elected Town Mayor (${c.regime})`);
        if (nextReeve.say) nextReeve.say(`As Mayor, I decree: ${c.regime}!`, 'eureka', true, 'Elected to the Village Council!');
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `${sess.fullTermDue ? 'Hearth Election' : 'Emergency By-Election'} seated Mayor ${nextReeve.name} [${c.regime}], Sheriff ${nextWarden ? nextWarden.name : 'None'}, Treasurer ${nextSteward ? nextSteward.name : 'None'} (ballots=${physicalBallots})`, {
            subtype: sess.fullTermDue ? 'election' : 'by_election',
            termNumber: c.termNumber,
            voters: activeEligible,
            physicalBallots,
            lobbyCount: (sess.lobbyEvents && sess.lobbyEvents.length) || 0,
            highFear: sess.highFear,
            regime: c.regime,
            decree: c.decree,
            reeve: nextReeve.name,
            reeveId: nextReeve.id,
            warden: nextWarden ? nextWarden.name : null,
            wardenId: nextWarden ? nextWarden.id : 0,
            steward: nextSteward ? nextSteward.name : null,
            stewardId: nextSteward ? nextSteward.id : 0,
            nextElectionDay: c.nextElectionDay,
            daisPos: sess.daisPos,
            urnPos,
            pos: urnPos
          }, this);
        }
        if (emitLog) {
          emitLog(
            `${sess.fullTermDue ? `HEARTH ELECTION (Term ${c.termNumber})` : 'COUNCIL BY-ELECTION'}! Tallied ${physicalBallots} ballots at the urn — Mayor ${nextReeve.name} (${c.regime}), Sheriff ${nextWarden ? nextWarden.name : '—'}, Treasurer ${nextSteward ? nextSteward.name : '—'}!`,
            'drama',
            { pos: urnPos, npcId: nextReeve.id, vignetteId: elVigId }
          );
        }
      }
    }

    if (this.awardCivicMarks) {
      this.awardCivicMarks(12, 'moot_vote', false);
    }
    this.lastMootSummary = {
      day: this.day,
      kind: sess.kind,
      charterType: sess.charterType,
      title: sess.title,
      outcome: outcomeLabel,
      physicalBallots,
      eligibleCount: activeEligible,
      lobbyCount: (sess.lobbyEvents && sess.lobbyEvents.length) || 0,
      urnPos
    };

    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o) continue;
      if (o.voteSessionId === sess.id || o.voteStage > 0) {
        o.voteSessionId = 0;
        o.voteStage = 0;
        o.voteChoiceLabel = '';
        o._voteUrnTicks = 0;
        o._voteLobbiedBy = 0;
        o._voteLobbyNudge = 0;
        o._voteLobbyCandidateId = 0;
      }
      if (o.isPresidingOnDais) {
        o.isPresidingOnDais = false;
        o.facingX = 0;
        o.facingY = 1;
      }
      if (o._mootSeatedSessionId === sess.id) {
        o._mootSeatedSessionId = 0;
        o._mootSeatedX = -1;
        o._mootSeatedY = -1;
      }
    }
    this.activeVoteSession = null;
    this.lightDirty = true;
    return this.lastMootSummary;
  },

  evaluateCouncilElections(npcs = null, log = null, forceReason = '', options = null) {
    const roster = npcs || this._npcsRef;
    if (!roster || roster.length === 0) return null;
    const minDay = (Sim.CONFIG && Sim.CONFIG.COUNCIL_MIN_DAY) || 6;
    if (this.day < minDay) return null;

    const c = this.council || (this.council = this.createCouncilState());
    const freePool = [];
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (this.isCouncilOfficialEligible(n)) freePool.push(n);
    }

    const minAdults = (Sim.CONFIG && Sim.CONFIG.COUNCIL_MIN_ADULTS) || 7;
    if (!c.formed && freePool.length < minAdults) return null;
    if (c.formed && freePool.length < 3) return null;

    const curReeve = this.getCouncilOfficial('reeve', roster);
    let curWarden = this.getCouncilOfficial('warden', roster);
    let curSteward = this.getCouncilOfficial('steward', roster);
    if (curWarden && curReeve && curWarden.id === curReeve.id) curWarden = null;
    if (curSteward && ((curReeve && curSteward.id === curReeve.id) || (curWarden && curSteward.id === curWarden.id))) {
      curSteward = null;
    }

    const termDays = (Sim.CONFIG && Sim.CONFIG.COUNCIL_TERM_DAYS) || 15;
    const fullTermDue = !c.formed || this.day >= c.nextElectionDay || forceReason === 'full_term';
    const hasVacancy = c.formed && (!curReeve || !curWarden || !curSteward);
    if (!fullTermDue && !hasVacancy) return null;

    const highFear = this.isHighVillageAnxiety(roster) ||
      (this.activeCases && this.activeCases.length > 0) ||
      this.exileAlertTimer > 0 ||
      ((this.stats.murders || 0) + (this.stats.thefts || 0)) >= 4;

    if (!(options && options.immediate)) {
      if (this.hasCompletedMootHall && !this.hasCompletedMootHall() && this.day < 10) {
        return null;
      }
      return this.openVoteSession({
        kind: 'election',
        fullTermDue,
        highFear,
        forceReason,
        title: fullTermDue ? 'Hearth Elections' : 'Council By-Election'
      }, roster, log);
    }

    const scoreCandidate = (cand, seat) => {
      let sc = cand.getStage() === 'Elder' ? 1.2 : 0.45;
      let trustSum = 0;
      for (let vi = 0; vi < freePool.length; vi++) {
        const voter = freePool[vi];
        if (voter === cand) continue;
        let vt = voter.getTrust ? voter.getTrust(cand.id) : 0;
        if (Sim.getTraitCompatibilityDelta) vt += Sim.getTraitCompatibilityDelta(voter, cand) * 4.0;
        if (voter.isClanmateOf && voter.isClanmateOf(cand)) vt += 0.35;
        trustSum += vt;
      }
      const avgTrust = freePool.length > 1 ? (trustSum / (freePool.length - 1)) : 0;
      sc += avgTrust * 6.2 + trustSum * 0.42;

      if (cand.hasTrait('silver_tongued')) sc += 4.6;
      if (cand.calling === 'Drifter') sc -= 2.0;
      if ((cand.witnessedThefts || 0) >= 2 || (cand.caughtTheftTimer || 0) > 0) sc -= 2.6;
      if (cand.exposedDarkTraits && cand.exposedDarkTraits.length > 0) {
        sc -= 6.5;
        if (cand.exposedDarkTraits.indexOf('bloodthirsty') !== -1 ||
            cand.exposedDarkTraits.indexOf('pyromaniac') !== -1) {
          sc -= 4.0;
        }
      }

      if (seat === 'reeve') {
        if (cand.calling === 'Hearth Priest') sc += 2.3;
        else if (cand.calling === 'Watchman') sc += 1.65;
        else if (cand.calling === 'Mason' || cand.calling === 'Healer') sc += 1.45;
        if (highFear) {
          if (cand.hasTrait('inquisitor') || cand.hasTrait('iron_hide') ||
              cand.hasTrait('vengeful') || cand.hasTrait('cold_blooded') || cand.hasTrait('zealot')) {
            sc += 2.45;
          }
        } else {
          if (cand.hasTrait('peacemaker') || cand.hasTrait('caretaker') || cand.hasTrait('master_mason')) {
            sc += 2.15;
          }
        }
      } else if (seat === 'warden') {
        if (cand.calling === 'Watchman') sc += 3.4;
        if (cand.hasTrait('inquisitor')) sc += 2.1;
        if (cand.hasTrait('iron_hide') || cand.hasTrait('brawler') || cand.hasTrait('loyal')) sc += 1.5;
        if (cand.hasTrait('coward') || cand.hasTrait('pacifist')) sc -= 2.8;
      } else if (seat === 'steward') {
        if (cand.calling === 'Mason') sc += 2.8;
        else if (cand.calling === 'Provisioner') sc += 2.5;
        else if (cand.calling === 'Grove Tender') sc += 2.0;
        if (cand.hasTrait('master_mason') || cand.hasTrait('smokemaster') || cand.hasTrait('workaholic')) sc += 1.85;
        if (cand.hasTrait('slothful')) sc -= 2.3;
      }
      return sc;
    };

    const pickWinner = (seat, takenIdA = 0, takenIdB = 0) => {
      let hasNonSleuth = false;
      if (seat === 'warden') {
        for (let i = 0; i < freePool.length; i++) {
          const c0 = freePool[i];
          if (c0.id !== takenIdA && c0.id !== takenIdB && c0.geniusRole !== 'Sleuth') {
            hasNonSleuth = true;
            break;
          }
        }
      }
      let best = null;
      let bestSc = -99999;
      for (let i = 0; i < freePool.length; i++) {
        const cand = freePool[i];
        if (cand.id === takenIdA || cand.id === takenIdB) continue;
        if (seat === 'warden' && hasNonSleuth && cand.geniusRole === 'Sleuth') continue;
        const sc = scoreCandidate(cand, seat);
        if (sc > bestSc) {
          bestSc = sc;
          best = cand;
        }
      }
      return best;
    };

    let nextReeve = curReeve;
    let nextWarden = curWarden;
    let nextSteward = curSteward;

    const jorge = (Sim.SpecialAbilities && Sim.SpecialAbilities.findActiveJorgeBathless)
      ? Sim.SpecialAbilities.findActiveJorgeBathless(this, roster)
      : null;
    const forceJorge = Boolean(jorge && this.isCouncilOfficialEligible(jorge));
    if (forceJorge) {
      nextReeve = jorge;
      if (nextWarden && nextWarden.id === jorge.id) nextWarden = pickWinner('warden', jorge.id, nextSteward ? nextSteward.id : 0);
      if (nextSteward && nextSteward.id === jorge.id) nextSteward = pickWinner('steward', jorge.id, nextWarden ? nextWarden.id : 0);
    } else if (fullTermDue) {
      nextReeve = pickWinner('reeve', 0, 0);
      nextWarden = pickWinner('warden', nextReeve ? nextReeve.id : 0, 0);
      nextSteward = pickWinner('steward', nextReeve ? nextReeve.id : 0, nextWarden ? nextWarden.id : 0);
    } else {
      if (!nextReeve) {
        nextReeve = pickWinner('reeve', nextWarden ? nextWarden.id : 0, nextSteward ? nextSteward.id : 0);
      }
      if (!nextWarden) {
        nextWarden = pickWinner('warden', nextReeve ? nextReeve.id : 0, nextSteward ? nextSteward.id : 0);
      }
      if (!nextSteward) {
        nextSteward = pickWinner('steward', nextReeve ? nextReeve.id : 0, nextWarden ? nextWarden.id : 0);
      }
    }

    if (!nextReeve) return null;

    const prevReeveId = c.reeveId;
    const prevWardenId = c.wardenId;
    const prevStewardId = c.stewardId;

    c.formed = true;
    c.reeveId = nextReeve.id;
    c.wardenId = nextWarden ? nextWarden.id : 0;
    c.stewardId = nextSteward ? nextSteward.id : 0;
    if (nextReeve.isCommonfolk && nextReeve.promoteFromCommonfolk) nextReeve.promoteFromCommonfolk(this, 'elected Mayor', log);
    if (nextWarden && nextWarden.isCommonfolk && nextWarden.promoteFromCommonfolk) nextWarden.promoteFromCommonfolk(this, 'elected Sheriff', log);
    if (nextSteward && nextSteward.isCommonfolk && nextSteward.promoteFromCommonfolk) nextSteward.promoteFromCommonfolk(this, 'elected Treasurer', log);

    const regInfo = this.deriveReeveRegime(nextReeve, highFear);
    c.regime = regInfo.regime;
    c.decree = regInfo.decree;
    c.electionsHeld++;
    this.stats.councilElections = (this.stats.councilElections || 0) + 1;

    if (fullTermDue) {
      c.termNumber++;
      c.lastElectionDay = this.day;
      c.nextElectionDay = this.day + termDays;
      c.lobbyBias.cemetery *= 0.5;
      c.lobbyBias.clemency *= 0.5;
      c.lobbyBias.tavern = (c.lobbyBias.tavern || 0) * 0.5;
      const runnerUp = pickWinner('reeve', nextReeve.id, 0);
      if (runnerUp) runnerUp._lostElectionDay = this.day;
      if (prevReeveId > 0 && prevReeveId !== nextReeve.id && roster[prevReeveId - 1]) {
        roster[prevReeveId - 1]._lostElectionDay = this.day;
      }
      if (prevWardenId > 0 && prevWardenId !== (nextWarden ? nextWarden.id : 0) && roster[prevWardenId - 1]) {
        roster[prevWardenId - 1]._lostElectionDay = this.day;
      }
      if (prevStewardId > 0 && prevStewardId !== (nextSteward ? nextSteward.id : 0) && roster[prevStewardId - 1]) {
        roster[prevStewardId - 1]._lostElectionDay = this.day;
      }
    }

    if (nextReeve.id !== prevReeveId && nextReeve.addJournal) {
      nextReeve.addJournal(this, `Elected Town Mayor (${c.regime})`);
      if (nextReeve.say) nextReeve.say(`As Mayor, I decree: ${c.regime}!`, 'eureka', true, 'Elected to the Village Council!');
    }
    if (nextWarden && nextWarden.id !== prevWardenId && nextWarden.addJournal) {
      nextWarden.addJournal(this, 'Elected Town Sheriff');
    }
    if (nextSteward && nextSteward.id !== prevStewardId && nextSteward.addJournal) {
      nextSteward.addJournal(this, 'Elected Town Treasurer');
    }

    const darkTraits = [];
    if (nextReeve.hasTrait('bloodthirsty')) darkTraits.push('bloodthirsty');
    if (nextReeve.hasTrait('covetous')) darkTraits.push('covetous');
    if (nextReeve.hasTrait('pyromaniac')) darkTraits.push('pyromaniac');

    if (Sim.Logger) {
      Sim.Logger.record('COUNCIL', `${fullTermDue ? 'Hearth Election' : 'Emergency By-Election'} seated Mayor ${nextReeve.name} [${c.regime}], Sheriff ${nextWarden ? nextWarden.name : 'None'}, Treasurer ${nextSteward ? nextSteward.name : 'None'}`, {
        subtype: fullTermDue ? 'election' : 'by_election',
        termNumber: c.termNumber,
        voters: freePool.length,
        highFear,
        regime: c.regime,
        decree: c.decree,
        reeve: nextReeve.name,
        reeveId: nextReeve.id,
        reeveCalling: nextReeve.calling,
        reeveTraits: nextReeve.traits ? [...nextReeve.traits] : [],
        reeveHiddenDarkTraits: darkTraits,
        warden: nextWarden ? nextWarden.name : null,
        wardenId: nextWarden ? nextWarden.id : 0,
        steward: nextSteward ? nextSteward.name : null,
        stewardId: nextSteward ? nextSteward.id : 0,
        nextElectionDay: c.nextElectionDay
      }, this);
    }

    const emitLog = log || this.log;
    if (emitLog) {
      if (fullTermDue) {
        emitLog(
          `HEARTH ELECTION (Term ${c.termNumber})! The clan elected Mayor ${nextReeve.name} (${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(nextReeve.calling) : nextReeve.calling}, ${c.regime}), Sheriff ${nextWarden ? nextWarden.name : '—'} & Treasurer ${nextSteward ? nextSteward.name : '—'}!`,
          'drama',
          { pos: [nextReeve.x, nextReeve.y], npcId: nextReeve.id }
        );
      } else {
        emitLog(
          `COUNCIL BY-ELECTION! Seated Mayor ${nextReeve.name} (${c.regime}), Sheriff ${nextWarden ? nextWarden.name : '—'} & Treasurer ${nextSteward ? nextSteward.name : '—'} to fill the vacant seat!`,
          'drama',
          { pos: [nextReeve.x, nextReeve.y], npcId: nextReeve.id }
        );
      }
    }
    return c;
  },

  // v1.2.2: Self-Dealing officials (homewrecker / bloodthirsty / silver-tongued + dark) quietly pardon imprisoned kin or partners
  stepSelfDealingPardons(roster, emitLog = null) {
    const c = this.council;
    if (!c || !c.formed || !this.gaol) return false;
    if ((this.day - (c.lastCorruptPardonDay || -10)) < 3) return false;
    const inmates = this.getActiveInmates(roster);
    if (inmates.length === 0) return false;

    for (let si = 0; si < 2; si++) {
      const off = this.getCouncilOfficial(si === 0 ? 'reeve' : 'warden', roster);
      if (!off) continue;
      const corr = this.getOfficialCorruption(off);
      if (!corr.selfDealing) continue;
      // Self-Serving Reeves already run the classic Reeve's Pardon path
      if (si === 0 && c.regime === 'Self-Serving') continue;

      for (let i = 0; i < inmates.length; i++) {
        const inm = inmates[i];
        if (!inm || inm === off) continue;
        const isKin = off.partnerId === inm.id || (off.isCloseKin && off.isCloseKin(inm));
        if (!isKin) continue;

        c.lastCorruptPardonDay = this.day;
        c.pardonsIssued = (c.pardonsIssued || 0) + 1;
        this.stats.councilPardons = (this.stats.councilPardons || 0) + 1;
        this.stats.corruptRulings = (this.stats.corruptRulings || 0) + 1;
        const crime = inm.jailReason || 'village crimes';
        inm.isImprisoned = false;
        inm.jailTicksRemaining = 0;
        inm.jailTotalTicks = 0;
        inm.witnessedThefts = 0;
        inm.caughtTheftTimer = 0;
        inm.confiscatedTool = 'none';
        if (this.gaol.doorX >= 0) {
          for (let di = 0; di < 4; di++) {
            const nx = this.gaol.doorX + (di === 0 ? 1 : (di === 1 ? -1 : 0));
            const ny = this.gaol.doorY + (di === 2 ? 1 : (di === 3 ? -1 : 0));
            if (this.inBounds(nx, ny) && !this.grid[ny][nx].isIndoors && this.grid[ny][nx].type.walkable) {
              inm.x = nx; inm.y = ny; inm.rx = nx; inm.ry = ny;
              break;
            }
          }
        }
        if (c.lobbyBias && c.lobbyBias.inmatePardonBias) delete c.lobbyBias.inmatePardonBias[inm.id];
        inm.action = `Quietly pardoned by kin ${off.name}`;
        if (inm.addJournal) inm.addJournal(this, `Released from the Town Jail by a corrupt pardon from ${off.name}`);
        this._estateResCacheTick = -1;

        let outraged = 0;
        for (let k = 0; k < roster.length; k++) {
          const o = roster[k];
          if (!o || !o.alive || o.isOffMap || o === off || o === inm || o.getStage() === 'Child') continue;
          const wronged = (o.getTrust ? o.getTrust(inm.id) : 0) <= -0.30;
          const isLaw = o.calling === 'Watchman' || (o.hasTrait && o.hasTrait('inquisitor'));
          if (wronged || isLaw) {
            o.adjustTrust(off.id, -0.45);
            outraged++;
          }
        }
        const offTitle = this.getCouncilTitle(off.id) || 'Councilor';
        if (Sim.Logger) {
          Sim.Logger.record('COUNCIL', `Self-Dealing ${Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(offTitle) : offTitle} ${off.name} corruptly pardoned kin ${inm.name} from the Town Jail (outraged=${outraged})`, {
            subtype: 'corrupt_pardon',
            official: off.name,
            officialId: off.id,
            officialTitle: offTitle,
            pardoned: inm.name,
            pardonedId: inm.id,
            originalCrime: crime,
            outragedCount: outraged,
            pos: [inm.x, inm.y]
          }, this);
        }
        if (emitLog) {
          emitLog(
            `CORRUPT PARDON! ${Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(offTitle) : offTitle} ${off.name} unlocked the Town Jail for kin ${inm.name}—outraging ${outraged} villagers!`,
            'crime',
            { pos: [inm.x, inm.y], npcId: off.id }
          );
        }
        return true;
      }
    }
    return false;
  },

  stepCouncilDecrees(npcs = null, log = null) {
    const roster = npcs || this._npcsRef;
    if (!roster || roster.length === 0) return;
    const emitLog = log || this.log;

    // 1. Check initial formation or emergency seat vacancies
    if (!this.council || !this.council.formed ||
        !this.getCouncilOfficial('reeve', roster) ||
        !this.getCouncilOfficial('warden', roster) ||
        !this.getCouncilOfficial('steward', roster)) {
      this.evaluateCouncilElections(roster, emitLog);
    }
    if (!this.council || !this.council.formed) return;

    const c = this.council;
    const reeve = this.getCouncilOfficial('reeve', roster);
    this.pruneCouncilDockets(roster);
    if (reeve) this.stepSelfDealingPardons(roster, emitLog);
    if (!reeve) return;

    // 2. Corrupt 'Self-Serving' Reeve Powers: Controversial Pardons & "Hearth Tithe" Ration Skimming!
    if (c.regime === 'Self-Serving') {
      // 2a. Reeve's Pardon for imprisoned kin, high-trust friend, or bribed target!
      if ((this.day - (c.lastPardonDay || -10)) >= 3) {
        const inmates = this.getActiveInmates(roster);
        let favored = null;
        let pardonReason = '';
        for (let i = 0; i < inmates.length; i++) {
          const inm = inmates[i];
          if (!inm || inm === reeve) continue;
          const isKin = (reeve.isCloseKin && reeve.isCloseKin(inm)) || reeve.partnerId === inm.id;
          const tr = reeve.getTrust ? reeve.getTrust(inm.id) : 0;
          const lobbyPardon = (c.lobbyBias && c.lobbyBias.inmatePardonBias && c.lobbyBias.inmatePardonBias[inm.id]) || 0;
          if (isKin || tr >= 0.35 || lobbyPardon >= 1.4) {
            favored = inm;
            pardonReason = isKin ? 'close kin' : (lobbyPardon >= 1.4 ? 'bribed clemency petition' : 'personal crony');
            break;
          }
        }

        if (favored) {
          c.lastPardonDay = this.day;
          c.pardonsIssued++;
          this.stats.councilPardons = (this.stats.councilPardons || 0) + 1;
          if (c.lobbyBias && c.lobbyBias.inmatePardonBias) {
            c.lobbyBias.inmatePardonBias[favored.id] = 0;
          }

          favored.isImprisoned = false;
          favored.jailTicksRemaining = 0;
          favored.jailTotalTicks = 0;
          favored.witnessedThefts = 0;
          favored.caughtTheftTimer = 0;
          if (favored.confiscatedTool && favored.confiscatedTool !== 'none' && !(favored.priorMurderConvictions > 0)) {
            favored.tool = favored.confiscatedTool;
          }
          favored.confiscatedTool = 'none';

          if (this.gaol && this.gaol.doorX >= 0) {
            const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
            for (let di = 0; di < 4; di++) {
              const nx = this.gaol.doorX + dirs[di][0];
              const ny = this.gaol.doorY + dirs[di][1];
              if (this.inBounds(nx, ny) && !this.grid[ny][nx].isIndoors && this.grid[ny][nx].type.walkable) {
                favored.x = nx;
                favored.y = ny;
                favored.rx = nx;
                favored.ry = ny;
                break;
              }
            }
          }
          favored.action = `Pardoned from Town Jail by Mayor ${reeve.name}`;
          if (favored.adjustTrust) favored.adjustTrust(reeve.id, 0.45);
          if (favored.addJournal) favored.addJournal(this, `Granted a Mayor's Pardon by ${reeve.name} (${pardonReason})`);
          if (favored.say) favored.say(`Mayor ${reeve.name} unlocked my cell! Perks of knowing people.`, 'eureka', true);
          this._estateResCacheTick = -1;

          // Outrage victim kin, Watchmen & Inquisitors (-0.65 trust toward corrupt Reeve!)
          let outraged = 0;
          for (let i = 0; i < roster.length; i++) {
            const o = roster[i];
            if (!o || !o.alive || o.isOffMap || o === reeve || o === favored || o.getStage() === 'Child') continue;
            const hatesConvict = (o.getTrust ? o.getTrust(favored.id) : 0) <= -0.30;
            const isLaw = o.calling === 'Watchman' || (o.hasTrait && (o.hasTrait('inquisitor') || o.hasTrait('zealot')));
            if (hatesConvict || isLaw) {
              if (o.adjustTrust) o.adjustTrust(reeve.id, -0.65);
              outraged++;
              if (outraged <= 2 && o.say) {
                o.say(`Corrupt Mayor ${reeve.name} pardoned ${favored.name}!!`, 'danger', true, 'Outraged by a corrupt Mayor pardon!');
              }
            }
          }

          if (Sim.Logger) {
            Sim.Logger.record('COUNCIL', `Self-Serving Mayor ${reeve.name} issued Mayor's Pardon freeing ${favored.name} (${pardonReason}, outraged=${outraged})`, {
              subtype: 'reeve_pardon',
              reeve: reeve.name,
              reeveId: reeve.id,
              pardoned: favored.name,
              pardonedId: favored.id,
              originalCrime: favored.jailReason,
              pardonReason,
              outragedCount: outraged,
              pos: [favored.x, favored.y]
            }, this);
          }

          if (emitLog) {
            emitLog(
              `MAYOR'S PARDON! Corrupt Mayor ${reeve.name} pardoned ${favored.name} (${pardonReason}) out of the Town Jail—outraging ${outraged} villagers!`,
              'crime',
              { pos: [favored.x, favored.y], npcId: reeve.id }
            );
          }
        }
      }

      // 2b. "Hearth Tithe" Ration Skimming from village granaries!
      if ((this.day - (c.lastTitheDay || -10)) >= 2 &&
          ((this.stats.storedRations || 0) + (this.stats.storedBerries || 0) + (this.stats.storedGrain || 0) + (this.stats.storedMeat || 0)) >= 8 &&
          reeve.freeCarrySpace && reeve.freeCarrySpace() >= 1 && !reeve.isSleeping) {
        const T = Sim.CONFIG.TILES;
        const reeveEst = reeve.homeRoomId > 0 ? this.getEstateIdForRoom(reeve.homeRoomId) : 0;
        let skimmedTile = null;
        let sx = -1;
        let sy = -1;
        const stores = this._storageTiles || [];
        for (let si = 0; si < stores.length; si++) {
          const x = stores[si].x;
          const y = stores[si].y;
          if (x < 1 || y < 1 || x >= this.w - 1 || y >= this.h - 1) continue;
          const tile = this.grid[y][x];
          if (!tile || tile.onFire || (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE) || !tile.storage) continue;
          const stEdible = Sim.NPCHelpers && Sim.NPCHelpers.countEdibleFood
            ? Sim.NPCHelpers.countEdibleFood(tile.storage)
            : (tile.storage.rations + tile.storage.berries);
          if (stEdible < 2) continue;
          if (tile.storage.ownerId === reeve.id) continue;
          const stEst = tile.roomId > 0 ? this.getEstateIdForRoom(tile.roomId) : this.getLotEstateAt(x, y);
          if (reeveEst > 0 && stEst === reeveEst) continue;
          skimmedTile = tile;
          sx = x;
          sy = y;
          break;
        }

        if (skimmedTile) {
          let item = 'ration';
          if ((skimmedTile.storage.smokedMeat || 0) > 0) {
            skimmedTile.storage.smokedMeat--;
            reeve.inventory.smokedMeat = (reeve.inventory.smokedMeat || 0) + 1;
            item = 'smoked meat';
          } else if ((skimmedTile.storage.grain || 0) > 0) {
            skimmedTile.storage.grain--;
            reeve.inventory.grain = (reeve.inventory.grain || 0) + 1;
            item = 'cured grain';
          } else if (skimmedTile.storage.rations > 0) {
            skimmedTile.storage.rations--;
            reeve.inventory.rations++;
          } else {
            skimmedTile.storage.berries--;
            reeve.inventory.berries++;
            item = 'berries';
          }
          c.lastTitheDay = this.day;
          c.tithesSkimmed++;
          this.stats.councilTithes = (this.stats.councilTithes || 0) + 1;
          reeve.action = 'Collecting Hearth Tithe ration';
          if (reeve.say && Math.random() < 0.55) {
            reeve.say('A modest Hearth Tithe for the Mayor\'s... "expenses."', 'social', false);
          }
          if (Sim.Logger) {
            Sim.Logger.record('COUNCIL', `Self-Serving Mayor ${reeve.name} skimmed 1 ${item} as a Hearth Tithe at (${sx},${sy})`, {
              subtype: 'hearth_tithe',
              reeve: reeve.name,
              reeveId: reeve.id,
              item,
              pos: [sx, sy]
            }, this);
          }
        }
      }
    }
  },

  formatFeudSideLabel(sideId, roster = null) {
    const id = sideId | 0;
    const list = roster || this._npcsRef || [];
    if (id >= 1000) {
      const npc = list[id - 1001] || null;
      const who = (npc && npc.name) ? npc.name : 'an unhoused encroacher';
      return {
        isHomeless: true,
        name: who,
        shortLabel: who,
        label: (npc && npc.name) ? `${npc.name} (unhoused encroacher)` : 'an unhoused encroacher'
      };
    }
    const info = (id > 0 && this.getEstateResidentsInfo) ? this.getEstateResidentsInfo(id, list) : null;
    const name = (info && info.leadOwnerName) || (this.estateHistory && this.estateHistory[id] && this.estateHistory[id].lastOwnerNames) || '';
    const estDisp = (id > 0 && this.getEstateDisplayName) ? this.getEstateDisplayName(id, list) : `Estate #${id}`;
    return {
      isHomeless: false,
      name: name || estDisp,
      shortLabel: estDisp,
      label: estDisp
    };
  },

  getFeudPairKey(estA, estB) {
    if (!estA || !estB || estA === estB) return '';
    return estA < estB ? `${estA}:${estB}` : `${estB}:${estA}`;
  },

  recordSevereFeudEscalation(estA, estB) {
    const key = this.getFeudPairKey(estA, estB);
    if (!key || !this.feudPairs) return;
    if (this.feudPairs[key] !== undefined) {
      this.feudPairs[key] = this.day;
      this._dangerForecastTick = -999;
    }
  },

  coolEstateFeudPair(ea, eb, reason = 'cooled', mediator = null, npcs = null, log = null) {
    const key = this.getFeudPairKey(ea, eb);
    if (!key || !this.feudPairs || this.feudPairs[key] === undefined) return false;
    delete this.feudPairs[key];
    this._estateResCacheTick = -999;
    this._dangerForecastTick = -999;

    const roster = npcs || this._npcsRef || [];
    const resA = [];
    const resB = [];
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      const oe = (o.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(o.homeRoomId) : 0;
      const side = oe > 0 ? oe : (1000 + o.id);
      if (side === ea) resA.push(o);
      else if (side === eb) resB.push(o);
    }

    const trustFloor = reason === 'mediated' ? -0.10 : -0.18;
    for (let a = 0; a < resA.length; a++) {
      const ra = resA[a];
      for (let b = 0; b < resB.length; b++) {
        const rb = resB[b];
        if (ra.turfFeuds) delete ra.turfFeuds[rb.id];
        if (rb.turfFeuds) delete rb.turfFeuds[ra.id];
        if (ra.vendettaTargetId !== rb.id && ra.getTrust(rb.id) < trustFloor) {
          ra.trust[rb.id] = reason === 'mediated'
            ? Math.min(0.25, Math.max(trustFloor, ra.getTrust(rb.id) + 0.30))
            : trustFloor;
        }
        if (rb.vendettaTargetId !== ra.id && rb.getTrust(ra.id) < trustFloor) {
          rb.trust[ra.id] = reason === 'mediated'
            ? Math.min(0.25, Math.max(trustFloor, rb.getTrust(ra.id) + 0.30))
            : trustFloor;
        }
        this.recordBrawlTruce(ra, rb, 360);
      }
      ra._hasFeudEstates = false;
      ra._feudEst0 = 0; ra._feudEst1 = 0; ra._feudEst2 = 0; ra._feudEst3 = 0;
    }
    for (let b = 0; b < resB.length; b++) {
      const rb = resB[b];
      rb._hasFeudEstates = false;
      rb._feudEst0 = 0; rb._feudEst1 = 0; rb._feudEst2 = 0; rb._feudEst3 = 0;
    }

    const sideA = this.formatFeudSideLabel(ea, roster);
    const sideB = this.formatFeudSideLabel(eb, roster);
    const nameA = sideA.name;
    const nameB = sideB.name;

    // v2.4.0d: Resolving a turf feud can awaken [Turf-Builder] ambition in an involved adult owner
    const feudOwners = [resA[0], resB[0]];
    for (let fi = 0; fi < feudOwners.length; fi++) {
      const fo = feudOwners[fi];
      if (fo && fo.alive && fo.getStage && fo.getStage() !== 'Child' && !fo.hasTrait('turf_builder') && Math.random() < 0.22) {
        fo.addTrait('turf_builder', this, 'Turf feud awakened [Turf-Builder] ambition');
        break;
      }
    }

    if (Sim.Logger) {
      const logMsg = reason === 'mediated'
        ? `${mediator ? mediator.name : 'Peacemaker'} mediated truce ending feud between ${sideA.label} and ${sideB.label}`
        : (reason === 'marriage_truce'
          ? `${mediator ? mediator.name : 'Newlyweds'} forged a cross-Clan marriage truce ending feud between ${sideA.label} and ${sideB.label}`
          : `Turf feud cooled naturally after ${Sim.CONFIG.FEUD_COOL_DAYS || 18} days of peace between ${sideA.label} and ${sideB.label}`);
      const sub = reason === 'mediated' ? 'peacemaker_mediation' : (reason === 'marriage_truce' ? 'marriage_truce' : 'feud_cooled');
      Sim.Logger.record('TERRITORY_DISPUTE', logMsg, {
        subtype: sub,
        estateA: ea >= 1000 ? 0 : ea,
        estateB: eb >= 1000 ? 0 : eb,
        mediator: mediator ? mediator.name : null,
        mediatorId: mediator ? mediator.id : 0,
        day: this.day
      }, this);
    }
    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog && (reason === 'mediated' || reason === 'marriage_truce') && mediator) {
      const estAObj = ea < 1000 ? this.getEstateById(ea) : null;
      const px = estAObj ? ((estAObj.minX + estAObj.maxX) >> 1) : mediator.x;
      const py = estAObj ? ((estAObj.minY + estAObj.maxY) >> 1) : mediator.y;
      let medVigId = 0;
      if (reason === 'mediated' && Sim.Meta) Sim.Meta.discover('milestone_peacemaker_truce', { world: this });
      if (reason === 'mediated' && Sim.DVR && Sim.DVR.recordVignette) {
        const mv = Sim.DVR.recordVignette(this, {
          category: 'peacemaker_mediation',
          headline: `Feud Truce: ${nameA} & ${nameB}`,
          x: px,
          y: py,
          actor: mediator,
          target: resA[0] || resB[0] || null,
          verdict: 'FEUD TRUCE'
        });
        if (mv) medVigId = mv.id;
      }
      emitLog(
        reason === 'marriage_truce'
          ? `MARRIAGE TRUCE! Cross-Clan bond involving ${mediator.name} ended the turf feud between ${sideA.label} and ${sideB.label}!`
          : `PEACE MEDIATION! ${mediator.name} settled the long turf feud between ${sideA.label} and ${sideB.label}!`,
        reason === 'marriage_truce' ? 'life' : 'drama',
        { pos: [px, py], npcId: mediator.id, vignetteId: medVigId }
      );
    }
    return true;
  },

  pruneGhostFeudPairs(npcs = null) {
    if (!this.feudPairs) return 0;
    const roster = npcs || this._npcsRef;
    const coolDays = Sim.CONFIG.FEUD_COOL_DAYS || 18;
    let pruned = 0;
    for (const key in this.feudPairs) {
      const sep = key.indexOf(':');
      const ea = sep > 0 ? Number(key.slice(0, sep)) : 0;
      const eb = sep > 0 ? Number(key.slice(sep + 1)) : 0;
      const lastDay = this.feudPairs[key];
      const ra = (ea > 0 && ea < 1000) ? this.getEstateResidentsInfo(ea, roster) : null;
      const rb = (eb > 0 && eb < 1000) ? this.getEstateResidentsInfo(eb, roster) : null;
      const ghost = (ea < 1000 && (!ra || ra.isAbandoned)) || (eb < 1000 && (!rb || rb.isAbandoned));
      const cooled = lastDay !== undefined && (this.day - lastDay) >= coolDays;
      if (ghost || cooled) {
        if (cooled && !ghost) {
          this.coolEstateFeudPair(ea, eb, 'cooled', null, roster, null);
        } else {
          delete this.feudPairs[key];
        }
        pruned++;
      }
    }
    if (pruned > 0) {
      this._estateResCacheTick = -999;
      this._dangerForecastTick = -999;
    }
    return pruned;
  },

  updateClanCenters(npcs) {
    if (!npcs) return;
    this._npcsRef = npcs;
    if (this.tickCount - this._lastClanCenterTick < 15 && this._clanCenterCount > 0) return;
    this._lastClanCenterTick = this.tickCount;

    const T = Sim.CONFIG.TILES;
    const cxArr = this._clanCenterX;
    const cyArr = this._clanCenterY;
    let cnt = 0;

    // 1. All enclosed village rooms (occupied by non-exiled villagers, or unoccupied village cottages near clan)
    for (let r = 0; r < this.rooms.length && cnt < 96; r++) {
      const rm = this.rooms[r];
      let exileOnlyOwner = false;
      let hasClanResident = false;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o.alive || o.homeRoomId !== rm.id) continue;
        if (o.isExiled) exileOnlyOwner = true;
        else { hasClanResident = true; break; }
      }
      if (hasClanResident || !exileOnlyOwner) {
        cxArr[cnt] = rm.cx;
        cyArr[cnt] = rm.cy;
        cnt++;
      }
    }

    // 2. Non-exiled villagers' active town hearths / campfires
    for (let i = 0; i < npcs.length && cnt < 126; i++) {
      const o = npcs[i];
      if (!o.alive || o.isExiled || o.getStage() === 'Child') continue;
      const hx = o.homeRoomId > 0 ? o.houseX : o.homeX;
      const hy = o.homeRoomId > 0 ? o.houseY : o.homeY;
      if (!this.inBounds(hx, hy)) continue;
      const ht = this.grid[hy][hx];
      const isTownAnchor = o.homeRoomId > 0 || ht.type === T.HEARTH || ht.type === T.CAMPFIRE;
      if (!isTownAnchor) continue;

      let dup = false;
      for (let k = 0; k < cnt; k++) {
        if (Math.abs(cxArr[k] - hx) + Math.abs(cyArr[k] - hy) <= 3) { dup = true; break; }
      }
      if (!dup) {
        cxArr[cnt] = hx;
        cyArr[cnt] = hy;
        cnt++;
      }
    }

    this._clanCenterCount = cnt;
  },

  minDistToClanTown(x, y, npcs = null) {
    if (npcs || this._npcsRef) {
      this.updateClanCenters(npcs || this._npcsRef);
    }
    const cnt = this._clanCenterCount;
    if (cnt === 0) return 999;
    const cxArr = this._clanCenterX;
    const cyArr = this._clanCenterY;
    let bestD2 = 999999;
    for (let i = 0; i < cnt; i++) {
      const dx = x - cxArr[i];
      const dy = y - cyArr[i];
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) bestD2 = d2;
    }
    return Math.sqrt(bestD2);
  },

  recordBrawlTruce(npcA, npcB, durationTicks = 300) {
    if (!npcA || !npcB || npcA === npcB) return;
    const minId = Math.min(npcA.id, npcB.id);
    const maxId = Math.max(npcA.id, npcB.id);
    const exp = this.tickCount + durationTicks;
    this.brawlTruceUntil[`n:${minId}:${maxId}`] = exp;

    const estA = npcA.homeRoomId > 0 ? this.getEstateIdForRoom(npcA.homeRoomId) : 0;
    const estB = npcB.homeRoomId > 0 ? this.getEstateIdForRoom(npcB.homeRoomId) : 0;
    if (estA > 0 && estB > 0 && estA !== estB) {
      const minE = Math.min(estA, estB);
      const maxE = Math.max(estA, estB);
      this.brawlTruceUntil[`e:${minE}:${maxE}`] = exp;
    }
  },

  isOnBrawlTruce(npcA, npcB) {
    if (!npcA || !npcB || npcA === npcB) return false;
    const minId = Math.min(npcA.id, npcB.id);
    const maxId = Math.max(npcA.id, npcB.id);
    const pairExp = this.brawlTruceUntil[`n:${minId}:${maxId}`] || 0;
    if (pairExp > this.tickCount) return true;

    const estA = npcA.homeRoomId > 0 ? this.getEstateIdForRoom(npcA.homeRoomId) : 0;
    const estB = npcB.homeRoomId > 0 ? this.getEstateIdForRoom(npcB.homeRoomId) : 0;
    if (estA > 0 && estB > 0 && estA !== estB) {
      const minE = Math.min(estA, estB);
      const maxE = Math.max(estA, estB);
      const estExp = this.brawlTruceUntil[`e:${minE}:${maxE}`] || 0;
      if (estExp > this.tickCount) return true;
    }
    return false;
  },

  getClanById(id) {
    return (id > 0 && this._clanById) ? (this._clanById[id] || null) : null;
  },

  countActiveClans(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    const seen = Object.create(null);
    let count = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || !n.clanId || n.clanId <= 0) continue;
      if (!seen[n.clanId] && this.getClanById(n.clanId)) {
        seen[n.clanId] = 1;
        count++;
      }
    }
    return count;
  },

  countClanLivingAdults(clanId, npcs = null) {
    if (!clanId || clanId <= 0) return 0;
    const roster = npcs || this._npcsRef || [];
    let count = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.isCondemned) continue;
      if (n.clanId === clanId && n.getStage() !== 'Child') count++;
    }
    return count;
  },

  getClanLeaderNpc(clanId, npcs = null) {
    const clan = this.getClanById(clanId);
    if (!clan) return null;
    const roster = npcs || this._npcsRef || [];
    if (clan.founderId > 0) {
      const f = roster[clan.founderId - 1];
      if (f && f.alive && !f.isOffMap && !f.isExiled && !f.isImprisoned && f.clanId === clanId) {
        return f;
      }
    }
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.clanId !== clanId || n.getStage() === 'Child') continue;
      const eid = n.homeRoomId > 0 ? this.getEstateIdForRoom(n.homeRoomId) : 0;
      const est = eid > 0 ? this.getEstateById(eid) : null;
      const sc = (this.getCouncilTitle(n.id) ? 1000 : 0) + (est ? est.roomCount * 20 : 0) + (n.ageDays || 0);
      if (sc > bestScore) {
        bestScore = sc;
        best = n;
      }
    }
    return best;
  },

  setNpcClan(npc, clanId) {
    if (!npc) return;
    const clan = clanId > 0 ? this.getClanById(clanId) : null;
    npc.clanId = clan ? clan.id : 0;
    npc.faction = clan ? clan.name : null;
    if (clan) {
      this.clearIntraClanFeudsForNpc(npc, clan.id);
    }
  },

  clearIntraClanFeudsForNpc(npc, clanId, npcs = null) {
    if (!npc || !clanId || clanId <= 0) return;
    const roster = npcs || this._npcsRef || [];
    const ea = (npc.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(npc.homeRoomId) : 0;
    for (let i = 0; i < roster.length; i++) {
      const m = roster[i];
      if (!m || m === npc || !m.alive || m.clanId !== clanId) continue;
      if (npc.turfFeuds) delete npc.turfFeuds[m.id];
      if (m.turfFeuds) delete m.turfFeuds[npc.id];
      if (this.feudPairs) {
        const eb = (m.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(m.homeRoomId) : 0;
        const sideA = ea > 0 ? ea : (1000 + npc.id);
        const sideB = eb > 0 ? eb : (1000 + m.id);
        if (sideA !== sideB) {
          const k1 = `${Math.min(sideA, sideB)}:${Math.max(sideA, sideB)}`;
          delete this.feudPairs[k1];
        }
        if (ea > 0 && eb > 0 && ea !== eb) {
          const k2 = `${Math.min(ea, eb)}:${Math.max(ea, eb)}`;
          delete this.feudPairs[k2];
        }
        const k3 = `${Math.min(1000 + npc.id, 1000 + m.id)}:${Math.max(1000 + npc.id, 1000 + m.id)}`;
        delete this.feudPairs[k3];
      }
    }
  },

  getNpcTrustWithClan(npc, clanId, npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let sum = 0;
    let count = 0;
    let minT = 1;
    let maxT = -1;
    for (let i = 0; i < roster.length; i++) {
      const m = roster[i];
      if (!m || m === npc || !m.alive || m.isOffMap || m.isExiled || m.clanId !== clanId) continue;
      const t = npc.getTrust ? npc.getTrust(m.id) : 0;
      sum += t;
      count++;
      if (t < minT) minT = t;
      if (t > maxT) maxT = t;
    }
    return {
      count,
      avgTrust: count > 0 ? sum / count : 0,
      minTrust: count > 0 ? minT : 0,
      maxTrust: count > 0 ? maxT : 0
    };
  },

  createEmergentClan(founder, allyList, npcs = null, log = null, isRival = false, rivalOfClan = null) {
    if (!founder || founder.isExiled || !founder.alive) return null;
    const roster = npcs || this._npcsRef || [];
    const namePool = ['Sunstone Pact', 'Ironhearth Clan', 'Northwatch Pact', 'Frostpine Kin', 'Amberfell Clan'];
    const colorPool = ['#38bdf8', '#f59e0b', '#10b981'];
    const trimPool = ['#e0f2fe', '#fef3c7', '#d1fae5'];
    const usedNames = Object.create(null);
    const usedColors = Object.create(null);
    for (let i = 0; i < this.clans.length; i++) {
      usedNames[this.clans[i].name] = 1;
      usedColors[this.clans[i].color] = 1;
    }
    let clanName = '';
    for (let i = 0; i < namePool.length; i++) {
      if (!usedNames[namePool[i]]) {
        clanName = namePool[i];
        break;
      }
    }
    if (!clanName) clanName = `Hearth of ${founder.name}`;
    let colorIdx = (this.nextClanId - 1) % colorPool.length;
    for (let i = 0; i < colorPool.length; i++) {
      if (!usedColors[colorPool[i]]) {
        colorIdx = i;
        break;
      }
    }
    const clanColor = colorPool[colorIdx];
    const clanTrim = trimPool[colorIdx] || '#f8fafc';

    const clan = {
      id: this.nextClanId++,
      name: clanName,
      color: clanColor,
      trim: clanTrim,
      founderId: founder.id,
      founderName: founder.name,
      foundedDay: this.day,
      isRival: Boolean(isRival)
    };
    this.clans.push(clan);
    this._clanById[clan.id] = clan;
    this._clanFoundCooldownUntilDay = this.day + 2;
    this.stats.clansFounded = (this.stats.clansFounded || 0) + 1;

    const initialMembers = [founder, ...(allyList || [])];
    const seedIds = Object.create(null);
    const seedEstIds = Object.create(null);
    for (let i = 0; i < initialMembers.length; i++) {
      const m = initialMembers[i];
      if (!m || !m.alive || m.isExiled) continue;
      seedIds[m.id] = 1;
      this.setNpcClan(m, clan.id);
      m.addJournal(this, `${m === founder ? 'Founded' : 'Co-founded'} ${clan.name}`);
      if (m.homeRoomId > 0) {
        const eid = this.getEstateIdForRoom(m.homeRoomId);
        if (eid > 0) seedEstIds[eid] = 1;
      }
    }

    const founderEstId = (founder.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(founder.homeRoomId) : 0;
    const memberNames = [];
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled) continue;
      if (o.clanId === 0) {
        const oEst = o.homeRoomId > 0 ? this.getEstateIdForRoom(o.homeRoomId) : 0;
        const parentInClan = o.parentIds && (seedIds[o.parentIds[0]] || seedIds[o.parentIds[1]]);
        const partnerInClan = o.partnerId > 0 && seedIds[o.partnerId];
        if ((oEst > 0 && seedEstIds[oEst]) || parentInClan || partnerInClan) {
          const oTrustF = o.getTrust ? o.getTrust(founder.id) : 0;
          const fTrustO = founder.getTrust ? founder.getTrust(o.id) : 0;
          const hasFeudWithFounder = Boolean(
            (o.turfFeuds && o.turfFeuds[founder.id] !== undefined) ||
            (founder.turfFeuds && founder.turfFeuds[o.id] !== undefined) ||
            (founderEstId > 0 && oEst > 0 && founderEstId !== oEst && founder.hasActiveEstateFeudWith &&
              founder.hasActiveEstateFeudWith(this, founderEstId, oEst))
          );
          if (oTrustF >= -0.15 && fTrustO >= -0.15 && !hasFeudWithFounder) {
            this.setNpcClan(o, clan.id);
          }
        }
      }
      if (o.clanId === clan.id) memberNames.push(o.name);
    }

    if (Sim.Logger) {
      Sim.Logger.record('CLAN', `${founder.name} founded ${isRival ? 'rival ' : ''}Clan "${clan.name}" (${memberNames.length} members)`, {
        subtype: 'clan_founded',
        clanId: clan.id,
        clanName: clan.name,
        color: clan.color,
        founder: founder.name,
        founderId: founder.id,
        isRival: Boolean(isRival),
        rivalOf: rivalOfClan ? rivalOfClan.name : null,
        members: memberNames,
        day: this.day
      }, this);
    }
    const topAlly = (allyList && allyList[0]) || null;
    let clanVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const rivalTxt = isRival && rivalOfClan ? ` vs ${rivalOfClan.name}` : '';
      const cv = Sim.DVR.recordVignette(this, {
        category: 'clan_founded',
        subtype: 'clan_founded',
        subMode: isRival ? 'counter_pact' : 'first_banner',
        badgeText: isRival ? 'COUNTER-PACT' : 'CLAN FOUNDED',
        targetProp: 'clan_banner',
        stageBackdrop: (this.mootEstateId > 0 && this.mootHall) ? 'moot_hall' : 'town_plaza',
        headline: `${isRival ? 'Counter-Pact' : 'Clan Founded'}: ${clan.name}${rivalTxt}`,
        x: founder.x,
        y: founder.y,
        actor: founder,
        target: topAlly,
        clanColor: clan.color,
        clanTrim: clan.trim,
        clanName: clan.name,
        rivalClanName: rivalOfClan ? rivalOfClan.name : '',
        verdict: isRival ? 'COUNTER-PACT FORMED' : 'CLAN FOUNDED'
      });
      if (cv) clanVigId = cv.id;
    }

    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog) {
      const rivalTxt = isRival && rivalOfClan ? ` in opposition to ${rivalOfClan.name}` : '';
      emitLog(
        `CLAN FOUNDED! ${founder.name} & allies formed ${clan.name}${rivalTxt} (${memberNames.length} members)!`,
        'life',
        { pos: [founder.x, founder.y], npcId: founder.id, vignetteId: clanVigId }
      );
    }
    return clan;
  },

  evaluateEmergentClans(npcs = null, log = null) {
    const roster = npcs || this._npcsRef || [];
    if (!roster || roster.length === 0) return;

    // Keep exiled/dead unaligned and inherit living parents' clan for unaligned youths
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n) continue;
      if (!n.alive || n.isExiled) {
        if (n.clanId > 0) this.setNpcClan(n, 0);
        continue;
      }
      if (n.getStage() === 'Child' && n.clanId === 0 && n.parentIds) {
        const p0 = n.parentIds[0] > 0 ? roster[n.parentIds[0] - 1] : null;
        const p1 = n.parentIds[1] > 0 ? roster[n.parentIds[1] - 1] : null;
        const pClan = (p0 && p0.alive && !p0.isExiled && p0.clanId > 0)
          ? p0.clanId
          : ((p1 && p1.alive && !p1.isExiled && p1.clanId > 0) ? p1.clanId : 0);
        if (pClan > 0) this.setNpcClan(n, pClan);
      }
    }

    let activeCount = this.countActiveClans(roster);
    const isWakingSocialHour = (this.hour >= 7.0 && this.hour <= 21.5);
    const canFoundClanNow = isWakingSocialHour && (this.day >= (this._clanFoundCooldownUntilDay || 0));
    let foundedThisPass = false;

    // 1. Organic Clan Founding (cap active clans at 3; waking hours + 2-day stagger cooldown)
    if (canFoundClanNow && activeCount < 3) {
      for (let i = 0; i < roster.length && activeCount < 3 && !foundedThisPass; i++) {
        const founder = roster[i];
        if (!founder || !founder.alive || founder.isOffMap || founder.isExiled || founder.isImprisoned ||
            founder.getStage() === 'Child' || founder.clanId > 0) {
          continue;
        }
        const fEstId = founder.homeRoomId > 0 ? this.getEstateIdForRoom(founder.homeRoomId) : 0;
        const fEst = fEstId > 0 ? this.getEstateById(fEstId) : null;
        const isQualifiedFounder = Boolean(
          (fEst && fEst.roomCount >= 2) ||
          this.getCouncilTitle(founder.id) ||
          founder.geniusRole
        );
        if (!isQualifiedFounder) continue;

        const alliesOutsideRoom = [];
        let hasPartnerAlly = false;
        let hasOtherEstateAlly = false;
        for (let j = 0; j < roster.length; j++) {
          const o = roster[j];
          if (!o || o === founder || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned ||
              o.getStage() === 'Child' || o.clanId > 0) {
            continue;
          }
          const mutual = founder.getTrust(o.id) >= 0.60 && o.getTrust(founder.id) >= 0.60;
          if (!mutual) continue;
          const oEstId = o.homeRoomId > 0 ? this.getEstateIdForRoom(o.homeRoomId) : 0;
          const outsideRoom = o.homeRoomId !== founder.homeRoomId || founder.homeRoomId <= 0;
          if (outsideRoom) {
            alliesOutsideRoom.push(o);
          }
          if (founder.partnerId === o.id) {
            hasPartnerAlly = true;
            if (!outsideRoom) alliesOutsideRoom.push(o);
          } else if (oEstId !== fEstId || oEstId === 0) {
            hasOtherEstateAlly = true;
          }
        }
        const distinctOutsideCount = alliesOutsideRoom.filter((a) => a.homeRoomId !== founder.homeRoomId || founder.homeRoomId <= 0).length;
        if (distinctOutsideCount >= 2 || (hasPartnerAlly && hasOtherEstateAlly)) {
          this.createEmergentClan(founder, alliesOutsideRoom, roster, log, false, null);
          activeCount = this.countActiveClans(roster);
          foundedThisPass = true;
          break;
        }
      }
    }

    // 2. Rival Counter-Clan Bloc Formation (when >= 1 active Clan exists, cap 3; waking hours + 2-day stagger cooldown)
    if (canFoundClanNow && !foundedThisPass && activeCount >= 1 && activeCount < 3) {
      for (let ci = 0; ci < this.clans.length && activeCount < 3 && !foundedThisPass; ci++) {
        const targetClan = this.clans[ci];
        if (!targetClan) continue;
        const hostilePool = [];
        for (let i = 0; i < roster.length; i++) {
          const n = roster[i];
          if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned ||
              n.getStage() === 'Child' || n.clanId > 0) {
            continue;
          }
          const stats = this.getNpcTrustWithClan(n, targetClan.id, roster);
          if (stats.count > 0 && stats.minTrust <= -0.35) {
            hostilePool.push(n);
          }
        }
        let formedRival = false;
        if (hostilePool.length >= 2) {
          for (let a = 0; a < hostilePool.length && activeCount < 3; a++) {
            const f = hostilePool[a];
            if (f.clanId > 0) continue;
            const mates = [];
            for (let b = 0; b < hostilePool.length; b++) {
              const p = hostilePool[b];
              if (p === f || p.clanId > 0) continue;
              const compatAdj = Sim.getTraitCompatibilityDelta ? Sim.getTraitCompatibilityDelta(f, p) * 2.0 : 0;
              if (f.getTrust(p.id) + compatAdj >= 0.55 && p.getTrust(f.id) + compatAdj >= 0.55) {
                mates.push(p);
              }
            }
            if (mates.length >= 1) {
              this.createEmergentClan(f, mates, roster, log, true, targetClan);
              activeCount = this.countActiveClans(roster);
              formedRival = true;
              foundedThisPass = true;
              break;
            }
          }
        }
        if (formedRival || foundedThisPass || activeCount >= 3) continue;

        // v1.4.1: Allow an Unaligned adult heading a >= 2-room estate who holds an active feud or trust <= -0.20 against an existing Clan member
        // plus trust >= 0.40 with at least 1 other Unaligned adult/partner to found a rival counter-Clan.
        for (let a = 0; a < roster.length && activeCount < 3; a++) {
          const f = roster[a];
          if (!f || !f.alive || f.isOffMap || f.isExiled || f.isImprisoned ||
              f.getStage() === 'Child' || f.clanId > 0) {
            continue;
          }
          const fEstId = f.homeRoomId > 0 ? this.getEstateIdForRoom(f.homeRoomId) : 0;
          const fEst = fEstId > 0 ? this.getEstateById(fEstId) : null;
          if (!fEst || fEst.roomCount < 2) continue;

          const stats = this.getNpcTrustWithClan(f, targetClan.id, roster);
          let hasConflictWithTargetClan = stats.count > 0 && stats.minTrust <= -0.20;
          if (!hasConflictWithTargetClan) {
            for (let mi = 0; mi < roster.length; mi++) {
              const m = roster[mi];
              if (!m || !m.alive || m.isOffMap || m.isExiled || m.clanId !== targetClan.id) continue;
              const mEstId = m.homeRoomId > 0 ? this.getEstateIdForRoom(m.homeRoomId) : 0;
              if ((f.turfFeuds && f.turfFeuds[m.id] !== undefined) ||
                  (m.turfFeuds && m.turfFeuds[f.id] !== undefined) ||
                  (fEstId > 0 && mEstId > 0 && f.hasActiveEstateFeudWith &&
                   f.hasActiveEstateFeudWith(this, fEstId, mEstId))) {
                hasConflictWithTargetClan = true;
                break;
              }
            }
          }
          if (!hasConflictWithTargetClan) continue;

          const mates = [];
          for (let b = 0; b < roster.length; b++) {
            const p = roster[b];
            if (!p || p === f || !p.alive || p.isOffMap || p.isExiled || p.isImprisoned ||
                p.getStage() === 'Child' || p.clanId > 0) {
              continue;
            }
            const compatAdj = Sim.getTraitCompatibilityDelta ? Sim.getTraitCompatibilityDelta(f, p) * 2.0 : 0;
            const mutual = (f.getTrust(p.id) + compatAdj >= 0.40 && p.getTrust(f.id) + compatAdj >= 0.40) ||
              (f.partnerId === p.id && f.getTrust(p.id) + compatAdj >= 0.30 && p.getTrust(f.id) + compatAdj >= 0.30);
            if (mutual) mates.push(p);
          }
          if (mates.length >= 1) {
            this.createEmergentClan(f, mates, roster, log, true, targetClan);
            activeCount = this.countActiveClans(roster);
            foundedThisPass = true;
            break;
          }
        }
      }
    }

    // 3. Organic Joining of Unaligned Villagers (trust >= 0.55, no severe grudge <= -0.45, capped at ~55% of adults when pop >= 12)
    if (this.clans.length > 0) {
      let livingVillageAdults = 0;
      const clanAdultCounts = Object.create(null);
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned || o.getStage() === 'Child') continue;
        livingVillageAdults++;
        if (o.clanId > 0) clanAdultCounts[o.clanId] = (clanAdultCounts[o.clanId] || 0) + 1;
      }
      const capActive = livingVillageAdults >= 12;
      const maxVoluntaryAdults = Math.max(4, Math.floor(livingVillageAdults * 0.55));

      for (let i = 0; i < roster.length; i++) {
        const n = roster[i];
        if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned ||
            n.getStage() === 'Child' || n.clanId > 0) {
          continue;
        }
        let bestClan = null;
        let bestScore = -99;
        for (let ci = 0; ci < this.clans.length; ci++) {
          const clan = this.clans[ci];
          if (capActive && (clanAdultCounts[clan.id] || 0) >= maxVoluntaryAdults) continue;
          const ts = this.getNpcTrustWithClan(n, clan.id, roster);
          if (ts.count === 0) continue;
          const clanLeader = this.getClanLeaderNpc ? this.getClanLeaderNpc(clan.id, roster) : null;
          const compatBoost = (clanLeader && Sim.getTraitCompatibilityDelta)
            ? Sim.getTraitCompatibilityDelta(n, clanLeader) * 2.0
            : 0;
          if (ts.maxTrust + compatBoost >= 0.55 && ts.minTrust + compatBoost > -0.45) {
            const sc = ts.maxTrust + ts.avgTrust * 0.5 + compatBoost;
            if (sc > bestScore) {
              bestScore = sc;
              bestClan = clan;
            }
          }
        }
        if (bestClan) {
          this.setNpcClan(n, bestClan.id);
          clanAdultCounts[bestClan.id] = (clanAdultCounts[bestClan.id] || 0) + 1;
          n.addJournal(this, `Joined ${bestClan.name}`);
          for (let k = 0; k < roster.length; k++) {
            const kid = roster[k];
            if (kid && kid.alive && kid.getStage() === 'Child' && kid.clanId === 0 && kid.parentIds &&
                (kid.parentIds[0] === n.id || kid.parentIds[1] === n.id)) {
              this.setNpcClan(kid, bestClan.id);
            }
          }
          if (Sim.Logger) {
            Sim.Logger.record('CLAN', `${n.name} joined ${bestClan.name}`, {
              subtype: 'clan_joined',
              clanId: bestClan.id,
              clanName: bestClan.name,
              npc: n.name,
              npcId: n.id,
              day: this.day
            }, this);
          }
        }
      }
    }

    // 3b. v1.4.2 Delayed Spousal Clan Conversion (when natal Clan drops < 3 living adults OR deep trust >= 0.65 with host Clan leader & no negative trust)
    if (this.clans.length > 0) {
      for (let i = 0; i < roster.length; i++) {
        const n = roster[i];
        if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.isCondemned ||
            n.getStage() === 'Child' || n.clanId <= 0 || n.partnerId <= 0 || n.homeRoomId <= 0) {
          continue;
        }
        const sp = roster[n.partnerId - 1];
        if (!sp || !sp.alive || sp.isOffMap || sp.isExiled || sp.isImprisoned ||
            sp.clanId <= 0 || sp.clanId === n.clanId || sp.homeRoomId <= 0) {
          continue;
        }
        if (!this.areRoomsInSameEstate(n.homeRoomId, sp.homeRoomId)) continue;
        const hostClan = this.getClanById(sp.clanId);
        if (!hostClan) continue;

        const natalAdults = this.countClanLivingAdults(n.clanId, roster);
        const hostLeader = this.getClanLeaderNpc(hostClan.id, roster);
        const hostStats = this.getNpcTrustWithClan(n, hostClan.id, roster);
        const deepLeaderTrust = Boolean(
          hostLeader &&
          n.getTrust(hostLeader.id) >= 0.65 &&
          hostStats.count > 0 &&
          hostStats.minTrust >= 0
        );
        if (natalAdults < 3 || deepLeaderTrust) {
          const prevClan = this.getClanById(n.clanId);
          this.setNpcClan(n, hostClan.id);
          n.addJournal(this, `Adopted spouse ${sp.name}'s Clan (${hostClan.name})`);
          if (Sim.Logger) {
            Sim.Logger.record('CLAN', `${n.name} adopted spouse ${sp.name}'s Clan "${hostClan.name}"`, {
              subtype: 'spouse_clan_adopted',
              fromClanId: prevClan ? prevClan.id : 0,
              fromClanName: prevClan ? prevClan.name : null,
              clanId: hostClan.id,
              clanName: hostClan.name,
              npc: n.name,
              npcId: n.id,
              reason: natalAdults < 3 ? 'natal_clan_dwindled' : 'leader_trust',
              day: this.day
            }, this);
          }
        }
      }
    }

    // 4. v1.4.2 Mega-Clan Schisms
    this.evaluateClanSchisms(roster, log);
  },

  evaluateClanSchisms(npcs = null, log = null) {
    const roster = npcs || this._npcsRef || [];
    if (!roster || roster.length === 0) return false;
    if ((this.day - (this._lastSchismDay || -99)) < 10) return false;
    const activeCount = this.countActiveClans(roster);
    if (activeCount < 1 || activeCount >= 3) return false;

    let livingAdults = 0;
    let alignedAdults = 0;
    const clanAdultCounts = Object.create(null);
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned || o.getStage() === 'Child') continue;
      livingAdults++;
      if (o.clanId > 0 && this.getClanById(o.clanId)) {
        alignedAdults++;
        clanAdultCounts[o.clanId] = (clanAdultCounts[o.clanId] || 0) + 1;
      }
    }
    if (livingAdults < 14 || alignedAdults < 6) return false;

    let domClan = null;
    let domAdults = 0;
    for (let ci = 0; ci < this.clans.length; ci++) {
      const cl = this.clans[ci];
      const cnt = clanAdultCounts[cl.id] || 0;
      if (cnt > domAdults && (cnt / alignedAdults) >= 0.65) {
        domAdults = cnt;
        domClan = cl;
      }
    }
    if (!domClan) return false;

    const domLeader = this.getClanLeaderNpc(domClan.id, roster);
    const domLeaderEstId = (domLeader && domLeader.homeRoomId > 0) ? this.getEstateIdForRoom(domLeader.homeRoomId) : 0;
    const reeveNpc = (this.council && this.council.reeveId > 0) ? roster[this.council.reeveId - 1] : null;
    const maxParentSplinter = Math.max(2, Math.floor(domAdults * 0.35));

    for (let i = 0; i < roster.length; i++) {
      const cand = roster[i];
      if (!cand || !cand.alive || cand.isOffMap || cand.isExiled || cand.isImprisoned || cand.isCondemned ||
          cand.getStage() === 'Child' || cand.clanId !== domClan.id || cand === domLeader || cand === reeveNpc) {
        continue;
      }
      const candEstId = cand.homeRoomId > 0 ? this.getEstateIdForRoom(cand.homeRoomId) : 0;
      const candEst = candEstId > 0 ? this.getEstateById(candEstId) : null;
      if (!candEst || candEst.roomCount < 2 || (domLeaderEstId > 0 && candEst.id === domLeaderEstId)) continue;

      let schismReason = '';
      if (domLeader && (cand.getTrust(domLeader.id) <= -0.15 || domLeader.getTrust(cand.id) <= -0.15)) {
        schismReason = 'leader_friction';
      } else if (reeveNpc && reeveNpc.clanId === domClan.id &&
                 (cand.getTrust(reeveNpc.id) <= -0.15 || reeveNpc.getTrust(cand.id) <= -0.15)) {
        schismReason = 'reeve_friction';
      } else if ((this.day - (cand._lostElectionDay || -999)) <= 20) {
        schismReason = 'lost_election';
      } else if (cand.hasTrait('zealot') || cand.hasTrait('vengeful') || cand.hasTrait('cold_blooded') || cand.hasTrait('hoarder')) {
        schismReason = 'ambitious_trait';
      }
      if (!schismReason) continue;

      const allyPool = [];
      for (let j = 0; j < roster.length; j++) {
        const ally = roster[j];
        if (!ally || ally === cand || ally === domLeader || ally === reeveNpc ||
            !ally.alive || ally.isOffMap || ally.isExiled || ally.isImprisoned || ally.isCondemned ||
            ally.getStage() === 'Child') {
          continue;
        }
        if (ally.clanId !== domClan.id && ally.clanId !== 0) continue;
        const allyEstId = ally.homeRoomId > 0 ? this.getEstateIdForRoom(ally.homeRoomId) : 0;
        const sameHouse = candEstId > 0 && allyEstId === candEstId;
        const mutualTrust = Math.min(cand.getTrust(ally.id), ally.getTrust(cand.id));
        const ok = (mutualTrust >= 0.45) || ((sameHouse || cand.partnerId === ally.id) && mutualTrust >= 0.35);
        if (!ok) continue;
        const priority = (sameHouse ? 10 : 0) + (cand.partnerId === ally.id ? 6 : 0) + mutualTrust;
        allyPool.push({ npc: ally, priority, fromDom: ally.clanId === domClan.id });
      }
      if (allyPool.length === 0) continue;

      allyPool.sort((a, b) => b.priority - a.priority);
      const splinterMembers = [cand];
      let parentTaken = 1;
      for (let ai = 0; ai < allyPool.length; ai++) {
        const item = allyPool[ai];
        if (item.fromDom) {
          if (parentTaken >= maxParentSplinter) continue;
          parentTaken++;
        }
        splinterMembers.push(item.npc);
      }
      if (splinterMembers.length < 2) continue;

      const namePool = ['Sunstone Pact', 'Ironhearth Clan', 'Northwatch Pact', 'Frostpine Kin', 'Amberfell Clan'];
      const colorPool = ['#38bdf8', '#f59e0b', '#10b981'];
      const usedNames = Object.create(null);
      const usedColors = Object.create(null);
      for (let ci = 0; ci < this.clans.length; ci++) {
        usedNames[this.clans[ci].name] = 1;
        usedColors[this.clans[ci].color] = 1;
      }
      let clanName = '';
      for (let ni = 0; ni < namePool.length; ni++) {
        if (!usedNames[namePool[ni]]) {
          clanName = namePool[ni];
          break;
        }
      }
      if (!clanName) clanName = `House of ${cand.name}`;
      let clanColor = colorPool[(this.nextClanId - 1) % colorPool.length];
      for (let ci = 0; ci < colorPool.length; ci++) {
        if (!usedColors[colorPool[ci]]) {
          clanColor = colorPool[ci];
          break;
        }
      }

      const newClan = {
        id: this.nextClanId++,
        name: clanName,
        color: clanColor,
        founderId: cand.id,
        founderName: cand.name,
        foundedDay: this.day,
        isRival: true,
        schismFromClanId: domClan.id
      };
      this.clans.push(newClan);
      this._clanById[newClan.id] = newClan;
      this.stats.clansFounded = (this.stats.clansFounded || 0) + 1;
      this.stats.clanSchisms = (this.stats.clanSchisms || 0) + 1;
      this._lastSchismDay = this.day;

      const splinterIds = Object.create(null);
      const memberNames = [];
      for (let si = 0; si < splinterMembers.length; si++) {
        const sm = splinterMembers[si];
        splinterIds[sm.id] = 1;
        this.setNpcClan(sm, newClan.id);
        sm.addJournal(this, sm === cand
          ? `Broke away from ${domClan.name} to found ${newClan.name}`
          : `Joined ${cand.name}'s schism (${newClan.name})`);
        memberNames.push(sm.name);
      }
      for (let ki = 0; ki < roster.length; ki++) {
        const kid = roster[ki];
        if (kid && kid.alive && !kid.isOffMap && !kid.isExiled && kid.getStage() === 'Child' &&
            kid.parentIds && (splinterIds[kid.parentIds[0]] || splinterIds[kid.parentIds[1]])) {
          this.setNpcClan(kid, newClan.id);
          memberNames.push(kid.name);
        }
      }

      if (Sim.Logger) {
        Sim.Logger.record('CLAN', `Clan Schism! ${cand.name} broke from ${domClan.name} to form "${newClan.name}" (${memberNames.length} members)`, {
          subtype: 'clan_schism',
          parentClanId: domClan.id,
          parentClanName: domClan.name,
          clanId: newClan.id,
          clanName: newClan.name,
          color: newClan.color,
          founder: cand.name,
          founderId: cand.id,
          reason: schismReason,
          parentAdultsBefore: domAdults,
          splinterParentAdults: parentTaken,
          members: memberNames,
          day: this.day
        }, this);
      }
      const emitLog = typeof log === 'function' ? log : this.log;
      if (emitLog) {
        emitLog(
          `CLAN SCHISM! ${cand.name} broke away from ${domClan.name} to found ${newClan.name} (${memberNames.length} members)!`,
          'drama',
          { pos: [cand.x, cand.y], npcId: cand.id }
        );
      }
      return true;
    }
    return false;
  },

  // --- v3.4.0: SECTOR MANAGERS, DIRECTIVE ENGINE & OFFICE CAUCUS SUCCESSION ---

  _ensureSectorState() {
    if (!this.sectorManagers || typeof this.sectorManagers !== 'object') {
      this.sectorManagers = { industry: 0, food: 0, security: 0, culture: 0 };
    } else if (this.sectorManagers.culture === undefined) {
      this.sectorManagers.culture = 0;
    }
    if (!this.sectorUnlocked || typeof this.sectorUnlocked !== 'object') {
      this.sectorUnlocked = { industry: false, food: false, security: false, culture: false };
    } else if (this.sectorUnlocked.culture === undefined) {
      this.sectorUnlocked.culture = false;
    }
    if (!this.directives || typeof this.directives !== 'object') {
      this.directives = {
        industry: { task: '', expiresAt: 0, issuedBy: 0 },
        food: { task: '', expiresAt: 0, issuedBy: 0 },
        security: { task: '', expiresAt: 0, issuedBy: 0 },
        culture: { task: '', expiresAt: 0, issuedBy: 0 }
      };
    } else if (!this.directives.culture) {
      this.directives.culture = { task: '', expiresAt: 0, issuedBy: 0 };
    }
    if (!this.sectorCaucuses || typeof this.sectorCaucuses !== 'object') {
      this.sectorCaucuses = { industry: null, food: null, security: null, culture: null };
    } else if (this.sectorCaucuses.culture === undefined) {
      this.sectorCaucuses.culture = null;
    }
  },

  getSectorTitleLabel(sector) {
    if (sector === 'industry') return 'Foreman';
    if (sector === 'food') return 'Quartermaster';
    if (sector === 'security') return 'Captain of the Watch';
    if (sector === 'culture') return 'Ringleader';
    return 'Sector Lead';
  },

  getSectorOfficeKind(sector) {
    if (sector === 'industry') return 'works_office';
    if (sector === 'food') return 'tally_house';
    if (sector === 'security') return 'watchhouse';
    if (sector === 'culture') return 'mead_hall';
    return '';
  },

  isNpcEligibleForSector(sector, n) {
    if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned || n.isImprisoned) return false;
    if (n.getStage && n.getStage() === 'Child') return false;
    if ((this.day || 1) < (n.civicDisqualifiedUntilDay || 0)) return false;
    if (sector === 'industry') {
      if (n.geniusRole) return false;
      return n.calling === 'Foreman' || n.calling === 'Mason' || n.calling === 'Villager' || n.calling === 'Grove Tender';
    }
    if (sector === 'food') {
      return n.calling === 'Provisioner' || n.calling === 'Hunter' || n.calling === 'Grove Tender' || n.geniusRole === 'Cultivator';
    }
    if (sector === 'security') {
      return n.calling === 'Watchman';
    }
    if (sector === 'culture') {
      return n.calling === 'Entertainer' || n.calling === 'Tavernkeep' ||
        Boolean(n.hasTrait && (n.hasTrait('festive') || n.hasTrait('silver_tongued')));
    }
    return false;
  },

  getSectorEligibleCandidates(sector, npcs = null) {
    const roster = npcs || this._npcsRef || [];
    const out = [];
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (this.isNpcEligibleForSector(sector, n)) out.push(n);
    }
    return out;
  },

  getSectorManagerNpc(sector, npcs = null) {
    this._ensureSectorState();
    const id = this.sectorManagers[sector] || 0;
    if (id <= 0) return null;
    const roster = npcs || this._npcsRef || [];
    const n = roster[id - 1];
    if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned || n.isImprisoned) return null;
    if (sector === 'industry' && n.calling !== 'Foreman') return null;
    if (sector === 'food' && !(n.calling === 'Provisioner' || n.calling === 'Hunter' || n.calling === 'Grove Tender' || n.geniusRole === 'Cultivator')) return null;
    if (sector === 'security' && n.calling !== 'Watchman') return null;
    if (sector === 'culture' && !(n.calling === 'Entertainer' || n.calling === 'Tavernkeep' || (n.hasTrait && (n.hasTrait('festive') || n.hasTrait('silver_tongued'))))) return null;
    return n;
  },

  isSectorMilestoneMet(sector, npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let alive = 0;
    let foodWorkers = 0;
    let watchmen = 0;
    let entertainers = 0;
    let cultureEligible = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned) continue;
      alive++;
      if (n.getStage && n.getStage() === 'Child') continue;
      if (n.calling === 'Provisioner' || n.calling === 'Hunter' || n.calling === 'Grove Tender' || n.geniusRole === 'Cultivator') foodWorkers++;
      if (n.calling === 'Watchman') watchmen++;
      if (n.calling === 'Entertainer') entertainers++;
      if (this.isNpcEligibleForSector('culture', n)) cultureEligible++;
    }
    if (sector === 'industry') {
      return Boolean((this.mootHall && this.mootEstateId > 0) || alive >= 20);
    }
    if (sector === 'food') {
      return foodWorkers >= 3;
    }
    if (sector === 'security') {
      return Boolean(this.gaol && this.gaolEstateId > 0 && watchmen >= 2);
    }
    if (sector === 'culture') {
      if (cultureEligible === 0) return false;
      let entProps = 0;
      if (Array.isArray(this.playerProps)) {
        for (let pi = 0; pi < this.playerProps.length; pi++) {
          const pp = this.playerProps[pi];
          if (pp && (pp.kind === 'bard_stage' || pp.kind === 'dice_table' || pp.kind === 'archery_butt' ||
                     pp.kind === 'hnefatafl_table' || pp.kind === 'story_firepit' || pp.kind === 'sparring_dummy' ||
                     pp.kind === 'quoits_pit' || pp.kind === 'maypole' || pp.kind === 'bowling_lane' || pp.kind === 'arena')) {
            entProps++;
          }
        }
      }
      return Boolean((this.tavern && this.tavernEstateId > 0) || entertainers >= 1 || entProps >= 2);
    }
    return false;
  },

  resolveSectorCaucusVenue(sector) {
    if (sector === 'culture' && this.tavern && this.tavernEstateId > 0 && this.tavern.doorX >= 0 && this.inBounds(this.tavern.doorX, this.tavern.doorY) && !this.grid[this.tavern.doorY][this.tavern.doorX].onFire) {
      return { venueKind: 'mead_hall', x: this.tavern.doorX, y: this.tavern.doorY };
    }
    const officeKind = this.getSectorOfficeKind(sector);
    if (officeKind && Array.isArray(this.industrialWorkshops)) {
      for (let i = 0; i < this.industrialWorkshops.length; i++) {
        const ws = this.industrialWorkshops[i];
        if (!ws || ws.kind !== officeKind) continue;
        if (this.inBounds(ws.cx, ws.cy) && !this.grid[ws.cy][ws.cx].onFire) {
          return { venueKind: officeKind, x: ws.cx, y: ws.cy };
        }
      }
    }
    if (this.mootHall && this.mootEstateId > 0) {
      const mx = (this.mootHall.doorX >= 0 ? this.mootHall.doorX : this.mootHall.daisX);
      const my = (this.mootHall.doorY >= 0 ? this.mootHall.doorY : this.mootHall.daisY);
      if (this.inBounds(mx, my) && !this.grid[my][mx].onFire) {
        return { venueKind: 'town_hall', x: mx, y: my };
      }
    }
    const mp = this.townMootPoint;
    const fx = (mp && mp.x >= 0 && this.inBounds(mp.x, mp.y)) ? mp.x : (this.spawnAnchorX !== undefined ? this.spawnAnchorX : (this.w >> 1));
    const fy = (mp && mp.y >= 0 && this.inBounds(mp.x, mp.y)) ? mp.y : (this.spawnAnchorY !== undefined ? this.spawnAnchorY : (this.h >> 1));
    return { venueKind: 'town_square', x: fx, y: fy };
  },

  _scoreSectorFit(sector, n) {
    if (!n) return -999;
    let sc = ((n.dna && n.dna.industriousness) || 0.5) * 10;
    if (n.hasTrait) {
      if (n.hasTrait('silver_tongued')) sc += 14;
      if (n.hasTrait('workaholic')) sc += 12;
      if (n.hasTrait('festive')) sc += 6;
      if (n.hasTrait('slothful')) sc -= 12;
      if (n.hasTrait('scapegoat')) sc -= 8;
      if (n.hasTrait('paranoid')) sc -= 6;
    }
    if (sector === 'industry' && n.calling === 'Foreman') sc += 25;
    if (sector === 'industry' && n.calling === 'Mason') sc += 10;
    if (sector === 'food' && n.geniusRole === 'Cultivator') sc += 15;
    if (sector === 'food' && n.calling === 'Provisioner') sc += 10;
    if (sector === 'security' && this.council && this.council.wardenId === n.id) sc += 25;
    if (sector === 'culture') {
      if (n.calling === 'Entertainer') sc += 24;
      if (n.calling === 'Tavernkeep') sc += 16;
      if (n.hasTrait && n.hasTrait('festive')) sc += 14;
      if (n.hasTrait && n.hasTrait('silver_tongued')) sc += 10;
    }
    if (n.isCommonfolk) sc -= 8;
    return sc;
  },

  formatSectorSeatReason(reason, title) {
    if (reason === 'caucus_vote' || reason === 'caucus') return 'elected by caucus vote';
    if (reason === 'remote_tally') return 'chosen by absentee tally';
    if (reason === 'sole_candidate' || reason === 'solo_candidate') return 'appointed uncontested';
    if (reason === 'milestone_unlock' || reason === 'initial_unlock') return `named the town's first ${title}`;
    return 'appointed by council';
  },

  formatSectorVenueLabel(venueKind) {
    if (venueKind === 'town_square') return 'Town Square';
    if (venueKind === 'town_hall') return 'Town Hall';
    if (venueKind === 'works_office') return 'Works Office';
    if (venueKind === 'tally_house') return 'Tally House';
    if (venueKind === 'watchhouse') return 'Watchhouse';
    if (venueKind === 'mead_hall') return 'Mead Hall';
    return String(venueKind || 'Town Square')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  },

  seatSectorManager(sector, winner, npcs = null, log = null, reason = 'caucus') {
    this._ensureSectorState();
    if (!winner || !winner.alive) return false;
    this.sectorManagers[sector] = winner.id;
    this.sectorUnlocked[sector] = true;
    this.sectorCaucuses[sector] = null;
    if (sector === 'industry' && winner.calling !== 'Foreman') {
      winner.formerCalling = winner.calling || 'Villager';
      winner.calling = 'Foreman';
      winner.callingLocked = true;
      winner._callingRetentionUntil = this.tickCount + 3360;
      if (winner.isCommonfolk && winner.promoteFromCommonfolk) {
        winner.promoteFromCommonfolk(this, 'appointed Foreman', log, { keepCallingLock: true });
      }
      if (Sim.Meta && Sim.Meta.discoverCalling) Sim.Meta.discoverCalling('Foreman', { world: this });
    }
    const title = this.getSectorTitleLabel(sector);
    const isFirstUnlock = (reason === 'milestone_unlock' || reason === 'initial_unlock');
    const reasonPhrase = this.formatSectorSeatReason(reason, title);
    if (winner.addJournal) {
      winner.addJournal(this, isFirstUnlock ? `Named the town's first ${title}` : `Seated as ${title} (${reasonPhrase})`);
    }
    if (winner.say) winner.say(`I'll keep our ${sector} work in order.`, 'eureka', true);
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      const msg = isFirstUnlock
        ? `SECTOR LEAD: ${winner.name} was named the town's first ${title}!`
        : `SECTOR LEAD: ${winner.name} was ${reasonPhrase} as ${title}!`;
      emitLog(msg, 'life', { pos: [winner.x, winner.y], npcId: winner.id });
    }
    if (Sim.Logger) {
      Sim.Logger.record('COUNCIL', `${winner.name} seated as ${title} [${sector}, reason=${reason}]`, {
        subtype: 'sector_manager_seated', sector, title, npcId: winner.id, reason, pos: [winner.x, winner.y]
      }, this);
    }
    this.evaluateSectorDirectives(npcs || this._npcsRef, emitLog, sector);
    return true;
  },

  _scoreSectorVote(voter, cand) {
    let sc = (voter && voter.getTrust) ? voter.getTrust(cand.id) : 0;
    const sameClan = Boolean(voter && voter.clanId > 0 && cand.clanId > 0 && voter.clanId === cand.clanId);
    if (sameClan) sc += 0.35;
    if (cand.hasTrait) {
      if (cand.hasTrait('silver_tongued')) sc += 0.25;
      if (cand.hasTrait('festive')) sc += 0.15;
      if (cand.hasTrait('scapegoat')) sc -= 0.22;
      if (cand.hasTrait('paranoid')) sc -= 0.12;
    }
    return { score: sc, sameClan };
  },

  openSectorCaucus(sector, npcs = null, log = null) {
    this._ensureSectorState();
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : this.log;
    const cands = this.getSectorEligibleCandidates(sector, roster);
    const title = this.getSectorTitleLabel(sector);
    if (cands.length === 0) {
      this.sectorCaucuses[sector] = null;
      this.sectorManagers[sector] = 0;
      if (emitLog) {
        emitLog(`SECTOR CAUCUS CANCELLED: No eligible candidates for ${title}; seat remains vacant until the next daily check.`, 'build');
      }
      return null;
    }
    if (cands.length === 1) {
      this.seatSectorManager(sector, cands[0], roster, emitLog, 'sole_candidate');
      return { immediate: true, winnerId: cands[0].id };
    }
    const venue = this.resolveSectorCaucusVenue(sector);
    const caucus = {
      sector,
      venueKind: venue.venueKind,
      venueX: venue.x,
      venueY: venue.y,
      startedTick: this.tickCount,
      deadlineTick: this.tickCount + 180,
      candidateIds: cands.map((c) => c.id),
      ballots: Object.create(null),
      attendeeIds: [],
      tallied: false
    };
    this.sectorCaucuses[sector] = caucus;
    if (emitLog) {
      const vLabel = this.formatSectorVenueLabel(venue.venueKind);
      emitLog(`OFFICE CAUCUS: Summoning ${cands.length} eligible voters to the ${vLabel} to choose a new ${title}.`, 'drama', { pos: [venue.x, venue.y] });
    }
    return caucus;
  },

  castSectorCaucusBallot(sector, voter, npcs = null) {
    this._ensureSectorState();
    const cauc = this.sectorCaucuses[sector];
    if (!cauc || cauc.tallied || !voter || !voter.alive) return false;
    if (cauc.attendeeIds.indexOf(voter.id) !== -1) return false;
    const roster = npcs || this._npcsRef || [];
    let bestCand = null;
    let bestScore = -99999;
    let bestSameClan = false;
    for (let i = 0; i < cauc.candidateIds.length; i++) {
      const cid = cauc.candidateIds[i];
      const cand = roster[cid - 1];
      if (!cand || !cand.alive || cand.isOffMap || cand.isExiled || cand.isImprisoned || cand.isCondemned) continue;
      if (cand.id === voter.id && cauc.candidateIds.length > 1) continue;
      const v = this._scoreSectorVote(voter, cand);
      if (v.score > bestScore || (v.score === bestScore && bestCand && cand.id < bestCand.id)) {
        bestScore = v.score;
        bestCand = cand;
        bestSameClan = v.sameClan;
      }
    }
    if (!bestCand) return false;
    cauc.attendeeIds.push(voter.id);
    cauc.ballots[voter.id] = { candId: bestCand.id, sameClan: bestSameClan };
    return true;
  },

  tallySectorCaucus(sector, npcs = null, log = null, forceRemote = false) {
    this._ensureSectorState();
    const cauc = this.sectorCaucuses[sector];
    if (!cauc || cauc.tallied) return null;
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : this.log;
    cauc.tallied = true;

    const livingCands = [];
    for (let i = 0; i < cauc.candidateIds.length; i++) {
      const cand = roster[cauc.candidateIds[i] - 1];
      if (cand && cand.alive && !cand.isOffMap && !cand.isExiled && !cand.isImprisoned && !cand.isCondemned) {
        livingCands.push(cand);
      }
    }
    if (livingCands.length === 0) {
      this.sectorCaucuses[sector] = null;
      this.sectorManagers[sector] = 0;
      if (emitLog) {
        emitLog(`SECTOR CAUCUS CANCELLED: No living candidates remained for ${this.getSectorTitleLabel(sector)}.`, 'build');
      }
      return null;
    }

    const counts = Object.create(null);
    const sameClanCounts = Object.create(null);
    let usedRemote = false;

    const tallyBallot = (candId, sameClan) => {
      counts[candId] = (counts[candId] || 0) + 1;
      if (sameClan) sameClanCounts[candId] = (sameClanCounts[candId] || 0) + 1;
    };

    if (!forceRemote && cauc.attendeeIds.length > 0) {
      for (let i = 0; i < cauc.attendeeIds.length; i++) {
        const b = cauc.ballots[cauc.attendeeIds[i]];
        if (!b) continue;
        const cand = roster[b.candId - 1];
        if (!cand || !cand.alive || cand.isOffMap || cand.isExiled || cand.isImprisoned || cand.isCondemned) continue;
        tallyBallot(b.candId, b.sameClan);
      }
    }

    // Zero-attendance fallback (or if every attended voter's pick died mid-caucus): remote tally
    let totalValid = 0;
    for (const k in counts) totalValid += counts[k];
    if (totalValid === 0) {
      usedRemote = true;
      const voters = this.getSectorEligibleCandidates(sector, roster);
      for (let vi = 0; vi < voters.length; vi++) {
        const voter = voters[vi];
        let bCand = null;
        let bScore = -99999;
        let bClan = false;
        for (let ci = 0; ci < livingCands.length; ci++) {
          const cand = livingCands[ci];
          if (cand.id === voter.id && livingCands.length > 1) continue;
          const v = this._scoreSectorVote(voter, cand);
          if (v.score > bScore || (v.score === bScore && bCand && cand.id < bCand.id)) {
            bScore = v.score;
            bCand = cand;
            bClan = v.sameClan;
          }
        }
        if (bCand) tallyBallot(bCand.id, bClan);
      }
    }

    // Deterministic tie-breaker: votes -> same-clan majority -> silver_tongued/festive -> lowest npc.id
    let winner = livingCands[0];
    let bestV = -1;
    let bestClanV = -1;
    let bestTrait = -1;
    for (let i = 0; i < livingCands.length; i++) {
      const c = livingCands[i];
      const v = counts[c.id] || 0;
      const cv = sameClanCounts[c.id] || 0;
      const tr = (c.hasTrait && (c.hasTrait('silver_tongued') || c.hasTrait('festive'))) ? 1 : 0;
      const wins = v > bestV ||
        (v === bestV && cv > bestClanV) ||
        (v === bestV && cv === bestClanV && tr > bestTrait) ||
        (v === bestV && cv === bestClanV && tr === bestTrait && c.id < winner.id);
      if (wins) {
        winner = c;
        bestV = v;
        bestClanV = cv;
        bestTrait = tr;
      }
    }
    const reason = usedRemote ? 'remote_tally' : 'caucus_vote';
    this.seatSectorManager(sector, winner, roster, emitLog, reason);
    return winner;
  },

  stepSectorCaucuses(npcs = null, log = null) {
    if (!this.sectorCaucuses) return;
    const sectors = ['industry', 'food', 'security', 'culture'];
    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      const cauc = this.sectorCaucuses[sec];
      if (!cauc || cauc.tallied) continue;
      if (this.tickCount >= cauc.deadlineTick) {
        this.tallySectorCaucus(sec, npcs, log, false);
      }
    }
  },

  onSectorManagerLost(npcId, npcs = null, log = null) {
    if (!npcId || !this.sectorManagers) return false;
    let triggered = false;
    const sectors = ['industry', 'food', 'security', 'culture'];
    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      if (this.sectorManagers[sec] === npcId) {
        this.sectorManagers[sec] = 0;
        if (this.directives && this.directives[sec]) {
          this.directives[sec].task = '';
          this.directives[sec].expiresAt = 0;
          this.directives[sec].issuedBy = 0;
        }
        if (!this.sectorCaucuses || !this.sectorCaucuses[sec]) {
          this.openSectorCaucus(sec, npcs || this._npcsRef, log || this.log);
        }
        triggered = true;
      }
    }
    return triggered;
  },

  evaluateSectorManagers(npcs = null, log = null) {
    this._ensureSectorState();
    const roster = npcs || this._npcsRef || [];
    if (roster.length === 0) return;
    const sectors = ['industry', 'food', 'security', 'culture'];
    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      const curMgr = this.getSectorManagerNpc(sec, roster);
      if (curMgr) continue;
      if (this.sectorCaucuses[sec] && !this.sectorCaucuses[sec].tallied) continue;
      if (!this.sectorUnlocked[sec]) {
        if (!this.isSectorMilestoneMet(sec, roster)) continue;
        const cands = this.getSectorEligibleCandidates(sec, roster);
        if (cands.length === 0) continue;
        let best = cands[0];
        let bestSc = this._scoreSectorFit(sec, best);
        for (let ci = 1; ci < cands.length; ci++) {
          const sc = this._scoreSectorFit(sec, cands[ci]);
          if (sc > bestSc || (sc === bestSc && cands[ci].id < best.id)) {
            bestSc = sc;
            best = cands[ci];
          }
        }
        this.seatSectorManager(sec, best, roster, log || this.log, 'milestone_unlock');
      } else {
        this.openSectorCaucus(sec, roster, log || this.log);
      }
    }
  },

  evaluateSectorDirectives(npcs = null, log = null, onlySector = '') {
    this._ensureSectorState();
    const roster = npcs || this._npcsRef || [];
    const st = this.stats || {};
    const setDir = (sec, task, mgr) => {
      const prev = this.directives[sec];
      prev.task = task;
      prev.expiresAt = this.tickCount + 220;
      prev.issuedBy = mgr ? mgr.id : 0;
    };

    if (!onlySector || onlySector === 'industry') {
      const mgr = this.getSectorManagerNpc('industry', roster);
      if (mgr) {
        const isSloth = Boolean(mgr.hasTrait && mgr.hasTrait('slothful'));
        if (!isSloth || (this.tickCount % 200) === 0 || !this.directives.industry.task) {
          const stone = this.getVillageStoredStone ? this.getVillageStoredStone() : (st.storedStone || 0);
          const wood = this.getVillageStoredWood ? this.getVillageStoredWood() : (st.storedWood || 0);
          const hasCivic = Boolean(this.mootHallProject || this.tavernProject || this.gaolProject || this.boardingHallProject);
          let smithyDry = false;
          if (this._bloomeries) {
            for (let bi = 0; bi < this._bloomeries.length; bi++) {
              const br = this._bloomeries[bi];
              const bt = br && this.inBounds(br.x, br.y) ? this.grid[br.y][br.x] : null;
              if (bt && bt.forgeStock && (bt.forgeStock.ore || 0) < 4) { smithyDry = true; break; }
            }
          }
          let task = '';
          if (stone < 12) task = 'QUARRY_STONE';
          else if (hasCivic) task = 'FINISH_CIVIC';
          else if (stone < 20) task = 'QUARRY_STONE';
          else if (wood < 20) task = 'CHOP_TIMBER';
          else if (smithyDry) task = 'MINE_ORE';
          setDir('industry', task, mgr);
        }
      }
    }

    if (!onlySector || onlySector === 'food') {
      const mgr = this.getSectorManagerNpc('food', roster);
      if (mgr) {
        const rawBerries = st.storedBerries || 0;
        const dryStored = (st.storedRations || 0) + (st.storedSmokedMeat || 0) + (st.storedSmokedFish || 0);
        const dryTarget = Math.max(30, (st.alive || 12) * 2);
        let task = '';
        if (rawBerries >= 12 && (dryStored < dryTarget || rawBerries >= dryStored * 1.25)) task = 'CURE_SURPLUS';
        else if (this.season === 'Autumn') task = 'WINTER_STOCK';
        else if ((st.storedMeat || 0) < 8 || (this.hunterComplaints && this.hunterComplaints.length > 0)) task = 'HUNT_GAME';
        setDir('food', task, mgr);
      }
    }

    if (!onlySector || onlySector === 'security') {
      const mgr = this.getSectorManagerNpc('security', roster);
      if (mgr) {
        const hasStocksOcc = Boolean(this.playerProps && this.playerProps.some((p) => p && p.kind === 'pillory' && p.activeNpcId > 0));
        const hasInmates = Boolean(this.getActiveInmates && this.getActiveInmates(roster).length > 0);
        let task = '';
        if (hasStocksOcc || hasInmates) task = 'MAN_STOCKS';
        else if (this.hunterComplaints && this.hunterComplaints.length > 0) task = 'PROTECT_CROPS';
        else if (this.hour >= 19.0 || this.hour < 5.0 || (this.activeCases && this.activeCases.length > 0)) task = 'NIGHT_PATROL';
        setDir('security', task, mgr);
      }
    }

    if (!onlySector || onlySector === 'culture') {
      const mgr = this.getSectorManagerNpc('culture', roster);
      if (mgr) {
        const festActive = Boolean(this.isCurrentSeasonFestival && this.isCurrentSeasonFestival());
        const avgFun = st.avgFun !== undefined ? st.avgFun : 65;
        const hasArena = Boolean(this.arenas && this.arenas.length > 0);
        let task = '';
        if (festActive || avgFun < 58) task = 'FESTIVAL_SPIRIT';
        else if (this.tavern && this.tavernEstateId > 0 && (this.hour >= 17.5 || this.hour < 1.0)) task = 'MEAD_HALL_CHEER';
        else if (hasArena) task = 'ARENA_SPECTACLE';
        setDir('culture', task, mgr);
      }
    }
  },

  getDirectivePriorityMult(sector, task) {
    const d = this.directives && this.directives[sector];
    if (!d || d.task !== task || this.tickCount >= (d.expiresAt || 0)) return 1.0;
    return 2.5;
  }
  });
})();
