window.Sim = window.Sim || {};
// Sim.World prototype module: Rooms, Estates, Ownership, Naming, Ambient Clutter, Vacancy Watchdog & Cultivated Plots
(() => {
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
        if (tile.frontierLocked) continue;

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
        let compHasGuildDesk = false;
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
          } else if (curType === T.GUILD_DESK) {
            compHasGuildDesk = true;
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

        // Valid roofed room: 2 to 25 interior tiles (up to 80 for 12x8 Grand Mead Hall / 11x9 Grand Guildhall, up to 54 for 11x7 Grand Moot Hall)
        const maxRoomTiles = compHasGuildDesk ? 80 : (compHasMootFurn ? 54 : (compHasTavernFurn ? 80 : 25));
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
          let hasGuildDesk = false;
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
            else if (rt.type === T.GUILD_DESK) hasGuildDesk = true;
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
            role: (hasCellDoor || hasGaolBars) ? 'gaol' : (hasGuildDesk ? 'guildhall' : ((hasCouncilDais || hasBallotUrn || hasMootBench || hasHallCarpet) ? 'moot_hall' : ((hasBrewingVat || hasTavernTable || hasBarCounter) ? 'tavern' : 'hearth'))),
            isGaolRoom: Boolean(hasCellDoor || hasGaolBars),
            isGuildhallRoom: Boolean(hasGuildDesk),
            isMootHallRoom: Boolean(!hasGuildDesk && (hasCouncilDais || hasBallotUrn || hasMootBench || hasHallCarpet)),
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
          isGuildhall: false,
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
      if (rm.isGuildhallRoom) est.isGuildhall = true;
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
    this.guildhallEstateId = 0;
    this.guildhall = null;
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
        } else if (est.isGuildhall) {
          rm.role = 'guildhall';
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
      } else if (est.isGuildhall) {
        est.tierRank = 2;
        est.tierLabel = 'Grand Guildhall';
        if (this.guildhallEstateId === 0) {
          const gRm = this.rooms[est.roomIds[0] - 1];
          const desks = Object.create(null);
          let hearthX = gRm ? gRm.cx : est.exitDoorX;
          let hearthY = gRm ? gRm.minY : est.exitDoorY;
          const doors = [];
          if (gRm) {
            const midY = (gRm.minY + gRm.maxY) * 0.5;
            for (let gy2 = gRm.minY; gy2 <= gRm.maxY; gy2++) {
              for (let gx2 = gRm.minX; gx2 <= gRm.maxX; gx2++) {
                const gt2 = this.grid[gy2][gx2];
                if (!gt2.isIndoors || gt2.roomId !== gRm.id) continue;
                if (gt2.type === T.HEARTH) {
                  hearthX = gx2;
                  hearthY = gy2;
                } else if (gt2.type === T.GUILD_DESK && gt2.guildSector) {
                  const isNorth = gy2 <= midY;
                  desks[gt2.guildSector] = {
                    x: gx2,
                    y: gy2,
                    chairX: gx2,
                    chairY: isNorth ? Math.min(gRm.maxY, gy2 + 1) : Math.max(gRm.minY, gy2 - 1),
                    faceDir: isNorth ? -1 : 1
                  };
                }
              }
            }
            const southY = Math.min(H - 1, gRm.maxY + 1);
            for (let gx2 = Math.max(0, gRm.minX); gx2 <= Math.min(W - 1, gRm.maxX); gx2++) {
              if (this.isAnyDoorTile(this.grid[southY][gx2].type)) doors.push([gx2, southY]);
            }
          }
          const primaryDoor = doors.length > 0 ? doors[doors.length - 1] : [est.exitDoorX, est.exitDoorY];
          const secondDoor = doors.length > 1 ? doors[0] : primaryDoor;
          this.guildhallEstateId = est.id;
          this.guildhall = {
            estateId: est.id,
            roomId: gRm ? gRm.id : est.roomIds[0],
            x0: gRm ? (gRm.minX - 1) : est.minX,
            y0: gRm ? (gRm.minY - 1) : est.minY,
            w: gRm ? (gRm.maxX - gRm.minX + 3) : 11,
            h: gRm ? (gRm.maxY - gRm.minY + 3) : 9,
            doorX: primaryDoor[0],
            doorY: primaryDoor[1],
            doorX2: secondDoor[0],
            doorY2: secondDoor[1],
            doors,
            hearthX,
            hearthY,
            desks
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
      else if (est.isMootHall || est.isGuildhall) est.tier = 4;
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

        if (!est.isTavern && !est.isMootHall && !est.isGuildhall) {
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
      if (est.isGuildhall && this.guildhall && this.guildhall.estateId === est.id) {
        this.guildhall.x0 = est.minX;
        this.guildhall.y0 = est.minY;
        this.guildhall.w = (est.maxX - est.minX) + 1;
        this.guildhall.h = (est.maxY - est.minY) + 1;
      }
      if (!est.isGaol && !est.isMootHall && !est.isGuildhall && !est.isTavern && (est.roomCount >= 2 || est.isStoneManor) && !est.houseName) {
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
        isGuildhall: Boolean(est.isGuildhall),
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
      if (estObj && estObj.isGuildhall) {
        b.isAbandoned = false;
        b.isVacant = false;
        b.squatters.length = 0;
        b.leadOwnerId = 0;
        b.leadOwnerName = '';
        const seated = [];
        const sm = this.sectorManagers;
        if (sm && roster) {
          const roles = [
            ['industry', 'Foreman'],
            ['food', 'Quartermaster'],
            ['security', 'Watch Capt'],
            ['culture', 'Ringleader']
          ];
          for (let ri = 0; ri < roles.length; ri++) {
            const id = sm[roles[ri][0]] | 0;
            if (id > 0) {
              const mgr = roster[id - 1];
              if (mgr && mgr.alive && !mgr.isOffMap) seated.push(`${roles[ri][1]}: ${mgr.name}`);
            }
          }
        }
        b.residentsSummary = seated.length > 0
          ? `Civic Trade Guildhall • ${seated.join(' · ')}`
          : 'Civic Trade Guildhall • Offices of the Sector Leads';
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
        const estObj = this._estateById[hid];
        if ((estObj && estObj.isGuildhall) || (this.guildhallEstateId > 0 && hid === this.guildhallEstateId)) {
          cache[hidStr] = {
            estateId: hid,
            adults: [],
            youths: [],
            damagedOwners: [],
            squatters: [],
            inmates: [],
            feudEstateIds: [],
            residentsSummary: 'Civic Trade Guildhall • Offices of the Sector Leads',
            leadOwnerName: '',
            leadOwnerId: 0,
            isAbandoned: false,
            isVacant: false,
            isDamagedOccupied: false
          };
          continue;
        }
        const isRuin = !estObj;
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

  getEstateAdultCap(estateId, npcs = null) {
    const est = this.getEstateById(estateId);
    if (est && est.isBoardingHall) {
      return (Sim.CONFIG && Sim.CONFIG.BOARDING_HALL_CAPACITY) || 16;
    }
    const roster = npcs || this._npcsRef;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (o && o.alive && o.isSpecialGuest && !o.isExiled && o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === estateId) {
          return 1;
        }
      }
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
    if ((est && est.isGuildhall) || (this.guildhallEstateId > 0 && eid === this.guildhallEstateId)) return 'Grand Guildhall';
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
    if (cleared > 0) {
      if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x0, y0, x1, y1, true, 1);
      else this.terrainDirtySoft = true;
    }
    if (this.laundryLines && this.laundryLines.length > 0) {
      for (let li = this.laundryLines.length - 1; li >= 0; li--) {
        const ln = this.laundryLines[li];
        if (ln && (ln.estateA === eid || ln.estateB === eid)) {
          this.laundryLines.splice(li, 1);
          cleared++;
        }
      }
    }
    return cleared;
  },

  // Soft ambient props (laundry lines, ambient yard clutter, autoClearOnBuild seasonal decor) never block builds
  doesLaundryLineOverlapTile(line, tx, ty) {
    if (!line) return false;
    const minX = Math.min(line.x1, line.x2);
    const maxX = Math.max(line.x1, line.x2);
    const minY = Math.min(line.y1, line.y2);
    const maxY = Math.max(line.y1, line.y2);
    return tx >= minX && tx <= maxX && ty >= minY && ty <= maxY;
  },

  doesLaundryLineOverlapRect(line, x0, y0, x1, y1) {
    if (!line) return false;
    const lMinX = Math.min(line.x1, line.x2);
    const lMaxX = Math.max(line.x1, line.x2);
    const lMinY = Math.min(line.y1, line.y2);
    const lMaxY = Math.max(line.y1, line.y2);
    const rMinX = Math.min(x0 | 0, x1 | 0);
    const rMaxX = Math.max(x0 | 0, x1 | 0);
    const rMinY = Math.min(y0 | 0, y1 | 0);
    const rMaxY = Math.max(y0 | 0, y1 | 0);
    return !(lMaxX < rMinX || lMinX > rMaxX || lMaxY < rMinY || lMinY > rMaxY);
  },

  clearAutoClearPropsAt(x, y) {
    if (!this.inBounds(x, y)) return 0;
    const tx = x | 0;
    const ty = y | 0;
    const idx = ty * this.w + tx;
    let removed = 0;
    if (this.ambientClutterGrid && this.ambientClutterGrid[idx] !== 0) {
      this.ambientClutterGrid[idx] = 0;
      if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(tx, ty, tx, ty, true, 1);
      else this.terrainDirtySoft = true;
      removed++;
    }
    if (this.seasonalDecorGrid && this.seasonalDecor && this.seasonalDecorGrid[idx] > 0) {
      const dec = this.seasonalDecor[this.seasonalDecorGrid[idx] - 1];
      if (dec && dec.autoClearOnBuild && this.removeSeasonalDecorAt) {
        this.removeSeasonalDecorAt(tx, ty);
        removed++;
      }
    }
    if (this.laundryLines && this.laundryLines.length > 0) {
      for (let i = this.laundryLines.length - 1; i >= 0; i--) {
        const ln = this.laundryLines[i];
        if (ln && ln.autoClearOnBuild !== false && this.doesLaundryLineOverlapTile(ln, tx, ty)) {
          this.laundryLines.splice(i, 1);
          removed++;
        }
      }
    }
    if (this.intersectionAnchors && this.intersectionAnchors.length > 0) {
      for (let i = this.intersectionAnchors.length - 1; i >= 0; i--) {
        const anc = this.intersectionAnchors[i];
        if (anc && anc.autoClearOnBuild !== false && anc.x === tx && anc.y === ty) {
          this.intersectionAnchors.splice(i, 1);
          if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(tx, ty, tx, ty, true, 2);
          else this.terrainDirtySoft = true;
          removed++;
        }
      }
    }
    return removed;
  },

  clearAutoClearPropsInRect(x0, y0, x1, y1) {
    const rMinX = Math.max(0, Math.min(x0 | 0, x1 | 0));
    const rMaxX = Math.min(this.w - 1, Math.max(x0 | 0, x1 | 0));
    const rMinY = Math.max(0, Math.min(y0 | 0, y1 | 0));
    const rMaxY = Math.min(this.h - 1, Math.max(y0 | 0, y1 | 0));
    let removed = 0;
    const W = this.w;
    for (let y = rMinY; y <= rMaxY; y++) {
      const off = y * W;
      for (let x = rMinX; x <= rMaxX; x++) {
        const idx = off + x;
        if (this.ambientClutterGrid && this.ambientClutterGrid[idx] !== 0) {
          this.ambientClutterGrid[idx] = 0;
          if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x, y, x, y, true, 1);
          else this.terrainDirtySoft = true;
          removed++;
        }
        if (this.seasonalDecorGrid && this.seasonalDecor && this.seasonalDecorGrid[idx] > 0) {
          const dec = this.seasonalDecor[this.seasonalDecorGrid[idx] - 1];
          if (dec && dec.autoClearOnBuild && this.removeSeasonalDecorAt) {
            this.removeSeasonalDecorAt(x, y);
            removed++;
          }
        }
      }
    }
    if (this.laundryLines && this.laundryLines.length > 0) {
      for (let i = this.laundryLines.length - 1; i >= 0; i--) {
        const ln = this.laundryLines[i];
        if (ln && ln.autoClearOnBuild !== false && this.doesLaundryLineOverlapRect(ln, rMinX, rMinY, rMaxX, rMaxY)) {
          this.laundryLines.splice(i, 1);
          removed++;
        }
      }
    }
    if (this.intersectionAnchors && this.intersectionAnchors.length > 0) {
      for (let i = this.intersectionAnchors.length - 1; i >= 0; i--) {
        const anc = this.intersectionAnchors[i];
        if (anc && anc.autoClearOnBuild !== false &&
            anc.x >= rMinX && anc.x <= rMaxX && anc.y >= rMinY && anc.y <= rMaxY) {
          this.intersectionAnchors.splice(i, 1);
          if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(anc.x, anc.y, anc.x, anc.y, true, 2);
          else this.terrainDirtySoft = true;
          removed++;
        }
      }
    }
    return removed;
  },

  pruneOrphanedLaundryLines() {
    if (!this.laundryLines || this.laundryLines.length === 0 || !this.grid) return 0;
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    if (!T) return 0;
    let pruned = 0;
    for (let i = this.laundryLines.length - 1; i >= 0; i--) {
      const ln = this.laundryLines[i];
      if (!ln) { this.laundryLines.splice(i, 1); pruned++; continue; }
      if (!this.inBounds(ln.x1, ln.y1) || !this.inBounds(ln.x2, ln.y2)) {
        this.laundryLines.splice(i, 1); pruned++; continue;
      }
      const t1 = this.grid[ln.y1][ln.x1];
      const t2 = this.grid[ln.y2][ln.x2];
      if (!t1 || !t2 || !this.isWallTile(t1.type) || !this.isWallTile(t2.type)) {
        this.laundryLines.splice(i, 1); pruned++; continue;
      }
      const eA = this._estateById && ln.estateA > 0 ? this._estateById[ln.estateA] : null;
      const eB = this._estateById && ln.estateB > 0 ? this._estateById[ln.estateB] : null;
      if ((ln.estateA > 0 && (!eA || eA.isVacant || eA.derelictForSalvage || Sim.isCivicEstate(eA))) ||
          (ln.estateB > 0 && (!eB || eB.isVacant || eB.derelictForSalvage || Sim.isCivicEstate(eB)))) {
        this.laundryLines.splice(i, 1); pruned++; continue;
      }
      const dx = Math.sign(ln.x2 - ln.x1);
      const dy = Math.sign(ln.y2 - ln.y1);
      let spanBlocked = false;
      const steps = Math.max(Math.abs(ln.x2 - ln.x1), Math.abs(ln.y2 - ln.y1));
      for (let s = 1; s < steps; s++) {
        const mx = ln.x1 + dx * s;
        const my = ln.y1 + dy * s;
        const mt = this.grid[my] && this.grid[my][mx];
        const mIdx = my * this.w + mx;
        if (!mt || mt.isIndoors || mt.frontierLocked || mt.type === T.WATER || mt.type === T.CLIFF ||
            this.isWallTile(mt.type) || this.isAnyDoorTile(mt.type) ||
            (this.structureEstateGrid && this.structureEstateGrid[mIdx] > 0)) {
          spanBlocked = true;
          break;
        }
      }
      if (spanBlocked) {
        this.laundryLines.splice(i, 1); pruned++;
      }
    }
    return pruned;
  },

  stepBetweenHouseLaundryLines(npcs = null) {
    if (!this.grid || !this.estates || !this.structureEstateGrid) return 0;
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    if (!T) return 0;
    if (!this.laundryLines) this.laundryLines = [];
    this.pruneOrphanedLaundryLines();

    const W = this.w;
    const H = this.h;
    const day = this.day || 1;
    const roster = npcs || this._npcsRef || null;
    const LINEN_PALETTE = ['#e7e5e4', '#d6d3d1', '#fef3c7', '#bfdbfe', '#fecaca', '#cbd5e1'];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let added = 0;

    const hasNearbyLine = (mx, my) => {
      for (let i = 0; i < this.laundryLines.length; i++) {
        const ln = this.laundryLines[i];
        if (!ln) continue;
        const ox = (ln.x1 + ln.x2) * 0.5;
        const oy = (ln.y1 + ln.y2) * 0.5;
        if (Math.hypot(mx - ox, my - oy) <= 8) return true;
      }
      return false;
    };

    const isSpanTileClear = (x, y) => {
      if (!this.inBounds(x, y)) return false;
      if (this.isTileUnlocked && !this.isTileUnlocked(x, y)) return false;
      const t = this.grid[y][x];
      const idx = y * W + x;
      if (!t || t.isIndoors || t.frontierLocked || t.onFire) return false;
      if (t.type === T.WATER || t.type === T.CLIFF || this.isWallTile(t.type) || this.isAnyDoorTile(t.type)) return false;
      if (this.roomGrid && this.roomGrid[idx] > 0) return false;
      if (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) return false;
      if (this.isTileInAnyCivicZone && this.isTileInAnyCivicZone(x, y, 0)) return false;
      if (this.overlapsAnyPlannedProject && this.overlapsAnyPlannedProject(x, y, 1, 1, 0, null, roster)) return false;
      return true;
    };

    const pickOwnerColor = (est) => {
      if (roster && est && est.ownerId > 0) {
        const ow = roster[est.ownerId - 1];
        if (ow) {
          if (ow.clanId > 0 && this.clans) {
            for (let ci = 0; ci < this.clans.length; ci++) {
              if (this.clans[ci] && this.clans[ci].id === ow.clanId && this.clans[ci].color) {
                return this.clans[ci].color;
              }
            }
          }
          if (ow.color) return ow.color;
        }
      }
      return LINEN_PALETTE[this._clutterHash(est.id, day, 71, 19) % LINEN_PALETTE.length];
    };

    for (let ei = 0; ei < this.estates.length; ei++) {
      const est = this.estates[ei];
      if (!est || Sim.isCivicEstate(est) || est.isVacant || est.derelictForSalvage) continue;
      const resInfo = (this.getEstateResidentsInfo && roster) ? this.getEstateResidentsInfo(est.id, roster) : null;
      if (resInfo && resInfo.isAbandoned) continue;
      const bDay = (est.builtDay && est.builtDay > 0) ? est.builtDay : 1;
      const effAge = bDay <= 1 ? day : Math.max(0, day - bDay);
      if (effAge < 15) continue;

      const x0 = Math.max(1, (est.minX | 0));
      const y0 = Math.max(1, (est.minY | 0));
      const x1 = Math.min(W - 2, (est.maxX | 0));
      const y1 = Math.min(H - 2, (est.maxY | 0));
      let best = null;
      let bestScore = -1;

      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const idx = y * W + x;
          if (this.structureEstateGrid[idx] !== est.id) continue;
          const tile = this.grid[y][x];
          if (!tile || !this.isWallTile(tile.type)) continue;
          for (let d = 0; d < dirs.length; d++) {
            const dx = dirs[d][0];
            const dy = dirs[d][1];
            // Check 2-5 tile clear gap (dist = 3..6 steps to anchor wall)
            let spanOk = true;
            for (let s = 1; s <= 6; s++) {
              const nx = x + dx * s;
              const ny = y + dy * s;
              if (!this.inBounds(nx, ny)) { spanOk = false; break; }
              const nt = this.grid[ny][nx];
              const nIdx = ny * W + nx;
              if (s === 1 && !isSpanTileClear(nx, ny)) { spanOk = false; break; }
              if (nt && this.isWallTile(nt.type)) {
                const gap = s - 1;
                if (gap >= 2 && gap <= 5 && spanOk) {
                  const otherId = this.structureEstateGrid[nIdx] || 0;
                  if (otherId > 0 && otherId !== est.id) {
                    const otherEst = this._estateById && this._estateById[otherId];
                    if (otherEst && !Sim.isCivicEstate(otherEst) && !otherEst.isVacant && !otherEst.derelictForSalvage) {
                      const midX = (x + nx) * 0.5;
                      const midY = (y + ny) * 0.5;
                      if (!hasNearbyLine(midX, midY)) {
                        const score = this._clutterHash(est.id, x, y, otherId * 13 + d);
                        if (score > bestScore) {
                          bestScore = score;
                          best = { x1: x, y1: y, x2: nx, y2: ny, gap, estateA: est.id, estateB: otherId, otherEst };
                        }
                      }
                    }
                  }
                }
                break;
              }
              if (s <= 5) {
                if (!isSpanTileClear(nx, ny)) { spanOk = false; break; }
              } else {
                break;
              }
            }
          }
        }
      }

      if (best) {
        const seedBase = this._clutterHash(best.x1, best.y1, best.x2, best.y2);
        const garmentCount = 2 + (seedBase % 3); // 2..4 garments
        const colorA = pickOwnerColor(est);
        const colorB = pickOwnerColor(best.otherEst);
        const garments = [];
        for (let gi = 0; gi < garmentCount; gi++) {
          const t = garmentCount === 1 ? 0.5 : (0.22 + (gi / (garmentCount - 1)) * 0.56);
          const pickC = this._clutterHash(seedBase, gi, 11, 29) % 4;
          const color = pickC === 0 ? colorA : (pickC === 1 ? colorB : LINEN_PALETTE[(seedBase + gi * 3) % LINEN_PALETTE.length]);
          garments.push({
            t: +t.toFixed(3),
            w: 2.2 + ((seedBase >> (gi * 2)) & 1) * 0.8,
            h: 2.6 + ((seedBase >> (gi * 2 + 1)) & 1) * 1.2,
            color
          });
        }
        this.laundryLines.push({
          id: this._nextLaundryLineId++,
          x1: best.x1,
          y1: best.y1,
          x2: best.x2,
          y2: best.y2,
          gap: best.gap,
          estateA: best.estateA,
          estateB: best.estateB,
          phase: +(((seedBase % 628) / 100).toFixed(2)),
          autoClearOnBuild: true,
          garments
        });
        added++;
      }
    }
    return added;
  },

  isRoadTileForIntersection(x, y) {
    if (!this.inBounds(x, y) || !this.grid) return false;
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    if (!T) return false;
    const t = this.grid[y][x];
    if (!t || t.isIndoors || t.frontierLocked) return false;
    const idx = y * this.w + x;
    return Boolean((this.roadGrid && this.roadGrid[idx] > 0) ||
      t.type === T.COBBLE_ROAD ||
      t.type === T.PACKED_ROAD ||
      (t.type === T.DIRT && t.isRoadDirt));
  },

  getRoadIntersectionDegree(x, y) {
    if (!this.isRoadTileForIntersection(x, y)) return 0;
    let deg = 0;
    if (this.isRoadTileForIntersection(x, y - 1)) deg++;
    if (this.isRoadTileForIntersection(x, y + 1)) deg++;
    if (this.isRoadTileForIntersection(x - 1, y)) deg++;
    if (this.isRoadTileForIntersection(x + 1, y)) deg++;
    return deg;
  },

  isRoadIntersection3Or4Way(x, y) {
    return this.getRoadIntersectionDegree(x, y) >= 3;
  },

  pruneOrphanedIntersectionAnchors() {
    if (!this.intersectionAnchors || this.intersectionAnchors.length === 0 || !this.grid) return 0;
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    if (!T) return 0;
    const W = this.w;
    let pruned = 0;
    for (let i = this.intersectionAnchors.length - 1; i >= 0; i--) {
      const a = this.intersectionAnchors[i];
      if (!a || !this.inBounds(a.x, a.y) || !this.inBounds(a.ix, a.iy)) {
        this.intersectionAnchors.splice(i, 1); pruned++; continue;
      }
      const t = this.grid[a.y][a.x];
      const idx = a.y * W + a.x;
      if (!t || t.frontierLocked || t.isIndoors ||
          (t.type !== T.GRASS && t.type !== T.DIRT) ||
          t.playerPropId > 0 ||
          (this.roadGrid && this.roadGrid[idx] > 0) ||
          (this.structureEstateGrid && this.structureEstateGrid[idx] > 0) ||
          !this.isRoadIntersection3Or4Way(a.ix, a.iy)) {
        this.intersectionAnchors.splice(i, 1);
        if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(a.x, a.y, a.x, a.y, true, 2);
        else this.terrainDirtySoft = true;
        pruned++;
      }
    }
    return pruned;
  },

  stepIntersectionAnchors(roster = null) {
    if (!this.grid || !this.roadGrid) return 0;
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    if (!T) return 0;
    if (!this.intersectionAnchors) this.intersectionAnchors = [];
    this.pruneOrphanedIntersectionAnchors();

    const W = this.w;
    const H = this.h;
    const rg = this.roadGrid;
    const props = this.playerProps || null;
    const diagOffsets = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    const cardOffsets = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    let added = 0;

    const hasNearbyAnchor = (cx, cy, ix, iy) => {
      for (let i = 0; i < this.intersectionAnchors.length; i++) {
        const a = this.intersectionAnchors[i];
        if (!a) continue;
        const dx1 = cx - a.x;
        const dy1 = cy - a.y;
        if ((dx1 * dx1 + dy1 * dy1) < 81) return true; // >= 9 tiles spacing
        const dx2 = ix - a.ix;
        const dy2 = iy - a.iy;
        if ((dx2 * dx2 + dy2 * dy2) < 81) return true;
      }
      if (props && props.length > 0) {
        for (let i = 0; i < props.length; i++) {
          const p = props[i];
          if (!p) continue;
          const k = p.kind;
          if (k !== 'carved_lantern' && k !== 'decor_lantern' && k !== 'decor_signpost') continue;
          const px = p.x0 !== undefined ? p.x0 : p.x;
          const py = p.y0 !== undefined ? p.y0 : p.y;
          const dx = ix - px;
          const dy = iy - py;
          if ((dx * dx + dy * dy) <= 9) return true;
        }
      }
      return false;
    };

    for (let y = 2; y < H - 2; y++) {
      const off = y * W;
      for (let x = 2; x < W - 2; x++) {
        const tile = this.grid[y][x];
        if (!tile || tile.frontierLocked || tile.isIndoors) continue;
        if (rg[off + x] === 0 && tile.type !== T.COBBLE_ROAD && tile.type !== T.PACKED_ROAD) continue;
        const deg = this.getRoadIntersectionDegree(x, y);
        if (deg < 3) continue;
        if (hasNearbyAnchor(x, y, x, y)) continue;

        let bestCx = -1;
        let bestCy = -1;
        let bestScore = -1;
        for (let pass = 0; pass < 2; pass++) {
          const list = pass === 0 ? diagOffsets : cardOffsets;
          const priBonus = pass === 0 ? 1000000 : 0;
          for (let oi = 0; oi < list.length; oi++) {
            const cx = x + list[oi][0];
            const cy = y + list[oi][1];
            if (!this.inBounds(cx, cy)) continue;
            if (this.isTileUnlocked && !this.isTileUnlocked(cx, cy)) continue;
            const ct = this.grid[cy][cx];
            if (!ct || ct.frontierLocked) continue;
            if (!this.canPlaceAmbientClutter(cx, cy, roster)) continue;
            if (hasNearbyAnchor(cx, cy, x, y)) continue;
            const sc = priBonus + (this._clutterHash(x, y, cx, cy) % 99999);
            if (sc > bestScore) {
              bestScore = sc;
              bestCx = cx;
              bestCy = cy;
            }
          }
          if (bestCx >= 0) break;
        }

        if (bestCx >= 0) {
          const kind = (deg >= 4)
            ? 'lantern'
            : ((this._clutterHash(x, y, bestCx, 77) % 4) !== 0 ? 'lantern' : 'signpost');
          this.intersectionAnchors.push({
            id: this._nextIntersectionAnchorId++,
            x: bestCx,
            y: bestCy,
            ix: x,
            iy: y,
            kind,
            autoClearOnBuild: true
          });
          if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(bestCx, bestCy, bestCx, bestCy, true, 2);
          else this.terrainDirtySoft = true;
          added++;
        }
      }
    }
    return added;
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
        if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(bestX, bestY, bestX, bestY, true, 1);
        else this.terrainDirtySoft = true;
        usedMask |= (1 << propId);
        existing++;
        changed++;
      }
    }

    if (this.stepBetweenHouseLaundryLines) {
      changed += this.stepBetweenHouseLaundryLines(roster);
    }
    if (this.stepIntersectionAnchors) {
      changed += this.stepIntersectionAnchors(roster);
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
          if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(sx, sy, sx, sy, true, 1);
          else this.terrainDirtySoft = true;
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
          if (slot >= 0) {
            ag[slot] = propId;
            if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(slot % W, (slot / W) | 0, slot % W, (slot / W) | 0, true, 1);
            else this.terrainDirtySoft = true;
            changed++;
          }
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
          if (slot >= 0) {
            ag[slot] = 15;
            if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(slot % W, (slot / W) | 0, slot % W, (slot / W) | 0, true, 1);
            else this.terrainDirtySoft = true;
            changed++;
          }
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
          if (slot >= 0) {
            ag[slot] = 15;
            if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(slot % W, (slot / W) | 0, slot % W, (slot / W) | 0, true, 1);
            else this.terrainDirtySoft = true;
            changed++;
          }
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
          if (bestIdx >= 0) {
            ag[bestIdx] = pid;
            if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(bestIdx % W, (bestIdx / W) | 0, bestIdx % W, (bestIdx / W) | 0, true, 1);
            else this.terrainDirtySoft = true;
            changed++;
          }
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
            if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(sx, sy, sx, sy, true, 1);
            else this.terrainDirtySoft = true;
            changed++;
          }
        }
      }
    }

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
    } else if (tp === T.GUILD_DESK) {
      const sec = tile.guildSector || '';
      structureLabel = sec === 'industry'
        ? "Foreman's Drafting Desk"
        : (sec === 'food'
          ? "Quartermaster's Ledger Desk"
          : (sec === 'security'
            ? "Watch Captain's Dispatch Desk"
            : (sec === 'culture'
              ? "Ringleader's Stage Desk"
              : 'Guildhall Sector Desk')));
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
        : ((est && est.isGuildhall)
          ? 'Grand Guildhall Floor'
          : (tp === T.STONE_FLOOR
            ? 'Manor Flagstone Floor'
            : (tp === T.WOOD_FLOOR ? `Timber Cabin Floor (${integPct}% Integrity)` : 'Enclosed Cabin Floor')));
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
          : (rRole === 'guildhall'
            ? 'Sector Offices'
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
                    : (rRole === 'larder' ? 'Pantry Annex' : 'Main Hearth Hall'))))))));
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
        if (this.isTileInActiveCivicProject && this.isTileInActiveCivicProject(x, y, 0)) continue;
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
    if (!proj.isDemolition) {
      const overlapsRect = (r) => Boolean(r && !(proj.x0 + proj.w - 1 < r.x0 || proj.x0 > r.x0 + r.w - 1 || proj.y0 + proj.h - 1 < r.y0 || proj.y0 > r.y0 + r.h - 1));
      if (overlapsRect(this.gaolProject) || overlapsRect(this.tavernProject) ||
          overlapsRect(this.mootHallProject) || overlapsRect(this.boardingHallProject)) {
        return null;
      }
    }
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
    if (est.isGaol || est.isMootHall || est.isGuildhall || est.isTavern) return true;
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
              if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x, y, x, y, false, 2);
              else this.terrainDirty = true;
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
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(x0, y0, x0 + 2, y0 + 2, false, 3);
    else this.terrainDirty = true;
    return true;
  },

  // v2.9.6a: Zero-alloc Chebyshev neighbor check for interior prop spacing (e.g., strict hearth-to-bed gap)
  hasTileTypeWithinChebyshev(x, y, tileType, rad = 1) {
    if (!tileType || !this.grid) return false;
    const minY = Math.max(0, y - rad);
    const maxY = Math.min(this.h - 1, y + rad);
    const minX = Math.max(0, x - rad);
    const maxX = Math.min(this.w - 1, x + rad);
    for (let ny = minY; ny <= maxY; ny++) {
      const row = this.grid[ny];
      if (!row) continue;
      for (let nx = minX; nx <= maxX; nx++) {
        if (nx === x && ny === y) continue;
        const nt = row[nx];
        if (nt && nt.type === tileType) return true;
      }
    }
    return false;
  },

  // v2.9.6a: Zero-alloc interior spread score across all 4 walls (eliminates North-wall / top-left clustering)
  getRoomFurnitureSpreadScore(roomId, x, y) {
    const rm = this.getRoomById ? this.getRoomById(roomId) : null;
    if (!rm || !this.grid) return 0;
    const T = Sim.CONFIG.TILES;
    let furnCount = 0;
    let minFurnDist = 99;
    let occWalls = 0; // bitmask: 1=N, 2=S, 4=W, 8=E
    const getWallMask = (tx, ty) => {
      let m = 0;
      if (ty > 0 && this.isWallTile(this.grid[ty - 1][tx].type)) m |= 1;
      if (ty + 1 < this.h && this.isWallTile(this.grid[ty + 1][tx].type)) m |= 2;
      if (tx > 0 && this.isWallTile(this.grid[ty][tx - 1].type)) m |= 4;
      if (tx + 1 < this.w && this.isWallTile(this.grid[ty][tx + 1].type)) m |= 8;
      return m;
    };
    for (let ry = rm.minY; ry <= rm.maxY; ry++) {
      const row = this.grid[ry];
      if (!row) continue;
      for (let rx = rm.minX; rx <= rm.maxX; rx++) {
        if (rx === x && ry === y) continue;
        const t = row[rx];
        if (!t || !t.isIndoors || t.roomId !== rm.id || !t.type) continue;
        const isFurn = t.type === T.HEARTH || t.type === T.BED || t.type.isStorage ||
          (this.isSpecialistPropTile && this.isSpecialistPropTile(t.type));
        if (!isFurn) continue;
        furnCount++;
        const d = Math.abs(rx - x) + Math.abs(ry - y);
        if (d < minFurnDist) minFurnDist = d;
        occWalls |= getWallMask(rx, ry);
      }
    }
    const candWalls = getWallMask(x, y);
    let score = 0;
    if (furnCount > 0) {
      score += Math.min(6, minFurnDist) * 4.5;
      if (candWalls !== 0 && (candWalls & occWalls) !== 0 && (candWalls & ~occWalls) === 0) {
        score -= 8;
      }
    }
    // Deterministic spatial tie-breaker (zero Math.random()) prevents North-wall / top-left scan bias
    score += ((((rm.id * 374761393) ^ (x * 668265263) ^ (y * 2147483647)) >>> 0) % 16) * 0.25;
    return score;
  },

  // v2.9.6a: Wall-locked bed orientation ('N'|'S' vertical, 'E'|'W' horizontal) matching adjacent bed axis
  resolveBedOrientation(x, y) {
    if (!this.inBounds(x, y)) return 'N';
    const T = Sim.CONFIG.TILES;
    const wN = y > 0 && this.isWallTile(this.grid[y - 1][x].type);
    const wS = y + 1 < this.h && this.isWallTile(this.grid[y + 1][x].type);
    const wW = x > 0 && this.isWallTile(this.grid[y][x - 1].type);
    const wE = x + 1 < this.w && this.isWallTile(this.grid[y][x + 1].type);
    const tMask = (wN ? 1 : 0) | (wS ? 2 : 0) | (wW ? 4 : 0) | (wE ? 8 : 0);

    // Match an orthogonally adjacent bed's orientation if it aligns with a wall we touch
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (let k = 0; k < 4; k++) {
      const nx = x + dirs[k][0];
      const ny = y + dirs[k][1];
      if (!this.inBounds(nx, ny)) continue;
      const nt = this.grid[ny][nx];
      if (nt && nt.type === T.BED && nt.bedOrient) {
        const bo = nt.bedOrient;
        if ((bo === 'N' && (tMask & 1)) || (bo === 'S' && (tMask & 2)) ||
            (bo === 'W' && (tMask & 4)) || (bo === 'E' && (tMask & 8))) {
          return bo;
        }
      }
    }

    if ((wN || wS) && !(wE || wW)) return wN ? 'N' : 'S';
    if ((wE || wW) && !(wN || wS)) return wW ? 'W' : 'E';

    const t = this.grid[y][x];
    const rm = (t && t.roomId > 0 && this.getRoomById) ? this.getRoomById(t.roomId) : null;
    if (rm) {
      // Corner bed: match any existing bed in the room if its axis matches one of our walls
      for (let ry = rm.minY; ry <= rm.maxY; ry++) {
        for (let rx = rm.minX; rx <= rm.maxX; rx++) {
          if (rx === x && ry === y) continue;
          const ot = this.grid[ry] && this.grid[ry][rx];
          if (ot && ot.type === T.BED && ot.bedOrient) {
            const oVert = ot.bedOrient === 'N' || ot.bedOrient === 'S';
            if (oVert && (wN || wS)) return wN ? 'N' : 'S';
            if (!oVert && (wW || wE)) return wW ? 'W' : 'E';
          }
        }
      }
      if ((rm.maxX - rm.minX) >= (rm.maxY - rm.minY)) {
        if (wN || wS) return wN ? 'N' : 'S';
      } else {
        if (wW || wE) return wW ? 'W' : 'E';
      }
    }
    if (wN) return 'N';
    if (wS) return 'S';
    if (wW) return 'W';
    if (wE) return 'E';
    return 'N';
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
        if (t.type === T.BED) { existingBeds++; bedCoords.push([x, y, t.bedOrient || this.resolveBedOrientation(x, y)]); }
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
          // v2.9.6a: Strict minimum 1-tile orthogonal/diagonal gap (Chebyshev >= 2) from any Hearth
          if (this.hasTileTypeWithinChebyshev(x, y, T.HEARTH, 1)) continue;
          const adjWalls = this.countAdjacentWalls ? this.countAdjacentWalls(x, y) : 0;
          let sc = (adjWalls >= 1 ? 14 : -10) + (adjWalls >= 2 ? 4 : 0) + this.getRoomFurnitureSpreadScore(rm.id, x, y);
          if (rm.doorX >= 0 && rm.doorY >= 0) {
            sc += Math.min(8, Math.abs(x - rm.doorX) + Math.abs(y - rm.doorY));
          }
          // Match orientation & leave clean 1-tile gap when placing a 2nd bed in the same room
          if (bedCoords.length > 0) {
            const candOrient = this.resolveBedOrientation(x, y);
            const candVert = (candOrient === 'N' || candOrient === 'S');
            for (let bi = 0; bi < bedCoords.length; bi++) {
              const ex = bedCoords[bi][0];
              const ey = bedCoords[bi][1];
              const eVert = (bedCoords[bi][2] === 'N' || bedCoords[bi][2] === 'S');
              const bd = Math.abs(ex - x) + Math.abs(ey - y);
              const sameAxis = candVert === eVert;
              if (bd === 2 && sameAxis && (ex === x || ey === y)) sc += 14;
              else if (bd === 1 && sameAxis) sc += 2;
              else if (bd === 1 && !sameAxis) sc -= 24;
            }
          }
          if (sc > bestScore) { bestScore = sc; bx = x; by = y; }
        }
      }
      if (bx < 0) break;
      this.setTile(bx, by, T.BED, null, ownerNpc, true);
      const nt = this.grid[by][bx];
      nt.isIndoors = true;
      nt.roomId = rm.id;
      nt.bedOrient = this.resolveBedOrientation(bx, by);
      if (ownerNpc && (!this.inBounds(ownerNpc.bedX, ownerNpc.bedY) || this.grid[ownerNpc.bedY][ownerNpc.bedX].type !== T.BED)) {
        nt.bedOwnerId = ownerNpc.id;
        ownerNpc.bedX = bx;
        ownerNpc.bedY = by;
      }
      bedCoords.push([bx, by, nt.bedOrient]);
      existingBeds++;
      plainFloors--;
      placed++;
      if (this.stats) this.stats.bedsBuilt = (this.stats.bedsBuilt || 0) + 1;
      if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(bx, by, bx, by, false, 2);
      else this.terrainDirty = true;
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

  // v3.0.0: Decoupled construction job queue (non-Masons commission, Commonfolk haul, Masons build)
  registerConstructionJob(ownerNpc, project, log = null) {
    if (!project || (ownerNpc && ownerNpc.isExiled)) return null;
    if (!Array.isArray(this.constructionJobs)) this.constructionJobs = [];
    for (let i = 0; i < this.constructionJobs.length; i++) {
      const existing = this.constructionJobs[i];
      if (!existing) continue;
      if (existing === project ||
          (existing.x0 === project.x0 && existing.y0 === project.y0 && existing.w === project.w && existing.h === project.h) ||
          (ownerNpc && existing.ownerId === ownerNpc.id)) {
        if (ownerNpc && !existing.ownerId) {
          existing.ownerId = ownerNpc.id;
          existing.ownerName = ownerNpc.name;
        }
        return existing;
      }
    }
    project.jobId = project.jobId > 0 ? project.jobId : (this._nextConstructionJobId = (this._nextConstructionJobId || 1) + 1) - 1;
    project.ownerId = ownerNpc ? ownerNpc.id : (project.ownerId || 0);
    project.ownerName = ownerNpc ? ownerNpc.name : (project.ownerName || '');
    project.stagedWood = Math.max(0, project.stagedWood | 0);
    project.stagedStone = Math.max(0, project.stagedStone | 0);
    project.stakedTick = project.stakedTick !== undefined ? project.stakedTick : this.tickCount;
    project.lastProgressTick = project.lastProgressTick !== undefined ? project.lastProgressTick : this.tickCount;
    this.constructionJobs.push(project);
    if (this.ensureMasonAvailable) this.ensureMasonAvailable(this._npcsRef, log);
    return project;
  },

  removeConstructionJob(projectOrId) {
    if (!Array.isArray(this.constructionJobs) || !projectOrId) return false;
    const isNum = typeof projectOrId === 'number';
    for (let i = this.constructionJobs.length - 1; i >= 0; i--) {
      const j = this.constructionJobs[i];
      if (!j) { this.constructionJobs.splice(i, 1); continue; }
      const match = isNum
        ? (j.jobId === projectOrId)
        : (j === projectOrId ||
           (projectOrId.jobId > 0 && j.jobId === projectOrId.jobId) ||
           (j.x0 === projectOrId.x0 && j.y0 === projectOrId.y0 && j.w === projectOrId.w && j.h === projectOrId.h));
      if (match) {
        this.constructionJobs.splice(i, 1);
        return true;
      }
    }
    return false;
  },

  pruneConstructionJobs(npcs = null) {
    if (!Array.isArray(this.constructionJobs) || this.constructionJobs.length === 0) return;
    const roster = npcs || this._npcsRef || [];
    const T = Sim.CONFIG.TILES;
    const tpd = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const sameProj = (a, b) => Boolean(a && b && (a === b || (a.jobId > 0 && a.jobId === b.jobId) || (a.x0 === b.x0 && a.y0 === b.y0 && a.w === b.w && a.h === b.h)));
    const seenOwner = Object.create(null);

    for (let i = this.constructionJobs.length - 1; i >= 0; i--) {
      const j = this.constructionJobs[i];
      if (!j || !this.inBounds(j.x0, j.y0) || !this.inBounds(j.x0 + j.w - 1, j.y0 + j.h - 1)) {
        this.constructionJobs.splice(i, 1);
        continue;
      }
      // Already enclosed (non-repair)
      const inTile = this.grid[j.y0 + 1] && this.grid[j.y0 + 1][j.x0 + 1];
      if (!j.isRepair && !j.isAnnex && inTile && inTile.isIndoors && inTile.roomId > 0) {
        this.constructionJobs.splice(i, 1);
        continue;
      }
      // Owner already has a completed home (non-annex/non-repair)
      const ow = (j.ownerId > 0 && roster[j.ownerId - 1]) ? roster[j.ownerId - 1] : null;
      if (ow && ow.alive && !ow.isExiled && !ow.isOffMap && !j.isAnnex && !j.isRepair && ow.homeRoomId > 0) {
        this.constructionJobs.splice(i, 1);
        continue;
      }
      // Check if any living non-exiled NPC actively references this job as homeProject
      let hasActiveRef = false;
      if (roster.length > 0) {
        for (let r = 0; r < roster.length; r++) {
          const n = roster[r];
          if (n && n.alive && !n.isExiled && !n.isOffMap && sameProj(n.homeProject, j)) {
            if (!j.ownerId) { j.ownerId = n.id; j.ownerName = n.name; }
            hasActiveRef = true;
            break;
          }
        }
      }
      // Deduplicate by ownerId (keep only the job matching owner.homeProject when multiple exist, e.g., pre-hotfix autosaves)
      let isDupForOwner = false;
      if (j.ownerId > 0) {
        if (seenOwner[j.ownerId]) {
          isDupForOwner = true;
        } else if (hasActiveRef || !ow || !ow.alive || ow.isExiled || ow.isOffMap || !ow.homeProject) {
          if (hasActiveRef) seenOwner[j.ownerId] = 1;
        } else {
          // Owner points to a different homeProject -> this entry is an orphaned duplicate
          isDupForOwner = true;
        }
      }
      const idle = this.tickCount - (j.lastProgressTick !== undefined ? j.lastProgressTick : (j.stakedTick || this.tickCount));
      let builtWalls = 0;
      for (let py = j.y0; py < j.y0 + j.h; py++) {
        for (let px = j.x0; px < j.x0 + j.w; px++) {
          if (px !== j.x0 && px !== j.x0 + j.w - 1 && py !== j.y0 && py !== j.y0 + j.h - 1) continue;
          const tp = this.grid[py][px].type;
          if (tp === T.WOOD_WALL || tp === T.STONE_WALL || tp === T.ASHLAR_WALL || tp === T.HARDWOOD_WALL || Sim.isAnyDoorTile(tp)) {
            builtWalls++;
          }
        }
      }
      const orphaned = (!hasActiveRef && roster.length > 0);
      if (isDupForOwner || orphaned || (builtWalls === 0 && idle > tpd * 6) || (builtWalls > 0 && idle > tpd * 8)) {
        if (builtWalls > 0 && this.registerAbandonedSite) {
          this.registerAbandonedSite(j, j.ownerId || 0, 'stalled', roster);
        }
        this.constructionJobs.splice(i, 1);
      }
    }
  },

  countSiteRemainingMaterials(site, isCivic = false) {
    const out = this._matNeedScratch || (this._matNeedScratch = { wood: 0, stone: 0 });
    out.wood = 0;
    out.stone = 0;
    if (!site || !this.inBounds(site.x0, site.y0) || !this.inBounds(site.x0 + site.w - 1, site.y0 + site.h - 1)) return out;
    const T = Sim.CONFIG.TILES;
    const wantStone = isCivic ? (site !== this.boardingHallProject) : Boolean(site.useStone);
    for (let py = site.y0; py < site.y0 + site.h; py++) {
      for (let px = site.x0; px < site.x0 + site.w; px++) {
        const onPerim = px === site.x0 || px === site.x0 + site.w - 1 || py === site.y0 || py === site.y0 + site.h - 1;
        const tp = this.grid[py][px].type;
        if (onPerim) {
          const isDoorSpot = (px === site.doorX && py === site.doorY) || (site.doorX2 > 0 && px === site.doorX2 && py === site.doorY);
          if (isDoorSpot) {
            if (!Sim.isAnyDoorTile(tp)) out.wood++;
          } else if (wantStone) {
            if (tp !== T.STONE_WALL && tp !== T.ASHLAR_WALL && tp !== T.HARDWOOD_WALL && !Sim.isAnyDoorTile(tp)) out.stone++;
          } else {
            if (tp !== T.WOOD_WALL && tp !== T.STONE_WALL && tp !== T.ASHLAR_WALL && tp !== T.HARDWOOD_WALL && !Sim.isAnyDoorTile(tp)) out.wood++;
          }
        } else if (isCivic && tp !== T.STONE_FLOOR && tp !== T.WOOD_FLOOR && tp !== T.HALL_CARPET &&
                   tp !== T.COUNCIL_DAIS && tp !== T.BALLOT_URN && tp !== T.MOOT_BENCH && tp !== T.STONE_BRAZIER &&
                   tp !== T.HEARTH && tp !== T.LOFT_STAIRS && !this.grid[py][px].playerPropId) {
          if (wantStone) out.stone++;
          else out.wood++;
        }
      }
    }
    return out;
  },

  // v3.4.2: Cap non-exiled residential estate sprawl to keep estates within commute & A* budget range
  isWithinResidentialSprawlCap(x, y, maxDist = 0) {
    const cap = maxDist > 0 ? maxDist : ((Sim.CONFIG && Sim.CONFIG.MAX_RESIDENTIAL_SPRAWL_RADIUS) || 75);
    const center = this.getVillageCenter
      ? this.getVillageCenter()
      : {
          x: (this.spawnAnchorX !== undefined && this.spawnAnchorX >= 0) ? this.spawnAnchorX : (this.w >> 1),
          y: (this.spawnAnchorY !== undefined && this.spawnAnchorY >= 0) ? this.spawnAnchorY : (this.h >> 1)
        };
    return (Math.abs(x - center.x) + Math.abs(y - center.y)) <= cap;
  },

  // Enforce north-wall, south-facing indoor fireplace placement with walkable front clearance
  isValidNorthWallHearthSpot(x, y, allowRelocatable = false) {
    if (!this.inBounds(x, y) || y <= 0 || y + 1 >= this.h) return false;
    const T = Sim.CONFIG.TILES;
    const t = this.grid[y][x];
    if (!t || !t.isIndoors || t.roomId <= 0 || t.onFire) return false;
    const nt = this.grid[y - 1][x];
    if (!nt || !Sim.isSolidWallTile(nt.type) || Sim.isAnyDoorTile(nt.type)) return false;
    if (Sim.isAnyDoorTile(t.type) || (this.isAdjacentToAnyDoor && this.isAdjacentToAnyDoor(x, y))) return false;
    const st = this.grid[y + 1][x];
    if (!st || !st.isIndoors || st.roomId !== t.roomId || !st.type.walkable ||
        Sim.isAnyDoorTile(st.type) || st.type === T.BED || st.onFire) {
      return false;
    }
    if (t.type === T.BED || (this.hasTileTypeWithinChebyshev && this.hasTileTypeWithinChebyshev(x, y, T.BED, 1))) {
      return false;
    }
    const tp = t.type;
    if (tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR || tp === T.DIRT || tp === T.GRASS || tp === T.ASH) {
      return true;
    }
    if (allowRelocatable && (tp === T.WOOD_CRATE || tp === T.DRYING_RACK || tp === T.STONE_GRANARY)) {
      return true;
    }
    return false;
  },

  findBestNorthWallHearthSlot(roomOrEst, opts = null) {
    if (!roomOrEst) return null;
    const T = Sim.CONFIG.TILES;
    const rm = (roomOrEst.minX !== undefined && roomOrEst.roomIds === undefined)
      ? roomOrEst
      : (this.getRoomById ? this.getRoomById(roomOrEst.hearthRoomId || (roomOrEst.roomIds && roomOrEst.roomIds[0])) : null);
    if (!rm) return null;
    const isBlocked = (opts && typeof opts.isBlocked === 'function') ? opts.isBlocked : null;
    const allowRelocate = Boolean(opts && opts.allowRelocateProp);

    const scoreCandidate = (x, y) => {
      const extNorth = (y < 2 || !this.grid[y - 2][x].isIndoors) ? 14 : 0;
      const nonCorner = (x > rm.minX && x < rm.maxX) ? 6 : 0;
      const centerSc = 100 - Math.abs(x - rm.cx) * 6;
      const spread = this.getRoomFurnitureSpreadScore ? this.getRoomFurnitureSpreadScore(rm.id, x, y) : 0;
      return centerSc + extNorth + nonCorner + spread;
    };

    // Pass 1: open interior floor directly south of a solid north wall
    let best = null;
    let bestScore = -1e9;
    for (let y = rm.minY; y <= rm.maxY; y++) {
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const t = this.grid[y] && this.grid[y][x];
        if (!t || !t.isIndoors || t.roomId !== rm.id) continue;
        if (!this.isValidNorthWallHearthSpot(x, y, false)) continue;
        if (isBlocked && isBlocked(x, y)) continue;
        const sc = scoreCandidate(x, y);
        if (sc > bestScore) {
          bestScore = sc;
          best = { x, y, relocateTo: null };
        }
      }
    }
    if (best || !allowRelocate) return best;

    // Pass 2: relocate non-structural furniture (crate/rack/granary) so fireplace gets north-wall priority
    for (let y = rm.minY; y <= rm.maxY; y++) {
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const t = this.grid[y] && this.grid[y][x];
        if (!t || !t.isIndoors || t.roomId !== rm.id) continue;
        if (!this.isValidNorthWallHearthSpot(x, y, true)) continue;
        if (isBlocked && isBlocked(x, y)) continue;
        const tp = t.type;
        if (tp !== T.WOOD_CRATE && tp !== T.DRYING_RACK && tp !== T.STONE_GRANARY) continue;

        let relBest = null;
        let relBestSc = -1e9;
        for (let ry = rm.minY; ry <= rm.maxY; ry++) {
          for (let rx = rm.minX; rx <= rm.maxX; rx++) {
            if ((rx === x && ry === y) || (rx === x && ry === y + 1)) continue;
            const rt = this.grid[ry] && this.grid[ry][rx];
            if (!rt || !rt.isIndoors || rt.roomId !== rm.id || rt.onFire) continue;
            const rtp = rt.type;
            if (rtp !== T.WOOD_FLOOR && rtp !== T.STONE_FLOOR && rtp !== T.DIRT && rtp !== T.GRASS && rtp !== T.ASH) continue;
            if (this.isAdjacentToAnyDoor && this.isAdjacentToAnyDoor(rx, ry)) continue;
            if (isBlocked && isBlocked(rx, ry)) continue;
            const distFromHearth = Math.abs(rx - x) + Math.abs(ry - y);
            const rSc = (distFromHearth >= 2 ? 12 : 0) + (this.countAdjacentWalls ? this.countAdjacentWalls(rx, ry) * 4 : 0);
            if (rSc > relBestSc) {
              relBestSc = rSc;
              relBest = { x: rx, y: ry };
            }
          }
        }
        if (!relBest) continue;
        const sc = scoreCandidate(x, y);
        if (sc > bestScore) {
          bestScore = sc;
          best = { x, y, relocateTo: relBest };
        }
      }
    }
    return best;
  },

  relocateIndoorPropTile(fromX, fromY, toX, toY) {
    if (!this.inBounds(fromX, fromY) || !this.inBounds(toX, toY)) return false;
    const T = Sim.CONFIG.TILES;
    const src = this.grid[fromY][fromX];
    const dst = this.grid[toY][toX];
    if (!src || !dst) return false;
    const tp = src.type;
    if (tp !== T.WOOD_CRATE && tp !== T.DRYING_RACK && tp !== T.STONE_GRANARY) return false;

    const rmId = src.roomId;
    const est = (rmId > 0 && this.getEstateByRoomId) ? this.getEstateByRoomId(rmId) : null;
    const restoreFloor = (est && (est.isStoneManor || est.isAllStone || est.isGaol || est.isMootHall || est.isGuildhall)) ? T.STONE_FLOOR : T.WOOD_FLOOR;
    const savedStorage = src.storage || null;

    this.setTile(toX, toY, tp, null, null, true);
    const newDst = this.grid[toY][toX];
    newDst.isIndoors = true;
    newDst.roomId = rmId;
    if (savedStorage) newDst.storage = savedStorage;

    this.setTile(fromX, fromY, restoreFloor, null, null, true);
    const newSrc = this.grid[fromY][fromX];
    newSrc.isIndoors = true;
    newSrc.roomId = rmId;
    if (this.markTerrainDirtyRect) this.markTerrainDirtyRect(fromX, fromY, toX, toY, false, 2);
    else this.terrainDirty = true;
    this.lightDirty = true;
    return true;
  },

  // Non-destructive reconciliation for existing saves: move misaligned indoor hearths onto a valid solid north wall
  reconcileNorthWallHearths(npcs = null) {
    const T = Sim.CONFIG.TILES;
    const toCheck = [];
    for (let y = 0; y < this.h; y++) {
      const row = this.grid[y];
      for (let x = 0; x < this.w; x++) {
        const t = row[x];
        if (!t || t.type !== T.HEARTH || !t.isIndoors || t.roomId <= 0) continue;
        const northSolid = y > 0 && Sim.isSolidWallTile(this.grid[y - 1][x].type) && !Sim.isAnyDoorTile(this.grid[y - 1][x].type);
        if (!northSolid) toCheck.push({ x, y, roomId: t.roomId });
      }
    }
    if (toCheck.length === 0) return 0;

    const isBlocked = (npcs && npcs.length > 0)
      ? (tx, ty) => {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (o && o.alive && !o.isOffMap && o.x === tx && o.y === ty) return true;
          }
          return false;
        }
      : null;

    let moved = 0;
    for (let i = 0; i < toCheck.length; i++) {
      const hInfo = toCheck[i];
      const ht = this.grid[hInfo.y][hInfo.x];
      if (!ht || ht.type !== T.HEARTH) continue;
      const rm = this.getRoomById ? this.getRoomById(hInfo.roomId) : null;
      if (!rm) continue;
      let slot = this.findBestNorthWallHearthSlot(rm, { allowRelocateProp: true, isBlocked });
      if (!slot) {
        const est = this.getEstateByRoomId ? this.getEstateByRoomId(hInfo.roomId) : null;
        if (est && est.roomIds) {
          for (let ri = 0; ri < est.roomIds.length; ri++) {
            const altRm = this.getRoomById(est.roomIds[ri]);
            if (!altRm || altRm.id === rm.id) continue;
            slot = this.findBestNorthWallHearthSlot(altRm, { allowRelocateProp: true, isBlocked });
            if (slot) break;
          }
        }
      }
      if (!slot) continue; // Non-destructive: leave legacy hearth untouched if no valid north-wall tile exists

      if (slot.relocateTo) {
        this.relocateIndoorPropTile(slot.x, slot.y, slot.relocateTo.x, slot.relocateTo.y);
      }

      const oldFuel = ht.fuel;
      const oldTemp = ht.temp;
      const oldIntegrity = ht.integrity;
      const targetRmId = this.grid[slot.y][slot.x].roomId;
      const est = this.getEstateByRoomId ? this.getEstateByRoomId(targetRmId) : null;
      const floorDef = (est && (est.isStoneManor || est.isAllStone || est.isGaol || est.isMootHall || est.isGuildhall)) ? T.STONE_FLOOR : T.WOOD_FLOOR;

      this.setTile(slot.x, slot.y, T.HEARTH, null, null, true);
      const nh = this.grid[slot.y][slot.x];
      nh.isIndoors = true;
      nh.roomId = targetRmId;
      nh.fuel = oldFuel;
      nh.temp = oldTemp;
      nh.integrity = oldIntegrity;

      this.setTile(hInfo.x, hInfo.y, floorDef, null, null, true);
      const ofl = this.grid[hInfo.y][hInfo.x];
      ofl.isIndoors = true;
      ofl.roomId = hInfo.roomId;

      if (this.tavern && this.tavern.hearthX === hInfo.x && this.tavern.hearthY === hInfo.y) {
        this.tavern.hearthX = slot.x;
        this.tavern.hearthY = slot.y;
      }
      if (this.boardingHalls) {
        for (let bi = 0; bi < this.boardingHalls.length; bi++) {
          const bh = this.boardingHalls[bi];
          if (bh && bh.hearthX === hInfo.x && bh.hearthY === hInfo.y) {
            bh.hearthX = slot.x;
            bh.hearthY = slot.y;
          }
        }
      }
      moved++;
    }

    if (moved > 0) {
      this.recalculateRooms();
      this.terrainDirty = true;
      this.lightDirty = true;
    }
    return moved;
  }
  });
})();
