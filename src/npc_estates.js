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
    const partner = (this.partnerId > 0 && npcs[this.partnerId - 1] && !npcs[this.partnerId - 1].isOffMapOrOut(world) && !npcs[this.partnerId - 1].isImprisoned && !npcs[this.partnerId - 1].isExiled)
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

      this.houseX = bestFloorX;
      this.houseY = bestFloorY;
      this.homeRoomId = bestClaimRoom.id;
      this.homeX = bestClaimRoom.cx;
      this.homeY = bestClaimRoom.cy;
      this.homeProject = null;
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
        partner.houseX = bestFloorX;
        partner.houseY = bestFloorY;
        partner.homeRoomId = bestClaimRoom.id;
        partner.homeX = bestClaimRoom.cx;
        partner.homeY = bestClaimRoom.cy;
        partner.homeProject = null;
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
    const isBridgewright = this.hasTrait('bridgewright');
    const isMasterMason = this.hasTrait('master_mason');

    if (this.bridgeTarget) {
      return this.workOnBridge(world, emitLog);
    }

    // 1. Upgrade decaying WOOD_BRIDGE to permanent STONE_BRIDGE
    if ((isBridgewright || isMasterMason || this.calling === 'Mason' || this.memory.rotAwareness >= 0.4) && this.inventory.stone >= 2) {
      const cut = isBridgewright ? 95 : 75;
      const weakBridge = this.findNearestReachableTile(world, T.WOOD_BRIDGE, 22, (t) => t.integrity < cut);
      if (weakBridge) {
        const d = Math.abs(weakBridge.x - this.x) + Math.abs(weakBridge.y - this.y);
        if (d <= 1) {
          world.setTile(weakBridge.x, weakBridge.y, T.STONE_BRIDGE, null, this);
          if (isMasterMason || isBridgewright) {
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
      const repairCut = isBridgewright ? 80 : 55;
      const wornBridge = this.findNearestReachableTile(world, T.WOOD_BRIDGE, 20, (t) => t.integrity < repairCut);
      if (wornBridge) {
        const d = Math.abs(wornBridge.x - this.x) + Math.abs(wornBridge.y - this.y);
        if (d <= 1) {
          const bTile = world.grid[wornBridge.y][wornBridge.x];
          bTile.integrity = Math.min(T.WOOD_BRIDGE.maxIntegrity, bTile.integrity + (isBridgewright ? 65 : 45));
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
      isBridgewright || this.hasTrait('pathfinder') ||
      (noRiverBridgeYet && world.day >= 3 && !this.hasTrait('slothful')) ||
      (cov && cov.freeMasons === 0 && cov.freeVillagers === 0);
    const motivatedBuilder = isBridgewright || this.calling === 'Mason' || this.hasTrait('pathfinder') ||
      noRiverBridgeYet || this.dna.industriousness > 0.45 || this.dna.sociability > 0.55;
    const bridgeRoll = isBridgewright ? 0.80
      : ((noRiverBridgeYet && (this.calling === 'Mason' || this.hasTrait('pathfinder'))) ? 0.65
        : (noRiverBridgeYet ? 0.30 : 0.22));
    if (allowCivicBuildRole && !this.bridgeTarget && motivatedBuilder && Math.random() < bridgeRoll) {
      if ((isBridgewright || (noRiverBridgeYet && this.calling === 'Mason')) && this.bridgeScanCooldown > 10) {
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
    const isBridgewright = this.hasTrait('bridgewright');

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
      isBridgewright || this.hasTrait('pathfinder') ||
      (cov && cov.freeMasons === 0 && cov.freeVillagers === 0);

    // v1.1.7: Bridgewrights (and active civic_lamp builders) flank completed river bridgeheads & crossroads with lamps!
    if ((this._errandDomain === 'civic_lamp' && world.tickCount < this._errandUntil) ||
        (isBridgewright && !this.hasActiveWorkErrand(world) && Math.random() < 0.45)) {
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
      // v1.1.8: Masons, Pathfinders, & Bridgewrights pave busy village desire paths into permanent Cobble Trade Roads!
      if ((this.calling === 'Mason' || this.hasTrait('pathfinder') || this.hasTrait('bridgewright') || this.hasTrait('master_mason')) &&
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
    const isAggrievedVol = this.calling === 'Hunter' || this.calling === 'Grove Tender' ||
      this.geniusRole === 'Alchemist' || this.geniusRole === 'Cultivator' ||
      this.hasTrait('green_thumb') || this.hunger < 55;
    if (!isSalvager && !isAggrievedVol) return false;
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
      if (!isSalvager && !site.isDemolition) continue;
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
          const d = Math.abs(x - this.x) + Math.abs(y - this.y);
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
      const wasCobble = tp === T.COBBLE_ROAD || (world.roadGrid && world.roadGrid[bIdx] === 2);
      const hadDecor = Boolean(world.seasonalDecorGrid && world.seasonalDecorGrid[bIdx] > 0);
      if (this.inventory) {
        if (wasCobble || tp === T.STONE_WALL || tp === T.ASHLAR_WALL || tp === T.STONE_FLOOR ||
            tp === T.STONE_NODE || tp === T.IRON_ORE || tp === T.STONE_GRANARY ||
            tp === T.STONE_BRAZIER || tp === T.HEARTH) {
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
      world.grid[bestY][bestX].isRoadDirt = false;
      world.grid[bestY][bestX].traffic = 0;
      if (world.structureEstateGrid) world.structureEstateGrid[bIdx] = 0;
      if (world.ruinEstateGrid) world.ruinEstateGrid[bIdx] = 0;
      world.setTile(bestX, bestY, T.GRASS);
      if (world.porchLanternGrid) world.porchLanternGrid[bIdx] = 0;
      if (world.roadGrid && world.roadGrid[bIdx] !== 0) {
        if (world.roadGrid[bIdx] === 1 && world.stats) world.stats.dirtPaths = Math.max(0, (world.stats.dirtPaths || 0) - 1);
        else if (world.roadGrid[bIdx] === 2 && world.stats) world.stats.cobbleRoads = Math.max(0, (world.stats.cobbleRoads || 0) - 1);
        world.roadGrid[bIdx] = 0;
      }
      world.grid[bestY][bestX].isRoadDirt = false;
      world.grid[bestY][bestX].traffic = 0;
      if (tp === T.TORCH_POST || tp === T.STONE_BRAZIER || hadDecor) {
        world.lightDirty = true;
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
      this.moveCooldown = 4;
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
            if (tt.onFire || tt.isIndoors || (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(bx, by))) return -1e9;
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
        const sc = (isHermit ? distToAnchor : (24 - distToAnchor * (amb.isHighStatus ? 0.35 : 1.0) - treesInside * 2)) + encroachAdj + resAdj + ringAdj + zBonus + (zAllEst ? 40 : 0);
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
              if (tt.onFire || tt.isIndoors || (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(bx, by))) { valid = false; break; }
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
    if (world.zoningOrdinanceActive && chosenEncroachedZone > 0 && !usedZoneFallback && world.handleZoningViolation) {
      world.handleZoningViolation(this, chosenEncroachedZone, chosenX, chosenY, npcs, log);
      if (!this.homeProject) return;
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
                  if (!tBase.isIndoors || tBase.roomId !== baseRm.id || tBase.type === T.HEARTH || tBase.type === T.BED || tBase.type.isStorage) continue;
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
                  if (!tBase.isIndoors || tBase.roomId !== baseRm.id || tBase.type === T.HEARTH || tBase.type === T.BED || tBase.type.isStorage) continue;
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
                  const stEstAt = world.structureEstateGrid ? world.structureEstateGrid[cy * world.w + cx] : 0;
                  if (stEstAt > 0 && stEstAt !== est.id) { valid = false; break; }
                  if (tt.onFire || tt.isIndoors || (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(cx, cy))) { valid = false; break; }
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

  workOnHomeProject(world, npcs, log) {
    if (this.isCommonfolk) { this.homeProject = null; return false; }
    if (this.isOffMapOrOut(world)) return false;
    const T = Sim.CONFIG.TILES;
    const p = this.homeProject;
    if (!p) return false;
    if (!world.inBounds(p.x0, p.y0) || !world.inBounds(p.x0 + p.w - 1, p.y0 + p.h - 1) || !world.inBounds(p.doorX, p.doorY)) {
      this.homeProject = null;
      return false;
    }

    const cancelHomeProject = () => {
      if (npcs) {
        for (let ci = 0; ci < npcs.length; ci++) {
          const hm = npcs[ci];
          if (hm && isSameHomeProject(hm.homeProject, p)) hm.homeProject = null;
        }
      }
      this.homeProject = null;
      this.homePlanCooldown = 25;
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
        (it.isIndoors && this.isInMyEstate(world, it.roomId)) ||
        (it.doorRoomId > 0 && this.isInMyEstate(world, it.doorRoomId)) ||
        (world.wallBordersIndoorRoom(ix, iy) > 0 && this.isInMyEstate(world, world.wallBordersIndoorRoom(ix, iy)))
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
      if (it.isIndoors && (!p.isAnnex || !this.isInMyEstate(world, it.roomId))) {
        const rmEstObj = world.getEstateByRoomId ? world.getEstateByRoomId(it.roomId) : null;
        if (!isOwnUnclaimedNewShell(rmEstObj)) return true;
      }
      return false;
    };

    p.ticksSpent++;
    if (p.ticksSpent > 1300) {
      if (world.registerAbandonedSite) world.registerAbandonedSite(p, this.id, 'stalled', npcs);
      this.homeProject = null;
      return false;
    }

    if (this.wantsStone() && !p.useStone && (p.isAnnex || this.isMasonOrCouncilor(world))) {
      p.useStone = true;
    }

    // Abort immediately if planned footprint collides with any civic zone/project, foreign estate, or active Cultivator plot
    if (!p.isRepair) {
      for (let iy = p.y0; iy < p.y0 + p.h; iy++) {
        for (let ix = p.x0; ix < p.x0 + p.w; ix++) {
          const it = world.grid[iy][ix];
          const inExistingOwn = p.isAnnex && (
            (it.isIndoors && this.isInMyEstate(world, it.roomId)) ||
            (it.doorRoomId > 0 && this.isInMyEstate(world, it.doorRoomId)) ||
            (world.wallBordersIndoorRoom(ix, iy) > 0 && this.isInMyEstate(world, world.wallBordersIndoorRoom(ix, iy)))
          );
          if (inExistingOwn) continue;
          if (isTileProtectedFromProject(ix, iy)) {
            return cancelHomeProject();
          }
          if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(ix, iy, 1)) {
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
    // On annex wings, the existing shared wall at (p.doorX, p.doorY) stays solid until the final closing step so the base cabin stays enclosed & warm!
    let targetX = -1;
    let targetY = -1;
    let bestScoreD = 9999;
    let bestD = 999;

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
          if (this.freeCarrySpace() < 1 && this.inventory.berries > 2) this.inventory.berries = 2;
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
          if (this.trySalvageRuin(world, npcs, 'wood', log)) return true;
          return this.seekAndHarvest(world, T.TREE, `Cutting timber for ${p.styleName} door`, log, false);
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
          if (this.homeRoomId <= 0) {
            this.houseX = inX;
            this.houseY = inY;
            this.homeX = p.x0 + (p.w >> 1);
            this.homeY = p.y0 + (p.h >> 1);
          }
          this._savedEstateSig = '';
          this.syncHomeRoom(world);

          for (let i = 0; i < npcs.length; i++) {
            const hm = npcs[i];
            if (!hm || hm.isOffMapOrOut(world) || hm === this) continue;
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

          this.prideTimer = 260;
          this.addJournal(world, p.useStone ? 'Rebuilt our damaged home in fireproof stone' : 'Rebuilt our damaged cottage walls');
          this.action = 'Rebuilt damaged home walls!';
          this.say(
            p.useStone
              ? 'Our home is roofed in solid stone again!'
              : 'Sealed the breach—our home is roofed and warm again!',
            'eureka',
            true,
            'Rebuilt a damaged cottage!'
          );
          if (typeof log === 'function') {
            log(
              `${this.name} rebuilt the damaged walls of their homestead at (${p.x0},${p.y0})${p.useStone ? ' in fireproof stone' : ''}!`,
              'build',
              { pos: [p.x0, p.y0], npcId: this.id }
            );
          }
        } else if (p.isAnnex) {
          this.syncHomeRoom(world);
          for (let i = 0; i < npcs.length; i++) {
            const hm = npcs[i];
            if (hm && hm !== this && isSameHomeProject(hm.homeProject, p)) hm.homeProject = null;
          }
          const parentTile = world.inBounds(p.parentRoomX, p.parentRoomY) ? world.grid[p.parentRoomY][p.parentRoomX] : null;
          const est = world.getEstateByRoomId ? world.getEstateByRoomId(interiorTile.roomId) : null;
          // v1.1.1: Strictly verify parent room remained enclosed & separated across the interior WOOD_DOOR (roomCount >= 2)!
          // v2.9.0b: Skip duplicate rewards/logs if annex was already enclosed & door-hung before this tick (e.g. post-save/load co-builder copy)
          if (!annexAlreadyEnclosed && est && est.roomCount >= 2 && (!parentTile || (parentTile.isIndoors && parentTile.roomId !== interiorTile.roomId))) {
            if (p.wingRole === 'bedchamber' && world.stampResidentialBedsInRoom) {
              world.stampResidentialBedsInRoom(interiorTile.roomId, 2, this);
            }
            const rmCount = est.roomCount;
            this.prideTimer = 340;
            if (this.adjustFun) this.adjustFun(5);
            this.addJournal(world, `Annexed a ${p.styleName.toLowerCase()} (${rmCount}-room estate)`);
            this.action = `Annexed ${p.styleName}!`;
            this.say(`Our homestead now has a ${p.styleName.toLowerCase()}!`, 'eureka', true, 'Expanded home into a multi-room homestead!');
            if (Sim.Logger) {
              Sim.Logger.record('ESTATE_EXPAND', `${this.name} annexed ${p.styleName} at (${p.x0},${p.y0}) -> ${rmCount}-room ${est.tierLabel}`, {
                subtype: 'wing_annex',
                builder: this.name,
                builderId: this.id,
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
              log(`${this.name} annexed an attached ${p.styleName} at (${p.x0},${p.y0}), expanding their home into a ${rmCount}-room homestead!`, 'build', { pos: [p.x0, p.y0], npcId: this.id });
            }
            if (p.encroachedEstateId > 0 && !p.feudTriggered) {
              this.triggerTerritoryFeud(world, npcs, p.encroachedEstateId, p.x0 + (p.w >> 1), p.y0 + (p.h >> 1), log);
            }
            if (world.ensureEstateConnectivity) world.ensureEstateConnectivity(est.id);
          }
        } else {
          const prevEst = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
          const newEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(interiorTile.roomId) : 0;
          this.houseX = inX;
          this.houseY = inY;
          this.homeRoomId = interiorTile.roomId;
          this.homeX = p.x0 + (p.w >> 1);
          this.homeY = p.y0 + (p.h >> 1);
          this.savedHomeShells = null;
          this._savedEstateSig = '';
          this.bedX = -1;
          this.bedY = -1;
          this.syncHomeRoom(world);
          if (world.stampResidentialBedsInRoom) {
            world.stampResidentialBedsInRoom(interiorTile.roomId, 1, this);
          }
          if (this.adjustFun) this.adjustFun(5);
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
            if (!fam || fam.isOffMapOrOut(world) || fam.isExiled || fam === this) continue;
            const isMyChild = fam.getStage() === 'Child' && fam.parentIds &&
                              (fam.parentIds[0] === this.id || fam.parentIds[1] === this.id);
            const isPartner = isSameHomeProject(fam.homeProject, p) || (fam.getStage() !== 'Child' && fam.homeRoomId === 0 && this.getTrust(fam.id) >= 0.38);
            if (isMyChild || isPartner) {
              if (fam.adjustFun) fam.adjustFun(3);
              const famPrevEst = (fam.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(fam.homeRoomId) : 0;
              fam.houseX = inX;
              fam.houseY = inY;
              fam.homeRoomId = interiorTile.roomId;
              fam.homeX = this.homeX;
              fam.homeY = this.homeY;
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

          if (!this.milestones.home) this.milestones.home = true;
          if (p.useStone && !this.milestones.masonry) this.milestones.masonry = true;
          this.prideTimer = 280;
          this.addJournal(world, `Built a ${p.styleName.toLowerCase()}`);
          this.action = `Completed ${p.styleName}!`;
          this.say(`Our ${p.styleName.toLowerCase()} is roofed and dry!`, 'eureka', true, 'Our new home is roofed and dry!');
          if (typeof log === 'function') {
            log(`${this.name} completed an enclosed ${p.styleName} at (${p.x0},${p.y0})!`, 'build', { pos: [p.x0, p.y0], npcId: this.id });
          }
        }
      }
      this.homeProject = null;
      this.moveCooldown = 4;
      return true;
    }

    // Gather wall material (1 stone or 1 wood per wall segment; on urgent repair, use carried stone first or fall back to wood if no quarry is reachable!)
    if (p.isRepair && !p.useStone && this.inventory.stone >= 1) {
      p.useStone = true;
    }
    let matName = p.useStone ? 'stone' : 'wood';
    if (this.inventory[matName] < 1) {
      if (this.freeCarrySpace() < 1 && this.inventory.berries > 2) this.inventory.berries = 2;
      if (this.trySalvageRuin(world, npcs, matName, log)) return true;
      const nodeType = p.useStone ? T.STONE_NODE : T.TREE;
      if (this.seekAndHarvest(world, nodeType, `Gathering ${matName} for ${p.styleName}`, log, false)) {
        return true;
      }
      if (p.isRepair && p.useStone) {
        p.useStone = false;
        matName = 'wood';
        if (this.inventory.wood < 1) {
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 22)) return true;
          return this.seekAndHarvest(world, T.TREE, `Cutting timber for ${p.styleName}`, log, false);
        }
      } else {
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
      this.moveCooldown = p.useStone ? 4 : 3;
      if (world.tickCount < (this.whetstoneBoostUntil || 0) && this.moveCooldown > 1) {
        this.moveCooldown = Math.max(1, this.moveCooldown - 1);
      }
      return true;
    }

    if (!this.moveAdjacentTo(world, targetX, targetY)) {
      p._unreachableHits = (p._unreachableHits || 0) + 1;
      if (p._unreachableHits >= 2) {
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
    let totalBeds = 0;
    let hearthSpot = null;
    let storeSpot = null;
    let bedSpot = null;
    let bedSpotScore = -999;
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
      const rmHasBlood = !this.hasTrait('bloodthirsty') && Boolean(world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(rm.id));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const t = world.grid[y][x];
          if (t.isIndoors && t.roomId === rm.id) {
            if (t.type === T.HEARTH) hasHearth = true;
            else if (t.type.isStorage) totalStores++;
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
                  if (!hearthSpot && rm.role === 'hearth' && this.isValidHearthBuildSpot(world, x, y)) {
                    hearthSpot = { x, y };
                  }
                  if (!storeSpot && (rm.role === 'larder' || (!est || est.larderRoomId === 0)) &&
                      this.canPlaceInteriorPropAt(world, x, y, false)) {
                    storeSpot = { x, y };
                  }
                  const adjWalls = world.countAdjacentWalls(x, y);
                  const bedFloorReserve = (residents >= 2 && totalBeds < 2) ? 2 : 4;
                  if (rmFreeFloors >= 1 && this.canPlaceInteriorPropAt(world, x, y, false, bedFloorReserve) &&
                      (adjWalls >= 1 || (residents >= 2 && totalBeds < 2))) {
                    const bSc = (rm.role === 'bedchamber' ? 30 : (rm.role === 'hearth' ? 10 : -15)) + adjWalls * 3;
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

    // 0. Seal any missing outer corner post across the estate!
    if (missingCorner && world.inBounds(missingCorner.x, missingCorner.y)) {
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

    // 1. Urgent Winter/Autumn Hearth First: ensure the estate has a safe Stone Hearth before cold snaps!
    const furnishSpot = hearthSpot ||
      ((storeSpot && this.isValidHearthBuildSpot(world, storeSpot.x, storeSpot.y)) ? storeSpot : null);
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
        if (!this.canPlaceInteriorPropAt(world, furnishSpot.x, furnishSpot.y, true) ||
            this.wouldTrapAnyone(world, furnishSpot.x, furnishSpot.y)) {
          this.blacklistTarget(world, furnishSpot.x, furnishSpot.y, 120);
          return false;
        }
        if (!this.wouldTrapAnyone(world, furnishSpot.x, furnishSpot.y)) {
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

    // 1b. v1.1.1 Preventive Cottage Maintenance FIRST: patch worn wood walls & doorways BEFORE beds/storage so cottages never rot open!
    if (wornPartToPatch) {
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
      // Final check with accurate post-scan bedFloorReserve across all unbloodied estate rooms
      for (let ri = 0; ri < roomIds.length && !bedSpot; ri++) {
        const rm = world.getRoomById(roomIds[ri]);
        if (!rm) continue;
        const rmHasBlood = this.isRoomBloodiedForMe ? this.isRoomBloodiedForMe(world, rm.id) : (!this.hasTrait('bloodthirsty') && Boolean(world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(rm.id)));
        if (rmHasBlood) continue;
        for (let y = rm.minY; y <= rm.maxY && !bedSpot; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (!t || !t.isIndoors || t.roomId !== rm.id || this.blocksAnyDoorway(world, x, y)) continue;
            if (this.isTargetBlacklisted(world, x, y)) continue;
            if (this.canPlaceInteriorPropAt(world, x, y, false, bedFloorReserve)) {
              bedSpot = { x, y };
              break;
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
        if (!this.canPlaceInteriorPropAt(world, bedSpot.x, bedSpot.y, false, bedFloorReserve)) {
          this.blacklistTarget(world, bedSpot.x, bedSpot.y, 120);
          this.clearWorkErrand('home_furnish');
          return false;
        }
        world.setTile(bedSpot.x, bedSpot.y, T.BED, null, this);
        const bt = world.grid[bedSpot.y][bedSpot.x];
        bt.bedOwnerId = unbeddedNpcId;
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
        if (!this.canPlaceInteriorPropAt(world, storeSpot.x, storeSpot.y, false)) {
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

    // 6. Retrofit wooden estate walls into fireproof Stone Manor walls (including corners & partition walls!)
    if (useStone && woodWallToUpgrade && !mLowAutumnFood) {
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

    // 7. Pave multi-room Stone Manor interiors with fitted Manor Flagstone (STONE_FLOOR)!
    if (useStone && floorToStoneSpot) {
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
    const preferBrazier = (this.calling === 'Mason' || this.hasTrait('master_mason') || this.hasTrait('bridgewright')) &&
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
  },

  // v2.8.1a: Hub-and-Spoke Road Paving — Idle villagers grade packed-earth lanes (0 stone); Masons/specialists handle Stone Cobble upgrades!
  tryPaveCobbleRoad(world, npcs, log = null) {
    if (!world || this.isOffMapOrOut(world) || !world.roadGrid || !world.findNextRoadPlanForMason) return false;
    if (!this.alive || this.isExiled || this.isCondemned || this.isImprisoned || this.inPillory || this.getStage() === 'Child') {
      this._roadJob = null;
      this.clearWorkErrand('cobble_road');
      return false;
    }
    const isStonePaver = (this.calling === 'Mason' || this.hasTrait('pathfinder') ||
                          this.hasTrait('bridgewright') || this.hasTrait('master_mason'));
    const isEarthPaver = isStonePaver || Boolean(this.isCommonfolk) ||
                         this.calling === 'Villager' || this.calling === 'Laborer' || this.calling === 'Builder';
    if (!isEarthPaver) return false;
    if (this.calling === 'Gravetender' && world.hasPendingGravetenderDuty && world.hasPendingGravetenderDuty()) {
      if (this._errandDomain === 'cobble_road') this.clearWorkErrand('cobble_road');
      return false;
    }
    // Strict priority guard: never interrupt home projects, active Mason civic builds, survival urgency, or night shelter!
    if (this.homeProject) return false;
    if (this.calling === 'Mason' && (world.mootHallProject || world.tavernProject || world.gaolProject || world.boardingHallProject)) {
      if (this._errandDomain === 'cobble_road') this.clearWorkErrand('cobble_road');
      return false;
    }
    if (this.hunger < 42 || this.warmth < 40 || world.hour >= 19.5 ||
        (this.shouldStaySheltered && this.shouldStaySheltered(world))) {
      return false;
    }
    if (this.isErrandLockedToOther(world, 'cobble_road')) return false;

    const T = Sim.CONFIG.TILES;
    const W = world.w;
    const reserve = (Sim.CONFIG && typeof Sim.CONFIG.ROAD_COBBLE_STONE_RESERVE === 'number')
      ? Sim.CONFIG.ROAD_COBBLE_STONE_RESERVE : 18;
    let job = this._roadJob;

    // Validate & advance existing planned road job past already-complete/invalid tiles
    if (job && Array.isArray(job.tiles) && job.tiles.length > 0) {
      if (!isStonePaver) job.wantCobble = false;
      const targetTier = job.wantCobble ? 2 : 1;
      while (job.idx < job.tiles.length) {
        const pair = job.tiles[job.idx];
        if (!pair || pair.length < 2) { job.idx++; continue; }
        const jx = pair[0] | 0;
        const jy = pair[1] | 0;
        if (!world.inBounds(jx, jy)) { job.idx++; continue; }
        const rKind = world.roadGrid[jy * W + jx];
        if (rKind >= targetTier) { job.idx++; continue; }
        if (!world.canPlaceRoadTile(jx, jy, job.wantCobble, false)) { job.idx++; continue; }
        if (job.wantCobble && rKind === 0 && world.grid[jy][jx].type === T.COBBLE_ROAD) { job.idx++; continue; }
        break;
      }
      if (job.idx >= job.tiles.length) {
        this._roadJob = null;
        job = null;
        this.clearWorkErrand('cobble_road');
        this._paveScanCooldownUntil = world.tickCount + 15;
      }
    } else if (job) {
      this._roadJob = null;
      job = null;
    }

    if (!job) {
      if (world.tickCount < (this._paveScanCooldownUntil || 0)) return false;
      if (npcs && npcs.length > 0) {
        let activePavers = 0;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || !o.alive || o === this) continue;
          const oj = o._roadJob;
          if (oj && Array.isArray(oj.tiles) && oj.idx < oj.tiles.length) activePavers++;
        }
        if (activePavers >= (isStonePaver ? 4 : 3)) return false;
      }
      const plan = world.findNextRoadPlanForMason(this, npcs, { allowCobble: isStonePaver });
      if (!plan || !Array.isArray(plan.tiles) || plan.tiles.length === 0) {
        this._paveScanCooldownUntil = world.tickCount + 45;
        this.clearWorkErrand('cobble_road');
        return false;
      }
      if (!isStonePaver) plan.wantCobble = false;
      plan.skipped = 0;
      this._roadJob = plan;
      job = plan;
    }

    if (!isStonePaver) job.wantCobble = false;

    // Handle stone requirements for cobble segments (seamlessly downgrade spine/spur to free packed-earth if below reserve!)
    if (job.wantCobble && this.inventory.stone < 1) {
      const storedStone = world.getVillageStoredStone ? world.getVillageStoredStone() : 0;
      if (storedStone >= reserve) {
        const wantQty = Math.min(3, Math.max(1, this.freeCarrySpace ? this.freeCarrySpace() : 1));
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', wantQty, 48)) {
          this.commitWorkErrand(world, 'cobble_road', 90, 'cobble_road', job.tiles[job.idx][0], job.tiles[job.idx][1]);
          this.action = 'Fetching stone for cobble road';
          return true;
        }
      }
      if (job.kind === 'cobble_upgrade') {
        this._roadJob = null;
        this._paveScanCooldownUntil = world.tickCount + 60;
        this.clearWorkErrand('cobble_road');
        return false;
      }
      job.wantCobble = false;
    }

    const abortRoadJob = () => {
      if (job && job.targetKey && world) {
        if (!world._roadSkipUntil) world._roadSkipUntil = Object.create(null);
        world._roadSkipUntil[job.targetKey] = (world.tickCount || 0) + 420;
      }
      this._roadJob = null;
      this._paveScanCooldownUntil = world.tickCount + 60;
      this.clearWorkErrand('cobble_road');
    };

    const pair = job.tiles[job.idx];
    const tx = pair[0] | 0;
    const ty = pair[1] | 0;
    this.commitWorkErrand(world, 'cobble_road', 75, 'cobble_road', tx, ty);
    const d = Math.abs(tx - this.x) + Math.abs(ty - this.y);
    if (d <= 1) {
      let ok = false;
      if (job.wantCobble && isStonePaver && this.inventory.stone >= 1) {
        ok = world.paveCobbleRoadAt(tx, ty, this);
        if (ok) {
          this.inventory.stone = Math.max(0, this.inventory.stone - 1);
          this.action = 'Paving cobble road';
          if (!this.milestones.cobbleRoad) {
            this.milestones.cobbleRoad = true;
            this.say('Laying fitted cobblestones—mud, deep snow, and brushfire stop here!', 'eureka', false, 'Paved a cobble trade road!');
            if (typeof log === 'function') {
              log(`${this.name} (${this.getRoleLabel()}) began paving a stone Cobble Road at (${tx},${ty})!`, 'build', { pos: [tx, ty], npcId: this.id });
            }
          }
        }
      } else {
        ok = world.pavePackedEarthAt(tx, ty, this);
        if (ok) {
          this.action = 'Grading packed-earth lane';
        }
      }
      if (ok) {
        job.idx++;
        job.skipped = 0;
        this._didStationaryWork = true;
        this.moveCooldown = 2;
        if (job.idx >= job.tiles.length) {
          this._roadJob = null;
          this.clearWorkErrand('cobble_road');
          this._paveScanCooldownUntil = world.tickCount + 15;
        }
        return true;
      }
      job.idx++;
      job.skipped = (job.skipped || 0) + 1;
      if (job.skipped >= 3 || job.idx >= job.tiles.length) {
        abortRoadJob();
      }
      return false;
    }

    if (this.moveToward(world, tx, ty) || (this.moveAdjacentTo && this.moveAdjacentTo(world, tx, ty))) {
      this.action = job.wantCobble ? 'Paving cobble road' : 'Grading packed-earth lane';
      return true;
    }

    if (this.blacklistTarget) this.blacklistTarget(world, tx, ty, 120);
    job.idx++;
    job.skipped = (job.skipped || 0) + 1;
    if (job.skipped >= 3 || job.idx >= job.tiles.length) {
      abortRoadJob();
    }
    return false;
  },

  // v1.1.9 / v1.1.9c: Civic Watchhouse / Stone Gaol Trigger, Multi-Pass Fallback Site Planner & High-Priority Construction
  isCivicGaolTriggerMet(world) {
    if (!world || (world.gaolEstateId > 0 && world.gaol)) return false;
    if (world.gaolProject) return true;

    let residentialEstates = 0;
    let hasStoneManor = Boolean(world.stats && (world.stats.stoneManors || 0) >= 1);
    if (world.estates) {
      for (let i = 0; i < world.estates.length; i++) {
        const est = world.estates[i];
        if (!est || est.isGaol) continue;
        residentialEstates++;
        if (est.isStoneManor) hasStoneManor = true;
      }
    }
    if (residentialEstates < 1) return false;
    const disorderCount = ((world.stats && world.stats.thefts) || 0) + ((world.stats && world.stats.skirmishes) || 0);
    if ((world.day || 1) >= 6 || hasStoneManor) return true;
    return residentialEstates >= 2 && disorderCount >= 3;
  },

  isCivicGaolPriorityReady(world) {
    if (!world || this.isOffMapOrOut(world)) return false;
    if (this.isExiled || this.isImprisoned || this.isCondemned || this.getStage() === 'Child') return false;
    if (this.calling !== 'Watchman' && this.calling !== 'Mason' && !this.hasTrait('master_mason')) return false;
    if (this.hunger < 42 || this.warmth < 40) return false;
    if (world.gaolEstateId > 0 && world.gaol) return false;
    if (!world.gaolProject && this.onCd(Sim.CD.GAOL_SCAN, world.tickCount)) return false;
    return this.isCivicGaolTriggerMet(world);
  },

  acquireCivicGaolMaterial(world, npcs, mat, log) {
    const T = Sim.CONFIG.TILES;
    if (this.freeCarrySpace() < 1) {
      if (this.inventory.berries > 1) this.inventory.berries--;
      else if (mat === 'stone' && this.inventory.wood > 1) this.inventory.wood--;
      else if (mat === 'wood' && this.inventory.stone > 3) this.inventory.stone--;
      else if (this.inventory.berries > 0 && this.hunger > 60) this.inventory.berries--;
    }
    if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, mat, 1, 28)) {
      this.commitWorkErrand(world, 'civic_gaol', 90);
      return true;
    }
    const nodeType = mat === 'stone' ? T.STONE_NODE : T.TREE;
    const label = mat === 'stone' ? 'Quarrying stone for Town Jail' : 'Cutting timber for jail bunk & lantern';
    if (this.seekAndHarvest(world, nodeType, label, log, false, 84)) {
      this.commitWorkErrand(world, 'civic_gaol', 90);
      return true;
    }
    // Fallback when nearby raw quarries are depleted: draw 1 block/plank from friendly village storage or stray ruins
    const store = this.findNearestReachableStorage(world, 76, (tile, sx, sy) => {
      if (!tile.storage || (tile.storage[mat] || 0) <= 0) return false;
      return this.isFriendlyStorage(world, tile, sx, sy);
    });
    if (store) {
      const d = Math.abs(store.x - this.x) + Math.abs(store.y - this.y);
      if (d <= 1) {
        const st = world.grid[store.y][store.x].storage;
        if (st && st[mat] > 0 && this.freeCarrySpace() > 0) {
          st[mat]--;
          this.inventory[mat]++;
          this.commitWorkErrand(world, 'civic_gaol', 90);
          this.action = `Fetching ${mat} for Town Jail`;
          this._didStationaryWork = true;
          this.moveCooldown = 2;
          return true;
        }
      } else if (this.moveAdjacentTo(world, store.x, store.y)) {
        this.commitWorkErrand(world, 'civic_gaol', 90);
        this.action = `Fetching ${mat} for Town Jail`;
        return true;
      }
    }
    if (mat === 'stone' && this.trySalvageRuin(world, npcs, 'stone', log)) {
      this.commitWorkErrand(world, 'civic_gaol', 90);
      return true;
    }
    return false;
  },

  planCivicGaolSite(world, npcs) {
    const T = Sim.CONFIG.TILES;

    // Prefer residential hub centroid on the builder's own landmass sector so hubX/hubY never lands inside water!
    let sameSumX = 0, sameSumY = 0, sameCount = 0;
    let allSumX = 0, allSumY = 0, allCount = 0;
    for (let i = 0; i < world.estates.length; i++) {
      const est = world.estates[i];
      if (!est || est.isGaol) continue;
      const cx = (est.minX + est.maxX) * 0.5;
      const cy = (est.minY + est.maxY) * 0.5;
      allSumX += cx;
      allSumY += cy;
      allCount++;
      const sameBank = world.isSameRiverBank
        ? world.isSameRiverBank(this.x, this.y, Math.round(cx), Math.round(cy))
        : true;
      if (sameBank) {
        sameSumX += cx;
        sameSumY += cy;
        sameCount++;
      }
    }
    const hubX = sameCount > 0 ? Math.round(sameSumX / sameCount) : (allCount > 0 ? Math.round(allSumX / allCount) : this.x);
    const hubY = sameCount > 0 ? Math.round(sameSumY / sameCount) : (allCount > 0 ? Math.round(allSumY / allCount) : this.y);

    // Multi-pass fallback:
    // Pass 0: Ideal central plot (radius 18, avoids private lotEstateGrid yards, overwrites DIRT_PATH if needed)
    // Pass 1: Expanded town-edge fallback (radius 30, allows DIRT_PATH + non-wall lot buffers + tree/bush clearing across 5x4, 4x4, 5x5)
    // Pass 2: Full-valley reachable patch fallback across entire map so busy 13+ estate valleys never silently fail!
    const hasZones = Boolean(world._zonedTileCount > 0 && world.zoneGrid && world.scoreFootprintForZone);
    const passConfigs = hasZones
      ? [
          { radX: world.w, radY: world.h, allowLotYard: true, sizes: [[5, 5], [5, 4], [4, 5]], zoneTier: 'municipal_only' },
          { radX: world.w, radY: world.h, allowLotYard: true, sizes: [[5, 5], [5, 4], [4, 5]], zoneTier: 'non_forbidden' },
          { radX: world.w, radY: world.h, allowLotYard: true, sizes: [[5, 5], [5, 4], [4, 5]], zoneTier: 'fallback' }
        ]
      : [
          { radX: 18, radY: 16, allowLotYard: false, sizes: [[5, 5], [5, 4], [4, 5]], zoneTier: 'none' },
          { radX: 30, radY: 24, allowLotYard: true,  sizes: [[5, 5], [5, 4], [4, 5]], zoneTier: 'none' },
          { radX: 64, radY: 42, allowLotYard: true,  sizes: [[5, 5], [5, 4], [4, 5]], zoneTier: 'none' }
        ];

    for (let pIdx = 0; pIdx < passConfigs.length; pIdx++) {
      const cfg = passConfigs[pIdx];
      let bestSite = null;
      let bestScore = -99999;

      for (let sIdx = 0; sIdx < cfg.sizes.length; sIdx++) {
        const gw = cfg.sizes[sIdx][0];
        const gh = cfg.sizes[sIdx][1];
        const minY = Math.max(2, hubY - cfg.radY);
        const maxY = Math.min(world.h - gh - 3, hubY + cfg.radY);
        const minX = Math.max(2, hubX - cfg.radX);
        const maxX = Math.min(world.w - gw - 3, hubX + cfg.radX);

        for (let y0 = minY; y0 <= maxY; y0++) {
          for (let x0 = minX; x0 <= maxX; x0++) {
            let munBonus = 0;
            if (cfg.zoneTier === 'municipal_only' || cfg.zoneTier === 'non_forbidden') {
              const zg = world.scoreFootprintForZone(x0, y0, gw, gh, 'municipal');
              if (zg.restricted) continue;
              if (cfg.zoneTier === 'municipal_only' && zg.municipal <= 0) continue;
              munBonus = zg.total > 0 ? ((zg.municipal / zg.total) * 260) : 0;
            }
            let valid = true;
            let treePenalty = 0;
            let lotPenalty = 0;
            let roadPenalty = 0;

            // Check 5x4 / 4x4 / 5x5 footprint + 1-tile alley margin (allowing trees/bushes & DIRT_PATH on margin/interior!)
            for (let y = y0 - 1; y <= y0 + gh && valid; y++) {
              const rOff = y * world.w;
              for (let x = x0 - 1; x <= x0 + gw; x++) {
                const tile = world.grid[y][x];
                const tp = tile.type;
                const onMargin = (x === x0 - 1 || x === x0 + gw || y === y0 - 1 || y === y0 + gh);

                if (tile.isIndoors || tile.onFire || tp === T.WATER || tp === T.CLIFF ||
                    (world.roomGrid && world.roomGrid[rOff + x] > 0) ||
                    (world.structureEstateGrid && world.structureEstateGrid[rOff + x] > 0) ||
                    (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(x, y)) ||
                    (world.isTileInAnyCivicZone
                      ? world.isTileInAnyCivicZone(x, y, 'gaol', 1, 1, 1, 2, 3, true)
                      : ((world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(x, y, 3, 3)) ||
                         (world.isTileInMootHallZone && world.isTileInMootHallZone(x, y, 1, true)))) ||
                    Sim.isWallTile(tp) ||
                    Sim.isAnyDoorTile(tp) || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
                    tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H ||
                    tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK) {
                  valid = false;
                  break;
                }

                if (onMargin) {
                  if (world.isBridgeApproachTile && world.isBridgeApproachTile(x, y)) {
                    valid = false;
                    break;
                  }
                  if (tp === T.TREE || tp === T.BERRY_BUSH) {
                    treePenalty += 0.5;
                  }
                } else {
                  // Inside actual Gaol footprint: never overwrite boulders, Tier-2 veins/ironwood, cobble roads, storage, hearths, lamps, memorials, specialist props, player decor, or plot access buffers
                  if ((world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(tile)) ||
                      (world.isHardNaturalObstacle ? world.isHardNaturalObstacle(tp) : tp === T.STONE_NODE) ||
                      (world.isSpecialistPropTile && world.isSpecialistPropTile(tp)) ||
                      tp === T.COBBLE_ROAD || tp.isStorage || tp.isFloor ||
                      tp === T.HEARTH || tp === T.CAMPFIRE || tp === T.BLOOMERY || tp === T.ANVIL || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER ||
                      tp === T.MEMORIAL || tp.isLamp ||
                      (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(x, y, 1))) {
                    valid = false;
                    break;
                  }
                  if (this.blocksAnyDoorway(world, x, y)) {
                    valid = false;
                    break;
                  }
                  const lotEid = world.lotEstateGrid ? world.lotEstateGrid[rOff + x] : 0;
                  if (lotEid > 0) {
                    if (!cfg.allowLotYard) {
                      valid = false;
                      break;
                    }
                    lotPenalty += 4;
                  }
                  if (world.roadGrid && world.roadGrid[rOff + x] === 1) {
                    roadPenalty += 1.5; // DIRT_PATH is explicitly overwriteable when open grass is scarce
                  }
                  if (tp === T.TREE || tp === T.BERRY_BUSH) {
                    treePenalty += 2;
                  }
                }
              }
            }
            if (!valid) continue;

            // Avoid colliding with ANY active planned project (residential or civic, incl. Moot Hall & forecourt!)
            if (world.overlapsAnyPlannedProject &&
                world.overlapsAnyPlannedProject(x0, y0, gw, gh, 1, null, npcs)) {
              continue;
            }

            // Orient front CELL_DOOR + IRON_BAR_WALL face toward the village hub (trying both North & South faces if one stoop is blocked!)
            const preferSouth = (hubY >= y0 + (gh >> 1));
            let chosenFace = null;
            for (let f = 0; f < 2; f++) {
              const southFace = f === 0 ? preferSouth : !preferSouth;
              const doorY = southFace ? (y0 + gh - 1) : y0;
              const stoopY = southFace ? (y0 + gh) : (y0 - 1);
              const doorX = x0 + 2;
              const barX = x0 + 1;
              if (!world.inBounds(doorX, stoopY) || !world.inBounds(barX, stoopY)) continue;
              const stp = world.grid[stoopY][doorX].type;
              const btp = world.grid[stoopY][barX].type;
              const stpHard = world.isHardNaturalObstacle ? world.isHardNaturalObstacle(stp) : (stp === T.STONE_NODE);
              const btpHard = world.isHardNaturalObstacle ? world.isHardNaturalObstacle(btp) : (btp === T.STONE_NODE);
              const stoopClearable = (stp.walkable || stp === T.TREE || stp === T.BERRY_BUSH) &&
                                     !stpHard && !stp.isStorage && !stp.isLamp && !stp.isDoor &&
                                     stp !== T.CAMPFIRE && stp !== T.HEARTH && stp !== T.BLOOMERY && stp !== T.MEMORIAL;
              const barViewClear = !btp.isStorage && !btpHard && btp !== T.WATER && btp !== T.BLOOMERY;
              if (!stoopClearable || !barViewClear) continue;
              chosenFace = {
                southFace,
                doorX,
                doorY,
                stoopX: doorX,
                stoopY,
                barX,
                barY: doorY,
                lampWallX: x0 + (gw >= 5 ? 3 : gw - 1),
                lampWallY: doorY,
                bedX: x0 + 1,
                bedY: southFace ? (y0 + 1) : (y0 + gh - 2)
              };
              break;
            }
            if (!chosenFace) continue;

            // Verify builder can actually reach this bank/site via BFS!
            let reachX = chosenFace.stoopX;
            let reachY = chosenFace.stoopY;
            if (!this.isPassableForPath(world.grid[reachY][reachX])) {
              reachX = -1;
              for (let k = 0; k < 8; k++) {
                const ax = chosenFace.stoopX + DIRS_8[k][0];
                const ay = chosenFace.stoopY + DIRS_8[k][1];
                if (world.inBounds(ax, ay) && this.isPassableForPath(world.grid[ay][ax])) {
                  reachX = ax;
                  reachY = ay;
                  break;
                }
              }
            }
            if (reachX < 0) continue;
            if (!(reachX === this.x && reachY === this.y) && !this.canReachTileBFS(world, reachX, reachY, 58)) {
              continue;
            }

            const distHub = Math.abs((x0 + (gw >> 1)) - hubX) + Math.abs((y0 + (gh >> 1)) - hubY);
            const distSelf = Math.abs((x0 + (gw >> 1)) - this.x) + Math.abs((y0 + (gh >> 1)) - this.y);
            const sizeBonus = (gw === 5 && gh === 4) ? 8 : (gw * gh >= 20 ? 5 : 0);
            const hubFit = distHub < 4 ? -14 : -Math.abs(distHub - 8) * 1.8;
            const score = 120 + munBonus + sizeBonus + hubFit - distSelf * 0.45 - treePenalty - lotPenalty - roadPenalty;
            if (score > bestScore) {
              bestScore = score;
              bestSite = {
                x0,
                y0,
                w: gw,
                h: gh,
                doorX: chosenFace.doorX,
                doorY: chosenFace.doorY,
                stoopX: chosenFace.stoopX,
                stoopY: chosenFace.stoopY,
                barX: chosenFace.barX,
                barY: chosenFace.barY,
                lampWallX: chosenFace.lampWallX,
                lampWallY: chosenFace.lampWallY,
                bedX: chosenFace.bedX,
                bedY: chosenFace.bedY,
                fallbackPass: pIdx,
                ticksSpent: 0
              };
            }
          }
        }
      }
      if (bestSite) return bestSite;
    }
    return null;
  },

  // v1.1.9b: Select a walkable work tile at Chebyshev distance 1 from (wx, wy) strictly OUTSIDE the Gaol perimeter
  // (falling back to interior floor ONLY if an open doorway path exists, NEVER onto (wx, wy) or an unbuilt Gaol wall slot!)
  findGaolWorkStandTile(world, gp, wx, wy, exteriorOnly = false) {
    const T = Sim.CONFIG.TILES;
    let bestX = -1;
    let bestY = -1;
    let bestScore = 99999;

    // Pass 1: Strictly OUTSIDE the Gaol [x0 .. x0+w-1, y0 .. y0+h-1] bounding box at Chebyshev distance 1
    for (let i = 0; i < 8; i++) {
      const nx = wx + DIRS_8[i][0];
      const ny = wy + DIRS_8[i][1];
      if (!world.inBounds(nx, ny)) continue;
      const insideBox = (nx >= gp.x0 && nx < gp.x0 + gp.w && ny >= gp.y0 && ny < gp.y0 + gp.h);
      if (insideBox) continue;
      const nt = world.grid[ny][nx];
      if (!this.isPassableForPath(nt) || this.isTargetBlacklisted(world, nx, ny)) continue;
      if (!(nx === this.x && ny === this.y) && !this.canReachTileBFS(world, nx, ny, 76)) continue;
      const orthBonus = i < 4 ? -0.25 : 0;
      const sc = Math.abs(nx - this.x) + Math.abs(ny - this.y) + orthBonus;
      if (sc < bestScore) {
        bestScore = sc;
        bestX = nx;
        bestY = ny;
      }
    }
    if (bestX >= 0 || exteriorOnly) {
      return bestX >= 0 ? { x: bestX, y: bestY } : null;
    }

    // Pass 2: Interior non-perimeter floor tile ONLY if the cell doorway is still open and reachable
    const doorOpen = world.inBounds(gp.doorX, gp.doorY) && world.grid[gp.doorY][gp.doorX].type !== T.CELL_DOOR &&
                     this.isPassableForPath(world.grid[gp.doorY][gp.doorX]);
    if (doorOpen) {
      for (let i = 0; i < 8; i++) {
        const nx = wx + DIRS_8[i][0];
        const ny = wy + DIRS_8[i][1];
        if (!world.inBounds(nx, ny)) continue;
        const strictlyInterior = (nx > gp.x0 && nx < gp.x0 + gp.w - 1 && ny > gp.y0 && ny < gp.y0 + gp.h - 1);
        if (!strictlyInterior) continue;
        const nt = world.grid[ny][nx];
        if (!this.isPassableForPath(nt) || this.isTargetBlacklisted(world, nx, ny)) continue;
        if (!(nx === this.x && ny === this.y) && !this.canReachTileBFS(world, nx, ny, 76)) continue;
        const sc = Math.abs(nx - this.x) + Math.abs(ny - this.y);
        if (sc < bestScore) {
          bestScore = sc;
          bestX = nx;
          bestY = ny;
        }
      }
    }
    return bestX >= 0 ? { x: bestX, y: bestY } : null;
  },

  stepOutsideGaolFootprint(world, gp, preferNearX = -1, preferNearY = -1) {
    // 1. Try an immediate 1-tile valid step onto the 1-tile exterior apron outside [gp.x0..gp.x0+gp.w-1, gp.y0..gp.y0+gp.h-1]
    let bestStepX = -1;
    let bestStepY = -1;
    let bestStepScore = 99999;
    for (let i = 0; i < 8; i++) {
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (!world.inBounds(nx, ny)) continue;
      if (nx >= gp.x0 && nx < gp.x0 + gp.w && ny >= gp.y0 && ny < gp.y0 + gp.h) continue;
      if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      let sc = i >= 4 ? 0.3 : 0;
      if (preferNearX >= 0 && preferNearY >= 0) {
        const withinReach = Math.abs(nx - preferNearX) <= 1 && Math.abs(ny - preferNearY) <= 1;
        sc += withinReach ? -10 : (Math.abs(nx - preferNearX) + Math.abs(ny - preferNearY));
      }
      if (sc < bestStepScore) {
        bestStepScore = sc;
        bestStepX = nx;
        bestStepY = ny;
      }
    }
    if (bestStepX >= 0) {
      this.commitFootstep(world, bestStepX, bestStepY, 1);
      return true;
    }

    // 2. Otherwise path toward the nearest walkable exterior apron tile around gp (or gp.stoopX, gp.stoopY)
    let bestApronX = -1;
    let bestApronY = -1;
    let bestApronD = 99999;
    for (let y = gp.y0 - 1; y <= gp.y0 + gp.h; y++) {
      for (let x = gp.x0 - 1; x <= gp.x0 + gp.w; x++) {
        if (x >= gp.x0 && x < gp.x0 + gp.w && y >= gp.y0 && y < gp.y0 + gp.h) continue;
        if (!world.inBounds(x, y)) continue;
        if (!this.isPassableForPath(world.grid[y][x])) continue;
        const nearBonus = (preferNearX >= 0 && Math.abs(x - preferNearX) <= 1 && Math.abs(y - preferNearY) <= 1) ? -6 : 0;
        const d = Math.abs(x - this.x) + Math.abs(y - this.y) + nearBonus;
        if (d < bestApronD && this.canReachTileBFS(world, x, y, 20)) {
          bestApronD = d;
          bestApronX = x;
          bestApronY = y;
        }
      }
    }
    if (bestApronX >= 0 && this.moveToward(world, bestApronX, bestApronY)) {
      return true;
    }
    if (world.inBounds(gp.stoopX, gp.stoopY) && this.moveToward(world, gp.stoopX, gp.stoopY)) {
      return true;
    }
    return false;
  },

  nudgeOthersOffGaolTile(world, npcs, gp, tx, ty) {
    if (!npcs) return;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || o.isOffMapOrOut(world)) continue;
      if (o.x !== tx || o.y !== ty) continue;
      o.isSleeping = false;
      let movedOut = false;
      for (let k = 0; k < 8; k++) {
        const nx = o.x + DIRS_8[k][0];
        const ny = o.y + DIRS_8[k][1];
        if (!world.inBounds(nx, ny)) continue;
        if (nx >= gp.x0 && nx < gp.x0 + gp.w && ny >= gp.y0 && ny < gp.y0 + gp.h) continue;
        if (o.canStepBetween(world, o.x, o.y, nx, ny)) {
          o.commitFootstep(world, nx, ny, 1);
          movedOut = true;
          break;
        }
      }
      if (!movedOut && world.inBounds(gp.stoopX, gp.stoopY)) {
        o.x = gp.stoopX;
        o.y = gp.stoopY;
        o.rx = gp.stoopX;
        o.ry = gp.stoopY;
      }
    }
  },

  tryBuildCivicGaol(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world)) return false;
    if (this.isExiled || this.isImprisoned || this.isCondemned || this.getStage() === 'Child') return false;
    if (this.calling !== 'Watchman' && this.calling !== 'Mason' && !this.hasTrait('master_mason')) return false;
    if (this.hunger < 42 || this.warmth < 40) return false;
    if (world.gaolEstateId > 0 && world.gaol) {
      world.gaolProject = null;
      this.clearWorkErrand('civic_gaol');
      return false;
    }

    // v1.1.9c Gate Check: Trigger cleanly once world.day >= 6 OR stoneManors >= 1 OR (thefts + skirmishes >= 3)
    // as long as >= 1 Watchman/Mason is alive—WITHOUT requiring pre-stockpiled stone reserves before laying the blueprint!
    if (!world.gaolProject) {
      if (!this.isCivicGaolTriggerMet(world)) return false;
      if (this.onCd(Sim.CD.GAOL_SCAN, world.tickCount)) return false;
    }

    const T = Sim.CONFIG.TILES;
    if (!world.gaolProject) {
      const site = this.planCivicGaolSite(world, npcs);
      if (!site) {
        this.setCd(Sim.CD.GAOL_SCAN, world.tickCount + 75);
        return false;
      }
      world.gaolProject = site;
      this.commitWorkErrand(world, 'civic_gaol', 120);
      this.say('Laying foundation for a Town Jail to hold & reform lawbreakers!', 'eureka', false, 'Started building the Town Jail!');
      if (Sim.Logger) {
        Sim.Logger.record('ESTATE_EXPAND', `${this.name} (${this.getRoleLabel()}) planned ${site.w}x${site.h} Town Jail at (${site.x0},${site.y0}) [door (${site.doorX},${site.doorY}), pass=${site.fallbackPass || 0}]`, {
          subtype: 'stone_gaol_planned',
          builder: this.name,
          builderId: this.id,
          calling: this.calling,
          x0: site.x0,
          y0: site.y0,
          w: site.w,
          h: site.h,
          doorPos: [site.doorX, site.doorY],
          barPos: [site.barX, site.barY],
          fallbackPass: site.fallbackPass || 0,
          pos: [site.doorX, site.doorY]
        }, world);
      }
      if (typeof log === 'function') {
        log(
          `${this.name} (${this.getRoleLabel()}) staked out the Town Jail (${site.w}x${site.h}) near (${site.doorX},${site.doorY})!`,
          'build',
          { pos: [site.doorX, site.doorY], npcId: this.id }
        );
      }
    }

    const gp = world.gaolProject;
    gp.ticksSpent = (gp.ticksSpent || 0) + 1;
    if (gp.ticksSpent > 2200) {
      world.gaolProject = null;
      this.setCd(Sim.CD.GAOL_SCAN, world.tickCount + 90);
      this.clearWorkErrand('civic_gaol');
      return false;
    }

    // Phase 1: Clear any tree/bush inside the entire Gaol footprint (including perimeter & doorway!) + front stoop
    // from the nearest reachable outer edge inward, and raise all perimeter STONE_WALLs + IRON_BAR_WALL!
    let nextWall = null;
    let missingStoneCount = 0;
    let nextClear = null;
    let bestClearScore = 99999;
    let bestWallScore = 9999;

    const considerClearTile = (cx, cy) => {
      if (!world.inBounds(cx, cy)) return;
      const ctp = world.grid[cy][cx].type;
      if (ctp !== T.TREE && ctp !== T.BERRY_BUSH) return;
      let hasPassableAdj = false;
      for (let k = 0; k < 4; k++) {
        const ax = cx + DIRS_4[k][0];
        const ay = cy + DIRS_4[k][1];
        if (world.inBounds(ax, ay) && this.isPassableForPath(world.grid[ay][ax])) {
          hasPassableAdj = true;
          break;
        }
      }
      const d = Math.abs(cx - this.x) + Math.abs(cy - this.y);
      const sc = d + (hasPassableAdj ? 0 : 200);
      if (sc < bestClearScore) {
        bestClearScore = sc;
        nextClear = { x: cx, y: cy };
      }
    };

    considerClearTile(gp.stoopX, gp.stoopY);
    considerClearTile(gp.barX, gp.stoopY);

    for (let y = gp.y0; y < gp.y0 + gp.h; y++) {
      for (let x = gp.x0; x < gp.x0 + gp.w; x++) {
        const tile = world.grid[y][x];
        if (tile.onFire || tile.type === T.WATER ||
            (world.isHardNaturalObstacle && world.isHardNaturalObstacle(tile.type))) {
          world.gaolProject = null;
          this.clearWorkErrand('civic_gaol');
          return false;
        }
        if (tile.type === T.TREE || tile.type === T.BERRY_BUSH) {
          considerClearTile(x, y);
        }
        const onPerim = (x === gp.x0 || x === gp.x0 + gp.w - 1 || y === gp.y0 || y === gp.y0 + gp.h - 1);
        if (!onPerim) continue;
        if (x === gp.doorX && y === gp.doorY) continue; // Keep doorway open until interior bed & floor are placed!

        const wantType = (x === gp.barX && y === gp.barY) ? T.IRON_BAR_WALL : T.STONE_WALL;
        if (tile.type !== wantType) {
          missingStoneCount++;
          const cheb = Math.max(Math.abs(x - this.x), Math.abs(y - this.y));
          const manh = Math.abs(x - this.x) + Math.abs(y - this.y);
          // Strongly prefer a wall slot already at Chebyshev distance 1 (immediately placeable without moving!) over standing on (x,y)!
          const sc = cheb === 1 ? (manh * 0.25) : (cheb === 0 ? 12 : (2 + manh));
          if (sc < bestWallScore) {
            bestWallScore = sc;
            nextWall = { x, y, wantType };
          }
        }
      }
    }

    // If a tree/bush inside gp is still surrounded by outer apron trees, chop the nearest reachable 1-tile apron tree first!
    if (nextClear && bestClearScore >= 200) {
      for (let y = gp.y0 - 1; y <= gp.y0 + gp.h; y++) {
        for (let x = gp.x0 - 1; x <= gp.x0 + gp.w; x++) {
          if (x >= gp.x0 && x < gp.x0 + gp.w && y >= gp.y0 && y < gp.y0 + gp.h) continue;
          considerClearTile(x, y);
        }
      }
    }

    // If an unbuilt Gaol wall slot is boxed in on the exterior apron by trees/bushes, clear 1 adjacent apron tree first!
    if (!nextClear && nextWall) {
      const testStand = this.findGaolWorkStandTile(world, gp, nextWall.x, nextWall.y, true) ||
                        this.findGaolWorkStandTile(world, gp, nextWall.x, nextWall.y, false);
      if (!testStand) {
        for (let i = 0; i < 8; i++) {
          const ax = nextWall.x + DIRS_8[i][0];
          const ay = nextWall.y + DIRS_8[i][1];
          if (!world.inBounds(ax, ay)) continue;
          if (ax >= gp.x0 && ax < gp.x0 + gp.w && ay >= gp.y0 && ay < gp.y0 + gp.h) continue;
          const atp = world.grid[ay][ax].type;
          if (atp === T.TREE || atp === T.BERRY_BUSH) {
            nextClear = { x: ax, y: ay };
            break;
          }
        }
      }
    }

    if (nextClear) {
      if (this.x === nextClear.x && this.y === nextClear.y) {
        this.stepOutsideGaolFootprint(world, gp, nextClear.x, nextClear.y);
      }
      const inClearReach = Math.abs(nextClear.x - this.x) <= 1 && Math.abs(nextClear.y - this.y) <= 1 &&
                           !(this.x === nextClear.x && this.y === nextClear.y);
      if (inClearReach) {
        if (world.grid[nextClear.y][nextClear.x].type === T.TREE && this.freeCarrySpace() > 0) {
          this.inventory.wood++;
        } else if (world.grid[nextClear.y][nextClear.x].type === T.BERRY_BUSH && this.freeCarrySpace() > 0) {
          this.inventory.berries++;
        }
        world.setTile(nextClear.x, nextClear.y, T.DIRT, null, this);
        this.commitWorkErrand(world, 'civic_gaol', 90);
        this.action = 'Clearing site for Town Jail';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      const clearStand = this.findGaolWorkStandTile(world, gp, nextClear.x, nextClear.y, false);
      if (clearStand && this.moveToward(world, clearStand.x, clearStand.y)) {
        this.commitWorkErrand(world, 'civic_gaol', 90);
        this.action = 'Heading to clear Town Jail site';
        return true;
      }
      if (this.moveAdjacentTo(world, nextClear.x, nextClear.y)) {
        this.commitWorkErrand(world, 'civic_gaol', 90);
        this.action = 'Heading to clear Town Jail site';
        return true;
      }
      return false;
    }

    if (nextWall) {
      // Quarry up to a 4-stone batch when already at a stone quarry so builders don't walk 40 tiles per single stone!
      const batchGoal = Math.min(4, missingStoneCount + 1);
      if (this.inventory.stone < 1) {
        this._gaolStoneBatch = true;
        return this.acquireCivicGaolMaterial(world, npcs, 'stone', log);
      }
      if (this._gaolStoneBatch && this.inventory.stone < batchGoal && this.freeCarrySpace() > 0) {
        const nearNode = this.findNearestReachableTile(world, T.STONE_NODE, 3);
        if (nearNode && this.acquireCivicGaolMaterial(world, npcs, 'stone', log)) {
          return true;
        }
        this._gaolStoneBatch = false;
      } else {
        this._gaolStoneBatch = false;
      }

      const onGaolBox = (this.x >= gp.x0 && this.x < gp.x0 + gp.w && this.y >= gp.y0 && this.y < gp.y0 + gp.h);
      if ((this.x === nextWall.x && this.y === nextWall.y) || onGaolBox) {
        const steppedOut = this.stepOutsideGaolFootprint(world, gp, nextWall.x, nextWall.y);
        const nowOutside = !(this.x >= gp.x0 && this.x < gp.x0 + gp.w && this.y >= gp.y0 && this.y < gp.y0 + gp.h);
        const nowAdjacent = Math.abs(this.x - nextWall.x) <= 1 && Math.abs(this.y - nextWall.y) <= 1 &&
                            !(this.x === nextWall.x && this.y === nextWall.y);
        // Place immediately as soon as we step clear onto an adjacent exterior apron tile (zero ping-pong!)
        if (nowOutside && nowAdjacent) {
          this.nudgeOthersOffGaolTile(world, npcs, gp, nextWall.x, nextWall.y);
          world.setTile(nextWall.x, nextWall.y, nextWall.wantType, null, this);
          this.inventory.stone--;
          this.action = nextWall.wantType === T.IRON_BAR_WALL ? 'Fitting iron jail bars!' : 'Raising Town Jail walls';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (steppedOut) {
          this.commitWorkErrand(world, 'civic_gaol', 90);
          this.action = 'Stepping clear of jail wall';
          return true;
        }
        return false;
      }

      const withinWallReach = Math.abs(this.x - nextWall.x) <= 1 && Math.abs(this.y - nextWall.y) <= 1 &&
                              !(this.x === nextWall.x && this.y === nextWall.y);
      if (withinWallReach) {
        this.nudgeOthersOffGaolTile(world, npcs, gp, nextWall.x, nextWall.y);
        world.setTile(nextWall.x, nextWall.y, nextWall.wantType, null, this);
        this.inventory.stone--;
        this.action = nextWall.wantType === T.IRON_BAR_WALL ? 'Fitting iron jail bars!' : 'Raising Town Jail walls';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }

      const wallStand = this.findGaolWorkStandTile(world, gp, nextWall.x, nextWall.y, true) ||
                        this.findGaolWorkStandTile(world, gp, nextWall.x, nextWall.y, false);
      if (wallStand && this.moveToward(world, wallStand.x, wallStand.y)) {
        this.commitWorkErrand(world, 'civic_gaol', 90, 'civic_gaol', wallStand.x, wallStand.y);
        this.action = 'Heading to build Town Jail';
        return true;
      }
      this.blacklistTarget(world, nextWall.x, nextWall.y, 120);
      return false;
    }

    // Phase 2: Lay interior Straw Pallet BED (1 wood) and STONE_FLOOR flagstones while doorway is still open!
    const bedTile = world.grid[gp.bedY][gp.bedX];
    if (bedTile.type !== T.BED) {
      if (this.inventory.wood < 1) {
        return this.acquireCivicGaolMaterial(world, npcs, 'wood', log);
      }
      if (this.x === gp.bedX && this.y === gp.bedY) {
        this.moveToward(world, gp.doorX, gp.doorY);
      }
      const inBedReach = Math.abs(gp.bedX - this.x) <= 1 && Math.abs(gp.bedY - this.y) <= 1 &&
                         !(this.x === gp.bedX && this.y === gp.bedY);
      if (inBedReach) {
        this.nudgeOthersOffGaolTile(world, npcs, gp, gp.bedX, gp.bedY);
        world.setTile(gp.bedX, gp.bedY, T.BED, null, this);
        this.inventory.wood--;
        this.action = 'Placed prisoner straw pallet';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      const bedStand = this.findGaolWorkStandTile(world, gp, gp.bedX, gp.bedY, false);
      if (bedStand && this.moveToward(world, bedStand.x, bedStand.y)) {
        this.commitWorkErrand(world, 'civic_gaol', 90);
        this.action = 'Furnishing Town Jail cell';
        return true;
      }
      return false;
    }

    for (let y = gp.y0 + 1; y < gp.y0 + gp.h - 1; y++) {
      for (let x = gp.x0 + 1; x < gp.x0 + gp.w - 1; x++) {
        if (x === gp.bedX && y === gp.bedY) continue;
        const ft = world.grid[y][x];
        if (ft.type !== T.STONE_FLOOR && this.inventory.stone >= 1) {
          if (Math.abs(x - this.x) <= 1 && Math.abs(y - this.y) <= 1) {
            world.setTile(x, y, T.STONE_FLOOR, null, this);
            this.inventory.stone--;
            this.action = 'Flagstoning Town Jail cell';
            this._didStationaryWork = true;
            this.moveCooldown = 2;
            return true;
          }
        }
      }
    }

    // Phase 3: Evacuate builder & passersby strictly OUTSIDE the Gaol bounding box before hanging the locked CELL_DOOR!
    const insideSelf = (this.x >= gp.x0 && this.x < gp.x0 + gp.w && this.y >= gp.y0 && this.y < gp.y0 + gp.h);
    if (insideSelf) {
      if (this.stepOutsideGaolFootprint(world, gp, gp.doorX, gp.doorY)) {
        this.commitWorkErrand(world, 'civic_gaol', 60);
        if (this.x >= gp.x0 && this.x < gp.x0 + gp.w && this.y >= gp.y0 && this.y < gp.y0 + gp.h) {
          this.action = 'Stepping onto jail stoop to hang cell door';
          return true;
        }
      } else {
        return false;
      }
    }

    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o.isOffMapOrOut(world)) continue;
      if (o.x >= gp.x0 && o.x < gp.x0 + gp.w && o.y >= gp.y0 && o.y < gp.y0 + gp.h) {
        o.x = gp.stoopX;
        o.y = gp.stoopY;
        o.rx = gp.stoopX;
        o.ry = gp.stoopY;
      }
    }

    // Phase 4: Install Locked CELL_DOOR (1 stone) from an exterior stand tile & mount exterior Porch Lantern!
    if (this.inventory.stone < 1) {
      return this.acquireCivicGaolMaterial(world, npcs, 'stone', log);
    }

    const inDoorReach = Math.abs(gp.doorX - this.x) <= 1 && Math.abs(gp.doorY - this.y) <= 1 &&
                        !(this.x === gp.doorX && this.y === gp.doorY) &&
                        !(this.x >= gp.x0 && this.x < gp.x0 + gp.w && this.y >= gp.y0 && this.y < gp.y0 + gp.h);
    if (inDoorReach) {
      world.setTile(gp.doorX, gp.doorY, T.CELL_DOOR, null, this);
      this.inventory.stone--;
      if (world.inBounds(gp.lampWallX, gp.lampWallY) && world.mountPorchLantern) {
        if (this.inventory.wood >= 1) this.inventory.wood--;
        world.mountPorchLantern(gp.lampWallX, gp.lampWallY, this);
      }
      world.recalculateRooms();
      world.gaolProject = null;
      this.clearWorkErrand('civic_gaol');
      this.action = 'Completed Town Jail!';
      this._didStationaryWork = true;
      this.prideTimer = 240;
      this.addJournal(world, 'Constructed the village Town Jail');
      this.say('Town Jail stands ready—iron bars and a strong lock for lawbreakers!', 'eureka', true, 'Completed the Town Jail!');

      if (Sim.Logger) {
        Sim.Logger.record('ESTATE_EXPAND', `${this.name} (${this.getRoleLabel()}) completed the Town Jail (Estate #${world.gaolEstateId}, ${gp.w}x${gp.h}) at (${gp.x0},${gp.y0}) [door (${gp.doorX},${gp.doorY})]`, {
          subtype: 'stone_gaol_completed',
          builder: this.name,
          builderId: this.id,
          calling: this.calling,
          gaolEstateId: world.gaolEstateId,
          x0: gp.x0,
          y0: gp.y0,
          w: gp.w,
          h: gp.h,
          doorPos: [gp.doorX, gp.doorY],
          barPos: [gp.barX, gp.barY],
          pos: [gp.doorX, gp.doorY]
        }, world);
      }
      if (Sim.Meta) Sim.Meta.discover('wonder_stone_gaol', { world });
      if (typeof log === 'function') {
        log(
          `TOWN JAIL COMPLETED! ${this.name} (${this.getRoleLabel()}) erected the Town Jail with iron bars & a locked cell door at (${gp.doorX},${gp.doorY})!`,
          'build',
          { pos: [gp.doorX, gp.doorY], npcId: this.id }
        );
      }
      this.moveCooldown = 4;
      return true;
    }

    const doorStand = this.findGaolWorkStandTile(world, gp, gp.doorX, gp.doorY, true) || { x: gp.stoopX, y: gp.stoopY };
    if (this.moveToward(world, doorStand.x, doorStand.y)) {
      this.commitWorkErrand(world, 'civic_gaol', 90, 'civic_gaol', doorStand.x, doorStand.y);
      this.action = 'Heading to hang locked jail door';
      return true;
    }
    return false;
  },

  // --- v1.5.0: COOPERATIVE 6x5 CIVIC MEAD HALL / TAVERN PLANNING & CONSTRUCTION ---

  acquireCivicTavernMaterial(world, npcs, mat, log) {
    const T = Sim.CONFIG.TILES;
    if (this.freeCarrySpace() < 1) {
      if (this.inventory.berries > 1) this.inventory.berries--;
      else if (mat === 'stone' && this.inventory.wood > 2) this.inventory.wood--;
      else if (mat === 'wood' && this.inventory.stone > 3) this.inventory.stone--;
      else if (this.inventory.berries > 0 && this.hunger > 60) this.inventory.berries--;
    }
    if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, mat, 1, 28)) {
      this.commitWorkErrand(world, 'civic_tavern', 90);
      return true;
    }
    const nodeType = mat === 'stone' ? T.STONE_NODE : T.TREE;
    const label = mat === 'stone' ? 'Quarrying stone for Mead Hall' : 'Felling timber for Mead Hall';
    if (this.seekAndHarvest(world, nodeType, label, log, false, 84)) {
      this.commitWorkErrand(world, 'civic_tavern', 90);
      return true;
    }
    const store = this.findNearestReachableStorage(world, 76, (tile, sx, sy) => {
      if (!tile.storage || (tile.storage[mat] || 0) <= 0) return false;
      return this.isFriendlyStorage(world, tile, sx, sy);
    });
    if (store) {
      const d = Math.abs(store.x - this.x) + Math.abs(store.y - this.y);
      if (d <= 1) {
        const st = world.grid[store.y][store.x].storage;
        if (st && st[mat] > 0 && this.freeCarrySpace() > 0) {
          st[mat]--;
          this.inventory[mat]++;
          this.commitWorkErrand(world, 'civic_tavern', 90);
          this.action = `Fetching ${mat} for Mead Hall`;
          this._didStationaryWork = true;
          this.moveCooldown = 2;
          return true;
        }
      } else if (this.moveAdjacentTo(world, store.x, store.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 90);
        this.action = `Fetching ${mat} for Mead Hall`;
        return true;
      }
    }
    if (mat === 'stone' && this.trySalvageRuin(world, npcs, 'stone', log)) {
      this.commitWorkErrand(world, 'civic_tavern', 90);
      return true;
    }
    return false;
  },

  planCivicTavernSite(world, npcs) {
    const T = Sim.CONFIG.TILES;
    let sumX = 0, sumY = 0, estCount = 0;
    for (let i = 0; i < world.estates.length; i++) {
      const est = world.estates[i];
      if (!est || est.isGaol || est.isMootHall || est.isTavern) continue;
      sumX += (est.minX + est.maxX) * 0.5;
      sumY += (est.minY + est.maxY) * 0.5;
      estCount++;
    }
    const hubX = estCount > 0 ? Math.round(sumX / estCount) : this.x;
    const hubY = estCount > 0 ? Math.round(sumY / estCount) : this.y;

    // v2.8.3: Expanded Grand Mead Hall 12x8 (10x6 interior), compact 10x8 fallback if terrain is hemmed in
    const sizeSpecs = [
      { tw: 12, th: 8 },
      { tw: 10, th: 8 }
    ];
    const hasZones = Boolean(world._zonedTileCount > 0 && world.zoneGrid && world.scoreFootprintForZone);
    const passConfigs = hasZones
      ? [
          { radX: world.w, radY: world.h, allowLotYard: true, zoneTier: 'plaza_only' },
          { radX: world.w, radY: world.h, allowLotYard: true, zoneTier: 'non_forbidden' },
          { radX: world.w, radY: world.h, allowLotYard: true, zoneTier: 'fallback' }
        ]
      : [
          { radX: 26, radY: 18, allowLotYard: false, zoneTier: 'none' },
          { radX: 38, radY: 26, allowLotYard: true,  zoneTier: 'none' },
          { radX: 64, radY: 42, allowLotYard: true,  zoneTier: 'none' }
        ];

    for (let pIdx = 0; pIdx < passConfigs.length; pIdx++) {
      const cfgPass = passConfigs[pIdx];
      for (let sIdx = 0; sIdx < sizeSpecs.length; sIdx++) {
        const tw = sizeSpecs[sIdx].tw;
        const th = sizeSpecs[sIdx].th;
        let bestSite = null;
        let bestScore = -99999;

        const minY = Math.max(2, hubY - cfgPass.radY);
        const maxY = Math.min(world.h - th - 3, hubY + cfgPass.radY);
        const minX = Math.max(2, hubX - cfgPass.radX);
        const maxX = Math.min(world.w - tw - 3, hubX + cfgPass.radX);

        for (let y0 = minY; y0 <= maxY; y0++) {
          for (let x0 = minX; x0 <= maxX; x0++) {
            if (hasZones && cfgPass.zoneTier !== 'fallback') {
              const zt = world.scoreFootprintForZone(x0, y0, tw, th, 'civic_plaza');
              if (zt.restricted) continue;
              const sDoorX = x0 + Math.floor(tw / 2) - 1;
              const sDoorX2 = sDoorX + 1;
              const sStoopY = y0 + th;
              const stZ = (world.inBounds(sDoorX, sStoopY) && world.zoneGrid) ? world.zoneGrid[sStoopY * world.w + sDoorX] : 0;
              const stZ2 = (world.inBounds(sDoorX2, sStoopY) && world.zoneGrid) ? world.zoneGrid[sStoopY * world.w + sDoorX2] : 0;
              if (stZ === 4 || stZ === 2 || stZ2 === 4 || stZ2 === 2) continue;
              if (cfgPass.zoneTier === 'plaza_only' && zt.plaza <= 0 && stZ !== 1 && stZ2 !== 1) continue;
            }
            let valid = true;
            let treePen = 0;
            let lotPen = 0;
            let roadBonus = 0;

            for (let y = y0 - 1; y <= y0 + th && valid; y++) {
              const rOff = y * world.w;
              for (let x = x0 - 1; x <= x0 + tw; x++) {
                const tile = world.grid[y][x];
                const tp = tile.type;
                const onMargin = (x === x0 - 1 || x === x0 + tw || y === y0 - 1 || y === y0 + th);

                if (tile.isIndoors || tile.onFire || tp === T.WATER || tp === T.CLIFF ||
                    (world.roomGrid && world.roomGrid[rOff + x] > 0) ||
                    (world.structureEstateGrid && world.structureEstateGrid[rOff + x] > 0) ||
                    (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(x, y)) ||
                    Sim.isWallTile(tp) ||
                    Sim.isAnyDoorTile(tp) || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
                    tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H ||
                    tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
                    (world.isTileInAnyCivicZone
                      ? world.isTileInAnyCivicZone(x, y, 'tavern', 1, 1, 1, 2, 3, true)
                      : ((world.isTileInGaolZone && world.isTileInGaolZone(x, y, 0)) ||
                         (world.isTileInMootHallZone && world.isTileInMootHallZone(x, y, 1, true)) ||
                         (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(x, y, 3, 3)) ||
                         (world.isTileInCemeteryZone && world.isTileInCemeteryZone(x, y, true))))) {
                  valid = false;
                  break;
                }
                if (onMargin) {
                  if (world.isBridgeApproachTile && world.isBridgeApproachTile(x, y)) {
                    valid = false;
                    break;
                  }
                  if (world.roadGrid && world.roadGrid[rOff + x] > 0) roadBonus += 1.5;
                } else {
                  if ((world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(tile)) ||
                      (world.isHardNaturalObstacle ? world.isHardNaturalObstacle(tp) : tp === T.STONE_NODE) ||
                      (world.isSpecialistPropTile && world.isSpecialistPropTile(tp)) ||
                      tp === T.COBBLE_ROAD || tp.isStorage || tp.isFloor ||
                      tp === T.HEARTH || tp === T.CAMPFIRE || tp === T.BLOOMERY || tp === T.ANVIL || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER ||
                      tp === T.MEMORIAL || tp.isLamp ||
                      this.blocksAnyDoorway(world, x, y) ||
                      (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(x, y, 1))) {
                    valid = false;
                    break;
                  }
                  const lotEid = world.lotEstateGrid ? world.lotEstateGrid[rOff + x] : 0;
                  if (lotEid > 0) {
                    if (!cfgPass.allowLotYard) {
                      valid = false;
                      break;
                    }
                    lotPen += 5;
                  }
                  if (tp === T.TREE || tp === T.BERRY_BUSH) treePen += 1.5;
                }
              }
            }
            if (!valid) continue;

            if (world.overlapsAnyPlannedProject &&
                world.overlapsAnyPlannedProject(x0, y0, tw, th, 1, null, npcs)) {
              continue;
            }

            const doorX = x0 + Math.floor(tw / 2) - 1;
            const doorX2 = doorX + 1;
            const doorY = y0 + th - 1;
            const stoopX = doorX;
            const stoopX2 = doorX2;
            const stoopY = y0 + th;
            if (!world.inBounds(stoopX, stoopY) || !world.inBounds(stoopX2, stoopY)) continue;
            const stp = world.grid[stoopY][stoopX].type;
            const stp2 = world.grid[stoopY][stoopX2].type;
            const stoopBad = (st) => {
              const hard = world.isHardNaturalObstacle ? world.isHardNaturalObstacle(st) : (st === T.STONE_NODE);
              return (!st.walkable && st !== T.TREE && st !== T.BERRY_BUSH) || hard || st.isDoor ||
                     st.isStorage || st.isLamp || st === T.CAMPFIRE || st === T.HEARTH || st === T.BLOOMERY || st === T.MEMORIAL;
            };
            if (stoopBad(stp) || stoopBad(stp2)) {
              continue;
            }

            const distHub = Math.hypot((x0 + tw * 0.5) - hubX, (y0 + th * 0.5) - hubY);
            const zTav = (world._zonedTileCount > 0 && world.scoreFootprintForZone)
              ? world.scoreFootprintForZone(x0, y0, tw, th, 'civic_plaza').bonus
              : 0;
            const score = 100 - distHub * 1.4 - treePen - lotPen + Math.min(8, roadBonus) + zTav;
            if (score > bestScore) {
              bestScore = score;
              // North-wall service layout (hearth, bar counter, brewing vat on y0+1) & tucked side tables leaving wide open common room!
              const bars = (tw >= 12)
                ? [
                    [x0 + 5, y0 + 1],
                    [x0 + 6, y0 + 1],
                    [x0 + 7, y0 + 1]
                  ]
                : [
                    [x0 + 4, y0 + 1],
                    [x0 + 5, y0 + 1]
                  ];
              const tables = [
                [x0 + 1, y0 + 4],
                [x0 + tw - 2, y0 + 4]
              ];
              bestSite = {
                x0,
                y0,
                w: tw,
                h: th,
                doorX,
                doorX2,
                doorY,
                stoopX,
                stoopX2,
                stoopY,
                hearthX: x0 + 1,
                hearthY: y0 + 1,
                vatX: x0 + tw - 2,
                vatY: y0 + 1,
                bars,
                tables,
                ticksSpent: 0
              };
            }
          }
        }

        if (bestSite) return bestSite;
      }
    }
    return null;
  },

  findBreachedTavernRepairSite(world) {
    if (!world || world.tavern) return null;
    const T = Sim.CONFIG.TILES;
    const buildRepairFromBox = (x0, y0, w, h) => {
      if (w < 6 || h < 5 || x0 < 0 || y0 < 0 || x0 + w > world.w || y0 + h > world.h) return null;
      const x1 = x0 + w - 1;
      const y1 = y0 + h - 1;
      let perimCount = 0;
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const gt = world.grid[py][px];
          if (!gt || gt.onFire) return null;
          const onPerim = (px === x0 || px === x1 || py === y0 || py === y1);
          if (onPerim) {
            if (gt.type === T.WATER || gt.type === T.CLIFF) return null;
            if (Sim.isWallTile(gt.type) || Sim.isAnyDoorTile(gt.type)) perimCount++;
          }
        }
      }
      if (perimCount < 4) return null;
      let hearthX = -1, hearthY = -1;
      let vatX = -1, vatY = -1;
      const bars = [];
      const tables = [];
      let fixtureCount = 0;
      for (let iy = y0 + 1; iy < y1; iy++) {
        for (let ix = x0 + 1; ix < x1; ix++) {
          const tp = world.grid[iy][ix].type;
          if (tp === T.HEARTH && hearthX < 0) { hearthX = ix; hearthY = iy; }
          else if (tp === T.BREWING_VAT) { fixtureCount++; if (vatX < 0) { vatX = ix; vatY = iy; } }
          else if (tp === T.BAR_COUNTER) { fixtureCount++; bars.push([ix, iy]); }
          else if (tp === T.TAVERN_TABLE) { fixtureCount++; tables.push([ix, iy]); }
        }
      }
      if (fixtureCount < 1) return null;
      // Detect existing south doorway(s), else fall back to centered 2-tile entrance
      const foundDoors = [];
      for (let px = x0 + 1; px < x1; px++) {
        if (Sim.isHouseDoorTile(world.grid[y1][px].type)) foundDoors.push(px);
      }
      let doorX = foundDoors.length > 0 ? foundDoors[0] : (x0 + Math.floor(w / 2) - 1);
      let doorX2 = foundDoors.length > 1 ? foundDoors[1] : (foundDoors.length === 1 ? doorX : doorX + 1);
      const doorY = y1;
      if (hearthX < 0) { hearthX = x0 + 1; hearthY = y0 + 1; }
      if (vatX < 0) { vatX = x0 + w - 2; vatY = y0 + 1; }
      if (bars.length === 0) {
        if (w >= 12) { bars.push([x0 + 5, y0 + 1], [x0 + 6, y0 + 1], [x0 + 7, y0 + 1]); }
        else { bars.push([x0 + 4, y0 + 1], [x0 + 5, y0 + 1]); }
      }
      if (tables.length === 0) {
        tables.push([x0 + 1, Math.min(y1 - 1, y0 + 4)], [x0 + w - 2, Math.min(y1 - 1, y0 + 4)]);
      }
      return {
        x0,
        y0,
        w,
        h,
        doorX,
        doorX2,
        doorY,
        stoopX: doorX,
        stoopX2: doorX2,
        stoopY: Math.min(world.h - 1, doorY + 1),
        hearthX,
        hearthY,
        vatX,
        vatY,
        bars,
        tables,
        isRepair: true,
        ticksSpent: 0
      };
    };

    if (world.estateHistory) {
      for (const eidStr in world.estateHistory) {
        const h = world.estateHistory[eidStr];
        if (!h || !h.shells || h.shells.length === 0) continue;
        let isTav = Boolean(h.isTavern);
        if (!isTav) {
          for (let si = 0; si < h.shells.length; si++) {
            if (h.shells[si] && h.shells[si].role === 'tavern') { isTav = true; break; }
          }
        }
        if (!isTav) continue;
        for (let si = 0; si < h.shells.length; si++) {
          const s = h.shells[si];
          if (!s) continue;
          const site = buildRepairFromBox(s.x0, s.y0, s.w, s.h);
          if (site) return site;
        }
      }
    }

    // Legacy save fallback: scan for a surviving exposed T.BREWING_VAT and infer surrounding shell bounds
    for (let y = 1; y < world.h - 1; y++) {
      const row = world.grid[y];
      for (let x = 1; x < world.w - 1; x++) {
        const t = row[x];
        if (!t || t.type !== T.BREWING_VAT || t.isIndoors) continue;
        let minX = x, maxX = x, minY = y, maxY = y;
        const scanX0 = Math.max(0, x - 11);
        const scanX1 = Math.min(world.w - 1, x + 11);
        const scanY0 = Math.max(0, y - 2);
        const scanY1 = Math.min(world.h - 1, y + 7);
        for (let sy = scanY0; sy <= scanY1; sy++) {
          for (let sx = scanX0; sx <= scanX1; sx++) {
            const stp = world.grid[sy][sx].type;
            if (Sim.isWallTile(stp) || Sim.isHouseDoorTile(stp) || stp.isFloor ||
                stp === T.BREWING_VAT || stp === T.BAR_COUNTER || stp === T.TAVERN_TABLE || stp === T.HEARTH) {
              if (sx < minX) minX = sx;
              if (sx > maxX) maxX = sx;
              if (sy < minY) minY = sy;
              if (sy > maxY) maxY = sy;
            }
          }
        }
        const bw = (maxX - minX) + 1;
        const bh = (maxY - minY) + 1;
        if (bw >= 6 && bw <= 14 && bh >= 5 && bh <= 10) {
          const site = buildRepairFromBox(minX, minY, bw, bh);
          if (site) return site;
        }
      }
    }
    return null;
  },

  tryBuildCivicTavern(world, npcs, log = null) {
    if (!world || !npcs || !world.tavernCharterPassed || this.isOffMapOrOut(world)) return false;
    if (this.isExiled || this.isImprisoned || this.isCondemned || this.getStage() === 'Child') return false;
    if (this.hunger < 44 || this.warmth < 40) return false;
    if (world.tavernEstateId > 0 && world.tavern) {
      const tpDone = world.tavernProject;
      const wasRepairing = Boolean(tpDone && tpDone.isRepair);
      world.tavernProject = null;
      this.clearWorkErrand('civic_tavern');
      if (wasRepairing) {
        if (Sim.Logger) {
          Sim.Logger.record('ESTATE_EXPAND', `${this.name} repaired the breached Civic Mead Hall (Estate #${world.tavernEstateId}, ${tpDone.w}x${tpDone.h}) at (${tpDone.x0},${tpDone.y0})`, {
            subtype: 'civic_tavern_repaired',
            builder: this.name,
            builderId: this.id,
            tavernEstateId: world.tavernEstateId,
            x0: tpDone.x0,
            y0: tpDone.y0,
            w: tpDone.w,
            h: tpDone.h,
            doorPos: [tpDone.doorX, tpDone.doorY],
            pos: [tpDone.doorX, tpDone.doorY]
          }, world);
        }
        if (typeof log === 'function') {
          log(`MEAD HALL REPAIRED! ${this.name} sealed the breach at (${tpDone.x0},${tpDone.y0}) — the tavern is open for business again!`, 'build', { pos: [tpDone.doorX, tpDone.doorY], npcId: this.id });
        }
      }
      return false;
    }
    const eligibleRole = this.calling === 'Mason' || this.calling === 'Provisioner' ||
                         this.calling === 'Villager' || this.calling === 'Grove Tender' ||
                         this.calling === 'Tavernkeep' ||
                         this.hasTrait('master_mason') || this.hasTrait('workaholic') || this.hasTrait('peacemaker');
    if (!eligibleRole) return false;
    if (!world.tavernProject && this.onCd(Sim.CD.TAVERN_SCAN, world.tickCount)) return false;

    const T = Sim.CONFIG.TILES;
    if (!world.tavernProject) {
      const site = (this.findBreachedTavernRepairSite && this.findBreachedTavernRepairSite(world)) ||
                   this.planCivicTavernSite(world, npcs);
      if (!site) {
        this.setCd(Sim.CD.TAVERN_SCAN, world.tickCount + 85);
        return false;
      }
      site.stakedTick = world.tickCount;
      site.lastProgressTick = world.tickCount;
      world.tavernProject = site;
      this.commitWorkErrand(world, 'civic_tavern', 100);
      if (site.isRepair) {
        this.say('Re-sealing the breached Mead Hall!', 'eureka', false, 'Repairing the breached Mead Hall!');
        if (Sim.Logger) {
          Sim.Logger.record('ESTATE_EXPAND', `${this.name} (${this.getRoleLabel()}) began repairing breached ${site.w}x${site.h} Civic Mead Hall at (${site.x0},${site.y0})`, {
            subtype: 'civic_tavern_repair_planned',
            builder: this.name,
            builderId: this.id,
            x0: site.x0,
            y0: site.y0,
            w: site.w,
            h: site.h,
            doorPos: [site.doorX, site.doorY],
            pos: [site.doorX, site.doorY]
          }, world);
        }
        if (typeof log === 'function') {
          log(`${this.name} began repairing the breached Civic Mead Hall at (${site.x0},${site.y0})!`, 'build', { pos: [site.doorX, site.doorY], npcId: this.id });
        }
      } else {
        this.say(`Staking out the ${site.w}x${site.h} Civic Mead Hall!`, 'eureka', false, 'Started building the Civic Mead Hall!');
        if (Sim.Logger) {
          Sim.Logger.record('ESTATE_EXPAND', `${this.name} (${this.getRoleLabel()}) staked ${site.w}x${site.h} Civic Mead Hall at (${site.x0},${site.y0}) [door (${site.doorX},${site.doorY})]`, {
            subtype: 'civic_tavern_planned',
            builder: this.name,
            builderId: this.id,
            x0: site.x0,
            y0: site.y0,
            w: site.w,
            h: site.h,
            doorPos: [site.doorX, site.doorY],
            pos: [site.doorX, site.doorY]
          }, world);
        }
        if (typeof log === 'function') {
          log(`${this.name} staked out the ${site.w}x${site.h} Civic Mead Hall near (${site.doorX},${site.doorY})!`, 'build', { pos: [site.doorX, site.doorY], npcId: this.id });
        }
      }
    }

    const tp = world.tavernProject;
    if ((world.tickCount - (tp.lastProgressTick || tp.stakedTick || 0)) > 2520) {
      world.tavernProject = null;
      this.setCd(Sim.CD.TAVERN_SCAN, world.tickCount + 100);
      this.clearWorkErrand('civic_tavern');
      return false;
    }

    // 1. Clear footprint trees/bushes & stoop
    let clearSpot = null;
    let bestClearD = 9999;
    const considerClear = (cx, cy) => {
      if (!world.inBounds(cx, cy)) return;
      const ctp = world.grid[cy][cx].type;
      if (ctp !== T.TREE && ctp !== T.BERRY_BUSH) return;
      const d = Math.abs(cx - this.x) + Math.abs(cy - this.y);
      if (d < bestClearD) {
        bestClearD = d;
        clearSpot = { x: cx, y: cy };
      }
    };
    considerClear(tp.stoopX, tp.stoopY);
    if (tp.stoopX2 !== undefined && tp.stoopX2 !== tp.stoopX) considerClear(tp.stoopX2, tp.stoopY);
    for (let y = tp.y0; y < tp.y0 + tp.h; y++) {
      for (let x = tp.x0; x < tp.x0 + tp.w; x++) {
        const gt = world.grid[y][x];
        if (gt.onFire || gt.type === T.WATER ||
            (world.isHardNaturalObstacle && world.isHardNaturalObstacle(gt.type))) {
          world.tavernProject = null;
          this.clearWorkErrand('civic_tavern');
          return false;
        }
        considerClear(x, y);
      }
    }
    if (clearSpot) {
      if (this.x === clearSpot.x && this.y === clearSpot.y) {
        this.stepOutsideGaolFootprint(world, tp, clearSpot.x, clearSpot.y);
      }
      const inReach = Math.abs(clearSpot.x - this.x) <= 1 && Math.abs(clearSpot.y - this.y) <= 1 &&
                      !(this.x === clearSpot.x && this.y === clearSpot.y);
      if (inReach) {
        if (world.grid[clearSpot.y][clearSpot.x].type === T.TREE && this.freeCarrySpace() > 0) this.inventory.wood++;
        world.setTile(clearSpot.x, clearSpot.y, T.DIRT, null, this);
        tp.lastProgressTick = world.tickCount;
        this.commitWorkErrand(world, 'civic_tavern', 90);
        this.action = 'Clearing Mead Hall site';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, clearSpot.x, clearSpot.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 90);
        this.action = 'Heading to clear Mead Hall site';
        return true;
      }
      return false;
    }

    // 2. Build Perimeter Walls (North wall + corners = STONE_WALL; side & front walls = WOOD_WALL; skip 2-tile south entrance!)
    const doorX2 = (tp.doorX2 !== undefined) ? tp.doorX2 : tp.doorX;
    let nextWall = null;
    let bestWallD = 9999;
    for (let y = tp.y0; y < tp.y0 + tp.h; y++) {
      for (let x = tp.x0; x < tp.x0 + tp.w; x++) {
        const onPerim = (x === tp.x0 || x === tp.x0 + tp.w - 1 || y === tp.y0 || y === tp.y0 + tp.h - 1);
        if (!onPerim || (y === tp.doorY && (x === tp.doorX || x === doorX2))) continue;
        const isCorner = (x === tp.x0 || x === tp.x0 + tp.w - 1) && (y === tp.y0 || y === tp.y0 + tp.h - 1);
        const wantType = (y === tp.y0 || isCorner) ? T.STONE_WALL : T.WOOD_WALL;
        const curWallType = world.grid[y][x].type;
        const wallSatisfied = (wantType === T.STONE_WALL)
          ? (curWallType === T.STONE_WALL || curWallType === T.ASHLAR_WALL)
          : Sim.isSolidWallTile(curWallType);
        if (!wallSatisfied) {
          const d = Math.abs(x - this.x) + Math.abs(y - this.y);
          if (d < bestWallD) {
            bestWallD = d;
            nextWall = { x, y, wantType, mat: wantType === T.STONE_WALL ? 'stone' : 'wood' };
          }
        }
      }
    }
    if (nextWall) {
      if (this.inventory[nextWall.mat] < 1) {
        return this.acquireCivicTavernMaterial(world, npcs, nextWall.mat, log);
      }
      if (this.x === nextWall.x && this.y === nextWall.y) {
        this.stepOutsideGaolFootprint(world, tp, nextWall.x, nextWall.y);
      }
      const inReach = Math.abs(nextWall.x - this.x) <= 1 && Math.abs(nextWall.y - this.y) <= 1 &&
                      !(this.x === nextWall.x && this.y === nextWall.y);
      if (inReach) {
        world.setTile(nextWall.x, nextWall.y, nextWall.wantType, null, this);
        tp.lastProgressTick = world.tickCount;
        this.inventory[nextWall.mat]--;
        this.commitWorkErrand(world, 'civic_tavern', 90);
        this.action = 'Raising Mead Hall walls';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      const stand = this.findGaolWorkStandTile(world, tp, nextWall.x, nextWall.y, true) ||
                    this.findGaolWorkStandTile(world, tp, nextWall.x, nextWall.y, false);
      if (stand && this.moveToward(world, stand.x, stand.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 90);
        this.action = 'Building Mead Hall walls';
        return true;
      }
      if (this.moveAdjacentTo(world, nextWall.x, nextWall.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 90);
        this.action = 'Building Mead Hall walls';
        return true;
      }
      return false;
    }

    // 3. Furnish Interior (Hearth, Brewing Vat, Bar Counter, Long Communal Feast Tables, Timber Flooring)
    let nextFurn = null;
    if (world.grid[tp.hearthY][tp.hearthX].type !== T.HEARTH) {
      nextFurn = { x: tp.hearthX, y: tp.hearthY, wantType: T.HEARTH, mat: 'stone', action: 'Building Mead Hall hearth' };
    } else if (world.grid[tp.vatY][tp.vatX].type !== T.BREWING_VAT) {
      nextFurn = { x: tp.vatX, y: tp.vatY, wantType: T.BREWING_VAT, mat: 'wood', action: 'Installing Brewing Vat' };
    } else {
      if (tp.bars && tp.bars.length > 0) {
        for (let bi = 0; bi < tp.bars.length; bi++) {
          const br = tp.bars[bi];
          if (world.grid[br[1]][br[0]].type !== T.BAR_COUNTER) {
            nextFurn = { x: br[0], y: br[1], wantType: T.BAR_COUNTER, mat: 'wood', action: 'Building Mead Hall bar counter' };
            break;
          }
        }
      }
      if (!nextFurn) {
        for (let ti = 0; ti < tp.tables.length; ti++) {
          const tb = tp.tables[ti];
          if (world.grid[tb[1]][tb[0]].type !== T.TAVERN_TABLE) {
            nextFurn = { x: tb[0], y: tb[1], wantType: T.TAVERN_TABLE, mat: 'wood', action: 'Setting Mead Hall tables' };
            break;
          }
        }
      }
      if (!nextFurn) {
        for (let y = tp.y0 + 1; y < tp.y0 + tp.h - 1 && !nextFurn; y++) {
          for (let x = tp.x0 + 1; x < tp.x0 + tp.w - 1; x++) {
            const tile = world.grid[y][x];
            const ft = tile.type;
            if (tp.isRepair) {
              if (ft !== T.GRASS && ft !== T.DIRT && ft !== T.ASH) continue;
              if (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(tile)) continue;
            }
            if (ft !== T.HEARTH && ft !== T.BREWING_VAT && ft !== T.BAR_COUNTER && ft !== T.TAVERN_TABLE &&
                ft !== T.WOOD_FLOOR && ft !== T.STONE_FLOOR && ft !== T.DICE_TABLE && ft !== T.BARD_STAGE) {
              nextFurn = { x, y, wantType: T.WOOD_FLOOR, mat: 'wood', action: 'Laying Mead Hall floorboards' };
              break;
            }
          }
        }
      }
    }

    if (nextFurn) {
      if (this.inventory[nextFurn.mat] < 1) {
        return this.acquireCivicTavernMaterial(world, npcs, nextFurn.mat, log);
      }
      const inReach = Math.abs(nextFurn.x - this.x) <= 1 && Math.abs(nextFurn.y - this.y) <= 1;
      if (inReach) {
        world.setTile(nextFurn.x, nextFurn.y, nextFurn.wantType, null, this);
        tp.lastProgressTick = world.tickCount;
        if (nextFurn.wantType === T.HEARTH) {
          world.grid[nextFurn.y][nextFurn.x].fuel = 180;
          world.grid[nextFurn.y][nextFurn.x].temp = 210;
        }
        this.inventory[nextFurn.mat]--;
        this.commitWorkErrand(world, 'civic_tavern', 90);
        this.action = nextFurn.action;
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, nextFurn.x, nextFurn.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 90);
        this.action = nextFurn.action;
        return true;
      }
      return false;
    }

    // 4. Step outside & Hang Mead Hall Front Door + Mount Night Porch Lanterns (skip door hanging if repair & doors already hung)
    const doorCols = (doorX2 !== tp.doorX) ? [tp.doorX, doorX2] : [tp.doorX];
    let pendingDoorX = -1;
    for (let di = 0; di < doorCols.length; di++) {
      if (!Sim.isHouseDoorTile(world.grid[tp.doorY][doorCols[di]].type)) {
        pendingDoorX = doorCols[di];
        break;
      }
    }

    const finalizeTavern = (usedDoorAction) => {
      const leftDoorX = Math.min(tp.doorX, doorX2);
      const rightDoorX = Math.max(tp.doorX, doorX2);
      if (world.mountPorchLantern) {
        if (world.inBounds(leftDoorX - 1, tp.doorY)) world.mountPorchLantern(leftDoorX - 1, tp.doorY, this);
        if (world.inBounds(rightDoorX + 1, tp.doorY)) world.mountPorchLantern(rightDoorX + 1, tp.doorY, this);
      }
      world.recalculateRooms();
      world.recalculateLightGrid();
      world.terrainDirty = true;
      world.tavernProject = null;
      const wasRepair = Boolean(tp.isRepair);
      if (!wasRepair || !(world.tavernAle > 0)) {
        world.tavernAle = Math.max(world.tavernAle || 0, 12);
        if (world.stats) world.stats.tavernAle = world.tavernAle;
      }
      this.clearWorkErrand('civic_tavern');
      this.action = wasRepair ? 'Repaired Civic Mead Hall!' : 'Completed Civic Mead Hall!';
      this._didStationaryWork = usedDoorAction;
      this.prideTimer = wasRepair ? 160 : 240;
      this.addJournal(world, wasRepair ? 'Repaired the breached Civic Mead Hall' : 'Helped raise the Civic Mead Hall');
      this.say(
        wasRepair
          ? 'The Mead Hall is sealed and warm again!'
          : 'The Mead Hall doors stand open—fire, ale, and warm company!',
        'eureka',
        true,
        wasRepair ? 'Repaired the Civic Mead Hall!' : 'Completed the Civic Mead Hall!'
      );

      if (world.evaluateCivicCallingVacancies) {
        world.evaluateCivicCallingVacancies(npcs, log);
      } else if (npcs) {
        let tkFound = false;
        for (let i = 0; i < npcs.length; i++) {
          if (npcs[i].alive && npcs[i].calling === 'Tavernkeep') { tkFound = true; break; }
        }
        if (!tkFound) {
          for (let i = 0; i < npcs.length; i++) {
            const cand = npcs[i];
            if (!cand || cand.isOffMapOrOut(world) || cand.isExiled || cand.isImprisoned || cand.getStage() === 'Child' || cand.geniusRole) continue;
            if (cand.refreshCalling) cand.refreshCalling(world, npcs, true);
            if (cand.calling === 'Tavernkeep') break;
          }
        }
      }

      if (Sim.Logger) {
        Sim.Logger.record(
          'ESTATE_EXPAND',
          wasRepair
            ? `${this.name} repaired the breached Civic Mead Hall (Estate #${world.tavernEstateId}, ${tp.w}x${tp.h}) at (${tp.x0},${tp.y0})`
            : `${this.name} completed the Civic Mead Hall (Estate #${world.tavernEstateId}, ${tp.w}x${tp.h}) at (${tp.x0},${tp.y0}) [door (${tp.doorX},${tp.doorY})]`,
          {
            subtype: wasRepair ? 'civic_tavern_repaired' : 'civic_tavern_completed',
            builder: this.name,
            builderId: this.id,
            tavernEstateId: world.tavernEstateId,
            x0: tp.x0,
            y0: tp.y0,
            w: tp.w,
            h: tp.h,
            doorPos: [tp.doorX, tp.doorY],
            pos: [tp.doorX, tp.doorY]
          },
          world
        );
      }
      if (!wasRepair && Sim.Meta) Sim.Meta.discover('wonder_mead_hall', { world });
      if (typeof log === 'function') {
        log(
          wasRepair
            ? `MEAD HALL REPAIRED! ${this.name} sealed the breach at (${tp.x0},${tp.y0}) — the tavern is open for business again!`
            : `CIVIC MEAD HALL OPENED! ${this.name} hung the lanterns at (${tp.doorX},${tp.doorY}) — safe brewing & evening fellowship begin!`,
          wasRepair ? 'build' : 'life',
          { pos: [tp.doorX, tp.doorY], npcId: this.id }
        );
      }
      this.moveCooldown = 4;
      return true;
    };

    if (pendingDoorX < 0) {
      return finalizeTavern(false);
    }

    const insideSelf = (this.x >= tp.x0 && this.x < tp.x0 + tp.w && this.y >= tp.y0 && this.y < tp.y0 + tp.h);
    if (insideSelf) {
      if (this.stepOutsideGaolFootprint(world, tp, tp.doorX, tp.doorY)) {
        this.commitWorkErrand(world, 'civic_tavern', 60);
        if (this.x >= tp.x0 && this.x < tp.x0 + tp.w && this.y >= tp.y0 && this.y < tp.y0 + tp.h) {
          this.action = 'Stepping outside Mead Hall';
          return true;
        }
      } else {
        return false;
      }
    }

    if (this.inventory.wood < 1) {
      return this.acquireCivicTavernMaterial(world, npcs, 'wood', log);
    }
    const inDoorReach = Math.abs(pendingDoorX - this.x) <= 1 && Math.abs(tp.doorY - this.y) <= 1 &&
                        !(this.x === pendingDoorX && this.y === tp.doorY) &&
                        !(this.x >= tp.x0 && this.x < tp.x0 + tp.w && this.y >= tp.y0 && this.y < tp.y0 + tp.h);
    if (inDoorReach) {
      world.setTile(pendingDoorX, tp.doorY, T.WOOD_DOOR, null, this);
      this.inventory.wood--;
      // Check if any door leaf of the 2-tile entrance still remains unhung
      let stillMissing = false;
      for (let di = 0; di < doorCols.length; di++) {
        if (!Sim.isHouseDoorTile(world.grid[tp.doorY][doorCols[di]].type)) {
          stillMissing = true;
          break;
        }
      }
      if (stillMissing) {
        tp.lastProgressTick = world.tickCount;
        this.commitWorkErrand(world, 'civic_tavern', 60);
        this.action = 'Hanging Mead Hall double doors';
        this._didStationaryWork = true;
        this.moveCooldown = 2;
        return true;
      }
      return finalizeTavern(true);
    }

    const doorStand = this.findGaolWorkStandTile(world, tp, tp.doorX, tp.doorY, true) || { x: tp.stoopX, y: tp.stoopY };
    if (this.moveToward(world, doorStand.x, doorStand.y)) {
      this.commitWorkErrand(world, 'civic_tavern', 90, 'civic_tavern', doorStand.x, doorStand.y);
      this.action = 'Heading to hang Mead Hall door';
      return true;
    }
    return false;
  },

  tryBuildCivicMootHall(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world)) return false;
    if (this.isExiled || this.isImprisoned || this.isCondemned || this.getStage() === 'Child') return false;
    if (this.hunger < 42 || this.warmth < 38) return false;
    if (world.mootEstateId > 0 && world.mootHall) {
      world.mootHallProject = null;
      this.clearWorkErrand('civic_moot');
      return false;
    }
    const ready = ((world.stats && (world.stats.enclosedHomes || 0) >= 7) || world.day >= 4 || Boolean(world.mootHallProject));
    if (!ready) return false;
    const eligibleRole = this.calling === 'Mason' || this.calling === 'Provisioner' ||
                         this.calling === 'Villager' || this.calling === 'Grove Tender' ||
                         this.calling === 'Hearth Priest' ||
                         this.hasTrait('master_mason') || this.hasTrait('workaholic') || this.hasTrait('peacemaker');
    if (!eligibleRole) return false;
    if (!world.mootHallProject && this.onCd(Sim.CD.MOOT_SCAN, world.tickCount)) return false;

    const T = Sim.CONFIG.TILES;
    if (!world.mootHallProject) {
      if (!world.planCivicMootHallSite) return false;
      const site = world.planCivicMootHallSite(npcs);
      if (!site) {
        this.setCd(Sim.CD.MOOT_SCAN, world.tickCount + 85);
        return false;
      }
      world.mootHallProject = site;
      this.commitWorkErrand(world, 'civic_moot', 100);
      this.say(`Staking out the ${site.w}x${site.h} Town Hall!`, 'eureka', false, 'Started building the Town Hall!');
      if (Sim.Logger) {
        Sim.Logger.record('ESTATE_EXPAND', `${this.name} (${this.getRoleLabel()}) staked ${site.w}x${site.h} Town Hall at (${site.x0},${site.y0}) [door (${site.doorX},${site.doorY})]`, {
          subtype: 'civic_moot_planned',
          builder: this.name,
          builderId: this.id,
          x0: site.x0,
          y0: site.y0,
          w: site.w,
          h: site.h,
          doorPos: [site.doorX, site.doorY],
          pos: [site.doorX, site.doorY]
        }, world);
      }
      if (typeof log === 'function') {
        log(`${this.name} staked out the ${site.w}x${site.h} Town Hall near (${site.doorX},${site.doorY})!`, 'build', { pos: [site.doorX, site.doorY], npcId: this.id });
      }
    }

    const mp = world.mootHallProject;
    mp.ticksSpent = (mp.ticksSpent || 0) + 1;
    if (mp.ticksSpent > 4200) {
      world.mootHallProject = null;
      this.setCd(Sim.CD.MOOT_SCAN, world.tickCount + 100);
      this.clearWorkErrand('civic_moot');
      return false;
    }

    // 1. Clear footprint trees/bushes, stoop & south forecourt
    let clearSpot = null;
    let bestClearD = 9999;
    const considerClear = (cx, cy) => {
      if (!world.inBounds(cx, cy)) return;
      const ctp = world.grid[cy][cx].type;
      if (ctp !== T.TREE && ctp !== T.BERRY_BUSH) return;
      const d = Math.abs(cx - this.x) + Math.abs(cy - this.y);
      if (d < bestClearD) { bestClearD = d; clearSpot = { x: cx, y: cy }; }
    };
    considerClear(mp.stoopX, mp.stoopY);
    if (mp.forecourt) {
      for (let fy = mp.forecourt.minY; fy <= mp.forecourt.maxY; fy++) {
        for (let fx = mp.forecourt.minX; fx <= mp.forecourt.maxX; fx++) {
          considerClear(fx, fy);
        }
      }
    }
    for (let y = mp.y0; y < mp.y0 + mp.h; y++) {
      for (let x = mp.x0; x < mp.x0 + mp.w; x++) {
        const gt = world.grid[y][x];
        if (gt.onFire || gt.type === T.WATER || (world.isHardNaturalObstacle && world.isHardNaturalObstacle(gt.type))) {
          world.mootHallProject = null;
          this.clearWorkErrand('civic_moot');
          return false;
        }
        considerClear(x, y);
      }
    }
    if (clearSpot) {
      if (this.x === clearSpot.x && this.y === clearSpot.y) {
        this.stepOutsideGaolFootprint(world, mp, clearSpot.x, clearSpot.y);
      }
      const inReach = Math.abs(clearSpot.x - this.x) <= 1 && Math.abs(clearSpot.y - this.y) <= 1 &&
                      !(this.x === clearSpot.x && this.y === clearSpot.y);
      if (inReach) {
        if (world.grid[clearSpot.y][clearSpot.x].type === T.TREE && this.freeCarrySpace() > 0) this.inventory.wood++;
        world.setTile(clearSpot.x, clearSpot.y, T.DIRT, null, this);
        this.commitWorkErrand(world, 'civic_moot', 90);
        this.action = 'Clearing Town Hall site';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, clearSpot.x, clearSpot.y)) {
        this.commitWorkErrand(world, 'civic_moot', 90);
        this.action = 'Heading to clear Town Hall site';
        return true;
      }
      return false;
    }

    // 2. Perimeter walls (full dressed-stone Great Hall walls on all four sides; skip double doorway!)
    const doorX2 = mp.doorX2 !== undefined ? mp.doorX2 : mp.doorX;
    let nextWall = null;
    let bestWallD = 9999;
    for (let y = mp.y0; y < mp.y0 + mp.h; y++) {
      for (let x = mp.x0; x < mp.x0 + mp.w; x++) {
        const isEdge = (x === mp.x0 || x === mp.x0 + mp.w - 1 || y === mp.y0 || y === mp.y0 + mp.h - 1);
        if (!isEdge || ((x === mp.doorX || x === doorX2) && y === mp.doorY)) continue;
        const curT = world.grid[y][x];
        if (curT.type === T.STONE_WALL || curT.type === T.ASHLAR_WALL) continue;
        const d = Math.abs(x - this.x) + Math.abs(y - this.y);
        if (d < bestWallD) { bestWallD = d; nextWall = { x, y, wantType: T.STONE_WALL, mat: 'stone' }; }
      }
    }
    if (nextWall) {
      if ((this.inventory[nextWall.mat] || 0) < 1) {
        return this.acquireCivicTavernMaterial(world, npcs, nextWall.mat, log);
      }
      if (this.x === nextWall.x && this.y === nextWall.y) {
        this.stepOutsideGaolFootprint(world, mp, nextWall.x, nextWall.y);
      }
      const inReach = Math.abs(nextWall.x - this.x) <= 1 && Math.abs(nextWall.y - this.y) <= 1 &&
                      !(this.x === nextWall.x && this.y === nextWall.y);
      if (inReach) {
        world.setTile(nextWall.x, nextWall.y, nextWall.wantType, null, this);
        this.inventory[nextWall.mat]--;
        this.commitWorkErrand(world, 'civic_moot', 90);
        this.action = 'Building Grand Town Hall walls';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, nextWall.x, nextWall.y)) {
        this.commitWorkErrand(world, 'civic_moot', 90);
        this.action = 'Heading to build Town Hall walls';
        return true;
      }
      return false;
    }

    // 3. Interior flagstones, runner carpet, wing pews, corner braziers, Council Dais & Ballot Urn
    const hasCoord = (list, tx, ty) => {
      if (!list) return false;
      for (let i = 0; i < list.length; i++) if (list[i][0] === tx && list[i][1] === ty) return true;
      return false;
    };
    let nextFurn = null;
    let bestFurnD = 9999;
    const considerFurn = (fx, fy, wantType, mat, action, civicLamp = false) => {
      if (!world.inBounds(fx, fy)) return;
      if (world.grid[fy][fx].type === wantType) return;
      const d = Math.abs(fx - this.x) + Math.abs(fy - this.y);
      if (d < bestFurnD) { bestFurnD = d; nextFurn = { x: fx, y: fy, wantType, mat, action, civicLamp }; }
    };
    for (let y = mp.y0 + 1; y < mp.y0 + mp.h - 1; y++) {
      for (let x = mp.x0 + 1; x < mp.x0 + mp.w - 1; x++) {
        if (x === mp.daisX && y === mp.daisY) {
          considerFurn(x, y, T.COUNCIL_DAIS, 'stone', 'Raising the Council Dais');
        } else if (x === mp.urnX && y === mp.urnY) {
          considerFurn(x, y, T.BALLOT_URN, 'wood', 'Setting the Ballot Urn');
        } else if (hasCoord(mp.braziers, x, y)) {
          considerFurn(x, y, T.STONE_BRAZIER, 'stone', 'Setting Town Hall brazier', true);
        } else if (hasCoord(mp.benches, x, y)) {
          considerFurn(x, y, T.MOOT_BENCH, 'wood', 'Placing Town Hall pews');
        } else if (hasCoord(mp.carpet, x, y)) {
          considerFurn(x, y, T.HALL_CARPET, 'wood', 'Laying Town Hall runner');
        } else {
          considerFurn(x, y, T.STONE_FLOOR, 'stone', 'Flagging Town Hall stone floor');
        }
      }
    }
    if (nextFurn) {
      if ((this.inventory[nextFurn.mat] || 0) < 1) {
        return this.acquireCivicTavernMaterial(world, npcs, nextFurn.mat, log);
      }
      const inReach = Math.abs(nextFurn.x - this.x) <= 1 && Math.abs(nextFurn.y - this.y) <= 1;
      if (inReach) {
        world.setTile(nextFurn.x, nextFurn.y, nextFurn.wantType, null, this);
        if (nextFurn.civicLamp) {
          world.grid[nextFurn.y][nextFurn.x].isCivicLamp = true;
          world.grid[nextFurn.y][nextFurn.x].lampLit = true;
        }
        this.inventory[nextFurn.mat]--;
        this.commitWorkErrand(world, 'civic_moot', 90);
        this.action = nextFurn.action;
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, nextFurn.x, nextFurn.y)) {
        this.commitWorkErrand(world, 'civic_moot', 90);
        this.action = nextFurn.action;
        return true;
      }
      return false;
    }

    // 4. Step outside, hang double doors, pave 5x2 cobble forecourt & mount outdoor lanterns/braziers
    const insideSelf = (this.x >= mp.x0 && this.x < mp.x0 + mp.w && this.y >= mp.y0 && this.y < mp.y0 + mp.h);
    if (insideSelf) {
      if (this.stepOutsideGaolFootprint(world, mp, mp.doorX, mp.doorY)) {
        this.commitWorkErrand(world, 'civic_moot', 60);
        if (this.x >= mp.x0 && this.x < mp.x0 + mp.w && this.y >= mp.y0 && this.y < mp.y0 + mp.h) {
          this.action = 'Stepping outside Town Hall';
          return true;
        }
      } else {
        return false;
      }
    }

    const needDoors = doorX2 !== mp.doorX ? 2 : 1;
    if (this.inventory.wood < needDoors) {
      return this.acquireCivicTavernMaterial(world, npcs, 'wood', log);
    }
    const inDoorReach = Math.abs(mp.doorX - this.x) <= 2 && Math.abs(mp.doorY - this.y) <= 1 &&
                        !(this.x >= mp.x0 && this.x < mp.x0 + mp.w && this.y >= mp.y0 && this.y < mp.y0 + mp.h);
    if (inDoorReach) {
      world.setTile(mp.doorX, mp.doorY, T.WOOD_DOOR, null, this);
      this.inventory.wood--;
      if (doorX2 !== mp.doorX) {
        world.setTile(doorX2, mp.doorY, T.WOOD_DOOR, null, this);
        this.inventory.wood--;
      }
      if (mp.forecourt) {
        for (let fy = mp.forecourt.minY; fy <= mp.forecourt.maxY; fy++) {
          for (let fx = mp.forecourt.minX; fx <= mp.forecourt.maxX; fx++) {
            if (!world.inBounds(fx, fy)) continue;
            const fIdx = fy * world.w + fx;
            if ((world.roomGrid && world.roomGrid[fIdx] > 0) ||
                (world.structureEstateGrid && world.structureEstateGrid[fIdx] > 0)) continue;
            const at = world.grid[fy][fx];
            if (at && (at.type === T.DIRT || at.type === T.GRASS)) {
              world.setTile(fx, fy, T.COBBLE_ROAD, null, this);
            }
          }
        }
      } else {
        for (let ax = mp.stoopX - 1; ax <= mp.stoopX + 1; ax++) {
          if (world.inBounds(ax, mp.stoopY)) {
            const sIdx = mp.stoopY * world.w + ax;
            if ((world.roomGrid && world.roomGrid[sIdx] > 0) ||
                (world.structureEstateGrid && world.structureEstateGrid[sIdx] > 0)) continue;
            const at = world.grid[mp.stoopY][ax];
            if (at && (at.type === T.DIRT || at.type === T.GRASS)) world.setTile(ax, mp.stoopY, T.COBBLE_ROAD, null, this);
          }
        }
      }
      if (mp.outerBraziers) {
        for (let bi = 0; bi < mp.outerBraziers.length; bi++) {
          const bx = mp.outerBraziers[bi][0], by = mp.outerBraziers[bi][1];
          if (!world.inBounds(bx, by)) continue;
          const bt = world.grid[by][bx];
          if (bt && (bt.type === T.DIRT || bt.type === T.GRASS || bt.type === T.COBBLE_ROAD)) {
            world.setTile(bx, by, T.STONE_BRAZIER, null, this);
            world.grid[by][bx].isCivicLamp = true;
          }
        }
      }
      if (world.mountPorchLantern) {
        const lxL = (doorX2 !== mp.doorX) ? (Math.min(doorX2, mp.doorX) - 1) : (mp.doorX - 2);
        const lxR = (doorX2 !== mp.doorX) ? (Math.max(doorX2, mp.doorX) + 1) : (mp.doorX + 2);
        if (world.inBounds(lxL, mp.doorY)) world.mountPorchLantern(lxL, mp.doorY, this);
        if (world.inBounds(lxR, mp.doorY)) world.mountPorchLantern(lxR, mp.doorY, this);
      }
      // Atomic perimeter & interior seal verification before finalizing room enclosure
      for (let py = mp.y0; py < mp.y0 + mp.h; py++) {
        for (let px = mp.x0; px < mp.x0 + mp.w; px++) {
          const isEdge = (px === mp.x0 || px === mp.x0 + mp.w - 1 || py === mp.y0 || py === mp.y0 + mp.h - 1);
          const isDoor = ((px === mp.doorX || px === doorX2) && py === mp.doorY);
          const curTp = world.grid[py][px].type;
          if (isEdge) {
            if (isDoor) {
              if (curTp !== T.WOOD_DOOR) world.setTile(px, py, T.WOOD_DOOR, null, this);
            } else if (curTp !== T.STONE_WALL && curTp !== T.ASHLAR_WALL) {
              world.setTile(px, py, T.STONE_WALL, null, this);
            }
          } else {
            let expectedTp = T.STONE_FLOOR;
            let setCivicLamp = false;
            if (px === mp.daisX && py === mp.daisY) expectedTp = T.COUNCIL_DAIS;
            else if (px === mp.urnX && py === mp.urnY) expectedTp = T.BALLOT_URN;
            else if (hasCoord(mp.braziers, px, py)) { expectedTp = T.STONE_BRAZIER; setCivicLamp = true; }
            else if (hasCoord(mp.benches, px, py)) expectedTp = T.MOOT_BENCH;
            else if (hasCoord(mp.carpet, px, py)) expectedTp = T.HALL_CARPET;
            if (curTp === T.GRASS || curTp === T.DIRT || curTp === T.ASH || world.isWallTile(curTp) || world.isAnyDoorTile(curTp)) {
              world.setTile(px, py, expectedTp, null, this);
              if (setCivicLamp) {
                world.grid[py][px].isCivicLamp = true;
                world.grid[py][px].lampLit = true;
              }
            }
          }
        }
      }
      world.recalculateRooms();
      world.recalculateLightGrid();
      world.terrainDirty = true;
      if (!(world.mootEstateId > 0 && world.mootHall)) {
        if (Sim.Logger) {
          Sim.Logger.record('ESTATE_EXPAND', `Town Hall enclosure retry needed at (${mp.x0},${mp.y0})`, {
            subtype: 'civic_moot_enclosure_warn',
            x0: mp.x0, y0: mp.y0, w: mp.w, h: mp.h
          }, world);
        }
        return false;
      }
      world.mootHallProject = null;
      this.clearWorkErrand('civic_moot');
      this.action = 'Completed Grand Town Hall!';
      this._didStationaryWork = true;
      this.prideTimer = 240;
      this.addJournal(world, 'Helped raise the Grand Town Hall');
      this.say('The Grand Town Hall stands ready for our votes and trials!', 'eureka', true, 'Completed the Grand Town Hall!');

      if (Sim.Logger) {
        Sim.Logger.record('ESTATE_EXPAND', `${this.name} completed the Grand Town Hall (Estate #${world.mootEstateId}, ${mp.w}x${mp.h}) at (${mp.x0},${mp.y0}) [door (${mp.doorX},${mp.doorY})]`, {
          subtype: 'civic_moot_completed',
          builder: this.name,
          builderId: this.id,
          mootEstateId: world.mootEstateId,
          x0: mp.x0,
          y0: mp.y0,
          w: mp.w,
          h: mp.h,
          doorPos: [mp.doorX, mp.doorY],
          daisPos: [mp.daisX, mp.daisY],
          urnPos: [mp.urnX, mp.urnY],
          pos: [mp.doorX, mp.doorY]
        }, world);
      }
      if (Sim.Meta) Sim.Meta.discover('wonder_moot_hall', { world });
      if (typeof log === 'function') {
        log(`GRAND TOWN HALL COMPLETED! ${this.name} hung the civic doors & braziers at (${mp.doorX},${mp.doorY}) — ${mp.w}x${mp.h} stone chamber ready!`, 'life', { pos: [mp.doorX, mp.doorY], npcId: this.id });
      }
      if (world.evaluateCouncilElections && !world.activeVoteSession &&
          world.day >= ((Sim.CONFIG && Sim.CONFIG.COUNCIL_MIN_DAY) || 6)) {
        world.evaluateCouncilElections(npcs, log);
      }
      this.moveCooldown = 4;
      return true;
    }

    const doorStand = this.findGaolWorkStandTile(world, mp, mp.doorX, mp.doorY, true) || { x: mp.stoopX, y: mp.stoopY };
    if (this.moveToward(world, doorStand.x, doorStand.y)) {
      this.commitWorkErrand(world, 'civic_moot', 90, 'civic_moot', doorStand.x, doorStand.y);
      this.action = 'Heading to hang Town Hall door';
      return true;
    }
    return false;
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

    if (!spot && !isPariah && world.cemetery && world.findOpenCemeterySlot) {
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
    // for emergency indoor removals, pick a clear exterior spot outside the estate yard so bodies never linger indoors!
    if (!spot || !mode) {
      if (pm.isEmergencyIndoor) {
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
    if (!world || !world.cemetery || this.isOffMapOrOut(world) || this.isExiled || this.isCondemned || this.isImprisoned) {
      return false;
    }
    if (this.calling !== 'Hearth Priest' && this.calling !== 'Mason' && this.calling !== 'Gravetender') return false;
    const T = Sim.CONFIG.TILES;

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

      if (this.moveAdjacentTo(world, slot.x, slot.y) || this.moveToward(world, slot.x, slot.y)) {
        this.commitWorkErrand(world, 'cemetery_reinter', 80, 'reinter_carry', slot.x, slot.y);
        this.action = `Re-interring ${bundle.name} in hallowed ground`;
        return true;
      }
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

    for (let i = 0; i < world._activeCairns.length; i++) {
      const c = world._activeCairns[i];
      if (!world.inBounds(c.x, c.y)) continue;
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

    if (!bestCairn) return false;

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
      this.action = `Re-interring ${honored} in hallowed ground`;
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }

    if (this.moveAdjacentTo(world, bestCairn.x, bestCairn.y)) {
      this.commitWorkErrand(world, 'cemetery_reinter', 80, 'reinter_pickup', bestCairn.x, bestCairn.y);
      this.action = `Re-interring ${honored} in hallowed ground`;
      return true;
    }
    this.blacklistTarget(world, bestCairn.x, bestCairn.y, 140);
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
      if (this._carryingReinter) {
        if (this.tryReinterStreetCairn(world, npcs, log)) return true;
      }
      if (this.pendingMemorial && this.pendingMemorial.isPariah) {
        if (this.stepMemorialBurialV120(world, npcs, log)) return true;
      }
      if (this.isCivicGaolPriorityReady && this.isCivicGaolPriorityReady(world)) {
        if (this.tryBuildCivicGaol(world, npcs, log)) return true;
      }
      if (!this.isExiled && !this.isCondemned && world && world.cemetery &&
          (this._errandDomain === 'cemetery_reinter' || this.calling === 'Hearth Priest' ||
           this.calling === 'Gravetender' || (this.calling === 'Mason' && Math.random() < 0.45))) {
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
           this.calling === 'Mason' || this.hasTrait('pathfinder') || this.hasTrait('bridgewright'))) {
        if (this.tryPaveCobbleRoad(world, npcs, log)) return true;
      }
      return false;
    };
  }

  // --- v1.2.2: Ghost-Feud Cleanup & Validated Hearth Build Sites ---
  Object.assign(Sim.NPC.prototype, {
    // Prune orphaned turfFeuds entries once a rival is dead/banished/off-map or either estate becomes abandoned/unowned.
    pruneGhostTurfFeuds(world, npcs) {
      if (!this.turfFeuds || !world || !npcs) return 0;
      const myEst = this.homeRoomId > 0 && world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const coolDays = Sim.CONFIG.FEUD_COOL_DAYS || 18;
      let pruned = 0;
      for (const idStr in this.turfFeuds) {
        const rival = npcs[Number(idStr) - 1];
        let ghost = !rival || !rival.alive || rival.isOffMap || rival.isExiled || rival.homeRoomId <= 0 || myEst <= 0;
        if (!ghost) {
          const rEst = world.getEstateIdForRoom ? world.getEstateIdForRoom(rival.homeRoomId) : 0;
          const rRes = rEst > 0 && world.getEstateResidentsInfo ? world.getEstateResidentsInfo(rEst, npcs) : null;
          const estateFeudActive = world.areEstatesFeuding ? world.areEstatesFeuding(myEst, rEst) : true;
          const agedOut = (world.day - (this.turfFeuds[idStr] || 0)) >= coolDays && !estateFeudActive;
          ghost = rEst <= 0 || rEst === myEst || Boolean(rRes && rRes.isAbandoned) || agedOut;
        }
        if (ghost) {
          delete this.turfFeuds[idStr];
          pruned++;
        }
      }
      if (pruned > 0) {
        this._hasFeudEstates = false;
        this._feudEst0 = 0;
        this._feudEst1 = 0;
        this._feudEst2 = 0;
        this._feudEst3 = 0;
      }
      return pruned;
    },

    findHearthStandTile(world, hx, hy) {
      if (!world || !world.inBounds(hx, hy)) return null;
      const roomId = world.grid[hy][hx].roomId;
      let best = null;
      let bestD = 999;
      for (let k = 0; k < 4; k++) {
        const nx = hx + (k === 0 ? 1 : (k === 1 ? -1 : 0));
        const ny = hy + (k === 2 ? 1 : (k === 3 ? -1 : 0));
        if (!world.inBounds(nx, ny)) continue;
        const nt = world.grid[ny][nx];
        if (!nt.isIndoors || nt.roomId !== roomId || nt.type.isDoor) continue;
        if (!this.isPassableForPath(nt) || this.isTargetBlacklisted(world, nx, ny)) continue;
        const d = Math.abs(nx - this.x) + Math.abs(ny - this.y);
        if (d < bestD) {
          bestD = d;
          best = { x: nx, y: ny };
        }
      }
      return best;
    },

    // Validate an interior hearth slot: bare/floor tile, never on doorway mat, >= 4 bare floors preserved, reachable stand tile.
    isValidHearthBuildSpot(world, hx, hy) {
      if (!world || !world.inBounds(hx, hy)) return false;
      if (!this.canPlaceInteriorPropAt(world, hx, hy, true)) return false;
      if (this.isTargetBlacklisted(world, hx, hy)) return false;
      const npcs = this._npcs;
      if (npcs && this.isTileOccupiedByOther && this.isTileOccupiedByOther(npcs, hx, hy, false)) return false;
      return Boolean(this.findHearthStandTile(world, hx, hy));
    },

    // --- v1.3.0: [CULTIVATOR] FARM ANNEXES, DYNASTY MONOPOLY & SEED LEDGER INHERITANCE ---
    findEstateYardAnnexPlot(world, estateId) {
      const est = world.getEstateById ? world.getEstateById(estateId) : null;
      if (!est) return null;
      const T = Sim.CONFIG.TILES;
      const npcs = this._npcs || world._npcsRef;
      const minX0 = Math.max(1, est.minX - 6);
      const maxX0 = Math.min(world.w - 4, est.maxX + 4);
      const minY0 = Math.max(1, est.minY - 6);
      const maxY0 = Math.min(world.h - 4, est.maxY + 4);
      let best = null;
      let bestScore = -99999;

      // Precollect primary non-door 5x5 wing-annex wall faces when estate has < 3 rooms so plots leave room for wings!
      const annexZones = [];
      if (est.roomCount < 3 && est.roomIds && world.getRoomById) {
        for (let ri = 0; ri < est.roomIds.length; ri++) {
          const rm = world.getRoomById(est.roomIds[ri]);
          if (!rm) continue;
          const bx0 = rm.minX - 1;
          const bx1 = rm.maxX + 1;
          const by0 = rm.minY - 1;
          const by1 = rm.maxY + 1;
          let doorN = false, doorS = false, doorW = false, doorE = false;
          for (let tx = bx0; tx <= bx1; tx++) {
            if (world.inBounds(tx, by0) && Sim.isHouseDoorTile(world.grid[by0][tx].type)) doorN = true;
            if (world.inBounds(tx, by1) && Sim.isHouseDoorTile(world.grid[by1][tx].type)) doorS = true;
          }
          for (let ty = by0; ty <= by1; ty++) {
            if (world.inBounds(bx0, ty) && Sim.isHouseDoorTile(world.grid[ty][bx0].type)) doorW = true;
            if (world.inBounds(bx1, ty) && Sim.isHouseDoorTile(world.grid[ty][bx1].type)) doorE = true;
          }
          if (!doorN) annexZones.push({ minX: bx0, maxX: bx1, minY: by0 - 4, maxY: by0 - 1 });
          if (!doorS) annexZones.push({ minX: bx0, maxX: bx1, minY: by1 + 1, maxY: by1 + 4 });
          if (!doorW) annexZones.push({ minX: bx0 - 4, maxX: bx0 - 1, minY: by0, maxY: by1 });
          if (!doorE) annexZones.push({ minX: bx1 + 1, maxX: bx1 + 4, minY: by0, maxY: by1 });
        }
      }

      const hasZones = Boolean(world._zonedTileCount > 0 && world.zoneGrid);
      const maxPasses = hasZones ? 2 : 1;
      for (let cPass = 0; cPass < maxPasses && !best; cPass++) {
        const pMinX0 = cPass === 0 ? minX0 : Math.max(1, est.minX - 8);
        const pMaxX0 = cPass === 0 ? maxX0 : Math.min(world.w - 4, est.maxX + 6);
        const pMinY0 = cPass === 0 ? minY0 : Math.max(1, est.minY - 8);
        const pMaxY0 = cPass === 0 ? maxY0 : Math.min(world.h - 4, est.maxY + 6);
        const maxWallDist = cPass === 0 ? 6 : 8;
        for (let y0 = pMinY0; y0 <= pMaxY0; y0++) {
          for (let x0 = pMinX0; x0 <= pMaxX0; x0++) {
            let valid = true;
            let manhWallDist = 99;
            let zoneBonus = 0;
            for (let gy = y0; gy <= y0 + 2 && valid; gy++) {
              for (let gx = x0; gx <= x0 + 2; gx++) {
                const gt = world.grid[gy][gx];
                const tp = gt.type;
                const clearGround = tp === T.GRASS || tp === T.DIRT || tp === T.ASH || tp.isBerry || tp === T.BERRY_BUSH;
                if (!clearGround || gt.isIndoors || gt.onFire || (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(gx, gy))) {
                  valid = false;
                  break;
                }
                const idx = gy * world.w + gx;
                if (hasZones) {
                  const zv = world.zoneGrid[idx];
                  // v2.8.0b / v2.8.4: Allow Unzoned (0), Estates (2), and Craft (3) under Zoning Ordinance; avoid Plaza (1), Commons (4) & Municipal (5) on Pass 0!
                  if (cPass === 0 && (zv === 1 || zv === 4 || zv === 5)) {
                    valid = false;
                    break;
                  }
                  if (zv === 3 || zv === 2) zoneBonus += 2;
                }
                if (world.structureEstateGrid[idx] > 0 || world.ruinEstateGrid[idx] > 0) {
                  valid = false;
                  break;
                }
                const lotE = world.lotEstateGrid[idx] || 0;
                if (lotE > 0 && lotE !== estateId) {
                  valid = false;
                  break;
                }
                if (world.roadGrid && world.roadGrid[idx] === 2) {
                  valid = false;
                  break;
                }
                if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(gx, gy, 1)) {
                  valid = false;
                  break;
                }
                if (world.isTileInGaolZone && world.isTileInGaolZone(gx, gy, 1)) {
                  valid = false;
                  break;
                }
                if (world.isTileInMootHallZone && world.isTileInMootHallZone(gx, gy, 1, true)) {
                  valid = false;
                  break;
                }
                if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(gx, gy, true)) {
                  valid = false;
                  break;
                }
                if (this.blocksAnyDoorway(world, gx, gy)) {
                  valid = false;
                  break;
                }
                const dx = gx < est.minX ? (est.minX - gx) : (gx > est.maxX ? (gx - est.maxX) : 0);
                const dy = gy < est.minY ? (est.minY - gy) : (gy > est.maxY ? (gy - est.maxY) : 0);
                const d = dx + dy;
                if (d < manhWallDist) manhWallDist = d;
              }
            }
            if (!valid || manhWallDist < 1 || manhWallDist > maxWallDist) continue;

            // Never place a plot overlapping or within 1 tile of another villager's active homeProject
            if (npcs) {
              for (let i = 0; i < npcs.length; i++) {
                const o = npcs[i];
                if (!o || o.isOffMapOrOut(world) || !o.homeProject) continue;
                const hp = o.homeProject;
                const sepX = (x0 + 3 < hp.x0) || (x0 > hp.x0 + hp.w);
                const sepY = (y0 + 3 < hp.y0) || (y0 > hp.y0 + hp.h);
                if (!sepX && !sepY) {
                  valid = false;
                  break;
                }
              }
            }
            if (!valid) continue;

            const gapX = (x0 + 2) < est.minX ? (est.minX - (x0 + 2) - 1) : (x0 > est.maxX ? (x0 - est.maxX - 1) : -1);
            const gapY = (y0 + 2) < est.minY ? (est.minY - (y0 + 2) - 1) : (y0 > est.maxY ? (y0 - est.maxY - 1) : -1);
            const minChebGap = Math.max(0, gapX, gapY);

            let sc = 50 + zoneBonus - manhWallDist * 3.5 - Math.abs((x0 + 1) - this.houseX) * 0.35 - Math.abs((y0 + 1) - this.houseY) * 0.35;
            if (est.roomCount < 3) {
              if (minChebGap >= 2) sc += 26;
              else if (minChebGap === 1) sc += 18;
              else sc -= 28;

              let blockedAnnexFaces = 0;
              for (let ai = 0; ai < annexZones.length; ai++) {
                const az = annexZones[ai];
                const ovX = !((x0 + 3) < az.minX || (x0 - 1) > az.maxX);
                const ovY = !((y0 + 3) < az.minY || (y0 - 1) > az.maxY);
                if (ovX && ovY) blockedAnnexFaces++;
              }
              if (blockedAnnexFaces === 0) sc += 20;
              else sc -= 36 * blockedAnnexFaces;
            } else {
              sc -= minChebGap * 2.5;
            }
            if (sc > bestScore) {
              bestScore = sc;
              best = { x: x0, y: y0 };
            }
          }
        }
      }
      return best;
    },

    _findEstateLarderSpotForDeposit(world, estateId) {
      const T = Sim.CONFIG.TILES;
      const est = world.getEstateById ? world.getEstateById(estateId) : null;
      if (!est || !est.roomIds) return null;
      for (let ri = 0; ri < est.roomIds.length; ri++) {
        const rm = world.getRoomById(est.roomIds[ri]);
        if (!rm) continue;
        for (let y = rm.minY; y <= rm.maxY; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (t.isIndoors && t.roomId === rm.id && (t.type === T.STONE_GRANARY || t.type === T.WOOD_CRATE) && !t.onFire) {
              const used = world.getStorageUsed ? world.getStorageUsed(t.storage) : (t.storage.berries + t.storage.rations + t.storage.wood + t.storage.stone);
              if (used < t.type.cap) return { x, y };
            }
          }
        }
      }
      return null;
    },

    _ensureHouseChristened(world, estateId) {
      const est = world.getEstateById ? world.getEstateById(estateId) : null;
      if (!est) return;
      if (!est.houseName) {
        est.founderId = this.id;
        est.founderName = this.name;
        est.houseName = `House of ${this.name}`;
        this.dynastyFounderId = this.id;
        this.dynastyHouseName = est.houseName;
        if (world.estateHistory && world.estateHistory[estateId]) {
          world.estateHistory[estateId].founderId = this.id;
          world.estateHistory[estateId].founderName = this.name;
          world.estateHistory[estateId].houseName = est.houseName;
        }
      }
    },

    // --- v1.5.0 / v2.9.1: MULTI-ROOM EUREKA LEDGER DESK PLACEMENT, JAIL EXCLUSION & ESTATE RENOVATIONS ---
    isRoomForbiddenForWorkstation(world, roomId, est = null, tx = -1, ty = -1) {
      if (!world) return true;
      if (tx >= 0 && ty >= 0 && world.isTileInGaolZone && world.isTileInGaolZone(tx, ty, 0)) return true;
      if (roomId > 0) {
        if (world.isCustodyRoom && world.isCustodyRoom(roomId)) return true;
        const rm = world.getRoomById ? world.getRoomById(roomId) : null;
        if (rm && (rm.isMootHallRoom || rm.isTavernRoom || rm.isBoardingHallRoom)) {
          return true;
        }
        if (!est && world.getEstateByRoomId) est = world.getEstateByRoomId(roomId);
      }
      if (est && (Sim.isCivicEstate(est) ||
                  (world.gaolEstateId > 0 && est.id === world.gaolEstateId))) {
        return true;
      }
      return false;
    },

    isEligibleForTier3Manor(world) {
      if (!world) return false;
      const cfg = (Sim.CONFIG && Sim.CONFIG.ESTATE_RENOVATIONS && Sim.CONFIG.ESTATE_RENOVATIONS.tier3) || { wealthyCoins: 36 };
      if ((this.coins || 0) >= (cfg.wealthyCoins || 36)) return true;
      if (this.geniusRole || (this.hasTrait && this.hasTrait('master_mason'))) return true;
      if (this.societyType === 'syndicate' && this.societyRole === 'leader') return true;
      const c = world.council;
      if (c && (c.reeveId === this.id || c.stewardId === this.id || c.wardenId === this.id)) return true;
      return false;
    },

    tryRenovateHomeEstate(world, npcs, log = null) {
      if (!world || this.isCommonfolk || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      if (this.getStage && this.getStage() === 'Child') return false;
      if (this.homeRoomId <= 0 || !world.getEstateByRoomId) return false;
      if (this.onCd && this.onCd(Sim.CD.RENOVATE, world.tickCount)) return false;
      const est = world.getEstateByRoomId(this.homeRoomId);
      if (!est || Sim.isCivicEstate(est)) return false;
      const curTier = est.renovationTier || 1;
      if (curTier >= 3) return false;
      const renCfgAll = Sim.CONFIG && Sim.CONFIG.ESTATE_RENOVATIONS;
      if (!renCfgAll) return false;
      const targetTier = curTier === 1 ? 2 : 3;
      const cfg = targetTier === 2 ? renCfgAll.tier2 : renCfgAll.tier3;
      if (!cfg) return false;
      if (targetTier === 3 && !this.isEligibleForTier3Manor(world)) return false;

      const myCoins = this.coins || 0;
      if (myCoins < cfg.coinCost) return false;
      const pocketHw = (this.inventory && this.inventory.hardwood) || 0;
      const pocketAsh = (this.inventory && this.inventory.ashlar) || 0;
      const townHw = world.getVillageStockpileCount ? world.getVillageStockpileCount('hardwood') : 0;
      const townAsh = world.getVillageStockpileCount ? world.getVillageStockpileCount('ashlar') : 0;
      if ((pocketHw + townHw) < cfg.hardwoodCost || (pocketAsh + townAsh) < cfg.ashlarCost) return false;

      // Pay personal coin + consume Hardwood & Granite (pockets first, then town stockpiles)
      this.coins = myCoins - cfg.coinCost;
      const takePocketHw = Math.min(pocketHw, cfg.hardwoodCost);
      if (takePocketHw > 0 && this.inventory) this.inventory.hardwood -= takePocketHw;
      if (cfg.hardwoodCost - takePocketHw > 0 && world.consumeVillageStockpile) {
        world.consumeVillageStockpile('hardwood', cfg.hardwoodCost - takePocketHw);
      }
      const takePocketAsh = Math.min(pocketAsh, cfg.ashlarCost);
      if (takePocketAsh > 0 && this.inventory) this.inventory.ashlar -= takePocketAsh;
      if (cfg.ashlarCost - takePocketAsh > 0 && world.consumeVillageStockpile) {
        world.consumeVillageStockpile('ashlar', cfg.ashlarCost - takePocketAsh);
      }

      const T = Sim.CONFIG.TILES;
      const roomIds = est.roomIds || [this.homeRoomId];
      for (let ri = 0; ri < roomIds.length; ri++) {
        const rm = world.getRoomById ? world.getRoomById(roomIds[ri]) : null;
        if (!rm) continue;
        const bx0 = Math.max(0, rm.minX - 1);
        const bx1 = Math.min(world.w - 1, rm.maxX + 1);
        const by0 = Math.max(0, rm.minY - 1);
        const by1 = Math.min(world.h - 1, rm.maxY + 1);
        for (let y = by0; y <= by1; y++) {
          for (let x = bx0; x <= bx1; x++) {
            const tile = world.grid[y][x];
            if (!tile || tile.onFire) continue;
            const onEdge = (x === bx0 || x === bx1 || y === by0 || y === by1);
            if (onEdge) {
              if (tile.type === T.WOOD_WALL || tile.type === T.STONE_WALL || tile.type === T.HARDWOOD_WALL) {
                world.setTile(x, y, T.ASHLAR_WALL, null, this);
              }
            } else if (tile.isIndoors && tile.roomId === rm.id) {
              if (tile.type === T.GRASS || tile.type === T.DIRT || tile.type === T.ASH) {
                world.setTile(x, y, T.WOOD_FLOOR, null, this);
              }
            }
          }
        }
      }

      // Update renovation tier & sync estateHistory BEFORE recalculateRooms() so recalculateRooms preserves it!
      est.renovationTier = targetTier;
      est.hasStoneChimney = true;
      if (!world.estateHistory) world.estateHistory = Object.create(null);
      const hist = world.estateHistory[est.id] || (world.estateHistory[est.id] = { id: est.id });
      hist.renovationTier = targetTier;

      if (targetTier >= 3 && world.mountPorchLantern && est.exitDoorX >= 0 && est.exitDoorY >= 0) {
        if (world.inBounds(est.exitDoorX - 1, est.exitDoorY)) world.mountPorchLantern(est.exitDoorX - 1, est.exitDoorY, this);
        if (world.inBounds(est.exitDoorX + 1, est.exitDoorY)) world.mountPorchLantern(est.exitDoorX + 1, est.exitDoorY, this);
      }

      if (world.recalculateRooms) world.recalculateRooms();
      if (targetTier >= 3 && world.recalculateLightGrid) world.recalculateLightGrid();
      world.terrainDirty = true;

      this.prideTimer = Math.max(this.prideTimer || 0, targetTier >= 3 ? 420 : 320);
      if (this.adjustPsyche) this.adjustPsyche(targetTier >= 3 ? 10 : 6, targetTier >= 3 ? 'gilded_manor' : 'estate_renovation');
      if (this.setCd) this.setCd(Sim.CD.RENOVATE, world.tickCount + 840);
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      const estName = world.getEstateDisplayName ? world.getEstateDisplayName(est.id, npcs) : (est.houseName || `Estate #${est.id}`);
      this.action = targetTier >= 3 ? `Renovated ${estName} into a Gilded Manor!` : `Renovated ${estName}!`;
      this.addJournal(world, targetTier >= 3 ? `Upgraded ${estName} into a Tier 3 Gilded Manor` : `Renovated ${estName} with Granite & Hardwood`);
      this.say(
        targetTier >= 3 ? 'Cut granite, gilded trim—now THAT is a manor.' : 'Granite walls and hardwood floors—winter can try me now.',
        'eureka',
        true
      );
      const emitLog = (typeof log === 'function') ? log : world.log;
      if (emitLog) {
        emitLog(
          targetTier >= 3
            ? `GILDED MANOR! ${this.name} renovated ${estName} into a prestigious Tier 3 Gilded Manor!`
            : `HOMESTEAD RENOVATED! ${this.name} upgraded ${estName} with cut granite walls, hardwood floors & a stone chimney.`,
          'build',
          { pos: [est.exitDoorX >= 0 ? est.exitDoorX : this.x, est.exitDoorY >= 0 ? est.exitDoorY : this.y], npcId: this.id }
        );
      }
      return true;
    },

    canPlaceLedgerDeskAt(world, tx, ty, allowCompact = false) {
      if (!world || !world.inBounds(tx, ty)) return false;
      const preT = world.grid[ty][tx];
      if (this.isRoomForbiddenForWorkstation(world, preT ? preT.roomId : 0, null, tx, ty)) return false;
      if (this.canPlaceInteriorPropAt(world, tx, ty, false)) return true;
      if (!allowCompact) return false;
      if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(tx, ty)) return false;
      const t = world.grid[ty][tx];
      if (!t || !t.isIndoors || t.roomId <= 0 || t.onFire) return false;
      if (t.type === Sim.CONFIG.TILES.BED || (Sim.isForbiddenSleepTile && Sim.isForbiddenSleepTile(t.type))) return false;
      if (!this.isBareInteriorFloorTile(t)) return false;
      if (this.blocksAnyDoorway(world, tx, ty)) return false;
      if (this.countRoomBareFloors(world, t.roomId) < 2) return false;
      if (this.wouldBlockRoomDoorEgress(world, tx, ty, false)) return false;
      return true;
    },

    tryAnnexWorkshopForMissingStation(world, npcs, log = null) {
      if (!world || !this.geniusRole || this.homeRoomId <= 0 || this.isExiled || this.isImprisoned) return false;
      if (this.hunger < 40 || this.warmth < 38) return false;
      if (this.homeProject) {
        if (this.homeProject.isWorkshopAnnex) {
          return this.workOnHomeProject(world, npcs, log);
        }
        return false;
      }
      if ((this.annexCooldown || 0) > 0) return false;
      if (this.planAnnexWingProject(world, npcs, log, { forceWorkshop: true, discipline: this.geniusRole })) {
        return this.workOnHomeProject(world, npcs, log);
      }
      return false;
    },

    findEstateLedgerFloorSpot(world, est, discipline) {
      if (!world || !est || !est.roomIds || est.roomIds.length === 0) return null;
      if (this.isRoomForbiddenForWorkstation(world, 0, est)) return null;
      const T = Sim.CONFIG.TILES;
      const getStationDisc = (tp) => {
        if (tp === T.SEED_LEDGER) return 'Cultivator';
        if (tp === T.CASE_LEDGER) return 'Sleuth';
        if (tp === T.FORGE_LEDGER || tp === T.ANVIL || tp === T.ARMORY_RACK) return 'Blacksmith';
        if (tp === T.ALCHEMY_LEDGER || tp === T.ALEMBIC || tp === T.APOTHECARY_SHELF) return 'Alchemist';
        if (tp === T.MORGUE_SLAB) return 'Gravetender';
        return '';
      };
      let bestSpot = null;
      let bestScore = -9999;
      for (let pass = 0; pass < 2; pass++) {
        const allowCompact = pass === 1;
        for (let ri = 0; ri < est.roomIds.length; ri++) {
          const rm = world.getRoomById(est.roomIds[ri]);
          if (!rm || this.isRoomForbiddenForWorkstation(world, rm.id, est)) continue;
          let sameDiscCount = 0;
          let otherDiscCount = 0;
          const roomBeds = [];
          for (let y = rm.minY; y <= rm.maxY; y++) {
            for (let x = rm.minX; x <= rm.maxX; x++) {
              const bt = world.grid[y][x];
              if (bt && bt.isIndoors && bt.roomId === rm.id && bt.type === T.BED) roomBeds.push([x, y]);
            }
          }
          let candidate = null;
          let candScore = -9999;
          for (let y = rm.minY; y <= rm.maxY; y++) {
            for (let x = rm.minX; x <= rm.maxX; x++) {
              const t = world.grid[y][x];
              if (!t || !t.isIndoors || t.roomId !== rm.id || t.onFire) continue;
              const sDisc = getStationDisc(t.type);
              if (sDisc) {
                if (discipline && sDisc === discipline) sameDiscCount++;
                else otherDiscCount++;
                continue;
              }
              if (t.type === T.BED) continue;
              if (this.isBareInteriorFloorTile(t) && !t.type.isDoor &&
                  !(this.isTargetBlacklisted && this.isTargetBlacklisted(world, x, y)) &&
                  this.canPlaceLedgerDeskAt(world, x, y, allowCompact)) {
                if (discipline === 'Alchemist') {
                  // Ensure >= 1 bare orthogonal access tile for this station AND never seal the last orthogonal access tile of any APOTHECARY_SHELF
                  let ownAccess = 0;
                  for (let k = 0; k < 4; k++) {
                    const ax = x + DIRS_4[k][0];
                    const ay = y + DIRS_4[k][1];
                    if (!world.inBounds(ax, ay)) continue;
                    const at = world.grid[ay][ax];
                    if (at && at.isIndoors && at.roomId === rm.id && this.isBareInteriorFloorTile(at)) ownAccess++;
                  }
                  if (ownAccess < 1) continue;
                  let blocksShelf = false;
                  for (let k = 0; k < 4; k++) {
                    const sx = x + DIRS_4[k][0];
                    const sy = y + DIRS_4[k][1];
                    if (!world.inBounds(sx, sy)) continue;
                    const st = world.grid[sy][sx];
                    if (!st || st.type !== T.APOTHECARY_SHELF) continue;
                    let shelfAccess = 0;
                    for (let m = 0; m < 4; m++) {
                      const nx = sx + DIRS_4[m][0];
                      const ny = sy + DIRS_4[m][1];
                      if (nx === x && ny === y) continue;
                      if (!world.inBounds(nx, ny)) continue;
                      const nt = world.grid[ny][nx];
                      if (nt && nt.isIndoors && nt.roomId === rm.id && this.isBareInteriorFloorTile(nt)) shelfAccess++;
                    }
                    if (shelfAccess < 1) { blocksShelf = true; break; }
                  }
                  if (blocksShelf) continue;
                }
                // Score workstations farthest from household beds & away from top-left bed corner
                let minBedD = 6;
                for (let bi = 0; bi < roomBeds.length; bi++) {
                  const bd = Math.abs(roomBeds[bi][0] - x) + Math.abs(roomBeds[bi][1] - y);
                  if (bd < minBedD) minBedD = bd;
                }
                const cSc = minBedD * 6 + ((x === rm.minX && y === rm.minY) ? -4 : 0) + (x === rm.maxX ? 3 : 0);
                if (cSc > candScore) {
                  candScore = cSc;
                  candidate = { x, y };
                }
              }
            }
          }
          if (candidate) {
            let sc = 0;
            if (otherDiscCount === 0) sc += 100;
            if (rm.role === 'workshop' && otherDiscCount === 0) sc += 25;
            if (rm.role === 'bedchamber') sc -= 45;
            if (sameDiscCount > 0 && otherDiscCount === 0) sc += 40;
            if (pass === 0) sc += 10;
            sc -= otherDiscCount * 20;
            sc += candScore;
            if (sc > bestScore) {
              bestScore = sc;
              bestSpot = candidate;
            }
          }
        }
        if (bestSpot && bestScore >= 100) return bestSpot;
      }
      return bestSpot;
    },

    tryRelocateOrphanedProp(world, wantTypes, poolObj, maxStone, maxWood, log = null) {
      if (!world || this.homeRoomId <= 0 || !world.findOrphanedSpecialistProp) return false;
      const orphan = world.findOrphanedSpecialistProp(this, wantTypes);
      if (!orphan) return false;
      const oTile = orphan.tile;
      const isRuin = Boolean(oTile && (!oTile.isIndoors || !oTile.roomId));
      if (!isRuin && this.onCd(Sim.CD.PROP_RELOCATE, world.tickCount)) return false;
      if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, orphan.x, orphan.y)) return false;
      const chebD = Math.max(Math.abs(orphan.x - this.x), Math.abs(orphan.y - this.y));
      if (chebD <= 1) {
        const pName = orphan.tile && orphan.tile.type ? orphan.tile.type.name : 'station';
        world.setTile(orphan.x, orphan.y, Sim.CONFIG.TILES.DIRT);
        this.setCd(Sim.CD.PROP_RELOCATE, world.tickCount + 2400);
        if (poolObj) {
          poolObj.stone = Math.max(poolObj.stone || 0, maxStone);
          poolObj.wood = Math.max(poolObj.wood || 0, maxWood);
        } else {
          this.inventory.stone = (this.inventory.stone || 0) + Math.max(1, maxStone || 1);
          this.inventory.wood = (this.inventory.wood || 0) + Math.max(1, maxWood || 1);
        }
        this.action = `Salvaged orphaned ${pName} from ruins`;
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        const emitLog = typeof log === 'function' ? log : world.log;
        if (emitLog) {
          emitLog(`${this.name} salvaged an orphaned ${pName.toLowerCase()} from ruins at (${orphan.x},${orphan.y}) for relocation.`, 'build', { pos: [orphan.x, orphan.y], npcId: this.id });
        }
        return true;
      }
      if (this.moveAdjacentTo(world, orphan.x, orphan.y) || this.moveToward(world, orphan.x, orphan.y)) {
        this.action = 'Salvaging orphaned station from ruins';
        return true;
      }
      if (this.blacklistTarget) this.blacklistTarget(world, orphan.x, orphan.y, 180);
      return false;
    },

    tryCraftEurekaLedgerDesk(world, npcs, log = null) {
      if (!world || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.homeRoomId <= 0) return false;
      const isSleuth = this.geniusRole === 'Sleuth';
      const isCultivator = this.geniusRole === 'Cultivator' && (this.cultivatorHarvests || 0) >= 2;
      if (!isSleuth && !isCultivator) return false;

      const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const est = myEstId > 0 && world.getEstateById ? world.getEstateById(myEstId) : null;
      if (!est || !est.roomIds) {
        this.clearWorkErrand('eureka_ledger');
        return false;
      }

      const T = Sim.CONFIG.TILES;
      const targetTileType = isSleuth ? T.CASE_LEDGER : T.SEED_LEDGER;
      const existingLedger = world.findAccessibleSpecialistProp
        ? world.findAccessibleSpecialistProp(this, targetTileType, npcs)
        : null;
      if (existingLedger && existingLedger.tile && existingLedger.tile.isIndoors && existingLedger.tile.roomId > 0) {
        const exEst = world.getEstateIdForRoom ? world.getEstateIdForRoom(existingLedger.tile.roomId) : 0;
        if (exEst === myEstId) {
          existingLedger.tile.ledgerAuthorId = this.id;
          existingLedger.tile.ledgerAuthorName = this.name;
          existingLedger.tile.ledgerEstateId = myEstId;
          this._ledgerCraftPool = { role: '', stone: 0, wood: 0 };
          this.clearWorkErrand('eureka_ledger');
          return false;
        }
      }

      let ledgerFloor = null;
      if (this._errandDomain === 'eureka_ledger' && world.inBounds(this._errandTx, this._errandTy)) {
        const lt = world.grid[this._errandTy][this._errandTx];
        if (lt && lt.isIndoors && lt.roomId > 0 &&
            world.getEstateIdForRoom && world.getEstateIdForRoom(lt.roomId) === myEstId &&
            !(this.isTargetBlacklisted && this.isTargetBlacklisted(world, this._errandTx, this._errandTy)) &&
            this.canPlaceLedgerDeskAt(world, this._errandTx, this._errandTy, true)) {
          ledgerFloor = { x: this._errandTx, y: this._errandTy };
        }
      }
      if (!ledgerFloor) {
        ledgerFloor = this.findEstateLedgerFloorSpot(world, est, this.geniusRole);
      }
      if (!ledgerFloor) {
        if (this.tryAnnexWorkshopForMissingStation(world, npcs, log)) return true;
        this.clearWorkErrand('eureka_ledger');
        return false;
      }

      if (!this._ledgerCraftPool || this._ledgerCraftPool.role !== this.geniusRole) {
        this._ledgerCraftPool = { role: this.geniusRole, stone: 0, wood: 0 };
      }
      if (this.tryRelocateOrphanedProp(world, [targetTileType], this._ledgerCraftPool, 1, 2, log)) {
        return true;
      }
      while (this._ledgerCraftPool.stone < 1 && this.inventory.stone > 0) {
        this.inventory.stone--;
        this._ledgerCraftPool.stone++;
      }
      while (this._ledgerCraftPool.wood < 2 && this.inventory.wood > 0) {
        this.inventory.wood--;
        this._ledgerCraftPool.wood++;
      }

      const emitLog = (typeof log === 'function') ? log : world.log;
      this.commitWorkErrand(world, 'eureka_ledger', 180, this.geniusRole, ledgerFloor.x, ledgerFloor.y);

      if (this._ledgerCraftPool.stone < 1) {
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries = 1;
        return this.seekAndHarvest(
          world,
          T.STONE_NODE,
          isSleuth ? 'Gathering slate for Case Ledger' : 'Gathering slate for Seed Ledger',
          emitLog,
          false
        );
      }
      if (this._ledgerCraftPool.wood < 2) {
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries = 1;
        return this.seekAndHarvest(
          world,
          T.TREE,
          isSleuth ? 'Cutting desk timber for Case Ledger' : 'Cutting desk timber for Seed Ledger',
          emitLog,
          false
        );
      }

      const ld = Math.abs(ledgerFloor.x - this.x) + Math.abs(ledgerFloor.y - this.y);
      if (ld <= 1) {
        if (!this.canPlaceLedgerDeskAt(world, ledgerFloor.x, ledgerFloor.y, true)) {
          this.blacklistTarget(world, ledgerFloor.x, ledgerFloor.y, 120);
          this.clearWorkErrand('eureka_ledger');
          return false;
        }
        world.setTile(ledgerFloor.x, ledgerFloor.y, targetTileType, null, this);
        const lt = world.grid[ledgerFloor.y][ledgerFloor.x];
        lt.ledgerDiscipline = isSleuth ? 'Sleuth' : 'Cultivator';
        lt.ledgerAuthorId = this.id;
        lt.ledgerAuthorName = this.name;
        lt.ledgerEstateId = myEstId;
        this.setCd(Sim.CD.PROP_RELOCATE, world.tickCount + 2400);
        this._ledgerCraftPool = { role: '', stone: 0, wood: 0 };
        this.clearWorkErrand('eureka_ledger');
        this._didStationaryWork = true;
        this.moveCooldown = 5;

        if (isSleuth) {
          this.action = 'Crafted Case Ledger Desk!';
          this.addJournal(world, 'Established an indoor Case Ledger Desk for investigative dossiers');
          this.say('Every suspect pattern & forensic clue archived in my Case Ledger!', 'eureka', true);
          if (Sim.Logger) {
            Sim.Logger.record('ESTATE_EXPAND', `${this.name} crafted an indoor Case Ledger Desk inside Estate #${myEstId}`, {
              subtype: 'case_ledger_crafted',
              owner: this.name,
              ownerId: this.id,
              estateId: myEstId,
              pos: [ledgerFloor.x, ledgerFloor.y]
            }, world);
          }
          if (emitLog) {
            emitLog(`[EUREKA] \u2726 Sleuth ${this.name} established a Case Ledger Desk inside ${world.getEstateDisplayName ? world.getEstateDisplayName(myEstId, npcs) : (est.houseName || `Estate #${myEstId}`)}!`, 'build', { pos: [ledgerFloor.x, ledgerFloor.y], npcId: this.id });
          }
        } else {
          this.action = 'Inscribed Seed Ledger!';
          this.addJournal(world, 'Recorded agricultural secrets in an indoor Seed Ledger');
          this.say('Every planting cycle inscribed in our Seed Ledger for my heirs!', 'eureka', true);
          if (Sim.Logger) {
            Sim.Logger.record('ESTATE_EXPAND', `${this.name} crafted an indoor Seed Ledger Desk inside Estate #${myEstId}`, {
              subtype: 'seed_ledger_crafted',
              owner: this.name,
              ownerId: this.id,
              estateId: myEstId,
              pos: [ledgerFloor.x, ledgerFloor.y]
            }, world);
          }
          if (emitLog) {
            emitLog(`[EUREKA] ✦ Cultivator ${this.name} inscribed a Seed Ledger inside ${world.getEstateDisplayName ? world.getEstateDisplayName(myEstId, npcs) : (est.houseName || `Estate #${myEstId}`)}!`, 'build', { pos: [ledgerFloor.x, ledgerFloor.y], npcId: this.id });
          }
        }
        return true;
      }

      if (this.moveToward(world, ledgerFloor.x, ledgerFloor.y)) {
        this.action = isSleuth ? 'Crafting Case Ledger Desk' : 'Inscribing indoor Seed Ledger';
        return true;
      }
      this.blacklistTarget(world, ledgerFloor.x, ledgerFloor.y, 120);
      this.clearWorkErrand('eureka_ledger');
      return false;
    },

    tryCraftMorgueSlab(world, npcs, log = null) {
      if (!world || this.calling !== 'Gravetender' || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.homeRoomId <= 0) {
        return false;
      }
      // v2.1.2: Settlement-wide cap of 1 intact Autopsy Morgue Slab (reuse/reassign instead of duplicating)
      const existingSlab = world.findAnyIntactMorgueSlab ? world.findAnyIntactMorgueSlab() : null;
      if (existingSlab) {
        if (existingSlab.tile && !world.isSpecialistPropOwnerActive(Sim.CONFIG.TILES.MORGUE_SLAB, existingSlab.tile.morgueOwnerId)) {
          existingSlab.tile.morgueOwnerId = this.id;
          existingSlab.tile.morgueOwnerName = this.name;
        }
        this._morgueCraftPool = { stone: 0, wood: 0 };
        this.clearWorkErrand('morgue_slab');
        return false;
      }
      if (world.findMorgueSlabForNpc && world.findMorgueSlabForNpc(this)) {
        this._morgueCraftPool = { stone: 0, wood: 0 };
        this.clearWorkErrand('morgue_slab');
        return false;
      }
      const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const est = myEstId > 0 && world.getEstateById ? world.getEstateById(myEstId) : null;
      if (!est || !est.roomIds || est.roomIds.length === 0) return false;

      const T = Sim.CONFIG.TILES;
      let slabFloor = null;
      if (this._errandDomain === 'morgue_slab' && world.inBounds(this._errandTx, this._errandTy)) {
        const st = world.grid[this._errandTy][this._errandTx];
        if (st && st.isIndoors && st.roomId > 0 &&
            world.getEstateIdForRoom && world.getEstateIdForRoom(st.roomId) === myEstId &&
            this.canPlaceLedgerDeskAt(world, this._errandTx, this._errandTy, true)) {
          slabFloor = { x: this._errandTx, y: this._errandTy };
        }
      }
      if (!slabFloor) {
        // Prefer 'morgue' or 'larder' annex wing, fallback to main room — scoring farthest from T.BED!
        let bestSlabSc = -9999;
        for (let pass = 0; pass < 2 && !slabFloor; pass++) {
          const allowCompact = pass === 1;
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
                if (!t || !t.isIndoors || t.roomId !== rm.id || t.onFire || t.type === T.BED) continue;
                if (this.isBareInteriorFloorTile(t) && !t.type.isDoor &&
                    !(this.isTargetBlacklisted && this.isTargetBlacklisted(world, x, y)) &&
                    this.canPlaceLedgerDeskAt(world, x, y, allowCompact)) {
                  let minBedD = 6;
                  for (let bi = 0; bi < roomBeds.length; bi++) {
                    const bd = Math.abs(roomBeds[bi][0] - x) + Math.abs(roomBeds[bi][1] - y);
                    if (bd < minBedD) minBedD = bd;
                  }
                  const sc = minBedD * 6 + (rm.role === 'bedchamber' ? -45 : 0) + ((rm.hasMorgueSlab || rm.role === 'morgue') ? 30 : 0) + (x === rm.maxX ? 3 : 0);
                  if (sc > bestSlabSc) {
                    bestSlabSc = sc;
                    slabFloor = { x, y };
                  }
                }
              }
            }
          }
        }
      }
      if (!slabFloor) {
        // No floor spot in own estate: reuse an unowned/stale intact slab in-place rather than stalling or duplicating!
        const altSlab = world.findAccessibleSpecialistProp ? world.findAccessibleSpecialistProp(this, T.MORGUE_SLAB, npcs) : null;
        if (altSlab && altSlab.tile) {
          altSlab.tile.morgueOwnerId = this.id;
          altSlab.tile.morgueOwnerName = this.name;
        }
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
      this.commitWorkErrand(world, 'morgue_slab', 160, 'slab', slabFloor.x, slabFloor.y);

      if (this._morgueCraftPool.stone < 2) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 2 - this._morgueCraftPool.stone, 24)) return true;
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries = 1;
        return this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for Morgue Slab', emitLog, false);
      }
      if (this._morgueCraftPool.wood < 1) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 24)) return true;
        if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries = 1;
        return this.seekAndHarvest(world, T.TREE, 'Cutting timber for Morgue Slab', emitLog, false);
      }

      const d = Math.abs(slabFloor.x - this.x) + Math.abs(slabFloor.y - this.y);
      if (d <= 1) {
        const capSlab = world.findAnyIntactMorgueSlab ? world.findAnyIntactMorgueSlab() : null;
        if (capSlab) {
          if (capSlab.tile && !world.isSpecialistPropOwnerActive(T.MORGUE_SLAB, capSlab.tile.morgueOwnerId)) {
            capSlab.tile.morgueOwnerId = this.id;
            capSlab.tile.morgueOwnerName = this.name;
          }
          this._morgueCraftPool = { stone: 0, wood: 0 };
          this.clearWorkErrand('morgue_slab');
          return false;
        }
        if (!this.canPlaceLedgerDeskAt(world, slabFloor.x, slabFloor.y, true)) {
          this.blacklistTarget(world, slabFloor.x, slabFloor.y, 120);
          this.clearWorkErrand('morgue_slab');
          return false;
        }
        world.setTile(slabFloor.x, slabFloor.y, T.MORGUE_SLAB, null, this);
        const mt = world.grid[slabFloor.y][slabFloor.x];
        mt.morgueOwnerId = this.id;
        mt.morgueOwnerName = this.name;
        mt.morgueEstateId = myEstId;
        mt.morgueBody = null;
        this.setCd(Sim.CD.PROP_RELOCATE, world.tickCount + 2400);
        this._morgueCraftPool = { stone: 0, wood: 0 };
        this.clearWorkErrand('morgue_slab');
        this._didStationaryWork = true;
        this.moveCooldown = 5;
        if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'prep');
        this.action = 'Built Autopsy Morgue Slab!';
        this.addJournal(world, 'Built a stone Autopsy Morgue Slab inside my homestead');
        this.say('My stone morgue slab is ready—the dead deserve proper examination.', 'thought', true, 'Built Autopsy Morgue Slab');
        if (Sim.Logger) {
          Sim.Logger.record('ESTATE_EXPAND', `${this.name} built an Autopsy Morgue Slab inside Estate #${myEstId}`, {
            subtype: 'morgue_slab_crafted',
            owner: this.name,
            ownerId: this.id,
            estateId: myEstId,
            pos: [slabFloor.x, slabFloor.y]
          }, world);
        }
        if (emitLog) {
          emitLog(`Undertaker ${this.name} installed an Autopsy Morgue Slab inside ${world.getEstateDisplayName ? world.getEstateDisplayName(myEstId, npcs) : (est.houseName || `Estate #${myEstId}`)} at (${slabFloor.x},${slabFloor.y}).`, 'build', { pos: [slabFloor.x, slabFloor.y], npcId: this.id });
        }
        return true;
      }

      if (this.moveToward(world, slabFloor.x, slabFloor.y)) {
        this.action = 'Installing Autopsy Morgue Slab';
        return true;
      }
      this.blacklistTarget(world, slabFloor.x, slabFloor.y, 120);
      this.clearWorkErrand('morgue_slab');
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
              const hasResidueOrVial = (s.nightshadeResidueTimer || 0) > 0 || ((s.inventory && s.inventory.poisonVial) || 0) > 0;
              const hasHerbOrBrewer = ((s.inventory && s.inventory.nightshade) || 0) > 0 || (body.poisonBrewedById > 0 && s.id === body.poisonBrewedById);
              if (hasResidueOrVial || hasHerbOrBrewer) {
                matchingIds.push(s.id);
                if (body.caseId > 0) {
                  if (hasResidueOrVial) {
                    this.addSuspicion(body.caseId, s.id, isInq ? 0.56 : 0.44, 'nightshade_residue');
                    if (world.recordCaseAnchor) world.recordCaseAnchor(body.caseId, s.id, 'nightshade_residue');
                  } else {
                    this.addSuspicion(body.caseId, s.id, 0.24, null);
                  }
                }
                const sc = (body.caseId > 0 ? this.getSuspicion(body.caseId, s.id) : 0) + (hasResidueOrVial ? 0.45 : 0.15);
                if (sc > primeScore) {
                  primeScore = sc;
                  primeSuspect = s;
                }
              }
              continue;
            }
            const matches = isIronBlade
              ? (s.tool === 'iron_blade')
              : (isIronCleave
                ? (s.tool === 'iron_axe')
                : (isSlash ? (s.tool === 'stone_axe') : (s.tool === 'wood_club' || s.tool === 'none')));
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
        if (activeCase) {
          activeCase.coronerVerdict = {
            by: this.name,
            byId: this.id,
            corrupt: false,
            weapon: body.woundType,
            weaponClass: isPoisonWound ? 'poison' : (body.woundType || 'blunt'),
            toxicologyFinding: isPoisonWound ? 'nightshade toxin (bitter alkaloid discoloration)' : '',
            hoursAgo: ageHours,
            primeSuspectId: primeSuspect ? primeSuspect.id : 0,
            primeSuspectName: primeSuspect ? primeSuspect.name : ''
          };
        }
        this.say(
          primeSuspect
            ? `Autopsy complete: ${weaponLabel}, ~${ageHours}h old. Prime match: ${primeSuspect.name}.`
            : `Autopsy complete: ${weaponLabel}, ~${ageHours}h old.`,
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
            weaponClass: body.woundType,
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

    stepGravetenderCustodyLoop(world, npcs, log = null) {
      if (!world || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      const T = Sim.CONFIG.TILES;
      const emitLog = typeof log === 'function' ? log : world.log;

      // 1. Carrying a body to the morgue slab (Stage 3 -> Stage 4)
      if (this.carryingCorpse && this.carryingCorpse.mode === 'to_morgue') {
        const cc = this.carryingCorpse;
        if (!this.carryingCorpseId) this.carryingCorpseId = cc.victimId || cc.caseId || 1;
        const slab = world.findMorgueSlabForNpc ? world.findMorgueSlabForNpc(this) : null;
        if (slab && slab.tile && !slab.tile.morgueBody) {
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
          if (this.moveAdjacentTo(world, slab.x, slab.y) || this.moveToward(world, slab.x, slab.y)) {
            cc._haulFailTicks = 0;
            this.action = `Hauling ${cc.victimName}'s remains to Morgue Slab`;
            return true;
          }
          cc._haulFailTicks = (cc._haulFailTicks || 0) + 1;
          if (cc._haulFailTicks < 18) {
            this.action = `Hauling ${cc.victimName}'s remains to Morgue Slab`;
            this.moveCooldown = 2;
            return true;
          }
        }
        // Fallback if no empty slab exists or unreachable after 18 retries: complete coroner report first so case never softlocks!
        this.completeMorgueAutopsy(world, npcs, null, cc, emitLog);
        cc.mode = 'to_burial';
      }

      // 2. Carrying a released body to Cemetery / Outskirts (Stage 5 Burial Procession)
      if (this.carryingCorpse && this.carryingCorpse.mode === 'to_burial') {
        const cc = this.carryingCorpse;
        if (!this.carryingCorpseId) this.carryingCorpseId = cc.victimId || cc.caseId || 1;
        let spot = cc._spot;
        let mode = cc._spotMode || '';
        if (spot && world.inBounds(spot.x, spot.y)) {
          const st = world.grid[spot.y][spot.x];
          if (!st || st.isIndoors || st.onFire || (st.type !== T.GRASS && st.type !== T.DIRT && st.type !== T.ASH)) {
            spot = null;
          }
        } else {
          spot = null;
        }
        if (!spot) {
          if (cc.isPariah && world.findPariahFringeSpot) {
            spot = world.findPariahFringeSpot(this.x, this.y, npcs);
            mode = 'pariah';
          } else if (world.cemetery && world.findOpenCemeterySlot) {
            spot = world.findOpenCemeterySlot();
            if (spot) mode = 'hallowed';
          }
          if (!spot && world.findOutskirtsBurialSpot) {
            spot = world.findOutskirtsBurialSpot(this.x, this.y, npcs);
            mode = 'outskirts';
          }
          if (!spot) {
            spot = { x: this.x, y: this.y };
            mode = 'wayside';
          }
          cc._spot = spot;
          cc._spotMode = mode;
        }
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
          const linkedCs = cc.caseId > 0 && world.getCorpseRecordByCaseId ? world.getCorpseRecordByCaseId(cc.caseId) : world.getCorpseRecordByName(cc.victimName);
          if (linkedCs) linkedCs.custodyStage = 'buried';
          const burCase = cc.caseId > 0 && world.getCaseById ? world.getCaseById(cc.caseId) : null;
          if (burCase) burCase.custodyStage = 'buried';
          if (world.markCorpseRemovedByName) world.markCorpseRemovedByName(cc.victimName);
          world.stats.memorials = (world.stats.memorials || 0) + 1;
          if (mode === 'hallowed') world.stats.consecratedCairns = (world.stats.consecratedCairns || 0) + 1;
          else if (mode === 'pariah') world.stats.pariahCairns = (world.stats.pariahCairns || 0) + 1;
          world.activeFuneral = { x: spot.x, y: spot.y, victimName: cc.victimName, victimId: cc.victimId || 0, untilTick: world.tickCount + 90 };
          if (this.setCarryingCorpse) this.setCarryingCorpse(null);
          else { this.carryingCorpse = null; this.carryingCorpseId = 0; }
          this.pendingMemorial = null;
          if (this.applyGravetenderSublimation) this.applyGravetenderSublimation(world, 'burial');
          this.action = `Burying ${cc.victimName} at the cemetery`;
          this.addJournal(world, `Interred ${cc.victimName} after morgue duties`);
          this.say(`Rest in peace, ${cc.victimName}.`, 'social', true, 'Interred remains at the cemetery');
          if (emitLog) {
            const locStr = mode === 'hallowed' ? 'the consecrated Civic Cemetery' : (mode === 'pariah' ? 'the wild fringe' : 'the outskirts burial ground');
            emitLog(`BURIAL: Undertaker ${this.name} interred ${cc.victimName} at ${locStr} (${spot.x},${spot.y}).`, 'life', { pos: [spot.x, spot.y], npcId: this.id });
          }
          this._didStationaryWork = true;
          this.moveCooldown = 5;
          return true;
        }
        if (this.moveAdjacentTo(world, spot.x, spot.y) || this.moveToward(world, spot.x, spot.y)) {
          this.action = `Hauling ${cc.victimName}'s remains to cemetery`;
          return true;
        }
        return false;
      }

      if (this.calling !== 'Gravetender') return false;

      // 3. Work occupied Morgue Slab (Stage 4 Autopsy -> Released for Burial)
      let slab = world.findMorgueSlabForNpc ? world.findMorgueSlabForNpc(this) : null;
      if (slab && slab.tile && slab.tile.morgueBody) {
        const mb = slab.tile.morgueBody;
        const sd = Math.abs(slab.x - this.x) + Math.abs(slab.y - this.y);
        if (sd > 1) {
          if (this.moveAdjacentTo(world, slab.x, slab.y) || this.moveToward(world, slab.x, slab.y)) {
            this.action = mb.stage === 'released_for_burial'
              ? `Heading to retrieve ${mb.victimName} for burial`
              : `Heading to morgue slab (${mb.victimName})`;
            return true;
          }
        } else if (mb.stage === 'autopsying') {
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
          const carryNext = { ...mb, mode: 'to_burial', _spot: null, _spotMode: '' };
          if (this.setCarryingCorpse) this.setCarryingCorpse(carryNext);
          else { this.carryingCorpse = carryNext; this.carryingCorpseId = mb.victimId || mb.caseId || 1; }
          this.action = `Hauling ${mb.victimName}'s remains to cemetery`;
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
      }

      // 4. Collect 'awaiting_pickup' or discovered natural corpses (Stage 3 Pickup)
      if (!world.crimeScenes || world.crimeScenes.length === 0) return false;
      for (let i = 0; i < world.crimeScenes.length; i++) {
        const cs = world.crimeScenes[i];
        if (!cs || cs.bodyRemoved || cs.carrierId > 0 || cs.custodyStage === 'buried') continue;
        if (world.isCorpseClaimedByOtherGravetender && world.isCorpseClaimedByOtherGravetender(cs, this.id, npcs)) continue;
        if (world.honoredNames && world.honoredNames[cs.victimName]) continue;
        const noWatchInspector = (cs.custodyStage === 'reported' || cs.custodyStage === 'scene_secured') &&
          world.hasReachableInspectorForScene && !world.hasReachableInspectorForScene(cs.x, cs.y, npcs);
        const ready = cs.custodyStage === 'awaiting_pickup' || noWatchInspector || (cs.isNaturalCorpse && cs.discovered);
        if (!ready) continue;
        if (!world.inBounds(cs.x, cs.y)) continue;
        if (world.hasAnyRiverBridge && !world.hasAnyRiverBridge() &&
            world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, cs.x, cs.y)) {
          continue;
        }
        if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, cs.x, cs.y)) continue;

        // If housed without a Morgue Slab yet and an unlawful homicide awaits pickup (fresh < 260 ticks), craft home Morgue Slab first!
        if (!slab && !cs.isNaturalCorpse && this.homeRoomId > 0 &&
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
          if (!stalledTooLong && (this.moveAdjacentTo(world, cs.x, cs.y) || this.moveToward(world, cs.x, cs.y))) {
            this.action = `Heading to collect ${cs.victimName}'s remains`;
            return true;
          }
          if (this.blacklistTarget) this.blacklistTarget(world, cs.x, cs.y, 200);
          cs._unreachableCount = (cs._unreachableCount || 0) + 1;
          this._corpsePickupTargetId = 0;
          this._corpsePickupStallTicks = 0;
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
            isNaturalCorpse: Boolean(cs.isNaturalCorpse),
            isPariah
          };
          this.completeMorgueAutopsy(world, npcs, null, fieldBody, emitLog);
          cs.bodyRemoved = true;
          cs.carrierId = this.id;
          const carryBurial = { ...fieldBody, mode: 'to_burial', _spot: null, _spotMode: '' };
          if (this.setCarryingCorpse) this.setCarryingCorpse(carryBurial);
          else { this.carryingCorpse = carryBurial; this.carryingCorpseId = cs.victimId || cs.id || 1; }
          this.action = `Hauling ${cs.victimName}'s remains to cemetery`;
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
          isNaturalCorpse: Boolean(cs.isNaturalCorpse),
          isPariah,
          mode: 'to_morgue',
          _haulFailTicks: 0,
          _spot: null,
          _spotMode: ''
        };
        if (this.setCarryingCorpse) this.setCarryingCorpse(carryMorgue);
        else { this.carryingCorpse = carryMorgue; this.carryingCorpseId = cs.victimId || cs.id || 1; }
        this._lastGravetenderVocationTick = world.tickCount;
        this.action = `Hauling ${cs.victimName}'s remains to Morgue Slab`;
        this.say(`Taking ${cs.victimName} to the morgue slab.`, 'thought', true, 'Hauling remains to Morgue Slab');
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      return false;
    },

    findNearbyLeatherForForge(world, maxRad = 72) {
      if ((this.inventory.curedLeather || 0) > 0) return { inInv: true, x: this.x, y: this.y };
      const storePos = this.findHomeAnchoredStorage(world, (t, sx, sy) =>
        t.storage && (t.storage.curedLeather || 0) > 0 && this.isFriendlyStorage(world, t, sx, sy),
        Math.max(48, maxRad));
      return storePos ? { inInv: false, x: storePos.x, y: storePos.y } : null;
    },

    findBlacksmithStation(world, tileType, maxRad = 28) {
      if (!world) return null;
      const T = Sim.CONFIG.TILES;
      const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const useHouse = this.homeRoomId > 0 && this.houseX >= 0 && world.inBounds(this.houseX, this.houseY);
      const ax = useHouse ? this.houseX : (this.homeX >= 0 && world.inBounds(this.homeX, this.homeY) ? this.homeX : this.x);
      const ay = useHouse ? this.houseY : (this.homeY >= 0 && world.inBounds(this.homeX, this.homeY) ? this.homeY : this.y);

      const regList = tileType === T.BLOOMERY ? world._bloomeries
        : (tileType === T.ARMORY_RACK ? world._armoryRacks
          : (tileType === T.ANVIL ? world._anvils
            : (tileType === T.FORGE_LEDGER ? world._forgeLedgers : null)));

      const pickBetter = (cur, cand, candScore) => (!cur || candScore < cur.score) ? { x: cand.x, y: cand.y, tile: cand.tile, score: candScore } : cur;

      if (regList) {
        let bestOwn = null;
        let bestShared = null;
        const allowShared = tileType === T.BLOOMERY || tileType === T.ANVIL || tileType === T.ARMORY_RACK;
        for (let i = 0; i < regList.length; i++) {
          const ref = regList[i];
          if (!ref || !world.inBounds(ref.x, ref.y)) continue;
          const t = world.grid[ref.y][ref.x];
          if (!t || t.type !== tileType || t.onFire) continue;
          const stEst = (t.isIndoors && t.roomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(t.roomId) : (t.forgeEstateId || t.ledgerEstateId || 0);
          const isOwn = (myEstId > 0 && stEst === myEstId) || (t.builderId > 0 && t.builderId === this.id) || (t.armory && t.armory.ownerId === this.id);
          const d = Math.abs(ref.x - ax) + Math.abs(ref.y - ay);
          if (isOwn) {
            bestOwn = pickBetter(bestOwn, { x: ref.x, y: ref.y, tile: t }, d);
          } else if (allowShared && (stEst === 0 || myEstId === 0 || tileType === T.BLOOMERY || tileType === T.ANVIL || tileType === T.ARMORY_RACK)) {
            bestShared = pickBetter(bestShared, { x: ref.x, y: ref.y, tile: t }, d + 20);
          } else if (tileType === T.FORGE_LEDGER && world.isSpecialistPropOwnerActive &&
              !world.isSpecialistPropOwnerActive(T.FORGE_LEDGER, world.getSpecialistPropOwnerId(t))) {
            bestShared = pickBetter(bestShared, { x: ref.x, y: ref.y, tile: t }, d + 20);
          }
        }
        const chosen = bestOwn || bestShared;
        if (chosen) {
          const ct = chosen.tile;
          const prevOwner = world.getSpecialistPropOwnerId ? world.getSpecialistPropOwnerId(ct) : 0;
          if (world.isSpecialistPropOwnerActive && !world.isSpecialistPropOwnerActive(tileType, prevOwner)) {
            if (tileType === T.FORGE_LEDGER) {
              ct.ledgerAuthorId = this.id;
              ct.ledgerAuthorName = this.name;
              if (myEstId > 0) ct.ledgerEstateId = myEstId;
            } else {
              ct.forgeOwnerId = this.id;
              if (tileType === T.ARMORY_RACK && ct.armory) {
                ct.armory.ownerId = this.id;
                if (myEstId > 0) ct.armory.estateId = myEstId;
              }
            }
          }
          return { x: chosen.x, y: chosen.y, tile: ct };
        }
      }

      const minY = Math.max(1, ay - maxRad);
      const maxY = Math.min(world.h - 2, ay + maxRad);
      const minX = Math.max(1, ax - maxRad);
      const maxX = Math.min(world.w - 2, ax + maxRad);
      let best = null;
      let bestD = 9999;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const t = world.grid[y][x];
          if (!t || t.type !== tileType || t.onFire) continue;
          const stEst = (t.isIndoors && t.roomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(t.roomId) : (t.forgeEstateId || t.ledgerEstateId || 0);
          if (myEstId > 0 && stEst > 0 && stEst !== myEstId && tileType !== T.BLOOMERY && tileType !== T.ANVIL && tileType !== T.ARMORY_RACK) continue;
          const d = Math.abs(x - ax) + Math.abs(y - ay);
          if (d < bestD) { bestD = d; best = { x, y, tile: t }; }
        }
      }
      return best;
    },

    findOutdoorForgeYardSpot(world, maxRad = 6) {
      if (!world) return null;
      const T = Sim.CONFIG.TILES;
      const useHouse = this.homeRoomId > 0 && this.houseX >= 0 && world.inBounds(this.houseX, this.houseY);
      const cx = useHouse ? this.houseX : (this.homeX >= 0 && world.inBounds(this.homeX, this.homeY) ? this.homeX : this.x);
      const cy = useHouse ? this.houseY : (this.homeY >= 0 && world.inBounds(this.homeX, this.homeY) ? this.homeY : this.y);
      const nearDoor = (fx, fy) => {
        for (let dy = -1; dy <= 1; dy++) {
          const ny = fy + dy;
          if (ny < 0 || ny >= world.h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = fx + dx;
            if (nx < 0 || nx >= world.w) continue;
            if (Sim.isAnyDoorTile(world.grid[ny][nx].type)) return true;
          }
        }
        return false;
      };
      const adjWoodWall = (fx, fy) => {
        for (let i = 0; i < 4; i++) {
          const nx = fx + DIRS_4[i][0];
          const ny = fy + DIRS_4[i][1];
          if (!world.inBounds(nx, ny)) continue;
          const ntp = world.grid[ny][nx].type;
          if (ntp === T.WOOD_WALL || ntp === T.HARDWOOD_WALL) return true;
        }
        return false;
      };
      if (world._zonedTileCount > 0 && world.zoneGrid) {
        // v2.8.3c: Full-map zero-alloc scan: Craft (3) -> Unzoned (0) -> fallback. Hard-rejects Plaza (1), Estates (2) & Commons (4)!
        let bestCraftX = -1, bestCraftY = -1, bestCraftD = Infinity;
        let bestCraftWX = -1, bestCraftWY = -1, bestCraftWD = Infinity;
        let bestUnzX = -1, bestUnzY = -1, bestUnzD = Infinity;
        let bestUnzWX = -1, bestUnzWY = -1, bestUnzWD = Infinity;
        let bestFbX = -1, bestFbY = -1, bestFbD = Infinity;
        const zg = world.zoneGrid;
        for (let fy = 1; fy < world.h - 1; fy++) {
          const rOff = fy * world.w;
          for (let fx = 1; fx < world.w - 1; fx++) {
            const d = Math.abs(fx - cx) + Math.abs(fy - cy);
            if (d < 2) continue;
            const ft = world.grid[fy][fx];
            if (!ft || ft.isIndoors || ft.onFire) continue;
            if (ft.type !== T.GRASS && ft.type !== T.DIRT && ft.type !== T.ASH) continue;
            const zv = zg[rOff + fx];
            if (zv === 3) {
              if (d >= bestCraftD && (bestCraftX >= 0 || d >= bestCraftWD)) continue;
            } else if (zv === 0) {
              if (bestCraftX >= 0 || bestCraftWX >= 0) continue;
              if (d >= bestUnzD && (bestUnzX >= 0 || d >= bestUnzWD)) continue;
            } else {
              if (bestCraftX >= 0 || bestCraftWX >= 0 || bestUnzX >= 0 || bestUnzWX >= 0) continue;
              if (d >= bestFbD) continue;
            }
            if (world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, fx, fy)) continue;
            if (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(ft)) continue;
            if (world.roadGrid && world.roadGrid[rOff + fx] > 0) continue;
            if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(fx, fy)) continue;
            if (this.blocksAnyDoorway && this.blocksAnyDoorway(world, fx, fy)) continue;
            if (nearDoor(fx, fy)) continue;
            if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(fx, fy, true)) continue;
            if (world.isTileInGaolZone && world.isTileInGaolZone(fx, fy, 1)) continue;
            const touchesWood = adjWoodWall(fx, fy);
            if (zv === 3) {
              if (!touchesWood && d < bestCraftD) { bestCraftD = d; bestCraftX = fx; bestCraftY = fy; }
              else if (touchesWood && d < bestCraftWD) { bestCraftWD = d; bestCraftWX = fx; bestCraftWY = fy; }
            } else if (zv === 0) {
              if (!touchesWood && d < bestUnzD) { bestUnzD = d; bestUnzX = fx; bestUnzY = fy; }
              else if (touchesWood && d < bestUnzWD) { bestUnzWD = d; bestUnzWX = fx; bestUnzWY = fy; }
            } else if (d < bestFbD) {
              bestFbD = d; bestFbX = fx; bestFbY = fy;
            }
          }
        }
        if (bestCraftX >= 0) return { x: bestCraftX, y: bestCraftY };
        if (bestCraftWX >= 0) return { x: bestCraftWX, y: bestCraftWY };
        if (bestUnzX >= 0) return { x: bestUnzX, y: bestUnzY };
        if (bestUnzWX >= 0) return { x: bestUnzWX, y: bestUnzWY };
        if (bestFbX >= 0) return { x: bestFbX, y: bestFbY };
        return null;
      }
      for (let pass = 0; pass < 2; pass++) {
        const allowRough = pass === 1;
        const limitR = allowRough ? maxRad + 4 : maxRad;
        for (let r = 2; r <= limitR; r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const fx = cx + dx;
              const fy = cy + dy;
              if (!world.inBounds(fx, fy)) continue;
              const ft = world.grid[fy][fx];
              if (!ft || ft.isIndoors || ft.onFire) continue;
              const okType = (ft.type === T.GRASS || ft.type === T.DIRT) || (allowRough && (ft.type === T.ASH || ft.type === T.BERRY_BUSH));
              if (!okType) continue;
              if (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(ft)) continue;
              if (world.roadGrid && world.roadGrid[fy * world.w + fx] > 0) continue;
              if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(fx, fy)) continue;
              if (this.blocksAnyDoorway && this.blocksAnyDoorway(world, fx, fy)) continue;
              if (nearDoor(fx, fy)) continue;
              if (!allowRough && adjWoodWall(fx, fy)) continue;
              if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(fx, fy, true)) continue;
              if (world.isTileInGaolZone && world.isTileInGaolZone(fx, fy, 1)) continue;
              return { x: fx, y: fy };
            }
          }
        }
      }
      return null;
    },

    stepBlacksmithDuty(world, npcs, log = null, opts = null) {
      if (this.geniusRole !== 'Blacksmith' || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      const allowLedgerFallback = !opts || opts.allowLedgerFallback !== false;
      const T = Sim.CONFIG.TILES;
      const emitLog = typeof log === 'function' ? log : (world.log || null);
      const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;

      const ensureStock = (t) => {
        if (!t) return null;
        if (!t.forgeStock) t.forgeStock = { ore: 0, wood: 0, ingot: 0, curedLeather: 0 };
        return t.forgeStock;
      };
      const needsPreHaulMealBreak = () => {
        const mealFloor = this.getMealBreakFloor ? this.getMealBreakFloor(world, npcs, 'genius_prehaul') : 48;
        if (this.hunger >= mealFloor) return false;
        if ((this.inventory.smokedMeat || 0) > 0) {
          this.inventory.smokedMeat--;
          this.hunger = Math.min(100, this.hunger + 56);
          this.adjustPsyche(12);
          this.action = 'Eating smoked meat before forge haul';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if ((this.inventory.grain || 0) > 0) {
          this.inventory.grain--;
          this.hunger = Math.min(100, this.hunger + 48);
          this.adjustPsyche(6.5);
          this.action = 'Eating root-grain before forge haul';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if ((this.inventory.rations || 0) > 0) {
          this.inventory.rations--;
          this.hunger = Math.min(100, this.hunger + 42);
          if (this.psyche < 78) this.adjustPsyche(2.0);
          this.action = 'Eating rations before forge haul';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if ((this.inventory.berries || 0) > 0) {
          this.inventory.berries--;
          this.hunger = Math.min(100, this.hunger + 34);
          if (this.psyche < 75) this.adjustPsyche(1.0);
          this.action = 'Eating berries before forge haul';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.withdrawFoodFromStorage && this.withdrawFoodFromStorage(world)) return true;
        return false;
      };
      const freeSlotForForge = (keepKeys) => {
        if (this.freeCarrySpace() >= 1) return true;
        const shedOrder = ['stone', 'hardwood', 'ashlar', 'wood', 'ore'];
        for (let i = 0; i < shedOrder.length; i++) {
          const k = shedOrder[i];
          if (keepKeys && keepKeys[k]) continue;
          if ((this.inventory[k] || 0) > 0) {
            this.inventory[k]--;
            if (this.freeCarrySpace() >= 1) return true;
          }
        }
        if ((this.inventory.berries || 0) > 1) {
          this.inventory.berries--;
          return this.freeCarrySpace() >= 1;
        }
        if (!keepKeys || !keepKeys.wood) {
          if ((this.inventory.wood || 0) > 0) { this.inventory.wood--; return true; }
        }
        return this.freeCarrySpace() >= 1;
      };
      const consumeForgeRes = (stockA, stockB, key, amount) => {
        let left = amount;
        if (stockA && (stockA[key] || 0) > 0) {
          const take = Math.min(left, stockA[key]);
          stockA[key] -= take;
          left -= take;
        }
        if (left > 0 && stockB && (stockB[key] || 0) > 0) {
          const take = Math.min(left, stockB[key]);
          stockB[key] -= take;
          left -= take;
        }
        if (left > 0 && (this.inventory[key] || 0) > 0) {
          const take = Math.min(left, this.inventory[key]);
          this.inventory[key] -= take;
          left -= take;
        }
        return left === 0;
      };

      // 0. Ensure Blacksmith has at least a stone_axe to chip IRON_ORE
      const myToolRank = (Sim.CONFIG.TOOLS[this.tool] && Sim.CONFIG.TOOLS[this.tool].rank) || 0;
      if (myToolRank < 2 && this.tryCraftTool(world, emitLog)) return true;

      const bloomery = this.findBlacksmithStation(world, T.BLOOMERY, 36);
      const anvil = this.findBlacksmithStation(world, T.ANVIL, 36);
      const armory = this.findBlacksmithStation(world, T.ARMORY_RACK, 36);
      const forgeLedger = this.findBlacksmithStation(world, T.FORGE_LEDGER, 36);
      if (!forgeLedger && this.homeRoomId > 0 && this.tryRelocateOrphanedProp(world, [T.FORGE_LEDGER], null, 1, 2, emitLog)) {
        return true;
      }

      const bloomStock = bloomery ? ensureStock(bloomery.tile) : null;
      const anvilStock = anvil ? ensureStock(anvil.tile) : null;
      const availIngots = (this.inventory.ingot || 0) + (bloomStock ? (bloomStock.ingot || 0) : 0) + (anvilStock ? (anvilStock.ingot || 0) : 0);

      // 1. Construct Stone Bloomery if none exists
      if (!bloomery) {
        const ySpot = this.findOutdoorForgeYardSpot(world, 8);
        if (ySpot) {
          if ((this.inventory.stone || 0) < 3) {
            if (needsPreHaulMealBreak()) return true;
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 3 - (this.inventory.stone || 0), 24)) return true;
            freeSlotForForge({ stone: 1, wood: 1 });
            if (this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for Bloomery kiln', emitLog, false, 36)) return true;
            return false;
          }
          if ((this.inventory.wood || 0) < 1) {
            if (needsPreHaulMealBreak()) return true;
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 24)) return true;
            freeSlotForForge({ stone: 1, wood: 1 });
            if (this.seekAndHarvest(world, T.TREE, 'Cutting timber for Bloomery frame', emitLog, false, 36)) return true;
            return false;
          }
          const d = Math.abs(ySpot.x - this.x) + Math.abs(ySpot.y - this.y);
          if (d <= 1) {
            world.setTile(ySpot.x, ySpot.y, T.BLOOMERY, null, this);
            const bt = world.grid[ySpot.y][ySpot.x];
            bt.forgeOwnerId = this.id;
            bt.forgeEstateId = myEstId;
            bt.fuel = 160;
            bt.temp = 280;
            bt.forgeStock = { ore: 0, wood: 0, ingot: 0, curedLeather: 0 };
            this.inventory.stone -= 3;
            this.inventory.wood -= 1;
            this.action = 'Built Stone Bloomery!';
            this.say('Bloomery kiln is up—time to smelt valley ore!', 'eureka', true);
            if (emitLog) emitLog(`[EUREKA] ✦ Blacksmith ${this.name} raised a Stone Bloomery at (${ySpot.x},${ySpot.y})!`, 'build', { pos: [ySpot.x, ySpot.y], npcId: this.id });
            this._didStationaryWork = true;
            this.moveCooldown = 5;
            return true;
          }
          if (this.moveAdjacentTo(world, ySpot.x, ySpot.y) || this.moveToward(world, ySpot.x, ySpot.y)) {
            this.action = 'Heading to build Stone Bloomery';
            return true;
          }
          return false;
        }
      }

      // 2. Place Anvil & Armory Rack immediately once an ingot exists (pulling staged ingot if needed)
      if (!anvil && availIngots >= 1) {
        if ((this.inventory.ingot || 0) < 1 && bloomStock && (bloomStock.ingot || 0) > 0) {
          if (Math.abs(bloomery.x - this.x) + Math.abs(bloomery.y - this.y) > 1) {
            if (this.moveAdjacentTo(world, bloomery.x, bloomery.y) || this.moveToward(world, bloomery.x, bloomery.y)) {
              this.action = 'Fetching ingot from Bloomery';
              return true;
            }
            return false;
          }
          freeSlotForForge({ ingot: 1, stone: 1 });
          if (this.freeCarrySpace() >= 1) {
            bloomStock.ingot--;
            this.inventory.ingot = (this.inventory.ingot || 0) + 1;
            this.action = 'Collected smelted ingot';
            this._didStationaryWork = true;
            this.moveCooldown = 2;
            return true;
          }
        }
        const ySpot = this.findOutdoorForgeYardSpot(world, 6);
        if (!ySpot && this.homeRoomId > 0 && this.tryAnnexWorkshopForMissingStation(world, npcs, emitLog)) return true;
        if (ySpot && (this.inventory.ingot || 0) >= 1) {
          if ((this.inventory.stone || 0) < 2) {
            if (needsPreHaulMealBreak()) return true;
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 2 - (this.inventory.stone || 0), 24)) return true;
            freeSlotForForge({ ingot: 1, stone: 1 });
            if (this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying anvil base stone', emitLog, false, 36)) return true;
            return false;
          }
          if (Math.abs(ySpot.x - this.x) + Math.abs(ySpot.y - this.y) <= 1) {
            world.setTile(ySpot.x, ySpot.y, T.ANVIL, null, this);
            const at = world.grid[ySpot.y][ySpot.x];
            at.forgeOwnerId = this.id;
            at.forgeEstateId = myEstId;
            at.forgeStock = { ore: 0, wood: 0, ingot: 0, curedLeather: 0 };
            this.inventory.stone -= 2;
            this.inventory.ingot -= 1;
            this.action = 'Set Forging Anvil!';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, ySpot.x, ySpot.y) || this.moveToward(world, ySpot.x, ySpot.y)) {
            this.action = 'Setting up Forging Anvil';
            return true;
          }
          return false;
        }
      }
      if (anvil && !armory && availIngots >= 1) {
        if ((this.inventory.ingot || 0) < 1) {
          const srcSite = (bloomStock && (bloomStock.ingot || 0) > 0) ? { site: bloomery, stock: bloomStock } : ((anvilStock && (anvilStock.ingot || 0) > 0) ? { site: anvil, stock: anvilStock } : null);
          if (srcSite) {
            if (Math.abs(srcSite.site.x - this.x) + Math.abs(srcSite.site.y - this.y) > 1) {
              if (this.moveAdjacentTo(world, srcSite.site.x, srcSite.site.y) || this.moveToward(world, srcSite.site.x, srcSite.site.y)) {
                this.action = 'Fetching ingot for Armory Rack';
                return true;
              }
              return false;
            }
            freeSlotForForge({ ingot: 1, wood: 1 });
            if (this.freeCarrySpace() >= 1) {
              srcSite.stock.ingot--;
              this.inventory.ingot = (this.inventory.ingot || 0) + 1;
              this.action = 'Collected ingot for Armory Rack';
              this._didStationaryWork = true;
              this.moveCooldown = 2;
              return true;
            }
          }
        }
        const ySpot = this.findOutdoorForgeYardSpot(world, 6);
        if (!ySpot && this.homeRoomId > 0 && this.tryAnnexWorkshopForMissingStation(world, npcs, emitLog)) return true;
        if (ySpot && (this.inventory.ingot || 0) >= 1) {
          if ((this.inventory.wood || 0) < 2) {
            if (needsPreHaulMealBreak()) return true;
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2 - (this.inventory.wood || 0), 24)) return true;
            freeSlotForForge({ ingot: 1, wood: 1 });
            if (this.seekAndHarvest(world, T.TREE, 'Cutting timber for Armory Rack', emitLog, false, 36)) return true;
            return false;
          }
          if (Math.abs(ySpot.x - this.x) + Math.abs(ySpot.y - this.y) <= 1) {
            world.setTile(ySpot.x, ySpot.y, T.ARMORY_RACK, null, this);
            const ar = world.grid[ySpot.y][ySpot.x];
            ar.forgeOwnerId = this.id;
            ar.forgeEstateId = myEstId;
            if (ar.armory) { ar.armory.ownerId = this.id; ar.armory.estateId = myEstId; }
            this.inventory.wood -= 2;
            this.inventory.ingot -= 1;
            this.action = 'Built Armory Rack!';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, ySpot.x, ySpot.y) || this.moveToward(world, ySpot.x, ySpot.y)) {
            this.action = 'Building Armory Rack';
            return true;
          }
          return false;
        }
      }

      // 3. Incremental Staging & Solo/Cohort Smelting at T.BLOOMERY
      const hasLeather = Boolean(this.findNearbyLeatherForForge(world, 20));
      const hasFlux = (this.inventory.quenchingOil || 0) > 0;
      const woodCost = (hasLeather || hasFlux) ? 2 : 3;
      const smeltReq = hasFlux ? 10 : (hasLeather ? 14 : 24);
      const needMoreIngot = !anvil || !armory || availIngots < 2 || myToolRank < 3 ||
        (armory && armory.tile.armory && ((armory.tile.armory.ironAxes || 0) + (armory.tile.armory.ironBlades || 0) + (armory.tile.armory.sabBlades || 0)) < 3);

      if (bloomery && needMoreIngot && availIngots < 3) {
        const invOre = this.inventory.ore || 0;
        const invWood = this.inventory.wood || 0;
        const availOre = invOre + (bloomStock.ore || 0);
        const availWood = invWood + (bloomStock.wood || 0);
        const bd = Math.abs(bloomery.x - this.x) + Math.abs(bloomery.y - this.y);

        const shouldStage =
          (invOre > 0 && bloomStock.ore < 4 && availWood < woodCost && this.freeCarrySpace() < (woodCost - invWood)) ||
          (invWood > 0 && bloomStock.wood < 6 && availOre < 2 && this.freeCarrySpace() < (2 - invOre)) ||
          (this.freeCarrySpace() <= 0 && (invOre > 0 || invWood > 0));
        if (shouldStage) {
          if (this.onCd && this.onCd(Sim.CD.TASK_HYST, world.tickCount) && this._taskHystTag === 'bedchamber' &&
              (world.hour >= 21.0 || world.hour < 5.5)) {
            return false;
          }
          if (bd > 1) {
            if (this.moveAdjacentTo(world, bloomery.x, bloomery.y) || this.moveToward(world, bloomery.x, bloomery.y)) {
              if (this.setCd) this.setCd(Sim.CD.TASK_HYST, world.tickCount + 55);
              this._taskHystTag = 'bloomery_stage';
              if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'bloomery_stage', 45, 'Staging ore & charcoal at Bloomery');
              this.action = 'Staging ore & charcoal at Bloomery';
              return true;
            }
            return false;
          }
          let stagedAny = false;
          if (invOre > 0 && bloomStock.ore < 6) {
            const put = Math.min(invOre, 6 - bloomStock.ore);
            this.inventory.ore = Math.max(0, (this.inventory.ore || 0) - put);
            bloomStock.ore += put;
            stagedAny = true;
          }
          if (invWood > 0 && bloomStock.wood < 8) {
            const put = Math.min(invWood, 8 - bloomStock.wood);
            this.inventory.wood = Math.max(0, (this.inventory.wood || 0) - put);
            bloomStock.wood += put;
            stagedAny = true;
          }
          if (stagedAny) {
            if (this.clearTaskCommit) this.clearTaskCommit('bloomery_stage');
            if (this._taskHystTag === 'bloomery_stage') this._taskHystTag = '';
            this.action = 'Staged forge materials at Bloomery';
            this._didStationaryWork = true;
            this.moveCooldown = 2;
            return true;
          }
        }

        if (availOre < 2) {
          if (needsPreHaulMealBreak()) return true;
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'ore', 2 - availOre, 24)) return true;
          freeSlotForForge({ ore: 1, wood: 1, ingot: 1 });
          if (this.seekAndHarvest(world, T.IRON_ORE, 'Mining iron ore vein', emitLog, false, 64)) return true;
          return false;
        }
        if (availWood < woodCost) {
          if (needsPreHaulMealBreak()) return true;
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', woodCost - availWood, 24)) return true;
          freeSlotForForge({ ore: 1, wood: 1, ingot: 1 });
          const inTimberTrek = this._actLockDomain === 'timber_trek' && world.tickCount < (this._actLockUntil || 0);
          if ((inTimberTrek || !this.canStartOutdoorResourceTrek || this.canStartOutdoorResourceTrek(world)) &&
              this.seekAndHarvest(world, T.TREE, 'Cutting charcoal timber for bloomery', emitLog, false, 36)) {
            this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 55);
            this.setActivityLock('timber_trek', world.tickCount + 65, this._targetX, this._targetY, 'timber_trek');
            if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'bloomery_stage', 50, 'Cutting charcoal timber for bloomery');
            return true;
          }
          return false;
        }
        if (bd > 1) {
          if (this.moveAdjacentTo(world, bloomery.x, bloomery.y) || this.moveToward(world, bloomery.x, bloomery.y)) {
            if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'bloomery_stage', 50, 'Hauling ore to Bloomery');
            this.action = 'Hauling ore to Bloomery';
            return true;
          }
          return false;
        }
        if (this.clearTaskCommit) this.clearTaskCommit('bloomery_stage');
        const bt = bloomery.tile;
        if ((this.inventory.ore || 0) > 0 && bloomStock.ore < 6) {
          const put = Math.min(this.inventory.ore, 6 - bloomStock.ore);
          this.inventory.ore -= put; bloomStock.ore += put;
        }
        if ((this.inventory.wood || 0) > 0 && bloomStock.wood < 8) {
          const put = Math.min(this.inventory.wood, 8 - bloomStock.wood);
          this.inventory.wood -= put; bloomStock.wood += put;
        }
        bt.fuel = Math.max(bt.fuel || 0, 180);
        bt.temp = 320;
        world.lightDirty = true;
        const wsMult = this.getHomeWorkshopMult ? this.getHomeWorkshopMult(world, bloomery.x, bloomery.y) : 1.0;
        const whetMult = world.tickCount < (this.whetstoneBoostUntil || 0) ? 1.25 : 1.0;
        bt.smeltProgress = (bt.smeltProgress || 0) + 4 * wsMult * whetMult;
        if (bt.smeltProgress >= smeltReq) {
          bt.smeltProgress = 0;
          consumeForgeRes(bloomStock, null, 'ore', 2);
          consumeForgeRes(bloomStock, null, 'wood', woodCost);
          if (this.freeCarrySpace() >= 1) {
            this.inventory.ingot = (this.inventory.ingot || 0) + 1;
          } else {
            bloomStock.ingot = (bloomStock.ingot || 0) + 1;
          }
          this.ingotsSmelted = (this.ingotsSmelted || 0) + 1;
          this.action = hasLeather ? 'Smelted iron ingot (bellows synergy!)' : 'Smelted iron ingot!';
          if (world.stats) world.stats.storedIngots = (world.stats.storedIngots || 0) + 1;
        } else {
          this.action = hasLeather ? 'Smelting iron ore (leather bellows)' : 'Smelting iron ore at Bloomery';
        }
        this._didStationaryWork = true;
        this.moveCooldown = Math.max(2, Math.round(3 / wsMult));
        return true;
      }

      // 4. Forging at Anvil -> Armory Rack (iron_axe -> iron_blade -> leather_jerkin / iron_mail cohort synergy!)
      if (anvil && armory && armory.tile.armory) {
        const ar = armory.tile.armory;
        const totIngot = availIngots;
        const totWood = (this.inventory.wood || 0) + (anvilStock ? (anvilStock.wood || 0) : 0) + (bloomStock ? (bloomStock.wood || 0) : 0);
        const totLeather = (this.inventory.curedLeather || 0) + (anvilStock ? (anvilStock.curedLeather || 0) : 0);
        const canForgeAxe = totIngot >= 1 && totWood >= 1 && (myToolRank < 3 || (ar.ironAxes || 0) < 3);
        const canForgeBlade = totIngot >= 2 && totWood >= 1 && ((ar.ironBlades || 0) + (ar.sabBlades || 0)) < 4;
        const canForgeJerkin = totLeather >= 2 && (ar.leatherJerkins || 0) < 3;
        const canForgeMail = totIngot >= 2 && totLeather >= 1 && ((ar.ironMails || 0) + (ar.sabMails || 0)) < 3;

        if (!canForgeAxe && !canForgeBlade && totIngot >= 1 && totWood < 1) {
          if (needsPreHaulMealBreak()) return true;
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 24)) return true;
          freeSlotForForge({ ingot: 1, wood: 1 });
          if (this.seekAndHarvest(world, T.TREE, 'Cutting haft timber for forging', emitLog, false, 36)) return true;
          return false;
        }
        if (!canForgeJerkin && !canForgeMail && totLeather < 2) {
          const lSpot = this.findNearbyLeatherForForge(world, 22);
          if (lSpot && !lSpot.inInv && this.withdrawMaterialFromStorage) {
            if (this.withdrawMaterialFromStorage(world, 'curedLeather', 2 - (this.inventory.curedLeather || 0), 22)) return true;
          }
        }
        if (canForgeAxe || canForgeBlade || canForgeJerkin || canForgeMail) {
          if (Math.abs(anvil.x - this.x) + Math.abs(anvil.y - this.y) > 1) {
            if (this.moveAdjacentTo(world, anvil.x, anvil.y) || this.moveToward(world, anvil.x, anvil.y)) {
              this.action = 'Heading to Forging Anvil';
              return true;
            }
            return false;
          }
          const isCorrupt = Boolean(this.geniusRole === 'Blacksmith' && this.isBornCorruptGenius && this.isBornCorruptGenius());
          if (canForgeAxe) {
            consumeForgeRes(anvilStock, bloomStock, 'ingot', 1);
            consumeForgeRes(anvilStock, bloomStock, 'wood', 1);
            if (myToolRank < 3) {
              this.tool = 'iron_axe';
              this.action = 'Forged own Iron Axe!';
            } else {
              ar.ironAxes = (ar.ironAxes || 0) + 1;
              this.action = 'Forged Iron Axe for Armory';
            }
            this.gearForged = (this.gearForged || 0) + 1;
            if (world.stats) world.stats.ironArmsCrafted = (world.stats.ironArmsCrafted || 0) + 1;
            if (world.awardCivicMarks) world.awardCivicMarks(1, 'craft', true);
          } else if (canForgeMail) {
            consumeForgeRes(anvilStock, bloomStock, 'ingot', 2);
            consumeForgeRes(anvilStock, null, 'curedLeather', 1);
            if (isCorrupt && Math.random() < 0.45) ar.sabMails = (ar.sabMails || 0) + 1;
            else ar.ironMails = (ar.ironMails || 0) + 1;
            this.action = 'Riveted Iron Mail hauberk!';
            this.gearForged = (this.gearForged || 0) + 1;
            if (world.stats) world.stats.ironArmsCrafted = (world.stats.ironArmsCrafted || 0) + 1;
            if (world.awardCivicMarks) world.awardCivicMarks(1, 'craft', true);
          } else if (canForgeBlade) {
            consumeForgeRes(anvilStock, bloomStock, 'ingot', 2);
            consumeForgeRes(anvilStock, bloomStock, 'wood', 1);
            if (isCorrupt && Math.random() < 0.45) ar.sabBlades = (ar.sabBlades || 0) + 1;
            else ar.ironBlades = (ar.ironBlades || 0) + 1;
            this.action = 'Forged Iron Blade!';
            this.gearForged = (this.gearForged || 0) + 1;
            if (world.stats) world.stats.ironArmsCrafted = (world.stats.ironArmsCrafted || 0) + 1;
            if (world.awardCivicMarks) world.awardCivicMarks(1, 'craft', true);
          } else if (canForgeJerkin) {
            consumeForgeRes(anvilStock, null, 'curedLeather', 2);
            ar.leatherJerkins = (ar.leatherJerkins || 0) + 1;
            this.action = 'Stitched Leather Jerkin!';
            this.gearForged = (this.gearForged || 0) + 1;
            if (world.awardCivicMarks) world.awardCivicMarks(1, 'craft', true);
          }
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
      }

      // 5. Deposit surplus ingots for Masons (IRON_DOOR)
      if ((this.inventory.ingot || 0) >= 3 && this.depositMaterialToDepot && this.depositMaterialToDepot(world, 'ingot', 2, 8, 22)) {
        return true;
      }

      // 6. Craft indoor FORGE_LEDGER (annex workshop wing if housemate filled indoor rooms; yard fallback otherwise!)
      if (!forgeLedger) {
        const est = (this.homeRoomId > 0 && myEstId > 0 && world.getEstateById) ? world.getEstateById(myEstId) : null;
        const indoorFSpot = est ? this.findEstateLedgerFloorSpot(world, est, 'Blacksmith') : null;
        if (est && !indoorFSpot && this.tryAnnexWorkshopForMissingStation(world, npcs, emitLog)) return true;
        const fSpot = indoorFSpot || this.findOutdoorForgeYardSpot(world, 8);
        if (fSpot) {
          if ((this.inventory.stone || 0) < 1) {
            if (needsPreHaulMealBreak()) return true;
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 1, 20)) return true;
            freeSlotForForge({ stone: 1, wood: 1 });
            if (this.seekAndHarvest(world, T.STONE_NODE, 'Gathering slate for Forge Ledger', emitLog, false, 36)) return true;
            return false;
          }
          if ((this.inventory.wood || 0) < 2) {
            if (needsPreHaulMealBreak()) return true;
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2 - (this.inventory.wood || 0), 20)) return true;
            freeSlotForForge({ stone: 1, wood: 1 });
            if (this.seekAndHarvest(world, T.TREE, 'Cutting timber for Forge Ledger', emitLog, false, 36)) return true;
            return false;
          }
          if (Math.abs(fSpot.x - this.x) + Math.abs(fSpot.y - this.y) <= 1) {
            world.setTile(fSpot.x, fSpot.y, T.FORGE_LEDGER, null, this);
            const lt = world.grid[fSpot.y][fSpot.x];
            lt.ledgerDiscipline = 'Blacksmith';
            lt.ledgerAuthorId = this.id;
            lt.ledgerAuthorName = this.name;
            lt.ledgerEstateId = myEstId;
            lt.forgeOwnerId = this.id;
            lt.forgeEstateId = myEstId;
            this.inventory.stone -= 1; this.inventory.wood -= 2;
            this.action = 'Built Forge Blueprint Desk!';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, fSpot.x, fSpot.y) || this.moveToward(world, fSpot.x, fSpot.y)) {
            this.action = 'Setting up Forge Blueprint Desk';
            return true;
          }
          return false;
        }
      }

      // 7. Fallback Blueprint Drafting (respects allowLedgerFallback!)
      if (allowLedgerFallback && forgeLedger) {
        if (Math.abs(forgeLedger.x - this.x) + Math.abs(forgeLedger.y - this.y) > 1) {
          if (this.moveAdjacentTo(world, forgeLedger.x, forgeLedger.y) || this.moveToward(world, forgeLedger.x, forgeLedger.y)) {
            this.action = 'Heading to Forge Ledger';
            return true;
          }
          return false;
        } else {
          this.action = 'Drafting forge blueprints at Forge Ledger';
          this._didStationaryWork = true;
          this.moveCooldown = 6;
          return true;
        }
      }
      return false;
    },

    tryEquipFromArmory(world, npcs, log = null) {
      if (!world || !world._armoryRacks || world._armoryRacks.length === 0 || this.hasTrait('pacifist')) return false;
      const T = Sim.CONFIG.TILES;
      const curToolRank = (Sim.CONFIG.TOOLS[this.tool] && Sim.CONFIG.TOOLS[this.tool].rank) || 0;
      const curArmorRank = (Sim.CONFIG.ARMOR[this.armor] && Sim.CONFIG.ARMOR[this.armor].rank) || 0;
      const wantsBlade = this.calling === 'Watchman' || this.calling === 'Hunter' || this._guardingVipId > 0 || this.hasTrait('brawler');
      const wantsIronAxe = this.calling === 'Mason' || this.calling === 'Grove Tender' || this.calling === 'Hunter' || this.geniusRole === 'Cultivator' || this.geniusRole === 'Blacksmith';
      const wantsArmor = wantsBlade || Boolean(this.geniusRole) || this.hasTrait('paranoid');
      if (!((wantsBlade && curToolRank < 4) || (wantsIronAxe && curToolRank < 3) || (wantsArmor && curArmorRank < 2))) {
        return false;
      }

      for (let i = 0; i < world._armoryRacks.length; i++) {
        const rr = world._armoryRacks[i];
        if (!world.inBounds(rr.x, rr.y)) continue;
        const rt = world.grid[rr.y][rr.x];
        if (!rt || rt.type !== T.ARMORY_RACK || !rt.armory) continue;
        const ar = rt.armory;
        const ownerNpc = (ar.ownerId > 0 && npcs) ? npcs[ar.ownerId - 1] : null;
        const dislikedByOwner = Boolean(ownerNpc && ownerNpc.isBornCorruptGenius && ownerNpc.isBornCorruptGenius() &&
          (ownerNpc.getTrust(this.id) < 0.25 || (this.calling === 'Watchman' && !ownerNpc.isClanmateOf(this))));

        const canGetBlade = wantsBlade && curToolRank < 4 && ((ar.ironBlades || 0) > 0 || (dislikedByOwner && (ar.sabBlades || 0) > 0));
        const canGetAxe = wantsIronAxe && curToolRank < 3 && (ar.ironAxes || 0) > 0;
        const canGetMail = wantsArmor && curArmorRank < 2 && ((ar.ironMails || 0) > 0 || (dislikedByOwner && (ar.sabMails || 0) > 0));
        const canGetJerkin = wantsArmor && curArmorRank < 1 && (ar.leatherJerkins || 0) > 0;
        if (!canGetBlade && !canGetAxe && !canGetMail && !canGetJerkin) continue;

        if (Math.abs(rr.x - this.x) + Math.abs(rr.y - this.y) > 1) {
          if (this.moveAdjacentTo(world, rr.x, rr.y) || this.moveToward(world, rr.x, rr.y)) {
            this.action = 'Equipping gear at Armory Rack';
            return true;
          }
          continue;
        }
        if (canGetBlade) {
          if (dislikedByOwner && (ar.sabBlades || 0) > 0) {
            ar.sabBlades--;
            this.toolSabotaged = true;
            this._sabotagedById = ar.ownerId;
          } else {
            ar.ironBlades--;
            this.toolSabotaged = false;
          }
          this.tool = 'iron_blade';
          this.action = 'Equipped Iron Blade from Armory';
        } else if (canGetAxe) {
          ar.ironAxes--;
          this.tool = 'iron_axe';
          this.toolSabotaged = false;
          this.action = 'Equipped Iron Axe from Armory';
        }
        if (canGetMail) {
          if (dislikedByOwner && (ar.sabMails || 0) > 0) {
            ar.sabMails--;
            this.armorSabotaged = true;
            this._sabotagedById = ar.ownerId;
          } else {
            ar.ironMails--;
            this.armorSabotaged = false;
          }
          this.armor = 'iron_mail';
        } else if (canGetJerkin) {
          ar.leatherJerkins--;
          this.armor = 'leather_jerkin';
          this.armorSabotaged = false;
        }
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      return false;
    },

    tryStudyEstateForgeLedger(world, npcs, log = null) {
      if (!world || this.geniusRole || this.homeRoomId <= 0) return false;
      const T = Sim.CONFIG.TILES;
      const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const est = myEstId > 0 && world.getEstateById ? world.getEstateById(myEstId) : null;
      if (!est || !est.roomIds) return false;
      let ledgerPos = null;
      for (let ri = 0; ri < est.roomIds.length && !ledgerPos; ri++) {
        const rm = world.getRoomById(est.roomIds[ri]);
        if (!rm) continue;
        for (let y = rm.minY; y <= rm.maxY && !ledgerPos; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (t && t.isIndoors && t.roomId === rm.id && t.type === T.FORGE_LEDGER && !t.onFire) {
              ledgerPos = { x, y };
              break;
            }
          }
        }
      }
      if (!ledgerPos) return false;
      if (Math.abs(ledgerPos.x - this.x) + Math.abs(ledgerPos.y - this.y) > 1) {
        if (this.moveToward(world, ledgerPos.x, ledgerPos.y)) {
          this._activeIntentTag = 'study_forge_ledger';
          this.action = 'Studying ancestral Forge Ledger';
          return true;
        }
        return false;
      }
      this.blacksmithLessons = (this.blacksmithLessons || 0) + 0.35;
      this.action = 'Studying ancestral Forge Ledger';
      this._didStationaryWork = true;
      this.moveCooldown = 5;
      if (this.gen >= 2 && this.blacksmithLessons >= 3.0) {
        const sat = world.getBlacksmithSaturation ? world.getBlacksmithSaturation(npcs) : { livingBlacksmiths: 0 };
        if (sat.livingBlacksmiths < 1) {
          this.awakenGenius('Blacksmith', world, npcs, 'Inherited ancestral Forge Ledger', log);
        }
      }
      return true;
    },

    stepVipBodyguardDuty(world, npcs, log = null) {
      if (!world || !world.findBestVipToGuard || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      if (this.hasActiveRemedyFetch && this.hasActiveRemedyFetch(world)) return false;
      const escortHungerFloor = Math.max(46, (this.getMealBreakFloor ? this.getMealBreakFloor(world, npcs, 'forage') : 44) + 4);
      const carriedEdible = Sim.NPCHelpers.countEdibleFood(this.inventory);
      if (this.hunger < escortHungerFloor || (carriedEdible === 0 && this.hunger < escortHungerFloor + 6) || this.warmth < 38) {
        this._guardingVipId = 0;
        this._guardShiftUntil = 0;
        return false;
      }
      let vip = null;
      if (this._guardingVipId > 0 && world.tickCount < (this._guardShiftUntil || 0)) {
        const locked = npcs[this._guardingVipId - 1];
        if (locked && locked.alive && !locked.isOffMapOrOut(world) && !locked.isImprisoned && locked.geniusRole) {
          vip = locked;
        } else {
          this._guardingVipId = 0;
          this._guardShiftUntil = 0;
        }
      }
      if (!vip) {
        vip = world.findBestVipToGuard(this, npcs);
        if (!vip) return false;
        this._guardingVipId = vip.id;
        this._guardShiftUntil = world.tickCount + 68;
      }
      const d = Math.abs(vip.x - this.x) + Math.abs(vip.y - this.y);
      if (d <= 4) {
        this.action = vip.geniusRole === 'Blacksmith' ? 'Standing guard at the forge' : `Guarding ✦ ${vip.name}`;
        this._didStationaryWork = true;
        this.moveCooldown = 6;
        return true;
      }
      if (this.moveToward(world, vip.x, vip.y)) {
        this.action = `Escorting ✦ ${vip.name}`;
        return true;
      }
      this._guardingVipId = 0;
      this._guardShiftUntil = 0;
      return false;
    },

    stepCultivatorDuty(world, npcs, log = null, opts = null) {
      if (this.geniusRole !== 'Cultivator' || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      const allowLedgerFallback = !opts || opts.allowLedgerFallback !== false;
      const T = Sim.CONFIG.TILES;
      const emitLog = typeof log === 'function' ? log : (world.log || null);

      // Must establish or claim an Estate first so agricultural annexes belong to a House!
      if (this.homeRoomId <= 0) {
        if (this.tryClaimEmptyHome(world, npcs, emitLog)) return true;
        return this.handleBuildingAndGathering(world, npcs, emitLog);
      }
      if ((this.cultivatorHarvests || 0) >= 2 && this.tryCraftEurekaLedgerDesk(world, npcs, emitLog)) {
        return true;
      }
      const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const est = myEstId > 0 && world.getEstateById ? world.getEstateById(myEstId) : null;
      if (!est) return false;

      // Scan Estate's crop plots, paddocks & larder availability
      let ripeCrop = null;
      let tendCrop = null;
      let cropCount = 0;
      let hasLarder = false;
      let seedLedgerPos = null;

      for (let ri = 0; ri < est.roomIds.length; ri++) {
        const rm = world.getRoomById(est.roomIds[ri]);
        if (!rm) continue;
        for (let y = rm.minY; y <= rm.maxY; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (!t.isIndoors || t.roomId !== rm.id) continue;
            if (t.type === T.STONE_GRANARY || t.type === T.WOOD_CRATE) hasLarder = true;
            if (t.type === T.SEED_LEDGER && !t.onFire) seedLedgerPos = { x, y };
          }
        }
      }

      const scanMinX = Math.max(1, est.minX - 6);
      const scanMaxX = Math.min(world.w - 2, est.maxX + 6);
      const scanMinY = Math.max(1, est.minY - 6);
      const scanMaxY = Math.min(world.h - 2, est.maxY + 6);
      for (let y = scanMinY; y <= scanMaxY; y++) {
        for (let x = scanMinX; x <= scanMaxX; x++) {
          const t = world.grid[y][x];
          if (t.type !== T.CROP_PLOT || t.cropEstateId !== myEstId) continue;
          cropCount++;
          if ((t.cropStage || 0) >= 1.0 && !ripeCrop) {
            ripeCrop = { x, y };
          } else if ((t.cropStage || 0) < 0.90 && (!tendCrop || (t.untendedTicks || 0) > 40)) {
            tendCrop = { x, y };
          }
        }
      }

      let myPaddock = null;
      if (world.paddocks) {
        for (let pi = 0; pi < world.paddocks.length; pi++) {
          if (world.paddocks[pi].estateId === myEstId) {
            myPaddock = world.paddocks[pi];
            break;
          }
        }
      }

      const researchAtSeedLedger = () => {
        if (!seedLedgerPos) return false;
        const ld = Math.abs(seedLedgerPos.x - this.x) + Math.abs(seedLedgerPos.y - this.y);
        if (ld > 1) {
          if (this.onCd(Sim.CD.TASK_HYST, world.tickCount) && this._taskHystTag === 'bedchamber') {
            return false;
          }
          if (this.moveToward(world, seedLedgerPos.x, seedLedgerPos.y)) {
            this.setCd(Sim.CD.TASK_HYST, world.tickCount + 55);
            this._taskHystTag = 'seed_ledger';
            this.action = 'Heading to Seed Ledger';
            return true;
          }
          return false;
        }
        for (let y = scanMinY; y <= scanMaxY; y++) {
          for (let x = scanMinX; x <= scanMaxX; x++) {
            const pt = world.grid[y][x];
            if (pt && pt.type === T.CROP_PLOT && pt.cropEstateId === myEstId) {
              pt.untendedTicks = 0;
              pt.cropStage = Math.min(1.0, (pt.cropStage || 0) + 0.05);
            }
          }
        }
        if (myPaddock) {
          myPaddock.untendedTicks = 0;
          myPaddock.feedLevel = Math.min(1.0, (myPaddock.feedLevel || 0.5) + 0.08);
          myPaddock.frostHardenedUntil = world.tickCount + 300;
        }
        if (this.adjustPsyche) this.adjustPsyche(2, 'general');
        this.action = 'Researching yields at Seed Ledger';
        this._didStationaryWork = true;
        this.moveCooldown = 6;
        return true;
      };

      if (this.shouldStaySheltered && this.shouldStaySheltered(world)) {
        const severeShelter = world.ambientTemp < -10 || this.warmth < 55;
        if ((allowLedgerFallback || severeShelter) && researchAtSeedLedger()) return true;
        return false;
      }

      // 1. Harvest ripe crops & collect ready livestock smoked meat / cured leather
      if (ripeCrop && this.freeCarrySpace() >= 1) {
        const d = Math.abs(ripeCrop.x - this.x) + Math.abs(ripeCrop.y - this.y);
        if (d <= 1) {
          const gt = world.grid[ripeCrop.y][ripeCrop.x];
          const take = Math.min(3, this.freeCarrySpace());
          this.inventory.grain = (this.inventory.grain || 0) + take;
          gt.cropStage = 0.18;
          gt.untendedTicks = 0;
          this.cultivatorHarvests = (this.cultivatorHarvests || 0) + 1;
          this.adjustPsyche(3.5);
          this.action = 'Harvesting golden crop plot!';
          this._didStationaryWork = true;
          this.say('Golden grain harvested from our furrows!', 'eureka', false, 'Harvested cultivated grain.');
          this.moveCooldown = 4;
          return true;
        }
        if (this.moveToward(world, ripeCrop.x, ripeCrop.y)) {
          this.action = 'Harvesting cultivated grain';
          return true;
        }
      }

      if (myPaddock && ((myPaddock.meatReady || 0) > 0 || (myPaddock.leatherReady || 0) > 0) && this.freeCarrySpace() >= 1) {
        const px = myPaddock.minX + 1;
        const py = myPaddock.minY + 1;
        const d = Math.abs(px - this.x) + Math.abs(py - this.y);
        if (d <= 2) {
          let got = 0;
          while (this.freeCarrySpace() > 0 && myPaddock.meatReady > 0) {
            myPaddock.meatReady--;
            this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1;
            got++;
          }
          while (this.freeCarrySpace() > 0 && myPaddock.leatherReady > 0) {
            myPaddock.leatherReady--;
            this.inventory.curedLeather = (this.inventory.curedLeather || 0) + 1;
            got++;
          }
          if (got > 0) {
            myPaddock.untendedTicks = 0;
            this.cultivatorHarvests = (this.cultivatorHarvests || 0) + 1;
            this.adjustPsyche(4);
            this.action = 'Smoking paddock meat & curing hides!';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
        }
        if (this.moveToward(world, px, py)) {
          this.action = 'Collecting livestock yield';
          return true;
        }
      }

      // 2. Deduplicated Cultivator Harvest Hauling (private Estate larder first, fallback to friendly storage)
      if (this.tryDepositCultivatorHarvest && this.tryDepositCultivatorHarvest(world)) {
        return true;
      }

      // 3. Share surplus Cultivator food ONLY with kin, high-trust allies (>= 0.65), or Council officials (non-hoarder, non-corrupt)
      const invGrainShare = this.inventory.grain || 0;
      const invMeatShare = this.inventory.smokedMeat || 0;
      if (!this.hasTrait('hoarder') && (!this.isBornCorruptGenius || !this.isBornCorruptGenius()) &&
          (invGrainShare >= 2 || invMeatShare >= 2) && Math.random() < 0.35) {
        let favored = null;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isExiled) continue;
          if (o.hunger >= 55 || world.tickCount < (o._charityCooldownUntil || 0)) continue;
          const isHighTrust = this.getTrust(o.id) >= 0.65 || this.isCloseKin(o) || this.partnerId === o.id;
          const isCouncil = world.getCouncilTitle && Boolean(world.getCouncilTitle(o.id));
          if (!isHighTrust && !(isCouncil && this.getTrust(o.id) >= 0.15)) continue;
          const dist = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
          if (dist <= 20) {
            favored = o;
            break;
          }
        }
        if (favored) {
          const d = Math.abs(favored.x - this.x) + Math.abs(favored.y - this.y);
          if (d <= 1) {
            if ((this.inventory.smokedMeat || 0) >= 2) {
              this.inventory.smokedMeat--;
              favored.hunger = Math.min(100, favored.hunger + 48);
              favored.adjustPsyche(10);
            } else if ((this.inventory.grain || 0) >= 2) {
              this.inventory.grain--;
              favored.hunger = Math.min(100, favored.hunger + 40);
              favored.adjustPsyche(6);
            }
            favored._charityCooldownUntil = world.tickCount + (Sim.CONFIG.CHARITY_COOLDOWN_TICKS || 240);
            favored.adjustTrust(this.id, 0.32);
            this.adjustTrust(favored.id, 0.15);
            world.stats.giftsShared++;
            this.action = `Shared Cultivator harvest with ${favored.name}`;
            this._didStationaryWork = true;
            this.say(`Only my trusted kin share in House harvests, ${favored.name}.`, 'social', true);
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveToward(world, favored.x, favored.y)) {
            this.action = `Bringing harvest gift to ${favored.name}`;
            return true;
          }
        }
      }

      // 4. Build 3x3 Cultivated Crop Plot (2 wood)
      if (cropCount === 0 && world.season !== 'Winter') {
        const plotSpot = this.findEstateYardAnnexPlot(world, myEstId);
        if (plotSpot) {
          if (this.inventory.wood < 2) {
            if (this.freeCarrySpace() < 2 && this.inventory.berries > 1) this.inventory.berries = 1;
            if (this.trySalvageRuin(world, npcs, 'wood', emitLog)) return true;
            return this.seekAndHarvest(world, T.TREE, 'Cutting fence rails for crop plot', emitLog, false);
          }
          const pd = Math.abs(plotSpot.x + 1 - this.x) + Math.abs(plotSpot.y + 1 - this.y);
          if (pd <= 3) {
            world.buildCultivatorPlot('crop', myEstId, this, plotSpot.x, plotSpot.y);
            this._ensureHouseChristened(world, myEstId);
            this.inventory.wood -= 2;
            this.action = 'Sowed 3x3 Cultivated Crop Plot!';
            this._didStationaryWork = true;
            this.addJournal(world, 'Fenced a 3x3 cultivated grain plot');
            this.say('Fenced furrows sown—no more relying only on wild shrubs!', 'eureka', true);
            if (Sim.Logger) {
              Sim.Logger.record('ESTATE_EXPAND', `${this.name} fenced a 3x3 Cultivated Crop Plot for Estate #${myEstId}`, {
                subtype: 'cultivator_crop_plot',
                owner: this.name,
                ownerId: this.id,
                estateId: myEstId,
                pos: [plotSpot.x + 1, plotSpot.y + 1]
              }, world);
            }
            if (emitLog) {
              emitLog(`[EUREKA] ✦ Cultivator ${this.name} fenced a 3x3 Cultivated Crop Plot at (${plotSpot.x + 1},${plotSpot.y + 1})!`, 'build', { pos: [plotSpot.x + 1, plotSpot.y + 1], npcId: this.id });
            }
            this.moveCooldown = 5;
            return true;
          }
          if (this.moveToward(world, plotSpot.x + 1, plotSpot.y + 1)) {
            this.action = 'Sowing cultivated crop plot';
            return true;
          }
        }
      }

      // 6. Build 3x3 Livestock Paddock (3 wood) after crop plot is running
      if (cropCount > 0 && !myPaddock && this.cultivatorHarvests >= 1) {
        const padSpot = this.findEstateYardAnnexPlot(world, myEstId);
        if (padSpot) {
          if (this.inventory.wood < 3) {
            if (this.freeCarrySpace() < 3 && this.inventory.berries > 1) this.inventory.berries = 1;
            if (this.trySalvageRuin(world, npcs, 'wood', emitLog)) return true;
            return this.seekAndHarvest(world, T.TREE, 'Cutting timber for livestock paddock', emitLog, false);
          }
          const pd = Math.abs(padSpot.x + 1 - this.x) + Math.abs(padSpot.y + 1 - this.y);
          if (pd <= 3) {
            world.buildCultivatorPlot('paddock', myEstId, this, padSpot.x, padSpot.y);
            this._ensureHouseChristened(world, myEstId);
            this.inventory.wood -= 3;
            this.action = 'Built 3x3 Livestock Paddock!';
            this._didStationaryWork = true;
            this.addJournal(world, 'Built a fenced Livestock Paddock with sheep & goats');
            this.say('Sheep and goats fenced safely—smoked meat and leather for winter!', 'eureka', true);
            if (Sim.Logger) {
              Sim.Logger.record('ESTATE_EXPAND', `${this.name} built a 3x3 Livestock Paddock for Estate #${myEstId}`, {
                subtype: 'cultivator_livestock_paddock',
                owner: this.name,
                ownerId: this.id,
                estateId: myEstId,
                pos: [padSpot.x + 1, padSpot.y + 1]
              }, world);
            }
            if (emitLog) {
              emitLog(`[EUREKA] ✦ Cultivator ${this.name} fenced a Livestock Paddock with sheep & goats at (${padSpot.x + 1},${padSpot.y + 1})!`, 'build', { pos: [padSpot.x + 1, padSpot.y + 1], npcId: this.id });
            }
            this.moveCooldown = 5;
            return true;
          }
          if (this.moveToward(world, padSpot.x + 1, padSpot.y + 1)) {
            this.action = 'Building livestock paddock';
            return true;
          }
        }
      }

      // 7. Routine tending & feeding
      if (myPaddock && myPaddock.feedLevel < 0.65) {
        const px = myPaddock.minX + 1;
        const py = myPaddock.minY + 1;
        if (Math.abs(px - this.x) + Math.abs(py - this.y) <= 2) {
          myPaddock.feedLevel = 1.0;
          myPaddock.untendedTicks = 0;
          this.action = 'Feeding paddock sheep & goats';
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
        if (this.moveToward(world, px, py)) {
          this.action = 'Feeding livestock paddock';
          return true;
        }
      }
      if (tendCrop && (world.tickCount % 5 === 0 || world.grid[tendCrop.y][tendCrop.x].untendedTicks > 20)) {
        const d = Math.abs(tendCrop.x - this.x) + Math.abs(tendCrop.y - this.y);
        if (d <= 1) {
          const ct = world.grid[tendCrop.y][tendCrop.x];
          ct.cropStage = Math.min(1.0, (ct.cropStage || 0) + 0.14);
          ct.untendedTicks = 0;
          this.action = 'Tending cultivated crop furrows';
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
        if (this.moveToward(world, tendCrop.x, tendCrop.y)) {
          this.action = 'Tending cultivated crop furrows';
          return true;
        }
      }
      if (allowLedgerFallback && seedLedgerPos && researchAtSeedLedger()) return true;
      return false;
    },

    // v1.3.1 Shared Harvest Hauling Helper (eliminates duplicate npc_survival vs npc_estates hauling routines)
    tryDepositCultivatorHarvest(world) {
      if (!world || this.isOffMapOrOut(world)) return false;
      if (world.tickCount < (this._harvestHaulBackoffUntil || 0)) return false;
      if (this._errandDomain === 'eureka_ledger' && world.tickCount < this._errandUntil) return false;
      const T = Sim.CONFIG.TILES;
      const invGrain = this.inventory.grain || 0;
      const invMeat = this.inventory.smokedMeat || 0;
      const invLeather = this.inventory.curedLeather || 0;
      const totalGoods = invGrain + invMeat + invLeather;
      const continuingHaul = (this._errandDomain === 'harvest_haul' && world.tickCount < this._errandUntil && totalGoods >= 1) ||
                             (world.tickCount < (this._harvestHaulLockedUntil || 0) && totalGoods >= 1);
      if (!continuingHaul && !(invGrain >= 2 || invMeat >= 2 || invLeather >= 1 || totalGoods >= 3 || (this.isCommonfolk && (invMeat >= 1 || invGrain >= 1)))) {
        return false;
      }

      // Never interrupt an active wood/stone/rack/ledger chore unless carry space is completely full!
      if (!continuingHaul && this.freeCarrySpace() > 0) {
        const tag = this._activeIntentTag || '';
        const busyOtherChore = (this.hasActiveWorkErrand(world) && this._errandDomain !== 'harvest_haul') ||
          Boolean(this.homeProject || this.bridgeTarget || this._craftingToolGoal) ||
          (tag !== '' && tag !== 'harvest_haul' && tag !== 'field_harvest');
        if (busyOtherChore) return false;
      }

      const myEstId = (!this.isCommonfolk && this.homeRoomId > 0 && world.getEstateIdForRoom)
        ? world.getEstateIdForRoom(this.homeRoomId)
        : 0;
      let larder = null;
      if (continuingHaul && world.inBounds(this._errandTx, this._errandTy)) {
        const lt = world.grid[this._errandTy][this._errandTx];
        if (lt && lt.storage && (lt.type === T.STONE_GRANARY || lt.type === T.WOOD_CRATE) &&
            !lt.onFire && world.getStorageUsed(lt.storage) < lt.type.cap) {
          larder = { x: this._errandTx, y: this._errandTy };
        }
      }
      if (!larder && myEstId > 0) {
        larder = this._findEstateLarderSpotForDeposit(world, myEstId);
      }
      if (!larder && this.isCommonfolk) {
        // Commonfolk hunters deposit smokedMeat & curedLeather into outdoor communal stores accessible to Main Cast & Blacksmiths!
        larder = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.isIndoors || (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE)) return false;
          if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
          return world.getStorageUsed(tile.storage) < tile.type.cap;
        }, 72);
      }
      if (!larder) {
        larder = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE) return false;
          if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
          return world.getStorageUsed(tile.storage) < tile.type.cap;
        }, 72);
      }
      if (!larder) {
        this._harvestHaulLockedUntil = 0;
        this._harvestHaulBackoffUntil = world.tickCount + 90;
        this.clearWorkErrand('harvest_haul');
        return false;
      }

      const d = Math.abs(larder.x - this.x) + Math.abs(larder.y - this.y);
      if (d <= 1) {
        const tile = world.grid[larder.y][larder.x];
        const st = tile.storage;
        if (!st) return false;
        if (!st.ownerId) st.ownerId = this.id;
        if (!st.estateId && tile.roomId > 0 && world.getEstateIdForRoom) {
          st.estateId = world.getEstateIdForRoom(tile.roomId);
        } else if (!st.estateId && myEstId > 0) {
          st.estateId = myEstId;
        }
        let space = tile.type.cap - world.getStorageUsed(st);
        let stored = false;
        if (space > 0 && invLeather > 0) {
          const g = Math.min(space, invLeather);
          st.curedLeather = (st.curedLeather || 0) + g;
          this.inventory.curedLeather -= g;
          space -= g;
          stored = true;
        }
        if (space > 0 && invMeat > 1) {
          const g = Math.min(space, invMeat - 1);
          st.smokedMeat = (st.smokedMeat || 0) + g;
          this.inventory.smokedMeat -= g;
          space -= g;
          stored = true;
        }
        if (space > 0 && invGrain > 1) {
          const g = Math.min(space, invGrain - 1);
          st.grain = (st.grain || 0) + g;
          this.inventory.grain -= g;
          stored = true;
        }
        this._harvestHaulLockedUntil = 0;
        this.clearWorkErrand('harvest_haul');
        if (stored) {
          this.setCd(Sim.CD.PROVISION_RACK, world.tickCount + 45);
          this.action = 'Storing harvest in estate pantry';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        this._harvestHaulBackoffUntil = world.tickCount + 90;
        return false;
      }

      if (this.moveAdjacentTo(world, larder.x, larder.y)) {
        this._harvestHaulLockedUntil = world.tickCount + 140;
        this.commitWorkErrand(world, 'harvest_haul', 140, 'harvest_haul', larder.x, larder.y);
        this.action = 'Hauling harvest to estate pantry';
        return true;
      }
      this.blacklistTarget(world, larder.x, larder.y, 150);
      this._harvestHaulLockedUntil = 0;
      this._harvestHaulBackoffUntil = world.tickCount + 90;
      this.clearWorkErrand('harvest_haul');
      return false;
    },

    tryStudyEstateSeedLedger(world, npcs, log = null) {
      if (this.geniusRole || this.getStage() === 'Child' || this.homeRoomId <= 0 || this.isExiled || this.isImprisoned) return false;
      if (world.tickCount < (this._ledgerCooldownUntil || 0)) return false;
      if (world.getCultivatorSaturation && world.getCultivatorSaturation(npcs).livingCultivators >= 2) return false;
      const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const est = myEstId > 0 && world.getEstateById ? world.getEstateById(myEstId) : null;
      if (!est || !est.roomIds) return false;

      // Only study when no living [Cultivator] currently resides in this Estate
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (o && o.alive && !o.isOffMap && o.homeRoomId > 0 && o.geniusRole === 'Cultivator' &&
            world.getEstateIdForRoom(o.homeRoomId) === myEstId) {
          return false;
        }
      }

      const T = Sim.CONFIG.TILES;
      let ledgerPos = null;
      for (let ri = 0; ri < est.roomIds.length && !ledgerPos; ri++) {
        const rm = world.getRoomById(est.roomIds[ri]);
        if (!rm) continue;
        for (let y = rm.minY; y <= rm.maxY && !ledgerPos; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (t.isIndoors && t.roomId === rm.id && t.type === T.SEED_LEDGER && t.ledgerDiscipline === 'Cultivator') {
              ledgerPos = { x, y };
              break;
            }
          }
        }
      }
      if (!ledgerPos) return false;

      const d = Math.abs(ledgerPos.x - this.x) + Math.abs(ledgerPos.y - this.y);
      if (d <= 1) {
        this.ledgerStudyProgress = (this.ledgerStudyProgress || 0) + 1;
        this._ledgerCooldownUntil = world.tickCount + 140;
        this.action = 'Studying ancestral Seed Ledger';
        this._didStationaryWork = true;
        // Studying resets untendedTicks on estate plots so knowledge stays alive!
        for (let py = Math.max(1, est.minY - 6); py <= Math.min(world.h - 2, est.maxY + 6); py++) {
          for (let px = Math.max(1, est.minX - 6); px <= Math.min(world.w - 2, est.maxX + 6); px++) {
            const pt = world.grid[py][px];
            if (pt.type === T.CROP_PLOT && pt.cropEstateId === myEstId) pt.untendedTicks = 0;
          }
        }
        if (world.paddocks) {
          for (let pi = 0; pi < world.paddocks.length; pi++) {
            if (world.paddocks[pi].estateId === myEstId) world.paddocks[pi].untendedTicks = 0;
          }
        }
        if (this.ledgerStudyProgress >= 5 && this.awakenGenius) {
          this.awakenGenius('Cultivator', world, npcs, 'Inherited agricultural secrets from the estate Seed Ledger', log);
        } else {
          this.say('Studying these crop notes carefully...', 'eureka', false);
        }
        this.moveCooldown = 5;
        return true;
      }
      if (this.moveToward(world, ledgerPos.x, ledgerPos.y)) {
        this._activeIntentTag = 'study_seed_ledger';
        this.action = 'Studying ancestral Seed Ledger';
        return true;
      }
      return false;
    },

    stepSleuthDuty(world, npcs, log = null, opts = null) {
      if (this.isOffMapOrOut(world) || this.geniusRole !== 'Sleuth' || this.isExiled || this.isImprisoned) return false;
      if (this.homeRoomId > 0 && this.tryCraftEurekaLedgerDesk && this.tryCraftEurekaLedgerDesk(world, npcs, log)) {
        return true;
      }
      const T = Sim.CONFIG.TILES;
      const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const est = myEstId > 0 && world.getEstateById ? world.getEstateById(myEstId) : null;

      let hasCaseLedger = false;
      let caseLedgerPos = null;
      if (est && est.roomIds) {
        for (let ri = 0; ri < est.roomIds.length; ri++) {
          const rm = world.getRoomById(est.roomIds[ri]);
          if (!rm) continue;
          for (let y = rm.minY; y <= rm.maxY; y++) {
            for (let x = rm.minX; x <= rm.maxX; x++) {
              const t = world.grid[y][x];
              if (!t.isIndoors || t.roomId !== rm.id || t.onFire) continue;
              if (t.type === T.CASE_LEDGER) {
                hasCaseLedger = true;
                t.ledgerEstateId = myEstId;
                if (!caseLedgerPos) caseLedgerPos = { x, y };
              }
            }
          }
        }
      }

      if (this.stepSleuthCrimeAndProfiling) {
        return this.stepSleuthCrimeAndProfiling(world, npcs, log, hasCaseLedger, caseLedgerPos, opts);
      }
      return false;
    },

    tryStudyEstateCaseLedger(world, npcs, log = null) {
      if (this.geniusRole || this.getStage() === 'Child' || this.homeRoomId <= 0 || this.isExiled || this.isImprisoned) return false;
      if (world.tickCount < (this._ledgerCooldownUntil || 0)) return false;
      if (world.getSleuthSaturation && world.getSleuthSaturation(npcs).livingSleuths >= 1) return false;
      const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const est = myEstId > 0 && world.getEstateById ? world.getEstateById(myEstId) : null;
      if (!est || !est.roomIds) return false;

      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (o && o.alive && !o.isOffMap && o.homeRoomId > 0 && o.geniusRole === 'Sleuth' &&
            world.getEstateIdForRoom(o.homeRoomId) === myEstId) {
          return false;
        }
      }

      const T = Sim.CONFIG.TILES;
      let ledgerPos = null;
      for (let ri = 0; ri < est.roomIds.length && !ledgerPos; ri++) {
        const rm = world.getRoomById(est.roomIds[ri]);
        if (!rm) continue;
        for (let y = rm.minY; y <= rm.maxY && !ledgerPos; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (t.isIndoors && t.roomId === rm.id && t.type === T.CASE_LEDGER) {
              ledgerPos = { x, y };
              break;
            }
          }
        }
      }
      if (!ledgerPos) return false;

      const d = Math.abs(ledgerPos.x - this.x) + Math.abs(ledgerPos.y - this.y);
      if (d <= 1) {
        this.sleuthStudyProgress = (this.sleuthStudyProgress || 0) + 1;
        this._ledgerCooldownUntil = world.tickCount + 140;
        this.action = 'Studying ancestral Case Ledger';
        this._didStationaryWork = true;
        if (this.sleuthStudyProgress >= 5 && this.awakenGenius) {
          this.awakenGenius('Sleuth', world, npcs, 'Inherited investigative dossiers from the estate Case Ledger', log);
        } else {
          this.say('Reviewing old case files and behavioral patterns...', 'eureka', false);
        }
        this.moveCooldown = 5;
        return true;
      }
      if (this.moveToward(world, ledgerPos.x, ledgerPos.y)) {
        this._activeIntentTag = 'study_case_ledger';
        this.action = 'Studying ancestral Case Ledger';
        return true;
      }
      return false;
    },

    findAlchemistStation(world, tileType, npcs = null) {
      if (!world || !world.findAccessibleSpecialistProp) return null;
      return world.findAccessibleSpecialistProp(this, tileType, npcs);
    },

    needsAlchemistFormularyDesk(world, npcs) {
      if (!world || this.geniusRole !== 'Alchemist' || this.homeRoomId <= 0 || this.isExiled || this.isImprisoned) return false;
      const T = Sim.CONFIG.TILES;
      const alembic = this.findAlchemistStation(world, T.ALEMBIC, npcs);
      const shelf = this.findAlchemistStation(world, T.APOTHECARY_SHELF, npcs);
      const ledger = this.findAlchemistStation(world, T.ALCHEMY_LEDGER, npcs);
      return Boolean(alembic && shelf && !ledger);
    },

    stepAlchemistDuty(world, npcs, log = null, opts = null) {
      if (!world || this.geniusRole !== 'Alchemist' || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      if (this._actLockDomain === 'poison_deal' && world.tickCount < (this._actLockUntil || 0) && this._poisonBuyerId > 0) return false;
      const allowLedgerFallback = !opts || opts.allowLedgerFallback !== false;
      const T = Sim.CONFIG.TILES;
      const emitLog = typeof log === 'function' ? log : world.log;
      const priorityDesk = this.needsAlchemistFormularyDesk(world, npcs);
      const mealFloor = priorityDesk ? 35 : (this.getMealBreakFloor ? this.getMealBreakFloor(world, npcs, 'genius_duty') : 42);
      if (this.hunger < mealFloor) return false;
      const needsPreHaulMealBreak = () => {
        const preFloor = this.getMealBreakFloor ? this.getMealBreakFloor(world, npcs, 'genius_prehaul') : 48;
        return this.hunger < preFloor && this.hasAccessibleEdibleFood && this.hasAccessibleEdibleFood(world);
      };

      const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const est = (myEstId > 0 && world.getEstateById) ? world.getEstateById(myEstId) : null;
      if (!this._alchemyCraftPool) this._alchemyCraftPool = { stone: 0, wood: 0, ingot: 0 };

      let alembic = this.findAlchemistStation(world, T.ALEMBIC, npcs);
      let shelf = this.findAlchemistStation(world, T.APOTHECARY_SHELF, npcs);
      let ledger = this.findAlchemistStation(world, T.ALCHEMY_LEDGER, npcs);
      // v2.5.1 / v2.5.3: Clear stale relocation cooldown when an Alchemist's Alembic, Shelf or Ledger was destroyed or left behind after moving homes
      if (est && (!alembic || !shelf || !ledger) && this.onCd && this.onCd(Sim.CD.PROP_RELOCATE, world.tickCount)) {
        let missingInHome = false;
        if (est.roomIds && world.getRoomById) {
          let hasHomeAlem = false;
          let hasHomeShelf = false;
          let hasHomeLedger = false;
          for (let ri = 0; ri < est.roomIds.length; ri++) {
            const rm = world.getRoomById(est.roomIds[ri]);
            if (!rm) continue;
            for (let y = rm.minY; y <= rm.maxY; y++) {
              const row = world.grid[y];
              if (!row) continue;
              for (let x = rm.minX; x <= rm.maxX; x++) {
                const rt = row[x];
                if (!rt || rt.onFire) continue;
                if (rt.type === T.ALEMBIC) hasHomeAlem = true;
                else if (rt.type === T.APOTHECARY_SHELF) hasHomeShelf = true;
                else if (rt.type === T.ALCHEMY_LEDGER) hasHomeLedger = true;
              }
            }
          }
          missingInHome = (!alembic && !hasHomeAlem) || (!shelf && !hasHomeShelf) || (!ledger && !hasHomeLedger);
        } else {
          missingInHome = true;
        }
        if (missingInHome && this.setCd) {
          this.setCd(Sim.CD.PROP_RELOCATE, 0);
        }
      }

      const stampAlchemyOwner = (tile, tp) => {
        tile.alchemyOwnerId = this.id;
        tile.alchemyOwnerName = this.name;
        tile.alchemyEstateId = myEstId;
        if (tp === T.ALCHEMY_LEDGER) {
          tile.ledgerDiscipline = 'Alchemist';
          tile.ledgerAuthorId = this.id;
          tile.ledgerAuthorName = this.name;
          tile.ledgerEstateId = myEstId;
        }
        if (tp === T.APOTHECARY_SHELF && tile.apothecary) {
          tile.apothecary.ownerId = this.id;
          tile.apothecary.estateId = myEstId;
        }
      };

      const findCompactFallbackSpot = () => {
        if (!est || !est.roomIds || !world.getRoomById) return null;
        if (this.isRoomForbiddenForWorkstation(world, 0, est)) return null;
        for (let ri = 0; ri < est.roomIds.length; ri++) {
          const rm = world.getRoomById(est.roomIds[ri]);
          if (!rm || this.isRoomForbiddenForWorkstation(world, rm.id, est)) continue;
          if (this.countRoomBareFloors(world, rm.id) < 2) continue;
          for (let y = rm.minY; y <= rm.maxY; y++) {
            const row = world.grid[y];
            if (!row) continue;
            for (let x = rm.minX; x <= rm.maxX; x++) {
              const t = row[x];
              if (!t || !t.isIndoors || t.roomId !== rm.id || t.onFire) continue;
              if (t.type === T.BED || (t.type && t.type.isDoor)) continue;
              if (!this.isBareInteriorFloorTile(t)) continue;
              if (this.blocksAnyDoorway(world, x, y)) continue;
              if (this.wouldBlockRoomDoorEgress(world, x, y, false)) continue;
              if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(x, y)) continue;
              if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, x, y)) continue;
              return { x, y };
            }
          }
        }
        return null;
      };

      const makeCarryRoomForStation = (keepMat, needStone, needWood) => {
        if (this.freeCarrySpace() >= 1) return true;
        const inv = this.inventory;
        if (!inv) return false;
        if ((inv.berries || 0) > 1) { inv.berries--; return true; }
        if ((inv.herbs || 0) > 2) { inv.herbs--; return true; }
        if ((inv.grain || 0) > 1) { inv.grain--; return true; }
        if ((inv.poultice || 0) > 1) { inv.poultice--; return true; }
        if ((inv.frostTonic || 0) > 1) { inv.frostTonic--; return true; }
        if ((inv.calmingDraught || 0) > 1) { inv.calmingDraught--; return true; }
        if ((inv.berries || 0) > 0) { inv.berries--; return true; }
        if ((inv.herbs || 0) > 0) { inv.herbs--; return true; }
        if (keepMat !== 'stone' && (inv.stone || 0) > needStone) { inv.stone--; return true; }
        if (keepMat !== 'wood' && (inv.wood || 0) > needWood) { inv.wood--; return true; }
        return this.freeCarrySpace() >= 1;
      };

      const tryBuildIndoorAlchemyProp = (tp, needStone, needWood, label, subtype) => {
        if (!est) return false;
        if (this.tryRelocateOrphanedProp(world, [tp], null, needStone, needWood, emitLog)) return true;
        let spot = this.findEstateLedgerFloorSpot(world, est, 'Alchemist');
        if (!spot) {
          if (this.tryAnnexWorkshopForMissingStation(world, npcs, emitLog)) return true;
          spot = findCompactFallbackSpot();
        }
        if (!spot) return false;
        if ((this.inventory.stone || 0) < needStone) {
          if (needsPreHaulMealBreak()) return false;
          if (tp === T.ALCHEMY_LEDGER) {
            if (this.commitWorkErrand) this.commitWorkErrand(world, 'eureka_ledger', 90);
            if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'install_formulary_desk', 80, `Installing ${label}`);
          }
          makeCarryRoomForStation('stone', needStone, needWood);
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', needStone - (this.inventory.stone || 0), 80)) return true;
          if (this.trySalvageRuin && this.trySalvageRuin(world, npcs, 'stone', emitLog)) return true;
          return this.seekAndHarvest(world, T.STONE_NODE, `Quarrying stone for ${label}`, emitLog, false, 72);
        }
        if ((this.inventory.wood || 0) < needWood) {
          if (needsPreHaulMealBreak()) return false;
          if (tp === T.ALCHEMY_LEDGER) {
            if (this.commitWorkErrand) this.commitWorkErrand(world, 'eureka_ledger', 90);
            if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'install_formulary_desk', 80, `Installing ${label}`);
          }
          makeCarryRoomForStation('wood', needStone, needWood);
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', needWood - (this.inventory.wood || 0), 80)) return true;
          if (this.trySalvageRuin && this.trySalvageRuin(world, npcs, 'wood', emitLog)) return true;
          return this.seekAndHarvest(world, T.TREE, `Cutting timber for ${label}`, emitLog, false, 72);
        }
        const d = Math.abs(spot.x - this.x) + Math.abs(spot.y - this.y);
        if (d <= 1) {
          if (!this.canPlaceLedgerDeskAt(world, spot.x, spot.y, true)) return false;
          world.setTile(spot.x, spot.y, tp, null, this);
          stampAlchemyOwner(world.grid[spot.y][spot.x], tp);
          this.inventory.stone = Math.max(0, (this.inventory.stone || 0) - needStone);
          this.inventory.wood = Math.max(0, (this.inventory.wood || 0) - needWood);
          if (tp === T.ALCHEMY_LEDGER) {
            if (this.clearWorkErrand) this.clearWorkErrand('eureka_ledger');
            if (this.clearTaskCommit) this.clearTaskCommit('install_formulary_desk');
          }
          const allBuilt = Boolean(
            (tp === T.ALEMBIC || alembic) &&
            (tp === T.APOTHECARY_SHELF || shelf) &&
            (tp === T.ALCHEMY_LEDGER || ledger)
          );
          if (allBuilt) this.setCd(Sim.CD.PROP_RELOCATE, world.tickCount + 2400);
          else this.setCd(Sim.CD.PROP_RELOCATE, 0);
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          this.action = `Built ${label}!`;
          this.addJournal(world, `Built ${label} inside my homestead`);
          if (Sim.Logger) {
            Sim.Logger.record('ESTATE_EXPAND', `${this.name} built ${label} inside Estate #${myEstId}`, {
              subtype,
              owner: this.name,
              ownerId: this.id,
              estateId: myEstId,
              pos: [spot.x, spot.y]
            }, world);
          }
          if (emitLog) {
            emitLog(`[EUREKA] \u2726 Alchemist ${this.name} installed a ${label} inside ${world.getEstateDisplayName ? world.getEstateDisplayName(myEstId, npcs) : (est.houseName || `Estate #${myEstId}`)}!`, 'build', { pos: [spot.x, spot.y], npcId: this.id });
          }
          return true;
        }
        if (this.moveAdjacentTo(world, spot.x, spot.y) || this.moveToward(world, spot.x, spot.y)) {
          if (tp === T.ALCHEMY_LEDGER) {
            if (this.commitWorkErrand) this.commitWorkErrand(world, 'eureka_ledger', 90);
            if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'install_formulary_desk', 80, `Installing ${label}`);
          }
          this.action = `Installing ${label}`;
          return true;
        }
        return false;
      };

      // 1. Build missing apothecary stations (single-instance deduplicated!)
      if (!alembic && est) {
        const useIngot = (this.inventory.ingot || 0) >= 1;
        if (useIngot) {
          let spot = this.findEstateLedgerFloorSpot(world, est, 'Alchemist');
          if (!spot) {
            if (this.tryAnnexWorkshopForMissingStation(world, npcs, emitLog)) return true;
            spot = findCompactFallbackSpot();
          }
          if (spot && (this.inventory.stone || 0) >= 2) {
            const d = Math.abs(spot.x - this.x) + Math.abs(spot.y - this.y);
            if (d <= 1) {
              if (this.canPlaceLedgerDeskAt(world, spot.x, spot.y, true)) {
                world.setTile(spot.x, spot.y, T.ALEMBIC, null, this);
                stampAlchemyOwner(world.grid[spot.y][spot.x], T.ALEMBIC);
                this.inventory.stone -= 2;
                this.inventory.ingot -= 1;
                if (shelf && ledger) this.setCd(Sim.CD.PROP_RELOCATE, world.tickCount + 2400);
                else this.setCd(Sim.CD.PROP_RELOCATE, 0);
                this._didStationaryWork = true;
                this.moveCooldown = 4;
                this.action = 'Built Distilling Alembic!';
                if (Sim.Logger) {
                  Sim.Logger.record('ESTATE_EXPAND', `${this.name} built Distilling Alembic inside Estate #${myEstId}`, {
                    subtype: 'alembic_crafted', owner: this.name, ownerId: this.id, estateId: myEstId, pos: [spot.x, spot.y]
                  }, world);
                }
                if (emitLog) emitLog(`[EUREKA] \u2726 Alchemist ${this.name} installed a copper Distilling Alembic inside ${world.getEstateDisplayName ? world.getEstateDisplayName(myEstId, npcs) : (est.houseName || `Estate #${myEstId}`)}!`, 'build', { pos: [spot.x, spot.y], npcId: this.id });
                return true;
              }
            } else if (this.moveAdjacentTo(world, spot.x, spot.y) || this.moveToward(world, spot.x, spot.y)) {
              this.action = 'Installing Distilling Alembic';
              return true;
            }
          }
        }
        if (tryBuildIndoorAlchemyProp(T.ALEMBIC, 2, 2, 'Distilling Alembic', 'alembic_crafted')) return true;
      }
      if (!shelf && est && tryBuildIndoorAlchemyProp(T.APOTHECARY_SHELF, 0, 2, 'Apothecary Shelf', 'apothecary_shelf_crafted')) return true;
      if (!ledger && est && tryBuildIndoorAlchemyProp(T.ALCHEMY_LEDGER, 1, 2, 'Alchemy Formulary Desk', 'alchemy_ledger_crafted')) return true;

      // 2. Stock finished remedies, surplus herbs & (if Corrupt Alchemist) illicit reagents onto Apothecary Shelf
      const isCorruptAlch = Boolean(this.geniusRole === 'Alchemist' && this.isBornCorruptGenius && this.isBornCorruptGenius());
      const ap = shelf && shelf.tile ? shelf.tile.apothecary : null;
      const shelfCap = T.APOTHECARY_SHELF.cap || 24;
      const shelfUsed = ap ? ((ap.herbs || 0) + (ap.poultice || 0) + (ap.frostTonic || 0) + (ap.calmingDraught || 0) + (ap.quenchFlask || 0) + (ap.nightshade || 0) + (ap.poisonVial || 0)) : 0;
      const hasRemedyToStock = (this.inventory.poultice || 0) > 0 || (this.inventory.frostTonic || 0) > 0 || (this.inventory.calmingDraught || 0) > 0 ||
        (this.inventory.herbs || 0) > 3 || (isCorruptAlch && ((this.inventory.nightshade || 0) > 1 || (this.inventory.poisonVial || 0) > 1));
      if (shelf && ap && hasRemedyToStock && shelfUsed < shelfCap) {
        const sd = Math.abs(shelf.x - this.x) + Math.abs(shelf.y - this.y);
        if (sd <= 1) {
          let free = shelfCap - shelfUsed;
          for (const key of ['poultice', 'frostTonic', 'calmingDraught']) {
            const mv = Math.min(free, this.inventory[key] || 0);
            if (mv > 0) {
              this.inventory[key] -= mv;
              ap[key] = (ap[key] || 0) + mv;
              free -= mv;
            }
          }
          if ((this.inventory.herbs || 0) > 2 && free > 0) {
            const mvH = Math.min(free, this.inventory.herbs - 2);
            this.inventory.herbs -= mvH;
            ap.herbs = (ap.herbs || 0) + mvH;
            free -= mvH;
          }
          if (isCorruptAlch && (this.inventory.nightshade || 0) > 1 && free > 0) {
            const mvN = Math.min(free, this.inventory.nightshade - 1);
            this.inventory.nightshade -= mvN;
            ap.nightshade = (ap.nightshade || 0) + mvN;
            free -= mvN;
          }
          if (isCorruptAlch && (this.inventory.poisonVial || 0) > 1 && free > 0) {
            const mvP = Math.min(free, this.inventory.poisonVial - 1);
            this.inventory.poisonVial -= mvP;
            ap.poisonVial = (ap.poisonVial || 0) + mvP;
          }
          if (!this.hasQuenchFlask && (ap.quenchFlask || 0) > 0) {
            ap.quenchFlask--;
            this.hasQuenchFlask = 1;
          }
          this.action = 'Stocking Apothecary Shelf';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.moveAdjacentTo(world, shelf.x, shelf.y) || this.moveToward(world, shelf.x, shelf.y)) {
          this.action = 'Heading to stock Apothecary Shelf';
          return true;
        }
      }

      // 2b. Clean vs Corrupt nightshade handling at Alembic
      if (!isCorruptAlch && (this.inventory.nightshade || 0) > 0 && alembic) {
        const nd = Math.abs(alembic.x - this.x) + Math.abs(alembic.y - this.y);
        if (nd <= 1) {
          this.inventory.nightshade = 0;
          this.action = 'Neutralizing wild nightshade at Alembic';
          this.say('Neutralized wild nightshade safely.', 'thought', false);
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.moveAdjacentTo(world, alembic.x, alembic.y) || this.moveToward(world, alembic.x, alembic.y)) {
          this.action = 'Taking wild nightshade for disposal';
          return true;
        }
      }

      // 2c. Corrupt Alchemist illicit distillation: nightshade -> poisonVial (strict discipline + corruption guard)
      if (isCorruptAlch && alembic && alembic.tile && alembic.tile.alembicStock) {
        const ab = alembic.tile.alembicStock;
        const totNs = (this.inventory.nightshade || 0) + (ap ? (ap.nightshade || 0) : 0) + (ab.nightshade || 0);
        const totVials = (this.inventory.poisonVial || 0) + (ap ? (ap.poisonVial || 0) : 0);
        if (totNs >= 1 && totVials < 2 && (!ab.distillingKind || ab.distillingKind === 'poisonVial')) {
          if ((ab.nightshade || 0) === 0 && (this.inventory.nightshade || 0) === 0 && ap && (ap.nightshade || 0) > 0 && shelf) {
            const sd = Math.abs(shelf.x - this.x) + Math.abs(shelf.y - this.y);
            if (sd <= 1) {
              ap.nightshade--;
              this.inventory.nightshade = (this.inventory.nightshade || 0) + 1;
              this.action = 'Drawing nightshade from shelf';
              this._didStationaryWork = true;
              this.moveCooldown = 2;
              return true;
            }
            if (this.moveAdjacentTo(world, shelf.x, shelf.y) || this.moveToward(world, shelf.x, shelf.y)) {
              this.action = 'Fetching nightshade from shelf';
              return true;
            }
          }
          const ad = Math.abs(alembic.x - this.x) + Math.abs(alembic.y - this.y);
          if (ad > 1) {
            if (this.moveAdjacentTo(world, alembic.x, alembic.y) || this.moveToward(world, alembic.x, alembic.y)) {
              this.action = 'Heading to Alembic after dark';
              return true;
            }
          } else {
            if ((ab.nightshade || 0) === 0 && (this.inventory.nightshade || 0) > 0) {
              this.inventory.nightshade--;
              ab.nightshade = 1;
            }
            ab.distillingKind = 'poisonVial';
            ab.progress = (ab.progress || 0) + 1;
            this.action = 'Distilling dark nightshade extract';
            this._didStationaryWork = true;
            this.moveCooldown = 2;
            if (ab.progress >= 10) {
              ab.nightshade = Math.max(0, (ab.nightshade || 0) - 1);
              ab.progress = 0;
              ab.distillingKind = '';
              if (this.freeCarrySpace() > 0 || !ap) {
                this.inventory.poisonVial = (this.inventory.poisonVial || 0) + 1;
                this.poisonVialBrewedById = this.id;
              } else {
                ap.poisonVial = (ap.poisonVial || 0) + 1;
              }
              this.toxinsBrewed = (this.toxinsBrewed || 0) + 1;
              if (world.stats) world.stats.toxinsBrewed = (world.stats.toxinsBrewed || 0) + 1;
              this.nightshadeResidueTimer = Math.max(this.nightshadeResidueTimer || 0, 420);
              if (ledger && ledger.tile && ledger.tile.alchemyStats) {
                const ls = ledger.tile.alchemyStats;
                ls.toxinsBrewed = (ls.toxinsBrewed || 0) + 1;
                ls.unaccountedNightshade = (ls.unaccountedNightshade || 0) + 1;
                ls.missingTinctures = (ls.missingTinctures || 0) + 1;
                ls.auditSuspectId = this.id;
              }
              if (Sim.Logger) {
                Sim.Logger.record('CRIME', `Corrupt ✦ Alchemist ${this.name} secretly distilled a nightshade poison vial`, {
                  subtype: 'illicit_poison_distilled',
                  alchemist: this.name,
                  alchemistId: this.id,
                  pos: [alembic.x, alembic.y]
                }, world);
              }
              this.say('Bitter, colorless, and untraceable...', 'thought', false);
            }
            return true;
          }
        }
      }

      // 3. Adaptive Civic Distillation at Alembic
      if (alembic && alembic.tile && alembic.tile.alembicStock) {
        const ab = alembic.tile.alembicStock;
        const cnt = (k) => (ap ? (ap[k] || 0) : 0) + (this.inventory[k] || 0);
        let anyInjured = false;
        let anyFraying = false;
        if (npcs) {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || !o.alive || o.isOffMap) continue;
            if (o.hp <= (o.maxHp || 100) * 0.75) anyInjured = true;
            if ((o.psyche !== undefined ? o.psyche : 80) <= 42) anyFraying = true;
          }
        }
        const flaskCap = (Sim.CONFIG && Sim.CONFIG.QUENCH_FLASK_RESERVE_CAP) ? Sim.CONFIG.QUENCH_FLASK_RESERVE_CAP : 6;
        const storedFlasks = world.getStoredQuenchFlaskCount ? world.getStoredQuenchFlaskCount() : 0;
        const remediesHealthy = !anyInjured && !anyFraying && cnt('poultice') >= 2 && cnt('frostTonic') >= 2 && cnt('calmingDraught') >= 2;
        const urgentFireFlask = Boolean(world.activeBlazes && world.activeBlazes.length > 0 && storedFlasks < 2 && !this.hasQuenchFlask);
        let targetKind = ab.distillingKind || '';
        if (!targetKind) {
          if (urgentFireFlask) targetKind = 'quenchFlask';
          else if (anyInjured || cnt('poultice') < 3) targetKind = 'poultice';
          else if ((world.season === 'Autumn' || world.season === 'Winter' || world.ambientTemp < 4) && cnt('frostTonic') < 4) targetKind = 'frostTonic';
          else if (anyFraying || cnt('calmingDraught') < 3) targetKind = 'calmingDraught';
          else if (remediesHealthy && storedFlasks < flaskCap) targetKind = 'quenchFlask';
          else {
            const pC = cnt('poultice'), fC = cnt('frostTonic'), cC = cnt('calmingDraught');
            if (pC <= fC && pC <= cC && pC < 4) targetKind = 'poultice';
            else if (fC <= cC && fC < 4) targetKind = 'frostTonic';
            else if (cC < 4) targetKind = 'calmingDraught';
          }
        }
        if (targetKind) {
          const invHerbs = this.inventory.herbs || 0;
          const shelfHerbs = ap ? (ap.herbs || 0) : 0;
          const availHerbs = (ab.herbs || 0) + invHerbs + shelfHerbs;
          const availBase = (ab.berries || 0) + (ab.grain || 0) + (this.inventory.berries || 0) + (this.inventory.grain || 0);
          const readyToBrew = targetKind === 'quenchFlask'
            ? availHerbs >= 1
            : ((availHerbs >= 1 && availBase >= 1) || availHerbs >= 2);
          if (!readyToBrew) {
            if (world.season !== 'Winter' && !needsPreHaulMealBreak()) {
              const inHerbTrek = this._actLockDomain === 'herb_trek' && world.tickCount < (this._actLockUntil || 0);
              const herbSearchRad = this.getStage() === 'Elder' ? 44 : 44;
              if ((inHerbTrek || !this.canStartOutdoorResourceTrek || this.canStartOutdoorResourceTrek(world)) &&
                  this.seekAndHarvest(world, T.HERB_PATCH, 'Foraging medicinal herbs', emitLog, false, herbSearchRad)) {
                this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 50);
                this.setActivityLock('herb_trek', world.tickCount + 65, this._targetX, this._targetY, 'herb_trek');
                return true;
              }
            }
          } else {
            // Pull herbs off shelf if pockets & alembic are empty
            if ((ab.herbs || 0) === 0 && invHerbs === 0 && shelfHerbs > 0 && shelf) {
              const sd = Math.abs(shelf.x - this.x) + Math.abs(shelf.y - this.y);
              if (sd <= 1) {
                const takeH = Math.min(2, shelfHerbs, Math.max(1, this.freeCarrySpace()));
                ap.herbs -= takeH;
                this.inventory.herbs = (this.inventory.herbs || 0) + takeH;
                this.action = 'Drawing herbs from Apothecary Shelf';
                this._didStationaryWork = true;
                this.moveCooldown = 2;
                return true;
              }
              if (this.moveAdjacentTo(world, shelf.x, shelf.y) || this.moveToward(world, shelf.x, shelf.y)) {
                this.action = 'Heading to Apothecary Shelf for herbs';
                return true;
              }
            }
            const ad = Math.abs(alembic.x - this.x) + Math.abs(alembic.y - this.y);
            if (ad > 1) {
              if (this.moveAdjacentTo(world, alembic.x, alembic.y) || this.moveToward(world, alembic.x, alembic.y)) {
                this.action = 'Heading to Distilling Alembic';
                return true;
              }
            } else {
              // Stage ingredients into alembicStock
              while ((ab.herbs || 0) < 2 && (this.inventory.herbs || 0) > 0) {
                this.inventory.herbs--;
                ab.herbs = (ab.herbs || 0) + 1;
              }
              if ((ab.berries || 0) === 0 && (ab.grain || 0) === 0) {
                if ((this.inventory.grain || 0) > 0) { this.inventory.grain--; ab.grain = 1; }
                else if ((this.inventory.berries || 0) > 0) { this.inventory.berries--; ab.berries = 1; }
              }
              ab.distillingKind = targetKind;
              ab.progress = (ab.progress || 0) + 1;
              this._didStationaryWork = true;
              const alchWsMult = this.getHomeWorkshopMult ? this.getHomeWorkshopMult(world, alembic.x, alembic.y) : 1.0;
              this.moveCooldown = Math.max(1, Math.round(2 / alchWsMult));
              const niceNames = { poultice: 'Healing Poultice', frostTonic: 'Frostward Tonic', calmingDraught: 'Calming Draught', quenchFlask: 'Quench Flask' };
              this.action = `Distilling ${niceNames[targetKind] || targetKind}`;
              if (ab.progress >= 12) {
                if (targetKind === 'quenchFlask') {
                  ab.herbs = Math.max(0, (ab.herbs || 0) - 1);
                } else if (ab.herbs >= 1 && (ab.berries >= 1 || ab.grain >= 1)) {
                  ab.herbs--;
                  if (ab.grain >= 1) ab.grain--;
                  else ab.berries--;
                } else {
                  ab.herbs = Math.max(0, ab.herbs - 2);
                }
                ab.progress = 0;
                ab.distillingKind = '';
                let doseGain = 2;
                if (targetKind !== 'quenchFlask' && alchWsMult > 1.0) {
                  this._wsDoseBonus = (this._wsDoseBonus || 0) + (alchWsMult - 1.0) * doseGain;
                  if (this._wsDoseBonus >= 1.0) {
                    this._wsDoseBonus -= 1.0;
                    doseGain += 1;
                  }
                }
                if (targetKind === 'quenchFlask') {
                  let rem = doseGain;
                  if (!this.hasQuenchFlask && rem > 0) {
                    this.hasQuenchFlask = 1;
                    rem--;
                  }
                  const curShelfUsedQ = ap ? ((ap.herbs || 0) + (ap.poultice || 0) + (ap.frostTonic || 0) + (ap.calmingDraught || 0) + (ap.quenchFlask || 0) + (ap.nightshade || 0) + (ap.poisonVial || 0)) : 999;
                  if (rem > 0 && ap && curShelfUsedQ < shelfCap) {
                    const putShelf = Math.min(rem, shelfCap - curShelfUsedQ);
                    ap.quenchFlask = (ap.quenchFlask || 0) + putShelf;
                    rem -= putShelf;
                  }
                  if (rem > 0 && world.mootHall && (world.mootQuenchFlasks || 0) < flaskCap) {
                    const putMoot = Math.min(rem, flaskCap - (world.mootQuenchFlasks || 0));
                    world.mootQuenchFlasks = (world.mootQuenchFlasks || 0) + putMoot;
                  }
                } else {
                  const curShelfUsed = ap ? ((ap.herbs || 0) + (ap.poultice || 0) + (ap.frostTonic || 0) + (ap.calmingDraught || 0) + (ap.quenchFlask || 0) + (ap.nightshade || 0) + (ap.poisonVial || 0)) : 999;
                  if (ap && curShelfUsed + doseGain <= shelfCap) {
                    ap[targetKind] = (ap[targetKind] || 0) + doseGain;
                  } else {
                    this.inventory[targetKind] = (this.inventory[targetKind] || 0) + doseGain;
                  }
                  this.remediesDistilled = (this.remediesDistilled || 0) + doseGain;
                  if (world.stats) world.stats.remediesDistilled = (world.stats.remediesDistilled || 0) + doseGain;
                }
                if (world.awardCivicMarks) world.awardCivicMarks(1, 'craft', true);
                const isFirst = Boolean(world.alchemyFormulas && !world.alchemyFormulas[targetKind]);
                if (world.alchemyFormulas) world.alchemyFormulas[targetKind] = true;
                if (ledger && ledger.tile && ledger.tile.alchemyStats) {
                  const ls = ledger.tile.alchemyStats;
                  if (targetKind === 'poultice') ls.poulticesDistilled = (ls.poulticesDistilled || 0) + doseGain;
                  else if (targetKind === 'frostTonic') ls.tonicsDistilled = (ls.tonicsDistilled || 0) + doseGain;
                  else if (targetKind === 'calmingDraught') ls.draughtsDistilled = (ls.draughtsDistilled || 0) + doseGain;
                  if (ls.discoveredFormulas.indexOf(targetKind) === -1) ls.discoveredFormulas.push(targetKind);
                }
                if (isFirst && emitLog) {
                  emitLog(`[EUREKA] \u2726 Alchemist ${this.name} perfected the formula for ${niceNames[targetKind]}!`, 'life', { pos: [alembic.x, alembic.y], npcId: this.id });
                }
                this.say(`Distilled ${doseGain} ${niceNames[targetKind]}!`, 'eureka', isFirst);
              }
              return true;
            }
          }
        }
      }

      // 4. Surplus wild herb foraging
      const totHerbs = (this.inventory.herbs || 0) + (ap ? (ap.herbs || 0) : 0);
      if (world.season !== 'Winter' && totHerbs < 6 && this.freeCarrySpace() > 0 && !needsPreHaulMealBreak()) {
        const inHerbTrek = this._actLockDomain === 'herb_trek' && world.tickCount < (this._actLockUntil || 0);
        if ((inHerbTrek || !this.canStartOutdoorResourceTrek || this.canStartOutdoorResourceTrek(world)) &&
            this.seekAndHarvest(world, T.HERB_PATCH, 'Foraging medicinal herbs', emitLog, false, 44)) {
          this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 50);
          this.setActivityLock('herb_trek', world.tickCount + 65, this._targetX, this._targetY, 'herb_trek');
          return true;
        }
      }

      // 5. Fallback: study at Alchemy Formulary Desk & mentor nearby youths
      if (allowLedgerFallback && ledger) {
        const ld = Math.abs(ledger.x - this.x) + Math.abs(ledger.y - this.y);
        if (ld <= 1) {
          this.action = 'Inscribing notes at Alchemy Desk';
          this._didStationaryWork = true;
          this.moveCooldown = 6;
          if (npcs) {
            for (let yi = 0; yi < npcs.length; yi++) {
              const kid = npcs[yi];
              if (!kid || kid === this || !kid.alive || kid.isOffMap || kid.getStage() !== 'Child') continue;
              if (Math.abs(kid.x - this.x) + Math.abs(kid.y - this.y) <= 4) {
                kid.alchemistLessons = (kid.alchemistLessons || 0) + 0.35;
              }
            }
          }
          return true;
        }
        if (this.moveToward(world, ledger.x, ledger.y)) {
          this.action = 'Heading to Alchemy Formulary Desk';
          return true;
        }
      }
      return false;
    },

    // v1.9.0a (?v=191): Civic Commoners' Boarding Hall planner & cooperative builder (up to 3 multi-floor halls, 16 bunks each)
    planBoardingHallSite(world, npcs) {
      if (!world || !world.grid) return null;
      const T = Sim.CONFIG.TILES;
      let sumX = 0, sumY = 0, count = 0;
      for (let i = 0; i < (npcs ? npcs.length : 0); i++) {
        const o = npcs[i];
        if (!o || !o.alive || o.isOffMap) continue;
        sumX += o.x; sumY += o.y; count++;
      }
      const hubX = count > 0 ? Math.round(sumX / count) : this.x;
      const hubY = count > 0 ? Math.round(sumY / count) : this.y;
      const hasGaol = Boolean(world.gaol || world.gaolProject);
      const hasTavern = Boolean(world.tavern || world.tavernProject);
      const hasCem = Boolean(world.cemetery || world.cemeteryProject);
      const hasHalls = Boolean(world.boardingHalls && world.boardingHalls.length > 0);
      const sizes = [[7, 5], [8, 6], [6, 5]];
      const hasZones = Boolean(world._zonedTileCount > 0 && world.zoneGrid && world.scoreFootprintForZone);
      const bhTiers = hasZones ? ['estates_or_unzoned', 'fallback'] : ['none'];
      for (let ti = 0; ti < bhTiers.length; ti++) {
        const bhTier = bhTiers[ti];
        for (let si = 0; si < sizes.length; si++) {
          const bw = sizes[si][0];
          const bh = sizes[si][1];
          const minX = hasZones ? 2 : Math.max(2, hubX - 30);
          const maxX = hasZones ? (world.w - bw - 3) : Math.min(world.w - bw - 3, hubX + 30);
          const minY = hasZones ? 2 : Math.max(2, hubY - 22);
          const maxY = hasZones ? (world.h - bh - 5) : Math.min(world.h - bh - 5, hubY + 22);
          let best = null;
          let bestScore = -99999;
          for (let y0 = minY; y0 <= maxY; y0 += 2) {
            for (let x0 = minX; x0 <= maxX; x0 += 2) {
              let zBhBonus = 0;
              if (bhTier === 'estates_or_unzoned') {
                const zb = world.scoreFootprintForZone(x0, y0, bw, bh + 3, 'boarding_hall');
                if (zb.restricted) continue;
                zBhBonus = zb.bonus;
              }
              let valid = true;
            let clearPen = 0;
            for (let y = y0 - 1; y <= y0 + bh && valid; y++) {
              for (let x = x0 - 1; x <= x0 + bw; x++) {
                const t = world.grid[y][x];
                const tp = t.type;
                const onMargin = (x === x0 - 1 || x === x0 + bw || y === y0 - 1 || y === y0 + bh);
                if (t.isIndoors || t.onFire || tp === T.WATER || tp === T.CLIFF ||
                    (world.roomGrid && world.roomGrid[y * world.w + x] > 0) ||
                    (world.structureEstateGrid && world.structureEstateGrid[y * world.w + x] > 0) ||
                    (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(x, y)) ||
                    Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp) ||
                    tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
                    tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H ||
                    tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
                    (hasGaol && world.isTileInGaolZone && world.isTileInGaolZone(x, y, 2)) ||
                    (hasTavern && world.isTileInTavernZone && world.isTileInTavernZone(x, y, 2)) ||
                    (world.isTileInMootHallZone && world.isTileInMootHallZone(x, y, 2, true)) ||
                    (hasHalls && world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(x, y, 3, 3)) ||
                    (hasCem && world.isTileInCemeteryZone && world.isTileInCemeteryZone(x, y, true))) {
                  valid = false; break;
                }
                if (!onMargin) {
                  if (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(t)) { valid = false; break; }
                  if (world.isHardNaturalObstacle && world.isHardNaturalObstacle(tp)) { valid = false; break; }
                  const idx = y * world.w + x;
                  if (world.lotEstateGrid && world.lotEstateGrid[idx] > 0) { valid = false; break; }
                  if (tp === T.TREE || tp === T.BERRY_BUSH) clearPen += 3;
                }
              }
            }
            if (!valid) continue;
            const doorX = x0 + (bw >> 1);
            const doorY = y0 + bh - 1;
            const stoopY = doorY + 1;
            if (!this.isValidExteriorDoorStoop(world, doorX, stoopY)) continue;
            // Require clear 3-tile entrance apron corridor in front of south door (doorX-1..doorX+1, doorY+1..doorY+3)
            for (let ay = doorY + 1; ay <= doorY + 3 && valid; ay++) {
              for (let ax = doorX - 1; ax <= doorX + 1; ax++) {
                if (!world.inBounds(ax, ay)) { valid = false; break; }
                const at = world.grid[ay][ax];
                const atp = at.type;
                if (at.isIndoors || at.onFire || atp === T.WATER || atp === T.CLIFF ||
                    (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(at)) ||
                    (world.roomGrid && world.roomGrid[ay * world.w + ax] > 0) ||
                    (world.structureEstateGrid && world.structureEstateGrid[ay * world.w + ax] > 0) ||
                    Sim.isWallTile(atp) || Sim.isAnyDoorTile(atp) ||
                    (world.isHardNaturalObstacle && world.isHardNaturalObstacle(atp)) ||
                    (world.lotEstateGrid && world.lotEstateGrid[ay * world.w + ax] > 0) ||
                    (hasGaol && world.isTileInGaolZone && world.isTileInGaolZone(ax, ay, 1)) ||
                    (hasTavern && world.isTileInTavernZone && world.isTileInTavernZone(ax, ay, 1)) ||
                    (world.isTileInMootHallZone && world.isTileInMootHallZone(ax, ay, 2, true)) ||
                    (hasCem && world.isTileInCemeteryZone && world.isTileInCemeteryZone(ax, ay, true))) {
                  valid = false; break;
                }
              }
            }
            if (!valid) continue;
            if (world.overlapsAnyPlannedProject &&
                world.overlapsAnyPlannedProject(x0, y0, bw, bh + 3, 1, null, npcs)) {
              continue;
            }
            const distHub = Math.abs(doorX - hubX) + Math.abs(doorY - hubY);
            const sc = (bw * bh) - clearPen - distHub * 0.8 + zBhBonus;
            if (sc > bestScore) {
              bestScore = sc;
              best = {
                x0, y0, w: bw, h: bh,
                doorX, doorY, stoopX: doorX, stoopY,
                hearthX: x0 + 1, hearthY: y0 + 1,
                crateX: x0 + bw - 2, crateY: y0 + 1,
                stairsX: x0 + bw - 2, stairsY: y0 + bh - 2,
                ticksSpent: 0
              };
            }
          }
        }
        if (best) return best;
        }
      }
      return null;
    },

    tryBuildOrJoinBoardingHall(world, npcs, log = null) {
      if (!world || !npcs || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
      if (world.tickCount < (this._bhUnreachUntil || 0)) return false;
      const T = Sim.CONFIG.TILES;
      const halls = world.boardingHalls || [];
      const capPerHall = (Sim.CONFIG && Sim.CONFIG.BOARDING_HALL_CAPACITY) || 16;
      const maxHalls = (Sim.CONFIG && Sim.CONFIG.BOARDING_HALL_MAX) || 3;
      if (this.isCommonfolk && halls.length > 0) {
        let commonCount = 0;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (o && o.alive && !o.isOffMap && o.isCommonfolk) commonCount++;
        }
        const needMore = halls.length < maxHalls && commonCount > halls.length * capPerHall;
        const sleepWindow = world.hour >= 21.5 || world.hour < 5.5;
        if ((!needMore && !world.boardingHallProject) || (sleepWindow && this.homeRoomId > 0)) {
          const assigned = world.getAssignedBoardingHall ? world.getAssignedBoardingHall(this, npcs) : halls[0];
          if (assigned) {
            this.homeRoomId = assigned.roomId;
            this.lodgingEstateId = assigned.estateId;
            this.houseX = assigned.stairsX;
            this.houseY = assigned.stairsY;
            return false;
          }
        }
      }
      if (halls.length >= maxHalls) {
        world.boardingHallProject = null;
        return false;
      }
      if (!world.boardingHallProject) {
        if (world.tickCount < (world._bhSiteScanFailUntil || 0)) return false;
        const site = this.planBoardingHallSite(world, npcs);
        if (!site) {
          world._bhSiteScanFailUntil = world.tickCount + 120;
          return false;
        }
        world.boardingHallProject = site;
        const emitLog = (typeof log === 'function') ? log : world.log;
        if (emitLog) {
          emitLog(`${this.name} staked out a ${site.w}x${site.h} Commoners' Boarding Hall near (${site.doorX},${site.doorY})!`, 'build', { pos: [site.doorX, site.doorY], npcId: this.id });
        }
      }
      const p = world.boardingHallProject;
      if (p._lastCountedTick !== world.tickCount) {
        p._lastCountedTick = world.tickCount;
        p.ticksSpent = (p.ticksSpent || 0) + 1;
      }
      if (p.ticksSpent > 4200) { world.boardingHallProject = null; return false; }
      if (world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, p.doorX, p.doorY) &&
          world.hasAnyRiverBridge && !world.hasAnyRiverBridge()) {
        this._bhUnreachUntil = world.tickCount + 45;
        return false;
      }

      // Step 1: Clear trees/bushes inside footprint
      for (let y = p.y0; y < p.y0 + p.h; y++) {
        for (let x = p.x0; x < p.x0 + p.w; x++) {
          const ctp = world.grid[y][x].type;
          if (ctp === T.TREE || ctp === T.BERRY_BUSH) {
            const d = Math.abs(x - this.x) + Math.abs(y - this.y);
            if (d <= 1) {
              if (ctp === T.TREE && this.freeCarrySpace() > 0) this.inventory.wood = (this.inventory.wood || 0) + 1;
              world.setTile(x, y, T.DIRT, null, this);
              this.action = 'Clearing Boarding Hall site';
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
            if (this.moveAdjacentTo(world, x, y)) {
              this.action = 'Heading to clear Boarding Hall site';
              return true;
            }
            this._bhUnreachUntil = world.tickCount + 45;
            return false;
          }
        }
      }

      // Step 2: Perimeter walls & front door (group by held material first, then corners, then wood walls; batch-gather hysteresis)
      let remStone = 0;
      let remWood = 0;
      let nextHeldWall = null;
      let nextStoneWall = null;
      let nextWoodWall = null;
      for (let y = p.y0; y < p.y0 + p.h; y++) {
        for (let x = p.x0; x < p.x0 + p.w; x++) {
          const onPerim = (x === p.x0 || x === p.x0 + p.w - 1 || y === p.y0 || y === p.y0 + p.h - 1);
          if (!onPerim) continue;
          const isDoor = (x === p.doorX && y === p.doorY);
          const isCorner = (x === p.x0 || x === p.x0 + p.w - 1) && (y === p.y0 || y === p.y0 + p.h - 1);
          const want = isDoor ? T.WOOD_DOOR : (isCorner ? T.STONE_WALL : T.WOOD_WALL);
          if (world.grid[y][x].type === want) continue;
          const mat = want === T.STONE_WALL ? 'stone' : 'wood';
          const cand = { x, y, want, mat, isDoor };
          if (mat === 'stone') {
            remStone++;
            if (!nextStoneWall) nextStoneWall = cand;
          } else {
            remWood++;
            if (!nextWoodWall) nextWoodWall = cand;
          }
          if (!nextHeldWall && (this.inventory[mat] || 0) >= 1) nextHeldWall = cand;
        }
      }
      const nextWall = nextHeldWall || nextStoneWall || nextWoodWall;
      if (nextWall) {
        const mat = nextWall.mat;
        const have = this.inventory[mat] || 0;
        const remMat = mat === 'stone' ? remStone : remWood;
        const continuingBatch = (this._bhGatherMat === mat && have < (this._bhGatherTarget || 2) && this.freeCarrySpace() > 0 && remMat > have);
        if (have < 1 || continuingBatch) {
          if (this._bhGatherMat !== mat) {
            this._bhGatherMat = mat;
            this._bhGatherTarget = Math.min(remMat, Math.max(2, Math.min(6, have + this.freeCarrySpace())));
          }
          const needMore = Math.max(1, (this._bhGatherTarget || 2) - have);
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, mat, needMore, 24)) return true;
          if (this.seekAndHarvest(world, mat === 'stone' ? T.STONE_NODE : T.TREE, `Gathering ${mat} for Boarding Hall`, log, false, 36)) return true;
          if (have < 1) return false;
          this._bhGatherMat = '';
          this._bhGatherTarget = 0;
        } else if (this._bhGatherMat === mat) {
          this._bhGatherMat = '';
          this._bhGatherTarget = 0;
        }
        const { x, y, want, isDoor } = nextWall;
        if (this.x === x && this.y === y) { this.stepToSafeNeighbor(world); return true; }
        const d = Math.abs(x - this.x) + Math.abs(y - this.y);
        if (d <= 1) {
          world.setTile(x, y, want, null, this);
          this.inventory[mat] = Math.max(0, (this.inventory[mat] || 0) - 1);
          if (this.clearTaskCommit) this.clearTaskCommit('boarding_hall_build');
          this.action = isDoor ? 'Hanging Boarding Hall door' : 'Raising Boarding Hall walls';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.moveAdjacentTo(world, x, y)) {
          if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'boarding_hall_build', 40);
          this.action = 'Building Boarding Hall';
          return true;
        }
        if (this.clearTaskCommit) this.clearTaskCommit('boarding_hall_build');
        this._bhUnreachUntil = world.tickCount + 45;
        return false;
      }
      this._bhGatherMat = '';
      this._bhGatherTarget = 0;

      // Step 3: Floors & interior fixtures — place T.LOFT_STAIRS LAST so the hall isn't registered before it is fully furnished!
      for (let y = p.y0 + 1; y < p.y0 + p.h - 1; y++) {
        for (let x = p.x0 + 1; x < p.x0 + p.w - 1; x++) {
          if (x === p.stairsX && y === p.stairsY) continue;
          let want = T.WOOD_FLOOR;
          if (x === p.hearthX && y === p.hearthY) want = T.HEARTH;
          else if (x === p.crateX && y === p.crateY) want = T.WOOD_CRATE;
          if (world.grid[y][x].type === want) continue;
          const d = Math.abs(x - this.x) + Math.abs(y - this.y);
          if (d <= 1) {
            world.setTile(x, y, want, null, this);
            if (want === T.HEARTH) { world.grid[y][x].fuel = 200; world.grid[y][x].temp = 240; }
            this.action = 'Furnishing Boarding Hall';
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
          if (this.moveAdjacentTo(world, x, y)) {
            this.action = 'Heading inside Boarding Hall';
            return true;
          }
          this._bhUnreachUntil = world.tickCount + 45;
          return false;
        }
      }

      // Final Step 3b: Place T.LOFT_STAIRS last
      if (world.grid[p.stairsY][p.stairsX].type !== T.LOFT_STAIRS) {
        const dSt = Math.abs(p.stairsX - this.x) + Math.abs(p.stairsY - this.y);
        if (dSt <= 1) {
          world.setTile(p.stairsX, p.stairsY, T.LOFT_STAIRS, null, this);
          this.action = 'Raising Boarding Loft Stairs!';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
        } else if (this.moveAdjacentTo(world, p.stairsX, p.stairsY)) {
          this.action = 'Heading inside Boarding Hall';
          return true;
        } else {
          this._bhUnreachUntil = world.tickCount + 45;
          return false;
        }
      }

      // Complete & enclose Boarding Hall
      world.recalculateRooms();
      world.boardingHallProject = null;
      const emitLog = (typeof log === 'function') ? log : world.log;
      if (emitLog) {
        emitLog(`BOARDING HALL COMPLETE! ${this.name} finished the Commoners' Boarding Hall at (${p.doorX},${p.doorY}) — ${capPerHall} bunks open!`, 'build', { pos: [p.doorX, p.doorY], npcId: this.id });
      }
      if (world.boardingHalls && world.boardingHalls.length > 0) {
        const bh = world.boardingHalls[world.boardingHalls.length - 1];
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (o && o.alive && o.isCommonfolk && o.homeRoomId <= 0) {
            o.homeRoomId = bh.roomId;
            o.lodgingEstateId = bh.estateId;
            o.houseX = bh.stairsX;
            o.houseY = bh.stairsY;
          }
        }
      }
      return true;
    },

    // v2.9.0: Autonomous Tier 2 Industrial Quarter builder (emerges strictly from harvested Hardwood + Granite!)
    tryBuildIndustrialWorkshop(world, npcs, log = null) {
      if (!world || !world.stats || !world.planIndustrialWorkshopSite || !world.completeIndustrialWorkshop) return false;
      const hwQuick = (world.stats.storedHardwood || 0) + ((this.inventory && this.inventory.hardwood) || 0);
      const grQuick = (world.stats.storedAshlar || 0) + ((this.inventory && this.inventory.ashlar) || 0);
      if (hwQuick < 2 || grQuick < 2) return false; // O(1) zero-cost early-game fast-exit

      const defs = Sim.CONFIG && Sim.CONFIG.INDUSTRIAL_WORKSHOPS;
      if (!defs) return false;
      const order = ['masons_yard', 'smokehouse', 'storehouse', 'foundry'];
      const availHw = world.getVillageMaterialAvailable('hardwood', this);
      const availGr = world.getVillageMaterialAvailable('ashlar', this);
      let pickKind = '';
      for (let i = 0; i < order.length; i++) {
        const k = order[i];
        const def = defs[k];
        if (!def) continue;
        if (world.countIndustrialWorkshops(k) >= (def.maxCount || 1)) continue;
        if (k === 'foundry' && (!world._bloomeries || world._bloomeries.length === 0)) continue;
        const cost = world.getIndustrialWorkshopCost(k);
        if (!cost || availHw < cost.hardwood || availGr < cost.ashlar) continue;
        pickKind = k;
        break;
      }
      if (!pickKind) return false;
      const cost = world.getIndustrialWorkshopCost(pickKind);
      const site = world.planIndustrialWorkshopSite(pickKind, npcs);
      if (!site) return false;

      const dist = Math.abs(site.cx - this.x) + Math.abs(site.cy - this.y);
      if (dist <= 2) {
        const takenHw = world.consumeVillageMaterial('hardwood', cost.hardwood, this);
        const takenGr = world.consumeVillageMaterial('ashlar', cost.ashlar, this);
        if (takenHw < cost.hardwood || takenGr < cost.ashlar) return false;
        const ws = world.completeIndustrialWorkshop(pickKind, site.x0, site.y0, this, log);
        if (!ws) return false;
        const eff = world.getIndustrialEfficiencyBonus ? world.getIndustrialEfficiencyBonus() : { buildCooldownMult: 1.0 };
        this.moveCooldown = Math.max(2, Math.round(6 * (eff.buildCooldownMult || 1.0)));
        this.action = `Built ${ws.name}`;
        if (this.say) this.say(`${ws.name} is open for business!`, 'eureka', true);
        return true;
      }
      if (this.moveToward(world, site.cx, site.cy)) {
        this.action = `Heading to build ${defs[pickKind].name}`;
        return true;
      }
      return false;
    }
  });
})();
