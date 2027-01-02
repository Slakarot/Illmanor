window.Sim = window.Sim || {};
// Sim.NPC prototype module: Estate Renovations, Ledger Desks, Blacksmith, Bodyguard, Cultivator, Sleuth & Alchemist
(() => {
  const { DIRS_4, DIRS_8 } = Sim.NPCHelpers;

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

    // Validate an interior hearth slot: solid north wall directly above, walkable front floor, bed-clear, reachable stand tile.
    isValidHearthBuildSpot(world, hx, hy) {
      if (!world || !world.inBounds(hx, hy)) return false;
      if (world.isValidNorthWallHearthSpot && !world.isValidNorthWallHearthSpot(hx, hy, false)) return false;
      if (!this.canPlaceInteriorPropAt(world, hx, hy, true)) return false;
      if (world.hasTileTypeWithinChebyshev && world.hasTileTypeWithinChebyshev(hx, hy, Sim.CONFIG.TILES.BED, 1)) return false;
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
                if (world.isTileUnlocked && !world.isTileUnlocked(gx, gy)) {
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
      if (world.markTerrainDirtyRect) world.markTerrainDirtyRect(est.minX, est.minY, est.maxX, est.maxY, false, 3);
      else world.terrainDirty = true;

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
      if (world.evaluateCivicMilestones) world.evaluateCivicMilestones(npcs, emitLog);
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
                // v2.9.6: Prefer wall-hugging slots with 1-tile hearth clearance & multi-room distribution
                let minBedD = 6;
                for (let bi = 0; bi < roomBeds.length; bi++) {
                  const bd = Math.abs(roomBeds[bi][0] - x) + Math.abs(roomBeds[bi][1] - y);
                  if (bd < minBedD) minBedD = bd;
                }
                const adjWallsL = world.countAdjacentWalls ? world.countAdjacentWalls(x, y) : 0;
                let nearHearthL = false;
                for (let hk = 0; hk < 4; hk++) {
                  const hx = x + DIRS_4[hk][0];
                  const hy = y + DIRS_4[hk][1];
                  if (world.inBounds(hx, hy) && world.grid[hy][hx].type === T.HEARTH) { nearHearthL = true; break; }
                }
                const spreadL = world.getRoomFurnitureSpreadScore ? world.getRoomFurnitureSpreadScore(rm.id, x, y) : 0;
                const cSc = minBedD * 6 + (adjWallsL >= 1 ? 10 : -4) + (nearHearthL ? -10 : 8) + spreadL;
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
            sc -= (sameDiscCount + otherDiscCount) * 5;
            if (est.roomIds.length > 1) {
              for (let dyD = -1; dyD <= 1; dyD++) {
                const dny = rm.minY + dyD;
                for (let dxD = rm.minX - 1; dxD <= rm.maxX + 1; dxD++) {
                  if (!world.inBounds(dxD, dny)) continue;
                  const dtD = world.grid[dny][dxD];
                  if (dtD && Sim.isAnyDoorTile(dtD.type) && dtD.doorRoomId === rm.id && dtD.doorRoomIdB === 0) {
                    sc -= 6;
                    dyD = 99;
                    break;
                  }
                }
              }
            }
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
      // v2.9.5: Town-wide cap of 1 per unique specialist ledger desk — reclaim existing instead of building duplicates
      const existingUnique = world.findExistingUniqueStation ? world.findExistingUniqueStation(targetTileType) : null;
      if (existingUnique && existingUnique.tile) {
        const et = existingUnique.tile;
        if (!et.ledgerOwnerId || !world.isSpecialistPropOwnerActive || !world.isSpecialistPropOwnerActive(targetTileType, et.ledgerOwnerId)) {
          et.ledgerOwnerId = this.id;
        }
        et.ledgerAuthorId = this.id;
        et.ledgerAuthorName = this.name;
        this._ledgerCraftPool = { role: '', stone: 0, wood: 0 };
        this.clearWorkErrand('eureka_ledger');
        return false;
      }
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

    findSmithyWorkshopSlot(world, slotKind) {
      if (!world || !Array.isArray(world.industrialWorkshops) || world.industrialWorkshops.length === 0) return null;
      const T = Sim.CONFIG.TILES;
      const list = world.industrialWorkshops;
      for (let i = 0; i < list.length; i++) {
        const ws = list[i];
        if (!ws || (ws.kind !== 'smithy' && ws.kind !== 'foundry')) continue;
        const cands = slotKind === 'anvil'
          ? (ws.w >= 4 ? [[ws.x0 + 2, ws.y0 + 1], [ws.x0, ws.y0 + 2], [ws.x0 + ws.w - 1, ws.y0 + 2]] : [[ws.x0, ws.y0 + 2], [ws.x0 + ws.w - 1, ws.y0 + 2]])
          : (slotKind === 'armory'
            ? [[ws.x0, ws.y0 + 2], [ws.x0 + ws.w - 1, ws.y0 + 2]]
            : [[ws.x0 + ws.w - 1, ws.y0 + 2], [ws.x0, ws.y0 + 2]]);
        for (let ci = 0; ci < cands.length; ci++) {
          const sx = cands[ci][0];
          const sy = cands[ci][1];
          if (!world.inBounds(sx, sy)) continue;
          if (world.isTileUnlocked && !world.isTileUnlocked(sx, sy)) continue;
          const st = world.grid[sy][sx];
          if (!st || st.onFire) continue;
          if (st.type === T.STONE_FLOOR || st.type === T.GRASS || st.type === T.DIRT || st.type === T.COBBLE_ROAD) {
            return { x: sx, y: sy, wsId: ws.id, wsKind: ws.kind };
          }
        }
      }
      return null;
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
        const ubY = world.unlockedBounds || { minX: 1, minY: 1, maxX: world.w - 1, maxY: world.h - 1 };
        const fyMin = Math.max(1, ubY.minY | 0);
        const fyMax = Math.min(world.h - 1, ubY.maxY | 0);
        const fxMin = Math.max(1, ubY.minX | 0);
        const fxMax = Math.min(world.w - 1, ubY.maxX | 0);
        for (let fy = fyMin; fy < fyMax; fy++) {
          const rOff = fy * world.w;
          for (let fx = fxMin; fx < fxMax; fx++) {
            const d = Math.abs(fx - cx) + Math.abs(fy - cy);
            if (d < 2) continue;
            const ft = world.grid[fy][fx];
            if (!ft || ft.frontierLocked || ft.isIndoors || ft.onFire) continue;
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

      const bloomery = this.findBlacksmithStation(world, T.BLOOMERY, 36) || (world.findExistingUniqueStation && world.findExistingUniqueStation(T.BLOOMERY));
      const anvil = this.findBlacksmithStation(world, T.ANVIL, 36) || (world.findExistingUniqueStation && world.findExistingUniqueStation(T.ANVIL));
      const armory = this.findBlacksmithStation(world, T.ARMORY_RACK, 36);
      const forgeLedger = this.findBlacksmithStation(world, T.FORGE_LEDGER, 36) || (world.findExistingUniqueStation && world.findExistingUniqueStation(T.FORGE_LEDGER));
      // v2.9.5: Reclaim unowned/orphaned existing unique Blacksmith stations so town cap stays strictly 1
      if (bloomery && bloomery.tile && (!bloomery.tile.forgeOwnerId || (world.isSpecialistPropOwnerActive && !world.isSpecialistPropOwnerActive(T.BLOOMERY, bloomery.tile.forgeOwnerId)))) {
        bloomery.tile.forgeOwnerId = this.id;
      }
      if (anvil && anvil.tile && (!anvil.tile.forgeOwnerId || (world.isSpecialistPropOwnerActive && !world.isSpecialistPropOwnerActive(T.ANVIL, anvil.tile.forgeOwnerId)))) {
        anvil.tile.forgeOwnerId = this.id;
      }
      if (forgeLedger && forgeLedger.tile && (!forgeLedger.tile.forgeOwnerId || (world.isSpecialistPropOwnerActive && !world.isSpecialistPropOwnerActive(T.FORGE_LEDGER, forgeLedger.tile.forgeOwnerId)))) {
        forgeLedger.tile.forgeOwnerId = this.id;
        forgeLedger.tile.ledgerOwnerId = this.id;
      }
      if (!forgeLedger && this.homeRoomId > 0 && this.tryRelocateOrphanedProp(world, [T.FORGE_LEDGER], null, 1, 2, emitLog)) {
        return true;
      }

      const bloomStock = bloomery ? ensureStock(bloomery.tile) : null;
      const anvilStock = anvil ? ensureStock(anvil.tile) : null;
      const availIngots = (this.inventory.ingot || 0) + (bloomStock ? (bloomStock.ingot || 0) : 0) + (anvilStock ? (anvilStock.ingot || 0) : 0);

      // 1. Construct Basic 4x3 Blacksmith's Smithy workshop in Craft Zone (unzoned fallback; bare bloomery if no 4x3 fits)
      if (!bloomery) {
        const curZonedCount = world._zonedTileCount | 0;
        if (this._smithyLastZonedCount !== curZonedCount) {
          this._smithyLastZonedCount = curZonedCount;
          this._smithyPlanRetryTick = 0;
        }
        let smithySite = null;
        const cachedSmithy = this._smithySite;
        if (cachedSmithy && cachedSmithy.kind === 'smithy' &&
            (world.tickCount - (cachedSmithy.plannedTick || 0)) < 240 &&
            (!world.isFootprintClear || world.isFootprintClear(cachedSmithy.x0, cachedSmithy.y0, cachedSmithy.w, cachedSmithy.h, { alleyPad: 1, allowTreesAndBushes: true, npcs }))) {
          smithySite = cachedSmithy;
        } else if (world.tickCount >= (this._smithyPlanRetryTick || 0) &&
                   world.planIndustrialWorkshopSite && world.completeIndustrialWorkshop) {
          smithySite = world.planIndustrialWorkshopSite('smithy', npcs, this);
          if (smithySite) {
            smithySite.plannedTick = world.tickCount;
            this._smithySite = smithySite;
          } else {
            if (world.logTaskBlocked) {
              world.logTaskBlocked(
                this,
                "stake Blacksmith's Smithy",
                world._lastWsPlanFailReason || 'no_site',
                world._lastWsPlanFailDetail || 'no valid footprint in Craft zone',
                [this.x, this.y]
              );
            }
            this._smithySite = null;
            this._smithyPlanRetryTick = world.tickCount + 180;
          }
        }
        if (smithySite) {
          if ((this.inventory.stone || 0) < 4) {
            if (needsPreHaulMealBreak()) return true;
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 4 - (this.inventory.stone || 0), 24)) return true;
            freeSlotForForge({ stone: 1, wood: 1 });
            if (this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for Smithy workshop', emitLog, false, 36)) return true;
            if (world.logTaskBlocked) world.logTaskBlocked(this, "build Blacksmith's Smithy", 'no_materials', 'missing stone for Smithy', [smithySite.cx, smithySite.cy]);
            return false;
          }
          if ((this.inventory.wood || 0) < 2) {
            if (needsPreHaulMealBreak()) return true;
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2 - (this.inventory.wood || 0), 24)) return true;
            freeSlotForForge({ stone: 1, wood: 1 });
            if (this.seekAndHarvest(world, T.TREE, 'Cutting timber for Smithy roof', emitLog, false, 36)) return true;
            if (world.logTaskBlocked) world.logTaskBlocked(this, "build Blacksmith's Smithy", 'no_materials', 'missing wood for Smithy', [smithySite.cx, smithySite.cy]);
            return false;
          }
          if (Math.abs(smithySite.cx - this.x) + Math.abs(smithySite.cy - this.y) <= 2) {
            this.inventory.stone -= 4;
            this.inventory.wood -= 2;
            world.completeIndustrialWorkshop('smithy', smithySite.x0, smithySite.y0, this, emitLog);
            this._smithySite = null;
            this._smithyPlanRetryTick = 0;
            this.action = "Built Blacksmith's Smithy!";
            this.say('My smithy is raised—time to forge iron for the valley!', 'eureka', true);
            this._didStationaryWork = true;
            this.moveCooldown = 5;
            return true;
          }
          if (this.moveAdjacentTo(world, smithySite.cx, smithySite.cy) || this.moveToward(world, smithySite.cx, smithySite.cy)) {
            this.action = 'Heading to Craft Zone to build Smithy';
            return true;
          }
          this._smithySite = null;
          this._smithyPlanRetryTick = world.tickCount + 180;
          return false;
        }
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
            if (world.markInstitutionEstablished) world.markInstitutionEstablished('blacksmith', ySpot.x, ySpot.y);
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
        const ySpot = this.findSmithyWorkshopSlot(world, 'anvil') || this.findOutdoorForgeYardSpot(world, 6);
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
            at.forgeEstateId = ySpot.wsId > 0 ? 0 : myEstId;
            if (ySpot.wsId > 0) { at.industrialWorkshopId = ySpot.wsId; at.industrialWorkshopKind = ySpot.wsKind; }
            if (world.markInstitutionEstablished) world.markInstitutionEstablished('blacksmith', ySpot.x, ySpot.y);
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
        const ySpot = this.findSmithyWorkshopSlot(world, 'armory') || this.findOutdoorForgeYardSpot(world, 6);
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
            ar.forgeEstateId = ySpot.wsId > 0 ? 0 : myEstId;
            if (ySpot.wsId > 0) { ar.industrialWorkshopId = ySpot.wsId; ar.industrialWorkshopKind = ySpot.wsKind; }
            if (world.markInstitutionEstablished) world.markInstitutionEstablished('blacksmith', ySpot.x, ySpot.y);
            if (ar.armory) { ar.armory.ownerId = this.id; ar.armory.estateId = ySpot.wsId > 0 ? 0 : myEstId; }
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
        bt.smeltProgress = (bt.smeltProgress || 0) + (4 * wsMult * whetMult) + (this.specialGuestId === 'stony_tark' ? 4 : 0);
        if (bt.smeltProgress >= smeltReq) {
          bt.smeltProgress = 0;
          if (!(this.specialGuestId === 'andrew_bonfire' && Math.random() < 0.50)) {
            consumeForgeRes(bloomStock, null, 'ore', 2);
          }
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
            if (!(this.specialGuestId === 'andrew_bonfire' && Math.random() < 0.50)) {
              consumeForgeRes(anvilStock, bloomStock, 'ingot', 1);
            }
            consumeForgeRes(anvilStock, bloomStock, 'wood', 1);
            if (myToolRank < 3) {
              this.tool = 'iron_axe';
              if (this.specialGuestId === 'andrew_bonfire') this.hasMasterworkTool = true;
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
            if (!(this.specialGuestId === 'andrew_bonfire' && Math.random() < 0.50)) {
              consumeForgeRes(anvilStock, bloomStock, 'ingot', 2);
            }
            consumeForgeRes(anvilStock, bloomStock, 'wood', 1);
            if (this.specialGuestId === 'andrew_bonfire') this.hasMasterworkTool = true;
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

      // 6. Craft FORGE_LEDGER (prefer dedicated Smithy workshop slot; fallback to home indoor / annex / yard)
      if (!forgeLedger) {
        const smithyLedgerSlot = this.findSmithyWorkshopSlot(world, 'ledger');
        const est = (this.homeRoomId > 0 && myEstId > 0 && world.getEstateById) ? world.getEstateById(myEstId) : null;
        const indoorFSpot = (!smithyLedgerSlot && est) ? this.findEstateLedgerFloorSpot(world, est, 'Blacksmith') : null;
        if (!smithyLedgerSlot && est && !indoorFSpot && this.tryAnnexWorkshopForMissingStation(world, npcs, emitLog)) return true;
        const fSpot = smithyLedgerSlot || indoorFSpot || this.findOutdoorForgeYardSpot(world, 8);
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
            const wsEstId = fSpot.wsId > 0 ? 0 : myEstId;
            lt.ledgerDiscipline = 'Blacksmith';
            lt.ledgerAuthorId = this.id;
            lt.ledgerAuthorName = this.name;
            lt.ledgerEstateId = wsEstId;
            lt.forgeOwnerId = this.id;
            lt.forgeEstateId = wsEstId;
            if (fSpot.wsId > 0) { lt.industrialWorkshopId = fSpot.wsId; lt.industrialWorkshopKind = fSpot.wsKind; }
            if (world.markInstitutionEstablished) world.markInstitutionEstablished('blacksmith', fSpot.x, fSpot.y);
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
          this.smithyAffinity = Math.min(10, (this.smithyAffinity || 0) + 1);
          this.action = 'Equipped Iron Blade from Armory';
        } else if (canGetAxe) {
          ar.ironAxes--;
          this.tool = 'iron_axe';
          this.smithyAffinity = Math.min(10, (this.smithyAffinity || 0) + 1);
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
      if (tendCrop && ((this.getActiveTaskCommit && this.getActiveTaskCommit(world) === 'tend_crop') ||
          world.tickCount % 5 === 0 || world.grid[tendCrop.y][tendCrop.x].untendedTicks > 20)) {
        const d = Math.abs(tendCrop.x - this.x) + Math.abs(tendCrop.y - this.y);
        if (d <= 1) {
          const ct = world.grid[tendCrop.y][tendCrop.x];
          ct.cropStage = Math.min(1.0, (ct.cropStage || 0) + 0.14);
          ct.untendedTicks = 0;
          if (this.clearTaskCommit) this.clearTaskCommit('tend_crop');
          this.action = 'Tending cultivated crop furrows';
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
        if (this.moveToward(world, tendCrop.x, tendCrop.y)) {
          if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'tend_crop', 40);
          this.action = 'Tending cultivated crop furrows';
          return true;
        }
        if (this.clearTaskCommit) this.clearTaskCommit('tend_crop');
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
        if (lt && lt.storage && (lt.type === T.STONE_GRANARY || lt.type === T.WOOD_CRATE || lt.type === T.GRAIN_SILO || lt.type === T.STOREHOUSE) &&
            !lt.onFire && world.getStorageUsed(lt.storage) < lt.type.cap) {
          larder = { x: this._errandTx, y: this._errandTy };
        }
      }
      if (!larder && invGrain >= 1 && T.GRAIN_SILO) {
        larder = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.GRAIN_SILO) return false;
          if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
          return world.getStorageUsed(tile.storage) < tile.type.cap;
        }, 96);
      }
      if (!larder && myEstId > 0) {
        const candLarder = this._findEstateLarderSpotForDeposit(world, myEstId);
        // v2.9.6h: Avoid piling endless grain inside one private larder — spill surplus (>= 16) to communal stores!
        if (candLarder) {
          const lt = world.grid[candLarder.y] && world.grid[candLarder.y][candLarder.x];
          const lGrain = (lt && lt.storage && lt.storage.grain) || 0;
          if (!(invGrain >= 1 && invMeat === 0 && invLeather === 0 && lGrain >= 16)) {
            larder = candLarder;
          }
        }
      }
      if (!larder && this.isCommonfolk) {
        // Commonfolk hunters deposit smokedMeat & curedLeather into outdoor communal stores accessible to Main Cast & Blacksmiths!
        larder = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.isIndoors || (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE && tile.type !== T.GRAIN_SILO && tile.type !== T.STOREHOUSE)) return false;
          if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
          return world.getStorageUsed(tile.storage) < tile.type.cap;
        }, 72);
      }
      if (!larder) {
        larder = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE && tile.type !== T.GRAIN_SILO && tile.type !== T.STOREHOUSE) return false;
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
        // v2.9.6h: Never privatize communal outdoor stores (GRAIN_SILO, STOREHOUSE, SMOKEHOUSE, outdoor granaries/crates)
        const isCommunalStore = tile.type === T.GRAIN_SILO || tile.type === T.STOREHOUSE || tile.type === T.SMOKEHOUSE || !tile.isIndoors;
        if (isCommunalStore) {
          st.ownerId = 0;
          st.estateId = 0;
        } else {
          if (!st.ownerId) st.ownerId = this.id;
          if (!st.estateId && tile.roomId > 0 && world.getEstateIdForRoom) {
            st.estateId = world.getEstateIdForRoom(tile.roomId);
          } else if (!st.estateId && myEstId > 0) {
            st.estateId = myEstId;
          }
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

      const stampAlchemyOwner = (tile, tp, sx = -1, sy = -1) => {
        tile.alchemyOwnerId = this.id;
        tile.alchemyOwnerName = this.name;
        tile.alchemyEstateId = myEstId;
        if ((tp === T.ALCHEMY_LEDGER || tp === T.ALEMBIC) && world.markInstitutionEstablished) {
          world.markInstitutionEstablished('alchemist', sx, sy);
        }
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
          stampAlchemyOwner(world.grid[spot.y][spot.x], tp, spot.x, spot.y);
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

      // 1. Build missing apothecary stations (v2.9.5: town-wide cap of 1 per unique station!)
      const existingAlembicGlobal = (!alembic && world.findExistingUniqueStation) ? world.findExistingUniqueStation(T.ALEMBIC) : null;
      if (existingAlembicGlobal && existingAlembicGlobal.tile) {
        if (!existingAlembicGlobal.tile.alchemyOwnerId || (world.isSpecialistPropOwnerActive && !world.isSpecialistPropOwnerActive(T.ALEMBIC, existingAlembicGlobal.tile.alchemyOwnerId))) {
          existingAlembicGlobal.tile.alchemyOwnerId = this.id;
        }
        alembic = existingAlembicGlobal;
      }
      const existingAlchLedgerGlobal = (!ledger && world.findExistingUniqueStation) ? world.findExistingUniqueStation(T.ALCHEMY_LEDGER) : null;
      if (existingAlchLedgerGlobal && existingAlchLedgerGlobal.tile) {
        if (!existingAlchLedgerGlobal.tile.alchemyOwnerId || (world.isSpecialistPropOwnerActive && !world.isSpecialistPropOwnerActive(T.ALCHEMY_LEDGER, existingAlchLedgerGlobal.tile.alchemyOwnerId))) {
          existingAlchLedgerGlobal.tile.alchemyOwnerId = this.id;
          existingAlchLedgerGlobal.tile.ledgerOwnerId = this.id;
        }
        ledger = existingAlchLedgerGlobal;
      }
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
                stampAlchemyOwner(world.grid[spot.y][spot.x], T.ALEMBIC, spot.x, spot.y);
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
                if (this.specialGuestId === 'perry_celsius' && targetKind !== 'quenchFlask') {
                  doseGain += 1;
                }
                if (this.specialGuestId === 'veruses_panes' && targetKind !== 'quenchFlask') {
                  world._halfBloodPotencyUntil = world.tickCount + 2520;
                  if (Math.random() < 0.30) this.inventory.herbs = (this.inventory.herbs || 0) + 1;
                }
                if (this.specialGuestId === 'wilt_blanco' && targetKind !== 'quenchFlask') {
                  world._blueSkyPotencyUntil = world.tickCount + 2520;
                }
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

    // v3.5.2: Shared daily office shift at the Grand Guildhall desk for all 4 seated sector managers
    stepSectorManagerOfficeShift(world, npcs, log = null, sector = '') {
      if (!world || !sector || !world.guildhall || !world.guildhall.desks) return false;
      const desk = world.guildhall.desks[sector];
      if (!desk) return false;
      if (!world.sectorManagers || world.sectorManagers[sector] !== this.id) return false;
      if (this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.isCondemned) return false;
      if (this.warmingUpIndoors || this.combatTargetId > 0 || this.carryingCorpse) return false;
      if (this.hunger < 32 || this.warmth < 34) return false;
      if (world.hour < 6.5 || world.hour >= 19.5) return false;
      if ((this._guildOfficeShiftTicks || 0) <= 0 && world.tickCount < (this._guildOfficeNextTick || 0)) {
        return false;
      }

      const emitLog = typeof log === 'function' ? log : world.log;
      const label = sector === 'food'
        ? 'Auditing food rations'
        : (sector === 'culture'
          ? 'Planning village festivities'
          : (sector === 'security' ? 'Reviewing Watch patrol logs' : 'Reviewing material ledgers'));
      const tx = (desk.chairX !== undefined && desk.chairX >= 0) ? desk.chairX : desk.x;
      const ty = (desk.chairY !== undefined && desk.chairY >= 0) ? desk.chairY : desk.y;
      const atChair = (this.x === tx && this.y === ty);
      const nearDesk = Math.max(Math.abs(desk.x - this.x), Math.abs(desk.y - this.y)) <= 1;

      if (atChair || nearDesk) {
        this.facingX = 0;
        this.facingY = desk.faceDir || -1;
        this._guildOfficeShiftTicks = (this._guildOfficeShiftTicks || 0) + 4;
        this.action = label;
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        if (this._guildOfficeShiftTicks >= 48) {
          this._guildOfficeShiftTicks = 0;
          this._guildOfficeNextTick = world.tickCount + 340 + ((this.id * 37) % 80);
          if (world.evaluateSectorDirectives) world.evaluateSectorDirectives(npcs, emitLog, sector);
        }
        return true;
      }
      if (this.moveToward(world, tx, ty) || this.moveAdjacentTo(world, desk.x, desk.y)) {
        this.action = 'Heading to Guildhall desk';
        return true;
      }
      this._guildOfficeNextTick = world.tickCount + 120;
      return false;
    },

    // v3.4.0 / v3.5.2: Dedicated Foreman calling — Guildhall desk shifts, patrols depots, yards & active civic sites
    stepForemanDuty(world, npcs, log = null) {
      if (!world || this.calling !== 'Foreman' || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.isCondemned) return false;
      const emitLog = typeof log === 'function' ? log : world.log;
      if (world.directives && world.directives.industry &&
          (!world.directives.industry.task || world.tickCount >= (world.directives.industry.expiresAt || 0)) &&
          world.evaluateSectorDirectives) {
        world.evaluateSectorDirectives(npcs, emitLog, 'industry');
      }
      if (this.stepSectorManagerOfficeShift(world, npcs, emitLog, 'industry')) return true;

      // Covetous Foreman may skim 1 material/ration from a non-home depot (throttled ~600t)
      if (this.hasTrait('covetous') && world.tickCount >= (this._foremanSkimCdUntil || 0) && this.freeCarrySpace && this.freeCarrySpace() >= 1) {
        const stores = world._storageTiles || [];
        const myEst = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
        for (let si = 0; si < stores.length; si++) {
          const ref = stores[si];
          const t = ref && world.inBounds(ref.x, ref.y) ? world.grid[ref.y][ref.x] : null;
          if (!t || !t.storage || t.onFire) continue;
          const stEst = t.roomId > 0 && world.getEstateIdForRoom ? world.getEstateIdForRoom(t.roomId) : 0;
          if (myEst > 0 && stEst === myEst) continue;
          const d = Math.abs(ref.x - this.x) + Math.abs(ref.y - this.y);
          if (d <= 2 && ((t.storage.stone || 0) >= 4 || (t.storage.wood || 0) >= 4)) {
            if ((t.storage.stone || 0) >= 4) { t.storage.stone--; this.inventory.stone = (this.inventory.stone || 0) + 1; }
            else { t.storage.wood--; this.inventory.wood = (this.inventory.wood || 0) + 1; }
            this._foremanSkimCdUntil = world.tickCount + 600;
            this.say('Just a little... handling fee.', 'thought', false);
            break;
          }
        }
      }

      // Build patrol waypoint list: Works Office -> active civic site -> depot/storage
      let tx = -1;
      let ty = -1;
      let label = 'Inspecting worksites';
      const phase = ((world.tickCount / 90) | 0) % 3;
      if (phase === 0 && !world.guildhall && Array.isArray(world.industrialWorkshops)) {
        for (let i = 0; i < world.industrialWorkshops.length; i++) {
          const ws = world.industrialWorkshops[i];
          if (ws && ws.kind === 'works_office') {
            tx = ws.cx; ty = ws.cy; label = 'Reviewing plans at Works Office'; break;
          }
        }
      }
      if (tx < 0 && phase <= 1) {
        const civic = world.mootHallProject || world.guildhallProject || world.tavernProject || world.gaolProject || world.boardingHallProject;
        if (civic && world.inBounds(civic.x0, civic.y0)) {
          tx = civic.doorX >= 0 ? civic.doorX : (civic.x0 + (civic.w >> 1));
          ty = civic.doorY >= 0 ? civic.doorY : (civic.y0 + (civic.h >> 1));
          label = 'Inspecting active civic site';
        }
      }
      if (tx < 0 && world._storageTiles && world._storageTiles.length > 0) {
        const idx = ((world.tickCount / 90) | 0) % world._storageTiles.length;
        const ref = world._storageTiles[idx];
        if (ref && world.inBounds(ref.x, ref.y)) {
          tx = ref.x; ty = ref.y; label = 'Inspecting village material depot';
        }
      }
      if (tx < 0) return false;
      const d = Math.abs(tx - this.x) + Math.abs(ty - this.y);
      if (d <= 2) {
        this.action = label;
        this._didStationaryWork = true;
        this.moveCooldown = this.hasTrait('slothful') ? 6 : 4;
        return true;
      }
      if (this.moveAdjacentTo(world, tx, ty) || this.moveToward(world, tx, ty)) {
        this.action = label;
        return true;
      }
      return false;
    }
  });
})();
