window.Sim = window.Sim || {};
// Sim.NPC prototype module: Cobble Roads, Town Jail, Tavern, Town Hall, Boarding Halls & Industrial Workshops
(() => {
  const { DIRS_4, DIRS_8 } = Sim.NPCHelpers;

  Object.assign(Sim.NPC.prototype, {
  // v2.8.1a: Hub-and-Spoke Road Paving — Idle villagers grade packed-earth lanes (0 stone); Masons/specialists handle Stone Cobble upgrades!
  tryPaveCobbleRoad(world, npcs, log = null) {
    if (!world || this.isOffMapOrOut(world) || !world.roadGrid || !world.findNextRoadPlanForMason) return false;
    if (!this.alive || this.isExiled || this.isCondemned || this.isImprisoned || this.inPillory || this.getStage() === 'Child') {
      this._roadJob = null;
      this.clearWorkErrand('cobble_road');
      return false;
    }
    const isStonePaver = (this.calling === 'Mason' || this.hasTrait('pathfinder') ||
                          this.hasTrait('master_mason'));
    const isEarthPaver = isStonePaver || Boolean(this.isCommonfolk) ||
                         this.calling === 'Villager' || this.calling === 'Laborer' || this.calling === 'Builder';
    if (!isEarthPaver) return false;
    if (this.calling === 'Gravetender' && world.hasPendingGravetenderDuty && world.hasPendingGravetenderDuty()) {
      if (this._errandDomain === 'cobble_road') this.clearWorkErrand('cobble_road');
      return false;
    }
    // Strict priority guard: never interrupt home projects, active Mason civic builds, survival urgency, or night shelter!
    if (this.homeProject) return false;
    if (this.calling === 'Mason' && (world.mootHallProject || world.guildhallProject || world.tavernProject || world.gaolProject || world.boardingHallProject)) {
      if (this._errandDomain === 'cobble_road') this.clearWorkErrand('cobble_road');
      return false;
    }
    if (this.getActiveTaskCommit && this.getActiveTaskCommit(world) === 'tend_crop') {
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
    if (this.consumeStagedSiteMaterial && this.consumeStagedSiteMaterial(world.gaolProject, mat)) {
      this.commitWorkErrand(world, 'civic_gaol', 90);
      return true;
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

                if (tile.frontierLocked || tile.isIndoors || tile.onFire || tp === T.WATER || tp === T.CLIFF ||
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
            const spreadB = world.scoreZoneSpreadBonus ? world.scoreZoneSpreadBonus(x0, y0, gw, gh, npcs) : 0;
            const cdPenG = world.getCivicSiteCooldownPenalty ? world.getCivicSiteCooldownPenalty('gaol', x0, y0, gw, gh) : 0;
            if (cdPenG === Infinity) continue;
            const score = 120 + munBonus + sizeBonus + hubFit + spreadB - cdPenG - distSelf * 0.30 - treePenalty - lotPenalty - roadPenalty;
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
        if (world.logTaskBlocked) world.logTaskBlocked(this, 'stake Town Jail', 'no_site', 'no clear site available for Town Jail', [this.x, this.y]);
        this.setCd(Sim.CD.GAOL_SCAN, world.tickCount + 75);
        return false;
      }
      site.stakedTick = world.tickCount;
      site.lastProgressTick = world.tickCount;
      site.unreachFails = 0;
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
      if (world.ensureMasonAvailable) world.ensureMasonAvailable(npcs, log);
    }

    // v3.0.0: Non-Masons may stake the Town Jail blueprint, but only Masons build its walls/door/floor
    if (this.calling !== 'Mason') return false;

    const gp = world.gaolProject;
    if (gp._lastCountedTick !== world.tickCount) {
      gp._lastCountedTick = world.tickCount;
      gp.ticksSpent = (gp.ticksSpent || 0) + 1;
    }
    const gpTPD = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const gpIdle = world.tickCount - (gp.lastProgressTick !== undefined ? gp.lastProgressTick : (gp.stakedTick !== undefined ? gp.stakedTick : world.tickCount));
    if (((gp.unreachFails || 0) >= 8 && gpIdle >= gpTPD * 2) || gpIdle >= gpTPD * 7) {
      const gpHasBuilt = world.hasCivicProjectConstructionProgress ? world.hasCivicProjectConstructionProgress(gp) : false;
      if (gpHasBuilt) {
        // Never expire/nullify a partially built Town Jail — keep resuming the existing shell
        gp.unreachFails = 0;
        gp.lastProgressTick = world.tickCount;
      } else {
        if (world.recordCivicSiteCooldown) world.recordCivicSiteCooldown('gaol', gp.x0, gp.y0, gp.w, gp.h, 10);
        world.gaolProject = null;
        this.setCd(Sim.CD.GAOL_SCAN, world.tickCount + 90);
        this.clearWorkErrand('civic_gaol');
        return false;
      }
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
        if (tile.onFire) return false;
        if (tile.type === T.WATER ||
            (world.isHardNaturalObstacle && world.isHardNaturalObstacle(tile.type))) {
          if (world.logTaskBlocked) {
            const blk = world.describeBlockingTile ? world.describeBlockingTile(x, y) : 'obstacle';
            world.logTaskBlocked(this, 'build Town Jail', 'blocked_tile', `blocked by ${blk}`, [x, y]);
          }
          if (world.hasCivicProjectConstructionProgress && world.hasCivicProjectConstructionProgress(gp) && world.registerAbandonedSite) {
            world.registerAbandonedSite({ x0: gp.x0, y0: gp.y0, w: gp.w, h: gp.h, reason: 'civic_gaol_abort' });
          }
          if (world.recordCivicSiteCooldown) world.recordCivicSiteCooldown('gaol', gp.x0, gp.y0, gp.w, gp.h, 10);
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
        gp.lastProgressTick = world.tickCount;
        gp.unreachFails = 0;
        this.commitWorkErrand(world, 'civic_gaol', 90);
        this.action = 'Clearing site for Town Jail';
        this._didStationaryWork = true;
        this.moveCooldown = this.specialGuestId === 'bill_bobber' ? 1 : 3;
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
      gp.unreachFails = (gp.unreachFails || 0) + 1;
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
          gp.lastProgressTick = world.tickCount;
          gp.unreachFails = 0;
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
        gp.lastProgressTick = world.tickCount;
        gp.unreachFails = 0;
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
      gp.unreachFails = (gp.unreachFails || 0) + 1;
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
        gp.lastProgressTick = world.tickCount;
        gp.unreachFails = 0;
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
      gp.unreachFails = (gp.unreachFails || 0) + 1;
      return false;
    }

    for (let y = gp.y0 + 1; y < gp.y0 + gp.h - 1; y++) {
      for (let x = gp.x0 + 1; x < gp.x0 + gp.w - 1; x++) {
        if (x === gp.bedX && y === gp.bedY) continue;
        const ft = world.grid[y][x];
        if (ft.type !== T.STONE_FLOOR && this.inventory.stone >= 1) {
          if (Math.abs(x - this.x) <= 1 && Math.abs(y - this.y) <= 1) {
            world.setTile(x, y, T.STONE_FLOOR, null, this);
            gp.lastProgressTick = world.tickCount;
            gp.unreachFails = 0;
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

  acquireCivicTavernMaterial(world, npcs, mat, log, domain = 'civic_tavern', labelName = 'Mead Hall') {
    const T = Sim.CONFIG.TILES;
    if (this.freeCarrySpace() < 1) {
      if (this.inventory.berries > 1) this.inventory.berries--;
      else if (mat === 'stone' && this.inventory.wood > 2) this.inventory.wood--;
      else if (mat === 'wood' && this.inventory.stone > 3) this.inventory.stone--;
      else if (this.inventory.rations > 2) this.inventory.rations--;
      else if (this.inventory.grain > 2) this.inventory.grain--;
      else if (this.inventory.berries > 0 && this.hunger > 60) this.inventory.berries--;
    }
    const civicSiteForDomain = domain === 'civic_moot' ? world.mootHallProject : (domain === 'civic_guildhall' ? world.guildhallProject : (domain === 'civic_tavern' ? world.tavernProject : null));
    if (civicSiteForDomain && this.consumeStagedSiteMaterial && this.consumeStagedSiteMaterial(civicSiteForDomain, mat)) {
      this.commitWorkErrand(world, domain, 120);
      return true;
    }
    if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, mat, 1, 56)) {
      this.commitWorkErrand(world, domain, 120);
      return true;
    }
    const nodeType = mat === 'stone' ? T.STONE_NODE : T.TREE;
    const label = mat === 'stone' ? `Quarrying stone for ${labelName}` : `Felling timber for ${labelName}`;
    if (this.seekAndHarvest(world, nodeType, label, log, false, 84)) {
      this.commitWorkErrand(world, domain, 120);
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
          this.commitWorkErrand(world, domain, 120);
          this.action = `Fetching ${mat} for ${labelName}`;
          this._didStationaryWork = true;
          this.moveCooldown = 2;
          return true;
        }
      } else if (this.moveAdjacentTo(world, store.x, store.y)) {
        this.commitWorkErrand(world, domain, 120);
        this.action = `Fetching ${mat} for ${labelName}`;
        return true;
      }
    }
    if (mat === 'stone' && this.trySalvageRuin(world, npcs, 'stone', log)) {
      this.commitWorkErrand(world, domain, 120);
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

                if (tile.frontierLocked || tile.isIndoors || tile.onFire || tp === T.WATER || tp === T.CLIFF ||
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
            const spreadB = world.scoreZoneSpreadBonus ? world.scoreZoneSpreadBonus(x0, y0, tw, th, npcs) : 0;
            const cdPenT = world.getCivicSiteCooldownPenalty ? world.getCivicSiteCooldownPenalty('tavern', x0, y0, tw, th) : 0;
            if (cdPenT === Infinity) continue;
            const score = 100 - distHub * 0.75 + spreadB - cdPenT - treePen - lotPen + Math.min(8, roadBonus) + zTav;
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
                hearthX: x0 + 2,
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
    // v2.9.4: Respect active Town Hall builder stint so builders don't ping-pong between civic sites
    if (this._errandDomain === 'civic_moot' && world.tickCount < (this._errandUntil || 0) &&
        world.mootHallProject && !world.mootHall && world.mootEstateId <= 0) {
      return false;
    }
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
        if (world.logTaskBlocked) world.logTaskBlocked(this, 'stake Mead Hall', 'no_site', 'no clear site available for Mead Hall', [this.x, this.y]);
        this.setCd(Sim.CD.TAVERN_SCAN, world.tickCount + 85);
        return false;
      }
      site.stakedTick = world.tickCount;
      site.lastProgressTick = world.tickCount;
      site.unreachFails = 0;
      world.tavernProject = site;
      this.commitWorkErrand(world, 'civic_tavern', 120);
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
      if (world.ensureMasonAvailable) world.ensureMasonAvailable(npcs, log);
    }

    // v3.0.0: Non-Masons may stake/repair-commission the Mead Hall blueprint, but only Masons build it
    if (this.calling !== 'Mason') return false;

    const tp = world.tavernProject;
    if (tp._lastCountedTick !== world.tickCount) {
      tp._lastCountedTick = world.tickCount;
      tp.ticksSpent = (tp.ticksSpent || 0) + 1;
    }
    const tpTPD = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const tpIdle = world.tickCount - (tp.lastProgressTick !== undefined ? tp.lastProgressTick : (tp.stakedTick !== undefined ? tp.stakedTick : world.tickCount));
    if (((tp.unreachFails || 0) >= 8 && tpIdle >= tpTPD * 2) || tpIdle >= tpTPD * 7) {
      // v3.1.2: Never expire or re-stake a validly staked Mead Hall — keep the original site active until completed
      tp.unreachFails = 0;
      tp.lastProgressTick = world.tickCount;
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
        if (gt.onFire) return false;
        if (gt.type === T.WATER ||
            (world.isHardNaturalObstacle && world.isHardNaturalObstacle(gt.type))) {
          if (world.logTaskBlocked) {
            const blk = world.describeBlockingTile ? world.describeBlockingTile(x, y) : 'obstacle';
            world.logTaskBlocked(this, 'build Mead Hall', 'blocked_tile', `blocked by ${blk}`, [x, y]);
          }
          if (world.hasCivicProjectConstructionProgress && world.hasCivicProjectConstructionProgress(tp) && world.registerAbandonedSite) {
            world.registerAbandonedSite({ x0: tp.x0, y0: tp.y0, w: tp.w, h: tp.h, reason: 'civic_tavern_abort' });
          }
          if (world.recordCivicSiteCooldown) world.recordCivicSiteCooldown('tavern', tp.x0, tp.y0, tp.w, tp.h, 10);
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
        tp.unreachFails = 0;
        this.commitWorkErrand(world, 'civic_tavern', 120);
        this.action = 'Clearing Mead Hall site';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, clearSpot.x, clearSpot.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 120);
        this.action = 'Heading to clear Mead Hall site';
        return true;
      }
      tp.unreachFails = (tp.unreachFails || 0) + 1;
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
        tp.unreachFails = 0;
        this.inventory[nextWall.mat]--;
        this.commitWorkErrand(world, 'civic_tavern', 120);
        this.action = 'Raising Mead Hall walls';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      const stand = this.findGaolWorkStandTile(world, tp, nextWall.x, nextWall.y, true) ||
                    this.findGaolWorkStandTile(world, tp, nextWall.x, nextWall.y, false);
      if (stand && this.moveToward(world, stand.x, stand.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 120);
        this.action = 'Building Mead Hall walls';
        return true;
      }
      if (this.moveAdjacentTo(world, nextWall.x, nextWall.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 120);
        this.action = 'Building Mead Hall walls';
        return true;
      }
      tp.unreachFails = (tp.unreachFails || 0) + 1;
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
        tp.unreachFails = 0;
        if (nextFurn.wantType === T.HEARTH) {
          world.grid[nextFurn.y][nextFurn.x].fuel = 180;
          world.grid[nextFurn.y][nextFurn.x].temp = 210;
        }
        this.inventory[nextFurn.mat]--;
        this.commitWorkErrand(world, 'civic_tavern', 120);
        this.action = nextFurn.action;
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, nextFurn.x, nextFurn.y)) {
        this.commitWorkErrand(world, 'civic_tavern', 120);
        this.action = nextFurn.action;
        return true;
      }
      tp.unreachFails = (tp.unreachFails || 0) + 1;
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
      if (world.markTerrainDirtyRect) world.markTerrainDirtyRect(tp.x0, tp.y0, tp.x0 + tp.w, tp.y0 + tp.h, false, 3);
      else world.terrainDirty = true;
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
          'build',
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
        tp.unreachFails = 0;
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
      this.commitWorkErrand(world, 'civic_tavern', 120, 'civic_tavern', doorStand.x, doorStand.y);
      this.action = 'Heading to hang Mead Hall door';
      return true;
    }
    return false;
  },

  tryBuildCivicMootHall(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world)) return false;
    if (this.isExiled || this.isImprisoned || this.isCondemned || this.getStage() === 'Child') return false;
    if (this.hunger < 42 || this.warmth < 38) return false;
    // v2.9.4: Respect active Mead Hall builder stint so builders don't ping-pong between civic sites
    if (this._errandDomain === 'civic_tavern' && world.tickCount < (this._errandUntil || 0) &&
        world.tavernProject && !world.tavern && world.tavernEstateId <= 0) {
      return false;
    }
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
    if (world.tickCount < (this._mootMatBackoffUntil || 0) &&
        (this.inventory.stone || 0) < 1 && (this.inventory.wood || 0) < 1) {
      return false;
    }

    const T = Sim.CONFIG.TILES;
    if (!world.mootHallProject) {
      const resumed = world.findUnfinishedMootHallShell ? world.findUnfinishedMootHallShell() : null;
      const site = resumed || (world.planCivicMootHallSite ? world.planCivicMootHallSite(npcs) : null);
      if (!site) {
        if (world.logTaskBlocked) {
          const hasZ = Boolean(world._zonedTileCount > 0);
          world.logTaskBlocked(this, 'stake Town Hall', hasZ ? 'zone_mismatch' : 'no_site', hasZ ? 'no valid footprint in Municipal/open zone' : 'no clear 11x7 site available', [this.x, this.y]);
        }
        this.setCd(Sim.CD.MOOT_SCAN, world.tickCount + 85);
        return false;
      }
      site.stakedTick = world.tickCount;
      site.lastProgressTick = world.tickCount;
      site.unreachFails = 0;
      world.mootHallProject = site;
      this.commitWorkErrand(world, 'civic_moot', 120);
      if (site.isResume) {
        this.say(`Resuming construction on the ${site.w}x${site.h} Town Hall!`, 'eureka', false, 'Resumed building the Town Hall!');
      } else {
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
      if (world.ensureMasonAvailable) world.ensureMasonAvailable(npcs, log);
    }

    // v3.0.0: Non-Masons may stake the Town Hall blueprint, but only Masons build its walls/doors/floors
    if (this.calling !== 'Mason') return false;

    const mp = world.mootHallProject;
    if (mp._lastCountedTick !== world.tickCount) {
      mp._lastCountedTick = world.tickCount;
      mp.ticksSpent = (mp.ticksSpent || 0) + 1;
    }
    const mpTPD = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const mpIdle = world.tickCount - (mp.lastProgressTick !== undefined ? mp.lastProgressTick : (mp.stakedTick !== undefined ? mp.stakedTick : world.tickCount));
    if (((mp.unreachFails || 0) >= 8 && mpIdle >= mpTPD * 2) || mpIdle >= mpTPD * 7) {
      // v3.1.2: Never expire or re-stake a validly staked Town Hall — keep the original site active until completed
      mp.unreachFails = 0;
      mp.lastProgressTick = world.tickCount;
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
        if (gt.onFire) return false;
        if (gt.type === T.WATER || (world.isHardNaturalObstacle && world.isHardNaturalObstacle(gt.type))) {
          if (world.logTaskBlocked) {
            const blk = world.describeBlockingTile ? world.describeBlockingTile(x, y) : 'obstacle';
            world.logTaskBlocked(this, 'build Town Hall', 'blocked_tile', `blocked by ${blk}`, [x, y]);
          }
          if (world.hasCivicProjectConstructionProgress && world.hasCivicProjectConstructionProgress(mp) && world.registerAbandonedSite) {
            world.registerAbandonedSite({ x0: mp.x0, y0: mp.y0, w: mp.w, h: mp.h, reason: 'civic_moot_abort' });
          }
          if (world.recordCivicSiteCooldown) world.recordCivicSiteCooldown('moot', mp.x0, mp.y0, mp.w, mp.h, 10);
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
        mp.lastProgressTick = world.tickCount;
        mp.unreachFails = 0;
        this.commitWorkErrand(world, 'civic_moot', 120);
        this.action = 'Clearing Town Hall site';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, clearSpot.x, clearSpot.y)) {
        this.commitWorkErrand(world, 'civic_moot', 120);
        this.action = 'Heading to clear Town Hall site';
        return true;
      }
      mp.unreachFails = (mp.unreachFails || 0) + 1;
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
        if (this.acquireCivicTavernMaterial(world, npcs, nextWall.mat, log, 'civic_moot', 'Town Hall')) return true;
        if (world.logTaskBlocked) world.logTaskBlocked(this, 'build Town Hall wall', 'no_materials', `missing ${nextWall.mat} in depot`, [nextWall.x, nextWall.y]);
        this._mootMatBackoffUntil = world.tickCount + 35;
        this.clearWorkErrand('civic_moot');
        return false;
      }
      if (this.x === nextWall.x && this.y === nextWall.y) {
        this.stepOutsideGaolFootprint(world, mp, nextWall.x, nextWall.y);
      }
      const inReach = Math.abs(nextWall.x - this.x) <= 1 && Math.abs(nextWall.y - this.y) <= 1 &&
                      !(this.x === nextWall.x && this.y === nextWall.y);
      if (inReach) {
        world.setTile(nextWall.x, nextWall.y, nextWall.wantType, null, this);
        mp.lastProgressTick = world.tickCount;
        mp.unreachFails = 0;
        this.inventory[nextWall.mat]--;
        this.commitWorkErrand(world, 'civic_moot', 120);
        this.action = 'Building Grand Town Hall walls';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, nextWall.x, nextWall.y)) {
        this.commitWorkErrand(world, 'civic_moot', 120);
        this.action = 'Heading to build Town Hall walls';
        return true;
      }
      if (world.logTaskBlocked) world.logTaskBlocked(this, 'build Town Hall wall', 'unreachable', 'no walkable path to wall tile', [nextWall.x, nextWall.y]);
      mp.unreachFails = (mp.unreachFails || 0) + 1;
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
      const curTile = world.grid[fy][fx];
      if (!curTile || curTile.type === wantType) return;
      if (world.isAnyDoorTile && world.isAnyDoorTile(curTile.type)) return;
      if (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(curTile)) return;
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
          const ft = world.grid[y][x];
          const ftp = ft && ft.type;
          if (!ftp || ftp === T.STONE_FLOOR || ftp === T.COUNCIL_DAIS || ftp === T.BALLOT_URN ||
              ftp === T.STONE_BRAZIER || ftp === T.MOOT_BENCH || ftp === T.HALL_CARPET ||
              (world.isAnyDoorTile && world.isAnyDoorTile(ftp)) ||
              (world.isWallTile && world.isWallTile(ftp)) ||
              (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(ft))) {
            continue;
          }
          considerFurn(x, y, T.STONE_FLOOR, 'stone', 'Flagging Town Hall stone floor');
        }
      }
    }
    if (nextFurn) {
      if ((this.inventory[nextFurn.mat] || 0) < 1) {
        if (this.acquireCivicTavernMaterial(world, npcs, nextFurn.mat, log, 'civic_moot', 'Town Hall')) return true;
        if (world.logTaskBlocked) {
          const tLabel = nextFurn.wantType === T.STONE_FLOOR ? 'flag Town Hall floor' : 'furnish Town Hall';
          world.logTaskBlocked(this, tLabel, 'no_materials', `missing ${nextFurn.mat} in depot`, [nextFurn.x, nextFurn.y]);
        }
        this._mootMatBackoffUntil = world.tickCount + 35;
        this.clearWorkErrand('civic_moot');
        return false;
      }
      const inReach = Math.abs(nextFurn.x - this.x) <= 1 && Math.abs(nextFurn.y - this.y) <= 1;
      if (inReach) {
        world.setTile(nextFurn.x, nextFurn.y, nextFurn.wantType, null, this);
        mp.lastProgressTick = world.tickCount;
        mp.unreachFails = 0;
        if (nextFurn.civicLamp) {
          world.grid[nextFurn.y][nextFurn.x].isCivicLamp = true;
          world.grid[nextFurn.y][nextFurn.x].lampLit = true;
        }
        this.inventory[nextFurn.mat]--;
        this.commitWorkErrand(world, 'civic_moot', 120);
        this.action = nextFurn.action;
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, nextFurn.x, nextFurn.y) ||
          (nextFurn.wantType && nextFurn.wantType.walkable && this.moveToward(world, nextFurn.x, nextFurn.y))) {
        this.commitWorkErrand(world, 'civic_moot', 120);
        this.action = nextFurn.action;
        return true;
      }
      if (world.logTaskBlocked) {
        const tLabel = nextFurn.wantType === T.STONE_FLOOR ? 'flag Town Hall floor' : 'furnish Town Hall';
        world.logTaskBlocked(this, tLabel, 'unreachable', 'no walkable path to tile', [nextFurn.x, nextFurn.y]);
      }
      mp.unreachFails = (mp.unreachFails || 0) + 1;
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
      if (this.acquireCivicTavernMaterial(world, npcs, 'wood', log, 'civic_moot', 'Town Hall')) return true;
      if (world.logTaskBlocked) world.logTaskBlocked(this, 'hang Town Hall door', 'no_materials', 'missing wood in depot', [mp.doorX, mp.doorY]);
      this._mootMatBackoffUntil = world.tickCount + 35;
      this.clearWorkErrand('civic_moot');
      return false;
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
            const isExistingMootFixture = (
              curTp === T.COUNCIL_DAIS || curTp === T.BALLOT_URN ||
              curTp === T.STONE_BRAZIER || curTp === T.MOOT_BENCH ||
              curTp === T.HALL_CARPET ||
              (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(world.grid[py][px]))
            );
            if (!isExistingMootFixture &&
                (curTp === T.GRASS || curTp === T.DIRT || curTp === T.ASH || world.isWallTile(curTp) || world.isAnyDoorTile(curTp))) {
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
      if (world.markTerrainDirtyRect) world.markTerrainDirtyRect(mp.x0, mp.y0, mp.x0 + mp.w, mp.y0 + mp.h, false, 3);
      else world.terrainDirty = true;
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
        log(`GRAND TOWN HALL COMPLETED! ${this.name} hung the civic doors & braziers at (${mp.doorX},${mp.doorY}) — ${mp.w}x${mp.h} stone chamber ready!`, 'build', { pos: [mp.doorX, mp.doorY], npcId: this.id });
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
      this.commitWorkErrand(world, 'civic_moot', 120, 'civic_moot', doorStand.x, doorStand.y);
      this.action = 'Heading to hang Town Hall door';
      return true;
    }
    return false;
  },

  // v3.5.2: Consolidated Castle-styled Grand Guildhall builder (replaces standalone works_office/tally_house/watchhouse)
  tryBuildCivicGuildhall(world, npcs, log = null) {
    if (!world || !npcs || this.isOffMapOrOut(world)) return false;
    if (this.isExiled || this.isImprisoned || this.isCondemned || this.getStage() === 'Child') return false;
    if (this.hunger < 42 || this.warmth < 38) return false;
    if (world.guildhallEstateId > 0 && world.guildhall) {
      world.guildhallProject = null;
      this.clearWorkErrand('civic_guildhall');
      return false;
    }
    // Wait until an active Town Hall project completes first
    if (world.mootHallProject && !world.mootHall && world.mootEstateId <= 0) return false;
    const ready = Boolean(world.guildhallProject || (world.hasAnySeatedSectorManager && world.hasAnySeatedSectorManager()));
    if (!ready) return false;
    if (this.calling !== 'Mason' && !this.hasTrait('master_mason')) return false;
    if (!world.guildhallProject && (world.tickCount < (this._guildScanRetryUntil || 0) || world.tickCount < (world._guildScanRetryUntil || 0))) return false;
    if (world.tickCount < (this._guildMatBackoffUntil || 0) &&
        (this.inventory.stone || 0) < 1 && (this.inventory.wood || 0) < 1) {
      return false;
    }

    const T = Sim.CONFIG.TILES;
    if (!world.guildhallProject) {
      const site = world.planCivicGuildhallSite ? world.planCivicGuildhallSite(npcs) : null;
      if (!site) {
        if (world.logTaskBlocked) world.logTaskBlocked(this, 'stake Grand Guildhall', 'no_site', 'no clear 11x9/9x7 site available', [this.x, this.y]);
        this._guildScanRetryUntil = world.tickCount + 240;
        world._guildScanRetryUntil = world.tickCount + 240;
        return false;
      }
      site.stakedTick = world.tickCount;
      site.lastProgressTick = world.tickCount;
      site.unreachFails = 0;
      world.guildhallProject = site;
      this.commitWorkErrand(world, 'civic_guildhall', 120);
      this.say(`Staking out the ${site.w}x${site.h} Grand Guildhall!`, 'eureka', false, 'Started building the Grand Guildhall!');
      if (Sim.Logger) {
        Sim.Logger.record('ESTATE_EXPAND', `${this.name} (${this.getRoleLabel()}) staked ${site.w}x${site.h} Grand Guildhall at (${site.x0},${site.y0}) [door (${site.doorX},${site.doorY})]`, {
          subtype: 'civic_guildhall_planned',
          builder: this.name,
          builderId: this.id,
          x0: site.x0, y0: site.y0, w: site.w, h: site.h,
          doorPos: [site.doorX, site.doorY],
          pos: [site.doorX, site.doorY]
        }, world);
      }
      if (typeof log === 'function') {
        log(`${this.name} staked out the ${site.w}x${site.h} Grand Guildhall near (${site.doorX},${site.doorY})!`, 'build', { pos: [site.doorX, site.doorY], npcId: this.id });
      }
      if (world.ensureMasonAvailable) world.ensureMasonAvailable(npcs, log);
    }

    const gp = world.guildhallProject;
    const doorX2 = gp.doorX2 !== undefined ? gp.doorX2 : gp.doorX;
    const isPier = (px, py) => {
      if (!Array.isArray(gp.piers)) return false;
      for (let i = 0; i < gp.piers.length; i++) if (gp.piers[i][0] === px && gp.piers[i][1] === py) return true;
      return false;
    };
    const isCarpet = (px, py) => {
      if (!Array.isArray(gp.carpet)) return false;
      for (let i = 0; i < gp.carpet.length; i++) if (gp.carpet[i][0] === px && gp.carpet[i][1] === py) return true;
      return false;
    };
    const deskSectorAt = (px, py) => {
      if (!Array.isArray(gp.desks)) return '';
      for (let i = 0; i < gp.desks.length; i++) if (gp.desks[i].x === px && gp.desks[i].y === py) return gp.desks[i].sector;
      return '';
    };

    // 1. Clear natural obstacles on footprint & forecourt
    let clearSpot = null;
    let bestClearD = 9999;
    const considerClear = (cx, cy) => {
      if (!world.inBounds(cx, cy)) return;
      const ctp = world.grid[cy][cx].type;
      if (ctp !== T.TREE && ctp !== T.BERRY_BUSH && ctp !== T.IRONWOOD_TREE) return;
      const d = Math.abs(cx - this.x) + Math.abs(cy - this.y);
      if (d < bestClearD) { bestClearD = d; clearSpot = { x: cx, y: cy }; }
    };
    if (gp.forecourt) {
      for (let fy = gp.forecourt.minY; fy <= gp.forecourt.maxY; fy++) {
        for (let fx = gp.forecourt.minX; fx <= gp.forecourt.maxX; fx++) considerClear(fx, fy);
      }
    }
    for (let y = gp.y0; y < gp.y0 + gp.h; y++) {
      for (let x = gp.x0; x < gp.x0 + gp.w; x++) considerClear(x, y);
    }
    if (clearSpot) {
      if (this.x === clearSpot.x && this.y === clearSpot.y) this.stepOutsideGaolFootprint(world, gp, clearSpot.x, clearSpot.y);
      const inReach = Math.abs(clearSpot.x - this.x) <= 1 && Math.abs(clearSpot.y - this.y) <= 1 && !(this.x === clearSpot.x && this.y === clearSpot.y);
      if (inReach) {
        if (world.grid[clearSpot.y][clearSpot.x].type === T.TREE && this.freeCarrySpace() > 0) this.inventory.wood++;
        world.setTile(clearSpot.x, clearSpot.y, T.DIRT, null, this);
        gp.lastProgressTick = world.tickCount;
        this.commitWorkErrand(world, 'civic_guildhall', 120);
        this.action = 'Clearing Grand Guildhall site';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, clearSpot.x, clearSpot.y)) {
        this.commitWorkErrand(world, 'civic_guildhall', 120);
        this.action = 'Heading to clear Grand Guildhall site';
        return true;
      }
      return false;
    }

    // 2. Perimeter stone walls + interior stub piers (keeping 1 contiguous room!)
    let nextWall = null;
    let bestWallD = 9999;
    for (let y = gp.y0; y < gp.y0 + gp.h; y++) {
      for (let x = gp.x0; x < gp.x0 + gp.w; x++) {
        const isEdge = (x === gp.x0 || x === gp.x0 + gp.w - 1 || y === gp.y0 || y === gp.y0 + gp.h - 1);
        const pierHere = !isEdge && isPier(x, y);
        if (!isEdge && !pierHere) continue;
        if (isEdge && (x === gp.doorX || x === doorX2) && y === gp.doorY) continue;
        const curT = world.grid[y][x];
        if (curT.type === T.STONE_WALL || curT.type === T.ASHLAR_WALL) continue;
        const d = Math.abs(x - this.x) + Math.abs(y - this.y);
        if (d < bestWallD) { bestWallD = d; nextWall = { x, y }; }
      }
    }
    if (nextWall) {
      if ((this.inventory.stone || 0) < 1) {
        if (this.acquireCivicTavernMaterial(world, npcs, 'stone', log, 'civic_guildhall', 'Grand Guildhall')) return true;
        this._guildMatBackoffUntil = world.tickCount + 35;
        this.clearWorkErrand('civic_guildhall');
        return false;
      }
      if (this.x === nextWall.x && this.y === nextWall.y) this.stepOutsideGaolFootprint(world, gp, nextWall.x, nextWall.y);
      const inReach = Math.abs(nextWall.x - this.x) <= 1 && Math.abs(nextWall.y - this.y) <= 1 && !(this.x === nextWall.x && this.y === nextWall.y);
      if (inReach) {
        world.setTile(nextWall.x, nextWall.y, T.STONE_WALL, null, this);
        this.inventory.stone--;
        gp.lastProgressTick = world.tickCount;
        this.commitWorkErrand(world, 'civic_guildhall', 120);
        this.action = 'Raising Grand Guildhall stone wall';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, nextWall.x, nextWall.y)) {
        this.commitWorkErrand(world, 'civic_guildhall', 120);
        this.action = 'Heading to raise Guildhall wall';
        return true;
      }
      gp.unreachFails = (gp.unreachFails || 0) + 1;
      return false;
    }

    // 3. Flagstone floors, central north-wall hearth, carpet runner, and 4 sector desks
    let nextFurn = null;
    let bestFurnPrio = 999;
    let bestFurnD = 9999;
    for (let y = gp.y0 + 1; y < gp.y0 + gp.h - 1; y++) {
      for (let x = gp.x0 + 1; x < gp.x0 + gp.w - 1; x++) {
        if (isPier(x, y)) continue;
        const curTp = world.grid[y][x].type;
        let wantTp = T.STONE_FLOOR;
        let mat = 'stone';
        let prio = 1;
        let deskSec = '';
        let action = 'Flagging Grand Guildhall floor';
        if (x === gp.hearthX && y === gp.hearthY) {
          wantTp = T.HEARTH; mat = 'stone'; prio = 2; action = 'Building Guildhall north-wall hearth';
        } else if ((deskSec = deskSectorAt(x, y))) {
          wantTp = T.GUILD_DESK; mat = 'wood'; prio = 3; action = `Installing ${deskSec} Guildhall desk`;
        } else if (isCarpet(x, y)) {
          wantTp = T.HALL_CARPET; mat = 'wood'; prio = 4; action = 'Laying Guildhall runner';
        }
        if (curTp === wantTp) continue;
        const d = Math.abs(x - this.x) + Math.abs(y - this.y);
        if (prio < bestFurnPrio || (prio === bestFurnPrio && d < bestFurnD)) {
          bestFurnPrio = prio;
          bestFurnD = d;
          nextFurn = { x, y, wantTp, mat, deskSec, action };
        }
      }
    }
    if (nextFurn) {
      if ((this.inventory[nextFurn.mat] || 0) < 1) {
        if (this.acquireCivicTavernMaterial(world, npcs, nextFurn.mat, log, 'civic_guildhall', 'Grand Guildhall')) return true;
        this._guildMatBackoffUntil = world.tickCount + 35;
        this.clearWorkErrand('civic_guildhall');
        return false;
      }
      const inReach = Math.abs(nextFurn.x - this.x) <= 1 && Math.abs(nextFurn.y - this.y) <= 1;
      if (inReach) {
        world.setTile(nextFurn.x, nextFurn.y, nextFurn.wantTp, null, this);
        const nt = world.grid[nextFurn.y][nextFurn.x];
        if (nextFurn.wantTp === T.HEARTH) {
          nt.fuel = 220;
          nt.temp = 240;
          nt.isCivicLamp = true;
        } else if (nextFurn.wantTp === T.GUILD_DESK && nextFurn.deskSec) {
          nt.guildSector = nextFurn.deskSec;
        }
        this.inventory[nextFurn.mat]--;
        gp.lastProgressTick = world.tickCount;
        this.commitWorkErrand(world, 'civic_guildhall', 120);
        this.action = nextFurn.action;
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (this.moveAdjacentTo(world, nextFurn.x, nextFurn.y) || (nextFurn.wantTp.walkable && this.moveToward(world, nextFurn.x, nextFurn.y))) {
        this.commitWorkErrand(world, 'civic_guildhall', 120);
        this.action = nextFurn.action;
        return true;
      }
      gp.unreachFails = (gp.unreachFails || 0) + 1;
      return false;
    }

    // 4. Step outside, hang double doors, pave forecourt & finalize room enclosure
    const insideSelf = (this.x >= gp.x0 && this.x < gp.x0 + gp.w && this.y >= gp.y0 && this.y < gp.y0 + gp.h);
    if (insideSelf) {
      if (this.stepOutsideGaolFootprint(world, gp, gp.doorX, gp.doorY)) {
        this.commitWorkErrand(world, 'civic_guildhall', 60);
        if (this.x >= gp.x0 && this.x < gp.x0 + gp.w && this.y >= gp.y0 && this.y < gp.y0 + gp.h) {
          this.action = 'Stepping outside Grand Guildhall';
          return true;
        }
      } else {
        return false;
      }
    }
    const needDoors = doorX2 !== gp.doorX ? 2 : 1;
    if ((this.inventory.wood || 0) < needDoors) {
      if (this.acquireCivicTavernMaterial(world, npcs, 'wood', log, 'civic_guildhall', 'Grand Guildhall')) return true;
      this._guildMatBackoffUntil = world.tickCount + 35;
      this.clearWorkErrand('civic_guildhall');
      return false;
    }
    const inDoorReach = Math.abs(gp.doorX - this.x) <= 2 && Math.abs(gp.doorY - this.y) <= 1 &&
                        !(this.x >= gp.x0 && this.x < gp.x0 + gp.w && this.y >= gp.y0 && this.y < gp.y0 + gp.h);
    if (inDoorReach) {
      world.setTile(gp.doorX, gp.doorY, T.WOOD_DOOR, null, this);
      this.inventory.wood--;
      if (doorX2 !== gp.doorX) {
        world.setTile(doorX2, gp.doorY, T.WOOD_DOOR, null, this);
        this.inventory.wood--;
      }
      if (gp.forecourt) {
        for (let fy = gp.forecourt.minY; fy <= gp.forecourt.maxY; fy++) {
          for (let fx = gp.forecourt.minX; fx <= gp.forecourt.maxX; fx++) {
            if (!world.inBounds(fx, fy)) continue;
            const at = world.grid[fy][fx];
            if (at && (at.type === T.DIRT || at.type === T.GRASS)) world.setTile(fx, fy, T.COBBLE_ROAD, null, this);
          }
        }
      }
      if (world.mountPorchLantern) {
        const lxL = Math.min(doorX2, gp.doorX) - 1;
        const lxR = Math.max(doorX2, gp.doorX) + 1;
        if (world.inBounds(lxL, gp.doorY)) world.mountPorchLantern(lxL, gp.doorY, this);
        if (world.inBounds(lxR, gp.doorY)) world.mountPorchLantern(lxR, gp.doorY, this);
      }
      // Atomic seal check before calling recalculateRooms
      for (let py = gp.y0; py < gp.y0 + gp.h; py++) {
        for (let px = gp.x0; px < gp.x0 + gp.w; px++) {
          const isEdge = (px === gp.x0 || px === gp.x0 + gp.w - 1 || py === gp.y0 || py === gp.y0 + gp.h - 1);
          if (isEdge) {
            const isDoor = ((px === gp.doorX || px === doorX2) && py === gp.doorY);
            if (isDoor && world.grid[py][px].type !== T.WOOD_DOOR) world.setTile(px, py, T.WOOD_DOOR, null, this);
            else if (!isDoor && world.grid[py][px].type !== T.STONE_WALL && world.grid[py][px].type !== T.ASHLAR_WALL) world.setTile(px, py, T.STONE_WALL, null, this);
          } else if (isPier(px, py)) {
            if (world.grid[py][px].type !== T.STONE_WALL && world.grid[py][px].type !== T.ASHLAR_WALL) world.setTile(px, py, T.STONE_WALL, null, this);
          } else if (px === gp.hearthX && py === gp.hearthY) {
            world.setTile(px, py, T.HEARTH, null, this);
            world.grid[py][px].fuel = 220;
            world.grid[py][px].temp = 240;
            world.grid[py][px].isCivicLamp = true;
          } else {
            const ds = deskSectorAt(px, py);
            if (ds) {
              world.setTile(px, py, T.GUILD_DESK, null, this);
              world.grid[py][px].guildSector = ds;
            } else if (isCarpet(px, py)) {
              world.setTile(px, py, T.HALL_CARPET, null, this);
            } else if (world.grid[py][px].type !== T.STONE_FLOOR) {
              world.setTile(px, py, T.STONE_FLOOR, null, this);
            }
          }
        }
      }
      world.recalculateRooms();
      world.recalculateLightGrid();
      if (world.markTerrainDirtyRect) world.markTerrainDirtyRect(gp.x0, gp.y0, gp.x0 + gp.w, gp.y0 + gp.h, false, 3);
      else world.terrainDirty = true;
      if (!(world.guildhallEstateId > 0 && world.guildhall)) return false;
      world.guildhallProject = null;
      this.clearWorkErrand('civic_guildhall');
      this.action = 'Completed Grand Guildhall!';
      this._didStationaryWork = true;
      this.prideTimer = 240;
      this.addJournal(world, 'Helped raise the Grand Guildhall');
      this.say('The Grand Guildhall stands open for all trade leaders!', 'eureka', true, 'Completed the Grand Guildhall!');
      if (Sim.Logger) {
        Sim.Logger.record('ESTATE_EXPAND', `${this.name} completed the Grand Guildhall (Estate #${world.guildhallEstateId}, ${gp.w}x${gp.h}) at (${gp.x0},${gp.y0})`, {
          subtype: 'civic_guildhall_completed',
          builder: this.name,
          builderId: this.id,
          guildhallEstateId: world.guildhallEstateId,
          x0: gp.x0, y0: gp.y0, w: gp.w, h: gp.h,
          doorPos: [gp.doorX, gp.doorY],
          pos: [gp.doorX, gp.doorY]
        }, world);
      }
      if (typeof log === 'function') {
        log(`GRAND GUILDHALL COMPLETED! ${this.name} opened the 4-office Guildhall at (${gp.doorX},${gp.doorY})!`, 'build', { pos: [gp.doorX, gp.doorY], npcId: this.id });
      }
      this.moveCooldown = 4;
      return true;
    }
    const doorStand = this.findGaolWorkStandTile(world, gp, gp.doorX, gp.doorY, true) || { x: gp.stoopX, y: gp.stoopY };
    if (this.moveToward(world, doorStand.x, doorStand.y)) {
      this.commitWorkErrand(world, 'civic_guildhall', 120, 'civic_guildhall', doorStand.x, doorStand.y);
      this.action = 'Heading to hang Guildhall door';
      return true;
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
                if (t.frontierLocked || t.isIndoors || t.onFire || tp === T.WATER || tp === T.CLIFF ||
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
            const spreadB = world.scoreZoneSpreadBonus ? world.scoreZoneSpreadBonus(x0, y0, bw, bh, npcs) : 0;
            const cdPenB = world.getCivicSiteCooldownPenalty ? world.getCivicSiteCooldownPenalty('boarding', x0, y0, bw, bh) : 0;
            if (cdPenB === Infinity) continue;
            const sc = (bw * bh) - clearPen - cdPenB - distHub * 0.45 + zBhBonus + spreadB;
            if (sc > bestScore) {
              bestScore = sc;
              let bhStairsX = x0 + bw - 2;
              let bhStairsY = y0 + bh - 2;
              if (bhStairsX === doorX && bhStairsY === doorY - 1) {
                bhStairsX = x0 + 1;
                if (bhStairsX === doorX && bhStairsY === doorY - 1) bhStairsY = y0 + 2;
              }
              let bhHearthX = x0 + Math.floor(bw / 2);
              const bhCrateX = x0 + bw - 2;
              if (bhHearthX === bhCrateX) bhHearthX = Math.max(x0 + 1, bhCrateX - 1);
              best = {
                x0, y0, w: bw, h: bh,
                doorX, doorY, stoopX: doorX, stoopY,
                hearthX: bhHearthX, hearthY: y0 + 1,
                crateX: bhCrateX, crateY: y0 + 1,
                stairsX: bhStairsX, stairsY: bhStairsY,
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
        site.stakedTick = world.tickCount;
        site.lastProgressTick = world.tickCount;
        site.unreachFails = 0;
        world.boardingHallProject = site;
        const emitLog = (typeof log === 'function') ? log : world.log;
        if (emitLog) {
          emitLog(`${this.name} staked out a ${site.w}x${site.h} Commoners' Boarding Hall near (${site.doorX},${site.doorY})!`, 'build', { pos: [site.doorX, site.doorY], npcId: this.id });
        }
        if (world.ensureMasonAvailable) world.ensureMasonAvailable(npcs, log);
      }
      // v3.0.0: Non-Masons may stake the Boarding Hall blueprint, but only Masons construct it
      if (this.calling !== 'Mason') return false;
      const p = world.boardingHallProject;
      if (p._lastCountedTick !== world.tickCount) {
        p._lastCountedTick = world.tickCount;
        p.ticksSpent = (p.ticksSpent || 0) + 1;
      }
      const bhTPD = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
      const bhIdle = world.tickCount - (p.lastProgressTick !== undefined ? p.lastProgressTick : (p.stakedTick !== undefined ? p.stakedTick : world.tickCount));
      if (((p.unreachFails || 0) >= 8 && bhIdle >= bhTPD * 2) || bhIdle >= bhTPD * 7) {
        if (world.recordCivicSiteCooldown) world.recordCivicSiteCooldown('boarding', p.x0, p.y0, p.w, p.h, 10);
        world.boardingHallProject = null;
        return false;
      }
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
              p.lastProgressTick = world.tickCount;
              p.unreachFails = 0;
              this.action = 'Clearing Boarding Hall site';
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
            if (this.moveAdjacentTo(world, x, y)) {
              this.action = 'Heading to clear Boarding Hall site';
              return true;
            }
            p.unreachFails = (p.unreachFails || 0) + 1;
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
          if (this.consumeStagedSiteMaterial && this.consumeStagedSiteMaterial(p, mat)) return true;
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
          p.lastProgressTick = world.tickCount;
          p.unreachFails = 0;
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
        p.unreachFails = (p.unreachFails || 0) + 1;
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
            p.lastProgressTick = world.tickCount;
            p.unreachFails = 0;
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
          p.unreachFails = (p.unreachFails || 0) + 1;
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

    // v2.9.0 / v2.9.6g / v2.9.6h: Autonomous Industrial Quarter builder (Tier 1 Craft-only Grain Silo + Tier 2 workshops + mature 1st Smokehouse fallback)
    // v3.3.0: Natural Villager-Built Plaza Growth (Stone Town Well, Notice Board, Market Stalls, Plaza Paving & Benches)
    stepPlazaGrowthDuty(world, npcs, log = null) {
      if (!world || this.calling !== 'Mason' || this.geniusRole || this.homeProject) return false;
      if (this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.inPillory) return false;
      if (world.hour < 6.0 || world.hour >= 18.0) return false;
      if (world.mootHallProject || world.guildhallProject || world.tavernProject || world.gaolProject || world.boardingHallProject) return false;
      if (!world.rooms || world.rooms.length < 3) return false;
      const hasMoot = Boolean(world.mootHall && world.mootHall.exists);
      if (!hasMoot && (world.day || 1) < 6) return false;

      const T = Sim.CONFIG.TILES;
      const emitLog = typeof log === 'function' ? log : (world.log || null);
      const mp = world.townMootPoint;
      const anchorX = (mp && mp.x > 0) ? mp.x : (hasMoot ? (world.mootHall.doorX || world.mootHall.x0 + 3) : (world.spawnAnchorX || (world.w >> 1)));
      const anchorY = (mp && mp.y > 0) ? mp.y : (hasMoot ? (world.mootHall.doorY + 2) : (world.spawnAnchorY || (world.h >> 1)));

      const isClearPlazaSlot = (x, y, allowRoad = false) => {
        if (!world.inBounds(x, y)) return false;
        if (world.isTileUnlocked && !world.isTileUnlocked(x, y)) return false;
        const t = world.grid[y][x];
        if (!t || t.frontierLocked || t.isIndoors || t.onFire) return false;
        const idx = y * world.w + x;
        if (world.roomGrid && world.roomGrid[idx] > 0) return false;
        if (world.structureEstateGrid && world.structureEstateGrid[idx] > 0) return false;
        if (t.playerPropId > 0) return false;
        if (world.isBridgeApproachTile && world.isBridgeApproachTile(x, y)) return false;
        if (world.isDoorwayThresholdTile && world.isDoorwayThresholdTile(x, y)) return false;
        if (!allowRoad && world.roadGrid && world.roadGrid[idx] > 0) return false;
        if (t.type !== T.GRASS && t.type !== T.DIRT && t.type !== T.ASH) return false;
        return true;
      };

      const findPlazaSlot = (cx, cy, minR, maxR, minSpacingType = null, minSpacing = 0) => {
        for (let r = minR; r <= maxR; r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const tx = cx + dx;
              const ty = cy + dy;
              if (!isClearPlazaSlot(tx, ty, false)) continue;
              if (minSpacingType && minSpacing > 0) {
                let tooClose = false;
                for (let sy = Math.max(0, ty - minSpacing + 1); sy <= Math.min(world.h - 1, ty + minSpacing - 1) && !tooClose; sy++) {
                  for (let sx = Math.max(0, tx - minSpacing + 1); sx <= Math.min(world.w - 1, tx + minSpacing - 1); sx++) {
                    if (world.grid[sy][sx].type === minSpacingType) { tooClose = true; break; }
                  }
                }
                if (tooClose) continue;
              }
              return { x: tx, y: ty };
            }
          }
        }
        return null;
      };

      const tryBuildPropAt = (slot, tileDef, matKey, matCost, actLabel, msg) => {
        if (!slot) return false;
        const have = this.inventory[matKey] || 0;
        if (have < matCost) {
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, matKey, matCost - have, 28)) return true;
          if (this.freeCarrySpace && this.freeCarrySpace() >= 1 && this.seekAndHarvest) {
            return this.seekAndHarvest(world, matKey === 'stone' ? T.STONE_NODE : T.TREE,
              matKey === 'stone' ? 'Quarrying stone for Town Plaza' : 'Cutting timber for Town Plaza', emitLog, false, 36);
          }
          return false;
        }
        const d = Math.abs(slot.x - this.x) + Math.abs(slot.y - this.y);
        if (d <= 1) {
          world.setTile(slot.x, slot.y, tileDef, null, this);
          this.inventory[matKey] -= matCost;
          if (world.markTerrainDirtyRect) world.markTerrainDirtyRect(slot.x, slot.y, slot.x, slot.y, false, 3);
          else world.terrainDirty = true;
          this.action = actLabel;
          this._didStationaryWork = true;
          this.moveCooldown = 5;
          if (emitLog) emitLog(msg, 'build', { pos: [slot.x, slot.y], npcId: this.id });
          if (this.say) this.say(actLabel + '!', 'eureka', false);
          return true;
        }
        if (this.moveAdjacentTo(world, slot.x, slot.y)) {
          this.action = `Heading to build ${tileDef.name}`;
          return true;
        }
        return false;
      };

      // 1. Stone Town Well (doubles as fire-bucket water source)
      if (((world._townWells && world._townWells.length) || 0) < 1) {
        const spot = findPlazaSlot(anchorX, anchorY, 2, 6);
        if (spot && tryBuildPropAt(spot, T.TOWN_WELL, 'stone', 3, 'Built Stone Town Well',
            `PLAZA GROWTH: Mason ${this.name} built the Stone Town Well at (${spot.x},${spot.y})!`)) {
          return true;
        }
      }

      // 2. Town Notice Board near Town Hall
      if (hasMoot && ((world._noticeBoards && world._noticeBoards.length) || 0) < 1) {
        const mh = world.mootHall;
        const spot = findPlazaSlot(mh.doorX || anchorX, (mh.doorY || anchorY) + 1, 2, 5);
        if (spot && tryBuildPropAt(spot, T.NOTICE_BOARD, 'wood', 2, 'Built Town Notice Board',
            `PLAZA GROWTH: Mason ${this.name} erected a Town Notice Board at (${spot.x},${spot.y})!`)) {
          return true;
        }
      }

      // 3. Market Stalls (up to 2)
      const stallCount = (world._marketStalls && world._marketStalls.length) || 0;
      if (stallCount < 2) {
        const spot = findPlazaSlot(anchorX, anchorY, 3, 8, T.MARKET_STALL, 3);
        if (spot && tryBuildPropAt(spot, T.MARKET_STALL, 'wood', 3, 'Built Market Stall',
            `PLAZA GROWTH: Mason ${this.name} built a Market Stall at (${spot.x},${spot.y})!`)) {
          return true;
        }
      }

      // 4. Plaza Flagstone Paving (up to 12 tiles around center/well) & up to 2 Plaza Benches
      const storedStone = world.getVillageStoredStone ? world.getVillageStoredStone() : ((world.stats && world.stats.storedStone) || 0);
      const storedWood = world.getVillageStoredWood ? world.getVillageStoredWood() : ((world.stats && world.stats.storedWood) || 0);
      if (storedStone >= 10) {
        let paved = 0;
        let openPave = null;
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const px = anchorX + dx;
            const py = anchorY + dy;
            if (!world.inBounds(px, py)) continue;
            if (world.grid[py][px].type === T.COBBLE_ROAD) { paved++; continue; }
            if (!openPave && isClearPlazaSlot(px, py, true)) openPave = { x: px, y: py };
          }
        }
        if (paved < 12 && openPave) {
          if ((this.inventory.stone || 0) >= 1) {
            if (Math.abs(openPave.x - this.x) + Math.abs(openPave.y - this.y) <= 1) {
              world.setTile(openPave.x, openPave.y, T.COBBLE_ROAD, null, this);
              if (world.roadGrid) {
                world.roadGrid[openPave.y * world.w + openPave.x] = 2;
                world._roadRev = (world._roadRev || 0) + 1;
              }
              this.inventory.stone--;
              if (world.markTerrainDirtyRect) world.markTerrainDirtyRect(openPave.x, openPave.y, openPave.x, openPave.y, false, 3);
              else world.terrainDirty = true;
              this.action = 'Paving Town Plaza flagstones';
              this._didStationaryWork = true;
              this.moveCooldown = 4;
              return true;
            }
            if (this.moveAdjacentTo(world, openPave.x, openPave.y)) {
              this.action = 'Heading to pave Town Plaza';
              return true;
            }
          } else if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 1, 28)) {
            return true;
          }
        }
      }

      if (storedWood >= 8 && world.grid) {
        let benchCount = 0;
        for (let dy = -5; dy <= 5; dy++) {
          for (let dx = -5; dx <= 5; dx++) {
            const bx = anchorX + dx;
            const by = anchorY + dy;
            if (world.inBounds(bx, by) && world.grid[by][bx].type === T.DECOR_BENCH) benchCount++;
          }
        }
        if (benchCount < 2) {
          const spot = findPlazaSlot(anchorX, anchorY, 2, 5, T.DECOR_BENCH, 3);
          if (spot && tryBuildPropAt(spot, T.DECOR_BENCH, 'wood', 2, 'Built Plaza Bench',
              `PLAZA GROWTH: Mason ${this.name} placed a bench in the Town Plaza at (${spot.x},${spot.y})!`)) {
            return true;
          }
        }
      }
      return false;
    },

    tryBuildIndustrialWorkshop(world, npcs, log = null, preferKind = '') {
      if (!world || !world.stats || !world.planIndustrialWorkshopSite || !world.completeIndustrialWorkshop) return false;
      const hwQuick = (world.stats.storedHardwood || 0) + ((this.inventory && this.inventory.hardwood) || 0);
      const grQuick = (world.stats.storedAshlar || 0) + ((this.inventory && this.inventory.ashlar) || 0);
      const hasCraftZoneForSilo = Boolean(world._zonedTileCount > 0 && world._zoneCounts && (world._zoneCounts.craft || 0) >= 9);
      const needsFirstSmokehouse = Boolean(
        world.countIndustrialWorkshops && world.countIndustrialWorkshops('smokehouse') === 0 &&
        world.isSmokehouseMature && world.isSmokehouseMature()
      );
      if ((hwQuick < 2 || grQuick < 2) && !hasCraftZoneForSilo && !needsFirstSmokehouse) return false; // O(1) zero-cost early-game fast-exit

      const defs = Sim.CONFIG && Sim.CONFIG.INDUSTRIAL_WORKSHOPS;
      if (!defs) return false;
      const prioritizeSmoke = preferKind === 'smokehouse' || this.calling === 'Provisioner' || needsFirstSmokehouse;
      const order = prioritizeSmoke
        ? ['smokehouse', 'grain_silo', 'masons_yard', 'storehouse', 'foundry']
        : ['grain_silo', 'masons_yard', 'smokehouse', 'storehouse', 'foundry'];
      const hasYard = Boolean(world.hasMasonsYard && world.hasMasonsYard());
      let availHw = -1;
      let availGr = -1;
      let availWood = -1;
      let availStone = -1;
      let pickKind = '';
      let useTier1Fallback = false;
      let fbWoodCost = 0;
      let fbStoneCost = 0;
      for (let i = 0; i < order.length; i++) {
        const k = order[i];
        const def = defs[k];
        if (!def) continue;
        const existCount = world.countIndustrialWorkshops ? world.countIndustrialWorkshops(k) : 0;
        if (world.canBuildNextFacility ? !world.canBuildNextFacility(k) : (existCount >= (def.maxCount || 1))) continue;
        if (k === 'foundry' && (!world._bloomeries || world._bloomeries.length === 0)) continue;
        const cost = world.getIndustrialWorkshopCost(k);
        if (!cost) continue;
        if (cost.tier === 1) {
          if (availWood < 0) availWood = world.getVillageMaterialAvailable('wood', this);
          if (availStone < 0) availStone = world.getVillageMaterialAvailable('stone', this);
          if (availWood < cost.wood || availStone < cost.stone) continue;
        } else {
          if (availHw < 0) availHw = world.getVillageMaterialAvailable('hardwood', this);
          if (availGr < 0) availGr = world.getVillageMaterialAvailable('ashlar', this);
          if (availHw < cost.hardwood || availGr < cost.ashlar) {
            // v2.9.6h: First mature Smokehouse may fall back to timber + stone so hunts/rot never stall waiting for Tier 2
            if (k === 'smokehouse' && existCount === 0 && needsFirstSmokehouse) {
              const fbW = hasYard ? 5 : 6;
              const fbS = hasYard ? 5 : 6;
              if (availWood < 0) availWood = world.getVillageMaterialAvailable('wood', this);
              if (availStone < 0) availStone = world.getVillageMaterialAvailable('stone', this);
              if (availWood >= fbW && availStone >= fbS) {
                pickKind = k;
                useTier1Fallback = true;
                fbWoodCost = fbW;
                fbStoneCost = fbS;
                break;
              }
            }
            continue;
          }
        }
        pickKind = k;
        break;
      }
      if (!pickKind) return false;
      if (world._wsPlanRetryUntil && world.tickCount < (world._wsPlanRetryUntil[pickKind] || 0)) return false;
      const cost = world.getIndustrialWorkshopCost(pickKind);
      let site = null;
      const cachedWs = this._wsPlanCache;
      const cAlley = (cachedWs && cachedWs.alleyPad !== undefined) ? cachedWs.alleyPad : 1;
      if (cachedWs && cachedWs.kind === pickKind && (world.tickCount - (cachedWs.tick || 0)) < 240 &&
          (!world.isFootprintClear || world.isFootprintClear(cachedWs.x0, cachedWs.y0, cachedWs.w, cachedWs.h, { alleyPad: cAlley, allowLotYard: cAlley === 0, allowTreesAndBushes: true, npcs }))) {
        site = cachedWs;
      } else {
        site = world.planIndustrialWorkshopSite(pickKind, npcs);
        if (!site) {
          if (world.logTaskBlocked) {
            world.logTaskBlocked(
              this,
              `stake ${defs[pickKind].name}`,
              world._lastWsPlanFailReason || 'no_site',
              world._lastWsPlanFailDetail || 'no valid footprint in Craft zone',
              [this.x, this.y]
            );
          }
          if (!world._wsPlanRetryUntil) world._wsPlanRetryUntil = Object.create(null);
          world._wsPlanRetryUntil[pickKind] = world.tickCount + 180;
          this._wsPlanCache = null;
          return false;
        }
        const sAlley = site.alleyPad !== undefined ? site.alleyPad : 1;
        this._wsPlanCache = { kind: pickKind, x0: site.x0, y0: site.y0, w: site.w, h: site.h, cx: site.cx, cy: site.cy, alleyPad: sAlley, tick: world.tickCount };
      }

      const dist = Math.abs(site.cx - this.x) + Math.abs(site.cy - this.y);
      if (dist <= 2) {
        if (useTier1Fallback) {
          const takenW = world.consumeVillageMaterial('wood', fbWoodCost, this);
          const takenS = world.consumeVillageMaterial('stone', fbStoneCost, this);
          if (takenW < fbWoodCost || takenS < fbStoneCost) return false;
        } else if (cost.tier === 1) {
          const takenW = cost.wood > 0 ? world.consumeVillageMaterial('wood', cost.wood, this) : 0;
          const takenS = cost.stone > 0 ? world.consumeVillageMaterial('stone', cost.stone, this) : 0;
          if (takenW < cost.wood || takenS < cost.stone) return false;
        } else {
          const takenHw = world.consumeVillageMaterial('hardwood', cost.hardwood, this);
          const takenGr = world.consumeVillageMaterial('ashlar', cost.ashlar, this);
          if (takenHw < cost.hardwood || takenGr < cost.ashlar) return false;
        }
        const ws = world.completeIndustrialWorkshop(pickKind, site.x0, site.y0, this, log);
        if (!ws) {
          this._wsPlanCache = null;
          return false;
        }
        this._wsPlanCache = null;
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
      if (world.logTaskBlocked) world.logTaskBlocked(this, `build ${defs[pickKind].name}`, 'unreachable', 'cannot reach planned workshop site', [site.cx, site.cy]);
      if (!world._wsPlanRetryUntil) world._wsPlanRetryUntil = Object.create(null);
      world._wsPlanRetryUntil[pickKind] = world.tickCount + 180;
      this._wsPlanCache = null;
      return false;
    }
  });
})();
