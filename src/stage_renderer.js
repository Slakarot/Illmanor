// src/stage_renderer.js — Sim.StageRenderer (v2.2.2)
// True 256x144 offscreen pixel-buffer Chronicle Stage engine:
// - Zero floating podium disks (continuous chunky terrain strips)
// - Unified 1px outer-silhouette actor sprites via reusable 64x64 scratch buffer
// - GBA Fire Emblem alternating Two-Way Clash Engine (windup -> dash -> hitstop -> white flash -> dmg popup)
// - Town of Salem theatrical crime cutscenes (dark vignette -> stalk glint -> crimson/white impact silhouette)
window.Sim = window.Sim || {};

(() => {
  'use strict';

  const STAGE_W = 256;
  const STAGE_H = 144;
  const ACTOR_BUF_SIZE = 64;
  const BASE_FOOT_Y = 120;
  const GROUND_TOP_Y = 114;

  // Reusable offscreen pixel buffers (allocated lazily once at first render)
  let _stageBuf = null;
  let _stageCtx = null;
  let _actorBuf = null;
  let _actorCtx = null;
  let _silOutImg = null;
  let _tmpBuf = null;
  let _tmpCtx = null;
  // Zero-allocation per-frame telemetry hooks bound strictly during drawStageScene()
  let _activeTel = null;
  let _activeActorSnap = null;
  let _activeTargetSnap = null;
  let _activeActorCSnap = null;
  let _activeStageFrame = 0;
  const _stageCombatOut = { famBase: 0, famKind: 0, weap: 0, off: 0 };

  function ensureBuffers(fallbackCtx) {
    if (_stageBuf && _actorBuf) return true;
    if (typeof document !== 'undefined' && document.createElement) {
      _stageBuf = document.createElement('canvas');
      _stageBuf.width = STAGE_W;
      _stageBuf.height = STAGE_H;
      _stageCtx = _stageBuf.getContext ? _stageBuf.getContext('2d') : null;
      if (_stageCtx) _stageCtx.imageSmoothingEnabled = false;

      _actorBuf = document.createElement('canvas');
      _actorBuf.width = ACTOR_BUF_SIZE;
      _actorBuf.height = ACTOR_BUF_SIZE;
      _actorCtx = _actorBuf.getContext ? _actorBuf.getContext('2d', { willReadFrequently: true }) : null;
      if (_actorCtx) _actorCtx.imageSmoothingEnabled = false;

      _tmpBuf = document.createElement('canvas');
      _tmpBuf.width = ACTOR_BUF_SIZE;
      _tmpBuf.height = ACTOR_BUF_SIZE;
      _tmpCtx = _tmpBuf.getContext ? _tmpBuf.getContext('2d', { willReadFrequently: true }) : null;
    }
    if (!_stageCtx && fallbackCtx) _stageCtx = fallbackCtx;
    return Boolean(_stageCtx);
  }

  // --- Shared genetics/palette accessors from Sim.Appearances (zero duplication) ---
  function A() { return Sim.Appearances || {}; }
  function hasTrait(subj, id) {
    const fn = A().subjectHasTrait;
    if (fn) return fn(subj, id);
    if (!subj || !id) return false;
    if (typeof subj.hasTrait === 'function') return Boolean(subj.hasTrait(id));
    if (subj.traitSet && subj.traitSet[id]) return true;
    return Array.isArray(subj.traits) && subj.traits.indexOf(id) >= 0;
  }
  function hexShift(hex, delta) {
    const fn = A().hexShift;
    return fn ? fn(hex, delta) : hex;
  }
  function blendHairColor3(hairColorIdx, isElder, ageDays) {
    const fn = A().blendHairColor;
    if (fn) return fn(hairColorIdx, isElder, ageDays);
    const pals = A().HAIR_PALETTES;
    return (pals && pals[hairColorIdx]) || ['#3d2a1d', '#5c402c', '#24170f'];
  }
  function unpack(bits) {
    const fn = A().unpackLookBits;
    return fn ? fn(bits) : { skin: 1, hairColor: 1, hairStyle: 1, facialHair: 0, eyeColor: 0, faceShape: 0, browNose: 0, freckles: 0, isFemale: 0 };
  }
  function legacyLook(id, name) {
    const fn = A().deriveLegacyLookBits;
    return fn ? fn(id, name) : 0;
  }

  // Exact Portrait-to-Stage Appearance Parity helper (shared by drawStageFigure & verification tests)
  function resolveStageAppearance(snap) {
    const app = A();
    const s = snap || {};
    const bits = (s.lookBits >>> 0) || legacyLook(s.id || 1, s.name || 'A');
    const lk = unpack(bits);
    const stage = (typeof s.getStage === 'function') ? s.getStage() : (s.stage || 'Adult');
    const isChild = stage === 'Child' || stage === 'child';
    const isElder = stage === 'Elder' || stage === 'elder';
    const ageDays = typeof s.ageDays === 'number' ? s.ageDays : (isElder ? 76 : (isChild ? 6 : 28));
    const skinPalette = (app.SKIN_PALETTES && app.SKIN_PALETTES[lk.skin]) || ['#d6a47c', '#e6be98', '#a87654', '#7a5236'];
    const hairPalette = blendHairColor3(lk.hairColor, isElder, ageDays);
    const eyeColor = (app.EYE_COLORS && app.EYE_COLORS[lk.eyeColor]) || '#334155';
    const calling = s.geniusRole || s.calling || (isChild ? 'Youth' : 'Villager');
    const tunicColor = (app.CALLING_TUNIC && app.CALLING_TUNIC[calling]) || s.color || '#5a5047';
    const isFemale = Boolean(lk.isFemale);
    const facialHair = (!isChild && !isFemale) ? (lk.facialHair | 0) : 0;
    const hairStyle = lk.hairStyle | 0;
    const hasLongHair = (hairStyle === 6 || hairStyle === 7 || hairStyle === 8 || hairStyle === 10 || hairStyle === 11);
    return {
      skinPalette,
      hairPalette,
      hairColor: hairPalette[0],
      hairHi: hairPalette[1],
      hairShadow: hairPalette[2],
      hairStyle,
      hasLongHair,
      facialHair,
      beardColor: hairPalette[0],
      eyeColor,
      isFemale,
      isChild,
      isElder,
      calling,
      tunicColor
    };
  }

  // Distance-driven 4-frame locomotion step index (zero sliding!)
  function computeStepIdx(x, moveStartX, stridePx = 4) {
    const sp = Math.max(1, stridePx | 0);
    return (((Math.abs(Math.round(x) - Math.round(moveStartX)) / sp) | 0) & 3);
  }

  // Explicit indoor/outdoor metadata for every backdrop (ZERO full-screen weather indoors!)
  const BACKDROP_META = {
    wood_cabin:    { isIndoor: true },
    stone_manor:   { isIndoor: true },
    mead_hall:     { isIndoor: true },
    moot_hall:     { isIndoor: true },
    stone_gaol:    { isIndoor: true },
    stone_morgue:  { isIndoor: true },
    town_plaza:    { isIndoor: false },
    homestead_yard:{ isIndoor: false },
    forest:        { isIndoor: false },
    riverbank:     { isIndoor: false },
    cemetery:      { isIndoor: false },
    dueling_arena: { isIndoor: false }
  };
  function isBackdropIndoor(bd) {
    const m = BACKDROP_META[bd];
    return Boolean(m && m.isIndoor);
  }

  // Non-overlapping Moot Hall architectural rects (0px overlap guaranteed!)
  const MOOT_BANNER_RECTS = [
    { x: 36, y: 26, w: 14, h: 46 },
    { x: 204, y: 26, w: 14, h: 46 }
  ];
  const MOOT_WINDOW_RECTS = [
    { x: 84, y: 30, w: 22, h: 34 },
    { x: 156, y: 30, w: 22, h: 34 }
  ];

  // Window pane glass renderer with weather strictly clipped INSIDE window bounds
  function drawWindowGlassWithWeather(c, wx, wy, ww, wh, isNight, isRain, isSnow, t) {
    px(c, wx - 2, wy - 2, ww + 4, wh + 4, '#1e2430');
    const skyCol = isNight ? '#131d36' : (isRain ? '#334155' : (isSnow ? '#64748b' : '#7dd3fc'));
    px(c, wx, wy, ww, wh, skyCol);
    if ((isRain || isSnow) && c.save && c.clip && c.beginPath && c.rect) {
      c.save();
      c.beginPath();
      c.rect(wx | 0, wy | 0, ww | 0, wh | 0);
      c.clip();
      if (isRain) {
        for (let i = 0; i < 6; i++) {
          const rx = wx + ((hashInt(i * 17 + wx) + (t * 48 | 0)) % ww);
          const ry = wy + ((hashInt(i * 29 + wy) + (t * 92 | 0)) % wh);
          pxLine(c, rx, ry, rx - 2, ry + 5, '#93c5fd', 1);
        }
      } else if (isSnow) {
        for (let i = 0; i < 6; i++) {
          const sx = wx + ((hashInt(i * 19 + wx) + (t * 14 | 0)) % ww);
          const sy = wy + ((hashInt(i * 31 + wy) + (t * 28 | 0)) % wh);
          px(c, sx, sy, 2, 2, '#f8fafc');
        }
      }
      c.restore();
    }
    // Cross muntins ON TOP of clipped weather
    px(c, wx + (ww >> 1) - 1, wy, 2, wh, '#2b1a0e');
    px(c, wx, wy + (wh >> 1) - 1, ww, 2, '#2b1a0e');
    px(c, wx - 2, wy + wh, ww + 4, 2, '#475569');
  }

  // --- Pure integer pixel math & easing helpers ---
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function segU(t, s, e) { return e <= s ? 1 : clamp01((t - s) / (e - s)); }
  function easeOutCubic(u) { const p = 1 - u; return 1 - p * p * p; }
  function easeInOutQuad(u) { return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }
  function hashInt(n) {
    let x = (n | 0) ^ 0x9e3779b9;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return ((x ^ (x >>> 16)) >>> 0);
  }

  // Strict integer pixel primitives (zero sub-pixel fuzz, zero gradients, zero round caps)
  function px(c, x, y, w, h, col) {
    if (!c || w <= 0 || h <= 0) return;
    c.fillStyle = col;
    c.fillRect(x | 0, y | 0, w | 0, h | 0);
  }

  function pxLine(c, x0, y0, x1, y1, col, th = 1) {
    let ix0 = x0 | 0, iy0 = y0 | 0;
    const ix1 = x1 | 0, iy1 = y1 | 0;
    const dx = Math.abs(ix1 - ix0), sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0), sy = iy0 < iy1 ? 1 : -1;
    const t = Math.max(1, th | 0);
    const off = (t >> 1);
    let err = dx + dy;
    c.fillStyle = col;
    for (let guard = 0; guard < 512; guard++) {
      c.fillRect(ix0 - off, iy0 - off, t, t);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = err << 1;
      if (e2 >= dy) { err += dy; ix0 += sx; }
      if (e2 <= dx) { err += dx; iy0 += sy; }
    }
  }

  // Ordered 2x2 Bayer dither band fill (authentic GBA shading transitions)
  const BAYER_2X2 = [0, 2, 3, 1];
  function pxDitherRect(c, x, y, w, h, colA, colB, level4) {
    const ix = x | 0, iy = y | 0, iw = w | 0, ih = h | 0;
    if (level4 <= 0) { px(c, ix, iy, iw, ih, colA); return; }
    if (level4 >= 4) { px(c, ix, iy, iw, ih, colB); return; }
    px(c, ix, iy, iw, ih, colA);
    c.fillStyle = colB;
    for (let py = iy; py < iy + ih; py++) {
      const row = (py & 1) << 1;
      for (let pxX = ix; pxX < ix + iw; pxX++) {
        if (BAYER_2X2[row | (pxX & 1)] < level4) {
          c.fillRect(pxX, py, 1, 1);
        }
      }
    }
  }

  // Dithered concentric radial pixel glow (zero CanvasGradient!)
  function pxDitherGlow(c, cx, cy, r, col, alpha = 0.25) {
    const ir = r | 0, icx = cx | 0, icy = cy | 0;
    c.save();
    c.fillStyle = col;
    const r2Outer = ir * ir;
    const r2Inner = (ir * 0.55) * (ir * 0.55);
    c.globalAlpha = alpha;
    for (let dy = -ir; dy <= ir; dy += 2) {
      for (let dx = -ir; dx <= ir; dx += 2) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= r2Inner) {
          c.fillRect(icx + dx, icy + dy, 2, 2);
        } else if (d2 <= r2Outer && (((dx + dy) >> 1) & 1) === 0) {
          c.fillRect(icx + dx, icy + dy, 1, 1);
        }
      }
    }
    c.restore();
  }

  // Stepped horizontal scanline oval (boot contact shadow & curved pixel details)
  function pxOval(c, cx, cy, rx, ry, col) {
    const icx = cx | 0, icy = cy | 0, irx = Math.max(1, rx | 0), iry = Math.max(1, ry | 0);
    c.fillStyle = col;
    for (let dy = -iry; dy <= iry; dy++) {
      const k = dy / iry;
      const hw = Math.round(irx * Math.sqrt(Math.max(0, 1 - k * k)));
      if (hw > 0) c.fillRect(icx - hw, icy + dy, hw * 2, 1);
    }
  }

  // Crisp 3x5 bitmap pixel font (for floating combat dmg popups & pixel indicators)
  const FONT_3X5 = {
    '0': [0b111,0b101,0b101,0b101,0b111],
    '1': [0b010,0b110,0b010,0b010,0b111],
    '2': [0b111,0b001,0b111,0b100,0b111],
    '3': [0b111,0b001,0b111,0b001,0b111],
    '4': [0b101,0b101,0b111,0b001,0b001],
    '5': [0b111,0b100,0b111,0b001,0b111],
    '6': [0b111,0b100,0b111,0b101,0b111],
    '7': [0b111,0b001,0b010,0b010,0b010],
    '8': [0b111,0b101,0b111,0b101,0b111],
    '9': [0b111,0b101,0b111,0b001,0b111],
    '-': [0b000,0b000,0b111,0b000,0b000],
    '+': [0b000,0b010,0b111,0b010,0b000],
    '!': [0b010,0b010,0b010,0b000,0b010],
    '?': [0b111,0b001,0b010,0b000,0b010],
    ' ': [0,0,0,0,0],
    'A': [0b010,0b101,0b111,0b101,0b101],
    'B': [0b110,0b101,0b110,0b101,0b110],
    'C': [0b111,0b100,0b100,0b100,0b111],
    'D': [0b110,0b101,0b101,0b101,0b110],
    'E': [0b111,0b100,0b110,0b100,0b111],
    'F': [0b111,0b100,0b110,0b100,0b100],
    'G': [0b111,0b100,0b101,0b101,0b111],
    'H': [0b101,0b101,0b111,0b101,0b101],
    'I': [0b111,0b010,0b010,0b010,0b111],
    'J': [0b001,0b001,0b001,0b101,0b111],
    'K': [0b101,0b101,0b110,0b101,0b101],
    'L': [0b100,0b100,0b100,0b100,0b111],
    'M': [0b101,0b111,0b111,0b101,0b101],
    'N': [0b101,0b111,0b111,0b111,0b101],
    'O': [0b111,0b101,0b101,0b101,0b111],
    'P': [0b111,0b101,0b111,0b100,0b100],
    'Q': [0b111,0b101,0b101,0b111,0b001],
    'R': [0b110,0b101,0b110,0b101,0b101],
    'S': [0b111,0b100,0b111,0b001,0b111],
    'T': [0b111,0b010,0b010,0b010,0b010],
    'U': [0b101,0b101,0b101,0b101,0b111],
    'V': [0b101,0b101,0b101,0b101,0b010],
    'W': [0b101,0b101,0b111,0b111,0b101],
    'X': [0b101,0b101,0b010,0b101,0b101],
    'Y': [0b101,0b101,0b010,0b010,0b010],
    'Z': [0b111,0b001,0b010,0b100,0b111],
    '(': [0b010,0b100,0b100,0b100,0b010],
    ')': [0b010,0b001,0b001,0b001,0b010],
    '/': [0b001,0b001,0b010,0b100,0b100],
    ':': [0b000,0b010,0b000,0b010,0b000],
    '.': [0b000,0b000,0b000,0b000,0b010],
    ',': [0b000,0b000,0b000,0b010,0b100],
    '&': [0b010,0b101,0b010,0b101,0b011],
    '%': [0b101,0b001,0b010,0b100,0b101]
  };

  function drawPixelText(c, text, cx, y, col, scale = 1, shadowCol = '#090d16') {
    const str = String(text || '').toUpperCase();
    const s = Math.max(1, scale | 0);
    const charW = 4 * s;
    let x = (cx - Math.floor((str.length * charW - s) / 2)) | 0;
    const iy = y | 0;
    if (shadowCol) {
      c.fillStyle = shadowCol;
      for (let i = 0; i < str.length; i++) {
        const g = FONT_3X5[str[i]];
        if (!g) continue;
        const gx = x + i * charW;
        for (let r = 0; r < 5; r++) {
          const bits = g[r];
          for (let b = 0; b < 3; b++) {
            if (bits & (4 >> b)) c.fillRect(gx + b * s + 1, iy + r * s + 1, s, s);
          }
        }
      }
    }
    c.fillStyle = col;
    for (let i = 0; i < str.length; i++) {
      const g = FONT_3X5[str[i]];
      if (!g) continue;
      const gx = x + i * charW;
      for (let r = 0; r < 5; r++) {
        const bits = g[r];
        for (let b = 0; b < 3; b++) {
          if (bits & (4 >> b)) c.fillRect(gx + b * s, iy + r * s, s, s);
        }
      }
    }
  }

  function drawPixelDmgPopup(c, cx, y, dmg, col = '#fde047') {
    const txt = `-${Math.max(1, Math.round(dmg))}`;
    drawPixelText(c, txt, cx, y, '#090d16', 2, null);
    drawPixelText(c, txt, cx - 1, y - 1, col, 2, '#090d16');
  }

  // --- Backdrop Resolution ---
  function resolveStageBackdrop(world, x, y) {
    if (!world || !world.inBounds || !world.inBounds(x, y)) return 'town_plaza';
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    const t = world.grid && world.grid[y] && world.grid[y][x];
    if (t && T) {
      if (t.type === T.ARENA_SAND || t.type === T.ARENA_POST || (t.arenaId || 0) > 0) return 'dueling_arena';
      if (world.isInsideMootHall && world.isInsideMootHall(x, y)) return 'moot_hall';
      if (world.isInsideTavern && world.isInsideTavern(x, y)) return 'mead_hall';
      if (world.isTileInGaolZone && world.isTileInGaolZone(x, y, 0)) return 'stone_gaol';
      if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(x, y, true)) return 'cemetery';
      if (t.isIndoors && t.roomId > 0) {
        const estId = world.getEstateIdForRoom ? world.getEstateIdForRoom(t.roomId) : 0;
        const est = (estId > 0 && world.getEstateById) ? world.getEstateById(estId) : null;
        if (est && est.isStoneManor) return 'stone_manor';
        return 'wood_cabin';
      }
    }
    if (world.grid && T) {
      const onCobble = Boolean(t && t.type === T.COBBLE_ROAD);
      const lotEst = world.getLotEstateAt ? world.getLotEstateAt(x, y) : 0;
      const structEst = world.getStructureEstateAt ? world.getStructureEstateAt(x, y) : 0;
      let waterNear = 0, treeNear = 0, roadNear = 0, wallNear = 0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx, ny = y + dy;
          if (!world.inBounds(nx, ny)) continue;
          const nt = world.grid[ny][nx];
          if (!nt) continue;
          if (nt.type === T.WATER) waterNear++;
          else if (nt.type === T.TREE || nt.type === T.IRONWOOD_TREE) treeNear++;
          else if (nt.type === T.COBBLE_ROAD) roadNear++;
          else if (nt.type === T.WOOD_WALL || nt.type === T.HARDWOOD_WALL || nt.type === T.STONE_WALL) wallNear++;
        }
      }
      if (waterNear >= 3) return 'riverbank';
      if (onCobble) return 'town_plaza';
      if (lotEst > 0 || structEst > 0 || wallNear >= 2) return 'homestead_yard';
      if (roadNear >= 3) return 'town_plaza';
      if (treeNear >= 4) return 'forest';
    }
    return 'town_plaza';
  }

  // --- Continuous Chunky Pixel Terrain Strip (ZERO floating podium ellipses!) ---
  function getGroundStyle(bd) {
    if (bd === 'wood_cabin' || bd === 'mead_hall') return 'cabin_planks';
    if (bd === 'town_plaza' || bd === 'dueling_arena') return 'cobble_plaza';
    if (bd === 'stone_gaol' || bd === 'stone_manor' || bd === 'moot_hall') return 'stone_dungeon';
    if (bd === 'stone_morgue') return 'morgue_flagstone';
    return 'muddy_turf';
  }

  function drawStageTerrainStrip(c, bd, isSnowGround, isRain) {
    const style = getGroundStyle(bd);
    if (style === 'cabin_planks') {
      const base = bd === 'mead_hall' ? '#5c341d' : '#633c22';
      const dark = bd === 'mead_hall' ? '#3d2010' : '#422512';
      const hi = bd === 'mead_hall' ? '#7a4929' : '#805230';
      px(c, 0, GROUND_TOP_Y - 2, STAGE_W, 2, '#1f1209');
      px(c, 0, GROUND_TOP_Y, STAGE_W, STAGE_H - GROUND_TOP_Y, base);
      for (let py = GROUND_TOP_Y; py < STAGE_H; py += 6) {
        px(c, 0, py, STAGE_W, 1, hi);
        px(c, 0, py + 5, STAGE_W, 1, dark);
        const shift = ((py * 13) % 28);
        for (let pxX = shift; pxX < STAGE_W; pxX += 28) {
          px(c, pxX, py, 1, 6, dark);
          px(c, pxX + 2, py + 2, 1, 1, '#261710');
          px(c, pxX + 25, py + 3, 1, 1, '#261710');
        }
      }
      return;
    }

    if (style === 'cobble_plaza') {
      if (bd === 'dueling_arena') {
        const sand = isSnowGround ? '#cbd5e1' : '#b58d58';
        const sDark = isSnowGround ? '#94a3b8' : '#8a6638';
        const sHi = isSnowGround ? '#e2e8f0' : '#caa46f';
        px(c, 0, GROUND_TOP_Y - 2, STAGE_W, 3, '#3b2412');
        px(c, 0, GROUND_TOP_Y + 1, STAGE_W, STAGE_H - GROUND_TOP_Y, sand);
        pxDitherRect(c, 0, GROUND_TOP_Y + 1, STAGE_W, 4, sHi, sand, 2);
        for (let i = 0; i < 48; i++) {
          const rx = (hashInt(i * 19) % STAGE_W);
          const ry = GROUND_TOP_Y + 3 + (hashInt(i * 31) % 22);
          px(c, rx, ry, 2 + (i & 1), 1, (i & 2) ? sDark : sHi);
        }
        return;
      }
      const cob = isSnowGround ? '#94a3b8' : (isRain ? '#3d4552' : '#57606f');
      const cobHi = isSnowGround ? '#e2e8f0' : (isRain ? '#535e70' : '#737f91');
      const mortar = '#212630';
      px(c, 0, GROUND_TOP_Y - 2, STAGE_W, 2, '#1c2028');
      px(c, 0, GROUND_TOP_Y, STAGE_W, STAGE_H - GROUND_TOP_Y, mortar);
      for (let row = 0; row < 6; row++) {
        const py = GROUND_TOP_Y + row * 5;
        const off = (row & 1) ? 7 : 0;
        for (let bx = -off; bx < STAGE_W; bx += 14) {
          px(c, bx + 1, py + 1, 12, 4, cob);
          px(c, bx + 1, py + 1, 11, 1, cobHi);
          if (isSnowGround && (hashInt(bx * 7 + row) % 3 === 0)) px(c, bx + 2, py, 8, 1, '#f8fafc');
        }
      }
      return;
    }

    if (style === 'stone_dungeon' || style === 'morgue_flagstone') {
      const base = style === 'morgue_flagstone' ? '#364152' : (bd === 'moot_hall' ? '#4b5563' : '#374151');
      const hi = style === 'morgue_flagstone' ? '#4f5e75' : '#64748b';
      const seam = '#141a24';
      px(c, 0, GROUND_TOP_Y - 2, STAGE_W, 2, '#0f141e');
      px(c, 0, GROUND_TOP_Y, STAGE_W, STAGE_H - GROUND_TOP_Y, seam);
      for (let row = 0; row < 5; row++) {
        const py = GROUND_TOP_Y + row * 6;
        const off = (row & 1) ? 11 : 0;
        for (let bx = -off; bx < STAGE_W; bx += 22) {
          px(c, bx + 1, py + 1, 20, 5, base);
          px(c, bx + 1, py + 1, 19, 1, hi);
        }
      }
      if (bd === 'moot_hall') {
        px(c, 22, GROUND_TOP_Y + 2, STAGE_W - 44, 14, '#7f1d1d');
        px(c, 22, GROUND_TOP_Y + 2, STAGE_W - 44, 1, '#f59e0b');
        px(c, 22, GROUND_TOP_Y + 15, STAGE_W - 44, 1, '#f59e0b');
      }
      return;
    }

    // Default: muddy_turf (layered grass edge + earth + pebbles or snow crust)
    const topGrass = isSnowGround ? '#e2e8f0' : (isRain ? '#264d2b' : '#3f7333');
    const midGrass = isSnowGround ? '#cbd5e1' : (isRain ? '#1e3a22' : '#2d5726');
    const soil = isSnowGround ? '#64748b' : '#4a3525';
    const soilDark = isSnowGround ? '#475569' : '#2e1f14';
    px(c, 0, GROUND_TOP_Y - 2, STAGE_W, 3, topGrass);
    for (let gx = 0; gx < STAGE_W; gx += 5) {
      if ((hashInt(gx * 13) & 1) === 0) px(c, gx, GROUND_TOP_Y - 4, 1, 2, topGrass);
    }
    pxDitherRect(c, 0, GROUND_TOP_Y + 1, STAGE_W, 5, topGrass, midGrass, 2);
    px(c, 0, GROUND_TOP_Y + 6, STAGE_W, 5, midGrass);
    pxDitherRect(c, 0, GROUND_TOP_Y + 11, STAGE_W, 4, midGrass, soil, 2);
    px(c, 0, GROUND_TOP_Y + 15, STAGE_W, STAGE_H - (GROUND_TOP_Y + 15), soil);
    for (let i = 0; i < 36; i++) {
      const rx = hashInt(i * 17) % STAGE_W;
      const ry = GROUND_TOP_Y + 14 + (hashInt(i * 23) % 14);
      px(c, rx, ry, 2 + (i & 1), 1, (i & 1) ? soilDark : '#7c6550');
    }
  }

  // --- Pixel-Art Backdrops (11 scenes, pure integer pixel geometry & Bayer dithering) ---
  function drawPixelTree(c, tx, footY, trunkH, foliageCol, hiCol, isPine) {
    px(c, tx - 3, footY - trunkH, 6, trunkH, '#3b2414');
    px(c, tx - 2, footY - trunkH, 2, trunkH, '#54351e');
    if (isPine) {
      for (let tier = 0; tier < 3; tier++) {
        const ty = footY - trunkH - tier * 10 + 4;
        const hw = 14 - tier * 3;
        for (let r = 0; r < 12; r++) {
          const w = Math.max(1, hw - Math.floor((r * hw) / 11));
          px(c, tx - w, ty - r, w * 2, 1, r < 3 ? '#102116' : foliageCol);
          if (r > 3 && r < 10) px(c, tx - w, ty - r, Math.max(1, w >> 1), 1, hiCol);
        }
      }
    } else {
      pxOval(c, tx, footY - trunkH - 6, 13, 10, '#102116');
      pxOval(c, tx, footY - trunkH - 8, 12, 9, foliageCol);
      pxOval(c, tx - 3, footY - trunkH - 11, 7, 5, hiCol);
    }
  }

  function drawStageBackdrop(c, w, h, vig, t, outTelemetry = null) {
    const bd = vig.stageBackdrop || 'town_plaza';
    const isNight = Boolean(vig.isNight);
    const isIndoors = isBackdropIndoor(bd);
    const snowCover = (typeof vig.snowCover === 'number') ? vig.snowCover : 0;
    const isSnowGround = (vig.weather === 'Snow') || (vig.weather !== 'Rain' && snowCover > 0.15);
    const isRain = vig.weather === 'Rain';
    const isSnow = vig.weather === 'Snow';
    const flick = Math.sin(t * 26) > 0 ? 1 : 0;
    if (outTelemetry) {
      outTelemetry.isIndoor = isIndoors;
      outTelemetry.fullScreenWeatherDrawn = false;
      if (bd === 'moot_hall') {
        outTelemetry.mootBannerRects = MOOT_BANNER_RECTS;
        outTelemetry.mootWindowRects = MOOT_WINDOW_RECTS;
      }
    }

    if (!isIndoors) {
      // Stepped Bayer-dithered sky bands (NO smooth gradients!)
      const skyTop = isNight ? '#0b1021' : (isRain ? '#2a364a' : (isSnowGround ? '#4d6078' : '#295182'));
      const skyMid = isNight ? '#15203b' : (isRain ? '#3d4c63' : (isSnowGround ? '#70849c' : '#4a80b8'));
      const skyLow = isNight ? '#243154' : (isRain ? '#53647c' : (isSnowGround ? '#9fb1c7' : '#85b3db'));
      px(c, 0, 0, w, 34, skyTop);
      pxDitherRect(c, 0, 34, w, 12, skyTop, skyMid, 2);
      px(c, 0, 46, w, 24, skyMid);
      pxDitherRect(c, 0, 70, w, 12, skyMid, skyLow, 2);
      px(c, 0, 82, w, 32, skyLow);

      // Crescent moon (lowered below top-right HUD nameplate!) or sun
      if (isNight) {
        pxOval(c, 224, 48, 6, 6, '#fef3c7');
        pxOval(c, 227, 46, 5, 5, skyMid);
        for (let si = 0; si < 18; si++) {
          const sx = (hashInt(si * 43) % w);
          const sy = 26 + (hashInt(si * 71) % 44);
          if (((si + (t * 6 | 0)) & 7) !== 0) px(c, sx, sy, 1, 1, '#e2e8f0');
        }
      } else if (!isRain) {
        pxDitherGlow(c, 214, 48, 12, '#fde68a', 0.25);
        pxOval(c, 214, 48, 6, 6, '#fef08a');
      }

      // Distant jagged pixel mountain ridge
      const mCol = isNight ? '#182238' : (isSnowGround ? '#5b6c82' : '#334d66');
      for (let mx = 0; mx < w; mx += 2) {
        const mh = Math.floor(14 + Math.sin(mx * 0.04) * 9 + Math.cos(mx * 0.09) * 5);
        px(c, mx, 86 - mh, 2, 30 + mh, mCol);
        if (isSnowGround && mh > 15) px(c, mx, 86 - mh, 2, 3, '#cbd5e1');
      }

      if (bd === 'riverbank') {
        px(c, 0, 94, w, 20, isNight ? '#153459' : '#23649e');
        for (let rx = 0; rx < w; rx += 14) {
          const shift = ((rx + (t * 18 | 0)) % w);
          px(c, shift, 98 + (rx % 3) * 4, 8, 1, isNight ? '#2b588c' : '#6cb4ee');
        }
        drawPixelTree(c, 18, GROUND_TOP_Y - 2, 22, isNight ? '#1b3b24' : '#2b6130', '#488a45', false);
        drawPixelTree(c, 238, GROUND_TOP_Y - 2, 26, isNight ? '#193622' : '#27592c', '#3d7d3a', true);
      } else if (bd === 'forest') {
        drawPixelTree(c, 16, GROUND_TOP_Y - 2, 26, '#193823', '#2d5c38', true);
        drawPixelTree(c, 48, GROUND_TOP_Y - 2, 20, '#1f4228', '#356b40', false);
        drawPixelTree(c, 206, GROUND_TOP_Y - 2, 22, '#1d3e26', '#31613b', true);
        drawPixelTree(c, 236, GROUND_TOP_Y - 2, 28, '#17331f', '#285231', true);
      } else if (bd === 'cemetery') {
        px(c, 0, 98, w, 16, '#1f2937');
        for (let gx = 24; gx < w - 16; gx += 34) {
          px(c, gx, 94, 10, 18, '#64748b');
          px(c, gx + 1, 92, 8, 2, '#94a3b8');
          px(c, gx + 2, 99, 6, 1, '#334155');
        }
      } else if (bd === 'homestead_yard') {
        // Timber cottage gable exterior on left + split-rail yard fence
        px(c, 8, 58, 72, 56, '#5c3c24');
        for (let wy = 62; wy < 114; wy += 6) px(c, 8, wy, 72, 1, '#3d2515');
        for (let r = 0; r < 18; r++) px(c, 4 + r, 58 - r, 80 - r * 2, 1, r < 2 ? '#291a10' : '#4a2f1d');
        px(c, 24, 78, 18, 36, '#3b2414'); // front door
        px(c, 52, 74, 16, 14, '#fef08a'); // warm leaded window
        px(c, 59, 74, 2, 14, '#3b2414'); px(c, 52, 80, 16, 2, '#3b2414');
        // Split-rail fence across yard
        px(c, 80, 98, 176, 2, '#6b472a'); px(c, 80, 106, 176, 2, '#6b472a');
        for (let fx = 86; fx < 254; fx += 24) px(c, fx, 93, 4, 21, '#4f331d');
        drawPixelTree(c, 232, GROUND_TOP_Y - 2, 22, isNight ? '#1b3822' : '#2e6331', '#488c44', false);
      } else if (bd === 'dueling_arena') {
        // Timber spectator rail & cheering pixel crowd silhouettes
        px(c, 0, 88, w, 26, '#3b2414');
        for (let rx = 8; rx < w; rx += 14) {
          const bob = ((t * 8 + rx) | 0) & 1;
          px(c, rx, 78 - bob, 6, 10, '#1e293b');
          px(c, rx + 1, 74 - bob, 4, 4, (rx % 28 === 0) ? '#d6a47c' : '#8d5524');
        }
        px(c, 0, 92, w, 3, '#784c28');
      } else {
        // town_plaza: timber-framed village gables & warm streetlamps
        const houses = [[8, 62, 54], [74, 52, 62], [156, 58, 56], [218, 66, 38]];
        for (let hi = 0; hi < houses.length; hi++) {
          const [hx, hy, hw] = houses[hi];
          px(c, hx, hy, hw, GROUND_TOP_Y - hy, isNight ? '#33303d' : '#73685c');
          px(c, hx, hy, 3, GROUND_TOP_Y - hy, '#2e1f14');
          px(c, hx + hw - 3, hy, 3, GROUND_TOP_Y - hy, '#2e1f14');
          for (let rr = 0; rr < 12; rr++) px(c, hx - 2 + rr, hy - rr, hw + 4 - rr * 2, 1, '#3b2414');
          px(c, hx + 12, hy + 14, 12, 12, isNight ? '#fde047' : '#293548');
          if (isNight) pxDitherGlow(c, hx + 18, hy + 20, 14, '#f59e0b', 0.22);
        }
        // Twin streetlamp posts
        const lamps = [68, 188];
        for (let li = 0; li < lamps.length; li++) {
          const lx = lamps[li];
          px(c, lx, 68, 3, GROUND_TOP_Y - 68, '#1e293b');
          px(c, lx - 2, 64, 7, 5, '#fbbf24');
          if (isNight) pxDitherGlow(c, lx + 1, 66, 20 + flick * 2, '#f59e0b', 0.25);
        }
      }
    } else if (bd === 'stone_morgue') {
      // Cool candlelit stone crypt/morgue (ZERO roaring hearth!)
      px(c, 0, 0, w, GROUND_TOP_Y, '#1f2937');
      for (let row = 0; row < 12; row++) {
        const py = row * 10;
        px(c, 0, py, w, 1, '#111827');
        const off = (row & 1) ? 14 : 0;
        for (let bx = off; bx < w; bx += 28) px(c, bx, py, 1, 10, '#111827');
      }
      // High barred slit window with clipped outside weather
      drawWindowGlassWithWeather(c, 116, 30, 24, 16, isNight, isRain, isSnow, t);
      px(c, 122, 28, 2, 20, '#090d16'); px(c, 132, 28, 2, 20, '#090d16');
      // Wall candle sconces
      const sc = [42, 214];
      for (let si = 0; si < sc.length; si++) {
        px(c, sc[si], 64, 3, 9, '#334155');
        px(c, sc[si], 60, 3, 4, '#e2e8f0');
        px(c, sc[si] + 1, 56 - flick, 2, 4, '#fde047');
        pxDitherGlow(c, sc[si] + 1, 58, 18, '#fbbf24', 0.22);
      }
    } else if (bd === 'stone_gaol') {
      // Heavy ashlar gaol corridor (recessed cell rendered cleanly by imprisoned storyboard)
      px(c, 0, 0, w, GROUND_TOP_Y, '#1e2430');
      for (let row = 0; row < 10; row++) {
        const py = row * 12;
        px(c, 0, py, w, 1, '#0f131a');
        for (let bx = (row & 1) ? 12 : 0; bx < w; bx += 24) px(c, bx, py, 1, 12, '#0f131a');
      }
      drawWindowGlassWithWeather(c, 68, 34, 22, 18, isNight, isRain, isSnow, t);
      px(c, 74, 32, 2, 22, '#475569'); px(c, 82, 32, 2, 22, '#475569');
      px(c, 42, 60, 3, 12, '#475569');
      px(c, 41, 54 - flick, 5, 6, '#f97316');
      pxDitherGlow(c, 43, 56, 22, '#f97316', 0.24);
    } else {
      // wood_cabin, stone_manor, mead_hall, moot_hall
      const isStone = (bd === 'stone_manor' || bd === 'moot_hall');
      const wallCol = isStone ? (bd === 'moot_hall' ? '#3d4554' : '#434b57') : (bd === 'mead_hall' ? '#4a2a16' : '#57361f');
      const seamCol = isStone ? '#1e2430' : '#301b0e';
      px(c, 0, 0, w, GROUND_TOP_Y, wallCol);
      if (isStone) {
        for (let row = 0; row < 10; row++) {
          px(c, 0, row * 12, w, 1, seamCol);
          for (let bx = (row & 1) ? 15 : 0; bx < w; bx += 30) px(c, bx, row * 12, 1, 12, seamCol);
        }
      } else {
        for (let wx = 0; wx < w; wx += 14) px(c, wx, 0, 1, GROUND_TOP_Y, seamCol);
      }
      if (bd === 'moot_hall') {
        // Non-overlapping banners (36..50 & 204..218) and arched windows (84..106 & 156..178) — ZERO overlap!
        for (let i = 0; i < MOOT_BANNER_RECTS.length; i++) {
          const br = MOOT_BANNER_RECTS[i];
          px(c, br.x, br.y, br.w, br.h, '#7f1d1d');
          px(c, br.x + 1, br.y, br.w - 2, 2, '#f59e0b');
          px(c, br.x + 5, br.y + 14, 4, 16, '#fbbf24');
          px(c, br.x, br.y + br.h - 3, br.w, 3, '#450a0a');
        }
        for (let i = 0; i < MOOT_WINDOW_RECTS.length; i++) {
          const wr = MOOT_WINDOW_RECTS[i];
          drawWindowGlassWithWeather(c, wr.x, wr.y, wr.w, wr.h, isNight, isRain, isSnow, t);
        }
      } else {
        px(c, 108, 68, 40, GROUND_TOP_Y - 68, '#2b323d');
        px(c, 114, 78, 28, GROUND_TOP_Y - 78, '#0b0e14');
        px(c, 120, GROUND_TOP_Y - 12 - flick * 2, 16, 12 + flick * 2, '#f97316');
        px(c, 124, GROUND_TOP_Y - 8 - flick, 8, 8 + flick, '#fde047');
        pxDitherGlow(c, 128, GROUND_TOP_Y - 12, 30, '#f97316', 0.22);
        drawWindowGlassWithWeather(c, 198, 40, 22, 22, isNight, isRain, isSnow, t);
      }
    }

    // Rain streaks / snowflakes STRICTLY for outdoor backdrops! (Indoors stay completely dry.)
    if (!isIndoors) {
      if (isRain) {
        if (outTelemetry) outTelemetry.fullScreenWeatherDrawn = true;
        for (let ri = 0; ri < 28; ri++) {
          const rx = ((hashInt(ri * 37) + (t * 95 | 0)) % w);
          const ry = ((hashInt(ri * 53) + (t * 140 | 0)) % GROUND_TOP_Y);
          pxLine(c, rx, ry, rx - 2, ry + 5, '#93c5fd', 1);
        }
      } else if (isSnow) {
        if (outTelemetry) outTelemetry.fullScreenWeatherDrawn = true;
        for (let si = 0; si < 30; si++) {
          const sx = ((hashInt(si * 29) + (t * 20 | 0)) % w);
          const sy = ((hashInt(si * 61) + (t * 36 | 0)) % GROUND_TOP_Y);
          px(c, sx, sy, 2, 2, '#f8fafc');
        }
      }
    }

    drawStageTerrainStrip(c, bd, isSnowGround, isRain);
  }

  // --- Pixel Weapon / Prop Sprites (pure integer pixel art) ---
  function drawStageWeaponProp(c, propId, x, y, angleRad) {
    if (!propId || propId === 'none') return;
    c.save();
    c.translate(x | 0, y | 0);
    if (angleRad) c.rotate(angleRad);
    if (propId === 'iron_blade' || propId === 'pry_dagger') {
      px(c, -2, -1, 4, 2, '#78350f'); // grip
      px(c, 2, -3, 2, 6, '#d97706');  // crossguard
      px(c, 4, -2, propId === 'pry_dagger' ? 8 : 13, 3, '#cbd5e1'); // blade
      px(c, 4, -2, propId === 'pry_dagger' ? 8 : 13, 1, '#f8fafc'); // edge shine
      px(c, propId === 'pry_dagger' ? 12 : 17, -1, 2, 1, '#f8fafc'); // tip
    } else if (propId === 'stone_axe' || propId === 'iron_axe') {
      // Haft along +X; flat poll on -Y (back), flared blade + cutting edge on +Y (downward/forward chop)
      px(c, -1, -1, 14, 2, '#6b4226');
      const head = propId === 'iron_axe' ? '#cbd5e1' : '#78716c';
      const edge = propId === 'iron_axe' ? '#f8fafc' : '#d6d3d1';
      px(c, 9, -2, 3, 3, head);             // compact flat poll/socket on back (-Y)
      px(c, 8, 1, 6, 3, head);              // flared blade cheek toward +Y (chopping side)
      if (propId === 'iron_axe') {
        px(c, 7, 3, 7, 2, head);            // bearded steel sweep
        px(c, 7, 4, 7, 1, edge);            // gleaming cutting edge along +Y
        px(c, 8, 5, 5, 1, edge);            // curved razor belly along +Y
      } else {
        px(c, 9, -1, 2, 2, '#92400e');      // leather haft lashing
        px(c, 8, 3, 6, 1, edge);            // chipped flint cutting edge along +Y
        px(c, 9, 4, 4, 1, edge);
      }
    } else if (propId === 'wood_club' || propId === 'smith_hammer' || propId === 'mason_chisel') {
      if (propId === 'wood_club') {
        px(c, -1, -1, 8, 2, '#6b4226');
        px(c, 6, -2, 7, 4, '#54351e');
      } else {
        px(c, -1, -1, 11, 2, '#78350f');
        px(c, 9, -4, 5, 8, propId === 'mason_chisel' ? '#94a3b8' : '#475569');
      }
    } else if (propId === 'poison_vial' || propId === 'tonic_vial') {
      const liq = propId === 'poison_vial' ? '#22c55e' : '#38bdf8';
      px(c, 0, -4, 5, 6, '#e2e8f0');
      px(c, 1, -2, 3, 3, liq);
      px(c, 1, -6, 3, 2, '#92400e');
    } else if (propId === 'wood_torch') {
      px(c, -1, -1, 10, 2, '#6b4226');
      px(c, 9, -3, 4, 5, '#f97316');
      px(c, 10, -2, 2, 3, '#fde047');
    } else if (propId === 'ale_mug') {
      px(c, 0, -4, 6, 7, '#78350f');
      px(c, 1, -5, 4, 2, '#fef3c7');
      px(c, 6, -2, 2, 4, '#451a03');
    } else if (propId === 'rotten_tomato') {
      pxOval(c, 2, -1, 3, 3, '#dc2626');
      px(c, 1, -4, 2, 1, '#16a34a');
    } else if (propId === 'gavel') {
      px(c, 0, -1, 10, 2, '#78350f');
      px(c, 8, -4, 4, 8, '#451a03');
    } else if (propId === 'ballot_scroll') {
      px(c, 0, -3, 7, 5, '#fef3c7');
      px(c, 2, -1, 3, 1, '#dc2626');
    } else if (propId === 'magnifying_glass') {
      px(c, 0, -1, 6, 2, '#78350f');
      pxOval(c, 9, -1, 4, 4, '#cbd5e1');
      pxOval(c, 9, -1, 2, 2, '#7dd3fc');
    } else if (propId === 'sickle') {
      px(c, 0, -1, 5, 2, '#78350f');
      px(c, 5, -4, 6, 2, '#cbd5e1'); px(c, 10, -3, 2, 5, '#cbd5e1');
    } else if (propId === 'hunting_bow') {
      pxLine(c, 3, -7, 7, 0, '#78350f', 1);
      pxLine(c, 7, 0, 3, 7, '#78350f', 1);
      pxLine(c, 3, -6, 3, 6, '#e2e8f0', 1);
    } else if (propId === 'silver_fish') {
      pxOval(c, 4, 0, 5, 3, '#94a3b8');
      px(c, 9, -2, 2, 4, '#64748b');
    } else if (propId === 'stolen_loot') {
      pxOval(c, 3, -2, 4, 4, '#a16207');
      px(c, 2, -6, 3, 2, '#f59e0b');
    } else if (propId === 'lantern') {
      px(c, 0, -2, 5, 6, '#334155');
      px(c, 1, -1, 3, 4, '#fde047');
    } else if (propId === 'watch_baton') {
      px(c, -2, -1, 4, 2, '#334155');
      px(c, 2, -2, 2, 4, '#94a3b8');
      px(c, 4, -1, 9, 3, '#475569');
      px(c, 11, -1, 2, 2, '#cbd5e1');
    } else if (propId === 'tainted_ration') {
      pxOval(c, 3, -1, 4, 3, '#a16207');
      px(c, 1, -2, 4, 2, '#d97706');
      px(c, 2, -3, 2, 2, '#4ade80'); // sickly emerald taint spot
      px(c, 5, -1, 1, 1, '#22c55e');
    }
    c.restore();
  }

  // --- Stage Setpiece Props (pure pixel art, anchored on terrain strip) ---
  function drawStageLootChest(c, cx, footY, openAmt) {
    const x = (cx - 10) | 0, y = (footY - 12) | 0;
    px(c, x, y + 4, 20, 8, '#5c341d');
    px(c, x, y + 4, 20, 1, '#92400e');
    px(c, x + 2, y + 4, 2, 8, '#475569'); px(c, x + 16, y + 4, 2, 8, '#475569');
    px(c, x + 9, y + 6, 3, 3, '#fbbf24');
    const lidLift = Math.round(openAmt * 6);
    if (openAmt > 0.2) px(c, x + 2, y + 2, 16, 3, '#0b0e14');
    px(c, x - 1, y - lidLift, 22, 5, '#784421');
    px(c, x - 1, y - lidLift, 22, 1, '#a86b3a');
  }

  function drawStageTimberWallSection(c, cx, footY, dmgPct) {
    const x = (cx - 12) | 0;
    const h = Math.max(8, Math.round(38 * (1 - dmgPct * 0.65)));
    px(c, x, footY - h, 24, h, '#6b4226');
    for (let wy = footY - h; wy < footY; wy += 5) px(c, x, wy, 24, 1, '#3b2414');
    px(c, x, footY - h, 24, 2, '#291a10');
  }

  function drawStageSmashedCrate(c, cx, footY, dmgPct) {
    const x = (cx - 8) | 0;
    if (dmgPct < 0.7) {
      px(c, x, footY - 14, 16, 14, '#784c28');
      pxLine(c, x, footY - 14, x + 15, footY - 1, '#3b2414', 1);
      pxLine(c, x + 15, footY - 14, x, footY - 1, '#3b2414', 1);
    } else {
      px(c, x - 4, footY - 4, 10, 4, '#6b4226');
      px(c, x + 6, footY - 6, 9, 4, '#54351e');
      px(c, x + 1, footY - 2, 12, 2, '#3b2414');
    }
  }

  function drawStageFlameWash(c, cx, footY, burnPct, tNow) {
    const h = Math.round(12 + burnPct * 34);
    const fl = (Math.sin(tNow * 30) > 0) ? 2 : 0;
    pxDitherGlow(c, cx, footY - (h >> 1), 16 + Math.round(burnPct * 22), '#f97316', 0.28);
    pxOval(c, cx, footY - 6, 8 + Math.round(burnPct * 5), 6 + Math.round(burnPct * 5), '#dc2626');
    px(c, cx - 5, footY - h - fl, 10, h + fl, '#f97316');
    px(c, cx - 3, footY - Math.round(h * 0.65), 6, Math.round(h * 0.65), '#fde047');
    px(c, cx - 1, footY - Math.round(h * 0.35), 2, Math.round(h * 0.35), '#ffffff');
  }

  function drawStageHingedPillory(c, cx, footY, clampAmt) {
    px(c, cx - 16, footY - 24, 4, 24, '#5c341d');
    px(c, cx + 12, footY - 24, 4, 24, '#5c341d');
    px(c, cx - 18, footY - 20, 36, 5, '#784421');
    const lift = Math.round((1 - clampAmt) * 8);
    px(c, cx - 18, footY - 26 - lift, 36, 5, '#92542b');
    px(c, cx - 3, footY - 22, 6, 4, '#291a10');
  }

  function drawStageMorgueSlab(c, cx, footY) {
    px(c, cx - 22, footY - 12, 44, 12, '#475569');
    px(c, cx - 24, footY - 14, 48, 3, '#94a3b8');
    px(c, cx - 14, footY - 18, 28, 4, '#cbd5e1'); // draped shroud
  }

  // Heavy stone morgue slab table (x=148..208) with horizontal deceased villager under draped linen sheet
  function drawStageMorgueSlabWithBody(c, xLeft, footY, deceasedSnap) {
    const x0 = xLeft | 0; // 148
    const w = 60;         // 148..208
    // Ground contact shadow + heavy ashlar legs + beveled slab top
    pxOval(c, x0 + (w >> 1), footY + 1, 32, 2, 'rgba(9,13,22,0.55)');
    px(c, x0 + 4, footY - 12, 9, 12, '#334155');
    px(c, x0 + 5, footY - 12, 3, 12, '#475569');
    px(c, x0 + w - 13, footY - 12, 9, 12, '#334155');
    px(c, x0 + w - 12, footY - 12, 3, 12, '#475569');
    px(c, x0 + 13, footY - 8, w - 26, 4, '#1e293b');
    px(c, x0, footY - 16, w, 5, '#475569');
    px(c, x0, footY - 16, w, 2, '#94a3b8');
    px(c, x0, footY - 12, w, 1, '#1e293b');

    // Stone pillow on left end of slab
    px(c, x0 + 3, footY - 19, 12, 3, '#64748b');
    px(c, x0 + 4, footY - 19, 10, 1, '#cbd5e1');

    // Horizontal deceased head/hair (exact appearance parity, NEVER upright!)
    const dApr = resolveStageAppearance(deceasedSnap);
    const hx = x0 + 6;
    const hy = footY - 25;
    if (dApr.hasLongHair) {
      px(c, hx - 3, hy + 1, 5, 7, dApr.hairShadow);
      px(c, hx - 2, hy + 2, 3, 5, dApr.hairColor);
    }
    px(c, hx, hy, 8, 7, dApr.skinPalette[0]);
    px(c, hx + 1, hy, 5, 2, dApr.skinPalette[1]);
    // Hair resting along top/left side of head
    px(c, hx - 1, hy - 1, 8, 3, dApr.hairColor);
    px(c, hx, hy - 1, 4, 1, dApr.hairHi);
    px(c, hx - 1, hy + 1, 2, 5, dApr.hairShadow);
    // Closed eyes (horizontal 2px dark slit)
    px(c, hx + 4, hy + 3, 2, 1, '#1f2937');
    if (dApr.facialHair > 0) {
      px(c, hx + 4, hy + 5, 4, 2, dApr.beardColor);
    }

    // Draped linen sheet covering horizontal torso -> legs -> feet on right end of slab
    const sx = x0 + 14;
    px(c, sx, footY - 22, 41, 7, '#cbd5e1');
    px(c, sx, footY - 23, 22, 3, '#e2e8f0'); // chest fold
    px(c, sx + 22, footY - 21, 16, 5, '#cbd5e1'); // legs
    px(c, sx + 37, footY - 24, 5, 6, '#e2e8f0'); // upturned covered feet silhouette
    px(c, sx + 1, footY - 17, 40, 2, '#94a3b8'); // bottom drape shadow
    // Fold creases & dark outline rim
    px(c, sx + 10, footY - 21, 1, 5, '#94a3b8');
    px(c, sx + 21, footY - 20, 1, 4, '#94a3b8');
    px(c, sx + 31, footY - 20, 1, 4, '#94a3b8');
    px(c, sx, footY - 16, 41, 1, '#64748b');

    if (_activeTel && deceasedSnap && _activeTargetSnap && (deceasedSnap === _activeTargetSnap || (deceasedSnap.id !== undefined && deceasedSnap.id === _activeTargetSnap.id))) {
      _activeTel.targetDrawn = true;
      _activeTel.targetX = (x0 + 30) | 0;
      _activeTel.targetPose = 'downed';
      _activeTel.targetStepIdx = 0;
    }
  }

  function drawStageStarburst4(c, cx, cy, r, colCore = '#fef08a', colEdge = '#f59e0b') {
    const ir = Math.max(2, r | 0);
    // Crisp 4-point pixel ✦ starburst
    px(c, cx, cy - ir, 1, ir * 2 + 1, colEdge);
    px(c, cx - ir, cy, ir * 2 + 1, 1, colEdge);
    const mid = Math.max(1, (ir * 0.55) | 0);
    px(c, cx - 1, cy - mid, 3, mid * 2 + 1, colCore);
    px(c, cx - mid, cy - 1, mid * 2 + 1, 3, colCore);
    px(c, cx - 1, cy - 1, 3, 3, '#ffffff');
    // Subtle diagonal glints
    const d = Math.max(2, (ir * 0.42) | 0);
    px(c, cx - d, cy - d, 1, 1, colCore);
    px(c, cx + d, cy - d, 1, 1, colCore);
    px(c, cx - d, cy + d, 1, 1, colCore);
    px(c, cx + d, cy + d, 1, 1, colCore);
  }

  function drawStageCoinPouch(c, cx, cy, glint) {
    const ix = cx | 0, iy = cy | 0;
    px(c, ix - 3, iy - 3, 6, 6, '#92400e');
    px(c, ix - 2, iy - 2, 4, 4, '#b45309');
    px(c, ix - 2, iy - 4, 4, 2, '#f59e0b');
    px(c, ix - 1, iy - 5, 2, 1, '#fde047');
    px(c, ix, iy, 2, 2, '#fde047'); // gold coin glint peek
    if (glint) drawPixelSpark(c, ix + 1, iy - 2, 4, '#fef08a');
  }

  function drawStageEurekaProp(c, cx, footY, disc, isStrike, f) {
    const ix = cx | 0;
    if (disc === 'Blacksmith') {
      // Timber stump + forged iron anvil
      pxOval(c, ix, footY + 1, 11, 2, 'rgba(9,13,22,0.5)');
      px(c, ix - 6, footY - 9, 12, 9, '#5c341d');
      px(c, ix - 5, footY - 9, 3, 9, '#784421');
      px(c, ix - 9, footY - 14, 18, 4, '#334155');
      px(c, ix - 11, footY - 15, 6, 2, '#64748b'); // horn
      px(c, ix - 5, footY - 15, 14, 2, '#94a3b8'); // face
      px(c, ix - 4, footY - 11, 8, 2, '#1e293b');
      if (isStrike) {
        drawPixelSpark(c, ix, footY - 17, 4, '#f97316');
        px(c, ix - 6 - (f & 3), footY - 21 - (f & 2), 2, 2, '#fde047');
        px(c, ix + 6 + (f & 2), footY - 20 - (f & 3), 2, 2, '#fb923c');
      }
      return 'anvil';
    }
    if (disc === 'Cultivator' || disc === 'Grove Tender') {
      // Tilled soil furrow + emerging green sprouts
      px(c, ix - 12, footY - 4, 24, 5, '#3b2414');
      px(c, ix - 10, footY - 6, 20, 3, '#54351e');
      for (let rx = ix - 8; rx <= ix + 8; rx += 8) {
        px(c, rx, footY - 9, 1, 4, '#16a34a');
        px(c, rx - 1, footY - 10, 3, 1, '#4ade80');
      }
      if (isStrike) {
        px(c, ix - 8 - (f & 3), footY - 12 - (f & 2), 2, 2, '#784c28');
        px(c, ix + 6 + (f & 2), footY - 14 - (f & 3), 2, 2, '#92623a');
      }
      return 'furrow';
    }
    if (disc === 'Mason') {
      px(c, ix - 10, footY - 14, 20, 14, '#64748b');
      px(c, ix - 10, footY - 14, 20, 2, '#cbd5e1');
      px(c, ix - 10, footY - 7, 20, 1, '#334155');
      if (isStrike) {
        drawPixelSpark(c, ix - 2, footY - 15, 3, '#e2e8f0');
        px(c, ix - 7 - (f & 3), footY - 19, 2, 2, '#cbd5e1');
      }
      return 'stone_block';
    }
    if (disc === 'Alchemist' || disc === 'Healer') {
      // Apothecary bench + emerald alembic flask
      px(c, ix - 11, footY - 12, 22, 12, '#5c341d');
      px(c, ix - 12, footY - 14, 24, 3, '#784421');
      px(c, ix - 4, footY - 21, 7, 7, '#e2e8f0');
      px(c, ix - 3, footY - 18, 5, 4, '#10b981');
      px(c, ix - 2, footY - 23, 3, 2, '#92400e');
      if (isStrike) {
        px(c, ix - 1, footY - 26 - (f & 3), 2, 2, '#6ee7b7');
        px(c, ix + 3, footY - 28 - ((f + 1) & 3), 2, 2, '#34d399');
      }
      return 'apothecary_bench';
    }
    // Default craft/study workbench with open ledger & small candle/bottle
    px(c, ix - 12, footY - 12, 24, 12, '#5c341d');
    px(c, ix - 13, footY - 14, 26, 3, '#784421');
    px(c, ix - 8, footY - 16, 10, 2, '#fef3c7'); // ledger
    px(c, ix + 5, footY - 18, 4, 4, '#fde047');  // small lamp/ink
    if (isStrike) {
      drawPixelSpark(c, ix - 2, footY - 18, 3, '#fde047');
    }
    return 'workbench';
  }

  function drawStageClueMarker(c, cx, footY, isSigil, tNow) {
    if (isSigil) {
      pxOval(c, cx, footY - 2, 11, 4, '#4c1d95');
      px(c, cx - 1, footY - 12, 2, 12, '#c084fc');
      px(c, cx - 5, footY - 8, 10, 2, '#c084fc');
    } else {
      px(c, cx - 1, footY - 14, 2, 14, '#78350f');
      px(c, cx - 4, footY - 18, 8, 6, ((tNow * 6 | 0) & 1) ? '#fde047' : '#38bdf8');
    }
  }

  function drawStageOccultShrine(c, cx, footY, tNow, pulseU = 0) {
    const coreY = footY - 22;
    if (pulseU > 0) {
      // Stepped dithered violet awakening pulse ring + rising purple whisper-sparks!
      const ringR = 14 + Math.round(clamp01(pulseU) * 26);
      const ir = ringR | 0;
      c.save();
      c.fillStyle = '#c084fc';
      c.globalAlpha = Math.max(0.18, 0.72 * (1 - pulseU * 0.65));
      for (let ang = 0; ang < 24; ang++) {
        const a = (ang / 24) * Math.PI * 2;
        const rx = Math.round(cx + Math.cos(a) * ir);
        const ry = Math.round(coreY + Math.sin(a) * ir * 0.75);
        c.fillRect(rx - 1, ry - 1, (ang & 1) ? 2 : 3, (ang & 1) ? 2 : 3);
      }
      c.restore();
      pxDitherGlow(c, cx, coreY, Math.min(40, ringR), '#a855f7', 0.24);
      // Rising whisper-sparks drifting upward into night sky
      for (let si = 0; si < 6; si++) {
        const ph = (pulseU * 2.2 + si * 0.19) % 1;
        const sx = cx + Math.round(Math.sin(si * 2.4 + pulseU * 6) * (6 + si * 2));
        const sy = Math.round(coreY - 4 - ph * 46);
        px(c, sx, sy, (si & 1) ? 2 : 1, (si & 1) ? 2 : 1, (si & 1) ? '#e9d5ff' : '#a855f7');
      }
    }
    px(c, cx - 10, footY - 18, 20, 18, '#334155');
    px(c, cx - 12, footY - 4, 24, 4, '#1e293b');
    px(c, cx - 6, footY - 26, 12, 8, '#1e1b4b');
    px(c, cx - 2, footY - 24, 4, 4, pulseU > 0.1 ? '#e9d5ff' : '#c084fc');
    pxDitherGlow(c, cx, coreY, 16 + (((tNow * 8) | 0) & 2) + Math.round(pulseU * 6), '#a855f7', pulseU > 0 ? 0.36 : 0.28);
  }

  function drawStageFishTrap(c, cx, footY, liftAmt) {
    const ty = footY - 8 - Math.round(liftAmt * 10);
    px(c, cx - 9, ty, 18, 9, '#92623a');
    for (let x = cx - 7; x < cx + 8; x += 3) px(c, x, ty, 1, 9, '#4a2e16');
  }

  function drawStageWildGame(c, cx, footY, stateOrPct, isDeer = false) {
    const ix = cx | 0;
    const isDown = (stateOrPct === 'downed') || (typeof stateOrPct === 'number' && stateOrPct > 0.6);
    const bodyCol = isDeer ? '#9a6b3e' : '#5e4332';
    const bodyHi = isDeer ? '#b88654' : '#785741';
    const bodySh = isDeer ? '#6e4a2a' : '#3d2a1e';
    const legCol = isDeer ? '#5a3b20' : '#2d1e15';

    pxOval(c, ix, footY + 1, isDown ? 15 : 13, 2, 'rgba(9,13,22,0.52)');
    if (isDown) {
      // Tipped cleanly onto side with tucked legs and lowered head (never a brown loaf!)
      px(c, ix - 11, footY - 8, 20, 7, bodyCol);
      px(c, ix - 10, footY - 8, 17, 2, bodyHi);
      px(c, ix - 10, footY - 2, 18, 2, bodySh);
      // Tucked legs folded beneath flank
      px(c, ix - 8, footY - 3, 5, 2, legCol);
      px(c, ix - 5, footY - 1, 4, 2, '#1f1610');
      px(c, ix + 3, footY - 3, 5, 2, legCol);
      px(c, ix + 6, footY - 1, 4, 2, '#1f1610');
      // Lowered head resting on turf
      px(c, ix + 8, footY - 6, 7, 5, bodyCol);
      px(c, ix + 13, footY - 4, 3, 2, bodySh);
      px(c, ix + 11, footY - 4, 2, 1, '#090d16'); // closed eye
      if (isDeer) {
        pxLine(c, ix + 10, footY - 7, ix + 6, footY - 11, '#d6c7a9', 1);
        px(c, ix + 7, footY - 10, 2, 1, '#d6c7a9');
      } else {
        px(c, ix + 15, footY - 3, 2, 1, '#f8fafc'); // boar tusk
      }
      px(c, ix - 13, footY - 6, 3, 2, bodySh); // tail
      return;
    }

    // Standing / grazing quadruped with 4 distinct legs, shoulder/rump shading & antler/tusk
    const by = footY - (isDeer ? 16 : 13);
    // Back legs (darker)
    px(c, ix - 9, by + 6, 2, isDeer ? 10 : 7, legCol);
    px(c, ix + 4, by + 6, 2, isDeer ? 10 : 7, legCol);
    // Front legs (lighter)
    px(c, ix - 6, by + 6, 2, isDeer ? 10 : 7, bodySh);
    px(c, ix + 7, by + 6, 2, isDeer ? 10 : 7, bodySh);
    // Hooves
    px(c, ix - 9, footY - 1, 2, 1, '#1c1917');
    px(c, ix - 6, footY - 1, 2, 1, '#1c1917');
    px(c, ix + 4, footY - 1, 2, 1, '#1c1917');
    px(c, ix + 7, footY - 1, 2, 1, '#1c1917');
    // Body / barrel / shoulder highlight
    px(c, ix - 10, by, 19, 8, bodyCol);
    px(c, ix - 9, by, 16, 2, bodyHi);
    px(c, ix - 9, by + 6, 17, 2, bodySh);
    // Tail
    px(c, ix - 12, by + 1, 3, 2, isDeer ? '#f8fafc' : bodySh);
    // Neck & head
    px(c, ix + 7, by - (isDeer ? 5 : 2), 5, isDeer ? 8 : 6, bodyCol);
    px(c, ix + 9, by - (isDeer ? 7 : 3), 7, 5, bodyCol);
    px(c, ix + 14, by - (isDeer ? 5 : 1), 2, 2, '#1c1917'); // snout/nose
    px(c, ix + 11, by - (isDeer ? 6 : 2), 1, 1, '#090d16'); // eye
    if (isDeer) {
      pxLine(c, ix + 10, by - 7, ix + 8, by - 13, '#d6c7a9', 1);
      pxLine(c, ix + 9, by - 10, ix + 6, by - 11, '#d6c7a9', 1);
      pxLine(c, ix + 12, by - 7, ix + 13, by - 12, '#d6c7a9', 1);
    } else {
      px(c, ix + 10, by - 4, 2, 2, bodySh); // ear
      px(c, ix + 15, by + 1, 2, 2, '#f8fafc'); // boar tusk
    }
  }

  function drawStageMootDaisAndLectern(c) {
    // Shared centered Moot Hall raised Speaker's Dais & Carved Lectern (x=128, 0px window/banner overlap)
    px(c, 96, BASE_FOOT_Y - 3, 64, 5, '#5c341d');
    px(c, 96, BASE_FOOT_Y - 3, 64, 1, '#92542b');
    px(c, 118, BASE_FOOT_Y - 20, 20, 17, '#4a2511');
    px(c, 116, BASE_FOOT_Y - 22, 24, 3, '#784421');
    px(c, 125, BASE_FOOT_Y - 14, 6, 6, '#fbbf24');
  }

  function drawStageArrowStreak(c, x0, y0, x1, y1) {
    const ix0 = x0 | 0, iy0 = y0 | 0, ix1 = x1 | 0, iy1 = y1 | 0;
    pxLine(c, ix0 - 6, iy0, ix1, iy1, 'rgba(254,240,138,0.45)', 1);
    pxLine(c, ix0, iy0, ix1, iy1, '#78350f', 1);
    px(c, ix0 - 1, iy0 - 1, 2, 3, '#f8fafc'); // fletching
    px(c, ix1 - 1, iy1 - 1, 3, 2, '#cbd5e1'); // steel arrowhead
  }

  function drawStageTaintedRation(c, cx, cy, f) {
    const ix = cx | 0, iy = cy | 0;
    pxOval(c, ix, iy, 5, 3, '#92400e');
    px(c, ix - 3, iy - 2, 6, 2, '#d97706');
    px(c, ix - 1, iy - 2, 3, 2, '#4ade80'); // green toxin sheen
    const dy = (f >> 2) & 3;
    px(c, ix - 3, iy - 5 - dy, 1, 1, '#4ade80');
    px(c, ix + 2, iy - 4 - ((f >> 1) & 3), 2, 2, '#22c55e');
  }

  function drawStageTomatoSplat(c, cx, cy, progU) {
    const ix = cx | 0, iy = cy | 0;
    const sp = Math.round(clamp01(progU) * 10);
    pxOval(c, ix, iy, 4 + (sp >> 1), 3 + (sp >> 2), '#dc2626');
    px(c, ix - 2, iy - 1, 3, 2, '#f87171');
    px(c, ix - 4 - sp, iy - 3 - (sp >> 1), 2, 2, '#ef4444');
    px(c, ix + 3 + sp, iy - 4, 2, 2, '#dc2626');
    px(c, ix - 1, iy + 3 + (sp >> 1), 2, 3, '#991b1b');
    px(c, ix + 4 + (sp >> 1), iy + 2 + sp, 1, 2, '#ef4444');
  }

  function drawStageContrabandCrate(c, cx, footY, openAmt, glint = false) {
    const x = (cx - 10) | 0;
    const y = (footY - 12) | 0;
    pxOval(c, cx, footY + 1, 12, 2, 'rgba(9,13,22,0.5)');
    px(c, x, y + 2, 20, 10, '#3b2414');
    px(c, x + 2, y + 4, 16, 6, '#54351e');
    pxLine(c, x + 2, y + 3, x + 17, y + 10, '#2b1a0e', 1);
    px(c, x + 1, y + 3, 2, 9, '#475569');
    px(c, x + 17, y + 3, 2, 9, '#475569');
    const lidLift = Math.round(clamp01(openAmt) * 7);
    if (openAmt > 0.15) {
      px(c, x + 2, y + 1, 16, 3, '#0b0e14');
      px(c, x + 4, y - 1, 12, 3, '#cbd5e1'); // smuggled iron gleam inside
      px(c, x + 5, y - 1, 8, 1, '#f8fafc');
    }
    px(c, x - 1, y - lidLift, 22, 3, '#6b4226');
    px(c, x - 1, y - lidLift, 22, 1, '#92623a');
    if (glint) drawPixelSpark(c, cx, y - 2, 5, '#e0f2fe');
  }

  function drawStageBrushKindlingPile(c, cx, footY, isPlaza) {
    const ix = cx | 0;
    if (isPlaza) {
      // Stacked split kindling logs on cobblestone plaza
      pxOval(c, ix, footY + 1, 13, 2, 'rgba(9,13,22,0.48)');
      px(c, ix - 11, footY - 4, 22, 4, '#5c341d');
      px(c, ix - 9, footY - 7, 18, 4, '#784421');
      px(c, ix - 6, footY - 9, 12, 3, '#92542b');
      px(c, ix - 10, footY - 3, 2, 2, '#d6a47c');
      px(c, ix + 8, footY - 3, 2, 2, '#d6a47c');
      px(c, ix - 7, footY - 6, 2, 2, '#d6a47c');
      return 'stacked_kindling';
    }
    // Outdoor dry brush / twig bundle
    pxOval(c, ix, footY + 1, 13, 2, 'rgba(9,13,22,0.45)');
    px(c, ix - 10, footY - 4, 20, 4, '#6b4f2a');
    px(c, ix - 8, footY - 7, 16, 4, '#8b6a37');
    pxLine(c, ix - 11, footY - 3, ix - 5, footY - 9, '#4a351a', 1);
    pxLine(c, ix + 10, footY - 3, ix + 4, footY - 9, '#4a351a', 1);
    px(c, ix - 2, footY - 8, 5, 2, '#a8844c');
    return 'dry_brush';
  }

  function resolveClanSigilKind(clanName) {
    const nm = String(clanName || '').toLowerCase();
    if (/sun|sunstone|amber|gold|dawn/.test(nm)) return 'sun_gem';
    if (/iron|forge|anvil|hammer|steel/.test(nm)) return 'anvil_hammer';
    if (/oak|wood|pine|timber|grove|leaf/.test(nm)) return 'tree_leaf';
    if (/wolf|raven|crow|bear|fang|hound|beast/.test(nm)) return 'beast_crest';
    if (/frost|ice|snow|winter|glacier/.test(nm)) return 'frost_crystal';
    if (/hearth|flame|ember|fire|pyre|ash/.test(nm)) return 'hearth_flame';
    if (/stone|peak|crag|rock|cliff|mountain/.test(nm)) return 'mountain_peak';
    if (/river|brook|water|lake|ford|tide/.test(nm)) return 'river_waves';
    let h = 2166136261 >>> 0;
    for (let i = 0; i < nm.length; i++) {
      h ^= nm.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    const fallbacks = ['chevron', 'lozenge', 'cross'];
    return fallbacks[h % fallbacks.length];
  }

  function drawClanFlagSigil(c, fx, fy, kind, trimCol, darkCol) {
    const t = trimCol || '#fde047';
    const d = darkCol || '#0f172a';
    // 9x9 centered emblem inside the unfurled flag cloth (origin fx, fy = top-left of 9x9 box)
    if (kind === 'sun_gem') {
      // Faceted sun-gem with rays
      px(c, fx + 4, fy, 1, 2, t);
      px(c, fx + 4, fy + 7, 1, 2, t);
      px(c, fx, fy + 4, 2, 1, t);
      px(c, fx + 7, fy + 4, 2, 1, t);
      px(c, fx + 1, fy + 1, 1, 1, t);
      px(c, fx + 7, fy + 1, 1, 1, t);
      px(c, fx + 1, fy + 7, 1, 1, t);
      px(c, fx + 7, fy + 7, 1, 1, t);
      px(c, fx + 3, fy + 2, 3, 5, t);
      px(c, fx + 2, fy + 3, 5, 3, t);
      px(c, fx + 4, fy + 3, 1, 3, d);
    } else if (kind === 'anvil_hammer') {
      // Anvil silhouette + raised hammer
      px(c, fx + 2, fy, 5, 2, t);
      px(c, fx + 4, fy + 2, 1, 2, d);
      px(c, fx + 1, fy + 4, 7, 2, t);
      px(c, fx + 3, fy + 6, 3, 1, t);
      px(c, fx + 2, fy + 7, 5, 2, d);
      px(c, fx + 2, fy + 7, 5, 1, t);
    } else if (kind === 'tree_leaf') {
      px(c, fx + 3, fy + 1, 3, 1, t);
      px(c, fx + 2, fy + 2, 5, 2, t);
      px(c, fx + 1, fy + 4, 7, 2, t);
      px(c, fx + 4, fy + 6, 1, 3, d);
      px(c, fx + 3, fy + 8, 3, 1, d);
    } else if (kind === 'beast_crest') {
      // Wolf/raven ears & sharp snout silhouette
      px(c, fx + 1, fy + 1, 2, 3, t);
      px(c, fx + 6, fy + 1, 2, 3, t);
      px(c, fx + 2, fy + 3, 5, 3, t);
      px(c, fx + 3, fy + 4, 1, 1, d);
      px(c, fx + 5, fy + 4, 1, 1, d);
      px(c, fx + 3, fy + 6, 3, 2, t);
      px(c, fx + 4, fy + 7, 1, 1, d);
    } else if (kind === 'frost_crystal') {
      px(c, fx + 4, fy, 1, 9, t);
      px(c, fx, fy + 4, 9, 1, t);
      px(c, fx + 2, fy + 2, 1, 1, t);
      px(c, fx + 6, fy + 2, 1, 1, t);
      px(c, fx + 2, fy + 6, 1, 1, t);
      px(c, fx + 6, fy + 6, 1, 1, t);
      px(c, fx + 4, fy + 4, 1, 1, d);
    } else if (kind === 'hearth_flame') {
      px(c, fx + 4, fy, 1, 2, t);
      px(c, fx + 3, fy + 2, 3, 2, t);
      px(c, fx + 2, fy + 4, 5, 3, t);
      px(c, fx + 3, fy + 7, 3, 1, t);
      px(c, fx + 4, fy + 4, 1, 3, d);
    } else if (kind === 'mountain_peak') {
      px(c, fx + 4, fy + 1, 1, 2, t);
      px(c, fx + 3, fy + 3, 3, 2, t);
      px(c, fx + 2, fy + 5, 5, 2, t);
      px(c, fx + 1, fy + 7, 7, 2, t);
      px(c, fx + 4, fy + 1, 1, 1, '#f8fafc');
    } else if (kind === 'river_waves') {
      px(c, fx + 1, fy + 2, 2, 1, t);
      px(c, fx + 4, fy + 1, 2, 1, t);
      px(c, fx + 7, fy + 2, 2, 1, t);
      px(c, fx + 1, fy + 5, 2, 1, t);
      px(c, fx + 4, fy + 4, 2, 1, t);
      px(c, fx + 7, fy + 5, 2, 1, t);
      px(c, fx + 2, fy + 7, 5, 1, d);
    } else if (kind === 'lozenge') {
      px(c, fx + 4, fy + 1, 1, 1, t);
      px(c, fx + 3, fy + 2, 3, 1, t);
      px(c, fx + 2, fy + 3, 5, 3, t);
      px(c, fx + 3, fy + 6, 3, 1, t);
      px(c, fx + 4, fy + 7, 1, 1, t);
      px(c, fx + 4, fy + 4, 1, 1, d);
    } else if (kind === 'cross') {
      px(c, fx + 3, fy + 1, 3, 7, t);
      px(c, fx + 1, fy + 3, 7, 3, t);
      px(c, fx + 4, fy + 4, 1, 1, d);
    } else {
      // chevron
      px(c, fx + 4, fy + 2, 1, 2, t);
      px(c, fx + 3, fy + 3, 3, 2, t);
      px(c, fx + 2, fy + 5, 2, 2, t);
      px(c, fx + 5, fy + 5, 2, 2, t);
      px(c, fx + 1, fy + 6, 1, 2, t);
      px(c, fx + 7, fy + 6, 1, 2, t);
    }
  }

  function firstNameUpper(snap, fallback) {
    const raw = (snap && snap.name) ? String(snap.name).trim() : '';
    if (!raw) return fallback;
    return raw.split(/\s+/)[0].toUpperCase().slice(0, 12);
  }

  function resolveBrawlBanner(vig, leftWon) {
    const cat = (vig && vig.category) ? String(vig.category) : '';
    const aSnap = vig && vig.actor;
    const tSnap = vig && vig.target;
    const rawVerdict = (vig && vig.verdict) ? String(vig.verdict).trim() : '';
    const upVerdict = rawVerdict.toUpperCase();
    const isGeneric = !rawVerdict || upVerdict === 'DEFEATED' || upVerdict === 'VICTORY' || upVerdict === 'BRAWL WON';
    if (!isGeneric) return rawVerdict;
    if (cat === 'apprehension') return leftWon ? 'RESISTED — SUBDUED (+1D)' : 'ARREST FAILED';
    if (cat === 'arena_bout') return 'BOUT YIELD! +5 MARKS';
    if (cat === 'affair_exposed') return 'JEALOUS BRAWL';

    const aFirst = firstNameUpper(aSnap, 'CHALLENGER');
    const tFirst = firstNameUpper(tSnap, 'DEFENDER');
    const winnerName = leftWon ? aFirst : tFirst;
    const loserName = leftWon ? tFirst : aFirst;
    const loserHp = leftWon ? (tSnap ? (tSnap.hpAfter ?? 1) : 1) : (aSnap ? (aSnap.hpAfter ?? 1) : 1);
    if (loserHp <= 0) return `${loserName} DEFEATED`;
    return leftWon ? `${winnerName} PREVAILS` : `${loserName} DRIVEN BACK`;
  }

  function drawClanStandard(c, cx, footY, col, plantPct, tNow, clanName, clanTrim) {
    const h = Math.round(52 * clamp01(plantPct));
    px(c, cx - 1, footY - h, 2, h, '#94a3b8');
    px(c, cx - 2, footY - h - 2, 4, 3, '#fde047');
    if (plantPct > 0.5) {
      const wave = ((tNow * 8 | 0) & 1);
      const trim = clanTrim || '#fde047';
      const darkCol = hexShift(col || '#38bdf8', -48);
      px(c, cx + 1, footY - h + 3, 20, 15, col);
      px(c, cx + 1, footY - h + 3, 20, 2, trim);
      px(c, cx + 1, footY - h + 16, 20, 2, trim);
      px(c, cx + 20, footY - h + 4 + wave, 3, 13, col);
      const sigil = resolveClanSigilKind(clanName);
      drawClanFlagSigil(c, cx + 6, footY - h + 6, sigil, trim, darkCol);
      return sigil;
    }
    return '';
  }

  // --- Lower Pixel Rim Banner ---
  function drawStageRimBanner(c, text, bgCol, borderCol, textCol) {
    const str = String(text || '').toUpperCase().slice(0, 26);
    const bw = Math.min(242, Math.max(88, str.length * 4 + 18));
    const bx = ((STAGE_W - bw) >> 1) | 0;
    const by = 128;
    px(c, bx, by, bw, 12, bgCol);
    px(c, bx, by, bw, 1, borderCol);
    px(c, bx, by + 11, bw, 1, borderCol);
    px(c, bx, by, 1, 12, borderCol);
    px(c, bx + bw - 1, by, 1, 12, borderCol);
    drawPixelText(c, str, STAGE_W >> 1, by + 3, textCol, 1, '#090d16');
  }

  function drawPixelHeart(c, cx, cy, col, hiCol) {
    px(c, cx - 3, cy - 2, 2, 2, col);
    px(c, cx + 1, cy - 2, 2, 2, col);
    px(c, cx - 4, cy - 1, 8, 2, col);
    px(c, cx - 3, cy + 1, 6, 1, col);
    px(c, cx - 2, cy + 2, 4, 1, col);
    px(c, cx - 1, cy + 3, 2, 1, col);
    if (hiCol) px(c, cx - 2, cy - 1, 1, 1, hiCol);
  }

  function drawBrokenHeart(c, cx, cy, splitU) {
    const sp = Math.round(splitU * 6);
    px(c, cx - 4 - sp, cy - 2, 4, 3, '#f43f5e');
    px(c, cx - 3 - sp, cy + 1, 2, 2, '#f43f5e');
    px(c, cx + 1 + sp, cy - 2, 4, 3, '#be123c');
    px(c, cx + 1 + sp, cy + 1, 2, 2, '#be123c');
  }

  function drawShockBang(c, cx, cy) {
    px(c, cx - 6, cy - 7, 12, 12, '#7f1d1d');
    px(c, cx - 6, cy - 7, 12, 1, '#fde047'); px(c, cx - 6, cy + 4, 12, 1, '#fde047');
    px(c, cx - 6, cy - 7, 1, 12, '#fde047'); px(c, cx + 5, cy - 7, 1, 12, '#fde047');
    drawPixelText(c, '!', cx, cy - 4, '#fef08a', 1, '#090d16');
  }

  function drawQuestionMark(c, cx, cy) {
    px(c, cx - 6, cy - 7, 12, 12, '#1e293b');
    px(c, cx - 6, cy - 7, 12, 1, '#93c5fd'); px(c, cx - 6, cy + 4, 12, 1, '#93c5fd');
    px(c, cx - 6, cy - 7, 1, 12, '#93c5fd'); px(c, cx + 5, cy - 7, 1, 12, '#93c5fd');
    drawPixelText(c, '?', cx, cy - 4, '#e0f2fe', 1, '#090d16');
  }

  // Chunky outlined 16-bit iron Blacksmith's Anvil resting on footY centered at cx
  function drawStageAnvil(c, cx, footY) {
    const x = Math.round(cx);
    const fy = Math.round(footY);
    // Dark outline silhouette
    px(c, x - 16, fy - 20, 10, 5, '#0f172a');
    px(c, x - 10, fy - 21, 24, 7, '#0f172a');
    px(c, x - 7, fy - 14, 16, 7, '#0f172a');
    px(c, x - 11, fy - 7, 24, 7, '#0f172a');
    px(c, x - 13, fy - 4, 28, 4, '#0f172a');
    // Broad flanged base
    px(c, x - 12, fy - 3, 26, 2, '#334155');
    px(c, x - 10, fy - 6, 22, 3, '#475569');
    px(c, x - 10, fy - 6, 22, 1, '#64748b');
    // Waisted iron body
    px(c, x - 6, fy - 13, 14, 7, '#334155');
    px(c, x - 5, fy - 13, 6, 7, '#475569');
    // Tapered horn (left)
    px(c, x - 15, fy - 19, 8, 3, '#64748b');
    px(c, x - 14, fy - 19, 7, 1, '#cbd5e1');
    px(c, x - 12, fy - 16, 5, 1, '#334155');
    // Flat working face & steel highlight
    px(c, x - 9, fy - 20, 22, 5, '#475569');
    px(c, x - 9, fy - 20, 22, 2, '#94a3b8');
    px(c, x - 8, fy - 20, 19, 1, '#e2e8f0');
    // Heel hardy hole detail
    px(c, x + 9, fy - 19, 2, 2, '#1e293b');
  }

  function drawPixelSpark(c, cx, cy, r, col) {
    px(c, cx - r, cy, r * 2 + 1, 1, col);
    px(c, cx, cy - r, 1, r * 2 + 1, col);
    if (r >= 3) {
      px(c, cx - 1, cy - 1, 3, 3, '#ffffff');
    }
  }

  function drawCrescentSmear(c, cx, cy, dir, progU, colMain = '#ffffff', colEdge = '#fde047') {
    const r = 16;
    const steps = 9;
    const startA = -1.25 + progU * 0.4;
    const endA = startA + 1.85;
    for (let i = 0; i < steps; i++) {
      const a = lerp(startA, endA, i / (steps - 1));
      const sx = (cx + Math.cos(a) * r * dir) | 0;
      const sy = (cy + Math.sin(a) * (r * 0.85)) | 0;
      const th = (i === 4 || i === 5) ? 4 : ((i > 1 && i < 7) ? 3 : 2);
      px(c, sx - (th >> 1), sy - (th >> 1), th, th, i >= 5 ? colMain : colEdge);
    }
  }

  // --- Unified 1px Outer-Silhouette Actor Sprite Compositor ---
  function applySilhouetteOutline(aCtx, outlineCol, mode) {
    if (!aCtx || typeof aCtx.getImageData !== 'function' || typeof aCtx.putImageData !== 'function') return;
    const src = aCtx.getImageData(0, 0, ACTOR_BUF_SIZE, ACTOR_BUF_SIZE);
    if (!src || !src.data) return;
    const d = src.data;
    if (!_silOutImg || _silOutImg.width !== ACTOR_BUF_SIZE) {
      _silOutImg = aCtx.createImageData(ACTOR_BUF_SIZE, ACTOR_BUF_SIZE);
    }
    const out = _silOutImg.data;
    out.fill(0);
    const or = outlineCol[0], og = outlineCol[1], ob = outlineCol[2];
    const W = ACTOR_BUF_SIZE;
    for (let y = 1; y < W - 1; y++) {
      const row = y * W;
      for (let x = 1; x < W - 1; x++) {
        const idx = (row + x) * 4;
        const a = d[idx + 3];
        if (a > 24) {
          if (mode === 'white') {
            out[idx] = 255; out[idx + 1] = 255; out[idx + 2] = 255; out[idx + 3] = 255;
          } else if (mode === 'silhouette') {
            out[idx] = 9; out[idx + 1] = 13; out[idx + 2] = 22; out[idx + 3] = 255;
          } else {
            out[idx] = d[idx]; out[idx + 1] = d[idx + 1]; out[idx + 2] = d[idx + 2]; out[idx + 3] = 255;
          }
        } else {
          // 4-neighbor opaque check -> single clean outer 1px contour!
          if (d[idx - 4 + 3] > 24 || d[idx + 4 + 3] > 24 || d[idx - W * 4 + 3] > 24 || d[idx + W * 4 + 3] > 24) {
            out[idx] = or; out[idx + 1] = og; out[idx + 2] = ob; out[idx + 3] = 255;
          }
        }
      }
    }
    aCtx.putImageData(_silOutImg, 0, 0);
  }

  // Zero-allocation mapper from Stage propId to native Mana Seed combat sprite sheet family
  function resolveStageCombatWeapon(sp, propId, snap, out) {
    if (!sp || !(sp.COMBAT_PAGE_START > 0) || !propId || propId === 'none') return false;
    const isWatch = Boolean(snap && (snap.calling === 'Watchman' || snap.calling === 'Sheriff'));
    if (propId === 'iron_blade') {
      out.famBase = sp.PAGE_PONE1; out.famKind = 0; out.weap = sp.CWEAP_SW01; out.off = isWatch ? sp.COFF_SH01 : sp.COFF_NONE;
      return true;
    }
    if (propId === 'pry_dagger') {
      out.famBase = sp.PAGE_PONE1; out.famKind = 0; out.weap = sp.CWEAP_SW01; out.off = sp.COFF_NONE;
      return true;
    }
    if (propId === 'iron_axe' || propId === 'stone_axe') {
      out.famBase = sp.PAGE_PONE1; out.famKind = 0; out.weap = sp.CWEAP_AX01; out.off = sp.COFF_NONE;
      return true;
    }
    if (propId === 'wood_club') {
      out.famBase = sp.PAGE_PONE1; out.famKind = 0; out.weap = sp.CWEAP_MC01; out.off = sp.COFF_NONE;
      return true;
    }
    if (propId === 'watch_baton') {
      out.famBase = sp.PAGE_PONE1; out.famKind = 0; out.weap = sp.CWEAP_MC01; out.off = isWatch ? sp.COFF_SH01 : sp.COFF_NONE;
      return true;
    }
    if (propId === 'watch_halberd' || propId === 'halberd' || propId === 'spear') {
      out.famBase = sp.PAGE_PPOL1; out.famKind = 1; out.weap = propId === 'spear' ? sp.CWEAP_SP01 : sp.CWEAP_HB01; out.off = sp.COFF_NONE;
      return true;
    }
    if (propId === 'hunting_bow') {
      out.famBase = sp.PAGE_PBOW1; out.famKind = 2; out.weap = sp.CWEAP_BO01 + ((((snap && snap.id) | 0) % 3 + 3) % 3); out.off = sp.COFF_QV01;
      return true;
    }
    return false;
  }

  function isStageUprightProp(propId) {
    return propId === 'ale_mug' || propId === 'lantern' || propId === 'poison_vial' ||
           propId === 'tonic_vial' || propId === 'ballot_scroll' || propId === 'rotten_tomato' ||
           propId === 'stolen_loot' || propId === 'tainted_ration' || propId === 'silver_fish';
  }

  function drawStageFigure(targetCtx, cx, footY, scale, snap, poseOrRig = 'idle_guard', opts = null) {
    ensureBuffers(targetCtx);
    const o = opts || {};
    const facing = (o.facing === -1) ? -1 : 1;
    const flashWhite = Boolean(o.flashWhite);
    const silhouetteMode = Boolean(o.silhouetteMode);
    const sackCarry = Boolean(o.sackCarry);
    const lookBack = Boolean(o.lookBack);
    const alpha = (typeof o.alpha === 'number') ? o.alpha : 1;
    const pose = (typeof poseOrRig === 'string') ? poseOrRig : (poseOrRig.pose || poseOrRig.locomotion || 'idle_guard');
    const rig = (typeof poseOrRig === 'object' && poseOrRig) ? poseOrRig : {};
    const propId = rig.heldProp || o.propId || 'none';
    const propAng = rig.heldPropAngle || 0;

    // Exact portrait-to-stage appearance parity!
    const apr = resolveStageAppearance(snap);
    const sPal = apr.skinPalette;
    const hBase = apr.hairColor;
    const hHi = apr.hairHi;
    const hSh = apr.hairShadow;
    const tunic = apr.tunicColor;
    const tunicHi = hexShift(tunic, 22);
    const tunicSh = hexShift(tunic, -24);
    const boots = '#2b1e16';
    const legLight = '#3d4c61';
    const legDark = '#1f2937';
    const inIrons = Boolean((snap && snap.forensicFlags && snap.forensicFlags.inIrons) || o.inIrons);

    // Whole-body stepped pixel keyframe offsets (unambiguous 4-frame distance-driven locomotion!)
    let bodyDx = 0, bodyDy = 0, torsoLean = 0;
    let leadLegX = 2, trailLegX = -2, leadLegCol = legLight, trailLegCol = legDark;
    let backKneeLift = 0;
    let backArmSwing = 0;
    let armSh = 0.25, armEl = 0.4;
    let isDowned = false;
    let isKneel = false;
    const stepIdx = (typeof rig.stepIdx === 'number') ? (rig.stepIdx & 3) : ((typeof o.stepIdx === 'number') ? (o.stepIdx & 3) : (((rig.stridePhase || 0) * 1.5 | 0) & 3));

    if (pose === 'crouch_windup' || pose === 'crouch_rummage') {
      bodyDx = pose === 'crouch_rummage' ? 1 : -2; bodyDy = 3; torsoLean = pose === 'crouch_rummage' ? 3 : -2;
      leadLegX = 4; trailLegX = -4; armSh = pose === 'crouch_rummage' ? 1.15 : -1.25; armEl = 0.55;
    } else if (pose === 'lunge_strike') {
      bodyDx = 3; bodyDy = 1; torsoLean = 4;
      leadLegX = 6; trailLegX = -6; armSh = 1.45; armEl = 0.12;
    } else if (pose === 'gavel_strike') {
      bodyDx = 1; bodyDy = 1; torsoLean = 2;
      leadLegX = 2; trailLegX = -2; armSh = 1.55; armEl = 0.2;
    } else if (pose === 'hit_recoil' || pose === 'recoil') {
      bodyDx = -3; bodyDy = 1; torsoLean = -3;
      leadLegX = 3; trailLegX = -3; armSh = -0.65; armEl = 0.45;
    } else if (pose === 'stagger_kneel' || pose === 'kneel' || pose === 'kneel_salute') {
      isKneel = true; bodyDy = 6; torsoLean = 2;
      armSh = pose === 'kneel_salute' ? 1.25 : 0.6; armEl = pose === 'kneel_salute' ? 0.35 : 0.7;
    } else if (pose === 'wrists_together') {
      bodyDy = 1; armSh = 0.95; armEl = 0.5;
    } else if (pose === 'cheer_hop') {
      bodyDy = (rig.hop ? -2 : 0); armSh = -2.2; armEl = 0.25; backArmSwing = -6;
    } else if (pose === 'raise_banner') {
      bodyDy = 1; armSh = -2.1; armEl = 0.2;
    } else if (pose === 'downed' || pose === 'collapse') {
      isDowned = true;
    } else if (pose === 'walk' || pose === 'sprint' || pose === 'stalk_creep' || pose === 'sneak') {
      const isSpr = (pose === 'sprint');
      const isCreep = (pose === 'stalk_creep' || pose === 'sneak');
      torsoLean = isSpr ? 2 : (isCreep ? 3 : 1);
      if (stepIdx === 0) {
        leadLegX = 3; trailLegX = -3; leadLegCol = legLight; trailLegCol = legDark;
        bodyDy = isCreep ? 2 : 1; armSh = isSpr ? 1.05 : 0.85; backArmSwing = isSpr ? -4 : -2;
      } else if (stepIdx === 1) {
        leadLegX = 0; trailLegX = 0; backKneeLift = 1; leadLegCol = legLight; trailLegCol = legDark;
        bodyDy = isCreep ? 1 : 0; armSh = 0.25; backArmSwing = 0;
      } else if (stepIdx === 2) {
        leadLegX = 3; trailLegX = -3; leadLegCol = legDark; trailLegCol = legLight;
        bodyDy = isCreep ? 2 : 1; armSh = isSpr ? -0.65 : -0.35; backArmSwing = isSpr ? 4 : 2;
      } else {
        leadLegX = 0; trailLegX = 0; backKneeLift = 1; leadLegCol = legDark; trailLegCol = legLight;
        bodyDy = isCreep ? 1 : 0; armSh = 0.25; backArmSwing = 0;
      }
    }
    if (rig.shAng !== undefined) armSh = rig.shAng;
    if (rig.elAng !== undefined) armEl = rig.elAng;
    if (rig.torsoLean !== undefined) torsoLean = Math.round(rig.torsoLean);

    // Contact shadow oval directly on continuous terrain strip
    if (alpha > 0.4 && !silhouetteMode) {
      pxOval(targetCtx, cx | 0, (footY + 1) | 0, isDowned ? 15 : 8, 2, 'rgba(9,13,22,0.52)');
    }

    // Route non-silhouette Stage actors through Mana Seed sprites when enabled & loaded
    const useMsStage = !silhouetteMode && !(Sim.App && Sim.App.spriteVillagers === false) && Sim.Sprites && typeof Sim.Sprites.drawNpcPageSprite === 'function';
    if (useMsStage && snap) {
      const sp = Sim.Sprites;
      const stageTag = apr.isChild ? 'Child' : (apr.isElder ? 'Elder' : 'Adult');
      sp.resolveNpcSprites(snap, stageTag, (Sim.App && Sim.App.world) || null);
      if (sp.isNpcReady(snap)) {
        const msDir = facing === -1 ? sp.DIR_LEFT : sp.DIR_RIGHT;
        const stageTick = (typeof rig.animTick === 'number') ? rig.animTick : ((typeof o.animTick === 'number') ? o.animTick : _activeStageFrame);
        let msPage = sp.PAGE_P1;
        let msRow = msDir;
        let msCol = 0;
        let msWalk = -1;
        let msTool = 0;
        let msOffhand = 0;
        let usedNativeWeapon = false;

        if (isDowned) {
          msPage = sp.PAGE_P4; msRow = 4; msCol = 4;
        } else if (pose === 'walk' || pose === 'sprint' || pose === 'stalk_creep' || pose === 'sneak') {
          msPage = sp.PAGE_P1; msRow = 4 + msDir; msCol = stepIdx % sp.WALK_FRAMES; msWalk = msCol;
        } else if (pose === 'lunge_strike' || pose === 'gavel_strike' || pose === 'crouch_windup') {
          msPage = sp.PAGE_P2; msRow = msDir; msCol = pose === 'crouch_windup' ? 0 : (1 + ((stageTick >> 1) % 3));
        } else if (isKneel || pose === 'crouch_rummage') {
          msPage = sp.PAGE_P4; msRow = 4 + msDir; msCol = 5;
        }

        const nativeCombatOk = (typeof sp.hasNativeCombatWardrobe !== 'function') || sp.hasNativeCombatWardrobe(snap);
        const canUseCombat = nativeCombatOk && !isDowned && !isKneel && !inIrons && pose !== 'crouch_rummage' && pose !== 'wrists_together' &&
          propId !== 'none' && resolveStageCombatWeapon(sp, propId, snap, _stageCombatOut);
        if (canUseCombat) {
          const famBase = _stageCombatOut.famBase;
          const famKind = _stageCombatOut.famKind;
          const cWeap = _stageCombatOut.weap;
          const cOff = _stageCombatOut.off;
          if (typeof sp.ensureNpcCombatPageLoaded === 'function') {
            sp.ensureNpcCombatPageLoaded(snap, famBase, cWeap, cOff);
            sp.ensureNpcCombatPageLoaded(snap, famBase + 1, cWeap, cOff);
            sp.ensureNpcCombatPageLoaded(snap, famBase + 2, cWeap, cOff);
          }
          let cPage = famBase + 1;
          let cRow = msDir;
          let cCol = (stageTick >> 3) & 3;
          if (pose === 'hit_recoil' || pose === 'recoil') {
            cPage = famBase; cRow = msDir; cCol = 5;
          } else if (pose === 'crouch_windup') {
            if (famKind === 2) {
              cPage = sp.PAGE_PBOW3; cRow = 4 + msDir; cCol = 2 + ((stageTick >> 2) & 1);
            } else {
              cPage = famBase + 1; cRow = 4 + msDir; cCol = 0;
            }
          } else if (pose === 'lunge_strike' || pose === 'gavel_strike') {
            if (famKind === 0) {
              cPage = sp.PAGE_PONE3; cRow = msDir; cCol = (stageTick >> 1) & 3;
            } else if (famKind === 1) {
              cPage = sp.PAGE_PPOL3; cRow = 4 + msDir; cCol = (stageTick >> 1) % 3;
            } else {
              cPage = sp.PAGE_PBOW3; cRow = 4 + msDir; cCol = 4 + ((stageTick >> 1) & 3);
            }
          } else if (pose === 'walk' || pose === 'sprint' || pose === 'stalk_creep' || pose === 'sneak') {
            cPage = famBase + 1; cRow = msDir; cCol = 4 + (stepIdx & 1);
          } else if (pose === 'raise_banner' || pose === 'cheer_hop') {
            cPage = famBase; cRow = msDir; cCol = 3;
          }
          if (typeof sp.isNpcCombatPageReady === 'function' && sp.isNpcCombatPageReady(snap, cPage, cWeap, cOff)) {
            msPage = cPage;
            msRow = cRow;
            msCol = cCol;
            msTool = cWeap;
            msOffhand = cOff;
            usedNativeWeapon = true;
          }
        }

        const msScale = (apr.isChild ? 0.85 : (apr.isElder ? 1.01 : 1.05)) * scale;
        const effBodyDy = (usedNativeWeapon && pose === 'crouch_windup') ? 0 : bodyDy;
        const drawX = (cx + bodyDx) | 0;
        const drawY = (footY + effBodyDy) | 0;
        targetCtx.save();
        targetCtx.globalAlpha = alpha;
        targetCtx.imageSmoothingEnabled = false;
        sp.drawNpcPageSprite(targetCtx, snap, msPage, msRow, msCol, drawX, drawY, msScale, msDir, msWalk, false, msTool, false, msOffhand);
        if (!isDowned && snap._msAccent && Sim.drawCodexAccent) {
          const sAccScale = msScale / sp.ADULT_SCALE;
          targetCtx.save();
          targetCtx.translate(drawX, drawY - 11.5 * sAccScale);
          targetCtx.scale(sAccScale, sAccScale);
          Sim.drawCodexAccent(targetCtx, snap._msAccent, 0, 0, msDir, 0);
          targetCtx.restore();
        }
        if (propId !== 'none' && !isDowned && !usedNativeWeapon && !inIrons && pose !== 'wrists_together') {
          const hAng = armSh + armEl * 0.45;
          const reachX = Math.sin(armSh) * 3.8 + Math.sin(hAng) * 3.8;
          const reachY = Math.cos(armSh) * 3.8 + Math.cos(hAng) * 3.8;
          const handX = Math.round(drawX + facing * ((1.5 + torsoLean * 0.35 + reachX) * msScale));
          const handY = Math.round(drawY + (-15.5 + reachY) * msScale);
          const localAng = (propId === 'hunting_bow')
            ? ((pose === 'crouch_windup' ? -0.15 : 0) + propAng)
            : (isStageUprightProp(propId)
              ? ((0.25 - armSh) * 0.25 + propAng)
              : ((1.2 - hAng) + propAng));
          targetCtx.save();
          targetCtx.translate(handX, handY);
          if (facing === -1) targetCtx.scale(-1, 1);
          drawStageWeaponProp(targetCtx, propId, 0, 0, localAng);
          targetCtx.restore();
        }
        if (flashWhite) {
          targetCtx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          targetCtx.fillRect(drawX - 10, drawY - 26, 20, 26);
        }
        targetCtx.restore();

        const rOffMs = facing * 7;
        if (alpha >= 0.8 && _activeTel && snap) {
          if (snap === _activeActorSnap || (snap.id !== undefined && _activeActorSnap && snap.id === _activeActorSnap.id)) {
            _activeTel.actorDrawn = true;
            _activeTel.actorX = cx | 0;
            _activeTel.actorPose = pose;
            _activeTel.actorStepIdx = stepIdx;
            _activeTel.actorDir = facing;
          } else if (_activeTargetSnap && (snap === _activeTargetSnap || (snap.id !== undefined && _activeTargetSnap && snap.id === _activeTargetSnap.id))) {
            _activeTel.targetDrawn = true;
            _activeTel.targetX = cx | 0;
            _activeTel.targetPose = pose;
            _activeTel.targetStepIdx = stepIdx;
            _activeTel.targetDir = facing;
          } else if (_activeActorCSnap && (snap === _activeActorCSnap || (snap.id !== undefined && _activeActorCSnap && snap.id === _activeActorCSnap.id))) {
            _activeTel.actorCDrawn = true;
            _activeTel.actorCX = cx | 0;
            _activeTel.actorCPose = pose;
            _activeTel.actorCStepIdx = stepIdx;
            _activeTel.actorCDir = facing;
          }
        }
        return {
          cx: cx | 0,
          footY: footY | 0,
          stepIdx,
          facing,
          pose,
          leftHandX: (cx + rOffMs - 3) | 0,
          leftHandY: (footY - 21) | 0,
          rightHandX: (cx + rOffMs + 3) | 0,
          rightHandY: (footY - 21) | 0,
          backFootX: (cx + trailLegX) | 0,
          frontFootX: (cx + leadLegX) | 0
        };
      }
    }

    // Draw unified actor onto 64x64 scratch buffer WITHOUT internal joint black outlines!
    const useBuf = Boolean(_actorCtx && _actorBuf);
    const ac = useBuf ? _actorCtx : targetCtx;
    const ox = useBuf ? 32 : (cx | 0);
    const oy = useBuf ? 54 : (footY | 0);
    if (useBuf) ac.clearRect(0, 0, ACTOR_BUF_SIZE, ACTOR_BUF_SIZE);

    ac.save();
    ac.translate(ox, oy);
    if (facing === -1) ac.scale(-1, 1);

    if (isDowned) {
      px(ac, -13, -7, 14, 6, tunic);
      px(ac, -13, -7, 14, 2, tunicHi);
      px(ac, -20, -6, 8, 4, legDark);
      px(ac, -23, -7, 3, 5, boots);
      px(ac, 1, -9, 7, 7, sPal[0]);
      px(ac, 2, -10, 6, 3, hBase);
      if (apr.hasLongHair) px(ac, -1, -9, 4, 6, hSh);
      if (apr.facialHair > 0) px(ac, 4, -5, 4, 3, apr.beardColor);
    } else {
      // Back-hair drape layer (long hair, braids, topknot, bun) — ALWAYS visible behind shoulders & below caps!
      if (apr.hasLongHair) {
        px(ac, -7 + bodyDx + (torsoLean >> 1), -29 + bodyDy, 5, apr.hairStyle === 8 ? 16 : 14, hSh);
        px(ac, -6 + bodyDx + (torsoLean >> 1), -28 + bodyDy, 3, apr.hairStyle === 8 ? 14 : 12, hBase);
        if (apr.hairStyle === 8) px(ac, -7 + bodyDx, -14 + bodyDy, 4, 2, '#d97706'); // braid tie
      } else if (apr.hairStyle === 5) {
        px(ac, -6 + bodyDx + torsoLean, -38 + bodyDy, 5, 5, hBase); // topknot
      } else if (apr.hairStyle === 9) {
        px(ac, -7 + bodyDx + torsoLean, -36 + bodyDy, 6, 6, hBase); // high bun
      }

      // High-shoulder burlap sack / eviction bundle (behind upper shoulder, NEVER pelvis!)
      if (sackCarry) {
        pxOval(ac, -7 + bodyDx, -25 + bodyDy, 6, 6, '#92623a');
        pxOval(ac, -8 + bodyDx, -27 + bodyDy, 4, 3, '#b88250');
        px(ac, -3 + bodyDx, -24 + bodyDy, 4, 3, '#6b4226');
      }

      // Legs (unambiguous left/right trouser shade swap on 4-frame stride!)
      if (isKneel) {
        px(ac, -4 + bodyDx, -10 + bodyDy, 6, 7, legDark);
        px(ac, -6 + bodyDx, -4 + bodyDy, 5, 4, boots);
        px(ac, 2 + bodyDx, -9 + bodyDy, 4, 6, legLight);
        px(ac, 2 + bodyDx, -4 + bodyDy, 5, 4, boots);
      } else {
        // Trail leg
        pxLine(ac, -1 + bodyDx, -13 + bodyDy, trailLegX, -2 - backKneeLift, trailLegCol, 4);
        px(ac, trailLegX - 2, -3 - backKneeLift, 5, 3, boots);
        // Lead leg
        pxLine(ac, 1 + bodyDx, -13 + bodyDy, leadLegX, -2, leadLegCol, 4);
        px(ac, leadLegX - 1, -3, 6, 3, boots);
      }

      // Flared Calling tunic / cloak torso
      const tx = -5 + bodyDx + (torsoLean >> 1);
      const ty = -25 + bodyDy;
      px(ac, tx, ty, 10, 14, tunic);
      px(ac, tx, ty, 3, 13, tunicHi);
      px(ac, tx + 8, ty, 2, 13, tunicSh);
      px(ac, tx - 1, ty + 10, 12, 4, tunicSh);
      px(ac, tx, ty + 9, 10, 2, '#2b1a0e');
      px(ac, tx + 4, ty + 9, 2, 2, '#fbbf24');

      // Back arm (swings opposite to front arm, rises during cheer_hop)
      px(ac, tx - 2, ty + 2 + backArmSwing, 3, 7, tunicSh);

      // Head (supports lookBack glance while body keeps sprinting forward!)
      const hx = -4 + bodyDx + torsoLean;
      const hy = -34 + bodyDy;
      px(ac, hx, hy, 9, 9, sPal[0]);
      px(ac, hx, hy, 3, 9, sPal[1]);
      // Crown & side/fringe hair in EXACT hairColor (even under caps!)
      px(ac, hx - 1, hy - 2, 11, 4, hBase);
      px(ac, hx + 1, hy - 2, 5, 2, hHi);
      px(ac, hx - 1, hy + 1, 3, apr.hasLongHair ? 8 : 4, hBase); // visible sideburn/temple hair
      if (apr.hasLongHair) px(ac, hx + 1, hy + 1, 2, 3, hHi);

      // Eye + trait brow (flips to back side when lookBack === true!)
      const eyeX = lookBack ? hx + 1 : hx + 5;
      px(ac, eyeX, hy + 3, 2, 2, '#f8fafc');
      px(ac, lookBack ? eyeX : eyeX + 1, hy + 3, 1, 2, '#090d16');
      px(ac, eyeX - 1, hy + 2, 4, 1, hasTrait(snap, 'bloodthirsty') || hasTrait(snap, 'vengeful') ? '#1e1b18' : hSh);

      // Full facial hair layers (1=stubble, 2=mustache, 3=goatee, 4=full beard, 5=forked beard)
      if (apr.facialHair > 0) {
        const bx = lookBack ? hx : hx + 3;
        if (apr.facialHair === 1) {
          px(ac, bx, hy + 7, 6, 2, hSh);
        } else if (apr.facialHair === 2) {
          px(ac, bx + 1, hy + 5, 5, 2, apr.beardColor);
        } else if (apr.facialHair === 3) {
          px(ac, bx + 2, hy + 6, 4, 4, apr.beardColor);
        } else if (apr.facialHair === 4) {
          px(ac, bx - 1, hy + 5, 8, 5, apr.beardColor);
          px(ac, bx, hy + 6, 3, 3, hHi);
        } else {
          px(ac, bx - 1, hy + 5, 8, 4, apr.beardColor);
          px(ac, bx, hy + 9, 2, 2, apr.beardColor);
          px(ac, bx + 4, hy + 9, 2, 2, apr.beardColor);
        }
      }

      // Calling cap / helmet / hood (positioned above fringe so hairColor ALWAYS reads clearly!)
      if (apr.calling === 'Watchman' || apr.calling === 'Hunter') {
        px(ac, hx - 1, hy - 4, 11, 2, apr.calling === 'Watchman' ? '#475569' : '#3f6212');
        px(ac, hx, hy - 2, 9, 1, apr.calling === 'Watchman' ? '#64748b' : '#4d7c0f');
      } else if (apr.calling === 'Gravetender' || (snap && snap.isExiled)) {
        px(ac, hx - 2, hy - 4, 12, 3, '#1e293b');
      }

      // Front articulated weapon/action arm (no dark internal joint outline!)
      const shX = tx + 6;
      const shY = ty + 3;
      const elX = Math.round(shX + Math.sin(armSh) * 5);
      const elY = Math.round(shY + Math.cos(armSh) * 5);
      const hAng = armSh + armEl * 0.45;
      const handX = Math.round(elX + Math.sin(hAng) * 5);
      const handY = Math.round(elY + Math.cos(hAng) * 5);
      pxLine(ac, shX, shY, elX, elY, tunicHi, 3);
      pxLine(ac, elX, elY, handX, handY, sPal[0], 3);
      if (sackCarry) px(ac, handX - 1, handY - 1, 3, 3, sPal[1]);
      if (inIrons || pose === 'wrists_together') {
        px(ac, handX - 2, handY - 1, 4, 3, inIrons ? '#475569' : sPal[0]);
        if (inIrons) px(ac, handX - 1, handY, 2, 1, '#cbd5e1');
      } else if (propId !== 'none') {
        drawStageWeaponProp(ac, propId, handX, handY, (1.2 - hAng) + propAng);
      }
    }
    ac.restore();

    if (useBuf) {
      applySilhouetteOutline(_actorCtx, [9, 13, 22], flashWhite ? 'white' : (silhouetteMode ? 'silhouette' : 'normal'));
      targetCtx.save();
      targetCtx.globalAlpha = alpha;
      targetCtx.imageSmoothingEnabled = false;
      targetCtx.drawImage(_actorBuf, (cx - ox) | 0, (footY - oy) | 0);
      targetCtx.restore();
    }

    const rOff = facing * 7;
    if (alpha >= 0.8 && _activeTel && snap) {
      if (snap === _activeActorSnap || (snap.id !== undefined && _activeActorSnap && snap.id === _activeActorSnap.id)) {
        _activeTel.actorDrawn = true;
        _activeTel.actorX = cx | 0;
        _activeTel.actorPose = pose;
        _activeTel.actorStepIdx = stepIdx;
        _activeTel.actorDir = facing;
      } else if (_activeTargetSnap && (snap === _activeTargetSnap || (snap.id !== undefined && snap.id === _activeTargetSnap.id))) {
        _activeTel.targetDrawn = true;
        _activeTel.targetX = cx | 0;
        _activeTel.targetPose = pose;
        _activeTel.targetStepIdx = stepIdx;
        _activeTel.targetDir = facing;
      } else if (_activeActorCSnap && (snap === _activeActorCSnap || (snap.id !== undefined && snap.id === _activeActorCSnap.id))) {
        _activeTel.actorCDrawn = true;
        _activeTel.actorCX = cx | 0;
        _activeTel.actorCPose = pose;
        _activeTel.actorCStepIdx = stepIdx;
        _activeTel.actorCDir = facing;
      }
    }
    return {
      cx: cx | 0,
      footY: footY | 0,
      stepIdx,
      facing,
      pose,
      leftHandX: (cx + rOff - 3) | 0,
      leftHandY: (footY - 21) | 0,
      rightHandX: (cx + rOff + 3) | 0,
      rightHandY: (footY - 21) | 0,
      backFootX: (cx + trailLegX) | 0,
      frontFootX: (cx + leadLegX) | 0
    };
  }

  // --- Native 512x288 GBA Tactical Nameplate HUD ---
  function drawStageNameplate(ctx, x, y, w, snap, dispHp, trailHp, opts) {
    if (!snap) return;
    const o = opts || {};
    const side = o.side || 'left';
    const maxHp = Math.max(1, snap.maxHp || 100);
    const hpPct = clamp01((dispHp || 0) / maxHp);
    const trPct = clamp01((trailHp || 0) / maxHp);

    ctx.save();
    ctx.fillStyle = 'rgba(11, 16, 30, 0.90)';
    ctx.fillRect(x, y, w, 52);
    ctx.strokeStyle = o.highlight ? '#fde047' : '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, 50);

    // Embedded live 36x36 portrait bust from Sim.Appearances
    const portX = side === 'left' ? x + 7 : x + w - 43;
    const txtX = side === 'left' ? x + 50 : x + 9;
    const txtW = w - 58;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(portX, y + 8, 36, 36);
    if (A().drawPortrait) {
      A().drawPortrait(ctx, portX, y + 8, 36, snap, { hour: o.hour, isIndoors: o.isIndoors, inSnow: o.inSnow });
    }
    ctx.strokeStyle = snap.clanColor || '#475569';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(portX, y + 8, 36, 36);

    // Name & Calling line
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const title = String(snap.name || 'Villager') + (o.labelSuffix || '');
    ctx.fillText(title.slice(0, 22), txtX, y + 7);
    ctx.font = '600 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    const role = (snap.geniusRole ? `\u2726 ${snap.geniusRole}` : (snap.calling || 'Villager'));
    ctx.fillText(role.slice(0, 22), txtX, y + 21);

    // Status strip OR segmented notched HP bar with white damage trail!
    if (o.statusLabel) {
      ctx.fillStyle = o.statusColor || '#1e3a8a';
      ctx.fillRect(txtX, y + 34, txtW, 13);
      ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(o.statusLabel, txtX + txtW * 0.5, y + 36);
    } else if (o.meterRatio !== undefined) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(txtX, y + 34, txtW, 12);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(txtX, y + 34, Math.round(txtW * clamp01(o.meterRatio)), 12);
      ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.fillText(o.meterLabel || '', txtX + txtW * 0.5, y + 36);
    } else {
      const barY = y + 35;
      const barH = 10;
      ctx.fillStyle = '#090d16';
      ctx.fillRect(txtX, barY, txtW, barH);
      // White damage trail
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(txtX + 1, barY + 1, Math.round((txtW - 2) * trPct), barH - 2);
      // Live notched HP fill
      const hpCol = hpPct > 0.5 ? '#22c55e' : (hpPct > 0.25 ? '#f59e0b' : '#ef4444');
      ctx.fillStyle = hpCol;
      ctx.fillRect(txtX + 1, barY + 1, Math.round((txtW - 2) * hpPct), barH - 2);
      // 10-segment tactical notches
      ctx.fillStyle = 'rgba(9,13,22,0.45)';
      for (let ni = 1; ni < 10; ni++) {
        ctx.fillRect(txtX + Math.round((txtW * ni) / 10), barY + 1, 1, barH - 2);
      }
      ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'right';
      ctx.fillText(`HP ${Math.max(0, Math.round(dispHp))}/${maxHp}`, txtX + txtW - 1, y + 21);
    }
    ctx.restore();
  }

  // --- Main Stage Scene Dispatcher ---
  function drawStageScene(ctx, canvasW, canvasH, vig, tRaw, outTelemetry = null) {
    if (!ctx || !vig) return;
    ensureBuffers(ctx);
    const sc = _stageCtx;
    const t = clamp01(Number.isFinite(tRaw) ? tRaw : 0);
    const cat = vig.category || 'murder';
    const sm = vig.subMode || '';
    const st = vig.subtype || sm || cat;
    const bd = vig.stageBackdrop || 'town_plaza';
    const isIndoors = (bd === 'wood_cabin' || bd === 'stone_manor' || bd === 'mead_hall' || bd === 'moot_hall' || bd === 'stone_gaol' || bd === 'stone_morgue');
    const snowCover = (typeof vig.snowCover === 'number') ? vig.snowCover : 0;
    const isSnowGround = (vig.weather === 'Snow') || (vig.weather !== 'Rain' && snowCover > 0.15);

    const aSnap = vig.actor || { name: 'Actor', calling: 'Villager', lookBits: legacyLook(1, 'Actor'), hpBefore: 100, hpAfter: 100, maxHp: 100, forensicFlags: {} };
    const tSnap = vig.target || null;
    const cSnap = vig.actorC || null;
    const oSnap = vig.official || null;
    const av = vig.animVariant || 0;

    let aDispHp = aSnap.hpBefore !== undefined ? aSnap.hpBefore : 100;
    let aTrailHp = aDispHp;
    let dispHp = tSnap ? (tSnap.hpBefore !== undefined ? tSnap.hpBefore : 100) : 100;
    let trailHp = dispHp;
    let aPropHUD = vig.weaponUsed || aSnap.weaponUsed || 'none';
    let tPropHUD = (tSnap && (tSnap.weaponUsed || tSnap.tool)) || 'none';

    const tel = outTelemetry || null;
    if (tel) {
      tel.usedEllipticalPodium = false;
      tel.pixelBufferW = STAGE_W;
      tel.pixelBufferH = STAGE_H;
      tel.imageSmoothingEnabled = false;
      tel.activePhase = st;
      tel.hitstopActive = false;
      tel.leftHp = aDispHp;
      tel.rightHp = dispHp;
      tel.actorX = 0; tel.targetX = 0; tel.actorCX = 0;
      tel.actorDrawn = false; tel.targetDrawn = false; tel.actorCDrawn = false;
      tel.actorPose = ''; tel.targetPose = ''; tel.actorCPose = '';
      tel.actorStepIdx = 0; tel.targetStepIdx = 0; tel.actorCStepIdx = 0;
      tel.cuffLeftX = -1; tel.cuffLeftY = -1;
      tel.cuffRightX = -1; tel.cuffRightY = -1;
      tel.bannerY = 128;
    }

    const isTwoWayClash = (
      cat === 'boundary_brawl' || cat === 'tavern_brawl' ||
      (cat === 'affair_exposed' && sm === 'jealous_brawl') ||
      (cat === 'apprehension' && vig.resistedArrest && vig.isMutual)
    );
    const isMurderCutscene = (cat === 'murder' || (cat === 'affair_exposed' && sm === 'crime_of_passion'));

    // --- PASS 1: Render entire stage onto crisp 256x144 pixel buffer ---
    sc.save();
    sc.imageSmoothingEnabled = false;
    sc.clearRect(0, 0, STAGE_W, STAGE_H);

    let shakeX = 0, shakeY = 0;
    let useTwoWayHUD = false;

    _activeTel = tel;
    _activeActorSnap = aSnap;
    _activeTargetSnap = tSnap;
    _activeActorCSnap = cSnap;
    _activeStageFrame = Math.round(t * 180);
    try {

    if (cat === 'arena_bout' && tSnap) {
      // v2.2.3d: Multi-Exchange Arena Bout (180 frames — Square Up -> A Strikes -> B Counters -> A Finisher -> Yield & Salute!)
      useTwoWayHUD = true;
      const f = Math.round(t * 180);
      const aMax = Math.max(1, aSnap.maxHp || 100);
      const bMax = Math.max(1, tSnap.maxHp || 100);
      const hpAEnd = Math.max(1, Math.min(aMax, aSnap.hpAfter !== undefined ? aSnap.hpAfter : 74));
      const hpAStart = Math.max(hpAEnd, aSnap.hpBefore !== undefined ? aSnap.hpBefore : aMax);
      const effHpAStart = hpAStart > hpAEnd ? hpAStart : Math.min(aMax, hpAEnd + 26);
      const hpBEnd = Math.max(1, Math.min(bMax, tSnap.hpAfter !== undefined ? tSnap.hpAfter : 20));
      const hpBStart = Math.max(hpBEnd, tSnap.hpBefore !== undefined ? tSnap.hpBefore : bMax);
      const effHpBStart = hpBStart > hpBEnd ? hpBStart : Math.min(bMax, hpBEnd + 60);
      const bDmgTotal = Math.max(2, effHpBStart - hpBEnd);
      const bDmg1 = Math.max(1, Math.round(bDmgTotal * 0.5));
      const bDmg2 = Math.max(1, bDmgTotal - bDmg1);
      const bMidHp = effHpBStart - bDmg1;
      const aDmg = Math.max(0, effHpAStart - hpAEnd);

      let ax = 88, tx = 168, aPose = 'idle_guard', tPose = 'idle_guard', aStep = 0, tStep = 0;
      let aFlash = false, tFlash = false, isHitstop = false;
      let drawSlashDir = 0, slashX = 128;
      let showAfterL = false, showAfterR = false;
      let popX = -1, popY = 0, popVal = 0, popCol = '#fde047';
      let exPhase = 'square_up';

      aDispHp = effHpAStart; aTrailHp = effHpAStart;
      dispHp = effHpBStart; trailHp = effHpBStart;

      if (f <= 32) {
        // f=0..32: Square Up
        exPhase = 'square_up';
        if (f <= 24) {
          ax = Math.round(lerp(44, 88, f / 24));
          tx = Math.round(lerp(212, 168, f / 24));
          aPose = 'walk'; tPose = 'walk';
          aStep = computeStepIdx(ax, 44, 4); tStep = computeStepIdx(tx, 212, 4);
        } else {
          aPose = 'crouch_windup'; tPose = 'crouch_windup';
        }
      } else if (f <= 68) {
        // f=33..68: Exchange 1 — Actor A Strikes (2f hitstop at f=43..44)
        exPhase = 'exchange_1_a';
        if (f <= 42) {
          ax = Math.round(lerp(88, 138, easeOutCubic(segU(f, 33, 42))));
          aPose = 'lunge_strike'; showAfterL = true;
          drawSlashDir = 1; slashX = 152;
        } else if (f <= 44) {
          ax = 138; tx = 172; aPose = 'lunge_strike'; tPose = 'hit_recoil';
          tFlash = true; isHitstop = true; drawSlashDir = 1; slashX = 152;
          dispHp = bMidHp; trailHp = effHpBStart;
          popX = tx; popY = BASE_FOOT_Y - 46; popVal = bDmg1;
        } else if (f <= 52) {
          ax = 138; tx = 170; aPose = 'idle_guard'; tPose = 'hit_recoil';
          dispHp = bMidHp; trailHp = lerp(effHpBStart, bMidHp, segU(f, 45, 52));
          popX = tx; popY = BASE_FOOT_Y - 46 - Math.round(segU(f, 45, 52) * 5); popVal = bDmg1;
        } else {
          ax = Math.round(lerp(138, 88, segU(f, 53, 68)));
          tx = 168; aPose = 'walk'; aStep = computeStepIdx(ax, 138, 4);
          tPose = 'idle_guard';
          dispHp = bMidHp; trailHp = bMidHp;
        }
      } else if (f <= 108) {
        // f=69..108: Exchange 2 — Actor B Counter-Strikes (2f hitstop at f=87..88)
        exPhase = 'exchange_2_b';
        dispHp = bMidHp; trailHp = bMidHp;
        if (f <= 76) {
          tPose = 'crouch_windup'; aPose = 'idle_guard';
        } else if (f <= 86) {
          tx = Math.round(lerp(168, 118, easeOutCubic(segU(f, 77, 86))));
          tPose = 'lunge_strike'; showAfterR = true;
          drawSlashDir = -1; slashX = 104;
        } else if (f <= 88) {
          tx = 118; ax = 84; tPose = 'lunge_strike'; aPose = 'hit_recoil';
          aFlash = true; isHitstop = true; drawSlashDir = -1; slashX = 104;
          aDispHp = hpAEnd; aTrailHp = effHpAStart;
          popX = ax; popY = BASE_FOOT_Y - 46; popVal = aDmg; popCol = '#fca5a5';
        } else if (f <= 95) {
          tx = 118; ax = 86; tPose = 'idle_guard'; aPose = 'hit_recoil';
          aDispHp = hpAEnd; aTrailHp = lerp(effHpAStart, hpAEnd, segU(f, 89, 95));
          popX = ax; popY = BASE_FOOT_Y - 46 - Math.round(segU(f, 89, 95) * 5); popVal = aDmg; popCol = '#fca5a5';
        } else {
          tx = Math.round(lerp(118, 168, segU(f, 96, 108)));
          ax = 88; tPose = 'walk'; tStep = computeStepIdx(tx, 118, 4);
          aPose = 'idle_guard';
          aDispHp = hpAEnd; aTrailHp = hpAEnd;
        }
      } else if (f <= 145) {
        // f=109..145: Exchange 3 — Finishing Blow (3f hitstop + 1px shake at f=126..128)
        exPhase = 'exchange_3_finisher';
        aDispHp = hpAEnd; aTrailHp = hpAEnd;
        if (f <= 116) {
          aPose = 'crouch_windup'; tPose = 'idle_guard';
          dispHp = bMidHp; trailHp = bMidHp;
        } else if (f <= 125) {
          ax = Math.round(lerp(88, 138, easeOutCubic(segU(f, 117, 125))));
          aPose = 'lunge_strike'; showAfterL = true;
          drawSlashDir = 1; slashX = 152;
          dispHp = bMidHp; trailHp = bMidHp;
        } else if (f <= 128) {
          ax = 138; tx = 176; aPose = 'lunge_strike'; tPose = 'hit_recoil';
          tFlash = true; isHitstop = true; drawSlashDir = 1; slashX = 152;
          shakeX = (f & 1) ? 1 : -1; shakeY = 1;
          dispHp = hpBEnd; trailHp = bMidHp;
          popX = tx; popY = BASE_FOOT_Y - 46; popVal = bDmg2;
        } else {
          ax = Math.round(lerp(138, 102, segU(f, 129, 145)));
          tx = 176; aPose = 'walk'; aStep = computeStepIdx(ax, 138, 4);
          tPose = f <= 136 ? 'hit_recoil' : 'kneel_salute';
          dispHp = hpBEnd; trailHp = lerp(bMidHp, hpBEnd, segU(f, 129, 144));
        }
      } else {
        // f=146..180: Yield & Salute
        exPhase = 'yield_salute';
        ax = 102; tx = 176;
        aPose = f <= 158 ? 'raise_banner' : 'idle_guard';
        tPose = 'kneel_salute';
        aDispHp = hpAEnd; aTrailHp = hpAEnd;
        dispHp = hpBEnd; trailHp = hpBEnd;
      }

      sc.translate(shakeX, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      if (showAfterL) drawStageFigure(sc, ax - 12, BASE_FOOT_Y, 1, aSnap, 'lunge_strike', { facing: 1, alpha: 0.32, propId: aPropHUD });
      if (showAfterR) drawStageFigure(sc, tx + 12, BASE_FOOT_Y, 1, tSnap, 'lunge_strike', { facing: -1, alpha: 0.32, propId: tPropHUD });
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: aPropHUD !== 'none' ? aPropHUD : 'wood_club' }, { facing: 1, flashWhite: aFlash });
      drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep, heldProp: tPropHUD !== 'none' ? tPropHUD : 'wood_club' }, { facing: -1, flashWhite: tFlash });
      if (drawSlashDir !== 0) drawCrescentSmear(sc, slashX, BASE_FOOT_Y - 22, drawSlashDir, segU(f, 33, 128));
      if (isHitstop) drawPixelSpark(sc, drawSlashDir > 0 ? 152 : 104, BASE_FOOT_Y - 22, f >= 126 ? 6 : 4, '#fef08a');
      if (popX >= 0 && popVal > 0) drawPixelDmgPopup(sc, popX, popY, popVal, popCol);
      const aBan = 'BOUT YIELD! +5 MARKS';
      if (f >= 146) drawStageRimBanner(sc, aBan, 'rgba(15,23,42,0.95)', '#fbbf24', '#fde68a');
      if (tel) {
        tel.activePhase = exPhase;
        tel.exchangePhase = exPhase;
        tel.actorAAttacked = (f >= 33 && f <= 44) || (f >= 117 && f <= 128);
        tel.actorBAttacked = (f >= 77 && f <= 88);
        tel.hitstopActive = isHitstop;
        tel.cameraShake = Math.abs(shakeX);
        tel.leftHp = aDispHp;
        tel.rightHp = dispHp;
        tel.bannerText = aBan;
      }
    } else if (isTwoWayClash && tSnap) {
      useTwoWayHUD = true;
      const hasIntroShock = (cat === 'affair_exposed' && sm === 'jealous_brawl');
      const u = hasIntroShock ? segU(t, 0.18, 1.0) : t;
      const totalDmgL = Math.max(0, (vig.dmgLeft !== undefined ? vig.dmgLeft : Math.max(0, aSnap.hpBefore - aSnap.hpAfter)));
      const totalDmgR = Math.max(0, (vig.dmgRight !== undefined ? vig.dmgRight : Math.max(0, tSnap.hpBefore - tSnap.hpAfter)));
      const hasBeat2 = Boolean(vig.isMutual || vig.resistedArrest || totalDmgL > 0);
      const b1Dmg = hasBeat2 ? Math.max(1, Math.round(totalDmgR * 0.65)) : totalDmgR;
      const b2Dmg = totalDmgL;
      const b3DmgR = Math.max(0, totalDmgR - b1Dmg);
      const leftWon = (vig.winnerSlot || 1) === 1;

      if (hasIntroShock && t < 0.18) {
        drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t);
        drawStageFigure(sc, 76, BASE_FOOT_Y, 1, aSnap, 'idle_guard', { facing: 1, propId: aPropHUD });
        drawStageFigure(sc, 180, BASE_FOOT_Y, 1, tSnap, 'hit_recoil', { facing: -1, propId: tPropHUD });
        drawShockBang(sc, 128, 66);
        drawBrokenHeart(sc, 128, 86, segU(t, 0.05, 0.18));
        if (tel) tel.activePhase = 'shock_intro';
      } else {
        // Determine exact Beat phase & hitstop shake BEFORE drawing backdrop
        let ax = 78, tx = 178, aPose = 'idle_guard', tPose = 'idle_guard';
        let aStep = 0, tStep = 0;
        let aFlash = false, tFlash = false, drawSlashDir = 0, slashX = 128;
        let popTxtX = -1, popTxtY = 0, popVal = 0, popCol = '#fde047';
        let showAfterLeft = false, showAfterRight = false;
        let banner = '';

        if (u < 0.36) {
          // BEAT 1: Left Initiator attacks Right Defender
          if (tel) tel.activePhase = 'beat1_left_attack';
          if (u < 0.10) {
            aPose = 'crouch_windup';
          } else if (u < 0.17) {
            const du = easeOutCubic(segU(u, 0.10, 0.17));
            ax = lerp(78, 144, du); aPose = 'lunge_strike'; showAfterLeft = true;
            drawSlashDir = 1; slashX = tx - 14;
          } else if (u < 0.25) {
            // HARD HITSTOP (4-5 frames frozen, white flash, 2px shake, dmg popup, Right HP ticks down!)
            ax = 144; tx = 180; aPose = 'lunge_strike'; tPose = 'hit_recoil';
            tFlash = true; drawSlashDir = 1; slashX = tx - 14;
            shakeX = ((u * 260) | 0) & 1 ? 2 : -2; shakeY = 1;
            if (tel) tel.hitstopActive = true;
            dispHp = tSnap.hpBefore - b1Dmg;
            trailHp = tSnap.hpBefore;
            popTxtX = tx; popTxtY = BASE_FOOT_Y - 46 - Math.round(segU(u, 0.17, 0.25) * 6); popVal = b1Dmg;
          } else {
            const ru = easeInOutQuad(segU(u, 0.25, 0.36));
            ax = Math.round(lerp(144, 78, ru)); aPose = 'walk'; aStep = computeStepIdx(ax, 144, 4);
            tPose = ru < 0.5 ? 'hit_recoil' : 'idle_guard';
            dispHp = tSnap.hpBefore - b1Dmg;
            trailHp = lerp(tSnap.hpBefore, dispHp, ru);
          }
        } else if (u < 0.72 && hasBeat2) {
          // BEAT 2: Right Defender COUNTERATTACKS Left Initiator (NO ghost swing from Left!)
          if (tel) tel.activePhase = 'beat2_right_counter';
          dispHp = tSnap.hpBefore - b1Dmg;
          trailHp = dispHp;
          if (u < 0.46) {
            tPose = 'crouch_windup'; aPose = 'idle_guard';
          } else if (u < 0.53) {
            const du = easeOutCubic(segU(u, 0.46, 0.53));
            tx = lerp(178, 112, du); tPose = 'lunge_strike'; showAfterRight = true;
            drawSlashDir = -1; slashX = ax + 14;
          } else if (u < 0.61) {
            // HARD HITSTOP on Left Initiator!
            tx = 112; ax = 76; tPose = 'lunge_strike'; aPose = 'hit_recoil';
            aFlash = true; drawSlashDir = -1; slashX = ax + 14;
            shakeX = ((u * 260) | 0) & 1 ? -2 : 2; shakeY = 1;
            if (tel) tel.hitstopActive = true;
            aDispHp = aSnap.hpBefore - b2Dmg;
            aTrailHp = aSnap.hpBefore;
            popTxtX = ax; popTxtY = BASE_FOOT_Y - 46 - Math.round(segU(u, 0.53, 0.61) * 6); popVal = b2Dmg; popCol = '#fca5a5';
          } else {
            const ru = easeInOutQuad(segU(u, 0.61, 0.72));
            tx = Math.round(lerp(112, 178, ru)); tPose = 'walk'; tStep = computeStepIdx(tx, 112, 4);
            aPose = ru < 0.5 ? 'hit_recoil' : 'idle_guard';
            aDispHp = aSnap.hpBefore - b2Dmg;
            aTrailHp = lerp(aSnap.hpBefore, aDispHp, ru);
          }
        } else {
          // BEAT 3: Decisive Finisher & Outcome
          if (tel) tel.activePhase = 'beat3_finisher';
          aDispHp = aSnap.hpBefore - b2Dmg; aTrailHp = aDispHp;
          dispHp = leftWon ? tSnap.hpAfter : (tSnap.hpBefore - b1Dmg);
          trailHp = leftWon ? lerp(tSnap.hpBefore - b1Dmg, tSnap.hpAfter, segU(u, 0.72, 0.94)) : dispHp;
          if (leftWon) {
            if (u < 0.84 && b3DmgR > 0) {
              ax = lerp(78, 138, segU(u, 0.72, 0.80)); aPose = 'lunge_strike'; tPose = 'hit_recoil';
              if (u >= 0.79) { tFlash = true; drawSlashDir = 1; slashX = tx - 14; if (tel) tel.hitstopActive = true; }
            } else {
              ax = 96; tx = 178; aPose = 'idle_guard';
              tPose = tSnap.hpAfter <= 0 ? 'downed' : 'stagger_kneel';
            }
          } else {
            ax = 78; tx = 158; tPose = 'idle_guard';
            aPose = aSnap.hpAfter <= 0 ? 'downed' : 'stagger_kneel';
          }
          banner = resolveBrawlBanner(vig, leftWon);
          if (tel) tel.bannerText = banner;
        }

        sc.translate(shakeX, shakeY);
        drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t);
        if (showAfterLeft) drawStageFigure(sc, ax - 12, BASE_FOOT_Y, 1, aSnap, 'lunge_strike', { facing: 1, alpha: 0.32, propId: aPropHUD });
        if (showAfterRight) drawStageFigure(sc, tx + 12, BASE_FOOT_Y, 1, tSnap, 'lunge_strike', { facing: -1, alpha: 0.32, propId: tPropHUD });

        const snapR = (cat === 'apprehension' && leftWon && u >= 0.84)
          ? Object.assign({}, tSnap, { forensicFlags: Object.assign({}, tSnap.forensicFlags, { inIrons: true }) })
          : tSnap;
        const aSock = drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: aPropHUD }, { facing: 1, flashWhite: aFlash });
        const tSock = drawStageFigure(sc, tx, BASE_FOOT_Y, 1, snapR, { pose: tPose, stepIdx: tStep, heldProp: tPropHUD }, { facing: -1, flashWhite: tFlash });
        if (drawSlashDir !== 0) drawCrescentSmear(sc, slashX, BASE_FOOT_Y - 22, drawSlashDir, segU(u, 0.10, 0.25));
        if (popTxtX >= 0 && popVal > 0) drawPixelDmgPopup(sc, popTxtX, popTxtY, popVal, popCol);
        if (banner) drawStageRimBanner(sc, banner, leftWon ? 'rgba(15,23,42,0.95)' : 'rgba(69,10,10,0.95)', leftWon ? '#fbbf24' : '#f43f5e', leftWon ? '#fde68a' : '#fecdd3');
        if (tel) {
          tel.actorX = aSock.cx; tel.targetX = tSock.cx;
          tel.leftHp = aDispHp; tel.rightHp = dispHp;
        }
      }
    } else if (cat === 'execution' && tSnap) {
      // v2.8.13: 160-frame Slapstick Anvil-Drop Execution Ceremony (non-combat HUD, chalk X, 4f hitstop, JUSTICE DROPPED!)
      const f = Math.round(t * 160);
      const tx = 166;
      const isHitstop = (f >= 95 && f <= 98);
      const isFlash = (f >= 95 && f <= 96);
      shakeY = isHitstop ? ((f & 1) ? 2 : -2) : 0;

      sc.save();
      if (shakeY) sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      // Painted white chalk X on the drop-zone ground across all frames
      pxLine(sc, tx - 14, BASE_FOOT_Y - 3, tx + 14, BASE_FOOT_Y + 3, '#cbd5e1', 2);
      pxLine(sc, tx - 14, BASE_FOOT_Y + 3, tx + 14, BASE_FOOT_Y - 3, '#cbd5e1', 2);
      pxLine(sc, tx - 12, BASE_FOOT_Y - 3, tx + 12, BASE_FOOT_Y + 3, '#f8fafc', 1);
      pxLine(sc, tx - 12, BASE_FOOT_Y + 3, tx + 12, BASE_FOOT_Y - 3, '#f8fafc', 1);

      let ax = 124, aDir = 1, aPose = 'raise_banner', aStep = 0;
      let tPose = 'wrists_together';
      let anvilY = -999;
      let activePhase = 'exec_chalk_x';

      if (f <= 45) {
        // Beat 1: Official reads scroll beside chalk X, then walks briskly backward out of the drop zone
        activePhase = 'exec_chalk_x';
        if (f <= 17) {
          ax = 124; aDir = 1; aPose = 'raise_banner'; aStep = 0;
        } else {
          ax = Math.round(lerp(124, 84, segU(f, 18, 45)));
          aDir = -1; aPose = 'walk'; aStep = computeStepIdx(ax, 124, 4);
        }
        tPose = 'wrists_together';
      } else if (f <= 85) {
        // Beat 2: Expanding dark elliptical shadow -> convict looks up (? -> !) and flinches
        activePhase = 'exec_look_up';
        ax = 84; aDir = 1; aPose = 'idle_guard'; aStep = 0;
        tPose = f >= 68 ? 'hit_recoil' : 'wrists_together';
      } else if (f <= 102) {
        // Beat 3: Plummeting iron anvil (easeInQuad), 4-frame hitstop, white flash & cartoon dust puffs
        activePhase = isHitstop ? 'exec_impact_hitstop' : 'exec_anvil_drop';
        ax = 84; aDir = 1; aPose = 'idle_guard'; aStep = 0;
        tPose = 'hit_recoil';
        const du = segU(f, 86, 95);
        anvilY = Math.round(lerp(-18, BASE_FOOT_Y + 1, du * du));
      } else {
        // Beat 4: Convict replaced by anvil on chalk X; settling motes; deadpan nod; JUSTICE DROPPED!
        activePhase = 'exec_aftermath';
        ax = 84; aDir = 1;
        aPose = (f >= 112 && f <= 126) ? 'bow' : 'idle_guard';
        aStep = 0;
        anvilY = BASE_FOOT_Y + 1;
      }

      // Ground shadow expanding over chalk X during Beats 2-4
      if (f >= 46) {
        const su = f <= 85 ? segU(f, 46, 85) : 1;
        const srx = Math.round(4 + su * 14);
        const sry = Math.round(2 + su * 4);
        sc.save();
        sc.fillStyle = `rgba(9, 13, 22, ${0.28 + su * 0.42})`;
        sc.beginPath();
        sc.ellipse(tx, BASE_FOOT_Y + 1, srx, sry, 0, 0, Math.PI * 2);
        sc.fill();
        sc.restore();
      }

      // Official (Actor A) holding scroll
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: 'ballot_scroll' }, { facing: aDir });

      // Convict (Actor B) visible monotonically through f=102, then replaced by the anvil from f=103..160
      if (f <= 102) {
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: 0 }, { facing: -1, inIrons: true });
      }

      // Crisp ? -> ! pop above convict's head
      if (f >= 48 && f <= 67) {
        drawQuestionMark(sc, tx, BASE_FOOT_Y - 46);
      } else if (f >= 68 && f <= 85) {
        drawShockBang(sc, tx, BASE_FOOT_Y - 46);
      }

      // Chunky 16-bit iron anvil
      if (anvilY > -100) {
        drawStageAnvil(sc, tx, anvilY);
      }

      // Expanding ring of cartoon dust puffs on impact (f=95..102) & settling motes (f=103..136)
      if (f >= 95 && f <= 102) {
        const pu = segU(f, 95, 102);
        const pr = 8 + pu * 26;
        sc.save();
        sc.fillStyle = `rgba(226, 232, 240, ${(1 - pu * 0.55) * 0.9})`;
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI + Math.PI;
          const dx = Math.cos(ang) * pr;
          const dy = Math.sin(ang) * (pr * 0.35);
          const rr = Math.round(5 - pu * 2);
          px(sc, tx + dx - rr, BASE_FOOT_Y - 3 + dy - rr, rr * 2, rr * 2, k & 1 ? '#e2e8f0' : '#cbd5e1');
        }
        sc.restore();
      } else if (f >= 103 && f <= 136) {
        const mu = segU(f, 103, 136);
        for (let m = 0; m < 4; m++) {
          const side = (m & 1) ? 1 : -1;
          const mx = tx + side * (16 + m * 3 + Math.round(mu * 10));
          const my = BASE_FOOT_Y - 4 - Math.round(mu * 12) + (m & 2);
          px(sc, mx, my, 2, 2, m & 1 ? '#cbd5e1' : '#94a3b8');
        }
      }

      // White impact flash overlay on the sharpest impact frames
      if (isFlash) {
        sc.save();
        sc.globalAlpha = f === 95 ? 0.65 : 0.35;
        px(sc, 0, 0, STAGE_W, STAGE_H, '#ffffff');
        sc.restore();
      }
      sc.restore();

      if (f >= 106) {
        drawStageRimBanner(sc, 'JUSTICE DROPPED!', 'rgba(69,10,10,0.95)', '#f59e0b', '#fde68a');
      }
      if (tel) {
        tel.activePhase = activePhase;
        tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.targetX = tx;
        tel.hitstopActive = isHitstop;
        tel.cameraShake = Math.abs(shakeY);
        tel.anvilY = anvilY;
        tel.bannerText = 'JUSTICE DROPPED!';
        tel.useTwoWayHUD = false;
      }
    } else if (cat === 'divine_smite') {
      // v2.8.18: 150-frame Divine Smite lightning bolt storyboard (non-combat Act of God)
      const f = Math.round(t * 150);
      const sx = 128;
      const isHitstop = (f >= 50 && f <= 54);
      const isFlash = (f >= 50 && f <= 53);
      shakeY = isHitstop ? ((f & 1) ? 2 : -2) : 0;

      sc.save();
      if (shakeY) sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      if (f <= 68) {
        const pose = f <= 45 ? 'idle_guard' : 'hit_recoil';
        drawStageFigure(sc, sx, BASE_FOOT_Y, 1, aSnap, { pose, stepIdx: 0 }, { facing: 1 });
      }
      if (f >= 20 && f <= 36) drawQuestionMark(sc, sx, BASE_FOOT_Y - 46);
      else if (f >= 37 && f <= 49) drawShockBang(sc, sx, BASE_FOOT_Y - 46);

      // Jagged sky-to-ground pixel lightning bolt
      if (f >= 46 && f <= 68) {
        const bx = [sx - 6, sx + 8, sx - 10, sx + 6, sx - 4, sx];
        const by = [0, 22, 46, 70, 94, BASE_FOOT_Y + 1];
        for (let bi = 0; bi < bx.length - 1; bi++) {
          pxLine(sc, bx[bi], by[bi], bx[bi + 1], by[bi + 1], '#38bdf8', 5);
          pxLine(sc, bx[bi], by[bi], bx[bi + 1], by[bi + 1], '#e0f2fe', 3);
          pxLine(sc, bx[bi], by[bi], bx[bi + 1], by[bi + 1], '#ffffff', 1);
        }
        const ringR = Math.round(6 + segU(f, 48, 68) * 34);
        sc.strokeStyle = 'rgba(186, 230, 253, 0.85)';
        sc.lineWidth = 2;
        sc.beginPath();
        sc.ellipse(sx, BASE_FOOT_Y + 1, ringR, Math.max(2, Math.round(ringR * 0.3)), 0, 0, Math.PI * 2);
        sc.stroke();
      }
      // Charred scorch crater & rising smoke wisps
      if (f >= 52) {
        sc.fillStyle = 'rgba(15, 15, 18, 0.82)';
        sc.beginPath();
        sc.ellipse(sx, BASE_FOOT_Y + 1, 18, 5, 0, 0, Math.PI * 2);
        sc.fill();
        sc.fillStyle = 'rgba(68, 64, 60, 0.65)';
        sc.beginPath();
        sc.ellipse(sx, BASE_FOOT_Y + 1, 11, 3, 0, 0, Math.PI * 2);
        sc.fill();
        for (let wi = 0; wi < 4; wi++) {
          const wu = ((f - 52 + wi * 11) % 44) / 44;
          const wy = Math.round(BASE_FOOT_Y - 4 - wu * 34);
          const wx = Math.round(sx + Math.sin(wu * 5 + wi) * 7);
          sc.globalAlpha = Math.max(0, (1 - wu) * 0.55);
          sc.fillStyle = '#94a3b8';
          sc.fillRect(wx - 2, wy - 2, 4 + (wi & 1), 4);
        }
        sc.globalAlpha = 1.0;
      }
      if (isFlash) {
        sc.save();
        sc.globalAlpha = f === 50 ? 0.78 : 0.42;
        px(sc, 0, 0, STAGE_W, STAGE_H, '#f0f9ff');
        sc.restore();
      }
      sc.restore();

      if (f >= 72) {
        drawStageRimBanner(sc, 'SMITTEN!', 'rgba(12,74,110,0.95)', '#38bdf8', '#f0f9ff');
      }
      if (tel) {
        tel.activePhase = f <= 45 ? 'smite_wait' : (f <= 68 ? 'smite_bolt' : 'smite_scorch');
        tel.actorX = sx;
        tel.hitstopActive = isHitstop;
        tel.cameraShake = Math.abs(shakeY);
        tel.bannerText = 'SMITTEN!';
        tel.useTwoWayHUD = false;
      }
    } else if (isMurderCutscene && tSnap) {
      // Town of Salem Theatrical Shadow Ambush / Execution / Crime of Passion (155 frames, 4-frame creep & sprint!)
      useTwoWayHUD = true;
      const f = Math.round(t * 155);
      const isExec = (cat === 'execution');
      const isPoison = (vig.weaponUsed === 'poison_vial' || vig.weaponUsed === 'poison');
      const isPassion = (cat === 'affair_exposed' && sm === 'crime_of_passion') || (sm === 'crime_of_passion');
      const isImpactFrame = (f >= 84 && f <= 101);

      if (isImpactFrame) {
        px(sc, 0, 0, STAGE_W, STAGE_H, (f < 90) ? '#ffffff' : '#991b1b');
        pxLine(sc, 10, 26, 246, 118, (f < 90) ? '#dc2626' : '#ffffff', 6);
        pxLine(sc, 18, 22, 238, 122, '#fde047', 2);
        drawStageFigure(sc, 122, BASE_FOOT_Y, 1, aSnap, 'lunge_strike', { facing: 1, silhouetteMode: true, propId: aPropHUD });
        drawStageFigure(sc, 174, BASE_FOOT_Y, 1, tSnap, 'hit_recoil', { facing: -1, silhouetteMode: true });
        dispHp = 0; trailHp = tSnap.hpBefore;
        if (tel) { tel.activePhase = 'murder_impact_flash'; tel.hitstopActive = true; }
      } else {
        drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
        if (isPassion && f < 30) {
          drawShockBang(sc, 128, 66);
          drawBrokenHeart(sc, 128, 86, segU(f, 8, 30));
        }
        const vx = f < 84 ? 174 : 178;
        const vPose = f < 84 ? (isExec ? 'wrists_together' : 'idle_guard') : 'downed';
        let kx = 12, kDir = 1, kPose = isExec ? 'walk' : 'stalk_creep', kStep = 0;
        if (f <= 68) {
          kx = Math.round(lerp(12, 96, f / 68));
          kStep = computeStepIdx(kx, 12, 4);
        } else if (f < 84) {
          kx = 96; kPose = 'crouch_windup';
          drawPixelSpark(sc, kx + 18, BASE_FOOT_Y - 22, (f & 1) ? 5 : 3, isPoison ? '#4ade80' : '#f8fafc');
        } else if (isExec) {
          kDir = -1;
          kx = Math.round(lerp(122, 82, segU(f, 102, 148)));
          kPose = 'walk'; kStep = computeStepIdx(kx, 122, 4);
          dispHp = 0; trailHp = lerp(tSnap.hpBefore, 0, segU(f, 102, 138));
        } else {
          kDir = -1;
          kx = Math.round(lerp(124, 16, segU(f, 102, 155)));
          kPose = 'sprint'; kStep = computeStepIdx(kx, 124, 5);
          if ((f % 5) < 2) px(sc, kx + 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
          dispHp = 0; trailHp = lerp(tSnap.hpBefore, 0, segU(f, 102, 138));
        }
        drawStageFigure(sc, vx, BASE_FOOT_Y, 1, tSnap, vPose, { facing: -1, inIrons: isExec });
        drawStageFigure(sc, kx, BASE_FOOT_Y, 1, aSnap, { pose: kPose, stepIdx: kStep, heldProp: aPropHUD }, { facing: kDir });

        const vigLvl = f < 84 ? Math.min(3, Math.floor(segU(f, 0, 72) * 4)) : 1;
        pxDitherRect(sc, 0, 0, 32, STAGE_H, 'rgba(0,0,0,0)', '#05070d', vigLvl);
        pxDitherRect(sc, STAGE_W - 32, 0, 32, STAGE_H, 'rgba(0,0,0,0)', '#05070d', vigLvl);
        pxDitherRect(sc, 0, 0, STAGE_W, 20, 'rgba(0,0,0,0)', '#05070d', vigLvl);

        if (f >= 108) {
          const ban = isPassion ? 'CRIME OF PASSION' : (isPoison ? 'POISONED IN SECRET' : (isExec ? 'SENTENCE EXECUTED' : 'MURDER IN THE SHADOWS'));
          drawStageRimBanner(sc, ban, 'rgba(69,10,10,0.95)', '#ef4444', '#fecdd3');
        }
        if (tel) {
          tel.activePhase = f < 84 ? 'murder_stalk' : 'murder_aftermath';
          tel.actorX = kx; tel.targetX = vx; tel.actorStepIdx = kStep; tel.rightHp = dispHp;
        }
      }
    } else if (cat === 'arson') {
      // Arson (155 frames — 4-frame creep -> torch toss arc + ignition -> 4-frame sprint escape + optional witness!)
      const f = Math.round(t * 155);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      const isPyre = (st === 'cult_pyre');
      let arsonPropKind = '';
      if (vig.targetKind === 'wood_wall' || st === 'wall_arson') {
        drawStageTimberWallSection(sc, 168, BASE_FOOT_Y, segU(f, 76, 155) * 0.6);
        arsonPropKind = 'wood_wall';
      } else if (st === 'rack_arson') {
        drawStageSmashedCrate(sc, 168, BASE_FOOT_Y, segU(f, 76, 155) * 0.5);
        arsonPropKind = 'rack';
      } else if (isPyre) {
        drawStageBrushKindlingPile(sc, 168, BASE_FOOT_Y, false);
        arsonPropKind = 'cult_pyre';
      } else {
        arsonPropKind = drawStageBrushKindlingPile(sc, 168, BASE_FOOT_Y, bd === 'town_plaza');
      }
      if (f >= 72) drawStageFlameWash(sc, 168, BASE_FOOT_Y, easeOutCubic(segU(f, 72, 145)), t);
      let ax = 128, aDir = 1, aPose = 'stalk_creep', aStep = 0;
      if (f <= 54) {
        ax = Math.round(lerp(32, 128, f / 54));
        aPose = 'stalk_creep'; aStep = computeStepIdx(ax, 32, 4);
      } else if (f <= 84) {
        ax = 128; aPose = 'lunge_strike';
      } else {
        aDir = -1;
        ax = Math.round(lerp(128, 12, (f - 85) / 70));
        aPose = 'sprint'; aStep = computeStepIdx(ax, 128, 5);
        if ((f % 5) < 2) px(sc, ax + 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f < 60 ? 'wood_torch' : 'none' }, { facing: aDir });
      if (f >= 58 && f < 74) {
        drawPixelSpark(sc, 148, BASE_FOOT_Y - 16, 4, '#fde047');
        const au = segU(f, 58, 74);
        drawStageWeaponProp(sc, 'wood_torch', lerp(136, 168, au), lerp(BASE_FOOT_Y - 22, BASE_FOOT_Y - 10, au) - Math.sin(au * Math.PI) * 14, au * 5);
      }
      if (tSnap) {
        const wx = f < 85 ? 236 : Math.round(lerp(236, 196, segU(f, 85, 124)));
        const wPose = f >= 85 && f < 124 ? 'sprint' : 'idle_guard';
        const wStep = f >= 85 ? computeStepIdx(wx, 236, 5) : 0;
        drawStageFigure(sc, wx, BASE_FOOT_Y, 1, tSnap, { pose: wPose, stepIdx: wStep }, { facing: -1 });
        if (f >= 92) drawShockBang(sc, wx, BASE_FOOT_Y - 46);
      }
      pxDitherRect(sc, 0, 0, 26, STAGE_H, 'rgba(0,0,0,0)', '#05070d', 2);
      if (f >= 98) drawStageRimBanner(sc, isPyre ? 'CULT PYRE IGNITED' : 'ARSON IGNITED', 'rgba(67,20,7,0.95)', '#f97316', '#fed7aa');
      if (tel) {
        tel.arsonPropKind = arsonPropKind;
        tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep; tel.actorPose = aPose;
      }
    } else if (cat === 'pursuit') {
      // Scene 1: Hot Pursuit (150 frames — BOTH actors sprinting Left -> Right, dir = +1!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      const ax = f <= 110 ? Math.round(lerp(32, 148, f / 110)) : Math.round(lerp(148, 172, easeOutCubic(segU(f, 110, 150))));
      const tx = f <= 110 ? Math.round(lerp(115, 218, f / 110)) : Math.round(lerp(218, 244, segU(f, 110, 150)));
      const aStep = computeStepIdx(ax, 32, 5);
      const tStep = computeStepIdx(tx, 115, 5);
      const aPose = f <= 110 ? 'sprint' : 'idle_guard';
      const tPose = 'sprint';
      const lookBack = (f >= 35 && f <= 48) || (f >= 80 && f <= 92);
      const wTool = (aSnap.calling === 'Watchman') ? (vig.isNight ? 'lantern' : 'watch_baton') : 'watch_baton';

      if (f <= 110 && (f % 6) < 2) {
        px(sc, ax - 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
        px(sc, tx - 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
      } else if (f > 110 && f < 130) {
        px(sc, ax + 6, BASE_FOOT_Y - 3, 4, 2, '#94a3b8');
      }
      const aSock = drawStageFigure(sc, ax, BASE_FOOT_Y + (f > 110 ? ((f >> 3) & 1) : 0), 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: wTool }, { facing: 1 });
      const tSock = tSnap ? drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep }, { facing: 1, lookBack }) : null;
      if (f >= 15 && f <= 45) drawShockBang(sc, ax, BASE_FOOT_Y - 46);
      if (lookBack && tSock) px(sc, tx - 7, BASE_FOOT_Y - 34, 2, 3, '#38bdf8');
      if (f >= 112) drawStageRimBanner(sc, 'PURSUIT', 'rgba(69,10,10,0.95)', '#f59e0b', '#fde68a');
      if (tel) {
        tel.actorX = ax; tel.actorDir = 1; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.targetX = tx; tel.targetDir = 1; tel.targetStepIdx = tStep; tel.targetPose = tPose;
      }
    } else if (st === 'mugging' || cat === 'mugging') {
      // Scene 6: mugging (150 frames — ambush sprint -> 2f burst shove + 3f hitstop -> snatch bundle -> reverse sprint off-stage!)
      const f = Math.round(t * 150);
      const isHitstop = (f >= 41 && f <= 43);
      const shakeX = isHitstop ? ((f & 1) ? 1 : -1) : 0;
      sc.save();
      sc.translate(shakeX, 0);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      let ax = 42, aDir = 1, aPose = 'sprint', aStep = 0;
      let tx = 154, tPose = 'idle_guard';
      let showAfter = false;
      let sackCarry = false;

      if (f <= 38) {
        ax = Math.round(lerp(42, 116, f / 38));
        aPose = 'sprint'; aStep = computeStepIdx(ax, 42, 5);
        if ((f % 5) < 2) px(sc, ax - 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
      } else if (f <= 56) {
        // 2-frame burst shove (116 -> 126 -> 136) + afterimage + 3-frame hitstop + Victim stagger recoil (154 -> 174)
        ax = (f === 39) ? 126 : 136;
        aPose = 'lunge_strike';
        showAfter = (f >= 39 && f <= 44);
        tx = f < 41 ? 154 : Math.round(lerp(154, 174, easeOutCubic(segU(f, 41, 56))));
        tPose = f >= 41 ? 'hit_recoil' : 'idle_guard';
      } else if (f <= 84) {
        ax = 136; tx = 174; tPose = 'stagger_kneel';
        aPose = f <= 70 ? 'crouch_rummage' : 'idle_guard';
        sackCarry = f >= 71;
      } else {
        aDir = -1;
        ax = Math.round(lerp(136, 24, (f - 85) / 65));
        aPose = 'sprint'; aStep = computeStepIdx(ax, 136, 5);
        sackCarry = true;
        tx = 174; tPose = 'idle_guard';
        if ((f % 5) < 2) px(sc, ax + 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
      }

      if (showAfter) {
        drawStageFigure(sc, ax - 12, BASE_FOOT_Y, 1, aSnap, 'lunge_strike', { facing: 1, alpha: 0.32 });
      }
      if (tSnap) {
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, tPose, { facing: -1, flashWhite: isHitstop });
        if (f >= 41 && f <= 58) drawShockBang(sc, tx, BASE_FOOT_Y - 46);
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep }, { facing: aDir, sackCarry });
      if (isHitstop) drawPixelSpark(sc, 146, BASE_FOOT_Y - 22, 5, '#fef08a');
      sc.restore();
      if (f >= 100) drawStageRimBanner(sc, 'MUGGING', 'rgba(69,10,10,0.95)', '#f59e0b', '#fde68a');
      if (tel) {
        tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.targetX = tx; tel.targetPose = tPose;
        tel.hitstopActive = isHitstop; tel.sackCarry = sackCarry;
        tel.cameraShake = Math.abs(shakeX);
      }
    } else if (st === 'coroner_autopsy' || (cat === 'forensics' && (sm === 'autopsy' || st === 'coroner_autopsy'))) {
      // Scene 1: coroner_autopsy (155 frames — stone_morgue indoor, horizontal deceased under sheet, lantern -> lens -> wax seal!)
      const f = Math.round(t * 155);
      const morgueVig = (bd === 'stone_morgue') ? vig : Object.assign({}, vig, { stageBackdrop: 'stone_morgue' });
      const shakeY = (f === 116) ? 1 : 0;
      const lensGlint = (f >= 68 && f <= 74);
      const waxSealSpark = (f >= 115 && f <= 119);
      sc.save();
      sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, morgueVig, t, tel);
      drawStageMorgueSlabWithBody(sc, 148, BASE_FOOT_Y, tSnap);

      let ax = 48, aPose = 'walk', aStep = 0, cProp = 'lantern';
      if (f <= 48) {
        ax = Math.round(lerp(48, 126, f / 48));
        aPose = 'walk'; aStep = computeStepIdx(ax, 48, 4); cProp = 'lantern';
      } else if (f <= 96) {
        ax = 126; aPose = 'crouch_rummage';
        cProp = f <= 77 ? 'magnifying_glass' : 'ballot_scroll';
      } else if (f <= 106) {
        ax = Math.round(lerp(126, 118, (f - 96) / 10));
        aPose = 'walk'; aStep = computeStepIdx(ax, 126, 4); cProp = 'ballot_scroll';
      } else {
        ax = 118; aPose = 'idle_guard'; cProp = 'ballot_scroll';
      }

      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: cProp }, { facing: 1 });
      if (cProp === 'lantern') {
        pxDitherGlow(sc, ax + 14, BASE_FOOT_Y - 22, 20, '#fbbf24', 0.25);
      }
      if (lensGlint) {
        drawPixelSpark(sc, 146, BASE_FOOT_Y - 22, f === 70 ? 5 : 3, '#e0f2fe');
      }
      if (waxSealSpark) {
        drawPixelSpark(sc, 126, BASE_FOOT_Y - 20, f === 116 ? 4 : 2, '#ef4444');
      }
      sc.restore();
      if (f >= 120) drawStageRimBanner(sc, vig.verdict || 'AUTOPSY FILED', 'rgba(15,23,42,0.95)', '#94a3b8', '#e2e8f0');
      if (tel) {
        tel.actorX = ax; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.coronerProp = cProp; tel.slabRendered = true; tel.deceasedHorizontal = true;
        tel.lensGlint = lensGlint; tel.waxSealSpark = waxSealSpark;
        tel.cameraShake = Math.abs(shakeY);
      }
    } else if (cat === 'theft' || st === 'larder_theft' || st === 'trap_raid') {
      // Scene 6: larder_theft (165 frames — creep -> crouch_rummage -> high shoulder sack -> witness burst + sprint!)
      const f = Math.round(t * 165);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      const isTrap = (st === 'trap_raid');
      if (isTrap) drawStageFishTrap(sc, 166, BASE_FOOT_Y, segU(f, 53, 94));
      else drawStageLootChest(sc, 166, BASE_FOOT_Y, segU(f, 53, 94));
      let ax = 136, aDir = 1, aPose = 'crouch_rummage', aStep = 0;
      if (f <= 52) {
        ax = Math.round(lerp(34, 136, f / 52)); aPose = 'stalk_creep'; aStep = computeStepIdx(ax, 34, 4);
      } else if (f <= 94) {
        ax = 136; aPose = 'crouch_rummage'; aStep = 0;
      } else {
        ax = Math.round(lerp(136, -16, (f - 94) / 71)); aDir = -1; aPose = 'sprint'; aStep = computeStepIdx(ax, 136, 5);
        if ((f % 6) < 2) px(sc, ax + 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
      }
      const carries = f >= 86;
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: isTrap && carries ? 'silver_fish' : (f < 86 ? 'pry_dagger' : 'none') }, { facing: aDir, sackCarry: carries && !isTrap });
      if (sm === 'spotted') {
        if (tSnap && f >= 88) {
          const wx = Math.round(lerp(244, 186, segU(f, 88, 128)));
          drawStageFigure(sc, wx, BASE_FOOT_Y, 1, tSnap, { pose: f < 128 ? 'sprint' : 'idle_guard', stepIdx: computeStepIdx(wx, 244, 5) }, { facing: -1 });
          drawShockBang(sc, wx, BASE_FOOT_Y - 46);
        } else if (f >= 80 && f <= 122) {
          drawShockBang(sc, ax, BASE_FOOT_Y - 46);
        }
      } else if (tSnap) {
        // Oblivious homeowner/passerby visible on right; turns with '!' after thief bolts
        const turned = f >= 125;
        drawStageFigure(sc, 214, BASE_FOOT_Y, 1, tSnap, 'idle_guard', { facing: turned ? -1 : 1 });
        if (turned) drawShockBang(sc, 214, BASE_FOOT_Y - 46);
      }
      if (f >= 106) drawStageRimBanner(sc, isTrap ? 'TRAP RAIDED' : (sm === 'spotted' ? 'CAUGHT STEALING' : 'PANTRY PILFERED'), 'rgba(15,23,42,0.95)', '#f59e0b', '#fde68a');
      if (tel) { tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep; tel.actorPose = aPose; }
    } else if (cat === 'affair_exposed') {
      // Betrayal: caught_indoors / doorstep_eviction (155 frames — sprint confront -> broken heart -> 4-frame walk-out!)
      const f = Math.round(t * 155);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      const isEvict = (sm === 'doorstep_eviction' || vig.targetProp === 'knapsack');
      let ax = 94, aPose = 'idle_guard', aStep = 0;
      let tx = 154, tDir = -1, tPose = 'idle_guard', tStep = 0;
      if (f <= 42) {
        ax = Math.round(lerp(42, 94, f / 42));
        aPose = 'sprint'; aStep = computeStepIdx(ax, 42, 5);
        tPose = f >= 24 ? 'hit_recoil' : 'idle_guard';
      } else if (f <= 78) {
        ax = 94; aPose = f <= 62 ? 'lunge_strike' : 'idle_guard';
        tPose = f <= 60 ? 'hit_recoil' : 'crouch_rummage';
      } else {
        ax = 94; aPose = 'idle_guard';
        tDir = 1;
        tx = Math.round(lerp(154, 224, segU(f, 79, 150)));
        tPose = 'walk'; tStep = computeStepIdx(tx, 154, 4);
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep }, { facing: 1 });
      if (tSnap) {
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep }, { facing: tDir, sackCarry: isEvict && f >= 76 });
      }
      if (f >= 24 && f < 86) drawShockBang(sc, 94, BASE_FOOT_Y - 46);
      if (f >= 30) drawBrokenHeart(sc, 128, BASE_FOOT_Y - 42, segU(f, 30, 125));
      if (f >= 98) drawStageRimBanner(sc, vig.verdict || 'BOND SHATTERED', 'rgba(69,10,10,0.95)', '#f43f5e', '#fecdd3');
    } else if (cat === 'imprisoned') {
      // Scene 3: imprisoned / remand (165f) OR pillory_stocks (155f walk-in + clamp + step back!)
      const isPil = (st === 'pillory_stocks' || sm === 'pillory' || vig.targetProp === 'pillory');
      const f = Math.round(t * (isPil ? 155 : 165));
      const gateX = 148;
      const shakeY = isPil
        ? ((f >= 80 && f <= 84) ? ((f & 1) ? 1 : -1) : 0)
        : ((f >= 96 && f <= 102) ? ((f & 1) ? 2 : -2) : 0);
      sc.save();
      sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      if (!isPil) {
        // Recessed dark stone cell interior (x=148..236), straw bunk, wall chain & heavy stone pillars!
        px(sc, 148, 22, 88, BASE_FOOT_Y - 22, '#0b0e15');
        px(sc, 188, BASE_FOOT_Y - 8, 38, 8, '#784c28');
        px(sc, 190, BASE_FOOT_Y - 10, 34, 3, '#d97706'); // straw bunk
        px(sc, 212, 46, 2, 24, '#475569'); px(sc, 211, 70, 4, 4, '#64748b'); // chain
        px(sc, 142, 18, 6, BASE_FOOT_Y - 18, '#334155'); // left pillar
        px(sc, 236, 18, 8, BASE_FOOT_Y - 18, '#334155'); // right pillar
        px(sc, 142, 18, 102, 6, '#1e2430'); // lintel
      }

      let ax = 58, tx = 76, aDir = 1, tDir = 1, aPose = 'walk', tPose = 'walk', aStep = 0, tStep = 0;
      if (isPil) {
        if (f <= 56) {
          ax = Math.round(lerp(44, 124, f / 56));
          tx = Math.round(lerp(72, 176, f / 56));
          aPose = 'walk'; tPose = 'walk';
          aStep = computeStepIdx(ax, 44, 4); tStep = computeStepIdx(tx, 72, 4);
        } else if (f <= 96) {
          ax = 124; tx = 176; tDir = -1;
          aPose = (f >= 68 && f <= 78) ? 'lunge_strike' : 'idle_guard';
          tPose = f >= 66 ? 'stagger_kneel' : 'idle_guard';
        } else {
          tx = 176; tDir = -1; tPose = 'stagger_kneel';
          ax = Math.round(lerp(124, 84, segU(f, 97, 134)));
          aDir = f >= 136 ? 1 : -1;
          aPose = f <= 134 ? 'walk' : 'idle_guard';
          aStep = computeStepIdx(ax, 124, 4);
        }
      } else if (f <= 65) {
        ax = Math.round(lerp(58, 132, f / 65));
        tx = Math.round(lerp(76, 168, f / 65));
        aStep = computeStepIdx(ax, 58, 4); tStep = computeStepIdx(tx, 76, 4);
      } else if (f <= 85) {
        ax = 136; aPose = 'lunge_strike';
        tx = Math.round(lerp(168, 184, (f - 65) / 20));
        tPose = f < 78 ? 'hit_recoil' : 'idle_guard';
        tStep = computeStepIdx(tx, 168, 4);
        tDir = f >= 80 ? -1 : 1;
      } else if (f <= 102) {
        ax = 122; aPose = 'idle_guard';
        tx = 184; tDir = -1; tPose = 'idle_guard';
      } else {
        ax = 122; aPose = 'idle_guard';
        tx = Math.round(lerp(184, 164, segU(f, 103, 128)));
        tDir = -1; tPose = f <= 128 ? 'walk' : 'wrists_together';
        tStep = computeStepIdx(tx, 184, 4);
      }

      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: aPropHUD !== 'none' ? aPropHUD : 'watch_baton' }, { facing: aDir });
      if (tSnap) {
        const tCuf = Object.assign({}, tSnap, { forensicFlags: Object.assign({}, tSnap.forensicFlags, { inIrons: !isPil }) });
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tCuf, { pose: tPose, stepIdx: tStep }, { facing: tDir });
        if (isPil) {
          drawStageHingedPillory(sc, 176, BASE_FOOT_Y, easeOutCubic(segU(f, 68, 82)));
          if (f >= 80 && f <= 88) px(sc, 162, BASE_FOOT_Y - 3, 28, 3, '#a8a29e');
        } else {
          // Iron cell bars drawn strictly ON TOP OF the prisoner layer!
          const dropPct = f < 86 ? 0.14 : easeOutCubic(segU(f, 86, 98));
          const barBottom = 24 + Math.round((BASE_FOOT_Y - 24) * dropPct);
          for (let bx = gateX; bx <= gateX + 30; bx += 6) {
            px(sc, bx, 24, 3, barBottom - 24, '#64748b');
            px(sc, bx, 24, 1, barBottom - 24, '#cbd5e1');
          }
          px(sc, gateX - 2, barBottom - 3, 34, 3, '#334155');
          if (f >= 96 && f <= 104) {
            px(sc, gateX, BASE_FOOT_Y - 3, 30, 3, '#94a3b8'); // floor dust puff
            drawPixelSpark(sc, gateX + 26, BASE_FOOT_Y - 24, 4, '#f8fafc'); // latch glint
          }
        }
      }
      sc.restore();
      if (f >= 104) drawStageRimBanner(sc, vig.verdict || (isPil ? 'PUBLIC STOCKS' : 'IMPRISONED'), 'rgba(15,23,42,0.95)', isPil ? '#f59e0b' : '#94a3b8', isPil ? '#fde68a' : '#e2e8f0');
      if (tel) {
        tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep;
        tel.targetX = tx; tel.targetDir = tDir; tel.targetStepIdx = tStep;
        tel.gateX = gateX; tel.prisonerBehindBars = (!isPil && f >= 96 && tx > gateX);
        tel.barsDrawnAfterPrisoner = !isPil; tel.cameraShake = Math.abs(shakeY);
      }
    } else if (cat === 'apprehension') {
      // Scene 2: Apprehension (165 frames — sprint -> tackle hitstop -> manacle bind CLINK -> march off in irons!)
      const f = Math.round(t * 165);
      const shakeX = (f >= 43 && f <= 48) ? ((f & 1) ? 1 : -1) : 0;
      sc.save();
      sc.translate(shakeX, 0);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 44, tx = 110, aDir = 1, tDir = 1, aPose = 'sprint', tPose = 'sprint', aStep = 0, tStep = 0, cuffed = false;
      if (f <= 42) {
        ax = Math.round(lerp(44, 132, f / 42));
        tx = Math.round(lerp(110, 152, f / 42));
        aStep = computeStepIdx(ax, 44, 5); tStep = computeStepIdx(tx, 110, 5);
      } else if (f <= 58) {
        ax = 144; tx = 152; aPose = 'lunge_strike'; tPose = 'hit_recoil'; tDir = -1;
        drawStageFigure(sc, 134, BASE_FOOT_Y, 1, aSnap, 'lunge_strike', { facing: 1, alpha: 0.3, propId: 'watch_baton' });
        if (f <= 48) drawPixelSpark(sc, 148, BASE_FOOT_Y - 22, 4, '#ffffff');
      } else if (f <= 105) {
        ax = 138; tx = 150; aDir = 1; tDir = -1;
        aPose = (f >= 70 && f <= 94) ? 'crouch_rummage' : 'idle_guard';
        tPose = 'wrists_together';
        cuffed = f >= 92;
      } else {
        aDir = -1; tDir = -1; cuffed = true;
        tx = Math.round(lerp(146, 108, (f - 105) / 60));
        ax = Math.round(lerp(160, 122, (f - 105) / 60));
        aPose = 'walk'; tPose = 'walk';
        aStep = computeStepIdx(ax, 160, 4); tStep = computeStepIdx(tx, 146, 4);
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f <= 58 ? 'watch_baton' : 'none' }, { facing: aDir });
      if (tSnap) {
        const sCuf = cuffed ? Object.assign({}, tSnap, { forensicFlags: Object.assign({}, tSnap.forensicFlags, { inIrons: true }) }) : tSnap;
        const ts = drawStageFigure(sc, tx, BASE_FOOT_Y, 1, sCuf, { pose: tPose, stepIdx: tStep }, { facing: tDir, inIrons: cuffed });
        if (f >= 44 && f <= 60) drawShockBang(sc, tx, BASE_FOOT_Y - 46);
        if (f >= 91 && f <= 99) drawPixelSpark(sc, ts.leftHandX, ts.leftHandY, 5, '#f8fafc');
        if (tel && cuffed) { tel.cuffLeftX = ts.leftHandX; tel.cuffLeftY = ts.leftHandY; tel.cuffRightX = ts.rightHandX; tel.cuffRightY = ts.rightHandY; }
      }
      sc.restore();
      if (f >= 106) drawStageRimBanner(sc, 'APPREHENDED', 'rgba(15,23,42,0.95)', '#94a3b8', '#e2e8f0');
      if (tel) {
        tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep;
        tel.targetX = tx; tel.targetDir = tDir; tel.targetStepIdx = tStep;
      }
    } else if (cat === 'election') {
      // Scene 4: election (165 frames — Moot Hall raised dais, lectern, double gavel strike & crowd cheer!)
      const f = Math.round(t * 165);
      const shakeY = (f >= 69 && f <= 72) || (f >= 86 && f <= 88) ? 1 : 0;
      sc.save();
      sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      // Raised wooden Speaker's Dais (3px elevated)
      px(sc, 96, BASE_FOOT_Y - 3, 64, 5, '#5c341d');
      px(sc, 96, BASE_FOOT_Y - 3, 64, 1, '#92542b');

      let ax = 128, aFootY = BASE_FOOT_Y - 3, aPose = 'idle_guard', aStep = 0;
      if (f <= 55) {
        ax = Math.round(lerp(82, 128, f / 55));
        aFootY = ax >= 96 ? BASE_FOOT_Y - 3 : BASE_FOOT_Y;
        aPose = 'walk'; aStep = computeStepIdx(ax, 82, 4);
      } else if (f <= 68) {
        aPose = 'crouch_windup';
      } else if (f <= 73) {
        aPose = 'gavel_strike';
      } else if (f <= 85) {
        aPose = 'crouch_windup';
      } else if (f <= 95) {
        aPose = 'gavel_strike';
      } else {
        aPose = 'cheer_hop';
      }

      // Draw Reeve behind lectern, then draw wooden Speaker's Lectern IN FRONT of lower torso!
      drawStageFigure(sc, ax, aFootY, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f >= 96 ? 'ballot_scroll' : 'gavel' }, { facing: 1 });
      drawStageMootDaisAndLectern(sc);
      if (f >= 69 && f <= 72) drawPixelSpark(sc, 134, BASE_FOOT_Y - 23, 4, '#fde047');
      if (f >= 86 && f <= 92) {
        drawPixelSpark(sc, 134, BASE_FOOT_Y - 23, 5, '#fef08a');
        pxDitherGlow(sc, 128, BASE_FOOT_Y - 12, 18, '#fbbf24', 0.28);
      }

      // Flanking townsfolk delegates cheering in 2-beat hop!
      const isCheer = f >= 100;
      const hop = isCheer && (((f >> 3) & 1) === 1);
      const delL = tSnap || aSnap;
      const delR = oSnap || tSnap || aSnap;
      drawStageFigure(sc, 56, BASE_FOOT_Y, 1, delL, { pose: isCheer ? 'cheer_hop' : 'idle_guard', hop }, { facing: 1 });
      drawStageFigure(sc, 200, BASE_FOOT_Y, 1, delR, { pose: isCheer ? 'cheer_hop' : 'idle_guard', hop: isCheer && !hop }, { facing: -1 });
      if (isCheer) {
        for (let ci = 0; ci < 8; ci++) {
          const cxP = 48 + ci * 22 + (((f + ci * 7) % 5) - 2);
          const cyP = 70 + ((f + ci * 13) % 24);
          px(sc, cxP, cyP, 2, 2, (ci & 1) ? '#fde047' : '#f43f5e');
        }
      }
      sc.restore();
      if (f >= 96) drawStageRimBanner(sc, vig.verdict || `MAYOR ${String(aSnap.name || '').toUpperCase()}`, 'rgba(15,23,42,0.95)', '#fbbf24', '#fde68a');
      if (tel) {
        tel.actorX = ax; tel.actorStepIdx = aStep; tel.actorPose = aPose; tel.cameraShake = shakeY;
      }
    } else if (cat === 'tribunal') {
      // Scene 2: tribunal (160 frames — moot_hall dais/lectern + distinct Magistrate + double gavel verdict!)
      const f = Math.round(t * 160);
      const mootVig = (bd === 'moot_hall') ? vig : Object.assign({}, vig, { stageBackdrop: 'moot_hall' });
      const strike1 = (f >= 62 && f <= 64);
      const strike2 = (f >= 80 && f <= 82);
      const isHitstop = strike1 || strike2;
      const shakeY = isHitstop ? 1 : 0;
      const isAcquittal = /acquit|innocent|not guilty|dismiss/i.test(String(vig.verdict || ''));

      // Never clone Actor A as the center Magistrate!
      const magDistinctPayload = Boolean(
        oSnap && (!aSnap || oSnap.id !== aSnap.id) && (!tSnap || oSnap.id !== tSnap.id)
      );
      const magSnap = magDistinctPayload
        ? oSnap
        : { id: -99, name: 'Magistrate', calling: 'Hearth Priest', color: '#1e293b', lookBits: legacyLook(909, 'Magistrate'), forensicFlags: {} };

      sc.save();
      sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, mootVig, t, tel);

      // Raised Speaker's Dais at center (x=96..160)
      px(sc, 96, BASE_FOOT_Y - 3, 64, 5, '#5c341d');
      px(sc, 96, BASE_FOOT_Y - 3, 64, 1, '#92542b');

      let magPose = 'idle_guard';
      if ((f >= 46 && f <= 61) || (f >= 69 && f <= 79)) magPose = 'raise_banner';
      else if (strike1 || strike2) magPose = 'gavel_strike';
      drawStageFigure(sc, 128, BASE_FOOT_Y - 3, 1, magSnap, magPose, { facing: 1, propId: 'gavel' });

      // Carved Lectern IN FRONT of Magistrate's lower torso
      px(sc, 118, BASE_FOOT_Y - 20, 20, 17, '#4a2511');
      px(sc, 116, BASE_FOOT_Y - 22, 24, 3, '#784421');
      px(sc, 125, BASE_FOOT_Y - 14, 6, 6, '#fbbf24');
      if (isHitstop) {
        drawPixelSpark(sc, 134, BASE_FOOT_Y - 23, 4, '#fde047');
        px(sc, 131, BASE_FOOT_Y - 25, 2, 2, '#d97706');
        px(sc, 137, BASE_FOOT_Y - 26, 2, 2, '#fbbf24');
      }

      // Accuser (Actor A, dir=+1) walks 58 -> 84 holding wax-sealed evidence scroll
      let ax = 84, aPose = 'idle_guard', aStep = 0;
      if (f <= 45) {
        ax = Math.round(lerp(58, 84, f / 45));
        aPose = 'walk'; aStep = computeStepIdx(ax, 58, 4);
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: 'ballot_scroll' }, { facing: 1 });
      if (f >= 32 && f <= 45) drawShockBang(sc, ax, BASE_FOOT_Y - 46);

      // Accused (Actor B, dir=-1) at x=196 reacts to verdict
      let tPose = 'idle_guard';
      let tHop = false;
      let tInIrons = false;
      if (f >= 96) {
        if (isAcquittal) {
          tPose = 'cheer_hop';
          tHop = (((f >> 3) & 1) === 1);
          tInIrons = false;
        } else {
          tPose = 'stagger_kneel';
          tInIrons = true;
        }
      }
      if (tSnap) {
        const tDisp = Object.assign({}, tSnap, { forensicFlags: Object.assign({}, tSnap.forensicFlags, { inIrons: tInIrons }) });
        drawStageFigure(sc, 196, BASE_FOOT_Y, 1, tDisp, { pose: tPose, hop: tHop }, { facing: -1, inIrons: tInIrons });
      }
      sc.restore();

      const tribBan = vig.verdict || (isAcquittal ? 'ACQUITTED' : 'IMPRISONMENT');
      if (f >= 98) {
        drawStageRimBanner(sc, tribBan, isAcquittal ? 'rgba(6,78,59,0.95)' : 'rgba(69,10,10,0.95)', isAcquittal ? '#34d399' : '#fbbf24', isAcquittal ? '#a7f3d0' : '#fde68a');
      }
      if (tel) {
        tel.actorX = ax; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.lecternRendered = true; tel.magistrateDistinct = (magSnap.id !== aSnap.id);
        tel.magistrateId = magSnap.id; tel.targetPose = tPose;
        tel.hitstopActive = isHitstop; tel.cameraShake = Math.abs(shakeY);
        tel.bannerText = tribBan;
      }
    } else if (cat === 'charter_vote') {
      // Scene B: charter_vote (150 frames — moot_hall indoor dais/lectern, Speaker walk -> gavel strike f=72 3f hitstop -> emerald/red scroll stamp!)
      const f = Math.round(t * 150);
      const mootVig = (bd === 'moot_hall') ? vig : Object.assign({}, vig, { stageBackdrop: 'moot_hall' });
      const isHitstop = (f >= 72 && f <= 74);
      const shakeY = isHitstop ? 1 : 0;
      const isRejected = /reject|fail|denied/i.test(String(vig.verdict || ''));
      sc.save();
      sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, mootVig, t, tel);

      // Raised wooden dais behind Speaker, carved lectern drawn in front of lower torso
      px(sc, 96, BASE_FOOT_Y - 3, 64, 5, '#5c341d');
      px(sc, 96, BASE_FOOT_Y - 3, 64, 1, '#92542b');

      let ax = 124, aFootY = BASE_FOOT_Y - 3, aPose = 'idle_guard', aStep = 0, aProp = 'ballot_scroll';
      if (f <= 45) {
        ax = Math.round(lerp(58, 124, f / 45));
        aFootY = ax >= 96 ? BASE_FOOT_Y - 3 : BASE_FOOT_Y;
        aPose = 'walk'; aStep = computeStepIdx(ax, 58, 4); aProp = 'ballot_scroll';
      } else if (f <= 71) {
        aPose = 'raise_banner'; aProp = 'gavel';
      } else if (f <= 80) {
        aPose = 'gavel_strike'; aProp = 'gavel';
      } else if (f <= 108) {
        aPose = 'crouch_rummage'; aProp = 'ballot_scroll';
      } else {
        aPose = isRejected ? 'idle_guard' : 'cheer_hop'; aProp = 'ballot_scroll';
      }

      drawStageFigure(sc, ax, aFootY, 1, aSnap, { pose: aPose, stepIdx: aStep, hop: !isRejected && f > 108 && (((f >> 3) & 1) === 1), heldProp: aProp }, { facing: 1 });
      drawStageMootDaisAndLectern(sc);

      if (isHitstop) {
        drawPixelSpark(sc, 134, BASE_FOOT_Y - 23, 4, '#fde047');
        px(sc, 131, BASE_FOOT_Y - 26, 2, 2, '#d97706');
        px(sc, 137, BASE_FOOT_Y - 25, 2, 2, '#fbbf24');
      }
      if (f >= 96) {
        const sCol = isRejected ? '#ef4444' : '#34d399';
        const gCol = isRejected ? '#fca5a5' : '#fde047';
        pxDitherGlow(sc, 128, BASE_FOOT_Y - 24, 18, sCol, 0.25);
        if (f >= 98 && f <= 116) drawPixelSpark(sc, 128, BASE_FOOT_Y - 24, 4, gCol);
      }
      if (tSnap) {
        const tPose = f < 96 ? 'idle_guard' : (isRejected ? 'hit_recoil' : 'cheer_hop');
        drawStageFigure(sc, 194, BASE_FOOT_Y, 1, tSnap, { pose: tPose, hop: !isRejected && f >= 96 && (((f >> 3) & 1) === 0) }, { facing: -1 });
      }
      sc.restore();
      const cvBan = vig.verdict || (isRejected ? 'CHARTER REJECTED' : 'CHARTER PASSED');
      if (f >= 98) {
        drawStageRimBanner(sc, cvBan, isRejected ? 'rgba(69,10,10,0.95)' : 'rgba(6,78,59,0.95)', isRejected ? '#ef4444' : '#34d399', isRejected ? '#fecdd3' : '#a7f3d0');
      }
      if (tel) {
        tel.lecternRendered = true; tel.gavelStrike = isHitstop; tel.hitstopActive = isHitstop;
        tel.cameraShake = Math.abs(shakeY); tel.bannerText = cvBan;
        tel.actorX = ax; tel.actorStepIdx = aStep; tel.actorPose = aPose;
      }
    } else if (cat === 'clan_founded') {
      // Scene 5: clan_founded (165 frames — march -> hoist -> slam plant shake + dirt burst -> unfurl -> kneel salute!)
      const f = Math.round(t * 165);
      const shakeY = (f >= 65 && f <= 69) ? ((f & 1) ? 2 : -2) : 0;
      const cCol = vig.clanColor || (aSnap && aSnap.clanColor) || '#38bdf8';
      const cTrim = vig.clanTrim || '#fde047';
      const cName = vig.clanName || '';
      let clanSigilKind = resolveClanSigilKind(cName);
      sc.save();
      sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      let ax = 64, tx = 204, aPose = 'walk', tPose = 'walk', aStep = 0, tStep = 0;
      if (f <= 48) {
        ax = Math.round(lerp(64, 124, f / 48));
        tx = Math.round(lerp(204, 162, f / 48));
        aStep = computeStepIdx(ax, 64, 4); tStep = computeStepIdx(tx, 204, 4);
      } else if (f <= 64) {
        ax = 124; tx = 162; aPose = 'raise_banner'; tPose = 'idle_guard';
      } else if (f <= 72) {
        ax = 126; tx = 162; aPose = 'lunge_strike'; tPose = 'idle_guard';
      } else if (f <= 115) {
        ax = 124; tx = 162; aPose = 'idle_guard'; tPose = 'idle_guard';
      } else {
        ax = 120; tx = 164; aPose = 'cheer_hop'; tPose = 'kneel_salute';
      }

      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f >= 116 ? (sm === 'counter_pact' ? 'iron_blade' : 'none') : 'none' }, { facing: 1 });
      if (tSnap) drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep }, { facing: -1 });

      // Clan Standard pole: carried -> lifted overhead -> slammed at x=136 -> 3-frame cloth unfurl!
      if (f <= 48) {
        pxLine(sc, ax + 6, BASE_FOOT_Y - 12, ax + 18, BASE_FOOT_Y - 46, '#94a3b8', 2);
      } else if (f <= 64) {
        px(sc, 134, BASE_FOOT_Y - 62, 2, 52, '#94a3b8');
        px(sc, 133, BASE_FOOT_Y - 64, 4, 3, '#fde047');
      } else {
        const unfurl = clamp01((f - 72) / 42);
        clanSigilKind = drawClanStandard(sc, 136, BASE_FOOT_Y, cCol, 1, t, cName, cTrim) || clanSigilKind;
        if (unfurl < 1) {
          px(sc, 137 + Math.round(22 * unfurl), BASE_FOOT_Y - 50, 22 - Math.round(22 * unfurl), 17, '#0b1021');
        }
        if (f >= 65 && f <= 76) {
          // Radial dirt/turf dust burst at base of flagpole
          const d = f - 64;
          px(sc, 136 - d * 2, BASE_FOOT_Y - 3, 3, 3, '#7c6550');
          px(sc, 136 + d * 2, BASE_FOOT_Y - 3, 3, 3, '#7c6550');
          px(sc, 136 - d, BASE_FOOT_Y - 6, 2, 2, '#a8a29e');
          px(sc, 136 + d, BASE_FOOT_Y - 6, 2, 2, '#a8a29e');
        }
      }
      sc.restore();
      if (f >= 116) drawStageRimBanner(sc, vig.verdict || 'CLAN FOUNDED', 'rgba(15,23,42,0.95)', cCol, '#f8fafc');
      if (tel) {
        tel.actorX = ax; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.targetX = tx; tel.targetStepIdx = tStep; tel.targetPose = tPose;
        tel.cameraShake = Math.abs(shakeY);
        tel.clanSigilKind = clanSigilKind;
      }
    } else if (cat === 'eureka' || st.indexOf('eureka') === 0) {
      // Scene 3: eureka (150 frames — 2-beat craft work -> golden ✦ starburst + 2px hop -> proud raised-tool mastery!)
      const f = Math.round(t * 150);
      const disc = vig.discipline || aSnap.geniusRole || aSnap.calling || 'Cultivator';
      const fCol = disc === 'Blacksmith' ? '#f97316' : (disc === 'Alchemist' || disc === 'Healer' ? '#34d399' : '#fde047');
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      const isStrike1 = (f >= 16 && f <= 27);
      const isStrike2 = (f >= 42 && f <= 55);
      const isStrike = isStrike1 || isStrike2;
      const eurekaPropKind = drawStageEurekaProp(sc, 152, BASE_FOOT_Y, disc, isStrike, f);

      let aPose = 'crouch_windup';
      let hopDy = 0;
      let starburstActive = false;
      if (f <= 55) {
        aPose = isStrike ? 'lunge_strike' : 'crouch_windup';
      } else if (f <= 82) {
        starburstActive = true;
        aPose = 'cheer_hop';
        hopDy = (f >= 58 && f <= 76) ? -2 : 0;
        const holdPeak = (f >= 62 && f <= 64);
        const burstR = holdPeak ? 10 : (6 + Math.round(Math.sin(segU(f, 56, 82) * Math.PI) * 3));
        pxDitherGlow(sc, 124, BASE_FOOT_Y - 30, holdPeak ? 36 : 26, fCol, holdPeak ? 0.42 : 0.28);
        drawStageStarburst4(sc, 124, BASE_FOOT_Y - 52, burstR, '#fef08a', fCol);
        // Rising gold/amber pixel motes
        for (let mi = 0; mi < 6; mi++) {
          const mp = segU(f, 56 + mi * 2, 82);
          const mx = 112 + mi * 5 + ((mi & 1) ? 2 : -2);
          const my = Math.round(BASE_FOOT_Y - 22 - mp * 38);
          px(sc, mx, my, 2, 2, (mi & 1) ? '#fef08a' : fCol);
        }
      } else {
        aPose = 'raise_banner';
      }

      drawStageFigure(sc, 124, BASE_FOOT_Y + hopDy, 1, aSnap, { pose: aPose, hop: hopDy < 0, heldProp: aPropHUD }, { facing: 1 });
      const eBan = vig.verdict || disc.toUpperCase();
      if (f >= 88) drawStageRimBanner(sc, eBan, 'rgba(15,23,42,0.95)', fCol, '#f8fafc');
      if (tel) {
        tel.actorX = 124; tel.actorPose = aPose; tel.actorHopDy = hopDy;
        tel.starburstActive = starburstActive; tel.eurekaPropKind = eurekaPropKind;
        tel.bannerText = eBan;
      }
    } else if (cat === 'marriage') {
      // Hearth Union (150 frames — dual 4-frame inward walk -> bow + heart cluster -> cheer_hop!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 106, tx = 150, aPose = 'idle_guard', tPose = 'idle_guard', aStep = 0, tStep = 0;
      if (f <= 54) {
        ax = Math.round(lerp(62, 106, f / 54));
        tx = Math.round(lerp(194, 150, f / 54));
        aPose = 'walk'; tPose = 'walk';
        aStep = computeStepIdx(ax, 62, 4); tStep = computeStepIdx(tx, 194, 4);
      } else if (f <= 100) {
        aPose = (f >= 66 && f <= 80) ? 'kneel_salute' : 'idle_guard';
        tPose = (f >= 66 && f <= 80) ? 'kneel_salute' : 'idle_guard';
        pxDitherGlow(sc, 128, BASE_FOOT_Y - 28, 22, '#fbbf24', 0.22);
      } else {
        aPose = 'cheer_hop'; tPose = 'cheer_hop';
      }
      const hopA = f > 100 && (((f >> 3) & 1) === 1);
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, hop: hopA }, { facing: 1 });
      if (tSnap) drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep, hop: f > 100 && !hopA }, { facing: -1 });
      if (f >= 58) {
        const rise = Math.round(segU(f, 58, 150) * 14);
        drawPixelHeart(sc, 128, BASE_FOOT_Y - 40 - rise, '#f43f5e', '#fecdd3');
        if (f >= 82) {
          drawPixelHeart(sc, 114, BASE_FOOT_Y - 34 - ((rise * 2) % 16), '#fb7185', '#ffe4e6');
          drawPixelHeart(sc, 142, BASE_FOOT_Y - 36 - ((rise + 6) % 16), '#fb7185', '#ffe4e6');
        }
      }
      if (f >= 96) drawStageRimBanner(sc, 'HEARTH UNION', 'rgba(80,7,36,0.95)', '#f43f5e', '#fecdd3');
    } else if (st === 'turf_sabotage') {
      // Turf Sabotage (155 frames — 4-frame creep -> 2-beat axe smash w/ splinters -> witness sprint-in & bolt!)
      const f = Math.round(t * 155);
      const isHit = (f >= 62 && f <= 66) || (f >= 84 && f <= 88);
      const shakeX = isHit ? ((f & 1) ? 1 : -1) : 0;
      sc.save();
      sc.translate(shakeX, 0);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      const dmgPct = segU(f, 62, 102);
      if (vig.targetProp === 'smashed_crate' || vig.targetKind === 'wood_crate') drawStageSmashedCrate(sc, 168, BASE_FOOT_Y, dmgPct);
      else drawStageTimberWallSection(sc, 168, BASE_FOOT_Y, dmgPct);
      if (isHit) {
        drawPixelSpark(sc, 158, BASE_FOOT_Y - 18, 4, '#fde047');
        px(sc, 152 - (f & 3), BASE_FOOT_Y - 22, 2, 2, '#92623a');
        px(sc, 162 + (f & 3), BASE_FOOT_Y - 14, 2, 2, '#6b4226');
      }
      let ax = 132, aDir = 1, aPose = 'stalk_creep', aStep = 0;
      if (f <= 46) {
        ax = Math.round(lerp(38, 132, f / 46));
        aPose = 'stalk_creep'; aStep = computeStepIdx(ax, 38, 4);
      } else if (f <= 102) {
        ax = 132; aPose = isHit ? 'lunge_strike' : 'crouch_windup';
      } else {
        aDir = -1;
        ax = Math.round(lerp(132, 24, (f - 103) / 52));
        aPose = 'sprint'; aStep = computeStepIdx(ax, 132, 5);
        if ((f % 5) < 2) px(sc, ax + 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: aPropHUD !== 'none' ? aPropHUD : 'stone_axe' }, { facing: aDir });
      if (tSnap) {
        const tx = f < 100 ? 232 : Math.round(lerp(232, 186, segU(f, 100, 136)));
        const tPose = f >= 100 && f < 136 ? 'sprint' : 'idle_guard';
        const tStep = f >= 100 ? computeStepIdx(tx, 232, 5) : 0;
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep }, { facing: -1 });
        if (f >= 102) drawShockBang(sc, tx, BASE_FOOT_Y - 46);
      }
      sc.restore();
      if (f >= 104) drawStageRimBanner(sc, 'TURF SABOTAGE', 'rgba(69,10,10,0.95)', '#f59e0b', '#fde68a');
      if (tel) { tel.hitstopActive = isHit; tel.cameraShake = Math.abs(shakeX); }
    } else if (st === 'poaching' || cat === 'poaching') {
      // Scene A: poaching (150 frames — creep/draw -> arrow shot + quadruped takedown -> owner sprint charge + bolt!)
      const f = Math.round(t * 150);
      const isHitstop = (f === 48 || f === 49);
      const shakeX = isHitstop ? ((f & 1) ? 1 : -1) : 0;
      sc.save();
      sc.translate(shakeX, 0);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      const gameDowned = f >= 48;
      drawStageWildGame(sc, 162, BASE_FOOT_Y, gameDowned ? 'downed' : 'grazing', false);
      if (f >= 48 && f <= 58) {
        const d = f - 48;
        px(sc, 152 - d, BASE_FOOT_Y - 2, 3, 2, '#a8a29e');
        px(sc, 170 + d, BASE_FOOT_Y - 2, 3, 2, '#a8a29e');
      }
      let ax = 104, aDir = 1, aPose = 'stalk_creep', aStep = 0;
      if (f <= 34) {
        ax = Math.round(lerp(40, 104, f / 34));
        aPose = 'stalk_creep'; aStep = computeStepIdx(ax, 40, 4);
      } else if (f <= 45) {
        ax = 104; aPose = 'crouch_windup';
      } else if (f <= 91) {
        ax = 104; aPose = f <= 54 ? 'lunge_strike' : 'idle_guard';
      } else {
        aDir = -1;
        ax = Math.round(lerp(104, 22, (f - 92) / 56));
        aPose = 'sprint'; aStep = computeStepIdx(ax, 104, 5);
        if ((f % 5) < 2) px(sc, ax + 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: 'hunting_bow' }, { facing: aDir });
      if (f >= 46 && f <= 48) {
        const arrX = Math.round(lerp(114, 158, (f - 46) / 2));
        drawStageArrowStreak(sc, arrX - 8, BASE_FOOT_Y - 18, arrX + 4, BASE_FOOT_Y - 12);
      }
      if (f >= 48 && f <= 50) drawPixelSpark(sc, 158, BASE_FOOT_Y - 12, 4, '#fef08a');
      if (tSnap) {
        const tx = f < 86 ? 228 : Math.round(lerp(228, 178, segU(f, 86, 118)));
        const tPose = f < 86 ? 'idle_guard' : (f <= 118 ? 'sprint' : 'lunge_strike');
        const tStep = f >= 86 && f <= 118 ? computeStepIdx(tx, 228, 5) : 0;
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep, heldProp: 'stone_axe' }, { facing: -1 });
        if (f >= 88 && f <= 130) drawShockBang(sc, tx, BASE_FOOT_Y - 46);
      }
      sc.restore();
      if (f >= 106) drawStageRimBanner(sc, 'ILLEGAL POACHING', 'rgba(67,20,7,0.95)', '#f59e0b', '#fde68a');
      if (tel) {
        tel.gameDowned = gameDowned; tel.arrowFired = (f >= 46 && f <= 50);
        tel.hitstopActive = isHitstop; tel.cameraShake = Math.abs(shakeX);
      }
    } else if (cat === 'pillory_pelting') {
      // Pillory Pelting (155 frames — walk-in with tomato -> parabolic throw -> crimson splat recoil -> cheer!)
      const f = Math.round(t * 155);
      const isSplat = (f >= 76 && f <= 84);
      const shakeX = (f >= 76 && f <= 79) ? ((f & 1) ? 1 : -1) : 0;
      sc.save();
      sc.translate(shakeX, 0);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      if (tSnap) {
        drawStageFigure(sc, 176, BASE_FOOT_Y, 1, tSnap, f >= 76 && f <= 94 ? 'hit_recoil' : 'stagger_kneel', { facing: -1 });
      }
      drawStageHingedPillory(sc, 176, BASE_FOOT_Y, 1);
      if (f >= 76) drawStageTomatoSplat(sc, 174, BASE_FOOT_Y - 26, segU(f, 76, 118));
      let ax = 104, aPose = 'walk', aStep = 0;
      if (f <= 46) {
        ax = Math.round(lerp(42, 104, f / 46));
        aPose = 'walk'; aStep = computeStepIdx(ax, 42, 4);
      } else if (f <= 60) {
        aPose = 'crouch_windup';
      } else if (f <= 76) {
        aPose = 'lunge_strike';
      } else if (f <= 92) {
        aPose = 'idle_guard';
      } else {
        aPose = 'cheer_hop';
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, hop: f > 92 && (((f >> 3) & 1) === 1), heldProp: f < 62 ? 'rotten_tomato' : 'none' }, { facing: 1 });
      if (f >= 62 && f < 76) {
        const tu = segU(f, 62, 76);
        const txP = lerp(114, 174, tu);
        const tyP = lerp(BASE_FOOT_Y - 24, BASE_FOOT_Y - 26, tu) - Math.sin(tu * Math.PI) * 20;
        pxOval(sc, txP, tyP, 3, 3, '#dc2626');
        px(sc, txP - 1, tyP - 3, 2, 1, '#16a34a');
      }
      sc.restore();
      if (f >= 104) drawStageRimBanner(sc, 'STOCKS PELTING', 'rgba(69,10,10,0.95)', '#ef4444', '#fecdd3');
      if (tel) { tel.hitstopActive = isSplat && f <= 78; tel.cameraShake = Math.abs(shakeX); }
    } else if (st === 'blighted_ration') {
      // Blighted Ration (150 frames — creep -> toxic ration handoff -> green recoil -> slip back!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 112, aDir = 1, aPose = 'stalk_creep', aStep = 0;
      if (f <= 46) {
        ax = Math.round(lerp(44, 112, f / 46));
        aPose = 'stalk_creep'; aStep = computeStepIdx(ax, 44, 4);
      } else if (f <= 98) {
        ax = 112; aPose = (f >= 52 && f <= 62) ? 'lunge_strike' : 'idle_guard';
      } else {
        aDir = -1;
        ax = Math.round(lerp(112, 54, (f - 99) / 51));
        aPose = 'walk'; aStep = computeStepIdx(ax, 112, 4);
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f < 56 ? 'tainted_ration' : 'none' }, { facing: aDir });
      if (tSnap) {
        const tPose = f < 80 ? 'idle_guard' : (f <= 94 ? 'hit_recoil' : 'stagger_kneel');
        drawStageFigure(sc, 166, BASE_FOOT_Y, 1, tSnap, tPose, { facing: -1 });
        if (f >= 80 && f <= 116) {
          drawPixelSpark(sc, 166, BASE_FOOT_Y - 26, (f & 2) ? 4 : 3, '#4ade80');
        }
      }
      if (f >= 56 && f <= 78) {
        const ru = segU(f, 56, 78);
        drawStageTaintedRation(sc, lerp(122, 158, ru), BASE_FOOT_Y - 22 - Math.sin(ru * Math.PI) * 5, f);
      }
      if (f >= 104) drawStageRimBanner(sc, 'BLIGHTED RATION', 'rgba(6,78,59,0.95)', '#22c55e', '#bbf7d0');
    } else if (cat === 'black_market_poison' || st === 'black_market_poison') {
      // Black Market Poison (155 frames — creep -> lookBack -> glowing green vial handoff -> pocket -> slip away!)
      const f = Math.round(t * 155);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 114, aDir = 1, aPose = 'stalk_creep', aStep = 0, lookBack = false;
      if (f <= 46) {
        ax = Math.round(lerp(46, 114, f / 46));
        aPose = 'stalk_creep'; aStep = computeStepIdx(ax, 46, 4);
      } else if (f <= 104) {
        ax = 114; aPose = 'idle_guard';
        lookBack = (f >= 47 && f <= 64);
      } else {
        aDir = -1;
        ax = Math.round(lerp(114, 54, (f - 105) / 50));
        aPose = 'walk'; aStep = computeStepIdx(ax, 114, 4);
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f < 65 ? 'poison_vial' : 'none' }, { facing: aDir, lookBack });
      if (tSnap) {
        const tPose = (f >= 92 && f <= 104) ? 'crouch_rummage' : 'idle_guard';
        drawStageFigure(sc, 166, BASE_FOOT_Y, 1, tSnap, { pose: tPose, heldProp: f >= 92 && f < 105 ? 'poison_vial' : 'none' }, { facing: -1 });
      }
      if (f >= 65 && f <= 92) {
        const vu = segU(f, 65, 92);
        const vxP = lerp(122, 156, vu);
        drawStageWeaponProp(sc, 'poison_vial', vxP, BASE_FOOT_Y - 22, 0);
        pxDitherGlow(sc, vxP + 2, BASE_FOOT_Y - 22, 12, '#4ade80', 0.28);
      }
      if (f >= 108) drawStageRimBanner(sc, 'BLACK MARKET', 'rgba(24,14,38,0.95)', '#22c55e', '#bbf7d0');
    } else if (st === 'brawl_breakup' || sm === 'brawl_breakup' || (cat === 'peacemaker_mediation' && cSnap)) {
      // v2.2.3d: 3-Actor brawl_breakup (150 frames — B & C scuffle while A strides in -> step-in pulse -> stand down flanking!)
      const f = Math.round(t * 150);
      const fighterC = cSnap || { id: -98, name: 'Brawler', calling: 'Villager', lookBits: legacyLook(908, 'Brawler'), hpBefore: 90, hpAfter: 80, maxHp: 100, forensicFlags: {} };
      _activeActorCSnap = fighterC;
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      let ax = 148, aPose = 'walk', aStep = 0;
      let bx = 136, bPose = 'crouch_windup', bStep = 0;
      let cx = 176, cPose = 'crouch_windup', cStep = 0;
      let sparkActive = false;

      if (f <= 48) {
        // Active Scuffle: B & C trade 2-frame punches while Peacemaker walks in from left
        ax = Math.round(lerp(26, 118, f / 48));
        aPose = 'walk'; aStep = computeStepIdx(ax, 26, 4);
        if ((f >= 8 && f <= 13) || (f >= 28 && f <= 33)) {
          bPose = 'lunge_strike'; cPose = 'hit_recoil'; sparkActive = (f === 10 || f === 30);
        } else if ((f >= 18 && f <= 23) || (f >= 38 && f <= 43)) {
          cPose = 'lunge_strike'; bPose = 'hit_recoil'; sparkActive = (f === 20 || f === 40);
        } else {
          bPose = 'crouch_windup'; cPose = 'crouch_windup';
        }
      } else if (f <= 88) {
        // Step-In: Peacemaker walks directly between B & C; both fighters backstep outward
        if (f <= 62) {
          ax = Math.round(lerp(118, 148, segU(f, 49, 62)));
          aPose = 'walk'; aStep = computeStepIdx(ax, 118, 4);
        } else {
          ax = 148; aPose = 'raise_banner';
        }
        if (f >= 54 && f <= 84) {
          bx = Math.round(lerp(136, 98, segU(f, 54, 84)));
          cx = Math.round(lerp(176, 198, segU(f, 54, 84)));
          bPose = 'walk'; bStep = computeStepIdx(bx, 136, 4);
          cPose = 'walk'; cStep = computeStepIdx(cx, 176, 4);
        } else if (f > 84) {
          bx = 98; cx = 198; bPose = 'idle_guard'; cPose = 'idle_guard';
        }
      } else {
        // Stand Down: flanking idle stances as TRUCE RESTORED locks in
        ax = 148; aPose = 'idle_guard';
        bx = 98; bPose = 'idle_guard';
        cx = 198; cPose = 'idle_guard';
      }

      if (tSnap) drawStageFigure(sc, bx, BASE_FOOT_Y, 1, tSnap, { pose: bPose, stepIdx: bStep }, { facing: 1 });
      drawStageFigure(sc, cx, BASE_FOOT_Y, 1, fighterC, { pose: cPose, stepIdx: cStep }, { facing: -1 });
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep }, { facing: 1 });
      if (sparkActive) drawPixelSpark(sc, 156, BASE_FOOT_Y - 24, 3, '#fde047');
      if (f >= 58 && f <= 76) drawShockBang(sc, 148, BASE_FOOT_Y - 46);
      if (f >= 62 && f <= 86) {
        drawStageStarburst4(sc, 148, BASE_FOOT_Y - 30, 7, '#fef08a', '#fbbf24');
        pxDitherGlow(sc, 148, BASE_FOOT_Y - 30, 24, '#fde047', 0.25);
      }
      if (f >= 96) drawStageRimBanner(sc, 'TRUCE RESTORED', 'rgba(6,78,59,0.95)', '#fbbf24', '#fef3c7');
    } else if (cat === 'peacemaker_mediation' || st === 'peacemaker_mediation') {
      // Peacemaker Mediation (150 frames — brisk walk -> calming golden pulse -> rival lowers guard & steps back!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 112, aPose = 'walk', aStep = 0;
      if (f <= 46) {
        ax = Math.round(lerp(42, 112, f / 46));
        aPose = 'walk'; aStep = computeStepIdx(ax, 42, 4);
      } else if (f <= 92) {
        aPose = 'raise_banner';
      } else {
        aPose = 'idle_guard';
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep }, { facing: 1 });
      if (tSnap) {
        let tx = 166, tDir = -1, tPose = 'crouch_windup', tStep = 0;
        if (f <= 46) tPose = (f & 8) ? 'crouch_windup' : 'lunge_strike';
        else if (f <= 75) tPose = 'idle_guard';
        else if (f <= 92) tPose = 'kneel_salute';
        else {
          tx = Math.round(lerp(166, 192, segU(f, 93, 134)));
          tDir = f >= 136 ? -1 : 1;
          tPose = f <= 134 ? 'walk' : 'idle_guard';
          tStep = computeStepIdx(tx, 166, 4);
        }
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep }, { facing: tDir });
      }
      if (f >= 62 && f <= 84) {
        drawStageStarburst4(sc, 136, BASE_FOOT_Y - 30, 7, '#fef08a', '#fbbf24');
        pxDitherGlow(sc, 136, BASE_FOOT_Y - 30, 24, '#fde047', 0.25);
      }
      if (f >= 100) drawStageRimBanner(sc, 'TRUCE RESTORED', 'rgba(6,78,59,0.95)', '#fbbf24', '#fef3c7');
    } else if (st === 'coroner_overruled' || sm === 'coroner_overruled') {
      // Coroner Overruled (155 frames — stone_morgue indoor, slab audit -> scroll confrontation -> recoil/kneel!)
      const f = Math.round(t * 155);
      const morgueVig = (bd === 'stone_morgue') ? vig : Object.assign({}, vig, { stageBackdrop: 'stone_morgue' });
      drawStageBackdrop(sc, STAGE_W, STAGE_H, morgueVig, t, tel);
      drawStageMorgueSlab(sc, 146, BASE_FOOT_Y);
      let ax = 112, aPose = 'walk', aStep = 0;
      if (f <= 46) {
        ax = Math.round(lerp(42, 112, f / 46));
        aPose = 'walk'; aStep = computeStepIdx(ax, 42, 4);
      } else if (f <= 96) {
        aPose = f <= 72 ? 'lunge_strike' : 'idle_guard';
      } else {
        aPose = 'raise_banner';
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f <= 46 ? 'magnifying_glass' : 'ballot_scroll' }, { facing: 1 });
      if (tSnap) {
        const tx = f < 62 ? 184 : Math.round(lerp(184, 194, segU(f, 62, 82)));
        const tPose = f < 62 ? 'idle_guard' : (f <= 82 ? 'hit_recoil' : 'stagger_kneel');
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, tPose, { facing: -1 });
        if (f >= 58 && f <= 80) drawShockBang(sc, tx, BASE_FOOT_Y - 46);
      }
      if (f >= 58 && f <= 74) drawPixelSpark(sc, 128, BASE_FOOT_Y - 24, 4, '#38bdf8');
      if (f >= 104) drawStageRimBanner(sc, 'AUTOPSY OVERRULED', 'rgba(15,23,42,0.95)', '#38bdf8', '#e0f2fe');
    } else if (st === 'crime_scene_clue' || sm === 'sleuth') {
      // Crime Scene Clue (150 frames — walk -> crouch_rummage clue glint -> point/scroll confront!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      drawStageClueMarker(sc, 146, BASE_FOOT_Y, false, t);
      let ax = 112, aPose = 'walk', aStep = 0;
      if (f <= 44) {
        ax = Math.round(lerp(40, 112, f / 44));
        aPose = 'walk'; aStep = computeStepIdx(ax, 40, 4);
      } else if (f <= 96) {
        aPose = 'crouch_rummage';
      } else {
        aPose = 'raise_banner';
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f <= 96 ? 'magnifying_glass' : 'ballot_scroll' }, { facing: 1 });
      if (f >= 64 && f <= 80) drawPixelSpark(sc, 146, BASE_FOOT_Y - 16, 4, '#38bdf8');
      if (tSnap) {
        const tPose = f >= 100 && f <= 122 ? 'hit_recoil' : 'idle_guard';
        drawStageFigure(sc, 194, BASE_FOOT_Y, 1, tSnap, tPose, { facing: -1 });
        if (f >= 100) drawShockBang(sc, 194, BASE_FOOT_Y - 46);
      }
      if (f >= 104) drawStageRimBanner(sc, 'PROOF ANCHORED', 'rgba(15,23,42,0.95)', '#38bdf8', '#e0f2fe');
    } else if (st === 'occult_sigil' || sm === 'sigil') {
      // Occult Sigil (150 frames — lantern walk -> kneel violet sigil pulse -> scroll log!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      drawStageClueMarker(sc, 154, BASE_FOOT_Y, true, t);
      if (f >= 56 && f <= 104) pxDitherGlow(sc, 154, BASE_FOOT_Y - 10, 22, '#a855f7', 0.30);
      let ax = 114, aPose = 'walk', aStep = 0;
      if (f <= 48) {
        ax = Math.round(lerp(42, 114, f / 48));
        aPose = 'walk'; aStep = computeStepIdx(ax, 42, 4);
      } else if (f <= 98) {
        aPose = 'crouch_rummage';
      } else {
        aPose = 'raise_banner';
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: f <= 98 ? 'lantern' : 'ballot_scroll' }, { facing: 1 });
      if (f >= 64 && f <= 86) drawShockBang(sc, ax, BASE_FOOT_Y - 46);
      if (f >= 104) drawStageRimBanner(sc, 'OCCULT SIGIL', 'rgba(24,14,38,0.95)', '#a855f7', '#e9d5ff');
    } else if (st === 'informant_flipped' || sm === 'informant') {
      // Informant Flipped (155 frames — scroll walk -> warrant reveal -> recoil -> kneel whisper sparks!)
      const f = Math.round(t * 155);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 112, aPose = 'walk', aStep = 0;
      if (f <= 46) {
        ax = Math.round(lerp(44, 112, f / 46));
        aPose = 'walk'; aStep = computeStepIdx(ax, 44, 4);
      } else if (f <= 82) {
        aPose = f <= 66 ? 'lunge_strike' : 'idle_guard';
      } else {
        aPose = f <= 122 ? 'crouch_rummage' : 'raise_banner';
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: 'ballot_scroll' }, { facing: 1 });
      if (tSnap) {
        const tPose = f < 54 ? 'idle_guard' : (f <= 72 ? 'hit_recoil' : 'kneel_salute');
        drawStageFigure(sc, 166, BASE_FOOT_Y, 1, tSnap, tPose, { facing: -1 });
        if (f >= 54 && f <= 76) drawShockBang(sc, 166, BASE_FOOT_Y - 46);
      }
      if (f >= 86 && f <= 126) {
        const spX = Math.round(lerp(158, 122, ((f - 86) % 20) / 20));
        drawPixelSpark(sc, spX, BASE_FOOT_Y - 26, 3, '#38bdf8');
      }
      if (f >= 106) drawStageRimBanner(sc, 'CONSPIRACY LEAD', 'rgba(15,23,42,0.95)', '#38bdf8', '#e0f2fe');
    } else if (st === 'witness_intimidated' || sm === 'intimidation') {
      // Scene C: witness_intimidated (155 frames — menacing walk -> 2f lean threat + 1px shake -> recoil/slump -> strut walk-off!)
      const f = Math.round(t * 155);
      const isThreat = (f >= 52 && f <= 54);
      const shakeX = isThreat ? ((f & 1) ? 1 : -1) : 0;
      sc.save();
      sc.translate(shakeX, 0);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 114, aDir = 1, aPose = 'walk', aStep = 0;
      if (f <= 46) {
        ax = Math.round(lerp(50, 114, f / 46));
        aPose = 'walk'; aStep = computeStepIdx(ax, 50, 4);
      } else if (f <= 84) {
        ax = (f === 52 || f === 53) ? 118 : 114;
        aPose = (f >= 50 && f <= 62) ? 'lunge_strike' : 'idle_guard';
      } else {
        aDir = -1;
        ax = Math.round(lerp(114, 64, segU(f, 85, 140)));
        aPose = f <= 140 ? 'walk' : 'idle_guard';
        aStep = computeStepIdx(ax, 114, 4);
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: aPropHUD !== 'none' ? aPropHUD : 'watch_baton' }, { facing: aDir });
      if (tSnap) {
        const tx = f < 52 ? 164 : Math.round(lerp(164, 172, segU(f, 52, 68)));
        const tPose = f < 52 ? 'idle_guard' : (f <= 68 ? 'hit_recoil' : 'stagger_kneel');
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, tPose, { facing: -1 });
        if (f >= 50 && f <= 78) drawShockBang(sc, tx, BASE_FOOT_Y - 46);
      }
      sc.restore();
      if (f >= 106) drawStageRimBanner(sc, 'SILENCED', 'rgba(24,14,38,0.95)', '#a855f7', '#e9d5ff');
      if (tel) { tel.cameraShake = Math.abs(shakeX); tel.hitstopActive = isThreat; }
    } else if (cat === 'extortion' || st === 'extortion') {
      // Scene 4: extortion (160 frames — swagger walk with baton -> jab + recoil -> coin pouch transfer -> strut walk-off!)
      const f = Math.round(t * 160);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      let ax = 52, aDir = 1, aPose = 'walk', aStep = 0;
      let tx = 166, tPose = 'idle_guard';
      let pouchOwner = 'victim';
      let pouchX = 154;

      if (f <= 46) {
        ax = Math.round(lerp(52, 114, f / 46));
        aPose = 'walk'; aStep = computeStepIdx(ax, 52, 4);
      } else if (f <= 72) {
        ax = (f >= 50 && f <= 51) ? 116 : 114; // 2-frame forward lean jab
        aPose = (f >= 50 && f <= 58) ? 'lunge_strike' : 'idle_guard';
        tx = f < 52 ? 166 : 170;
        tPose = (f >= 52 && f <= 66) ? 'hit_recoil' : 'idle_guard';
      } else if (f <= 112) {
        ax = 114; tx = 170; tPose = 'idle_guard';
        if (f < 75) {
          pouchOwner = 'victim'; pouchX = 154; aPose = 'idle_guard';
        } else if (f <= 102) {
          pouchOwner = 'transfer';
          pouchX = Math.round(lerp(154, 126, segU(f, 75, 102)));
          aPose = 'idle_guard';
        } else {
          pouchOwner = 'actor'; pouchX = 120; aPose = 'crouch_rummage';
        }
      } else {
        aDir = -1;
        ax = Math.round(lerp(114, 68, (f - 113) / 47));
        aPose = 'walk'; aStep = computeStepIdx(ax, 114, 4);
        tx = 170; tPose = 'stagger_kneel';
        pouchOwner = 'actor'; pouchX = ax;
      }

      // Actor A carries baton/fist (NEVER starts holding the coin pouch!)
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: 'watch_baton' }, { facing: aDir });
      if (tSnap) {
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, tPose, { facing: -1 });
        if (f >= 52 && f <= 68) drawShockBang(sc, tx, BASE_FOOT_Y - 46);
      }
      if (pouchOwner === 'victim' && f >= 73) {
        drawStageCoinPouch(sc, 154, BASE_FOOT_Y - 20, false);
      } else if (pouchOwner === 'transfer') {
        drawStageCoinPouch(sc, pouchX, BASE_FOOT_Y - 22, f >= 88 && f <= 94);
      }
      if (f >= 116) drawStageRimBanner(sc, 'EXTORTION', 'rgba(24,14,38,0.95)', '#f59e0b', '#fde68a');
      if (tel) {
        tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.targetX = tx; tel.pouchOwner = pouchOwner; tel.pouchX = pouchX;
      }
    } else if (st === 'cult_vigil' || sm === 'cult_vigil') {
      // Scene 5: cult_vigil (150 frames — torchlit walk -> kneel_salute offering -> violet shrine pulse & whisper sparks!)
      const f = Math.round(t * 150);
      const pulseU = f >= 96 ? segU(f, 96, 140) : 0;
      const shakeY = (f >= 98 && f <= 114) ? ((f & 1) ? 1 : -1) : 0;
      sc.save();
      sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      drawStageOccultShrine(sc, 168, BASE_FOOT_Y, t, pulseU);

      let ax = 44, aPose = 'walk', aStep = 0;
      if (f <= 50) {
        ax = Math.round(lerp(44, 108, f / 50));
        aPose = 'walk'; aStep = computeStepIdx(ax, 44, 4);
      } else {
        ax = 108;
        aPose = 'kneel_salute';
      }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: 'wood_torch' }, { facing: 1 });
      pxDitherGlow(sc, ax + 14, BASE_FOOT_Y - (aPose === 'kneel_salute' ? 18 : 24), 18, '#f97316', 0.24);
      sc.restore();
      if (f >= 112) drawStageRimBanner(sc, 'CULT VIGIL', 'rgba(24,14,38,0.95)', '#a855f7', '#e9d5ff');
      if (tel) {
        tel.actorX = ax; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.shrinePulseActive = pulseU > 0;
        tel.shrinePulseRadius = pulseU > 0 ? (14 + Math.round(pulseU * 26)) : 0;
        tel.cameraShake = Math.abs(shakeY);
      }
    } else if (st === 'council_bribe' || sm === 'bribe' || cat === 'bribe') {
      // Storyboard Pack #2.5: bribe / council_bribe (150 frames — walk-in -> shoulder-check -> coin pouch slide -> nod!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      let ax = 46, aPose = 'walk', aStep = 0, lookBack = false;
      let tPose = 'idle_guard', tNodDy = 0;
      let pouchX = 122, pouchDelivered = false;

      if (f <= 42) {
        ax = Math.round(lerp(46, 112, f / 42));
        aPose = 'walk'; aStep = computeStepIdx(ax, 46, 4);
      } else if (f <= 66) {
        ax = 112; aPose = 'idle_guard';
        lookBack = (f >= 46 && f <= 62);
      } else if (f <= 108) {
        ax = 112; aPose = 'idle_guard';
        if (f <= 98) {
          pouchX = Math.round(lerp(122, 156, segU(f, 68, 98)));
        } else {
          pouchX = 160; pouchDelivered = true;
          tPose = 'crouch_rummage';
        }
      } else {
        ax = 112; aPose = 'idle_guard';
        pouchX = 166; pouchDelivered = true;
        tPose = 'idle_guard';
        tNodDy = (f >= 112 && f <= 120 && ((f >> 1) & 1)) ? 1 : 0;
      }

      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep }, { facing: 1, lookBack });
      if (tSnap) {
        drawStageFigure(sc, 166, BASE_FOOT_Y + tNodDy, 1, tSnap, tPose, { facing: -1 });
      }
      if (f >= 68 && f <= 98) {
        drawStageCoinPouch(sc, pouchX, BASE_FOOT_Y - 22, f >= 82 && f <= 88);
      } else if (f >= 112 && f <= 120) {
        drawPixelSpark(sc, 162, BASE_FOOT_Y - 28, 4, '#fde047');
      }
      if (f >= 112) drawStageRimBanner(sc, 'COUNCIL BRIBE', 'rgba(24,14,38,0.95)', '#f59e0b', '#fde68a');
      if (tel) {
        tel.actorX = ax; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.lookBackActive = lookBack; tel.pouchX = pouchX; tel.pouchDelivered = pouchDelivered;
        tel.bannerText = 'COUNCIL BRIBE';
      }
    } else if (st === 'contraband_fenced' || sm === 'contraband' || cat === 'smuggling') {
      // Storyboard Pack #2.5: smuggling / contraband_fenced (150 frames — creep-in -> lid flip + glint -> snap shut -> slip back!)
      const f = Math.round(t * 150);
      const shakeY = (f === 94) ? 1 : 0;
      sc.save();
      sc.translate(0, shakeY);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);

      let ax = 32, aDir = 1, aPose = 'stalk_creep', aStep = 0;
      let openAmt = 0;
      let metallicGlint = false;
      if (f <= 46) {
        ax = Math.round(lerp(32, 136, f / 46));
        aDir = 1; aPose = 'stalk_creep'; aStep = computeStepIdx(ax, 32, 4);
      } else if (f <= 96) {
        ax = 136; aDir = 1; aPose = 'crouch_rummage';
        if (f >= 50 && f <= 68) openAmt = segU(f, 50, 68);
        else if (f > 68 && f < 84) openAmt = 1;
        else if (f >= 84 && f <= 94) openAmt = 1 - segU(f, 84, 94);
        metallicGlint = (f >= 66 && f <= 76);
      } else {
        aDir = -1; aPose = 'stalk_creep';
        ax = Math.round(lerp(136, 22, (f - 97) / 53));
        aStep = computeStepIdx(ax, 136, 4);
      }
      drawStageContrabandCrate(sc, 166, BASE_FOOT_Y, openAmt, metallicGlint);
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep }, { facing: aDir });
      sc.restore();
      if (f >= 106) drawStageRimBanner(sc, 'CONTRABAND', 'rgba(15,23,42,0.95)', '#94a3b8', '#e2e8f0');
      if (tel) {
        tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.crateOpenAmt = openAmt; tel.metallicGlint = metallicGlint;
        tel.cameraShake = Math.abs(shakeY);
        tel.bannerText = 'CONTRABAND';
      }
    } else if (cat === 'divine_smite') {
      drawStageNameplate(ctx, 142, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: '\u26A1 Act of God', statusColor: '#0284c7' });
    } else if (cat === 'execution') {
      drawStageNameplate(ctx, 10, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: '\u2696 Official Sentence', statusColor: '#1d4ed8' });
      if (tSnap) {
        drawStageNameplate(ctx, 274, 8, 228, tSnap, tSnap.hpAfter, tSnap.hpAfter, { ...npBase, side: 'right', statusLabel: '\u2620 Condemned', statusColor: '#991b1b' });
      }
    } else if (cat === 'exile_alert') {
      // v2.8.12a: Dedicated 150-frame Border Sighting storyboard (no clash, no HP bars, no PREVAILS banner)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 24, aDir = 1, aPose = 'stalk_creep', aStep = 0;
      let tx = 222, tDir = -1, tPose = 'walk', tStep = 0;
      let alarmRippleActive = false;

      if (f <= 55) {
        // Beat 1: The Incursion — hooded exile creeps in from left; witness walks in with lantern
        ax = Math.round(lerp(24, 108, f / 55));
        aDir = 1; aPose = 'stalk_creep'; aStep = computeStepIdx(ax, 24, 4);
        tx = Math.round(lerp(222, 174, f / 55));
        tDir = -1; tPose = 'walk'; tStep = computeStepIdx(tx, 222, 4);
      } else if (f <= 95) {
        // Beat 2: Spotted! — witness freezes with '!' burst & expanding alarm ripple; exile flinches
        ax = 108; aDir = 1; aPose = f <= 72 ? 'hit_recoil' : 'idle_guard';
        tx = 174; tDir = -1; tPose = 'idle_guard';
        alarmRippleActive = true;
      } else {
        // Beat 3: Sound the Alarm — exile sprints back into shadows; witness backs up & raises alarm
        ax = Math.round(lerp(108, 12, (f - 96) / 54));
        aDir = -1; aPose = 'sprint'; aStep = computeStepIdx(ax, 108, 5);
        if ((f % 5) < 2) px(sc, ax + 8, BASE_FOOT_Y - 2, 2, 2, '#6b472a');
        if (f <= 122) {
          tx = Math.round(lerp(174, 202, segU(f, 96, 122)));
          tDir = -1; tPose = 'walk'; tStep = computeStepIdx(tx, 174, 4);
        } else {
          tx = 202; tDir = -1; tPose = 'raise_banner';
        }
      }

      if (alarmRippleActive) {
        const ru = segU(f, 56, 95);
        const rx = tSnap ? tx : 184;
        const ry = BASE_FOOT_Y - 26;
        sc.save();
        sc.globalAlpha = Math.max(0.18, (1 - ru) * 0.85);
        sc.lineWidth = 1.5;
        sc.strokeStyle = '#ef4444';
        sc.beginPath();
        sc.arc(rx, ry, Math.round(8 + ru * 34), 0, Math.PI * 2);
        sc.stroke();
        sc.strokeStyle = '#f59e0b';
        sc.beginPath();
        sc.arc(rx, ry, Math.round(4 + ru * 20), 0, Math.PI * 2);
        sc.stroke();
        sc.restore();
      }

      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: 'none' }, { facing: aDir });
      if (tSnap) {
        drawStageFigure(sc, tx, BASE_FOOT_Y, 1, tSnap, { pose: tPose, stepIdx: tStep, heldProp: 'lantern' }, { facing: tDir });
        pxDitherGlow(sc, tx - 10, BASE_FOOT_Y - 22, 22, '#fbbf24', 0.24);
      }
      if (f >= 56 && f <= 130) {
        drawShockBang(sc, tSnap ? tx : 184, BASE_FOOT_Y - 46);
      }
      if (f >= 98) {
        drawStageRimBanner(sc, 'EXILE SPOTTED!', 'rgba(69,10,10,0.95)', '#f59e0b', '#fde68a');
      }
      if (tel) {
        tel.actorX = ax; tel.actorDir = aDir; tel.actorStepIdx = aStep; tel.actorPose = aPose;
        tel.targetX = tx; tel.targetDir = tDir; tel.targetStepIdx = tStep; tel.targetPose = tPose;
        tel.bannerText = 'EXILE SPOTTED!';
        tel.useTwoWayHUD = false;
        tel.alarmRippleActive = alarmRippleActive;
      }
    } else if (cat === 'underworld') {
      // Underworld fallback (150 frames — 4-frame creep -> threat -> slip away!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      let ax = 110, aDir = 1, aPose = 'stalk_creep', aStep = 0;
      if (f <= 46) { ax = Math.round(lerp(46, 110, f / 46)); aStep = computeStepIdx(ax, 46, 4); }
      else if (f <= 96) { aPose = f <= 66 ? 'lunge_strike' : 'idle_guard'; }
      else { aDir = -1; ax = Math.round(lerp(110, 56, segU(f, 97, 146))); aPose = 'walk'; aStep = computeStepIdx(ax, 110, 4); }
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: aPropHUD }, { facing: aDir });
      if (tSnap) drawStageFigure(sc, 168, BASE_FOOT_Y, 1, tSnap, f >= 54 && f <= 80 ? 'hit_recoil' : 'idle_guard', { facing: -1 });
      if (f >= 100) drawStageRimBanner(sc, vig.verdict || vig.badgeText || 'UNDERWORLD', 'rgba(24,14,38,0.95)', '#a855f7', '#e9d5ff');
    } else {
      // Safe animated fallback (150 frames — 4-frame walk -> raise_banner!)
      const f = Math.round(t * 150);
      drawStageBackdrop(sc, STAGE_W, STAGE_H, vig, t, tel);
      const ax = f <= 52 ? Math.round(lerp(46, 114, f / 52)) : 114;
      const aPose = f <= 52 ? 'walk' : 'raise_banner';
      const aStep = f <= 52 ? computeStepIdx(ax, 46, 4) : 0;
      drawStageFigure(sc, ax, BASE_FOOT_Y, 1, aSnap, { pose: aPose, stepIdx: aStep, heldProp: aPropHUD }, { facing: 1 });
      if (tSnap) drawStageFigure(sc, 172, BASE_FOOT_Y, 1, tSnap, 'idle_guard', { facing: -1 });
      if (f >= 94) drawStageRimBanner(sc, vig.verdict || vig.badgeText || cat.toUpperCase().replace(/_/g, ' '), 'rgba(15,23,42,0.95)', '#94a3b8', '#f8fafc');
    }
    } finally {
      _activeTel = null;
      _activeActorSnap = null;
      _activeTargetSnap = null;
      _activeActorCSnap = null;
      _activeStageFrame = 0;
    }

    sc.restore();

    // Nearest-neighbor upscale from 256x144 pixel buffer onto target UI canvas!
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (_stageBuf && _stageCtx !== ctx && typeof ctx.drawImage === 'function') {
      ctx.drawImage(_stageBuf, 0, 0, STAGE_W, STAGE_H, 0, 0, canvasW, canvasH);
    }

    // --- PASS 2: Crisp native 512x288 GBA Tactical Nameplate HUD ---
    const npBase = { hour: vig.hour, isIndoors, inSnow: isSnowGround };
    if (useTwoWayHUD) {
      drawStageNameplate(ctx, 10, 8, 228, aSnap, aDispHp, aTrailHp, { ...npBase, side: 'left', propId: aPropHUD });
      if (tSnap) drawStageNameplate(ctx, 274, 8, 228, tSnap, dispHp, trailHp, { ...npBase, side: 'right', propId: tPropHUD });
    } else if (cat === 'divine_smite') {
      drawStageNameplate(ctx, 142, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: '\u26A1 Act of God', statusColor: '#0284c7' });
    } else if (cat === 'execution') {
      drawStageNameplate(ctx, 10, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: '\u2696 Official Sentence', statusColor: '#1d4ed8' });
      if (tSnap) {
        drawStageNameplate(ctx, 274, 8, 228, tSnap, tSnap.hpAfter, tSnap.hpAfter, { ...npBase, side: 'right', statusLabel: '\u2620 Condemned', statusColor: '#991b1b' });
      }
    } else if (cat === 'exile_alert') {
      if (!tSnap) {
        drawStageNameplate(ctx, 142, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: '\u26A0 Banished Outlaw', statusColor: '#b91c1c' });
      } else {
        drawStageNameplate(ctx, 10, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: '\u26A0 Banished Outlaw', statusColor: '#b91c1c' });
        drawStageNameplate(ctx, 274, 8, 228, tSnap, tSnap.hpAfter, tSnap.hpAfter, { ...npBase, side: 'right', statusLabel: '\uD83D\uDC41 Spotted Intruder', statusColor: '#b45309' });
      }
    } else if (cat === 'tribunal') {
      const qRatio = clamp01(vig.quorumRatio || 0.8);
      drawStageNameplate(ctx, 10, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: '\u2696 Civic Accusers', statusColor: '#1d4ed8' });
      if (tSnap) drawStageNameplate(ctx, 274, 8, 228, tSnap, dispHp, trailHp, { ...npBase, side: 'right', meterRatio: qRatio, meterLabel: `GUILT ${Math.round(qRatio * 100)}%` });
    } else if (!tSnap) {
      drawStageNameplate(ctx, 142, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: vig.badgeText || cat.toUpperCase(), statusColor: '#0369a1' });
    } else {
      drawStageNameplate(ctx, 10, 8, 228, aSnap, aSnap.hpAfter, aSnap.hpAfter, { ...npBase, side: 'left', statusLabel: vig.badgeText || cat.toUpperCase(), statusColor: '#1d4ed8' });
      drawStageNameplate(ctx, 274, 8, 228, tSnap, dispHp, trailHp, { ...npBase, side: 'right', statusLabel: vig.verdict || tSnap.calling || 'Target', statusColor: '#334155' });
    }
    ctx.restore();
  }

  const StageAPI = {
    STAGE_W,
    STAGE_H,
    BACKDROP_META,
    MOOT_BANNER_RECTS,
    MOOT_WINDOW_RECTS,
    isBackdropIndoor,
    computeStepIdx,
    resolveStageAppearance,
    resolveStageBackdrop,
    resolveBrawlBanner,
    resolveClanSigilKind,
    drawClanStandard,
    drawStageTerrainStrip,
    drawStageBackdrop,
    drawStageFigure,
    drawStageScene
  };

  Sim.StageRenderer = StageAPI;
  if (Sim.Appearances) {
    Sim.Appearances.resolveStageBackdrop = resolveStageBackdrop;
    Sim.Appearances.drawStageBackdrop = drawStageBackdrop;
    Sim.Appearances.drawStageFigure = drawStageFigure;
    Sim.Appearances.drawStageScene = drawStageScene;
  }
})();
