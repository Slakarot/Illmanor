/* ==========================================================================
 * Illmanor — Mana Seed Full Layered Paper-Doll Sprite Module (`char_a_p1..p4`)
 * Global `window.Sim.Sprites` (classic <script>, file:// & headless-safe)
 * ========================================================================== */
(function () {
  'use strict';
  const Sim = (window.Sim = window.Sim || {});

  const FULL_BASE_DIR = 'assets/sprites/mana_seed_full/';
  const BASE_CORE = FULL_BASE_DIR + 'Character Base Core Files (body only, all animations)/20.01a - Character Base 2.5c/';
  const COMBAT_ADDONS = FULL_BASE_DIR + 'Character Base Full Combat Add-ons (optional outfits)/';
  const NONCOMBAT_ADDONS = FULL_BASE_DIR + 'Character Base Non-Combat Add-ons (optional outfits)/';

  const PACK_PFPN = COMBAT_ADDONS + '20.01c - Peasant Farmer Pants & Hat 2.1 (optional)/';
  const PACK_FSTR = COMBAT_ADDONS + '21.10a - Forester Pointed Hat & Tunic 2.1a (optional)/';
  const PACK_PFDR = NONCOMBAT_ADDONS + '20.01d - Peasant Farmer Dress & Bonnet 2.1 (comp. v01)/';
  const PACK_ANGL = NONCOMBAT_ADDONS + '20.04a - Angler Pants and Rain Hat 2.1 (comp. v01)/';
  const PACK_BKSM = NONCOMBAT_ADDONS + '20.04b - Blacksmith Apron and Bandana 2.1 (comp. v01)/';
  const PACK_CLO  = NONCOMBAT_ADDONS + '20.05d - Cloak & Hood 1.3 (comp. v01)/';
  const PACK_ALCH = NONCOMBAT_ADDONS + "20.11a - Alchemist's Coat 2.1 (comp. v01)/";
  const PACK_HAIR = NONCOMBAT_ADDONS + '21.01a - Hairstyle Pack v0.5.3/';

  // Page indices
  const PAGE_P1 = 0;
  const PAGE_P2 = 1;
  const PAGE_P3 = 2;
  const PAGE_P4 = 3;
  const PAGE_COUNT = 4;
  const PAGE_TAGS = ['p1', 'p2', 'p3', 'p4'];

  // Verified 512x512 (8x8 cells of 64x64) layout from guides/using this base.txt
  const SHEET_SIZE = 512;
  const CELL_SIZE = 64;
  const DIR_DOWN = 0;
  const DIR_UP = 1;
  const DIR_RIGHT = 2;
  const DIR_LEFT = 3;
  const WALK_FRAMES = 6;

  // Legacy crop metrics retained for compatibility; full 64x64 cell is drawn so
  // cloaks, wide hair, p2/p3/p4 poses, and 6tla tools never clip.
  const CROP_X = 16;
  const CROP_Y = 8;
  const CROP_W = 32;
  const CROP_H = 40;
  const FEET_Y = 44;
  const FEET_IN_CROP = FEET_Y - CROP_Y; // 36
  const CENTER_IN_CROP = 16;            // 32 - 16
  const BODY_PX_H = 29;                 // visible body y[15..44] excluding transparent padding
  const PRONE_CENTER_Y_IN_CROP = 21.5;  // midpoint of body y[7..36] inside 32x40 crop
  const FULL_CENTER_X = 32;
  const FULL_FEET_Y = 44;

  // Calibrated scale: visible body ~19.03px = 1.19x of 16px tile height (fits 1-tile doorways cleanly)
  const ADULT_SCALE = 0.65625;          // 21 / 32
  const ELDER_SCALE = 0.63;             // ~0.96x of adult (~18.3px tall)
  const CHILD_SCALE = 0.5;              // 16 / 32 (~14.5px = 0.91x tile height)

  // Variant counts
  const BASE_COUNT = 10;
  const OUTFIT_COUNT = 5;
  const CLOAK_COUNT = 10;
  const FAC_COUNT = 5;
  const HAIR_COUNT = 13;
  const HAT_COUNT = 5;
  const HOOD_COUNT = 10;

  // Outfit style indices (1out)
  const OUT_FSTR = 0;
  const OUT_PFPN = 1;
  const OUT_PFDR = 2;
  const OUT_ANGL = 3;
  const OUT_BKSM = 4;
  const OUT_ALCH = 5;
  const OUTFIT_STYLE_COUNT = 6;

  // Cloak style indices (2clo; CLO_LNPL pairs with 0bot_lnpl behind 0bas)
  const CLO_NONE = 0;
  const CLO_LNPL = 1;
  const CLO_MNPL = 2;
  const CLOAK_STYLE_COUNT = 3;

  // Face style indices (3fac)
  const FAC_NONE = 0;
  const FAC_GOGL = 1;
  const FAC_STYLE_COUNT = 2;

  // Hair style indices (4har: 2 core + 5 pack = 7 distinct hairstyles)
  const HAR_BOB1 = 0;
  const HAR_DAP1 = 1;
  const HAR_BOB2 = 2;
  const HAR_FLAT = 3;
  const HAR_FRO1 = 4;
  const HAR_PON1 = 5;
  const HAR_SPK2 = 6;
  const HAIR_STYLE_COUNT = 7;

  // Hat style indices (5hat)
  const HAT_NONE = 0;
  const HAT_PFHT = 1;
  const HAT_PNTY = 2;
  const HAT_PFBN = 3;
  const HAT_RNHT = 4;
  const HAT_BAND = 5;
  const HAT_HDPL = 6; // Hood up (10 variants; hides 4har beneath to prevent clipping)
  const HAT_HDDN = 7; // Hood down (10 variants)
  const HAT_STYLE_COUNT = 8;

  // Tool layer indices (6tla)
  const TOOL_NONE = 0;
  const TOOL_WOOD = 1; // p2
  const TOOL_MINE = 2; // p2
  const TOOL_FARM = 3; // p2
  const TOOL_RODA = 4; // p3
  const TOOL_SMTH = 5; // p4 (smithing hammer r0..1 c0..4, drinking mug r3 c3..4)
  const TOOL_COUNT = 6;

  // Pixel-verified Fishing frame tables on char_a_p3 (row, col) for each direction
  const FISHING_FRAMES = [
    [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7]], // DIR_DOWN
    [[3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6], [3, 7]], // DIR_UP
    [[4, 0], [4, 1], [4, 2], [4, 4], [5, 2], [5, 4], [5, 6], [5, 7]], // DIR_RIGHT
    [[6, 0], [6, 1], [6, 3], [6, 5], [7, 3], [7, 5], [7, 6], [7, 7]]  // DIR_LEFT
  ];

  // Deterministic lookBits -> Mana Seed palette LUTs (zero per-frame alloc)
  const SKIN_PAIR_A = [0, 2, 4, 7, 6, 6];
  const SKIN_PAIR_B = [1, 3, 5, 8, 8, 9];
  const NATURAL_HAIR_LUT = [12, 10, 1, 2, 4, 3, 9, 10];
  const FEMALE_HAIR_LUT = [HAR_BOB1, HAR_BOB2, HAR_PON1, HAR_FRO1, HAR_BOB2, HAR_PON1, HAR_BOB1, HAR_DAP1];
  const MALE_HAIR_LUT = [HAR_DAP1, HAR_FLAT, HAR_SPK2, HAR_FRO1, HAR_DAP1, HAR_BOB2, HAR_FLAT, HAR_BOB1];

  const OUTFIT_PACKS = [PACK_FSTR, PACK_PFPN, PACK_PFDR, PACK_ANGL, PACK_BKSM, PACK_ALCH];
  const OUTFIT_CODES = ['fstr', 'pfpn', 'pfdr', 'angl', 'bksm', 'alch'];

  const HAIR_PACKS = [BASE_CORE, BASE_CORE, PACK_HAIR, PACK_HAIR, PACK_HAIR, PACK_HAIR, PACK_HAIR];
  const HAIR_CODES = ['bob1', 'dap1', 'bob2', 'flat', 'fro1', 'pon1', 'spk2'];

  const HAT_PACKS = [null, PACK_PFPN, PACK_FSTR, PACK_PFDR, PACK_ANGL, PACK_BKSM, PACK_CLO, PACK_CLO];
  const HAT_CODES = [null, 'pfht', 'pnty', 'pfbn', 'rnht', 'band', 'hdpl', 'hddn'];
  const HAT_COUNTS = [0, HAT_COUNT, HAT_COUNT, HAT_COUNT, HAT_COUNT, HAT_COUNT, HOOD_COUNT, HOOD_COUNT];

  function pad2(n) {
    return n < 10 ? ('0' + n) : String(n);
  }

  function hairVerTag(styleIdx, varIdx) {
    // 4har_pon1 has v11a.png and v11b.png (NO v11.png) across all 4 pages!
    if (styleIdx === HAR_PON1 && varIdx === 10) return 'v11a';
    return 'v' + pad2(varIdx + 1);
  }

  // Flat pre-allocated path tables across all 4 pages + full MANIFEST for disk verification
  const MANIFEST = [];
  const basePaths = new Array(PAGE_COUNT);
  const outfitPaths = new Array(PAGE_COUNT);
  const botPaths = new Array(PAGE_COUNT);
  const cloakPaths = new Array(PAGE_COUNT);
  const facPaths = new Array(PAGE_COUNT);
  const hairPaths = new Array(PAGE_COUNT);
  const hatPaths = new Array(PAGE_COUNT);
  const toolPaths = new Array(PAGE_COUNT);

  const baseImgs = new Array(PAGE_COUNT);
  const outfitImgs = new Array(PAGE_COUNT);
  const botImgs = new Array(PAGE_COUNT);
  const cloakImgs = new Array(PAGE_COUNT);
  const facImgs = new Array(PAGE_COUNT);
  const hairImgs = new Array(PAGE_COUNT);
  const hatImgs = new Array(PAGE_COUNT);
  const toolImgs = new Array(PAGE_COUNT);

  for (let p = 0; p < PAGE_COUNT; p++) {
    const pt = PAGE_TAGS[p];
    const dirTag = 'char_a_' + pt + '/';

    // 0bas_humn
    basePaths[p] = new Array(BASE_COUNT);
    baseImgs[p] = new Array(BASE_COUNT).fill(null);
    for (let i = 0; i < BASE_COUNT; i++) {
      const pathStr = BASE_CORE + dirTag + 'char_a_' + pt + '_0bas_humn_v' + pad2(i + 1) + '.png';
      basePaths[p][i] = pathStr;
      MANIFEST.push(pathStr);
    }

    // 1out (6 outfits x 5 variants)
    outfitPaths[p] = new Array(OUTFIT_STYLE_COUNT);
    outfitImgs[p] = new Array(OUTFIT_STYLE_COUNT);
    for (let s = 0; s < OUTFIT_STYLE_COUNT; s++) {
      outfitPaths[p][s] = new Array(OUTFIT_COUNT);
      outfitImgs[p][s] = new Array(OUTFIT_COUNT).fill(null);
      for (let i = 0; i < OUTFIT_COUNT; i++) {
        const pathStr = OUTFIT_PACKS[s] + dirTag + '1out/char_a_' + pt + '_1out_' + OUTFIT_CODES[s] + '_v' + pad2(i + 1) + '.png';
        outfitPaths[p][s][i] = pathStr;
        MANIFEST.push(pathStr);
      }
    }

    // 0bot_lnpl (10 variants, drawn behind 0bas when wearing long cloak CLO_LNPL)
    botPaths[p] = new Array(CLOAK_COUNT);
    botImgs[p] = new Array(CLOAK_COUNT).fill(null);
    for (let i = 0; i < CLOAK_COUNT; i++) {
      const pathStr = PACK_CLO + dirTag + '0bot/char_a_' + pt + '_0bot_lnpl_v' + pad2(i + 1) + '.png';
      botPaths[p][i] = pathStr;
      MANIFEST.push(pathStr);
    }

    // 2clo (lnpl + mnpl, 10 variants each)
    cloakPaths[p] = [null, new Array(CLOAK_COUNT), new Array(CLOAK_COUNT)];
    cloakImgs[p] = [null, new Array(CLOAK_COUNT).fill(null), new Array(CLOAK_COUNT).fill(null)];
    for (let i = 0; i < CLOAK_COUNT; i++) {
      const pl = PACK_CLO + dirTag + '2clo/char_a_' + pt + '_2clo_lnpl_v' + pad2(i + 1) + '.png';
      const pm = PACK_CLO + dirTag + '2clo/char_a_' + pt + '_2clo_mnpl_v' + pad2(i + 1) + '.png';
      cloakPaths[p][CLO_LNPL][i] = pl;
      cloakPaths[p][CLO_MNPL][i] = pm;
      MANIFEST.push(pl, pm);
    }

    // 3fac (gogl, 5 variants)
    facPaths[p] = [null, new Array(FAC_COUNT)];
    facImgs[p] = [null, new Array(FAC_COUNT).fill(null)];
    for (let i = 0; i < FAC_COUNT; i++) {
      const pg = PACK_ALCH + dirTag + '3fac/char_a_' + pt + '_3fac_gogl_v' + pad2(i + 1) + '.png';
      facPaths[p][FAC_GOGL][i] = pg;
      MANIFEST.push(pg);
    }

    // 4har (7 hairstyles x 13 variants; pon1 v11 -> v11a)
    hairPaths[p] = new Array(HAIR_STYLE_COUNT);
    hairImgs[p] = new Array(HAIR_STYLE_COUNT);
    for (let s = 0; s < HAIR_STYLE_COUNT; s++) {
      hairPaths[p][s] = new Array(HAIR_COUNT);
      hairImgs[p][s] = new Array(HAIR_COUNT).fill(null);
      for (let i = 0; i < HAIR_COUNT; i++) {
        const pathStr = HAIR_PACKS[s] + dirTag + '4har/char_a_' + pt + '_4har_' + HAIR_CODES[s] + '_' + hairVerTag(s, i) + '.png';
        hairPaths[p][s][i] = pathStr;
        MANIFEST.push(pathStr);
      }
    }

    // 5hat (5 standard hats x 5 variants + 2 hoods x 10 variants)
    hatPaths[p] = new Array(HAT_STYLE_COUNT);
    hatImgs[p] = new Array(HAT_STYLE_COUNT);
    hatPaths[p][0] = null;
    hatImgs[p][0] = null;
    for (let s = 1; s < HAT_STYLE_COUNT; s++) {
      const cnt = HAT_COUNTS[s];
      hatPaths[p][s] = new Array(cnt);
      hatImgs[p][s] = new Array(cnt).fill(null);
      for (let i = 0; i < cnt; i++) {
        const pathStr = HAT_PACKS[s] + dirTag + '5hat/char_a_' + pt + '_5hat_' + HAT_CODES[s] + '_v' + pad2(i + 1) + '.png';
        hatPaths[p][s][i] = pathStr;
        MANIFEST.push(pathStr);
      }
    }

    // 6tla tools
    toolPaths[p] = new Array(TOOL_COUNT).fill(null);
    toolImgs[p] = new Array(TOOL_COUNT).fill(null);
  }

  toolPaths[PAGE_P2][TOOL_WOOD] = BASE_CORE + 'char_a_p2/6tla/char_a_p2_6tla_wood_v01.png';
  toolPaths[PAGE_P2][TOOL_MINE] = BASE_CORE + 'char_a_p2/6tla/char_a_p2_6tla_mine_v01.png';
  toolPaths[PAGE_P2][TOOL_FARM] = BASE_CORE + 'char_a_p2/6tla/char_a_p2_6tla_farm_v01.png';
  toolPaths[PAGE_P3][TOOL_RODA] = BASE_CORE + 'char_a_p3/6tla/char_a_p3_6tla_roda_v01.png';
  toolPaths[PAGE_P4][TOOL_SMTH] = BASE_CORE + 'char_a_p4/6tla/char_a_p4_6tla_smth_v01.png';
  MANIFEST.push(
    toolPaths[PAGE_P2][TOOL_WOOD],
    toolPaths[PAGE_P2][TOOL_MINE],
    toolPaths[PAGE_P2][TOOL_FARM],
    toolPaths[PAGE_P3][TOOL_RODA],
    toolPaths[PAGE_P4][TOOL_SMTH]
  );

  const _stats = { total: MANIFEST.length, loaded: 0, failed: 0, started: false, requested: 0 };

  function loadSheet(src) {
    if (typeof Image === 'undefined') return null;
    _stats.requested++;
    const img = new Image();
    img._msReady = false;
    img._msFailed = false;
    img._msSrc = src;
    img.onload = function () {
      if (img.naturalWidth >= SHEET_SIZE && img.naturalHeight >= SHEET_SIZE) {
        img._msReady = true;
        _stats.loaded++;
      } else {
        img._msFailed = true;
        _stats.failed++;
      }
    };
    img.onerror = function () {
      img._msFailed = true;
      _stats.failed++;
    };
    img.src = src;
    return img;
  }

  function ensureSlot(arr, idx, pathStr) {
    if (!arr || arr[idx] || !pathStr || typeof Image === 'undefined') return;
    arr[idx] = loadSheet(pathStr);
  }

  // Eagerly preload core p1 sheets + all 5 tool overlays (pack hair & p2..p4 load lazily per NPC!)
  function preloadAll() {
    if (_stats.started || typeof Image === 'undefined') return _stats;
    _stats.started = true;
    const p = PAGE_P1;
    for (let i = 0; i < BASE_COUNT; i++) ensureSlot(baseImgs[p], i, basePaths[p][i]);
    for (let s = 0; s < OUTFIT_STYLE_COUNT; s++) {
      for (let i = 0; i < OUTFIT_COUNT; i++) ensureSlot(outfitImgs[p][s], i, outfitPaths[p][s][i]);
    }
    for (let i = 0; i < CLOAK_COUNT; i++) {
      ensureSlot(botImgs[p], i, botPaths[p][i]);
      ensureSlot(cloakImgs[p][CLO_LNPL], i, cloakPaths[p][CLO_LNPL][i]);
      ensureSlot(cloakImgs[p][CLO_MNPL], i, cloakPaths[p][CLO_MNPL][i]);
    }
    for (let i = 0; i < FAC_COUNT; i++) ensureSlot(facImgs[p][FAC_GOGL], i, facPaths[p][FAC_GOGL][i]);
    for (let i = 0; i < HAIR_COUNT; i++) {
      ensureSlot(hairImgs[p][HAR_BOB1], i, hairPaths[p][HAR_BOB1][i]);
      ensureSlot(hairImgs[p][HAR_DAP1], i, hairPaths[p][HAR_DAP1][i]);
    }
    // Preload Elder silver/grey (0, 9) and natural hair variants across all 5 Hairstyle Pack styles on p1
    // so Adult->Elder aging & Elder spawns never pop back to procedural blobs.
    for (let s = HAR_BOB2; s < HAIR_STYLE_COUNT; s++) {
      ensureSlot(hairImgs[p][s], 0, hairPaths[p][s][0]);
      for (let k = 0; k < NATURAL_HAIR_LUT.length; k++) {
        const vi = NATURAL_HAIR_LUT[k];
        ensureSlot(hairImgs[p][s], vi, hairPaths[p][s][vi]);
      }
    }
    for (let s = 1; s < HAT_STYLE_COUNT; s++) {
      const cnt = HAT_COUNTS[s];
      for (let i = 0; i < cnt; i++) ensureSlot(hatImgs[p][s], i, hatPaths[p][s][i]);
    }
    ensureSlot(toolImgs[PAGE_P2], TOOL_WOOD, toolPaths[PAGE_P2][TOOL_WOOD]);
    ensureSlot(toolImgs[PAGE_P2], TOOL_MINE, toolPaths[PAGE_P2][TOOL_MINE]);
    ensureSlot(toolImgs[PAGE_P2], TOOL_FARM, toolPaths[PAGE_P2][TOOL_FARM]);
    ensureSlot(toolImgs[PAGE_P3], TOOL_RODA, toolPaths[PAGE_P3][TOOL_RODA]);
    ensureSlot(toolImgs[PAGE_P4], TOOL_SMTH, toolPaths[PAGE_P4][TOOL_SMTH]);
    return _stats;
  }

  // Lazy bounded offscreen palette-tint cache (zero startup cost, zero per-frame alloc, Skia-safe source-atop)
  const MAX_TINT_CACHE = 64;
  const _tintCache = new Map();
  const _tintCacheStats = {
    size: 0,
    cap: MAX_TINT_CACHE,
    created: 0,
    hits: 0,
    misses: 0,
    evicted: 0,
    skippedNotReady: 0
  };

  function _clearTintCacheForTest() {
    _tintCache.forEach((entry) => {
      if (entry && entry.canvas) {
        entry.canvas.width = 0;
        entry.canvas.height = 0;
      }
      if (entry && entry.owner && entry.owner._msTints) {
        delete entry.owner._msTints[entry.hex];
      }
    });
    _tintCache.clear();
    _tintCacheStats.size = 0;
    _tintCacheStats.created = 0;
    _tintCacheStats.hits = 0;
    _tintCacheStats.misses = 0;
    _tintCacheStats.evicted = 0;
    _tintCacheStats.skippedNotReady = 0;
  }

  function getTintedSheet(baseImg, hexTint) {
    if (!baseImg || typeof hexTint !== 'string' || !hexTint) return null;
    if (
      !baseImg._msReady ||
      ('complete' in baseImg && !baseImg.complete) ||
      (typeof baseImg.naturalWidth === 'number' && baseImg.naturalWidth === 0)
    ) {
      _tintCacheStats.skippedNotReady++;
      return null;
    }
    const srcKey = baseImg._msSrc || (typeof baseImg.src === 'string' ? baseImg.src : '');
    if (!srcKey) {
      _tintCacheStats.skippedNotReady++;
      return null;
    }
    const key = srcKey + '|' + hexTint;
    const cached = _tintCache.get(key);
    if (cached && cached.canvas) {
      _tintCacheStats.hits++;
      return cached.canvas;
    }
    _tintCacheStats.misses++;
    if (typeof document === 'undefined' || !document.createElement) return null;
    const w = baseImg.naturalWidth || baseImg.width || SHEET_SIZE;
    const h = baseImg.naturalHeight || baseImg.height || SHEET_SIZE;
    if (w <= 0 || h <= 0) {
      _tintCacheStats.skippedNotReady++;
      return null;
    }
    const c = document.createElement('canvas');
    if (!c || !c.getContext) return null;
    c.width = w;
    c.height = h;
    const cctx = c.getContext('2d');
    if (!cctx) return null;
    cctx.drawImage(baseImg, 0, 0);
    cctx.globalCompositeOperation = 'source-atop';
    cctx.globalAlpha = 0.60;
    cctx.fillStyle = hexTint;
    cctx.fillRect(0, 0, w, h);
    cctx.globalCompositeOperation = 'source-over';
    cctx.globalAlpha = 1.0;
    c._msReady = true;
    c._msTint = hexTint;
    c._msLayer = baseImg._msLayer || '';
    c._msIdx = baseImg._msIdx;
    c._msSrc = srcKey;
    if (_tintCache.size >= MAX_TINT_CACHE) {
      const oldestKey = _tintCache.keys().next().value;
      if (oldestKey !== undefined) {
        const old = _tintCache.get(oldestKey);
        _tintCache.delete(oldestKey);
        if (old) {
          if (old.owner && old.owner._msTints) delete old.owner._msTints[old.hex];
          if (old.canvas) {
            old.canvas.width = 0;
            old.canvas.height = 0;
          }
        }
        _tintCacheStats.evicted++;
      }
    }
    _tintCache.set(key, { canvas: c, owner: baseImg, hex: hexTint });
    if (!baseImg._msTints) baseImg._msTints = Object.create(null);
    baseImg._msTints[hexTint] = c;
    _tintCacheStats.created++;
    _tintCacheStats.size = _tintCache.size;
    return c;
  }

  function getTintCacheStats() {
    _tintCacheStats.size = _tintCache.size;
    return _tintCacheStats;
  }

  const CODEX_HAIR_MAP = {
    short: HAR_DAP1,
    slick: HAR_FLAT,
    spiky: HAR_SPK2,
    curly: HAR_FRO1,
    ponytail: HAR_PON1,
    bob: HAR_BOB1,
    long: HAR_BOB2
  };
  const CODEX_OUTFIT_MAP = {
    peasant_pants: OUT_PFPN,
    peasant_dress: OUT_PFDR,
    forester_tunic: OUT_FSTR,
    angler_pants: OUT_ANGL,
    blacksmith_apron: OUT_BKSM,
    alchemist_coat: OUT_ALCH
  };
  const CODEX_CLOAK_MAP = {
    none: CLO_NONE,
    cloak_hood: CLO_LNPL
  };
  const CODEX_FACE_MAP = {
    none: FAC_NONE,
    goggles: FAC_GOGL
  };
  const CODEX_HAT_MAP = {
    none: HAT_NONE,
    rain_hat: HAT_RNHT,
    bandana: HAT_BAND,
    pointed_hat: HAT_PNTY,
    hood: HAT_HDPL
  };

  // Trigger background load for a specific NPC's wardrobe on pageIdx (O(1) once started)
  function ensureNpcPageLoaded(npc, pageIdx) {
    if (!npc || !npc._msResolved || typeof Image === 'undefined') return;
    const p = pageIdx | 0;
    if (p < 0 || p >= PAGE_COUNT) return;
    ensureSlot(baseImgs[p], npc._msSkin, basePaths[p][npc._msSkin]);
    ensureSlot(outfitImgs[p][npc._msOutStyle], npc._msOutVar, outfitPaths[p][npc._msOutStyle][npc._msOutVar]);
    if (npc._msCloakStyle > 0) {
      if (npc._msCloakStyle === CLO_LNPL) {
        ensureSlot(botImgs[p], npc._msCloakVar, botPaths[p][npc._msCloakVar]);
      }
      ensureSlot(cloakImgs[p][npc._msCloakStyle], npc._msCloakVar, cloakPaths[p][npc._msCloakStyle][npc._msCloakVar]);
    }
    if (npc._msFacStyle > 0) {
      ensureSlot(facImgs[p][npc._msFacStyle], npc._msFacVar, facPaths[p][npc._msFacStyle][npc._msFacVar]);
    }
    if (!npc._msHairOmit) {
      ensureSlot(hairImgs[p][npc._msHairStyle], npc._msHairVar, hairPaths[p][npc._msHairStyle][npc._msHairVar]);
    }
    if (npc._msHatStyle > 0) {
      ensureSlot(hatImgs[p][npc._msHatStyle], npc._msHatVar, hatPaths[p][npc._msHatStyle][npc._msHatVar]);
    }
  }

  function getLoadStats() {
    return _stats;
  }

  // Test helper: inject mock sheet images across all 4 pages (supports opts.skipPages)
  function _injectMockSheetsForTest(factory, opts) {
    const skip = (opts && opts.skipPages) ? opts.skipPages : null;
    let count = 0;
    for (let p = 0; p < PAGE_COUNT; p++) {
      if (skip && skip.indexOf(p) >= 0) continue;
      const pt = PAGE_TAGS[p];
      for (let i = 0; i < BASE_COUNT; i++) {
        baseImgs[p][i] = factory(pt + '_0bas', i, basePaths[p][i]);
        count++;
      }
      for (let s = 0; s < OUTFIT_STYLE_COUNT; s++) {
        for (let i = 0; i < OUTFIT_COUNT; i++) {
          outfitImgs[p][s][i] = factory(pt + '_1out_' + OUTFIT_CODES[s], i, outfitPaths[p][s][i]);
          count++;
        }
      }
      for (let i = 0; i < CLOAK_COUNT; i++) {
        botImgs[p][i] = factory(pt + '_0bot_lnpl', i, botPaths[p][i]);
        cloakImgs[p][CLO_LNPL][i] = factory(pt + '_2clo_lnpl', i, cloakPaths[p][CLO_LNPL][i]);
        cloakImgs[p][CLO_MNPL][i] = factory(pt + '_2clo_mnpl', i, cloakPaths[p][CLO_MNPL][i]);
        count += 3;
      }
      for (let i = 0; i < FAC_COUNT; i++) {
        facImgs[p][FAC_GOGL][i] = factory(pt + '_3fac_gogl', i, facPaths[p][FAC_GOGL][i]);
        count++;
      }
      for (let s = 0; s < HAIR_STYLE_COUNT; s++) {
        for (let i = 0; i < HAIR_COUNT; i++) {
          hairImgs[p][s][i] = factory(pt + '_4har_' + HAIR_CODES[s], i, hairPaths[p][s][i]);
          count++;
        }
      }
      for (let s = 1; s < HAT_STYLE_COUNT; s++) {
        const cnt = HAT_COUNTS[s];
        for (let i = 0; i < cnt; i++) {
          hatImgs[p][s][i] = factory(pt + '_5hat_' + HAT_CODES[s], i, hatPaths[p][s][i]);
          count++;
        }
      }
      for (let t = 1; t < TOOL_COUNT; t++) {
        if (toolPaths[p][t]) {
          toolImgs[p][t] = factory(pt + '_6tla_' + t, 0, toolPaths[p][t]);
          count++;
        }
      }
    }
    _stats.started = true;
    _stats.loaded = count;
    _stats.failed = 0;
    return count;
  }

  function _clearSheetsForTest() {
    for (let p = 0; p < PAGE_COUNT; p++) {
      baseImgs[p].fill(null);
      for (let s = 0; s < OUTFIT_STYLE_COUNT; s++) outfitImgs[p][s].fill(null);
      botImgs[p].fill(null);
      cloakImgs[p][CLO_LNPL].fill(null);
      cloakImgs[p][CLO_MNPL].fill(null);
      facImgs[p][FAC_GOGL].fill(null);
      for (let s = 0; s < HAIR_STYLE_COUNT; s++) hairImgs[p][s].fill(null);
      for (let s = 1; s < HAT_STYLE_COUNT; s++) hatImgs[p][s].fill(null);
      toolImgs[p].fill(null);
    }
    _stats.started = false;
    _stats.loaded = 0;
    _stats.failed = 0;
    _stats.requested = 0;
  }

  // Zero-allocation stage normalizer (handles 'Elder'/'elder', 'Child'/'child', or ageDays fallback)
  function normalizeStage(stage, npc) {
    const raw = stage || (npc && typeof npc.getStage === 'function' ? npc.getStage() : (npc && npc.stage)) || '';
    if (raw === 'Elder' || raw === 'elder') return 'Elder';
    if (raw === 'Child' || raw === 'child') return 'Child';
    if (!raw && npc && typeof npc.ageDays === 'number') {
      const minElder = (Sim.CONFIG && Sim.CONFIG.ELDER_MIN_AGE) || 70;
      if (npc.ageDays >= minElder) return 'Elder';
    }
    return 'Adult';
  }

  // Deterministic zero-allocation mapper: caches integer indices directly as primitives on `npc`
  function resolveNpcSprites(npc, stage, world) {
    const lBits = (npc.lookBits >>> 0) || 0;
    const roleKey = npc.geniusRole || npc.calling || 'Villager';
    const stageKey = normalizeStage(stage, npc);
    const isRingleader = Boolean(world && world.sectorManagers && world.sectorManagers.culture === npc.id);
    const isWatchCapt = Boolean(world && world.sectorManagers && world.sectorManagers.security === npc.id);
    const isCult = npc.societyType === 'cult';
    const isSyndicate = npc.societyType === 'syndicate';
    const isExiled = Boolean(npc.isExiled);
    const isGuest = Boolean(npc.specialGuestId);
    const guestKey = npc.specialGuestId || '';
    const roleFlags =
      (isRingleader ? 1 : 0) |
      (isCult ? 2 : 0) |
      (isExiled ? 4 : 0) |
      (isGuest ? 8 : 0) |
      (isSyndicate ? 16 : 0) |
      (isWatchCapt ? 32 : 0);

    if (
      npc._msResolved === true &&
      npc._msLookKey === lBits &&
      npc._msCallKey === roleKey &&
      npc._msStageKey === stageKey &&
      npc._msRoleFlags === roleFlags &&
      npc._msGuestKey === guestKey
    ) {
      return npc;
    }

    // 0. Codex Special Guest wardrobe recipe override (when matched in Sim.CODEX_WARDROBE)
    const recipe = (guestKey && Sim.CODEX_WARDROBE) ? Sim.CODEX_WARDROBE[guestKey] : null;
    if (recipe) {
      const rawSkin = (recipe.skin !== undefined && recipe.skin !== null) ? (recipe.skin | 0) : 1;
      npc._msSkin = Math.max(0, Math.min(BASE_COUNT - 1, rawSkin));
      npc._msHairOmit = recipe.hair === 'none';
      npc._msHairStyle = npc._msHairOmit ? HAR_BOB1 : (CODEX_HAIR_MAP[recipe.hair] !== undefined ? CODEX_HAIR_MAP[recipe.hair] : HAR_DAP1);
      npc._msHairVar = 0; // v01 neutral silver-white base for crisp hairTint
      npc._msOutStyle = CODEX_OUTFIT_MAP[recipe.outfit] !== undefined ? CODEX_OUTFIT_MAP[recipe.outfit] : OUT_PFPN;
      npc._msOutVar = 0;
      npc._msCloakStyle = CODEX_CLOAK_MAP[recipe.cloak] || CLO_NONE;
      npc._msCloakVar = 0;
      npc._msFacStyle = CODEX_FACE_MAP[recipe.face] || FAC_NONE;
      npc._msFacVar = 0;
      npc._msHatStyle = CODEX_HAT_MAP[recipe.hat] || HAT_NONE;
      npc._msHatVar = 0;
      npc._msSkinTint = recipe.skinTint || null;
      npc._msHairTint = recipe.hairTint || null;
      npc._msOutfitTint = recipe.outfitTint || null;
      npc._msCloakTint = recipe.cloakTint || null;
      npc._msHatTint = recipe.hatTint || null;
      npc._msAccent = recipe.accent || null;
      npc._msLookKey = lBits;
      npc._msCallKey = roleKey;
      npc._msStageKey = stageKey;
      npc._msRoleFlags = roleFlags;
      npc._msGuestKey = guestKey;
      npc._msResolved = true;
      ensureNpcPageLoaded(npc, PAGE_P1);
      ensureNpcPageLoaded(npc, PAGE_P4);
      return npc;
    }
    npc._msHairOmit = false;
    npc._msSkinTint = null;
    npc._msHairTint = null;
    npc._msOutfitTint = null;
    npc._msCloakTint = null;
    npc._msHatTint = null;
    npc._msAccent = null;

    const h = Math.imul(((npc.id | 0) * 2654435761) ^ lBits, 2246822519) >>> 0;
    const isFemale = ((lBits >>> 21) & 1) === 1;

    // 1. Skin variant (0..9 -> v01..v10)
    const skinBucket = (lBits & 0x7) % 6;
    npc._msSkin = (h & 1) ? SKIN_PAIR_B[skinBucket] : SKIN_PAIR_A[skinBucket];

    // 2. Hair style (7 distinct styles: bob1, dap1, bob2, flat, fro1, pon1, spk2) + color (0..12)
    const hsIdx = (((lBits >>> 6) & 0xF) + ((h >>> 12) & 0x7)) & 7;
    npc._msHairStyle = isFemale ? FEMALE_HAIR_LUT[hsIdx] : MALE_HAIR_LUT[hsIdx];
    const hairCIdx = (lBits >>> 3) & 0x7;
    if (stageKey === 'Elder') {
      npc._msHairVar = (h % 5) === 0 ? 9 : 0; // 80% bright silver-white v01 / 20% iron-silver v10
    } else if (isGuest || roleKey === 'Entertainer' || roleKey === 'Alchemist') {
      npc._msHairVar = (hairCIdx + (h % 6)) % HAIR_COUNT;
    } else {
      npc._msHairVar = NATURAL_HAIR_LUT[hairCIdx];
    }

    // 3. Wardrobe: 1out, 2clo (+ paired 0bot for CLO_LNPL), 3fac, 5hat
    let outStyle = isFemale ? ((h & 3) === 0 ? OUT_PFPN : OUT_PFDR) : ((h % 20) < 3 ? OUT_ANGL : OUT_PFPN);
    let outVar = (h >>> 4) % OUTFIT_COUNT;
    let cloakStyle = CLO_NONE;
    let cloakVar = 0;
    let facStyle = FAC_NONE;
    let facVar = 0;
    let hatStyle = HAT_NONE;
    let hatVar = 0;

    if (stageKey === 'Child') {
      // Children: simple peasant outfit, no hats/goggles/cloaks
      outStyle = isFemale ? OUT_PFDR : OUT_PFPN;
      outVar = (h >>> 4) % OUTFIT_COUNT;
    } else if (isRingleader) {
      outStyle = OUT_FSTR;
      outVar = 0; // crimson showman base
      cloakStyle = CLO_LNPL;
      cloakVar = (h & 1) ? 3 : 4; // crimson cloak (v04/v05)
      hatStyle = HAT_PFHT;
      hatVar = 0; // crimson hat (v01)
    } else if (isCult) {
      outStyle = OUT_FSTR;
      outVar = (h & 1) ? 1 : 2;
      cloakStyle = CLO_LNPL;
      cloakVar = (h % 3 === 0) ? 0 : ((h & 1) ? 3 : 7); // dark charcoal / crimson / plum (v01/v04/v08)
      hatStyle = HAT_HDPL;
      hatVar = cloakVar;
    } else if (isSyndicate) {
      outStyle = OUT_FSTR;
      outVar = 2;
      cloakStyle = (h & 1) ? CLO_LNPL : CLO_MNPL;
      cloakVar = (h % 3 === 0) ? 1 : ((h & 1) ? 7 : 8); // slate / charcoal (v02/v08/v09)
      hatStyle = (h & 1) ? HAT_HDDN : HAT_HDPL;
      hatVar = cloakVar;
    } else if (isExiled) {
      outStyle = OUT_FSTR;
      outVar = 2;
      cloakStyle = CLO_LNPL;
      cloakVar = (h % 3 === 0) ? 0 : ((h & 1) ? 1 : 6); // weathered cloak (v01/v02/v07)
      hatStyle = HAT_HDPL;
      hatVar = cloakVar;
    } else if (roleKey === 'Blacksmith' || roleKey === 'Foreman') {
      outStyle = OUT_BKSM;
      outVar = (h >>> 4) % OUTFIT_COUNT;
      if (((h >>> 8) % 10) < 7) {
        hatStyle = HAT_BAND;
        hatVar = outVar;
      }
    } else if (roleKey === 'Mason') {
      outStyle = OUT_BKSM;
      outVar = (h & 1) ? 2 : 3;
      if (((h >>> 8) % 10) < 6) {
        hatStyle = (h & 2) ? HAT_BAND : HAT_PFHT;
        hatVar = (h & 1) ? 2 : 3;
      }
    } else if (roleKey === 'Alchemist') {
      outStyle = OUT_ALCH;
      outVar = (h >>> 4) % OUTFIT_COUNT;
      facStyle = FAC_GOGL;
      facVar = outVar;
      if (((h >>> 9) & 1) === 1) {
        hatStyle = HAT_PNTY;
        hatVar = (h & 1) ? 0 : 2;
      }
    } else if (roleKey === 'Healer') {
      outStyle = OUT_ALCH;
      outVar = (h % 3 === 0) ? 1 : ((h & 1) ? 3 : 4); // pale/sage/cream (v02/v04/v05)
      facStyle = FAC_NONE;
    } else if (roleKey === 'Hearth Priest') {
      outStyle = OUT_ALCH;
      outVar = (h & 1) ? 0 : 2;
      cloakStyle = CLO_MNPL;
      cloakVar = (h & 1) ? 3 : 4;
      hatStyle = HAT_PNTY;
      hatVar = (h & 1) ? 4 : 3;
    } else if (roleKey === 'Gravetender') {
      outStyle = OUT_FSTR;
      outVar = 2; // charcoal
      cloakStyle = CLO_LNPL;
      cloakVar = (h & 1) ? 0 : 7; // dark cloak (v01/v08)
      hatStyle = HAT_HDDN;
      hatVar = cloakVar;
    } else if (roleKey === 'Hunter' || roleKey === 'Scout') {
      outStyle = OUT_FSTR;
      outVar = 4; // forest green
    } else if (isWatchCapt || roleKey === 'Watch Captain' || roleKey === 'Sleuth') {
      outStyle = OUT_FSTR;
      outVar = (h & 1) ? 0 : 2;
      cloakStyle = CLO_MNPL;
      cloakVar = (h & 1) ? 0 : 2;
    } else if (roleKey === 'Watchman' || roleKey === 'Sheriff') {
      outStyle = OUT_FSTR;
      outVar = (h & 3) === 0 ? 0 : 2;
    } else if (roleKey === 'Provisioner' || roleKey === 'Peddler' || roleKey === 'Fisher' || roleKey === 'Angler') {
      outStyle = OUT_ANGL;
      outVar = (h >>> 4) % OUTFIT_COUNT;
      if (((h >>> 8) % 20) < 13) {
        hatStyle = HAT_RNHT;
        hatVar = outVar;
      }
    } else if (roleKey === 'Tavernkeep') {
      outStyle = isFemale ? OUT_PFDR : OUT_BKSM;
      outVar = (h & 1) ? 0 : 3;
    } else if (roleKey === 'Entertainer') {
      outStyle = isFemale ? OUT_PFDR : OUT_FSTR;
      outVar = (h & 1) ? 1 : 0;
      cloakStyle = CLO_MNPL;
      cloakVar = (h & 3);
    } else {
      // Commonfolk / Cultivator / Grove Tender / Villager
      if (isFemale && outStyle === OUT_PFDR && ((h >>> 8) % 10) < 4) {
        hatStyle = HAT_PFBN;
        hatVar = outVar;
      } else if (
        !isFemale &&
        outStyle === OUT_PFPN &&
        (roleKey === 'Cultivator' || roleKey === 'Grove Tender') &&
        ((h >>> 8) % 20) < 7
      ) {
        hatStyle = HAT_PFHT;
        hatVar = outVar;
      } else if (stageKey === 'Elder') {
        // Dignified retired/unspecialized Elder shoulder mantle; keep hats rare so silver hair shows clearly
        if (((h >>> 10) % 20) < 9) {
          cloakStyle = CLO_MNPL;
          cloakVar = (h % 3 === 0) ? 0 : ((h & 1) ? 1 : 6); // charcoal / slate / warm tan
        }
        if (((h >>> 8) % 10) < 2) {
          hatStyle = isFemale ? HAT_PFBN : HAT_PFHT;
          hatVar = outVar;
        }
      }
    }

    npc._msOutStyle = outStyle;
    npc._msOutVar = outVar;
    npc._msCloakStyle = cloakStyle;
    npc._msCloakVar = cloakVar;
    npc._msFacStyle = facStyle;
    npc._msFacVar = facVar;
    npc._msHatStyle = hatStyle;
    npc._msHatVar = hatVar;

    npc._msLookKey = lBits;
    npc._msCallKey = roleKey;
    npc._msStageKey = stageKey;
    npc._msRoleFlags = roleFlags;
    npc._msGuestKey = guestKey;
    npc._msResolved = true;

    // Lazily warm up this NPC's exact p1 (incl. pack hair) and p4 (sleep/downed/sit) sheets
    ensureNpcPageLoaded(npc, PAGE_P1);
    ensureNpcPageLoaded(npc, PAGE_P4);
    return npc;
  }

  // Zero-allocation hair image lookup: on p1 falls back to core bob1/dap1 if a pack style is still loading
  function getReadyHairImg(pageIdx, npc) {
    const p = pageIdx | 0;
    const hr = hairImgs[p][npc._msHairStyle][npc._msHairVar];
    if (hr && hr._msReady) return hr;
    if (p === PAGE_P1) {
      const isFem = (((npc._msLookKey >>> 21) & 1) === 1);
      const fbStyle = isFem ? HAR_BOB1 : HAR_DAP1;
      const fbSameVar = hairImgs[PAGE_P1][fbStyle][npc._msHairVar];
      if (fbSameVar && fbSameVar._msReady) return fbSameVar;
      const fbSilver = hairImgs[PAGE_P1][HAR_BOB1][0];
      if (fbSilver && fbSilver._msReady) return fbSilver;
    }
    return null;
  }

  function isNpcPageReady(npc, pageIdx) {
    if (!npc || !npc._msResolved) return false;
    const p = pageIdx | 0;
    if (p < 0 || p >= PAGE_COUNT) return false;
    const b = baseImgs[p][npc._msSkin];
    if (!b || !b._msReady) return false;
    const o = outfitImgs[p][npc._msOutStyle][npc._msOutVar];
    if (!o || !o._msReady) return false;
    if (p === PAGE_P1) {
      // Resilient p1 readiness: never collapse an Elder/villager to a procedural blob
      // just because an optional pack hair, cloak, goggles, or hat sheet is still loading.
      return npc._msHairOmit === true || getReadyHairImg(PAGE_P1, npc) !== null;
    }
    if (npc._msCloakStyle > 0) {
      if (npc._msCloakStyle === CLO_LNPL) {
        const bt = botImgs[p][npc._msCloakVar];
        if (!bt || !bt._msReady) return false;
      }
      const cl = cloakImgs[p][npc._msCloakStyle][npc._msCloakVar];
      if (!cl || !cl._msReady) return false;
    }
    if (npc._msFacStyle > 0) {
      const fc = facImgs[p][npc._msFacStyle][npc._msFacVar];
      if (!fc || !fc._msReady) return false;
    }
    if (!npc._msHairOmit) {
      const hr = hairImgs[p][npc._msHairStyle][npc._msHairVar];
      if (!hr || !hr._msReady) return false;
    }
    if (npc._msHatStyle > 0) {
      const ht = hatImgs[p][npc._msHatStyle][npc._msHatVar];
      if (!ht || !ht._msReady) return false;
    }
    return true;
  }

  function isNpcReady(npc) {
    return isNpcPageReady(npc, PAGE_P1);
  }

  // Exact Mana Seed layer order: (optional 6tla behind) -> 0bot -> 0bas -> 1out -> 2clo -> 3fac -> 4har -> 5hat -> 6tla
  function drawNpcPageFrame(ctx, npc, pageIdx, row, col, cx, footY, scale, omitHat, toolId, toolBehind) {
    const p = pageIdx | 0;
    const sx = col * CELL_SIZE;
    const sy = row * CELL_SIZE;
    const dw = CELL_SIZE * scale;
    const dh = CELL_SIZE * scale;
    const dx = Math.round(cx - FULL_CENTER_X * scale);
    const dy = Math.round(footY - FULL_FEET_Y * scale);
    const tImg = (toolId > 0 && toolImgs[p] && toolImgs[p][toolId] && toolImgs[p][toolId]._msReady)
      ? toolImgs[p][toolId]
      : null;

    if (toolBehind && tImg) {
      ctx.drawImage(tImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    }
    if (npc._msCloakStyle === CLO_LNPL) {
      const bt = botImgs[p][npc._msCloakVar];
      if (bt && bt._msReady) {
        const btDraw = npc._msCloakTint ? (getTintedSheet(bt, npc._msCloakTint) || bt) : bt;
        ctx.drawImage(btDraw, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
      }
    }
    const bImg = baseImgs[p][npc._msSkin];
    ctx.drawImage(npc._msSkinTint ? (getTintedSheet(bImg, npc._msSkinTint) || bImg) : bImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    const oImg = outfitImgs[p][npc._msOutStyle][npc._msOutVar];
    ctx.drawImage(npc._msOutfitTint ? (getTintedSheet(oImg, npc._msOutfitTint) || oImg) : oImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    if (npc._msCloakStyle > 0) {
      const cl = cloakImgs[p][npc._msCloakStyle][npc._msCloakVar];
      if (cl && cl._msReady) {
        const clDraw = npc._msCloakTint ? (getTintedSheet(cl, npc._msCloakTint) || cl) : cl;
        ctx.drawImage(clDraw, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
      }
    }
    if (npc._msFacStyle > 0) {
      const fc = facImgs[p][npc._msFacStyle][npc._msFacVar];
      if (fc && fc._msReady) ctx.drawImage(fc, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    }
    const ht = (!omitHat && npc._msHatStyle > 0) ? hatImgs[p][npc._msHatStyle][npc._msHatVar] : null;
    const hatReady = Boolean(ht && ht._msReady);
    const hideHairForHood = hatReady && npc._msHatStyle === HAT_HDPL;
    if (!npc._msHairOmit && !hideHairForHood) {
      const hr = getReadyHairImg(p, npc);
      if (hr) {
        const hrDraw = npc._msHairTint ? (getTintedSheet(hr, npc._msHairTint) || hr) : hr;
        ctx.drawImage(hrDraw, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
      }
    }
    if (hatReady) {
      const htDraw = npc._msHatTint ? (getTintedSheet(ht, npc._msHatTint) || ht) : ht;
      ctx.drawImage(htDraw, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    }
    if (!toolBehind && tImg) {
      ctx.drawImage(tImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    }
  }

  // Draws any page (p1..p4 or combat pBOW/pPOL/pONE), falling back cleanly to p1 idle/walk if requested page is still loading
  function drawNpcPageSprite(ctx, npc, pageIdx, row, col, cx, footY, scale, dir, walkFrame, omitHat, toolId, toolBehind, offhandId) {
    let p = pageIdx | 0;
    let r = row | 0;
    let c = col | 0;
    let t = toolId | 0;
    if (p >= COMBAT_PAGE_START) {
      const off = offhandId | 0;
      ensureNpcCombatPageLoaded(npc, p, t, off);
      if (isNpcCombatPageReady(npc, p, t, off)) {
        drawNpcCombatFrame(ctx, npc, p, r, c, cx, footY, scale, t, off);
        return;
      }
      const d = dir & 3;
      p = PAGE_P1;
      r = walkFrame >= 0 ? (4 + d) : d;
      c = walkFrame >= 0 ? (walkFrame % WALK_FRAMES) : 0;
      t = TOOL_NONE;
    } else if (p !== PAGE_P1) {
      ensureNpcPageLoaded(npc, p);
      if (!isNpcPageReady(npc, p)) {
        const d = dir & 3;
        p = PAGE_P1;
        r = walkFrame >= 0 ? (4 + d) : d;
        c = walkFrame >= 0 ? (walkFrame % WALK_FRAMES) : 0;
        t = TOOL_NONE;
      }
    }
    drawNpcPageFrame(ctx, npc, p, r, c, cx, footY, scale, Boolean(omitHat), t, Boolean(toolBehind));
  }

  // Classic p1 convenience wrapper: walkFrame -1 for standing idle (rows 0..3, col 0), 0..5 for walk (rows 4..7)
  function drawNpcSprite(ctx, npc, cx, footY, scale, dir, walkFrame) {
    const d = dir & 3;
    const row = walkFrame >= 0 ? (4 + d) : d;
    const col = walkFrame >= 0 ? (walkFrame % WALK_FRAMES) : 0;
    drawNpcPageFrame(ctx, npc, PAGE_P1, row, col, cx, footY, scale, false, TOOL_NONE, false);
  }

  // Real char_a_p4 sleeping / downed pose (ZERO ctx.rotate when p4 is ready!).
  // Falls back to rotated 90deg p1 stack ONLY while p4 is still loading.
  function drawNpcProneSprite(ctx, npc, cx, cy, scale, omitHat, dimmed, poseKind, bedOrient) {
    const kind = poseKind || (omitHat ? 'sleep' : 'downed');
    const rel = scale / ADULT_SCALE;

    // Subtle dark elliptical contact shadow underneath the lying body
    ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2.5, 8.2 * rel, 3.0 * rel, 0, 0, Math.PI * 2);
    ctx.fill();

    ensureNpcPageLoaded(npc, PAGE_P4);
    const prevSmooth = ctx.imageSmoothingEnabled;

    if (isNpcPageReady(npc, PAGE_P4)) {
      let row = 4;
      let col = 4;
      let footY = cy + 3.5 * rel;
      let dropHat = Boolean(omitHat);
      if (kind === 'sleep') {
        col = 7;
        dropHat = true;
        footY = cy + 6.5 * rel;
        if (bedOrient === 'E') row = 6;
        else if (bedOrient === 'W') row = 7;
        else if (bedOrient === 'N' || bedOrient === 'S') row = 4;
        else {
          const m = (npc.id | 0) % 3;
          row = m === 0 ? 4 : (m === 1 ? 6 : 7);
        }
      }
      ctx.save();
      if (dimmed) ctx.globalAlpha *= 0.72;
      if (prevSmooth) ctx.imageSmoothingEnabled = false;
      drawNpcPageFrame(ctx, npc, PAGE_P4, row, col, cx, footY, scale, dropHat, TOOL_NONE, false);
      ctx.restore();
      if (prevSmooth) ctx.imageSmoothingEnabled = true;
      return;
    }

    // Fallback: rotated 90deg p1 layer stack while p4 finishes loading
    const sx = 0;
    const sy = 0;
    const dw = CELL_SIZE * scale;
    const dh = CELL_SIZE * scale;
    const dx = Math.round(-FULL_CENTER_X * scale);
    const dy = Math.round(-(CROP_Y + PRONE_CENTER_Y_IN_CROP) * scale);
    const dropHat = Boolean(omitHat);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI * 0.5);
    if (dimmed) ctx.globalAlpha *= 0.72;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    if (npc._msCloakStyle === CLO_LNPL) {
      const bt = botImgs[PAGE_P1][npc._msCloakVar];
      if (bt && bt._msReady) {
        ctx.drawImage(npc._msCloakTint ? (getTintedSheet(bt, npc._msCloakTint) || bt) : bt, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
      }
    }
    const bpImg = baseImgs[PAGE_P1][npc._msSkin];
    ctx.drawImage(npc._msSkinTint ? (getTintedSheet(bpImg, npc._msSkinTint) || bpImg) : bpImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    const opImg = outfitImgs[PAGE_P1][npc._msOutStyle][npc._msOutVar];
    ctx.drawImage(npc._msOutfitTint ? (getTintedSheet(opImg, npc._msOutfitTint) || opImg) : opImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    if (npc._msCloakStyle > 0) {
      const cl = cloakImgs[PAGE_P1][npc._msCloakStyle][npc._msCloakVar];
      if (cl && cl._msReady) {
        ctx.drawImage(npc._msCloakTint ? (getTintedSheet(cl, npc._msCloakTint) || cl) : cl, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
      }
    }
    if (npc._msFacStyle > 0) {
      const fc = facImgs[PAGE_P1][npc._msFacStyle][npc._msFacVar];
      if (fc && fc._msReady) ctx.drawImage(fc, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    }
    const ht = (!dropHat && npc._msHatStyle > 0) ? hatImgs[PAGE_P1][npc._msHatStyle][npc._msHatVar] : null;
    const hatReady = Boolean(ht && ht._msReady);
    const hideHairForHood = hatReady && npc._msHatStyle === HAT_HDPL;
    if (!npc._msHairOmit && !hideHairForHood) {
      const hr = getReadyHairImg(PAGE_P1, npc);
      if (hr) {
        ctx.drawImage(npc._msHairTint ? (getTintedSheet(hr, npc._msHairTint) || hr) : hr, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
      }
    }
    if (hatReady) {
      ctx.drawImage(npc._msHatTint ? (getTintedSheet(ht, npc._msHatTint) || ht) : ht, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    }
    ctx.restore();
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
  }

  const PORTRAIT_SRC_X = 16;
  const PORTRAIT_SRC_Y = 10;
  const PORTRAIT_SRC_W = 32;
  const PORTRAIT_SRC_H = 36;

  // Tightly cropped char_a_p1 idle-down layered portrait for Inspector, Valley Gate & Stage nameplates
  function drawNpcPortrait(ctx, npc, x, y, size, world) {
    if (!npc || !ctx || size <= 0) return false;
    const stage = normalizeStage(null, npc);
    resolveNpcSprites(npc, stage, world || null);
    if (!isNpcReady(npc)) return false;

    const p = PAGE_P1;
    const scale = Math.min(size / 34, size / 38);
    const dw = PORTRAIT_SRC_W * scale;
    const dh = PORTRAIT_SRC_H * scale;
    const dx = Math.round(x + (size - dw) * 0.5);
    const dy = Math.round(y + (size - dh) * 0.5 + size * 0.03);
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;

    if (npc._msCloakStyle === CLO_LNPL) {
      const bt = botImgs[p][npc._msCloakVar];
      if (bt && bt._msReady) {
        ctx.drawImage(npc._msCloakTint ? (getTintedSheet(bt, npc._msCloakTint) || bt) : bt, PORTRAIT_SRC_X, PORTRAIT_SRC_Y, PORTRAIT_SRC_W, PORTRAIT_SRC_H, dx, dy, dw, dh);
      }
    }
    const bpImg = baseImgs[p][npc._msSkin];
    ctx.drawImage(npc._msSkinTint ? (getTintedSheet(bpImg, npc._msSkinTint) || bpImg) : bpImg, PORTRAIT_SRC_X, PORTRAIT_SRC_Y, PORTRAIT_SRC_W, PORTRAIT_SRC_H, dx, dy, dw, dh);
    const opImg = outfitImgs[p][npc._msOutStyle][npc._msOutVar];
    ctx.drawImage(npc._msOutfitTint ? (getTintedSheet(opImg, npc._msOutfitTint) || opImg) : opImg, PORTRAIT_SRC_X, PORTRAIT_SRC_Y, PORTRAIT_SRC_W, PORTRAIT_SRC_H, dx, dy, dw, dh);
    if (npc._msCloakStyle > 0) {
      const cl = cloakImgs[p][npc._msCloakStyle][npc._msCloakVar];
      if (cl && cl._msReady) {
        ctx.drawImage(npc._msCloakTint ? (getTintedSheet(cl, npc._msCloakTint) || cl) : cl, PORTRAIT_SRC_X, PORTRAIT_SRC_Y, PORTRAIT_SRC_W, PORTRAIT_SRC_H, dx, dy, dw, dh);
      }
    }
    if (npc._msFacStyle > 0) {
      const fc = facImgs[p][npc._msFacStyle][npc._msFacVar];
      if (fc && fc._msReady) ctx.drawImage(fc, PORTRAIT_SRC_X, PORTRAIT_SRC_Y, PORTRAIT_SRC_W, PORTRAIT_SRC_H, dx, dy, dw, dh);
    }
    const ht = npc._msHatStyle > 0 ? hatImgs[p][npc._msHatStyle][npc._msHatVar] : null;
    const hatReady = Boolean(ht && ht._msReady);
    if (!npc._msHairOmit && !(hatReady && npc._msHatStyle === HAT_HDPL)) {
      const hr = getReadyHairImg(p, npc);
      if (hr) {
        ctx.drawImage(npc._msHairTint ? (getTintedSheet(hr, npc._msHairTint) || hr) : hr, PORTRAIT_SRC_X, PORTRAIT_SRC_Y, PORTRAIT_SRC_W, PORTRAIT_SRC_H, dx, dy, dw, dh);
      }
    }
    if (hatReady) {
      ctx.drawImage(npc._msHatTint ? (getTintedSheet(ht, npc._msHatTint) || ht) : ht, PORTRAIT_SRC_X, PORTRAIT_SRC_Y, PORTRAIT_SRC_W, PORTRAIT_SRC_H, dx, dy, dw, dh);
    }
    if (npc._msAccent && Sim.drawCodexAccent) {
      ctx.save();
      ctx.translate(x + size * 0.5, y + size * 0.54);
      const asc = (size / 60) * 1.95;
      ctx.scale(asc, asc);
      Sim.drawCodexAccent(ctx, npc._msAccent, 0, 0, 0, 0);
      ctx.restore();
    }

    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  /* --------------------------------------------------------------------------
   * Mana Seed Combat & Weapon Pages (`pBOW1..3`, `pPOL1..3`, `pONE1..3`)
   * -------------------------------------------------------------------------- */
  const COMBAT_CORE_BASE = FULL_BASE_DIR + 'Character Base Core Files (body only, all animations)/';
  const PACK_BOW = COMBAT_CORE_BASE + '20.08b - Bow Combat 3.2/';
  const PACK_POL = COMBAT_CORE_BASE + '20.10a - Spear Combat 3.3/';
  const PACK_ONE = COMBAT_CORE_BASE + '21.07b - Sword & Shield Combat 2.3a/';
  const PACK_PFPN_COMBAT = COMBAT_ADDONS + '20.01c - Peasant Farmer Pants & Hat 2.2 (optional, combat animations)/';
  const PACK_FSTR_COMBAT = COMBAT_ADDONS + '21.10a - Forester Pointed Hat & Tunic 2.2 (optional, combat animations)/';

  const PAGE_PBOW1 = 4, PAGE_PBOW2 = 5, PAGE_PBOW3 = 6;
  const PAGE_PPOL1 = 7, PAGE_PPOL2 = 8, PAGE_PPOL3 = 9;
  const PAGE_PONE1 = 10, PAGE_PONE2 = 11, PAGE_PONE3 = 12;
  const COMBAT_PAGE_START = 4;
  const COMBAT_PAGE_COUNT = 9;
  const COMBAT_PAGE_TAGS = ['pBOW1', 'pBOW2', 'pBOW3', 'pPOL1', 'pPOL2', 'pPOL3', 'pONE1', 'pONE2', 'pONE3'];
  const COMBAT_PAGE_PACKS = [PACK_BOW, PACK_BOW, PACK_BOW, PACK_POL, PACK_POL, PACK_POL, PACK_ONE, PACK_ONE, PACK_ONE];

  // Weapon (6tla) IDs
  const CWEAP_NONE = 0;
  const CWEAP_BO01 = 1, CWEAP_BO02 = 2, CWEAP_BO03 = 3;
  const CWEAP_SP01 = 4, CWEAP_SP02 = 5, CWEAP_HB01 = 6;
  const CWEAP_SW01 = 7, CWEAP_AX01 = 8, CWEAP_MC01 = 9;
  const CWEAP_COUNT = 10;
  const CWEAP_CODES = [null, 'bo01', 'bo02', 'bo03', 'sp01', 'sp02', 'hb01', 'sw01', 'ax01', 'mc01'];

  // Offhand (7tlb) IDs
  const COFF_NONE = 0;
  const COFF_QV01 = 1;
  const COFF_SH01 = 2, COFF_SH02 = 3, COFF_SH03 = 4;
  const COFF_COUNT = 5;
  const COFF_CODES = [null, 'qv01', 'sh01', 'sh02', 'sh03'];

  const COMBAT_OUT_PACKS = [PACK_FSTR_COMBAT, PACK_PFPN_COMBAT];
  const COMBAT_OUT_CODES = ['fstr', 'pfpn'];
  const COMBAT_HAIR_CODES = ['bob1', 'dap1'];
  const COMBAT_HAT_PACKS = [null, PACK_PFPN_COMBAT, PACK_FSTR_COMBAT];
  const COMBAT_HAT_CODES = [null, 'pfht', 'pnty'];

  const COMBAT_MANIFEST = [];
  const combatBasePaths = new Array(COMBAT_PAGE_COUNT);
  const combatOutPaths = new Array(COMBAT_PAGE_COUNT);
  const combatHairPaths = new Array(COMBAT_PAGE_COUNT);
  const combatHatPaths = new Array(COMBAT_PAGE_COUNT);
  const combatWeapPaths = new Array(COMBAT_PAGE_COUNT);
  const combatOffPaths = new Array(COMBAT_PAGE_COUNT);

  const combatBaseImgs = new Array(COMBAT_PAGE_COUNT);
  const combatOutImgs = new Array(COMBAT_PAGE_COUNT);
  const combatHairImgs = new Array(COMBAT_PAGE_COUNT);
  const combatHatImgs = new Array(COMBAT_PAGE_COUNT);
  const combatWeapImgs = new Array(COMBAT_PAGE_COUNT);
  const combatOffImgs = new Array(COMBAT_PAGE_COUNT);

  for (let ci = 0; ci < COMBAT_PAGE_COUNT; ci++) {
    const pt = COMBAT_PAGE_TAGS[ci];
    const dirTag = 'char_a_' + pt + '/';
    const basePack = COMBAT_PAGE_PACKS[ci];

    // 0bas_humn v01..v10
    combatBasePaths[ci] = new Array(BASE_COUNT);
    combatBaseImgs[ci] = new Array(BASE_COUNT).fill(null);
    for (let i = 0; i < BASE_COUNT; i++) {
      const s = basePack + dirTag + 'char_a_' + pt + '_0bas_humn_v' + pad2(i + 1) + '.png';
      combatBasePaths[ci][i] = s;
      COMBAT_MANIFEST.push(s);
    }

    // 1out (0=fstr, 1=pfpn) x 5 variants
    combatOutPaths[ci] = [new Array(OUTFIT_COUNT), new Array(OUTFIT_COUNT)];
    combatOutImgs[ci] = [new Array(OUTFIT_COUNT).fill(null), new Array(OUTFIT_COUNT).fill(null)];
    for (let os = 0; os < 2; os++) {
      for (let i = 0; i < OUTFIT_COUNT; i++) {
        const s = COMBAT_OUT_PACKS[os] + dirTag + '1out/char_a_' + pt + '_1out_' + COMBAT_OUT_CODES[os] + '_v' + pad2(i + 1) + '.png';
        combatOutPaths[ci][os][i] = s;
        COMBAT_MANIFEST.push(s);
      }
    }

    // 4har (0=bob1, 1=dap1) x 13 variants
    combatHairPaths[ci] = [new Array(HAIR_COUNT), new Array(HAIR_COUNT)];
    combatHairImgs[ci] = [new Array(HAIR_COUNT).fill(null), new Array(HAIR_COUNT).fill(null)];
    for (let hs = 0; hs < 2; hs++) {
      for (let i = 0; i < HAIR_COUNT; i++) {
        const s = basePack + dirTag + '4har/char_a_' + pt + '_4har_' + COMBAT_HAIR_CODES[hs] + '_v' + pad2(i + 1) + '.png';
        combatHairPaths[ci][hs][i] = s;
        COMBAT_MANIFEST.push(s);
      }
    }

    // 5hat (0=none, 1=pfht, 2=pnty) x 5 variants
    combatHatPaths[ci] = [null, new Array(HAT_COUNT), new Array(HAT_COUNT)];
    combatHatImgs[ci] = [null, new Array(HAT_COUNT).fill(null), new Array(HAT_COUNT).fill(null)];
    for (let hts = 1; hts <= 2; hts++) {
      for (let i = 0; i < HAT_COUNT; i++) {
        const s = COMBAT_HAT_PACKS[hts] + dirTag + '5hat/char_a_' + pt + '_5hat_' + COMBAT_HAT_CODES[hts] + '_v' + pad2(i + 1) + '.png';
        combatHatPaths[ci][hts][i] = s;
        COMBAT_MANIFEST.push(s);
      }
    }

    // 6tla weapons (v01) scoped strictly to matching page family
    combatWeapPaths[ci] = new Array(CWEAP_COUNT).fill(null);
    combatWeapImgs[ci] = new Array(CWEAP_COUNT).fill(null);
    const wStart = ci < 3 ? CWEAP_BO01 : (ci < 6 ? CWEAP_SP01 : CWEAP_SW01);
    for (let wi = wStart; wi < wStart + 3; wi++) {
      const s = basePack + dirTag + '6tla/char_a_' + pt + '_6tla_' + CWEAP_CODES[wi] + '_v01.png';
      combatWeapPaths[ci][wi] = s;
      COMBAT_MANIFEST.push(s);
    }

    // 7tlb offhands (v01): qv01 on pBOW, sh01..sh03 on pONE, none on pPOL
    combatOffPaths[ci] = new Array(COFF_COUNT).fill(null);
    combatOffImgs[ci] = new Array(COFF_COUNT).fill(null);
    if (ci < 3) {
      const s = basePack + dirTag + '7tlb/char_a_' + pt + '_7tlb_' + COFF_CODES[COFF_QV01] + '_v01.png';
      combatOffPaths[ci][COFF_QV01] = s;
      COMBAT_MANIFEST.push(s);
    } else if (ci >= 6) {
      for (let oi = COFF_SH01; oi <= COFF_SH03; oi++) {
        const s = basePack + dirTag + '7tlb/char_a_' + pt + '_7tlb_' + COFF_CODES[oi] + '_v01.png';
        combatOffPaths[ci][oi] = s;
        COMBAT_MANIFEST.push(s);
      }
    }
  }

  const _combatStats = { total: COMBAT_MANIFEST.length, loaded: 0, failed: 0, requested: 0 };

  function loadCombatSheet(src) {
    const img = new Image();
    img._msReady = false;
    img._msFailed = false;
    img._msSrc = src;
    _combatStats.requested++;
    img.onload = function () {
      if ((img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0) {
        img._msReady = true;
        _combatStats.loaded++;
      } else {
        img._msFailed = true;
        _combatStats.failed++;
      }
    };
    img.onerror = function () {
      img._msFailed = true;
      _combatStats.failed++;
    };
    img.src = src;
    return img;
  }

  function ensureCombatSlot(arr, idx, pathStr) {
    if (!arr || arr[idx] || !pathStr || typeof Image === 'undefined') return;
    arr[idx] = loadCombatSheet(pathStr);
  }

  function mapCombatOutStyle(outStyle) {
    return (outStyle === OUT_PFPN || outStyle === OUT_PFDR) ? 1 : 0;
  }

  function mapCombatHairStyle(hairStyle) {
    return (hairStyle === HAR_BOB1 || hairStyle === HAR_BOB2 || hairStyle === HAR_PON1 || hairStyle === HAR_FRO1) ? 0 : 1;
  }

  function mapCombatHatStyle(hatStyle) {
    if (hatStyle === HAT_PFHT || hatStyle === HAT_PFBN || hatStyle === HAT_RNHT) return 1;
    if (hatStyle === HAT_PNTY) return 2;
    return 0;
  }

  // Returns true only when this NPC's exact outfit/hat/cloak/face exist natively on pBOW/pPOL/pONE sheets
  function hasNativeCombatWardrobe(npc) {
    if (!npc || !npc._msResolved) return false;
    if (npc._msOutStyle !== OUT_FSTR && npc._msOutStyle !== OUT_PFPN) return false;
    if (npc._msCloakStyle !== CLO_NONE) return false;
    if (npc._msFacStyle !== FAC_NONE) return false;
    if (npc._msHatStyle !== HAT_NONE && npc._msHatStyle !== HAT_PFHT && npc._msHatStyle !== HAT_PNTY) return false;
    return true;
  }

  function ensureNpcCombatPageLoaded(npc, pageIdx, weapId, offId) {
    if (!npc || !npc._msResolved) return;
    const ci = (pageIdx | 0) - COMBAT_PAGE_START;
    if (ci < 0 || ci >= COMBAT_PAGE_COUNT) return;
    if (typeof Image === 'undefined') return;
    ensureCombatSlot(combatBaseImgs[ci], npc._msSkin, combatBasePaths[ci][npc._msSkin]);
    const os = mapCombatOutStyle(npc._msOutStyle);
    const ov = npc._msOutVar % OUTFIT_COUNT;
    ensureCombatSlot(combatOutImgs[ci][os], ov, combatOutPaths[ci][os][ov]);
    if (!npc._msHairOmit) {
      const hs = mapCombatHairStyle(npc._msHairStyle);
      const hv = npc._msHairVar % HAIR_COUNT;
      ensureCombatSlot(combatHairImgs[ci][hs], hv, combatHairPaths[ci][hs][hv]);
    }
    const hts = mapCombatHatStyle(npc._msHatStyle);
    if (hts > 0) {
      const htv = npc._msHatVar % HAT_COUNT;
      ensureCombatSlot(combatHatImgs[ci][hts], htv, combatHatPaths[ci][hts][htv]);
    }
    if (weapId > 0 && weapId < CWEAP_COUNT && combatWeapPaths[ci][weapId]) {
      ensureCombatSlot(combatWeapImgs[ci], weapId, combatWeapPaths[ci][weapId]);
    }
    if (offId > 0 && offId < COFF_COUNT && combatOffPaths[ci][offId]) {
      ensureCombatSlot(combatOffImgs[ci], offId, combatOffPaths[ci][offId]);
    }
  }

  function isNpcCombatPageReady(npc, pageIdx, weapId, offId) {
    if (!npc || !npc._msResolved) return false;
    const ci = (pageIdx | 0) - COMBAT_PAGE_START;
    if (ci < 0 || ci >= COMBAT_PAGE_COUNT) return false;
    const b = combatBaseImgs[ci][npc._msSkin];
    if (!b || !b._msReady) return false;
    const os = mapCombatOutStyle(npc._msOutStyle);
    const ov = npc._msOutVar % OUTFIT_COUNT;
    const o = combatOutImgs[ci][os][ov];
    if (!o || !o._msReady) return false;
    if (!npc._msHairOmit) {
      const hs = mapCombatHairStyle(npc._msHairStyle);
      const hv = npc._msHairVar % HAIR_COUNT;
      const hr = combatHairImgs[ci][hs][hv];
      if (!hr || !hr._msReady) return false;
    }
    const hts = mapCombatHatStyle(npc._msHatStyle);
    if (hts > 0) {
      const htv = npc._msHatVar % HAT_COUNT;
      const ht = combatHatImgs[ci][hts][htv];
      if (!ht || !ht._msReady) return false;
    }
    if (weapId > 0 && weapId < CWEAP_COUNT && combatWeapPaths[ci][weapId]) {
      const w = combatWeapImgs[ci][weapId];
      if (!w || !w._msReady) return false;
    }
    if (offId > 0 && offId < COFF_COUNT && combatOffPaths[ci][offId]) {
      const oh = combatOffImgs[ci][offId];
      if (!oh || !oh._msReady) return false;
    }
    return true;
  }

  // Exact layer-order tables verified against Mana Seed combat guides (zero allocation)
  function getCombatWeaponFront(ci, row, col) {
    if (ci === 0) return (row & 3) !== 1; // pBOW1
    if (ci === 1) return (row & 3) === 0; // pBOW2
    if (ci === 2) {                       // pBOW3
      const d = row & 3;
      return (d === 0) || ((d === 2 || d === 3) && col >= 1);
    }
    if (ci === 3 || ci === 4) return (row & 3) !== 1; // pPOL1, pPOL2
    if (ci === 5) {                                   // pPOL3
      if (row < 4) return (row === 1 && col === 0) || ((row === 2 || row === 3) && col >= 2);
      const d = row - 4;
      return (d !== 1) || (col === 0 || col === 3);
    }
    if (ci === 6 || ci === 7) return (row & 3) !== 1; // pONE1, pONE2
    // pONE3
    if (row < 4) return ((row === 2 || row === 3) && col === 1);
    const d = row - 4;
    if (col < 4) return (d !== 1 && col <= 1);
    return (d === 2 || d === 3);
  }

  function getCombatOffhandFront(ci, row, col) {
    if (ci < 3) return (row & 3) === 1;               // pBOW quiver: front only when facing UP
    if (ci === 6 || ci === 7) return (row & 3) === 0; // pONE1, pONE2 shield
    if (ci === 8) {                                   // pONE3 shield
      if (row < 4) return (row === 0 && col >= 6) || (row === 1 && col >= 2 && col <= 5);
      const d = row - 4;
      if (col < 4) return (d === 0 && col === 0) || (d === 1 && col >= 2);
      return (d === 0 && col <= 5) || (d === 1 && col >= 5) || ((d === 2 || d === 3) && col !== 5);
    }
    return false;
  }

  function drawNpcCombatFrame(ctx, npc, pageIdx, row, col, cx, footY, scale, weapId, offId) {
    const ci = (pageIdx | 0) - COMBAT_PAGE_START;
    if (ci < 0 || ci >= COMBAT_PAGE_COUNT) return;
    const sx = (col | 0) * CELL_SIZE;
    const sy = (row | 0) * CELL_SIZE;
    const dw = CELL_SIZE * scale;
    const dh = CELL_SIZE * scale;
    const dx = Math.round(cx - FULL_CENTER_X * scale);
    const dy = Math.round(footY - FULL_FEET_Y * scale);

    const wImg = (weapId > 0 && weapId < CWEAP_COUNT) ? combatWeapImgs[ci][weapId] : null;
    const hasW = Boolean(wImg && wImg._msReady);
    const oHandImg = (offId > 0 && offId < COFF_COUNT) ? combatOffImgs[ci][offId] : null;
    const hasO = Boolean(oHandImg && oHandImg._msReady);
    const wFront = hasW && getCombatWeaponFront(ci, row, col);
    const oFront = hasO && getCombatOffhandFront(ci, row, col);

    // 1. Behind-body equipment (offhand beneath weapon on UP/back-side poses)
    if (hasO && !oFront) ctx.drawImage(oHandImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    if (hasW && !wFront) ctx.drawImage(wImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);

    // 2. Body, fallback outfit, hair & hat (preserving all tints via Skia-safe source-atop cache)
    const bImg = combatBaseImgs[ci][npc._msSkin];
    if (bImg && bImg._msReady) {
      ctx.drawImage(npc._msSkinTint ? (getTintedSheet(bImg, npc._msSkinTint) || bImg) : bImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    }
    const os = mapCombatOutStyle(npc._msOutStyle);
    const ov = npc._msOutVar % OUTFIT_COUNT;
    const outImg = combatOutImgs[ci][os][ov];
    if (outImg && outImg._msReady) {
      ctx.drawImage(npc._msOutfitTint ? (getTintedSheet(outImg, npc._msOutfitTint) || outImg) : outImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    }
    if (!npc._msHairOmit) {
      const hs = mapCombatHairStyle(npc._msHairStyle);
      const hv = npc._msHairVar % HAIR_COUNT;
      const hr = combatHairImgs[ci][hs][hv];
      if (hr && hr._msReady) {
        ctx.drawImage(npc._msHairTint ? (getTintedSheet(hr, npc._msHairTint) || hr) : hr, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
      }
    }
    const hts = mapCombatHatStyle(npc._msHatStyle);
    if (hts > 0) {
      const htv = npc._msHatVar % HAT_COUNT;
      const ht = combatHatImgs[ci][hts][htv];
      if (ht && ht._msReady) {
        ctx.drawImage(npc._msHatTint ? (getTintedSheet(ht, npc._msHatTint) || ht) : ht, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
      }
    }

    // 3. Front-of-body equipment
    if (hasW && wFront) ctx.drawImage(wImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
    if (hasO && oFront) ctx.drawImage(oHandImg, sx, sy, CELL_SIZE, CELL_SIZE, dx, dy, dw, dh);
  }

  function getCombatLoadStats() {
    return _combatStats;
  }

  function _injectMockCombatSheetsForTest(factory) {
    let count = 0;
    for (let ci = 0; ci < COMBAT_PAGE_COUNT; ci++) {
      const pt = COMBAT_PAGE_TAGS[ci];
      for (let i = 0; i < BASE_COUNT; i++) {
        combatBaseImgs[ci][i] = factory(pt + '_0bas', i, combatBasePaths[ci][i]);
        count++;
      }
      for (let os = 0; os < 2; os++) {
        for (let i = 0; i < OUTFIT_COUNT; i++) {
          combatOutImgs[ci][os][i] = factory(pt + '_1out_' + COMBAT_OUT_CODES[os], i, combatOutPaths[ci][os][i]);
          count++;
        }
      }
      for (let hs = 0; hs < 2; hs++) {
        for (let i = 0; i < HAIR_COUNT; i++) {
          combatHairImgs[ci][hs][i] = factory(pt + '_4har_' + COMBAT_HAIR_CODES[hs], i, combatHairPaths[ci][hs][i]);
          count++;
        }
      }
      for (let hts = 1; hts <= 2; hts++) {
        for (let i = 0; i < HAT_COUNT; i++) {
          combatHatImgs[ci][hts][i] = factory(pt + '_5hat_' + COMBAT_HAT_CODES[hts], i, combatHatPaths[ci][hts][i]);
          count++;
        }
      }
      for (let wi = 1; wi < CWEAP_COUNT; wi++) {
        if (combatWeapPaths[ci][wi]) {
          combatWeapImgs[ci][wi] = factory(pt + '_6tla_' + CWEAP_CODES[wi], wi, combatWeapPaths[ci][wi]);
          count++;
        }
      }
      for (let oi = 1; oi < COFF_COUNT; oi++) {
        if (combatOffPaths[ci][oi]) {
          combatOffImgs[ci][oi] = factory(pt + '_7tlb_' + COFF_CODES[oi], oi, combatOffPaths[ci][oi]);
          count++;
        }
      }
    }
    _combatStats.loaded = count;
    _combatStats.failed = 0;
    _combatStats.requested = count;
    return count;
  }

  function _clearCombatSheetsForTest() {
    for (let ci = 0; ci < COMBAT_PAGE_COUNT; ci++) {
      combatBaseImgs[ci].fill(null);
      combatOutImgs[ci][0].fill(null);
      combatOutImgs[ci][1].fill(null);
      combatHairImgs[ci][0].fill(null);
      combatHairImgs[ci][1].fill(null);
      combatHatImgs[ci][1].fill(null);
      combatHatImgs[ci][2].fill(null);
      combatWeapImgs[ci].fill(null);
      combatOffImgs[ci].fill(null);
    }
    _combatStats.loaded = 0;
    _combatStats.failed = 0;
    _combatStats.requested = 0;
  }

  Sim.Sprites = {
    BASE_DIR: FULL_BASE_DIR,
    BASE_CORE,
    COMBAT_ADDONS,
    NONCOMBAT_ADDONS,
    PAGE_P1,
    PAGE_P2,
    PAGE_P3,
    PAGE_P4,
    PAGE_COUNT,
    SHEET_SIZE,
    CELL_SIZE,
    DIR_DOWN,
    DIR_UP,
    DIR_RIGHT,
    DIR_LEFT,
    WALK_FRAMES,
    CROP_X,
    CROP_Y,
    CROP_W,
    CROP_H,
    FEET_Y,
    FEET_IN_CROP,
    CENTER_IN_CROP,
    BODY_PX_H,
    PRONE_CENTER_Y_IN_CROP,
    FULL_CENTER_X,
    FULL_FEET_Y,
    ADULT_SCALE,
    ELDER_SCALE,
    CHILD_SCALE,
    BASE_COUNT,
    OUTFIT_COUNT,
    CLOAK_COUNT,
    FAC_COUNT,
    HAIR_COUNT,
    HAT_COUNT,
    HOOD_COUNT,
    OUTFIT_STYLE_COUNT,
    OUT_FSTR,
    OUT_PFPN,
    OUT_PFDR,
    OUT_ANGL,
    OUT_BKSM,
    OUT_ALCH,
    CLO_NONE,
    CLO_LNPL,
    CLO_MNPL,
    FAC_NONE,
    FAC_GOGL,
    HAIR_STYLE_COUNT,
    HAR_BOB1,
    HAR_DAP1,
    HAR_BOB2,
    HAR_FLAT,
    HAR_FRO1,
    HAR_PON1,
    HAR_SPK2,
    HAT_STYLE_COUNT,
    HAT_NONE,
    HAT_PFHT,
    HAT_PNTY,
    HAT_PFBN,
    HAT_RNHT,
    HAT_BAND,
    HAT_HDPL,
    HAT_HDDN,
    TOOL_NONE,
    TOOL_WOOD,
    TOOL_MINE,
    TOOL_FARM,
    TOOL_RODA,
    TOOL_SMTH,
    FISHING_FRAMES,
    MANIFEST,
    preloadAll,
    ensureNpcPageLoaded,
    getLoadStats,
    getTintedSheet,
    getTintCacheStats,
    _clearTintCacheForTest,
    resolveNpcSprites,
    isNpcReady,
    isNpcPageReady,
    PORTRAIT_SRC_X,
    PORTRAIT_SRC_Y,
    PORTRAIT_SRC_W,
    PORTRAIT_SRC_H,
    drawNpcPageSprite,
    drawNpcSprite,
    drawNpcProneSprite,
    drawNpcPortrait,
    _injectMockSheetsForTest,
    _clearSheetsForTest,
    PAGE_PBOW1,
    PAGE_PBOW2,
    PAGE_PBOW3,
    PAGE_PPOL1,
    PAGE_PPOL2,
    PAGE_PPOL3,
    PAGE_PONE1,
    PAGE_PONE2,
    PAGE_PONE3,
    COMBAT_PAGE_START,
    COMBAT_PAGE_COUNT,
    CWEAP_NONE,
    CWEAP_BO01,
    CWEAP_BO02,
    CWEAP_BO03,
    CWEAP_SP01,
    CWEAP_SP02,
    CWEAP_HB01,
    CWEAP_SW01,
    CWEAP_AX01,
    CWEAP_MC01,
    COFF_NONE,
    COFF_QV01,
    COFF_SH01,
    COFF_SH02,
    COFF_SH03,
    COMBAT_MANIFEST,
    mapCombatOutStyle,
    mapCombatHairStyle,
    mapCombatHatStyle,
    hasNativeCombatWardrobe,
    getCombatWeaponFront,
    getCombatOffhandFront,
    ensureNpcCombatPageLoaded,
    isNpcCombatPageReady,
    getCombatLoadStats,
    _injectMockCombatSheetsForTest,
    _clearCombatSheetsForTest
  };

  // Start async preload cleanly without blocking boot (no-op in headless Node)
  preloadAll();

  /* --------------------------------------------------------------------------
   * Gentle Forest Multi-Tile Trees & Natural Props (`assets/sprites/gentle_forest/`)
   * -------------------------------------------------------------------------- */
  const ENV_BASE_DIR = 'assets/sprites/gentle_forest/gentle sheets/';
  const TREE_CELL_W = 80;
  const TREE_CELL_H = 96;
  const TREE_NO_SHADOW_SX = 80; // Cell 1 has no baked shadow
  const TREE_TRUNK_X = 40;
  const TREE_TRUNK_Y = 92;
  // Base height 96 * 0.48 = 46.08px (2.88x of 16px tile); with jitter [0.87..1.10] -> [2.51x..3.17x]
  const TREE_BASE_SCALE = 0.48;

  const PROP32_SIZE = 32;
  const ENV_PROP_STUMP = 0;
  const ENV_PROP_BOULDER = 1;
  const ENV_PROP_BUSH = 2;
  const ENV_PROP_FERN = 3;

  const ENV_TREE_PATHS = [
    ENV_BASE_DIR + 'gentle trees 80x96 v01.png',
    ENV_BASE_DIR + 'gentle trees 80x96 v02.png',
    ENV_BASE_DIR + 'gentle trees 80x96 v03.png'
  ];
  const ENV_PROP32_PATHS = [
    ENV_BASE_DIR + 'gentle 32x32 v01.png',
    ENV_BASE_DIR + 'gentle 32x32 v02.png',
    ENV_BASE_DIR + 'gentle 32x32 v03.png'
  ];
  const ENV_FOREST_PATHS = [
    ENV_BASE_DIR + 'gentle forest v01.png',
    ENV_BASE_DIR + 'gentle forest v02.png',
    ENV_BASE_DIR + 'gentle forest v03.png'
  ];
  const ENV_MANIFEST = ENV_TREE_PATHS.concat(ENV_PROP32_PATHS, ENV_FOREST_PATHS);

  const envTreeImgs = [null, null, null];
  const envProp32Imgs = [null, null, null];
  const envForestImgs = [null, null, null];
  const _autumnTreeCanvases = [null, null]; // 0=amber-gold, 1=russet-orange
  let _winterTreeCanvas = null;             // pre-baked frost/snow gradient (source-atop offscreen)
  let _burningTreeCanvas = null;            // pre-baked ember canopy tint (source-atop offscreen)
  const _groundedBushCanvases = [null, null, null];
  let _autumnBushCanvas = null;
  const _flowerStrips = [null, null, null]; // 48x16 transparent keyed wildflower strips
  const envStats = { total: ENV_MANIFEST.length, loaded: 0, failed: 0, started: false };
  let envReadyVersion = 0;

  // file://-safe one-time offscreen source-atop tint (zero getImageData, tints ONLY opaque pixels!)
  function bakeOffscreenTinted(img, sx, sy, w, h, fillTop, fillBot, maxHFrac) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      if (!g) return null;
      g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
      g.globalCompositeOperation = 'source-atop';
      const th = Math.round(h * maxHFrac);
      if (fillBot && typeof g.createLinearGradient === 'function') {
        const grad = g.createLinearGradient(0, 0, 0, th);
        grad.addColorStop(0, fillTop);
        grad.addColorStop(1, fillBot);
        g.fillStyle = grad;
      } else {
        g.fillStyle = fillTop;
      }
      g.fillRect(0, 0, w, th);
      g.globalCompositeOperation = 'source-over';
      return c;
    } catch (_) {
      return null;
    }
  }

  // One-time file://-safe offscreen dark-forest glaze for berry bushes (zero getImageData, zero per-frame alloc)
  function bakeGroundedBush(img, extraTint = null) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    try {
      const c = document.createElement('canvas');
      c.width = PROP32_SIZE;
      c.height = PROP32_SIZE;
      const g = c.getContext('2d');
      if (!g) return null;
      g.drawImage(img, ENV_PROP_BUSH * PROP32_SIZE, 0, PROP32_SIZE, PROP32_SIZE, 0, 0, PROP32_SIZE, PROP32_SIZE);
      g.globalCompositeOperation = 'source-atop';
      if (typeof g.createLinearGradient === 'function') {
        const grad = g.createLinearGradient(0, 0, 0, PROP32_SIZE);
        grad.addColorStop(0, 'rgba(18, 36, 16, 0.36)');
        grad.addColorStop(1, 'rgba(10, 24, 10, 0.50)');
        g.fillStyle = grad;
      } else {
        g.fillStyle = 'rgba(14, 30, 13, 0.42)';
      }
      g.fillRect(0, 0, PROP32_SIZE, PROP32_SIZE);
      if (extraTint) {
        g.fillStyle = extraTint;
        g.fillRect(0, 0, PROP32_SIZE, PROP32_SIZE);
      }
      g.globalCompositeOperation = 'source-over';
      return c;
    } catch (_) {
      return null;
    }
  }

  function getGroundedBushCanvas(vIdx, season) {
    if (season === 'Autumn' && _autumnBushCanvas) return _autumnBushCanvas;
    return _groundedBushCanvases[vIdx] || _groundedBushCanvases[0] || null;
  }

  // One-time offscreen chroma-key of wildflower tufts (row 6, cols 8..10) so zero green square boxes appear
  function bakeTransparentFlowerStrip(img) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    try {
      const c = document.createElement('canvas');
      c.width = 48;
      c.height = 16;
      const g = c.getContext('2d');
      if (!g || typeof g.getImageData !== 'function') return null;
      g.drawImage(img, 128, 96, 48, 16, 0, 0, 48, 16);
      const id = g.getImageData(0, 0, 48, 16);
      const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gr = d[i + 1], b = d[i + 2];
        // Key out uniform dark-medium grass background pixels
        if (gr > r + 12 && gr > b + 14 && r < 125 && gr < 165) {
          d[i + 3] = 0;
        }
      }
      g.putImageData(id, 0, 0);
      return c;
    } catch (_) {
      return null;
    }
  }

  function loadEnvSheet(src, minW, minH, onReady) {
    if (typeof Image === 'undefined') return null;
    const img = new Image();
    img._msReady = false;
    img._msFailed = false;
    img._msSrc = src;
    img.onload = function () {
      if (img.naturalWidth >= minW && img.naturalHeight >= minH) {
        img._msReady = true;
        envStats.loaded++;
        if (onReady) onReady(img);
        envReadyVersion++;
      } else {
        img._msFailed = true;
        envStats.failed++;
      }
    };
    img.onerror = function () {
      img._msFailed = true;
      envStats.failed++;
    };
    img.src = src;
    return img;
  }

  function preloadEnvAll() {
    if (envStats.started || typeof Image === 'undefined') return envStats;
    envStats.started = true;
    for (let i = 0; i < 3; i++) {
      const idx = i;
      envTreeImgs[idx] = loadEnvSheet(ENV_TREE_PATHS[idx], 160, 96, (img) => {
        if (idx === 0) {
          _autumnTreeCanvases[0] = bakeOffscreenTinted(img, TREE_NO_SHADOW_SX, 0, TREE_CELL_W, TREE_CELL_H, 'rgba(217, 119, 6, 0.36)', 'rgba(217, 119, 6, 0.08)', 0.76);
          _autumnTreeCanvases[1] = bakeOffscreenTinted(img, TREE_NO_SHADOW_SX, 0, TREE_CELL_W, TREE_CELL_H, 'rgba(194, 65, 12, 0.40)', 'rgba(194, 65, 12, 0.08)', 0.76);
          _burningTreeCanvas = bakeOffscreenTinted(img, TREE_NO_SHADOW_SX, 0, TREE_CELL_W, TREE_CELL_H, 'rgba(234, 88, 12, 0.48)', 'rgba(185, 28, 28, 0.14)', 0.80);
        } else if (idx === 2) {
          _winterTreeCanvas = bakeOffscreenTinted(img, TREE_NO_SHADOW_SX, 0, TREE_CELL_W, TREE_CELL_H, 'rgba(238, 244, 248, 0.44)', 'rgba(238, 244, 248, 0.0)', 0.62);
        }
      });
      envProp32Imgs[idx] = loadEnvSheet(ENV_PROP32_PATHS[idx], 128, 32, (img) => {
        _groundedBushCanvases[idx] = bakeGroundedBush(img, null);
        if (idx === 0) {
          _autumnBushCanvas = bakeGroundedBush(img, 'rgba(154, 78, 16, 0.34)');
        }
      });
      envForestImgs[idx] = loadEnvSheet(ENV_FOREST_PATHS[idx], 256, 256, (img) => {
        _flowerStrips[idx] = bakeTransparentFlowerStrip(img);
      });
    }
    return envStats;
  }

  function getEnvSeasonIdx(season, h, isIronwood) {
    if (isIronwood || season === 'Winter') return 2;
    if (season === 'Autumn') return 1;
    if (season === 'Spring') return (h & 3) === 0 ? 1 : 0;
    return (h & 1);
  }

  function isEnvTreesReady() {
    return Boolean(envTreeImgs[0] && envTreeImgs[0]._msReady);
  }

  function isEnvPropsReady() {
    return Boolean(envProp32Imgs[0] && envProp32Imgs[0]._msReady);
  }

  function getEnvReadyVersion() {
    return envReadyVersion;
  }

  function pickReadyImg(arr, idx) {
    const img = arr[idx];
    if (img && img._msReady) return img;
    return (arr[0] && arr[0]._msReady) ? arr[0] : null;
  }

  // Draws multi-tile Gentle Forest tree anchored firmly at trunk base (baseX, baseY).
  // Zero main-canvas fillRect overlays; canopy sways via pure horizontal shear around trunk base.
  function drawEnvTree(ctx, baseX, baseY, scale, h, season, seasonProg, localSnow, onFire, isIronwood, alpha, skew) {
    const isAut = season === 'Autumn';
    const isWin = season === 'Winter';
    const stagger = (h % 100) / 100;
    const turnedAutumn = isAut && !isIronwood && !onFire && seasonProg >= stagger * 0.45;
    const wantFrost = !onFire && (localSnow > 0.14 || (isWin && localSnow > 0.08));
    const vIdx = getEnvSeasonIdx(season, h, isIronwood);
    let img = pickReadyImg(envTreeImgs, vIdx);
    let sx = TREE_NO_SHADOW_SX;

    if (onFire && _burningTreeCanvas) {
      img = _burningTreeCanvas;
      sx = 0;
    } else if (turnedAutumn && _autumnTreeCanvases[h & 1]) {
      img = _autumnTreeCanvases[h & 1];
      sx = 0;
    } else if (wantFrost && _winterTreeCanvas) {
      img = _winterTreeCanvas;
      sx = 0;
    }
    if (!img) return false;

    const dw = TREE_CELL_W * scale;
    const dh = TREE_CELL_H * scale;
    const dx = -TREE_TRUNK_X * scale;
    const dy = -TREE_TRUNK_Y * scale;
    const flipX = (h & 1) === 1;
    const prevSmooth = ctx.imageSmoothingEnabled;

    if (!flipX && alpha >= 0.999 && (!skew || Math.abs(skew) < 0.002)) {
      if (prevSmooth) ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, sx, 0, TREE_CELL_W, TREE_CELL_H, baseX + dx, baseY + dy, dw, dh);
      if (prevSmooth) ctx.imageSmoothingEnabled = true;
      return true;
    }

    ctx.save();
    if (alpha < 0.999) ctx.globalAlpha *= alpha;
    ctx.translate(baseX, baseY);
    if (skew) ctx.transform(1, 0, skew, 1, 0, 0);
    if (flipX) ctx.scale(-1, 1);
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, sx, 0, TREE_CELL_W, TREE_CELL_H, dx, dy, dw, dh);
    ctx.restore();
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  // Draws 32x32 Gentle Forest natural prop anchored bottom-center at (cx, baseY)
  function drawEnvProp32(ctx, propKind, cx, baseY, drawW, drawH, h, season, isDimmed, forceVarIdx) {
    const vIdx = (forceVarIdx >= 0 && forceVarIdx < 3) ? forceVarIdx : getEnvSeasonIdx(season, h, false);
    const isBush = propKind === ENV_PROP_BUSH;
    const bakedBush = (isBush && forceVarIdx < 0)
      ? ((season === 'Autumn' && _autumnBushCanvas) ? _autumnBushCanvas : (_groundedBushCanvases[vIdx] || _groundedBushCanvases[0] || null))
      : null;
    const img = bakedBush || pickReadyImg(envProp32Imgs, vIdx);
    if (!img) return false;
    if (propKind === ENV_PROP_BOULDER) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 1.5, drawW * 0.44, drawH * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (isBush) {
      ctx.fillStyle = isDimmed ? 'rgba(0, 0, 0, 0.20)' : 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 1.2, drawW * 0.42, drawH * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const sx = bakedBush ? 0 : (propKind * PROP32_SIZE);
    const flipX = isBush && ((h & 2) !== 0);
    const dx = Math.round(cx - drawW * 0.5);
    const dy = Math.round(baseY - drawH);
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    if (isDimmed || flipX) {
      ctx.save();
      if (isDimmed) ctx.globalAlpha *= 0.68;
      if (flipX) {
        ctx.translate(cx, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, sx, 0, PROP32_SIZE, PROP32_SIZE, Math.round(-drawW * 0.5), dy, drawW, drawH);
      } else {
        ctx.drawImage(img, sx, 0, PROP32_SIZE, PROP32_SIZE, dx, dy, drawW, drawH);
      }
      ctx.restore();
    } else {
      ctx.drawImage(img, sx, 0, PROP32_SIZE, PROP32_SIZE, dx, dy, drawW, drawH);
    }
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  // Low-profile cut tree stump (avoids tall hollow dead trunk in gentle 32x32 cell 0)
  function drawEnvCutStump(ctx, cx, baseY) {
    const x = Math.round(cx - 4);
    const y = Math.round(baseY - 4);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(x - 1, y + 3, 10, 2);
    // Dark bark base & root flares
    ctx.fillStyle = '#3b2616';
    ctx.fillRect(x, y + 1, 8, 3);
    ctx.fillRect(x - 1, y + 3, 1, 1);
    ctx.fillRect(x + 8, y + 3, 1, 1);
    ctx.fillStyle = '#5c3d22';
    ctx.fillRect(x + 1, y + 1, 2, 3);
    ctx.fillRect(x + 5, y + 2, 2, 2);
    // Flat pale heartwood cut top & growth ring
    ctx.fillStyle = '#c2a06b';
    ctx.fillRect(x + 1, y, 6, 2);
    ctx.fillStyle = '#e5cf9c';
    ctx.fillRect(x + 2, y, 4, 1);
    ctx.fillStyle = '#8b6339';
    ctx.fillRect(x + 3, y + 1, 2, 1);
    return true;
  }

  function drawEnvWildflower(ctx, px, py, h, season) {
    const vIdx = season === 'Autumn' ? 1 : (season === 'Winter' ? 2 : 0);
    const strip = _flowerStrips[vIdx] || _flowerStrips[0];
    if (!strip) return false;
    const col = (h >>> 7) % 3;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(strip, col * 16, 0, 16, 16, px, py, 10, 10);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function _injectMockEnvSheetsForTest(factory) {
    for (let i = 0; i < 3; i++) {
      envTreeImgs[i] = factory('env_tree', i, ENV_TREE_PATHS[i]);
      envProp32Imgs[i] = factory('env_prop32', i, ENV_PROP32_PATHS[i]);
      envForestImgs[i] = factory('env_forest', i, ENV_FOREST_PATHS[i]);
      _flowerStrips[i] = factory('env_flower', i, ENV_FOREST_PATHS[i] + '#flowers');
    }
    envStats.started = true;
    envStats.loaded = 9;
    envStats.failed = 0;
    envReadyVersion++;
    return 9;
  }

  function _clearEnvSheetsForTest() {
    for (let i = 0; i < 3; i++) {
      envTreeImgs[i] = null;
      envProp32Imgs[i] = null;
      envForestImgs[i] = null;
      _flowerStrips[i] = null;
    }
    _autumnTreeCanvases[0] = null;
    _autumnTreeCanvases[1] = null;
    _winterTreeCanvas = null;
    _burningTreeCanvas = null;
    _groundedBushCanvases[0] = null;
    _groundedBushCanvases[1] = null;
    _groundedBushCanvases[2] = null;
    _autumnBushCanvas = null;
    envStats.started = false;
    envStats.loaded = 0;
    envStats.failed = 0;
    envReadyVersion++;
  }

  Object.assign(Sim.Sprites, {
    ENV_BASE_DIR,
    ENV_MANIFEST,
    TREE_CELL_W,
    TREE_CELL_H,
    TREE_NO_SHADOW_SX,
    TREE_TRUNK_X,
    TREE_TRUNK_Y,
    TREE_BASE_SCALE,
    PROP32_SIZE,
    ENV_PROP_STUMP,
    ENV_PROP_BOULDER,
    ENV_PROP_BUSH,
    ENV_PROP_FERN,
    preloadEnvAll,
    getEnvSeasonIdx,
    bakeGroundedBush,
    getGroundedBushCanvas,
    isEnvTreesReady,
    isEnvPropsReady,
    getEnvReadyVersion,
    drawEnvTree,
    drawEnvProp32,
    drawEnvCutStump,
    drawEnvWildflower,
    _injectMockEnvSheetsForTest,
    _clearEnvSheetsForTest
  });

  preloadEnvAll();

  /* --------------------------------------------------------------------------
   * Iconic Homestead 3/4 Building Facades, Interiors, Pitched Roofs & Flames
   * Folder: assets/sprites/18.09a - Iconic Homestead 2.1/
   * -------------------------------------------------------------------------- */
  const BLDG_BASE_DIR = 'assets/sprites/18.09a - Iconic Homestead 2.1/';
  const BLDG_EXT_PATHS = [
    BLDG_BASE_DIR + 'iconic_homestead v1.png',
    BLDG_BASE_DIR + 'alt palettes/iconic_homestead v2.png',
    BLDG_BASE_DIR + 'alt palettes/iconic_homestead v3.png',
    BLDG_BASE_DIR + 'alt palettes/iconic_homestead v4.png'
  ];
  const BLDG_RUINS_PATHS = [
    BLDG_BASE_DIR + 'iconic homestead ruins v1.png',
    BLDG_BASE_DIR + 'alt palettes/iconic homestead ruins v2.png',
    BLDG_BASE_DIR + 'alt palettes/iconic homestead ruins v3.png',
    BLDG_BASE_DIR + 'alt palettes/iconic homestead ruins v4.png'
  ];
  const BLDG_BURNT_RUINS_PATHS = [
    BLDG_BASE_DIR + 'iconic homestead burnt ruins v1.png',
    BLDG_BASE_DIR + 'alt palettes/iconic homestead burnt ruins v2.png',
    BLDG_BASE_DIR + 'alt palettes/iconic homestead burnt ruins v3.png',
    BLDG_BASE_DIR + 'alt palettes/iconic homestead burnt ruins v4.png'
  ];
  const BLDG_INT_PATH = BLDG_BASE_DIR + 'iconic interiors.png';
  const BLDG_COZY_PATH = BLDG_BASE_DIR + 'extras/cozy furnishings sampler.png';
  const FLAME_CAMPFIRE_PATH = BLDG_BASE_DIR + 'extras/flame, campfire.png';
  const FLAME_BRAZIER_PATH = BLDG_BASE_DIR + 'extras/flame, brazier.png';
  const BLDG_MANIFEST = BLDG_EXT_PATHS.concat(
    BLDG_RUINS_PATHS,
    BLDG_BURNT_RUINS_PATHS,
    [BLDG_INT_PATH, BLDG_COZY_PATH, FLAME_CAMPFIRE_PATH, FLAME_BRAZIER_PATH]
  );

  // Verified 16x16 ruin coordinates on iconic homestead ruins v1..v4 (128x128) & burnt ruins v1..v4 (224x128)
  const RUIN_WALL_TILES = {
    STONE_WALL: [[2, 2], [4, 2], [2, 3], [4, 3]],
    STONE_BASE: [[3, 4], [6, 7], [7, 7]],
    TIMBER_WALL: [[5, 0], [5, 1], [0, 4]],
    WINDOW: [[7, 0], [5, 6], [5, 7]]
  };
  const RUIN_ROOF_TILES = {
    ROOF_RIDGE: [[11, 0], [12, 0], [13, 0]],
    ROOF_MID: [[11, 2], [12, 2], [13, 2]],
    ROOF_EAVE: [[11, 3], [12, 3], [13, 3]],
    ROOF_GABLE_L: [2, 3],
    ROOF_GABLE_R: [4, 3]
  };

  // Verified 16x16 tile coordinates (100% fill checked on disk)
  const BLDG_TILES = {
    ROOF_RIDGE: [[15, 6], [16, 6], [17, 6]],
    ROOF_MID: [[15, 7], [16, 7], [17, 7]],
    ROOF_EAVE: [[15, 8], [16, 8], [17, 8]],
    ROOF_GABLE_L: [30, 2],
    ROOF_GABLE_R: [37, 2],
    CHIMNEY: [26, 7],
    TIMBER_WALL_L: [22, 16],
    TIMBER_WALL_M: [23, 16],
    TIMBER_WALL_M2: [24, 16],
    TIMBER_WALL_R: [29, 16],
    TIMBER_BASE_L: [22, 17],
    TIMBER_BASE_M: [23, 17],
    TIMBER_BASE_R: [29, 17],
    STONE_WALL: [7, 16],
    STONE_BASE: [5, 17],
    STONE_WIN: [6, 16],
    WOOD_WIN_A: [15, 14],
    WOOD_WIN_B: [16, 14],
    DOOR_PLANK: [24, 14],
    DOOR_ARCH_L: [16, 16],
    DOOR_ARCH_R: [17, 16]
  };
  const INT_TILES = {
    WOOD_FLOOR: [[1, 12], [2, 12], [3, 13]],
    STONE_FLOOR: [[11, 13], [13, 13]],
    NWALL_WAINSCOT: [6, 5],
    INT_WIN_LIT: [12, 8]
  };

  // Verified pixel bounding boxes on extras/cozy furnishings sampler.png (240x80)
  const COZY_RECTS = {
    BED: [208, 6, 32, 58],
    CHEST: [96, 32, 32, 16],
    BARREL_A: [16, 48, 16, 28],
    BARREL_B: [32, 52, 16, 28],
    GRAIN_SACK: [48, 51, 16, 28],
    TABLE: [39, 5, 34, 42],
    DESK: [80, 5, 48, 27],
    BOOKCASE: [128, 0, 32, 48],
    DRESSER: [96, 53, 32, 27],
    BAR_COUNTER: [160, 42, 48, 22],
    CHAIR_DOWN: [17, 7, 14, 24],
    CHAIR_UP: [17, 32, 14, 15],
    CHAIR_SIDE: [1, 21, 13, 26],
    STOOL: [83, 34, 10, 13],
    OPEN_BOOK: [128, 54, 16, 10],
    SCROLL_QUILL: [145, 48, 15, 16],
    BREAD: [129, 66, 14, 12],
    MUG: [196, 67, 9, 11],
    PORTRAIT: [208, 64, 16, 16],
    PAINTING: [224, 64, 16, 16]
  };

  // Verified 4-frame animated stone fireplace coordinates on iconic interiors.png (336x448)
  const INT_FIREPLACE = {
    UNLIT: [288, 96, 48, 29],
    LIT_Y0: 128,
    LIT_STRIDE: 32,
    LIT_FRAMES: 4,
    X: 288,
    W: 48,
    H: 29
  };

  const bldgExtImgs = [null, null, null, null];
  const bldgRuinsImgs = [null, null, null, null];
  const bldgBurntRuinsImgs = [null, null, null, null];
  let bldgIntImg = null;
  let bldgCozyImg = null;
  let flameCampfireImg = null;
  let flameBrazierImg = null;
  const bldgStats = { total: BLDG_MANIFEST.length, loaded: 0, failed: 0, started: false };
  let bldgReadyVersion = 0;

  function loadBldgSheet(src, minW, minH) {
    if (typeof Image === 'undefined') return null;
    const img = new Image();
    img._msReady = false;
    img._msFailed = false;
    img._msSrc = src;
    img.onload = function () {
      if (img.naturalWidth >= minW && img.naturalHeight >= minH) {
        img._msReady = true;
        bldgStats.loaded++;
        bldgReadyVersion++;
      } else {
        img._msFailed = true;
        bldgStats.failed++;
      }
    };
    img.onerror = function () {
      img._msFailed = true;
      bldgStats.failed++;
    };
    img.src = src;
    return img;
  }

  function preloadBldgAll() {
    if (bldgStats.started || typeof Image === 'undefined') return bldgStats;
    bldgStats.started = true;
    for (let i = 0; i < 4; i++) {
      bldgExtImgs[i] = loadBldgSheet(BLDG_EXT_PATHS[i], 608, 496);
      bldgRuinsImgs[i] = loadBldgSheet(BLDG_RUINS_PATHS[i], 128, 128);
      bldgBurntRuinsImgs[i] = loadBldgSheet(BLDG_BURNT_RUINS_PATHS[i], 224, 128);
    }
    bldgIntImg = loadBldgSheet(BLDG_INT_PATH, 336, 448);
    bldgCozyImg = loadBldgSheet(BLDG_COZY_PATH, 240, 80);
    flameCampfireImg = loadBldgSheet(FLAME_CAMPFIRE_PATH, 64, 32);
    flameBrazierImg = loadBldgSheet(FLAME_BRAZIER_PATH, 64, 16);
    return bldgStats;
  }

  function isBuildingsReady() {
    return Boolean(bldgExtImgs[0] && bldgExtImgs[0]._msReady);
  }

  function isRuinsReady() {
    return Boolean(bldgRuinsImgs[0] && bldgRuinsImgs[0]._msReady);
  }

  function isBurntRuinsReady() {
    return Boolean(bldgBurntRuinsImgs[0] && bldgBurntRuinsImgs[0]._msReady);
  }

  function drawRuinWallTile(ctx, palIdx, kind, h, dx, dy, S) {
    const p = palIdx & 3;
    let img = bldgRuinsImgs[p];
    if (!img || !img._msReady) img = bldgRuinsImgs[0];
    if (!img || !img._msReady) return false;
    const set = RUIN_WALL_TILES[kind] || RUIN_WALL_TILES.STONE_WALL;
    const rc = set[(h >>> 0) % set.length];
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, rc[0] * 16, rc[1] * 16, 16, 16, dx, dy, S, S);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawRuinRoofTile(ctx, palIdx, col, row, dx, dy, S) {
    const p = palIdx & 3;
    let img = bldgBurntRuinsImgs[p];
    if (!img || !img._msReady) img = bldgBurntRuinsImgs[0];
    if (!img || !img._msReady) return false;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, col * 16, row * 16, 16, 16, dx, dy, S, S);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function isInteriorsReady() {
    return Boolean(bldgIntImg && bldgIntImg._msReady);
  }

  function isCozyReady() {
    return Boolean(bldgCozyImg && bldgCozyImg._msReady);
  }

  function isFlamesReady() {
    return Boolean(
      (flameCampfireImg && flameCampfireImg._msReady) ||
      (flameBrazierImg && flameBrazierImg._msReady)
    );
  }

  function getBldgReadyVersion() {
    return bldgReadyVersion;
  }

  function getEstatePaletteIdx(est, estateId) {
    if (est) {
      if (est.isTavern) return 2; // v3 terracotta
      if (est.isMootHall || est.isGuildhall || est.isGaol) return 0; // v1 slate-blue
      const tier = est.tier || 1;
      const eid = (estateId | 0) || (est.id | 0) || 0;
      if (tier >= 3 || est.isStoneManor || est.isAllStone) return (eid & 1) ? 2 : 0;
      if (tier === 2) return (eid & 1) ? 0 : 1;
      return (eid & 1) ? 3 : 1; // Tier 1 cottages: golden-ochre / moss-green
    }
    return ((estateId | 0) & 3);
  }

  function drawBldgTile(ctx, palIdx, col, row, dx, dy, S) {
    const p = palIdx & 3;
    let img = bldgExtImgs[p];
    if (!img || !img._msReady) img = bldgExtImgs[0];
    if (!img || !img._msReady) return false;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, col * 16, row * 16, 16, 16, dx, dy, S, S);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawInteriorTile(ctx, col, row, dx, dy, S, srcH) {
    if (!bldgIntImg || !bldgIntImg._msReady) return false;
    const sh = srcH > 0 ? srcH : 16;
    const dh = srcH > 0 ? (S * (srcH / 16)) : S;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bldgIntImg, col * 16, row * 16, 16, sh, dx, dy, S, dh);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawCozyProp(ctx, rect, dx, dy, dw, dh) {
    if (!bldgCozyImg || !bldgCozyImg._msReady || !rect) return false;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bldgCozyImg, rect[0], rect[1], rect[2], rect[3], dx, dy, dw, dh);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawCozyBed(ctx, bOrient, px, py, S) {
    if (!bldgCozyImg || !bldgCozyImg._msReady) return false;
    const r = COZY_RECTS.BED;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    if (bOrient === 'S') {
      ctx.save();
      ctx.translate(px + S * 0.5, py + S * 0.5);
      ctx.scale(1, -1);
      ctx.drawImage(bldgCozyImg, r[0], r[1], r[2], r[3], -S * 0.44, -S * 0.52, S * 0.88, S * 1.04);
      ctx.restore();
    } else if (bOrient === 'E') {
      ctx.save();
      ctx.translate(px + S * 0.5, py + S * 0.5);
      ctx.rotate(-Math.PI * 0.5);
      ctx.drawImage(bldgCozyImg, r[0], r[1], r[2], r[3], -S * 0.44, -S * 0.52, S * 0.88, S * 1.04);
      ctx.restore();
    } else if (bOrient === 'W') {
      ctx.save();
      ctx.translate(px + S * 0.5, py + S * 0.5);
      ctx.rotate(Math.PI * 0.5);
      ctx.drawImage(bldgCozyImg, r[0], r[1], r[2], r[3], -S * 0.44, -S * 0.52, S * 0.88, S * 1.04);
      ctx.restore();
    } else {
      ctx.drawImage(bldgCozyImg, r[0], r[1], r[2], r[3], px + S * 0.06, py - S * 0.04, S * 0.88, S * 1.04);
    }
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawInteriorFireplace(ctx, lit, frameIdx, px, py, S) {
    if (!bldgIntImg || !bldgIntImg._msReady) return false;
    const fp = INT_FIREPLACE;
    const sy = lit ? (fp.LIT_Y0 + ((frameIdx | 0) & 3) * fp.LIT_STRIDE) : fp.UNLIT[1];
    const dw = S * 1.25;
    const dh = S * (fp.H / fp.W) * 1.25;
    const dx = Math.round(px + (S - dw) * 0.5);
    const dy = Math.round(py - 2);
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bldgIntImg, fp.X, sy, fp.W, fp.H, dx, dy, dw, dh);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawAnimatedFlame(ctx, kind, cx, baseY, frameIdx, scale, flipX) {
    const isCamp = kind === 'campfire';
    const img = isCamp ? flameCampfireImg : flameBrazierImg;
    if (!img || !img._msReady) return false;
    const fw = 16;
    const fh = isCamp ? 32 : 16;
    const fi = (frameIdx | 0) & 3;
    const dw = fw * scale;
    const dh = fh * scale;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    if (flipX) {
      ctx.save();
      ctx.translate(Math.round(cx), Math.round(baseY));
      ctx.scale(-1, 1);
      ctx.drawImage(img, fi * fw, 0, fw, fh, Math.round(-dw * 0.5), Math.round(-dh), dw, dh);
      ctx.restore();
    } else {
      const dx = Math.round(cx - dw * 0.5);
      const dy = Math.round(baseY - dh);
      ctx.drawImage(img, fi * fw, 0, fw, fh, dx, dy, dw, dh);
    }
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function _injectMockBldgSheetsForTest(factory) {
    for (let i = 0; i < 4; i++) {
      bldgExtImgs[i] = factory('bldg_ext', i, BLDG_EXT_PATHS[i]);
      bldgRuinsImgs[i] = factory('bldg_ruins', i, BLDG_RUINS_PATHS[i]);
      bldgBurntRuinsImgs[i] = factory('bldg_burnt_ruins', i, BLDG_BURNT_RUINS_PATHS[i]);
    }
    bldgIntImg = factory('bldg_int', 0, BLDG_INT_PATH);
    bldgCozyImg = factory('bldg_cozy', 0, BLDG_COZY_PATH);
    flameCampfireImg = factory('flame_campfire', 0, FLAME_CAMPFIRE_PATH);
    flameBrazierImg = factory('flame_brazier', 0, FLAME_BRAZIER_PATH);
    bldgStats.started = true;
    bldgStats.loaded = 16;
    bldgStats.failed = 0;
    bldgReadyVersion++;
    return 16;
  }

  function _clearBldgSheetsForTest() {
    for (let i = 0; i < 4; i++) {
      bldgExtImgs[i] = null;
      bldgRuinsImgs[i] = null;
      bldgBurntRuinsImgs[i] = null;
    }
    bldgIntImg = null;
    bldgCozyImg = null;
    flameCampfireImg = null;
    flameBrazierImg = null;
    bldgStats.started = false;
    bldgStats.loaded = 0;
    bldgStats.failed = 0;
    bldgReadyVersion++;
  }

  Object.assign(Sim.Sprites, {
    BLDG_BASE_DIR,
    BLDG_RUINS_PATHS,
    BLDG_BURNT_RUINS_PATHS,
    BLDG_COZY_PATH,
    BLDG_MANIFEST,
    BLDG_TILES,
    RUIN_WALL_TILES,
    RUIN_ROOF_TILES,
    INT_TILES,
    COZY_RECTS,
    INT_FIREPLACE,
    preloadBldgAll,
    isBuildingsReady,
    isRuinsReady,
    isBurntRuinsReady,
    isInteriorsReady,
    isCozyReady,
    isFlamesReady,
    getBldgReadyVersion,
    getEstatePaletteIdx,
    drawBldgTile,
    drawRuinWallTile,
    drawRuinRoofTile,
    drawInteriorTile,
    drawCozyProp,
    drawCozyBed,
    drawInteriorFireplace,
    drawAnimatedFlame,
    _injectMockBldgSheetsForTest,
    _clearBldgSheetsForTest
  });

  preloadBldgAll();

  /* --------------------------------------------------------------------------
   * Iconic Castle 2.0 — Civic Landmarks, Town Jail, Stone Manors & Dais Throne
   * Folder: assets/sprites/19.12a - Iconic Castle 2.0/
   * -------------------------------------------------------------------------- */
  const CASTLE_BASE_DIR = 'assets/sprites/19.12a - Iconic Castle 2.0/';
  const CASTLE_EXT_PATH = CASTLE_BASE_DIR + 'iconic castle.png';
  const CASTLE_INT_PATH = CASTLE_BASE_DIR + 'castle interiors.png';
  const CASTLE_FURN32_PATH = CASTLE_BASE_DIR + 'castle furniture 16x32.png';
  const CASTLE_FURN64_PATH = CASTLE_BASE_DIR + 'castle furniture 16x64.png';
  const CASTLE_THRONE_PATH = CASTLE_BASE_DIR + 'castle throne 32x80.png';
  const CASTLE_MANIFEST = [
    CASTLE_EXT_PATH,
    CASTLE_INT_PATH,
    CASTLE_FURN32_PATH,
    CASTLE_FURN64_PATH,
    CASTLE_THRONE_PATH
  ];

  // Pixel-verified coordinates (16x16 grid unless pixel rect [sx, sy, sw, sh])
  const CASTLE_TILES = {
    ROOF_RIDGE: [[15, 0], [16, 0], [17, 0]],
    ROOF_MID: [[15, 1], [16, 1], [17, 1]],
    ROOF_EAVE: [[15, 2], [16, 2], [17, 2]],
    ROOF_GABLE_L: [15, 1],
    ROOF_GABLE_R: [17, 1],
    WALL_STONE: [[15, 6], [16, 7]],
    WALL_BASE: [16, 8],
    WALL_DARK: [[21, 10], [22, 10]],
    WALL_DARK_BASE: [22, 11],
    WIN_SLIT_A: [12, 6],
    WIN_SLIT_B: [13, 6],
    DOOR_IRON_SQ: [0, 96, 32, 32],
    DOOR_IRON_ARCH: [0, 128, 32, 48]
  };
  const CASTLE_INT_TILES = {
    FLAGSTONE: [[18, 5], [19, 5], [18, 6]],
    DIAMOND_FLOOR: [[25, 6], [26, 6]],
    CARPET_CTR: [30, 6],
    CARPET_TILE: [29, 8],
    INT_WALL_TOP: [12, 10],
    INT_WALL_BASE: [12, 12]
  };
  const CASTLE_FURN32_RECTS = {
    ROYAL_CHAIR: [0, 0, 16, 32],
    SIDEBOARD: [64, 0, 32, 32],
    BENCH_LONG: [128, 16, 48, 16],
    ARMOR_STAND: [0, 32, 16, 32],
    SHIELD_AXES: [16, 32, 32, 32],
    CROSSED_SWORDS: [48, 48, 32, 16],
    SHIELD_GREEN: [80, 48, 16, 16],
    BANNER_HANG: [96, 32, 16, 32]
  };
  const CASTLE_FURN64_RECTS = {
    WARDROBE_GRAND: [128, 16, 32, 48],
    CLOCK_TALL: [160, 16, 16, 48],
    GUARD_HALBERD: [176, 16, 16, 48],
    GUARD_SPEAR: [192, 16, 16, 48]
  };

  let castleExtImg = null;
  let castleIntImg = null;
  let castleFurn32Img = null;
  let castleFurn64Img = null;
  let castleThroneImg = null;
  const castleStats = { total: CASTLE_MANIFEST.length, loaded: 0, failed: 0, started: false };

  function loadCastleSheet(src, minW, minH) {
    if (typeof Image === 'undefined') return null;
    const img = new Image();
    img._msReady = false;
    img._msFailed = false;
    img._msSrc = src;
    img.onload = function () {
      if (img.naturalWidth >= minW && img.naturalHeight >= minH) {
        img._msReady = true;
        castleStats.loaded++;
        bldgReadyVersion++;
      } else {
        img._msFailed = true;
        castleStats.failed++;
      }
    };
    img.onerror = function () {
      img._msFailed = true;
      castleStats.failed++;
    };
    img.src = src;
    return img;
  }

  function preloadCastleAll() {
    if (castleStats.started || typeof Image === 'undefined') return castleStats;
    castleStats.started = true;
    castleExtImg = loadCastleSheet(CASTLE_EXT_PATH, 416, 208);
    castleIntImg = loadCastleSheet(CASTLE_INT_PATH, 512, 256);
    castleFurn32Img = loadCastleSheet(CASTLE_FURN32_PATH, 176, 64);
    castleFurn64Img = loadCastleSheet(CASTLE_FURN64_PATH, 208, 64);
    castleThroneImg = loadCastleSheet(CASTLE_THRONE_PATH, 32, 80);
    return castleStats;
  }

  function isCastleReady() {
    return Boolean(castleExtImg && castleExtImg._msReady);
  }

  function isCastleInteriorsReady() {
    return Boolean(castleIntImg && castleIntImg._msReady);
  }

  function isCastleFurnReady() {
    return Boolean(
      (castleFurn32Img && castleFurn32Img._msReady) ||
      (castleFurn64Img && castleFurn64Img._msReady)
    );
  }

  function isCastleThroneReady() {
    return Boolean(castleThroneImg && castleThroneImg._msReady);
  }

  // Mead Hall (isTavern) & timber cottages stay on Iconic Homestead; civic & stone estates use Iconic Castle
  function isCastleEstate(est) {
    if (!est || est.isTavern) return false;
    return Boolean(est.isMootHall || est.isGuildhall || est.isGaol || est.isBarracks || est.isArmory || est.isStoneManor || est.isAllStone);
  }

  function drawCastleTile(ctx, col, row, dx, dy, S) {
    if (!castleExtImg || !castleExtImg._msReady) return false;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(castleExtImg, col * 16, row * 16, 16, 16, dx, dy, S, S);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawCastleRect(ctx, rect, dx, dy, dw, dh) {
    if (!castleExtImg || !castleExtImg._msReady || !rect) return false;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(castleExtImg, rect[0], rect[1], rect[2], rect[3], dx, dy, dw, dh);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawCastleInteriorTile(ctx, col, row, dx, dy, S, srcH) {
    if (!castleIntImg || !castleIntImg._msReady) return false;
    const sh = srcH > 0 ? srcH : 16;
    const dh = srcH > 0 ? (S * (srcH / 16)) : S;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(castleIntImg, col * 16, row * 16, 16, sh, dx, dy, S, dh);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawCastleFurn32(ctx, rect, dx, dy, dw, dh) {
    if (!castleFurn32Img || !castleFurn32Img._msReady || !rect) return false;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(castleFurn32Img, rect[0], rect[1], rect[2], rect[3], dx, dy, dw, dh);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawCastleFurn64(ctx, rect, dx, dy, dw, dh) {
    if (!castleFurn64Img || !castleFurn64Img._msReady || !rect) return false;
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(castleFurn64Img, rect[0], rect[1], rect[2], rect[3], dx, dy, dw, dh);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function drawCastleThrone(ctx, px, py, S) {
    if (!castleThroneImg || !castleThroneImg._msReady) return false;
    const dw = Math.round(S * 0.68);
    const dh = Math.round(dw * (80 / 32));
    const dx = Math.round(px + (S - dw) * 0.5);
    const dy = Math.round(py + S - dh + 1);
    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(castleThroneImg, 0, 0, 32, 80, dx, dy, dw, dh);
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    return true;
  }

  function _injectMockCastleSheetsForTest(factory) {
    castleExtImg = factory('castle_ext', 0, CASTLE_EXT_PATH);
    castleIntImg = factory('castle_int', 0, CASTLE_INT_PATH);
    castleFurn32Img = factory('castle_furn32', 0, CASTLE_FURN32_PATH);
    castleFurn64Img = factory('castle_furn64', 0, CASTLE_FURN64_PATH);
    castleThroneImg = factory('castle_throne', 0, CASTLE_THRONE_PATH);
    castleStats.started = true;
    castleStats.loaded = 5;
    castleStats.failed = 0;
    bldgReadyVersion++;
    return 5;
  }

  function _clearCastleSheetsForTest() {
    castleExtImg = null;
    castleIntImg = null;
    castleFurn32Img = null;
    castleFurn64Img = null;
    castleThroneImg = null;
    castleStats.started = false;
    castleStats.loaded = 0;
    castleStats.failed = 0;
    bldgReadyVersion++;
  }

  Object.assign(Sim.Sprites, {
    CASTLE_BASE_DIR,
    CASTLE_EXT_PATH,
    CASTLE_INT_PATH,
    CASTLE_FURN32_PATH,
    CASTLE_FURN64_PATH,
    CASTLE_THRONE_PATH,
    CASTLE_MANIFEST,
    CASTLE_TILES,
    CASTLE_INT_TILES,
    CASTLE_FURN32_RECTS,
    CASTLE_FURN64_RECTS,
    preloadCastleAll,
    isCastleReady,
    isCastleInteriorsReady,
    isCastleFurnReady,
    isCastleThroneReady,
    isCastleEstate,
    drawCastleTile,
    drawCastleRect,
    drawCastleInteriorTile,
    drawCastleFurn32,
    drawCastleFurn64,
    drawCastleThrone,
    _injectMockCastleSheetsForTest,
    _clearCastleSheetsForTest,
    getPerfSpriteStats: function () {
      let groundedCount = 0;
      for (let i = 0; i < _groundedBushCanvases.length; i++) {
        if (_groundedBushCanvases[i]) groundedCount++;
      }
      return {
        tintCache: Object.assign({}, _tintCacheStats, { size: _tintCache.size }),
        bushCache: { groundedCount, hasAutumn: Boolean(_autumnBushCanvas) },
        sprites: {
          villagerLoaded: _stats.loaded,
          villagerRequested: _stats.requested,
          combatLoaded: _combatStats.loaded,
          combatRequested: _combatStats.requested,
          envLoaded: envStats.loaded,
          bldgLoaded: bldgStats.loaded,
          castleLoaded: castleStats.loaded,
          wildlifeLoaded: wildlifeStats.loaded
        }
      };
    }
  });

  /* --------------------------------------------------------------------------
   * Wildlife Sprites — Sliced & Tight-Cropped Medieval Animals
   * Sheet: assets/sprites/animals.png (512x193, 3x8 grid, RGBA alpha)
   * -------------------------------------------------------------------------- */
  const WILDLIFE_SHEET_PATH = 'assets/sprites/animals.png';
  const WILDLIFE_SPECIES = Object.freeze({
    boar: Object.freeze({ row: 1, col: 0, sx: 19,  sy: 87, sw: 26, sh: 21, nativeDir:  1, targetH: 13.5, recolor: false }),
    bear: Object.freeze({ row: 1, col: 1, sx: 85,  sy: 87, sw: 26, sh: 21, nativeDir:  1, targetH: 18.5, recolor: 'grizzly' }),
    deer: Object.freeze({ row: 1, col: 2, sx: 151, sy: 82, sw: 19, sh: 30, nativeDir: -1, targetH: 19.5, recolor: false }),
    wolf: Object.freeze({ row: 1, col: 3, sx: 208, sy: 87, sw: 32, sh: 24, nativeDir:  1, targetH: 15.5, recolor: false }),
    hawk: Object.freeze({ row: 0, col: 6, sx: 406, sy: 14, sw: 21, sh: 26, nativeDir:  1, targetH: 14.5, recolor: false }),
    cat:  Object.freeze({ row: 1, col: 7, sx: 464, sy: 91, sw: 31, sh: 18, nativeDir:  1, targetH: 10.5, recolor: false })
  });
  const WILDLIFE_KEYS = Object.keys(WILDLIFE_SPECIES);
  const _wildlifeSlices = Object.create(null);
  let wildlifeImg = null;
  let wildlifeReady = false;
  const wildlifeStats = { total: WILDLIFE_KEYS.length, loaded: 0, failed: 0, started: false };

  function bakeWildlifeSlices() {
    if (typeof document === 'undefined' || !document.createElement) return false;
    if (!wildlifeImg || !wildlifeImg._msReady || !wildlifeImg.complete) return false;
    const nw = wildlifeImg.naturalWidth || wildlifeImg.width || 0;
    const nh = wildlifeImg.naturalHeight || wildlifeImg.height || 0;
    if (nw < 512 || nh < 192) return false;
    let count = 0;
    for (let i = 0; i < WILDLIFE_KEYS.length; i++) {
      const key = WILDLIFE_KEYS[i];
      const spec = WILDLIFE_SPECIES[key];
      const cv = document.createElement('canvas');
      cv.width = spec.sw;
      cv.height = spec.sh;
      const sctx = cv.getContext('2d');
      if (!sctx) continue;
      if (sctx.imageSmoothingEnabled) sctx.imageSmoothingEnabled = false;
      sctx.drawImage(wildlifeImg, spec.sx, spec.sy, spec.sw, spec.sh, 0, 0, spec.sw, spec.sh);
      if (spec.recolor === 'grizzly') {
        let pixelRecolored = false;
        if (typeof sctx.getImageData === 'function' && typeof sctx.putImageData === 'function') {
          try {
            const imgData = sctx.getImageData(0, 0, spec.sw, spec.sh);
            const d = imgData && imgData.data;
            if (d && d.length === spec.sw * spec.sh * 4) {
              for (let p = 0; p < d.length; p += 4) {
                const a = d[p + 3];
                const r = d[p];
                const g = d[p + 1];
                const b = d[p + 2];
                if (a > 10 && b > r + 12) {
                  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
                  d[p]     = Math.round(Math.min(255, 34 + lum * 158));
                  d[p + 1] = Math.round(Math.min(255, 21 + lum * 108));
                  d[p + 2] = Math.round(Math.min(255, 13 + lum * 64));
                }
              }
              sctx.putImageData(imgData, 0, 0);
              pixelRecolored = true;
            }
          } catch (_) {
            pixelRecolored = false;
          }
        }
        if (!pixelRecolored) {
          // Skia-safe single-pass source-atop fallback when file:// taints getImageData
          const prevOp = sctx.globalCompositeOperation;
          sctx.globalCompositeOperation = 'source-atop';
          sctx.fillStyle = 'rgba(118, 64, 24, 0.72)';
          sctx.fillRect(0, 0, spec.sw, spec.sh);
          sctx.globalCompositeOperation = prevOp || 'source-over';
        }
      }
      _wildlifeSlices[key] = {
        canvas: cv,
        w: spec.sw,
        h: spec.sh,
        nativeDir: spec.nativeDir,
        targetH: spec.targetH,
        _msLayer: 'wildlife_' + key
      };
      count++;
    }
    wildlifeStats.loaded = count;
    wildlifeReady = count > 0;
    return wildlifeReady;
  }

  function preloadWildlifeAll() {
    if (wildlifeStats.started) return wildlifeStats;
    wildlifeStats.started = true;
    if (typeof Image === 'undefined') return wildlifeStats;
    const img = new Image();
    img._msReady = false;
    img._msLayer = 'wildlife_sheet';
    img.onload = () => {
      if ((img.naturalWidth || img.width || 0) >= 512) {
        img._msReady = true;
        wildlifeImg = img;
        bakeWildlifeSlices();
      } else {
        wildlifeStats.failed = 1;
      }
    };
    img.onerror = () => { wildlifeStats.failed = 1; };
    img.src = WILDLIFE_SHEET_PATH;
    wildlifeImg = img;
    return wildlifeStats;
  }

  function isWildlifeReady() {
    return wildlifeReady;
  }

  function getWildlifeSlice(kind) {
    return _wildlifeSlices[kind] || null;
  }

  function drawWildlifeSprite(ctx, kind, cx, footY, scaleMult, facingDir, offsetY, tiltRad, scaleXMult, scaleYMult, isDowned) {
    const sl = _wildlifeSlices[kind];
    if (!sl || !sl.canvas) return false;
    const baseScale = (sl.targetH / sl.h) * (scaleMult || 1);
    const dw = sl.w * baseScale;
    const dh = sl.h * baseScale;
    const flipX = ((facingDir < 0 ? -1 : 1) !== sl.nativeDir) ? -1 : 1;
    const sx = scaleXMult || 1;
    const sy = scaleYMult || 1;
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.save();
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    if (isDowned) {
      ctx.translate(cx, footY - dw * 0.28);
      ctx.rotate(Math.PI * 0.5);
      ctx.scale(flipX, 1);
      ctx.globalAlpha *= 0.72;
      ctx.drawImage(sl.canvas, -dw * 0.5, -dh * 0.5, dw, dh);
    } else {
      ctx.translate(cx, footY + (offsetY || 0));
      if (tiltRad) ctx.rotate(tiltRad);
      ctx.scale(flipX * sx, sy);
      ctx.drawImage(sl.canvas, -dw * 0.5, -dh, dw, dh);
    }
    if (prevSmooth) ctx.imageSmoothingEnabled = true;
    ctx.restore();
    return true;
  }

  function _injectMockWildlifeSheetForTest(img) {
    wildlifeImg = img;
    wildlifeStats.started = true;
    wildlifeStats.failed = 0;
    return bakeWildlifeSlices();
  }

  function _clearWildlifeSheetForTest() {
    wildlifeImg = null;
    wildlifeReady = false;
    wildlifeStats.started = false;
    wildlifeStats.loaded = 0;
    wildlifeStats.failed = 0;
    for (let i = 0; i < WILDLIFE_KEYS.length; i++) {
      delete _wildlifeSlices[WILDLIFE_KEYS[i]];
    }
  }

  Object.assign(Sim.Sprites, {
    WILDLIFE_SHEET_PATH,
    WILDLIFE_SPECIES,
    preloadWildlifeAll,
    isWildlifeReady,
    getWildlifeSlice,
    drawWildlifeSprite,
    _injectMockWildlifeSheetForTest,
    _clearWildlifeSheetForTest
  });

  preloadCastleAll();
  preloadWildlifeAll();
})();
