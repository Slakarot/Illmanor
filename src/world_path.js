window.Sim = window.Sim || {};
// Sim.World prototype module: Tile LUTs, Prop Registries, Walkability, Roads/Bridges, Specialist & VIP Lookups
(() => {
  Object.assign(Sim.World.prototype, {
  initTileRegistries() {
    const T = Sim.CONFIG.TILES;
    this._morgueSlabs = [];
    this._bloomeries = [];
    this._armoryRacks = [];
    this._anvils = [];
    this._forgeLedgers = [];
    this._caseLedgers = [];
    this._seedLedgers = [];
    this._cropPlots = [];
    this._paddockTiles = [];
    this._storageTiles = [];
    this._herbPatches = [];
    this._alembics = [];
    this._apothecaryShelves = [];
    this._alchemyLedgers = [];
    this._loftStairs = [];
    this._deadDrops = [];
    this._occultShrines = [];
    this._fishingDocks = [];
    this._fishTraps = [];
    this._pillories = [];
    this._diceTables = [];
    this._bardStages = [];
    this._archeryButts = [];
    if (!this._regSlotGrid || this._regSlotGrid.length !== this.w * this.h) {
      this._regSlotGrid = new Int16Array(this.w * this.h);
    }
    this._regSlotGrid.fill(-1);
    if (!this._tileRegistryById || this._tileRegistryById.length < 128) {
      this._tileRegistryById = new Array(128);
    } else {
      this._tileRegistryById.fill(null);
    }
    this._tileRegistryById[T.MORGUE_SLAB.id] = this._morgueSlabs;
    this._tileRegistryById[T.BLOOMERY.id] = this._bloomeries;
    this._tileRegistryById[T.ARMORY_RACK.id] = this._armoryRacks;
    this._tileRegistryById[T.ANVIL.id] = this._anvils;
    this._tileRegistryById[T.FORGE_LEDGER.id] = this._forgeLedgers;
    this._tileRegistryById[T.CASE_LEDGER.id] = this._caseLedgers;
    this._tileRegistryById[T.SEED_LEDGER.id] = this._seedLedgers;
    this._tileRegistryById[T.CROP_PLOT.id] = this._cropPlots;
    this._tileRegistryById[T.LIVESTOCK_PADDOCK.id] = this._paddockTiles;
    this._tileRegistryById[T.WOOD_CRATE.id] = this._storageTiles;
    this._tileRegistryById[T.DRYING_RACK.id] = this._storageTiles;
    this._tileRegistryById[T.STONE_GRANARY.id] = this._storageTiles;
    this._tileRegistryById[T.HERB_PATCH.id] = this._herbPatches;
    this._tileRegistryById[T.ALEMBIC.id] = this._alembics;
    this._tileRegistryById[T.APOTHECARY_SHELF.id] = this._apothecaryShelves;
    this._tileRegistryById[T.ALCHEMY_LEDGER.id] = this._alchemyLedgers;
    this._tileRegistryById[T.LOFT_STAIRS.id] = this._loftStairs;
    this._tileRegistryById[T.DEAD_DROP.id] = this._deadDrops;
    this._tileRegistryById[T.OCCULT_SHRINE.id] = this._occultShrines;
    this._tileRegistryById[T.FISHING_DOCK.id] = this._fishingDocks;
    this._tileRegistryById[T.FISH_TRAP.id] = this._fishTraps;
    this._tileRegistryById[T.PILLORY.id] = this._pillories;
    this._tileRegistryById[T.DICE_TABLE.id] = this._diceTables;
    this._tileRegistryById[T.BARD_STAGE.id] = this._bardStages;
    this._tileRegistryById[T.ARCHERY_BUTT.id] = this._archeryButts;
  },

  getRegistryForTile(tpOrTile) {
    if (!tpOrTile || !this._tileRegistryById) return null;
    const id = typeof tpOrTile.id === 'number'
      ? tpOrTile.id
      : (tpOrTile.type && typeof tpOrTile.type.id === 'number' ? tpOrTile.type.id : -1);
    return (id >= 0 && id < this._tileRegistryById.length) ? (this._tileRegistryById[id] || null) : null;
  },

  _syncTileRegistry(x, y, cellIdx, prevType, nextType) {
    if (prevType === nextType) return;
    const oldArr = prevType ? this.getRegistryForTile(prevType) : null;
    const nextArr = nextType ? this.getRegistryForTile(nextType) : null;
    if (oldArr === nextArr) return;

    let recycled = null;
    if (oldArr) {
      let slot = this._regSlotGrid[cellIdx];
      if (slot < 0 || slot >= oldArr.length || oldArr[slot].x !== x || oldArr[slot].y !== y) {
        slot = -1;
        for (let i = oldArr.length - 1; i >= 0; i--) {
          if (oldArr[i].x === x && oldArr[i].y === y) {
            slot = i;
            break;
          }
        }
      }
      if (slot >= 0) {
        recycled = oldArr[slot];
        const last = oldArr.pop();
        if (slot < oldArr.length) {
          oldArr[slot] = last;
          this._regSlotGrid[last.y * this.w + last.x] = slot;
        }
      }
      this._regSlotGrid[cellIdx] = -1;
    }

    if (nextArr) {
      const existingSlot = this._regSlotGrid[cellIdx];
      if (existingSlot >= 0 && existingSlot < nextArr.length &&
          nextArr[existingSlot].x === x && nextArr[existingSlot].y === y) {
        return;
      }
      const entry = recycled || { x, y };
      entry.x = x;
      entry.y = y;
      nextArr.push(entry);
      this._regSlotGrid[cellIdx] = nextArr.length - 1;
    }
  },

  rebuildTileRegistries() {
    this.initTileRegistries();
    if (!this.grid || this.grid.length !== this.h) return;
    for (let y = 0; y < this.h; y++) {
      const row = this.grid[y];
      const rOff = y * this.w;
      for (let x = 0; x < this.w; x++) {
        const t = row[x];
        if (t && t.type) this._syncTileRegistry(x, y, rOff + x, null, t.type);
      }
    }
  },

  isWallTile(tpOrTile) {
    return Sim.isWallTile(tpOrTile);
  },

  isSolidWallTile(tpOrTile) {
    return Sim.isSolidWallTile(tpOrTile);
  },

  isHouseDoorTile(tpOrTile) {
    return Sim.isHouseDoorTile(tpOrTile);
  },

  isAnyDoorTile(tpOrTile) {
    return Sim.isAnyDoorTile(tpOrTile);
  },

  isHardObstacleTile(tpOrTile) {
    return Sim.isHardObstacleTile(tpOrTile);
  },

  isSpecialistPropTile(tpOrTile) {
    return Sim.isSpecialistPropTile(tpOrTile);
  },

  isStorageTile(tpOrTile) {
    return Sim.isStorageTile(tpOrTile);
  },

  isEnclosureBarrier(tileDef) {
    return (Sim.getTileFlags(tileDef) & 9) !== 0; // WALL (1) | ANY_DOOR (8)
  },

  isHardNaturalObstacle(tileDef) {
    return Sim.isHardObstacleTile(tileDef);
  },

  isNaturalResourceNode(tileDef) {
    return Sim.isResourceNodeTile(tileDef);
  },

  canNpcPhysicallyClearNode(npc, tileDef) {
    const T = Sim.CONFIG.TILES;
    if (!tileDef) return true;
    if (tileDef === T.CLIFF || tileDef.isCliff) return false;
    if (tileDef === T.BERRY_BUSH || tileDef === T.TREE || tileDef === T.STONE_NODE) return true;
    const toolKey = (npc && npc.tool) || 'none';
    const toolDef = (Sim.CONFIG.TOOLS && Sim.CONFIG.TOOLS[toolKey]) || Sim.CONFIG.TOOLS.none;
    if (tileDef === T.IRON_ORE) return (toolDef.rank || 0) >= 2;
    if (tileDef === T.IRONWOOD_TREE || tileDef === T.GRANITE_NODE) return Boolean(toolDef.canHarvestTier2);
    return true;
  },

  isAdjacentToAnyDoor(x, y) {
    if (x > 0 && this.isAnyDoorTile(this.grid[y][x - 1].type)) return true;
    if (x + 1 < this.w && this.isAnyDoorTile(this.grid[y][x + 1].type)) return true;
    if (y > 0 && this.isAnyDoorTile(this.grid[y - 1][x].type)) return true;
    if (y + 1 < this.h && this.isAnyDoorTile(this.grid[y + 1][x].type)) return true;
    return false;
  },

  recalculateLandConnectivity() {
    if (!this.grid || this.grid.length !== this.h) return;
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const total = W * H;
    if (!this.landCompGrid || this.landCompGrid.length !== total) {
      this.landCompGrid = new Uint8Array(total);
    }
    const comp = this.landCompGrid;
    comp.fill(0);
    const qx = this._roomQx || new Int16Array(total);
    const qy = this._roomQy || new Int16Array(total);

    let bridgeCount = 0;
    let waterTiles = 0;
    let bestComp = 1;
    let bestSize = 0;
    let nextComp = 0;

    for (let sy = 0; sy < H; sy++) {
      const rowOff = sy * W;
      const row = this.grid[sy];
      for (let sx = 0; sx < W; sx++) {
        const tp = row[sx].type;
        if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) bridgeCount++;
        if (tp === T.WATER || tp === T.FISH_TRAP || tp === T.FISHING_DOCK) waterTiles++;
        const sIdx = rowOff + sx;
        if (tp === T.WATER || tp === T.FISH_TRAP || tp === T.CLIFF || comp[sIdx] !== 0) continue;
        if (nextComp < 255) nextComp++;
        const cid = nextComp;
        let head = 0;
        let tail = 0;
        comp[sIdx] = cid;
        qx[tail] = sx;
        qy[tail] = sy;
        tail++;
        while (head < tail) {
          const cx = qx[head];
          const cy = qy[head];
          head++;
          if (cx > 0) {
            const ni = cy * W + cx - 1;
            const ntp = this.grid[cy][cx - 1].type;
            if (comp[ni] === 0 && ntp !== T.WATER && ntp !== T.FISH_TRAP && ntp !== T.CLIFF) {
              comp[ni] = cid; qx[tail] = cx - 1; qy[tail] = cy; tail++;
            }
          }
          if (cx + 1 < W) {
            const ni = cy * W + cx + 1;
            const ntp = this.grid[cy][cx + 1].type;
            if (comp[ni] === 0 && ntp !== T.WATER && ntp !== T.FISH_TRAP && ntp !== T.CLIFF) {
              comp[ni] = cid; qx[tail] = cx + 1; qy[tail] = cy; tail++;
            }
          }
          if (cy > 0) {
            const ni = (cy - 1) * W + cx;
            const ntp = this.grid[cy - 1][cx].type;
            if (comp[ni] === 0 && ntp !== T.WATER && ntp !== T.FISH_TRAP && ntp !== T.CLIFF) {
              comp[ni] = cid; qx[tail] = cx; qy[tail] = cy - 1; tail++;
            }
          }
          if (cy + 1 < H) {
            const ni = (cy + 1) * W + cx;
            const ntp = this.grid[cy + 1][cx].type;
            if (comp[ni] === 0 && ntp !== T.WATER && ntp !== T.FISH_TRAP && ntp !== T.CLIFF) {
              comp[ni] = cid; qx[tail] = cx; qy[tail] = cy + 1; tail++;
            }
          }
        }
        if (tail > bestSize) {
          bestSize = tail;
          bestComp = cid;
        }
      }
    }
    this._primaryLandComp = bestSize > 0 ? bestComp : 1;
    this._waterTileCount = waterTiles;
    this._hasBridgeCached = bridgeCount > 0;
    this._hasBridgeCacheTick = this.tickCount;
    this._landCompDirty = false;
  },

  isNearBridgeSpan(x, y, rad = 2) {
    if (!this.grid) return false;
    const T = Sim.CONFIG.TILES;
    const minY = Math.max(0, y - rad);
    const maxY = Math.min(this.h - 1, y + rad);
    const minX = Math.max(0, x - rad);
    const maxX = Math.min(this.w - 1, x + rad);
    for (let sy = minY; sy <= maxY; sy++) {
      const row = this.grid[sy];
      for (let sx = minX; sx <= maxX; sx++) {
        const tp = row[sx].type;
        if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) return true;
      }
    }
    return false;
  },

  hasAnyRiverBridge() {
    if (this._landCompDirty || !this.landCompGrid) {
      this.recalculateLandConnectivity();
      return Boolean(this._hasBridgeCached);
    }
    if (this._hasBridgeCacheTick !== undefined && (this.tickCount - this._hasBridgeCacheTick) < 15) {
      return Boolean(this._hasBridgeCached);
    }
    const T = Sim.CONFIG.TILES;
    let found = false;
    if (this.grid && this.grid.length === this.h) {
      for (let y = 0; y < this.h && !found; y++) {
        const row = this.grid[y];
        for (let x = 0; x < this.w; x++) {
          const tp = row[x].type;
          if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) {
            found = true;
            break;
          }
        }
      }
    }
    this._hasBridgeCacheTick = this.tickCount;
    this._hasBridgeCached = found;
    return found;
  },

  isNearWater(x, y, radius = 5) {
    if (!this.inBounds(x, y) || !this.grid) return false;
    const T = Sim.CONFIG.TILES;
    const r = radius | 0;
    const minY = Math.max(0, y - r);
    const maxY = Math.min(this.h - 1, y + r);
    const minX = Math.max(0, x - r);
    const maxX = Math.min(this.w - 1, x + r);
    const step = r >= 6 ? 2 : 1;
    for (let sy = minY; sy <= maxY; sy += step) {
      const row = this.grid[sy];
      for (let sx = minX; sx <= maxX; sx += step) {
        if (row[sx].type === T.WATER) return true;
      }
    }
    return false;
  },

  isSafeWalkableBorderTile(x, y) {
    if (!this.inBounds(x, y)) return false;
    if (x > 1 && x < this.w - 2 && y > 1 && y < this.h - 2) return false;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[y][x];
    if (!tile || !tile.type || !tile.type.walkable || tile.type === T.WATER ||
        tile.onFire || tile.isIndoors || this.isAnyDoorTile(tile.type) ||
        this.isHardNaturalObstacle(tile.type)) {
      return false;
    }
    if (this._landCompDirty) this.recalculateLandConnectivity();
    if (this.landCompGrid && this._primaryLandComp > 0 &&
        this.landCompGrid[y * this.w + x] !== this._primaryLandComp) {
      return false;
    }
    // Require at least 1 walkable non-trapped orthogonal neighbor
    for (let d = 0; d < 4; d++) {
      const nx = x + (d === 0 ? 1 : (d === 1 ? -1 : 0));
      const ny = y + (d === 2 ? 1 : (d === 3 ? -1 : 0));
      if (!this.inBounds(nx, ny)) continue;
      const nt = this.grid[ny][nx];
      if (nt && nt.type && nt.type.walkable && nt.type !== T.WATER &&
          !nt.onFire && !nt.isIndoors && !this.isAnyDoorTile(nt.type) &&
          !this.isHardNaturalObstacle(nt.type)) {
        return true;
      }
    }
    return false;
  },

  depositHarvestedNodeYieldToNearbyStorage(x, y, key, qty, preferredRoomId = 0) {
    if (!key || qty <= 0) return 0;
    const T = Sim.CONFIG.TILES;
    let rem = qty;
    // Pass 0: storage inside preferredRoomId; Pass 1: any storage within 14 tiles
    for (let pass = 0; pass < 2 && rem > 0; pass++) {
      const rad = pass === 0 ? 8 : 14;
      const minY = Math.max(1, y - rad);
      const maxY = Math.min(this.h - 2, y + rad);
      const minX = Math.max(1, x - rad);
      const maxX = Math.min(this.w - 2, x + rad);
      for (let sy = minY; sy <= maxY && rem > 0; sy++) {
        for (let sx = minX; sx <= maxX && rem > 0; sx++) {
          const stTile = this.grid[sy][sx];
          if (!stTile || stTile.onFire) continue;
          if (pass === 0 && (preferredRoomId <= 0 || stTile.roomId !== preferredRoomId)) continue;
          if (pass === 1 && preferredRoomId > 0 && stTile.roomId === preferredRoomId) continue;
          if (stTile.storage && stTile.type.isStorage) {
            if (stTile.type === T.DRYING_RACK && key !== 'berries') continue;
            const free = Math.max(0, (stTile.type.cap || 30) - this.getStorageUsed(stTile.storage));
            if (free > 0) {
              const put = Math.min(rem, free);
              stTile.storage[key] = (stTile.storage[key] || 0) + put;
              rem -= put;
            }
          } else if (pass === 1 && stTile.type === T.BLOOMERY && stTile.forgeStock && (key === 'ore' || key === 'wood')) {
            const cap = key === 'ore' ? 6 : 8;
            const free = Math.max(0, cap - (stTile.forgeStock[key] || 0));
            if (free > 0) {
              const put = Math.min(rem, free);
              stTile.forgeStock[key] = (stTile.forgeStock[key] || 0) + put;
              rem -= put;
            }
          }
        }
      }
    }
    return qty - rem;
  },

  harvestAndClearObstructingResourceNode(x, y, replaceTileDef, preferredRoomId = 0) {
    if (!this.inBounds(x, y)) return false;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[y][x];
    if (!tile || !this.isNaturalResourceNode(tile.type)) return false;
    const tp = tile.type;
    let key = '';
    let qty = 0;
    if (tp === T.TREE) { key = 'wood'; qty = 2; }
    else if (tp === T.IRONWOOD_TREE) { key = 'hardwood'; qty = 2; }
    else if (tp === T.STONE_NODE) { key = 'stone'; qty = 2; }
    else if (tp === T.IRON_ORE) { key = 'ore'; qty = 3; }
    else if (tp === T.GRANITE_NODE) { key = 'ashlar'; qty = 2; }
    else if (tp === T.BERRY_BUSH) { key = 'berries'; qty = Math.max(1, tile.berries || 1); }
    if (qty > 0) {
      this.depositHarvestedNodeYieldToNearbyStorage(x, y, key, qty, preferredRoomId);
    }
    this.setTile(x, y, replaceTileDef || T.DIRT);
    return true;
  },

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  },

  // v1.2.1: Zero-allocation integer Bresenham Line-of-Sight check (WOOD_WALL & STONE_WALL block sight; IRON_BAR_WALL & doors allow sight)
  hasLineOfSight(x0, y0, x1, y1) {
    if (!this.inBounds(x0, y0) || !this.inBounds(x1, y1)) return false;
    const T = Sim.CONFIG.TILES;
    let cx = x0 | 0;
    let cy = y0 | 0;
    const tx = x1 | 0;
    const ty = y1 | 0;
    const dx = Math.abs(tx - cx);
    const dy = Math.abs(ty - cy);
    if (dx <= 1 && dy <= 1) return true;
    const sx = cx < tx ? 1 : -1;
    const sy = cy < ty ? 1 : -1;
    let err = dx - dy;

    for (let step = 0; step < 96; step++) {
      const e2 = err * 2;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
      if (cx === tx && cy === ty) return true;
      if (!this.inBounds(cx, cy)) return false;
      const tp = this.grid[cy][cx].type;
      if (tp === T.CLIFF || this.isSolidWallTile(tp)) {
        return false;
      }
    }
    return true;
  },

  isSameRiverBank(x1, y1, x2, y2) {
    if (!this.inBounds(x1, y1) || !this.inBounds(x2, y2)) return true;
    if (this._landCompDirty || !this.landCompGrid) {
      this.recalculateLandConnectivity();
    }
    const c1 = this.landCompGrid[y1 * this.w + x1];
    const c2 = this.landCompGrid[y2 * this.w + x2];
    if (c1 === 0 || c2 === 0) return true;
    return c1 === c2;
  },

  // Cobble Roads are always Public Right-of-Way; worn Dirt Paths count only outside Chebyshev 1 of a private door, larder, or drying rack.
  isPublicRightOfWay(x, y) {
    if (!this.inBounds(x, y)) return false;
    const T = Sim.CONFIG.TILES;
    const idx = y * this.w + x;
    const tile = this.grid[y][x];
    const rKind = this.roadGrid ? this.roadGrid[idx] : 0;
    if (tile.type === T.COBBLE_ROAD || rKind === 2) return true;
    if (rKind !== 1 && !tile.isRoadDirt) return false;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= this.w) continue;
        const nt = this.grid[ny][nx];
        if (this.isAnyDoorTile(nt.type) || nt.type === T.DRYING_RACK) return false;
        if (nt.type.isStorage && (nt.isIndoors || (this.lotEstateGrid && this.lotEstateGrid[ny * this.w + nx] > 0))) return false;
      }
    }
    return true;
  },

  paveCobbleRoadAt(x, y, builderNpc = null) {
    if (!this.inBounds(x, y)) return false;
    const T = Sim.CONFIG.TILES;
    const idx = y * this.w + x;
    const tile = this.grid[y][x];
    if (tile.isIndoors || tile.onFire || tile.type === T.CLIFF) return false;
    if (this.roomGrid && this.roomGrid[idx] > 0) return false;
    if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) return false;
    if (this.isWallTile(tile.type) || this.isAnyDoorTile(tile.type) ||
        tile.type.isFloor || tile.type.isStorage || tile.type === T.HEARTH) {
      return false;
    }
    if (this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(x, y, '', 0, 0, 0, 0, 0, true)) return false;
    if (this.overlapsAnyPlannedProject && this.overlapsAnyPlannedProject(x, y, 1, 1, 0)) return false;
    if (this.hasProtectedCorpseOrCrimeScene(x, y)) return false;
    if (tile.type === T.MEMORIAL || this.isTileInCemeteryZone(x, y, true)) return false;
    if (tile.type !== T.DIRT && tile.type !== T.GRASS && tile.type !== T.ASH) return false;
    this.setTile(x, y, T.COBBLE_ROAD, null, builderNpc);
    if (this.roadGrid) this.roadGrid[idx] = 2;
    if (this.trafficGrid && this.trafficGrid[idx] < 260) this.trafficGrid[idx] = 260;
    if (this.snowGrid && this.snowGrid[idx] > 0.14) this.snowGrid[idx] = 0.14;
    return true;
  },

  hasNearbyRoadTile(x, y, radius = 2) {
    if (!this.roadGrid) return false;
    const minY = Math.max(0, y - radius);
    const maxY = Math.min(this.h - 1, y + radius);
    const minX = Math.max(0, x - radius);
    const maxX = Math.min(this.w - 1, x + radius);
    for (let sy = minY; sy <= maxY; sy++) {
      const rOff = sy * this.w;
      for (let sx = minX; sx <= maxX; sx++) {
        if (this.roadGrid[rOff + sx] > 0) return true;
      }
    }
    return false;
  },

  areConnectedByTradeRoad(x1, y1, x2, y2) {
    if (!this.roadGrid || !this.inBounds(x1, y1) || !this.inBounds(x2, y2)) return false;
    if (!this.hasNearbyRoadTile(x1, y1, 2) || !this.hasNearbyRoadTile(x2, y2, 2)) return false;
    const steps = Math.max(2, Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)));
    let roadHits = 0;
    const samples = Math.min(10, steps);
    for (let s = 1; s < samples; s++) {
      const t = s / samples;
      const sx = Math.round(x1 + (x2 - x1) * t);
      const sy = Math.round(y1 + (y2 - y1) * t);
      if (this.hasNearbyRoadTile(sx, sy, 2)) roadHits++;
    }
    return roadHits >= Math.max(1, Math.floor((samples - 1) * 0.5));
  },

  stepDailyRoadDecay() {
    if (!this.trafficGrid || !this.roadGrid) return;
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const canRegrow = this.season !== 'Winter' && this.weather !== 'Drought';
    let dirtCount = 0;
    let cobbleCount = 0;

    for (let y = 0; y < this.h; y++) {
      const rOff = y * W;
      const row = this.grid[y];
      for (let x = 0; x < W; x++) {
        const idx = rOff + x;
        const tile = row[x];
        const rKind = this.roadGrid[idx];
        let tr = this.trafficGrid[idx];

        if (tile.type === T.COBBLE_ROAD) {
          if (rKind !== 2) this.roadGrid[idx] = 2;
          cobbleCount++;
          if (tr > 220) this.trafficGrid[idx] = tr - 18;
          continue;
        }

        if (tr > 0) {
          const decay = rKind === 1 ? 42 : 55;
          tr = tr > decay ? (tr - decay) : 0;
          this.trafficGrid[idx] = tr;
          tile.traffic = Math.min(1.0, tr / 220);
        }

        if (rKind === 1) {
          if (tile.type !== T.DIRT || tile.isIndoors) {
            this.roadGrid[idx] = 0;
          } else if (tr < 75 && canRegrow && tile.temp < 35) {
            this.roadGrid[idx] = 0;
            this.trafficGrid[idx] = 0;
            this.setTile(x, y, T.GRASS);
          } else {
            dirtCount++;
          }
        }
      }
    }
    this.stats.dirtPaths = dirtCount;
    this.stats.cobbleRoads = cobbleCount;
  },

  isBridgeTile(x, y) {
    if (!this.inBounds(x, y)) return false;
    const tp = this.grid[y][x].type;
    const T = Sim.CONFIG.TILES;
    return tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE;
  },

  // Strictly forbid blocking the 1-tile OR 2-tile axial landing approach at either end of a bridge!
  isBridgeApproachTile(x, y) {
    if (!this.inBounds(x, y)) return false;
    if (this.isBridgeTile(x, y)) return true;
    // 1. Direct orthogonal adjacency to any bridge span (covers 1-tile landing approach)
    if (this.isBridgeTile(x + 1, y) || this.isBridgeTile(x - 1, y) ||
        this.isBridgeTile(x, y + 1) || this.isBridgeTile(x, y - 1)) {
      return true;
    }
    // 2. 2-tile straight axial extension off a bridge landing
    if (this.isBridgeTile(x + 2, y) && !this.isBridgeTile(x + 1, y) && this.grid[y][x + 1].type.walkable) return true;
    if (this.isBridgeTile(x - 2, y) && !this.isBridgeTile(x - 1, y) && this.grid[y][x - 1].type.walkable) return true;
    if (this.isBridgeTile(x, y + 2) && !this.isBridgeTile(x, y + 1) && this.grid[y + 1][x].type.walkable) return true;
    if (this.isBridgeTile(x, y - 2) && !this.isBridgeTile(x, y - 1) && this.grid[y - 1][x].type.walkable) return true;
    return false;
  },

  recordFootstep(x, y, stepWeight = 1, trafficMult = 1.0) {
    if (!this.inBounds(x, y)) return;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[y][x];
    if (tile.isIndoors || tile.type === T.CLIFF) return;
    if (tile.type === T.MEMORIAL || this.isTileInCemeteryZone(x, y, false)) return;
    const idx = y * this.w + x;
    if (this.roomGrid && this.roomGrid[idx] > 0) return;
    if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) return;

    if (tile.type === T.COBBLE_ROAD) {
      if (this.trafficGrid) {
        this.trafficGrid[idx] = Math.min(600, this.trafficGrid[idx] + Math.max(4, Math.round(8 * stepWeight * trafficMult)));
      }
      return;
    }

    if (tile.type === T.GRASS || tile.type === T.DIRT) {
      const addTr = Math.max(3, Math.round(6 * stepWeight * trafficMult));
      const nextTr = this.trafficGrid ? Math.min(600, this.trafficGrid[idx] + addTr) : 0;
      if (this.trafficGrid) this.trafficGrid[idx] = nextTr;
      tile.traffic = Math.min(1.0, nextTr / 200);

      if (nextTr >= 180) {
        if (tile.type === T.GRASS) {
          this.setTile(x, y, T.DIRT);
          this.grid[y][x].traffic = Math.min(1.0, nextTr / 200);
          this.grid[y][x].isRoadDirt = true;
        } else {
          tile.isRoadDirt = true;
        }
        if (this.roadGrid && this.roadGrid[idx] === 0) {
          this.roadGrid[idx] = 1;
          this.stats.dirtPaths = (this.stats.dirtPaths || 0) + 1;
          this.terrainDirty = true;
        }
      }
    }
  },

  ejectNpcToClearExterior(npc, preferEdge = false) {
    if (!npc || !this.inBounds(npc.x, npc.y)) return false;
    const T = Sim.CONFIG.TILES;
    const anchors = [[npc.x, npc.y]];
    const cur = this.grid[npc.y][npc.x];
    if (this.gaol && cur && (cur.roomId === this.gaol.roomId || cur.type === T.CELL_DOOR)) {
      if (this.inBounds(this.gaol.doorX, this.gaol.doorY)) anchors.unshift([this.gaol.doorX, this.gaol.doorY]);
    } else if (cur && cur.roomId > 0) {
      const rm = this.getRoomById(cur.roomId);
      if (rm) {
        const dx = rm.exitDoorX !== undefined ? rm.exitDoorX : rm.doorX;
        const dy = rm.exitDoorY !== undefined ? rm.exitDoorY : rm.doorY;
        if (this.inBounds(dx, dy)) anchors.unshift([dx, dy]);
      }
    }

    let bestX = -1;
    let bestY = -1;
    let bestScore = -99999;
    const dirs4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    for (let a = 0; a < anchors.length; a++) {
      const ax = anchors[a][0];
      const ay = anchors[a][1];
      for (let rad = 1; rad <= 7; rad++) {
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dx = -rad; dx <= rad; dx++) {
            const nx = ax + dx;
            const ny = ay + dy;
            if (!this.inBounds(nx, ny)) continue;
            const nt = this.grid[ny][nx];
            if (!nt || nt.isIndoors || nt.type.isDoor || !nt.type.walkable ||
                nt.type === T.CAMPFIRE || nt.type === T.HEARTH || nt.onFire || nt.temp >= 120) {
              continue;
            }
            // Ensure candidate tile has >= 1 unobstructed exterior orthogonal neighbor (never a 1-tile pocket!)
            let openOut = 0;
            for (let k = 0; k < 4; k++) {
              const ox = nx + dirs4[k][0];
              const oy = ny + dirs4[k][1];
              if (!this.inBounds(ox, oy)) continue;
              const ot = this.grid[oy][ox];
              if (ot && !ot.isIndoors && !ot.type.isDoor && ot.type.walkable && !ot.onFire && ot.temp < 120) {
                openOut++;
              }
            }
            if (openOut === 0) continue;
            const dist = Math.abs(nx - npc.x) + Math.abs(ny - npc.y);
            const edgeDist = Math.min(nx, this.w - 1 - nx, ny, this.h - 1 - ny);
            const score = -dist * 2 + openOut * 1.5 + (preferEdge ? -edgeDist * 0.45 : 0);
            if (score > bestScore) {
              bestScore = score;
              bestX = nx;
              bestY = ny;
            }
          }
        }
        if (bestX >= 0) break;
      }
      if (bestX >= 0) break;
    }

    if (bestX < 0) return false;
    npc.x = bestX;
    npc.y = bestY;
    npc.rx = bestX;
    npc.ry = bestY;
    npc.exitTarget = null;
    npc.journeyLock = null;
    npc._indoorDwellUntil = 0;
    npc._targetX = -1;
    npc._targetY = -1;
    return true;
  },

  isSpecialistPropOwnerActive(tileDef, ownerId) {
    if (!ownerId || ownerId <= 0 || !this._npcsRef) return false;
    const ownerObj = this._npcsRef[ownerId - 1];
    if (!ownerObj || !ownerObj.alive || ownerObj.isOffMap || ownerObj.isExiled || ownerObj.isImprisoned) return false;
    const T = Sim.CONFIG.TILES;
    if (tileDef === T.MORGUE_SLAB) return ownerObj.calling === 'Gravetender';
    if (tileDef === T.CASE_LEDGER) return ownerObj.geniusRole === 'Sleuth';
    if (tileDef === T.SEED_LEDGER) return ownerObj.geniusRole === 'Cultivator';
    if (tileDef === T.FORGE_LEDGER || tileDef === T.BLOOMERY || tileDef === T.ANVIL || tileDef === T.ARMORY_RACK) {
      return ownerObj.geniusRole === 'Blacksmith';
    }
    if (tileDef === T.ALEMBIC || tileDef === T.APOTHECARY_SHELF || tileDef === T.ALCHEMY_LEDGER) {
      return ownerObj.geniusRole === 'Alchemist';
    }
    return true;
  },

  getSpecialistPropOwnerId(tile) {
    if (!tile || !tile.type) return 0;
    const T = Sim.CONFIG.TILES;
    if (tile.type === T.MORGUE_SLAB) return tile.morgueOwnerId || 0;
    if (tile.type === T.CASE_LEDGER || tile.type === T.SEED_LEDGER || tile.type === T.FORGE_LEDGER || tile.type === T.ALCHEMY_LEDGER) {
      return tile.ledgerAuthorId || tile.alchemyOwnerId || tile.builderId || 0;
    }
    if (tile.type === T.APOTHECARY_SHELF) return (tile.apothecary && tile.apothecary.ownerId) || tile.alchemyOwnerId || tile.builderId || 0;
    if (tile.type === T.ALEMBIC) return tile.alchemyOwnerId || tile.builderId || 0;
    if (tile.type === T.ARMORY_RACK) return (tile.armory && tile.armory.ownerId) || tile.forgeOwnerId || tile.builderId || 0;
    if (tile.type === T.BLOOMERY || tile.type === T.ANVIL) return tile.forgeOwnerId || tile.builderId || 0;
    return tile.builderId || 0;
  },

  isTileTypeForSpecialist(npc, tileType) {
    if (!npc || !tileType) return false;
    const T = Sim.CONFIG.TILES;
    if (tileType === T.MORGUE_SLAB) return npc.calling === 'Gravetender';
    if (tileType === T.CASE_LEDGER) return npc.geniusRole === 'Sleuth';
    if (tileType === T.SEED_LEDGER) return npc.geniusRole === 'Cultivator';
    if (tileType === T.FORGE_LEDGER || tileType === T.BLOOMERY || tileType === T.ANVIL || tileType === T.ARMORY_RACK) {
      return npc.geniusRole === 'Blacksmith';
    }
    if (tileType === T.ALEMBIC || tileType === T.APOTHECARY_SHELF || tileType === T.ALCHEMY_LEDGER) {
      return npc.geniusRole === 'Alchemist';
    }
    return true;
  },

  isWorkstationRoomBloodiedForNpc(npc, tile) {
    if (!npc || !tile || !tile.isIndoors || !tile.roomId || tile.roomId <= 0) return false;
    const T = Sim.CONFIG.TILES;
    if (tile.type === T.MORGUE_SLAB || npc.calling === 'Gravetender') return false;
    if (npc.hasTrait && (npc.hasTrait('bloodthirsty') || npc.hasTrait('cold_blooded'))) return false;
    return Boolean(this.roomHasBloodiedCorpse && this.roomHasBloodiedCorpse(tile.roomId));
  },

  // v2.5.3: Clear stale Alchemist station ownership/estate refs on unenclosed ruin tiles so rebuilt homes recover cleanly
  clearUnenclosedAlchemistStationRefs() {
    const T = Sim.CONFIG.TILES;
    const regs = [this._alembics, this._apothecaryShelves, this._alchemyLedgers];
    for (let ri = 0; ri < regs.length; ri++) {
      const reg = regs[ri];
      if (!reg || reg.length === 0) continue;
      for (let i = 0; i < reg.length; i++) {
        const ref = reg[i];
        if (!ref || !this.inBounds(ref.x, ref.y)) continue;
        const t = this.grid[ref.y][ref.x];
        if (!t || (t.type !== T.ALEMBIC && t.type !== T.APOTHECARY_SHELF && t.type !== T.ALCHEMY_LEDGER)) continue;
        const cellIdx = ref.y * this.w + ref.x;
        const enclosed = Boolean(t.isIndoors && t.roomId > 0 && (!this.roomGrid || this.roomGrid[cellIdx] > 0));
        if (!enclosed) {
          t.alchemyOwnerId = 0;
          t.alchemyOwnerName = '';
          t.alchemyEstateId = 0;
          if (t.apothecary) {
            t.apothecary.ownerId = 0;
            t.apothecary.estateId = 0;
          }
          if (t.ledgerAuthorId) {
            t.ledgerAuthorId = 0;
            t.ledgerAuthorName = '';
            t.ledgerEstateId = 0;
          }
          if (!t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
        }
      }
    }
  },

  findAccessibleSpecialistProp(npc, tileType, npcs = null) {
    if (!tileType) return null;
    if (npc && !this.isTileTypeForSpecialist(npc, tileType)) return null;
    const reg = this.getRegistryForTile(tileType);
    if (!reg || reg.length === 0) return null;
    const T = Sim.CONFIG.TILES;
    const npcId = npc ? (npc.id || 0) : 0;
    const myEstId = (npc && npc.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(npc.homeRoomId) : 0;
    const roster = npcs || this._npcsRef;
    let bestOwn = null;
    let bestHome = null;
    let bestUnowned = null;
    for (let i = 0; i < reg.length; i++) {
      const ref = reg[i];
      if (!ref || !this.inBounds(ref.x, ref.y)) continue;
      const t = this.grid[ref.y][ref.x];
      if (!t || t.type !== tileType || t.onFire) continue;
      const cellIdx = ref.y * this.w + ref.x;
      const isOutdoorForge = tileType === T.BLOOMERY || tileType === T.ANVIL || tileType === T.ARMORY_RACK;
      const enclosed = isOutdoorForge || Boolean(t.isIndoors && t.roomId > 0 && (!this.roomGrid || this.roomGrid[cellIdx] > 0));
      const isAlchProp = tileType === T.ALEMBIC || tileType === T.APOTHECARY_SHELF || tileType === T.ALCHEMY_LEDGER;
      if (!enclosed) {
        if (isAlchProp) {
          t.alchemyOwnerId = 0;
          t.alchemyOwnerName = '';
          t.alchemyEstateId = 0;
          if (t.apothecary) {
            t.apothecary.ownerId = 0;
            t.apothecary.estateId = 0;
          }
          if (t.ledgerAuthorId) {
            t.ledgerAuthorId = 0;
            t.ledgerAuthorName = '';
            t.ledgerEstateId = 0;
          }
          if (!t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
        }
        continue;
      }
      if (this.isWorkstationRoomBloodiedForNpc(npc, t)) continue;
      const propEstId = (t.isIndoors && t.roomId > 0 && this.getEstateIdForRoom)
        ? this.getEstateIdForRoom(t.roomId)
        : (t.forgeEstateId || t.ledgerEstateId || t.morgueEstateId || t.alchemyEstateId || 0);
      const ownerId = this.getSpecialistPropOwnerId(t);
      const ownerObj = (ownerId > 0 && roster) ? roster[ownerId - 1] : null;
      // v2.5.1: Clear stale Alchemist station ownership left behind in a previous estate after moving homes
      if (isAlchProp && myEstId > 0 && npcId > 0 && ownerId === npcId && propEstId !== myEstId) {
        t.alchemyOwnerId = 0;
        t.alchemyEstateId = 0;
        if (t.apothecary && t.apothecary.ownerId === npcId) {
          t.apothecary.ownerId = 0;
          t.apothecary.estateId = propEstId;
        }
        if (t.ledgerAuthorId === npcId) {
          t.ledgerAuthorId = 0;
          t.ledgerEstateId = propEstId;
        }
        continue;
      }
      const ownerActive = ownerId > 0 && ownerObj
        ? Boolean(ownerObj.alive && !ownerObj.isOffMap && !ownerObj.isExiled && !ownerObj.isImprisoned &&
            (tileType === T.MORGUE_SLAB ? ownerObj.calling === 'Gravetender'
              : (tileType === T.CASE_LEDGER ? ownerObj.geniusRole === 'Sleuth'
                : (tileType === T.SEED_LEDGER ? ownerObj.geniusRole === 'Cultivator'
                  : (isAlchProp ? ownerObj.geniusRole === 'Alchemist'
                    : (isOutdoorForge || tileType === T.FORGE_LEDGER ? ownerObj.geniusRole === 'Blacksmith' : true))))))
        : false;
      if (myEstId > 0 && propEstId === myEstId) {
        if (!ownerActive && npcId > 0 && (!npc || this.isTileTypeForSpecialist(npc, tileType))) {
          if (tileType === T.MORGUE_SLAB) {
            t.morgueOwnerId = npcId;
            if (npc && npc.name) t.morgueOwnerName = npc.name;
            t.morgueEstateId = myEstId;
          } else if (isAlchProp) {
            t.alchemyOwnerId = npcId;
            if (npc && npc.name) t.alchemyOwnerName = npc.name;
            t.alchemyEstateId = myEstId;
            if (tileType === T.ALCHEMY_LEDGER) {
              t.ledgerAuthorId = npcId;
              if (npc && npc.name) t.ledgerAuthorName = npc.name;
              t.ledgerEstateId = myEstId;
            }
            if (t.apothecary) {
              t.apothecary.ownerId = npcId;
              t.apothecary.estateId = myEstId;
            }
          } else if (tileType === T.CASE_LEDGER || tileType === T.SEED_LEDGER || tileType === T.FORGE_LEDGER) {
            t.ledgerAuthorId = npcId;
            if (npc && npc.name) t.ledgerAuthorName = npc.name;
            t.ledgerEstateId = myEstId;
          }
        }
        if (!bestHome) bestHome = { x: ref.x, y: ref.y, tile: t };
      } else if (npcId > 0 && ownerId === npcId) {
        if (!bestOwn) bestOwn = { x: ref.x, y: ref.y, tile: t };
      } else if (!ownerActive) {
        if (!bestUnowned) bestUnowned = { x: ref.x, y: ref.y, tile: t };
      }
    }
    return bestHome || bestOwn || bestUnowned;
  },

  findAnyIntactMorgueSlab() {
    if (!this._morgueSlabs || this._morgueSlabs.length === 0) return null;
    const T = Sim.CONFIG.TILES;
    let firstIntact = null;
    for (let i = 0; i < this._morgueSlabs.length; i++) {
      const sl = this._morgueSlabs[i];
      if (!this.inBounds(sl.x, sl.y)) continue;
      const t = this.grid[sl.y][sl.x];
      if (!t || t.type !== T.MORGUE_SLAB || t.onFire) continue;
      const cellIdx = sl.y * this.w + sl.x;
      const enclosed = Boolean(t.isIndoors && t.roomId > 0 && (!this.roomGrid || this.roomGrid[cellIdx] > 0));
      if (!enclosed) continue;
      const estId = this.getEstateIdForRoom ? this.getEstateIdForRoom(t.roomId) : 0;
      if (t.morgueBody) return { x: sl.x, y: sl.y, tile: t, estateId: estId };
      if (!firstIntact) firstIntact = { x: sl.x, y: sl.y, tile: t, estateId: estId };
    }
    return firstIntact;
  },

  findMorgueSlabForNpc(npc) {
    if (!this._morgueSlabs || this._morgueSlabs.length === 0) return null;
    const T = Sim.CONFIG.TILES;
    const npcId = npc ? (npc.id || 0) : 0;
    const myEstId = (npc && npc.homeRoomId > 0 && this.getEstateIdForRoom)
      ? this.getEstateIdForRoom(npc.homeRoomId)
      : 0;
    let occupiedOwned = null;
    let homeSlab = null;
    let ownedIntactSlab = null;
    let unownedFallback = null;
    let fallback = null;
    let anyIntactSlab = null;
    for (let i = 0; i < this._morgueSlabs.length; i++) {
      const sl = this._morgueSlabs[i];
      if (!this.inBounds(sl.x, sl.y)) continue;
      const t = this.grid[sl.y][sl.x];
      if (!t || t.type !== T.MORGUE_SLAB || t.onFire) continue;
      const cellIdx = sl.y * this.w + sl.x;
      const enclosed = Boolean(t.isIndoors && t.roomId > 0 && (!this.roomGrid || this.roomGrid[cellIdx] > 0));
      if (!enclosed) {
        if (!t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
        continue; // v1.7.2: roofless outdoor ruin slabs never count as active morgue slabs!
      }
      t.orphanedSinceTick = 0;
      if (!anyIntactSlab) anyIntactSlab = { x: sl.x, y: sl.y, tile: t };
      const slEst = this.getEstateIdForRoom ? this.getEstateIdForRoom(t.roomId) : 0;
      // Never abandon an active body on the Gravetender's own slab if they merge households mid-autopsy!
      if (t.morgueBody && (slEst === myEstId || (npcId > 0 && t.morgueOwnerId === npcId) || myEstId <= 0)) {
        if (!occupiedOwned) occupiedOwned = { x: sl.x, y: sl.y, tile: t };
      }
      if (npcId > 0 && t.morgueOwnerId === npcId && !ownedIntactSlab) {
        const resInfo = (slEst > 0 && this._estateResCache) ? this._estateResCache[slEst] : null;
        const hostileOwner = Boolean(resInfo && !resInfo.isAbandoned && resInfo.feudEstateIds && myEstId > 0 && resInfo.feudEstateIds.indexOf(myEstId) !== -1);
        if (!hostileOwner) ownedIntactSlab = { x: sl.x, y: sl.y, tile: t };
      }
      if (myEstId > 0) {
        if (slEst === myEstId && !homeSlab) {
          homeSlab = { x: sl.x, y: sl.y, tile: t };
        } else if (!unownedFallback && !this.isSpecialistPropOwnerActive(T.MORGUE_SLAB, t.morgueOwnerId)) {
          unownedFallback = { x: sl.x, y: sl.y, tile: t };
        }
        continue;
      }
      if (!fallback) fallback = { x: sl.x, y: sl.y, tile: t };
    }
    const pickedSlab = occupiedOwned || homeSlab || ownedIntactSlab || unownedFallback || fallback || anyIntactSlab;
    if (pickedSlab && npcId > 0 && npc && npc.calling === 'Gravetender' && pickedSlab.tile &&
        (!pickedSlab.tile.morgueOwnerId || !this.isSpecialistPropOwnerActive(T.MORGUE_SLAB, pickedSlab.tile.morgueOwnerId))) {
      pickedSlab.tile.morgueOwnerId = npcId;
      pickedSlab.tile.morgueOwnerName = npc.name || '';
    }
    return pickedSlab;
  },

  findOrphanedSpecialistProp(npc, wantTypes) {
    if (!npc || !wantTypes || wantTypes.length === 0) return null;
    const T = Sim.CONFIG.TILES;
    const myEstId = (npc.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(npc.homeRoomId) : 0;
    let best = null;
    let bestD = 9999;
    const checkTile = (x, y) => {
      if (!this.inBounds(x, y)) return;
      const t = this.grid[y][x];
      if (!t || t.onFire || wantTypes.indexOf(t.type) === -1) return;
      if (t.type === T.MORGUE_SLAB && t.morgueBody) return;
      const cellIdx = y * this.w + x;
      const isOutdoors = !t.isIndoors || !t.roomId || (this.roomGrid && this.roomGrid[cellIdx] === 0);
      const propEstId = (!isOutdoors && this.getEstateIdForRoom) ? this.getEstateIdForRoom(t.roomId) : 0;
      const ownerId = this.getSpecialistPropOwnerId(t);
      const isOwnedByNpc = ownerId > 0 && ownerId === npc.id;
      const ownerActive = this.isSpecialistPropOwnerActive(t.type, ownerId);
      if (isOutdoors && !t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
      const orphanedRuin = isOutdoors && (isOwnedByNpc || !ownerId || (this.tickCount - (t.orphanedSinceTick || 0)) >= 120);
      let hostileEstateMove = false;
      if (!isOutdoors && isOwnedByNpc && myEstId > 0 && propEstId !== myEstId && !npc.onCd(Sim.CD.PROP_RELOCATE, this.tickCount)) {
        const resInfo = (propEstId > 0 && this._estateResCache) ? this._estateResCache[propEstId] : null;
        if (resInfo && !resInfo.isAbandoned) {
          if (resInfo.feudEstateIds && resInfo.feudEstateIds.indexOf(myEstId) !== -1) hostileEstateMove = true;
          else if (resInfo.leadOwnerId > 0 && npc.getTrust && npc.getTrust(resInfo.leadOwnerId) < 0.0) hostileEstateMove = true;
        }
      }
      const unownedOrStale = !ownerActive && (myEstId <= 0 || propEstId !== myEstId) && !npc.onCd(Sim.CD.PROP_RELOCATE, this.tickCount);
      if (!orphanedRuin && !hostileEstateMove && !unownedOrStale) return;
      const d = Math.abs(x - npc.x) + Math.abs(y - npc.y);
      if (d < bestD && d <= 128) {
        bestD = d;
        best = { x, y, tile: t };
      }
    };
    let allRegistered = true;
    for (let wi = 0; wi < wantTypes.length; wi++) {
      const reg = this.getRegistryForTile(wantTypes[wi]);
      if (!reg) {
        allRegistered = false;
        break;
      }
      for (let i = 0; i < reg.length; i++) {
        checkTile(reg[i].x, reg[i].y);
      }
    }
    if (allRegistered) return best;
    for (let y = 0; y < this.h; y++) {
      const r = this.grid[y];
      for (let x = 0; x < this.w; x++) {
        if (wantTypes.indexOf(r[x].type) !== -1) checkTile(x, y);
      }
    }
    return best;
  },

  findNearestPassableCorpseTile(x, y) {
    const T = Sim.CONFIG.TILES;
    const isOk = (tx, ty) => {
      if (!this.inBounds(tx, ty)) return false;
      const t = this.grid[ty][tx];
      if (!t || t.onFire) return false;
      const tp = t.type;
      if (tp === T.WATER || tp === T.CAMPFIRE || tp === T.HEARTH || tp === T.BLOOMERY || tp === T.STONE_NODE || tp === T.IRON_ORE || tp === T.GRANITE_NODE) return false;
      if (this.isEnclosureBarrier(tp) && !tp.isDoor) return false;
      return Boolean(tp.walkable || tp.isDoor);
    };
    if (isOk(x, y)) return { x, y };
    for (let rad = 1; rad <= 3; rad++) {
      let best = null;
      let bestD = 999;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (!isOk(nx, ny)) continue;
          const d = Math.abs(dx) + Math.abs(dy);
          if (d < bestD) { bestD = d; best = { x: nx, y: ny }; }
        }
      }
      if (best) return best;
    }
    return { x: Math.max(0, Math.min(this.w - 1, x)), y: Math.max(0, Math.min(this.h - 1, y)) };
  },

  countAdjacentWalls(x, y) {
    let count = 0;
    if (x + 1 < this.w) { const t = this.grid[y][x + 1].type; if (this.isWallTile(t) || this.isAnyDoorTile(t)) count++; }
    if (x - 1 >= 0)     { const t = this.grid[y][x - 1].type; if (this.isWallTile(t) || this.isAnyDoorTile(t)) count++; }
    if (y + 1 < this.h) { const t = this.grid[y + 1][x].type; if (this.isWallTile(t) || this.isAnyDoorTile(t)) count++; }
    if (y - 1 >= 0)     { const t = this.grid[y - 1][x].type; if (this.isWallTile(t) || this.isAnyDoorTile(t)) count++; }
    return count;
  },

  getCultivatorSaturation(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let livingCultivators = 0;
    const hasCultEst = Object.create(null);
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      if (o.geniusRole === 'Cultivator') {
        livingCultivators++;
        if (o.homeRoomId > 0) {
          const eid = this.getEstateIdForRoom(o.homeRoomId);
          if (eid > 0) hasCultEst[eid] = true;
        }
      }
    }
    let hasUnclaimedLedger = false;
    const T = Sim.CONFIG.TILES;
    for (let ri = 0; ri < this.rooms.length && !hasUnclaimedLedger; ri++) {
      const rm = this.rooms[ri];
      if (!rm || rm.isGaol) continue;
      const eid = this.getEstateIdForRoom(rm.id);
      if (eid > 0 && hasCultEst[eid]) continue;
      for (let y = rm.minY; y <= rm.maxY && !hasUnclaimedLedger; y++) {
        for (let x = rm.minX; x <= rm.maxX; x++) {
          const t = this.grid[y] && this.grid[y][x];
          if (t && t.isIndoors && t.roomId === rm.id && t.type === T.SEED_LEDGER && !t.onFire) {
            hasUnclaimedLedger = true;
            break;
          }
        }
      }
    }
    return { livingCultivators, hasUnclaimedLedger };
  },

  getSleuthSaturation(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let livingSleuths = 0;
    const hasSleuthEst = Object.create(null);
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      if (o.geniusRole === 'Sleuth') {
        livingSleuths++;
        if (o.homeRoomId > 0) {
          const eid = this.getEstateIdForRoom(o.homeRoomId);
          if (eid > 0) hasSleuthEst[eid] = true;
        }
      }
    }
    let hasUnclaimedCaseLedger = false;
    const T = Sim.CONFIG.TILES;
    for (let ri = 0; ri < this.rooms.length && !hasUnclaimedCaseLedger; ri++) {
      const rm = this.rooms[ri];
      if (!rm || rm.isGaol) continue;
      const eid = this.getEstateIdForRoom(rm.id);
      if (eid > 0 && hasSleuthEst[eid]) continue;
      for (let y = rm.minY; y <= rm.maxY && !hasUnclaimedCaseLedger; y++) {
        for (let x = rm.minX; x <= rm.maxX; x++) {
          const t = this.grid[y] && this.grid[y][x];
          if (t && t.isIndoors && t.roomId === rm.id && t.type === T.CASE_LEDGER && !t.onFire) {
            hasUnclaimedCaseLedger = true;
            break;
          }
        }
      }
    }
    return { livingSleuths, hasUnclaimedCaseLedger };
  },

  getBlacksmithSaturation(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let livingBlacksmiths = 0;
    const hasSmithEst = Object.create(null);
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      if (o.geniusRole === 'Blacksmith') {
        livingBlacksmiths++;
        if (o.homeRoomId > 0) {
          const eid = this.getEstateIdForRoom(o.homeRoomId);
          if (eid > 0) hasSmithEst[eid] = true;
        }
      }
    }
    let hasUnclaimedForge = false;
    const T = Sim.CONFIG.TILES;
    for (let ri = 0; ri < this.rooms.length && !hasUnclaimedForge; ri++) {
      const rm = this.rooms[ri];
      if (!rm || rm.isGaol) continue;
      const eid = this.getEstateIdForRoom(rm.id);
      if (eid > 0 && hasSmithEst[eid]) continue;
      if (rm.isSmithy) {
        hasUnclaimedForge = true;
        break;
      }
      for (let y = rm.minY; y <= rm.maxY && !hasUnclaimedForge; y++) {
        for (let x = rm.minX; x <= rm.maxX; x++) {
          const t = this.grid[y] && this.grid[y][x];
          if (t && t.isIndoors && t.roomId === rm.id && !t.onFire &&
              (t.type === T.FORGE_LEDGER || t.type === T.ANVIL || t.type === T.BLOOMERY)) {
            hasUnclaimedForge = true;
            break;
          }
        }
      }
    }
    if (!hasUnclaimedForge && this._bloomeries && this._bloomeries.length > 0 && livingBlacksmiths === 0) {
      hasUnclaimedForge = true;
    }
    return { livingBlacksmiths, hasUnclaimedForge };
  },

  getAlchemistSaturation(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let livingAlchemists = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (o && o.alive && !o.isOffMap && o.geniusRole === 'Alchemist') livingAlchemists++;
    }
    const hasUnclaimedAlchemy = Boolean(
      livingAlchemists === 0 && (
        (this._alembics && this._alembics.length > 0) ||
        (this._apothecaryShelves && this._apothecaryShelves.length > 0) ||
        (this._alchemyLedgers && this._alchemyLedgers.length > 0)
      )
    );
    return { livingAlchemists, hasUnclaimedAlchemy };
  },

  refreshVipThreatCache(npcs = null) {
    if (this._vipCacheTick === this.tickCount) return;
    this._vipCacheTick = this.tickCount;
    const roster = npcs || this._npcsRef || [];
    let count = 0;
    const baseThreat = (this.activeCases && this.activeCases.length > 0 ? 2 : 0) +
      (this.outlands && this.outlands.length > 0 ? 2 : 0) +
      (this.hour >= 18.0 || this.hour < 6.0 ? 1 : 0);
    for (let i = 0; i < roster.length && count < 8; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || !o.geniusRole) continue;
      let threat = baseThreat;
      const estId = (o.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(o.homeRoomId) : 0;
      if (estId > 0 && this.feudPairs) {
        for (const pk in this.feudPairs) {
          if (pk.indexOf(`${estId}:`) === 0 || pk.endsWith(`:${estId}`)) {
            threat += 2;
            break;
          }
        }
      }
      if (o.turfFeuds) {
        for (const fid in o.turfFeuds) {
          if ((this.day - o.turfFeuds[fid]) < 14) { threat += 1; break; }
        }
      }
      for (let j = 0; j < roster.length; j++) {
        const d = roster[j];
        if (!d || d === o || !d.alive || d.isOffMap || d.isImprisoned) continue;
        if ((d.exposedDarkTraits && d.exposedDarkTraits.length > 0) ||
            (d.hasTrait && d.hasTrait('bloodthirsty') && (d.darkUrge || 0) >= 0.72)) {
          if (Math.abs(d.x - o.x) + Math.abs(d.y - o.y) <= 18) {
            threat += 2;
            break;
          }
        }
      }
      this._vipIds[count] = o.id;
      this._vipThreatLevel[count] = Math.min(255, threat);
      count++;
    }
    this._vipCount = count;
  },

  getVipThreatForNpc(npcId, npcs = null) {
    if (!npcId) return 0;
    this.refreshVipThreatCache(npcs);
    for (let i = 0; i < this._vipCount; i++) {
      if (this._vipIds[i] === npcId) return this._vipThreatLevel[i];
    }
    return 0;
  },

  findBestVipToGuard(guardNpc, npcs = null) {
    if (!guardNpc) return null;
    const roster = npcs || this._npcsRef || [];
    this.refreshVipThreatCache(roster);
    const isNight = this.hour >= 17.5 || this.hour < 6.0;
    let bestVip = null;
    let bestScore = 0;
    for (let i = 0; i < this._vipCount; i++) {
      const vid = this._vipIds[i];
      if (vid === guardNpc.id) continue;
      const vip = roster[vid - 1];
      if (!vip || !vip.alive || vip.isOffMap || vip.isExiled || vip.isImprisoned) continue;
      const threat = this._vipThreatLevel[i];
      if (threat <= 0 && !isNight) continue;
      const tr = guardNpc.getTrust ? guardNpc.getTrust(vip.id) : 0;
      const isWatch = guardNpc.calling === 'Watchman' && guardNpc.geniusRole !== 'Sleuth';
      if (!isWatch && !(guardNpc.hasTrait && guardNpc.hasTrait('loyal') && tr >= 0.45)) continue;
      const d = Math.abs(vip.x - guardNpc.x) + Math.abs(vip.y - guardNpc.y);
      if (d > (isWatch ? 42 : 24)) continue;
      const sc = threat * 4 + (isNight ? 4 : 0) + (vip.geniusRole === 'Blacksmith' ? 3 : 0) + tr * 6 - d * 0.25;
      if (sc > bestScore) {
        bestScore = sc;
        bestVip = vip;
      }
    }
    return bestVip;
  }
  });
})();
