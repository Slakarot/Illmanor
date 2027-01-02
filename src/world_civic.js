window.Sim = window.Sim || {};
// Sim.World prototype module: Civic Zones, Footprint Checks, Town Hall, Boarding Halls, Cemetery & Corpse Queries
(() => {
  Object.assign(Sim.World.prototype, {
  isTileInTavernZone(x, y, pad = 0) {
    if (this.tavern) {
      const tv = this.tavern;
      if (x >= tv.x0 - pad && x < tv.x0 + tv.w + pad && y >= tv.y0 - pad && y < tv.y0 + tv.h + pad) {
        return true;
      }
    }
    if (this.tavernProject) {
      const tp = this.tavernProject;
      if (x >= tp.x0 - pad && x < tp.x0 + tp.w + pad && y >= tp.y0 - pad && y < tp.y0 + tp.h + pad) {
        return true;
      }
    }
    return false;
  },

  isBreachedTavernTile(x, y, pad = 1) {
    if (this.tavern || !this.estateHistory || !this.inBounds(x, y)) return false;
    const T = Sim.CONFIG.TILES;
    const p = Math.max(0, pad | 0);
    const histMap = this.estateHistory;
    for (const eidStr in histMap) {
      const h = histMap[eidStr];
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
        if (!s || s.w < 6 || s.h < 5) continue;
        if (x < s.x0 - p || x > s.x0 + s.w - 1 + p || y < s.y0 - p || y > s.y0 + s.h - 1 + p) continue;
        const x1 = s.x0 + s.w - 1;
        const y1 = s.y0 + s.h - 1;
        if (!this.inBounds(s.x0, s.y0) || !this.inBounds(x1, y1)) continue;
        let perimCount = 0;
        for (let px = s.x0; px <= x1; px++) {
          const tpT = this.grid[s.y0][px].type;
          const tpB = this.grid[y1][px].type;
          if (Sim.isWallTile(tpT) || Sim.isAnyDoorTile(tpT)) perimCount++;
          if (Sim.isWallTile(tpB) || Sim.isAnyDoorTile(tpB)) perimCount++;
        }
        for (let py = s.y0 + 1; py < y1; py++) {
          const tpL = this.grid[py][s.x0].type;
          const tpR = this.grid[py][x1].type;
          if (Sim.isWallTile(tpL) || Sim.isAnyDoorTile(tpL)) perimCount++;
          if (Sim.isWallTile(tpR) || Sim.isAnyDoorTile(tpR)) perimCount++;
        }
        if (perimCount < 4) continue;
        let hasFixture = false;
        for (let iy = s.y0 + 1; iy < y1 && !hasFixture; iy++) {
          const row = this.grid[iy];
          for (let ix = s.x0 + 1; ix < x1; ix++) {
            const itp = row[ix].type;
            if (itp === T.BREWING_VAT || itp === T.BAR_COUNTER || itp === T.TAVERN_TABLE) {
              hasFixture = true;
              break;
            }
          }
        }
        if (hasFixture) return true;
      }
    }
    return false;
  },

  isTileInGaolZone(x, y, pad = 1) {
    if (!this.inBounds(x, y)) return false;
    const p = Math.max(0, pad | 0);
    if (this.gaolProject) {
      const gp = this.gaolProject;
      if (x >= gp.x0 - p && x < gp.x0 + gp.w + p && y >= gp.y0 - p && y < gp.y0 + gp.h + p) {
        return true;
      }
    }
    if (this.gaolEstateId > 0) {
      const gEst = this.getEstateById ? this.getEstateById(this.gaolEstateId) : null;
      if (gEst && x >= gEst.minX - 1 - p && x <= gEst.maxX + 1 + p &&
          y >= gEst.minY - 1 - p && y <= gEst.maxY + 1 + p) {
        return true;
      }
      if (this.structureEstateGrid && this.structureEstateGrid[y * this.w + x] === this.gaolEstateId) {
        return true;
      }
    }
    if (this.gaol && this.gaol.roomId > 0 && this.getRoomById) {
      const gRm = this.getRoomById(this.gaol.roomId);
      if (gRm && x >= gRm.minX - 1 - p && x <= gRm.maxX + 1 + p &&
          y >= gRm.minY - 1 - p && y <= gRm.maxY + 1 + p) {
        return true;
      }
    }
    // Fallback: any stray IRON_BAR_WALL / CELL_DOOR tile or historical Gaol ruin within `pad`
    const T = Sim.CONFIG.TILES;
    const minY = Math.max(0, y - p);
    const maxY = Math.min(this.h - 1, y + p);
    const minX = Math.max(0, x - p);
    const maxX = Math.min(this.w - 1, x + p);
    for (let gy = minY; gy <= maxY; gy++) {
      const rOff = gy * this.w;
      for (let gx = minX; gx <= maxX; gx++) {
        const tp = this.grid[gy][gx].type;
        if (tp === T.IRON_BAR_WALL || tp === T.CELL_DOOR) return true;
        if (this.ruinEstateGrid && this.estateHistory) {
          const rEid = this.ruinEstateGrid[rOff + gx];
          if (rEid > 0 && this.estateHistory[rEid] &&
              (this.estateHistory[rEid].tierLabel === 'Town Jail' || this.estateHistory[rEid].tierLabel === 'Civic Stone Gaol')) {
            return true;
          }
        }
      }
    }
    return false;
  },

  isTileInMootHallZone(x, y, pad = 0, includeForecourt = true) {
    const p = Math.max(0, pad | 0);
    const checkBox = (r) => {
      if (!r) return false;
      if (x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) {
        return true;
      }
      if (includeForecourt) {
        if (r.forecourt) {
          const fc = r.forecourt;
          if (x >= fc.minX - p && x <= fc.maxX + p && y >= fc.minY && y <= fc.maxY + p) {
            return true;
          }
        } else {
          const fcCx = (r.doorX !== undefined && r.doorX > 0) ? r.doorX : (r.x0 + (r.w >> 1));
          if (x >= fcCx - 2 - p && x <= fcCx + 2 + p && y >= r.y0 + r.h && y <= r.y0 + r.h + 1 + p) {
            return true;
          }
        }
      }
      return false;
    };
    if (checkBox(this.mootHall)) return true;
    if (checkBox(this.mootHallProject)) return true;
    return false;
  },

  isTileInGuildhallZone(x, y, pad = 0, includeForecourt = true) {
    const p = Math.max(0, pad | 0);
    const checkBox = (r) => {
      if (!r) return false;
      if (x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) {
        return true;
      }
      if (includeForecourt) {
        if (r.forecourt) {
          const fc = r.forecourt;
          if (x >= fc.minX - p && x <= fc.maxX + p && y >= fc.minY && y <= fc.maxY + p) {
            return true;
          }
        } else {
          const fcCx = (r.doorX !== undefined && r.doorX > 0) ? r.doorX : (r.x0 + (r.w >> 1));
          if (x >= fcCx - 2 - p && x <= fcCx + 2 + p && y >= r.y0 + r.h && y <= r.y0 + r.h + 1 + p) {
            return true;
          }
        }
      }
      return false;
    };
    if (checkBox(this.guildhall)) return true;
    if (checkBox(this.guildhallProject)) return true;
    return false;
  },

  isTileInAnyCivicZone(x, y, ignoreKind = '', gaolPad = 1, tavernPad = 1, mootPad = 1, boardingPad = 2, boardingApron = 3, includeCemetery = true) {
    if (!this.gaolProject && this.gaolEstateId <= 0 &&
        !this.tavern && !this.tavernProject &&
        !this.mootHall && !this.mootHallProject &&
        !this.guildhall && !this.guildhallProject &&
        (!this.boardingHalls || this.boardingHalls.length === 0) && !this.boardingHallProject &&
        !this.cemetery && !this.cemeteryProject) {
      return false;
    }
    if (ignoreKind !== 'gaol' && this.isTileInGaolZone(x, y, gaolPad)) return true;
    if (ignoreKind !== 'tavern' && this.isTileInTavernZone(x, y, tavernPad)) return true;
    if (ignoreKind !== 'moot' && this.isTileInMootHallZone(x, y, mootPad, true)) return true;
    if (ignoreKind !== 'guildhall' && this.isTileInGuildhallZone(x, y, mootPad, true)) return true;
    if (ignoreKind !== 'boarding' && this.isTileInBoardingHallZone(x, y, boardingPad, boardingApron)) return true;
    if (includeCemetery && ignoreKind !== 'cemetery' && this.isTileInCemeteryZone && this.isTileInCemeteryZone(x, y, true)) return true;
    return false;
  },

  isTileInActiveCivicProject(x, y, pad = 0) {
    const p = Math.max(0, pad | 0);
    const inRect = (r) => Boolean(r && x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p);
    if (inRect(this.gaolProject)) return true;
    if (inRect(this.tavernProject)) return true;
    if (this.guildhallProject) {
      const gh = this.guildhallProject;
      if (inRect(gh)) return true;
      if (gh.forecourt) {
        const fc = gh.forecourt;
        if (x >= fc.minX - p && x <= fc.maxX + p && y >= fc.minY && y <= fc.maxY + p) return true;
      }
    }
    if (this.mootHallProject) {
      const mp = this.mootHallProject;
      if (inRect(mp)) return true;
      if (mp.forecourt) {
        const fc = mp.forecourt;
        if (x >= fc.minX - p && x <= fc.maxX + p && y >= fc.minY - p && y <= fc.maxY + p) return true;
      } else {
        const fcCx = (mp.doorX !== undefined && mp.doorX > 0) ? mp.doorX : (mp.x0 + (mp.w >> 1));
        if (x >= fcCx - 2 - p && x <= fcCx + 2 + p && y >= mp.y0 + mp.h - p && y <= mp.y0 + mp.h + 1 + p) return true;
      }
    }
    if (this.boardingHallProject) {
      const bp = this.boardingHallProject;
      if (inRect(bp)) return true;
      if (bp.doorY === bp.y0 + bp.h - 1 && bp.doorX >= 0) {
        if (x >= bp.doorX - 1 - p && x <= bp.doorX + 1 + p && y >= bp.doorY + 1 - p && y <= bp.doorY + 3 + p) return true;
      }
    }
    if (inRect(this.cemeteryProject)) return true;
    return false;
  },

  hasAnyActiveConstructionSite() {
    if (this.gaolProject || this.tavernProject || this.mootHallProject ||
        this.guildhallProject || this.boardingHallProject || this.cemeteryProject) {
      return true;
    }
    if (this.constructionJobs && this.constructionJobs.length > 0) return true;
    const roster = this._npcsRef;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (o && o.alive && !o.isExiled && o.homeProject) return true;
      }
    }
    return false;
  },

  isTileInActiveConstructionSite(x, y, pad = 0) {
    const p = pad > 0 ? (pad | 0) : 0;
    let r = this.gaolProject;
    if (r && x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) return true;
    r = this.tavernProject;
    if (r && x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) return true;
    r = this.mootHallProject;
    if (r && x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) return true;
    r = this.boardingHallProject;
    if (r && x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) return true;
    r = this.cemeteryProject;
    if (r && x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) return true;
    const jobs = this.constructionJobs;
    if (jobs && jobs.length > 0) {
      for (let i = 0; i < jobs.length; i++) {
        r = jobs[i];
        if (r && x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) return true;
      }
    }
    const roster = this._npcsRef;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isExiled || !o.homeProject) continue;
        r = o.homeProject;
        if (x >= r.x0 - p && x < r.x0 + r.w + p && y >= r.y0 - p && y < r.y0 + r.h + p) return true;
      }
    }
    return false;
  },

  recordCivicSiteCooldown(kind, x0, y0, w = 1, h = 1, durationDays = 10) {
    if (!kind) return;
    if (!Array.isArray(this.civicSiteCooldowns)) this.civicSiteCooldowns = [];
    const now = this.tickCount | 0;
    const tpd = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const untilTick = now + Math.max(1, Math.round(durationDays * tpd));
    const list = this.civicSiteCooldowns;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (!e || e.untilTick <= now) {
        list.splice(i, 1);
      } else if (e.kind === kind && e.x0 === (x0 | 0) && e.y0 === (y0 | 0)) {
        e.w = w || 1;
        e.h = h || 1;
        e.untilTick = Math.max(e.untilTick, untilTick);
        return;
      }
    }
    if (list.length >= 24) list.shift();
    list.push({ kind, x0: x0 | 0, y0: y0 | 0, w: w || 1, h: h || 1, untilTick });
  },

  getCivicSiteCooldownPenalty(kind, x0, y0, w = 1, h = 1) {
    const list = this.civicSiteCooldowns;
    if (!list || list.length === 0 || !kind) return 0;
    const now = this.tickCount | 0;
    const ax1 = x0 + (w || 1) - 1;
    const ay1 = y0 + (h || 1) - 1;
    let pen = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e || e.kind !== kind || e.untilTick <= now) continue;
      if (Math.abs(x0 - e.x0) <= 2 && Math.abs(y0 - e.y0) <= 2) return Infinity;
      const bx0 = e.x0 - 2;
      const by0 = e.y0 - 2;
      const bx1 = e.x0 + (e.w || 1) - 1 + 2;
      const by1 = e.y0 + (e.h || 1) - 1 + 2;
      if (!(ax1 < bx0 || x0 > bx1 || ay1 < by0 || y0 > by1)) {
        pen += 260;
      }
    }
    return pen;
  },

  overlapsAnyPlannedProject(x0, y0, w, h, pad = 1, ignoreProj = null, npcs = null) {
    const ax0 = x0;
    const ay0 = y0;
    const ax1 = x0 + w - 1;
    const ay1 = y0 + h - 1;
    const p = Math.max(0, pad | 0);
    const hits = (bx0, by0, bx1, by1, effPad) =>
      !(ax1 + effPad < bx0 || ax0 - effPad > bx1 || ay1 + effPad < by0 || ay0 - effPad > by1);

    const mp = this.mootHallProject;
    if (mp && mp !== ignoreProj) {
      if (hits(mp.x0, mp.y0, mp.x0 + mp.w - 1, mp.y0 + mp.h - 1, p)) return true;
      if (mp.forecourt) {
        if (hits(mp.forecourt.minX, mp.forecourt.minY, mp.forecourt.maxX, mp.forecourt.maxY, Math.min(p, 1))) return true;
      } else {
        const fcCx = (mp.doorX !== undefined && mp.doorX > 0) ? mp.doorX : (mp.x0 + (mp.w >> 1));
        if (hits(fcCx - 2, mp.y0 + mp.h, fcCx + 2, mp.y0 + mp.h + 1, Math.min(p, 1))) return true;
      }
    }
    const gh = this.guildhallProject;
    if (gh && gh !== ignoreProj) {
      if (hits(gh.x0, gh.y0, gh.x0 + gh.w - 1, gh.y0 + gh.h - 1, p)) return true;
      if (gh.forecourt) {
        if (hits(gh.forecourt.minX, gh.forecourt.minY, gh.forecourt.maxX, gh.forecourt.maxY, Math.min(p, 1))) return true;
      }
    }
    const gp = this.gaolProject;
    if (gp && gp !== ignoreProj) {
      if (hits(gp.x0, gp.y0, gp.x0 + gp.w - 1, gp.y0 + gp.h - 1, p)) return true;
    }
    const tp = this.tavernProject;
    if (tp && tp !== ignoreProj) {
      if (hits(tp.x0, tp.y0, tp.x0 + tp.w - 1, tp.y0 + tp.h - 1, p)) return true;
    }
    const bp = this.boardingHallProject;
    if (bp && bp !== ignoreProj) {
      if (hits(bp.x0, bp.y0, bp.x0 + bp.w - 1, bp.y0 + bp.h - 1, p)) return true;
      if (bp.doorY === bp.y0 + bp.h - 1 && bp.doorX >= 0) {
        if (hits(bp.doorX - 1, bp.doorY + 1, bp.doorX + 1, bp.doorY + 3, Math.min(p, 1))) return true;
      }
    }
    const cp = this.cemeteryProject;
    if (cp && cp !== ignoreProj) {
      if (hits(cp.x0, cp.y0, cp.x0 + cp.w - 1, cp.y0 + cp.h - 1, p)) return true;
    }
    if (Array.isArray(this.constructionJobs)) {
      for (let ji = 0; ji < this.constructionJobs.length; ji++) {
        const j = this.constructionJobs[ji];
        if (!j || j === ignoreProj || (ignoreProj && ignoreProj.jobId > 0 && j.jobId === ignoreProj.jobId)) continue;
        if (hits(j.x0, j.y0, j.x0 + j.w - 1, j.y0 + j.h - 1, p)) return true;
      }
    }

    const roster = npcs || this._npcsRef;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isExiled || !o.homeProject || o.homeProject === ignoreProj) continue;
        const hp = o.homeProject;
        if (hits(hp.x0, hp.y0, hp.x0 + hp.w - 1, hp.y0 + hp.h - 1, p)) return true;
      }
    }
    return false;
  },

  isFootprintClear(x0, y0, w, h, opts = null) {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const alleyPad = (opts && opts.alleyPad !== undefined) ? Math.max(0, opts.alleyPad | 0) : 1;
    const extraSouth = (opts && opts.extraSouth !== undefined) ? Math.max(0, opts.extraSouth | 0) : 0;
    const ignoreKind = opts ? opts.ignoreKind : '';
    const ignoreProj = opts ? opts.ignoreProj : null;
    const ignorePropId = (opts && opts.ignorePropId) ? (opts.ignorePropId | 0) : 0;
    const allowOwnEstateId = (opts && (opts.allowOwnEstateId || opts.ignoreEstateId)) ? (opts.allowOwnEstateId || opts.ignoreEstateId) : 0;
    const allowLotYard = Boolean(opts && opts.allowLotYard);
    const allowTreesAndBushes = (opts && opts.allowTreesAndBushes !== undefined) ? Boolean(opts.allowTreesAndBushes) : true;
    const allowCobbleOnExtraSouth = (opts && opts.allowCobbleOnExtraSouth !== undefined) ? Boolean(opts.allowCobbleOnExtraSouth) : true;
    const checkCultivatorPlots = (opts && opts.checkCultivatorPlots !== undefined) ? Boolean(opts.checkCultivatorPlots) : true;
    const npcs = opts ? opts.npcs : null;

    if (x0 - alleyPad < 1 || y0 - alleyPad < 1 || x0 + w - 1 + alleyPad > W - 2 || y0 + h - 1 + extraSouth + alleyPad > H - 2) {
      return false;
    }
    if (this.overlapsAnyPlannedProject(x0, y0, w, h + extraSouth, Math.max(1, alleyPad), ignoreProj, npcs)) {
      return false;
    }
    const checkGaol = ignoreKind !== 'gaol' && Boolean(this.gaolProject || this.gaolEstateId > 0 || (this.gaol && this.gaol.roomId > 0));
    const checkTavern = ignoreKind !== 'tavern' && Boolean(this.tavern || this.tavernProject);
    const checkMoot = ignoreKind !== 'moot' && Boolean(this.mootHall || this.mootHallProject);
    const checkGuild = ignoreKind !== 'guildhall' && Boolean(this.guildhall || this.guildhallProject);
    const checkBoarding = ignoreKind !== 'boarding' && Boolean((this.boardingHalls && this.boardingHalls.length > 0) || this.boardingHallProject);
    const checkCem = ignoreKind !== 'cemetery' && Boolean((this.cemetery || this.cemeteryProject) && this.isTileInCemeteryZone);
    const yEnd = y0 + h - 1 + extraSouth + alleyPad;
    const xEnd = x0 + w - 1 + alleyPad;
    for (let y = y0 - alleyPad; y <= yEnd; y++) {
      const rOff = y * W;
      for (let x = x0 - alleyPad; x <= xEnd; x++) {
        const idx = rOff + x;
        if (this.isTileUnlocked && !this.isTileUnlocked(x, y)) return false;
        const gt = this.grid[y][x];
        if (!gt || gt.frontierLocked) return false;
        const tp = gt.type;
        if (allowOwnEstateId > 0) {
          const stEst = this.structureEstateGrid ? this.structureEstateGrid[idx] : 0;
          const rm = (gt.isIndoors && gt.roomId > 0 && this.getRoomById) ? this.getRoomById(gt.roomId) : null;
          const drm = (gt.doorRoomId > 0 && this.getRoomById) ? this.getRoomById(gt.doorRoomId) : null;
          if (stEst === allowOwnEstateId || (rm && rm.estateId === allowOwnEstateId) || (drm && drm.estateId === allowOwnEstateId)) {
            continue;
          }
        }
        const isOwnMovingProp = ignorePropId > 0 && gt.playerPropId === ignorePropId;
        if (gt.onFire || gt.isIndoors || (this.roomGrid && this.roomGrid[idx] > 0) ||
            (this.structureEstateGrid && this.structureEstateGrid[idx] > 0 && this.structureEstateGrid[idx] !== allowOwnEstateId) ||
            this.isPlayerPlacedPropTile(gt, ignorePropId) ||
            gt.industrialWorkshopId > 0 || (tp && tp.isIndustrialCore) ||
            tp === T.WATER || tp === T.CLIFF || this.isWallTile(tp) || this.isAnyDoorTile(tp) ||
            tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE || tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H ||
            tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
            (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(x, y))) {
          return false;
        }
        const inFootprint = (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h);
        const inExtraSouth = (extraSouth > 0 && x >= x0 && x < x0 + w && y >= y0 + h && y < y0 + h + extraSouth);
        const cPad = (inFootprint || inExtraSouth) ? 1 : 0;
        if (checkGaol) {
          if (this.isTileInGaolZone(x, y, cPad)) return false;
        } else if (ignoreKind !== 'gaol' && this.ruinEstateGrid && this.ruinEstateGrid[idx] > 0 && this.isTileInGaolZone(x, y, cPad)) {
          return false;
        }
        if (checkTavern && this.isTileInTavernZone(x, y, cPad)) return false;
        if (checkMoot && this.isTileInMootHallZone(x, y, cPad, true)) return false;
        if (checkGuild && this.isTileInGuildhallZone(x, y, cPad, true)) return false;
        if (checkBoarding && this.isTileInBoardingHallZone(x, y, cPad + 1, 3)) return false;
        if (checkCem && this.isTileInCemeteryZone(x, y, true)) return false;

        if (inFootprint || inExtraSouth) {
          if ((this.isHardNaturalObstacle ? this.isHardNaturalObstacle(tp) : tp === T.STONE_NODE) ||
              (inFootprint && tp === T.COBBLE_ROAD) ||
              (inExtraSouth && !allowCobbleOnExtraSouth && tp === T.COBBLE_ROAD) ||
              tp.isStorage || (!isOwnMovingProp && tp.isFloor) || tp === T.HEARTH || tp === T.CAMPFIRE ||
              tp === T.MEMORIAL || (!isOwnMovingProp && tp.isLamp) ||
              (this.isSpecialistPropTile && this.isSpecialistPropTile(tp)) ||
              (checkCultivatorPlots && this.isTileInCultivatorPlotZone && this.isTileInCultivatorPlotZone(x, y, 1))) {
            return false;
          }
          if (!allowTreesAndBushes && (tp === T.TREE || tp === T.BERRY_BUSH)) return false;
          if (!allowLotYard && this.lotEstateGrid && this.lotEstateGrid[idx] > 0 && this.lotEstateGrid[idx] !== allowOwnEstateId) {
            return false;
          }
        } else if (this.isBridgeApproachTile && this.isBridgeApproachTile(x, y)) {
          return false;
        }
      }
    }
    return true;
  },

  hasCompletedMootHall() {
    return Boolean(this.mootEstateId > 0 && this.mootHall && this.inBounds(this.mootHall.urnX, this.mootHall.urnY));
  },

  hasCompletedGuildhall() {
    return Boolean(this.guildhallEstateId > 0 && this.guildhall && this.guildhall.desks && Object.keys(this.guildhall.desks).length >= 4);
  },

  hasAnySeatedSectorManager() {
    const sm = this.sectorManagers;
    if (!sm) return false;
    return Boolean(sm.industry > 0 || sm.food > 0 || sm.security > 0 || sm.culture > 0);
  },

  buildGuildhallBlueprint(x0, y0, gw, gh) {
    const centerX = x0 + Math.floor(gw / 2);
    const doorX = centerX;
    const doorX2 = gw >= 11 ? centerX - 1 : centerX;
    const doorY = y0 + gh - 1;
    const fcMinX = Math.max(0, centerX - 2);
    const fcMaxX = Math.min(this.w - 1, centerX + 2);
    const fcMinY = Math.min(this.h - 1, y0 + gh);
    const fcMaxY = Math.min(this.h - 1, y0 + gh + 1);
    const hearthY = y0 + 1;
    const carpet = [];
    for (let cy = y0 + 3; cy <= y0 + gh - 3; cy++) {
      carpet.push([centerX, cy]);
    }
    // Single-tile interior perimeter stubs frame 4 corner nooks while keeping 1 contiguous room!
    const piers = gw >= 11
      ? [
          [x0 + 3, y0 + 1],
          [x0 + gw - 4, y0 + 1],
          [x0 + 1, y0 + 4],
          [x0 + gw - 2, y0 + 4]
        ]
      : [];
    const desks = [
      { sector: 'industry', x: x0 + 2, y: y0 + 1, chairX: x0 + 2, chairY: y0 + 2, faceDir: -1 },
      { sector: 'food', x: x0 + gw - 3, y: y0 + 1, chairX: x0 + gw - 3, chairY: y0 + 2, faceDir: -1 },
      { sector: 'culture', x: x0 + 2, y: y0 + gh - 2, chairX: x0 + 2, chairY: y0 + gh - 3, faceDir: 1 },
      { sector: 'security', x: x0 + gw - 3, y: y0 + gh - 2, chairX: x0 + gw - 3, chairY: y0 + gh - 3, faceDir: 1 }
    ];
    return {
      x0, y0, w: gw, h: gh, doorX, doorX2, doorY, doors: [[doorX, doorY]],
      stoopX: centerX, stoopY: fcMinY,
      forecourt: { minX: fcMinX, maxX: fcMaxX, minY: fcMinY, maxY: fcMaxY },
      hearthX: centerX, hearthY,
      piers,
      desks,
      carpet,
      ticksSpent: 0
    };
  },

  planCivicGuildhallSite(npcs = null) {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    let hubX = Math.floor(W / 2);
    let hubY = Math.floor(H / 2);
    if (this.mootHall && this.inBounds(this.mootHall.doorX, this.mootHall.doorY)) {
      hubX = this.mootHall.doorX;
      hubY = this.mootHall.doorY;
    } else {
      let sx = 0, sy = 0, sc = 0;
      if (this.rooms && this.rooms.length > 0) {
        for (let i = 0; i < this.rooms.length; i++) {
          const rm = this.rooms[i];
          if (!rm || this.isCustodyRoom(rm)) continue;
          sx += rm.cx; sy += rm.cy; sc++;
        }
      }
      if (sc === 0 && npcs) {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || !o.alive || o.isOffMap || o.isExiled) continue;
          sx += o.x; sy += o.y; sc++;
        }
      }
      if (sc > 0) {
        hubX = Math.round(sx / sc);
        hubY = Math.round(sy / sc);
      }
    }

    const sizes = [[11, 9], [9, 7]];
    const ub = this.unlockedBounds || { minX: 0, minY: 0, maxX: W, maxY: H };
    const ug = this.unlockedTileGrid;
    const zg = this.zoneGrid;
    const rg = this.roomGrid;
    const seg = this.structureEstateGrid;
    const hubLandComp = (this.landCompGrid && this.inBounds(hubX, hubY)) ? this.landCompGrid[hubY * W + hubX] : 0;
    const hasZones = Boolean(this._zonedTileCount > 0 && zg && this.scoreFootprintForZone);
    if (this.ensureZoneSpreadCache) this.ensureZoneSpreadCache(npcs);
    const passes = hasZones
      ? ['municipal_only', 'non_forbidden', 'fallback']
      : ['open', 'allow_lot'];
    const MAX_FP_EVALS = 250;

    for (let pi = 0; pi < passes.length; pi++) {
      const mode = passes[pi];
      const allowLot = mode !== 'open';
      for (let si = 0; si < sizes.length; si++) {
        const gw = sizes[si][0];
        const gh = sizes[si][1];
        const xMin = Math.max(2, (ub.minX | 0) + 1);
        const yMin = Math.max(2, (ub.minY | 0) + 1);
        const xMax = Math.min(W - gw - 3, (ub.maxX | 0) - gw - 1);
        const yMax = Math.min(H - gh - 4, (ub.maxY | 0) - gh - 3);
        if (xMin > xMax || yMin > yMax) continue;
        const sizeBonus = gw >= 11 ? 8 : 0;
        const halfW = gw >> 1;
        const halfH = gh >> 1;
        const fpOpts = {
          alleyPad: 1,
          extraSouth: 2,
          ignoreKind: 'guildhall',
          allowLotYard: allowLot,
          allowTreesAndBushes: true,
          allowCobbleOnExtraSouth: true,
          checkCultivatorPlots: true,
          npcs
        };

        const searchWithStep = (step) => {
          const candidates = [];
          for (let y0 = yMin; y0 <= yMax; y0 += step) {
            const rTop = y0 * W;
            const rMid = (y0 + halfH) * W;
            const rBot = (y0 + gh - 1) * W;
            const rFcMin = (y0 + gh) * W;
            const rFc = (y0 + gh + 1) * W;
            const rowTop = this.grid[y0];
            const rowMid = this.grid[y0 + halfH];
            const rowBot = this.grid[y0 + gh - 1];
            for (let x0 = xMin; x0 <= xMax; x0 += step) {
              const x1 = x0 + gw - 1;
              const centerX = x0 + halfW;
              if (ug && (!ug[rTop + x0] || !ug[rTop + x1] ||
                  !ug[rFc + x0] || !ug[rFc + x1] || !ug[rFc + centerX])) {
                continue;
              }
              if (hubLandComp > 0 && this.landCompGrid) {
                const sc = this.landCompGrid[rFcMin + centerX];
                if (sc > 0 && sc !== hubLandComp) continue;
              }
              // O(1) center/corner reject for water, indoors, rooms, or structures
              const iTL = rTop + x0, iTR = rTop + x1, iC = rMid + centerX, iBL = rBot + x0, iBR = rBot + x1;
              if ((rg && (rg[iTL] > 0 || rg[iTR] > 0 || rg[iC] > 0 || rg[iBL] > 0 || rg[iBR] > 0)) ||
                  (seg && (seg[iTL] > 0 || seg[iTR] > 0 || seg[iC] > 0 || seg[iBL] > 0 || seg[iBR] > 0))) {
                continue;
              }
              const tTL = rowTop[x0], tTR = rowTop[x1], tC = rowMid[centerX], tBL = rowBot[x0], tBR = rowBot[x1];
              if (!tTL || tTL.isIndoors || tTL.type === T.WATER ||
                  !tTR || tTR.isIndoors || tTR.type === T.WATER ||
                  !tC || tC.isIndoors || tC.type === T.WATER ||
                  !tBL || tBL.isIndoors || tBL.type === T.WATER ||
                  !tBR || tBR.isIndoors || tBR.type === T.WATER) {
                continue;
              }

              let zBonus = 0;
              if (hasZones) {
                const zTL = zg[iTL], zTR = zg[iTR], zC = zg[iC], zBL = zg[iBL], zBR = zg[iBR];
                if (mode === 'municipal_only' && zTL !== 5 && zTR !== 5 && zC !== 5 && zBL !== 5 && zBR !== 5) continue;
                if (mode === 'non_forbidden' &&
                    ((zTL >= 1 && zTL <= 4) || (zTR >= 1 && zTR <= 4) || (zC >= 1 && zC <= 4) ||
                     (zBL >= 1 && zBL <= 4) || (zBR >= 1 && zBR <= 4))) {
                  continue;
                }
                if (mode !== 'fallback' || zTL === 5 || zTR === 5 || zC === 5 || zBL === 5 || zBR === 5) {
                  const zInfo = this.scoreFootprintForZone(x0, y0, gw, gh, 'municipal');
                  const munFrac = zInfo.total > 0 ? (zInfo.municipal / zInfo.total) : 0;
                  if (mode === 'municipal_only' && munFrac < 0.5) continue;
                  if (mode === 'non_forbidden' && zInfo.restricted) continue;
                  zBonus = munFrac * 280 + (zInfo.municipal === zInfo.total ? 80 : 0);
                }
              }

              const cdPen = this.getCivicSiteCooldownPenalty ? this.getCivicSiteCooldownPenalty('guildhall', x0, y0, gw, gh) : 0;
              if (cdPen === Infinity) continue;

              const distHub = Math.hypot((x0 + gw * 0.5) - hubX, (y0 + gh * 0.5) - hubY);
              const spreadB = this.scoreZoneSpreadBonus ? this.scoreZoneSpreadBonus(x0, y0, gw, gh, npcs) : 0;
              const upperScore = 100 + zBonus + spreadB - cdPen - distHub * 0.85 + sizeBonus;
              candidates.push({ x0, y0, upperScore });
            }
          }
          if (candidates.length === 0) return null;
          candidates.sort((a, b) => (b.upperScore - a.upperScore) || (a.y0 - b.y0) || (a.x0 - b.x0));
          let bestSite = null;
          let bestScore = -99999;
          let fpEvals = 0;
          for (let ci = 0; ci < candidates.length; ci++) {
            const c = candidates[ci];
            if (c.upperScore <= bestScore) break;
            if (fpEvals >= MAX_FP_EVALS) break;
            fpEvals++;
            if (!this.isFootprintClear(c.x0, c.y0, gw, gh, fpOpts)) continue;
            let treePen = 0;
            for (let yy = c.y0; yy < c.y0 + gh; yy++) {
              const tRow = this.grid[yy];
              for (let xx = c.x0; xx < c.x0 + gw; xx++) {
                const tp = tRow[xx].type;
                if (tp === T.TREE || tp === T.IRONWOOD_TREE) treePen += 2;
              }
            }
            const score = c.upperScore - treePen;
            if (score > bestScore) {
              bestScore = score;
              bestSite = this.buildGuildhallBlueprint(c.x0, c.y0, gw, gh);
            }
          }
          return bestSite;
        };

        const bestSite = searchWithStep(1);
        if (bestSite) return bestSite;
      }
    }
    return null;
  },

  getMootAssemblySite(npcs = null) {
    if (this.mootEstateId > 0 && this.mootHall && this.inBounds(this.mootHall.urnX, this.mootHall.urnY)) {
      const mh = this.mootHall;
      return {
        isMootHall: true,
        estateId: mh.estateId,
        roomId: mh.roomId,
        daisPos: [mh.daisX, mh.daisY],
        urnPos: [mh.urnX, mh.urnY],
        doorPos: [mh.doorX, mh.doorY]
      };
    }
    const T = Sim.CONFIG.TILES;
    const isClearOutdoor = (cx, cy) => {
      if (!this.inBounds(cx, cy)) return false;
      const t = this.grid[cy][cx];
      if (!t || t.onFire || t.isIndoors) return false;
      if (!this.isTileWalkable(t) || t.type === T.WATER) return false;
      if (this.isHardNaturalObstacle && this.isHardNaturalObstacle(t.type)) return false;
      if (this.isWallTile(t.type) || this.isAnyDoorTile(t.type)) return false;
      return true;
    };
    if (this.townMootPoint && isClearOutdoor(this.townMootPoint.x, this.townMootPoint.y) &&
        isClearOutdoor(this.townMootPoint.urnX, this.townMootPoint.urnY)) {
      const p = this.townMootPoint;
      return {
        isMootHall: false,
        estateId: 0,
        roomId: 0,
        daisPos: [p.x, p.y],
        urnPos: [p.urnX, p.urnY],
        doorPos: [p.x, p.y]
      };
    }
    let hubX = Math.floor(this.w / 2);
    let hubY = Math.floor(this.h / 2);
    const roster = npcs || this._npcsRef || [];
    let sx = 0, sy = 0, sc = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled) continue;
      sx += o.x; sy += o.y; sc++;
    }
    if (sc > 0) {
      hubX = Math.round(sx / sc);
      hubY = Math.round(sy / sc);
    }
    let bestX = hubX, bestY = hubY, bestUrnX = hubX, bestUrnY = hubY;
    let found = false;
    for (let rad = 0; rad <= 16 && !found; rad++) {
      for (let dy = -rad; dy <= rad && !found; dy++) {
        for (let dx = -rad; dx <= rad && !found; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const cx = hubX + dx;
          const cy = hubY + dy;
          if (!isClearOutdoor(cx, cy)) continue;
          let ux = cx, uy = cy;
          if (isClearOutdoor(cx, cy + 1)) { ux = cx; uy = cy + 1; }
          else if (isClearOutdoor(cx + 1, cy)) { ux = cx + 1; uy = cy; }
          else if (isClearOutdoor(cx - 1, cy)) { ux = cx - 1; uy = cy; }
          else if (isClearOutdoor(cx, cy - 1)) { ux = cx; uy = cy - 1; }
          bestX = cx; bestY = cy; bestUrnX = ux; bestUrnY = uy;
          found = true;
        }
      }
    }
    this.townMootPoint = { x: bestX, y: bestY, urnX: bestUrnX, urnY: bestUrnY };
    return {
      isMootHall: false,
      estateId: 0,
      roomId: 0,
      daisPos: [bestX, bestY],
      urnPos: [bestUrnX, bestUrnY],
      doorPos: [bestX, bestY]
    };
  },

  // Returns true if any wall, door, floor, or civic fixture tile has already been built inside proj
  hasCivicProjectConstructionProgress(proj) {
    if (!proj || !this.grid || !(proj.w > 0) || !(proj.h > 0)) return false;
    const T = Sim.CONFIG.TILES;
    const x0 = Math.max(0, proj.x0 | 0);
    const y0 = Math.max(0, proj.y0 | 0);
    const x1 = Math.min(this.w - 1, x0 + (proj.w | 0) - 1);
    const y1 = Math.min(this.h - 1, y0 + (proj.h | 0) - 1);
    for (let y = y0; y <= y1; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = x0; x <= x1; x++) {
        const t = row[x];
        if (!t || !t.type) continue;
        const tp = t.type;
        if (tp === T.STONE_WALL || tp === T.ASHLAR_WALL || tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL ||
            tp === T.IRON_BAR_WALL || tp === T.WOOD_DOOR || tp === T.CELL_DOOR ||
            tp === T.STONE_FLOOR || tp === T.WOOD_FLOOR ||
            tp === T.COUNCIL_DAIS || tp === T.BALLOT_URN || tp === T.STONE_BRAZIER ||
            tp === T.MOOT_BENCH || tp === T.HALL_CARPET ||
            tp === T.BAR_COUNTER || tp === T.BREWING_VAT || tp === T.TAVERN_TABLE ||
            tp === T.HEARTH || tp === T.BED) {
          return true;
        }
      }
    }
    return false;
  },

  // Scans for an unenclosed unfinished Town Hall shell so builders resume it instead of staking a duplicate
  findUnfinishedMootHallShell() {
    if (!this.grid || (this.mootEstateId > 0 && this.mootHall)) return null;
    const T = Sim.CONFIG.TILES;
    let seedX = -1, seedY = -1;
    for (let y = 1; y < this.h - 1 && seedX < 0; y++) {
      const row = this.grid[y];
      for (let x = 1; x < this.w - 1; x++) {
        const t = row[x];
        if (!t || t.isIndoors || !t.type) continue;
        const tp = t.type;
        if (tp === T.COUNCIL_DAIS || tp === T.BALLOT_URN || tp === T.MOOT_BENCH || tp === T.HALL_CARPET) {
          seedX = x;
          seedY = y;
          break;
        }
      }
    }
    if (seedX < 0) return null;

    let minX = seedX, maxX = seedX, minY = seedY, maxY = seedY;
    const sx0 = Math.max(0, seedX - 10);
    const sx1 = Math.min(this.w - 1, seedX + 10);
    const sy0 = Math.max(0, seedY - 6);
    const sy1 = Math.min(this.h - 1, seedY + 6);
    for (let y = sy0; y <= sy1; y++) {
      const row = this.grid[y];
      for (let x = sx0; x <= sx1; x++) {
        const t = row[x];
        if (!t || t.isIndoors || !t.type) continue;
        const tp = t.type;
        if (tp === T.STONE_WALL || tp === T.ASHLAR_WALL || tp === T.WOOD_DOOR || tp === T.STONE_FLOOR ||
            tp === T.COUNCIL_DAIS || tp === T.BALLOT_URN || tp === T.MOOT_BENCH || tp === T.HALL_CARPET) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const w = Math.max(7, Math.min(13, maxX - minX + 1));
    const h = Math.max(5, Math.min(9, maxY - minY + 1));
    const x0 = Math.max(1, Math.min(this.w - w - 1, minX));
    const y0 = Math.max(1, Math.min(this.h - h - 2, minY));
    const centerX = x0 + Math.floor(w / 2);
    const doorX = centerX;
    const doorY = y0 + h - 1;
    const fcMinX = Math.max(0, centerX - 2);
    const fcMaxX = Math.min(this.w - 1, centerX + 2);
    const fcMinY = Math.min(this.h - 1, y0 + h);
    const fcMaxY = Math.min(this.h - 1, y0 + h + 1);
    const benches = [];
    if (w >= 11) {
      for (let ry = y0 + 2; ry <= Math.min(y0 + h - 2, y0 + 4); ry++) benches.push([x0 + 2, ry], [x0 + 3, ry], [x0 + 7, ry], [x0 + 8, ry]);
    } else {
      for (let ry = y0 + 2; ry <= Math.min(y0 + h - 2, y0 + 4); ry++) benches.push([x0 + 2, ry], [x0 + w - 3, ry]);
    }
    return {
      x0, y0, w, h, doorX, doorX2: doorX, doorY, doors: [[doorX, doorY]],
      stoopX: centerX, stoopY: fcMinY,
      forecourt: { minX: fcMinX, maxX: fcMaxX, minY: fcMinY, maxY: fcMaxY },
      daisX: centerX, daisY: y0 + 1, urnX: centerX, urnY: Math.min(y0 + h - 2, y0 + 3),
      braziers: [[x0 + 1, y0 + 1], [x0 + w - 2, y0 + 1]],
      outerBraziers: [[fcMinX, fcMaxY], [fcMaxX, fcMaxY]],
      benches, carpet: [[centerX, y0 + 2], [centerX, Math.min(y0 + h - 2, y0 + 4)], [centerX, Math.min(y0 + h - 2, y0 + 5)]],
      isResume: true,
      ticksSpent: 0
    };
  },

  planCivicMootHallSite(npcs = null) {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    let hubX = Math.floor(W / 2);
    let hubY = Math.floor(H / 2);
    let sx = 0, sy = 0, sc = 0;
    if (this.rooms && this.rooms.length > 0) {
      for (let i = 0; i < this.rooms.length; i++) {
        const rm = this.rooms[i];
        if (!rm || this.isCustodyRoom(rm)) continue;
        sx += rm.cx; sy += rm.cy; sc++;
      }
    }
    if (sc === 0 && npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || !o.alive || o.isOffMap || o.isExiled) continue;
        sx += o.x; sy += o.y; sc++;
      }
    }
    if (sc > 0) {
      hubX = Math.round(sx / sc);
      hubY = Math.round(sy / sc);
    }

    const sizes = [[11, 7], [9, 7]];
    const hasZones = Boolean(this._zonedTileCount > 0 && this.zoneGrid && this.scoreFootprintForZone);
    const passes = hasZones
      ? [
          { maxR: Math.max(W, H), allowLotYard: true, zoneTier: 'municipal_only' },
          { maxR: Math.max(W, H), allowLotYard: true, zoneTier: 'non_forbidden' },
          { maxR: Math.max(W, H), allowLotYard: true, zoneTier: 'fallback' }
        ]
      : [
          { maxR: 22, allowLotYard: false, zoneTier: 'none' },
          { maxR: 34, allowLotYard: true, zoneTier: 'none' },
          { maxR: 52, allowLotYard: true, zoneTier: 'none' }
        ];
    const hubLandComp = (this.landCompGrid && this.inBounds(hubX, hubY)) ? this.landCompGrid[hubY * W + hubX] : 0;

    if (hasZones) {
      // v2.8.4: Moot Hall routes to Municipal (5) -> Unzoned (0) -> fallback (never crowds Plaza 1!)
      for (let pi = 0; pi < passes.length; pi++) {
        const cfgPass = passes[pi];
        for (let si = 0; si < sizes.length; si++) {
          const mw = sizes[si][0];
          const mh = sizes[si][1];
          let bestSite = null;
          let bestScore = -99999;
          const ub = this.unlockedBounds || { minX: 0, minY: 0, maxX: W, maxY: H };
          const yMin = Math.max(2, (ub.minY | 0) + 1);
          const yMax = Math.min(H - mh - 4, (ub.maxY | 0) - mh - 3);
          const xMin = Math.max(2, (ub.minX | 0) + 1);
          const xMax = Math.min(W - mw - 3, (ub.maxX | 0) - mw - 1);
          if (xMin > xMax || yMin > yMax) continue;

          for (let y0 = yMin; y0 <= yMax; y0++) {
            for (let x0 = xMin; x0 <= xMax; x0++) {
              const centerX = x0 + Math.floor(mw / 2);
              const doorX = centerX;
              const doorX2 = centerX;
              const doorY = y0 + mh - 1;
              const fcMinX = centerX - 2;
              const fcMaxX = centerX + 2;
              const fcMinY = y0 + mh;
              const fcMaxY = y0 + mh + 1;

              // Full-footprint + 5x2 forecourt zone check before expensive tile checks
              if (cfgPass.zoneTier !== 'fallback') {
                const zMain = this.scoreFootprintForZone(x0, y0, mw, mh, 'municipal');
                if (zMain.restricted) continue;
                const mainMun = zMain.municipal;
                const mainTotal = zMain.total;
                const zFc = this.scoreFootprintForZone(fcMinX, fcMinY, fcMaxX - fcMinX + 1, fcMaxY - fcMinY + 1, 'municipal');
                if (zFc.restricted) continue;
                if (cfgPass.zoneTier === 'municipal_only' && (mainMun + zFc.municipal) <= 0) continue;
                if (hubLandComp > 0 && this.landCompGrid && this.inBounds(centerX, fcMinY)) {
                  const sc = this.landCompGrid[fcMinY * W + centerX];
                  if (sc > 0 && sc !== hubLandComp) continue;
                }
                if (this.overlapsAnyPlannedProject(x0, y0, mw, mh + 2, 1, null, npcs)) continue;
                const cdPenZ = this.getCivicSiteCooldownPenalty ? this.getCivicSiteCooldownPenalty('moot', x0, y0, mw, mh) : 0;
                if (cdPenZ === Infinity) continue;
                let valid = true, treePen = 0, lotPen = 0, roadBonus = 0;
                for (let y = y0 - 1; y <= fcMaxY && valid; y++) {
                  const rOff = y * W;
                  for (let x = x0 - 1; x <= x0 + mw; x++) {
                    const inForecourt = (x >= fcMinX && x <= fcMaxX && y >= fcMinY && y <= fcMaxY);
                    const inBox = (x >= x0 && x < x0 + mw && y >= y0 && y < y0 + mh);
                    if (!inBox && !inForecourt && y > y0 + mh) continue;
                    if (!this.inBounds(x, y)) { valid = false; break; }
                    const idx = rOff + x;
                    const gt = this.grid[y][x];
                    const tp = gt.type;
                    if (gt.frontierLocked || gt.onFire || gt.isIndoors || this.isWallTile(tp) || this.isAnyDoorTile(tp) || tp === T.WATER || tp === T.CLIFF) { valid = false; break; }
                    if ((this.roomGrid && this.roomGrid[idx] > 0) || (this.structureEstateGrid && this.structureEstateGrid[idx] > 0)) { valid = false; break; }
                    if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE || tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H) { valid = false; break; }
                    if (this.cemeteryGrid && this.cemeteryGrid[idx] > 0) { valid = false; break; }
                    if (gt.crimeScene && !gt.crimeScene.bodyRemoved) { valid = false; break; }
                    if (!inBox && !inForecourt) {
                      if (this.isBridgeApproachTile && this.isBridgeApproachTile(x, y)) { valid = false; break; }
                      if (this.isTileInAnyCivicZone(x, y, 'moot', 0, 0, 0, 1, 2, true)) { valid = false; break; }
                      if (this.roadGrid && this.roadGrid[idx] > 0) roadBonus += 1.5;
                    } else {
                      if (this.isPlayerPlacedPropTile(gt) ||
                          (this.isHardNaturalObstacle ? this.isHardNaturalObstacle(tp) : tp === T.STONE_NODE) ||
                          (inBox && tp === T.COBBLE_ROAD) || tp.isStorage || tp.isFloor ||
                          tp === T.HEARTH || tp === T.CAMPFIRE || tp === T.MEMORIAL || tp.isLamp ||
                          (this.isSpecialistPropTile && this.isSpecialistPropTile(tp)) ||
                          (this.isTileInCultivatorPlotZone && this.isTileInCultivatorPlotZone(x, y, 1)) ||
                          this.isTileInAnyCivicZone(x, y, 'moot', 1, 1, 1, 2, 2, true)) { valid = false; break; }
                      const lotEid = this.lotEstateGrid ? this.lotEstateGrid[idx] : 0;
                      if (lotEid > 0) lotPen += 5;
                      if (tp === T.TREE || tp === T.BERRY_BUSH) treePen += 1.0;
                    }
                  }
                }
                if (!valid) continue;
                const distHub = Math.hypot((x0 + mw * 0.5) - hubX, (y0 + mh * 0.5) - hubY);
                const munFrac = mainTotal > 0 ? (mainMun / mainTotal) : 0;
                const zBonus = munFrac * 300 + (mainMun === mainTotal ? 80 : 0);
                const spreadB = this.scoreZoneSpreadBonus ? this.scoreZoneSpreadBonus(x0, y0, mw, mh, npcs) : 0;
                const score = 100 + zBonus + spreadB - cdPenZ - distHub * 0.7 - treePen - lotPen + Math.min(8, roadBonus) + (mw >= 11 ? 6 : 0);
                if (score > bestScore) {
                  bestScore = score;
                  const benches = [];
                  if (mw >= 11) {
                    for (let ry = y0 + 2; ry <= y0 + 4; ry++) benches.push([x0 + 2, ry], [x0 + 3, ry], [x0 + 7, ry], [x0 + 8, ry]);
                  } else {
                    for (let ry = y0 + 2; ry <= y0 + 4; ry++) benches.push([x0 + 2, ry], [x0 + 6, ry]);
                  }
                  bestSite = {
                    x0, y0, w: mw, h: mh, doorX, doorX2, doorY, doors: [[doorX, doorY]],
                    stoopX: centerX, stoopY: fcMinY,
                    forecourt: { minX: fcMinX, maxX: fcMaxX, minY: fcMinY, maxY: fcMaxY },
                    daisX: centerX, daisY: y0 + 1, urnX: centerX, urnY: y0 + 3,
                    braziers: [[x0 + 1, y0 + 1], [x0 + mw - 2, y0 + 1]],
                    outerBraziers: [[fcMinX, fcMaxY], [fcMaxX, fcMaxY]],
                    benches, carpet: [[centerX, y0 + 2], [centerX, y0 + 4], [centerX, y0 + 5]], ticksSpent: 0
                  };
                }
                continue;
              }

              // fallback tier
              if (hubLandComp > 0 && this.landCompGrid && this.inBounds(centerX, fcMinY)) {
                const sc = this.landCompGrid[fcMinY * W + centerX];
                if (sc > 0 && sc !== hubLandComp) continue;
              }
              if (this.overlapsAnyPlannedProject(x0, y0, mw, mh + 2, 1, null, npcs)) continue;
              const cdPenF = this.getCivicSiteCooldownPenalty ? this.getCivicSiteCooldownPenalty('moot', x0, y0, mw, mh) : 0;
              if (cdPenF === Infinity) continue;
              let valid = true, treePen = 0, lotPen = 0, roadBonus = 0;
              for (let y = y0 - 1; y <= fcMaxY && valid; y++) {
                const rOff = y * W;
                for (let x = x0 - 1; x <= x0 + mw; x++) {
                  const inForecourt = (x >= fcMinX && x <= fcMaxX && y >= fcMinY && y <= fcMaxY);
                  const inBox = (x >= x0 && x < x0 + mw && y >= y0 && y < y0 + mh);
                  if (!inBox && !inForecourt && y > y0 + mh) continue;
                  if (!this.inBounds(x, y)) { valid = false; break; }
                  const idx = rOff + x;
                  const gt = this.grid[y][x];
                  const tp = gt.type;
                  if (gt.frontierLocked || gt.onFire || gt.isIndoors || this.isWallTile(tp) || this.isAnyDoorTile(tp) || tp === T.WATER || tp === T.CLIFF) { valid = false; break; }
                  if ((this.roomGrid && this.roomGrid[idx] > 0) || (this.structureEstateGrid && this.structureEstateGrid[idx] > 0)) { valid = false; break; }
                  if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE || tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H) { valid = false; break; }
                  if (this.cemeteryGrid && this.cemeteryGrid[idx] > 0) { valid = false; break; }
                  if (gt.crimeScene && !gt.crimeScene.bodyRemoved) { valid = false; break; }
                  if (!inBox && !inForecourt) {
                    if (this.isBridgeApproachTile && this.isBridgeApproachTile(x, y)) { valid = false; break; }
                    if (this.isTileInAnyCivicZone(x, y, 'moot', 0, 0, 0, 1, 2, true)) { valid = false; break; }
                    if (this.roadGrid && this.roadGrid[idx] > 0) roadBonus += 1.5;
                  } else {
                    if (this.isPlayerPlacedPropTile(gt) ||
                        (this.isHardNaturalObstacle ? this.isHardNaturalObstacle(tp) : tp === T.STONE_NODE) ||
                        (inBox && tp === T.COBBLE_ROAD) || tp.isStorage || tp.isFloor ||
                        tp === T.HEARTH || tp === T.CAMPFIRE || tp === T.MEMORIAL || tp.isLamp ||
                        (this.isSpecialistPropTile && this.isSpecialistPropTile(tp)) ||
                        (this.isTileInCultivatorPlotZone && this.isTileInCultivatorPlotZone(x, y, 1)) ||
                        this.isTileInAnyCivicZone(x, y, 'moot', 1, 1, 1, 2, 2, true)) { valid = false; break; }
                    const lotEid = this.lotEstateGrid ? this.lotEstateGrid[idx] : 0;
                    if (lotEid > 0) lotPen += 5;
                    if (tp === T.TREE || tp === T.BERRY_BUSH) treePen += 1.0;
                  }
                }
              }
              if (!valid) continue;
              const distHub = Math.hypot((x0 + mw * 0.5) - hubX, (y0 + mh * 0.5) - hubY);
              const score = 100 - cdPenF - distHub * 1.4 - treePen - lotPen + Math.min(8, roadBonus) + (mw >= 11 ? 6 : 0);
              if (score > bestScore) {
                bestScore = score;
                const benches = [];
                if (mw >= 11) {
                  for (let ry = y0 + 2; ry <= y0 + 4; ry++) benches.push([x0 + 2, ry], [x0 + 3, ry], [x0 + 7, ry], [x0 + 8, ry]);
                } else {
                  for (let ry = y0 + 2; ry <= y0 + 4; ry++) benches.push([x0 + 2, ry], [x0 + 6, ry]);
                }
                bestSite = {
                  x0, y0, w: mw, h: mh, doorX, doorX2, doorY, doors: [[doorX, doorY]],
                  stoopX: centerX, stoopY: fcMinY,
                  forecourt: { minX: fcMinX, maxX: fcMaxX, minY: fcMinY, maxY: fcMaxY },
                  daisX: centerX, daisY: y0 + 1, urnX: centerX, urnY: y0 + 3,
                  braziers: [[x0 + 1, y0 + 1], [x0 + mw - 2, y0 + 1]],
                  outerBraziers: [[fcMinX, fcMaxY], [fcMaxX, fcMaxY]],
                  benches, carpet: [[centerX, y0 + 2], [centerX, y0 + 4], [centerX, y0 + 5]], ticksSpent: 0
                };
              }
            }
          }
          if (bestSite) return bestSite;
        }
      }
      return null;
    }

    for (let si = 0; si < sizes.length; si++) {
      const mw = sizes[si][0];
      const mh = sizes[si][1];

      for (let pi = 0; pi < passes.length; pi++) {
        const cfgPass = passes[pi];
        let bestSite = null;
        let bestScore = -9999;
        const yMin = Math.max(2, hubY - cfgPass.maxR);
        const yMax = Math.min(H - mh - 4, hubY + cfgPass.maxR);
        const xMin = Math.max(2, hubX - cfgPass.maxR);
        const xMax = Math.min(W - mw - 3, hubX + cfgPass.maxR);

        for (let y0 = yMin; y0 <= yMax; y0++) {
          for (let x0 = xMin; x0 <= xMax; x0++) {
            const centerX = x0 + Math.floor(mw / 2);
            const doorX = centerX;
            const doorX2 = centerX;
            const doorY = y0 + mh - 1;
            const fcMinX = centerX - 2;
            const fcMaxX = centerX + 2;
            const fcMinY = y0 + mh;
            const fcMaxY = y0 + mh + 1;

            if (hubLandComp > 0 && this.landCompGrid && this.inBounds(centerX, fcMinY)) {
              const sc = this.landCompGrid[fcMinY * W + centerX];
              if (sc > 0 && sc !== hubLandComp) continue;
            }
            if (this.overlapsAnyPlannedProject(x0, y0, mw, mh + 2, 1, null, npcs)) {
              continue;
            }
            const cdPenU = this.getCivicSiteCooldownPenalty ? this.getCivicSiteCooldownPenalty('moot', x0, y0, mw, mh) : 0;
            if (cdPenU === Infinity) continue;

            let valid = true;
            let treePen = 0;
            let lotPen = 0;
            let roadBonus = 0;
            for (let y = y0 - 1; y <= fcMaxY && valid; y++) {
              const rOff = y * W;
              for (let x = x0 - 1; x <= x0 + mw; x++) {
                const inForecourt = (x >= fcMinX && x <= fcMaxX && y >= fcMinY && y <= fcMaxY);
                const inBox = (x >= x0 && x < x0 + mw && y >= y0 && y < y0 + mh);
                if (!inBox && !inForecourt && y > y0 + mh) continue;
                if (!this.inBounds(x, y)) { valid = false; break; }
                const idx = rOff + x;
                const gt = this.grid[y][x];
                const tp = gt.type;
                if (gt.frontierLocked || gt.onFire || gt.isIndoors || this.isWallTile(tp) || this.isAnyDoorTile(tp) || tp === T.WATER || tp === T.CLIFF) {
                  valid = false;
                  break;
                }
                if ((this.roomGrid && this.roomGrid[idx] > 0) ||
                    (this.structureEstateGrid && this.structureEstateGrid[idx] > 0)) {
                  valid = false;
                  break;
                }
                if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE || tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H) {
                  valid = false;
                  break;
                }
                if (this.cemeteryGrid && this.cemeteryGrid[idx] > 0) {
                  valid = false;
                  break;
                }
                if (gt.crimeScene && !gt.crimeScene.bodyRemoved) {
                  valid = false;
                  break;
                }
                if (!inBox && !inForecourt) {
                  if (this.isBridgeApproachTile && this.isBridgeApproachTile(x, y)) { valid = false; break; }
                  if (this.isTileInAnyCivicZone(x, y, 'moot', 0, 0, 0, 1, 2, true)) {
                    valid = false;
                    break;
                  }
                  if (this.roadGrid && this.roadGrid[idx] > 0) roadBonus += 1.5;
                } else {
                  if (this.isPlayerPlacedPropTile(gt) ||
                      (this.isHardNaturalObstacle ? this.isHardNaturalObstacle(tp) : tp === T.STONE_NODE) ||
                      (inBox && tp === T.COBBLE_ROAD) || tp.isStorage || tp.isFloor ||
                      tp === T.HEARTH || tp === T.CAMPFIRE || tp === T.MEMORIAL || tp.isLamp ||
                      (this.isSpecialistPropTile && this.isSpecialistPropTile(tp)) ||
                      (this.isTileInCultivatorPlotZone && this.isTileInCultivatorPlotZone(x, y, 1)) ||
                      this.isTileInAnyCivicZone(x, y, 'moot', 1, 1, 1, 2, 2, true)) {
                    valid = false;
                    break;
                  }
                  const lotEid = this.lotEstateGrid ? this.lotEstateGrid[idx] : 0;
                  if (lotEid > 0) {
                    if (!cfgPass.allowLotYard) { valid = false; break; }
                    lotPen += 5;
                  }
                  if (tp === T.TREE || tp === T.BERRY_BUSH) treePen += 1.0;
                }
              }
            }
            if (!valid) continue;

            const distHub = Math.hypot((x0 + mw * 0.5) - hubX, (y0 + mh * 0.5) - hubY);
            const score = 100 - cdPenU - distHub * 1.4 - treePen - lotPen + Math.min(8, roadBonus) + (mw >= 11 ? 6 : 0);
            if (score > bestScore) {
              bestScore = score;
              const benches = [];
              if (mw >= 11) {
                for (let ry = y0 + 2; ry <= y0 + 4; ry++) {
                  benches.push([x0 + 2, ry], [x0 + 3, ry], [x0 + 7, ry], [x0 + 8, ry]);
                }
              } else {
                for (let ry = y0 + 2; ry <= y0 + 4; ry++) {
                  benches.push([x0 + 2, ry], [x0 + 6, ry]);
                }
              }
              const carpet = [
                [centerX, y0 + 2],
                [centerX, y0 + 4],
                [centerX, y0 + 5]
              ];
              bestSite = {
                x0,
                y0,
                w: mw,
                h: mh,
                doorX,
                doorX2,
                doorY,
                doors: [[doorX, doorY]],
                stoopX: centerX,
                stoopY: fcMinY,
                forecourt: { minX: fcMinX, maxX: fcMaxX, minY: fcMinY, maxY: fcMaxY },
                daisX: centerX,
                daisY: y0 + 1,
                urnX: centerX,
                urnY: y0 + 3,
                braziers: [[x0 + 1, y0 + 1], [x0 + mw - 2, y0 + 1]],
                outerBraziers: [[fcMinX, fcMaxY], [fcMaxX, fcMaxY]],
                benches,
                carpet,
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

  isTileInBoardingHallZone(x, y, pad = 3, doorApron = 3) {
    const checkBox = (b) => {
      if (!b) return false;
      if (x >= b.x0 - pad && x < b.x0 + b.w + pad && y >= b.y0 - pad && y < b.y0 + b.h + pad) {
        return true;
      }
      if (doorApron > 0 && b.doorX >= 0 && b.doorY >= 0) {
        if (b.doorY === b.y0 + b.h - 1) {
          if (x >= b.doorX - 1 && x <= b.doorX + 1 && y >= b.doorY && y <= b.doorY + doorApron) return true;
        } else if (b.doorY === b.y0) {
          if (x >= b.doorX - 1 && x <= b.doorX + 1 && y >= b.doorY - doorApron && y <= b.doorY) return true;
        } else if (b.doorX === b.x0) {
          if (y >= b.doorY - 1 && y <= b.doorY + 1 && x >= b.doorX - doorApron && x <= b.doorX) return true;
        } else if (b.doorX === b.x0 + b.w - 1) {
          if (y >= b.doorY - 1 && y <= b.doorY + 1 && x >= b.doorX && x <= b.doorX + doorApron) return true;
        }
      }
      return false;
    };
    if (this.boardingHalls) {
      for (let i = 0; i < this.boardingHalls.length; i++) {
        if (checkBox(this.boardingHalls[i])) return true;
      }
    }
    if (this.boardingHallProject && checkBox(this.boardingHallProject)) {
      return true;
    }
    return false;
  },

  isNearBoardingHallZone(x, y, stairsRadius = 3) {
    if (!this.inBounds(x, y)) return false;
    const idx = y * this.w + x;
    if (this.roomGrid && this.roomGrid[idx] > 0) {
      const rm = this.getRoomById ? this.getRoomById(this.roomGrid[idx]) : null;
      if (rm && rm.isBoardingHall) return true;
    }
    if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) {
      const est = this.getEstateById ? this.getEstateById(this.structureEstateGrid[idx]) : null;
      if (est && est.isBoardingHall) return true;
    }
    if (this._loftStairs && this._loftStairs.length > 0) {
      for (let i = 0; i < this._loftStairs.length; i++) {
        const st = this._loftStairs[i];
        if (!st) continue;
        const stTile = this.grid[st.y] && this.grid[st.y][st.x];
        if (stTile && stTile.isIndoors && (Math.abs(x - st.x) + Math.abs(y - st.y)) <= stairsRadius) return true;
      }
    }
    return false;
  },

  isInsideTavern(x, y) {
    if (!this.tavernEstateId || this.tavernEstateId <= 0 || !this.inBounds(x, y)) return false;
    const tile = this.grid[y] && this.grid[y][x];
    if (!tile || !tile.isIndoors || (tile.type && ((Sim.isAnyDoorTile && Sim.isAnyDoorTile(tile.type)) || tile.type.isDoor))) {
      return false;
    }
    const idx = y * this.w + x;
    if (this.structureEstateGrid && this.structureEstateGrid[idx] === this.tavernEstateId) return true;
    return Boolean(tile.roomId > 0 && this.getEstateIdForRoom(tile.roomId) === this.tavernEstateId);
  },

  countTavernPatrons(npcs = null) {
    if (!this.tavern || this.tavernEstateId <= 0) return 0;
    const roster = npcs || this._npcsRef;
    if (!roster) return 0;
    let count = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned) continue;
      if (this.isInsideTavern(n.x, n.y)) count++;
    }
    return count;
  },

  getTavernSeatSpots() {
    const tv = this.tavern;
    if (!tv || this.tavernEstateId <= 0) return null;
    const rev = this._roomsRevision || 0;
    if (tv.seatSpots && tv._seatSpotsRev === rev) {
      return tv.seatSpots;
    }
    const T = Sim.CONFIG.TILES;
    const spots = [];
    const seen = [];
    const pushIfWalkable = (sx, sy) => {
      if (!this.inBounds(sx, sy) || !this.isInsideTavern(sx, sy)) return;
      const key = sy * this.w + sx;
      if (seen.indexOf(key) !== -1) return;
      const st = this.grid[sy][sx];
      if (!st || !st.isIndoors || (tv.roomId > 0 && st.roomId !== tv.roomId)) return;
      if (Sim.isAnyDoorTile(st.type) || st.type === T.BREWING_VAT || st.type === T.HEARTH || st.type === T.BAR_COUNTER) return;
      if (!this.isTileWalkable(st)) return;
      seen.push(key);
      spots.push([sx, sy]);
    };
    if (tv.tables && tv.tables.length > 0) {
      for (let i = 0; i < tv.tables.length; i++) {
        const tx = tv.tables[i][0];
        const ty = tv.tables[i][1];
        pushIfWalkable(tx, ty);
        pushIfWalkable(tx, ty + 1);
        pushIfWalkable(tx, ty - 1);
        pushIfWalkable(tx + 1, ty);
        pushIfWalkable(tx - 1, ty);
      }
    }
    if (tv.bars && tv.bars.length > 0) {
      for (let i = 0; i < tv.bars.length; i++) {
        const bx = tv.bars[i][0];
        const by = tv.bars[i][1];
        pushIfWalkable(bx, by + 1);
        pushIfWalkable(bx, by - 1);
        pushIfWalkable(bx + 1, by);
        pushIfWalkable(bx - 1, by);
      }
    }
    if (tv.hearthX >= 0) {
      pushIfWalkable(tv.hearthX + 1, tv.hearthY);
      pushIfWalkable(tv.hearthX - 1, tv.hearthY);
      pushIfWalkable(tv.hearthX, tv.hearthY + 1);
      pushIfWalkable(tv.hearthX, tv.hearthY - 1);
    }
    if (spots.length === 0 && tv.x0 >= 0 && tv.w > 2 && tv.h > 2) {
      for (let y = tv.y0 + 1; y < tv.y0 + tv.h - 1; y++) {
        for (let x = tv.x0 + 1; x < tv.x0 + tv.w - 1; x++) {
          pushIfWalkable(x, y);
        }
      }
    }
    tv.seatSpots = spots;
    tv._seatSpotsRev = rev;
    return spots;
  },

  getAssignedBoardingHall(npc, npcs = null) {
    if (!this.boardingHalls || this.boardingHalls.length === 0) return null;
    const roster = npcs || this._npcsRef || [];
    if (npc && npc.lodgingEstateId > 0) {
      for (let i = 0; i < this.boardingHalls.length; i++) {
        if (this.boardingHalls[i].estateId === npc.lodgingEstateId) return this.boardingHalls[i];
      }
    }
    if (npc && npc.homeRoomId > 0) {
      for (let i = 0; i < this.boardingHalls.length; i++) {
        if (this.boardingHalls[i].roomId === npc.homeRoomId) return this.boardingHalls[i];
      }
    }
    let best = null;
    let bestCount = 9999;
    for (let i = 0; i < this.boardingHalls.length; i++) {
      const h = this.boardingHalls[i];
      let occ = 0;
      for (let j = 0; j < roster.length; j++) {
        const o = roster[j];
        if (o && o.alive && (o.homeRoomId === h.roomId || o.lodgingEstateId === h.estateId)) occ++;
      }
      if (occ < h.capacity && occ < bestCount) {
        bestCount = occ;
        best = h;
      }
    }
    return best || this.boardingHalls[0];
  },

  getBoardingHallOccupants(estateId, npcs = null) {
    const upper = [];
    const lower = [];
    const residents = [];
    const roster = npcs || this._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      const inHall = (o.lodgingEstateId === estateId && o.inLodging) ||
                     (o.homeRoomId > 0 && this.getEstateIdForRoom && this.getEstateIdForRoom(o.homeRoomId) === estateId);
      if (!inHall) continue;
      residents.push(o);
      if (o.inLodging) {
        if (o.lodgingFloor === 'upper') upper.push(o);
        else lower.push(o);
      }
    }
    return { upper, lower, residents };
  },

  isBoardingHallBurning(estateId) {
    if (!estateId || !this.boardingHalls) return false;
    let hall = null;
    for (let i = 0; i < this.boardingHalls.length; i++) {
      if (this.boardingHalls[i].estateId === estateId) { hall = this.boardingHalls[i]; break; }
    }
    if (!hall) return false;
    const minX = Math.max(0, hall.x0);
    const maxX = Math.min(this.w - 1, hall.x0 + hall.w - 1);
    const minY = Math.max(0, hall.y0);
    const maxY = Math.min(this.h - 1, hall.y0 + hall.h - 1);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (this.grid[y][x] && this.grid[y][x].onFire) return true;
      }
    }
    return false;
  },

  flushBoardingHallOccupants(estateId, npcs = null, log = null) {
    const roster = npcs || this._npcsRef || [];
    let hall = null;
    if (this.boardingHalls) {
      for (let i = 0; i < this.boardingHalls.length; i++) {
        if (this.boardingHalls[i].estateId === estateId) { hall = this.boardingHalls[i]; break; }
      }
    }
    let flushed = 0;
    const emitLog = (typeof log === 'function') ? log : this.log;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || !o.inLodging || o.lodgingEstateId !== estateId) continue;
      if (o.exitBoardingLodging) {
        o.exitBoardingLodging(this, true);
      } else {
        o.inLodging = false;
        o.lodgingFloor = '';
        if (hall && this.inBounds(hall.doorX, hall.doorY)) {
          o.x = hall.doorX; o.y = hall.doorY; o.rx = hall.doorX; o.ry = hall.doorY;
        }
      }
      o.action = 'Fleeing burning Boarding Hall!';
      flushed++;
    }
    if (flushed > 0 && emitLog && hall) {
      emitLog(`FIRE EVACUATION! ${flushed} lodger${flushed === 1 ? '' : 's'} fled the burning Boarding Hall at (${hall.doorX},${hall.doorY})!`, 'drama', { pos: [hall.doorX, hall.doorY] });
    }
    return flushed;
  },

  isTileInCemeteryZone(x, y, includeBorder = true) {
    if (!this.inBounds(x, y) || !this.cemeteryGrid) return false;
    const v = this.cemeteryGrid[y * this.w + x];
    return includeBorder ? (v > 0) : (v === 1);
  },

  isKinOfMemorial(npc, tileOrMem, npcs = null) {
    if (!npc || !tileOrMem) return false;
    const mem = tileOrMem.memorial ? tileOrMem.memorial : tileOrMem;
    const honoredName = tileOrMem.memorialFor || mem.name || '';
    const deceasedId = mem.deceasedId || 0;
    const roster = npcs || this._npcsRef;

    let deadObj = (deceasedId > 0 && roster && roster[deceasedId - 1]) ? roster[deceasedId - 1] : null;
    if (!deadObj && honoredName && roster) {
      for (let i = 0; i < roster.length; i++) {
        if (roster[i] && !roster[i].alive && roster[i].name === honoredName) {
          deadObj = roster[i];
          break;
        }
      }
    }

    if (deadObj) {
      if (npc.isCloseKin && npc.isCloseKin(deadObj)) return true;
      if (npc.partnerId === deadObj.id || deadObj.partnerId === npc.id) return true;
      if (npc.parentIds && (npc.parentIds[0] === deadObj.id || npc.parentIds[1] === deadObj.id)) return true;
      if (deadObj.parentIds && (deadObj.parentIds[0] === npc.id || deadObj.parentIds[1] === npc.id)) return true;
    }
    if (honoredName) {
      if (npc.latePartnerName === honoredName) return true;
      if (npc.parents && (npc.parents[0] === honoredName || npc.parents[1] === honoredName)) return true;
    }
    return false;
  },

  handleCairnDesecration(x, y, prevTile, actorNpc = null) {
    if (!prevTile) return 0;
    const roster = this._npcsRef;
    const mem = prevTile.memorial || {};
    const honoredName = prevTile.memorialFor || mem.name || 'a fallen villager';
    this.stats.cairnDesecrations = (this.stats.cairnDesecrations || 0) + 1;

    if (!roster || !actorNpc || typeof actorNpc !== 'object' || !actorNpc.id) return 0;

    let outragedKinCount = 0;
    for (let i = 0; i < roster.length; i++) {
      const kin = roster[i];
      if (!kin || !kin.alive || kin === actorNpc) continue;
      if (!this.isKinOfMemorial(kin, prevTile, roster)) continue;

      if (kin.adjustTrust) kin.adjustTrust(actorNpc.id, -0.65);
      outragedKinCount++;
      if (!kin.isOffMap) {
        if (kin.addJournal) {
          kin.addJournal(this, `${actorNpc.name} desecrated ${honoredName}'s memorial cairn (-0.65 trust)`);
        }
        if (kin.say) {
          kin.say(`${actorNpc.name} desecrated ${honoredName}'s grave!!`, 'danger', true, 'Outraged by grave desecration!');
        }
      }
    }

    if (outragedKinCount > 0 && this.log) {
      this.log(
        `GRAVE DESECRATION! ${actorNpc.name} destroyed ${honoredName}'s cairn at (${x},${y}), outraging ${outragedKinCount} living kin!`,
        'drama',
        { pos: [x, y], npcId: actorNpc.id }
      );
    }
    return outragedKinCount;
  },

  isHomesteadGraveProtected(cx, cy, tile, npcs = null) {
    if (!tile) return false;
    const roster = npcs || this._npcsRef;
    if (!roster) return tile.burialKind === 'homestead';
    const estId = tile.homesteadEstateId || this.getLotEstateAt(cx, cy) || 0;

    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.getStage() === 'Child') continue;
      const isKin = this.isKinOfMemorial(o, tile, roster);
      const onSameHomestead = estId > 0 && o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === estId;
      if (!isKin && !(tile.burialKind === 'homestead' && onSameHomestead)) continue;
      const opposesRelocation = o.hasTrait && (
        o.hasTrait('recluse') ||
        (o.hasTrait('loyal') && o.calling !== 'Hearth Priest' && !o.hasTrait('zealot'))
      );
      if (opposesRelocation) return true;
    }
    return false;
  },

  isCairnCausingFriction(cx, cy) {
    if (!this.inBounds(cx, cy)) return false;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[cy][cx];
    if (!tile || tile.type !== T.MEMORIAL) return false;
    if (tile.isConsecrated || this.isTileInCemeteryZone(cx, cy, false)) return false;
    if (tile.burialKind === 'pariah') return false;

    const minY = Math.max(0, cy - 3);
    const maxY = Math.min(this.h - 1, cy + 3);
    const minX = Math.max(0, cx - 3);
    const maxX = Math.min(this.w - 1, cx + 3);

    for (let y = minY; y <= maxY; y++) {
      const rOff = y * this.w;
      for (let x = minX; x <= maxX; x++) {
        if (Math.abs(x - cx) + Math.abs(y - cy) > 3) continue;
        const nt = this.grid[y][x];
        const ntp = nt.type;
        const rKind = this.roadGrid ? this.roadGrid[rOff + x] : 0;
        if (this.isHouseDoorTile(ntp) || ntp === T.COBBLE_ROAD || rKind === 2 ||
            ntp.isStorage || ntp === T.HEARTH || ntp === T.CAMPFIRE) {
          return true;
        }
      }
    }
    return false;
  },

  countFrictionCairns() {
    if (!this._activeCairns || this._activeCairns.length === 0) return 0;
    const T = Sim.CONFIG.TILES;
    let count = 0;
    for (let i = this._activeCairns.length - 1; i >= 0; i--) {
      const c = this._activeCairns[i];
      if (!this.inBounds(c.x, c.y) || this.grid[c.y][c.x].type !== T.MEMORIAL) {
        this._activeCairns.splice(i, 1);
        continue;
      }
      const tile = this.grid[c.y][c.x];
      if (tile.isConsecrated || this.isTileInCemeteryZone(c.x, c.y, false) || tile.burialKind === 'pariah') continue;
      if (tile._blockedExpansion || this.isCairnCausingFriction(c.x, c.y)) {
        count++;
      }
    }
    return count;
  },

  stepMorbidUnease(npcs = null) {
    const roster = npcs || this._npcsRef;
    if (!roster || !this._activeCairns || this._activeCairns.length === 0) return;
    const T = Sim.CONFIG.TILES;

    for (let ci = this._activeCairns.length - 1; ci >= 0; ci--) {
      const c = this._activeCairns[ci];
      if (!this.inBounds(c.x, c.y) || this.grid[c.y][c.x].type !== T.MEMORIAL) {
        this._activeCairns.splice(ci, 1);
        continue;
      }
      const cTile = this.grid[c.y][c.x];
      if (cTile.isConsecrated || this.isTileInCemeteryZone(c.x, c.y, false)) continue;
      if (!this.isCairnCausingFriction(c.x, c.y)) continue;

      const homeEst = cTile.homesteadEstateId || 0;

      for (let i = 0; i < roster.length; i++) {
        const n = roster[i];
        if (!n || !n.alive || n.isOffMap || n.isImprisoned || n.isSleeping) continue;
        if (Math.abs(n.x - c.x) + Math.abs(n.y - c.y) > 3) continue;

        // Immune personalities ignore wayside graves completely
        if (n.hasTrait && (n.hasTrait('stoic') || n.hasTrait('cold_blooded') || n.hasTrait('bloodthirsty') || n.hasTrait('ascetic'))) {
          continue;
        }
        // Surviving kin and residents of a private Homestead Grave are never rattled by their own family grave
        if (this.isKinOfMemorial(n, cTile, roster)) continue;
        if (cTile.burialKind === 'homestead' && homeEst > 0 && n.homeRoomId > 0 && this.getEstateIdForRoom(n.homeRoomId) === homeEst) {
          continue;
        }

        const isAmplified = n.getStage() === 'Child' ||
          (n.hasTrait && (n.hasTrait('paranoid') || n.hasTrait('doomsayer') || n.hasTrait('coward')));
        const amp = isAmplified ? 1.65 : 1.0;

        n._rattledByGravesUntil = this.tickCount + Math.round(360 * amp);
        n.anxiousTimer = Math.max(n.anxiousTimer || 0, Math.round(52 * amp));
        if (n.warmth > 36) {
          n.warmth = Math.max(36, n.warmth - 0.24 * amp);
        }
        if (n.updateMood) n.updateMood(this);

        if ((n.thoughtCooldown || 0) <= 0 && Math.random() < (isAmplified ? 0.26 : 0.14) && n.say) {
          n.say('Rattled by graves near the street', 'warn', false, 'Rattled by graves near the street');
        }
      }
    }
  },

  consecrateCivicCemetery(npcs = null, log = null, voteSummary = null) {
    if (this.cemetery) return this.cemetery;
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcsRef || [];
    this.updateClanCenters(roster);

    // Compute village hub center & dominant river bank
    let hubX = Math.floor(this.w * 0.5);
    let hubY = Math.floor(this.h * 0.3);
    if (this._clanCenterCount > 0) {
      let sx = 0;
      let sy = 0;
      for (let i = 0; i < this._clanCenterCount; i++) {
        sx += this._clanCenterX[i];
        sy += this._clanCenterY[i];
      }
      hubX = Math.round(sx / this._clanCenterCount);
      hubY = Math.round(sy / this._clanCenterCount);
    }
    const sizeGroups = [[[8, 6], [7, 7]], [[6, 6]], [[5, 5]]];
    const hasZones = Boolean(this._zonedTileCount > 0 && this.zoneGrid && this.scoreFootprintForZone);
    let bestSite = null;
    let bestScore = -99999;
    let candTreeCost = 0;
    let candYardOverlap = 0;
    let candDirtRoad = 0;

    const validateSite = (x0, y0, cw, ch, allowYardOverlap, allowDirtRoad) => {
      candTreeCost = 0;
      candYardOverlap = 0;
      candDirtRoad = 0;
      // Check footprint + 1-tile consecrated border (strictly inside unlocked frontier bounds)
      if (this.unlockedBounds) {
        const ub = this.unlockedBounds;
        if (x0 - 1 < ub.minX || y0 - 1 < ub.minY || x0 + cw >= ub.maxX || y0 + ch >= ub.maxY) return false;
      }
      for (let y = y0 - 1; y <= y0 + ch; y++) {
        const rOff = y * this.w;
        for (let x = x0 - 1; x <= x0 + cw; x++) {
          if (this.isTileUnlocked && !this.isTileUnlocked(x, y)) return false;
          const t = this.grid[y][x];
          if (!t || t.frontierLocked || t.isIndoors || t.onFire) return false;
          const tp = t.type;
          if (this.isPlayerPlacedPropTile(t) || t.arenaId > 0 || (tp && tp.isArenaFloor)) {
            return false;
          }
          if (tp === T.WATER || tp === T.CLIFF || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
              this.isEnclosureBarrier(tp) || tp === T.COBBLE_ROAD ||
              tp === T.CAMPFIRE || tp === T.HEARTH || tp === T.BLOOMERY || tp.isStorage ||
              this.isHardNaturalObstacle(tp) ||
              tp === T.MEMORIAL || tp.isLamp ||
              tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK) {
            return false;
          }
          if (x >= x0 && x < x0 + cw && y >= y0 && y < y0 + ch && this.isTileInCultivatorPlotZone(x, y, 1)) {
            return false;
          }
          if (this.structureEstateGrid && this.structureEstateGrid[rOff + x] > 0) {
            return false;
          }
          if (this.roomGrid && this.roomGrid[rOff + x] > 0) {
            return false;
          }
          if (this.isTileInAnyCivicZone(x, y, 'cemetery', 1, 1, 1, 2, 2, true)) {
            return false;
          }
          const lotEid = this.lotEstateGrid ? this.lotEstateGrid[rOff + x] : 0;
          if (lotEid > 0) {
            if (!allowYardOverlap) return false;
            candYardOverlap++;
          }
          if (this.roadGrid && this.roadGrid[rOff + x] === 1) {
            if (!allowDirtRoad) return false;
            candDirtRoad++;
          }
          if (x >= x0 && x < x0 + cw && y >= y0 && y < y0 + ch && (tp === T.TREE || tp === T.BERRY_BUSH)) {
            candTreeCost++;
          }
        }
      }
      // Reject overlap with any active planned project (residential or civic)
      return !this.overlapsAnyPlannedProject(x0, y0, cw, ch, 1, null, roster);
    };

    if (!hasZones) {
      // Unzoned baseline parity path: 2-pass outskirts scan around village hub
      for (let pass = 0; pass < 2 && !bestSite; pass++) {
        for (let gi = 0; gi < sizeGroups.length && !bestSite; gi++) {
          const group = sizeGroups[gi];
          for (let si = 0; si < group.length; si++) {
            const cw = group[si][0];
            const ch = group[si][1];
            const sizeBonus = (cw * ch >= 48 ? 14 : (cw === 6 ? 8 : 0));

            for (let y0 = 3; y0 <= this.h - ch - 4; y0 += 1) {
              for (let x0 = 3; x0 <= this.w - cw - 4; x0 += 1) {
                const midX = x0 + (cw >> 1);
                const midY = y0 + (ch >> 1);
                if (pass === 0 && this.isSameRiverBank && !this.isSameRiverBank(hubX, hubY, midX, midY)) {
                  continue;
                }
                const distHub = Math.abs(midX - hubX) + Math.abs(midY - hubY);
                if (pass === 0 && (distHub < 7 || distHub > 24)) continue;
                if (pass === 1 && (distHub < 5 || distHub > 34)) continue;

                if (!validateSite(x0, y0, cw, ch, pass !== 0, pass !== 0)) continue;

                // Ideal quiet outskirts distance ~11-15 tiles from hub
                const idealDistPen = Math.abs(distHub - 12) * 1.8;
                const sc = 100 - idealDistPen - candTreeCost * 1.6 - candYardOverlap * 6 + sizeBonus;
                if (sc > bestScore) {
                  bestScore = sc;
                  bestSite = { x0, y0, w: cw, h: ch };
                }
              }
            }
          }
        }
      }
    } else {
      // v2.8.12b: Full-map 3-tier zoned scan (Commons -> Unzoned outskirts -> Fallback)
      for (let tier = 0; tier < 3 && !bestSite; tier++) {
        for (let gi = 0; gi < sizeGroups.length && !bestSite; gi++) {
          const group = sizeGroups[gi];
          for (let si = 0; si < group.length; si++) {
            const cw = group[si][0];
            const ch = group[si][1];
            const sizeBonus = (cw * ch >= 48 ? 16 : (cw >= 6 ? 8 : 0));

            for (let y0 = 3; y0 <= this.h - ch - 4; y0 += 1) {
              for (let x0 = 3; x0 <= this.w - cw - 4; x0 += 1) {
                const midX = x0 + (cw >> 1);
                const midY = y0 + (ch >> 1);
                if (tier < 2 && this.isSameRiverBank && !this.isSameRiverBank(hubX, hubY, midX, midY)) {
                  continue;
                }

                const zFoot = this.scoreFootprintForZone(x0, y0, cw, ch, 'cemetery');
                if (tier === 0 && (zFoot.restricted || zFoot.commons <= 0)) continue;
                if (tier === 1 && zFoot.restricted) continue;

                if (!validateSite(x0, y0, cw, ch, tier === 2, true)) continue;

                const resCluster = this.scorePlotResourceCluster ? this.scorePlotResourceCluster(x0, y0, cw, ch) : null;
                const resPenalty = resCluster ? resCluster.score * 6 : 0;
                const distHub = Math.abs(midX - hubX) + Math.abs(midY - hubY);
                let sc;
                if (tier === 0) {
                  sc = 200 + zFoot.bonus - resPenalty - candTreeCost * 1.6 - candDirtRoad * 3 - distHub * 0.25 + sizeBonus;
                } else if (tier === 1) {
                  sc = 100 - Math.abs(distHub - 16) * 1.2 - resPenalty - candTreeCost * 1.6 - candDirtRoad * 3 + sizeBonus;
                } else {
                  sc = zFoot.bonus - resPenalty - candTreeCost * 1.6 - candDirtRoad * 3 - candYardOverlap * 12 - distHub * 0.5 + sizeBonus;
                }
                if (sc > bestScore) {
                  bestScore = sc;
                  bestSite = { x0, y0, w: cw, h: ch };
                }
              }
            }
          }
        }
      }
    }

    if (!bestSite) return null;

    const { x0, y0, w, h } = bestSite;

    // Clear cemetery turf & stamp cemeteryGrid (2 = 1-tile protected border, 1 = consecrated interior)
    for (let y = y0 - 1; y <= y0 + h; y++) {
      if (y < 0 || y >= this.h) continue;
      const rOff = y * this.w;
      for (let x = x0 - 1; x <= x0 + w; x++) {
        if (x < 0 || x >= this.w) continue;
        const inside = (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h);
        this.cemeteryGrid[rOff + x] = inside ? 1 : 2;
        if (inside) {
          const tp = this.grid[y][x].type;
          if (tp === T.TREE || tp === T.BERRY_BUSH || tp === T.ASH || tp === T.DIRT) {
            this.setTile(x, y, T.GRASS);
          }
          if (this.roadGrid) this.roadGrid[rOff + x] = 0;
          if (this.trafficGrid) this.trafficGrid[rOff + x] = 0;
        }
      }
    }

    // Pick cemetery entrance facing town hub & erect civic entrance TORCH_POST beside the gate!
    const midX = x0 + (w >> 1);
    const midY = y0 + (h >> 1);
    let entranceX = midX;
    let entranceY = y0 + h - 1;
    let lampX = x0 + w;
    let lampY = y0 + h - 1;

    if (Math.abs(hubX - midX) > Math.abs(hubY - midY)) {
      entranceX = hubX < midX ? x0 : (x0 + w - 1);
      entranceY = midY;
      lampX = hubX < midX ? (x0 - 1) : (x0 + w);
      lampY = Math.max(2, y0);
    } else {
      entranceX = midX;
      entranceY = hubY < midY ? y0 : (y0 + h - 1);
      lampX = Math.min(this.w - 3, x0 + w - 1);
      lampY = hubY < midY ? (y0 - 1) : (y0 + h);
    }

    // Place civic entrance TORCH_POST on an unobstructed border shoulder tile
    const lampCandidates = [
      [lampX, lampY],
      [entranceX + (entranceY === y0 || entranceY === y0 + h - 1 ? 1 : 0), entranceY + (entranceY === y0 ? -1 : (entranceY === y0 + h - 1 ? 1 : 1))],
      [x0, y0 - 1],
      [x0 + w - 1, y0 - 1],
      [x0, y0 + h],
      [x0 + w - 1, y0 + h]
    ];
    let placedLampX = -1;
    let placedLampY = -1;
    for (let li = 0; li < lampCandidates.length; li++) {
      const lx = lampCandidates[li][0];
      const ly = lampCandidates[li][1];
      if (!this.inBounds(lx, ly)) continue;
      if (lx === entranceX && ly === entranceY) continue;
      const ltp = this.grid[ly][lx].type;
      if (ltp === T.GRASS || ltp === T.DIRT || ltp === T.TREE || ltp === T.BERRY_BUSH) {
        this.setTile(lx, ly, T.TORCH_POST);
        const lt = this.grid[ly][lx];
        lt.isCivicLamp = true;
        lt.lampEstateId = 0;
        placedLampX = lx;
        placedLampY = ly;
        break;
      }
    }

    // Build ordered grave plot slots inside [x0+1 .. x0+w-2, y0+1 .. y0+h-2] (staggered rows first for clean cemetery aisles!)
    const slots = [];
    for (let passSlot = 0; passSlot < 2; passSlot++) {
      for (let sy = y0 + 1; sy <= y0 + h - 2; sy++) {
        for (let sx = x0 + 1; sx <= x0 + w - 2; sx++) {
          if (sx === entranceX && sy === entranceY) continue;
          const isPrimaryPlot = (((sx - x0) + (sy - y0)) & 1) === 0;
          if ((passSlot === 0 && isPrimaryPlot) || (passSlot === 1 && !isPrimaryPlot)) {
            slots.push({ x: sx, y: sy });
          }
        }
      }
    }

    this.cemetery = {
      exists: true,
      consecrated: true,
      x0,
      y0,
      w,
      h,
      cx: x0 + (w >> 1),
      cy: y0 + (h >> 1),
      minX: x0,
      maxX: x0 + w - 1,
      minY: y0,
      maxY: y0 + h - 1,
      entranceX,
      entranceY,
      lampX: placedLampX,
      lampY: placedLampY,
      consecratedDay: this.day,
      slots,
      voteSummary
    };
    this.stats.cemeteryConsecrated = 1;
    if (Sim.Meta) Sim.Meta.discover('wonder_cemetery', { world: this });
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x0, y0, x0 + w - 1, y0 + h - 1, false, 3);
    else this.terrainDirty = true;
    this.lightDirty = true;
    this.recalculateLightGrid();

    if (Sim.Logger) {
      Sim.Logger.record('ESTATE_EXPAND', `Clan consecrated ${w}x${h} Civic Cemetery at (${x0},${y0}) [for=${voteSummary ? voteSummary.forScore : '?'} vs against=${voteSummary ? voteSummary.againstScore : '?'}]`, {
        subtype: 'cemetery_consecrated',
        x0,
        y0,
        w,
        h,
        entrancePos: [entranceX, entranceY],
        lampPos: [placedLampX, placedLampY],
        capacity: slots.length,
        vote: voteSummary || null,
        pos: [entranceX, entranceY]
      }, this);
    }

    const emitLog = log || this.log;
    if (emitLog) {
      emitLog(
        `HALLOWED GROUND! Rattled by roadside graves, the clan consecrated a ${w}x${h} Civic Cemetery on the quiet outskirts at (${x0},${y0})!`,
        'life',
        { pos: [entranceX, entranceY] }
      );
    }
    return this.cemetery;
  },

  hasConsecratedCemetery() {
    const c = this.cemetery;
    if (!c) return false;
    if (c.exists === false || c.consecrated === false) return false;
    return Boolean(Array.isArray(c.slots) && c.slots.length > 0);
  },

  findOpenCemeterySlot() {
    if (!this.hasConsecratedCemetery()) return null;
    const T = Sim.CONFIG.TILES;
    for (let i = 0; i < this.cemetery.slots.length; i++) {
      const sl = this.cemetery.slots[i];
      if (!this.inBounds(sl.x, sl.y)) continue;
      const t = this.grid[sl.y][sl.x];
      if (!t || t.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(sl.x, sl.y)) || t.onFire || t.isIndoors) continue;
      if (t.type === T.GRASS || t.type === T.DIRT || t.type === T.ASH) {
        return { x: sl.x, y: sl.y };
      }
    }
    return null;
  },

  findHomesteadGraveSpot(estateId, actorX, actorY) {
    if (!estateId || estateId <= 0 || !this.lotEstateGrid) return null;
    const T = Sim.CONFIG.TILES;
    const est = this.getEstateById(estateId);
    const minY = Math.max(2, est ? est.minY - 3 : 2);
    const maxY = Math.min(this.h - 3, est ? est.maxY + 3 : this.h - 3);
    const minX = Math.max(2, est ? est.minX - 3 : 2);
    const maxX = Math.min(this.w - 3, est ? est.maxX + 3 : this.w - 3);

    let best = null;
    let bestScore = -9999;

    for (let y = minY; y <= maxY; y++) {
      const rOff = y * this.w;
      for (let x = minX; x <= maxX; x++) {
        const idx = rOff + x;
        if (this.lotEstateGrid[idx] !== estateId) continue;
        if (this.isTileInCemeteryZone(x, y, true)) continue;
        if (this.roadGrid && this.roadGrid[idx] > 0) continue;
        const t = this.grid[y][x];
        if (!t || t.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(x, y)) || t.isIndoors || t.onFire || (t.type !== T.GRASS && t.type !== T.DIRT)) continue;

        // Keep at least 2 Manhattan tiles clear of all doorways so family graves never rattle or block doors!
        let nearDoor = false;
        for (let dy = -2; dy <= 2 && !nearDoor; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > 2) continue;
            if (this.inBounds(x + dx, y + dy) && this.grid[y + dy][x + dx].type.isDoor) {
              nearDoor = true;
              break;
            }
          }
        }
        if (nearDoor) continue;

        const d = Math.abs(x - actorX) + Math.abs(y - actorY);
        const sc = 40 - d * 0.8;
        if (sc > bestScore) {
          bestScore = sc;
          best = { x, y };
        }
      }
    }
    return best;
  },

  findOutskirtsBurialSpot(actorX, actorY, npcs = null) {
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcsRef;
    this.updateClanCenters(roster);
    let best = null;
    let bestScore = -9999;
    const ubO = this.unlockedBounds || { minX: 0, maxX: this.w - 1, minY: 0, maxY: this.h - 1 };
    const oMinY = Math.max(2, (ubO.minY | 0) + 1);
    const oMaxY = Math.min(this.h - 2, (ubO.maxY | 0) - 1);
    const oMinX = Math.max(2, (ubO.minX | 0) + 1);
    const oMaxX = Math.min(this.w - 2, (ubO.maxX | 0) - 1);
    for (let pass = 0; pass < 2 && !best; pass++) {
      const minTownDist = pass === 0 ? 8 : 5;
      const maxTownDist = pass === 0 ? 18 : 26;
      for (let y = oMinY; y < oMaxY; y += 2) {
        const rOff = y * this.w;
        for (let x = oMinX; x < oMaxX; x += 2) {
          if (pass === 0 && this.isSameRiverBank && !this.isSameRiverBank(actorX, actorY, x, y)) continue;
          const idx = rOff + x;
          if (this.isTileInCemeteryZone(x, y, true)) continue;
          if (this.lotEstateGrid && this.lotEstateGrid[idx] > 0) continue;
          if (this.roadGrid && this.roadGrid[idx] > 0) continue;
          const t = this.grid[y][x];
          if (!t || t.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(x, y)) || t.isIndoors || t.onFire) continue;
          if (t.type !== T.GRASS && t.type !== T.DIRT && t.type !== T.ASH) continue;
          if (this.isTileInTavernZone && this.isTileInTavernZone(x, y, 2)) continue;
          if (this.isTileInMootHallZone && this.isTileInMootHallZone(x, y, 2, true)) continue;
          if (this.isTileInCultivatorPlotZone && this.isTileInCultivatorPlotZone(x, y, 2)) continue;
          let nearDoor = false;
          for (let dy = -2; dy <= 2 && !nearDoor; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              if (Math.abs(dx) + Math.abs(dy) > 2) continue;
              if (this.inBounds(x + dx, y + dy) && this.grid[y + dy][x + dx].type.isDoor) {
                nearDoor = true;
                break;
              }
            }
          }
          if (nearDoor) continue;
          const townD = this.minDistToClanTown(x, y, roster);
          if (this._clanCenterCount > 0 && (townD < minTownDist || townD > maxTownDist)) continue;
          const walkD = Math.abs(x - actorX) + Math.abs(y - actorY);
          const sc = 32 - Math.abs(townD - 12) * 1.4 - walkD * 0.45;
          if (sc > bestScore) {
            bestScore = sc;
            best = { x, y };
          }
        }
      }
    }
    return best;
  },

  findPariahFringeSpot(actorX, actorY, npcs = null) {
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcsRef;
    this.updateClanCenters(roster);

    let best = null;
    let bestScore = -9999;

    const ubP = this.unlockedBounds || { minX: 0, maxX: this.w - 1, minY: 0, maxY: this.h - 1 };
    const pMinY = Math.max(2, (ubP.minY | 0) + 1);
    const pMaxY = Math.min(this.h - 2, (ubP.maxY | 0) - 1);
    const pMinX = Math.max(2, (ubP.minX | 0) + 1);
    const pMaxX = Math.min(this.w - 2, (ubP.maxX | 0) - 1);
    for (let pass = 0; pass < 2 && !best; pass++) {
      const minTownDist = pass === 0 ? 15 : 11;
      for (let y = pMinY; y < pMaxY; y += 2) {
        const rOff = y * this.w;
        for (let x = pMinX; x < pMaxX; x += 2) {
          if (pass === 0 && this.isSameRiverBank && !this.isSameRiverBank(actorX, actorY, x, y)) continue;
          const idx = rOff + x;
          if (this.isTileInCemeteryZone(x, y, true)) continue;
          if (this.lotEstateGrid && this.lotEstateGrid[idx] > 0) continue;
          if (this.roadGrid && this.roadGrid[idx] > 0) continue;
          const t = this.grid[y][x];
          if (!t || t.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(x, y)) || t.isIndoors || t.onFire) continue;
          if (t.type !== T.GRASS && t.type !== T.DIRT && t.type !== T.ASH) continue;

          const townD = this.minDistToClanTown(x, y, roster);
          if (townD < minTownDist && this._clanCenterCount > 0) continue;

          const walkD = Math.abs(x - actorX) + Math.abs(y - actorY);
          const sc = Math.min(26, townD) * 1.6 - walkD * 0.65;
          if (sc > bestScore) {
            bestScore = sc;
            best = { x, y };
          }
        }
      }
    }
    return best;
  },

  roomHasOccupiedMorgueSlab(roomId) {
    if (!roomId || roomId <= 0 || !this._morgueSlabs || this._morgueSlabs.length === 0) return false;
    const T = Sim.CONFIG.TILES;
    for (let i = 0; i < this._morgueSlabs.length; i++) {
      const sl = this._morgueSlabs[i];
      if (!this.inBounds(sl.x, sl.y)) continue;
      const t = this.grid[sl.y][sl.x];
      if (t && t.type === T.MORGUE_SLAB && t.isIndoors && t.roomId === roomId && t.morgueBody) return true;
    }
    return false;
  },

  roomHasUnburiedCorpse(roomId) {
    return Boolean(this.getUnburiedCorpseInRoom(roomId));
  },

  getUnburiedCorpseInRoom(roomId) {
    if (!roomId || roomId <= 0 || !this.crimeScenes || this.crimeScenes.length === 0) return null;
    for (let i = 0; i < this.crimeScenes.length; i++) {
      const cs = this.crimeScenes[i];
      if (!cs || cs.bodyRemoved || cs.hiddenByGuest) continue;
      if (this.honoredNames && this.honoredNames[cs.victimName]) continue;
      if (!this.inBounds(cs.x, cs.y)) continue;
      const t = this.grid[cs.y][cs.x];
      if (t && t.isIndoors && t.roomId === roomId) return cs;
    }
    return null;
  },

  getBloodiedCorpseInRoom(roomId) {
    if (!roomId || roomId <= 0 || !this.crimeScenes || this.crimeScenes.length === 0) return null;
    for (let i = 0; i < this.crimeScenes.length; i++) {
      const cs = this.crimeScenes[i];
      if (!cs || cs.scrubbed || cs.hiddenByGuest) continue;
      if (cs.isNaturalCorpse || cs.woundType === 'poison') {
        if (cs.bodyRemoved || (cs.bloodLevel || 0) <= 0.05) continue;
      } else if (cs.bodyRemoved || (this.honoredNames && this.honoredNames[cs.victimName])) {
        if ((cs.bloodLevel || 0) <= 0.14) continue;
      }
      if (!this.inBounds(cs.x, cs.y)) continue;
      const t = this.grid[cs.y][cs.x];
      if (t && t.isIndoors && t.roomId === roomId) return cs;
    }
    return null;
  },

  roomHasBloodiedCorpse(roomId) {
    return Boolean(this.getBloodiedCorpseInRoom(roomId));
  },

  // v2.8.4a: Auto-scrub Moot Hall doorway & interior bloodstains when a Council or Tribunal session opens
  scrubMootHallBloodstains() {
    if (!this.mootHall || !this.crimeScenes || this.crimeScenes.length === 0) return 0;
    const mootRoomId = this.mootHall.roomId || 0;
    const doorX = this.mootHall.doorX;
    const doorY = this.mootHall.doorY;
    const est = (this.mootEstateId > 0 && this.getEstateById) ? this.getEstateById(this.mootEstateId) : null;
    let scrubbed = 0;
    for (let i = 0; i < this.crimeScenes.length; i++) {
      const cs = this.crimeScenes[i];
      if (!cs) continue;
      if (!this.inBounds(cs.x, cs.y)) continue;
      const t = this.grid[cs.y][cs.x];
      const inMootRoom = Boolean(mootRoomId > 0 && t && t.isIndoors && t.roomId === mootRoomId);
      const inMootEst = Boolean(est && cs.x >= est.minX && cs.x <= est.maxX && cs.y >= est.minY && cs.y <= est.maxY);
      const onMootThreshold = Boolean(doorX >= 0 && doorY >= 0 && cs.x === doorX && Math.abs(cs.y - doorY) <= 1);
      if (!inMootRoom && !inMootEst && !onMootThreshold) continue;
      if (!cs.scrubbed || (cs.bloodLevel || 0) > 0) {
        cs.bloodLevel = 0;
        cs.scrubbed = true;
        scrubbed++;
      }
      if (t && t.crimeScene === cs && (cs.bodyRemoved || cs.custodyStage === 'buried' || cs.isNaturalCorpse)) {
        t.crimeScene = null;
      }
    }
    return scrubbed;
  },

  estateHasBloodiedCorpse(estateId) {
    if (!estateId || estateId <= 0) return false;
    const est = this.getEstateById ? this.getEstateById(estateId) : null;
    if (!est || !est.roomIds) return false;
    for (let i = 0; i < est.roomIds.length; i++) {
      if (this.roomHasBloodiedCorpse(est.roomIds[i])) return true;
    }
    return false;
  },

  estateHasUnburiedCorpse(estateId) {
    if (!estateId || estateId <= 0) return false;
    const est = this.getEstateById ? this.getEstateById(estateId) : null;
    if (!est || !est.roomIds) return false;
    for (let i = 0; i < est.roomIds.length; i++) {
      if (this.roomHasUnburiedCorpse(est.roomIds[i])) return true;
    }
    return false;
  },

  getRoomLitHearth(roomId) {
    if (!roomId || roomId <= 0) return null;
    const rm = this.getRoomById ? this.getRoomById(roomId) : null;
    if (!rm) return null;
    const T = Sim.CONFIG.TILES;
    for (let y = rm.minY; y <= rm.maxY; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const t = row[x];
        if (!t || !t.isIndoors || t.roomId !== roomId || t.type !== T.HEARTH || t.onFire) continue;
        return {
          x,
          y,
          tile: t,
          isLit: Boolean(this.isFireLit ? this.isFireLit(t) : (t.fuel || 0) > 0)
        };
      }
    }
    return null;
  },

  findOpenIndoorFloorTile(roomId, prefX = -1, prefY = -1, npcs = null, excludeNpcId = 0) {
    if (!roomId || roomId <= 0) return null;
    const rm = this.getRoomById ? this.getRoomById(roomId) : null;
    if (!rm) return null;
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcsRef || [];
    let bestX = -1;
    let bestY = -1;
    let bestScore = -9999;

    for (let y = rm.minY; y <= rm.maxY; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const t = row[x];
        if (!t || !t.isIndoors || t.roomId !== roomId || t.onFire) continue;
        const tp = t.type;
        if (!tp || !tp.walkable) continue;
        if (Sim.isAnyDoorTile(tp) || tp === T.LOFT_STAIRS || tp === T.HEARTH || tp === T.BED) continue;
        if (Sim.isForbiddenSleepTile && Sim.isForbiddenSleepTile(tp)) continue;

        let occupied = false;
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || !o.alive || o.isOffMap || o.inLodging || o.id === excludeNpcId) continue;
          if (o.x === x && o.y === y) { occupied = true; break; }
        }

        let sc = occupied ? 0 : 40;
        if (prefX >= 0 && prefY >= 0) {
          const cheb = Math.max(Math.abs(x - prefX), Math.abs(y - prefY));
          if (cheb >= 1 && cheb <= 2) sc += 22;
          else if (cheb === 3) sc += 8;
          else sc -= cheb * 1.5;
        }
        if (this.isAdjacentToAnyDoor && this.isAdjacentToAnyDoor(x, y)) sc -= 12;
        sc += ((excludeNpcId * 7 + x * 3 + y * 5) % 5) * 0.4;
        if (sc > bestScore) {
          bestScore = sc;
          bestX = x;
          bestY = y;
        }
      }
    }
    return bestX >= 0 ? { x: bestX, y: bestY } : null;
  }
  });
})();
