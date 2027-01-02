window.Sim = window.Sim || {};
// Sim.World prototype module: Player Placeables, Arenas, Seasonal Decor, Fishing, Market Day, Zoning, Smart Clear & Industrial Quarter
(() => {
  const IMPULSE_TRINKETS = Object.freeze([
    Object.freeze({ name: 'Imported Spices', cost: 3, psyche: 8, fun: 10 }),
    Object.freeze({ name: 'Dyed Ribbons', cost: 2, psyche: 6, fun: 9 }),
    Object.freeze({ name: 'Spiced Sweetmeats', cost: 4, psyche: 9, fun: 12 }),
    Object.freeze({ name: 'Pocket Whetstone', cost: 5, psyche: 10, fun: 8 })
  ]);
  const MERCHANT_DEAL_BARKS = Object.freeze([
    'Pleasure doing business!',
    'Finest wares in the valley!',
    'A sharp eye for quality!',
    'Good trade—tell your neighbors!'
  ]);
  const BARTER_GOODS = Object.freeze([
    Object.freeze({ key: 'curedLeather', minQty: 1, coins: 4, label: 'cured leather' }),
    Object.freeze({ key: 'ingot', minQty: 1, coins: 4, label: 'iron ingot' }),
    Object.freeze({ key: 'rawHide', minQty: 1, coins: 3, label: 'raw hide' }),
    Object.freeze({ key: 'rawFish', minQty: 1, coins: 2, label: 'fresh fish' }),
    Object.freeze({ key: 'herbs', minQty: 1, coins: 3, label: 'wild herbs' }),
    Object.freeze({ key: 'smokedFish', minQty: 2, coins: 3, label: 'smoked fish' }),
    Object.freeze({ key: 'smokedMeat', minQty: 2, coins: 3, label: 'smoked meat' }),
    Object.freeze({ key: 'berries', minQty: 2, coins: 2, label: 'wild berries' }),
    Object.freeze({ key: 'wood', minQty: 3, coins: 2, label: 'firewood' })
  ]);

  Object.assign(Sim.World.prototype, {
  getPlaceableDef(kind) {
    const list = Sim.CONFIG && Sim.CONFIG.PLACEABLES;
    if (!Array.isArray(list)) return null;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === kind) return list[i];
    }
    return null;
  },

  getPlayerPropAt(tx, ty) {
    if (!this.inBounds(tx, ty) || !this.playerProps || this.playerProps.length === 0) return null;
    const pid = (this.grid[ty][tx] && this.grid[ty][tx].playerPropId) || 0;
    if (pid > 0) {
      for (let i = 0; i < this.playerProps.length; i++) {
        if (this.playerProps[i].id === pid) return this.playerProps[i];
      }
    }
    for (let i = 0; i < this.playerProps.length; i++) {
      const p = this.playerProps[i];
      if (tx >= p.x0 && tx < p.x0 + p.w && ty >= p.y0 && ty < p.y0 + p.h) return p;
    }
    return null;
  },

  countPlayerPropsByKind(kind) {
    if (!kind || !this.playerProps || this.playerProps.length === 0) return 0;
    let count = 0;
    for (let i = 0; i < this.playerProps.length; i++) {
      if (this.playerProps[i] && this.playerProps[i].kind === kind) count++;
    }
    return count;
  },

  recomputeFunAuraGrid() {
    if (!this.funAuraGrid) return;
    const W = this.w;
    const H = this.h;
    const grid = this.funAuraGrid;
    grid.fill(0);
    const props = this.playerProps || [];
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (!p) continue;
      const def = this.getPlaceableDef(p.kind);
      const baseAura = (def && def.funAura) || p.funAura || 0;
      const rad = ((def && def.funRadius) || p.funRadius || 4) + 1;
      if (baseAura <= 0 || rad <= 0) {
        p.auraMult = 0;
        continue;
      }
      const cx = p.x0 + (p.w >> 1);
      const cy = p.y0 + (p.h >> 1);
      let sameNearby = 0;
      for (let j = 0; j < i; j++) {
        const o = props[j];
        if (!o || o.kind !== p.kind) continue;
        const ocx = o.x0 + (o.w >> 1);
        const ocy = o.y0 + (o.h >> 1);
        if (Math.max(Math.abs(cx - ocx), Math.abs(cy - ocy)) <= 6) {
          sameNearby++;
        }
      }
      const mult = sameNearby === 0 ? 1.0 : (sameNearby === 1 ? 0.35 : 0.0);
      p.auraMult = mult;
      if (mult <= 0) continue;
      const yMin = Math.max(0, cy - rad);
      const yMax = Math.min(H - 1, cy + rad);
      const xMin = Math.max(0, cx - rad);
      const xMax = Math.min(W - 1, cx + rad);
      for (let y = yMin; y <= yMax; y++) {
        const rOff = y * W;
        const dy = Math.abs(y - cy);
        for (let x = xMin; x <= xMax; x++) {
          const d = Math.max(Math.abs(x - cx), dy);
          const falloff = 1.0 - (d / (rad + 1)) * 0.55;
          const add = Math.round(baseAura * mult * falloff);
          if (add > 0) {
            const idx = rOff + x;
            const nextV = grid[idx] + add;
            grid[idx] = nextV > 100 ? 100 : nextV;
          }
        }
      }
    }
    const decors = this.seasonalDecor || [];
    const sdMap = Sim.CONFIG && Sim.CONFIG.SEASONAL_DECOR;
    for (let i = 0; i < decors.length; i++) {
      const dec = decors[i];
      if (!dec || dec.season !== this.season) {
        if (dec) dec.auraMult = 0;
        continue;
      }
      const def = sdMap ? sdMap[dec.kind] : null;
      const baseAura = (def && def.funAura) || dec.funAura || 0;
      const rad = ((def && def.funRadius) || dec.funRadius || 4) + 1;
      if (baseAura <= 0 || rad <= 0) { dec.auraMult = 0; continue; }
      let sameNearby = 0;
      for (let j = 0; j < i; j++) {
        const o = decors[j];
        if (!o || o.season !== this.season || o.kind !== dec.kind) continue;
        if (Math.max(Math.abs(dec.x - o.x), Math.abs(dec.y - o.y)) <= 6) sameNearby++;
      }
      const mult = sameNearby === 0 ? 1.0 : (sameNearby === 1 ? 0.35 : 0.0);
      dec.auraMult = mult;
      if (mult <= 0) continue;
      const yMin = Math.max(0, dec.y - rad);
      const yMax = Math.min(H - 1, dec.y + rad);
      const xMin = Math.max(0, dec.x - rad);
      const xMax = Math.min(W - 1, dec.x + rad);
      for (let y = yMin; y <= yMax; y++) {
        const rOff = y * W;
        const dy = Math.abs(y - dec.y);
        for (let x = xMin; x <= xMax; x++) {
          const d = Math.max(Math.abs(x - dec.x), dy);
          const falloff = 1.0 - (d / (rad + 1)) * 0.55;
          const add = Math.round(baseAura * mult * falloff);
          if (add > 0) {
            const idx = rOff + x;
            const nextV = grid[idx] + add;
            grid[idx] = nextV > 100 ? 100 : nextV;
          }
        }
      }
    }
    if (this.marketDay && this.marketDay.active && this.marketDay.phase === 'open' &&
        this.inBounds(this.marketDay.stallX, this.marketDay.stallY)) {
      const sx = this.marketDay.stallX;
      const sy = this.marketDay.stallY;
      const rad = 5;
      const yMin = Math.max(0, sy - rad);
      const yMax = Math.min(this.h - 1, sy + rad);
      const xMin = Math.max(0, sx - rad);
      const xMax = Math.min(this.w - 1, sx + rad);
      for (let y = yMin; y <= yMax; y++) {
        const rOff = y * W;
        const dy = Math.abs(y - sy);
        for (let x = xMin; x <= xMax; x++) {
          const d = Math.max(Math.abs(x - sx), dy);
          const add = Math.round(10 * (1.0 - (d / (rad + 1)) * 0.50));
          if (add > 0) {
            const idx = rOff + x;
            const nextV = grid[idx] + add;
            grid[idx] = nextV > 100 ? 100 : nextV;
          }
        }
      }
    }
    this.funAuraDirty = false;
  },

  isDoorwayThresholdTile(tx, ty) {
    if (!this.inBounds(tx, ty)) return false;
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (let i = 0; i < 4; i++) {
      const nx = tx + dirs[i][0];
      const ny = ty + dirs[i][1];
      if (!this.inBounds(nx, ny)) continue;
      const nt = this.grid[ny][nx];
      if (!nt || !nt.type) continue;
      const tp = nt.type;
      // Explicitly exclude fencing gates and decor/props
      if (tp === T.WOOD_GATE || tp.isWoodGate) continue;
      const isLiveDoor = (tp === T.WOOD_DOOR || tp === T.IRON_DOOR || tp === T.CELL_DOOR);
      if (isLiveDoor) {
        const nIdx = ny * W + nx;
        const isDeadRuinDoor = Boolean(
          this.ruinEstateGrid && this.ruinEstateGrid[nIdx] > 0 &&
          (!this.structureEstateGrid || this.structureEstateGrid[nIdx] === 0) &&
          !(nt.doorRoomId > 0) && !(nt.doorRoomIdB > 0)
        );
        if (!isDeadRuinDoor) return true;
      } else if (tp === T.LOFT_STAIRS && nt.isIndoors && nt.roomId > 0) {
        return true;
      }
    }
    return false;
  },

  isTileWalkableForParticipant(tx, ty, ignorePropId = 0, allowIndoorTavern = false) {
    if (tx < 1 || ty < 1 || tx >= this.w - 1 || ty >= this.h - 1) return false;
    const T = Sim.CONFIG.TILES;
    const idx = ty * this.w + tx;
    const t = this.grid[ty][tx];
    if (!t || t.onFire) return false;
    const tp = t.type;
    if (!tp || tp === T.WATER || tp === T.CLIFF || this.isWallTile(tp) || this.isAnyDoorTile(tp) ||
        tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
        tp === T.TREE || tp === T.IRONWOOD_TREE ||
        tp === T.STONE_NODE || tp === T.IRON_ORE || tp === T.GRANITE_NODE) {
      return false;
    }
    const ownHere = ignorePropId > 0 && t.playerPropId === ignorePropId;
    if (!ownHere && (!tp.walkable || t.playerPropId > 0 || tp.isPlayerPlaceable)) return false;
    const isInd = Boolean(t.isIndoors || (this.roomGrid && this.roomGrid[idx] > 0));
    if (allowIndoorTavern && isInd) {
      return Boolean(this.isInsideTavern && this.isInsideTavern(tx, ty) && tp.walkable);
    }
    if (isInd || (this.structureEstateGrid && this.structureEstateGrid[idx] > 0)) return false;
    return true;
  },

  isArcheryLaneTileClear(tx, ty, ignorePropId = 0) {
    if (tx < 1 || ty < 1 || tx >= this.w - 1 || ty >= this.h - 1) return false;
    const T = Sim.CONFIG.TILES;
    const idx = ty * this.w + tx;
    const t = this.grid[ty][tx];
    if (!t || t.onFire || t.isIndoors) return false;
    if ((this.roomGrid && this.roomGrid[idx] > 0) ||
        (this.structureEstateGrid && this.structureEstateGrid[idx] > 0)) return false;
    const tp = t.type;
    if (!tp || tp === T.CLIFF || this.isWallTile(tp) || this.isAnyDoorTile(tp) ||
        tp === T.TREE || tp === T.IRONWOOD_TREE || tp === T.BERRY_BUSH || tp === T.HERB_PATCH ||
        tp === T.STONE_NODE || tp === T.IRON_ORE || tp === T.GRANITE_NODE ||
        tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK) {
      return false;
    }
    const ownHere = ignorePropId > 0 && t.playerPropId === ignorePropId;
    if (!ownHere && (!tp.walkable || t.playerPropId > 0 || tp.isPlayerPlaceable)) {
      if (tp !== T.WATER) return false;
    }
    return true;
  },

  isArcheryStanceTileClear(tx, ty, ignorePropId = 0) {
    if (!this.isTileWalkableForParticipant(tx, ty, ignorePropId, false)) return false;
    const T = Sim.CONFIG.TILES;
    const tp = this.grid[ty][tx].type;
    if (tp === T.BERRY_BUSH || tp === T.HERB_PATCH) return false;
    if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(tx, ty)) return false;
    return true;
  },

  getEffectivePlaceableCost(kind) {
    const def = this.getPlaceableDef(kind);
    if (!def) return 0;
    if ((kind === 'arena' || kind === 'pillory') && (this.frontierGroundsVoucher || 0) > 0) {
      return 0;
    }
    return def.cost || 0;
  },

  getPlaceableBlockReason(kind, x0, y0, npcs = null, opts = null) {
    const def = this.getPlaceableDef(kind);
    if (!def) return 'Unknown prop';
    const freeMove = Boolean(opts && opts.freeMove);
    const ignorePropId = (opts && opts.ignorePropId) ? (opts.ignorePropId | 0) : 0;
    if (!freeMove && def.requiresUnlockFlag && !this[def.requiresUnlockFlag]) {
      return 'Locked (requires Special Guest)';
    }
    if (!freeMove) {
      if (def.maxCount) {
        const cur = this.countPlayerPropsByKind(kind);
        if (cur >= def.maxCount) return `Limit reached (${cur}/${def.maxCount})`;
      }
      const effCost = this.getEffectivePlaceableCost(kind);
      const marks = this.civicMarks || 0;
      if (marks < effCost) return `Need ${effCost} Marks`;
    }
    const w = def.w || 1;
    const h = def.h || 1;
    if (x0 < 2 || y0 < 2 || x0 + w > this.w - 2 || y0 + h > this.h - 2) {
      return 'Blocked (near map edge)';
    }
    if (this.isTileUnlocked) {
      for (let py = y0; py < y0 + h; py++) {
        for (let px = x0; px < x0 + w; px++) {
          if (!this.isTileUnlocked(px, py)) return 'Outside unlocked Frontier';
        }
      }
    }
    const T = Sim.CONFIG.TILES;
    const isNearWallDecor = (kind === 'flower_trough' || kind === 'carved_lantern' || kind === 'founders_statue' || def.category === 'decor');
    if (isNearWallDecor) {
      const idx = y0 * this.w + x0;
      const t = this.grid[y0][x0];
      const ownHere = ignorePropId > 0 && t && t.playerPropId === ignorePropId;
      if (!t || t.onFire || t.isIndoors ||
          (this.roomGrid && this.roomGrid[idx] > 0) ||
          (this.structureEstateGrid && this.structureEstateGrid[idx] > 0)) {
        return 'Blocked (inside structure)';
      }
      if (!ownHere && (t.playerPropId > 0 || (t.type && t.type.isPlayerPlaceable))) {
        return 'Blocked (tile occupied)';
      }
      if (t.type === T.COBBLE_ROAD || (this.roadGrid && this.roadGrid[idx] === 2)) {
        return 'Blocked (on paved road)';
      }
      if (!ownHere && t.type !== T.GRASS && t.type !== T.DIRT && t.type !== T.ASH) {
        return 'Blocked (needs open ground)';
      }
      const tileDef = def.tileKey ? T[def.tileKey] : null;
      const isWalkableGround = (kind === 'player_road' || Boolean(tileDef && tileDef.isPlayerRoad));
      const isBlockingProp = Boolean(!isWalkableGround && ((tileDef && (!tileDef.walkable || tileDef.blocksMovement)) || def.walkable === false || def.blocksMovement));
      if (isBlockingProp && this.isDoorwayThresholdTile(x0, y0)) return 'Blocked (doorway entrance)';
      if (isBlockingProp && this.isBridgeApproachTile && this.isBridgeApproachTile(x0, y0)) return 'Blocked (bridge approach)';
      if (this.overlapsAnyPlannedProject && this.overlapsAnyPlannedProject(x0, y0, 1, 1, 0, null, npcs)) {
        return 'Blocked (planned building)';
      }
      if (this.isTileInCemeteryZone && this.isTileInCemeteryZone(x0, y0, false)) return 'Blocked (cemetery)';
      if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(x0, y0)) {
        return 'Blocked (crime scene)';
      }
      return '';
    }
    let allInsideTavern = Boolean(def.allowTavernIndoor && this.isInsideTavern);
    if (allInsideTavern) {
      for (let dy = 0; dy < h && allInsideTavern; dy++) {
        for (let dx = 0; dx < w; dx++) {
          if (!this.isInsideTavern(x0 + dx, y0 + dy)) {
            allInsideTavern = false;
            break;
          }
        }
      }
    }
    if (allInsideTavern) {
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const t = this.grid[y0 + dy][x0 + dx];
          const ownHere = ignorePropId > 0 && t && t.playerPropId === ignorePropId;
          if (!t || t.onFire || (!ownHere && t.playerPropId > 0)) return 'Blocked (tile occupied)';
          if (!ownHere && t.type !== T.WOOD_FLOOR && t.type !== T.STONE_FLOOR) return 'Blocked (needs Tavern floor)';
          if (this.isDoorwayThresholdTile && this.isDoorwayThresholdTile(x0 + dx, y0 + dy)) return 'Blocked (doorway entrance)';
        }
      }
      if (kind === 'dice_table') {
        const hasOpenSide =
          this.isTileWalkableForParticipant(x0, y0 - 1, ignorePropId, true) ||
          this.isTileWalkableForParticipant(x0, y0 + 1, ignorePropId, true) ||
          this.isTileWalkableForParticipant(x0 - 1, y0, ignorePropId, true) ||
          this.isTileWalkableForParticipant(x0 + 1, y0, ignorePropId, true);
        if (!hasOpenSide) return 'Blocked (no open side for players)';
      } else if (kind === 'bard_stage') {
        const frontLeftOk = this.isTileWalkableForParticipant(x0, y0 + 1, ignorePropId, true);
        const frontRightOk = this.isTileWalkableForParticipant(x0 + 1, y0 + 1, ignorePropId, true);
        if (!frontLeftOk && !frontRightOk) return 'Blocked (needs open front for audience)';
      }
      return '';
    }
    if (!this.isFootprintClear(x0, y0, w, h, { alleyPad: 0, allowTreesAndBushes: false, npcs, ignorePropId })) {
      return def.allowTavernIndoor ? 'Blocked (open ground or Tavern)' : 'Blocked (needs open ground)';
    }
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = x0 + dx;
        const ty = y0 + dy;
        const idx = ty * this.w + tx;
        const t = this.grid[ty][tx];
        const ownHere = ignorePropId > 0 && t && t.playerPropId === ignorePropId;
        if (!t || (!ownHere && t.playerPropId > 0)) return 'Blocked (tile occupied)';
        if (!ownHere && t.type !== T.GRASS && t.type !== T.DIRT && t.type !== T.ASH) {
          return def.allowTavernIndoor ? 'Blocked (open ground or Tavern)' : 'Blocked (needs open ground)';
        }
        if (this.roadGrid && this.roadGrid[idx] > 0) return 'Blocked (on road)';
        if (this.roomGrid && this.roomGrid[idx] > 0) return 'Blocked (indoors)';
        if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) return 'Blocked (estate footprint)';
        if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(tx, ty)) return 'Blocked (crime scene)';
      }
    }
    if (kind === 'dice_table' || kind === 'hnefatafl_table' || kind === 'quoits_pit' ||
        kind === 'story_firepit' || kind === 'sparring_dummy' || kind === 'maypole') {
      const hasOpenSide =
        this.isTileWalkableForParticipant(x0, y0 - 1, ignorePropId, false) ||
        this.isTileWalkableForParticipant(x0, y0 + 1, ignorePropId, false) ||
        this.isTileWalkableForParticipant(x0 - 1, y0, ignorePropId, false) ||
        this.isTileWalkableForParticipant(x0 + 1, y0, ignorePropId, false);
      if (!hasOpenSide) return 'Blocked (no open side for participants)';
    } else if (kind === 'archery_butt') {
      if (!this.isArcheryLaneTileClear(x0, y0 + 2, ignorePropId)) {
        return 'Blocked (archery lane obstructed)';
      }
      if (!this.isArcheryStanceTileClear(x0, y0 + 3, ignorePropId)) {
        return 'Blocked (archer stance obstructed)';
      }
    } else if (kind === 'bard_stage') {
      const frontLeftOk = this.isTileWalkableForParticipant(x0, y0 + 1, ignorePropId, false);
      const frontRightOk = this.isTileWalkableForParticipant(x0 + 1, y0 + 1, ignorePropId, false);
      if (!frontLeftOk && !frontRightOk) {
        return 'Blocked (needs open front for audience)';
      }
    }
    return '';
  },

  canPlacePlayerProp(kind, x0, y0, npcs = null) {
    return this.getPlaceableBlockReason(kind, x0, y0, npcs) === '';
  },

  // v3.4.0: Gapless Bresenham drag-painting for player_road (silently skips invalid/blocked tiles)
  paintRoadStroke(x0, y0, x1, y1, npcs = null, log = null) {
    const pts = Sim.getBresenhamLineTiles ? Sim.getBresenhamLineTiles(x0, y0, x1, y1) : [{ x: x1, y: y1 }];
    let placedCount = 0;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (!this.inBounds(pt.x, pt.y)) continue;
      if (this.placePlayerProp('player_road', pt.x, pt.y, npcs, log)) {
        placedCount++;
      }
    }
    return placedCount;
  },

  // Batch orthogonal line-drag commit for Roads & Fences (skips invalid/over-budget tiles, emits 1 summary log)
  commitPlaceableLine(kind, startX, startY, endX, endY, primaryAxis = '', npcs = null, log = null) {
    const def = this.getPlaceableDef ? this.getPlaceableDef(kind) : null;
    if (!def) return { placedCount: 0, skippedCount: 0, spentMarks: 0, lastPlaced: null };
    const pts = Sim.computeDragLineTiles
      ? Sim.computeDragLineTiles(startX, startY, endX, endY, primaryAxis)
      : [{ x: endX | 0, y: endY | 0 }];
    const roster = npcs || this._npcsRef || [];
    let placedCount = 0;
    let skippedCount = 0;
    let spentMarks = 0;
    let lastPlaced = null;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (!this.inBounds(pt.x, pt.y)) {
        skippedCount++;
        continue;
      }
      const effCost = this.getEffectivePlaceableCost ? this.getEffectivePlaceableCost(kind) : (def.cost || 0);
      if ((this.civicMarks || 0) < effCost) {
        skippedCount++;
        continue;
      }
      const placed = this.placePlayerProp(kind, pt.x, pt.y, roster, null);
      if (placed) {
        placedCount++;
        spentMarks += effCost;
        lastPlaced = placed;
      } else {
        skippedCount++;
      }
    }
    const emitLog = typeof log === 'function' ? log : this.log;
    if (placedCount > 0 && emitLog) {
      const costNote = spentMarks > 0 ? ` (-${spentMarks} Marks)` : '';
      const skipNote = skippedCount > 0 ? `, ${skippedCount} skipped` : '';
      const label = placedCount === 1 ? def.name : `${placedCount}× ${def.name}`;
      emitLog(`Placed ${label} from (${startX | 0},${startY | 0}) to (${endX | 0},${endY | 0})${costNote}${skipNote}.`, 'build', {
        pos: [lastPlaced ? lastPlaced.cx : (endX | 0), lastPlaced ? lastPlaced.cy : (endY | 0)]
      });
    }
    return { placedCount, skippedCount, spentMarks, lastPlaced };
  },

  // Strict scope: ONLY cosmetic decor props & fences/gates — NEVER roads, houses, walls, terrain, or civic structures
  isRemovableDecorProp(prop) {
    if (!prop || !prop.kind || prop.kind === 'player_road') return false;
    const def = this.getPlaceableDef ? this.getPlaceableDef(prop.kind) : null;
    return Boolean(def && def.category === 'decor');
  },

  getRemovableDecorInRect(x0, y0, x1, y1, outBuf = null) {
    const out = Array.isArray(outBuf) ? outBuf : [];
    out.length = 0;
    if (!this.playerProps || this.playerProps.length === 0) return out;
    const minX = Math.min(x0 | 0, x1 | 0);
    const maxX = Math.max(x0 | 0, x1 | 0);
    const minY = Math.min(y0 | 0, y1 | 0);
    const maxY = Math.max(y0 | 0, y1 | 0);
    for (let i = 0; i < this.playerProps.length; i++) {
      const p = this.playerProps[i];
      if (!this.isRemovableDecorProp(p)) continue;
      const px1 = p.x0 + (p.w || 1) - 1;
      const py1 = p.y0 + (p.h || 1) - 1;
      if (px1 < minX || p.x0 > maxX || py1 < minY || p.y0 > maxY) continue;
      out.push(p);
    }
    return out;
  },

  removeDecorInRect(x0, y0, x1, y1, npcs = null, log = null) {
    const targets = this.getRemovableDecorInRect(x0, y0, x1, y1);
    if (targets.length === 0) return { removedCount: 0, totalRefund: 0 };
    const roster = npcs || this._npcsRef || [];
    let removedCount = 0;
    let totalRefund = 0;
    for (let i = 0; i < targets.length; i++) {
      const p = targets[i];
      const marksBefore = this.civicMarks || 0;
      if (this.getPlayerPropAt(p.x0, p.y0) === p) {
        const refund = this.demolishPlayerPropAt(p.x0, p.y0, roster, null);
        removedCount++;
        totalRefund += Math.max(0, (this.civicMarks || 0) - marksBefore, refund || 0);
      }
    }
    const emitLog = typeof log === 'function' ? log : this.log;
    if (removedCount > 0 && emitLog) {
      const cx = Math.round(((x0 | 0) + (x1 | 0)) * 0.5);
      const cy = Math.round(((y0 | 0) + (y1 | 0)) * 0.5);
      const refundNote = totalRefund > 0 ? ` (+${totalRefund} Marks refunded)` : '';
      emitLog(`Removed ${removedCount} decor/fence ${removedCount === 1 ? 'piece' : 'pieces'} in (${Math.min(x0 | 0, x1 | 0)},${Math.min(y0 | 0, y1 | 0)})–(${Math.max(x0 | 0, x1 | 0)},${Math.max(y0 | 0, y1 | 0)})${refundNote}.`, 'build', { pos: [cx, cy] });
    }
    return { removedCount, totalRefund };
  },

  getPlayerPropById(propId) {
    if (!propId || !this.playerProps) return null;
    for (let i = 0; i < this.playerProps.length; i++) {
      const p = this.playerProps[i];
      if (p && p.id === propId) return p;
    }
    return null;
  },

  getPlayerPropMoveBlockReason(propOrId, npcs = null) {
    const prop = (typeof propOrId === 'number') ? this.getPlayerPropById(propOrId) : propOrId;
    if (!prop) return 'Only player-placed civic props can be moved';
    const roster = npcs || this._npcsRef || [];
    if (prop.kind === 'pillory' && this.getPilloryOccupant && this.getPilloryOccupant(prop.x0, prop.y0, roster)) {
      return 'Wait until current Stocks sentence finishes';
    }
    if (prop.kind === 'arena' && this.activeArenaBout && this.activeArenaBout.arenaId === prop.id) {
      return 'Wait until current Arena bout concludes';
    }
    return '';
  },

  getRelocateBlockReason(propOrId, newX0, newY0, npcs = null) {
    const prop = (typeof propOrId === 'number') ? this.getPlayerPropById(propOrId) : propOrId;
    const moveBlk = this.getPlayerPropMoveBlockReason(prop, npcs);
    if (moveBlk) return moveBlk;
    if (newX0 === prop.x0 && newY0 === prop.y0) return '';
    return this.getPlaceableBlockReason(prop.kind, newX0, newY0, npcs, { ignorePropId: prop.id, freeMove: true });
  },

  relocatePlayerProp(propOrId, newX0, newY0, npcs = null, log = null) {
    const prop = (typeof propOrId === 'number') ? this.getPlayerPropById(propOrId) : propOrId;
    const roster = npcs || this._npcsRef || [];
    const blk = this.getRelocateBlockReason(prop, newX0, newY0, roster);
    if (blk) return { ok: false, reason: blk };
    if (newX0 === prop.x0 && newY0 === prop.y0) return { ok: true, prop, unchanged: true };

    const T = Sim.CONFIG.TILES;
    const def = this.getPlaceableDef(prop.kind);
    const oldX0 = prop.x0;
    const oldY0 = prop.y0;
    const w = prop.w || (def && def.w) || 1;
    const h = prop.h || (def && def.h) || 1;
    const oldX1 = oldX0 + w - 1;
    const oldY1 = oldY0 + h - 1;
    const isDestIndoorTavern = Boolean(def && def.allowTavernIndoor && this.isInsideTavern && this.isInsideTavern(newX0, newY0));
    const destPrevRoomId = (isDestIndoorTavern && this.inBounds(newX0, newY0)) ? this.grid[newY0][newX0].roomId : 0;

    const id = prop.id;
    const kind = prop.kind;
    // 1. Clear old footprint tiles & 3. Stamp new footprint tiles (guard against setTile destroyPlayerProp hook)
    this._mutatingPlayerProp = true;
    try {
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const ox = oldX0 + dx;
          const oy = oldY0 + dy;
          if (!this.inBounds(ox, oy)) continue;
          const prev = this.grid[oy][ox];
          const wasIndoors = Boolean(prev && prev.isIndoors);
          const prevRoomId = (prev && prev.roomId) || 0;
          this.setTile(ox, oy, wasIndoors ? T.WOOD_FLOOR : T.GRASS, null, null, true);
          const t = this.grid[oy][ox];
          t.playerPropId = 0;
          t.playerPropKind = '';
          t.isArcheryLane = false;
          t.isStageRight = false;
          t.arenaId = 0;
          t.arenaLocalX = 0;
          t.arenaLocalY = 0;
          if (wasIndoors) { t.isIndoors = true; t.roomId = prevRoomId; }
        }
      }

      // 2. Update prop record in-place (preserving id, placedDay, cost, name — 0 Marks charged!)
      prop.x0 = newX0;
      prop.y0 = newY0;
      prop.cx = newX0 + (w >> 1);
      prop.cy = newY0 + (h >> 1);

      // 3. Stamp new footprint tiles
      if (kind === 'bard_stage') {
        for (let dx = 0; dx < 2; dx++) {
          const prevRid = isDestIndoorTavern ? this.grid[newY0][newX0 + dx].roomId : 0;
          this.setTile(newX0 + dx, newY0, T.BARD_STAGE, null, null, true);
          const t = this.grid[newY0][newX0 + dx];
          t.playerPropId = id;
          t.playerPropKind = kind;
          t.isStageRight = (dx === 1);
          if (isDestIndoorTavern) {
            t.isIndoors = true;
            t.roomId = prevRid || destPrevRoomId;
          }
        }
      } else if (kind === 'archery_butt') {
        this.setTile(newX0, newY0, T.ARCHERY_BUTT, null, null, true);
        this.grid[newY0][newX0].playerPropId = id;
        this.grid[newY0][newX0].playerPropKind = kind;
        this.setTile(newX0, newY0 + 1, T.DIRT, null, null, true);
        this.grid[newY0 + 1][newX0].playerPropId = id;
        this.grid[newY0 + 1][newX0].playerPropKind = kind;
        this.grid[newY0 + 1][newX0].isArcheryLane = true;
      } else if (kind === 'arena') {
        for (let dy = 0; dy < 5; dy++) {
          for (let dx = 0; dx < 5; dx++) {
            const isCorner = (dx === 0 || dx === 4) && (dy === 0 || dy === 4);
            const tx = newX0 + dx;
            const ty = newY0 + dy;
            this.setTile(tx, ty, isCorner ? T.ARENA_POST : T.ARENA_SAND, null, null, true);
            const t = this.grid[ty][tx];
            t.playerPropId = id;
            t.playerPropKind = kind;
            t.arenaId = id;
            t.arenaLocalX = dx;
            t.arenaLocalY = dy;
          }
        }
        if (this.arenas) {
          let updated = false;
          for (let ai = 0; ai < this.arenas.length; ai++) {
            if (this.arenas[ai].id === id) {
              this.arenas[ai].x0 = newX0;
              this.arenas[ai].y0 = newY0;
              this.arenas[ai].cx = newX0 + 2;
              this.arenas[ai].cy = newY0 + 2;
              updated = true;
              break;
            }
          }
          if (!updated) this.arenas.push({ id, x0: newX0, y0: newY0, w: 5, h: 5, cx: newX0 + 2, cy: newY0 + 2 });
        }
      } else {
        const tileDef = T[def.tileKey];
        this.setTile(newX0, newY0, tileDef, null, null, true);
        const t = this.grid[newY0][newX0];
        t.playerPropId = id;
        t.playerPropKind = kind;
        if (isDestIndoorTavern) {
          t.isIndoors = true;
          t.roomId = destPrevRoomId;
        }
      }
    } finally {
      this._mutatingPlayerProp = false;
    }

    // 4. Gracefully reset NPCs heading to / interacting with old coordinates & nudge off newly solid tiles
    prop.activeUntilTick = 0;
    prop.activeMode = '';
    prop.activeNpcId = 0;
    prop.activeActorX = -1;
    prop.activeActorY = -1;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap) continue;
      if (n.entPropId === id) {
        n.entPropId = 0;
        n.entMode = '';
        n.entTicksLeft = 0;
        n._entMinEndMs = 0;
        n._entMaxEndMs = 0;
        n._entRewardGranted = false;
        n._entWaitTicks = 0;
        n._entDicePartnerId = 0;
      }
      if (n._funPropTargetId === id) {
        n._funPropTargetId = 0;
        n._funPropTargetKind = '';
        n._funPropWalkUntil = 0;
      }
      const inOld = n._targetX >= oldX0 && n._targetX <= oldX1 && n._targetY >= oldY0 && n._targetY <= oldY1;
      const jlOld = n.journeyLock && n.journeyLock.tx >= oldX0 && n.journeyLock.tx <= oldX1 && n.journeyLock.ty >= oldY0 && n.journeyLock.ty <= oldY1;
      const isJeerOld = n._actLockDomain === 'pillory_jeer' && n._actLockTx >= oldX0 && n._actLockTx <= oldX1 && n._actLockTy >= oldY0 && n._actLockTy <= oldY1;
      const nearOldAct = Math.max(Math.abs(n.x - oldX0), Math.abs(n.y - oldY0)) <= Math.max(w, h) + 2 &&
        /dice|lute|Bard Stage|Archery|Pillory|Stocks|Arena/i.test(n.action || '');
      if (inOld || jlOld || isJeerOld || nearOldAct) {
        if (inOld) { n._targetX = -1; n._targetY = -1; }
        if (jlOld) n.journeyLock = null;
        if (isJeerOld && n.clearActivityLock) n.clearActivityLock('pillory_jeer');
        if (nearOldAct || isJeerOld) n.action = 'Strolling valley paths';
      }
      if (this.inBounds(n.x, n.y)) {
        const curT = this.grid[n.y][n.x];
        if (curT && curT.playerPropId === id && !curT.type.walkable) {
          const dirs = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
          for (let d = 0; d < dirs.length; d++) {
            const nx = n.x + dirs[d][0];
            const ny = n.y + dirs[d][1];
            if (this.inBounds(nx, ny) && this.isTileWalkable(this.grid[ny][nx]) && !this.grid[ny][nx].onFire) {
              n.x = nx; n.y = ny; n.rx = nx; n.ry = ny;
              break;
            }
          }
        }
      }
    }

    // 5. Refresh aura, lighting, walkability & terrain caches immediately
    this.funAuraDirty = true;
    this.recomputeFunAuraGrid();
    this.lightDirty = true;
    if (this.recalculateLightGrid) this.recalculateLightGrid();
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(newX0, newY0, newX0 + (prop.w || 1) - 1, newY0 + (prop.h || 1) - 1, false, 3);
    else this.terrainDirty = true;
    this._landCompDirty = true;

    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog) {
      emitLog(`Moved ${prop.name} to (${newX0},${newY0}) (Free).`, 'build', { pos: [prop.cx, prop.cy] });
    }
    return { ok: true, prop };
  },

  placePlayerProp(kind, x0, y0, npcs = null, log = null) {
    const def = this.getPlaceableDef(kind);
    if (!def || !this.canPlacePlayerProp(kind, x0, y0, npcs)) return null;
    const T = Sim.CONFIG.TILES;
    const w = def.w || 1;
    const h = def.h || 1;
    const effCost = this.getEffectivePlaceableCost(kind);
    if (effCost === 0 && (kind === 'arena' || kind === 'pillory') && (this.frontierGroundsVoucher || 0) > 0) {
      this.frontierGroundsVoucher = 0;
    }
    if (this.clearAutoClearPropsInRect) {
      this.clearAutoClearPropsInRect(x0, y0, x0 + w - 1, y0 + h - 1);
    }
    this.civicMarks = Math.max(0, (this.civicMarks || 0) - effCost);
    const id = this._nextPlayerPropId++;
    const prop = {
      id,
      kind,
      name: def.name,
      x0,
      y0,
      w,
      h,
      cx: x0 + (w >> 1),
      cy: y0 + (h >> 1),
      cost: def.cost,
      funAura: def.funAura || 0,
      funRadius: def.funRadius || 4,
      auraMult: 1.0,
      placedDay: this.day || 1,
      useCount: 0,
      lastUsedTick: -1,
      activeUntilTick: 0,
      activeMode: '',
      activeNpcId: 0,
      activeActorX: -1,
      activeActorY: -1,
      activeStartTick: 0,
      tomatoCount: 0,
      spectatorCount: 0
    };
    if (!this.playerProps) this.playerProps = [];
    this.playerProps.push(prop);

    const isIndoorTavern = Boolean(def.allowTavernIndoor && this.isInsideTavern && this.isInsideTavern(x0, y0));
    this._mutatingPlayerProp = true;
    try {
      if (kind === 'bard_stage') {
        for (let dx = 0; dx < 2; dx++) {
          const prevRid = isIndoorTavern ? this.grid[y0][x0 + dx].roomId : 0;
          this.setTile(x0 + dx, y0, T.BARD_STAGE, null, null, true);
          const t = this.grid[y0][x0 + dx];
          t.playerPropId = id;
          t.playerPropKind = kind;
          t.isStageRight = (dx === 1);
          if (isIndoorTavern) {
            t.isIndoors = true;
            t.roomId = prevRid;
          }
        }
      } else if (kind === 'archery_butt') {
        this.setTile(x0, y0, T.ARCHERY_BUTT, null, null, true);
        this.grid[y0][x0].playerPropId = id;
        this.grid[y0][x0].playerPropKind = kind;
        this.setTile(x0, y0 + 1, T.DIRT, null, null, true);
        this.grid[y0 + 1][x0].playerPropId = id;
        this.grid[y0 + 1][x0].playerPropKind = kind;
        this.grid[y0 + 1][x0].isArcheryLane = true;
      } else if (kind === 'arena') {
        for (let dy = 0; dy < 5; dy++) {
          for (let dx = 0; dx < 5; dx++) {
            const isCorner = (dx === 0 || dx === 4) && (dy === 0 || dy === 4);
            const tx = x0 + dx;
            const ty = y0 + dy;
            this.setTile(tx, ty, isCorner ? T.ARENA_POST : T.ARENA_SAND, null, null, true);
            const t = this.grid[ty][tx];
            t.playerPropId = id;
            t.playerPropKind = kind;
            t.arenaId = id;
            t.arenaLocalX = dx;
            t.arenaLocalY = dy;
          }
        }
        if (!this.arenas) this.arenas = [];
        this.arenas.push({ id, x0, y0, w: 5, h: 5, cx: x0 + 2, cy: y0 + 2 });
      } else if (kind === 'player_road') {
        this.setTile(x0, y0, T.PACKED_ROAD, null, null, true);
        const t = this.grid[y0][x0];
        t.playerPropId = id;
        t.playerPropKind = kind;
        t.isRoadDirt = false;
        t.traffic = 0;
        if (this.roadGrid) this.roadGrid[y0 * this.w + x0] = 2;
        if (this.roadBuiltDayGrid && this.roadBuiltDayGrid[y0 * this.w + x0] === 0) {
          this.roadBuiltDayGrid[y0 * this.w + x0] = this.day || 1;
        }
        this._roadRev = (this._roadRev || 0) + 1;
        if (this.stats) {
          this.stats.playerRoadsPlaced = (this.stats.playerRoadsPlaced || 0) + 1;
          this.stats.cobbleRoads = (this.stats.cobbleRoads || 0) + 1;
        }
      } else {
        const tileDef = T[def.tileKey];
        const prevRoomId = isIndoorTavern ? this.grid[y0][x0].roomId : 0;
        this.setTile(x0, y0, tileDef, null, null, true);
        const t = this.grid[y0][x0];
        t.playerPropId = id;
        t.playerPropKind = kind;
        if (isIndoorTavern) {
          t.isIndoors = true;
          t.roomId = prevRoomId;
        }
      }
    } finally {
      this._mutatingPlayerProp = false;
    }

    this.funAuraDirty = true;
    this.recomputeFunAuraGrid();
    this.lightDirty = true;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x0, y0, x0 + w - 1, y0 + h - 1, false, 3);
    else this.terrainDirty = true;
    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog && kind !== 'player_road') {
      emitLog(`Placed ${def.name} at (${x0},${y0}) for ${def.cost} Civic Marks.`, 'build', { pos: [prop.cx, prop.cy] });
    }
    if (kind === 'player_road' && this.civicPetition && this.civicPetition.active &&
        this.civicPetition.id === 'lay_player_roads' && this.evaluateCivicPetition) {
      this.evaluateCivicPetition(npcs || this._npcsRef, emitLog);
    }
    return prop;
  },

  recordPassivePropAdmire(tx, ty) {
    const props = this.playerProps;
    if (!props || props.length === 0) return null;
    let best = null;
    let bestD = 999;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (!p) continue;
      if (p.kind !== 'flower_trough' && p.kind !== 'carved_lantern' && p.kind !== 'founders_statue') continue;
      const rad = (p.funRadius || 4) + 1;
      const d = Math.max(Math.abs(tx - p.x0), Math.abs(ty - p.y0));
      if (d <= rad && d < bestD) { bestD = d; best = p; }
    }
    if (!best) return null;
    best.useCount = (best.useCount || 0) + 1;
    best.lastUsedTick = this.tickCount;
    return best;
  },

  destroyPlayerProp(propOrId, opts = null) {
    const prop = (typeof propOrId === 'number') ? this.getPlayerPropById(propOrId) : propOrId;
    if (!prop) return false;
    const reason = (opts && opts.reason) || 'destroyed';
    const skipX = (opts && opts.skipX !== undefined) ? opts.skipX : -1;
    const skipY = (opts && opts.skipY !== undefined) ? opts.skipY : -1;
    const roster = (opts && opts.npcs) || this._npcsRef || [];
    const T = Sim.CONFIG.TILES;
    const propId = prop.id;
    const w = prop.w || 1;
    const h = prop.h || 1;

    // 1. Remove from playerProps registry immediately (prevents re-entry & updates counts)
    if (this.playerProps) {
      for (let i = this.playerProps.length - 1; i >= 0; i--) {
        if (this.playerProps[i] && this.playerProps[i].id === propId) {
          this.playerProps.splice(i, 1);
          break;
        }
      }
    }

    // 2. Clear active entertainment sessions & release Pillory/Arena references
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n) continue;
      if (n.entPropId === propId) {
        n.entPropId = 0;
        n.entMode = '';
        n.entTicksLeft = 0;
        n._entMinEndMs = 0;
        n._entMaxEndMs = 0;
        n._entRewardGranted = false;
        n._entWaitTicks = 0;
        n._entDicePartnerId = 0;
      }
      if (n._funPropTargetId === propId) {
        n._funPropTargetId = 0;
        n._funPropTargetKind = '';
        n._funPropWalkUntil = 0;
      }
    }
    if (prop.kind === 'pillory' && this.releaseFromPillory) {
      for (let i = 0; i < roster.length; i++) {
        const n = roster[i];
        if (n && n.alive && n.inPillory && n.pilloryX === prop.x0 && n.pilloryY === prop.y0) {
          this.releaseFromPillory(n, reason === 'fire' ? 'pillory_burned' : 'pillory_destroyed', roster, (opts && opts.log) || this.log);
        }
      }
    }
    if (prop.kind === 'arena') {
      if (this.activeArenaBout && this.activeArenaBout.arenaId === propId) {
        const bout = this.activeArenaBout;
        for (let i = 0; i < roster.length; i++) {
          const n = roster[i];
          if (n && n.inArenaBoutId === bout.id) n.inArenaBoutId = 0;
        }
        this.activeArenaBout = null;
      }
      if (this.arenas) {
        for (let ai = this.arenas.length - 1; ai >= 0; ai--) {
          if (this.arenas[ai] && this.arenas[ai].id === propId) this.arenas.splice(ai, 1);
        }
      }
    }

    // 3. Clear remaining footprint metadata & surviving multi-tile prop cells
    this._mutatingPlayerProp = true;
    try {
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const tx = prop.x0 + dx;
          const ty = prop.y0 + dy;
          if (!this.inBounds(tx, ty)) continue;
          const cur = this.grid[ty][tx];
          if (!cur) continue;
          if (tx === skipX && ty === skipY) {
            cur.playerPropId = 0;
            cur.playerPropKind = '';
            cur.isArcheryLane = false;
            cur.isStageRight = false;
            cur.arenaId = 0;
            cur.arenaLocalX = 0;
            cur.arenaLocalY = 0;
          } else if (cur.type === T.DIRT && cur.isArcheryLane) {
            cur.playerPropId = 0;
            cur.playerPropKind = '';
            cur.isArcheryLane = false;
            cur.isStageRight = false;
            cur.arenaId = 0;
            cur.arenaLocalX = 0;
            cur.arenaLocalY = 0;
          } else if (cur.playerPropId === propId || (cur.type && cur.type.isPlayerPlaceable)) {
            const wasIndoors = Boolean(cur.isIndoors);
            const prevRoomId = cur.roomId || 0;
            const repTile = wasIndoors ? T.WOOD_FLOOR : (reason === 'fire' ? T.ASH : T.GRASS);
            this.setTile(tx, ty, repTile, null, null, true);
            const nt = this.grid[ty][tx];
            nt.playerPropId = 0;
            nt.playerPropKind = '';
            nt.isArcheryLane = false;
            nt.isStageRight = false;
            nt.arenaId = 0;
            nt.arenaLocalX = 0;
            nt.arenaLocalY = 0;
            if (wasIndoors) { nt.isIndoors = true; nt.roomId = prevRoomId; }
            if (prop.kind === 'player_road') {
              const rIdx = ty * this.w + tx;
              if (this.roadGrid && this.roadGrid[rIdx] === 2) {
                this.roadGrid[rIdx] = 0;
                if (this.stats) this.stats.cobbleRoads = Math.max(0, (this.stats.cobbleRoads || 0) - 1);
              }
              if (this.roadBuiltDayGrid) this.roadBuiltDayGrid[rIdx] = 0;
              nt.isRoadDirt = false;
              nt.traffic = 0;
              this._roadRev = (this._roadRev || 0) + 1;
            }
          }
        }
      }
    } finally {
      this._mutatingPlayerProp = false;
    }
    if (prop.kind === 'player_road' && this.pruneOrphanedIntersectionAnchors) {
      this.pruneOrphanedIntersectionAnchors();
    }

    // 4. Refresh aura, lighting, walkability & terrain caches
    this.funAuraDirty = true;
    this.recomputeFunAuraGrid();
    this.lightDirty = true;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(prop.x0, prop.y0, prop.x0 + w - 1, prop.y0 + h - 1, false, 3);
    else this.terrainDirty = true;
    this._landCompDirty = true;

    // 5. Clear stale UI move/selection state and refresh toolbar counts immediately
    if (Sim.App) {
      if (Sim.App.movingPropId === propId) {
        Sim.App.movingPropId = 0;
        if (Sim.App.placementTool === 'move') Sim.App.placementTool = '';
      }
      const sel = Sim.App.selection;
      if (sel && sel.type === 'prop' &&
          sel.x >= prop.x0 && sel.x < prop.x0 + w &&
          sel.y >= prop.y0 && sel.y < prop.y0 + h) {
        if (Sim.App.clearSelection) Sim.App.clearSelection();
      }
      if (Sim.App.syncPlacementToolbarUi) Sim.App.syncPlacementToolbarUi();
    }

    const emitLog = (opts && typeof opts.log === 'function') ? opts.log : this.log;
    if (emitLog && reason === 'fire') {
      emitLog(`\uD83D\uDD25 ${prop.name} at (${prop.x0},${prop.y0}) was destroyed by fire!`, 'drama', { pos: [prop.cx, prop.cy] });
    }
    return true;
  },

  pruneOrphanedPlayerProps(npcs = null) {
    if (!this.playerProps || this.playerProps.length === 0) return 0;
    const staleIds = [];
    for (let i = 0; i < this.playerProps.length; i++) {
      const p = this.playerProps[i];
      if (!p) continue;
      const t = this.inBounds(p.x0, p.y0) ? this.grid[p.y0][p.x0] : null;
      if (!t || !t.type || !t.type.isPlayerPlaceable) {
        staleIds.push(p.id);
      }
    }
    for (let i = 0; i < staleIds.length; i++) {
      this.destroyPlayerProp(staleIds[i], { reason: 'pruned', npcs, log: null });
    }
    return staleIds.length;
  },

  demolishPlayerPropAt(tx, ty, npcs = null, log = null) {
    const prop = this.getPlayerPropAt(tx, ty);
    if (!prop) return 0;
    const roster = npcs || this._npcsRef || [];
    const T = Sim.CONFIG.TILES;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (n && n.entPropId === prop.id) {
        n.entPropId = 0;
        n.entMode = '';
        n.entTicksLeft = 0;
        n._entMinEndMs = 0;
        n._entMaxEndMs = 0;
        n._entRewardGranted = false;
        n._entWaitTicks = 0;
        n._entDicePartnerId = 0;
      }
      if (n && n._funPropTargetId === prop.id) {
        n._funPropTargetId = 0;
        n._funPropTargetKind = '';
        n._funPropWalkUntil = 0;
      }
    }
    if (prop.kind === 'pillory' && this.releaseFromPillory) {
      for (let i = 0; i < roster.length; i++) {
        const n = roster[i];
        if (n && n.alive && n.inPillory && n.pilloryX === prop.x0 && n.pilloryY === prop.y0) {
          this.releaseFromPillory(n, 'pillory_demolished', roster, log);
        }
      }
    }
    if (prop.kind === 'arena') {
      if (this.activeArenaBout && this.activeArenaBout.arenaId === prop.id) {
        const bout = this.activeArenaBout;
        for (let i = 0; i < roster.length; i++) {
          const n = roster[i];
          if (n && n.inArenaBoutId === bout.id) n.inArenaBoutId = 0;
        }
        this.activeArenaBout = null;
      }
      if (this.arenas) {
        for (let ai = this.arenas.length - 1; ai >= 0; ai--) {
          if (this.arenas[ai].id === prop.id) this.arenas.splice(ai, 1);
        }
      }
    }
    this._mutatingPlayerProp = true;
    try {
      for (let dy = 0; dy < prop.h; dy++) {
        for (let dx = 0; dx < prop.w; dx++) {
          const x = prop.x0 + dx;
          const y = prop.y0 + dy;
          if (!this.inBounds(x, y)) continue;
          const prev = this.grid[y][x];
          const wasIndoors = Boolean(prev && prev.isIndoors);
          const prevRoomId = (prev && prev.roomId) || 0;
          this.setTile(x, y, wasIndoors ? T.WOOD_FLOOR : T.GRASS, null, null, true);
          const t = this.grid[y][x];
          t.playerPropId = 0;
          t.playerPropKind = '';
          t.isArcheryLane = false;
          t.isStageRight = false;
          t.arenaId = 0;
          t.arenaLocalX = 0;
          t.arenaLocalY = 0;
          if (wasIndoors) { t.isIndoors = true; t.roomId = prevRoomId; }
          if (prop.kind === 'player_road') {
            const rIdx = y * this.w + x;
            if (this.roadGrid && this.roadGrid[rIdx] === 2) {
              this.roadGrid[rIdx] = 0;
              if (this.stats) this.stats.cobbleRoads = Math.max(0, (this.stats.cobbleRoads || 0) - 1);
            }
            if (this.roadBuiltDayGrid) this.roadBuiltDayGrid[rIdx] = 0;
            t.isRoadDirt = false;
            t.traffic = 0;
            this._roadRev = (this._roadRev || 0) + 1;
          }
        }
      }
    } finally {
      this._mutatingPlayerProp = false;
    }
    if (prop.kind === 'player_road' && this.pruneOrphanedIntersectionAnchors) {
      this.pruneOrphanedIntersectionAnchors();
    }
    for (let i = this.playerProps.length - 1; i >= 0; i--) {
      if (this.playerProps[i].id === prop.id) { this.playerProps.splice(i, 1); break; }
    }
    const refund = Math.floor((prop.cost || 0) * 0.5);
    this.civicMarks = (this.civicMarks || 0) + refund;
    this.funAuraDirty = true;
    this.recomputeFunAuraGrid();
    this.lightDirty = true;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(prop.x0, prop.y0, prop.x0 + (prop.w || 1) - 1, prop.y0 + (prop.h || 1) - 1, false, 3);
    else this.terrainDirty = true;
    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog) {
      const msg = refund > 0
        ? `Demolished ${prop.name} at (${prop.x0},${prop.y0}) (+${refund} Marks refunded).`
        : `Removed ${prop.name} at (${prop.x0},${prop.y0}).`;
      emitLog(msg, 'build', { pos: [prop.cx, prop.cy] });
    }
    return refund;
  },

  startArenaBout(arena, fA, fB, log = null) {
    if (!arena || !fA || !fB || this.activeArenaBout) return false;
    const boutId = this._nextArenaBoutId++;
    fA.inArenaBoutId = boutId;
    fB.inArenaBoutId = boutId;
    fA.isSleeping = false;
    fB.isSleeping = false;
    fA.combatTargetId = 0;
    fB.combatTargetId = 0;
    fA._funPropTargetId = 0; fA._funPropTargetKind = ''; fA._funPropWalkUntil = 0;
    fB._funPropTargetId = 0; fB._funPropTargetKind = ''; fB._funPropWalkUntil = 0;
    if (fA.clearWorkErrand) fA.clearWorkErrand();
    if (fB.clearWorkErrand) fB.clearWorkErrand();
    this.activeArenaBout = {
      id: boutId,
      arenaId: arena.id,
      x0: arena.x0,
      y0: arena.y0,
      cx: arena.cx,
      cy: arena.cy,
      fighterAId: fA.id,
      fighterBId: fB.id,
      fighterAName: fA.name,
      fighterBName: fB.name,
      state: 'gathering',
      startTick: this.tickCount,
      lastBlowTick: this.tickCount,
      rounds: 0,
      turn: 0,
      spectatorIds: []
    };
    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog) {
      emitLog(`DUELING ARENA: ${fA.name} and ${fB.name} step into the sanded ring for a sanctioned sparring bout!`, 'drama', { pos: [arena.cx, arena.cy], npcId: fA.id });
    }
    return true;
  },

  stepDuelingArenas(npcs = null, log = null) {
    const roster = npcs || this._npcsRef;
    if (!roster || !this.arenas || this.arenas.length === 0) return;
    const emitLog = typeof log === 'function' ? log : this.log;

    if (this.activeArenaBout) {
      const bout = this.activeArenaBout;
      const fA = roster[bout.fighterAId - 1];
      const fB = roster[bout.fighterBId - 1];
      const invalid = !fA || !fB || !fA.alive || !fB.alive || fA.isExiled || fB.isExiled ||
                      fA.isImprisoned || fB.isImprisoned || fA.inPillory || fB.inPillory ||
                      fA.isOffMap || fB.isOffMap ||
                      (bout.state === 'gathering' && (this.tickCount - bout.startTick) > 180) ||
                      ((this.tickCount - bout.startTick) > 260);
      if (invalid) {
        if (fA && fA.inArenaBoutId === bout.id) fA.inArenaBoutId = 0;
        if (fB && fB.inArenaBoutId === bout.id) fB.inArenaBoutId = 0;
        this.activeArenaBout = null;
        this._nextArenaBoutTick = this.tickCount + 200;
        return;
      }
      if (bout.state === 'gathering') {
        const inA = fA.x >= bout.x0 + 1 && fA.x <= bout.x0 + 3 && fA.y >= bout.y0 + 1 && fA.y <= bout.y0 + 3;
        const inB = fB.x >= bout.x0 + 1 && fB.x <= bout.x0 + 3 && fB.y >= bout.y0 + 1 && fB.y <= bout.y0 + 3;
        if (inA && inB) {
          bout.state = 'fighting';
          bout.lastBlowTick = this.tickCount;
          fA.facingX = 1; fA.facingY = 0;
          fB.facingX = -1; fB.facingY = 0;
          if (fA.say) fA.say(`Touch gloves, ${fB.name}!`, 'social', true);
        }
        return;
      }
      if (bout.state === 'fighting' && (this.tickCount - bout.lastBlowTick) >= 7) {
        bout.lastBlowTick = this.tickCount;
        bout.rounds++;
        const atk = (bout.turn % 2 === 0) ? fA : fB;
        const def = (bout.turn % 2 === 0) ? fB : fA;
        bout.turn++;
        const dmg = 6 + Math.floor(Math.random() * 8);
        def.hp = Math.max(20, def.hp - dmg);
        def.hitFlash = 5;
        atk.action = `Fighting in Arena bout vs ${def.name}`;
        def.action = `Fighting in Arena bout vs ${atk.name}`;
        atk._didStationaryWork = true;
        def._didStationaryWork = true;

        if (def.hp <= 22 || bout.rounds >= 18) {
          const winner = fA.hp >= fB.hp ? fA : fB;
          const loser = winner === fA ? fB : fA;
          if (this.awardCivicMarks) this.awardCivicMarks(5, 'arena_bout', false);
          if (this.stats) this.stats.arenaBouts = (this.stats.arenaBouts || 0) + 1;
          if (Sim.Meta) Sim.Meta.discover('milestone_arena_yield', { world: this });
          fA.adjustTrust(fB.id, 0.20);
          fB.adjustTrust(fA.id, 0.20);
          if (winner.adjustFun) winner.adjustFun(16);
          if (loser.adjustFun) loser.adjustFun(14);
          if (fA.recordFunPropUse) fA.recordFunPropUse('arena', bout.arenaId, this.tickCount);
          if (fB.recordFunPropUse) fB.recordFunPropUse('arena', bout.arenaId, this.tickCount);
          if (fA.setCd) fA.setCd(Sim.CD.FUN_PROP, this.tickCount + 220);
          if (fB.setCd) fB.setCd(Sim.CD.FUN_PROP, this.tickCount + 220);
          if (winner.say) winner.say('Good bout! Handshake and honor!', 'eureka', true);
          let specCount = 0;
          for (let i = 0; i < roster.length; i++) {
            const sp = roster[i];
            if (!sp || !sp.alive || sp === fA || sp === fB || sp.isOffMap) continue;
            const dSpec = Math.max(Math.abs(sp.x - bout.cx), Math.abs(sp.y - bout.cy));
            if (dSpec <= 6 || (bout.spectatorIds && bout.spectatorIds.indexOf(sp.id) !== -1)) {
              if (sp.adjustFun) sp.adjustFun(14);
              if (sp.recordFunPropUse) sp.recordFunPropUse('arena', bout.arenaId, this.tickCount);
              sp.setCd(Sim.CD.ARENA_SPECTATE, this.tickCount + 240);
              specCount++;
            }
          }
          const aProp = this.getPlayerPropById ? this.getPlayerPropById(bout.arenaId) : null;
          if (aProp) {
            aProp.useCount = (aProp.useCount || 0) + 1;
            aProp.spectatorCount = (aProp.spectatorCount || 0) + specCount;
            aProp.lastUsedTick = this.tickCount;
          }
          fA.inArenaBoutId = 0;
          fB.inArenaBoutId = 0;
          fA.action = `Won Arena bout vs ${loser.name}`;
          if (winner === fB) { fB.action = `Won Arena bout vs ${fA.name}`; fA.action = `Sparred in Arena vs ${fB.name}`; }
          else { fB.action = `Sparred in Arena vs ${fA.name}`; }
          if (Sim.Logger) {
            Sim.Logger.record('BRAWL', `Arena bout concluded: ${winner.name} defeated ${loser.name} (non-lethal, HP>=20, +5 Marks)`, {
              subtype: 'arena_bout', winnerId: winner.id, loserId: loser.id, rounds: bout.rounds, pos: [bout.cx, bout.cy]
            }, this);
          }
          let aVigId = 0;
          if (Sim.DVR && Sim.DVR.recordVignette) {
            const av = Sim.DVR.recordVignette(this, {
              category: 'arena_bout',
              headline: `Arena Bout: ${winner.name} vs ${loser.name}`,
              x: bout.cx,
              y: bout.cy,
              stageBackdrop: 'dueling_arena',
              actor: winner,
              target: loser,
              actorHpBefore: winner.maxHp || 100,
              actorHpAfter: Math.round(winner.hp),
              hpBefore: loser.maxHp || 100,
              hpAfter: Math.round(loser.hp),
              weaponUsed: winner.tool || 'wood_club',
              targetWeapon: loser.tool || 'wood_club',
              isMutual: true
            });
            if (av) aVigId = av.id;
          }
          if (emitLog) {
            emitLog(`ARENA BOUT: ${winner.name} bested ${loser.name} in ${bout.rounds} sparring rounds! Rivalries cooled & crowd cheered (+5 Marks).`, 'drama', { pos: [bout.cx, bout.cy], npcId: winner.id, vignetteId: aVigId });
          }
          this.activeArenaBout = null;
          this._nextArenaBoutTick = this.tickCount + 520;
        }
      }
      return;
    }

    if (this.tickCount < (this._nextArenaBoutTick || 0) || (this.tickCount % 25) !== 0) return;
    if (this.hour < 8.0 || this.hour > 21.0 || this.weather === 'Snow' || this.weather === 'Rain') return;
    const arena = this.arenas[0];
    if (!arena) return;
    const arenaProp = this.getPlayerPropById ? this.getPlayerPropById(arena.id) : null;
    const arenaLastUsed = arenaProp ? (arenaProp.lastUsedTick ?? -9999) : -9999;
    if ((this.tickCount - arenaLastUsed) < 480) return;
    const candidates = [];
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.inPillory || n.inLodging || n.isCondemned) continue;
      if (n.getStage && n.getStage() === 'Child') continue;
      if (n.hp < 75 || n.hunger < 45 || n.warmth < 40 || n.combatTargetId > 0 || n.escortPrisonerId > 0 || n.detainedById > 0) continue;
      if (n.hasTrait && n.hasTrait('pacifist')) continue;
      if (n.carryingCorpseId > 0) continue;
      if (n.entPropId > 0) continue;
      if (n._funPropTargetId > 0 && this.tickCount < (n._funPropWalkUntil || 0)) continue;
      if (n.onCd && n.onCd(Sim.CD.FUN_PROP, this.tickCount)) continue;
      const d = Math.abs(n.x - arena.cx) + Math.abs(n.y - arena.cy);
      if (d <= 36) candidates.push(n);
    }
    if (candidates.length < 2) return;
    const hasOtherFunProps = Boolean((this._bardStages && this._bardStages.length > 0) || (this._diceTables && this._diceTables.length > 0));
    const minPairScore = hasOtherFunProps ? 12 : 1;
    let bestA = null, bestB = null, bestScore = -999;
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const a = candidates[i], b = candidates[j];
        const tr = a.getTrust ? a.getTrust(b.id) : 0;
        const aFun = a.fun ?? 65;
        const bFun = b.fun ?? 65;
        if (tr >= -0.35 && aFun >= 74 && bFun >= 74) continue;
        let sc = 0;
        if (tr < -0.35) sc += 50;
        if ((a.hasTrait && a.hasTrait('brawler')) || (b.hasTrait && b.hasTrait('brawler'))) sc += 24;
        if ((a.hasTrait && a.hasTrait('vengeful')) || (b.hasTrait && b.hasTrait('vengeful'))) sc += 16;
        if (a.calling === 'Watchman' || a.calling === 'Hunter') sc += 10;
        if (b.calling === 'Watchman' || b.calling === 'Hunter') sc += 10;
        if (aFun < 55 || bFun < 55) sc += 14;
        if (aFun < 45 || bFun < 45) sc += 14;
        if (a._lastFunPropKind === 'arena' && (this.tickCount - (a._lastFunPropTick ?? -9999)) < 1400) sc -= 18;
        if (b._lastFunPropKind === 'arena' && (this.tickCount - (b._lastFunPropTick ?? -9999)) < 1400) sc -= 18;
        if (sc >= minPairScore && sc > bestScore) { bestScore = sc; bestA = a; bestB = b; }
      }
    }
    if (bestA && bestB) {
      this.startArenaBout(arena, bestA, bestB, emitLog);
    }
  },

  getSeasonalDecorDef(kind) {
    if (!kind || !Sim.CONFIG || !Sim.CONFIG.SEASONAL_DECOR) return null;
    return Sim.CONFIG.SEASONAL_DECOR[kind] || null;
  },

  getSeasonalDecorAt(tx, ty) {
    if (!this.inBounds(tx, ty) || !this.seasonalDecorGrid || !this.seasonalDecor) return null;
    const slot = this.seasonalDecorGrid[(ty | 0) * this.w + (tx | 0)];
    if (slot <= 0) return null;
    return this.seasonalDecor[slot - 1] || null;
  },

  rebuildSeasonalDecorGrid() {
    if (!this.seasonalDecorGrid || this.seasonalDecorGrid.length !== this.w * this.h) {
      this.seasonalDecorGrid = new Int16Array(this.w * this.h);
    }
    this.seasonalDecorGrid.fill(0);
    const list = this.seasonalDecor || [];
    for (let i = 0; i < list.length; i++) {
      const dec = list[i];
      if (!dec || !this.inBounds(dec.x, dec.y)) continue;
      this.seasonalDecorGrid[dec.y * this.w + dec.x] = i + 1;
    }
    if (this.stats) this.stats.seasonalDecorCount = list.length;
  },

  getSeasonalDecorCap() {
    const estN = (this.estates && this.estates.length) || 0;
    const arenaN = (this.arenas && this.arenas.length) || 0;
    return Math.min(22, Math.max(14, 10 + estN + arenaN * 2));
  },

  countSeasonalDecorByKind(kind) {
    const list = this.seasonalDecor || [];
    let c = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].kind === kind) c++;
    }
    return c;
  },

  canPlaceSeasonalDecorAt(x, y, kind, npcs = null) {
    const def = this.getSeasonalDecorDef(kind);
    if (!def) return false;
    if (x < 2 || y < 2 || x > this.w - 3 || y > this.h - 3) return false;
    if (def.maxCount && this.countSeasonalDecorByKind(kind) >= def.maxCount) return false;
    const T = Sim.CONFIG.TILES;
    const idx = y * this.w + x;
    const tile = this.grid[y][x];
    if (!tile || tile.onFire || tile.isIndoors || tile.playerPropId > 0 || tile.arenaId > 0) return false;
    if (this.seasonalDecorGrid && this.seasonalDecorGrid[idx] > 0) return false;
    if (this._zonedTileCount > 0 && this.zoneGrid && this.zoneGrid[idx] === 4) return false;
    if (tile.type !== T.GRASS && tile.type !== T.DIRT && tile.type !== T.ASH) return false;
    if (this.roomGrid && this.roomGrid[idx] > 0) return false;
    if (this.roadGrid && this.roadGrid[idx] > 0) return false;
    if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) return false;
    if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(x, y)) return false;
    if (this.overlapsAnyPlannedProject && this.overlapsAnyPlannedProject(x, y, 1, 1, 0, null, npcs)) return false;

    // Never block doorway thresholds, narrow 1-tile bridge choke points, fishing piers, or Arena rings!
    for (let d = 0; d < 4; d++) {
      const nx = x + (d === 0 ? 1 : (d === 1 ? -1 : 0));
      const ny = y + (d === 2 ? 1 : (d === 3 ? -1 : 0));
      if (!this.inBounds(nx, ny)) continue;
      const nt = this.grid[ny][nx];
      const ntp = nt.type;
      if (this.isAnyDoorTile(ntp) ||
          ntp === T.WOOD_BRIDGE || ntp === T.STONE_BRIDGE ||
          ntp === T.WOOD_BRIDGE_H || ntp === T.STONE_BRIDGE_H ||
          ntp === T.FISHING_DOCK || ntp === T.ARENA_POST || ntp === T.ARENA_SAND ||
          nt.arenaId > 0) {
        return false;
      }
    }
    // Keep seasonal ornaments cleanly spaced (Chebyshev > 3, i.e., >= 4 tiles apart)
    const list = this.seasonalDecor || [];
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o) continue;
      if (Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) <= 3) return false;
    }
    return true;
  },

  placeSeasonalDecor(kind, x, y, npc = null, log = null) {
    const def = this.getSeasonalDecorDef(kind);
    if (!def || !this.canPlaceSeasonalDecorAt(x, y, kind, this._npcsRef)) return null;
    if (!this.seasonalDecor) this.seasonalDecor = [];
    const dec = {
      id: this._nextSeasonalDecorId++,
      season: def.season,
      kind: def.id,
      kindId: def.kindId,
      name: def.name,
      x,
      y,
      lit: Boolean(def.lit),
      funAura: def.funAura || 7,
      funRadius: def.funRadius || 4,
      auraMult: 1.0,
      placedById: npc ? npc.id : 0,
      placedByName: npc ? npc.name : '',
      placedDay: this.day || 1,
      autoClearOnBuild: true
    };
    this.seasonalDecor.push(dec);
    if (this.stats) {
      this.stats.seasonalDecorPlaced = (this.stats.seasonalDecorPlaced || 0) + 1;
    }
    this.rebuildSeasonalDecorGrid();
    this.funAuraDirty = true;
    this.recomputeFunAuraGrid();
    this.lightDirty = true;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x, y, x, y, false, 2);
    else this.terrainDirty = true;
    return dec;
  },

  removeSeasonalDecorAt(tx, ty) {
    if (!this.seasonalDecor || this.seasonalDecor.length === 0) return false;
    for (let i = this.seasonalDecor.length - 1; i >= 0; i--) {
      const d = this.seasonalDecor[i];
      if (d && d.x === tx && d.y === ty) {
        this.seasonalDecor.splice(i, 1);
        this.rebuildSeasonalDecorGrid();
        this.funAuraDirty = true;
        this.recomputeFunAuraGrid();
        this.lightDirty = true;
        if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(tx, ty, tx, ty, false, 2);
        else this.terrainDirty = true;
        return true;
      }
    }
    return false;
  },

  findSeasonalDecorSpot(season, refX, refY, npcs = null) {
    const sName = season || this.season || 'Spring';
    const cands = [];
    const pushCand = (cx, cy, kind) => {
      if (cx >= 2 && cy >= 2 && cx <= this.w - 3 && cy <= this.h - 3) {
        cands.push({ x: cx, y: cy, kind });
      }
    };
    const pickPorchKind = (idx) => {
      if (sName === 'Spring') return (idx % 3 === 0) ? 'spring_egg_basket' : ((idx % 3 === 1) ? 'spring_blossom_planter' : 'spring_bunting_post');
      if (sName === 'Summer') return (idx % 2 === 0) ? 'summer_paper_lantern' : 'summer_fair_pennant';
      if (sName === 'Autumn') return (idx % 3 === 0) ? 'autumn_jackolantern' : ((idx % 3 === 1) ? 'autumn_scarecrow' : 'autumn_jackolantern');
      return (idx % 2 === 0) ? 'winter_door_wreath' : 'winter_garland_post';
    };

    // 1. Winter centerpiece Yule Tree in Moot Hall forecourt or village square
    if (sName === 'Winter' && this.countSeasonalDecorByKind('winter_yule_tree') === 0) {
      const mx = (this.mootHall && this.mootHall.doorX >= 0) ? this.mootHall.doorX : (this.spawnAnchorX || (this.w >> 1));
      const my = (this.mootHall && this.mootHall.doorY >= 0) ? (this.mootHall.doorY + 3) : (this.spawnAnchorY || (this.h >> 1));
      for (let r = 0; r <= 6; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            if (this.canPlaceSeasonalDecorAt(mx + dx, my + dy, 'winter_yule_tree', npcs)) {
              return { x: mx + dx, y: my + dy, kind: 'winter_yule_tree' };
            }
          }
        }
      }
    }

    // 2. Moot Hall forecourt & Mead Hall entrance flanks
    if (this.mootHall && this.mootHall.doorX >= 0) {
      pushCand(this.mootHall.doorX - 3, this.mootHall.doorY + 2, sName === 'Summer' ? 'summer_fair_pennant' : (sName === 'Spring' ? 'spring_bunting_post' : (sName === 'Autumn' ? 'autumn_jackolantern' : 'winter_garland_post')));
      pushCand(this.mootHall.doorX + 3, this.mootHall.doorY + 2, sName === 'Summer' ? 'summer_paper_lantern' : (sName === 'Spring' ? 'spring_blossom_planter' : (sName === 'Autumn' ? 'autumn_jackolantern' : 'winter_garland_post')));
    }
    if (this.tavern && this.tavern.doorX >= 0) {
      pushCand(this.tavern.doorX - 2, this.tavern.doorY + 2, sName === 'Summer' ? 'summer_paper_lantern' : pickPorchKind(0));
      pushCand(this.tavern.doorX + 2, this.tavern.doorY + 2, sName === 'Summer' ? 'summer_fair_pennant' : pickPorchKind(1));
    }
    // 3. Cemetery gate (skull lanterns in Autumn!)
    if (this.cemetery && this.cemetery.x0 >= 0) {
      pushCand(this.cemetery.x0 - 2, this.cemetery.y0 + 1, sName === 'Autumn' ? 'autumn_skull_lantern' : pickPorchKind(2));
      pushCand(this.cemetery.x0 + this.cemetery.w + 1, this.cemetery.y0 + 1, sName === 'Autumn' ? 'autumn_skull_lantern' : pickPorchKind(3));
    }
    // 4. Crop plots (scarecrows in Autumn!)
    if (this._cropPlots && this._cropPlots.length > 0 && sName === 'Autumn') {
      for (let i = 0; i < Math.min(4, this._cropPlots.length); i++) {
        const cp = this._cropPlots[i];
        pushCand(cp.x - 2, cp.y, 'autumn_scarecrow');
        pushCand(cp.x + 2, cp.y, 'autumn_scarecrow');
      }
    }
    // 5. Dueling Arenas (fairground pennants in Summer!)
    if (this.arenas && this.arenas.length > 0) {
      for (let i = 0; i < this.arenas.length; i++) {
        const ar = this.arenas[i];
        pushCand(ar.x0 - 2, ar.y0, sName === 'Summer' ? 'summer_fair_pennant' : pickPorchKind(i));
        pushCand(ar.x0 + ar.w + 1, ar.y0 + ar.h - 1, sName === 'Summer' ? 'summer_paper_lantern' : pickPorchKind(i + 1));
      }
    }
    // 6. Cabin porch flanks (diagonally clear of doors!)
    if (this._zonedTileCount > 0 && this.zoneGrid) {
      const Z = Sim.ZONES || { PLAZA: 1 };
      const plazaVal = Z.PLAZA || 1;
      for (let py = Math.max(2, refY - 14); py <= Math.min(this.h - 3, refY + 14); py++) {
        const rOff = py * this.w;
        for (let px = Math.max(2, refX - 14); px <= Math.min(this.w - 3, refX + 14); px++) {
          if (this.zoneGrid[rOff + px] === plazaVal) {
            pushCand(px, py, pickPorchKind(px + py));
          }
        }
      }
    }
    if (this.rooms && this.rooms.length > 0) {
      for (let i = 0; i < Math.min(10, this.rooms.length); i++) {
        const rm = this.rooms[i];
        if (!rm || rm.doorX < 0) continue;
        pushCand(rm.doorX - 2, rm.doorY + 1, pickPorchKind(i));
        pushCand(rm.doorX + 2, rm.doorY + 1, pickPorchKind(i + 1));
      }
    }
    // 7. Plaza fallback ring around town anchor so Day 1-2 maps decorate right away!
    const ax = this.spawnAnchorX || (this.w >> 1);
    const ay = this.spawnAnchorY || (this.h >> 1);
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2;
      const rad = 4 + (k % 3) * 3;
      pushCand(ax + Math.round(Math.cos(ang) * rad), ay + Math.round(Math.sin(ang) * rad), pickPorchKind(k));
    }

    let best = null;
    let bestD = 9999;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (!this.canPlaceSeasonalDecorAt(c.x, c.y, c.kind, npcs)) continue;
      const d = Math.abs(c.x - refX) + Math.abs(c.y - refY);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  },

  getFishingStructureAt(x, y, npcs = null) {
    if (!this.inBounds(x, y)) return null;
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    if (!T) return null;
    const tile = this.grid[y] && this.grid[y][x];
    if (!tile || (tile.type !== T.FISHING_DOCK && tile.type !== T.FISH_TRAP)) return null;

    const roster = npcs || this._npcsRef || [];
    const shoals = this.fishShoals || [];

    if (tile.type === T.FISHING_DOCK) {
      // Flood-fill orthogonally connected pier planks (bounded <= 8, zero Set allocation)
      const planks = [{ x, y }];
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      let anchorX = x;
      let anchorY = y;
      let pierCatches = 0;
      let builderName = '';
      let minIntegPct = 100;
      for (let head = 0; head < planks.length && planks.length < 8; head++) {
        const cur = planks[head];
        const ct = this.grid[cur.y][cur.x];
        if (cur.x < anchorX || (cur.x === anchorX && cur.y < anchorY)) {
          anchorX = cur.x;
          anchorY = cur.y;
        }
        pierCatches += (ct.pierCatches || 0);
        if (!builderName && ct.builderName) builderName = ct.builderName;
        if (ct.type.maxIntegrity > 0) {
          const pct = Math.round((ct.integrity / ct.type.maxIntegrity) * 100);
          if (pct < minIntegPct) minIntegPct = pct;
        }
        for (let d = 0; d < 4; d++) {
          const nx = cur.x + dirs[d][0];
          const ny = cur.y + dirs[d][1];
          if (!this.inBounds(nx, ny)) continue;
          const nt = this.grid[ny][nx];
          if (!nt || nt.type !== T.FISHING_DOCK) continue;
          let seen = false;
          for (let k = 0; k < planks.length; k++) {
            if (planks[k].x === nx && planks[k].y === ny) { seen = true; break; }
          }
          if (!seen && planks.length < 8) planks.push({ x: nx, y: ny });
        }
      }

      let nearbyShoals = 0;
      let nearbyFishStock = 0;
      for (let si = 0; si < shoals.length; si++) {
        const sh = shoals[si];
        if (!sh || !sh.active || (sh.stock || 0) < 1) continue;
        let inReach = false;
        for (let k = 0; k < planks.length; k++) {
          if (Math.max(Math.abs(sh.x - planks[k].x), Math.abs(sh.y - planks[k].y)) <= 2) {
            inReach = true;
            break;
          }
        }
        if (inReach) {
          nearbyShoals++;
          nearbyFishStock += Math.floor(sh.stock || 0);
        }
      }

      let townHunters = 0;
      let activeAnglers = 0;
      const anglerNames = [];
      for (let i = 0; i < roster.length; i++) {
        const n = roster[i];
        if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned) continue;
        if (n.calling === 'Hunter') townHunters++;
        let onThisPier = false;
        for (let k = 0; k < planks.length; k++) {
          if (n.x === planks[k].x && n.y === planks[k].y) { onThisPier = true; break; }
        }
        const act = n.action || '';
        if (onThisPier && /Angling|Fishing/i.test(act)) {
          activeAnglers++;
          if (anglerNames.length < 3) anglerNames.push(n.name);
        }
      }

      return {
        kind: 'fishing_dock',
        x, y,
        anchorX, anchorY,
        plankCount: planks.length,
        planks,
        builderName: builderName || 'Village Pier',
        integPct: minIntegPct,
        pierCatches,
        nearbyShoals,
        nearbyFishStock,
        townHunters,
        activeAnglers,
        anglerNames
      };
    }

    // T.FISH_TRAP — graceful fallback if tile.fishTrap metadata is absent (e.g., DVR or legacy tile)
    const ft = tile.fishTrap || { rawFish: 0, cap: 2, progress: 0, ownerId: 0, ownerName: tile.builderName || '' };
    const rawFish = ft.rawFish || 0;
    const cap = ft.cap || 2;
    const progressPct = Math.round(Math.max(0, Math.min(1, ft.progress || 0)) * 100);
    const integPct = tile.type.maxIntegrity > 0 ? Math.round((tile.integrity / tile.type.maxIntegrity) * 100) : 100;
    let nearbyShoals = 0;
    let nearbyFishStock = 0;
    for (let si = 0; si < shoals.length; si++) {
      const sh = shoals[si];
      if (!sh || !sh.active || (sh.stock || 0) < 1) continue;
      if (Math.max(Math.abs(sh.x - x), Math.abs(sh.y - y)) <= 4) {
        nearbyShoals++;
        nearbyFishStock += Math.floor(sh.stock || 0);
      }
    }
    return {
      kind: 'fish_trap',
      x, y,
      ownerName: ft.ownerName || tile.builderName || 'Communal Shoreline',
      rawFish,
      cap,
      progressPct,
      readyForHarvest: rawFish > 0,
      nearbyShoals,
      nearbyFishStock,
      integPct
    };
  },

  // --- v2.6.0: Seasonal Traveling Peddler & Market Day ---
  createDefaultMarketDay() {
    return {
      active: false,
      phase: 'idle',
      visitCount: 0,
      peddlerName: '',
      peddlerSeed: 0,
      x: -1,
      y: -1,
      rx: -1,
      ry: -1,
      entryX: -1,
      entryY: -1,
      stallX: -1,
      stallY: -1,
      facing: 1,
      moveCd: 0,
      stallOpenTick: 0,
      stallCloseTick: 0,
      nextMarketDay: 12,
      lastMarketSeason: '',
      lastMarketYear: 0,
      tradesCount: 0,
      visitorsCount: 0,
      impulseCount: 0,
      barterCount: 0,
      exportsSold: 0,
      fencedCount: 0,
      theftsCaught: 0,
      fledReason: '',
      speechText: '',
      speechUntilTick: 0,
      lastTradeTick: 0,
      lastTradeLabel: '',
      lastTradeX: -1,
      lastTradeY: -1,
      _speechCachedText: '',
      _speechBoxW: 0,
      stockDecor: 0,
      stockWhetstone: 0,
      stockSweetmeats: 0,
      stockTomes: 0,
      initialWares: 0,
      _stuckSteps: 0
    };
  },

  isMarketStallAt(x, y) {
    const md = this.marketDay;
    return Boolean(md && md.active && md.phase === 'open' && md.stallX === x && md.stallY === y);
  },

  getMarketRemainingWares() {
    const md = this.marketDay;
    if (!md) return 0;
    return Math.max(0, md.stockDecor || 0) +
           Math.max(0, md.stockWhetstone || 0) +
           Math.max(0, md.stockSweetmeats || 0) +
           Math.max(0, md.stockTomes || 0);
  },

  findMarketPlazaSpot() {
    const T = Sim.CONFIG.TILES;
    let ax = -1;
    let ay = -1;
    if (this.mootHall && this.mootEstateId > 0) {
      ax = (this.mootHall.x0 || 0) + ((this.mootHall.w || 11) >> 1);
      ay = (this.mootHall.y0 || 0) + (this.mootHall.h || 7) + 2;
    } else if (this.tavern && this.tavernEstateId > 0) {
      ax = (this.tavern.x0 || 0) + ((this.tavern.w || 9) >> 1);
      ay = (this.tavern.y0 || 0) + (this.tavern.h || 7) + 1;
    } else {
      const vc = this.getVillageCenter ? this.getVillageCenter() : { x: this.w >> 1, y: this.h >> 1 };
      ax = vc.x;
      ay = vc.y;
    }
    const isOkPlaza = (tx, ty) => {
      if (!this.inBounds(tx, ty)) return false;
      const t = this.grid[ty][tx];
      if (!t || t.onFire || t.isIndoors || t.roomId > 0) return false;
      const tp = t.type;
      if (tp !== T.GRASS && tp !== T.DIRT && tp !== T.COBBLE_ROAD) return false;
      if (this.getPlayerPropAt && this.getPlayerPropAt(tx, ty)) return false;
      if (this.getSeasonalDecorAt && this.getSeasonalDecorAt(tx, ty)) return false;
      if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(tx, ty)) return false;
      let openAdj = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (let d = 0; d < 4; d++) {
        const nx = tx + dirs[d][0];
        const ny = ty + dirs[d][1];
        if (!this.inBounds(nx, ny)) continue;
        const nt = this.grid[ny][nx];
        if (nt && !nt.onFire && !nt.isIndoors && this.isTileWalkable(nt) && !nt.type.isDoor &&
            nt.type !== T.WATER && nt.type !== T.CLIFF && !this.isWallTile(nt.type)) {
          openAdj++;
        }
      }
      return openAdj >= 3;
    };
    const hasZones = Boolean(this._zonedTileCount > 0 && this.zoneGrid);
    const Z = Sim.ZONES || { PLAZA: 1, ESTATES: 2, COMMONS: 4 };
    const plazaVal = Z.PLAZA || 1;
    const estVal = Z.ESTATES || 2;
    const commonsVal = Z.COMMONS || 4;
    if (hasZones) {
      let bestPlazaX = -1, bestPlazaY = -1, bestPlazaD = Infinity;
      let bestUnzX = -1, bestUnzY = -1, bestUnzD = Infinity;
      let bestFbX = -1, bestFbY = -1, bestFbD = Infinity;
      for (let ty = 1; ty < this.h - 1; ty++) {
        const rOff = ty * this.w;
        for (let tx = 1; tx < this.w - 1; tx++) {
          if (!isOkPlaza(tx, ty)) continue;
          const d = Math.abs(tx - ax) + Math.abs(ty - ay) - (this.grid[ty][tx].type === T.COBBLE_ROAD ? 0.5 : 0);
          const zVal = this.zoneGrid[rOff + tx];
          if (zVal === plazaVal) {
            if (d < bestPlazaD) { bestPlazaD = d; bestPlazaX = tx; bestPlazaY = ty; }
          } else if (zVal !== commonsVal && zVal !== estVal) {
            if (d < bestUnzD) { bestUnzD = d; bestUnzX = tx; bestUnzY = ty; }
          } else if (d < bestFbD) {
            bestFbD = d; bestFbX = tx; bestFbY = ty;
          }
        }
      }
      if (bestPlazaX >= 0) return { x: bestPlazaX, y: bestPlazaY };
      if (bestUnzX >= 0) return { x: bestUnzX, y: bestUnzY };
      if (bestFbX >= 0) return { x: bestFbX, y: bestFbY };
      return null;
    }
    for (let rad = 0; rad <= 12; rad++) {
      let bestX = -1;
      let bestY = -1;
      let bestScore = Infinity;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const tx = ax + dx;
          const ty = ay + dy;
          if (!isOkPlaza(tx, ty)) continue;
          const sc = Math.abs(dx) + Math.abs(dy) - (this.grid[ty][tx].type === T.COBBLE_ROAD ? 0.5 : 0);
          if (sc < bestScore) {
            bestScore = sc;
            bestX = tx;
            bestY = ty;
          }
        }
      }
      if (bestX >= 0) return { x: bestX, y: bestY };
    }
    return null;
  },

  findPeddlerBorderSpawn(stallX, stallY) {
    const W = this.w;
    const H = this.h;
    const hasBridge = this.hasAnyRiverBridge ? this.hasAnyRiverBridge() : false;
    let bestX = -1;
    let bestY = -1;
    let bestScore = Infinity;
    const ub = this.unlockedBounds || { minX: 0, minY: 0, maxX: W, maxY: H };
    const uW = Math.max(1, ub.maxX - ub.minX);
    const uH = Math.max(1, ub.maxY - ub.minY);
    for (let attempt = 0; attempt < 48; attempt++) {
      const side = (attempt + (this.day || 1)) & 3;
      let ex = ub.minX + 1;
      let ey = ub.minY + 1;
      if (side === 0) { ex = ub.minX + 1; ey = ub.minY + 2 + Math.floor(Math.random() * Math.max(1, uH - 4)); }
      else if (side === 1) { ex = ub.maxX - 2; ey = ub.minY + 2 + Math.floor(Math.random() * Math.max(1, uH - 4)); }
      else if (side === 2) { ey = ub.minY + 1; ex = ub.minX + 2 + Math.floor(Math.random() * Math.max(1, uW - 4)); }
      else { ey = ub.maxY - 2; ex = ub.minX + 2 + Math.floor(Math.random() * Math.max(1, uW - 4)); }
      if (this.isTileUnlocked && !this.isTileUnlocked(ex, ey)) continue;
      if (this.isSafeWalkableBorderTile ? !this.isSafeWalkableBorderTile(ex, ey) : !this.inBounds(ex, ey)) continue;
      if (!hasBridge && this.isSameRiverBank && !this.isSameRiverBank(ex, ey, stallX, stallY)) continue;
      const d = Math.abs(ex - stallX) + Math.abs(ey - stallY);
      if (d < bestScore) {
        bestScore = d;
        bestX = ex;
        bestY = ey;
      }
    }
    if (bestX >= 0) return { x: bestX, y: bestY };
    // Fallback deterministic border scan
    for (let x = 2; x < W - 2; x += 4) {
      if (this.isSafeWalkableBorderTile ? this.isSafeWalkableBorderTile(x, 1) : true) return { x, y: 1 };
      if (this.isSafeWalkableBorderTile ? this.isSafeWalkableBorderTile(x, H - 2) : true) return { x, y: H - 2 };
    }
    return null;
  },

  stepPeddlerToward(tx, ty) {
    const md = this.marketDay;
    if (!md || !this.inBounds(md.x, md.y) || !this.inBounds(tx, ty)) return false;
    if (md.x === tx && md.y === ty) return true;
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const isPass = (t) => t && !t.onFire && t.type && t.type !== T.WATER && t.type !== T.CLIFF &&
      !this.isWallTile(t.type) && t.type !== T.HEARTH && t.type !== T.BLOOMERY &&
      (t.type.walkable || t.type.isDoor || t.type === T.WOOD_BRIDGE || t.type === T.STONE_BRIDGE);
    const sx = md.x;
    const sy = md.y;
    if (Sim._stampGrid && Sim._qx && Sim._qy && Sim._fx && Sim._fy) {
      const stamp = Sim._nextStamp();
      const qx = Sim._qx;
      const qy = Sim._qy;
      const fx = Sim._fx;
      const fy = Sim._fy;
      let head = 0;
      let tail = 0;
      Sim._stampGrid[sy * W + sx] = stamp;
      qx[tail] = sx; qy[tail] = sy; fx[tail] = -1; fy[tail] = -1; tail++;
      let chosenX = -1;
      let chosenY = -1;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (head < tail && head < 500) {
        const cx = qx[head];
        const cy = qy[head];
        const f0x = fx[head];
        const f0y = fy[head];
        head++;
        for (let di = 0; di < 4; di++) {
          const nx = cx + dirs[di][0];
          const ny = cy + dirs[di][1];
          if (!this.inBounds(nx, ny)) continue;
          if (nx === tx && ny === ty) {
            chosenX = f0x >= 0 ? f0x : nx;
            chosenY = f0y >= 0 ? f0y : ny;
            break;
          }
          const nIdx = ny * W + nx;
          if (Sim._stampGrid[nIdx] === stamp) continue;
          if (!isPass(this.grid[ny][nx])) continue;
          Sim._stampGrid[nIdx] = stamp;
          qx[tail] = nx; qy[tail] = ny;
          fx[tail] = f0x >= 0 ? f0x : nx;
          fy[tail] = f0y >= 0 ? f0y : ny;
          tail++;
        }
        if (chosenX >= 0) break;
      }
      if (chosenX >= 0) {
        if (chosenX !== md.x) md.facing = chosenX > md.x ? 1 : -1;
        md.x = chosenX;
        md.y = chosenY;
        md._stuckSteps = 0;
        return true;
      }
    }
    // Greedy fallback step toward target
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let gx = -1;
    let gy = -1;
    let bestD = Math.abs(sx - tx) + Math.abs(sy - ty);
    for (let di = 0; di < 4; di++) {
      const nx = sx + dirs[di][0];
      const ny = sy + dirs[di][1];
      if (!this.inBounds(nx, ny) || !isPass(this.grid[ny][nx])) continue;
      const d = Math.abs(nx - tx) + Math.abs(ny - ty);
      if (d < bestD) { bestD = d; gx = nx; gy = ny; }
    }
    if (gx >= 0) {
      if (gx !== md.x) md.facing = gx > md.x ? 1 : -1;
      md.x = gx;
      md.y = gy;
      md._stuckSteps = 0;
      return true;
    }
    md._stuckSteps = (md._stuckSteps || 0) + 1;
    return false;
  },

  startMarketDayVisit(npcs = null, log = null, opts = null) {
    if (!this.marketDay) this.marketDay = this.createDefaultMarketDay();
    const md = this.marketDay;
    if (md.active && !(opts && opts.force)) return false;
    const stallSpot = (opts && opts.stallX >= 0 && opts.stallY >= 0)
      ? { x: opts.stallX, y: opts.stallY }
      : this.findMarketPlazaSpot();
    if (!stallSpot) return false;
    const entry = (opts && opts.entryX >= 0 && opts.entryY >= 0)
      ? { x: opts.entryX, y: opts.entryY }
      : this.findPeddlerBorderSpawn(stallSpot.x, stallSpot.y);
    if (!entry) return false;

    const names = (Sim.CONFIG && Sim.CONFIG.PEDDLER_NAMES) || ['Bramwell', 'Hilde', 'Corvus', 'Maren'];
    md.visitCount = (md.visitCount || 0) + 1;
    md.peddlerName = (opts && opts.peddlerName) || names[(md.visitCount - 1) % names.length];
    md.peddlerSeed = (md.visitCount * 7919 + (this.day || 1) * 97) >>> 0;
    md.x = entry.x;
    md.y = entry.y;
    md.rx = entry.x;
    md.ry = entry.y;
    md.entryX = entry.x;
    md.entryY = entry.y;
    md.stallX = stallSpot.x;
    md.stallY = stallSpot.y;
    md.facing = stallSpot.x >= entry.x ? 1 : -1;
    md.moveCd = 0;
    md.tradesCount = 0;
    md.visitorsCount = 0;
    md.impulseCount = 0;
    md.barterCount = 0;
    md.exportsSold = 0;
    md.fencedCount = 0;
    md.theftsCaught = 0;
    md.fledReason = '';
    md.speechText = '';
    md.speechUntilTick = 0;
    md.lastTradeTick = 0;
    md.lastTradeLabel = '';
    md.lastTradeX = -1;
    md.lastTradeY = -1;
    md._speechCachedText = '';
    md._speechBoxW = 0;
    md._stuckSteps = 0;

    // Rotating exotic wares: 3 or 4 types per visit (sweetmeats always stocked for baseline Fun)
    const dropRoll = (opts && typeof opts.allFour === 'boolean')
      ? (opts.allFour ? 3 : 0)
      : Math.floor(Math.random() * 6);
    md.stockSweetmeats = 3 + Math.floor(Math.random() * 2);
    md.stockDecor = dropRoll === 0 ? 0 : (2 + Math.floor(Math.random() * 2));
    md.stockWhetstone = dropRoll === 1 ? 0 : (2 + Math.floor(Math.random() * 2));
    md.stockTomes = dropRoll === 2 ? 0 : (2 + Math.floor(Math.random() * 2));
    md.initialWares = this.getMarketRemainingWares();
    md.active = true;
    md.phase = 'arriving';
    return true;
  },

  beginPeddlerDeparture(fled = false, reason = '', log = null) {
    const md = this.marketDay;
    if (!md || !md.active) return false;
    if (md.phase === 'departing' || md.phase === 'fleeing') return false;
    const emitLog = typeof log === 'function' ? log : this.log;
    md.phase = fled ? 'fleeing' : 'departing';
    md.fledReason = fled ? (reason || 'nearby danger') : '';
    md.moveCd = 0;
    md._stuckSteps = 0;
    md.nextMarketDay = (this.day || 1) + 12 + Math.floor(Math.random() * 4);
    this.funAuraDirty = true;
    this.lightDirty = true;
    if (emitLog) {
      if (fled) {
        emitLog(`MARKET CLOSED EARLY! Peddler ${md.peddlerName} packed up and fled toward the Outlands (${md.fledReason}).`, 'drama', { pos: [md.stallX, md.stallY] });
      } else {
        const tc = md.tradesCount || 0;
        emitLog(`MARKET DEPARTURE: The traveling merchant ${md.peddlerName} packed up after ${tc} trade${tc === 1 ? '' : 's'} with the townsfolk (${md.visitorsCount || 0} visitors, ${md.exportsSold || 0} exports).`, 'season', { pos: [md.stallX, md.stallY] });
      }
    }
    return true;
  },

  stepMarketDay(npcs = null, log = null) {
    if (!this.marketDay) this.marketDay = this.createDefaultMarketDay();
    const md = this.marketDay;
    const emitLog = typeof log === 'function' ? log : this.log;
    const isBlizzard = (this.weather === 'Snow' && this.windSpeed > 0.85) || this.ambientTemp <= -10;
    const hasWildfire = Boolean(this.activeBlazes && this.activeBlazes.length > 0);
    const hasRaid = (this.exileAlertTimer || 0) > 0;

    if (!md.active || md.phase === 'idle') {
      if (this.tickCount % 15 !== 0) return;
      if ((this.day || 1) < (md.nextMarketDay || 12)) return;
      if (this.hour < 6.5 || this.hour > 11.5) return;
      if (isBlizzard || hasWildfire || hasRaid) return;
      if (md.lastMarketSeason === this.season && md.lastMarketYear === (this.year || 1)) return;
      this.startMarketDayVisit(npcs, emitLog);
      return;
    }

    if (md.phase === 'arriving') {
      if (isBlizzard || hasWildfire || hasRaid) {
        this.beginPeddlerDeparture(true, isBlizzard ? 'blizzard' : (hasWildfire ? 'wildfire' : 'exile raid'), emitLog);
        return;
      }
      if (md.moveCd > 0) { md.moveCd--; return; }
      const d = Math.abs(md.x - md.stallX) + Math.abs(md.y - md.stallY);
      if (d <= 1 || md._stuckSteps >= 24) {
        if (d > 4 && md._stuckSteps >= 24) {
          this.beginPeddlerDeparture(true, 'blocked road', emitLog);
          return;
        }
        md.x = md.stallX;
        md.y = md.stallY;
        md.rx = md.stallX;
        md.ry = md.stallY;
        md.phase = 'open';
        md.stallOpenTick = this.tickCount;
        md.stallCloseTick = this.tickCount + (Sim.CONFIG.TICKS_PER_HOUR || 35) * 12;
        md.lastMarketSeason = this.season;
        md.lastMarketYear = this.year || 1;
        md._stuckSteps = 0;
        if (this.stats) this.stats.marketVisits = (this.stats.marketVisits || 0) + 1;
        this.funAuraDirty = true;
        this.lightDirty = true;
        if (emitLog) {
          emitLog(`Market Day! Traveling peddler ${md.peddlerName} has arrived in the valley.`, 'season', { pos: [md.stallX, md.stallY] });
        }
        return;
      }
      this.stepPeddlerToward(md.stallX, md.stallY);
      md.moveCd = 2;
      return;
    }

    if (md.phase === 'open') {
      if (this.tickCount % 5 === 0) {
        if (this.weather === 'Snow' && this.windSpeed > 1.05) {
          this.beginPeddlerDeparture(true, 'severe blizzard', emitLog);
          return;
        }
        if (this.activeBlazes && this.activeBlazes.length > 0) {
          for (let bi = 0; bi < this.activeBlazes.length; bi++) {
            const bl = this.activeBlazes[bi];
            if (!bl) continue;
            const bx = bl.lastX !== undefined ? bl.lastX : bl.originX;
            const by = bl.lastY !== undefined ? bl.lastY : bl.originY;
            if (Math.abs(bx - md.stallX) + Math.abs(by - md.stallY) <= 6) {
              this.beginPeddlerDeparture(true, 'nearby fire', emitLog);
              return;
            }
          }
        }
        const roster = npcs || this._npcsRef;
        if (roster) {
          for (let i = 0; i < roster.length; i++) {
            const n = roster[i];
            if (!n || !n.alive || n.isOffMap) continue;
            const dist = Math.abs(n.x - md.stallX) + Math.abs(n.y - md.stallY);
            if (n.isExiled && dist <= 7) {
              this.beginPeddlerDeparture(true, 'exile raid', emitLog);
              return;
            }
            if (dist <= 4 && n.combatTargetId > 0 && !n.isNonLethalBrawl && !n.isTavernBrawl) {
              this.beginPeddlerDeparture(true, 'deadly skirmish', emitLog);
              return;
            }
          }
        }
      }
      if (this.tickCount >= md.stallCloseTick || (this.hour >= 20.5 && (this.tickCount - md.stallOpenTick) >= 140)) {
        this.beginPeddlerDeparture(false, '', emitLog);
      }
      return;
    }

    // departing or fleeing back to Outlands border
    if (md.moveCd > 0) { md.moveCd--; return; }
    if (md.x <= 1 || md.x >= this.w - 2 || md.y <= 1 || md.y >= this.h - 2 ||
        (Math.abs(md.x - md.entryX) + Math.abs(md.y - md.entryY) <= 1) ||
        md._stuckSteps >= 28) {
      md.active = false;
      md.phase = 'idle';
      md.x = -1;
      md.y = -1;
      md.rx = -1;
      md.ry = -1;
      md._stuckSteps = 0;
      return;
    }
    this.stepPeddlerToward(md.entryX, md.entryY);
    md.moveCd = md.phase === 'fleeing' ? 1 : 2;
  },

  tryExportSurplusAtMarket(npc, npcs = null) {
    const md = this.marketDay;
    if (!npc || !md || !md.active || md.phase !== 'open') return 0;
    let sold = 0;
    const inv = npc.inventory;
    if (inv) {
      const exportKeys = ['smokedMeat', 'smokedFish', 'grain', 'rations', 'curedLeather', 'ingot'];
      for (let i = 0; i < exportKeys.length && sold < 2; i++) {
        const k = exportKeys[i];
        const minKeep = (k === 'curedLeather' || k === 'ingot') ? 0 : 1;
        const avail = (inv[k] || 0) - minKeep;
        if (avail > 0) {
          const take = Math.min(avail, 2 - sold);
          sold += npc.consumeInventory ? npc.consumeInventory(k, take) : take;
          if (!npc.consumeInventory) inv[k] = Math.max(0, (inv[k] || 0) - take);
        }
      }
    }
    if (sold === 0 && (this.tavernAle || 0) >= 18) {
      const aleTake = Math.min(2, this.tavernAle - 14);
      if (aleTake > 0) {
        this.tavernAle = Math.max(0, this.tavernAle - aleTake);
        sold += aleTake;
      }
    }
    if (sold === 0 && this._storages && this._storages.length > 0) {
      const s = this.stats || {};
      const dryStored = (s.storedRations || 0) + (s.storedGrain || 0) + (s.storedSmokedMeat || 0) + (s.storedSmokedFish || 0);
      const roster = npcs || this._npcsRef || [];
      let livingPop = 0;
      for (let i = 0; i < roster.length; i++) {
        if (roster[i] && roster[i].alive && !roster[i].isOffMap) livingPop++;
      }
      if (dryStored > Math.max(18, livingPop * 1.5)) {
        const storeKeys = ['smokedMeat', 'smokedFish', 'grain', 'rations', 'curedLeather'];
        for (let si = 0; si < this._storages.length && sold < 2; si++) {
          const ref = this._storages[si];
          if (!ref || !this.inBounds(ref.x, ref.y)) continue;
          const tile = this.grid[ref.y][ref.x];
          if (!tile || tile.onFire || !tile.storage) continue;
          const st = tile.storage;
          for (let ki = 0; ki < storeKeys.length && sold < 2; ki++) {
            const k = storeKeys[ki];
            if ((st[k] || 0) >= 4) {
              const take = Math.min(2 - sold, st[k] - 2);
              st[k] = Math.max(0, st[k] - take);
              sold += take;
            }
          }
        }
      }
    }
    if (sold > 0) {
      md.exportsSold = (md.exportsSold || 0) + sold;
      if (this.stats) this.stats.marketExports = (this.stats.marketExports || 0) + sold;
      if (this.awardCivicMarks) this.awardCivicMarks(1, 'craft', true);
    }
    return sold;
  },

  tryBuyMarketWare(npc, npcs = null, log = null) {
    const md = this.marketDay;
    if (!npc || !md || !md.active || md.phase !== 'open') return '';
    let boughtName = '';

    // 1. Luxury Manor Decor for estate owners (< 3 decor upgrades)
    if ((md.stockDecor || 0) > 0 && npc.homeRoomId > 0 && this.getEstateIdForRoom && this.getEstateById) {
      const eid = this.getEstateIdForRoom(npc.homeRoomId);
      const est = eid > 0 ? this.getEstateById(eid) : null;
      const isCivic = Sim.isCivicEstate(est);
      if (est && !isCivic && (est.luxuryDecorCount || 0) < 3) {
        const eagerDecor = (est.tier || 1) >= 2 || (npc.hasTrait && (npc.hasTrait('covetous') || npc.hasTrait('hoarder') || npc.hasTrait('turf_builder') || npc.hasTrait('festive')));
        const detRoll = ((((this.tickCount || 0) * 37 + (npc.id || 0) * 97 + (md.peddlerSeed || 1) * 13) >>> 0) % 100);
        if (eagerDecor || detRoll < 45) {
          md.stockDecor = Math.max(0, md.stockDecor - 1);
          est.luxuryDecorCount = Math.min(3, (est.luxuryDecorCount || 0) + 1);
          est.comfort = Math.min(100, (est.comfort || 20) + 6);
          if (this.estateHistory && this.estateHistory[est.id]) {
            this.estateHistory[est.id].luxuryDecorCount = est.luxuryDecorCount;
            this.estateHistory[est.id].comfort = est.comfort;
          }
          if (npc.adjustFun) npc.adjustFun(14);
          if (npc.adjustPsyche) npc.adjustPsyche(6, 'general');
          boughtName = 'Luxury Tapestry';
        }
      }
    }

    // 2. Fine Whetstone / Tool Polish (3-day work efficiency boost)
    if (!boughtName && (md.stockWhetstone || 0) > 0 && this.tickCount >= (npc.whetstoneBoostUntil || 0)) {
      const isArtisan = npc.geniusRole === 'Blacksmith' || npc.geniusRole === 'Cultivator' || npc.geniusRole === 'Alchemist' ||
                        npc.calling === 'Hunter' || npc.calling === 'Mason' || npc.calling === 'Grove Tender' || npc.calling === 'Watchman';
      if (isArtisan) {
        md.stockWhetstone = Math.max(0, md.stockWhetstone - 1);
        npc.whetstoneBoostUntil = this.tickCount + (Sim.CONFIG.TICKS_PER_DAY || 840) * 3;
        if (npc.adjustFun) npc.adjustFun(10);
        if (npc.adjustPsyche) npc.adjustPsyche(4, 'general');
        boughtName = 'Fine Whetstone';
      }
    }

    // 3. Curios & Tomes (skill / Eureka awareness progression nudge)
    if (!boughtName && (md.stockTomes || 0) > 0 && !npc.isCommonfolk && npc.getStage && npc.getStage() !== 'Child') {
      md.stockTomes = Math.max(0, md.stockTomes - 1);
      npc.marketCurioCount = (npc.marketCurioCount || 0) + 1;
      if (npc.geniusRole === 'Sleuth' || npc.calling === 'Watchman') {
        npc.sleuthLessons = Math.min(3, (npc.sleuthLessons || 0) + 0.35);
      } else if (npc.geniusRole === 'Blacksmith' || npc.calling === 'Mason') {
        npc.blacksmithLessons = Math.min(3, (npc.blacksmithLessons || 0) + 0.35);
      } else if (npc.geniusRole === 'Cultivator' || npc.calling === 'Grove Tender') {
        npc.cultivatorLessons = Math.min(3, (npc.cultivatorLessons || 0) + 0.35);
      } else if (npc.memory) {
        npc.memory.stoneAwareness = Math.min(1.0, (npc.memory.stoneAwareness || 0) + 0.25);
        npc.memory.spoilAwareness = Math.min(1.0, (npc.memory.spoilAwareness || 0) + 0.25);
      }
      if (npc.adjustFun) npc.adjustFun(10);
      if (npc.adjustPsyche) npc.adjustPsyche(6, 'general');
      boughtName = 'Traveler\'s Tome';
    }

    // 4. Spiced Sweetmeats & Trinkets (Fun, Mood & Hunger treat)
    if (!boughtName && (md.stockSweetmeats || 0) > 0) {
      md.stockSweetmeats = Math.max(0, md.stockSweetmeats - 1);
      if (npc.adjustFun) npc.adjustFun(20);
      if (npc.adjustPsyche) npc.adjustPsyche(10, 'general');
      npc.hunger = Math.min(100, (npc.hunger || 50) + 12);
      boughtName = 'Spiced Sweetmeats';
    }

    if (boughtName) {
      md.tradesCount = (md.tradesCount || 0) + 1;
      if (this.stats) this.stats.marketTrades = (this.stats.marketTrades || 0) + 1;
    }
    return boughtName;
  },

  // v2.8.14: Deterministic traveling merchant interaction (exotic ware -> impulse trinket -> barter -> window shopping)
  resolveMerchantStallInteraction(npc, npcs = null, log = null) {
    const md = this.marketDay;
    if (!npc || !md || !md.active || md.phase !== 'open') {
      return { outcome: 'none', item: '', coinDelta: 0, psycheGain: 0 };
    }
    const seed = ((((this.tickCount || 0) * 73856093) ^ ((npc.id || 0) * 19349663) ^ (((md.peddlerSeed || md.visitCount || 1) | 0) * 83492791)) >>> 0);
    const coins = npc.coins !== undefined ? (npc.coins | 0) : 0;

    // 1. Existing exotic ware purchase (requires >= 4 pocket coin)
    if (coins >= 4) {
      const exotic = this.tryBuyMarketWare ? this.tryBuyMarketWare(npc, npcs, log) : '';
      if (exotic) {
        const spent = Math.min(coins, 5);
        npc.coins = Math.max(0, coins - spent);
        md.lastTradeTick = this.tickCount || 0;
        md.lastTradeLabel = `-${spent}c ${exotic}`;
        md.lastTradeX = npc.x;
        md.lastTradeY = npc.y;
        md.speechText = MERCHANT_DEAL_BARKS[seed % MERCHANT_DEAL_BARKS.length];
        md.speechUntilTick = (this.tickCount || 0) + 42;
        return { outcome: 'buy', item: exotic, coinDelta: -spent, psycheGain: 6 };
      }
    }

    // 2. Low-barrier impulse trinkets / treats (2-5 coin, +6..+10 psyche)
    if (coins >= 2) {
      let chosen = IMPULSE_TRINKETS[seed % IMPULSE_TRINKETS.length];
      if (chosen.cost > coins) {
        chosen = null;
        for (let i = 0; i < IMPULSE_TRINKETS.length; i++) {
          const cand = IMPULSE_TRINKETS[i];
          if (cand.cost <= coins && (!chosen || cand.cost < chosen.cost)) {
            chosen = cand;
          }
        }
      }
      if (chosen) {
        npc.coins = Math.max(0, coins - chosen.cost);
        if (npc.adjustPsyche) npc.adjustPsyche(chosen.psyche, 'general');
        if (npc.adjustFun) npc.adjustFun(chosen.fun);
        md.tradesCount = (md.tradesCount || 0) + 1;
        md.impulseCount = (md.impulseCount || 0) + 1;
        if (this.stats) this.stats.marketTrades = (this.stats.marketTrades || 0) + 1;
        md.lastTradeTick = this.tickCount || 0;
        md.lastTradeLabel = `-${chosen.cost}c ${chosen.name}`;
        md.lastTradeX = npc.x;
        md.lastTradeY = npc.y;
        md.speechText = MERCHANT_DEAL_BARKS[(seed >>> 3) % MERCHANT_DEAL_BARKS.length];
        md.speechUntilTick = (this.tickCount || 0) + 42;
        return { outcome: 'buy', item: chosen.name, coinDelta: -chosen.cost, psycheGain: chosen.psyche };
      }
    }

    // 3. Barter fallback for low-coin villagers carrying surplus forage/craft goods
    const inv = npc.inventory;
    if (inv) {
      for (let i = 0; i < BARTER_GOODS.length; i++) {
        const bg = BARTER_GOODS[i];
        const qty = inv[bg.key] || 0;
        if (qty >= bg.minQty) {
          if (npc.consumeInventory) npc.consumeInventory(bg.key, 1);
          else inv[bg.key] = Math.max(0, qty - 1);
          npc.coins = coins + bg.coins;
          if (npc.adjustPsyche) npc.adjustPsyche(4, 'general');
          if (npc.adjustFun) npc.adjustFun(6);
          md.tradesCount = (md.tradesCount || 0) + 1;
          md.barterCount = (md.barterCount || 0) + 1;
          md.exportsSold = (md.exportsSold || 0) + 1;
          if (this.stats) {
            this.stats.marketTrades = (this.stats.marketTrades || 0) + 1;
            this.stats.marketExports = (this.stats.marketExports || 0) + 1;
          }
          md.lastTradeTick = this.tickCount || 0;
          md.lastTradeLabel = `+${bg.coins}c`;
          md.lastTradeX = npc.x;
          md.lastTradeY = npc.y;
          md.speechText = MERCHANT_DEAL_BARKS[(seed >>> 5) % MERCHANT_DEAL_BARKS.length];
          md.speechUntilTick = (this.tickCount || 0) + 42;
          return { outcome: 'barter', item: bg.label, coinDelta: bg.coins, psycheGain: 4 };
        }
      }
    }

    // 4. Window shopping (no coin, no surplus goods)
    if (npc.adjustFun) npc.adjustFun(6);
    if (npc.adjustPsyche) npc.adjustPsyche(2, 'general');
    return { outcome: 'window', item: '', coinDelta: 0, psycheGain: 2 };
  },

  // --- v2.8.0: District Zoning ("Town-Planning Brush") Zero-Alloc Helpers ---
  getZoneAt(x, y) {
    if (!this.zoneGrid || !this.inBounds(x, y)) return 0;
    return this.zoneGrid[(y | 0) * this.w + (x | 0)] || 0;
  },

  isMarkedForClear(x, y) {
    if (!this.clearGrid || !this.inBounds(x, y)) return false;
    return this.clearGrid[(y | 0) * this.w + (x | 0)] === 1;
  },

  recountZoneGrids() {
    let plaza = 0, estates = 0, craft = 0, commons = 0, municipal = 0, clear = 0;
    if (this.zoneGrid) {
      for (let i = 0; i < this.zoneGrid.length; i++) {
        const z = this.zoneGrid[i];
        if (z === 1) plaza++;
        else if (z === 2) estates++;
        else if (z === 3) craft++;
        else if (z === 4) commons++;
        else if (z === 5) municipal++;
      }
    }
    if (this.clearGrid) {
      for (let i = 0; i < this.clearGrid.length; i++) {
        if (this.clearGrid[i] === 1) clear++;
      }
    }
    const zc = plaza + estates + craft + commons + municipal;
    this._zonedTileCount = zc;
    this._clearTileCount = clear;
    if (!this._zoneCounts) this._zoneCounts = { plaza: 0, estates: 0, craft: 0, commons: 0, municipal: 0, clear: 0 };
    this._zoneCounts.plaza = plaza;
    this._zoneCounts.estates = estates;
    this._zoneCounts.craft = craft;
    this._zoneCounts.commons = commons;
    this._zoneCounts.municipal = municipal;
    this._zoneCounts.clear = clear;
    this._zoneOverlayDirty = true;
    this._craftBbox = null;
    return { zoned: zc, clear };
  },

  getZoneCounts() {
    if (!this._zoneCounts) this.recountZoneGrids();
    const c = this._zoneCounts;
    return { plaza: c.plaza, estates: c.estates, craft: c.craft, commons: c.commons, municipal: c.municipal || 0, clear: c.clear };
  },

  getPreferredZoneForPlaceable(kind) {
    if (kind === 'pillory') return 5;
    if (kind === 'arena' || kind === 'archery_butt' || kind === 'bard_stage' ||
        kind === 'dice_table' || kind === 'flower_trough' || kind === 'founders_statue' ||
        kind === 'carved_lantern') {
      return 1;
    }
    return 0;
  },

  paintZoneRect(x0, y0, x1, y1, tool) {
    if (!this.zoneGrid || !this.clearGrid) return 0;
    const T = Sim.CONFIG.TILES;
    let mode = 'zone';
    let targetZone = 0;
    let onlyZone = 0;
    if (typeof tool === 'string' && tool.indexOf('erase_only:') === 0) {
      const sub = tool.slice(11);
      if (sub === 'clear') {
        mode = 'erase_clear';
      } else if (sub === 'erase' || sub === '0' || sub === 'unzoned') {
        mode = 'erase';
      } else if (sub === 'plaza' || sub === '1') {
        mode = 'erase_zone'; onlyZone = 1;
      } else if (sub === 'estates' || sub === '2') {
        mode = 'erase_zone'; onlyZone = 2;
      } else if (sub === 'craft' || sub === '3') {
        mode = 'erase_zone'; onlyZone = 3;
      } else if (sub === 'commons' || sub === '4') {
        mode = 'erase_zone'; onlyZone = 4;
      } else if (sub === 'municipal' || sub === '5') {
        mode = 'erase_zone'; onlyZone = 5;
      } else {
        return 0;
      }
    } else if (tool === 'clear') {
      mode = 'clear';
    } else if (tool === 'erase' || tool === 0 || tool === '0' || tool === 'unzoned') {
      mode = 'erase';
    } else if (tool === 'plaza' || tool === 1 || tool === '1') {
      targetZone = 1;
    } else if (tool === 'estates' || tool === 2 || tool === '2') {
      targetZone = 2;
    } else if (tool === 'craft' || tool === 3 || tool === '3') {
      targetZone = 3;
    } else if (tool === 'commons' || tool === 4 || tool === '4') {
      targetZone = 4;
    } else if (tool === 'municipal' || tool === 5 || tool === '5') {
      targetZone = 5;
    } else {
      return 0;
    }

    const minX = Math.max(0, Math.min(x0 | 0, x1 | 0));
    const maxX = Math.min(this.w - 1, Math.max(x0 | 0, x1 | 0));
    const minY = Math.max(0, Math.min(y0 | 0, y1 | 0));
    const maxY = Math.min(this.h - 1, Math.max(y0 | 0, y1 | 0));
    if (minX > maxX || minY > maxY) return 0;

    let changed = 0;
    if (!this._zoneCounts) this.recountZoneGrids();
    const zcObj = this._zoneCounts;
    if (zcObj.municipal === undefined) zcObj.municipal = 0;
    for (let y = minY; y <= maxY; y++) {
      const rOff = y * this.w;
      const row = this.grid[y];
      for (let x = minX; x <= maxX; x++) {
        if (this.isTileUnlocked && !this.isTileUnlocked(x, y)) continue;
        const idx = rOff + x;
        if (mode === 'erase_clear') {
          if (this.clearGrid[idx] !== 0) {
            this.clearGrid[idx] = 0;
            this._clearTileCount = Math.max(0, this._clearTileCount - 1);
            zcObj.clear = Math.max(0, zcObj.clear - 1);
            changed++;
          }
        } else if (mode === 'erase_zone') {
          const prevZ = this.zoneGrid[idx];
          if (prevZ === onlyZone) {
            this.zoneGrid[idx] = 0;
            this._zonedTileCount = Math.max(0, this._zonedTileCount - 1);
            if (prevZ === 1) zcObj.plaza = Math.max(0, zcObj.plaza - 1);
            else if (prevZ === 2) zcObj.estates = Math.max(0, zcObj.estates - 1);
            else if (prevZ === 3) zcObj.craft = Math.max(0, zcObj.craft - 1);
            else if (prevZ === 4) zcObj.commons = Math.max(0, zcObj.commons - 1);
            else if (prevZ === 5) zcObj.municipal = Math.max(0, zcObj.municipal - 1);
            changed++;
          }
        } else if (mode === 'erase') {
          const prevZ = this.zoneGrid[idx];
          const prevC = this.clearGrid[idx];
          if (prevZ !== 0) {
            this.zoneGrid[idx] = 0;
            this._zonedTileCount = Math.max(0, this._zonedTileCount - 1);
            if (prevZ === 1) zcObj.plaza = Math.max(0, zcObj.plaza - 1);
            else if (prevZ === 2) zcObj.estates = Math.max(0, zcObj.estates - 1);
            else if (prevZ === 3) zcObj.craft = Math.max(0, zcObj.craft - 1);
            else if (prevZ === 4) zcObj.commons = Math.max(0, zcObj.commons - 1);
            else if (prevZ === 5) zcObj.municipal = Math.max(0, zcObj.municipal - 1);
            changed++;
          }
          if (prevC !== 0) {
            this.clearGrid[idx] = 0;
            this._clearTileCount = Math.max(0, this._clearTileCount - 1);
            zcObj.clear = Math.max(0, zcObj.clear - 1);
            if (prevZ === 0) changed++;
          }
        } else if (mode === 'clear') {
          if (!this.isTileClearable(x, y, this._npcsRef)) continue;
          if (this.clearGrid[idx] !== 1) {
            this.clearGrid[idx] = 1;
            this._clearTileCount++;
            zcObj.clear++;
            changed++;
          }
        } else {
          const prevZ = this.zoneGrid[idx];
          if (prevZ !== targetZone) {
            this.zoneGrid[idx] = targetZone;
            if (prevZ === 1) zcObj.plaza = Math.max(0, zcObj.plaza - 1);
            else if (prevZ === 2) zcObj.estates = Math.max(0, zcObj.estates - 1);
            else if (prevZ === 3) zcObj.craft = Math.max(0, zcObj.craft - 1);
            else if (prevZ === 4) zcObj.commons = Math.max(0, zcObj.commons - 1);
            else if (prevZ === 5) zcObj.municipal = Math.max(0, zcObj.municipal - 1);
            if (targetZone === 1) zcObj.plaza++;
            else if (targetZone === 2) zcObj.estates++;
            else if (targetZone === 3) zcObj.craft++;
            else if (targetZone === 4) zcObj.commons++;
            else if (targetZone === 5) zcObj.municipal++;
            if (prevZ === 0 && targetZone > 0) this._zonedTileCount++;
            else if (prevZ > 0 && targetZone === 0) this._zonedTileCount = Math.max(0, this._zonedTileCount - 1);
            changed++;
          }
        }
      }
    }
    if (changed > 0) {
      this._zoneOverlayDirty = true;
    this._craftBbox = null;
      if (targetZone === 3 && this.civicPetition && this.civicPetition.active && this.civicPetition.id === 'zone_craft' && this.evaluateCivicPetition) {
        this.evaluateCivicPetition(this._npcsRef, this.log);
      }
    }
    return changed;
  },

  paintZoneBrush(cx, cy, tool, brushSize = 1) {
    if (!this.inBounds(cx, cy)) return 0;
    const size = (brushSize >= 5) ? 5 : ((brushSize >= 3) ? 3 : 1);
    const half = size >> 1;
    return this.paintZoneRect((cx | 0) - half, (cy | 0) - half, (cx | 0) + half, (cy | 0) + half, tool);
  },

  scoreFootprintForZone(x0, y0, w, h, category = 'residential') {
    const buf = this._zoneScoreBuf || (this._zoneScoreBuf = {
      plaza: 0, estates: 0, craft: 0, commons: 0, municipal: 0, unzoned: 0,
      total: 0, dominantZone: 0, bonus: 0, restricted: false, encroachedZone: 0
    });
    buf.plaza = 0; buf.estates = 0; buf.craft = 0; buf.commons = 0; buf.municipal = 0; buf.unzoned = 0;
    buf.total = 0; buf.dominantZone = 0; buf.bonus = 0; buf.restricted = false; buf.encroachedZone = 0;
    if (!this.zoneGrid || this._zonedTileCount <= 0) return buf;

    const minY = Math.max(0, y0 | 0);
    const maxY = Math.min(this.h - 1, (y0 | 0) + Math.max(1, h | 0) - 1);
    const minX = Math.max(0, x0 | 0);
    const maxX = Math.min(this.w - 1, (x0 | 0) + Math.max(1, w | 0) - 1);
    for (let y = minY; y <= maxY; y++) {
      const rOff = y * this.w;
      for (let x = minX; x <= maxX; x++) {
        const z = this.zoneGrid[rOff + x];
        buf.total++;
        if (z === 1) buf.plaza++;
        else if (z === 2) buf.estates++;
        else if (z === 3) buf.craft++;
        else if (z === 4) buf.commons++;
        else if (z === 5) buf.municipal++;
        else buf.unzoned++;
      }
    }
    if (buf.total <= 0) return buf;

    let maxCnt = buf.unzoned;
    buf.dominantZone = 0;
    if (buf.plaza > maxCnt) { maxCnt = buf.plaza; buf.dominantZone = 1; }
    if (buf.estates > maxCnt) { maxCnt = buf.estates; buf.dominantZone = 2; }
    if (buf.craft > maxCnt) { maxCnt = buf.craft; buf.dominantZone = 3; }
    if (buf.commons > maxCnt) { maxCnt = buf.commons; buf.dominantZone = 4; }
    if (buf.municipal > maxCnt) { maxCnt = buf.municipal; buf.dominantZone = 5; }

    const inv = 1 / buf.total;
    const fPlaza = buf.plaza * inv;
    const fEst = buf.estates * inv;
    const fCraft = buf.craft * inv;
    const fCom = buf.commons * inv;
    const fMun = buf.municipal * inv;

    if (category === 'residential') {
      buf.bonus = fEst * 160 + (buf.estates === buf.total ? 40 : 0) - (buf.plaza > 0 ? 250 : 0) - (buf.craft > 0 ? 220 : 0) - (buf.commons > 0 ? 280 : 0) - (buf.municipal > 0 ? 260 : 0);
      buf.restricted = (buf.plaza > 0 || buf.craft > 0 || buf.commons > 0 || buf.municipal > 0);
      buf.encroachedZone = buf.commons > 0 ? 4 : (buf.municipal > 0 ? 5 : (buf.plaza > 0 ? 1 : (buf.craft > 0 ? 3 : 0)));
    } else if (category === 'civic_plaza') {
      buf.bonus = fPlaza * 260 + (buf.plaza === buf.total ? 80 : 0) - (buf.craft > 0 ? 200 : 0) - (buf.estates > 0 ? 280 : 0) - (buf.commons > 0 ? 320 : 0) - (buf.municipal > 0 ? 260 : 0);
      buf.restricted = (buf.commons > 0 || buf.estates > 0 || buf.municipal > 0);
      buf.encroachedZone = buf.commons > 0 ? 4 : (buf.estates > 0 ? 2 : (buf.municipal > 0 ? 5 : 0));
    } else if (category === 'craft') {
      buf.bonus = fCraft * 200 + (buf.craft === buf.total ? 50 : 0) - (buf.plaza > 0 ? 260 : 0) - (buf.estates > 0 ? 260 : 0) - (buf.commons > 0 ? 300 : 0) - (buf.municipal > 0 ? 260 : 0);
      buf.restricted = (buf.plaza > 0 || buf.estates > 0 || buf.commons > 0 || buf.municipal > 0);
      buf.encroachedZone = buf.commons > 0 ? 4 : (buf.municipal > 0 ? 5 : (buf.plaza > 0 ? 1 : (buf.estates > 0 ? 2 : 0)));
    } else if (category === 'boarding_hall') {
      buf.restricted = (buf.commons > 0 || buf.plaza > 0 || buf.craft > 0 || buf.municipal > 0);
      buf.encroachedZone = buf.commons > 0 ? 4 : (buf.municipal > 0 ? 5 : (buf.plaza > 0 ? 1 : (buf.craft > 0 ? 3 : 0)));
      buf.bonus = fEst * 140 - (buf.restricted ? 260 : 0);
    } else if (category === 'municipal' || category === 'civic_gaol') {
      buf.bonus = fMun * 260 + (buf.municipal === buf.total ? 80 : 0) - (buf.plaza > 0 ? 260 : 0) - (buf.estates > 0 ? 280 : 0) - (buf.craft > 0 ? 240 : 0) - (buf.commons > 0 ? 320 : 0);
      buf.restricted = (buf.plaza > 0 || buf.estates > 0 || buf.craft > 0 || buf.commons > 0);
      buf.encroachedZone = buf.commons > 0 ? 4 : (buf.estates > 0 ? 2 : (buf.plaza > 0 ? 1 : (buf.craft > 0 ? 3 : 0)));
    } else if (category === 'decor') {
      buf.bonus = fPlaza * 120 - (buf.craft > 0 ? 30 : 0) - (buf.commons > 0 ? 200 : 0) - (buf.municipal > 0 ? 120 : 0);
      buf.restricted = (buf.commons > 0 || buf.municipal > 0);
      buf.encroachedZone = buf.commons > 0 ? 4 : (buf.municipal > 0 ? 5 : 0);
    } else if (category === 'cemetery') {
      buf.bonus = fCom * 260 + (buf.commons === buf.total ? 80 : 0)
        - (buf.plaza > 0 ? 320 : 0) - (buf.estates > 0 ? 320 : 0)
        - (buf.craft > 0 ? 300 : 0) - (buf.municipal > 0 ? 320 : 0);
      buf.restricted = (buf.plaza > 0 || buf.estates > 0 || buf.craft > 0 || buf.municipal > 0);
      buf.encroachedZone = buf.municipal > 0 ? 5 : (buf.plaza > 0 ? 1 : (buf.estates > 0 ? 2 : (buf.craft > 0 ? 3 : 0)));
    }
    return buf;
  },

  isTileOwnedOrOccupied(x, y, npcs = null) {
    if (!this.inBounds(x, y)) return true;
    const T = Sim.CONFIG.TILES;
    const idx = (y | 0) * this.w + (x | 0);
    const tile = this.grid[y][x];
    if (!tile) return true;
    const tp = tile.type;

    if (this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(x, y, '', 0, 0, 0, 0, 0, true)) return true;
    if (this.isTileInActiveCivicProject && this.isTileInActiveCivicProject(x, y, 0)) return true;
    if (tile.industrialWorkshopId > 0 || (tp && tp.isIndustrialCore)) return true;
    if (tile.playerPropId > 0 || tile.arenaId > 0 || (tp && (tp.isPlayerPlaceable || tp.isArenaFloor))) return true;
    if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(x, y)) return true;
    if (tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK || tp === T.MEMORIAL ||
        tp === T.FISHING_DOCK || tp === T.FISH_TRAP ||
        (this.isSpecialistPropTile && this.isSpecialistPropTile(tp)) ||
        tp === T.ANVIL || tp === T.BLOOMERY || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER) {
      return true;
    }

    const roster = npcs || this._npcsRef;
    let estId = 0;
    if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) estId = this.structureEstateGrid[idx];
    else if (this.roomGrid && this.roomGrid[idx] > 0 && this.getEstateIdForRoom) estId = this.getEstateIdForRoom(this.roomGrid[idx]);
    else if (this.wallBordersIndoorRoom && this.getEstateIdForRoom) {
      const adjRm = this.wallBordersIndoorRoom(x, y);
      if (adjRm > 0) estId = this.getEstateIdForRoom(adjRm);
    }

    if (estId > 0) {
      const est = this.getEstateById ? this.getEstateById(estId) : null;
      if (est && (est.condemnedForDemolition || est.derelictForSalvage)) return false;
      if (est) {
        let hasActiveClaimant = false;
        const isActiveNpc = (nid) => {
          if (!nid || nid <= 0) return false;
          if (!roster || roster.length === 0) return true;
          const o = roster[nid - 1];
          if (!o) {
            for (let ri = 0; ri < roster.length; ri++) {
              const cand = roster[ri];
              if (cand && cand.id === nid) {
                return Boolean(cand.alive && !cand.isExiled && !cand.isOffMap && !cand.fleeingToOutlands && !cand.isCondemned);
              }
            }
            return false;
          }
          return Boolean(o.alive && !o.isExiled && !o.isOffMap && !o.fleeingToOutlands && !o.isCondemned);
        };
        if (est.ownerId > 0 && isActiveNpc(est.ownerId)) hasActiveClaimant = true;
        if (!hasActiveClaimant && Array.isArray(est.owners)) {
          for (let oi = 0; oi < est.owners.length; oi++) {
            if (isActiveNpc(est.owners[oi])) { hasActiveClaimant = true; break; }
          }
        }
        if (!hasActiveClaimant && Array.isArray(est.residents)) {
          for (let ri = 0; ri < est.residents.length; ri++) {
            const rv = est.residents[ri];
            const rid = (rv && typeof rv === 'object') ? rv.id : rv;
            if (isActiveNpc(rid)) { hasActiveClaimant = true; break; }
          }
        }
        if (!hasActiveClaimant && !est.isVacant && est.ownerId <= 0 &&
            (!Array.isArray(est.owners) || est.owners.length === 0) &&
            (!Array.isArray(est.residents) || est.residents.length === 0)) {
          hasActiveClaimant = true;
        }
        if (hasActiveClaimant) return true;
      }
      if (tile.roomId > 0 && roster) {
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (o && o.alive && !o.isExiled && !o.isOffMap && !o.fleeingToOutlands && o.homeRoomId === tile.roomId) return true;
        }
      }
    }

    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isExiled || o.isOffMap || o.fleeingToOutlands || o.isCondemned) continue;
        if (o.homeProject) {
          const hp = o.homeProject;
          if (x >= hp.x0 && x < hp.x0 + hp.w && y >= hp.y0 && y < hp.y0 + hp.h) return true;
        }
        if (tile.roomId > 0 && o.homeRoomId === tile.roomId) return true;
      }
    }

    // Check abandoned sites list — if tile is explicitly inside an abandoned non-owned site, allow clearing
    if (estId === 0 && (tp === T.HEARTH || tp === T.BED) && tile.isIndoors) return true;
    return false;
  },

  isPlayerPlacedPropTile(tile, ignorePropId = 0) {
    if (!tile) return false;
    if (ignorePropId > 0 && tile.playerPropId === ignorePropId) return false;
    if (tile.playerPropId > 0) return true;
    const tp = tile.type;
    return Boolean(tp && (tp.isPlayerPlaceable || tp.isDecorProp));
  },

  hasPlayerPropInFootprint(x0, y0, w, h, ignorePropId = 0) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (!this.inBounds(x, y)) continue;
        if (this.isPlayerPlacedPropTile(this.grid[y][x], ignorePropId)) return true;
      }
    }
    return false;
  },

  getDryingRackCapInfo(npcs = null, excludeNpcId = 0) {
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcsRef || [];
    let completed = 0;
    if (this._storageTiles && this._storageTiles.length > 0) {
      for (let i = 0; i < this._storageTiles.length; i++) {
        const ref = this._storageTiles[i];
        if (!ref || !this.inBounds(ref.x, ref.y)) continue;
        const t = this.grid[ref.y][ref.x];
        if (t && t.type === T.DRYING_RACK && !t.onFire) completed++;
      }
    } else if (this.grid) {
      for (let y = 0; y < this.h; y++) {
        const row = this.grid[y];
        for (let x = 0; x < this.w; x++) {
          const t = row[x];
          if (t && t.type === T.DRYING_RACK && !t.onFire) completed++;
        }
      }
    }
    let alivePop = 0;
    let planned = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled) continue;
      alivePop++;
      if (o.id !== excludeNpcId &&
          o._errandDomain === 'camp_storage' &&
          o._errandStruct === T.DRYING_RACK.name &&
          this.tickCount < (o._errandUntil || 0)) {
        planned++;
      }
    }
    if (alivePop < 1) alivePop = 1;
    const hasSmokehouse = this.countIndustrialWorkshops ? (this.countIndustrialWorkshops('smokehouse') > 0) : false;
    const cap = hasSmokehouse ? 2 : Math.max(4, Math.ceil(alivePop / 4));
    const count = completed + planned;
    return { count, completed, planned, alivePop, cap, hasSmokehouse, atCap: count >= cap };
  },

  clearSingleClearMark(x, y) {
    if (!this.clearGrid || !this.inBounds(x, y)) return false;
    const idx = (y | 0) * this.w + (x | 0);
    if (this.clearGrid[idx] !== 1) return false;
    this.clearGrid[idx] = 0;
    this._clearTileCount = Math.max(0, (this._clearTileCount || 0) - 1);
    if (this._zoneCounts) this._zoneCounts.clear = Math.max(0, (this._zoneCounts.clear || 0) - 1);
    this._zoneOverlayDirty = true;
    this._craftBbox = null;
    return true;
  },

  pruneStaleClearMarks(npcs = null) {
    if (!this.clearGrid || (this._clearTileCount || 0) <= 0) return 0;
    const roster = npcs || this._npcsRef || null;
    const W = this.w;
    const H = this.h;
    let pruned = 0;
    for (let y = 0; y < H; y++) {
      const rOff = y * W;
      for (let x = 0; x < W; x++) {
        if (this.clearGrid[rOff + x] !== 1) continue;
        if (!this.isTileClearable(x, y, roster)) {
          this.clearSingleClearMark(x, y);
          pruned++;
        }
      }
    }
    return pruned;
  },

  isTileClearable(x, y, npcs = null) {
    if (!this.inBounds(x, y)) return false;
    if (this.isTileUnlocked && !this.isTileUnlocked(x, y)) return false;
    const idx = (y | 0) * this.w + (x | 0);
    const t = this.grid[y][x];
    if (!t || t.onFire) return false;
    const T = Sim.CONFIG.TILES;
    const tp = t.type;
    if (!tp) return false;

    // Hard-reject terrain, water, bridges, herb patches, grass/ash, and bare non-road dirt
    if (tp === T.WATER || tp === T.CLIFF ||
        tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
        tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H ||
        tp === T.HERB_PATCH) {
      return false;
    }
    const hasSeasonalDecor = Boolean(this.seasonalDecorGrid && this.seasonalDecorGrid[idx] > 0);
    const isPlayerRoadTile = (tp === T.PACKED_ROAD || Boolean(tp.isPlayerRoad));
    const isRoadTile = isPlayerRoadTile || (tp === T.COBBLE_ROAD) ||
      (this.roadGrid && this.roadGrid[idx] > 0) ||
      (tp === T.DIRT && Boolean(t.isRoadDirt));
    if ((tp === T.GRASS || tp === T.ASH) && !hasSeasonalDecor) return false;
    if (tp === T.DIRT && !isRoadTile && !hasSeasonalDecor) return false;

    // Protect player-placed props/decor (except player-placed roads, which Clear removes), industrial workshops, arenas, crime scenes, cemeteries, civic landmarks & specialist props
    if (t.industrialWorkshopId > 0 || (tp && tp.isIndustrialCore)) return false;
    if (!isPlayerRoadTile && (this.isPlayerPlacedPropTile(t) || t.arenaId > 0 || (tp && tp.isArenaFloor))) return false;
    // v3.3.3: Allow clearing abandoned empty Autopsy Morgue Slabs (never occupied, active Undertaker's, or active crime-scene tiles)
    if (tp === T.MORGUE_SLAB) {
      if (t.morgueBody || t.crimeScene) return false;
      if (this.cemeteryGrid && this.cemeteryGrid[idx] > 0) return false;
      const slabOwnerActive = Boolean(t.morgueOwnerId > 0 && this.isSpecialistPropOwnerActive &&
        this.isSpecialistPropOwnerActive(T.MORGUE_SLAB, t.morgueOwnerId));
      return !slabOwnerActive;
    }
    if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(x, y)) return false;
    if (tp === T.MEMORIAL || tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
        tp === T.FISHING_DOCK || tp === T.FISH_TRAP || Boolean(t.fishTrap) ||
        tp === T.TOWN_WELL || tp === T.MARKET_STALL || tp === T.NOTICE_BOARD) {
      return false;
    }
    if (this.cemeteryGrid && this.cemeteryGrid[idx] > 0) return false;
    if (isPlayerRoadTile) return true;
    if (this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(x, y, '', 0, 0, 0, 0, 0, true)) return false;

    const isStrayOutdoorProp = !t.isIndoors &&
      (!this.roomGrid || this.roomGrid[idx] === 0) &&
      (!this.structureEstateGrid || this.structureEstateGrid[idx] === 0) &&
      (tp === T.MOOT_BENCH || tp === T.TAVERN_TABLE || tp === T.BAR_COUNTER ||
       tp === T.BED || tp === T.HEARTH || tp === T.BREWING_VAT || tp === T.HALL_CARPET ||
       tp === T.LOFT_STAIRS);
    if (!isStrayOutdoorProp && this.isSpecialistPropTile && this.isSpecialistPropTile(tp)) return false;
    if (tp === T.ANVIL || tp === T.BLOOMERY || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER) return false;

    const isOutdoorLamp = (tp === T.TORCH_POST || tp === T.STONE_BRAZIER) && !t.isIndoors;
    if (hasSeasonalDecor || isOutdoorLamp || isStrayOutdoorProp) {
      if ((this.roomGrid && this.roomGrid[idx] > 0) || (this.structureEstateGrid && this.structureEstateGrid[idx] > 0)) {
        return false;
      }
      return true;
    }

    // Reject all claimed/occupied structures, active buildings, and active home/civic projects
    if (this.isTileOwnedOrOccupied(x, y, npcs)) return false;

    // Only accept genuinely removable objects: trees, berry bushes, rocks/ore, stumps, unclaimed ruins/debris, unwanted roads
    const isNaturalClearable = (tp === T.TREE || tp === T.IRONWOOD_TREE || tp === T.BERRY_BUSH ||
      tp === T.STONE_NODE || tp === T.IRON_ORE ||
      (T.STUMP && tp === T.STUMP) || Boolean(t.hadTreeStump && isRoadTile));
    const isRuin = (Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp) ||
      tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL || tp === T.STONE_WALL ||
      tp === T.ASHLAR_WALL || tp === T.WOOD_DOOR || tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR ||
      tp === T.WOOD_CRATE || tp === T.DRYING_RACK || tp === T.STONE_GRANARY ||
      tp === T.HEARTH || tp === T.BED || tp === T.CAMPFIRE);
    return isNaturalClearable || isRuin || isRoadTile;
  },

  isClearableTargetTile(x, y, npcs = null) {
    if (!this.inBounds(x, y) || !this.clearGrid) return false;
    const idx = (y | 0) * this.w + (x | 0);
    if (this.clearGrid[idx] !== 1) return false;
    return this.isTileClearable(x, y, npcs);
  },

  // --- v2.9.0 / v2.9.1: THE INDUSTRIAL QUARTER & ESTATE STOCKPILE HELPERS ---

  getVillageStockpileCount(matKey) {
    return this.getVillageMaterialAvailable(matKey, null);
  },

  consumeVillageStockpile(matKey, qty) {
    return this.consumeVillageMaterial(matKey, qty, null);
  },

  countIndustrialWorkshops(kind = '') {
    const list = this.industrialWorkshops;
    if (!Array.isArray(list) || list.length === 0) return 0;
    if (!kind) return list.length;
    let c = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].kind === kind) c++;
    }
    return c;
  },

  hasMasonsYard() {
    return this.countIndustrialWorkshops('masons_yard') > 0;
  },

  getIndustrialEfficiencyBonus() {
    const hasYard = this.hasMasonsYard();
    return {
      hasMasonsYard: hasYard,
      buildCooldownMult: hasYard ? 0.75 : 1.0,
      materialDiscount: hasYard ? 1 : 0
    };
  },

  getIndustrialWorkshopCost(kind) {
    const defs = Sim.CONFIG && Sim.CONFIG.INDUSTRIAL_WORKSHOPS;
    const def = defs && defs[kind];
    if (!def) return null;
    const discount = (this.hasMasonsYard() && kind !== 'masons_yard') ? 1 : 0;
    const tier = def.tier || 2;
    if (tier === 1) {
      return {
        tier: 1,
        wood: (def.woodCost || 0) > 0 ? Math.max(1, def.woodCost - discount) : 0,
        stone: (def.stoneCost || 0) > 0 ? Math.max(1, def.stoneCost - discount) : 0,
        hardwood: 0,
        ashlar: 0
      };
    }
    return {
      tier: 2,
      wood: 0,
      stone: 0,
      hardwood: Math.max(2, (def.hardwoodCost || 4) - discount),
      ashlar: Math.max(2, (def.ashlarCost || 4) - discount)
    };
  },

  getFacilityFillRatio(kind) {
    const list = this.industrialWorkshops;
    if (!Array.isArray(list) || list.length === 0) return 0;
    let totalUsed = 0;
    let totalCap = 0;
    for (let i = 0; i < list.length; i++) {
      const ws = list[i];
      if (!ws || ws.kind !== kind) continue;
      if (!this.inBounds(ws.cx, ws.cy)) continue;
      const t = this.grid[ws.cy][ws.cx];
      if (!t || t.onFire || !t.storage) continue;
      const cap = this.getEffectiveStorageCap ? this.getEffectiveStorageCap(t) : (t.type.cap || 0);
      if (cap <= 0) continue;
      totalCap += cap;
      totalUsed += this.getStorageUsed ? this.getStorageUsed(t.storage) : 0;
    }
    return totalCap > 0 ? (totalUsed / totalCap) : 0;
  },

  // v2.9.6h: Decouple first Smokehouse build trigger from live rawMeat backlog (hunts/cured/rotted/day maturity)
  isSmokehouseMature() {
    if ((this.day || 1) >= 5) return true;
    const st = this.stats;
    if (!st) return false;
    return Boolean(
      (st.hunts || 0) >= 3 ||
      (st.lifetimeCured || 0) >= 8 ||
      (st.lifetimeRotted || 0) >= 15 ||
      (st.fishCatches || 0) >= 4
    );
  },

  canBuildNextFacility(kind) {
    const defs = Sim.CONFIG && Sim.CONFIG.INDUSTRIAL_WORKSHOPS;
    const def = defs && defs[kind];
    if (!def) return false;
    const existingCount = this.countIndustrialWorkshops(kind);
    if (existingCount >= (def.maxCount || 1)) return false;
    if (def.retired || def.municipalOffice) {
      return false;
    }
    if (def.craftOnly) {
      const minTiles = (def.w || 3) * (def.h || 3);
      if (!this._zonedTileCount || !this._zoneCounts || (this._zoneCounts.craft || 0) < minTiles) {
        return false;
      }
    }
    if (existingCount === 0) {
      if (kind === 'grain_silo') {
        const st = this.stats;
        const hasGrainNeed = Boolean(st && ((st.storedGrain || 0) >= 6 ||
          ((st.storedBerries || 0) + (st.storedRations || 0) + (st.storedGrain || 0)) >= 20));
        const hasPlots = Boolean(this._cropPlots && this._cropPlots.length > 0);
        return hasGrainNeed || hasPlots;
      }
      if (kind === 'smokehouse') {
        const st = this.stats;
        return Boolean(
          (this.isSmokehouseMature && this.isSmokehouseMature()) ||
          (st && (st.storedHardwood || 0) >= 4 && (st.storedAshlar || 0) >= 4)
        );
      }
      return true;
    }
    const thresh = def.fillThreshold || 0;
    if (thresh > 0) {
      const list = this.industrialWorkshops;
      for (let i = 0; i < list.length; i++) {
        const ws = list[i];
        if (!ws || ws.kind !== kind) continue;
        if (!this.inBounds(ws.cx, ws.cy)) return false;
        const t = this.grid[ws.cy][ws.cx];
        if (!t || t.onFire || !t.storage) return false;
        const cap = this.getEffectiveStorageCap ? this.getEffectiveStorageCap(t) : (t.type.cap || 0);
        const used = this.getStorageUsed ? this.getStorageUsed(t.storage) : 0;
        if (cap <= 0 || (used / cap) < thresh) return false;
      }
    }
    return true;
  },

  isTileInIndustrialWorkshopZone(x, y, pad = 0) {
    if (!this.inBounds(x, y)) return false;
    const t = this.grid[y] && this.grid[y][x];
    if (t && t.industrialWorkshopId > 0) return true;
    const list = this.industrialWorkshops;
    if (!Array.isArray(list) || list.length === 0) return false;
    for (let i = 0; i < list.length; i++) {
      const ws = list[i];
      if (!ws) continue;
      if (x >= ws.x0 - pad && x < ws.x0 + ws.w + pad && y >= ws.y0 - pad && y < ws.y0 + ws.h + pad) {
        return true;
      }
    }
    return false;
  },

  getVillageMaterialAvailable(matKey, npc = null) {
    if (!matKey) return 0;
    let total = (npc && npc.inventory && npc.inventory[matKey] > 0) ? npc.inventory[matKey] : 0;
    if (this._storageTiles && this._storageTiles.length > 0) {
      for (let i = 0; i < this._storageTiles.length; i++) {
        const ref = this._storageTiles[i];
        if (!ref || !this.inBounds(ref.x, ref.y)) continue;
        const t = this.grid[ref.y][ref.x];
        if (t && !t.onFire && t.storage && t.storage[matKey] > 0) {
          total += t.storage[matKey];
        }
      }
      return total;
    }
    if (!this.grid) return total;
    for (let y = 0; y < this.h; y++) {
      const row = this.grid[y];
      for (let x = 0; x < this.w; x++) {
        const t = row[x];
        if (t && !t.onFire && t.storage && t.storage[matKey] > 0) total += t.storage[matKey];
      }
    }
    return total;
  },

  consumeVillageMaterial(matKey, amount, npc = null) {
    if (!matKey) return 0;
    let left = Math.max(0, amount | 0);
    let taken = 0;
    let takenFromStorage = 0;
    if (left <= 0) return 0;
    if (npc && npc.inventory && (npc.inventory[matKey] || 0) > 0) {
      const nTake = Math.min(left, npc.inventory[matKey]);
      npc.inventory[matKey] -= nTake;
      left -= nTake;
      taken += nTake;
    }
    const takeFrom = (t) => {
      if (!t || t.onFire || !t.storage || !(t.storage[matKey] > 0) || left <= 0) return;
      const sTake = Math.min(left, t.storage[matKey]);
      t.storage[matKey] -= sTake;
      left -= sTake;
      taken += sTake;
      takenFromStorage += sTake;
    };
    if (this._storageTiles && this._storageTiles.length > 0) {
      for (let i = 0; i < this._storageTiles.length && left > 0; i++) {
        const ref = this._storageTiles[i];
        if (!ref || !this.inBounds(ref.x, ref.y)) continue;
        takeFrom(this.grid[ref.y][ref.x]);
      }
    } else if (this.grid) {
      for (let y = 0; y < this.h && left > 0; y++) {
        const row = this.grid[y];
        for (let x = 0; x < this.w && left > 0; x++) takeFrom(row[x]);
      }
    }
    if (takenFromStorage > 0 && this.stats) {
      if (matKey === 'hardwood') this.stats.storedHardwood = Math.max(0, (this.stats.storedHardwood || 0) - takenFromStorage);
      else if (matKey === 'ashlar') this.stats.storedAshlar = Math.max(0, (this.stats.storedAshlar || 0) - takenFromStorage);
    }
    return taken;
  },

  planIndustrialWorkshopSite(kind, npcs = null, builderNpc = null) {
    const T = Sim.CONFIG.TILES;
    const defs = Sim.CONFIG && Sim.CONFIG.INDUSTRIAL_WORKSHOPS;
    const def = defs && defs[kind];
    if (!def) return null;
    const w = def.w || 3;
    const h = def.h || 3;
    const ub = this.unlockedBounds || { minX: 0, minY: 0, maxX: this.w, maxY: this.h };
    const xMin = Math.max(2, (ub.minX | 0) + 1);
    const yMin = Math.max(2, (ub.minY | 0) + 1);
    const xMax = Math.min(this.w - w - 3, (ub.maxX | 0) - w - 1);
    const yMax = Math.min(this.h - h - 3, (ub.maxY | 0) - h - 1);
    this._lastWsPlanFailReason = '';
    this._lastWsPlanFailDetail = '';
    if (xMin > xMax || yMin > yMax) {
      this._lastWsPlanFailReason = 'frontier_locked';
      this._lastWsPlanFailDetail = 'unlocked frontier area too small';
      return null;
    }

    if (this.ensureZoneSpreadCache) this.ensureZoneSpreadCache(npcs);

    const zg = this.zoneGrid;
    const hasZones = Boolean(this._zonedTileCount > 0 && zg && this.scoreFootprintForZone);
    const vc = (this.getVillageCenter && this.getVillageCenter()) || { x: Math.floor(this.w / 2), y: Math.floor(this.h / 2) };
    const needSameBank = Boolean(builderNpc && this.isSameRiverBank && (!this.hasAnyRiverBridge || !this.hasAnyRiverBridge()));

    const isMunicipal = (def.zoneRole === 'municipal');
    const targetZoneId = isMunicipal ? 5 : 3;
    const targetZoneKey = isMunicipal ? 'municipal' : 'craft';
    let craftMinX = this.w, craftMaxX = -1, craftMinY = this.h, craftMaxY = -1;
    if (hasZones) {
      const cb = !isMunicipal ? this._craftBbox : null;
      if (cb && cb.count === this._zonedTileCount &&
          cb.ubMinX === ub.minX && cb.ubMaxX === ub.maxX && cb.ubMinY === ub.minY && cb.ubMaxY === ub.maxY) {
        craftMinX = cb.minX;
        craftMaxX = cb.maxX;
        craftMinY = cb.minY;
        craftMaxY = cb.maxY;
      } else {
        const scanY0 = Math.max(0, ub.minY | 0);
        const scanY1 = Math.min(this.h - 1, (ub.maxY | 0) - 1);
        const scanX0 = Math.max(0, ub.minX | 0);
        const scanX1 = Math.min(this.w - 1, (ub.maxX | 0) - 1);
        for (let y = scanY0; y <= scanY1; y++) {
          const off = y * this.w;
          for (let x = scanX0; x <= scanX1; x++) {
            if (zg[off + x] === targetZoneId) {
              if (x < craftMinX) craftMinX = x;
              if (x > craftMaxX) craftMaxX = x;
              if (y < craftMinY) craftMinY = y;
              if (y > craftMaxY) craftMaxY = y;
            }
          }
        }
        if (!isMunicipal) {
          this._craftBbox = {
            minX: craftMinX, maxX: craftMaxX, minY: craftMinY, maxY: craftMaxY,
            count: this._zonedTileCount,
            ubMinX: ub.minX, ubMaxX: ub.maxX, ubMinY: ub.minY, ubMaxY: ub.maxY
          };
        }
      }
    }
    const hasCraftTiles = craftMaxX >= craftMinX && craftMaxY >= craftMinY;
    if (def.craftOnly && (!hasZones || !hasCraftTiles)) {
      this._lastWsPlanFailReason = 'zone_mismatch';
      this._lastWsPlanFailDetail = 'no Craft zone painted';
      return null;
    }
    const tiers = def.craftOnly ? [targetZoneKey] : ((hasZones && hasCraftTiles) ? [targetZoneKey, 'unzoned'] : ['unzoned']);
    const W = this.w;

    const scanTier = (tier, sx0, sy0, sx1, sy1, step, wsPad = 2, alleyPad = 1, allowLotYard = false, compactCraft = false) => {
      let best = null;
      let bestScore = -99999;
      let evalCount = 0;
      const MAX_EVALS = 1200;
      const halfW = w >> 1;
      const halfH = h >> 1;
      for (let y0 = sy0; y0 <= sy1 && evalCount < MAX_EVALS; y0 += step) {
        const rowTop = y0 * W;
        const rowMid = (y0 + halfH) * W;
        const rowBot = (y0 + h - 1) * W;
        for (let x0 = sx0; x0 <= sx1 && evalCount < MAX_EVALS; x0 += step) {
          let zs = null;
          if (hasZones) {
            if (tier === targetZoneKey) {
              // O(1) corner + center pre-filter so narrow/L-shaped zone strips are never missed
              const x1c = x0 + w - 1;
              if (zg[rowTop + x0] !== targetZoneId && zg[rowTop + x1c] !== targetZoneId &&
                  zg[rowBot + x0] !== targetZoneId && zg[rowBot + x1c] !== targetZoneId &&
                  zg[rowMid + x0 + halfW] !== targetZoneId) {
                continue;
              }
            }
            zs = this.scoreFootprintForZone(x0, y0, w, h, targetZoneKey);
            if (zs.restricted) continue;
            const zMatch = isMunicipal ? zs.municipal : zs.craft;
            if (tier === targetZoneKey && zMatch <= 0) continue;
            if (def.craftOnly) {
              if (!compactCraft && zMatch < zs.total) continue;
              if (compactCraft && zMatch < Math.ceil(zs.total * 0.75)) continue;
            }
          }
          const dist = Math.abs((x0 + 1) - vc.x) + Math.abs((y0 + 1) - vc.y);
          const spreadB = this.scoreZoneSpreadBonus ? this.scoreZoneSpreadBonus(x0, y0, w, h, npcs) : 0;
          const safeSpread = Number.isFinite(spreadB) ? spreadB : 0;
          let sc = 100 - dist * (tier === targetZoneKey ? 0.35 : 1.1) + safeSpread;
          if (tier === targetZoneKey) {
            const zMatch = isMunicipal ? zs.municipal : zs.craft;
            sc += 80 + zMatch * 30;
            if (zMatch === zs.total) sc += 200;
          }
          if (sc <= bestScore) continue;
          if (needSameBank && !this.isSameRiverBank(builderNpc.x, builderNpc.y, x0 + 1, y0 + 1)) continue;
          // Strict v2.8.17 Park/Decor footprint + apron protection
          if (this.hasPlayerPropInFootprint(x0 - alleyPad, y0 - alleyPad, w + alleyPad * 2, h + alleyPad * 2)) continue;
          // Clean lane spacing between workshops (relaxed to 1 in tight-Craft fallback)
          let nearWorkshop = false;
          for (let wy = y0; wy < y0 + h && !nearWorkshop; wy++) {
            for (let wx = x0; wx < x0 + w; wx++) {
              if (this.isTileInIndustrialWorkshopZone(wx, wy, wsPad)) { nearWorkshop = true; break; }
            }
          }
          if (nearWorkshop) continue;
          evalCount++;
          if (!this.isFootprintClear(x0, y0, w, h, { alleyPad, allowLotYard, allowTreesAndBushes: true, npcs })) continue;
          bestScore = sc;
          best = { x0, y0, w, h, cx: x0 + 1, cy: y0 + 1, kind, alleyPad };
        }
      }
      return best;
    };

    for (let ti = 0; ti < tiers.length; ti++) {
      const tier = tiers[ti];
      const isZonedTier = (tier === targetZoneKey);
      const sx0 = isZonedTier ? Math.max(xMin, craftMinX - (w - 1)) : xMin;
      const sx1 = isZonedTier ? Math.min(xMax, craftMaxX) : xMax;
      const sy0 = isZonedTier ? Math.max(yMin, craftMinY - (h - 1)) : yMin;
      const sy1 = isZonedTier ? Math.min(yMax, craftMaxY) : yMax;
      if (sx0 > sx1 || sy0 > sy1) continue;
      const area = (sx1 - sx0 + 1) * (sy1 - sy0 + 1);
      const step = area > 256 ? 2 : 1;
      let best = scanTier(tier, sx0, sy0, sx1, sy1, step, 2, 1, false);
      if (!best && step > 1) {
        best = scanTier(tier, sx0, sy0, sx1, sy1, 1, 2, 1, false);
      }
      // v2.9.6h: Compact fallback for both tight zone strips and crowded unzoned valleys
      if (!best) {
        best = scanTier(tier, sx0, sy0, sx1, sy1, 1, 1, 0, true, isZonedTier);
      }
      if (best) return best;
    }
    this._lastWsPlanFailReason = def.craftOnly ? 'zone_mismatch' : 'no_site';
    this._lastWsPlanFailDetail = (hasZones && hasCraftTiles) ? 'no valid footprint in Craft zone' : 'no clear 3x3 workshop site available';
    return null;
  },

  completeIndustrialWorkshop(kind, x0, y0, builderNpc = null, log = null) {
    const T = Sim.CONFIG.TILES;
    const defs = Sim.CONFIG && Sim.CONFIG.INDUSTRIAL_WORKSHOPS;
    const def = defs && defs[kind];
    if (!def) return null;
    const w = def.w || 3;
    const h = def.h || 3;
    if (!this.inBounds(x0, y0) || !this.inBounds(x0 + w - 1, y0 + h - 1)) return null;
    if (this.hasPlayerPropInFootprint(x0, y0, w, h)) return null;

    if (!Array.isArray(this.industrialWorkshops)) this.industrialWorkshops = [];
    const wsId = this._nextIndustrialWorkshopId++;
    const ws = {
      id: wsId,
      kind,
      name: def.name,
      x0, y0, w, h,
      cx: x0 + 1,
      cy: y0 + 1,
      builtDay: this.day || 1,
      builderId: (builderNpc && builderNpc.id) || 0,
      builderName: (builderNpc && builderNpc.name) || ''
    };
    const coreTileDef = T[def.tileKey];
    const sideWallDef = (kind === 'foundry') ? T.ASHLAR_WALL : T.HARDWOOD_WALL;
    const southCornerDef = (kind === 'masons_yard') ? T.STONE_FLOOR : T.HARDWOOD_WALL;
    // v2.9.5: Absorb any older standalone Bloomery outside the new Smithy footprint to enforce town-wide cap of 1
    if (kind === 'smithy' && this._bloomeries) {
      for (let bi = this._bloomeries.length - 1; bi >= 0; bi--) {
        const br = this._bloomeries[bi];
        if (!br || !this.inBounds(br.x, br.y)) continue;
        if (br.x >= x0 && br.x < x0 + w && br.y >= y0 && br.y < y0 + h) continue;
        if (this.grid[br.y][br.x].type === T.BLOOMERY) {
          this.setTile(br.x, br.y, T.DIRT, null, null, true);
        }
      }
    }

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = x0 + dx;
        const ty = y0 + dy;
        let td = T.STONE_FLOOR;
        if (kind === 'smithy') {
          if (dy === 0) td = T.STONE_WALL;
          else if (dy === 1 && (dx === 0 || dx === w - 1)) td = T.STONE_WALL;
          else if (dy === 1 && dx === 1) td = T.BLOOMERY;
          else td = T.STONE_FLOOR;
        } else if (kind === 'grain_silo' || def.municipalOffice) {
          if (dy === 0) td = T.STONE_WALL;
          else if (dy === 1 && dx === 1) td = coreTileDef;
          else if (dy === 1) td = T.STONE_WALL;
          else td = T.STONE_FLOOR;
        } else {
          if (dy === 0) td = T.ASHLAR_WALL;
          else if (dy === 1 && dx === 1) td = coreTileDef;
          else if (dy === 1) td = sideWallDef;
          else if (dy === 2 && dx === 1) td = T.STONE_FLOOR;
          else td = southCornerDef;
        }
        this.setTile(tx, ty, td, null, builderNpc, true);
        const t = this.grid[ty][tx];
        t.industrialWorkshopId = wsId;
        t.industrialWorkshopKind = kind;
        if (dx === 1 && dy === 1) {
          if (kind === 'smithy') {
            t.fuel = 160; t.temp = 280;
            t.forgeStock = t.forgeStock || { ore: 0, wood: 0, ingot: 0, curedLeather: 0 };
            if (builderNpc && builderNpc.id) {
              t.forgeOwnerId = builderNpc.id;
              t.forgeOwnerName = builderNpc.name || '';
            }
            t.forgeEstateId = 0;
            if (this.markInstitutionEstablished) this.markInstitutionEstablished('blacksmith', tx, ty);
          } else if (kind === 'foundry') {
            t.fuel = 300; t.temp = 300;
            t.forgeStock = t.forgeStock || { ore: 0, wood: 0, ingot: 0, curedLeather: 0 };
            if (builderNpc && builderNpc.id) t.forgeOwnerId = builderNpc.id;
          } else if (kind === 'smokehouse') {
            t.fuel = 200; t.temp = 180;
          } else if (kind === 'grain_silo') {
            if (t.storage) t.storage.ownerId = 0;
          }
        }
      }
    }

    // Stamp 1-tile walkable cobble apron around the 3x3 workshop perimeter (never overwriting buildings/water/decor)
    for (let ay = y0 - 1; ay <= y0 + h; ay++) {
      for (let ax = x0 - 1; ax <= x0 + w; ax++) {
        if (ax >= x0 && ax < x0 + w && ay >= y0 && ay < y0 + h) continue;
        if (!this.inBounds(ax, ay)) continue;
        const at = this.grid[ay][ax];
        if (!at || at.onFire || at.isIndoors) continue;
        if (this.isPlayerPlacedPropTile(at)) continue;
        if (at.industrialWorkshopId > 0) continue;
        const idx = ay * this.w + ax;
        if ((this.roomGrid && this.roomGrid[idx] > 0) || (this.structureEstateGrid && this.structureEstateGrid[idx] > 0)) continue;
        if (this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(ax, ay, '', 0, 0, 0, 0, 0, true)) continue;
        if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(ax, ay)) continue;
        const atp = at.type;
        if (atp === T.GRASS || atp === T.DIRT || atp === T.ASH || atp === T.TREE || atp === T.COBBLE_ROAD) {
          this.setTile(ax, ay, T.COBBLE_ROAD, null, builderNpc, true);
          if (this.roadGrid) this.roadGrid[idx] = 2;
        }
      }
    }

    this.industrialWorkshops.push(ws);
    this._spreadCacheTick = -1;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x0 - 1, y0 - 1, x0 + w, y0 + h, false, 3);
    else this.terrainDirty = true;
    this.lightDirty = true;
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      const bName = (builderNpc && builderNpc.name) ? builderNpc.name : 'Town builders';
      if (kind === 'smithy') {
        emitLog(`[EUREKA] \u2726 Blacksmith ${bName} raised a Blacksmith's Smithy workshop at (${ws.cx},${ws.cy})!`, 'build', { pos: [ws.cx, ws.cy], npcId: ws.builderId });
      } else {
        emitLog(`INDUSTRIAL QUARTER: ${bName} built the ${ws.name} at (${ws.cx},${ws.cy})!`, 'build', { pos: [ws.cx, ws.cy], npcId: ws.builderId });
      }
    }
    if (kind === 'foundry' && this.markInstitutionEstablished) {
      this.markInstitutionEstablished('blacksmith', ws.cx, ws.cy);
    }
    if ((kind === 'smokehouse' || kind === 'storehouse' || kind === 'grain_silo') && this.evaluateCivicPetition) {
      this.evaluateCivicPetition(this._npcsRef, emitLog);
    }
    return ws;
  },

  // --- v2.9.2: FRONTIER LAND EXPANSION (PRE-GENERATED 3x3 CHUNKS) ---
  isTileUnlocked(x, y) {
    if (!this.inBounds(x, y)) return false;
    if (!this.unlockedTileGrid) return true;
    return this.unlockedTileGrid[(y | 0) * this.w + (x | 0)] === 1;
  },

  rebuildUnlockedTileGrid() {
    const W = this.w;
    const H = this.h;
    const total = W * H;
    if (!this.unlockedTileGrid || this.unlockedTileGrid.length !== total) {
      this.unlockedTileGrid = new Uint8Array(total);
    }
    const ug = this.unlockedTileGrid;
    const fCfg = Sim.CONFIG && Sim.CONFIG.FRONTIER;
    const chunks = fCfg && Array.isArray(fCfg.CHUNKS) ? fCfg.CHUNKS : null;

    // Legacy 112x68 save compatibility: unlock entire grid
    if (!chunks || (W === 112 && H === 68)) {
      ug.fill(1);
      this.unlockedBounds = { minX: 0, minY: 0, maxX: W, maxY: H };
    } else {
      if (!this.frontierChunks || typeof this.frontierChunks !== 'object') {
        this.frontierChunks = { center: true, north: false, south: false, west: false, east: false, nw: false, ne: false, sw: false, se: false };
      }
      this.frontierChunks.center = true;
      ug.fill(0);
      let minX = W, minY = H, maxX = 0, maxY = 0;
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        if (!ch || !this.frontierChunks[ch.id]) continue;
        const cx0 = Math.max(0, ch.x0 | 0);
        const cy0 = Math.max(0, ch.y0 | 0);
        const cx1 = Math.min(W, (ch.x0 + ch.w) | 0);
        const cy1 = Math.min(H, (ch.y0 + ch.h) | 0);
        if (cx0 < minX) minX = cx0;
        if (cy0 < minY) minY = cy0;
        if (cx1 > maxX) maxX = cx1;
        if (cy1 > maxY) maxY = cy1;
        for (let y = cy0; y < cy1; y++) {
          const rOff = y * W;
          for (let x = cx0; x < cx1; x++) ug[rOff + x] = 1;
        }
      }
      if (minX >= maxX || minY >= maxY) {
        minX = fCfg.PAD_X; minY = fCfg.PAD_Y; maxX = fCfg.PAD_X + fCfg.STARTER_W; maxY = fCfg.PAD_Y + fCfg.STARTER_H;
      }
      this.unlockedBounds = { minX, minY, maxX, maxY };
    }

    if (this.grid && this.grid.length === H) {
      for (let y = 0; y < H; y++) {
        const row = this.grid[y];
        const rOff = y * W;
        if (!row) continue;
        for (let x = 0; x < W; x++) {
          if (row[x]) row[x].frontierLocked = (ug[rOff + x] === 0);
        }
      }
    }
    this._pathRev = (this._pathRev | 0) + 1;
    return this.unlockedBounds;
  },

  getNextFrontierCost() {
    const costs = (Sim.CONFIG && Sim.CONFIG.FRONTIER && Sim.CONFIG.FRONTIER.COSTS) || [50, 100, 175, 250];
    const idx = Math.max(0, Math.min(costs.length - 1, this.frontierPurchasedCount | 0));
    return costs[idx];
  },

  isFrontierChunkPurchasable(chunkId) {
    const chunks = Sim.CONFIG && Sim.CONFIG.FRONTIER && Sim.CONFIG.FRONTIER.CHUNKS;
    if (!chunks || !this.frontierChunks) return false;
    let ch = null;
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].id === chunkId) { ch = chunks[i]; break; }
    }
    if (!ch || this.frontierChunks[ch.id]) return false;
    for (let ri = 0; ri < ch.req.length; ri++) {
      if (!this.frontierChunks[ch.req[ri]]) return false;
    }
    return true;
  },

  getPurchasableFrontierChunks() {
    const chunks = (Sim.CONFIG && Sim.CONFIG.FRONTIER && Sim.CONFIG.FRONTIER.CHUNKS) || [];
    const out = [];
    for (let i = 0; i < chunks.length; i++) {
      if (this.isFrontierChunkPurchasable(chunks[i].id)) out.push(chunks[i]);
    }
    return out;
  },

  purchaseFrontierChunk(chunkId, log = null) {
    const chunks = (Sim.CONFIG && Sim.CONFIG.FRONTIER && Sim.CONFIG.FRONTIER.CHUNKS) || [];
    let ch = null;
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].id === chunkId) { ch = chunks[i]; break; }
    }
    if (!ch) return { ok: false, reason: 'unknown_chunk' };
    if (this.frontierChunks && this.frontierChunks[ch.id]) return { ok: false, reason: 'already_owned' };
    if (!this.isFrontierChunkPurchasable(ch.id)) return { ok: false, reason: 'locked_prereq' };
    const cost = this.getNextFrontierCost();
    const marks = this.civicMarks || 0;
    if (marks < cost) return { ok: false, reason: 'insufficient_marks', cost, marks };

    this.civicMarks = marks - cost;
    this.frontierPurchasedCount = (this.frontierPurchasedCount || 0) + 1;
    this.frontierChunks[ch.id] = true;
    const ub = this.rebuildUnlockedTileGrid();
    this._landCompDirty = true;
    if (this.recalculateLandConnectivity) this.recalculateLandConnectivity();
    this.terrainDirty = true;
    this._zoneOverlayDirty = true;
    this._craftBbox = null;
    this.lightDirty = true;
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      const cx = ch.x0 + (ch.w >> 1);
      const cy = ch.y0 + (ch.h >> 1);
      emitLog(`FRONTIER EXPANDED! Claimed ${ch.name} for ${cost} Civic Marks.`, 'build', { pos: [cx, cy] });
    }
    return { ok: true, chunk: ch, cost, unlockedBounds: ub, marks: this.civicMarks };
  },

  // --- v2.9.3: SPECIALIST SUCCESSION & INSTITUTIONAL MEMORY ---
  ensureEstablishedInstitutions() {
    if (!this.establishedInstitutions || typeof this.establishedInstitutions !== 'object') {
      this.establishedInstitutions = {
        blacksmith: false, blacksmithEstablishedDay: 0, blacksmithVacantSinceDay: 0, blacksmithStationX: -1, blacksmithStationY: -1,
        alchemist: false, alchemistEstablishedDay: 0, alchemistVacantSinceDay: 0, alchemistStationX: -1, alchemistStationY: -1
      };
    }
    return this.establishedInstitutions;
  },

  markInstitutionEstablished(kind, x = -1, y = -1) {
    const ei = this.ensureEstablishedInstitutions();
    const day = this.day || 1;
    if (kind === 'blacksmith') {
      ei.blacksmith = true;
      if (!ei.blacksmithEstablishedDay) ei.blacksmithEstablishedDay = day;
      ei.blacksmithVacantSinceDay = 0;
      if (x >= 0 && y >= 0) { ei.blacksmithStationX = x | 0; ei.blacksmithStationY = y | 0; }
    } else if (kind === 'alchemist') {
      ei.alchemist = true;
      if (!ei.alchemistEstablishedDay) ei.alchemistEstablishedDay = day;
      ei.alchemistVacantSinceDay = 0;
      if (x >= 0 && y >= 0) { ei.alchemistStationX = x | 0; ei.alchemistStationY = y | 0; }
    }
    return ei;
  },

  hasEstablishedBlacksmith(npcs = null) {
    const ei = this.establishedInstitutions;
    if (ei && ei.blacksmith) return true;
    if ((this._bloomeries && this._bloomeries.length > 0) ||
        (this._anvils && this._anvils.length > 0) ||
        (this._forgeLedgers && this._forgeLedgers.length > 0)) {
      return true;
    }
    const roster = npcs || this._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (n && n.alive && !n.isOffMap && n.geniusRole === 'Blacksmith') return true;
    }
    return false;
  },

  hasTier2ToolCapability(npcs = null) {
    if (this.hasEstablishedBlacksmith(npcs)) return true;
    if (this.stats && ((this.stats.storedHardwood || 0) > 0 || (this.stats.storedAshlar || 0) > 0)) return true;
    const tools = (Sim.CONFIG && Sim.CONFIG.TOOLS) || {};
    const roster = npcs || this._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap) continue;
      const td = tools[n.tool];
      if (td && td.canHarvestTier2) return true;
      if (n.inventory && ((n.inventory.hardwood || 0) > 0 || (n.inventory.ashlar || 0) > 0)) return true;
    }
    if (this._armoryRacks) {
      for (let i = 0; i < this._armoryRacks.length; i++) {
        const p = this._armoryRacks[i];
        const t = p && this.inBounds(p.x, p.y) ? this.grid[p.y][p.x] : null;
        if (t && t.armory && (t.armory.ironAxes || 0) > 0) return true;
      }
    }
    return false;
  },

  hasTier2PetitionPrereq(npcs = null) {
    return this.hasTier2ToolCapability(npcs);
  },

  transferSpecialistStationsTo(kind, newOwnerNpc) {
    if (!newOwnerNpc || !newOwnerNpc.alive) return 0;
    const roster = this._npcsRef || [];
    const isOwnerDead = (oid) => {
      if (!oid || oid <= 0) return true;
      const ref = roster[oid - 1];
      return !ref || !ref.alive || ref.isOffMap || ref.isExiled || ref.isCondemned;
    };
    let transferred = 0;
    if (kind === 'blacksmith') {
      const regs = [this._bloomeries, this._anvils, this._armoryRacks, this._forgeLedgers];
      for (let r = 0; r < regs.length; r++) {
        const reg = regs[r];
        if (!reg) continue;
        for (let i = 0; i < reg.length; i++) {
          const p = reg[i];
          const t = p && this.inBounds(p.x, p.y) ? this.grid[p.y][p.x] : null;
          if (!t) continue;
          if (isOwnerDead(t.forgeOwnerId)) {
            t.forgeOwnerId = newOwnerNpc.id;
            t.forgeOwnerName = newOwnerNpc.name;
            if (t.orphanedSinceTick) t.orphanedSinceTick = 0;
            transferred++;
          }
          if (t.armory && isOwnerDead(t.armory.ownerId)) {
            t.armory.ownerId = newOwnerNpc.id;
          }
          if (r === 3 && isOwnerDead(t.ledgerAuthorId)) {
            t.ledgerAuthorId = newOwnerNpc.id;
            t.ledgerAuthorName = newOwnerNpc.name;
          }
        }
      }
    } else if (kind === 'alchemist') {
      const regs = [this._alembics, this._apothecaryShelves, this._alchemyLedgers];
      for (let r = 0; r < regs.length; r++) {
        const reg = regs[r];
        if (!reg) continue;
        for (let i = 0; i < reg.length; i++) {
          const p = reg[i];
          const t = p && this.inBounds(p.x, p.y) ? this.grid[p.y][p.x] : null;
          if (!t) continue;
          if (isOwnerDead(t.alchemyOwnerId)) {
            t.alchemyOwnerId = newOwnerNpc.id;
            t.alchemyOwnerName = newOwnerNpc.name;
            if (t.orphanedSinceTick) t.orphanedSinceTick = 0;
            transferred++;
          }
          if (t.apothecary && isOwnerDead(t.apothecary.ownerId)) {
            t.apothecary.ownerId = newOwnerNpc.id;
          }
          if (r === 2 && isOwnerDead(t.ledgerAuthorId)) {
            t.ledgerAuthorId = newOwnerNpc.id;
            t.ledgerAuthorName = newOwnerNpc.name;
          }
        }
      }
    }
    return transferred;
  },

  onSpecialistVacancyCheck(npcs = null, log = null) {
    const ei = this.ensureEstablishedInstitutions();
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : this.log;
    let activeSmiths = 0;
    let activeAlch = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned) continue;
      if (n.geniusRole === 'Blacksmith') activeSmiths++;
      else if (n.geniusRole === 'Alchemist') activeAlch++;
    }
    const hasSmithStation = Boolean(
      (this._bloomeries && this._bloomeries.length > 0) ||
      (this._anvils && this._anvils.length > 0) ||
      (this._forgeLedgers && this._forgeLedgers.length > 0)
    );
    const hasAlchStation = Boolean(
      (this._alembics && this._alembics.length > 0) ||
      (this._apothecaryShelves && this._apothecaryShelves.length > 0) ||
      (this._alchemyLedgers && this._alchemyLedgers.length > 0)
    );
    if (activeSmiths > 0) {
      if (hasSmithStation && !ei.blacksmith) this.markInstitutionEstablished('blacksmith');
      else ei.blacksmithVacantSinceDay = 0;
    } else if (ei.blacksmith || hasSmithStation) {
      if (!ei.blacksmith) this.markInstitutionEstablished('blacksmith');
      if (!ei.blacksmithVacantSinceDay) {
        ei.blacksmithVacantSinceDay = this.day || 1;
        if (emitLog) emitLog('The Smithy stands silent — awaiting a Blacksmith successor.', 'build');
      }
    }
    if (activeAlch > 0) {
      if (hasAlchStation && !ei.alchemist) this.markInstitutionEstablished('alchemist');
      else ei.alchemistVacantSinceDay = 0;
    } else if (ei.alchemist && hasAlchStation) {
      if (!ei.alchemistVacantSinceDay) {
        ei.alchemistVacantSinceDay = this.day || 1;
        if (emitLog) emitLog('The Apothecary stands silent — awaiting an Alchemist successor.', 'build');
      }
    }
  },

  _pickSpecialistSuccessor(kind, npcs) {
    const roster = npcs || this._npcsRef || [];
    const ei = this.ensureEstablishedInstitutions();
    const day = this.day || 1;
    const c = this.council;
    const sx = kind === 'blacksmith' ? (ei.blacksmithStationX ?? -1) : (ei.alchemistStationX ?? -1);
    const sy = kind === 'blacksmith' ? (ei.blacksmithStationY ?? -1) : (ei.alchemistStationY ?? -1);
    const roleCounts = Object.create(null);
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isCondemned) continue;
      const rk = o.calling || 'Villager';
      roleCounts[rk] = (roleCounts[rk] || 0) + 1;
    }
    let best = null;
    let bestScore = -1e9;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned || n.isImprisoned || n.inPillory) continue;
      if (n.geniusRole) continue;
      if (n.getStage && n.getStage() === 'Child') continue;
      if ((n.civicDisqualifiedUntilDay || 0) > day) continue;
      let sc = 0;
      const nearBonus = (sx >= 0 && sy >= 0 && (Math.abs((n.x || 0) - sx) + Math.abs((n.y || 0) - sy)) <= 10) ? 12 : 0;
      if (kind === 'blacksmith') {
        sc += (n.smithyAffinity || 0) * 18 + (n.blacksmithLessons || 0) * 25 + nearBonus + (n.tool === 'iron_axe' ? 10 : 0);
        sc += (n.dna && typeof n.dna.industriousness === 'number' ? n.dna.industriousness * 20 : 10);
        if (n.hasTrait && (n.hasTrait('workaholic') || n.hasTrait('master_mason') || n.hasTrait('diligent'))) sc += 10;
        if (n.calling === 'Mason' || n.calling === 'Villager') sc += 8;
      } else {
        sc += (n.alchemyAffinity || 0) * 18 + (n.alchemistLessons || 0) * 25 + nearBonus;
        sc += (n.dna && typeof n.dna.curiosity === 'number' ? n.dna.curiosity * 18 : 9);
        sc += (n.dna && typeof n.dna.empathy === 'number' ? n.dna.empathy * 10 : 5);
        if (n.calling === 'Healer' && (roleCounts.Healer || 0) > 1) sc += 12;
      }
      const isCouncil = Boolean(c && c.formed && (c.reeveId === n.id || c.wardenId === n.id || c.stewardId === n.id));
      const isEssentialSole = (
        (n.calling === 'Gravetender' && (roleCounts.Gravetender || 0) <= 1) ||
        (n.calling === 'Healer' && (roleCounts.Healer || 0) <= 1) ||
        (n.calling === 'Watchman' && (roleCounts.Watchman || 0) <= 1) ||
        (n.calling === 'Tavernkeep' && (roleCounts.Tavernkeep || 0) <= 1)
      );
      if (isCouncil || isEssentialSole) sc -= 45;
      if (sc > bestScore || (sc === bestScore && best && n.id < best.id)) {
        bestScore = sc;
        best = n;
      }
    }
    return best;
  },

  evaluateSpecialistSuccession(npcs = null, log = null) {
    const roster = npcs || this._npcsRef || [];
    if (roster.length === 0) return false;
    const ei = this.ensureEstablishedInstitutions();
    const emitLog = (typeof log === 'function') ? log : this.log;
    const day = this.day || 1;
    this.onSpecialistVacancyCheck(roster, emitLog);
    let promoted = false;

    if (ei.blacksmith && ei.blacksmithVacantSinceDay > 0 && (day - ei.blacksmithVacantSinceDay) >= 1) {
      const winner = this._pickSpecialistSuccessor('blacksmith', roster);
      if (winner && winner.awakenGenius) {
        winner.awakenGenius('Blacksmith', this, roster, 'Succeeded the vacant Smithy', emitLog);
        const tools = (Sim.CONFIG && Sim.CONFIG.TOOLS) || {};
        if (((tools[winner.tool] && tools[winner.tool].rank) || 0) < 3) winner.tool = 'iron_axe';
        this.transferSpecialistStationsTo('blacksmith', winner);
        ei.blacksmithVacantSinceDay = 0;
        promoted = true;
        if (emitLog) {
          emitLog(`SUCCESSION! ${winner.name} claimed the vacant Smithy as the valley's new Blacksmith!`, 'build', { pos: [winner.x, winner.y], npcId: winner.id });
        }
      }
    }

    const hasAlchStation = Boolean(
      (this._alembics && this._alembics.length > 0) ||
      (this._apothecaryShelves && this._apothecaryShelves.length > 0) ||
      (this._alchemyLedgers && this._alchemyLedgers.length > 0)
    );
    if (ei.alchemist && hasAlchStation && ei.alchemistVacantSinceDay > 0 && (day - ei.alchemistVacantSinceDay) >= 1) {
      const winner = this._pickSpecialistSuccessor('alchemist', roster);
      if (winner && winner.awakenGenius) {
        winner.awakenGenius('Alchemist', this, roster, 'Succeeded the vacant Apothecary desk', emitLog);
        this.transferSpecialistStationsTo('alchemist', winner);
        ei.alchemistVacantSinceDay = 0;
        promoted = true;
        if (emitLog) {
          emitLog(`SUCCESSION! ${winner.name} claimed the Apothecary desk as the valley's new Alchemist!`, 'build', { pos: [winner.x, winner.y], npcId: winner.id });
        }
      }
    }
    return promoted;
  },

  // --- v2.9.2 / v2.9.3: CIVIC PETITIONS & ONE-TIME MILESTONES ---
  createDefaultCivicPetition() {
    return {
      active: false, id: '', title: '', desc: '', reward: 0, category: '',
      startedDay: 0, startMetric: 0, progress: 0, target: 1, nextOfferDay: 2,
      completedIds: [], dismissedCount: 0, expiredCount: 0
    };
  },

  _getPetitionMetric(id) {
    const st = this.stats || {};
    if (id === 'zone_craft') {
      const zc = this.getZoneCounts ? this.getZoneCounts() : null;
      return zc ? (zc.craft || 0) : 0;
    }
    if (id === 'lay_player_roads') return st.playerRoadsPlaced || 0;
    if (id === 'clear_forest') return st.treesCleared || 0;
    if (id === 'build_smokehouse') return this.countIndustrialWorkshops ? this.countIndustrialWorkshops('smokehouse') : 0;
    if (id === 'build_storehouse') return this.countIndustrialWorkshops ? this.countIndustrialWorkshops('storehouse') : 0;
    if (id === 'build_grain_silo') return this.countIndustrialWorkshops ? this.countIndustrialWorkshops('grain_silo') : 0;
    if (id === 'decree_tavern_round') return st.tavernRoundsBought || 0;
    if (id === 'decree_plaza_bell') return st.plazaBellsRung || 0;
    if (id === 'zero_starvation_5d') {
      const lastStarve = st.lastStarvationDay !== undefined ? st.lastStarvationDay : 0;
      const startBase = Math.max(this.civicPetition ? (this.civicPetition.startedDay || 1) : 1, lastStarve);
      return Math.max(0, (this.day || 1) - startBase);
    }
    if (id === 'stocks_sentence') return st.pillorySentences || 0;
    return 0;
  },

  _hasEnoughClearableTrees(minCount) {
    const need = Math.max(1, minCount | 0);
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    let found = 0;
    for (let y = 1; y < H - 1; y++) {
      const row = this.grid[y];
      for (let x = 1; x < W - 1; x++) {
        if (this.isTileUnlocked && !this.isTileUnlocked(x, y)) continue;
        const tp = row[x].type;
        if (tp === T.TREE || tp === T.IRONWOOD_TREE) {
          found++;
          if (found >= need) return true;
        }
      }
    }
    return false;
  },

  _hasAwakeWatchman(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned || n.inGaol) continue;
      if (n.calling === 'Watchman') return true;
    }
    return false;
  },

  _countLivingAdults(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let count = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned || n.isChild) continue;
      count++;
    }
    return count;
  },

  _hasActiveFacilityProject(kind) {
    const jobs = this.constructionJobs;
    if (jobs && jobs.length > 0) {
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i];
        if (j && (j.kind === kind || j.workshopKind === kind)) return true;
      }
    }
    const wsList = this.industrialWorkshops;
    if (wsList && wsList.length > 0) {
      for (let i = 0; i < wsList.length; i++) {
        const ws = wsList[i];
        if (ws && ws.kind === kind && ws.underConstruction) return true;
      }
    }
    return false;
  },

  getCivicPetitionProgress() {
    const p = this.civicPetition;
    if (!p || !p.active || !p.id) return { progress: 0, target: 1, done: false };
    const cur = this._getPetitionMetric(p.id);
    const prog = (p.id === 'zone_craft' || p.id === 'zero_starvation_5d')
      ? cur
      : Math.max(0, cur - (p.startMetric || 0));
    const target = Math.max(1, p.target || 1);
    return { progress: Math.min(target, prog), target, done: prog >= target };
  },

  isPetitionEligible(cand, npcs = null) {
    if (!cand) return false;
    if (cand.requiresTier2 && !this.hasTier2PetitionPrereq(npcs)) return false;
    if (cand.id === 'decree_tavern_round') {
      return Boolean(this.tavern && this.tavern.exists !== false && this.tavernEstateId > 0);
    }
    if (cand.id === 'build_smokehouse') {
      return Boolean(this.canBuildNextFacility && this.canBuildNextFacility('smokehouse'));
    }
    if (cand.id === 'build_storehouse') {
      return Boolean(this.canBuildNextFacility && this.canBuildNextFacility('storehouse'));
    }
    if (cand.id === 'build_grain_silo') {
      return Boolean(this.canBuildNextFacility && this.canBuildNextFacility('grain_silo'));
    }
    if (cand.id === 'zone_craft') {
      return !(this.getZoneCounts && (this.getZoneCounts().craft || 0) >= cand.target);
    }
    if (cand.id === 'lay_player_roads') {
      return ((this.stats && this.stats.playerRoadsPlaced) || 0) < 24;
    }
    if (cand.id === 'clear_forest') {
      return this._hasEnoughClearableTrees(cand.target || 10);
    }
    if (cand.id === 'stocks_sentence') {
      const hasStocks = Boolean(
        (this.hasActivePillory && this.hasActivePillory()) ||
        (this.countPlayerPropsByKind && this.countPlayerPropsByKind('pillory') > 0)
      );
      return hasStocks && this._hasAwakeWatchman(npcs);
    }
    if (cand.id === 'zero_starvation_5d') {
      return this._countLivingAdults(npcs) >= 4;
    }
    return true;
  },

  isPetitionStillActionable(p, npcs = null) {
    if (!p || !p.active || !p.id) return false;
    if (p.id === 'decree_tavern_round') {
      return Boolean(this.tavern && this.tavern.exists !== false && this.tavernEstateId > 0);
    }
    if (p.id === 'build_smokehouse') {
      return Boolean((this.canBuildNextFacility && this.canBuildNextFacility('smokehouse')) || this._hasActiveFacilityProject('smokehouse'));
    }
    if (p.id === 'build_storehouse') {
      return Boolean((this.canBuildNextFacility && this.canBuildNextFacility('storehouse')) || this._hasActiveFacilityProject('storehouse'));
    }
    if (p.id === 'build_grain_silo') {
      return Boolean((this.canBuildNextFacility && this.canBuildNextFacility('grain_silo')) || this._hasActiveFacilityProject('grain_silo'));
    }
    if (p.id === 'stocks_sentence') {
      const hasStocks = Boolean(
        (this.hasActivePillory && this.hasActivePillory()) ||
        (this.countPlayerPropsByKind && this.countPlayerPropsByKind('pillory') > 0)
      );
      return hasStocks && this._hasAwakeWatchman(npcs);
    }
    if (p.id === 'clear_forest') {
      const st = this.getCivicPetitionProgress();
      return this._hasEnoughClearableTrees(Math.max(1, st.target - st.progress));
    }
    return true;
  },

  offerNextCivicPetition(log = null, npcs = null) {
    const defs = (Sim.CONFIG && Sim.CONFIG.CIVIC_PETITIONS) || [];
    if (defs.length === 0) return null;
    if (!this.civicPetition) this.civicPetition = this.createDefaultCivicPetition();
    const p = this.civicPetition;
    if (p.active) return p;
    if (!Array.isArray(p.completedIds)) p.completedIds = [];

    let picked = null;
    const startIdx = ((this.day || 1) + p.completedIds.length + (p.dismissedCount || 0) + (p.expiredCount || 0)) % defs.length;
    for (let off = 0; off < defs.length; off++) {
      const cand = defs[(startIdx + off) % defs.length];
      if (p.completedIds.indexOf(cand.id) >= 0) continue;
      if (!this.isPetitionEligible(cand, npcs)) continue;
      picked = cand;
      break;
    }
    if (!picked) {
      // Allow repeatable eligible petitions after exhausting pool once
      for (let off = 0; off < defs.length; off++) {
        const cand = defs[(startIdx + off) % defs.length];
        if (!this.isPetitionEligible(cand, npcs)) continue;
        picked = cand;
        break;
      }
    }
    if (!picked) return null;
    p.active = true;
    p.id = picked.id;
    p.title = picked.title;
    p.desc = picked.desc;
    p.reward = picked.reward;
    p.category = picked.category;
    p.startedDay = this.day || 1;
    p.startMetric = (picked.id === 'zone_craft' || picked.id === 'zero_starvation_5d')
      ? 0
      : this._getPetitionMetric(picked.id);
    p.progress = 0;
    p.target = picked.target || 1;
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      emitLog(`TOWN PETITION: "${p.title}" — ${p.desc} (+${p.reward} Civic Marks)`, 'build');
    }
    return p;
  },

  dismissCivicPetition(log = null) {
    if (!this.civicPetition) this.civicPetition = this.createDefaultCivicPetition();
    const p = this.civicPetition;
    if (!p.active) return false;
    const droppedTitle = p.title || 'Petition';
    p.active = false;
    p.id = '';
    p.dismissedCount = (p.dismissedCount || 0) + 1;
    p.nextOfferDay = (this.day || 1) + 2;
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      emitLog(`TOWN PETITION DISMISSED: Dropped "${droppedTitle}" with no penalty; a new petition will roll soon.`, 'build');
    }
    return true;
  },

  evaluateCivicPetition(npcs = null, log = null) {
    if (!this.civicPetition) this.civicPetition = this.createDefaultCivicPetition();
    const p = this.civicPetition;
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (!p.active) {
      if ((this.day || 1) >= (p.nextOfferDay || 2)) {
        this.offerNextCivicPetition(emitLog, npcs);
      }
      return false;
    }
    const status = this.getCivicPetitionProgress();
    p.progress = status.progress;
    if (status.done) {
      const reward = p.reward || 15;
      const title = p.title;
      if (!Array.isArray(p.completedIds)) p.completedIds = [];
      if (p.completedIds.indexOf(p.id) < 0) p.completedIds.push(p.id);
      p.active = false;
      p.id = '';
      p.nextOfferDay = (this.day || 1) + 2;
      this.awardCivicMarks(reward, 'petition', false);
      if (emitLog) {
        emitLog(`PETITION COMPLETE! "${title}" fulfilled (+${reward} Civic Marks).`, 'life');
      }
      return true;
    }
    if (!this.isPetitionStillActionable(p, npcs)) {
      const retiredTitle = p.title || 'Petition';
      p.active = false;
      p.id = '';
      p.nextOfferDay = (this.day || 1) + 1;
      if (emitLog) {
        emitLog(`TOWN PETITION RETIRED: "${retiredTitle}" is no longer available; a fresh petition will roll soon.`, 'build');
      }
      return false;
    }
    const expiryDays = (Sim.CONFIG && Sim.CONFIG.PETITION_EXPIRY_DAYS) || 10;
    if ((this.day || 1) - (p.startedDay || 1) >= expiryDays) {
      const expiredTitle = p.title || 'Petition';
      p.active = false;
      p.id = '';
      p.expiredCount = (p.expiredCount || 0) + 1;
      p.nextOfferDay = (this.day || 1) + 1;
      if (emitLog) {
        emitLog(`TOWN PETITION EXPIRED: "${expiredTitle}" lapsed after ${expiryDays} days; a fresh petition will roll soon.`, 'build');
      }
    }
    return false;
  },

  evaluateCivicMilestones(npcs = null, log = null) {
    const defs = (Sim.CONFIG && Sim.CONFIG.CIVIC_MILESTONES) || [];
    if (defs.length === 0) return 0;
    if (!this.completedMilestones || typeof this.completedMilestones !== 'object') {
      this.completedMilestones = Object.create(null);
    }
    const roster = npcs || this._npcsRef || [];
    const st = this.stats || {};
    let alivePop = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (n && n.alive && !n.isOffMap && !n.isExiled) alivePop++;
    }
    let hasTier2 = false;
    if (this.estates) {
      for (let i = 0; i < this.estates.length; i++) {
        const e = this.estates[i];
        if (e && !Sim.isCivicEstate(e) && (e.renovationTier || 1) >= 2) { hasTier2 = true; break; }
      }
    }
    const emitLog = (typeof log === 'function') ? log : this.log;
    let awarded = 0;
    for (let i = 0; i < defs.length; i++) {
      const m = defs[i];
      if (this.completedMilestones[m.id]) continue;
      let met = false;
      if (m.id === 'survive_first_winter') met = ((this.year || 1) >= 2 || (this.day || 1) >= 29);
      else if (m.id === 'pop_25') met = (alivePop >= 25 && (this.day || 1) >= 2);
      else if (m.id === 'pop_40') met = (alivePop >= 40);
      else if (m.id === 'first_tier2_homestead') met = hasTier2;
      else if (m.id === 'first_tribunal') met = ((st.tribunalsCompleted || 0) >= 1);
      else if (m.id === 'syndicate_dismantled') met = ((st.syndicatesDismantled || 0) >= 1);
      if (!met) continue;
      this.completedMilestones[m.id] = this.day || 1;
      this.awardCivicMarks(m.reward, 'milestone', false);
      awarded += m.reward;
      if (emitLog) {
        emitLog(`CIVIC MILESTONE! ${m.title} (+${m.reward} Civic Marks).`, 'life');
      }
    }
    return awarded;
  }
  });
  Sim.isTileClearable = function isTileClearable(world, x, y, npcs = null) {
    return Boolean(world && world.isTileClearable && world.isTileClearable(x, y, npcs));
  };
})();
