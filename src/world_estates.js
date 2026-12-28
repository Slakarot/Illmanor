window.Sim = window.Sim || {};
// Sim.World prototype module: Rooms, Estates, Ownership, Cultivated Plots, Tavern, Boarding Halls & Cemetery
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
  recalculateRooms() {
    if (this._recalculatingRooms) return;
    this._recalculatingRooms = true;
    let zeroDoorHealCount = 0;
    try {
    this._roomsRevision = (this._roomsRevision || 0) + 1;
    if (this.tavern) {
      this.tavern.seatSpots = null;
      this.tavern._seatSpotsRev = -1;
    }
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const vis = this._roomVis;
    const qx = this._roomQx;
    const qy = this._roomQy;
    const comp = this._compIdx;
    const rGrid = this.roomGrid;
    const sGrid = this.structureEstateGrid;
    const ruinGrid = this.ruinEstateGrid;
    const prevSGrid = this._prevStructEstateGrid;
    const lotGrid = this.lotEstateGrid;
    const contestedGrid = this.lotContestedGrid;
    const rEst = this._roomEstateId;
    const uf = this._estateParent;
    const usedEstIds = this._usedEstateIds;

    prevSGrid.set(sGrid);
    vis.fill(0);
    rGrid.fill(0);
    sGrid.fill(0);
    lotGrid.fill(0);
    contestedGrid.fill(0);
    rEst.fill(0);
    usedEstIds.fill(0);
    this._estateById.fill(null);
    this._estateResCacheTick = -999;
    let head = 0;
    let tail = 0;

    // Reset indoor flags & seed outdoor flood-fill from map edges and water/bridges
    for (let y = 0; y < H; y++) {
      const row = this.grid[y];
      for (let x = 0; x < W; x++) {
        const tile = row[x];
        tile.isIndoors = false;
        tile.roomId = 0;
        tile.doorRoomId = 0;
        tile.doorRoomIdB = 0;

        if (this.isEnclosureBarrier(tile.type)) continue;
        const isEdge = (x === 0 || x === W - 1 || y === 0 || y === H - 1);
        const isRiver = (tile.type === T.WATER || tile.type === T.WOOD_BRIDGE || tile.type === T.STONE_BRIDGE || tile.type === T.FISHING_DOCK || tile.type === T.FISH_TRAP);
        if (isEdge || isRiver) {
          const idx = y * W + x;
          if (vis[idx] === 0) {
            vis[idx] = 1;
            qx[tail] = x;
            qy[tail] = y;
            tail++;
          }
        }
      }
    }

    // Flood-fill all outdoor reachable non-barrier tiles
    while (head < tail) {
      const cx = qx[head];
      const cy = qy[head];
      head++;

      if (cx + 1 < W) {
        const nIdx = cy * W + cx + 1;
        if (vis[nIdx] === 0 && !this.isEnclosureBarrier(this.grid[cy][cx + 1].type)) {
          vis[nIdx] = 1; qx[tail] = cx + 1; qy[tail] = cy; tail++;
        }
      }
      if (cx - 1 >= 0) {
        const nIdx = cy * W + cx - 1;
        if (vis[nIdx] === 0 && !this.isEnclosureBarrier(this.grid[cy][cx - 1].type)) {
          vis[nIdx] = 1; qx[tail] = cx - 1; qy[tail] = cy; tail++;
        }
      }
      if (cy + 1 < H) {
        const nIdx = (cy + 1) * W + cx;
        if (vis[nIdx] === 0 && !this.isEnclosureBarrier(this.grid[cy + 1][cx].type)) {
          vis[nIdx] = 1; qx[tail] = cx; qy[tail] = cy + 1; tail++;
        }
      }
      if (cy - 1 >= 0) {
        const nIdx = (cy - 1) * W + cx;
        if (vis[nIdx] === 0 && !this.isEnclosureBarrier(this.grid[cy - 1][cx].type)) {
          vis[nIdx] = 1; qx[tail] = cx; qy[tail] = cy - 1; tail++;
        }
      }
    }

    // Any remaining unvisited non-barrier pockets are enclosed by walls/doors!
    this.rooms.length = 0;
    let nextRoomId = 1;
    let totalIndoorTiles = 0;
    const healDoorX = this._healDoorX;
    const healDoorY = this._healDoorY;

    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const startIdx = y * W + x;
        if (vis[startIdx] !== 0) continue;
        if (this.isEnclosureBarrier(this.grid[y][x].type)) continue;

        let cHead = 0;
        let cTail = 0;
        vis[startIdx] = 2;
        qx[cTail] = x;
        qy[cTail] = y;
        comp[cTail] = startIdx;
        cTail++;

        let doorCount = 0;
        let touchesWater = false;
        let compHasTavernFurn = false;
        let compHasMootFurn = false;
        let sumX = 0;
        let sumY = 0;
        let pMinX = x;
        let pMaxX = x;
        let pMinY = y;
        let pMaxY = y;

        while (cHead < cTail) {
          const cx = qx[cHead];
          const cy = qy[cHead];
          cHead++;
          sumX += cx;
          sumY += cy;
          if (cx < pMinX) pMinX = cx;
          if (cx > pMaxX) pMaxX = cx;
          if (cy < pMinY) pMinY = cy;
          if (cy > pMaxY) pMaxY = cy;

          const curType = this.grid[cy][cx].type;
          if (curType === T.WATER) touchesWater = true;
          else if (curType === T.BREWING_VAT || curType === T.BAR_COUNTER || curType === T.TAVERN_TABLE) {
            compHasTavernFurn = true;
          } else if (curType === T.COUNCIL_DAIS || curType === T.BALLOT_URN || curType === T.MOOT_BENCH || curType === T.HALL_CARPET) {
            compHasMootFurn = true;
          }

          for (let d = 0; d < 4; d++) {
            const nx = cx + (d === 0 ? 1 : (d === 1 ? -1 : 0));
            const ny = cy + (d === 2 ? 1 : (d === 3 ? -1 : 0));
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const nt = this.grid[ny][nx].type;
            if (nt === T.WATER) touchesWater = true;
            if (this.isAnyDoorTile(nt)) {
              doorCount++;
              continue;
            }
            if (this.isWallTile(nt)) continue;

            const nIdx = ny * W + nx;
            if (vis[nIdx] === 0) {
              vis[nIdx] = 2;
              qx[cTail] = nx;
              qy[cTail] = ny;
              comp[cTail] = nIdx;
              cTail++;
            }
          }
        }

        // Valid roofed room: 2 to 25 interior tiles (up to 80 for 12x8 Grand Mead Hall, up to 54 for 11x7 Grand Moot Hall)
        const maxRoomTiles = compHasMootFurn ? 54 : (compHasTavernFurn ? 80 : 25);
        let overlapsActiveProject = false;
        if (!touchesWater && doorCount === 0 && cTail >= 2 && cTail <= maxRoomTiles && this._npcsRef) {
          const liveNpcs = this._npcsRef;
          for (let ni = 0; ni < liveNpcs.length; ni++) {
            const np = liveNpcs[ni];
            if (!np || !np.alive || np.isExiled || !np.homeProject) continue;
            const hp = np.homeProject;
            if (hp.x0 <= pMaxX && (hp.x0 + hp.w - 1) >= pMinX && hp.y0 <= pMaxY && (hp.y0 + hp.h - 1) >= pMinY) {
              overlapsActiveProject = true;
              break;
            }
          }
        }
        if (!touchesWater && doorCount === 0 && !overlapsActiveProject && cTail >= 2 && cTail <= maxRoomTiles && nextRoomId < 250 &&
            !this._generatingMap && !this._inZeroDoorHealPass && healDoorX && zeroDoorHealCount < healDoorX.length) {
          let bestHx = -1, bestHy = -1, bestHs = -9999;
          const midCX = sumX / cTail;
          const midCY = sumY / cTail;
          for (let i = 0; i < cTail; i++) {
            const idx = comp[i];
            const rx = idx % W;
            const ry = (idx / W) | 0;
            for (let d = 0; d < 4; d++) {
              const dx = d === 0 ? 1 : (d === 1 ? -1 : 0);
              const dy = d === 2 ? 1 : (d === 3 ? -1 : 0);
              const wx = rx + dx;
              const wy = ry + dy;
              const ox = wx + dx;
              const oy = wy + dy;
              if (wx <= 0 || wy <= 0 || wx >= W - 1 || wy >= H - 1) continue;
              if (ox < 0 || oy < 0 || ox >= W || oy >= H) continue;
              const wt = this.grid[wy][wx].type;
              if (!this.isWallTile(wt) || wt === T.IRON_BAR_WALL) continue;
              if (vis[oy * W + ox] !== 1) continue;
              const ot = this.grid[oy][ox].type;
              if (ot === T.WATER || !ot.walkable || (this.isHardNaturalObstacle && this.isHardNaturalObstacle(ot))) continue;
              // Require non-corner framing on orthogonal sides of the wall
              const perpA = this.grid[wy + dx][wx + dy].type;
              const perpB = this.grid[wy - dx][wx - dy].type;
              if (!this.isWallTile(perpA) || !this.isWallTile(perpB)) continue;
              const sideBonus = dy === 1 ? 8 : (dx !== 0 ? 4 : 2);
              const midDist = Math.abs((dx === 0 ? wx - midCX : wy - midCY));
              const sc = sideBonus - midDist * 2;
              if (sc > bestHs) {
                bestHs = sc;
                bestHx = wx;
                bestHy = wy;
              }
            }
          }
          if (bestHx >= 0) {
            healDoorX[zeroDoorHealCount] = bestHx;
            healDoorY[zeroDoorHealCount] = bestHy;
            zeroDoorHealCount++;
          }
        }
        if (!touchesWater && doorCount >= 1 && cTail >= 2 && cTail <= maxRoomTiles && nextRoomId < 250) {
          const rId = nextRoomId++;
          let doorX = Math.round(sumX / cTail);
          let doorY = Math.round(sumY / cTail);
          let extDoorX = -1;
          let extDoorY = -1;
          let missingCornerX = -1;
          let missingCornerY = -1;
          let minRX = W, maxRX = 0, minRY = H, maxRY = 0;
          let hasHearth = false;
          let hasBrewingVat = false;
          let hasTavernTable = false;
          let hasBarCounter = false;
          let hasMorgueSlab = false;
          let hasLoftStairs = false;
          let hasCouncilDais = false;
          let hasBallotUrn = false;
          let hasMootBench = false;
          let hasHallCarpet = false;
          let isSmithy = false;
          let hasAlchStation = false;
          let hasWorkshopStation = false;
          let bedCount = 0;
          let storageCount = 0;
          let stoneFloors = 0;
          let prevEstateId = 0;
          let hasIndoorResourceNode = false;

          for (let i = 0; i < cTail; i++) {
            const idx = comp[i];
            if (prevEstateId === 0) {
              const pe = prevSGrid[idx] || ruinGrid[idx];
              if (pe > 0 && pe < 511) prevEstateId = pe;
            }
            const rx = idx % W;
            const ry = (idx / W) | 0;
            if (rx < minRX) minRX = rx;
            if (rx > maxRX) maxRX = rx;
            if (ry < minRY) minRY = ry;
            if (ry > maxRY) maxRY = ry;

            const rt = this.grid[ry][rx];
            rt.isIndoors = true;
            rt.roomId = rId;
            rGrid[idx] = rId;
            if (this.snowGrid) this.snowGrid[idx] = 0;
            totalIndoorTiles++;

            if (this.isNaturalResourceNode(rt.type)) hasIndoorResourceNode = true;
            if (rt.type === T.HEARTH) hasHearth = true;
            else if (rt.type === T.BREWING_VAT) hasBrewingVat = true;
            else if (rt.type === T.TAVERN_TABLE) hasTavernTable = true;
            else if (rt.type === T.BAR_COUNTER) hasBarCounter = true;
            else if (rt.type === T.MORGUE_SLAB) {
              hasMorgueSlab = true;
              hasWorkshopStation = true;
            } else if (rt.type === T.LOFT_STAIRS) hasLoftStairs = true;
            else if (rt.type === T.COUNCIL_DAIS) hasCouncilDais = true;
            else if (rt.type === T.BALLOT_URN) hasBallotUrn = true;
            else if (rt.type === T.MOOT_BENCH) hasMootBench = true;
            else if (rt.type === T.HALL_CARPET) hasHallCarpet = true;
            else if (rt.type === T.FORGE_LEDGER || rt.type === T.ANVIL || rt.type === T.ARMORY_RACK || rt.type === T.BLOOMERY) {
              isSmithy = true;
              hasWorkshopStation = true;
            } else if (rt.type === T.ALEMBIC || rt.type === T.APOTHECARY_SHELF || rt.type === T.ALCHEMY_LEDGER) {
              hasAlchStation = true;
              hasWorkshopStation = true;
            } else if (rt.type === T.CASE_LEDGER || rt.type === T.SEED_LEDGER) {
              hasWorkshopStation = true;
            } else if (rt.type === T.BED) bedCount++;
            else if (rt.type.isStorage) storageCount++;
            if (rt.type === T.STONE_FLOOR) stoneFloors++;

            // v1.1.0: WOOD_DOOR is strictly transit-only (isIndoors = false, roomId = 0)!
            // Track doorRoomId / doorRoomIdB for roof rain protection, night light spill, & multi-room estate union!
            for (let d = 0; d < 4; d++) {
              const dx = d === 0 ? 1 : (d === 1 ? -1 : 0);
              const dy = d === 2 ? 1 : (d === 3 ? -1 : 0);
              const nx = rx + dx;
              const ny = ry + dy;
              if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
              const dt = this.grid[ny][nx];
              if (this.isAnyDoorTile(dt.type)) {
                if (this.snowGrid) this.snowGrid[ny * W + nx] = 0;
                if (dt.doorRoomId === 0) dt.doorRoomId = rId;
                else if (dt.doorRoomId !== rId) dt.doorRoomIdB = rId;
                doorX = nx;
                doorY = ny;
                const beyondX = nx + dx;
                const beyondY = ny + dy;
                if (beyondX >= 0 && beyondY >= 0 && beyondX < W && beyondY < H && vis[beyondY * W + beyondX] === 1) {
                  extDoorX = nx;
                  extDoorY = ny;
                  if (this.isNaturalResourceNode(this.grid[beyondY][beyondX].type)) {
                    this.harvestAndClearObstructingResourceNode(beyondX, beyondY, T.DIRT, rId);
                  }
                }
              }
            }

            // v1.0.5: Detect any missing diagonal outer corner post where two orthogonal room barriers meet
            if (missingCornerX < 0) {
              for (let dy = -1; dy <= 1 && missingCornerX < 0; dy += 2) {
                const cy2 = ry + dy;
                if (cy2 <= 0 || cy2 >= H - 1) continue;
                const bVert = this.isEnclosureBarrier(this.grid[cy2][rx].type) && this.grid[cy2][rx].type !== T.WATER;
                if (!bVert) continue;
                for (let dx = -1; dx <= 1; dx += 2) {
                  const cx2 = rx + dx;
                  if (cx2 <= 0 || cx2 >= W - 1) continue;
                  const bHorz = this.isEnclosureBarrier(this.grid[ry][cx2].type) && this.grid[ry][cx2].type !== T.WATER;
                  if (!bHorz) continue;
                  const cornerTile = this.grid[cy2][cx2];
                  if (!this.isWallTile(cornerTile.type) && !cornerTile.onFire) {
                    missingCornerX = cx2;
                    missingCornerY = cy2;
                    break;
                  }
                }
              }
            }
          }

          // Count bordering stone/iron-bar vs wood walls & detect Gaol cell door / iron bars around [minRX-1..maxRX+1] x [minRY-1..maxRY+1]
          let stoneWalls = 0;
          let woodWalls = 0;
          let hasGaolBars = false;
          let hasCellDoor = false;
          let barX = -1;
          let barY = -1;
          const bx0 = Math.max(0, minRX - 1);
          const bx1 = Math.min(W - 1, maxRX + 1);
          const by0 = Math.max(0, minRY - 1);
          const by1 = Math.min(H - 1, maxRY + 1);
          for (let by = by0; by <= by1; by++) {
            for (let bx = bx0; bx <= bx1; bx++) {
              const bt = this.grid[by][bx].type;
              if (bt === T.CELL_DOOR && (this.grid[by][bx].doorRoomId === rId || this.grid[by][bx].doorRoomIdB === rId)) {
                hasCellDoor = true;
                continue;
              }
              if (!this.isWallTile(bt)) continue;
              if (this.wallBordersSpecificRoom(bx, by, rId)) {
                if (bt === T.STONE_WALL || bt === T.IRON_BAR_WALL || bt === T.ASHLAR_WALL) {
                  stoneWalls++;
                  if (bt === T.IRON_BAR_WALL) {
                    hasGaolBars = true;
                    barX = bx;
                    barY = by;
                  }
                } else {
                  woodWalls++;
                }
              }
            }
          }

          if (hasIndoorResourceNode) {
            const replFloor = (stoneFloors > 0 || (stoneWalls > 0 && woodWalls === 0)) ? T.STONE_FLOOR : T.WOOD_FLOOR;
            for (let i = 0; i < cTail; i++) {
              const idx = comp[i];
              if (idx < 0 || idx >= W * H) continue;
              const rx = idx % W;
              const ry = (idx / W) | 0;
              if (this.isNaturalResourceNode(this.grid[ry][rx].type)) {
                this.harvestAndClearObstructingResourceNode(rx, ry, replFloor, rId);
                const cleaned = this.grid[ry][rx];
                cleaned.isIndoors = true;
                cleaned.roomId = rId;
                rGrid[idx] = rId;
                if (replFloor === T.STONE_FLOOR) stoneFloors++;
              }
            }
          }

          if (extDoorX >= 0) {
            doorX = extDoorX;
            doorY = extDoorY;
          }

          this.rooms.push({
            id: rId,
            estateId: rId,
            role: (hasCellDoor || hasGaolBars) ? 'gaol' : ((hasCouncilDais || hasBallotUrn || hasMootBench || hasHallCarpet) ? 'moot_hall' : ((hasBrewingVat || hasTavernTable || hasBarCounter) ? 'tavern' : 'hearth')),
            isGaolRoom: Boolean(hasCellDoor || hasGaolBars),
            isMootHallRoom: Boolean(hasCouncilDais || hasBallotUrn || hasMootBench || hasHallCarpet),
            isTavernRoom: Boolean(hasBrewingVat || hasTavernTable || hasBarCounter),
            isBoardingHallRoom: Boolean(hasLoftStairs),
            barX,
            barY,
            size: cTail,
            cx: Math.round(sumX / cTail),
            cy: Math.round(sumY / cTail),
            minX: minRX,
            maxX: maxRX,
            minY: minRY,
            maxY: maxRY,
            doorX,
            doorY,
            extDoorX,
            extDoorY,
            exitDoorX: doorX,
            exitDoorY: doorY,
            hasExteriorDoor: extDoorX >= 0,
            hasHearth,
            hasMorgueSlab,
            isSmithy,
            hasAlchStation,
            hasWorkshopStation,
            bedCount,
            storageCount,
            stoneWalls,
            woodWalls,
            stoneFloors,
            missingCornerX,
            missingCornerY,
            prevEstateId
          });
        }
      }
    }

    // --- v1.1.0: MULTI-ROOM ESTATE UNION & 2-TILE HOMESTEAD LOT AURAS ---
    const roomCount = this.rooms.length;
    for (let i = 1; i <= roomCount; i++) uf[i] = i;
    const findRoot = (x) => {
      while (uf[x] !== x) {
        uf[x] = uf[uf[x]];
        x = uf[x];
      }
      return x;
    };

    // Link adjacent rooms connected through an interior WOOD_DOOR into a single Estate!
    for (let y = 1; y < H - 1; y++) {
      const row = this.grid[y];
      for (let x = 1; x < W - 1; x++) {
        const dt = row[x];
        if (this.isHouseDoorTile(dt.type) && dt.doorRoomId > 0 && dt.doorRoomIdB > 0 && dt.doorRoomId !== dt.doorRoomIdB) {
          const ra = findRoot(dt.doorRoomId);
          const rb = findRoot(dt.doorRoomIdB);
          if (ra !== rb) {
            if (ra < rb) uf[rb] = ra;
            else uf[ra] = rb;
          }
        }
      }
    }

    this.estates.length = 0;
    const rootToEstateIdx = this._compIdx; // reuse scratch Int16Array safely after pocket scan
    for (let i = 0; i <= roomCount; i++) rootToEstateIdx[i] = -1;

    const allocEstateId = (preferredId) => {
      if (preferredId > 0 && preferredId < 511 && !usedEstIds[preferredId]) {
        usedEstIds[preferredId] = 1;
        if (preferredId > this._nextEstateId) this._nextEstateId = preferredId;
        return preferredId;
      }
      if (this._nextEstateId < 510) {
        const nid = ++this._nextEstateId;
        if (!usedEstIds[nid]) {
          usedEstIds[nid] = 1;
          return nid;
        }
      }
      for (let cand = 1; cand < 511; cand++) {
        if (!usedEstIds[cand] && !this.estateHistory[cand]) {
          usedEstIds[cand] = 1;
          return cand;
        }
      }
      for (let cand = 1; cand < 511; cand++) {
        if (!usedEstIds[cand]) {
          usedEstIds[cand] = 1;
          return cand;
        }
      }
      return 1;
    };

    // Pre-scan union groups so an estate keeps its existing stable estateId across annexations or neighbor wall breaches!
    const rootPreferredEstId = this._rootPreferredEstId;
    rootPreferredEstId.fill(0, 0, Math.min(512, roomCount + 2));
    for (let i = 0; i < roomCount; i++) {
      const rm = this.rooms[i];
      const root = findRoot(rm.id);
      if (rm.prevEstateId > 0 && rootPreferredEstId[root] === 0) {
        rootPreferredEstId[root] = rm.prevEstateId;
      }
    }

    for (let i = 0; i < roomCount; i++) {
      const rm = this.rooms[i];
      const root = findRoot(rm.id);
      let eIdx = rootToEstateIdx[root];
      if (eIdx < 0) {
        eIdx = this.estates.length;
        rootToEstateIdx[root] = eIdx;
        const stableId = allocEstateId(rootPreferredEstId[root]);
        const estObj = {
          id: stableId,
          roomIds: [],
          roomCount: 0,
          totalTiles: 0,
          stoneWalls: 0,
          woodWalls: 0,
          stoneFloors: 0,
          bedCount: 0,
          storageCount: 0,
          hasHearth: false,
          isAllStone: false,
          isStoneManor: false,
          isGaol: false,
          isMootHall: false,
          isTavern: false,
          isBoardingHall: false,
          hearthRoomId: rm.id,
          bedchamberRoomId: 0,
          larderRoomId: 0,
          workshopRoomId: 0,
          morgueRoomId: 0,
          tier: 1,
          comfort: 20,
          exitDoorX: rm.doorX,
          exitDoorY: rm.doorY,
          minX: W,
          minY: H,
          maxX: 0,
          maxY: 0,
          lotMinX: W,
          lotMinY: H,
          lotMaxX: 0,
          lotMaxY: 0,
          tierRank: 1,
          tierLabel: 'Timber Hut (1 Rm)',
          founderId: 0,
          founderName: '',
          houseName: '',
          customName: '',
          builtDay: this.day || 1
        };
        this.estates.push(estObj);
        this._estateById[stableId] = estObj;
      }
      const est = this.estates[eIdx];
      rm.estateId = est.id;
      rEst[rm.id] = est.id;
      est.roomIds.push(rm.id);
      est.roomCount++;
      est.totalTiles += rm.size;
      est.stoneWalls += rm.stoneWalls;
      est.woodWalls += rm.woodWalls;
      est.stoneFloors += rm.stoneFloors;
      est.bedCount += rm.bedCount;
      est.storageCount += rm.storageCount;
      if (rm.hasHearth) est.hasHearth = true;
      if (rm.isGaolRoom) est.isGaol = true;
      if (rm.isMootHallRoom) est.isMootHall = true;
      if (rm.isTavernRoom) est.isTavern = true;
      if (rm.isBoardingHallRoom) est.isBoardingHall = true;
      if (rm.hasExteriorDoor) {
        est.exitDoorX = rm.extDoorX;
        est.exitDoorY = rm.extDoorY;
      }
    }

    let multiRoomCount = 0;
    let stoneManorCount = 0;
    this.gaolEstateId = 0;
    this.gaol = null;
    this.mootEstateId = 0;
    this.mootHall = null;
    this.tavernEstateId = 0;
    this.tavern = null;
    let bestTavernScore = -1;
    if (!this.boardingHalls) this.boardingHalls = [];
    this.boardingHalls.length = 0;
    this._roomsRevision = 0;

    for (let e = 0; e < this.estates.length; e++) {
      const est = this.estates[e];
      est.isAllStone = est.woodWalls === 0 && est.stoneWalls >= 8;
      est.isStoneManor = !Sim.isCivicEstate(est) && est.roomCount >= 2 && est.woodWalls === 0 && est.stoneWalls >= 12;
      if (est.roomCount >= 2 && !Sim.isCivicEstate(est)) multiRoomCount++;
      if (est.isStoneManor) stoneManorCount++;

      // Pick Main Hearth Room, Private Bedchamber Wing, and Larder Annex
      let hearthRm = null;
      for (let k = 0; k < est.roomIds.length; k++) {
        const rm = this.rooms[est.roomIds[k] - 1];
        rm.exitDoorX = est.exitDoorX;
        rm.exitDoorY = est.exitDoorY;
        if (!hearthRm || (rm.hasHearth && !hearthRm.hasHearth) ||
            (!hearthRm.hasHearth && rm.hasExteriorDoor && !hearthRm.hasExteriorDoor) ||
            (rm.hasHearth === hearthRm.hasHearth && rm.size > hearthRm.size)) {
          hearthRm = rm;
        }
      }
      est.hearthRoomId = hearthRm ? hearthRm.id : est.roomIds[0];

      for (let k = 0; k < est.roomIds.length; k++) {
        const rm = this.rooms[est.roomIds[k] - 1];
        if (est.isGaol) {
          rm.role = 'gaol';
        } else if (est.isMootHall) {
          rm.role = 'moot_hall';
        } else if (est.isTavern) {
          rm.role = 'tavern';
        } else if (est.isBoardingHall) {
          rm.role = 'boarding_hall';
        } else if (rm.id === est.hearthRoomId) {
          rm.role = 'hearth';
          if (rm.hasMorgueSlab && !est.morgueRoomId) {
            est.morgueRoomId = rm.id;
            if (this.estateHistory && this.estateHistory[est.id]) this.estateHistory[est.id].hasMorgueWing = true;
          }
          if (rm.hasWorkshopStation && !est.workshopRoomId) est.workshopRoomId = rm.id;
        } else if (rm.hasWorkshopStation && !rm.hasHearth) {
          rm.role = 'workshop';
          if (!est.workshopRoomId) est.workshopRoomId = rm.id;
          if (rm.hasMorgueSlab && !est.morgueRoomId) {
            est.morgueRoomId = rm.id;
            if (this.estateHistory && this.estateHistory[est.id]) this.estateHistory[est.id].hasMorgueWing = true;
          }
        } else if (rm.storageCount > 0 && rm.bedCount === 0 && !rm.hasHearth) {
          rm.role = 'larder';
          if (!est.larderRoomId) est.larderRoomId = rm.id;
        } else if (rm.bedCount > 0 || !est.bedchamberRoomId) {
          rm.role = 'bedchamber';
          if (!est.bedchamberRoomId) est.bedchamberRoomId = rm.id;
        } else if (!est.larderRoomId) {
          rm.role = 'larder';
          est.larderRoomId = rm.id;
        } else {
          rm.role = 'common';
        }
      }

      if (est.isGaol) {
        est.tierRank = 2;
        est.tierLabel = 'Town Jail';
        if (this.gaolEstateId === 0) {
          const gRm = this.rooms[est.roomIds[0] - 1];
          let cellX = gRm ? gRm.cx : est.exitDoorX;
          let cellY = gRm ? gRm.cy : est.exitDoorY;
          let bedX = -1;
          let bedY = -1;
          if (gRm) {
            for (let gy2 = gRm.minY; gy2 <= gRm.maxY; gy2++) {
              for (let gx2 = gRm.minX; gx2 <= gRm.maxX; gx2++) {
                const gt = this.grid[gy2][gx2];
                if (!gt.isIndoors || gt.roomId !== gRm.id) continue;
                if (gt.type === T.BED && bedX < 0) {
                  bedX = gx2;
                  bedY = gy2;
                }
                if (gt.type.walkable && !gt.type.isStorage && gt.type !== T.HEARTH) {
                  cellX = gx2;
                  cellY = gy2;
                }
              }
            }
          }
          this.gaolEstateId = est.id;
          this.gaol = {
            estateId: est.id,
            roomId: gRm ? gRm.id : est.roomIds[0],
            doorX: est.exitDoorX,
            doorY: est.exitDoorY,
            barX: (gRm && gRm.barX >= 0) ? gRm.barX : est.exitDoorX,
            barY: (gRm && gRm.barY >= 0) ? gRm.barY : est.exitDoorY,
            cellX,
            cellY,
            bedX,
            bedY
          };
        }
      } else if (est.isTavern) {
        est.tierRank = 2;
        est.tierLabel = 'Civic Mead Hall';
        const tRm = this.rooms[est.roomIds[0] - 1];
        let vatX = tRm ? tRm.cx : est.exitDoorX;
        let vatY = tRm ? tRm.cy : est.exitDoorY;
        let foundVat = false;
        let hearthX = -1;
        let hearthY = -1;
        const tables = [];
        const bars = [];
        const doors = [];
        if (tRm) {
          for (let gy2 = tRm.minY; gy2 <= tRm.maxY; gy2++) {
            for (let gx2 = tRm.minX; gx2 <= tRm.maxX; gx2++) {
              const tt = this.grid[gy2][gx2];
              if (!tt.isIndoors || tt.roomId !== tRm.id) continue;
              if (tt.type === T.BREWING_VAT) {
                vatX = gx2;
                vatY = gy2;
                foundVat = true;
              } else if (tt.type === T.HEARTH && hearthX < 0) {
                hearthX = gx2;
                hearthY = gy2;
              } else if (tt.type === T.TAVERN_TABLE) {
                tables.push([gx2, gy2]);
              } else if (tt.type === T.BAR_COUNTER) {
                bars.push([gx2, gy2]);
              }
            }
          }
          // Scan south/exterior perimeter for 2-tile double doors
          for (let gx2 = Math.max(0, tRm.minX - 1); gx2 <= Math.min(W - 1, tRm.maxX + 1); gx2++) {
            const dyB = tRm.maxY + 1;
            if (dyB < H) {
              const dt = this.grid[dyB][gx2];
              if (dt && Sim.isAnyDoorTile(dt.type) && dt.doorRoomId === tRm.id && dt.doorRoomIdB === 0) {
                doors.push([gx2, dyB]);
              }
            }
          }
        }
        const tDoor1 = doors.length > 0 ? doors[0] : [est.exitDoorX, est.exitDoorY];
        const tDoor2 = doors.length > 1 ? doors[doors.length - 1] : tDoor1;
        const tvScore = (foundVat ? 100 : 0) + bars.length * 10 + (hearthX >= 0 ? 15 : 0) + (tRm ? tRm.size : 0);
        if (this.tavernEstateId === 0 || tvScore > bestTavernScore || (tvScore === bestTavernScore && est.id > this.tavernEstateId)) {
          bestTavernScore = tvScore;
          this.tavernEstateId = est.id;
          this.tavern = {
            estateId: est.id,
            roomId: tRm ? tRm.id : est.roomIds[0],
            x0: est.minX,
            y0: est.minY,
            w: (est.maxX - est.minX) + 1,
            h: (est.maxY - est.minY) + 1,
            doorX: tDoor1[0],
            doorX2: tDoor2[0],
            doorY: tDoor1[1],
            doors,
            isStoneFortified: Boolean(est.woodWalls === 0 && est.stoneWalls >= 12),
            vatX,
            vatY,
            hasBrewingVat: foundVat,
            hearthX,
            hearthY,
            bars,
            tables
          };
        }
      } else if (est.isMootHall) {
        est.tierRank = 2;
        est.tierLabel = 'Grand Town Hall';
        if (this.mootEstateId === 0) {
          const mRm = this.rooms[est.roomIds[0] - 1];
          let daisX = mRm ? mRm.cx : est.exitDoorX;
          let daisY = mRm ? mRm.minY : est.exitDoorY;
          let urnX = mRm ? mRm.cx : est.exitDoorX;
          let urnY = mRm ? Math.min(mRm.maxY, mRm.minY + 2) : est.exitDoorY;
          const benches = [];
          const doors = [];
          if (mRm) {
            for (let gy2 = mRm.minY; gy2 <= mRm.maxY; gy2++) {
              for (let gx2 = mRm.minX; gx2 <= mRm.maxX; gx2++) {
                const mt = this.grid[gy2][gx2];
                if (!mt.isIndoors || mt.roomId !== mRm.id) continue;
                if (mt.type === T.COUNCIL_DAIS) {
                  daisX = gx2;
                  daisY = gy2;
                } else if (mt.type === T.BALLOT_URN) {
                  urnX = gx2;
                  urnY = gy2;
                } else if (mt.type === T.MOOT_BENCH) {
                  benches.push([gx2, gy2]);
                }
              }
            }
            const southY = Math.min(H - 1, mRm.maxY + 1);
            for (let gx2 = Math.max(0, mRm.minX); gx2 <= Math.min(W - 1, mRm.maxX); gx2++) {
              if (this.isAnyDoorTile(this.grid[southY][gx2].type)) doors.push([gx2, southY]);
            }
          }
          const primaryDoor = doors.length > 0 ? doors[doors.length - 1] : [est.exitDoorX, est.exitDoorY];
          const secondDoor = doors.length > 1 ? doors[0] : primaryDoor;
          this.mootEstateId = est.id;
          this.mootHall = {
            estateId: est.id,
            roomId: mRm ? mRm.id : est.roomIds[0],
            x0: mRm ? (mRm.minX - 1) : est.minX,
            y0: mRm ? (mRm.minY - 1) : est.minY,
            w: mRm ? (mRm.maxX - mRm.minX + 3) : 11,
            h: mRm ? (mRm.maxY - mRm.minY + 3) : 7,
            doorX: primaryDoor[0],
            doorY: primaryDoor[1],
            doorX2: secondDoor[0],
            doorY2: secondDoor[1],
            doors,
            daisX,
            daisY,
            urnX,
            urnY,
            benches
          };
        }
      } else if (est.isBoardingHall) {
        est.tierRank = 2;
        est.tierLabel = "Commoners' Boarding Hall";
        const bRm = this.rooms[est.roomIds[0] - 1];
        let stairsX = bRm ? bRm.cx : est.exitDoorX;
        let stairsY = bRm ? bRm.cy : est.exitDoorY;
        let hearthX = -1;
        let hearthY = -1;
        if (bRm) {
          for (let gy2 = bRm.minY; gy2 <= bRm.maxY; gy2++) {
            for (let gx2 = bRm.minX; gx2 <= bRm.maxX; gx2++) {
              const bt = this.grid[gy2][gx2];
              if (!bt.isIndoors || bt.roomId !== bRm.id) continue;
              if (bt.type === T.LOFT_STAIRS) { stairsX = gx2; stairsY = gy2; }
              else if (bt.type === T.HEARTH && hearthX < 0) { hearthX = gx2; hearthY = gy2; }
            }
          }
        }
        this.boardingHalls.push({
          estateId: est.id,
          roomId: bRm ? bRm.id : est.roomIds[0],
          x0: bRm ? Math.max(0, bRm.minX - 1) : 0,
          y0: bRm ? Math.max(0, bRm.minY - 1) : 0,
          w: bRm ? (bRm.maxX - bRm.minX + 3) : 7,
          h: bRm ? (bRm.maxY - bRm.minY + 3) : 5,
          doorX: est.exitDoorX,
          doorY: est.exitDoorY,
          stairsX,
          stairsY,
          hearthX,
          hearthY,
          capacity: (Sim.CONFIG && Sim.CONFIG.BOARDING_HALL_CAPACITY) || 16
        });
      } else if (est.roomCount >= 3 && est.woodWalls === 0 && est.stoneWalls >= 12) {
        est.tier = 4;
        est.tierRank = 3;
        est.tierLabel = `Stone Manor (${est.roomCount} Rms)`;
      } else if (est.roomCount >= 2) {
        est.tier = 3;
        est.tierRank = est.isStoneManor ? 3 : 2;
        est.tierLabel = est.isStoneManor ? `Stone Manor (${est.roomCount} Rms)` : `Multi-Room Estate (${est.roomCount} Rms)`;
      } else if (est.hasHearth || est.isAllStone) {
        est.tier = 2;
        est.tierRank = 1;
        est.tierLabel = est.isAllStone ? 'Stone Homestead (1 Rm)' : 'Framed Homestead (1 Rm)';
      } else {
        est.tier = 1;
        est.tierRank = 1;
        est.tierLabel = 'Timber Hut (1 Rm)';
      }
      if (est.isGaol || est.isTavern || est.isBoardingHall) est.tier = 3;
      else if (est.isMootHall) est.tier = 4;
      const isCivicPre = Sim.isCivicEstate(est);
      const prevHistPre = this.estateHistory ? this.estateHistory[est.id] : null;
      est.renovationTier = isCivicPre ? 1 : Math.max(1, Math.min(3, (prevHistPre && prevHistPre.renovationTier) || 1));
      est.hasStoneChimney = Boolean(!isCivicPre && est.renovationTier >= 2);
      est.luxuryDecorCount = isCivicPre ? 0 : Math.max(0, Math.min(3, (prevHistPre && prevHistPre.luxuryDecorCount) || 0));
      const renComfortBonus = est.renovationTier >= 3 ? 24 : (est.renovationTier >= 2 ? 12 : 0);
      est.comfort = Math.min(100,
        est.tier * 15 +
        (est.hasHearth ? 10 : 0) +
        (est.bedchamberRoomId ? 10 : 0) +
        (est.larderRoomId ? 8 : 0) +
        (est.workshopRoomId ? 8 : 0) +
        (est.isAllStone ? 6 : 0) +
        renComfortBonus +
        Math.min(10, (est.bedCount || 0) * 4) +
        Math.min(18, (est.luxuryDecorCount || 0) * 6)
      );

      // Stamp unified structureEstateGrid (walls, partition walls, doors, floors, beds, hearths) & 2-tile Homestead Yard!
      for (let k = 0; k < est.roomIds.length; k++) {
        const rm = this.rooms[est.roomIds[k] - 1];
        const sMinY = Math.max(0, rm.minY - 1);
        const sMaxY = Math.min(H - 1, rm.maxY + 1);
        const sMinX = Math.max(0, rm.minX - 1);
        const sMaxX = Math.min(W - 1, rm.maxX + 1);
        if (sMinX < est.minX) est.minX = sMinX;
        if (sMaxX > est.maxX) est.maxX = sMaxX;
        if (sMinY < est.minY) est.minY = sMinY;
        if (sMaxY > est.maxY) est.maxY = sMaxY;

        for (let sy = sMinY; sy <= sMaxY; sy++) {
          for (let sx = sMinX; sx <= sMaxX; sx++) {
            const sIdx = sy * W + sx;
            const st = this.grid[sy][sx];
            const isRoomTile = rGrid[sIdx] === rm.id;
            const isRoomDoor = this.isAnyDoorTile(st.type) && (st.doorRoomId === rm.id || st.doorRoomIdB === rm.id);
            const isRoomWall = this.isWallTile(st.type) && this.wallBordersSpecificRoom(sx, sy, rm.id);
            if (isRoomTile || isRoomDoor || isRoomWall) {
              sGrid[sIdx] = est.id;
              ruinGrid[sIdx] = est.id;
            }
          }
        }

        if (!est.isTavern && !est.isMootHall) {
          const yMin = Math.max(0, rm.minY - 3);
          const yMax = Math.min(H - 1, rm.maxY + 3);
          const xMin = Math.max(0, rm.minX - 3);
          const xMax = Math.min(W - 1, rm.maxX + 3);
          for (let ly = yMin; ly <= yMax; ly++) {
            for (let lx = xMin; lx <= xMax; lx++) {
              const lt = this.grid[ly][lx];
              if (lt.type === T.WATER || lt.type === T.WOOD_BRIDGE || lt.type === T.STONE_BRIDGE) continue;
              if (lt.isIndoors && rEst[lt.roomId] !== est.id) continue;
              // Must be within Chebyshev distance <= 2 of at least one interior/wall tile of rm
              const dx = lx < rm.minX - 1 ? (rm.minX - 1 - lx) : (lx > rm.maxX + 1 ? (lx - (rm.maxX + 1)) : 0);
              const dy = ly < rm.minY - 1 ? (rm.minY - 1 - ly) : (ly > rm.maxY + 1 ? (ly - (rm.maxY + 1)) : 0);
              if (dx <= 2 && dy <= 2) {
                const lIdx = ly * W + lx;
                const prevOwnerEst = lotGrid[lIdx];
                if (prevOwnerEst === 0) {
                  lotGrid[lIdx] = est.id;
                } else if (prevOwnerEst !== est.id) {
                  contestedGrid[lIdx] = 1;
                }
                if (lx < est.lotMinX) est.lotMinX = lx;
                if (lx > est.lotMaxX) est.lotMaxX = lx;
                if (ly < est.lotMinY) est.lotMinY = ly;
                if (ly > est.lotMaxY) est.lotMaxY = ly;
              }
            }
          }
        }
      }
      if (est.isTavern && this.tavern && this.tavern.estateId === est.id) {
        this.tavern.x0 = est.minX;
        this.tavern.y0 = est.minY;
        this.tavern.w = (est.maxX - est.minX) + 1;
        this.tavern.h = (est.maxY - est.minY) + 1;
      }

      const prevHist = this.estateHistory[est.id];
      est.founderId = (prevHist && prevHist.founderId) || 0;
      est.founderName = (prevHist && prevHist.founderName) || '';
      est.houseName = (prevHist && prevHist.houseName) || '';
      est.customName = (prevHist && typeof prevHist.customName === 'string') ? prevHist.customName : '';
      est.builtDay = (prevHist && prevHist.builtDay > 0) ? (prevHist.builtDay | 0) : (this.day || 1);
      if (est.isMootHall && this.mootHall && this.mootHall.estateId === est.id) {
        this.mootHall.x0 = est.minX;
        this.mootHall.y0 = est.minY;
        this.mootHall.w = (est.maxX - est.minX) + 1;
        this.mootHall.h = (est.maxY - est.minY) + 1;
      }
      if (!est.isGaol && !est.isMootHall && !est.isTavern && (est.roomCount >= 2 || est.isStoneManor) && !est.houseName) {
        const res = this._estateResCache[est.id];
        let fId = (res && res.leadOwnerId > 0) ? res.leadOwnerId : ((prevHist && prevHist.lastOwnerIds && prevHist.lastOwnerIds[0]) || 0);
        let fName = (res && res.leadOwnerName) ? res.leadOwnerName : ((prevHist && prevHist.lastOwnerNames) || '');
        if (!fName && fId > 0 && this._npcsRef && this._npcsRef[fId - 1]) {
          fName = this._npcsRef[fId - 1].name;
        }
        if (fName) {
          est.founderId = fId;
          est.founderName = fName;
          est.houseName = `House of ${fName}`;
        }
      }
      const estShells = [];
      for (let k = 0; k < est.roomIds.length; k++) {
        const rm = this.rooms[est.roomIds[k] - 1];
        if (!rm) continue;
        estShells.push({
          estateId: est.id,
          x0: rm.minX - 1,
          y0: rm.minY - 1,
          w: (rm.maxX - rm.minX) + 3,
          h: (rm.maxY - rm.minY) + 3,
          doorX: rm.doorX,
          doorY: rm.doorY,
          role: rm.role || 'hearth'
        });
      }
      const isCivicEst = Sim.isCivicEstate(est);
      est.owners = (!isCivicEst && prevHist && Array.isArray(prevHist.owners)) ? prevHist.owners.slice() : [];
      est.ownerId = (!isCivicEst && est.owners.length > 0) ? est.owners[0] : 0;
      est.pendingHeirId = isCivicEst ? 0 : ((prevHist && prevHist.pendingHeirId) || 0);
      est.isVacant = Boolean(!isCivicEst && prevHist && prevHist.isVacant);
      est.vacantSinceDay = (!isCivicEst && est.isVacant && prevHist && prevHist.vacantSinceDay > 0) ? (prevHist.vacantSinceDay | 0) : 0;
      est.derelictForSalvage = (!isCivicEst && prevHist) ? Boolean(prevHist.derelictForSalvage) : false;
      est.encroachedResource = Boolean(!isCivicEst && prevHist && prevHist.encroachedResource);
      est.encroachmentGrievance = isCivicEst ? 0 : ((prevHist && prevHist.encroachmentGrievance) || 0);
      est.condemnedForDemolition = isCivicEst ? false : Boolean(prevHist && prevHist.condemnedForDemolition);
      est.demolitionBlockedCount = isCivicEst ? 0 : ((prevHist && prevHist.demolitionBlockedCount) || 0);
      this.estateHistory[est.id] = {
        id: est.id,
        tier: est.tier,
        comfort: est.comfort,
        tierLabel: est.tierLabel,
        roomCount: est.roomCount,
        isStoneManor: est.isStoneManor,
        minX: est.minX,
        minY: est.minY,
        maxX: est.maxX,
        maxY: est.maxY,
        lotMinX: est.lotMinX <= est.lotMaxX ? est.lotMinX : est.minX,
        lotMinY: est.lotMinY <= est.lotMaxY ? est.lotMinY : est.minY,
        lotMaxX: est.lotMinX <= est.lotMaxX ? est.lotMaxX : est.maxX,
        lotMaxY: est.lotMinY <= est.lotMaxY ? est.lotMaxY : est.maxY,
        shells: estShells.length > 0 ? estShells : (prevHist && prevHist.shells ? prevHist.shells : []),
        lastOwnerNames: isCivicEst ? '' : (prevHist ? prevHist.lastOwnerNames : ''),
        lastOwnerIds: isCivicEst ? [] : (prevHist ? prevHist.lastOwnerIds : []),
        owners: isCivicEst ? [] : est.owners.slice(),
        ownerId: isCivicEst ? 0 : est.ownerId,
        pendingHeirId: isCivicEst ? 0 : est.pendingHeirId,
        isVacant: isCivicEst ? false : Boolean(est.isVacant),
        vacantSinceDay: isCivicEst ? 0 : (est.vacantSinceDay || 0),
        derelictForSalvage: isCivicEst ? false : Boolean(est.derelictForSalvage),
        encroachedResource: isCivicEst ? false : Boolean(est.encroachedResource),
        encroachmentGrievance: isCivicEst ? 0 : est.encroachmentGrievance,
        condemnedForDemolition: isCivicEst ? false : Boolean(est.condemnedForDemolition),
        demolitionBlockedCount: isCivicEst ? 0 : est.demolitionBlockedCount,
        luxuryDecorCount: isCivicEst ? 0 : (est.luxuryDecorCount || 0),
        vacatedDay: (prevHist && prevHist.vacatedDay !== undefined) ? prevHist.vacatedDay : -1,
        founderId: isCivicEst ? 0 : est.founderId,
        founderName: isCivicEst ? '' : est.founderName,
        houseName: isCivicEst ? '' : est.houseName,
        customName: est.customName || '',
        builtDay: est.builtDay || (this.day || 1),
        isTavern: Boolean(est.isTavern),
        isMootHall: Boolean(est.isMootHall),
        isGaol: Boolean(est.isGaol),
        isBoardingHall: Boolean(est.isBoardingHall),
        renovationTier: isCivicEst ? 1 : (est.renovationTier || 1)
      };
    }
    let hasTier3Manor = false;
    for (let ei3 = 0; ei3 < this.estates.length; ei3++) {
      const e3 = this.estates[ei3];
      if (e3 && !Sim.isCivicEstate(e3) && (e3.renovationTier || 1) >= 3) {
        hasTier3Manor = true;
        break;
      }
    }
    this._hasTier3Manor = hasTier3Manor;

    if (!this._commonfolkPrivateGrid) this._commonfolkPrivateGrid = new Uint8Array(this.w * this.h);
    {
      const cfGrid = this._commonfolkPrivateGrid;
      const sGrid = this.structureEstateGrid;
      const lGrid = this.lotEstateGrid;
      const eById = this._estateById;
      const totCells = this.w * this.h;
      for (let i = 0; i < totCells; i++) {
        const eid = sGrid[i] > 0 ? sGrid[i] : lGrid[i];
        if (eid > 0) {
          const eObj = eById[eid];
          cfGrid[i] = Sim.isCivicEstate(eObj) ? 0 : 1;
        } else {
          cfGrid[i] = 0;
        }
      }
    }
    if (!this._adjWallCountGrid || this._adjWallCountGrid.length !== this.w * this.h) {
      this._adjWallCountGrid = new Uint8Array(this.w * this.h);
    }
    {
      const aw = this._adjWallCountGrid;
      const g = this.grid;
      const W2 = this.w;
      const H2 = this.h;
      const getF = Sim.getTileFlags;
      for (let y = 0; y < H2; y++) {
        const row = g[y];
        const rowN = y > 0 ? g[y - 1] : null;
        const rowS = y + 1 < H2 ? g[y + 1] : null;
        const rOff = y * W2;
        for (let x = 0; x < W2; x++) {
          let cnt = 0;
          if (x + 1 < W2 && (getF(row[x + 1].type) & 9) !== 0) cnt++;
          if (x > 0 && (getF(row[x - 1].type) & 9) !== 0) cnt++;
          if (rowS && (getF(rowS[x].type) & 9) !== 0) cnt++;
          if (rowN && (getF(rowN[x].type) & 9) !== 0) cnt++;
          aw[rOff + x] = cnt;
        }
      }
    }

    this.stats.enclosedHomes = this.estates.length;
    this.stats.totalRooms = this.rooms.length;
    this.stats.multiRoomEstates = multiRoomCount;
    this.stats.stoneManors = stoneManorCount;
    this.stats.indoorTiles = totalIndoorTiles;
    this.stats.tavernBuilt = this.tavernEstateId > 0 ? 1 : 0;
    this.stats.tavernAle = this.tavernAle || 0;
    this._estateResCacheTick = -999;
    this.lightDirty = true;
    if (this.clearUnenclosedAlchemistStationRefs) this.clearUnenclosedAlchemistStationRefs();
    } finally {
      this._recalculatingRooms = false;
    }
    if (zeroDoorHealCount > 0 && !this._inZeroDoorHealPass && !this._generatingMap) {
      this._inZeroDoorHealPass = true;
      let punched = false;
      try {
        const T2 = Sim.CONFIG.TILES;
        for (let hi = 0; hi < zeroDoorHealCount; hi++) {
          const hx = this._healDoorX[hi];
          const hy = this._healDoorY[hi];
          if (this.inBounds(hx, hy) && this.isWallTile(this.grid[hy][hx].type) && this.grid[hy][hx].type !== T2.IRON_BAR_WALL) {
            this.setTile(hx, hy, T2.WOOD_DOOR);
            punched = true;
          }
        }
        if (punched) this.recalculateRooms();
      } finally {
        this._inZeroDoorHealPass = false;
      }
    }
    if (this.ejectAllIndoorWildlife) {
      this.ejectAllIndoorWildlife();
    }
    if (this._clearTileCount > 0 && this.pruneStaleClearMarks) {
      this.pruneStaleClearMarks(this._npcsRef);
    }
  },

  wallBordersSpecificRoom(x, y, rId) {
    const W = this.w, H = this.h;
    if (x + 1 < W && this.roomGrid[y * W + (x + 1)] === rId) return true;
    if (x - 1 >= 0 && this.roomGrid[y * W + (x - 1)] === rId) return true;
    if (y + 1 < H && this.roomGrid[(y + 1) * W + x] === rId) return true;
    if (y - 1 >= 0 && this.roomGrid[(y - 1) * W + x] === rId) return true;
    // Also include the 4 corner posts where two orthogonal walls of rId meet!
    for (let dy = -1; dy <= 1; dy += 2) {
      const ny = y + dy;
      if (ny < 0 || ny >= H) continue;
      for (let dx = -1; dx <= 1; dx += 2) {
        const nx = x + dx;
        if (nx < 0 || nx >= W) continue;
        if (this.roomGrid[ny * W + nx] === rId &&
            this.isEnclosureBarrier(this.grid[y][nx].type) &&
            this.isEnclosureBarrier(this.grid[ny][x].type)) {
          return true;
        }
      }
    }
    return false;
  },

  // v2.4.0a: O(1) estate-wide connected heat, room roles, larder capacity & workshop synergy helpers
  estateHasActiveHeat(estateId) {
    if (!estateId || estateId <= 0 || estateId >= 512) return false;
    if (this._litEstateHearth && this._litEstateHearth[estateId] > 0) return true;
    const est = this.getEstateById(estateId);
    if (!est || !est.roomIds) return false;
    const T = Sim.CONFIG.TILES;
    for (let k = 0; k < est.roomIds.length; k++) {
      const rid = est.roomIds[k];
      if (this._litRoomHearth && rid > 0 && rid < this._litRoomHearth.length && this._litRoomHearth[rid] > 0) {
        return true;
      }
      const rm = this.rooms && this.rooms[rid - 1];
      if (!rm || !this.grid) continue;
      for (let y = rm.minY; y <= rm.maxY; y++) {
        const row = this.grid[y];
        if (!row) continue;
        for (let x = rm.minX; x <= rm.maxX; x++) {
          const t = row[x];
          if (!t || !t.isIndoors || t.roomId !== rid || t.onFire) continue;
          if ((t.type === T.HEARTH || t.type === T.CAMPFIRE) && t.fuel > 0) {
            return true;
          }
        }
      }
    }
    return false;
  },

  roomHasActiveHeat(roomId) {
    if (!roomId || roomId <= 0) return false;
    if (this._litRoomHearth && roomId < this._litRoomHearth.length && this._litRoomHearth[roomId] > 0) {
      return true;
    }
    const estId = (roomId < 512 && this._roomEstateId) ? (this._roomEstateId[roomId] || 0) : 0;
    if (estId > 0) {
      return this.estateHasActiveHeat(estId);
    }
    const rm = this.rooms && this.rooms[roomId - 1];
    if (!rm || !this.grid) return false;
    const T = Sim.CONFIG.TILES;
    for (let y = rm.minY; y <= rm.maxY; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const t = row[x];
        if (!t || !t.isIndoors || t.roomId !== roomId || t.onFire) continue;
        if ((t.type === T.HEARTH || t.type === T.CAMPFIRE) && t.fuel > 0) {
          return true;
        }
      }
    }
    return false;
  },

  getRoomRole(roomId) {
    if (!roomId || roomId <= 0 || !this.rooms) return '';
    const rm = this.rooms[roomId - 1];
    if (rm && rm.id === roomId) return rm.role || 'common';
    for (let i = 0; i < this.rooms.length; i++) {
      if (this.rooms[i] && this.rooms[i].id === roomId) return this.rooms[i].role || 'common';
    }
    return '';
  },

  getEffectiveStorageCap(tile) {
    if (!tile || !tile.type) return 0;
    const baseCap = tile.type.cap || 30;
    if (tile.isIndoors && tile.roomId > 0 && this.getRoomRole(tile.roomId) === 'larder') {
      return Math.round(baseCap * 1.35);
    }
    return baseCap;
  },

  getEstateWorkshopBonus(estateId, roomId = 0) {
    if (roomId > 0) {
      const role = this.getRoomRole(roomId);
      if (role === 'workshop') return 1.15;
      const rm = this.rooms && this.rooms[roomId - 1];
      if (rm && rm.id === roomId && rm.hasWorkshopStation) return 1.15;
      return 1.0;
    }
    if (estateId > 0) {
      const est = this.getEstateById(estateId);
      if (est && est.workshopRoomId > 0) return 1.15;
    }
    return 1.0;
  },

  getEstateIdForRoom(roomId) {
    if (!roomId || roomId <= 0 || roomId >= 512) return 0;
    return this._roomEstateId[roomId] || 0;
  },

  areRoomsInSameEstate(roomA, roomB) {
    if (!roomA || !roomB) return false;
    if (roomA === roomB) return true;
    if (roomA >= 512 || roomB >= 512) return false;
    const ea = this._roomEstateId[roomA];
    return ea > 0 && ea === this._roomEstateId[roomB];
  },

  getEstateById(estateId) {
    if (!estateId || estateId <= 0 || estateId >= 512) return null;
    return this._estateById[estateId] || null;
  },

  getEstateByRoomId(roomId) {
    const eid = this.getEstateIdForRoom(roomId);
    if (eid <= 0 || eid >= 512) return null;
    return this._estateById[eid] || null;
  },

  getStructureEstateAt(x, y) {
    if (!this.inBounds(x, y)) return 0;
    return this.structureEstateGrid[y * this.w + x] || 0;
  },

  refreshEstateResidentCache(npcs = null) {
    const roster = npcs || this._npcsRef;
    if (!roster) return;
    this._npcsRef = roster;
    if (this._estateResCacheTick >= 0 && (this.tickCount - this._estateResCacheTick) < 12) return;
    this._estateResCacheTick = this.tickCount;

    const cache = Object.create(null);
    const ensureBucket = (eid) => {
      let b = cache[eid];
      if (!b) {
        b = {
          estateId: eid,
          adults: [],
          youths: [],
          damagedOwners: [],
          squatters: [],
          inmates: [],
          feudEstateIds: [],
          residentsSummary: '',
          leadOwnerName: '',
          leadOwnerId: 0,
          isAbandoned: true,
          isVacant: false,
          isDamagedOccupied: false
        };
        cache[eid] = b;
      }
      return b;
    };

    for (let e = 0; e < this.estates.length; e++) {
      ensureBucket(this.estates[e].id);
    }

    let livingVillageAdults = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap) continue;
      if (o.getStage() !== 'Child' && !o.isExiled && !o.isCondemned && !o.isImprisoned) {
        livingVillageAdults++;
      }
      if (o.isImprisoned && this.gaolEstateId > 0) {
        const gb = ensureBucket(this.gaolEstateId);
        gb.inmates.push(o);
        continue;
      }
      if (o.homeRoomId > 0 && !o.isExiled && !o.isCondemned) {
        const eid = this.getEstateIdForRoom(o.homeRoomId);
        if (eid > 0) {
          const b = ensureBucket(eid);
          if (o.getStage() === 'Child') b.youths.push(o);
          else b.adults.push(o);
          continue;
        }
      }
      if (!o.isExiled && !o.isCondemned && o.savedHomeShells && o.savedHomeShells.length > 0) {
        const shEid = o.savedHomeShells[0].estateId || 0;
        if (shEid > 0 && !this._estateById[shEid]) {
          const b = ensureBucket(shEid);
          b.damagedOwners.push(o);
          continue;
        }
      }
      // v1.1.8: Track illicit squatters (Exiles or unhoused Drifters) occupying abandoned estates/ruins
      if (o.homeRoomId <= 0 && (o.isExiled || o.calling === 'Drifter' || (o.squatEstateId || 0) > 0)) {
        let sqEid = o.squatEstateId || 0;
        if (this.inBounds(o.x, o.y)) {
          const oIdx = o.y * this.w + o.x;
          const standRm = this.roomGrid[oIdx];
          if (standRm > 0) {
            sqEid = this._roomEstateId[standRm] || sqEid;
          } else if (this.ruinEstateGrid[oIdx] > 0) {
            sqEid = this.ruinEstateGrid[oIdx];
          }
        }
        if (sqEid > 0) {
          const sqEstObj = this._estateById[sqEid];
          if (!Sim.isCivicEstate(sqEstObj)) {
            const sb = ensureBucket(sqEid);
            if (sb.squatters.indexOf(o) === -1) sb.squatters.push(o);
          }
        }
      }
    }
    this._livingVillageAdults = livingVillageAdults;

    const coolDays = Sim.CONFIG.FEUD_COOL_DAYS || 18;
    if (this.feudPairs) {
      for (const pairKey in this.feudPairs) {
        if ((this.day - this.feudPairs[pairKey]) >= coolDays) continue;
        const sep = pairKey.indexOf(':');
        if (sep <= 0) continue;
        const ea = Number(pairKey.slice(0, sep));
        const eb = Number(pairKey.slice(sep + 1));
        if (ea > 0 && ea < 1000 && eb > 0 && eb < 1000) {
          const ba = ensureBucket(ea);
          const bb = ensureBucket(eb);
          if (ba.feudEstateIds.indexOf(eb) === -1) ba.feudEstateIds.push(eb);
          if (bb.feudEstateIds.indexOf(ea) === -1) bb.feudEstateIds.push(ea);
        }
      }
    }

    for (const eidStr in cache) {
      const eid = Number(eidStr);
      const b = cache[eidStr];
      const hist = this.estateHistory[eid];
      const estObj = this._estateById[eid];
      if (estObj && estObj.isGaol) {
        b.isAbandoned = false;
        b.squatters.length = 0;
        if (b.inmates && b.inmates.length > 0) {
          b.residentsSummary = `Inmate${b.inmates.length > 1 ? 's' : ''}: ${b.inmates.map((n) => n.name).join(', ')}`;
        } else {
          b.residentsSummary = 'Civic Watchhouse (Open Cell)';
        }
        continue;
      }
      if (estObj && estObj.isMootHall) {
        b.isAbandoned = false;
        b.squatters.length = 0;
        b.leadOwnerId = 0;
        b.leadOwnerName = '';
        const rve = (this.council && this.council.formed && this.getCouncilOfficial) ? this.getCouncilOfficial('reeve', roster) : null;
        const vs = this.activeVoteSession && !this.activeVoteSession.tallied ? this.activeVoteSession : null;
        b.residentsSummary = vs
          ? `Town Assembly Hall • Public Seat of Council • Vote: ${vs.title} (${vs.ballotCount || 0}/${(vs.eligibleIds && vs.eligibleIds.length) || 0})`
          : (rve
            ? `Town Assembly Hall • Public Seat of Council • Mayor: ${rve.name}`
            : 'Civic Assembly Hall • Public Seat of Council');
        continue;
      }
      if (estObj && estObj.isBoardingHall) {
        b.isAbandoned = false;
        b.squatters.length = 0;
        const occ = this.getBoardingHallOccupants ? this.getBoardingHallOccupants(eid, roster) : { upper: [], lower: [], residents: [] };
        const bhCap = (Sim.CONFIG && Sim.CONFIG.BOARDING_HALL_CAPACITY) || 16;
        b.residentsSummary = `Civic Commoners' Hall • ${occ.upper.length + occ.lower.length}/${bhCap} lodged (${occ.residents.length} registered)`;
        continue;
      }
      if (estObj && estObj.isTavern) {
        b.isAbandoned = false;
        b.squatters.length = 0;
        let tkName = '';
        for (let ti = 0; ti < roster.length; ti++) {
          const tn = roster[ti];
          if (tn && tn.alive && !tn.isOffMap && tn.calling === 'Tavernkeep') {
            tkName = tn.name;
            break;
          }
        }
        b.residentsSummary = tkName
          ? `Neutral Civic Ground • Bartender: ${tkName} • Ale: ${this.tavernAle || 0}/${this.tavernAleCap || 60}`
          : `Neutral Civic Ground • Ale: ${this.tavernAle || 0}/${this.tavernAleCap || 60}`;
        continue;
      }
      const activeAdults = b.adults.length > 0 ? b.adults : b.damagedOwners;
      if (activeAdults.length > 0 || b.youths.length > 0) {
        b.isAbandoned = false;
        b.isVacant = false;
        b.squatters.length = 0; // Legally occupied estates are not abandoned squatter dens!
        b.isDamagedOccupied = b.adults.length === 0 && b.damagedOwners.length > 0;
        const ownerIds = (activeAdults.length > 0 ? activeAdults : b.youths).map((n) => n.id);
        const wasDerelict = Boolean((estObj && estObj.derelictForSalvage) || (hist && hist.derelictForSalvage));
        if (estObj) {
          estObj.isVacant = false;
          estObj.vacantSinceDay = 0;
          estObj.derelictForSalvage = false;
          estObj.owners = ownerIds.slice();
          estObj.ownerId = ownerIds[0] || 0;
          if (estObj.pendingHeirId > 0 && ownerIds.indexOf(estObj.pendingHeirId) !== -1) {
            estObj.pendingHeirId = 0;
          }
        }
        const lead = activeAdults.length > 0 ? activeAdults[0] : b.youths[0];
        b.leadOwnerName = lead.name;
        b.leadOwnerId = lead.id;

        let namePart = '';
        if (activeAdults.length === 1) {
          namePart = activeAdults[0].name;
        } else if (activeAdults.length === 2) {
          namePart = `${activeAdults[0].name} & ${activeAdults[1].name}`;
        } else if (activeAdults.length > 2) {
          namePart = `${activeAdults[0].name}, ${activeAdults[1].name} +${activeAdults.length - 2}`;
        } else {
          namePart = b.youths.length === 1 ? `${b.youths[0].name} (Youth)` : `${b.youths[0].name} (+${b.youths.length - 1} Youth)`;
        }
        const youthSuffix = (activeAdults.length > 0 && b.youths.length > 0)
          ? ` (+${b.youths.length} Youth)`
          : '';
        b.residentsSummary = `${namePart}${youthSuffix}${b.isDamagedOccupied ? ' [Rebuilding]' : ''}`;

        if (hist) {
          hist.lastOwnerNames = namePart;
          hist.lastOwnerIds = ownerIds.slice();
          hist.owners = ownerIds.slice();
          hist.isVacant = false;
          hist.vacantSinceDay = 0;
          hist.derelictForSalvage = false;
          if (wasDerelict) this.refreshDerelictEstateCount();
          if ((estObj && (estObj.roomCount >= 2 || estObj.isStoneManor)) || (hist.roomCount >= 2 || hist.isStoneManor)) {
            if (!hist.houseName) {
              const founder = activeAdults.length > 0
                ? activeAdults.slice().sort((x, y) => (x.gen - y.gen) || (x.id - y.id))[0]
                : lead;
              hist.founderId = founder.id;
              hist.founderName = founder.name;
              hist.houseName = `House of ${founder.name}`;
            }
            if (estObj) {
              estObj.founderId = hist.founderId || 0;
              estObj.founderName = hist.founderName || '';
              estObj.houseName = hist.houseName || '';
            }
            if (hist.houseName) {
              const members = b.adults.concat(b.youths, b.damagedOwners);
              for (let mi = 0; mi < members.length; mi++) {
                const mem = members[mi];
                mem.dynastyFounderId = hist.founderId || mem.dynastyFounderId || 0;
                mem.dynastyHouseName = hist.houseName;
              }
            }
          }
        }
      } else {
        b.isAbandoned = true;
        const isRuin = !this._estateById[eid];
        if (estObj && !Sim.isCivicEstate(estObj)) {
          b.isVacant = true;
          estObj.isVacant = true;
          estObj.owners = [];
          estObj.ownerId = 0;
          if (!((estObj.pendingHeirId || 0) > 0) && !estObj.condemnedForDemolition && !(estObj.vacantSinceDay > 0)) {
            estObj.vacantSinceDay = (hist && hist.vacantSinceDay > 0) ? (hist.vacantSinceDay | 0) : (this.day || 1);
          }
          if (hist) {
            hist.isVacant = true;
            hist.owners = [];
            hist.ownerId = 0;
            if (!((estObj.pendingHeirId || 0) > 0) && !estObj.condemnedForDemolition) {
              hist.vacantSinceDay = estObj.vacantSinceDay || (hist.vacantSinceDay > 0 ? hist.vacantSinceDay : (this.day || 1));
            }
          }
          if ((estObj.pendingHeirId || 0) > 0) {
            const pHeir = roster[estObj.pendingHeirId - 1];
            if (pHeir && pHeir.alive && !pHeir.isOffMap && !pHeir.isExiled) {
              b.residentsSummary = `Held in trust for Youth ${pHeir.name}`;
            } else {
              estObj.pendingHeirId = 0;
              if (hist) hist.pendingHeirId = 0;
              b.residentsSummary = 'Vacant (Claimable)';
            }
          } else {
            b.residentsSummary = 'Vacant (Claimable)';
          }
        } else {
          b.isVacant = false;
          const former = hist && hist.lastOwnerNames ? ` (formerly ${hist.lastOwnerNames}'s)` : '';
          b.residentsSummary = isRuin
            ? `Abandoned Ruin / Estate${former}`
            : `Abandoned Estate${former}`;
        }
      }
    }

    for (const hidStr in this.estateHistory) {
      if (!cache[hidStr]) {
        const hid = Number(hidStr);
        const hist = this.estateHistory[hid];
        const isRuin = !this._estateById[hid];
        const isVacIntact = Boolean(!isRuin && hist && hist.isVacant);
        const former = hist && hist.lastOwnerNames ? ` (formerly ${hist.lastOwnerNames}'s)` : '';
        cache[hidStr] = {
          estateId: hid,
          adults: [],
          youths: [],
          damagedOwners: [],
          squatters: [],
          inmates: [],
          feudEstateIds: [],
          residentsSummary: isVacIntact ? 'Vacant (Claimable)' : (isRuin ? `Abandoned Ruin / Estate${former}` : `Abandoned Estate${former}`),
          leadOwnerName: hist && hist.lastOwnerNames ? hist.lastOwnerNames : '',
          leadOwnerId: (hist && hist.lastOwnerIds && hist.lastOwnerIds[0]) || 0,
          isAbandoned: true,
          isVacant: isVacIntact,
          isDamagedOccupied: false
        };
      }
    }

    this._estateResCache = cache;
  },

  getEstateResidentsInfo(estateId, npcs = null) {
    if (!estateId || estateId <= 0) return null;
    this.refreshEstateResidentCache(npcs);
    return this._estateResCache[estateId] || null;
  },

  getEstateAdultCap(estateId) {
    const est = this.getEstateById(estateId);
    if (est && est.isBoardingHall) {
      return (Sim.CONFIG && Sim.CONFIG.BOARDING_HALL_CAPACITY) || 16;
    }
    const roomCount = est ? Math.max(1, est.roomCount || 1) : 1;
    return roomCount * 2;
  },

  countEstateAdults(estateId, npcs = null) {
    if (!estateId || estateId <= 0) return 0;
    const roster = npcs || this._npcsRef;
    if (!roster) return 0;
    let count = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isExiled || o.isCondemned || o.getStage() === 'Child') continue;
      if (o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === estateId) {
        count++;
      }
    }
    return count;
  },

  areEstatesFeuding(estA, estB) {
    if (!estA || !estB || estA === estB || !this.feudPairs) return false;
    const minE = Math.min(estA, estB);
    const maxE = Math.max(estA, estB);
    const lastDay = this.feudPairs[`${minE}:${maxE}`];
    const coolDays = Sim.CONFIG.FEUD_COOL_DAYS || 18;
    return lastDay !== undefined && (this.day - lastDay) < coolDays;
  },

  getNpcDynastyInfo(npc, npcs = null) {
    if (!npc) return null;
    this.refreshEstateResidentCache(npcs);
    if (npc.homeRoomId > 0) {
      const eid = this.getEstateIdForRoom(npc.homeRoomId);
      if (eid > 0) {
        const est = this._estateById[eid];
        const hist = this.estateHistory && this.estateHistory[eid];
        const houseName = (est && est.houseName) || (hist && hist.houseName) || '';
        const founderId = (est && est.founderId) || (hist && hist.founderId) || 0;
        const founderName = (est && est.founderName) || (hist && hist.founderName) || '';
        if (houseName) {
          return { estateId: eid, founderId, founderName, houseName };
        }
      }
    }
    if (npc.dynastyHouseName) {
      return {
        estateId: 0,
        founderId: npc.dynastyFounderId || 0,
        founderName: npc.dynastyHouseName.replace(/^House of\s+/i, ''),
        houseName: npc.dynastyHouseName
      };
    }
    return null;
  },

  // v2.8.11: O(1) specialist-station flavor detector for dynamic estate naming (zero allocations)
  getEstateSpecialistKind(estId) {
    if (!estId || estId <= 0) return '';
    const W = this.w;
    const sg = this.structureEstateGrid;
    const lg = this.lotEstateGrid;
    const rg = this.roomGrid;
    const re = this._roomEstateId;
    const regBelongsTo = (arr, fieldKey) => {
      if (!arr || !arr.length) return false;
      for (let i = 0; i < arr.length; i++) {
        const entry = arr[i];
        if (!entry) continue;
        const x = entry.x | 0;
        const y = entry.y | 0;
        const idx = y * W + x;
        if (sg && sg[idx] === estId) return true;
        if (rg && re && rg[idx] > 0 && re[rg[idx]] === estId) return true;
        if (lg && lg[idx] === estId) return true;
        if (fieldKey && this.grid) {
          const t = this.grid[y] && this.grid[y][x];
          if (t && t[fieldKey] === estId) return true;
        }
      }
      return false;
    };
    if (regBelongsTo(this._bloomeries, 'forgeEstateId') ||
        regBelongsTo(this._anvils, 'forgeEstateId') ||
        regBelongsTo(this._forgeLedgers, 'forgeEstateId') ||
        regBelongsTo(this._armoryRacks, 'forgeEstateId')) {
      return 'smithy';
    }
    if (regBelongsTo(this._alembics, 'alchemyEstateId') ||
        regBelongsTo(this._apothecaryShelves, 'alchemyEstateId') ||
        regBelongsTo(this._alchemyLedgers, 'alchemyEstateId')) {
      return 'apothecary';
    }
    if (regBelongsTo(this._seedLedgers, 'ledgerEstateId')) {
      return 'farmstead';
    }
    if (this.estateHasCultivatorInfra && this.estateHasCultivatorInfra(estId)) {
      return 'farmstead';
    }
    if (this.paddocks && this.paddocks.length) {
      for (let i = 0; i < this.paddocks.length; i++) {
        if (this.paddocks[i] && this.paddocks[i].estateId === estId) return 'farmstead';
      }
    }
    if (regBelongsTo(this._morgueSlabs, '') ||
        regBelongsTo(this._caseLedgers, 'ledgerEstateId')) {
      return 'workshop';
    }
    return '';
  },

  // v2.8.11: Deterministic plain-English display-name resolver for any estate (zero Math.random())
  getEstateDisplayName(estId, npcs = null) {
    const eid = estId | 0;
    if (eid <= 0) return 'Homestead';
    const est = (this._estateById && this._estateById[eid]) || null;
    const hist = (this.estateHistory && this.estateHistory[eid]) || null;

    // Priority 1: Player custom name
    const custom = (est && est.customName) || (hist && hist.customName) || '';
    if (custom) return custom;

    // Priority 2: Civic buildings
    if ((est && est.isMootHall) || (this.mootEstateId > 0 && eid === this.mootEstateId)) return 'Town Hall';
    if ((est && est.isTavern) || (this.tavernEstateId > 0 && eid === this.tavernEstateId)) return 'Tavern';
    if ((est && est.isGaol) || (this.gaolEstateId > 0 && eid === this.gaolEstateId)) return 'Town Jail';
    if ((est && est.isBoardingHall) || (hist && hist.tierLabel === "Commoners' Boarding Hall")) return 'Boarding Hall';

    const roster = npcs || this._npcsRef || null;
    const isDerelict = Boolean((est && est.derelictForSalvage) || (hist && hist.derelictForSalvage));
    const isExplicitVacant = Boolean((est && est.isVacant) || (!est && hist && hist.isVacant));
    const resInfo = (this.getEstateResidentsInfo && roster) ? this.getEstateResidentsInfo(eid, roster) : null;

    let ownerA = '';
    let ownerB = '';
    let leadNpc = null;
    if (resInfo && !resInfo.isAbandoned) {
      const primList = (resInfo.adults && resInfo.adults.length > 0)
        ? resInfo.adults
        : ((resInfo.damagedOwners && resInfo.damagedOwners.length > 0) ? resInfo.damagedOwners : resInfo.youths);
      if (primList && primList.length > 0) {
        leadNpc = primList[0] || null;
        ownerA = (leadNpc && leadNpc.name) ? leadNpc.name : '';
        if (primList.length >= 2 && primList[1] && primList[1].name && primList[1].name !== ownerA) {
          ownerB = primList[1].name;
        }
      }
      if (!ownerA && resInfo.leadOwnerName) ownerA = resInfo.leadOwnerName;
    }
    if (!ownerA && !isDerelict && !isExplicitVacant && roster) {
      const ids = (est && Array.isArray(est.owners) && est.owners.length > 0)
        ? est.owners
        : ((hist && Array.isArray(hist.owners)) ? hist.owners : null);
      if (ids && ids.length > 0) {
        for (let i = 0; i < ids.length; i++) {
          const o = roster[ids[i] - 1];
          if (!o || !o.alive || o.isOffMap) continue;
          if (!ownerA) { ownerA = o.name || ''; leadNpc = o; }
          else if (!ownerB && o.name && o.name !== ownerA) { ownerB = o.name; break; }
        }
      }
    }

    const extractFirstOwner = (raw) => {
      if (!raw || typeof raw !== 'string') return '';
      const clean = raw.split(/[,&]/)[0].trim();
      return (clean && clean !== 'Unclaimed' && clean !== 'Abandoned' && clean !== 'Vacant') ? clean : '';
    };
    let lastOwner = extractFirstOwner(hist && hist.lastOwnerNames);
    if (!lastOwner) lastOwner = (est && est.founderName) || (hist && hist.founderName) || '';
    if (!lastOwner && hist && Array.isArray(hist.lastOwnerIds) && hist.lastOwnerIds.length > 0 && roster) {
      const lo = roster[hist.lastOwnerIds[0] - 1];
      if (lo && lo.name) lastOwner = lo.name;
    }

    const isOccupied = !isDerelict && !isExplicitVacant && Boolean(ownerA);

    // Priority 3: Occupied residential estates
    if (isOccupied) {
      const specKind = this.getEstateSpecialistKind(eid);
      if (specKind === 'smithy') return `${ownerA}'s Smithy`;
      if (specKind === 'apothecary') return `${ownerA}'s Apothecary`;
      if (specKind === 'farmstead') return `${ownerA}'s Farmstead`;
      if (specKind === 'workshop') return `${ownerA}'s Workshop`;

      const tier = est ? (est.tier || 1) : ((hist && hist.tier) || 1);
      const roomCount = est ? (est.roomCount || 1) : ((hist && hist.roomCount) || 1);
      const isStoneManor = Boolean((est && est.isStoneManor) || (hist && hist.isStoneManor));
      const familyName = (est && est.founderName) || (hist && hist.founderName) || ownerA;

      if (tier >= 4 || roomCount >= 3 || isStoneManor) {
        if (leadNpc && leadNpc.clanId > 0 && this._clanById && this._clanById[leadNpc.clanId]) {
          return `${this._clanById[leadNpc.clanId].name} Manor`;
        }
        return `${familyName} Manor`;
      }
      if (roomCount === 2 || tier === 3) {
        return `The ${familyName} Homestead`;
      }
      if (ownerB) return `${ownerA} & ${ownerB}'s Place`;
      return tier >= 2 ? `${ownerA}'s Cottage` : `${ownerA}'s Cabin`;
    }

    // Priority 4: Vacant, derelict & deterministic coordinate-based landmark fallbacks
    if (isDerelict) {
      return lastOwner ? `Derelict ${lastOwner} Cabin` : 'Derelict Cabin';
    }
    if (lastOwner) {
      return `Old ${lastOwner} Place`;
    }

    const b = est || hist;
    if (b && this.grid && this.w > 0 && this.h > 0) {
      const cx = Math.max(0, Math.min(this.w - 1, ((b.minX + b.maxX) >> 1) | 0));
      const cy = Math.max(0, Math.min(this.h - 1, ((b.minY + b.maxY) >> 1) | 0));
      const T = Sim.CONFIG && Sim.CONFIG.TILES;
      const zg = this.zoneGrid;
      const x0 = Math.max(0, cx - 5);
      const x1 = Math.min(this.w - 1, cx + 5);
      const y0 = Math.max(0, cy - 5);
      const y1 = Math.min(this.h - 1, cy + 5);
      let nearWater = false;
      let nearPlaza = false;
      let nearCliff = false;
      for (let y = y0; y <= y1; y++) {
        const row = this.grid[y];
        const zOff = y * this.w;
        for (let x = x0; x <= x1; x++) {
          const tp = row && row[x] && row[x].type;
          if (T && tp === T.WATER) { nearWater = true; break; }
          if (zg && zg[zOff + x] === 1) nearPlaza = true;
          if (T && tp === T.CLIFF) nearCliff = true;
        }
        if (nearWater) break;
      }
      if (nearWater) return 'Riverside Cottage';
      if (nearPlaza) return 'Square-Side House';
      if (nearCliff) return 'Hillside Cabin';
    }
    return 'Pinewood Hut';
  },

  // v2.8.11: Inline custom house rename (empty string reverts to auto-generated name)
  renameEstate(estId, rawNewName) {
    const eid = estId | 0;
    if (eid <= 0) return false;
    const est = (this._estateById && this._estateById[eid]) || null;
    const hist = (this.estateHistory && this.estateHistory[eid]) || null;
    if (!est && !hist) return false;
    const cleaned = String(rawNewName || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    const prevCustom = (est && typeof est.customName === 'string')
      ? est.customName
      : ((hist && typeof hist.customName === 'string') ? hist.customName : '');
    if (cleaned === prevCustom) return false;

    const oldDisp = this.getEstateDisplayName(eid);
    if (est) est.customName = cleaned;
    if (hist) hist.customName = cleaned;
    this._estateNameRev = (this._estateNameRev || 0) + 1;
    const newDisp = this.getEstateDisplayName(eid);

      if (Sim.Logger) {
      Sim.Logger.record('RENAME', `Estate #${eid} renamed from "${oldDisp}" to "${newDisp}"${cleaned === '' ? ' (reverted to auto-name)' : ''}`, {
        estateId: eid,
        oldName: oldDisp,
        newName: newDisp,
        customName: cleaned
      }, this);
    }
    return true;
  },

  // v2.8.12: Living Town Maturity — deterministic zero-RNG integer hash & midnight ambient clutter pass
  _clutterHash(a, b, c, d) {
    let h = ((a | 0) * 374761393) ^ ((b | 0) * 668265263) ^ ((c | 0) * 2147483647) ^ ((d | 0) * 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  },

  clearEstateAmbientClutter(estId) {
    const eid = estId | 0;
    const ag = this.ambientClutterGrid;
    if (!ag || eid <= 0) return 0;
    const est = (this._estateById && this._estateById[eid]) || null;
    const hist = (this.estateHistory && this.estateHistory[eid]) || null;
    const b = est || hist;
    if (!b) return 0;
    const W = this.w;
    const H = this.h;
    const x0 = Math.max(0, (b.lotMinX !== undefined ? b.lotMinX : b.minX - 2) | 0);
    const y0 = Math.max(0, (b.lotMinY !== undefined ? b.lotMinY : b.minY - 2) | 0);
    const x1 = Math.min(W - 1, (b.lotMaxX !== undefined ? b.lotMaxX : b.maxX + 2) | 0);
    const y1 = Math.min(H - 1, (b.lotMaxY !== undefined ? b.lotMaxY : b.maxY + 2) | 0);
    let cleared = 0;
    for (let y = y0; y <= y1; y++) {
      const off = y * W;
      for (let x = x0; x <= x1; x++) {
        const v = ag[off + x];
        if (v >= 1 && v <= 10) {
          ag[off + x] = 0;
          cleared++;
        }
      }
    }
    if (cleared > 0) this.terrainDirtySoft = true;
    return cleared;
  },

  canPlaceAmbientClutter(x, y, roster = null) {
    const W = this.w;
    const H = this.h;
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false;
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    const g = this.grid;
    if (!T || !g || !g[y]) return false;
    const tile = g[y][x];
    if (!tile || tile.isIndoors || tile.onFire) return false;
    if (tile.type !== T.GRASS && tile.type !== T.DIRT) return false;
    if (tile.playerPropId) return false;
    const idx = y * W + x;
    if (this.ambientClutterGrid && this.ambientClutterGrid[idx] !== 0) return false;
    if (this.roadGrid && this.roadGrid[idx] !== 0) return false;
    if (this.cemeteryGrid && this.cemeteryGrid[idx] !== 0) return false;
    if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) return false;
    if (this.ruinEstateGrid && this.ruinEstateGrid[idx] > 0) return false;
    if (this.seasonalDecorGrid && this.seasonalDecorGrid[idx] > 0) return false;

    // Keep all doors and door stoops (1 tile orthogonally in front of any door) clear
    const isDoor = (tp) => tp === T.WOOD_DOOR || tp === T.IRON_DOOR || tp === T.CELL_DOOR;
    if (isDoor(g[y - 1][x].type) || isDoor(g[y + 1][x].type) ||
        isDoor(g[y][x - 1].type) || isDoor(g[y][x + 1].type)) {
      return false;
    }

    // Avoid active civic/abandoned footprints
    const inBox = (b) => b && x >= b.x0 && x < b.x0 + b.w && y >= b.y0 && y < b.y0 + b.h;
    if (inBox(this.gaolProject) || inBox(this.mootHallProject) ||
        inBox(this.tavernProject) || inBox(this.boardingHallProject)) {
      return false;
    }
    if (this.abandonedSites && this.abandonedSites.length > 0) {
      for (let i = 0; i < this.abandonedSites.length; i++) {
        if (inBox(this.abandonedSites[i])) return false;
      }
    }
    // Avoid active villager homeProjects
    const npcs = roster || this._npcsRef;
    if (npcs && npcs.length > 0) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || !o.alive || !o.homeProject) continue;
        if (inBox(o.homeProject)) return false;
      }
    }
    return true;
  },

  stepDailyAmbientMaturity(npcs = null) {
    const ag = this.ambientClutterGrid;
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    if (!ag || !T || !this.grid) return 0;
    const W = this.w;
    const H = this.h;
    const day = this.day || 1;
    const roster = npcs || this._npcsRef || null;
    let changed = 0;

    // 1. Natural Decay: clear residential clutter on vanished, vacant, or derelict estates
    if (this.estateHistory) {
      for (const hidStr in this.estateHistory) {
        const eid = Number(hidStr);
        if (!eid || eid <= 0) continue;
        const est = this._estateById && this._estateById[eid];
        const hist = this.estateHistory[hidStr];
        if (!est || est.isVacant || est.derelictForSalvage ||
            (hist && (hist.isVacant || hist.derelictForSalvage))) {
          changed += this.clearEstateAmbientClutter(eid);
        }
      }
    }

    const hasClutterInRange = (cx, cy, r, minId, maxId) => {
      const x0 = Math.max(0, cx - r);
      const y0 = Math.max(0, cy - r);
      const x1 = Math.min(W - 1, cx + r);
      const y1 = Math.min(H - 1, cy + r);
      for (let y = y0; y <= y1; y++) {
        const off = y * W;
        for (let x = x0; x <= x1; x++) {
          const v = ag[off + x];
          if (v >= minId && v <= maxId) return true;
        }
      }
      return false;
    };

    const pickOpenNear = (cx, cy, r, salt) => {
      let bestX = -1;
      let bestY = -1;
      let bestScore = -1;
      const x0 = Math.max(1, cx - r);
      const y0 = Math.max(1, cy - r);
      const x1 = Math.min(W - 2, cx + r);
      const y1 = Math.min(H - 2, cy + r);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (x === cx && y === cy) continue;
          if (!this.canPlaceAmbientClutter(x, y, roster)) continue;
          const sc = this._clutterHash(x, y, salt, day);
          if (sc > bestScore) { bestScore = sc; bestX = x; bestY = y; }
        }
      }
      return bestX >= 0 ? (bestY * W + bestX) : -1;
    };

    // 2. Residential Yard Growth (IDs 1..10): 1 after D3, 2 after D10, 3 after D20
    const isWallAdj = (x, y) => {
      const g = this.grid;
      return this.isWallTile(g[y - 1][x].type) || this.isWallTile(g[y + 1][x].type) ||
             this.isWallTile(g[y][x - 1].type) || this.isWallTile(g[y][x + 1].type);
    };
    const estates = this.estates || [];
    for (let ei = 0; ei < estates.length; ei++) {
      const est = estates[ei];
      if (!est || Sim.isCivicEstate(est)) continue;
      if (est.isVacant || est.derelictForSalvage) continue;
      const resInfo = (this.getEstateResidentsInfo && roster) ? this.getEstateResidentsInfo(est.id, roster) : null;
      if (resInfo && resInfo.isAbandoned) continue;

      const bDay = (est.builtDay && est.builtDay > 0) ? est.builtDay : 1;
      const effAge = bDay <= 1 ? day : Math.max(0, day - bDay);
      const targetCount = effAge >= 20 ? 3 : (effAge >= 10 ? 2 : (effAge >= 3 ? 1 : 0));
      if (targetCount <= 0) continue;

      const lx0 = Math.max(1, (est.lotMinX !== undefined ? est.lotMinX : est.minX - 2) | 0);
      const ly0 = Math.max(1, (est.lotMinY !== undefined ? est.lotMinY : est.minY - 2) | 0);
      const lx1 = Math.min(W - 2, (est.lotMaxX !== undefined ? est.lotMaxX : est.maxX + 2) | 0);
      const ly1 = Math.min(H - 2, (est.lotMaxY !== undefined ? est.lotMaxY : est.maxY + 2) | 0);
      let existing = 0;
      let usedMask = 0;
      for (let y = ly0; y <= ly1; y++) {
        const off = y * W;
        for (let x = lx0; x <= lx1; x++) {
          const v = ag[off + x];
          if (v >= 1 && v <= 10) {
            existing++;
            usedMask |= (1 << v);
          }
        }
      }
      while (existing < targetCount) {
        let bestX = -1;
        let bestY = -1;
        let bestPri = -1;
        let bestHash = 0;
        for (let y = ly0; y <= ly1; y++) {
          const off = y * W;
          for (let x = lx0; x <= lx1; x++) {
            const idx = off + x;
            if (this.lotEstateGrid && this.lotEstateGrid[idx] !== est.id) continue;
            if (!this.canPlaceAmbientClutter(x, y, roster)) continue;
            const pri = isWallAdj(x, y) ? 2 : 1;
            const h = this._clutterHash(est.id, x, y, existing + 1);
            if (pri > bestPri || (pri === bestPri && h > bestHash)) {
              bestPri = pri; bestHash = h; bestX = x; bestY = y;
            }
          }
        }
        if (bestX < 0) break;
        let propId = (this._clutterHash(est.id * 17 + existing * 53, bestX, bestY, 101) % 10) + 1;
        let guard = 0;
        while ((usedMask & (1 << propId)) !== 0 && guard < 10) {
          propId = (propId % 10) + 1;
          guard++;
        }
        ag[bestY * W + bestX] = propId;
        usedMask |= (1 << propId);
        existing++;
        changed++;
      }
    }

    // 3. Waterfront / Piers (IDs 11..12): after dock exists 5+ days
    if (this._fishingDocks && this._fishingDocks.length > 0) {
      for (let i = 0; i < this._fishingDocks.length; i++) {
        const d = this._fishingDocks[i];
        if (!d) continue;
        const dt = this.grid[d.y] && this.grid[d.y][d.x];
        const dockDay = (dt && dt.builtDay > 0) ? dt.builtDay : 1;
        if ((day - dockDay) < 5) continue;
        if (hasClutterInRange(d.x, d.y, 2, 11, 12)) continue;
        const slot = pickOpenNear(d.x, d.y, 2, 11);
        if (slot >= 0) {
          const sx = slot % W;
          const sy = (slot / W) | 0;
          ag[slot] = (this._clutterHash(sx, sy, 11, 12) & 1) === 0 ? 11 : 12;
          changed++;
        }
      }
    }

    // 4. Craft / Forges (IDs 13..14): coal_sacks & quench_trough
    if (day >= 4) {
      const checkForgeArr = (arr, propId) => {
        if (!arr || arr.length === 0) return;
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
          if (!e) continue;
          if (hasClutterInRange(e.x, e.y, 2, propId, propId)) continue;
          const slot = pickOpenNear(e.x, e.y, 2, propId);
          if (slot >= 0) { ag[slot] = propId; changed++; }
        }
      };
      checkForgeArr(this._bloomeries, 13);
      checkForgeArr(this._anvils, 14);
    }

    // 5. Farms / Paddocks (ID 15): hay_bale
    if (day >= 4) {
      if (this._cropPlots && this._cropPlots.length > 0) {
        for (let i = 0; i < this._cropPlots.length; i++) {
          const c = this._cropPlots[i];
          if (!c) continue;
          const t = this.grid[c.y] && this.grid[c.y][c.x];
          if (!t) continue;
          if (t.plotMinX && (c.x !== t.plotMinX || c.y !== t.plotMinY)) continue;
          if (hasClutterInRange(c.x, c.y, 4, 15, 15)) continue;
          const slot = pickOpenNear(c.x, c.y, 3, 15);
          if (slot >= 0) { ag[slot] = 15; changed++; }
        }
      }
      if (this.paddocks && this.paddocks.length > 0) {
        for (let i = 0; i < this.paddocks.length; i++) {
          const pd = this.paddocks[i];
          if (!pd) continue;
          const px = (pd.x0 !== undefined ? pd.x0 : (pd.cx || 0)) | 0;
          const py = (pd.y0 !== undefined ? pd.y0 : (pd.cy || 0)) | 0;
          if (hasClutterInRange(px, py, 4, 15, 15)) continue;
          const slot = pickOpenNear(px, py, 3, 150);
          if (slot >= 0) { ag[slot] = 15; changed++; }
        }
      }
    }

    // 6. Civic Perimeters: Tavern (16, 17) & Town Hall (18, 17)
    if (day >= 4) {
      const stampCivicPair = (box, propA, propB, saltBase) => {
        if (!box) return;
        const bx0 = Math.max(1, (box.x0 - 2) | 0);
        const by0 = Math.max(1, (box.y0 - 2) | 0);
        const bx1 = Math.min(W - 2, (box.x0 + box.w + 1) | 0);
        const by1 = Math.min(H - 2, (box.y0 + box.h + 1) | 0);
        const ids = [propA, propB];
        for (let k = 0; k < 2; k++) {
          const pid = ids[k];
          let exists = false;
          for (let y = by0; y <= by1 && !exists; y++) {
            const off = y * W;
            for (let x = bx0; x <= bx1; x++) {
              if (ag[off + x] === pid) { exists = true; break; }
            }
          }
          if (exists) continue;
          let bestIdx = -1;
          let bestSc = -1;
          for (let y = by0; y <= by1; y++) {
            for (let x = bx0; x <= bx1; x++) {
              if (x >= box.x0 && x < box.x0 + box.w && y >= box.y0 && y < box.y0 + box.h) continue;
              if (!this.canPlaceAmbientClutter(x, y, roster)) continue;
              const sc = this._clutterHash(x, y, saltBase + k, pid);
              if (sc > bestSc) { bestSc = sc; bestIdx = y * W + x; }
            }
          }
          if (bestIdx >= 0) { ag[bestIdx] = pid; changed++; }
        }
      };
      stampCivicPair(this.tavern, 16, 17, 160);
      stampCivicPair(this.mootHall, 18, 17, 180);
    }

    // 7. Cobble Road Intersections & Corners (IDs 19..20): sparse milestone & wildflower_clump
    if (day >= 5 && this.roadGrid) {
      const rg = this.roadGrid;
      for (let y = 1; y < H - 1; y++) {
        const off = y * W;
        for (let x = 1; x < W - 1; x++) {
          if (rg[off + x] !== 2) continue;
          const hasN = rg[(y - 1) * W + x] === 2;
          const hasS = rg[(y + 1) * W + x] === 2;
          const hasE = rg[off + x + 1] === 2;
          const hasW = rg[off + x - 1] === 2;
          if (!((hasN || hasS) && (hasE || hasW))) continue;
          if ((this._clutterHash(x, y, 7, 19) % 5) !== 0) continue;
          if (hasClutterInRange(x, y, 5, 19, 20)) continue;
          const slot = pickOpenNear(x, y, 1, 19);
          if (slot >= 0) {
            const sx = slot % W;
            const sy = (slot / W) | 0;
            ag[slot] = (this._clutterHash(sx, sy, 19, 20) & 1) === 0 ? 19 : 20;
            changed++;
          }
        }
      }
    }

    if (changed > 0) this.terrainDirtySoft = true;
    return changed;
  },

  getTileOwnershipInfo(gx, gy, npcs = null) {
    if (!this.inBounds(gx, gy)) return null;
    this.refreshEstateResidentCache(npcs);

    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const idx = gy * W + gx;
    const tile = this.grid[gy][gx];
    const tp = tile.type;
    const roster = npcs || this._npcsRef;

    // 1. O(1) Flat TypedArray Lookup: structureEstateGrid -> 4-neighbor roomGrid fallback -> ruinEstateGrid -> lotEstateGrid
    let estateId = this.structureEstateGrid[idx];
    let roomId = this.roomGrid[idx];
    if (roomId === 0 && this.isAnyDoorTile(tp) && tile.doorRoomId > 0) {
      roomId = tile.doorRoomId;
    }
    if (estateId === 0 && this.isWallTile(tp)) {
      const rE = gx + 1 < W ? this.roomGrid[idx + 1] : 0;
      const rW = gx - 1 >= 0 ? this.roomGrid[idx - 1] : 0;
      const rS = gy + 1 < this.h ? this.roomGrid[idx + W] : 0;
      const rN = gy - 1 >= 0 ? this.roomGrid[idx - W] : 0;
      const adjRm = rE || rW || rS || rN;
      if (adjRm > 0) {
        roomId = adjRm;
        estateId = this._roomEstateId[adjRm] || 0;
      }
    }

    let isBreachedRuin = false;
    const isBuiltRemnant = this.isWallTile(tp) || this.isAnyDoorTile(tp) ||
                           tp === T.BED || tp === T.HEARTH || Boolean(tp.isFloor || tp.isStorage) || tp === T.ASH;
    if (estateId === 0 && isBuiltRemnant && this.ruinEstateGrid[idx] > 0) {
      estateId = this.ruinEstateGrid[idx];
      isBreachedRuin = !this._estateById[estateId];
    }

    const lotEstateId = this.lotEstateGrid[idx];
    const isContestedLot = this.lotContestedGrid[idx] === 1;
    const isInteriorDoor = this.isHouseDoorTile(tp) && tile.doorRoomId > 0 && tile.doorRoomIdB > 0;
    const porchState = this.porchLanternGrid ? this.porchLanternGrid[idx] : 0;
    const roadState = this.roadGrid ? this.roadGrid[idx] : 0;
    const isInspectableRoad = tp === T.COBBLE_ROAD || roadState > 0;
    const isInspectableStruct =
      this.isWallTile(tp) || this.isAnyDoorTile(tp) ||
      tp === T.BED || tp === T.HEARTH || tp === T.CAMPFIRE ||
      tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE || tp === T.MEMORIAL ||
      tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK || tp === T.SEED_LEDGER || tp === T.CASE_LEDGER ||
      tp === T.MORGUE_SLAB || tp === T.FORGE_LEDGER || tp === T.BLOOMERY || tp === T.ANVIL || tp === T.ARMORY_RACK ||
      tp === T.ALEMBIC || tp === T.APOTHECARY_SHELF || tp === T.ALCHEMY_LEDGER ||
      tp === T.BREWING_VAT || tp === T.TAVERN_TABLE || tp === T.BAR_COUNTER ||
      tp === T.DEAD_DROP || tp === T.OCCULT_SHRINE ||
      isInspectableRoad ||
      Boolean(tp.isFloor || tp.isStorage || tp.isLamp) || tile.isIndoors;
    const isResourceNode = Boolean(tp.isResourceNode || (Sim.isResourceNodeTile && Sim.isResourceNodeTile(tp)));
    const isCliff = tp === T.CLIFF;
    const hasCrimeScene = Boolean(tile.crimeScene);
    const isCemeteryGround = Boolean(this.cemeteryGrid && this.cemeteryGrid[idx] === 1);
    const isClaimedYard = !isInspectableStruct && !isCemeteryGround && !isCliff && estateId === 0 && lotEstateId > 0 &&
                          (tp === T.GRASS || tp === T.DIRT || tp === T.ASH || tp === T.BERRY_BUSH);

    const wildHere = (!isInspectableStruct && !isCliff || isClaimedYard) ? this.getWildlifeAt(gx + 0.5, gy + 0.5, 0.72) : null;
    if (!isInspectableStruct && !isResourceNode && !isCliff && !isCemeteryGround && !hasCrimeScene && !isClaimedYard && !wildHere && !tile.onFire && !(isBreachedRuin && estateId > 0)) {
      return null;
    }
    if (isCliff && !hasCrimeScene) {
      return {
        structureLabel: 'Granite Crag Cliff \u2022 Impassable Highland Ridge',
        estateLabel: '',
        ownersLabel: '',
        isAbandoned: false,
        isResourceNode: false,
        isContestedLot: false,
        effectiveEstateId: 0,
        feudEstateIds: [],
        tags: []
      };
    }
    if (wildHere && !isInspectableStruct && !hasCrimeScene) {
      const wName = wildHere.kind === 'boar' ? 'Wild Forest Boar' : 'Wild Forest Deer';
      const wState = wildHere.fleeTicks > 0 ? 'Darting Away!' : (wildHere.targetedById > 0 ? 'Stalked by Hunter' : 'Grazing');
      const wYield = wildHere.kind === 'boar' ? '2 Raw Meat + 1 Raw Hide' : '1–2 Raw Venison + 1 Raw Hide';
      const pEst = estateId > 0 ? this._estateById[estateId] : (lotEstateId > 0 ? this._estateById[lotEstateId] : null);
      const isPrivTurf = Boolean((estateId > 0 || lotEstateId > 0) && !Sim.isCivicEstate(pEst));
      const wTags = [
        { kind: 'info', text: `Yield: ${wYield} (smokes into Smoked Meat, tans into Cured Leather)` }
      ];
      if (isPrivTurf) {
        const estTurfName = this.getEstateDisplayName(estateId || lotEstateId, roster);
        wTags.push({ kind: 'feud', text: `Private ${estTurfName} Turf — Hunting here is Poaching!` });
      }
      return {
        structureLabel: `${wName} (${wState} • HP ${Math.ceil(wildHere.hp)}/${wildHere.maxHp})`,
        estateLabel: isPrivTurf ? `Grazing on ${this.getEstateDisplayName(estateId || lotEstateId, roster)} Yard` : 'Wild Valley Game Herd',
        ownersLabel: 'Click animal to inspect live herd & hunter status',
        isAbandoned: false,
        isResourceNode: true,
        isContestedLot: false,
        effectiveEstateId: 0,
        feudEstateIds: [],
        tags: wTags
      };
    }

    const lampEstId = tp.isLamp ? this.getLampPostEstateId(gx, gy, idx) : 0;
    const effectiveEstateId = estateId > 0 ? estateId : (lampEstId > 0 ? lampEstId : lotEstateId);
    const est = effectiveEstateId > 0 ? this._estateById[effectiveEstateId] : null;
    const hist = effectiveEstateId > 0 ? this.estateHistory[effectiveEstateId] : null;
    const resInfo = effectiveEstateId > 0 ? this._estateResCache[effectiveEstateId] : null;

    // 2. Structure & Integrity / Contents Line
    const integPct = tp.maxIntegrity > 0
      ? Math.max(0, Math.min(100, Math.round((tile.integrity / tp.maxIntegrity) * 100)))
      : 100;
    let structureLabel = tp.name;

    if (tp === T.STONE_WALL) {
      const wallName = (est && est.isGaol) ? 'Town Jail Wall' : ((est && est.isStoneManor) ? 'Stone Manor Wall' : 'Stone Wall');
      structureLabel = `${wallName} (${integPct}% Integrity)`;
    } else if (tp === T.ASHLAR_WALL) {
      structureLabel = `Ashlar Masonry Wall (${integPct}% Integrity)`;
    } else if (tp === T.HARDWOOD_WALL) {
      structureLabel = `Hardwood Wall (${integPct}% Integrity)`;
    } else if (tp === T.IRON_BAR_WALL) {
      structureLabel = `Iron-Barred Jail Window (${integPct}% Integrity \u2022 Clear Line-of-Sight)`;
    } else if (tp === T.CELL_DOOR) {
      structureLabel = `Locked Iron Cell Door (${integPct}% Integrity)`;
    } else if (tp === T.IRON_DOOR) {
      structureLabel = `${isInteriorDoor ? 'Iron-Bound Interior Door' : 'Iron-Bound Door'} (${integPct}% Integrity)`;
    } else if (tp === T.WOOD_WALL) {
      structureLabel = `Wood Wall (${integPct}% Integrity)`;
    } else if (tp === T.WOOD_DOOR) {
      structureLabel = `${isInteriorDoor ? 'Interior Door' : 'Wood Door'} (${integPct}% Integrity)`;
    } else if (tp === T.BED) {
      const bOwner = (tile.bedOwnerId > 0 && roster && roster[tile.bedOwnerId - 1]) ? roster[tile.bedOwnerId - 1] : null;
      structureLabel = bOwner && bOwner.alive
        ? `Homestead Bed \u2022 Rest & Warmth (${bOwner.name}'s Bunk)`
        : `Homestead Bed \u2022 Rest & Warmth (${integPct}% Integrity)`;
    } else if (tp === T.HEARTH) {
      const fuelPct = Math.max(0, Math.min(100, Math.round((tile.fuel / (T.HEARTH.fuel || 240)) * 100)));
      structureLabel = tile.fuel > 0 ? `Stone Hearth (Lit • ${fuelPct}% Fuel)` : 'Stone Hearth (Unlit)';
    } else if (tp === T.CAMPFIRE) {
      const fuelPct = Math.max(0, Math.min(100, Math.round((tile.fuel / (T.CAMPFIRE.fuel || 170)) * 100)));
      structureLabel = `Campfire (${fuelPct}% Fuel • ${Math.round(tile.temp)}°C)`;
    } else if (tp === T.DRYING_RACK && tile.storage) {
      const st = tile.storage;
      if ((st.rawMeat || 0) > 0 || (st.rawHide || 0) > 0) {
        const mPct = Math.round((st.meatSmokeProgress || 0) * 100);
        const hPct = Math.round((st.hideTanProgress || 0) * 100);
        const parts = [];
        if ((st.rawMeat || 0) > 0) parts.push(`${st.rawMeat} Raw Meat (${mPct}%)`);
        if ((st.rawHide || 0) > 0) parts.push(`${st.rawHide} Hide (${hPct}%)`);
        if (st.berries > 0) parts.push(`${st.berries} Berries`);
        if (st.rations > 0) parts.push(`${st.rations} Rations`);
        structureLabel = `Drying Rack (${parts.join(' • ')})`;
      } else if (st.berries > 0) {
        const curePct = Math.round(st.dryProgress * 100);
        structureLabel = `Drying Rack (Curing: ${curePct}% • ${st.berries} Raw${st.rations > 0 ? `, ${st.rations} Rations` : ''})`;
      } else if (st.rations > 0 || (st.smokedMeat || 0) > 0 || (st.curedLeather || 0) > 0) {
        structureLabel = `Drying Rack (${st.rations} Rations${(st.smokedMeat || 0) > 0 ? `, ${st.smokedMeat} Smoked Meat` : ''}${(st.curedLeather || 0) > 0 ? `, ${st.curedLeather} Leather` : ''})`;
      } else {
        structureLabel = `Drying Rack (Empty • ${integPct}% Integrity)`;
      }
    } else if ((tp === T.WOOD_CRATE || tp === T.STONE_GRANARY) && tile.storage) {
      const st = tile.storage;
      const items = [];
      if ((st.smokedMeat || 0) > 0) items.push(`${st.smokedMeat} Smoked Meat`);
      if ((st.rawMeat || 0) > 0) items.push(`${st.rawMeat} Raw Meat`);
      if ((st.grain || 0) > 0) items.push(`${st.grain} Grain`);
      if (st.rations > 0) items.push(`${st.rations} Rations`);
      if (st.berries > 0) items.push(`${st.berries} Berries`);
      if (st.wood > 0) items.push(`${st.wood} Wood`);
      if (st.stone > 0) items.push(`${st.stone} Stone`);
      if ((st.curedLeather || 0) > 0) items.push(`${st.curedLeather} Leather`);
      if ((st.rawHide || 0) > 0) items.push(`${st.rawHide} Raw Hide`);
      if ((st.ore || 0) > 0) items.push(`${st.ore} Ore`);
      if ((st.ingot || 0) > 0) items.push(`${st.ingot} Ingot`);
      if ((st.hardwood || 0) > 0) items.push(`${st.hardwood} Hardwood`);
      if ((st.ashlar || 0) > 0) items.push(`${st.ashlar} Ashlar`);
      structureLabel = items.length > 0
        ? `${tp.name} (${items.join(', ')})`
        : `${tp.name} (Empty • ${integPct}% Integrity)`;
    } else if (tp === T.CROP_PLOT) {
      const matPct = Math.round((tile.cropStage || 0) * 100);
      structureLabel = matPct >= 100
        ? 'Cultivated Crop Plot (Ripe Harvest!)'
        : `Cultivated Crop Plot (${matPct}% Grown)`;
    } else if (tp === T.LIVESTOCK_PADDOCK) {
      const pad = this.paddocks ? this.paddocks.find((p) => gx >= p.minX && gx <= p.maxX && gy >= p.minY && gy <= p.maxY) : null;
      structureLabel = pad
        ? `Livestock Paddock (Sheep & Goat • Meat:${pad.meatReady} Leather:${pad.leatherReady})`
        : 'Livestock Paddock';
    } else if (tp === T.SEED_LEDGER) {
      structureLabel = `Seed Ledger Desk (${tile.ledgerAuthorName ? `by ${tile.ledgerAuthorName}` : 'Cultivator Lore'})`;
    } else if (tp === T.LOFT_STAIRS) {
      const bh = this.boardingHalls ? this.boardingHalls.find((h) => h.roomId === tile.roomId || (h.stairsX === gx && h.stairsY === gy)) : null;
      const occ = (bh && this.getBoardingHallOccupants) ? this.getBoardingHallOccupants(bh.estateId, this._npcsRef) : { upper: [], lower: [] };
      structureLabel = `Boarding Loft Stairs (${occ.upper.length + occ.lower.length}/${bh ? bh.capacity : 12} lodged — Click to inspect bunks)`;
    } else if (tp === T.DEAD_DROP) {
      const soc = tile.societyId > 0 ? this.getSocietyById(tile.societyId) : this.getActiveSocietyByType('syndicate');
      structureLabel = soc
        ? `Syndicate Dead Drop — ${soc.name} (${soc.memberIds.length} member${soc.memberIds.length === 1 ? '' : 's'} • Bank:${soc.extortions || 0})`
        : 'Syndicate Dead Drop (Abandoned Cache)';
    } else if (tp === T.OCCULT_SHRINE) {
      const soc = tile.societyId > 0 ? this.getSocietyById(tile.societyId) : this.getActiveSocietyByType('cult');
      structureLabel = soc
        ? `Twilight Cult Shrine — ${soc.name} (${soc.memberIds.length} acolyte${soc.memberIds.length === 1 ? '' : 's'} • Vigils:${soc.ritualCount || 0})`
        : 'Twilight Cult Shrine (Dormant Basalt Stone)';
    } else if (tp === T.CASE_LEDGER) {
      let openCases = 0;
      if (this.activeCases) {
        for (let ci = 0; ci < this.activeCases.length; ci++) {
          if (this.activeCases[ci] && !this.activeCases[ci].resolved) openCases++;
        }
      }
      let exposedCount = 0;
      if (roster) {
        for (let ei = 0; ei < roster.length; ei++) {
          const eo = roster[ei];
          if (eo && eo.alive && eo.exposedDarkTraits && eo.exposedDarkTraits.length > 0) exposedCount++;
        }
      }
      const cStr = `${openCases} Open Case${openCases === 1 ? '' : 's'}`;
      const eStr = exposedCount > 0 ? ` (${exposedCount} Exposed Suspect${exposedCount === 1 ? '' : 's'})` : '';
      structureLabel = `\u2726 Case Ledger \u2014 ${cStr}${eStr}`;
    } else if (tp === T.FORGE_LEDGER) {
      structureLabel = `Forge Blueprint Desk (${tile.ledgerAuthorName ? `by ${tile.ledgerAuthorName}` : 'Metallurgy Lore'})`;
    } else if (tp === T.BLOOMERY) {
      structureLabel = tile.fuel > 0
        ? `Stone Bloomery (Lit ${Math.round(tile.temp)}°C)`
        : 'Stone Bloomery (Cold)';
    } else if (tp === T.ANVIL) {
      structureLabel = 'Forging Anvil (Ironworking Station)';
    } else if (tp === T.ARMORY_RACK) {
      const a = tile.armory;
      if (a) {
        const blades = (a.ironBlades || 0) + (a.sabBlades || 0);
        const mails = (a.ironMails || 0) + (a.sabMails || 0);
        structureLabel = `Armory Rack (Axes:${a.ironAxes || 0} Blades:${blades} Jerkins:${a.leatherJerkins || 0} Mail:${mails})`;
      } else {
        structureLabel = 'Armory Rack (Empty)';
      }
    } else if (tp === T.ALEMBIC) {
      const ab = tile.alembicStock;
      structureLabel = (ab && ab.distillingKind)
        ? `Distilling Alembic (Brewing ${ab.distillingKind} • ${Math.min(100, Math.round(((ab.progress || 0) / 12) * 100))}%)`
        : 'Distilling Alembic (Ready)';
    } else if (tp === T.APOTHECARY_SHELF) {
      const ap = tile.apothecary;
      structureLabel = ap
        ? `Apothecary Shelf (Poultice:${ap.poultice || 0} Tonic:${ap.frostTonic || 0} Draught:${ap.calmingDraught || 0} Herbs:${ap.herbs || 0})`
        : 'Apothecary Shelf (Empty)';
    } else if (tp === T.ALCHEMY_LEDGER) {
      structureLabel = `Alchemy Formulary Desk (${tile.ledgerAuthorName ? `by ${tile.ledgerAuthorName}` : 'Apothecary Lore'})`;
    } else if (isResourceNode) {
      const rTier = tp.resourceTier || 1;
      const tierText = rTier >= 2 ? 'Tier-2 Resource' : 'Tier-1 Resource';
      structureLabel = `${tp.name} (${tierText})`;
    } else if (tp === T.MORGUE_SLAB) {
      const mb = tile.morgueBody;
      if (mb && mb.victimName) {
        const req = mb.isNaturalCorpse ? 52 : 100;
        const pct = Math.min(100, Math.round(((mb.progress || 0) / req) * 100));
        structureLabel = mb.stage === 'released_for_burial'
          ? `Autopsy Morgue Slab (Ready for Burial: ${mb.victimName})`
          : `Autopsy Morgue Slab (Examining ${mb.victimName} • ${pct}%)`;
      } else {
        structureLabel = `Autopsy Morgue Slab (Empty • Mortician: ${tile.morgueOwnerName || 'Village'})`;
      }
    } else if (tp === T.BREWING_VAT) {
      structureLabel = `Brewing Vat (Ale Casks: ${this.tavernAle || 0}/${this.tavernAleCap || 60})`;
    } else if (tp === T.TAVERN_TABLE) {
      structureLabel = `Mead Hall Table (Tavern Patrons: ${this.countTavernPatrons(roster)})`;
    } else if (tp === T.BAR_COUNTER) {
      structureLabel = `Mead Hall Bar Counter (Ale Casks: ${this.tavernAle || 0}/${this.tavernAleCap || 60})`;
    } else if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) {
      structureLabel = `${tp.name} (${integPct}% Integrity)`;
    } else if (tp === T.FISHING_DOCK) {
      structureLabel = `Timber Fishing Pier (${integPct}% Integrity)`;
    } else if (tp === T.FISH_TRAP) {
      const ft = tile.fishTrap || { rawFish: 0, cap: 2 };
      structureLabel = `Wicker Fish Trap (${ft.rawFish || 0}/${ft.cap || 2} Raw Fish)`;
    } else if (tp === T.COBBLE_ROAD || roadState === 2) {
      structureLabel = `Cobble Trade Road (${integPct}% Integrity \u2022 Firebreak)`;
    } else if (roadState === 1 && !tile.isIndoors) {
      structureLabel = 'Packed-Earth Lane (Public Right-of-Way)';
    } else if (tp === T.TORCH_POST || tp === T.STONE_BRAZIER) {
      const lampInfo = this.getLampStatusInfo(gx, gy, idx, false);
      structureLabel = `${tp.name} (${lampInfo.status} \u2022 ${integPct}% Integrity)`;
    } else if (tp === T.MEMORIAL) {
      const bKind = tile.burialKind || (tile.memorial && tile.memorial.burialKind) || (this.isTileInCemeteryZone(gx, gy, false) ? 'hallowed' : 'wayside');
      if (bKind === 'pariah') {
        structureLabel = 'Pariah Cairn (Unconsecrated Fringe)';
      } else if (bKind === 'hallowed' || tile.isConsecrated) {
        structureLabel = 'Hallowed Memorial Cairn (Consecrated)';
      } else if (bKind === 'homestead') {
        structureLabel = 'Homestead Family Grave';
      } else {
        structureLabel = 'Memorial Cairn (Unconsecrated)';
      }
    } else if (this.isTileInCemeteryZone(gx, gy, false)) {
      const cem = this.cemetery;
      const isCornerPlinth = cem && (gx === cem.x0 || gx === cem.x0 + cem.w - 1) && (gy === cem.y0 || gy === cem.y0 + cem.h - 1);
      structureLabel = isCornerPlinth ? 'Consecrated Cemetery Corner Marker' : 'Consecrated Cemetery Grounds';
    } else if (tp === T.COUNCIL_DAIS) {
      structureLabel = "Council Speaker's Dais";
    } else if (tp === T.BALLOT_URN) {
      const vs = this.activeVoteSession && !this.activeVoteSession.tallied ? this.activeVoteSession : null;
      structureLabel = vs
        ? `Civic Ballot Urn (${vs.ballotCount || 0}/${(vs.eligibleIds && vs.eligibleIds.length) || 0} cast)`
        : 'Civic Ballot Urn (Hall in Recess)';
    } else if (tp === T.FLOWER_TROUGH || tp === T.CARVED_LANTERN || tp === T.FOUNDERS_STATUE ||
               tp === T.DICE_TABLE || tp === T.BARD_STAGE || tp === T.ARCHERY_BUTT) {
      const auraHere = this.getFunAuraAt ? this.getFunAuraAt(gx, gy) : (tp.funAura || 0);
      structureLabel = `${tp.name} (Civic Fun Prop \u2022 +${auraHere} Aura)`;
    } else if (tp === T.PILLORY) {
      const occ = this.getPilloryOccupant ? this.getPilloryOccupant(gx, gy, this._npcsRef) : null;
      structureLabel = occ ? `Stocks (Holding ${occ.name})` : 'Stocks (Empty)';
    } else if (tp === T.ARENA_POST || tp === T.ARENA_SAND) {
      const bout = this.activeArenaBout;
      structureLabel = (bout && bout.arenaId === tile.arenaId)
        ? `Dueling Arena (Live Bout: ${bout.fighterAName} vs ${bout.fighterBName})`
        : 'Dueling Arena (5\u00D75 Sanded Ring)';
    } else if (this.isMarketStallAt && this.isMarketStallAt(gx, gy)) {
      const md = this.marketDay;
      const rem = this.getMarketRemainingWares ? this.getMarketRemainingWares() : 0;
      structureLabel = `${md.peddlerName}'s Market Stall \u2022 Market Day (${rem} wares left \u2022 ${md.tradesCount || 0} trades)`;
    } else if (this.seasonalDecorGrid && this.seasonalDecorGrid[idx] > 0) {
      const dec = this.seasonalDecor && this.seasonalDecor[this.seasonalDecorGrid[idx] - 1];
      if (dec) {
        const themes = (Sim.CONFIG && Sim.CONFIG.SEASONAL_THEMES) || {};
        const tLabel = themes[dec.season] || dec.season;
        const effAura = Math.round((dec.funAura || 0) * (dec.auraMult !== undefined ? dec.auraMult : 1));
        structureLabel = `${dec.name} \u2022 ${tLabel} Holiday Decor (+${effAura} Aura${dec.placedByName ? ` \u2022 By ${dec.placedByName}` : ''})`;
      }
    } else if (tp === T.MOOT_BENCH) {
      structureLabel = 'Town Hall Oak Pew';
    } else if (tp === T.HALL_CARPET) {
      structureLabel = 'Town Hall Crimson Runner';
    } else if (tile.isIndoors || tp.isFloor) {
      structureLabel = (est && est.isMootHall)
        ? 'Town Hall Chamber Floor'
        : (tp === T.STONE_FLOOR
          ? 'Manor Flagstone Floor'
          : (tp === T.WOOD_FLOOR ? `Timber Cabin Floor (${integPct}% Integrity)` : 'Enclosed Cabin Floor'));
    } else if (isClaimedYard) {
      structureLabel = isContestedLot ? 'Contested Homestead Yard' : 'Homestead Yard';
    } else if (isBreachedRuin && tp === T.ASH) {
      structureLabel = 'Charred Homestead Wall Ruin';
    }

    // 3. Estate Ownership, Room Role, or Standalone Builder Line
    let roomRoleLabel = '';
    if (roomId > 0 && this.rooms[roomId - 1]) {
      const rRole = this.rooms[roomId - 1].role;
      roomRoleLabel = rRole === 'gaol'
        ? 'Custody Cell'
        : (rRole === 'moot_hall'
          ? 'Council Chamber'
          : (rRole === 'tavern'
            ? 'Tavern & Brewing Hall'
            : (rRole === 'boarding_hall'
              ? 'Boarding Hall & Loft Stairs'
              : (rRole === 'bedchamber'
              ? 'Bedroom Wing'
              : (rRole === 'morgue'
                ? 'Stone Morgue Wing'
                : (rRole === 'workshop'
                  ? 'Workshop Wing'
                  : (rRole === 'larder' ? 'Pantry Annex' : 'Main Hearth Hall')))))));
    } else if (isInteriorDoor) {
      const rmA = this.rooms[tile.doorRoomId - 1];
      const rmB = this.rooms[tile.doorRoomIdB - 1];
      const pickRole = (rmB && rmB.role !== 'hearth') ? rmB.role : (rmA ? rmA.role : 'hearth');
      roomRoleLabel = pickRole === 'bedchamber' ? 'Bedroom Wing Threshold' : 'Pantry Annex Threshold';
    }

    let estateLabel = '';
    let ownersLabel = '';
    let isAbandoned = false;

    if (estateId > 0) {
      const estDisp = this.getEstateDisplayName(estateId, roster);
      if (est) {
        estateLabel = `${estDisp} • ${est.tierLabel}${roomRoleLabel ? ` — ${roomRoleLabel}` : ''}`;
      } else {
        const formerTier = hist ? hist.tierLabel : 'Homestead';
        estateLabel = `${estDisp} • Damaged ${formerTier} Ruin`;
      }
      if (resInfo) {
        isAbandoned = resInfo.isAbandoned;
        ownersLabel = Sim.isCivicEstate(est)
          ? resInfo.residentsSummary
          : (resInfo.isAbandoned ? resInfo.residentsSummary : `Owners: ${resInfo.residentsSummary}`);
      }
    } else if (((isClaimedYard || isResourceNode) && lotEstateId > 0) || lampEstId > 0) {
      const yardEid = lampEstId > 0 ? lampEstId : lotEstateId;
      const yardDisp = this.getEstateDisplayName(yardEid, roster);
      const tierStr = est ? est.tierLabel : (hist ? `Damaged ${hist.tierLabel} Ruin` : 'Homestead');
      estateLabel = `${yardDisp} • ${tierStr}${est ? ' Lot' : ''}`;
      if (resInfo && !resInfo.isAbandoned && resInfo.leadOwnerName) {
        ownersLabel = `Homestead Yard — ${resInfo.leadOwnerName}'s Turf (${resInfo.residentsSummary})`;
      } else if (resInfo) {
        isAbandoned = true;
        ownersLabel = `Homestead Yard — ${resInfo.residentsSummary}`;
      }
    } else if (isResourceNode && estateId === 0 && lotEstateId === 0) {
      ownersLabel = 'Wild Commons';
      isAbandoned = false;
    } else {
      // Standalone structures outside any enclosed estate or yard (Drying Rack, Crate, Granary, Campfire, Bridge, Cairn)
      let ownerId = (tile.storage && tile.storage.ownerId > 0) ? tile.storage.ownerId : (tile.builderId || 0);
      let ownerObj = (ownerId > 0 && roster && roster[ownerId - 1]) ? roster[ownerId - 1] : null;
      let bName = ownerObj ? ownerObj.name : (tile.builderName || (tile.memorial && tile.memorial.erectedBy) || '');
      if (tp !== T.MEMORIAL && bName) {
        if (ownerObj && ownerObj.alive && !ownerObj.isExiled && !ownerObj.fleeingToOutlands) {
          ownersLabel = `Built by ${bName} (${ownerObj.getRoleLabel ? ownerObj.getRoleLabel() : (ownerObj.calling || 'Villager')})`;
        } else {
          ownersLabel = `Abandoned Structure (formerly ${bName}'s)`;
          isAbandoned = true;
        }
      }
    }

    // 4. Feud / Forensic / Cairn Tags
    const tags = [];
    if (tile.onFire) {
      tags.push({ kind: 'fire', text: `\uD83D\uDD25 Burning (${Math.round(tile.temp)}\u00B0C)` });
    }
    if (hasCrimeScene && tile.crimeScene) {
      const cs = tile.crimeScene;
      const isBuried = Boolean(cs.bodyRemoved || (this.honoredNames && this.honoredNames[cs.victimName]));
      let csText = '';
      const stageTagMap = {
        reported: 'Reported — Watch Summoned',
        scene_secured: 'Scene Secured — Awaiting Undertaker',
        awaiting_pickup: 'Awaiting Undertaker Pickup',
        in_transit: 'In Transit to Morgue',
        autopsying: 'Autopsying at Morgue',
        released_for_burial: 'Released for Burial'
      };
      const stTag = cs.custodyStage && stageTagMap[cs.custodyStage] ? ` • ${stageTagMap[cs.custodyStage]}` : '';
      if (!isBuried && cs.isNaturalCorpse) {
        csText = `\uD83D\uDC80 Unburied Body \u2014 ${cs.victimName}${stTag}`;
      } else if (!isBuried && cs.isSkeletal) {
        csText = `\uD83D\uDC80 Unburied Remains \u2014 Victim: ${cs.victimName} (Blood washed away)${stTag}`;
      } else if (!isBuried) {
        csText = `\uD83E\uDE78 Murder Crime Scene \u2014 Victim: ${cs.victimName} (${cs.woundType})${stTag}`;
      } else {
        csText = `\uD83E\uDE78 Fading Bloodstains \u2014 ${cs.victimName} (${cs.custodyStage === 'buried' ? 'Body buried' : (stTag ? stTag.slice(3) : 'Body removed')})`;
      }
      tags.push({ kind: 'crime', text: csText });
    }
    if (tp === T.MEMORIAL) {
      const honored = tile.memorialFor || (tile.memorial && tile.memorial.name) || 'Fallen Villager';
      const raisedBy = (tile.memorial && tile.memorial.erectedBy) ? ` (raised by ${tile.memorial.erectedBy})` : '';
      const bKind = tile.burialKind || (tile.memorial && tile.memorial.burialKind) || (this.isTileInCemeteryZone(gx, gy, false) ? 'hallowed' : 'wayside');
      if (bKind === 'pariah') {
        tags.push({
          kind: 'crime',
          text: `\uD83E\uDEA6 Pariah Cairn marking ${honored} \u2014 Denied Hallowed Ground`
        });
      } else if (bKind === 'hallowed' || tile.isConsecrated) {
        const reint = (tile.memorial && tile.memorial.reinterredBy) ? ` \u2022 Re-interred by ${tile.memorial.reinterredBy}` : '';
        tags.push({
          kind: 'cairn',
          text: `\uD83E\uDEA6 Hallowed Grave honoring ${honored}${raisedBy}${reint}`
        });
      } else if (bKind === 'homestead') {
        tags.push({
          kind: 'cairn',
          text: `\uD83E\uDEA6 Private Homestead Grave honoring ${honored}${raisedBy}`
        });
      } else {
        tags.push({
          kind: 'cairn',
          text: `\uD83E\uDEA6 Memorial Cairn honoring ${honored}${raisedBy}`
        });
      }
    } else if (this.isTileInCemeteryZone(gx, gy, false) && this.cemetery) {
      tags.push({
        kind: 'cairn',
        text: `\uD83E\uDEA6 Consecrated Civic Cemetery (Day ${this.cemetery.consecratedDay})`
      });
    }
    if (porchState > 0 && this.isWallTile(tp)) {
      const porchInfo = this.getLampStatusInfo(gx, gy, idx, true);
      const pStatus = porchInfo.status;
      const pKind = pStatus === 'Snuffed!' ? 'crime' : 'cairn';
      const pBy = tile.porchBuilderName ? ` \u2022 Hung by ${tile.porchBuilderName}` : '';
      tags.push({
        kind: pKind,
        text: `\uD83C\uDFEE Porch Lantern: ${pStatus}${pBy}`
      });
    } else if (tp.isLamp) {
      const lampInfo = this.getLampStatusInfo(gx, gy, idx, false);
      if (lampInfo.status === 'Snuffed!' || (tile.lampSnuffedTick >= 0 && (this.tickCount - tile.lampSnuffedTick) <= 520)) {
        tags.push({
          kind: 'crime',
          text: '\uD83D\uDD6F\uFE0F Forensic Clue: Lamp wick was deliberately pinched & snuffed!'
        });
      } else if (lampInfo.status === 'Doused by Rain') {
        tags.push({
          kind: 'cairn',
          text: '\uD83C\uDF27\uFE0F Doused by heavy rain — Guards/Chaplains re-light on dusk rounds'
        });
      }
    }
    if (est && est.isGaol && resInfo && resInfo.inmates && resInfo.inmates.length > 0) {
      const tpd = 24 * Sim.CONFIG.TICKS_PER_HOUR;
      for (let ii = 0; ii < resInfo.inmates.length; ii++) {
        const inm = resInfo.inmates[ii];
        const remDays = Math.max(0.1, (inm.jailTicksRemaining || 0) / tpd).toFixed(1);
        const rehabPct = Math.min(82, Math.round((0.45 + (inm.jailRehabBonus || 0) - (inm.hasTrait && inm.hasTrait('bloodthirsty') ? 0.22 : 0)) * 100));
        tags.push({
          kind: 'crime',
          text: `\u26D3\uFE0F Inmate: ${inm.name} (${remDays}d left \u2022 Rehab: ${rehabPct}%)`
        });
      }
    }
    if (resInfo && resInfo.isAbandoned && resInfo.squatters && resInfo.squatters.length > 0) {
      for (let si = 0; si < resInfo.squatters.length; si++) {
        const sq = resInfo.squatters[si];
        const sqRole = sq.isExiled ? 'Exile' : 'Drifter';
        tags.push({
          kind: sq.isExiled ? 'crime' : 'feud',
          text: `Squatter: ${sq.name} (${sqRole})`
        });
      }
    }
    if (tp === T.COBBLE_ROAD || roadState === 2) {
      tags.push({
        kind: 'cairn',
        text: '\uD83D\uDEE4\uFE0F Paved Trade Corridor \u2022 Sheds deep snow & blocks brushfire spread'
      });
    } else if (roadState === 1 && isClaimedYard) {
      tags.push({
        kind: 'cairn',
        text: '\uD83D\uDEE4\uFE0F Public Right-of-Way through Homestead Yard'
      });
    }
    if (resInfo && resInfo.feudEstateIds && resInfo.feudEstateIds.length > 0) {
      for (let fi = 0; fi < resInfo.feudEstateIds.length; fi++) {
        const fid = resInfo.feudEstateIds[fi];
        const fRes = this._estateResCache[fid];
        const fWho = (fRes && !fRes.isAbandoned && fRes.leadOwnerName) ? ` (${fRes.leadOwnerName})` : '';
        tags.push({
          kind: 'feud',
          text: `\u2694\uFE0F Turf Feud with ${this.getEstateDisplayName(fid, roster)}`
        });
      }
    } else if (isContestedLot) {
      tags.push({ kind: 'feud', text: '\u2694\uFE0F Contested Homestead Border' });
    }
    const isGaolCellTile = Boolean(
      this.gaolEstateId > 0 && (
        tp === T.IRON_BAR_WALL ||
        tp === T.CELL_DOOR ||
        (tile.isIndoors && roomId > 0 && this.getEstateIdForRoom(roomId) === this.gaolEstateId)
      )
    );
    if (isResourceNode) {
      let resState = 'Wild Deposit';
      if (tp.resourceStateKind === 'berries' || (tp.maxCharges > 0 && typeof tile.berries === 'number' && typeof tile.charges !== 'number')) {
        const maxC = tp.maxCharges || 3;
        const cur = Math.max(0, tile.berries || 0);
        resState = cur > 0
          ? `Ripe (${cur}/${maxC})`
          : (this.season === 'Winter' ? `Winter Dormant (0/${maxC})` : 'Foraged \u2022 Regrowing');
      } else if (tp.maxCharges > 0 && typeof tile.charges === 'number') {
        const cur = Math.max(0, tile.charges || 0);
        resState = cur > 0 ? `Ready (${cur}/${tp.maxCharges})` : 'Depleted \u2022 Regrowing';
      } else if (tp.resourceStateKind === 'felled') {
        resState = 'Mature Stand (Fells on Harvest)';
      } else if (tp.resourceStateKind === 'quarry') {
        resState = 'Rich Deposit (Persistent Quarry)';
      }
      tags.push({
        kind: 'resource',
        text: `Yield: ${tp.resourceYield || tp.name} \u2022 ${resState}`
      });
      tags.push({
        kind: (tp.resourceTier || 1) >= 2 ? 'resource-t2' : 'resource',
        text: `Harvest: ${tp.harvestReq || 'Hand-Foraged'}`
      });
    }
    if (tp === T.CASE_LEDGER) {
      tags.push({ kind: 'prop', text: 'Click to inspect dossier' });
    } else if (hasCrimeScene || Boolean(tp.propKind) || isGaolCellTile) {
      tags.push({ kind: 'prop', text: 'Click to inspect' });
    }

    return {
      gx,
      gy,
      structureLabel,
      integrityPct: integPct,
      estateId,
      yardEstateId: lotEstateId,
      effectiveEstateId,
      roomId,
      roomRoleLabel,
      estateLabel,
      ownersLabel,
      residentsSummary: resInfo ? resInfo.residentsSummary : '',
      isAbandoned,
      isBreachedRuin,
      isContestedLot,
      isResourceNode,
      feudEstateIds: (resInfo && resInfo.feudEstateIds) ? resInfo.feudEstateIds : [],
      tags
    };
  },

  getLotEstateAt(x, y) {
    if (!this.inBounds(x, y)) return 0;
    return this.lotEstateGrid[y * this.w + x] || 0;
  },

  getRoomById(roomId) {
    if (!roomId) return null;
    for (let i = 0; i < this.rooms.length; i++) {
      if (this.rooms[i].id === roomId) return this.rooms[i];
    }
    return null;
  },

  wallBordersIndoorRoom(x, y) {
    const W = this.w, H = this.h;
    if (x + 1 < W && this.grid[y][x + 1].isIndoors) return this.grid[y][x + 1].roomId;
    if (x - 1 >= 0 && this.grid[y][x - 1].isIndoors) return this.grid[y][x - 1].roomId;
    if (y + 1 < H && this.grid[y + 1][x].isIndoors) return this.grid[y + 1][x].roomId;
    if (y - 1 >= 0 && this.grid[y - 1][x].isIndoors) return this.grid[y - 1][x].roomId;
    // Include outer corner wall posts of enclosed rooms!
    for (let dy = -1; dy <= 1; dy += 2) {
      const ny = y + dy;
      if (ny < 0 || ny >= H) continue;
      for (let dx = -1; dx <= 1; dx += 2) {
        const nx = x + dx;
        if (nx < 0 || nx >= W) continue;
        const diag = this.grid[ny][nx];
        if (diag.isIndoors && diag.roomId > 0 &&
            this.isEnclosureBarrier(this.grid[y][nx].type) &&
            this.isEnclosureBarrier(this.grid[ny][x].type)) {
          return diag.roomId;
        }
      }
    }
    return 0;
  },

  getEstateOwnerInfo(estateId, npcs = null) {
    if (!estateId || estateId <= 0) return null;
    const roster = npcs || this._npcsRef;
    if (!roster) return null;
    let fallbackChild = null;
    let damagedAdult = null;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive) continue;
      if (o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === estateId) {
        if (o.getStage() !== 'Child') {
          return { owner: o, ownerId: o.id, ownerName: o.name };
        }
        if (!fallbackChild) fallbackChild = o;
      } else if (!damagedAdult && !o.isExiled && o.savedHomeShells && o.savedHomeShells.length > 0 &&
                 o.savedHomeShells[0].estateId === estateId) {
        damagedAdult = o;
      }
    }
    if (damagedAdult) {
      return { owner: damagedAdult, ownerId: damagedAdult.id, ownerName: damagedAdult.name };
    }
    if (fallbackChild) {
      return { owner: fallbackChild, ownerId: fallbackChild.id, ownerName: fallbackChild.name };
    }
    const hist = this.estateHistory && this.estateHistory[estateId];
    if (hist && hist.lastOwnerNames) {
      const lid = (hist.lastOwnerIds && hist.lastOwnerIds[0]) || 0;
      const lObj = (lid > 0 && roster[lid - 1] && roster[lid - 1].alive) ? roster[lid - 1] : null;
      return { owner: lObj, ownerId: lObj ? lObj.id : 0, ownerName: hist.lastOwnerNames };
    }
    return null;
  },

  getEstateImpactAt(x, y) {
    if (!this.inBounds(x, y)) return null;
    const T = Sim.CONFIG.TILES;
    const idx = y * this.w + x;
    const tile = this.grid[y][x];
    const sEid = this.structureEstateGrid[idx];
    if (sEid > 0) {
      const kind = this.isAnyDoorTile(tile.type) ? 'door' : (this.isWallTile(tile.type) ? 'wall' : 'interior');
      return { estateId: sEid, kind };
    }
    if (tile.roomId > 0) {
      const eid = this.getEstateIdForRoom(tile.roomId);
      if (eid > 0) return { estateId: eid, kind: 'interior' };
    }
    if (this.isAnyDoorTile(tile.type) && tile.doorRoomId > 0) {
      const eid = this.getEstateIdForRoom(tile.doorRoomId);
      if (eid > 0) return { estateId: eid, kind: 'door' };
    }
    if (this.isWallTile(tile.type)) {
      const bRm = this.wallBordersIndoorRoom(x, y);
      if (bRm > 0) {
        const eid = this.getEstateIdForRoom(bRm);
        if (eid > 0) return { estateId: eid, kind: 'wall' };
      }
    }
    // Even if wall #1 just burned down and broke room enclosure, ruinEstateGrid preserves Estate attribution on remaining walls/beds/floors!
    const ruinEid = this.ruinEstateGrid[idx];
    if (ruinEid > 0 && (this.isWallTile(tile.type) || this.isAnyDoorTile(tile.type) ||
                        tile.type === T.BED || tile.type === T.HEARTH || tile.type.isFloor || tile.type.isStorage)) {
      const kind = this.isAnyDoorTile(tile.type) ? 'door' : (this.isWallTile(tile.type) ? 'wall' : 'interior');
      return { estateId: ruinEid, kind };
    }
    const lotEid = this.getLotEstateAt(x, y);
    if (lotEid > 0) {
      const isStruct = Boolean(tile.type.isStorage || this.isWallTile(tile.type) || this.isAnyDoorTile(tile.type));
      return { estateId: lotEid, kind: isStruct ? 'yard_struct' : 'yard' };
    }
    return null;
  },

  estateHasCultivatorInfra(estateId) {
    if (!estateId || estateId <= 0) return false;
    if (this.paddocks && this.paddocks.length > 0) {
      for (let i = 0; i < this.paddocks.length; i++) {
        if (this.paddocks[i] && this.paddocks[i].estateId === estateId) return true;
      }
    }
    const T = Sim.CONFIG.TILES;
    const est = this.getEstateById ? this.getEstateById(estateId) : null;
    if (!est) return false;
    if (est.roomIds && this.getRoomById) {
      for (let ri = 0; ri < est.roomIds.length; ri++) {
        const rm = this.getRoomById(est.roomIds[ri]);
        if (!rm) continue;
        for (let y = rm.minY; y <= rm.maxY; y++) {
          const row = this.grid[y];
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = row[x];
            if (t && t.isIndoors && t.roomId === rm.id && t.type === T.SEED_LEDGER && !t.onFire) {
              return true;
            }
          }
        }
      }
    }
    const minY = Math.max(0, est.minY - 6);
    const maxY = Math.min(this.h - 1, est.maxY + 6);
    const minX = Math.max(0, est.minX - 6);
    const maxX = Math.min(this.w - 1, est.maxX + 6);
    for (let y = minY; y <= maxY; y++) {
      const row = this.grid[y];
      for (let x = minX; x <= maxX; x++) {
        const t = row[x];
        if (!t || t.onFire) continue;
        if ((t.type === T.CROP_PLOT || t.type === T.LIVESTOCK_PADDOCK) && t.cropEstateId === estateId) {
          return true;
        }
        if (t.type === T.SEED_LEDGER && t.ledgerEstateId === estateId) {
          return true;
        }
      }
    }
    return false;
  },

  compareEstatesForConsolidation(eid1, eid2) {
    const est1 = (eid1 > 0 && this.getEstateById) ? this.getEstateById(eid1) : null;
    const est2 = (eid2 > 0 && this.getEstateById) ? this.getEstateById(eid2) : null;
    if (est1 && !est2) return 1;
    if (!est1 && est2) return -1;
    if (!est1 && !est2) return 0;
    const tierDiff = (est1.tier || 1) - (est2.tier || 1);
    if (tierDiff !== 0) return tierDiff;
    const comfDiff = (est1.comfort || 0) - (est2.comfort || 0);
    if (comfDiff !== 0) return comfDiff;
    const roomDiff = (est1.roomCount || 1) - (est2.roomCount || 1);
    if (roomDiff !== 0) return roomDiff;
    return (est1.totalTiles || 0) - (est2.totalTiles || 0);
  },

  overlapsActiveCivicProject(est) {
    if (!est) return false;
    const minX = est.minX;
    const maxX = est.maxX;
    const minY = est.minY;
    const maxY = est.maxY;
    if (minX === undefined || maxX === undefined || minY === undefined || maxY === undefined) return false;
    const list = [this.boardingHallProject, this.tavernProject, this.gaolProject, this.mootHallProject];
    for (let i = 0; i < list.length; i++) {
      const proj = list[i];
      if (!proj || proj.w <= 0 || proj.h <= 0) continue;
      if (minX <= proj.x0 + proj.w - 1 && maxX >= proj.x0 && minY <= proj.y0 + proj.h - 1 && maxY >= proj.y0) {
        return true;
      }
    }
    return false;
  },

  isResidentialEstate(est) {
    if (!est || Sim.isCivicEstate(est)) return false;
    if (this.overlapsActiveCivicProject(est)) return false;
    return true;
  },

  isCustodyRoom(roomOrId) {
    if (!roomOrId) return false;
    const rm = (typeof roomOrId === 'number')
      ? (this.getRoomById ? this.getRoomById(roomOrId) : null)
      : roomOrId;
    const rid = (typeof roomOrId === 'number') ? roomOrId : (rm ? rm.id : 0);
    if (rid > 0 && this.gaol && this.gaol.roomId > 0 && this.gaol.roomId === rid) return true;
    if (!rm) return false;
    return Boolean(rm.isGaolRoom || rm.role === 'gaol' || rm.role === 'custody_cell' || rm.role === 'jail');
  },

  ensureEstateConnectivity(estateId = 0) {
    if (this._inConnectivityPass) return false;
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const isWalkableOutdoor = (x, y) => {
      if (!this.inBounds(x, y)) return false;
      const t = this.grid[y][x];
      if (!t || t.isIndoors || !t.type) return false;
      return Boolean(t.type.walkable && t.type !== T.WATER && !Sim.isWallTile(t.type) && !Sim.isAnyDoorTile(t.type));
    };
    const isEstIndoor = (x, y, eid) => {
      if (!this.inBounds(x, y)) return false;
      const t = this.grid[y][x];
      return Boolean(t && t.isIndoors && t.roomId > 0 && this.getEstateIdForRoom(t.roomId) === eid);
    };
    const isRoomIndoor = (x, y, rid) => {
      if (!this.inBounds(x, y)) return false;
      const t = this.grid[y][x];
      return Boolean(t && t.isIndoors && t.roomId === rid);
    };

    const repairOne = (est) => {
      if (!est || est.isGaol || !est.roomIds || est.roomIds.length === 0) return false;
      let punched = false;
      const eid = est.id;
      const rooms = [];
      for (let ri = 0; ri < est.roomIds.length; ri++) {
        const rm = this.getRoomById ? this.getRoomById(est.roomIds[ri]) : null;
        if (rm) rooms.push(rm);
      }
      if (rooms.length === 0) return false;
      const coreRm = (est.hearthRoomId && this.getRoomById && this.getRoomById(est.hearthRoomId)) || rooms[0];

      // Pass 1: Verify at least 1 exterior door touching a walkable outdoor tile
      let extDoorCount = 0;
      const roomHasExtDoor = Object.create(null);
      for (let ri = 0; ri < rooms.length; ri++) {
        const rm = rooms[ri];
        const minY = Math.max(0, rm.minY - 1);
        const maxY = Math.min(H - 1, rm.maxY + 1);
        const minX = Math.max(0, rm.minX - 1);
        const maxX = Math.min(W - 1, rm.maxX + 1);
        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const t = this.grid[y][x];
            if (!t || !Sim.isAnyDoorTile(t.type)) continue;
            const nIn = isEstIndoor(x, y - 1, eid) || isEstIndoor(x, y + 1, eid) || isEstIndoor(x - 1, y, eid) || isEstIndoor(x + 1, y, eid);
            const nOut = isWalkableOutdoor(x, y - 1) || isWalkableOutdoor(x, y + 1) || isWalkableOutdoor(x - 1, y) || isWalkableOutdoor(x + 1, y);
            if (nIn && nOut) {
              extDoorCount++;
              roomHasExtDoor[rm.id] = true;
            }
          }
        }
      }

      if (extDoorCount === 0) {
        const tryOrder = [coreRm];
        for (let ri = 0; ri < rooms.length; ri++) {
          if (rooms[ri].id !== coreRm.id) tryOrder.push(rooms[ri]);
        }
        let bestX = -1;
        let bestY = -1;
        let bestScore = -9999;
        for (let ri = 0; ri < tryOrder.length && bestX < 0; ri++) {
          const rm = tryOrder[ri];
          const x0 = Math.max(1, rm.minX - 1);
          const x1 = Math.min(W - 2, rm.maxX + 1);
          const y0 = Math.max(1, rm.minY - 1);
          const y1 = Math.min(H - 2, rm.maxY + 1);
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              const onLR = (x === x0 || x === x1);
              const onTB = (y === y0 || y === y1);
              if (!onLR && !onTB) continue;
              if (onLR && onTB) continue; // skip corners
              const t = this.grid[y][x];
              if (!t || Sim.isAnyDoorTile(t.type)) continue;
              const vPair = (isEstIndoor(x, y - 1, eid) && isWalkableOutdoor(x, y + 1)) ||
                            (isEstIndoor(x, y + 1, eid) && isWalkableOutdoor(x, y - 1));
              const hPair = (isEstIndoor(x - 1, y, eid) && isWalkableOutdoor(x + 1, y)) ||
                            (isEstIndoor(x + 1, y, eid) && isWalkableOutdoor(x - 1, y));
              if (!vPair && !hPair) continue;
              // Prefer core room south wall midpoint
              const isSouth = (y === y1);
              const sc = (isSouth ? 50 : 0) - Math.abs(x - rm.cx) - Math.abs(y - rm.cy) * 0.5;
              if (sc > bestScore) {
                bestScore = sc;
                bestX = x;
                bestY = y;
              }
            }
          }
        }
        if (bestX >= 0) {
          this.setTile(bestX, bestY, T.WOOD_DOOR);
          roomHasExtDoor[coreRm.id] = true;
          punched = true;
        }
      }

      // Pass 2: Verify every room in multi-room estate connects via door to the estate graph (or outdoors)
      if (rooms.length >= 2) {
        const adj = Object.create(null);
        for (let ri = 0; ri < rooms.length; ri++) adj[rooms[ri].id] = [];
        for (let ri = 0; ri < rooms.length; ri++) {
          const rm = rooms[ri];
          const minY = Math.max(0, rm.minY - 1);
          const maxY = Math.min(H - 1, rm.maxY + 1);
          const minX = Math.max(0, rm.minX - 1);
          const maxX = Math.min(W - 1, rm.maxX + 1);
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const t = this.grid[y][x];
              if (!t || !Sim.isAnyDoorTile(t.type)) continue;
              const checkPair = (ax, ay, bx, by) => {
                if (!this.inBounds(ax, ay) || !this.inBounds(bx, by)) return;
                const ta = this.grid[ay][ax];
                const tb = this.grid[by][bx];
                if (ta && tb && ta.isIndoors && tb.isIndoors && ta.roomId > 0 && tb.roomId > 0 && ta.roomId !== tb.roomId) {
                  if (this.getEstateIdForRoom(ta.roomId) === eid && this.getEstateIdForRoom(tb.roomId) === eid) {
                    if (adj[ta.roomId] && adj[ta.roomId].indexOf(tb.roomId) === -1) adj[ta.roomId].push(tb.roomId);
                    if (adj[tb.roomId] && adj[tb.roomId].indexOf(ta.roomId) === -1) adj[tb.roomId].push(ta.roomId);
                  }
                }
              };
              checkPair(x, y - 1, x, y + 1);
              checkPair(x - 1, y, x + 1, y);
            }
          }
        }
        const connected = Object.create(null);
        const queue = [];
        for (let ri = 0; ri < rooms.length; ri++) {
          if (roomHasExtDoor[rooms[ri].id]) { connected[rooms[ri].id] = true; queue.push(rooms[ri].id); }
        }
        if (queue.length === 0) { connected[coreRm.id] = true; queue.push(coreRm.id); }
        while (queue.length > 0) {
          const cur = queue.shift();
          const nbrs = adj[cur] || [];
          for (let ni = 0; ni < nbrs.length; ni++) {
            if (!connected[nbrs[ni]]) { connected[nbrs[ni]] = true; queue.push(nbrs[ni]); }
          }
        }
        for (let ri = 0; ri < rooms.length; ri++) {
          const rm = rooms[ri];
          if (connected[rm.id]) continue;
          const x0 = Math.max(1, rm.minX - 1);
          const x1 = Math.min(W - 2, rm.maxX + 1);
          const y0 = Math.max(1, rm.minY - 1);
          const y1 = Math.min(H - 2, rm.maxY + 1);
          let linked = false;
          // Try punching an interior door shared with an already-connected room
          for (let y = y0; y <= y1 && !linked; y++) {
            for (let x = x0; x <= x1 && !linked; x++) {
              const onLR = (x === x0 || x === x1);
              const onTB = (y === y0 || y === y1);
              if ((!onLR && !onTB) || (onLR && onTB)) continue;
              const vShare = (isRoomIndoor(x, y - 1, rm.id) && isEstIndoor(x, y + 1, eid) && connected[this.grid[y + 1][x].roomId]) ||
                             (isRoomIndoor(x, y + 1, rm.id) && isEstIndoor(x, y - 1, eid) && connected[this.grid[y - 1][x].roomId]);
              const hShare = (isRoomIndoor(x - 1, y, rm.id) && isEstIndoor(x + 1, y, eid) && connected[this.grid[y][x + 1].roomId]) ||
                             (isRoomIndoor(x + 1, y, rm.id) && isEstIndoor(x - 1, y, eid) && connected[this.grid[y][x - 1].roomId]);
              if (vShare || hShare) {
                this.setTile(x, y, T.WOOD_DOOR);
                connected[rm.id] = true;
                punched = true;
                linked = true;
              }
            }
          }
          // Fallback: exterior door on disconnected room
          if (!linked) {
            for (let y = y0; y <= y1 && !linked; y++) {
              for (let x = x0; x <= x1 && !linked; x++) {
                const onLR = (x === x0 || x === x1);
                const onTB = (y === y0 || y === y1);
                if ((!onLR && !onTB) || (onLR && onTB)) continue;
                const vExt = (isRoomIndoor(x, y - 1, rm.id) && isWalkableOutdoor(x, y + 1)) ||
                             (isRoomIndoor(x, y + 1, rm.id) && isWalkableOutdoor(x, y - 1));
                const hExt = (isRoomIndoor(x - 1, y, rm.id) && isWalkableOutdoor(x + 1, y)) ||
                             (isRoomIndoor(x + 1, y, rm.id) && isWalkableOutdoor(x - 1, y));
                if (vExt || hExt) {
                  this.setTile(x, y, T.WOOD_DOOR);
                  connected[rm.id] = true;
                  punched = true;
                  linked = true;
                }
              }
            }
          }
        }
      }

      return punched;
    };

    let anyPunched = false;
    if (estateId > 0) {
      const targetEst = this.getEstateById ? this.getEstateById(estateId) : null;
      anyPunched = repairOne(targetEst);
    } else if (this.estates && this.estates.length > 0) {
      for (let ei = 0; ei < this.estates.length; ei++) {
        if (repairOne(this.estates[ei])) anyPunched = true;
      }
    }
    if (anyPunched) {
      this._inConnectivityPass = true;
      try {
        this.recalculateRooms();
      } finally {
        this._inConnectivityPass = false;
      }
    }
    return anyPunched;
  },

  countSiteSalvageableTiles(site, npcs = null) {
    if (!site) return 0;
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcsRef || [];
    let count = 0;
    const x0 = Math.max(0, site.x0);
    const y0 = Math.max(0, site.y0);
    const x1 = Math.min(this.w - 1, site.x0 + site.w - 1);
    const y1 = Math.min(this.h - 1, site.y0 + site.h - 1);
    for (let y = y0; y <= y1; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = x0; x <= x1; x++) {
        const t = row[x];
        if (!t || t.onFire) continue;
        const tp = t.type;
        if (tp !== T.WOOD_WALL && tp !== T.HARDWOOD_WALL && tp !== T.STONE_WALL && tp !== T.ASHLAR_WALL && tp !== T.WOOD_DOOR) continue;
        const idx = y * this.w + x;
        const isCondemnedTarget = Boolean(site.isDemolition && site.estateId > 0 &&
          ((this.structureEstateGrid && this.structureEstateGrid[idx] === site.estateId) ||
           (this.wallBordersIndoorRoom && this.getEstateIdForRoom(this.wallBordersIndoorRoom(x, y)) === site.estateId)));
        if (!isCondemnedTarget) {
          if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) continue;
          if (this.wallBordersIndoorRoom && this.wallBordersIndoorRoom(x, y) > 0) continue;
        }
        let inActiveProj = false;
        for (let ni = 0; ni < roster.length; ni++) {
          const o = roster[ni];
          if (!o || !o.alive || o.isExiled || o.isImprisoned || !o.homeProject) continue;
          const hp = o.homeProject;
          if (x >= hp.x0 && x < hp.x0 + hp.w && y >= hp.y0 && y < hp.y0 + hp.h) {
            inActiveProj = true;
            break;
          }
        }
        if (inActiveProj) continue;
        count++;
      }
    }
    return count;
  },

  registerAbandonedSite(proj, ownerId = 0, reason = 'stalled', npcs = null) {
    if (!proj || proj.w <= 0 || proj.h <= 0) return null;
    if (!Array.isArray(this.abandonedSites)) this.abandonedSites = [];
    for (let i = 0; i < this.abandonedSites.length; i++) {
      const ex = this.abandonedSites[i];
      if (ex && ex.x0 === proj.x0 && ex.y0 === proj.y0 && ex.w === proj.w && ex.h === proj.h) {
        ex.salvageable = true;
        ex.reason = reason;
        return ex;
      }
    }
    const cand = {
      id: this._nextAbandonedSiteId++,
      x0: proj.x0,
      y0: proj.y0,
      w: proj.w,
      h: proj.h,
      doorX: proj.doorX ?? -1,
      doorY: proj.doorY ?? -1,
      isAnnex: Boolean(proj.isAnnex),
      ownerId: ownerId || 0,
      lastProgressTick: proj.lastProgressTick !== undefined ? proj.lastProgressTick : this.tickCount,
      flaggedTick: this.tickCount,
      salvageable: true,
      reason
    };
    if (this.countSiteSalvageableTiles(cand, npcs) <= 0) return null;
    this.abandonedSites.push(cand);
    return cand;
  },

  evaluateAbandonedBuildSites(npcs = null, log = null) {
    const roster = npcs || this._npcsRef || [];
    const stallTicks = ((Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840) * 3;
    let flagged = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.homeProject) continue;
      const p = n.homeProject;
      const lpt = p.lastProgressTick !== undefined ? p.lastProgressTick : this.tickCount;
      let reason = '';
      if (!n.alive || n.isOffMap || n.isExiled || n.isImprisoned) reason = 'owner_gone';
      else if (!p.isAnnex && !p.isRepair && n.homeRoomId > 0 && !p.upsizeFromEstateId) reason = 'owner_moved';
      else if ((this.tickCount - lpt) >= stallTicks) reason = 'stalled';
      if (!reason) continue;
      n.homeProject = null;
      const added = this.registerAbandonedSite(p, n.id, reason, roster);
      if (added) flagged++;
    }
    if (Array.isArray(this.abandonedSites) && this.abandonedSites.length > 0) {
      for (let i = this.abandonedSites.length - 1; i >= 0; i--) {
        if (this.countSiteSalvageableTiles(this.abandonedSites[i], roster) <= 0) {
          this.abandonedSites.splice(i, 1);
        }
      }
    }
    if (this.refreshDerelictEstateCount) this.refreshDerelictEstateCount();
    return flagged;
  },

  refreshDerelictEstateCount() {
    let cnt = 0;
    const histMap = this.estateHistory;
    if (histMap) {
      for (const eidStr in histMap) {
        const h = histMap[eidStr];
        if (h && h.derelictForSalvage) cnt++;
      }
    }
    this._derelictEstateCount = cnt;
    return cnt;
  },

  clearEstateVacancyState(estateId) {
    if (!estateId || estateId <= 0) return false;
    const est = this.getEstateById ? this.getEstateById(estateId) : null;
    const hist = this.estateHistory && this.estateHistory[estateId];
    const wasDerelict = Boolean((est && est.derelictForSalvage) || (hist && hist.derelictForSalvage));
    if (est) {
      est.isVacant = false;
      est.vacantSinceDay = 0;
      est.derelictForSalvage = false;
    }
    if (hist) {
      hist.isVacant = false;
      hist.vacantSinceDay = 0;
      hist.derelictForSalvage = false;
    }
    if (wasDerelict) this.refreshDerelictEstateCount();
    return true;
  },

  evaluateVacantEstateWatchdog(npcs = null, log = null) {
    if (!this.estates || this.estates.length === 0) return 0;
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : (this.addLog ? this.addLog.bind(this) : null);
    const dayNow = this.day || 1;
    let flagged = 0;

    for (let ei = 0; ei < this.estates.length; ei++) {
      const est = this.estates[ei];
      if (!est || !est.isVacant) continue;
      // 1. Strict civic / cemetery exclusion
      if (!this.isResidentialEstate(est)) continue;
      const cx = (est.minX + est.maxX) >> 1;
      const cy = (est.minY + est.maxY) >> 1;
      if (this.isTileInCemeteryZone && this.isTileInCemeteryZone(cx, cy, false)) continue;
      // 2. Condemned estates are already handled by demolition sites
      if (est.condemnedForDemolition) continue;

      const hist = this.estateHistory && this.estateHistory[est.id];
      // 3. Living resident safety check (never mark occupied homes derelict)
      let hasLivingResident = false;
      for (let i = 0; i < roster.length; i++) {
        const n = roster[i];
        if (!n || !n.alive || n.isOffMap || n.isExiled) continue;
        if (n.homeRoomId > 0 && this.getEstateIdForRoom && this.getEstateIdForRoom(n.homeRoomId) === est.id) {
          hasLivingResident = true;
          break;
        }
      }
      if (hasLivingResident) {
        this.clearEstateVacancyState(est.id);
        continue;
      }

      // 4. Held-in-trust Youth heir exclusion
      if ((est.pendingHeirId || 0) > 0) {
        const pHeir = roster[est.pendingHeirId - 1];
        if (pHeir && pHeir.alive && !pHeir.isOffMap && !pHeir.isExiled) continue;
        est.pendingHeirId = 0;
        if (hist) hist.pendingHeirId = 0;
      }

      // 5. Unburied corpse or active crime scene exclusion
      if (this.estateHasUnburiedCorpse && this.estateHasUnburiedCorpse(est.id)) continue;
      let hasCrimeHere = false;
      if (this.crimeScenes && this.crimeScenes.length > 0) {
        for (let ci = 0; ci < this.crimeScenes.length; ci++) {
          const cs = this.crimeScenes[ci];
          if (!cs || cs.buried || cs.isBuried) continue;
          const inBounds = cs.x >= est.minX && cs.x <= est.maxX && cs.y >= est.minY && cs.y <= est.maxY;
          const inRoom = Boolean(cs.roomId > 0 && est.roomIds && est.roomIds.indexOf(cs.roomId) !== -1);
          if (inBounds || inRoom) {
            hasCrimeHere = true;
            break;
          }
        }
      }
      if (hasCrimeHere) continue;

      // Stamp vacantSinceDay if unset (preserving existing vacancy clock)
      if (!(est.vacantSinceDay > 0)) {
        const prevStart = (hist && hist.vacantSinceDay > 0) ? (hist.vacantSinceDay | 0) : dayNow;
        est.vacantSinceDay = prevStart;
        if (hist) hist.vacantSinceDay = prevStart;
      } else if (hist && !(hist.vacantSinceDay > 0)) {
        hist.vacantSinceDay = est.vacantSinceDay | 0;
      }

      if (!est.derelictForSalvage && (dayNow - est.vacantSinceDay) >= 15) {
        est.derelictForSalvage = true;
        if (hist) {
          hist.derelictForSalvage = true;
          hist.vacantSinceDay = est.vacantSinceDay;
        }
        // Evacuate all stored items from the derelict estate to nearest village storage
        const y0 = Math.max(0, (est.minY | 0));
        const y1 = Math.min(this.h - 1, (est.maxY | 0));
        const x0 = Math.max(0, (est.minX | 0));
        const x1 = Math.min(this.w - 1, (est.maxX | 0));
        for (let y = y0; y <= y1; y++) {
          const row = this.grid[y];
          for (let x = x0; x <= x1; x++) {
            const t = row[x];
            if (t && t.storage && this.transferStorageContentsToNearest) {
              this.transferStorageContentsToNearest(x, y, 0);
            }
          }
        }
        this.refreshDerelictEstateCount();
        flagged++;
        if (emitLog) {
          emitLog(`${this.getEstateDisplayName(est.id, roster)} has stood vacant for 15 days and is now marked for [Salvager] reclamation.`, 'build', { pos: [cx, cy], vignetteId: null });
        }
      }
    }
    return flagged;
  },

  condemnEstateForDemolition(estateId, npcs = null, log = null, mode = 'charter') {
    const est = this.getEstateById ? this.getEstateById(estateId) : null;
    if (!est || !this.isResidentialEstate(est)) return false;
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : (this.addLog ? this.addLog.bind(this) : null);

    let leadOwnerId = (Array.isArray(est.owners) && est.owners[0]) || 0;
    let leadOwnerName = (leadOwnerId > 0 && roster[leadOwnerId - 1]) ? roster[leadOwnerId - 1].name : 'Landowner';
    if (leadOwnerId === 0) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (o && o.alive && o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === est.id) {
          leadOwnerId = o.id;
          leadOwnerName = o.name;
          break;
        }
      }
    }

    est.condemnedForDemolition = true;
    est.isVacant = false;
    est.vacantSinceDay = 0;
    est.derelictForSalvage = false;
    est.owners = [];
    const hist = this.estateHistory && this.estateHistory[est.id];
    if (hist) {
      hist.condemnedForDemolition = true;
      hist.isVacant = false;
      hist.vacantSinceDay = 0;
      hist.derelictForSalvage = false;
      hist.owners = [];
    }
    this.refreshDerelictEstateCount();

    // Evict all residents so they seek a new plot (match roomId OR house coords in case room IDs shifted)
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive) continue;
      const inEstByRoom = o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === est.id;
      const inEstByHouse = o.houseX >= est.minX && o.houseX <= est.maxX && o.houseY >= est.minY && o.houseY <= est.maxY;
      if (inEstByRoom || inEstByHouse) {
        o.homeRoomId = 0;
        o.houseX = -1;
        o.houseY = -1;
        o.bedX = -1;
        o.bedY = -1;
        o.savedHomeShells = null;
        o._savedEstateSig = '';
        o.homeProject = null;
      }
    }

    if (!Array.isArray(this.abandonedSites)) this.abandonedSites = [];
    let exists = false;
    for (let i = 0; i < this.abandonedSites.length; i++) {
      const s = this.abandonedSites[i];
      if (s && s.isDemolition && s.estateId === est.id) {
        s.reason = mode;
        s.salvageable = true;
        exists = true;
        break;
      }
    }
    if (!exists) {
      const site = {
        id: this._nextAbandonedSiteId++,
        x0: est.minX,
        y0: est.minY,
        w: (est.maxX - est.minX) + 1,
        h: (est.maxY - est.minY) + 1,
        doorX: est.exitDoorX,
        doorY: est.exitDoorY,
        isAnnex: false,
        isDemolition: true,
        estateId: est.id,
        ownerId: leadOwnerId,
        ownerName: leadOwnerName,
        lastProgressTick: this.tickCount,
        flaggedTick: this.tickCount,
        salvageable: true,
        reason: mode
      };
      this.abandonedSites.push(site);
    }

    this._estateResCacheTick = -999;
    if (emitLog) {
      const cx = (est.minX + est.maxX) >> 1;
      const cy = (est.minY + est.maxY) >> 1;
      if (mode === 'razing') {
        emitLog(`VILLAGE RAZING! Aggrieved citizens snapped and marched to tear down ${this.getEstateDisplayName(est.id, roster)}!`, 'drama', { pos: [cx, cy], vignetteId: null });
      } else {
        emitLog(`DEMOLITION CHARTER PASSED! Illmanor Council condemned ${this.getEstateDisplayName(est.id, roster)} for demolition to restore the commons.`, 'drama', { pos: [cx, cy], vignetteId: null });
      }
    }
    return true;
  },

  evaluateEncroachmentGrievances(npcs = null, log = null) {
    if (!this.estates || this.estates.length === 0) return 0;
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : (this.addLog ? this.addLog.bind(this) : null);

    let livingPop = 0;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (o && o.alive && !o.isOffMap && !o.isExiled) livingPop++;
    }
    const foodInfo = this.getTotalVillageEdibleFood ? this.getTotalVillageEdibleFood() : { total: 0 };
    const foodPerCap = (foodInfo.total || 0) / Math.max(1, livingPop);
    const isScarcity = this.season === 'Winter' || foodPerCap < 6.0;
    let triggered = 0;

    for (let ei = 0; ei < this.estates.length; ei++) {
      const est = this.estates[ei];
      if (!est || !this.isResidentialEstate(est) || !est.encroachedResource || est.condemnedForDemolition) continue;
      let leadOwnerId = (Array.isArray(est.owners) && est.owners[0]) || 0;
      let leadOwnerName = (leadOwnerId > 0 && roster[leadOwnerId - 1]) ? roster[leadOwnerId - 1].name : 'the landowner';
      if (leadOwnerId === 0) {
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (o && o.alive && o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === est.id) {
            leadOwnerId = o.id;
            leadOwnerName = o.name;
            break;
          }
        }
      }

      const impacted = [];
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned) continue;
        if (o.getStage && o.getStage() === 'Child') continue;
        if (o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === est.id) continue;
        const isImp = o.calling === 'Hunter' || o.calling === 'Grove Tender' ||
          o.geniusRole === 'Alchemist' || o.geniusRole === 'Cultivator' ||
          (o.hasTrait && o.hasTrait('green_thumb')) ||
          (isScarcity && o.hunger < 55);
        if (!isImp) continue;
        impacted.push(o);
      }
      if (impacted.length === 0) continue;

      const delta = Math.min(4.5, impacted.length * (isScarcity ? 1.5 : 0.8));
      est.encroachmentGrievance = Math.min(20, (est.encroachmentGrievance || 0) + delta);
      if (this.estateHistory && this.estateHistory[est.id]) {
        this.estateHistory[est.id].encroachmentGrievance = est.encroachmentGrievance;
      }

      for (let i = 0; i < impacted.length; i++) {
        const imp = impacted[i];
        if (leadOwnerId > 0 && imp.adjustTrust) imp.adjustTrust(leadOwnerId, -0.06);
        if (i === 0 && imp.say && Math.random() < 0.35) {
          imp.say(`Fuming over ${leadOwnerName}'s land grab!`, 'social', false, `Fuming over ${leadOwnerName}'s land grab`);
        }
      }

      if ((est.demolitionBlockedCount || 0) >= 1 && est.encroachmentGrievance >= 10 && isScarcity) {
        if (this.condemnEstateForDemolition(est.id, roster, emitLog, 'razing')) {
          for (let i = 0; i < impacted.length; i++) {
            impacted[i].action = `Razing ${leadOwnerName}'s encroaching manor!`;
          }
          triggered++;
        }
      } else if (est.encroachmentGrievance >= 6 && !this.activeVoteSession && this.evaluateDemolitionCharterProposal) {
        if (this.evaluateDemolitionCharterProposal(est.id, roster, emitLog)) {
          triggered++;
        }
      }
    }
    return triggered;
  },

  getVillageCenter() {
    if (this.mootHall && this.mootEstateId > 0) {
      return {
        x: (this.mootHall.x0 || 0) + ((this.mootHall.w || 11) >> 1),
        y: (this.mootHall.y0 || 0) + ((this.mootHall.h || 7) >> 1)
      };
    }
    return {
      x: (this.spawnAnchorX !== undefined && this.spawnAnchorX >= 0) ? this.spawnAnchorX : (this.w >> 1),
      y: (this.spawnAnchorY !== undefined && this.spawnAnchorY >= 0) ? this.spawnAnchorY : (this.h >> 1)
    };
  },

  getHousingRingInfo(x, y) {
    const c = this.getVillageCenter();
    const r = Math.hypot(x - c.x, y - c.y);
    if (r <= 15) {
      return { ring: 'inner', label: 'Town Cottage', maxW: 5, maxH: 5, wingMaxW: 5, wingMaxH: 5, maxRooms: 2, yardPad: 1, r };
    }
    if (r <= 28) {
      return { ring: 'mid', label: 'Village Homestead', maxW: 6, maxH: 6, wingMaxW: 6, wingMaxH: 5, maxRooms: 3, yardPad: 2, r };
    }
    return { ring: 'outer', label: 'Country Manor', maxW: 8, maxH: 6, wingMaxW: 7, wingMaxH: 5, maxRooms: 4, yardPad: 2, r };
  },

  getEstateRingInfo(est) {
    if (!est) return this.getHousingRingInfo(this.w >> 1, this.h >> 1);
    return this.getHousingRingInfo((est.minX + est.maxX) * 0.5, (est.minY + est.maxY) * 0.5);
  },

  scorePlotResourceCluster(x0, y0, w, h) {
    const T = Sim.CONFIG.TILES;
    const minY = Math.max(0, y0 - 1);
    const maxY = Math.min(this.h - 1, y0 + h);
    const minX = Math.max(0, x0 - 1);
    const maxX = Math.min(this.w - 1, x0 + w);
    const shoals = this.fishShoals || [];
    let score = 0;
    let berries = 0;
    let herbs = 0;
    let fishBank = 0;

    for (let y = minY; y <= maxY; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = minX; x <= maxX; x++) {
        const t = row[x];
        if (!t) continue;
        const tp = t.type;
        const inside = (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h);
        if (tp === T.BERRY_BUSH) {
          berries++;
          score += inside ? 2 : 1;
        } else if (tp === T.HERB_PATCH) {
          herbs++;
          score += inside ? 3 : 1.5;
        } else if (fishBank < 3 && (tp === T.FISHING_DOCK || tp === T.FISH_TRAP)) {
          fishBank++;
          score += 2;
        } else if (fishBank < 3 && tp === T.WATER && shoals.length > 0) {
          for (let si = 0; si < shoals.length; si++) {
            const sh = shoals[si];
            if (sh && sh.stock > 0 && Math.abs(sh.x - x) <= 2 && Math.abs(sh.y - y) <= 2) {
              fishBank++;
              score += 2;
              break;
            }
          }
        }
      }
    }
    const kind = herbs > 0 ? 'herb patch' : (fishBank > 0 && berries === 0 ? 'fishing bank' : 'grove');
    return { score, berries, herbs, fishBank, kind };
  },

  canEstateUseStoneWalls(est, actor = null, npcs = null) {
    if (!est || est.isBoardingHall) return false;
    if (est.isGaol || est.isMootHall || est.isTavern) return true;
    if ((est.roomCount || 1) >= 2) return true;
    const isMC = (n) => Boolean(
      n && (n.calling === 'Mason' || (n.hasTrait && n.hasTrait('master_mason')) || (this.getCouncilTitle && this.getCouncilTitle(n.id)))
    );
    if (isMC(actor)) return true;
    const roster = npcs || this._npcsRef || [];
    if (Array.isArray(est.owners) && est.owners.length > 0) {
      for (let i = 0; i < est.owners.length; i++) {
        const oid = est.owners[i];
        const oNpc = roster[oid - 1];
        if (oNpc && oNpc.alive && !oNpc.isOffMap && !oNpc.isExiled && isMC(oNpc)) return true;
      }
    }
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.homeRoomId <= 0) continue;
      if (this.getEstateIdForRoom && this.getEstateIdForRoom(o.homeRoomId) === est.id && isMC(o)) {
        return true;
      }
    }
    return false;
  },

  isBoardingHallRoom(roomId) {
    if (!roomId || roomId <= 0 || !this.getRoomById) return false;
    const rm = this.getRoomById(roomId);
    return Boolean(rm && rm.isBoardingHallRoom);
  },

  findEstateFloorTile(est) {
    if (!est || !est.roomIds || est.roomIds.length === 0 || !this.getRoomById) return null;
    const coreRoom = this.getRoomById(est.hearthRoomId || est.roomIds[0]) || this.getRoomById(est.roomIds[0]);
    if (!coreRoom) return null;
    const T = Sim.CONFIG.TILES;
    for (let y = coreRoom.minY; y <= coreRoom.maxY; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = coreRoom.minX; x <= coreRoom.maxX; x++) {
        const t = row[x];
        if (!t || !t.isIndoors || t.roomId !== coreRoom.id || t.onFire) continue;
        const tp = t.type;
        if (!tp || !tp.walkable) continue;
        if (Sim.isAnyDoorTile(tp) || tp === T.HEARTH || tp.isStorage) continue;
        return { room: coreRoom, fx: x, fy: y };
      }
    }
    return null;
  },

  markEstateVacant(estateId, npcs = null, log = null, reason = '') {
    if (!estateId || estateId <= 0 || estateId === this.gaolEstateId) return false;
    const est = this.getEstateById ? this.getEstateById(estateId) : null;
    if (est && !this.isResidentialEstate(est)) return false;
    const roster = npcs || this._npcsRef || [];
    const hist = this.estateHistory && this.estateHistory[estateId];
    const wasAlreadyVacant = Boolean((est && est.isVacant) || (hist && hist.isVacant));

    if (est) {
      est.owners = [];
      est.ownerId = 0;
      est.isVacant = true;
      const startDay = (est.vacantSinceDay > 0) ? est.vacantSinceDay : ((hist && hist.vacantSinceDay > 0) ? hist.vacantSinceDay : (this.day || 1));
      est.vacantSinceDay = startDay;
      if (est.derelictForSalvage === undefined) est.derelictForSalvage = Boolean(hist && hist.derelictForSalvage);
      if (est.roomIds && this.getRoomById) {
        for (let ri = 0; ri < est.roomIds.length; ri++) {
          const rm = this.getRoomById(est.roomIds[ri]);
          if (!rm) continue;
          for (let y = rm.minY; y <= rm.maxY; y++) {
            const row = this.grid[y];
            for (let x = rm.minX; x <= rm.maxX; x++) {
              const t = row[x];
              if (!t || !t.isIndoors || t.roomId !== rm.id) continue;
              if (t.bedOwnerId > 0) {
                const bedOwner = roster[t.bedOwnerId - 1];
                if (!bedOwner || !bedOwner.alive || bedOwner.isOffMap ||
                    bedOwner.homeRoomId <= 0 ||
                    this.getEstateIdForRoom(bedOwner.homeRoomId) !== estateId) {
                  t.bedOwnerId = 0;
                }
              }
              if (t.storage && t.storage.ownerId > 0) {
                const stOwner = roster[t.storage.ownerId - 1];
                if (!stOwner || !stOwner.alive || stOwner.isOffMap ||
                    stOwner.homeRoomId <= 0 ||
                    this.getEstateIdForRoom(stOwner.homeRoomId) !== estateId) {
                  t.storage.ownerId = 0;
                }
              }
            }
          }
        }
      }
    }
    if (hist) {
      hist.owners = [];
      hist.ownerId = 0;
      hist.isVacant = true;
      hist.vacatedDay = this.day;
      if (!(hist.vacantSinceDay > 0)) hist.vacantSinceDay = (est && est.vacantSinceDay > 0) ? est.vacantSinceDay : (this.day || 1);
      if (hist.derelictForSalvage === undefined) hist.derelictForSalvage = false;
    }
    if (this.clearEstateAmbientClutter) this.clearEstateAmbientClutter(estateId);
    this.lightDirty = true;
    this._estateResCacheTick = -999;

    if (!wasAlreadyVacant && (reason === 'death' || reason === 'vacated')) {
      const emitLog = (typeof log === 'function') ? log : (this.addLog ? this.addLog.bind(this) : null);
      if (emitLog) {
        const cx = est ? ((est.minX + est.maxX) >> 1) : (hist ? ((hist.minX + hist.maxX) >> 1) : (this.w >> 1));
        const cy = est ? ((est.minY + est.maxY) >> 1) : (hist ? ((hist.minY + hist.maxY) >> 1) : (this.h >> 1));
        emitLog(`${this.getEstateDisplayName(estateId, npcs || this._npcsRef || null)} fell vacant.`, 'life', { pos: [cx, cy], vignetteId: null });
      }
    }
    return true;
  },

  releaseVacatedEstateIfEmpty(oldEstateId, npcs = null, log = null) {
    if (!oldEstateId || oldEstateId <= 0 || oldEstateId === this.gaolEstateId) return false;
    const roster = npcs || this._npcsRef || [];
    this._estateResCacheTick = -999;

    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o) continue;
      if (o.savedHomeShells && o.savedHomeShells.length > 0 && o.savedHomeShells[0].estateId === oldEstateId &&
          o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) !== oldEstateId) {
        o.savedHomeShells = null;
        o._savedEstateSig = '';
      }
      if (!o.alive || o.isOffMap || o.isExiled || o.isCondemned || o.isImprisoned) continue;
      if (o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === oldEstateId) {
        return false;
      }
    }

    return this.markEstateVacant(oldEstateId, roster, log, 'vacated');
  },

  findBestVacantEstate(npc, npcs = null) {
    if (!this.estates || this.estates.length === 0) return null;
    const roster = npcs || this._npcsRef || [];
    let best = null;
    let bestScore = -999999;
    const nx = npc ? npc.x : (this.spawnAnchorX || (this.w >> 1));
    const ny = npc ? npc.y : (this.spawnAnchorY || (this.h >> 1));

    for (let e = 0; e < this.estates.length; e++) {
      const est = this.estates[e];
      if (!this.isResidentialEstate(est) || !est.isVacant) continue;
      if ((est.pendingHeirId || 0) > 0) {
        const pHeir = roster[est.pendingHeirId - 1];
        if (pHeir && pHeir.alive && !pHeir.isOffMap && !pHeir.isExiled) continue;
      }
      if (!est.roomIds || est.roomIds.length === 0) continue;
      let hasResident = false;
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o.isOffMap || o.isExiled || o.isCondemned || o.isImprisoned) continue;
        if (o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === est.id) {
          hasResident = true;
          break;
        }
      }
      if (hasResident) continue;
      const spot = this.findEstateFloorTile(est);
      if (!spot) continue;
      const dist = Math.abs(spot.room.cx - nx) + Math.abs(spot.room.cy - ny);
      const score = (est.tier || 1) * 40 + (est.comfort || 0) + (est.hasHearth ? 12 : 0) - dist * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = { est, room: spot.room, fx: spot.fx, fy: spot.fy };
      }
    }
    return best;
  },

  assignNpcToEstate(npc, est, coreRoom, fx, fy, npcs = null) {
    if (!npc || !est || !coreRoom) return false;
    if (npc.inLodging && npc.exitBoardingLodging) {
      npc.exitBoardingLodging(this, true);
    }
    npc.inLodging = false;
    npc.lodgingEstateId = 0;
    npc.lodgingFloor = '';
    npc.isCommonfolk = false;
    npc.homeRoomId = coreRoom.id;
    npc.houseX = fx;
    npc.houseY = fy;
    npc.homeX = coreRoom.cx;
    npc.homeY = coreRoom.cy;
    npc.homeProject = null;
    npc.squatEstateId = 0;
    npc.bedX = -1;
    npc.bedY = -1;
    npc.savedHomeShells = null;
    npc._savedEstateSig = '';
    if (npc.syncHomeRoom) npc.syncHomeRoom(this);
    if (npc.geniusRole === 'Alchemist' && this.clearStaleAlchemistStationRefs) {
      this.clearStaleAlchemistStationRefs(npc.id, est.id);
      if (npc.setCd && Sim.CD && Sim.CD.PROP_RELOCATE !== undefined) {
        npc.setCd(Sim.CD.PROP_RELOCATE, 0);
      }
    }

    const T = Sim.CONFIG.TILES;
    if (est.roomIds && this.getRoomById) {
      for (let ri = 0; ri < est.roomIds.length; ri++) {
        const rm = this.getRoomById(est.roomIds[ri]);
        if (!rm) continue;
        for (let y = rm.minY; y <= rm.maxY; y++) {
          const row = this.grid[y];
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = row[x];
            if (!t || !t.isIndoors || t.roomId !== rm.id) continue;
            if (t.type === T.BED && !t.bedOwnerId) {
              t.bedOwnerId = npc.id;
              if (npc.bedX < 0) { npc.bedX = x; npc.bedY = y; }
            }
            if (t.storage && !t.storage.ownerId) {
              t.storage.ownerId = npc.id;
            }
          }
        }
      }
    }

    this.clearEstateVacancyState(est.id);
    if (!Array.isArray(est.owners)) est.owners = [];
    if (est.owners.indexOf(npc.id) === -1) est.owners.push(npc.id);
    est.ownerId = npc.id;
    if (est.pendingHeirId === npc.id) est.pendingHeirId = 0;
    const hist = this.estateHistory && this.estateHistory[est.id];
    if (hist) {
      hist.isVacant = false;
      hist.vacantSinceDay = 0;
      hist.derelictForSalvage = false;
      hist.owners = est.owners.slice();
      hist.ownerId = est.ownerId;
      hist.pendingHeirId = est.pendingHeirId || 0;
    }
    this._estateResCacheTick = -999;
    this.lightDirty = true;
    return true;
  },

  getEstateTierName(est) {
    if (!est) return 'Estate';
    if (est.isStoneManor) return 'Stone Manor';
    if ((est.roomCount || 1) >= 2) return 'Multi-Room Estate';
    if ((est.tier || 1) >= 2) return 'Framed Homestead';
    return 'Cottage';
  },

  findEstateSquatter(estateId, npcs = null, excludeId = 0) {
    if (!estateId || estateId <= 0) return null;
    const roster = npcs || this._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const sq = roster[i];
      if (!sq || !sq.alive || sq.id === excludeId || sq.isOffMap || sq.isImprisoned || sq.isCondemned) continue;
      const sqEstId = (sq.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(sq.homeRoomId) : 0;
      if (sqEstId === estateId) continue;
      if (sq.squatEstateId === estateId) return sq;
      if (!sq.isCommonfolk && sq.homeRoomId <= 0 && (sq.isExiled || sq.calling === 'Drifter') && this.inBounds(sq.x, sq.y)) {
        const t = this.grid[sq.y][sq.x];
        if (t && t.isIndoors && t.roomId > 0 && this.getEstateIdForRoom && this.getEstateIdForRoom(t.roomId) === estateId) {
          return sq;
        }
      }
    }
    return null;
  },

  relocateEvictedSquatter(est, squatter, npcs = null) {
    if (!squatter) return false;
    squatter.squatEstateId = 0;
    squatter.combatTargetId = 0;
    if (est && this.inBounds(squatter.x, squatter.y)) {
      const inEst = (squatter.x >= est.minX - 1 && squatter.x <= est.maxX + 1 &&
                     squatter.y >= est.minY - 1 && squatter.y <= est.maxY + 1);
      if (inEst && this.ejectNpcToClearExterior) {
        this.ejectNpcToClearExterior(squatter, false);
      }
    }
    if (!squatter.isExiled) {
      const roster = npcs || this._npcsRef || [];
      if (this.getAssignedBoardingHall && squatter.homeRoomId <= 0) {
        const hall = this.getAssignedBoardingHall(squatter, roster);
        if (hall) {
          squatter.lodgingEstateId = hall.estateId;
          squatter.homeX = hall.stairsX;
          squatter.homeY = hall.stairsY;
          return true;
        }
      }
      if (this.findBestVacantEstate) {
        const vac = this.findBestVacantEstate(squatter, roster);
        if (vac && vac.est && (!est || vac.est.id !== est.id)) {
          squatter.homeX = vac.fx;
          squatter.homeY = vac.fy;
          return true;
        }
      }
    }
    return true;
  },

  claimPendingInheritedEstate(npc, npcs = null, log = null) {
    if (!npc || !npc.alive || npc.isOffMap || npc.isExiled || npc.isImprisoned || !this.estates) return null;
    const roster = npcs || this._npcsRef || [];
    const emitLog = (typeof log === 'function') ? log : (this.addLog ? this.addLog.bind(this) : null);
    for (let e = 0; e < this.estates.length; e++) {
      const est = this.estates[e];
      if (!this.isResidentialEstate(est) || est.pendingHeirId !== npc.id) continue;
      const spot = this.findEstateFloorTile(est);
      if (!spot) continue;
      const prevEid = (npc.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(npc.homeRoomId) : 0;
      this.assignNpcToEstate(npc, est, spot.room, spot.fx, spot.fy, roster);
      this.clearEstateVacancyState(est.id);
      est.pendingHeirId = 0;
      est.ownerId = npc.id;
      const hist = this.estateHistory && this.estateHistory[est.id];
      if (hist) {
        hist.pendingHeirId = 0;
        hist.ownerId = npc.id;
        hist.isVacant = false;
        hist.vacantSinceDay = 0;
        hist.derelictForSalvage = false;
      }
      if (prevEid > 0 && prevEid !== est.id && this.releaseVacatedEstateIfEmpty) {
        this.releaseVacatedEstateIfEmpty(prevEid, roster, emitLog);
      }
      const tierDesc = this.getEstateTierName(est);
      if (emitLog) {
        const cx = (est.minX + est.maxX) >> 1;
        const cy = (est.minY + est.maxY) >> 1;
        emitLog(`${npc.name} came of age and claimed their inherited ${tierDesc} (${this.getEstateDisplayName(est.id, roster)}).`, 'life', {
          pos: [cx, cy],
          npcId: npc.id,
          vignetteId: null
        });
      }
      const sq = this.findEstateSquatter(est.id, roster, npc.id);
      if (sq && npc.confrontEstateSquatter) {
        npc.confrontEstateSquatter(this, est, sq, roster, emitLog);
      }
      return est;
    }
    return null;
  },

  evaluateBoardingLoftGraduation(npcs = null, log = null) {
    const roster = npcs || this._npcsRef || [];
    if (!roster.length) return 0;
    const emitLog = (typeof log === 'function') ? log : (this.addLog ? this.addLog.bind(this) : null);
    const tpd = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const loftCdSlot = (Sim.CD && Sim.CD.LOFT_GRAD !== undefined) ? Sim.CD.LOFT_GRAD : -1;
    const maxPlotStakesPerDay = 2;
    let plotStakes = 0;
    let graduated = 0;

    let campWood = -1;
    const getCampWood = () => {
      if (campWood >= 0) return campWood;
      campWood = 0;
      const stores = this._storageTiles || [];
      for (let si = 0; si < stores.length; si++) {
        const sp = stores[si];
        if (!this.inBounds(sp.x, sp.y)) continue;
        const st = this.grid[sp.y][sp.x].storage;
        if (st && st.wood > 0) campWood += st.wood;
      }
      return campWood;
    };
    const campAnchor = {
      x: (this.spawnAnchorX !== undefined && this.spawnAnchorX >= 0) ? this.spawnAnchorX : (this.w >> 1),
      y: (this.spawnAnchorY !== undefined && this.spawnAnchorY >= 0) ? this.spawnAnchorY : (this.h >> 1)
    };

    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.isCondemned) continue;
      if (n.getStage && n.getStage() === 'Child') continue;

      const inLoft = Boolean(
        n.inLodging ||
        n.lodgingEstateId > 0 ||
        (n.homeRoomId > 0 && this.isBoardingHallRoom(n.homeRoomId))
      );
      if (!inLoft) continue;
      if (loftCdSlot >= 0 && n.onCd && n.onCd(loftCdSlot, this.tickCount)) continue;

      const calling = n.calling || '';
      const hasCalling = Boolean(calling && calling !== 'Villager' && calling !== 'Youth' && calling !== 'Drifter');
      const inv = n.inventory || {};
      const hasResourceThreshold = Boolean(
        (inv.wood || 0) >= 6 ||
        ((this.civicMarks || 0) >= 50 && (n.ageDays || 0) >= 24 && ((inv.wood || 0) + (inv.stone || 0) + (inv.rations || 0)) >= 4)
      );
      if (!hasCalling && !hasResourceThreshold) continue;

      // Priority 1: Claim an unclaimed Civic Vacancy first
      const vac = this.findBestVacantEstate(n, roster);
      if (vac) {
        this.assignNpcToEstate(n, vac.est, vac.room, vac.fx, vac.fy, roster);
        if (n.partnerId > 0 && roster[n.partnerId - 1]) {
          const sp = roster[n.partnerId - 1];
          if (sp.alive && !sp.isOffMap && !sp.isExiled && !sp.isImprisoned &&
              (sp.homeRoomId <= 0 || sp.lodgingEstateId > 0 || this.isBoardingHallRoom(sp.homeRoomId))) {
            this.assignNpcToEstate(sp, vac.est, vac.room, vac.fx, vac.fy, roster);
          }
        }
        for (let ki = 0; ki < roster.length; ki++) {
          const k = roster[ki];
          if (!k || !k.alive || k.isOffMap || (k.getStage && k.getStage() !== 'Child')) continue;
          if (k.parentIds && (k.parentIds[0] === n.id || k.parentIds[1] === n.id)) {
            if (k.homeRoomId <= 0 || k.lodgingEstateId > 0 || this.isBoardingHallRoom(k.homeRoomId)) {
              k.inLodging = false;
              k.lodgingEstateId = 0;
              k.lodgingFloor = '';
              k.homeRoomId = vac.room.id;
              k.houseX = vac.fx;
              k.houseY = vac.fy;
              k.homeX = vac.room.cx;
              k.homeY = vac.room.cy;
              k.bedX = -1;
              k.bedY = -1;
            }
          }
        }
        if (loftCdSlot >= 0 && n.setCd) n.setCd(loftCdSlot, this.tickCount + tpd);
        n._graduatedFromLoft = true;
        graduated++;
        if (emitLog) {
          emitLog(`${n.name} graduated from the Boarding Loft into vacant ${this.getEstateDisplayName(vac.est.id, roster)}.`, 'life', {
            pos: [vac.room.cx, vac.room.cy],
            npcId: n.id,
            vignetteId: null
          });
        }
        continue;
      }

      // Priority 2: Stake a new Tier 1 Timber Hut plot when no vacancy exists
      if (plotStakes >= maxPlotStakesPerDay) continue;
      const hasTimber = (inv.wood || 0) >= 4 || getCampWood() >= 10;
      if (!hasTimber || !n.planHomeProject) continue;

      const prevCommon = n.isCommonfolk;
      const prevHome = n.homeRoomId;
      const prevHouseX = n.houseX;
      const prevHouseY = n.houseY;
      const prevLodgId = n.lodgingEstateId;
      const prevInLodg = n.inLodging;
      const prevFloor = n.lodgingFloor;

      n.isCommonfolk = false;
      n.inLodging = false;
      n.homeRoomId = 0;
      n.planHomeProject(this, roster, campAnchor, emitLog);
      if (n.homeProject) {
        if (prevInLodg && n.exitBoardingLodging) {
          n.lodgingEstateId = prevLodgId;
          n.exitBoardingLodging(this, true);
        }
        n.inLodging = false;
        n.lodgingEstateId = 0;
        n.lodgingFloor = '';
        n.homeRoomId = 0;
        n.houseX = -1;
        n.houseY = -1;
        n.isCommonfolk = false;
        if (loftCdSlot >= 0 && n.setCd) n.setCd(loftCdSlot, this.tickCount + tpd);
        n._graduatedFromLoft = true;
        plotStakes++;
        graduated++;
        this._estateResCacheTick = -999;
        if (emitLog) {
          emitLog(`${n.name} graduated from the Boarding Loft to stake a new Timber Hut at (${n.homeProject.x0},${n.homeProject.y0}).`, 'life', {
            pos: [n.homeProject.x0, n.homeProject.y0],
            npcId: n.id,
            vignetteId: null
          });
        }
      } else {
        n.isCommonfolk = prevCommon;
        n.homeRoomId = prevHome;
        n.houseX = prevHouseX;
        n.houseY = prevHouseY;
        n.lodgingEstateId = prevLodgId;
        n.inLodging = prevInLodg;
        n.lodgingFloor = prevFloor;
        if (loftCdSlot >= 0 && n.setCd) n.setCd(loftCdSlot, this.tickCount + (tpd >> 1));
      }
    }
    return graduated;
  },

  transferStorageContentsToNearest(fromX, fromY, preferEstateId = 0) {
    if (!this.inBounds(fromX, fromY)) return 0;
    const fromTile = this.grid[fromY][fromX];
    if (!fromTile || !fromTile.storage) return 0;
    const src = fromTile.storage;
    const keys = [
      'berries', 'rations', 'grain', 'smokedMeat', 'smokedFish',
      'rawMeat', 'rawFish', 'wood', 'stone', 'ore', 'ingot',
      'hardwood', 'ashlar', 'rawHide', 'curedLeather', 'herbs'
    ];
    let hasAny = false;
    for (let k = 0; k < keys.length; k++) {
      if ((src[keys[k]] || 0) > 0) { hasAny = true; break; }
    }
    if (!hasAny) return 0;

    let movedTotal = 0;
    const moveInto = (dstTile) => {
      if (!dstTile || !dstTile.storage || !dstTile.type || !dstTile.type.cap) return;
      const dst = dstTile.storage;
      let free = dstTile.type.cap - this.getStorageUsed(dst);
      if (free <= 0) return;
      for (let k = 0; k < keys.length && free > 0; k++) {
        const key = keys[k];
        const qty = src[key] || 0;
        if (qty <= 0) continue;
        const take = Math.min(qty, free);
        dst[key] = (dst[key] || 0) + take;
        src[key] = qty - take;
        free -= take;
        movedTotal += take;
      }
    };

    // 1. Prefer intact enclosed storage inside `preferEstateId`
    if (preferEstateId > 0 && this.getEstateById) {
      const pEst = this.getEstateById(preferEstateId);
      if (pEst && pEst.roomIds) {
        for (let ri = 0; ri < pEst.roomIds.length; ri++) {
          const rm = this.getRoomById(pEst.roomIds[ri]);
          if (!rm) continue;
          for (let y = rm.minY; y <= rm.maxY; y++) {
            for (let x = rm.minX; x <= rm.maxX; x++) {
              if (x === fromX && y === fromY) continue;
              const dt = this.grid[y][x];
              if (dt && dt.isIndoors && dt.storage && !dt.onFire) moveInto(dt);
            }
          }
        }
      }
    }

    // 2. Fall back to nearest intact enclosed or communal (non-estate-larder) storage
    const candidates = [];
    const list = this._storageTiles || [];
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      if (!entry) continue;
      const cx = entry.x;
      const cy = entry.y;
      if (!this.inBounds(cx, cy) || (cx === fromX && cy === fromY)) continue;
      const idx = cy * this.w + cx;
      const dt = this.grid[cy][cx];
      if (!dt || !dt.storage || dt.onFire) continue;
      const dstEstId = (this.structureEstateGrid && this.structureEstateGrid[idx]) || 0;
      if (dstEstId > 0 && this.estateHistory && this.estateHistory[dstEstId] && this.estateHistory[dstEstId].derelictForSalvage) {
        continue;
      }
      const isEnclosed = dt.isIndoors && this.roomGrid && this.roomGrid[idx] > 0;
      const isCommunal = !dt.storage.isEstateLarder && (!this.ruinEstateGrid || this.ruinEstateGrid[idx] === 0);
      if (!isEnclosed && !isCommunal) continue;
      if (this.getStorageUsed(dt.storage) >= (dt.type.cap || 0)) continue;
      candidates.push({ dt, d: Math.abs(cx - fromX) + Math.abs(cy - fromY) });
    }
    candidates.sort((a, b) => a.d - b.d);
    for (let i = 0; i < candidates.length; i++) {
      moveInto(candidates[i].dt);
    }
    return movedTotal;
  },

  _shellSurvivingWallCount(sh) {
    if (!sh) return 0;
    let cnt = 0;
    for (let y = Math.max(0, sh.y0); y < Math.min(this.h, sh.y0 + sh.h); y++) {
      for (let x = Math.max(0, sh.x0); x < Math.min(this.w, sh.x0 + sh.w); x++) {
        if (x !== sh.x0 && x !== sh.x0 + sh.w - 1 && y !== sh.y0 && y !== sh.y0 + sh.h - 1) continue;
        if (this.isWallTile(this.grid[y][x].type)) cnt++;
      }
    }
    return cnt;
  },

  pruneOrphanedDoorsAndLamps(npcs = null) {
    if (this._generatingMap || this._recalculatingRooms || this._pruningOrphans) return 0;
    this._pruningOrphans = true;
    let cleaned = 0;
    let changedLight = false;
    try {
      const T = Sim.CONFIG.TILES;
      const g = this.grid;
      const W = this.w;
      const H = this.h;
      const rGrid = this.roomGrid;
      const sGrid = this.structureEstateGrid;
      const pg = this.porchLanternGrid;
      const ruinGrid = this.ruinEstateGrid;
      const roster = npcs || this._npcsRef || [];

      const isProtectedByActiveProject = (x, y, allowDoorOnly) => {
        const civicProjs = [this.mootHallProject, this.tavernProject, this.boardingHallProject, this.gaolProject];
        for (let i = 0; i < civicProjs.length; i++) {
          const cp = civicProjs[i];
          if (!cp) continue;
          if (allowDoorOnly) {
            const dx2 = cp.doorX2 !== undefined ? cp.doorX2 : cp.doorX;
            if ((x === cp.doorX || x === dx2) && y === cp.doorY) return true;
          } else if (x >= cp.x0 && x < cp.x0 + cp.w && y >= cp.y0 && y < cp.y0 + cp.h) {
            return true;
          }
        }
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || !o.alive || o.isExiled) continue;
          const hp = o.homeProject;
          if (hp && x >= hp.x0 && x < hp.x0 + hp.w && y >= hp.y0 && y < hp.y0 + hp.h) {
            if (!allowDoorOnly || hp.isRepair || hp.isAnnex) return true;
          }
          if (o.savedHomeShells) {
            for (let si = 0; si < o.savedHomeShells.length; si++) {
              const sh = o.savedHomeShells[si];
              if (x >= sh.x0 && x < sh.x0 + sh.w && y >= sh.y0 && y < sh.y0 + sh.h &&
                  this._shellSurvivingWallCount(sh) >= 4) {
                return true;
              }
            }
          }
        }
        return false;
      };

      const isProtectedByRecoverableEstate = (eid) => {
        if (!eid || eid <= 0) return false;
        if (this._estateById[eid]) return true;
        const hist = this.estateHistory ? this.estateHistory[eid] : null;
        if (!hist || !hist.shells) return false;
        for (let si = 0; si < hist.shells.length; si++) {
          if (this._shellSurvivingWallCount(hist.shells[si]) >= 4) return true;
        }
        return false;
      };

      for (let y = 1; y < H - 1; y++) {
        const rOff = y * W;
        const row = g[y];
        for (let x = 1; x < W - 1; x++) {
          const idx = rOff + x;
          const tile = row[x];
          const tp = tile.type;

          // 1. Orphaned porch lantern brackets
          if (pg && pg[idx] > 0) {
            if (!this.isWallTile(tp) || (sGrid[idx] === 0 && this.wallBordersIndoorRoom(x, y) === 0)) {
              pg[idx] = 0;
              changedLight = true;
              this.terrainDirty = true;
              cleaned++;
            }
          }

          // 2. Unsupported freestanding doors
          if ((tp === T.WOOD_DOOR || tp === T.IRON_DOOR) && tile.doorRoomId === 0 && tile.doorRoomIdB === 0) {
            const framedH = (this.isWallTile(row[x - 1].type) || this.isAnyDoorTile(row[x - 1].type)) &&
                            (this.isWallTile(row[x + 1].type) || this.isAnyDoorTile(row[x + 1].type));
            const framedV = (this.isWallTile(g[y - 1][x].type) || this.isAnyDoorTile(g[y - 1][x].type)) &&
                            (this.isWallTile(g[y + 1][x].type) || this.isAnyDoorTile(g[y + 1][x].type));
            if (!framedH && !framedV && !isProtectedByActiveProject(x, y, true)) {
              this.setTile(x, y, T.DIRT, null, null, true);
              cleaned++;
              continue;
            }
          }

          // 3. Orphaned estate-owned yard lamps (civic lamps untouched!)
          if ((tp === T.TORCH_POST || tp === T.STONE_BRAZIER) && !tile.isCivicLamp && tile.lampEstateId > 0) {
            if (!isProtectedByRecoverableEstate(tile.lampEstateId)) {
              this.setTile(x, y, T.GRASS, null, null, true);
              changedLight = true;
              cleaned++;
              continue;
            }
          }

          // 4. Orphaned outdoor hearths
          if (tp === T.HEARTH && !tile.isIndoors && (!rGrid || rGrid[idx] === 0)) {
            if (!isProtectedByActiveProject(x, y, false)) {
              this.setTile(x, y, T.DIRT, null, null, true);
              changedLight = true;
              cleaned++;
              continue;
            }
          }

          // 5. Orphaned outdoor estate chests (evacuate food first!)
          if ((tp === T.WOOD_CRATE || tp === T.STONE_GRANARY) && !tile.isIndoors && (!rGrid || rGrid[idx] === 0) &&
              tile.storage && (tile.storage.isEstateLarder || (ruinGrid && ruinGrid[idx] > 0))) {
            const rEid = ruinGrid ? ruinGrid[idx] : 0;
            if (!isProtectedByActiveProject(x, y, false) && !isProtectedByRecoverableEstate(rEid)) {
              this.transferStorageContentsToNearest(x, y, 0);
              this.setTile(x, y, T.DIRT, null, null, true);
              if (ruinGrid) ruinGrid[idx] = 0;
              cleaned++;
            }
          }
        }
      }
      if (changedLight) {
        this.lightDirty = true;
      }
    } finally {
      this._pruningOrphans = false;
    }
    return cleaned;
  },

  isNearEstateYard(estateId, gx, gy, maxDist = 2) {
    if (!estateId || estateId <= 0 || !this.inBounds(gx, gy)) return false;
    const minY = Math.max(0, gy - maxDist);
    const maxY = Math.min(this.h - 1, gy + maxDist);
    const minX = Math.max(0, gx - maxDist);
    const maxX = Math.min(this.w - 1, gx + maxDist);
    for (let y = minY; y <= maxY; y++) {
      const rOff = y * this.w;
      for (let x = minX; x <= maxX; x++) {
        const idx = rOff + x;
        if (this.lotEstateGrid && this.lotEstateGrid[idx] === estateId) return true;
        if (this.structureEstateGrid && this.structureEstateGrid[idx] === estateId) return true;
        if (this.roomGrid && this.roomGrid[idx] > 0 && this.getEstateIdForRoom(this.roomGrid[idx]) === estateId) return true;
      }
    }
    return false;
  },

  reassignCultivatorPlots(fromEstateId, toEstateId, cultivatorNpc = null, maxDist = 8) {
    if (!fromEstateId || !toEstateId || fromEstateId === toEstateId) return false;
    const toEst = this.getEstateById ? this.getEstateById(toEstateId) : null;
    if (!toEst) return false;

    const T = Sim.CONFIG.TILES;
    const minY = Math.max(0, toEst.minY - maxDist - 6);
    const maxY = Math.min(this.h - 1, toEst.maxY + maxDist + 6);
    const minX = Math.max(0, toEst.minX - maxDist - 6);
    const maxX = Math.min(this.w - 1, toEst.maxX + maxDist + 6);
    let reassigned = false;

    for (let y = minY; y <= maxY; y++) {
      const row = this.grid[y];
      const rOff = y * this.w;
      for (let x = minX; x <= maxX; x++) {
        const t = row[x];
        if (!t || t.onFire) continue;
        const edgeDist = Math.max(0, toEst.minX - x, x - toEst.maxX, toEst.minY - y, y - toEst.maxY);
        if (edgeDist > maxDist) continue;
        if ((t.type === T.CROP_PLOT || t.type === T.LIVESTOCK_PADDOCK) &&
            (t.cropEstateId === fromEstateId || (cultivatorNpc && t.cultivatorId === cultivatorNpc.id))) {
          t.cropEstateId = toEstateId;
          t.untendedTicks = 0;
          if (this.lotEstateGrid) this.lotEstateGrid[rOff + x] = toEstateId;
          reassigned = true;
        } else if ((t.type === T.SEED_LEDGER || t.type === T.CASE_LEDGER) && t.ledgerEstateId === fromEstateId) {
          t.ledgerEstateId = toEstateId;
          reassigned = true;
        }
      }
    }

    if (this.paddocks && this.paddocks.length > 0) {
      for (let pi = 0; pi < this.paddocks.length; pi++) {
        const p = this.paddocks[pi];
        if (!p) continue;
        if (p.estateId !== fromEstateId && (!cultivatorNpc || p.cultivatorId !== cultivatorNpc.id)) continue;
        const pcx = (p.minX + p.maxX) * 0.5;
        const pcy = (p.minY + p.maxY) * 0.5;
        const edgeDist = Math.max(0, toEst.minX - pcx, pcx - toEst.maxX, toEst.minY - pcy, pcy - toEst.maxY);
        if (edgeDist <= maxDist) {
          p.estateId = toEstateId;
          p.untendedTicks = 0;
          reassigned = true;
        }
      }
    }
    return reassigned;
  },

  isTileInCultivatorPlotZone(x, y, buf = 1) {
    const T = Sim.CONFIG.TILES;
    const minY = Math.max(0, y - buf);
    const maxY = Math.min(this.h - 1, y + buf);
    const minX = Math.max(0, x - buf);
    const maxX = Math.min(this.w - 1, x + buf);
    for (let gy = minY; gy <= maxY; gy++) {
      const row = this.grid[gy];
      for (let gx = minX; gx <= maxX; gx++) {
        const tp = row[gx].type;
        if (tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK) return true;
      }
    }
    return false;
  },

  buildCultivatorPlot(kind, estateId, cultivatorNpc, x0, y0) {
    if (!cultivatorNpc || !this.inBounds(x0, y0) || !this.inBounds(x0 + 2, y0 + 2)) return false;
    const T = Sim.CONFIG.TILES;
    const tileDef = kind === 'paddock' ? T.LIVESTOCK_PADDOCK : T.CROP_PLOT;
    const plotId = ++this._nextPaddockId;
    const est = estateId > 0 && this.getEstateById ? this.getEstateById(estateId) : null;
    const refX = est && est.exitDoorX > 0 ? est.exitDoorX : (cultivatorNpc.houseX || x0 + 1);
    const refY = est && est.exitDoorY > 0 ? est.exitDoorY : (cultivatorNpc.houseY || y0 + 1);
    const gateCandidates = [
      [x0 + 1, y0],
      [x0 + 1, y0 + 2],
      [x0, y0 + 1],
      [x0 + 2, y0 + 1]
    ];
    let gateX = gateCandidates[0][0];
    let gateY = gateCandidates[0][1];
    let bestGateD = Infinity;
    for (let gi = 0; gi < 4; gi++) {
      const gd = Math.abs(gateCandidates[gi][0] - refX) + Math.abs(gateCandidates[gi][1] - refY);
      if (gd < bestGateD) {
        bestGateD = gd;
        gateX = gateCandidates[gi][0];
        gateY = gateCandidates[gi][1];
      }
    }
    for (let gy = y0; gy <= y0 + 2; gy++) {
      for (let gx = x0; gx <= x0 + 2; gx++) {
        this.setTile(gx, gy, tileDef, null, cultivatorNpc);
        const t = this.grid[gy][gx];
        t.cropEstateId = estateId;
        t.cultivatorId = cultivatorNpc.id;
        t.cultivatorName = cultivatorNpc.name;
        t.plotId = plotId;
        t.plotMinX = x0;
        t.plotMinY = y0;
        t.plotMaxX = x0 + 2;
        t.plotMaxY = y0 + 2;
        t.plotGateX = gateX;
        t.plotGateY = gateY;
        t.isPlotGate = (gx === gateX && gy === gateY);
        t.cropStage = kind === 'crop' ? 0.25 : 0;
        t.untendedTicks = 0;
        if (this.lotEstateGrid && estateId > 0) {
          this.lotEstateGrid[gy * this.w + gx] = estateId;
        }
      }
    }
    if (kind === 'paddock') {
      if (!this.paddocks) this.paddocks = [];
      this.paddocks.push({
        id: plotId,
        estateId,
        cultivatorId: cultivatorNpc.id,
        cultivatorName: cultivatorNpc.name,
        minX: x0,
        minY: y0,
        maxX: x0 + 2,
        maxY: y0 + 2,
        meatReady: 0,
        leatherReady: 0,
        prodProgress: 0.25,
        feedLevel: 0.85,
        untendedTicks: 0,
        animals: [
          { x: x0 + 0.85, y: y0 + 0.90, tx: x0 + 1.6, ty: y0 + 1.5, kind: 'sheep' },
          { x: x0 + 2.05, y: y0 + 1.95, tx: x0 + 1.1, ty: y0 + 2.1, kind: 'goat' }
        ]
      });
    }
    this._dangerForecastTick = -999;
    this.terrainDirty = true;
    return true;
  },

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

  isTileInAnyCivicZone(x, y, ignoreKind = '', gaolPad = 1, tavernPad = 1, mootPad = 1, boardingPad = 2, boardingApron = 3, includeCemetery = true) {
    if (!this.gaolProject && this.gaolEstateId <= 0 &&
        !this.tavern && !this.tavernProject &&
        !this.mootHall && !this.mootHallProject &&
        (!this.boardingHalls || this.boardingHalls.length === 0) && !this.boardingHallProject &&
        !this.cemetery && !this.cemeteryProject) {
      return false;
    }
    if (ignoreKind !== 'gaol' && this.isTileInGaolZone(x, y, gaolPad)) return true;
    if (ignoreKind !== 'tavern' && this.isTileInTavernZone(x, y, tavernPad)) return true;
    if (ignoreKind !== 'moot' && this.isTileInMootHallZone(x, y, mootPad, true)) return true;
    if (ignoreKind !== 'boarding' && this.isTileInBoardingHallZone(x, y, boardingPad, boardingApron)) return true;
    if (includeCemetery && ignoreKind !== 'cemetery' && this.isTileInCemeteryZone && this.isTileInCemeteryZone(x, y, true)) return true;
    return false;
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
    const yEnd = y0 + h - 1 + extraSouth + alleyPad;
    const xEnd = x0 + w - 1 + alleyPad;
    for (let y = y0 - alleyPad; y <= yEnd; y++) {
      const rOff = y * W;
      for (let x = x0 - alleyPad; x <= xEnd; x++) {
        const idx = rOff + x;
        const gt = this.grid[y][x];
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
        if (ignoreKind !== 'gaol' && this.isTileInGaolZone(x, y, cPad)) return false;
        if (ignoreKind !== 'tavern' && this.isTileInTavernZone(x, y, cPad)) return false;
        if (ignoreKind !== 'moot' && this.isTileInMootHallZone(x, y, cPad, true)) return false;
        if (ignoreKind !== 'boarding' && this.isTileInBoardingHallZone(x, y, cPad + 1, 3)) return false;
        if (ignoreKind !== 'cemetery' && this.isTileInCemeteryZone && this.isTileInCemeteryZone(x, y, true)) return false;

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
          const yMin = 2;
          const yMax = H - mh - 4;
          const xMin = 2;
          const xMax = W - mw - 3;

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
                    if (gt.onFire || gt.isIndoors || this.isWallTile(tp) || this.isAnyDoorTile(tp) || tp === T.WATER || tp === T.CLIFF) { valid = false; break; }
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
                const score = 100 + zBonus - distHub * 1.4 - treePen - lotPen + Math.min(8, roadBonus) + (mw >= 11 ? 6 : 0);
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
                  if (gt.onFire || gt.isIndoors || this.isWallTile(tp) || this.isAnyDoorTile(tp) || tp === T.WATER || tp === T.CLIFF) { valid = false; break; }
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
              const score = 100 - distHub * 1.4 - treePen - lotPen + Math.min(8, roadBonus) + (mw >= 11 ? 6 : 0);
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
                if (gt.onFire || gt.isIndoors || this.isWallTile(tp) || this.isAnyDoorTile(tp) || tp === T.WATER || tp === T.CLIFF) {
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
            const score = 100 - distHub * 1.4 - treePen - lotPen + Math.min(8, roadBonus) + (mw >= 11 ? 6 : 0);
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
    const spots = [];
    if (tv.tables && tv.tables.length > 0) {
      for (let i = 0; i < tv.tables.length; i++) {
        spots.push(tv.tables[i]);
        const sx = tv.tables[i][0];
        const sy = tv.tables[i][1] + 1;
        if (this.inBounds(sx, sy) && this.isInsideTavern(sx, sy)) {
          spots.push([sx, sy]);
        }
      }
    }
    if (tv.bars && tv.bars.length > 0) {
      for (let i = 0; i < tv.bars.length; i++) {
        const bx = tv.bars[i][0];
        const by = tv.bars[i][1] + 1;
        if (this.inBounds(bx, by) && this.isInsideTavern(bx, by)) {
          spots.push([bx, by]);
        }
      }
    }
    if (tv.hearthX >= 0 && this.inBounds(tv.hearthX + 1, tv.hearthY) && this.isInsideTavern(tv.hearthX + 1, tv.hearthY)) {
      spots.push([tv.hearthX + 1, tv.hearthY]);
    }
    if (tv.hearthX >= 0 && this.inBounds(tv.hearthX, tv.hearthY + 1) && this.isInsideTavern(tv.hearthX, tv.hearthY + 1)) {
      spots.push([tv.hearthX, tv.hearthY + 1]);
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
      // Check footprint + 1-tile consecrated border
      for (let y = y0 - 1; y <= y0 + ch; y++) {
        const rOff = y * this.w;
        for (let x = x0 - 1; x <= x0 + cw; x++) {
          const t = this.grid[y][x];
          const tp = t.type;
          if (t.isIndoors || t.onFire) return false;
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
      x0,
      y0,
      w,
      h,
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
    this.terrainDirty = true;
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

  findOpenCemeterySlot() {
    if (!this.cemetery || !this.cemetery.slots) return null;
    const T = Sim.CONFIG.TILES;
    for (let i = 0; i < this.cemetery.slots.length; i++) {
      const sl = this.cemetery.slots[i];
      if (!this.inBounds(sl.x, sl.y)) continue;
      const t = this.grid[sl.y][sl.x];
      if (t.onFire || t.isIndoors) continue;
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
        if (t.isIndoors || t.onFire || (t.type !== T.GRASS && t.type !== T.DIRT)) continue;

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
    for (let pass = 0; pass < 2 && !best; pass++) {
      const minTownDist = pass === 0 ? 8 : 5;
      const maxTownDist = pass === 0 ? 18 : 26;
      for (let y = 2; y < this.h - 2; y += 2) {
        const rOff = y * this.w;
        for (let x = 2; x < this.w - 2; x += 2) {
          if (pass === 0 && this.isSameRiverBank && !this.isSameRiverBank(actorX, actorY, x, y)) continue;
          const idx = rOff + x;
          if (this.isTileInCemeteryZone(x, y, true)) continue;
          if (this.lotEstateGrid && this.lotEstateGrid[idx] > 0) continue;
          if (this.roadGrid && this.roadGrid[idx] > 0) continue;
          const t = this.grid[y][x];
          if (!t || t.isIndoors || t.onFire) continue;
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

    for (let pass = 0; pass < 2 && !best; pass++) {
      const minTownDist = pass === 0 ? 15 : 11;
      for (let y = 2; y < this.h - 2; y += 2) {
        const rOff = y * this.w;
        for (let x = 2; x < this.w - 2; x += 2) {
          if (pass === 0 && this.isSameRiverBank && !this.isSameRiverBank(actorX, actorY, x, y)) continue;
          const idx = rOff + x;
          if (this.isTileInCemeteryZone(x, y, true)) continue;
          if (this.lotEstateGrid && this.lotEstateGrid[idx] > 0) continue;
          if (this.roadGrid && this.roadGrid[idx] > 0) continue;
          const t = this.grid[y][x];
          if (t.isIndoors || t.onFire) continue;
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
      if (!cs || cs.bodyRemoved) continue;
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
      if (!cs || cs.scrubbed) continue;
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
  },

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
    if (this.isBridgeApproachTile && this.isBridgeApproachTile(tx, ty)) return true;
    const T = Sim.CONFIG.TILES;
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (let i = 0; i < 4; i++) {
      const nx = tx + dirs[i][0];
      const ny = ty + dirs[i][1];
      if (!this.inBounds(nx, ny)) continue;
      const nt = this.grid[ny][nx];
      if (!nt) continue;
      if (this.isAnyDoorTile(nt.type) || nt.type === T.LOFT_STAIRS) return true;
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
      if (this.isDoorwayThresholdTile(x0, y0)) return 'Blocked (doorway entrance)';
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
    if (kind === 'dice_table') {
      const hasOpenSide =
        this.isTileWalkableForParticipant(x0, y0 - 1, ignorePropId, false) ||
        this.isTileWalkableForParticipant(x0, y0 + 1, ignorePropId, false) ||
        this.isTileWalkableForParticipant(x0 - 1, y0, ignorePropId, false) ||
        this.isTileWalkableForParticipant(x0 + 1, y0, ignorePropId, false);
      if (!hasOpenSide) return 'Blocked (no open side for players)';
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
    this.terrainDirty = true;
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
    this.terrainDirty = true;
    const emitLog = typeof log === 'function' ? log : this.log;
    if (emitLog) {
      emitLog(`Placed ${def.name} at (${x0},${y0}) for ${def.cost} Civic Marks.`, 'build', { pos: [prop.cx, prop.cy] });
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
          }
        }
      }
    } finally {
      this._mutatingPlayerProp = false;
    }

    // 4. Refresh aura, lighting, walkability & terrain caches
    this.funAuraDirty = true;
    this.recomputeFunAuraGrid();
    this.lightDirty = true;
    this.terrainDirty = true;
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
        }
      }
    } finally {
      this._mutatingPlayerProp = false;
    }
    for (let i = this.playerProps.length - 1; i >= 0; i--) {
      if (this.playerProps[i].id === prop.id) { this.playerProps.splice(i, 1); break; }
    }
    const refund = Math.floor((prop.cost || 0) * 0.5);
    this.civicMarks = (this.civicMarks || 0) + refund;
    this.funAuraDirty = true;
    this.recomputeFunAuraGrid();
    this.lightDirty = true;
    this.terrainDirty = true;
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
        this._nextArenaBoutTick = this.tickCount + 120;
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
          if (winner.adjustFun) winner.adjustFun(20);
          if (loser.adjustFun) loser.adjustFun(16);
          if (winner.say) winner.say('Good bout! Handshake and honor!', 'eureka', true);
          let specCount = 0;
          for (let i = 0; i < roster.length; i++) {
            const sp = roster[i];
            if (!sp || !sp.alive || sp === fA || sp === fB || sp.isOffMap) continue;
            const dSpec = Math.max(Math.abs(sp.x - bout.cx), Math.abs(sp.y - bout.cy));
            if (dSpec <= 6 || (bout.spectatorIds && bout.spectatorIds.indexOf(sp.id) !== -1)) {
              if (sp.adjustFun) sp.adjustFun(20);
              sp.setCd(Sim.CD.ARENA_SPECTATE, this.tickCount + 180);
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
          this._nextArenaBoutTick = this.tickCount + 280;
        }
      }
      return;
    }

    if (this.tickCount < (this._nextArenaBoutTick || 0) || (this.tickCount % 25) !== 0) return;
    if (this.hour < 8.0 || this.hour > 21.0 || this.weather === 'Snow' || this.weather === 'Rain') return;
    const arena = this.arenas[0];
    if (!arena) return;
    const candidates = [];
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.inPillory || n.inLodging || n.isCondemned) continue;
      if (n.getStage && n.getStage() === 'Child') continue;
      if (n.hp < 75 || n.hunger < 45 || n.warmth < 40 || n.combatTargetId > 0 || n.escortPrisonerId > 0 || n.detainedById > 0) continue;
      if (n.hasTrait && n.hasTrait('pacifist')) continue;
      if (n.carryingCorpseId > 0) continue;
      const d = Math.abs(n.x - arena.cx) + Math.abs(n.y - arena.cy);
      if (d <= 36) candidates.push(n);
    }
    if (candidates.length < 2) return;
    let bestA = null, bestB = null, bestScore = -999;
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const a = candidates[i], b = candidates[j];
        const tr = a.getTrust ? a.getTrust(b.id) : 0;
        let sc = 0;
        if (tr < -0.35) sc += 50;
        if ((a.hasTrait && a.hasTrait('brawler')) || (b.hasTrait && b.hasTrait('brawler'))) sc += 24;
        if ((a.hasTrait && a.hasTrait('vengeful')) || (b.hasTrait && b.hasTrait('vengeful'))) sc += 16;
        if (a.calling === 'Watchman' || a.calling === 'Hunter') sc += 10;
        if (b.calling === 'Watchman' || b.calling === 'Hunter') sc += 10;
        if ((a.fun || 65) < 45 || (b.fun || 65) < 45) sc += 14;
        if (sc > 0 && sc > bestScore) { bestScore = sc; bestA = a; bestB = b; }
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
    // Keep seasonal ornaments cleanly spaced (Chebyshev > 2)
    const list = this.seasonalDecor || [];
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o) continue;
      if (Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) <= 2) return false;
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
      placedDay: this.day || 1
    };
    this.seasonalDecor.push(dec);
    if (this.stats) {
      this.stats.seasonalDecorPlaced = (this.stats.seasonalDecorPlaced || 0) + 1;
    }
    this.rebuildSeasonalDecorGrid();
    this.funAuraDirty = true;
    this.recomputeFunAuraGrid();
    this.lightDirty = true;
    this.terrainDirty = true;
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
        this.terrainDirty = true;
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

  stampResidentialBedsInRoom(roomId, desiredCount = 1, ownerNpc = null) {
    if (!roomId || roomId <= 0) return 0;
    const rm = this.getRoomById ? this.getRoomById(roomId) : null;
    if (!rm || rm.isBoardingHallRoom) return 0;
    const est = this.getEstateByRoomId ? this.getEstateByRoomId(roomId) : null;
    if (Sim.isCivicEstate(est)) return 0;
    const T = Sim.CONFIG.TILES;
    const isPlainFloor = (tp) => (
      tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR || tp === T.DIRT || tp === T.GRASS || tp === T.ASH
    );
    let existingBeds = 0;
    let plainFloors = 0;
    let placed = 0;
    const bedCoords = [];
    for (let y = rm.minY; y <= rm.maxY; y++) {
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const t = this.grid[y] && this.grid[y][x];
        if (!t || !t.isIndoors || t.roomId !== rm.id || t.onFire) continue;
        if (t.type === T.BED) { existingBeds++; bedCoords.push([x, y]); }
        else if (isPlainFloor(t.type)) plainFloors++;
      }
    }
    while (existingBeds < desiredCount && plainFloors >= 2) {
      let bx = -1;
      let by = -1;
      let bestScore = -9999;
      for (let y = rm.minY; y <= rm.maxY; y++) {
        for (let x = rm.minX; x <= rm.maxX; x++) {
          const t = this.grid[y] && this.grid[y][x];
          if (!t || !t.isIndoors || t.roomId !== rm.id || t.onFire) continue;
          if (t.type === T.BED || !isPlainFloor(t.type)) continue;
          if (Sim.isForbiddenSleepTile && Sim.isForbiddenSleepTile(t.type)) continue;
          if (this.isAdjacentToAnyDoor && this.isAdjacentToAnyDoor(x, y)) continue;
          let sc = 0;
          if (y > 0 && this.isWallTile(this.grid[y - 1][x].type)) sc += 14;
          if ((x > 0 && this.isWallTile(this.grid[y][x - 1].type)) ||
              (x + 1 < this.w && this.isWallTile(this.grid[y][x + 1].type))) sc += 10;
          if (rm.doorX >= 0 && rm.doorY >= 0) {
            sc += Math.min(8, Math.abs(x - rm.doorX) + Math.abs(y - rm.doorY));
          }
          // Prefer side-by-side double bed in bedchamber / married homes
          for (let bi = 0; bi < bedCoords.length; bi++) {
            const bd = Math.abs(bedCoords[bi][0] - x) + Math.abs(bedCoords[bi][1] - y);
            if (bd === 1) sc += 16;
          }
          // Quiet back-corner preference
          if (y === rm.minY) sc += 6;
          if (x === rm.minX) sc += 4;
          if (sc > bestScore) { bestScore = sc; bx = x; by = y; }
        }
      }
      if (bx < 0) break;
      this.setTile(bx, by, T.BED, null, ownerNpc, true);
      const nt = this.grid[by][bx];
      nt.isIndoors = true;
      nt.roomId = rm.id;
      if (ownerNpc && (!this.inBounds(ownerNpc.bedX, ownerNpc.bedY) || this.grid[ownerNpc.bedY][ownerNpc.bedX].type !== T.BED)) {
        nt.bedOwnerId = ownerNpc.id;
        ownerNpc.bedX = bx;
        ownerNpc.bedY = by;
      }
      bedCoords.push([bx, by]);
      existingBeds++;
      plainFloors--;
      placed++;
      if (this.stats) this.stats.bedsBuilt = (this.stats.bedsBuilt || 0) + 1;
      this.terrainDirty = true;
    }
    return placed;
  },

  backfillResidentialBeds(npcs = null) {
    if (!this.estates || this.estates.length === 0) return 0;
    const roster = npcs || this._npcsRef || [];
    let totalPlaced = 0;
    for (let ei = 0; ei < this.estates.length; ei++) {
      const est = this.estates[ei];
      if (!est || Sim.isCivicEstate(est)) continue;
      if (!est.roomIds || est.roomIds.length === 0) continue;
      const ownerId = (est.ownerIds && est.ownerIds.length > 0) ? est.ownerIds[0] : 0;
      const ownerNpc = (ownerId > 0 && roster[ownerId - 1]) ? roster[ownerId - 1] : null;
      if (est.bedchamberRoomId > 0) {
        totalPlaced += this.stampResidentialBedsInRoom(est.bedchamberRoomId, 2, ownerNpc);
      } else if ((est.bedCount || 0) === 0) {
        totalPlaced += this.stampResidentialBedsInRoom(est.hearthRoomId || est.roomIds[0], 1, ownerNpc);
      }
    }
    return totalPlaced;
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
    for (let attempt = 0; attempt < 48; attempt++) {
      const side = (attempt + (this.day || 1)) & 3;
      let ex = 1;
      let ey = 1;
      if (side === 0) { ex = 1; ey = 2 + Math.floor(Math.random() * Math.max(1, H - 4)); }
      else if (side === 1) { ex = W - 2; ey = 2 + Math.floor(Math.random() * Math.max(1, H - 4)); }
      else if (side === 2) { ey = 1; ex = 2 + Math.floor(Math.random() * Math.max(1, W - 4)); }
      else { ey = H - 2; ex = 2 + Math.floor(Math.random() * Math.max(1, W - 4)); }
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
    if (changed > 0) this._zoneOverlayDirty = true;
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
    const idx = (y | 0) * this.w + (x | 0);
    const t = this.grid[y][x];
    if (!t || t.onFire) return false;
    const T = Sim.CONFIG.TILES;
    const tp = t.type;
    if (!tp) return false;

    // Hard-reject terrain, water, bridges, food groves, grass/ash, and bare non-road dirt
    if (tp === T.WATER || tp === T.CLIFF ||
        tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE ||
        tp === T.WOOD_BRIDGE_H || tp === T.STONE_BRIDGE_H ||
        tp === T.BERRY_BUSH || tp === T.HERB_PATCH) {
      return false;
    }
    const hasSeasonalDecor = Boolean(this.seasonalDecorGrid && this.seasonalDecorGrid[idx] > 0);
    const isRoadTile = (tp === T.COBBLE_ROAD) ||
      (this.roadGrid && this.roadGrid[idx] > 0) ||
      (tp === T.DIRT && Boolean(t.isRoadDirt));
    if ((tp === T.GRASS || tp === T.ASH) && !hasSeasonalDecor) return false;
    if (tp === T.DIRT && !isRoadTile && !hasSeasonalDecor) return false;

    // Protect player-placed props/decor, industrial workshops, arenas, crime scenes, cemeteries, civic landmarks & specialist props
    if (t.industrialWorkshopId > 0 || (tp && tp.isIndustrialCore)) return false;
    if (this.isPlayerPlacedPropTile(t) || t.arenaId > 0 || (tp && tp.isArenaFloor)) return false;
    if (this.hasProtectedCorpseOrCrimeScene && this.hasProtectedCorpseOrCrimeScene(x, y)) return false;
    if (tp === T.MEMORIAL || tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK ||
        tp === T.FISHING_DOCK || tp === T.FISH_TRAP || Boolean(t.fishTrap)) {
      return false;
    }
    if (this.cemeteryGrid && this.cemeteryGrid[idx] > 0) return false;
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

    // Only accept genuinely removable objects: trees, rocks/ore, stumps, unclaimed ruins/debris, unwanted roads
    const isNaturalClearable = (tp === T.TREE || tp === T.IRONWOOD_TREE ||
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
    return {
      hardwood: Math.max(2, (def.hardwoodCost || 4) - discount),
      ashlar: Math.max(2, (def.ashlarCost || 4) - discount)
    };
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

  planIndustrialWorkshopSite(kind, npcs = null) {
    const T = Sim.CONFIG.TILES;
    const defs = Sim.CONFIG && Sim.CONFIG.INDUSTRIAL_WORKSHOPS;
    const def = defs && defs[kind];
    if (!def) return null;
    const w = def.w || 3;
    const h = def.h || 3;
    const hasZones = Boolean(this._zonedTileCount > 0 && this.zoneGrid && this.scoreFootprintForZone);
    const vc = (this.getVillageCenter && this.getVillageCenter()) || { x: Math.floor(this.w / 2), y: Math.floor(this.h / 2) };
    const tiers = hasZones ? ['craft', 'unzoned'] : ['unzoned'];
    for (let ti = 0; ti < tiers.length; ti++) {
      const tier = tiers[ti];
      let best = null;
      let bestScore = -99999;
      for (let y0 = 2; y0 + h + 2 < this.h; y0++) {
        for (let x0 = 2; x0 + w + 2 < this.w; x0++) {
          if (hasZones) {
            const zs = this.scoreFootprintForZone(x0, y0, w, h, 'craft');
            if (zs.restricted) continue;
            if (tier === 'craft' && zs.craft <= 0) continue;
          }
          // Strict v2.8.17 Park/Decor footprint + apron protection
          if (this.hasPlayerPropInFootprint(x0 - 1, y0 - 1, w + 2, h + 2)) continue;
          // Clean lane spacing between Tier 2 workshops
          let nearWorkshop = false;
          for (let wy = y0; wy < y0 + h && !nearWorkshop; wy++) {
            for (let wx = x0; wx < x0 + w; wx++) {
              if (this.isTileInIndustrialWorkshopZone(wx, wy, 2)) { nearWorkshop = true; break; }
            }
          }
          if (nearWorkshop) continue;
          if (!this.isFootprintClear(x0, y0, w, h, { alleyPad: 1, allowTreesAndBushes: true, npcs })) continue;
          const dist = Math.abs((x0 + 1) - vc.x) + Math.abs((y0 + 1) - vc.y);
          let sc = 100 - dist * 1.1;
          if (tier === 'craft') sc += 80;
          if (sc > bestScore) {
            bestScore = sc;
            best = { x0, y0, w, h, cx: x0 + 1, cy: y0 + 1, kind };
          }
        }
      }
      if (best) return best;
    }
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
    if (this.hasPlayerPropInFootprint(x0 - 1, y0 - 1, w + 2, h + 2)) return null;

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

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = x0 + dx;
        const ty = y0 + dy;
        let td = T.STONE_FLOOR;
        if (dy === 0) td = T.ASHLAR_WALL;
        else if (dy === 1 && dx === 1) td = coreTileDef;
        else if (dy === 1) td = sideWallDef;
        else if (dy === 2 && dx === 1) td = T.STONE_FLOOR;
        else td = southCornerDef;
        this.setTile(tx, ty, td, null, builderNpc, true);
        const t = this.grid[ty][tx];
        t.industrialWorkshopId = wsId;
        t.industrialWorkshopKind = kind;
        if (dx === 1 && dy === 1) {
          if (kind === 'foundry') {
            t.fuel = 300; t.temp = 300;
            t.forgeStock = t.forgeStock || { ore: 0, wood: 0, ingot: 0, curedLeather: 0 };
            if (builderNpc && builderNpc.id) t.forgeOwnerId = builderNpc.id;
          } else if (kind === 'smokehouse') {
            t.fuel = 200; t.temp = 180;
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
    this.terrainDirty = true;
    this.lightDirty = true;
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      const bName = (builderNpc && builderNpc.name) ? builderNpc.name : 'Town builders';
      emitLog(`INDUSTRIAL QUARTER: ${bName} built the ${ws.name} at (${ws.cx},${ws.cy})!`, 'build', { pos: [ws.cx, ws.cy], npcId: ws.builderId });
    }
    return ws;
  }
  });
  Sim.isTileClearable = function isTileClearable(world, x, y, npcs = null) {
    return Boolean(world && world.isTileClearable && world.isTileClearable(x, y, npcs));
  };
})();
