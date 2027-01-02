window.Sim = window.Sim || {};
// Sim.World prototype module: Ecology, Lighting, Seasons/Weather, Fire/Blazes, Physics, Crops & Wildlife
(() => {
  // Flat 128-entry TypedArray LUTs & zero-alloc scratch buffers to keep stepPhysics() monomorphic
  let _physLutReady = false;
  const _physCoolingLUT = new Float32Array(128);
  const _physIgnitionLUT = new Float32Array(128);
  const _physFirebreakLUT = new Uint8Array(128);
  const _physWoodStructLUT = new Uint8Array(128);
  const _physBuildStructLUT = new Uint8Array(128);
  const _physMaxChargesLUT = new Uint8Array(128);
  const _hearthAllowScratch = new Int8Array(512);
  const _csX0 = new Int16Array(64);
  const _csX1 = new Int16Array(64);
  const _csY0 = new Int16Array(64);
  const _csY1 = new Int16Array(64);
  const _physTally = new Int32Array(21);

  function ensurePhysLUTs() {
    if (_physLutReady) return;
    const cfg = Sim.CONFIG;
    if (!cfg || !cfg.TILES) return;
    const T = cfg.TILES;
    _physCoolingLUT.fill(0.08);
    _physIgnitionLUT.fill(1e9);
    _physFirebreakLUT.fill(0);
    _physWoodStructLUT.fill(0);
    _physBuildStructLUT.fill(0);
    _physMaxChargesLUT.fill(3);

    const keys = Object.keys(T);
    for (let i = 0; i < keys.length; i++) {
      const tp = T[keys[i]];
      if (!tp || typeof tp !== 'object') continue;
      const id = tp.id | 0;
      if (id < 0 || id >= 128) continue;
      _physCoolingLUT[id] = typeof tp.cooling === 'number' ? tp.cooling : 0.08;
      _physIgnitionLUT[id] = (typeof tp.ignition === 'number' && Number.isFinite(tp.ignition)) ? tp.ignition : 1e9;
      _physMaxChargesLUT[id] = tp.maxCharges || 3;
    }

    const fb = [
      T.COBBLE_ROAD, T.STONE_WALL, T.ASHLAR_WALL, T.STONE_BRIDGE,
      T.STONE_GRANARY, T.IRON_BAR_WALL, T.CELL_DOOR, T.WATER, T.CLIFF
    ];
    for (let i = 0; i < fb.length; i++) {
      if (fb[i] && (fb[i].id | 0) >= 0 && (fb[i].id | 0) < 128) {
        _physFirebreakLUT[fb[i].id | 0] = 1;
      }
    }

    const ws = [
      T.WOOD_WALL, T.WOOD_DOOR, T.WOOD_BRIDGE, T.WOOD_CRATE,
      T.DRYING_RACK, T.BED, T.WOOD_FLOOR, T.TORCH_POST
    ];
    for (let i = 0; i < ws.length; i++) {
      if (ws[i] && (ws[i].id | 0) >= 0 && (ws[i].id | 0) < 128) {
        _physWoodStructLUT[ws[i].id | 0] = 1;
      }
    }
    if (T.LOFT_STAIRS && (T.LOFT_STAIRS.id | 0) >= 0 && (T.LOFT_STAIRS.id | 0) < 128) {
      _physWoodStructLUT[T.LOFT_STAIRS.id | 0] = 2;
    }

    const bs = [T.WOOD_WALL, T.WOOD_DOOR, T.WOOD_FLOOR, T.LOFT_STAIRS];
    for (let i = 0; i < bs.length; i++) {
      if (bs[i] && (bs[i].id | 0) >= 0 && (bs[i].id | 0) < 128) {
        _physBuildStructLUT[bs[i].id | 0] = 1;
      }
    }
    _physLutReady = true;
  }

  Object.assign(Sim.World.prototype, {
  refreshEcoCounts() {
    const T = Sim.CONFIG.TILES;
    let bushes = 0;
    let trees = 0;
    let ripe = 0;
    let burningTotal = 0;
    let sBerries = 0;
    let sRations = 0;
    let memorials = 0;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const t = this.grid[y][x];
        if (t.type === T.BERRY_BUSH) {
          bushes++;
          ripe += t.berries;
        } else if (t.type === T.TREE) {
          trees++;
        } else if (t.type === T.MEMORIAL) {
          memorials++;
        } else if (t.storage && !t.onFire) {
          sBerries += t.storage.berries;
          sRations += t.storage.rations;
        }
      }
    }
    this.stats.bushCount = bushes;
    this.stats.treeCount = trees;
    this.stats.ripeBerries = ripe;
    this.stats.storedBerries = sBerries;
    this.stats.storedRations = sRations;
    this.stats.memorials = memorials;
  },

  getStorageUsed(st) {
    if (!st) return 0;
    return (st.berries || 0) + (st.rations || 0) + (st.wood || 0) + (st.stone || 0) +
           (st.grain || 0) + (st.smokedMeat || 0) + (st.curedLeather || 0) +
           (st.rawMeat || 0) + (st.rawHide || 0) +
           (st.rawFish || 0) + (st.smokedFish || 0) +
           (st.ore || 0) + (st.ingot || 0) + (st.hardwood || 0) + (st.ashlar || 0) +
           (st.herbs || 0) + (st.poultice || 0) + (st.frostTonic || 0) +
           (st.calmingDraught || 0) + (st.nightshade || 0) + (st.poisonVial || 0);
  },

  isNearTreeOrWaterForBush(x, y) {
    if (this.isNearWater && this.isNearWater(x, y, 4)) return true;
    const T = Sim.CONFIG.TILES;
    for (let dy = -2; dy <= 2; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.h) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= this.w) continue;
        const tp = this.grid[ny][nx].type;
        if (tp === T.TREE || tp === T.IRONWOOD_TREE) return true;
      }
    }
    return false;
  },

  isClearOfVillageForBush(x, y, townRadius = 9, checkUnlocked = false) {
    if (!this.inBounds(x, y)) return false;
    const W = this.w;
    const idx = y * W + x;
    if (checkUnlocked && (this.grid[y][x].frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(x, y)))) {
      return false;
    }
    const ax = (this.spawnAnchorX !== undefined && this.spawnAnchorX >= 0) ? this.spawnAnchorX : (W >> 1);
    const ay = (this.spawnAnchorY !== undefined && this.spawnAnchorY >= 0) ? this.spawnAnchorY : (this.h >> 1);
    const ddx = x - ax;
    const ddy = y - ay;
    if (ddx * ddx + ddy * ddy < townRadius * townRadius) return false;
    if (this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(x, y)) return false;
    if (this.overlapsAnyPlannedProject && this.overlapsAnyPlannedProject(x, y, 0, 0)) return false;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= W) continue;
        const nIdx = ny * W + nx;
        if (this.roadGrid && this.roadGrid[nIdx] > 0) return false;
        if (this.lotEstateGrid && this.lotEstateGrid[nIdx] > 0) return false;
        if (this.roomGrid && this.roomGrid[nIdx] > 0) return false;
        const nt = this.grid[ny][nx].type;
        if (this.isEnclosureBarrier && this.isEnclosureBarrier(nt)) return false;
        if (Sim.isAnyDoorTile && Sim.isAnyDoorTile(nt)) return false;
      }
    }
    if (this.roomGrid && this.roomGrid[idx] > 0) return false;
    return true;
  },

  trySeedBerryBush(x, y, allowAsh = false, minSpacing = 2) {
    if (this.season === 'Winter') return false;
    const T = Sim.CONFIG.TILES;
    if (this.stats.bushCount >= (Sim.CONFIG.MAX_BUSHES || 110)) return false;
    if (!this.inBounds(x, y)) return false;
    const target = this.grid[y][x];
    const validSoil = target.type === T.GRASS || target.type === T.DIRT || (allowAsh && target.type === T.ASH);
    if (!validSoil || target.isIndoors || target.onFire || target.temp > 38 || this.isAdjacentToAnyDoor(x, y)) return false;
    if (!this.isClearOfVillageForBush(x, y, 8, true)) return false;

    // Cohesive thicket clustering: expand existing thickets up to 6 tiles, or start new thickets near trees/water >= 4 tiles apart
    let adjBushes = 0;
    let nearBushes = 0;
    let farBushes = 0;
    for (let dy = -4; dy <= 4; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.h) continue;
      const ady = dy < 0 ? -dy : dy;
      for (let dx = -4; dx <= 4; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= this.w) continue;
        if (this.grid[ny][nx].type !== T.BERRY_BUSH) continue;
        const adx = dx < 0 ? -dx : dx;
        const cheb = adx > ady ? adx : ady;
        farBushes++;
        if (cheb <= 2) nearBushes++;
        if (cheb <= 1) adjBushes++;
      }
    }
    if (adjBushes >= 1) {
      if (nearBushes >= 6) return false;
    } else {
      if (farBushes > 0 || !this.isNearTreeOrWaterForBush(x, y)) return false;
    }

    this.setTile(x, y, T.BERRY_BUSH);
    this.grid[y][x].berries = 1;
    this.stats.bushCount++;
    this.stats.ripeBerries++;
    return true;
  },

  trySeedTimberTree(x, y, minSpacing = 2) {
    if (this.season === 'Winter') return false;
    const T = Sim.CONFIG.TILES;
    if (this.stats.treeCount >= (Sim.CONFIG.MAX_TREES || 420)) return false;
    if (!this.inBounds(x, y)) return false;
    const cellIdx = y * this.w + x;
    if (this.roadGrid && this.roadGrid[cellIdx] > 0) return false;
    if (this.lotEstateGrid && this.lotEstateGrid[cellIdx] > 0) return false;
    const target = this.grid[y][x];
    const validSoil = target.type === T.GRASS || target.type === T.DIRT || target.type === T.ASH;
    if (!validSoil || target.isIndoors || target.onFire || target.temp > 38 || this.isAdjacentToAnyDoor(x, y)) return false;

    for (let dy = -minSpacing; dy <= minSpacing; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.h) continue;
      for (let dx = -minSpacing; dx <= minSpacing; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= this.w) continue;
        const nt = this.grid[ny][nx].type;
        if (nt === T.TREE || nt === T.IRONWOOD_TREE || this.isEnclosureBarrier(nt) ||
            nt === T.CAMPFIRE || nt === T.HEARTH || nt === T.BLOOMERY || nt.isStorage) {
          return false;
        }
      }
    }

    this.setTile(x, y, T.TREE);
    this.stats.treeCount++;
    this.stats.saplingsPlanted = (this.stats.saplingsPlanted || 0) + 1;
    return true;
  },

  scatterHerbPatches(clusterCount) {
    const T = Sim.CONFIG.TILES;
    const maxPatches = Sim.CONFIG.MAX_HERB_PATCHES || 34;
    let placed = 0;
    for (let c = 0; c < clusterCount && placed < maxPatches; c++) {
      let cx = -1;
      let cy = -1;
      for (let t = 0; t < 24; t++) {
        const candX = 3 + Math.floor(Math.random() * (this.w - 6));
        const candY = 3 + Math.floor(Math.random() * (this.h - 6));
        const ct = this.grid[candY][candX];
        if (!ct || ct.type !== T.GRASS || ct.isIndoors) continue;
        let nearWater = false;
        let nearTree = false;
        if (this.isNearWater ? this.isNearWater(candX, candY, 6) : false) nearWater = true;
        if (!nearWater) {
          for (let dy = -2; dy <= 2 && !nearTree; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const nx = candX + dx;
              const ny = candY + dy;
              if (this.inBounds(nx, ny) && this.grid[ny][nx].type === T.TREE) {
                nearTree = true;
                break;
              }
            }
          }
        }
        if (nearWater || nearTree || (ct.moisture || 0) >= 0.45) {
          cx = candX;
          cy = candY;
          break;
        }
      }
      if (cx < 0) continue;
      const inCluster = 2 + (Math.random() < 0.45 ? 1 : 0);
      for (let k = 0; k < inCluster && placed < maxPatches; k++) {
        const ox = cx + Math.floor(Math.random() * 3) - 1;
        const oy = cy + Math.floor(Math.random() * 3) - 1;
        if (!this.inBounds(ox, oy)) continue;
        const ot = this.grid[oy][ox];
        if (ot && ot.type === T.GRASS && !ot.isIndoors) {
          this.setTile(ox, oy, T.HERB_PATCH, null, null, true);
          this.grid[oy][ox].charges = T.HERB_PATCH.maxCharges || 3;
          placed++;
        }
      }
    }
  },

  isFireLit(tile) {
    if (!tile || tile.onFire) return false;
    const T = Sim.CONFIG.TILES;
    if (tile.type === T.CAMPFIRE) return tile.fuel > 0 && tile.temp >= 65;
    if (tile.type === T.HEARTH) return tile.fuel > 0 && tile.temp >= 55;
    if (tile.type === T.BLOOMERY) return tile.fuel > 0 && tile.temp >= 85;
    return false;
  },

  isExteriorLampHours() {
    return this.hour >= 18.0 || this.hour < 6.0;
  },

  isDuskOrDarkStorm() {
    // v1.1.7b: Exterior lamps strictly sleep during daytime hours (06:00–18:00), even during daytime storms!
    return this.hour >= 18.0 || this.hour < 6.0;
  },

  isNightDark() {
    return this.hour >= 19.5 || this.hour < 5.5;
  },

  getLightLevelAt(x, y) {
    if (!this.inBounds(x, y) || !this.lightGrid) return 0;
    return this.lightGrid[y * this.w + x];
  },

  getPorchLanternEstateId(x, y, idx = -1) {
    const cellIdx = idx >= 0 ? idx : (y * this.w + x);
    let eid = this.structureEstateGrid[cellIdx] || 0;
    if (eid === 0) {
      const bRm = this.wallBordersIndoorRoom(x, y);
      if (bRm > 0) eid = this._roomEstateId[bRm] || 0;
    }
    if (eid === 0 && this.ruinEstateGrid) {
      eid = this.ruinEstateGrid[cellIdx] || 0;
    }
    return eid;
  },

  getLampPostEstateId(x, y, idx = -1) {
    if (!this.inBounds(x, y)) return 0;
    const tile = this.grid[y][x];
    if (!tile || !tile.type.isLamp || tile.isCivicLamp) return 0;
    const cellIdx = idx >= 0 ? idx : (y * this.w + x);
    const lotEid = this.lotEstateGrid ? (this.lotEstateGrid[cellIdx] || 0) : 0;
    if (lotEid > 0) {
      tile.lampEstateId = lotEid;
      return lotEid;
    }
    return tile.lampEstateId || 0;
  },

  isEstateLampLitAllowed(eid) {
    if (!eid || eid <= 0) return false;
    const est = this._estateById[eid];
    if (!est || est.roomCount < 1) return false;
    if (est.isGaol || est.isTavern) {
      return this.hasLivingVillageAdult();
    }
    const roster = this._npcsRef;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isExiled || o.isCondemned) continue;
        if (o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === eid) {
          return true;
        }
      }
      return false;
    }
    return false;
  },

  getLampStatusInfo(x, y, idx = -1, forPorch = false) {
    if (!this.inBounds(x, y)) {
      return { active: false, status: 'Unlit (Daytime)', estateId: 0, isEstateOwned: false };
    }
    const cellIdx = idx >= 0 ? idx : (y * this.w + x);
    const tile = this.grid[y][x];
    const T = Sim.CONFIG.TILES;

    if (forPorch) {
      const pState = this.porchLanternGrid ? this.porchLanternGrid[cellIdx] : 0;
      if (pState === 0 || !this.isWallTile(tile.type)) {
        if (this.porchLanternGrid && pState > 0) this.porchLanternGrid[cellIdx] = 0;
        return { active: false, status: 'Unlit (Daytime)', estateId: 0, isEstateOwned: true };
      }
      const eid = this.getPorchLanternEstateId(x, y, cellIdx);
      if (!this.isExteriorLampHours()) {
        return { active: false, status: 'Unlit (Daytime)', estateId: eid, isEstateOwned: true };
      }
      if (!this.isEstateLampLitAllowed(eid)) {
        return { active: false, status: 'Dark (Abandoned Estate)', estateId: eid, isEstateOwned: true };
      }
      if (pState === 2) {
        return { active: false, status: 'Snuffed!', estateId: eid, isEstateOwned: true };
      }
      return { active: true, status: 'Lit', estateId: eid, isEstateOwned: true };
    }

    if (!tile.type.isLamp) {
      return { active: false, status: 'Unlit (Daytime)', estateId: 0, isEstateOwned: false };
    }
    const eid = this.getLampPostEstateId(x, y, cellIdx);
    const isEstateOwned = eid > 0;

    if (!this.isExteriorLampHours()) {
      return { active: false, status: 'Unlit (Daytime)', estateId: eid, isEstateOwned };
    }
    if (isEstateOwned) {
      if (!this.isEstateLampLitAllowed(eid)) {
        return { active: false, status: 'Dark (Abandoned Estate)', estateId: eid, isEstateOwned: true };
      }
    } else if (!this.hasLivingVillageAdult()) {
      return { active: false, status: 'Dark (Abandoned Estate)', estateId: 0, isEstateOwned: false };
    }

    if (tile.lampOutReason === 'snuffed') {
      return { active: false, status: 'Snuffed!', estateId: eid, isEstateOwned };
    }
    if (tile.lampOutReason === 'doused') {
      return { active: false, status: 'Doused by Rain', estateId: eid, isEstateOwned };
    }
    return { active: true, status: 'Lit', estateId: eid, isEstateOwned };
  },

  mountPorchLantern(x, y, builderNpc = null) {
    if (!this.inBounds(x, y) || !this.porchLanternGrid) return false;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[y][x];
    if (!this.isWallTile(tile.type)) return false;
    const idx = y * this.w + x;
    this.porchLanternGrid[idx] = 1;
    tile.lampOutReason = '';
    tile.lampSnuffedUntil = 0;
    if (builderNpc && typeof builderNpc === 'object') {
      tile.porchBuilderId = builderNpc.id || 0;
      tile.porchBuilderName = builderNpc.name || '';
    }
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x, y, x, y, false, 3);
    else this.terrainDirty = true;
    this.lightDirty = true;
    this.recalculateLightGrid();
    return true;
  },

  isPorchLanternActive(x, y, idx = -1) {
    return this.getLampStatusInfo(x, y, idx, true).active;
  },

  isLampPostActive(x, y, idx = -1) {
    return this.getLampStatusInfo(x, y, idx, false).active;
  },

  snuffLampAt(x, y, actor = null) {
    if (!this.inBounds(x, y)) return false;
    const idx = y * this.w + x;
    const tile = this.grid[y][x];
    let snuffed = false;

    if (tile.type.isLamp && this.isLampPostActive(x, y, idx)) {
      tile.lampLit = false;
      tile.lampOutReason = 'snuffed';
      tile.lampSnuffedUntil = this.tickCount + 720;
      tile.lampSnuffedTick = this.tickCount;
      tile.lampSnuffedById = actor ? actor.id : 0;
      snuffed = true;
    } else if (this.porchLanternGrid && this.porchLanternGrid[idx] === 1 && this.isPorchLanternActive(x, y, idx)) {
      this.porchLanternGrid[idx] = 2;
      tile.lampOutReason = 'snuffed';
      tile.lampSnuffedUntil = this.tickCount + 720;
      tile.lampSnuffedTick = this.tickCount;
      tile.lampSnuffedById = actor ? actor.id : 0;
      snuffed = true;
    }

    if (!snuffed) return false;
    this.stats.snuffedLamps = (this.stats.snuffedLamps || 0) + 1;
    if (actor) {
      actor.snuffedLampTimer = 260;
    }
    this.lightDirty = true;
    this.recalculateLightGrid();
    return true;
  },

  relightLampAt(x, y) {
    if (!this.inBounds(x, y)) return false;
    const idx = y * this.w + x;
    const tile = this.grid[y][x];
    let relit = false;

    if (tile.type.isLamp && (tile.lampOutReason !== '' || !tile.lampLit)) {
      tile.lampOutReason = '';
      tile.lampSnuffedUntil = 0;
      tile.lampLit = this.isLampPostActive(x, y, idx);
      relit = true;
    } else if (this.porchLanternGrid && this.porchLanternGrid[idx] === 2) {
      this.porchLanternGrid[idx] = 1;
      tile.lampOutReason = '';
      tile.lampSnuffedUntil = 0;
      relit = true;
    }

    if (relit) {
      this.lightDirty = true;
      this.recalculateLightGrid();
    }
    return relit;
  },

  onDuskLampCycleStart() {
    const pg = this.porchLanternGrid;
    const W = this.w;
    for (let y = 0; y < this.h; y++) {
      const row = this.grid[y];
      const rOff = y * W;
      for (let x = 0; x < W; x++) {
        const idx = rOff + x;
        const tile = row[x];
        if (pg && pg[idx] === 2) {
          pg[idx] = 1;
          tile.lampOutReason = '';
          tile.lampSnuffedUntil = 0;
        } else if (tile.type.isLamp && tile.lampOutReason !== '') {
          const eid = this.getLampPostEstateId(x, y, idx);
          if (eid > 0 && this.isEstateLampLitAllowed(eid)) {
            tile.lampOutReason = '';
            tile.lampSnuffedUntil = 0;
          }
        }
      }
    }
    this.lightDirty = true;
  },

  findRecentSnuffedLampNear(cx, cy, radius = 5, maxAgeTicks = 520) {
    const minY = Math.max(0, cy - radius);
    const maxY = Math.min(this.h - 1, cy + radius);
    const minX = Math.max(0, cx - radius);
    const maxX = Math.min(this.w - 1, cx + radius);
    let best = null;
    let bestD = 999;

    for (let y = minY; y <= maxY; y++) {
      const rOff = y * this.w;
      for (let x = minX; x <= maxX; x++) {
        const t = this.grid[y][x];
        const isPorch = this.porchLanternGrid && this.porchLanternGrid[rOff + x] > 0;
        if (!t.type.isLamp && !isPorch) continue;
        if (t.lampSnuffedTick < 0 || (this.tickCount - t.lampSnuffedTick) > maxAgeTicks) continue;
        const d = Math.abs(x - cx) + Math.abs(y - cy);
        if (d <= radius && d < bestD) {
          bestD = d;
          best = {
            x,
            y,
            isPorch: Boolean(isPorch),
            snuffedById: t.lampSnuffedById || 0,
            tick: t.lampSnuffedTick
          };
        }
      }
    }
    return best;
  },

  // Strictly validates that a solid TORCH_POST / STONE_BRAZIER sits on a clean shoulder and NEVER blocks doors, bridges, or alleys!
  canPlaceLampPostAt(x, y, minLampSpacing = 7) {
    if (x < 2 || y < 2 || x >= this.w - 2 || y >= this.h - 2) return false;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[y][x];
    const tp = tile.type;
    if (tile.isIndoors || tile.onFire) return false;
    if (this.hasProtectedCorpseOrCrimeScene(x, y)) return false;
    if (tp !== T.GRASS && tp !== T.DIRT && tp !== T.ASH) return false;
    if (tile.traffic >= 0.72) return false; // Keep packed main street centers clear; place on road shoulders!
    if (this.isBridgeApproachTile(x, y)) return false;

    // 1. Strict 2-tile Manhattan buffer around ALL Wood Doors & 1-tile Chebyshev buffer around open Campfires!
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (!this.inBounds(nx, ny)) continue;
        const ntp = this.grid[ny][nx].type;
        if (Math.abs(dx) + Math.abs(dy) <= 2 && this.isAnyDoorTile(ntp)) {
          return false;
        }
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && ntp === T.CAMPFIRE) {
          return false;
        }
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (ntp === T.CROP_PLOT || ntp === T.LIVESTOCK_PADDOCK) &&
            (this.grid[ny][nx].isPlotGate || (Math.abs(dx) + Math.abs(dy) === 1))) {
          return false;
        }
      }
    }

    // 2. Pinch-point & alley check: at most 1 adjacent wall/obstacle, and >= 3 of 4 orthogonal neighbors must remain walkable!
    if (this.countAdjacentWalls(x, y) > 1) return false;
    let walkableOrth = 0;
    const ox0 = this.grid[y][x + 1];
    const ox1 = this.grid[y][x - 1];
    const oy0 = this.grid[y + 1][x];
    const oy1 = this.grid[y - 1][x];
    if (ox0.type.walkable && !ox0.type.isStorage && ox0.type !== T.CAMPFIRE) walkableOrth++;
    if (ox1.type.walkable && !ox1.type.isStorage && ox1.type !== T.CAMPFIRE) walkableOrth++;
    if (oy0.type.walkable && !oy0.type.isStorage && oy0.type !== T.CAMPFIRE) walkableOrth++;
    if (oy1.type.walkable && !oy1.type.isStorage && oy1.type !== T.CAMPFIRE) walkableOrth++;
    if (walkableOrth < 3) return false;

    // 3. Minimum spacing between lamp posts so the valley never gets spammed!
    if (minLampSpacing > 0) {
      const minY = Math.max(0, y - minLampSpacing);
      const maxY = Math.min(this.h - 1, y + minLampSpacing);
      const minX = Math.max(0, x - minLampSpacing);
      const maxX = Math.min(this.w - 1, x + minLampSpacing);
      for (let sy = minY; sy <= maxY; sy++) {
        for (let sx = minX; sx <= maxX; sx++) {
          if (sx === x && sy === y) continue;
          if (this.grid[sy][sx].type.isLamp && (Math.abs(sx - x) + Math.abs(sy - y)) < minLampSpacing) {
            return false;
          }
        }
      }
    }
    return true;
  },

  _stampLightSource(cx, cy, radius, peak, indoorRoomOnly = 0) {
    const W = this.w;
    const H = this.h;
    const lg = this.lightGrid;
    const T = Sim.CONFIG.TILES;
    const minY = Math.max(0, cy - radius);
    const maxY = Math.min(H - 1, cy + radius);
    const minX = Math.max(0, cx - radius);
    const maxX = Math.min(W - 1, cx + radius);
    const invSpan = 1 / (radius + 0.85);

    for (let y = minY; y <= maxY; y++) {
      const ady = y >= cy ? (y - cy) : (cy - y);
      const rOff = y * W;
      for (let x = minX; x <= maxX; x++) {
        const adx = x >= cx ? (x - cx) : (cx - x);
        const octDist = adx >= ady ? (adx + ady * 0.42) : (ady + adx * 0.42);
        if (octDist > radius + 0.35) continue;
        if (indoorRoomOnly > 0) {
          const nt = this.grid[y][x];
          // Indoor hearths illuminate their room and spill gently out adjacent doorways / barred gaol windows, not through solid exterior stone walls!
          if (!nt.isIndoors && !nt.type.isDoor && nt.type !== T.IRON_BAR_WALL) {
            if (adx + ady > 2) continue;
            let nearOpening = false;
            if (x + 1 < W && (this.grid[y][x + 1].type.isDoor || this.grid[y][x + 1].type === T.IRON_BAR_WALL)) nearOpening = true;
            else if (x - 1 >= 0 && (this.grid[y][x - 1].type.isDoor || this.grid[y][x - 1].type === T.IRON_BAR_WALL)) nearOpening = true;
            else if (y + 1 < H && (this.grid[y + 1][x].type.isDoor || this.grid[y + 1][x].type === T.IRON_BAR_WALL)) nearOpening = true;
            else if (y - 1 >= 0 && (this.grid[y - 1][x].type.isDoor || this.grid[y - 1][x].type === T.IRON_BAR_WALL)) nearOpening = true;
            if (!nearOpening) continue;
          }
        }
        const val = Math.max(18, Math.round(peak * (1 - octDist * invSpan)));
        const idx = rOff + x;
        if (val > lg[idx]) lg[idx] = val;
      }
    }
  },

  recalculateLightGrid() {
    if (!this.lightGrid) return;
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const lg = this.lightGrid;
    const pg = this.porchLanternGrid;
    lg.fill(0);

    const lampHours = this.isExteriorLampHours();
    const activeBurning = this._activeBurningCount || 0;
    this.refreshEstateResidentCache();

    let porchTotal = 0;
    let streetTotal = 0;
    let litTotal = 0;

    for (let y = 0; y < H; y++) {
      const row = this.grid[y];
      const rOff = y * W;
      for (let x = 0; x < W; x++) {
        const idx = rOff + x;
        const tile = row[x];
        const tp = tile.type;

        if (tile.onFire) {
          if (activeBurning <= 24 ||
              (activeBurning <= 80 ? (((x + y) & 1) === 0) : (((x & 3) === 0) && ((y & 3) === 0)))) {
            this._stampLightSource(x, y, 5, 255, 0);
          }
        }

        if (tp === T.CAMPFIRE && tile.fuel > 0) {
          this._stampLightSource(x, y, 4, 240, 0);
        } else if (tp === T.HEARTH && tile.fuel > 0) {
          this._stampLightSource(x, y, 4, 225, tile.isIndoors ? tile.roomId : 0);
        } else if (tp === T.STORY_FIREPIT && !tile.onFire) {
          this._stampLightSource(x, y, 4, 225, 0);
        } else if (tp === T.STONE_BRAZIER || tp === T.TORCH_POST || tp === T.CARVED_LANTERN) {
          streetTotal++;
          const indoorCivicBrazier = (tp === T.STONE_BRAZIER && tile.isIndoors && tile.isCivicLamp && !tile.onFire && tile.lampOutReason !== 'snuffed');
          const carvedLit = (tp === T.CARVED_LANTERN && lampHours && !tile.onFire);
          const postActive = indoorCivicBrazier || carvedLit || (lampHours && !tile.onFire && this.isLampPostActive(x, y, idx));
          tile.lampLit = postActive;
          if (postActive) {
            litTotal++;
            const rad = indoorCivicBrazier ? 5 : ((tp === T.STONE_BRAZIER || tp === T.CARVED_LANTERN) ? 4 : 3);
            const inten = indoorCivicBrazier ? 235 : (tp === T.STONE_BRAZIER ? 225 : (tp === T.CARVED_LANTERN ? 215 : 195));
            this._stampLightSource(x, y, rad, inten, indoorCivicBrazier ? tile.roomId : 0);
          }
        } else if (tp === T.MEMORIAL && lampHours && tile.burialKind !== 'pariah') {
          this._stampLightSource(x, y, 2, 115, 0);
        } else if (tp === T.COUNCIL_DAIS) {
          this._stampLightSource(x, y, 5, 235, tile.isIndoors ? tile.roomId : 0);
        } else if (tp === T.BALLOT_URN) {
          const voteLive = Boolean(this.activeVoteSession && !this.activeVoteSession.tallied && this.activeVoteSession.doorsOpen !== false);
          this._stampLightSource(x, y, 4, voteLive ? 235 : 205, tile.isIndoors ? tile.roomId : 0);
        }

        if (pg && pg[idx] > 0) {
          if (!this.isWallTile(tp)) {
            pg[idx] = 0;
          } else {
            porchTotal++;
            if (lampHours && this.isPorchLanternActive(x, y, idx)) {
              litTotal++;
              // Center porch lantern throw slightly toward adjacent exterior door / front stoop!
              let lx = x;
              let ly = y;
              if (x + 1 < W && row[x + 1].type.isDoor) lx = x + 1;
              else if (x - 1 >= 0 && row[x - 1].type.isDoor) lx = x - 1;
              else if (y + 1 < H && this.grid[y + 1][x].type.isDoor) ly = y + 1;
              else if (y - 1 >= 0 && this.grid[y - 1][x].type.isDoor) ly = y - 1;
              this._stampLightSource(lx, ly, 3, 195, 0);
              if (lg[idx] < 195) lg[idx] = 195;
            }
          }
        }
      }
    }

    if (lampHours && this.seasonalDecor && this.seasonalDecor.length > 0) {
      const sdMap = Sim.CONFIG && Sim.CONFIG.SEASONAL_DECOR;
      for (let di = 0; di < this.seasonalDecor.length; di++) {
        const dec = this.seasonalDecor[di];
        if (!dec || !dec.lit) continue;
        const def = sdMap ? sdMap[dec.kind] : null;
        if (!def) continue;
        litTotal++;
        this._stampLightSource(dec.x, dec.y, def.lightRadius || 3, def.lightIntensity || 190, 0);
      }
    }

    if (this.mootHall && this.mootHall.roomId > 0) {
      const mh = this.mootHall;
      const mRm = this.getRoomById ? this.getRoomById(mh.roomId) : null;
      if (mRm) {
        for (let my = mRm.minY; my <= mRm.maxY; my++) {
          const mOff = my * W;
          for (let mx = mRm.minX; mx <= mRm.maxX; mx++) {
            const mIdx = mOff + mx;
            if (this.roomGrid[mIdx] === mRm.id && lg[mIdx] < 150) lg[mIdx] = 150;
          }
        }
      }
    }

    this.stats.porchLanterns = porchTotal;
    this.stats.streetLamps = streetTotal;
    this.stats.litLamps = litTotal;
    this.lightDirty = false;
    this._lastLightEvalTick = this.tickCount;
    this._lastLightDuskMask = lampHours ? 1 : 0;
  },

  getSeasonIndex(seasonName = this.season) {
    if (seasonName === 'Summer') return 1;
    if (seasonName === 'Autumn') return 2;
    if (seasonName === 'Winter') return 3;
    return 0;
  },

  isCurrentSeasonFestival() {
    const sIdx = this.getSeasonIndex(this.season);
    return (((this.yearFestivalMask || 0) & (1 << sIdx)) !== 0);
  },

  formatFestivalMask(mask = this.yearFestivalMask, short = true) {
    const m = (mask || 0) & 15;
    if (m === 0) return 'None';
    const labels = short ? ['Spr', 'Sum', 'Aut', 'Win'] : ['Spring', 'Summer', 'Autumn', 'Winter'];
    let out = '';
    for (let i = 0; i < 4; i++) {
      if ((m & (1 << i)) !== 0) {
        out = out ? (short ? `${out},${labels[i]}` : `${out}, ${labels[i]}`) : labels[i];
      }
    }
    return out || 'None';
  },

  rollYearFestivalMask(announce = true) {
    const r = Math.random();
    // Guarantee every year rolls 1-2 active festival seasons (80% two-season, 20% one-season; never dead 0-mask)
    const count = r < 0.80 ? 2 : 1;
    let mask = 0;
    if (count === 1) {
      const a = Math.floor(Math.random() * 4) & 3;
      mask = 1 << a;
    } else {
      const a = Math.floor(Math.random() * 4) & 3;
      const b = (a + 1 + Math.floor(Math.random() * 3)) & 3;
      mask = (1 << a) | (1 << b);
    }
    this.yearFestivalMask = mask;
    this.festivalMaskYear = this.year || 1;
    const shortTags = this.formatFestivalMask(mask, true);
    const longTags = this.formatFestivalMask(mask, false);
    if (Sim.Logger && Sim.Logger.record) {
      Sim.Logger.record(
        'SEASON',
        mask === 0
          ? `Year ${this.festivalMaskYear} Festival Calendar: Quiet year (no seasonal festivals scheduled)`
          : `Year ${this.festivalMaskYear} Festival Calendar: ${longTags}`,
        { subtype: 'festival_calendar', year: this.festivalMaskYear, yearFestivalMask: mask, festivals: shortTags },
        this
      );
    }
    if (announce && this.log) {
      if (mask === 0) {
        this.log(`Year ${this.festivalMaskYear} looks to be a quiet year—no seasonal festivals planned.`, 'season');
      } else {
        this.log(`Year ${this.festivalMaskYear} festival calendar set: townsfolk will decorate for ${longTags}.`, 'season');
      }
    }
    return mask;
  },

  updateSeasonFromDay(announce = false) {
    const dps = Sim.CONFIG.DAYS_PER_SEASON || 7;
    const yearLen = dps * 4;
    this.year = Math.floor((this.day - 1) / yearLen) + 1;
    if (this.festivalMaskYear !== this.year || !(this.yearFestivalMask > 0)) {
      this.rollYearFestivalMask(announce);
    }
    const dayOfYear = (this.day - 1) % yearLen;
    const sIdx = Math.floor(dayOfYear / dps);
    const dayInSeason = (dayOfYear % dps) + (this.hour / 24);
    this.seasonProgress = Math.max(0, Math.min(1, dayInSeason / dps));
    const prevSeason = this.season;
    const nextSeason = (Sim.CONFIG.SEASONS && Sim.CONFIG.SEASONS[sIdx]) || 'Spring';
    const changed = nextSeason !== prevSeason;
    this.season = nextSeason;

    if (changed) {
      if (prevSeason === 'Winter' && nextSeason === 'Spring') {
        this._survivedWinterCount = (this._survivedWinterCount || 0) + 1;
        if (Sim.Meta) Sim.Meta.discover('wonder_year1_winter', { world: this });
      }
      if (announce && this.awardCivicMarks) {
        this.awardCivicMarks(8, 'season_change', false);
      }
      if (this.season === 'Winter') {
        if (this.weather === 'Rain' || this.weather === 'Drought') {
          this.weather = this.weather === 'Rain' ? 'Snow' : 'Clear';
        } else if (Math.random() < 0.58) {
          this.weather = 'Snow';
          this.weatherTimer = 190 + Math.floor(Math.random() * 180);
        }
      } else if (this.season !== 'Winter' && this.weather === 'Snow') {
        this.weather = 'Rain';
      }
      if (announce && this.log) {
        if (this.season === 'Spring') {
          this.log(`Year ${this.year} Spring thaw arrives—rains return and wild berry shoots awaken.`, 'season');
        } else if (this.season === 'Summer') {
          this.log(`Year ${this.year} Summer heat settles over the valley—berries ripen fast, dry brush sparks easily.`, 'season');
        } else if (this.season === 'Autumn') {
          this.log(`Year ${this.year} Autumn winds turn the brush gold—villagers hurry to cure rations & chop firewood before Winter!`, 'season');
        } else if (this.season === 'Winter') {
          this.log(`DEEP WINTER descends (Y${this.year})! Sub-zero nights freeze the valley and wild berry bushes go dormant.`, 'season');
        }
      }
    }
  },

  computeTargetAmbientTemp() {
    const dps = Sim.CONFIG.DAYS_PER_SEASON || 7;
    const yearLen = dps * 4;
    const dayOfYear = (this.day - 1) % yearLen;
    const sIdx = Math.floor(dayOfYear / dps) & 3;
    const prog = Math.max(0, Math.min(1, ((dayOfYear % dps) + (this.hour / 24)) / dps));

    // Seasonal plateaus: Spring 11C, Summer 20C, Autumn 8C, Winter -10C
    // Smoothly blend across the outer 26% (~1.8 days) of each season boundary so Day 29 00:00 never snaps!
    const bases = [11, 20, 8, -10];
    const swings = [10, 12, 10, 12];
    let seasonBase = bases[sIdx];
    let swing = swings[sIdx];
    const blendZone = 0.26;

    if (prog < blendZone) {
      const prevIdx = (sIdx + 3) & 3;
      const midBase = 0.5 * (bases[prevIdx] + bases[sIdx]);
      const midSwing = 0.5 * (swings[prevIdx] + swings[sIdx]);
      const t = prog / blendZone;
      const s = t * t * (3 - 2 * t);
      seasonBase = midBase + (bases[sIdx] - midBase) * s;
      swing = midSwing + (swings[sIdx] - midSwing) * s;
    } else if (prog > 1 - blendZone) {
      const nextIdx = (sIdx + 1) & 3;
      const midBase = 0.5 * (bases[sIdx] + bases[nextIdx]);
      const midSwing = 0.5 * (swings[sIdx] + swings[nextIdx]);
      const t = (prog - (1 - blendZone)) / blendZone;
      const s = t * t * (3 - 2 * t);
      seasonBase = bases[sIdx] + (midBase - bases[sIdx]) * s;
      swing = swings[sIdx] + (midSwing - swings[sIdx]) * s;
    }

    const dayWave = Math.sin(((this.hour - 8) / 24) * Math.PI * 2);
    const weatherOffset = (this.weather === 'Rain' || this.weather === 'Snow')
      ? -3.5
      : (this.weather === 'Drought' ? 5.5 : 0);
    return seasonBase + dayWave * swing + weatherOffset;
  },

  createBlaze(cause, x, y, actor = null) {
    const blaze = {
      id: ++this.nextBlazeId,
      cause, // 'arson' | 'ember' | 'drought'
      originX: x,
      originY: y,
      lastX: x,
      lastY: y,
      burnedTiles: 1,
      activeBurningTiles: 1,
      actorId: actor ? actor.id : 0,
      actorName: actor ? actor.name : '',
      actorRole: actor ? (actor.getRoleLabel ? actor.getRoleLabel() : (actor.calling || 'Villager')) : '',
      witnessIds: [],
      nearbyIds: [],
      estateAlerted: Object.create(null),
      arsonCaseId: 0,
      causedDeath: false,
      extinguishedByWeather: false,
      extinguishedByVillagers: false,
      villageNotified: Boolean(!this.isTileUnlocked || (this.inBounds(x, y) && !this.grid[y][x].frontierLocked && this.isTileUnlocked(x, y)))
    };
    this.activeBlazes.push(blaze);
    return blaze;
  },

  getBlazeById(blazeId) {
    if (!blazeId) return null;
    for (let i = 0; i < this.activeBlazes.length; i++) {
      if (this.activeBlazes[i].id === blazeId) return this.activeBlazes[i];
    }
    return null;
  },

  getBlazeNear(x, y) {
    if (!this.inBounds(x, y)) return null;
    const center = this.grid[y][x];
    if (center.blazeId > 0) {
      const b = this.getBlazeById(center.blazeId);
      if (b) return b;
    }
    if (center.lastBlazeId > 0 && (this.tickCount - center.lastBlazeTick) <= 8) {
      const b = this.getBlazeById(center.lastBlazeId);
      if (b) return b;
    }
    return this.findNeighborBlaze(x, y);
  },

  findNeighborBlaze(x, y) {
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        if (nx < 0 || nx >= this.w) continue;
        const nt = this.grid[ny][nx];
        if (nt.onFire && nt.blazeId > 0) {
          const b = this.getBlazeById(nt.blazeId);
          if (b) return b;
        }
        if (nt.lastBlazeId > 0 && (this.tickCount - nt.lastBlazeTick) <= 60) {
          const b = this.getBlazeById(nt.lastBlazeId);
          if (b) return b;
        }
      }
    }
    return null;
  },

  handleBlazeTileImpact(blaze, x, y, isOriginTile = false) {
    if (!blaze) return;
    const impact = this.getEstateImpactAt(x, y);
    if (!impact || impact.estateId <= 0) return;
    const ownerInfo = this.getEstateOwnerInfo(impact.estateId);
    if (!ownerInfo) return;

    // 1. If arson burns ANY owned Estate wall, door, interior, or 2-tile yard, open an Arson Crime Case!
    if (blaze.cause === 'arson' && !blaze.arsonCaseId) {
      this.openArsonCase(
        blaze,
        x,
        y,
        this.getEstateDisplayName ? this.getEstateDisplayName(impact.estateId) : `Estate #${impact.estateId} (${ownerInfo.ownerName}'s home)`,
        ownerInfo.ownerId,
        !isOriginTile
      );
    }
    if (blaze.cause === 'arson' && blaze.actorId > 0 && this._npcsRef) {
      const arsonist = this._npcsRef[blaze.actorId - 1];
      const arsonEst = (arsonist && arsonist.homeRoomId > 0) ? this.getEstateIdForRoom(arsonist.homeRoomId) : 0;
      if (arsonEst > 0 && arsonEst !== impact.estateId && this.recordSevereFeudEscalation) {
        this.recordSevereFeudEscalation(arsonEst, impact.estateId);
      }
    }

    // 2. Log STRUCTURE FIRE strike alert at most ONCE per estateId per blaze!
    const hitsHouseDirectly = impact.kind === 'wall' || impact.kind === 'door' ||
                              impact.kind === 'interior' || impact.kind === 'yard_struct';
    const recentlyAlerted = (this.tickCount - (this._estateFireAlertTick[impact.estateId] || -999)) <= 360;
    if (!blaze.estateAlerted[impact.estateId] && !recentlyAlerted && hitsHouseDirectly) {
      blaze.estateAlerted[impact.estateId] = 1;
      this._estateFireAlertTick[impact.estateId] = this.tickCount;
      // If arson ignited directly on the Estate, the ARSON! origin line already named Estate #X on this exact tick
      if (!(isOriginTile && (blaze.cause === 'arson' || blaze.cause === 'cult_pyre'))) {
        const cat = (blaze.cause === 'arson' || blaze.cause === 'cult_pyre') ? 'crime' : 'drama';
        this.log(
          `\uD83D\uDD25 STRUCTURE FIRE! ${this.getEstateDisplayName ? this.getEstateDisplayName(impact.estateId) : `Estate #${impact.estateId} (${ownerInfo.ownerName}'s home)`} caught fire at (${x},${y})!`,
          cat,
          { pos: [x, y], npcId: ownerInfo.ownerId }
        );
      }
      // v3.1.0: Emergent trait awakening for homeowners/residents whose home burns
      if (impact && impact.estateId > 0 && this._npcsRef) {
        for (let ri = 0; ri < this._npcsRef.length; ri++) {
          const rn = this._npcsRef[ri];
          if (!rn || !rn.alive || rn.isOffMap || rn._traumaHomeFireDone) continue;
          if (rn.getStage && rn.getStage() === 'Child') continue;
          if (!rn.homeRoomId || this.getEstateIdForRoom(rn.homeRoomId) !== impact.estateId) continue;
          rn._traumaHomeFireDone = true;
          const rHf = Math.random();
          if (rHf < 0.45 && rn.awakenTraumaTrait) {
            const pick = rHf < 0.06 ? 'pyromaniac' : (rHf < 0.26 ? 'stoic' : 'caretaker');
            if (!rn.awakenTraumaTrait(pick, this, 'Lost their home to fire', { triggerType: 'home_fire', estateId: impact.estateId })) {
              const fb = pick === 'stoic' ? 'caretaker' : 'stoic';
              rn.awakenTraumaTrait(fb, this, 'Lost their home to fire', { triggerType: 'home_fire', estateId: impact.estateId });
            }
          }
        }
      }
    }
  },

  isHardFirebreakTile(tp) {
    if (!tp) return false;
    ensurePhysLUTs();
    const id = tp.id | 0;
    return id >= 0 && id < 128 && _physFirebreakLUT[id] === 1;
  },

  getStoredQuenchFlaskCount() {
    let total = this.mootQuenchFlasks || 0;
    const shelves = this._apothecaryShelves;
    if (shelves && shelves.length > 0) {
      for (let i = 0; i < shelves.length; i++) {
        const ref = shelves[i];
        if (!ref) continue;
        const t = this.inBounds(ref.x, ref.y) ? this.grid[ref.y][ref.x] : null;
        if (t && !t.onFire && t.apothecary) {
          total += t.apothecary.quenchFlask || 0;
        }
      }
    }
    return total;
  },

  quenchAreaWithFlask(cx, cy, throwerNpc = null, log = null) {
    if (!this.inBounds(cx, cy)) return 0;
    const T = Sim.CONFIG.TILES;
    const dampTicks = (Sim.CONFIG && Sim.CONFIG.FIRE_DAMP_TICKS) ? Sim.CONFIG.FIRE_DAMP_TICKS : 240;
    const W = this.w;
    let doused = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= this.h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        if (nx < 0 || nx >= W) continue;
        const idx = ny * W + nx;
        const t = this.grid[ny][nx];
        if (!t) continue;
        let wasBurningGrass = false;
        if (t.onFire) {
          wasBurningGrass = (t.type === T.GRASS);
          const b = t.blazeId > 0 ? this.getBlazeById(t.blazeId) : null;
          if (b) {
            b.extinguishedByVillagers = true;
            b.lastX = nx;
            b.lastY = ny;
          }
          t.lastBlazeId = t.blazeId;
          t.lastBlazeTick = this.tickCount;
          t.blazeId = 0;
          t.onFire = false;
          this._activeBurningCount = Math.max(0, (this._activeBurningCount || 0) - 1);
          doused++;
        }
        if (this.fireSmolderGrid) this.fireSmolderGrid[idx] = 0;
        const emberCd = (Sim.CONFIG && Sim.CONFIG.EMBER_IGNITION_COOLDOWN) || 660;
        const targetDamp = Math.max(dampTicks, emberCd);
        if (this.fireDampGrid && this.fireDampGrid[idx] < targetDamp) this.fireDampGrid[idx] = targetDamp;
        if (t.temp > 38) t.temp = 38;
        const nextMoist = Math.min(1.0, (t.moisture || 0.3) + 0.55);
        t.moisture = nextMoist;
        if (wasBurningGrass) {
          this.setTile(nx, ny, T.DIRT, null, null, true);
          this.grid[ny][nx].temp = 38;
          this.grid[ny][nx].moisture = nextMoist;
        }
      }
    }
    this.lightDirty = true;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(cx - 1, cy - 1, cx + 1, cy + 1, false, 2);
    else this.terrainDirty = true;
    if (doused > 0) {
      this.stats.firesQuenched = (this.stats.firesQuenched || 0) + 1;
      const emitLog = typeof log === 'function' ? log : this.log;
      if (emitLog) {
        const who = throwerNpc ? throwerNpc.name : 'A responder';
        emitLog(
          `\uD83E\uDDEA FIRE QUENCHED! ${who} hurled a Quench Flask at (${cx},${cy}), dousing ${doused} burning tile${doused > 1 ? 's' : ''} and dampening the ground!`,
          'drama',
          { pos: [cx, cy], npcId: throwerNpc ? throwerNpc.id : 0 }
        );
      }
    }
    return doused;
  },

  douseTileWithBucket(tx, ty, responderNpc = null, log = null) {
    if (!this.inBounds(tx, ty)) return false;
    const T = Sim.CONFIG.TILES;
    const t = this.grid[ty][tx];
    if (!t || !t.onFire) return false;
    const idx = ty * this.w + tx;
    const b = t.blazeId > 0 ? this.getBlazeById(t.blazeId) : null;
    if (b) {
      b.extinguishedByVillagers = true;
      b.lastX = tx;
      b.lastY = ty;
    }
    t.lastBlazeId = t.blazeId;
    t.lastBlazeTick = this.tickCount;
    t.blazeId = 0;
    t.onFire = false;
    this._activeBurningCount = Math.max(0, (this._activeBurningCount || 0) - 1);
    const wasBurningGrass = (t.type === T.GRASS);
    if (this.fireSmolderGrid) this.fireSmolderGrid[idx] = 0;
    const emberCd = (Sim.CONFIG && Sim.CONFIG.EMBER_IGNITION_COOLDOWN) || 660;
    if (this.fireDampGrid && this.fireDampGrid[idx] < emberCd) this.fireDampGrid[idx] = emberCd;
    // v2.9.4: Snuff unsafe outdoor campfires within 2 tiles when dousing a burning wooden door/wall
    if (t.type === T.WOOD_DOOR || t.type === T.WOOD_WALL || t.type === T.HARDWOOD_WALL) {
      for (let sdy = -2; sdy <= 2; sdy++) {
        const sny = ty + sdy;
        if (sny < 0 || sny >= this.h) continue;
        for (let sdx = -2; sdx <= 2; sdx++) {
          const snx = tx + sdx;
          if (snx < 0 || snx >= this.w) continue;
          const nt = this.grid[sny][snx];
          if (nt && nt.type === T.CAMPFIRE && !nt.isIndoors && nt.fuel > 0) {
            nt.fuel = 0;
            nt.temp = Math.min(nt.temp || 35, 35);
            this.setTile(snx, sny, T.ASH, null, null, true);
            const snIdx = sny * this.w + snx;
            if (this.fireDampGrid && this.fireDampGrid[snIdx] < emberCd) this.fireDampGrid[snIdx] = emberCd;
          }
        }
      }
    }
    if (t.temp > 40) t.temp = 40;
    const nextMoist = Math.min(1.0, (t.moisture || 0.3) + 0.50);
    t.moisture = nextMoist;
    if (wasBurningGrass) {
      const nextTemp = t.temp;
      this.setTile(tx, ty, T.DIRT, null, null, true);
      this.grid[ty][tx].temp = nextTemp;
      this.grid[ty][tx].moisture = nextMoist;
    }
    this.stats.bucketDouses = (this.stats.bucketDouses || 0) + 1;
    this.lightDirty = true;
    if (b && b.activeBurningTiles <= 1) {
      const emitLog = typeof log === 'function' ? log : this.log;
      if (emitLog) {
        const who = responderNpc ? responderNpc.name : 'Watchman';
        emitLog(`\uD83E\uDEA3 FIRE DOUSED! ${who} doused the last flames at (${tx},${ty}) with a river bucket.`, 'drama', { pos: [tx, ty], npcId: responderNpc ? responderNpc.id : 0 });
      }
    }
    return true;
  },

  // v1.1.5: Single Unified Fire Ignition Funnel — 100% of fire starts route here so ZERO fires ever start silently!
  igniteTile(x, y, cause = 'ember', actor = null, npcs = null, log = null) {
    if (!this.inBounds(x, y)) return null;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[y][x];
    const cellIdx = y * this.w + x;
    if (tile.onFire) {
      return tile.blazeId > 0 ? this.getBlazeById(tile.blazeId) : null;
    }
    // v2.8.2: Hard Stone Firebreaks (Cobble Roads, Stone Walls, etc.) & damp quenched tiles cannot ignite!
    if (this.isHardFirebreakTile(tile.type)) return null;
    if (this.fireDampGrid && this.fireDampGrid[cellIdx] > 0) return null;
    const isLockedFrontier = Boolean(tile.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(x, y)));
    const smolderGrace = (Sim.CONFIG && Sim.CONFIG.FIRE_SMOLDER_TICKS) ? Sim.CONFIG.FIRE_SMOLDER_TICKS : 75;
    if (!isLockedFrontier && this.boardingHalls && this.boardingHalls.length > 0) {
      const fEid = this.structureEstateGrid ? (this.structureEstateGrid[y * this.w + x] || 0) : 0;
      for (let bi = 0; bi < this.boardingHalls.length; bi++) {
        const bh = this.boardingHalls[bi];
        const inBoundsBox = x >= bh.x0 && x < bh.x0 + bh.w && y >= bh.y0 && y < bh.y0 + bh.h;
        if ((fEid > 0 && bh.estateId === fEid) || inBoundsBox) {
          this.flushBoardingHallOccupants(bh.estateId, npcs || this._npcsRef, log);
        }
      }
    }

    // 1. Spread from an existing adjacent blaze
    if (cause === 'spread') {
      const parentBlaze = this.findNeighborBlaze(x, y);
      if (parentBlaze) {
        tile.onFire = true;
        this._activeBurningCount = (this._activeBurningCount || 0) + 1;
        if (tile.temp < 540) tile.temp = 540;
        if (tile.fuel <= 0) tile.fuel = 85;
        else if (tile.fuel < 36) tile.fuel = 36;
        if (this.fireSmolderGrid) this.fireSmolderGrid[cellIdx] = Math.max(60, smolderGrace - 15);
        tile.blazeId = parentBlaze.id;
        parentBlaze.burnedTiles++;
        parentBlaze.lastX = x;
        parentBlaze.lastY = y;
        if (!isLockedFrontier) {
          if (parentBlaze.villageNotified === false) {
            parentBlaze.villageNotified = true;
            if (Sim.Logger) {
              Sim.Logger.record('FIRE_ORIGIN', `Fire spread across frontier border into village territory at (${x},${y})`, {
                cause: parentBlaze.cause || 'spread',
                blazeId: parentBlaze.id,
                tileType: tile.type.name,
                pos: [x, y]
              }, this);
            }
            const emitLog = typeof log === 'function' ? log : this.log;
            if (emitLog) {
              emitLog(
                `\uD83D\uDD25 WILDFIRE! Fire spread from the frontier into village territory at (${x},${y})!`,
                'drama',
                { pos: [x, y] }
              );
            }
          }
          this.handleBlazeTileImpact(parentBlaze, x, y, false);
        }
        return parentBlaze;
      }
      // No active parent blaze found -> fall through to explicit 'ember' origin so Tile #1 ALWAYS logs!
      cause = 'ember';
    }

    // v3.3.3: Never spawn stray-ember, drought-wildfire, or arson/pyre ignitions or notifications inside locked frontier chunks
    if (isLockedFrontier) return null;

    // 2. Natural Drought Wildfire (STRICTLY forbidden outside active Drought weather!)
    if (cause === 'drought') {
      if (this.weather !== 'Drought') return null;
      tile.onFire = true;
      this._activeBurningCount = (this._activeBurningCount || 0) + 1;
      tile.temp = 540;
      if (tile.fuel <= 0) tile.fuel = 90;
      else if (tile.fuel < 36) tile.fuel = 36;
      if (this.fireSmolderGrid) this.fireSmolderGrid[cellIdx] = smolderGrace;
      const blaze = this.createBlaze('drought', x, y, null);
      tile.blazeId = blaze.id;
      if (this.stampCrimeHeat) this.stampCrimeHeat(x, y, 'high');

      if (Sim.Logger) {
        Sim.Logger.record('FIRE_ORIGIN', `Drought wildfire ignited ${tile.type.name} at (${x},${y})`, {
          cause: 'drought',
          blazeId: blaze.id,
          tileType: tile.type.name,
          weather: this.weather,
          pos: [x, y]
        }, this);
      }
      const emitLog = typeof log === 'function' ? log : this.log;
      if (emitLog) {
        emitLog(
          `\uD83D\uDD25 DROUGHT WILDFIRE! Scorching drought heat ignited parched brush at (${x},${y})!`,
          'drama',
          { pos: [x, y] }
        );
      }
      this.handleBlazeTileImpact(blaze, x, y, true);
      return blaze;
    }

    // 3. Pyromaniac / Turf-War Arson & Nocturnal Cult Pyres (unified intentional-fire vignette + Chronicle link!)
    if ((cause === 'arson' || cause === 'cult_pyre') && actor) {
      const isCultPyre = cause === 'cult_pyre';
      tile.onFire = true;
      this._activeBurningCount = (this._activeBurningCount || 0) + 1;
      tile.temp = 540;
      if (tile.fuel <= 0) tile.fuel = 95;
      else if (tile.fuel < 36) tile.fuel = 36;
      if (this.fireSmolderGrid) this.fireSmolderGrid[cellIdx] = smolderGrace;
      tile._fireMinUntilTick = this.tickCount + 12;

      const blaze = this.createBlaze(isCultPyre ? 'cult_pyre' : 'arson', x, y, actor);
      tile.blazeId = blaze.id;
      actor.sootHandsTimer = 260;
      this.recordStoryEvent(2, x, y, actor.id);

      const roster = npcs || this._npcsRef;
      const preIgniteLit = this.getLightLevelAt(x, y) > 0;
      const darkUnlitNight = this.isNightDark() && !preIgniteLit;
      let firstWitness = null;
      let firstWatchWitness = null;
      if (roster) {
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || !o.alive || o === actor || o.isSleeping || o.getStage() === 'Child') continue;
          const d = Math.abs(o.x - x) + Math.abs(o.y - y);
          const isWatch = o.calling === 'Watchman';
          const keen = isWatch || o.hasTrait('night_owl') || o.hasTrait('inquisitor');
          const eyeRad = darkUnlitNight ? (keen ? 9 : 5) : (keen ? 12 : (preIgniteLit ? 8 : 7));
          const periphRad = darkUnlitNight ? (keen ? 13 : 8) : (keen ? 16 : (preIgniteLit ? 12 : 11));
          const hasLos = d <= 4 || !this.hasLineOfSight || this.hasLineOfSight(o.x, o.y, x, y);
          if (d <= eyeRad && hasLos) {
            blaze.witnessIds.push(o.id);
            if (!firstWitness) firstWitness = o;
            if (isWatch && !firstWatchWitness) firstWatchWitness = o;
          } else if (d <= periphRad && hasLos) {
            blaze.nearbyIds.push(o.id);
          }
        }
      }
      if (firstWatchWitness) firstWitness = firstWatchWitness;
      const nearGaol = Boolean(this.isTileInGaolZone && this.isTileInGaolZone(x, y, 4));
      const nearCivic = nearGaol || Boolean(this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(x, y, '', 2, 2, 2, 2, 2, true));

      const impact = this.getEstateImpactAt(x, y);
      const ownerInfo = impact ? this.getEstateOwnerInfo(impact.estateId, roster) : null;
      const isWall = tile.type === T.WOOD_WALL || tile.type === T.HARDWOOD_WALL;
      const isRack = tile.type === T.DRYING_RACK || tile.type === T.WOOD_CRATE;
      const isBrush = tile.type === T.GRASS || tile.type === T.TREE || tile.type === T.BERRY_BUSH;
      const targetKind = isCultPyre ? 'cult_pyre' : (isWall ? 'wood_wall' : (isRack ? 'rack' : 'brush'));
      let nearCobble = tile.type === T.COBBLE_ROAD;
      if (isBrush && !nearCobble) {
        for (let dy = -1; dy <= 1 && !nearCobble; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if (this.inBounds(nx, ny) && this.grid[ny][nx] && this.grid[ny][nx].type === T.COBBLE_ROAD) {
              nearCobble = true; break;
            }
          }
        }
      }
      let targetLabel = isBrush ? (nearCobble ? 'stacked kindling' : 'dry brush') : tile.type.name.toLowerCase();
      if (impact && ownerInfo) {
        const fireEstDisp = this.getEstateDisplayName ? this.getEstateDisplayName(impact.estateId) : `Estate #${impact.estateId} (${ownerInfo.ownerName}'s home)`;
        targetLabel = isBrush
          ? `${fireEstDisp} yard`
          : `${fireEstDisp} ${tile.type.name.toLowerCase()}`;
      }

      const roleLabel = actor.getRoleLabel ? actor.getRoleLabel() : (actor.isExiled ? 'Outcast' : (actor.calling || 'Villager'));
      let arsonVigId = 0;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const av = Sim.DVR.recordVignette(this, {
          category: 'arson',
          subtype: isCultPyre ? 'cult_pyre' : (isWall ? 'wall_arson' : (isRack ? 'rack_arson' : 'brush_arson')),
          subMode: isCultPyre ? 'cult_pyre' : 'arson',
          badgeText: isCultPyre ? 'CULT PYRE' : 'ARSON',
          targetProp: targetKind,
          targetKind,
          headline: isCultPyre ? `Ritual Cult Pyre at (${x},${y})` : `Arson: ${actor.name} torched ${targetLabel}`,
          x,
          y,
          originX: actor.x,
          originY: actor.y,
          actor,
          target: firstWitness || null,
          actorFlags: { soot: true },
          weaponUsed: 'wood_torch',
          verdict: isCultPyre ? 'RITUAL PYRE' : 'BLAZE IGNITED'
        });
        if (av) arsonVigId = av.id;
      }
      blaze.vignetteId = arsonVigId;

      if (Sim.Logger) {
        Sim.Logger.record('CRIME', `${isCultPyre ? 'Cultist' : 'Arsonist'} ${actor.name} (${roleLabel}) secretly torched ${targetLabel} at (${x},${y})`, {
          type: 'arson',
          subtype: isCultPyre ? 'cult_pyre' : 'arson',
          blazeId: blaze.id,
          vignetteId: arsonVigId,
          targetType: tile.type.name,
          targetEstateId: impact ? impact.estateId : 0,
          actor: actor.name,
          actorId: actor.id,
          calling: actor.calling,
          traits: actor.traits ? [...actor.traits] : [],
          mood: actor.mood,
          witnessCount: blaze.witnessIds.length,
          nearbyCount: blaze.nearbyIds.length,
          snapped_low_psyche: Boolean((actor.isCleanTraited ? actor.isCleanTraited() : false) && (actor.psyche !== undefined ? actor.psyche : 72) < 20),
          psyche: Math.round(actor.psyche !== undefined ? actor.psyche : 72),
          pos: [x, y]
        }, this);
      }

      const emitLog = typeof log === 'function' ? log : this.log;
      if (emitLog) {
        emitLog(
          isCultPyre
            ? `\uD83D\uDD25 RITUAL CULT PYRE! ${actor.name} lit a nocturnal pyre at (${x},${y})!`
            : `\uD83D\uDD25 ARSON! ${actor.name} (${roleLabel}) secretly torched ${targetLabel} at (${x},${y})!`,
          'crime',
          { pos: [x, y], npcId: actor.id, vignetteId: arsonVigId }
        );
      }

      this.handleBlazeTileImpact(blaze, x, y, true);

      const caseLabel = (nearGaol && !ownerInfo) ? 'Town Jail yard' : targetLabel;
      const shouldOpenCase = cause === 'arson' &&
        (Boolean(firstWitness) || blaze.nearbyIds.length > 0 || nearGaol || nearCivic || isWall || isRack);
      let arsonCase = blaze.arsonCaseId > 0 && this.getCaseById ? this.getCaseById(blaze.arsonCaseId) : null;
      if (shouldOpenCase && !arsonCase && this.openArsonCase) {
        arsonCase = this.openArsonCase(blaze, x, y, caseLabel, ownerInfo ? ownerInfo.ownerId : 0, !firstWitness);
      }

      if (firstWitness) {
        firstWitness.say(`FIRE!! ${actor.name} just torched ${caseLabel}!!`, 'danger', true, 'Witnessed an arsonist red-handed!');
        if (arsonCase && firstWitness.setDirectSuspicion) {
          firstWitness.setDirectSuspicion(arsonCase.id, actor.id, 1.0, 'eyewitness');
        }
        if (this.reportToWatch) {
          this.reportToWatch(firstWitness, actor, 'arson', x, y, roster, emitLog);
        }
      } else if (nearGaol && arsonCase && roster) {
        for (let wi = 0; wi < roster.length; wi++) {
          const wm = roster[wi];
          if (!wm || wm === actor || !wm.alive || wm.isSleeping || wm.isImprisoned || wm.calling !== 'Watchman') continue;
          if ((Math.abs(wm.x - x) + Math.abs(wm.y - y)) <= 16) {
            if (wm.addSuspicion) wm.addSuspicion(arsonCase.id, actor.id, 0.72, 'spotted_near_crime_scene');
            if (this.reportToWatch) this.reportToWatch(wm, actor, 'arson', x, y, roster, emitLog);
            break;
          }
        }
      }
      return blaze;
    }

    // 4. Stray Ember / Outdoor or Naive-Indoor Open Fire Origin (UNCONDITIONAL origin log — never silent!)
    tile.onFire = true;
    this._activeBurningCount = (this._activeBurningCount || 0) + 1;
    if (tile.temp < 540) tile.temp = 540;
    if (tile.fuel <= 0) tile.fuel = 85;
    else if (tile.fuel < 36) tile.fuel = 36;
    if (this.fireSmolderGrid) this.fireSmolderGrid[cellIdx] = smolderGrace;
    if (cause === 'cult_pyre') {
      if (tile.fuel < 28) tile.fuel = 28;
      tile._fireMinUntilTick = this.tickCount + 12;
    }
    const blaze = this.createBlaze('ember', x, y, null);
    tile.blazeId = blaze.id;
    if (this.stampCrimeHeat) this.stampCrimeHeat(x, y, 'high');

    let nearIndoorFire = false;
    let nearCuringRack = tile.type === T.DRYING_RACK;
    for (let dy = -3; dy <= 3; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.h) continue;
      for (let dx = -3; dx <= 3; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= this.w) continue;
        const nt = this.grid[ny][nx];
        if (nt.type === T.CAMPFIRE && nt.isIndoors && Math.abs(dx) + Math.abs(dy) <= 2) {
          nearIndoorFire = true;
        }
        if (nt.type === T.DRYING_RACK) {
          nearCuringRack = true;
        }
      }
    }

    const isBrush = tile.type === T.GRASS || tile.type === T.TREE || tile.type === T.BERRY_BUSH;
    const targetDesc = isBrush ? 'dry brush' : tile.type.name.toLowerCase();
    const fireSourceDesc = nearIndoorFire
      ? 'an indoor open campfire'
      : (nearCuringRack ? 'an outdoor curing fire' : 'an outdoor fire');

    if (Sim.Logger) {
      Sim.Logger.record('FIRE_ORIGIN', `Stray ember from ${fireSourceDesc} ignited ${targetDesc} at (${x},${y})`, {
        cause: 'ember',
        blazeId: blaze.id,
        source: fireSourceDesc,
        tileType: tile.type.name,
        pos: [x, y]
      }, this);
    }

    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog) {
      emitLog(
        `\uD83D\uDD25 STRAY EMBER! Sparks from ${fireSourceDesc} ignited ${targetDesc} at (${x},${y})!`,
        'drama',
        { pos: [x, y] }
      );
    }
    this.handleBlazeTileImpact(blaze, x, y, true);
    return blaze;
  },

  igniteArsonFire(actor, x, y, npcs, log) {
    return this.igniteTile(x, y, 'arson', actor, npcs, log);
  },

  stepDroughtWildfire() {
    if (this._droughtFireCooldown > 0) this._droughtFireCooldown--;
    // Strictly forbidden outside active Drought weather!
    if (this.weather !== 'Drought' || this.season === 'Winter' || this.ambientTemp < 21) return false;
    if (this._droughtFireCooldown > 0 || this.activeBlazes.length > 0) return false;
    if (Math.random() > 0.0020) return false;

    const T = Sim.CONFIG.TILES;
    for (let attempt = 0; attempt < 18; attempt++) {
      const tx = 2 + Math.floor(Math.random() * (this.w - 4));
      const ty = 2 + Math.floor(Math.random() * (this.h - 4));
      const t = this.grid[ty][tx];
      if (t.isIndoors || t.onFire) continue;
      if (t.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(tx, ty))) continue;
      if (t.type !== T.GRASS && t.type !== T.TREE && t.type !== T.BERRY_BUSH) continue;
      if (t.moisture > 0.20) continue;
      this._droughtFireCooldown = 850;
      this.igniteTile(tx, ty, 'drought', null);
      return true;
    }
    return false;
  },

  finalizeBlazes() {
    if (this.activeBlazes.length === 0) return;
    for (let i = this.activeBlazes.length - 1; i >= 0; i--) {
      const b = this.activeBlazes[i];
      if (b.activeBurningTiles > 0) continue;
      this.activeBlazes.splice(i, 1);

      if (b.burnedTiles >= 8 && b.villageNotified !== false) {
        const cat = b.cause === 'arson' ? 'crime' : 'drama';
        const kindTag = b.cause === 'arson' ? 'arson ' : '';
        if (b.extinguishedByWeather || this.weather === 'Rain' || this.weather === 'Snow') {
          const precipLabel = this.weather === 'Snow' ? 'Snowfall' : 'Rain';
          this.log(
            `${precipLabel} extinguished the major ${kindTag}blaze near (${b.lastX},${b.lastY}) (${b.burnedTiles} tiles burned).`,
            cat,
            { pos: [b.lastX, b.lastY] }
          );
        } else if (b.extinguishedByVillagers) {
          this.log(
            `Villagers beat out the major ${kindTag}blaze near (${b.lastX},${b.lastY}) (${b.burnedTiles} tiles burned)!`,
            cat,
            { pos: [b.lastX, b.lastY] }
          );
        } else {
          this.log(
            `The major ${kindTag}blaze burned out near (${b.lastX},${b.lastY}) after scorching ${b.burnedTiles} tiles.`,
            cat,
            { pos: [b.lastX, b.lastY] }
          );
        }
      }
    }
  },

  _stepBurningTile(x, y, fIdx, tile, T) {
    const isSmoldering = Boolean(this.fireSmolderGrid && this.fireSmolderGrid[fIdx] > 0);
    if (isSmoldering) this.fireSmolderGrid[fIdx]--;
    tile.temp = 540;
    tile.moisture = 0;
    const extraFuel = tile.storage ? (tile.storage.wood * 15 + tile.storage.berries * 2) : 0;
    if (extraFuel > 0 && tile.storage) {
      tile.fuel += extraFuel;
      tile.storage.wood = 0;
      tile.storage.berries = 0;
      tile.storage.rations = 0;
    }
    tile.fuel -= isSmoldering ? 0.22 : 0.70;

    if (!tile.isIndoors && (this.weather === 'Rain' || this.weather === 'Snow') &&
        this.tickCount >= (tile._fireMinUntilTick || 0) && Math.random() < 0.04) {
      const b = tile.blazeId > 0 ? this.getBlazeById(tile.blazeId) : null;
      if (b) {
        b.extinguishedByWeather = true;
        b.lastX = x;
        b.lastY = y;
      }
      const wasRainGrass = (tile.type === T.GRASS);
      tile.lastBlazeId = tile.blazeId;
      tile.lastBlazeTick = this.tickCount;
      tile.blazeId = 0;
      tile.onFire = false;
      if (this.fireSmolderGrid) this.fireSmolderGrid[fIdx] = 0;
      const rainIsStruct = this.isWallTile(tile.type) || this.isAnyDoorTile(tile.type) ||
        tile.type === T.WOOD_CRATE || tile.type === T.DRYING_RACK;
      const rainDamp = rainIsStruct ? ((Sim.CONFIG && Sim.CONFIG.EMBER_IGNITION_COOLDOWN) || 660) : 240;
      if (this.fireDampGrid && this.fireDampGrid[fIdx] < rainDamp) this.fireDampGrid[fIdx] = rainDamp;
      tile.temp = 65;
      if (wasRainGrass) {
        const rainMoist = tile.moisture;
        this.setTile(x, y, T.DIRT, null, null, true);
        this.grid[y][x].temp = 65;
        this.grid[y][x].moisture = rainMoist;
      }
      return false;
    }
    if (tile.fuel <= 0) {
      const wasWall = this.isWallTile(tile.type) || this.isAnyDoorTile(tile.type);
      const wasBridge = tile.type === T.WOOD_BRIDGE;
      const wasStorage = tile.type === T.WOOD_CRATE || tile.type === T.DRYING_RACK;
      const b = tile.blazeId > 0 ? this.getBlazeById(tile.blazeId) : null;
      if (b) {
        b.lastX = x;
        b.lastY = y;
      }
      if (this.fireSmolderGrid) this.fireSmolderGrid[fIdx] = 0;
      this.setTile(x, y, wasBridge ? T.WATER : T.ASH, null, null, !wasWall && !wasBridge && !wasStorage);
      if (wasWall || wasStorage || wasBridge) {
        this.recentEvents.push({ type: 'wall_fire', x, y });
      }
      return true;
    }
    return false;
  },

  _radiateTileHeat(x, y, tile, wx, wy, fireStride, T) {
    const W = this.w;
    const H = this.h;
    const grid = this.grid;
    const hd = this.heatDelta;
    const damp = this.fireDampGrid;
    const isLitHearth = tile.type === T.HEARTH && tile.fuel > 0;
    const isLitBloomery = tile.type === T.BLOOMERY && tile.fuel > 0;
    const isContainedKiln = isLitHearth || isLitBloomery;
    const isIndoorOpenFire = tile.type === T.CAMPFIRE && tile.isIndoors;
    const strideBoost = tile.onFire ? fireStride : 1;
    const transferCoeff = (isContainedKiln
      ? (tile.isIndoors ? 0.011 : 0.022)
      : (isIndoorOpenFire ? 0.036 : (tile.onFire ? 0.018 : 0.025))) * strideBoost;
    const tileOnFire = tile.onFire;
    const tileIndoors = tile.isIndoors;
    const tileTemp = tile.temp;
    const windSpeed = this.windSpeed;

    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= H) continue;
      const nRow = grid[ny];
      const nRowOff = ny * W;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        if (nx < 0 || nx >= W) continue;
        const neighbor = nRow[nx];
        if (neighbor.temp >= tileTemp) continue;
        const nTp = neighbor.type;
        if (tileOnFire && _physFirebreakLUT[nTp.id | 0] === 1) continue;
        if (tileOnFire && damp && damp[nRowOff + nx] > 0) continue;
        if (!tileIndoors && neighbor.isIndoors && !tileOnFire) continue;
        if (dx !== 0 && dy !== 0) {
          const shA = grid[y][nx];
          const shB = nRow[x];
          if (tileOnFire && (_physFirebreakLUT[shA.type.id | 0] === 1 || _physFirebreakLUT[shB.type.id | 0] === 1)) {
            continue;
          }
          const wallA = !shA.onFire && this.isSolidWallTile(shA.type);
          const wallB = !shB.onFire && this.isSolidWallTile(shB.type);
          if ((wallA && wallB) || (!tileIndoors && neighbor.isIndoors && (wallA || wallB))) {
            continue;
          }
        }
        const kilnCap = isLitHearth ? (neighbor.isIndoors ? 48 : 54) : (isLitBloomery ? 64 : 0);
        if (isContainedKiln && neighbor.temp >= kilnCap) continue;

        const dist = (dx !== 0 && dy !== 0) ? 1.414 : 1.0;
        const distWeight = dist === 1.0 ? 1.0 : (tileOnFire ? 0.38 : 0.55);
        const dot = (dx / dist) * wx + (dy / dist) * wy;
        const windFactor = (tileIndoors || isContainedKiln)
          ? 1.0
          : Math.max(0.58, 1.0 + dot * windSpeed * 0.90);
        const stoneInsulator = (nTp === T.STONE_WALL || nTp === T.ASHLAR_WALL || nTp === T.STONE_GRANARY)
          ? 0.22
          : (nTp === T.COBBLE_ROAD ? 0.16 : 1.0);

        let addHeat = (tileTemp - neighbor.temp) * transferCoeff * distWeight * windFactor * stoneInsulator;
        if (isContainedKiln) {
          const maxAllow = Math.max(0, kilnCap - (neighbor.temp + hd[nRowOff + nx]));
          if (addHeat > maxAllow) addHeat = maxAllow;
        }
        hd[nRowOff + nx] += addHeat;
      }
    }
  },

  _stepPhysicsPass1Heat(T) {
    const grid = this.grid;
    const W = this.w;
    const H = this.h;
    const hd = this.heatDelta;
    hd.fill(0);
    const litRooms = this._litRoomHearth;
    const litEstates = this._litEstateHearth;
    litRooms.fill(0);
    litEstates.fill(0);
    _hearthAllowScratch.fill(-1);
    const blazes = this.activeBlazes;
    for (let bi = 0; bi < blazes.length; bi++) {
      blazes[bi].activeBurningTiles = 0;
    }

    const wx = Math.cos(this.windAngle);
    const wy = Math.sin(this.windAngle);
    const prevBurning = this._activeBurningCount || 0;
    const fireStride = prevBurning > 80 ? 3 : (prevBurning > 24 ? 2 : 1);
    const smolder = this.fireSmolderGrid;
    const tick = this.tickCount;
    const hasRoster = Boolean(this._npcsRef && this._npcsRef.length > 0);
    const isTavernHour = ((this.hour >= 17.0 && this.hour <= 23.5) || this.ambientTemp < 8);
    const tav = (this.tavern && this.tavernEstateId > 0) ? this.tavern : null;
    const orphanLimit = 24 * Sim.CONFIG.TICKS_PER_HOUR;
    const wetCampFuel = this.weather === 'Rain' ? 0.36 : (this.weather === 'Snow' ? 0.20 : 0.115);
    const isRain = this.weather === 'Rain';
    const roomEst = this._roomEstateId;
    const structEst = this.structureEstateGrid;
    const ruinEst = this.ruinEstateGrid;

    for (let y = 0; y < H; y++) {
      const row = grid[y];
      const rowOff = y * W;
      for (let x = 0; x < W; x++) {
        const tile = row[x];
        if (tile.frontierLocked && !tile.onFire && tile.temp <= 75) continue;
        const tp = tile.type;

        if (tp === T.CAMPFIRE) {
          tile.temp = 360;
          const shelteredFire = tile.isIndoors;
          tile.fuel -= shelteredFire ? 0.115 : wetCampFuel;
          if (tile.fuel <= 0 || (!shelteredFire && isRain && tick >= (tile._fireMinUntilTick || 0) && Math.random() < 0.006)) {
            this.setTile(x, y, T.ASH, null, null, false);
            continue;
          }
          if (shelteredFire && tile.fuel > 0 && tile.roomId > 0 && tile.roomId < 512) {
            litRooms[tile.roomId] = 1;
            const eid = roomEst[tile.roomId];
            if (eid > 0 && eid < 512) litEstates[eid] = 1;
          }
        } else if (tp === T.BLOOMERY) {
          if (tile.fuel > 0) {
            tile.temp = 320;
            tile.fuel = Math.max(0, tile.fuel - 0.14);
            if (tile.fuel <= 0) {
              tile.temp = Math.max(this.ambientTemp, 28);
              this.lightDirty = true;
            }
          }
        } else if (tp === T.HEARTH) {
          if (tav && x === tav.hearthX && y === tav.hearthY) {
            tile.orphanedTicks = 0;
            if (isTavernHour && this.hasLivingVillageAdult()) {
              if (tile.fuel <= 0) this.lightDirty = true;
              tile.fuel = Math.max(tile.fuel, 140);
              tile.temp = Math.max(tile.temp, 220);
            }
          }
          if (tile.fuel > 0) {
            let isOrphanedHearth = false;
            const cellIdxH = rowOff + x;
            const hRoomId = tile.isIndoors ? tile.roomId : 0;
            const hEstId = hRoomId > 0
              ? (roomEst[hRoomId] || 0)
              : (structEst[cellIdxH] || ruinEst[cellIdxH] || 0);
            if ((tile.isIndoors || hEstId > 0) && hasRoster) {
              if (!tile.isIndoors || hEstId <= 0) {
                isOrphanedHearth = true;
              } else if (hEstId < 512) {
                let allowed = _hearthAllowScratch[hEstId];
                if (allowed === -1) {
                  allowed = this.isEstateLampLitAllowed(hEstId) ? 1 : 0;
                  _hearthAllowScratch[hEstId] = allowed;
                }
                if (allowed === 0) isOrphanedHearth = true;
              } else if (!this.isEstateLampLitAllowed(hEstId)) {
                isOrphanedHearth = true;
              }
            }
            if (isOrphanedHearth) {
              tile.orphanedTicks = (tile.orphanedTicks || 0) + 1;
              if (tile.orphanedTicks > orphanLimit) {
                tile.fuel = 0;
                tile.temp = Math.max(this.ambientTemp, 24);
                tile.orphanedTicks = 0;
                this.lightDirty = true;
              }
            } else {
              tile.orphanedTicks = 0;
            }
            if (tile.fuel > 0) {
              tile.temp = 240;
              tile.fuel = Math.max(0, tile.fuel - 0.072);
              if (tile.isIndoors && tile.roomId > 0 && tile.roomId < 512) {
                litRooms[tile.roomId] = 1;
                const eid = roomEst[tile.roomId];
                if (eid > 0 && eid < 512) litEstates[eid] = 1;
              }
            }
          } else {
            tile.orphanedTicks = 0;
          }
        } else if (tile.onFire) {
          if (this._stepBurningTile(x, y, rowOff + x, tile, T)) continue;
        }

        // Fast short-circuit: 99.9%+ of tiles are <= 75C and skip firebreak/radiation entirely!
        if (tile.temp > 75) {
          const rIdxH = rowOff + x;
          if (tile.onFire && smolder && smolder[rIdxH] > 0) continue;
          const isLitHearthChk = tp === T.HEARTH && tile.fuel > 0;
          const isLitBloomeryChk = tp === T.BLOOMERY && tile.fuel > 0;
          if (!isLitHearthChk && !isLitBloomeryChk && tp !== T.BLOOMERY && _physFirebreakLUT[tp.id | 0] === 1) continue;
          if (!tile.onFire || fireStride === 1 || ((x + y + tick) % fireStride) === 0) {
            this._radiateTileHeat(x, y, tile, wx, wy, fireStride, T);
          }
        }
      }
    }
  },

  _populateConstructionAABBs() {
    let n = 0;
    const pushBox = (r) => {
      if (!r || n >= 64) return;
      _csX0[n] = r.x0;
      _csX1[n] = r.x0 + r.w;
      _csY0[n] = r.y0;
      _csY1[n] = r.y0 + r.h;
      n++;
    };
    pushBox(this.gaolProject);
    pushBox(this.tavernProject);
    pushBox(this.mootHallProject);
    pushBox(this.guildhallProject);
    pushBox(this.boardingHallProject);
    pushBox(this.cemeteryProject);
    const jobs = this.constructionJobs;
    if (jobs && jobs.length > 0) {
      for (let i = 0; i < jobs.length; i++) pushBox(jobs[i]);
    }
    const roster = this._npcsRef;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (o && o.alive && !o.isExiled && o.homeProject) pushBox(o.homeProject);
      }
    }
    return n;
  },

  _stepWoodenStructRot(x, y, cellIdx, tile, tp, tpId, csCount, T) {
    if (csCount > 0 && _physBuildStructLUT[tpId] === 1) {
      for (let i = 0; i < csCount; i++) {
        if (x >= _csX0[i] && x < _csX1[i] && y >= _csY0[i] && y < _csY1[i]) return false;
      }
    }
    let rotRate = (tile.moisture > 0.52 ? (tile.moisture - 0.50) * 0.085 : 0) +
                  (this.windSpeed > 1.1 ? 0.01 : 0.002);
    if (tp === T.WOOD_BRIDGE) {
      rotRate *= 0.5;
    } else if (tp === T.TORCH_POST) {
      rotRate *= 0.28;
    } else if (tile.isIndoors) {
      rotRate *= (tp === T.BED || tp === T.WOOD_FLOOR) ? 0.06 : 0.15;
    } else if (tp === T.WOOD_DOOR && tile.doorRoomId > 0 && tile.doorRoomIdB > 0) {
      rotRate *= 0.05;
    } else if (tp === T.WOOD_DOOR && tile.doorRoomId > 0) {
      const rotEstId = (this.structureEstateGrid && this.structureEstateGrid[cellIdx]) ||
        (this.getEstateIdForRoom ? this.getEstateIdForRoom(tile.doorRoomId) : 0) ||
        (((x * 7 + y * 13) & 31) + 1);
      const rotEstObj = (rotEstId > 0 && this._estateById) ? this._estateById[rotEstId] : null;
      const estHash = ((Math.imul(rotEstId, 2654435761) >>> 0) % 100) / 100;
      const wallGrain = (((x * 17 + y * 31) & 7) - 3.5) * 0.018;
      const wearMult = Math.max(0.55, Math.min(1.18, 0.58 + estHash * 0.56 + wallGrain));
      rotRate *= 0.10 * wearMult;
      if (Sim.isCivicEstate(rotEstObj)) rotRate *= 0.45;
    } else if (tp === T.WOOD_WALL && this.wallBordersIndoorRoom(x, y) > 0) {
      const rotEstId = (this.structureEstateGrid && this.structureEstateGrid[cellIdx]) ||
        (((x * 7 + y * 13) & 31) + 1);
      const rotEstObj = (rotEstId > 0 && this._estateById) ? this._estateById[rotEstId] : null;
      const estHash = ((Math.imul(rotEstId, 2654435761) >>> 0) % 100) / 100;
      const wallGrain = (((x * 17 + y * 31) & 7) - 3.5) * 0.018;
      const wearMult = Math.max(0.55, Math.min(1.18, 0.58 + estHash * 0.56 + wallGrain));
      rotRate *= 0.11 * wearMult;
      if (Sim.isCivicEstate(rotEstObj)) rotRate *= 0.45;
    }
    tile.integrity -= rotRate;
    if (tile.integrity <= 0) {
      const wasBridge = tp === T.WOOD_BRIDGE;
      const oldName = tp.name;
      this.setTile(x, y, wasBridge ? T.WATER : T.DIRT);
      this.log(
        wasBridge
          ? `A rotted wooden bridge span at (${x},${y}) collapsed into the river!`
          : `A damp ${oldName.toLowerCase()} at (${x},${y}) rotted apart!`,
        'build',
        { pos: [x, y] }
      );
      this.recentEvents.push({ type: 'wall_rot', x, y });
      return true;
    }
    return false;
  },

  _tryIgniteHotTile(x, y, tile, tp, tpId, isWoodStruct, T) {
    if (_physFirebreakLUT[tpId] === 1) return;
    const W = this.w;
    const H = this.h;
    const grid = this.grid;
    const smolder = this.fireSmolderGrid;
    let canIgnite = false;
    let sawAnyFire = false;
    for (let idy = -1; idy <= 1 && !canIgnite; idy++) {
      const iny = y + idy;
      if (iny < 0 || iny >= H) continue;
      const nRow = grid[iny];
      for (let idx2 = -1; idx2 <= 1; idx2++) {
        if (idx2 === 0 && idy === 0) continue;
        const inx = x + idx2;
        if (inx < 0 || inx >= W) continue;
        const adjT = nRow[inx];
        if (adjT.isIndoors && adjT.type === T.CAMPFIRE && tile.isIndoors) {
          canIgnite = true;
          break;
        }
        if (adjT.onFire) {
          sawAnyFire = true;
          if (tile.isIndoors && !(idx2 === 0 || idy === 0 || adjT.isIndoors)) continue;
          if (smolder && smolder[iny * W + inx] > 0) continue;
          if (idx2 !== 0 && idy !== 0) {
            const bA = grid[y][inx];
            const bB = nRow[x];
            if (_physFirebreakLUT[bA.type.id | 0] === 1 || _physFirebreakLUT[bB.type.id | 0] === 1) continue;
          }
          canIgnite = true;
          break;
        }
      }
    }
    const lockedF = Boolean(tile.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(x, y)));
    if (!sawAnyFire && !tile.isIndoors && !lockedF) canIgnite = true;
    if (canIgnite) {
      this.igniteTile(x, y, 'spread', null);
      if (isWoodStruct) this.recentEvents.push({ type: 'wall_fire', x, y });
    }
  },

  _stepTileEcology(x, y, cellIdx, tile, tp, maxTrees, T) {
    const W = this.w;
    const H = this.h;
    const sg = this.snowGrid;
    const season = this.season;
    const weather = this.weather;
    const roadGrid = this.roadGrid;
    const lotGrid = this.lotEstateGrid;
    if (tp === T.BERRY_BUSH) {
      if (season === 'Winter') {
        if (tile.berries > 0 && tile.temp < -8 && Math.random() < 0.0018) tile.berries--;
      } else if (tile.berries < 3) {
        const ripenRate = season === 'Spring' ? 0.0053 : (season === 'Summer' ? 0.0043 : 0.0032);
        if (Math.random() < ripenRate) tile.berries++;
      }
    } else if (tp === T.HERB_PATCH && !tile.onFire && season !== 'Winter' && (!sg || sg[cellIdx] < 0.35) &&
               (tile.charges || 0) < _physMaxChargesLUT[tp.id | 0]) {
      const hRate = season === 'Spring' ? 0.0048 : (season === 'Summer' ? 0.0040 : 0.0028);
      if (Math.random() < hRate) tile.charges = (tile.charges || 0) + 1;
    } else if (tp === T.GRASS && !tile.isIndoors && !tile.onFire && season === 'Spring' &&
               weather !== 'Drought' && (!sg || sg[cellIdx] < 0.35) &&
               (!this._herbPatches || this._herbPatches.length < 24) &&
               Math.random() < 0.00025 &&
               !this.isAdjacentToAnyDoor(x, y) &&
               (!roadGrid || roadGrid[cellIdx] === 0) &&
               (!lotGrid || lotGrid[cellIdx] === 0)) {
      const nearRiv = this.isNearWater ? this.isNearWater(x, y, 6) : false;
      let nearTr = false;
      if (!nearRiv) {
        for (let tdy = -1; tdy <= 1 && !nearTr; tdy++) {
          const ny = y + tdy;
          if (ny < 0 || ny >= H) continue;
          const nRow = this.grid[ny];
          for (let tdx = -1; tdx <= 1; tdx++) {
            const nx = x + tdx;
            if (nx >= 0 && nx < W && nRow[nx].type === T.TREE) { nearTr = true; break; }
          }
        }
      }
      if (nearRiv || nearTr) {
        this.setTile(x, y, T.HERB_PATCH, null, null, true);
        this.grid[y][x].charges = 2;
      }
    } else if (tp === T.ASH) {
      tile.regrowTimer++;
      if (tile.regrowTimer > 320 && season !== 'Winter' && weather !== 'Drought' && Math.random() < 0.015) {
        this.setTile(x, y, T.GRASS, null, null, true);
      }
    } else if (tp === T.TREE && !tile.onFire && season !== 'Winter' && weather !== 'Drought' &&
               this.stats.treeCount < maxTrees && _physTally[1] < maxTrees) {
      const densityFactor = Math.max(0.25, 1.0 - (this.stats.treeCount / maxTrees) * 0.70);
      const saplingRate = (season === 'Spring' ? 0.0014 : 0.0009) * densityFactor;
      if (Math.random() < saplingRate) {
        const sx = x + Math.floor(Math.random() * 5) - 2;
        const sy = y + Math.floor(Math.random() * 5) - 2;
        if (this.inBounds(sx, sy) && !this.grid[sy][sx].isIndoors && this.grid[sy][sx].type === T.GRASS && this.grid[sy][sx].temp < 35 &&
            !this.isAdjacentToAnyDoor(sx, sy) &&
            (!roadGrid || roadGrid[sy * W + sx] === 0) &&
            (!lotGrid || lotGrid[sy * W + sx] === 0)) {
          this.setTile(sx, sy, T.TREE, null, null, true);
          this.stats.treeCount++;
        }
      }
    } else if ((tp === T.GRASS || (tp === T.DIRT && tile.hadTreeStump)) &&
               !tile.isIndoors && !tile.onFire && tile.temp < 35 &&
               season !== 'Winter' && weather !== 'Drought' &&
               this.stats.treeCount < Math.round(90 * (this.areaScale || 1)) &&
               (!roadGrid || roadGrid[cellIdx] === 0) &&
               (!lotGrid || lotGrid[cellIdx] === 0)) {
      const isValleyEdge = (x <= 3 || x >= W - 4 || y <= 3 || y >= H - 4);
      if (tile.hadTreeStump || isValleyEdge) {
        const aS = this.areaScale || 1;
        const scarcityBoost = this.stats.treeCount < Math.round(20 * aS) ? 2.6 : (this.stats.treeCount < Math.round(50 * aS) ? 1.6 : 1.0);
        const seasonMult = season === 'Spring' ? 1.45 : (season === 'Autumn' ? 0.95 : 1.0);
        const baseSeedProb = tile.hadTreeStump ? 0.00028 : 0.00022;
        if (Math.random() < baseSeedProb * scarcityBoost * seasonMult && !this.isAdjacentToAnyDoor(x, y)) {
          this.setTile(x, y, T.TREE, null, null, true);
          this.stats.treeCount++;
        }
      }
    }
  },

  _stepPhysicsPass2Tiles(T) {
    _physTally.fill(0);
    const grid = this.grid;
    const W = this.w;
    const H = this.h;
    const hd = this.heatDelta;
    const sg = this.snowGrid;
    const adjWalls = this._adjWallCountGrid;
    const litRooms = this._litRoomHearth;
    const litEstates = this._litEstateHearth;
    const roomEst = this._roomEstateId;
    const estatesById = this._estateById;
    const dampGrid = this.fireDampGrid;
    const smolderGrid = this.fireSmolderGrid;
    const roadGrid = this.roadGrid;
    const structEst = this.structureEstateGrid;
    const roomGrid = this.roomGrid;
    const weather = this.weather;
    const season = this.season;
    const ambientTemp = this.ambientTemp;
    const windSpeed = this.windSpeed;
    const isSnowing = weather === 'Snow';
    const isClearWeather = weather === 'Clear';
    const isRaining = weather === 'Rain';
    const isDrought = weather === 'Drought';
    const isWinter = season === 'Winter';
    const exteriorLampHrs = isRaining ? this.isExteriorLampHours() : false;
    const rainDouseProb = windSpeed > 1.0 ? 0.0055 : 0.0028;
    const hasActiveBuildSite = this.hasAnyActiveConstructionSite ? this.hasAnyActiveConstructionSite() : false;
    const csCount = hasActiveBuildSite ? this._populateConstructionAABBs() : 0;
    const maxTrees = Sim.CONFIG.MAX_TREES || 420;
    const regrowChance = season === 'Spring' ? 0.006 : (season === 'Summer' ? 0.004 : 0.0025);
    const tWater = T.WATER;
    const tStoneFloor = T.STONE_FLOOR;
    const tCobble = T.COBBLE_ROAD;
    const tGranary = T.STONE_GRANARY;
    const tWoodBridge = T.WOOD_BRIDGE;
    const tStoneBridge = T.STONE_BRIDGE;
    const tTorch = T.TORCH_POST;
    const tDirt = T.DIRT;
    const tGrass = T.GRASS;
    const tCamp = T.CAMPFIRE;
    const tHearth = T.HEARTH;
    const tBloom = T.BLOOMERY;
    const tBush = T.BERRY_BUSH;
    const tTree = T.TREE;
    const tMem = T.MEMORIAL;
    const tCrop = T.CROP_PLOT;
    const tSeedL = T.SEED_LEDGER;
    const tCaseL = T.CASE_LEDGER;

    let outdoorSnowSum = 0;
    let outdoorSnowCount = 0;

    for (let y = 0; y < H; y++) {
      const row = grid[y];
      const rowOffset = y * W;
      for (let x = 0; x < W; x++) {
        const cellIdx = rowOffset + x;
        const tile = row[x];
        if (tile.frontierLocked) continue;
        const tp = tile.type;
        const tpId = tp.id | 0;
        const tileIndoors = tile.isIndoors;
        const tileOnFire = tile.onFire;
        const temp = tile.temp + hd[cellIdx];
        tile.temp = temp;

        let wallCount = 0;
        const isLitFire = tileOnFire || tp === tCamp || (tp === tHearth && tile.fuel > 0) || (tp === tBloom && tile.fuel > 0);
        if (!isLitFire) {
          const cool = _physCoolingLUT[tpId];
          if (tileIndoors) {
            const rid = tile.roomId;
            const estId = (rid > 0 && rid < 512) ? roomEst[rid] : 0;
            const est = (estId > 0 && estId < 512) ? estatesById[estId] : null;
            const coolFactor = (tp === tStoneFloor || (est && est.isStoneManor)) ? 0.15 : 0.22;
            let nextT = temp + (ambientTemp - temp) * (cool * coolFactor);
            if (rid > 0 && rid < 512 && litRooms[rid] && nextT < 32) {
              nextT += (32 - nextT) * 0.14;
            } else if (estId > 0 && estId < 512 && litEstates[estId] && nextT < 26) {
              nextT += (26 - nextT) * 0.11;
            }
            tile.temp = nextT;
          } else {
            wallCount = adjWalls ? adjWalls[cellIdx] : this.countAdjacentWalls(x, y);
            const shelterMod = Math.max(0.32, 1.0 - wallCount * 0.17);
            tile.temp = temp + (ambientTemp - temp) * cool * shelterMod;
          }
        }

        // Dynamic per-tile snowpack & melt
        if (tp === tWater || tileIndoors || tile.doorRoomId > 0) {
          sg[cellIdx] = 0;
        } else if (isLitFire) {
          const sv0 = sg[cellIdx];
          if (sv0 > 0) {
            tile.moisture = Math.min(1.0, tile.moisture + sv0 * 0.12);
            sg[cellIdx] = 0;
          }
        } else {
          let sVal = sg[cellIdx];
          const tNow = tile.temp;
          if (isSnowing && tNow <= 2) {
            const dHash = (((x * 73856093) ^ (y * 19349663)) >>> 0);
            const driftVar = 0.84 + ((dHash & 15) / 15) * 0.36 + Math.min(0.25, windSpeed * 0.14);
            const wallDrift = wallCount > 0 ? wallCount * 0.0005 : 0;
            sVal = Math.min(1.0, sVal + 0.0045 * driftVar + wallDrift);
          } else if (isClearWeather && tNow < -3 && sVal < 0.18) {
            sVal = Math.min(0.18, sVal + 0.0006);
          }
          if (tNow > 2 && sVal > 0) {
            const melt = Math.min(sVal, (tNow - 2) * 0.0015 + (isRaining ? 0.0016 : 0));
            sVal -= melt;
            tile.moisture = Math.min(1.0, tile.moisture + melt * 0.32);
          }
          if (tp === tCobble && sVal > 0.14) sVal = Math.max(0.14, sVal * 0.86);
          sg[cellIdx] = sVal;
          outdoorSnowSum += sVal;
          outdoorSnowCount++;
        }

        // Moisture physics
        if (tp !== tWater) {
          let m = tile.moisture;
          if (tileIndoors || tile.doorRoomId > 0) {
            m = Math.max(0.08, m + (0.12 - m) * 0.025);
          } else if (tp === tGranary) {
            m = Math.max(0.08, Math.min(0.22, m + (0.14 - m) * 0.02));
          } else {
            const baselineM = (tp === tWoodBridge || tp === tStoneBridge) ? 0.58 : 0.30;
            if (isRaining) m = Math.min(1.0, m + 0.008);
            else if (isSnowing) m = Math.min(0.78, m + 0.003);
            else if (isDrought) m = Math.max(baselineM * 0.4, m - 0.002);
            else m += (baselineM - m) * 0.004;
          }
          if (tile.temp > 65) m = Math.max(0, m - (tile.temp - 65) * 0.00045);
          tile.moisture = m;
        }

        if (tile.storage && !tileOnFire) this.stepStoragePhysics(x, y, tile);

        if (tp === tTorch && !tileOnFire && !tileIndoors && isRaining && exteriorLampHrs &&
            tile.lampOutReason === '' && this.isLampPostActive(x, y, cellIdx) &&
            Math.random() < rainDouseProb) {
          tile.lampLit = false;
          tile.lampOutReason = 'doused';
          this.lightDirty = true;
        }

        const woodFlag = _physWoodStructLUT[tpId];
        const isWoodStruct = woodFlag === 1 || (woodFlag === 2 && !tileIndoors);
        if (isWoodStruct && !tileOnFire) {
          if (this._stepWoodenStructRot(x, y, cellIdx, tile, tp, tpId, csCount, T)) continue;
        }

        if (dampGrid && dampGrid[cellIdx] > 0) {
          dampGrid[cellIdx]--;
          if (tile.temp > 55) tile.temp = Math.max(45, tile.temp - 2.5);
        }
        if (!tileOnFire && smolderGrid && smolderGrid[cellIdx] > 0) {
          smolderGrid[cellIdx] = 0;
        }

        // Fast ignition short-circuit: skip firebreak/damp/neighbor scan for 99.9%+ cold tiles
        if (!tileOnFire && tile.temp >= _physIgnitionLUT[tpId]) {
          if (!(dampGrid && dampGrid[cellIdx] > 0)) {
            const effIgn = _physIgnitionLUT[tpId] + tile.moisture * 145;
            if (tile.temp >= effIgn) {
              this._tryIgniteHotTile(x, y, tile, tp, tpId, isWoodStruct, T);
            }
          }
        }

        if (tile.traffic > 0 && (!roadGrid || roadGrid[cellIdx] === 0)) {
          tile.traffic = Math.max(0, tile.traffic - 0.00015);
        } else if (tp === tDirt && tile.isRoadDirt && (!roadGrid || roadGrid[cellIdx] === 0) &&
                   !tileIndoors && !isDrought && tile.temp < 35 && Math.random() < 0.0006) {
          this.setTile(x, y, tGrass, null, null, true);
        } else if (tp === tDirt && !tile.isRoadDirt && !tileIndoors && !tileOnFire &&
                   tile.temp < 35 && (tile.traffic || 0) < 0.08 &&
                   !isWinter && !isDrought &&
                   (!roadGrid || roadGrid[cellIdx] === 0) &&
                   (!structEst || structEst[cellIdx] === 0) &&
                   (!roomGrid || roomGrid[cellIdx] === 0) &&
                   !tile.industrialWorkshopId && !tile.playerPropId && !tile.arenaId &&
                   (!this.isAdjacentToAnyDoor || !this.isAdjacentToAnyDoor(x, y))) {
          tile.regrowTimer = (tile.regrowTimer || 0) + 1;
          if (tile.regrowTimer >= 360 && Math.random() < regrowChance) {
            this.setTile(x, y, tGrass, null, null, true);
          }
        }

        this._stepTileEcology(x, y, cellIdx, tile, tp, maxTrees, T);

        const finalTile = row[x];
        if (finalTile.onFire) {
          _physTally[3]++;
          if (finalTile.blazeId > 0) {
            const b = this.getBlazeById(finalTile.blazeId);
            if (b) {
              b.activeBurningTiles++;
              b.lastX = x;
              b.lastY = y;
            }
          } else {
            finalTile.onFire = false;
            const nb = this.igniteTile(x, y, 'spread', null);
            if (nb) nb.activeBurningTiles++;
          }
        }
        const fTp = finalTile.type;
        if (fTp === tBush) {
          _physTally[0]++;
          _physTally[2] += finalTile.berries;
        } else if (fTp === tTree) {
          _physTally[1]++;
        } else if (fTp === tMem) {
          _physTally[20]++;
        } else if (fTp === tCrop) {
          _physTally[18]++;
        } else if (fTp === tSeedL || fTp === tCaseL) {
          _physTally[19]++;
        } else if (finalTile.storage && !finalTile.onFire) {
          const st = finalTile.storage;
          _physTally[4] += st.berries;
          _physTally[5] += st.rations;
          _physTally[6] += st.grain || 0;
          _physTally[7] += st.smokedMeat || 0;
          _physTally[8] += st.curedLeather || 0;
          _physTally[9] += st.rawMeat || 0;
          _physTally[10] += st.rawHide || 0;
          _physTally[11] += st.rawFish || 0;
          _physTally[12] += st.smokedFish || 0;
          _physTally[13] += st.ore || 0;
          _physTally[14] += st.ingot || 0;
          _physTally[15] += st.hardwood || 0;
          _physTally[16] += st.ashlar || 0;
          _physTally[17] += st.wood || 0;
          this._physStoneTally = (this._physStoneTally || 0) + (st.stone || 0);
        }
      }
    }

    this._physSnowSum = outdoorSnowSum;
    this._physSnowCount = outdoorSnowCount;
  },

  _stepPhysicsTelemetryAndLight() {
    const sc = this._physSnowCount || 0;
    this.snowCover = sc > 0 ? (this._physSnowSum / sc) : 0;
    const stats = this.stats;
    stats.bushCount = _physTally[0];
    stats.treeCount = _physTally[1];
    stats.ripeBerries = _physTally[2];
    const burningTotal = _physTally[3];
    stats.storedBerries = _physTally[4];
    stats.storedRations = _physTally[5];
    stats.storedGrain = _physTally[6];
    stats.storedSmokedMeat = _physTally[7];
    stats.storedLeather = _physTally[8];
    stats.storedRawMeat = _physTally[9];
    stats.storedRawHide = _physTally[10];
    stats.storedRawFish = _physTally[11];
    stats.storedSmokedFish = _physTally[12];
    stats.fishingDocks = (this._fishingDocks && this._fishingDocks.length) || 0;
    stats.fishTraps = (this._fishTraps && this._fishTraps.length) || 0;
    stats.storedOre = _physTally[13];
    stats.storedIngots = _physTally[14];
    stats.storedHardwood = _physTally[15];
    stats.storedAshlar = _physTally[16];
    stats.storedWood = _physTally[17];
    stats.storedStone = this._physStoneTally || 0;
    stats.cropPlots = _physTally[18];
    stats.seedLedgers = _physTally[19];
    stats.memorials = _physTally[20];
    stats.paddocks = this.paddocks ? this.paddocks.length : 0;

    let sHerbs = 0;
    let sPoultices = 0;
    let sFrostTonics = 0;
    let sCalmingDraughts = 0;
    let sQuenchFlasks = this.mootQuenchFlasks || 0;
    let sNightshade = 0;
    let sPoisonVials = 0;
    if (this._apothecaryShelves) {
      for (let i = 0; i < this._apothecaryShelves.length; i++) {
        const ref = this._apothecaryShelves[i];
        const stTile = this.inBounds(ref.x, ref.y) ? this.grid[ref.y][ref.x] : null;
        if (stTile && !stTile.onFire && stTile.apothecary) {
          sHerbs += stTile.apothecary.herbs || 0;
          sPoultices += stTile.apothecary.poultice || 0;
          sFrostTonics += stTile.apothecary.frostTonic || 0;
          sCalmingDraughts += stTile.apothecary.calmingDraught || 0;
          sQuenchFlasks += stTile.apothecary.quenchFlask || 0;
          sNightshade += stTile.apothecary.nightshade || 0;
          sPoisonVials += stTile.apothecary.poisonVial || 0;
        }
      }
    }
    if (this._storageTiles) {
      for (let i = 0; i < this._storageTiles.length; i++) {
        const ref = this._storageTiles[i];
        const stTile = this.inBounds(ref.x, ref.y) ? this.grid[ref.y][ref.x] : null;
        if (stTile && !stTile.onFire && stTile.storage) {
          sHerbs += stTile.storage.herbs || 0;
          sPoultices += stTile.storage.poultice || 0;
          sFrostTonics += stTile.storage.frostTonic || 0;
          sCalmingDraughts += stTile.storage.calmingDraught || 0;
          sNightshade += stTile.storage.nightshade || 0;
          sPoisonVials += stTile.storage.poisonVial || 0;
        }
      }
    }
    stats.herbPatches = this._herbPatches ? this._herbPatches.length : 0;
    stats.storedHerbs = sHerbs;
    stats.storedPoultices = sPoultices;
    stats.storedNightshade = sNightshade;
    stats.storedPoisonVials = sPoisonVials;
    stats.storedFrostTonics = sFrostTonics;
    stats.storedCalmingDraughts = sCalmingDraughts;
    stats.storedQuenchFlasks = sQuenchFlasks;
    this._activeBurningCount = burningTotal;
    this.finalizeBlazes();

    const duskMask = this.isExteriorLampHours() ? 1 : 0;
    const lightMinInterval = burningTotal > 40 ? 4 : 0;
    if ((this.lightDirty && (lightMinInterval === 0 || (this.tickCount - this._lastLightEvalTick) >= lightMinInterval)) ||
        duskMask !== this._lastLightDuskMask ||
        (this.tickCount - this._lastLightEvalTick) >= (duskMask ? 12 : 36)) {
      this.recalculateLightGrid();
    }
  },

  stepPhysics() {
    ensurePhysLUTs();
    const T = Sim.CONFIG.TILES;
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    this._physStoneTally = 0;
    this._stepPhysicsPass1Heat(T);
    this._stepPhysicsPass2Tiles(T);
    this._stepPhysicsTelemetryAndLight();
    const elapsed = Math.max(0, ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0);
    this._lastStepPhysicsMs = elapsed;
    this._avgStepPhysicsMs = this._avgStepPhysicsMs > 0 ? (this._avgStepPhysicsMs * 0.9 + elapsed * 0.1) : elapsed;
  },

  stepStoragePhysics(x, y, tile) {
    const T = Sim.CONFIG.TILES;
    const st = tile.storage;
    const smokeTended = st.smokemasterUntil > this.tickCount;
    const masterMult = smokeTended ? 1.40 : 1.0;
    const isSmokehouse = tile.type === T.SMOKEHOUSE;
    const isStorehouse = tile.type === T.STOREHOUSE;
    const isGrainSilo = tile.type === T.GRAIN_SILO;
    const rawSurplus = (this.stats.storedBerries || 0) + (this.stats.storedRawMeat || 0) + (this.stats.storedRawFish || 0);
    const surplusSpeedMult = rawSurplus > 220 ? 1.9 : (rawSurplus > 100 ? 1.45 : 1.0);
    const surplusBatchBonus = rawSurplus > 220 ? 2 : (rawSurplus > 100 ? 1 : 0);
    const cureSpeedMult = (isSmokehouse ? 3.0 : 1.0) * surplusSpeedMult;
    const cureBatchMax = (isSmokehouse ? 3 : 2) + surplusBatchBonus;
    const effCureTemp = isSmokehouse ? Math.max(tile.temp || 0, 38) : (tile.temp || 0);
    // v2.4.0a: Larder Annex rooms reduce food spoilage by 40% (0.60x)
    const larderSpoilMult = (tile.isIndoors && tile.roomId > 0 && this.getRoomRole && this.getRoomRole(tile.roomId) === 'larder') ? 0.60 : 1.0;

    // 0. WILD GAME SMOKING & LEATHER TANNING:
    // - rawMeat cures into spoil-resistant smokedMeat under warm smoke (21C - 135C, smokeTended, or roofed Smokehouse at 3x speed)!
    // - rawHide cures/tans into curedLeather on Drying Racks & Smokehouses
    let activelySmokingMeat = false;
    if ((st.rawMeat || 0) > 0) {
      if ((isSmokehouse) ||
          (((tile.type === T.DRYING_RACK && tile.temp >= 21) || (tile.temp >= 24 && smokeTended)) &&
          tile.temp <= 135 && tile.moisture < 0.54 &&
          ((this.weather !== 'Rain' && this.weather !== 'Snow') || tile.isIndoors || smokeTended))) {
        const heatBoost = 1 + Math.min(2.2, Math.max(0, effCureTemp - 21) / 28);
        st.meatSmokeProgress = (st.meatSmokeProgress || 0) + 0.020 * heatBoost * masterMult * cureSpeedMult;
        activelySmokingMeat = true;
        if (st.meatSmokeProgress >= 1.0) {
          st.meatSmokeProgress = 0;
          const batch = Math.min(cureBatchMax, st.rawMeat);
          st.rawMeat -= batch;
          st.smokedMeat = (st.smokedMeat || 0) + batch;
          this.stats.lifetimeCured += batch;
          if (this.awardCivicMarks) this.awardCivicMarks(1, 'cured_food', true);
        }
      } else if (tile.temp > 2) {
        // Unsmoked raw meat spoils if left in warm/damp crates without smoke or sub-zero freeze
        const mHeat = Math.max(0.3, (tile.temp + 4) / 20);
        const mDamp = 0.6 + tile.moisture * 1.6;
        st.meatSmokeProgress = Math.max(0, (st.meatSmokeProgress || 0) - 0.002);
        if (Math.random() < 0.0018 * mHeat * mDamp * (isGrainSilo ? 0.12 : (isStorehouse ? 0.18 : (tile.type === T.STONE_GRANARY ? 0.35 : 1.0))) * larderSpoilMult) {
          st.rawMeat--;
          this.stats.lifetimeRotted++;
          this.recentEvents.push({ type: 'food_spoil', x, y });
        }
      }
    } else {
      st.meatSmokeProgress = 0;
    }

    if ((st.rawHide || 0) > 0 && (tile.type === T.DRYING_RACK || isSmokehouse)) {
      if (isSmokehouse || (tile.temp >= 6 && tile.temp <= 135 && tile.moisture < 0.60 && (this.weather !== 'Rain' || tile.isIndoors || smokeTended))) {
        const warmHide = (isSmokehouse || tile.temp >= 21) ? 1.45 : 1.0;
        st.hideTanProgress = (st.hideTanProgress || 0) + 0.011 * warmHide * masterMult * cureSpeedMult;
        if (st.hideTanProgress >= 1.0) {
          st.hideTanProgress = 0;
          st.rawHide--;
          st.curedLeather = (st.curedLeather || 0) + 1;
        }
      }
    } else if ((st.rawHide || 0) <= 0) {
      st.hideTanProgress = 0;
    }

    // 0b. FISH SMOKING: rawFish cures into shelf-stable smokedFish on warm DRYING_RACKs & Smokehouses (3x faster!)
    if ((st.rawFish || 0) > 0) {
      if (isSmokehouse ||
          (((tile.type === T.DRYING_RACK && tile.temp >= 21) || (tile.temp >= 24 && smokeTended)) &&
          tile.temp <= 135 && tile.moisture < 0.56 &&
          ((this.weather !== 'Rain' && this.weather !== 'Snow') || tile.isIndoors || smokeTended))) {
        const heatBoost = 1 + Math.min(2.2, Math.max(0, effCureTemp - 21) / 26);
        st.fishSmokeProgress = (st.fishSmokeProgress || 0) + 0.022 * heatBoost * masterMult * cureSpeedMult;
        activelySmokingMeat = true;
        if (st.fishSmokeProgress >= 1.0) {
          st.fishSmokeProgress = 0;
          const batch = Math.min(cureBatchMax, st.rawFish);
          st.rawFish -= batch;
          st.smokedFish = (st.smokedFish || 0) + batch;
          this.stats.lifetimeCured += batch;
          if (this.awardCivicMarks) this.awardCivicMarks(1, 'cured_food', true);
        }
      } else if (tile.temp > 2) {
        const fHeat = Math.max(0.3, (tile.temp + 4) / 20);
        const fDamp = 0.6 + tile.moisture * 1.6;
        st.fishSmokeProgress = Math.max(0, (st.fishSmokeProgress || 0) - 0.002);
        if (Math.random() < 0.0020 * fHeat * fDamp * (isGrainSilo ? 0.12 : (isStorehouse ? 0.18 : (tile.type === T.STONE_GRANARY ? 0.35 : 1.0))) * larderSpoilMult) {
          st.rawFish--;
          this.stats.lifetimeRotted++;
          this.recentEvents.push({ type: 'food_spoil', x, y });
        }
      }
    } else {
      st.fishSmokeProgress = 0;
    }

    // 1. DRYING RACK & SMOKEHOUSE: Warmth + Low Moisture cures fresh berries into Dried Rations!
    if ((tile.type === T.DRYING_RACK || isSmokehouse) && st.berries > 0) {
      if (isSmokehouse || (tile.temp >= 21 && tile.temp <= 135 && tile.moisture < 0.48 && ((this.weather !== 'Rain' && this.weather !== 'Snow') || tile.isIndoors || smokeTended))) {
        const heatBoost = 1 + Math.min(2.2, Math.max(0, effCureTemp - 21) / 30);
        st.dryProgress += 0.018 * heatBoost * masterMult * cureSpeedMult;
        if (st.dryProgress >= 1.0) {
          st.dryProgress = 0;
          const batch = Math.min(cureBatchMax, st.berries);
          st.berries -= batch;
          st.rations += batch;
          this.stats.lifetimeCured += batch;
        }
        return; // Actively smoking/drying halts mold growth!
      }
      if (smokeTended || activelySmokingMeat) {
        return; // Smokemaster tending halts berry mold on drying racks!
      }
    }

    // 2. FRESH BERRY SPOILAGE: Sub-zero winter freeze naturally halts outdoor spoilage; warmth & dampness accelerate it!
    if (st.berries > 0) {
      const heatFactor = tile.temp <= 0 ? 0.06 : Math.max(0.25, (tile.temp + 5) / 22);
      const dampFactor = 0.5 + tile.moisture * 1.8;
      const structFactor = isGrainSilo ? 0.12 : (isStorehouse ? 0.18 : ((tile.type === T.STONE_GRANARY || isSmokehouse) ? 0.22 : 1.0));

      st.spoilProgress += 0.0023 * heatFactor * dampFactor * structFactor * larderSpoilMult;
      if (st.spoilProgress >= 1.0) {
        st.spoilProgress = 0;
        st.berries--;
        this.stats.lifetimeRotted++;
        this.recentEvents.push({ type: 'food_spoil', x, y });
        if (Math.random() < 0.35) {
          this.log(`Fresh berries rotted inside a ${tile.type.name.toLowerCase()} at (${x},${y})!`, 'build', { pos: [x, y] });
        }
      }
    } else {
      st.spoilProgress = 0;
    }

    // 3. DRIED RATIONS: Last ~12x longer, only spoil if soaked in open rain!
    if (st.rations > 0 && tile.type !== T.STONE_GRANARY && !isStorehouse && !isGrainSilo && !isSmokehouse && tile.moisture > 0.72) {
      if (Math.random() < 0.0008 * larderSpoilMult) {
        st.rations--;
        this.stats.lifetimeRotted++;
        this.recentEvents.push({ type: 'food_spoil', x, y });
      }
    }
  },

  getTotalVillageEdibleFood() {
    let rawBerries = 0;
    let grain = 0;
    let rations = 0;
    let smokedMeat = 0;
    let smokedFish = 0;
    const stores = this._storageTiles || [];
    for (let i = 0; i < stores.length; i++) {
      const stPos = stores[i];
      if (!this.inBounds(stPos.x, stPos.y)) continue;
      const t = this.grid[stPos.y][stPos.x];
      if (!t || t.onFire || !t.storage) continue;
      rawBerries += (t.storage.berries || 0);
      grain += (t.storage.grain || 0);
      rations += (t.storage.rations || 0);
      smokedMeat += (t.storage.smokedMeat || 0);
      smokedFish += (t.storage.smokedFish || 0);
    }
    return {
      rawBerries,
      grain,
      rations,
      smokedMeat,
      smokedFish,
      total: rawBerries + grain + rations + smokedMeat + smokedFish
    };
  },

  consumeSurplusRawForBrewing(needed = 2, nearX = -1, nearY = -1, safetyFloor = 30) {
    if (needed <= 0) return 0;
    const food = this.getTotalVillageEdibleFood();
    if ((food.rawBerries + food.grain) < needed) return 0;
    const grainSurplusOk = food.grain >= needed + 4 && (food.total - needed) >= Math.min(safetyFloor, 18);
    const berryMeadOk = food.rawBerries >= needed + 4 && (food.total - needed) >= Math.min(safetyFloor, 16);
    if ((food.total - needed) < safetyFloor && !grainSurplusOk && !berryMeadOk) return 0;

    const stores = this._storageTiles || [];
    let remaining = needed;
    let taken = 0;
    let takenBerries = 0;
    let takenGrain = 0;

    while (remaining > 0) {
      let bestTile = null;
      let bestD = Infinity;
      for (let i = 0; i < stores.length; i++) {
        const sx = stores[i].x;
        const sy = stores[i].y;
        if (!this.inBounds(sx, sy)) continue;
        const t = this.grid[sy][sx];
        if (!t || t.onFire || !t.storage) continue;
        if ((t.storage.grain || 0) <= 0 && (t.storage.berries || 0) <= 0) continue;
        const d = (nearX >= 0 && nearY >= 0) ? (Math.abs(sx - nearX) + Math.abs(sy - nearY)) : i;
        // Prefer crates with Grain first so surplus Grain reliably converts into Mead Hall ale
        const effD = (t.storage.grain || 0) > 0 ? d : (d + 40);
        if (effD < bestD) {
          bestD = effD;
          bestTile = t;
        }
      }
      if (!bestTile) break;
      const st = bestTile.storage;
      if ((st.grain || 0) > 0) {
        const takeG = Math.min(remaining, st.grain);
        st.grain -= takeG;
        remaining -= takeG;
        taken += takeG;
        takenGrain += takeG;
      }
      if (remaining > 0 && (st.berries || 0) > 0) {
        const takeB = Math.min(remaining, st.berries);
        st.berries -= takeB;
        remaining -= takeB;
        taken += takeB;
        takenBerries += takeB;
      }
    }
    if (takenBerries > 0) {
      this.stats.storedBerries = Math.max(0, (this.stats.storedBerries || 0) - takenBerries);
    }
    if (takenGrain > 0 && this.stats.storedGrain !== undefined) {
      this.stats.storedGrain = Math.max(0, (this.stats.storedGrain || 0) - takenGrain);
    }
    return taken;
  },

  stepCultivatorPlots(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    const T = Sim.CONFIG.TILES;
    const fallowLimit = Sim.CONFIG.FALLOW_DECAY_TICKS || 2940;

    // Cache living Cultivator & intact Seed Ledger heir status per estateId
    const estHasCultivator = Object.create(null);
    const estHasHeir = Object.create(null);
    const estHasLedger = Object.create(null);
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned) continue;
      if (o.homeRoomId <= 0) continue;
      const eid = this.getEstateIdForRoom(o.homeRoomId);
      if (eid <= 0) continue;
      if (o.geniusRole === 'Cultivator') estHasCultivator[eid] = true;
      else if (o.getStage() !== 'Child') estHasHeir[eid] = true;
    }

    // v1.7.8a: O(K) registry iteration over _seedLedgers and _cropPlots (zero full-map scans!)
    const seedReg = this._seedLedgers || [];
    const cultivatorHasLedger = Object.create(null);
    for (let li = 0; li < seedReg.length; li++) {
      const lp = seedReg[li];
      if (!this.inBounds(lp.x, lp.y)) continue;
      const t = this.grid[lp.y][lp.x];
      if (t && t.type === T.SEED_LEDGER && !t.onFire) {
        const eid = t.ledgerEstateId > 0 ? t.ledgerEstateId : (t.roomId > 0 ? this.getEstateIdForRoom(t.roomId) : 0);
        if (eid > 0) estHasLedger[eid] = true;
        if (t.ledgerAuthorId > 0) cultivatorHasLedger[t.ledgerAuthorId] = true;
        if (t.ledgerAuthorName) cultivatorHasLedger['n:' + t.ledgerAuthorName] = true;
        if (eid > 0) {
          for (let ri = 0; ri < roster.length; ri++) {
            const ro = roster[ri];
            if (!ro || !ro.alive || ro.homeRoomId <= 0 || ro.geniusRole !== 'Cultivator') continue;
            if (this.getEstateIdForRoom(ro.homeRoomId) === eid) {
              cultivatorHasLedger[ro.id] = true;
              if (ro.name) cultivatorHasLedger['n:' + ro.name] = true;
            }
          }
        }
      }
    }

    const lostNow = Object.create(null);
    const tempGrow = this.season === 'Winter'
      ? (this.ambientTemp > -2 ? 0.006 : 0)
      : (this.season === 'Autumn' ? 0.024 : 0.036);

    const cropReg = this._cropPlots || [];
    for (let ci = cropReg.length - 1; ci >= 0; ci--) {
      const cp = cropReg[ci];
      if (!cp || !this.inBounds(cp.x, cp.y)) continue;
      const x = cp.x;
      const y = cp.y;
      const t = this.grid[y][x];
      if (!t || t.type !== T.CROP_PLOT) continue;
      const eid = t.cropEstateId || 0;
      const hasAnyCultLedger = Boolean((t.cultivatorId > 0 && cultivatorHasLedger[t.cultivatorId]) || (t.cultivatorName && cultivatorHasLedger['n:' + t.cultivatorName]));
      const hasCustodian = Boolean((eid > 0 && estHasCultivator[eid]) || (eid > 0 && estHasLedger[eid] && estHasHeir[eid]) || hasAnyCultLedger);
      if (hasCustodian) {
        t.untendedTicks = Math.max(0, (t.untendedTicks || 0) - 20);
        if (tempGrow > 0 && (this.snowGrid[y * this.w + x] || 0) < 0.40) {
          // v2.4.0a: Estate Workshop wing (Seed Ledger) grants +15% crop growth synergy
          const wsGrowMult = (eid > 0 && this.getEstateWorkshopBonus) ? this.getEstateWorkshopBonus(eid, 0) : 1.0;
          t.cropStage = Math.min(1.0, (t.cropStage || 0) + tempGrow * wsGrowMult);
        }
      } else {
        t.untendedTicks = (t.untendedTicks || 0) + 20;
        if (t.untendedTicks >= fallowLimit) {
          const author = t.cultivatorName || 'the fallen Cultivator';
          const lostKey = eid > 0 ? `est:${eid}` : `plot:${t.plotId || (x + ',' + y)}`;
          this.setTile(x, y, Math.random() < 0.35 ? T.DIRT : T.GRASS);
          if (!lostNow[lostKey] && !this._knowledgeLostEstates[lostKey]) {
            lostNow[lostKey] = true;
            this._knowledgeLostEstates[lostKey] = true;
            this.stats.knowledgeLost = (this.stats.knowledgeLost || 0) + 1;
            if (Sim.Logger) {
              Sim.Logger.record('KNOWLEDGE_LOST', `Without a Seed Ledger or apprentice, ${author}'s cultivated fields went fallow`, {
                author,
                estateId: eid,
                pos: [x, y]
              }, this);
            }
            if (this.log) {
              this.log(`[KNOWLEDGE_LOST] With no Seed Ledger or apprentice left behind, ${author}'s cultivated fields went fallow!`, 'drama', { pos: [x, y] });
            }
          }
        }
      }
    }

    if (this.paddocks && this.paddocks.length > 0) {
      for (let pi = this.paddocks.length - 1; pi >= 0; pi--) {
        const p = this.paddocks[pi];
        // Verify at least 4 paddock tiles still exist
        let validTiles = 0;
        for (let py = p.minY; py <= p.maxY; py++) {
          for (let px = p.minX; px <= p.maxX; px++) {
            if (this.inBounds(px, py) && this.grid[py][px].type === T.LIVESTOCK_PADDOCK) validTiles++;
          }
        }
        if (validTiles < 4) {
          this.paddocks.splice(pi, 1);
          continue;
        }
        // Animate grazing sheep & goats inside paddock bounds
        if (p.animals) {
          for (let ai = 0; ai < p.animals.length; ai++) {
            const an = p.animals[ai];
            const dx = an.tx - an.x;
            const dy = an.ty - an.y;
            const d = Math.hypot(dx, dy);
            if (d < 0.14 || Math.random() < 0.18) {
              an.tx = p.minX + 0.42 + Math.random() * ((p.maxX - p.minX) + 0.16);
              an.ty = p.minY + 0.42 + Math.random() * ((p.maxY - p.minY) + 0.16);
            } else {
              an.x += (dx / d) * 0.10;
              an.y += (dy / d) * 0.10;
            }
          }
        }
        const eid = p.estateId || 0;
        const hasAnyCultLedger = Boolean((p.cultivatorId > 0 && cultivatorHasLedger[p.cultivatorId]) || (p.cultivatorName && cultivatorHasLedger['n:' + p.cultivatorName]));
        const hasCustodian = Boolean((eid > 0 && estHasCultivator[eid]) || (eid > 0 && estHasLedger[eid] && estHasHeir[eid]) || hasAnyCultLedger);
        if (hasCustodian) {
          p.untendedTicks = Math.max(0, (p.untendedTicks || 0) - 20);
          if (p.feedLevel > 0.12) {
            p.feedLevel = Math.max(0, p.feedLevel - 0.006);
            p.prodProgress += 0.030;
            if (p.prodProgress >= 1.0) {
              p.prodProgress -= 1.0;
              p.meatReady = Math.min(4, (p.meatReady || 0) + 2);
              p.leatherReady = Math.min(4, (p.leatherReady || 0) + 1);
            }
          }
        } else {
          p.untendedTicks = (p.untendedTicks || 0) + 20;
          if (p.untendedTicks >= fallowLimit) {
            const author = p.cultivatorName || 'the fallen Cultivator';
            const lostKey = eid > 0 ? `est:${eid}` : `pad:${p.id}`;
            for (let py = p.minY; py <= p.maxY; py++) {
              for (let px = p.minX; px <= p.maxX; px++) {
                if (this.inBounds(px, py) && this.grid[py][px].type === T.LIVESTOCK_PADDOCK) {
                  this.setTile(px, py, T.GRASS);
                }
              }
            }
            this.paddocks.splice(pi, 1);
            if (!lostNow[lostKey] && !this._knowledgeLostEstates[lostKey]) {
              lostNow[lostKey] = true;
              this._knowledgeLostEstates[lostKey] = true;
              this.stats.knowledgeLost = (this.stats.knowledgeLost || 0) + 1;
              if (Sim.Logger) {
                Sim.Logger.record('KNOWLEDGE_LOST', `Without a Seed Ledger or apprentice, ${author}'s livestock scattered into the wilds`, {
                  author,
                  estateId: eid,
                  pos: [p.minX + 1, p.minY + 1]
                }, this);
              }
              if (this.log) {
                this.log(`[KNOWLEDGE_LOST] With no Seed Ledger or apprentice left behind, ${author}'s livestock scattered and pastures grew wild!`, 'drama', { pos: [p.minX + 1, p.minY + 1] });
              }
            }
          }
        }
      }
    }
  },

  isWildlifeFenceOrGate(tp) {
    if (!tp) return true;
    const T = Sim.CONFIG.TILES;
    if (tp === T.DECOR_FENCE || tp === T.WOOD_GATE || tp.isWoodGate ||
        tp === T.WOOD_DOOR || tp === T.IRON_DOOR || tp === T.CELL_DOOR ||
        tp === T.ARENA_POST || tp === T.LIVESTOCK_PADDOCK) return true;
    if (this.isWallTile(tp) || this.isAnyDoorTile(tp)) return true;
    if (!tp.walkable || tp.blocksMovement) return true;
    return false;
  },

  isValidWildlifeTile(x, y, outerOnly = false) {
    if (!this.inBounds(x, y) || !this.grid[y]) return false;
    const T = Sim.CONFIG.TILES;
    const t = this.grid[y][x];
    if (!t || t.frontierLocked || t.isIndoors || t.onFire || t.temp >= 90) return false;
    const tp = t.type;
    if (!tp || this.isWildlifeFenceOrGate(tp) || tp === T.WATER || tp === T.CLIFF || tp.isFloor || tp === T.BED) return false;
    if (tp === T.CAMPFIRE || tp === T.HEARTH || tp === T.BLOOMERY || tp.isStorage) return false;
    const idx = y * this.w + x;
    if (this.roomGrid && this.roomGrid[idx] > 0) return false;
    if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) return false;
    if (outerOnly) {
      const inOuterBand = x < Math.round(this.w * 0.30) || x > Math.round(this.w * 0.70) ||
                          y < Math.round(this.h * 0.28) || y > Math.round(this.h * 0.72);
      if (!inOuterBand) return false;
      if (this.lotEstateGrid && this.lotEstateGrid[idx] > 0) return false;
    }
    return true;
  },

  canWildlifeStep(fromX, fromY, toX, toY) {
    if (!this.isValidWildlifeTile(toX, toY, false)) return false;
    if (toX !== fromX && toY !== fromY) {
      if (!this.isValidWildlifeTile(toX, fromY, false) || !this.isValidWildlifeTile(fromX, toY, false)) {
        return false;
      }
    }
    return true;
  },

  isTileEnclosedForWildlife(x, y, maxNodes = 160) {
    if (!this.isValidWildlifeTile(x, y, false)) return true;
    if (!Sim._stampGrid || !Sim._qx || !Sim._qy) return false;
    const W = this.w;
    const H = this.h;
    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    let head = 0;
    let tail = 0;
    sg[y * W + x] = stamp;
    qx[tail] = x;
    qy[tail] = y;
    tail++;
    while (head < tail && tail < maxNodes) {
      const cx = qx[head];
      const cy = qy[head];
      head++;
      if (cx > 0) {
        const idx = cy * W + (cx - 1);
        if (sg[idx] !== stamp && this.isValidWildlifeTile(cx - 1, cy, false)) {
          sg[idx] = stamp; qx[tail] = cx - 1; qy[tail] = cy; tail++;
          if (tail >= maxNodes) return false;
        }
      }
      if (cx + 1 < W) {
        const idx = cy * W + (cx + 1);
        if (sg[idx] !== stamp && this.isValidWildlifeTile(cx + 1, cy, false)) {
          sg[idx] = stamp; qx[tail] = cx + 1; qy[tail] = cy; tail++;
          if (tail >= maxNodes) return false;
        }
      }
      if (cy > 0) {
        const idx = (cy - 1) * W + cx;
        if (sg[idx] !== stamp && this.isValidWildlifeTile(cx, cy - 1, false)) {
          sg[idx] = stamp; qx[tail] = cx; qy[tail] = cy - 1; tail++;
          if (tail >= maxNodes) return false;
        }
      }
      if (cy + 1 < H) {
        const idx = (cy + 1) * W + cx;
        if (sg[idx] !== stamp && this.isValidWildlifeTile(cx, cy + 1, false)) {
          sg[idx] = stamp; qx[tail] = cx; qy[tail] = cy + 1; tail++;
          if (tail >= maxNodes) return false;
        }
      }
    }
    return tail < maxNodes;
  },

  findWildlifeNextStep(fromX, fromY, toX, toY, maxNodes = 260, checkOnly = false) {
    if (fromX === toX && fromY === toY) {
      if (checkOnly) return true;
      const out = this._wildStepOut || (this._wildStepOut = { x: 0, y: 0 });
      out.x = fromX; out.y = fromY;
      return out;
    }
    if (!this.isValidWildlifeTile(toX, toY, false)) return checkOnly ? false : null;
    if (!Sim._stampGrid || !Sim._qx || !Sim._qy || !Sim._fx || !Sim._fy) return checkOnly ? false : null;
    const W = this.w;
    const H = this.h;
    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    const fx = Sim._fx;
    const fy = Sim._fy;
    let head = 0;
    let tail = 0;
    sg[fromY * W + fromX] = stamp;
    qx[tail] = fromX;
    qy[tail] = fromY;
    fx[tail] = fromX;
    fy[tail] = fromY;
    tail++;
    const limit = Math.min(maxNodes, qx.length);
    while (head < tail && head < limit) {
      const cx = qx[head];
      const cy = qy[head];
      const fStepX = fx[head];
      const fStepY = fy[head];
      const isRoot = head === 0;
      head++;
      for (let di = 0; di < 4; di++) {
        const nx = di === 0 ? cx + 1 : (di === 1 ? cx - 1 : cx);
        const ny = di === 2 ? cy + 1 : (di === 3 ? cy - 1 : cy);
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const nIdx = ny * W + nx;
        if (sg[nIdx] === stamp) continue;
        if (!this.isValidWildlifeTile(nx, ny, false)) continue;
        if (nx === toX && ny === toY) {
          if (checkOnly) return true;
          const out = this._wildStepOut || (this._wildStepOut = { x: 0, y: 0 });
          out.x = isRoot ? nx : fStepX;
          out.y = isRoot ? ny : fStepY;
          return out;
        }
        if (tail < limit) {
          sg[nIdx] = stamp;
          qx[tail] = nx;
          qy[tail] = ny;
          fx[tail] = isRoot ? nx : fStepX;
          fy[tail] = isRoot ? ny : fStepY;
          tail++;
        }
      }
    }
    return checkOnly ? false : null;
  },

  pickWildlifeForageTarget(an) {
    if (!an || !an.active) return false;
    const T = Sim.CONFIG.TILES;
    const maxCropDist = an.kind === 'boar' ? 30 : 26;
    const cropReg = this._cropPlots || [];
    let bestCropX = -1;
    let bestCropY = -1;
    let bestCropScore = -9999;
    let reachChecks = 0;
    for (let ci = 0; ci < cropReg.length; ci++) {
      const cp = cropReg[ci];
      if (!cp || !this.inBounds(cp.x, cp.y)) continue;
      const d = Math.abs(cp.x - an.x) + Math.abs(cp.y - an.y);
      if (d > maxCropDist) continue;
      const t = this.grid[cp.y][cp.x];
      if (!t || t.type !== T.CROP_PLOT || t.frontierLocked || t.onFire) continue;
      if (this.pets && this.pets.length > 0 && Sim.Pets && Sim.Pets.isAreaIntimidated(this, cp.x, cp.y, this._npcsRef)) continue;
      const stage = t.cropStage || 0;
      if (stage < 0.25) continue;
      const sc = 160 + Math.round(stage * 55) - d * 2;
      if (sc <= bestCropScore) continue;
      if (reachChecks >= 8) continue;
      reachChecks++;
      if (!this.findWildlifeNextStep(an.x, an.y, cp.x, cp.y, 260, true)) continue;
      bestCropScore = sc;
      bestCropX = cp.x;
      bestCropY = cp.y;
    }
    if (bestCropX >= 0) {
      an.raidTargetX = bestCropX;
      an.raidTargetY = bestCropY;
      an.raidTargetKind = 'crop';
      an.tx = bestCropX;
      an.ty = bestCropY;
      return true;
    }

    // Low attraction: opportunistic berry-bush nibbling when no reachable Golden Grain plot exists
    if (((this.tickCount + an.id * 13) % 5) === 0) {
      let bestBX = -1;
      let bestBY = -1;
      let bestBScore = -9999;
      const minY = Math.max(0, an.y - 8);
      const maxY = Math.min(this.h - 1, an.y + 8);
      const minX = Math.max(0, an.x - 8);
      const maxX = Math.min(this.w - 1, an.x + 8);
      for (let by = minY; by <= maxY; by++) {
        const row = this.grid[by];
        for (let bx = minX; bx <= maxX; bx++) {
          const bt = row[bx];
          if (!bt || bt.type !== T.BERRY_BUSH || bt.frontierLocked || bt.isIndoors || bt.onFire) continue;
          if ((bt.berries || 0) < 1) continue;
          const d = Math.abs(bx - an.x) + Math.abs(by - an.y);
          const sc = 35 - d * 3;
          if (sc <= bestBScore) continue;
          if (!this.findWildlifeNextStep(an.x, an.y, bx, by, 140, true)) continue;
          bestBScore = sc;
          bestBX = bx;
          bestBY = by;
        }
      }
      if (bestBX >= 0) {
        an.raidTargetX = bestBX;
        an.raidTargetY = bestBY;
        an.raidTargetKind = 'berry';
        an.tx = bestBX;
        an.ty = bestBY;
        return true;
      }
    }
    return false;
  },

  hasActiveHunterComplaint() {
    const list = this.hunterComplaints;
    if (!list || list.length === 0) return false;
    const now = this.tickCount | 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c && !c.resolved && now < c.expiresTick) return true;
    }
    return false;
  },

  lodgeCropRaidComplaint(complainant, hunter, animal, plotX, plotY, kind, log = null) {
    if (!complainant) return null;
    if (!Array.isArray(this.hunterComplaints)) this.hunterComplaints = [];
    const now = this.tickCount | 0;
    const animalKind = kind || (animal && animal.kind) || 'deer';
    const animalId = (animal && animal.active) ? (animal.id | 0) : 0;
    let estateId = 0;
    if (this.inBounds(plotX, plotY) && this.grid[plotY] && this.grid[plotY][plotX]) {
      const pt = this.grid[plotY][plotX];
      estateId = pt.cropEstateId || 0;
      pt.lastGrazedComplainedTick = now;
    }

    let comp = null;
    for (let i = 0; i < this.hunterComplaints.length; i++) {
      const e = this.hunterComplaints[i];
      if (!e || e.resolved || now >= e.expiresTick) continue;
      if (Math.abs(e.plotX - plotX) + Math.abs(e.plotY - plotY) <= 4 && (now - e.createdTick) < 360) {
        comp = e;
        break;
      }
    }
    if (!comp) {
      if (this.hunterComplaints.length >= 12) this.hunterComplaints.shift();
      comp = {
        id: this._nextHunterComplaintId++,
        complainantId: complainant.id | 0,
        complainantName: complainant.name || 'Villager',
        animalId,
        animalKind,
        plotX: plotX | 0,
        plotY: plotY | 0,
        estateId: estateId | 0,
        createdTick: now,
        expiresTick: now + 720,
        assignedHunterId: hunter ? (hunter.id | 0) : 0,
        acknowledged: Boolean(hunter),
        resolved: false,
        neglectPenalized: false
      };
      this.hunterComplaints.push(comp);
    } else if (hunter && (!comp.assignedHunterId || comp.assignedHunterId === hunter.id)) {
      comp.assignedHunterId = hunter.id | 0;
      comp.acknowledged = true;
      if (animalId > 0) comp.animalId = animalId;
    }

    if (animal && animal.active) {
      animal.bountyUntil = Math.max(animal.bountyUntil || 0, now + 840);
      if (hunter) animal.bountyById = hunter.id | 0;
    }

    const emitLog = typeof log === 'function' ? log : this.log;
    if (hunter) {
      hunter._priorityHuntAnimalId = animalId;
      hunter._priorityHuntPlotX = plotX | 0;
      hunter._priorityHuntPlotY = plotY | 0;
      hunter._priorityHuntUntil = now + 840;
      hunter._priorityComplaintId = comp.id | 0;
      hunter._priorityPatrolTicks = 0;
      if (hunter.setCd && Sim.CD) hunter.setCd(Sim.CD.HUNT, 0);
      if (complainant.say) {
        complainant.say(`Wild ${animalKind} raided the grain! Please hunt it down, ${hunter.name}!`, 'danger', true, 'Reported crop-raiding wildlife to Hunter.');
      }
      if (hunter.say) {
        hunter.say(`On it—I'll track that ${animalKind} away from the fields!`, 'thought', true, 'Accepted priority crop-raid hunt.');
      }
      if (emitLog) {
        emitLog(`CROP RAID REPORT: ${complainant.name} complained to Hunter ${hunter.name} about a wild ${animalKind} raiding grain at (${plotX},${plotY})!`, 'life', { pos: [plotX, plotY], npcId: hunter.id });
      }
      if (Sim.Logger) {
        Sim.Logger.record('WILDLIFE', `${complainant.name} reported crop-raiding ${animalKind} at (${plotX},${plotY}) to Hunter ${hunter.name}`, {
          subtype: 'crop_raid_complaint',
          complainantId: complainant.id,
          hunterId: hunter.id,
          animalId,
          animalKind,
          pos: [plotX, plotY]
        }, this);
      }
    } else {
      if (complainant.say) {
        complainant.say(`A wild ${animalKind} raided the grain—where are our Hunters?!`, 'danger', true, 'Spotted crop-raiding wildlife with no Hunter nearby.');
      }
      if (emitLog) {
        emitLog(`CROP RAID: ${complainant.name} spotted a wild ${animalKind} raiding grain at (${plotX},${plotY}), seeking a Hunter!`, 'life', { pos: [plotX, plotY], npcId: complainant.id });
      }
    }
    return comp;
  },

  resolveHunterComplaintsForAnimal(animalId, hunter, npcs = null) {
    const list = this.hunterComplaints;
    if (!list || list.length === 0) return 0;
    const roster = npcs || this._npcsRef || [];
    let resolved = 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.resolved) continue;
      const matchesAnimal = animalId > 0 && c.animalId === animalId;
      const matchesHunter = hunter && c.id === hunter._priorityComplaintId;
      if (!matchesAnimal && !matchesHunter) continue;
      c.resolved = true;
      resolved++;
      if (hunter && c.complainantId > 0) {
        for (let ri = 0; ri < roster.length; ri++) {
          const o = roster[ri];
          if (o && o.id === c.complainantId && o.alive && o.adjustTrust) {
            o.adjustTrust(hunter.id, 0.08);
            break;
          }
        }
      }
    }
    if (hunter && resolved > 0) {
      hunter._priorityHuntAnimalId = 0;
      hunter._priorityHuntPlotX = -1;
      hunter._priorityHuntPlotY = -1;
      hunter._priorityHuntUntil = 0;
      hunter._priorityComplaintId = 0;
      hunter._priorityPatrolTicks = 0;
    }
    return resolved;
  },

  stepHunterComplaints(npcs = null) {
    const list = this.hunterComplaints;
    if (!list || list.length === 0) return;
    const roster = npcs || this._npcsRef || [];
    const now = this.tickCount | 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      if (!c) {
        list.splice(i, 1);
        continue;
      }
      if (!c.resolved && now >= c.expiresTick && !c.neglectPenalized) {
        c.neglectPenalized = true;
        c.resolved = true;
        let complainant = null;
        for (let ri = 0; ri < roster.length; ri++) {
          const o = roster[ri];
          if (o && o.id === c.complainantId && o.alive) {
            complainant = o;
            break;
          }
        }
        if (complainant && complainant.adjustTrust) {
          let dipped = false;
          if (c.assignedHunterId > 0) {
            complainant.adjustTrust(c.assignedHunterId, -0.14);
            dipped = true;
          } else {
            for (let ri = 0; ri < roster.length; ri++) {
              const h = roster[ri];
              if (h && h.alive && h.calling === 'Hunter' && h.id !== complainant.id) {
                complainant.adjustTrust(h.id, -0.14);
                dipped = true;
              }
            }
          }
          if (dipped && complainant.say) {
            complainant.say('Still no Hunter after beasts trampled the grain...', 'thought', false);
          }
        }
        for (let ri = 0; ri < roster.length; ri++) {
          const h = roster[ri];
          if (h && h._priorityComplaintId === c.id) {
            h._priorityHuntAnimalId = 0;
            h._priorityHuntPlotX = -1;
            h._priorityHuntPlotY = -1;
            h._priorityHuntUntil = 0;
            h._priorityComplaintId = 0;
            h._priorityPatrolTicks = 0;
          }
        }
      }
      if (c.resolved && (now - c.expiresTick) > 840) {
        list.splice(i, 1);
      }
    }
  },

  ejectWildlifeFromIndoors(an) {
    if (!an || !an.active || !this.inBounds(an.x, an.y)) return false;
    const T = Sim.CONFIG.TILES;
    const t = this.grid[an.y][an.x];
    const tp = t && t.type;
    const idx = an.y * this.w + an.x;
    const trapped = !t || t.isIndoors || !tp || !tp.walkable || tp.isFloor || tp === T.BED ||
      tp === T.WATER || tp === T.CLIFF || this.isWallTile(tp) || this.isAnyDoorTile(tp) ||
      (this.roomGrid && this.roomGrid[idx] > 0) ||
      (this.structureEstateGrid && this.structureEstateGrid[idx] > 0);
    if (!trapped) return false;
    for (let rad = 1; rad <= 14; rad++) {
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const nx = an.x + dx;
          const ny = an.y + dy;
          if (this.isValidWildlifeTile(nx, ny, false)) {
            an.x = nx; an.y = ny;
            an.rx = nx; an.ry = ny;
            an.tx = nx; an.ty = ny;
            return true;
          }
        }
      }
    }
    return false;
  },

  ejectAllIndoorWildlife() {
    if (!this.wildlife) return 0;
    let moved = 0;
    for (let i = 0; i < this.wildlife.length; i++) {
      const an = this.wildlife[i];
      if (an && an.active && this.ejectWildlifeFromIndoors(an)) moved++;
    }
    return moved;
  },

  spawnWildlifeInSlot(slotObj, kind = '', preferOuter = true) {
    if (!slotObj || !this.grid || this.grid.length !== this.h) return false;
    const chosenKind = kind || (Math.random() < 0.64 ? 'deer' : 'boar');
    const roster = this._npcsRef;
    let sx = -1;
    let sy = -1;
    for (let pass = 0; pass < 2 && sx < 0; pass++) {
      const outer = preferOuter && pass === 0;
      const ub = this.unlockedBounds || { minX: 0, minY: 0, maxX: this.w, maxY: this.h };
      const uSpanW = Math.max(1, (ub.maxX - ub.minX) - 4);
      const uSpanH = Math.max(1, (ub.maxY - ub.minY) - 4);
      for (let t = 0; t < 28; t++) {
        const cx = ub.minX + 2 + Math.floor(Math.random() * uSpanW);
        const cy = ub.minY + 2 + Math.floor(Math.random() * uSpanH);
        if (!this.isValidWildlifeTile(cx, cy, outer)) continue;
        const T_SP = Sim.CONFIG.TILES;
        const sTile = this.grid[cy] && this.grid[cy][cx];
        if (!sTile || sTile.type === T_SP.CROP_PLOT || sTile.type === T_SP.LIVESTOCK_PADDOCK) continue;
        if (this.isTileEnclosedForWildlife && this.isTileEnclosedForWildlife(cx, cy, 160)) continue;
        let tooClose = false;
        if (roster) {
          for (let i = 0; i < roster.length; i++) {
            const o = roster[i];
            if (!o || !o.alive || o.isOffMap || o.inLodging) continue;
            if (Math.abs(o.x - cx) + Math.abs(o.y - cy) < 7) {
              tooClose = true;
              break;
            }
          }
        }
        if (!tooClose) {
          sx = cx;
          sy = cy;
          break;
        }
      }
    }
    if (sx < 0) return false;
    const maxHp = chosenKind === 'boar' ? 26 : 16;
    slotObj.id = ++this._nextWildlifeId;
    slotObj.active = true;
    slotObj.kind = chosenKind;
    slotObj.x = sx;
    slotObj.y = sy;
    slotObj.rx = sx;
    slotObj.ry = sy;
    slotObj.tx = sx;
    slotObj.ty = sy;
    slotObj.hp = maxHp;
    slotObj.maxHp = maxHp;
    slotObj.state = 'grazing';
    slotObj.moveCd = 4 + (slotObj.slot % 8);
    slotObj.fleeTicks = 0;
    slotObj.facing = Math.random() < 0.5 ? -1 : 1;
    slotObj.targetedById = 0;
    slotObj.spawnDay = this.day || 1;
    slotObj.grazeCd = 40 + (slotObj.slot % 40);
    slotObj.raidTargetX = -1;
    slotObj.raidTargetY = -1;
    slotObj.raidTargetKind = '';
    slotObj.lastRaidedTick = -9999;
    slotObj.lastRaidedX = -1;
    slotObj.lastRaidedY = -1;
    slotObj.bountyUntil = 0;
    slotObj.bountyById = 0;
    return true;
  },

  seedInitialWildlife() {
    if (!this.wildlife) return 0;
    for (let i = 0; i < this.wildlife.length; i++) {
      this.wildlife[i].active = false;
      this.wildlife[i].id = 0;
      this.wildlife[i].targetedById = 0;
    }
    const target = Sim.CONFIG.WILDLIFE_TARGET_WARM || 12;
    let spawned = 0;
    for (let i = 0; i < this.wildlife.length && spawned < target; i++) {
      const k = (i % 3 === 2) ? 'boar' : 'deer';
      if (this.spawnWildlifeInSlot(this.wildlife[i], k, true)) {
        spawned++;
      }
    }
    if (this.stats) this.stats.wildGame = spawned;
    return spawned;
  },

  getWildlifeById(id) {
    if (!id || id <= 0 || !this.wildlife) return null;
    for (let i = 0; i < this.wildlife.length; i++) {
      const an = this.wildlife[i];
      if (an && an.active && an.id === id) return an;
    }
    return null;
  },

  getWildlifeAt(gx, gy, maxDist = 0.95) {
    if (!this.wildlife) return null;
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this.wildlife.length; i++) {
      const an = this.wildlife[i];
      if (!an || !an.active) continue;
      const ax = (typeof an.rx === 'number' ? an.rx : an.x) + 0.5;
      const ay = (typeof an.ry === 'number' ? an.ry : an.y) + 0.5;
      const d = Math.hypot(ax - gx, ay - gy);
      if (d <= bestD) {
        bestD = d;
        best = an;
      }
    }
    return best;
  },

  stepWildlife(npcs = null) {
    if (!this.wildlife) return;
    const roster = npcs || this._npcsRef;
    const dirs8 = Sim.NPCHelpers ? Sim.NPCHelpers.DIRS_8 : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
    let activeCount = 0;
    let freeSlot = null;

    for (let i = 0; i < this.wildlife.length; i++) {
      const an = this.wildlife[i];
      if (!an.active) {
        if (!freeSlot) freeSlot = an;
        continue;
      }
      if (!this.inBounds(an.x, an.y) || an.hp <= 0) {
        an.active = false;
        an.id = 0;
        an.targetedById = 0;
        if (!freeSlot) freeSlot = an;
        continue;
      }
      this.ejectWildlifeFromIndoors(an);
      const curT = this.grid[an.y][an.x];
      if (curT && curT.onFire) {
        an.hp -= 8;
        an.fleeTicks = 20;
        if (an.hp <= 0) {
          an.active = false;
          an.id = 0;
          an.targetedById = 0;
          continue;
        }
      }
      activeCount++;

      if (an.targetedById > 0 && roster) {
        const hunter = roster[an.targetedById - 1];
        if (!hunter || !hunter.alive || hunter.isOffMap || hunter.inLodging || hunter._huntTargetId !== an.id) {
          an.targetedById = 0;
        }
      }

      if (an.fleeTicks > 0) an.fleeTicks--;
      if (an.moveCd > 0) an.moveCd--;
      if (an.grazeCd > 0) an.grazeCd--;

      // Check for nearby non-hunting villagers spooking the animal into darting away!
      let spookX = -1;
      let spookY = -1;
      let spookDist = 99;
      if (roster && ((this.tickCount + i) % 2 === 0 || an.fleeTicks > 0)) {
        const spookRad = an.kind === 'deer' ? 3 : 2;
        for (let j = 0; j < roster.length; j++) {
          const o = roster[j];
          if (!o || !o.alive || o.isOffMap || o.inLodging) continue;
          const isStalkingThis = o._huntTargetId === an.id;
          if (isStalkingThis) continue; // Stalking hunter approaches quietly!
          const cd = Math.max(Math.abs(o.x - an.x), Math.abs(o.y - an.y));
          if (cd <= spookRad && cd < spookDist) {
            spookDist = cd;
            spookX = o.x;
            spookY = o.y;
          }
        }
        if (spookX >= 0) {
          an.fleeTicks = Math.max(an.fleeTicks, an.kind === 'deer' ? 16 : 10);
          an.state = 'darting';
          if (an.moveCd > 2) an.moveCd = 1;
        }
      }

      if (an.fleeTicks <= 0) {
        an.state = an.targetedById > 0 ? 'hunted' : 'grazing';
      }

      if (an.moveCd <= 0) {
        const T = Sim.CONFIG.TILES;
        const ubW = this.unlockedBounds || { minX: 0, minY: 0, maxX: this.w, maxY: this.h };
        const wMinX = (ubW.minX | 0);
        const wMaxX = (ubW.maxX | 0) - 1;
        const wMinY = (ubW.minY | 0);
        const wMaxY = (ubW.maxY | 0) - 1;
        if (an.fleeTicks > 0) {
          an.raidTargetX = -1;
          an.raidTargetY = -1;
          an.raidTargetKind = '';
          const refX = spookX >= 0 ? spookX : ((wMinX + wMaxX) >> 1);
          const refY = spookY >= 0 ? spookY : ((wMinY + wMaxY) >> 1);
          let bestNx = -1;
          let bestNy = -1;
          let bestSc = -999;
          const start = (this.tickCount + i * 3) & 7;
          for (let k = 0; k < 8; k++) {
            const d = dirs8[(start + k) & 7];
            const nx = an.x + d[0];
            const ny = an.y + d[1];
            if (!this.canWildlifeStep(an.x, an.y, nx, ny)) continue;
            let sc = Math.abs(nx - refX) + Math.abs(ny - refY);
            // v2.9.5: Repel fleeing wildlife away from unlocked Frontier borders & corners so they never clump
            const edgeDist = Math.min(nx - wMinX, wMaxX - nx, ny - wMinY, wMaxY - ny);
            const cdNW = Math.max(Math.abs(nx - wMinX), Math.abs(ny - wMinY));
            const cdNE = Math.max(Math.abs(wMaxX - nx), Math.abs(ny - wMinY));
            const cdSW = Math.max(Math.abs(nx - wMinX), Math.abs(wMaxY - ny));
            const cdSE = Math.max(Math.abs(wMaxX - nx), Math.abs(wMaxY - ny));
            const minCornerDist = Math.min(cdNW, cdNE, cdSW, cdSE);
            if (edgeDist < 5) sc -= (5 - edgeDist) * 2.0;
            if (minCornerDist < 12) sc -= (12 - minCornerDist) * 1.25;
            if (sc > bestSc) {
              bestSc = sc;
              bestNx = nx;
              bestNy = ny;
            }
          }
          if (bestNx >= 0) {
            if (bestNx !== an.x) an.facing = bestNx > an.x ? 1 : -1;
            an.x = bestNx;
            an.y = bestNy;
            an.tx = bestNx;
            an.ty = bestNy;
          }
          an.moveCd = an.kind === 'deer' ? 2 : 3;
        } else {
          // v3.2.0: Crop-raiding grazing bias (Golden Grain > Berry Bushes, fence-respecting BFS)
          if (an.grazeCd <= 0 && an.raidTargetX < 0) {
            this.pickWildlifeForageTarget(an);
          }
          let handledRaid = false;
          if (an.raidTargetX >= 0 && this.inBounds(an.raidTargetX, an.raidTargetY)) {
            const rt = this.grid[an.raidTargetY][an.raidTargetX];
            const validCrop = an.raidTargetKind === 'crop' && rt && rt.type === T.CROP_PLOT && (rt.cropStage || 0) >= 0.25 && !rt.onFire;
            const validBerry = an.raidTargetKind === 'berry' && rt && rt.type === T.BERRY_BUSH && (rt.berries || 0) >= 1 && !rt.onFire;
            if (!validCrop && !validBerry) {
              an.raidTargetX = -1;
              an.raidTargetY = -1;
              an.raidTargetKind = '';
            } else if (an.x === an.raidTargetX && an.y === an.raidTargetY) {
              if (validCrop) {
                const dmg = an.kind === 'boar' ? 0.45 : 0.35;
                rt.cropStage = Math.max(0.08, (rt.cropStage || 0.25) - dmg);
                rt.lastGrazedTick = this.tickCount | 0;
                rt.lastGrazedByAnimalId = an.id | 0;
                rt.lastGrazedKind = an.kind;
                an.lastRaidedTick = this.tickCount | 0;
                an.lastRaidedX = an.x;
                an.lastRaidedY = an.y;
                an.grazeCd = 200;
                if (this.stats) this.stats.cropRaids = (this.stats.cropRaids || 0) + 1;
                if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(an.x, an.y, an.x, an.y, false, 2);
                else this.terrainDirty = true;
              } else {
                rt.berries = Math.max(0, (rt.berries || 1) - 1);
                if (rt.berries === 0) rt.regrowTimer = Sim.CONFIG.BERRY_REGROW_TICKS || 560;
                an.grazeCd = 240;
              }
              an.raidTargetX = -1;
              an.raidTargetY = -1;
              an.raidTargetKind = '';
              an.state = 'grazing';
              an.moveCd = 12;
              handledRaid = true;
            } else {
              const step = this.findWildlifeNextStep(an.x, an.y, an.raidTargetX, an.raidTargetY, 260, false);
              if (step) {
                if (step.x !== an.x) an.facing = step.x > an.x ? 1 : -1;
                an.x = step.x;
                an.y = step.y;
                an.tx = step.x;
                an.ty = step.y;
                an.state = an.raidTargetKind === 'crop' ? 'raiding' : 'foraging';
                an.moveCd = an.kind === 'deer' ? 4 : 5;
                handledRaid = true;
              } else {
                // Target enclosed / blocked by fence — cleanly fall back to wild wandering!
                an.raidTargetX = -1;
                an.raidTargetY = -1;
                an.raidTargetKind = '';
                an.grazeCd = Math.max(an.grazeCd || 0, 45);
              }
            }
          }
          if (!handledRaid) {
            if ((an.x === an.tx && an.y === an.ty) || Math.random() < 0.24) {
              let ox = Math.floor(Math.random() * 9) - 4;
              let oy = Math.floor(Math.random() * 7) - 3;
              // v2.9.5: Gently steer grazing wildlife inward from unlocked Frontier edges
              if (an.x < wMinX + 8) ox += 3;
              else if (an.x > wMaxX - 8) ox -= 3;
              if (an.y < wMinY + 8) oy += 3;
              else if (an.y > wMaxY - 8) oy -= 3;
              const candX = Math.max(wMinX + 2, Math.min(wMaxX - 2, an.x + ox));
              const candY = Math.max(wMinY + 2, Math.min(wMaxY - 2, an.y + oy));
              if (this.isValidWildlifeTile(candX, candY, false)) {
                an.tx = candX;
                an.ty = candY;
              }
            }
            if (an.x !== an.tx || an.y !== an.ty) {
              const stepX = an.x + Math.sign(an.tx - an.x);
              const stepY = an.y + Math.sign(an.ty - an.y);
              if (this.canWildlifeStep(an.x, an.y, stepX, stepY)) {
                if (stepX !== an.x) an.facing = stepX > an.x ? 1 : -1;
                an.x = stepX;
                an.y = stepY;
              } else if (stepX !== an.x && this.canWildlifeStep(an.x, an.y, stepX, an.y)) {
                an.facing = stepX > an.x ? 1 : -1;
                an.x = stepX;
              } else if (stepY !== an.y && this.canWildlifeStep(an.x, an.y, an.x, stepY)) {
                an.y = stepY;
              } else {
                an.tx = an.x;
                an.ty = an.y;
              }
            }
            an.moveCd = 10 + ((an.id + i) % 8);
          }
        }
      }
    }

    // Seasonal gentle replenishment (Spring/Summer 12, Autumn 10, leaner Winter 6)
    const targetCap = Math.min(
      this.MAX_WILDLIFE,
      this.season === 'Winter'
        ? (Sim.CONFIG.WILDLIFE_TARGET_WINTER || 6)
        : (this.season === 'Autumn'
          ? (Sim.CONFIG.WILDLIFE_TARGET_AUTUMN || 10)
          : (Sim.CONFIG.WILDLIFE_TARGET_WARM || 12))
    );
    if (this._wildlifeRespawnCd > 0) this._wildlifeRespawnCd--;
    if (activeCount < targetCap && freeSlot && this._wildlifeRespawnCd <= 0) {
      if (this.spawnWildlifeInSlot(freeSlot, '', true)) {
        activeCount++;
      }
      this._wildlifeRespawnCd = this.season === 'Winter' ? 260 : 140;
    }
    if (this.stats) this.stats.wildGame = activeCount;
    if (this.tickCount % 20 === 0 && this.stepHunterComplaints) {
      this.stepHunterComplaints(roster);
    }
  },

  // --- v2.0.3: DYNAMIC FISH SHOALS & WICKER FISH TRAPS ---

  getFishShoalById(id) {
    if (!id || id <= 0 || !this.fishShoals) return null;
    for (let i = 0; i < this.fishShoals.length; i++) {
      const sh = this.fishShoals[i];
      if (sh && sh.active && sh.id === id) return sh;
    }
    return null;
  },

  isValidShoalWaterTile(x, y, minSpacing = 5, ignoreSlot = -1) {
    if (!this.inBounds(x, y)) return false;
    const T = Sim.CONFIG.TILES;
    if (this.grid[y][x].type !== T.WATER) return false;
    if (this.isNearBridgeSpan && this.isNearBridgeSpan(x, y, 2)) return false;
    let nearShore = false;
    for (let dy = -2; dy <= 2 && !nearShore; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (!this.inBounds(nx, ny)) continue;
        const nt = this.grid[ny][nx];
        if (!nt || !nt.type) continue;
        if (nt.type === T.FISHING_DOCK || (nt.type.walkable && nt.type !== T.WATER && !this.isHardNaturalObstacle(nt.type) && !nt.isIndoors)) {
          nearShore = true;
          break;
        }
      }
    }
    if (!nearShore) return false;
    if (minSpacing > 0 && this.fishShoals) {
      for (let i = 0; i < this.fishShoals.length; i++) {
        if (i === ignoreSlot) continue;
        const sh = this.fishShoals[i];
        if (!sh || !sh.active) continue;
        if (Math.max(Math.abs(sh.x - x), Math.abs(sh.y - y)) < minSpacing) return false;
      }
    }
    return true;
  },

  findBestShoalWaterTile(minSpacing = 5, ignoreSlot = -1) {
    const W = this.w;
    const H = this.h;
    const ax = this.spawnAnchorX !== undefined ? this.spawnAnchorX : (W >> 1);
    const ay = this.spawnAnchorY !== undefined ? this.spawnAnchorY : (H >> 1);
    let bestX = -1;
    let bestY = -1;
    let bestScore = -9999;
    for (let attempt = 0; attempt < 90; attempt++) {
      const cx = 2 + Math.floor(Math.random() * (W - 4));
      const cy = 2 + Math.floor(Math.random() * (H - 4));
      if (!this.isValidShoalWaterTile(cx, cy, minSpacing, ignoreSlot)) continue;
      const dist = Math.hypot(cx - ax, cy - ay);
      const sc = 80 - dist * 0.65 + Math.random() * 14;
      if (sc > bestScore) {
        bestScore = sc;
        bestX = cx;
        bestY = cy;
      }
    }
    if (bestX < 0 && minSpacing > 3) {
      return this.findBestShoalWaterTile(3, ignoreSlot);
    }
    return bestX >= 0 ? { x: bestX, y: bestY } : null;
  },

  seedInitialFishShoals() {
    if (!this.fishShoals) return 0;
    for (let i = 0; i < this.fishShoals.length; i++) {
      const sh = this.fishShoals[i];
      sh.active = false;
      sh.id = 0;
      sh.stock = 0;
      sh.driftCd = 0;
    }
    const target = Math.max(4, Math.min(this.fishShoals.length, Math.round((this._waterTileCount || 0) / 34)));
    let spawned = 0;
    for (let i = 0; i < target; i++) {
      const pos = this.findBestShoalWaterTile(5, i);
      if (!pos) continue;
      const sh = this.fishShoals[i];
      sh.id = ++this._nextShoalId;
      sh.active = true;
      sh.x = pos.x;
      sh.y = pos.y;
      sh.maxStock = 4 + (i % 3);
      sh.stock = sh.maxStock;
      sh.driftCd = 0;
      spawned++;
    }
    if (this.stats) this.stats.fishShoals = spawned;
    return spawned;
  },

  stepFishShoalsAndTraps(npcs = null) {
    const T = Sim.CONFIG.TILES;
    const isWinterFreeze = this.season === 'Winter' && this.ambientTemp < -1;
    const regen = isWinterFreeze ? 0.012 : (this.season === 'Autumn' ? 0.035 : 0.060);
    let activeShoals = 0;
    if (this.fishShoals) {
      for (let i = 0; i < this.fishShoals.length; i++) {
        const sh = this.fishShoals[i];
        if (!sh || !sh.active) continue;
        if (!this.inBounds(sh.x, sh.y) || this.grid[sh.y][sh.x].type !== T.WATER) {
          const moved = this.findBestShoalWaterTile(4, i);
          if (moved) {
            sh.x = moved.x;
            sh.y = moved.y;
            sh.stock = Math.max(1, sh.stock);
          } else {
            sh.active = false;
            continue;
          }
        }
        activeShoals++;
        if (sh.stock <= 0.1) {
          sh.driftCd = (sh.driftCd || 0) + 10;
          if (sh.driftCd >= 160) {
            const nextSpot = this.findBestShoalWaterTile(5, i);
            if (nextSpot) {
              sh.x = nextSpot.x;
              sh.y = nextSpot.y;
              sh.stock = 2 + (i % 2);
              sh.driftCd = 0;
            }
          }
        } else if (sh.stock < sh.maxStock) {
          sh.stock = Math.min(sh.maxStock, sh.stock + regen);
          sh.driftCd = 0;
        }
      }
      const targetCap = Math.max(4, Math.min(this.fishShoals.length, Math.round((this._waterTileCount || 0) / 38)));
      if (activeShoals < targetCap) {
        for (let i = 0; i < this.fishShoals.length; i++) {
          if (this.fishShoals[i].active) continue;
          const pos = this.findBestShoalWaterTile(5, i);
          if (pos) {
            const sh = this.fishShoals[i];
            sh.id = ++this._nextShoalId;
            sh.active = true;
            sh.x = pos.x;
            sh.y = pos.y;
            sh.maxStock = 4 + (i % 3);
            sh.stock = 2 + (i % 2);
            sh.driftCd = 0;
            activeShoals++;
          }
          break;
        }
      }
    }
    if (this.stats) this.stats.fishShoals = activeShoals;

    // Tick passive wicker fish traps along riverbanks/lakeshores
    const traps = this._fishTraps || [];
    const trapRate = isWinterFreeze ? 0.012 : (this.season === 'Autumn' ? 0.032 : 0.048);
    for (let i = 0; i < traps.length; i++) {
      const tp = traps[i];
      if (!tp || !this.inBounds(tp.x, tp.y)) continue;
      const tile = this.grid[tp.y][tp.x];
      if (!tile || tile.type !== T.FISH_TRAP || !tile.fishTrap) continue;
      const ft = tile.fishTrap;
      const cap = ft.cap || 2;
      if ((ft.rawFish || 0) >= cap) {
        ft.progress = 0;
        continue;
      }
      let nearShoal = false;
      if (this.fishShoals) {
        for (let si = 0; si < this.fishShoals.length; si++) {
          const sh = this.fishShoals[si];
          if (sh && sh.active && sh.stock >= 1 &&
              Math.max(Math.abs(sh.x - tp.x), Math.abs(sh.y - tp.y)) <= 4) {
            nearShoal = true;
            break;
          }
        }
      }
      ft.progress = (ft.progress || 0) + (nearShoal ? trapRate * 1.45 : trapRate * 0.72);
      if (ft.progress >= 1.0) {
        ft.progress = 0;
        ft.rawFish = (ft.rawFish || 0) + 1;
      }
    }
  }
  });
})();
