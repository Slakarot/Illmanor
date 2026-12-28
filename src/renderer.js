// src/renderer.js — Canvas 2D World, Multi-Room Estates, Entities, Lighting, Particles & Overlays
window.Sim = window.Sim || {};

(() => {
  Sim.initRenderer = function initRenderer(App) {
    const {
      cfg, canvas, ctx, PIN_PALETTE, PING_COLORS,
      MAX_DEATH_MARKERS, deathMarkers, MAX_PINGS, pings,
      MAX_EUREKA_RINGS, eurekaRings, MAX_PARTICLES, particles,
      S0, ATLAS_ROW, PROP_COL, atlasCanvas, SNOW_LUT_BASE, SNOW_LUT_HI, SNOW_LUT_SHAD,
      snowAtlasCanvas, W_TREE_CELL, winterTreeCanvas, terrainCacheCanvas, tctx,
      AUTUMN_LEAF_COLORS, lightCanvas, lightCtx, cutoutGlowSprite, warmGlowSprite, wildfireGlowSprite,
      amberLanternGlowSprite, goldenTorchGlowSprite,
      MAX_LIGHTS, _lightX, _lightY, _lightR, _lightKind, _occupiedRooms,
      tileHash, ensureSeasonalAtlas
    } = App;

    let deathMarkerHead = 0;
    let pingHead = 0;
    let eurekaRingHead = 0;
    let particleHead = 0;

    // v2.4.0c / v2.8.7b: Warm muted medieval tapestry palette tables (zero per-tile/per-frame allocations)
    const BEDCHAMBER_RUG_OUTER = ['#4a1f22', '#213042', '#54421d', '#233627', '#362233'];
    const BEDCHAMBER_RUG_INNER = ['#6e2c2c', '#2e4259', '#7a622c', '#344d38', '#4e334a'];
    const BEDCHAMBER_RUG_TRIM  = ['#9e7366', '#778b9c', '#ad9763', '#738c72', '#8c7288'];
    const BEDCHAMBER_RUG_WEAVE_HI = 'rgba(226, 210, 182, 0.08)';
    const BEDCHAMBER_RUG_WEAVE_LO = 'rgba(16, 10, 8, 0.14)';
    const BEDCHAMBER_RUG_FRINGE   = 'rgba(205, 190, 162, 0.36)';

    // v2.8.7b: Pure zero-allocation bedchamber rug eligibility & cardinal auto-join helpers
    function isBedchamberRugTile(world, x, y, rmObj = null) {
      if (!world || !world.grid || !world.inBounds(x, y)) return false;
      const tile = world.grid[y][x];
      if (!tile || !tile.isIndoors || tile.roomId <= 0) return false;
      const rm = rmObj || (world.rooms && world.rooms[tile.roomId - 1]);
      if (!rm || tile.roomId !== rm.id) return false;
      const role = (world.getRoomRole && world.getRoomRole(rm.id)) || rm.role || '';
      if (role !== 'bedchamber') return false;
      const T = cfg.TILES;
      const tp = tile.type;
      if (!tp || tp === T.BED || tp.isStorage || Sim.isAnyDoorTile(tp) || Sim.isWallTile(tp)) return false;
      if (Math.abs(x - rm.cx) <= 1 && y === rm.cy) return true;
      const H = world.h;
      const W = world.w;
      for (let dyB = -1; dyB <= 1; dyB++) {
        const nyB = y + dyB;
        if (nyB < 0 || nyB >= H) continue;
        const rowB = world.grid[nyB];
        for (let dxB = -1; dxB <= 1; dxB++) {
          if (dxB === 0 && dyB === 0) continue;
          const nxB = x + dxB;
          if (nxB < 0 || nxB >= W) continue;
          const ntB = rowB[nxB];
          if (ntB && ntB.roomId === rm.id && ntB.type === T.BED) return true;
        }
      }
      return false;
    }

    function getRugNeighborMask(world, x, y, rmObj = null) {
      if (!world || !world.grid || !world.inBounds(x, y)) return 0;
      const tile = world.grid[y][x];
      const rm = rmObj || (tile && tile.roomId > 0 && world.rooms ? world.rooms[tile.roomId - 1] : null);
      if (!rm) return 0;
      let mask = 0;
      if (isBedchamberRugTile(world, x, y - 1, rm)) mask |= 1; // N
      if (isBedchamberRugTile(world, x + 1, y, rm)) mask |= 2; // E
      if (isBedchamberRugTile(world, x, y + 1, rm)) mask |= 4; // S
      if (isBedchamberRugTile(world, x - 1, y, rm)) mask |= 8; // W
      return mask;
    }

    function drawSeamlessBedchamberRug(targetCtx, px, py, S, rIdx, mask) {
      const hasN = (mask & 1) !== 0;
      const hasE = (mask & 2) !== 0;
      const hasS = (mask & 4) !== 0;
      const hasW = (mask & 8) !== 0;
      const xL = hasW ? 0 : 2;
      const xR = hasE ? S : (S - 2);
      const yT = hasN ? 0 : 2;
      const yB = hasS ? S : (S - 2);
      const ixL = hasW ? 0 : 3;
      const ixR = hasE ? S : (S - 3);
      const iyT = hasN ? 0 : 3;
      const iyB = hasS ? S : (S - 3);
      const paletteIdx = ((rIdx | 0) % BEDCHAMBER_RUG_INNER.length + BEDCHAMBER_RUG_INNER.length) % BEDCHAMBER_RUG_INNER.length;

      // Ground contact shadow strictly on exposed outer S/E edges
      targetCtx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      if (!hasS) targetCtx.fillRect(px + xL, py + yB, xR - xL, 1);
      if (!hasE) targetCtx.fillRect(px + xR, py + yT, 1, yB - yT);

      // Outer hem + seamless inner carpet body merged cleanly across shared edges
      targetCtx.fillStyle = BEDCHAMBER_RUG_OUTER[paletteIdx];
      targetCtx.fillRect(px + xL, py + yT, xR - xL, yB - yT);
      targetCtx.fillStyle = BEDCHAMBER_RUG_INNER[paletteIdx];
      targetCtx.fillRect(px + ixL, py + iyT, ixR - ixL, iyB - iyT);

      // Subtle low-alpha woven fabric cross-hatch & diamond motif so large rugs read as tapestry
      const iw = ixR - ixL;
      const ih = iyB - iyT;
      if (iw > 0 && ih > 0) {
        targetCtx.fillStyle = BEDCHAMBER_RUG_WEAVE_LO;
        for (let wy = iyT + 2; wy < iyB; wy += 4) {
          targetCtx.fillRect(px + ixL, py + wy, iw, 1);
        }
        for (let wx = ixL + 2; wx < ixR; wx += 4) {
          targetCtx.fillRect(px + wx, py + iyT, 1, ih);
        }
        targetCtx.fillStyle = BEDCHAMBER_RUG_WEAVE_HI;
        targetCtx.fillRect(px + 7, py + 5, 2, 1);
        targetCtx.fillRect(px + 6, py + 6, 4, 1);
        targetCtx.fillRect(px + 7, py + 7, 2, 1);
        targetCtx.fillRect(px + 7, py + 9, 2, 1);
        targetCtx.fillRect(px + 6, py + 10, 4, 1);
        targetCtx.fillRect(px + 7, py + 11, 2, 1);
      }

      // Desaturated woven decorative border trim strictly along outer (unconnected) edges
      const txL = hasW ? 0 : 4;
      const txR = hasE ? S : (S - 4);
      const tyT = hasN ? 0 : 4;
      const tyB = hasS ? S : (S - 4);
      targetCtx.fillStyle = BEDCHAMBER_RUG_TRIM[paletteIdx];
      if (!hasN && txR > txL) targetCtx.fillRect(px + txL, py + 4, txR - txL, 1);
      if (!hasS && txR > txL) targetCtx.fillRect(px + txL, py + S - 5, txR - txL, 1);
      if (!hasW && tyB > tyT) targetCtx.fillRect(px + 4, py + tyT, 1, tyB - tyT);
      if (!hasE && tyB > tyT) targetCtx.fillRect(px + S - 5, py + tyT, 1, tyB - tyT);

      // Delicate woven fringe ticks on outer rug ends (W/E by default, or N/S on vertical-only runners)
      const verticalOnly = (hasN || hasS) && !(hasE || hasW);
      targetCtx.fillStyle = BEDCHAMBER_RUG_FRINGE;
      if (verticalOnly) {
        if (!hasN) {
          for (let fx = 3; fx <= S - 4; fx += 2) targetCtx.fillRect(px + fx, py + 1, 1, 1);
        }
        if (!hasS) {
          for (let fx = 3; fx <= S - 4; fx += 2) targetCtx.fillRect(px + fx, py + S - 2, 1, 1);
        }
      } else {
        if (!hasW) {
          for (let fy = 3; fy <= S - 4; fy += 2) targetCtx.fillRect(px + 1, py + fy, 1, 1);
        }
        if (!hasE) {
          for (let fy = 3; fy <= S - 4; fy += 2) targetCtx.fillRect(px + S - 2, py + fy, 1, 1);
        }
      }
    }

    // v2.8.8: Pre-allocated zero-GC dollhouse interior & trait yard flair buffers
    const _estSig = {
      hasGreenThumb: false,
      hasHoarder: false,
      hasParanoid: false,
      toolRank: 0, // 0=none, 1=stone_axe, 2=iron_axe, 3=iron_blade
      hasLeather: false,
      hasBottle: false,
      storedWood: 0
    };
    const _tmpXY = { x: -1, y: -1 };
    const _tmpXY2 = { x: -1, y: -1 };
    let _diningTableGrid = null;
    let _diningTableWorldRef = null;

    function ensureDiningTableGrid(world) {
      if (!world) return null;
      const total = world.w * world.h;
      if (!_diningTableGrid || _diningTableGrid.length !== total) {
        _diningTableGrid = new Uint8Array(total);
      }
      return _diningTableGrid;
    }

    function isPrivateResidentialEstate(est) {
      return Boolean(est && est.id > 0 && !est.isGaol && !est.isMootHall && !est.isTavern && !est.isBoardingHall);
    }

    function _recordNpcDollhouseSig(n, out) {
      if (!n || !n.alive) return;
      const tr = n.traits;
      if (tr) {
        if (typeof n.hasTrait === 'function') {
          if (n.hasTrait('green_thumb')) out.hasGreenThumb = true;
          if (n.hasTrait('hoarder')) out.hasHoarder = true;
          if (n.hasTrait('paranoid')) out.hasParanoid = true;
        } else if (Array.isArray(tr)) {
          for (let ti = 0; ti < tr.length; ti++) {
            const k = tr[ti];
            if (k === 'green_thumb') out.hasGreenThumb = true;
            else if (k === 'hoarder') out.hasHoarder = true;
            else if (k === 'paranoid') out.hasParanoid = true;
          }
        }
      }
      if (n.tool === 'iron_blade' && out.toolRank < 3) out.toolRank = 3;
      else if (n.tool === 'iron_axe' && out.toolRank < 2) out.toolRank = 2;
      else if (n.tool === 'stone_axe' && out.toolRank < 1) out.toolRank = 1;
      const inv = n.inventory;
      if (inv) {
        if ((inv.curedLeather || 0) > 0) out.hasLeather = true;
        if ((inv.poultice || 0) > 0 || (inv.frostTonic || 0) > 0 || (inv.calmingDraught || 0) > 0) out.hasBottle = true;
      }
    }

    function collectEstateDollhouseSignals(world, est, npcs, out) {
      const sig = out || _estSig;
      sig.hasGreenThumb = false;
      sig.hasHoarder = false;
      sig.hasParanoid = false;
      sig.toolRank = 0;
      sig.hasLeather = false;
      sig.hasBottle = false;
      sig.storedWood = 0;
      if (!world || !est) return sig;

      const roster = npcs || world._npcsRef || [];
      const eid = est.id;
      const owners = est.owners;
      if (roster && roster.length > 0) {
        for (let i = 0; i < roster.length; i++) {
          const n = roster[i];
          if (!n || !n.alive) continue;
          let belongs = false;
          if (n.homeEstateId === eid) {
            belongs = true;
          } else if (owners && owners.length > 0 && owners.indexOf(n.id) !== -1) {
            belongs = true;
          } else if (n.homeRoomId > 0 && est.roomIds && est.roomIds.indexOf(n.homeRoomId) !== -1) {
            belongs = true;
          }
          if (belongs) _recordNpcDollhouseSig(n, sig);
        }
      }

      const T = cfg.TILES;
      const sGrid = world.structureEstateGrid;
      const rGrid = world.roomGrid;
      const y0 = Math.max(0, (est.minY | 0) - 2);
      const y1 = Math.min(world.h - 1, (est.maxY | 0) + 2);
      const x0 = Math.max(0, (est.minX | 0) - 2);
      const x1 = Math.min(world.w - 1, (est.maxX | 0) + 2);
      const W = world.w;
      for (let y = y0; y <= y1; y++) {
        const row = world.grid[y];
        const rOff = y * W;
        for (let x = x0; x <= x1; x++) {
          const t = row[x];
          if (!t) continue;
          const tp = t.type;
          if (!tp) continue;
          const idx = rOff + x;
          const estHere = (sGrid && sGrid[idx] === eid) ||
                          (rGrid && rGrid[idx] > 0 && est.roomIds && est.roomIds.indexOf(rGrid[idx]) !== -1);
          if (!estHere) continue;
          if (tp.isStorage || tp === T.WOOD_CRATE || tp === T.DRYING_RACK || tp === T.STONE_GRANARY) {
            const st = t.storage || t.inventory;
            if (st) {
              sig.storedWood += (st.wood || 0);
              if ((st.curedLeather || 0) > 0) sig.hasLeather = true;
              if ((st.poultice || 0) > 0 || (st.frostTonic || 0) > 0) sig.hasBottle = true;
            }
          } else if (tp === T.APOTHECARY_SHELF && t.apothecary) {
            const ap = t.apothecary;
            if ((ap.poultice || 0) > 0 || (ap.frostTonic || 0) > 0 || (ap.calmingDraught || 0) > 0) {
              sig.hasBottle = true;
            }
          }
        }
      }
      return sig;
    }

    function _isOrthAdjacentToDoor(world, x, y) {
      const H = world.h;
      const W = world.w;
      if (y > 0 && Sim.isAnyDoorTile(world.grid[y - 1][x].type)) return true;
      if (y + 1 < H && Sim.isAnyDoorTile(world.grid[y + 1][x].type)) return true;
      if (x > 0 && Sim.isAnyDoorTile(world.grid[y][x - 1].type)) return true;
      if (x + 1 < W && Sim.isAnyDoorTile(world.grid[y][x + 1].type)) return true;
      return false;
    }

    function findEstateDiningTableTile(world, est, outXY) {
      const res = outXY || _tmpXY;
      res.x = -1;
      res.y = -1;
      if (!world || !world.grid || !isPrivateResidentialEstate(est) || !est.roomIds || est.roomIds.length === 0) {
        return false;
      }
      const T = cfg.TILES;
      const W = world.w;
      const H = world.h;
      const isMulti = (est.roomCount || est.roomIds.length) >= 2;
      let chosenX = -1;
      let chosenY = -1;
      let chosenScore = -1e9;

      for (let ri = 0; ri < est.roomIds.length; ri++) {
        const rid = est.roomIds[ri];
        const rm = world.rooms && world.rooms[rid - 1];
        if (!rm || rm.id !== rid) continue;
        const role = (world.getRoomRole && world.getRoomRole(rm.id)) || rm.role || '';
        if (role !== 'hearth' && role !== 'common') continue;

        const y0 = Math.max(0, rm.minY !== undefined ? rm.minY : (est.minY | 0));
        const y1 = Math.min(H - 1, rm.maxY !== undefined ? rm.maxY : (est.maxY | 0));
        const x0 = Math.max(0, rm.minX !== undefined ? rm.minX : (est.minX | 0));
        const x1 = Math.min(W - 1, rm.maxX !== undefined ? rm.maxX : (est.maxX | 0));

        let bareCount = 0;
        let hearthX = -1;
        let hearthY = -1;
        for (let y = y0; y <= y1; y++) {
          const row = world.grid[y];
          for (let x = x0; x <= x1; x++) {
            const t = row[x];
            if (!t || !t.isIndoors || t.roomId !== rid) continue;
            if (t.type === T.HEARTH) { hearthX = x; hearthY = y; continue; }
            if ((t.type === T.WOOD_FLOOR || t.type === T.STONE_FLOOR) && !t.onFire && !(t.playerPropId > 0)) {
              bareCount++;
            }
          }
        }
        const minBare = (isMulti && role === 'hearth') ? 4 : 5;
        if (bareCount < minBare) continue;

        const rCx = rm.cx !== undefined ? rm.cx : ((x0 + x1) * 0.5);
        const rCy = rm.cy !== undefined ? rm.cy : ((y0 + y1) * 0.5);
        let bestX = -1;
        let bestY = -1;
        let bestSc = -1e9;
        for (let y = y0; y <= y1; y++) {
          const row = world.grid[y];
          for (let x = x0; x <= x1; x++) {
            const t = row[x];
            if (!t || !t.isIndoors || t.roomId !== rid) continue;
            if ((t.type !== T.WOOD_FLOOR && t.type !== T.STONE_FLOOR) || t.onFire || t.playerPropId > 0) continue;
            if (_isOrthAdjacentToDoor(world, x, y)) continue;
            let wallAdj = 0;
            if (y > 0 && Sim.isWallTile(world.grid[y - 1][x].type)) wallAdj++;
            if (y + 1 < H && Sim.isWallTile(world.grid[y + 1][x].type)) wallAdj++;
            if (x > 0 && Sim.isWallTile(world.grid[y][x - 1].type)) wallAdj++;
            if (x + 1 < W && Sim.isWallTile(world.grid[y][x + 1].type)) wallAdj++;
            let sc = (role === 'hearth' ? 10 : 0) + (rid === est.hearthRoomId ? 6 : 0);
            sc -= (Math.abs(x - rCx) + Math.abs(y - rCy)) * 2.5;
            sc -= wallAdj * 1.8;
            if (hearthX >= 0) {
              const hd = Math.abs(x - hearthX) + Math.abs(y - hearthY);
              if (hd === 2) sc += 3.5;
              else if (hd === 1) sc += 1.0;
              else if (hd === 3) sc += 2.0;
            }
            if (sc > bestSc) {
              bestSc = sc;
              bestX = x;
              bestY = y;
            }
          }
        }
        if (bestX >= 0 && bestSc > chosenScore) {
          chosenScore = bestSc;
          chosenX = bestX;
          chosenY = bestY;
        }
      }
      if (chosenX >= 0) {
        res.x = chosenX;
        res.y = chosenY;
        return true;
      }
      return false;
    }

    function isDiningTableTile(world, x, y) {
      if (!world || !world.grid || !world.inBounds(x, y)) return false;
      if (_diningTableWorldRef === world && _diningTableGrid) {
        return _diningTableGrid[y * world.w + x] === 1;
      }
      const t = world.grid[y][x];
      if (!t || !t.isIndoors || t.roomId <= 0 || !world.estates) return false;
      const eid = world.structureEstateGrid ? world.structureEstateGrid[y * world.w + x] : 0;
      const est = (eid > 0 && world.getEstateById) ? world.getEstateById(eid) : null;
      if (!est || !isPrivateResidentialEstate(est)) return false;
      if (!findEstateDiningTableTile(world, est, _tmpXY)) return false;
      return _tmpXY.x === x && _tmpXY.y === y;
    }

    function drawInteriorDiningTable(targetCtx, px, py, S) {
      const k = S / 16;
      const p = (x, y, w, h, col) => {
        targetCtx.fillStyle = col;
        targetCtx.fillRect(px + x * k, py + y * k, w * k, h * k);
      };
      // Contact shadow beneath table & stools
      p(2, 12, 12, 2, 'rgba(0,0,0,0.34)');
      // 3 tucked mini wooden stools (north, west, east)
      p(6, 2, 4, 2, '#1e120a'); p(7, 2, 2, 1, '#a16207');
      p(1, 6, 2, 4, '#1e120a'); p(1, 7, 1, 2, '#92400e');
      p(13, 6, 2, 4, '#1e120a'); p(14, 7, 1, 2, '#92400e');
      // Table legs
      p(4, 11, 2, 2, '#3b1f0e'); p(10, 11, 2, 2, '#3b1f0e');
      // Warm-oak tabletop (10x8px) with dark outline & plank grain
      p(3, 4, 10, 8, '#1e120a');
      p(4, 5, 8, 6, '#8b5226');
      p(4, 5, 8, 1, '#b0723a');
      p(4, 7, 8, 1, '#6f3e19');
      p(4, 9, 8, 1, '#75421b');
      // Tiny wooden stew bowl + pewter cup
      p(5, 6, 3, 2, '#451a03'); p(6, 6, 1, 1, '#d97706');
      p(9, 8, 2, 2, '#64748b'); p(9, 8, 1, 1, '#cbd5e1');
    }

    function findRoomNorthWallRackTile(world, est, rm, outXY) {
      const res = outXY || _tmpXY2;
      res.x = -1;
      res.y = -1;
      if (!world || !world.grid || !isPrivateResidentialEstate(est) || !rm) return false;
      const role = (world.getRoomRole && world.getRoomRole(rm.id)) || rm.role || '';
      if (role !== 'hearth' && role !== 'workshop') return false;
      const T = cfg.TILES;
      const W = world.w;
      const H = world.h;
      const sGrid = world.structureEstateGrid;
      const y0 = Math.max(0, (rm.minY !== undefined ? rm.minY : (est.minY | 0)) - 1);
      const y1 = Math.min(H - 2, (rm.maxY !== undefined ? rm.maxY : (est.maxY | 0)));
      const x0 = Math.max(0, rm.minX !== undefined ? rm.minX : (est.minX | 0));
      const x1 = Math.min(W - 1, rm.maxX !== undefined ? rm.maxX : (est.maxX | 0));
      const rCx = rm.cx !== undefined ? rm.cx : ((x0 + x1) * 0.5);
      let bestX = -1;
      let bestY = -1;
      let bestDist = 1e9;
      for (let y = y0; y <= y1; y++) {
        const wRow = world.grid[y];
        const fRow = world.grid[y + 1];
        for (let x = x0; x <= x1; x++) {
          const wt = wRow[x];
          if (!wt || !Sim.isSolidWallTile(wt.type) || Sim.isAnyDoorTile(wt.type)) continue;
          if (sGrid && sGrid[y * W + x] !== est.id) continue;
          const ft = fRow[x];
          if (!ft || !ft.isIndoors || ft.roomId !== rm.id) continue;
          if (ft.type !== T.WOOD_FLOOR && ft.type !== T.STONE_FLOOR) continue;
          const d = Math.abs(x - rCx) + y * 0.25;
          if (d < bestDist) {
            bestDist = d;
            bestX = x;
            bestY = y;
          }
        }
      }
      if (bestX >= 0) {
        res.x = bestX;
        res.y = bestY;
        return true;
      }
      return false;
    }

    function drawNorthWallRack(targetCtx, px, py, S, sig) {
      if (!sig || (sig.toolRank <= 0 && !sig.hasLeather && !sig.hasBottle)) return;
      const k = S / 16;
      const p = (x, y, w, h, col) => {
        targetCtx.fillStyle = col;
        targetCtx.fillRect(px + x * k, py + y * k, w * k, h * k);
      };
      // Compact dark-timber peg rail mounted on lower interior-facing edge of north wall
      p(2, 9, 12, 2, '#1e120a');
      p(3, 9, 10, 1, '#784824');
      p(4, 10, 1, 1, '#cbd5e1');
      p(8, 10, 1, 1, '#cbd5e1');
      p(11, 10, 1, 1, '#cbd5e1');
      if (sig.toolRank > 0) {
        // Hung blade or axe silhouette (muted iron/steel + wooden haft)
        p(4, 11, 1, 4, '#6b3a16');
        if (sig.toolRank === 3) {
          p(4, 11, 1, 3, '#cbd5e1'); p(3, 11, 3, 1, '#64748b'); // iron_blade
        } else if (sig.toolRank === 2) {
          p(3, 11, 2, 2, '#cbd5e1'); // iron_axe
        } else {
          p(3, 11, 2, 2, '#94a3b8'); // stone_axe
        }
      }
      if (sig.hasLeather) {
        // Folded curedLeather hide drape
        p(7, 11, 3, 3, '#5c3418');
        p(7, 11, 3, 1, '#92582c');
      }
      if (sig.hasBottle) {
        // Tiny amber poultice / frostTonic glass vial
        p(11, 11, 2, 3, '#b45309');
        p(11, 11, 1, 2, '#fbbf24');
        p(11, 10, 2, 1, '#e2e8f0');
      }
    }

    function getWoodpileTier(storedWood) {
      const w = storedWood || 0;
      if (w <= 0) return 0;
      if (w <= 3) return 1;
      if (w <= 8) return 2;
      return 3;
    }

    function _isWalkableExteriorYardSlot(world, x, y, est, reservedIdx) {
      if (!world || !world.inBounds(x, y)) return false;
      const idx = y * world.w + x;
      if (idx === reservedIdx) return false;
      const t = world.grid[y][x];
      if (!t || t.isIndoors || t.onFire || (t.playerPropId > 0)) return false;
      const T = cfg.TILES;
      if (t.type !== T.GRASS && t.type !== T.DIRT) return false;
      if (world.roadGrid && world.roadGrid[idx] > 0) return false;
      if (world.cemeteryGrid && world.cemeteryGrid[idx] > 0) return false;
      if (_isOrthAdjacentToDoor(world, x, y)) return false;
      const sGrid = world.structureEstateGrid;
      const adjWall =
        (y > 0 && Sim.isSolidWallTile(world.grid[y - 1][x].type) && (!sGrid || sGrid[(y - 1) * world.w + x] === est.id)) ||
        (y + 1 < world.h && Sim.isSolidWallTile(world.grid[y + 1][x].type) && (!sGrid || sGrid[(y + 1) * world.w + x] === est.id)) ||
        (x > 0 && Sim.isSolidWallTile(world.grid[y][x - 1].type) && (!sGrid || sGrid[y * world.w + (x - 1)] === est.id)) ||
        (x + 1 < world.w && Sim.isSolidWallTile(world.grid[y][x + 1].type) && (!sGrid || sGrid[y * world.w + (x + 1)] === est.id));
      return adjWall;
    }

    function findEstateWoodpileTile(world, est, outXY) {
      const res = outXY || _tmpXY;
      res.x = -1;
      res.y = -1;
      if (!world || !world.grid || !isPrivateResidentialEstate(est)) return false;
      const x0 = Math.max(0, (est.minX | 0) - 1);
      const x1 = Math.min(world.w - 1, (est.maxX | 0) + 1);
      const y0 = Math.max(0, (est.minY | 0) - 1);
      const y1 = Math.min(world.h - 1, (est.maxY | 0) + 1);
      let bestX = -1;
      let bestY = -1;
      let bestSc = -1e9;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!_isWalkableExteriorYardSlot(world, x, y, est, -1)) continue;
          const isBack = (y < (est.minY | 0));
          const isSide = (x < (est.minX | 0) || x > (est.maxX | 0));
          const sc = (isBack ? 20 : (isSide ? 16 : 6)) - (Math.abs(x - est.maxX) * 0.1);
          if (sc > bestSc) {
            bestSc = sc;
            bestX = x;
            bestY = y;
          }
        }
      }
      if (bestX >= 0) {
        res.x = bestX;
        res.y = bestY;
        return true;
      }
      return false;
    }

    function drawYardWoodpile(targetCtx, px, py, S, tier) {
      if (!tier || tier <= 0) return;
      const k = S / 16;
      const p = (x, y, w, h, col) => {
        targetCtx.fillStyle = col;
        targetCtx.fillRect(px + x * k, py + y * k, w * k, h * k);
      };
      p(2, 13, tier === 1 ? 8 : 12, 2, 'rgba(0,0,0,0.34)');
      // Tier 1: small low stack (1-3 wood)
      p(2, 10, 8, 3, '#1e120a');
      p(3, 10, 2, 2, '#92400e'); p(5, 10, 2, 2, '#b45309'); p(7, 10, 2, 2, '#78350f');
      p(3, 12, 6, 1, '#5c280b');
      if (tier >= 2) {
        // Tier 2: wider 2-row seasoned stack (4-8 wood)
        p(9, 10, 5, 3, '#1e120a');
        p(10, 10, 3, 2, '#a16207');
        p(3, 7, 10, 3, '#1e120a');
        p(4, 8, 2, 2, '#b45309'); p(6, 8, 2, 2, '#92400e'); p(8, 8, 2, 2, '#b45309'); p(10, 8, 2, 2, '#78350f');
      }
      if (tier >= 3) {
        // Tier 3: full covered woodshed stack with slanted plank roof (9+ wood)
        p(2, 5, 12, 2, '#1e120a');
        p(2, 4, 12, 2, '#475569');
        p(3, 4, 10, 1, '#94a3b8');
        p(2, 6, 1, 7, '#5c280b');
        p(13, 6, 1, 7, '#5c280b');
      }
    }

    function findEstateHoarderCornerTile(world, est, reservedIdx, outXY) {
      const res = outXY || _tmpXY2;
      res.x = -1;
      res.y = -1;
      if (!world || !world.grid || !isPrivateResidentialEstate(est)) return false;
      const x0 = Math.max(0, (est.minX | 0) - 1);
      const x1 = Math.min(world.w - 1, (est.maxX | 0) + 1);
      const y0 = Math.max(0, (est.minY | 0) - 1);
      const y1 = Math.min(world.h - 1, (est.maxY | 0) + 1);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (_isWalkableExteriorYardSlot(world, x, y, est, reservedIdx)) {
            res.x = x;
            res.y = y;
            return true;
          }
        }
      }
      return false;
    }

    function drawHoarderCornerCluster(targetCtx, px, py, S) {
      const k = S / 16;
      const p = (x, y, w, h, col) => {
        targetCtx.fillStyle = col;
        targetCtx.fillRect(px + x * k, py + y * k, w * k, h * k);
      };
      p(1, 13, 14, 2, 'rgba(0,0,0,0.34)');
      // Small grain sack + wooden crate + strapped bundle
      p(2, 8, 5, 5, '#473626'); p(3, 9, 3, 3, '#a89270'); p(3, 8, 3, 1, '#786246');
      p(8, 7, 6, 6, '#1e120a'); p(9, 8, 4, 4, '#92400e'); p(9, 8, 4, 1, '#b45309'); p(9, 10, 4, 1, '#451a03');
      p(6, 5, 4, 3, '#1e120a'); p(7, 6, 2, 1, '#b45309');
    }

    function drawGreenThumbFlowerbox(targetCtx, px, py, S, season) {
      const k = S / 16;
      const p = (x, y, w, h, col) => {
        targetCtx.fillStyle = col;
        targetCtx.fillRect(px + x * k, py + y * k, w * k, h * k);
      };
      // Wooden sill planter box mounted beneath south-facing wall window
      p(3, 10, 10, 3, '#1e120a');
      p(4, 11, 8, 1, '#78350f');
      if (season === 'Winter') {
        p(4, 9, 8, 2, '#cbd5e1');
        p(5, 9, 5, 1, '#f1f5f9');
      } else if (season === 'Autumn') {
        p(4, 9, 8, 2, '#4d3b1b');
        p(5, 8, 2, 2, '#c2410c'); p(8, 8, 2, 2, '#a16207'); p(10, 9, 1, 1, '#991b1b');
      } else {
        p(4, 9, 8, 2, '#15803d');
        p(5, 8, 2, 1, '#f472b6'); p(8, 8, 2, 1, '#fbbf24'); p(10, 9, 1, 1, '#a78bfa');
      }
    }

    function drawParanoidWallDetails(targetCtx, world, est, S) {
      if (!targetCtx || !world || !isPrivateResidentialEstate(est)) return;
      const k = S / 16;
      const sGrid = world.structureEstateGrid;
      const W = world.w;
      const H = world.h;
      const wy = Math.min(H - 1, est.maxY | 0);
      const x0 = Math.max(0, est.minX | 0);
      const x1 = Math.min(W - 1, est.maxX | 0);
      for (let x = x0; x <= x1; x++) {
        const wt = world.grid[wy][x];
        if (!wt || !Sim.isSolidWallTile(wt.type) || Sim.isAnyDoorTile(wt.type)) continue;
        if (sGrid && sGrid[wy * W + x] !== est.id) continue;
        const px = x * S;
        const py = wy * S;
        const isCorner = (x === x0 || x === x1);
        if (isCorner) {
          // Forged-iron exterior corner bracket braces
          targetCtx.fillStyle = '#0f172a';
          targetCtx.fillRect(px + (x === x0 ? 0 : S - 3 * k), py + 2 * k, 3 * k, 12 * k);
          targetCtx.fillStyle = '#475569';
          targetCtx.fillRect(px + (x === x0 ? k : S - 2 * k), py + 4 * k, k, 2 * k);
          targetCtx.fillRect(px + (x === x0 ? k : S - 2 * k), py + 10 * k, k, 2 * k);
        } else if (((x - x0) & 1) === 1) {
          // Narrow dark-timber shuttered slit window
          targetCtx.fillStyle = '#1e120a';
          targetCtx.fillRect(px + 4 * k, py + 5 * k, 8 * k, 5 * k);
          targetCtx.fillStyle = '#0f172a';
          targetCtx.fillRect(px + 7 * k, py + 5 * k, 2 * k, 5 * k);
          targetCtx.fillStyle = '#64748b';
          targetCtx.fillRect(px + 7.5 * k, py + 5 * k, k, 5 * k);
        }
      }
    }

    function bakeEstateDollhouseDetails(targetCtx, S, season) {
      const world = App.world;
      if (!world || !world.grid) return;
      const dtGrid = ensureDiningTableGrid(world);
      if (dtGrid) dtGrid.fill(0);
      _diningTableWorldRef = world;
      const estates = world.estates;
      if (!estates || estates.length === 0 || !targetCtx) return;

      const W = world.w;
      const sGrid = world.structureEstateGrid;
      for (let ei = 0; ei < estates.length; ei++) {
        const est = estates[ei];
        if (!isPrivateResidentialEstate(est)) continue;
        const sig = collectEstateDollhouseSignals(world, est, App.npcs, _estSig);

        // 1. Zero-footprint interior dining table & tucked stools (max 1 per eligible estate)
        if (findEstateDiningTableTile(world, est, _tmpXY)) {
          if (dtGrid) dtGrid[_tmpXY.y * W + _tmpXY.x] = 1;
          drawInteriorDiningTable(targetCtx, _tmpXY.x * S, _tmpXY.y * S, S);
        }

        // 2. North-wall inventory wall rack (up to 1 per hearth or workshop room)
        if (est.roomIds && (sig.toolRank > 0 || sig.hasLeather || sig.hasBottle)) {
          for (let ri = 0; ri < est.roomIds.length; ri++) {
            const rm = world.rooms && world.rooms[est.roomIds[ri] - 1];
            if (!rm) continue;
            if (findRoomNorthWallRackTile(world, est, rm, _tmpXY2)) {
              drawNorthWallRack(targetCtx, _tmpXY2.x * S, _tmpXY2.y * S, S, sig);
            }
          }
        }

        // 3. Dynamic yard woodpile (tiers 1..3 by actual stored wood)
        let reservedIdx = -1;
        const woodTier = getWoodpileTier(sig.storedWood);
        if (woodTier > 0 && findEstateWoodpileTile(world, est, _tmpXY)) {
          reservedIdx = _tmpXY.y * W + _tmpXY.x;
          drawYardWoodpile(targetCtx, _tmpXY.x * S, _tmpXY.y * S, S, woodTier);
        }

        // 4. [hoarder] corner crate/sack cluster
        if (sig.hasHoarder && findEstateHoarderCornerTile(world, est, reservedIdx, _tmpXY2)) {
          drawHoarderCornerCluster(targetCtx, _tmpXY2.x * S, _tmpXY2.y * S, S);
        }

        // 5. [green_thumb] seasonal flowerboxes beneath south-facing wall windows
        if (sig.hasGreenThumb) {
          const wy = Math.min(world.h - 1, est.maxY | 0);
          let drawn = 0;
          const trySpots = est.exitDoorX >= 0
            ? [est.exitDoorX - 2, est.exitDoorX + 2, est.exitDoorX - 1, est.exitDoorX + 1]
            : [((est.minX + est.maxX) >> 1) - 1, ((est.minX + est.maxX) >> 1) + 1];
          for (let si = 0; si < trySpots.length && drawn < 2; si++) {
            const fx = trySpots[si];
            if (fx < 0 || fx >= W) continue;
            const wt = world.grid[wy][fx];
            if (!wt || !Sim.isSolidWallTile(wt.type) || Sim.isAnyDoorTile(wt.type)) continue;
            if (sGrid && sGrid[wy * W + fx] !== est.id) continue;
            drawGreenThumbFlowerbox(targetCtx, fx * S, wy * S, S, season);
            drawn++;
          }
        }

        // 6. [paranoid] dark-timber shuttered slit windows & iron corner braces
        if (sig.hasParanoid) {
          drawParanoidWallDetails(targetCtx, world, est, S);
        }
      }
    }

    // v2.5.2a: Zero-GC render-rate pillory tomato FX pool (decoupled from sim tick stepping)
    const TOMATO_SPLAT_COLORS = ['#dc2626', '#ef4444', '#fca5a5', '#991b1b'];
    const SPARKLE_COLORS = ['#fef08a', '#fbbf24', '#f59e0b', '#fffbeb'];
    const MAX_FLOAT_LABELS = 16;
    const floatLabels = new Array(MAX_FLOAT_LABELS);
    for (let i = 0; i < MAX_FLOAT_LABELS; i++) {
      floatLabels[i] = {
        active: false,
        gx: 0,
        gy: 0,
        text: '',
        color: '#fde68a',
        stroke: '#92400e',
        startMs: 0,
        durationMs: 1100,
        boxW: 0
      };
    }
    let floatLabelHead = 0;

    const MAX_ZONE_FLASHES = 12;
    const zoneFlashes = new Array(MAX_ZONE_FLASHES);
    for (let i = 0; i < MAX_ZONE_FLASHES; i++) {
      zoneFlashes[i] = {
        active: false,
        x0: 0,
        y0: 0,
        x1: 0,
        y1: 0,
        border: '#fbbf24',
        fill: 'rgba(251, 191, 36, 0.25)',
        isErase: false,
        startMs: 0,
        durationMs: 360
      };
    }
    let zoneFlashHead = 0;

    const MAX_TOMATO_FX = 24;
    const MAX_TOMATO_SLOTS = 16;
    const tomatoFx = new Array(MAX_TOMATO_FX);
    for (let i = 0; i < MAX_TOMATO_FX; i++) {
      tomatoFx[i] = {
        active: false,
        fromX: 0,
        fromY: 0,
        toX: 0,
        toY: 0,
        dist: 1,
        elapsed: 0,
        flightDur: 0.55,
        splatDur: 0.42,
        spinDir: 1,
        spinPhase: 0,
        splatted: false
      };
    }
    let tomatoFxHead = 0;
    let _seenTomatoWorldRef = null;
    const _seenTomatoTick = new Int32Array(MAX_TOMATO_SLOTS);
    _seenTomatoTick.fill(-1);
    const _seenTomatoThrower = new Int32Array(MAX_TOMATO_SLOTS);
    const _seenTomatoTarget = new Int32Array(MAX_TOMATO_SLOTS);

    // v2.8.13: Pre-allocated 4-slot overworld anvil-drop VFX pool (mirrors tomatoFx, zero GC)
    const MAX_ANVIL_FX = 4;
    const anvilFx = new Array(MAX_ANVIL_FX);
    for (let i = 0; i < MAX_ANVIL_FX; i++) {
      anvilFx[i] = {
        active: false,
        gx: 0,
        gy: 0,
        elapsed: 0,
        shadowDur: 0.30,
        dropDur: 0.22,
        lingerDur: 1.50,
        dustSpawned: false
      };
    }
    let anvilFxHead = 0;
    let _seenAnvilWorldRef = null;
    const _seenAnvilTick = new Int32Array(MAX_ANVIL_FX);
    _seenAnvilTick.fill(-1);
    const _seenAnvilVictim = new Int32Array(MAX_ANVIL_FX);
    let _seenMarketWorldRef = null;
    let _seenMarketTradeTick = -1;

    // v2.8.18: Pre-allocated 4-slot Divine Smite lightning VFX pool (zero GC)
    const MAX_SMITE_FX = 4;
    const smiteFx = new Array(MAX_SMITE_FX);
    for (let i = 0; i < MAX_SMITE_FX; i++) {
      smiteFx[i] = { active: false, gx: 0, gy: 0, elapsed: 0, boltDur: 0.45, flashDur: 0.18, sparksDone: false };
    }
    let smiteFxHead = 0;
    let _seenSmiteWorldRef = null;
    const _seenSmiteTick = new Int32Array(MAX_SMITE_FX);
    _seenSmiteTick.fill(-1);
    const _seenSmiteVictim = new Int32Array(MAX_SMITE_FX);

  function spawnEurekaRing(gx, gy, npcId = 0) {
    if (!eurekaRings || !MAX_EUREKA_RINGS) return;
    const r = eurekaRings[eurekaRingHead];
    eurekaRingHead = (eurekaRingHead + 1) % MAX_EUREKA_RINGS;
    r.active = true;
    r.gx = (typeof gx === 'number' ? gx : 0) + 0.5;
    r.gy = (typeof gy === 'number' ? gy : 0) + 0.5;
    r.npcId = npcId || 0;
    r.startMs = performance.now();
    r.durationMs = 3200;
  }

  function clearEurekaRings() {
    if (!eurekaRings || !MAX_EUREKA_RINGS) return;
    for (let i = 0; i < MAX_EUREKA_RINGS; i++) {
      eurekaRings[i].active = false;
      eurekaRings[i].npcId = 0;
    }
  }

  function spawnDeathMarker(npcObj) {
    if (!npcObj) return;
    // Deduplicate if already spawned for this npcId
    for (let i = 0; i < MAX_DEATH_MARKERS; i++) {
      if (deathMarkers[i].active && deathMarkers[i].npcId === npcObj.id) return;
    }
    const m = deathMarkers[deathMarkerHead];
    deathMarkerHead = (deathMarkerHead + 1) % MAX_DEATH_MARKERS;
    m.active = true;
    m.npcId = npcObj.id;
    m.gx = (typeof npcObj.x === 'number' ? npcObj.x : 0) + 0.5;
    m.gy = (typeof npcObj.y === 'number' ? npcObj.y : 0) + 0.5;
    m.label = `\uD83D\uDC80 ${npcObj.name} Fell Here`;
    m.boxW = 0;
    m.startMs = performance.now();
    m.durationMs = 3500;
  }

  function clearDeathMarkers() {
    for (let i = 0; i < MAX_DEATH_MARKERS; i++) {
      deathMarkers[i].active = false;
      deathMarkers[i].npcId = 0;
    }
  }

  function spawnChroniclePing(gx, gy, category) {
    const p = pings[pingHead];
    pingHead = (pingHead + 1) % MAX_PINGS;
    p.active = true;
    p.gx = gx;
    p.gy = gy;
    p.color = PING_COLORS[category] || '#38bdf8';
    p.startMs = performance.now();
    p.durationMs = 2500;
  }

  function clearPings() {
    for (let i = 0; i < MAX_PINGS; i++) pings[i].active = false;
  }

  function spawnParticle(kind, x, y, vx, vy, maxLife, size, colorIdx = 0) {
    const p = particles[particleHead];
    particleHead = (particleHead + 1) % MAX_PARTICLES;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = 0;
    p.maxLife = maxLife;
    p.size = size;
    p.colorIdx = colorIdx & 3;
  }

  function clearParticles() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      particles[i].active = false;
    }
  }

  function spawnPlacementBurst(tx, ty, w = 1, h = 1) {
    if (!particles || !MAX_PARTICLES) return;
    const tileS = S0 || 16;
    const cx = (tx + (w || 1) * 0.5) * tileS;
    const cy = (ty + (h || 1) * 0.5) * tileS;
    const count = 14;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 0.55 + Math.random() * 1.15;
      const life = 26 + Math.floor(Math.random() * 13);
      const sz = 1.6 + Math.random() * 1.0;
      spawnParticle(7, cx + Math.cos(ang) * 2.5, cy + Math.sin(ang) * 2.0, Math.cos(ang) * spd, Math.sin(ang) * spd - 0.45, life, sz, k & 3);
    }
  }

  function spawnFloatingLabel(gx, gy, text, color = '#fde68a', durationMs = 1100, stroke = '#92400e') {
    const f = floatLabels[floatLabelHead];
    floatLabelHead = (floatLabelHead + 1) % MAX_FLOAT_LABELS;
    f.active = true;
    f.gx = gx;
    f.gy = gy;
    f.text = String(text || '');
    f.color = color || '#fde68a';
    f.stroke = stroke || '#92400e';
    f.startMs = (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
      ? performance.now() : Date.now();
    f.durationMs = durationMs > 0 ? durationMs : 1100;
    f.boxW = 0;
  }

  function clearFloatingLabels() {
    for (let i = 0; i < MAX_FLOAT_LABELS; i++) {
      floatLabels[i].active = false;
    }
  }

  function spawnZoneFlash(x0, y0, x1, y1, mode, isErase = false) {
    const nx0 = Math.min(x0, x1);
    const nx1 = Math.max(x0, x1);
    const ny0 = Math.min(y0, y1);
    const ny1 = Math.max(y0, y1);
    const f = zoneFlashes[zoneFlashHead];
    zoneFlashHead = (zoneFlashHead + 1) % MAX_ZONE_FLASHES;
    const modeStr = String(mode || '');
    const rightErase = Boolean(isErase || modeStr === 'erase' || modeStr.indexOf('erase_only:') === 0);
    let border = '#e2e8f0';
    let fill = 'rgba(226, 232, 240, 0.22)';
    if (rightErase) {
      border = '#fb7185';
      fill = 'rgba(244, 63, 94, 0.28)';
    } else if (modeStr === 'clear') {
      border = '#f87171';
      fill = 'rgba(239, 68, 68, 0.24)';
    } else {
      const ZMETA = Sim.ZONE_META;
      const zId = Number(modeStr);
      if (ZMETA && ZMETA[zId]) {
        border = ZMETA[zId].border;
        fill = ZMETA[zId].fill;
      }
    }
    f.active = true;
    f.x0 = nx0;
    f.y0 = ny0;
    f.x1 = nx1;
    f.y1 = ny1;
    f.border = border;
    f.fill = fill;
    f.isErase = rightErase;
    f.startMs = (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
      ? performance.now() : Date.now();
    f.durationMs = 360;
  }

  function clearZoneFlashes() {
    for (let i = 0; i < MAX_ZONE_FLASHES; i++) {
      zoneFlashes[i].active = false;
    }
  }

  function clearTomatoFx() {
    for (let i = 0; i < MAX_TOMATO_FX; i++) {
      tomatoFx[i].active = false;
    }
    tomatoFxHead = 0;
    _seenTomatoWorldRef = null;
    _seenTomatoTick.fill(-1);
    _seenTomatoThrower.fill(0);
    _seenTomatoTarget.fill(0);
  }

  function clearAnvilFx() {
    for (let i = 0; i < MAX_ANVIL_FX; i++) {
      anvilFx[i].active = false;
    }
    anvilFxHead = 0;
    _seenAnvilWorldRef = null;
    _seenAnvilTick.fill(-1);
    _seenAnvilVictim.fill(0);
  }

  function spawnAnvilFx(gx, gy) {
    const fx = anvilFx[anvilFxHead];
    anvilFxHead = (anvilFxHead + 1) % MAX_ANVIL_FX;
    fx.active = true;
    fx.gx = gx;
    fx.gy = gy;
    fx.elapsed = 0;
    fx.shadowDur = 0.30;
    fx.dropDur = 0.22;
    fx.lingerDur = 1.50;
    fx.dustSpawned = false;
    return fx;
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function isWallWarmedAbove15(worldRef, x, y, tile) {
    if (tile.temp > 15 || tile.onFire) return true;
    const T = cfg.TILES;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= worldRef.h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        if (nx < 0 || nx >= worldRef.w) continue;
        const nt = worldRef.grid[ny][nx];
        if (nt.onFire || nt.type === T.CAMPFIRE || (nt.type === T.HEARTH && nt.fuel > 0)) {
          return true;
        }
        // Adjacent indoor hearth-warmed room melts roof edge right beside hot chimney walls
        if ((dx === 0 || dy === 0) && nt.isIndoors && nt.temp > 26 && tile.temp > 12) {
          return true;
        }
      }
    }
    return false;
  }

  function getLocalStructureSnow(worldRef, sg, x, y) {
    if (!sg) return worldRef.snowCover || 0;
    const W = worldRef.w;
    let best = sg[y * W + x];
    if (y > 0 && !worldRef.grid[y - 1][x].isIndoors) best = Math.max(best, sg[(y - 1) * W + x]);
    if (y + 1 < worldRef.h && !worldRef.grid[y + 1][x].isIndoors) best = Math.max(best, sg[(y + 1) * W + x]);
    if (x > 0 && !worldRef.grid[y][x - 1].isIndoors) best = Math.max(best, sg[y * W + x - 1]);
    if (x + 1 < W && !worldRef.grid[y][x + 1].isIndoors) best = Math.max(best, sg[y * W + x + 1]);
    return best;
  }

  function hasNearbyTurnedHardwood(worldRef, x, y, season, seasonProg) {
    const T = cfg.TILES;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= worldRef.h) continue;
      const r = worldRef.grid[ny];
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= worldRef.w) continue;
        if (r[nx].type === T.TREE) {
          const th = tileHash(nx, ny);
          if ((th % 10) >= 4) {
            if (season === 'Winter') return true;
            const turnStart = ((th % 100) / 100) * 0.58;
            if (seasonProg >= turnStart) return true;
          }
        }
      }
    }
    return false;
  }

  function isWallConnectTile(worldRef, tx, ty) {
    if (tx < 0 || ty < 0 || tx >= worldRef.w || ty >= worldRef.h) return false;
    const tp = worldRef.grid[ty][tx].type;
    const T = cfg.TILES;
    return Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp);
  }

  function isHorizontalBridgeTile(worldRef, x, y) {
    const T = cfg.TILES;
    const W = worldRef.w;
    const H = worldRef.h;
    const g = worldRef.grid;
    const tN = y > 0 ? g[y - 1][x].type : null;
    const tS = y + 1 < H ? g[y + 1][x].type : null;
    const tW = x > 0 ? g[y][x - 1].type : null;
    const tE = x + 1 < W ? g[y][x + 1].type : null;
    const waterNS = (tN === T.WATER ? 1 : 0) + (tS === T.WATER ? 1 : 0);
    const waterEW = (tW === T.WATER ? 1 : 0) + (tE === T.WATER ? 1 : 0);
    if (waterNS !== waterEW) return waterNS > waterEW;
    const brNS = ((tN === T.WOOD_BRIDGE || tN === T.STONE_BRIDGE) ? 1 : 0) +
                 ((tS === T.WOOD_BRIDGE || tS === T.STONE_BRIDGE) ? 1 : 0);
    const brEW = ((tW === T.WOOD_BRIDGE || tW === T.STONE_BRIDGE) ? 1 : 0) +
                 ((tE === T.WOOD_BRIDGE || tE === T.STONE_BRIDGE) ? 1 : 0);
    if (brNS !== brEW) return brEW > brNS;
    const landNS = ((tN && tN !== T.WATER) ? 1 : 0) + ((tS && tS !== T.WATER) ? 1 : 0);
    const landEW = ((tW && tW !== T.WATER) ? 1 : 0) + ((tE && tE !== T.WATER) ? 1 : 0);
    return landEW > landNS;
  }

  function getPorchLanternOffset(worldRef, x, y, S) {
    const T = cfg.TILES;
    const W = worldRef.w;
    const H = worldRef.h;
    // Lean the wrought-iron wall bracket slightly toward the adjacent exterior WOOD_DOOR / CELL_DOOR / stoop!
    let ox = S * 0.5;
    let oy = S * 0.62;
    if (x + 1 < W && worldRef.grid[y][x + 1].type.isDoor) ox = S - 3.5;
    else if (x - 1 >= 0 && worldRef.grid[y][x - 1].type.isDoor) ox = 3.5;
    if (y + 1 < H && (!worldRef.grid[y + 1][x].isIndoors && !worldRef.isEnclosureBarrier(worldRef.grid[y + 1][x].type))) oy = S - 4.0;
    else if (y - 1 >= 0 && worldRef.grid[y - 1][x].type.isDoor) oy = 4.5;
    return { ox, oy };
  }

  function pushLight(x, y, r, kind) {
    if (_lightCount >= MAX_LIGHTS) return;
    _lightX[_lightCount] = x;
    _lightY[_lightCount] = y;
    _lightR[_lightCount] = r;
    _lightKind[_lightCount] = kind;
    _lightCount++;
  }
  let _lightCount = 0;

  let _lastTerrainBakeErrSig = '';

  // v2.1.3 Pre-baked 16x16 sub-tile pixel-art prop sprite cache (zero per-frame GC / ~0ms drawImage blits)
  const _propSpriteCache = Object.create(null);
  let _propSpritesBaked = false;
  let _propSpriteSize = 0;

  const FENCE_SPRITE_KEYS = [
    'decor_fence_0',  'decor_fence_1',  'decor_fence_2',  'decor_fence_3',
    'decor_fence_4',  'decor_fence_5',  'decor_fence_6',  'decor_fence_7',
    'decor_fence_8',  'decor_fence_9',  'decor_fence_10', 'decor_fence_11',
    'decor_fence_12', 'decor_fence_13', 'decor_fence_14', 'decor_fence_15'
  ];

  // O(1) 4-bit cardinal neighbor mask for Timber Fence (N=1, E=2, S=4, W=8)
  function getTimberFenceMask(world, x, y, ignoreX = -1, ignoreY = -1) {
    if (!world || !world.grid) return 0;
    const T = cfg && cfg.TILES;
    const fenceType = T && T.DECOR_FENCE;
    if (!fenceType) return 0;
    const W = world.w;
    const H = world.h;
    let mask = 0;
    if (y > 0 && !(x === ignoreX && y - 1 === ignoreY)) {
      const nt = world.grid[y - 1] && world.grid[y - 1][x];
      if (nt && nt.type === fenceType) mask |= 1;
    }
    if (x + 1 < W && !(x + 1 === ignoreX && y === ignoreY)) {
      const nt = world.grid[y] && world.grid[y][x + 1];
      if (nt && nt.type === fenceType) mask |= 2;
    }
    if (y + 1 < H && !(x === ignoreX && y + 1 === ignoreY)) {
      const nt = world.grid[y + 1] && world.grid[y + 1][x];
      if (nt && nt.type === fenceType) mask |= 4;
    }
    if (x > 0 && !(x - 1 === ignoreX && y === ignoreY)) {
      const nt = world.grid[y] && world.grid[y][x - 1];
      if (nt && nt.type === fenceType) mask |= 8;
    }
    return mask;
  }

  const PROP_SPRITE_KEYS = [
    // Civic player placeables
    'flower_trough', 'carved_lantern', 'founders_statue', 'dice_table',
    'bard_stage_l', 'bard_stage_r', 'archery_butt', 'pillory', 'arena_post',
    // v2.8.7 / v2.8.7a: Town Decor Pack (cosmetic, incl. 16 cardinal Timber Fence masks)
    'decor_lantern', 'decor_brazier', 'decor_banner_post',
    'decor_flower_bed_bloom', 'decor_flower_bed_autumn', 'decor_flower_bed_winter',
    'decor_hedge', 'decor_fountain', 'decor_bench', 'decor_fence',
    ...FENCE_SPRITE_KEYS,
    'decor_signpost', 'decor_barrel_cluster',
    // Static seasonal holiday decor
    'spring_egg_basket', 'spring_blossom_planter',
    'summer_paper_lantern',
    'autumn_jackolantern', 'autumn_scarecrow', 'autumn_skull_lantern',
    'winter_door_wreath', 'winter_garland_post', 'winter_yule_tree',
    // Breeze-sway seasonal decor (3 pre-baked frames: sway -1, 0, +1)
    'spring_bunting_post_0', 'spring_bunting_post_1', 'spring_bunting_post_2',
    'summer_fair_pennant_0', 'summer_fair_pennant_1', 'summer_fair_pennant_2',
    // v2.8.12: 20-piece Living Town Maturity ambient clutter (+3 seasonal variants)
    'amb_clothesline', 'amb_rain_barrel', 'amb_chopping_block', 'amb_stepping_stones',
    'amb_clay_pots', 'amb_wash_tub', 'amb_kitchen_garden', 'amb_kitchen_garden_winter',
    'amb_porch_stool', 'amb_birdhouse_post', 'amb_firewood_rack',
    'amb_coiled_nets', 'amb_moored_rowboat', 'amb_coal_sacks', 'amb_quench_trough', 'amb_hay_bale',
    'amb_ale_kegs', 'amb_hitching_post', 'amb_notice_post', 'amb_milestone',
    'amb_wildflower_clump', 'amb_wildflower_clump_autumn', 'amb_wildflower_clump_winter'
  ];

  function paintPixelProp(c, kind, ox, oy) {
    const p = (x, y, w, h, col) => {
      c.fillStyle = col;
      c.fillRect(ox + x, oy + y, w, h);
    };

    // --- SPRING (Vernal Bloom) ---
    if (kind === 'spring_blossom_planter' || kind === 'flower_trough') {
      const isPlayer = kind === 'flower_trough';
      // Ground contact shadow
      p(1, 13, 14, 2, 'rgba(0,0,0,0.36)');
      // Tapered wooden planter outer contour
      p(1, 8, 14, 1, '#1e120a');
      p(1, 9, 14, 3, '#1e120a');
      p(2, 12, 12, 2, '#1e120a');
      // Rim lip highlight + warm timber body + horizontal plank seam
      p(2, 8, 12, 1, '#b45309');
      p(2, 9, 12, 1, '#92400e');
      p(2, 10, 12, 1, '#451a03');
      p(3, 11, 10, 2, '#78350f');
      p(3, 12, 10, 1, '#5c280b');
      // Specular rim highlight (top-left)
      p(2, 8, 4, 1, '#d97706');
      // Iron corner bands + rivets (gold studs on player Flower Trough)
      p(2, 9, 1, 3, '#334155');
      p(13, 9, 1, 3, '#334155');
      p(2, 9, 1, 1, isPlayer ? '#fbbf24' : '#94a3b8');
      p(13, 9, 1, 1, isPlayer ? '#fbbf24' : '#94a3b8');
      p(2, 11, 1, 1, '#64748b');
      p(13, 11, 1, 1, '#64748b');
      if (isPlayer) { p(7, 9, 2, 1, '#f59e0b'); p(7, 10, 2, 1, '#92400e'); }
      // Layered two-tone green foliage bed + dark leaf edge
      p(2, 5, 12, 3, '#14532d');
      p(2, 6, 12, 2, '#15803d');
      p(3, 4, 10, 2, '#15803d');
      p(3, 5, 2, 1, '#4ade80');
      p(6, 4, 2, 1, '#22c55e');
      p(9, 5, 2, 1, '#4ade80');
      p(12, 6, 1, 1, '#4ade80');
      p(4, 7, 2, 1, '#22c55e');
      // 5 distinct cross-petal blossoms (2x2/3x3) with bright contrasting centers
      // Rose pink (left)
      p(3, 3, 1, 1, '#f472b6'); p(2, 4, 3, 1, '#ec4899'); p(3, 5, 1, 1, '#f472b6'); p(3, 4, 1, 1, '#fef08a');
      // Buttercup gold (center-left)
      p(6, 2, 1, 1, '#facc15'); p(5, 3, 3, 1, '#eab308'); p(6, 4, 1, 1, '#facc15'); p(6, 3, 1, 1, '#fffbeb');
      // Soft lavender (right)
      p(11, 3, 1, 1, '#c084fc'); p(10, 4, 3, 1, '#a855f7'); p(11, 5, 1, 1, '#c084fc'); p(11, 4, 1, 1, '#ffffff');
      // Coral bud (center-bottom)
      p(7, 5, 2, 2, '#fb7185'); p(8, 5, 1, 1, '#fecdd3'); p(7, 6, 1, 1, '#e11d48');
      // Sky/white mini bloom (far right)
      p(12, 5, 2, 2, '#e0f2fe'); p(13, 5, 1, 1, '#7dd3fc'); p(12, 6, 1, 1, '#fef08a');
      return;
    }

    if (kind.startsWith('spring_bunting_post_')) {
      const sway = parseInt(kind.slice(-1), 10) - 1; // -1, 0, +1
      // Ground shadow
      p(4, 13, 8, 2, 'rgba(0,0,0,0.35)');
      // Base plinth contour & stone/wood foot
      p(5, 12, 6, 2, '#1e120a');
      p(6, 12, 4, 1, '#64748b');
      p(6, 12, 2, 1, '#94a3b8');
      // Contoured tapered timber post + left highlight
      p(6, 4, 4, 8, '#1e120a');
      p(7, 4, 2, 8, '#78350f');
      p(7, 4, 1, 8, '#b45309');
      // Carved golden finial knob at crown
      p(6, 1, 4, 3, '#451a03');
      p(7, 1, 2, 2, '#eab308');
      p(7, 1, 1, 1, '#fef9c3');
      // Collar ring holding draped ribbons
      p(5, 4, 6, 1, '#451a03');
      p(6, 4, 4, 1, '#d97706');
      // Draped hanging pastel streamers cascading downward & outward with gentle sway!
      // Rose-pink (left outer)
      p(4, 5, 2, 1, '#be185d'); p(4, 5, 1, 1, '#f9a8d4');
      p(3 + (sway > 0 ? 1 : 0), 6, 2, 2, '#f472b6');
      p(3 + (sway > 0 ? 1 : 0), 6, 1, 1, '#fbcfe8');
      p(2 + sway, 8, 2, 2, '#ec4899');
      p(2 + sway, 10, 1, 2, '#f9a8d4');
      // Butter-yellow (left inner)
      p(5, 5, 2, 1, '#ca8a04');
      p(5 + (sway > 0 ? 1 : 0), 6, 1, 2, '#facc15');
      p(4 + sway, 8, 2, 2, '#fde047');
      p(5 + sway, 10, 1, 1, '#fef9c3');
      // Sky-blue (right inner)
      p(9, 5, 2, 1, '#0284c7');
      p(10 + (sway < 0 ? -1 : 0), 6, 1, 2, '#38bdf8');
      p(10 + sway, 8, 2, 2, '#7dd3fc');
      p(11 + sway, 10, 1, 1, '#e0f2fe');
      // Soft-lilac (right outer)
      p(10, 5, 2, 1, '#7e22ce'); p(11, 5, 1, 1, '#e9d5ff');
      p(11 + (sway < 0 ? -1 : 0), 6, 2, 2, '#c084fc');
      p(12 + sway, 8, 2, 2, '#a855f7');
      p(13 + sway, 10, 1, 2, '#d8b4fe');
      return;
    }

    if (kind === 'spring_egg_basket') {
      // Ground shadow
      p(2, 13, 12, 2, 'rgba(0,0,0,0.36)');
      // Arched wicker handle looping high over the basket (contour + bright honey weave!)
      p(4, 2, 8, 1, '#3b1d0a');
      p(3, 3, 2, 2, '#3b1d0a'); p(11, 3, 2, 2, '#3b1d0a');
      p(2, 5, 2, 3, '#3b1d0a'); p(12, 5, 2, 3, '#3b1d0a');
      p(5, 2, 6, 1, '#f59e0b'); p(6, 2, 3, 1, '#fde68a');
      p(4, 3, 1, 2, '#d97706'); p(11, 3, 1, 2, '#d97706');
      p(3, 5, 1, 3, '#f59e0b'); p(12, 5, 1, 3, '#b45309');
      // Basket dark contour & tapered body
      p(2, 8, 12, 5, '#3b1d0a');
      p(3, 13, 10, 1, '#3b1d0a');
      // Bright spring-green straw lining peeking above rim
      p(3, 7, 10, 2, '#16a34a');
      p(4, 6, 8, 1, '#4ade80');
      p(3, 7, 2, 1, '#86efac'); p(11, 7, 2, 1, '#86efac');
      // 4 distinct pastel oval eggs with 1px white/pastel speckle highlights
      // Pink egg
      p(3, 5, 2, 3, '#ec4899'); p(3, 5, 1, 1, '#fbcfe8');
      // Robin-blue egg
      p(6, 4, 2, 4, '#38bdf8'); p(6, 4, 1, 1, '#e0f2fe'); p(7, 6, 1, 1, '#0284c7');
      // Lemon-yellow egg
      p(9, 5, 2, 3, '#fde047'); p(9, 5, 1, 1, '#ffffff');
      // Lilac egg
      p(11, 6, 2, 2, '#c084fc'); p(11, 6, 1, 1, '#f3e8ff');
      // Bright honey-ochre & tan rim + checkerboard weave (readable at dusk!)
      p(2, 8, 12, 1, '#fbbf24'); p(2, 8, 5, 1, '#fde68a');
      for (let ry = 9; ry <= 12; ry++) {
        for (let rx = 3; rx <= 12; rx++) {
          const checker = ((rx + ry) & 1) === 0;
          const col = ry === 12
            ? (checker ? '#92400e' : '#78350f')
            : (checker ? '#f59e0b' : '#b45309');
          p(rx, ry, 1, 1, col);
        }
      }
      // Subtle rim shadow under top braid
      p(3, 9, 10, 1, 'rgba(59,29,10,0.32)');
      return;
    }

    // --- SUMMER (Midsummer Fair) ---
    if (kind === 'summer_paper_lantern') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Crook timber post + contour
      p(4, 2, 3, 12, '#1e120a');
      p(5, 2, 1, 12, '#78350f'); p(5, 2, 1, 5, '#b45309');
      p(4, 12, 3, 2, '#334155');
      // Cross arm + cord
      p(5, 2, 7, 2, '#1e120a');
      p(5, 2, 6, 1, '#92400e');
      p(10, 4, 1, 1, '#cbd5e1');
      // Rounded crimson-and-gold paper lantern
      p(8, 5, 5, 6, '#450a0a');
      p(7, 6, 7, 4, '#450a0a');
      p(8, 6, 5, 4, '#dc2626');
      p(9, 5, 3, 6, '#ef4444');
      // Ribs + warm glowing inner core
      p(8, 6, 1, 4, '#991b1b'); p(12, 6, 1, 4, '#991b1b');
      p(9, 7, 3, 2, '#fef08a'); p(10, 7, 1, 2, '#fffbeb');
      // Black lacquer top/bottom caps + gold bands
      p(8, 5, 5, 1, '#0f172a'); p(9, 5, 3, 1, '#fbbf24');
      p(8, 10, 5, 1, '#0f172a'); p(9, 10, 3, 1, '#fbbf24');
      // Hanging gold tassel
      p(10, 11, 1, 2, '#f59e0b'); p(10, 13, 1, 1, '#fef08a');
      return;
    }

    if (kind.startsWith('summer_fair_pennant_')) {
      const sway = parseInt(kind.slice(-1), 10) - 1;
      p(3, 13, 7, 2, 'rgba(0,0,0,0.34)');
      // Base + contoured pole + gold spearhead finial
      p(4, 12, 4, 2, '#1e120a'); p(5, 12, 2, 1, '#64748b');
      p(5, 2, 2, 10, '#1e120a'); p(5, 2, 1, 10, '#92400e'); p(6, 2, 1, 10, '#5c280b');
      p(5, 0, 2, 2, '#eab308'); p(5, 0, 1, 1, '#fef9c3');
      // Triangular striped waving fairground pennant
      const tipY = 5 + sway;
      p(7, 2, 7, 1, '#0f172a');
      p(7, 3, 6, 1, '#dc2626'); p(7, 2, 5, 1, '#ef4444');
      p(7, 4, 6 + (sway > 0 ? 1 : 0), 1, '#fef08a'); p(7, 4, 3, 1, '#ffffff');
      p(7, 5, 5 + (sway !== 0 ? 1 : 0), 1, '#0284c7'); p(8, 5, 3, 1, '#38bdf8');
      p(7, 6, 4, 1, '#dc2626');
      p(7, 7, 2, 1, '#0f172a');
      p(13 + (sway > 0 ? 1 : 0), tipY - 1, 2, 1, '#fbbf24');
      p(12 + (sway > 0 ? 1 : 0), tipY, 2, 1, '#ef4444');
      return;
    }

    // --- AUTUMN (Harvest Eve) ---
    if (kind === 'autumn_jackolantern') {
      p(3, 13, 10, 2, 'rgba(0,0,0,0.38)');
      // Curled green stem + leaf
      p(7, 2, 2, 3, '#052e16'); p(7, 2, 1, 2, '#22c55e'); p(8, 3, 1, 1, '#15803d');
      p(9, 3, 2, 1, '#4ade80');
      // Rounded ribbed pumpkin silhouette
      p(3, 6, 10, 7, '#431407'); p(4, 5, 8, 9, '#431407');
      p(4, 6, 8, 6, '#c2410c');
      p(5, 6, 6, 6, '#ea580c');
      p(4, 7, 2, 4, '#f97316'); p(10, 7, 2, 4, '#f97316');
      p(7, 6, 2, 6, '#f97316'); p(6, 5, 2, 1, '#fb923c');
      // Glowing carved eyes, nose notch & jagged grin
      p(5, 7, 2, 2, '#fef08a'); p(5, 7, 1, 1, '#fffbeb');
      p(9, 7, 2, 2, '#fef08a'); p(9, 7, 1, 1, '#fffbeb');
      p(7, 9, 2, 1, '#fde047');
      p(5, 10, 6, 1, '#facc15');
      p(6, 11, 1, 1, '#fef08a'); p(9, 11, 1, 1, '#fef08a'); p(7, 10, 2, 1, '#fffbeb');
      return;
    }

    if (kind === 'autumn_scarecrow') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Crossed wood pole contour & fill
      p(6, 5, 4, 9, '#1e120a'); p(7, 5, 2, 9, '#78350f');
      p(2, 6, 12, 2, '#1e120a'); p(3, 6, 10, 1, '#92400e');
      // Straw cuffs poking out of sleeves
      p(1, 6, 2, 2, '#ca8a04'); p(1, 6, 1, 1, '#fde047');
      p(13, 6, 2, 2, '#ca8a04'); p(14, 6, 1, 1, '#fde047');
      // Patched autumn tunic + green patch + rope belt
      p(5, 6, 6, 5, '#431407');
      p(5, 6, 6, 4, '#c2410c');
      p(3, 6, 10, 1, '#ea580c');
      p(8, 8, 2, 2, '#15803d'); // cloth patch
      p(5, 10, 6, 1, '#eab308'); // rope belt
      // Straw tuft at hem
      p(6, 11, 1, 1, '#fde047'); p(9, 11, 1, 1, '#fde047');
      // Burlap head + dark button eyes
      p(6, 3, 4, 3, '#451a03');
      p(6, 3, 4, 3, '#fde68a');
      p(7, 4, 1, 1, '#1e120a'); p(9, 4, 1, 1, '#1e120a');
      // Wide-brimmed pointed hat + gold band
      p(4, 2, 8, 1, '#1e120a'); p(5, 2, 6, 1, '#78350f');
      p(6, 0, 4, 2, '#451a03'); p(6, 1, 4, 1, '#d97706');
      p(7, 0, 2, 1, '#78350f');
      return;
    }

    if (kind === 'autumn_skull_lantern') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.38)');
      // Wrought-iron shepherd's hook post
      p(4, 2, 2, 12, '#0f172a'); p(4, 2, 1, 12, '#475569');
      p(4, 12, 3, 2, '#1e293b');
      p(5, 1, 7, 2, '#0f172a'); p(5, 1, 6, 1, '#64748b');
      p(10, 3, 1, 2, '#94a3b8');
      // Iron cage frame
      p(7, 5, 7, 6, '#0f172a');
      p(7, 5, 7, 1, '#475569'); p(7, 10, 7, 1, '#475569');
      // Ivory pixel skull inside cage
      p(8, 6, 5, 3, '#cbd5e1');
      p(9, 6, 3, 2, '#f1f5f9'); p(9, 6, 1, 1, '#ffffff');
      p(9, 9, 3, 1, '#e2e8f0');
      // Eerie amber/green glowing eye sockets + nose
      p(9, 7, 1, 1, '#84cc16'); p(11, 7, 1, 1, '#fde047');
      p(10, 8, 1, 1, '#334155');
      // Tiny iron base glow accent
      p(10, 10, 1, 1, '#f97316');
      return;
    }

    // --- WINTER (Yule & Wintertide) ---
    if (kind === 'winter_door_wreath') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Display stake behind wreath
      p(6, 9, 4, 5, '#1e120a'); p(7, 9, 2, 5, '#78350f');
      // Circular layered evergreen pine ring (open center hole!)
      p(4, 3, 8, 8, '#052e16');
      p(3, 4, 10, 6, '#052e16');
      p(4, 4, 8, 6, '#14532d');
      p(5, 3, 6, 8, '#14532d');
      p(5, 4, 2, 1, '#22c55e'); p(9, 4, 2, 1, '#22c55e');
      p(4, 6, 1, 2, '#22c55e'); p(11, 6, 1, 2, '#16a34a');
      p(5, 9, 2, 1, '#16a34a');
      // Open wreath hole
      p(6, 5, 4, 4, '#0f172a');
      p(7, 6, 2, 2, '#1e293b');
      // Bright holly berries
      p(5, 4, 1, 1, '#ef4444'); p(4, 7, 1, 1, '#fca5a5');
      p(10, 5, 1, 1, '#ef4444'); p(10, 8, 1, 1, '#ef4444');
      // Crimson bottom bow + twin tails
      p(6, 9, 4, 2, '#991b1b');
      p(6, 9, 1, 1, '#ef4444'); p(9, 9, 1, 1, '#ef4444');
      p(7, 9, 2, 1, '#fca5a5');
      p(6, 11, 1, 2, '#dc2626'); p(9, 11, 1, 2, '#dc2626');
      return;
    }

    if (kind === 'winter_garland_post') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Base + contoured post
      p(5, 12, 6, 2, '#1e120a'); p(6, 12, 4, 1, '#64748b');
      p(6, 2, 4, 10, '#1e120a'); p(7, 2, 2, 10, '#78350f'); p(7, 2, 1, 10, '#92400e');
      // Snow cap on crown
      p(5, 1, 6, 2, '#cbd5e1'); p(6, 1, 4, 1, '#ffffff');
      // Spiraling pine garland wrap
      p(5, 4, 6, 2, '#052e16'); p(6, 4, 5, 1, '#16a34a'); p(5, 5, 3, 1, '#14532d');
      p(5, 7, 6, 2, '#052e16'); p(5, 7, 5, 1, '#16a34a'); p(8, 8, 3, 1, '#14532d');
      p(6, 10, 4, 1, '#15803d');
      // Warm glowing fairy-light pixels
      p(6, 4, 1, 1, '#fef08a'); p(10, 5, 1, 1, '#ef4444');
      p(5, 7, 1, 1, '#38bdf8'); p(9, 7, 1, 1, '#f59e0b');
      p(7, 10, 1, 1, '#fef08a'); p(9, 10, 1, 1, '#ef4444');
      return;
    }

    if (kind === 'winter_yule_tree') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.42)');
      // Bark trunk
      p(6, 11, 4, 3, '#1e120a'); p(7, 11, 2, 3, '#78350f'); p(7, 11, 1, 3, '#92400e');
      // Tier 3 (bottom wide pine bough + snow tips)
      p(1, 9, 14, 3, '#052e16'); p(2, 8, 12, 4, '#14532d'); p(3, 8, 10, 3, '#166534');
      p(2, 10, 2, 1, '#e2e8f0'); p(12, 10, 2, 1, '#f1f5f9'); p(7, 11, 2, 1, '#e2e8f0');
      // Tier 2 (middle bough + snow tips)
      p(3, 6, 10, 3, '#052e16'); p(4, 5, 8, 4, '#14532d'); p(4, 6, 8, 2, '#166534');
      p(3, 7, 2, 1, '#f1f5f9'); p(11, 7, 2, 1, '#e2e8f0'); p(5, 5, 2, 1, '#22c55e');
      // Tier 1 (upper crown + frosted tips)
      p(5, 3, 6, 3, '#052e16'); p(6, 2, 4, 4, '#15803d'); p(6, 3, 3, 2, '#22c55e');
      p(5, 4, 1, 1, '#ffffff'); p(10, 4, 1, 1, '#f1f5f9');
      // Multi-color Yule ornaments
      p(4, 9, 1, 1, '#ef4444'); p(7, 9, 1, 1, '#fef08a'); p(11, 9, 1, 1, '#38bdf8');
      p(5, 7, 1, 1, '#facc15'); p(9, 7, 1, 1, '#ef4444'); p(7, 6, 1, 1, '#c084fc');
      p(7, 4, 1, 1, '#fef08a'); p(8, 5, 1, 1, '#38bdf8');
      // Glowing 3x3 cross-shaped gold star topper
      p(7, 0, 2, 3, '#eab308'); p(6, 1, 4, 1, '#eab308');
      p(7, 1, 2, 1, '#fef9c3'); p(7, 0, 1, 1, '#ffffff');
      return;
    }

    // --- PLAYER CIVIC PLACEABLES ---
    if (kind === 'carved_lantern') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Stepped stone/iron plinth
      p(4, 12, 8, 2, '#0f172a'); p(5, 12, 6, 1, '#475569'); p(5, 12, 3, 1, '#64748b');
      p(5, 11, 6, 1, '#334155');
      // Fluted iron post with specular edge
      p(6, 5, 4, 6, '#0f172a'); p(7, 5, 2, 6, '#334155'); p(7, 5, 1, 6, '#64748b');
      // Scrolled bracket cap + sloped roof
      p(4, 5, 8, 1, '#0f172a'); p(5, 5, 6, 1, '#475569');
      p(5, 1, 6, 1, '#0f172a'); p(6, 0, 4, 1, '#334155');
      // Glass-paned hexagonal lantern housing + warm glowing core + mullions
      p(4, 2, 8, 3, '#0f172a');
      p(5, 2, 6, 3, '#f59e0b');
      p(6, 2, 4, 3, '#fde047');
      p(7, 2, 2, 2, '#fffbeb');
      p(6, 2, 1, 3, '#334155'); p(9, 2, 1, 3, '#334155');
      return;
    }

    if (kind === 'founders_statue') {
      p(1, 13, 14, 2, 'rgba(0,0,0,0.40)');
      // 2-tier beveled granite pedestal + engraved bronze plaque
      p(2, 11, 12, 3, '#0f172a'); p(3, 11, 10, 2, '#475569'); p(3, 11, 6, 1, '#64748b');
      p(3, 9, 10, 2, '#0f172a'); p(4, 9, 8, 2, '#64748b'); p(4, 9, 4, 1, '#94a3b8');
      p(6, 10, 4, 1, '#fbbf24');
      // Cloaked founder figure silhouette (contour + stone-marble 3-tone shading)
      p(4, 4, 8, 5, '#1e293b'); p(5, 1, 6, 4, '#1e293b');
      p(5, 4, 6, 5, '#cbd5e1'); p(6, 4, 4, 4, '#e2e8f0');
      // Hood & sculpted head
      p(6, 1, 4, 3, '#cbd5e1'); p(6, 1, 2, 2, '#f8fafc');
      p(7, 2, 2, 1, '#475569');
      // Bronze kite shield on left
      p(3, 5, 3, 4, '#451a03'); p(4, 5, 2, 3, '#b45309'); p(4, 6, 1, 1, '#fbbf24');
      // Raised golden lantern/staff on right
      p(11, 2, 1, 7, '#78350f');
      p(10, 1, 3, 2, '#eab308'); p(11, 1, 1, 1, '#fef9c3');
      return;
    }

    if (kind === 'dice_table') {
      p(1, 13, 14, 2, 'rgba(0,0,0,0.36)');
      // Table legs + contour
      p(2, 10, 2, 4, '#1e120a'); p(12, 10, 2, 4, '#1e120a');
      p(3, 11, 1, 2, '#78350f'); p(12, 11, 1, 2, '#78350f');
      // Contoured rounded oak tabletop
      p(1, 4, 14, 7, '#1e120a'); p(2, 3, 12, 9, '#1e120a');
      p(2, 4, 12, 6, '#92400e'); p(2, 4, 12, 1, '#b45309');
      p(2, 9, 12, 2, '#5c280b');
      // Emerald felt gaming mat
      p(3, 5, 10, 4, '#052e16'); p(4, 5, 8, 4, '#166534'); p(4, 5, 5, 1, '#22c55e');
      // Two tiny white bone dice with 1px dark pips
      p(4, 6, 3, 3, '#0f172a'); p(4, 6, 2, 2, '#f8fafc'); p(4, 6, 1, 1, '#0f172a');
      p(8, 7, 2, 2, '#f8fafc'); p(9, 8, 1, 1, '#0f172a');
      // Tiny amber ale mug + brass coins
      p(11, 5, 2, 3, '#d97706'); p(11, 5, 2, 1, '#fef9c3');
      p(10, 6, 1, 1, '#eab308'); p(6, 8, 1, 1, '#fbbf24');
      return;
    }

    if (kind === 'bard_stage_l' || kind === 'bard_stage_r') {
      const isLeft = kind === 'bard_stage_l';
      // Stage front shadow & contoured planked timber deck
      p(0, 14, 16, 2, 'rgba(0,0,0,0.34)');
      p(0, 2, 16, 12, '#1e120a');
      p(0, 2, 16, 8, '#92400e');
      // Plank seams & highlight edge
      p(0, 2, 16, 1, '#b45309');
      p(0, 5, 16, 1, '#5c280b');
      p(0, 8, 16, 1, '#5c280b');
      p(0, 3, 6, 1, '#d97706'); p(8, 6, 6, 1, '#a16207');
      // Scalloped crimson front curtain + gold fringe
      p(0, 10, 16, 3, '#7f1d1d');
      p(0, 10, 16, 1, '#fbbf24');
      p(1, 11, 3, 2, '#dc2626'); p(6, 11, 4, 2, '#dc2626'); p(12, 11, 3, 2, '#dc2626');
      p(2, 13, 1, 1, '#eab308'); p(8, 13, 1, 1, '#eab308'); p(13, 13, 1, 1, '#eab308');
      // Turned corner post with brass cap
      const px0 = isLeft ? 0 : 13;
      p(px0, 0, 3, 10, '#1e120a');
      p(px0 + 1, 1, 1, 8, '#78350f');
      p(px0 + 1, 0, 1, 1, '#fbbf24');
      // Warm footlight accent on front lip
      p(isLeft ? 12 : 3, 9, 2, 1, '#fef08a');
      if (isLeft) {
        // Miniature lute + music stand
        p(6, 4, 4, 4, '#451a03'); p(7, 4, 3, 3, '#d97706'); p(8, 5, 1, 1, '#451a03');
        p(9, 2, 1, 3, '#78350f'); p(10, 2, 1, 1, '#fde68a');
        p(12, 4, 2, 3, '#334155'); p(12, 4, 2, 1, '#f8fafc');
      } else {
        // Mini banner accent on right corner post
        p(10, 3, 3, 4, '#1e293b'); p(10, 3, 3, 3, '#0284c7'); p(11, 4, 1, 1, '#fde047');
      }
      return;
    }

    if (kind === 'archery_butt') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.38)');
      // Angled timber tripod easel legs
      p(3, 9, 2, 5, '#1e120a'); p(11, 9, 2, 5, '#1e120a');
      p(4, 10, 1, 3, '#78350f'); p(11, 10, 1, 3, '#78350f');
      p(7, 11, 2, 3, '#5c280b');
      // Rounded braided-straw target boss contour & fill
      p(3, 2, 10, 9, '#1e120a'); p(2, 3, 12, 7, '#1e120a');
      p(3, 3, 10, 7, '#d97706'); p(4, 2, 8, 9, '#eab308');
      // Concentric target rings: white -> sky -> crimson -> gold bullseye
      p(4, 4, 8, 5, '#f8fafc'); p(5, 3, 6, 7, '#f8fafc');
      p(5, 4, 6, 5, '#38bdf8');
      p(6, 5, 4, 3, '#ef4444');
      p(7, 6, 2, 1, '#fef08a');
      // Fletched arrow stuck into right edge
      p(10, 4, 4, 1, '#451a03'); p(11, 3, 3, 1, '#78350f');
      p(13, 2, 2, 2, '#f8fafc'); p(14, 2, 1, 1, '#ef4444');
      return;
    }

    if (kind === 'pillory') {
      p(1, 13, 14, 2, 'rgba(0,0,0,0.40)');
      // Braced A-frame side posts + iron base bolts
      p(2, 3, 3, 11, '#1e120a'); p(11, 3, 3, 11, '#1e120a');
      p(3, 3, 1, 10, '#78350f'); p(12, 3, 1, 10, '#78350f');
      p(1, 11, 4, 2, '#451a03'); p(11, 11, 4, 2, '#451a03');
      p(2, 12, 1, 1, '#94a3b8'); p(13, 12, 1, 1, '#94a3b8');
      // Heavy hinged oak locking crossbeam
      p(1, 4, 14, 6, '#1e120a');
      p(1, 4, 14, 2, '#92400e'); p(1, 4, 14, 1, '#b45309');
      p(1, 6, 14, 1, '#451a03'); // horizontal split seam
      p(1, 7, 14, 2, '#78350f');
      // Iron hinge & latch
      p(1, 5, 1, 3, '#475569'); p(14, 5, 1, 3, '#475569');
      p(14, 6, 1, 1, '#cbd5e1');
      // Crisp dark arched neck cutout & flanking wrist cutouts
      p(6, 5, 4, 3, '#0f172a'); p(7, 4, 2, 4, '#0f172a');
      p(3, 5, 2, 2, '#0f172a'); p(11, 5, 2, 2, '#0f172a');
      return;
    }

    if (kind === 'arena_post') {
      // Sand base + shadow
      p(0, 0, 16, 16, '#b49463');
      p(3, 12, 10, 3, 'rgba(0,0,0,0.40)');
      // Thick contoured iron-banded corner post
      p(3, 2, 10, 12, '#1e120a');
      p(4, 3, 8, 10, '#78350f');
      p(4, 3, 3, 10, '#b45309');
      // Iron ring band + rope anchor knot
      p(4, 6, 8, 1, '#334155'); p(4, 10, 8, 1, '#334155');
      p(2, 5, 2, 2, '#e5d3a6'); p(12, 5, 2, 2, '#e5d3a6');
      // Beveled steel cap finial
      p(3, 1, 10, 2, '#0f172a'); p(4, 1, 8, 1, '#94a3b8'); p(4, 1, 3, 1, '#e2e8f0');
      return;
    }

    // --- v2.8.7: TOWN DECOR PACK (COSMETIC) ---
    if (kind === 'decor_lantern') {
      p(5, 13, 6, 2, 'rgba(0,0,0,0.34)');
      p(5, 12, 6, 2, '#0f172a'); p(6, 12, 4, 1, '#475569');
      p(7, 5, 2, 7, '#1e293b'); p(7, 5, 1, 7, '#475569');
      p(6, 5, 4, 1, '#0f172a');
      p(5, 2, 6, 3, '#0f172a'); p(6, 2, 4, 3, '#64748b'); p(7, 2, 2, 3, '#94a3b8');
      p(6, 1, 4, 1, '#0f172a'); p(7, 0, 2, 1, '#334155');
      return;
    }

    if (kind === 'decor_brazier') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.38)');
      p(4, 11, 8, 3, '#1e293b'); p(5, 11, 6, 2, '#475569'); p(5, 11, 3, 1, '#64748b');
      p(6, 8, 4, 3, '#334155'); p(6, 8, 2, 3, '#475569');
      p(2, 5, 12, 4, '#0f172a'); p(3, 6, 10, 2, '#475569'); p(3, 5, 10, 1, '#64748b');
      p(4, 5, 8, 2, '#1e120a'); p(5, 5, 6, 1, '#7c2d12');
      return;
    }

    if (kind === 'decor_banner_post') {
      p(5, 13, 6, 2, 'rgba(0,0,0,0.34)');
      p(6, 12, 4, 2, '#1e120a'); p(7, 12, 2, 1, '#78350f');
      p(4, 1, 2, 12, '#1e120a'); p(5, 1, 1, 12, '#78350f');
      p(4, 0, 2, 1, '#eab308');
      p(5, 2, 7, 2, '#1e120a'); p(5, 2, 6, 1, '#92400e');
      return;
    }

    if (kind === 'decor_flower_bed_bloom' || kind === 'decor_flower_bed_autumn' || kind === 'decor_flower_bed_winter') {
      p(1, 13, 14, 2, 'rgba(0,0,0,0.22)');
      p(1, 5, 14, 9, '#2b1c11'); p(2, 6, 12, 7, '#451a03');
      p(2, 6, 12, 7, kind === 'decor_flower_bed_winter' ? '#334155' : (kind === 'decor_flower_bed_autumn' ? '#3f2e16' : '#14532d'));
      p(3, 7, 10, 5, kind === 'decor_flower_bed_winter' ? '#475569' : (kind === 'decor_flower_bed_autumn' ? '#4d3b1b' : '#15803d'));
      if (kind === 'decor_flower_bed_bloom') {
        p(3, 7, 2, 2, '#f472b6'); p(4, 7, 1, 1, '#fef08a');
        p(7, 6, 2, 2, '#fbbf24'); p(8, 6, 1, 1, '#fffbeb');
        p(11, 7, 2, 2, '#a78bfa'); p(11, 8, 1, 1, '#f8fafc');
        p(5, 10, 2, 2, '#fb7185'); p(10, 10, 2, 2, '#38bdf8');
        p(8, 10, 1, 1, '#4ade80');
      } else if (kind === 'decor_flower_bed_autumn') {
        p(3, 7, 2, 2, '#b45309'); p(7, 6, 2, 2, '#c2410c');
        p(11, 7, 2, 2, '#a16207'); p(5, 10, 2, 2, '#991b1b');
        p(10, 10, 2, 2, '#d97706'); p(8, 9, 1, 1, '#ca8a04');
      } else {
        p(2, 6, 12, 2, '#cbd5e1'); p(3, 6, 8, 1, '#f1f5f9');
        p(4, 9, 3, 2, '#94a3b8'); p(9, 10, 4, 2, '#cbd5e1');
        p(6, 7, 2, 1, '#64748b'); p(11, 8, 2, 1, '#e2e8f0');
      }
      p(1, 5, 14, 1, '#78350f'); p(1, 13, 14, 1, '#78350f');
      p(1, 5, 1, 9, '#5c280b'); p(14, 5, 1, 9, '#5c280b');
      return;
    }

    if (kind === 'decor_hedge') {
      p(1, 12, 14, 3, 'rgba(0,0,0,0.34)');
      p(1, 4, 14, 10, '#0f2918');
      p(2, 5, 12, 8, '#14532d');
      p(2, 4, 12, 6, '#15803d');
      p(3, 4, 10, 3, '#16a34a');
      p(3, 5, 2, 1, '#4ade80'); p(7, 4, 3, 1, '#4ade80'); p(11, 6, 2, 1, '#22c55e');
      p(4, 8, 2, 1, '#22c55e'); p(9, 9, 2, 1, '#14532d');
      return;
    }

    if (kind === 'decor_fountain') {
      p(1, 13, 14, 2, 'rgba(0,0,0,0.38)');
      p(2, 6, 12, 8, '#1e293b'); p(1, 8, 14, 5, '#1e293b');
      p(2, 8, 12, 4, '#64748b'); p(3, 7, 10, 5, '#94a3b8');
      p(3, 8, 10, 3, '#0284c7'); p(4, 8, 8, 2, '#0ea5e9');
      p(6, 5, 4, 5, '#475569'); p(7, 3, 2, 5, '#cbd5e1'); p(6, 5, 4, 1, '#94a3b8');
      p(7, 2, 2, 1, '#e0f2fe');
      return;
    }

    if (kind === 'decor_bench') {
      p(2, 12, 12, 2, 'rgba(0,0,0,0.32)');
      p(3, 10, 2, 3, '#1e120a'); p(11, 10, 2, 3, '#1e120a');
      p(2, 7, 12, 4, '#1e120a');
      p(2, 7, 12, 1, '#b45309'); p(2, 8, 12, 2, '#92400e'); p(2, 10, 12, 1, '#5c280b');
      p(2, 4, 12, 2, '#1e120a'); p(3, 4, 10, 1, '#b45309'); p(3, 5, 10, 1, '#78350f');
      p(3, 6, 1, 2, '#451a03'); p(12, 6, 1, 2, '#451a03');
      return;
    }

    if (kind === 'decor_fence' || kind.indexOf('decor_fence_') === 0) {
      const mask = kind === 'decor_fence' ? 0 : (parseInt(kind.slice(12), 10) || 0);
      // Soft ground shadow
      if (mask === 0) {
        p(2, 12, 12, 2, 'rgba(0,0,0,0.28)');
        // Isolated short horizontal E-W fence section with end caps
        p(2, 6, 12, 2, '#1e120a'); p(2, 6, 12, 1, '#92400e');
        p(2, 10, 12, 2, '#1e120a'); p(2, 10, 12, 1, '#78350f');
        p(2, 5, 2, 8, '#1e120a'); p(3, 5, 1, 7, '#a16207');
        p(12, 5, 2, 8, '#1e120a'); p(12, 5, 1, 7, '#a16207');
      } else {
        // Vertical N rail (center y=8 -> north edge y=0)
        if (mask & 1) {
          p(6, 0, 4, 8, 'rgba(0,0,0,0.18)');
          p(6, 0, 4, 8, '#1e120a');
          p(7, 0, 2, 8, '#92400e');
          p(7, 0, 1, 8, '#b45309');
        }
        // Vertical S rail (center y=8 -> south edge y=16)
        if (mask & 4) {
          p(6, 8, 4, 8, 'rgba(0,0,0,0.20)');
          p(6, 8, 4, 8, '#1e120a');
          p(7, 8, 2, 8, '#78350f');
          p(7, 8, 1, 8, '#92400e');
        }
        // Horizontal W rails (west edge x=0 -> center x=8)
        if (mask & 8) {
          p(0, 12, 8, 2, 'rgba(0,0,0,0.26)');
          p(0, 6, 8, 2, '#1e120a'); p(0, 6, 8, 1, '#92400e');
          p(0, 10, 8, 2, '#1e120a'); p(0, 10, 8, 1, '#78350f');
        }
        // Horizontal E rails (center x=8 -> east edge x=16)
        if (mask & 2) {
          p(8, 12, 8, 2, 'rgba(0,0,0,0.26)');
          p(8, 6, 8, 2, '#1e120a'); p(8, 6, 8, 1, '#92400e');
          p(8, 10, 8, 2, '#1e120a'); p(8, 10, 8, 1, '#78350f');
        }
      }
      // Central wooden fence post (drawn last so connecting rails tuck cleanly behind)
      p(5, 13, 6, 2, 'rgba(0,0,0,0.32)');
      p(6, 4, 4, 10, '#1e120a');
      p(7, 5, 2, 8, '#92400e');
      p(7, 5, 1, 8, '#b45309');
      p(6, 4, 4, 1, '#d97706');
      return;
    }

    if (kind === 'decor_signpost') {
      p(5, 13, 6, 2, 'rgba(0,0,0,0.32)');
      p(7, 2, 2, 12, '#1e120a'); p(7, 2, 1, 11, '#78350f');
      p(2, 3, 10, 3, '#1e120a'); p(3, 3, 8, 2, '#b45309'); p(11, 4, 1, 1, '#b45309');
      p(5, 7, 9, 3, '#1e120a'); p(6, 7, 7, 2, '#92400e'); p(13, 8, 1, 1, '#92400e');
      p(7, 1, 2, 1, '#d97706');
      return;
    }

    if (kind === 'decor_barrel_cluster') {
      p(1, 13, 14, 2, 'rgba(0,0,0,0.35)');
      // Wooden crate (right)
      p(8, 6, 7, 8, '#1e120a'); p(9, 7, 5, 6, '#92400e'); p(9, 7, 5, 1, '#b45309');
      p(9, 9, 5, 1, '#451a03'); p(10, 8, 3, 4, '#78350f');
      // Round iron-hooped barrel (left)
      p(2, 5, 6, 9, '#1e120a'); p(3, 6, 4, 7, '#78350f'); p(3, 5, 4, 2, '#b45309');
      p(2, 7, 6, 1, '#334155'); p(2, 11, 6, 1, '#334155');
      return;
    }

    // --- v2.8.12: 20-Piece Living Town Maturity Ambient Clutter (walkable 16x16 pixel art) ---
    // Residential Yard Pool (1..10)
    if (kind === 'amb_clothesline') {
      p(1, 13, 3, 1, 'rgba(0,0,0,0.25)'); p(12, 13, 3, 1, 'rgba(0,0,0,0.25)');
      p(2, 4, 2, 10, '#1e120a'); p(2, 4, 1, 9, '#78350f');
      p(12, 4, 2, 10, '#1e120a'); p(12, 4, 1, 9, '#78350f');
      p(3, 5, 10, 1, '#d6c7ad');
      // Linen tunic & dyed shirt hanging
      p(4, 6, 3, 4, '#e2e8f0'); p(4, 6, 1, 1, '#cbd5e1');
      p(8, 6, 3, 4, '#60a5fa'); p(9, 6, 1, 3, '#3b82f6');
      p(4, 5, 1, 1, '#92400e'); p(6, 5, 1, 1, '#92400e');
      p(8, 5, 1, 1, '#92400e'); p(10, 5, 1, 1, '#92400e');
      return;
    }
    if (kind === 'amb_rain_barrel') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.32)');
      p(4, 5, 8, 9, '#1e120a'); p(5, 6, 6, 7, '#78350f'); p(5, 6, 2, 7, '#92400e');
      p(4, 7, 8, 1, '#334155'); p(4, 11, 8, 1, '#334155');
      p(5, 5, 6, 2, '#0ea5e9'); p(6, 5, 3, 1, '#7dd3fc');
      return;
    }
    if (kind === 'amb_chopping_block') {
      p(3, 13, 10, 2, 'rgba(0,0,0,0.3)');
      p(4, 8, 7, 6, '#1e120a'); p(5, 9, 5, 4, '#78350f'); p(5, 8, 5, 2, '#d6b88d'); p(6, 9, 3, 1, '#b48a5a');
      // Split log beside stump
      p(10, 11, 4, 3, '#1e120a'); p(11, 12, 2, 1, '#a16207');
      // Wedged hatchet
      p(7, 4, 1, 5, '#b45309'); p(8, 5, 3, 3, '#94a3b8'); p(10, 6, 1, 2, '#e2e8f0');
      return;
    }
    if (kind === 'amb_stepping_stones') {
      p(2, 10, 4, 3, '#475569'); p(3, 10, 2, 1, '#94a3b8');
      p(7, 6, 5, 3, '#64748b'); p(8, 6, 3, 1, '#cbd5e1');
      p(10, 11, 4, 3, '#475569'); p(11, 11, 2, 1, '#94a3b8');
      p(3, 5, 3, 2, '#64748b'); p(6, 9, 1, 1, '#3f6212'); p(10, 10, 1, 1, '#4d7c0f');
      return;
    }
    if (kind === 'amb_clay_pots') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.28)');
      p(3, 9, 4, 5, '#1e120a'); p(4, 10, 2, 3, '#c2410c'); p(4, 9, 2, 1, '#ea580c');
      p(8, 7, 5, 7, '#1e120a'); p(9, 8, 3, 5, '#9a3412'); p(9, 7, 3, 1, '#fb923c');
      p(9, 5, 3, 2, '#22c55e'); p(10, 4, 1, 2, '#4ade80');
      p(5, 7, 1, 2, '#16a34a');
      return;
    }
    if (kind === 'amb_wash_tub') {
      p(2, 12, 12, 2, 'rgba(0,0,0,0.3)');
      p(2, 7, 12, 6, '#1e120a'); p(3, 8, 10, 4, '#78350f');
      p(2, 10, 12, 1, '#334155');
      p(3, 7, 10, 2, '#bae6fd'); p(5, 7, 3, 1, '#f8fafc'); p(9, 8, 2, 1, '#e0f2fe');
      return;
    }
    if (kind === 'amb_kitchen_garden' || kind === 'amb_kitchen_garden_winter') {
      const isWin = kind === 'amb_kitchen_garden_winter';
      p(1, 13, 14, 2, 'rgba(0,0,0,0.28)');
      p(1, 5, 14, 9, '#1e120a'); p(2, 6, 12, 7, '#78350f');
      p(3, 7, 10, 5, isWin ? '#cbd5e1' : '#3b2416');
      if (isWin) {
        p(4, 8, 2, 1, '#e2e8f0'); p(9, 9, 3, 1, '#f1f5f9'); p(6, 7, 2, 1, '#64748b');
      } else {
        p(4, 8, 2, 2, '#15803d'); p(5, 8, 1, 1, '#4ade80');
        p(7, 8, 2, 2, '#16a34a'); p(8, 8, 1, 1, '#86efac');
        p(10, 8, 2, 2, '#15803d'); p(11, 9, 1, 1, '#f97316');
      }
      return;
    }
    if (kind === 'amb_porch_stool') {
      p(3, 12, 10, 2, 'rgba(0,0,0,0.28)');
      p(4, 9, 2, 4, '#451a03'); p(10, 9, 2, 4, '#451a03');
      p(3, 7, 10, 3, '#1e120a'); p(4, 7, 8, 2, '#b45309'); p(4, 7, 8, 1, '#d97706');
      return;
    }
    if (kind === 'amb_birdhouse_post') {
      p(6, 13, 4, 2, 'rgba(0,0,0,0.28)');
      p(7, 6, 2, 8, '#1e120a'); p(7, 6, 1, 7, '#78350f');
      p(5, 3, 6, 4, '#1e120a'); p(6, 4, 4, 2, '#d6b88d');
      p(4, 2, 8, 2, '#7f1d1d'); p(6, 1, 4, 1, '#991b1b');
      p(7, 4, 2, 1, '#0f172a');
      return;
    }
    if (kind === 'amb_firewood_rack') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.32)');
      p(2, 6, 2, 8, '#1e120a'); p(12, 6, 2, 8, '#1e120a');
      p(3, 7, 10, 1, '#78350f');
      // Stacked cut logs
      p(4, 10, 8, 3, '#5c280b'); p(4, 11, 2, 1, '#d6b88d'); p(7, 11, 2, 1, '#b48a5a'); p(10, 11, 2, 1, '#d6b88d');
      p(4, 8, 8, 2, '#78350f'); p(5, 8, 2, 1, '#d6b88d'); p(9, 8, 2, 1, '#b48a5a');
      p(2, 5, 12, 2, '#451a03'); p(3, 5, 10, 1, '#92400e');
      return;
    }
    // Work-Yard & Waterfront Pool (11..15)
    if (kind === 'amb_coiled_nets') {
      p(2, 12, 12, 2, 'rgba(0,0,0,0.3)');
      p(2, 8, 8, 5, '#1e120a'); p(3, 9, 6, 3, '#a89268'); p(4, 9, 2, 1, '#d6c7ad'); p(6, 11, 2, 1, '#78633e');
      p(10, 9, 4, 4, '#1e120a'); p(11, 10, 2, 2, '#78350f'); p(11, 9, 2, 1, '#38bdf8');
      return;
    }
    if (kind === 'amb_moored_rowboat') {
      p(1, 12, 14, 2, 'rgba(0,0,0,0.34)');
      p(1, 7, 14, 5, '#1e120a'); p(2, 8, 12, 3, '#78350f');
      p(3, 8, 10, 1, '#b45309'); p(4, 9, 1, 2, '#451a03'); p(10, 9, 1, 2, '#451a03');
      p(0, 9, 2, 1, '#d6c7ad');
      return;
    }
    if (kind === 'amb_coal_sacks') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.34)');
      p(2, 7, 6, 7, '#1e120a'); p(3, 8, 4, 5, '#6b5344'); p(4, 7, 2, 2, '#1e293b');
      p(7, 8, 6, 6, '#1e120a'); p(8, 9, 4, 4, '#524034'); p(9, 8, 2, 1, '#0f172a');
      p(11, 5, 2, 5, '#475569'); p(12, 5, 1, 1, '#94a3b8');
      return;
    }
    if (kind === 'amb_quench_trough') {
      p(2, 12, 12, 2, 'rgba(0,0,0,0.32)');
      p(2, 6, 12, 7, '#1e293b'); p(3, 7, 10, 5, '#475569'); p(3, 7, 10, 1, '#94a3b8');
      p(4, 8, 8, 2, '#0284c7'); p(5, 8, 3, 1, '#7dd3fc');
      return;
    }
    if (kind === 'amb_hay_bale') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.3)');
      p(2, 6, 11, 7, '#1e120a'); p(3, 7, 9, 5, '#ca8a04'); p(3, 7, 9, 2, '#facc15');
      p(5, 7, 1, 5, '#713f12'); p(9, 7, 1, 5, '#713f12');
      p(12, 10, 2, 1, '#eab308');
      return;
    }
    // Civic & Roadside Pool (16..20)
    if (kind === 'amb_ale_kegs') {
      p(1, 13, 14, 2, 'rgba(0,0,0,0.34)');
      p(2, 11, 12, 2, '#451a03');
      p(2, 6, 5, 6, '#1e120a'); p(3, 7, 3, 4, '#78350f'); p(2, 8, 5, 1, '#334155');
      p(9, 6, 5, 6, '#1e120a'); p(10, 7, 3, 4, '#92400e'); p(9, 8, 5, 1, '#334155');
      p(5, 3, 6, 5, '#1e120a'); p(6, 4, 4, 3, '#b45309'); p(5, 5, 6, 1, '#334155');
      return;
    }
    if (kind === 'amb_hitching_post') {
      p(2, 13, 12, 1, 'rgba(0,0,0,0.28)');
      p(3, 6, 2, 8, '#1e120a'); p(3, 6, 1, 7, '#78350f');
      p(11, 6, 2, 8, '#1e120a'); p(11, 6, 1, 7, '#78350f');
      p(2, 6, 12, 2, '#1e120a'); p(3, 6, 10, 1, '#b45309');
      p(6, 8, 1, 3, '#d6c7ad'); p(7, 10, 2, 1, '#d6c7ad');
      return;
    }
    if (kind === 'amb_notice_post') {
      p(3, 13, 10, 2, 'rgba(0,0,0,0.32)');
      p(4, 9, 2, 5, '#451a03'); p(10, 9, 2, 5, '#451a03');
      p(3, 3, 10, 7, '#1e120a'); p(4, 4, 8, 5, '#78350f');
      p(2, 2, 12, 2, '#451a03'); p(3, 2, 10, 1, '#92400e');
      // Pinned parchment notices
      p(5, 5, 2, 3, '#fef3c7'); p(8, 5, 3, 2, '#e2e8f0'); p(8, 8, 2, 1, '#fde68a');
      return;
    }
    if (kind === 'amb_milestone') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.32)');
      p(5, 6, 6, 8, '#1e293b'); p(6, 5, 4, 1, '#1e293b');
      p(6, 6, 4, 7, '#94a3b8'); p(6, 6, 2, 6, '#cbd5e1');
      p(7, 8, 2, 1, '#475569'); p(7, 10, 2, 1, '#475569');
      p(5, 12, 2, 1, '#3f6212');
      return;
    }
    if (kind === 'amb_wildflower_clump' || kind === 'amb_wildflower_clump_autumn' || kind === 'amb_wildflower_clump_winter') {
      if (kind === 'amb_wildflower_clump_winter') {
        p(4, 10, 3, 2, '#64748b'); p(9, 11, 3, 2, '#64748b');
        p(5, 9, 2, 1, '#e2e8f0'); p(9, 10, 2, 1, '#f1f5f9');
        p(7, 8, 1, 3, '#475569');
        return;
      }
      const isAut = kind === 'amb_wildflower_clump_autumn';
      p(3, 9, 10, 4, isAut ? '#4d7c0f' : '#15803d');
      p(4, 8, 2, 2, isAut ? '#d97706' : '#f472b6');
      p(8, 7, 2, 2, isAut ? '#ea580c' : '#fde047');
      p(11, 9, 2, 2, isAut ? '#b45309' : '#e0f2fe');
      p(6, 10, 2, 2, isAut ? '#eab308' : '#a78bfa');
      return;
    }
  }

  function ensurePropSprites(S) {
    if (_propSpritesBaked && _propSpriteSize === S) return;
    _propSpriteSize = S;
    _propSpritesBaked = true;
    if (typeof document === 'undefined' || !document.createElement) return;
    const scale = S / 16;
    for (let i = 0; i < PROP_SPRITE_KEYS.length; i++) {
      const key = PROP_SPRITE_KEYS[i];
      try {
        const cv = document.createElement('canvas');
        cv.width = S;
        cv.height = S;
        const c2 = cv.getContext && cv.getContext('2d');
        if (!c2) { _propSpriteCache[key] = null; continue; }
        c2.clearRect(0, 0, S, S);
        if (scale !== 1) {
          c2.save();
          c2.scale(scale, scale);
          paintPixelProp(c2, key, 0, 0);
          c2.restore();
        } else {
          paintPixelProp(c2, key, 0, 0);
        }
        _propSpriteCache[key] = cv;
      } catch (_) {
        _propSpriteCache[key] = null;
      }
    }
  }

  function bakeAmbientClutterLayer(targetCtx, S, season) {
    const w = App.world;
    const keys = Sim.AMBIENT_CLUTTER_KEYS;
    if (!targetCtx || !w || !w.ambientClutterGrid || !keys) return;
    ensurePropSprites(S);
    const ag = w.ambientClutterGrid;
    const W = w.w;
    const H = w.h;
    const isWin = season === 'Winter';
    const isAut = season === 'Autumn';
    for (let y = 0; y < H; y++) {
      const off = y * W;
      const py = y * S;
      for (let x = 0; x < W; x++) {
        const cid = ag[off + x];
        if (cid <= 0 || cid >= keys.length) continue;
        let k = keys[cid];
        if (!k) continue;
        if (cid === 7 && isWin) k = 'amb_kitchen_garden_winter';
        else if (cid === 20) {
          if (isWin) k = 'amb_wildflower_clump_winter';
          else if (isAut) k = 'amb_wildflower_clump_autumn';
        }
        blitPropSprite(targetCtx, k, x * S, py, S);
      }
    }
  }

  function blitPropSprite(targetCtx, key, px, py, S) {
    const sp = _propSpriteCache[key];
    if (sp && targetCtx.drawImage) {
      targetCtx.drawImage(sp, px, py);
    } else if (S === 16) {
      paintPixelProp(targetCtx, key, px, py);
    } else {
      targetCtx.save();
      targetCtx.translate(px, py);
      targetCtx.scale(S / 16, S / 16);
      paintPixelProp(targetCtx, key, 0, 0);
      targetCtx.restore();
    }
  }

  function bakeTerrainCache() {
    const S = cfg.TILE_SIZE;
    const T = cfg.TILES;
    ensurePropSprites(S);
    tctx.clearRect(0, 0, terrainCacheCanvas.width, terrainCacheCanvas.height);

    const season = App.world.season || 'Spring';
    const seasonProg = App.world.seasonProgress || 0;
    const snowCover = App.world.snowCover || 0;
    const sg = App.world.snowGrid;
    const W = App.world.w;
    const H = App.world.h;
    const isSpring = season === 'Spring';
    const isAutumn = season === 'Autumn';
    const isWinter = season === 'Winter';
    const showShoreIce = App.world.ambientTemp < -4;

    for (let y = 0; y < App.world.h; y++) {
      const row = App.world.grid[y];
      const rowOff = y * W;
      for (let x = 0; x < W; x++) {
        const tile = row[x];
        const tp = tile.type;
        const px = x * S;
        const py = y * S;
        const h = tileHash(x, y);
        const variant = h & 7;
        const cellSnow = sg ? sg[rowOff + x] : snowCover;
        const snowQ = cellSnow >= 0.05 ? Math.min(15, Math.max(1, (cellSnow * 15.99) | 0)) : 0;
        const roadKind = App.world.roadGrid ? App.world.roadGrid[rowOff + x] : 0;

        // 1A. Base Ground / Water / Indoor Floor / Cobble Trade Road / 16-Step Snow LUT Blit
        if (tp === T.WATER || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) {
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.WATER * S, S, S, px, py, S, S);

          const landN = y > 0 && App.world.grid[y - 1][x].type !== T.WATER && App.world.grid[y - 1][x].type !== T.WOOD_BRIDGE && App.world.grid[y - 1][x].type !== T.STONE_BRIDGE;
          const landS = y + 1 < App.world.h && App.world.grid[y + 1][x].type !== T.WATER && App.world.grid[y + 1][x].type !== T.WOOD_BRIDGE && App.world.grid[y + 1][x].type !== T.STONE_BRIDGE;
          const landW = x > 0 && row[x - 1].type !== T.WATER && row[x - 1].type !== T.WOOD_BRIDGE && row[x - 1].type !== T.STONE_BRIDGE;
          const landE = x + 1 < W && row[x + 1].type !== T.WATER && row[x + 1].type !== T.WOOD_BRIDGE && row[x + 1].type !== T.STONE_BRIDGE;

          if (landN) {
            tctx.fillStyle = '#2a221a';
            tctx.fillRect(px, py, S, 2);
            tctx.fillStyle = 'rgba(20, 38, 56, 0.55)';
            tctx.fillRect(px, py + 2, S, 2);
            if ((h & 3) === 0) {
              tctx.fillStyle = '#4b5563';
              tctx.fillRect(px + ((h >>> 4) % 12), py + 1, 2, 1);
            }
          }
          if (landS) {
            tctx.fillStyle = '#241d16';
            tctx.fillRect(px, py + S - 2, S, 2);
            if ((h & 3) === 1) {
              tctx.fillStyle = '#525c69';
              tctx.fillRect(px + ((h >>> 6) % 12), py + S - 2, 2, 1);
            }
          }
          if (landW) {
            tctx.fillStyle = '#261f18';
            tctx.fillRect(px, py, 2, S);
          }
          if (landE) {
            tctx.fillStyle = '#261f18';
            tctx.fillRect(px + S - 2, py, 2, S);
          }

          if (showShoreIce && tp === T.WATER && (landN || landS || landW || landE)) {
            const freezeStrength = Math.min(1.0, (-3.5 - App.world.ambientTemp) / 11);
            const iceAlpha = Math.min(0.80, 0.32 + freezeStrength * 0.48);
            const jag1 = 2 + (h & 1) + (freezeStrength > 0.55 ? 1 : 0);
            const jag2 = 2 + ((h >>> 2) & 1) + (freezeStrength > 0.55 ? 1 : 0);
            tctx.globalAlpha = iceAlpha;
            if (landN) {
              tctx.fillStyle = '#e2ecf5';
              tctx.fillRect(px, py + 1, S, 2);
              tctx.fillStyle = '#93c5fd';
              tctx.fillRect(px + (h % 4), py + 3, 6, jag1 - 1);
              tctx.fillStyle = '#cbd5e1';
              tctx.fillRect(px + 9, py + 3, 5, Math.max(1, jag2 - 2));
            }
            if (landS) {
              tctx.fillStyle = '#e2ecf5';
              tctx.fillRect(px, py + S - 3, S, 2);
              tctx.fillStyle = '#93c5fd';
              tctx.fillRect(px + ((h >>> 3) % 5), py + S - 2 - jag1, 6, jag1 - 1);
              tctx.fillStyle = '#cbd5e1';
              tctx.fillRect(px + 10, py + S - 4, 4, 1);
            }
            if (landW) {
              tctx.fillStyle = '#e2ecf5';
              tctx.fillRect(px + 1, py, 2, S);
              tctx.fillStyle = '#93c5fd';
              tctx.fillRect(px + 3, py + ((h >>> 5) % 7), Math.max(1, jag2 - 1), 6);
            }
            if (landE) {
              tctx.fillStyle = '#e2ecf5';
              tctx.fillRect(px + S - 3, py, 2, S);
              tctx.fillStyle = '#93c5fd';
              tctx.fillRect(px + S - 2 - jag1, py + ((h >>> 6) % 7), Math.max(1, jag1 - 1), 6);
            }
            tctx.globalAlpha = 1.0;
          }
        } else if (tile.isIndoors || (tp.isDoor && tile.doorRoomId > 0)) {
          const effRoomId = tile.isIndoors ? tile.roomId : tile.doorRoomId;
          const rmObj = effRoomId > 0 && App.world.rooms ? App.world.rooms[effRoomId - 1] : null;
          const rmRole = rmObj ? ((App.world.getRoomRole && App.world.getRoomRole(rmObj)) || rmObj.role || '') : '';
          const estObj = (rmObj && rmObj.estateId > 0)
            ? (App.world.getEstateById ? App.world.getEstateById(rmObj.estateId) : (App.world.estates && App.world.estates[rmObj.estateId - 1]))
            : null;
          const useStoneFloor = tp === T.STONE_FLOOR || tp === T.HALL_CARPET || rmRole === 'larder' ||
            Boolean(estObj && (estObj.isStoneManor || estObj.isAllStone || estObj.isGaol || estObj.isMootHall));
          const floorRow = useStoneFloor ? ATLAS_ROW.INDOOR_STONE : ATLAS_ROW.INDOOR_PLANKS;
          tctx.drawImage(atlasCanvas, variant * S, floorRow * S, S, S, px, py, S, S);

          // v2.4.0c: Readable room-role interior flooring (integer-pixel, zero-GC)
          if (tile.isIndoors && rmObj) {
            if (rmRole === 'gaol') {
              tctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
              tctx.fillRect(px, py, S, S);
            } else if (rmRole === 'moot_hall') {
              tctx.fillStyle = 'rgba(217, 119, 6, 0.11)';
              tctx.fillRect(px, py, S, S);
              // Raised 3-tile stone-flagged dais platform flanking COUNCIL_DAIS
              if (App.world.mootHall && y === App.world.mootHall.daisY && Math.abs(x - App.world.mootHall.daisX) <= 1) {
                tctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
                tctx.fillRect(px, py, S, S);
                tctx.fillStyle = '#d97706';
                tctx.fillRect(px, py + S - 1.5, S, 1.5);
              }
            } else if (rmRole === 'tavern') {
              tctx.fillStyle = 'rgba(180, 95, 24, 0.16)';
              tctx.fillRect(px, py, S, S);
            } else if (rmRole === 'larder') {
              // Cool slate flagstone cellar floor
              tctx.fillStyle = 'rgba(30, 58, 86, 0.22)';
              tctx.fillRect(px, py, S, S);
              tctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
              tctx.fillRect(px, py + 7, S, 1);
              tctx.fillRect(px + ((y & 1) ? 5 : 10), py, 1, 7);
              tctx.fillRect(px + ((y & 1) ? 11 : 4), py + 8, 1, 8);
              tctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
              tctx.fillRect(px + 1, py + 1, S - 2, 1);
              tctx.fillRect(px + 1, py + 9, S - 2, 1);
            } else if (rmRole === 'hearth') {
              // Tight dark warm-slate ashlar hearth pad: hearth tile base + 4px lip directly in front of firebox
              if (tp === T.HEARTH) {
                tctx.fillStyle = '#334155';
                tctx.fillRect(px, py, S, S);
                tctx.fillStyle = '#475569';
                tctx.fillRect(px + 1, py + 1, S - 2, S - 2);
                tctx.fillStyle = '#64748b';
                tctx.fillRect(px + 1, py + 1, S - 2, 1);
                tctx.fillRect(px + 1, py + S - 2, S - 2, 1);
              } else if (y > 0 && !Sim.isAnyDoorTile(tp) && !Sim.isWallTile(tp)) {
                const ntH = App.world.grid[y - 1][x];
                if (ntH && ntH.roomId === rmObj.id && ntH.type === T.HEARTH) {
                  tctx.fillStyle = '#272e3a';
                  tctx.fillRect(px + 2, py, S - 4, 4);
                  tctx.fillStyle = '#3b4252';
                  tctx.fillRect(px + 2, py, S - 4, 3);
                  tctx.fillStyle = '#525c6b';
                  tctx.fillRect(px + 3, py, S - 6, 1);
                }
              }
            } else if (rmRole === 'bedchamber') {
              // Seamless woven room carpet seeded deterministically by estateId (v2.8.7b)
              tctx.fillStyle = 'rgba(130, 74, 40, 0.06)';
              tctx.fillRect(px, py, S, S);
              if (isBedchamberRugTile(App.world, x, y, rmObj)) {
                const rugMask = getRugNeighborMask(App.world, x, y, rmObj);
                const rIdx = rmObj.estateId || rmObj.id || 0;
                drawSeamlessBedchamberRug(tctx, px, py, S, rIdx, rugMask);
              }
            } else if (rmRole === 'workshop') {
              // Swept plank/stone-inlay flooring + calling-bench corner accent
              tctx.fillStyle = 'rgba(71, 85, 105, 0.28)';
              tctx.fillRect(px + 3, py + 3, S - 6, S - 6);
              tctx.fillStyle = '#64748b';
              tctx.fillRect(px + 3, py + 3, S - 6, 1);
              tctx.fillRect(px + 3, py + S - 4, S - 6, 1);
              let benchKind = 0; // 1=forge, 2=apothecary, 3=ledger/study
              for (let dyW = -1; dyW <= 1 && benchKind === 0; dyW++) {
                const nyW = y + dyW;
                if (nyW < 0 || nyW >= App.world.h) continue;
                const rowW = App.world.grid[nyW];
                for (let dxW = -1; dxW <= 1; dxW++) {
                  const nxW = x + dxW;
                  if (nxW < 0 || nxW >= W) continue;
                  const ntW = rowW[nxW];
                  if (!ntW || ntW.roomId !== rmObj.id) continue;
                  const ntp = ntW.type;
                  if (ntp === T.BLOOMERY || ntp === T.ANVIL || ntp === T.FORGE_LEDGER || ntp === T.ARMORY_RACK) {
                    benchKind = 1; break;
                  } else if (ntp === T.ALEMBIC || ntp === T.APOTHECARY_SHELF || ntp === T.ALCHEMY_LEDGER) {
                    benchKind = 2; break;
                  } else if (ntp === T.SEED_LEDGER || ntp === T.CASE_LEDGER || ntp === T.MORGUE_SLAB) {
                    benchKind = 3; break;
                  }
                }
              }
              if (benchKind === 1) {
                tctx.fillStyle = 'rgba(234, 88, 12, 0.22)';
                tctx.fillRect(px + 1, py + 1, S - 2, S - 2);
                tctx.fillStyle = '#f97316';
                tctx.fillRect(px + 2, py + 2, 2, 2);
              } else if (benchKind === 2) {
                tctx.fillStyle = 'rgba(20, 184, 166, 0.22)';
                tctx.fillRect(px + 1, py + 1, S - 2, S - 2);
                tctx.fillStyle = '#2dd4bf';
                tctx.fillRect(px + 2, py + 2, 2, 2);
              } else if (benchKind === 3) {
                tctx.fillStyle = 'rgba(217, 119, 6, 0.18)';
                tctx.fillRect(px + 1, py + 1, S - 2, S - 2);
                tctx.fillStyle = '#fbbf24';
                tctx.fillRect(px + 2, py + 2, 2, 2);
              } else {
                tctx.fillStyle = 'rgba(20, 184, 166, 0.08)';
                tctx.fillRect(px + 1, py + 1, S - 2, S - 2);
              }
            } else if (estObj && estObj.isStoneManor) {
              tctx.fillStyle = 'rgba(251, 191, 36, 0.06)';
              tctx.fillRect(px, py, S, S);
            }
          }

          tctx.fillStyle = 'rgba(8, 5, 3, 0.38)';
          if (y > 0 && Sim.isSolidWallTile(App.world.grid[y - 1][x].type)) {
            tctx.fillRect(px, py, S, 3);
          }
          if (y + 1 < App.world.h && Sim.isSolidWallTile(App.world.grid[y + 1][x].type)) {
            tctx.fillRect(px, py + S - 2, S, 2);
          }
          if (x > 0 && Sim.isSolidWallTile(row[x - 1].type)) {
            tctx.fillRect(px, py, 2, S);
          }
          if (x + 1 < W && Sim.isSolidWallTile(row[x + 1].type)) {
            tctx.fillRect(px + S - 2, py, 2, S);
          }
        } else if (tp === T.COBBLE_ROAD || roadKind === 2) {
          // v1.2.0: Flat Earth-Set Cobble Trade Road — no 3D top bevel or dark wall box so roads read cleanly as flat ground flagstones!
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.DIRT * S, S, S, px, py, S, S);
          const isRoadJoin = (tx, ty) => {
            if (tx < 0 || ty < 0 || tx >= W || ty >= App.world.h) return false;
            const nt = App.world.grid[ty][tx].type;
            const nr = App.world.roadGrid ? App.world.roadGrid[ty * W + tx] : 0;
            return nt === T.COBBLE_ROAD || nr > 0 || Sim.isAnyDoorTile(nt) || nt === T.WOOD_BRIDGE || nt === T.STONE_BRIDGE;
          };
          const cN = isRoadJoin(x, y - 1);
          const cS = isRoadJoin(x, y + 1);
          const cW = isRoadJoin(x - 1, y);
          const cE = isRoadJoin(x + 1, y);
          const padL = cW ? 0 : 2;
          const padR = cE ? 0 : 2;
          const padT = cN ? 0 : 2;
          const padB = cS ? 0 : 2;
          const rw = S - padL - padR;
          const rh = S - padT - padB;
          const rx0 = px + padL;
          const ry0 = py + padT;

          // Soft recessed loamy-earth mortar bed (no dark outer wall border!)
          tctx.fillStyle = 'rgba(41, 34, 27, 0.52)';
          tctx.fillRect(rx0, ry0, rw, rh);

          // Flat ground-recessed weathered slate flagstones / rounded cobbles with staggered loam mortar seams
          const seamTop = Math.max(3, Math.min(rh - 3, (rh >> 1)));
          const seamA = Math.max(3, Math.min(rw - 4, (rw >> 1) + ((h & 1) ? 1 : -1)));
          const seamB = Math.max(3, Math.min(rw - 4, (rw >> 1) + ((h & 2) ? -1 : 1)));
          const tone1 = (h & 1) ? '#434951' : '#3f454d';
          const tone2 = (h & 2) ? '#4a5058' : '#454b53';
          const tone3 = (h & 4) ? '#3c4249' : '#424850';

          // Upper course of flat rounded cobbles (1px inset from soft loam seams)
          tctx.fillStyle = tone1;
          tctx.fillRect(rx0 + 1, ry0 + 1, Math.max(2, seamA - 2), Math.max(2, seamTop - 2));
          tctx.fillStyle = tone2;
          tctx.fillRect(rx0 + seamA, ry0 + 1, Math.max(2, rw - seamA - 1), Math.max(2, seamTop - 2));

          // Lower course of staggered flat cobbles
          tctx.fillStyle = tone3;
          tctx.fillRect(rx0 + 1, ry0 + seamTop, Math.max(2, seamB - 2), Math.max(2, rh - seamTop - 1));
          tctx.fillStyle = tone1;
          tctx.fillRect(rx0 + seamB, ry0 + seamTop, Math.max(2, rw - seamB - 1), Math.max(2, rh - seamTop - 1));

          // Subtle worn dusty wheel/foot patina across flat stone surface
          tctx.fillStyle = 'rgba(56, 47, 38, 0.18)';
          tctx.fillRect(rx0 + 2, ry0 + 3, Math.max(2, rw - 4), Math.max(2, rh - 6));

          // Light frost nestled only inside recessed mortar seams during Winter (flat stones shed snow!)
          if (cellSnow > 0.08 && !tile.onFire) {
            tctx.globalAlpha = Math.min(0.55, 0.20 + cellSnow * 0.38);
            tctx.fillStyle = '#cbd5e1';
            tctx.fillRect(rx0 + 1, ry0 + seamTop - 1, Math.max(2, rw - 2), 1);
            tctx.fillRect(rx0 + seamA - 1, ry0 + 1, 1, Math.max(2, seamTop - 1));
            tctx.fillRect(rx0 + seamB - 1, ry0 + seamTop, 1, Math.max(2, rh - seamTop - 1));
            tctx.globalAlpha = 1.0;
          }
        } else if (snowQ > 0 && !tile.onFire && tp !== T.CAMPFIRE) {
          tctx.drawImage(snowAtlasCanvas, variant * S, snowQ * S, S, S, px, py, S, S);

          if ((roadKind === 1 || tile.traffic > 0.28) && snowQ < (roadKind === 1 ? 14 : 11)) {
            tctx.globalAlpha = Math.min(0.88, (roadKind === 1 ? 0.78 : tile.traffic * 0.85));
            tctx.fillStyle = '#2d2219';
            tctx.fillRect(px + 2, py + 4 + (h & 2), S - 4, 3);
            tctx.fillRect(px + 3 + (h & 1), py + 9, S - 6, 2.5);
            tctx.globalAlpha = 1.0;
          } else if (snowQ >= 11 && sg) {
            if (y > 0 && sg[(y - 1) * W + x] < 0.35 && !App.world.grid[y - 1][x].isIndoors) {
              tctx.fillStyle = SNOW_LUT_HI[snowQ];
              tctx.fillRect(px, py, S, 1.5);
            }
            if (y + 1 < App.world.h && sg[(y + 1) * W + x] < 0.35 && !App.world.grid[y + 1][x].isIndoors) {
              tctx.fillStyle = SNOW_LUT_SHAD[snowQ];
              tctx.fillRect(px, py + S - 2, S, 2);
            }
            if (x > 0 && sg[rowOff + x - 1] < 0.35 && !row[x - 1].isIndoors) {
              tctx.fillStyle = SNOW_LUT_HI[snowQ];
              tctx.fillRect(px, py, 1.5, S);
            }
            if (x + 1 < W && sg[rowOff + x + 1] < 0.35 && !row[x + 1].isIndoors) {
              tctx.fillStyle = SNOW_LUT_SHAD[snowQ];
              tctx.fillRect(px + S - 2, py, 2, S);
            }
          }
        } else if (tp === T.ASH) {
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.ASH * S, S, S, px, py, S, S);
        } else if (tp === T.DIRT || tp === T.CAMPFIRE || tp === T.WOOD_CRATE || tp === T.DRYING_RACK || tp === T.STONE_GRANARY || tp === T.HEARTH || Sim.isAnyDoorTile(tp)) {
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.DIRT * S, S, S, px, py, S, S);
          if (tp === T.CAMPFIRE) {
            // Subtle stone firepit ring baked beneath live flame so it never looks like bare dirt
            tctx.fillStyle = '#18181b';
            tctx.fillRect(px + 3, py + 4, S - 6, S - 6);
            tctx.fillStyle = '#57534e';
            tctx.fillRect(px + 3, py + 4, 2, 2);
            tctx.fillRect(px + S - 5, py + 4, 2, 2);
            tctx.fillRect(px + 3, py + S - 4, 2, 2);
            tctx.fillRect(px + S - 5, py + S - 4, 2, 2);
            tctx.fillRect(px + 7, py + 3, 2, 2);
            tctx.fillRect(px + 7, py + S - 3, 2, 2);
          }
          if (roadKind === 1 && tp === T.DIRT && !tile.isIndoors) {
            // v2.8.1: Crisp cardinal-connected Mason-graded packed-earth lane with grass verge!
            tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.GRASS * S, S, S, px, py, S, S);
            const isLaneJoin = (tx, ty) => {
              if (tx < 0 || ty < 0 || tx >= W || ty >= App.world.h) return false;
              const nt = App.world.grid[ty][tx].type;
              const nr = App.world.roadGrid ? App.world.roadGrid[ty * W + tx] : 0;
              return nt === T.COBBLE_ROAD || nr > 0 || Sim.isAnyDoorTile(nt) || nt === T.WOOD_BRIDGE || nt === T.STONE_BRIDGE;
            };
            const lN = isLaneJoin(x, y - 1);
            const lS = isLaneJoin(x, y + 1);
            const lW = isLaneJoin(x - 1, y);
            const lE = isLaneJoin(x + 1, y);
            const padL = lW ? 0 : 2;
            const padR = lE ? 0 : 2;
            const padT = lN ? 0 : 2;
            const padB = lS ? 0 : 2;
            const lw = S - padL - padR;
            const lh = S - padT - padB;
            const lx0 = px + padL;
            const ly0 = py + padT;
            tctx.fillStyle = '#5c4632';
            tctx.fillRect(lx0, ly0, lw, lh);
            tctx.fillStyle = '#6f553c';
            tctx.fillRect(lx0 + (lW ? 0 : 1), ly0 + (lN ? 0 : 1), Math.max(2, lw - (lW ? 0 : 1) - (lE ? 0 : 1)), Math.max(2, lh - (lN ? 0 : 1) - (lS ? 0 : 1)));
            tctx.fillStyle = '#473626';
            tctx.fillRect(lx0 + 2 + (h % Math.max(1, lw - 5)), ly0 + 2 + ((h >>> 3) % Math.max(1, lh - 4)), 2, 1);
            tctx.fillStyle = '#8b7355';
            tctx.fillRect(lx0 + 1 + ((h >>> 5) % Math.max(1, lw - 3)), ly0 + 1 + ((h >>> 7) % Math.max(1, lh - 3)), 1.5, 1.5);
          }
          ctx.stroke();
        } else {
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.GRASS * S, S, S, px, py, S, S);
          if (tile.traffic > 0.25) {
            tctx.globalAlpha = Math.min(0.94, (tile.traffic - 0.22) / 0.65);
            tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.DIRT * S, S, S, px, py, S, S);
            tctx.globalAlpha = 1.0;
          }
          if (isSpring && snowCover < 0.22 && tile.traffic < 0.22 && (h % 9) === 0) {
            tctx.fillStyle = (h & 2) ? '#dbeafe' : ((h & 4) ? '#fef3c7' : '#fbcfe8');
            tctx.fillRect(px + 3 + ((h >>> 4) % 10), py + 3 + ((h >>> 8) % 10), 2, 1);
          }
        }

        if ((isAutumn || (isWinter && cellSnow < 0.42)) && cellSnow < 0.42 && !tile.isIndoors && !tile.onFire &&
            (tp === T.GRASS || tp === T.DIRT || tp === T.TREE || tp === T.BERRY_BUSH) &&
            tile.traffic < 0.72 && ((h & 3) !== 3) && hasNearbyTurnedHardwood(App.world, x, y, season, seasonProg)) {
          tctx.fillStyle = AUTUMN_LEAF_COLORS[(h >>> 3) & 3];
          tctx.fillRect(px + 2 + ((h >>> 4) % 11), py + 3 + ((h >>> 8) % 10), 2, 1);
          if ((h & 1) === 0) {
            tctx.fillStyle = AUTUMN_LEAF_COLORS[((h >>> 5) + 1) & 3];
            tctx.fillRect(px + 3 + ((h >>> 10) % 10), py + 2 + ((h >>> 13) % 11), 2, 1);
          }
        }

        // Subtle 2-Tile Homestead Yard Boundary Marker Stones (crimson glint on contested turf-war borders!)
        if (!tile.isIndoors && App.world.lotEstateGrid && (tp === T.GRASS || tp === T.DIRT)) {
          const lotId = App.world.lotEstateGrid[rowOff + x];
          if (lotId > 0) {
            const isContested = App.world.lotContestedGrid && App.world.lotContestedGrid[rowOff + x] === 1;
            const outN = y > 0 && App.world.lotEstateGrid[(y - 1) * W + x] !== lotId;
            const outS = y + 1 < App.world.h && App.world.lotEstateGrid[(y + 1) * W + x] !== lotId;
            const outW = x > 0 && App.world.lotEstateGrid[rowOff + x - 1] !== lotId;
            const outE = x + 1 < W && App.world.lotEstateGrid[rowOff + x + 1] !== lotId;
            if ((outN || outS) && (outW || outE)) {
              tctx.fillStyle = isContested ? 'rgba(239, 68, 68, 0.72)' : 'rgba(148, 163, 184, 0.42)';
              const mx = outW ? px + 2 : px + S - 4;
              const my = outN ? py + 2 : py + S - 4;
              tctx.fillRect(mx, my, 2, 2);
            } else if (isContested && ((x + y) & 1) === 0) {
              tctx.fillStyle = 'rgba(239, 68, 68, 0.45)';
              tctx.fillRect(px + 7, py + 7, 2, 2);
            }
          }
        }

        if (!Sim.isWallTile(tp) && tp !== T.CLIFF && y > 0) {
          const northT = App.world.grid[y - 1][x].type;
          if (northT === T.CLIFF) {
            tctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
            tctx.fillRect(px, py, S, 3);
            tctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
            tctx.fillRect(px, py + 3, S, 3);
          } else if (Sim.isWallTile(northT) || northT === T.STONE_GRANARY) {
            tctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
            tctx.fillRect(px, py, S, 3);
          }
        }
        if (!Sim.isWallTile(tp) && tp !== T.CLIFF && x > 0 && App.world.grid[y][x - 1].type === T.CLIFF) {
          tctx.fillStyle = 'rgba(0, 0, 0, 0.20)';
          tctx.fillRect(px, py, 2, S);
        }

        // v1.2.0: Consecrated Civic Cemetery hallowed ground turf, low mossy stone border curb & 4 stone corner markers!
        if (App.world.cemetery && App.world.cemeteryGrid && App.world.cemeteryGrid[rowOff + x] === 1) {
          const cem = App.world.cemetery;
          tctx.fillStyle = 'rgba(18, 38, 32, 0.24)';
          tctx.fillRect(px, py, S, S);

          const isEntrance = (x === cem.entranceX && y === cem.entranceY);
          tctx.fillStyle = 'rgba(100, 116, 139, 0.48)';
          if (y === cem.y0 && !isEntrance) {
            tctx.fillRect(px + 2, py + 1, 5, 1.5);
            tctx.fillRect(px + 9, py + 1, 5, 1.5);
          }
          if (y === cem.y0 + cem.h - 1 && !isEntrance) {
            tctx.fillRect(px + 2, py + S - 2.5, 5, 1.5);
            tctx.fillRect(px + 9, py + S - 2.5, 5, 1.5);
          }
          if (x === cem.x0 && !isEntrance) {
            tctx.fillRect(px + 1, py + 2, 1.5, 5);
            tctx.fillRect(px + 1, py + 9, 1.5, 5);
          }
          if (x === cem.x0 + cem.w - 1 && !isEntrance) {
            tctx.fillRect(px + S - 2.5, py + 2, 1.5, 5);
            tctx.fillRect(px + S - 2.5, py + 9, 1.5, 5);
          }
          if (isEntrance) {
            tctx.fillStyle = '#475569';
            tctx.fillRect(px + 3, py + 6, 4, 3);
            tctx.fillRect(px + 9, py + 6, 4, 3);
          }

          // Low carved stone corner markers at the 4 corners of the consecrated plot
          const onLeftC = (x === cem.x0);
          const onRightC = (x === cem.x0 + cem.w - 1);
          const onTopC = (y === cem.y0);
          const onBotC = (y === cem.y0 + cem.h - 1);
          if ((onLeftC || onRightC) && (onTopC || onBotC)) {
            const cxOff = onLeftC ? (px + 1) : (px + S - 6);
            const cyOff = onTopC ? (py + 1) : (py + S - 6);
            tctx.fillStyle = '#334155';
            tctx.fillRect(cxOff, cyOff, 5, 5);
            tctx.fillStyle = '#94a3b8';
            tctx.fillRect(cxOff + 1, cyOff + 1, 3, 3);
          }
        }

        if (tp === T.CLIFF) {
          // 4-neighbor auto-tiled granite massif (treat map edges as connected cliff so border massifs fuse cleanly!)
          const cN = y === 0 || App.world.grid[y - 1][x].type === T.CLIFF;
          const cS = y + 1 >= App.world.h || App.world.grid[y + 1][x].type === T.CLIFF;
          const cW = x === 0 || row[x - 1].type === T.CLIFF;
          const cE = x + 1 >= W || row[x + 1].type === T.CLIFF;
          const crownH = cS ? S : 5;
          const insetL = (!cS && !cW) ? 1 : 0;
          const insetR = (!cS && !cE) ? 1 : 0;

          // Plateau crown (seamless slate-granite highland ridge top)
          tctx.fillStyle = (h & 3) === 0 ? '#475261' : '#4f5b6b';
          tctx.fillRect(px + (cW ? 0 : insetL), py, S - (cW ? 0 : insetL) - (cE ? 0 : insetR), crownH);

          // Subtle macro variation patches across connected interior plateau tiles (zero 1x1 grid seams)
          if ((h & 7) === 1 || (h & 7) === 4) {
            tctx.fillStyle = '#5a6778';
            tctx.fillRect(px + ((h >>> 4) % 8), py + ((h >>> 7) % (cS ? 9 : 2)), 6, cS ? 4 : 2);
          }
          if (cS && (h & 15) === 2) {
            // Highland lichen/moss fleck on plateau crown
            tctx.fillStyle = '#3b5244';
            tctx.fillRect(px + 2 + ((h >>> 5) % 9), py + 2 + ((h >>> 9) % 9), 3, 2);
          }
          if (cS && ((h & 7) === 3 || (h & 7) === 6)) {
            // Subtle weathered rock fracture
            tctx.fillStyle = '#333d4b';
            const fx = px + 2 + ((h >>> 4) % 9);
            const fy = py + 2 + ((h >>> 8) % 9);
            tctx.fillRect(fx, fy, 4, 1);
            tctx.fillRect(fx + 3, fy + 1, 2, 1);
          }

          // Crisp outer plateau rim highlights & bevels
          if (!cN) {
            tctx.fillStyle = '#94a3b8';
            tctx.fillRect(px + insetL, py, S - insetL - insetR, 1.5);
            tctx.fillStyle = '#cbd5e1';
            tctx.fillRect(px + insetL + 1, py + 0.5, Math.max(0, S - insetL - insetR - 2), 0.75);
          }
          if (!cW) {
            tctx.fillStyle = '#64748b';
            tctx.fillRect(px + insetL, py, 1.5, crownH);
          }
          if (!cE) {
            tctx.fillStyle = '#334155';
            tctx.fillRect(px + S - 1.5 - insetR, py, 1.5, crownH);
          }

          // Winter snowpack dusting along the highland plateau crown
          if (snowQ >= 3) {
            const cSnowH = cS ? (snowQ >= 10 ? 7 : 4) : (snowQ >= 9 ? 3.5 : 2);
            tctx.fillStyle = SNOW_LUT_BASE[snowQ];
            tctx.fillRect(px + (cW ? 0 : insetL + 1), py + (cN ? 0 : 1), S - (cW ? 0 : insetL + 1) - (cE ? 0 : insetR + 1), cSnowH);
            tctx.fillStyle = SNOW_LUT_HI[snowQ];
            tctx.fillRect(px + (cW ? 0 : insetL + 1), py + (cN ? 0 : 1), S - (cW ? 0 : insetL + 1) - (cE ? 0 : insetR + 1), 1.5);
          }

          // 2.5D sheer shadowed south cliff face with horizontal geological strata & fissures
          if (!cS) {
            const faceL = px + insetL;
            const faceW = S - insetL - insetR;
            // Ridge brow lip highlight
            tctx.fillStyle = '#94a3b8';
            tctx.fillRect(faceL, py + 4, faceW, 1);
            // Layered vertical granite face
            tctx.fillStyle = '#2c3543';
            tctx.fillRect(faceL, py + 5, faceW, 4);
            tctx.fillStyle = '#222a36';
            tctx.fillRect(faceL, py + 9, faceW, 4);
            tctx.fillStyle = '#1a212b';
            tctx.fillRect(faceL, py + 13, faceW, 3);
            // Strata ledges & dark bedding planes
            tctx.fillStyle = '#3b4656';
            tctx.fillRect(faceL, py + 7, faceW, 1);
            tctx.fillRect(faceL, py + 11, faceW, 1);
            tctx.fillStyle = '#151b24';
            tctx.fillRect(faceL, py + 8, faceW, 1);
            tctx.fillRect(faceL, py + 12, faceW, 1);
            // Deterministic vertical rock fissures
            const fiss1 = faceL + 2 + ((h >>> 3) % Math.max(2, faceW - 4));
            tctx.fillStyle = '#151b24';
            tctx.fillRect(fiss1, py + 5, 1, 10);
            if ((h & 1) === 0 && faceW >= 10) {
              const fiss2 = faceL + ((fiss1 - faceL + 6) % Math.max(3, faceW - 2));
              tctx.fillRect(fiss2, py + 7, 1, 8);
            }
            // Side bevels on exposed vertical edges
            if (!cW) {
              tctx.fillStyle = '#3b4656';
              tctx.fillRect(faceL, py + 5, 1, 10);
            }
            if (!cE) {
              tctx.fillStyle = '#11161e';
              tctx.fillRect(faceL + faceW - 1, py + 5, 1, 11);
            }
          }
        } else if (tp === T.STONE_WALL || tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL || tp === T.ASHLAR_WALL) {
          const mask = (isWallConnectTile(App.world, x, y - 1) ? 1 : 0) |
                       (isWallConnectTile(App.world, x + 1, y) ? 2 : 0) |
                       (isWallConnectTile(App.world, x, y + 1) ? 4 : 0) |
                       (isWallConnectTile(App.world, x - 1, y) ? 8 : 0);
          const wallRow = tp === T.ASHLAR_WALL
            ? ATLAS_ROW.ASHLAR_WALL
            : (tp === T.HARDWOOD_WALL
              ? ATLAS_ROW.HARDWOOD_WALL
              : (tp === T.STONE_WALL ? ATLAS_ROW.STONE_WALL : ATLAS_ROW.WOOD_WALL));
          tctx.drawImage(atlasCanvas, mask * S, wallRow * S, S, S, px, py, S, S);

          // v2.4.0c: 4 visually distinct residential exterior wall tiers (integer-pixel, zero-GC)
          const wEid = App.world.structureEstateGrid ? App.world.structureEstateGrid[rowOff + x] : 0;
          const wEst = (wEid > 0 && App.world.getEstateById) ? App.world.getEstateById(wEid) : null;
          if (wEst && !wEst.isGaol && !wEst.isMootHall && !wEst.isTavern && !wEst.isBoardingHall) {
            const eTier = wEst.tier || 1;
            const isTimberWall = (tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL);
            const isCorner = (mask === 3 || mask === 6 || mask === 12 || mask === 9) ||
                             ((x === wEst.minX || x === wEst.maxX) && (y === wEst.minY || y === wEst.maxY));
            if (eTier === 2) {
              if (isTimberWall) {
                tctx.fillStyle = 'rgba(32, 18, 8, 0.16)';
                tctx.fillRect(px, py, S, S);
              }
              if (isCorner) {
                tctx.fillStyle = '#2a1508';
                tctx.fillRect(px, py, 2, 2);
                tctx.fillRect(px + S - 2, py, 2, 2);
                tctx.fillRect(px, py + S - 2, 2, 2);
                tctx.fillRect(px + S - 2, py + S - 2, 2, 2);
                tctx.fillStyle = '#6b3e1f';
                tctx.fillRect(px + 1, py + 1, 1, 1);
                tctx.fillRect(px + S - 2, py + 1, 1, 1);
              }
            } else if (eTier === 3) {
              if (isTimberWall) {
                tctx.fillStyle = 'rgba(24, 15, 9, 0.18)';
                tctx.fillRect(px, py, S, S);
                tctx.fillStyle = '#64748b';
                tctx.fillRect(px, py + S - 2, S, 2);
                tctx.fillStyle = '#94a3b8';
                tctx.fillRect(px, py + S - 3, S, 1);
              }
              if (isCorner) {
                tctx.fillStyle = '#475569';
                tctx.fillRect(px, py, 3, 3);
                tctx.fillRect(px + S - 3, py, 3, 3);
                tctx.fillRect(px, py + S - 3, 3, 3);
                tctx.fillRect(px + S - 3, py + S - 3, 3, 3);
                tctx.fillStyle = '#94a3b8';
                tctx.fillRect(px, py, 2, 2);
                tctx.fillRect(px + S - 2, py, 2, 2);
                tctx.fillRect(px, py + S - 3, 2, 2);
                tctx.fillRect(px + S - 2, py + S - 3, 2, 2);
              }
            } else if (eTier >= 4) {
              // Dressed grey ashlar stone masonry + crisp mortar highlights + heavy corner quoins
              tctx.fillStyle = '#cbd5e1';
              tctx.fillRect(px + 1, py + 1, S - 2, 1);
              tctx.fillStyle = '#94a3b8';
              tctx.fillRect(px, py + 7, S, 1);
              tctx.fillRect(px, py + 12, S, 1);
              tctx.fillStyle = '#475569';
              tctx.fillRect(px + 5, py + 2, 1, 5);
              tctx.fillRect(px + 11, py + 2, 1, 5);
              tctx.fillRect(px + 8, py + 8, 1, 4);
              tctx.fillRect(px + 3, py + 13, 1, 3);
              tctx.fillRect(px + 12, py + 13, 1, 3);
              if (isCorner) {
                tctx.fillStyle = '#cbd5e1';
                tctx.fillRect(px, py, 3, 2);
                tctx.fillRect(px + S - 3, py, 3, 2);
                tctx.fillStyle = '#64748b';
                tctx.fillRect(px, py + 2, 3, 2);
                tctx.fillRect(px + S - 3, py + 2, 3, 2);
              }
            }
          }

          const wallSnow = getLocalStructureSnow(App.world, sg, x, y);
          if (wallSnow > 0.16 && !tile.onFire && !isWallWarmedAbove15(App.world, x, y, tile)) {
            const wq = Math.min(15, Math.max(2, (wallSnow * 15.99) | 0));
            const xL = (mask & 8) ? 0 : 2;
            const xR = (mask & 2) ? 0 : 2;
            const capW = S - xL - xR;
            if ((mask & 1) === 0) {
              const capH = wallSnow > 0.72 ? 4 : (wallSnow > 0.42 ? 3 : 2);
              tctx.fillStyle = SNOW_LUT_HI[wq];
              tctx.fillRect(px + xL, py + 1, capW, 1.5);
              tctx.fillStyle = SNOW_LUT_BASE[wq];
              tctx.fillRect(px + xL, py + 2, capW, capH - 1);
              tctx.fillStyle = SNOW_LUT_SHAD[wq];
              tctx.fillRect(px + xL, py + capH, capW, 1);
            } else if (wallSnow > 0.35) {
              tctx.fillStyle = SNOW_LUT_HI[wq];
              tctx.fillRect(px + 2, py + 1, S - 4, wallSnow > 0.70 ? 2.5 : 1.6);
            }
          }

          const maxInt = tp.maxIntegrity || 100;
          if (tile.integrity < maxInt * 0.60) {
            tctx.fillStyle = '#14171a';
            const cxOff = 4 + (h % 6);
            tctx.fillRect(px + cxOff, py + 3, 1, 5);
            tctx.fillRect(px + cxOff + 1, py + 7, 2, 1);
            tctx.fillStyle = '#2d4a28';
            tctx.fillRect(px + 2 + ((h >>> 3) % 9), py + 10, 3, 2);
            if (tile.integrity < maxInt * 0.32) {
              tctx.fillStyle = '#111315';
              tctx.fillRect(px + 3, py + 5, 4, 1);
              tctx.fillRect(px + 9, py + 4, 1, 6);
              tctx.fillStyle = '#3b5e34';
              tctx.fillRect(px + 8, py + 2, 3, 2);
            }
          }

          if (App.world.mootHall && y === App.world.mootHall.y0 && x >= App.world.mootHall.x0 + 2 && x <= App.world.mootHall.x0 + App.world.mootHall.w - 3 && ((x - App.world.mootHall.x0) % 2 === 0)) {
            // Crimson & gold heraldic wall banner along the Grand Moot Hall north stone wall
            tctx.fillStyle = '#7f1d1d';
            tctx.fillRect(px + 5, py + 6, 6, 8);
            tctx.fillStyle = '#fbbf24';
            tctx.fillRect(px + 5, py + 6, 6, 1.5);
            tctx.fillRect(px + 7.2, py + 9, 1.6, 3);
            tctx.fillStyle = '#991b1b';
            tctx.fillRect(px + 6, py + 13, 4, 1.5);
          }

          // v1.1.7: Wall-Mounted Exterior Porch Lantern iron bracket & brass cage
          if (App.world.porchLanternGrid && App.world.porchLanternGrid[rowOff + x] > 0) {
            const pOff = getPorchLanternOffset(App.world, x, y, S);
            const lx = Math.round(px + pOff.ox);
            const ly = Math.round(py + pOff.oy);
            // Wrought-iron bracket arm + brass lantern cap & base
            tctx.fillStyle = '#0f172a';
            tctx.fillRect(lx - 2, ly - 4, 5, 1);
            tctx.fillRect(lx - 2, ly - 3, 5, 6);
            tctx.fillStyle = '#92400e';
            tctx.fillRect(lx - 1, ly - 3, 3, 1);
            tctx.fillRect(lx - 1, ly + 2, 3, 1);
            tctx.fillStyle = '#334155';
            tctx.fillRect(lx - 1, ly - 2, 3, 4);
          }
        } else if (tp === T.TORCH_POST || tp === T.STONE_BRAZIER) {
          const pCol = tp === T.STONE_BRAZIER ? PROP_COL.STONE_BRAZIER : PROP_COL.TORCH_POST;
          tctx.drawImage(atlasCanvas, pCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          const postLitNow = App.world.isLampPostActive ? App.world.isLampPostActive(x, y, rowOff + x) : tile.lampLit;
          if (snowQ >= 3 && !postLitNow && !tile.onFire) {
            tctx.fillStyle = SNOW_LUT_HI[snowQ];
            if (tp === T.STONE_BRAZIER) {
              tctx.fillRect(px + 4, py + 4, S - 8, 2);
          ctx.stroke();
        } else {
              tctx.fillRect(px + 6, py + 2, 5, 1.6);
            }
          }
        } else if (tp === T.WOOD_BRIDGE) {
          const isHoriz = isHorizontalBridgeTile(App.world, x, y);
          const col = isHoriz ? PROP_COL.WOOD_BRIDGE_H : PROP_COL.WOOD_BRIDGE;
          tctx.drawImage(atlasCanvas, col * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          if (tile.integrity < 50) {
            tctx.fillStyle = 'rgba(12, 18, 28, 0.45)';
            if (isHoriz) tctx.fillRect(px + 6, py + 4, 3, S - 8);
            else tctx.fillRect(px + 4, py + 6, S - 8, 3);
          }
        } else if (tp === T.STONE_BRIDGE) {
          const isHoriz = isHorizontalBridgeTile(App.world, x, y);
          const col = isHoriz ? PROP_COL.STONE_BRIDGE_H : PROP_COL.STONE_BRIDGE;
          tctx.drawImage(atlasCanvas, col * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
        } else if (tp === T.FISHING_DOCK) {
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.WATER * S, S, S, px, py, S, S);
          // Weathered timber pier planks + pilings
          tctx.fillStyle = '#3b210e';
          tctx.fillRect(px + 1, py + 1, 2, 2);
          tctx.fillRect(px + S - 3, py + 1, 2, 2);
          tctx.fillRect(px + 1, py + S - 3, 2, 2);
          tctx.fillRect(px + S - 3, py + S - 3, 2, 2);
          tctx.fillStyle = '#784824';
          tctx.fillRect(px + 1, py + 2, S - 2, S - 4);
          tctx.fillStyle = '#4f2c14';
          tctx.fillRect(px + 1, py + 6, S - 2, 1);
          tctx.fillRect(px + 1, py + 10, S - 2, 1);
          tctx.fillStyle = '#a16236';
          tctx.fillRect(px + 1, py + 2, S - 2, 1);
          tctx.fillStyle = '#291508';
          tctx.fillRect(px + 1, py + S - 3, 2, 2);
          tctx.fillRect(px + S - 3, py + S - 3, 2, 2);
        } else if (tp === T.FISH_TRAP) {
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.WATER * S, S, S, px, py, S, S);
          // Woven wicker basket trap + small floating marker buoy
          tctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
          tctx.fillRect(px + 3, py + 5, 10, 8);
          tctx.fillStyle = '#8f6b32';
          tctx.fillRect(px + 4, py + 4, 8, 7);
          tctx.fillStyle = '#5c4119';
          tctx.fillRect(px + 4, py + 6, 8, 1);
          tctx.fillRect(px + 4, py + 9, 8, 1);
          tctx.fillRect(px + 7, py + 4, 1, 7);
          tctx.fillStyle = '#d97706';
          tctx.fillRect(px + 11, py + 3, 2, 2);
        } else if (tp === T.IRON_BAR_WALL) {
          // v1.1.9: Stone Gaol Iron-Barred Window Wall — stone sill/lintel with wrought-iron bars allowing line-of-sight into cell!
          const mask = (isWallConnectTile(App.world, x, y - 1) ? 1 : 0) |
                       (isWallConnectTile(App.world, x + 1, y) ? 2 : 0) |
                       (isWallConnectTile(App.world, x, y + 1) ? 4 : 0) |
                       (isWallConnectTile(App.world, x - 1, y) ? 8 : 0);
          tctx.drawImage(atlasCanvas, mask * S, ATLAS_ROW.STONE_WALL * S, S, S, px, py, S, S);
          // Open dark window aperture
          tctx.fillStyle = '#0b111d';
          tctx.fillRect(px + 2, py + 3, S - 4, S - 6);
          // Stone window sill & upper lintel
          tctx.fillStyle = '#64748b';
          tctx.fillRect(px + 1, py + 2, S - 2, 1.6);
          tctx.fillStyle = '#475569';
          tctx.fillRect(px + 1, py + S - 3.5, S - 2, 1.8);
          // Horizontal iron cross-bar & 3 vertical wrought-iron bars
          tctx.fillStyle = '#1e293b';
          tctx.fillRect(px + 2, py + 7.5, S - 4, 1.4);
          for (let bx = 4; bx <= S - 5; bx += 4) {
            tctx.fillStyle = '#1e293b';
            tctx.fillRect(px + bx, py + 3, 1.8, S - 6);
            tctx.fillStyle = '#94a3b8';
            tctx.fillRect(px + bx, py + 3, 0.8, S - 6);
          }
          const barSnow = getLocalStructureSnow(App.world, sg, x, y);
          if (barSnow > 0.22 && !isWallWarmedAbove15(App.world, x, y, tile)) {
            const wq = Math.min(15, Math.max(2, (barSnow * 15.99) | 0));
            tctx.fillStyle = SNOW_LUT_HI[wq];
            tctx.fillRect(px + 1, py + 1, S - 2, 2);
          }
        } else if (tp === T.CELL_DOOR) {
          // v1.1.9: Heavy Locked Iron-Grate Cell Door with brass lock plate
          tctx.fillStyle = '#334155';
          tctx.fillRect(px, py + 1, 2.5, S - 2);
          tctx.fillRect(px + S - 2.5, py + 1, 2.5, S - 2);
          tctx.fillStyle = '#0f172a';
          tctx.fillRect(px + 2.5, py + 2, S - 5, S - 4);
          // Riveted iron cross-straps & vertical bars
          tctx.fillStyle = '#475569';
          tctx.fillRect(px + 2.5, py + 4, S - 5, 1.8);
          tctx.fillRect(px + 2.5, py + S - 5.8, S - 5, 1.8);
          tctx.fillStyle = '#94a3b8';
          tctx.fillRect(px + 5, py + 2.5, 1.3, S - 5);
          tctx.fillRect(px + 9.5, py + 2.5, 1.3, S - 5);
          // Heavy brass lock plate
          tctx.fillStyle = '#d97706';
          tctx.fillRect(px + S - 5.2, py + 7, 2.4, 2.6);
        } else if (tp === T.IRON_DOOR) {
          const leftW = x > 0 && isWallConnectTile(App.world, x - 1, y);
          const rightW = x + 1 < W && isWallConnectTile(App.world, x + 1, y);
          if (leftW || rightW) {
            tctx.fillStyle = '#334155';
            tctx.fillRect(px, py + 2, 3, S - 4);
            tctx.fillRect(px + S - 3, py + 2, 3, S - 4);
            tctx.fillStyle = '#4a2b18';
            tctx.fillRect(px + 3, py + 3, S - 6, S - 6);
            tctx.fillStyle = '#64748b';
            tctx.fillRect(px + 3, py + 5, S - 6, 2);
            tctx.fillRect(px + 3, py + 10, S - 6, 2);
            tctx.fillStyle = '#e2e8f0';
            tctx.fillRect(px + 4, py + 5, 1, 1);
            tctx.fillRect(px + 11, py + 5, 1, 1);
            tctx.fillRect(px + 4, py + 10, 1, 1);
            tctx.fillRect(px + 11, py + 10, 1, 1);
            tctx.fillStyle = '#fbbf24';
            tctx.fillRect(px + S - 6, py + 7, 2, 2);
          ctx.stroke();
        } else {
            tctx.fillStyle = '#334155';
            tctx.fillRect(px + 2, py, S - 4, 3);
            tctx.fillRect(px + 2, py + S - 3, S - 4, 3);
            tctx.fillStyle = '#4a2b18';
            tctx.fillRect(px + 4, py + 3, S - 8, S - 6);
            tctx.fillStyle = '#64748b';
            tctx.fillRect(px + 5, py + 3, 2, S - 6);
            tctx.fillRect(px + 9, py + 3, 2, S - 6);
            tctx.fillStyle = '#e2e8f0';
            tctx.fillRect(px + 5, py + 4, 1, 1);
            tctx.fillRect(px + 9, py + 4, 1, 1);
            tctx.fillRect(px + 5, py + 11, 1, 1);
            tctx.fillRect(px + 9, py + 11, 1, 1);
            tctx.fillStyle = '#fbbf24';
            tctx.fillRect(px + 7, py + S - 6, 2, 2);
          }
        } else if (tp === T.WOOD_DOOR) {
          const leftW = x > 0 && isWallConnectTile(App.world, x - 1, y);
          const rightW = x + 1 < W && isWallConnectTile(App.world, x + 1, y);
          const dCol = (leftW || rightW) ? PROP_COL.DOOR_H : PROP_COL.DOOR_V;
          tctx.drawImage(atlasCanvas, dCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          const dEid = App.world.structureEstateGrid ? App.world.structureEstateGrid[rowOff + x] : 0;
          const dEst = (dEid > 0 && App.world.getEstateById) ? App.world.getEstateById(dEid) : null;
          if (dEst && (dEst.tier || 1) >= 4 && !dEst.isMootHall && !dEst.isGaol && !dEst.isTavern && !dEst.isBoardingHall) {
            // Reinforced Tier 4 Stone Manor doorway framing
            tctx.fillStyle = '#64748b';
            tctx.fillRect(px, py, 2, S);
            tctx.fillRect(px + S - 2, py, 2, S);
            tctx.fillStyle = '#cbd5e1';
            tctx.fillRect(px, py, S, 2);
            tctx.fillStyle = '#475569';
            tctx.fillRect(px + 1, py + 2, 1, S - 2);
            tctx.fillRect(px + S - 2, py + 2, 1, S - 2);
          }
          if (App.world.mootHall && x === App.world.mootHall.doorX && y === App.world.mootHall.doorY) {
            // Monumental grand civic double-leaf door with brass arch trim & center seam
            tctx.fillStyle = '#475569';
            tctx.fillRect(px, py + 1, 2.5, S - 2);
            tctx.fillRect(px + S - 2.5, py + 1, 2.5, S - 2);
            tctx.fillStyle = '#d97706';
            tctx.fillRect(px + 2, py + 1, S - 4, 2);
            tctx.fillStyle = '#3b1d0a';
            tctx.fillRect(px + 7.4, py + 3, 1.2, S - 5);
            tctx.fillStyle = '#fbbf24';
            tctx.fillRect(px + 5.6, py + 7.5, 1.4, 1.8);
            tctx.fillRect(px + 9.0, py + 7.5, 1.4, 1.8);
          }
        } else if (tp === T.BED) {
          const wallN = y > 0 && Sim.isWallTile(App.world.grid[y - 1][x].type);
          const wallW = x > 0 && Sim.isWallTile(row[x - 1].type);
          const wallE = x + 1 < W && Sim.isWallTile(row[x + 1].type);
          const bCol = (wallN && !wallW && !wallE) ? PROP_COL.BED_V : PROP_COL.BED_H;
          tctx.drawImage(atlasCanvas, bCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
        } else if (tp === T.HEARTH) {
          tctx.drawImage(atlasCanvas, PROP_COL.HEARTH * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
        } else if (tp === T.WOOD_CRATE) {
          tctx.drawImage(atlasCanvas, PROP_COL.CRATE * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          if (snowQ >= 3 && !tile.isIndoors && !isWallWarmedAbove15(App.world, x, y, tile)) {
            const cH = snowQ >= 10 ? 3 : 2;
            tctx.fillStyle = SNOW_LUT_HI[snowQ];
            tctx.fillRect(px + 2, py + 1, S - 4, cH);
            tctx.fillStyle = SNOW_LUT_SHAD[snowQ];
            tctx.fillRect(px + 2, py + cH, S - 4, 1);
          }
        } else if (tp === T.DRYING_RACK) {
          tctx.drawImage(atlasCanvas, PROP_COL.RACK * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
        } else if (tp === T.STONE_GRANARY) {
          tctx.drawImage(atlasCanvas, PROP_COL.GRANARY * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          if (snowQ >= 3 && !tile.isIndoors && !isWallWarmedAbove15(App.world, x, y, tile)) {
            const gH = snowQ >= 11 ? 4 : (snowQ >= 7 ? 3 : 2);
            tctx.fillStyle = SNOW_LUT_HI[snowQ];
            tctx.fillRect(px + 2, py + 1, S - 4, 1.5);
            tctx.fillStyle = SNOW_LUT_BASE[snowQ];
            tctx.fillRect(px + 1, py + 2, S - 2, gH - 1);
            tctx.fillStyle = SNOW_LUT_SHAD[snowQ];
            tctx.fillRect(px + 1, py + gH, S - 2, 1);
          }
        } else if (tp === T.MEMORIAL) {
          if (tile.burialKind === 'pariah') {
            // Rough, uncarved dark charcoal stones for outcast Pariah Cairns on the wild fringe
            tctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
            tctx.fillRect(px + 3, py + 11, 10, 3);
            tctx.fillStyle = '#1e293b';
            tctx.fillRect(px + 4, py + 8, 8, 4);
            tctx.fillStyle = '#334155';
            tctx.fillRect(px + 5, py + 5, 5, 3);
            tctx.fillStyle = '#475569';
            tctx.fillRect(px + 7, py + 9, 3, 2);
          ctx.stroke();
        } else {
            tctx.drawImage(atlasCanvas, PROP_COL.MEMORIAL * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
            if (tile.burialKind === 'hallowed' || tile.isConsecrated) {
              tctx.fillStyle = '#cbd5e1';
              tctx.fillRect(px + 6, py + 2, 4, 2);
            } else if (tile.burialKind === 'homestead') {
              tctx.fillStyle = '#fde68a';
              tctx.fillRect(px + 4, py + 11, 2, 1.5);
            }
          }
          if (snowQ >= 3 && !tile.isIndoors && !isWallWarmedAbove15(App.world, x, y, tile)) {
            tctx.fillStyle = SNOW_LUT_HI[snowQ];
            tctx.fillRect(px + 5, py + 3, 6, snowQ >= 9 ? 2.5 : 1.8);
            tctx.fillStyle = SNOW_LUT_BASE[snowQ];
            tctx.fillRect(px + 3, py + 7, 4, 1.5);
          }
        } else if (tp === T.STONE_NODE) {
          const bCol = (h & 1) ? PROP_COL.BOULDER_B : PROP_COL.BOULDER_A;
          tctx.drawImage(atlasCanvas, bCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          if (snowQ >= 3 && !isWallWarmedAbove15(App.world, x, y, tile)) {
            const bH = snowQ >= 11 ? 3.5 : (snowQ >= 6 ? 2.6 : 1.8);
            tctx.fillStyle = SNOW_LUT_HI[snowQ];
            tctx.fillRect(px + 4, py + 2, S - 8, 1.4);
            tctx.fillStyle = SNOW_LUT_BASE[snowQ];
            tctx.fillRect(px + 3, py + 3, S - 6, bH - 0.8);
            tctx.fillStyle = SNOW_LUT_SHAD[snowQ];
            tctx.fillRect(px + 3, py + 2 + bH, S - 6, 1);
          }
        } else if (tp === T.CROP_PLOT) {
          // Rich dark furrowed soil + split-rail wood fence perimeter + golden grain stalks scaled by cropStage
          tctx.fillStyle = '#362314';
          tctx.fillRect(px, py, S, S);
          tctx.fillStyle = '#28180c';
          tctx.fillRect(px + 1, py + 2, S - 2, 2);
          tctx.fillRect(px + 1, py + 7, S - 2, 2);
          tctx.fillRect(px + 1, py + 12, S - 2, 2);

          const stage = typeof tile.cropStage === 'number' ? tile.cropStage : 0.35;
          if (stage > 0.12) {
            const ripe = stage >= 0.72;
            const stalkH = Math.max(2, Math.min(5, Math.round(stage * 5)));
            tctx.fillStyle = ripe ? '#ca8a04' : '#3f6212';
            for (let sx = 3; sx <= S - 4; sx += 4) {
              tctx.fillRect(px + sx, py + 5 - stalkH, 1.5, stalkH);
              tctx.fillRect(px + sx + 1, py + 11 - stalkH, 1.5, stalkH);
            }
            if (ripe) {
              tctx.fillStyle = '#facc15';
              for (let sx = 3; sx <= S - 4; sx += 4) {
                tctx.fillRect(px + sx, py + 4 - stalkH, 2, 2);
                tctx.fillRect(px + sx + 1, py + 10 - stalkH, 2, 2);
              }
            }
          }
          // Split-rail wood fence along outer edge of 3x3 plot
          const edgeN = tile.plotMinY > 0 ? y === tile.plotMinY : (y === 0 || App.world.grid[y - 1][x].type !== T.CROP_PLOT);
          const edgeS = tile.plotMaxY > 0 ? y === tile.plotMaxY : (y + 1 >= H || App.world.grid[y + 1][x].type !== T.CROP_PLOT);
          const edgeW = tile.plotMinX > 0 ? x === tile.plotMinX : (x === 0 || row[x - 1].type !== T.CROP_PLOT);
          const edgeE = tile.plotMaxX > 0 ? x === tile.plotMaxX : (x + 1 >= W || row[x + 1].type !== T.CROP_PLOT);
          tctx.fillStyle = '#784824';
          if (edgeN) tctx.fillRect(px, py, S, 1.8);
          if (edgeS) tctx.fillRect(px, py + S - 1.8, S, 1.8);
          if (edgeW) tctx.fillRect(px, py, 1.8, S);
          if (edgeE) tctx.fillRect(px + S - 1.8, py, 1.8, S);
          tctx.fillStyle = '#4a2910';
          if (edgeN && edgeW) tctx.fillRect(px, py, 3, 3);
          if (edgeN && edgeE) tctx.fillRect(px + S - 3, py, 3, 3);
          if (edgeS && edgeW) tctx.fillRect(px, py + S - 3, 3, 3);
          if (edgeS && edgeE) tctx.fillRect(px + S - 3, py + S - 3, 3, 3);
          if (snowQ >= 3 && !isWallWarmedAbove15(App.world, x, y, tile)) {
            tctx.fillStyle = SNOW_LUT_BASE[snowQ];
            tctx.globalAlpha = 0.55;
            tctx.fillRect(px + 2, py + 2, S - 4, S - 4);
            tctx.globalAlpha = 1.0;
          }
        } else if (tp === T.LIVESTOCK_PADDOCK) {
          // Lush trampled pasture turf + split-rail paddock fence + corner trough
          tctx.fillStyle = '#253924';
          tctx.fillRect(px, py, S, S);
          tctx.fillStyle = '#334d2c';
          if (((x + y) & 1) === 0) tctx.fillRect(px + 3, py + 4, 4, 2);
          tctx.fillRect(px + 9, py + 10, 4, 2);

          const edgeN = tile.plotMinY > 0 ? y === tile.plotMinY : (y === 0 || App.world.grid[y - 1][x].type !== T.LIVESTOCK_PADDOCK);
          const edgeS = tile.plotMaxY > 0 ? y === tile.plotMaxY : (y + 1 >= H || App.world.grid[y + 1][x].type !== T.LIVESTOCK_PADDOCK);
          const edgeW = tile.plotMinX > 0 ? x === tile.plotMinX : (x === 0 || row[x - 1].type !== T.LIVESTOCK_PADDOCK);
          const edgeE = tile.plotMaxX > 0 ? x === tile.plotMaxX : (x + 1 >= W || row[x + 1].type !== T.LIVESTOCK_PADDOCK);
          if (edgeN && edgeW) {
            // Wooden feed/water trough in NW corner of paddock
            tctx.fillStyle = '#5c3416';
            tctx.fillRect(px + 3, py + 3, 7, 4);
            tctx.fillStyle = '#38bdf8';
            tctx.fillRect(px + 4, py + 4, 5, 2);
          }
          tctx.fillStyle = '#85532a';
          if (edgeN) tctx.fillRect(px, py, S, 2);
          if (edgeS) tctx.fillRect(px, py + S - 2, S, 2);
          if (edgeW) tctx.fillRect(px, py, 2, S);
          if (edgeE) tctx.fillRect(px + S - 2, py, 2, S);
          tctx.fillStyle = '#4a2910';
          if (edgeN && edgeW) tctx.fillRect(px, py, 3, 3);
          if (edgeN && edgeE) tctx.fillRect(px + S - 3, py, 3, 3);
          if (edgeS && edgeW) tctx.fillRect(px, py + S - 3, 3, 3);
          if (edgeS && edgeE) tctx.fillRect(px + S - 3, py + S - 3, 3, 3);
          if (snowQ >= 3 && !isWallWarmedAbove15(App.world, x, y, tile)) {
            tctx.fillStyle = SNOW_LUT_BASE[snowQ];
            tctx.globalAlpha = 0.45;
            tctx.fillRect(px + 2, py + 2, S - 4, S - 4);
            tctx.globalAlpha = 1.0;
          }
        } else if (tp === T.SEED_LEDGER) {
          // Indoor Scholar's Seed Ledger desk: timber table, open parchment folio & emerald seed jars
          tctx.fillStyle = '#6b4226';
          tctx.fillRect(px + 2, py + 3, S - 4, S - 5);
          tctx.fillStyle = '#8b5a2b';
          tctx.fillRect(px + 3, py + 4, S - 6, S - 7);
          tctx.fillStyle = '#fef3c7';
          tctx.fillRect(px + 4, py + 5, 6, 5);
          tctx.fillStyle = '#475569';
          tctx.fillRect(px + 5, py + 6, 4, 1);
          tctx.fillRect(px + 5, py + 8, 3, 1);
          tctx.fillStyle = '#10b981';
          tctx.fillRect(px + 11, py + 5, 2, 3);
          tctx.fillStyle = '#fde68a';
          tctx.fillRect(px + 11, py + 4, 2, 1);
        } else if (tp === T.CASE_LEDGER) {
          // Indoor Sleuth's Case Ledger desk: dark mahogany study table, ivory dossier, crimson seal & brass lens
          tctx.fillStyle = '#3b2642';
          tctx.fillRect(px + 2, py + 3, S - 4, S - 5);
          tctx.fillStyle = '#583963';
          tctx.fillRect(px + 3, py + 4, S - 6, S - 7);
          tctx.fillStyle = '#f8fafc';
          tctx.fillRect(px + 4, py + 5, 6, 5);
          tctx.fillStyle = '#ef4444';
          tctx.fillRect(px + 8, py + 5, 2, 2);
          tctx.fillStyle = '#475569';
          tctx.fillRect(px + 5, py + 7, 4, 1);
          tctx.fillRect(px + 5, py + 9, 3, 1);
          tctx.fillStyle = '#fbbf24';
          tctx.fillRect(px + 11, py + 5, 3, 3);
          tctx.fillStyle = '#bae6fd';
          tctx.fillRect(px + 12, py + 6, 1, 1);
        } else if (tp === T.MORGUE_SLAB) {
          // Indoor Gravetender's Autopsy Morgue Slab: oak trestle base, pale slate slab with drainage groove & surgical tray
          tctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
          tctx.fillRect(px + 1, py + 12, S - 2, 2);
          tctx.fillStyle = '#5c4028';
          tctx.fillRect(px + 2, py + 9, 3, 4);
          tctx.fillRect(px + S - 5, py + 9, 3, 4);
          tctx.fillStyle = '#64748b';
          tctx.fillRect(px + 1, py + 4, S - 2, 7);
          tctx.fillStyle = '#94a3b8';
          tctx.fillRect(px + 2, py + 5, S - 4, 5);
          tctx.fillStyle = '#475569';
          tctx.fillRect(px + 3, py + 7, S - 8, 1);
          tctx.fillStyle = '#cbd5e1';
          tctx.fillRect(px + S - 4, py + 5, 2, 3);
        } else if (tp === T.IRON_ORE) {
          // Dark basalt outcrop veined with oxidized rust-orange iron ore
          tctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
          tctx.fillRect(px + 2, py + 12, S - 4, 2);
          tctx.fillStyle = '#334155';
          tctx.fillRect(px + 2, py + 5, S - 4, 8);
          tctx.fillStyle = '#475569';
          tctx.fillRect(px + 3, py + 4, S - 6, 5);
          tctx.fillStyle = '#b45309';
          tctx.fillRect(px + 4, py + 6, 3, 2);
          tctx.fillRect(px + 9, py + 8, 3, 2);
          tctx.fillStyle = '#ea580c';
          tctx.fillRect(px + 5, py + 6, 1, 1);
          tctx.fillRect(px + 10, py + 8, 1, 1);
        } else if (tp === T.IRONWOOD_TREE) {
          // Dense bronze-bark trunk + deep blue-emerald hardwood canopy
          tctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          tctx.fillRect(px + 3, py + 12, 10, 3);
          tctx.fillStyle = '#3b2416';
          tctx.fillRect(px + 6, py + 8, 4, 6);
          tctx.fillStyle = '#1f2937';
          tctx.fillRect(px + 2, py + 2, 12, 7);
          tctx.fillStyle = '#2d3b2e';
          tctx.fillRect(px + 3, py + 3, 10, 5);
          tctx.fillStyle = '#785a46';
          tctx.fillRect(px + 7, py + 9, 2, 4);
        } else if (tp === T.GRANITE_NODE) {
          // Pale speckled dressed-granite outcrop
          tctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
          tctx.fillRect(px + 2, py + 12, S - 4, 2);
          tctx.fillStyle = '#64748b';
          tctx.fillRect(px + 2, py + 5, S - 4, 8);
          tctx.fillStyle = '#94a3b8';
          tctx.fillRect(px + 3, py + 4, S - 6, 5);
          tctx.fillStyle = '#e2e8f0';
          tctx.fillRect(px + 4, py + 5, 2, 1);
          tctx.fillRect(px + 9, py + 6, 2, 1);
          tctx.fillRect(px + 6, py + 9, 2, 1);
        } else if (tp === T.FORGE_LEDGER) {
          // Dark charred drafting desk with brass caliper & iron ingot sample
          tctx.fillStyle = '#4a2511';
          tctx.fillRect(px + 2, py + 3, S - 4, S - 5);
          tctx.fillStyle = '#7c2d12';
          tctx.fillRect(px + 3, py + 4, S - 6, S - 7);
          tctx.fillStyle = '#e2e8f0';
          tctx.fillRect(px + 4, py + 5, 6, 5);
          tctx.fillStyle = '#0f172a';
          tctx.fillRect(px + 5, py + 6, 4, 3);
          tctx.fillStyle = '#94a3b8';
          tctx.fillRect(px + 11, py + 6, 3, 2);
          tctx.fillStyle = '#f59e0b';
          tctx.fillRect(px + 11, py + 9, 2, 1);
        } else if (tp === T.BLOOMERY) {
          // Tall stone smelting kiln with glowing ember hearth slit when lit
          tctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          tctx.fillRect(px + 1, py + 13, S - 2, 2);
          tctx.fillStyle = '#334155';
          tctx.fillRect(px + 2, py + 2, S - 4, 12);
          tctx.fillStyle = '#64748b';
          tctx.fillRect(px + 3, py + 1, S - 6, 4);
          tctx.fillStyle = '#0f172a';
          tctx.fillRect(px + 5, py + 2, 6, 2);
          const hot = tile.fuel > 0;
          tctx.fillStyle = hot ? '#f97316' : '#1e293b';
          tctx.fillRect(px + 5, py + 9, 6, 4);
          if (hot) {
            tctx.fillStyle = '#fde047';
            tctx.fillRect(px + 6, py + 10, 4, 2);
          }
        } else if (tp === T.ANVIL) {
          // Oak stump + horned black-iron forging anvil
          tctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
          tctx.fillRect(px + 3, py + 12, 10, 2);
          tctx.fillStyle = '#6b4226';
          tctx.fillRect(px + 4, py + 8, 8, 5);
          tctx.fillStyle = '#1e293b';
          tctx.fillRect(px + 2, py + 5, 11, 3);
          tctx.fillRect(px + 1, py + 6, 3, 2);
          tctx.fillStyle = '#94a3b8';
          tctx.fillRect(px + 4, py + 5, 8, 1);
        } else if (tp === T.ARMORY_RACK) {
          // Wooden weapons rack showing steel blade/axe & mail silhouettes when stocked
          tctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
          tctx.fillRect(px + 2, py + 13, 12, 2);
          tctx.fillStyle = '#5c3a1e';
          tctx.fillRect(px + 2, py + 3, 2, 11);
          tctx.fillRect(px + 12, py + 3, 2, 11);
          tctx.fillRect(px + 2, py + 4, 12, 2);
          tctx.fillRect(px + 2, py + 10, 12, 2);
          const a = tile.armory;
          if (a && ((a.ironBlades || 0) + (a.sabBlades || 0) + (a.ironAxes || 0)) > 0) {
            tctx.fillStyle = '#cbd5e1';
            tctx.fillRect(px + 5, py + 3, 1.5, 9);
            tctx.fillRect(px + 9, py + 4, 2, 7);
          }
          if (a && ((a.ironMails || 0) + (a.sabMails || 0) + (a.leatherJerkins || 0)) > 0) {
            tctx.fillStyle = ((a.ironMails || 0) + (a.sabMails || 0)) > 0 ? '#94a3b8' : '#b45309';
            tctx.fillRect(px + 6, py + 6, 4, 4);
          }
        } else if (tp === T.ALEMBIC) {
          // Stone pedestal + copper distillation vessel + teal condenser coil + spirit flame
          tctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          tctx.fillRect(px + 2, py + 13, 12, 2);
          tctx.fillStyle = '#475569';
          tctx.fillRect(px + 3, py + 10, 10, 4);
          tctx.fillStyle = '#b45309';
          tctx.fillRect(px + 4, py + 5, 6, 5);
          tctx.fillStyle = '#d97706';
          tctx.fillRect(px + 5, py + 3, 4, 2);
          tctx.fillStyle = '#5eead4';
          tctx.fillRect(px + 9, py + 4, 3, 1.5);
          tctx.fillRect(px + 11, py + 5, 1.5, 5);
          if (tile.alembicStock && tile.alembicStock.progress > 0) {
            tctx.fillStyle = '#2dd4bf';
            tctx.fillRect(px + 6, py + 10, 2, 2);
            tctx.fillStyle = '#fef08a';
            tctx.fillRect(px + 10, py + 10, 2, 2);
          }
        } else if (tp === T.APOTHECARY_SHELF) {
          // Dark timber shelf stocked with colored glass phials
          tctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
          tctx.fillRect(px + 2, py + 13, 12, 2);
          tctx.fillStyle = '#4a2511';
          tctx.fillRect(px + 2, py + 2, 12, 12);
          tctx.fillStyle = '#1f2937';
          tctx.fillRect(px + 3, py + 3, 10, 3);
          tctx.fillRect(px + 3, py + 8, 10, 3);
          const ap = tile.apothecary;
          if (!ap || (ap.poultice || 0) > 0) { tctx.fillStyle = '#4ade80'; tctx.fillRect(px + 4, py + 4, 2, 2); }
          if (!ap || (ap.frostTonic || 0) > 0) { tctx.fillStyle = '#38bdf8'; tctx.fillRect(px + 7, py + 4, 2, 2); }
          if (!ap || (ap.calmingDraught || 0) > 0) { tctx.fillStyle = '#c084fc'; tctx.fillRect(px + 10, py + 4, 2, 2); }
          if (ap && (ap.herbs || 0) > 0) { tctx.fillStyle = '#14b8a6'; tctx.fillRect(px + 4, py + 9, 5, 2); }
        } else if (tp === T.ALCHEMY_LEDGER) {
          // Dark teal wooden formulary desk with open codex & mortar/pestle
          tctx.fillStyle = '#134e4a';
          tctx.fillRect(px + 2, py + 3, S - 4, S - 5);
          tctx.fillStyle = '#0f766e';
          tctx.fillRect(px + 3, py + 4, S - 6, 7);
          tctx.fillStyle = '#fef3c7';
          tctx.fillRect(px + 4, py + 5, 5, 4);
          tctx.fillStyle = '#94a3b8';
          tctx.fillRect(px + 10, py + 6, 3, 3);
          tctx.fillStyle = '#2dd4bf';
          tctx.fillRect(px + 11, py + 5, 1.5, 2);
        } else if (tp === T.LOFT_STAIRS) {
          // Timber Boarding Loft stairwell with receding step treads & oak railing
          tctx.fillStyle = '#2b1b10';
          tctx.fillRect(px + 1, py + 1, S - 2, S - 2);
          for (let s = 0; s < 5; s++) {
            tctx.fillStyle = (s % 2 === 0) ? '#78350f' : '#92400e';
            tctx.fillRect(px + 2, py + 2 + s * 2.5, S - 4, 2);
          }
          tctx.fillStyle = '#b45309';
          tctx.fillRect(px + 1, py + 1, 2, S - 2);
          tctx.fillRect(px + S - 3, py + 1, 2, S - 2);
        } else if (tp === T.DEAD_DROP) {
          // Hollow oak/rock cache with tucked leather pack & brass clasp
          tctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          tctx.fillRect(px + 2, py + 12, S - 4, 2.5);
          tctx.fillStyle = '#451a03';
          tctx.fillRect(px + 2, py + 4, S - 4, 9);
          tctx.fillStyle = '#78350f';
          tctx.fillRect(px + 3, py + 5, S - 6, 7);
          tctx.fillStyle = '#292524';
          tctx.fillRect(px + 5, py + 6, 6, 5);
          tctx.fillStyle = '#fbbf24';
          tctx.fillRect(px + 7, py + 8, 2, 1.5);
        } else if (tp === T.OCCULT_SHRINE) {
          // Dark basalt stone with violet-crimson sigil & twin wax candles
          tctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          tctx.fillRect(px + 2, py + 12, S - 4, 2.5);
          tctx.fillStyle = '#1e1b24';
          tctx.fillRect(px + 3, py + 3, S - 6, 10);
          tctx.fillStyle = '#3b2e4a';
          tctx.fillRect(px + 4, py + 4, S - 8, 8);
          tctx.fillStyle = '#c084fc';
          tctx.fillRect(px + 7, py + 5, 2, 5);
          tctx.fillRect(px + 5.5, py + 6.5, 5, 1.5);
          tctx.fillStyle = '#e11d48';
          tctx.fillRect(px + 7.5, py + 7, 1, 1);
          tctx.fillStyle = '#fef3c7';
          tctx.fillRect(px + 2.5, py + 9, 1.5, 3);
          tctx.fillRect(px + S - 4, py + 9, 1.5, 3);
          tctx.fillStyle = '#fb923c';
          tctx.fillRect(px + 2.5, py + 7.5, 1.5, 1.5);
          tctx.fillRect(px + S - 4, py + 7.5, 1.5, 1.5);
        } else if (tp === T.HALL_CARPET) {
          // Crimson woven aisle runner bordered by twin gold threads
          tctx.fillStyle = '#7f1d1d';
          tctx.fillRect(px + 2, py, S - 4, S);
          tctx.fillStyle = '#991b1b';
          tctx.fillRect(px + 4, py, S - 8, S);
          tctx.fillStyle = '#d97706';
          tctx.fillRect(px + 2.5, py, 1.2, S);
          tctx.fillRect(px + S - 3.7, py, 1.2, S);
          tctx.fillStyle = '#fbbf24';
          tctx.fillRect(px + 7, py + 6, 2, 4);
        } else if (tp === T.MOOT_BENCH) {
          // Carved oak pew facing north toward the Council Dais
          tctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
          tctx.fillRect(px + 1, py + 12, S - 2, 2);
          tctx.fillStyle = '#451a03';
          tctx.fillRect(px + 1, py + 9.5, S - 2, 3.2);
          tctx.fillStyle = '#78350f';
          tctx.fillRect(px + 1.5, py + 5.5, S - 3, 4.2);
          tctx.fillStyle = '#92400e';
          tctx.fillRect(px + 2, py + 6, S - 4, 2);
          tctx.fillStyle = '#b45309';
          tctx.fillRect(px + 1, py + 5, 1.6, 7.5);
          tctx.fillRect(px + S - 2.6, py + 5, 1.6, 7.5);
        } else if (tp === T.COUNCIL_DAIS) {
          // Carved stone/oak speaker's rostrum on crimson mat with gold lectern trim & civic lantern
          tctx.fillStyle = 'rgba(127, 29, 29, 0.55)';
          tctx.fillRect(px + 1, py + 1, S - 2, S - 2);
          tctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
          tctx.fillRect(px + 1, py + 13, S - 2, 2);
          tctx.fillStyle = '#475569';
          tctx.fillRect(px + 1.5, py + 9.5, S - 3, 4);
          tctx.fillStyle = '#6b3a16';
          tctx.fillRect(px + 3, py + 3.5, S - 6, 7);
          tctx.fillStyle = '#92400e';
          tctx.fillRect(px + 4, py + 4.5, S - 8, 5);
          tctx.fillStyle = '#f59e0b';
          tctx.fillRect(px + 3, py + 3, S - 6, 1.5);
          tctx.fillStyle = '#fef3c7';
          tctx.fillRect(px + 5.5, py + 4, 5, 3);
          tctx.fillStyle = '#fbbf24';
          tctx.fillRect(px + 11.5, py + 2.2, 2.2, 2.2);
          tctx.fillStyle = '#fef08a';
          tctx.fillRect(px + 12, py + 2.6, 1.2, 1.2);
        } else if (tp === T.BALLOT_URN) {
          // Iron-banded cedar ballot chest perched on the central crimson/gold runner
          tctx.fillStyle = '#7f1d1d';
          tctx.fillRect(px + 2, py, S - 4, S);
          tctx.fillStyle = '#d97706';
          tctx.fillRect(px + 2.5, py, 1.2, S);
          tctx.fillRect(px + S - 3.7, py, 1.2, S);
          tctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          tctx.fillRect(px + 2.5, py + 12.5, S - 5, 2);
          tctx.fillStyle = '#5c2d0e';
          tctx.fillRect(px + 3.5, py + 5, S - 7, 8);
          tctx.fillStyle = '#78350f';
          tctx.fillRect(px + 4.5, py + 6, S - 9, 6);
          tctx.fillStyle = '#334155';
          tctx.fillRect(px + 3.5, py + 5, 1.3, 8);
          tctx.fillRect(px + S - 4.8, py + 5, 1.3, 8);
          tctx.fillStyle = '#0f172a';
          tctx.fillRect(px + 5.5, py + 5.2, 5, 1.2);
          tctx.fillStyle = '#fbbf24';
          tctx.fillRect(px + 7.2, py + 8.5, 1.8, 2);
          tctx.fillStyle = '#f8fafc';
          tctx.fillRect(px + 6.5, py + 3.2, 3, 2);
        } else if (tp === T.FLOWER_TROUGH) {
          blitPropSprite(tctx, 'flower_trough', px, py, S);
        } else if (tp === T.CARVED_LANTERN) {
          blitPropSprite(tctx, 'carved_lantern', px, py, S);
        } else if (tp === T.FOUNDERS_STATUE) {
          blitPropSprite(tctx, 'founders_statue', px, py, S);
        } else if (tp === T.DICE_TABLE) {
          blitPropSprite(tctx, 'dice_table', px, py, S);
        } else if (tp === T.BARD_STAGE) {
          const isRight = tile.isStageRight === true ||
            (tile.isStageRight === undefined && x > 0 && App.world.grid[y][x - 1].type === T.BARD_STAGE);
          blitPropSprite(tctx, isRight ? 'bard_stage_r' : 'bard_stage_l', px, py, S);
        } else if (tp === T.ARCHERY_BUTT) {
          blitPropSprite(tctx, 'archery_butt', px, py, S);
        } else if (tp === T.PILLORY) {
          blitPropSprite(tctx, 'pillory', px, py, S);
        } else if (tp === T.ARENA_POST) {
          blitPropSprite(tctx, 'arena_post', px, py, S);
        } else if (tp === T.DECOR_LANTERN) {
          blitPropSprite(tctx, 'decor_lantern', px, py, S);
        } else if (tp === T.DECOR_BRAZIER) {
          blitPropSprite(tctx, 'decor_brazier', px, py, S);
        } else if (tp === T.DECOR_BANNER_POST) {
          blitPropSprite(tctx, 'decor_banner_post', px, py, S);
        } else if (tp === T.DECOR_FLOWER_BED) {
          const decSeason = App.world.season || 'Spring';
          const fKey = decSeason === 'Winter'
            ? 'decor_flower_bed_winter'
            : (decSeason === 'Autumn' ? 'decor_flower_bed_autumn' : 'decor_flower_bed_bloom');
          blitPropSprite(tctx, fKey, px, py, S);
        } else if (tp === T.DECOR_HEDGE) {
          blitPropSprite(tctx, 'decor_hedge', px, py, S);
        } else if (tp === T.DECOR_FOUNTAIN) {
          blitPropSprite(tctx, 'decor_fountain', px, py, S);
        } else if (tp === T.DECOR_BENCH) {
          blitPropSprite(tctx, 'decor_bench', px, py, S);
        } else if (tp === T.DECOR_FENCE) {
          blitPropSprite(tctx, FENCE_SPRITE_KEYS[getTimberFenceMask(App.world, x, y)], px, py, S);
        } else if (tp === T.DECOR_SIGNPOST) {
          blitPropSprite(tctx, 'decor_signpost', px, py, S);
        } else if (tp === T.DECOR_BARREL_CLUSTER) {
          blitPropSprite(tctx, 'decor_barrel_cluster', px, py, S);
        } else if (tp === T.ARENA_SAND) {
          // Warm 3-tone raked sand floor with outer hemp ring ropes & drop shadow (DVR-safe neighbor fallback!)
          tctx.fillStyle = '#a88959';
          tctx.fillRect(px, py, S, S);
          tctx.fillStyle = '#947649';
          tctx.fillRect(px, py + ((y & 1) ? 4 : 11), S, 1);
          tctx.fillStyle = '#c4a776';
          if (((x + y) & 1) === 0) tctx.fillRect(px + 2, py + 3, 4, 1);
          tctx.fillRect(px + 8, py + 10, 4, 1);
          let lx = tile.arenaLocalX;
          let ly = tile.arenaLocalY;
          if (lx === undefined || ly === undefined) {
            const isArenaTile = (tx, ty) => {
              if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
              const nt = App.world.grid[ty][tx].type;
              return nt === T.ARENA_SAND || nt === T.ARENA_POST;
            };
            let minAx = x, minAy = y;
            while (minAx > 0 && isArenaTile(minAx - 1, y)) minAx--;
            while (minAy > 0 && isArenaTile(x, minAy - 1)) minAy--;
            lx = x - minAx;
            ly = y - minAy;
          }
          if (lx === 0 || lx === 4 || ly === 0 || ly === 4) {
            tctx.fillStyle = 'rgba(0,0,0,0.28)';
            if (ly === 0 && lx !== 2) tctx.fillRect(px, py + 5, S, 1);
            if (ly === 4 && lx !== 2) tctx.fillRect(px, py + S - 3, S, 1);
            if (lx === 0 && ly !== 2) tctx.fillRect(px + 5, py, 1, S);
            if (lx === 4 && ly !== 2) tctx.fillRect(px + S - 3, py, 1, S);
            tctx.fillStyle = '#e5d3a6';
            if (ly === 0 && lx !== 2) tctx.fillRect(px, py + 3, S, 2);
            if (ly === 4 && lx !== 2) tctx.fillRect(px, py + S - 5, S, 2);
            if (lx === 0 && ly !== 2) tctx.fillRect(px + 3, py, 2, S);
            if (lx === 4 && ly !== 2) tctx.fillRect(px + S - 5, py, 2, S);
            tctx.fillStyle = '#fef3c7';
            if (ly === 0 && lx !== 2) tctx.fillRect(px, py + 3, S, 1);
            if (ly === 4 && lx !== 2) tctx.fillRect(px, py + S - 5, S, 1);
            if (lx === 0 && ly !== 2) tctx.fillRect(px + 3, py, 1, S);
            if (lx === 4 && ly !== 2) tctx.fillRect(px + S - 5, py, 1, S);
          } else if (lx === 2 && ly === 2) {
            tctx.strokeStyle = 'rgba(120, 53, 15, 0.42)';
            tctx.lineWidth = 1.2;
            tctx.beginPath();
            tctx.arc(px + S * 0.5, py + S * 0.5, S * 0.42, 0, Math.PI * 2);
            tctx.stroke();
            tctx.strokeStyle = 'rgba(253, 230, 138, 0.35)';
            tctx.lineWidth = 0.8;
            tctx.beginPath();
            tctx.arc(px + S * 0.5, py + S * 0.5, S * 0.28, 0, Math.PI * 2);
            tctx.stroke();
          }
        } else if (tp === T.BREWING_VAT) {
          // Copper-hooped oak Brewing Vat + twin mini ale kegs + golden ale foam
          tctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
          tctx.fillRect(px + 1, py + 13, S - 2, 2);
          tctx.fillStyle = '#4a250c';
          tctx.fillRect(px + 2, py + 3, S - 5, 10);
          tctx.fillStyle = '#78350f';
          tctx.fillRect(px + 3, py + 4, S - 7, 8);
          tctx.fillStyle = '#d97706';
          tctx.fillRect(px + 2, py + 5, S - 5, 1.5);
          tctx.fillRect(px + 2, py + 10, S - 5, 1.5);
          tctx.fillStyle = '#fde68a';
          tctx.fillRect(px + 4, py + 3, S - 9, 2);
          // Flanking brass-tapped keg
          tctx.fillStyle = '#5c2d0e';
          tctx.fillRect(px + 12, py + 6, 3, 6);
          tctx.fillStyle = '#fbbf24';
          tctx.fillRect(px + 12, py + 8, 3, 1);
        } else if (tp === T.BAR_COUNTER) {
          // Dark oak Bar Counter slab + amber rail + twin iron-hooped Ale Casks with brass taps
          tctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          tctx.fillRect(px, py + 12, S, 2.5);
          tctx.fillStyle = '#3b1d0a';
          tctx.fillRect(px, py + 3, S, 9);
          tctx.fillStyle = '#6b3410';
          tctx.fillRect(px, py + 2, S, 4);
          tctx.fillStyle = '#b45309';
          tctx.fillRect(px, py + 5, S, 1.5);
          // Twin Ale Casks seated along back counter
          tctx.fillStyle = '#451a03';
          tctx.fillRect(px + 2, py + 1, 4, 5);
          tctx.fillRect(px + 9, py + 1, 4, 5);
          tctx.fillStyle = '#94a3b8';
          tctx.fillRect(px + 2, py + 2, 4, 1);
          tctx.fillRect(px + 9, py + 2, 4, 1);
          tctx.fillStyle = '#fbbf24';
          tctx.fillRect(px + 3, py + 4, 1.5, 1.5);
          tctx.fillRect(px + 10, py + 4, 1.5, 1.5);
          tctx.fillStyle = '#fef3c7';
          tctx.fillRect(px + 7, py + 3, 1.5, 1.5);
        } else if (tp === T.TAVERN_TABLE) {
          // Long communal Mead Hall feast table (joins smoothly with adjacent TAVERN_TABLE tiles!)
          const leftJoin = x > 0 && row[x - 1].type === T.TAVERN_TABLE;
          const rightJoin = x + 1 < W && row[x + 1].type === T.TAVERN_TABLE;
          const xL = leftJoin ? px : px + 1;
          const xR = rightJoin ? px + S : px + S - 1;
          const tw = xR - xL;
          tctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
          tctx.fillRect(xL, py + 12, tw, 2);
          // Twin benches
          tctx.fillStyle = '#3f220e';
          tctx.fillRect(xL + (leftJoin ? 0 : 1), py + 2, tw - (leftJoin ? 0 : 1) - (rightJoin ? 0 : 1), 2);
          tctx.fillRect(xL + (leftJoin ? 0 : 1), py + 11, tw - (leftJoin ? 0 : 1) - (rightJoin ? 0 : 1), 2);
          // Joined tabletop planks
          tctx.fillStyle = '#78350f';
          tctx.fillRect(xL, py + 5, tw, 5);
          tctx.fillStyle = '#92400e';
          tctx.fillRect(xL, py + 5, tw, 2);
          tctx.fillStyle = '#451a03';
          tctx.fillRect(xL, py + 7.5, tw, 0.8);
          // Tankard & candle specks
          tctx.fillStyle = '#fbbf24';
          tctx.fillRect(px + 4, py + 6, 2, 2);
          if ((x + y) & 1) {
            tctx.fillStyle = '#fef08a';
            tctx.fillRect(px + 10, py + 6, 2, 2);
          ctx.stroke();
        } else {
            tctx.fillStyle = '#fde68a';
            tctx.fillRect(px + 10, py + 7, 2, 1.5);
          }
        } else if (tp === T.BERRY_BUSH) {
          const stagger = (h % 100) / 100;
          const bushDormant = (isWinter && (cellSnow > 0.22 || seasonProg > 0.15)) ||
                              (isSpring && cellSnow > 0.30 && seasonProg < 0.20);
          if (bushDormant) {
            const dCol = (snowQ >= 3 && tile.temp <= 15) ? PROP_COL.BUSH_DORMANT_SNOW : PROP_COL.BUSH_DORMANT;
            tctx.drawImage(atlasCanvas, dCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          ctx.stroke();
        } else {
            const bCol = (h & 1) ? PROP_COL.BUSH_B : PROP_COL.BUSH_A;
            tctx.drawImage(atlasCanvas, bCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
            if (isSpring && tile.berries === 0) {
              tctx.fillStyle = '#3b5e34';
              tctx.fillRect(px + 4, py + 4, 4, 2);
              if ((h & 1) === 0) {
                tctx.fillStyle = '#e2e8f0';
                tctx.fillRect(px + 5, py + 5, 1.5, 1.5);
                tctx.fillRect(px + 10, py + 7, 1.5, 1.5);
              }
            } else if (isAutumn && seasonProg >= stagger * 0.55) {
              tctx.fillStyle = AUTUMN_LEAF_COLORS[(h >>> 2) & 3];
              tctx.globalAlpha = 0.78;
              tctx.fillRect(px + 3, py + 3, S - 6, 5);
              tctx.fillRect(px + 2, py + 6, S - 5, 4);
              tctx.globalAlpha = 1.0;
            }
            if (snowQ >= 2 && tile.temp <= 15) {
              tctx.fillStyle = SNOW_LUT_HI[snowQ];
              tctx.fillRect(px + 4, py + 3, S - 8, snowQ >= 9 ? 2.8 : 2.0);
            }
          }
        } else if (tp === T.HERB_PATCH) {
          const herbDormant = (isWinter && cellSnow > 0.25) || (tile.charges || 0) <= 0;
          if (herbDormant) {
            tctx.fillStyle = '#2f3e34';
            tctx.fillRect(px + 4, py + 9, 8, 2);
            tctx.fillRect(px + 5, py + 7, 2, 3);
            tctx.fillRect(px + 9, py + 8, 2, 2);
          ctx.stroke();
        } else {
            tctx.fillStyle = '#1f4d36';
            tctx.fillRect(px + 3, py + 6, 10, 7);
            tctx.fillStyle = '#2d6a4f';
            tctx.fillRect(px + 4, py + 4, 8, 6);
            tctx.fillStyle = '#5eead4';
            tctx.fillRect(px + 5, py + 5, 2, 2);
            tctx.fillStyle = '#c084fc';
            tctx.fillRect(px + 9, py + 6, 2, 2);
            if ((tile.charges || 0) >= 3) {
              tctx.fillStyle = '#99f6e4';
              tctx.fillRect(px + 7, py + 8, 1.5, 1.5);
            }
          }
        }
      }
    }

    // v2.1.3 Pre-bake static 16x16 pixel-art seasonal holiday decorations onto terrainCacheCanvas
    // (Swaying spring_bunting_post & summer_fair_pennant render live in draw() using 3 cached frames!)
    if (App.world.seasonalDecor && App.world.seasonalDecor.length > 0) {
      const decList = App.world.seasonalDecor;
      for (let di = 0; di < decList.length; di++) {
        const dec = decList[di];
        if (!dec || dec.x < 0 || dec.y < 0 || dec.x >= W || dec.y >= H) continue;
        const k = dec.kind;
        if (k === 'spring_bunting_post' || k === 'summer_fair_pennant') continue;
        blitPropSprite(tctx, k, dec.x * S, dec.y * S, S);
      }
    }

    bakeAmbientClutterLayer(tctx, S, season);
    bakeEstateDollhouseDetails(tctx, S, season);

    App.world.terrainDirty = false;
    App.world.terrainDirtySoft = false;
    App.lastTerrainBakeTick = App.world.tickCount;
    App.lastTerrainBakeMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    App.lastTerrainSeason = season;
    App.lastTerrainShoreIce = showShoreIce;
  }

  function drawDvrWorldOverlay(S, view, activeEvent) {
    if (!view || !view.npcs) return;
    const camZ = App.camera;
    const isZoomed = Boolean(camZ && camZ.zoom > 1.0001);
    const vMinX = isZoomed ? camZ.x * S : 0;
    const vMaxX = isZoomed ? (camZ.x + camZ.w) * S : canvas.width;
    const vMinY = isZoomed ? camZ.y * S : 0;
    const vMaxY = isZoomed ? (camZ.y + camZ.h) * S : canvas.height;
    const centerTileX = isZoomed ? (camZ.x + camZ.w * 0.5) : (canvas.width * 0.5) / S;
    const centerTileY = isZoomed ? (camZ.y + camZ.h * 0.5) : (canvas.height * 0.5) / S;
    const nearRadius = isZoomed ? 14 : 8;
    const pulse = 0.5 + Math.sin(App.frameCounter * 0.14) * 0.5;

    // Subtle pulsing reticle on event coordinates
    if (activeEvent && activeEvent.posX >= 0 && activeEvent.posY >= 0) {
      const ex = activeEvent.posX * S + S * 0.5;
      const ey = activeEvent.posY * S + S * 0.5;
      ctx.save();
      ctx.strokeStyle = activeEvent.color || '#ef4444';
      ctx.globalAlpha = 0.35 + pulse * 0.45;
      ctx.lineWidth = 1.6;
      const r = 10 + pulse * 5;
      ctx.beginPath();
      ctx.arc(ex, ey, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([3, 3]);
      ctx.globalAlpha = 0.65;
      ctx.strokeRect(activeEvent.posX * S + 1, activeEvent.posY * S + 1, S - 2, S - 2);
      ctx.restore();
    }

    const selId = App.dvrSelectedNpcId || 0;
    const hoverId = App.dvrHoverNpcId || 0;
    const followId = (camZ && camZ.followNpcId) ? camZ.followNpcId : 0;
    const actorId = (activeEvent && activeEvent.actorId) ? activeEvent.actorId : 0;
    const victimId = (activeEvent && activeEvent.victimId) ? activeEvent.victimId : 0;

    let ambientPills = 0;
    ctx.save();
    ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < view.npcCount; i++) {
      const n = view.npcs[i];
      if (!n || !n.alive || n.inLodging) continue;
      const cx = n.rx * S + S * 0.5;
      const cy = n.ry * S + S * 0.5;
      if (cx < vMinX - S || cx > vMaxX + S || cy < vMinY - S || cy > vMaxY + S) continue;

      const isActor = actorId > 0 && n.id === actorId;
      const isVictim = victimId > 0 && n.id === victimId;
      const isSel = selId > 0 && n.id === selId;
      const isHover = hoverId > 0 && n.id === hoverId;
      const isFollow = followId > 0 && n.id === followId;

      // Spotlight rings
      if (isActor) {
        ctx.save();
        ctx.strokeStyle = '#ef4444';
        ctx.globalAlpha = 0.40 + (1 - pulse) * 0.35;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, cy - 0.5, 11.5 + pulse * 3.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 2.2;
        const ir = 9.0 + pulse * 0.8;
        ctx.beginPath();
        ctx.arc(cx, cy - 0.5, ir, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - ir - 3, cy - 0.5); ctx.lineTo(cx - ir + 1, cy - 0.5);
        ctx.moveTo(cx + ir - 1, cy - 0.5); ctx.lineTo(cx + ir + 3, cy - 0.5);
        ctx.moveTo(cx, cy - 0.5 - ir - 3); ctx.lineTo(cx, cy - 0.5 - ir + 1);
        ctx.moveTo(cx, cy - 0.5 + ir - 1); ctx.lineTo(cx, cy - 0.5 + ir + 3);
        ctx.stroke();
        ctx.restore();
      } else if (isVictim) {
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.globalAlpha = 0.38 + (1 - pulse) * 0.32;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy - 0.5, 11.0 + pulse * 3.0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.94;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(cx, cy - 0.5, 8.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (isSel || isFollow) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(cx, cy - 0.5, isActor || isVictim ? 13.5 : 9.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Floating Name + Action Pill
      const isPriority = isActor || isVictim || isSel || isHover || isFollow;
      let drawPill = isPriority;
      if (!drawPill && !n.isCommonfolk && ambientPills < 6) {
        const distCenter = Math.hypot(n.rx - centerTileX, n.ry - centerTileY);
        if (distCenter <= nearRadius) {
          drawPill = true;
          ambientPills++;
        }
      }
      if (!drawPill) continue;

      const rawAct = n.action || (n.isSleeping ? 'Sleeping' : 'Idle');
      const shortAct = rawAct.length > 30 ? `${rawAct.slice(0, 28)}..` : rawAct;
      const label = `${n.name} \u2022 "${shortAct}"`;
      const tw = ctx.measureText(label).width + 10;
      const th = 14.5;
      const px = Math.max(vMinX + 3, Math.min(vMaxX - tw - 3, cx - tw * 0.5));
      const py = Math.max(vMinY + 3, n.ry * S - th - (isActor || isVictim || isSel ? 9 : 5));
      const borderColor = isActor ? '#ef4444' : (isVictim ? '#f59e0b' : (isSel || isFollow ? '#38bdf8' : 'rgba(148,163,184,0.65)'));
      const textColor = isActor ? '#fecaca' : (isVictim ? '#fde68a' : (isSel || isFollow ? '#bae6fd' : '#e2e8f0'));

      ctx.globalAlpha = isPriority ? 0.95 : 0.80;
      ctx.fillStyle = '#090e1a';
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = isPriority ? 1.3 : 0.9;
      drawRoundedRect(px, py, tw, th, 4);
      ctx.fill();
      ctx.stroke();

      ctx.globalAlpha = isPriority ? 1.0 : 0.90;
      ctx.fillStyle = textColor;
      ctx.fillText(label, px + 5, py + th * 0.5 + 0.3);
    }
    ctx.restore();
  }

  function drawDvrScreenOverlay(view, activeEvent) {
    if (!view) return;
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.save();

    // Subtle cinematic amber-dark edge vignette & inner replay frame border
    const edgeAlpha = 0.24;
    const topGrad = ctx.createLinearGradient(0, 0, 0, 56);
    topGrad.addColorStop(0, `rgba(2, 6, 23, ${edgeAlpha})`);
    topGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, cw, 56);
    const botGrad = ctx.createLinearGradient(0, ch, 0, ch - 56);
    botGrad.addColorStop(0, `rgba(2, 6, 23, ${edgeAlpha})`);
    botGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, ch - 56, cw, 56);
    const leftGrad = ctx.createLinearGradient(0, 0, 48, 0);
    leftGrad.addColorStop(0, `rgba(2, 6, 23, ${edgeAlpha * 0.7})`);
    leftGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, 48, ch);
    const rightGrad = ctx.createLinearGradient(cw, 0, cw - 48, 0);
    rightGrad.addColorStop(0, `rgba(2, 6, 23, ${edgeAlpha * 0.7})`);
    rightGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(cw - 48, 0, 48, ch);

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, cw - 2, ch - 2);

    // Top-center Replay Event Banner when within ±60 ticks of a major event
    // (Top-left clock badge + clickable Return to LIVE button now live in #dvr-top-banner)
    if (activeEvent) {
      const ehh = String(Math.floor(activeEvent.hour || 0)).padStart(2, '0');
      const emm = String(Math.floor(((activeEvent.hour || 0) % 1) * 60)).padStart(2, '0');
      const iconStr = activeEvent.icon ? `${activeEvent.icon} ` : '';
      const evText = `[D${activeEvent.day} ${ehh}:${emm}] ${iconStr}${activeEvent.label}`;
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      const maxBannerW = cw - 520;
      let displayStr = evText;
      let ew = ctx.measureText(displayStr).width + 28;
      if (maxBannerW > 180 && ew > maxBannerW) {
        while (displayStr.length > 24 && ew > maxBannerW) {
          displayStr = `${displayStr.slice(0, -4)}...`;
          ew = ctx.measureText(displayStr).width + 28;
        }
      }
      const bx = Math.max(410, Math.round((cw - ew) * 0.5));
      const by = 12;
      const bh = 28;
      ctx.fillStyle = 'rgba(9, 14, 26, 0.94)';
      ctx.strokeStyle = activeEvent.color || '#f59e0b';
      ctx.lineWidth = 1.5;
      drawRoundedRect(bx, by, ew, bh, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = activeEvent.color || '#f59e0b';
      ctx.fillRect(bx, by + 2, 4, bh - 4);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(displayStr, bx + 14, by + bh * 0.5 + 0.5);
    }

    ctx.restore();
  }

  function drawActiveVignetteFocus(S) {
    const vig = App.activeVignette;
    if (!vig || vig.x < 0 || vig.y < 0) return;
    const pulse = 0.55 + Math.sin((App.frameCounter || 0) * 0.16) * 0.35;
    const tx = (vig.x + 0.5) * S;
    const ty = (vig.y + 0.5) * S;
    const ringCol = (vig.category === 'murder' || vig.category === 'execution' || vig.category === 'tribunal' || vig.category === 'exile_alert')
      ? '#ef4444'
      : '#fbbf24';
    ctx.save();
    if (vig.originX >= 0 && vig.originY >= 0 && (vig.originX !== vig.x || vig.originY !== vig.y)) {
      ctx.strokeStyle = ringCol;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo((vig.originX + 0.5) * S, (vig.originY + 0.5) * S);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(tx, ty, S * (0.72 + pulse * 0.32), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function draw(dt) {
    const frameDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : (App.frameDt > 0 ? Math.min(0.05, App.frameDt) : (1 / 60));
    const S = cfg.TILE_SIZE;
    const T = cfg.TILES;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Pre-pass: smooth pawn interpolation & detect occupied indoor rooms for night doorway light spill
    _occupiedRooms.fill(0);
    const lerpSpeed = App.simSpeed === 0 ? 0.25 : Math.min(0.45, 0.14 * Math.max(0.6, App.simSpeed));
    for (let i = 0; i < App.npcs.length; i++) {
      const npc = App.npcs[i];
      if (!npc.alive || npc.isOffMap || npc.inLodging) continue;
      npc.rx += (npc.x - npc.rx) * lerpSpeed;
      npc.ry += (npc.y - npc.ry) * lerpSpeed;
      if (App.simSpeed > 0 && npc.convoFrames > 0) {
        npc.convoFrames--;
        if (npc.convoFrames <= 0) npc.convoPartnerId = 0;
      }
      const nt = App.world.grid[npc.y] && App.world.grid[npc.y][npc.x];
      if (nt && nt.isIndoors && nt.roomId > 0 && nt.roomId < 512) {
        _occupiedRooms[nt.roomId] = 1;
      }
    }
    if (App.world && App.world.wildlife) {
      const wList = App.world.wildlife;
      for (let wi = 0; wi < wList.length; wi++) {
        const an = wList[wi];
        if (!an || !an.active) continue;
        if (Math.abs(an.x - an.rx) + Math.abs(an.y - an.ry) > 4) {
          an.rx = an.x;
          an.ry = an.y;
          ctx.stroke();
        } else {
          const wLerp = an.fleeTicks > 0 ? Math.min(0.55, lerpSpeed * 1.45) : lerpSpeed;
          an.rx += (an.x - an.rx) * wLerp;
          an.ry += (an.y - an.ry) * wLerp;
        }
      }
    }

    // v1.2.3: Legacy 'crime' view upgraded into Predictive 'danger' forecast overlay (normal | danger | turf).
    if (App.viewMode === 'crime') {
      App.viewMode = 'danger';
    } else if (App.viewMode !== 'normal' && App.viewMode !== 'danger' && App.viewMode !== 'turf') {
      App.viewMode = 'normal';
    }

    ensureSeasonalAtlas(App.world);

    _lightCount = 0;
    const wx = Math.cos(App.world.windAngle);
    const wy = Math.sin(App.world.windAngle);
    const nightWave = Math.max(0, -Math.sin(((App.world.hour - 6) / 24) * Math.PI * 2));
    const isLampNight = App.world.isExteriorLampHours
      ? App.world.isExteriorLampHours()
      : (App.world.hour >= 18.0 || App.world.hour < 6.0);
    const isDarkOrStorm = nightWave > 0.08 || App.world.weather === 'Rain' || App.world.weather === 'Snow';
    const season = App.world.season || 'Spring';
    const snowCover = App.world.snowCover || 0;
    const isWinter = season === 'Winter';
    const showShoreIce = App.world.ambientTemp < -4;

    // Re-bake static terrain & 16-step snowpack cache with wall-clock throttling so wildfires & ash regrowth never thrash every rAF!
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const elapsedBakeMs = nowMs - (App.lastTerrainBakeMs || 0);
    const forceTerrainBake = App.lastTerrainBakeTick < 0 ||
      season !== App.lastTerrainSeason ||
      showShoreIce !== App.lastTerrainShoreIce;
    const urgentBakeMs = App.simSpeed >= 10 ? 200 : (App.simSpeed >= 3 ? 110 : 65);
    const urgentTerrainBake = App.world.terrainDirty && elapsedBakeMs >= urgentBakeMs;
    const periodicTerrainBake = (
      App.world.terrainDirtySoft ||
      (App.world.tickCount !== App.lastTerrainBakeTick && (App.world.tickCount - App.lastTerrainBakeTick) >= 20)
    ) && elapsedBakeMs >= 220;

    if (forceTerrainBake || urgentTerrainBake || periodicTerrainBake) {
      try {
        bakeTerrainCache();
        _lastTerrainBakeErrSig = '';
      } catch (bakeErr) {
        // Defer dirty flags so draw() falls back to last valid cached terrain instead of black-screening at 144 FPS
        App.world.terrainDirty = false;
        App.world.terrainDirtySoft = false;
        App.lastTerrainBakeTick = App.world.tickCount;
        App.lastTerrainBakeMs = nowMs;
        App.lastTerrainSeason = season;
        App.lastTerrainShoreIce = showShoreIce;
        const errMsg = (bakeErr && bakeErr.message) ? bakeErr.message : String(bakeErr);
        const errStack = (bakeErr && bakeErr.stack) ? bakeErr.stack : null;
        if (errMsg !== _lastTerrainBakeErrSig) {
          _lastTerrainBakeErrSig = errMsg;
          console.error('Terrain bake error:', bakeErr);
          if (Sim.Logger) {
            Sim.Logger.record('ENGINE_ERR', `bakeTerrainCache: ${errMsg}`, { stack: errStack }, App.world);
          }
        }
      }
    }

    // --- PASS 1A: SINGLE GPU BLIT OF PRE-BAKED TERRAIN + 16-STEP SNOWPACK + WALLS ---
    const cam = App.camera;
    const isZoomed = Boolean(cam && cam.zoom > 1.0001);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (isZoomed) {
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x * S, -cam.y * S);
    }
    ctx.drawImage(terrainCacheCanvas, 0, 0);

    // --- PASS 1B: LIVE PER-FRAME ANIMATED OVERLAYS (Flames, Lights, Storage/Berry Pips, Ripples, Crime Scenes) ---
    const W = App.world.w;
    const H = App.world.h;
    const visMinY = isZoomed ? Math.max(0, Math.floor(cam.y) - 1) : 0;
    const visMaxY = isZoomed ? Math.min(H - 1, Math.ceil(cam.y + cam.h) + 1) : H - 1;
    const visMinX = isZoomed ? Math.max(0, Math.floor(cam.x) - 1) : 0;
    const visMaxX = isZoomed ? Math.min(W - 1, Math.ceil(cam.x + cam.w) + 1) : W - 1;
    const activeBurning = App.world._activeBurningCount || 0;
    const fireParticleScale = activeBurning > 40 ? (40 / activeBurning) : 1.0;
    let frameFireParticles = 0;
    let villageBannerColor = '#d97706';
    const vClans = App.world.clans;
    if (vClans && vClans.length > 0) {
      let bestCnt = -1;
      for (let ci = 0; ci < vClans.length; ci++) {
        const cl = vClans[ci];
        if (!cl || !cl.color || cl.dissolved) continue;
        const cnt = cl.memberIds ? cl.memberIds.length : (cl.members ? cl.members.length : (cl.size || 0));
        if (cnt > bestCnt) { bestCnt = cnt; villageBannerColor = cl.color; }
      }
    }
    for (let y = visMinY; y <= visMaxY; y++) {
      const row = App.world.grid[y];
      for (let x = visMinX; x <= visMaxX; x++) {
        const tile = row[x];
        const tp = tile.type;
        const hasFire = tile.onFire;
        const cellIdx = y * W + x;
        const porchState = App.world.porchLanternGrid ? App.world.porchLanternGrid[cellIdx] : 0;
        const isNightCairn = tp === T.MEMORIAL && isLampNight && tile.burialKind !== 'pariah';

        if (!hasFire && !tile.isIndoors && porchState === 0 && !tp.isLamp && !tp.isAnimatedDecor && !isNightCairn &&
            tp !== T.WATER && !tp.isDoor && tp !== T.IRON_BAR_WALL && tp !== T.HEARTH && tp !== T.CAMPFIRE &&
            tp !== T.WOOD_CRATE && tp !== T.DRYING_RACK && tp !== T.STONE_GRANARY &&
            !(tp === T.BERRY_BUSH && tile.berries > 0)) {
          continue;
        }

        const px = x * S;
        const py = y * S;
        const h = tileHash(x, y);

        if (tp === T.WATER) {
          if (((h >>> 3) & 3) === 0) {
            const streakX = (App.frameCounter * 0.32 + (h % 16)) % (S - 5);
            ctx.fillStyle = 'rgba(148, 197, 235, 0.11)';
            ctx.fillRect(px + streakX, py + 5 + ((h >>> 8) % 6), 5, 1);
          }
          if (App.simSpeed > 0 && App.world.weather === 'Rain' && Math.random() < 0.004) {
            spawnParticle(3, px + 3 + Math.random() * 10, py + 3 + Math.random() * 10, 0, 0, 22, 1.2);
          }
        } else if (tile.isIndoors && !tp.isDoor && tp !== T.HEARTH) {
          if (isDarkOrStorm && tile.roomId > 0 && tile.roomId < 512 &&
              (_occupiedRooms[tile.roomId] || App.world._litRoomHearth[tile.roomId]) && ((x + y) & 1) === 0) {
            pushLight(px + S * 0.5, py + S * 0.5, S * 1.85, 3);
          }
        }

        if (tp.isDoor || tp === T.IRON_BAR_WALL) {
          const dRm = tile.doorRoomId || tile.roomId || (App.world.wallBordersIndoorRoom ? App.world.wallBordersIndoorRoom(x, y) : 0);
          const dRmB = tile.doorRoomIdB || 0;
          if (isDarkOrStorm && (
              (dRm > 0 && dRm < 512 && (_occupiedRooms[dRm] || App.world._litRoomHearth[dRm])) ||
              (dRmB > 0 && dRmB < 512 && (_occupiedRooms[dRmB] || App.world._litRoomHearth[dRmB])))) {
            pushLight(px + S * 0.5, py + S * 0.5, S * 2.25, 3);
          }
        } else if (tp === T.HEARTH && tile.fuel > 0) {
          const hFlick = Math.sin(App.frameCounter * 0.14 + x * 2 + y);
          if (tile.isIndoors && warmGlowSprite) {
            ctx.save();
            ctx.globalAlpha = 0.26;
            const gRad = S * 1.6;
            ctx.drawImage(warmGlowSprite, px + (S >> 1) - gRad, py + (S >> 1) - gRad, gRad * 2, gRad * 2);
            ctx.restore();
          }
          ctx.fillStyle = '#ea580c';
          ctx.beginPath();
          ctx.arc(px + S * 0.5, py + S * 0.52, S * 0.21 + hFlick * 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(px + 6, py + 7, 4, 3);
          pushLight(px + S * 0.5, py + S * 0.5, S * (4.0 + hFlick * 0.12), 1);

          if (App.simSpeed > 0 && Math.random() < 0.09) {
            const smokeY = tile.isIndoors ? py - 4 : py + 3;
            spawnParticle(1, px + S * 0.5 + (Math.random() - 0.5) * 3, smokeY, wx * App.world.windSpeed * 0.38, wy * App.world.windSpeed * 0.25 - 0.34, 46, 2.2);
            const hEst = (tile.roomId > 0 && App.world.getEstateByRoomId) ? App.world.getEstateByRoomId(tile.roomId) : null;
            if (hEst && (hEst.tier || 1) >= 2 && Math.random() < 0.45) {
              spawnParticle(1, px + S * 0.5 + (Math.random() - 0.5) * 2, py - 7, wx * App.world.windSpeed * 0.45, wy * App.world.windSpeed * 0.3 - 0.42, 54, 2.8);
            }
          }
        } else if (tp === T.WOOD_CRATE && tile.storage) {
          if (tile.storage.berries > 0) {
            ctx.fillStyle = '#e11d48';
            ctx.fillRect(px + 4, py + 4, 3, 2);
          }
          if (tile.storage.rations > 0) {
            ctx.fillStyle = '#d97706';
            ctx.fillRect(px + 9, py + 4, 3, 2);
          }
          if (tile.storage.wood + tile.storage.stone > 0) {
            ctx.fillStyle = '#94a3b8';
            ctx.fillRect(px + 6, py + 8, 4, 2);
          }
        } else if (tp === T.DRYING_RACK && tile.storage) {
          if (tile.storage.berries > 0) {
            ctx.fillStyle = '#be123c';
            ctx.fillRect(px + 5, py + 6, 2, 3);
            if (tile.storage.berries > 2) ctx.fillRect(px + 9, py + 6, 2, 3);
            if (App.simSpeed > 0 && tile.temp >= 21 && App.world.weather !== 'Rain' && Math.random() < 0.05) {
              spawnParticle(1, px + S * 0.5, py + 3, wx * App.world.windSpeed * 0.3, -0.25, 34, 1.6);
            }
          }
          if (tile.storage.rations > 0) {
            ctx.fillStyle = '#d97706';
            ctx.fillRect(px + 5, py + 11, 2, 2);
            if (tile.storage.rations > 2) ctx.fillRect(px + 9, py + 11, 2, 2);
          }
        } else if (tp === T.STONE_GRANARY && tile.storage) {
          const used = App.world.getStorageUsed ? App.world.getStorageUsed(tile.storage) : (tile.storage.berries + tile.storage.rations + tile.storage.wood + tile.storage.stone);
          if (used > 0) {
            const fillW = Math.max(2, Math.min(S - 4, Math.round((used / T.STONE_GRANARY.cap) * (S - 4))));
            ctx.fillStyle = (tile.storage.smokedMeat || 0) > 0 ? '#f87171' : ((tile.storage.grain || 0) > 0 ? '#facc15' : (tile.storage.rations > 0 ? '#d97706' : '#16a34a'));
            ctx.fillRect(px + 2, py + S - 3, fillW, 1.5);
          }
        } else if (tp === T.BERRY_BUSH && tile.berries > 0) {
          ctx.fillStyle = '#e11d48';
          ctx.fillRect(px + 4, py + 5, 2, 2);
          if (tile.berries > 1) ctx.fillRect(px + 9, py + 6, 2, 2);
          if (tile.berries > 2) ctx.fillRect(px + 6, py + 9, 2, 2);
        } else if (tp === T.CAMPFIRE) {
          ctx.fillStyle = '#18181b';
          ctx.beginPath();
          ctx.arc(px + S * 0.5, py + S * 0.55, S * 0.36, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#451a03';
          ctx.fillRect(px + 4, py + 9, 8, 2);
          const flick = Math.sin(App.frameCounter * 0.22 + x * 3 + y * 1.7);
          ctx.fillStyle = '#ea580c';
          ctx.beginPath();
          ctx.arc(px + S * 0.5, py + S * 0.5, S * 0.28 + flick * 0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(px + S * 0.5, py + S * 0.52, S * 0.14 + flick * 0.25, 0, Math.PI * 2);
          ctx.fill();

          pushLight(px + S * 0.5, py + S * 0.5, S * (4.55 + flick * 0.24), 0);
          if (App.simSpeed > 0 && Math.random() < 0.13) {
            spawnParticle(1, px + S * 0.5 + (Math.random() - 0.5) * 3, py + 3, wx * App.world.windSpeed * 0.45, wy * App.world.windSpeed * 0.3 - 0.36, 44, 2.3);
          }
        } else if (tp === T.TORCH_POST || tp === T.STONE_BRAZIER || tp === T.CARVED_LANTERN) {
          const isBrazier = tp === T.STONE_BRAZIER;
          const isCarved = tp === T.CARVED_LANTERN;
          const indoorCivicBrazier = isBrazier && tile.isIndoors && tile.isCivicLamp && !tile.onFire && tile.lampOutReason !== 'snuffed';
          const postLit = indoorCivicBrazier || (isCarved && isLampNight && !tile.onFire) || (isLampNight && !tile.onFire &&
                          (App.world.isLampPostActive ? App.world.isLampPostActive(x, y, cellIdx) : tile.lampLit));
          if (postLit) {
            const tFlick = Math.sin(App.frameCounter * 0.22 + x * 3.3 + y * 2.1);
            const fy = isBrazier ? py + 4.5 : (isCarved ? py + 3.2 : py + 2.8);
            ctx.fillStyle = isCarved ? '#fbbf24' : '#ea580c';
            ctx.beginPath();
            ctx.arc(px + S * 0.5, fy, (isBrazier ? 2.8 : (isCarved ? 2.6 : 2.1)) + tFlick * 0.32, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(px + (isBrazier ? 6.5 : 7.2), fy - 1.2, isBrazier ? 3 : 2, 2.2);

            pushLight(px + S * 0.5, fy + 1, S * ((indoorCivicBrazier ? 4.55 : ((isBrazier || isCarved) ? 4.25 : 3.40)) + tFlick * 0.15), isCarved ? 4 : 5);
            if (App.simSpeed > 0 && Math.random() < (isBrazier ? 0.045 : 0.03)) {
              spawnParticle(1, px + S * 0.5, fy - 1, wx * App.world.windSpeed * 0.28, -0.26, 28, 1.4);
            }
          } else if (!tile.onFire) {
            // Unlit cold timber torch tip or cold stone bowl (06:00-18:00 daytime, abandoned estate, snuffed, or rain-doused)
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(px + (isBrazier ? 5 : 6), py + (isBrazier ? 4 : 3), isBrazier ? 6 : 4, 2);
            if (isLampNight && App.simSpeed > 0 && tile.lampSnuffedTick > 0 && (App.world.tickCount - tile.lampSnuffedTick) < 30 && Math.random() < 0.08) {
              spawnParticle(1, px + S * 0.5, py + 3, wx * 0.15, -0.22, 24, 1.3);
            }
          }
        } else if (tp === T.COUNCIL_DAIS) {
          const dFlick = Math.sin(App.frameCounter * 0.14 + x * 2.1 + y * 1.7);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(px + 11.8, py + 2.2, 1.8, 1.8);
          pushLight(px + S * 0.5, py + S * 0.45, S * (4.5 + dFlick * 0.14), 5);
        } else if (tp === T.BALLOT_URN) {
          const voteLive = Boolean(App.world.activeVoteSession && !App.world.activeVoteSession.tallied && App.world.activeVoteSession.doorsOpen !== false);
          const uFlick = Math.sin(App.frameCounter * 0.20 + x * 3.1 + y * 2.3);
          if (voteLive) {
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
            ctx.lineWidth = 1;
            ctx.strokeRect(px + 2.5, py + 2.5, S - 5, S - 5);
          }
          pushLight(px + S * 0.5, py + S * 0.5, S * ((voteLive ? 3.8 : 2.8) + uFlick * 0.16), 5);
        } else if (isNightCairn) {
          // Soft 2-tile solemn candle flicker nestled at Memorial Cairn base strictly at night (18:00-06:00)!
          const cFlick = Math.sin(App.frameCounter * 0.12 + x * 4.1 + y * 2.7);
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(px + 9, py + 10, 2, 2.2);
          ctx.fillStyle = '#fef9c3';
          ctx.fillRect(px + 9.4, py + 9.3 + cFlick * 0.2, 1.3, 1.4);
          pushLight(px + 10, py + 10, S * (2.05 + cFlick * 0.08), 6);
        } else if (tp === T.DECOR_LANTERN) {
          if (isLampNight && !tile.onFire) {
            const lFlick = Math.sin(App.frameCounter * 0.20 + x * 3.1 + y * 2.3);
            ctx.fillStyle = '#fbbf24';
            ctx.fillRect(px + 6, py + 2, 4, 3);
            ctx.fillStyle = '#fffbeb';
            ctx.fillRect(px + 7, py + 2.5, 2, 2);
            pushLight(px + S * 0.5, py + 4.5, S * (3.5 + lFlick * 0.16), 4);
          }
        } else if (tp === T.DECOR_BRAZIER) {
          const bFlick = Math.sin(App.frameCounter * 0.24 + x * 2.7 + y * 3.5);
          ctx.fillStyle = '#ea580c';
          ctx.fillRect(px + 5, py + 3.5 - bFlick * 0.35, 6, 3);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(px + 6, py + 3 - bFlick * 0.5, 4, 2.6);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(px + 7, py + 3.6 - bFlick * 0.3, 2, 1.8);
          if (isLampNight && !tile.onFire) {
            pushLight(px + S * 0.5, py + 5, S * (3.9 + bFlick * 0.22), 5);
          }
          if (App.simSpeed > 0 && Math.random() < 0.025) {
            spawnParticle(1, px + S * 0.5, py + 2.5, wx * App.world.windSpeed * 0.25, -0.24, 24, 1.2);
          }
        } else if (tp === T.DECOR_BANNER_POST) {
          const sway = Math.sin(App.frameCounter * 0.08 + x * 1.9 + y * 1.3);
          const ox = sway > 0.35 ? 1 : (sway < -0.35 ? -0.5 : 0);
          ctx.fillStyle = villageBannerColor;
          ctx.fillRect(px + 6, py + 3, 5, 6);
          ctx.fillRect(px + 6 + ox, py + 9, 2, 1.5);
          ctx.fillRect(px + 9 + ox, py + 9, 2, 1.5);
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(px + 8, py + 4, 1, 4);
        } else if (tp === T.DECOR_FOUNTAIN) {
          const shim = Math.sin(App.frameCounter * 0.14 + x * 2.3 + y * 1.9);
          ctx.fillStyle = '#bae6fd';
          ctx.fillRect(px + 4 + (shim > 0 ? 1 : 0), py + 8.6, 2.2, 1);
          ctx.fillRect(px + 9.5 + (shim < 0 ? 0.5 : 0), py + 9.4, 2.0, 1);
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(px + 7, py + 1.5 + (shim > 0.2 ? 0 : 0.6), 2, 1.8);
          ctx.fillRect(px + 5.8, py + 3.2, 1, 1.2);
          ctx.fillRect(px + 9.2, py + 3.2, 1, 1.2);
        }

        // Wall-Mounted Exterior Porch Lantern (strictly OFF 06:00-18:00 & auto-darkened on snuffed or abandoned/ruined estates!)
        if (porchState > 0 && Sim.isWallTile(tp)) {
          const pOff = getPorchLanternOffset(App.world, x, y, S);
          const lx = px + pOff.ox;
          const ly = py + pOff.oy;
          if (isLampNight && App.world.isPorchLanternActive && App.world.isPorchLanternActive(x, y, cellIdx)) {
            const pFlick = Math.sin(App.frameCounter * 0.14 + x * 2.9 + y * 1.7);
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(lx - 1.3, ly - 1.8, 3.2, 3.6);
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(lx - 0.6, ly - 1.1, 1.8, 2.2);
            pushLight(lx + 0.3, ly, S * (3.18 + pFlick * 0.10), 4);
          } else if (isLampNight) {
            ctx.fillStyle = '#090d16';
            ctx.fillRect(lx - 1, ly - 1.5, 2.5, 3);
            if (porchState === 2 && App.simSpeed > 0 && tile.lampSnuffedTick > 0 && (App.world.tickCount - tile.lampSnuffedTick) < 30 && Math.random() < 0.08) {
              spawnParticle(1, lx, ly - 2, wx * 0.15, -0.20, 22, 1.2);
            }
          }
        }

        if (hasFire) {
          const wFlick = Math.sin(App.frameCounter * 0.34 + x * 5 + y * 2.3);
          if (activeBurning > 28) {
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(px + 2, py + 2, S - 4, S - 4);
            ctx.fillStyle = '#f97316';
            ctx.fillRect(px + 4, py + 3, S - 8, S - 7);
          } else {
            ctx.fillStyle = '#dc2626';
            ctx.beginPath();
            ctx.arc(px + S * 0.5, py + S * 0.5, S * 0.42 + wFlick * 0.7, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#f97316';
            ctx.beginPath();
            ctx.arc(px + S * 0.5, py + S * 0.46, S * 0.28 + wFlick * 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(px + 6, py + 6, 4, 4);

          if (activeBurning <= 16 ||
              (activeBurning <= 80 ? (((x + y) & 1) === 0) : (((x & 3) === 0) && ((y & 3) === 0)))) {
            pushLight(px + S * 0.5, py + S * 0.5, S * (5.55 + wFlick * 0.42), 2);
          }
          if (App.simSpeed > 0 && frameFireParticles < 6) {
            if (Math.random() < 0.28 * fireParticleScale) {
              const spd = 0.75 + App.world.windSpeed * 1.35 + Math.random() * 0.4;
              spawnParticle(
                2,
                px + S * 0.5 + (Math.random() - 0.5) * 6,
                py + S * 0.5 + (Math.random() - 0.5) * 6,
                wx * spd + (Math.random() - 0.5) * 0.25,
                wy * spd - 0.22 + (Math.random() - 0.5) * 0.25,
                26 + Math.floor(Math.random() * 16),
                1.7
              );
              frameFireParticles++;
            }
            if (frameFireParticles < 6 && Math.random() < 0.14 * fireParticleScale) {
              spawnParticle(1, px + S * 0.5, py + 2, wx * App.world.windSpeed * 0.6, wy * App.world.windSpeed * 0.4 - 0.45, 42, 3.0);
              frameFireParticles++;
            }
          }
        }
      }
    }

    // v2.4.0c: Tier 3+ warm lit window panes + doorway lantern glow & Tier 4 clan/estate pennant (integer-pixel, zero-GC)
    if (App.world.estates && App.world.estates.length > 0) {
      for (let ei = 0; ei < App.world.estates.length; ei++) {
        const est = App.world.estates[ei];
        if (!est || est.exitDoorX < 0 || est.exitDoorY < 0 || est.isGaol || est.isBoardingHall) continue;
        const eTier = est.tier || 1;
        const estHeated = App.world.estateHasActiveHeat
          ? App.world.estateHasActiveHeat(est.id)
          : Boolean(App.world._litEstateHearth && App.world._litEstateHearth[est.id]);
        if (eTier >= 3 && isDarkOrStorm && (estHeated || _occupiedRooms[est.hearthRoomId])) {
          const wy = est.exitDoorY;
          for (let off = -2; off <= 2; off += 4) {
            const wxT = est.exitDoorX + off;
            if (wxT < visMinX || wxT > visMaxX || wy < visMinY || wy > visMaxY) continue;
            const wt = App.world.grid[wy][wxT];
            if (wt && wt.type && wt.type.isWall) {
              const wpx = wxT * S;
              const wpy = wy * S;
              ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
              ctx.fillRect(wpx + 5, wpy + 5, 6, 6);
              ctx.fillStyle = '#fbbf24';
              ctx.fillRect(wpx + 6, wpy + 6, 4, 4);
              ctx.fillStyle = '#78350f';
              ctx.fillRect(wpx + 7, wpy + 6, 1, 4);
              ctx.fillRect(wpx + 6, wpy + 7, 4, 1);
            }
          }
          // Subtle warm doorway lantern glow
          pushLight(est.exitDoorX * S + (S >> 1), est.exitDoorY * S + (S >> 1), S * 2.0, 3);
        }
        if (eTier >= 4 && !est.isMootHall && !est.isTavern) {
          let bxT = est.exitDoorX + 1;
          if (bxT >= W) bxT = est.exitDoorX - 1;
          const byT = est.exitDoorY;
          if (bxT >= visMinX && bxT <= visMaxX && byT >= visMinY && byT <= visMaxY) {
            let bannerColor = '#eab308';
            if (est.owners && est.owners.length > 0 && App.npcs) {
              const leadNpc = App.npcs[est.owners[0] - 1];
              if (leadNpc && leadNpc.clanId > 0 && App.world.getClanById) {
                const clanObj = App.world.getClanById(leadNpc.clanId);
                if (clanObj && clanObj.color) bannerColor = clanObj.color;
              }
            }
            const bpx = bxT * S + 11;
            const bpy = byT * S + 2;
            // Pole & crossbar
            ctx.fillStyle = '#334155';
            ctx.fillRect(bpx - 1, bpy - 1, 1, 7);
            ctx.fillRect(bpx - 1, bpy - 1, 5, 1);
            // 3x5px colored Clan/Estate pennant with notched tail & highlight
            ctx.fillStyle = bannerColor;
            ctx.fillRect(bpx, bpy, 3, 4);
            ctx.fillRect(bpx, bpy + 4, 1, 1);
            ctx.fillRect(bpx + 2, bpy + 4, 1, 1);
            ctx.fillStyle = '#fef3c7';
            ctx.fillRect(bpx + 1, bpy + 1, 1, 2);
          }
        }
      }
    }

    // Hanging Mead Mug Signboard above Civic Mead Hall entrance
    if (App.world.tavern && App.world.tavern.doorX >= 0) {
      const tv = App.world.tavern;
      const sx = tv.doorX * S + S * 0.5;
      const sy = tv.doorY * S - 3;
      const duskGlow = App.world.hour >= 17.0 || App.world.hour < 6.0;
      // Wrought-iron bracket
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx - 0.8, sy - 6.5, 1.6, 3.0);
      if (duskGlow) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
        ctx.fillRect(sx - 8, sy - 6, 16, 11);
      }
      // Dark timber signboard
      ctx.fillStyle = '#3b1d0a';
      ctx.fillRect(sx - 6, sy - 4.5, 12, 7.5);
      ctx.strokeStyle = duskGlow ? '#fbbf24' : '#b45309';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(sx - 6, sy - 4.5, 12, 7.5);
      // Golden Mead Mug + handle + creamy foam head
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(sx - 2.5, sy - 1.5, 4.2, 3.4);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(sx - 2.8, sy - 2.9, 4.8, 1.6);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(sx + 1.7, sy - 0.8, 1.3, 2.0);
    }

    // v2.1.3 Breeze-swaying seasonal ornaments (day & night) + night light halos & core twinkle
    if (App.world.seasonalDecor && App.world.seasonalDecor.length > 0) {
      const sdMap = Sim.CONFIG && Sim.CONFIG.SEASONAL_DECOR;
      const swayClock = App.world.tickCount || App.frameCounter || 0;
      ensurePropSprites(S);
      for (let di = 0; di < App.world.seasonalDecor.length; di++) {
        const dec = App.world.seasonalDecor[di];
        if (!dec) continue;
        const k = dec.kind;
        const px = dec.x * S;
        const py = dec.y * S;
        if (k === 'spring_bunting_post' || k === 'summer_fair_pennant') {
          const swayIdx = Math.max(0, Math.min(2, Math.round(Math.sin(swayClock * 0.08 + dec.x * 1.7 + dec.y)) + 1));
          blitPropSprite(ctx, `${k}_${swayIdx}`, px, py, S);
          continue;
        }
        if (!isLampNight || !dec.lit) continue;
        const def = sdMap ? sdMap[k] : null;
        if (!def) continue;
        const dFlick = Math.sin(App.frameCounter * 0.16 + dec.x * 2.3 + dec.y * 1.9);
        const lKind = def.lightTone === 'orange' ? 0 : 4;
        pushLight(px + S * 0.5, py + S * 0.45, S * ((def.lightRadius || 3) + 0.4 + dFlick * 0.10), lKind);
        if (dFlick > 0.15) {
          ctx.fillStyle = k === 'autumn_skull_lantern' ? '#bef264' : '#fffbeb';
          if (k === 'winter_yule_tree') ctx.fillRect(px + 7, py + 1, 2, 1);
          else if (k === 'summer_paper_lantern') ctx.fillRect(px + 10, py + 7, 1, 2);
          else if (k === 'autumn_jackolantern') ctx.fillRect(px + 7, py + 10, 2, 1);
          else if (k === 'autumn_skull_lantern') ctx.fillRect(px + 9, py + 7, 1, 1);
          else if (k === 'winter_garland_post') ctx.fillRect(px + 6, py + 4, 1, 1);
        }
      }
    }

    // Grazing Sheep & Goats inside Cultivator Livestock Paddocks
    if (App.world.paddocks && App.world.paddocks.length > 0) {
      for (let pi = 0; pi < App.world.paddocks.length; pi++) {
        const p = App.world.paddocks[pi];
        if (!p || !p.animals) continue;
        for (let ai = 0; ai < p.animals.length; ai++) {
          const an = p.animals[ai];
          const ax = an.x * S;
          const ay = an.y * S;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          ctx.beginPath();
          ctx.ellipse(ax, ay + 2.4, 3.3, 1.3, 0, 0, Math.PI * 2);
          ctx.fill();
          if (an.kind === 'sheep') {
            ctx.fillStyle = '#f1f5f9';
            ctx.beginPath();
            ctx.ellipse(ax, ay, 3.1, 2.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(ax + 1.8, ay - 1.5, 2.0, 2.0);
            ctx.fillRect(ax - 2.0, ay + 1.5, 1.0, 1.6);
            ctx.fillRect(ax + 0.8, ay + 1.5, 1.0, 1.6);
          ctx.stroke();
        } else {
            ctx.fillStyle = '#92400e';
            ctx.beginPath();
            ctx.ellipse(ax, ay, 3.0, 2.0, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#78350f';
            ctx.fillRect(ax - 3.4, ay - 1.8, 2.0, 2.0);
            ctx.fillStyle = '#fde68a';
            ctx.fillRect(ax - 3.2, ay - 3.1, 1.0, 1.4);
            ctx.fillRect(ax - 2.0, ay - 3.1, 1.0, 1.4);
          }
        }
      }
    }

    // --- PASS 2: MIXED BOREAL PINES (40%) & STAGGERED DECIDUOUS HARDWOODS (60%), WILD GAME, LINKS & PAWNS ---
    drawForestTrees(S, wx, wy);
    drawFishShoals(S);
    drawWildlife(S);
    drawCrimeScenesAndCorpses(S);
    drawConversationLinks(S);
    drawVillagerPawns(S);
    drawMarketDay(S, frameDt);
    drawIndustrialWorkshops(S);
    drawScorchMarks(S);
    drawDroppedCoins(S);
    drawPatrolSurgeOverlay(S);
    drawTomatoThrows(S, frameDt);
    drawAnvilDrops(S, frameDt);
    drawSmiteStrikes(S, frameDt);
    drawActivePlaceableAnims(S);

    // --- PASS 3: SMOKE, TUMBLING LEAVES, SNOWFLAKES, RAIN RIPPLES & WEATHER ATMOSPHERE ---
    stepAndDrawParticles(false, frameDt);

    if (App.world.weather === 'Rain') {
      ctx.strokeStyle = 'rgba(148, 197, 235, 0.24)';
      ctx.lineWidth = 1;
      const slantX = wx * (3 + App.world.windSpeed * 6.5);
      const slantY = 11 + App.world.windSpeed * 3;
      ctx.beginPath();
      for (let i = 0; i < 88; i++) {
        const rx = ((i * 103 + App.frameCounter * (4 + slantX * 0.8)) % canvas.width + canvas.width) % canvas.width;
        const ry = ((i * 61 + App.frameCounter * 13) % canvas.height);
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + slantX, ry + slantY);
      }
      ctx.stroke();
    } else if (App.world.weather === 'Snow' || ((isWinter || snowCover > 0.35) && App.world.ambientTemp < 1)) {
      const isHeavySnow = App.world.weather === 'Snow';
      const spawnRate = isHeavySnow ? 0.62 : (0.12 + App.world.windSpeed * 0.16);
      if (App.simSpeed > 0 && Math.random() < spawnRate) {
        spawnParticle(
          4,
          Math.random() * canvas.width,
          -4,
          wx * ((isHeavySnow ? 0.40 : 0.22) + App.world.windSpeed * 0.72),
          (isHeavySnow ? 0.70 : 0.45) + Math.random() * 0.50,
          140,
          (isHeavySnow ? 1.6 : 1.3) + Math.random() * 1.1
        );
      }
      if (isHeavySnow) {
        ctx.fillStyle = 'rgba(218, 230, 242, 0.52)';
        for (let i = 0; i < 64; i++) {
          const drift = Math.sin(App.frameCounter * 0.03 + i) * 8;
          const sx = ((i * 109 + App.frameCounter * (wx * (1.2 + App.world.windSpeed * 1.6)) + drift) % canvas.width + canvas.width) % canvas.width;
          const sy = ((i * 67 + App.frameCounter * (1.5 + (i % 3) * 0.45)) % canvas.height);
          const sz = (i & 1) ? 2 : 1.5;
          ctx.fillRect(sx, sy, sz, sz);
        }
      }
    } else if (App.world.weather === 'Drought') {
      ctx.fillStyle = 'rgba(124, 68, 20, 0.08)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // --- PASS 4: DYNAMIC NIGHT & STORM LIGHTING LAYER ---
    drawDynamicLighting(nightWave);

    // --- PASS 5: GLOWING WILDFIRE EMBERS, STORY OVERLAYS, SELECTION HIGHLIGHTS & BUBBLES ---
    stepAndDrawParticles(true, frameDt);
    if (App.viewMode === 'danger' || App.viewMode === 'crime') {
      drawDangerForecastView(S);
    } else if (App.viewMode === 'turf') {
      drawTurfStoryView(S);
    }
    drawDistrictZonesOverlay(S);
    drawZoneFlashes(S);
    drawSelectionBoxes(S);
    drawActiveVignetteFocus(S);
    drawPlacementGhost(S);
    drawFloatingLabels(S);
    if (App.showBubbles) {
      drawBubbles(S);
    }
    ctx.restore();

    if (App.viewMode === 'danger' || App.viewMode === 'crime') {
      drawStoryLegend(S, 'FORECAST: Conflict & Danger', DANGER_LEGEND_LABELS.length, DANGER_LEGEND_LABELS, DANGER_LEGEND_COLORS);
    } else if (App.viewMode === 'turf') {
      drawStoryLegend(S, 'TURF: Estates, Feuds & Civic Zones', TURF_LEGEND_LABELS.length, TURF_LEGEND_LABELS, TURF_LEGEND_COLORS);
    } else {
      App.legendHitBox = null;
    }
  }

  // Static 3-tone palettes for Deciduous Hardwoods (shadow, mid-canopy, upper crown) — zero per-frame allocations!
  const HARDWOOD_AUTUMN = [
    ['#664514', '#9a6b24', '#b07d2e'], // Muted Ochre Gold
    ['#5c2911', '#8c421e', '#a35129'], // Burnt Sienna
    ['#4f1b0a', '#7c2d12', '#943819'], // Deep Rust-Orange
    ['#3b1111', '#5c1d1d', '#732626']  // Dark Oxblood Crimson
  ];

  function drawForestTrees(S, wx, wy) {
    const T = cfg.TILES;
    const windMag = App.world.windSpeed;
    const season = App.world.season || 'Spring';
    const seasonProg = App.world.seasonProgress || 0;
    const snowCover = App.world.snowCover || 0;
    const sg = App.world.snowGrid;
    const W = App.world.w;
    const H = App.world.h;
    const camZ = App.camera;
    const isZoomed = Boolean(camZ && camZ.zoom > 1.0001);
    const visMinY = isZoomed ? Math.max(0, Math.floor(camZ.y) - 1) : 0;
    const visMaxY = isZoomed ? Math.min(H - 1, Math.ceil(camZ.y + camZ.h) + 1) : H - 1;
    const visMinX = isZoomed ? Math.max(0, Math.floor(camZ.x) - 1) : 0;
    const visMaxX = isZoomed ? Math.min(W - 1, Math.ceil(camZ.x + camZ.w) + 1) : W - 1;
    const isSpring = season === 'Spring';
    const isAutumn = season === 'Autumn';
    const isWinter = season === 'Winter';

    for (let y = visMinY; y <= visMaxY; y++) {
      const row = App.world.grid[y];
      const rowOffset = y * W;
      for (let x = visMinX; x <= visMaxX; x++) {
        const tile = row[x];
        if (tile.type !== T.TREE) continue;
        const px = x * S;
        const py = y * S;
        const cx = px + S * 0.5;
        const baseY = py + S - 2;
        const h = tileHash(x, y);

        const phase = App.frameCounter * (0.045 + windMag * 0.025) + x * 0.75 + y * 0.55;
        const sway = Math.sin(phase) * (0.35 + windMag * 0.85);
        const pushX = wx * windMag * 2.1 + sway;
        const pushY = wy * windMag * 0.9 + sway * 0.35;
        const localSnow = sg ? sg[rowOffset + x] : snowCover;
        const treeSnow = (!tile.onFire && tile.temp <= 15) ? localSnow : 0;

        // 40% Evergreen Boreal Pines (h % 10 < 4)
        if ((h % 10) < 4) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          ctx.beginPath();
          ctx.ellipse(cx + 1.5 + pushX * 0.35, baseY - 0.5, S * 0.36, S * 0.17, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#291a10';
          ctx.fillRect(cx - 1.5, baseY - 4, 3, 4);

          // Lower boughs
          ctx.fillStyle = tile.onFire ? '#7c2d12' : '#101f15';
          ctx.beginPath();
          ctx.moveTo(cx + pushX * 0.35, py + 3 + pushY * 0.25);
          ctx.lineTo(cx - 6.8 + pushX * 0.15, baseY - 2);
          ctx.lineTo(cx + 6.8 + pushX * 0.15, baseY - 2);
          ctx.closePath();
          ctx.fill();

          // Mid conifer tier
          ctx.fillStyle = tile.onFire ? '#9a3412' : '#172d1f';
          ctx.beginPath();
          ctx.moveTo(cx + pushX * 0.7, py + 0.5 + pushY * 0.6);
          ctx.lineTo(cx - 5.4 + pushX * 0.4, baseY - 5);
          ctx.lineTo(cx + 5.4 + pushX * 0.4, baseY - 5);
          ctx.closePath();
          ctx.fill();

          // Crown conifer tip
          ctx.fillStyle = tile.onFire ? '#c2410c' : '#213e2b';
          ctx.beginPath();
          ctx.moveTo(cx + pushX, py - 2.2 + pushY);
          ctx.lineTo(cx - 3.6 + pushX * 0.65, baseY - 8.5);
          ctx.lineTo(cx + 3.6 + pushX * 0.65, baseY - 8.5);
          ctx.closePath();
          ctx.fill();

          // Thick crisp white snow pillows on pine boughs proportional to local snowGrid!
          if (treeSnow > 0.12) {
            const boughH = treeSnow > 0.68 ? 2.6 : 1.7;
            ctx.globalAlpha = Math.min(0.96, 0.30 + treeSnow * 0.68);
            ctx.fillStyle = '#eef4f8';
            ctx.beginPath();
            ctx.moveTo(cx + pushX, py - 2.3 + pushY);
            ctx.lineTo(cx - 3.0 + pushX * 0.70, baseY - 9.2);
            ctx.lineTo(cx + 3.0 + pushX * 0.70, baseY - 9.2);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#d8e3ec';
            ctx.fillRect(cx - 4.8 + pushX * 0.4, baseY - 6.3, 4.0, boughH);
            ctx.fillRect(cx + 0.8 + pushX * 0.4, baseY - 6.3, 3.8, boughH);
            if (treeSnow > 0.40) {
              ctx.fillStyle = '#cbd9e6';
              ctx.fillRect(cx - 5.8 + pushX * 0.18, baseY - 3.3, 4.3, boughH);
              ctx.fillRect(cx + 1.5 + pushX * 0.18, baseY - 3.3, 4.3, boughH);
            }
            ctx.globalAlpha = 1.0;
          }
          continue;
        }

        // 60% Deciduous Hardwoods (h % 10 >= 4): Staggered seasonal foliage & stark winter branches!
        const stagger = (h % 100) / 100;
        const isBare = !tile.onFire && (
          (isWinter && (localSnow > 0.28 || seasonProg > 0.16 + stagger * 0.24)) ||
          (isAutumn && seasonProg > 0.86 + stagger * 0.18) ||
          (isSpring && localSnow > 0.32 && seasonProg < 0.20 + stagger * 0.15)
        );

        // Ground shadow (slimmer under bare winter limbs, fuller under summer/autumn canopy)
        ctx.fillStyle = isBare ? 'rgba(0, 0, 0, 0.24)' : 'rgba(0, 0, 0, 0.38)';
        ctx.beginPath();
        ctx.ellipse(cx + 1.4 + pushX * 0.3, baseY - 0.5, isBare ? S * 0.24 : S * 0.38, S * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();

        // Hardwood trunk
        ctx.fillStyle = '#2a1d15';
        ctx.fillRect(cx - 1.5, baseY - 6, 3, 6);
        ctx.fillStyle = '#3b291e';
        ctx.fillRect(cx - 1.5, baseY - 6, 1.1, 5);

        if (isBare) {
          // Blit pre-baked bare winter hardwood limbs swaying subtly in winter gusts (zero per-frame ctx.stroke()!)
          const bxOff = pushX * 0.42;
          const byOff = pushY * 0.25;
          const bVariant = (h >>> 2) & 3;
          const sTier = treeSnow <= 0.14 ? 0 : (treeSnow < 0.42 ? 1 : (treeSnow < 0.72 ? 2 : 3));
          ctx.drawImage(
            winterTreeCanvas,
            bVariant * W_TREE_CELL,
            sTier * W_TREE_CELL,
            W_TREE_CELL,
            W_TREE_CELL,
            px - 4 + bxOff,
            py - 4 + byOff,
            W_TREE_CELL,
            W_TREE_CELL
          );
          continue;
        }

        // Leafed Deciduous Hardwood Canopy (Spring / Summer / Staggered Autumn)
        let cDark = '#17291a';
        let cMid = '#213824';
        let cLight = '#2a452c';
        let autumnIdx = (h >>> 4) & 3;
        let isTurnedAutumn = false;

        if (tile.onFire) {
          cDark = '#7c2d12';
          cMid = '#c2410c';
          cLight = '#ea580c';
        } else if (isSpring) {
          cDark = '#1f361e';
          cMid = '#2d4a2b';
          cLight = '#3b5e34';
        } else if (isAutumn || isWinter) {
          const turnStart = stagger * 0.58;
          if (isWinter || seasonProg >= turnStart + 0.12) {
            const pal = HARDWOOD_AUTUMN[autumnIdx];
            cDark = pal[0];
            cMid = pal[1];
            cLight = pal[2];
            isTurnedAutumn = true;
          } else if (seasonProg >= turnStart) {
            // Early olive-bronze transition phase before full autumn blaze
            cDark = '#383819';
            cMid = '#57501f';
            cLight = '#706326';
            isTurnedAutumn = true;
          }
        }

        // Lower shadow foliage clusters (left & right boughs)
        ctx.fillStyle = cDark;
        ctx.beginPath();
        ctx.arc(cx - 3.3 + pushX * 0.45, py + 6.4 + pushY * 0.35, 3.9, 0, Math.PI * 2);
        ctx.arc(cx + 3.4 + pushX * 0.45, py + 6.5 + pushY * 0.35, 3.8, 0, Math.PI * 2);
        ctx.fill();

        // Main rounded organic mid-canopy
        ctx.fillStyle = cMid;
        ctx.beginPath();
        ctx.arc(cx + pushX * 0.72, py + 4.2 + pushY * 0.60, 5.1, 0, Math.PI * 2);
        ctx.arc(cx - 2.3 + pushX * 0.65, py + 4.9 + pushY * 0.55, 3.7, 0, Math.PI * 2);
        ctx.arc(cx + 2.4 + pushX * 0.65, py + 4.8 + pushY * 0.55, 3.6, 0, Math.PI * 2);
        ctx.fill();

        // Sunlit upper crown lobe
        ctx.fillStyle = cLight;
        ctx.beginPath();
        ctx.arc(cx - 0.6 + pushX * 0.95, py + 2.3 + pushY * 0.85, 3.3, 0, Math.PI * 2);
        ctx.arc(cx + 1.8 + pushX * 0.90, py + 3.1 + pushY * 0.80, 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Tiny pale Spring blossoms on budding hardwoods
        if (isSpring && !tile.onFire && treeSnow < 0.22 && (h % 3) === 0) {
          ctx.fillStyle = (h & 1) ? '#fbcfe8' : '#e2e8f0';
          ctx.fillRect(cx - 2.6 + pushX * 0.7, py + 2.8 + pushY * 0.6, 1.5, 1.5);
          ctx.fillRect(cx + 2.0 + pushX * 0.8, py + 4.2 + pushY * 0.6, 1.4, 1.4);
        }

        // Early winter / late spring frost dusting on lingering leaves
        if (treeSnow > 0.10) {
          ctx.globalAlpha = Math.min(0.75, treeSnow * 0.85);
          ctx.fillStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.arc(cx - 0.4 + pushX * 0.9, py + 1.8 + pushY * 0.8, 2.7, Math.PI * 1.05, Math.PI * 1.95);
          ctx.fill();
          ctx.globalAlpha = 1.0;
        }

        // Tumbling Autumn Leaves drifting downwind from turning hardwoods!
        if (isAutumn && isTurnedAutumn && App.simSpeed > 0 && Math.random() < (0.0012 + windMag * 0.0014)) {
          spawnParticle(
            5,
            cx + (Math.random() - 0.5) * 7,
            py + 3 + Math.random() * 5,
            wx * (0.35 + windMag * 0.68) + (Math.random() - 0.5) * 0.18,
            Math.max(0.18, wy * windMag * 0.32 + 0.34 + Math.random() * 0.22),
            95 + Math.floor(Math.random() * 45),
            2.2,
            autumnIdx
          );
        }
      }
    }
  }

  function drawCrimeScenesAndCorpses(S) {
    const scenes = App.world && App.world.crimeScenes;
    if (!scenes || scenes.length === 0) return;
    const camZ = App.camera;
    const isZoomed = Boolean(camZ && camZ.zoom > 1.0001);
    const vMinX = isZoomed ? camZ.x * S - S : -S;
    const vMaxX = isZoomed ? (camZ.x + camZ.w) * S + S : canvas.width + S;
    const vMinY = isZoomed ? camZ.y * S - S : -S;
    const vMaxY = isZoomed ? (camZ.y + camZ.h) * S + S : canvas.height + S;

    for (let i = 0; i < scenes.length; i++) {
      const cs = scenes[i];
      if (!cs) continue;
      const inCustody = cs.custodyStage === 'in_transit' || cs.custodyStage === 'autopsying' || cs.custodyStage === 'released_for_burial';
      const isBuried = Boolean(cs.bodyRemoved || cs.custodyStage === 'buried' || (!inCustody && App.world.honoredNames && App.world.honoredNames[cs.victimName]));
      const bLvl = cs.bloodLevel || 0;
      if (isBuried && bLvl <= 0.02) continue;

      const px = cs.x * S;
      const py = cs.y * S;
      if (px < vMinX || px > vMaxX || py < vMinY || py > vMaxY) continue;

      // Blood splatter layer (fades naturally as rain/fire erodes bloodLevel)
      if (!cs.isNaturalCorpse && bLvl > 0.02) {
        const bAlpha = Math.min(0.92, 0.22 + bLvl * 0.72);
        ctx.globalAlpha = bAlpha;
        ctx.fillStyle = '#88131c';
        ctx.beginPath();
        ctx.ellipse(px + S * 0.52, py + S * 0.58, 4.4 * bLvl + 1.5, 2.8 * bLvl + 1.0, 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = bAlpha * 0.9;
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(px + 3, py + 10, 2, 2);
        ctx.fillRect(px + 11, py + 6, 2, 1.5);
        ctx.fillRect(px + 5, py + 5, 1.5, 1.5);
        ctx.globalAlpha = 1.0;
      }

      // Physical corpse / skeletal remains (persists above ground props & trees until buried!)
      if (!isBuried) {
        const drawBones = Boolean(cs.isSkeletal || (!cs.isNaturalCorpse && bLvl <= 0.04));
        if (drawBones) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.beginPath();
          ctx.ellipse(px + S * 0.50, py + S * 0.62, 5.2, 2.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(px + 4, py + 11);
          ctx.lineTo(px + 11, py + 6);
          ctx.moveTo(px + 5, py + 7);
          ctx.lineTo(px + 10, py + 12);
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(px + S * 0.68, py + S * 0.40, 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 0.7;
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(px + S * 0.64, py + S * 0.38, 1.0, 1.0);
          ctx.fillRect(px + S * 0.71, py + S * 0.38, 1.0, 1.0);
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
          ctx.beginPath();
          ctx.ellipse(px + S * 0.48, py + S * 0.62, 5.1, 2.6, -0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.ellipse(px + S * 0.46, py + S * 0.54, 4.6, 2.3, -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#d6b097';
          ctx.beginPath();
          ctx.arc(px + S * 0.72, py + S * 0.45, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (cs.discovered) {
        ctx.globalAlpha = 0.45 + Math.sin(App.frameCounter * 0.12) * 0.25;
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(px + 1, py + 1, S - 2, S - 2);
        ctx.globalAlpha = 1.0;
      } else if (!isBuried) {
        ctx.globalAlpha = 0.50;
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(px + 1, py + 4); ctx.lineTo(px + 1, py + 1); ctx.lineTo(px + 4, py + 1);
        ctx.moveTo(px + S - 4, py + 1); ctx.lineTo(px + S - 1, py + 1); ctx.lineTo(px + S - 1, py + 4);
        ctx.moveTo(px + 1, py + S - 4); ctx.lineTo(px + 1, py + S - 1); ctx.lineTo(px + 4, py + S - 1);
        ctx.moveTo(px + S - 4, py + S - 1); ctx.lineTo(px + S - 1, py + S - 1); ctx.lineTo(px + S - 1, py + S - 4);
        ctx.stroke();
        ctx.globalAlpha = 1.0;
      }
    }

    // Draped corpses on occupied Autopsy Morgue Slabs
    const slabs = App.world && App.world._morgueSlabs;
    if (slabs && slabs.length > 0) {
      for (let si = 0; si < slabs.length; si++) {
        const sl = slabs[si];
        if (!App.world.inBounds(sl.x, sl.y)) continue;
        const st = App.world.grid[sl.y][sl.x];
        if (!st || !st.morgueBody) continue;
        const mb = st.morgueBody;
        const sx = sl.x * S;
        const sy = sl.y * S;
        if (sx < vMinX || sx > vMaxX || sy < vMinY || sy > vMaxY) continue;
        // Drop shadow under shrouded remains
        ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.fillRect(sx + 2, sy + 6, 12, 4.5);
        // Shrouded head & pale linen body sheet resting visibly on the stone slab
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(sx + 4.1, sy + 6.9, 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(sx + 5.2, sy + 5.0, 8.2, 4.2);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 0.75;
        ctx.strokeRect(sx + 5.2, sy + 5.0, 8.2, 4.2);
        // Subtle shroud fold lines
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(sx + 7.6, sy + 5.4, 0.8, 3.4);
        ctx.fillRect(sx + 10.6, sy + 5.4, 0.8, 3.4);
        if (!mb.isNaturalCorpse) {
          ctx.fillStyle = mb.woundType === 'poison' ? 'rgba(45, 212, 191, 0.85)' : 'rgba(185, 28, 28, 0.82)';
          ctx.fillRect(sx + 6.2, sy + 5.8, 3.0, 2.2);
        }
        if (mb.stage === 'autopsying') {
          const req = mb.isNaturalCorpse ? 52 : 100;
          const pct = Math.max(0, Math.min(1, (mb.progress || 0) / req));
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(sx + 2, sy + 1.6, 12, 2.2);
          ctx.fillStyle = mb.woundType === 'poison' ? '#2dd4bf' : '#fbbf24';
          ctx.fillRect(sx + 2, sy + 1.6, Math.round(12 * pct), 2.2);
        } else if (mb.stage === 'released_for_burial') {
          ctx.fillStyle = '#34d399';
          ctx.fillRect(sx + 5, sy + 1.6, 6, 2.2);
        }
      }
    }
  }

  function drawFishShoals(S) {
    const w = App.world;
    if (!w) return;
    const cam = App.camera;
    const vMinX = (cam && cam.zoom > 1.0001) ? (cam.x - 2) * S : -S;
    const vMaxX = (cam && cam.zoom > 1.0001) ? (cam.x + cam.w + 2) * S : canvas.width + S;
    const vMinY = (cam && cam.zoom > 1.0001) ? (cam.y - 2) * S : -S;
    const vMaxY = (cam && cam.zoom > 1.0001) ? (cam.y + cam.h + 2) * S : canvas.height + S;
    const fc = App.frameCounter || 0;

    const shoals = w.fishShoals;
    if (shoals) {
      for (let i = 0; i < shoals.length; i++) {
        const sh = shoals[i];
        if (!sh || !sh.active || sh.stock < 1) continue;
        const cx = (sh.x + 0.5) * S;
        const cy = (sh.y + 0.5) * S;
        if (cx < vMinX || cx > vMaxX || cy < vMinY || cy > vMaxY) continue;
        const ph = (fc * 0.045 + i * 1.7) % 1.0;
        const rad = 2.5 + ph * 5.2;
        ctx.strokeStyle = `rgba(186, 230, 253, ${(1 - ph) * 0.48})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        // Occasional silver fish glint darting beneath the ripple
        const glint = Math.sin(fc * 0.14 + i * 2.9);
        if (glint > 0.45) {
          const fx = cx + Math.cos(fc * 0.06 + i * 3.1) * 3.4;
          const fy = cy + Math.sin(fc * 0.08 + i * 1.4) * 2.4;
          ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
          ctx.fillRect(fx - 1.2, fy - 0.6, 2.4, 1.1);
        }
      }
    }

    const traps = w._fishTraps;
    if (traps) {
      for (let i = 0; i < traps.length; i++) {
        const tp = traps[i];
        if (!tp || !w.inBounds(tp.x, tp.y)) continue;
        const tr = w.grid[tp.y][tp.x];
        if (!tr || !tr.fishTrap || (tr.fishTrap.rawFish || 0) <= 0) continue;
        const cx = (tp.x + 0.5) * S;
        const cy = (tp.y + 0.5) * S;
        if (cx < vMinX || cx > vMaxX || cy < vMinY || cy > vMaxY) continue;
        const pulse = 0.55 + Math.sin(fc * 0.16 + i) * 0.3;
        ctx.fillStyle = `rgba(125, 211, 252, ${pulse})`;
        ctx.beginPath();
        ctx.arc(cx + 3.2, cy - 3.2, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawWildlife(S) {
    const w = App.world;
    if (!w || !w.wildlife) return;
    const cam = App.camera;
    const vMinX = (cam && cam.zoom > 1.0001) ? (cam.x - 2) * S : -S;
    const vMaxX = (cam && cam.zoom > 1.0001) ? (cam.x + cam.w + 2) * S : canvas.width + S;
    const vMinY = (cam && cam.zoom > 1.0001) ? (cam.y - 2) * S : -S;
    const vMaxY = (cam && cam.zoom > 1.0001) ? (cam.y + cam.h + 2) * S : canvas.height + S;

    const list = w.wildlife;
    for (let i = 0; i < list.length; i++) {
      const an = list[i];
      if (!an || !an.active) continue;
      const cx = (an.rx + 0.5) * S;
      const cy = (an.ry + 0.5) * S;
      if (cx < vMinX || cx > vMaxX || cy < vMinY || cy > vMaxY) continue;

      const dir = an.facing < 0 ? -1 : 1;
      const moveAmt = Math.abs(an.x - an.rx) + Math.abs(an.y - an.ry);
      const isMoving = moveAmt > 0.04 || an.fleeTicks > 0;
      const phase = App.frameCounter * (an.fleeTicks > 0 ? 0.52 : 0.24) + an.id * 1.9;
      const hop = isMoving ? Math.abs(Math.sin(phase)) * (an.fleeTicks > 0 ? 2.4 : 1.1) : 0;
      const stride = isMoving ? Math.sin(phase) * 1.2 : 0;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 3.6, an.kind === 'boar' ? 4.5 : 4.2, 1.7, 0, 0, Math.PI * 2);
      ctx.fill();

      if (an.kind === 'boar') {
        // Wild Forest Boar: stocky dark umber-slate body, bristled spine, low snout & curved ivory tusks
        const by = cy + 0.4 - hop * 0.65;
        ctx.fillStyle = '#1f1916';
        ctx.fillRect(cx - 2.9 + stride * 0.4, cy + 2.0, 1.3, 2.0);
        ctx.fillRect(cx + 1.5 - stride * 0.4, cy + 2.0, 1.3, 2.0);

        // Stocky body + bristled dorsal ridge
        ctx.fillStyle = '#4a372c';
        ctx.beginPath();
        ctx.ellipse(cx - dir * 0.4, by, 4.4, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1c130e';
        ctx.lineWidth = 0.8;
        ctx.stroke();

        ctx.fillStyle = '#291d17';
        ctx.fillRect(cx - 2.6, by - 3.1, 5.2, 1.2);

        // Head / snout + gleaming white tusk
        const hx = cx + dir * 3.8;
        ctx.fillStyle = '#3b2b22';
        ctx.fillRect(hx - 1.5, by - 1.3, 3.0, 2.4);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(hx + dir * 1.2, by + 0.1, 1.3, 1.1);
      } else {
        // Wild Forest Deer: chestnut-tan coat, slender dark legs, white tail fleck, graceful neck & stag antlers
        const by = cy - 0.2 - hop;
        const grazeDip = (!isMoving && ((App.frameCounter + an.id * 23) % 180) < 65) ? 1.8 : 0;

        // Slender legs
        ctx.fillStyle = '#3f2719';
        ctx.fillRect(cx - 2.7 + stride * 0.6, by + 1.6, 1.1, 3.0);
        ctx.fillRect(cx - 1.2 - stride * 0.4, by + 1.6, 1.0, 2.8);
        ctx.fillRect(cx + 1.4 - stride * 0.6, by + 1.6, 1.1, 3.0);

        // Chestnut body + pale belly/tail highlight
        ctx.fillStyle = '#b46934';
        ctx.beginPath();
        ctx.ellipse(cx - dir * 0.4, by + 0.4, 4.1, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#432310';
        ctx.lineWidth = 0.7;
        ctx.stroke();

        // White tail & chest fleck
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(cx - dir * 4.6, by - 0.8, 1.4, 1.6);

        // Slender neck & head
        const nx = cx + dir * 2.8;
        const hy = by - 2.8 + grazeDip;
        ctx.fillStyle = '#a15c2b';
        ctx.fillRect(nx - 0.9, by - 2.0 + grazeDip * 0.5, 1.8, 2.6);
        ctx.fillStyle = '#c27843';
        ctx.fillRect(nx + (dir > 0 ? -0.6 : -1.9), hy, 2.5, 1.9);

        // Pale ivory antlers on stags
        if ((an.id & 1) === 1) {
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(nx + dir * 0.3, hy);
          ctx.lineTo(nx - dir * 0.9, hy - 2.5);
          ctx.moveTo(nx + dir * 0.7, hy);
          ctx.lineTo(nx + dir * 1.4, hy - 2.3);
          ctx.stroke();
        }
      }

      // Subtle alert fleck when darting away or wounded HP bar during an active hunt
      if (an.hp < an.maxHp) {
        const pct = Math.max(0, Math.min(1, an.hp / Math.max(1, an.maxHp)));
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(cx - 5, cy - 7.5, 10, 1.8);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(cx - 5, cy - 7.5, Math.round(10 * pct), 1.8);
      } else if (an.fleeTicks > 8) {
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(cx - 0.6, cy - 8.0 - hop, 1.3, 2.4);
      }
    }
  }

  function drawConversationLinks(S) {
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.5;
    for (let i = 0; i < App.npcs.length; i++) {
      const npc = App.npcs[i];
      if (!npc.alive || npc.isOffMap || npc.convoFrames <= 0 || npc.convoPartnerId <= 0) continue;
      const partner = App.npcs[npc.convoPartnerId - 1];
      if (!partner || !partner.alive || partner.isOffMap) continue;
      if (partner.convoFrames > 0 && partner.convoPartnerId === npc.id && npc.id > partner.id) continue;

      const x1 = npc.rx * S + S * 0.5;
      const y1 = npc.ry * S + S * 0.5;
      const x2 = partner.rx * S + S * 0.5;
      const y2 = partner.ry * S + S * 0.5;
      const fade = Math.min(1, npc.convoFrames / 18);
      ctx.globalAlpha = 0.75 * fade;
      ctx.strokeStyle = npc.convoTone === 'danger' ? '#f87171' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawVillagerPawns(S) {
    for (let i = 0; i < App.npcs.length; i++) {
      const npc = App.npcs[i];
      if (!npc.alive || npc.isOffMap || npc.inLodging) continue;

      const cx = npc.rx * S + S * 0.5;
      const cy = npc.ry * S + S * 0.5;
      const stage = npc.getStage();
      const isChild = stage === 'Child';
      const isElder = stage === 'Elder';
      const faction = npc.getFactionInfo(App.world);
      // v2.2.0a: Zero-allocation lookBits unpacking for overworld crowd variety
      const appLib = Sim.Appearances;
      const lBits = (npc.lookBits >>> 0) || 0;
      const skinTone = (appLib && appLib.SKIN_BASE) ? appLib.SKIN_BASE[(lBits & 0x7) % 6] : '#d4b098';
      const hairCIdx = (lBits >>> 3) & 0x7;
      const hairStyle = ((lBits >>> 6) & 0xF) % 12;
      const facialHair = ((lBits >>> 10) & 0x7) % 6;
      const isFemale = ((lBits >>> 21) & 0x1) === 1;
      const pawnHairCol = appLib
        ? (isElder ? appLib.HAIR_ELDER[hairCIdx] : appLib.HAIR_BASE[hairCIdx])
        : (isElder ? '#d8e0ea' : '#29201b');
      const roleKey = npc.geniusRole || npc.calling || 'Villager';
      const baseTunic = (appLib && appLib.CALLING_TUNIC && appLib.CALLING_TUNIC[roleKey])
        ? appLib.CALLING_TUNIC[roleKey]
        : npc.color;
      const tileHere = (App.world && App.world.inBounds && App.world.inBounds(npc.x, npc.y)) ? App.world.grid[npc.y][npc.x] : null;
      const isWeatherHood = Boolean(tileHere && !tileHere.isIndoors && (App.world.weather === 'Rain' || App.world.weather === 'Snow'));
      const isCultVigil = Boolean(npc.societyType === 'cult' && /vigil|shrine|ritual/i.test(npc.action || ''));
      const drawHood = Boolean(npc.isExiled || npc.calling === 'Gravetender' || isCultVigil || isWeatherHood);

      // Conversation aura
      if (npc.convoFrames > 0) {
        ctx.save();
        ctx.globalAlpha = 0.24 * Math.min(1, npc.convoFrames / 18);
        ctx.fillStyle = npc.convoTone === 'danger' ? '#ef4444' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Walk-bob animation when moving between tiles (compute before sleeping-pose gate!)
      const moveDist = Math.abs(npc.x - npc.rx) + Math.abs(npc.y - npc.ry);
      const isMoving = moveDist > 0.04;
      const inProneSleepAction = !npc.action || /^(Sleeping|Resting quietly|Catching morning sleep|Squatting)/i.test(npc.action);

      // Curled horizontal sleeping pose strictly during active stationary sleep/knockdown states
      if (npc.isSleeping && !isMoving && inProneSleepAction) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 2.5, 5.5, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Blanket / cloak body
        ctx.fillStyle = npc.color;
        ctx.beginPath();
        ctx.ellipse(cx - 0.8, cy + 1, isChild ? 3.6 : 4.8, isChild ? 2.2 : 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Resting head
        ctx.fillStyle = skinTone;
        ctx.beginPath();
        ctx.arc(cx + (isChild ? 2.6 : 3.6), cy + 0.4, isChild ? 1.8 : 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pawnHairCol;
        ctx.beginPath();
        ctx.arc(cx + (isChild ? 2.8 : 3.9), cy - 0.1, isChild ? 1.4 : 1.7, Math.PI * 0.8, Math.PI * 2.1);
        ctx.fill();
        continue;
      }

      // v2.5.1: Layered Oak Pillory yoke sprite (back posts -> hunched torso -> crossbar/yoke OVER neck & arms -> centered head & poking hands; skips held weapon/tool!)
      if (npc.inPillory) {
        const px0 = cx - 8;
        const py0 = cy - 8;
        // 1. Ground shadow & back A-frame oak posts
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 5.6, 6.2, 2.0, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1e120a';
        ctx.fillRect(px0 + 2, py0 + 3, 3, 11);
        ctx.fillRect(px0 + 11, py0 + 3, 3, 11);
        ctx.fillStyle = '#6b2f0e';
        ctx.fillRect(px0 + 3, py0 + 3, 1, 10);
        ctx.fillRect(px0 + 12, py0 + 3, 1, 10);

        // 2. Prisoner's hunched torso & shoulders behind the crossbar (no held weapon/tool)
        ctx.fillStyle = (npc.isCommonfolk && !npc.geniusRole && (!npc.calling || npc.calling === 'Villager'))
          ? npc.color
          : baseTunic;
        ctx.beginPath();
        ctx.moveTo(cx - 4.4, cy - 0.8);
        ctx.lineTo(cx + 4.4, cy - 0.8);
        ctx.lineTo(cx + 3.6, cy + 4.8);
        ctx.lineTo(cx - 3.6, cy + 4.8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0f141c';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        if (npc.bloodiedTimer > 0) {
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(cx - 1.2, cy + 1.4, 2.0, 1.8);
        }

        // 3. Heavy wooden crossbar / hinged oak yoke drawn OVER neck & arms
        ctx.fillStyle = '#1e120a';
        ctx.fillRect(px0 + 1, py0 + 4, 14, 6);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(px0 + 1, py0 + 4, 14, 2);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(px0 + 1, py0 + 4, 14, 1);
        ctx.fillStyle = '#451a03';
        ctx.fillRect(px0 + 1, py0 + 6, 14, 1); // horizontal split seam
        ctx.fillStyle = '#78350f';
        ctx.fillRect(px0 + 1, py0 + 7, 14, 2);
        // Iron hinges & latch
        ctx.fillStyle = '#475569';
        ctx.fillRect(px0 + 1, py0 + 5, 1, 3);
        ctx.fillRect(px0 + 14, py0 + 5, 1, 3);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(px0 + 14, py0 + 6, 1, 1);
        // Recessed dark neck & wrist cutouts
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px0 + 6, py0 + 5, 4, 3);
        ctx.fillRect(px0 + 7, py0 + 4, 2, 4);
        ctx.fillRect(px0 + 3, py0 + 5, 2, 2);
        ctx.fillRect(px0 + 11, py0 + 5, 2, 2);

        // 4. Prisoner's head centered in the neck cutout
        const pHeadR = isChild ? 2.0 : 2.45;
        const pHeadY = py0 + 5.6;
        ctx.fillStyle = skinTone;
        ctx.beginPath();
        ctx.arc(cx, pHeadY, pHeadR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 0.85;
        ctx.stroke();
        ctx.fillStyle = pawnHairCol;
        ctx.beginPath();
        ctx.arc(cx, pHeadY - 0.4, pHeadR * 0.96, Math.PI * 0.92, Math.PI * 2.08);
        ctx.fill();
        if (!isChild && !isFemale && facialHair >= 3) {
          ctx.fillRect(cx - 0.9, pHeadY + 1.05, 1.8, 1.0);
        }
        // Downcast eyes
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(cx - 1.1, pHeadY + 0.15, 0.85, 0.8);
        ctx.fillRect(cx + 0.3, pHeadY + 0.15, 0.85, 0.8);

        // 5. Two small hands poking through left and right wrist cutouts
        ctx.fillStyle = skinTone;
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(px0 + 4.0, py0 + 6.2, 1.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(px0 + 12.0, py0 + 6.2, 1.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        continue;
      }

      const walkPhase = App.frameCounter * 0.32 + npc.id * 1.7;
      const bob = isMoving ? Math.abs(Math.sin(walkPhase)) * 1.4 : 0;

      // Ground drop-shadow & subtle clan allegiance foot-ring
      ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4.4, isChild ? 3.4 : 4.8, isChild ? 1.7 : 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.globalAlpha = npc.isPresidingOnDais ? 0.92 : 0.68;
      ctx.strokeStyle = npc.isPresidingOnDais ? '#fbbf24' : faction.color;
      ctx.lineWidth = npc.isPresidingOnDais ? 1.5 : 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4.2, isChild ? 4.2 : 5.6, isChild ? 2.1 : 2.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Tiny dark boots (alternating stride when walking)
      const stride = isMoving ? Math.sin(walkPhase) * 1.2 : 0;
      ctx.fillStyle = '#1c1613';
      ctx.fillRect(cx - 2.6, cy + 2.8 - (stride > 0 ? 0.6 : 0), 1.8, 1.8);
      ctx.fillRect(cx + 0.8, cy + 2.8 - (stride < 0 ? 0.6 : 0), 1.8, 1.8);

      // Rugged tunic / cloak torso silhouette
      const torsoW = isChild ? 5.2 : (isElder ? 6.8 : 7.2);
      const torsoH = isChild ? 4.6 : (isElder ? 5.8 : 6.4);
      const torsoTop = cy - (isChild ? 1.2 : 2.4) - bob;
      const stoopX = isElder ? 0.7 : 0;

      ctx.fillStyle = (npc.isCommonfolk && !npc.geniusRole && (!npc.calling || npc.calling === 'Villager'))
        ? npc.color
        : baseTunic;
      ctx.beginPath();
      ctx.moveTo(cx - torsoW * 0.36 + stoopX * 0.4, torsoTop);
      ctx.lineTo(cx + torsoW * 0.36 + stoopX * 0.4, torsoTop);
      ctx.lineTo(cx + torsoW * 0.52, torsoTop + torsoH);
      ctx.lineTo(cx - torsoW * 0.52, torsoTop + torsoH);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f141c';
      ctx.lineWidth = 1.0;
      ctx.stroke();
      // Subtle clan shoulder trim pip
      if (npc.clanId > 0 && faction.color && faction.color !== '#64748b') {
        ctx.fillStyle = faction.color;
        ctx.fillRect(cx - torsoW * 0.34 + stoopX * 0.3, torsoTop + 0.4, 2.0, 1.5);
      }

      // Dark leather belt & subtle Calling Vocation Accents across adult/elder tunic
      if (!isChild) {
        ctx.fillStyle = 'rgba(15, 18, 24, 0.55)';
        ctx.fillRect(cx - torsoW * 0.42, torsoTop + torsoH * 0.58, torsoW * 0.84, 1.1);

        if (npc.carryingCorpse || npc.carryingCorpseId > 0) {
          const isNat = Boolean(npc.carryingCorpse && npc.carryingCorpse.isNaturalCorpse);
          const isPoisonCarry = Boolean(npc.carryingCorpse && npc.carryingCorpse.woundType === 'poison');
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(cx - 5.4, torsoTop + 0.7, 10.8, 3.8);
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 0.75;
          ctx.strokeRect(cx - 5.4, torsoTop + 0.7, 10.8, 3.8);
          ctx.fillStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.arc(cx - 4.3, torsoTop + 2.5, 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = isNat ? '#94a3b8' : (isPoisonCarry ? '#2dd4bf' : '#b91c1c');
          ctx.fillRect(cx - 1.0, torsoTop + 1.0, 1.6, 3.2);
          ctx.fillRect(cx + 2.2, torsoTop + 1.0, 1.1, 3.2);
        }

        const role = npc.calling;
        if (role === 'Hearth Priest') {
          // Crisp white priest collar + warm gold stole speck
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(cx - 1.8, torsoTop + 0.3, 3.6, 1.2);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(cx - 0.5, torsoTop + 1.5, 1.1, 2.2);
        } else if (role === 'Watchman') {
          // Steel-blue watchman shoulder badge
          ctx.fillStyle = '#93c5fd';
          ctx.fillRect(cx + 1.1, torsoTop + 0.7, 1.8, 1.6);
        } else if (role === 'Healer') {
          // Emerald healer cross / herb emblem
          ctx.fillStyle = '#34d399';
          ctx.fillRect(cx - 0.5, torsoTop + 1.1, 1.1, 2.5);
          ctx.fillRect(cx - 1.2, torsoTop + 1.8, 2.5, 1.1);
        } else if (role === 'Mason') {
          // Pale stone-dust mason apron band
          ctx.fillStyle = 'rgba(203, 213, 225, 0.75)';
          ctx.fillRect(cx - 1.8, torsoTop + torsoH * 0.62, 3.6, 2.0);
        } else if (role === 'Provisioner') {
          // Warm amber provisioner sash
          ctx.fillStyle = '#fdba74';
          ctx.fillRect(cx - 1.7, torsoTop + 1.2, 1.3, 2.3);
        } else if (role === 'Grove Tender') {
          // Fresh green forester leaf pin
          ctx.fillStyle = '#86efac';
          ctx.fillRect(cx + 0.9, torsoTop + 1.1, 1.5, 1.5);
        } else if (role === 'Hunter') {
          // Burnt-russet hunter baldric & pale arrow fletching fleck
          ctx.fillStyle = '#ea580c';
          ctx.fillRect(cx - 2.0, torsoTop + 0.7, 1.5, 3.8);
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(cx - 2.1, torsoTop + 0.2, 1.2, 1.1);
        } else if (role === 'Tavernkeep') {
          // Warm amber tavernkeep apron & tankard speck
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(cx - 1.9, torsoTop + torsoH * 0.45, 3.8, 2.5);
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(cx - 0.7, torsoTop + torsoH * 0.52, 1.4, 1.2);
        }

        if (npc.geniusRole === 'Cultivator') {
          // Bright emerald & gold Cultivator diagonal sash emblem
          ctx.fillStyle = '#10b981';
          ctx.fillRect(cx - 2.0, torsoTop + 0.8, 4.0, 1.3);
          ctx.fillStyle = '#fde68a';
          ctx.fillRect(cx - 0.6, torsoTop + 0.8, 1.2, 1.3);
        } else if (npc.geniusRole === 'Blacksmith') {
          // Heavy forged amber-iron Blacksmith apron & ember clasp
          ctx.fillStyle = '#451a03';
          ctx.fillRect(cx - 2.1, torsoTop + 1.0, 4.2, 4.2);
          ctx.fillStyle = '#f97316';
          ctx.fillRect(cx - 0.8, torsoTop + 1.4, 1.6, 1.6);
        }
        if (npc.armor === 'iron_mail') {
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(cx - torsoW * 0.48, torsoTop + 0.2, 1.9, 2.6);
          ctx.fillRect(cx + torsoW * 0.48 - 1.9, torsoTop + 0.2, 1.9, 2.6);
        } else if (npc.armor === 'leather_jerkin') {
          ctx.fillStyle = '#b45309';
          ctx.fillRect(cx - 2.2, torsoTop + 0.6, 4.4, 1.4);
        }

        if (npc.isImprisoned) {
          // Iron shackle cuff band across prisoner tunic
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(cx - 2.3, torsoTop + torsoH * 0.42, 4.6, 1.1);
        }
      }

      // Forensic Blood Evidence on a killer's tunic before it fades or gets washed in the river!
      if (npc.bloodiedTimer > 0) {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(cx - 1.6, torsoTop + 1.4, 2.2, 2.0);
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(cx + 0.4, torsoTop + 3.2, 1.6, 1.6);
      }

      // Distinct Head (explicit North back-of-head vs South front-gaze + presiding gold trim)
      const headR = isChild ? 2.1 : 2.55;
      const headX = cx + stoopX;
      const headY = torsoTop - headR * 0.68;
      const facingNorth = (npc.facingY || 0) < 0;
      const isPresiding = Boolean(npc.isPresidingOnDais);

      if (isPresiding && !isChild) {
        // Presiding Council gold collar/stole trim on upper torso facing South toward the assembly
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(cx - 2.3, torsoTop + 0.3, 4.6, 1.3);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(cx - 0.8, torsoTop + 1.5, 1.6, 2.3);
      }

      ctx.fillStyle = skinTone;
      ctx.beginPath();
      ctx.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      if (facingNorth) {
        // Seated / turned North facing away from camera toward the Council Dais
        ctx.fillStyle = drawHood ? (npc.calling === 'Gravetender' ? '#1e2028' : '#3f3f46') : pawnHairCol;
        ctx.beginPath();
        ctx.arc(headX, headY, headR - 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      } else if (drawHood) {
        // Pulled-up hood reserved for Outcasts, Gravetenders, Cult vigils, or heavy rain/snow
        ctx.fillStyle = npc.calling === 'Gravetender' ? '#1e2028' : (isCultVigil ? '#3b0764' : '#3f3f46');
        ctx.beginPath();
        ctx.arc(headX, headY - 0.2, headR + 0.55, Math.PI * 0.80, Math.PI * 2.20);
        ctx.fill();
      } else {
        // Distinct family hair color & silhouette (2-3px micro-variety)
        ctx.fillStyle = pawnHairCol;
        ctx.beginPath();
        ctx.arc(headX, headY - 0.45, headR * 0.98, Math.PI * 0.92, Math.PI * 2.08);
        ctx.fill();
        if (hairStyle === 5 || hairStyle === 9) {
          // Topknot / high braided bun pip
          ctx.fillRect(headX - 0.9, headY - headR - 0.8, 1.8, 1.3);
        } else if (hairStyle >= 6) {
          // Longer side-locks / waves framing face
          ctx.fillRect(headX - headR, headY - 0.2, 1.0, 2.4);
          ctx.fillRect(headX + headR - 1.0, headY - 0.2, 1.0, 2.4);
        }
        // Subtle 1-2px beard speck on bearded adult/elder males
        if (!isChild && !isFemale && facialHair >= 3) {
          ctx.fillRect(headX - 0.9, headY + 1.15, 1.8, 1.1);
        }
      }
      if (!facingNorth && ((npc.facingY || 0) > 0 || isPresiding)) {
        // Crisp southward gaze specks facing the assembled townsfolk
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(headX - 1.15, headY + 0.1, 0.9, 0.9);
        ctx.fillRect(headX + 0.30, headY + 0.1, 0.9, 0.9);
        if (isPresiding) {
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(headX - 1.4, headY - 1.7, 2.8, 0.9);
        }
      }

      // Carried Resource Speck on off-hand / shoulder when hauling
      const inv = npc.inventory;
      if (inv.wood > 0) {
        ctx.fillStyle = '#6e3f19';
        ctx.fillRect(cx - 5.4, torsoTop + 1.2, 3.6, 2.0);
        ctx.fillStyle = '#b07d4f';
        ctx.fillRect(cx - 5.4, torsoTop + 1.2, 1.0, 2.0);
      } else if (inv.stone > 0) {
        ctx.fillStyle = '#7c8794';
        ctx.fillRect(cx - 5.0, torsoTop + 1.4, 2.8, 2.4);
        ctx.strokeStyle = '#1f2937';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(cx - 5.0, torsoTop + 1.4, 2.8, 2.4);
      } else if (inv.rations > 0) {
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.arc(cx - 4.0, torsoTop + 2.6, 1.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (inv.berries > 0 && isMoving) {
        ctx.fillStyle = '#be123c';
        ctx.beginPath();
        ctx.arc(cx - 4.0, torsoTop + 2.6, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Equipped Weapon / Tool Silhouette (Wood Club vs Stone Axe)
      if (npc.tool && npc.tool !== 'none') {
        const handX = cx + torsoW * 0.48;
        const handY = torsoTop + 2.8;
        if (npc.tool === 'iron_blade') {
          // Gleaming steel sword blade + brass crossguard
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(handX - 0.4, handY + 1.2);
          ctx.lineTo(handX + 3.2, handY - 5.2);
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(handX - 1.2, handY - 0.1, 3.0, 1.2);
        } else if (npc.tool === 'iron_axe') {
          // Hardwood haft + gleaming steel iron axe head
          ctx.strokeStyle = '#5c3a1e';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(handX - 0.5, handY + 1.5);
          ctx.lineTo(handX + 2.8, handY - 4.4);
          ctx.stroke();
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(handX + 1.5, handY - 4.7);
          ctx.lineTo(handX + 5.0, handY - 3.0);
          ctx.lineTo(handX + 2.8, handY - 1.2);
          ctx.closePath();
          ctx.fill();
        } else if (npc.tool === 'stone_axe') {
          // Wooden haft + pale flint axe blade
          ctx.strokeStyle = '#784418';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(handX - 0.5, handY + 1.5);
          ctx.lineTo(handX + 2.6, handY - 4.2);
          ctx.stroke();

          ctx.fillStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.moveTo(handX + 1.5, handY - 4.4);
          ctx.lineTo(handX + 4.6, handY - 3.0);
          ctx.lineTo(handX + 2.8, handY - 1.4);
          ctx.closePath();
          ctx.fill();
        } else if (npc.tool === 'fishing_rod') {
          // Slender curved timber fishing pole
          ctx.strokeStyle = '#a16207';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(handX - 0.5, handY + 1.5);
          ctx.quadraticCurveTo(handX + 2.8, handY - 4.8, handX + 5.6, handY - 5.2);
          ctx.stroke();
        } else {
          // Heavy tapered wooden club
          ctx.strokeStyle = '#6e3b12';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(handX - 0.4, handY + 1.4);
          ctx.lineTo(handX + 2.6, handY - 3.6);
          ctx.stroke();
          ctx.fillStyle = '#4a2508';
          ctx.beginPath();
          ctx.arc(handX + 2.6, handY - 3.6, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (npc.entMode === 'archery') {
        const fc = App.frameCounter || 0;
        const beat = fc % 14;
        const pull = beat < 6 ? (beat * 0.28) : (beat < 9 ? 0.1 : 0);
        const bx = cx + 0.5;
        const by = torsoTop - 0.5;
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bx, by - 1.5, 4.2, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(bx - 3.8, by - 3.0);
        ctx.lineTo(bx, by - 2.0 + pull * 2.2);
        ctx.lineTo(bx + 3.8, by - 3.0);
        ctx.stroke();
      } else if (npc.entMode === 'dice') {
        const dBob = Math.sin((App.frameCounter || 0) * 0.26 + npc.id) * 1.1;
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(cx + 3.0, torsoTop + 1.0 + dBob, 1.8, 1.8);
      } else if (npc.entMode === 'bard') {
        const sway = Math.sin((App.frameCounter || 0) * 0.16 + npc.id) * 1.3;
        const lx = cx + 1.2 + sway * 0.4;
        const ly = torsoTop + 1.8;
        ctx.fillStyle = '#451a03';
        ctx.beginPath();
        ctx.ellipse(lx, ly, 2.8, 2.1, -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.ellipse(lx - 0.2, ly - 0.1, 2.1, 1.5, -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(lx + 1.5, ly - 0.8);
        ctx.lineTo(lx + 4.4, ly - 3.0);
        ctx.stroke();
        // Animated strumming hand
        const strum = Math.sin((App.frameCounter || 0) * 0.42 + npc.id) * 1.1;
        ctx.fillStyle = '#f1d0b5';
        ctx.fillRect(lx - 0.5, ly - 0.6 + strum, 1.4, 1.4);
      } else if (npc.entMode === 'bard_listen') {
        const lBob = Math.abs(Math.sin((App.frameCounter || 0) * 0.18 + npc.id)) * 1.2;
        ctx.fillStyle = 'rgba(253, 224, 71, 0.30)';
        ctx.fillRect(cx - 2.0, cy + 4.2 - lBob * 0.5, 4.0, 1.0);
      }
      if (npc._fishCastX >= 0 && npc._fishCastY >= 0 && npc.action && npc.action.indexOf('Angling') === 0) {
        const rodX = cx + torsoW * 0.48 + 4.8;
        const rodY = torsoTop - 2.0;
        const wxCast = (npc._fishCastX + 0.5) * S;
        const wyCast = (npc._fishCastY + 0.5) * S + Math.sin(App.frameCounter * 0.15 + npc.id) * 0.8;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(rodX, rodY);
        ctx.quadraticCurveTo((rodX + wxCast) * 0.5, Math.min(rodY, wyCast) + 3.5, wxCast, wyCast);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(wxCast - 1, wyCast - 1, 2, 1.2);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(wxCast - 1, wyCast + 0.2, 2, 1.0);
      }

      // Combat damage red hit-flash overlay & shock ring
      if (npc.hitFlash > 0) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.45)';
        ctx.beginPath();
        ctx.arc(cx, cy - bob, 6.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(cx, cy - bob, 7.6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // v1.3.0: Temporary bright emerald-green & white '!' Eureka breakthrough badge
      if (npc.eurekaBadgeTicks > 0 || (npc.eurekaBadgeUntilMs && npc.eurekaBadgeUntilMs > performance.now())) {
        const ey = headY - headR - 5.2;
        ctx.fillStyle = '#10b981';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(headX, ey, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(headX - 0.65, ey - 2.5, 1.3, 3.0);
        ctx.fillRect(headX - 0.65, ey + 1.1, 1.3, 1.2);
      }
    }
  }

  function stepAndDrawParticles(embersOnly, frameDt) {
    const stepMotion = App.simSpeed > 0 && !embersOnly;
    const dt60 = Math.min(2.5, Math.max(0.2, (frameDt || (1 / 60)) * 60));
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;

      if (stepMotion) {
        if (p.kind === 6) {
          p.life += dt60;
          if (p.life >= p.maxLife) {
            p.active = false;
            continue;
          }
          p.x += p.vx * dt60;
          p.y += p.vy * dt60;
          p.vy += 0.08 * dt60;
        } else if (p.kind !== 7) {
          p.life++;
          if (p.life >= p.maxLife) {
            p.active = false;
            continue;
          }
          p.x += p.vx;
          p.y += p.vy;
        }
      }

      if (embersOnly && p.kind === 7) {
        p.life += dt60;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt60;
        p.y += p.vy * dt60;
        p.vx *= 0.94;
        p.vy = p.vy * 0.94 + 0.025 * dt60;
      }

      if (embersOnly && p.kind !== 2 && p.kind !== 7) continue;
      if (!embersOnly && (p.kind === 2 || p.kind === 7)) continue;

      const t = p.life / p.maxLife;
      if (p.kind === 1) {
        // Chimney / Campfire / Hearth Smoke Wisp (zero per-frame rgba string alloc!)
        ctx.globalAlpha = (1 - t) * 0.34;
        ctx.fillStyle = '#88929e';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size + t * 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      } else if (p.kind === 2) {
        // Glowing Downwind Wildfire Ember
        ctx.globalAlpha = Math.min(1, (1 - t) * 1.3);
        ctx.fillStyle = t < 0.45 ? '#fef08a' : '#f97316';
        ctx.fillRect(p.x, p.y, p.size, p.size);
        ctx.globalAlpha = 1.0;
      } else if (p.kind === 3) {
        // River Rain Splash Ripple (zero per-frame rgba string alloc!)
        ctx.globalAlpha = (1 - t) * 0.38;
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size + t * 3.4, (p.size + t * 3.4) * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1.0;
      } else if (p.kind === 4) {
        // Drifting Winter Snowflake
        const alpha = Math.min(0.85, (1 - t) * 1.1);
        const swayX = Math.sin(p.life * 0.08 + i) * 0.35;
        if (stepMotion) p.x += swayX;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(p.x, p.y, p.size, p.size);
        ctx.globalAlpha = 1.0;
      } else if (p.kind === 5) {
        // Tumbling Downwind Autumn Leaf (ochre-gold, burnt-sienna, rust, oxblood)
        const alpha = Math.min(0.92, (1 - t) * 1.25);
        const flutter = Math.sin(p.life * 0.14 + i * 1.3);
        if (stepMotion) {
          p.x += flutter * 0.32;
          p.y += Math.cos(p.life * 0.11 + i) * 0.08;
        }
        ctx.globalAlpha = alpha;
        ctx.fillStyle = AUTUMN_LEAF_COLORS[p.colorIdx & 3];
        const wLeaf = flutter > 0 ? p.size + 0.6 : p.size * 0.75;
        ctx.fillRect(p.x, p.y, wLeaf, 1.5);
        ctx.globalAlpha = 1.0;
      } else if (p.kind === 6) {
        // Tomato splat pulp/juice droplet
        ctx.globalAlpha = Math.max(0, (1 - t) * 0.92);
        ctx.fillStyle = TOMATO_SPLAT_COLORS[p.colorIdx & 3];
        ctx.fillRect(p.x, p.y, p.size, p.size);
        ctx.globalAlpha = 1.0;
      } else if (p.kind === 7) {
        // Crisp 4-point golden sparkle burst (Civic Marks prop placement)
        const twinkle = 0.65 + 0.35 * Math.sin(p.life * 0.9 + i);
        const alpha = Math.max(0, (1 - t) * twinkle);
        const arm = Math.max(0.8, p.size * (1 - t * 0.45));
        const thick = Math.max(0.7, arm * 0.36);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = SPARKLE_COLORS[p.colorIdx & 3];
        ctx.fillRect(p.x - arm, p.y - thick * 0.5, arm * 2, thick);
        ctx.fillRect(p.x - thick * 0.5, p.y - arm, thick, arm * 2);
        ctx.globalAlpha = 1.0;
      }
    }
  }

  function drawDynamicLighting(nightWave) {
    const amberGlow = amberLanternGlowSprite || warmGlowSprite;
    const torchGlow = goldenTorchGlowSprite || warmGlowSprite;
    const isStorm = App.world.weather === 'Rain' || App.world.weather === 'Snow';

    // 1. Cast subtle warm fire/hearth/lantern color radiance onto nearby ground, walls, bridges, and pawns
    for (let i = 0; i < _lightCount; i++) {
      const lx = _lightX[i];
      const ly = _lightY[i];
      const lr = _lightR[i];
      const kind = _lightKind[i];
      if (kind === 2) {
        ctx.drawImage(wildfireGlowSprite, lx - lr, ly - lr, lr * 2, lr * 2);
      } else if (kind === 0 || kind === 1) {
        ctx.drawImage(warmGlowSprite, lx - lr * 0.85, ly - lr * 0.85, lr * 1.7, lr * 1.7);
      } else if (kind === 5) {
        // Torch Post & Stone Brazier rich golden-orange pool (only pushed 18:00-06:00 when active)
        ctx.globalAlpha = 0.95;
        ctx.drawImage(torchGlow, lx - lr * 0.88, ly - lr * 0.88, lr * 1.76, lr * 1.76);
        ctx.globalAlpha = 1.0;
      } else if (kind === 4) {
        // Wall-Mounted Porch Lantern warm amber stoop halo (only pushed 18:00-06:00 when active)
        ctx.drawImage(amberGlow, lx - lr * 0.90, ly - lr * 0.90, lr * 1.80, lr * 1.80);
      } else if (kind === 6) {
        // Memorial Cairn soft candle halo (only pushed 18:00-06:00)
        ctx.globalAlpha = 0.72;
        ctx.drawImage(amberGlow, lx - lr * 0.85, ly - lr * 0.85, lr * 1.70, lr * 1.70);
        ctx.globalAlpha = 1.0;
      } else if (kind === 3 && nightWave > 0.12) {
        ctx.globalAlpha = 0.45;
        ctx.drawImage(warmGlowSprite, lx - lr * 0.75, ly - lr * 0.75, lr * 1.5, lr * 1.5);
        ctx.globalAlpha = 1.0;
      }
    }

    // 2. Compute survival darkness & storm overcast alpha
    let darkAlpha = nightWave * 0.78;
    if (isStorm) {
      darkAlpha = Math.min(0.82, Math.max(App.world.weather === 'Snow' ? 0.18 : 0.24, darkAlpha + 0.16));
    }
    if (darkAlpha < 0.03) return;

    lightCtx.globalCompositeOperation = 'source-over';
    lightCtx.clearRect(0, 0, lightCanvas.width, lightCanvas.height);
    lightCtx.globalAlpha = darkAlpha;
    lightCtx.fillStyle = App.world.weather === 'Snow'
      ? '#0c1422'
      : (App.world.weather === 'Rain' ? '#08101c' : '#050912');
    lightCtx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);
    lightCtx.globalAlpha = 1.0;

    // 3. Punch flickering radial light pools out of the darkness using pre-baked sprite
    lightCtx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < _lightCount; i++) {
      const lx = _lightX[i];
      const ly = _lightY[i];
      const lr = _lightR[i];
      const kind = _lightKind[i];
      let cutAlpha = 0.98;
      if (kind === 3) cutAlpha = 0.62;
      else if (kind === 1) cutAlpha = 0.92;
      else if (kind === 4) cutAlpha = 0.88; // Porch Lantern crisp doorway pool
      else if (kind === 5) cutAlpha = 0.95; // Bridge/Street Torch & Stone Brazier pool
      else if (kind === 6) cutAlpha = 0.56; // Soft 2-tile Memorial Cairn candle
      lightCtx.globalAlpha = cutAlpha;
      lightCtx.drawImage(cutoutGlowSprite, lx - lr, ly - lr, lr * 2, lr * 2);
    }
    lightCtx.globalAlpha = 1.0;
    lightCtx.globalCompositeOperation = 'source-over';

    ctx.drawImage(lightCanvas, 0, 0);
  }

  function drawEstatePerimeterEdges(S, eid, minX, minY, maxX, maxY, mode, strokeColor, lineW, dashA, dashB, alpha) {
    const w = App.world;
    if (!w || eid <= 0) return;
    const W = w.w;
    const H = w.h;
    const sGrid = w.structureEstateGrid;
    const ruinGrid = w.ruinEstateGrid;
    const lotGrid = w.lotEstateGrid;
    if (!sGrid || !lotGrid) return;

    const x0 = Math.max(0, minX);
    const y0 = Math.max(0, minY);
    const x1 = Math.min(W - 1, maxX);
    const y1 = Math.min(H - 1, maxY);
    if (x0 > x1 || y0 > y1) return;

    const inSet = (gx, gy) => {
      if (gx < 0 || gy < 0 || gx >= W || gy >= H) return false;
      const idx = gy * W + gx;
      if (mode === 1) {
        // Building structure footprint (active estate or breached ruin remnants)
        if (sGrid[idx] === eid) return true;
        if (ruinGrid && ruinGrid[idx] === eid && !w.getEstateById(eid)) {
          const tp = w.grid[gy][gx].type;
          const T = cfg.TILES;
          return Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp) ||
                 tp === T.BED || tp === T.HEARTH || Boolean(tp.isFloor || tp.isStorage) || tp === T.ASH;
        }
        return false;
      }
      // Full Estate + 2-tile Homestead Yard territory
      return sGrid[idx] === eid || lotGrid[idx] === eid || (ruinGrid && ruinGrid[idx] === eid && !w.getEstateById(eid));
    };

    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineW;
    ctx.globalAlpha = alpha;
    if (dashA > 0) ctx.setLineDash([dashA, dashB]);
    ctx.beginPath();

    for (let gy = y0; gy <= y1; gy++) {
      const py = gy * S;
      for (let gx = x0; gx <= x1; gx++) {
        if (!inSet(gx, gy)) continue;
        const px = gx * S;
        if (!inSet(gx, gy - 1)) {
          ctx.moveTo(px, py + 0.5);
          ctx.lineTo(px + S, py + 0.5);
        }
        if (!inSet(gx, gy + 1)) {
          ctx.moveTo(px, py + S - 0.5);
          ctx.lineTo(px + S, py + S - 0.5);
        }
        if (!inSet(gx - 1, gy)) {
          ctx.moveTo(px + 0.5, py);
          ctx.lineTo(px + 0.5, py + S);
        }
        if (!inSet(gx + 1, gy)) {
          ctx.moveTo(px + S - 0.5, py);
          ctx.lineTo(px + S - 0.5, py + S);
        }
      }
    }

    ctx.stroke();
    ctx.restore();
  }

  function drawEstateTurfHighlights(S, primaryEstateId) {
    const w = App.world;
    if (!w || primaryEstateId <= 0) return;

    const est = w.getEstateById ? w.getEstateById(primaryEstateId) : null;
    const hist = w.estateHistory && w.estateHistory[primaryEstateId];
    const bounds = est || hist;
    if (!bounds) return;

    const lotMinX = bounds.lotMinX !== undefined ? bounds.lotMinX : Math.max(0, bounds.minX - 2);
    const lotMinY = bounds.lotMinY !== undefined ? bounds.lotMinY : Math.max(0, bounds.minY - 2);
    const lotMaxX = bounds.lotMaxX !== undefined ? bounds.lotMaxX : Math.min(w.w - 1, bounds.maxX + 2);
    const lotMaxY = bounds.lotMaxY !== undefined ? bounds.lotMaxY : Math.min(w.h - 1, bounds.maxY + 2);

    // 1. Outline any feuding or encroaching rival Estate yards in dashed crimson!
    const resInfo = w.getEstateResidentsInfo ? w.getEstateResidentsInfo(primaryEstateId, App.npcs) : null;
    const feudIds = (resInfo && resInfo.feudEstateIds) ? resInfo.feudEstateIds : null;
    if (feudIds && feudIds.length > 0) {
      for (let i = 0; i < feudIds.length; i++) {
        const fid = feudIds[i];
        const fBounds = (w.getEstateById && w.getEstateById(fid)) || (w.estateHistory && w.estateHistory[fid]);
        if (!fBounds) continue;
        const fx0 = fBounds.lotMinX !== undefined ? fBounds.lotMinX : Math.max(0, fBounds.minX - 2);
        const fy0 = fBounds.lotMinY !== undefined ? fBounds.lotMinY : Math.max(0, fBounds.minY - 2);
        const fx1 = fBounds.lotMaxX !== undefined ? fBounds.lotMaxX : Math.min(w.w - 1, fBounds.maxX + 2);
        const fy1 = fBounds.lotMaxY !== undefined ? fBounds.lotMaxY : Math.min(w.h - 1, fBounds.maxY + 2);
        drawEstatePerimeterEdges(S, fid, fx0, fy0, fx1, fy1, 0, '#ef4444', 1.6, 5, 3, 0.78);
        drawEstatePerimeterEdges(S, fid, fBounds.minX, fBounds.minY, fBounds.maxX, fBounds.maxY, 1, '#f87171', 1.8, 3, 2, 0.88);
      }
    }

    // Highlight contested overlap yard tiles along this estate's 2-tile border in crimson
    if (w.lotContestedGrid && w.lotEstateGrid) {
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
      ctx.lineWidth = 1;
      for (let gy = lotMinY; gy <= lotMaxY; gy++) {
        const rOff = gy * w.w;
        for (let gx = lotMinX; gx <= lotMaxX; gx++) {
          const idx = rOff + gx;
          if (w.lotContestedGrid[idx] === 1) {
            ctx.fillRect(gx * S + 1, gy * S + 1, S - 2, S - 2);
            ctx.strokeRect(gx * S + 0.5, gy * S + 0.5, S - 1, S - 1);
          }
        }
      }
      ctx.restore();
    }

    // 2. Selected/Inspected Estate's 2-tile Homestead Yard (dashed gold/amber) + Building Footprint (crisp gold)
    const pulse = 0.72 + Math.sin(App.frameCounter * 0.08) * 0.16;
    drawEstatePerimeterEdges(S, primaryEstateId, lotMinX, lotMinY, lotMaxX, lotMaxY, 0, '#f59e0b', 1.6, 5, 3, pulse * 0.85);
    drawEstatePerimeterEdges(S, primaryEstateId, bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, 1, '#fbbf24', 2.0, 4, 2, 0.95);
  }

  // --- v1.2.2: CRIME & TURF STORY VIEWS (flat TypedArray reads, pre-allocated palettes/dash arrays, cached labels) ---
  const STORY_DASH = [4, 3];
  const STORY_DASH_FINE = [2, 3];
  const STORY_NO_DASH = [];
  const STORY_MARKER_COLORS = ['#ffffff', '#dc2626', '#f97316', '#f59e0b', '#a855f7'];
  const TURF_PALETTE = [
    '#f59e0b', '#38bdf8', '#a3e635', '#f472b6', '#c084fc', '#34d399',
    '#fb923c', '#60a5fa', '#facc15', '#2dd4bf', '#e879f9', '#94a3b8'
  ];
  const _turfLabelText = new Array(512);
  const _turfLabelW = new Float32Array(512);
  const _turfLabelX = new Int16Array(512);
  const _turfLabelY = new Int16Array(512);
  const _turfLabelEid = new Int16Array(512);
  let _turfLabelCount = 0;
  const MAX_FEUD_LINKS = 32;
  const _feudLinkA = new Int16Array(MAX_FEUD_LINKS);
  const _feudLinkB = new Int16Array(MAX_FEUD_LINKS);
  let _feudLinkCount = 0;
  let _storyCacheFrame = -999;
  let _turfNameRev = -1;

  // v1.2.3: Pre-allocated flat forecast buffers for Predictive Danger view (zero per-frame heap alloc!)
  const _dangerGridCells = cfg.GRID_W * cfg.GRID_H;
  const _dangerFrictionGrid = new Uint8Array(_dangerGridCells);
  const _ambushCorridorGrid = new Uint8Array(_dangerGridCells);
  let _dangerCacheFrame = -999;

  function refreshTurfStoryCache() {
    const w = App.world;
    _turfLabelCount = 0;
    _feudLinkCount = 0;
    if (!w) return;
    const coolDays = cfg.FEUD_COOL_DAYS || 18;
    ctx.font = 'bold 9px sans-serif';
    for (let e = 0; e < w.estates.length && _turfLabelCount < 512; e++) {
      const est = w.estates[e];
      if (!est || est.isGaol || est.isMootHall || est.isTavern) continue;
      const res = w.getEstateResidentsInfo ? w.getEstateResidentsInfo(est.id, App.npcs) : null;
      const owner = res && !res.isAbandoned ? (res.leadOwnerName || 'Household') : 'Abandoned';
      const labelBase = w.getEstateDisplayName
        ? w.getEstateDisplayName(est.id, App.npcs)
        : ((est.houseName && res && !res.isAbandoned) ? est.houseName : owner);
      const text = labelBase;
      const k = _turfLabelCount++;
      _turfLabelText[k] = text;
      _turfLabelW[k] = ctx.measureText(text).width;
      _turfLabelX[k] = est.lotMinX !== undefined ? est.lotMinX : Math.max(0, est.minX - 2);
      _turfLabelY[k] = est.lotMinY !== undefined ? est.lotMinY : Math.max(0, est.minY - 2);
      _turfLabelEid[k] = est.id;
    }
    if (w.feudPairs) {
      for (const key in w.feudPairs) {
        if (_feudLinkCount >= MAX_FEUD_LINKS) break;
        if ((w.day - w.feudPairs[key]) >= coolDays) continue;
        const sep = key.indexOf(':');
        if (sep <= 0) continue;
        const ea = Number(key.slice(0, sep));
        const eb = Number(key.slice(sep + 1));
        if (!w.getEstateById(ea) || !w.getEstateById(eb)) continue;
        _feudLinkA[_feudLinkCount] = ea;
        _feudLinkB[_feudLinkCount] = eb;
        _feudLinkCount++;
      }
    }
  }

  function refreshDangerForecastGrids() {
    const w = App.world;
    _dangerFrictionGrid.fill(0);
    _ambushCorridorGrid.fill(0);
    if (!w) return;
    const W = w.w;
    const H = w.h;
    const coolDays = cfg.FEUD_COOL_DAYS || 18;
    const lotG = w.lotEstateGrid;
    const cg = w.lotContestedGrid;
    const lg = w.lightGrid;
    const rg = w.roadGrid;
    const pg = w.porchLanternGrid;

    // 1. Critical Turf Friction Zones: shared border & <= 2 tile buffer between actively feuding estates
    const feudingLotMask = new Uint8Array(512);
    if (w.feudPairs && lotG) {
      for (const key in w.feudPairs) {
        const age = w.day - w.feudPairs[key];
        if (age >= coolDays) continue;
        const sep = key.indexOf(':');
        if (sep <= 0) continue;
        const ea = Number(key.slice(0, sep));
        const eb = Number(key.slice(sep + 1));
        const estA = w.getEstateById(ea);
        const estB = w.getEstateById(eb);
        if (!estA || !estB) continue;
        if (ea < 512) feudingLotMask[ea] = 1;
        if (eb < 512) feudingLotMask[eb] = 1;

        const intensity = age <= 4 ? 3 : (age <= 10 ? 2 : 1);
        const ax0 = estA.lotMinX !== undefined ? estA.lotMinX : Math.max(0, estA.minX - 2);
        const ay0 = estA.lotMinY !== undefined ? estA.lotMinY : Math.max(0, estA.minY - 2);
        const ax1 = estA.lotMaxX !== undefined ? estA.lotMaxX : Math.min(W - 1, estA.maxX + 2);
        const ay1 = estA.lotMaxY !== undefined ? estA.lotMaxY : Math.min(H - 1, estA.maxY + 2);
        const bx0 = estB.lotMinX !== undefined ? estB.lotMinX : Math.max(0, estB.minX - 2);
        const by0 = estB.lotMinY !== undefined ? estB.lotMinY : Math.max(0, estB.minY - 2);
        const bx1 = estB.lotMaxX !== undefined ? estB.lotMaxX : Math.min(W - 1, estB.maxX + 2);
        const by1 = estB.lotMaxY !== undefined ? estB.lotMaxY : Math.min(H - 1, estB.maxY + 2);

        const minY = Math.max(0, Math.min(ay0, by0) - 1);
        const maxY = Math.min(H - 1, Math.max(ay1, by1) + 1);
        const minX = Math.max(0, Math.min(ax0, bx0) - 1);
        const maxX = Math.min(W - 1, Math.max(ax1, bx1) + 1);

        for (let y = minY; y <= maxY; y++) {
          const rOff = y * W;
          for (let x = minX; x <= maxX; x++) {
            const idx = rOff + x;
            const dA = (x < ax0 ? ax0 - x : (x > ax1 ? x - ax1 : 0)) +
                       (y < ay0 ? ay0 - y : (y > ay1 ? y - ay1 : 0));
            const dB = (x < bx0 ? bx0 - x : (x > bx1 ? x - bx1 : 0)) +
                       (y < by0 ? by0 - y : (y > by1 ? y - by1 : 0));
            if (dA <= 2 && dB <= 2) {
              const lvl = (cg && cg[idx] === 1) ? 3 : intensity;
              if (lvl > _dangerFrictionGrid[idx]) _dangerFrictionGrid[idx] = lvl;
            }
          }
        }
      }
    }

    // 2. Dark Ambush Corridors: unlit (light < 0.2 => lightGrid < 51) paths/thoroughfares near feuding lots or snuffed lamps
    for (let y = 0; y < H; y++) {
      const rOff = y * W;
      for (let x = 0; x < W; x++) {
        const idx = rOff + x;
        const tile = w.grid[y][x];
        if (tile.isIndoors || tile.type === cfg.TILES.WATER) continue;
        const lv = lg ? lg[idx] : 0;
        if (lv >= 51) continue;
        const isPath = (rg && rg[idx] > 0) || tile.traffic >= 0.25;
        if (!isPath) continue;

        let dangerCorridor = false;
        const lotEid = lotG ? lotG[idx] : 0;
        if (lotEid > 0 && lotEid < 512 && feudingLotMask[lotEid]) {
          dangerCorridor = true;
        }
        if (!dangerCorridor) {
          for (let dy = -3; dy <= 3 && !dangerCorridor; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= H) continue;
            const nrOff = ny * W;
            for (let dx = -3; dx <= 3; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= W) continue;
              const nt = w.grid[ny][nx];
              const nIdx = nrOff + nx;
              if ((nt.type.isLamp && nt.lampOutReason === 'snuffed') || (pg && pg[nIdx] === 2)) {
                dangerCorridor = true;
                break;
              }
              if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2) {
                const nLot = lotG ? lotG[nIdx] : 0;
                if ((nLot > 0 && nLot < 512 && feudingLotMask[nLot]) || _dangerFrictionGrid[nIdx] > 0) {
                  dangerCorridor = true;
                  break;
                }
              }
            }
          }
        }
        if (dangerCorridor) {
          _ambushCorridorGrid[idx] = 1;
        }
      }
    }
  }

  function drawStoryLegend(S, title, count, labels, colors) {
    const by = 8;
    if (App.legendCollapsed) {
      const pillText = '[? Legend]';
      ctx.font = 'bold 10px sans-serif';
      const pillW = Math.ceil(ctx.measureText(pillText).width + 16);
      const pillH = 20;
      const bx = Math.max(6, canvas.width - pillW - 8);
      ctx.globalAlpha = 0.90;
      ctx.fillStyle = '#0b0f17';
      drawRoundedRect(bx, by, pillW, pillH, 5);
      ctx.fill();
      ctx.strokeStyle = App.legendHovered ? '#60a5fa' : '#475569';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.globalAlpha = 1.0;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(pillText, bx + 8, by + pillH * 0.5 + 0.5);
      App.legendHitBox = { x: bx, y: by, w: pillW, h: pillH };
      return { boxW: pillW, boxH: pillH };
    }

    ctx.font = 'bold 10px sans-serif';
    let maxTextW = ctx.measureText(title).width + 38;
    ctx.font = '9px sans-serif';
    for (let i = 0; i < count; i++) {
      const rw = ctx.measureText(labels[i]).width + 30;
      if (rw > maxTextW) maxTextW = rw;
    }
    const boxW = Math.ceil(Math.max(164, maxTextW));
    const boxH = 18 + count * 12;
    const bx = Math.max(6, canvas.width - boxW - 8);
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = '#0b0f17';
    drawRoundedRect(bx, by, boxW, boxH, 5);
    ctx.fill();
    ctx.strokeStyle = App.legendHovered ? '#60a5fa' : '#334155';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1.0;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(title, bx + 7, by + 9);
    // Collapse button pill in top-right corner of legend header
    ctx.fillStyle = App.legendHovered ? '#334155' : '#1e293b';
    drawRoundedRect(bx + boxW - 22, by + 2, 18, 13, 3);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('[\u2013]', bx + boxW - 19, by + 8.5);
    ctx.font = '9px sans-serif';
    for (let i = 0; i < count; i++) {
      const ly = by + 21 + i * 12;
      ctx.fillStyle = colors[i];
      ctx.fillRect(bx + 8, ly - 3.5, 7, 7);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(labels[i], bx + 20, ly);
    }
    App.legendHitBox = { x: bx, y: by, w: boxW, h: 18 };
    return { boxW, boxH };
  }

  const DANGER_LEGEND_LABELS = [
    'Feud friction border',
    'Dark ambush corridor',
    'Volatile / armed threat',
    'Psyche snap risk',
    'Active target vector',
    'Snuffed lamp blind spot',
    'Recent crime marker'
  ];
  const DANGER_LEGEND_COLORS = ['#f97316', '#4c1d95', '#ef4444', '#e879f9', '#fb7185', '#e11d48', '#fbbf24'];
  const TURF_LEGEND_LABELS = ['Estate lot / owner', 'Active feud link', 'Town Jail', 'Consecrated Cemetery', 'Uneasy wayside cairn', 'Public right-of-way'];
  const TURF_LEGEND_COLORS = ['#f59e0b', '#ef4444', '#60a5fa', '#4ade80', '#fbbf24', '#cbd5e1'];

  function drawDangerForecastView(S) {
    const w = App.world;
    if (!w) return;
    const W = w.w;
    const H = w.h;
    const lg = w.lightGrid;
    const hg = w.crimeHeatGrid;
    const pg = w.porchLanternGrid;
    const lotG = w.lotEstateGrid;
    const isNight = w.isExteriorLampHours ? w.isExteriorLampHours() : (w.hour >= 18 || w.hour < 6);
    if (App.frameCounter - _dangerCacheFrame >= 18 || App.frameCounter < _dangerCacheFrame) {
      _dangerCacheFrame = App.frameCounter;
      refreshDangerForecastGrids();
    }
    ctx.save();

    // 1. Dark Ambush Corridors (unlit < 20% light thoroughfares near feuds or snuffed lamps)
    ctx.fillStyle = '#2e1065';
    for (let i = 0; i < _ambushCorridorGrid.length; i++) {
      if (_ambushCorridorGrid[i] === 0) continue;
      const ax = (i % W) * S;
      const ay = ((i / W) | 0) * S;
      ctx.globalAlpha = isNight ? 0.56 : 0.34;
      ctx.fillRect(ax, ay, S, S);
      ctx.globalAlpha = 0.65;
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(ax + 0.5, ay + 0.5, S - 1, S - 1);
    }

    // 2. Critical Turf Friction Zones (shared border/buffer tiles between feuding estates)
    for (let i = 0; i < _dangerFrictionGrid.length; i++) {
      const lvl = _dangerFrictionGrid[i];
      if (lvl === 0) continue;
      const fx = i % W;
      const fy = (i / W) | 0;
      const px = fx * S;
      const py = fy * S;
      ctx.fillStyle = lvl >= 3 ? '#dc2626' : (lvl === 2 ? '#f97316' : '#f59e0b');
      ctx.globalAlpha = lvl >= 3 ? 0.34 : (lvl === 2 ? 0.25 : 0.18);
      ctx.fillRect(px, py, S, S);

      ctx.strokeStyle = lvl >= 3 ? '#fca5a5' : '#fdba74';
      ctx.lineWidth = lvl >= 3 ? 1.5 : 1.1;
      ctx.globalAlpha = 0.85;
      ctx.setLineDash(STORY_DASH);
      ctx.beginPath();
      if (fy === 0 || _dangerFrictionGrid[i - W] === 0) { ctx.moveTo(px, py + 0.5); ctx.lineTo(px + S, py + 0.5); }
      if (fy === H - 1 || _dangerFrictionGrid[i + W] === 0) { ctx.moveTo(px, py + S - 0.5); ctx.lineTo(px + S, py + S - 0.5); }
      if (fx === 0 || _dangerFrictionGrid[i - 1] === 0) { ctx.moveTo(px + 0.5, py); ctx.lineTo(px + 0.5, py + S); }
      if (fx === W - 1 || _dangerFrictionGrid[i + 1] === 0) { ctx.moveTo(px + S - 0.5, py); ctx.lineTo(px + S - 0.5, py + S); }
      ctx.stroke();
    }
    ctx.setLineDash(STORY_NO_DASH);

    // 3. Severity-graded crime & fire heat (High=Red, Medium=Orange/Amber, Low=Yellow)
    if (hg) {
      for (let i = 0; i < hg.length; i++) {
        const hv = hg[i];
        if (hv < 0.08) continue;
        if (hv >= 0.90) {
          ctx.fillStyle = '#ef4444';
          ctx.globalAlpha = Math.min(0.42, 0.20 + hv * 0.14);
        } else if (hv >= 0.42) {
          ctx.fillStyle = '#f97316';
          ctx.globalAlpha = Math.min(0.34, 0.16 + hv * 0.18);
        } else {
          ctx.fillStyle = '#facc15';
          ctx.globalAlpha = Math.min(0.26, 0.12 + hv * 0.25);
        }
        ctx.fillRect((i % W) * S, ((i / W) | 0) * S, S, S);
      }
    }
    const maxAge = 4 * 24 * cfg.TICKS_PER_HOUR;
    const markers = w.storyMarkers;
    if (markers) {
      for (let i = 0; i < markers.length; i++) {
        const m = markers[i];
        if (!m.active) continue;
        const age = w.tickCount - m.tick;
        const fade = Math.max(0.18, (1 - age / maxAge) * 0.62);
        const cx = m.x * S + S * 0.5;
        const cy = m.y * S + S * 0.5;
        const r = S * 0.28;
        ctx.globalAlpha = fade;
        ctx.strokeStyle = STORY_MARKER_COLORS[m.kind] || '#fbbf24';
        ctx.fillStyle = STORY_MARKER_COLORS[m.kind] || '#fbbf24';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        if (m.kind === 1) {
          ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r);
          ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r);
          ctx.stroke();
        } else if (m.kind === 2) {
          ctx.moveTo(cx, cy - r * 1.1); ctx.lineTo(cx + r, cy + r); ctx.lineTo(cx - r, cy + r); ctx.closePath();
          ctx.fill();
        } else if (m.kind === 3) {
          ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // 4. Snuffed lamp blind-spot rings
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = 1.4;
    ctx.setLineDash(STORY_DASH_FINE);
    ctx.beginPath();
    for (let y = 0; y < H; y++) {
      const row = w.grid[y];
      const rOff = y * W;
      for (let x = 0; x < W; x++) {
        const t = row[x];
        const snuffedPost = t.type.isLamp && t.lampOutReason === 'snuffed';
        const snuffedPorch = pg && pg[rOff + x] === 2;
        if (!snuffedPost && !snuffedPorch) continue;
        ctx.moveTo(x * S + S * 0.5 + S * 0.62, y * S + S * 0.5);
        ctx.arc(x * S + S * 0.5, y * S + S * 0.5, S * 0.62, 0, Math.PI * 2);
      }
    }
    ctx.stroke();
    ctx.setLineDash(STORY_NO_DASH);

    // 5. Volatile Citizen Threat Halos & Active Stalking / Raiding / Rival-Turf Vectors
    const pulse = 0.5 + Math.sin(App.frameCounter * 0.14) * 0.5;
    for (let i = 0; i < App.npcs.length; i++) {
      const n = App.npcs[i];
      if (!n.alive || n.isOffMap || n.isImprisoned) continue;
      let hasSevereGrudge = n.vendettaTargetId > 0;
      if (!hasSevereGrudge && n.trust) {
        for (const k in n.trust) {
          if (n.trust[k] <= -0.60) { hasSevereGrudge = true; break; }
        }
      }
      const isHighRiskTrait = n.hasTrait && (n.hasTrait('vengeful') || n.hasTrait('bloodthirsty') || n.hasTrait('brawler') || n.hasTrait('pyromaniac'));
      const isSnapRisk = Boolean(n.isFrayingSnapRisk && n.isFrayingSnapRisk(w, App.npcs));
      const isRaider = n.isExiled || n.isCondemned;
      const isStalking = n._stalkTargetId > 0 && w.tickCount < (n._stalkTetherUntil || 0);
      const isHuntingExile = n._huntingExileId > 0 && w.tickCount < (n._huntingExileUntil || 0);
      const isVolatile = isSnapRisk || isRaider || isStalking || n.combatTargetId > 0 || ((isHighRiskTrait || hasSevereGrudge) && (n.tool !== 'none' || hasSevereGrudge || isHighRiskTrait));
      if (!isVolatile && !isHuntingExile) continue;

      const nx = n.rx * S + S * 0.5;
      const ny = n.ry * S + S * 0.5;
      const severe = isRaider || isStalking || n.combatTargetId > 0 || (n.hasTrait && n.hasTrait('bloodthirsty'));
      ctx.globalAlpha = 0.34 + pulse * 0.28;
      ctx.fillStyle = (isSnapRisk && !severe) ? '#a21caf' : (severe ? '#ef4444' : '#f59e0b');
      ctx.beginPath();
      ctx.arc(nx, ny, S * (0.48 + pulse * 0.16), 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.90;
      ctx.strokeStyle = isSnapRisk ? '#e879f9' : (severe ? '#fca5a5' : '#fde68a');
      ctx.lineWidth = isSnapRisk ? 1.6 : 1.3;
      ctx.beginPath();
      ctx.arc(nx, ny, S * 0.52, 0, Math.PI * 2);
      ctx.stroke();

      // Travel / Intent Vector
      let vx = -1;
      let vy = -1;
      let vColor = '#ef4444';
      if (isStalking) {
        const tgt = App.npcs[n._stalkTargetId - 1];
        if (tgt && tgt.alive && !tgt.isOffMap) { vx = tgt.rx * S + S * 0.5; vy = tgt.ry * S + S * 0.5; }
      } else if (isHuntingExile) {
        const tgt = App.npcs[n._huntingExileId - 1];
        if (tgt && tgt.alive && !tgt.isOffMap) { vx = tgt.rx * S + S * 0.5; vy = tgt.ry * S + S * 0.5; vColor = '#a855f7'; }
      } else if (n.combatTargetId > 0) {
        const tgt = App.npcs[n.combatTargetId - 1];
        if (tgt && tgt.alive && !tgt.isOffMap) { vx = tgt.rx * S + S * 0.5; vy = tgt.ry * S + S * 0.5; }
      } else if (isSnapRisk && n.trust) {
        let lowTr = -0.74;
        let lowTgt = null;
        for (const k in n.trust) {
          if (n.trust[k] < lowTr) {
            const cand = App.npcs[Number(k) - 1];
            if (cand && cand.alive && !cand.isOffMap) { lowTr = n.trust[k]; lowTgt = cand; }
          }
        }
        if (lowTgt) {
          vx = lowTgt.rx * S + S * 0.5;
          vy = lowTgt.ry * S + S * 0.5;
          vColor = '#e879f9';
        }
      } else if (isRaider && n.exileMission && n.exileMission.targetX >= 0) {
        vx = n.exileMission.targetX * S + S * 0.5;
        vy = n.exileMission.targetY * S + S * 0.5;
        vColor = '#c084fc';
      } else if (n._targetX >= 0 && n._targetY >= 0 && w.inBounds(n._targetX, n._targetY)) {
        const tIdx = n._targetY * W + n._targetX;
        const tLot = lotG ? lotG[tIdx] : 0;
        const myEst = (n.homeRoomId > 0 && w.getEstateIdForRoom) ? w.getEstateIdForRoom(n.homeRoomId) : 0;
        if (tLot > 0 && myEst > 0 && tLot !== myEst && w.areEstatesFeuding && w.areEstatesFeuding(myEst, tLot)) {
          vx = n._targetX * S + S * 0.5;
          vy = n._targetY * S + S * 0.5;
          vColor = '#fb923c';
        }
      }
      if (vx >= 0 && vy >= 0) {
        ctx.globalAlpha = 0.72 + pulse * 0.2;
        ctx.strokeStyle = vColor;
        ctx.lineWidth = 1.4;
        ctx.setLineDash(STORY_DASH_FINE);
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(vx, vy);
        ctx.stroke();
        ctx.setLineDash(STORY_NO_DASH);
      }
    }

    ctx.globalAlpha = 1.0;
    ctx.restore();
  }

  function drawTurfStoryView(S) {
    const w = App.world;
    if (!w) return;
    const W = w.w;
    const H = w.h;
    const sg = w.structureEstateGrid;
    const lotG = w.lotEstateGrid;
    const cg = w.lotContestedGrid;
    const rg = w.roadGrid;
    const curNameRev = w._estateNameRev || 0;
    if (App.frameCounter - _storyCacheFrame >= 30 || App.frameCounter < _storyCacheFrame || curNameRev !== _turfNameRev) {
      _storyCacheFrame = App.frameCounter;
      _turfNameRev = curNameRev;
      refreshTurfStoryCache();
    }
    ctx.save();

    // 1. Translucent color-coded estate lots (structures stronger, yards lighter, contested crimson)
    for (let y = 0; y < H; y++) {
      const rOff = y * W;
      for (let x = 0; x < W; x++) {
        const idx = rOff + x;
        const sEid = sg ? sg[idx] : 0;
        const lEid = lotG ? lotG[idx] : 0;
        const eid = sEid || lEid;
        if (eid <= 0 || eid === w.gaolEstateId || eid === w.tavernEstateId) continue;
        if (cg && cg[idx] === 1) {
          ctx.fillStyle = '#ef4444';
          ctx.globalAlpha = 0.30;
          ctx.stroke();
        } else {
          ctx.fillStyle = TURF_PALETTE[eid % TURF_PALETTE.length];
          ctx.globalAlpha = sEid > 0 ? 0.30 : 0.17;
        }
        ctx.fillRect(x * S, y * S, S, S);
      }
    }

    // 2. Lot borders per estate
    for (let e = 0; e < w.estates.length; e++) {
      const est = w.estates[e];
      if (!est || est.isGaol || est.isMootHall || est.isTavern) continue;
      const lx0 = est.lotMinX !== undefined ? est.lotMinX : Math.max(0, est.minX - 2);
      const ly0 = est.lotMinY !== undefined ? est.lotMinY : Math.max(0, est.minY - 2);
      const lx1 = est.lotMaxX !== undefined ? est.lotMaxX : Math.min(W - 1, est.maxX + 2);
      const ly1 = est.lotMaxY !== undefined ? est.lotMaxY : Math.min(H - 1, est.maxY + 2);
      drawEstatePerimeterEdges(S, est.id, lx0, ly0, lx1, ly1, 0, TURF_PALETTE[est.id % TURF_PALETTE.length], 1.4, 0, 0, 0.9);
    }

    // 3. Public Right-of-Way framing (cobble = solid slate frame, public dirt = dotted tan)
    if (rg) {
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#cbd5e1';
      ctx.beginPath();
      for (let i = 0; i < rg.length; i++) {
        if (rg[i] !== 2) continue;
        ctx.rect((i % W) * S + 1.5, ((i / W) | 0) * S + 1.5, S - 3, S - 3);
      }
      ctx.stroke();
      ctx.strokeStyle = '#d6b88d';
      ctx.setLineDash(STORY_DASH_FINE);
      ctx.beginPath();
      for (let i = 0; i < rg.length; i++) {
        if (rg[i] !== 1) continue;
        const rx = i % W;
        const ry = (i / W) | 0;
        if (w.isPublicRightOfWay && !w.isPublicRightOfWay(rx, ry)) continue;
        ctx.rect(rx * S + 2.5, ry * S + 2.5, S - 5, S - 5);
      }
      ctx.stroke();
      ctx.setLineDash(STORY_NO_DASH);
    }

    // 4. Civic zones: Stone Gaol & Consecrated Cemetery
    ctx.globalAlpha = 0.95;
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    if (w.gaol) {
      const g = w.gaol;
      ctx.fillStyle = 'rgba(96, 165, 250, 0.16)';
      ctx.fillRect(g.x0 * S, g.y0 * S, g.w * S, g.h * S);
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
      ctx.strokeRect(g.x0 * S + 1, g.y0 * S + 1, g.w * S - 2, g.h * S - 2);
      ctx.fillStyle = '#bfdbfe';
      ctx.fillText('TOWN JAIL', g.x0 * S + 2, g.y0 * S - 1);
    }
    if (w.cemetery) {
      const cm = w.cemetery;
      ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
      ctx.fillRect(cm.x0 * S, cm.y0 * S, cm.w * S, cm.h * S);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.strokeRect(cm.x0 * S + 1, cm.y0 * S + 1, cm.w * S - 2, cm.h * S - 2);
      ctx.fillStyle = '#bbf7d0';
      ctx.fillText('HALLOWED GROUND', cm.x0 * S + 2, cm.y0 * S - 1);
    }
    if (w.tavern) {
      const tv = w.tavern;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
      ctx.fillRect(tv.x0 * S, tv.y0 * S, tv.w * S, tv.h * S);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(tv.x0 * S + 1, tv.y0 * S + 1, tv.w * S - 2, tv.h * S - 2);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`MEAD HALL (${w.tavernAle || 0} ALE)`, tv.x0 * S + 2, tv.y0 * S - 1);
    }

    // 5. Warning rings on unconsecrated cairns causing Morbid Unease (3-tile radius)
    if (w._activeCairns && w.isCairnCausingFriction) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.3;
      ctx.setLineDash(STORY_DASH);
      ctx.globalAlpha = 0.6 + Math.sin(App.frameCounter * 0.1) * 0.2;
      ctx.beginPath();
      for (let i = 0; i < w._activeCairns.length; i++) {
        const c = w._activeCairns[i];
        if (!w.isCairnCausingFriction(c.x, c.y)) continue;
        const cx = c.x * S + S * 0.5;
        const cy = c.y * S + S * 0.5;
        ctx.moveTo(cx + S * 3.2, cy);
        ctx.arc(cx, cy, S * 3.2, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.setLineDash(STORY_NO_DASH);
    }

    // 6. Red feud links between actively feuding estates
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#ef4444';
    ctx.fillStyle = '#ef4444';
    ctx.lineWidth = 2;
    for (let i = 0; i < _feudLinkCount; i++) {
      const ea = w.getEstateById(_feudLinkA[i]);
      const eb = w.getEstateById(_feudLinkB[i]);
      if (!ea || !eb) continue;
      const ax = ((ea.minX + ea.maxX) * 0.5 + 0.5) * S;
      const ay = ((ea.minY + ea.maxY) * 0.5 + 0.5) * S;
      const bx = ((eb.minX + eb.maxX) * 0.5 + 0.5) * S;
      const by = ((eb.minY + eb.maxY) * 0.5 + 0.5) * S;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc((ax + bx) * 0.5, (ay + by) * 0.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Cached owner labels
    ctx.font = 'bold 9px sans-serif';
    ctx.textBaseline = 'top';
    for (let k = 0; k < _turfLabelCount; k++) {
      const lx = _turfLabelX[k] * S + 1;
      const ly = _turfLabelY[k] * S + 1;
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = '#0b0f17';
      ctx.fillRect(lx, ly, _turfLabelW[k] + 6, 12);
      ctx.globalAlpha = 1.0;
      ctx.fillStyle = TURF_PALETTE[_turfLabelEid[k] % TURF_PALETTE.length];
      ctx.fillText(_turfLabelText[k], lx + 3, ly + 1.5);
    }

    ctx.globalAlpha = 1.0;
    ctx.restore();
  }

  function drawSelectionBoxes(S) {
    App.reconcileTrackedNpcDeaths();

    const trackedForEst = (App.selectedNpcId > 0 && App.npcs[App.selectedNpcId - 1] && App.npcs[App.selectedNpcId - 1].alive)
      ? App.npcs[App.selectedNpcId - 1]
      : ((App.selectedNpc && App.selectedNpc.alive) ? App.selectedNpc : null);

    let activeEstateId = (App.selectedEstate && App.selectedEstate.estateId > 0) ? App.selectedEstate.estateId : 0;
    if (activeEstateId <= 0 && trackedForEst && App.world) {
      if (trackedForEst.homeRoomId > 0 && App.world.getEstateIdForRoom) {
        activeEstateId = App.world.getEstateIdForRoom(trackedForEst.homeRoomId);
      } else if (trackedForEst.savedHomeShells && trackedForEst.savedHomeShells.length > 0) {
        activeEstateId = trackedForEst.savedHomeShells[0].estateId || 0;
      }
    }
    if (activeEstateId > 0) {
      drawEstateTurfHighlights(S, activeEstateId);
    }

    if (App.hoverIsProp && App.hoverX >= 0 && App.hoverY >= 0 && App.world && App.world.inBounds(App.hoverX, App.hoverY)) {
      const hx = App.hoverX * S;
      const hy = App.hoverY * S;
      const bl = 4;
      const reg = (Sim.UI && Sim.UI.PROP_INSPECTORS && App.hoverPropKind) ? Sim.UI.PROP_INSPECTORS[App.hoverPropKind] : null;
      ctx.save();
      ctx.strokeStyle = (reg && reg.highlightColor) || '#38bdf8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx + 0.5, hy + bl); ctx.lineTo(hx + 0.5, hy + 0.5); ctx.lineTo(hx + bl, hy + 0.5);
      ctx.moveTo(hx + S - bl, hy + 0.5); ctx.lineTo(hx + S - 0.5, hy + 0.5); ctx.lineTo(hx + S - 0.5, hy + bl);
      ctx.moveTo(hx + 0.5, hy + S - bl); ctx.lineTo(hx + 0.5, hy + S - 0.5); ctx.lineTo(hx + bl, hy + S - 0.5);
      ctx.moveTo(hx + S - bl, hy + S - 0.5); ctx.lineTo(hx + S - 0.5, hy + S - 0.5); ctx.lineTo(hx + S - 0.5, hy + S - bl);
      ctx.stroke();
      ctx.restore();
    } else if (App.hoverHasTooltip && App.hoverX >= 0 && App.hoverY >= 0 && App.world && App.world.inBounds(App.hoverX, App.hoverY)) {
      ctx.save();
      ctx.strokeStyle = App.hoverIsResource ? 'rgba(134, 239, 172, 0.55)' : 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(App.hoverX * S + 0.5, App.hoverY * S + 0.5, S - 1, S - 1);
      ctx.restore();
    }

    const selProp = (App.selection && App.selection.type === 'prop') ? App.selection : null;
    if (selProp) {
      const reg = (Sim.UI && Sim.UI.PROP_INSPECTORS) ? Sim.UI.PROP_INSPECTORS[selProp.kind] : null;
      ctx.strokeStyle = (reg && reg.highlightColor) || '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(selProp.x * S - 1, selProp.y * S - 1, S + 2, S + 2);
    } else if (App.selectedProp) {
      const sp = App.selectedProp;
      const reg = (Sim.UI && Sim.UI.PROP_INSPECTORS) ? Sim.UI.PROP_INSPECTORS[sp.kind] : null;
      ctx.strokeStyle = (reg && reg.highlightColor) || '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(sp.x * S - 1, sp.y * S - 1, S + 2, S + 2);
    } else if (App.selectedStorage) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(App.selectedStorage.x * S - 1, App.selectedStorage.y * S - 1, S + 2, S + 2);
    } else if (App.selectedMemorial) {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.strokeRect(App.selectedMemorial.x * S - 1, App.selectedMemorial.y * S - 1, S + 2, S + 2);
    } else if (App.selectedCrimeScene) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.strokeRect(App.selectedCrimeScene.x * S - 1, App.selectedCrimeScene.y * S - 1, S + 2, S + 2);
    } else if (App.selection && App.selection.type === 'wildlife' && App.world && App.world.getWildlifeById) {
      const selAn = App.world.getWildlifeById(App.selection.id);
      if (selAn) {
        const wcx = (selAn.rx + 0.5) * S;
        const wcy = (selAn.ry + 0.5) * S;
        ctx.save();
        ctx.strokeStyle = '#86efac';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(wcx, wcy, 9.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 1. Pinned Persons-of-Interest Watchlist Rings & Compact Name Tags (up to 5 persistent rings!)
    if (App.world && App.world.pinnedIds && App.world.pinnedIds.length > 0) {
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < App.world.pinnedIds.length; i++) {
        const pid = App.world.pinnedIds[i];
        const pNpc = App.npcs[pid - 1];
        if (!pNpc || !pNpc.alive || pNpc.isOffMap) continue;
        const slot = App.world.getPinColorSlot ? App.world.getPinColorSlot(pid) : (i % PIN_PALETTE.length);
        const pColor = PIN_PALETTE[slot % PIN_PALETTE.length];
        const cx = pNpc.rx * S + S * 0.5;
        const cy = pNpc.ry * S + S * 0.5;

        // If also primary selectedNpcId, draw subtle inner pin-color accent ring; nameplate is handled by primary tracker
        if (pid === App.selectedNpcId) {
          ctx.save();
          ctx.strokeStyle = pColor;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([3, 2]);
          ctx.beginPath();
          ctx.arc(cx, cy - 0.5, 13.8, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        const pulse = 0.5 + Math.sin(App.frameCounter * 0.09 + pid) * 0.5;
        ctx.save();
        ctx.strokeStyle = pColor;
        ctx.globalAlpha = 0.35 + pulse * 0.25;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(cx, cy - 0.5, 11.4 + pulse * 1.6, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 0.92;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, cy - 0.5, 8.6, 0, Math.PI * 2);
        ctx.stroke();

        // Compact floating watchlist name tag above canopy/roof layer
        const pinLabel = pNpc.bloodiedTimer > 0 ? `${pNpc.name} !` : pNpc.name;
        if (pNpc._pinLabelKey !== pinLabel || !pNpc._pinLabelW) {
          pNpc._pinLabelKey = pinLabel;
          pNpc._pinLabelW = ctx.measureText(pinLabel).width + 10;
        }
        const tagW = pNpc._pinLabelW;
        const tagH = 15;
        const camZ = App.camera;
        const vMinX = (camZ && camZ.zoom > 1.0001) ? camZ.x * S : 0;
        const vMaxX = (camZ && camZ.zoom > 1.0001) ? (camZ.x + camZ.w) * S : canvas.width;
        const vMinY = (camZ && camZ.zoom > 1.0001) ? camZ.y * S : 0;
        const tx = Math.max(vMinX + 3, Math.min(vMaxX - tagW - 3, cx - tagW * 0.5));
        const ty = Math.max(vMinY + 3, pNpc.ry * S - tagH - 4);

        ctx.globalAlpha = 0.90;
        ctx.fillStyle = '#0b101b';
        ctx.strokeStyle = pColor;
        ctx.lineWidth = 1.2;
        drawRoundedRect(tx, ty, tagW, tagH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.globalAlpha = 1.0;
        ctx.fillStyle = pNpc.bloodiedTimer > 0 ? '#fca5a5' : '#f1f5f9';
        ctx.fillText(pinLabel, tx + 5, ty + tagH * 0.5 + 0.5);
        ctx.restore();
      }
    }

    // 2. Selected Character Pulsing Following Circle & Floating Nameplate Pill (Name • Calling)
    const tracked = (App.selectedNpcId > 0 && App.npcs[App.selectedNpcId - 1] && App.npcs[App.selectedNpcId - 1].alive)
      ? App.npcs[App.selectedNpcId - 1]
      : ((App.selectedNpc && App.selectedNpc.alive) ? App.selectedNpc : null);

    if (tracked && !tracked.isOffMap) {
      const cx = tracked.rx * S + S * 0.5;
      const cy = tracked.ry * S + S * 0.5;
      const pulse = 0.5 + Math.sin(App.frameCounter * 0.12) * 0.5;
      const ringColor = tracked.bloodiedTimer > 0 ? '#ef4444' : '#fbbf24';

      ctx.save();
      // Outer pulsing radar halo
      ctx.strokeStyle = ringColor;
      ctx.globalAlpha = 0.28 + (1 - pulse) * 0.34;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy - 0.5, 11.2 + pulse * 3.2, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp inner lock-on circle + 4 cardinal reticle ticks
      ctx.globalAlpha = 0.96;
      ctx.lineWidth = 2.1;
      const innerR = 9.0 + pulse * 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy - 0.5, innerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - innerR - 2.8, cy - 0.5); ctx.lineTo(cx - innerR + 0.8, cy - 0.5);
      ctx.moveTo(cx + innerR - 0.8, cy - 0.5); ctx.lineTo(cx + innerR + 2.8, cy - 0.5);
      ctx.moveTo(cx, cy - 0.5 - innerR - 2.8); ctx.lineTo(cx, cy - 0.5 - innerR + 0.8);
      ctx.moveTo(cx, cy - 0.5 + innerR - 0.8); ctx.lineTo(cx, cy - 0.5 + innerR + 2.8);
      ctx.stroke();

      // Floating Nameplate Pill ("Name • Calling") drawn above roof/tree layers
      const roleStr = tracked.getRoleLabel ? tracked.getRoleLabel() : (tracked.getStage() === 'Child' ? 'Youth' : (tracked.calling || 'Villager'));
      const isAlsoPinned = App.world && App.world.isPinned && App.world.isPinned(tracked.id);
      const plateText = `${isAlsoPinned ? '\uD83D\uDCCC ' : ''}${tracked.name} \u2022 ${roleStr}`;
      ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      if (tracked._plateKey !== plateText || !tracked._plateW) {
        tracked._plateKey = plateText;
        tracked._plateW = ctx.measureText(plateText).width + 13;
      }
      const pw = tracked._plateW;
      const ph = 17;
      const camZ = App.camera;
      const vMinX = (camZ && camZ.zoom > 1.0001) ? camZ.x * S : 0;
      const vMaxX = (camZ && camZ.zoom > 1.0001) ? (camZ.x + camZ.w) * S : canvas.width;
      const vMinY = (camZ && camZ.zoom > 1.0001) ? camZ.y * S : 0;
      const px = Math.max(vMinX + 4, Math.min(vMaxX - pw - 4, cx - pw * 0.5));
      const py = Math.max(vMinY + 4, tracked.ry * S - ph - 6);

      ctx.globalAlpha = 0.94;
      ctx.fillStyle = '#0b111e';
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 1.4;
      drawRoundedRect(px, py, pw, ph, 5);
      ctx.fill();
      ctx.stroke();

      ctx.globalAlpha = 1.0;
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(plateText, px + 6.5, py + ph * 0.5 + 0.5);
      ctx.restore();
    }

    drawDeathMarkers(S);
    drawEurekaRings(S);
    drawChroniclePings(S);
  }

  function drawEurekaRings(S) {
    if (!eurekaRings || !MAX_EUREKA_RINGS) return;
    const now = performance.now();
    for (let i = 0; i < MAX_EUREKA_RINGS; i++) {
      const r = eurekaRings[i];
      if (!r.active) continue;
      const elapsed = now - r.startMs;
      if (elapsed >= r.durationMs) {
        r.active = false;
        continue;
      }
      const t = Math.max(0, elapsed / r.durationMs);
      const fade = 1 - t;
      const nRef = r.npcId > 0 ? App.npcs[r.npcId - 1] : null;
      const cx = ((nRef && nRef.alive && !nRef.isOffMap) ? (nRef.rx + 0.5) : r.gx) * S;
      const cy = ((nRef && nRef.alive && !nRef.isOffMap) ? (nRef.ry + 0.5) : r.gy) * S;
      const wave = (elapsed % 1050) / 1050;
      const outerR = 6 + wave * (S * 2.8);
      ctx.save();
      ctx.strokeStyle = '#10b981';
      ctx.globalAlpha = Math.max(0, (1 - wave) * 0.95 * Math.min(1, fade * 1.4));
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#f8fafc';
      ctx.globalAlpha = Math.max(0, (1 - wave) * 0.85 * fade);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, outerR - 3.5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawDeathMarkers(S) {
    const now = performance.now();
    ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < MAX_DEATH_MARKERS; i++) {
      const m = deathMarkers[i];
      if (!m.active) continue;
      const elapsed = now - m.startMs;
      if (elapsed >= m.durationMs) {
        m.active = false;
        continue;
      }
      const t = Math.max(0, elapsed / m.durationMs);
      const fade = 1 - t;
      const cx = m.gx * S;
      const cy = m.gy * S;

      // Expanding crimson shock ring + pulsing crimson pill ("💀 Name Fell Here", 3.5s)
      const wave = (elapsed % 1150) / 1150;
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.globalAlpha = Math.max(0, (1 - wave) * 0.90 * Math.min(1, fade * 1.4));
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 6 + wave * (S * 2.3), 0, Math.PI * 2);
      ctx.stroke();

      const pulseR = 8 + Math.sin(elapsed * 0.014) * 2.2;
      ctx.globalAlpha = Math.max(0, 0.88 * fade);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      if (!m.boxW) {
        m.boxW = ctx.measureText(m.label).width + 14;
      }
      const bw = m.boxW;
      const bh = 18;
      const bx = Math.max(4, Math.min(canvas.width - bw - 4, cx - bw * 0.5));
      const by = Math.max(4, cy - bh - 10 - t * 6);

      ctx.globalAlpha = Math.max(0, 0.95 * Math.min(1, fade * 1.35));
      ctx.fillStyle = '#3b0a10';
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1.4;
      drawRoundedRect(bx, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fecaca';
      ctx.fillText(m.label, bx + 7, by + bh * 0.5 + 0.5);
      ctx.restore();
    }
  }

  function drawChroniclePings(S) {
    const now = performance.now();
    for (let i = 0; i < MAX_PINGS; i++) {
      const p = pings[i];
      if (!p.active) continue;
      const elapsed = now - p.startMs;
      if (elapsed >= p.durationMs) {
        p.active = false;
        continue;
      }
      const t = Math.max(0, elapsed / p.durationMs);
      const cx = p.gx * S;
      const cy = p.gy * S;

      // Dual-wave expanding & fading ping rings + crisp target reticle (2.5s duration)
      const wave1 = (elapsed % 1250) / 1250;
      const fade = 1 - t;
      const rOuter = 6 + wave1 * (S * 2.45);
      ctx.save();
      ctx.strokeStyle = p.color;

      ctx.globalAlpha = Math.max(0, (1 - wave1) * 0.92 * Math.min(1, fade * 1.35));
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
      ctx.stroke();

      const pulseR = 7.5 + Math.sin(elapsed * 0.012) * 2.2;
      ctx.globalAlpha = Math.max(0, 0.85 * fade);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, 0.90 * fade);
      ctx.beginPath();
      ctx.arc(cx, cy, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawActivePlaceableAnims(S) {
    const w = App.world;
    if (!w || !w.playerProps || w.playerProps.length === 0) return;
    const nowTick = w.tickCount || 0;
    const fc = App.frameCounter || 0;
    for (let i = 0; i < w.playerProps.length; i++) {
      const p = w.playerProps[i];
      if (!p || !p.activeMode || (p.activeUntilTick || 0) < nowTick) continue;
      const mode = p.activeMode;
      const px = p.x0 * S;
      const py = p.y0 * S;

      if (mode === 'archery') {
        // 3-beat shot cycle (draw -> arrow flight -> impact/stuck arrows)
        const cyc = ((fc + p.x0 * 3) % 18);
        const ax = (p.activeActorX >= 0 ? p.activeActorX + 0.5 : p.x0 + 0.5) * S;
        const ay = (p.activeActorY >= 0 ? p.activeActorY + 0.35 : p.y0 + 3.0) * S;
        const tx = px + S * 0.5;
        const ty = py + S * 0.42;
        // Stuck feathered arrows embedded in target rings (1..3 based on volley progress)
        const elapsedTicks = Math.max(0, nowTick - (p.activeStartTick || 0));
        const stuckCount = Math.min(3, 1 + Math.floor(elapsedTicks / 4));
        for (let ai = 0; ai < stuckCount; ai++) {
          const ox = (ai - 1) * 2.1;
          const oy = ((ai & 1) === 0 ? -0.6 : 1.0);
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(tx + ox, ty + oy);
          ctx.lineTo(tx + ox + 3.2, ty + oy - 2.6);
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(tx + ox + 2.6, ty + oy - 3.0, 1.5, 1.2);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(tx + ox + 3.2, ty + oy - 3.2, 1.1, 1.0);
        }
        // Flying arrow projectile during flight beat
        if (cyc >= 6 && cyc <= 11) {
          const u = (cyc - 6) / 5;
          const fx = ax + (tx - ax) * u;
          const fy = ay + (ty - ay) * u - Math.sin(u * Math.PI) * 5.0;
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx, fy + 5.0);
          ctx.stroke();
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(fx - 0.8, fy - 1.2, 1.6, 1.6);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(fx - 1.0, fy + 4.4, 2.0, 1.4);
        } else if (cyc === 12 || cyc === 13) {
          // Tiny golden impact spark
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(tx - 2.0, ty - 0.6, 4.0, 1.2);
          ctx.fillRect(tx - 0.6, ty - 2.0, 1.2, 4.0);
        }
      } else if (mode === 'dice') {
        // Two ivory pixel dice bouncing in a miniature arc on the tabletop + resolve coin glint
        const cyc = ((fc + p.x0 * 5) % 24);
        const cx = px + S * 0.5;
        const cy = py + S * 0.44;
        const bounce = cyc < 14 ? Math.abs(Math.sin((cyc / 14) * Math.PI * 2.5)) * 4.5 : 0;
        const d1x = cx - 3.0 + (cyc < 14 ? Math.sin(cyc * 0.9) * 1.4 : 0);
        const d1y = cy - bounce;
        const d2x = cx + 1.4 + (cyc < 14 ? Math.cos(cyc * 0.8) * 1.3 : 0);
        const d2y = cy + 0.6 - bounce * 0.8;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(d1x - 0.5, d1y - 0.5, 3.2, 3.2);
        ctx.fillRect(d2x - 0.5, d2y - 0.5, 3.2, 3.2);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(d1x, d1y, 2.2, 2.2);
        ctx.fillRect(d2x, d2y, 2.2, 2.2);
        ctx.fillStyle = '#0f172a';
        if ((cyc % 3) === 0) {
          ctx.fillRect(d1x + 0.7, d1y + 0.7, 0.8, 0.8);
          ctx.fillRect(d2x + 0.3, d2y + 0.3, 0.8, 0.8);
          ctx.fillRect(d2x + 1.1, d2y + 1.1, 0.8, 0.8);
        } else {
          ctx.fillRect(d1x + 0.3, d1y + 1.1, 0.8, 0.8);
          ctx.fillRect(d2x + 0.7, d2y + 0.7, 0.8, 0.8);
        }
        if (cyc >= 15 && cyc <= 20) {
          const lift = (cyc - 15) * 1.2;
          ctx.fillStyle = '#fde047';
          ctx.fillRect(cx - 1.5, cy - 6.0 - lift, 3.0, 2.0);
          ctx.fillStyle = '#fffbeb';
          ctx.fillRect(cx - 0.6, cy - 5.5 - lift, 1.2, 1.0);
        }
      } else if (mode === 'bard') {
        // Warm stage-rim footlight glow + 3 floating sine-wave pixel musical notes
        const pulse = 0.22 + Math.sin(fc * 0.14 + p.x0) * 0.08;
        ctx.fillStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
        ctx.fillRect(px + 1, py + S - 4, S * 2 - 2, 3);
        const noteColors = ['#fde047', '#f472b6', '#38bdf8'];
        for (let ni = 0; ni < 3; ni++) {
          const ph = ((fc * 0.04 + ni * 0.33 + p.x0 * 0.1) % 1.0);
          const nx = px + S * (0.55 + ni * 0.45) + Math.sin(ph * Math.PI * 2 + ni) * 3.0;
          const ny = py + S * 0.30 - ph * 16.0;
          const alpha = Math.max(0, Math.min(1, (1 - ph) * 1.4));
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = noteColors[ni];
          ctx.fillRect(nx, ny, 2.2, 1.8);       // note head
          ctx.fillRect(nx + 1.6, ny - 3.6, 0.9, 4.0); // stem
          if (ni !== 1) ctx.fillRect(nx + 1.6, ny - 3.8, 2.2, 1.0); // eighth flag
          ctx.restore();
        }
      }
    }
  }

  function drawMarketDay(S, frameDt) {
    const w = App.world;
    if (!w || !w.marketDay || !w.marketDay.active) return;
    const md = w.marketDay;
    if (_seenMarketWorldRef !== w) {
      _seenMarketWorldRef = w;
      _seenMarketTradeTick = md.lastTradeTick || 0;
    }
    if ((md.lastTradeTick || 0) > 0 && md.lastTradeTick !== _seenMarketTradeTick) {
      _seenMarketTradeTick = md.lastTradeTick;
      const tx = md.lastTradeX >= 0 ? md.lastTradeX : md.stallX;
      const ty = md.lastTradeY >= 0 ? md.lastTradeY : md.stallY;
      spawnFloatingLabel(tx + 0.5, ty - 0.15, md.lastTradeLabel || '+coin', '#fde047', 1200, '#78350f');
      const px0 = (tx + 0.5) * S;
      const py0 = (ty + 0.25) * S;
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const spd = 0.45 + (k & 1) * 0.35;
        spawnParticle(7, px0 + Math.cos(ang) * 2, py0 + Math.sin(ang) * 1.5, Math.cos(ang) * spd, Math.sin(ang) * spd - 0.35, 24, 1.8, k & 3);
      }
    }
    const lerpSpeed = App.simSpeed === 0 ? 0.25 : Math.min(0.45, 0.14 * Math.max(0.6, App.simSpeed));
    if (md.rx === undefined || md.rx < 0 || Math.abs(md.x - md.rx) + Math.abs(md.y - md.ry) > 4) {
      md.rx = md.x;
      md.ry = md.y;
    } else {
      md.rx += (md.x - md.rx) * lerpSpeed;
      md.ry += (md.y - md.ry) * lerpSpeed;
    }

    const isOpen = md.phase === 'open';
    const isMoving = !isOpen && (md.phase === 'arriving' || md.phase === 'departing' || md.phase === 'fleeing');
    const fc = App.frameCounter || 0;

    // 1. Draw temporary Market Stall (striped crimson & cream cloth awning + lantern glow)
    if (isOpen && md.stallX >= 0 && md.stallY >= 0) {
      const sx = md.stallX * S;
      const sy = md.stallY * S;
      // Soft drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(sx + S * 0.5, sy + S - 1.5, S * 0.62, S * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      // Wooden corner posts
      ctx.fillStyle = '#451a03';
      ctx.fillRect(sx + 1, sy + 1, 2, S - 3);
      ctx.fillRect(sx + S - 3, sy + 1, 2, S - 3);
      // Display counter & colorful wares specks
      ctx.fillStyle = '#78350f';
      ctx.fillRect(sx + 1, sy + 8, S - 2, 5);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(sx + 2, sy + 7, S - 4, 2);
      if ((md.stockDecor || 0) > 0) { ctx.fillStyle = '#c084fc'; ctx.fillRect(sx + 2.5, sy + 6, 2.5, 2); }
      if ((md.stockWhetstone || 0) > 0) { ctx.fillStyle = '#cbd5e1'; ctx.fillRect(sx + 6, sy + 6, 2.5, 2); }
      if ((md.stockSweetmeats || 0) > 0) { ctx.fillStyle = '#f472b6'; ctx.fillRect(sx + 9.5, sy + 6, 2.5, 2); }
      if ((md.stockTomes || 0) > 0) { ctx.fillStyle = '#38bdf8'; ctx.fillRect(sx + 12, sy + 6, 2, 2); }
      // Striped crimson & cream awning
      for (let st = 0; st < 5; st++) {
        ctx.fillStyle = (st & 1) === 0 ? '#b91c1c' : '#fef3c7';
        ctx.fillRect(sx - 1 + st * 3.6, sy - 2, 3.6, 5);
        ctx.fillRect(sx - 1 + st * 3.6, sy + 3, 2.8, 1.4);
      }
      ctx.strokeStyle = '#450a0a';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(sx - 1, sy - 2, S + 2, 5);
      // Hanging warm brass lantern
      const flick = Math.sin(fc * 0.18 + md.stallX) * 0.25;
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(sx + S - 2.5, sy + 3.5, 2.2, 2.6);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(sx + S - 2, sy + 4, 1.2, 1.2);
      pushLight(sx + S * 0.85, sy + S * 0.35, S * (3.6 + flick), 4);
    }

    // 2. Draw Traveling Peddler silhouette (teal cloak, leather pack, wide-brimmed merchant hat)
    if (md.rx >= 0 && md.ry >= 0) {
      const cx = (md.rx + 0.5) * S;
      const cy = (md.ry + 0.5) * S + (isOpen ? -3.0 : 0);
      const bob = isMoving ? Math.abs(Math.sin(fc * 0.28)) * 1.4 : 0;
      const dir = md.facing >= 0 ? 1 : -1;

      if (!isOpen) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 4.5, 4.2, 1.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Strapped merchant backpack + rolled bedroll
      ctx.fillStyle = '#5c3a1e';
      ctx.fillRect(cx - dir * 5.2, cy - 3.6 - bob, 3.6, 5.2);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(cx - dir * 5.2, cy - 4.8 - bob, 3.6, 1.6);
      // Boots
      ctx.fillStyle = '#1c1613';
      ctx.fillRect(cx - 2.4, cy + 2.6 - bob * 0.3, 1.9, 1.9);
      ctx.fillRect(cx + 0.6, cy + 2.6 + bob * 0.3, 1.9, 1.9);
      // Teal traveling cloak + gold merchant sash
      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.moveTo(cx - 2.8, cy - 2.8 - bob);
      ctx.lineTo(cx + 2.8, cy - 2.8 - bob);
      ctx.lineTo(cx + 4.2, cy + 3.0 - bob);
      ctx.lineTo(cx - 4.2, cy + 3.0 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#042f2e';
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(cx - 1.0, cy - 2.4 - bob, 2.0, 4.6);
      // Head
      ctx.fillStyle = '#f1c27d';
      ctx.beginPath();
      ctx.arc(cx, cy - 4.6 - bob, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // Wide-brimmed traveler's hat + gold hatband
      ctx.fillStyle = '#451a03';
      ctx.fillRect(cx - 4.6, cy - 6.6 - bob, 9.2, 1.6);
      ctx.fillRect(cx - 2.6, cy - 8.6 - bob, 5.2, 2.2);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(cx - 2.6, cy - 6.9 - bob, 5.2, 0.9);

      // Compact cached merchant speech pill on recent deal
      if (md.speechText && (w.tickCount || 0) < (md.speechUntilTick || 0) && App.showBubbles !== false) {
        ctx.font = 'bold 7px sans-serif';
        if (md._speechCachedText !== md.speechText || !md._speechBoxW) {
          md._speechCachedText = md.speechText;
          md._speechBoxW = Math.ceil(ctx.measureText(md.speechText).width) + 8;
        }
        const bw = md._speechBoxW;
        const bh = 12;
        const bx = Math.round(cx - bw * 0.5);
        const by = Math.round(cy - 22 - bob);
        ctx.fillStyle = 'rgba(28, 25, 23, 0.90)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = '#fde68a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(md.speechText, cx, by + bh * 0.5 + 0.5);
      }
    }
  }

  function syncTomatoFxFromWorld(w) {
    if (!w || !w.tomatoThrows) return;
    if (_seenTomatoWorldRef !== w) {
      clearTomatoFx();
      _seenTomatoWorldRef = w;
    }
    const count = Math.min(w.tomatoThrows.length, MAX_TOMATO_SLOTS);
    const npcs = App.npcs;
    const nowTick = w.tickCount || 0;
    for (let i = 0; i < count; i++) {
      const tm = w.tomatoThrows[i];
      if (!tm || !tm.active) {
        _seenTomatoTick[i] = -1;
        _seenTomatoThrower[i] = 0;
        _seenTomatoTarget[i] = 0;
        continue;
      }
      const thrId = tm.throwerId || 0;
      const tgtId = tm.targetId || 0;
      if (_seenTomatoTick[i] === tm.startTick && _seenTomatoThrower[i] === thrId && _seenTomatoTarget[i] === tgtId) {
        continue;
      }
      _seenTomatoTick[i] = tm.startTick;
      _seenTomatoThrower[i] = thrId;
      _seenTomatoTarget[i] = tgtId;

      const fx = tomatoFx[tomatoFxHead];
      tomatoFxHead = (tomatoFxHead + 1) % MAX_TOMATO_FX;

      let fxFromX = tm.fromX;
      let fxFromY = tm.fromY;
      if (npcs && thrId > 0) {
        const thrower = npcs[thrId - 1];
        if (thrower && thrower.id === thrId && typeof thrower.rx === 'number' && typeof thrower.ry === 'number') {
          if (Math.abs(thrower.rx - tm.fromX) + Math.abs(thrower.ry - tm.fromY) <= 1.5) {
            fxFromX = thrower.rx;
            fxFromY = thrower.ry;
          }
        }
      }

      const dx = tm.toX - fxFromX;
      const dy = tm.toY - fxFromY;
      const dist = Math.hypot(dx, dy);

      fx.fromX = fxFromX;
      fx.fromY = fxFromY;
      fx.toX = tm.toX;
      fx.toY = tm.toY;
      fx.dist = dist;
      fx.flightDur = 0.42 + Math.min(0.28, dist * 0.05);
      fx.splatDur = 0.42;
      fx.spinDir = dx >= 0 ? 1 : -1;
      fx.spinPhase = ((tm.startTick * 0.73 + (thrId || 1) * 1.17) % 6.2831853);
      fx.splatted = false;

      const ageTicks = nowTick - tm.startTick;
      const durTicks = tm.durationTicks || 14;
      if (ageTicks <= 3) {
        fx.elapsed = 0;
      } else if (ageTicks <= durTicks) {
        fx.elapsed = (ageTicks / durTicks) * fx.flightDur;
      } else {
        fx.elapsed = fx.flightDur + Math.min(fx.splatDur, ((ageTicks - durTicks) / 12) * fx.splatDur);
        fx.splatted = true;
      }
      fx.active = true;
    }
  }

  function drawTomatoThrows(S, frameDt) {
    syncTomatoFxFromWorld(App.world);
    const dt = (typeof frameDt === 'number' && frameDt > 0) ? Math.min(0.05, frameDt) : (App.frameDt > 0 ? Math.min(0.05, App.frameDt) : (1 / 60));
    const simSpd = App.simSpeed || 0;
    const speedScale = simSpd <= 0 ? 0 : Math.min(2.6, Math.max(0.55, Math.pow(simSpd, 0.45)));
    for (let i = 0; i < MAX_TOMATO_FX; i++) {
      const fx = tomatoFx[i];
      if (!fx || !fx.active) continue;
      if (speedScale > 0) {
        fx.elapsed += dt * speedScale;
      }
      if (fx.elapsed >= fx.flightDur + fx.splatDur) {
        fx.active = false;
        continue;
      }
      if (fx.elapsed < fx.flightDur) {
        const t = Math.max(0, Math.min(1, fx.elapsed / fx.flightDur));
        const arcFrac = 4 * t * (1 - t);
        const groundX = ((fx.fromX + (fx.toX - fx.fromX) * t) + 0.5) * S;
        const groundY = ((fx.fromY + (fx.toY - fx.fromY) * t) + 0.5) * S;
        const arcLift = arcFrac * S * (0.95 + Math.min(0.65, fx.dist * 0.14));
        const px = groundX;
        const py = groundY - S * 0.22 - arcLift;

        // Ground shadow ellipse beneath parabolic arc
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        ctx.beginPath();
        ctx.ellipse(groundX, groundY + 1.5, Math.max(0.8, 2.2 - arcFrac * 0.65), Math.max(0.4, 1.15 - arcFrac * 0.3), 0, 0, Math.PI * 2);
        ctx.fill();

        // Spinning, perspective-scaled tomato projectile
        const scale = 0.92 + arcFrac * 0.34;
        const angle = fx.spinDir * t * Math.PI * 3.2 + fx.spinPhase;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(angle);
        ctx.scale(scale, scale);
        ctx.fillStyle = '#7f1d1d';
        ctx.beginPath();
        ctx.arc(0, 0, 2.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fca5a5';
        ctx.fillRect(-1.0, -1.0, 1.1, 0.9);
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(-1.1, -3.1, 2.2, 1.2);
        ctx.restore();
      } else {
        const sx = (fx.toX + 0.5) * S;
        const sy = (fx.toY + 0.28) * S;
        if (!fx.splatted) {
          fx.splatted = true;
          for (let k = 0; k < 5; k++) {
            const ang = fx.spinPhase + k * 1.256637;
            const spd = 0.55 + (k % 3) * 0.28;
            spawnParticle(6, sx, sy, Math.cos(ang) * spd, Math.sin(ang) * spd - 0.55, 16 + (k & 1) * 5, k === 2 ? 1.5 : 1.9, k & 3);
          }
        }
        const splatT = Math.max(0, Math.min(1, (fx.elapsed - fx.flightDur) / fx.splatDur));
        const spread = 1 - (1 - splatT) * (1 - splatT);
        const dripY = splatT * 2.8;
        const radOff = 2.6 + spread * 2.8;
        ctx.globalAlpha = Math.max(0, 1 - splatT) * 0.90;
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(sx, sy + dripY * 0.35, 2.6 + spread * 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(sx - radOff - 0.9, sy + dripY * 0.25 - 0.9, 1.8, 1.8);
        ctx.fillRect(sx + radOff - 0.9, sy + dripY * 0.45 - 0.9, 1.8, 1.8);
        ctx.fillRect(sx - 1.2, sy - radOff * 0.72 + dripY * 0.15, 1.7, 1.7);
        ctx.fillRect(sx + 0.6, sy + radOff * 0.78 + dripY * 0.5, 1.7, 1.7);
        ctx.fillStyle = '#fca5a5';
        ctx.fillRect(sx - 2.2, sy - 1.4 + dripY * 0.3, 1.3, 1.3);
        ctx.fillRect(sx + 1.5, sy + 0.8 + dripY * 0.35, 1.2, 1.2);
        ctx.globalAlpha = 1.0;
      }
    }
  }

  function syncAnvilFxFromWorld(w) {
    if (!w || !w.anvilDrops) return;
    if (_seenAnvilWorldRef !== w) {
      clearAnvilFx();
      _seenAnvilWorldRef = w;
    }
    const count = Math.min(w.anvilDrops.length, MAX_ANVIL_FX);
    const nowTick = w.tickCount || 0;
    for (let i = 0; i < count; i++) {
      const ad = w.anvilDrops[i];
      if (!ad || !ad.active) {
        _seenAnvilTick[i] = -1;
        _seenAnvilVictim[i] = 0;
        continue;
      }
      const vicId = ad.victimId || 0;
      if (_seenAnvilTick[i] === ad.startTick && _seenAnvilVictim[i] === vicId) continue;
      _seenAnvilTick[i] = ad.startTick;
      _seenAnvilVictim[i] = vicId;
      const fx = spawnAnvilFx(ad.x, ad.y);
      const ageTicks = nowTick - ad.startTick;
      if (ageTicks > 3) {
        fx.elapsed = Math.min(fx.shadowDur + fx.dropDur + fx.lingerDur, (ageTicks - 3) * 0.08);
        if (fx.elapsed >= fx.shadowDur + fx.dropDur) fx.dustSpawned = true;
      }
    }
  }

  function clearSmiteFx() {
    for (let i = 0; i < MAX_SMITE_FX; i++) {
      smiteFx[i].active = false;
      _seenSmiteTick[i] = -1;
      _seenSmiteVictim[i] = 0;
    }
    smiteFxHead = 0;
  }

  function spawnSmiteFx(gx, gy) {
    const fx = smiteFx[smiteFxHead];
    smiteFxHead = (smiteFxHead + 1) % MAX_SMITE_FX;
    fx.active = true;
    fx.gx = gx;
    fx.gy = gy;
    fx.elapsed = 0;
    fx.boltDur = 0.45;
    fx.flashDur = 0.18;
    fx.sparksDone = false;
    return fx;
  }

  function syncSmiteFxFromWorld(w) {
    if (!w || !w.smiteStrikes) return;
    if (_seenSmiteWorldRef !== w) {
      clearSmiteFx();
      _seenSmiteWorldRef = w;
    }
    const count = Math.min(w.smiteStrikes.length, MAX_SMITE_FX);
    const nowTick = w.tickCount || 0;
    for (let i = 0; i < count; i++) {
      const sm = w.smiteStrikes[i];
      if (!sm || !sm.active) {
        _seenSmiteTick[i] = -1;
        _seenSmiteVictim[i] = 0;
        continue;
      }
      const vicId = sm.victimId || 0;
      if (_seenSmiteTick[i] === sm.startTick && _seenSmiteVictim[i] === vicId) continue;
      _seenSmiteTick[i] = sm.startTick;
      _seenSmiteVictim[i] = vicId;
      if (nowTick - sm.startTick <= 5) {
        spawnSmiteFx(sm.x, sm.y);
      }
    }
  }

  function drawScorchMarks(S) {
    const w = App.world;
    if (!w || !w.scorchMarks) return;
    const now = w.tickCount || 0;
    for (let i = 0; i < w.scorchMarks.length; i++) {
      const sc = w.scorchMarks[i];
      if (!sc || !sc.active || now >= sc.endTick) continue;
      const span = Math.max(1, sc.endTick - sc.startTick);
      const frac = Math.max(0, Math.min(1, (sc.endTick - now) / span));
      const cx = (sc.x + 0.5) * S;
      const cy = (sc.y + 0.58) * S;
      ctx.save();
      ctx.globalAlpha = frac * 0.72;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(cx, cy, S * 0.62, S * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#44403c';
      ctx.beginPath();
      ctx.ellipse(cx, cy, S * 0.36, S * 0.20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawDroppedCoins(S) {
    const w = App.world;
    if (!w || !w.droppedCoins || (w._activeDroppedCoinCount || 0) <= 0) return;
    const pulse = 0.5 + 0.5 * Math.sin(((typeof performance !== 'undefined' && performance.now) ? performance.now() : 0) * 0.008);
    for (let i = 0; i < w.droppedCoins.length; i++) {
      const c = w.droppedCoins[i];
      if (!c || !c.active) continue;
      const cx = (c.x + 0.5) * S;
      const cy = (c.y + 0.55) * S - pulse * 1.6;
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.26)';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5 + pulse * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a16207';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(cx - 1.0, cy - 1.2, 1.3, 1.1);
      ctx.restore();
    }
  }

  function drawPatrolSurgeOverlay(S) {
    const w = App.world;
    if (!w || !w.playerDecrees) return;
    const d = w.playerDecrees;
    if ((w.tickCount || 0) >= (d.patrolSurgeUntil || 0) || !w.inBounds(d.patrolSurgeX, d.patrolSurgeY)) return;
    const cx = (d.patrolSurgeX + 0.5) * S;
    const cy = (d.patrolSurgeY + 0.5) * S;
    const rad = (d.patrolSurgeRadius || 10) * S;
    const pulse = 0.5 + 0.5 * Math.sin(((typeof performance !== 'undefined' && performance.now) ? performance.now() : 0) * 0.004);
    ctx.save();
    ctx.strokeStyle = `rgba(96, 165, 250, ${0.32 + pulse * 0.28})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawSmiteStrikes(S, frameDt) {
    syncSmiteFxFromWorld(App.world);
    const dt = (typeof frameDt === 'number' && frameDt > 0) ? Math.min(0.05, frameDt) : (App.frameDt > 0 ? Math.min(0.05, App.frameDt) : (1 / 60));
    const camY = (App.camera && Number.isFinite(App.camera.y)) ? App.camera.y * S : 0;
    for (let i = 0; i < MAX_SMITE_FX; i++) {
      const fx = smiteFx[i];
      if (!fx || !fx.active) continue;
      fx.elapsed += dt;
      if (fx.elapsed >= fx.boltDur) {
        fx.active = false;
        continue;
      }
      const cx = (fx.gx + 0.5) * S;
      const gy = (fx.gy + 0.58) * S;
      if (!fx.sparksDone) {
        fx.sparksDone = true;
        for (let k = 0; k < 10; k++) {
          const ang = k * 0.6283185;
          const spd = 0.9 + (k % 3) * 0.45;
          spawnParticle(6, cx, gy, Math.cos(ang) * spd, Math.sin(ang) * spd - 0.8, 18 + (k & 3) * 3, 2.1, k & 3);
        }
      }
      const u = fx.elapsed / fx.boltDur;
      const topY = Math.min(camY - 24, gy - S * 18);
      const segs = 6;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - u);
      ctx.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? '#38bdf8' : '#ffffff';
        ctx.lineWidth = pass === 0 ? 5.5 : 2.2;
        ctx.beginPath();
        ctx.moveTo(cx - 4, topY);
        for (let si = 1; si < segs; si++) {
          const f = si / segs;
          const jitter = ((si & 1) ? 1 : -1) * (8 + (si % 3) * 3);
          ctx.lineTo(cx + jitter, topY + (gy - topY) * f);
        }
        ctx.lineTo(cx, gy);
        ctx.stroke();
      }
      // Expanding shock ring
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, gy, 8 + u * 28, 4 + u * 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Brief white viewport flash
      if (fx.elapsed < fx.flashDur && App.camera) {
        const fu = 1 - fx.elapsed / fx.flashDur;
        ctx.save();
        ctx.globalAlpha = fu * 0.55;
        ctx.fillStyle = '#f0f9ff';
        ctx.fillRect(App.camera.x * S - 8, App.camera.y * S - 8, App.camera.w * S + 16, App.camera.h * S + 16);
        ctx.restore();
      }
    }
  }

  // v2.9.0: Cohesive 3x3 roofed Tier 2 Industrial Quarter workshops + chimney smoke
  function drawIndustrialWorkshops(S) {
    const w = App.world;
    if (!w || !Array.isArray(w.industrialWorkshops) || w.industrialWorkshops.length === 0) return;
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.005);
    const frameMod = (App.frameCounter || 0) & 31;

    for (let i = 0; i < w.industrialWorkshops.length; i++) {
      const ws = w.industrialWorkshops[i];
      if (!ws) continue;
      const x = ws.x0 * S;
      const y = ws.y0 * S;
      const pw = (ws.w || 3) * S;
      const ph = (ws.h || 3) * S;

      ctx.save();
      // Subtle eave shadow along north/side footprint
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x + 2, y + 2, pw, ph * 0.72);

      if (ws.kind === 'smokehouse') {
        // Pitched slate-and-hardwood smokehouse roof + stone chimney + rising smoke
        ctx.fillStyle = '#3f2e24';
        ctx.fillRect(x, y, pw, ph * 0.62);
        ctx.fillStyle = '#5c4033';
        ctx.fillRect(x + 1, y + 1, pw - 2, ph * 0.30);
        ctx.fillStyle = '#2c201a';
        ctx.fillRect(x, y + ph * 0.30, pw, 2);
        // Stone ridge trim & chimney stack
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x + pw * 0.62, y - 3, S * 0.65, S * 0.85);
        ctx.fillStyle = '#334155';
        ctx.fillRect(x + pw * 0.62 + 1, y - 2, S * 0.65 - 2, 3);
        // Warm glowing firebox doorway
        ctx.fillStyle = `rgba(251, 146, 60, ${0.42 + pulse * 0.25})`;
        ctx.fillRect(x + S * 1.15, y + ph * 0.62 - 2, S * 0.7, S * 0.45);
        if (frameMod === ((i * 7) & 31)) {
          spawnParticle(0, x + pw * 0.62 + S * 0.32, y - 3, 0.14, -0.42, 48, 3.2, 0);
        }
      } else if (ws.kind === 'storehouse') {
        // Timber-and-granite warehouse roof with exterior crates
        ctx.fillStyle = '#475569';
        ctx.fillRect(x, y, pw, ph * 0.66);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x + 1, y + 1, pw - 2, ph * 0.32);
        ctx.fillStyle = '#4a2b18';
        ctx.fillRect(x, y + ph * 0.31, pw, 2);
        ctx.fillRect(x + pw * 0.5 - 1, y, 2, ph * 0.66);
        // Exterior stacked wooden crates along south eaves
        ctx.fillStyle = '#92400e';
        ctx.fillRect(x + 2, y + ph * 0.66, S * 0.55, S * 0.50);
        ctx.fillRect(x + pw - S * 0.62, y + ph * 0.66, S * 0.55, S * 0.50);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(x + 3, y + ph * 0.66 + 1, S * 0.55 - 2, 2);
        ctx.fillRect(x + pw - S * 0.62 + 1, y + ph * 0.66 + 1, S * 0.55 - 2, 2);
      } else if (ws.kind === 'foundry') {
        // Granite furnace hood, pulsing fiery orange glow & timber awning
        ctx.fillStyle = '#334155';
        ctx.fillRect(x, y, pw, ph * 0.64);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x + 1, y + 1, pw - 2, ph * 0.28);
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(x + S * 0.2, y + ph * 0.60, pw - S * 0.4, 3);
        ctx.fillStyle = `rgba(249, 115, 22, ${0.58 + pulse * 0.30})`;
        ctx.beginPath();
        ctx.arc(x + pw * 0.5, y + ph * 0.52, S * 0.42 + pulse * 1.5, 0, Math.PI * 2);
        ctx.fill();
        if (frameMod === ((i * 11 + 5) & 31)) {
          spawnParticle(0, x + pw * 0.5, y + 1, 0.08, -0.5, 42, 2.8, 0);
        }
      } else if (ws.kind === 'masons_yard') {
        // Open timber-truss sawmill roof over hardwood beams & granite blocks
        ctx.fillStyle = '#57361f';
        ctx.fillRect(x, y, pw, ph * 0.46);
        ctx.fillStyle = '#784828';
        ctx.fillRect(x + 1, y + 1, pw - 2, ph * 0.20);
        // Stacked dressed granite ashlar blocks (east) & hardwood timbers (west)
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x + pw - S * 0.85, y + ph * 0.56, S * 0.72, S * 0.55);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(x + pw - S * 0.80, y + ph * 0.56 + 1, S * 0.62, 2);
        ctx.fillStyle = '#4a2b18';
        ctx.fillRect(x + 2, y + ph * 0.58, S * 0.78, S * 0.48);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(x + 3, y + ph * 0.58 + 1, S * 0.72, 2);
      }

      // Crisp 1px slate roof outline
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, ph * 0.62);
      ctx.restore();
    }
  }

  function drawAnvilDrops(S, frameDt) {
    syncAnvilFxFromWorld(App.world);
    const dt = (typeof frameDt === 'number' && frameDt > 0) ? Math.min(0.05, frameDt) : (App.frameDt > 0 ? Math.min(0.05, App.frameDt) : (1 / 60));
    for (let i = 0; i < MAX_ANVIL_FX; i++) {
      const fx = anvilFx[i];
      if (!fx || !fx.active) continue;
      fx.elapsed += dt;
      const totalDur = fx.shadowDur + fx.dropDur + fx.lingerDur;
      if (fx.elapsed >= totalDur) {
        fx.active = false;
        continue;
      }
      const cx = (fx.gx + 0.5) * S;
      const gy = (fx.gy + 0.72) * S;
      const impactT = fx.shadowDur + fx.dropDur;
      let fadeAlpha = 1;
      if (fx.elapsed > impactT) {
        const lu = Math.max(0, Math.min(1, (fx.elapsed - impactT) / fx.lingerDur));
        fadeAlpha = lu > 0.6 ? Math.max(0, 1 - (lu - 0.6) / 0.4) : 1;
      }

      // Expanding ground shadow + subtle chalk X
      const su = fx.elapsed < fx.shadowDur ? (fx.elapsed / fx.shadowDur) : 1;
      ctx.save();
      ctx.globalAlpha = fadeAlpha;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - 4.5, gy - 2.2); ctx.lineTo(cx + 4.5, gy + 2.2);
      ctx.moveTo(cx - 4.5, gy + 2.2); ctx.lineTo(cx + 4.5, gy - 2.2);
      ctx.stroke();

      ctx.fillStyle = `rgba(9, 13, 22, ${0.26 + su * 0.38})`;
      ctx.beginPath();
      ctx.ellipse(cx, gy, 2.5 + su * 5.0, 1.2 + su * 1.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Falling or resting crisp 16x16 iron anvil (drops from ~64px above)
      if (fx.elapsed >= fx.shadowDur) {
        let anvilFootY = gy;
        if (fx.elapsed < impactT) {
          const du = Math.max(0, Math.min(1, (fx.elapsed - fx.shadowDur) / fx.dropDur));
          anvilFootY = gy - (1 - du * du) * 64;
        } else {
          if (!fx.dustSpawned) {
            fx.dustSpawned = true;
            for (let k = 0; k < 6; k++) {
              const ang = (k / 6) * Math.PI * 2;
              const spd = 0.5 + (k & 1) * 0.35;
              spawnParticle(1, cx + Math.cos(ang) * 2, gy - 1, Math.cos(ang) * spd, -0.35 - (k % 3) * 0.15, 22, 2.1, 0);
            }
          }
          const puffT = Math.max(0, Math.min(1, (fx.elapsed - impactT) / 0.35));
          if (puffT < 1) {
            ctx.fillStyle = `rgba(226, 232, 240, ${(1 - puffT) * 0.7})`;
            const spread = 4 + puffT * 9;
            ctx.beginPath();
            ctx.arc(cx - spread, gy - 1, 2.8 - puffT * 1.2, 0, Math.PI * 2);
            ctx.arc(cx + spread, gy - 1, 2.8 - puffT * 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        const ax = cx;
        const ay = anvilFootY;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(ax - 7, ay - 10, 14, 4);
        ctx.fillRect(ax - 4, ay - 6, 8, 3);
        ctx.fillRect(ax - 6, ay - 3, 12, 3);
        ctx.fillStyle = '#475569';
        ctx.fillRect(ax - 6, ay - 9, 12, 2);
        ctx.fillRect(ax - 3, ay - 6, 6, 3);
        ctx.fillRect(ax - 5, ay - 2, 10, 2);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(ax - 6, ay - 9, 10, 1);
      }
      ctx.restore();
    }
  }

  function drawParticipantOverlay(kind, tx, ty, ignorePropId, S) {
    const w = App.world;
    if (!w) return;
    if (kind === 'archery_butt') {
      const laneOk = w.isArcheryLaneTileClear ? w.isArcheryLaneTileClear(tx, ty + 2, ignorePropId) : true;
      const stanceOk = w.isArcheryStanceTileClear ? w.isArcheryStanceTileClear(tx, ty + 3, ignorePropId) : true;
      // Flight lane cell (tx, ty + 2)
      ctx.fillStyle = laneOk ? 'rgba(56, 189, 248, 0.20)' : 'rgba(239, 68, 68, 0.34)';
      ctx.strokeStyle = laneOk ? 'rgba(56, 189, 248, 0.80)' : '#f87171';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 2]);
      ctx.fillRect(tx * S + 1, (ty + 2) * S + 1, S - 2, S - 2);
      ctx.strokeRect(tx * S + 1, (ty + 2) * S + 1, S - 2, S - 2);
      // Shooter stance cell (tx, ty + 3)
      ctx.fillStyle = stanceOk ? 'rgba(16, 185, 129, 0.26)' : 'rgba(239, 68, 68, 0.38)';
      ctx.strokeStyle = stanceOk ? '#34d399' : '#f87171';
      ctx.fillRect(tx * S + 1, (ty + 3) * S + 1, S - 2, S - 2);
      ctx.strokeRect(tx * S + 1, (ty + 3) * S + 1, S - 2, S - 2);
      ctx.setLineDash([]);
      // Trajectory line from shooter stance north into target butt
      const cx = (tx + 0.5) * S;
      const sy = (ty + 3.45) * S;
      const ey = (ty + 0.5) * S;
      ctx.strokeStyle = (laneOk && stanceOk) ? 'rgba(253, 224, 71, 0.82)' : 'rgba(248, 113, 113, 0.78)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, sy);
      ctx.lineTo(cx, ey);
      ctx.stroke();
      ctx.setLineDash([]);
      // Arrowhead pointing into target butt
      ctx.beginPath();
      ctx.moveTo(cx, ey - 1.5);
      ctx.lineTo(cx - 3, ey + 3);
      ctx.lineTo(cx + 3, ey + 3);
      ctx.closePath();
      ctx.fillStyle = (laneOk && stanceOk) ? '#fde047' : '#f87171';
      ctx.fill();
      if (stanceOk) {
        // Archer stance ring
        ctx.beginPath();
        ctx.arc(cx, (ty + 3.5) * S, S * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = '#34d399';
        ctx.fill();
        ctx.strokeStyle = '#064e3b';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        // Blocked X mark
        ctx.strokeStyle = '#fecaca';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(tx * S + 4, (ty + 3) * S + 4);
        ctx.lineTo((tx + 1) * S - 4, (ty + 4) * S - 4);
        ctx.moveTo((tx + 1) * S - 4, (ty + 3) * S + 4);
        ctx.lineTo(tx * S + 4, (ty + 4) * S - 4);
        ctx.stroke();
      }
    } else if (kind === 'bard_stage') {
      // Front-facing chevron on south edge of 2x1 stage
      const midX = (tx + 1) * S;
      const edgeY = (ty + 1) * S;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(midX, edgeY + 2.5);
      ctx.lineTo(midX - 3.5, edgeY - 2.0);
      ctx.lineTo(midX + 3.5, edgeY - 2.0);
      ctx.closePath();
      ctx.fill();
      // Primary front audience spots (tx, ty+1) and (tx+1, ty+1)
      ctx.setLineDash([3, 2]);
      ctx.lineWidth = 1.25;
      for (let fx = tx; fx <= tx + 1; fx++) {
        const fOk = w.isTileWalkableForParticipant ? w.isTileWalkableForParticipant(fx, ty + 1, ignorePropId, false) : true;
        ctx.fillStyle = fOk ? 'rgba(56, 189, 248, 0.20)' : 'rgba(239, 68, 68, 0.30)';
        ctx.strokeStyle = fOk ? 'rgba(56, 189, 248, 0.78)' : '#f87171';
        ctx.fillRect(fx * S + 1, (ty + 1) * S + 1, S - 2, S - 2);
        ctx.strokeRect(fx * S + 1, (ty + 1) * S + 1, S - 2, S - 2);
        if (fOk) {
          ctx.beginPath();
          ctx.arc((fx + 0.5) * S, (ty + 1.5) * S, S * 0.14, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
          ctx.fill();
        }
      }
      // Subtle informational flanking audience tiles (tx-1, ty+1) and (tx+2, ty+1)
      const flankXs = [tx - 1, tx + 2];
      for (let fi = 0; fi < 2; fi++) {
        const fx = flankXs[fi];
        const fOk = w.isTileWalkableForParticipant ? w.isTileWalkableForParticipant(fx, ty + 1, ignorePropId, false) : false;
        if (!fOk) continue;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
        ctx.strokeRect(fx * S + 2, (ty + 1) * S + 2, S - 4, S - 4);
      }
      ctx.setLineDash([]);
    } else if (kind === 'dice_table') {
      const isTav = Boolean(w.isInsideTavern && w.isInsideTavern(tx, ty));
      const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
      for (let i = 0; i < 4; i++) {
        const nx = tx + dirs[i][0];
        const ny = ty + dirs[i][1];
        const sOk = w.isTileWalkableForParticipant ? w.isTileWalkableForParticipant(nx, ny, ignorePropId, isTav) : true;
        const cx = (nx + 0.5) * S;
        const cy = (ny + 0.5) * S;
        if (sOk) {
          ctx.beginPath();
          ctx.arc(cx, cy, S * 0.16, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(52, 211, 153, 0.78)';
          ctx.fill();
          ctx.strokeStyle = '#064e3b';
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.72)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(cx - 2.5, cy - 2.5);
          ctx.lineTo(cx + 2.5, cy + 2.5);
          ctx.moveTo(cx + 2.5, cy - 2.5);
          ctx.lineTo(cx - 2.5, cy + 2.5);
          ctx.stroke();
        }
      }
    }
  }

  let _zoneOverlayCanvas = null;
  let _zoneOverlayCtx = null;
  let _zoneOverlayWorldRef = null;

  function bakeZoneOverlayCache(w, S) {
    const ZMETA = Sim.ZONE_META;
    if (!ZMETA || typeof document === 'undefined' || !document.createElement) return false;
    const cw = w.w * S;
    const ch = w.h * S;
    if (!_zoneOverlayCanvas || _zoneOverlayCanvas.width !== cw || _zoneOverlayCanvas.height !== ch) {
      _zoneOverlayCanvas = document.createElement('canvas');
      _zoneOverlayCanvas.width = cw;
      _zoneOverlayCanvas.height = ch;
      _zoneOverlayCtx = _zoneOverlayCanvas.getContext('2d');
    }
    const zctx = _zoneOverlayCtx;
    if (!zctx) return false;
    zctx.clearRect(0, 0, cw, ch);
    if (w._zonedTileCount > 0 || w._clearTileCount > 0) {
      const W = w.w;
      const H = w.h;
      const zGrid = w.zoneGrid;
      const cGrid = w.clearGrid;
      for (let y = 0; y < H; y++) {
        const rOff = y * W;
        const py = y * S;
        for (let x = 0; x < W; x++) {
          const idx = rOff + x;
          const z = zGrid[idx];
          const px = x * S;
          if (z > 0 && ZMETA[z]) {
            const zm = ZMETA[z];
            zctx.fillStyle = zm.fill;
            zctx.fillRect(px, py, S, S);
            zctx.fillStyle = zm.border;
            if (y === 0 || zGrid[idx - W] !== z) zctx.fillRect(px, py, S, 1.5);
            if (y === H - 1 || zGrid[idx + W] !== z) zctx.fillRect(px, py + S - 1.5, S, 1.5);
            if (x === 0 || zGrid[idx - 1] !== z) zctx.fillRect(px, py, 1.5, S);
            if (x === W - 1 || zGrid[idx + 1] !== z) zctx.fillRect(px + S - 1.5, py, 1.5, S);
          }
          if (cGrid[idx] === 1) {
            zctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
            zctx.fillRect(px, py, S, S);
            zctx.strokeStyle = 'rgba(252, 165, 165, 0.85)';
            zctx.lineWidth = 1;
            zctx.beginPath();
            zctx.moveTo(px + 2, py + S - 2);
            zctx.lineTo(px + S - 2, py + 2);
            zctx.moveTo(px + 2, py + 2);
            zctx.lineTo(px + S - 2, py + S - 2);
            zctx.stroke();
          }
        }
      }
    }
    w._zoneOverlayDirty = false;
    _zoneOverlayWorldRef = w;
    return true;
  }

  function drawDistrictZonesOverlay(S) {
    const w = App.world;
    if (!w || !w.zoneGrid || !w.clearGrid) return;
    const activeTool = App.zoningTool || '';
    const planningOpen = Boolean(App.zoningBarOpen || activeTool);
    const peekOn = Boolean(App.showZoneOverlay);
    const showOverlay = planningOpen || peekOn;
    if (!showOverlay) return;

    const ZMETA = Sim.ZONE_META;
    if (!ZMETA) return;
    const W = w.w;
    const H = w.h;

    if (w._zonedTileCount > 0 || w._clearTileCount > 0) {
      if (w._zoneOverlayDirty || _zoneOverlayWorldRef !== w) {
        bakeZoneOverlayCache(w, S);
      }
      if (_zoneOverlayCanvas) {
        if (!planningOpen && peekOn) {
          ctx.globalAlpha = 0.62;
          ctx.drawImage(_zoneOverlayCanvas, 0, 0);
          ctx.globalAlpha = 1.0;
        } else {
          ctx.drawImage(_zoneOverlayCanvas, 0, 0);
        }
      }
    }

    const zd = App.zoneDrag;
    if (zd && zd.active) {
      const x0 = Math.max(0, Math.min(zd.startX, zd.curX));
      const x1 = Math.min(W - 1, Math.max(zd.startX, zd.curX));
      const y0 = Math.max(0, Math.min(zd.startY, zd.curY));
      const y1 = Math.min(H - 1, Math.max(zd.startY, zd.curY));
      const wTiles = x1 - x0 + 1;
      const hTiles = y1 - y0 + 1;
      const isRightErase = Boolean(zd.eraseActive || (typeof zd.mode === 'string' && zd.mode.indexOf('erase_only:') === 0));
      let stroke = '#e2e8f0';
      let fill = 'rgba(226, 232, 240, 0.16)';
      if (isRightErase) {
        stroke = '#fb7185';
        fill = 'rgba(244, 63, 94, 0.22)';
      } else if (zd.mode === 'clear') {
        stroke = '#f87171';
        fill = 'rgba(239, 68, 68, 0.24)';
      } else if (zd.mode === 'erase') {
        stroke = '#cbd5e1';
        fill = 'rgba(148, 163, 184, 0.20)';
      } else {
        const zId = Number(zd.mode);
        if (ZMETA[zId]) {
          stroke = ZMETA[zId].border;
          fill = ZMETA[zId].fill;
        }
      }
      const rx = x0 * S;
      const ry = y0 * S;
      const rw = wTiles * S;
      const rh = hTiles * S;
      ctx.save();
      ctx.fillStyle = fill;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
      ctx.setLineDash([]);
      const label = isRightErase ? `${wTiles}\u00d7${hTiles} Trim` : `${wTiles}\u00d7${hTiles}`;
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 10;
      const th = 16;
      const curPx = zd.curX * S + S + 6;
      const curPy = zd.curY * S + S + 6;
      const lx = Math.max(2, Math.min(W * S - tw - 2, curPx));
      const ly = Math.max(2, Math.min(H * S - th - 2, curPy));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      ctx.fillRect(lx, ly, tw, th);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 0.5, ly + 0.5, tw - 1, th - 1);
      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(label, lx + tw * 0.5, ly + th * 0.5 + 0.5);
      ctx.restore();
    } else if (activeTool && App.hoverX >= 0 && App.hoverY >= 0 && w.inBounds(App.hoverX, App.hoverY)) {
      const x0 = App.hoverX;
      const y0 = App.hoverY;
      let stroke = '#e2e8f0';
      let fill = 'rgba(226, 232, 240, 0.14)';
      if (activeTool === 'clear') {
        stroke = '#f87171';
        fill = 'rgba(239, 68, 68, 0.20)';
      } else if (activeTool === 'erase') {
        stroke = '#cbd5e1';
        fill = 'rgba(148, 163, 184, 0.16)';
      } else {
        const zId = Number(activeTool);
        if (ZMETA[zId]) {
          stroke = ZMETA[zId].border;
          fill = ZMETA[zId].fill;
        }
      }
      ctx.save();
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 2]);
      ctx.fillRect(x0 * S, y0 * S, S, S);
      ctx.strokeRect(x0 * S + 0.5, y0 * S + 0.5, S - 1, S - 1);
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  function drawZoneFlashes(S) {
    if (!zoneFlashes || !ctx) return;
    const now = (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
      ? performance.now() : Date.now();
    for (let i = 0; i < MAX_ZONE_FLASHES; i++) {
      const f = zoneFlashes[i];
      if (!f.active) continue;
      const elapsed = now - f.startMs;
      if (elapsed >= f.durationMs) {
        f.active = false;
        continue;
      }
      const t = Math.max(0, Math.min(1, elapsed / f.durationMs));
      const inv = 1 - t;
      const rx = f.x0 * S;
      const ry = f.y0 * S;
      const rw = (f.x1 - f.x0 + 1) * S;
      const rh = (f.y1 - f.y0 + 1) * S;
      ctx.save();
      if (f.isErase) {
        ctx.globalAlpha = inv * 0.42;
        ctx.fillStyle = 'rgba(244, 63, 94, 0.34)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.globalAlpha = inv * 0.92;
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
        ctx.setLineDash([]);
      } else {
        const expand = t * 5;
        ctx.globalAlpha = inv * inv * 0.55;
        ctx.fillStyle = f.fill;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.globalAlpha = inv * 0.95;
        ctx.strokeStyle = f.border;
        ctx.lineWidth = Math.max(0.8, 2.5 - t);
        ctx.strokeRect(rx - expand + 0.5, ry - expand + 0.5, rw + expand * 2 - 1, rh + expand * 2 - 1);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
      }
      ctx.restore();
    }
  }

  function drawFloatingLabels(S) {
    if (!floatLabels || !ctx) return;
    const now = (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
      ? performance.now() : Date.now();
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (let i = 0; i < MAX_FLOAT_LABELS; i++) {
      const f = floatLabels[i];
      if (!f.active) continue;
      const elapsed = now - f.startMs;
      if (elapsed >= f.durationMs) {
        f.active = false;
        continue;
      }
      const t = Math.max(0, Math.min(1, elapsed / f.durationMs));
      const inv = 1 - t;
      const easeOut = 1 - inv * inv;
      const risePx = easeOut * 22;
      const fadeIn = t < 0.12 ? (t / 0.12) : 1;
      const fadeOut = t > 0.65 ? Math.max(0, (1 - t) / 0.35) : 1;
      const alpha = fadeIn * fadeOut;
      if (!f.boxW) {
        f.boxW = ctx.measureText(f.text).width + 12;
      }
      const bw = f.boxW;
      const bh = 18;
      const cx = f.gx * S;
      const cy = f.gy * S - risePx;
      const bx = cx - bw * 0.5;
      const by = cy - bh * 0.5;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha * 0.94);
      ctx.fillStyle = '#1c1406';
      ctx.strokeStyle = f.stroke;
      ctx.lineWidth = 1.25;
      drawRoundedRect(bx, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, cx, cy + 0.5);
      ctx.restore();
    }
    ctx.textAlign = 'left';
  }

  function drawPlacementGhost(S) {
    const tool = App.placementTool;
    if (!tool || !App.world || App.hoverX < 0 || App.hoverY < 0) return;
    const tx = App.hoverX;
    const ty = App.hoverY;
    if (tool === 'move') {
      const mProp = (App.movingPropId > 0 && App.world.getPlayerPropById) ? App.world.getPlayerPropById(App.movingPropId) : null;
      const drawGhostPill = (txt, lx, ly, tone) => {
        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        const lw = ctx.measureText(txt).width + 10;
        const py = Math.max(10, ly);
        ctx.fillStyle = tone === 'err' ? 'rgba(69, 10, 10, 0.92)' : (tone === 'ok' ? 'rgba(6, 78, 59, 0.92)' : 'rgba(69, 26, 3, 0.92)');
        ctx.strokeStyle = tone === 'err' ? '#ef4444' : (tone === 'ok' ? '#34d399' : '#f59e0b');
        ctx.lineWidth = 1;
        ctx.fillRect(lx - lw * 0.5, py - 8, lw, 16);
        ctx.strokeRect(lx - lw * 0.5, py - 8, lw, 16);
        ctx.fillStyle = tone === 'err' ? '#fecaca' : (tone === 'ok' ? '#d1fae5' : '#fde68a');
        ctx.fillText(txt, lx, py + 0.5);
      };
      ctx.save();
      if (!mProp) {
        const hoverProp = App.world.getPlayerPropAt ? App.world.getPlayerPropAt(tx, ty) : null;
        if (hoverProp) {
          const blk = App.world.getPlayerPropMoveBlockReason ? App.world.getPlayerPropMoveBlockReason(hoverProp, App.npcs) : '';
          ctx.fillStyle = blk ? 'rgba(239, 68, 68, 0.28)' : 'rgba(56, 189, 248, 0.26)';
          ctx.strokeStyle = blk ? '#ef4444' : '#38bdf8';
          ctx.lineWidth = 2;
          ctx.fillRect(hoverProp.x0 * S, hoverProp.y0 * S, hoverProp.w * S, hoverProp.h * S);
          ctx.strokeRect(hoverProp.x0 * S + 1, hoverProp.y0 * S + 1, hoverProp.w * S - 2, hoverProp.h * S - 2);
          drawGhostPill(blk || `Move ${hoverProp.name} (Free)`, (hoverProp.x0 + hoverProp.w * 0.5) * S, hoverProp.y0 * S - 10, blk ? 'err' : 'ok');
        } else {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.5;
          ctx.strokeRect(tx * S + 1, ty * S + 1, S - 2, S - 2);
          ctx.setLineDash([]);
        }
        ctx.restore();
        return;
      }
      // Source prop softly highlighted while moving (non-destructive until placed!)
      ctx.fillStyle = 'rgba(56, 189, 248, 0.20)';
      ctx.strokeStyle = '#38bdf8';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.8;
      ctx.fillRect(mProp.x0 * S, mProp.y0 * S, mProp.w * S, mProp.h * S);
      ctx.strokeRect(mProp.x0 * S + 1, mProp.y0 * S + 1, mProp.w * S - 2, mProp.h * S - 2);
      ctx.setLineDash([]);

      const mDef = App.world.getPlaceableDef ? App.world.getPlaceableDef(mProp.kind) : null;
      const mRad = (mDef && mDef.funRadius) || mProp.funRadius || 0;
      const blkReason = App.world.getRelocateBlockReason ? App.world.getRelocateBlockReason(mProp, tx, ty, App.npcs) : '';
      const ok = blkReason === '';
      if (mRad > 0) {
        const cx = (tx + mProp.w * 0.5) * S;
        const cy = (ty + mProp.h * 0.5) * S;
        ctx.strokeStyle = ok ? 'rgba(52, 211, 153, 0.42)' : 'rgba(248, 113, 113, 0.32)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(cx, cy, (mRad + 1) * S, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = ok ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.38)';
      ctx.strokeStyle = ok ? '#34d399' : '#f87171';
      ctx.lineWidth = 2;
      ctx.fillRect(tx * S, ty * S, mProp.w * S, mProp.h * S);
      ctx.strokeRect(tx * S + 1, ty * S + 1, mProp.w * S - 2, mProp.h * S - 2);
      if (mProp.kind === 'decor_fence') {
        const fMask = getTimberFenceMask(App.world, tx, ty, mProp.x0, mProp.y0);
        ctx.globalAlpha = ok ? 0.90 : 0.45;
        blitPropSprite(ctx, FENCE_SPRITE_KEYS[fMask], tx * S, ty * S, S);
        ctx.globalAlpha = 1.0;
      }
      drawParticipantOverlay(mProp.kind, tx, ty, mProp.id, S);
      let label = ok ? 'Free Move' : blkReason;
      let tone = ok ? 'ok' : 'err';
      if (ok && mDef && mDef.funAura > 0 && App.world.playerProps) {
        const gcx = tx + (mProp.w >> 1);
        const gcy = ty + (mProp.h >> 1);
        let sameNearby = 0;
        for (let i = 0; i < App.world.playerProps.length; i++) {
          const o = App.world.playerProps[i];
          if (!o || o.id === mProp.id || o.kind !== mProp.kind) continue;
          const ocx = o.x0 + (o.w >> 1);
          const ocy = o.y0 + (o.h >> 1);
          if (Math.max(Math.abs(gcx - ocx), Math.abs(gcy - ocy)) <= 6) sameNearby++;
        }
        if (sameNearby === 1) { label = '35% Aura \u2014 same nearby'; tone = 'warn'; }
        else if (sameNearby >= 2) { label = '0% Aura \u2014 2+ nearby'; tone = 'warn'; }
      }
      drawGhostPill(label, (tx + mProp.w * 0.5) * S, ty * S - 10, tone);
      ctx.restore();
      return;
    }
    if (tool === 'demolish') {
      const prop = App.world.getPlayerPropAt ? App.world.getPlayerPropAt(tx, ty) : null;
      ctx.save();
      if (prop) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.fillRect(prop.x0 * S, prop.y0 * S, prop.w * S, prop.h * S);
        ctx.strokeRect(prop.x0 * S + 1, prop.y0 * S + 1, prop.w * S - 2, prop.h * S - 2);
      } else {
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(tx * S + 1, ty * S + 1, S - 2, S - 2);
      }
      ctx.restore();
      return;
    }
    const def = App.world.getPlaceableDef ? App.world.getPlaceableDef(tool) : null;
    if (!def) return;
    const blockReason = App.world.getPlaceableBlockReason ? App.world.getPlaceableBlockReason(tool, tx, ty, App.npcs) : '';
    const ok = App.world.getPlaceableBlockReason
      ? (blockReason === '')
      : (App.world.canPlacePlayerProp ? App.world.canPlacePlayerProp(tool, tx, ty, App.npcs) : false);
    ctx.save();
    if (def.funRadius > 0) {
      const cx = (tx + def.w * 0.5) * S;
      const cy = (ty + def.h * 0.5) * S;
      ctx.strokeStyle = ok ? 'rgba(52, 211, 153, 0.42)' : 'rgba(248, 113, 113, 0.32)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, (def.funRadius + 1) * S, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = ok ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.38)';
    ctx.strokeStyle = ok ? '#34d399' : '#f87171';
    ctx.lineWidth = 2;
    ctx.fillRect(tx * S, ty * S, def.w * S, def.h * S);
    ctx.strokeRect(tx * S + 1, ty * S + 1, def.w * S - 2, def.h * S - 2);
    if (tool === 'decor_fence') {
      const fMask = getTimberFenceMask(App.world, tx, ty);
      ctx.globalAlpha = ok ? 0.90 : 0.45;
      blitPropSprite(ctx, FENCE_SPRITE_KEYS[fMask], tx * S, ty * S, S);
      ctx.globalAlpha = 1.0;
    }
    drawParticipantOverlay(tool, tx, ty, 0, S);
    let label = '';
    let labelTone = 'err';
    if (!ok) {
      label = blockReason || 'Blocked';
    } else if (def.funAura > 0 && App.world.playerProps) {
      const gcx = tx + (def.w >> 1);
      const gcy = ty + (def.h >> 1);
      let sameNearby = 0;
      for (let i = 0; i < App.world.playerProps.length; i++) {
        const o = App.world.playerProps[i];
        if (!o || o.kind !== tool) continue;
        const ocx = o.x0 + (o.w >> 1);
        const ocy = o.y0 + (o.h >> 1);
        if (Math.max(Math.abs(gcx - ocx), Math.abs(gcy - ocy)) <= 6) sameNearby++;
      }
      if (sameNearby === 1) { label = '35% Aura \u2014 same nearby'; labelTone = 'warn'; }
      else if (sameNearby >= 2) { label = '0% Aura \u2014 2+ nearby'; labelTone = 'warn'; }
    }
    if (label) {
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      const lw = ctx.measureText(label).width + 10;
      const lx = (tx + def.w * 0.5) * S;
      const ly = Math.max(10, ty * S - 10);
      ctx.fillStyle = labelTone === 'err' ? 'rgba(69, 10, 10, 0.92)' : 'rgba(69, 26, 3, 0.92)';
      ctx.strokeStyle = labelTone === 'err' ? '#ef4444' : '#f59e0b';
      ctx.lineWidth = 1;
      ctx.fillRect(lx - lw * 0.5, ly - 8, lw, 16);
      ctx.strokeRect(lx - lw * 0.5, ly - 8, lw, 16);
      ctx.fillStyle = labelTone === 'err' ? '#fecaca' : '#fde68a';
      ctx.fillText(label, lx, ly + 0.5);
    }
    ctx.restore();
  }

  function drawBubbles(S) {
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';

    const borderColors = {
      thought: '#475569',
      danger:  '#ef4444',
      eureka:  '#f59e0b',
      social:  '#38bdf8'
    };

    let ambientCount = 0;

    for (let i = 0; i < App.npcs.length; i++) {
      const npc = App.npcs[i];
      if (!npc.alive || npc.isOffMap || npc.inLodging || npc.isCommonfolk || !npc.bubble) continue;
      const b = npc.bubble;

      if (App.simSpeed > 0) b.frames--;
      if (b.frames <= 0) {
        npc.bubble = null;
        continue;
      }

      if (!b.priority && App.selectedNpc !== npc) {
        ambientCount++;
        if (ambientCount > 3) continue;
      }

      const label = `${npc.name}: ${b.text}`;
      const padX = 7;
      if (!b.boxW) {
        b.boxW = ctx.measureText(label).width + padX * 2;
      }

      const alpha = Math.min(1, b.frames / 30);
      const cx = npc.rx * S + S / 2;
      const cy = npc.ry * S;
      const boxW = b.boxW;
      const boxH = 20;

      const hasNameplate = (npc.id === App.selectedNpcId) || (App.world && App.world.isPinned && App.world.isPinned(npc.id));
      const camZ = App.camera;
      const vMinX = (camZ && camZ.zoom > 1.0001) ? camZ.x * S : 0;
      const vMaxX = (camZ && camZ.zoom > 1.0001) ? (camZ.x + camZ.w) * S : canvas.width;
      const vMinY = (camZ && camZ.zoom > 1.0001) ? camZ.y * S : 0;
      const bx = Math.max(vMinX + 4, Math.min(vMaxX - boxW - 4, cx - boxW / 2));
      const by = Math.max(vMinY + 4, cy - boxH - (hasNameplate ? 25 : 7));

      ctx.globalAlpha = alpha * 0.94;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = borderColors[b.tone] || borderColors.thought;
      ctx.lineWidth = b.priority ? 1.5 : 1;
      drawRoundedRect(bx, by, boxW, boxH, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = b.tone === 'danger' ? '#fecaca' : (b.tone === 'eureka' ? '#fde68a' : '#f1f5f9');
      ctx.fillText(label, bx + padX, by + boxH / 2);
      ctx.globalAlpha = 1.0;
    }
  }

    Sim.Renderer = {
      spawnDeathMarker,
      clearDeathMarkers,
      spawnEurekaRing,
      clearEurekaRings,
      spawnChroniclePing,
      clearPings,
      spawnParticle,
      clearParticles,
      spawnPlacementBurst,
      spawnFloatingLabel,
      clearFloatingLabels,
      spawnZoneFlash,
      clearZoneFlashes,
      drawDistrictZonesOverlay,
      drawZoneFlashes,
      drawFloatingLabels,
      drawPlacementGhost,
      getTimberFenceMask,
      FENCE_SPRITE_KEYS,
      isBedchamberRugTile,
      getRugNeighborMask,
      drawSeamlessBedchamberRug,
      isPrivateResidentialEstate,
      collectEstateDollhouseSignals,
      findEstateDiningTableTile,
      isDiningTableTile,
      drawInteriorDiningTable,
      findRoomNorthWallRackTile,
      drawNorthWallRack,
      getWoodpileTier,
      findEstateWoodpileTile,
      drawYardWoodpile,
      findEstateHoarderCornerTile,
      drawHoarderCornerCluster,
      drawGreenThumbFlowerbox,
      drawParanoidWallDetails,
      bakeEstateDollhouseDetails,
      bakeAmbientClutterLayer,
      ensurePropSprites,
      _rugPalette: { outer: BEDCHAMBER_RUG_OUTER, inner: BEDCHAMBER_RUG_INNER, trim: BEDCHAMBER_RUG_TRIM },
      _floatLabelsPool: floatLabels,
      _zoneFlashesPool: zoneFlashes,
      clearTomatoFx,
      drawTomatoThrows,
      _tomatoFxPool: tomatoFx,
      clearAnvilFx,
      spawnAnvilFx,
      drawAnvilDrops,
      clearSmiteFx,
      spawnSmiteFx,
      drawSmiteStrikes,
      drawScorchMarks,
      drawDroppedCoins,
      drawPatrolSurgeOverlay,
      drawIndustrialWorkshops,
      drawMarketDay,
      _anvilFxPool: anvilFx,
      _smiteFxPool: smiteFx,
      drawRoundedRect,
      isHorizontalBridgeTile,
      bakeTerrainCache,
      draw
    };
    Object.assign(App, Sim.Renderer);
    return Sim.Renderer;
  };
})();
