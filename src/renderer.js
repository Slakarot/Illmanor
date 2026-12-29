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

    let rugBakeSeq = 1;

    // v2.9.6a: Clean centered rectangular rug templates (2x2, 3x2, 2x3) with >= 1-tile wall border, zero L/T blobs
    function isRectClearForRug(world, rm, x0, y0, tw, th) {
      const T = cfg.TILES;
      for (let ry = y0; ry < y0 + th; ry++) {
        const row = world.grid[ry];
        if (!row) return false;
        for (let rx = x0; rx < x0 + tw; rx++) {
          const t = row[rx];
          if (!t || !t.isIndoors || t.roomId !== rm.id || !t.type) return false;
          const tp = t.type;
          if (tp === T.BED || tp === T.HEARTH || tp.isStorage || Sim.isAnyDoorTile(tp) || Sim.isWallTile(tp)) return false;
          if (world.isSpecialistPropTile && world.isSpecialistPropTile(tp)) return false;
        }
      }
      return true;
    }

    function getRoomRugRect(world, rmObj) {
      if (!world || !world.grid || !rmObj) return null;
      const role = (world.getRoomRole && world.getRoomRole(rmObj.id)) || rmObj.role || '';
      let eligible = role === 'bedchamber';
      if (!eligible && role === 'hearth' && world.getEstateById) {
        const eObj = rmObj.estateId > 0 ? world.getEstateById(rmObj.estateId) : null;
        if (eObj && (eObj.renovationTier || 1) >= 3) eligible = true;
      }
      if (!eligible) return null;
      if (rmObj._rugBakeSeq === rugBakeSeq && rmObj._rugCacheValid) {
        return rmObj._rugW > 0 ? { x0: rmObj._rugX0, y0: rmObj._rugY0, x1: rmObj._rugX1, y1: rmObj._rugY1, w: rmObj._rugW, h: rmObj._rugH } : null;
      }
      const rw = rmObj.maxX - rmObj.minX + 1;
      const rh = rmObj.maxY - rmObj.minY + 1;
      const availW = rw - 2;
      const availH = rh - 2;
      let found = null;
      if (availW >= 2 && availH >= 2) {
        const templates = (availW >= 3 && rw >= rh)
          ? [[3, 2], [2, 2]]
          : ((availH >= 3 && rh > rw) ? [[2, 3], [2, 2]] : [[2, 2]]);
        for (let ti = 0; ti < templates.length && !found; ti++) {
          const tw = templates[ti][0];
          const th = templates[ti][1];
          if (tw > availW || th > availH) continue;
          const minX = rmObj.minX + 1;
          const maxX = rmObj.maxX - tw;
          const minY = rmObj.minY + 1;
          const maxY = rmObj.maxY - th;
          const cx0 = Math.max(minX, Math.min(maxX, rmObj.minX + ((rw - tw) >> 1)));
          const cy0 = Math.max(minY, Math.min(maxY, rmObj.minY + ((rh - th) >> 1)));
          if (isRectClearForRug(world, rmObj, cx0, cy0, tw, th)) {
            found = { x0: cx0, y0: cy0, x1: cx0 + tw - 1, y1: cy0 + th - 1, w: tw, h: th };
            break;
          }
          let bestOff = 999;
          for (let ry = minY; ry <= maxY; ry++) {
            for (let rx = minX; rx <= maxX; rx++) {
              if (!isRectClearForRug(world, rmObj, rx, ry, tw, th)) continue;
              const offD = Math.abs(rx - cx0) + Math.abs(ry - cy0);
              if (offD < bestOff) {
                bestOff = offD;
                found = { x0: rx, y0: ry, x1: rx + tw - 1, y1: ry + th - 1, w: tw, h: th };
              }
            }
          }
        }
      }
      rmObj._rugBakeSeq = rugBakeSeq;
      rmObj._rugCacheValid = true;
      if (found) {
        rmObj._rugX0 = found.x0; rmObj._rugY0 = found.y0;
        rmObj._rugX1 = found.x1; rmObj._rugY1 = found.y1;
        rmObj._rugW = found.w; rmObj._rugH = found.h;
      } else {
        rmObj._rugW = 0; rmObj._rugH = 0;
      }
      return found;
    }

    // v2.8.7b / v2.9.6a: Pure zero-allocation rectangular bedchamber rug eligibility & cardinal auto-join helpers
    function isBedchamberRugTile(world, x, y, rmObj = null) {
      if (!world || !world.grid || !world.inBounds(x, y)) return false;
      const tile = world.grid[y][x];
      if (!tile || !tile.isIndoors || tile.roomId <= 0) return false;
      const rm = rmObj || (world.rooms && world.rooms[tile.roomId - 1]);
      if (!rm || tile.roomId !== rm.id) return false;
      const rect = getRoomRugRect(world, rm);
      if (!rect) return false;
      return x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1;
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
      return Boolean(est && est.id > 0 && !Sim.isCivicEstate(est));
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

    const state = { drawRoundedRect, spawnParticle, pushLight };
    const sprites = Sim.initRendererSprites ? Sim.initRendererSprites(App, state) : {};
    const {
      FENCE_SPRITE_KEYS, getTimberFenceMask, ensurePropSprites, bakeAmbientClutterLayer, blitPropSprite
    } = sprites;
    state.FENCE_SPRITE_KEYS = FENCE_SPRITE_KEYS;
    state.getTimberFenceMask = getTimberFenceMask;
    state.ensurePropSprites = ensurePropSprites;
    state.bakeAmbientClutterLayer = bakeAmbientClutterLayer;
    state.blitPropSprite = blitPropSprite;
    const overlays = Sim.initRendererOverlays ? Sim.initRendererOverlays(App, state) : {};
    const {
      spawnFloatingLabel, clearFloatingLabels, spawnZoneFlash, clearZoneFlashes,
      drawEstatePerimeterEdges, drawEstateTurfHighlights, drawDangerForecastView, drawTurfStoryView,
      drawSelectionBoxes, drawEurekaRings, drawDeathMarkers, drawChroniclePings,
      drawActivePlaceableAnims, drawMarketDay, drawTomatoThrows, drawScorchMarks,
      drawDroppedCoins, drawPatrolSurgeOverlay, drawSmiteStrikes, drawIndustrialWorkshops,
      drawAnvilDrops, drawDistrictZonesOverlay, drawZoneFlashes, drawFloatingLabels,
      drawPlacementGhost, clearTomatoFx, clearAnvilFx, spawnAnvilFx, clearSmiteFx, spawnSmiteFx,
      drawFrontierOverlay, drawStoryLegend, DANGER_LEGEND_LABELS, DANGER_LEGEND_COLORS, TURF_LEGEND_LABELS, TURF_LEGEND_COLORS
    } = overlays;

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

  function bakeTerrainCache() {
    rugBakeSeq++;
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
            Boolean(estObj && (estObj.isStoneManor || estObj.isAllStone || estObj.isGaol || estObj.isMootHall) && (estObj.renovationTier || 1) < 2);
          const floorRow = useStoneFloor ? ATLAS_ROW.INDOOR_STONE : ATLAS_ROW.INDOOR_PLANKS;
          tctx.drawImage(atlasCanvas, variant * S, floorRow * S, S, S, px, py, S, S);
          // v2.9.1: Tier 2/3 polished Hardwood flooring glaze + crisp plank seams
          if (tile.isIndoors && estObj && !Sim.isCivicEstate(estObj) &&
              (estObj.renovationTier || 1) >= 2 && tp === T.WOOD_FLOOR) {
            tctx.fillStyle = 'rgba(120, 53, 15, 0.24)';
            tctx.fillRect(px, py, S, S);
            tctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
            tctx.fillRect(px, py + 1, S, 1);
            tctx.fillRect(px, py + 9, S, 1);
            tctx.fillStyle = 'rgba(42, 21, 8, 0.28)';
            tctx.fillRect(px, py + 7, S, 1);
            tctx.fillRect(px, py + 15, S, 1);
          }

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
                // v2.9.1: Tier 2/3 dressed granite chimney stack lip
                if (estObj && (estObj.renovationTier || 1) >= 2) {
                  tctx.fillStyle = '#475569';
                  tctx.fillRect(px + 2, py, S - 4, 6);
                  tctx.fillStyle = '#94a3b8';
                  tctx.fillRect(px + 2, py, S - 4, 1);
                  tctx.fillStyle = '#1e293b';
                  tctx.fillRect(px + 5, py + 2, S - 10, 3);
                }
              } else if (estObj && (estObj.renovationTier || 1) >= 3 && tp === T.WOOD_FLOOR &&
                         isBedchamberRugTile(App.world, x, y, rmObj)) {
                // v2.9.1 / v2.9.6a: Tier 3 Gilded Manor seamless rectangular hearth-room carpet
                const rugMaskH = getRugNeighborMask(App.world, x, y, rmObj);
                drawSeamlessBedchamberRug(tctx, px, py, S, (estObj.id || 0), rugMaskH);
                tctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
                if (!(rugMaskH & 1) && !(rugMaskH & 8)) tctx.fillRect(px + 2, py + 2, 1, 1);
                if (!(rugMaskH & 1) && !(rugMaskH & 2)) tctx.fillRect(px + S - 3, py + 2, 1, 1);
                if (!(rugMaskH & 4) && !(rugMaskH & 8)) tctx.fillRect(px + 2, py + S - 3, 1, 1);
                if (!(rugMaskH & 4) && !(rugMaskH & 2)) tctx.fillRect(px + S - 3, py + S - 3, 1, 1);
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
          if (wEst && !Sim.isCivicEstate(wEst)) {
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
            } else if (eTier >= 4 || (wEst.renovationTier || 1) >= 3) {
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
              // v2.9.1: Tier 3 Gilded Manor slate cornice, gilded corner trim & exterior door banner pennant
              if ((wEst.renovationTier || 1) >= 3) {
                tctx.fillStyle = '#334155';
                tctx.fillRect(px, py, S, 2);
                tctx.fillStyle = '#f59e0b';
                tctx.fillRect(px, py + 2, S, 1);
                if (isCorner) {
                  tctx.fillStyle = '#fde68a';
                  tctx.fillRect(px + 1, py + 1, 2, 2);
                  tctx.fillRect(px + S - 3, py + 1, 2, 2);
                }
                if (wEst.exitDoorX >= 0 && y === wEst.exitDoorY && Math.abs(x - wEst.exitDoorX) === 1) {
                  tctx.fillStyle = '#78350f';
                  tctx.fillRect(px + 7, py + 3, 2, 10);
                  tctx.fillStyle = '#b91c1c';
                  tctx.fillRect(px + 5, py + 4, 6, 5);
                  tctx.fillStyle = '#fbbf24';
                  tctx.fillRect(px + 7, py + 2, 2, 2);
                  tctx.fillRect(px + 5, py + 9, 6, 1);
                }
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
          if (dEst && (dEst.tier || 1) >= 4 && !Sim.isCivicEstate(dEst)) {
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
          const bOrient = tile.bedOrient || (App.world.resolveBedOrientation ? App.world.resolveBedOrientation(x, y) : 'N');
          if (bOrient === 'N') {
            tctx.drawImage(atlasCanvas, PROP_COL.BED_V * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          } else if (bOrient === 'S') {
            tctx.save();
            tctx.translate(px, py + S);
            tctx.scale(1, -1);
            tctx.drawImage(atlasCanvas, PROP_COL.BED_V * S, ATLAS_ROW.PROPS * S, S, S, 0, 0, S, S);
            tctx.restore();
          } else if (bOrient === 'E') {
            tctx.save();
            tctx.translate(px + S, py);
            tctx.scale(-1, 1);
            tctx.drawImage(atlasCanvas, PROP_COL.BED_H * S, ATLAS_ROW.PROPS * S, S, S, 0, 0, S, S);
            tctx.restore();
          } else {
            tctx.drawImage(atlasCanvas, PROP_COL.BED_H * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          }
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
    const camZoom = (cam && Number.isFinite(cam.zoom) && cam.zoom > 1.0001) ? cam.zoom : 1.0;
    const camX = (cam && Number.isFinite(cam.x)) ? cam.x : 0;
    const camY = (cam && Number.isFinite(cam.y)) ? cam.y : 0;
    const camW = (cam && Number.isFinite(cam.w)) ? cam.w : (canvas.width / S);
    const camH = (cam && Number.isFinite(cam.h)) ? cam.h : (canvas.height / S);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (camZoom > 1.0001) ctx.scale(camZoom, camZoom);
    ctx.translate(-camX * S, -camY * S);
    ctx.drawImage(terrainCacheCanvas, 0, 0);

    // --- PASS 1B: LIVE PER-FRAME ANIMATED OVERLAYS (Flames, Lights, Storage/Berry Pips, Ripples, Crime Scenes) ---
    const W = App.world.w;
    const H = App.world.h;
    const visMinY = Math.max(0, Math.floor(camY) - 1);
    const visMaxY = Math.min(H - 1, Math.ceil(camY + camH) + 1);
    const visMinX = Math.max(0, Math.floor(camX) - 1);
    const visMaxX = Math.min(W - 1, Math.ceil(camX + camW) + 1);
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
        const rx = camX * S + (((i * 103 + App.frameCounter * (4 + slantX * 0.8)) % canvas.width + canvas.width) % canvas.width);
        const ry = camY * S + ((i * 61 + App.frameCounter * 13) % canvas.height);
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
          camX * S + Math.random() * canvas.width,
          camY * S - 4,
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
          const sx = camX * S + (((i * 109 + App.frameCounter * (wx * (1.2 + App.world.windSpeed * 1.6)) + drift) % canvas.width + canvas.width) % canvas.width);
          const sy = camY * S + ((i * 67 + App.frameCounter * (1.5 + (i % 3) * 0.45)) % canvas.height);
          const sz = (i & 1) ? 2 : 1.5;
          ctx.fillRect(sx, sy, sz, sz);
        }
      }
    } else if (App.world.weather === 'Drought') {
      ctx.fillStyle = 'rgba(124, 68, 20, 0.08)';
      ctx.fillRect(camX * S, camY * S, canvas.width, canvas.height);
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
    if (drawFrontierOverlay) drawFrontierOverlay(S);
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
    const visMinY = camZ ? Math.max(0, Math.floor(camZ.y) - 1) : 0;
    const visMaxY = camZ ? Math.min(H - 1, Math.ceil(camZ.y + camZ.h) + 1) : H - 1;
    const visMinX = camZ ? Math.max(0, Math.floor(camZ.x) - 1) : 0;
    const visMaxX = camZ ? Math.min(W - 1, Math.ceil(camZ.x + camZ.w) + 1) : W - 1;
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
    const vMinX = camZ ? camZ.x * S - S : -S;
    const vMaxX = camZ ? (camZ.x + camZ.w) * S + S : canvas.width + S;
    const vMinY = camZ ? camZ.y * S - S : -S;
    const vMaxY = camZ ? (camZ.y + camZ.h) * S + S : canvas.height + S;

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
    const vMinX = cam ? (cam.x - 2) * S : -S;
    const vMaxX = cam ? (cam.x + cam.w + 2) * S : canvas.width + S;
    const vMinY = cam ? (cam.y - 2) * S : -S;
    const vMaxY = cam ? (cam.y + cam.h + 2) * S : canvas.height + S;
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
    const vMinX = cam ? (cam.x - 2) * S : -S;
    const vMaxX = cam ? (cam.x + cam.w + 2) * S : canvas.width + S;
    const vMinY = cam ? (cam.y - 2) * S : -S;
    const vMaxY = cam ? (cam.y + cam.h + 2) * S : canvas.height + S;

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
    const camL = App.camera;
    const lOffX = camL ? (camL.x * 16) : 0;
    const lOffY = camL ? (camL.y * 16) : 0;
    lightCtx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < _lightCount; i++) {
      const lx = _lightX[i] - lOffX;
      const ly = _lightY[i] - lOffY;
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

    ctx.drawImage(lightCanvas, lOffX, lOffY);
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
      const vMinX = camZ ? camZ.x * S : 0;
      const vMaxX = camZ ? (camZ.x + camZ.w) * S : canvas.width;
      const vMinY = camZ ? camZ.y * S : 0;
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

    Sim.Renderer = Object.assign({
      spawnDeathMarker,
      clearDeathMarkers,
      spawnEurekaRing,
      clearEurekaRings,
      spawnChroniclePing,
      clearPings,
      spawnParticle,
      clearParticles,
      spawnPlacementBurst,
      getRoomRugRect,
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
      _rugPalette: { outer: BEDCHAMBER_RUG_OUTER, inner: BEDCHAMBER_RUG_INNER, trim: BEDCHAMBER_RUG_TRIM },
      drawRoundedRect,
      isHorizontalBridgeTile,
      bakeTerrainCache,
      draw
    }, sprites, overlays);
    Sim.Renderer._state = state;
    Object.assign(App, Sim.Renderer);
    return Sim.Renderer;
  };
})();
