// src/npc_estates.js — Cabin Blueprints, Multi-Room Wing Annexes, Stone Manors & Homestead Turf
(() => {
  const { DIRS_4, DIRS_8 } = Sim.NPCHelpers;

  function isSameHomeProject(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    return a.x0 === b.x0 && a.y0 === b.y0 && a.w === b.w && a.h === b.h &&
           a.doorX === b.doorX && a.doorY === b.doorY &&
           Boolean(a.isAnnex) === Boolean(b.isAnnex) &&
           Boolean(a.isRepair) === Boolean(b.isRepair);
  }

  const ESTATE_BARKS_BRIDGE_PATCH = Object.freeze([
    'Why am I always the one fixing this?',
    "Patching it up—again. You're welcome, everyone.",
    'Sturdy enough. Probably.'
  ]);
  const ESTATE_BARKS_SALVAGE = Object.freeze([
    "One person's rubble is my free lumber.",
    'Salvaging old ruins—recycling before it was cool.'
  ]);
  const ESTATE_BARKS_STONE_WALL = Object.freeze([
    'Solid stone walls—let the wind complain about this one.',
    "It ain't much, but it's honest masonry."
  ]);
  Object.assign(Sim.NPC.prototype, {
  isInMyEstate(world, roomId) {
    if (!world || this.homeRoomId <= 0 || !roomId || roomId <= 0) return false;
    if (this.homeRoomId === roomId) return true;
    return Boolean(world.areRoomsInSameEstate && world.areRoomsInSameEstate(this.homeRoomId, roomId));
  },

  getHousingTierInfo(world) {
    if (!world || this.homeRoomId <= 0) {
      return {
        tierRank: 0,
        label: this.homeProject ? `Building ${this.homeProject.styleName}` : 'Homeless',
        roomCount: 0,
        isStoneManor: false,
        estate: null
      };
    }
    const est = world.getEstateByRoomId ? world.getEstateByRoomId(this.homeRoomId) : null;
    if (!est) {
      return { tierRank: 1, label: 'Wood Cabin (1 Rm)', roomCount: 1, isStoneManor: false, houseName: this.dynastyHouseName || '', estate: null };
    }
    return {
      tierRank: est.tierRank || 1,
      label: est.tierLabel || 'Wood Cabin (1 Rm)',
      roomCount: est.roomCount || 1,
      isStoneManor: Boolean(est.isStoneManor),
      houseName: est.houseName || this.dynastyHouseName || '',
      estate: est
    };
  },

  syncHomeRoom(world) {
    if (this.isOffMap || this.inOutlands) {
      this.homeRoomId = 0;
      this.houseX = -1;
      this.houseY = -1;
      this.bedX = -1;
      this.bedY = -1;
      return 0;
    }
    const T = Sim.CONFIG.TILES;
    if (this.houseX >= 0 && world.inBounds(this.houseX, this.houseY)) {
      let t = world.grid[this.houseY][this.houseX];
      // If houseX/Y was replaced by a HEARTH or WOOD_DOOR, re-anchor onto a valid interior floor tile in our estate!
      if ((!t.isIndoors || Sim.isAnyDoorTile(t.type) || t.type === T.HEARTH) && this.homeRoomId > 0) {
        const alt = this.findHomeTile(world, 'shelter');
        if (alt) {
          this.houseX = alt.x;
          this.houseY = alt.y;
          t = world.grid[this.houseY][this.houseX];
        }
      }
      if (t.isIndoors && t.roomId > 0 && !Sim.isAnyDoorTile(t.type)) {
        if (this.isExiled) {
          // v1.0.1: Exiles may ONLY keep a solitary hermit shelter >= 22 tiles away from main clan hearths/cottages!
          const npcs = this._npcs;
          let sharedWithClan = false;
          if (npcs) {
            for (let i = 0; i < npcs.length; i++) {
              const o = npcs[i];
              if (o && o !== this && !o.isOffMapOrOut(world) && !o.isExiled && o.isInMyEstate(world, t.roomId)) {
                sharedWithClan = true;
                break;
              }
            }
          }
          // Measure distance to nearest NON-self clan room/hearth
          let nearClan = sharedWithClan;
          if (!nearClan && world.minDistToClanTown && npcs) {
            for (let i = 0; i < npcs.length; i++) {
              const o = npcs[i];
              if (!o || o.isOffMapOrOut(world) || o.isExiled || o.getStage() === 'Child') continue;
              const hx = (o.homeRoomId > 0 && world.inBounds(o.houseX, o.houseY)) ? o.houseX : o.homeX;
              const hy = (o.homeRoomId > 0 && world.inBounds(o.houseX, o.houseY)) ? o.houseY : o.homeY;
              if (world.inBounds(hx, hy) && Math.hypot(this.houseX - hx, this.houseY - hy) < 22) {
                nearClan = true;
                break;
              }
            }
          }
          if (nearClan) {
            if (Sim.Logger) {
              Sim.Logger.record('EXILE', `Stripped village Room #${t.roomId} from exiled ${this.name}`, {
                npc: this.name,
                npcId: this.id,
                roomId: t.roomId,
                pos: [this.x, this.y]
              }, world);
            }
            this.homeRoomId = 0;
            this.houseX = -1;
            this.houseY = -1;
            this.bedX = -1;
            this.bedY = -1;
            this.savedHomeShells = null;
            this._savedEstateSig = '';
            return 0;
          }
        }
        const est = world.getEstateByRoomId ? world.getEstateByRoomId(t.roomId) : null;
        const prevHomeRoomId = this.homeRoomId;
        this.homeRoomId = (est && est.hearthRoomId > 0) ? est.hearthRoomId : t.roomId;
        if (this.geniusRole === 'Alchemist' && est && est.id > 0 && prevHomeRoomId !== this.homeRoomId &&
            world.clearStaleAlchemistStationRefs) {
          world.clearStaleAlchemistStationRefs(this.id, est.id);
          if (this.setCd && Sim.CD && Sim.CD.PROP_RELOCATE !== undefined) {
            this.setCd(Sim.CD.PROP_RELOCATE, 0);
          }
        }
        this.recordSavedHomeShells(world, est, t.roomId);
        return this.homeRoomId;
      }
    }
    this.homeRoomId = 0;
    this.houseX = -1;
    this.houseY = -1;
    this.bedX = -1;
    this.bedY = -1;
    return 0;
  },

  recordSavedHomeShells(world, est, fallbackRoomId) {
    if (!world) return;
    const roomIds = (est && est.roomIds && est.roomIds.length > 0) ? est.roomIds : (fallbackRoomId > 0 ? [fallbackRoomId] : null);
    if (!roomIds || roomIds.length === 0) return;
    const eid = est ? est.id : (world.getEstateIdForRoom ? world.getEstateIdForRoom(fallbackRoomId) : 0);
    const sig = `${eid}:${roomIds.length}:${est ? est.stoneWalls : 0}:${est ? est.woodWalls : 0}`;
    if (this._savedEstateSig === sig && this.savedHomeShells && this.savedHomeShells.length > 0) return;
    this._savedEstateSig = sig;

    const shells = [];
    for (let i = 0; i < roomIds.length; i++) {
      const rm = world.getRoomById(roomIds[i]);
      if (!rm) continue;
      const x0 = rm.minX - 1;
      const y0 = rm.minY - 1;
      const w = (rm.maxX - rm.minX) + 3;
      const h = (rm.maxY - rm.minY) + 3;
      if (x0 < 1 || y0 < 1 || x0 + w >= world.w || y0 + h >= world.h) continue;
      shells.push({
        x0,
        y0,
        w,
        h,
        doorX: rm.doorX,
        doorY: rm.doorY,
        role: rm.role || 'hearth',
        estateId: eid
      });
    }
    if (shells.length > 0) {
      this.savedHomeShells = shells;
    }
  },

  hasCoolingDamagedHome(world) {
    if (!world || !this.savedHomeShells || this.savedHomeShells.length === 0) return false;
    const T = Sim.CONFIG.TILES;
    for (let s = 0; s < this.savedHomeShells.length; s++) {
      const sh = this.savedHomeShells[s];
      if (!world.inBounds(sh.x0 + 1, sh.y0 + 1)) continue;
      if (world.grid[sh.y0 + 1][sh.x0 + 1].isIndoors) continue;
      for (let y = sh.y0; y < sh.y0 + sh.h; y++) {
        for (let x = sh.x0; x < sh.x0 + sh.w; x++) {
          if (!world.inBounds(x, y)) continue;
          const t = world.grid[y][x];
          if (t.onFire || (t.type !== T.HEARTH && t.temp >= 65)) return true;
        }
      }
    }
    return false;
  },

  isTileInAnySavedHomeShell(npcs, tx, ty) {
    if (!npcs) return false;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.alive || n.isOffMap || n.inOutlands || !n.savedHomeShells) continue;
      for (let s = 0; s < n.savedHomeShells.length; s++) {
        const sh = n.savedHomeShells[s];
        if (tx >= sh.x0 && tx < sh.x0 + sh.w && ty >= sh.y0 && ty < sh.y0 + sh.h) {
          return true;
        }
      }
    }
    return false;
  },

  tryStartDamagedHomeRepair(world, npcs, log = null) {
    if (!world || this.isOffMapOrOut(world) || !this.savedHomeShells || this.savedHomeShells.length === 0 || this.homeProject) return false;
    const T = Sim.CONFIG.TILES;

    for (let s = this.savedHomeShells.length - 1; s >= 0; s--) {
      const sh = this.savedHomeShells[s];
      const inX = sh.x0 + 1;
      const inY = sh.y0 + 1;
      if (!world.inBounds(inX, inY) || !world.inBounds(sh.x0 + sh.w - 1, sh.y0 + sh.h - 1)) {
        this.savedHomeShells.splice(s, 1);
        continue;
      }
      const inTile = world.grid[inY][inX];
      if (inTile.isIndoors && inTile.roomId > 0) {
        // Already enclosed! If we were temporarily homeless, reclaim our restored room immediately.
        if (this.homeRoomId <= 0) {
          this.houseX = inX;
          this.houseY = inY;
          this.syncHomeRoom(world);
          return false;
        }
        continue;
      }

      if (this.isExiled && world.minDistToClanTown &&
          world.minDistToClanTown(sh.x0 + (sh.w >> 1), sh.y0 + (sh.h >> 1), npcs) < 22) {
        this.savedHomeShells = null;
        this._savedEstateSig = '';
        return false;
      }

      let hotOrBurning = false;
      let blockedByForeign = false;
      let remnants = 0;
      let ashCount = 0;
      let missingBarriers = 0;

      for (let y = sh.y0; y < sh.y0 + sh.h && !hotOrBurning && !blockedByForeign; y++) {
        for (let x = sh.x0; x < sh.x0 + sh.w; x++) {
          const t = world.grid[y][x];
          if (t.onFire || (t.type !== T.HEARTH && t.temp >= 65)) {
            hotOrBurning = true;
            break;
          }
          if (t.type === T.WATER || (world.isHardNaturalObstacle ? world.isHardNaturalObstacle(t.type) : t.type === T.STONE_NODE)) {
            blockedByForeign = true;
            break;
          }
          if (t.isIndoors && t.roomId > 0 && !this.isInMyEstate(world, t.roomId)) {
            blockedByForeign = true;
            break;
          }
          const tp = t.type;
          if (Sim.isWallTile(tp) || Sim.isHouseDoorTile(tp) ||
              tp === T.BED || tp === T.HEARTH || tp.isFloor || tp.isStorage) {
            remnants++;
          }
          if (tp === T.ASH) ashCount++;
          const onPerim = (x === sh.x0 || x === sh.x0 + sh.w - 1 || y === sh.y0 || y === sh.y0 + sh.h - 1);
          if (onPerim) {
            if (x === sh.doorX && y === sh.doorY) {
              if (!Sim.isHouseDoorTile(tp)) missingBarriers++;
            } else if (!Sim.isSolidWallTile(tp)) {
              missingBarriers++;
            }
          }
        }
      }

      if (hotOrBurning) continue;
      if (blockedByForeign || remnants < 3) {
        this.savedHomeShells.splice(s, 1);
        continue;
      }
      if (missingBarriers === 0) {
        world.recalculateRooms();
        if (this.homeRoomId <= 0 && world.grid[inY][inX].isIndoors) {
          this.houseX = inX;
          this.houseY = inY;
          this.syncHomeRoom(world);
        }
        continue;
      }

      if (ashCount > 0) {
        this.memory.fireFear = Math.max(this.memory.fireFear, 0.42);
      }

      const canGetStone = this.inventory.stone >= 1 ||
                          Boolean(this.findNearestReachableTile(world, T.STONE_NODE, 26));
      const allowStoneRepair = this.savedHomeShells.length >= 2 || this.isMasonOrCouncilor(world);
      const preferStone = Boolean(allowStoneRepair && (this.wantsStone() || this.inventory.stone >= 1 || ashCount > 0) && canGetStone);
      const styleName = preferStone ? 'Stone Homestead Repair' : 'Cottage Wall Repair';

      let doorX = sh.doorX;
      let doorY = sh.doorY;
      const onCornerDoor = (doorX === sh.x0 || doorX === sh.x0 + sh.w - 1) &&
                           (doorY === sh.y0 || doorY === sh.y0 + sh.h - 1);
      if (!world.inBounds(doorX, doorY) || onCornerDoor ||
          !(doorX === sh.x0 || doorX === sh.x0 + sh.w - 1 || doorY === sh.y0 || doorY === sh.y0 + sh.h - 1)) {
        doorX = Math.max(sh.x0 + 1, Math.min(sh.x0 + sh.w - 2, sh.x0 + (sh.w >> 1)));
        doorY = sh.y0 + sh.h - 1;
      }

      const proj = {
        x0: sh.x0,
        y0: sh.y0,
        w: sh.w,
        h: sh.h,
        doorX,
        doorY,
        useStone: preferStone,
        styleName,
        isAnnex: this.homeRoomId > 0,
        isRepair: true,
        wingRole: sh.role || 'hearth',
        baseEstateId: sh.estateId || 0,
        parentRoomX: this.houseX,
        parentRoomY: this.houseY,
        encroachedEstateId: 0,
        ticksSpent: 0,
        lastProgressTick: world.tickCount
      };
      this.homeProject = proj;
      if (world.registerConstructionJob && !this.isExiled) {
        world.registerConstructionJob(this, proj, log);
      }

      if (npcs && sh.estateId > 0) {
        for (let i = 0; i < npcs.length; i++) {
          const hm = npcs[i];
          if (!hm || hm === this || hm.isCommonfolk || hm.isOffMapOrOut(world) || hm.isImprisoned || hm.isExiled || hm.getStage() === 'Child' || hm.homeProject) continue;
          const sameDamaged = hm.savedHomeShells && hm.savedHomeShells.some((hs) => hs.estateId === sh.estateId);
          if (sameDamaged || (this.homeRoomId > 0 && this.isInMyEstate(world, hm.homeRoomId))) {
            hm.homeProject = proj;
          }
        }
      }

      this.say(
        preferStone
          ? 'Rebuilding our damaged home walls in fireproof stone!'
          : 'Rebuilding our breached cottage walls before nightfall!',
        'eureka',
        false,
        'Rebuilding damaged cottage walls!'
      );
      return true;
    }

    if (this.savedHomeShells && this.savedHomeShells.length === 0) {
      this.savedHomeShells = null;
      this._savedEstateSig = '';
    }
    return false;
  },

  // v1.1.8: Mega-Manor De-Crowding (~2 Adults per enclosed room) — grown G2+ offspring & secondary couples branch out!
  tryBranchOvercrowdedHousehold(world, npcs, log = null) {
    if (!world || !npcs || this.isCommonfolk || this.isOffMapOrOut(world) || this.homeRoomId <= 0 || this.isExiled || this.isCondemned || this.isImprisoned) return false;
    if (this.getStage() !== 'Adult' || this.homeProject) return false;
    if (world.weather === 'Snow' || this.hunger < 45 || this.warmth < 45) return false;
    if (world.tickCount < (this._branchCheckUntil || 0)) return false;
    this._branchCheckUntil = world.tickCount + 35;

    const estId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    if (estId <= 0) return false;
    const estObjBranch = world.getEstateById ? world.getEstateById(estId) : null;
    if (estObjBranch && (estObjBranch.isBoardingHall || estObjBranch.isMootHall)) return false;
    const partnerObj = (this.partnerId > 0 && npcs[this.partnerId - 1] && npcs[this.partnerId - 1].alive) ? npcs[this.partnerId - 1] : null;
    if (this.geniusRole === 'Cultivator' ||
        (world.estateHasCultivatorInfra && world.estateHasCultivatorInfra(estId) &&
         (this.geniusRole === 'Cultivator' || (partnerObj && partnerObj.geniusRole === 'Cultivator')))) {
      return false;
    }
    const adultCap = world.getEstateAdultCap ? world.getEstateAdultCap(estId) : 2;
    const adultCount = world.countEstateAdults ? world.countEstateAdults(estId, npcs) : 0;
    if (adultCount <= adultCap) return false;

    // Identify the senior primary head-of-household (and their bonded spouse) who keep the ancestral estate
    let seniorLead = null;
    let bestSeniorScore = -99999;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o.isOffMapOrOut(world) || o.isImprisoned || o.isExiled || o.isCondemned || o.getStage() === 'Child') continue;
      if (o.homeRoomId <= 0 || world.getEstateIdForRoom(o.homeRoomId) !== estId) continue;
      const sc = (o.geniusRole === 'Cultivator' ? 1000 : 0) + (o.getStage() === 'Elder' ? 500 : 0) + o.ageDays * 4 - (o.gen || 1) * 18 - o.id * 0.01;
      if (sc > bestSeniorScore) {
        bestSeniorScore = sc;
        seniorLead = o;
      }
    }
    if (!seniorLead) return false;
    if (this === seniorLead || (seniorLead.partnerId > 0 && this.id === seniorLead.partnerId)) {
      return false;
    }

    // Branch this grown G2+ offspring or secondary couple out cleanly while preserving all family trust & kinship!
    const partner = (this.partnerId > 0 && npcs[this.partnerId - 1] && !npcs[this.partnerId - 1].isOffMapOrOut(world) && !npcs[this.partnerId - 1].isImprisoned && !npcs[this.partnerId - 1].isExiled)
      ? npcs[this.partnerId - 1]
      : null;
    const clearMemberHome = (m) => {
      if (world.inBounds(m.bedX, m.bedY) && world.grid[m.bedY][m.bedX].bedOwnerId === m.id) {
        world.grid[m.bedY][m.bedX].bedOwnerId = 0;
      }
      m.homeRoomId = 0;
      m.houseX = -1;
      m.houseY = -1;
      m.bedX = -1;
      m.bedY = -1;
      if (m.homeProject && world.removeConstructionJob) {
        const mp = m.homeProject;
        let shared = false;
        if (Array.isArray(npcs)) {
          for (let si = 0; si < npcs.length; si++) {
            const o = npcs[si];
            if (o && o !== m && o.alive && !o.isExiled && isSameHomeProject(o.homeProject, mp)) { shared = true; break; }
          }
        }
        if (!shared) world.removeConstructionJob(mp);
      }
      m.homeProject = null;
      m.savedHomeShells = null;
      m._savedEstateSig = '';
    };

    clearMemberHome(this);
    if (partner && partner.homeRoomId > 0 && world.getEstateIdForRoom(partner.homeRoomId) === estId) {
      clearMemberHome(partner);
    }
    for (let i = 0; i < npcs.length; i++) {
      const k = npcs[i];
      if (!k || k.isOffMapOrOut(world) || k.getStage() !== 'Child' || !k.parentIds) continue;
      const isOurChild = k.parentIds[0] === this.id || k.parentIds[1] === this.id ||
                         (partner && (k.parentIds[0] === partner.id || k.parentIds[1] === partner.id));
      if (isOurChild && k.homeRoomId > 0 && world.getEstateIdForRoom(k.homeRoomId) === estId) {
        clearMemberHome(k);
      }
    }
    world._estateResCacheTick = -999;

    const crowdDisp = world.getEstateDisplayName ? world.getEstateDisplayName(estId, npcs) : `Estate #${estId}`;
    this.addJournal(world, `Branched out from crowded ${crowdDisp} (${adultCount}/${adultCap} adults) to start own household`);
    if (partner) {
      partner.addJournal(world, `Branched out from ${crowdDisp} with ${this.name}`);
    }

    // Immediately check unclaimed intact estates & repairable ruins across the valley first!
    if (this.tryClaimEmptyHome(world, npcs, log)) {
      return true;
    }

    this.say('House is getting crowded—time to stake out a homestead of our own!', 'social', false, 'Branched out from crowded family home!');
    if (typeof log === 'function') {
      log(
        `${this.name}${partner ? ` & ${partner.name}` : ''} branched out from crowded ${world.getEstateDisplayName ? world.getEstateDisplayName(estId, npcs) : `Estate #${estId}`} (${adultCount} adults) to establish a new household.`,
        'life',
        { pos: [this.x, this.y], npcId: this.id }
      );
    }
    return true;
  },

  tryClaimEmptyHome(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world) || this.isCommonfolk) return false;
    if (this.isCondemned || this.isImprisoned) return false;
    // v1.0.1: Strictly block banished Exiles from claiming or inheriting unoccupied village cottages!
    if (this.isExiled) {
      if (this._exileLogCd <= 0 && Sim.Logger) {
        this._exileLogCd = 240;
        Sim.Logger.record('EXILE', `Blocked exiled ${this.name} from claiming unoccupied village room`, {
          npc: this.name,
          npcId: this.id,
          pos: [this.x, this.y]
        }, world);
      }
      return false;
    }

    const T = Sim.CONFIG.TILES;
    const partner = (!this.isSpecialGuest && this.partnerId > 0 && npcs[this.partnerId - 1] && !npcs[this.partnerId - 1].isOffMapOrOut(world) && !npcs[this.partnerId - 1].isImprisoned && !npcs[this.partnerId - 1].isExiled)
      ? npcs[this.partnerId - 1]
      : null;

    // v1.3.3: Stop Multi-Room Musical Chairs & protect Cultivator farmsteads/ledgers!
    const isAnchoredResident = (resident) => {
      if (!resident || resident.homeRoomId <= 0 || !world.getEstateIdForRoom) return false;
      const curEid = world.getEstateIdForRoom(resident.homeRoomId);
      if (curEid <= 0) return false;
      const curEst = world.getEstateById ? world.getEstateById(curEid) : null;
      if (!curEst) return false;
      if (curEst.roomCount >= 2) return true;
      if (resident.geniusRole === 'Cultivator' || (world.estateHasCultivatorInfra && world.estateHasCultivatorInfra(curEid))) return true;
      return false;
    };
    if (isAnchoredResident(this) || isAnchoredResident(partner)) {
      return false;
    }

    const isDeceasedKinEstate = (eid) => {
      const hist = world.estateHistory && world.estateHistory[eid];
      if (!hist) return false;
      if (hist.lastOwnerIds && hist.lastOwnerIds.length > 0) {
        for (let i = 0; i < hist.lastOwnerIds.length; i++) {
          const oid = hist.lastOwnerIds[i];
          const formerNpc = npcs[oid - 1];
          if (formerNpc && (this.isCloseKin(formerNpc) || (partner && partner.isCloseKin(formerNpc)))) {
            return true;
          }
          if (this.parentIds && (this.parentIds[0] === oid || this.parentIds[1] === oid)) return true;
          if (partner && partner.parentIds && (partner.parentIds[0] === oid || partner.parentIds[1] === oid)) return true;
        }
      }
      if (this.latePartnerName && hist.lastOwnerNames && hist.lastOwnerNames.indexOf(this.latePartnerName) !== -1) {
        return true;
      }
      return false;
    };

    // --- PASS 1: Whole-Estate Turnkey Reclamation (Scan ALL unclaimed intact Estates across the valley!) ---
    let bestEst = null;
    let bestClaimRoom = null;
    let bestFloorX = -1;
    let bestFloorY = -1;
    let bestIsKinEstate = false;
    let bestScore = -99999;

    if (world.estates && world.estates.length > 0) {
      for (let e = 0; e < world.estates.length; e++) {
        const est = world.estates[e];
        if (!est || Sim.isCivicEstate(est) || !est.roomIds || est.roomIds.length === 0) continue;
        if (world.overlapsActiveCivicProject && world.overlapsActiveCivicProject(est)) continue;
        if (world.gaolEstateId > 0 && est.id === world.gaolEstateId) continue;
        if (world.tavernEstateId > 0 && est.id === world.tavernEstateId) continue;
        if ((est.pendingHeirId || 0) > 0 && est.pendingHeirId !== this.id) {
          const pHeir = npcs[est.pendingHeirId - 1];
          if (pHeir && pHeir.alive && !pHeir.isOffMap && !pHeir.isExiled) continue;
        }

        const livingAdults = world.countEstateAdults ? world.countEstateAdults(est.id, npcs) : 0;
        if (livingAdults > 0) continue;

        const adultCap = world.getEstateAdultCap ? world.getEstateAdultCap(est.id) : (est.roomCount * 2);
        const incomingAdults = partner ? 2 : 1;
        if (incomingAdults > adultCap) continue;

        const primaryRoom = world.getRoomById(est.hearthRoomId || est.roomIds[0]) || world.getRoomById(est.roomIds[0]);
        if (!primaryRoom) continue;

        const dist = Math.abs(primaryRoom.cx - this.x) + Math.abs(primaryRoom.cy - this.y);
        if (dist > 72) continue;

        let floorX = -1;
        let floorY = -1;
        let bedCount = 0;
        let storedFood = 0;
        let hasHearth = false;
        let overlapsCemetery = false;

        for (let ri = 0; ri < est.roomIds.length && !overlapsCemetery; ri++) {
          const rm = world.getRoomById(est.roomIds[ri]);
          if (!rm) continue;
          for (let y = rm.minY; y <= rm.maxY && !overlapsCemetery; y++) {
            for (let x = rm.minX; x <= rm.maxX; x++) {
              if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(x, y, true)) {
                overlapsCemetery = true;
                break;
              }
              const t = world.grid[y][x];
              if (!t.isIndoors || t.roomId !== rm.id || t.onFire) continue;
              if (t.type === T.BED) bedCount++;
              else if (t.type === T.HEARTH) hasHearth = true;
              else if (t.storage) storedFood += Sim.NPCHelpers.countWeightedEdibleFood(t.storage);

              if (floorX < 0 && rm.id === primaryRoom.id && this.isPassableForPath(t) &&
                  !Sim.isAnyDoorTile(t.type) && t.type !== T.HEARTH && !t.type.isStorage) {
                floorX = x;
                floorY = y;
              }
            }
          }
        }
        if (overlapsCemetery || floorX < 0) continue;
        if (!this.canReachTileBFS(world, floorX, floorY, 56)) continue;

        const kinBonus = isDeceasedKinEstate(est.id) ? 140 : 0;
        const cultInfraBonus = (world.estateHasCultivatorInfra && world.estateHasCultivatorInfra(est.id)) ? 1000 : 0;
        const manorBonus = est.isStoneManor ? 38 : (est.isAllStone ? 18 : 0);
        const furnishBonus = (hasHearth ? 12 : 0) + Math.min(16, bedCount * 4) + Math.min(18, storedFood * 0.6);
        const score = cultInfraBonus + kinBonus + est.roomCount * 26 + est.totalTiles * 1.5 + manorBonus + furnishBonus - dist * 0.65;

        if (score > bestScore) {
          bestScore = score;
          bestEst = est;
          bestClaimRoom = primaryRoom;
          bestFloorX = floorX;
          bestFloorY = floorY;
          bestIsKinEstate = kinBonus > 0;
        }
      }
    }

    if (bestEst && bestClaimRoom) {
      const prevEst1 = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const prevEst2 = (partner && partner.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(partner.homeRoomId) : 0;

      const prevOwnProj = this.homeProject;
      this.houseX = bestFloorX;
      this.houseY = bestFloorY;
      this.homeRoomId = bestClaimRoom.id;
      this.homeX = bestClaimRoom.cx;
      this.homeY = bestClaimRoom.cy;
      this.homeProject = null;
      if (prevOwnProj && world.removeConstructionJob) {
        let shared = false;
        for (let si = 0; si < npcs.length; si++) {
          const o = npcs[si];
          if (o && o !== this && o !== partner && o.alive && !o.isExiled && isSameHomeProject(o.homeProject, prevOwnProj)) { shared = true; break; }
        }
        if (!shared) world.removeConstructionJob(prevOwnProj);
      }
      this.squatEstateId = 0;
      this.savedHomeShells = null;
      this._savedEstateSig = '';
      this.bedX = -1;
      this.bedY = -1;
      this.syncHomeRoom(world);
      if (this.geniusRole === 'Alchemist' && world.clearStaleAlchemistStationRefs) {
        world.clearStaleAlchemistStationRefs(this.id, bestEst.id);
        if (this.setCd && Sim.CD && Sim.CD.PROP_RELOCATE !== undefined) this.setCd(Sim.CD.PROP_RELOCATE, 0);
      }

      const householdClaimants = [this];
      if (partner) {
        const prevPartProj = partner.homeProject;
        partner.houseX = bestFloorX;
        partner.houseY = bestFloorY;
        partner.homeRoomId = bestClaimRoom.id;
        partner.homeX = bestClaimRoom.cx;
        partner.homeY = bestClaimRoom.cy;
        partner.homeProject = null;
        if (prevPartProj && world.removeConstructionJob) {
          let shared = false;
          for (let si = 0; si < npcs.length; si++) {
            const o = npcs[si];
            if (o && o !== partner && o !== this && o.alive && !o.isExiled && isSameHomeProject(o.homeProject, prevPartProj)) { shared = true; break; }
          }
          if (!shared) world.removeConstructionJob(prevPartProj);
        }
        partner.squatEstateId = 0;
        partner.savedHomeShells = null;
        partner._savedEstateSig = '';
        partner.bedX = -1;
        partner.bedY = -1;
        partner.syncHomeRoom(world);
        if (partner.geniusRole === 'Alchemist' && world.clearStaleAlchemistStationRefs) {
          world.clearStaleAlchemistStationRefs(partner.id, bestEst.id);
          if (partner.setCd && Sim.CD && Sim.CD.PROP_RELOCATE !== undefined) partner.setCd(Sim.CD.PROP_RELOCATE, 0);
        }
        householdClaimants.push(partner);
      }
      if (prevEst1 > 0 && prevEst1 !== bestEst.id && world.releaseVacatedEstateIfEmpty) {
        world.releaseVacatedEstateIfEmpty(prevEst1, npcs);
      }
      if (prevEst2 > 0 && prevEst2 !== bestEst.id && prevEst2 !== prevEst1 && world.releaseVacatedEstateIfEmpty) {
        world.releaseVacatedEstateIfEmpty(prevEst2, npcs);
      }
      for (let i = 0; i < npcs.length; i++) {
        const k = npcs[i];
        if (k && !k.isOffMapOrOut(world) && k.getStage() === 'Child' && k.parentIds &&
            (k.parentIds[0] === this.id || k.parentIds[1] === this.id ||
             (partner && (k.parentIds[0] === partner.id || k.parentIds[1] === partner.id)))) {
          k.houseX = bestFloorX;
          k.houseY = bestFloorY;
          k.homeRoomId = bestClaimRoom.id;
          k.homeX = bestClaimRoom.cx;
          k.homeY = bestClaimRoom.cy;
          householdClaimants.push(k);
        }
      }

      // Claim ALL connected rooms, beds, stocked granaries, hearth embers, & exterior porch lanterns across the entire Estate!
      let bedAssignIdx = 0;
      for (let ri = 0; ri < bestEst.roomIds.length; ri++) {
        const rm = world.getRoomById(bestEst.roomIds[ri]);
        if (!rm) continue;
        const minY = Math.max(1, rm.minY - 1);
        const maxY = Math.min(world.h - 2, rm.maxY + 1);
        const minX = Math.max(1, rm.minX - 1);
        const maxX = Math.min(world.w - 2, rm.maxX + 1);

        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const t = world.grid[y][x];
            const idx = y * world.w + x;
            if (t.isIndoors && t.roomId === rm.id) {
              if (t.storage) {
                const prevOwner = t.storage.ownerId > 0 ? npcs[t.storage.ownerId - 1] : null;
                if (!prevOwner || prevOwner.isOffMapOrOut(world) || prevOwner.isExiled) {
                  t.storage.ownerId = this.id;
                  t.storage.campX = bestFloorX;
                  t.storage.campY = bestFloorY;
                }
              } else if (t.type === T.BED) {
                const prevBedOwner = t.bedOwnerId > 0 ? npcs[t.bedOwnerId - 1] : null;
                if (!prevBedOwner || prevBedOwner.isOffMapOrOut(world) || !prevBedOwner.isInMyEstate(world, rm.id)) {
                  const assignee = householdClaimants[Math.min(bedAssignIdx, householdClaimants.length - 1)];
                  t.bedOwnerId = assignee.id;
                  if (bedAssignIdx < householdClaimants.length) {
                    assignee.bedX = x;
                    assignee.bedY = y;
                  }
                  bedAssignIdx++;
                }
              } else if (t.type === T.HEARTH) {
                t.orphanedTicks = 0;
                if (t.fuel <= 0) {
                  if (this.inventory.wood >= 1) {
                    this.inventory.wood--;
                    t.fuel = 150;
                  } else {
                    t.fuel = 85;
                  }
                  t.temp = 240;
                  world.lightDirty = true;
                }
              }
            } else if (world.porchLanternGrid && world.porchLanternGrid[idx] === 2 &&
                       (world.structureEstateGrid[idx] === bestEst.id || world.wallBordersSpecificRoom(x, y, rm.id))) {
              world.porchLanternGrid[idx] = 1;
              t.lampOutReason = '';
            }
          }
        }
      }

      world.clearEstateVacancyState && world.clearEstateVacancyState(bestEst.id);
      world._estateResCacheTick = -999;
      world.lightDirty = true;
      if (world.recalculateLightGrid) world.recalculateLightGrid();

      // Clear genuine squatters (never innocent Commonfolk/builders!) and cap confrontation to 1 active brawl per claim
      for (let i = 0; i < npcs.length; i++) {
        const sq = npcs[i];
        if (!sq || sq.isOffMapOrOut(world) || sq === this || sq === partner) continue;
        const sqTile = world.inBounds(sq.x, sq.y) ? world.grid[sq.y][sq.x] : null;
        const sqIndoorsHere = Boolean(
          sqTile && sqTile.isIndoors && sqTile.roomId > 0 &&
          world.getEstateIdForRoom && world.getEstateIdForRoom(sqTile.roomId) === bestEst.id
        );
        const sqHere = sq.squatEstateId === bestEst.id ||
          (!sq.isCommonfolk && sq.homeRoomId <= 0 && (sq.isExiled || sq.calling === 'Drifter') && sqIndoorsHere);
        if (!sqHere) continue;
        if (this.combatTargetId > 0) {
          sq.squatEstateId = 0;
          if (world.relocateEvictedSquatter) world.relocateEvictedSquatter(bestEst, sq, npcs);
        } else if (this.confrontEstateSquatter) {
          this.confrontEstateSquatter(world, bestEst, sq, npcs, log);
        } else {
          sq.squatEstateId = 0;
        }
      }

      const tierDesc = bestEst.isStoneManor
        ? `${bestEst.roomCount}-room Stone Manor`
        : (bestEst.roomCount >= 2 ? `${bestEst.roomCount}-room ${bestEst.isAllStone ? 'stone ' : ''}homestead` : (bestEst.isAllStone ? 'old stone cottage' : 'old wood cottage'));
      if (bestEst.houseName) {
        this.dynastyFounderId = bestEst.founderId || this.dynastyFounderId || 0;
        this.dynastyHouseName = bestEst.houseName;
        if (partner) {
          partner.dynastyFounderId = bestEst.founderId || partner.dynastyFounderId || 0;
          partner.dynastyHouseName = bestEst.houseName;
        }
      }
      const kinTag = bestIsKinEstate ? 'ancestral ' : '';
      const claimDisp = world.getEstateDisplayName ? world.getEstateDisplayName(bestEst.id, npcs) : `Estate #${bestEst.id}`;
      this.addJournal(world, `Reclaimed ${kinTag}${claimDisp} (${tierDesc})`);
      if (partner) {
        partner.addJournal(world, `Moved into ${kinTag}${claimDisp} (${tierDesc}) with ${this.name}`);
      }
      if (this.combatTargetId <= 0) {
        this.action = `Claimed ${kinTag}${tierDesc}`;
        this.say(`Reclaiming this ${kinTag}${tierDesc}—hearth and roof ready for us!`, 'eureka', true, 'Claimed an empty cottage!');
      }
      if (typeof log === 'function') {
        log(`${this.name}${partner ? ` & ${partner.name}` : ''} inherited unoccupied ${kinTag}${world.getEstateDisplayName ? world.getEstateDisplayName(bestEst.id, npcs) : `Estate #${bestEst.id}`} (${tierDesc}, ${bestEst.roomCount} Rms)!`, 'build', { pos: [bestClaimRoom.cx, bestClaimRoom.cy], npcId: this.id });
      }
      this.moveCooldown = 4;
      return true;
    }

    // --- PASS 2: Damaged / Half-Burned Ruin Rehab (1-4 missing perimeter walls/doors) ---
    if (world.estateHistory && !this.homeProject) {
      let bestRuinEid = 0;
      let bestRuinShells = null;
      let bestRuinScore = -99999;

      for (const eidStr in world.estateHistory) {
        const eid = Number(eidStr);
        if (!eid || world._estateById[eid]) continue; // Already intact (handled in Pass 1)
        const hist = world.estateHistory[eid];
        if (!hist || hist.tierLabel === 'Town Jail' || hist.tierLabel === 'Civic Stone Gaol' || !hist.shells || hist.shells.length === 0) continue;

        // Skip if another living villager already owns/is repairing this ruin
        let claimedByOther = false;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o.isOffMapOrOut(world) || o === this || o.isExiled) continue;
          if (o.savedHomeShells && o.savedHomeShells.some((s) => s.estateId === eid)) {
            claimedByOther = true;
            break;
          }
          if (o.homeProject && o.homeProject.baseEstateId === eid) {
            claimedByOther = true;
            break;
          }
        }
        if (claimedByOther) continue;

        const sh0 = hist.shells[0];
        if (!sh0 || sh0.w < 3 || sh0.h < 3) continue;
        const centerDist = Math.abs((sh0.x0 + (sh0.w >> 1)) - this.x) + Math.abs((sh0.y0 + (sh0.h >> 1)) - this.y);
        if (centerDist > 54) continue;

        let totalMissing = 0;
        let totalRemnants = 0;
        let blockedOrHot = false;
        const copiedShells = [];

        for (let si = 0; si < hist.shells.length && !blockedOrHot; si++) {
          const sh = hist.shells[si];
          if (sh.x0 < 1 || sh.y0 < 1 || sh.x0 + sh.w >= world.w || sh.y0 + sh.h >= world.h) {
            blockedOrHot = true;
            break;
          }
          for (let y = sh.y0; y < sh.y0 + sh.h && !blockedOrHot; y++) {
            for (let x = sh.x0; x < sh.x0 + sh.w; x++) {
              const t = world.grid[y][x];
              if (t.onFire || (t.type !== T.HEARTH && t.temp >= 65) || t.type === T.WATER ||
                  (world.isHardNaturalObstacle ? world.isHardNaturalObstacle(t.type) : t.type === T.STONE_NODE)) {
                blockedOrHot = true;
                break;
              }
              if (t.isIndoors && t.roomId > 0) {
                blockedOrHot = true;
                break;
              }
              const tp = t.type;
              if (tp === T.IRON_BAR_WALL || tp === T.CELL_DOOR || tp === T.BREWING_VAT || tp === T.TAVERN_TABLE || tp === T.BAR_COUNTER ||
                  (world.isTileInGaolZone && world.isTileInGaolZone(x, y, 1)) ||
                  (world.isTileInTavernZone && world.isTileInTavernZone(x, y, 1)) ||
                  (world.isTileInMootHallZone && world.isTileInMootHallZone(x, y, 1, true)) ||
                  (world.isTileInCemeteryZone && world.isTileInCemeteryZone(x, y, true))) {
                blockedOrHot = true;
                break;
              }
              if (Sim.isWallTile(tp) || Sim.isHouseDoorTile(tp) ||
                  tp === T.BED || tp === T.HEARTH || tp.isFloor || tp.isStorage) {
                totalRemnants++;
              }
              const onPerim = (x === sh.x0 || x === sh.x0 + sh.w - 1 || y === sh.y0 || y === sh.y0 + sh.h - 1);
              if (onPerim) {
                if (x === sh.doorX && y === sh.doorY) {
                  if (!Sim.isHouseDoorTile(tp)) totalMissing++;
                } else if (!Sim.isSolidWallTile(tp)) {
                  totalMissing++;
                }
              }
            }
          }
          copiedShells.push({
            estateId: eid,
            x0: sh.x0,
            y0: sh.y0,
            w: sh.w,
            h: sh.h,
            doorX: sh.doorX,
            doorY: sh.doorY,
            role: sh.role || 'hearth'
          });
        }

        if (blockedOrHot || totalRemnants < 4 || totalMissing < 1 || totalMissing > 4) continue;
        const inX = sh0.x0 + (sh0.w >> 1);
        const inY = sh0.y0 + (sh0.h >> 1);
        if (!world.inBounds(inX, inY) || !this.canReachTileBFS(world, inX, inY, 72)) continue;

        const kinBonus = isDeceasedKinEstate(eid) ? 120 : 0;
        const score = kinBonus + totalRemnants * 3 - totalMissing * 8 - centerDist * 0.6;
        if (score > bestRuinScore) {
          bestRuinScore = score;
          bestRuinEid = eid;
          bestRuinShells = copiedShells;
        }
      }

      if (bestRuinEid > 0 && bestRuinShells) {
        this.savedHomeShells = bestRuinShells;
        this._savedEstateSig = '';
        if (partner) {
          partner.savedHomeShells = bestRuinShells.map((s) => ({ ...s }));
        }
        world._estateResCacheTick = -999;
        if (this.tryStartDamagedHomeRepair(world, npcs, log)) {
          const ruinDisp = world.getEstateDisplayName ? world.getEstateDisplayName(bestRuinEid, npcs) : `Estate #${bestRuinEid}`;
          this.addJournal(world, `Claimed damaged ${ruinDisp} ruin to rebuild`);
          if (typeof log === 'function') {
            log(`${this.name} claimed damaged ${ruinDisp} and began repairing its breached walls!`, 'build', { pos: [this.x, this.y], npcId: this.id });
          }
          return true;
        }
      }
    }

    return false;
  },

  isLandGreedyBuilder() {
    if (this.hasTrait('turf_builder')) return true;
    if (this.hasTrait('pacifist') || this.hasTrait('peacemaker') || this.hasTrait('caretaker')) return false;
    return this.hasTrait('covetous') ||
           this.hasTrait('brawler') ||
           this.hasTrait('cold_blooded') ||
           this.hasTrait('paranoid') ||
           (this.dna.aggression > 0.56 && this.dna.empathy < 0.42);
  },

  getPlotAmbitionProfile(world = null) {
    const w = world || this._world;
    const isTurfBuilder = this.hasTrait('turf_builder');
    const isHighStatus = Boolean(
      isTurfBuilder ||
      this.calling === 'Mason' ||
      this.hasTrait('master_mason') ||
      this.geniusRole === 'Alchemist' ||
      this.hasTrait('workaholic') ||
      (w && w.getCouncilTitle && w.getCouncilTitle(this.id)) ||
      this._graduatedFromLoft ||
      (!this.isCommonfolk && ((this.inventory.wood || 0) + (this.inventory.stone || 0) >= 6))
    );
    const prefersCore = !isHighStatus && (
      this.isCommonfolk ||
      this.getStage() === 'Elder' ||
      this.dna.caution > 0.55 ||
      this.hasTrait('coward')
    );
    return { isTurfBuilder, isHighStatus, prefersCore };
  },

  isActivelyCommittingCrimeOnEstate(world, actor, owner = null, estateId = 0) {
    if (!actor) return false;
    if (actor.caughtTheftTimer > 0 || actor.isCondemned || actor.bloodiedTimer > 0) return true;
    if (actor._stalkingMurderActive && (!owner || !actor._stalkTargetId || actor._stalkTargetId === owner.id)) {
      return true;
    }
    if (actor._arsonTarget && world) {
      if (estateId <= 0) return true;
      const ax = actor._arsonTarget.x;
      const ay = actor._arsonTarget.y;
      if (world.inBounds(ax, ay)) {
        const atLot = world.getLotEstateAt ? world.getLotEstateAt(ax, ay) : 0;
        const atStruct = world.structureEstateGrid ? world.structureEstateGrid[ay * world.w + ax] : 0;
        if (atLot === estateId || atStruct === estateId) return true;
      }
    }
    const tag = actor._activeIntentTag || '';
    if (tag === 'sneak_pilfer' || tag === 'sneak_poach' || tag === 'sneak_arson' ||
        tag === 'sneak_sabotage' || tag === 'sneak_murder') {
      return true;
    }
    if (actor._stalkTargetId > 0 && (!owner || actor._stalkTargetId === owner.id)) {
      return true;
    }
    return false;
  },

  shouldAllowTurfConflict(world, actor, owner, estateId = 0) {
    if (!actor || !owner) return false;
    // Different Faction / Outcast: preserve full turf-war, encroachment & boundary-brawl hostility
    if (!owner.isSameClanFaction || !owner.isSameClanFaction(world, actor)) return true;

    const activeCrime = this.isActivelyCommittingCrimeOnEstate(world, actor, owner, estateId);
    if ((owner.partnerId === actor.id || actor.partnerId === owner.id) && !activeCrime) return false;

    const trOwnerToActor = owner.getTrust ? owner.getTrust(actor.id) : 0;
    const trActorToOwner = actor.getTrust ? actor.getTrust(owner.id) : 0;

    // 3. Existing Severe Grudge (<= -0.55) or blood vendetta
    if (trOwnerToActor <= -0.55 || trActorToOwner <= -0.55 ||
        owner.vendettaTargetId === actor.id || actor.vendettaTargetId === owner.id) {
      return true;
    }

    // 2. Hostile/Greedy Trespasser or active crime on estate
    if (activeCrime ||
        actor.hasTrait('brawler') || actor.hasTrait('homewrecker') ||
        actor.hasTrait('covetous') || actor.hasTrait('poacher') || actor.hasTrait('bloodthirsty')) {
      return true;
    }

    // 1. Territorial Defender (paranoid/recluse require trust < -0.2 so they don't attack friendly allies unprovoked)
    if (owner.hasTrait('hoarder') || owner.hasTrait('brawler') ||
        owner.hasTrait('vengeful') || owner.hasTrait('bloodthirsty')) {
      return true;
    }
    if ((owner.hasTrait('paranoid') || owner.hasTrait('recluse')) && trOwnerToActor < -0.2) {
      return true;
    }
    return false;
  },

  hasActiveEstateFeudWith(world, estateIdA, estateIdB) {
    if (!world || !world.feudPairs || estateIdA <= 0 || estateIdB <= 0 || estateIdA === estateIdB) return false;
    const minE = Math.min(estateIdA, estateIdB);
    const maxE = Math.max(estateIdA, estateIdB);
    const startDay = world.feudPairs[`${minE}:${maxE}`];
    if (startDay === undefined) return false;
    const coolDays = Sim.CONFIG.FEUD_COOL_DAYS || 18;
    return (world.day - startDay) < coolDays;
  },

  // v1.3.3: Calm village yard foot traffic — require active feud, severe grudge, crime/greedy trespasser, or faction-scaled territorial defender!
  canTriggerYardBoundaryBrawl(world, trespasser, defender, defenderEstateId) {
    if (!trespasser || !defender || trespasser.isExiled || defender.isExiled) return false;
    if (trespasser.geniusRole === 'Sleuth' || defender.geniusRole === 'Sleuth') return false;
    const activeCrime = this.isActivelyCommittingCrimeOnEstate(world, trespasser, defender, defenderEstateId);
    if (world.tickCount < (trespasser._migrantGraceUntil || 0) && !activeCrime) return false;
    if (defender.isClanmateOf && defender.isClanmateOf(trespasser)) {
      return Boolean(activeCrime);
    }
    const tr = defender.getTrust ? defender.getTrust(trespasser.id) : 0;
    const trRev = trespasser.getTrust ? trespasser.getTrust(defender.id) : 0;
    const tEstId = (trespasser.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(trespasser.homeRoomId) : 0;
    const hasActiveFeud = this.hasActiveEstateFeudWith(world, defenderEstateId, tEstId);

    if (hasActiveFeud || tr <= -0.55 || trRev <= -0.55 || defender.vendettaTargetId === trespasser.id) {
      return true;
    }
    if (activeCrime) return true;

    const sameClan = Boolean(defender.isSameClanFaction && defender.isSameClanFaction(world, trespasser));
    const isPeacefulPasserby = trespasser.hasTrait('pacifist') || trespasser.hasTrait('caretaker');
    const isHostileGreedy = !isPeacefulPasserby && (
      trespasser.hasTrait('covetous') || trespasser.hasTrait('poacher') ||
      trespasser.hasTrait('homewrecker') || trespasser.hasTrait('bloodthirsty')
    );
    if (isHostileGreedy) {
      if (!sameClan) return defender.partnerId !== trespasser.id && tr < 0.25;
      return tr < -0.25;
    }

    const isTerritorialDef = defender.hasTrait('brawler') || defender.hasTrait('hoarder') ||
      defender.hasTrait('recluse') || defender.hasTrait('paranoid') || defender.hasTrait('vengeful');
    if (isTerritorialDef && !isPeacefulPasserby && defender.partnerId !== trespasser.id) {
      if (!sameClan) return tr < -0.15;
      return tr < -0.45;
    }
    return false;
  },

  // v1.1.1 / v1.2.3: Register household turf feuds with 18-day natural cooling without resetting timer on minor yard shoves!
  ensureTurfFeudCounted(world, npcs, myEstateId, rival) {
    if (!world || !npcs || !rival || this.isOffMapOrOut(world) || rival.isOffMapOrOut(world)) return false;
    const rivalEstId = (rival.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(rival.homeRoomId) : 0;
    if (this.isClanmateOf && this.isClanmateOf(rival) &&
        !this.isActivelyCommittingCrimeOnEstate(world, rival, this, myEstateId) &&
        !this.isActivelyCommittingCrimeOnEstate(world, this, rival, rivalEstId)) {
      return false;
    }
    if (this.isSameClanFaction && this.isSameClanFaction(world, rival) &&
        !this.shouldAllowTurfConflict(world, rival, this, myEstateId) &&
        !this.shouldAllowTurfConflict(world, this, rival, rivalEstId)) {
      return false;
    }
    const sideA = myEstateId > 0 ? myEstateId : (1000 + this.id);
    const sideB = rivalEstId > 0 ? rivalEstId : (1000 + rival.id);
    if (sideA === sideB) return false;
    const minE = Math.min(sideA, sideB);
    const maxE = Math.max(sideA, sideB);
    const pairKey = `${minE}:${maxE}`;
    const coolDays = Sim.CONFIG.FEUD_COOL_DAYS || 18;

    const alreadyActive = Boolean(world.feudPairs && world.feudPairs[pairKey] !== undefined && (world.day - world.feudPairs[pairKey]) < coolDays);
    if (!alreadyActive) {
      this.turfFeuds[rival.id] = world.day;
      rival.turfFeuds[this.id] = world.day;
      if (world.feudPairs) world.feudPairs[pairKey] = world.day;
      world._dangerForecastTick = -999;
      world.stats.turfFeuds = (world.stats.turfFeuds || 0) + 1;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o.isOffMapOrOut(world) || o.isExiled || o.getStage() === 'Child') continue;
        const oEst = (o.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(o.homeRoomId) : 0;
        if (myEstateId > 0 && oEst === myEstateId) {
          o.turfFeuds[rival.id] = world.day;
          rival.turfFeuds[o.id] = world.day;
        } else if (rivalEstId > 0 && oEst === rivalEstId) {
          o.turfFeuds[this.id] = world.day;
          this.turfFeuds[o.id] = world.day;
        }
      }
      return true;
    }
    return false;
  },

  triggerTerritoryFeud(world, npcs, victimEstateId, tx, ty, log) {
    if (!world || !npcs || this.isCommonfolk || this.isOffMapOrOut(world) || !victimEstateId || victimEstateId <= 0) return false;
    const myEstateId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    if (myEstateId > 0 && myEstateId === victimEstateId) return false;

    const minE = Math.min(myEstateId || (1000 + this.id), victimEstateId);
    const maxE = Math.max(myEstateId || (1000 + this.id), victimEstateId);
    const pairKey = `${minE}:${maxE}`;
    if (world.feudPairs && world.feudPairs[pairKey] && (world.day - world.feudPairs[pairKey]) < 10) {
      return false;
    }

    const mySide = [];
    const victimSide = [];
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o.alive || o.isExiled || o.getStage() === 'Child') continue;
      const oEst = world.getEstateIdForRoom ? world.getEstateIdForRoom(o.homeRoomId) : 0;
      if (o === this || (myEstateId > 0 && oEst === myEstateId)) {
        mySide.push(o);
      } else if (oEst === victimEstateId) {
        victimSide.push(o);
      }
    }
    if (victimSide.length === 0) return false;

    let leadVictim = null;
    for (let i = 0; i < victimSide.length; i++) {
      if (this.shouldAllowTurfConflict(world, this, victimSide[i], victimEstateId)) {
        leadVictim = victimSide[i];
        break;
      }
    }
    if (!leadVictim) return false;

    if (world.feudPairs) world.feudPairs[pairKey] = world.day;
    const trustDrop = -(0.58 + Math.random() * 0.22); // -0.58 to -0.80 household trust plunge!
    for (let a = 0; a < mySide.length; a++) {
      const m = mySide[a];
      for (let b = 0; b < victimSide.length; b++) {
        const v = victimSide[b];
        if ((m === this && v === leadVictim) || !m.isSameClanFaction || !m.isSameClanFaction(world, v) ||
            this.shouldAllowTurfConflict(world, m, v, victimEstateId)) {
          m.adjustTrust(v.id, trustDrop * 0.85);
          v.adjustTrust(m.id, trustDrop);
          m.turfFeuds[v.id] = world.day;
          v.turfFeuds[m.id] = world.day;
        }
      }
    }

    world.stats.turfFeuds = (world.stats.turfFeuds || 0) + 1;
    this.addJournal(world, `Sparked a turf feud encroaching on ${leadVictim.name}'s homestead`);
    leadVictim.addJournal(world, `Furious over ${this.name}'s encroachment onto our yard`);
    leadVictim.say(`That's OUR homestead yard you're building on, ${this.name}!!`, 'danger', true, 'Protested territory encroachment!');
    this.say('Land belongs to whoever builds on it!', 'danger', true, 'Encroached on a neighbor\'s lot!');

    if (Sim.Logger) {
      Sim.Logger.record('TERRITORY_DISPUTE', `${this.name} encroached onto ${leadVictim.name}'s Estate #${victimEstateId} yard at (${tx},${ty})`, {
        subtype: 'lot_encroachment',
        encroacher: this.name,
        encroacherId: this.id,
        encroacherEstate: myEstateId,
        encroacherTraits: [...this.traits],
        victimHousehold: leadVictim.name,
        victimId: leadVictim.id,
        victimEstate: victimEstateId,
        trustDrop: +trustDrop.toFixed(2),
        pos: [tx, ty]
      }, world);
    }
    if (typeof log === 'function') {
      log(
        `TERRITORY FEUD! ${this.name} annexed land right into ${leadVictim.name}'s homestead yard at (${tx},${ty})—igniting a bitter property feud!`,
        'drama',
        { pos: [tx, ty], npcId: this.id }
      );
    }
    return true;
  },

  isMasonOrCouncilor(world = null) {
    const w = world || this._world;
    return Boolean(
      this.calling === 'Mason' ||
      this.hasTrait('master_mason') ||
      (w && w.getCouncilTitle && w.getCouncilTitle(this.id))
    );
  },

  wantsStone() {
    if (this.hasTrait('master_mason') || this.calling === 'Mason') return true;
    const score = this.dna.caution * 0.45 + this.memory.fireFear * 0.55 + this.memory.rotAwareness * 0.50;
    return score >= 0.52;
  },

  stepBridgeMaintenanceAndConstruction(world, npcs, log) {
    if (!world || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.geniusRole) return false;
    if (this.homeProject) return false;
    const T = Sim.CONFIG.TILES;
    const emitLog = typeof log === 'function' ? log : (world.log || null);
    const isMasterMason = this.hasTrait('master_mason');
    const isMasonOrMaster = this.calling === 'Mason' || isMasterMason;

    if (this.bridgeTarget) {
      return this.workOnBridge(world, emitLog);
    }

    // 1. Upgrade decaying WOOD_BRIDGE to permanent STONE_BRIDGE
    if ((isMasonOrMaster || this.memory.rotAwareness >= 0.4) && this.inventory.stone >= 2) {
      const cut = isMasonOrMaster ? 95 : 75;
      const weakBridge = this.findNearestReachableTile(world, T.WOOD_BRIDGE, 22, (t) => t.integrity < cut);
      if (weakBridge) {
        const d = Math.abs(weakBridge.x - this.x) + Math.abs(weakBridge.y - this.y);
        if (d <= 1) {
          world.setTile(weakBridge.x, weakBridge.y, T.STONE_BRIDGE, null, this);
          if (isMasonOrMaster) {
            world.grid[weakBridge.y][weakBridge.x].integrity = Math.round(T.STONE_BRIDGE.maxIntegrity * 1.35);
          }
          this.inventory.stone -= 2;
          if (this.clearTaskCommit) this.clearTaskCommit('bridge_repair');
          this.action = 'Upgraded bridge to stone!';
          this._didStationaryWork = true;
          this.say('Reinforcing rotting bridge with stone!', 'eureka', true);
          if (emitLog) emitLog(`${this.name} upgraded a decaying wooden bridge at (${weakBridge.x},${weakBridge.y}) to stone!`, 'build', { pos: [weakBridge.x, weakBridge.y], npcId: this.id });
          this.moveCooldown = 5;
          return true;
        } else if (this.moveAdjacentTo(world, weakBridge.x, weakBridge.y)) {
          if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'bridge_repair', 38);
          this.action = 'Heading to upgrade bridge';
          return true;
        } else {
          if (this.clearTaskCommit) this.clearTaskCommit('bridge_repair');
          this.blacklistTarget(world, weakBridge.x, weakBridge.y, 150);
        }
      }
    }

    // 2. Patch worn WOOD_BRIDGE planks
    if (this.inventory.wood >= 1) {
      const repairCut = isMasonOrMaster ? 80 : 55;
      const wornBridge = this.findNearestReachableTile(world, T.WOOD_BRIDGE, 20, (t) => t.integrity < repairCut);
      if (wornBridge) {
        const d = Math.abs(wornBridge.x - this.x) + Math.abs(wornBridge.y - this.y);
        if (d <= 1) {
          const bTile = world.grid[wornBridge.y][wornBridge.x];
          bTile.integrity = Math.min(T.WOOD_BRIDGE.maxIntegrity, bTile.integrity + (isMasonOrMaster ? 65 : 45));
          this.inventory.wood -= 1;
          if (this.clearTaskCommit) this.clearTaskCommit('bridge_repair');
          this.action = 'Repaired wooden bridge!';
          this._didStationaryWork = true;
          if (Math.random() < 0.12) this.say(Sim.pickBark(ESTATE_BARKS_BRIDGE_PATCH, this, world, 3));
          this.moveCooldown = 4;
          return true;
        } else if (this.moveAdjacentTo(world, wornBridge.x, wornBridge.y)) {
          if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'bridge_repair', 38);
          this.action = 'Heading to repair bridge';
          return true;
        } else {
          if (this.clearTaskCommit) this.clearTaskCommit('bridge_repair');
          this.blacklistTarget(world, wornBridge.x, wornBridge.y, 150);
        }
      }
    }

    // 3. Stake & construct new river bridge across the valley river
    const cov = world.getSpecialistCoverage ? world.getSpecialistCoverage(npcs) : null;
    const noRiverBridgeYet = world.hasAnyRiverBridge ? !world.hasAnyRiverBridge() : false;
    const allowCivicBuildRole = this.calling === 'Mason' || this.calling === 'Villager' ||
      isMasterMason || this.hasTrait('pathfinder') ||
      (noRiverBridgeYet && world.day >= 3 && !this.hasTrait('slothful')) ||
      (cov && cov.freeMasons === 0 && cov.freeVillagers === 0);
    const motivatedBuilder = isMasonOrMaster || this.hasTrait('pathfinder') ||
      noRiverBridgeYet || this.dna.industriousness > 0.45 || this.dna.sociability > 0.55;
    const bridgeRoll = (isMasterMason || (noRiverBridgeYet && this.calling === 'Mason')) ? 0.75
      : ((this.calling === 'Mason' || (noRiverBridgeYet && this.hasTrait('pathfinder'))) ? 0.65
        : (noRiverBridgeYet ? 0.30 : 0.22));
    if (allowCivicBuildRole && !this.bridgeTarget && motivatedBuilder && Math.random() < bridgeRoll) {
      if ((isMasterMason || (noRiverBridgeYet && this.calling === 'Mason')) && this.bridgeScanCooldown > 10) {
        this.bridgeScanCooldown = 10;
      }
      const spot = this.findRiverBridgeSpot(world);
      if (spot) {
        this.bridgeTarget = spot;
        this.say('Let us build a bridge across the river!', 'social');
        if (this.workOnBridge(world, emitLog)) return true;
      }
    }
    return false;
  },

  handleBuildingAndGathering(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    if (this.isCommonfolk) {
      if ((this.homeRoomId <= 0 || world.boardingHallProject) && this.tryBuildOrJoinBoardingHall) {
        return this.tryBuildOrJoinBoardingHall(world, npcs, log);
      }
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const isMasterMason = this.hasTrait('master_mason');

    // v1.1.9b: Never allow firebreak clearing, bridge scans, or ruin salvaging to preempt an active home blueprint or active home_furnish errand (e.g. carrying stone+wood home to build a hearth/bed/wall)!
    if (this.homeProject) {
      if (this.workOnHomeProject(world, npcs, log)) return true;
    }
    const activeHomeBuildAct = Boolean(
      (this._errandDomain === 'home_furnish' && world.tickCount < this._errandUntil) ||
      this._activeIntentTag === 'home_furnish' ||
      this._arrivedIntentTag === 'home_furnish'
    );
    const readyForHomeFurnish = this.homeRoomId > 0 && (
      activeHomeBuildAct ||
      (this.inventory.stone >= 2 && this.inventory.wood >= 1)
    );
    if (readyForHomeFurnish) {
      if (this.maintainAndFurnishHome(world, npcs, log)) return true;
    }

    if (this.stepBridgeMaintenanceAndConstruction(world, npcs, log)) {
      return true;
    }

    const cov = world.getSpecialistCoverage ? world.getSpecialistCoverage(npcs) : null;
    const allowCivicBuildRole = this.calling === 'Mason' || this.calling === 'Villager' ||
      isMasterMason || this.hasTrait('pathfinder') ||
      (cov && cov.freeMasons === 0 && cov.freeVillagers === 0);

    // v1.1.7: Masons & Master Masons (and active civic_lamp builders) flank completed river bridgeheads & crossroads with lamps!
    if ((this._errandDomain === 'civic_lamp' && world.tickCount < this._errandUntil) ||
        ((this.calling === 'Mason' || isMasterMason) && !this.hasActiveWorkErrand(world) && Math.random() < 0.45)) {
      if (this.tryBuildCivicLamp(world, npcs, log)) return true;
    }

    const campRad = this.memory.fireFear >= 0.35 ? 36 : 16;
    const camp = this.findNearestReachableTile(world, T.CAMPFIRE, campRad) ||
                 this.findNearestReachableTile(world, T.HEARTH, 16, (t) => t.fuel > 0);

    // 1. Clear bare-dirt firebreaks around outdoor campfires once fireFear >= 0.35
    // v1.1.9b: Respect active build/furnish errands, hold a sticky 'firebreak' commitment once started, and back off 120 ticks if no valid target is reachable!
    const committedFirebreak = this._errandDomain === 'firebreak' && world.tickCount < this._errandUntil;
    const canStartFirebreak = committedFirebreak || (
      !this.hasActiveWorkErrand(world) &&
      !activeHomeBuildAct &&
      world.tickCount >= (this._firebreakCooldownUntil || 0) &&
      !this.isIntentBlocked(world, 'clear_firebreak') &&
      !this.isActionBlocked(world, 'Moving to clear firebreak')
    );
    if (canStartFirebreak && camp && world.grid[camp.y][camp.x].type === T.CAMPFIRE &&
        !world.grid[camp.y][camp.x].isIndoors && this.memory.fireFear >= 0.35) {
      let grassRisk = null;
      if (committedFirebreak && world.inBounds(this._errandSpotX, this._errandSpotY) &&
          world.grid[this._errandSpotY][this._errandSpotX].type === T.GRASS &&
          !this.isTargetBlacklisted(world, this._errandSpotX, this._errandSpotY)) {
        grassRisk = { x: this._errandSpotX, y: this._errandSpotY };
      } else {
        grassRisk = this.findAdjacentGrassToFire(world, camp.x, camp.y);
      }
      if (grassRisk) {
        const d = Math.abs(grassRisk.x - this.x) + Math.abs(grassRisk.y - this.y);
        if (d <= 1) {
          world.setTile(grassRisk.x, grassRisk.y, T.DIRT);
          this.clearWorkErrand('firebreak');
          this.action = 'Clearing dirt firebreak!';
          if (!this.milestones.firebreak) {
            this.milestones.firebreak = true;
            this.say('Scraping grass back for a firebreak!', 'eureka', true);
            log(`${this.name} started clearing bare-dirt firebreaks around camp (${camp.x},${camp.y})!`, 'build', { pos: [camp.x, camp.y], npcId: this.id });
          }
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        } else if (this.moveAdjacentTo(world, grassRisk.x, grassRisk.y)) {
          this.commitWorkErrand(world, 'firebreak', 45, 'firebreak', grassRisk.x, grassRisk.y);
          this._activeIntentTag = 'clear_firebreak';
          this.action = 'Moving to clear firebreak';
          return true;
        } else {
          this.blacklistTarget(world, grassRisk.x, grassRisk.y, 140);
          this.clearWorkErrand('firebreak');
          this._firebreakCooldownUntil = world.tickCount + 120;
        }
      } else {
        this.clearWorkErrand('firebreak');
        this._firebreakCooldownUntil = world.tickCount + 120;
      }
    }

    // 2. Salvage stray rotted/orphaned wall ruins to keep village streets clean!
    if (allowCivicBuildRole && this.dna.industriousness > 0.35 && this.freeCarrySpace() > 0 && Math.random() < 0.35) {
      const prefMat = this.wantsStone() ? 'stone' : null;
      if (this.trySalvageRuin(world, npcs, prefMat, log)) return true;
    }

    // 3. If we already own an enclosed home, check household overcrowding first, then retrofit walls to stone, repair wear, or furnish with Hearth & Storage!
    if (this.homeRoomId > 0) {
      if (this.tryBranchOvercrowdedHousehold(world, npcs, log)) {
        if (this.homeRoomId <= 0 && this.homeProject) {
          return this.workOnHomeProject(world, npcs, log);
        }
        return true;
      }
      if (this.maintainAndFurnishHome(world, npcs, log)) return true;
      // v1.1.8: Masons & Pathfinders pave busy village desire paths into permanent Cobble Trade Roads!
      if ((this.calling === 'Mason' || this.hasTrait('pathfinder') || this.hasTrait('master_mason')) &&
          this.tryPaveCobbleRoad(world, npcs, log)) {
        return true;
      }
      const inQuarryTrekEst = this._actLockDomain === 'quarry_trek' && world.tickCount < (this._actLockUntil || 0);
      const winterFoodTarget = world.season === 'Autumn' ? 10.0 : 8.0;
      if (world.season !== 'Winter' && !inQuarryTrekEst && this.situation.campFoodPerPerson < winterFoodTarget && this.freeCarrySpace() >= 2 && this.campHasStorageRoom(world) &&
          !(this.isEurekaChoreExempt && this.isEurekaChoreExempt(world)) &&
          !(this.shouldStaySheltered && this.shouldStaySheltered(world)) &&
          !(this._errandDomain === 'eureka_ledger' && world.tickCount < this._errandUntil) &&
          !(this.calling !== 'Provisioner' && this.calling !== 'Villager' && this.isFoodCoveredBySpecialists && this.isFoodCoveredBySpecialists(world, npcs))) {
        if (this.seekAndHarvest(world, T.BERRY_BUSH, 'Stocking berries for winter', log, false)) return true;
      }
      if ((world.season === 'Autumn' || world.season === 'Winter') && this.inventory.wood < 3 && this.freeCarrySpace() >= 2 &&
          !(this.isEurekaChoreExempt && this.isEurekaChoreExempt(world)) &&
          !(this.shouldStaySheltered && this.shouldStaySheltered(world)) &&
          !(this.wouldTriggerWeatherOrDuskRetreat && this.wouldTriggerWeatherOrDuskRetreat(world)) &&
          !(this.calling !== 'Grove Tender' && this.calling !== 'Villager' && this.isWoodCoveredBySpecialists && this.isWoodCoveredBySpecialists(world, npcs))) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 3 - this.inventory.wood, 22)) return true;
        if (this.seekAndHarvest(world, T.TREE, 'Chopping winter firewood', log, true)) return true;
      }
      return false;
    }

    // 3b. v1.1.5 Ruin Recovery: if our cottage lost walls/door to fire, rot, or sabotage, rebuild it before planning a new cabin!
    if (this.homeRoomId <= 0 && !this.homeProject && this.savedHomeShells && this.savedHomeShells.length > 0) {
      if (this.tryStartDamagedHomeRepair(world, npcs, log)) {
        if (this.workOnHomeProject(world, npcs, log)) return true;
      } else if (this.hasCoolingDamagedHome(world)) {
        return false;
      }
    }

    // 4. Homeless Adults plan & construct experimental enclosed homes with 2-tile walkable streets!
    if (this.getStage() === 'Adult') {
      if (!this.homeProject && this.homePlanCooldown <= 0) {
        this.planHomeProject(world, npcs, camp);
      }
      if (this.homeProject) {
        if (this.workOnHomeProject(world, npcs, log)) return true;
      }
    }

    return false;
  },

  isTileInAnyHomeProject(npcs, tx, ty) {
    if (this._world) {
      if (this._world.isTileInGaolZone && this._world.isTileInGaolZone(tx, ty, 1)) return true;
      if (this._world.isTileInTavernZone && this._world.isTileInTavernZone(tx, ty, 1)) return true;
      if (this._world.isTileInMootHallZone && this._world.isTileInMootHallZone(tx, ty, 1, true)) return true;
      if (this._world.isTileInCemeteryZone && this._world.isTileInCemeteryZone(tx, ty, true)) return true;
      if (this._world.overlapsAnyPlannedProject && this._world.overlapsAnyPlannedProject(tx, ty, 1, 1, 1, null, npcs)) return true;
    }
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.alive || n.isExiled || !n.homeProject) continue;
      const p = n.homeProject;
      if (tx >= p.x0 - 1 && tx <= p.x0 + p.w && ty >= p.y0 - 1 && ty <= p.y0 + p.h) {
        return true;
      }
    }
    return false;
  },

  trySalvageRuin(world, npcs, wantMat, log) {
    if (this.isOffMapOrOut(world) || this.freeCarrySpace() <= 0 ||
        this.isIntentBlocked(world, 'salvage_ruin') ||
        this.isActionBlocked(world, 'Heading to salvage ruins')) {
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const homeAnchor = this.getHomeSearchAnchor ? this.getHomeSearchAnchor(world) : { x: this.x, y: this.y, isHome: false };
    const hMinY = Math.max(1, homeAnchor.y - 14);
    const hMaxY = Math.min(world.h - 2, homeAnchor.y + 14);
    const hMinX = Math.max(1, homeAnchor.x - 14);
    const hMaxX = Math.min(world.w - 2, homeAnchor.x + 14);
    const needSelfPass = Math.abs(this.x - homeAnchor.x) + Math.abs(this.y - homeAnchor.y) > 4;

    let bestX = -1;
    let bestY = -1;
    let bestScore = 9999;

    const totalPasses = needSelfPass ? 2 : 1;
    for (let pass = 0; pass < totalPasses; pass++) {
      const minY = pass === 0 ? hMinY : Math.max(1, this.y - 12);
      const maxY = pass === 0 ? hMaxY : Math.min(world.h - 2, this.y + 12);
      const minX = pass === 0 ? hMinX : Math.max(1, this.x - 12);
      const maxX = pass === 0 ? hMaxX : Math.min(world.w - 2, this.x + 12);

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (pass === 1 && x >= hMinX && x <= hMaxX && y >= hMinY && y <= hMaxY) continue;
          if (this.isTargetBlacklisted(world, x, y)) continue;
          const t = world.grid[y][x];
          if (t.onFire) continue;
    if (t.type === T.DEAD_DROP || t.type === T.OCCULT_SHRINE) continue;
          // v1.7.2: Allow Masons/specialists to salvage ownerless exposed ruin MORGUE_SLABs after grace period
          if (t.type === T.MORGUE_SLAB && (wantMat === 'stone' || !wantMat) && !t.morgueBody) {
            const isExposed = !t.isIndoors && (!world.roomGrid || world.roomGrid[y * world.w + x] === 0);
            const ownerObj = (t.morgueOwnerId > 0 && npcs) ? npcs[t.morgueOwnerId - 1] : null;
            const ownerAliveHere = Boolean(ownerObj && ownerObj.alive && !ownerObj.isExiled && ownerObj.homeRoomId > 0 &&
              ownerObj.homeRoomId === t.roomId);
            if (isExposed && !ownerAliveHere && (!t.orphanedSinceTick || (world.tickCount - t.orphanedSinceTick) >= 420)) {
              const ds = Math.abs(x - this.x) + Math.abs(y - this.y);
              if (ds < bestScore) {
                bestScore = ds;
                bestX = x;
                bestY = y;
              }
            }
            continue;
          }
          if (t.type !== T.WOOD_WALL && t.type !== T.STONE_WALL) continue;
          if (wantMat === 'wood' && t.type !== T.WOOD_WALL) continue;
          if (wantMat === 'stone' && t.type !== T.STONE_WALL) continue;

          // Never salvage walls belonging to the planned/active Civic Stone Gaol (+1-tile buffer), Civic Tavern (+1-tile buffer), Moot Hall (+1-tile buffer), Boarding Hall, Consecrated Cemetery (+1-tile border), an enclosed/recoverable estate, a damaged home awaiting repair, or an active home blueprint!
          if (world.isTileInGaolZone && world.isTileInGaolZone(x, y, 1)) continue;
          if (world.isTileInTavernZone && world.isTileInTavernZone(x, y, 1)) continue;
          if (world.isBreachedTavernTile && world.isBreachedTavernTile(x, y, 1)) continue;
          if (world.isTileInMootHallZone && world.isTileInMootHallZone(x, y, 1, true)) continue;
          if (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(x, y, 2, 2)) continue;
          if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(x, y, true)) continue;
          const cellIdxS = y * world.w + x;
          const sEid = world.structureEstateGrid ? world.structureEstateGrid[cellIdxS] : 0;
          const rEidCheck = world.ruinEstateGrid ? world.ruinEstateGrid[cellIdxS] : 0;
          const borderRm = world.wallBordersIndoorRoom ? world.wallBordersIndoorRoom(x, y) : 0;
          const borderEid = borderRm > 0 && world.getEstateIdForRoom ? world.getEstateIdForRoom(borderRm) : 0;
          const derelictEid = this._isDerelictEstateId(world, npcs, sEid)
            ? sEid
            : (this._isDerelictEstateId(world, npcs, borderEid)
              ? borderEid
              : (this._isDerelictEstateId(world, npcs, rEidCheck) ? rEidCheck : 0));
          const isDerelictTarget = derelictEid > 0;
          if (!isDerelictTarget) {
            if (world.structureEstateGrid && world.structureEstateGrid[cellIdxS] > 0) continue;
            if (world.wallBordersIndoorRoom(x, y) > 0) continue;
          }
          if (this.isTileInAnyHomeProject(npcs, x, y)) continue;
          if (this.isTileInAnySavedHomeShell(npcs, x, y)) continue;
          if (!isDerelictTarget && world.ruinEstateGrid && world.ruinEstateGrid[cellIdxS] > 0) {
            const rEid = world.ruinEstateGrid[cellIdxS];
            const rHist = world.estateHistory ? world.estateHistory[rEid] : null;
            if (rHist) {
              const recentlyVacated = (rHist.vacatedDay !== undefined && (world.day - rHist.vacatedDay) < 2);
              let hasSurvivingShell = false;
              if (rHist.shells && world._shellSurvivingWallCount) {
                for (let si = 0; si < rHist.shells.length; si++) {
                  if (world._shellSurvivingWallCount(rHist.shells[si]) >= 4) {
                    hasSurvivingShell = true;
                    break;
                  }
                }
              }
              if (recentlyVacated || hasSurvivingShell) continue;
            }
          }

          if (!isDerelictTarget) {
            // Never let low integrity (`rotted`) bypass structural connectivity — only truly isolated stray stubs may be salvaged!
            const adjWalls = world.countAdjacentWalls(x, y);
            if (adjWalls > 1) continue;
            if (t.type === T.STONE_WALL && adjWalls >= 1) continue;
            let touchesCabinRemnant = false;
            for (let di = 0; di < 4; di++) {
              const fx = x + DIRS_4[di][0];
              const fy = y + DIRS_4[di][1];
              if (!world.inBounds(fx, fy)) continue;
              const ftp = world.grid[fy][fx].type;
              if (ftp.isFloor || ftp === T.BED || ftp === T.HEARTH || Sim.isHouseDoorTile(ftp) || ftp.isStorage ||
                  ftp === T.BREWING_VAT || ftp === T.BAR_COUNTER || ftp === T.TAVERN_TABLE) {
                touchesCabinRemnant = true;
                break;
              }
            }
            if (touchesCabinRemnant) continue;
          }

          const d = Math.abs(x - this.x) + Math.abs(y - this.y);
          if (d < bestScore) {
            bestScore = d;
            bestX = x;
            bestY = y;
          }
        }
      }
    }

    if (bestX < 0) return false;
    const bestDist = Math.abs(bestX - this.x) + Math.abs(bestY - this.y);

    if (bestDist <= 1) {
      const t = world.grid[bestY][bestX];
      if (t.type === T.WOOD_WALL) this.inventory.wood++;
      else if (t.type === T.STONE_WALL || t.type === T.MORGUE_SLAB) this.inventory.stone++;
      world.setTile(bestX, bestY, T.DIRT);
      this.action = 'Salvaged stray ruin!';
      if (Math.random() < 0.14) this.say(Sim.pickBark(ESTATE_BARKS_SALVAGE, this, world, 7), 'eureka');
      if (!this.hasTrait('salvager') && (this.calling === 'Mason' || this.hasTrait('workaholic') || (this.dna && this.dna.industriousness > 0.65)) && Math.random() < 0.08) {
        this.addTrait('salvager', world, 'Reclaiming ruins awakened [Salvager]');
      }
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }

    if (!this.moveAdjacentTo(world, bestX, bestY)) {
      this.blacklistTarget(world, bestX, bestY, 180);
      return false;
    }
    this._activeIntentTag = 'salvage_ruin';
    this.action = 'Heading to salvage ruins';
    return true;
  },

  _isDerelictEstateId(world, npcs, eid) {
    if (!world || !eid || eid <= 0) return false;
    const hist = world.estateHistory && world.estateHistory[eid];
    if (!hist || !hist.derelictForSalvage || hist.condemnedForDemolition) return false;
    const est = world.getEstateById ? world.getEstateById(eid) : null;
    if (est && (Sim.isCivicEstate(est) || est.condemnedForDemolition)) return false;
    const roster = npcs || world._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled) continue;
      if (n.homeRoomId > 0 && world.getEstateIdForRoom && world.getEstateIdForRoom(n.homeRoomId) === eid) {
        if (world.clearEstateVacancyState) world.clearEstateVacancyState(eid);
        return false;
      }
    }
    return true;
  },

  stepSalvagerDuty(world, npcs, log = null) {
    if (!world || this.isCommonfolk || this.isOffMapOrOut(world) ||
        this.isExiled || this.isImprisoned || this.getStage() === 'Child') {
      return false;
    }
    const isSalvager = this.hasTrait('salvager');
    const isFoundationVolunteer = this.calling === 'Mason' || this.calling === 'Villager' ||
      this.calling === 'Provisioner' || this.hasTrait('workaholic');
    const isAggrievedVol = this.calling === 'Hunter' || this.calling === 'Grove Tender' ||
      this.geniusRole === 'Alchemist' || this.geniusRole === 'Cultivator' ||
      this.hasTrait('green_thumb') || this.hunger < 55;
    if (!isSalvager && !isFoundationVolunteer && !isAggrievedVol) return false;
    const T = Sim.CONFIG.TILES;
    const emitLog = (typeof log === 'function') ? log : (world.addLog ? world.addLog.bind(world) : null);

    // Haul recovered materials straight to village depot when full (or finished dismantling)
    const carryFull = this.freeCarrySpace() <= 0;
    const carriedStone = this.inventory.stone || 0;
    const carriedWood = this.inventory.wood || 0;
    if (carryFull && (carriedStone > 0 || carriedWood > 0) && this.depositMaterialToDepot) {
      if (carriedStone >= carriedWood && carriedStone > 0 && this.depositMaterialToDepot(world, 'stone', 0, 24, 48)) return true;
      if (carriedWood > 0 && this.depositMaterialToDepot(world, 'wood', 0, 24, 48)) return true;
    }

    const sites = Array.isArray(world.abandonedSites) ? world.abandonedSites : [];
    const hasDerelict = Boolean(isSalvager && (world._derelictEstateCount || 0) > 0 && world.estateHistory);
    if (sites.length === 0 && !hasDerelict) {
      if (isSalvager && (carriedStone >= 1 || carriedWood >= 1) && this.depositMaterialToDepot) {
        if (carriedStone > 0 && this.depositMaterialToDepot(world, 'stone', 0, 24, 48)) return true;
        if (carriedWood > 0 && this.depositMaterialToDepot(world, 'wood', 0, 24, 48)) return true;
      }
      return false;
    }

    let bestSiteIdx = -1;
    let bestDerelictId = 0;
    let bestTx = -1;
    let bestTy = -1;
    let bestDist = 99999;

    // v2.8.0: Marked Clear/Salvage brush tiles take priority for Salvagers!
    if (isSalvager && world._clearTileCount > 0 && this.stepClearMarkedTile && this.stepClearMarkedTile(world, npcs, log)) {
      return true;
    }

    const isDerelictReclaimableTile = (tp) => (
      tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL || tp === T.STONE_WALL || tp === T.ASHLAR_WALL ||
      tp === T.WOOD_DOOR || tp === T.IRON_DOOR || tp === T.HEARTH || tp === T.BED ||
      tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR ||
      tp === T.WOOD_CRATE || tp === T.DRYING_RACK || tp === T.STONE_GRANARY ||
      tp === T.ANVIL || tp === T.BLOOMERY || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER ||
      tp === T.ALEMBIC || tp === T.APOTHECARY_SHELF || tp === T.ALCHEMY_LEDGER ||
      tp === T.SEED_LEDGER || tp === T.CASE_LEDGER || tp === T.MORGUE_SLAB
    );

    if (hasDerelict) {
      const histMap = world.estateHistory;
      for (const eidStr in histMap) {
        const hist = histMap[eidStr];
        if (!hist || !hist.derelictForSalvage) continue;
        const eid = hist.id || (eidStr | 0);
        if (!this._isDerelictEstateId(world, npcs, eid)) continue;
        if (world.estateHasUnburiedCorpse && world.estateHasUnburiedCorpse(eid)) continue;
        const x0 = Math.max(0, hist.minX | 0);
        const y0 = Math.max(0, hist.minY | 0);
        const x1 = Math.min(world.w - 1, hist.maxX | 0);
        const y1 = Math.min(world.h - 1, hist.maxY | 0);
        let hasAnyTile = false;
        let hasAnyNonFloor = false;
        for (let y = y0; y <= y1; y++) {
          const row = world.grid[y];
          if (!row) continue;
          for (let x = x0; x <= x1; x++) {
            const t = row[x];
            if (!t || t.onFire) continue;
            const tp = t.type;
            if (!isDerelictReclaimableTile(tp)) continue;
            if (world.isTileInActiveCivicProject && world.isTileInActiveCivicProject(x, y, 0)) continue;
            if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(x, y)) {
              hasAnyTile = true;
              continue;
            }
            const isFloor = (tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR);
            if (!isFloor) hasAnyNonFloor = true;
            hasAnyTile = true;
            if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, x, y)) continue;
            const d = Math.abs(x - this.x) + Math.abs(y - this.y) + (isFloor ? 0.5 : 0);
            if (d < bestDist) {
              bestDist = d;
              bestDerelictId = eid;
              bestSiteIdx = -1;
              bestTx = x;
              bestTy = y;
            }
          }
        }
        if (!hasAnyTile) {
          const derDisp = world.getEstateDisplayName ? world.getEstateDisplayName(eid, npcs) : `Estate #${eid}`;
          if (world.clearEstateVacancyState) world.clearEstateVacancyState(eid);
          else { hist.derelictForSalvage = false; hist.vacantSinceDay = 0; hist.isVacant = false; }
          if (world.recalculateRooms) world.recalculateRooms();
          if (emitLog) {
            emitLog(`${this.name} reclaimed derelict ${derDisp}, returning the ground to the commons.`, 'build', { pos: [x0, y0], npcId: this.id, vignetteId: null });
          }
          if (Sim.Meta) Sim.Meta.discoverTrait('salvager', { world });
        } else if (!hasAnyNonFloor && bestDerelictId === eid) {
          // Only bare floor tiles left; keep reclaiming cleanly
        }
      }
    }

    for (let si = sites.length - 1; si >= 0; si--) {
      const site = sites[si];
      if (!site || !site.salvageable) continue;
      if (!isSalvager && !isFoundationVolunteer && !site.isDemolition) continue;
      let siteHasTile = false;
      const x0 = Math.max(0, site.x0);
      const y0 = Math.max(0, site.y0);
      const x1 = Math.min(world.w - 1, site.x0 + site.w - 1);
      const y1 = Math.min(world.h - 1, site.y0 + site.h - 1);
      for (let y = y0; y <= y1; y++) {
        const row = world.grid[y];
        if (!row) continue;
        for (let x = x0; x <= x1; x++) {
          const t = row[x];
          if (!t || t.onFire) continue;
          const tp = t.type;
          if (tp !== T.WOOD_WALL && tp !== T.HARDWOOD_WALL && tp !== T.STONE_WALL && tp !== T.ASHLAR_WALL && tp !== T.WOOD_DOOR) continue;
          if (world.isTileInActiveCivicProject && world.isTileInActiveCivicProject(x, y, 0)) continue;
          const idx = y * world.w + x;
          const isCondemnedTarget = Boolean(site.isDemolition && site.estateId > 0 &&
            ((world.structureEstateGrid && world.structureEstateGrid[idx] === site.estateId) ||
             (world.wallBordersIndoorRoom && world.getEstateIdForRoom(world.wallBordersIndoorRoom(x, y)) === site.estateId)));
          if (!isCondemnedTarget) {
            if (world.structureEstateGrid && world.structureEstateGrid[idx] > 0) continue;
            if (world.wallBordersIndoorRoom && world.wallBordersIndoorRoom(x, y) > 0) continue;
          }
          let inActiveProj = false;
          if (npcs) {
            for (let ni = 0; ni < npcs.length; ni++) {
              const o = npcs[ni];
              if (!o || !o.alive || o.isExiled || o.isImprisoned || !o.homeProject) continue;
              const hp = o.homeProject;
              if (x >= hp.x0 && x < hp.x0 + hp.w && y >= hp.y0 && y < hp.y0 + hp.h) { inActiveProj = true; break; }
            }
          }
          if (inActiveProj) continue;
          siteHasTile = true;
          // v2.9.6: Prioritize clearing abandoned incomplete foundations over routine errands
          const d = Math.abs(x - this.x) + Math.abs(y - this.y) - (site.isDemolition ? 0 : 12);
          if (d < bestDist) {
            bestDist = d;
            bestSiteIdx = si;
            bestDerelictId = 0;
            bestTx = x;
            bestTy = y;
          }
        }
      }
      if (!siteHasTile) {
        sites.splice(si, 1);
        if (bestSiteIdx > si) bestSiteIdx--;
        else if (bestSiteIdx === si) bestSiteIdx = -1;
        if (world.pruneDeadEndRoadsNear) {
          world.pruneDeadEndRoadsNear(site.x0 + ((site.w || 1) >> 1), site.y0 + ((site.h || 1) >> 1), 14);
        }
        if (site.isDemolition && site.estateId > 0) {
          const demDisp = world.getEstateDisplayName ? world.getEstateDisplayName(site.estateId, npcs) : `Estate #${site.estateId}`;
          if (world.recalculateRooms) world.recalculateRooms();
          if (world.estateHistory && world.estateHistory[site.estateId]) {
            world.estateHistory[site.estateId].condemnedForDemolition = false;
            world.estateHistory[site.estateId].encroachedResource = false;
          }
          if (emitLog) {
            emitLog(`${this.name} dismantled condemned ${demDisp}, returning the ground to the commons.`, 'build', { pos: [site.x0, site.y0], npcId: this.id, vignetteId: null });
          }
        } else if (emitLog) {
          emitLog(`${this.name} salvaged an abandoned foundation for the village stores.`, 'build', { pos: [site.x0, site.y0], npcId: this.id, vignetteId: null });
        }
        if (isSalvager && Sim.Meta) Sim.Meta.discoverTrait('salvager', { world });
      }
    }

    if (bestTx < 0 || (bestSiteIdx < 0 && bestDerelictId <= 0)) {
      if ((carriedStone > 0 || carriedWood > 0) && this.depositMaterialToDepot) {
        if (carriedStone > 0 && this.depositMaterialToDepot(world, 'stone', 0, 24, 48)) return true;
        if (carriedWood > 0 && this.depositMaterialToDepot(world, 'wood', 0, 24, 48)) return true;
      }
      return false;
    }

    const manDist = Math.abs(bestTx - this.x) + Math.abs(bestTy - this.y);
    if (bestDerelictId > 0) {
      const actLabel = 'Reclaiming derelict estate [Salvager]';
      if (manDist <= 1) {
        if (this.freeCarrySpace() <= 0 && this.depositMaterialToDepot) {
          if (carriedStone > 0 && this.depositMaterialToDepot(world, 'stone', 0, 24, 48)) return true;
          if (carriedWood > 0 && this.depositMaterialToDepot(world, 'wood', 0, 24, 48)) return true;
        }
        const t = world.grid[bestTy][bestTx];
        const tp = t.type;
        if (t.storage && world.transferStorageContentsToNearest) {
          world.transferStorageContentsToNearest(bestTx, bestTy, 0);
        }
        if (tp === T.STONE_WALL || tp === T.ASHLAR_WALL || tp === T.STONE_FLOOR || tp === T.HEARTH || tp === T.STONE_GRANARY || tp === T.BLOOMERY || tp === T.ANVIL || tp === T.MORGUE_SLAB) {
          this.inventory.stone = (this.inventory.stone || 0) + 1;
        } else if (tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL || tp === T.WOOD_DOOR || tp === T.IRON_DOOR || tp === T.BED || tp === T.WOOD_CRATE || tp === T.DRYING_RACK || tp === T.WOOD_FLOOR) {
          this.inventory.wood = (this.inventory.wood || 0) + 1;
        }
        if (world.porchLanternGrid) world.porchLanternGrid[bestTy * world.w + bestTx] = 0;
        world.setTile(bestTx, bestTy, T.GRASS);
        world.grid[bestTy][bestTx].isIndoors = false;
        this.action = actLabel;
        this._didStationaryWork = true;
        this.moveCooldown = 3;

        // Check if derelict estate is completely cleared
        const hist = world.estateHistory && world.estateHistory[bestDerelictId];
        if (hist) {
          let rem = 0;
          const hx0 = Math.max(0, hist.minX | 0);
          const hy0 = Math.max(0, hist.minY | 0);
          const hx1 = Math.min(world.w - 1, hist.maxX | 0);
          const hy1 = Math.min(world.h - 1, hist.maxY | 0);
          for (let y = hy0; y <= hy1 && rem === 0; y++) {
            const row = world.grid[y];
            for (let x = hx0; x <= hx1; x++) {
              if (row[x] && isDerelictReclaimableTile(row[x].type)) { rem = 1; break; }
            }
          }
          if (rem === 0) {
            const derDisp2 = world.getEstateDisplayName ? world.getEstateDisplayName(bestDerelictId, npcs) : `Estate #${bestDerelictId}`;
            if (world.clearEstateVacancyState) world.clearEstateVacancyState(bestDerelictId);
            else { hist.derelictForSalvage = false; hist.vacantSinceDay = 0; hist.isVacant = false; }
            if (world.recalculateRooms) world.recalculateRooms();
            if (world.pruneDeadEndRoadsNear) {
              world.pruneDeadEndRoadsNear(((hx0 + hx1) >> 1), ((hy0 + hy1) >> 1), 14);
            }
            if (emitLog) {
              emitLog(`${this.name} reclaimed derelict ${derDisp2}, returning the ground to the commons.`, 'build', { pos: [hx0, hy0], npcId: this.id, vignetteId: null });
            }
            if (Sim.Meta) Sim.Meta.discoverTrait('salvager', { world });
          }
        }
        return true;
      }
      if (!this.moveAdjacentTo(world, bestTx, bestTy)) {
        if (this.blacklistTarget) this.blacklistTarget(world, bestTx, bestTy, 180);
        return false;
      }
      this.action = actLabel;
      return true;
    }

    const site = sites[bestSiteIdx];
    if (!site) return false;
    const actLabel = site.isDemolition
      ? (site.reason === 'razing' ? `Razing ${site.ownerName || 'encroaching'}'s manor!` : 'Dismantling condemned estate [Salvager]')
      : 'Salvaging abandoned foundation [Salvager]';

    if (manDist <= 1) {
      if (this.freeCarrySpace() <= 0 && this.depositMaterialToDepot) {
        if (carriedStone > 0 && this.depositMaterialToDepot(world, 'stone', 0, 24, 48)) return true;
        if (carriedWood > 0 && this.depositMaterialToDepot(world, 'wood', 0, 24, 48)) return true;
      }
      const tp = world.grid[bestTy][bestTx].type;
      if (tp === T.STONE_WALL || tp === T.ASHLAR_WALL) this.inventory.stone = (this.inventory.stone || 0) + 1;
      else this.inventory.wood = (this.inventory.wood || 0) + 1;
      world.setTile(bestTx, bestTy, T.GRASS);
      this.action = actLabel;
      this._didStationaryWork = true;
      this.moveCooldown = 3;

      if (world.countSiteSalvageableTiles && world.countSiteSalvageableTiles(site, npcs) <= 0) {
        sites.splice(bestSiteIdx, 1);
        if (site.isDemolition && site.estateId > 0) {
          const demDisp = world.getEstateDisplayName ? world.getEstateDisplayName(site.estateId, npcs) : `Estate #${site.estateId}`;
          if (world.recalculateRooms) world.recalculateRooms();
          if (world.estateHistory && world.estateHistory[site.estateId]) {
            world.estateHistory[site.estateId].condemnedForDemolition = false;
            world.estateHistory[site.estateId].encroachedResource = false;
          }
          if (emitLog) {
            emitLog(`${this.name} dismantled condemned ${demDisp}, returning the ground to the commons.`, 'build', { pos: [site.x0, site.y0], npcId: this.id, vignetteId: null });
          }
        } else if (emitLog) {
          emitLog(`${this.name} salvaged an abandoned foundation for the village stores.`, 'build', { pos: [site.x0, site.y0], npcId: this.id, vignetteId: null });
        }
        if (isSalvager && Sim.Meta) Sim.Meta.discoverTrait('salvager', { world });
      }
      return true;
    }

    if (!this.moveAdjacentTo(world, bestTx, bestTy)) return false;
    this.action = actLabel;
    return true;
  },

  stepClearMarkedTile(world, npcs, log = null) {
    if (!world || !world.clearGrid || world._clearTileCount <= 0) return false;
    if (!this.alive || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.inPillory ||
        (this.getStage && this.getStage() === 'Child')) {
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const isSalvager = Boolean(this.hasTrait && this.hasTrait('salvager'));
    const carriedStone = (this.inventory && this.inventory.stone) || 0;
    const carriedWood = (this.inventory && this.inventory.wood) || 0;

    const clearGrid = world.clearGrid;
    const W = world.w;
    const H = world.h;
    const hasBridge = world.hasAnyRiverBridge ? world.hasAnyRiverBridge() : true;
    let bestX = -1;
    let bestY = -1;
    let bestDist = 99999;

    // Full-map scan of flat clearGrid when _clearTileCount > 0 (catches frontier exile walls 35-70+ tiles away)
    for (let y = 0; y < H; y++) {
      const rOff = y * W;
      for (let x = 0; x < W; x++) {
        if (clearGrid[rOff + x] !== 1) continue;
        if (!world.isTileClearable || !world.isTileClearable(x, y, npcs)) {
          if (world.clearSingleClearMark) world.clearSingleClearMark(x, y);
          continue;
        }
        if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, x, y)) continue;
        if (!hasBridge && world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, x, y)) continue;
        const d = Math.abs(x - this.x) + Math.abs(y - this.y);
        if (d < bestDist) {
          bestDist = d;
          bestX = x;
          bestY = y;
        }
      }
    }

    if (bestX < 0) {
      if (this._errandDomain === 'clear_marked' && this.clearWorkErrand) {
        this.clearWorkErrand('clear_marked');
      }
      return false;
    }
    // Only haul materials back to a depot mid-clearing when the next marked tile is far (> 6 tiles away)
    // so villagers finish clearing adjacent wall clusters in one sweep instead of bouncing across the map!
    if (bestDist > 6 && this.freeCarrySpace && this.freeCarrySpace() <= 0 &&
        (carriedStone > 0 || carriedWood > 0) && this.depositMaterialToDepot) {
      if (carriedStone >= carriedWood && carriedStone > 0 && this.depositMaterialToDepot(world, 'stone', 0, 24, 48)) return true;
      if (carriedWood > 0 && this.depositMaterialToDepot(world, 'wood', 0, 24, 48)) return true;
    }
    const actLabel = isSalvager ? 'Clearing marked ruin [Salvager]' : 'Clearing marked site';

    if (bestDist <= 1) {
      const tp = world.grid[bestY][bestX].type;
      const bIdx = bestY * W + bestX;
      // v3.3.3: Never delete a Morgue Slab while a corpse rests on it
      if (tp === T.MORGUE_SLAB && world.grid[bestY][bestX].morgueBody) {
        if (world.clearSingleClearMark) world.clearSingleClearMark(bestX, bestY);
        else if (world.clearGrid && world.clearGrid[bIdx] === 1) {
          world.clearGrid[bIdx] = 0;
          world._clearTileCount = Math.max(0, (world._clearTileCount || 0) - 1);
          if (world._zoneCounts) world._zoneCounts.clear = Math.max(0, (world._zoneCounts.clear || 0) - 1);
          world._zoneOverlayDirty = true;
        }
        return false;
      }
      const wasMorgueSlab = (tp === T.MORGUE_SLAB);
      const slabWasIndoors = wasMorgueSlab && Boolean(world.grid[bestY][bestX].isIndoors);
      const slabPrevRoomId = wasMorgueSlab ? (world.grid[bestY][bestX].roomId || 0) : 0;
      const wasPlayerRoad = (tp === T.PACKED_ROAD || Boolean(tp && tp.isPlayerRoad));
      const clearedPropId = wasPlayerRoad ? (world.grid[bestY][bestX].playerPropId || 0) : 0;
      const wasCobble = tp === T.COBBLE_ROAD || wasPlayerRoad || (world.roadGrid && world.roadGrid[bIdx] === 2);
      const hadDecor = Boolean(world.seasonalDecorGrid && world.seasonalDecorGrid[bIdx] > 0);
      if (this.inventory) {
        if (tp === T.BERRY_BUSH) {
          const remB = world.grid[bestY][bestX].berries || 0;
          if (remB > 0 && this.freeCarrySpace) {
            this.inventory.berries = (this.inventory.berries || 0) + Math.min(remB, this.freeCarrySpace());
          }
        } else if (!wasPlayerRoad && (wasCobble || wasMorgueSlab || tp === T.STONE_WALL || tp === T.ASHLAR_WALL || tp === T.STONE_FLOOR ||
            tp === T.STONE_NODE || tp === T.IRON_ORE || tp === T.STONE_GRANARY ||
            tp === T.STONE_BRAZIER || tp === T.HEARTH)) {
          this.inventory.stone = Math.min(8, (this.inventory.stone || 0) + 1);
        } else if (tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL || tp === T.WOOD_DOOR ||
                   tp === T.WOOD_FLOOR || tp === T.WOOD_CRATE || tp === T.TREE || tp === T.DRYING_RACK ||
                   tp === T.TORCH_POST || tp === T.MOOT_BENCH || tp === T.TAVERN_TABLE ||
                   tp === T.BAR_COUNTER || tp === T.BED || tp === T.BREWING_VAT || tp === T.LOFT_STAIRS) {
          this.inventory.wood = Math.min(8, (this.inventory.wood || 0) + 1);
        }
      }
      if (hadDecor && world.removeSeasonalDecorAt) {
        world.removeSeasonalDecorAt(bestX, bestY);
      }
      if (wasPlayerRoad) {
        if (clearedPropId > 0 && world.playerProps) {
          for (let pi = world.playerProps.length - 1; pi >= 0; pi--) {
            if (world.playerProps[pi] && world.playerProps[pi].id === clearedPropId) {
              world.playerProps.splice(pi, 1);
              break;
            }
          }
        }
        world.grid[bestY][bestX].playerPropId = 0;
        world.grid[bestY][bestX].playerPropKind = '';
        world._roadRev = (world._roadRev || 0) + 1;
      }
      if (wasMorgueSlab) {
        const mt = world.grid[bestY][bestX];
        mt.morgueOwnerId = 0;
        mt.morgueOwnerName = '';
        mt.morgueEstateId = 0;
        mt.morgueAudit = null;
        mt.orphanedSinceTick = 0;
      }
      world.grid[bestY][bestX].isRoadDirt = false;
      world.grid[bestY][bestX].traffic = 0;
      if (!(wasMorgueSlab && slabWasIndoors && slabPrevRoomId > 0)) {
        if (world.structureEstateGrid) world.structureEstateGrid[bIdx] = 0;
        if (world.ruinEstateGrid) world.ruinEstateGrid[bIdx] = 0;
        world.setTile(bestX, bestY, T.GRASS);
      } else {
        world.setTile(bestX, bestY, T.WOOD_FLOOR, null, null, true);
        const ft = world.grid[bestY][bestX];
        ft.isIndoors = true;
        ft.roomId = slabPrevRoomId;
        ft.morgueOwnerId = 0;
        ft.morgueOwnerName = '';
        ft.morgueEstateId = 0;
        ft.morgueAudit = null;
        ft.orphanedSinceTick = 0;
      }
      if (world.porchLanternGrid) world.porchLanternGrid[bIdx] = 0;
      if (world.roadGrid && world.roadGrid[bIdx] !== 0) {
        if (world.roadGrid[bIdx] === 1 && world.stats) world.stats.dirtPaths = Math.max(0, (world.stats.dirtPaths || 0) - 1);
        else if (world.roadGrid[bIdx] === 2 && world.stats) world.stats.cobbleRoads = Math.max(0, (world.stats.cobbleRoads || 0) - 1);
        world.roadGrid[bIdx] = 0;
        world._roadRev = (world._roadRev || 0) + 1;
      }
      world.grid[bestY][bestX].isRoadDirt = false;
      world.grid[bestY][bestX].traffic = 0;
      if (tp === T.TORCH_POST || tp === T.STONE_BRAZIER || hadDecor) {
        world.lightDirty = true;
      }
      if (world.pruneDeadEndRoadsNear &&
          (tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL || tp === T.STONE_WALL || tp === T.ASHLAR_WALL ||
           tp === T.WOOD_DOOR || tp === T.IRON_DOOR || tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR)) {
        world.pruneDeadEndRoadsNear(bestX, bestY, 14);
      }
      if (world.stats) world.stats.clearTilesReclaimed = (world.stats.clearTilesReclaimed || 0) + 1;
      if (world._clearTileCount > 0 && world.clearGrid[bIdx] === 1) {
        world.clearGrid[bIdx] = 0;
        world._clearTileCount = Math.max(0, world._clearTileCount - 1);
        if (world._zoneCounts) world._zoneCounts.clear = Math.max(0, world._zoneCounts.clear - 1);
        world._zoneOverlayDirty = true;
      }
      // Stay locked onto any remaining clear-marked tiles in the local ±10 cluster so villagers sweep the whole ruin
      let nextX = -1;
      let nextY = -1;
      let nextBest = 999;
      if ((world._clearTileCount || 0) > 0) {
        const yMin = Math.max(0, bestY - 10);
        const yMax = Math.min(H - 1, bestY + 10);
        const xMin = Math.max(0, bestX - 10);
        const xMax = Math.min(W - 1, bestX + 10);
        for (let cy = yMin; cy <= yMax; cy++) {
          const cOff = cy * W;
          for (let cx = xMin; cx <= xMax; cx++) {
            if (clearGrid[cOff + cx] !== 1) continue;
            if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, cx, cy)) continue;
            if (!world.isTileClearable || !world.isTileClearable(cx, cy, npcs)) {
              if (world.clearSingleClearMark) world.clearSingleClearMark(cx, cy);
              continue;
            }
            const nd = Math.abs(cx - this.x) + Math.abs(cy - this.y);
            if (nd < nextBest) {
              nextBest = nd;
              nextX = cx;
              nextY = cy;
            }
          }
        }
      }
      if (nextX >= 0 && this.commitWorkErrand) {
        this.commitWorkErrand(world, 'clear_marked', 75, '', nextX, nextY);
      } else if (this._errandDomain === 'clear_marked' && this.clearWorkErrand) {
        this.clearWorkErrand('clear_marked');
      }
      if (isSalvager && Sim.Meta) Sim.Meta.discoverTrait('salvager', { world });
      this.action = actLabel;
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      const emitLog = (typeof log === 'function') ? log : world.log;
      if (emitLog && world.stats && (world.stats.clearTilesReclaimed === 1 || world.stats.clearTilesReclaimed % 10 === 0)) {
        emitLog(`${this.name} cleared marked tile (${bestX},${bestY}) for the valley.`, 'build', { pos: [bestX, bestY], npcId: this.id, vignetteId: null });
      }
      return true;
    }

    let moved = this.moveAdjacentTo(world, bestX, bestY);
    if (!moved && bestDist > 22) {
      // Intermediate ~18-tile waypoint when distant frontier walls exceed BFS 1400-node ceiling
      const dx = bestX - this.x;
      const dy = bestY - this.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const wx0 = Math.round(this.x + (dx / len) * 18);
      const wy0 = Math.round(this.y + (dy / len) * 18);
      let wpX = -1, wpY = -1, wpBest = 999;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const cx = wx0 + ox, cy = wy0 + oy;
          if (!world.inBounds(cx, cy)) continue;
          if (!this.isPassableForPath(world.grid[cy][cx])) continue;
          if (!hasBridge && world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, cx, cy)) continue;
          const od = Math.abs(ox) + Math.abs(oy);
          if (od < wpBest) { wpBest = od; wpX = cx; wpY = cy; }
        }
      }
      if (wpX >= 0) {
        moved = this.moveToward(world, wpX, wpY);
      }
    }
    if (!moved) {
      if (this._errandDomain === 'clear_marked' && this.clearWorkErrand) {
        this.clearWorkErrand('clear_marked');
      }
      if (this.blacklistTarget) this.blacklistTarget(world, bestX, bestY, 120);
      return false;
    }
    if (this.commitWorkErrand) {
      this.commitWorkErrand(world, 'clear_marked', 75, '', bestX, bestY);
    }
    this.action = isSalvager ? 'Heading to clear marked ruin [Salvager]' : 'Heading to clear marked site';
    return true;
  },

  stepLightMaintenance(world, log, allowDuringHomeProject = false) {
    if (this.isOffMapOrOut(world)) return false;
    if (!allowDuringHomeProject && this.isEurekaChoreExempt && this.isEurekaChoreExempt(world)) return false;
    if (!allowDuringHomeProject && this.shouldStaySheltered && this.shouldStaySheltered(world)) return false;
    if (!allowDuringHomeProject && (this.hunger < 55 || this.warmth < 48 || world.hour >= 17.5 ||
        (this.hasActiveEveningLeisureLock && this.hasActiveEveningLeisureLock(world)) ||
        world.tickCount < (this._tavernVisitUntil || 0) || world.tickCount < (this._leisureDwellUntil || 0))) {
      return false;
    }
    if (!allowDuringHomeProject && world.tickCount < (this._lightRepairCooldownUntil || 0)) return false;
    if (!allowDuringHomeProject && this.isErrandLockedToOther(world, 'light_repair')) return false;
    if (this.isIntentBlocked(world, 'light_repair') ||
        this.isActionBlocked(world, 'Walking to patch worn woodwork') ||
        this.isActionBlocked(world, 'Cutting plank for light repair')) {
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const homeAnchor = this.getHomeSearchAnchor ? this.getHomeSearchAnchor(world) : { x: this.x, y: this.y, isHome: false };
    const hMinY = Math.max(1, homeAnchor.y - 14);
    const hMaxY = Math.min(world.h - 2, homeAnchor.y + 14);
    const hMinX = Math.max(1, homeAnchor.x - 14);
    const hMaxX = Math.min(world.w - 2, homeAnchor.x + 14);
    const needSelfPass = Math.abs(this.x - homeAnchor.x) + Math.abs(this.y - homeAnchor.y) > 4;

    // Only repair actual worn home walls, doors, or bridges (< 84% integrity), prioritizing own estate first!
    let bestX = -1;
    let bestY = -1;
    let bestScore = 9999;

    let rehangDoor = false;
    let patchWallGap = false;
    const totalPasses = needSelfPass ? 2 : 1;
    for (let pass = 0; pass < totalPasses; pass++) {
      const minY = pass === 0 ? hMinY : Math.max(1, this.y - 12);
      const maxY = pass === 0 ? hMaxY : Math.min(world.h - 2, this.y + 12);
      const minX = pass === 0 ? hMinX : Math.max(1, this.x - 12);
      const maxX = pass === 0 ? hMaxX : Math.min(world.w - 2, this.x + 12);

      for (let y = minY; y <= maxY; y++) {
        const rOff = y * world.w;
        for (let x = minX; x <= maxX; x++) {
          if (pass === 1 && x >= hMinX && x <= hMaxX && y >= hMinY && y <= hMaxY) continue;
          const t = world.grid[y][x];
          if (t.onFire) continue;
          if (world.isTileInActiveConstructionSite && world.isTileInActiveConstructionSite(x, y, 0)) continue;
          if (this.isTargetBlacklisted(world, x, y)) continue;
          if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(x, y, true)) continue;
          const inCivicZone = Boolean(
            (world.isTileInGaolZone && world.isTileInGaolZone(x, y, 1)) ||
            (world.isTileInTavernZone && world.isTileInTavernZone(x, y, 1)) ||
            (world.isTileInMootHallZone && world.isTileInMootHallZone(x, y, 1, true)) ||
            (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(x, y, 2, 2))
          );

          const tileEst = (world.structureEstateGrid && world.structureEstateGrid[rOff + x]) ||
            (world.lotEstateGrid && world.lotEstateGrid[rOff + x]) || 0;
          const ownBonus = (myEstId > 0 && tileEst === myEstId) ? -32 : 0;

          // Re-hang a rotted Wood Door OR re-seal a 1-tile rotted wall breach in an otherwise intact cottage/manor!
          if (!inCivicZone && (t.type === T.DIRT || t.type === T.GRASS || t.type === T.ASH) && !t.isIndoors) {
            const wN = world.grid[y - 1][x].type;
            const wS = world.grid[y + 1][x].type;
            const wW = world.grid[y][x - 1].type;
            const wE = world.grid[y][x + 1].type;
            const ewPosts = Sim.isSolidWallTile(wW) && Sim.isSolidWallTile(wE);
            const nsPosts = Sim.isSolidWallTile(wN) && Sim.isSolidWallTile(wS);
            const nsFloor = (wN.isFloor || wN === T.BED || wN === T.HEARTH || wS.isFloor || wS === T.BED || wS === T.HEARTH);
            const ewFloor = (wW.isFloor || wW === T.BED || wW === T.HEARTH || wE.isFloor || wE === T.BED || wE === T.HEARTH);
            if ((ewPosts && nsFloor && !nsPosts) || (nsPosts && ewFloor && !ewPosts)) {
              const sc = Math.abs(x - this.x) + Math.abs(y - this.y) + ownBonus;
              if (sc < bestScore) {
                // Zero-allocation flood-fill over ONLY this breached cabin's contiguous floor/bed/hearth component
                // so a neighboring cabin's door NEVER tricks us into walling over this cabin's only entrance!
                let sameRoomHasDoor = false;
                const startX = ewPosts
                  ? ((wN.isFloor || wN === T.BED || wN === T.HEARTH) ? x : x)
                  : ((wW.isFloor || wW === T.BED || wW === T.HEARTH) ? (x - 1) : (x + 1));
                const startY = ewPosts
                  ? ((wN.isFloor || wN === T.BED || wN === T.HEARTH) ? (y - 1) : (y + 1))
                  : y;
                if (world.inBounds(startX, startY) && Sim._stampGrid && Sim._qx && Sim._qy) {
                  const stamp = Sim._nextStamp();
                  const qx = Sim._qx;
                  const qy = Sim._qy;
                  let head = 0;
                  let tail = 0;
                  qx[tail] = startX;
                  qy[tail] = startY;
                  tail++;
                  Sim._stampGrid[startY * world.w + startX] = stamp;
                  while (head < tail && tail < 36 && !sameRoomHasDoor) {
                    const fx = qx[head];
                    const fy = qy[head];
                    head++;
                    for (let di = 0; di < 4; di++) {
                      const nx = fx + DIRS_4[di][0];
                      const ny = fy + DIRS_4[di][1];
                      if (!world.inBounds(nx, ny)) continue;
                      const ntp = world.grid[ny][nx].type;
                      if (Sim.isHouseDoorTile(ntp)) {
                        sameRoomHasDoor = true;
                        break;
                      }
                      const nIdx = ny * world.w + nx;
                      if (Sim._stampGrid[nIdx] === stamp) continue;
                      if (ntp.isFloor || ntp === T.BED || ntp === T.HEARTH || ntp.isStorage) {
                        Sim._stampGrid[nIdx] = stamp;
                        if (tail < 36) {
                          qx[tail] = nx;
                          qy[tail] = ny;
                          tail++;
                        }
                      }
                    }
                  }
                }
                bestScore = sc;
                bestX = x;
                bestY = y;
                rehangDoor = !sameRoomHasDoor;
                patchWallGap = sameRoomHasDoor;
              }
              continue;
            }
          }

          if (t.type.maxIntegrity <= 0) continue;
          const borderRm = t.type === T.WOOD_WALL ? world.wallBordersIndoorRoom(x, y) : 0;
          const isTarget = t.type === T.WOOD_BRIDGE || t.type === T.WOOD_DOOR ||
                           (t.type === T.WOOD_WALL && borderRm > 0);
          if (!isTarget) continue;
          const isMyWallOrDoor = (myEstId > 0 && tileEst === myEstId) ||
            (borderRm > 0 && this.isInMyEstate && this.isInMyEstate(world, borderRm)) ||
            (t.type === T.WOOD_DOOR && t.doorRoomId > 0 && this.isInMyEstate && this.isInMyEstate(world, t.doorRoomId));
          const repairFrac = inCivicZone ? 0.74 : (isMyWallOrDoor ? 0.88 : 0.84);
          if (t.integrity >= t.type.maxIntegrity * repairFrac) continue;
          const sc = Math.abs(x - this.x) + Math.abs(y - this.y) + (isMyWallOrDoor ? -32 : (inCivicZone ? -10 : 0));
          if (sc < bestScore) {
            bestScore = sc;
            bestX = x;
            bestY = y;
            rehangDoor = false;
            patchWallGap = false;
          }
        }
      }
    }

    if (bestX < 0) return false;
    const bestD = Math.abs(bestX - this.x) + Math.abs(bestY - this.y);
    const targetMaintTile = world.grid[bestY][bestX];
    // If a Mason/villager has 0 wood in hand but is ALREADY carrying stone for a wooden wall, let stone-wall upgrade handle it instead of bouncing 12<->16 tiles!
    if (this.inventory.wood < 1) {
      if (!rehangDoor && !patchWallGap && targetMaintTile.type === T.WOOD_WALL && this.inventory.stone >= 1) {
        return false;
      }
      if (this.freeCarrySpace() <= 0) return false;
      const gotWood = (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) ||
        this.seekAndHarvest(world, T.TREE, 'Cutting plank for light repair', log, true, 16);
      if (gotWood) {
        this.commitWorkErrand(world, 'light_repair', 110, 'light_repair', bestX, bestY);
        return true;
      }
      this.clearWorkErrand('light_repair');
      this._lightRepairCooldownUntil = world.tickCount + 120;
      return false;
    }

    if ((rehangDoor || patchWallGap) && this.calling !== 'Mason') {
      this.clearWorkErrand('village_masonry');
      return false;
    }
    if ((rehangDoor || patchWallGap) && bestD <= 1 && !(this.x === bestX && this.y === bestY)) {
      if (this._npcs) {
        for (let i = 0; i < this._npcs.length; i++) {
          const o = this._npcs[i];
          if (o && !o.isOffMapOrOut(world) && o.x === bestX && o.y === bestY) {
            o.isSleeping = false;
            o.stepToSafeNeighbor(world);
          }
        }
      }
      if (patchWallGap && this.wouldTrapAnyone(world, bestX, bestY)) {
        world.setTile(bestX, bestY, T.WOOD_DOOR, null, this);
      } else {
        world.setTile(bestX, bestY, patchWallGap ? T.WOOD_WALL : T.WOOD_DOOR, null, this);
      }
      this.inventory.wood--;
      this._repairWoodReservedUntil = 0;
      this.clearWorkErrand('village_masonry');
      this.action = patchWallGap ? 'Sealed rotted cottage wall!' : 'Re-hung cottage doorway!';
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }
    if ((rehangDoor || patchWallGap) && this.x === bestX && this.y === bestY) {
      this.stepToSafeNeighbor(world);
      return true;
    }

    if (bestD <= 1) {
      const wt = world.grid[bestY][bestX];
      wt.integrity = Math.min(wt.type.maxIntegrity, wt.integrity + 55);
      this.inventory.wood--;
      this._repairWoodReservedUntil = 0;
      this.clearWorkErrand('light_repair');
      this.action = `Touched up worn ${wt.type.name.toLowerCase()}`;
      this._didStationaryWork = true;
      this.moveCooldown = this.specialGuestId === 'bill_bobber' ? 2 : 4;
      return true;
    }

    if (!this.moveAdjacentTo(world, bestX, bestY)) {
      this.blacklistTarget(world, bestX, bestY, 300);
      this._lightRepairCooldownUntil = world.tickCount + 300;
      this._repairWoodReservedUntil = 0;
      this.clearWorkErrand('light_repair');
      return false;
    }
    this._repairWoodReservedUntil = world.tickCount + 90;
    this.commitWorkErrand(world, 'light_repair', 90, 'light_repair', bestX, bestY);
    this.action = 'Walking to patch worn woodwork';
    return true;
  },

  isValidExteriorDoorStoop(world, outX, outY) {
    if (!world || !world.inBounds(outX, outY)) return false;
    const T = Sim.CONFIG.TILES;
    const ot = world.grid[outY][outX];
    if (!ot || ot.isIndoors || ot.onFire) return false;
    if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(outX, outY)) return false;
    const otp = ot.type;
    if (!otp.walkable && otp !== T.TREE && otp !== T.BERRY_BUSH) return false;
    if (otp.isDoor || (world.isEnclosureBarrier && world.isEnclosureBarrier(otp))) return false;
    if (world.isHardNaturalObstacle && world.isHardNaturalObstacle(otp)) return false;
    if (otp.isStorage || otp.isLamp || otp === T.CAMPFIRE || otp === T.HEARTH || otp === T.BLOOMERY ||
        otp === T.ANVIL || otp === T.ARMORY_RACK || otp === T.FORGE_LEDGER || otp === T.MEMORIAL ||
        otp === T.CROP_PLOT || otp === T.LIVESTOCK_PADDOCK) {
      return false;
    }
    return true;
  },

  planHomeProject(world, npcs, camp, log = null, opts = null) {
    if (this.isCommonfolk || this.isOffMapOrOut(world)) return;
    if (this.homeProject) return;
    const isUpsize = Boolean(opts && opts.isUpsize);
    const forceOuterFrontier = Boolean(opts && opts.forceOuterFrontier);
    const upsizeFromEstateId = (opts && opts.upsizeFromEstateId) || 0;
    this.homePlanCooldown = 45;
    const T = Sim.CONFIG.TILES;

    // -1. v1.1.5: Always prioritize repairing our own half-burned / breached cottage over abandoning it!
    if (!isUpsize && this.savedHomeShells && this.savedHomeShells.length > 0) {
      if (this.tryStartDamagedHomeRepair(world, npcs, log)) return;
      if (this.hasCoolingDamagedHome(world)) return;
    }

    // 0. Claim any abandoned/empty enclosed house nearby before building a duplicate house (never allowed for Exiles or upsizing!)
    if (!isUpsize && !this.isExiled && this.tryClaimEmptyHome(world, npcs, log)) return;

    // 1. Check if a high-trust bonded partner already owns a home (with room for a partner!) or has an active homeProject!
    if (!isUpsize && !this.isExiled) {
      for (let i = 0; i < npcs.length; i++) {
        const other = npcs[i];
        if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned || other.isExiled || !other.isMarriageEligible() || !this.isMarriageEligible()) continue;
        if (this.partnerId > 0 && other.id !== this.partnerId) continue;
        if (other.partnerId > 0 && other.partnerId !== this.id) continue;
        if (this.getTrust(other.id) < 0.38 || this.isCloseKin(other)) continue;
        if (other.homeRoomId > 0 && other.houseX >= 0) {
          const myPrevEst = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
          const myHasCultInfra = Boolean(
            myPrevEst > 0 &&
            (this.geniusRole === 'Cultivator' || (world.estateHasCultivatorInfra && world.estateHasCultivatorInfra(myPrevEst)))
          );
          const otherEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(other.homeRoomId) : 0;
          const cap = (otherEstId > 0 && world.getEstateAdultCap) ? world.getEstateAdultCap(otherEstId) : 2;
          const adultsThere = (otherEstId > 0 && world.countEstateAdults)
            ? world.countEstateAdults(otherEstId, npcs)
            : 2;
          if (!myHasCultInfra && adultsThere < cap) {
            this.houseX = other.houseX;
            this.houseY = other.houseY;
            this.savedHomeShells = null;
            this._savedEstateSig = '';
            this.bedX = -1;
            this.bedY = -1;
            this.syncHomeRoom(world);
            if (myPrevEst > 0 && myPrevEst !== otherEstId && world.releaseVacatedEstateIfEmpty) {
              world.releaseVacatedEstateIfEmpty(myPrevEst, npcs);
            }
            return;
          }
        }
        if (other.homeProject) {
          const hasZ = Boolean(world._zonedTileCount > 0 && world.zoneGrid);
          const canDefyP = !this.isExiled && this.hasTrait && (this.hasTrait('turf_builder') || this.hasTrait('covetous'));
          if (hasZ && !canDefyP && other.homeProject.encroachedZone > 0) continue;
          this.homeProject = other.homeProject;
          return;
        }
      }
    }

    // 2. Choose emergent cabin dimensions (v1.3.1: minimum 5x5 standard = 9 interior tiles; 5x4/4x5 ONLY as tight-lot fallback; zero 4x4 closets!)
    const useStone = this.wantsStone() && this.isMasonOrCouncilor(world);
    let w = 5;
    let h = 5;
    let styleName = useStone ? 'Stone Cottage' : 'Wood Cottage';

    const isRecluseTrait = this.hasTrait('recluse');
    if (this.isExiled) {
      w = 5;
      h = 5;
      styleName = useStone ? 'Outcast Stone Shack' : 'Outcast Hermit Shack';
    } else if ((isRecluseTrait || this.dna.sociability < 0.35) && this.childrenCount === 0) {
      w = 5;
      h = 5;
      styleName = useStone ? 'Stone Hermit Cottage' : 'Hermit Cottage';
    } else if (this.dna.industriousness > 0.65 || this.hasTrait('master_mason') || this.childrenCount > 0) {
      if (Math.random() < 0.5) { w = 6; h = 5; } else { w = 5; h = 6; }
      styleName = useStone ? 'Stone Lodge' : 'Family Hall';
    }

    const center = (world.getVillageCenter ? world.getVillageCenter() : null) || { x: (camp ? camp.x : this.x), y: (camp ? camp.y : this.y) };
    const amb = this.getPlotAmbitionProfile(world);
    let sizeCandidates;
    const anchorX = (this.isExiled || !camp) ? this.x : center.x;
    const anchorY = (this.isExiled || !camp) ? this.y : center.y;
    const isHermit = this.isExiled || isRecluseTrait || this.dna.sociability < 0.35;
    let minDist;
    let maxDist;

    if (forceOuterFrontier) {
      minDist = 29;
      maxDist = 42;
      sizeCandidates = [[8, 6], [7, 6], [6, 6], [6, 5], [5, 5]];
    } else if (amb.isHighStatus && !this.isExiled) {
      minDist = 14;
      maxDist = 38;
      sizeCandidates = [[8, 6], [6, 6], [6, 5], [5, 6], [5, 5], [5, 4], [4, 5]];
    } else if (amb.prefersCore && !this.isExiled) {
      minDist = 3;
      maxDist = 18;
      sizeCandidates = [[5, 5], [5, 4], [4, 5]];
    } else {
      minDist = this.isExiled ? 2 : (isRecluseTrait ? 10 : (isHermit ? 7 : 4));
      maxDist = this.isExiled ? 10 : (isRecluseTrait ? 19 : (isHermit ? 16 : 26));
      sizeCandidates = (w > 5 || h > 5)
        ? [[w, h], [6, 5], [5, 6], [5, 5], [5, 4], [4, 5]]
        : [[6, 5], [5, 6], [5, 5], [5, 4], [4, 5]];
    }

    // Sample candidate plots respecting distance-based density rings (Inner 5x5 / Mid 6x6 / Outer 8x6)
    let chosenX = -1;
    let chosenY = -1;
    let chosenW = w;
    let chosenH = h;
    let chosenEncroachEst = 0;
    let chosenEncroachedZone = 0;
    let chosenResInfo = null;
    let usedZoneFallback = false;
    let bestScore = -9999;
    const isGreedy = !this.isExiled && this.isLandGreedyBuilder();
    const hasZones = Boolean(world._zonedTileCount > 0 && world.scoreFootprintForZone);
    // v2.8.3c: Only explicit encroachment traits ([turf_builder] / [covetous]) may defy district zoning — never DNA-only builders!
    const canDefyZone = !this.isExiled && (amb.isTurfBuilder || (this.hasTrait && this.hasTrait('covetous')));
    const maxPasses = 2;

    if (hasZones) {
      // v2.8.0a / v2.8.3c: Hard default district filtering + full-map scan before any fallback!
      const evalResCand = (cx, cy, candW, candH, buf, allowLotEncroach, zoneMode) => {
        if (cx < 2 || cy < 2 || cx + candW + 1 >= world.w || cy + candH + 1 >= world.h) return -1e9;
        const ubR = world.unlockedBounds;
        if (ubR && (cx - buf < ubR.minX || cy - buf < ubR.minY || cx + candW - 1 + buf >= ubR.maxX || cy + candH - 1 + buf >= ubR.maxY)) return -1e9;
        if (!this.isExiled && world.isWithinResidentialSprawlCap &&
            !world.isWithinResidentialSprawlCap(cx + (candW >> 1), cy + (candH >> 1))) return -1e9;
        const zScore = world.scoreFootprintForZone(cx, cy, candW, candH, 'residential');
        const isEstMode = zoneMode === 'estates_only' || zoneMode === 'estates_relaxed';
        const isNonForbMode = zoneMode === 'non_forbidden' || zoneMode === 'non_forbidden_relaxed';
        const isRelaxed = zoneMode === 'estates_relaxed' || zoneMode === 'non_forbidden_relaxed';
        if (isEstMode && (zScore.estates <= 0 || zScore.restricted)) return -1e9;
        if (isNonForbMode && zScore.restricted) return -1e9;
        const zBonus = zScore.bonus;
        const zEncroach = (zoneMode === 'fallback') ? 0 : (zScore.restricted ? (zScore.encroachedZone || 0) : 0);
        const zAllEst = (zScore.estates === zScore.total);

        const ringInfo = world.getHousingRingInfo ? world.getHousingRingInfo(cx + candW * 0.5, cy + candH * 0.5) : null;
        if (ringInfo && zoneMode !== 'fallback' && !isRelaxed) {
          const fitsRing = (candW <= ringInfo.maxW && candH <= ringInfo.maxH) ||
                           (candW <= ringInfo.maxH && candH <= ringInfo.maxW);
          if (!fitsRing) return -1e9;
          if (forceOuterFrontier && ringInfo.ring !== 'outer') return -1e9;
        }
        if (this.isExiled && world.minDistToClanTown && world.minDistToClanTown(cx + (candW >> 1), cy + (candH >> 1), npcs) < 22) return -1e9;
        if (world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, cx + (candW >> 1), cy + (candH >> 1))) return -1e9;

        let treesInside = 0;
        let encroachEst = 0;
        for (let by = cy - buf; by <= cy + candH - 1 + buf; by++) {
          const bOff = by * world.w;
          for (let bx = cx - buf; bx <= cx + candW - 1 + buf; bx++) {
            const tt = world.grid[by][bx];
            if (tt.frontierLocked || tt.onFire || tt.isIndoors || (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(bx, by))) return -1e9;
            if ((world.structureEstateGrid && world.structureEstateGrid[bOff + bx] > 0) ||
                (world.roomGrid && world.roomGrid[bOff + bx] > 0)) return -1e9;
            const tp = tt.type;
            if (tp === T.WATER || tp === T.CLIFF || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
                tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H || tp === T.COBBLE_ROAD ||
                (world.isEnclosureBarrier ? world.isEnclosureBarrier(tp) : (tp === T.WOOD_WALL || tp === T.STONE_WALL || tp === T.IRON_BAR_WALL || tp === T.WOOD_DOOR || tp === T.CELL_DOOR)) ||
                tp === T.CAMPFIRE || tp === T.HEARTH || tp === T.BLOOMERY || tp === T.MEMORIAL || tp.isStorage ||
                tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
                (world.isTileInGaolZone && world.isTileInGaolZone(bx, by, 1)) ||
                (world.isTileInAnyCivicZone
                  ? world.isTileInAnyCivicZone(bx, by, '', 1, 1, 1, 3, 3, true)
                  : ((world.isTileInTavernZone && world.isTileInTavernZone(bx, by, 1)) ||
                     (world.isTileInMootHallZone && world.isTileInMootHallZone(bx, by, 1, true)) ||
                     (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(bx, by, 3, 3)) ||
                     (world.isTileInCemeteryZone && world.isTileInCemeteryZone(bx, by, true))))) return -1e9;
            const inFootprint = (bx >= cx && bx < cx + candW && by >= cy && by < cy + candH);
            if (inFootprint) {
              if (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(tt)) return -1e9;
              if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(bx, by, 1)) return -1e9;
              if ((world.isHardNaturalObstacle ? world.isHardNaturalObstacle(tp) : tp === T.STONE_NODE) ||
                  (world.isSpecialistPropTile && world.isSpecialistPropTile(tp)) ||
                  tp === T.ANVIL || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER ||
                  (tp === T.BERRY_BUSH && !amb.isTurfBuilder && !isGreedy && !allowLotEncroach && !forceOuterFrontier)) return -1e9;
              if (this.blocksAnyDoorway(world, bx, by)) return -1e9;
              const lotOwner = world.getLotEstateAt ? world.getLotEstateAt(bx, by) : 0;
              if (lotOwner > 0) {
                if (!allowLotEncroach && !isGreedy) return -1e9;
                encroachEst = lotOwner;
              }
              if (tp === T.TREE) {
                treesInside++;
                if (treesInside > 6) return -1e9;
              }
            }
          }
        }
        const pMidX = Math.max(cx + 1, Math.min(cx + candW - 2, cx + (candW >> 1)));
        const pMidY = Math.max(cy + 1, Math.min(cy + candH - 2, cy + (candH >> 1)));
        const hasAnyClearDoor =
          this.isValidExteriorDoorStoop(world, pMidX, cy - 1) ||
          this.isValidExteriorDoorStoop(world, pMidX, cy + candH) ||
          this.isValidExteriorDoorStoop(world, cx - 1, pMidY) ||
          this.isValidExteriorDoorStoop(world, cx + candW, pMidY);
        if (!hasAnyClearDoor) return -1e9;
        if (world.overlapsAnyPlannedProject && world.overlapsAnyPlannedProject(cx, cy, candW, candH, Math.max(1, buf), null, npcs)) return -1e9;

        const distToAnchor = Math.abs((cx + candW * 0.5) - anchorX) + Math.abs((cy + candH * 0.5) - anchorY);
        const encroachAdj = encroachEst > 0 ? (isGreedy ? 3 : -8) : 0;
        const resInfo = world.scorePlotResourceCluster ? world.scorePlotResourceCluster(cx, cy, candW, candH) : { score: 0, berries: 0, herbs: 0, fishBank: 0, kind: 'grove' };
        const resAdj = amb.isTurfBuilder ? (resInfo.score * 7.5) : (-resInfo.score * 6.5);
        let ringAdj = 0;
        if (ringInfo) {
          if (amb.isHighStatus) ringAdj = (ringInfo.ring === 'outer' ? 10 : (ringInfo.ring === 'mid' ? 5 : -4)) + Math.max(0, (candW * candH - 25) * 0.5);
          else if (amb.prefersCore) ringAdj = ringInfo.ring === 'inner' ? 8 : (ringInfo.ring === 'mid' ? 3 : -6);
        }
        const spreadBonus = world.scoreZoneSpreadBonus ? world.scoreZoneSpreadBonus(cx, cy, candW, candH, npcs) : 0;
        const distWt = amb.isHighStatus ? 0.35 : (isEstMode ? 0.22 : 1.0);
        const sc = (isHermit ? distToAnchor : (24 - distToAnchor * distWt - treesInside * 2)) + encroachAdj + resAdj + ringAdj + zBonus + spreadBonus + (zAllEst ? 40 : 0);
        if (sc > bestScore) {
          bestScore = sc;
          chosenX = cx; chosenY = cy; chosenW = candW; chosenH = candH;
          chosenEncroachEst = encroachEst; chosenEncroachedZone = zEncroach;
          usedZoneFallback = (zoneMode === 'fallback'); chosenResInfo = resInfo;
        }
        return sc;
      };

      let scanSizes = sizeCandidates.some((sz) => sz[0] === 5 && sz[1] === 5)
        ? sizeCandidates
        : sizeCandidates.concat([[5, 5]]);
      if (!forceOuterFrontier) {
        if (!scanSizes.some((sz) => sz[0] === 5 && sz[1] === 4)) scanSizes = scanSizes.concat([[5, 4]]);
        if (!scanSizes.some((sz) => sz[0] === 4 && sz[1] === 5)) scanSizes = scanSizes.concat([[4, 5]]);
      }

      // Tier A: Bounded defiance chance ONLY for [turf_builder] / greedy / [covetous]
      if (canDefyZone && Math.random() < (world.zoningOrdinanceActive ? 0.08 : 0.14)) {
        for (let si = 0; si < scanSizes.length && chosenX < 0; si++) {
          const candW = scanSizes[si][0];
          const candH = scanSizes[si][1];
          for (let attempt = 0; attempt < 24; attempt++) {
            const angle = (attempt / 24) * Math.PI * 2 + Math.random() * 0.25;
            const rad = minDist + Math.random() * (maxDist - minDist + 4);
            const cx = Math.round(anchorX + Math.cos(angle) * rad - candW * 0.5);
            const cy = Math.round(anchorY + Math.sin(angle) * rad - candH * 0.5);
            evalResCand(cx, cy, candW, candH, 1, true, 'defiant');
          }
        }
        if (chosenX >= 0 && chosenEncroachedZone === 0) {
          // Defiant roll landed on a non-restricted tile — continue normally
        }
      }

      // Tier B: Full-map ESTATES (2) scan across ALL sizes before accepting any unzoned tile
      if (chosenX < 0) {
        const estCount = world._zoneCounts ? world._zoneCounts.estates : (world.getZoneCounts ? world.getZoneCounts().estates : 0);
        if (estCount > 0) {
          for (let si = 0; si < scanSizes.length && chosenX < 0; si++) {
            const candW = scanSizes[si][0];
            const candH = scanSizes[si][1];
            for (let step = 2; step >= 1 && chosenX < 0; step--) {
              const buf = step === 2 ? 2 : 1;
              for (let cy = 2; cy + candH + 1 < world.h; cy += step) {
                for (let cx = 2; cx + candW + 1 < world.w; cx += step) {
                  if (world.zoneGrid[(cy + (candH >> 1)) * world.w + (cx + (candW >> 1))] !== 2) continue;
                  evalResCand(cx, cy, candW, candH, buf, step === 1, 'estates_only');
                }
              }
            }
          }
        }
      }

      // Tier C: Full-map non-forbidden (UNZONED) scan — never overlaps Plaza (1), Craft (3), or Commons (4)!
      if (chosenX < 0) {
        for (let si = 0; si < scanSizes.length && chosenX < 0; si++) {
          const candW = scanSizes[si][0];
          const candH = scanSizes[si][1];
          // Local probes first for natural village clustering
          for (let attempt = 0; attempt < 26; attempt++) {
            const angle = (attempt / 26) * Math.PI * 2 + Math.random() * 0.25;
            const rad = minDist + Math.random() * (maxDist - minDist + 4);
            const cx = Math.round(anchorX + Math.cos(angle) * rad - candW * 0.5);
            const cy = Math.round(anchorY + Math.sin(angle) * rad - candH * 0.5);
            evalResCand(cx, cy, candW, candH, 1, false, 'non_forbidden');
          }
          if (chosenX >= 0) break;
          // Full-map sweep before ever allowing a zone violation!
          for (let step = 2; step >= 1 && chosenX < 0; step--) {
            const buf = step === 2 ? 2 : 1;
            for (let cy = 2; cy + candH + 1 < world.h; cy += step) {
              for (let cx = 2; cx + candW + 1 < world.w; cx += step) {
                const zc = world.zoneGrid[(cy + (candH >> 1)) * world.w + (cx + (candW >> 1))];
                if (zc === 1 || zc === 3 || zc === 4 || zc === 5) continue;
                evalResCand(cx, cy, candW, candH, buf, step === 1, 'non_forbidden');
              }
            }
          }
        }
      }

      // Tier C2: Ring-relaxed full-map Estates -> Unzoned sweep before ever permitting forbidden-zone fallback (skipped for upsize)
      if (!forceOuterFrontier && chosenX < 0) {
        const estCount2 = world._zoneCounts ? world._zoneCounts.estates : (world.getZoneCounts ? world.getZoneCounts().estates : 0);
        if (estCount2 > 0) {
          for (let si = 0; si < scanSizes.length && chosenX < 0; si++) {
            const candW = scanSizes[si][0];
            const candH = scanSizes[si][1];
            for (let cy = 2; cy + candH + 1 < world.h; cy++) {
              for (let cx = 2; cx + candW + 1 < world.w; cx++) {
                if (world.zoneGrid[(cy + (candH >> 1)) * world.w + (cx + (candW >> 1))] !== 2) continue;
                evalResCand(cx, cy, candW, candH, 1, true, 'estates_relaxed');
              }
            }
          }
        }
      }
      if (!forceOuterFrontier && chosenX < 0) {
        for (let si = 0; si < scanSizes.length && chosenX < 0; si++) {
          const candW = scanSizes[si][0];
          const candH = scanSizes[si][1];
          for (let cy = 2; cy + candH + 1 < world.h; cy++) {
            for (let cx = 2; cx + candW + 1 < world.w; cx++) {
              const zc = world.zoneGrid[(cy + (candH >> 1)) * world.w + (cx + (candW >> 1))];
              if (zc === 1 || zc === 3 || zc === 4 || zc === 5) continue;
              evalResCand(cx, cy, candW, candH, 1, true, 'non_forbidden_relaxed');
            }
          }
        }
      }

      // Tier D: True last-resort global safety fallback ONLY when ZERO Estates or Unzoned plots exist on the map (never for upsize!)
      if (!forceOuterFrontier && chosenX < 0) {
        for (let si = 0; si < scanSizes.length && chosenX < 0; si++) {
          const candW = scanSizes[si][0];
          const candH = scanSizes[si][1];
          for (let cy = 2; cy + candH + 1 < world.h; cy += 2) {
            for (let cx = 2; cx + candW + 1 < world.w; cx += 2) {
              evalResCand(cx, cy, candW, candH, 1, true, 'fallback');
            }
          }
        }
      }
    }

    for (let si = 0; !hasZones && si < sizeCandidates.length && chosenX < 0; si++) {
      const candW = sizeCandidates[si][0];
      const candH = sizeCandidates[si][1];
      for (let pass = 0; pass < maxPasses && chosenX < 0; pass++) {
        const isZoneFallback = false;
        if (pass === 1 && (this.isExiled || this.hasTrait('pacifist') || this.hasTrait('peacemaker'))) break;
        const buf = pass === 0 ? 2 : 1;
        const attempts = 26;

        for (let attempt = 0; attempt < attempts; attempt++) {
          const angle = (attempt / 26) * Math.PI * 2 + Math.random() * 0.25;
          const rad = minDist + Math.random() * (maxDist - minDist + (forceOuterFrontier ? 0 : pass * 4));
          const cx = Math.round(anchorX + Math.cos(angle) * rad - candW * 0.5);
          const cy = Math.round(anchorY + Math.sin(angle) * rad - candH * 0.5);

          if (cx < 2 || cy < 2 || cx + candW + 1 >= world.w || cy + candH + 1 >= world.h) continue;
          const ubU = world.unlockedBounds;
          if (ubU && (cx - buf < ubU.minX || cy - buf < ubU.minY || cx + candW - 1 + buf >= ubU.maxX || cy + candH - 1 + buf >= ubU.maxY)) continue;
          if (!this.isExiled && world.isWithinResidentialSprawlCap &&
              !world.isWithinResidentialSprawlCap(cx + (candW >> 1), cy + (candH >> 1))) continue;
          const ringInfo = world.getHousingRingInfo ? world.getHousingRingInfo(cx + candW * 0.5, cy + candH * 0.5) : null;
          if (ringInfo) {
            const fitsRing = (candW <= ringInfo.maxW && candH <= ringInfo.maxH) ||
                             (candW <= ringInfo.maxH && candH <= ringInfo.maxW);
            if (!fitsRing) continue;
            if (forceOuterFrontier && ringInfo.ring !== 'outer') continue;
          }
          if (this.isExiled && world.minDistToClanTown && world.minDistToClanTown(cx + (candW >> 1), cy + (candH >> 1), npcs) < 22) continue;

          if (world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, cx + (candW >> 1), cy + (candH >> 1))) {
            continue;
          }

          let valid = true;
          let treesInside = 0;
          let encroachEst = 0;
          for (let by = cy - buf; by <= cy + candH - 1 + buf && valid; by++) {
            const bOff = by * world.w;
            for (let bx = cx - buf; bx <= cx + candW - 1 + buf; bx++) {
              const tt = world.grid[by][bx];
              if (tt.frontierLocked || tt.onFire || tt.isIndoors || (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(bx, by))) { valid = false; break; }
              if ((world.structureEstateGrid && world.structureEstateGrid[bOff + bx] > 0) ||
                  (world.roomGrid && world.roomGrid[bOff + bx] > 0)) {
                valid = false;
                break;
              }
              const tp = tt.type;
              if (tp === T.WATER || tp === T.CLIFF || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
                  tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H || tp === T.COBBLE_ROAD ||
                  (world.isEnclosureBarrier ? world.isEnclosureBarrier(tp) : (tp === T.WOOD_WALL || tp === T.STONE_WALL || tp === T.IRON_BAR_WALL || tp === T.WOOD_DOOR || tp === T.CELL_DOOR)) ||
                  tp === T.CAMPFIRE || tp === T.HEARTH || tp === T.BLOOMERY || tp === T.MEMORIAL || tp.isStorage ||
                  tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
                  (world.isTileInGaolZone && world.isTileInGaolZone(bx, by, 1)) ||
                  (world.isTileInAnyCivicZone
                    ? world.isTileInAnyCivicZone(bx, by, '', 1, 1, 1, 3, 3, true)
                    : ((world.isTileInTavernZone && world.isTileInTavernZone(bx, by, 1)) ||
                       (world.isTileInMootHallZone && world.isTileInMootHallZone(bx, by, 1, true)) ||
                       (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(bx, by, 3, 3)) ||
                       (world.isTileInCemeteryZone && world.isTileInCemeteryZone(bx, by, true))))) {
                valid = false;
                break;
              }
              const inFootprint = (bx >= cx && bx < cx + candW && by >= cy && by < cy + candH);
              if (inFootprint) {
                if (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(tt)) {
                  valid = false;
                  break;
                }
                if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(bx, by, 1)) {
                  valid = false;
                  break;
                }
                if ((world.isHardNaturalObstacle ? world.isHardNaturalObstacle(tp) : tp === T.STONE_NODE) ||
                    (world.isSpecialistPropTile && world.isSpecialistPropTile(tp)) ||
                    tp === T.ANVIL || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER ||
                    (tp === T.BERRY_BUSH && !amb.isTurfBuilder && !isGreedy && pass === 0 && !forceOuterFrontier)) {
                  valid = false;
                  break;
                }
                if (this.blocksAnyDoorway(world, bx, by)) {
                  valid = false;
                  break;
                }
                const lotOwner = world.getLotEstateAt ? world.getLotEstateAt(bx, by) : 0;
                if (lotOwner > 0) {
                  if (pass === 0 && !isGreedy) { valid = false; break; }
                  encroachEst = lotOwner;
                }
                if (tp === T.TREE) {
                  treesInside++;
                  if (treesInside > 6) { valid = false; break; }
                }
              }
            }
          }
          if (!valid) continue;

          // Require at least one wall-midpoint doorway whose 1-tile exterior stoop is completely clear of boulders/ore/structures!
          const pMidX = Math.max(cx + 1, Math.min(cx + candW - 2, cx + (candW >> 1)));
          const pMidY = Math.max(cy + 1, Math.min(cy + candH - 2, cy + (candH >> 1)));
          const hasAnyClearDoor =
            this.isValidExteriorDoorStoop(world, pMidX, cy - 1) ||
            this.isValidExteriorDoorStoop(world, pMidX, cy + candH) ||
            this.isValidExteriorDoorStoop(world, cx - 1, pMidY) ||
            this.isValidExteriorDoorStoop(world, cx + candW, pMidY);
          if (!hasAnyClearDoor) continue;

          if (world.overlapsAnyPlannedProject &&
              world.overlapsAnyPlannedProject(cx, cy, candW, candH, Math.max(1, buf), null, npcs)) {
            continue;
          }

          const distToAnchor = Math.abs((cx + candW * 0.5) - anchorX) + Math.abs((cy + candH * 0.5) - anchorY);
          const encroachAdj = encroachEst > 0 ? (isGreedy ? 3 : -8) : 0;
          const resInfo = world.scorePlotResourceCluster ? world.scorePlotResourceCluster(cx, cy, candW, candH) : { score: 0, berries: 0, herbs: 0, fishBank: 0, kind: 'grove' };
          const resAdj = amb.isTurfBuilder ? (resInfo.score * 7.5) : (-resInfo.score * 6.5);
          let ringAdj = 0;
          if (ringInfo) {
            if (amb.isHighStatus) {
              ringAdj = (ringInfo.ring === 'outer' ? 10 : (ringInfo.ring === 'mid' ? 5 : -4)) + Math.max(0, (candW * candH - 25) * 0.5);
            } else if (amb.prefersCore) {
              ringAdj = ringInfo.ring === 'inner' ? 8 : (ringInfo.ring === 'mid' ? 3 : -6);
            }
          }
          const zScore = hasZones ? world.scoreFootprintForZone(cx, cy, candW, candH, 'residential') : null;
          let zBonus = 0;
          let zEncroach = 0;
          if (zScore && !isZoneFallback) {
            if (zScore.restricted) {
              if (world.zoningOrdinanceActive) {
                if (!(canDefyZone && pass === 1 && Math.random() < 0.16)) continue;
                zEncroach = zScore.encroachedZone || 0;
              } else {
                if (pass === 0 && !canDefyZone) continue;
                zEncroach = zScore.encroachedZone || 0;
              }
            }
            zBonus = zScore.bonus;
          }
          const score = (isHermit ? distToAnchor : (24 - distToAnchor * (amb.isHighStatus ? 0.35 : 1.0) - treesInside * 2)) + encroachAdj + resAdj + ringAdj + zBonus;
          if (score > bestScore) {
            bestScore = score;
            chosenX = cx;
            chosenY = cy;
            chosenW = candW;
            chosenH = candH;
            chosenEncroachEst = encroachEst;
            chosenEncroachedZone = isZoneFallback ? 0 : zEncroach;
            usedZoneFallback = isZoneFallback;
            chosenResInfo = resInfo;
          }
        }
      }
    }

    if (chosenX < 0) {
      if (world.logTaskBlocked) {
        world.logTaskBlocked(
          this,
          isUpsize ? 'plan manor upsize' : 'stake home plot',
          hasZones ? 'zone_mismatch' : 'no_site',
          hasZones ? 'no valid footprint in Residential/open zone' : 'no clear home site available',
          [this.x, this.y]
        );
      }
      if (hasZones) this.homePlanCooldown = 75;
      return;
    }
    w = chosenW;
    h = chosenH;

    // Place doorway strictly on an interior wall midpoint with an unobstructed 1-tile exterior stoop!
    const midX = Math.max(chosenX + 1, Math.min(chosenX + w - 2, chosenX + (w >> 1)));
    const midY = Math.max(chosenY + 1, Math.min(chosenY + h - 2, chosenY + (h >> 1)));
    const candidates = [
      { x: midX,            y: chosenY,         outX: midX,          outY: chosenY - 1 },     // North door
      { x: midX,            y: chosenY + h - 1, outX: midX,          outY: chosenY + h },     // South door
      { x: chosenX,         y: midY,            outX: chosenX - 1,   outY: midY },            // West door
      { x: chosenX + w - 1, y: midY,            outX: chosenX + w,   outY: midY }             // East door
    ];
    let doorX = candidates[0].x;
    let doorY = candidates[0].y;
    let bestDoorD = Infinity;
    for (let i = 0; i < 4; i++) {
      if (!this.isValidExteriorDoorStoop(world, candidates[i].outX, candidates[i].outY)) continue;
      const dd = Math.abs(candidates[i].x - anchorX) + Math.abs(candidates[i].y - anchorY);
      if (dd < bestDoorD) {
        bestDoorD = dd;
        doorX = candidates[i].x;
        doorY = candidates[i].y;
      }
    }

    const encroachedRes = Boolean(amb.isTurfBuilder && chosenResInfo && chosenResInfo.score >= 2);
    const encroachedKind = (chosenResInfo && chosenResInfo.kind) || 'grove';
    const project = {
      x0: chosenX,
      y0: chosenY,
      w,
      h,
      doorX,
      doorY,
      useStone,
      styleName,
      isAnnex: false,
      wingRole: 'hearth',
      encroachedEstateId: chosenEncroachEst,
      encroachedZone: chosenEncroachedZone,
      encroachedResource: encroachedRes,
      encroachedResourceKind: encroachedKind,
      upsizeFromEstateId,
      ticksSpent: 0,
      lastProgressTick: world.tickCount
    };
    this.homeProject = project;
    if (world.clearAutoClearPropsInRect && project) {
      world.clearAutoClearPropsInRect(project.x0, project.y0, project.x0 + project.w - 1, project.y0 + project.h - 1);
    }
    if (world.zoningOrdinanceActive && chosenEncroachedZone > 0 && !usedZoneFallback && world.handleZoningViolation) {
      world.handleZoningViolation(this, chosenEncroachedZone, chosenX, chosenY, npcs, log);
      if (!this.homeProject) return;
    }
    if (world.registerConstructionJob && !this.isExiled) {
      world.registerConstructionJob(this, project, log);
    }
    if (encroachedRes) {
      this.action = `Staking private claim over the ${encroachedKind} [Turf-Builder]`;
      this.say(`Claiming this ${encroachedKind} for my own yard! [Turf-Builder]`, 'social', true, `Staking private claim over the ${encroachedKind} [Turf-Builder]`);
      if (typeof log === 'function') {
        log(`${this.name} is staking private claim over the ${encroachedKind} at (${chosenX},${chosenY}) [Turf-Builder]!`, 'build', { pos: [chosenX, chosenY], npcId: this.id, vignetteId: null });
      }
      if (Sim.Meta) Sim.Meta.discoverTrait('turf_builder', { world });
    } else {
      this.say(`Staking out a ${styleName.toLowerCase()}!`, 'social', false, 'Staking out a new home!');
    }
    if (chosenEncroachEst > 0) {
      this.triggerTerritoryFeud(world, npcs, chosenEncroachEst, chosenX + (w >> 1), chosenY + (h >> 1), log);
    }

    // Share blueprint with a homeless high-trust partner so couples build together (never with non-exiled villagers if exiled!)
    if (!this.isExiled) {
      for (let i = 0; i < npcs.length; i++) {
        const other = npcs[i];
        if (other && other !== this && !other.isCommonfolk && !other.isOffMapOrOut(world) && !other.isImprisoned && !other.isExiled && other.getStage() === 'Adult' &&
            other.homeRoomId === 0 && !other.homeProject && this.getTrust(other.id) >= 0.38) {
          other.homeProject = project;
          break;
        }
      }
    }
  },

  // v1.1.2: Allow any established adult homeowner (Mason, Provisioner, Hearth Priest, Workaholic, Hoarder, Covetous, Caretaker, surplus wood/stone, or >=3 household) to annex a Bedchamber or Larder wing even when 0 Masons are alive!
  planAnnexWingProject(world, npcs, log = null, opts = null) {
    if (this.isCommonfolk) return false;
    const forceWorkshop = Boolean(opts && opts.forceWorkshop);
    const workshopDiscipline = (opts && opts.discipline) || this.geniusRole || '';
    this.annexCooldown = 80 + Math.floor(Math.random() * 60);
    if (!world || this.isOffMapOrOut(world) || this.homeRoomId <= 0 || this.isExiled || this.homeProject) return false;
    const est = world.getEstateByRoomId ? world.getEstateByRoomId(this.homeRoomId) : null;
    const estRing = (est && world.getEstateRingInfo) ? world.getEstateRingInfo(est) : null;
    const ringMaxRooms = estRing ? estRing.maxRooms : 3;
    if (!est || Sim.isCivicEstate(est) ||
        est.roomCount >= (forceWorkshop ? Math.max(ringMaxRooms + 1, 4) : ringMaxRooms)) return false;
    // Yield wing-annexation to communal food stockpiling when village reserves are critically low
    const stFood = world.stats || {};
    const storedEdible = (stFood.storedBerries || 0) + (stFood.storedRations || 0) + (stFood.storedGrain || 0) + (stFood.storedSmokedMeat || 0) + (stFood.storedSmokedFish || 0);
    let livePop = 0;
    if (npcs) {
      for (let pi = 0; pi < npcs.length; pi++) {
        const pn = npcs[pi];
        if (pn && pn.alive && !pn.isOffMap && !pn.isExiled) livePop++;
      }
    }
    const storedPerCap = storedEdible / Math.max(1, livePop);
    const campPerCap = (this.situation && typeof this.situation.campFoodPerPerson === 'number') ? this.situation.campFoodPerPerson : storedPerCap;
    if (!forceWorkshop) {
      if (world.season === 'Autumn' && storedPerCap < 6.0 && campPerCap < 6.0) return false;
      if ((world.season === 'Spring' || world.season === 'Summer') && est.roomCount >= 2 && storedPerCap < 3.5) return false;
    }

    const T = Sim.CONFIG.TILES;
    let householdSize = 0;
    let surplusMats = this.inventory.wood + this.inventory.stone;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o.isOffMapOrOut(world) || !this.isInMyEstate(world, o.homeRoomId)) continue;
      householdSize++;
      surplusMats += o.inventory.wood + o.inventory.stone;
      if (o.homeProject) {
        if (forceWorkshop && o.homeProject.isWorkshopAnnex) {
          this.homeProject = o.homeProject;
          return true;
        }
        return false; // Another household member is already building a wing!
      }
    }

    // Count stored wood/stone inside our estate or within 8 tiles of our hearth
    for (let ri = 0; ri < est.roomIds.length; ri++) {
      const rm = world.getRoomById(est.roomIds[ri]);
      if (!rm) continue;
      for (let sy = Math.max(0, rm.minY - 3); sy <= Math.min(world.h - 1, rm.maxY + 3); sy++) {
        for (let sx = Math.max(0, rm.minX - 3); sx <= Math.min(world.w - 1, rm.maxX + 3); sx++) {
          const st = world.grid[sy][sx].storage;
          if (st && this.isFriendlyStorage(world, world.grid[sy][sx], sx, sy)) {
            surplusMats += st.wood + st.stone;
          }
        }
      }
    }

    const expandTraits = this.hasTrait('master_mason') || this.hasTrait('workaholic') ||
                         this.hasTrait('covetous') || this.hasTrait('hoarder') ||
                         this.hasTrait('caretaker');
    const expandCalling = this.calling === 'Mason' || this.calling === 'Provisioner' ||
                          this.calling === 'Hearth Priest' || this.calling === 'Gravetender';
    const hasSurplus = surplusMats >= 3 || (this.situation && this.situation.campFoodPerPerson >= 5.0 && world.day >= 6);
    const alreadyHasMorgueWing = Boolean(
      est.morgueRoomId > 0 ||
      (world.estateHistory && world.estateHistory[est.id] && world.estateHistory[est.id].hasMorgueWing) ||
      (est.roomIds && est.roomIds.some((rid) => {
        const rmCheck = world.getRoomById(rid);
        return Boolean(rmCheck && (rmCheck.hasMorgueSlab || rmCheck.role === 'morgue'));
      }))
    );
    const wantsMorgueWing = !forceWorkshop && this.calling === 'Gravetender' && !alreadyHasMorgueWing && (est.roomCount === 1 || this._wantsMorgueWing || householdSize >= 2);
    const ambitious = forceWorkshop || expandTraits || expandCalling || hasSurplus || wantsMorgueWing || this.dna.industriousness > 0.50;
    if (!forceWorkshop) {
      if (est.roomCount === 1 && householdSize < 2 && !ambitious) return false;
      if (est.roomCount === 2 && householdSize < 3 && !ambitious) return false;
    }

    const useStone = wantsMorgueWing || this.wantsStone() || est.isAllStone;
    const wingRole = forceWorkshop
      ? 'workshop'
      : (wantsMorgueWing
        ? 'morgue'
        : ((est.bedchamberRoomId === 0 && !(householdSize === 1 && (this.hasTrait('hoarder') || this.calling === 'Provisioner')))
          ? 'bedchamber'
          : 'larder'));
    const styleName = wingRole === 'workshop'
      ? (useStone ? 'Stone Workshop Wing' : 'Workshop Wing')
      : (wingRole === 'morgue'
        ? 'Stone Morgue Wing'
        : (wingRole === 'bedchamber'
          ? (useStone ? 'Stone Bedroom Wing' : 'Bedroom Wing')
          : (useStone ? 'Stone Pantry Annex' : 'Pantry Annex')));

    const isGreedy = this.isLandGreedyBuilder();
    let bestProj = null;
    let bestScore = -9999;
    let blockedByCairn = false;

    // Size wings according to the estate's distance ring (Outer 7x5 / Mid 6x5 / Inner 5x5)
    const wingSizes = (estRing && estRing.ring === 'outer')
      ? [[7, 5], [6, 5], [5, 5], [5, 4], [4, 5]]
      : ((estRing && estRing.ring === 'mid')
        ? [[6, 5], [5, 5], [5, 4], [4, 5]]
        : [[5, 5], [5, 4], [4, 5]]);

    for (let pass = 0; pass < 3 && !bestProj; pass++) {
      const allowChippableFallback = pass === 2;
      const outerBuf = pass === 0 ? 2 : 1;

      for (let ri = 0; ri < est.roomIds.length; ri++) {
        const baseRm = world.getRoomById(est.roomIds[ri]);
        if (!baseRm) continue;
        const bx0 = baseRm.minX - 1;
        const bx1 = baseRm.maxX + 1;
        const by0 = baseRm.minY - 1;
        const by1 = baseRm.maxY + 1;

        for (let si = 0; si < wingSizes.length; si++) {
          const ww = wingSizes[si][0];
          const wh = wingSizes[si][1];

          // 4 attachment sides: 0=North, 1=South, 2=West, 3=East (try 3 L/T/flush alignments along baseRm's wall!)
          for (let side = 0; side < 4; side++) {
            for (let align = 0; align < 3; align++) {
              let wx0 = bx0;
              let wy0 = by0;
              if (side === 0 || side === 1) {
                wy0 = side === 0 ? (by0 - wh + 1) : by1;
                if (align === 0) wx0 = bx0;
                else if (align === 1) wx0 = bx1 - ww + 1;
                else wx0 = bx0 + (((bx1 - bx0 + 1) - ww) >> 1);
              } else {
                wx0 = side === 2 ? (bx0 - ww + 1) : bx1;
                if (align === 0) wy0 = by0;
                else if (align === 1) wy0 = by1 - wh + 1;
                else wy0 = by0 + (((by1 - by0 + 1) - wh) >> 1);
              }

              if (wx0 < 2 || wy0 < 2 || wx0 + ww + 1 >= world.w || wy0 + wh + 1 >= world.h) continue;

              // Find a valid shared interior partition wall tile (sdx, sdy) strictly non-corner on BOTH rooms,
              // AND reject any side where the shared wall overlaps an existing WOOD_DOOR of baseRm (never wall over the front door!)
              let sdx = -1;
              let sdy = -1;
              let overlapsExistingDoor = false;
              if (side === 0 || side === 1) {
                const sharedY = side === 0 ? by0 : by1;
                const spanX0 = Math.max(bx0, wx0);
                const spanX1 = Math.min(bx1, wx0 + ww - 1);
                for (let tx = spanX0; tx <= spanX1; tx++) {
                  if (Sim.isAnyDoorTile(world.grid[sharedY][tx].type)) {
                    overlapsExistingDoor = true;
                    break;
                  }
                }
                if (overlapsExistingDoor) continue;
                const overlapX0 = Math.max(bx0 + 1, wx0 + 1);
                const overlapX1 = Math.min(bx1 - 1, wx0 + ww - 2);
                for (let tx = overlapX0; tx <= overlapX1; tx++) {
                  const wt = world.grid[sharedY][tx].type;
                  if (!Sim.isSolidWallTile(wt)) continue;
                  const inBaseY = side === 0 ? sharedY + 1 : sharedY - 1;
                  const inWingY = side === 0 ? sharedY - 1 : sharedY + 1;
                  const tBase = world.grid[inBaseY][tx];
                  const tWing = world.grid[inWingY][tx];
                  if (tWing.isIndoors) continue;
                  if (!tBase.isIndoors || tBase.roomId !== baseRm.id || tBase.type === T.HEARTH || tBase.type === T.BED || tBase.type.isStorage ||
                      !tBase.type.walkable || tBase.type.blocksMovement || (world.isSpecialistPropTile && world.isSpecialistPropTile(tBase.type))) continue;
                  if (this.blocksAnyDoorway(world, tx, sharedY)) continue;
                  const wingHardObs = world.isHardNaturalObstacle ? world.isHardNaturalObstacle(tWing.type) : (tWing.type === T.STONE_NODE);
                  if (tWing.type === T.WATER || (wingHardObs && !(allowChippableFallback && tWing.type !== T.STONE_NODE && world.canNpcPhysicallyClearNode && world.canNpcPhysicallyClearNode(this, tWing.type)))) continue;
                  if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(tx, inWingY, 1)) continue;
                  sdx = tx;
                  sdy = sharedY;
                  break;
                }
              } else {
                const sharedX = side === 2 ? bx0 : bx1;
                const spanY0 = Math.max(by0, wy0);
                const spanY1 = Math.min(by1, wy0 + wh - 1);
                for (let ty = spanY0; ty <= spanY1; ty++) {
                  if (Sim.isAnyDoorTile(world.grid[ty][sharedX].type)) {
                    overlapsExistingDoor = true;
                    break;
                  }
                }
                if (overlapsExistingDoor) continue;
                const overlapY0 = Math.max(by0 + 1, wy0 + 1);
                const overlapY1 = Math.min(by1 - 1, wy0 + wh - 2);
                for (let ty = overlapY0; ty <= overlapY1; ty++) {
                  const wt = world.grid[ty][sharedX].type;
                  if (!Sim.isSolidWallTile(wt)) continue;
                  const inBaseX = side === 2 ? sharedX + 1 : sharedX - 1;
                  const inWingX = side === 2 ? sharedX - 1 : sharedX + 1;
                  const tBase = world.grid[ty][inBaseX];
                  const tWing = world.grid[ty][inWingX];
                  if (tWing.isIndoors) continue;
                  if (!tBase.isIndoors || tBase.roomId !== baseRm.id || tBase.type === T.HEARTH || tBase.type === T.BED || tBase.type.isStorage ||
                      !tBase.type.walkable || tBase.type.blocksMovement || (world.isSpecialistPropTile && world.isSpecialistPropTile(tBase.type))) continue;
                  if (this.blocksAnyDoorway(world, sharedX, ty)) continue;
                  const wingHardObs = world.isHardNaturalObstacle ? world.isHardNaturalObstacle(tWing.type) : (tWing.type === T.STONE_NODE);
                  if (tWing.type === T.WATER || (wingHardObs && !(allowChippableFallback && tWing.type !== T.STONE_NODE && world.canNpcPhysicallyClearNode && world.canNpcPhysicallyClearNode(this, tWing.type)))) continue;
                  if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(inWingX, ty, 1)) continue;
                  sdx = sharedX;
                  sdy = ty;
                  break;
                }
              }
              if (sdx < 0) continue;

              // Validate the non-shared footprint & outer street/lot buffer!
              let valid = true;
              let encroachEst = 0;
              let treesInWing = 0;
              let hardNodesInWing = 0;

              for (let cy = wy0 - outerBuf; cy <= wy0 + wh - 1 + outerBuf && valid; cy++) {
                for (let cx = wx0 - outerBuf; cx <= wx0 + ww - 1 + outerBuf; cx++) {
                  const tt = world.grid[cy][cx];
                  const tp = tt.type;
                  if (tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK) {
                    valid = false;
                    break;
                  }
                  const inNewWingInterior = (cx > wx0 && cx < wx0 + ww - 1 && cy > wy0 && cy < wy0 + wh - 1);
                  if (inNewWingInterior && (tt.isIndoors || Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp))) {
                    valid = false;
                    break;
                  }
                  // Skip tiles that already belong to OUR estate's existing rooms, walls, or doors!
                  const inOurExisting = (cx >= bx0 && cx <= bx1 && cy >= by0 && cy <= by1) ||
                                        (tt.isIndoors && this.isInMyEstate(world, tt.roomId)) ||
                                        (tt.doorRoomId > 0 && this.isInMyEstate(world, tt.doorRoomId)) ||
                                        (world.wallBordersIndoorRoom(cx, cy) > 0 && this.isInMyEstate(world, world.wallBordersIndoorRoom(cx, cy)));
                  if (inOurExisting) continue;

                  const inNewWing = (cx >= wx0 && cx < wx0 + ww && cy >= wy0 && cy < wy0 + wh);
                  const inWingPerim = (cx >= wx0 - 1 && cx <= wx0 + ww && cy >= wy0 - 1 && cy <= wy0 + wh);
                  const stEstAt = world.structureEstateGrid ? world.structureEstateGrid[cy * world.w + cx] : 0;
                  if (stEstAt > 0 && stEstAt !== est.id) { valid = false; break; }
                  if (tt.frontierLocked || (inWingPerim && world.isTileUnlocked && !world.isTileUnlocked(cx, cy)) ||
                      tt.onFire || tt.isIndoors || (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(cx, cy))) { valid = false; break; }
                  if (world.isTileInAnyCivicZone
                    ? world.isTileInAnyCivicZone(cx, cy, '', inNewWing ? 1 : 0, inNewWing ? 1 : 0, inNewWing ? 1 : 0, inNewWing ? 3 : 1, 3, true)
                    : ((world.isTileInGaolZone && world.isTileInGaolZone(cx, cy, inNewWing ? 1 : 0)) ||
                       (world.isTileInTavernZone && world.isTileInTavernZone(cx, cy, inNewWing ? 1 : 0)) ||
                       (world.isTileInMootHallZone && world.isTileInMootHallZone(cx, cy, inNewWing ? 1 : 0, true)) ||
                       (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(cx, cy, inNewWing ? 3 : 1, 3)) ||
                       (world.isTileInCemeteryZone && world.isTileInCemeteryZone(cx, cy, true)))) {
                    valid = false;
                    break;
                  }

                  if (inNewWing) {
                    if (tp === T.MEMORIAL) {
                      tt._blockedExpansion = true;
                      blockedByCairn = true;
                      valid = false;
                      break;
                    }
                    const isHardObs = world.isHardNaturalObstacle ? world.isHardNaturalObstacle(tp) : (tp === T.STONE_NODE);
                    const canClearHardObs = allowChippableFallback && tp !== T.STONE_NODE &&
                      world.canNpcPhysicallyClearNode && world.canNpcPhysicallyClearNode(this, tp);
                    if (tp === T.WATER || tp === T.CLIFF || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
                        tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H || tp === T.COBBLE_ROAD ||
                        (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(tt)) ||
                        (world.isEnclosureBarrier ? world.isEnclosureBarrier(tp) : (tp === T.WOOD_WALL || tp === T.STONE_WALL || tp === T.IRON_BAR_WALL || tp === T.WOOD_DOOR || tp === T.CELL_DOOR)) ||
                        tp === T.CAMPFIRE || tp === T.HEARTH || tp === T.BLOOMERY || tp === T.ANVIL || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER ||
                        (world.isSpecialistPropTile && world.isSpecialistPropTile(tp)) ||
                        tp.isStorage || (isHardObs && !canClearHardObs) ||
                        (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(cx, cy)) ||
                        (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(cx, cy, 1))) {
                      valid = false;
                      break;
                    }
                    if (isHardObs && canClearHardObs) {
                      hardNodesInWing++;
                      if (hardNodesInWing > 2) { valid = false; break; }
                    }
                    if (world._zonedTileCount > 0 && world.zoneGrid && !inOurExisting) {
                      const zAt = world.zoneGrid[cy * world.w + cx];
                      // v2.8.0b / v2.8.4: Explicitly allow Estates (2) and Unzoned (0) on every pass; reject Plaza (1), Commons (4), Municipal (5), or non-workshop Craft (3)
                      if (zAt === 1 || zAt === 4 || zAt === 5 || (!forceWorkshop && zAt === 3)) {
                        valid = false;
                        break;
                      }
                    }
                    if (tp === T.BERRY_BUSH && !isGreedy && pass === 0) {
                      valid = false;
                      break;
                    }
                    // Never wall directly over the 1-tile threshold in front of ANY existing exterior WOOD_DOOR!
                    if (this.blocksAnyDoorway(world, cx, cy)) {
                      valid = false;
                      break;
                    }
                    const lotOwner = world.getLotEstateAt ? world.getLotEstateAt(cx, cy) : 0;
                    if (lotOwner > 0 && lotOwner !== est.id) {
                      if ((pass === 0 && !isGreedy) || this.hasTrait('pacifist') || this.hasTrait('peacemaker')) {
                        valid = false;
                        break;
                      }
                      encroachEst = lotOwner;
                    }
                    if (tp === T.TREE) {
                      treesInWing++;
                      if (treesInWing > 4) { valid = false; break; }
                    }
                  } else {
                    // Outer buffer ring around new wing: leave walkable alley clearance from water, cemetery border & foreign walls/doors!
                    if (tp === T.WATER || Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp) ||
                        (world.isTileInCemeteryZone && world.isTileInCemeteryZone(cx, cy, true))) {
                      valid = false;
                      break;
                    }
                  }
                }
              }
              if (!valid) continue;

              // Check against ALL active planned projects (residential + civic, including Moot Hall & forecourt!)
              if (world.overlapsAnyPlannedProject &&
                  world.overlapsAnyPlannedProject(wx0, wy0, ww, wh, 1, null, npcs)) {
                continue;
              }

              const sc = (ww * wh) - treesInWing * 2 - hardNodesInWing * 18 + (encroachEst > 0 ? (isGreedy ? 5 : -6) : 2);
              if (sc > bestScore) {
                bestScore = sc;
                bestProj = {
                  x0: wx0,
                  y0: wy0,
                  w: ww,
                  h: wh,
                  doorX: sdx,
                  doorY: sdy,
                  useStone,
                  styleName,
                  isAnnex: true,
                  isWorkshopAnnex: forceWorkshop,
                  workshopDiscipline: forceWorkshop ? workshopDiscipline : '',
                  wingRole,
                  baseEstateId: est.id,
                  parentRoomX: baseRm.minX,
                  parentRoomY: baseRm.minY,
                  encroachedEstateId: encroachEst,
                  ticksSpent: 0,
                  lastProgressTick: world.tickCount
                };
              }
            }
          }
        }
      }
    }

    if (!bestProj) {
      if (blockedByCairn && !world.cemetery && world.day >= (world.cemeteryReferendumTabledUntilDay || 0)) {
        world.cairnBlockedAnnexCount = (world.cairnBlockedAnnexCount || 0) + 1;
      }
      return false;
    }
    this.homeProject = bestProj;
    if (world.clearAutoClearPropsInRect && bestProj) {
      world.clearAutoClearPropsInRect(bestProj.x0, bestProj.y0, bestProj.x0 + bestProj.w - 1, bestProj.y0 + bestProj.h - 1);
    }
    if (world.registerConstructionJob && !this.isExiled) {
      world.registerConstructionJob(this, bestProj, log);
    }
    for (let i = 0; i < npcs.length; i++) {
      const hm = npcs[i];
      if (hm && hm !== this && !hm.isCommonfolk && !hm.isOffMapOrOut(world) && !hm.isImprisoned && hm.getStage() === 'Adult' && !hm.homeProject && this.isInMyEstate(world, hm.homeRoomId)) {
        hm.homeProject = bestProj;
        break;
      }
    }
    this.say(`Expanding our homestead with a ${styleName.toLowerCase()}!`, 'eureka', false, 'Annexed a new wing onto home!');
    if (bestProj.encroachedEstateId > 0) {
      this.triggerTerritoryFeud(world, npcs, bestProj.encroachedEstateId, bestProj.x0 + (bestProj.w >> 1), bestProj.y0 + (bestProj.h >> 1), log);
      bestProj.feudTriggered = true;
    }
    return true;
  },

  paveRoomInteriorFloor(world, x0, y0, w, h, useStone) {
    const T = Sim.CONFIG.TILES;
    const floorDef = useStone ? T.STONE_FLOOR : T.WOOD_FLOOR;
    const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    for (let iy = y0 + 1; iy < y0 + h - 1; iy++) {
      for (let ix = x0 + 1; ix < x0 + w - 1; ix++) {
        if (!world.inBounds(ix, iy)) continue;
        if (world.isTileInAnyCivicZone &&
            world.isTileInAnyCivicZone(ix, iy, '', 0, 0, 0, 0, 0, true)) {
          continue;
        }
        const stEst = world.structureEstateGrid ? world.structureEstateGrid[iy * world.w + ix] : 0;
        if (stEst > 0 && stEst !== myEstId) continue;
        const tp = world.grid[iy][ix].type;
        if (tp === T.GRASS || tp === T.DIRT || tp === T.ASH) {
          world.setTile(ix, iy, floorDef, null, this);
        } else if (world.isNaturalResourceNode && world.isNaturalResourceNode(tp)) {
          world.harvestAndClearObstructingResourceNode(ix, iy, floorDef, this.homeRoomId || 0);
        }
      }
    }
  },

  consumeStagedSiteMaterial(site, matName) {
    if (!site || !matName || (this.inventory[matName] || 0) >= 1) return false;
    const key = matName === 'stone' ? 'stagedStone' : (matName === 'wood' ? 'stagedWood' : '');
    if (!key || (site[key] || 0) < 1) return false;
    const avail = site[key] | 0;
    const take = Math.min(avail, Math.max(1, this.freeCarrySpace()));
    if (take <= 0) return false;
    site[key] = avail - take;
    this.inventory[matName] = (this.inventory[matName] || 0) + take;
    return true;
  },

  stepMasonConstructionDuty(world, npcs, log = null) {
    if (!world || this.calling !== 'Mason' || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
    const hasCivicProject = Boolean(world.gaolProject || world.mootHallProject || world.guildhallProject || world.tavernProject || world.boardingHallProject);
    const jobs = world.constructionJobs;
    const isUrgentResidential = (j) => {
      if (!j || !world.inBounds(j.x0, j.y0)) return false;
      if (j.isRepair) return true;
      const ow = (j.ownerId > 0 && npcs && npcs[j.ownerId - 1]) ? npcs[j.ownerId - 1] : null;
      return Boolean(!j.isAnnex && ow && ow.alive && !ow.isExiled && ow.homeRoomId <= 0);
    };
    const pickAndRunJob = (urgentOnly) => {
      if (!Array.isArray(jobs) || jobs.length === 0) return false;
      let chosen = null;
      if (this._masonJobId > 0 && world.tickCount < (this._masonJobUntil || 0)) {
        for (let i = 0; i < jobs.length; i++) {
          const j = jobs[i];
          if (j && j.jobId === this._masonJobId) {
            if (!urgentOnly || isUrgentResidential(j)) chosen = j;
            break;
          }
        }
      }
      if (!chosen) {
        let bestScore = -99999;
        for (let i = 0; i < jobs.length; i++) {
          const j = jobs[i];
          if (!j || !world.inBounds(j.x0, j.y0)) continue;
          if (urgentOnly && !isUrgentResidential(j)) continue;
          const ow = (j.ownerId > 0 && npcs && npcs[j.ownerId - 1]) ? npcs[j.ownerId - 1] : null;
          let prio = 10;
          if (j.isRepair) prio = 100;
          else if (ow && ow === this && this.homeRoomId <= 0) prio = 60;
          else if (ow && ow.alive && !ow.isExiled && ow.homeRoomId <= 0 && !j.isAnnex) prio = 40;
          if (world.day <= 3 && !j.isAnnex && !j.isRepair) prio += 25;
          const dist = Math.abs(j.doorX - this.x) + Math.abs(j.doorY - this.y);
          const sc = prio - dist * 0.4;
          if (sc > bestScore) { bestScore = sc; chosen = j; }
        }
      }
      if (chosen) {
        this._masonJobId = chosen.jobId || 0;
        this._masonJobUntil = world.tickCount + 140;
        if (this.workOnHomeProject(world, npcs, log, chosen)) return true;
        this._masonJobId = 0;
        this._masonJobUntil = 0;
      }
      return false;
    };

    // Pass A: Urgent repairs & homeless starter homes
    if (pickAndRunJob(true)) return true;

    // Pass B: Active civic projects strictly ahead of optional private wing annexes
    if (hasCivicProject) {
      if (world.gaolProject && this.tryBuildCivicGaol && this.tryBuildCivicGaol(world, npcs, log)) return true;
      if (world.mootHallProject && this.tryBuildCivicMootHall && this.tryBuildCivicMootHall(world, npcs, log)) return true;
      if (world.guildhallProject && this.tryBuildCivicGuildhall && this.tryBuildCivicGuildhall(world, npcs, log)) return true;
      if (world.tavernProject && this.tryBuildCivicTavern && this.tryBuildCivicTavern(world, npcs, log)) return true;
      if (world.boardingHallProject && this.tryBuildOrJoinBoardingHall && this.tryBuildOrJoinBoardingHall(world, npcs, log)) return true;
    }

    // Pass C: Optional private annexes & workshops
    if (pickAndRunJob(false)) return true;
    if (this.tryBuildIndustrialWorkshop && this.tryBuildIndustrialWorkshop(world, npcs, log)) return true;
    return false;
  },

  workOnHomeProject(world, npcs, log, jobProject = null) {
    // v3.0.0: Strict Mason-only residential construction pipeline (non-Masons commission, Commonfolk haul, Masons build!)
    if (this.calling !== 'Mason') return false;
    if (this.isOffMapOrOut(world)) return false;
    const T = Sim.CONFIG.TILES;
    const p = jobProject || this.homeProject;
    if (!p) return false;
    if (!world.inBounds(p.x0, p.y0) || !world.inBounds(p.x0 + p.w - 1, p.y0 + p.h - 1) || !world.inBounds(p.doorX, p.doorY)) {
      if (world.removeConstructionJob) world.removeConstructionJob(p);
      if (isSameHomeProject(this.homeProject, p)) this.homeProject = null;
      return false;
    }

    const beneficiary = (p.ownerId > 0 && npcs && npcs[p.ownerId - 1] && npcs[p.ownerId - 1].alive && !npcs[p.ownerId - 1].isExiled)
      ? npcs[p.ownerId - 1]
      : this;

    const clearJobFromAll = () => {
      if (world.removeConstructionJob) world.removeConstructionJob(p);
      if (npcs) {
        for (let ci = 0; ci < npcs.length; ci++) {
          const hm = npcs[ci];
          if (hm && isSameHomeProject(hm.homeProject, p)) hm.homeProject = null;
        }
      }
      if (isSameHomeProject(this.homeProject, p)) this.homeProject = null;
      if (this._masonJobId === p.jobId) { this._masonJobId = 0; this._masonJobUntil = 0; }
    };

    const cancelHomeProject = () => {
      clearJobFromAll();
      beneficiary.homePlanCooldown = 25;
      return false;
    };

    const isOwnUnclaimedNewShell = (estObj) => Boolean(
      estObj &&
      !Sim.isCivicEstate(estObj) &&
      (!estObj.ownerIds || estObj.ownerIds.length === 0) &&
      estObj.minX >= p.x0 && estObj.maxX <= p.x0 + p.w - 1 &&
      estObj.minY >= p.y0 && estObj.maxY <= p.y0 + p.h - 1
    );

    const isTileProtectedFromProject = (ix, iy) => {
      if (!world.inBounds(ix, iy)) return true;
      const it = world.grid[iy][ix];
      const inExistingOwn = p.isAnnex && (
        (it.isIndoors && beneficiary.isInMyEstate(world, it.roomId)) ||
        (it.doorRoomId > 0 && beneficiary.isInMyEstate(world, it.doorRoomId)) ||
        (world.wallBordersIndoorRoom(ix, iy) > 0 && beneficiary.isInMyEstate(world, world.wallBordersIndoorRoom(ix, iy)))
      );
      if (inExistingOwn) return false;
      if (world.isTileInAnyCivicZone &&
          world.isTileInAnyCivicZone(ix, iy, '', 0, 0, 0, 0, 1, true)) {
        return true;
      }
      const stEst = world.structureEstateGrid ? world.structureEstateGrid[iy * world.w + ix] : 0;
      if (stEst > 0 && (!p.isAnnex || stEst !== p.baseEstateId)) {
        const stEstObj = world.getEstateById ? world.getEstateById(stEst) : null;
        if (!isOwnUnclaimedNewShell(stEstObj)) return true;
      }
      if (it.isIndoors && (!p.isAnnex || !beneficiary.isInMyEstate(world, it.roomId))) {
        const rmEstObj = world.getEstateByRoomId ? world.getEstateByRoomId(it.roomId) : null;
        if (!isOwnUnclaimedNewShell(rmEstObj)) return true;
      }
      return false;
    };

    if (p._lastCountedTick !== world.tickCount) {
      p._lastCountedTick = world.tickCount;
      p.ticksSpent = (p.ticksSpent || 0) + 1;
    }
    if (p.ticksSpent > 2200) {
      if (world.registerAbandonedSite) world.registerAbandonedSite(p, beneficiary.id, 'stalled', npcs);
      clearJobFromAll();
      return false;
    }

    if (beneficiary.wantsStone() && !p.useStone && (p.isAnnex || beneficiary.isMasonOrCouncilor(world))) {
      p.useStone = true;
    }

    // Abort immediately if planned footprint collides with any civic zone/project, foreign estate, or active Cultivator plot
    if (!p.isRepair) {
      for (let iy = p.y0; iy < p.y0 + p.h; iy++) {
        for (let ix = p.x0; ix < p.x0 + p.w; ix++) {
          const it = world.grid[iy][ix];
          const inExistingOwn = p.isAnnex && (
            (it.isIndoors && beneficiary.isInMyEstate(world, it.roomId)) ||
            (it.doorRoomId > 0 && beneficiary.isInMyEstate(world, it.doorRoomId)) ||
            (world.wallBordersIndoorRoom(ix, iy) > 0 && beneficiary.isInMyEstate(world, world.wallBordersIndoorRoom(ix, iy)))
          );
          if (inExistingOwn) continue;
          if (isTileProtectedFromProject(ix, iy)) {
            if (world.logTaskBlocked) {
              const blk = world.describeBlockingTile ? world.describeBlockingTile(ix, iy) : 'protected tile';
              world.logTaskBlocked(this, `build ${p.styleName}`, 'blocked_tile', `blocked by ${blk}`, [ix, iy]);
            }
            return cancelHomeProject();
          }
          if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(ix, iy, 1)) {
            if (world.logTaskBlocked) world.logTaskBlocked(this, `build ${p.styleName}`, 'blocked_tile', 'blocked by cultivator plot', [ix, iy]);
            return cancelHomeProject();
          }
        }
      }
    }

    // 0. v1.1.1: Protect parent cabin from rotting open while quarrying stone/timber for an Annex Wing!
    if (p.isAnnex && !p.isRepair && world.inBounds(p.parentRoomX, p.parentRoomY)) {
      const pTile = world.grid[p.parentRoomY][p.parentRoomX];
      if (!pTile.isIndoors) {
        // Parent room suffered a wall breach mid-annex -> repair the cottage breach before continuing annex!
        if (this.stepLightMaintenance(world, log, true)) return true;
        this.homeProject = null;
        return false;
      }
      if (p.ticksSpent % 6 === 0 && this.inventory.wood >= 1) {
        const pRm = world.getRoomById(pTile.roomId);
        if (pRm) {
          for (let cy = Math.max(1, pRm.minY - 1); cy <= Math.min(world.h - 2, pRm.maxY + 1); cy++) {
            for (let cx = Math.max(1, pRm.minX - 1); cx <= Math.min(world.w - 2, pRm.maxX + 1); cx++) {
              const ct = world.grid[cy][cx];
              if ((ct.type === T.WOOD_WALL || ct.type === T.WOOD_DOOR) && ct.integrity < 52 &&
                  (ct.doorRoomId === pRm.id || ct.doorRoomIdB === pRm.id || world.wallBordersSpecificRoom(cx, cy, pRm.id))) {
                if (Math.abs(cx - this.x) + Math.abs(cy - this.y) <= 1) {
                  ct.integrity = ct.type.maxIntegrity;
                  this.inventory.wood--;
                  this.action = 'Reinforced parent cabin wall';
                  this._didStationaryWork = true;
                  this.moveCooldown = 2;
                  return true;
                }
              }
            }
          }
        }
      }
    }

    // 1. Physically clear/harvest any natural resource node inside the planned footprint AND on the 1-tile exterior door stoop BEFORE hanging doors/walls/floors!
    const clearNodeAt = (ix, iy, isStoop) => {
      if (!world.inBounds(ix, iy)) return 0; // 0 = nothing to clear, 1 = acted, -1 = abort project
      const tile = world.grid[iy][ix];
      const tp = tile.type;
      const inExistingOwn = !isStoop && p.isAnnex && (
        (tile.isIndoors && this.isInMyEstate(world, tile.roomId)) ||
        (tile.doorRoomId > 0 && this.isInMyEstate(world, tile.doorRoomId)) ||
        (world.wallBordersIndoorRoom(ix, iy) > 0 && this.isInMyEstate(world, world.wallBordersIndoorRoom(ix, iy)))
      );
      if (inExistingOwn) return 0;
      const isHard = world.isHardNaturalObstacle ? world.isHardNaturalObstacle(tp) : (tp === T.STONE_NODE);
      const isSoftClear = tp === T.TREE || (tp === T.BERRY_BUSH && (isStoop || p.isAnnex || (ix > p.x0 && ix < p.x0 + p.w - 1 && iy > p.y0 && iy < p.y0 + p.h - 1) || (ix === p.doorX && iy === p.doorY)));
      if (!isHard && !isSoftClear) return 0;
      if (isHard && world.canNpcPhysicallyClearNode && !world.canNpcPhysicallyClearNode(this, tp)) {
        if (world.logTaskBlocked) {
          const blk = world.describeBlockingTile ? world.describeBlockingTile(ix, iy) : 'hard obstacle';
          world.logTaskBlocked(this, `clear ${p.styleName} plot`, 'blocked_tile', `blocked by ${blk} (need better tool)`, [ix, iy]);
        }
        this.homeProject = null;
        this.homePlanCooldown = 35;
        return -1;
      }
      const d = Math.abs(ix - this.x) + Math.abs(iy - this.y);
      if (d <= 1) {
        const toolDef = (Sim.CONFIG.TOOLS && Sim.CONFIG.TOOLS[this.tool]) || Sim.CONFIG.TOOLS.none;
        let key = '';
        let qty = 0;
        let cd = 3;
        if (tp === T.TREE) { key = 'wood'; qty = 2; cd = toolDef.chopCd || 3; }
        else if (tp === T.IRONWOOD_TREE) { key = 'hardwood'; qty = 2; cd = 3; }
        else if (tp === T.STONE_NODE) { key = 'stone'; qty = 2; cd = toolDef.quarryCd || 5; }
        else if (tp === T.IRON_ORE) { key = 'ore'; qty = 3; cd = toolDef.canHarvestTier2 ? 3 : 6; }
        else if (tp === T.GRANITE_NODE) { key = 'ashlar'; qty = 2; cd = 4; }
        else if (tp === T.BERRY_BUSH) { key = 'berries'; qty = Math.max(1, tile.berries || 1); cd = 2; }
        if (key && qty > 0) {
          const take = Math.min(qty, this.freeCarrySpace());
          if (take > 0) this.inventory[key] = (this.inventory[key] || 0) + take;
          const rem = qty - take;
          if (rem > 0 && world.depositHarvestedNodeYieldToNearbyStorage) {
            world.depositHarvestedNodeYieldToNearbyStorage(ix, iy, key, rem, this.homeRoomId || 0);
          }
        }
        world.setTile(ix, iy, T.DIRT);
        p._unreachableHits = 0;
        p.lastProgressTick = world.tickCount;
        this.action = isHard ? `Mining ${tp.name.toLowerCase()} from home plot` : `Clearing plot for ${p.styleName}`;
        this._didStationaryWork = true;
        this.moveCooldown = cd;
        return 1;
      }
      if (!this.moveAdjacentTo(world, ix, iy)) {
        p._unreachableHits = (p._unreachableHits || 0) + 1;
        if (p._unreachableHits >= 2) {
          this.homeProject = null;
          this.homePlanCooldown = 35;
        }
        return -1;
      }
      this.action = 'Heading to clear home plot';
      return 1;
    };

    if (!p.isAnnex) {
      const stoopX = p.doorX === p.x0 ? (p.x0 - 1) : (p.doorX === p.x0 + p.w - 1 ? (p.x0 + p.w) : p.doorX);
      const stoopY = p.doorY === p.y0 ? (p.y0 - 1) : (p.doorY === p.y0 + p.h - 1 ? (p.y0 + p.h) : p.doorY);
      const sr = clearNodeAt(stoopX, stoopY, true);
      if (sr === 1) return true;
      if (sr === -1) return false;
    }
    for (let iy = p.y0; iy < p.y0 + p.h; iy++) {
      for (let ix = p.x0; ix < p.x0 + p.w; ix++) {
        const cr = clearNodeAt(ix, iy, false);
        if (cr === 1) return true;
        if (cr === -1) return false;
      }
    }

    // 2. Raise ALL perimeter walls FIRST (prioritizing the 4 solid corner posts; leaving p.doorX,p.doorY open on standalone builds so NO freestanding door sits on bare dirt!).
    // On annex wings: prioritize cutting/hanging T.WOOD_DOOR at the shared doorway FIRST (whenever reusing existing WOOD_WALL or holding wood)
    // so nobody can be sealed inside an unfinished wing if wood runs out! Otherwise hold back the final sealing outer wall until wood is fetched.
    const doorTilePre = world.grid[p.doorY][p.doorX];
    if (p.isAnnex && !Sim.isHouseDoorTile(doorTilePre.type)) {
      const reusesWoodPre = doorTilePre.type === T.WOOD_WALL;
      if (!reusesWoodPre && (this.inventory.wood || 0) < 1) {
        this.consumeStagedSiteMaterial(p, 'wood');
      }
      if (reusesWoodPre || (this.inventory.wood || 0) >= 1) {
        if (this.x === p.doorX && this.y === p.doorY) {
          this.stepToSafeNeighbor(world);
          return true;
        }
        const ddPre = Math.abs(p.doorX - this.x) + Math.abs(p.doorY - this.y);
        if (ddPre > 1) {
          if (!this.moveAdjacentTo(world, p.doorX, p.doorY)) {
            p._unreachableHits = (p._unreachableHits || 0) + 1;
            if (p._unreachableHits >= 2) {
              if (this.clearTaskCommit) this.clearTaskCommit('hang_doorway');
              this.homeProject = null;
              this.homePlanCooldown = 35;
            }
            return false;
          }
          if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'hang_doorway', 45, 'Heading to hang doorway');
          this.action = 'Heading to hang doorway';
          return true;
        }
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (o && !o.isOffMapOrOut(world) && o.x === p.doorX && o.y === p.doorY) {
            o.isSleeping = false;
            o.stepToSafeNeighbor(world);
          }
        }
        if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(p.doorX, p.doorY)) {
          if (this.clearTaskCommit) this.clearTaskCommit('hang_doorway');
          if (this.checkCrimeSceneDiscovery && this.checkCrimeSceneDiscovery(world, npcs, log)) return true;
          this.homeProject = null;
          return false;
        }
        if (!p.isRepair && isTileProtectedFromProject(p.doorX, p.doorY)) {
          if (this.clearTaskCommit) this.clearTaskCommit('hang_doorway');
          return cancelHomeProject();
        }
        world.setTile(p.doorX, p.doorY, T.WOOD_DOOR, null, this);
        if (!reusesWoodPre) this.inventory.wood = Math.max(0, (this.inventory.wood || 0) - 1);
        if (this.clearTaskCommit) this.clearTaskCommit('hang_doorway');
        p._unreachableHits = 0;
        p.lastProgressTick = world.tickCount;
        world.recalculateRooms();
        this.action = `Cut doorway for ${p.styleName}`;
        this._didStationaryWork = true;
        this.moveCooldown = 2;
        return true;
      }
    }

    let targetX = -1;
    let targetY = -1;
    let bestScoreD = 9999;
    let bestD = 999;
    let unbuiltWallCount = 0;

    for (let py = p.y0; py < p.y0 + p.h; py++) {
      for (let px = p.x0; px < p.x0 + p.w; px++) {
        const onLR = (px === p.x0 || px === p.x0 + p.w - 1);
        const onTB = (py === p.y0 || py === p.y0 + p.h - 1);
        if (!onLR && !onTB) continue;
        const isCorner = onLR && onTB;
        if (!isCorner && px === p.doorX && py === p.doorY) continue;

        const tt = world.grid[py][px].type;
        if (Sim.isAnyDoorTile(tt)) continue;
        if (tt === T.STONE_WALL || tt === T.ASHLAR_WALL || tt === T.HARDWOOD_WALL) continue;
        if (!p.useStone && tt === T.WOOD_WALL) continue;
        // On an annex wing or emergency cottage repair, existing intact wooden walls remain valid so breaches seal FIRST!
        if ((p.isAnnex || p.isRepair) && tt === T.WOOD_WALL) continue;

        unbuiltWallCount++;
        const d = Math.abs(px - this.x) + Math.abs(py - this.y);
        // Prefer d === 1 (immediately buildable right now!) over d === 0 so builders never ping-pong between two adjacent unbuilt wall tiles!
        const effD = d === 0 ? 4 : d;
        const scoreD = effD - (isCorner ? 100 : 0);
        if (scoreD < bestScoreD) {
          bestScoreD = scoreD;
          bestD = d;
          targetX = px;
          targetY = py;
        }
      }
    }

    // Leave the final outer wall tile open as a walkable gap if an annex doorway still hasn't been cut/hung!
    if (p.isAnnex && !Sim.isHouseDoorTile(world.grid[p.doorY][p.doorX].type) && unbuiltWallCount <= 1) {
      targetX = -1;
    }

    // 3. All non-door perimeter walls (including all 4 solid corners!) complete -> atomically hang entrance door, pave interior floors & enclose!
    if (targetX < 0) {
      const inXPre = p.x0 + 1;
      const inYPre = p.y0 + 1;
      const annexAlreadyEnclosed = Boolean(
        p.isAnnex && !p.isRepair &&
        Sim.isHouseDoorTile(world.grid[p.doorY][p.doorX].type) &&
        world.inBounds(inXPre, inYPre) &&
        world.grid[inYPre][inXPre].isIndoors &&
        world.grid[inYPre][inXPre].roomId > 0
      );
      const doorTile = world.grid[p.doorY][p.doorX];
      if (!Sim.isHouseDoorTile(doorTile.type)) {
        const reusesWoodWall = doorTile.type === T.WOOD_WALL;
        if (!reusesWoodWall && this.inventory.wood < 1) {
          this.consumeStagedSiteMaterial(p, 'wood');
        }
        if (!reusesWoodWall && this.inventory.wood < 1) {
          if (this.freeCarrySpace() < 1 && this.inventory.berries > 2) this.inventory.berries = 2;
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
          if (this.trySalvageRuin(world, npcs, 'wood', log)) return true;
          if (this.seekAndHarvest(world, T.TREE, `Cutting timber for ${p.styleName} door`, log, false)) return true;
          if (world.logTaskBlocked) world.logTaskBlocked(this, `build ${p.styleName} door`, 'no_materials', 'missing wood in depot or site', [p.doorX, p.doorY]);
          return false;
        }
        if (this.x === p.doorX && this.y === p.doorY) {
          // Prefer stepping outward onto the exterior stoop (or into the parent room for an annex)
          const outX = p.doorX === p.x0 ? (p.x0 - 1) : (p.doorX === p.x0 + p.w - 1 ? (p.x0 + p.w) : p.doorX);
          const outY = p.doorY === p.y0 ? (p.y0 - 1) : (p.doorY === p.y0 + p.h - 1 ? (p.y0 + p.h) : p.doorY);
          if (world.inBounds(outX, outY) && this.canStepBetween(world, this.x, this.y, outX, outY)) {
            this.commitFootstep(world, outX, outY, 1);
          } else {
            this.stepToSafeNeighbor(world);
          }
          return true;
        }
        const dd = Math.abs(p.doorX - this.x) + Math.abs(p.doorY - this.y);
        if (dd > 1) {
          if (!this.moveAdjacentTo(world, p.doorX, p.doorY)) {
            p._unreachableHits = (p._unreachableHits || 0) + 1;
            if (p._unreachableHits >= 2) {
              if (this.clearTaskCommit) this.clearTaskCommit('hang_doorway');
              this.homeProject = null;
              this.homePlanCooldown = 35;
            }
            return false;
          }
          if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'hang_doorway', 45, 'Heading to hang doorway');
          this.action = 'Heading to hang doorway';
          return true;
        }
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (o && !o.isOffMapOrOut(world) && o.x === p.doorX && o.y === p.doorY) {
            o.isSleeping = false;
            o.stepToSafeNeighbor(world);
          }
        }
        if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(p.doorX, p.doorY)) {
          if (this.clearTaskCommit) this.clearTaskCommit('hang_doorway');
          if (this.checkCrimeSceneDiscovery && this.checkCrimeSceneDiscovery(world, npcs, log)) return true;
          this.homeProject = null;
          return false;
        }
        if (!p.isRepair && isTileProtectedFromProject(p.doorX, p.doorY)) {
          if (this.clearTaskCommit) this.clearTaskCommit('hang_doorway');
          return cancelHomeProject();
        }
        world.setTile(p.doorX, p.doorY, T.WOOD_DOOR, null, this);
        if (!reusesWoodWall) this.inventory.wood = Math.max(0, (this.inventory.wood || 0) - 1);
        if (this.clearTaskCommit) this.clearTaskCommit('hang_doorway');
        p._unreachableHits = 0;
        if (unbuiltWallCount > 0) {
          world.recalculateRooms();
          this.action = `Cut doorway for ${p.styleName}`;
          this._didStationaryWork = true;
          this.moveCooldown = 2;
          return true;
        }
      }

      const c1 = world.grid[p.y0][p.x0].type;
      const c2 = world.grid[p.y0][p.x0 + p.w - 1].type;
      const c3 = world.grid[p.y0 + p.h - 1][p.x0].type;
      const c4 = world.grid[p.y0 + p.h - 1][p.x0 + p.w - 1].type;
      const cornersSolid = Sim.isSolidWallTile(c1) && Sim.isSolidWallTile(c2) && Sim.isSolidWallTile(c3) && Sim.isSolidWallTile(c4);
      const inX = p.x0 + 1;
      const inY = p.y0 + 1;
      this.paveRoomInteriorFloor(world, p.x0, p.y0, p.w, p.h, p.useStone);
      world.recalculateRooms();
      const interiorTile = world.grid[inY][inX];

      if (cornersSolid && interiorTile && interiorTile.isIndoors && interiorTile.roomId > 0) {
        if (p.isRepair) {
          if (beneficiary.homeRoomId <= 0) {
            beneficiary.houseX = inX;
            beneficiary.houseY = inY;
            beneficiary.homeX = p.x0 + (p.w >> 1);
            beneficiary.homeY = p.y0 + (p.h >> 1);
          }
          beneficiary._savedEstateSig = '';
          beneficiary.syncHomeRoom(world);

          for (let i = 0; i < npcs.length; i++) {
            const hm = npcs[i];
            if (!hm || hm.isOffMapOrOut(world) || hm === beneficiary) continue;
            const sharedRepair = isSameHomeProject(hm.homeProject, p) ||
              (p.baseEstateId > 0 && hm.savedHomeShells && hm.savedHomeShells.some((hs) => hs.estateId === p.baseEstateId));
            if (sharedRepair) {
              if (isSameHomeProject(hm.homeProject, p)) hm.homeProject = null;
              if (hm.homeRoomId <= 0 && !hm.isExiled) {
                hm.houseX = inX;
                hm.houseY = inY;
                hm.homeX = p.x0 + (p.w >> 1);
                hm.homeY = p.y0 + (p.h >> 1);
              }
              hm._savedEstateSig = '';
              hm.syncHomeRoom(world);
            }
          }

          beneficiary.prideTimer = 260;
          beneficiary.addJournal(world, p.useStone ? 'Rebuilt our damaged home in fireproof stone' : 'Rebuilt our damaged cottage walls');
          this.action = beneficiary === this ? 'Rebuilt damaged home walls!' : `Repaired ${beneficiary.name}'s home!`;
          beneficiary.say(
            p.useStone
              ? 'Our home is roofed in solid stone again!'
              : 'Sealed the breach—our home is roofed and warm again!',
            'eureka',
            true,
            'Rebuilt a damaged cottage!'
          );
          if (typeof log === 'function') {
            log(
              beneficiary === this
                ? `${this.name} rebuilt the damaged walls of their homestead at (${p.x0},${p.y0})${p.useStone ? ' in fireproof stone' : ''}!`
                : `${this.name} (Mason) repaired ${beneficiary.name}'s homestead at (${p.x0},${p.y0})${p.useStone ? ' in fireproof stone' : ''}!`,
              'build',
              { pos: [p.x0, p.y0], npcId: this.id }
            );
          }
        } else if (p.isAnnex) {
          beneficiary.syncHomeRoom(world);
          for (let i = 0; i < npcs.length; i++) {
            const hm = npcs[i];
            if (hm && isSameHomeProject(hm.homeProject, p)) hm.homeProject = null;
          }
          const parentTile = world.inBounds(p.parentRoomX, p.parentRoomY) ? world.grid[p.parentRoomY][p.parentRoomX] : null;
          const est = world.getEstateByRoomId ? world.getEstateByRoomId(interiorTile.roomId) : null;
          // v1.1.1: Strictly verify parent room remained enclosed & separated across the interior WOOD_DOOR (roomCount >= 2)!
          // v2.9.0b: Skip duplicate rewards/logs if annex was already enclosed & door-hung before this tick (e.g. post-save/load co-builder copy)
          if (!annexAlreadyEnclosed && est && est.roomCount >= 2 && (!parentTile || (parentTile.isIndoors && parentTile.roomId !== interiorTile.roomId))) {
            if (p.wingRole === 'bedchamber' && world.stampResidentialBedsInRoom) {
              world.stampResidentialBedsInRoom(interiorTile.roomId, 2, beneficiary);
            }
            const rmCount = est.roomCount;
            beneficiary.prideTimer = 340;
            if (beneficiary.adjustFun) beneficiary.adjustFun(5);
            beneficiary.addJournal(world, `Annexed a ${p.styleName.toLowerCase()} (${rmCount}-room estate)`);
            this.action = beneficiary === this ? `Annexed ${p.styleName}!` : `Built ${beneficiary.name}'s ${p.styleName}!`;
            beneficiary.say(`Our homestead now has a ${p.styleName.toLowerCase()}!`, 'eureka', true, 'Expanded home into a multi-room homestead!');
            if (Sim.Logger) {
              Sim.Logger.record('ESTATE_EXPAND', `${this.name} annexed ${p.styleName} at (${p.x0},${p.y0}) -> ${rmCount}-room ${est.tierLabel}`, {
                subtype: 'wing_annex',
                builder: this.name,
                builderId: this.id,
                ownerId: beneficiary.id,
                wingRole: p.wingRole,
                styleName: p.styleName,
                estateId: est.id,
                roomCount: rmCount,
                isStoneManor: Boolean(est.isStoneManor),
                encroachedEstateId: p.encroachedEstateId || 0,
                pos: [p.x0, p.y0]
              }, world);
            }
            if (typeof log === 'function') {
              log(
                beneficiary === this
                  ? `${this.name} annexed an attached ${p.styleName} at (${p.x0},${p.y0}), expanding their home into a ${rmCount}-room homestead!`
                  : `${this.name} (Mason) completed ${beneficiary.name}'s ${p.styleName} at (${p.x0},${p.y0}), expanding their home into a ${rmCount}-room homestead!`,
                'build',
                { pos: [p.x0, p.y0], npcId: this.id }
              );
            }
            if (p.encroachedEstateId > 0 && !p.feudTriggered) {
              beneficiary.triggerTerritoryFeud(world, npcs, p.encroachedEstateId, p.x0 + (p.w >> 1), p.y0 + (p.h >> 1), log);
            }
            if (world.ensureEstateConnectivity) world.ensureEstateConnectivity(est.id);
          }
        } else {
          const prevEst = (beneficiary.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(beneficiary.homeRoomId) : 0;
          const newEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(interiorTile.roomId) : 0;
          beneficiary.houseX = inX;
          beneficiary.houseY = inY;
          beneficiary.homeRoomId = interiorTile.roomId;
          beneficiary.homeX = p.x0 + (p.w >> 1);
          beneficiary.homeY = p.y0 + (p.h >> 1);
          beneficiary.savedHomeShells = null;
          beneficiary._savedEstateSig = '';
          beneficiary.bedX = -1;
          beneficiary.bedY = -1;
          beneficiary.syncHomeRoom(world);
          if (world.stampResidentialBedsInRoom) {
            world.stampResidentialBedsInRoom(interiorTile.roomId, 1, beneficiary);
          }
          if (beneficiary.adjustFun) beneficiary.adjustFun(5);
          if (p.encroachedResource && newEstId > 0) {
            const newEstObj = world.getEstateById ? world.getEstateById(newEstId) : null;
            if (newEstObj) newEstObj.encroachedResource = true;
            if (world.estateHistory && world.estateHistory[newEstId]) {
              world.estateHistory[newEstId].encroachedResource = true;
            }
          }
          if (prevEst > 0 && prevEst !== newEstId && world.releaseVacatedEstateIfEmpty) {
            world.releaseVacatedEstateIfEmpty(prevEst, npcs, log);
          }
          if (p.upsizeFromEstateId > 0 && p.upsizeFromEstateId !== newEstId && p.upsizeFromEstateId !== prevEst && world.releaseVacatedEstateIfEmpty) {
            world.releaseVacatedEstateIfEmpty(p.upsizeFromEstateId, npcs, log);
          }
          if (newEstId > 0 && world.ensureEstateConnectivity) {
            world.ensureEstateConnectivity(newEstId);
          }

          // Move bonded partner & children into the completed family home
          for (let i = 0; i < npcs.length; i++) {
            const fam = npcs[i];
            if (!fam || fam.isOffMapOrOut(world) || fam.isExiled || fam === beneficiary) continue;
            const isMyChild = fam.getStage() === 'Child' && fam.parentIds &&
                              (fam.parentIds[0] === beneficiary.id || fam.parentIds[1] === beneficiary.id);
            const isPartner = isSameHomeProject(fam.homeProject, p) || (fam.getStage() !== 'Child' && fam.homeRoomId === 0 && beneficiary.getTrust(fam.id) >= 0.38);
            if (isMyChild || isPartner) {
              if (fam.adjustFun) fam.adjustFun(3);
              const famPrevEst = (fam.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(fam.homeRoomId) : 0;
              fam.houseX = inX;
              fam.houseY = inY;
              fam.homeRoomId = interiorTile.roomId;
              fam.homeX = beneficiary.homeX;
              fam.homeY = beneficiary.homeY;
              fam.savedHomeShells = null;
              fam._savedEstateSig = '';
              fam.bedX = -1;
              fam.bedY = -1;
              fam.syncHomeRoom(world);
              if (famPrevEst > 0 && famPrevEst !== newEstId && world.releaseVacatedEstateIfEmpty) {
                world.releaseVacatedEstateIfEmpty(famPrevEst, npcs);
              }
              if (isSameHomeProject(fam.homeProject, p)) fam.homeProject = null;
            }
          }

          if (!beneficiary.milestones.home) beneficiary.milestones.home = true;
          if (p.useStone && !this.milestones.masonry) this.milestones.masonry = true;
          beneficiary.prideTimer = 280;
          beneficiary.addJournal(world, `Built a ${p.styleName.toLowerCase()}`);
          this.action = beneficiary === this ? `Completed ${p.styleName}!` : `Built ${beneficiary.name}'s ${p.styleName}!`;
          beneficiary.say(`Our ${p.styleName.toLowerCase()} is roofed and dry!`, 'eureka', true, 'Our new home is roofed and dry!');
          if (typeof log === 'function') {
            log(
              beneficiary === this
                ? `${this.name} completed an enclosed ${p.styleName} at (${p.x0},${p.y0})!`
                : `${this.name} (Mason) completed ${beneficiary.name}'s ${p.styleName} at (${p.x0},${p.y0})!`,
              'build',
              { pos: [p.x0, p.y0], npcId: beneficiary.id }
            );
          }
        }
      }
      clearJobFromAll();
      this.moveCooldown = (world.day <= 3 && !p.useStone && !p.isAnnex) ? 2 : 4;
      return true;
    }

    // Gather wall material (1 stone or 1 wood per wall segment; check staged site materials FIRST!)
    if (p.isRepair && !p.useStone && this.inventory.stone >= 1) {
      p.useStone = true;
    }
    let matName = p.useStone ? 'stone' : 'wood';
    if (this.inventory[matName] < 1) {
      this.consumeStagedSiteMaterial(p, matName);
    }
    if (this.inventory[matName] < 1) {
      if (this.freeCarrySpace() < 1 && this.inventory.berries > 2) this.inventory.berries = 2;
      if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, matName, 2, 24)) return true;
      if (this.trySalvageRuin(world, npcs, matName, log)) return true;
      const nodeType = p.useStone ? T.STONE_NODE : T.TREE;
      if (this.seekAndHarvest(world, nodeType, `Gathering ${matName} for ${p.styleName}`, log, false)) {
        return true;
      }
      if (p.isRepair && p.useStone) {
        p.useStone = false;
        matName = 'wood';
        if (this.inventory.wood < 1) this.consumeStagedSiteMaterial(p, 'wood');
        if (this.inventory.wood < 1) {
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
          return this.seekAndHarvest(world, T.TREE, `Cutting timber for ${p.styleName}`, log, false);
        }
      } else {
        if (world.logTaskBlocked) world.logTaskBlocked(this, `build ${p.styleName} wall`, 'no_materials', `missing ${matName} in depot or site`, [targetX, targetY]);
        return false;
      }
    }

    // Step off target wall tile if standing directly on it (preferring a non-perimeter interior/exterior tile!)
    if (this.x === targetX && this.y === targetY) {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < 8; i++) {
          const nx = this.x + DIRS_8[i][0];
          const ny = this.y + DIRS_8[i][1];
          if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
          if (pass === 0) {
            const onPerim = (nx >= p.x0 && nx < p.x0 + p.w && ny >= p.y0 && ny < p.y0 + p.h) &&
                            (nx === p.x0 || nx === p.x0 + p.w - 1 || ny === p.y0 || ny === p.y0 + p.h - 1);
            if (onPerim) continue;
          }
          this.commitFootstep(world, nx, ny, 1);
          this.action = `Stepping clear to lay ${p.styleName} wall`;
          return true;
        }
      }
      this.stepToSafeNeighbor(world);
      return true;
    }

    if (bestD === 1) {
      // Ensure no other NPC is currently standing on targetX, targetY
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (o && !o.isOffMapOrOut(world) && o.x === targetX && o.y === targetY) {
          o.stepToSafeNeighbor(world);
        }
      }
      if (this.wouldTrapAnyone(world, targetX, targetY)) {
        this.homeProject = null;
        return false;
      }

      if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(targetX, targetY)) {
        if (this.checkCrimeSceneDiscovery && this.checkCrimeSceneDiscovery(world, npcs, log)) return true;
        this.homeProject = null;
        return false;
      }
      if (!p.isRepair && isTileProtectedFromProject(targetX, targetY)) {
        return cancelHomeProject();
      }
      if (Sim.isAnyDoorTile(world.grid[targetY][targetX].type)) {
        p.lastProgressTick = world.tickCount;
        return true;
      }
      const wallDef = p.useStone ? T.STONE_WALL : T.WOOD_WALL;
      world.setTile(targetX, targetY, wallDef, null, this);
      p.lastProgressTick = world.tickCount;
      if (p.useStone && this.hasTrait('master_mason')) {
        world.grid[targetY][targetX].integrity = Math.round(T.STONE_WALL.maxIntegrity * 1.35);
      }
      this.inventory[matName]--;
      p._unreachableHits = 0;
      this.action = `Building ${p.styleName} (${matName})`;
      if (p.useStone && !this.milestones.masonry) {
        this.milestones.masonry = true;
        this.say(Sim.pickBark(ESTATE_BARKS_STONE_WALL, this, world, 11), 'eureka', true);
      }
      this._didStationaryWork = true;
      this.moveCooldown = p.useStone ? 4 : ((world.day <= 3 && !p.isAnnex) ? 1 : 3);
      if (this.specialGuestId === 'bill_bobber' && this.moveCooldown > 1) {
        this.moveCooldown = Math.max(1, this.moveCooldown >> 1);
      }
      if (world.tickCount < (this.whetstoneBoostUntil || 0) && this.moveCooldown > 1) {
        this.moveCooldown = Math.max(1, this.moveCooldown - 1);
      }
      return true;
    }

    if (!this.moveAdjacentTo(world, targetX, targetY)) {
      const tgtT = world.inBounds(targetX, targetY) ? world.grid[targetY][targetX] : null;
      if (!tgtT || tgtT.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(targetX, targetY))) {
        if (world.removeConstructionJob && p.jobId) world.removeConstructionJob(p.jobId);
        this.homeProject = null;
        this.clearWorkErrand && this.clearWorkErrand('home_build');
        return false;
      }
      p._unreachableHits = (p._unreachableHits || 0) + 1;
      if (p._unreachableHits >= 2) {
        if (world.logTaskBlocked) world.logTaskBlocked(this, `build ${p.styleName} wall`, 'unreachable', 'cannot reach blueprint tile', [targetX, targetY]);
        this.homeProject = null;
        this.homePlanCooldown = 35;
      }
      return false;
    }
    this.action = `Walking to ${p.styleName} site`;
    return true;
  },

  maintainAndFurnishHome(world, npcs, log) {
    const T = Sim.CONFIG.TILES;
    if (this.isCommonfolk || this.isOffMapOrOut(world) || this.homeRoomId <= 0) return false;
    const _estGuard = world.getEstateByRoomId ? world.getEstateByRoomId(this.homeRoomId) : null;
    if (_estGuard && Sim.isCivicEstate(_estGuard)) return false;
    // v1.1.5: If an attached wing of our multi-room homestead lost walls/door to fire or rot, rebuild that wing first!
    if (!this.homeProject && this.savedHomeShells && this.savedHomeShells.length > 1) {
      if (this.tryStartDamagedHomeRepair(world, npcs, log)) {
        return this.workOnHomeProject(world, npcs, log);
      }
    }
    if (this.isErrandLockedToOther(world, 'home_furnish')) return false;
    const room = world.getRoomById(this.homeRoomId);
    if (!room) return false;
    const est = world.getEstateByRoomId ? world.getEstateByRoomId(this.homeRoomId) : null;
    if (!this.homeProject && est && (this.coins || 0) >= 12 &&
        this.tryRenovateHomeEstate && this.tryRenovateHomeEstate(world, npcs, log)) {
      return true;
    }
    const roomIds = (est && est.roomIds && est.roomIds.length > 0) ? est.roomIds : [this.homeRoomId];

    const canStoneEst = Boolean(est && (world.canEstateUseStoneWalls
      ? world.canEstateUseStoneWalls(est, this, npcs)
      : (est.roomCount >= 2 || this.isMasonOrCouncilor(world))));
    const useStone = canStoneEst && (this.wantsStone() || Boolean(est && est.roomCount >= 2) || this.isMasonOrCouncilor(world));
    let woodWallToUpgrade = null;
    let wornPartToPatch = null;
    let missingCorner = null;
    let hasHearth = false;
    let totalStores = 0;
    let estateWoodCrates = 0;
    let estateEmptyWoodCrates = 0;
    let estateIndoorStores = 0;
    let estateEmptyIndoorStores = 0;
    let totalBeds = 0;
    let hearthSpot = null;
    let hearthSpotScore = -9999;
    let storeSpot = null;
    let storeSpotScore = -9999;
    let bedSpot = null;
    let bedSpotScore = -9999;
    let floorToStoneSpot = null;
    let freeIndoorFloors = 0;

    let residents = 0;
    let unbeddedNpcId = this.id;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o.isOffMapOrOut(world) || !this.isInMyEstate(world, o.homeRoomId)) continue;
      residents++;
      if (!world.inBounds(o.bedX, o.bedY) || world.grid[o.bedY][o.bedX].type !== T.BED) {
        unbeddedNpcId = o.id;
      }
    }
    const desiredBeds = Math.min(4, Math.max(1, residents));
    const desiredStores = (est && est.larderRoomId > 0) ? 2 : 1;

    // Scan all rooms & walls across our multi-room estate!
    for (let ri = 0; ri < roomIds.length; ri++) {
      const rm = world.getRoomById(roomIds[ri]);
      if (!rm) continue;
      if (!missingCorner && rm.missingCornerX >= 0 && rm.missingCornerY >= 0) {
        missingCorner = { x: rm.missingCornerX, y: rm.missingCornerY };
      }

      const minY = Math.max(1, rm.minY - 1);
      const maxY = Math.min(world.h - 2, rm.maxY + 1);
      const minX = Math.max(1, rm.minX - 1);
      const maxX = Math.min(world.w - 2, rm.maxX + 1);

      let rmFreeFloors = 0;
      let rmProps = 0;
      let rmHasFrontDoor = false;
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const pt = world.grid[py][px];
          if (!pt) continue;
          if (pt.isIndoors && pt.roomId === rm.id) {
            if (pt.type === T.BED || pt.type === T.HEARTH || pt.type.isStorage ||
                (world.isSpecialistPropTile && world.isSpecialistPropTile(pt.type))) {
              rmProps++;
            }
          } else if (Sim.isAnyDoorTile(pt.type) && pt.doorRoomId === rm.id && (!pt.doorRoomIdB || pt.doorRoomIdB === 0)) {
            rmHasFrontDoor = true;
          }
        }
      }
      const rmHasBlood = !this.hasTrait('bloodthirsty') && Boolean(world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(rm.id));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const t = world.grid[y][x];
          if (t.isIndoors && t.roomId === rm.id) {
            if (t.type === T.HEARTH) hasHearth = true;
            else if (t.type.isStorage) {
              totalStores++;
              if (t.type === T.WOOD_CRATE || t.type === T.STONE_GRANARY) {
                estateIndoorStores++;
                const isEmpty = Boolean(t.storage && (world.getStorageUsed ? world.getStorageUsed(t.storage) : 0) <= 0);
                if (isEmpty) estateEmptyIndoorStores++;
                if (t.type === T.WOOD_CRATE) {
                  estateWoodCrates++;
                  if (isEmpty) estateEmptyWoodCrates++;
                }
              }
            }
            else if (t.type === T.BED) totalBeds++;

            const isBareOrFloor = (t.type === T.GRASS || t.type === T.DIRT || t.type === T.ASH ||
                                   t.type === T.WOOD_FLOOR || t.type === T.STONE_FLOOR);
            if (isBareOrFloor) {
              freeIndoorFloors++;
              rmFreeFloors++;
              if (!rmHasBlood && !this.isTargetBlacklisted(world, x, y)) {
                if (useStone && est && est.roomCount >= 2 && est.woodWalls === 0 && t.type !== T.STONE_FLOOR && !floorToStoneSpot) {
                  floorToStoneSpot = { x, y };
                }
                if (!this.blocksAnyDoorway(world, x, y)) {
                  const adjWalls = world.countAdjacentWalls(x, y);
                  let nearHearthOrStation = false;
                  for (let hk = 0; hk < 4; hk++) {
                    const hx = x + DIRS_4[hk][0];
                    const hy = y + DIRS_4[hk][1];
                    if (!world.inBounds(hx, hy)) continue;
                    const htp = world.grid[hy][hx].type;
                    if (htp === T.HEARTH || (world.isSpecialistPropTile && world.isSpecialistPropTile(htp))) {
                      nearHearthOrStation = true;
                      break;
                    }
                  }
                  let nearDoor2 = false;
                  for (let dy2 = -2; dy2 <= 2 && !nearDoor2; dy2++) {
                    for (let dx2 = -2; dx2 <= 2; dx2++) {
                      if (Math.abs(dx2) + Math.abs(dy2) > 2) continue;
                      const dnx = x + dx2;
                      const dny = y + dy2;
                      if (world.inBounds(dnx, dny) && Sim.isAnyDoorTile(world.grid[dny][dnx].type)) {
                        nearDoor2 = true;
                        break;
                      }
                    }
                  }
                  const furnSpread = world.getRoomFurnitureSpreadScore ? world.getRoomFurnitureSpreadScore(rm.id, x, y) : 0;
                  if (rm.role === 'hearth' && this.isValidHearthBuildSpot(world, x, y)) {
                    const isExtNorth = (y < 2 || !world.grid[y - 2][x].isIndoors);
                    const nonCorner = (x > rm.minX && x < rm.maxX) ? 6 : 0;
                    const centerBias = Math.max(0, 12 - Math.abs(x - rm.cx) * 3);
                    const hSc = 30 + (isExtNorth ? 16 : 8) + nonCorner +
                      centerBias - (nearDoor2 ? 12 : -6) - (nearHearthOrStation ? 8 : 0) + furnSpread;
                    if (hSc > hearthSpotScore) {
                      hearthSpotScore = hSc;
                      hearthSpot = { x, y, relocateTo: null };
                    }
                  }
                  if ((rm.role === 'larder' || (!est || est.larderRoomId === 0 || roomIds.length > 1)) &&
                      this.canPlaceInteriorPropAt(world, x, y, true)) {
                    const sSc = (rm.role === 'larder' ? 35 : (roomIds.length > 1 && rmHasFrontDoor ? -8 : 5)) +
                      (adjWalls >= 2 ? 16 : (adjWalls === 1 ? 12 : -6)) +
                      (nearHearthOrStation ? -14 : 10) - rmProps * 8 + furnSpread;
                    if (sSc > storeSpotScore) {
                      storeSpotScore = sSc;
                      storeSpot = { x, y };
                    }
                  }
                  const bedFloorReserve = (residents >= 2 && totalBeds < 2) ? 2 : 4;
                  const nearHearthCheb = Boolean(world.hasTileTypeWithinChebyshev && world.hasTileTypeWithinChebyshev(x, y, T.HEARTH, 1));
                  if (!nearHearthCheb && rmFreeFloors >= 1 && this.canPlaceInteriorPropAt(world, x, y, false, bedFloorReserve) &&
                      (adjWalls >= 1 || (residents >= 2 && totalBeds < 2))) {
                    let pairAdj = 0;
                    if (totalBeds > 0 && world.resolveBedOrientation) {
                      const cOrient = world.resolveBedOrientation(x, y);
                      const cVert = (cOrient === 'N' || cOrient === 'S');
                      for (let byP = rm.minY; byP <= rm.maxY; byP++) {
                        for (let bxP = rm.minX; bxP <= rm.maxX; bxP++) {
                          if (bxP === x && byP === y) continue;
                          const btP = world.grid[byP][bxP];
                          if (!btP || btP.type !== T.BED) continue;
                          const eOrient = btP.bedOrient || world.resolveBedOrientation(bxP, byP);
                          const eVert = (eOrient === 'N' || eOrient === 'S');
                          const md = Math.abs(bxP - x) + Math.abs(byP - y);
                          if (md === 2 && cVert === eVert && (bxP === x || byP === y)) pairAdj += 14;
                          else if (md === 1 && cVert === eVert) pairAdj += 2;
                          else if (md === 1 && cVert !== eVert) pairAdj -= 24;
                        }
                      }
                    }
                    const bSc = (rm.role === 'bedchamber' ? 35 : (rm.role === 'hearth' ? 8 : -10)) +
                      (roomIds.length > 1 && rmHasFrontDoor ? -8 : 0) +
                      (adjWalls >= 1 ? 8 : 0) + adjWalls * 4 +
                      (nearHearthOrStation ? -12 : 10) - rmProps * 6 + furnSpread + pairAdj;
                    if (bSc > bedSpotScore) {
                      bedSpotScore = bSc;
                      bedSpot = { x, y };
                    }
                  }
                }
              }
            }
          } else if ((t.type === T.WOOD_WALL || t.type === T.WOOD_DOOR) &&
                     (t.doorRoomId === rm.id || t.doorRoomIdB === rm.id || world.wallBordersSpecificRoom(x, y, rm.id))) {
            if (!this.isTargetBlacklisted(world, x, y)) {
              if (t.integrity < (t.type === T.WOOD_DOOR ? 98 : 88) && !wornPartToPatch &&
                  !(world.isTileInActiveConstructionSite && world.isTileInActiveConstructionSite(x, y, 0)) &&
                  world.tickCount >= (this._repairWoodworkCooldownUntil || 0)) {
                wornPartToPatch = { x, y };
              }
              if (useStone && t.type === T.WOOD_WALL && !woodWallToUpgrade) {
                woodWallToUpgrade = { x, y };
              }
            }
          }
        }
      }
    }

    // Celebrate Stone Manor completion once all multi-room walls are upgraded to fireproof stone!
    if (est && est.isStoneManor && world._announcedManors && !world._announcedManors[est.id]) {
      world._announcedManors[est.id] = 1;
      if (Sim.Meta) {
        Sim.Meta.discover('wonder_stone_manor', { world });
        Sim.Meta.incrementStat('manorsBuilt', 1);
      }
      this.prideTimer = 420;
      this.addJournal(world, `Upgraded our homestead into a ${est.roomCount}-room Stone Manor!`);
      this.say(`Behold our ${est.roomCount}-room Stone Manor—not bad for dirt-floor dropouts!`, 'eureka', true, 'Completed a multi-room Stone Manor!');
      if (Sim.Logger) {
        Sim.Logger.record('ESTATE_EXPAND', `${this.name} completed a ${est.roomCount}-room Stone Manor (Estate #${est.id})`, {
          subtype: 'stone_manor',
          owner: this.name,
          ownerId: this.id,
          estateId: est.id,
          roomCount: est.roomCount,
          stoneWalls: est.stoneWalls,
          pos: [this.houseX, this.houseY]
        }, world);
      }
      if (typeof log === 'function') {
        log(`STONE MANOR! ${this.name}'s household completed a prestigious ${est.roomCount}-room Stone Manor!`, 'build', { pos: [this.houseX, this.houseY], npcId: this.id });
      }
    }

    // 0. Seal any missing outer corner post across the estate (Mason-only wall construction)!
    if (this.calling === 'Mason' && missingCorner && world.inBounds(missingCorner.x, missingCorner.y)) {
      const cx = missingCorner.x;
      const cy = missingCorner.y;
      const ct = world.grid[cy][cx];
      if (!Sim.isSolidWallTile(ct.type) && !Sim.isAnyDoorTile(ct.type) && !ct.onFire && ct.type !== T.WATER) {
        const mat = useStone ? 'stone' : 'wood';
        if (this.inventory[mat] < 1) {
          if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries--;
          if (this.trySalvageRuin(world, npcs, mat, log)) return true;
          return this.seekAndHarvest(world, useStone ? T.STONE_NODE : T.TREE, `Gathering ${mat} for room corner`, log, false);
        }
        if (this.x === cx && this.y === cy) {
          this.stepToSafeNeighbor(world);
          return true;
        }
        const cd = Math.abs(cx - this.x) + Math.abs(cy - this.y);
        if (cd === 1) {
          world.setTile(cx, cy, useStone ? T.STONE_WALL : T.WOOD_WALL, null, this);
          this.inventory[mat]--;
          this.action = 'Sealed cottage corner post!';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.moveAdjacentTo(world, cx, cy)) {
          this.action = 'Heading to seal corner post';
          return true;
        }
      }
    }

    // 1. Urgent Winter/Autumn Hearth First: ensure the estate has a safe south-facing north-wall Stone Hearth!
    let furnishSpot = hearthSpot ||
      ((storeSpot && this.isValidHearthBuildSpot(world, storeSpot.x, storeSpot.y)) ? storeSpot : null);
    if (!hasHearth && !furnishSpot && room && world.findBestNorthWallHearthSlot) {
      furnishSpot = world.findBestNorthWallHearthSlot(room, {
        allowRelocateProp: true,
        isBlocked: (tx, ty) => this.isTargetBlacklisted(world, tx, ty)
      });
    }
    const urgentWinterHearth = !hasHearth && room.size >= 4 && freeIndoorFloors >= 2 && furnishSpot &&
                               (world.season === 'Autumn' || world.season === 'Winter' || world.ambientTemp < 10);

    if (!hasHearth && room.size >= 4 && freeIndoorFloors >= 2 && furnishSpot &&
        (urgentWinterHearth || this.memory.fireFear >= 0.22 || this.memory.coldFear >= 0.18 || useStone || this.dna.industriousness > 0.42)) {
      if (this.inventory.stone < 2 || this.inventory.wood < 1) {
        this.commitWorkErrand(world, 'home_furnish', 90);
        if (this.freeCarrySpace() < 2 && this.inventory.berries > 1) this.inventory.berries = 1;
        if (this.inventory.stone < 2) {
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 2 - this.inventory.stone, 22)) return true;
          if (this.trySalvageRuin(world, npcs, 'stone', log)) return true;
          return this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for indoor hearth', log, false);
        }
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
        if (this.trySalvageRuin(world, npcs, 'wood', log)) return true;
        return this.seekAndHarvest(world, T.TREE, 'Cutting kindling for indoor hearth', log, false);
      }

      if (this.x === furnishSpot.x && this.y === furnishSpot.y) {
        this.stepToSafeNeighbor(world);
        return true;
      }
      const d = Math.abs(furnishSpot.x - this.x) + Math.abs(furnishSpot.y - this.y);
      if (d <= 1) {
        const isRelocating = Boolean(furnishSpot.relocateTo && world.relocateIndoorPropTile);
        if ((!isRelocating && !this.canPlaceInteriorPropAt(world, furnishSpot.x, furnishSpot.y, true)) ||
            this.wouldTrapAnyone(world, furnishSpot.x, furnishSpot.y)) {
          this.blacklistTarget(world, furnishSpot.x, furnishSpot.y, 120);
          return false;
        }
        if (!this.wouldTrapAnyone(world, furnishSpot.x, furnishSpot.y)) {
          if (isRelocating) {
            world.relocateIndoorPropTile(furnishSpot.x, furnishSpot.y, furnishSpot.relocateTo.x, furnishSpot.relocateTo.y);
          }
          world.setTile(furnishSpot.x, furnishSpot.y, T.HEARTH, null, this);
          this.inventory.stone -= 2;
          this.inventory.wood -= 1;
          this.clearWorkErrand('home_furnish');
          if (this.clearTaskCommit) this.clearTaskCommit('build_hearth');
          this.action = 'Built indoor Stone Hearth!';
          if (!this.milestones.hearth) {
            this.milestones.hearth = true;
            this.addJournal(world, 'Built an indoor stone hearth');
            this.say('Safe stone hearth—warm cabin without burning the walls!', 'eureka', true);
            if (typeof log === 'function') {
              log(`${this.name} built an indoor Stone Hearth inside Room #${this.homeRoomId} at (${furnishSpot.x},${furnishSpot.y})!`, 'build', { pos: [furnishSpot.x, furnishSpot.y], npcId: this.id });
            }
          }
          this._didStationaryWork = true;
          this.moveCooldown = 5;
          return true;
        }
      } else {
        // v1.2.2: Path to a validated orthogonal interior stand tile (never diagonal-pace beside the hearth slot!)
        const stand = this.findHearthStandTile(world, furnishSpot.x, furnishSpot.y);
        if (!stand || !this.moveToward(world, stand.x, stand.y)) {
          this.blacklistTarget(world, furnishSpot.x, furnishSpot.y, 24 * Sim.CONFIG.TICKS_PER_HOUR);
          return false;
        }
        this.commitWorkErrand(world, 'home_furnish', 90, 'build_hearth', furnishSpot.x, furnishSpot.y);
        if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'build_hearth', 75, 'Heading home to build hearth');
        this.action = 'Heading home to build hearth';
        return true;
      }
    }

    // 1b. v1.1.1 Preventive Cottage Maintenance FIRST: Masons patch worn wood walls & doorways BEFORE beds/storage so cottages never rot open!
    if (this.calling === 'Mason' && wornPartToPatch) {
      if (useStone && world.grid[wornPartToPatch.y][wornPartToPatch.x].type === T.WOOD_WALL && this.inventory.stone >= 1) {
        const d = Math.abs(wornPartToPatch.x - this.x) + Math.abs(wornPartToPatch.y - this.y);
        if (d <= 1) {
          world.setTile(wornPartToPatch.x, wornPartToPatch.y, T.STONE_WALL, null, this);
          this.inventory.stone--;
          this.clearWorkErrand('home_furnish');
          this.action = 'Reinforced worn wall in stone!';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.moveAdjacentTo(world, wornPartToPatch.x, wornPartToPatch.y)) {
          this.commitWorkErrand(world, 'home_furnish', 90);
          this.action = 'Heading to reinforce house wall';
          return true;
        }
        return false;
      }
      if (this.inventory.wood < 1) {
        this.commitWorkErrand(world, 'home_furnish', 90, 'repair_woodwork', wornPartToPatch.x, wornPartToPatch.y);
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 2) this.inventory.berries = 2;
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
        if (this.trySalvageRuin(world, npcs, 'wood', log)) return true;
        return this.seekAndHarvest(world, T.TREE, 'Cutting timber to repair home', log, false);
      }
      const d = Math.abs(wornPartToPatch.x - this.x) + Math.abs(wornPartToPatch.y - this.y);
      if (d <= 1) {
        const wt = world.grid[wornPartToPatch.y][wornPartToPatch.x];
        wt.integrity = Math.min(wt.type.maxIntegrity, wt.integrity + 62);
        this.inventory.wood--;
        this._repairWoodReservedUntil = 0;
        this.clearWorkErrand('home_furnish');
        this.action = 'Patched home woodwork';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (!this.moveAdjacentTo(world, wornPartToPatch.x, wornPartToPatch.y)) {
        this.blacklistTarget(world, wornPartToPatch.x, wornPartToPatch.y, 300);
        this._repairWoodworkCooldownUntil = world.tickCount + 300;
        this._repairWoodReservedUntil = 0;
        this.clearWorkErrand('home_furnish');
        return false;
      }
      this._repairWoodReservedUntil = world.tickCount + 90;
      this.commitWorkErrand(world, 'home_furnish', 90, 'repair_woodwork', wornPartToPatch.x, wornPartToPatch.y);
      this.action = 'Heading to repair home woodwork';
      return true;
    }

    // 2. v1.1.0 + v1.2.3 + v1.9.0a + v1.9.0d Interior Straw Beds: pre-validate non-door-blocking open floor tile & stamp _noBedSpaceUntil if full!
    const bedFloorReserve = (residents >= 2 && totalBeds < 2) ? 2 : 4;
    const bedCooldownActive = Boolean(est && world.tickCount < (est._noBedSpaceUntil || 0));
    if (totalBeds < desiredBeds && !bedSpot && !bedCooldownActive) {
      // Final check with accurate post-scan bedFloorReserve across all unbloodied estate rooms (strict hearth clearance!)
      let fbScore = -9999;
      for (let ri = 0; ri < roomIds.length; ri++) {
        const rm = world.getRoomById(roomIds[ri]);
        if (!rm) continue;
        const rmHasBlood = this.isRoomBloodiedForMe ? this.isRoomBloodiedForMe(world, rm.id) : (!this.hasTrait('bloodthirsty') && Boolean(world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(rm.id)));
        if (rmHasBlood) continue;
        for (let y = rm.minY; y <= rm.maxY; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (!t || !t.isIndoors || t.roomId !== rm.id || this.blocksAnyDoorway(world, x, y)) continue;
            if (this.isTargetBlacklisted(world, x, y)) continue;
            if (world.hasTileTypeWithinChebyshev && world.hasTileTypeWithinChebyshev(x, y, T.HEARTH, 1)) continue;
            if (this.canPlaceInteriorPropAt(world, x, y, false, bedFloorReserve)) {
              const sc = (world.countAdjacentWalls ? world.countAdjacentWalls(x, y) : 0) * 6 +
                (world.getRoomFurnitureSpreadScore ? world.getRoomFurnitureSpreadScore(rm.id, x, y) : 0);
              if (sc > fbScore) { fbScore = sc; bedSpot = { x, y }; }
            }
          }
        }
      }
      if (!bedSpot) {
        if (est) est._noBedSpaceUntil = world.tickCount + 840;
        if (this._errandDomain === 'home_furnish' && this._errandStruct === 'build_bed') {
          this.clearWorkErrand('home_furnish');
        }
      }
    }
    if (totalBeds < desiredBeds && !bedCooldownActive && bedSpot &&
        this.canPlaceInteriorPropAt(world, bedSpot.x, bedSpot.y, false, bedFloorReserve)) {
      const bedCost = 1;
      const reserveMargin = (world.season === 'Autumn' || world.season === 'Winter' || this.memory.coldFear > 0.35) ? 1 : 0;
      const holdingBedBuild = this._errandDomain === 'home_furnish' && this._errandStruct === 'build_bed' && world.tickCount < this._errandUntil;
      if (holdingBedBuild && world.inBounds(this._errandSpotX, this._errandSpotY) && !this.isTargetBlacklisted(world, this._errandSpotX, this._errandSpotY)) {
        const bRmId = world.grid[this._errandSpotY][this._errandSpotX].roomId;
        const bRmBlood = !this.hasTrait('bloodthirsty') && !this.hasTrait('cold_blooded') && Boolean(bRmId > 0 && world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(bRmId));
        if (!bRmBlood && this.canPlaceInteriorPropAt(world, this._errandSpotX, this._errandSpotY, false, bedFloorReserve)) {
          bedSpot = { x: this._errandSpotX, y: this._errandSpotY };
        }
      }
      const requiredWood = (holdingBedBuild && this.inventory.wood >= bedCost) ? bedCost : (bedCost + reserveMargin);
      if (this.inventory.wood < requiredWood) {
        this.commitWorkErrand(world, 'home_furnish', 110, 'build_bed', bedSpot.x, bedSpot.y);
        if (this.freeCarrySpace() < requiredWood && this.inventory.berries > 2) this.inventory.berries = 2;
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
        if (this.trySalvageRuin(world, npcs, 'wood', log)) return true;
        return this.seekAndHarvest(world, T.TREE, 'Cutting timber for indoor bed', log, false);
      }
      const bd = Math.abs(bedSpot.x - this.x) + Math.abs(bedSpot.y - this.y);
      if (bd <= 1) {
        if (!this.canPlaceInteriorPropAt(world, bedSpot.x, bedSpot.y, false, bedFloorReserve) ||
            (world.hasTileTypeWithinChebyshev && world.hasTileTypeWithinChebyshev(bedSpot.x, bedSpot.y, T.HEARTH, 1))) {
          this.blacklistTarget(world, bedSpot.x, bedSpot.y, 120);
          this.clearWorkErrand('home_furnish');
          return false;
        }
        world.setTile(bedSpot.x, bedSpot.y, T.BED, null, this);
        const bt = world.grid[bedSpot.y][bedSpot.x];
        bt.bedOwnerId = unbeddedNpcId;
        bt.bedOrient = world.resolveBedOrientation ? world.resolveBedOrientation(bedSpot.x, bedSpot.y) : 'N';
        if (unbeddedNpcId === this.id) {
          this.bedX = bedSpot.x;
          this.bedY = bedSpot.y;
        }
        this.inventory.wood -= bedCost;
        this.clearWorkErrand('home_furnish');
        world.stats.bedsBuilt = (world.stats.bedsBuilt || 0) + 1;
        this.action = 'Built indoor Straw Bed!';
        this._didStationaryWork = true;
        if (totalBeds === 0) {
          this.say('Warm straw bunk inside—no more sleeping on bare earth!', 'eureka', false, 'Built an indoor straw bed!');
        }
        this.moveCooldown = 3;
        return true;
      }
      if (!this.moveToward(world, bedSpot.x, bedSpot.y)) {
        this.blacklistTarget(world, bedSpot.x, bedSpot.y, 12 * Sim.CONFIG.TICKS_PER_HOUR);
        this.clearWorkErrand('home_furnish');
        return false;
      }
      this.commitWorkErrand(world, 'home_furnish', 110, 'build_bed', bedSpot.x, bedSpot.y);
      this.action = 'Heading home to build bed';
      return true;
    }

    // 3. v1.1.7 Homeowner Wall-Mounted Porch Lantern: hang an exterior lantern beside our front door (1 wood, 0 path obstruction!)
    if (world.porchLanternGrid) {
      let hasPorchLantern = false;
      let snuffedPorchWall = null;
      let candidatePorchWall = null;
      let bestPorchD = 999;

      for (let ri = 0; ri < roomIds.length; ri++) {
        const rm = world.getRoomById(roomIds[ri]);
        if (!rm) continue;
        const minY = Math.max(1, rm.minY - 1);
        const maxY = Math.min(world.h - 2, rm.maxY + 1);
        const minX = Math.max(1, rm.minX - 1);
        const maxX = Math.min(world.w - 2, rm.maxX + 1);

        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const t = world.grid[y][x];
            const idx = y * world.w + x;
            if (Sim.isWallTile(t.type) && world.porchLanternGrid[idx] > 0) {
              if (world.structureEstateGrid[idx] === (est ? est.id : 0) || world.wallBordersSpecificRoom(x, y, rm.id)) {
                hasPorchLantern = true;
                if (world.porchLanternGrid[idx] === 2 && (world.isExteriorLampHours && world.isExteriorLampHours())) {
                  snuffedPorchWall = { x, y };
                }
              }
            }
          }
        }

        if (!hasPorchLantern) {
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const dt = world.grid[y][x];
              // Exterior front door of this estate (not an interior partition door!)
              if (!Sim.isHouseDoorTile(dt.type) || dt.doorRoomId !== rm.id || dt.doorRoomIdB > 0) continue;
              for (let k = 0; k < 4; k++) {
                const wx = x + DIRS_4[k][0];
                const wy = y + DIRS_4[k][1];
                if (!world.inBounds(wx, wy)) continue;
                const wt = world.grid[wy][wx];
                if (!Sim.isSolidWallTile(wt.type) || wt.onFire) continue;
                // Must border at least 1 outdoor non-barrier tile so the lantern hangs on an exterior facade
                let facesOutdoors = false;
                for (let m = 0; m < 4; m++) {
                  const ox = wx + DIRS_4[m][0];
                  const oy = wy + DIRS_4[m][1];
                  if (world.inBounds(ox, oy)) {
                    const ot = world.grid[oy][ox];
                    if (!ot.isIndoors && !world.isEnclosureBarrier(ot.type) && ot.type !== T.WATER) {
                      facesOutdoors = true;
                      break;
                    }
                  }
                }
                if (!facesOutdoors) continue;
                const d = Math.abs(wx - this.x) + Math.abs(wy - this.y);
                if (d < bestPorchD) {
                  bestPorchD = d;
                  candidatePorchWall = { x: wx, y: wy };
                }
              }
            }
          }
        }
      }

      if (snuffedPorchWall) {
        const sd = Math.abs(snuffedPorchWall.x - this.x) + Math.abs(snuffedPorchWall.y - this.y);
        if (sd <= 1) {
          world.relightLampAt(snuffedPorchWall.x, snuffedPorchWall.y);
          this.clearWorkErrand('home_furnish');
          this.action = 'Relit snuffed porch lantern!';
          this.say('Someone snuffed our porch lantern—lighting it again!', 'danger', false);
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.moveAdjacentTo(world, snuffedPorchWall.x, snuffedPorchWall.y)) {
          this.commitWorkErrand(world, 'home_furnish', 60);
          this.action = 'Heading to relight porch lantern';
          return true;
        }
      } else if (!hasPorchLantern && candidatePorchWall) {
        const pIdxCheck = candidatePorchWall.y * world.w + candidatePorchWall.x;
        const pRmEnclosed = world.structureEstateGrid && world.structureEstateGrid[pIdxCheck] > 0;
        if (!pRmEnclosed) {
          candidatePorchWall = null;
        }
      }
      if (!snuffedPorchWall && !hasPorchLantern && candidatePorchWall) {
        if (this.inventory.wood < 1) {
          this.commitWorkErrand(world, 'home_furnish', 90);
          if (this.freeCarrySpace() < 1 && this.inventory.berries > 2) this.inventory.berries = 2;
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
          if (this.trySalvageRuin(world, npcs, 'wood', log)) return true;
          return this.seekAndHarvest(world, T.TREE, 'Cutting bracket timber for porch lantern', log, false);
        }
        const pd = Math.abs(candidatePorchWall.x - this.x) + Math.abs(candidatePorchWall.y - this.y);
        if (pd <= 1) {
          world.mountPorchLantern(candidatePorchWall.x, candidatePorchWall.y, this);
          this.inventory.wood--;
          this.clearWorkErrand('home_furnish');
          this.action = 'Hung exterior Porch Lantern!';
          this._didStationaryWork = true;
          this.say('Hung a lantern beside our door to light the stoop after dusk!', 'eureka', false, 'Hung a porch lantern by the front door!');
          if (typeof log === 'function') {
            log(`${this.name} hung a warm Porch Lantern beside their homestead door at (${candidatePorchWall.x},${candidatePorchWall.y}).`, 'build', { pos: [candidatePorchWall.x, candidatePorchWall.y], npcId: this.id });
          }
          this.moveCooldown = 3;
          return true;
        }
        if (!this.moveAdjacentTo(world, candidatePorchWall.x, candidatePorchWall.y)) return false;
        this.commitWorkErrand(world, 'home_furnish', 90);
        this.action = 'Heading home to hang porch lantern';
        return true;
      }
    }

    // 4. Furnish home / Larder Annex with dry indoor family storage (Wood Crate or Stone Granary)
    if (totalStores < desiredStores && freeIndoorFloors >= 2 && storeSpot &&
        (this.dna.industriousness > 0.36 || this.memory.spoilAwareness >= 0.25 || world.season === 'Autumn' || (est && est.larderRoomId > 0))) {
      const buildGranary = useStone && (this.memory.spoilAwareness >= 0.45 || (est && est.roomCount >= 2));
      // v2.9.5 / v2.9.6g: Unified hard cap on indoor storage per estate (WOOD_CRATE + STONE_GRANARY <= 2, skip if any empty store exists inside)
      if (estateIndoorStores >= 2 || estateEmptyIndoorStores > 0) {
        // skip duplicate/unneeded indoor crate or granary
      } else {
      const sType = buildGranary ? T.STONE_GRANARY : T.WOOD_CRATE;
      const sMat = buildGranary ? 'stone' : 'wood';
      const sCost = buildGranary ? 3 : 2;

      if (this.inventory[sMat] < sCost) {
        this.commitWorkErrand(world, 'home_furnish', 90);
        if (this.freeCarrySpace() < sCost && this.inventory.berries > 2) this.inventory.berries = 2;
        const nodeT = sMat === 'stone' ? T.STONE_NODE : T.TREE;
        return this.seekAndHarvest(world, nodeT, `Gathering ${sMat} for home ${sType.name}`, log, false);
      }

      const d = Math.abs(storeSpot.x - this.x) + Math.abs(storeSpot.y - this.y);
      if (d <= 1 && !(this.x === storeSpot.x && this.y === storeSpot.y)) {
        if (!this.canPlaceInteriorPropAt(world, storeSpot.x, storeSpot.y, true)) {
          this.blacklistTarget(world, storeSpot.x, storeSpot.y, 120);
          this.clearWorkErrand('home_furnish');
          return false;
        }
        world.setTile(storeSpot.x, storeSpot.y, sType, null, this);
        const st = world.grid[storeSpot.y][storeSpot.x].storage;
        if (st) {
          st.ownerId = this.id;
          st.estateId = est ? est.id : (world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0);
          st.isEstateLarder = true;
          st.campX = this.houseX;
          st.campY = this.houseY;
        }
        this.inventory[sMat] -= sCost;
        this.clearWorkErrand('home_furnish');
        this.action = `Placed indoor ${sType.name}!`;
        this._didStationaryWork = true;
        this.say('Dry indoor pantry—rain will never spoil our food!', 'eureka', true);
        if (typeof log === 'function') {
          log(`${this.name} built an indoor ${sType.name} inside their home at (${storeSpot.x},${storeSpot.y}).`, 'build', { pos: [storeSpot.x, storeSpot.y], npcId: this.id });
        }
        this.moveCooldown = 4;
        return true;
      }
      if (this.x === storeSpot.x && this.y === storeSpot.y) {
        this.stepToSafeNeighbor(world);
        return true;
      }
      if (!this.moveAdjacentTo(world, storeSpot.x, storeSpot.y)) return false;
      this.commitWorkErrand(world, 'home_furnish', 90);
      this.action = 'Heading home to add storage';
      return true;
      }
    }

    // 5. v1.1.0 Multi-Room Annexation: expand established cottages into 2-3 Room Homesteads (Bedchamber & Larder wings)!
    const mStFood = world.stats || {};
    const mStoredEdible = (mStFood.storedBerries || 0) + (mStFood.storedRations || 0) + (mStFood.storedGrain || 0) + (mStFood.storedSmokedMeat || 0) + (mStFood.storedSmokedFish || 0);
    let mLivePop = 0;
    if (npcs) {
      for (let pi = 0; pi < npcs.length; pi++) {
        const pn = npcs[pi];
        if (pn && pn.alive && !pn.isOffMap && !pn.isExiled) mLivePop++;
      }
    }
    const mStoredPerCap = mStoredEdible / Math.max(1, mLivePop);
    const mLowAutumnFood = world.season === 'Autumn' && mStoredPerCap < 6.0 &&
      ((this.situation && typeof this.situation.campFoodPerPerson === 'number') ? this.situation.campFoodPerPerson : mStoredPerCap) < 6.0;
    const estRingM = (est && world.getEstateRingInfo) ? world.getEstateRingInfo(est) : null;
    const estMaxRoomsM = estRingM ? estRingM.maxRooms : 3;
    if (this.getStage() === 'Adult' && !this.homeProject && this.annexCooldown <= 0 &&
        est && est.roomCount < estMaxRoomsM && world.season !== 'Winter' && !mLowAutumnFood && this.hunger > 52 && this.warmth > 48) {
      if (this.planAnnexWingProject(world, npcs, log)) {
        this.clearWorkErrand('home_furnish');
        return this.workOnHomeProject(world, npcs, log);
      }
    } else if (this.getStage() === 'Adult' && !this.homeProject && est && estRingM && estRingM.ring === 'inner' &&
        est.roomCount >= estMaxRoomsM && world.season !== 'Winter' && !mLowAutumnFood && this.hunger > 52 && this.warmth > 48 &&
        (this.hasTrait('turf_builder') || this.isMasonOrCouncilor(world) || Boolean(this.geniusRole)) &&
        (((this.inventory.wood || 0) + (this.inventory.stone || 0) >= 4) || (world.civicMarks || 0) >= 60)) {
      const center = world.getVillageCenter ? world.getVillageCenter() : { x: this.x, y: this.y };
      this.planHomeProject(world, npcs, center, log, { forceOuterFrontier: true, isUpsize: true, upsizeFromEstateId: est.id });
      if (this.homeProject) {
        this.clearWorkErrand('home_furnish');
        return this.workOnHomeProject(world, npcs, log);
      }
    }

    // 6. Retrofit wooden estate walls into fireproof Stone Manor walls (Mason-only construction)!
    if (this.calling === 'Mason' && useStone && woodWallToUpgrade && !mLowAutumnFood) {
      if (this.inventory.stone < 1) {
        this.commitWorkErrand(world, 'home_furnish', 90);
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 2) this.inventory.berries = 2;
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 1, 22)) return true;
        if (this.trySalvageRuin(world, npcs, 'stone', log)) return true;
        return this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone to upgrade manor', log, false);
      }
      const d = Math.abs(woodWallToUpgrade.x - this.x) + Math.abs(woodWallToUpgrade.y - this.y);
      if (d <= 1) {
        if (Sim.isAnyDoorTile(world.grid[woodWallToUpgrade.y][woodWallToUpgrade.x].type)) return false;
        world.setTile(woodWallToUpgrade.x, woodWallToUpgrade.y, T.STONE_WALL, null, this);
        if (this.hasTrait('master_mason')) {
          world.grid[woodWallToUpgrade.y][woodWallToUpgrade.x].integrity = Math.round(T.STONE_WALL.maxIntegrity * 1.35);
        }
        if (est && world.ensureEstateConnectivity) world.ensureEstateConnectivity(est.id);
        this.inventory.stone--;
        this.clearWorkErrand('home_furnish');
        this.action = 'Upgraded estate wall to stone!';
        if (!this.milestones.masonry) {
          this.milestones.masonry = true;
          this.say('Upgrading our homestead walls to solid stone!', 'eureka', true);
          if (typeof log === 'function') {
            log(`${this.name} started retrofitting their homestead walls into fireproof stone!`, 'build', { pos: [this.x, this.y], npcId: this.id });
          }
        }
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      if (!this.moveAdjacentTo(world, woodWallToUpgrade.x, woodWallToUpgrade.y)) return false;
      this.commitWorkErrand(world, 'home_furnish', 90);
      this.action = 'Heading to upgrade house wall';
      return true;
    }

    // 7. Pave multi-room Stone Manor interiors with fitted Manor Flagstone (Mason-only floor flagging)!
    if (this.calling === 'Mason' && useStone && floorToStoneSpot) {
      if (this.inventory.stone < 1) {
        this.commitWorkErrand(world, 'home_furnish', 90);
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 2) this.inventory.berries = 2;
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 1, 22)) return true;
        return this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying flagstones for manor floor', log, false);
      }
      const fd = Math.abs(floorToStoneSpot.x - this.x) + Math.abs(floorToStoneSpot.y - this.y);
      if (fd <= 1) {
        world.setTile(floorToStoneSpot.x, floorToStoneSpot.y, T.STONE_FLOOR, null, this);
        this.inventory.stone--;
        this.clearWorkErrand('home_furnish');
        this.action = 'Paving Stone Manor flagstones';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (!this.moveToward(world, floorToStoneSpot.x, floorToStoneSpot.y)) return false;
      this.commitWorkErrand(world, 'home_furnish', 90);
      this.action = 'Heading to pave manor floor';
      return true;
    }

    // 8. v1.1.7 Stone Manor Yard Braziers: upgrade yard Torch Posts to weather-proof Stone Braziers & add corner yard braziers (2 stone + 1 wood)!
    if (est && est.isStoneManor && world.lotEstateGrid) {
      let yardTorchUpgrade = null;
      let yardBrazierCount = 0;
      let cornerBrazierSpot = null;
      let bestCornerScore = -999;

      const lMinX = Math.max(2, est.lotMinX !== undefined ? est.lotMinX : est.minX - 2);
      const lMaxX = Math.min(world.w - 3, est.lotMaxX !== undefined ? est.lotMaxX : est.maxX + 2);
      const lMinY = Math.max(2, est.lotMinY !== undefined ? est.lotMinY : est.minY - 2);
      const lMaxY = Math.min(world.h - 3, est.lotMaxY !== undefined ? est.lotMaxY : est.maxY + 2);

      for (let y = lMinY; y <= lMaxY; y++) {
        const rOff = y * world.w;
        for (let x = lMinX; x <= lMaxX; x++) {
          if (world.lotEstateGrid[rOff + x] !== est.id) continue;
          const tp = world.grid[y][x].type;
          if (tp === T.STONE_BRAZIER) {
            yardBrazierCount++;
          } else if (tp === T.TORCH_POST && !yardTorchUpgrade) {
            yardTorchUpgrade = { x, y };
          }
        }
      }

      if (!yardTorchUpgrade && yardBrazierCount < 2) {
        for (let y = lMinY; y <= lMaxY; y++) {
          const rOff = y * world.w;
          for (let x = lMinX; x <= lMaxX; x++) {
            if (world.lotEstateGrid[rOff + x] !== est.id) continue;
            if (!world.canPlaceLampPostAt(x, y, 5)) continue;
            const outX = (x === lMinX || x === lMaxX) ? 4 : 0;
            const outY = (y === lMinY || y === lMaxY) ? 4 : 0;
            if (outX === 0 && outY === 0) continue;
            const sc = outX + outY - (Math.abs(x - this.x) + Math.abs(y - this.y)) * 0.25;
            if (sc > bestCornerScore) {
              bestCornerScore = sc;
              cornerBrazierSpot = { x, y };
            }
          }
        }
      }

      const manorLampSpot = yardTorchUpgrade || cornerBrazierSpot;
      if (manorLampSpot) {
        if (this.inventory.stone < 2 || this.inventory.wood < 1) {
          this.commitWorkErrand(world, 'home_furnish', 90);
          if (this.freeCarrySpace() < 2 && this.inventory.berries > 1) this.inventory.berries = 1;
          if (this.inventory.stone < 2) {
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 1, 22)) return true;
            if (this.trySalvageRuin(world, npcs, 'stone', log)) return true;
            return this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for manor brazier', log, false);
          }
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
          if (this.trySalvageRuin(world, npcs, 'wood', log)) return true;
          return this.seekAndHarvest(world, T.TREE, 'Cutting fuelwood for manor brazier', log, false);
        }
        if (this.x === manorLampSpot.x && this.y === manorLampSpot.y) {
          this.stepToSafeNeighbor(world);
          return true;
        }
        const md = Math.abs(manorLampSpot.x - this.x) + Math.abs(manorLampSpot.y - this.y);
        if (md <= 1) {
          if (yardTorchUpgrade || !this.wouldTrapAnyone(world, manorLampSpot.x, manorLampSpot.y)) {
            world.setTile(manorLampSpot.x, manorLampSpot.y, T.STONE_BRAZIER, null, this);
            const mTile = world.grid[manorLampSpot.y][manorLampSpot.x];
            mTile.lampEstateId = est.id;
            mTile.isCivicLamp = false;
            world.recalculateLightGrid();
            this.inventory.stone -= 2;
            this.inventory.wood -= 1;
            this.clearWorkErrand('home_furnish');
            this.action = yardTorchUpgrade ? 'Upgraded yard lamp to Stone Brazier!' : 'Erected Stone Manor Brazier!';
            this._didStationaryWork = true;
            this.say('Weatherproof stone brazier—storm winds will never douse our manor yard!', 'eureka', false);
            if (typeof log === 'function') {
              log(`${this.name} erected a weatherproof Stone Brazier on their Stone Manor grounds at (${manorLampSpot.x},${manorLampSpot.y})!`, 'build', { pos: [manorLampSpot.x, manorLampSpot.y], npcId: this.id });
            }
            this.moveCooldown = 4;
            return true;
          }
        } else if (this.moveAdjacentTo(world, manorLampSpot.x, manorLampSpot.y)) {
          this.commitWorkErrand(world, 'home_furnish', 90);
          this.action = 'Heading to erect manor brazier';
          return true;
        }
      }
    }

    this.clearWorkErrand('home_furnish');
    return false;
  },

  // v1.1.7: Civic Bridgehead & High-Traffic Crossroads Lamps (Strictly shoulder-mounted, >= 6-7 tile spacing, <= 14 cap!)
  tryBuildCivicLamp(world, npcs, log) {
    if (!world || this.isOffMapOrOut(world) || !world.canPlaceLampPostAt) return false;
    if ((world.stats.streetLamps || 0) >= 14) {
      this.clearWorkErrand('civic_lamp');
      return false;
    }
    if (this.isErrandLockedToOther(world, 'civic_lamp')) return false;

    // Limit concurrent civic lamp builders across the village to 1 so workers never stampede!
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || o.isOffMapOrOut(world)) continue;
        if (o._errandDomain === 'civic_lamp' && world.tickCount < o._errandUntil) {
          return false;
        }
      }
    }

    const T = Sim.CONFIG.TILES;
    const preferBrazier = (this.calling === 'Mason' || this.hasTrait('master_mason')) &&
                          this.wantsStone() && (this.inventory.stone >= 2 || world.day >= 6);
    const lampType = preferBrazier ? T.STONE_BRAZIER : T.TORCH_POST;
    const needStone = lampType === T.STONE_BRAZIER ? 2 : 0;
    const needWood = 1;

    let spot = null;
    let isBridgehead = false;
    if (this._errandDomain === 'civic_lamp' && world.tickCount < this._errandUntil &&
        world.inBounds(this._errandSpotX, this._errandSpotY)) {
      if (world.canPlaceLampPostAt(this._errandSpotX, this._errandSpotY, 5)) {
        spot = { x: this._errandSpotX, y: this._errandSpotY };
        isBridgehead = this._errandStruct === 'bridge_lamp';
      }
    }

    // 1. Scan completed river bridge landings first -> pick a flanking shoulder tile (1 tile orthogonally off the landing approach!)
    if (!spot) {
      let bestBridgeD = 999;
      const minY = Math.max(2, this.y - 22);
      const maxY = Math.min(world.h - 3, this.y + 22);
      const minX = Math.max(2, this.x - 22);
      const maxX = Math.min(world.w - 3, this.x + 22);

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (!world.isBridgeTile(x, y)) continue;
          for (let d = 0; d < 4; d++) {
            const dx = DIRS_4[d][0];
            const dy = DIRS_4[d][1];
            const ax = x + dx;
            const ay = y + dy;
            if (!world.inBounds(ax, ay)) continue;
            const at = world.grid[ay][ax];
            if (world.isBridgeTile(ax, ay) || at.type === T.WATER || !at.type.walkable) continue;

            // Found bridge landing approach (ax, ay)! Check if this bridge end already has a lamp within 4 tiles
            let endAlreadyLit = false;
            for (let ly = Math.max(0, ay - 3); ly <= Math.min(world.h - 1, ay + 3) && !endAlreadyLit; ly++) {
              for (let lx = Math.max(0, ax - 3); lx <= Math.min(world.w - 1, ax + 3); lx++) {
                if (world.grid[ly][lx].type.isLamp) {
                  endAlreadyLit = true;
                  break;
                }
              }
            }
            if (endAlreadyLit) continue;

            // Check the two perpendicular shoulder tiles flanking (ax, ay): (ax + dy, ay + dx) & (ax - dy, ay - dx)
            for (let side = -1; side <= 1; side += 2) {
              const sx = ax + dy * side;
              const sy = ay + dx * side;
              if (!world.canPlaceLampPostAt(sx, sy, 5)) continue;
              const dist = Math.abs(sx - this.x) + Math.abs(sy - this.y);
              if (dist < bestBridgeD && this.canReachTileBFS(world, sx, sy, 32)) {
                bestBridgeD = dist;
                spot = { x: sx, y: sy };
                isBridgehead = true;
              }
            }
          }
        }
      }
    }

    // 2. Otherwise scan high-traffic village crossroads or outdoor communal storage hubs (min 7-tile spacing!)
    if (!spot) {
      let bestHubScore = -999;
      const minY = Math.max(2, this.y - 18);
      const maxY = Math.min(world.h - 3, this.y + 18);
      const minX = Math.max(2, this.x - 18);
      const maxX = Math.min(world.w - 3, this.x + 18);

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const t = world.grid[y][x];
          if (t.isIndoors || t.onFire) continue;
          const isCrossroad = t.traffic >= 0.48;
          const isStorageHub = t.type === T.STONE_GRANARY || t.type === T.DRYING_RACK || t.type === T.WOOD_CRATE;
          if (!isCrossroad && !isStorageHub) continue;

          for (let k = 0; k < 4; k++) {
            const sx = x + DIRS_4[k][0];
            const sy = y + DIRS_4[k][1];
            if (!world.canPlaceLampPostAt(sx, sy, 7)) continue;
            const sc = (isStorageHub ? 10 : t.traffic * 12) - (Math.abs(sx - this.x) + Math.abs(sy - this.y)) * 0.35;
            if (sc > bestHubScore && this.canReachTileBFS(world, sx, sy, 28)) {
              bestHubScore = sc;
              spot = { x: sx, y: sy };
              isBridgehead = false;
            }
          }
        }
      }
    }

    if (!spot) {
      this.clearWorkErrand('civic_lamp');
      return false;
    }

    this.commitWorkErrand(world, 'civic_lamp', 90, isBridgehead ? 'bridge_lamp' : 'street_lamp', spot.x, spot.y);

    if (this.inventory.stone < needStone || this.inventory.wood < needWood) {
      if (this.freeCarrySpace() < (needStone + needWood) && this.inventory.berries > 1) {
        this.inventory.berries = 1;
      }
      if (this.inventory.stone < needStone) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 1, 22)) return true;
        if (this.trySalvageRuin(world, npcs, 'stone', log)) return true;
        if (this.seekAndHarvest(world, T.STONE_NODE, `Quarrying stone for ${lampType.name}`, log, false)) return true;
      } else {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
        if (this.trySalvageRuin(world, npcs, 'wood', log)) return true;
        if (this.seekAndHarvest(world, T.TREE, `Cutting post timber for ${lampType.name}`, log, false)) return true;
      }
      this.clearWorkErrand('civic_lamp');
      return false;
    }

    if (this.x === spot.x && this.y === spot.y) {
      this.stepToSafeNeighbor(world);
      return true;
    }

    const d = Math.abs(spot.x - this.x) + Math.abs(spot.y - this.y);
    if (d <= 1) {
      if (!world.canPlaceLampPostAt(spot.x, spot.y, isBridgehead ? 5 : 7) || this.wouldTrapAnyone(world, spot.x, spot.y)) {
        this.clearWorkErrand('civic_lamp');
        return false;
      }
      world.setTile(spot.x, spot.y, lampType, null, this);
      const cTile = world.grid[spot.y][spot.x];
      cTile.isCivicLamp = true;
      cTile.lampEstateId = 0;
      world.recalculateLightGrid();
      this.inventory.stone -= needStone;
      this.inventory.wood -= needWood;
      this.clearWorkErrand('civic_lamp');
      this.action = isBridgehead ? `Lit ${lampType.name} at bridgehead!` : `Placed village ${lampType.name}!`;
      this._didStationaryWork = true;
      this.say(
        isBridgehead
          ? 'Bridgehead torch lit—no more crossing the dark river blind!'
          : 'Streetlamp raised to drive back the night shadows!',
        'eureka',
        false,
        'Erected a street or bridge lamp!'
      );
      if (typeof log === 'function') {
        log(
          `${this.name} (${this.getRoleLabel()}) erected a ${lampType.name} ${isBridgehead ? 'flanking the river bridge' : 'along the village road'} at (${spot.x},${spot.y}).`,
          'build',
          { pos: [spot.x, spot.y], npcId: this.id }
        );
      }
      this.moveCooldown = 4;
      return true;
    }

    if (!this.moveAdjacentTo(world, spot.x, spot.y)) {
      this.blacklistTarget(world, spot.x, spot.y, 180);
      this.clearWorkErrand('civic_lamp');
      return false;
    }
    this.action = isBridgehead ? `Heading to light bridgehead ${lampType.name}` : `Heading to erect ${lampType.name}`;
    return true;
  },

  // v2.5.0: Trait-driven 3-path eviction confrontation when a rightful heir encounters a squatter at their family estate
  confrontEstateSquatter(world, est, squatter, npcs, log = null) {
    if (!world || !est || !squatter || !squatter.alive || squatter === this) return '';
    const emitLog = (typeof log === 'function') ? log : (world.addLog ? world.addLog.bind(world) : null);
    this.action = `Confronting squatter ${squatter.name} at family estate`;
    squatter.squatEstateId = 0;
    this._evictingSquatterUntil = world.tickCount + 120;

    const onTruce = Boolean(world.isOnBrawlTruce && world.isOnBrawlTruce(this, squatter));
    const actorBrawlTrait = Boolean(
      this.hasTrait && (this.hasTrait('brawler') || this.hasTrait('turf_builder') || this.hasTrait('vengeful') || this.hasTrait('bloodthirsty'))
    );
    const sqBrawlTrait = Boolean(
      squatter.hasTrait && (squatter.hasTrait('brawler') || squatter.hasTrait('turf_builder'))
    );
    const canBrawl = Boolean(
      !onTruce &&
      this.combatTargetId <= 0 &&
      (!this.hasTrait || (!this.hasTrait('pacifist') && !this.hasTrait('coward'))) &&
      (!squatter.hasTrait || (!squatter.hasTrait('pacifist') && !squatter.hasTrait('coward'))) &&
      (this.hp || 0) >= 35 && (squatter.hp || 0) >= 25
    );
    const wantsBrawl = canBrawl && (
      actorBrawlTrait || sqBrawlTrait ||
      ((this.dna && this.dna.aggression) || 0) >= 0.62 ||
      ((squatter.dna && squatter.dna.aggression) || 0) >= 0.65
    );

    if (wantsBrawl) {
      // Push squatter onto the exterior porch BEFORE starting the brawl (so a Peacemaker breakup never leaves them indoors)
      if (world.relocateEvictedSquatter) world.relocateEvictedSquatter(est, squatter, npcs);
      this.combatTargetId = squatter.id;
      this.combatTimer = 45;
      this.isNonLethalBrawl = true;
      squatter.combatTargetId = this.id;
      squatter.combatTimer = 45;
      squatter.isNonLethalBrawl = true;
      if (this.adjustTrust) this.adjustTrust(squatter.id, -0.45);
      if (squatter.adjustTrust) squatter.adjustTrust(this.id, -0.40);
      if (world.stats) world.stats.skirmishes = (world.stats.skirmishes || 0) + 1;
      const sqDisp = world.getEstateDisplayName ? world.getEstateDisplayName(est.id, npcs) : `Estate #${est.id}`;
      if (this.say) this.say(`Out of ${sqDisp}, squatter ${squatter.name}!!`, 'danger', true, 'Evicted a squatter on the porch!');
      if (emitLog) {
        emitLog(`SQUATTER EVICTION! ${this.name} confronted squatter ${squatter.name} at ${sqDisp} and brawled on the porch!`, 'drama', {
          pos: [squatter.x, squatter.y],
          npcId: this.id,
          vignetteId: null
        });
      }
      return 'brawl';
    }

    const prefersWatch = Boolean(
      this.calling === 'Watchman' ||
      (this.hasTrait && (this.hasTrait('lawful') || this.hasTrait('just'))) ||
      Boolean(this.councilRole) ||
      (this.shouldPersonallyConfront && !this.shouldPersonallyConfront(world, npcs, squatter, 'squatter'))
    );
    if (prefersWatch && world.reportToWatch) {
      world.reportToWatch(this, squatter, 'squatter', squatter.x, squatter.y, npcs, emitLog);
      if (world.relocateEvictedSquatter) world.relocateEvictedSquatter(est, squatter, npcs);
      if (this.adjustTrust) this.adjustTrust(squatter.id, -0.30);
      const sqDispW = world.getEstateDisplayName ? world.getEstateDisplayName(est.id, npcs) : `Estate #${est.id}`;
      if (this.say) this.say(`Guard! Remove squatter ${squatter.name} from ${sqDispW}!`, 'danger', true, 'Summoned Guard to evict squatter!');
      if (emitLog) {
        emitLog(`SQUATTER EVICTION! ${this.name} summoned a Guard to remove squatter ${squatter.name} from ${sqDispW}.`, 'drama', {
          pos: [squatter.x, squatter.y],
          npcId: this.id,
          vignetteId: null
        });
      }
      return 'watchman';
    }

    // Peaceful eviction: cautious/pacifist squatter yields and relocates
    squatter.action = 'Yielding family estate to rightful heir';
    if (squatter.say) squatter.say('Fair enough—I will move on.', 'social');
    if (world.relocateEvictedSquatter) world.relocateEvictedSquatter(est, squatter, npcs);
    if (this.adjustTrust) this.adjustTrust(squatter.id, -0.12);
    if (this.say) this.say(`This is my family's estate, ${squatter.name}—please move on.`, 'social');
    if (emitLog) {
      emitLog(`SQUATTER EVICTION! Squatter ${squatter.name} yielded ${world.getEstateDisplayName ? world.getEstateDisplayName(est.id, npcs) : `Estate #${est.id}`} peacefully to rightful heir ${this.name}.`, 'drama', {
        pos: [squatter.x, squatter.y],
        npcId: this.id,
        vignetteId: null
      });
    }
    return 'peaceful';
  },

  checkInheritedEstateSquatter(world, npcs, log = null) {
    if (!world || !npcs || this.homeRoomId <= 0 || this.isExiled || this.isImprisoned || this.combatTargetId > 0) return false;
    if (world.tickCount < (this._evictingSquatterUntil || 0)) return false;
    const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    if (!myEstId || myEstId <= 0) return false;
    const myEst = world.getEstateById ? world.getEstateById(myEstId) : null;
    if (!myEst || !world.isResidentialEstate || !world.isResidentialEstate(myEst)) return false;
    if (this.x < myEst.minX - 4 || this.x > myEst.maxX + 4 || this.y < myEst.minY - 4 || this.y > myEst.maxY + 4) return false;
    const sq = world.findEstateSquatter ? world.findEstateSquatter(myEstId, npcs, this.id) : null;
    if (!sq) return false;
    if (this.isCloseKin && this.isCloseKin(sq)) return false;
    if (this.partnerId === sq.id) return false;
    if (world.isOnBrawlTruce && world.isOnBrawlTruce(this, sq)) {
      if (world.relocateEvictedSquatter) world.relocateEvictedSquatter(myEst, sq, npcs);
      return false;
    }
    return Boolean(this.confrontEstateSquatter(world, myEst, sq, npcs, log));
  },

  // v1.1.8: Illicit Squatters — Exiles (night/cold/storms/hungry) & unhoused Drifters quietly squat inside abandoned estates while keeping Porch Lanterns DARK!
  tryIllicitSquat(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world) || this.homeRoomId > 0 || this.isCondemned || this.isImprisoned || this.getStage() === 'Child') {
      this.squatEstateId = 0;
      return false;
    }
    const isDrifter = !this.isExiled && this.calling === 'Drifter';
    if (!this.isExiled && !isDrifter) return false;

    const stormOrNight = world.weather === 'Rain' || world.weather === 'Snow' ||
                         (world.isNightDark ? world.isNightDark() : (world.hour >= 19.5 || world.hour < 5.5)) ||
                         this.isSleepHour(world);
    const coldOrHungry = this.warmth < 58 || world.ambientTemp < 4 || this.hunger < 42;
    if (this.isExiled && !stormOrNight && !coldOrHungry) {
      this.squatEstateId = 0;
      return false;
    }
    if (isDrifter && !stormOrNight && !coldOrHungry && Math.random() > 0.35) {
      return false;
    }

    const T = Sim.CONFIG.TILES;
    world.refreshEstateResidentCache(npcs);

    let bestEid = 0;
    let bestDestX = -1;
    let bestDestY = -1;
    let bestStoreX = -1;
    let bestStoreY = -1;
    let bestScore = -99999;

    // 1. Check abandoned enclosed Estates with 0 legal owners (never squat inside the Civic Stone Gaol or Civic Tavern!)
    for (let e = 0; e < world.estates.length; e++) {
      const est = world.estates[e];
      if (!est || est.isGaol || est.isMootHall || est.isTavern) continue;
      const resInfo = world._estateResCache[est.id];
      const heldForYouth = Boolean((est.pendingHeirId || 0) > 0 && world.countEstateAdults && world.countEstateAdults(est.id, npcs) === 0);
      if ((!resInfo || !resInfo.isAbandoned) && !heldForYouth) continue;
      if (world.countEstateAdults && world.countEstateAdults(est.id, npcs) > 0) continue;

      let floorX = -1;
      let floorY = -1;
      let raidX = -1;
      let raidY = -1;

      for (let ri = 0; ri < est.roomIds.length; ri++) {
        const rm = world.getRoomById(est.roomIds[ri]);
        if (!rm) continue;
        for (let y = rm.minY; y <= rm.maxY; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (!t.isIndoors || t.roomId !== rm.id || t.onFire) continue;
            if (t.storage && Sim.NPCHelpers.countEdibleFood(t.storage) > 0) {
              raidX = x;
              raidY = y;
            }
            if (t.type === T.BED && !this.isTileOccupiedByOther(npcs, x, y, false)) {
              floorX = x;
              floorY = y;
            } else if (floorX < 0 && this.isPassableForPath(t) && !Sim.isAnyDoorTile(t.type) && !t.type.isStorage &&
                       !this.isTileOccupiedByOther(npcs, x, y, false)) {
              floorX = x;
              floorY = y;
            }
          }
        }
      }
      if (floorX < 0) continue;
      const dist = Math.abs(floorX - this.x) + Math.abs(floorY - this.y);
      if (dist > 44 || !this.canReachTileBFS(world, floorX, floorY, 44)) continue;

      const sc = est.roomCount * 12 + (raidX >= 0 ? 18 : 0) - dist;
      if (sc > bestScore) {
        bestScore = sc;
        bestEid = est.id;
        bestDestX = floorX;
        bestDestY = floorY;
        bestStoreX = raidX;
        bestStoreY = raidY;
      }
    }

    // 2. Also check half-ruined unowned estate shells in world.estateHistory
    if (bestEid <= 0 && world.estateHistory) {
      for (const eidStr in world.estateHistory) {
        const eid = Number(eidStr);
        if (!eid || world._estateById[eid]) continue;
        const resInfo = world._estateResCache[eid];
        if (resInfo && !resInfo.isAbandoned) continue;
        const hist = world.estateHistory[eid];
        if (!hist || hist.tierLabel === 'Town Jail' || hist.tierLabel === 'Civic Stone Gaol' || !hist.shells || hist.shells.length === 0) continue;
        const sh = hist.shells[0];
        const inX = sh.x0 + (sh.w >> 1);
        const inY = sh.y0 + (sh.h >> 1);
        if (!world.inBounds(inX, inY) || (world.isTileInGaolZone && world.isTileInGaolZone(inX, inY, 1)) ||
            (world.isTileInTavernZone && world.isTileInTavernZone(inX, inY, 1)) ||
            (world.isTileInCemeteryZone && world.isTileInCemeteryZone(inX, inY, true))) continue;
        const it = world.grid[inY][inX];
        if (it.onFire || !this.isPassableForPath(it)) continue;
        const dist = Math.abs(inX - this.x) + Math.abs(inY - this.y);
        if (dist > 36 || !this.canReachTileBFS(world, inX, inY, 36)) continue;
        const sc = 8 - dist;
        if (sc > bestScore) {
          bestScore = sc;
          bestEid = eid;
          bestDestX = inX;
          bestDestY = inY;
        }
      }
    }

    if (bestEid <= 0 || bestDestX < 0) {
      this.squatEstateId = 0;
      return false;
    }

    // Keep homeRoomId === 0 so exterior Porch Lanterns stay DARK!
    this.squatEstateId = bestEid;

    // Raid abandoned granary/crate inside the ghost estate if hungry or greedy
    if (bestStoreX >= 0 && (this.hunger < 68 || this.hasTrait('covetous')) && this.freeCarrySpace() > 0) {
      const sd = Math.abs(bestStoreX - this.x) + Math.abs(bestStoreY - this.y);
      if (sd <= 1) {
        const st = world.grid[bestStoreY][bestStoreX].storage;
        if (st && Sim.NPCHelpers.countEdibleFood(st) > 0) {
          if ((st.smokedMeat || 0) > 0) {
            st.smokedMeat--;
            this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1;
          } else if ((st.grain || 0) > 0) {
            st.grain--;
            this.inventory.grain = (this.inventory.grain || 0) + 1;
          } else if (st.rations > 0) {
            st.rations--;
            this.inventory.rations++;
          } else {
            st.berries--;
            this.inventory.berries++;
          }
          this.action = 'Raiding abandoned estate pantry';
          this._didStationaryWork = true;
          if (this.thoughtCooldown <= 0 && Math.random() < 0.35) {
            this.say('Dead owners have no need for these stores...', 'danger', false);
          }
          this.moveCooldown = 3;
          return true;
        }
      } else if (this.moveAdjacentTo(world, bestStoreX, bestStoreY)) {
        this.action = 'Sneaking to abandoned estate pantry';
        return true;
      }
    }

    if (this.x === bestDestX && this.y === bestDestY) {
      this.isSleeping = this.isSleepHour(world);
      this.warmth = Math.min(100, this.warmth + 0.55);
      if (world.inBounds(this.x, this.y) && world.grid[this.y][this.x].type === T.BED && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + 0.16);
      }
      this.action = this.isExiled ? 'Squatting in dark abandoned estate' : 'Squatting in unclaimed cottage';
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    if (this.moveToward(world, bestDestX, bestDestY)) {
      this.action = this.isExiled ? 'Sneaking into abandoned estate' : 'Slipping into empty cottage';
      return true;
    }
    this.squatEstateId = 0;
    return false;
  }
  });
})();
