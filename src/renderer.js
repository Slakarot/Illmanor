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
    let _lastTerrainBakeFrame = -999;
    let _lastTerrainWorldRef = null;
    let _lastTerrainSnowBand = -1;
    let _lastTerrainHd2d = null;
    let _lastTerrainRoadRev = -1;
    let _lastTerrainSpriteEnv = null;
    let _lastTerrainEnvVer = -1;
    let _lastTerrainSpriteBldg = null;
    let _lastTerrainBldgVer = -1;
    let _envSwayTimeSec = 0;

    // Pre-allocated zero-GC buffers for cached pitched roof footprints, occupancy & smart cutaway
    let _roofTileEstId = null;
    const _roofAlphaById = new Float32Array(2048);
    _roofAlphaById.fill(-1);
    const _roofOccupiedById = new Uint8Array(2048);
    const WS_ROOF_BASE = 1600;
    const SIGN_NONE = 0;
    const SIGN_JAIL = 1;
    const SIGN_TAVERN = 2;
    const SIGN_MOOT = 3;
    const SIGN_SMITHY = 4;
  const SIGN_GUILD = 5;
    const _roofBuildings = [];
    let _roofCount = 0;
    const MAX_FACADE_WINDOWS = 1024;
    const _winX = new Int16Array(MAX_FACADE_WINDOWS);
    const _winY = new Int16Array(MAX_FACADE_WINDOWS);
    const _winEst = new Int16Array(MAX_FACADE_WINDOWS);
    let _winCount = 0;
    let _terrainBakeCount = 0;
    let _partialTerrainBakeCount = 0;
    let _fullTerrainBakeCount = 0;
    let _stripBakeCount = 0;
    let _stripBakeActive = false;
    let _stripBakeNextY = 0;
    let _stripBakeWorldRef = null;
    let _stripBakeFn = null;
    let _stripBakeW = 0;
    let _stripBakeH = 0;
    let _stripBakeT = null;
    let _stripBakeBldgSprites = null;
    let _lastFullBakeReason = '';
    const STRIP_BAKE_ROWS = 12;
    let _lastTerrainBakeTiles = 0;
    let _lastTerrainBakeDurationMs = 0;
    let _totalTerrainBakeMs = 0;
    let _avgDrawMs = 0;
    let _lastVisibleRoofs = 0;
    const SPRING_BUNTING_KEYS = ['spring_bunting_post_0', 'spring_bunting_post_1', 'spring_bunting_post_2'];
    const SUMMER_PENNANT_KEYS = ['summer_fair_pennant_0', 'summer_fair_pennant_1', 'summer_fair_pennant_2'];
    const _hd2dTurfBaseCanvas = (typeof document !== 'undefined' && document.createElement) ? document.createElement('canvas') : null;
    const _hd2dTurfBaseCtx = _hd2dTurfBaseCanvas ? _hd2dTurfBaseCanvas.getContext('2d') : null;
    let _hd2dTurfBaseW = 0;
    let _hd2dTurfBaseH = 0;
    let _hd2dTurfBaseSeason = '';
    let _hd2dTurfBaseBakes = 0;

    // Visual Overhaul Pass 2: Enhanced Visuals toggle default (persisted in localStorage)
    if (typeof App.enhancedVisuals !== 'boolean') {
      let ev = true;
      try {
        if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
          if (localStorage.getItem('illmanor_enhanced_visuals') === '0') ev = false;
        }
      } catch (_) {}
      App.enhancedVisuals = ev;
    }

    // HD-2D Atmosphere Pass 1: Live A/B toggle default true (persisted in localStorage)
    if (typeof App.hd2dAtmosphere !== 'boolean') {
      let hd = true;
      try {
        if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
          if (localStorage.getItem('illmanor_hd2d_atmosphere') === '0') hd = false;
        }
      } catch (_) {}
      App.hd2dAtmosphere = hd;
    }

    // Mana Seed Paper-Doll Sprite Villagers: Live A/B toggle default true (persisted in localStorage)
    if (typeof App.spriteVillagers !== 'boolean') {
      let sv = true;
      try {
        if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
          if (localStorage.getItem('illmanor_sprite_villagers') === '0') sv = false;
        }
      } catch (_) {}
      App.spriteVillagers = sv;
    }

    // Gentle Forest Sprite Environment (Trees & Natural Props): Live A/B toggle default true
    if (typeof App.spriteEnvironment !== 'boolean') {
      let se = true;
      try {
        if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
          if (localStorage.getItem('illmanor_sprite_environment') === '0') se = false;
        }
      } catch (_) {}
      App.spriteEnvironment = se;
    }

    // Iconic Homestead Sprite Buildings & Pitched Roofs (auto-cutaway): Live toggles default true
    if (typeof App.spriteBuildings !== 'boolean') {
      let sb = true;
      try {
        if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
          if (localStorage.getItem('illmanor_sprite_buildings') === '0') sb = false;
        }
      } catch (_) {}
      App.spriteBuildings = sb;
    }
    if (typeof App.showRoofs !== 'boolean') {
      let sr = true;
      try {
        if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
          if (localStorage.getItem('illmanor_show_roofs') === '0') sr = false;
        }
      } catch (_) {}
      App.showRoofs = sr;
    }

    // Visual Overhaul Pass 2: Zero-Math.random() deterministic hash helper [0, 1)
    function detRand01(a, b) {
      return ((((a * 73856093) ^ (b * 19349663)) >>> 0) & 0xFFFF) * 0.0000152587890625;
    }

    // Visual Overhaul Pass 2 / HD-2D: 1/4-resolution offscreen lighting & vignette buffers (zero per-frame allocs)
    const LIGHT_SCALE = 0.25;
    let _lowLightCanvas = null;
    let _lowLightCtx = null;
    let _vignetteCanvas = null;
    let _vignetteCtx = null;
    let _hd2dBufW = 0;
    let _hd2dBufH = 0;

    function bakeHd2dRadialSprite(size, stops) {
      if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
      try {
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const gctx = c.getContext && c.getContext('2d');
        if (!gctx || typeof gctx.createRadialGradient !== 'function') return c;
        const half = size * 0.5;
        const grad = gctx.createRadialGradient(half, half, 1, half, half, half);
        for (let i = 0; i < stops.length; i++) grad.addColorStop(stops[i][0], stops[i][1]);
        gctx.fillStyle = grad;
        gctx.fillRect(0, 0, size, size);
        return c;
      } catch (_) {
        return null;
      }
    }

    const _hd2dLightPunchSprite = bakeHd2dRadialSprite(128, [
      [0.0,  'rgba(255, 240, 206, 0.96)'],
      [0.38, 'rgba(255, 212, 148, 0.56)'],
      [0.72, 'rgba(255, 184, 104, 0.18)'],
      [1.0,  'rgba(255, 170, 90, 0.0)']
    ]);
    const _hd2dBloomSprite = bakeHd2dRadialSprite(128, [
      [0.0,  'rgba(255, 222, 152, 0.46)'],
      [0.42, 'rgba(245, 166, 48, 0.18)'],
      [0.78, 'rgba(217, 119, 6, 0.05)'],
      [1.0,  'rgba(217, 119, 6, 0.0)']
    ]);
    const _hd2dStainedGlowSprite = bakeHd2dRadialSprite(96, [
      [0.0,  'rgba(254, 215, 140, 0.52)'],
      [0.48, 'rgba(244, 114, 182, 0.18)'],
      [1.0,  'rgba(56, 189, 248, 0.0)']
    ]);

    // HD-2D Visual Polish: Pre-baked feathered sunbeam sprite (zero per-frame createLinearGradient!)
    function bakeHd2dSunbeamSprite() {
      if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
      try {
        const bw = 128;
        const bh = 256;
        const c = document.createElement('canvas');
        c.width = bw;
        c.height = bh;
        const gctx = c.getContext && c.getContext('2d');
        if (!gctx || typeof gctx.createLinearGradient !== 'function') return c;
        const gx = gctx.createLinearGradient(0, 0, bw, 0);
        gx.addColorStop(0.0,  'rgba(255, 220, 160, 0.0)');
        gx.addColorStop(0.24, 'rgba(255, 220, 160, 0.30)');
        gx.addColorStop(0.50, 'rgba(255, 220, 160, 0.88)');
        gx.addColorStop(0.76, 'rgba(255, 220, 160, 0.30)');
        gx.addColorStop(1.0,  'rgba(255, 220, 160, 0.0)');
        gctx.fillStyle = gx;
        gctx.fillRect(0, 0, bw, bh);
        const prevComp = gctx.globalCompositeOperation;
        gctx.globalCompositeOperation = 'destination-in';
        const gy = gctx.createLinearGradient(0, 0, 0, bh);
        gy.addColorStop(0.0,  'rgba(255, 255, 255, 0.0)');
        gy.addColorStop(0.14, 'rgba(255, 255, 255, 1.0)');
        gy.addColorStop(0.82, 'rgba(255, 255, 255, 1.0)');
        gy.addColorStop(1.0,  'rgba(255, 255, 255, 0.0)');
        gctx.fillStyle = gy;
        gctx.fillRect(0, 0, bw, bh);
        gctx.globalCompositeOperation = prevComp || 'source-over';
        return c;
      } catch (_) {
        return null;
      }
    }

    const _hd2dSunbeamSprite = bakeHd2dSunbeamSprite();

    // Soft-feathered multi-lobed cumulus cloud shadow sprite (zero per-frame allocs)
    function bakeHd2dCloudSprite() {
      if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
      try {
        const cw = 256;
        const ch = 160;
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const gctx = c.getContext && c.getContext('2d');
        if (!gctx || typeof gctx.createRadialGradient !== 'function') return c;
        const lobes = [
          [116, 84, 62],
          [160, 76, 54],
          [78,  92, 48],
          [194, 96, 42],
          [136, 58, 44],
          [102, 102, 40]
        ];
        for (let i = 0; i < lobes.length; i++) {
          const lx = lobes[i][0];
          const ly = lobes[i][1];
          const lr = lobes[i][2];
          const g = gctx.createRadialGradient(lx, ly, 1, lx, ly, lr);
          g.addColorStop(0.0,  'rgba(8, 14, 24, 0.28)');
          g.addColorStop(0.45, 'rgba(8, 14, 24, 0.11)');
          g.addColorStop(1.0,  'rgba(8, 14, 24, 0.0)');
          gctx.fillStyle = g;
          gctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
        }
        return c;
      } catch (_) {
        return null;
      }
    }

    const _hd2dCloudSprite = bakeHd2dCloudSprite();
    const CLOUD_COUNT = 3;
    const _cloudX = new Float32Array([260, 1080, 1960]);
    const _cloudY = new Float32Array([220, 640, 1060]);
    let _cloudDirX = 0.85;
    let _cloudDirY = 0.18;

    // HD-2D Visual Polish: Smooth base grass fills + pre-baked 128x128 soft-edged radial turf patches
    const HD2D_BASE_GRASS = {
      Spring: '#253d24',
      Summer: '#1d3222',
      Autumn: '#3a3620',
      Winter: '#1e2b25'
    };

    const _hd2dTurfBlobs = {
      Spring: [
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(26, 48, 25, 0.22)'], [0.55, 'rgba(26, 48, 25, 0.10)'], [1.0, 'rgba(26, 48, 25, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(60, 96, 48, 0.20)'], [0.55, 'rgba(60, 96, 48, 0.09)'], [1.0, 'rgba(60, 96, 48, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(84, 118, 58, 0.17)'], [0.55, 'rgba(84, 118, 58, 0.07)'], [1.0, 'rgba(84, 118, 58, 0.0)']])
      ],
      Summer: [
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(18, 38, 24, 0.22)'], [0.55, 'rgba(18, 38, 24, 0.10)'], [1.0, 'rgba(18, 38, 24, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(42, 74, 42, 0.20)'], [0.55, 'rgba(42, 74, 42, 0.09)'], [1.0, 'rgba(42, 74, 42, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(66, 98, 50, 0.17)'], [0.55, 'rgba(66, 98, 50, 0.07)'], [1.0, 'rgba(66, 98, 50, 0.0)']])
      ],
      Autumn: [
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(48, 42, 22, 0.22)'], [0.55, 'rgba(48, 42, 22, 0.10)'], [1.0, 'rgba(48, 42, 22, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(92, 74, 34, 0.20)'], [0.55, 'rgba(92, 74, 34, 0.09)'], [1.0, 'rgba(92, 74, 34, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(124, 86, 38, 0.17)'], [0.55, 'rgba(124, 86, 38, 0.07)'], [1.0, 'rgba(124, 86, 38, 0.0)']])
      ],
      Winter: [
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(24, 36, 31, 0.20)'], [0.55, 'rgba(24, 36, 31, 0.09)'], [1.0, 'rgba(24, 36, 31, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(48, 66, 58, 0.18)'], [0.55, 'rgba(48, 66, 58, 0.08)'], [1.0, 'rgba(48, 66, 58, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(72, 92, 82, 0.16)'], [0.55, 'rgba(72, 92, 82, 0.07)'], [1.0, 'rgba(72, 92, 82, 0.0)']])
      ],
      Snow: [
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(164, 184, 212, 0.16)'], [0.55, 'rgba(164, 184, 212, 0.07)'], [1.0, 'rgba(164, 184, 212, 0.0)']]),
        bakeHd2dRadialSprite(128, [[0.0, 'rgba(244, 248, 255, 0.16)'], [0.55, 'rgba(244, 248, 255, 0.07)'], [1.0, 'rgba(244, 248, 255, 0.0)']])
      ]
    };

    const _treeTf = { ox: 0, oy: 0, scale: 1 };

    function getTreeVisualTransform(x, y, out) {
      const dst = out || _treeTf;
      const th = tileHash(x * 13 + 7, y * 19 + 11);
      dst.ox = ((th & 0xFF) / 255) * 6.0 - 3.0;
      dst.oy = (((th >>> 8) & 0xFF) / 255) * 6.0 - 3.0;
      dst.scale = Math.min(1.14, Math.max(0.88, 0.88 + (((th >>> 16) & 0xFF) / 255) * 0.26));
      return dst;
    }

    function ensureHd2dBuffers() {
      const wantW = Math.max(1, Math.ceil(((canvas && canvas.width) || 1792) * LIGHT_SCALE));
      const wantH = Math.max(1, Math.ceil(((canvas && canvas.height) || 1088) * LIGHT_SCALE));
      if (_lowLightCanvas && _vignetteCanvas && _hd2dBufW === wantW && _hd2dBufH === wantH) {
        return false;
      }
      if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') {
        return false;
      }
      try {
        if (!_lowLightCanvas) {
          _lowLightCanvas = document.createElement('canvas');
          _lowLightCtx = _lowLightCanvas.getContext && _lowLightCanvas.getContext('2d');
        }
        if (!_vignetteCanvas) {
          _vignetteCanvas = document.createElement('canvas');
          _vignetteCtx = _vignetteCanvas.getContext && _vignetteCanvas.getContext('2d');
        }
        _lowLightCanvas.width = wantW;
        _lowLightCanvas.height = wantH;
        _vignetteCanvas.width = wantW;
        _vignetteCanvas.height = wantH;
        _hd2dBufW = wantW;
        _hd2dBufH = wantH;

        if (_vignetteCtx) {
          _vignetteCtx.clearRect(0, 0, wantW, wantH);
          if (typeof _vignetteCtx.createRadialGradient === 'function') {
            const cx = wantW * 0.5;
            const cy = wantH * 0.5;
            const rOuter = Math.max(wantW, wantH) * 0.72;
            const vGrad = _vignetteCtx.createRadialGradient(cx, cy, rOuter * 0.25, cx, cy, rOuter);
            vGrad.addColorStop(0.0, 'rgba(4, 8, 18, 0.0)');
            vGrad.addColorStop(0.52, 'rgba(4, 8, 18, 0.0)');
            vGrad.addColorStop(0.78, 'rgba(6, 10, 22, 0.16)');
            vGrad.addColorStop(1.0, 'rgba(4, 8, 18, 0.42)');
            _vignetteCtx.fillStyle = vGrad;
            _vignetteCtx.fillRect(0, 0, wantW, wantH);
          }
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    ensureHd2dBuffers();
    if (typeof window !== 'undefined' && window && typeof window.addEventListener === 'function' && !App._hd2dResizeBound) {
      App._hd2dResizeBound = true;
      window.addEventListener('resize', ensureHd2dBuffers);
    }

    // HD-2D Pre-allocated color, shadow, and 56-slot ambient particle pool (zero GC churn)
    const _ambRgb = new Uint8Array(3);
    let _lastAmbKey = -1;
    let _lastAmbFill = 'rgb(255,250,242)';
    const _sunShadow = { dx: 0, dy: 0, alpha: 0 };

    const MAX_ATMOS = 56;
    const _atKind = new Uint8Array(MAX_ATMOS); // 0=off, 1=golden dust mote, 2=river firefly, 3=chimney ember
    const _atX = new Float32Array(MAX_ATMOS);
    const _atY = new Float32Array(MAX_ATMOS);
    const _atVx = new Float32Array(MAX_ATMOS);
    const _atVy = new Float32Array(MAX_ATMOS);
    const _atAge = new Float32Array(MAX_ATMOS);
    const _atMaxAge = new Float32Array(MAX_ATMOS);
    const _atPhase = new Float32Array(MAX_ATMOS);
    const _atSize = new Float32Array(MAX_ATMOS);
    let _atCursor = 0;

    function spawnAtmosParticle(kind, x, y, vx, vy, maxAge, phase, size) {
      let slot = -1;
      for (let i = 0; i < MAX_ATMOS; i++) {
        const idx = (_atCursor + i) % MAX_ATMOS;
        if (_atKind[idx] === 0) { slot = idx; break; }
      }
      if (slot < 0) slot = _atCursor;
      _atCursor = (slot + 1) % MAX_ATMOS;
      _atKind[slot] = kind;
      _atX[slot] = x;
      _atY[slot] = y;
      _atVx[slot] = vx;
      _atVy[slot] = vy;
      _atAge[slot] = 0;
      _atMaxAge[slot] = maxAge > 1 ? maxAge : 120;
      _atPhase[slot] = phase;
      _atSize[slot] = size;
    }

    function computeHd2dAmbientRGB(hour, weather, outRgb) {
      const dst = outRgb || _ambRgb;
      const h = ((typeof hour === 'number' ? hour : 12) % 24 + 24) % 24;
      // Base neutral-warm midday
      let r = 255, g = 250, b = 242;
      if (h < 4.5 || h >= 20.5) {
        // Deep twilight indigo
        r = 56; g = 74; b = 132;
      } else if (h >= 4.5 && h < 6.5) {
        // Night -> Dawn amber-peach
        const t = (h - 4.5) / 2.0;
        const s = t * t * (3 - 2 * t);
        r = 56 + (252 - 56) * s;
        g = 74 + (206 - 74) * s;
        b = 132 + (170 - 132) * s;
      } else if (h >= 6.5 && h < 9.5) {
        // Dawn -> Midday clear
        const t = (h - 6.5) / 3.0;
        const s = t * t * (3 - 2 * t);
        r = 252 + (255 - 252) * s;
        g = 206 + (250 - 206) * s;
        b = 170 + (242 - 170) * s;
      } else if (h >= 16.0 && h < 18.0) {
        // Midday -> Golden Hour amber-peach
        const t = (h - 16.0) / 2.0;
        const s = t * t * (3 - 2 * t);
        r = 255 + (250 - 255) * s;
        g = 250 + (194 - 250) * s;
        b = 242 + (144 - 242) * s;
      } else if (h >= 18.0 && h < 20.5) {
        // Golden Hour -> Night twilight indigo
        const t = (h - 18.0) / 2.5;
        const s = t * t * (3 - 2 * t);
        r = 250 + (56 - 250) * s;
        g = 194 + (74 - 194) * s;
        b = 144 + (132 - 144) * s;
      }
      if (weather === 'Rain') {
        const isNightW = (h < 5.5 || h >= 19.5);
        const tr = isNightW ? 42 : 156;
        const tg = isNightW ? 58 : 174;
        const tb = isNightW ? 102 : 198;
        r = r * 0.28 + tr * 0.72;
        g = g * 0.28 + tg * 0.72;
        b = b * 0.28 + tb * 0.72;
      } else if (weather === 'Snow') {
        const isNightW = (h < 5.5 || h >= 19.5);
        const tr = isNightW ? 56 : 198;
        const tg = isNightW ? 76 : 214;
        const tb = isNightW ? 126 : 234;
        r = r * 0.40 + tr * 0.60;
        g = g * 0.40 + tg * 0.60;
        b = b * 0.40 + tb * 0.60;
      }
      dst[0] = Math.max(0, Math.min(255, r | 0));
      dst[1] = Math.max(0, Math.min(255, g | 0));
      dst[2] = Math.max(0, Math.min(255, b | 0));
      return dst;
    }

    function computeSunShadowVec(hour, weather, out) {
      const dst = out || _sunShadow;
      const h = typeof hour === 'number' ? hour : 12;
      if (h < 5.5 || h > 19.5) {
        dst.dx = 0; dst.dy = 0; dst.alpha = 0;
        return dst;
      }
      const u = (h - 5.5) / 14.0;
      const sunArc = Math.sin(u * Math.PI);
      const len = 0.42 + (1.0 - sunArc) * 1.15;
      dst.dx = (u - 0.5) * 2.0 * len;
      dst.dy = 0.34 + (1.0 - sunArc) * 0.34;
      let a = Math.min(0.22, sunArc * 0.44);
      if (weather === 'Rain' || weather === 'Snow') a *= 0.24;
      dst.alpha = a;
      return dst;
    }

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

    // Age-tiered residential interior helper (Tier 1: D1-19, Tier 2: D20-59, Tier 3: D60+ / Stone & Grand Manors)
    function getEstateInteriorTier(world, est) {
      if (!world || !est || !isPrivateResidentialEstate(est)) return 0;
      const bDay = (est.builtDay && est.builtDay > 0) ? est.builtDay : 1;
      const effAge = Math.max(0, (world.day || 1) - bDay);
      if (effAge >= 60 || est.isStoneManor || (est.renovationTier || 1) >= 2 ||
          (est.tier || 1) >= 4 || (est.stoneWalls > 0 && (est.woodWalls || 0) === 0)) {
        return 3;
      }
      if (effAge >= 20) return 2;
      return 1;
    }

    function getRoomRugStyle(world, est, rm, sig) {
      if (!world || !rm) return 'none';
      const role = (world.getRoomRole && world.getRoomRole(rm.id)) || rm.role || '';
      const iTier = getEstateInteriorTier(world, est);
      if (iTier >= 3 && (role === 'bedchamber' || role === 'hearth' || role === 'common')) {
        if (sig && sig.callingDecor === 'antlers') return 'bearskin';
        if (est && (((est.id * 31 + rm.id * 17) & 3) === 0)) return 'bearskin';
        return 'patterned_carpet';
      }
      if (role === 'bedchamber') return 'woven';
      if (iTier >= 2 && (role === 'hearth' || role === 'common')) return 'woven';
      return 'none';
    }

    function isRoadMaturedToCobble(world, x, y) {
      if (!world || !world.grid || !world.inBounds(x, y)) return false;
      const W = world.w;
      const H = world.h;
      const bDay = world.roadBuiltDayGrid ? world.roadBuiltDayGrid[y * W + x] : 0;
      if (bDay > 0 && ((world.day || 1) - bDay) >= 40) return true;
      const sGrid = world.structureEstateGrid;
      if (sGrid && world.getEstateById) {
        const y0 = Math.max(0, y - 2);
        const y1 = Math.min(H - 1, y + 2);
        const x0 = Math.max(0, x - 2);
        const x1 = Math.min(W - 1, x + 2);
        for (let ny = y0; ny <= y1; ny++) {
          const rOff = ny * W;
          for (let nx = x0; nx <= x1; nx++) {
            const eid = sGrid[rOff + nx];
            if (eid <= 0) continue;
            const est = world.getEstateById(eid);
            if (!est) continue;
            if (Sim.isCivicEstate(est) || est.isStoneManor || (est.renovationTier || 1) >= 2 || (est.tier || 1) >= 4) {
              return true;
            }
          }
        }
      }
      return false;
    }

    function isOldStoneWallTile(world, wx, wy) {
      if (!world || !world.grid || !world.inBounds(wx, wy)) return false;
      const wt = world.grid[wy][wx];
      const T = cfg.TILES;
      if (!wt || (wt.type !== T.STONE_WALL && wt.type !== T.ASHLAR_WALL)) return false;
      let bDay = wt.builtDay > 0 ? wt.builtDay : 0;
      if (bDay <= 0 && world.structureEstateGrid && world.getEstateById) {
        const eid = world.structureEstateGrid[wy * world.w + wx];
        const est = eid > 0 ? world.getEstateById(eid) : null;
        if (est && est.builtDay > 0) bDay = est.builtDay;
      }
      if (bDay <= 0) bDay = 1;
      return ((world.day || 1) - bDay) >= 40;
    }

    function drawWornCobbleGrassWisps(targetCtx, px, py, S, h, season, cN, cS, cW, cE, rw, rh, rx0, ry0) {
      const pal = season === 'Spring' ? GRASS_FRINGE_SPRING
        : (season === 'Autumn' ? GRASS_FRINGE_AUTUMN
          : (season === 'Winter' ? GRASS_FRINGE_WINTER : GRASS_FRINGE_SUMMER));
      targetCtx.fillStyle = pal[1];
      if (!cN) {
        if ((h & 1) === 0) targetCtx.fillRect(rx0 + 2 + (h % Math.max(1, rw - 5)), ry0, 2, 1);
        if ((h & 4) === 0) targetCtx.fillRect(rx0 + 1 + ((h >>> 5) % Math.max(1, rw - 4)), ry0 + 1, 1, 1);
      }
      if (!cS) {
        if ((h & 2) === 0) targetCtx.fillRect(rx0 + 1 + ((h >>> 3) % Math.max(1, rw - 4)), ry0 + rh - 1, 2, 1);
      }
      if (!cW) {
        if ((h & 1) === 1) targetCtx.fillRect(rx0, ry0 + 2 + ((h >>> 4) % Math.max(1, rh - 5)), 1, 2);
      }
      if (!cE) {
        if ((h & 2) === 2) targetCtx.fillRect(rx0 + rw - 1, ry0 + 1 + ((h >>> 6) % Math.max(1, rh - 4)), 1, 2);
      }
      targetCtx.fillStyle = pal[0];
      if (!cN && !cW && (h & 3) === 0) targetCtx.fillRect(rx0, ry0, 2, 1);
      if (!cS && !cE && (h & 3) === 2) targetCtx.fillRect(rx0 + rw - 2, ry0 + rh - 1, 2, 1);
    }

    // HD-2D Terrain Pass 2: Pre-allocated 4-shade low-contrast seasonal turf & snow-drift palettes (zero allocs)
    const HD2D_TURF_SPRING = [
      'rgba(32, 68, 34, 0.22)',
      'rgba(48, 92, 46, 0.16)',
      'rgba(74, 122, 58, 0.14)',
      'rgba(98, 144, 72, 0.15)'
    ];
    const HD2D_TURF_SUMMER = [
      'rgba(20, 48, 28, 0.22)',
      'rgba(34, 70, 38, 0.16)',
      'rgba(54, 96, 48, 0.14)',
      'rgba(76, 118, 56, 0.14)'
    ];
    const HD2D_TURF_AUTUMN = [
      'rgba(56, 48, 24, 0.22)',
      'rgba(78, 66, 30, 0.16)',
      'rgba(108, 86, 38, 0.15)',
      'rgba(132, 96, 44, 0.14)'
    ];
    const HD2D_TURF_WINTER = [
      'rgba(34, 48, 42, 0.20)',
      'rgba(48, 64, 56, 0.16)',
      'rgba(66, 84, 74, 0.14)',
      'rgba(92, 112, 102, 0.14)'
    ];
    const HD2D_SNOW_DRIFT = [
      'rgba(164, 184, 212, 0.18)',
      'rgba(196, 210, 228, 0.12)',
      'rgba(226, 236, 248, 0.10)',
      'rgba(248, 250, 255, 0.16)'
    ];

    function hash2D01(ix, iy) {
      return ((tileHash(ix, iy) & 0xFFFF) * 0.0000152587890625);
    }

    function valueNoise2D(x, y, scale) {
      const inv = scale > 0 ? (1 / scale) : 1;
      const fx = x * inv;
      const fy = y * inv;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const v00 = hash2D01(ix, iy);
      const v10 = hash2D01(ix + 1, iy);
      const v01 = hash2D01(ix, iy + 1);
      const v11 = hash2D01(ix + 1, iy + 1);
      const a = v00 + (v10 - v00) * sx;
      const b = v01 + (v11 - v01) * sx;
      return a + (b - a) * sy;
    }

    function sampleTurfShadeIndex(x, y) {
      const n = valueNoise2D(x, y, 5.5) * 0.68 + valueNoise2D(x + 37, y + 71, 2.3) * 0.32;
      const idx = (n * 4) | 0;
      return idx < 0 ? 0 : (idx > 3 ? 3 : idx);
    }

    function bakeHd2dSmoothTurfLayer(targetCtx, W, H, S, season) {
      if (!targetCtx) return;
      targetCtx.fillStyle = HD2D_BASE_GRASS[season] || HD2D_BASE_GRASS.Summer;
      targetCtx.fillRect(0, 0, W * S, H * S);
      const blobs = _hd2dTurfBlobs[season] || _hd2dTurfBlobs.Summer;
      const step = 4;
      for (let gy = -2; gy <= H + 2; gy += step) {
        for (let gx = -2; gx <= W + 2; gx += step) {
          const gh = tileHash(gx * 7 + 13, gy * 11 + 29);
          const jx = ((gh & 0xFF) / 255 - 0.5) * 3.0;
          const jy = (((gh >>> 8) & 0xFF) / 255 - 0.5) * 3.0;
          const cx = (gx + jx) * S;
          const cy = (gy + jy) * S;
          const r = (2.6 + (((gh >>> 16) & 0xFF) / 255) * 2.9) * S; // 3-6+ tiles wide
          const bIdx = sampleTurfShadeIndex(gx, gy) % blobs.length;
          const blob = blobs[bIdx];
          if (blob && typeof targetCtx.drawImage === 'function') {
            targetCtx.drawImage(blob, cx - r, cy - r, r * 2, r * 2);
          }
        }
      }
    }

    function blitCachedHd2dSmoothTurf(targetCtx, W, H, S, season, minTx, minTy, maxTx, maxTy) {
      if (!targetCtx) return;
      if (_hd2dTurfBaseCanvas && _hd2dTurfBaseCtx) {
        const qw = Math.max(1, Math.ceil((W * S) / 4));
        const qh = Math.max(1, Math.ceil((H * S) / 4));
        if (
          _hd2dTurfBaseW !== W ||
          _hd2dTurfBaseH !== H ||
          _hd2dTurfBaseSeason !== season ||
          _hd2dTurfBaseCanvas.width !== qw ||
          _hd2dTurfBaseCanvas.height !== qh
        ) {
          _hd2dTurfBaseCanvas.width = qw;
          _hd2dTurfBaseCanvas.height = qh;
          bakeHd2dSmoothTurfLayer(_hd2dTurfBaseCtx, W, H, S / 4, season);
          _hd2dTurfBaseW = W;
          _hd2dTurfBaseH = H;
          _hd2dTurfBaseSeason = season;
          _hd2dTurfBaseBakes++;
        }
        const prevSm = targetCtx.imageSmoothingEnabled;
        targetCtx.imageSmoothingEnabled = true;
        if (minTx !== undefined && (minTx > 0 || minTy > 0 || maxTx < W - 1 || maxTy < H - 1)) {
          const sx = (minTx * S) / 4;
          const sy = (minTy * S) / 4;
          const sw = ((maxTx - minTx + 1) * S) / 4;
          const sh = ((maxTy - minTy + 1) * S) / 4;
          targetCtx.drawImage(_hd2dTurfBaseCanvas, sx, sy, sw, sh, minTx * S, minTy * S, (maxTx - minTx + 1) * S, (maxTy - minTy + 1) * S);
        } else {
          targetCtx.drawImage(_hd2dTurfBaseCanvas, 0, 0, W * S, H * S);
        }
        targetCtx.imageSmoothingEnabled = prevSm;
      } else {
        bakeHd2dSmoothTurfLayer(targetCtx, W, H, S, season);
      }
    }

    function drawHd2dTurfNoise(targetCtx, px, py, S, x, y, h, season, snowQ) {
      const blobs = snowQ > 0 ? _hd2dTurfBlobs.Snow : (_hd2dTurfBlobs[season] || _hd2dTurfBlobs.Summer);
      const idx = sampleTurfShadeIndex(x, y) % blobs.length;
      const blob = blobs[idx];
      if (blob && typeof targetCtx.drawImage === 'function') {
        const r = S * 1.45;
        targetCtx.drawImage(blob, px + S * 0.5 - r, py + S * 0.5 - r, r * 2, r * 2);
        return;
      }
      const pal = snowQ > 0
        ? HD2D_SNOW_DRIFT
        : (season === 'Spring' ? HD2D_TURF_SPRING
          : (season === 'Autumn' ? HD2D_TURF_AUTUMN
            : (season === 'Winter' ? HD2D_TURF_WINTER : HD2D_TURF_SUMMER)));
      targetCtx.fillStyle = pal[sampleTurfShadeIndex(x, y)];
      targetCtx.fillRect(px, py, S, S);
    }

    function _isWaterOrBridgeType(tp, T) {
      return tp === T.WATER || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE;
    }

    // 4-bit cardinal land bitmask around a water/bridge tile: N=1, E=2, S=4, W=8
    function getWaterLandBitmask(world, x, y) {
      if (!world || !world.grid || !world.inBounds(x, y)) return 0;
      const T = cfg.TILES;
      const W = world.w;
      const H = world.h;
      let mask = 0;
      if (y > 0 && !_isWaterOrBridgeType(world.grid[y - 1][x].type, T)) mask |= 1;
      if (x + 1 < W && !_isWaterOrBridgeType(world.grid[y][x + 1].type, T)) mask |= 2;
      if (y + 1 < H && !_isWaterOrBridgeType(world.grid[y + 1][x].type, T)) mask |= 4;
      if (x > 0 && !_isWaterOrBridgeType(world.grid[y][x - 1].type, T)) mask |= 8;
      return mask;
    }

    function drawHd2dShorelineBevel(targetCtx, world, x, y, px, py, S, h, tp, season, cellSnow) {
      const T = cfg.TILES;
      const W = world.w;
      const H = world.h;
      const mask = getWaterLandBitmask(world, x, y);
      const landN = (mask & 1) !== 0;
      const landE = (mask & 2) !== 0;
      const landS = (mask & 4) !== 0;
      const landW = (mask & 8) !== 0;
      const pal = season === 'Spring' ? GRASS_FRINGE_SPRING
        : (season === 'Autumn' ? GRASS_FRINGE_AUTUMN
          : (season === 'Winter' ? GRASS_FRINGE_WINTER : GRASS_FRINGE_SUMMER));

      // Shallow-water shoreline rim (lighter/warmer aqua) + faint foam edge along exposed cardinal banks
      const rimOuter = 'rgba(72, 152, 166, 0.34)';
      const rimInner = 'rgba(54, 130, 148, 0.18)';
      const foamCol = 'rgba(224, 246, 255, 0.26)';
      const bankLip = cellSnow > 0.35 ? '#cbd5e1' : pal[1];
      const mudMid = '#5c4d3c';
      const mudDark = '#2c231a';
      const pebA = '#78716c';
      const pebB = '#94a3b8';

      if (landN) {
        const j0 = (h & 1);
        const j1 = (h >>> 1) & 1;
        targetCtx.fillStyle = rimInner; targetCtx.fillRect(px, py + 4, S, 2);
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px, py + 2, S, 2 + j0);
        targetCtx.fillStyle = bankLip;  targetCtx.fillRect(px, py, S, 1);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px, py + 1, S, 1 + j1);
        targetCtx.fillStyle = mudDark;  targetCtx.fillRect(px + (h % 5), py + 2, 6, 1);
        targetCtx.fillStyle = (h & 2) ? pebB : pebA;
        targetCtx.fillRect(px + 2 + ((h >>> 4) % 11), py + 1, 2, 1);
        if ((h & 1) === 0) { targetCtx.fillStyle = foamCol; targetCtx.fillRect(px + 1 + ((h >>> 7) % 9), py + 3 + j0, 4, 1); }
      }
      if (landS) {
        const j0 = (h >>> 2) & 1;
        const j1 = (h >>> 3) & 1;
        targetCtx.fillStyle = rimInner; targetCtx.fillRect(px, py + S - 6, S, 2);
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px, py + S - 4 - j0, S, 2 + j0);
        targetCtx.fillStyle = mudDark;  targetCtx.fillRect(px, py + S - 2 - j1, S, 1 + j1);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px, py + S - 1, S, 1);
        targetCtx.fillStyle = pebA;     targetCtx.fillRect(px + 1 + ((h >>> 6) % 11), py + S - 2, 2, 1);
        if ((h & 2) === 0) { targetCtx.fillStyle = foamCol; targetCtx.fillRect(px + 2 + ((h >>> 9) % 9), py + S - 4 - j0, 4, 1); }
      }
      if (landW) {
        const j0 = (h >>> 4) & 1;
        targetCtx.fillStyle = rimInner; targetCtx.fillRect(px + 4, py, 2, S);
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px + 2, py, 2 + j0, S);
        targetCtx.fillStyle = bankLip;  targetCtx.fillRect(px, py, 1, S);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px + 1, py, 1 + j0, S);
        targetCtx.fillStyle = pebA;     targetCtx.fillRect(px + 1, py + 2 + ((h >>> 5) % 11), 1, 2);
        if ((h & 3) === 1) { targetCtx.fillStyle = foamCol; targetCtx.fillRect(px + 3 + j0, py + 2 + ((h >>> 8) % 9), 1, 4); }
      }
      if (landE) {
        const j0 = (h >>> 5) & 1;
        targetCtx.fillStyle = rimInner; targetCtx.fillRect(px + S - 6, py, 2, S);
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px + S - 4 - j0, py, 2 + j0, S);
        targetCtx.fillStyle = mudDark;  targetCtx.fillRect(px + S - 2 - j0, py, 1 + j0, S);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px + S - 1, py, 1, S);
        targetCtx.fillStyle = pebB;     targetCtx.fillRect(px + S - 2, py + 2 + ((h >>> 7) % 11), 1, 2);
        if ((h & 3) === 2) { targetCtx.fillStyle = foamCol; targetCtx.fillRect(px + S - 4 - j0, py + 2 + ((h >>> 10) % 9), 1, 4); }
      }

      // Rounded inner corner cove fillets (5 -> 4 -> 3 stepped curves remove 90-degree corners)
      if (landN && landW) {
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px + 2, py + 2, 4, 4);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px, py, 4, 2); targetCtx.fillRect(px, py, 2, 4);
        targetCtx.fillStyle = bankLip;  targetCtx.fillRect(px, py, 2, 2);
      }
      if (landN && landE) {
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px + S - 6, py + 2, 4, 4);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px + S - 4, py, 4, 2); targetCtx.fillRect(px + S - 2, py, 2, 4);
        targetCtx.fillStyle = bankLip;  targetCtx.fillRect(px + S - 2, py, 2, 2);
      }
      if (landS && landW) {
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px + 2, py + S - 6, 4, 4);
        targetCtx.fillStyle = mudDark;  targetCtx.fillRect(px, py + S - 2, 4, 2); targetCtx.fillRect(px, py + S - 4, 2, 4);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px, py + S - 2, 2, 2);
      }
      if (landS && landE) {
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px + S - 6, py + S - 6, 4, 4);
        targetCtx.fillStyle = mudDark;  targetCtx.fillRect(px + S - 4, py + S - 2, 4, 2); targetCtx.fillRect(px + S - 2, py + S - 4, 2, 4);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px + S - 2, py + S - 2, 2, 2);
      }

      // Rounded outer bend mud/pebble headland nubs
      const landNW = y > 0 && x > 0 && !_isWaterOrBridgeType(world.grid[y - 1][x - 1].type, T);
      const landNE = y > 0 && x + 1 < W && !_isWaterOrBridgeType(world.grid[y - 1][x + 1].type, T);
      const landSW = y + 1 < H && x > 0 && !_isWaterOrBridgeType(world.grid[y + 1][x - 1].type, T);
      const landSE = y + 1 < H && x + 1 < W && !_isWaterOrBridgeType(world.grid[y + 1][x + 1].type, T);
      if (!landN && !landW && landNW) {
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px, py, 5, 5);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px, py, 3, 3);
        targetCtx.fillStyle = pebB;     targetCtx.fillRect(px + 1, py + 1, 1, 1);
      }
      if (!landN && !landE && landNE) {
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px + S - 5, py, 5, 5);
        targetCtx.fillStyle = mudMid;   targetCtx.fillRect(px + S - 3, py, 3, 3);
        targetCtx.fillStyle = pebB;     targetCtx.fillRect(px + S - 2, py + 1, 1, 1);
      }
      if (!landS && !landW && landSW) {
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px, py + S - 5, 5, 5);
        targetCtx.fillStyle = mudDark;  targetCtx.fillRect(px, py + S - 3, 3, 3);
      }
      if (!landS && !landE && landSE) {
        targetCtx.fillStyle = rimOuter; targetCtx.fillRect(px + S - 5, py + S - 5, 5, 5);
        targetCtx.fillStyle = mudDark;  targetCtx.fillRect(px + S - 3, py + S - 3, 3, 3);
      }

      // Bridge piling shallow-water eddy halos & faint white foam arcs
      if (tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) {
        const horiz = isHorizontalBridgeTile(world, x, y);
        targetCtx.fillStyle = rimOuter;
        if (horiz) {
          targetCtx.fillRect(px + 2, py, 4, 2);
          targetCtx.fillRect(px + S - 6, py, 4, 2);
          targetCtx.fillRect(px + 2, py + S - 2, 4, 2);
          targetCtx.fillRect(px + S - 6, py + S - 2, 4, 2);
        } else {
          targetCtx.fillRect(px, py + 2, 2, 4);
          targetCtx.fillRect(px, py + S - 6, 2, 4);
          targetCtx.fillRect(px + S - 2, py + 2, 2, 4);
          targetCtx.fillRect(px + S - 2, py + S - 6, 2, 4);
        }
        targetCtx.fillStyle = foamCol;
        if (horiz) {
          targetCtx.fillRect(px + 3, py + S - 2, 3, 1);
          targetCtx.fillRect(px + S - 5, py + S - 2, 3, 1);
        } else {
          targetCtx.fillRect(px + S - 2, py + 3, 1, 3);
          targetCtx.fillRect(px + S - 2, py + S - 5, 1, 3);
        }
      }
    }

    // Soft deterministic 1-2px grass-tuft overhang along road edges bordering grass
    function drawHd2dRoadGrassOverhang(targetCtx, world, x, y, px, py, S, h, season, cellSnow, cN, cS, cW, cE, rx0, ry0, rw, rh) {
      if (cellSnow >= 0.45 || !world || !world.grid) return;
      const W = world.w;
      const H = world.h;
      const pal = season === 'Spring' ? GRASS_FRINGE_SPRING
        : (season === 'Autumn' ? GRASS_FRINGE_AUTUMN
          : (season === 'Winter' ? GRASS_FRINGE_WINTER : GRASS_FRINGE_SUMMER));
      const cDark = pal[0];
      const cMid = pal[1];
      const cLight = pal[2];

      if (!cN && y > 0 && isGrassFringeSource(world.grid[y - 1][x], (y - 1) * W + x, world)) {
        for (let i = 0; i < 3; i++) {
          const tx = rx0 + 1 + ((h >>> (i * 3)) % Math.max(1, rw - 3));
          const len = 1 + ((h >>> (i * 2 + 1)) & 1);
          targetCtx.fillStyle = i === 1 ? cLight : cMid;
          targetCtx.fillRect(tx, ry0, 2, len);
          targetCtx.fillStyle = cDark;
          targetCtx.fillRect(tx, ry0 + len, 1, 1);
        }
      }
      if (!cS && y + 1 < H && isGrassFringeSource(world.grid[y + 1][x], (y + 1) * W + x, world)) {
        for (let i = 0; i < 3; i++) {
          const tx = rx0 + 1 + ((h >>> (i * 3 + 5)) % Math.max(1, rw - 3));
          const len = 1 + ((h >>> (i * 2 + 7)) & 1);
          targetCtx.fillStyle = i === 0 ? cLight : cMid;
          targetCtx.fillRect(tx, ry0 + rh - len, 2, len);
          targetCtx.fillStyle = cDark;
          targetCtx.fillRect(tx + 1, ry0 + rh - len - 1, 1, 1);
        }
      }
      if (!cW && x > 0 && isGrassFringeSource(world.grid[y][x - 1], y * W + x - 1, world)) {
        for (let i = 0; i < 3; i++) {
          const ty = ry0 + 1 + ((h >>> (i * 3 + 9)) % Math.max(1, rh - 3));
          const len = 1 + ((h >>> (i * 2 + 11)) & 1);
          targetCtx.fillStyle = i === 2 ? cLight : cMid;
          targetCtx.fillRect(rx0, ty, len, 2);
          targetCtx.fillStyle = cDark;
          targetCtx.fillRect(rx0 + len, ty, 1, 1);
        }
      }
      if (!cE && x + 1 < W && isGrassFringeSource(world.grid[y][x + 1], y * W + x + 1, world)) {
        for (let i = 0; i < 3; i++) {
          const ty = ry0 + 1 + ((h >>> (i * 3 + 13)) % Math.max(1, rh - 3));
          const len = 1 + ((h >>> (i * 2 + 15)) & 1);
          targetCtx.fillStyle = i === 1 ? cLight : cMid;
          targetCtx.fillRect(rx0 + rw - len, ty, len, 2);
          targetCtx.fillStyle = cDark;
          targetCtx.fillRect(rx0 + rw - len - 1, ty + 1, 1, 1);
        }
      }
    }

    function drawWornCobbleRoad(targetCtx, world, x, y, px, py, S, h, cellSnow, season, variant) {
      const T = cfg.TILES;
      const W = world.w;
      const H = world.h;
      targetCtx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.GRASS * S, S, S, px, py, S, S);
      if (App.hd2dAtmosphere !== false && cellSnow < 0.45) {
        // Leave smooth baked turf visible under verges
      }
      const isRoadJoin = (tx, ty) => {
        if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
        const nt = world.grid[ty][tx].type;
        const nr = world.roadGrid ? world.roadGrid[ty * W + tx] : 0;
        return nt === T.COBBLE_ROAD || nt === T.PACKED_ROAD || nt === T.WOOD_GATE || nr > 0 || Sim.isAnyDoorTile(nt) || nt === T.WOOD_BRIDGE || nt === T.STONE_BRIDGE;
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
      const bevNW = !cN && !cW;
      const bevNE = !cN && !cE;
      const bevSW = !cS && !cW;
      const bevSE = !cS && !cE;

      // Soft loamy-earth mortar bed
      targetCtx.fillStyle = 'rgba(48, 40, 31, 0.78)';
      if (bevNW || bevNE || bevSW || bevSE) {
        targetCtx.fillRect(rx0 + 2, ry0, Math.max(0, rw - 4), rh);
        targetCtx.fillRect(rx0, ry0 + 2, rw, Math.max(0, rh - 4));
        if (!bevNW) targetCtx.fillRect(rx0, ry0, 2, 2);
        if (!bevNE) targetCtx.fillRect(rx0 + rw - 2, ry0, 2, 2);
        if (!bevSW) targetCtx.fillRect(rx0, ry0 + rh - 2, 2, 2);
        if (!bevSE) targetCtx.fillRect(rx0 + rw - 2, ry0 + rh - 2, 2, 2);
      } else {
        targetCtx.fillRect(rx0, ry0, rw, rh);
      }

      // Aged, weathered rounded cobblestone courses
      const seamTop = Math.max(3, Math.min(rh - 3, rh >> 1));
      const seamA = Math.max(3, Math.min(rw - 4, (rw >> 1) + ((h & 1) ? 1 : -1)));
      const seamB = Math.max(3, Math.min(rw - 4, (rw >> 1) + ((h & 2) ? -1 : 1)));
      targetCtx.fillStyle = (h & 1) ? '#57534e' : '#635d56';
      targetCtx.fillRect(rx0 + (bevNW ? 2 : 1), ry0 + 1, Math.max(2, seamA - (bevNW ? 3 : 2)), Math.max(2, seamTop - 2));
      targetCtx.fillStyle = (h & 2) ? '#6d665d' : '#57534e';
      targetCtx.fillRect(rx0 + seamA, ry0 + 1, Math.max(2, rw - seamA - (bevNE ? 2 : 1)), Math.max(2, seamTop - 2));
      targetCtx.fillStyle = (h & 4) ? '#4b4844' : '#635d56';
      targetCtx.fillRect(rx0 + (bevSW ? 2 : 1), ry0 + seamTop, Math.max(2, seamB - (bevSW ? 3 : 2)), Math.max(2, rh - seamTop - 1));
      targetCtx.fillStyle = (h & 1) ? '#635d56' : '#57534e';
      targetCtx.fillRect(rx0 + seamB, ry0 + seamTop, Math.max(2, rw - seamB - (bevSE ? 2 : 1)), Math.max(2, rh - seamTop - 1));

      // Subtle worn crown highlights
      targetCtx.fillStyle = 'rgba(214, 211, 209, 0.14)';
      targetCtx.fillRect(rx0 + 2, ry0 + 2, Math.max(2, seamA - 4), 1);
      targetCtx.fillRect(rx0 + seamB + 1, ry0 + seamTop + 1, Math.max(1, rw - seamB - 4), 1);

      // Subtle grassy curb wisps along exposed borders
      if (cellSnow < 0.25) {
        drawWornCobbleGrassWisps(targetCtx, px, py, S, h, season, cN, cS, cW, cE, rw, rh, rx0, ry0);
      }
      if (App.hd2dAtmosphere !== false) {
        drawHd2dRoadGrassOverhang(targetCtx, world, x, y, px, py, S, h, season, cellSnow, cN, cS, cW, cE, rx0, ry0, rw, rh);
      }

      if (cellSnow > 0.08) {
        targetCtx.globalAlpha = Math.min(0.55, 0.20 + cellSnow * 0.38);
        targetCtx.fillStyle = '#cbd5e1';
        targetCtx.fillRect(rx0 + 1, ry0 + seamTop - 1, Math.max(2, rw - 2), 1);
        targetCtx.fillRect(rx0 + seamA - 1, ry0 + 1, 1, Math.max(2, seamTop - 1));
        targetCtx.globalAlpha = 1.0;
      }
    }

    function drawSubtleGroundDecals(targetCtx, world, x, y, px, py, S, h, tp, roadKind, snowQ, season) {
      if (snowQ >= 6 || !world || !world.grid) return;
      const T = cfg.TILES;
      if (tp === T.WATER || tp === T.CLIFF || Sim.isWallTile(tp)) return;
      const W = world.w;
      const H = world.h;
      const tile = world.grid[y][x];
      if (!tile || tile.isIndoors || tile.onFire) return;
      const isWin = season === 'Winter';
      const isAut = season === 'Autumn';

      // Tiny deterministic grass tufts on open grass (dialed back ~70% + noise-clustered in HD-2D mode)
      if (tp === T.GRASS && roadKind === 0 && (tile.traffic || 0) < 0.35 && snowQ < 4) {
        if (App.hd2dAtmosphere !== false) {
          if ((h % 15) === 0 && valueNoise2D(x + 41, y + 17, 4.8) > 0.58) {
            const tx = px + 2 + ((h >>> 5) % 10);
            const ty = py + 3 + ((h >>> 9) % 10);
            targetCtx.fillStyle = 'rgba(10, 18, 12, 0.16)';
            targetCtx.fillRect(tx, ty + 2, 3, 1);
            targetCtx.fillStyle = isWin ? 'rgba(66, 86, 74, 0.38)' : (isAut ? 'rgba(116, 98, 52, 0.38)' : 'rgba(36, 62, 34, 0.42)');
            targetCtx.fillRect(tx, ty, 1, 2);
            targetCtx.fillRect(tx + 2, ty + 1, 1, 1);
            targetCtx.fillStyle = isWin ? 'rgba(84, 106, 92, 0.34)' : (isAut ? 'rgba(138, 114, 58, 0.34)' : 'rgba(62, 92, 48, 0.38)');
            targetCtx.fillRect(tx + 1, ty, 1, 2);
          }
        } else {
          const gm = h % 9;
          if (gm === 0 || gm === 4) {
            const tx = px + 2 + ((h >>> 5) % 10);
            const ty = py + 3 + ((h >>> 9) % 10);
            targetCtx.fillStyle = 'rgba(10, 18, 12, 0.28)';
            targetCtx.fillRect(tx, ty + 2, 3, 1);
            targetCtx.fillStyle = isWin ? '#4b6052' : (isAut ? '#7f6c38' : '#3f6a37');
            targetCtx.fillRect(tx, ty, 1, 2);
            targetCtx.fillRect(tx + 2, ty + 1, 1, 1);
            targetCtx.fillStyle = isWin ? '#64796a' : (isAut ? '#9d8242' : '#5f9149');
            targetCtx.fillRect(tx + 1, ty, 1, 2);
          }
        }
      }

      // Optional sparse Gentle Forest transparent wildflower tuft on open warm-season grass
      if (!isWin && tp === T.GRASS && roadKind === 0 && snowQ < 2 && (h % 35) === 11 &&
          App.spriteEnvironment !== false && Sim.Sprites && Sim.Sprites.drawEnvWildflower) {
        Sim.Sprites.drawEnvWildflower(targetCtx, px + 2 + ((h >>> 4) % 4), py + 2 + ((h >>> 8) % 4), h, season);
      }

      // Sparse pebble clusters on dirt or grass near stone/roads/cliffs
      if (roadKind === 0 && snowQ < 5 && (tp === T.DIRT || tp === T.GRASS)) {
        const pm = h % 13;
        if (pm === 2 || pm === 7) {
          let showPebble = (tp === T.DIRT);
          if (!showPebble) {
            const nearHard = (y > 0 && (world.grid[y - 1][x].type === T.CLIFF || world.grid[y - 1][x].type === T.STONE_WALL || world.grid[y - 1][x].type === T.ASHLAR_WALL || (world.roadGrid && world.roadGrid[(y - 1) * W + x] > 0))) ||
              (y + 1 < H && (world.grid[y + 1][x].type === T.CLIFF || world.grid[y + 1][x].type === T.STONE_WALL || (world.roadGrid && world.roadGrid[(y + 1) * W + x] > 0))) ||
              (x > 0 && (world.grid[y][x - 1].type === T.STONE_WALL || (world.roadGrid && world.roadGrid[y * W + x - 1] > 0))) ||
              (x + 1 < W && (world.grid[y][x + 1].type === T.STONE_WALL || (world.roadGrid && world.roadGrid[y * W + x + 1] > 0)));
            showPebble = nearHard;
          }
          if (showPebble) {
            const qx = px + 2 + ((h >>> 4) % 10);
            const qy = py + 3 + ((h >>> 8) % 9);
            targetCtx.fillStyle = '#334155';
            targetCtx.fillRect(qx, qy + 1, 2, 1);
            targetCtx.fillStyle = '#64748b';
            targetCtx.fillRect(qx, qy, 2, 1);
            targetCtx.fillStyle = '#94a3b8';
            targetCtx.fillRect(qx + 3, qy + 1, 1, 1);
          }
        }
      }

      // Subtle moss accents hugging the outer base of old stone walls (40+ days old)
      const mossDark = isWin ? '#2b3d32' : '#2d4a2b';
      const mossMid = isWin ? '#35483b' : '#3f6a37';
      const mossLight = isWin ? '#465d4d' : '#527c44';
      if (y > 0 && isOldStoneWallTile(world, x, y - 1)) {
        const mx1 = px + 1 + ((h >>> 2) % 5);
        const mx2 = px + 8 + ((h >>> 6) % 5);
        targetCtx.fillStyle = mossDark;
        targetCtx.fillRect(mx1, py, 3, 2);
        targetCtx.fillStyle = mossMid;
        targetCtx.fillRect(mx1 + 1, py, 2, 1);
        targetCtx.fillStyle = mossMid;
        targetCtx.fillRect(mx2, py, 3, 1);
        targetCtx.fillStyle = mossLight;
        targetCtx.fillRect(mx2 + 1, py, 1, 1);
      }
      if ((h & 1) === 0 && x > 0 && isOldStoneWallTile(world, x - 1, y)) {
        targetCtx.fillStyle = mossDark;
        targetCtx.fillRect(px, py + 2 + ((h >>> 3) % 10), 2, 2);
        targetCtx.fillStyle = mossMid;
        targetCtx.fillRect(px, py + 2 + ((h >>> 3) % 10), 1, 2);
      }
      if ((h & 1) === 1 && x + 1 < W && isOldStoneWallTile(world, x + 1, y)) {
        targetCtx.fillStyle = mossDark;
        targetCtx.fillRect(px + S - 2, py + 3 + ((h >>> 5) % 9), 2, 2);
        targetCtx.fillStyle = mossMid;
        targetCtx.fillRect(px + S - 1, py + 3 + ((h >>> 5) % 9), 1, 2);
      }
    }

    function getRoomRugRect(world, rmObj) {
      if (!world || !world.grid || !rmObj) return null;
      const role = (world.getRoomRole && world.getRoomRole(rmObj.id)) || rmObj.role || '';
      const eObj = (rmObj.estateId > 0 && world.getEstateById) ? world.getEstateById(rmObj.estateId) : null;
      const iTier = getEstateInteriorTier(world, eObj);
      let eligible = role === 'bedchamber';
      if (!eligible && (role === 'hearth' || role === 'common')) {
        if (iTier >= 2 || (eObj && (eObj.renovationTier || 1) >= 3)) eligible = true;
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
      // Compact Tier 2/3 cottage fallback (2x1, 1x2, or 1x1 strictly clear of doors/beds/hearths)
      if (!found && iTier >= 2 && (role === 'hearth' || role === 'common' || role === 'bedchamber')) {
        const smallTemplates = rw >= rh ? [[2, 1], [1, 2], [1, 1]] : [[1, 2], [2, 1], [1, 1]];
        const rCx = rmObj.minX + ((rw - 1) * 0.5);
        const rCy = rmObj.minY + ((rh - 1) * 0.5);
        for (let ti = 0; ti < smallTemplates.length && !found; ti++) {
          const tw = smallTemplates[ti][0];
          const th = smallTemplates[ti][1];
          if (tw > rw || th > rh) continue;
          let bestOff = 999;
          for (let ry = rmObj.minY; ry <= rmObj.maxY - th + 1; ry++) {
            for (let rx = rmObj.minX; rx <= rmObj.maxX - tw + 1; rx++) {
              if (!isRectClearForRug(world, rmObj, rx, ry, tw, th)) continue;
              let nearDoor = false;
              for (let dy = 0; dy < th && !nearDoor; dy++) {
                for (let dx = 0; dx < tw && !nearDoor; dx++) {
                  if (_isOrthAdjacentToDoor(world, rx + dx, ry + dy)) nearDoor = true;
                }
              }
              if (nearDoor) continue;
              const offD = Math.abs((rx + (tw - 1) * 0.5) - rCx) + Math.abs((ry + (th - 1) * 0.5) - rCy);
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

    function drawTier3PatternedCarpet(targetCtx, px, py, S, rIdx, mask) {
      drawSeamlessBedchamberRug(targetCtx, px, py, S, rIdx, mask);
      const hasN = (mask & 1) !== 0;
      const hasE = (mask & 2) !== 0;
      const hasS = (mask & 4) !== 0;
      const hasW = (mask & 8) !== 0;
      // Rich damask gold corner medallions & inner brocade diamond accents
      targetCtx.fillStyle = '#d4af37';
      if (!hasN && !hasW) targetCtx.fillRect(px + 2, py + 2, 2, 2);
      if (!hasN && !hasE) targetCtx.fillRect(px + S - 4, py + 2, 2, 2);
      if (!hasS && !hasW) targetCtx.fillRect(px + 2, py + S - 4, 2, 2);
      if (!hasS && !hasE) targetCtx.fillRect(px + S - 4, py + S - 4, 2, 2);
      targetCtx.fillStyle = 'rgba(251, 191, 36, 0.42)';
      if (!hasN) targetCtx.fillRect(px + (hasW ? 0 : 4), py + 4, (hasE ? S : S - 4) - (hasW ? 0 : 4), 1);
      if (!hasS) targetCtx.fillRect(px + (hasW ? 0 : 4), py + S - 5, (hasE ? S : S - 4) - (hasW ? 0 : 4), 1);
      targetCtx.fillStyle = 'rgba(253, 230, 138, 0.28)';
      targetCtx.fillRect(px + 7, py + 6, 2, 4);
      targetCtx.fillRect(px + 6, py + 7, 4, 2);
    }

    function drawBearskinPelt(targetCtx, rect, S) {
      if (!targetCtx || !rect) return;
      const px = rect.x0 * S;
      const py = rect.y0 * S;
      const pw = rect.w * S;
      const ph = rect.h * S;
      // Soft contact shadow
      targetCtx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      targetCtx.fillRect(px + 2, py + 4, pw - 4, ph - 5);
      // Four splayed paws near corners
      targetCtx.fillStyle = '#2b1810';
      targetCtx.fillRect(px + 1, py + 1, 5, 4);
      targetCtx.fillRect(px + pw - 6, py + 1, 5, 4);
      targetCtx.fillRect(px + 1, py + ph - 5, 5, 4);
      targetCtx.fillRect(px + pw - 6, py + ph - 5, 5, 4);
      // Main dark-umber pelt silhouette
      targetCtx.fillStyle = '#2b1810';
      targetCtx.fillRect(px + 3, py + 2, pw - 6, ph - 4);
      targetCtx.fillStyle = '#4a2c1d';
      targetCtx.fillRect(px + 4, py + 3, pw - 8, ph - 6);
      // Plush inner fur dorsal stripe
      targetCtx.fillStyle = '#633d28';
      targetCtx.fillRect(px + 6, py + 5, Math.max(2, pw - 12), Math.max(2, ph - 10));
      targetCtx.fillStyle = '#7c4d33';
      targetCtx.fillRect(px + Math.floor(pw * 0.42), py + 6, Math.max(2, Math.floor(pw * 0.16)), Math.max(2, ph - 12));
      // Subtle bear head & ears at north edge
      const hx = px + Math.floor(pw * 0.5) - 3;
      const hy = py + 1;
      targetCtx.fillStyle = '#2b1810';
      targetCtx.fillRect(hx, hy, 6, 4);
      targetCtx.fillStyle = '#5c3418';
      targetCtx.fillRect(hx + 1, hy + 1, 4, 2);
      targetCtx.fillRect(hx - 1, hy, 2, 2);
      targetCtx.fillRect(hx + 5, hy, 2, 2);
      targetCtx.fillStyle = '#0f172a';
      targetCtx.fillRect(hx + 2, hy + 2, 2, 1);
    }

    // v2.8.8: Pre-allocated zero-GC dollhouse interior & trait yard flair buffers
    const _estSig = {
      hasGreenThumb: false,
      hasHoarder: false,
      hasParanoid: false,
      toolRank: 0, // 0=none, 1=stone_axe, 2=iron_axe, 3=iron_blade
      hasLeather: false,
      hasBottle: false,
      storedWood: 0,
      callingDecor: ''
    };
    const _tmpXY = { x: -1, y: -1 };
    const _tmpXY2 = { x: -1, y: -1 };
    const _tmpXY3 = { x: -1, y: -1 };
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

    function _callingToDecor(calling) {
      if (calling === 'Hunter') return 'antlers';
      if (calling === 'Watchman') return 'weapon_rack';
      if (calling === 'Healer' || calling === 'Alchemist') return 'hanging_herbs';
      if (calling === 'Sleuth' || calling === 'Hearth Priest') return 'scroll_shelf';
      if (calling === 'Mason' || calling === 'Blacksmith') return 'tool_rack';
      return '';
    }

    function _recordNpcDollhouseSig(n, out) {
      if (!n || !n.alive) return;
      if (!out.callingDecor && n.calling) {
        const cd = _callingToDecor(n.calling);
        if (cd) out.callingDecor = cd;
      }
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
      sig.callingDecor = '';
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
      const cozy = (App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isCozyReady && Sim.Sprites.isCozyReady()) ? Sim.Sprites : null;
      if (cozy) {
        const CR = cozy.COZY_RECTS;
        cozy.drawCozyProp(targetCtx, CR.STOOL, px + 5, py + 0, 6, 7);
        cozy.drawCozyProp(targetCtx, CR.STOOL, px + 0, py + 5, 5, 6);
        cozy.drawCozyProp(targetCtx, CR.STOOL, px + 11, py + 5, 5, 6);
        cozy.drawCozyProp(targetCtx, CR.TABLE, px + 2, py + 2, 12, 13);
        cozy.drawCozyProp(targetCtx, CR.BREAD, px + 3, py + 4, 5, 4);
        cozy.drawCozyProp(targetCtx, CR.MUG, px + 9, py + 4, 4, 5);
        return;
      }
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

    function findRoomNorthWallDecorTile(world, est, rm, excludeX, excludeY, outXY) {
      const res = outXY || _tmpXY3;
      res.x = -1;
      res.y = -1;
      if (!world || !world.grid || !isPrivateResidentialEstate(est) || !rm) return false;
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
          if (x === excludeX && y === excludeY) continue;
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

    function drawNorthWallSconceOrShelf(targetCtx, px, py, S, variant) {
      const cozy = (App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isCozyReady && Sim.Sprites.isCozyReady()) ? Sim.Sprites : null;
      if (cozy) {
        const rect = (variant & 1) === 0 ? cozy.COZY_RECTS.PAINTING : cozy.COZY_RECTS.PORTRAIT;
        cozy.drawCozyProp(targetCtx, rect, px + 3, py + 4, 10, 10);
        return;
      }
      const k = S / 16;
      const p = (x, y, w, h, col) => {
        targetCtx.fillStyle = col;
        targetCtx.fillRect(px + x * k, py + y * k, w * k, h * k);
      };
      if ((variant & 1) === 0) {
        // Small wooden north-wall shelf with ceramic mug & folded cloth/book
        p(3, 11, 10, 2, '#1e120a');
        p(4, 11, 8, 1, '#92400e');
        p(5, 9, 2, 2, '#d6d3d1');
        p(6, 9, 1, 1, '#94a3b8');
        p(8, 8, 3, 3, '#7f1d1d');
        p(9, 9, 1, 1, '#fef3c7');
      } else {
        // Wrought-iron wall sconce with warm beeswax candle
        p(6, 10, 4, 4, '#1e293b');
        p(7, 8, 2, 5, '#475569');
        p(7, 6, 2, 3, '#fef3c7');
        p(7, 4, 2, 2, '#fbbf24');
        p(7, 4, 1, 1, '#fef08a');
      }
    }

    function drawCallingNorthWallDecor(targetCtx, px, py, S, decorKind) {
      const k = S / 16;
      const p = (x, y, w, h, col) => {
        targetCtx.fillStyle = col;
        targetCtx.fillRect(px + x * k, py + y * k, w * k, h * k);
      };
      if (decorKind === 'antlers') {
        // Hunter: oak trophy plaque with branching stag antlers
        p(5, 9, 6, 5, '#1e120a');
        p(6, 10, 4, 3, '#5c280b');
        p(7, 10, 2, 2, '#e7e5e4');
        p(4, 8, 3, 1, '#d6d3d1'); p(3, 7, 1, 2, '#e7e5e4'); p(4, 6, 1, 2, '#e7e5e4');
        p(9, 8, 3, 1, '#d6d3d1'); p(12, 7, 1, 2, '#e7e5e4'); p(11, 6, 1, 2, '#e7e5e4');
      } else if (decorKind === 'weapon_rack') {
        // Watchman: steel blade & round iron-rimmed buckler
        p(2, 9, 12, 2, '#1e120a');
        p(3, 9, 10, 1, '#784824');
        p(4, 10, 2, 5, '#64748b'); p(4, 10, 1, 4, '#cbd5e1'); p(3, 11, 4, 1, '#475569');
        p(9, 9, 4, 4, '#1e293b'); p(10, 10, 2, 2, '#94a3b8'); p(10, 10, 1, 1, '#e2e8f0');
      } else if (decorKind === 'hanging_herbs') {
        // Healer / Alchemist: drying rail with 3 tied herb bundles
        p(2, 8, 12, 2, '#1e120a');
        p(3, 8, 10, 1, '#784824');
        p(3, 10, 2, 4, '#15803d'); p(4, 10, 1, 3, '#4ade80'); p(3, 10, 2, 1, '#d97706');
        p(7, 10, 2, 4, '#5b21b6'); p(8, 10, 1, 3, '#a78bfa'); p(7, 10, 2, 1, '#d97706');
        p(11, 10, 2, 4, '#166534'); p(11, 10, 1, 3, '#86efac'); p(11, 10, 2, 1, '#d97706');
      } else if (decorKind === 'scroll_shelf') {
        // Sleuth / Hearth Priest: two-tier parchment scroll shelf with wax seal
        p(2, 7, 12, 7, '#1e120a');
        p(3, 8, 10, 2, '#5c280b');
        p(3, 11, 10, 2, '#5c280b');
        p(4, 8, 4, 2, '#fef3c7'); p(5, 8, 1, 2, '#d97706');
        p(9, 8, 3, 2, '#fef3c7'); p(10, 9, 1, 1, '#dc2626');
        p(4, 11, 3, 2, '#92400e'); p(8, 11, 4, 2, '#e7e5e4');
      } else if (decorKind === 'tool_rack') {
        // Mason / Blacksmith: pegboard with hammer, chisel & iron tongs
        p(2, 8, 12, 2, '#1e120a');
        p(3, 8, 10, 1, '#64748b');
        p(4, 10, 1, 4, '#78350f'); p(3, 10, 3, 2, '#cbd5e1');
        p(8, 10, 1, 4, '#94a3b8'); p(8, 13, 1, 1, '#e2e8f0');
        p(11, 10, 2, 4, '#475569'); p(11, 10, 1, 3, '#cbd5e1');
      } else {
        // Tier 3 woven tapestry fallback
        p(4, 7, 8, 7, '#1e120a');
        p(5, 8, 6, 5, '#7f1d1d');
        p(5, 8, 6, 1, '#fbbf24');
        p(7, 9, 2, 3, '#d4af37');
      }
    }

    function bakeEstateDollhouseDetails(targetCtx, S, season, minTx, minTy, maxTx, maxTy) {
      const world = App.world;
      if (!world || !world.grid) return;
      const dtGrid = ensureDiningTableGrid(world);
      const W = world.w;
      const H = world.h;
      const partial = minTx !== undefined && (minTx > 0 || minTy > 0 || maxTx < W - 1 || maxTy < H - 1);
      if (dtGrid) {
        if (partial) {
          for (let y = minTy; y <= maxTy; y++) {
            const off = y * W;
            for (let x = minTx; x <= maxTx; x++) dtGrid[off + x] = 0;
          }
        } else {
          dtGrid.fill(0);
        }
      }
      _diningTableWorldRef = world;
      const estates = world.estates;
      if (!estates || estates.length === 0 || !targetCtx) return;

      const sGrid = world.structureEstateGrid;
      for (let ei = 0; ei < estates.length; ei++) {
        const est = estates[ei];
        if (!isPrivateResidentialEstate(est)) continue;
        if (partial && (est.maxX + 2 < minTx || est.minX - 2 > maxTx || est.maxY + 2 < minTy || est.minY - 2 > maxTy)) continue;
        const sig = collectEstateDollhouseSignals(world, est, App.npcs, _estSig);
        const iTier = getEstateInteriorTier(world, est);

        // 1. Zero-footprint interior dining table & tucked stools (max 1 per eligible estate)
        if (findEstateDiningTableTile(world, est, _tmpXY)) {
          if (dtGrid) dtGrid[_tmpXY.y * W + _tmpXY.x] = 1;
          drawInteriorDiningTable(targetCtx, _tmpXY.x * S, _tmpXY.y * S, S);
        }

        // 2. North-wall inventory wall rack + Tier 2/3 age-tiered north-wall decor
        if (est.roomIds) {
          let placedCallingDecor = false;
          for (let ri = 0; ri < est.roomIds.length; ri++) {
            const rm = world.rooms && world.rooms[est.roomIds[ri] - 1];
            if (!rm) continue;
            let rackX = -1;
            let rackY = -1;
            if ((sig.toolRank > 0 || sig.hasLeather || sig.hasBottle) && findRoomNorthWallRackTile(world, est, rm, _tmpXY2)) {
              rackX = _tmpXY2.x;
              rackY = _tmpXY2.y;
              drawNorthWallRack(targetCtx, rackX * S, rackY * S, S, sig);
            }
            if (iTier >= 2) {
              const rRole = (world.getRoomRole && world.getRoomRole(rm.id)) || rm.role || '';
              if (rRole === 'hearth' || rRole === 'bedchamber' || rRole === 'common') {
                if (findRoomNorthWallDecorTile(world, est, rm, rackX, rackY, _tmpXY3)) {
                  if (iTier >= 3 && !placedCallingDecor) {
                    drawCallingNorthWallDecor(targetCtx, _tmpXY3.x * S, _tmpXY3.y * S, S, sig.callingDecor || 'tapestry');
                    placedCallingDecor = true;
                  } else {
                    drawNorthWallSconceOrShelf(targetCtx, _tmpXY3.x * S, _tmpXY3.y * S, S, (est.id + ri) & 1);
                  }
                }
              }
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
      drawActivePlaceableAnims, drawSpecialGuestOverlays, drawMarketDay, drawTomatoThrows, drawScorchMarks,
      drawDroppedCoins, drawPatrolSurgeOverlay, drawSmiteStrikes, drawIndustrialWorkshops,
      drawLaundryLines,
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
    const fSeed = (App.frameCounter || 0) + tx * 31 + ty * 97;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + (detRand01(fSeed + k * 7, k * 13) - 0.5) * 0.35;
      const spd = 0.55 + detRand01(fSeed + k * 11, k * 19 + 3) * 1.15;
      const life = 26 + Math.floor(detRand01(fSeed + k * 17, k * 23 + 5) * 13);
      const sz = 1.6 + detRand01(fSeed + k * 29, k * 31 + 7) * 1.0;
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

  // Visual Overhaul Pass 1: Pre-allocated static palettes (zero per-tile/per-frame allocations, zero Math.random)
  const GRASS_FRINGE_SPRING = ['#1d321c', '#2b4728', '#365830'];
  const GRASS_FRINGE_SUMMER = ['#152319', '#203526', '#2a442f'];
  const GRASS_FRINGE_AUTUMN = ['#2d2d1d', '#3e3b24', '#504728'];
  const GRASS_FRINGE_WINTER = ['#161f1a', '#202c24', '#29372d'];

  const AO_SOUTH_WALL_ALPHAS = [
    'rgba(4,6,10,0.34)', 'rgba(4,6,10,0.23)', 'rgba(4,6,10,0.14)', 'rgba(4,6,10,0.08)', 'rgba(4,6,10,0.03)'
  ];
  const AO_EAST_WALL_ALPHAS = [
    'rgba(4,6,10,0.22)', 'rgba(4,6,10,0.14)', 'rgba(4,6,10,0.07)', 'rgba(4,6,10,0.03)'
  ];
  const AO_CLIFF_SOUTH_ALPHAS = [
    'rgba(4,6,10,0.46)', 'rgba(4,6,10,0.34)', 'rgba(4,6,10,0.23)', 'rgba(4,6,10,0.14)', 'rgba(4,6,10,0.07)', 'rgba(4,6,10,0.03)'
  ];
  const AO_CLIFF_EAST_ALPHAS = [
    'rgba(4,6,10,0.28)', 'rgba(4,6,10,0.18)', 'rgba(4,6,10,0.10)', 'rgba(4,6,10,0.04)'
  ];
  const AO_DOOR_SOUTH_ALPHAS = ['rgba(4,6,10,0.22)', 'rgba(4,6,10,0.12)', 'rgba(4,6,10,0.05)'];
  const AO_DOOR_EAST_ALPHAS = ['rgba(4,6,10,0.16)', 'rgba(4,6,10,0.07)'];

  function drawSteppedAO(targetCtx, x, y, w, h, alphas, horizontal) {
    if (horizontal) {
      for (let i = 0; i < alphas.length; i++) {
        targetCtx.fillStyle = alphas[i];
        targetCtx.fillRect(x, y + i, w, 1);
      }
    } else {
      for (let i = 0; i < alphas.length; i++) {
        targetCtx.fillStyle = alphas[i];
        targetCtx.fillRect(x + i, y, 1, h);
      }
    }
  }

  function drawSoftShadowEllipse(targetCtx, cx, cy, rx, ry, coreAlpha, outerAlpha) {
    if (typeof targetCtx.ellipse === 'function') {
      targetCtx.fillStyle = outerAlpha;
      targetCtx.beginPath();
      targetCtx.ellipse(cx + 0.5, cy + 0.4, rx + 1.2, ry + 0.7, 0, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.fillStyle = coreAlpha;
      targetCtx.beginPath();
      targetCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      targetCtx.fill();
    } else {
      targetCtx.fillStyle = outerAlpha;
      targetCtx.fillRect(cx - rx - 1, cy - ry, (rx + 1) * 2, ry * 2 + 1);
      targetCtx.fillStyle = coreAlpha;
      targetCtx.fillRect(cx - rx, cy - ry * 0.5, rx * 2, Math.max(1, ry));
    }
  }

  function drawTileMicroNoise(targetCtx, px, py, S, x, y, h, kind, isAutumn, isWinter) {
    const mh = tileHash(x >> 1, y >> 1);
    const h2 = tileHash(x * 3 + 17, y * 5 + 31);
    if (kind === 0) {
      // Grass macro-patch & deterministic micro-tuft variation
      if ((mh & 3) === 0) {
        targetCtx.fillStyle = 'rgba(10, 22, 14, 0.08)';
        targetCtx.fillRect(px, py, S, S);
      } else if ((mh & 3) === 2) {
        targetCtx.fillStyle = isAutumn ? 'rgba(116, 94, 46, 0.07)' : (isWinter ? 'rgba(30, 44, 38, 0.06)' : 'rgba(82, 124, 72, 0.06)');
        targetCtx.fillRect(px, py, S, S);
      }
      targetCtx.fillStyle = 'rgba(8, 16, 10, 0.22)';
      targetCtx.fillRect(px + ((h >>> 4) % 14), py + ((h >>> 9) % 14), 2, 1);
      targetCtx.fillRect(px + ((h2 >>> 2) % 14), py + ((h2 >>> 7) % 14), 1, 2);
      targetCtx.fillStyle = isAutumn ? 'rgba(146, 114, 52, 0.18)' : (isWinter ? 'rgba(72, 92, 80, 0.16)' : 'rgba(92, 138, 76, 0.18)');
      targetCtx.fillRect(px + ((h >>> 12) % 14), py + ((h >>> 16) % 14), 1, 2);
      targetCtx.fillRect(px + ((h2 >>> 11) % 14), py + ((h2 >>> 15) % 14), 2, 1);
    } else if (kind === 1) {
      // Dirt / cleared plot loam wash & pebble micro-specks
      if ((mh & 3) === 0) {
        targetCtx.fillStyle = 'rgba(18, 12, 7, 0.11)';
        targetCtx.fillRect(px, py, S, S);
      } else if ((mh & 3) === 2) {
        targetCtx.fillStyle = 'rgba(98, 76, 54, 0.09)';
        targetCtx.fillRect(px, py, S, S);
      }
      targetCtx.fillStyle = '#4e3e2f';
      targetCtx.fillRect(px + ((h >>> 4) % 14), py + ((h >>> 8) % 14), 2, 1);
      targetCtx.fillStyle = '#231a12';
      targetCtx.fillRect(px + ((h2 >>> 3) % 14), py + ((h2 >>> 7) % 14), 2, 1);
      targetCtx.fillStyle = '#64584c';
      targetCtx.fillRect(px + ((h >>> 12) % 14), py + ((h >>> 16) % 14), 1, 1);
    } else if (kind === 2) {
      // Indoor stone flagstone slab value variation & mineral flecks
      if ((h & 3) === 0) {
        targetCtx.fillStyle = 'rgba(255, 255, 255, 0.025)';
        targetCtx.fillRect(px, py, S, S);
      } else if ((h & 3) === 2) {
        targetCtx.fillStyle = 'rgba(0, 0, 0, 0.05)';
        targetCtx.fillRect(px, py, S, S);
      }
      targetCtx.fillStyle = 'rgba(203, 213, 225, 0.08)';
      targetCtx.fillRect(px + 2 + ((h >>> 4) % 11), py + 2 + ((h >>> 9) % 11), 2, 1);
      targetCtx.fillStyle = 'rgba(15, 23, 42, 0.14)';
      targetCtx.fillRect(px + 2 + ((h2 >>> 3) % 11), py + 2 + ((h2 >>> 8) % 11), 2, 1);
    } else if (kind === 3) {
      // Sand grain flecks
      targetCtx.fillStyle = '#c9ad7c';
      targetCtx.fillRect(px + ((h >>> 3) % 14), py + ((h >>> 7) % 14), 2, 1);
      targetCtx.fillStyle = '#8a6d42';
      targetCtx.fillRect(px + ((h2 >>> 2) % 14), py + ((h2 >>> 6) % 14), 2, 1);
      targetCtx.fillStyle = '#d8c092';
      targetCtx.fillRect(px + ((h >>> 11) % 14), py + ((h >>> 15) % 14), 1, 1);
      if ((h2 & 1) === 0) {
        targetCtx.fillRect(px + ((h2 >>> 10) % 14), py + ((h2 >>> 14) % 14), 1, 1);
      }
    }
  }

  function isGrassFringeSource(tile, idx, world) {
    if (!tile || tile.isIndoors || tile.onFire) return false;
    if (world.roadGrid && world.roadGrid[idx] !== 0) return false;
    if ((tile.traffic || 0) >= 0.72) return false;
    const T = cfg.TILES;
    const tp = tile.type;
    return tp === T.GRASS || tp === T.TREE || tp === T.BERRY_BUSH || tp === T.HERB_PATCH || tp === T.IRONWOOD_TREE;
  }

  function drawGrassDirtFringe(targetCtx, world, x, y, px, py, S, h, season) {
    const W = world.w;
    const H = world.h;
    const g = world.grid;
    let mask = 0;
    if (y > 0 && isGrassFringeSource(g[y - 1][x], (y - 1) * W + x, world)) mask |= 1;
    if (x + 1 < W && isGrassFringeSource(g[y][x + 1], y * W + x + 1, world)) mask |= 2;
    if (y + 1 < H && isGrassFringeSource(g[y + 1][x], (y + 1) * W + x, world)) mask |= 4;
    if (x > 0 && isGrassFringeSource(g[y][x - 1], y * W + x - 1, world)) mask |= 8;
    if (mask === 0) return;

    const pal = season === 'Spring' ? GRASS_FRINGE_SPRING
      : (season === 'Autumn' ? GRASS_FRINGE_AUTUMN
        : (season === 'Winter' ? GRASS_FRINGE_WINTER : GRASS_FRINGE_SUMMER));
    const cDark = pal[0];
    const cMid = pal[1];
    const cLight = pal[2];

    if (mask & 1) {
      // North overhang + soft soil undercut beneath tuft
      targetCtx.fillStyle = 'rgba(15, 10, 6, 0.25)';
      for (let i = 0; i < 4; i++) {
        const len = 1 + ((h >>> (i * 2)) % 3);
        targetCtx.fillRect(px + i * 4, py + len, 4, 1);
      }
      for (let i = 0; i < 4; i++) {
        const len = 1 + ((h >>> (i * 2)) % 3);
        targetCtx.fillStyle = (i & 1) ? cDark : cMid;
        targetCtx.fillRect(px + i * 4, py, 4, len);
        targetCtx.fillStyle = cLight;
        targetCtx.fillRect(px + i * 4 + 1, py, 2, 1);
      }
    }
    if (mask & 4) {
      // South upward fringe
      for (let i = 0; i < 4; i++) {
        const len = 1 + ((h >>> (8 + i * 2)) % 3);
        targetCtx.fillStyle = (i & 1) ? cMid : cDark;
        targetCtx.fillRect(px + i * 4, py + S - len, 4, len);
        targetCtx.fillStyle = cLight;
        targetCtx.fillRect(px + i * 4 + 1, py + S - len, 2, 1);
      }
    }
    if (mask & 8) {
      // West overhang fringe
      for (let i = 0; i < 4; i++) {
        const len = 1 + ((h >>> (16 + i * 2)) % 3);
        targetCtx.fillStyle = (i & 1) ? cDark : cMid;
        targetCtx.fillRect(px, py + i * 4, len, 4);
      }
    }
    if (mask & 2) {
      // East inward fringe
      for (let i = 0; i < 4; i++) {
        const len = 1 + ((h >>> (22 + i * 2)) % 3);
        targetCtx.fillStyle = (i & 1) ? cMid : cDark;
        targetCtx.fillRect(px + S - len, py + i * 4, len, 4);
      }
    }
    // Rounded inner grass corner tufts
    targetCtx.fillStyle = cMid;
    if ((mask & 9) === 9) targetCtx.fillRect(px, py, 3, 3);
    if ((mask & 3) === 3) targetCtx.fillRect(px + S - 3, py, 3, 3);
    if ((mask & 12) === 12) targetCtx.fillRect(px, py + S - 3, 3, 3);
    if ((mask & 6) === 6) targetCtx.fillRect(px + S - 3, py + S - 3, 3, 3);
  }

  function stepStripedTerrainBake() {
    if (!_stripBakeActive || _stripBakeWorldRef !== App.world || !_stripBakeFn) {
      _stripBakeActive = false;
      _stripBakeFn = null;
      return false;
    }
    const bakeT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const W = _stripBakeW;
    const H = _stripBakeH;
    const y0 = _stripBakeNextY;
    const y1 = Math.min(H - 1, y0 + STRIP_BAKE_ROWS - 1);
    _stripBakeFn(0, y0, W - 1, y1, true);
    _stripBakeNextY = y1 + 1;
    _lastTerrainBakeTiles = W * (y1 - y0 + 1);
    if (_stripBakeNextY >= H) {
      _stripBakeActive = false;
      const tDef = _stripBakeT;
      const bSpr = _stripBakeBldgSprites;
      _stripBakeFn = null;
      if (tDef) rebuildRoofCache(W, H, tDef, bSpr);
    }
    const bakeT1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    _lastTerrainBakeDurationMs = Math.max(0, bakeT1 - bakeT0);
    _totalTerrainBakeMs += _lastTerrainBakeDurationMs;
    return true;
  }

  function bakeTerrainCache(forceFull = false, opts = null) {
    const bakeT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    rugBakeSeq++;
    const S = cfg.TILE_SIZE;
    const T = cfg.TILES;
    ensurePropSprites(S);

    const w = App.world;
    const season = w.season || 'Spring';
    const seasonProg = w.seasonProgress || 0;
    const snowCover = w.snowCover || 0;
    const snowBandNow = Math.min(5, Math.max(0, Math.round(snowCover * 5)));
    const sg = w.snowGrid;
    const W = w.w;
    const H = w.h;
    const isSpring = season === 'Spring';
    const isAutumn = season === 'Autumn';
    const isWinter = season === 'Winter';
    const showShoreIce = App.lastTerrainShoreIce ? (w.ambientTemp < -3.6) : (w.ambientTemp < -4.2);
    const hd2d = App.hd2dAtmosphere !== false;
    const spriteEnvOn = App.spriteEnvironment !== false;
    const envSprites = (spriteEnvOn && Sim.Sprites && Sim.Sprites.isEnvPropsReady && Sim.Sprites.isEnvPropsReady()) ? Sim.Sprites : null;
    const envTreesActive = Boolean(spriteEnvOn && Sim.Sprites && Sim.Sprites.isEnvTreesReady && Sim.Sprites.isEnvTreesReady());
    const envVerNow = (Sim.Sprites && Sim.Sprites.getEnvReadyVersion) ? Sim.Sprites.getEnvReadyVersion() : 0;
    const spriteBldgOn = App.spriteBuildings !== false;
    const bldgSprites = (spriteBldgOn && Sim.Sprites && Sim.Sprites.isBuildingsReady && Sim.Sprites.isBuildingsReady()) ? Sim.Sprites : null;
    const intSprites = (spriteBldgOn && Sim.Sprites && Sim.Sprites.isInteriorsReady && Sim.Sprites.isInteriorsReady()) ? Sim.Sprites : null;
    const cozySprites = (spriteBldgOn && Sim.Sprites && Sim.Sprites.isCozyReady && Sim.Sprites.isCozyReady()) ? Sim.Sprites : null;
    const castleSprites = (spriteBldgOn && Sim.Sprites && Sim.Sprites.isCastleReady && Sim.Sprites.isCastleReady()) ? Sim.Sprites : null;
    const castleIntSprites = (spriteBldgOn && Sim.Sprites && Sim.Sprites.isCastleInteriorsReady && Sim.Sprites.isCastleInteriorsReady()) ? Sim.Sprites : null;
    const castleFurnSprites = (spriteBldgOn && Sim.Sprites && Sim.Sprites.isCastleFurnReady && Sim.Sprites.isCastleFurnReady()) ? Sim.Sprites : null;
    const castleThroneSprites = (spriteBldgOn && Sim.Sprites && Sim.Sprites.isCastleThroneReady && Sim.Sprites.isCastleThroneReady()) ? Sim.Sprites : null;
    const bldgVerNow = (Sim.Sprites && Sim.Sprites.getBldgReadyVersion) ? Sim.Sprites.getBldgReadyVersion() : 0;

    const envChanged = App.lastTerrainBakeTick < 0 ||
      w !== _lastTerrainWorldRef ||
      season !== App.lastTerrainSeason ||
      snowBandNow !== _lastTerrainSnowBand ||
      showShoreIce !== App.lastTerrainShoreIce ||
      hd2d !== _lastTerrainHd2d ||
      spriteEnvOn !== _lastTerrainSpriteEnv ||
      envVerNow !== _lastTerrainEnvVer ||
      spriteBldgOn !== _lastTerrainSpriteBldg ||
      bldgVerNow !== _lastTerrainBldgVer;
    const hasRect = w._terrainDirtyMinX !== undefined && w._terrainDirtyMaxX >= w._terrainDirtyMinX && w._terrainDirtyMaxY >= w._terrainDirtyMinY;
    const dCount = w._dirtyRectCount | 0;
    const useMultiRect = !forceFull && !envChanged && w._terrainDirtyFull === false && dCount > 0 && w._dirtyRectX0;
    let multiTiles = 0;
    if (useMultiRect) {
      for (let ri = 0; ri < dCount; ri++) {
        const rx0 = Math.max(0, w._dirtyRectX0[ri] | 0);
        const ry0 = Math.max(0, w._dirtyRectY0[ri] | 0);
        const rx1 = Math.min(W - 1, w._dirtyRectX1[ri] | 0);
        const ry1 = Math.min(H - 1, w._dirtyRectY1[ri] | 0);
        if (rx1 >= rx0 && ry1 >= ry0) multiTiles += (rx1 - rx0 + 1) * (ry1 - ry0 + 1);
      }
    }
    const rectMinX = hasRect ? Math.max(0, w._terrainDirtyMinX | 0) : 0;
    const rectMinY = hasRect ? Math.max(0, w._terrainDirtyMinY | 0) : 0;
    const rectMaxX = hasRect ? Math.min(W - 1, w._terrainDirtyMaxX | 0) : (W - 1);
    const rectMaxY = hasRect ? Math.min(H - 1, w._terrainDirtyMaxY | 0) : (H - 1);
    const maxPartialTiles = Math.floor(W * H * 0.35);
    const useMultiPartial = useMultiRect && multiTiles > 0 && multiTiles < maxPartialTiles;
    const rectTiles = useMultiPartial ? multiTiles : ((rectMaxX - rectMinX + 1) * (rectMaxY - rectMinY + 1));
    const isPartial = useMultiPartial || (!forceFull && !envChanged && w._terrainDirtyFull === false && hasRect && rectTiles < maxPartialTiles);
    const hadUrgentDirty = Boolean(w.terrainDirty || (w._roadRev || 0) !== _lastTerrainRoadRev);

    const bakeRegion = (minTx, minTy, maxTx, maxTy, clipRegion) => {
      if (clipRegion) {
        const rx = minTx * S;
        const ry = minTy * S;
        const rw = (maxTx - minTx + 1) * S;
        const rh = (maxTy - minTy + 1) * S;
        tctx.save();
        tctx.beginPath();
        tctx.rect(rx, ry, rw, rh);
        tctx.clip();
        tctx.clearRect(rx, ry, rw, rh);
        if (hd2d) {
          blitCachedHd2dSmoothTurf(tctx, W, H, S, season, minTx, minTy, maxTx, maxTy);
        }
      } else {
        tctx.clearRect(0, 0, terrainCacheCanvas.width, terrainCacheCanvas.height);
        if (hd2d) {
          blitCachedHd2dSmoothTurf(tctx, W, H, S, season);
        }
      }

    for (let y = minTy; y <= maxTy; y++) {
      const row = App.world.grid[y];
      const rowOff = y * W;
      for (let x = minTx; x <= maxTx; x++) {
        const tile = row[x];
        const tp = tile.type;
        const px = x * S;
        const py = y * S;
        const h = tileHash(x, y);
        const variant = h & 7;
        const cellSnow = sg ? sg[rowOff + x] : snowCover;
        const snowQ = cellSnow >= 0.05 ? Math.min(15, Math.max(1, (cellSnow * 15.99) | 0)) : 0;
        const roadKind = App.world.roadGrid ? App.world.roadGrid[rowOff + x] : 0;
        const isLockedFrontier = Boolean(tile.frontierLocked);

        // 1A. Base Ground / Water / Indoor Floor / Cobble Trade Road / 16-Step Snow LUT Blit
        if (tp === T.WATER || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) {
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.WATER * S, S, S, px, py, S, S);

          const landN = y > 0 && App.world.grid[y - 1][x].type !== T.WATER && App.world.grid[y - 1][x].type !== T.WOOD_BRIDGE && App.world.grid[y - 1][x].type !== T.STONE_BRIDGE;
          const landS = y + 1 < App.world.h && App.world.grid[y + 1][x].type !== T.WATER && App.world.grid[y + 1][x].type !== T.WOOD_BRIDGE && App.world.grid[y + 1][x].type !== T.STONE_BRIDGE;
          const landW = x > 0 && row[x - 1].type !== T.WATER && row[x - 1].type !== T.WOOD_BRIDGE && row[x - 1].type !== T.STONE_BRIDGE;
          const landE = x + 1 < W && row[x + 1].type !== T.WATER && row[x + 1].type !== T.WOOD_BRIDGE && row[x + 1].type !== T.STONE_BRIDGE;

          if (hd2d) {
            drawHd2dShorelineBevel(tctx, App.world, x, y, px, py, S, h, tp, season, cellSnow);
          } else {
          // Visual Overhaul Pass 1: Layered sandy/pebble shoreline bank + shallow-water tint
          if (landN) {
            tctx.fillStyle = 'rgba(44, 110, 130, 0.34)';
            tctx.fillRect(px, py + 2, S, 2);
            tctx.fillStyle = 'rgba(36, 92, 114, 0.16)';
            tctx.fillRect(px, py + 4, S, 2);
            tctx.fillStyle = '#5c4d3c';
            tctx.fillRect(px, py, S, 1);
            tctx.fillStyle = '#221b14';
            tctx.fillRect(px, py + 1, S, 1);
            tctx.fillStyle = (h & 1) ? '#94a3b8' : '#78716c';
            tctx.fillRect(px + ((h >>> 4) % 12), py + 1, 2, 1);
            if ((h & 3) === 0) {
              tctx.fillStyle = 'rgba(186, 230, 253, 0.16)';
              tctx.fillRect(px + 2 + ((h >>> 8) % 9), py + 3, 4, 1);
            }
          }
          if (landS) {
            tctx.fillStyle = 'rgba(44, 110, 130, 0.34)';
            tctx.fillRect(px, py + S - 4, S, 2);
            tctx.fillStyle = 'rgba(36, 92, 114, 0.16)';
            tctx.fillRect(px, py + S - 6, S, 2);
            tctx.fillStyle = '#221b14';
            tctx.fillRect(px, py + S - 2, S, 1);
            tctx.fillStyle = '#4b3f31';
            tctx.fillRect(px, py + S - 1, S, 1);
            if ((h & 3) === 1) {
              tctx.fillStyle = '#78716c';
              tctx.fillRect(px + ((h >>> 6) % 12), py + S - 2, 2, 1);
            }
            if ((h & 3) === 2) {
              tctx.fillStyle = 'rgba(186, 230, 253, 0.16)';
              tctx.fillRect(px + 2 + ((h >>> 9) % 9), py + S - 4, 3, 1);
            }
          }
          if (landW) {
            tctx.fillStyle = 'rgba(44, 110, 130, 0.34)';
            tctx.fillRect(px + 2, py, 2, S);
            tctx.fillStyle = 'rgba(36, 92, 114, 0.16)';
            tctx.fillRect(px + 4, py, 2, S);
            tctx.fillStyle = '#5c4d3c';
            tctx.fillRect(px, py, 1, S);
            tctx.fillStyle = '#221b14';
            tctx.fillRect(px + 1, py, 1, S);
            if ((h & 2) === 0) {
              tctx.fillStyle = '#78716c';
              tctx.fillRect(px + 1, py + ((h >>> 5) % 12), 1, 2);
            }
          }
          if (landE) {
            tctx.fillStyle = 'rgba(44, 110, 130, 0.34)';
            tctx.fillRect(px + S - 4, py, 2, S);
            tctx.fillStyle = 'rgba(36, 92, 114, 0.16)';
            tctx.fillRect(px + S - 6, py, 2, S);
            tctx.fillStyle = '#221b14';
            tctx.fillRect(px + S - 2, py, 1, S);
            tctx.fillStyle = '#4b3f31';
            tctx.fillRect(px + S - 1, py, 1, S);
            if ((h & 2) === 2) {
              tctx.fillStyle = '#94a3b8';
              tctx.fillRect(px + S - 2, py + ((h >>> 7) % 12), 1, 2);
            }
          }
          // Subtle inner-corner shallow blend & outer-bend pebble tips
          tctx.fillStyle = 'rgba(44, 110, 130, 0.24)';
          if (landN && landW) tctx.fillRect(px + 2, py + 2, 3, 3);
          if (landN && landE) tctx.fillRect(px + S - 5, py + 2, 3, 3);
          if (landS && landW) tctx.fillRect(px + 2, py + S - 5, 3, 3);
          if (landS && landE) tctx.fillRect(px + S - 5, py + S - 5, 3, 3);
          if (!landN && !landW && y > 0 && x > 0) {
            const ntNW = App.world.grid[y - 1][x - 1].type;
            if (ntNW !== T.WATER && ntNW !== T.WOOD_BRIDGE && ntNW !== T.STONE_BRIDGE) {
              tctx.fillStyle = '#5c4d3c';
              tctx.fillRect(px, py, 2, 2);
              tctx.fillStyle = '#94a3b8';
              tctx.fillRect(px, py, 1, 1);
            }
          }
          if (!landN && !landE && y > 0 && x + 1 < W) {
            const ntNE = App.world.grid[y - 1][x + 1].type;
            if (ntNE !== T.WATER && ntNE !== T.WOOD_BRIDGE && ntNE !== T.STONE_BRIDGE) {
              tctx.fillStyle = '#5c4d3c';
              tctx.fillRect(px + S - 2, py, 2, 2);
              tctx.fillStyle = '#94a3b8';
              tctx.fillRect(px + S - 1, py, 1, 1);
            }
          }
          if (!landS && !landW && y + 1 < App.world.h && x > 0) {
            const ntSW = App.world.grid[y + 1][x - 1].type;
            if (ntSW !== T.WATER && ntSW !== T.WOOD_BRIDGE && ntSW !== T.STONE_BRIDGE) {
              tctx.fillStyle = '#4b3f31';
              tctx.fillRect(px, py + S - 2, 2, 2);
            }
          }
          if (!landS && !landE && y + 1 < App.world.h && x + 1 < W) {
            const ntSE = App.world.grid[y + 1][x + 1].type;
            if (ntSE !== T.WATER && ntSE !== T.WOOD_BRIDGE && ntSE !== T.STONE_BRIDGE) {
              tctx.fillStyle = '#4b3f31';
              tctx.fillRect(px + S - 2, py + S - 2, 2, 2);
            }
          }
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
          const isCastleRoom = Boolean(estObj && Sim.Sprites && Sim.Sprites.isCastleEstate && Sim.Sprites.isCastleEstate(estObj));
          const useStoneFloor = tp === T.STONE_FLOOR || tp === T.HALL_CARPET || tp === T.GUILD_DESK || rmRole === 'larder' ||
            Boolean(estObj && (estObj.isStoneManor || estObj.isAllStone || estObj.isGaol || estObj.isMootHall || estObj.isGuildhall) && (estObj.renovationTier || 1) < 2);
          const floorRow = useStoneFloor ? ATLAS_ROW.INDOOR_STONE : ATLAS_ROW.INDOOR_PLANKS;
          if (castleIntSprites && isCastleRoom) {
            const CIT = castleIntSprites.CASTLE_INT_TILES;
            const useDiamond = (estObj.isMootHall || estObj.isGuildhall || estObj.isStoneManor) && rmRole !== 'larder' && !estObj.isGaol;
            const cSet = useDiamond ? CIT.DIAMOND_FLOOR : CIT.FLAGSTONE;
            const cTile = cSet[(x + y + (h & 3)) % cSet.length];
            castleIntSprites.drawCastleInteriorTile(tctx, cTile[0], cTile[1], px, py, S, 16);
            if (tile.isIndoors && y > 0 && Sim.isWallTile(App.world.grid[y - 1][x].type)) {
              const cw = CIT.INT_WALL_TOP;
              castleIntSprites.drawCastleInteriorTile(tctx, cw[0], cw[1], px, py, S, 6);
              if (castleFurnSprites && (tp === T.STONE_FLOOR || tp === T.WOOD_FLOOR)) {
                if (estObj.isMootHall || estObj.isGuildhall) {
                  const mh = estObj.isMootHall ? App.world.mootHall : null;
                  if (mh && Math.abs(x - mh.daisX) === 2 && y === mh.daisY) {
                    castleFurnSprites.drawCastleFurn64(tctx, castleFurnSprites.CASTLE_FURN64_RECTS.GUARD_HALBERD, px + 3, py - 4, 10, 20);
                  } else if ((x & 1) === 0) {
                    castleFurnSprites.drawCastleFurn32(tctx, castleFurnSprites.CASTLE_FURN32_RECTS.BANNER_HANG, px + 3, py - 1, 10, 14);
                  } else if ((h & 3) === 0) {
                    castleFurnSprites.drawCastleFurn32(tctx, castleFurnSprites.CASTLE_FURN32_RECTS.SHIELD_AXES, px + 2, py, 12, 12);
                  }
                } else if (estObj.isGaol && (x % 3) === 0) {
                  const jRect = (h & 1) ? castleFurnSprites.CASTLE_FURN32_RECTS.CROSSED_SWORDS : castleFurnSprites.CASTLE_FURN32_RECTS.SHIELD_GREEN;
                  castleFurnSprites.drawCastleFurn32(tctx, jRect, px + 2, py, 12, 10);
                } else if (estObj.isStoneManor && (x % 3) === 1) {
                  const mSel = h % 3;
                  const mRect = mSel === 0
                    ? castleFurnSprites.CASTLE_FURN32_RECTS.BANNER_HANG
                    : (mSel === 1 ? castleFurnSprites.CASTLE_FURN32_RECTS.SHIELD_AXES : castleFurnSprites.CASTLE_FURN32_RECTS.SIDEBOARD);
                  castleFurnSprites.drawCastleFurn32(tctx, mRect, px + 2, py, 12, 12);
                }
              }
            }
          } else if (intSprites) {
            const iSet = useStoneFloor ? intSprites.INT_TILES.STONE_FLOOR : intSprites.INT_TILES.WOOD_FLOOR;
            const iTile = iSet[(x + y + (h & 3)) % iSet.length];
            intSprites.drawInteriorTile(tctx, iTile[0], iTile[1], px, py, S, 16);
            // Crisp interior north-wall wainscoting strip along northern wall boundary
            if (tile.isIndoors && y > 0 && Sim.isWallTile(App.world.grid[y - 1][x].type)) {
              const wain = intSprites.INT_TILES.NWALL_WAINSCOT;
              intSprites.drawInteriorTile(tctx, wain[0], wain[1], px, py, S, 6);
            }
          } else {
            tctx.drawImage(atlasCanvas, variant * S, floorRow * S, S, S, px, py, S, S);
            if (useStoneFloor) {
              drawTileMicroNoise(tctx, px, py, S, x, y, h, 2, isAutumn, isWinter);
            }
          }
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
                tctx.fillRect(px + 1, py + 5, S - 2, S - 5);
                tctx.fillStyle = '#475569';
                tctx.fillRect(px + 2, py + 6, S - 4, S - 7);
                tctx.fillStyle = '#64748b';
                tctx.fillRect(px + 2, py + S - 2, S - 4, 1);
                // v2.9.1: Tier 2/3 dressed granite chimney stack lip
                if (estObj && (estObj.renovationTier || 1) >= 2) {
                  tctx.fillStyle = '#475569';
                  tctx.fillRect(px + 2, py, S - 4, 6);
                  tctx.fillStyle = '#94a3b8';
                  tctx.fillRect(px + 2, py, S - 4, 1);
                  tctx.fillStyle = '#1e293b';
                  tctx.fillRect(px + 5, py + 2, S - 10, 3);
                }
              } else if (estObj && (tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR) &&
                         isBedchamberRugTile(App.world, x, y, rmObj)) {
                const hSig = isPrivateResidentialEstate(estObj) ? collectEstateDollhouseSignals(App.world, estObj, App.npcs, _estSig) : null;
                const rStyle = getRoomRugStyle(App.world, estObj, rmObj, hSig);
                if (rStyle === 'bearskin') {
                  const bRect = getRoomRugRect(App.world, rmObj);
                  if (bRect && x === bRect.x0 && y === bRect.y0) drawBearskinPelt(tctx, bRect, S);
                } else if (rStyle === 'patterned_carpet' || (estObj.renovationTier || 1) >= 3) {
                  const rugMaskH = getRugNeighborMask(App.world, x, y, rmObj);
                  drawTier3PatternedCarpet(tctx, px, py, S, (estObj.id || 0), rugMaskH);
                } else if (rStyle === 'woven') {
                  const rugMaskH = getRugNeighborMask(App.world, x, y, rmObj);
                  drawSeamlessBedchamberRug(tctx, px, py, S, (estObj.id || 0), rugMaskH);
                }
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
            } else if (rmRole === 'common' && estObj && (tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR) &&
                       isBedchamberRugTile(App.world, x, y, rmObj)) {
              const cSig = isPrivateResidentialEstate(estObj) ? collectEstateDollhouseSignals(App.world, estObj, App.npcs, _estSig) : null;
              const cStyle = getRoomRugStyle(App.world, estObj, rmObj, cSig);
              if (cStyle === 'bearskin') {
                const bRect = getRoomRugRect(App.world, rmObj);
                if (bRect && x === bRect.x0 && y === bRect.y0) drawBearskinPelt(tctx, bRect, S);
              } else if (cStyle === 'patterned_carpet') {
                const rugMaskC = getRugNeighborMask(App.world, x, y, rmObj);
                drawTier3PatternedCarpet(tctx, px, py, S, (estObj.id || 0), rugMaskC);
              } else if (cStyle === 'woven') {
                const rugMaskC = getRugNeighborMask(App.world, x, y, rmObj);
                drawSeamlessBedchamberRug(tctx, px, py, S, (estObj.id || 0), rugMaskC);
              }
            } else if (rmRole === 'bedchamber') {
              // Seamless woven room carpet seeded deterministically by estateId (v2.8.7b) / Tier 3 upgrade
              tctx.fillStyle = 'rgba(130, 74, 40, 0.06)';
              tctx.fillRect(px, py, S, S);
              if (isBedchamberRugTile(App.world, x, y, rmObj)) {
                const bSig = (estObj && isPrivateResidentialEstate(estObj)) ? collectEstateDollhouseSignals(App.world, estObj, App.npcs, _estSig) : null;
                const bStyle = getRoomRugStyle(App.world, estObj, rmObj, bSig);
                const rIdx = rmObj.estateId || rmObj.id || 0;
                if (bStyle === 'bearskin') {
                  const bRect = getRoomRugRect(App.world, rmObj);
                  if (bRect && x === bRect.x0 && y === bRect.y0) drawBearskinPelt(tctx, bRect, S);
                } else if (bStyle === 'patterned_carpet') {
                  const rugMask = getRugNeighborMask(App.world, x, y, rmObj);
                  drawTier3PatternedCarpet(tctx, px, py, S, rIdx, rugMask);
                } else {
                  const rugMask = getRugNeighborMask(App.world, x, y, rmObj);
                  drawSeamlessBedchamberRug(tctx, px, py, S, rIdx, rugMask);
                }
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

          // Subtle 2px inner S/E wall creases (N & W borders get the richer stepped AO pass below)
          const hasWallS = y + 1 < App.world.h && Sim.isSolidWallTile(App.world.grid[y + 1][x].type);
          const hasWallE = x + 1 < W && Sim.isSolidWallTile(row[x + 1].type);
          const hasWallN = y > 0 && Sim.isSolidWallTile(App.world.grid[y - 1][x].type);
          const hasWallW = x > 0 && Sim.isSolidWallTile(row[x - 1].type);
          if (hasWallS) {
            tctx.fillStyle = 'rgba(6, 4, 3, 0.22)';
            tctx.fillRect(px, py + S - 1, S, 1);
            tctx.fillStyle = 'rgba(6, 4, 3, 0.10)';
            tctx.fillRect(px, py + S - 2, S, 1);
          }
          if (hasWallE) {
            tctx.fillStyle = 'rgba(6, 4, 3, 0.22)';
            tctx.fillRect(px + S - 1, py, 1, S);
            tctx.fillStyle = 'rgba(6, 4, 3, 0.10)';
            tctx.fillRect(px + S - 2, py, 1, S);
          }
          // HD-2D indoor room-corner AO darkening (4x4 stepped corner shadows where two orthogonal walls meet)
          if (hd2d && tile.isIndoors) {
            if (hasWallN && hasWallW) {
              tctx.fillStyle = 'rgba(6, 8, 14, 0.10)'; tctx.fillRect(px, py, 4, 4);
              tctx.fillStyle = 'rgba(6, 8, 14, 0.22)'; tctx.fillRect(px, py, 2, 2);
            }
            if (hasWallN && hasWallE) {
              tctx.fillStyle = 'rgba(6, 8, 14, 0.10)'; tctx.fillRect(px + S - 4, py, 4, 4);
              tctx.fillStyle = 'rgba(6, 8, 14, 0.22)'; tctx.fillRect(px + S - 2, py, 2, 2);
            }
            if (hasWallS && hasWallW) {
              tctx.fillStyle = 'rgba(6, 8, 14, 0.10)'; tctx.fillRect(px, py + S - 4, 4, 4);
              tctx.fillStyle = 'rgba(6, 8, 14, 0.22)'; tctx.fillRect(px, py + S - 2, 2, 2);
            }
            if (hasWallS && hasWallE) {
              tctx.fillStyle = 'rgba(6, 8, 14, 0.10)'; tctx.fillRect(px + S - 4, py + S - 4, 4, 4);
              tctx.fillStyle = 'rgba(6, 8, 14, 0.22)'; tctx.fillRect(px + S - 2, py + S - 2, 2, 2);
            }
          }
        } else if (tp === T.PACKED_ROAD) {
          // v3.3.2 / Road Evolution: Mature to worn cobblestone after 40d or adjacent to Stone/Grand Manors & Civic Halls
          if (isRoadMaturedToCobble(App.world, x, y)) {
            drawWornCobbleRoad(tctx, App.world, x, y, px, py, S, h, cellSnow, season, variant);
          } else {
            if (!hd2d || isLockedFrontier) {
              tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.GRASS * S, S, S, px, py, S, S);
            }
            const isPathJoin = (tx, ty) => {
              if (tx < 0 || ty < 0 || tx >= W || ty >= App.world.h) return false;
              const nt = App.world.grid[ty][tx].type;
              const nr = App.world.roadGrid ? App.world.roadGrid[ty * W + tx] : 0;
              return nt === T.PACKED_ROAD || nt === T.COBBLE_ROAD || nt === T.WOOD_GATE || nr > 0 || Sim.isAnyDoorTile(nt) || nt === T.WOOD_BRIDGE || nt === T.STONE_BRIDGE;
            };
            const pN = isPathJoin(x, y - 1);
            const pS = isPathJoin(x, y + 1);
            const pW = isPathJoin(x - 1, y);
            const pE = isPathJoin(x + 1, y);
            const padL = pW ? 0 : 2;
            const padR = pE ? 0 : 2;
            const padT = pN ? 0 : 2;
            const padB = pS ? 0 : 2;
            const pw = S - padL - padR;
            const ph = S - padT - padB;
            const rx0 = px + padL;
            const ry0 = py + padT;
            tctx.fillStyle = 'rgba(42, 32, 22, 0.72)';
            tctx.fillRect(rx0, ry0, pw, ph);
            tctx.fillStyle = '#9a805e';
            tctx.fillRect(rx0 + (pW ? 0 : 1), ry0 + (pN ? 0 : 1), Math.max(2, pw - (pW ? 0 : 1) - (pE ? 0 : 1)), Math.max(2, ph - (pN ? 0 : 1) - (pS ? 0 : 1)));
            tctx.fillStyle = '#b49d7c';
            tctx.fillRect(rx0 + 2 + (h % Math.max(1, pw - 5)), ry0 + 2 + ((h >>> 3) % Math.max(1, ph - 4)), 2, 1);
            tctx.fillRect(rx0 + 1 + ((h >>> 5) % Math.max(1, pw - 4)), ry0 + 1 + ((h >>> 8) % Math.max(1, ph - 3)), 2, 1);
            tctx.fillStyle = '#736555';
            if (!pN) { tctx.fillRect(rx0 + 1, ry0, 3, 1); tctx.fillRect(rx0 + pw - 4, ry0, 3, 1); }
            if (!pS) { tctx.fillRect(rx0 + 2, ry0 + ph - 1, 3, 1); tctx.fillRect(rx0 + pw - 5, ry0 + ph - 1, 3, 1); }
            if (!pW) { tctx.fillRect(rx0, ry0 + 2, 1, 3); tctx.fillRect(rx0, ry0 + ph - 4, 1, 3); }
            if (!pE) { tctx.fillRect(rx0 + pw - 1, ry0 + 1, 1, 3); tctx.fillRect(rx0 + pw - 1, ry0 + ph - 5, 1, 3); }
            if (hd2d && !isLockedFrontier) {
              drawHd2dRoadGrassOverhang(tctx, App.world, x, y, px, py, S, h, season, cellSnow, pN, pS, pW, pE, rx0, ry0, pw, ph);
            }
          }
        } else if (tp === T.COBBLE_ROAD || roadKind === 2) {
          // v1.2.0 / Vis Pass 1: Smooth beveled cobble road with weathered curb edges over grass/dirt verge
          if (!hd2d || isLockedFrontier) {
            tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.GRASS * S, S, S, px, py, S, S);
          }
          const isRoadJoin = (tx, ty) => {
            if (tx < 0 || ty < 0 || tx >= W || ty >= App.world.h) return false;
            const nt = App.world.grid[ty][tx].type;
            const nr = App.world.roadGrid ? App.world.roadGrid[ty * W + tx] : 0;
            return nt === T.COBBLE_ROAD || nt === T.PACKED_ROAD || nt === T.WOOD_GATE || nr > 0 || Sim.isAnyDoorTile(nt) || nt === T.WOOD_BRIDGE || nt === T.STONE_BRIDGE;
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

          // Subtle outer-corner bevel flags (rounds off exposed 90-degree corners)
          const bevNW = !cN && !cW;
          const bevNE = !cN && !cE;
          const bevSW = !cS && !cW;
          const bevSE = !cS && !cE;

          // Soft packed-verge grounding shadow outside exposed curbs
          tctx.fillStyle = 'rgba(18, 14, 10, 0.28)';
          if (!cN) tctx.fillRect(rx0 + (bevNW ? 2 : 0), ry0 - 1, rw - (bevNW ? 2 : 0) - (bevNE ? 2 : 0), 1);
          if (!cS) tctx.fillRect(rx0 + (bevSW ? 2 : 0), ry0 + rh, rw - (bevSW ? 2 : 0) - (bevSE ? 2 : 0), 1);
          if (!cW) tctx.fillRect(rx0 - 1, ry0 + (bevNW ? 2 : 0), 1, rh - (bevNW ? 2 : 0) - (bevSW ? 2 : 0));
          if (!cE) tctx.fillRect(rx0 + rw, ry0 + (bevNE ? 2 : 0), 1, rh - (bevNE ? 2 : 0) - (bevSE ? 2 : 0));

          // Soft recessed loamy-earth mortar bed (beveled outer corners)
          tctx.fillStyle = 'rgba(41, 34, 27, 0.72)';
          if (bevNW || bevNE || bevSW || bevSE) {
            tctx.fillRect(rx0 + 2, ry0, Math.max(0, rw - 4), rh);
            tctx.fillRect(rx0, ry0 + 2, rw, Math.max(0, rh - 4));
            if (!bevNW) tctx.fillRect(rx0, ry0, 2, 2);
            if (!bevNE) tctx.fillRect(rx0 + rw - 2, ry0, 2, 2);
            if (!bevSW) tctx.fillRect(rx0, ry0 + rh - 2, 2, 2);
            if (!bevSE) tctx.fillRect(rx0 + rw - 2, ry0 + rh - 2, 2, 2);
          } else {
            tctx.fillRect(rx0, ry0, rw, rh);
          }

          // Flat ground-recessed weathered slate flagstones / rounded cobbles with staggered loam mortar seams
          const seamTop = Math.max(3, Math.min(rh - 3, (rh >> 1)));
          const seamA = Math.max(3, Math.min(rw - 4, (rw >> 1) + ((h & 1) ? 1 : -1)));
          const seamB = Math.max(3, Math.min(rw - 4, (rw >> 1) + ((h & 2) ? -1 : 1)));
          const tone1 = (h & 1) ? '#434951' : '#3f454d';
          const tone2 = (h & 2) ? '#4a5058' : '#454b53';
          const tone3 = (h & 4) ? '#3c4249' : '#424850';

          // Upper course of flat rounded cobbles (insets avoid bevel corners)
          tctx.fillStyle = tone1;
          tctx.fillRect(rx0 + (bevNW ? 2 : 1), ry0 + 1, Math.max(2, seamA - (bevNW ? 3 : 2)), Math.max(2, seamTop - 2));
          tctx.fillStyle = tone2;
          tctx.fillRect(rx0 + seamA, ry0 + 1, Math.max(2, rw - seamA - (bevNE ? 2 : 1)), Math.max(2, seamTop - 2));

          // Lower course of staggered flat cobbles
          tctx.fillStyle = tone3;
          tctx.fillRect(rx0 + (bevSW ? 2 : 1), ry0 + seamTop, Math.max(2, seamB - (bevSW ? 3 : 2)), Math.max(2, rh - seamTop - 1));
          tctx.fillStyle = tone1;
          tctx.fillRect(rx0 + seamB, ry0 + seamTop, Math.max(2, rw - seamB - (bevSE ? 2 : 1)), Math.max(2, rh - seamTop - 1));

          // Subtle worn dusty wheel/foot patina across flat stone surface
          tctx.fillStyle = 'rgba(56, 47, 38, 0.18)';
          tctx.fillRect(rx0 + 2, ry0 + 3, Math.max(2, rw - 4), Math.max(2, rh - 6));

          // Crisp 1px weathered stone curb edge along exposed borders
          if (!cN) {
            tctx.fillStyle = '#5a626d';
            tctx.fillRect(rx0 + (bevNW ? 2 : 0), ry0, rw - (bevNW ? 2 : 0) - (bevNE ? 2 : 0), 1);
          }
          if (!cW) {
            tctx.fillStyle = '#5a626d';
            tctx.fillRect(rx0, ry0 + (bevNW ? 2 : 0), 1, rh - (bevNW ? 2 : 0) - (bevSW ? 2 : 0));
          }
          if (!cS) {
            tctx.fillStyle = '#2a2f36';
            tctx.fillRect(rx0 + (bevSW ? 2 : 0), ry0 + rh - 1, rw - (bevSW ? 2 : 0) - (bevSE ? 2 : 0), 1);
          }
          if (!cE) {
            tctx.fillStyle = '#2a2f36';
            tctx.fillRect(rx0 + rw - 1, ry0 + (bevNE ? 2 : 0), 1, rh - (bevNE ? 2 : 0) - (bevSE ? 2 : 0));
          }
          // Bevel curb corner dot
          tctx.fillStyle = '#4e5661';
          if (bevNW) tctx.fillRect(rx0 + 1, ry0 + 1, 1, 1);
          if (bevNE) tctx.fillRect(rx0 + rw - 2, ry0 + 1, 1, 1);
          if (bevSW) tctx.fillRect(rx0 + 1, ry0 + rh - 2, 1, 1);
          if (bevSE) tctx.fillRect(rx0 + rw - 2, ry0 + rh - 2, 1, 1);

          if (cellSnow < 0.25 && isRoadMaturedToCobble(App.world, x, y)) {
            drawWornCobbleGrassWisps(tctx, px, py, S, h, season, cN, cS, cW, cE, rw, rh, rx0, ry0);
          }
          if (hd2d && !isLockedFrontier) {
            drawHd2dRoadGrassOverhang(tctx, App.world, x, y, px, py, S, h, season, cellSnow, cN, cS, cW, cE, rx0, ry0, rw, rh);
          }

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
          if (!isLockedFrontier && snowQ < 4 && roadKind === 0) drawGrassDirtFringe(tctx, App.world, x, y, px, py, S, h, season);
        } else if (tp === T.DIRT || tp === T.CAMPFIRE || tp === T.WOOD_CRATE || tp === T.DRYING_RACK || tp === T.STONE_GRANARY || tp === T.HEARTH || Sim.isAnyDoorTile(tp)) {
          tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.DIRT * S, S, S, px, py, S, S);
          if (!isLockedFrontier && snowQ < 6) drawTileMicroNoise(tctx, px, py, S, x, y, h, 1, isAutumn, isWinter);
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
            if (isRoadMaturedToCobble(App.world, x, y)) {
              drawWornCobbleRoad(tctx, App.world, x, y, px, py, S, h, cellSnow, season, variant);
            } else {
            // v2.8.1 / Vis Pass 1: Crisp cardinal-connected Mason-graded packed-earth lane with beveled corners & grass verge
            if (!hd2d || isLockedFrontier) {
              tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.GRASS * S, S, S, px, py, S, S);
            }
            const isLaneJoin = (tx, ty) => {
              if (tx < 0 || ty < 0 || tx >= W || ty >= App.world.h) return false;
              const nt = App.world.grid[ty][tx].type;
              const nr = App.world.roadGrid ? App.world.roadGrid[ty * W + tx] : 0;
              return nt === T.COBBLE_ROAD || nt === T.PACKED_ROAD || nt === T.WOOD_GATE || nr > 0 || Sim.isAnyDoorTile(nt) || nt === T.WOOD_BRIDGE || nt === T.STONE_BRIDGE;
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
            const lBevNW = !lN && !lW;
            const lBevNE = !lN && !lE;
            const lBevSW = !lS && !lW;
            const lBevSE = !lS && !lE;
            tctx.fillStyle = '#5c4632';
            if (lBevNW || lBevNE || lBevSW || lBevSE) {
              tctx.fillRect(lx0 + 2, ly0, Math.max(0, lw - 4), lh);
              tctx.fillRect(lx0, ly0 + 2, lw, Math.max(0, lh - 4));
              if (!lBevNW) tctx.fillRect(lx0, ly0, 2, 2);
              if (!lBevNE) tctx.fillRect(lx0 + lw - 2, ly0, 2, 2);
              if (!lBevSW) tctx.fillRect(lx0, ly0 + lh - 2, 2, 2);
              if (!lBevSE) tctx.fillRect(lx0 + lw - 2, ly0 + lh - 2, 2, 2);
            } else {
              tctx.fillRect(lx0, ly0, lw, lh);
            }
            tctx.fillStyle = '#6f553c';
            tctx.fillRect(lx0 + (lW ? 0 : (lBevNW || lBevSW ? 2 : 1)), ly0 + (lN ? 0 : 1), Math.max(2, lw - (lW ? 0 : (lBevNW || lBevSW ? 2 : 1)) - (lE ? 0 : (lBevNE || lBevSE ? 2 : 1))), Math.max(2, lh - (lN ? 0 : 1) - (lS ? 0 : 1)));
            tctx.fillStyle = '#473626';
            tctx.fillRect(lx0 + 2 + (h % Math.max(1, lw - 5)), ly0 + 2 + ((h >>> 3) % Math.max(1, lh - 4)), 2, 1);
            tctx.fillStyle = '#8b7355';
            tctx.fillRect(lx0 + 1 + ((h >>> 5) % Math.max(1, lw - 3)), ly0 + 1 + ((h >>> 7) % Math.max(1, lh - 3)), 1.5, 1.5);
            if (hd2d && !isLockedFrontier) {
              drawHd2dRoadGrassOverhang(tctx, App.world, x, y, px, py, S, h, season, cellSnow, lN, lS, lW, lE, lx0, ly0, lw, lh);
            }
            }
          } else if (!isLockedFrontier && roadKind === 0 && snowQ < 4 && !tile.isIndoors && tp !== T.HEARTH && !Sim.isAnyDoorTile(tp)) {
            drawGrassDirtFringe(tctx, App.world, x, y, px, py, S, h, season);
          }
        } else {
          if (!hd2d || isLockedFrontier) {
            tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.GRASS * S, S, S, px, py, S, S);
            if (!isLockedFrontier && snowQ < 6) drawTileMicroNoise(tctx, px, py, S, x, y, h, 0, isAutumn, isWinter);
          }
          if (tile.traffic > 0.25) {
            tctx.globalAlpha = Math.min(0.94, (tile.traffic - 0.22) / 0.65);
            tctx.drawImage(atlasCanvas, variant * S, ATLAS_ROW.DIRT * S, S, S, px, py, S, S);
            tctx.globalAlpha = 1.0;
          }
          if (isSpring && snowCover < 0.22 && tile.traffic < 0.22) {
            if (hd2d && !isLockedFrontier) {
              if ((h % 19) === 0 && valueNoise2D(x + 19, y + 53, 4.5) > 0.63) {
                tctx.fillStyle = (h & 2) ? 'rgba(210, 220, 194, 0.38)' : ((h & 4) ? 'rgba(222, 210, 174, 0.34)' : 'rgba(214, 192, 200, 0.34)');
                tctx.fillRect(px + 3 + ((h >>> 4) % 10), py + 3 + ((h >>> 8) % 10), 2, 1);
              }
            } else if ((h % 9) === 0) {
              tctx.fillStyle = (h & 2) ? '#dbeafe' : ((h & 4) ? '#fef3c7' : '#fbcfe8');
              tctx.fillRect(px + 3 + ((h >>> 4) % 10), py + 3 + ((h >>> 8) % 10), 2, 1);
            }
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

        if (!isLockedFrontier) {
          drawSubtleGroundDecals(tctx, App.world, x, y, px, py, S, h, tp, roadKind, snowQ, season);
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

        // Visual Overhaul Pass 1: Baked stepped grounding AO along wall, cliff, and doorway bases (skipped on locked frontier)
        if (!isLockedFrontier && !Sim.isWallTile(tp) && tp !== T.CLIFF) {
          let hasNorthAO = false;
          let hasWestAO = false;
          if (y > 0) {
            const northT = App.world.grid[y - 1][x].type;
            if (northT === T.CLIFF) {
              drawSteppedAO(tctx, px, py, S, 1, AO_CLIFF_SOUTH_ALPHAS, true);
              hasNorthAO = true;
            } else if (Sim.isWallTile(northT) || northT === T.STONE_GRANARY || northT === T.IRON_BAR_WALL) {
              drawSteppedAO(tctx, px, py, S, 1, AO_SOUTH_WALL_ALPHAS, true);
              hasNorthAO = true;
            } else if (Sim.isAnyDoorTile(northT)) {
              drawSteppedAO(tctx, px, py, S, 1, AO_DOOR_SOUTH_ALPHAS, true);
              hasNorthAO = true;
            } else if (northT === T.GRANITE_NODE || northT === T.STONE_NODE || northT === T.IRON_ORE) {
              tctx.fillStyle = 'rgba(4,6,10,0.20)';
              tctx.fillRect(px + 2, py, S - 4, 1);
              tctx.fillStyle = 'rgba(4,6,10,0.09)';
              tctx.fillRect(px + 3, py + 1, S - 6, 1);
            }
          }
          if (x > 0) {
            const westT = row[x - 1].type;
            if (westT === T.CLIFF) {
              drawSteppedAO(tctx, px, py, 1, S, AO_CLIFF_EAST_ALPHAS, false);
              hasWestAO = true;
            } else if (Sim.isWallTile(westT) || westT === T.STONE_GRANARY || westT === T.IRON_BAR_WALL) {
              drawSteppedAO(tctx, px, py, 1, S, AO_EAST_WALL_ALPHAS, false);
              hasWestAO = true;
            } else if (Sim.isAnyDoorTile(westT)) {
              drawSteppedAO(tctx, px, py, 1, S, AO_DOOR_EAST_ALPHAS, false);
              hasWestAO = true;
            }
          }
          if (!hasNorthAO && !hasWestAO && x > 0 && y > 0) {
            const nwT = App.world.grid[y - 1][x - 1].type;
            if (nwT === T.CLIFF || Sim.isWallTile(nwT) || nwT === T.STONE_GRANARY || nwT === T.IRON_BAR_WALL) {
              tctx.fillStyle = 'rgba(4,6,10,0.14)';
              tctx.fillRect(px, py, 2, 2);
              tctx.fillStyle = 'rgba(4,6,10,0.06)';
              tctx.fillRect(px, py + 2, 3, 1);
              tctx.fillRect(px + 2, py, 1, 2);
            }
          }
          // HD-2D subtle 2px exterior grounding creases along north & west sides of walls
          if (hd2d && !tile.isIndoors) {
            if (y + 1 < H && Sim.isWallTile(App.world.grid[y + 1][x].type)) {
              tctx.fillStyle = 'rgba(4,6,10,0.18)';
              tctx.fillRect(px, py + S - 1, S, 1);
              tctx.fillStyle = 'rgba(4,6,10,0.08)';
              tctx.fillRect(px, py + S - 2, S, 1);
            }
            if (x + 1 < W && Sim.isWallTile(row[x + 1].type)) {
              tctx.fillStyle = 'rgba(4,6,10,0.16)';
              tctx.fillRect(px + S - 1, py, 1, S);
              tctx.fillStyle = 'rgba(4,6,10,0.07)';
              tctx.fillRect(px + S - 2, py, 1, S);
            }
          }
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

          // v2.4.0c / Iconic Homestead: Estate lookup & optional 3/4 building facade tiles
          const wEid = App.world.structureEstateGrid ? App.world.structureEstateGrid[rowOff + x] : 0;
          const wEst = (wEid > 0 && App.world.getEstateById) ? App.world.getEstateById(wEid) : null;
          const useCastleWall = Boolean(castleSprites && wEst && castleSprites.isCastleEstate(wEst));
          if (useCastleWall) {
            const CT = castleSprites.CASTLE_TILES;
            const leftConn = (mask & 8) !== 0;
            const rightConn = (mask & 2) !== 0;
            const southOpen = (y + 1 < H) && !isWallConnectTile(App.world, x, y + 1) && !App.world.grid[y + 1][x].isIndoors;
            const northIndoor = (y > 0) && (App.world.grid[y - 1][x].isIndoors || isWallConnectTile(App.world, x, y - 1));
            const adjDoor = (x > 0 && Sim.isAnyDoorTile(App.world.grid[y][x - 1].type)) ||
                            (x + 1 < W && Sim.isAnyDoorTile(App.world.grid[y][x + 1].type));
            const isWindowSlot = southOpen && northIndoor && leftConn && rightConn && !adjDoor && ((x & 1) === 1);
            let ct;
            if (isWindowSlot) ct = (h & 1) ? CT.WIN_SLIT_B : CT.WIN_SLIT_A;
            else if (wEst.isGaol) ct = southOpen ? CT.WALL_DARK_BASE : CT.WALL_DARK[h & 1];
            else ct = southOpen ? CT.WALL_BASE : CT.WALL_STONE[h & 1];
            castleSprites.drawCastleTile(tctx, ct[0], ct[1], px, py, S);
            const wMaxInt = tp.maxIntegrity || 100;
            const wDurRatio = (typeof tile.integrity === 'number' ? tile.integrity : wMaxInt) / wMaxInt;
            if (wDurRatio <= 0.70 && castleSprites.isRuinsReady && castleSprites.isRuinsReady()) {
              const wRuinChance = wDurRatio < 0.35 ? 1.0 : (0.25 + ((0.70 - wDurRatio) / 0.35) * 0.65);
              if (wRuinChance >= 1.0 || ((h & 255) / 255) < wRuinChance) {
                const palIdx = castleSprites.getEstatePaletteIdx(wEst, wEid);
                castleSprites.drawRuinWallTile(tctx, palIdx, isWindowSlot ? 'WINDOW' : (southOpen ? 'STONE_BASE' : 'STONE_WALL'), h, px, py, S);
              }
            }
          } else if (bldgSprites) {
            const palIdx = bldgSprites.getEstatePaletteIdx(wEst, wEid);
            const BT = bldgSprites.BLDG_TILES;
            const isStoneW = (tp === T.STONE_WALL || tp === T.ASHLAR_WALL);
            const leftConn = (mask & 8) !== 0;
            const rightConn = (mask & 2) !== 0;
            const southOpen = (y + 1 < H) && !isWallConnectTile(App.world, x, y + 1) && !App.world.grid[y + 1][x].isIndoors;
            const northIndoor = (y > 0) && (App.world.grid[y - 1][x].isIndoors || isWallConnectTile(App.world, x, y - 1));
            const adjDoor = (x > 0 && Sim.isAnyDoorTile(App.world.grid[y][x - 1].type)) ||
                            (x + 1 < W && Sim.isAnyDoorTile(App.world.grid[y][x + 1].type));
            const isWindowSlot = southOpen && northIndoor && leftConn && rightConn && !adjDoor && ((x & 1) === 1);
            let wt;
            if (isStoneW) {
              wt = isWindowSlot ? BT.STONE_WIN : (southOpen ? BT.STONE_BASE : BT.STONE_WALL);
            } else if (!leftConn && rightConn) {
              wt = BT.TIMBER_WALL_L;
            } else if (leftConn && !rightConn) {
              wt = BT.TIMBER_WALL_R;
            } else if (isWindowSlot) {
              wt = (h & 1) ? BT.WOOD_WIN_B : BT.WOOD_WIN_A;
            } else {
              wt = (h & 1) ? BT.TIMBER_WALL_M2 : BT.TIMBER_WALL_M;
            }
            bldgSprites.drawBldgTile(tctx, palIdx, wt[0], wt[1], px, py, S);
            // Threshold-based ruins swapping (>70% healthy, 35%-70% organic partial, <35% fully ruined)
            const wMaxInt = tp.maxIntegrity || 100;
            const wDurRatio = (typeof tile.integrity === 'number' ? tile.integrity : wMaxInt) / wMaxInt;
            if (wDurRatio <= 0.70 && bldgSprites.isRuinsReady && bldgSprites.isRuinsReady()) {
              const wRuinChance = wDurRatio < 0.35 ? 1.0 : (0.25 + ((0.70 - wDurRatio) / 0.35) * 0.65);
              if (wRuinChance >= 1.0 || ((h & 255) / 255) < wRuinChance) {
                const ruinKind = isWindowSlot ? 'WINDOW' : (isStoneW ? (southOpen ? 'STONE_BASE' : 'STONE_WALL') : 'TIMBER_WALL');
                bldgSprites.drawRuinWallTile(tctx, palIdx, ruinKind, h, px, py, S);
              }
            }
            // Grounded stone foundation lip along south-facing timber facades
            if (!isStoneW && southOpen) {
              tctx.fillStyle = '#57534e';
              tctx.fillRect(px, py + S - 3, S, 2);
              tctx.fillStyle = '#292524';
              tctx.fillRect(px, py + S - 1, S, 1);
            }
          } else {
            tctx.drawImage(atlasCanvas, mask * S, wallRow * S, S, S, px, py, S, S);
          }

          if (!bldgSprites && !useCastleWall && wEst && !Sim.isCivicEstate(wEst)) {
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

          // Visual Overhaul Pass 1: 2.5D Wall Facade (beveled top cap + darker 4px south vertical face)
          const wallN = y > 0 && Sim.isWallTile(App.world.grid[y - 1][x].type);
          const wallS = y + 1 < H && Sim.isWallTile(App.world.grid[y + 1][x].type);
          const isStoneFace = (tp === T.STONE_WALL || tp === T.ASHLAR_WALL);
          const fxL = (mask & 8) ? 0 : 2;
          const fxR = (mask & 2) ? S : S - 2;
          const fwW = fxR - fxL;
          if (!wallN) {
            tctx.fillStyle = isStoneFace ? 'rgba(255, 248, 232, 0.18)' : 'rgba(255, 236, 200, 0.16)';
            tctx.fillRect(px + fxL, py + 1, fwW, 1);
            if (!(mask & 8)) {
              tctx.fillRect(px + fxL, py + 1, 1, Math.min(S - 2, wallS ? S - 1 : S - 5));
            }
          }
          if (!wallS) {
            tctx.fillStyle = isStoneFace ? 'rgba(226, 232, 240, 0.20)' : 'rgba(217, 160, 96, 0.16)';
            tctx.fillRect(px + fxL, py + S - 5, fwW, 1);
            tctx.fillStyle = 'rgba(6, 8, 12, 0.58)';
            tctx.fillRect(px + fxL, py + S - 4, fwW, 1);
            if (isStoneFace) {
              tctx.fillStyle = 'rgba(14, 20, 28, 0.42)';
              tctx.fillRect(px + fxL, py + S - 4, fwW, 2);
              tctx.fillStyle = 'rgba(8, 12, 18, 0.64)';
              tctx.fillRect(px + fxL, py + S - 2, fwW, 2);
              tctx.fillStyle = 'rgba(6, 10, 16, 0.34)';
              const jOff = ((x & 1) === 0) ? 3 : 5;
              for (let jx = fxL + jOff; jx < fxR - 1; jx += 5) {
                tctx.fillRect(px + jx, py + S - 4, 1, 3);
              }
            } else {
              tctx.fillStyle = 'rgba(18, 9, 4, 0.46)';
              tctx.fillRect(px + fxL, py + S - 4, fwW, 2);
              tctx.fillStyle = 'rgba(10, 5, 2, 0.68)';
              tctx.fillRect(px + fxL, py + S - 2, fwW, 2);
              tctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
              for (let pxOff = fxL + 2; pxOff < fxR - 1; pxOff += 4) {
                tctx.fillRect(px + pxOff, py + S - 4, 1, 3);
              }
            }
            tctx.fillStyle = 'rgba(4, 6, 10, 0.76)';
            tctx.fillRect(px + fxL, py + S - 1, fwW, 1);
            // HD-2D crisp 5px south-wall 2.5D vertical facade lip (highlight + shaded face + dark underside edge)
            if (hd2d) {
              tctx.fillStyle = isStoneFace ? 'rgba(255, 248, 232, 0.25)' : 'rgba(240, 194, 134, 0.22)';
              tctx.fillRect(px + fxL, py + S - 5, fwW, 1);
              tctx.fillStyle = isStoneFace ? 'rgba(12, 18, 28, 0.30)' : 'rgba(20, 10, 4, 0.32)';
              tctx.fillRect(px + fxL, py + S - 4, fwW, 3);
              tctx.fillStyle = 'rgba(4, 6, 10, 0.84)';
              tctx.fillRect(px + fxL, py + S - 1, fwW, 1);
            }
            if (!bldgSprites && isStoneFace && y + 1 < H && !App.world.grid[y + 1][x].isIndoors && snowQ < 6 && isOldStoneWallTile(App.world, x, y)) {
              tctx.fillStyle = isWinter ? '#35483b' : '#3f6a37';
              tctx.fillRect(px + fxL + 1 + (h % Math.max(1, fwW - 4)), py + S - 2, 2, 2);
              tctx.fillStyle = isWinter ? '#2b3d32' : '#2d4a2b';
              tctx.fillRect(px + fxL + 1 + ((h >>> 4) % Math.max(1, fwW - 3)), py + S - 1, 2, 1);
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
          if (!bldgSprites && tile.integrity < maxInt * 0.60) {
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
          blitPropSprite(tctx, tp === T.STONE_BRAZIER ? 'st_shadow_prop_md' : 'st_shadow_prop_sm', px, py, S);
          const pCol = tp === T.STONE_BRAZIER ? PROP_COL.STONE_BRAZIER : PROP_COL.TORCH_POST;
          tctx.drawImage(atlasCanvas, pCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          const postLitNow = App.world.isLampPostActive ? App.world.isLampPostActive(x, y, rowOff + x) : tile.lampLit;
          if (snowQ >= 3 && !postLitNow && !tile.onFire) {
            tctx.fillStyle = SNOW_LUT_HI[snowQ];
            if (tp === T.STONE_BRAZIER) {
              tctx.fillRect(px + 4, py + 4, S - 8, 2);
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
          tctx.fillStyle = 'rgba(6, 8, 12, 0.28)';
          tctx.fillRect(px + 2, py + S - 2, S - 4, 1);
          tctx.fillStyle = 'rgba(6, 8, 12, 0.12)';
          tctx.fillRect(px + 2, py + S - 1, S - 4, 1);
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
          tctx.fillStyle = 'rgba(6, 8, 12, 0.28)';
          tctx.fillRect(px + 2, py + S - 2, S - 4, 1);
          tctx.fillStyle = 'rgba(6, 8, 12, 0.12)';
          tctx.fillRect(px + 2, py + S - 1, S - 4, 1);
        } else if (tp === T.WOOD_DOOR) {
          const leftW = x > 0 && isWallConnectTile(App.world, x - 1, y);
          const rightW = x + 1 < W && isWallConnectTile(App.world, x + 1, y);
          const dEid = App.world.structureEstateGrid ? App.world.structureEstateGrid[rowOff + x] : 0;
          const dEst = (dEid > 0 && App.world.getEstateById) ? App.world.getEstateById(dEid) : null;
          const isMootDoor = Boolean((dEst && (dEst.isMootHall || dEst.isGuildhall)) ||
            (App.world.mootHall && x === App.world.mootHall.doorX && y === App.world.mootHall.doorY) ||
            (App.world.guildhall && (x === App.world.guildhall.doorX || x === App.world.guildhall.doorX2) && y === App.world.guildhall.doorY));
          if (castleSprites && (isMootDoor || (dEst && castleSprites.isCastleEstate(dEst)))) {
            const dRect = isMootDoor ? castleSprites.CASTLE_TILES.DOOR_IRON_ARCH : castleSprites.CASTLE_TILES.DOOR_IRON_SQ;
            castleSprites.drawCastleRect(tctx, dRect, px, py, S, S);
          } else if (bldgSprites) {
            const palIdx = bldgSprites.getEstatePaletteIdx(dEst, dEid);
            const isGrandDoor = Boolean((dEst && ((dEst.tier || 1) >= 4 || dEst.isTavern || dEst.isMootHall)) ||
              (App.world.mootHall && x === App.world.mootHall.doorX && y === App.world.mootHall.doorY));
            const dt = isGrandDoor ? bldgSprites.BLDG_TILES.DOOR_ARCH_L : bldgSprites.BLDG_TILES.DOOR_PLANK;
            bldgSprites.drawBldgTile(tctx, palIdx, dt[0], dt[1], px, py, S);
          } else {
            const dCol = (leftW || rightW) ? PROP_COL.DOOR_H : PROP_COL.DOOR_V;
            tctx.drawImage(atlasCanvas, dCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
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
          }
          tctx.fillStyle = 'rgba(6, 8, 12, 0.28)';
          tctx.fillRect(px + 2, py + S - 2, S - 4, 1);
          tctx.fillStyle = 'rgba(6, 8, 12, 0.12)';
          tctx.fillRect(px + 2, py + S - 1, S - 4, 1);
        } else if (tp === T.BED) {
          const bOrient = tile.bedOrient || (App.world.resolveBedOrientation ? App.world.resolveBedOrientation(x, y) : 'N');
          if (!cozySprites || !cozySprites.drawCozyBed(tctx, bOrient, px, py, S)) {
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
          }
        } else if (tp === T.HEARTH) {
          if (!intSprites || !intSprites.drawInteriorFireplace(tctx, false, 0, px, py, S)) {
            blitPropSprite(tctx, 'st_shadow_prop_md', px, py, S);
            tctx.drawImage(atlasCanvas, PROP_COL.HEARTH * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
            blitPropSprite(tctx, 'st_outline_hearth', px, py, S);
          }
        } else if (tp === T.WOOD_CRATE) {
          if (cozySprites && tile.isIndoors) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.CHEST, px, py + 2, S, S - 2);
          } else {
            blitPropSprite(tctx, 'st_shadow_prop_md', px, py, S);
            tctx.drawImage(atlasCanvas, PROP_COL.CRATE * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
            blitPropSprite(tctx, 'st_outline_crate', px, py, S);
          }
          if (snowQ >= 3 && !tile.isIndoors && !isWallWarmedAbove15(App.world, x, y, tile)) {
            const cH = snowQ >= 10 ? 3 : 2;
            tctx.fillStyle = SNOW_LUT_HI[snowQ];
            tctx.fillRect(px + 2, py + 1, S - 4, cH);
            tctx.fillStyle = SNOW_LUT_SHAD[snowQ];
            tctx.fillRect(px + 2, py + cH, S - 4, 1);
          }
        } else if (tp === T.DRYING_RACK) {
          blitPropSprite(tctx, 'st_shadow_prop_md', px, py, S);
          tctx.drawImage(atlasCanvas, PROP_COL.RACK * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
        } else if (tp === T.STONE_GRANARY) {
          if (castleSprites) {
            const gt = castleSprites.CASTLE_TILES.WALL_DARK[h & 1];
            castleSprites.drawCastleTile(tctx, gt[0], gt[1], px, py, S);
            tctx.fillStyle = '#475569';
            tctx.fillRect(px + 1, py + 1, S - 2, 2);
            if (cozySprites) {
              cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.GRAIN_SACK, px + 4, py + 3, 8, 12);
            }
          } else if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.BARREL_A, px, py + 1, 8, 14);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.GRAIN_SACK, px + 7, py + 1, 9, 14);
          } else {
            blitPropSprite(tctx, 'st_shadow_prop_md', px, py, S);
            tctx.drawImage(atlasCanvas, PROP_COL.GRANARY * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
            blitPropSprite(tctx, 'st_outline_granary', px, py, S);
          }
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
          blitPropSprite(tctx, 'st_shadow_prop_sm', px, py, S);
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
          if (envSprites) {
            envSprites.drawEnvProp32(tctx, envSprites.ENV_PROP_BOULDER, px + S * 0.5, py + S + 1, 17, 17, h, season, false, -1);
          } else {
            blitPropSprite(tctx, 'st_shadow_prop_md', px, py, S);
            const bCol = (h & 1) ? PROP_COL.BOULDER_B : PROP_COL.BOULDER_A;
            tctx.drawImage(atlasCanvas, bCol * S, ATLAS_ROW.PROPS * S, S, S, px, py, S, S);
          }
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
          if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.DESK, px, py + 2, S, 12);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.OPEN_BOOK, px + 4, py + 2, 8, 6);
          } else {
            blitPropSprite(tctx, 'st_seed_ledger', px, py, S);
          }
        } else if (tp === T.CASE_LEDGER) {
          if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.DESK, px, py + 2, S, 12);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.SCROLL_QUILL, px + 4, py + 1, 8, 8);
          } else {
            blitPropSprite(tctx, 'st_case_ledger', px, py, S);
          }
        } else if (tp === T.MORGUE_SLAB) {
          blitPropSprite(tctx, 'st_morgue_slab', px, py, S);
        } else if (tp === T.IRON_ORE) {
          if (envSprites) {
            envSprites.drawEnvProp32(tctx, envSprites.ENV_PROP_BOULDER, px + S * 0.5, py + S + 1, 17, 17, h, season, false, 1);
            // Distinct rust-amber & iron ore vein glints
            tctx.fillStyle = '#d97706';
            tctx.fillRect(px + 4, py + 8, 2.5, 2.5);
            tctx.fillRect(px + 9, py + 11, 2.5, 2);
            tctx.fillStyle = '#f59e0b';
            tctx.fillRect(px + 5, py + 8, 1.2, 1.2);
            tctx.fillStyle = '#cbd5e1';
            tctx.fillRect(px + 8, py + 7, 2, 1.5);
          } else {
            blitPropSprite(tctx, 'st_iron_ore', px, py, S);
          }
        } else if (tp === T.IRONWOOD_TREE) {
          // Drawn as towering multi-tile Gentle Forest tree in unified Y-sorted pass when active
          if (!envTreesActive) {
            blitPropSprite(tctx, 'st_ironwood_tree', px, py, S);
          }
        } else if (tp === T.GRANITE_NODE) {
          if (envSprites) {
            envSprites.drawEnvProp32(tctx, envSprites.ENV_PROP_BOULDER, px + S * 0.5, py + S + 1, 18, 18, h, season, false, 2);
            // Crisp pale granite facet highlights
            tctx.fillStyle = '#cbd5e1';
            tctx.fillRect(px + 5, py + 6, 4, 2);
            tctx.fillRect(px + 9, py + 10, 2.5, 2);
            tctx.fillStyle = '#f8fafc';
            tctx.fillRect(px + 6, py + 6, 2, 1);
          } else {
            blitPropSprite(tctx, 'st_granite_node', px, py, S);
          }
        } else if (tp === T.FORGE_LEDGER) {
          if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.DESK, px, py + 2, S, 12);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.SCROLL_QUILL, px + 4, py + 1, 8, 8);
          } else {
            blitPropSprite(tctx, 'st_forge_ledger', px, py, S);
          }
        } else if (tp === T.BLOOMERY) {
          blitPropSprite(tctx, tile.fuel > 0 ? 'st_bloomery_hot' : 'st_bloomery_cold', px, py, S);
        } else if (tp === T.ANVIL) {
          blitPropSprite(tctx, 'st_anvil', px, py, S);
        } else if (tp === T.ARMORY_RACK) {
          blitPropSprite(tctx, 'st_shadow_prop_md', px, py, S);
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
          blitPropSprite(tctx, 'st_alembic', px, py, S);
          if (tile.alembicStock && tile.alembicStock.progress > 0) {
            tctx.fillStyle = '#2dd4bf';
            tctx.fillRect(px + 6, py + 10, 2, 2);
            tctx.fillStyle = '#fef08a';
            tctx.fillRect(px + 10, py + 10, 2, 2);
          }
        } else if (tp === T.APOTHECARY_SHELF) {
          if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.BOOKCASE, px + 1, py - 2, S - 2, S + 2);
          } else {
            blitPropSprite(tctx, 'st_shadow_prop_md', px, py, S);
            tctx.fillStyle = '#4a2511';
            tctx.fillRect(px + 2, py + 2, 12, 12);
            tctx.fillStyle = '#1f2937';
            tctx.fillRect(px + 3, py + 3, 10, 3);
            tctx.fillRect(px + 3, py + 8, 10, 3);
          }
          const ap = tile.apothecary;
          if (!ap || (ap.poultice || 0) > 0) { tctx.fillStyle = '#4ade80'; tctx.fillRect(px + 4, py + 4, 2, 2); }
          if (!ap || (ap.frostTonic || 0) > 0) { tctx.fillStyle = '#38bdf8'; tctx.fillRect(px + 7, py + 4, 2, 2); }
          if (!ap || (ap.calmingDraught || 0) > 0) { tctx.fillStyle = '#c084fc'; tctx.fillRect(px + 10, py + 4, 2, 2); }
          if (ap && (ap.herbs || 0) > 0) { tctx.fillStyle = '#14b8a6'; tctx.fillRect(px + 4, py + 9, 5, 2); }
        } else if (tp === T.ALCHEMY_LEDGER) {
          if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.DESK, px, py + 2, S, 12);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.OPEN_BOOK, px + 4, py + 2, 8, 6);
          } else {
            blitPropSprite(tctx, 'st_alchemy_ledger', px, py, S);
          }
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
          // Royal woven aisle runner (Iconic Castle carpet tile when loaded, crimson/gold trim)
          if (castleIntSprites) {
            const crp = castleIntSprites.CASTLE_INT_TILES.CARPET_TILE;
            castleIntSprites.drawCastleInteriorTile(tctx, crp[0], crp[1], px + 2, py, S - 4, 16);
          } else {
            tctx.fillStyle = '#7f1d1d';
            tctx.fillRect(px + 2, py, S - 4, S);
            tctx.fillStyle = '#991b1b';
            tctx.fillRect(px + 4, py, S - 8, S);
            tctx.fillStyle = '#fbbf24';
            tctx.fillRect(px + 7, py + 6, 2, 4);
          }
          tctx.fillStyle = '#d97706';
          tctx.fillRect(px + 2.5, py, 1.2, S);
          tctx.fillRect(px + S - 3.7, py, 1.2, S);
        } else if (tp === T.MOOT_BENCH) {
          if (castleFurnSprites) {
            castleFurnSprites.drawCastleFurn32(tctx, castleFurnSprites.CASTLE_FURN32_RECTS.BENCH_LONG, px, py + 4, S, 10);
          } else if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.CHAIR_UP, px + 1, py + 4, 7, 9);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.CHAIR_UP, px + 8, py + 4, 7, 9);
          } else {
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
          }
        } else if (tp === T.COUNCIL_DAIS) {
          // Raised stone/oak speaker's rostrum on royal mat with Iconic Castle Throne (32x80) when loaded
          tctx.fillStyle = 'rgba(127, 29, 29, 0.55)';
          tctx.fillRect(px + 1, py + 1, S - 2, S - 2);
          if (castleThroneSprites) {
            castleThroneSprites.drawCastleThrone(tctx, px, py, S);
          } else if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.DESK, px, py + 2, S, 12);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.OPEN_BOOK, px + 4, py + 2, 8, 6);
            tctx.fillStyle = '#f59e0b';
            tctx.fillRect(px + 2, py + 2, S - 4, 1.2);
            tctx.fillStyle = '#fbbf24';
            tctx.fillRect(px + 11.5, py + 2.2, 2.2, 2.2);
          } else {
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
          }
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
        } else if (tp === T.TOWN_WELL) {
          blitPropSprite(tctx, 'town_well', px, py, S);
        } else if (tp === T.MARKET_STALL) {
          blitPropSprite(tctx, 'market_stall', px, py, S);
        } else if (tp === T.NOTICE_BOARD) {
          blitPropSprite(tctx, 'notice_board', px, py, S);
        } else if (tp === T.HNEFATAFL_TABLE) {
          blitPropSprite(tctx, 'hnefatafl_table', px, py, S);
        } else if (tp === T.STORY_FIREPIT) {
          blitPropSprite(tctx, 'story_firepit', px, py, S);
        } else if (tp === T.SPARRING_DUMMY) {
          blitPropSprite(tctx, 'sparring_dummy', px, py, S);
        } else if (tp === T.QUOITS_PIT) {
          blitPropSprite(tctx, 'quoits_pit', px, py, S);
        } else if (tp === T.BOWLING_LANE) {
          blitPropSprite(tctx, 'bowling_lane', px, py, S);
        } else if (tp === T.MAYPOLE) {
          blitPropSprite(tctx, 'maypole', px, py, S);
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
        } else if (tp === T.WOOD_GATE) {
          const gMask = getTimberFenceMask(App.world, x, y);
          const isVert = Boolean((gMask & 5) && !(gMask & 10));
          blitPropSprite(tctx, isVert ? 'wood_gate_v' : 'wood_gate_h', px, py, S);
        } else if (tp === T.DECOR_SIGNPOST) {
          blitPropSprite(tctx, 'decor_signpost', px, py, S);
        } else if (tp === T.DECOR_BARREL_CLUSTER) {
          blitPropSprite(tctx, 'decor_barrel_cluster', px, py, S);
        } else if (tp === T.ARENA_SAND) {
          // Warm 3-tone raked sand floor with outer hemp ring ropes & drop shadow (DVR-safe neighbor fallback!)
          tctx.fillStyle = '#a88959';
          tctx.fillRect(px, py, S, S);
          drawTileMicroNoise(tctx, px, py, S, x, y, h, 3, isAutumn, isWinter);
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
        } else if (tp === T.GUILD_DESK) {
          const sec = tile.guildSector || 'industry';
          const isNorth = sec === 'industry' || sec === 'food';
          // Grounded shadow + dark oak desk + corridor-side chair
          tctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
          tctx.fillRect(px + 1, py + 11, S - 2, 3);
          tctx.fillStyle = '#3b2211';
          tctx.fillRect(px + 1, py + 4, S - 2, 8);
          tctx.fillStyle = '#6c3f1d';
          tctx.fillRect(px + 2, py + 3, S - 4, 6);
          tctx.fillStyle = '#8b5a2b';
          tctx.fillRect(px + 2, py + 3, S - 4, 2);
          // Chair tucked on corridor side
          const chairY = isNorth ? (py + 12) : (py + 1);
          tctx.fillStyle = '#2a180d';
          tctx.fillRect(px + 6, chairY, 4, 3);
          tctx.fillStyle = '#92400e';
          tctx.fillRect(px + 6.5, chairY + 0.5, 3, 1.8);
          if (sec === 'industry') {
            // Foreman: blueprint parchment + stone/timber samples
            tctx.fillStyle = '#e2e8f0';
            tctx.fillRect(px + 3, py + 4, 6, 4);
            tctx.fillStyle = '#0284c7';
            tctx.fillRect(px + 4, py + 5, 4, 1);
            tctx.fillRect(px + 4, py + 6.5, 3, 0.8);
            tctx.fillStyle = '#94a3b8';
            tctx.fillRect(px + 10.5, py + 4.5, 3, 3);
            tctx.fillStyle = '#a16207';
            tctx.fillRect(px + 10, py + 7.5, 4, 2);
          } else if (sec === 'food') {
            // Quartermaster: open leather ledger + supply barrel
            tctx.fillStyle = '#78350f';
            tctx.fillRect(px + 3, py + 4, 6.5, 4.5);
            tctx.fillStyle = '#fef3c7';
            tctx.fillRect(px + 3.5, py + 4.5, 2.5, 3.5);
            tctx.fillRect(px + 6.5, py + 4.5, 2.5, 3.5);
            tctx.fillStyle = '#5c3a1e';
            tctx.fillRect(px + 10.5, py + 3.5, 3.5, 5);
            tctx.fillStyle = '#94a3b8';
            tctx.fillRect(px + 10.5, py + 5, 3.5, 0.8);
            tctx.fillRect(px + 10.5, py + 7, 3.5, 0.8);
          } else if (sec === 'culture') {
            // Ringleader: festive crimson & gold banner scroll + quill
            tctx.fillStyle = '#991b1b';
            tctx.fillRect(px + 3, py + 4, 6, 4);
            tctx.fillStyle = '#fbbf24';
            tctx.fillRect(px + 4, py + 5, 4, 1.5);
            tctx.fillStyle = '#fef2f2';
            tctx.fillRect(px + 10.5, py + 3.5, 1.5, 4);
            tctx.fillStyle = '#dc2626';
            tctx.fillRect(px + 11.5, py + 4, 2.5, 4);
          } else {
            // Captain of the Watch: patrol map + red wax seal + weapon rack
            tctx.fillStyle = '#fde68a';
            tctx.fillRect(px + 3, py + 4, 6, 4);
            tctx.fillStyle = '#1d4ed8';
            tctx.fillRect(px + 4, py + 5.5, 3.5, 1);
            tctx.fillStyle = '#dc2626';
            tctx.fillRect(px + 7, py + 6.5, 1.3, 1.3);
            tctx.fillStyle = '#475569';
            tctx.fillRect(px + 11, py + 2.5, 1.4, 6.5);
            tctx.fillStyle = '#cbd5e1';
            tctx.fillRect(px + 10.3, py + 2, 2.8, 1.5);
          }
        } else if (tp === T.BREWING_VAT) {
          if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.BARREL_A, px, py + 1, 9, 14);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.BARREL_B, px + 8, py + 2, 8, 13);
            tctx.fillStyle = '#fbbf24';
            tctx.fillRect(px + 4, py + 10, 2, 2);
          } else {
            blitPropSprite(tctx, 'st_brewing_vat', px, py, S);
          }
        } else if (tp === T.BAR_COUNTER) {
          if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.BAR_COUNTER, px, py + 3, S, 13);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.BARREL_A, px + 1, py - 1, 7, 10);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.MUG, px + 9, py + 2, 4, 5);
          } else {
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
          }
        } else if (tp === T.TAVERN_TABLE) {
          if (cozySprites) {
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.CHAIR_DOWN, px + 5, py - 1, 6, 7);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.CHAIR_UP, px + 5, py + 11, 6, 5);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.TABLE, px + 1, py + 2, S - 2, 12);
            cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.MUG, px + 3, py + 4, 4, 5);
            if ((x + y) & 1) cozySprites.drawCozyProp(tctx, cozySprites.COZY_RECTS.BREAD, px + 8, py + 4, 5, 4);
          } else {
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
            }
          }
          if (!cozySprites && ((x + y) & 1)) {
            tctx.fillStyle = '#fef08a';
            tctx.fillRect(px + 10, py + 6, 2, 2);
          } else {
            tctx.fillStyle = '#fde68a';
            tctx.fillRect(px + 10, py + 7, 2, 1.5);
          }
        } else if (tp === T.BERRY_BUSH) {
          const stagger = (h % 100) / 100;
          const bushDormant = (isWinter && (cellSnow > 0.22 || seasonProg > 0.15)) ||
                              (isSpring && cellSnow > 0.30 && seasonProg < 0.20);
          const bushOx = ((h >>> 4) % 5) - 2;
          const bushOy = ((h >>> 7) % 3) - 1;
          if (envSprites) {
            const depleted = bushDormant || (tile.berries || 0) <= 0;
            envSprites.drawEnvProp32(
              tctx,
              envSprites.ENV_PROP_BUSH,
              px + S * 0.5 + bushOx,
              py + S - 1 + bushOy,
              bushDormant ? 13 : 16,
              bushDormant ? 12 : 15,
              h,
              season,
              depleted,
              -1
            );
            if (snowQ >= 2 && tile.temp <= 15) {
              tctx.fillStyle = SNOW_LUT_HI[snowQ];
              tctx.fillRect(px + 4 + bushOx, py + 4 + bushOy, S - 8, snowQ >= 9 ? 2.5 : 1.8);
            }
          } else if (bushDormant) {
            const dCol = (snowQ >= 3 && tile.temp <= 15) ? PROP_COL.BUSH_DORMANT_SNOW : PROP_COL.BUSH_DORMANT;
            tctx.drawImage(atlasCanvas, dCol * S, ATLAS_ROW.PROPS * S, S, S, px + bushOx, py + bushOy, S, S);
          } else {
            const bCol = (h & 1) ? PROP_COL.BUSH_B : PROP_COL.BUSH_A;
            tctx.drawImage(atlasCanvas, bCol * S, ATLAS_ROW.PROPS * S, S, S, px + bushOx, py + bushOy, S, S);
            if (isSpring && tile.berries === 0) {
              tctx.fillStyle = '#3b5e34';
              tctx.fillRect(px + 4 + bushOx, py + 4 + bushOy, 4, 2);
              if ((h & 1) === 0) {
                tctx.fillStyle = '#e2e8f0';
                tctx.fillRect(px + 5 + bushOx, py + 5 + bushOy, 1.5, 1.5);
                tctx.fillRect(px + 10 + bushOx, py + 7 + bushOy, 1.5, 1.5);
              }
            } else if (isAutumn && seasonProg >= stagger * 0.55) {
              tctx.fillStyle = AUTUMN_LEAF_COLORS[(h >>> 2) & 3];
              tctx.globalAlpha = 0.78;
              tctx.fillRect(px + 3 + bushOx, py + 3 + bushOy, S - 6, 5);
              tctx.fillRect(px + 2 + bushOx, py + 6 + bushOy, S - 5, 4);
              tctx.globalAlpha = 1.0;
            }
            if (snowQ >= 2 && tile.temp <= 15) {
              tctx.fillStyle = SNOW_LUT_HI[snowQ];
              tctx.fillRect(px + 4 + bushOx, py + 4 + bushOy, S - 8, snowQ >= 9 ? 2.5 : 1.8);
            }
          }
        } else if (tp === T.HERB_PATCH) {
          const herbDormant = (isWinter && cellSnow > 0.25) || (tile.charges || 0) <= 0;
          if (envSprites) {
            envSprites.drawEnvProp32(
              tctx,
              envSprites.ENV_PROP_FERN,
              px + S * 0.5,
              py + S - 1,
              herbDormant ? 13 : 16,
              herbDormant ? 14 : 18,
              h,
              season,
              herbDormant,
              -1
            );
            if (!herbDormant) {
              tctx.fillStyle = '#5eead4';
              tctx.fillRect(px + 5, py + 5, 2, 2);
              tctx.fillStyle = '#c084fc';
              tctx.fillRect(px + 9, py + 6, 2, 2);
              if ((tile.charges || 0) >= 3) {
                tctx.fillStyle = '#99f6e4';
                tctx.fillRect(px + 7, py + 8, 1.5, 1.5);
              }
            }
          } else if (herbDormant) {
            tctx.fillStyle = '#2f3e34';
            tctx.fillRect(px + 4, py + 9, 8, 2);
            tctx.fillRect(px + 5, py + 7, 2, 3);
            tctx.fillRect(px + 9, py + 8, 2, 2);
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
        } else if (envSprites && tp === T.DIRT && tile.hadTreeStump && !tile.isIndoors && roadKind === 0 && snowQ < 9 && (tile.traffic || 0) < 0.25) {
          const inLot = App.world.lotEstateGrid && App.world.lotEstateGrid[rowOff + x] > 0;
          const inZone = App.world.zoneGrid && App.world.zoneGrid[rowOff + x] > 0;
          const inCivic = App.world.isTileInAnyCivicZone && App.world.isTileInAnyCivicZone(x, y);
          if (!inLot && !inZone && !inCivic) {
            envSprites.drawEnvCutStump(tctx, px + S * 0.5, py + S - 2);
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
        if (clipRegion && (dec.x < minTx - 1 || dec.x > maxTx + 1 || dec.y < minTy - 1 || dec.y > maxTy + 1)) continue;
        const k = dec.kind;
        if (k === 'spring_bunting_post' || k === 'summer_fair_pennant') continue;
        blitPropSprite(tctx, k, dec.x * S, dec.y * S, S);
      }
    }

    bakeAmbientClutterLayer(tctx, S, season, minTx, minTy, maxTx, maxTy);
    if (App.world.intersectionAnchors && App.world.intersectionAnchors.length > 0) {
      ensurePropSprites(S);
      for (let ai = 0; ai < App.world.intersectionAnchors.length; ai++) {
        const anc = App.world.intersectionAnchors[ai];
        if (!anc || !App.world.inBounds(anc.x, anc.y)) continue;
        if (clipRegion && (anc.x < minTx - 1 || anc.x > maxTx + 1 || anc.y < minTy - 1 || anc.y > maxTy + 1)) continue;
        blitPropSprite(tctx, anc.kind === 'signpost' ? 'int_corner_signpost' : 'int_corner_lantern', anc.x * S, anc.y * S, S);
      }
    }
    bakeEstateDollhouseDetails(tctx, S, season, minTx, minTy, maxTx, maxTy);
    if (clipRegion) {
      tctx.restore();
    }
    };

    const wasStripping = _stripBakeActive;
    const allowStriped = Boolean(opts && opts.allowStriped && App.lastTerrainBakeTick >= 0 && w === _lastTerrainWorldRef);
    let startedStriped = false;
    if (useMultiPartial) {
      for (let ri = 0; ri < dCount; ri++) {
        const rx0 = Math.max(0, w._dirtyRectX0[ri] | 0);
        const ry0 = Math.max(0, w._dirtyRectY0[ri] | 0);
        const rx1 = Math.min(W - 1, w._dirtyRectX1[ri] | 0);
        const ry1 = Math.min(H - 1, w._dirtyRectY1[ri] | 0);
        if (rx1 >= rx0 && ry1 >= ry0) bakeRegion(rx0, ry0, rx1, ry1, true);
      }
    } else if (isPartial) {
      bakeRegion(rectMinX, rectMinY, rectMaxX, rectMaxY, true);
    } else if (allowStriped && H > STRIP_BAKE_ROWS) {
      startedStriped = true;
      _stripBakeActive = true;
      _stripBakeWorldRef = w;
      _stripBakeFn = bakeRegion;
      _stripBakeW = W;
      _stripBakeH = H;
      _stripBakeT = T;
      _stripBakeBldgSprites = bldgSprites;
      const y1 = Math.min(H - 1, STRIP_BAKE_ROWS - 1);
      bakeRegion(0, 0, W - 1, y1, true);
      _stripBakeNextY = y1 + 1;
      _lastTerrainBakeTiles = W * (y1 + 1);
      if (_stripBakeNextY >= H) {
        _stripBakeActive = false;
        _stripBakeFn = null;
        rebuildRoofCache(W, H, T, bldgSprites);
      }
    } else {
      _stripBakeActive = false;
      _stripBakeFn = null;
      bakeRegion(0, 0, W - 1, H - 1, false);
    }

    w.terrainDirty = false;
    w.terrainDirtySoft = false;
    w._terrainDirtyFull = false;
    App._atlasDirtyForTerrain = false;
    w._terrainDirtyMinX = W;
    w._terrainDirtyMinY = H;
    w._terrainDirtyMaxX = -1;
    w._terrainDirtyMaxY = -1;
    w._dirtyRectCount = 0;
    App.lastTerrainBakeTick = w.tickCount;
    App.lastTerrainBakeMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    _lastTerrainBakeFrame = App.frameCounter || 0;
    App.lastTerrainSeason = season;
    App.lastTerrainShoreIce = showShoreIce;
    _lastTerrainWorldRef = w;
    _lastTerrainSnowBand = snowBandNow;
    _lastTerrainHd2d = hd2d;
    _lastTerrainRoadRev = w._roadRev || 0;
    _lastTerrainSpriteEnv = spriteEnvOn;
    _lastTerrainEnvVer = envVerNow;
    _lastTerrainSpriteBldg = spriteBldgOn;
    _lastTerrainBldgVer = bldgVerNow;
    if (!startedStriped && !wasStripping && (!isPartial || hadUrgentDirty)) {
      rebuildRoofCache(W, H, T, bldgSprites);
    }
    _terrainBakeCount++;
    if (isPartial) {
      _lastTerrainBakeTiles = rectTiles;
      _partialTerrainBakeCount++;
    } else {
      if (!startedStriped) _lastTerrainBakeTiles = W * H;
      else _stripBakeCount++;
      _fullTerrainBakeCount++;
      _lastFullBakeReason = (opts && opts.reason) ? String(opts.reason) : (App.lastTerrainBakeTick === w.tickCount && !allowStriped ? 'direct' : 'full');
    }
    const bakeT1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    _lastTerrainBakeDurationMs = Math.max(0, bakeT1 - bakeT0);
    _totalTerrainBakeMs += _lastTerrainBakeDurationMs;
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
    const drawT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const frameDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : (App.frameDt > 0 ? Math.min(0.05, App.frameDt) : (1 / 60));
    if (App.simSpeed > 0) {
      _envSwayTimeSec += frameDt * Math.min(2.0, Math.max(0.5, Math.sqrt(App.simSpeed)));
    }
    const S = cfg.TILE_SIZE;
    const T = cfg.TILES;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Pre-pass: smooth frame-rate independent glide & pause freeze (zero logic impact, zero allocs)
    _occupiedRooms.fill(0);
    const BASE_GLIDE_TILES_PER_SEC = 3.2;
    const WALK_FRAMES_PER_TILE = 3.0;
    const TELEPORT_SNAP_DIST = 2.5;
    const ARRIVE_SNAP_DIST = 0.01;
    const WORK_STILL_THRESHOLD = 0.16;
    const DIR_HOLD_SEC = 0.15;
    const SUBTILE_DIR_DEADZONE = 0.35;
    const lerpSpeed = App.simSpeed === 0 ? 0.25 : Math.min(0.45, 0.14 * Math.max(0.6, App.simSpeed));
    const isPaused = App.simSpeed === 0;
    for (let i = 0; i < App.npcs.length; i++) {
      const npc = App.npcs[i];
      if (!npc.alive || npc.isOffMap || npc.inLodging) continue;
      if (!Number.isFinite(npc.renderX)) npc.renderX = Number.isFinite(npc.rx) ? npc.rx : npc.x;
      if (!Number.isFinite(npc.renderY)) npc.renderY = Number.isFinite(npc.ry) ? npc.ry : npc.y;
      if (typeof npc.facing !== 'number') npc.facing = 0;
      if (typeof npc.walkPhase !== 'number') npc.walkPhase = 0;
      if (typeof npc.stillTime !== 'number') npc.stillTime = 0.25;
      if (typeof npc.dirHoldTimer !== 'number') npc.dirHoldTimer = 0;
      if (typeof npc._visPrevX !== 'number') npc._visPrevX = npc.x;
      if (typeof npc._visPrevY !== 'number') npc._visPrevY = npc.y;

      if (!isPaused) {
        npc.dirHoldTimer = npc.dirHoldTimer > frameDt ? (npc.dirHoldTimer - frameDt) : 0;
        const stepDx = npc.x - npc._visPrevX;
        const stepDy = npc.y - npc._visPrevY;
        const logicalStepped = (stepDx !== 0 || stepDy !== 0);
        const dx = npc.x - npc.renderX;
        const dy = npc.y - npc.renderY;
        const dist = Math.hypot(dx, dy);
        const isTeleport = !Number.isFinite(dist) || dist > TELEPORT_SNAP_DIST;

        // Stabilized facing direction from logical tile step (+ deadzone & 0.15s 90-deg staircase hysteresis)
        let wantDir = -1;
        if (logicalStepped && !isTeleport) {
          const absSx = stepDx < 0 ? -stepDx : stepDx;
          const absSy = stepDy < 0 ? -stepDy : stepDy;
          if (absSx > absSy) {
            wantDir = stepDx > 0 ? 2 : 3;
          } else if (absSy > absSx) {
            wantDir = stepDy > 0 ? 0 : 1;
          } else {
            const hDir = stepDx > 0 ? 2 : 3;
            const vDir = stepDy > 0 ? 0 : 1;
            wantDir = (npc.facing === hDir || npc.facing === vDir) ? npc.facing : hDir;
          }
        } else if (!logicalStepped && !isTeleport && dist >= SUBTILE_DIR_DEADZONE) {
          const absDx = dx < 0 ? -dx : dx;
          const absDy = dy < 0 ? -dy : dy;
          wantDir = absDx >= absDy ? (dx > 0 ? 2 : 3) : (dy > 0 ? 0 : 1);
        }
        if (wantDir >= 0) {
          if (wantDir === npc.facing) {
            npc.dirHoldTimer = DIR_HOLD_SEC;
          } else if (!logicalStepped || ((npc.facing ^ 1) === wantDir) || npc.dirHoldTimer <= 0 || npc.stillTime >= WORK_STILL_THRESHOLD) {
            npc.facing = wantDir;
            npc.dirHoldTimer = DIR_HOLD_SEC;
          }
        }
        npc._visPrevX = npc.x;
        npc._visPrevY = npc.y;

        if (isTeleport) {
          npc.renderX = npc.x;
          npc.renderY = npc.y;
          npc.walkPhase = 0;
          npc._msIsMoving = false;
          npc.stillTime = 0.25;
          npc.dirHoldTimer = 0;
        } else if (dist < ARRIVE_SNAP_DIST) {
          npc.renderX = npc.x;
          npc.renderY = npc.y;
          npc._msIsMoving = false;
          if (logicalStepped) {
            npc.stillTime = 0;
          } else {
            npc.stillTime = Math.min(2.0, npc.stillTime + frameDt);
          }
          if (npc.stillTime >= WORK_STILL_THRESHOLD) {
            npc.walkPhase = 0;
            // Stopped-to-face override (no noisy facingY snap-back on arrival!)
            if (npc.convoFrames > 0 && npc.convoPartnerId > 0) {
              const partner = App.npcs[npc.convoPartnerId - 1];
              if (partner && partner.alive) {
                const pdx = partner.x - npc.x;
                const pdy = partner.y - npc.y;
                if (pdx !== 0 || pdy !== 0) {
                  const apx = pdx < 0 ? -pdx : pdx;
                  const apy = pdy < 0 ? -pdy : pdy;
                  npc.facing = apx >= apy ? (pdx > 0 ? 2 : 3) : (pdy > 0 ? 0 : 1);
                }
              }
            } else if (npc.isPresidingOnDais) {
              npc.facing = 0;
            } else if (npc._targetX >= 0 && npc._targetY >= 0) {
              const tdx = npc._targetX - npc.x;
              const tdy = npc._targetY - npc.y;
              const td = (tdx < 0 ? -tdx : tdx) + (tdy < 0 ? -tdy : tdy);
              if (td >= 1 && td <= 2) {
                const atx = tdx < 0 ? -tdx : tdx;
                const aty = tdy < 0 ? -tdy : tdy;
                npc.facing = atx >= aty ? (tdx > 0 ? 2 : 3) : (tdy > 0 ? 0 : 1);
              }
            }
          }
        } else {
          npc.stillTime = 0;
          const baseSpeed = Math.min(32, BASE_GLIDE_TILES_PER_SEC * Math.max(0.25, App.simSpeed));
          const glideSpeed = dist > 1.05 ? baseSpeed * Math.min(2.2, dist) : baseSpeed;
          const step = Math.min(dist, glideSpeed * frameDt);
          const invDist = 1 / dist;
          npc.renderX += dx * invDist * step;
          npc.renderY += dy * invDist * step;
          npc.walkPhase = (npc.walkPhase + step * WALK_FRAMES_PER_TILE) % 6;
          npc._msIsMoving = true;
          if ((dist - step) < ARRIVE_SNAP_DIST) {
            npc.renderX = npc.x;
            npc.renderY = npc.y;
            npc._msIsMoving = false;
          }
        }
      }
      npc.rx = npc.renderX;
      npc.ry = npc.renderY;
      npc._msDir = npc.facing;
      npc._msWalkPhase = npc.walkPhase;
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
        if (an.facingLeft === undefined) an.facingLeft = an.facing < 0;
        const dxMove = an.x - an.rx;
        if (dxMove < -0.02) {
          an.facingLeft = true;
          an.facing = -1;
        } else if (dxMove > 0.02) {
          an.facingLeft = false;
          an.facing = 1;
        }
        if (Math.abs(dxMove) + Math.abs(an.y - an.ry) > 4) {
          an.rx = an.x;
          an.ry = an.y;
        } else {
          const wLerp = an.fleeTicks > 0 ? Math.min(0.55, lerpSpeed * 1.45) : lerpSpeed;
          an.rx += dxMove * wLerp;
          an.ry += (an.y - an.ry) * wLerp;
        }
      }
    }
    if (App.world && Array.isArray(App.world.pets)) {
      const pList = App.world.pets;
      for (let pi = 0; pi < pList.length; pi++) {
        const p = pList[pi];
        if (!p || !p.active) continue;
        if (p._prevRx === undefined) {
          p._prevRx = p.rx;
          p.facingLeft = p.facing < 0;
        } else {
          const pdx = p.rx - p._prevRx;
          if (pdx < -0.01) { p.facingLeft = true; p.facing = -1; }
          else if (pdx > 0.01) { p.facingLeft = false; p.facing = 1; }
          p._prevRx = p.rx;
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
    const hrNow = typeof App.world.hour === 'number' ? App.world.hour : 12;
    let duskWave = 0;
    if (hrNow >= 5.0 && hrNow <= 7.5) {
      duskWave = 1.0 - Math.min(1.0, Math.abs(hrNow - 6.25) / 1.25);
    } else if (hrNow >= 17.0 && hrNow <= 19.8) {
      duskWave = 1.0 - Math.min(1.0, Math.abs(hrNow - 18.4) / 1.4);
    }
    const isLampNight = App.world.isExteriorLampHours
      ? App.world.isExteriorLampHours()
      : (hrNow >= 18.0 || hrNow < 6.0);
    const isDarkOrStorm = nightWave > 0.08 || App.world.weather === 'Rain' || App.world.weather === 'Snow';
    const season = App.world.season || 'Spring';
    const snowCover = App.world.snowCover || 0;
    const isWinter = season === 'Winter';
    const showShoreIce = App.lastTerrainShoreIce ? (App.world.ambientTemp < -3.6) : (App.world.ambientTemp < -4.2);

    // Re-bake static terrain & 6-band snowpack cache with frame + wall-clock debouncing so 10x never re-bakes consecutively
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const elapsedBakeMs = nowMs - (App.lastTerrainBakeMs || 0);
    const curFrame = App.frameCounter || 0;
    const hd2dToggleNow = App.hd2dAtmosphere !== false;
    const spriteEnvToggleNow = App.spriteEnvironment !== false;
    const envVerNow = (Sim.Sprites && Sim.Sprites.getEnvReadyVersion) ? Sim.Sprites.getEnvReadyVersion() : 0;
    const spriteBldgToggleNow = App.spriteBuildings !== false;
    const bldgVerNow = (Sim.Sprites && Sim.Sprites.getBldgReadyVersion) ? Sim.Sprites.getBldgReadyVersion() : 0;
    const snowBandNow = Math.min(5, Math.max(0, Math.round(snowCover * 5)));
    const roadRevNow = App.world._roadRev || 0;
    const minBakeFrames = App.simSpeed >= 10 ? 28 : (App.simSpeed >= 3 ? 14 : 4);
    const frameGapOk = (curFrame - _lastTerrainBakeFrame) >= minBakeFrames || curFrame < _lastTerrainBakeFrame;
    const roadChanged = roadRevNow !== _lastTerrainRoadRev;
    const hasDirtyRectNow = (App.world._dirtyRectCount | 0) > 0 || (
      App.world._terrainDirtyMinX !== undefined &&
      App.world._terrainDirtyMaxX >= App.world._terrainDirtyMinX &&
      App.world._terrainDirtyMaxY >= App.world._terrainDirtyMinY
    );
    const isInitBake = App.lastTerrainBakeTick < 0;
    const isWorldSwap = App.world !== _lastTerrainWorldRef;
    const isSeasonChange = season !== App.lastTerrainSeason;
    const isToggleChange = hd2dToggleNow !== _lastTerrainHd2d ||
      spriteEnvToggleNow !== _lastTerrainSpriteEnv ||
      spriteBldgToggleNow !== _lastTerrainSpriteBldg;
    const isSpriteReady = envVerNow !== _lastTerrainEnvVer || bldgVerNow !== _lastTerrainBldgVer;
    const envDebounceOk = App.simSpeed < 3 || elapsedBakeMs >= 1000;
    const isAtlasRefresh = Boolean(App._atlasDirtyForTerrain) && envDebounceOk;
    const snowBandChanged = snowBandNow !== _lastTerrainSnowBand && envDebounceOk;
    const shoreIceChanged = showShoreIce !== App.lastTerrainShoreIce && envDebounceOk;
    const roadNoRect = roadChanged && !hasDirtyRectNow;
    const forceFullBake = isInitBake || isWorldSwap || isSeasonChange || isAtlasRefresh ||
      snowBandChanged || shoreIceChanged || isToggleChange || isSpriteReady || roadNoRect;
    let fullBakeReason = '';
    if (forceFullBake) {
      if (isInitBake) fullBakeReason = 'init';
      else if (isWorldSwap) fullBakeReason = 'world_swap';
      else if (isSeasonChange) fullBakeReason = 'season';
      else if (isAtlasRefresh) fullBakeReason = 'atlas_refresh';
      else if (snowBandChanged) fullBakeReason = 'snow_band';
      else if (shoreIceChanged) fullBakeReason = 'shore_ice';
      else if (isToggleChange) fullBakeReason = 'toggle';
      else if (isSpriteReady) fullBakeReason = 'sprite_ready';
      else fullBakeReason = 'road_no_rect';
    }
    const urgentBakeMs = App.simSpeed >= 10 ? 550 : (App.simSpeed >= 3 ? 240 : 120);
    const periodicBakeMs = App.simSpeed >= 10 ? 2000 : (App.simSpeed >= 3 ? 1500 : 1200);
    const urgentTerrainBake = (App.world.terrainDirty || roadChanged) && (App.simSpeed <= 1 || (frameGapOk && elapsedBakeMs >= urgentBakeMs));
    const periodicTerrainBake = frameGapOk &&
      App.world.terrainDirtySoft &&
      (hasDirtyRectNow || App.world._terrainDirtyFull) &&
      elapsedBakeMs >= periodicBakeMs;

    if (forceFullBake) {
      try {
        bakeTerrainCache(true, {
          allowStriped: !isInitBake && !isWorldSwap,
          reason: fullBakeReason
        });
        _lastTerrainBakeErrSig = '';
      } catch (bakeErr) {
        // Defer dirty flags so draw() falls back to last valid cached terrain instead of black-screening at 144 FPS
        _stripBakeActive = false;
        _stripBakeFn = null;
        App._atlasDirtyForTerrain = false;
        App.world.terrainDirty = false;
        App.world.terrainDirtySoft = false;
        App.world._terrainDirtyFull = false;
        App.world._terrainDirtyMinX = App.world.w;
        App.world._terrainDirtyMinY = App.world.h;
        App.world._terrainDirtyMaxX = -1;
        App.world._terrainDirtyMaxY = -1;
        App.world._dirtyRectCount = 0;
        App.lastTerrainBakeTick = App.world.tickCount;
        App.lastTerrainBakeMs = nowMs;
        _lastTerrainBakeFrame = curFrame;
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
    } else if (urgentTerrainBake || periodicTerrainBake) {
      try {
        bakeTerrainCache(false, {
          allowStriped: true,
          reason: App.world._terrainDirtyFull ? 'dirty_full' : 'area_35pct'
        });
        _lastTerrainBakeErrSig = '';
      } catch (bakeErr) {
        // Defer dirty flags so draw() falls back to last valid cached terrain instead of black-screening at 144 FPS
        _stripBakeActive = false;
        _stripBakeFn = null;
        App._atlasDirtyForTerrain = false;
        App.world.terrainDirty = false;
        App.world.terrainDirtySoft = false;
        App.world._terrainDirtyFull = false;
        App.world._terrainDirtyMinX = App.world.w;
        App.world._terrainDirtyMinY = App.world.h;
        App.world._terrainDirtyMaxX = -1;
        App.world._terrainDirtyMaxY = -1;
        App.world._dirtyRectCount = 0;
        App.lastTerrainBakeTick = App.world.tickCount;
        App.lastTerrainBakeMs = nowMs;
        _lastTerrainBakeFrame = curFrame;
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
    } else if (_stripBakeActive) {
      try {
        stepStripedTerrainBake();
        _lastTerrainBakeErrSig = '';
      } catch (bakeErr) {
        _stripBakeActive = false;
        _stripBakeFn = null;
        const errMsg = (bakeErr && bakeErr.message) ? bakeErr.message : String(bakeErr);
        const errStack = (bakeErr && bakeErr.stack) ? bakeErr.stack : null;
        if (errMsg !== _lastTerrainBakeErrSig) {
          _lastTerrainBakeErrSig = errMsg;
          console.error('Striped terrain bake error:', bakeErr);
          if (Sim.Logger) {
            Sim.Logger.record('ENGINE_ERR', `stepStripedTerrainBake: ${errMsg}`, { stack: errStack }, App.world);
          }
        }
      }
    }

    // --- PASS 1A: SINGLE GPU BLIT OF PRE-BAKED TERRAIN + 16-STEP SNOWPACK + WALLS ---
    const cam = App.camera;
    const camZoom = (cam && Number.isFinite(cam.zoom) && cam.zoom > 1.0001) ? cam.zoom : 1.0;
    const enhancedVisuals = App.enhancedVisuals !== false;
    const hd2dAtmosphere = App.hd2dAtmosphere !== false;
    const isStormNow = App.world.weather === 'Rain' || App.world.weather === 'Snow';
    const sunSh = computeSunShadowVec(hrNow, App.world.weather, _sunShadow);
    const isZoomedOut = camZoom <= 1.15;
    const cullMicroDetail = isZoomedOut && (App.simSpeed >= 10);
    const runMicroAnims = enhancedVisuals && !cullMicroDetail;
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

    // HD-2D Dynamic Sun-Angled Cast Shadows off Buildings (fades smoothly in overcast/night)
    if (hd2dAtmosphere && sunSh.alpha > 0.015) {
      drawBuildingCastShadows(S, visMinX, visMaxX, visMinY, visMaxY, sunSh);
    }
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
        if (tile.frontierLocked) continue;
        const tp = tile.type;
        const hasFire = tile.onFire;
        const cellIdx = y * W + x;
        const porchState = App.world.porchLanternGrid ? App.world.porchLanternGrid[cellIdx] : 0;
        const isNightCairn = tp === T.MEMORIAL && isLampNight && tile.burialKind !== 'pariah';

        if (!hasFire && !tile.isIndoors && porchState === 0 && !tp.isLamp && !tp.isAnimatedDecor && !isNightCairn &&
            tp !== T.WATER && !tp.isDoor && tp !== T.IRON_BAR_WALL && tp !== T.HEARTH && tp !== T.CAMPFIRE &&
            tp !== T.BLOOMERY && tp !== T.GRANITE_FOUNDRY &&
            tp !== T.WOOD_CRATE && tp !== T.DRYING_RACK && tp !== T.STONE_GRANARY &&
            !(tp === T.BERRY_BUSH && tile.berries > 0)) {
          continue;
        }

        const px = x * S;
        const py = y * S;
        const h = tileHash(x, y);

        if (tp === T.WATER) {
          if (runMicroAnims) {
            if (((h >>> 3) & 3) === 0) {
              const streakX = (App.frameCounter * 0.32 + (h % 16)) % (S - 5);
              ctx.fillStyle = hd2dAtmosphere && duskWave > 0.08
                ? 'rgba(254, 215, 140, 0.20)'
                : 'rgba(166, 214, 248, 0.16)';
              ctx.fillRect(px + streakX, py + 5 + ((h >>> 8) % 6), 5, 1);
            } else if (((h >>> 5) & 7) === 1) {
              const glintX = ((App.frameCounter * 0.18 + (h % 13)) % (S - 3));
              ctx.fillStyle = 'rgba(224, 242, 254, 0.14)';
              ctx.fillRect(px + glintX, py + 3 + ((h >>> 9) % 10), 2, 1);
            }
            if (hd2dAtmosphere) {
              const shWave = Math.sin(curFrame * 0.06 + x * 0.8 + y * 1.4);
              if (shWave > 0.72) {
                ctx.fillStyle = duskWave > 0.08
                  ? 'rgba(253, 230, 138, 0.22)'
                  : (nightWave > 0.25 ? 'rgba(186, 230, 253, 0.18)' : 'rgba(224, 247, 255, 0.22)');
                ctx.fillRect(px + 2 + ((h >>> 4) % 9), py + 2 + ((h >>> 9) % 10), 3, 1);
              }
            }
            const rippleOdds = hd2dAtmosphere ? 0.0085 : 0.004;
            if (App.simSpeed > 0 && App.world.weather === 'Rain' && detRand01(x * 13 + curFrame, y * 29 + 7) < rippleOdds) {
              spawnParticle(3, px + 3 + detRand01(x + curFrame, y * 11) * 10, py + 3 + detRand01(x * 7, y + curFrame) * 10, 0, 0, 22, 1.2);
            }
          }
        } else if (tile.isIndoors && !tp.isDoor && tp !== T.HEARTH) {
          if ((isDarkOrStorm || duskWave > 0.05) && tile.roomId > 0 && tile.roomId < 512 &&
              (_occupiedRooms[tile.roomId] || App.world._litRoomHearth[tile.roomId]) && ((x + y) & 1) === 0) {
            pushLight(px + S * 0.5, py + S * 0.5, S * 1.85, 3);
          }
        }

        if (tp.isDoor || tp === T.IRON_BAR_WALL) {
          const dRm = tile.doorRoomId || tile.roomId || (App.world.wallBordersIndoorRoom ? App.world.wallBordersIndoorRoom(x, y) : 0);
          const dRmB = tile.doorRoomIdB || 0;
          if ((isDarkOrStorm || duskWave > 0.05) && (
              (dRm > 0 && dRm < 512 && (_occupiedRooms[dRm] || App.world._litRoomHearth[dRm])) ||
              (dRmB > 0 && dRmB < 512 && (_occupiedRooms[dRmB] || App.world._litRoomHearth[dRmB])))) {
            let spX = 0;
            let spY = 0;
            if (y + 1 < H && !App.world.grid[y + 1][x].isIndoors && !Sim.isWallTile(App.world.grid[y + 1][x].type)) spY = S * 0.38;
            else if (y > 0 && !App.world.grid[y - 1][x].isIndoors && !Sim.isWallTile(App.world.grid[y - 1][x].type)) spY = -S * 0.38;
            else if (x + 1 < W && !row[x + 1].isIndoors && !Sim.isWallTile(row[x + 1].type)) spX = S * 0.38;
            else if (x > 0 && !row[x - 1].isIndoors && !Sim.isWallTile(row[x - 1].type)) spX = -S * 0.38;
            pushLight(px + S * 0.5 + spX, py + S * 0.5 + spY, S * 2.55, 3);
          }
        } else if (tp === T.BLOOMERY || tp === T.GRANITE_FOUNDRY) {
          if (tile.fuel > 0 || (tile.forgeStock && tile.forgeStock.progress > 0)) {
            const fFlick = Math.sin(App.frameCounter * 0.19 + x * 2.7 + y * 1.3);
            ctx.fillStyle = '#f97316';
            ctx.fillRect(px + 5, py + 9, 6, 4);
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(px + 6, py + 10, 4, 2);
            pushLight(px + S * 0.5, py + S * 0.55, S * (4.15 + fFlick * 0.22), 0);
            if (runMicroAnims && App.simSpeed > 0 && detRand01(x * 37 + y * 97, curFrame) < 0.08) {
              spawnParticle(1, px + S * 0.5 + (detRand01(x + curFrame, y) - 0.5) * 3, py - 2, wx * App.world.windSpeed * 0.42, wy * App.world.windSpeed * 0.25 - 0.38, 50, 2.7);
            }
          }
        } else if (tp === T.HEARTH && tile.fuel > 0) {
          const hFlick = Math.sin(App.frameCounter * 0.14 + x * 2 + y);
          const hGlowY = tile.isIndoors ? (py + S * 0.35) : (py + S * 0.5);
          if (tile.isIndoors && warmGlowSprite && enhancedVisuals) {
            ctx.save();
            ctx.globalAlpha = 0.26;
            const gRad = S * 1.6;
            ctx.drawImage(warmGlowSprite, px + (S >> 1) - gRad, hGlowY - gRad, gRad * 2, gRad * 2);
            ctx.restore();
          }
          const fpLib = (App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isInteriorsReady && Sim.Sprites.isInteriorsReady()) ? Sim.Sprites : null;
          if (!fpLib || !fpLib.drawInteriorFireplace(ctx, true, Math.floor((App.frameCounter || 0) * 0.16 + x + y), px, py, S)) {
            ctx.fillStyle = '#ea580c';
            ctx.beginPath();
            ctx.arc(px + S * 0.5, py + S * 0.52, S * 0.21 + hFlick * 0.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fbbf24';
            ctx.fillRect(px + 6, py + 7, 4, 3);
          }
          pushLight(px + S * 0.5, hGlowY, S * (4.0 + hFlick * 0.12), 1);

          if (runMicroAnims && App.simSpeed > 0 && detRand01(x * 19 + curFrame, y * 43 + 3) < 0.09) {
            const smokeY = tile.isIndoors ? py - 3 : py + 3;
            spawnParticle(1, px + S * 0.5 + (detRand01(x + curFrame, y * 7) - 0.5) * 3, smokeY, wx * App.world.windSpeed * 0.38, wy * App.world.windSpeed * 0.25 - 0.34, 46, 2.2);
            const hEst = (tile.roomId > 0 && App.world.getEstateByRoomId) ? App.world.getEstateByRoomId(tile.roomId) : null;
            if (hEst && (hEst.tier || 1) >= 2 && detRand01(x * 23, y * 17 + curFrame) < 0.45) {
              spawnParticle(1, px + S * 0.5 + (detRand01(x * 5, y + curFrame) - 0.5) * 2, py - 7, wx * App.world.windSpeed * 0.45, wy * App.world.windSpeed * 0.3 - 0.42, 54, 2.8);
            }
          }
        } else if (tp === T.WOOD_CRATE && tile.storage) {
          // v3.4.0: 4-tier visual material store rendering (0=empty, 1=low 1-25%, 2=med 26-70%, 3=full 71%+)
          const cUsed = App.world.getStorageUsed ? App.world.getStorageUsed(tile.storage) : ((tile.storage.berries || 0) + (tile.storage.rations || 0) + (tile.storage.wood || 0) + (tile.storage.stone || 0));
          const cCap = T.WOOD_CRATE.cap || 24;
          const cTier = Sim.getVisualStoreFillTier ? Sim.getVisualStoreFillTier(cUsed, cCap) : (cUsed > 0 ? 1 : 0);
          if (cTier >= 1) {
            if (tile.storage.wood > 0) {
              ctx.fillStyle = '#78350f';
              ctx.fillRect(px + 3, py + 9, cTier >= 3 ? 10 : (cTier === 2 ? 8 : 5), 2);
              if (cTier >= 2) { ctx.fillStyle = '#92400e'; ctx.fillRect(px + 3, py + 6, cTier >= 3 ? 10 : 7, 2); }
              if (cTier >= 3) { ctx.fillStyle = '#b45309'; ctx.fillRect(px + 4, py + 3, 8, 2); }
            }
            if (tile.storage.stone > 0) {
              ctx.fillStyle = '#64748b';
              ctx.fillRect(px + 4, py + 8, cTier >= 2 ? 8 : 4, 3);
              if (cTier >= 2) { ctx.fillStyle = '#94a3b8'; ctx.fillRect(px + 5, py + 5, cTier >= 3 ? 7 : 5, 3); }
              if (cTier >= 3) { ctx.fillStyle = '#cbd5e1'; ctx.fillRect(px + 6, py + 3, 5, 2); }
            }
            if (tile.storage.berries > 0) {
              ctx.fillStyle = '#e11d48';
              ctx.fillRect(px + 4, py + 4, cTier >= 2 ? 4 : 3, 2);
            }
            if (tile.storage.rations > 0) {
              ctx.fillStyle = '#d97706';
              ctx.fillRect(px + 9, py + 4, cTier >= 2 ? 4 : 3, 2);
            }
          }
        } else if (tp === T.DRYING_RACK && tile.storage) {
          if (tile.storage.berries > 0) {
            ctx.fillStyle = '#be123c';
            ctx.fillRect(px + 5, py + 6, 2, 3);
            if (tile.storage.berries > 2) ctx.fillRect(px + 9, py + 6, 2, 3);
            if (runMicroAnims && App.simSpeed > 0 && tile.temp >= 21 && App.world.weather !== 'Rain' && detRand01(x * 31 + curFrame, y * 17) < 0.05) {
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
          const gTier = Sim.getVisualStoreFillTier ? Sim.getVisualStoreFillTier(used, T.STONE_GRANARY.cap) : (used > 0 ? 1 : 0);
          if (gTier >= 1) {
            const fillW = Math.max(2, Math.min(S - 4, Math.round((used / T.STONE_GRANARY.cap) * (S - 4))));
            ctx.fillStyle = (tile.storage.smokedMeat || 0) > 0 ? '#f87171' : ((tile.storage.grain || 0) > 0 ? '#facc15' : (tile.storage.rations > 0 ? '#d97706' : '#16a34a'));
            ctx.fillRect(px + 2, py + S - 3, fillW, 1.5);
            // Tiered top crate/sack mounds for instant visual readability
            ctx.fillStyle = '#a16207';
            ctx.fillRect(px + 3, py + 9, gTier >= 2 ? 10 : 5, 2);
            if (gTier >= 2) { ctx.fillStyle = '#d97706'; ctx.fillRect(px + 4, py + 6, gTier >= 3 ? 8 : 6, 2); }
            if (gTier >= 3) { ctx.fillStyle = '#facc15'; ctx.fillRect(px + 5, py + 3, 6, 2); }
          }
        } else if (tp === T.BERRY_BUSH && tile.berries > 0) {
          const bushOx = ((h >>> 4) % 5) - 2;
          const bushOy = ((h >>> 7) % 3) - 1;
          const flip = (h & 2) !== 0 ? -1 : 1;
          const bcx = px + 8 + bushOx;
          const b1x = bcx + flip * -3;
          const b1y = py + 5.5 + bushOy;
          ctx.fillStyle = '#3b0a14';
          ctx.fillRect(b1x - 0.5, b1y - 0.5, 2.5, 2.5);
          ctx.fillStyle = '#be123c';
          ctx.fillRect(b1x, b1y, 1.6, 1.6);
          if (tile.berries > 1) {
            const b2x = bcx + flip * 2;
            const b2y = py + 6.5 + bushOy;
            ctx.fillStyle = '#3b0a14';
            ctx.fillRect(b2x - 0.5, b2y - 0.5, 2.5, 2.5);
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(b2x, b2y, 1.8, 1.8);
          }
          if (tile.berries > 2) {
            const b3x = bcx + flip * -0.5;
            const b3y = py + 9 + bushOy;
            ctx.fillStyle = '#3b0a14';
            ctx.fillRect(b3x - 0.5, b3y - 0.5, 2.5, 2.5);
            ctx.fillStyle = '#be123c';
            ctx.fillRect(b3x, b3y, 1.8, 1.8);
            ctx.fillStyle = '#fca5a5';
            ctx.fillRect(b3x, b3y, 0.9, 0.9);
          }
        } else if (tp === T.CAMPFIRE) {
          ctx.fillStyle = '#18181b';
          ctx.beginPath();
          ctx.arc(px + S * 0.5, py + S * 0.55, S * 0.36, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#451a03';
          ctx.fillRect(px + 4, py + 9, 8, 2);
          const flick = Math.sin(App.frameCounter * 0.22 + x * 3 + y * 1.7);
          const flameLib = (App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isFlamesReady && Sim.Sprites.isFlamesReady()) ? Sim.Sprites : null;
          if (!flameLib || !flameLib.drawAnimatedFlame(ctx, 'campfire', px + S * 0.5, py + S * 0.85, Math.floor((App.frameCounter || 0) * 0.18 + x * 1.3 + y * 0.7), 0.72)) {
            ctx.fillStyle = '#ea580c';
            ctx.beginPath();
            ctx.arc(px + S * 0.5, py + S * 0.5, S * 0.28 + flick * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.arc(px + S * 0.5, py + S * 0.52, S * 0.14 + flick * 0.25, 0, Math.PI * 2);
            ctx.fill();
          }

          pushLight(px + S * 0.5, py + S * 0.5, S * (4.55 + flick * 0.24), 0);
          if (runMicroAnims && App.simSpeed > 0 && detRand01(x * 17 + curFrame, y * 53 + 11) < 0.13) {
            spawnParticle(1, px + S * 0.5 + (detRand01(x + curFrame, y * 3) - 0.5) * 3, py + 3, wx * App.world.windSpeed * 0.45, wy * App.world.windSpeed * 0.3 - 0.36, 44, 2.3);
          }
        } else if (tp === T.STORY_FIREPIT && !tile.onFire) {
          const fFlick = Math.sin(App.frameCounter * 0.20 + x * 2.7 + y * 1.9);
          const flameLib = (App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isFlamesReady && Sim.Sprites.isFlamesReady()) ? Sim.Sprites : null;
          if (!flameLib || !flameLib.drawAnimatedFlame(ctx, 'brazier', px + S * 0.5, py + S * 0.62, Math.floor((App.frameCounter || 0) * 0.20 + x * 1.7 + y * 1.1), 0.85)) {
            ctx.fillStyle = '#f97316';
            ctx.beginPath();
            ctx.arc(px + S * 0.5, py + S * 0.48, 2.7 + fFlick * 0.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(px + 7.0, py + 6.4, 2.0, 2.0);
          }
          pushLight(px + S * 0.5, py + S * 0.48, S * (4.4 + fFlick * 0.18), 5);
        } else if (tp === T.TORCH_POST || tp === T.STONE_BRAZIER || tp === T.CARVED_LANTERN) {
          const isBrazier = tp === T.STONE_BRAZIER;
          const isCarved = tp === T.CARVED_LANTERN;
          const indoorCivicBrazier = isBrazier && tile.isIndoors && tile.isCivicLamp && !tile.onFire && tile.lampOutReason !== 'snuffed';
          const postLit = indoorCivicBrazier || (isCarved && isLampNight && !tile.onFire) || (isLampNight && !tile.onFire &&
                          (App.world.isLampPostActive ? App.world.isLampPostActive(x, y, cellIdx) : tile.lampLit));
          if (postLit) {
            const tFlick = Math.sin(App.frameCounter * 0.22 + x * 3.3 + y * 2.1);
            const fy = isBrazier ? py + 4.5 : (isCarved ? py + 3.2 : py + 2.8);
            const flameLib = (isBrazier && App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isFlamesReady && Sim.Sprites.isFlamesReady()) ? Sim.Sprites : null;
            if (!flameLib || !flameLib.drawAnimatedFlame(ctx, 'brazier', px + S * 0.5, py + S * 0.62, Math.floor((App.frameCounter || 0) * 0.20 + x * 1.7 + y * 1.1), 0.85)) {
              ctx.fillStyle = isCarved ? '#fbbf24' : '#ea580c';
              ctx.beginPath();
              ctx.arc(px + S * 0.5, fy, (isBrazier ? 2.8 : (isCarved ? 2.6 : 2.1)) + tFlick * 0.32, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#fef08a';
              ctx.fillRect(px + (isBrazier ? 6.5 : 7.2), fy - 1.2, isBrazier ? 3 : 2, 2.2);
            }

            pushLight(px + S * 0.5, fy + 1, S * ((indoorCivicBrazier ? 4.55 : ((isBrazier || isCarved) ? 4.25 : 3.40)) + tFlick * 0.15), isCarved ? 4 : 5);
            if (runMicroAnims && App.simSpeed > 0 && detRand01(x * 29 + curFrame, y * 41) < (isBrazier ? 0.045 : 0.03)) {
              spawnParticle(1, px + S * 0.5, fy - 1, wx * App.world.windSpeed * 0.28, -0.26, 28, 1.4);
            }
          } else if (!tile.onFire) {
            // Unlit cold timber torch tip or cold stone bowl (06:00-18:00 daytime, abandoned estate, snuffed, or rain-doused)
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(px + (isBrazier ? 5 : 6), py + (isBrazier ? 4 : 3), isBrazier ? 6 : 4, 2);
            if (runMicroAnims && isLampNight && App.simSpeed > 0 && tile.lampSnuffedTick > 0 && (App.world.tickCount - tile.lampSnuffedTick) < 30 && detRand01(x * 13 + curFrame, y * 37) < 0.08) {
              spawnParticle(1, px + S * 0.5, py + 3, wx * 0.15, -0.22, 24, 1.3);
            }
          }
        } else if (tp === T.COUNCIL_DAIS) {
          const dFlick = Math.sin(App.frameCounter * 0.14 + x * 2.1 + y * 1.7);
          const throneActive = Boolean(App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isCastleThroneReady && Sim.Sprites.isCastleThroneReady());
          if (!throneActive) {
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(px + 11.8, py + 2.2, 1.8, 1.8);
          }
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
          const flameLib = (App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isFlamesReady && Sim.Sprites.isFlamesReady()) ? Sim.Sprites : null;
          if (!flameLib || !flameLib.drawAnimatedFlame(ctx, 'brazier', px + S * 0.5, py + S * 0.60, Math.floor((App.frameCounter || 0) * 0.20 + x * 1.7 + y * 1.1), 0.78)) {
            ctx.fillStyle = '#ea580c';
            ctx.fillRect(px + 5, py + 3.5 - bFlick * 0.35, 6, 3);
            ctx.fillStyle = '#fbbf24';
            ctx.fillRect(px + 6, py + 3 - bFlick * 0.5, 4, 2.6);
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(px + 7, py + 3.6 - bFlick * 0.3, 2, 1.8);
          }
          if (isLampNight && !tile.onFire) {
            pushLight(px + S * 0.5, py + 5, S * (3.9 + bFlick * 0.22), 5);
          }
          if (runMicroAnims && App.simSpeed > 0 && detRand01(x * 41 + curFrame, y * 19) < 0.025) {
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
            if (runMicroAnims && porchState === 2 && App.simSpeed > 0 && tile.lampSnuffedTick > 0 && (App.world.tickCount - tile.lampSnuffedTick) < 30 && detRand01(x * 11 + curFrame, y * 23) < 0.08) {
              spawnParticle(1, lx, ly - 2, wx * 0.15, -0.20, 22, 1.2);
            }
          }
        }

        if (hasFire) {
          const wFlick = Math.sin(App.frameCounter * 0.34 + x * 5 + y * 2.3);
          const flameLib = (App.spriteBuildings !== false && Sim.Sprites && Sim.Sprites.isFlamesReady && Sim.Sprites.isFlamesReady()) ? Sim.Sprites : null;
          if (flameLib) {
            const isTallFire = (tp === T.TREE || tp === T.IRONWOOD_TREE || Sim.isWallTile(tp) || Boolean(tp.isStorage || tp.isDoor || tp.isIndustrialCore) || (tile.fuel || 0) >= 80);
            const fJx = ((h & 3) - 1.5) * 1.2;
            const fJy = (((h >>> 2) & 3) - 1.5) * 0.8;
            const fFlip = ((h >>> 4) & 1) === 1;
            const fScale = (isTallFire ? 0.90 : 1.00) * (0.88 + (((h >>> 5) & 7) / 7) * 0.24);
            const fFrame = Math.floor((App.frameCounter || 0) * (isTallFire ? 0.24 : 0.28) + (h & 3) + x * 1.7 + y * 2.3);
            if (activeBurning > 28) {
              ctx.fillStyle = 'rgba(220, 38, 38, 0.38)';
              ctx.fillRect(px + 2, py + 5, S - 4, S - 6);
            } else {
              ctx.fillStyle = 'rgba(220, 38, 38, 0.36)';
              ctx.beginPath();
              ctx.arc(px + S * 0.5 + fJx * 0.4, py + S * 0.66 + fJy * 0.4, S * 0.34 + wFlick * 0.45, 0, Math.PI * 2);
              ctx.fill();
            }
            flameLib.drawAnimatedFlame(ctx, isTallFire ? 'campfire' : 'brazier', px + S * 0.5 + fJx, py + S * 0.92 + fJy, fFrame, fScale, fFlip);
            if (activeBurning <= 28 && isTallFire && (h & 1) === 0) {
              flameLib.drawAnimatedFlame(ctx, 'brazier', px + S * 0.5 + (fFlip ? 3.5 : -3.5), py + S * 0.94, fFrame + 2, 0.72, !fFlip);
            }
          } else {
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
          }

          if (activeBurning <= 16 ||
              (activeBurning <= 80 ? (((x + y) & 1) === 0) : (((x & 3) === 0) && ((y & 3) === 0)))) {
            pushLight(px + S * 0.5, py + S * 0.5, S * (5.55 + wFlick * 0.42), 2);
          }
          if (runMicroAnims && App.simSpeed > 0 && frameFireParticles < 6) {
            const rf = detRand01(x * 59 + curFrame, y * 73 + 5);
            if (rf < 0.28 * fireParticleScale) {
              const spd = 0.75 + App.world.windSpeed * 1.35 + detRand01(x + curFrame, y + 17) * 0.4;
              spawnParticle(
                2,
                px + S * 0.5 + (detRand01(x * 3, curFrame + y) - 0.5) * 6,
                py + S * 0.5 + (detRand01(y * 3, curFrame + x) - 0.5) * 6,
                wx * spd + (detRand01(x + 7, curFrame + 13) - 0.5) * 0.25,
                wy * spd - 0.22 + (detRand01(y + 11, curFrame + 19) - 0.5) * 0.25,
                26 + Math.floor(detRand01(x * 7 + y, curFrame * 3) * 16),
                1.7
              );
              frameFireParticles++;
            }
            if (frameFireParticles < 6 && detRand01(x * 61 + y, curFrame * 5 + 9) < 0.14 * fireParticleScale) {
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
              const isGrandStained = hd2dAtmosphere && ((est.renovationTier || 1) >= 3 || est.isStoneManor || eTier >= 4);
              if (isGrandStained) {
                ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
                ctx.fillRect(wpx + 4, wpy + 4, 8, 8);
                ctx.fillStyle = '#fbbf24';
                ctx.fillRect(wpx + 6, wpy + 5, 4, 5);
                ctx.fillStyle = '#f43f5e';
                ctx.fillRect(wpx + 5, wpy + 6, 2, 2);
                ctx.fillStyle = '#38bdf8';
                ctx.fillRect(wpx + 9, wpy + 6, 2, 2);
                ctx.fillStyle = '#78350f';
                ctx.fillRect(wpx + 7, wpy + 5, 1, 5);
                ctx.fillRect(wpx + 5, wpy + 8, 6, 1);
                pushLight(wpx + S * 0.5, wpy + S * 0.5, S * 2.4, 7);
              } else {
                ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
                ctx.fillRect(wpx + 5, wpy + 5, 6, 6);
                ctx.fillStyle = '#fbbf24';
                ctx.fillRect(wpx + 6, wpy + 6, 4, 4);
                ctx.fillStyle = '#78350f';
                ctx.fillRect(wpx + 7, wpy + 6, 1, 4);
                ctx.fillRect(wpx + 6, wpy + 7, 4, 1);
              }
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
          blitPropSprite(ctx, k === 'spring_bunting_post' ? SPRING_BUNTING_KEYS[swayIdx] : SUMMER_PENNANT_KEYS[swayIdx], px, py, S);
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

    // Warm night light pools from zero-collision road intersection lantern posts
    if (isLampNight && App.world.intersectionAnchors && App.world.intersectionAnchors.length > 0) {
      for (let ai = 0; ai < App.world.intersectionAnchors.length; ai++) {
        const anc = App.world.intersectionAnchors[ai];
        if (!anc || anc.kind !== 'lantern') continue;
        if (anc.x < visMinX || anc.x > visMaxX || anc.y < visMinY || anc.y > visMaxY) continue;
        const iFlick = Math.sin(App.frameCounter * 0.15 + anc.x * 2.7 + anc.y * 1.9);
        const lpx = anc.x * S;
        const lpy = anc.y * S;
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(lpx + 9, lpy + 5, 3, 3);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(lpx + 10, lpy + 6, 1, 1);
        pushLight(lpx + S * 0.5, lpy + S * 0.35, S * (3.35 + iFlick * 0.12), 4);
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
          if (!cullMicroDetail) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.17)';
            ctx.beginPath();
            ctx.ellipse(ax + 0.5, ay + 2.8, 4.3, 1.8, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
          ctx.beginPath();
          ctx.ellipse(ax, ay + 2.4, 3.3, 1.3, 0, 0, Math.PI * 2);
          ctx.fill();
          if (an.kind === 'sheep') {
            ctx.fillStyle = '#f1f5f9';
            ctx.beginPath();
            ctx.ellipse(ax, ay, 3.1, 2.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0d1016';
            ctx.lineWidth = 1.0;
            ctx.stroke();
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(ax + 1.8, ay - 1.5, 2.0, 2.0);
            ctx.fillRect(ax - 2.0, ay + 1.5, 1.0, 1.6);
            ctx.fillRect(ax + 0.8, ay + 1.5, 1.0, 1.6);
          } else {
            ctx.fillStyle = '#92400e';
            ctx.beginPath();
            ctx.ellipse(ax, ay, 3.0, 2.0, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0d1016';
            ctx.lineWidth = 1.0;
            ctx.stroke();
            ctx.fillStyle = '#78350f';
            ctx.fillRect(ax - 3.4, ay - 1.8, 2.0, 2.0);
            ctx.fillStyle = '#fde68a';
            ctx.fillRect(ax - 3.2, ay - 3.1, 1.0, 1.4);
            ctx.fillRect(ax - 2.0, ay - 3.1, 1.0, 1.4);
          }
        }
      }
    }

    // --- PASS 2: GROUND ENTITIES, THEN UNIFIED Y-SORTED TREES + VILLAGERS + WILDLIFE + PETS ---
    drawFishShoals(S);
    drawCrimeScenesAndCorpses(S);
    drawConversationLinks(S);
    drawTreesAndVillagersYSorted(S, wx, wy, isZoomedOut, cullMicroDetail);
    drawMarketDay(S, frameDt);
    drawIndustrialWorkshops(S);
    if (drawLaundryLines) drawLaundryLines(S, runMicroAnims);
    drawPitchedRoofs(S, frameDt, isLampNight, nightWave, snowCover);
    drawCivicSignboards(S);
    drawScorchMarks(S);
    drawDroppedCoins(S);
    drawPatrolSurgeOverlay(S);
    drawTomatoThrows(S, frameDt);
    drawAnvilDrops(S, frameDt);
    drawSmiteStrikes(S, frameDt);
    drawActivePlaceableAnims(S);
    if (drawSpecialGuestOverlays) drawSpecialGuestOverlays(S);

    // --- PASS 3: SMOKE, TUMBLING LEAVES, SNOWFLAKES, RAIN RIPPLES & WEATHER ATMOSPHERE ---
    stepAndDrawParticles(false, frameDt, enhancedVisuals);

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
      if (runMicroAnims && App.simSpeed > 0 && detRand01(curFrame * 31, 911) < spawnRate) {
        spawnParticle(
          4,
          camX * S + detRand01(curFrame * 17, 353) * canvas.width,
          camY * S - 4,
          wx * ((isHeavySnow ? 0.40 : 0.22) + App.world.windSpeed * 0.72),
          (isHeavySnow ? 0.70 : 0.45) + detRand01(curFrame * 23, 577) * 0.50,
          140,
          (isHeavySnow ? 1.6 : 1.3) + detRand01(curFrame * 29, 739) * 1.1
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

    // Drifting Cloud Shadows (daytime clear/non-overcast only, gated on runMicroAnims)
    if (runMicroAnims && nightWave < 0.35 && App.world.weather !== 'Rain' && App.world.weather !== 'Snow') {
      drawDriftingCloudShadows(S, camX, camY, camW, camH, wx, wy, frameDt);
    }

    // HD-2D Living Water Light Reflections & Fixed-Pool Micro-Atmosphere (pre-lighting)
    if (hd2dAtmosphere) {
      if (runMicroAnims && _lightCount > 0 && (nightWave > 0.06 || duskWave > 0.08 || isStormNow)) {
        drawWaterLightReflections(S, visMinX, visMaxX, visMinY, visMaxY, nightWave, duskWave, isStormNow);
      }
      stepHd2dAtmosParticles(frameDt, camX, camY, camW, camH, S, nightWave, duskWave, isStormNow, isWinter, wx, wy);
      drawHd2dAtmosParticles(false);
    }

    // --- PASS 4: DYNAMIC NIGHT, DUSK/DAWN & STORM LIGHTING LAYER (1/4-RES) ---
    if (hd2dAtmosphere) {
      drawHd2dLighting(nightWave, duskWave, camX, camY, camW, camH, S, hrNow, isStormNow);
      drawHd2dAtmosParticles(true);
    } else if (enhancedVisuals) {
      drawDynamicLighting(nightWave, duskWave, camX, camY, camW, camH, S);
    }

    // --- PASS 5: GLOWING WILDFIRE EMBERS, STORY OVERLAYS, SELECTION HIGHLIGHTS & BUBBLES ---
    stepAndDrawParticles(true, frameDt, enhancedVisuals);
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
      drawBubbles(S, cullMicroDetail);
    }
    ctx.restore();

    // HD-2D Cached Screen Vignette (screen-space, zero per-frame gradient allocs)
    if (hd2dAtmosphere && _vignetteCanvas) {
      const prevSmoothV = ctx.imageSmoothingEnabled;
      const prevAlphaV = ctx.globalAlpha;
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = Math.min(0.88, 0.34 + nightWave * 0.36 + (isStormNow ? 0.10 : 0));
      ctx.drawImage(_vignetteCanvas, 0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = prevAlphaV;
      ctx.imageSmoothingEnabled = prevSmoothV;
    }

    if (App.viewMode === 'danger' || App.viewMode === 'crime') {
      drawStoryLegend(S, 'FORECAST: Conflict & Danger', DANGER_LEGEND_LABELS.length, DANGER_LEGEND_LABELS, DANGER_LEGEND_COLORS);
    } else if (App.viewMode === 'turf') {
      drawStoryLegend(S, 'TURF: Estates, Feuds & Civic Zones', TURF_LEGEND_LABELS.length, TURF_LEGEND_LABELS, TURF_LEGEND_COLORS);
    } else {
      App.legendHitBox = null;
    }
    const drawT1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const drawElapsed = Math.max(0, drawT1 - drawT0);
    _avgDrawMs = _avgDrawMs > 0 ? (_avgDrawMs * 0.9 + drawElapsed * 0.1) : drawElapsed;
  }

  // Static 3-tone palettes for Deciduous Hardwoods (shadow, mid-canopy, upper crown) — zero per-frame allocations!
  const HARDWOOD_AUTUMN = [
    ['#664514', '#9a6b24', '#b07d2e'], // Muted Ochre Gold
    ['#5c2911', '#8c421e', '#a35129'], // Burnt Sienna
    ['#4f1b0a', '#7c2d12', '#943819'], // Deep Rust-Orange
    ['#3b1111', '#5c1d1d', '#732626']  // Dark Oxblood Crimson
  ];

  // Pre-allocated flat buffers for unified zero-allocation Tree + Villager Y-sorting
  const MAX_VIS_TREES = 4096;
  const _visTreeX = new Int16Array(MAX_VIS_TREES);
  const _visTreeY = new Int16Array(MAX_VIS_TREES);
  const _visTreeKind = new Uint8Array(MAX_VIS_TREES); // 0=TREE, 1=IRONWOOD_TREE

  function drawSingleTree(x, y, isIronwood, S, wx, wy, cullMicroDetail, season, seasonProg, snowCover, sg, W, windMag, isSpring, isAutumn, isWinter, envTreesLib, treeAlpha) {
    const tile = App.world.grid[y][x];
    const hd2dTree = App.hd2dAtmosphere !== false;
    let ox = 0;
    let oy = 0;
    let sc = 1.0;
    if (hd2dTree) {
      getTreeVisualTransform(x, y, _treeTf);
      ox = _treeTf.ox;
      oy = _treeTf.oy;
      sc = _treeTf.scale;
    }
    const px = x * S + ox;
    const py = y * S + oy;
    const cx = px + S * 0.5;
    const baseY = py + S - 2;
    const h = tileHash(x, y);

    const phase = App.frameCounter * (0.045 + windMag * 0.025) + x * 0.75 + y * 0.55;
    const sway = Math.sin(phase) * (0.35 + windMag * 0.85);
    const pushX = wx * windMag * 2.1 + sway;
    const pushY = wy * windMag * 0.9 + sway * 0.35;
    const localSnow = sg ? sg[y * W + x] : snowCover;
    const treeSnow = (!tile.onFire && tile.temp <= 15) ? localSnow : 0;

    // Gentle Forest multi-tile towering tree sprite (2.51x–3.17x tile height)
    if (envTreesLib) {
      const tShX = (hd2dTree && _sunShadow.alpha > 0.015) ? _sunShadow.dx * 7.5 : 1.5;
      const tShY = (hd2dTree && _sunShadow.alpha > 0.015) ? _sunShadow.dy * 3.0 : 0.4;
      if (!cullMicroDetail) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.17)';
        ctx.beginPath();
        ctx.ellipse(cx + tShX, baseY + 1.0 + tShY, S * 0.72, S * 0.30, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
      ctx.beginPath();
      ctx.ellipse(cx + tShX * 0.35, baseY + 0.5 + tShY * 0.35, S * 0.48, S * 0.20, 0, 0, Math.PI * 2);
      ctx.fill();

      const jitterSc = hd2dTree ? Math.min(1.10, Math.max(0.87, sc)) : 1.0;
      const finalScale = envTreesLib.TREE_BASE_SCALE * jitterSc;
      // Pure trunk-pinned canopy shear sway (trunk & roots remain completely planted!)
      const treePhase = x * 1.37 + y * 2.13;
      const windScale = 0.75 + Math.min(1.5, windMag) * 0.55;
      const skew = Math.sin(_envSwayTimeSec * 0.9 + treePhase) * 0.035 * windScale;
      envTreesLib.drawEnvTree(ctx, cx, baseY + 1.0, finalScale, h, season, seasonProg, treeSnow, Boolean(tile.onFire), isIronwood, treeAlpha, skew);

      if (!cullMicroDetail && isAutumn && !isIronwood && !tile.onFire && App.simSpeed > 0 &&
          detRand01(x * 71 + (App.frameCounter || 0), y * 53 + 17) < (0.0012 + windMag * 0.0014)) {
        const fcL = App.frameCounter || 0;
        spawnParticle(
          5,
          cx + (detRand01(x + fcL, y * 13) - 0.5) * 14,
          py - 10 + detRand01(y + fcL, x * 11) * 12,
          wx * (0.35 + windMag * 0.68) + (detRand01(fcL + 7, x * 3 + y) - 0.5) * 0.18,
          Math.max(0.18, wy * windMag * 0.32 + 0.34 + detRand01(fcL + 19, y * 5 + x) * 0.22),
          95 + Math.floor(detRand01(x * 29 + y, fcL) * 45),
          2.2,
          (h >>> 4) & 3
        );
      }
      return;
    }

    const doScale = hd2dTree && Math.abs(sc - 1.0) > 0.005;
    if (doScale) {
      ctx.save();
      ctx.translate(cx, baseY);
      ctx.scale(sc, sc);
      ctx.translate(-cx, -baseY);
    }

        // 40% Evergreen Boreal Pines (h % 10 < 4)
        if ((h % 10) < 4) {
          const pShX = (hd2dTree && _sunShadow.alpha > 0.015) ? _sunShadow.dx * 5.0 : 0;
          const pShY = (hd2dTree && _sunShadow.alpha > 0.015) ? _sunShadow.dy * 2.1 : 0;
          const pRadS = (hd2dTree && _sunShadow.alpha > 0.015) ? (1 + Math.abs(_sunShadow.dx) * 0.30) : 1;
          if (!cullMicroDetail) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
            ctx.beginPath();
            ctx.ellipse(cx + 2.4 + pushX * 0.4 + pShX, baseY + 0.1 + pShY, S * 0.46 * pRadS, S * 0.22, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          ctx.beginPath();
          ctx.ellipse(cx + 1.5 + pushX * 0.35 + pShX * 0.55, baseY - 0.5 + pShY * 0.55, S * 0.36 * (1 + (pRadS - 1) * 0.45), S * 0.17, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#291a10';
          ctx.fillRect(cx - 1.5, baseY - 4, 3, 4);
          if (!cullMicroDetail) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
            ctx.fillRect(cx - 2, baseY - 0.5, 4, 1);
          }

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
          if (doScale) ctx.restore();
          return;
        }

        // 60% Deciduous Hardwoods (h % 10 >= 4): Staggered seasonal foliage & stark winter branches!
        const stagger = (h % 100) / 100;
        const isBare = !tile.onFire && (
          (isWinter && (localSnow > 0.28 || seasonProg > 0.16 + stagger * 0.24)) ||
          (isAutumn && seasonProg > 0.86 + stagger * 0.18) ||
          (isSpring && localSnow > 0.32 && seasonProg < 0.20 + stagger * 0.15)
        );

        // Ground shadow (slimmer under bare winter limbs, shifted/stretched by sun angle in HD-2D mode)
        const treeHd2dSh = App.hd2dAtmosphere !== false && _sunShadow.alpha > 0.015;
        const shShiftX = treeHd2dSh ? _sunShadow.dx * 5.2 : 0;
        const shShiftY = treeHd2dSh ? _sunShadow.dy * 2.2 : 0;
        const shRadScale = treeHd2dSh ? (1 + Math.abs(_sunShadow.dx) * 0.32) : 1;
        if (!cullMicroDetail) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
          ctx.beginPath();
          ctx.ellipse(cx + 2.3 + pushX * 0.35 + shShiftX, baseY + 0.1 + shShiftY, (isBare ? S * 0.32 : S * 0.48) * shRadScale, S * 0.21, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = isBare ? 'rgba(0, 0, 0, 0.24)' : 'rgba(0, 0, 0, 0.38)';
        ctx.beginPath();
        ctx.ellipse(cx + 1.4 + pushX * 0.3 + shShiftX * 0.55, baseY - 0.5 + shShiftY * 0.55, (isBare ? S * 0.24 : S * 0.38) * (1 + (shRadScale - 1) * 0.45), S * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();

        // Hardwood trunk
        ctx.fillStyle = '#2a1d15';
        ctx.fillRect(cx - 1.5, baseY - 6, 3, 6);
        ctx.fillStyle = '#3b291e';
        ctx.fillRect(cx - 1.5, baseY - 6, 1.1, 5);
        if (!cullMicroDetail) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
          ctx.fillRect(cx - 2, baseY - 0.5, 4, 1);
        }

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
          if (doScale) ctx.restore();
          return;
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

        // Tiny pale Spring blossoms on budding hardwoods (culled when zoomed out at 10x speed)
        if (!cullMicroDetail && isSpring && !tile.onFire && treeSnow < 0.22 && (h % 3) === 0) {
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
        if (!cullMicroDetail && isAutumn && isTurnedAutumn && App.simSpeed > 0 &&
            detRand01(x * 71 + (App.frameCounter || 0), y * 53 + 17) < (0.0012 + windMag * 0.0014)) {
          const fcL = App.frameCounter || 0;
          spawnParticle(
            5,
            cx + (detRand01(x + fcL, y * 13) - 0.5) * 7,
            py + 3 + detRand01(y + fcL, x * 11) * 5,
            wx * (0.35 + windMag * 0.68) + (detRand01(fcL + 7, x * 3 + y) - 0.5) * 0.18,
            Math.max(0.18, wy * windMag * 0.32 + 0.34 + detRand01(fcL + 19, y * 5 + x) * 0.22),
            95 + Math.floor(detRand01(x * 29 + y, fcL) * 45),
            2.2,
            autumnIdx
          );
        }
        if (doScale) ctx.restore();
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
          let drewCorpseSprite = false;
          if (App.spriteVillagers !== false && Sim.Sprites && cs.victimId > 0) {
            let deadNpc = App.npcs[cs.victimId - 1];
            if (!deadNpc || deadNpc.id !== cs.victimId) {
              deadNpc = null;
              for (let di = 0; di < App.npcs.length; di++) {
                if (App.npcs[di] && App.npcs[di].id === cs.victimId) { deadNpc = App.npcs[di]; break; }
              }
            }
            if (deadNpc) {
              const dStage = deadNpc.getStage ? deadNpc.getStage() : 'Adult';
              const dElder = dStage === 'Elder' || dStage === 'elder';
              const dChild = dStage === 'Child' || dStage === 'child';
              Sim.Sprites.resolveNpcSprites(deadNpc, dStage, App.world);
              if (Sim.Sprites.isNpcReady(deadNpc)) {
                const dScale = dChild ? Sim.Sprites.CHILD_SCALE : (dElder ? Sim.Sprites.ELDER_SCALE : Sim.Sprites.ADULT_SCALE);
                Sim.Sprites.drawNpcProneSprite(ctx, deadNpc, px + S * 0.5, py + S * 0.54, dScale, false, true, 'downed', null);
                drewCorpseSprite = true;
              }
            }
          }
          if (!drewCorpseSprite) {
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
    const prevAlphaF = ctx.globalAlpha;
    if (shoals) {
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1;
      for (let i = 0; i < shoals.length; i++) {
        const sh = shoals[i];
        if (!sh || !sh.active || sh.stock < 1) continue;
        const cx = (sh.x + 0.5) * S;
        const cy = (sh.y + 0.5) * S;
        if (cx < vMinX || cx > vMaxX || cy < vMinY || cy > vMaxY) continue;
        const ph = (fc * 0.045 + i * 1.7) % 1.0;
        const rad = 2.5 + ph * 5.2;
        ctx.globalAlpha = prevAlphaF * (1 - ph) * 0.48;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        // Occasional silver fish glint darting beneath the ripple
        const glint = Math.sin(fc * 0.14 + i * 2.9);
        if (glint > 0.45) {
          const fx = cx + Math.cos(fc * 0.06 + i * 3.1) * 3.4;
          const fy = cy + Math.sin(fc * 0.08 + i * 1.4) * 2.4;
          ctx.globalAlpha = prevAlphaF * 0.85;
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(fx - 1.2, fy - 0.6, 2.4, 1.1);
        }
      }
    }

    const traps = w._fishTraps;
    if (traps) {
      ctx.fillStyle = '#7dd3fc';
      for (let i = 0; i < traps.length; i++) {
        const tp = traps[i];
        if (!tp || !w.inBounds(tp.x, tp.y)) continue;
        const tr = w.grid[tp.y][tp.x];
        if (!tr || !tr.fishTrap || (tr.fishTrap.rawFish || 0) <= 0) continue;
        const cx = (tp.x + 0.5) * S;
        const cy = (tp.y + 0.5) * S;
        if (cx < vMinX || cx > vMaxX || cy < vMinY || cy > vMaxY) continue;
        const pulse = 0.55 + Math.sin(fc * 0.16 + i) * 0.3;
        ctx.globalAlpha = prevAlphaF * pulse;
        ctx.beginPath();
        ctx.arc(cx + 3.2, cy - 3.2, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = prevAlphaF;
  }

  function drawSingleWildlife(an, S, cullMicroDetail, wildlifeLib) {
    const cx = (an.rx + 0.5) * S;
    const footY = (an.ry + 0.78) * S;
    const cy = (an.ry + 0.5) * S;
    const kind = an.kind || 'deer';
    const isDowned = Boolean(an.isDowned || an.isCarcass || (typeof an.hp === 'number' && an.hp <= 0));
    const facingDir = (an.facingLeft !== undefined ? (an.facingLeft ? -1 : 1) : (an.facing < 0 ? -1 : 1));
    const moveAmt = Math.abs(an.x - an.rx) + Math.abs(an.y - an.ry);
    const isUrgent = Boolean(an.fleeTicks > 0 || an.chargeTicks > 0);
    const isMoving = !isDowned && (moveAmt > 0.03 || isUrgent);
    const fc = App.frameCounter || 0;

    let offsetY = 0;
    let tiltRad = 0;
    let scaleX = 1;
    let scaleY = 1;
    let hop = 0;
    let stride = 0;

    if (kind === 'hawk' && !isDowned) {
      const hPhase = fc * 0.20 + an.id * 1.7;
      offsetY = -4.5 + Math.sin(hPhase) * 2.0;
      tiltRad = Math.sin(hPhase * 0.5) * 0.05;
    } else if (isMoving) {
      let freq = 0.26;
      let hopPx = 1.5;
      let tiltAmp = 0.07;
      let squash = 0.04;
      if (kind === 'bear') {
        freq = isUrgent ? 0.28 : 0.16;
        hopPx = isUrgent ? 1.4 : 1.0;
        tiltAmp = 0.085;
        squash = 0.03;
      } else if (kind === 'boar') {
        freq = isUrgent ? 0.54 : 0.36;
        hopPx = isUrgent ? 1.8 : 1.5;
        tiltAmp = 0.06;
        squash = 0.04;
      } else if (kind === 'cat') {
        freq = isUrgent ? 0.48 : 0.30;
        hopPx = 1.2;
        tiltAmp = 0.05;
        squash = 0.03;
      } else if (isUrgent) {
        freq = 0.50;
        hopPx = 2.5;
      }
      const phase = fc * freq + an.id * 1.9;
      const sinP = Math.sin(phase);
      hop = Math.abs(sinP) * hopPx;
      offsetY = -hop;
      tiltRad = sinP * tiltAmp;
      stride = sinP * 1.2;
      scaleY = 1 + (hop / Math.max(1, hopPx) - 0.5) * squash * 2;
      scaleX = 1 - (scaleY - 1) * 0.5;
    } else if (!isDowned) {
      scaleY = 1 + Math.sin(fc * 0.06 + an.id * 1.7) * 0.02;
      scaleX = 1 - (scaleY - 1) * 0.5;
    }

    // Anchored ground contact shadow (stays pinned to base tile while sprite hops above it)
    const shRx = kind === 'bear' ? 7.2 : (kind === 'wolf' ? 6.2 : (kind === 'boar' ? 5.4 : (kind === 'deer' ? 5.2 : (kind === 'hawk' ? 4.8 : 4.5))));
    const shShrink = isDowned ? 1.08 : Math.max(0.76, 1 - (hop - (kind === 'hawk' ? -offsetY * 0.15 : 0)) * 0.06);
    if (!cullMicroDetail) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.17)';
      ctx.beginPath();
      ctx.ellipse(cx + 0.5, footY + 0.4, (shRx + 1.0) * shShrink, 2.3 * shShrink, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(cx, footY, shRx * shShrink, 1.8 * shShrink, 0, 0, Math.PI * 2);
    ctx.fill();

    const drewSprite = Boolean(wildlifeLib && wildlifeLib.drawWildlifeSprite(
      ctx, kind, cx, footY, 1.0, facingDir, offsetY, tiltRad, scaleX, scaleY, isDowned
    ));

    if (!drewSprite) {
      if (kind === 'boar') {
        const by = cy + 0.4 - hop * 0.65;
        ctx.fillStyle = '#1f1916';
        ctx.fillRect(cx - 2.9 + stride * 0.4, cy + 2.0, 1.3, 2.0);
        ctx.fillRect(cx + 1.5 - stride * 0.4, cy + 2.0, 1.3, 2.0);
        ctx.fillStyle = '#4a372c';
        ctx.beginPath();
        ctx.ellipse(cx - facingDir * 0.4, by, 4.4, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0d1016';
        ctx.lineWidth = 1.0;
        ctx.stroke();
        ctx.fillStyle = '#291d17';
        ctx.fillRect(cx - 2.6, by - 3.1, 5.2, 1.2);
        const hx = cx + facingDir * 3.8;
        ctx.fillStyle = '#3b2b22';
        ctx.fillRect(hx - 1.5, by - 1.3, 3.0, 2.4);
        ctx.strokeStyle = '#0d1016';
        ctx.lineWidth = 0.85;
        ctx.strokeRect(hx - 1.5, by - 1.3, 3.0, 2.4);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(hx + facingDir * 1.2, by + 0.1, 1.3, 1.1);
      } else {
        const by = cy - 0.2 - hop;
        const grazeDip = (!isMoving && ((fc + an.id * 23) % 180) < 65) ? 1.8 : 0;
        ctx.fillStyle = '#3f2719';
        ctx.fillRect(cx - 2.7 + stride * 0.6, by + 1.6, 1.1, 3.0);
        ctx.fillRect(cx - 1.2 - stride * 0.4, by + 1.6, 1.0, 2.8);
        ctx.fillRect(cx + 1.4 - stride * 0.6, by + 1.6, 1.1, 3.0);
        ctx.fillStyle = '#b46934';
        ctx.beginPath();
        ctx.ellipse(cx - facingDir * 0.4, by + 0.4, 4.1, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0d1016';
        ctx.lineWidth = 1.0;
        ctx.stroke();
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(cx - facingDir * 4.6, by - 0.8, 1.4, 1.6);
        const nx = cx + facingDir * 2.8;
        const hy = by - 2.8 + grazeDip;
        ctx.fillStyle = '#a15c2b';
        ctx.fillRect(nx - 0.9, by - 2.0 + grazeDip * 0.5, 1.8, 2.6);
        ctx.fillStyle = '#c27843';
        ctx.fillRect(nx + (facingDir > 0 ? -0.6 : -1.9), hy, 2.5, 1.9);
        ctx.strokeStyle = '#0d1016';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(nx + (facingDir > 0 ? -0.6 : -1.9), hy, 2.5, 1.9);
        if (!cullMicroDetail && (an.id & 1) === 1) {
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(nx + facingDir * 0.3, hy);
          ctx.lineTo(nx - facingDir * 0.9, hy - 2.5);
          ctx.moveTo(nx + facingDir * 0.7, hy);
          ctx.lineTo(nx + facingDir * 1.4, hy - 2.3);
          ctx.stroke();
        }
      }
    }

    // Subtle alert fleck when darting away or wounded HP bar during an active hunt
    const barY = drewSprite ? (footY - (kind === 'deer' ? 22 : (kind === 'bear' ? 21 : 17))) : (cy - 7.5);
    if (!isDowned && an.hp < an.maxHp) {
      const pct = Math.max(0, Math.min(1, an.hp / Math.max(1, an.maxHp)));
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 5, barY, 10, 1.8);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(cx - 5, barY, Math.round(10 * pct), 1.8);
    } else if (!isDowned && an.fleeTicks > 8) {
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(cx - 0.6, barY - 0.5 + offsetY, 1.3, 2.4);
    }
  }

  function drawWildlife(S, cullMicroDetail) {
    const w = App.world;
    if (!w || !w.wildlife) return;
    const cam = App.camera;
    const vMinX = cam ? (cam.x - 2) * S : -S;
    const vMaxX = cam ? (cam.x + cam.w + 2) * S : canvas.width + S;
    const vMinY = cam ? (cam.y - 2) * S : -S;
    const vMaxY = cam ? (cam.y + cam.h + 2) * S : canvas.height + S;
    const wildlifeLib = (App.spriteEnvironment !== false && Sim.Sprites && Sim.Sprites.isWildlifeReady && Sim.Sprites.isWildlifeReady()) ? Sim.Sprites : null;
    const list = w.wildlife;
    for (let i = 0; i < list.length; i++) {
      const an = list[i];
      if (!an || !an.active) continue;
      const cx = (an.rx + 0.5) * S;
      const cy = (an.ry + 0.5) * S;
      if (cx < vMinX || cx > vMaxX || cy < vMinY || cy > vMaxY) continue;
      drawSingleWildlife(an, S, cullMicroDetail, wildlifeLib);
    }
  }

  function drawSingleCompanionPet(p, S, cullMicroDetail, wildlifeLib) {
    const traits = (Sim.Pets && Sim.Pets.PET_TRAITS) || {};
    const cx = (p.rx + 0.5) * S;
    const footY = (p.ry + 0.74) * S;
    const cy = (p.ry + 0.58) * S;
    const fc = App.frameCounter || 0;
    const sparBob = p.sparTicks > 0 ? Math.abs(Math.sin(fc * 0.65 + p.id)) * 3.0 : 0;
    const pMove = Math.abs(p.x - p.rx) + Math.abs(p.y - p.ry) > 0.04;
    const walkPhase = fc * 0.34 + p.id * 1.7;
    const walkHop = pMove ? Math.abs(Math.sin(walkPhase)) * 1.2 : 0;
    const tiltRad = pMove ? Math.sin(walkPhase) * 0.05 : 0;
    const facingDir = (p.facingLeft !== undefined ? (p.facingLeft ? -1 : 1) : (p.facing < 0 ? -1 : 1));
    const scaleY = pMove ? 1 : (1 + Math.sin(fc * 0.07 + p.id * 1.9) * 0.02);
    const scaleX = pMove ? 1 : (1 - (scaleY - 1) * 0.5);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
    ctx.beginPath();
    ctx.ellipse(cx, footY, 3.6, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();

    const drewPet = Boolean(wildlifeLib && wildlifeLib.drawWildlifeSprite(
      ctx, p.kind === 'boar' ? 'boar' : 'deer', cx, footY, 0.78, facingDir, -sparBob - walkHop, tiltRad, scaleX, scaleY, false
    ));
    const py = drewPet ? (footY - 11 - sparBob - walkHop) : (cy - sparBob);
    if (!drewPet) {
      ctx.fillStyle = p.kind === 'boar' ? '#5c4033' : '#d98a4e';
      ctx.beginPath();
      ctx.ellipse(cx, py, 3.0, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    const tDef = traits[p.trait];
    ctx.fillStyle = (tDef && tDef.color) ? tDef.color : '#facc15';
    ctx.beginPath();
    ctx.arc(cx, drewPet ? py - 3.0 : py - 3.6, 1.6, 0, Math.PI * 2);
    ctx.fill();
    if (!cullMicroDetail && p.sparTicks > 0) {
      ctx.strokeStyle = (tDef && tDef.color) ? tDef.color : '#fde68a';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(cx, footY - 6 - sparBob, 5.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawCompanionPets(S, cullMicroDetail) {
    const w = App.world;
    if (!w || !Array.isArray(w.pets) || w.pets.length === 0) return;
    const wildlifeLib = (App.spriteEnvironment !== false && Sim.Sprites && Sim.Sprites.isWildlifeReady && Sim.Sprites.isWildlifeReady()) ? Sim.Sprites : null;
    const list = w.pets;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || !p.active) continue;
      drawSingleCompanionPet(p, S, cullMicroDetail, wildlifeLib);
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

      const x1 = (Number.isFinite(npc.renderX) ? npc.renderX : npc.rx) * S + S * 0.5;
      const y1 = (Number.isFinite(npc.renderY) ? npc.renderY : npc.ry) * S + S * 0.5;
      const x2 = (Number.isFinite(partner.renderX) ? partner.renderX : partner.rx) * S + S * 0.5;
      const y2 = (Number.isFinite(partner.renderY) ? partner.renderY : partner.ry) * S + S * 0.5;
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

  function isPawnWorkingOrFighting(npc) {
    if (!npc) return false;
    if (npc.combatTargetId > 0) return true;
    const act = npc.action;
    if (typeof act !== 'string' || !act) return false;
    return act.indexOf('Chop') !== -1 || act.indexOf('Fell') !== -1 ||
      act.indexOf('Min') !== -1 || act.indexOf('Quarr') !== -1 ||
      act.indexOf('Build') !== -1 || act.indexOf('Repair') !== -1 ||
      act.indexOf('Forg') !== -1 || act.indexOf('Smelt') !== -1 ||
      act.indexOf('Hammer') !== -1 || act.indexOf('Salvag') !== -1 ||
      act.indexOf('Clear') !== -1 || act.indexOf('Construct') !== -1 ||
      act.indexOf('Attack') !== -1 || act.indexOf('Fight') !== -1 ||
      act.indexOf('Brawl') !== -1 || act.indexOf('Defend') !== -1 ||
      act.indexOf('Renovat') !== -1;
  }

  // Reusable zero-allocation scratch state for mana_seed_full page/frame classification
  const _npcAnimState = { page: 0, row: 0, col: 0, tool: 0, offhand: 0, hideProcTool: false };

  // Zero-allocation 4-way target facing resolver for combat, hunting, archery & arena bouts
  function resolveCombatFacingDir(npc, defaultDir) {
    if (npc.entMode === 'archery') return 1;
    if (npc.combatTargetId > 0 && App.npcs) {
      const enemy = App.npcs[npc.combatTargetId - 1];
      if (enemy && enemy.alive) {
        const dx = (Number.isFinite(enemy.renderX) ? enemy.renderX : enemy.x) - (Number.isFinite(npc.renderX) ? npc.renderX : npc.x);
        const dy = (Number.isFinite(enemy.renderY) ? enemy.renderY : enemy.y) - (Number.isFinite(npc.renderY) ? npc.renderY : npc.y);
        return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 2 : 3) : (dy < 0 ? 1 : 0);
      }
    }
    if (npc._huntTargetId > 0 && App.world && App.world.getWildlifeById) {
      const an = App.world.getWildlifeById(npc._huntTargetId);
      if (an && an.active) {
        const dx = (Number.isFinite(an.rx) ? an.rx : an.x) - (Number.isFinite(npc.renderX) ? npc.renderX : npc.x);
        const dy = (Number.isFinite(an.ry) ? an.ry : an.y) - (Number.isFinite(npc.renderY) ? npc.renderY : npc.y);
        return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 2 : 3) : (dy < 0 ? 1 : 0);
      }
    }
    if (npc.inArenaBoutId > 0 && App.world && App.world.activeArenaBout) {
      return App.world.activeArenaBout.fighterAId === npc.id ? 2 : 3;
    }
    if (npc.entMode === 'sparring') {
      const fx = npc.facingX || 0;
      const fy = npc.facingY || 0;
      if (fx !== 0 || fy !== 0) {
        return Math.abs(fx) >= Math.abs(fy) ? (fx > 0 ? 2 : 3) : (fy < 0 ? 1 : 0);
      }
    }
    return defaultDir;
  }

  // Zero-allocation check whether villager still has remaining path steps to a destination
  function hasActiveWalkTarget(npc) {
    const tx = npc._targetX;
    const ty = npc._targetY;
    if (typeof tx !== 'number' || typeof ty !== 'number' || tx < 0 || ty < 0) return false;
    const td = Math.abs(tx - npc.x) + Math.abs(ty - npc.y);
    const arriveDist = (npc._lastStepMode === 'adjacent') ? 1 : 0;
    return td > arriveDist;
  }

  function classifyNpcAnimState(npc, isMoving, spDir, spritesLib, animTick, out) {
    const d = spDir & 3;
    out.offhand = 0;
    const stillSec = typeof npc.stillTime === 'number' ? npc.stillTime : 0.25;
    const walkActive = (isMoving && npc._msIsMoving) || stillSec < 0.16 || hasActiveWalkTarget(npc);
    const act = (typeof npc.action === 'string') ? npc.action : '';

    // Combat, Archery, Hunting, Watch Patrols & Arena Duels (checked BEFORE generic PAGE_P1 walk)
    if (spritesLib.COMBAT_PAGE_START > 0) {
      const walkCol4 = 4 + (((npc.walkPhase || 0) | 0) & 3);
      const idleCol4 = (animTick >> 4) & 3;
      const isWatchCapt = Boolean(App.world && App.world.sectorManagers && App.world.sectorManagers.security === npc.id);
      const isWatchRole = isWatchCapt || npc.calling === 'Watchman' || npc.calling === 'Sheriff';
      const isHunterRole = npc.calling === 'Hunter' ||
        npc.specialGuestId === 'gerald_rivera' ||
        npc.specialGuestId === 'clay_tonne' ||
        npc.specialGuestId === 'elver_spud';
      const isTavernFistfight = Boolean(npc.isTavernBrawl || act.indexOf('Bar brawl') === 0);
      const isArenaBout = (npc.inArenaBoutId > 0) || act.indexOf('Fighting in Arena bout') === 0;
      const isArchery = npc.entMode === 'archery' || act.indexOf('Practicing archery') === 0;
      const isSparring = npc.entMode === 'sparring' || act.indexOf('Sparring with training dummy') === 0;
      const isWildlifeHunt = (npc._huntTargetId > 0) || act.indexOf('Hunting wild') === 0;
      const isActiveCombat = npc.combatTargetId > 0 || isArenaBout ||
        act.indexOf('Attack') !== -1 || act.indexOf('Fight') !== -1 ||
        act.indexOf('Brawl') !== -1 || act.indexOf('Scuffled') !== -1 ||
        act.indexOf('Defend') !== -1 || act.indexOf('brawling Guard') !== -1 ||
        act.indexOf('fighting executioners') !== -1;
      const isWatchPatrolOrEscort = isWatchRole && (
        act.indexOf('Patrolling') === 0 || act.indexOf('Night watch') === 0 ||
        act.indexOf('Keeping watch') === 0 || act.indexOf('Responding to Watch') === 0 ||
        act.indexOf('Halting disorderly') === 0 || act.indexOf('Hunting spotted exile') === 0 ||
        act.indexOf('Escorting ') === 0 || act.indexOf('Securing crime scene') === 0
      );
      const isBodyguardStance = act.indexOf('Standing guard at ') === 0 || act.indexOf('Escorting \u2726') === 0;
      const isHunterPatrol = isHunterRole && (
        act.indexOf('Patrolling outer hunting') === 0 ||
        act.indexOf('Patrolling raided grain') === 0 ||
        act.indexOf('Hunting spotted exile') === 0
      );

      if (isArchery) {
        const bowWeap = spritesLib.CWEAP_BO01 + (((npc.id | 0) % 3) + 3) % 3;
        if (walkActive) {
          out.page = spritesLib.PAGE_PBOW2;
          out.row = d;
          out.col = walkCol4;
        } else {
          const fd = resolveCombatFacingDir(npc, 1);
          out.page = spritesLib.PAGE_PBOW3;
          out.row = 4 + fd;
          out.col = (animTick >> 3) & 7;
        }
        out.tool = bowWeap;
        out.offhand = spritesLib.COFF_QV01;
        out.hideProcTool = true;
        return out;
      }

      if (isWildlifeHunt || isHunterPatrol) {
        const bowWeap = spritesLib.CWEAP_BO01 + (((npc.id | 0) % 3) + 3) % 3;
        if (npc.hitFlash > 0) {
          out.page = spritesLib.PAGE_PBOW1;
          out.row = d;
          out.col = 5;
        } else if (isWildlifeHunt && !walkActive) {
          const fd = resolveCombatFacingDir(npc, d);
          out.page = spritesLib.PAGE_PBOW3;
          out.row = 4 + fd;
          out.col = (animTick >> 3) & 7;
        } else {
          out.page = spritesLib.PAGE_PBOW2;
          out.row = d;
          out.col = walkActive ? walkCol4 : idleCol4;
        }
        out.tool = bowWeap;
        out.offhand = spritesLib.COFF_QV01;
        out.hideProcTool = true;
        return out;
      }

      if (isActiveCombat || isSparring || isWatchPatrolOrEscort || isBodyguardStance) {
        let famBase = spritesLib.PAGE_PONE1; // 0=pONE, 1=pPOL, 2=pBOW
        let famKind = 0;
        let weap = spritesLib.CWEAP_NONE;
        let off = spritesLib.COFF_NONE;

        if (isTavernFistfight) {
          famBase = spritesLib.PAGE_PONE1;
          famKind = 0;
        } else if (isWatchCapt) {
          famBase = spritesLib.PAGE_PONE1;
          famKind = 0;
          weap = spritesLib.CWEAP_SW01;
          off = spritesLib.COFF_SH02;
        } else if (isWatchRole || isBodyguardStance) {
          if (((npc.id | 0) & 3) === 0 && npc.tool === 'iron_blade') {
            famBase = spritesLib.PAGE_PONE1;
            famKind = 0;
            weap = spritesLib.CWEAP_SW01;
            off = spritesLib.COFF_SH01;
          } else {
            famBase = spritesLib.PAGE_PPOL1;
            famKind = 1;
            weap = (((npc.id | 0) & 1) === 0)
              ? spritesLib.CWEAP_HB01
              : ((((npc.id | 0) % 3) === 1) ? spritesLib.CWEAP_SP01 : spritesLib.CWEAP_SP02);
          }
        } else if (isArenaBout || isSparring) {
          famBase = spritesLib.PAGE_PONE1;
          famKind = 0;
          if (npc.tool === 'iron_blade') weap = spritesLib.CWEAP_SW01;
          else if (npc.tool === 'iron_axe' || npc.tool === 'stone_axe') weap = spritesLib.CWEAP_AX01;
          else if (npc.tool === 'wood_club') weap = spritesLib.CWEAP_MC01;
          else weap = spritesLib.CWEAP_SW01 + (((npc.id | 0) % 3) + 3) % 3;
          off = (((npc.id | 0) % 3) === 2)
            ? spritesLib.COFF_NONE
            : (isArenaBout ? ((((npc.id | 0) & 1) !== 0) ? spritesLib.COFF_SH01 : spritesLib.COFF_SH03) : spritesLib.COFF_SH01);
        } else if (isHunterRole) {
          if (npc.combatTargetId > 0) {
            famBase = spritesLib.PAGE_PONE1;
            famKind = 0;
            weap = spritesLib.CWEAP_AX01;
          } else {
            famBase = spritesLib.PAGE_PBOW1;
            famKind = 2;
            weap = spritesLib.CWEAP_BO02;
            off = spritesLib.COFF_QV01;
          }
        } else if (npc.isNonLethalBrawl && (!npc.tool || npc.tool === 'none')) {
          famBase = spritesLib.PAGE_PONE1;
          famKind = 0;
        } else {
          famBase = spritesLib.PAGE_PONE1;
          famKind = 0;
          if (npc.tool === 'iron_blade') {
            weap = spritesLib.CWEAP_SW01;
            off = spritesLib.COFF_SH01;
          } else if (npc.tool === 'iron_axe' || npc.tool === 'stone_axe') {
            weap = spritesLib.CWEAP_AX01;
          } else {
            weap = spritesLib.CWEAP_MC01;
            off = npc.isNonLethalBrawl ? spritesLib.COFF_NONE : spritesLib.COFF_SH01;
          }
        }

        const fd = resolveCombatFacingDir(npc, d);
        if (npc.hitFlash > 0) {
          out.page = famBase;
          out.row = fd;
          out.col = 5;
        } else if ((isActiveCombat || isSparring) && !walkActive) {
          out.page = famBase + 2;
          if (famKind === 1) {
            if (weap === spritesLib.CWEAP_HB01 && ((animTick & 32) === 0)) {
              out.row = fd;
              out.col = (animTick >> 3) & 3;
            } else {
              out.row = 4 + fd;
              out.col = (animTick >> 3) % (weap === spritesLib.CWEAP_HB01 ? 3 : 6);
            }
          } else if (famKind === 2) {
            out.row = 4 + fd;
            out.col = (animTick >> 3) & 7;
          } else {
            out.row = fd;
            out.col = (animTick >> 3) & 7;
          }
        } else {
          out.page = famBase + 1;
          out.row = d;
          out.col = walkActive ? walkCol4 : idleCol4;
        }
        out.tool = weap;
        out.offhand = off;
        out.hideProcTool = true;
        return out;
      }
    }

    if (walkActive) {
      out.page = spritesLib.PAGE_P1;
      out.row = 4 + d;
      out.col = ((npc.walkPhase || 0) | 0) % spritesLib.WALK_FRAMES;
      out.tool = spritesLib.TOOL_NONE;
      out.hideProcTool = false;
      return out;
    }

    const isCombat = npc.combatTargetId > 0 || act.indexOf('Attack') !== -1 || act.indexOf('Fight') !== -1 || act.indexOf('Brawl') !== -1 || act.indexOf('Scuffled') !== -1 || act.indexOf('Defend') !== -1;

    if (!isCombat && act.length > 0) {
      // Fishing (char_a_p3 + 6tla_roda)
      const isAngling = (npc._fishCastX >= 0 && npc._fishCastY >= 0 && act.indexOf('Angling') === 0);
      if (isAngling || (act.indexOf('Fishing') !== -1 && act.indexOf('Heading') !== 0 && act.indexOf('Crafted') !== 0 && act.indexOf('Built') !== 0)) {
        let fishDir = d;
        if (npc._fishCastX >= 0 && npc._fishCastY >= 0) {
          const fdx = npc._fishCastX - npc.x;
          const fdy = npc._fishCastY - npc.y;
          fishDir = Math.abs(fdx) > Math.abs(fdy) ? (fdx > 0 ? 2 : 3) : (fdy < 0 ? 1 : 0);
        }
        const fTable = spritesLib.FISHING_FRAMES[fishDir];
        const fPair = fTable[(animTick >> 4) & 7];
        out.page = spritesLib.PAGE_P3;
        out.row = fPair[0];
        out.col = fPair[1];
        out.tool = spritesLib.TOOL_RODA;
        out.hideProcTool = true;
        return out;
      }

      // Exclude travel/carry prefixes before matching stationary work/sit/drink actions
      const isTravel =
        act.indexOf('Heading') === 0 ||
        act.indexOf('Walking') === 0 ||
        act.indexOf('Fetching') === 0 ||
        act.indexOf('Hauling') === 0 ||
        act.indexOf('Staging') === 0 ||
        act.indexOf('Returning') === 0 ||
        act.indexOf('Stepping') === 0 ||
        act.indexOf('Sneaking') === 0 ||
        act.indexOf('Searching') === 0 ||
        act.indexOf('Storing') === 0;

      if (!isTravel) {
        // Drinking (char_a_p4 r3 c3..4 + 6tla_smth mug)
        if (act.indexOf('Drinking') !== -1 || act.indexOf('free round') !== -1) {
          out.page = spritesLib.PAGE_P4;
          out.row = 3;
          out.col = 3 + ((animTick >> 4) & 1);
          out.tool = spritesLib.TOOL_SMTH;
          out.hideProcTool = true;
          return out;
        }

        // Sitting on bench / Tavern / Council (char_a_p4 r4..7 c3)
        if (
          act.indexOf('Resting on a park bench') !== -1 ||
          act.indexOf('Eavesdropping in the Tavern') !== -1 ||
          act.indexOf('Sheltering at the Mead Hall') !== -1 ||
          act.indexOf('Tending the Mead Hall') !== -1 ||
          act.indexOf('Attending Council') !== -1 ||
          act.indexOf('Reviewing material ledgers') !== -1 ||
          act.indexOf('Auditing food rations') !== -1 ||
          act.indexOf('Planning village festivities') !== -1 ||
          act.indexOf('Reviewing Watch patrol logs') !== -1
        ) {
          if (
            act.indexOf('Building') === -1 && act.indexOf('Clearing') === -1 &&
            act.indexOf('Repairing') === -1 && act.indexOf('Raising') === -1 &&
            act.indexOf('Fortifying') === -1 && act.indexOf('Hanging') === -1 &&
            act.indexOf('Stoking') === -1 && act.indexOf('Serving') === -1
          ) {
            out.page = spritesLib.PAGE_P4;
            out.row = 4 + d;
            out.col = 3;
            out.tool = spritesLib.TOOL_NONE;
            out.hideProcTool = true;
            return out;
          }
        }

        // Ground resting / warming indoors (char_a_p4 r4..7 c5)
        if (
          act.indexOf('Warming up') !== -1 ||
          act.indexOf('Relaxing by evening hearth') !== -1 ||
          act.indexOf('Resting indoors') !== -1 ||
          act.indexOf('Resting at outcast camp') !== -1 ||
          act.indexOf('Mentally Exhausted (resting mind)') !== -1
        ) {
          out.page = spritesLib.PAGE_P4;
          out.row = 4 + d;
          out.col = 5;
          out.tool = spritesLib.TOOL_NONE;
          out.hideProcTool = true;
          return out;
        }

        // Smithing / Building / Repairing / Masonry (char_a_p4 r0..1 c0..4 + 6tla_smth)
        if (
          act.indexOf('Forg') !== -1 || act.indexOf('Smelt') !== -1 ||
          act.indexOf('Anvil') !== -1 || act.indexOf('Smith') !== -1 ||
          act.indexOf('Build') !== -1 || act.indexOf('Raising') !== -1 ||
          act.indexOf('Repairing') !== -1 || act.indexOf('Patched') !== -1 ||
          act.indexOf('Fortifying') !== -1 || act.indexOf('Paving') !== -1 ||
          act.indexOf('Flagstoning') !== -1 || act.indexOf('Masonry') !== -1 ||
          act.indexOf('Upgrading') !== -1 || act.indexOf('Reinforced') !== -1 ||
          act.indexOf('Hanging') !== -1 || act.indexOf('Setting up') !== -1 ||
          act.indexOf('Installing') !== -1 || act.indexOf('Laying') !== -1
        ) {
          out.page = spritesLib.PAGE_P4;
          out.row = (d === 3) ? 1 : 0;
          out.col = (animTick >> 3) % 5;
          out.tool = spritesLib.TOOL_SMTH;
          out.hideProcTool = true;
          return out;
        }

        // Chopping / Felling / Clearing / Timber / Firewood (char_a_p2 r0..3 c0..3 + 6tla_wood)
        if (
          act.indexOf('Chop') !== -1 || act.indexOf('Fell') !== -1 ||
          act.indexOf('Clearing') !== -1 || act.indexOf('Timber') !== -1 ||
          act.indexOf('Firewood') !== -1 || act.indexOf('Stacking winter firewood') !== -1
        ) {
          out.page = spritesLib.PAGE_P2;
          out.row = d;
          out.col = (animTick >> 3) & 3;
          out.tool = spritesLib.TOOL_WOOD;
          out.hideProcTool = true;
          return out;
        }

        // Mining / Quarrying (char_a_p2 r0..3 c0..3 + 6tla_mine)
        if (act.indexOf('Quarr') !== -1 || act.indexOf('Mining') !== -1 || act.indexOf('Mine') !== -1) {
          out.page = spritesLib.PAGE_P2;
          out.row = d;
          out.col = (animTick >> 3) & 3;
          out.tool = spritesLib.TOOL_MINE;
          out.hideProcTool = true;
          return out;
        }

        // Sowing / Planting (char_a_p2 r0..3 c4..7)
        if (act.indexOf('Sowing') !== -1 || act.indexOf('Sowed') !== -1 || act.indexOf('Planting') !== -1 || act.indexOf('Planted') !== -1) {
          out.page = spritesLib.PAGE_P2;
          out.row = d;
          out.col = 4 + ((animTick >> 3) & 3);
          out.tool = spritesLib.TOOL_NONE;
          out.hideProcTool = true;
          return out;
        }

        // Tilling / Furrows / Soil tending (char_a_p2 r0..3 c0..3 + 6tla_farm)
        if (act.indexOf('Till') !== -1 || act.indexOf('furrows') !== -1 || act.indexOf('soil') !== -1) {
          out.page = spritesLib.PAGE_P2;
          out.row = d;
          out.col = (animTick >> 3) & 3;
          out.tool = spritesLib.TOOL_FARM;
          out.hideProcTool = true;
          return out;
        }

        // Watering / Dousing (char_a_p2 r4..7 c0..3)
        if (act.indexOf('Dousing') !== -1 || act.indexOf('Watering') !== -1) {
          out.page = spritesLib.PAGE_P2;
          out.row = 4 + d;
          out.col = (animTick >> 3) & 3;
          out.tool = spritesLib.TOOL_NONE;
          out.hideProcTool = true;
          return out;
        }

        // Harvesting / Foraging (char_a_p2 r4..7 c4..7)
        if (
          act.indexOf('Harvest') !== -1 || act.indexOf('Forag') !== -1 ||
          act.indexOf('Gathering berries') !== -1 || act.indexOf('Checking wicker fish trap') !== -1
        ) {
          out.page = spritesLib.PAGE_P2;
          out.row = 4 + d;
          out.col = 4 + ((animTick >> 3) & 3);
          out.tool = spritesLib.TOOL_NONE;
          out.hideProcTool = true;
          return out;
        }
      }
    }

    // Default idle (char_a_p1 r0..3 c0)
    out.page = spritesLib.PAGE_P1;
    out.row = d;
    out.col = 0;
    out.tool = spritesLib.TOOL_NONE;
    out.hideProcTool = false;
    return out;
  }

  // Reusable zero-allocation buffers for unified renderY-sorted drawing
  const _sortedPawns = [];
  const _sortedWildlife = new Array(128);
  const _sortedPets = new Array(32);

  function drawSingleVillagerPawn(npc, S, isZoomedOut, cullMicroDetail, pawnOutlineW, spritesLib) {
      const rx = Number.isFinite(npc.renderX) ? npc.renderX : npc.rx;
      const ry = Number.isFinite(npc.renderY) ? npc.renderY : npc.ry;
      const cx = rx * S + S * 0.5;
      const cy = ry * S + S * 0.5;
      // v3.5.0: Jake Firm wooden crate disguise & red ! alert
      if (npc._crateDisguise) {
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(cx - 5, cy + 3, 10, 3);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(cx - 5, cy - 5, 10, 10);
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(cx - 5, cy - 5, 10, 10);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(cx - 4, cy - 1, 8, 1.5);
        return;
      }
      const stage = npc.getStage();
      const isChild = stage === 'Child' || stage === 'child';
      const isElder = stage === 'Elder' || stage === 'elder';
      const faction = npc.getFactionInfo(App.world);
      // v2.2.0a: Zero-allocation lookBits unpacking for overworld crowd variety
      const appLib = Sim.Appearances;
      const lBits = (npc.lookBits >>> 0) || 0;
      const skinTone = npc.isUndead
        ? '#94a3b8'
        : ((appLib && appLib.SKIN_BASE) ? appLib.SKIN_BASE[(lBits & 0x7) % 6] : '#d4b098');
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
      if (tileHere && tileHere.type === Sim.CONFIG.TILES.WOOD_GATE) {
        const gm = getTimberFenceMask(App.world, npc.x, npc.y);
        const isV = Boolean((gm & 5) && !(gm & 10));
        ctx.fillStyle = tileHere.isIndoors ? '#3b2b1e' : '#1e2d22';
        ctx.fillRect(npc.x * S, npc.y * S, S, S);
        blitPropSprite(ctx, isV ? 'wood_gate_v_open' : 'wood_gate_h_open', npc.x * S, npc.y * S, S);
      }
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

      // Walk-bob animation when moving between tiles (compute before sleeping/downed-pose gate!)
      const moveDist = Math.hypot(npc.x - rx, npc.y - ry);
      const isMoving = moveDist > 0.01;
      const inProneSleepAction = !npc.action || /^(Sleeping|Resting quietly|Catching morning sleep|Squatting|Napping)/i.test(npc.action);

      // Resolve Mana Seed sprites early so sleeping/downed poses also use pixel sprites (no procedural blobs!)
      let useSprite = false;
      if (spritesLib) {
        spritesLib.resolveNpcSprites(npc, stage, App.world);
        useSprite = spritesLib.isNpcReady(npc);
      }

      // Sleeping / resting prone pose (real char_a_p4 lying-down sprite omitting hat, or p1 fallback)
      if (npc.isSleeping && !isMoving && inProneSleepAction) {
        if (useSprite) {
          const spScale = isChild ? spritesLib.CHILD_SCALE : (isElder ? spritesLib.ELDER_SCALE : spritesLib.ADULT_SCALE);
          const bedOrient = (tileHere && tileHere.type === Sim.CONFIG.TILES.BED) ? (tileHere.bedOrient || 'N') : null;
          spritesLib.drawNpcProneSprite(ctx, npc, cx, cy + 1, spScale, true, false, 'sleep', bedOrient);
          if (!cullMicroDetail) {
            const zPhase = ((App.frameCounter * 0.045) + npc.id * 0.7) % 3;
            ctx.fillStyle = '#e0f2fe';
            ctx.font = 'bold 6.5px sans-serif';
            ctx.globalAlpha = 0.85;
            ctx.fillText('z', cx + 4, cy - 5 - zPhase * 1.6);
            ctx.font = 'bold 7.5px sans-serif';
            ctx.globalAlpha = 0.7;
            ctx.fillText('Z', cx + 7.5, cy - 8.5 - ((zPhase + 1) % 3) * 1.6);
            ctx.globalAlpha = 1.0;
          }
        } else {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 2.5, 5.5, 2.6, 0, 0, Math.PI * 2);
          ctx.fill();

          // Blanket / cloak body
          ctx.fillStyle = npc.color;
          ctx.beginPath();
          ctx.ellipse(cx - 0.8, cy + 1, isChild ? 3.6 : 4.8, isChild ? 2.2 : 2.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090d14';
          ctx.lineWidth = pawnOutlineW;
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
        }
        return;
      }

      // Downed / unconscious / incapacitated prone pose (real char_a_p4 collapsed pose, keeps hat in field)
      const isDowned = !isMoving && !npc.inPillory && (
        Boolean(npc.isUnconscious || npc.isDowned) ||
        ((npc.incapacitatedUntil || 0) > (App.world ? App.world.tickCount : 0))
      );
      if (isDowned && useSprite) {
        const spScale = isChild ? spritesLib.CHILD_SCALE : (isElder ? spritesLib.ELDER_SCALE : spritesLib.ADULT_SCALE);
        spritesLib.drawNpcProneSprite(ctx, npc, cx, cy + 1, spScale, false, false, 'downed', null);
        if (npc.bloodiedTimer > 0) {
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(cx - 2, cy - 1, 2.5, 2.0);
        }
        if (npc.hitFlash > 0) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy + 1, 7.6, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (npc.specialGuestId) {
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(cx - 1.5, cy - 7, 3, 3);
        }
        return;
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

        // 2. Prisoner behind the crossbar (lower body clipped behind oak yoke; head pokes forward in Step 4)
        const spScale = isChild ? spritesLib.CHILD_SCALE : (isElder ? spritesLib.ELDER_SCALE : spritesLib.ADULT_SCALE);
        const pilloryScale = spScale * 0.92;
        if (useSprite) {
          const prevSmoothB = ctx.imageSmoothingEnabled;
          if (prevSmoothB) ctx.imageSmoothingEnabled = false;
          ctx.save();
          ctx.beginPath();
          ctx.rect(px0 - 12, py0 + 7, 40, 20);
          ctx.clip();
          spritesLib.drawNpcSprite(ctx, npc, cx, py0 + 15.5, pilloryScale, 0, -1);
          ctx.restore();
          if (prevSmoothB) ctx.imageSmoothingEnabled = true;
        } else {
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
          ctx.strokeStyle = '#090d14';
          ctx.lineWidth = pawnOutlineW;
          ctx.stroke();
          if (npc.bloodiedTimer > 0) {
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(cx - 1.2, cy + 1.4, 2.0, 1.8);
          }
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

        if (useSprite) {
          // 4. Mana Seed head, hair, hat & Codex accent poking forward through the center neck cutout
          const prevSmoothP = ctx.imageSmoothingEnabled;
          if (prevSmoothP) ctx.imageSmoothingEnabled = false;
          ctx.save();
          ctx.beginPath();
          ctx.rect(px0 - 14, py0 - 20, 44, 27.5);
          ctx.clip();
          const headFootY = py0 + 16.5;
          spritesLib.drawNpcSprite(ctx, npc, cx, headFootY, pilloryScale, 0, -1);
          if (npc._msAccent && Sim.drawCodexAccent) {
            const pAccScale = pilloryScale / spritesLib.ADULT_SCALE;
            if (Math.abs(pAccScale - 1) > 0.01) {
              ctx.save();
              ctx.translate(cx, headFootY - 11.5 * pAccScale);
              ctx.scale(pAccScale, pAccScale);
              Sim.drawCodexAccent(ctx, npc._msAccent, 0, 0, 0, 0);
              ctx.restore();
            } else {
              Sim.drawCodexAccent(ctx, npc._msAccent, cx, headFootY - 11.5, 0, 0);
            }
          }
          ctx.restore();
          if (prevSmoothP) ctx.imageSmoothingEnabled = true;
          if (npc.bloodiedTimer > 0) {
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(cx - 1.2, cy + 1.4, 2.0, 1.8);
          }
        } else {
          // 4. Procedural prisoner head centered in the neck cutout
          const pHeadR = isChild ? 2.0 : 2.45;
          const pHeadY = py0 + 5.6;
          ctx.fillStyle = skinTone;
          ctx.beginPath();
          ctx.arc(cx, pHeadY, pHeadR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090d14';
          ctx.lineWidth = pawnOutlineW;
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
        }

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
        return;
      }

      // Visual Overhaul Pass 2: Smooth clamped walk bob (skipped when zoomed out at 10x) + rhythmic work/combat tilt
      const bobFreq = App.simSpeed >= 10 ? 0.26 : (App.simSpeed >= 3 ? 0.28 : 0.24);
      const walkPhase = App.frameCounter * bobFreq + npc.id * 1.7;
      const moveBlend = Math.min(1, moveDist * 3.5);
      const bob = (!cullMicroDetail && isMoving) ? Math.abs(Math.sin(walkPhase)) * 1.65 * moveBlend : 0;
      const settledForWork = (typeof npc.stillTime !== 'number' || npc.stillTime >= 0.16) && !hasActiveWalkTarget(npc);
      const isWorking = !cullMicroDetail && ((!isMoving && settledForWork) || npc.combatTargetId > 0) && isPawnWorkingOrFighting(npc);
      const swFreq = App.simSpeed >= 10 ? 0.24 : 0.34;
      const workSwing = isWorking ? Math.sin(App.frameCounter * swFreq + npc.id * 2.3) : 0;
      const leanX = workSwing * 1.15;
      const toolSwingX = workSwing * 2.2;
      const toolSwingY = Math.abs(workSwing) * 1.3;

      // Upright sprite OR procedural fallback pawn (spritesLib resolution already done above)
      const torsoW = isChild ? 5.2 : (isElder ? 6.8 : 7.2);
      const torsoH = isChild ? 4.6 : (isElder ? 5.8 : 6.4);
      let torsoTop = cy - (isChild ? 1.2 : 2.4) - bob;
      const headR = isChild ? 2.1 : 2.55;
      const stoopX = (isElder ? 0.7 : 0) + leanX;
      let headX = cx + stoopX;
      let headY = torsoTop - headR * 0.68;
      const isPresiding = Boolean(npc.isPresidingOnDais);
      const isRingleader = Boolean(App.world && App.world.sectorManagers && App.world.sectorManagers.culture === npc.id);

      let hideProcTool = false;
      if (useSprite) {
        const footY = ry * S + S - 1.5;
        // Soft dark elliptical contact shadow beneath feet (NO bright board-game token ring!)
        if (!cullMicroDetail) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
          ctx.beginPath();
          ctx.ellipse(cx, footY + 0.4, isChild ? 4.4 : 5.4, isChild ? 1.8 : 2.1, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.beginPath();
        ctx.ellipse(cx, footY, isChild ? 3.0 : 4.0, isChild ? 1.2 : 1.6, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isPresiding) {
          // Subtle warm dais speaker glow instead of a harsh token ring
          ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
          ctx.beginPath();
          ctx.ellipse(cx, footY, 6.2, 2.4, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp pixel-art layered paper-doll pass across char_a_p1..p4: 0bot -> 0bas -> 1out -> 2clo -> 3fac -> 4har -> 5hat -> 6tla
        const prevSmooth = ctx.imageSmoothingEnabled;
        if (prevSmooth) ctx.imageSmoothingEnabled = false;
        const spScale = isChild ? spritesLib.CHILD_SCALE : (isElder ? spritesLib.ELDER_SCALE : spritesLib.ADULT_SCALE);
        const spDir = (typeof npc.facing === 'number' ? npc.facing : (npc._msDir || 0)) | 0;
        const inWalkCycle = (npc._msIsMoving && isMoving) || (typeof npc.stillTime === 'number' && npc.stillTime < 0.16) || hasActiveWalkTarget(npc);
        const spWalkFrame = inWalkCycle ? ((npc.walkPhase || 0) | 0) : -1;
        const animTick = App.paused ? 0 : (((App.frameCounter || 0) + (npc.id | 0) * 7) | 0);
        classifyNpcAnimState(npc, isMoving, spDir, spritesLib, animTick, _npcAnimState);
        spritesLib.drawNpcPageSprite(
          ctx, npc,
          _npcAnimState.page, _npcAnimState.row, _npcAnimState.col,
          cx + leanX * 0.45, footY, spScale, spDir, spWalkFrame,
          false, _npcAnimState.tool, false, _npcAnimState.offhand
        );
        if (npc._msAccent && Sim.drawCodexAccent) {
          const accScale = spScale / spritesLib.ADULT_SCALE;
          const accX = cx + leanX * 0.45;
          const accY = footY - 11.5 * accScale;
          if (Math.abs(accScale - 1) > 0.01) {
            ctx.save();
            ctx.translate(accX, accY);
            ctx.scale(accScale, accScale);
            Sim.drawCodexAccent(ctx, npc._msAccent, 0, 0, spDir, -bob);
            ctx.restore();
          } else {
            Sim.drawCodexAccent(ctx, npc._msAccent, accX, accY, spDir, -bob);
          }
        }
        hideProcTool = _npcAnimState.hideProcTool && (
          _npcAnimState.page >= spritesLib.COMBAT_PAGE_START
            ? spritesLib.isNpcCombatPageReady(npc, _npcAnimState.page, _npcAnimState.tool, _npcAnimState.offhand)
            : spritesLib.isNpcPageReady(npc, _npcAnimState.page)
        );
        if (prevSmooth) ctx.imageSmoothingEnabled = true;

        // Anchor overlays cleanly to the calibrated sprite's torso/head coordinates
        torsoTop = footY - (isChild ? 10.5 : (isElder ? 12.5 : 13.0));
        headX = cx + leanX * 0.45;
        headY = footY - (isChild ? 14.0 : (isElder ? 17.8 : 18.5));

        if (!isChild && (npc.carryingCorpse || npc.carryingCorpseId > 0)) {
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
        if (npc.bloodiedTimer > 0) {
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(cx - 1.6, torsoTop + 1.4, 2.2, 2.0);
          ctx.fillStyle = '#7f1d1d';
          ctx.fillRect(cx + 0.4, torsoTop + 3.2, 1.6, 1.6);
        }
        if (npc.isImprisoned && !isChild) {
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(cx - 2.3, torsoTop + 2.6, 4.6, 1.1);
        }
        if (npc.specialGuestId) {
          // Subtle crisp gold star diamond above Special Guest sprites
          const gy = headY - headR - 3.0;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(headX - 2.5, gy - 2.5, 5.0, 5.0);
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.moveTo(headX, gy - 2.8);
          ctx.lineTo(headX + 2.8, gy);
          ctx.lineTo(headX, gy + 2.8);
          ctx.lineTo(headX - 2.8, gy);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        // Two-tier ground drop-shadow (shrinks subtly with walk bob) & clan allegiance foot-ring
        const shScale = Math.max(0.76, 1 - bob * 0.10);
        if (!cullMicroDetail) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
          ctx.beginPath();
          ctx.ellipse(cx + 0.5, cy + 4.8, (isChild ? 4.4 : 6.0) * shScale, (isChild ? 2.2 : 2.8) * shScale, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 4.4, (isChild ? 3.4 : 4.8) * shScale, (isChild ? 1.7 : 2.2) * shScale, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.globalAlpha = npc.isPresidingOnDais ? 0.92 : 0.68;
        ctx.strokeStyle = npc.isPresidingOnDais ? '#fbbf24' : faction.color;
        ctx.lineWidth = npc.isPresidingOnDais ? 1.5 : 1.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 4.2, isChild ? 4.2 : 5.6, isChild ? 2.1 : 2.7, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Tiny dark boots (alternating stride when walking, clamped at 10x zoom-out)
        const stride = (!cullMicroDetail && isMoving) ? Math.sin(walkPhase) * 1.2 : 0;
        ctx.fillStyle = '#090d14';
        ctx.fillRect(cx - 2.6, cy + 2.8 - (stride > 0 ? 0.6 : 0), 1.8, 1.8);
        ctx.fillRect(cx + 0.8, cy + 2.8 - (stride < 0 ? 0.6 : 0), 1.8, 1.8);

        // Rugged tunic / cloak torso silhouette (subtle rhythmic lean when chopping/mining/hammering/fighting)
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
        ctx.strokeStyle = '#090d14';
        ctx.lineWidth = pawnOutlineW;
        ctx.stroke();
        // Subtle clan shoulder trim pip (culled when zoomed out at 10x speed)
        if (!cullMicroDetail && npc.clanId > 0 && faction.color && faction.color !== '#64748b') {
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
        const facingNorth = (npc.facingY || 0) < 0;

        if (isPresiding && !isChild) {
          // Presiding Council gold collar/stole trim on upper torso facing South toward the assembly
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(cx - 2.3, torsoTop + 0.3, 4.6, 1.3);
          ctx.fillStyle = '#fde68a';
          ctx.fillRect(cx - 0.8, torsoTop + 1.5, 1.6, 2.3);
        } else if (isRingleader && !isChild) {
          // Subtle crimson coat lapel trim for seated Ringleader
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(cx - 2.6, torsoTop + 0.3, 1.2, 3.6);
          ctx.fillRect(cx + 1.4, torsoTop + 0.3, 1.2, 3.6);
        }

        ctx.fillStyle = skinTone;
        ctx.beginPath();
        ctx.arc(headX, headY, headR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090d14';
        ctx.lineWidth = pawnOutlineW;
        ctx.stroke();

        if (facingNorth) {
          // Seated / turned North facing away from camera toward the Council Dais
          ctx.fillStyle = drawHood ? (npc.calling === 'Gravetender' ? '#1e2028' : '#3f3f46') : pawnHairCol;
          ctx.beginPath();
          ctx.arc(headX, headY, headR - 0.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090d14';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        } else if (drawHood) {
          // Pulled-up hood reserved for Outcasts, Gravetenders, Cult vigils, or heavy rain/snow
          ctx.fillStyle = npc.calling === 'Gravetender' ? '#1e2028' : (isCultVigil ? '#3b0764' : '#3f3f46');
          ctx.beginPath();
          ctx.arc(headX, headY - 0.2, headR + 0.55, Math.PI * 0.80, Math.PI * 2.20);
          ctx.fill();
        } else {
          // Distinct family hair color & silhouette (2-3px micro-variety, sub-pixel flecks culled at 10x zoomed-out)
          ctx.fillStyle = pawnHairCol;
          ctx.beginPath();
          ctx.arc(headX, headY - 0.45, headR * 0.98, Math.PI * 0.92, Math.PI * 2.08);
          ctx.fill();
          if (!cullMicroDetail) {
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
        }
        if (isRingleader && !isChild) {
          // Small dark top-hat with crimson hatband perched on seated Ringleader
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(headX - 3.6, headY - headR - 0.5, 7.2, 1.3);
          ctx.fillRect(headX - 2.2, headY - headR - 3.8, 4.4, 3.4);
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(headX - 2.2, headY - headR - 1.5, 4.4, 1.0);
          ctx.fillStyle = '#334155';
          ctx.fillRect(headX - 2.0, headY - headR - 3.6, 1.2, 2.0);
        }
        if (!cullMicroDetail && !facingNorth && ((npc.facingY || 0) > 0 || isPresiding)) {
          // Crisp southward gaze specks facing the assembled townsfolk
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(headX - 1.15, headY + 0.1, 0.9, 0.9);
          ctx.fillRect(headX + 0.30, headY + 0.1, 0.9, 0.9);
          if (isPresiding) {
            ctx.fillStyle = '#fbbf24';
            ctx.fillRect(headX - 1.4, headY - 1.7, 2.8, 0.9);
          }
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

      // Equipped Weapon / Tool Silhouette (dark backing stroke + rhythmic work/combat swing offset)
      if (!hideProcTool && npc.tool && npc.tool !== 'none') {
        const handX = cx + torsoW * 0.48 + leanX * 0.5 + toolSwingX;
        const handY = torsoTop + 2.8 + toolSwingY;
        if (npc.tool === 'iron_blade') {
          // Gleaming steel sword blade + brass crossguard
          if (!cullMicroDetail) {
            ctx.strokeStyle = '#090d14';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.moveTo(handX - 0.4, handY + 1.2);
            ctx.lineTo(handX + 3.2, handY - 5.2);
            ctx.stroke();
          }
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
          if (!cullMicroDetail) {
            ctx.strokeStyle = '#090d14';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(handX - 0.5, handY + 1.5);
            ctx.lineTo(handX + 2.8, handY - 4.4);
            ctx.stroke();
          }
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
          if (!cullMicroDetail) {
            ctx.strokeStyle = '#090d14';
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        } else if (npc.tool === 'stone_axe') {
          // Wooden haft + pale flint axe blade
          if (!cullMicroDetail) {
            ctx.strokeStyle = '#090d14';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(handX - 0.5, handY + 1.5);
            ctx.lineTo(handX + 2.6, handY - 4.2);
            ctx.stroke();
          }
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
          if (!cullMicroDetail) {
            ctx.strokeStyle = '#090d14';
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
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
      if (npc._crateAlertTicks > 0) {
        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('!', cx - 2, cy - 10);
      } else if (npc._moonwalkAnim && ((App.frameCounter || 0) % 24) < 12) {
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(cx - 6, cy + 4, 2, 2);
        ctx.fillRect(cx + 4, cy - 6, 2, 2);
      }
      if (npc.entMode === 'archery' && !hideProcTool) {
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
      } else if (npc.entMode === 'hnefatafl') {
        const lean = Math.sin((App.frameCounter || 0) * 0.14 + npc.id) * 0.9;
        const pip = Math.abs(Math.sin((App.frameCounter || 0) * 0.20 + npc.id)) * 1.5;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(cx + 2.2 + lean, torsoTop - 3.6 - pip, 1.6, 1.6);
      } else if (npc.entMode === 'firepit') {
        const pulse = 0.28 + Math.sin((App.frameCounter || 0) * 0.18 + npc.id) * 0.18;
        const prevAlphaFp = ctx.globalAlpha;
        ctx.globalAlpha = prevAlphaFp * pulse;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(cx, torsoTop + 1.0, 4.5 + pulse * 5.0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = prevAlphaFp;
      } else if (npc.entMode === 'sparring' && !hideProcTool) {
        const cyc = ((App.frameCounter || 0) + (npc.entPropId || 0) * 3) % 16;
        const swing = (cyc >= 5 && cyc <= 9) ? 1.0 : -0.4;
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx + 1.8, torsoTop + 2.0);
        ctx.lineTo(cx + 4.8 + swing * 2.8, torsoTop - 1.5 - swing * 1.8);
        ctx.stroke();
      } else if (npc.entMode === 'quoits') {
        const cyc = ((App.frameCounter || 0) + (npc.entPropId || 0) * 5) % 20;
        if (cyc < 6) {
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cx + 3.4, torsoTop + 0.5 - cyc * 0.3, 1.9, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (npc.entMode === 'maypole') {
        const mBob = Math.abs(Math.sin((App.frameCounter || 0) * 0.22 + npc.id)) * 1.8;
        ctx.fillStyle = 'rgba(236, 72, 153, 0.36)';
        ctx.fillRect(cx - 2.6, cy + 4.2 - mBob * 0.4, 5.2, 1.2);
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
      if (npc.calling === 'Entertainer' && App.world && (App.world.tickCount - (npc._entPerfTick || -9999)) <= 8) {
        const fc = App.frameCounter || 0;
        if (npc._entPerfMode === 'juggling') {
          for (let ji = 0; ji < 4; ji++) {
            const ang = fc * 0.20 + ji * 1.5708;
            const jx = cx + Math.sin(ang) * 5.2;
            const jy = torsoTop - 3.8 + Math.sin(ang * 2.0) * 2.8;
            ctx.fillStyle = ji === 0 ? '#f472b6' : (ji === 1 ? '#fde047' : (ji === 2 ? '#38bdf8' : '#4ade80'));
            ctx.fillRect(jx - 1.1, jy - 1.1, 2.2, 2.2);
          }
        } else if (npc._entPerfMode === 'dancing') {
          const hop = Math.abs(Math.sin(fc * 0.26 + npc.id)) * 2.4;
          const rAng = fc * 0.16 + npc.id;
          ctx.fillStyle = 'rgba(244, 114, 182, 0.32)';
          ctx.fillRect(cx - 3.2, cy + 4.4, 6.4, 1.2);
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx + 2.8, torsoTop - hop);
          ctx.quadraticCurveTo(cx + 6.5 + Math.sin(rAng) * 2.6, torsoTop - 3.2 - hop, cx + 4.2 + Math.cos(rAng) * 3.2, torsoTop - 6.6 - hop);
          ctx.stroke();
          const nLift = (fc * 0.12 + npc.id) % 7;
          ctx.fillStyle = '#fde047';
          ctx.fillRect(cx - 4.2, torsoTop - 3.0 - nLift, 1.8, 1.8);
        } else {
          for (let ni = 0; ni < 2; ni++) {
            const ph = ((fc * 0.05 + ni * 0.5 + npc.id * 0.1) % 1.0);
            const nx = cx + 3.2 + ni * 2.2 + Math.sin(ph * Math.PI * 2 + ni) * 1.4;
            const ny = torsoTop - 2.0 - ph * 8.5;
            ctx.fillStyle = ni === 0 ? '#fde047' : '#f472b6';
            ctx.fillRect(nx, ny, 1.8, 1.8);
            ctx.fillRect(nx + 1.4, ny - 2.6, 0.8, 2.8);
          }
        }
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

  function rebuildRoofCache(W, H, T, bldgSprites) {
    const need = W * H;
    if (!_roofTileEstId || _roofTileEstId.length !== need) {
      _roofTileEstId = new Int16Array(need);
    }
    _roofTileEstId.fill(0);
    _roofCount = 0;
    _winCount = 0;
    if (!App.world || !App.world.estates || !App.world.grid) return;

    const grid = App.world.grid;
    const seg = App.world.structureEstateGrid;
    const rooms = App.world.rooms;
    const estates = App.world.estates;

    for (let ei = 0; ei < estates.length; ei++) {
      const est = estates[ei];
      if (!est || !est.id || est.id <= 0 || est.id >= 2048) continue;
      if (!est.roomIds || est.roomIds.length === 0) continue;
      const eid = est.id;
      const minX = Math.max(0, est.minX | 0);
      const maxX = Math.min(W - 1, est.maxX | 0);
      const minY = Math.max(0, est.minY | 0);
      const maxY = Math.min(H - 1, est.maxY | 0);
      if (maxX < minX || maxY < minY) continue;

      let roofTileCount = 0;
      let hearthX = -1;
      let hearthY = -1;
      let hearthLit = false;
      let durSum = 0;
      let durCount = 0;

      for (let y = minY; y <= maxY; y++) {
        const row = grid[y];
        const rOff = y * W;
        for (let x = minX; x <= maxX; x++) {
          const t = row[x];
          if (!t) continue;
          const idx = rOff + x;
          const isStruct = Boolean(seg && seg[idx] === eid);
          let isOwnIndoor = false;
          if (t.isIndoors && t.roomId > 0 && rooms && rooms[t.roomId - 1]) {
            isOwnIndoor = rooms[t.roomId - 1].estateId === eid;
          }
          if (!isStruct && !isOwnIndoor) continue;

          if (t.type === T.HEARTH && hearthX < 0) {
            hearthX = x;
            hearthY = y;
            hearthLit = (t.fuel || 0) > 0 || (t.temp || 0) >= 30;
          }

          const isWallOrDoor = Sim.isWallTile(t.type) || Sim.isAnyDoorTile(t.type);
          if (Sim.isWallTile(t.type)) {
            const wMax = t.type.maxIntegrity || 100;
            durSum += Math.max(0, Math.min(1, (typeof t.integrity === 'number' ? t.integrity : wMax) / wMax));
            durCount++;
          }
          // Exclude exposed south-facing front wall/door tiles so 3/4 facades stay visible beneath eaves
          let southOwn = false;
          if (y + 1 < H) {
            const st = grid[y + 1][x];
            const sIdx = idx + W;
            const sStruct = Boolean(seg && seg[sIdx] === eid);
            const sInd = Boolean(st && st.isIndoors && st.roomId > 0 && rooms && rooms[st.roomId - 1] && rooms[st.roomId - 1].estateId === eid);
            southOwn = sStruct || sInd;
          }
          if (isWallOrDoor && !southOwn) {
            // Track south-facing shuttered window coordinates for warm night glow
            if (Sim.isWallTile(t.type) && y > 0 && x > 0 && x + 1 < W) {
              const leftConn = isWallConnectTile(App.world, x - 1, y);
              const rightConn = isWallConnectTile(App.world, x + 1, y);
              const northInd = grid[y - 1][x].isIndoors || isWallConnectTile(App.world, x, y - 1);
              const adjDoor = Sim.isAnyDoorTile(grid[y][x - 1].type) || Sim.isAnyDoorTile(grid[y][x + 1].type);
              if (leftConn && rightConn && northInd && !adjDoor && ((x & 1) === 1) && _winCount < MAX_FACADE_WINDOWS) {
                _winX[_winCount] = x;
                _winY[_winCount] = y;
                _winEst[_winCount] = eid;
                _winCount++;
              }
            }
            continue;
          }

          _roofTileEstId[idx] = eid;
          roofTileCount++;
        }
      }

      if (roofTileCount === 0) continue;
      let signKind = SIGN_NONE;
      let signX = Math.max(minX, Math.min(maxX, (minX + maxX) >> 1));
      let signY = maxY;
      if (est.isGaol) {
        signKind = SIGN_JAIL;
        if (App.world.gaol && App.world.gaol.doorX >= 0) { signX = App.world.gaol.doorX; signY = App.world.gaol.doorY; }
        else if (est.exitDoorX >= 0) { signX = est.exitDoorX; signY = est.exitDoorY; }
      } else if (est.isTavern) {
        signKind = SIGN_TAVERN;
        if (App.world.tavern && App.world.tavern.doorX >= 0) { signX = App.world.tavern.doorX; signY = App.world.tavern.doorY; }
        else if (est.exitDoorX >= 0) { signX = est.exitDoorX; signY = est.exitDoorY; }
      } else if (est.isGuildhall) {
        signKind = SIGN_GUILD;
        if (App.world.guildhall && App.world.guildhall.doorX >= 0) { signX = App.world.guildhall.doorX; signY = App.world.guildhall.doorY; }
        else if (est.exitDoorX >= 0) { signX = est.exitDoorX; signY = est.exitDoorY; }
      } else if (est.isMootHall) {
        signKind = SIGN_MOOT;
        if (App.world.mootHall && App.world.mootHall.doorX >= 0) { signX = App.world.mootHall.doorX; signY = App.world.mootHall.doorY; }
        else if (est.exitDoorX >= 0) { signX = est.exitDoorX; signY = est.exitDoorY; }
      } else {
        let hasSmithyRm = Boolean(est.isSmithy);
        if (!hasSmithyRm && est.roomIds && rooms) {
          for (let ri = 0; ri < est.roomIds.length; ri++) {
            const rmCheck = rooms[est.roomIds[ri] - 1];
            if (rmCheck && rmCheck.isSmithy) { hasSmithyRm = true; break; }
          }
        }
        if (hasSmithyRm) {
          signKind = SIGN_SMITHY;
          if (est.exitDoorX >= 0) { signX = est.exitDoorX; signY = est.exitDoorY; }
        }
      }

      let rb = _roofBuildings[_roofCount];
      if (!rb) {
        rb = { estateId: 0, palIdx: 0, isCastle: false, minX: 0, maxX: 0, minY: 0, maxY: 0, hearthX: -1, hearthY: -1, hearthLit: false, roofTileCount: 0, signKind: 0, signX: -1, signY: -1, avgDurability: 1.0 };
        _roofBuildings[_roofCount] = rb;
      }
      rb.estateId = eid;
      rb.palIdx = bldgSprites ? bldgSprites.getEstatePaletteIdx(est, eid) : (eid & 3);
      rb.isCastle = Boolean(Sim.Sprites && Sim.Sprites.isCastleEstate && Sim.Sprites.isCastleEstate(est));
      rb.minX = minX;
      rb.maxX = maxX;
      rb.minY = minY;
      rb.maxY = maxY;
      rb.hearthX = hearthX;
      rb.hearthY = hearthY;
      rb.hearthLit = hearthLit;
      rb.roofTileCount = roofTileCount;
      rb.signKind = signKind;
      rb.signX = signX;
      rb.signY = signY;
      rb.avgDurability = durCount > 0 ? (durSum / durCount) : 1.0;
      if (_roofAlphaById[eid] < 0) _roofAlphaById[eid] = 1.0;
      _roofCount++;
    }

    // Register industrial workshops (Smithy, Foundry, Smokehouse, Grain Silo, Storehouse, Municipal Offices)
    const workshops = App.world.industrialWorkshops;
    if (workshops && workshops.length > 0) {
      for (let wi = 0; wi < workshops.length; wi++) {
        const ws = workshops[wi];
        if (!ws || !ws.id) continue;
        const rid = WS_ROOF_BASE + (ws.id | 0);
        if (rid >= 2048) continue;
        const wx0 = Math.max(0, ws.x0 | 0);
        const wy0 = Math.max(0, ws.y0 | 0);
        const wx1 = Math.min(W - 1, wx0 + (ws.w || 3) - 1);
        const wy1 = Math.min(H - 1, wy0 + Math.min(1, (ws.h || 3) - 1));
        if (wx1 < wx0 || wy1 < wy0) continue;
        let wsTiles = 0;
        let wsDurSum = 0;
        let wsDurCount = 0;
        for (let y = wy0; y <= wy1; y++) {
          const rOff = y * W;
          for (let x = wx0; x <= wx1; x++) {
            const wt = grid[y] && grid[y][x];
            if (wt && Sim.isWallTile(wt.type)) {
              const wm = wt.type.maxIntegrity || 100;
              wsDurSum += Math.max(0, Math.min(1, (typeof wt.integrity === 'number' ? wt.integrity : wm) / wm));
              wsDurCount++;
            }
            if (_roofTileEstId[rOff + x] === 0) {
              _roofTileEstId[rOff + x] = rid;
              wsTiles++;
            }
          }
        }
        if (wsTiles === 0) continue;
        const isMetal = ws.kind === 'smithy' || ws.kind === 'foundry';
        const isSmoke = isMetal || ws.kind === 'smokehouse';
        let rb = _roofBuildings[_roofCount];
        if (!rb) {
          rb = { estateId: 0, palIdx: 0, isCastle: false, minX: 0, maxX: 0, minY: 0, maxY: 0, hearthX: -1, hearthY: -1, hearthLit: false, roofTileCount: 0, signKind: 0, signX: -1, signY: -1, avgDurability: 1.0 };
          _roofBuildings[_roofCount] = rb;
        }
        rb.estateId = rid;
        rb.palIdx = isMetal ? 0 : 2;
        rb.isCastle = Boolean(ws.kind === 'storehouse' || ws.kind === 'grain_silo' || ws.kind === 'foundry' || ws.kind === 'barracks');
        rb.minX = wx0;
        rb.maxX = wx1;
        rb.minY = wy0;
        rb.maxY = wy1;
        rb.hearthX = isSmoke ? Math.max(wx0, Math.min(wx1, ws.cx | 0)) : -1;
        rb.hearthY = isSmoke ? wy0 : -1;
        rb.hearthLit = isSmoke;
        rb.roofTileCount = wsTiles;
        rb.signKind = isMetal ? SIGN_SMITHY : SIGN_NONE;
        rb.signX = wx0;
        rb.signY = Math.min(H - 1, wy0 + (ws.h || 3) - 1);
        rb.avgDurability = wsDurCount > 0 ? (wsDurSum / wsDurCount) : 1.0;
        if (_roofAlphaById[rid] < 0) _roofAlphaById[rid] = 1.0;
        _roofCount++;
      }
    }
  }

  function drawPitchedRoofs(S, frameDt, isLampNight, nightWave, snowCover) {
    if (App.spriteBuildings === false || !Sim.Sprites) return;
    const homReady = Boolean(Sim.Sprites.isBuildingsReady && Sim.Sprites.isBuildingsReady());
    const casReady = Boolean(Sim.Sprites.isCastleReady && Sim.Sprites.isCastleReady());
    if (!homReady && !casReady) return;
    if (!_roofTileEstId || _roofCount === 0 || !App.world) return;

    const W = App.world.w;
    const H = App.world.h;
    const grid = App.world.grid;
    const seg = App.world.structureEstateGrid;
    const rooms = App.world.rooms;
    const sp = Sim.Sprites;
    const BT = sp.BLDG_TILES;
    const camZ = App.camera;
    const visMinX = camZ ? Math.floor(camZ.x) - 1 : 0;
    const visMaxX = camZ ? Math.ceil(camZ.x + camZ.w) + 1 : W - 1;
    const visMinY = camZ ? Math.floor(camZ.y) - 1 : 0;
    const visMaxY = camZ ? Math.ceil(camZ.y + camZ.h) + 1 : H - 1;

    // Single linear pass: mark every building footprint occupied by at least one active villager
    _roofOccupiedById.fill(0);
    const npcs = App.npcs;
    if (npcs && grid) {
      for (let ni = 0; ni < npcs.length; ni++) {
        const npc = npcs[ni];
        if (!npc || !npc.alive || npc.isOffMap || npc.inLodging) continue;
        if (!App.world.inBounds(npc.x, npc.y)) continue;
        const nt = grid[npc.y][npc.x];
        if (!nt) continue;
        if (nt.industrialWorkshopId > 0) {
          const wsRid = WS_ROOF_BASE + (nt.industrialWorkshopId | 0);
          if (wsRid < 2048) _roofOccupiedById[wsRid] = 1;
          continue;
        }
        if (nt.isIndoors || Sim.isAnyDoorTile(nt.type)) {
          const nIdx = npc.y * W + npc.x;
          let occEid = _roofTileEstId[nIdx] || (seg ? seg[nIdx] : 0);
          if (occEid === 0 && rooms) {
            if (nt.roomId > 0 && rooms[nt.roomId - 1]) occEid = rooms[nt.roomId - 1].estateId || 0;
            else if (nt.doorRoomId > 0 && rooms[nt.doorRoomId - 1]) occEid = rooms[nt.doorRoomId - 1].estateId || 0;
          }
          if (occEid > 0 && occEid < 2048) _roofOccupiedById[occEid] = 1;
        }
      }
    }

    // O(1) cutaway detection (occupied, hover, selected estate, selected occupant, zoom, or Show Roofs toggle)
    let hoverEid = 0;
    if (App.hoverX >= 0 && App.hoverY >= 0 && App.world.inBounds(App.hoverX, App.hoverY)) {
      const hIdx = App.hoverY * W + App.hoverX;
      hoverEid = _roofTileEstId[hIdx] || (seg ? seg[hIdx] : 0);
      if (hoverEid === 0) {
        const ht = grid[App.hoverY][App.hoverX];
        if (ht && ht.isIndoors && ht.roomId > 0 && rooms && rooms[ht.roomId - 1]) hoverEid = rooms[ht.roomId - 1].estateId || 0;
      }
    }
    const selEid = (App.selectedEstate && App.selectedEstate.id) ? App.selectedEstate.id : (App.selectedEstateId || 0);
    let npcEid = 0;
    const tracked = (App.selectedNpcId > 0 && App.npcs[App.selectedNpcId - 1] && App.npcs[App.selectedNpcId - 1].alive)
      ? App.npcs[App.selectedNpcId - 1]
      : ((App.selectedNpc && App.selectedNpc.alive) ? App.selectedNpc : null);
    if (tracked && App.world.inBounds(tracked.x, tracked.y)) {
      const nIdx = tracked.y * W + tracked.x;
      npcEid = _roofTileEstId[nIdx] || (seg ? seg[nIdx] : 0);
      if (npcEid === 0) {
        const nt = grid[tracked.y][tracked.x];
        if (nt && nt.isIndoors && nt.roomId > 0 && rooms && rooms[nt.roomId - 1]) npcEid = rooms[nt.roomId - 1].estateId || 0;
      }
    }
    const roofsOff = App.showRoofs === false;
    const zoomCut = Boolean(camZ && camZ.zoom >= 2.75);
    const fadeRate = Math.min(1, (frameDt > 0 ? frameDt : 1 / 60) * 9.0);
    const showSnowCap = snowCover > 0.18;
    const burntReady = Boolean(sp.isBurntRuinsReady && sp.isBurntRuinsReady());
    const RRT = sp.RUIN_ROOF_TILES;

    const prevSmooth = ctx.imageSmoothingEnabled;
    if (prevSmooth) ctx.imageSmoothingEnabled = false;
    const prevRoofAlpha = ctx.globalAlpha;
    let visibleRoofs = 0;

    for (let i = 0; i < _roofCount; i++) {
      const rb = _roofBuildings[i];
      const eid = rb.estateId;
      const wantCut = roofsOff || zoomCut || eid === hoverEid || eid === selEid || eid === npcEid || _roofOccupiedById[eid] === 1;
      const target = wantCut ? (roofsOff ? 0.0 : 0.10) : 1.0;
      let cur = _roofAlphaById[eid];
      if (cur < 0) cur = 1.0;
      cur += (target - cur) * fadeRate;
      if (Math.abs(target - cur) < 0.008) cur = target;
      _roofAlphaById[eid] = cur;

      if (cur <= 0.01) continue;
      if (rb.maxX < visMinX || rb.minX > visMaxX || rb.maxY < visMinY || rb.minY > visMaxY) continue;
      visibleRoofs++;

      const avgDur = typeof rb.avgDurability === 'number' ? rb.avgDurability : 1.0;
      const roofRuinChance = (burntReady && avgDur <= 0.70)
        ? (avgDur < 0.35 ? 1.0 : (0.25 + ((0.70 - avgDur) / 0.35) * 0.65))
        : 0.0;

      ctx.globalAlpha = cur < 0.999 ? prevRoofAlpha * cur : prevRoofAlpha;
      const pal = rb.palIdx;
      const useCastleRoof = Boolean(rb.isCastle && casReady);
      const RSET = useCastleRoof ? sp.CASTLE_TILES : BT;
      for (let y = rb.minY; y <= rb.maxY; y++) {
        const rOff = y * W;
        for (let x = rb.minX; x <= rb.maxX; x++) {
          if (_roofTileEstId[rOff + x] !== eid) continue;
          const hasN = y > 0 && _roofTileEstId[rOff - W + x] === eid;
          const hasS = y + 1 < H && _roofTileEstId[rOff + W + x] === eid;
          const hasW = x > 0 && _roofTileEstId[rOff + x - 1] === eid;
          const hasE = x + 1 < W && _roofTileEstId[rOff + x + 1] === eid;

          let rt;
          if (!hasN) rt = RSET.ROOF_RIDGE[(x + y) % 3];
          else if (!hasS) rt = RSET.ROOF_EAVE[(x + y) % 3];
          else if (!hasW) rt = RSET.ROOF_GABLE_L;
          else if (!hasE) rt = RSET.ROOF_GABLE_R;
          else rt = RSET.ROOF_MID[(x + y) % 3];

          const dx = x * S;
          const dy = y * S;
          if (useCastleRoof) sp.drawCastleTile(ctx, rt[0], rt[1], dx, dy, S);
          else sp.drawBldgTile(ctx, pal, rt[0], rt[1], dx, dy, S);

          if (roofRuinChance > 0 && RRT) {
            const rh = ((x * 73856093) ^ (y * 19349663)) >>> 0;
            if (roofRuinChance >= 1.0 || ((rh & 255) / 255) < roofRuinChance) {
              let rrt;
              if (!hasN) rrt = RRT.ROOF_RIDGE[(x + y) % 3];
              else if (!hasS) rrt = RRT.ROOF_EAVE[(x + y) % 3];
              else if (!hasW) rrt = RRT.ROOF_GABLE_L;
              else if (!hasE) rrt = RRT.ROOF_GABLE_R;
              else rrt = RRT.ROOF_MID[(x + y) % 3];
              sp.drawRuinRoofTile(ctx, pal, rrt[0], rrt[1], dx, dy, S);
            }
          }

          if (!hasS) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
            ctx.fillRect(dx, dy + S, S, 3);
          }
          if (showSnowCap && !hasN) {
            ctx.fillStyle = 'rgba(238, 244, 248, 0.72)';
            ctx.fillRect(dx, dy, S, 4);
          }
        }
      }
      if (rb.hearthX >= 0 && cur > 0.25) {
        const ch = BT.CHIMNEY;
        const chY = Math.max(rb.minY, rb.hearthY - 1);
        sp.drawBldgTile(ctx, pal, ch[0], ch[1], rb.hearthX * S, chY * S, S);
      }
    }
    ctx.globalAlpha = prevRoofAlpha;
    _lastVisibleRoofs = visibleRoofs;

    if (prevSmooth) ctx.imageSmoothingEnabled = true;

    // Warm golden night window glow on lit estates' south-facing facades
    if ((isLampNight || nightWave > 0.12) && _winCount > 0) {
      for (let wi = 0; wi < _winCount; wi++) {
        const wx0 = _winX[wi];
        const wy0 = _winY[wi];
        if (wx0 < visMinX || wx0 > visMaxX || wy0 < visMinY || wy0 > visMaxY) continue;
        const eid = _winEst[wi];
        let lit = false;
        for (let bi = 0; bi < _roofCount; bi++) {
          if (_roofBuildings[bi].estateId === eid) { lit = _roofBuildings[bi].hearthLit; break; }
        }
        if (!lit) continue;
        const px = wx0 * S;
        const py = wy0 * S;
        ctx.fillStyle = 'rgba(254, 240, 138, 0.78)';
        ctx.fillRect(px + 5, py + 5, 6, 5);
        pushLight(px + S * 0.5, py + S * 0.65, S * 2.4, 3);
      }
    }
  }

  // Zero-allocation hanging signboards rendered above facade & roof layers for instant civic readability
  function drawCivicSignboards(S) {
    if (_roofCount === 0 || !App.world) return;
    const camZ = App.camera;
    const visMinX = camZ ? Math.floor(camZ.x) - 2 : 0;
    const visMaxX = camZ ? Math.ceil(camZ.x + camZ.w) + 2 : App.world.w - 1;
    const visMinY = camZ ? Math.floor(camZ.y) - 2 : 0;
    const visMaxY = camZ ? Math.ceil(camZ.y + camZ.h) + 2 : App.world.h - 1;

    for (let i = 0; i < _roofCount; i++) {
      const rb = _roofBuildings[i];
      const kind = rb.signKind;
      if (!kind || rb.signX < 0 || rb.signY < 0) continue;
      if (rb.signX < visMinX || rb.signX > visMaxX || rb.signY < visMinY || rb.signY > visMaxY) continue;

      const sx = Math.round((rb.signX + 1) * S - 2);
      const sy = Math.round(rb.signY * S - 3);

      // Wrought-iron wall bracket & hanging chain
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(sx - 1, sy, 13, 2);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(sx + 2, sy + 2, 1, 2);
      ctx.fillRect(sx + 9, sy + 2, 1, 2);

      // Framed wooden plaque (12x12 logical pixels)
      ctx.fillStyle = '#1e120a';
      ctx.fillRect(sx, sy + 3, 12, 11);
      if (kind === SIGN_JAIL) {
        // Iron bars & silver shackle
        ctx.fillStyle = '#334155';
        ctx.fillRect(sx + 1, sy + 4, 10, 9);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(sx + 2, sy + 4, 1.5, 9);
        ctx.fillRect(sx + 5.2, sy + 4, 1.5, 9);
        ctx.fillRect(sx + 8.5, sy + 4, 1.5, 9);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(sx + 1, sy + 8, 10, 1.2);
      } else if (kind === SIGN_TAVERN) {
        // Foaming amber tankard
        ctx.fillStyle = '#5c2d0e';
        ctx.fillRect(sx + 1, sy + 4, 10, 9);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(sx + 3, sy + 7, 5, 5);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(sx + 2, sy + 5, 7, 2.5);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(sx + 8, sy + 8, 2, 3);
      } else if (kind === SIGN_MOOT) {
        // Heraldic crimson & gold scales of justice
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(sx + 1, sy + 4, 10, 9);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(sx + 5.5, sy + 5, 1, 7);
        ctx.fillRect(sx + 2.5, sy + 6, 7, 1);
        ctx.fillRect(sx + 2, sy + 8, 2.5, 1.5);
        ctx.fillRect(sx + 7.5, sy + 8, 2.5, 1.5);
        ctx.fillRect(sx + 4, sy + 11.5, 4, 1);
      } else if (kind === SIGN_SMITHY) {
        // Dark iron anvil & glowing orange ember spark
        ctx.fillStyle = '#292524';
        ctx.fillRect(sx + 1, sy + 4, 10, 9);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(sx + 2, sy + 7, 8, 2);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(sx + 4, sy + 9, 4, 2);
        ctx.fillRect(sx + 3, sy + 11, 6, 1.2);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(sx + 5, sy + 5, 2, 1.6);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(sx + 5.5, sy + 5, 1, 1);
      } else if (kind === SIGN_GUILD) {
        // Heraldic navy & gold Guild Crest with golden trade scales
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(sx + 1, sy + 4, 10, 9);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(sx + 5.5, sy + 5, 1, 7);
        ctx.fillRect(sx + 2.5, sy + 6, 7, 1);
        ctx.fillRect(sx + 2, sy + 7.5, 2.5, 1.5);
        ctx.fillRect(sx + 7.5, sy + 7.5, 2.5, 1.5);
        ctx.fillRect(sx + 3.5, sy + 11.5, 5, 1);
      }
    }
  }

  // Unified zero-allocation O(T + V) Y-sorted pass: villagers walk naturally behind canopies & in front of trunks
  function drawTreesAndVillagersYSorted(S, wx, wy, isZoomedOut, cullMicroDetail) {
    const T = cfg.TILES;
    const windMag = App.world.windSpeed;
    const season = App.world.season || 'Spring';
    const seasonProg = App.world.seasonProgress || 0;
    const snowCover = App.world.snowCover || 0;
    const sg = App.world.snowGrid;
    const W = App.world.w;
    const H = App.world.h;
    const isSpring = season === 'Spring';
    const isAutumn = season === 'Autumn';
    const isWinter = season === 'Winter';
    const pawnOutlineW = isZoomedOut ? 1.0 : 1.15;
    const spritesLib = (App.spriteVillagers !== false && Sim.Sprites) ? Sim.Sprites : null;
    const envTreesLib = (App.spriteEnvironment !== false && Sim.Sprites && Sim.Sprites.isEnvTreesReady && Sim.Sprites.isEnvTreesReady())
      ? Sim.Sprites
      : null;
    const wildlifeLib = (App.spriteEnvironment !== false && Sim.Sprites && Sim.Sprites.isWildlifeReady && Sim.Sprites.isWildlifeReady())
      ? Sim.Sprites
      : null;

    // 1. Collect & in-place insertion-sort visible villagers by renderY (tie-break id)
    let pawnCount = 0;
    for (let i = 0; i < App.npcs.length; i++) {
      const npc = App.npcs[i];
      if (!npc.alive || npc.isOffMap || npc.inLodging) continue;
      _sortedPawns[pawnCount++] = npc;
    }
    for (let i = 1; i < pawnCount; i++) {
      const cur = _sortedPawns[i];
      const curY = Number.isFinite(cur.renderY) ? cur.renderY : cur.ry;
      const curId = cur.id;
      let j = i - 1;
      while (j >= 0) {
        const prev = _sortedPawns[j];
        const prevY = Number.isFinite(prev.renderY) ? prev.renderY : prev.ry;
        if (prevY > curY || (prevY === curY && prev.id > curId)) {
          _sortedPawns[j + 1] = prev;
          j--;
        } else {
          break;
        }
      }
      _sortedPawns[j + 1] = cur;
    }

    // 2. Collect visible trees in ascending y order (already sorted by trunk base y!)
    const camZ = App.camera;
    const padX = envTreesLib ? 2 : 1;
    const padBottom = envTreesLib ? 3 : 1;
    const visMinY = camZ ? Math.max(0, Math.floor(camZ.y) - 1) : 0;
    const visMaxY = camZ ? Math.min(H - 1, Math.ceil(camZ.y + camZ.h) + padBottom) : H - 1;
    const visMinX = camZ ? Math.max(0, Math.floor(camZ.x) - padX) : 0;
    const visMaxX = camZ ? Math.min(W - 1, Math.ceil(camZ.x + camZ.w) + padX) : W - 1;

    let treeCount = 0;
    for (let y = visMinY; y <= visMaxY; y++) {
      const row = App.world.grid[y];
      for (let x = visMinX; x <= visMaxX; x++) {
        const tp = row[x].type;
        if (tp === T.TREE) {
          if (treeCount < MAX_VIS_TREES) {
            _visTreeX[treeCount] = x;
            _visTreeY[treeCount] = y;
            _visTreeKind[treeCount] = 0;
            treeCount++;
          }
        } else if (envTreesLib && tp === T.IRONWOOD_TREE) {
          if (treeCount < MAX_VIS_TREES) {
            _visTreeX[treeCount] = x;
            _visTreeY[treeCount] = y;
            _visTreeKind[treeCount] = 1;
            treeCount++;
          }
        }
      }
    }

    // 2b. Collect & in-place insertion-sort visible wildlife & companion pets by ry
    const vMinX = camZ ? (camZ.x - 2) * S : -S;
    const vMaxX = camZ ? (camZ.x + camZ.w + 2) * S : canvas.width + S;
    const vMinY = camZ ? (camZ.y - 2) * S : -S;
    const vMaxY = camZ ? (camZ.y + camZ.h + 2) * S : canvas.height + S;
    let wildCount = 0;
    const wList = App.world.wildlife;
    if (wList) {
      for (let i = 0; i < wList.length && wildCount < _sortedWildlife.length; i++) {
        const an = wList[i];
        if (!an || !an.active) continue;
        const wcx = (an.rx + 0.5) * S;
        const wcy = (an.ry + 0.5) * S;
        if (wcx < vMinX || wcx > vMaxX || wcy < vMinY || wcy > vMaxY) continue;
        _sortedWildlife[wildCount++] = an;
      }
      for (let i = 1; i < wildCount; i++) {
        const cur = _sortedWildlife[i];
        const curY = cur.ry;
        let j = i - 1;
        while (j >= 0 && _sortedWildlife[j].ry > curY) {
          _sortedWildlife[j + 1] = _sortedWildlife[j];
          j--;
        }
        _sortedWildlife[j + 1] = cur;
      }
    }
    let petCount = 0;
    const pList = App.world.pets;
    if (Array.isArray(pList) && pList.length > 0) {
      for (let i = 0; i < pList.length && petCount < _sortedPets.length; i++) {
        const p = pList[i];
        if (!p || !p.active) continue;
        _sortedPets[petCount++] = p;
      }
      for (let i = 1; i < petCount; i++) {
        const cur = _sortedPets[i];
        const curY = cur.ry;
        let j = i - 1;
        while (j >= 0 && _sortedPets[j].ry > curY) {
          _sortedPets[j + 1] = _sortedPets[j];
          j--;
        }
        _sortedPets[j + 1] = cur;
      }
    }

    // 3. Zero-allocation four-pointer merge sort by base Y (trees, villagers, wildlife, pets)
    const prevSmoothY = ctx.imageSmoothingEnabled;
    if (prevSmoothY) ctx.imageSmoothingEnabled = false;
    let ti = 0;
    let vi = 0;
    let wi = 0;
    let pi = 0;
    while (ti < treeCount || vi < pawnCount || wi < wildCount || pi < petCount) {
      let bestKind = -1;
      let bestY = 1e9;
      if (ti < treeCount) {
        bestKind = 0;
        bestY = _visTreeY[ti] + 0.02;
      }
      if (vi < pawnCount) {
        const npc = _sortedPawns[vi];
        const vY = Number.isFinite(npc.renderY) ? npc.renderY : npc.ry;
        if (vY < bestY) { bestKind = 1; bestY = vY; }
      }
      if (wi < wildCount) {
        const wY = _sortedWildlife[wi].ry;
        if (wY < bestY) { bestKind = 2; bestY = wY; }
      }
      if (pi < petCount) {
        const pY = _sortedPets[pi].ry;
        if (pY < bestY) { bestKind = 3; bestY = pY; }
      }

      if (bestKind === 0) {
        const tx = _visTreeX[ti];
        const ty = _visTreeY[ti];
        const isIronwood = _visTreeKind[ti] === 1;
        // Subtle canopy alpha fade (~0.72) when a villager is directly behind this sprite tree's canopy
        let treeAlpha = 1.0;
        if (envTreesLib && vi > 0) {
          for (let k = vi - 1; k >= 0; k--) {
            const p = _sortedPawns[k];
            const py = Number.isFinite(p.renderY) ? p.renderY : p.ry;
            if (py < ty - 2.65) break;
            const px = Number.isFinite(p.renderX) ? p.renderX : p.rx;
            if (py < ty && Math.abs(px - tx) < 1.35) {
              treeAlpha = 0.72;
              break;
            }
          }
        }
        drawSingleTree(tx, ty, isIronwood, S, wx, wy, cullMicroDetail, season, seasonProg, snowCover, sg, W, windMag, isSpring, isAutumn, isWinter, envTreesLib, treeAlpha);
        ti++;
      } else if (bestKind === 1) {
        drawSingleVillagerPawn(_sortedPawns[vi], S, isZoomedOut, cullMicroDetail, pawnOutlineW, spritesLib);
        vi++;
      } else if (bestKind === 2) {
        drawSingleWildlife(_sortedWildlife[wi], S, cullMicroDetail, wildlifeLib);
        wi++;
      } else {
        drawSingleCompanionPet(_sortedPets[pi], S, cullMicroDetail, wildlifeLib);
        pi++;
      }
    }
    if (prevSmoothY) ctx.imageSmoothingEnabled = true;
  }

  function stepAndDrawParticles(embersOnly, frameDt, enhancedVisuals = true) {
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
        if (!enhancedVisuals) continue;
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

  // Visual Overhaul Pass 2 / Polish: Smooth incremental feathered cloud shadows (zero allocs, no wind-shift teleports)
  function drawDriftingCloudShadows(S, camX, camY, camW, camH, wx, wy, frameDt) {
    if (!_hd2dCloudSprite) return;
    const worldPxW = Math.max(1, (App.world ? App.world.w : 176) * S);
    const worldPxH = Math.max(1, (App.world ? App.world.h : 116) * S);
    const padX = 320;
    const padY = 220;
    const spanW = worldPxW + padX * 2;
    const spanH = worldPxH + padY * 2;

    if (App.simSpeed > 0) {
      const dt60 = Math.min(2.0, Math.max(0.2, (frameDt || (1 / 60)) * 60));
      const magSq = wx * wx + wy * wy;
      let tDirX = 0.85;
      let tDirY = 0.20;
      if (magSq >= 0.04) {
        const inv = 1 / Math.sqrt(magSq);
        tDirX = wx * inv;
        tDirY = wy * inv;
      }
      const ease = 0.015 * dt60;
      _cloudDirX += (tDirX - _cloudDirX) * ease;
      _cloudDirY += (tDirY - _cloudDirY) * ease;
      for (let ci = 0; ci < CLOUD_COUNT; ci++) {
        const speed = 0.26 + ci * 0.06;
        _cloudX[ci] += _cloudDirX * speed * dt60;
        _cloudY[ci] += _cloudDirY * 0.45 * speed * dt60;
        if (_cloudX[ci] > worldPxW + padX) _cloudX[ci] -= spanW;
        else if (_cloudX[ci] < -padX) _cloudX[ci] += spanW;
        if (_cloudY[ci] > worldPxH + padY) _cloudY[ci] -= spanH;
        else if (_cloudY[ci] < -padY) _cloudY[ci] += spanH;
      }
    }

    const vMinX = camX * S - padX;
    const vMaxX = (camX + camW) * S + padX;
    const vMinY = camY * S - padY;
    const vMaxY = (camY + camH) * S + padY;
    const prevAlpha = ctx.globalAlpha;
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 0.24;
    for (let ci = 0; ci < CLOUD_COUNT; ci++) {
      const cx = _cloudX[ci];
      const cy = _cloudY[ci];
      if (cx < vMinX || cx > vMaxX || cy < vMinY || cy > vMaxY) continue;
      const cw = 360 + ci * 76;
      const ch = 224 + ci * 46;
      ctx.drawImage(_hd2dCloudSprite, cx - cw * 0.5, cy - ch * 0.5, cw, ch);
    }
    ctx.imageSmoothingEnabled = prevSmooth;
    ctx.globalAlpha = prevAlpha;
  }

  function drawBuildingCastShadows(S, visMinX, visMaxX, visMinY, visMaxY, sunSh) {
    const estates = App.world && App.world.estates;
    if (!estates || estates.length === 0 || !sunSh || sunSh.alpha <= 0.015) return;
    const dxPx = sunSh.dx * S * 0.55;
    const dyPx = sunSh.dy * S * 0.62;
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = sunSh.alpha;
    ctx.fillStyle = 'rgb(6, 10, 18)';
    for (let i = 0; i < estates.length; i++) {
      const est = estates[i];
      if (!est || est.minX === undefined || est.maxX < est.minX || est.maxY < est.minY) continue;
      if (est.maxX + 2 < visMinX || est.minX - 2 > visMaxX || est.maxY + 2 < visMinY || est.minY - 2 > visMaxY) continue;
      const x0 = est.minX * S;
      const x1 = (est.maxX + 1) * S;
      const y0 = est.minY * S;
      const y1 = (est.maxY + 1) * S;
      // Outer South wall projected shadow quad
      ctx.beginPath();
      ctx.moveTo(x0, y1);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 + dxPx, y1 + dyPx);
      ctx.lineTo(x0 + dxPx, y1 + dyPx);
      ctx.closePath();
      ctx.fill();
      // Outer East (afternoon) or West (morning) wall projected shadow quad
      if (dxPx >= 0.4) {
        ctx.beginPath();
        ctx.moveTo(x1, y0);
        ctx.lineTo(x1 + dxPx, y0 + dyPx);
        ctx.lineTo(x1 + dxPx, y1 + dyPx);
        ctx.lineTo(x1, y1);
        ctx.closePath();
        ctx.fill();
      } else if (dxPx <= -0.4) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + dxPx, y0 + dyPx);
        ctx.lineTo(x0 + dxPx, y1 + dyPx);
        ctx.lineTo(x0, y1);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalAlpha = prevAlpha;
  }

  function drawWaterLightReflections(S, visMinX, visMaxX, visMinY, visMaxY, nightWave, duskWave, isStorm) {
    const world = App.world;
    if (!world || !world.grid || _lightCount <= 0) return;
    const T = cfg.TILES;
    const W = world.w;
    const H = world.h;
    const curFrame = App.frameCounter || 0;
    const baseVis = Math.max(0.28, Math.min(1.0, nightWave * 1.15 + duskWave * 0.7 + (isStorm ? 0.35 : 0)));
    const prevAlpha = ctx.globalAlpha;
    for (let i = 0; i < _lightCount; i++) {
      const kind = _lightKind[i];
      if (kind === 3 || kind === 6) continue;
      const ltx = (_lightX[i] / S) | 0;
      const lty = (_lightY[i] / S) | 0;
      const tx0 = Math.max(visMinX, Math.max(0, ltx - 2));
      const tx1 = Math.min(visMaxX, Math.min(W - 1, ltx + 2));
      const ty0 = Math.max(visMinY, Math.max(0, lty));
      const ty1 = Math.min(visMaxY, Math.min(H - 1, lty + 3));
      for (let ty = ty0; ty <= ty1; ty++) {
        const row = world.grid[ty];
        for (let tx = tx0; tx <= tx1; tx++) {
          if (row[tx].type !== T.WATER) continue;
          const d = Math.abs(tx - ltx) + Math.abs(ty - lty);
          const alpha = baseVis * Math.max(0.08, 0.34 - d * 0.06);
          const wob = Math.sin(curFrame * 0.14 + ty * 1.9 + tx * 0.7) * 2.2;
          const px = tx * S;
          const py = ty * S;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = kind === 2 ? '#f97316' : (kind === 7 ? '#f472b6' : '#fbbf24');
          ctx.fillRect(px + 3 + wob, py + 4, 8, 1.5);
          ctx.fillStyle = kind === 2 ? '#fb923c' : '#fde047';
          ctx.fillRect(px + 5 - wob * 0.65, py + 9, 6, 1.2);
          ctx.globalAlpha = alpha * 0.65;
          ctx.fillRect(px + 4 + wob * 0.45, py + 13, 5, 1);
        }
      }
    }
    ctx.globalAlpha = prevAlpha;
  }

  function stepHd2dAtmosParticles(frameDt, camX, camY, camW, camH, S, nightWave, duskWave, isStorm, isWinter, wx, wy) {
    const dt60 = Math.min(2.5, Math.max(0.2, (frameDt || (1 / 60)) * 60));
    const vMinX = camX * S - 12;
    const vMaxX = (camX + camW) * S + 12;
    const vMinY = camY * S - 12;
    const vMaxY = (camY + camH) * S + 12;
    const curFrame = App.frameCounter || 0;
    let dustCount = 0;
    let fireflyCount = 0;
    let emberCount = 0;

    for (let i = 0; i < MAX_ATMOS; i++) {
      const k = _atKind[i];
      if (k === 0) continue;
      _atAge[i] += dt60;
      if (_atAge[i] >= _atMaxAge[i]) { _atKind[i] = 0; continue; }
      _atX[i] += _atVx[i] * dt60;
      _atY[i] += _atVy[i] * dt60;
      if (k === 1) {
        _atY[i] += Math.sin(_atAge[i] * 0.045 + _atPhase[i]) * 0.08 * dt60;
        dustCount++;
      } else if (k === 2) {
        _atX[i] += Math.sin(_atAge[i] * 0.06 + _atPhase[i]) * 0.14 * dt60;
        _atY[i] += Math.cos(_atAge[i] * 0.05 + _atPhase[i]) * 0.10 * dt60;
        fireflyCount++;
      } else if (k === 3) {
        _atX[i] += Math.sin(_atAge[i] * 0.12 + _atPhase[i]) * 0.08 * dt60;
        emberCount++;
      }
      if (_atX[i] < vMinX || _atX[i] > vMaxX || _atY[i] < vMinY || _atY[i] > vMaxY) {
        _atKind[i] = 0;
      }
    }

    // 1. Slow golden dust motes during clear daylight
    if (nightWave < 0.22 && !isStorm && dustCount < 22) {
      const sx = camX * S + detRand01(curFrame * 19 + dustCount, 101) * (camW * S);
      const sy = camY * S + detRand01(curFrame * 23 + dustCount, 211) * (camH * S);
      const vx = (Math.abs(wx) > 0.1 ? wx : 0.4) * 0.12 + (detRand01(curFrame, 307) - 0.5) * 0.08;
      spawnAtmosParticle(1, sx, sy, vx, -0.02, 160 + detRand01(curFrame, 409) * 140, detRand01(curFrame, 503) * 6.28, 1.3 + detRand01(curFrame, 601) * 0.8);
    }

    // 2. Soft blinking fireflies drifting near river tiles at dusk/night
    const world = App.world;
    if ((nightWave > 0.18 || duskWave > 0.25) && !isStorm && !isWinter && fireflyCount < 18 && world && world.grid) {
      const T = cfg.TILES;
      const W = world.w;
      const H = world.h;
      const spanX = Math.max(1, Math.floor(camW));
      const spanY = Math.max(1, Math.floor(camH));
      for (let p = 0; p < 4; p++) {
        const tx = Math.max(0, Math.min(W - 1, Math.floor(camX + detRand01(curFrame * 13 + p * 7, 701) * spanX)));
        const ty = Math.max(0, Math.min(H - 1, Math.floor(camY + detRand01(curFrame * 17 + p * 11, 809) * spanY)));
        const nearWater = world.grid[ty][tx].type === T.WATER ||
          (ty > 0 && world.grid[ty - 1][tx].type === T.WATER) ||
          (ty + 1 < H && world.grid[ty + 1][tx].type === T.WATER) ||
          (tx > 0 && world.grid[ty][tx - 1].type === T.WATER) ||
          (tx + 1 < W && world.grid[ty][tx + 1].type === T.WATER);
        if (nearWater) {
          spawnAtmosParticle(2, (tx + 0.5) * S, (ty + 0.4) * S, (detRand01(curFrame + p, 907) - 0.5) * 0.12, (detRand01(curFrame + p, 941) - 0.5) * 0.08, 180 + detRand01(curFrame + p, 977) * 160, detRand01(curFrame + p, 991) * 6.28, 1.5);
          break;
        }
      }
    }

    // 3. Subtle rising hearth chimney embers/smoke specks above lit hearths
    if (emberCount < 16 && _lightCount > 0 && (curFrame & 3) === 0) {
      const start = curFrame % _lightCount;
      for (let s = 0; s < _lightCount; s++) {
        const idx = (start + s) % _lightCount;
        if (_lightKind[idx] !== 1) continue;
        spawnAtmosParticle(
          3,
          _lightX[idx] + (detRand01(curFrame, idx * 17 + 3) - 0.5) * 5,
          _lightY[idx] - 3,
          wx * 0.16 + (detRand01(curFrame, idx * 29 + 5) - 0.5) * 0.06,
          -0.26 - detRand01(curFrame, idx * 31 + 7) * 0.12,
          55 + detRand01(curFrame, idx * 37) * 45,
          detRand01(curFrame, idx * 41) * 6.28,
          1.3
        );
        break;
      }
    }
  }

  function drawHd2dAtmosParticles(glowPassOnly) {
    const prevAlpha = ctx.globalAlpha;
    for (let i = 0; i < MAX_ATMOS; i++) {
      const k = _atKind[i];
      if (k === 0) continue;
      const t = _atAge[i] / _atMaxAge[i];
      const fade = Math.min(1, t * 4) * Math.min(1, (1 - t) * 4);
      const x = _atX[i];
      const y = _atY[i];
      const sz = _atSize[i];
      if (!glowPassOnly) {
        if (k === 3 && t > 0.35) {
          ctx.globalAlpha = fade * 0.24;
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(x, y, sz + 0.8, sz + 0.8);
        }
      } else {
        if (k === 1) {
          ctx.globalAlpha = fade * (0.28 + 0.18 * Math.sin(_atAge[i] * 0.09 + _atPhase[i]));
          ctx.fillStyle = '#fde68a';
          ctx.fillRect(x, y, sz, sz);
        } else if (k === 2) {
          const blink = 0.5 + 0.5 * Math.sin(_atAge[i] * 0.12 + _atPhase[i]);
          ctx.globalAlpha = fade * blink * 0.28;
          ctx.fillStyle = '#bef264';
          ctx.fillRect(x - 1.5, y - 1.5, 4, 4);
          ctx.globalAlpha = fade * blink * 0.88;
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(x, y, sz, sz);
        } else if (k === 3 && t <= 0.65) {
          ctx.globalAlpha = fade * 0.72;
          ctx.fillStyle = t < 0.25 ? '#fde047' : '#fb923c';
          ctx.fillRect(x, y, sz, sz);
        }
      }
    }
    ctx.globalAlpha = prevAlpha;
  }

  function drawHd2dLighting(nightWave, duskWave, camX, camY, camW, camH, S, hrNow, isStorm) {
    ensureHd2dBuffers();
    const targetC = _lowLightCanvas || lightCanvas;
    const targetCtx = _lowLightCtx || lightCtx;
    if (!targetC || !targetCtx) return;

    const lowW = targetC.width;
    const lowH = targetC.height;
    const viewPxW = Math.max(1, camW * S);
    const viewPxH = Math.max(1, camH * S);
    const sxScale = lowW / viewPxW;
    const syScale = lowH / viewPxH;
    const lOffX = camX * S;
    const lOffY = camY * S;

    // 1. Quarter-res colored ambient multiply buffer
    const rgb = computeHd2dAmbientRGB(hrNow, App.world.weather, _ambRgb);
    const ambKey = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
    if (ambKey !== _lastAmbKey) {
      _lastAmbKey = ambKey;
      _lastAmbFill = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    }
    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.globalAlpha = 1.0;
    targetCtx.fillStyle = _lastAmbFill;
    targetCtx.fillRect(0, 0, lowW, lowH);

    // 2. Punch warm light sources onto the lighting buffer
    const punchSprite = _hd2dLightPunchSprite || cutoutGlowSprite;
    const punchStrength = Math.max(0.28, Math.min(1.0, nightWave * 1.1 + duskWave * 0.65 + (isStorm ? 0.55 : 0.0)));
    if (_lightCount > 0 && punchSprite) {
      targetCtx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < _lightCount; i++) {
        const lx = (_lightX[i] - lOffX) * sxScale;
        const ly = (_lightY[i] - lOffY) * syScale;
        const lr = _lightR[i] * sxScale;
        const kind = _lightKind[i];
        let kA = 0.85;
        if (kind === 2) kA = 1.0;
        else if (kind === 0 || kind === 1) kA = 0.92;
        else if (kind === 5 || kind === 4) kA = 0.90;
        else if (kind === 7) kA = 0.86;
        else if (kind === 3) kA = 0.68;
        else if (kind === 6) kA = 0.55;
        targetCtx.globalAlpha = kA * punchStrength;
        targetCtx.drawImage(punchSprite, lx - lr, ly - lr, lr * 2, lr * 2);
      }
      targetCtx.globalAlpha = 1.0;
      targetCtx.globalCompositeOperation = 'source-over';
    }

    // 3. Composite multiply lighting buffer over main canvas
    const prevComp = ctx.globalCompositeOperation;
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(targetC, lOffX, lOffY, viewPxW, viewPxH);
    ctx.imageSmoothingEnabled = prevSmooth;

    // 4. Golden Hour / Dawn soft-feathered diagonal light shafts (pre-baked sprite, zero per-frame gradients!)
    if (duskWave > 0.06 && !isStorm && _hd2dSunbeamSprite) {
      const isDawn = hrNow < 12;
      const angle = isDawn ? -0.36 : 0.36;
      const beamH = Math.hypot(viewPxW, viewPxH) * 1.15;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = duskWave * 0.095;
      for (let bi = 0; bi < 4; bi++) {
        const bx = lOffX + viewPxW * (0.14 + bi * 0.23);
        const bw = viewPxW * (bi === 1 ? 0.16 : 0.12);
        ctx.save();
        ctx.translate(bx, lOffY + viewPxH * 0.5);
        ctx.rotate(angle);
        ctx.drawImage(_hd2dSunbeamSprite, -bw * 0.5, -beamH * 0.5, bw, beamH);
        ctx.restore();
      }
    }

    // 5. Low-alpha additive bloom pass over hearths, lanterns, braziers, torches & stained-glass windows
    if (_lightCount > 0) {
      const bloomSprite = _hd2dBloomSprite || warmGlowSprite;
      const stainedSprite = _hd2dStainedGlowSprite || bloomSprite;
      const bloomEnv = Math.max(0.35, Math.min(1.0, nightWave * 1.15 + duskWave * 0.7 + (isStorm ? 0.65 : 0)));
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < _lightCount; i++) {
        const kind = _lightKind[i];
        if (kind === 3 || kind === 6) continue;
        const lx = _lightX[i];
        const ly = _lightY[i];
        const lr = _lightR[i] * 0.85;
        const fPulse = 0.92 + 0.08 * Math.sin((App.frameCounter || 0) * 0.16 + lx * 0.05 + ly * 0.07);
        if (kind === 2) {
          ctx.globalAlpha = 0.25 * bloomEnv * fPulse;
          ctx.drawImage(wildfireGlowSprite || bloomSprite, lx - lr, ly - lr, lr * 2, lr * 2);
        } else if (kind === 7) {
          ctx.globalAlpha = 0.24 * bloomEnv * fPulse;
          ctx.drawImage(stainedSprite, lx - lr * 0.9, ly - lr * 0.9, lr * 1.8, lr * 1.8);
        } else {
          ctx.globalAlpha = 0.21 * bloomEnv * fPulse;
          ctx.drawImage(bloomSprite, lx - lr, ly - lr, lr * 2, lr * 2);
        }
      }
    }

    ctx.globalAlpha = 1.0;
    ctx.globalCompositeOperation = prevComp || 'source-over';
  }

  function drawDynamicLighting(nightWave, duskWave, camX, camY, camW, camH, S) {
    const amberGlow = amberLanternGlowSprite || warmGlowSprite;
    const torchGlow = goldenTorchGlowSprite || warmGlowSprite;
    const isStorm = App.world.weather === 'Rain' || App.world.weather === 'Snow';

    // 1. Warm flickering additive radiance around hearths, forges, campfires, lamps & doorways
    if (_lightCount > 0) {
      const prevComp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < _lightCount; i++) {
        const lx = _lightX[i];
        const ly = _lightY[i];
        const lr = _lightR[i];
        const kind = _lightKind[i];
        const fPulse = 0.92 + 0.08 * Math.sin((App.frameCounter || 0) * 0.16 + lx * 0.05 + ly * 0.07);
        if (kind === 2) {
          ctx.globalAlpha = 0.92 * fPulse;
          ctx.drawImage(wildfireGlowSprite, lx - lr, ly - lr, lr * 2, lr * 2);
        } else if (kind === 0 || kind === 1) {
          ctx.globalAlpha = 0.85 * fPulse;
          ctx.drawImage(warmGlowSprite, lx - lr * 0.85, ly - lr * 0.85, lr * 1.7, lr * 1.7);
        } else if (kind === 5) {
          ctx.globalAlpha = 0.82 * fPulse;
          ctx.drawImage(torchGlow, lx - lr * 0.88, ly - lr * 0.88, lr * 1.76, lr * 1.76);
        } else if (kind === 4) {
          ctx.globalAlpha = 0.85 * fPulse;
          ctx.drawImage(amberGlow, lx - lr * 0.90, ly - lr * 0.90, lr * 1.80, lr * 1.80);
        } else if (kind === 6) {
          ctx.globalAlpha = 0.65 * fPulse;
          ctx.drawImage(amberGlow, lx - lr * 0.85, ly - lr * 0.85, lr * 1.70, lr * 1.70);
        } else if (kind === 3 && (nightWave > 0.08 || duskWave > 0.05 || isStorm)) {
          ctx.globalAlpha = (isStorm ? 0.52 : 0.42) * fPulse;
          ctx.drawImage(warmGlowSprite, lx - lr * 0.78, ly - lr * 0.78, lr * 1.56, lr * 1.56);
        }
      }
      ctx.globalAlpha = 1.0;
      ctx.globalCompositeOperation = prevComp || 'source-over';
    }

    // 2. Compute time-of-day ambient wash (deep cool indigo at night, amber-rose at dusk/dawn)
    let darkAlpha = nightWave * 0.76;
    if (isStorm) {
      darkAlpha = Math.min(0.80, Math.max(App.world.weather === 'Snow' ? 0.16 : 0.22, darkAlpha + 0.14));
    }
    const showDuskTint = duskWave > 0.03 && nightWave < 0.55;
    if (darkAlpha < 0.025 && !showDuskTint) return;

    // 3. Render ambient darkness + smooth cutouts on the 1/4-res offscreen lighting canvas
    const targetC = _lowLightCanvas || lightCanvas;
    const targetCtx = _lowLightCtx || lightCtx;
    const lowW = targetC.width;
    const lowH = targetC.height;
    const viewPxW = Math.max(1, camW * S);
    const viewPxH = Math.max(1, camH * S);
    const sxScale = lowW / viewPxW;
    const syScale = lowH / viewPxH;
    const lOffX = camX * S;
    const lOffY = camY * S;

    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.clearRect(0, 0, lowW, lowH);
    if (darkAlpha >= 0.025) {
      targetCtx.globalAlpha = darkAlpha;
      targetCtx.fillStyle = App.world.weather === 'Snow'
        ? '#0e1a2e'
        : (App.world.weather === 'Rain' ? '#0b162a' : '#081126');
      targetCtx.fillRect(0, 0, lowW, lowH);
    }
    if (showDuskTint) {
      const isDawn = (App.world.hour || 12) < 12;
      targetCtx.globalAlpha = duskWave * (isDawn ? 0.13 : 0.16);
      targetCtx.fillStyle = isDawn ? '#d6885e' : '#c46640';
      targetCtx.fillRect(0, 0, lowW, lowH);
    }
    targetCtx.globalAlpha = 1.0;

    targetCtx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < _lightCount; i++) {
      const lx = (_lightX[i] - lOffX) * sxScale;
      const ly = (_lightY[i] - lOffY) * syScale;
      const lr = _lightR[i] * sxScale;
      const kind = _lightKind[i];
      let cutAlpha = 0.98;
      if (kind === 3) cutAlpha = 0.72; // Warm doorway spill shines cleanly beyond thresholds
      else if (kind === 1) cutAlpha = 0.92;
      else if (kind === 4) cutAlpha = 0.88;
      else if (kind === 5) cutAlpha = 0.95;
      else if (kind === 6) cutAlpha = 0.56;
      targetCtx.globalAlpha = cutAlpha;
      targetCtx.drawImage(cutoutGlowSprite, lx - lr, ly - lr, lr * 2, lr * 2);
    }
    targetCtx.globalAlpha = 1.0;
    targetCtx.globalCompositeOperation = 'source-over';

    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(targetC, lOffX, lOffY, viewPxW, viewPxH);
    ctx.imageSmoothingEnabled = prevSmooth;
  }

  function drawBubbles(S, cullMicroDetail) {
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';

    const borderColors = {
      thought: '#475569',
      danger:  '#ef4444',
      eureka:  '#f59e0b',
      social:  '#38bdf8'
    };

    const maxAmbient = cullMicroDetail ? 2 : 3;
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
        if (ambientCount > maxAmbient) continue;
      }

      if (!b.boxW) {
        const safeText = Sim.sanitizeSpeechText ? Sim.sanitizeSpeechText(b.text, 78) : (typeof b.text === 'string' ? b.text : '');
        if (!safeText) {
          npc.bubble = null;
          continue;
        }
        b.text = safeText;
      }

      const label = `${npc.name}: ${b.text}`;
      const padX = 7;
      if (!b.boxW) {
        b.boxW = ctx.measureText(label).width + padX * 2;
      }

      const alpha = Math.min(1, b.frames / 30);
      const bxRx = Number.isFinite(npc.renderX) ? npc.renderX : npc.rx;
      const bxRy = Number.isFinite(npc.renderY) ? npc.renderY : npc.ry;
      const cx = bxRx * S + S / 2;
      const cy = bxRy * S;
      const camZ = App.camera;
      const vMinX = camZ ? camZ.x * S : 0;
      const vMaxX = camZ ? (camZ.x + camZ.w) * S : canvas.width;
      const vMinY = camZ ? camZ.y * S : 0;
      const maxBoxW = Math.max(80, (vMaxX - vMinX) - 12);
      const boxW = Math.min(b.boxW, maxBoxW);
      const boxH = 20;

      const hasNameplate = (npc.id === App.selectedNpcId) || (App.world && App.world.isPinned && App.world.isPinned(npc.id));
      const spriteHeadPad = (App.spriteVillagers !== false && Sim.Sprites) ? 5 : 0;
      const bx = Math.max(vMinX + 4, Math.min(vMaxX - boxW - 4, cx - boxW / 2));
      const by = Math.max(vMinY + 4, cy - boxH - (hasNameplate ? 25 : 7) - spriteHeadPad);

      ctx.globalAlpha = alpha * 0.94;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = borderColors[b.tone] || borderColors.thought;
      ctx.lineWidth = b.priority ? 1.5 : 1;
      drawRoundedRect(bx, by, boxW, boxH, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = b.tone === 'danger' ? '#fecaca' : (b.tone === 'eureka' ? '#fde68a' : '#f1f5f9');
      if (b.boxW > maxBoxW) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bx + 2, by, boxW - 4, boxH);
        ctx.clip();
        ctx.fillText(label, bx + padX, by + boxH / 2);
        ctx.restore();
      } else {
        ctx.fillText(label, bx + padX, by + boxH / 2);
      }
      ctx.globalAlpha = 1.0;
    }
  }

    function perfAudit() {
      const spStats = (Sim.Sprites && Sim.Sprites.getPerfSpriteStats) ? Sim.Sprites.getPerfSpriteStats() : null;
      const avgBakeMs = _terrainBakeCount > 0 ? Math.round((_totalTerrainBakeMs / _terrainBakeCount) * 100) / 100 : 0;
      const avgDrawMs = Math.round(_avgDrawMs * 100) / 100;
      return {
        tintCache: spStats ? spStats.tintCache : { size: 0, cap: 64, created: 0, hits: 0, misses: 0, evicted: 0, skippedNotReady: 0 },
        bushCache: spStats ? spStats.bushCache : { groundedCount: 0, hasAutumn: false },
        terrainBakes: {
          count: _terrainBakeCount,
          partialBakes: _partialTerrainBakeCount,
          fullBakes: _fullTerrainBakeCount,
          stripBakes: _stripBakeCount,
          stripBakeActive: _stripBakeActive,
          lastFullBakeReason: _lastFullBakeReason,
          lastBakeTiles: _lastTerrainBakeTiles,
          lastBakeMs: Math.round(_lastTerrainBakeDurationMs * 100) / 100,
          avgBakeMs,
          turfBaseBakes: _hd2dTurfBaseBakes,
          turfBaseSeason: _hd2dTurfBaseSeason
        },
        sprites: spStats ? spStats.sprites : { villagerLoaded: 0, villagerRequested: 0, envLoaded: 0, bldgLoaded: 0, castleLoaded: 0 },
        frame: {
          avgDrawMs,
          estMaxFps: avgDrawMs > 0.01 ? Math.round(1000 / avgDrawMs) : 999,
          visibleRoofs: _lastVisibleRoofs,
          activeLights: _lightCount
        },
        sim: {
          avgPhysicsMs: (App.world && App.world._avgStepPhysicsMs) ? Math.round(App.world._avgStepPhysicsMs * 1000) / 1000 : 0,
          lastPhysicsMs: (App.world && App.world._lastStepPhysicsMs) ? Math.round(App.world._lastStepPhysicsMs * 1000) / 1000 : 0
        }
      };
    }

    Sim.perfAudit = perfAudit;

    Sim.Renderer = Object.assign({
      perfAudit,
      _hd2dTurfBaseCanvas,
      blitCachedHd2dSmoothTurf,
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
      isRoadMaturedToCobble,
      getEstateInteriorTier,
      getRoomRugStyle,
      findRoomNorthWallDecorTile,
      drawNorthWallSconceOrShelf,
      drawCallingNorthWallDecor,
      drawTier3PatternedCarpet,
      drawBearskinPelt,
      isOldStoneWallTile,
      computeHd2dAmbientRGB,
      computeSunShadowVec,
      ensureHd2dBuffers,
      stepHd2dAtmosParticles,
      drawHd2dAtmosParticles,
      drawWaterLightReflections,
      valueNoise2D,
      sampleTurfShadeIndex,
      getWaterLandBitmask,
      drawHd2dTurfNoise,
      drawHd2dShorelineBevel,
      drawHd2dRoadGrassOverhang,
      getTreeVisualTransform,
      bakeHd2dSmoothTurfLayer,
      _hd2dSunbeamSprite,
      _hd2dCloudSprite,
      _cloudMeta: { x: _cloudX, y: _cloudY, count: CLOUD_COUNT },
      getTerrainBakeCount: () => _terrainBakeCount,
      _hd2dAtmosMeta: { maxSlots: MAX_ATMOS, kind: _atKind, x: _atX, y: _atY },
      _rugPalette: { outer: BEDCHAMBER_RUG_OUTER, inner: BEDCHAMBER_RUG_INNER, trim: BEDCHAMBER_RUG_TRIM },
      drawRoundedRect,
      isHorizontalBridgeTile,
      bakeTerrainCache,
      markTerrainDirtyRect: (x0, y0, x1, y1, soft, pad) => (App.world && App.world.markTerrainDirtyRect) ? App.world.markTerrainDirtyRect(x0, y0, x1, y1, soft, pad) : undefined,
      draw
    }, sprites, overlays);
    Sim.Renderer._state = state;
    Object.assign(App, Sim.Renderer);
    return Sim.Renderer;
  };
})();
