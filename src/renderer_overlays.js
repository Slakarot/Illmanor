// src/renderer_overlays.js — Turf/Danger Overlays, Selection Boxes, VFX Pools, District Zones & Placement Ghost
window.Sim = window.Sim || {};

(() => {
  Sim.initRendererOverlays = function initRendererOverlays(App, state) {
    const {
      cfg, canvas, ctx, PIN_PALETTE,
      MAX_DEATH_MARKERS, deathMarkers, MAX_PINGS, pings,
      MAX_EUREKA_RINGS, eurekaRings
    } = App;
    const {
      drawRoundedRect, spawnParticle, pushLight,
      blitPropSprite, getTimberFenceMask, FENCE_SPRITE_KEYS
    } = state;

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
    const _linePreviewBuf = [];
    const _lineValidFlags = new Uint8Array(512);
    const _decorRemoveBuf = [];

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
    let _seenMarksWorldRef = null;
    const _seenMarksTick = new Int32Array(8);
    _seenMarksTick.fill(-1);

    function syncMarksPopupsFromWorld(w) {
      if (!w || !w.marksPopups) return;
      if (_seenMarksWorldRef !== w) {
        _seenMarksWorldRef = w;
        _seenMarksTick.fill(-1);
      }
      const arr = w.marksPopups;
      const len = Math.min(8, arr.length);
      for (let i = 0; i < len; i++) {
        const slot = arr[i];
        if (!slot || !slot.active) continue;
        slot.active = false;
        if (slot.amount > 0) {
          spawnFloatingLabel(slot.x + 0.5, slot.y - 0.35, slot.label || `+${slot.amount} Marks`, '#fde047', 1450, '#78350f');
        }
      }
    }

    const _frontierSignCache = Object.create(null);

    function drawFrontierOverlay(S) {
      const w = App.world;
      const fCfg = Sim.CONFIG && Sim.CONFIG.FRONTIER;
      const hits = App.frontierSignHits;
      if (hits) {
        for (let hi = 0; hi < hits.length; hi++) hits[hi].active = false;
      }
      if (!w || !fCfg || !Array.isArray(fCfg.CHUNKS) || !w.frontierChunks || !w.unlockedTileGrid) return;
      if (w.w === 112 && w.h === 68) return; // Legacy save: no locked chunks

      const cam = App.camera;
      const vMinX = cam ? (cam.x - 1) * S : 0;
      const vMaxX = cam ? (cam.x + cam.w + 1) * S : w.w * S;
      const vMinY = cam ? (cam.y - 1) * S : 0;
      const vMaxY = cam ? (cam.y + cam.h + 1) * S : w.h * S;

      ctx.save();
      // 1. Subtle darkened misty veil over locked Frontier chunks
      for (let i = 0; i < fCfg.CHUNKS.length; i++) {
        const ch = fCfg.CHUNKS[i];
        if (!ch || w.frontierChunks[ch.id]) continue;
        const rx = ch.x0 * S;
        const ry = ch.y0 * S;
        const rw = ch.w * S;
        const rh = ch.h * S;
        if (rx + rw < vMinX || rx > vMaxX || ry + rh < vMinY || ry > vMaxY) continue;
        ctx.fillStyle = 'rgba(6, 10, 20, 0.62)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 5]);
        ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
      }
      ctx.setLineDash([]);

      // 2. Clickable "Buy Frontier — X Marks" signs along unlocked border of each purchasable chunk
      const nextCost = w.getNextFrontierCost ? w.getNextFrontierCost() : 50;
      const marks = w.civicMarks || 0;
      const ub = w.unlockedBounds || { minX: 32, minY: 24, maxX: 144, maxY: 92 };
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let hitIdx = 0;
      for (let i = 0; i < fCfg.CHUNKS.length; i++) {
        const ch = fCfg.CHUNKS[i];
        if (!ch || !w.isFrontierChunkPurchasable || !w.isFrontierChunkPurchasable(ch.id)) continue;
        // Anchor sign just inside unlocked edge bordering this chunk
        let sx = (ch.x0 + ch.w * 0.5) * S;
        let sy = (ch.y0 + ch.h * 0.5) * S;
        if (ch.id === 'north') sy = (ch.y0 + ch.h + 1.4) * S;
        else if (ch.id === 'south') sy = (ch.y0 - 1.4) * S;
        else if (ch.id === 'west') sx = (ch.x0 + ch.w + 6.5) * S;
        else if (ch.id === 'east') sx = (ch.x0 - 6.5) * S;
        else if (ch.id === 'nw' || ch.id === 'ne') sy = (ch.y0 + ch.h + 1.4) * S;
        else if (ch.id === 'sw' || ch.id === 'se') sy = (ch.y0 - 1.4) * S;
        // Skip signs whose true border anchor is off-screen so panning doesn't drag them across town
        if (sx < vMinX - 110 || sx > vMaxX + 110 || sy < vMinY - 40 || sy > vMaxY + 40) continue;
        // Keep sign inside unlocked view when near viewport edges
        if (cam) {
          const padPx = 92;
          sx = Math.max(cam.x * S + padPx, Math.min((cam.x + cam.w) * S - padPx, sx));
          sy = Math.max(cam.y * S + 24, Math.min((cam.y + cam.h) * S - 24, sy));
        }
        let sc = _frontierSignCache[ch.id];
        if (!sc) {
          sc = { cost: -1, label: '', w: 0 };
          _frontierSignCache[ch.id] = sc;
        }
        if (sc.cost !== nextCost || !sc.label) {
          sc.cost = nextCost;
          sc.label = `Buy ${ch.name} — ${nextCost} Marks`;
          sc.w = ctx.measureText(sc.label).width + 20;
        }
        const label = sc.label;
        const bw = sc.w;
        const bh = 24;
        const bx = sx - bw * 0.5;
        const by = sy - bh * 0.5;
        const isHover = App.hoverFrontierChunkId === ch.id;
        const canAfford = marks >= nextCost;
        ctx.fillStyle = isHover ? '#272013' : 'rgba(11, 17, 30, 0.90)';
        ctx.strokeStyle = isHover ? '#fde047' : (canAfford ? '#f59e0b' : '#475569');
        ctx.lineWidth = isHover ? 2 : 1.3;
        drawRoundedRect(bx, by, bw, bh, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = canAfford ? '#fde68a' : '#94a3b8';
        ctx.fillText(label, sx, sy + 0.5);
        if (hits && hitIdx < hits.length) {
          const h = hits[hitIdx++];
          h.active = true;
          h.chunkId = ch.id;
          h.name = ch.name;
          h.cost = nextCost;
          h.x = bx;
          h.y = by;
          h.w = bw;
          h.h = bh;
          h.cx = ch.x0 + ch.w * 0.5;
          h.cy = ch.y0 + ch.h * 0.5;
        }
      }
      ctx.restore();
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

  function drawEstatePerimeterEdgesOn(targetCtx, S, eid, minX, minY, maxX, maxY, mode, strokeColor, lineW, dashA, dashB, alpha) {
    const w = App.world;
    if (!w || !targetCtx || eid <= 0) return;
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
        if (sGrid[idx] === eid) return true;
        if (ruinGrid && ruinGrid[idx] === eid && !w.getEstateById(eid)) {
          const tp = w.grid[gy][gx].type;
          const T = cfg.TILES;
          return Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp) ||
                 tp === T.BED || tp === T.HEARTH || Boolean(tp.isFloor || tp.isStorage) || tp === T.ASH;
        }
        return false;
      }
      return sGrid[idx] === eid || lotGrid[idx] === eid || (ruinGrid && ruinGrid[idx] === eid && !w.getEstateById(eid));
    };

    targetCtx.save();
    targetCtx.strokeStyle = strokeColor;
    targetCtx.lineWidth = lineW;
    targetCtx.globalAlpha = alpha;
    if (dashA > 0) targetCtx.setLineDash([dashA, dashB]);
    targetCtx.beginPath();

    for (let gy = y0; gy <= y1; gy++) {
      const py = gy * S;
      for (let gx = x0; gx <= x1; gx++) {
        if (!inSet(gx, gy)) continue;
        const px = gx * S;
        if (!inSet(gx, gy - 1)) {
          targetCtx.moveTo(px, py + 0.5);
          targetCtx.lineTo(px + S, py + 0.5);
        }
        if (!inSet(gx, gy + 1)) {
          targetCtx.moveTo(px, py + S - 0.5);
          targetCtx.lineTo(px + S, py + S - 0.5);
        }
        if (!inSet(gx - 1, gy)) {
          targetCtx.moveTo(px + 0.5, py);
          targetCtx.lineTo(px + 0.5, py + S);
        }
        if (!inSet(gx + 1, gy)) {
          targetCtx.moveTo(px + S - 0.5, py);
          targetCtx.lineTo(px + S - 0.5, py + S);
        }
      }
    }

    targetCtx.stroke();
    targetCtx.restore();
  }

  function drawEstatePerimeterEdges(S, eid, minX, minY, maxX, maxY, mode, strokeColor, lineW, dashA, dashB, alpha) {
    return drawEstatePerimeterEdgesOn(ctx, S, eid, minX, minY, maxX, maxY, mode, strokeColor, lineW, dashA, dashB, alpha);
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

    // Highlight contested overlap yard tiles along this estate's 2-tile border in crimson (viewport-culled & batched)
    if (w.lotContestedGrid && w.lotEstateGrid) {
      const cam = App.camera;
      const cx0 = cam ? Math.max(lotMinX, Math.floor(cam.x) - 1) : lotMinX;
      const cy0 = cam ? Math.max(lotMinY, Math.floor(cam.y) - 1) : lotMinY;
      const cx1 = cam ? Math.min(lotMaxX, Math.ceil(cam.x + cam.w) + 1) : lotMaxX;
      const cy1 = cam ? Math.min(lotMaxY, Math.ceil(cam.y + cam.h) + 1) : lotMaxY;
      if (cx0 <= cx1 && cy0 <= cy1) {
        ctx.save();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        let anyContested = false;
        for (let gy = cy0; gy <= cy1; gy++) {
          const rOff = gy * w.w;
          const py = gy * S;
          for (let gx = cx0; gx <= cx1; gx++) {
            if (w.lotContestedGrid[rOff + gx] === 1) {
              ctx.rect(gx * S + 0.5, py + 0.5, S - 1, S - 1);
              anyContested = true;
            }
          }
        }
        if (anyContested) {
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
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

  let _turfCacheCanvas = null;
  let _turfCacheCtx = null;
  let _turfCacheWorldRef = null;
  let _turfCacheRoomsRev = -1;
  let _turfCacheRoadRev = -1;
  let _turfCacheTileSize = 0;

  function bakeTurfStaticCache(w, S) {
    if (typeof document === 'undefined' || !document.createElement) return false;
    const W = w.w;
    const H = w.h;
    const cw = W * S;
    const ch = H * S;
    if (!_turfCacheCanvas || _turfCacheCanvas.width !== cw || _turfCacheCanvas.height !== ch) {
      _turfCacheCanvas = document.createElement('canvas');
      _turfCacheCanvas.width = cw;
      _turfCacheCanvas.height = ch;
      _turfCacheCtx = _turfCacheCanvas.getContext('2d');
    }
    const tctx = _turfCacheCtx;
    if (!tctx) return false;
    tctx.clearRect(0, 0, cw, ch);

    const sg = w.structureEstateGrid;
    const lotG = w.lotEstateGrid;
    const cg = w.lotContestedGrid;
    const rg = w.roadGrid;

    // 1. Batched translucent color-coded estate lots (single path per palette color + alpha tier)
    for (let pi = 0; pi < TURF_PALETTE.length; pi++) {
      // Yard fill (alpha 0.17)
      tctx.fillStyle = TURF_PALETTE[pi];
      tctx.globalAlpha = 0.17;
      tctx.beginPath();
      let hasYard = false;
      for (let y = 0; y < H; y++) {
        const rOff = y * W;
        const py = y * S;
        for (let x = 0; x < W; x++) {
          const idx = rOff + x;
          if (cg && cg[idx] === 1) continue;
          const sEid = sg ? sg[idx] : 0;
          if (sEid > 0) continue;
          const lEid = lotG ? lotG[idx] : 0;
          if (lEid <= 0 || lEid === w.gaolEstateId || lEid === w.tavernEstateId) continue;
          if ((lEid % TURF_PALETTE.length) === pi) {
            tctx.rect(x * S, py, S, S);
            hasYard = true;
          }
        }
      }
      if (hasYard) tctx.fill();

      // Structure fill (alpha 0.30)
      tctx.globalAlpha = 0.30;
      tctx.beginPath();
      let hasStruct = false;
      for (let y = 0; y < H; y++) {
        const rOff = y * W;
        const py = y * S;
        for (let x = 0; x < W; x++) {
          const idx = rOff + x;
          if (cg && cg[idx] === 1) continue;
          const sEid = sg ? sg[idx] : 0;
          if (sEid <= 0 || sEid === w.gaolEstateId || sEid === w.tavernEstateId) continue;
          if ((sEid % TURF_PALETTE.length) === pi) {
            tctx.rect(x * S, py, S, S);
            hasStruct = true;
          }
        }
      }
      if (hasStruct) tctx.fill();
    }

    // Contested tiles (single batched fill — no stray ctx.stroke()!)
    if (cg) {
      tctx.fillStyle = '#ef4444';
      tctx.globalAlpha = 0.30;
      tctx.beginPath();
      let hasC = false;
      for (let y = 0; y < H; y++) {
        const rOff = y * W;
        const py = y * S;
        for (let x = 0; x < W; x++) {
          const idx = rOff + x;
          if (cg[idx] !== 1) continue;
          const eid = (sg ? sg[idx] : 0) || (lotG ? lotG[idx] : 0);
          if (eid <= 0 || eid === w.gaolEstateId || eid === w.tavernEstateId) continue;
          tctx.rect(x * S, py, S, S);
          hasC = true;
        }
      }
      if (hasC) tctx.fill();
    }

    // 2. Lot borders per estate (baked once)
    for (let e = 0; e < w.estates.length; e++) {
      const est = w.estates[e];
      if (!est || est.isGaol || est.isMootHall || est.isTavern) continue;
      const lx0 = est.lotMinX !== undefined ? est.lotMinX : Math.max(0, est.minX - 2);
      const ly0 = est.lotMinY !== undefined ? est.lotMinY : Math.max(0, est.minY - 2);
      const lx1 = est.lotMaxX !== undefined ? est.lotMaxX : Math.min(W - 1, est.maxX + 2);
      const ly1 = est.lotMaxY !== undefined ? est.lotMaxY : Math.min(H - 1, est.maxY + 2);
      drawEstatePerimeterEdgesOn(tctx, S, est.id, lx0, ly0, lx1, ly1, 0, TURF_PALETTE[est.id % TURF_PALETTE.length], 1.4, 0, 0, 0.9);
    }

    // 3. Public Right-of-Way framing (baked once, zero per-frame setLineDash)
    if (rg) {
      tctx.save();
      tctx.globalAlpha = 0.55;
      tctx.lineWidth = 1;
      tctx.strokeStyle = '#cbd5e1';
      tctx.beginPath();
      for (let i = 0; i < rg.length; i++) {
        if (rg[i] !== 2) continue;
        tctx.rect((i % W) * S + 1.5, ((i / W) | 0) * S + 1.5, S - 3, S - 3);
      }
      tctx.stroke();
      tctx.strokeStyle = '#d6b88d';
      tctx.setLineDash(STORY_DASH_FINE);
      tctx.beginPath();
      for (let i = 0; i < rg.length; i++) {
        if (rg[i] !== 1) continue;
        const rx = i % W;
        const ry = (i / W) | 0;
        if (w.isPublicRightOfWay && !w.isPublicRightOfWay(rx, ry)) continue;
        tctx.rect(rx * S + 2.5, ry * S + 2.5, S - 5, S - 5);
      }
      tctx.stroke();
      tctx.setLineDash(STORY_NO_DASH);
      tctx.restore();
    }

    tctx.globalAlpha = 1.0;
    _turfCacheWorldRef = w;
    _turfCacheRoomsRev = w._roomsRevision || 0;
    _turfCacheRoadRev = w._roadRev || 0;
    _turfCacheTileSize = S;
    return true;
  }

  function drawTurfStoryView(S) {
    const w = App.world;
    if (!w) return;
    const W = w.w;
    const H = w.h;
    const curNameRev = w._estateNameRev || 0;
    if (App.frameCounter - _storyCacheFrame >= 30 || App.frameCounter < _storyCacheFrame || curNameRev !== _turfNameRev) {
      _storyCacheFrame = App.frameCounter;
      _turfNameRev = curNameRev;
      refreshTurfStoryCache();
    }

    const cam = App.camera;
    const minTx = cam ? Math.max(0, Math.floor(cam.x) - 1) : 0;
    const minTy = cam ? Math.max(0, Math.floor(cam.y) - 1) : 0;
    const maxTx = cam ? Math.min(W - 1, Math.ceil(cam.x + cam.w) + 1) : (W - 1);
    const maxTy = cam ? Math.min(H - 1, Math.ceil(cam.y + cam.h) + 1) : (H - 1);

    const curRoomsRev = w._roomsRevision || 0;
    const curRoadRev = w._roadRev || 0;
    if (_turfCacheWorldRef !== w || _turfCacheRoomsRev !== curRoomsRev ||
        _turfCacheRoadRev !== curRoadRev || _turfCacheTileSize !== S) {
      bakeTurfStaticCache(w, S);
    }

    ctx.save();
    if (_turfCacheCanvas) {
      const sx = minTx * S;
      const sy = minTy * S;
      const sw = Math.max(1, (maxTx - minTx + 1) * S);
      const sh = Math.max(1, (maxTy - minTy + 1) * S);
      ctx.drawImage(_turfCacheCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
    }

    const inViewBox = (x0, y0, bw, bh) => (x0 + bw >= minTx && x0 <= maxTx && y0 + bh >= minTy && y0 <= maxTy);

    // 4. Civic zones (viewport-culled)
    ctx.globalAlpha = 0.95;
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    if (w.gaol && inViewBox(w.gaol.x0, w.gaol.y0, w.gaol.w, w.gaol.h)) {
      const g = w.gaol;
      ctx.fillStyle = 'rgba(96, 165, 250, 0.16)';
      ctx.fillRect(g.x0 * S, g.y0 * S, g.w * S, g.h * S);
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
      ctx.strokeRect(g.x0 * S + 1, g.y0 * S + 1, g.w * S - 2, g.h * S - 2);
      ctx.fillStyle = '#bfdbfe';
      ctx.fillText('TOWN JAIL', g.x0 * S + 2, g.y0 * S - 1);
    }
    if (w.cemetery && inViewBox(w.cemetery.x0, w.cemetery.y0, w.cemetery.w, w.cemetery.h)) {
      const cm = w.cemetery;
      ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
      ctx.fillRect(cm.x0 * S, cm.y0 * S, cm.w * S, cm.h * S);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.strokeRect(cm.x0 * S + 1, cm.y0 * S + 1, cm.w * S - 2, cm.h * S - 2);
      ctx.fillStyle = '#bbf7d0';
      ctx.fillText('HALLOWED GROUND', cm.x0 * S + 2, cm.y0 * S - 1);
    }
    if (w.tavern && inViewBox(w.tavern.x0, w.tavern.y0, w.tavern.w, w.tavern.h)) {
      const tv = w.tavern;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
      ctx.fillRect(tv.x0 * S, tv.y0 * S, tv.w * S, tv.h * S);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(tv.x0 * S + 1, tv.y0 * S + 1, tv.w * S - 2, tv.h * S - 2);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`MEAD HALL (${w.tavernAle || 0} ALE)`, tv.x0 * S + 2, tv.y0 * S - 1);
    }

    // 5. Warning rings on unconsecrated cairns causing Morbid Unease (viewport-culled)
    if (w._activeCairns && w.isCairnCausingFriction) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.3;
      ctx.setLineDash(STORY_DASH);
      ctx.globalAlpha = 0.6 + Math.sin(App.frameCounter * 0.1) * 0.2;
      ctx.beginPath();
      let anyRing = false;
      for (let i = 0; i < w._activeCairns.length; i++) {
        const c = w._activeCairns[i];
        if (c.x + 4 < minTx || c.x - 4 > maxTx || c.y + 4 < minTy || c.y - 4 > maxTy) continue;
        if (!w.isCairnCausingFriction(c.x, c.y)) continue;
        const cx = c.x * S + S * 0.5;
        const cy = c.y * S + S * 0.5;
        ctx.moveTo(cx + S * 3.2, cy);
        ctx.arc(cx, cy, S * 3.2, 0, Math.PI * 2);
        anyRing = true;
      }
      if (anyRing) ctx.stroke();
      ctx.setLineDash(STORY_NO_DASH);
    }

    // 6. Red feud links between actively feuding estates (viewport-culled)
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#ef4444';
    ctx.fillStyle = '#ef4444';
    ctx.lineWidth = 2;
    for (let i = 0; i < _feudLinkCount; i++) {
      const ea = w.getEstateById(_feudLinkA[i]);
      const eb = w.getEstateById(_feudLinkB[i]);
      if (!ea || !eb) continue;
      const axT = (ea.minX + ea.maxX) * 0.5 + 0.5;
      const ayT = (ea.minY + ea.maxY) * 0.5 + 0.5;
      const bxT = (eb.minX + eb.maxX) * 0.5 + 0.5;
      const byT = (eb.minY + eb.maxY) * 0.5 + 0.5;
      if (Math.max(axT, bxT) < minTx || Math.min(axT, bxT) > maxTx ||
          Math.max(ayT, byT) < minTy || Math.min(ayT, byT) > maxTy) continue;
      const ax = axT * S;
      const ay = ayT * S;
      const bx = bxT * S;
      const by = byT * S;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc((ax + bx) * 0.5, (ay + by) * 0.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Cached owner labels (viewport-culled)
    ctx.font = 'bold 9px sans-serif';
    ctx.textBaseline = 'top';
    for (let k = 0; k < _turfLabelCount; k++) {
      const tx = _turfLabelX[k];
      const ty = _turfLabelY[k];
      if (tx > maxTx + 2 || tx + 12 < minTx || ty > maxTy + 1 || ty < minTy - 1) continue;
      const lx = tx * S + 1;
      const ly = ty * S + 1;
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
        const pRx = Number.isFinite(pNpc.renderX) ? pNpc.renderX : pNpc.rx;
        const pRy = Number.isFinite(pNpc.renderY) ? pNpc.renderY : pNpc.ry;
        const cx = pRx * S + S * 0.5;
        const cy = pRy * S + S * 0.5;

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
        const ty = Math.max(vMinY + 3, pRy * S - tagH - 4);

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
      const tRx = Number.isFinite(tracked.renderX) ? tracked.renderX : tracked.rx;
      const tRy = Number.isFinite(tracked.renderY) ? tracked.renderY : tracked.ry;
      const cx = tRx * S + S * 0.5;
      const cy = tRy * S + S * 0.5;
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
      const vMinX = camZ ? camZ.x * S : 0;
      const vMaxX = camZ ? (camZ.x + camZ.w) * S : canvas.width;
      const vMinY = camZ ? camZ.y * S : 0;
      const spritePlatePad = (App.spriteVillagers !== false && Sim.Sprites) ? 5 : 0;
      const px = Math.max(vMinX + 4, Math.min(vMaxX - pw - 4, cx - pw * 0.5));
      const py = Math.max(vMinY + 4, tRy * S - ph - 6 - spritePlatePad);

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
      const camZ = App.camera;
      const vMinX = camZ ? camZ.x * S : 0;
      const vMaxX = camZ ? (camZ.x + camZ.w) * S : canvas.width;
      const vMinY = camZ ? camZ.y * S : 0;
      const bx = Math.max(vMinX + 4, Math.min(vMaxX - bw - 4, cx - bw * 0.5));
      const by = Math.max(vMinY + 4, cy - bh - 10 - t * 6);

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
      } else if (mode === 'hnefatafl') {
        // Sliding strategy pieces + subtle thinking pips
        const cyc = (fc + p.x0 * 3) % 24;
        const slide = Math.sin((cyc / 24) * Math.PI * 2) * 2.2;
        const cx = px + S * 0.5;
        const cy = py + S * 0.48;
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(cx - 1.0 + slide * 0.6, cy - 1.0, 2.2, 2.2);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(cx - 3.6, cy - 1.0 - slide * 0.5, 1.8, 1.8);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(cx + 2.2, cy + 0.8 + slide * 0.5, 1.8, 1.8);
        for (let pi = 0; pi < 3; pi++) {
          const on = Math.floor(fc / 8) % 3 === pi;
          ctx.fillStyle = on ? '#fde047' : 'rgba(226,232,240,0.45)';
          ctx.fillRect(cx - 3.2 + pi * 2.6, py - 2.5 - (on ? 1.0 : 0), 1.6, 1.6);
        }
      } else if (mode === 'firepit') {
        // Flickering firepit flame + 3 rising ember sparks + speaker gesture pulse
        const cx = px + S * 0.5;
        const cy = py + S * 0.48;
        const fl = Math.sin(fc * 0.25 + p.x0) * 0.9;
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.6 + fl * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 1.4, cy - 1.8 - fl * 0.3, 2.8, 2.4);
        for (let ei = 0; ei < 3; ei++) {
          const ph = ((fc * 0.05 + ei * 0.33 + p.y0 * 0.1) % 1.0);
          const ex = cx + Math.sin(ph * Math.PI * 2 + ei) * 3.0;
          const ey = cy - 2.0 - ph * 11.0;
          ctx.fillStyle = ei === 0 ? '#fde047' : '#f97316';
          ctx.fillRect(ex, ey, 1.5, 1.5);
        }
      } else if (mode === 'sparring') {
        // Dummy rocks/sways on hit synced to 16-frame strike swing + spark cross & dust puffs
        const cyc = (fc + p.x0 * 3) % 16;
        const cx = px + S * 0.5;
        const cy = py + S * 0.44;
        const sway = (cyc >= 7 && cyc <= 11) ? Math.sin(((cyc - 7) / 4) * Math.PI) * 3.2 : 0;
        ctx.fillStyle = '#b45309';
        ctx.fillRect(cx - 3.0 + sway, cy - 3.0, 6.0, 6.0);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(cx - 5.0 + sway, cy - 1.5, 10.0, 2.0);
        if (cyc >= 7 && cyc <= 9) {
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(cx - 2.8, cy - 0.6, 5.6, 1.2);
          ctx.fillRect(cx - 0.6, cy - 2.8, 1.2, 5.6);
        }
        if (cyc >= 8 && cyc <= 12) {
          const u = (cyc - 8) / 4;
          ctx.fillStyle = `rgba(214,211,209,${(0.65 * (1 - u)).toFixed(2)})`;
          ctx.fillRect(cx - 4.0 - u * 2.5, cy + 2.0 - u * 3.0, 2.2, 2.2);
          ctx.fillRect(cx + 2.5 + u * 2.0, cy + 1.5 - u * 3.5, 2.0, 2.0);
        }
      } else if (mode === 'quoits') {
        // Parabolic arcing ring toss toward pit stake + landing clink spark
        const cyc = (fc + p.x0 * 5) % 20;
        const ax = (p.activeActorX >= 0 ? p.activeActorX + 0.5 : p.x0 + 0.5) * S;
        const ay = (p.activeActorY >= 0 ? p.activeActorY + 0.45 : p.y0 + 1.5) * S;
        const tx = px + S * 0.5;
        const ty = py + S * 0.5;
        if (cyc <= 11) {
          const u = cyc / 11;
          const qx = ax + (tx - ax) * u;
          const qy = ay + (ty - ay) * u - Math.sin(u * Math.PI) * 6.5;
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(qx, qy, 2.2, 0, Math.PI * 2);
          ctx.stroke();
        } else if (cyc <= 16) {
          const u = (cyc - 12) / 4;
          ctx.fillStyle = '#fde047';
          ctx.fillRect(tx - 2.0, ty - 0.6, 4.0, 1.2);
          ctx.fillRect(tx - 0.6, ty - 2.0, 1.2, 4.0);
          ctx.fillStyle = `rgba(214,211,209,${(0.6 * (1 - u)).toFixed(2)})`;
          ctx.fillRect(tx - 2.5 - u * 2.0, ty + 1.0 - u * 2.0, 2.0, 2.0);
        }
      } else if (mode === 'maypole') {
        // Orbiting multi-color ribbons radiating from pole top to 4 dance points
        const topX = px + S * 0.5;
        const topY = py + 2.0;
        const cols = ['#ec4899', '#38bdf8', '#facc15', '#4ade80'];
        ctx.lineWidth = 1.25;
        for (let ri = 0; ri < 4; ri++) {
          const ang = fc * 0.06 + ri * 1.5708;
          const bob = Math.abs(Math.sin(fc * 0.18 + ri)) * 1.8;
          const rx = topX + Math.cos(ang) * (S * 0.62);
          const ry = py + S * 0.68 + Math.sin(ang) * (S * 0.28) - bob;
          ctx.strokeStyle = cols[ri];
          ctx.beginPath();
          ctx.moveTo(topX, topY);
          ctx.lineTo(rx, ry);
          ctx.stroke();
          ctx.fillStyle = cols[ri];
          ctx.fillRect(rx - 1.2, ry - 1.2, 2.4, 2.4);
        }
      } else if (mode === 'bowling') {
        // Rolling bowling ball across the lane + white pin-scatter burst on impact
        const cyc = (fc + p.x0 * 7) % 24;
        const laneY = py + S * 0.54;
        const span = Math.max(S, (p.w || 3) * S - 6);
        if (cyc <= 16) {
          const u = cyc / 16;
          const bx = px + 3 + u * span;
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(bx, laneY, 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(bx - 1.1, laneY - 1.3, 1.0, 1.0);
        } else {
          const u = (cyc - 16) / 8;
          const impactX = px + 3 + span;
          ctx.fillStyle = `rgba(248, 250, 252, ${(0.9 * (1 - u)).toFixed(2)})`;
          ctx.fillRect(impactX - 1 - u * 4, laneY - 3 - u * 3, 2, 2);
          ctx.fillRect(impactX + u * 2, laneY - 2 - u * 4, 2, 2);
          ctx.fillRect(impactX + u * 3, laneY + 1 + u * 2, 2, 2);
        }
      }
    }
  }

  function drawSpecialGuestOverlays(S) {
    const w = App.world;
    if (!w) return;
    const hasHoles = Boolean(w.relicHoles && w.relicHoles.length > 0);
    const hasWebs = Boolean(w.webTraps && w.webTraps.length > 0);
    const hasDarksign = Boolean(w.cemetery && w.cemetery.exists && w.cemetery.hasDarksign);
    if (!hasHoles && !hasWebs && !hasDarksign) return;
    const fc = App.frameCounter || 0;
    ctx.save();
    if (hasHoles) {
      for (let i = 0; i < w.relicHoles.length; i++) {
        const h = w.relicHoles[i];
        if (!h) continue;
        const cx = (h.x + 0.5) * S;
        const cy = (h.y + 0.55) * S;
        ctx.fillStyle = 'rgba(41, 27, 16, 0.85)';
        ctx.beginPath();
        ctx.ellipse(cx, cy, S * 0.36, S * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.globalAlpha = 0.55 + Math.sin(fc * 0.14 + i) * 0.35;
        ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3);
        ctx.globalAlpha = 1.0;
      }
    }
    if (hasWebs) {
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.65)';
      ctx.lineWidth = 0.9;
      for (let i = 0; i < w.webTraps.length; i++) {
        const wt = w.webTraps[i];
        if (!wt) continue;
        const x0 = wt.x * S + 2;
        const y0 = wt.y * S + 2;
        const x1 = (wt.x + 1) * S - 2;
        const y1 = (wt.y + 1) * S - 2;
        const xm = (x0 + x1) * 0.5;
        const ym = (y0 + y1) * 0.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.moveTo(x1, y0); ctx.lineTo(x0, y1);
        ctx.moveTo(xm, y0); ctx.lineTo(xm, y1);
        ctx.moveTo(x0, ym); ctx.lineTo(x1, ym);
        ctx.stroke();
      }
    }
    if (hasDarksign) {
      const cem = w.cemetery;
      const cx = (((cem.x0 + cem.x1) * 0.5) || (cem.cx || 0)) * S + S * 0.5;
      const cy = (((cem.y0 + cem.y1) * 0.5) || (cem.cy || 0)) * S + S * 0.5;
      const pulse = 0.60 + Math.sin(fc * 0.08) * 0.25;
      ctx.strokeStyle = `rgba(249, 115, 22, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(cx, cy, S * 0.95, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.arc(cx, cy, S * 0.74, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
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
        const safeMerchText = Sim.sanitizeSpeechText ? Sim.sanitizeSpeechText(md.speechText, 64) : String(md.speechText);
        if (safeMerchText) {
          ctx.font = 'bold 7px sans-serif';
          if (md._speechCachedText !== safeMerchText || !md._speechBoxW) {
            md._speechCachedText = safeMerchText;
            md._speechBoxW = Math.ceil(ctx.measureText(safeMerchText).width) + 8;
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
          ctx.fillText(safeMerchText, cx, by + bh * 0.5 + 0.5);
        }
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

  function spawnSmiteFx(gx, gy, isDarkSmite = false) {
    const fx = smiteFx[smiteFxHead];
    smiteFxHead = (smiteFxHead + 1) % MAX_SMITE_FX;
    fx.active = true;
    fx.gx = gx;
    fx.gy = gy;
    fx.elapsed = 0;
    fx.boltDur = 0.45;
    fx.flashDur = 0.18;
    fx.sparksDone = false;
    fx.isDarkSmite = Boolean(isDarkSmite);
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
        spawnSmiteFx(sm.x, sm.y, sm.isDarkSmite);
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
        ctx.strokeStyle = pass === 0 ? (fx.isDarkSmite ? '#dc2626' : '#38bdf8') : (fx.isDarkSmite ? '#ffe4e6' : '#ffffff');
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
      ctx.strokeStyle = fx.isDarkSmite ? '#f87171' : '#bae6fd';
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
      // Subtle eave shadow along north/side footprint + stepped 4px SE grounding shadow band
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x + 2, y + 2, pw, ph * 0.72);
      ctx.fillStyle = 'rgba(4,6,10,0.30)';
      ctx.fillRect(x + 2, y + ph - 1, pw, 1);
      ctx.fillStyle = 'rgba(4,6,10,0.18)';
      ctx.fillRect(x + 2, y + ph, pw, 1);
      ctx.fillStyle = 'rgba(4,6,10,0.10)';
      ctx.fillRect(x + 2, y + ph + 1, pw, 1);
      ctx.fillStyle = 'rgba(4,6,10,0.04)';
      ctx.fillRect(x + 2, y + ph + 2, pw, 1);
      ctx.fillStyle = 'rgba(4,6,10,0.18)';
      ctx.fillRect(x + pw, y + 3, 2, ph - 2);

      const allowWsSmoke = App.enhancedVisuals !== false && !(App.camera && App.camera.zoom <= 1.15 && App.simSpeed >= 10);
      if (ws.kind === 'smithy') {
        // Rustic dark-timber lean-to roof leaving the Bloomery/Anvil/Armory/Ledger bay clearly visible below
        const roofH = ph * 0.44;
        ctx.fillStyle = '#3b2618';
        ctx.fillRect(x, y, pw, roofH);
        ctx.fillStyle = '#5c3c24';
        ctx.fillRect(x + 1, y + 1, pw - 2, roofH * 0.48);
        ctx.fillStyle = '#271a11';
        ctx.fillRect(x, y + roofH * 0.50, pw, 2);
        // Stone forge chimney stack above the Bloomery bay + warm hearth vent glow
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x + S * 1.15, y - 3, S * 0.72, S * 0.78);
        ctx.fillStyle = '#334155';
        ctx.fillRect(x + S * 1.15 + 1, y - 2, S * 0.72 - 2, 3);
        ctx.fillStyle = `rgba(249, 115, 22, ${0.46 + pulse * 0.28})`;
        ctx.fillRect(x + S * 1.24, y + roofH - 2, S * 0.54, S * 0.24);
        if (allowWsSmoke && frameMod === ((i * 9 + 3) & 31)) {
          spawnParticle(1, x + S * 1.50, y - 3, 0.12, -0.45, 44, 3.0, 0);
        }
      } else if (ws.kind === 'smokehouse') {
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
        if (allowWsSmoke && frameMod === ((i * 7) & 31)) {
          spawnParticle(1, x + pw * 0.62 + S * 0.32, y - 3, 0.14, -0.42, 48, 3.2, 0);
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
        // Tiered exterior stacked wooden crates along south eaves (0=empty, 1=low, 2=med, 3=full)
        const sCore = w.grid && w.grid[ws.cy] && w.grid[ws.cy][ws.cx];
        const sCap = (sCore && sCore.type && sCore.type.cap) || 220;
        const sUsed = (sCore && sCore.storage && w.getStorageUsed) ? w.getStorageUsed(sCore.storage) : 0;
        const sTier = Sim.getVisualStoreFillTier ? Sim.getVisualStoreFillTier(sUsed, sCap) : (sUsed > 0 ? 1 : 0);
        if (sTier >= 1) {
          ctx.fillStyle = '#92400e';
          ctx.fillRect(x + 2, y + ph * 0.66, S * 0.55, S * 0.50);
          ctx.fillStyle = '#b45309';
          ctx.fillRect(x + 3, y + ph * 0.66 + 1, S * 0.55 - 2, 2);
        }
        if (sTier >= 2) {
          ctx.fillStyle = '#92400e';
          ctx.fillRect(x + pw - S * 0.62, y + ph * 0.66, S * 0.55, S * 0.50);
          ctx.fillStyle = '#b45309';
          ctx.fillRect(x + pw - S * 0.62 + 1, y + ph * 0.66 + 1, S * 0.55 - 2, 2);
        }
        if (sTier >= 3) {
          ctx.fillStyle = '#d97706';
          ctx.fillRect(x + pw * 0.5 - S * 0.28, y + ph * 0.64, S * 0.56, S * 0.44);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(x + pw * 0.5 - S * 0.24, y + ph * 0.64 + 1, S * 0.48, 2);
        }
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
        if (allowWsSmoke && frameMod === ((i * 11 + 5) & 31)) {
          spawnParticle(1, x + pw * 0.5, y + 1, 0.08, -0.5, 42, 2.8, 0);
        }
      } else if (ws.kind === 'grain_silo') {
        // Cylindrical timber-and-stone Grain Silo with conical roof, iron hoops & live fill gauge
        const scx = x + pw * 0.5;
        ctx.fillStyle = '#475569';
        ctx.fillRect(x + 2, y + ph * 0.56, pw - 4, ph * 0.40);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(x + S * 0.35, y + S * 0.55, pw - S * 0.70, ph - S * 0.85);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(x + S * 0.55, y + S * 0.55, pw - S * 1.30, ph - S * 0.85);
        // Iron hoop bands
        ctx.fillStyle = '#334155';
        ctx.fillRect(x + S * 0.35, y + S * 0.95, pw - S * 0.70, 2);
        ctx.fillRect(x + S * 0.35, y + S * 1.50, pw - S * 0.70, 2);
        ctx.fillRect(x + S * 0.35, y + S * 2.05, pw - S * 0.70, 2);
        // Conical shingled roof cap
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(scx, y - 3);
        ctx.lineTo(x + pw - 2, y + S * 0.72);
        ctx.lineTo(x + 2, y + S * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.moveTo(scx, y - 2);
        ctx.lineTo(scx + 2, y + S * 0.70);
        ctx.lineTo(x + 4, y + S * 0.70);
        ctx.closePath();
        ctx.fill();
        // South loading chute & live fill gauge bar
        ctx.fillStyle = '#78350f';
        ctx.fillRect(scx - S * 0.34, y + ph - S * 0.52, S * 0.68, S * 0.42);
        const coreT = w.grid && w.grid[ws.cy] && w.grid[ws.cy][ws.cx];
        const gCap = (coreT && coreT.type && coreT.type.cap) || 240;
        const gUsed = (coreT && coreT.storage && w.getStorageUsed) ? w.getStorageUsed(coreT.storage) : 0;
        const gPct = gCap > 0 ? Math.min(1, gUsed / gCap) : 0;
        const gBarW = pw - S * 0.8;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(x + S * 0.4, y + ph - 5, gBarW, 3);
        ctx.fillStyle = gPct >= 0.80 ? '#22c55e' : '#eab308';
        ctx.fillRect(x + S * 0.4, y + ph - 5, Math.round(gBarW * gPct), 3);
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
      } else if (ws.kind === 'works_office') {
        // Foreman's Works Office: slate roof, drafting table & tool rack
        ctx.fillStyle = '#475569';
        ctx.fillRect(x, y, pw, ph * 0.56);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x + 1, y + 1, pw - 2, ph * 0.26);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(x + pw * 0.5 - 3, y + ph * 0.22, 6, 3);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(x + 4, y + ph * 0.60, S * 0.9, S * 0.45);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(x + 6, y + ph * 0.62, S * 0.6, S * 0.26);
      } else if (ws.kind === 'tally_house') {
        // Quartermaster's Tally House: warm timber roof, ledger desk & ration crates
        ctx.fillStyle = '#78350f';
        ctx.fillRect(x, y, pw, ph * 0.56);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(x + 1, y + 1, pw - 2, ph * 0.26);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(x + pw * 0.5 - 3, y + ph * 0.22, 6, 3);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(x + 4, y + ph * 0.62, S * 0.52, S * 0.40);
        ctx.fillRect(x + pw - S * 0.62, y + ph * 0.62, S * 0.52, S * 0.40);
      } else if (ws.kind === 'watchhouse') {
        // Watch Captain's Watchhouse: slate-blue roof, weapon rack & patrol board
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(x, y, pw, ph * 0.56);
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(x + 1, y + 1, pw - 2, ph * 0.26);
        ctx.fillStyle = '#bfdbfe';
        ctx.fillRect(x + pw * 0.5 - 3, y + ph * 0.22, 6, 3);
        ctx.fillStyle = '#334155';
        ctx.fillRect(x + 4, y + ph * 0.62, S * 0.72, S * 0.40);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x + 6, y + ph * 0.64, 2, S * 0.34);
        ctx.fillRect(x + 10, y + ph * 0.64, 2, S * 0.34);
      }

      // Crisp 1px slate roof outline
      const outlineH = ws.kind === 'smithy' ? ph * 0.44 : (ws.kind === 'masons_yard' ? ph * 0.46 : ph * 0.62);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, outlineH);
      ctx.restore();
    }
  }

  function drawLaundryLines(S, runMicroAnims = true) {
    const w = App.world;
    if (!w || !w.laundryLines || w.laundryLines.length === 0 || !ctx) return;
    const cam = App.camera;
    const minX = cam ? Math.floor(cam.x) - 2 : 0;
    const maxX = cam ? Math.ceil(cam.x + cam.w) + 2 : (w.w || 999);
    const minY = cam ? Math.floor(cam.y) - 2 : 0;
    const maxY = cam ? Math.ceil(cam.y + cam.h) + 2 : (w.h || 999);
    const isStorm = w.weather === 'Rain' || w.weather === 'Snow';
    const windSpeed = Number.isFinite(w.windSpeed) ? w.windSpeed : 0.2;
    const tick = w.tickCount || 0;
    const swayRate = 0.08 * (1 + windSpeed * 1.4);
    const swayAmp = 0.7 + windSpeed * 1.2;

    for (let i = 0; i < w.laundryLines.length; i++) {
      const ln = w.laundryLines[i];
      if (!ln) continue;
      if (Math.max(ln.x1, ln.x2) < minX || Math.min(ln.x1, ln.x2) > maxX ||
          Math.max(ln.y1, ln.y2) < minY || Math.min(ln.y1, ln.y2) > maxY) {
        continue;
      }
      const p1x = (ln.x1 + 0.5) * S;
      const p1y = (ln.y1 + 0.34) * S;
      const p2x = (ln.x2 + 0.5) * S;
      const p2y = (ln.y2 + 0.34) * S;
      const midX = (p1x + p2x) * 0.5;
      const sag = Math.min(6.0, 2.2 + (ln.gap || 2) * 0.75);
      const ctrlY = (p1y + p2y) * 0.5 + sag;

      ctx.save();
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.82)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(p1x, p1y);
      ctx.quadraticCurveTo(midX, ctrlY, p2x, p2y);
      ctx.stroke();

      // Hide garments during Rain/Snowstorms (bare rope remains)
      if (!isStorm && ln.garments && ln.garments.length > 0) {
        const gs = ln.garments;
        for (let gi = 0; gi < gs.length; gi++) {
          const g = gs[gi];
          if (!g) continue;
          const t = g.t;
          const inv = 1 - t;
          const gx = inv * inv * p1x + 2 * inv * t * midX + t * t * p2x;
          const gy = inv * inv * p1y + 2 * inv * t * ctrlY + t * t * p2y;
          const sway = runMicroAnims
            ? Math.sin(tick * swayRate + (ln.phase || 0) + gi * 1.45) * swayAmp
            : 0;
          const gw = g.w || 2.6;
          const gh = g.h || 3.2;
          ctx.fillStyle = g.color || '#e7e5e4';
          ctx.beginPath();
          ctx.moveTo(gx - gw * 0.5, gy);
          ctx.lineTo(gx + gw * 0.5, gy);
          ctx.lineTo(gx + gw * 0.5 + sway, gy + gh);
          ctx.lineTo(gx - gw * 0.5 + sway, gy + gh);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
          ctx.lineWidth = 0.6;
          ctx.stroke();
          // Tiny clothespin pip
          ctx.fillStyle = '#a8a29e';
          ctx.fillRect(gx - 0.5, gy - 0.8, 1.0, 1.2);
        }
      }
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
    } else if (kind === 'dice_table' || kind === 'hnefatafl_table' || kind === 'quoits_pit' ||
               kind === 'story_firepit' || kind === 'sparring_dummy' || kind === 'maypole') {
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
    const overlayOn = Boolean(App.showZoneOverlay);
    const hasDrag = Boolean(App.zoneDrag && App.zoneDrag.active);
    if (!overlayOn && !hasDrag) return;

    const ZMETA = Sim.ZONE_META;
    if (!ZMETA) return;
    const W = w.w;
    const H = w.h;

    if (overlayOn && (w._zonedTileCount > 0 || w._clearTileCount > 0)) {
      if (w._zoneOverlayDirty || _zoneOverlayWorldRef !== w) {
        bakeZoneOverlayCache(w, S);
      }
      if (_zoneOverlayCanvas) {
        if (!planningOpen) {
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
    if (App.world) syncMarksPopupsFromWorld(App.world);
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
    if (!tool || !App.world) return;
    const ld = App.lineDrag;
    const dr = App.decorRemoveDrag;
    const isLineDragging = Boolean(ld && ld.active && ld.tool === tool);
    const isDecorDragging = Boolean(dr && dr.active && tool === 'remove_decor');
    if (!isLineDragging && !isDecorDragging && (App.hoverX < 0 || App.hoverY < 0)) return;
    const tx = App.hoverX;
    const ty = App.hoverY;
    const drawOverlayBadge = (label, anchorX, anchorY, stroke, fill, textColor) => {
      const W = App.world.w || 1;
      const H = App.world.h || 1;
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 12;
      const th = 16;
      const lx = Math.max(2, Math.min(W * S - tw - 2, anchorX));
      const ly = Math.max(2, Math.min(H * S - th - 2, anchorY));
      ctx.fillStyle = fill;
      ctx.fillRect(lx, ly, tw, th);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 0.5, ly + 0.5, tw - 1, th - 1);
      ctx.fillStyle = textColor;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(label, lx + tw * 0.5, ly + th * 0.5 + 0.5);
    };

    // Box-drag Remove Decor tool preview (strictly cosmetic decor & fences; protects roads, buildings, civic props)
    if (tool === 'remove_decor') {
      ctx.save();
      if (isDecorDragging) {
        const x0 = Math.min(dr.startX, dr.curX);
        const y0 = Math.min(dr.startY, dr.curY);
        const x1 = Math.max(dr.startX, dr.curX);
        const y1 = Math.max(dr.startY, dr.curY);
        const rx = x0 * S;
        const ry = y0 * S;
        const rw = (x1 - x0 + 1) * S;
        const rh = (y1 - y0 + 1) * S;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.20)';
        ctx.fillRect(rx, ry, rw, rh);
        const matches = App.world.getRemovableDecorInRect
          ? App.world.getRemovableDecorInRect(x0, y0, x1, y1, _decorRemoveBuf)
          : [];
        for (let i = 0; i < matches.length; i++) {
          const p = matches[i];
          ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
          ctx.strokeStyle = '#fca5a5';
          ctx.lineWidth = 2;
          ctx.fillRect(p.x0 * S, p.y0 * S, (p.w || 1) * S, (p.h || 1) * S);
          ctx.strokeRect(p.x0 * S + 1, p.y0 * S + 1, (p.w || 1) * S - 2, (p.h || 1) * S - 2);
        }
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
        ctx.setLineDash([]);
        drawOverlayBadge(
          `Remove ${matches.length} decor`,
          dr.curX * S + S + 6,
          dr.curY * S + S + 6,
          '#ef4444',
          'rgba(69, 10, 10, 0.92)',
          '#fecaca'
        );
      } else {
        const hoverProp = App.world.getPlayerPropAt ? App.world.getPlayerPropAt(tx, ty) : null;
        const removable = Boolean(hoverProp && App.world.isRemovableDecorProp && App.world.isRemovableDecorProp(hoverProp));
        if (removable) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2;
          ctx.fillRect(hoverProp.x0 * S, hoverProp.y0 * S, hoverProp.w * S, hoverProp.h * S);
          ctx.strokeRect(hoverProp.x0 * S + 1, hoverProp.y0 * S + 1, hoverProp.w * S - 2, hoverProp.h * S - 2);
          drawOverlayBadge(`Remove ${hoverProp.name}`, hoverProp.x0 * S, hoverProp.y0 * S - 20, '#ef4444', 'rgba(69, 10, 10, 0.92)', '#fecaca');
        } else {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.72)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 2]);
          ctx.fillRect(tx * S, ty * S, S, S);
          ctx.strokeRect(tx * S + 0.5, ty * S + 0.5, S - 1, S - 1);
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
      return;
    }

    // Orthogonal line-drag ghost preview for Roads & Fences
    if (isLineDragging && Sim.computeDragLineTiles) {
      const def = App.world.getPlaceableDef ? App.world.getPlaceableDef(tool) : null;
      if (!def) return;
      const pts = Sim.computeDragLineTiles(ld.startX, ld.startY, ld.curX, ld.curY, ld.primaryAxis, _linePreviewBuf);
      const unitCost = App.world.getEffectivePlaceableCost ? App.world.getEffectivePlaceableCost(tool) : (def.cost || 0);
      let remMarks = App.world.civicMarks || 0;
      let validCount = 0;
      let blockedCount = 0;
      let totalCost = 0;

      // Track valid flags per index (zero-alloc pre-allocated flat array)
      const validFlags = _lineValidFlags;
      for (let i = 0; i < pts.length; i++) validFlags[i] = 0;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const reason = App.world.getPlaceableBlockReason ? App.world.getPlaceableBlockReason(tool, pt.x, pt.y, App.npcs) : '';
        const placeable = reason === '' && (App.world.inBounds ? App.world.inBounds(pt.x, pt.y) : true);
        if (placeable && remMarks >= unitCost) {
          validFlags[i] = 1;
          validCount++;
          remMarks -= unitCost;
          totalCost += unitCost;
        } else {
          blockedCount++;
        }
      }

      ctx.save();
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        if (App.world.inBounds && !App.world.inBounds(pt.x, pt.y)) continue;
        const ok = validFlags[i] === 1;
        ctx.fillStyle = ok ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.42)';
        ctx.strokeStyle = ok ? '#34d399' : '#f87171';
        ctx.lineWidth = 1.6;
        ctx.fillRect(pt.x * S, pt.y * S, S, S);
        ctx.strokeRect(pt.x * S + 0.5, pt.y * S + 0.5, S - 1, S - 1);
        if (tool === 'decor_fence') {
          let fMask = getTimberFenceMask(App.world, pt.x, pt.y);
          // Connect seamlessly to adjacent valid preview tiles in the line
          for (let j = 0; j < pts.length; j++) {
            if (j === i || validFlags[j] !== 1) continue;
            const o = pts[j];
            if (o.x === pt.x && o.y === pt.y - 1) fMask |= 1;
            else if (o.x === pt.x + 1 && o.y === pt.y) fMask |= 2;
            else if (o.x === pt.x && o.y === pt.y + 1) fMask |= 4;
            else if (o.x === pt.x - 1 && o.y === pt.y) fMask |= 8;
          }
          ctx.globalAlpha = ok ? 0.90 : 0.45;
          blitPropSprite(ctx, FENCE_SPRITE_KEYS[fMask], pt.x * S, pt.y * S, S);
          ctx.globalAlpha = 1.0;
        } else if (tool === 'player_road') {
          ctx.globalAlpha = ok ? 0.72 : 0.35;
          ctx.fillStyle = '#9a805e';
          ctx.fillRect(pt.x * S + 2, pt.y * S + 2, S - 4, S - 4);
          ctx.fillStyle = '#b49d7c';
          ctx.fillRect(pt.x * S + 4, pt.y * S + 5, 3, 2);
          ctx.fillRect(pt.x * S + S - 7, pt.y * S + S - 6, 3, 2);
          ctx.globalAlpha = 1.0;
        }
      }
      const baseName = tool === 'player_road' ? 'road' : 'fence';
      let readout = `${validCount} ${baseName}${validCount === 1 ? '' : 's'}`;
      if (totalCost > 0) readout += ` • ${totalCost} Marks`;
      if (blockedCount > 0) readout += ` • ${blockedCount} blocked`;
      const toneErr = validCount === 0;
      drawOverlayBadge(
        readout,
        ld.curX * S + S + 6,
        ld.curY * S + S + 6,
        toneErr ? '#ef4444' : '#34d399',
        toneErr ? 'rgba(69, 10, 10, 0.92)' : 'rgba(6, 78, 59, 0.92)',
        toneErr ? '#fecaca' : '#d1fae5'
      );
      ctx.restore();
      return;
    }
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
      } else if (mProp.kind === 'wood_gate') {
        const gMask = getTimberFenceMask(App.world, tx, ty, mProp.x0, mProp.y0);
        const isV = Boolean((gMask & 5) && !(gMask & 10));
        ctx.globalAlpha = ok ? 0.90 : 0.45;
        blitPropSprite(ctx, isV ? 'wood_gate_v' : 'wood_gate_h', tx * S, ty * S, S);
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
    } else if (tool === 'wood_gate') {
      const gMask = getTimberFenceMask(App.world, tx, ty);
      const isV = Boolean((gMask & 5) && !(gMask & 10));
      ctx.globalAlpha = ok ? 0.90 : 0.45;
      blitPropSprite(ctx, isV ? 'wood_gate_v' : 'wood_gate_h', tx * S, ty * S, S);
      ctx.globalAlpha = 1.0;
    } else if (tool === 'player_road') {
      ctx.globalAlpha = ok ? 0.72 : 0.35;
      ctx.fillStyle = '#9a805e';
      ctx.fillRect(tx * S + 2, ty * S + 2, S - 4, S - 4);
      ctx.fillStyle = '#b49d7c';
      ctx.fillRect(tx * S + 4, ty * S + 5, 3, 2);
      ctx.fillRect(tx * S + S - 7, ty * S + S - 6, 3, 2);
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

    return {
      spawnFloatingLabel,
      clearFloatingLabels,
      spawnZoneFlash,
      clearZoneFlashes,
      drawEstatePerimeterEdges,
      drawEstateTurfHighlights,
      drawDangerForecastView,
      drawTurfStoryView,
      drawSelectionBoxes,
      drawEurekaRings,
      drawDeathMarkers,
      drawChroniclePings,
      drawActivePlaceableAnims,
      drawSpecialGuestOverlays,
      drawMarketDay,
      drawTomatoThrows,
      drawScorchMarks,
      drawDroppedCoins,
      drawPatrolSurgeOverlay,
      drawSmiteStrikes,
      drawIndustrialWorkshops,
      drawLaundryLines,
      drawAnvilDrops,
      drawDistrictZonesOverlay,
      drawZoneFlashes,
      drawFloatingLabels,
      drawPlacementGhost,
      drawFrontierOverlay,
      drawStoryLegend,
      DANGER_LEGEND_LABELS,
      DANGER_LEGEND_COLORS,
      TURF_LEGEND_LABELS,
      TURF_LEGEND_COLORS,
      clearTomatoFx,
      clearAnvilFx,
      spawnAnvilFx,
      clearSmiteFx,
      spawnSmiteFx,
      _floatLabelsPool: floatLabels,
      _zoneFlashesPool: zoneFlashes,
      _tomatoFxPool: tomatoFx,
      _anvilFxPool: anvilFx,
      _smiteFxPool: smiteFx
    };
  };
})();
