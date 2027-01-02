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
    this._masonsYards = [];
    this._townWells = [];
    this._marketStalls = [];
    this._noticeBoards = [];
    this._hnefataflTables = [];
    this._storyFirepits = [];
    this._sparringDummies = [];
    this._quoitsPits = [];
    this._maypoles = [];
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
    if (T.GRANITE_FOUNDRY) this._tileRegistryById[T.GRANITE_FOUNDRY.id] = this._bloomeries;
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
    if (T.SMOKEHOUSE) this._tileRegistryById[T.SMOKEHOUSE.id] = this._storageTiles;
    if (T.STOREHOUSE) this._tileRegistryById[T.STOREHOUSE.id] = this._storageTiles;
    if (T.GRAIN_SILO) this._tileRegistryById[T.GRAIN_SILO.id] = this._storageTiles;
    if (T.MASONS_YARD) this._tileRegistryById[T.MASONS_YARD.id] = this._masonsYards;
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
    if (T.TOWN_WELL) this._tileRegistryById[T.TOWN_WELL.id] = this._townWells;
    if (T.MARKET_STALL) this._tileRegistryById[T.MARKET_STALL.id] = this._marketStalls;
    if (T.NOTICE_BOARD) this._tileRegistryById[T.NOTICE_BOARD.id] = this._noticeBoards;
    if (T.HNEFATAFL_TABLE) this._tileRegistryById[T.HNEFATAFL_TABLE.id] = this._hnefataflTables;
    if (T.STORY_FIREPIT) this._tileRegistryById[T.STORY_FIREPIT.id] = this._storyFirepits;
    if (T.SPARRING_DUMMY) this._tileRegistryById[T.SPARRING_DUMMY.id] = this._sparringDummies;
    if (T.QUOITS_PIT) this._tileRegistryById[T.QUOITS_PIT.id] = this._quoitsPits;
    if (T.MAYPOLE) this._tileRegistryById[T.MAYPOLE.id] = this._maypoles;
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

  isTileWalkable(t) {
    return Boolean(t && !t.frontierLocked && t.type && t.type.walkable && !t.type.blocksMovement);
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
        if (!this._generatingMap && this.unlockedTileGrid && this.unlockedTileGrid[sIdx] === 0) continue;
        if (tp === T.WATER || tp === T.FISH_TRAP || tp === T.CLIFF || comp[sIdx] !== 0) continue;
        if (nextComp < 255) nextComp++;
        const cid = nextComp;
        let head = 0;
        let tail = 0;
        comp[sIdx] = cid;
        qx[tail] = sx;
        qy[tail] = sy;
        tail++;
    const ug = (!this._generatingMap && this.unlockedTileGrid) ? this.unlockedTileGrid : null;
        while (head < tail) {
          const cx = qx[head];
          const cy = qy[head];
          head++;
          if (cx > 0) {
            const ni = cy * W + cx - 1;
            const ntp = this.grid[cy][cx - 1].type;
            if (comp[ni] === 0 && (!ug || ug[ni] !== 0) && ntp !== T.WATER && ntp !== T.FISH_TRAP && ntp !== T.CLIFF) {
              comp[ni] = cid; qx[tail] = cx - 1; qy[tail] = cy; tail++;
            }
          }
          if (cx + 1 < W) {
            const ni = cy * W + cx + 1;
            const ntp = this.grid[cy][cx + 1].type;
            if (comp[ni] === 0 && (!ug || ug[ni] !== 0) && ntp !== T.WATER && ntp !== T.FISH_TRAP && ntp !== T.CLIFF) {
              comp[ni] = cid; qx[tail] = cx + 1; qy[tail] = cy; tail++;
            }
          }
          if (cy > 0) {
            const ni = (cy - 1) * W + cx;
            const ntp = this.grid[cy - 1][cx].type;
            if (comp[ni] === 0 && (!ug || ug[ni] !== 0) && ntp !== T.WATER && ntp !== T.FISH_TRAP && ntp !== T.CLIFF) {
              comp[ni] = cid; qx[tail] = cx; qy[tail] = cy - 1; tail++;
            }
          }
          if (cy + 1 < H) {
            const ni = (cy + 1) * W + cx;
            const ntp = this.grid[cy + 1][cx].type;
            if (comp[ni] === 0 && (!ug || ug[ni] !== 0) && ntp !== T.WATER && ntp !== T.FISH_TRAP && ntp !== T.CLIFF) {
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
    if (!this.isTileWalkable(tile) || tile.type === T.WATER ||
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
      if (this.isTileWalkable(nt) && nt.type !== T.WATER &&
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

  getVillageStoredStone() {
    const tiles = this._storageTiles;
    if (!tiles || tiles.length === 0) return 0;
    let total = 0;
    for (let i = 0; i < tiles.length; i++) {
      const ref = tiles[i];
      if (!ref) continue;
      const t = this.grid[ref.y] && this.grid[ref.y][ref.x];
      if (!t || t.onFire || !t.storage) continue;
      total += t.storage.stone || 0;
    }
    return total;
  },

  canPlaceRoadTile(x, y, allowExisting = true, allowBridgeTraverse = false) {
    if (x < 1 || y < 1 || x >= this.w - 1 || y >= this.h - 1) return false;
    const T = Sim.CONFIG.TILES;
    const idx = y * this.w + x;
    const tile = this.grid[y][x];
    if (!tile || tile.isIndoors || tile.onFire) return false;
    const tp = tile.type;
    if (!tp || tp === T.CLIFF || tp === T.WATER) return false;
    if (this.roomGrid && this.roomGrid[idx] > 0) return false;
    if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) return false;
    if (this.isWallTile(tp) || this.isAnyDoorTile(tp) ||
        tp.isFloor || tp.isStorage || tp === T.HEARTH || tp.isBed ||
        tp === T.MEMORIAL || tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
        tp === T.FISHING_DOCK || tp === T.FISH_TRAP ||
        tp.isPlayerPlaceable || tp.isArenaFloor || tile.playerPropId > 0 || tile.arenaId > 0 ||
        (this.isSpecialistPropTile && this.isSpecialistPropTile(tp)) ||
        tp === T.ANVIL || tp === T.BLOOMERY || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER) {
      return false;
    }
    if (this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(x, y, '', 0, 0, 0, 0, 0, true)) return false;
    if (this.isTileInCemeteryZone && this.isTileInCemeteryZone(x, y, true)) return false;
    if (this.overlapsAnyPlannedProject && this.overlapsAnyPlannedProject(x, y, 1, 1, 0)) return false;
    if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(x, y)) return false;
    if (allowBridgeTraverse && (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE)) return true;
    if (tp === T.GRASS || tp === T.DIRT || tp === T.ASH) return true;
    if (allowExisting && tp === T.COBBLE_ROAD) return true;
    return false;
  },

  pavePackedEarthAt(x, y, builderNpc = null) {
    if (!this.canPlaceRoadTile(x, y, false, false)) return false;
    const T = Sim.CONFIG.TILES;
    const idx = y * this.w + x;
    if (this.roadGrid && this.roadGrid[idx] === 2) return false;
    const tile = this.grid[y][x];
    if (tile.type !== T.DIRT) {
      this.setTile(x, y, T.DIRT, null, builderNpc);
    }
    const afterTile = this.grid[y][x];
    afterTile.isRoadDirt = true;
    afterTile.traffic = 0;
    if (this.roadGrid && this.roadGrid[idx] === 0) {
      this.roadGrid[idx] = 1;
      if (this.roadBuiltDayGrid && this.roadBuiltDayGrid[idx] === 0) {
        this.roadBuiltDayGrid[idx] = this.day || 1;
      }
      this._roadRev = (this._roadRev || 0) + 1;
      this.stats.dirtPaths = (this.stats.dirtPaths || 0) + 1;
    }
    if (this.snowGrid && this.snowGrid[idx] > 0.20) this.snowGrid[idx] = 0.20;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x, y, x, y, false, 3);
    else this.terrainDirty = true;
    return true;
  },

  paveCobbleRoadAt(x, y, builderNpc = null) {
    if (!this.canPlaceRoadTile(x, y, false, false)) return false;
    const T = Sim.CONFIG.TILES;
    const idx = y * this.w + x;
    this.setTile(x, y, T.COBBLE_ROAD, null, builderNpc);
    this.grid[y][x].isRoadDirt = false;
    this.grid[y][x].traffic = 0;
    if (this.roadGrid) {
      if (this.roadGrid[idx] !== 2) this._roadRev = (this._roadRev || 0) + 1;
      this.roadGrid[idx] = 2;
      if (this.roadBuiltDayGrid && this.roadBuiltDayGrid[idx] === 0) {
        this.roadBuiltDayGrid[idx] = this.day || 1;
      }
    }
    if (this.snowGrid && this.snowGrid[idx] > 0.14) this.snowGrid[idx] = 0.14;
    return true;
  },

  // v2.8.1: Zero-GC 4-way cardinal-only orthogonal Dijkstra road planner with high turn penalty & Commons avoidance.
  planOrthogonalRoadRoute(startX, startY, opts = {}) {
    if (!this.inBounds(startX, startY)) {
      this._roadOutLen = 0;
      return 0;
    }
    const W = this.w;
    const H = this.h;
    const maxCells = W * H;
    const maxStates = maxCells * 4;
    if (!this._roadDist || this._roadDist.length < maxStates) {
      this._roadDist = new Int32Array(maxStates);
      this._roadStamp = new Int32Array(maxStates);
      this._roadPrev = new Int32Array(maxStates);
      this._roadHeapState = new Int32Array(maxStates);
      this._roadHeapCost = new Int32Array(maxStates);
      this._roadOutX = new Int16Array(512);
      this._roadOutY = new Int16Array(512);
    }

    const rDist = this._roadDist;
    const rStamp = this._roadStamp;
    const rPrev = this._roadPrev;
    const hState = this._roadHeapState;
    const hCost = this._roadHeapCost;
    let stamp = (this._roadStampVal + 1) | 0;
    if (stamp <= 0 || stamp > 2000000000) {
      rStamp.fill(0);
      stamp = 1;
    }
    this._roadStampVal = stamp;

    const dx4 = [0, 1, 0, -1];
    const dy4 = [-1, 0, 1, 0];
    const T = Sim.CONFIG.TILES;
    const rg = this.roadGrid;
    const zg = this.zoneGrid;
    const stopAdjacent = Boolean(opts.stopAdjacent);
    const snapToExistingRoad = Boolean(opts.snapToExistingRoad);
    const hasExplicitTarget = !snapToExistingRoad && typeof opts.targetX === 'number' && typeof opts.targetY === 'number';
    const targetX = hasExplicitTarget ? (opts.targetX | 0) : (typeof opts.fallbackX === 'number' ? (opts.fallbackX | 0) : -1);
    const targetY = hasExplicitTarget ? (opts.targetY | 0) : (typeof opts.fallbackY === 'number' ? (opts.fallbackY | 0) : -1);
    const maxExpanded = opts.maxExpanded || 14000;
    const maxCost = opts.maxCost || 2200;
    const turnPenalty = typeof opts.turnPenalty === 'number' ? opts.turnPenalty : 32;
    const commonsPenalty = typeof opts.commonsPenalty === 'number' ? opts.commonsPenalty : 240;

    let heapSize = 0;
    const heapPush = (st, cost) => {
      let i = heapSize++;
      hState[i] = st;
      hCost[i] = cost;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (hCost[p] <= hCost[i]) break;
        const ts = hState[p]; hState[p] = hState[i]; hState[i] = ts;
        const tc = hCost[p]; hCost[p] = hCost[i]; hCost[i] = tc;
        i = p;
      }
    };
    const heapPop = () => {
      const top = hState[0];
      heapSize--;
      if (heapSize > 0) {
        hState[0] = hState[heapSize];
        hCost[0] = hCost[heapSize];
        let i = 0;
        while (true) {
          const l = (i << 1) + 1;
          const r = l + 1;
          let s = i;
          if (l < heapSize && hCost[l] < hCost[s]) s = l;
          if (r < heapSize && hCost[r] < hCost[s]) s = r;
          if (s === i) break;
          const ts = hState[i]; hState[i] = hState[s]; hState[s] = ts;
          const tc = hCost[i]; hCost[i] = hCost[s]; hCost[s] = tc;
          i = s;
        }
      }
      return top;
    };

    const isRoadLike = (cx, cy) => {
      if (cx < 0 || cy < 0 || cx >= W || cy >= H) return false;
      const cIdx = cy * W + cx;
      if (rg && rg[cIdx] > 0) return true;
      const tp = this.grid[cy][cx].type;
      return tp === T.COBBLE_ROAD || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE;
    };

    const startIdx = (startY | 0) * W + (startX | 0);
    // Check if start itself already satisfies goal
    this._lastRoadExpanded = 0;
    if (snapToExistingRoad && isRoadLike(startX, startY)) {
      this._roadOutX[0] = startX;
      this._roadOutY[0] = startY;
      this._roadOutLen = 1;
      return 1;
    }
    if (!snapToExistingRoad && targetX >= 0 && targetY >= 0) {
      const d0 = Math.abs(startX - targetX) + Math.abs(startY - targetY);
      if (d0 === 0 || (stopAdjacent && d0 === 1)) {
        this._roadOutX[0] = startX;
        this._roadOutY[0] = startY;
        this._roadOutLen = 1;
        return 1;
      }
    }

    // Seed initial cardinal directions from start (dir encoded in lower 2 bits)
    for (let d = 0; d < 4; d++) {
      const st = (startIdx << 2) | d;
      rStamp[st] = stamp;
      rDist[st] = 0;
      rPrev[st] = -1;
      heapPush(st, 0);
    }

    let expanded = 0;
    let goalState = -1;

    while (heapSize > 0 && expanded < maxExpanded) {
      const st = heapPop();
      const baseCost = rDist[st];
      if (baseCost > maxCost) break;
      const prevDir = st & 3;
      const cIdx = st >> 2;
      const cx = cIdx % W;
      const cy = (cIdx / W) | 0;
      expanded++;

      if (cIdx !== startIdx) {
        if (snapToExistingRoad) {
          if (isRoadLike(cx, cy)) {
            goalState = st;
            break;
          }
        } else if (targetX >= 0 && targetY >= 0) {
          const distGoal = Math.abs(cx - targetX) + Math.abs(cy - targetY);
          if (distGoal === 0 || (stopAdjacent && distGoal === 1)) {
            goalState = st;
            break;
          }
        }
      }

      for (let nd = 0; nd < 4; nd++) {
        // Never double back 180 degrees
        if (cIdx !== startIdx && nd === (prevDir ^ 2)) continue;
        const nx = cx + dx4[nd];
        const ny = cy + dy4[nd];
        if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1) continue;
        const nIdx = ny * W + nx;
        const atTarget = !snapToExistingRoad && targetX >= 0 && targetY >= 0 && (nx === targetX && ny === targetY);
        const nIsRoad = isRoadLike(nx, ny);
        if (!atTarget && !nIsRoad && !this.canPlaceRoadTile(nx, ny, true, true)) continue;

        let stepCost = nIsRoad ? 2 : 10;
        if (cIdx !== startIdx && nd !== prevDir) stepCost += turnPenalty;
        if (zg) {
          const z = zg[nIdx];
          if (z === 4) stepCost += commonsPenalty;
          else if ((z === 1 || z === 5) && stepCost > 2) stepCost -= 1;
        }
        // Discourage forming 2x2 road blobs on un-roaded tiles
        if (!nIsRoad) {
          if ((isRoadLike(nx - 1, ny) && isRoadLike(nx, ny - 1) && isRoadLike(nx - 1, ny - 1)) ||
              (isRoadLike(nx + 1, ny) && isRoadLike(nx, ny - 1) && isRoadLike(nx + 1, ny - 1)) ||
              (isRoadLike(nx - 1, ny) && isRoadLike(nx, ny + 1) && isRoadLike(nx - 1, ny + 1)) ||
              (isRoadLike(nx + 1, ny) && isRoadLike(nx, ny + 1) && isRoadLike(nx + 1, ny + 1))) {
            stepCost += 35;
          }
        }

        const nextCost = baseCost + stepCost;
        if (nextCost > maxCost) continue;
        const nState = (nIdx << 2) | nd;
        if (rStamp[nState] !== stamp || nextCost < rDist[nState]) {
          rStamp[nState] = stamp;
          rDist[nState] = nextCost;
          rPrev[nState] = st;
          if (heapSize < hState.length - 1) {
            heapPush(nState, nextCost);
          }
        }
      }
    }

    this._lastRoadExpanded = expanded;
    if (goalState < 0) {
      this._roadOutLen = 0;
      return 0;
    }

    let len = 0;
    let cur = goalState;
    const outX = this._roadOutX;
    const outY = this._roadOutY;
    const maxOut = outX.length;
    while (cur >= 0 && len < maxOut) {
      const ci = cur >> 2;
      outX[len] = ci % W;
      outY[len] = (ci / W) | 0;
      len++;
      const p = rPrev[cur];
      if (p < 0) break;
      cur = p;
    }
    // Reverse in-place so 0..len-1 is forward start -> goal
    for (let i = 0, j = len - 1; i < j; i++, j--) {
      const tx = outX[i]; outX[i] = outX[j]; outX[j] = tx;
      const ty = outY[i]; outY[i] = outY[j]; outY[j] = ty;
    }
    this._roadOutLen = len;
    return len;
  },

  findExteriorStoopForRect(x0, y0, w, h, doorX, doorY, extraSouthOffset = 0) {
    if (!this.inBounds(doorX, doorY)) return null;
    const dirs = [[0, 1], [1, 0], [-1, 0], [0, -1]];
    if (extraSouthOffset > 0) {
      for (let dyOff = 0; dyOff <= 1; dyOff++) {
        const sy = doorY + 1 + extraSouthOffset + dyOff;
        for (let ox = 0; ox <= 4; ox++) {
          const cx1 = doorX + ox;
          if (this.canPlaceRoadTile(cx1, sy, true, true)) return { x: cx1, y: sy };
          if (ox > 0) {
            const cx2 = doorX - ox;
            if (this.canPlaceRoadTile(cx2, sy, true, true)) return { x: cx2, y: sy };
          }
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      const sx = doorX + dirs[i][0];
      const sy = doorY + dirs[i][1];
      if (this.canPlaceRoadTile(sx, sy, true, true)) return { x: sx, y: sy };
    }
    // Fallback outward scan up to radius 3 along south/cardinal apron
    for (let r = 2; r <= 3; r++) {
      for (let i = 0; i < 4; i++) {
        const sx = doorX + dirs[i][0] * r;
        const sy = doorY + dirs[i][1] * r;
        if (this.canPlaceRoadTile(sx, sy, true, true)) return { x: sx, y: sy };
      }
    }
    return null;
  },

  findNextRoadPlanForMason(mason, npcs, opts = null) {
    if (!this.roadGrid) return null;
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const rg = this.roadGrid;
    const zg = this.zoneGrid;
    const nowTick = this.tickCount || 0;
    if (!this._roadSkipUntil) this._roadSkipUntil = Object.create(null);
    const skipMap = this._roadSkipUntil;
    const skipCd = 420;
    const allowCobble = (opts && opts.allowCobble !== undefined)
      ? Boolean(opts.allowCobble)
      : Boolean(!mason || mason.calling === 'Mason' || (mason.hasTrait && (
        mason.hasTrait('pathfinder') || mason.hasTrait('master_mason')
      )));
    const reserve = (Sim.CONFIG && typeof Sim.CONFIG.ROAD_COBBLE_STONE_RESERVE === 'number')
      ? Sim.CONFIG.ROAD_COBBLE_STONE_RESERVE : 18;
    const storedStone = this.getVillageStoredStone() + ((mason && mason.inventory) ? (mason.inventory.stone || 0) : 0);
    const canCobble = storedStone >= reserve;
    const mx = mason ? mason.x : (this.spawnAnchorX || (W >> 1));
    const my = mason ? mason.y : (this.spawnAnchorY || (H >> 1));
    const myEstId = (mason && mason.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(mason.homeRoomId) : 0;

    const isTargetKeyClaimed = (key) => {
      if (!key || !npcs) return false;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || !o.alive || o === mason || !o._roadJob) continue;
        if (o._roadJob.targetKey === key) return true;
      }
      return false;
    };

    const isFeudingLot = (x, y) => {
      if (!mason || !this.lotEstateGrid) return false;
      const lotEid = this.lotEstateGrid[y * W + x];
      if (lotEid <= 0 || lotEid === myEstId) return false;
      if (mason._hasFeudEstates &&
          (lotEid === mason._feudEst0 || lotEid === mason._feudEst1 || lotEid === mason._feudEst2 || lotEid === mason._feudEst3)) {
        return true;
      }
      if (myEstId > 0 && this.areEstatesFeuding && this.areEstatesFeuding(myEstId, lotEid)) return true;
      return false;
    };

    const collectUnpaved = (len, cap) => {
      const out = [];
      for (let i = 0; i < len && out.length < cap; i++) {
        const rx = this._roadOutX[i];
        const ry = this._roadOutY[i];
        const idx = ry * W + rx;
        if (rg[idx] === 0 && this.canPlaceRoadTile(rx, ry, false, false)) {
          out.push([rx, ry]);
        }
      }
      return out;
    };

    // --- Priority 1: Civic Spine connecting Moot Hall, Mead Hall, Plaza centroid, Bridges, Gaol & Boarding Halls ---
    const anchors = [];
    if (this.mootHall) {
      const mStoop = this.findExteriorStoopForRect(this.mootHall.x0, this.mootHall.y0, this.mootHall.w, this.mootHall.h, this.mootHall.doorX, this.mootHall.doorY, 2);
      if (mStoop) anchors.push({ x: mStoop.x, y: mStoop.y, key: 'moot' });
    }
    if (anchors.length === 0 && this.townMootPoint && this.inBounds(this.townMootPoint.x, this.townMootPoint.y)) {
      const p = this.townMootPoint;
      if (this.canPlaceRoadTile(p.x, p.y, true, true)) anchors.push({ x: p.x, y: p.y, key: 'mootpt' });
      else {
        const st = this.findExteriorStoopForRect(p.x, p.y, 1, 1, p.x, p.y, 0);
        if (st) anchors.push({ x: st.x, y: st.y, key: 'mootpt' });
      }
    }
    if (anchors.length === 0) {
      const ax = this.spawnAnchorX || (W >> 1);
      const ay = this.spawnAnchorY || (H >> 1);
      const st = this.canPlaceRoadTile(ax, ay, true, true) ? { x: ax, y: ay } : this.findExteriorStoopForRect(ax, ay, 1, 1, ax, ay, 0);
      if (st) anchors.push({ x: st.x, y: st.y, key: 'hub' });
    }
    if (this.tavern) {
      let tStoop = null;
      const tdY = this.tavern.doorY + 1;
      const td1 = this.tavern.doorX;
      const td2 = (this.tavern.doorX2 !== undefined) ? this.tavern.doorX2 : td1;
      if (this.canPlaceRoadTile(td1, tdY, true, true)) tStoop = { x: td1, y: tdY };
      else if (this.canPlaceRoadTile(td2, tdY, true, true)) tStoop = { x: td2, y: tdY };
      else tStoop = this.findExteriorStoopForRect(this.tavern.x0, this.tavern.y0, this.tavern.w, this.tavern.h, td1, this.tavern.doorY, 0);
      if (tStoop) anchors.push({ x: tStoop.x, y: tStoop.y, key: 'tavern' });
    }
    if (zg && this._zoneCounts && this._zoneCounts.plaza > 0) {
      let sx = 0, sy = 0, cnt = 0;
      for (let y = 1; y < H - 1; y++) {
        const rOff = y * W;
        for (let x = 1; x < W - 1; x++) {
          if (zg[rOff + x] === 1) { sx += x; sy += y; cnt++; }
        }
      }
      if (cnt > 0) {
        const pcx = Math.round(sx / cnt);
        const pcy = Math.round(sy / cnt);
        const pStoop = this.canPlaceRoadTile(pcx, pcy, true, true) ? { x: pcx, y: pcy } : this.findExteriorStoopForRect(pcx, pcy, 1, 1, pcx, pcy, 0);
        if (pStoop) anchors.push({ x: pStoop.x, y: pStoop.y, key: 'plaza' });
      }
    }
    if (zg && this._zoneCounts && this._zoneCounts.municipal > 0) {
      let sx = 0, sy = 0, cnt = 0;
      for (let y = 1; y < H - 1; y++) {
        const rOff = y * W;
        for (let x = 1; x < W - 1; x++) {
          if (zg[rOff + x] === 5) { sx += x; sy += y; cnt++; }
        }
      }
      if (cnt > 0) {
        const mcx = Math.round(sx / cnt);
        const mcy = Math.round(sy / cnt);
        const mStoop = this.canPlaceRoadTile(mcx, mcy, true, true) ? { x: mcx, y: mcy } : this.findExteriorStoopForRect(mcx, mcy, 1, 1, mcx, mcy, 0);
        if (mStoop) anchors.push({ x: mStoop.x, y: mStoop.y, key: 'municipal' });
      }
    }
    // Bridge land approaches (up to 4 distinct approaches)
    let bridgeCount = 0;
    for (let y = 2; y < H - 2 && bridgeCount < 4; y++) {
      const row = this.grid[y];
      for (let x = 2; x < W - 2 && bridgeCount < 4; x++) {
        const tp = row[x].type;
        if (tp !== T.WOOD_BRIDGE && tp !== T.STONE_BRIDGE) continue;
        const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
        for (let d = 0; d < 4; d++) {
          const lx = x + dirs[d][0];
          const ly = y + dirs[d][1];
          if (!this.canPlaceRoadTile(lx, ly, true, false)) continue;
          let dup = false;
          for (let ai = 0; ai < anchors.length; ai++) {
            if (Math.abs(anchors[ai].x - lx) + Math.abs(anchors[ai].y - ly) < 4) { dup = true; break; }
          }
          if (!dup) {
            anchors.push({ x: lx, y: ly, key: `bridge:${lx},${ly}` });
            bridgeCount++;
            break;
          }
        }
      }
    }
    if (this.gaol) {
      const gStoop = this.findExteriorStoopForRect(this.gaol.x0 || 0, this.gaol.y0 || 0, this.gaol.w || 5, this.gaol.h || 5, this.gaol.doorX, this.gaol.doorY, 0);
      if (gStoop) anchors.push({ x: gStoop.x, y: gStoop.y, key: 'gaol' });
    }
    if (this.boardingHalls && this.boardingHalls.length > 0) {
      for (let bi = 0; bi < this.boardingHalls.length; bi++) {
        const bh = this.boardingHalls[bi];
        if (!bh) continue;
        const bStoop = this.findExteriorStoopForRect(bh.x0 || 0, bh.y0 || 0, bh.w || 5, bh.h || 5, bh.doorX, bh.doorY, 0);
        if (bStoop) anchors.push({ x: bStoop.x, y: bStoop.y, key: `bh:${bi}` });
      }
    }

    const hub0 = anchors.length > 0 ? anchors[0] : null;
    if (!this._roadSpineDoneRev) this._roadSpineDoneRev = Object.create(null);
    const spineDone = this._roadSpineDoneRev;
    const spineRevKey = ((this._roadRev || 0) * 100000) + (this._roomsRevision || 0);
    let expandBudget = 9000;
    if (hub0 && anchors.length >= 2) {
      for (let ai = 1; ai < anchors.length && expandBudget > 0; ai++) {
        const dst = anchors[ai];
        if (Math.abs(dst.x - hub0.x) + Math.abs(dst.y - hub0.y) <= 1) continue;
        const sKey = `spine:${dst.key}`;
        if (spineDone[sKey] === spineRevKey) continue;
        if (nowTick < (skipMap[sKey] || 0) || isTargetKeyClaimed(sKey)) continue;
        const len = this.planOrthogonalRoadRoute(dst.x, dst.y, {
          targetX: hub0.x,
          targetY: hub0.y,
          stopAdjacent: true,
          maxExpanded: 8000,
          maxCost: 1600
        });
        expandBudget -= (this._lastRoadExpanded || 0);
        if (len === 0) {
          skipMap[sKey] = nowTick + skipCd;
          continue;
        }
        const unpaved = collectUnpaved(len, 18);
        if (unpaved.length > 0) {
          return { kind: 'civic_spine', targetKey: sKey, tiles: unpaved, idx: 0, wantCobble: allowCobble && canCobble };
        }
        spineDone[sKey] = spineRevKey;
      }
    }

    // --- Priority 2: Door-to-Nearest-Road Spurs for completed estates (multi-candidate with unreachable skip/backoff) ---
    const hasAnyRoad = ((this.stats.dirtPaths || 0) + (this.stats.cobbleRoads || 0)) > 0;
    if (this.estates && this.estates.length > 0) {
      const candidates = [];
      for (let ei = 0; ei < this.estates.length; ei++) {
        const est = this.estates[ei];
        if (!est || Sim.isCivicEstate(est)) continue;
        const eKey = `est:${est.id}`;
        if (nowTick < (skipMap[eKey] || 0) || isTargetKeyClaimed(eKey)) continue;
        const dx = est.exitDoorX;
        const dy = est.exitDoorY;
        if (!this.inBounds(dx, dy)) {
          skipMap[eKey] = nowTick + skipCd;
          continue;
        }
        const stoop = this.findExteriorStoopForRect(est.minX, est.minY, est.maxX - est.minX + 1, est.maxY - est.minY + 1, dx, dy, 0);
        if (!stoop) {
          skipMap[eKey] = nowTick + skipCd;
          continue;
        }
        // Skip if stoop itself or orthogonal neighbor already has a road tile
        const srIdx = stoop.y * W + stoop.x;
        if (rg[srIdx] > 0 ||
            (stoop.y > 0 && rg[srIdx - W] > 0) ||
            (stoop.y + 1 < H && rg[srIdx + W] > 0) ||
            (stoop.x > 0 && rg[srIdx - 1] > 0) ||
            (stoop.x + 1 < W && rg[srIdx + 1] > 0)) {
          continue;
        }
        if (isFeudingLot(stoop.x, stoop.y)) continue;
        if (mason && mason.isTargetBlacklisted && mason.isTargetBlacklisted(this, stoop.x, stoop.y)) continue;
        candidates.push({
          estId: est.id,
          key: eKey,
          x: stoop.x,
          y: stoop.y,
          dist: Math.abs(stoop.x - mx) + Math.abs(stoop.y - my)
        });
      }
      if (candidates.length > 1) candidates.sort((a, b) => a.dist - b.dist);
      const maxTry = Math.min(candidates.length, 6);
      for (let ci = 0; ci < maxTry && expandBudget > 0; ci++) {
        const cand = candidates[ci];
        const len = this.planOrthogonalRoadRoute(cand.x, cand.y, {
          snapToExistingRoad: hasAnyRoad,
          fallbackX: hub0 ? hub0.x : cand.x,
          fallbackY: hub0 ? hub0.y : cand.y,
          stopAdjacent: true,
          maxExpanded: 8000,
          maxCost: 1400
        });
        expandBudget -= (this._lastRoadExpanded || 0);
        if (len > 0) {
          const unpaved = collectUnpaved(len, 18);
          if (unpaved.length > 0) {
            const zStoop = zg ? zg[cand.y * W + cand.x] : 0;
            return {
              kind: 'door_spur',
              targetKey: cand.key,
              tiles: unpaved,
              idx: 0,
              wantCobble: allowCobble && canCobble && (zStoop === 1 || zStoop === 2 || zStoop === 5)
            };
          }
        }
        skipMap[cand.key] = nowTick + skipCd;
      }
    }

    // --- Priority 3: Stone Cobble Upgrades on existing Packed-Earth Lanes (Mason/specialist only, stone >= reserve) ---
    if (allowCobble && canCobble && (this.stats.dirtPaths || 0) > 0 && (this.stats.cobbleRoads || 0) < 360) {
      let bestX = -1, bestY = -1, bestScore = -9999;
      const isCob = (cx, cy) => this.inBounds(cx, cy) && (this.grid[cy][cx].type === T.COBBLE_ROAD || rg[cy * W + cx] === 2);
      for (let y = 1; y < H - 1; y++) {
        const rOff = y * W;
        const row = this.grid[y];
        for (let x = 1; x < W - 1; x++) {
          const idx = rOff + x;
          if (rg[idx] !== 1) continue;
          const tile = row[x];
          if (!tile || tile.type !== T.DIRT || tile.isIndoors || tile.onFire) continue;
          if (!this.canPlaceRoadTile(x, y, true, false)) continue;
          if (isFeudingLot(x, y)) continue;
          if (mason && mason.isTargetBlacklisted && mason.isTargetBlacklisted(this, x, y)) continue;
          if ((isCob(x - 1, y) && isCob(x, y - 1) && isCob(x - 1, y - 1)) ||
              (isCob(x + 1, y) && isCob(x, y - 1) && isCob(x + 1, y - 1)) ||
              (isCob(x - 1, y) && isCob(x, y + 1) && isCob(x - 1, y + 1)) ||
              (isCob(x + 1, y) && isCob(x, y + 1) && isCob(x + 1, y + 1))) {
            continue;
          }
          const z = zg ? zg[idx] : 0;
          let sc = 0;
          if (z === 1 || z === 5) sc += 40;
          else if (z === 2) sc += 30;
          else if (z === 4) sc -= 100;
          for (let ai = 0; ai < anchors.length; ai++) {
            if (Math.abs(anchors[ai].x - x) + Math.abs(anchors[ai].y - y) <= 6) {
              sc += 45;
              break;
            }
          }
          if (isCob(x - 1, y) || isCob(x + 1, y) || isCob(x, y - 1) || isCob(x, y + 1)) sc += 22;
          sc -= (Math.abs(x - mx) + Math.abs(y - my)) * 0.4;
          if (sc > bestScore) {
            bestScore = sc;
            bestX = x;
            bestY = y;
          }
        }
      }
      if (bestX >= 0 && bestScore > -50) {
        const chain = [[bestX, bestY]];
        let cx = bestX, cy = bestY;
        const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        for (let step = 0; step < 7; step++) {
          let nxBest = -1, nyBest = -1;
          for (let d = 0; d < 4; d++) {
            const nx = cx + dirs[d][0];
            const ny = cy + dirs[d][1];
            if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1) continue;
            const nIdx = ny * W + nx;
            if (rg[nIdx] !== 1) continue;
            if (zg && zg[nIdx] === 4) continue;
            let seen = false;
            for (let k = 0; k < chain.length; k++) {
              if (chain[k][0] === nx && chain[k][1] === ny) { seen = true; break; }
            }
            if (seen) continue;
            if (this.grid[ny][nx].type === T.DIRT && this.canPlaceRoadTile(nx, ny, true, false)) {
              nxBest = nx; nyBest = ny;
              break;
            }
          }
          if (nxBest < 0) break;
          chain.push([nxBest, nyBest]);
          cx = nxBest; cy = nyBest;
        }
        return { kind: 'cobble_upgrade', targetKey: `cob:${bestX},${bestY}`, tiles: chain, idx: 0, wantCobble: true };
      }
    }

    return null;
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
    if (!this.roadGrid) return;
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    let dirtCount = 0;
    let cobbleCount = 0;

    for (let y = 0; y < this.h; y++) {
      const rOff = y * W;
      const row = this.grid[y];
      for (let x = 0; x < W; x++) {
        const idx = rOff + x;
        const tile = row[x];
        const rKind = this.roadGrid[idx];

        if (tile.type === T.COBBLE_ROAD || tile.type === T.PACKED_ROAD) {
          if (rKind !== 2) this.roadGrid[idx] = 2;
          if (this.roadBuiltDayGrid && this.roadBuiltDayGrid[idx] === 0) {
            this.roadBuiltDayGrid[idx] = this.day || 1;
          }
          tile.isRoadDirt = false;
          cobbleCount++;
          continue;
        }

        if (rKind === 1) {
          if (tile.type !== T.DIRT || tile.isIndoors) {
            this.roadGrid[idx] = 0;
            if (this.roadBuiltDayGrid) this.roadBuiltDayGrid[idx] = 0;
            tile.isRoadDirt = false;
          } else {
            tile.isRoadDirt = true;
            if (this.roadBuiltDayGrid && this.roadBuiltDayGrid[idx] === 0) {
              this.roadBuiltDayGrid[idx] = this.day || 1;
            }
            dirtCount++;
          }
        } else if (rKind === 2) {
          this.roadGrid[idx] = 0;
          if (this.roadBuiltDayGrid) this.roadBuiltDayGrid[idx] = 0;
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

  recordFootstep() {
    // v2.8.1: Foot-traffic desire-path wear retired; roads are planned & built by Masons.
    return;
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
            if (!nt || nt.isIndoors || nt.type.isDoor || !this.isTileWalkable(nt) ||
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
              if (ot && !ot.isIndoors && !ot.type.isDoor && this.isTileWalkable(ot) && !ot.onFire && ot.temp < 120) {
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
          t.builderId = 0;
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

  // v2.8.4a: Clear stale Alchemist station ownership (incl. builderId fallback) left outside keepEstateId after relocation/collapse
  clearStaleAlchemistStationRefs(npcId, keepEstateId = 0) {
    if (!npcId || npcId <= 0) return 0;
    const T = Sim.CONFIG.TILES;
    const regs = [this._alembics, this._apothecaryShelves, this._alchemyLedgers];
    let cleared = 0;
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
        const propEstId = (enclosed && this.getEstateIdForRoom)
          ? this.getEstateIdForRoom(t.roomId)
          : 0;
        if (enclosed && keepEstateId > 0 && propEstId === keepEstateId) continue;
        const owns = (t.alchemyOwnerId === npcId) ||
          (t.apothecary && t.apothecary.ownerId === npcId) ||
          (t.ledgerAuthorId === npcId) ||
          (t.builderId === npcId);
        if (!owns) continue;
        if (t.alchemyOwnerId === npcId) {
          t.alchemyOwnerId = 0;
          t.alchemyOwnerName = '';
          t.alchemyEstateId = 0;
        }
        if (t.apothecary && t.apothecary.ownerId === npcId) {
          t.apothecary.ownerId = 0;
          t.apothecary.estateId = propEstId;
        }
        if (t.ledgerAuthorId === npcId) {
          t.ledgerAuthorId = 0;
          t.ledgerAuthorName = '';
          t.ledgerEstateId = 0;
        }
        if (t.builderId === npcId) t.builderId = 0;
        if (!enclosed && !t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
        cleared++;
      }
    }
    return cleared;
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
          t.builderId = 0;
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
      // v2.5.1 / v2.8.4a: Clear stale Alchemist station ownership (incl. builderId) left behind in a previous estate after moving homes
      if (isAlchProp && myEstId > 0 && npcId > 0 && ownerId === npcId && propEstId !== myEstId) {
        t.alchemyOwnerId = 0;
        t.alchemyOwnerName = '';
        t.alchemyEstateId = 0;
        if (t.builderId === npcId) t.builderId = 0;
        if (t.apothecary && t.apothecary.ownerId === npcId) {
          t.apothecary.ownerId = 0;
          t.apothecary.estateId = propEstId;
        }
        if (t.ledgerAuthorId === npcId) {
          t.ledgerAuthorId = 0;
          t.ledgerAuthorName = '';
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
    // v2.8.4a: A housed Alchemist must only match stations inside their current home estate (never mask missing stations via an old/other estate's unowned prop)
    if (npc && npc.geniusRole === 'Alchemist' && myEstId > 0 &&
        (tileType === T.ALEMBIC || tileType === T.APOTHECARY_SHELF || tileType === T.ALCHEMY_LEDGER)) {
      return bestHome;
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
      if (t.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(sl.x, sl.y))) continue;
      const cellIdx = sl.y * this.w + sl.x;
      const enclosed = Boolean(t.isIndoors && t.roomId > 0 && (!this.roomGrid || this.roomGrid[cellIdx] > 0));
      if (!enclosed && !t.isCivicOutdoorSlab) continue;
      const estId = enclosed && this.getEstateIdForRoom ? this.getEstateIdForRoom(t.roomId) : 0;
      if (t.morgueBody) return { x: sl.x, y: sl.y, tile: t, estateId: estId };
      if (!firstIntact || (firstIntact.tile.isCivicOutdoorSlab && enclosed)) {
        firstIntact = { x: sl.x, y: sl.y, tile: t, estateId: estId };
      }
    }
    return firstIntact;
  },

  // v3.3.3: Release an Undertaker's morgue slab ownership and corpse claims on death, exile, imprisonment, or loss of calling
  releaseUndertakerClaims(npcId, roster = null) {
    if (!npcId || npcId <= 0) return;
    const T = Sim.CONFIG.TILES;
    const list = roster || this._npcsRef || [];
    if (this._morgueSlabs) {
      for (let i = 0; i < this._morgueSlabs.length; i++) {
        const sl = this._morgueSlabs[i];
        if (!sl || !this.inBounds(sl.x, sl.y)) continue;
        const t = this.grid[sl.y][sl.x];
        if (!t || t.type !== T.MORGUE_SLAB) continue;
        if (t.morgueOwnerId === npcId) {
          t.morgueOwnerId = 0;
          t.morgueOwnerName = '';
          if (!t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
          if (t.morgueBody) {
            t.morgueBody.claimedById = 0;
            const linkedCs = (t.morgueBody.caseId > 0 && this.getCorpseRecordByCaseId)
              ? this.getCorpseRecordByCaseId(t.morgueBody.caseId)
              : (this.getCorpseRecordByName ? this.getCorpseRecordByName(t.morgueBody.victimName) : null);
            if (linkedCs && linkedCs.custodyStage !== 'buried') {
              if (linkedCs.carrierId === npcId) linkedCs.carrierId = 0;
              if (linkedCs.claimedByGravetenderId === npcId) linkedCs.claimedByGravetenderId = 0;
            }
          }
        } else if (t.morgueBody && t.morgueBody.claimedById === npcId) {
          t.morgueBody.claimedById = 0;
        }
      }
    }
    if (this.crimeScenes) {
      for (let i = 0; i < this.crimeScenes.length; i++) {
        const cs = this.crimeScenes[i];
        if (!cs) continue;
        if (cs.claimedByGravetenderId === npcId) cs.claimedByGravetenderId = 0;
        if (cs.carrierId === npcId && cs.custodyStage !== 'buried') {
          cs.carrierId = 0;
          if (cs.custodyStage === 'in_transit') {
            cs.bodyRemoved = false;
            cs.custodyStage = 'awaiting_pickup';
          }
        }
      }
    }
    const npcRef = (npcId - 1 >= 0 && list[npcId - 1]) ? list[npcId - 1] : null;
    if (npcRef) {
      npcRef.burialTaskLock = null;
      npcRef._corpsePickupTargetId = 0;
    }
  },

  // v3.3.3: Locate any unlocked, non-burning Morgue Slab holding a corpse left behind by an inactive/missing Undertaker
  findUnclaimedOccupiedMorgueSlab(npc, npcs = null) {
    if (!this._morgueSlabs || this._morgueSlabs.length === 0) return null;
    const T = Sim.CONFIG.TILES;
    const npcId = npc ? (npc.id || 0) : 0;
    const nx = npc ? (npc.x | 0) : 0;
    const ny = npc ? (npc.y | 0) : 0;
    const roster = npcs || this._npcsRef || [];
    let best = null;
    let bestDist = 999999;
    for (let i = 0; i < this._morgueSlabs.length; i++) {
      const sl = this._morgueSlabs[i];
      if (!sl || !this.inBounds(sl.x, sl.y)) continue;
      const t = this.grid[sl.y][sl.x];
      if (!t || t.type !== T.MORGUE_SLAB || t.onFire || !t.morgueBody) continue;
      if (t.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(sl.x, sl.y))) continue;
      const ownerActive = Boolean(t.morgueOwnerId > 0 && t.morgueOwnerId !== npcId && this.isSpecialistPropOwnerActive(T.MORGUE_SLAB, t.morgueOwnerId));
      if (ownerActive) continue;
      let lockedByOther = false;
      for (let j = 0; j < roster.length; j++) {
        const o = roster[j];
        if (!o || o.id === npcId || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.calling !== 'Gravetender') continue;
        if (o.burialTaskLock && o.burialTaskLock.type === 'corpse' && o.burialTaskLock.x === sl.x && o.burialTaskLock.y === sl.y) {
          lockedByOther = true;
          break;
        }
      }
      if (lockedByOther) continue;
      const d = Math.abs(sl.x - nx) + Math.abs(sl.y - ny);
      if (d < bestDist) {
        bestDist = d;
        best = { x: sl.x, y: sl.y, tile: t };
      }
    }
    return best;
  },

  findMorgueSlabForNpc(npc) {
    if (!this._morgueSlabs || this._morgueSlabs.length === 0) return null;
    const T = Sim.CONFIG.TILES;
    const npcId = npc ? (npc.id || 0) : 0;
    const myEstId = (npc && npc.homeRoomId > 0 && this.getEstateIdForRoom)
      ? this.getEstateIdForRoom(npc.homeRoomId)
      : 0;
    let unclaimedOccupied = null;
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
      if (t.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(sl.x, sl.y))) continue;
      const cellIdx = sl.y * this.w + sl.x;
      const ownerActive = Boolean(t.morgueOwnerId > 0 && this.isSpecialistPropOwnerActive(T.MORGUE_SLAB, t.morgueOwnerId));
      // Do not auto-adopt an empty abandoned slab that the player marked for Clear
      if (!t.morgueBody && !ownerActive && this.clearGrid && this.clearGrid[cellIdx] === 1) continue;
      if (t.morgueBody && (!t.morgueOwnerId || !ownerActive || (npcId > 0 && t.morgueOwnerId === npcId))) {
        if (!unclaimedOccupied) {
          unclaimedOccupied = { x: sl.x, y: sl.y, tile: t };
        }
      }
      const enclosed = Boolean(t.isIndoors && t.roomId > 0 && (!this.roomGrid || this.roomGrid[cellIdx] > 0));
      if (!enclosed && !t.isCivicOutdoorSlab) {
        if (!t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
        continue; // v1.7.2: roofless outdoor ruin slabs never count as active morgue slabs!
      }
      t.orphanedSinceTick = 0;
      if (!anyIntactSlab || (anyIntactSlab.tile.isCivicOutdoorSlab && enclosed)) {
        anyIntactSlab = { x: sl.x, y: sl.y, tile: t };
      }
      const slEst = enclosed && this.getEstateIdForRoom ? this.getEstateIdForRoom(t.roomId) : 0;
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
        } else if (!unownedFallback && !ownerActive) {
          unownedFallback = { x: sl.x, y: sl.y, tile: t };
        }
        continue;
      }
      if (!fallback) fallback = { x: sl.x, y: sl.y, tile: t };
    }
    const pickedSlab = unclaimedOccupied || occupiedOwned || homeSlab || ownedIntactSlab || unownedFallback || fallback || anyIntactSlab;
    if (pickedSlab && npcId > 0 && npc && npc.calling === 'Gravetender' && pickedSlab.tile &&
        (!pickedSlab.tile.morgueOwnerId || !this.isSpecialistPropOwnerActive(T.MORGUE_SLAB, pickedSlab.tile.morgueOwnerId))) {
      pickedSlab.tile.morgueOwnerId = npcId;
      pickedSlab.tile.morgueOwnerName = npc.name || '';
      pickedSlab.tile.orphanedSinceTick = 0;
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
  },

  // v2.9.5: O(K) lookup enforcing town-wide cap of 1 per unique specialist workstation
  findExistingUniqueStation(tileType) {
    if (!tileType) return null;
    const T = Sim.CONFIG.TILES;
    let reg = null;
    if (tileType === T.CASE_LEDGER) reg = this._caseLedgers;
    else if (tileType === T.SEED_LEDGER) reg = this._seedLedgers;
    else if (tileType === T.FORGE_LEDGER) reg = this._forgeLedgers;
    else if (tileType === T.ALCHEMY_LEDGER) reg = this._alchemyLedgers;
    else if (tileType === T.BLOOMERY) reg = this._bloomeries;
    else if (tileType === T.ANVIL) reg = this._anvils;
    else if (tileType === T.ALEMBIC) reg = this._alembics;
    else if (tileType === T.MORGUE_SLAB) reg = this._morgueSlabs;
    else if (tileType === T.GRANITE_FOUNDRY) reg = this._graniteFoundries;
    if (reg) {
      for (let i = 0; i < reg.length; i++) {
        const ref = reg[i];
        if (!ref || !this.inBounds(ref.x, ref.y)) continue;
        const t = this.grid[ref.y][ref.x];
        if (t && !t.onFire && t.type === tileType) return { x: ref.x, y: ref.y, tile: t };
      }
      return null;
    }
    for (let y = 0; y < this.h; y++) {
      const row = this.grid[y];
      for (let x = 0; x < this.w; x++) {
        const t = row[x];
        if (t && !t.onFire && t.type === tileType) return { x, y, tile: t };
      }
    }
    return null;
  },

  // v2.9.5: Unified outdoor campfire placement cap (2-tile wood/door clearance, max 2 per 10x10 window, max 2 in Craft zone)
  canPlaceOutdoorCampfireAt(fx, fy) {
    if (!this.inBounds(fx, fy)) return false;
    const ft = this.grid[fy][fx];
    if (!ft || ft.frontierLocked || ft.isIndoors || ft.onFire) return false;
    const T = Sim.CONFIG.TILES;
    const isCraft = Boolean(this.zoneGrid && this.zoneGrid[fy * this.w + fx] === 3);
    let nearbyFires = 0;
    let nearbyForge = false;
    const minY = Math.max(0, fy - 9);
    const maxY = Math.min(this.h - 1, fy + 9);
    const minX = Math.max(0, fx - 9);
    const maxX = Math.min(this.w - 1, fx + 9);
    for (let y = minY; y <= maxY; y++) {
      const row = this.grid[y];
      for (let x = minX; x <= maxX; x++) {
        if (x === fx && y === fy) continue;
        const nt = row[x];
        const ntp = nt && nt.type;
        if (!ntp) continue;
        if (Math.abs(x - fx) <= 2 && Math.abs(y - fy) <= 2) {
          if (ntp === T.WOOD_WALL || ntp === T.HARDWOOD_WALL || Sim.isAnyDoorTile(ntp) ||
              (this.roomGrid && this.roomGrid[y * this.w + x] > 0)) {
            return false;
          }
        }
        if (ntp === T.CAMPFIRE && !nt.isIndoors) nearbyFires++;
        else if (ntp === T.BLOOMERY || ntp === T.GRANITE_FOUNDRY) nearbyForge = true;
      }
    }
    if (nearbyFires >= 2) return false;
    if (isCraft) {
      let craftFires = 0;
      const zg = this.zoneGrid;
      for (let y = 0; y < this.h; y++) {
        const off = y * this.w;
        const row = this.grid[y];
        for (let x = 0; x < this.w; x++) {
          if (x === fx && y === fy) continue;
          if (zg[off + x] === 3 && row[x] && !row[x].isIndoors && row[x].type === T.CAMPFIRE) {
            craftFires++;
            if (craftFires >= 2 || (nearbyForge && craftFires >= 1)) return false;
          }
        }
      }
    }
    return true;
  },

  // v2.9.6d: Pre-allocated flat typed-array box cache for O(buildings) spread scoring (zero grid scans, zero per-call allocs)
  ensureZoneSpreadCache(npcs = null) {
    const rev = this._roomsRevision | 0;
    if (this._spreadBoxX0 && this._spreadCacheTick === this.tickCount && this._spreadCacheRev === rev) {
      return this._spreadBoxCount | 0;
    }
    let cap = this._spreadBoxX0 ? this._spreadBoxX0.length : 0;
    if (cap < 256) {
      cap = 256;
      this._spreadBoxX0 = new Int16Array(cap);
      this._spreadBoxY0 = new Int16Array(cap);
      this._spreadBoxX1 = new Int16Array(cap);
      this._spreadBoxY1 = new Int16Array(cap);
    }
    let count = 0;
    const pushBox = (x0, y0, x1, y1) => {
      if (count >= cap) {
        const nextCap = cap << 1;
        const nx0 = new Int16Array(nextCap); nx0.set(this._spreadBoxX0);
        const ny0 = new Int16Array(nextCap); ny0.set(this._spreadBoxY0);
        const nx1 = new Int16Array(nextCap); nx1.set(this._spreadBoxX1);
        const ny1 = new Int16Array(nextCap); ny1.set(this._spreadBoxY1);
        this._spreadBoxX0 = nx0;
        this._spreadBoxY0 = ny0;
        this._spreadBoxX1 = nx1;
        this._spreadBoxY1 = ny1;
        cap = nextCap;
      }
      this._spreadBoxX0[count] = x0;
      this._spreadBoxY0[count] = y0;
      this._spreadBoxX1[count] = x1;
      this._spreadBoxY1[count] = y1;
      count++;
    };

    if (Array.isArray(this.estates)) {
      for (let i = 0; i < this.estates.length; i++) {
        const est = this.estates[i];
        if (!est) continue;
        pushBox((est.minX | 0) - 1, (est.minY | 0) - 1, (est.maxX | 0) + 1, (est.maxY | 0) + 1);
      }
    }
    if (Array.isArray(this.industrialWorkshops)) {
      for (let i = 0; i < this.industrialWorkshops.length; i++) {
        const ws = this.industrialWorkshops[i];
        if (!ws) continue;
        const wx0 = ws.x0 | 0;
        const wy0 = ws.y0 | 0;
        pushBox(wx0, wy0, wx0 + (ws.w || 3) - 1, wy0 + (ws.h || 3) - 1);
      }
    }
    const pushProj = (p) => {
      if (!p || typeof p.x0 !== 'number' || typeof p.y0 !== 'number') return;
      const px0 = p.x0 | 0;
      const py0 = p.y0 | 0;
      pushBox(px0, py0, px0 + (p.w || 1) - 1, py0 + (p.h || 1) - 1);
    };
    pushProj(this.mootHallProject);
    pushProj(this.tavernProject);
    pushProj(this.gaolProject);
    pushProj(this.boardingHallProject);
    const roster = npcs || this._npcsRef;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (o && o.alive && o.homeProject) pushProj(o.homeProject);
      }
    }

    this._spreadBoxCount = count;
    this._spreadCacheTick = this.tickCount;
    this._spreadCacheRev = rev;
    return count;
  },

  // v2.9.6 / v2.9.6d: Zero-alloc spatial spread bonus using cached flat building boxes & squared distance
  scoreZoneSpreadBonus(x0, y0, w, h, npcs = null) {
    const W = this.w;
    const H = this.h;
    const x1 = x0 + w - 1;
    const y1 = y0 + h - 1;
    const count = this.ensureZoneSpreadCache(npcs);
    const bx0Arr = this._spreadBoxX0;
    const by0Arr = this._spreadBoxY0;
    const bx1Arr = this._spreadBoxX1;
    const by1Arr = this._spreadBoxY1;

    let minD2 = 121; // 11 * 11
    for (let i = 0; i < count; i++) {
      const bx0 = bx0Arr[i];
      const by0 = by0Arr[i];
      const bx1 = bx1Arr[i];
      const by1 = by1Arr[i];
      if (bx0 === x0 && by0 === y0 && bx1 === x1 && by1 === y1) continue;
      const dx = bx1 < x0 ? (x0 - bx1) : (bx0 > x1 ? (bx0 - x1) : 0);
      const dy = by1 < y0 ? (y0 - by1) : (by0 > y1 ? (by0 - y1) : 0);
      const d2 = dx * dx + dy * dy;
      if (d2 < minD2) {
        minD2 = d2;
        if (minD2 === 0) break;
      }
    }

    let nearRoad = false;
    const roadG = this.roadGrid;
    if (roadG) {
      for (let r = 1; r <= 3 && !nearRoad; r++) {
        const rx0 = x0 - r;
        const rx1 = x1 + r;
        const ry0 = y0 - r;
        const ry1 = y1 + r;
        const cx0 = rx0 < 0 ? 0 : rx0;
        const cx1 = rx1 >= W ? W - 1 : rx1;
        if (ry0 >= 0) {
          const off = ry0 * W;
          for (let x = cx0; x <= cx1; x++) {
            if (roadG[off + x] > 0) { nearRoad = true; break; }
          }
        }
        if (!nearRoad && ry1 < H) {
          const off = ry1 * W;
          for (let x = cx0; x <= cx1; x++) {
            if (roadG[off + x] > 0) { nearRoad = true; break; }
          }
        }
        if (!nearRoad) {
          const cy0 = ry0 < 0 ? 0 : (ry0 + 1);
          const cy1 = ry1 >= H ? H - 1 : (ry1 - 1);
          if (rx0 >= 0) {
            for (let y = cy0; y <= cy1; y++) {
              if (roadG[y * W + rx0] > 0) { nearRoad = true; break; }
            }
          }
          if (!nearRoad && rx1 < W) {
            for (let y = cy0; y <= cy1; y++) {
              if (roadG[y * W + rx1] > 0) { nearRoad = true; break; }
            }
          }
        }
      }
    }

    let bonus = 0;
    if (minD2 >= 16) bonus += 22;
    else if (minD2 >= 9) bonus += 18;
    else if (minD2 >= 4) bonus += 11;
    else if (minD2 >= 1) bonus -= 6;
    else bonus -= 18;
    if (nearRoad) bonus += 6;
    // Deterministic spatial hash tie-breaker (0.0..3.0) eliminates top-left scan order bias
    bonus += ((((x0 * 73856093) ^ (y0 * 19349663)) >>> 0) % 16) * 0.2;
    return bonus;
  },

  // v2.9.6: Zero-alloc leaf pruning of orphaned dead-end road stubs after structure demolition/salvage
  pruneDeadEndRoadsNear(cx, cy, radius = 14) {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const xMin = Math.max(1, (cx | 0) - radius);
    const xMax = Math.min(W - 2, (cx | 0) + radius);
    const yMin = Math.max(1, (cy | 0) - radius);
    const yMax = Math.min(H - 2, (cy | 0) + radius);
    const rg = this.roadGrid;
    const seg = this.structureEstateGrid;
    const rmg = this.roomGrid;

    const isRoad = (x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const t = this.grid[y][x];
      if (!t) return false;
      return Boolean((rg && rg[y * W + x] > 0) || t.type === T.COBBLE_ROAD || t.type === T.PACKED_ROAD || t.isRoadDirt);
    };

    const isAnchorTile = (x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const idx = y * W + x;
      const t = this.grid[y][x];
      if (!t) return false;
      if ((seg && seg[idx] > 0) || (rmg && rmg[idx] > 0)) return true;
      if (t.industrialWorkshopId > 0 || t.playerPropId > 0 || t.arenaId > 0) return true;
      const tp = t.type;
      if (!tp) return false;
      if (tp.isStorage || Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp)) return true;
      if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE || tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H || tp === T.FISHING_DOCK) return true;
      return false;
    };

    let totalPruned = 0;
    for (let pass = 0; pass < 24; pass++) {
      let prunedThisPass = 0;
      for (let y = yMin; y <= yMax; y++) {
        const off = y * W;
        for (let x = xMin; x <= xMax; x++) {
          if (!isRoad(x, y)) continue;
          // Never prune player-placed packed roads (they stay permanent until cleared/demolished)
          if (this.grid[y][x].type === T.PACKED_ROAD) continue;
          // Keep road tiles belonging to thoroughfares / junctions (>= 2 orthogonal road neighbors)
          let roadDeg = 0;
          if (isRoad(x + 1, y)) roadDeg++;
          if (isRoad(x - 1, y)) roadDeg++;
          if (isRoad(x, y + 1)) roadDeg++;
          if (isRoad(x, y - 1)) roadDeg++;
          if (roadDeg >= 2) continue;

          // Keep stub if anchored within Chebyshev <= 2 of an active building, bridge, dock, prop, arena, or civic zone
          let anchored = false;
          const ayMin = Math.max(0, y - 2);
          const ayMax = Math.min(H - 1, y + 2);
          const axMin = Math.max(0, x - 2);
          const axMax = Math.min(W - 1, x + 2);
          for (let ay = ayMin; ay <= ayMax && !anchored; ay++) {
            for (let ax = axMin; ax <= axMax; ax++) {
              if (isAnchorTile(ax, ay)) { anchored = true; break; }
            }
          }
          if (!anchored && this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(x, y, '', 1, 1, 1, 1, 1, true)) {
            anchored = true;
          }
          if (anchored) continue;

          const idx = off + x;
          const t = this.grid[y][x];
          if (rg && rg[idx] > 0) {
            if (rg[idx] === 1 && this.stats) this.stats.dirtPaths = Math.max(0, (this.stats.dirtPaths || 0) - 1);
            else if (rg[idx] === 2 && this.stats) this.stats.cobbleRoads = Math.max(0, (this.stats.cobbleRoads || 0) - 1);
            rg[idx] = 0;
          }
          t.isRoadDirt = false;
          t.traffic = 0;
          if (t.type === T.COBBLE_ROAD) {
            this.setTile(x, y, T.DIRT, null, null, true);
          } else if (this.markTerrainDirtyRect) {
            this.markTerrainDirtyRect(x, y, x, y, false, 2);
          }
          prunedThisPass++;
          totalPruned++;
        }
      }
      if (prunedThisPass === 0) break;
    }
    return totalPruned;
  }
  });
})();
