// src/main.js — Sim.App Shared State, Procedural Sprite/Snow Atlases, Input Controls & Master Loop
window.Sim = window.Sim || {};

(() => {
  const cfg = Sim.CONFIG;
  const VIEW_W = cfg.VIEW_W || 112;
  const VIEW_H = cfg.VIEW_H || 68;
  const canvas = document.getElementById('sim-canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_W * cfg.TILE_SIZE;
  canvas.height = VIEW_H * cfg.TILE_SIZE;
  canvas.style.setProperty('--grid-w', String(VIEW_W));
  canvas.style.setProperty('--grid-h', String(VIEW_H));

  const verEl = document.getElementById('ui-version');
  if (verEl) verEl.textContent = Sim.BUILD_VERSION || 'OLD-CACHE!';

  const BASE_TICKS_PER_FRAME = 1 / 18;
  const DEFAULT_SPEED_KEY = 'illmanor_default_speed_v1';
  const VALID_DEFAULT_SPEEDS = [0.5, 1, 2, 3];

  function getDefaultSimSpeed() {
    try {
      const raw = (typeof localStorage !== 'undefined' && localStorage) ? Number(localStorage.getItem(DEFAULT_SPEED_KEY)) : 1;
      if (VALID_DEFAULT_SPEEDS.includes(raw)) return raw;
    } catch (_) {}
    return 1;
  }

  function setDefaultSimSpeed(val) {
    const n = Number(val);
    const chosen = VALID_DEFAULT_SPEEDS.includes(n) ? n : 1;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(DEFAULT_SPEED_KEY, String(chosen));
      }
    } catch (_) {}
    return chosen;
  }

  const logEl = document.getElementById('event-log');
  const inspectorEl = document.getElementById('inspector-content');
  const rosterEl = document.getElementById('roster-content');
  const rosterListEl = document.getElementById('roster-list');
  const rosterCountEl = document.getElementById('ui-roster-count');
  const rosterSearchEl = document.getElementById('roster-search');
  const rosterPinSummaryEl = document.getElementById('roster-pin-summary');
  const statsEl = document.getElementById('stats-content');
  const tileTooltipEl = document.getElementById('tile-hover-tooltip');

  // --- v1.0.4: LIVE VILLAGER ROSTER STATE, 5-SLOT PIN PALETTE & ZERO-GC DEATH MARKERS ---
  const PIN_PALETTE = ['#38bdf8', '#c084fc', '#34d399', '#fb7185', '#facc15'];
  const _suspectScratch = new Uint8Array(512);

  const MAX_DEATH_MARKERS = 8;
  const deathMarkers = new Array(MAX_DEATH_MARKERS);
  for (let i = 0; i < MAX_DEATH_MARKERS; i++) {
    deathMarkers[i] = {
      active: false,
      npcId: 0,
      gx: 0,
      gy: 0,
      label: '',
      boxW: 0,
      startMs: 0,
      durationMs: 3500
    };
  }

  // --- v1.0.3: CHRONICLE CATEGORY FILTERS (Persisted in localStorage) & ZERO-GC PING POOL ---
  const CHRONICLE_FILTER_KEY = 'sim_chronicle_filters';
  const LEGEND_COLLAPSED_KEY = 'emergent_sim_legend_collapsed';
  const PING_COLORS = {
    crime:    '#ef4444',
    drama:    '#a855f7',
    life:     '#10b981',
    season:   '#f59e0b',
    build:    '#38bdf8',
    blockers: '#f97316'
  };
  const chronicleFilters = {
    crime:    true,
    drama:    true,
    life:     true,
    season:   true,
    build:    true,
    blockers: false // OFF by default in story feed; toggle via Blockers chip or All!
  };

  // Pre-allocated 8-slot spatial Click-to-Ping pool (2.5s wall-clock animation — works even when Paused!)
  const MAX_PINGS = 8;
  const pings = new Array(MAX_PINGS);
  for (let i = 0; i < MAX_PINGS; i++) {
    pings[i] = { active: false, gx: 0, gy: 0, color: '#ef4444', startMs: 0, durationMs: 2500 };
  }
  // Pre-allocated 8-slot Eureka awakening pulse ring pool (3.2s wall-clock emerald & white burst!)
  const MAX_EUREKA_RINGS = 8;
  const eurekaRings = new Array(MAX_EUREKA_RINGS);
  for (let i = 0; i < MAX_EUREKA_RINGS; i++) {
    eurekaRings[i] = { active: false, gx: 0, gy: 0, npcId: 0, startMs: 0, durationMs: 3200 };
  }

  // --- DETERMINISTIC COORDINATE HASH (Zero-GC procedural texture variation) ---
  function tileHash(x, y) {
    return (((x * 73856093) ^ (y * 19349663)) >>> 0);
  }

  // --- PRE-BAKED OFFSCREEN PROCEDURAL TILE ATLAS & LIGHTING BUFFERS ---
  const S0 = cfg.TILE_SIZE;
  const ATLAS_ROW = {
    GRASS: 0,
    DIRT: 1,
    ASH: 2,
    INDOOR_PLANKS: 3,
    INDOOR_STONE: 4,
    WATER: 5,
    STONE_WALL: 6,
    WOOD_WALL: 7,
    PROPS: 8,
    SNOW_MID: 9,
    SNOW_DEEP: 10,
    HARDWOOD_WALL: 11,
    ASHLAR_WALL: 12
  };
  const PROP_COL = {
    BOULDER_A: 0,
    BOULDER_B: 1,
    BUSH_A: 2,
    BUSH_B: 3,
    MEMORIAL: 4,
    CRATE: 5,
    GRANARY: 6,
    HEARTH: 7,
    DOOR_H: 8,
    DOOR_V: 9,
    WOOD_BRIDGE: 10,
    STONE_BRIDGE: 11,
    RACK: 12,
    BUSH_DORMANT: 13,
    BUSH_DORMANT_SNOW: 14,
    BED_H: 15,
    BED_V: 16,
    TORCH_POST: 17,
    STONE_BRAZIER: 18,
    WOOD_BRIDGE_H: 19,
    STONE_BRIDGE_H: 20
  };

  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = S0 * 22;
  atlasCanvas.height = S0 * 13;
  const actx = atlasCanvas.getContext('2d');

  // v1.0.2: Pre-computed 16-Step Snow Palette LUT (zero rgb()/hex string concatenation inside draw()!)
  const SNOW_LUT_BASE = new Array(16);
  const SNOW_LUT_HI = new Array(16);
  const SNOW_LUT_SHAD = new Array(16);

  // Offscreen 16-step Snow Ground Atlas (8 deterministic variants x 16 quantized snow levels)
  const snowAtlasCanvas = document.createElement('canvas');
  snowAtlasCanvas.width = S0 * 8;
  snowAtlasCanvas.height = S0 * 16;
  const sactx = snowAtlasCanvas.getContext('2d');

  // Pre-baked Bare Winter Hardwood Branch Sprites (4 variants x 4 snow tiers, 24x24px — eliminates 750 ctx.stroke() calls/frame!)
  const W_TREE_CELL = 24;
  const winterTreeCanvas = document.createElement('canvas');
  winterTreeCanvas.width = W_TREE_CELL * 4;
  winterTreeCanvas.height = W_TREE_CELL * 4;
  const wtctx = winterTreeCanvas.getContext('2d');

  // Offscreen Static Terrain + Snowpack Cache (full pre-generated Frontier grid, re-baked only on terrainDirty or 20 sim ticks)
  const terrainCacheCanvas = document.createElement('canvas');
  terrainCacheCanvas.width = cfg.GRID_W * cfg.TILE_SIZE;
  terrainCacheCanvas.height = cfg.GRID_H * cfg.TILE_SIZE;
  const tctx = terrainCacheCanvas.getContext('2d');


  const AUTUMN_LEAF_COLORS = ['#9a6b24', '#8c421e', '#7c2d12', '#5c1d1d'];

  // Dynamic offscreen darkness & storm lighting layer + pre-baked radial glow sprites (zero createRadialGradient per frame!)
  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = canvas.width;
  lightCanvas.height = canvas.height;
  const lightCtx = lightCanvas.getContext('2d');

  function bakeRadialSprite(size, stops) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const gctx = c.getContext('2d');
    const half = size * 0.5;
    const grad = gctx.createRadialGradient(half, half, 1, half, half, half);
    for (let i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i][0], stops[i][1]);
    }
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, size, size);
    return c;
  }

  const cutoutGlowSprite = bakeRadialSprite(128, [
    [0.0,  'rgba(255, 255, 255, 0.97)'],
    [0.35, 'rgba(255, 255, 255, 0.72)'],
    [0.68, 'rgba(255, 255, 255, 0.26)'],
    [1.0,  'rgba(255, 255, 255, 0.0)']
  ]);
  const warmGlowSprite = bakeRadialSprite(128, [
    [0.0,  'rgba(255, 152, 56, 0.30)'],
    [0.45, 'rgba(234, 98, 24, 0.12)'],
    [1.0,  'rgba(234, 88, 12, 0.0)']
  ]);
  const wildfireGlowSprite = bakeRadialSprite(128, [
    [0.0,  'rgba(255, 110, 28, 0.42)'],
    [0.50, 'rgba(220, 45, 20, 0.16)'],
    [1.0,  'rgba(185, 28, 28, 0.0)']
  ]);
  const amberLanternGlowSprite = bakeRadialSprite(96, [
    [0.0,  'rgba(254, 240, 138, 0.34)'],
    [0.44, 'rgba(245, 158, 11, 0.14)'],
    [1.0,  'rgba(217, 119, 6, 0.0)']
  ]);
  const goldenTorchGlowSprite = bakeRadialSprite(128, [
    [0.0,  'rgba(255, 184, 56, 0.38)'],
    [0.46, 'rgba(234, 108, 20, 0.16)'],
    [1.0,  'rgba(194, 65, 12, 0.0)']
  ]);

  // Pre-allocated flat typed-array light emitter list & room occupancy buffers
  const MAX_LIGHTS = 1024;
  const _lightX = new Float32Array(MAX_LIGHTS);
  const _lightY = new Float32Array(MAX_LIGHTS);
  const _lightR = new Float32Array(MAX_LIGHTS);
  const _lightKind = new Uint8Array(MAX_LIGHTS); // 0=campfire, 1=hearth, 2=wildfire, 3=door/indoor spill
  const _occupiedRooms = new Uint8Array(512);

  // Pre-allocated Zero-GC Atmospheric Particle Ring-Buffer Pool (180 slots)
  const MAX_PARTICLES = 180;
  const particles = new Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles[i] = {
      active: false,
      kind: 0, // 1=smoke, 2=ember, 3=rain ripple, 4=snowflake, 5=autumn leaf
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 1,
      colorIdx: 0
    };
  }

  // --- SHARED Sim.App CONTROLLER STATE (Single Source of Truth Across renderer.js, ui.js & main.js) ---
  const App = Sim.App = {
    cfg, canvas, ctx, BASE_TICKS_PER_FRAME,
    logEl, inspectorEl, rosterEl, rosterListEl, rosterCountEl, rosterSearchEl, rosterPinSummaryEl, statsEl, tileTooltipEl,
    PIN_PALETTE, _suspectScratch, MAX_DEATH_MARKERS, deathMarkers,
    CHRONICLE_FILTER_KEY, LEGEND_COLLAPSED_KEY, PING_COLORS, chronicleFilters, MAX_PINGS, pings,
    MAX_EUREKA_RINGS, eurekaRings,
    legendCollapsed: (() => {
      try { return localStorage.getItem(LEGEND_COLLAPSED_KEY) === '1'; } catch (_) { return false; }
    })(),
    legendHitBox: null,
    legendHovered: false,
    S0, ATLAS_ROW, PROP_COL, atlasCanvas, actx,
    SNOW_LUT_BASE, SNOW_LUT_HI, SNOW_LUT_SHAD, snowAtlasCanvas, sactx,
    W_TREE_CELL, winterTreeCanvas, wtctx, terrainCacheCanvas, tctx,
    AUTUMN_LEAF_COLORS, lightCanvas, lightCtx,
    cutoutGlowSprite, warmGlowSprite, wildfireGlowSprite, amberLanternGlowSprite, goldenTorchGlowSprite,
    MAX_LIGHTS, _lightX, _lightY, _lightR, _lightKind, _occupiedRooms,
    MAX_PARTICLES, particles,
    tileHash,
    world: null,
    npcs: [],
    selection: null,
    selectedNpc: null,
    selectedNpcId: 0,
    selectedEstate: null,
    selectedStorage: null,
    selectedMemorial: null,
    selectedCrimeScene: null,
    selectedProp: null,
    selectedRoad: null,
    hoverX: -1,
    hoverY: -1,
    hoverClientX: 0,
    hoverClientY: 0,
    hoverHasTooltip: false,
    hoverIsProp: false,
    hoverIsResource: false,
    hoverPropKind: '',
    hoverFrontierChunkId: '',
    frontierSignHits: Array.from({ length: 8 }, () => ({ active: false, chunkId: '', name: '', cost: 0, x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0 })),
    camera: {
      zoom: 1.0,
      x: (cfg.FRONTIER ? cfg.FRONTIER.PAD_X : 0),
      y: (cfg.FRONTIER ? cfg.FRONTIER.PAD_Y : 0),
      w: VIEW_W,
      h: VIEW_H,
      followNpcId: 0,
      panTargetX: null,
      panTargetY: null
    },
    chronicleShowAll: false,
    activeTab: 'inspector',
    simSpeed: 1,
    tickAccumulator: 0,
    inMainMenu: true,
    isAttractWorld: true,
    attractPhase: 0,
    attractAnchorX: cfg.GRID_W * 0.5,
    attractAnchorY: cfg.GRID_H * 0.5,
    viewMode: 'normal',
    showBubbles: true,
    frameCounter: 0,
    frameDt: 1 / 60,
    fpsFrames: 0,
    currentFps: 60,
    lastFpsTime: performance.now(),
    rosterFilterMode: 'all',
    rosterClanFilter: 0,
    rosterSearchQuery: '',
    rosterRowCache: Object.create(null),
    commonfolkRowCache: Object.create(null),
    commonfolkDrawerOpen: false,
    rosterEmptyEl: null,
    _rosterClanBarSig: '',
    lastBakedSeason: '',
    lastBakedSeasonBucket: -1,
    lastBakedSnowBucket: -1,
    lastAtlasBakeTick: -99,
    lastTerrainBakeTick: -99,
    _atlasDirtyForTerrain: false,
    lastTerrainBakeMs: 0,
    lastTerrainSeason: '',
    lastTerrainShoreIce: false,
    dvrMode: false,
    dvrPlaying: false,
    dvrSpeed: 1,
    dvrSeq: 0,
    dvrView: null,
    dvrAccum: 0,
    dvrSelectedNpcId: 0,
    dvrHoverNpcId: 0,
    lastAutoSaveDay: 1
  };

  App.clearSelection = function clearSelection() {
    App.selection = null;
    App.selectedNpc = null;
    App.selectedNpcId = 0;
    App.selectedEstate = null;
    App.selectedStorage = null;
    App.selectedMemorial = null;
    App.selectedCrimeScene = null;
    App.selectedProp = null;
    App.selectedRoad = null;
    App.selectedWildlife = null;
    if (App.world) App.world.selectedNpcId = 0;
  };

  App.setSelection = function setSelection(sel) {
    App.clearSelection();
    if (!sel || !sel.type) return null;
    App.selection = sel;
    if (sel.type === 'npc') {
      const npcObj = sel.npc || (App.npcs && sel.id > 0 ? App.npcs[sel.id - 1] : null);
      const id = sel.id || (npcObj ? npcObj.id : 0);
      sel.npc = npcObj || null;
      sel.id = id;
      App.selectedNpc = npcObj || null;
      App.selectedNpcId = id;
      if (App.world) App.world.selectedNpcId = id;
    } else if (sel.type === 'estate') {
      App.selectedEstate = {
        estateId: sel.estateId,
        x: sel.x !== undefined ? sel.x : -1,
        y: sel.y !== undefined ? sel.y : -1
      };
    } else if (sel.type === 'road') {
      App.selectedRoad = { x: sel.x, y: sel.y };
    } else if (sel.type === 'prop') {
      App.selectedProp = { x: sel.x, y: sel.y, kind: sel.kind };
      if (sel.kind === 'crime_scene') App.selectedCrimeScene = { x: sel.x, y: sel.y };
      else if (sel.kind === 'memorial') App.selectedMemorial = { x: sel.x, y: sel.y };
      else if (sel.kind === 'storage') App.selectedStorage = { x: sel.x, y: sel.y };
    } else if (sel.type === 'wildlife') {
      App.selectedWildlife = { id: sel.id };
    }
    return App.selection;
  };

  const camResetBtn = document.getElementById('btn-cam-reset');
  const DRAG_THRESHOLD_PX = 5;
  const dragState = {
    pending: false,
    active: false,
    button: -1,
    startClientX: 0,
    startClientY: 0,
    startCamX: 0,
    startCamY: 0,
    suppressClick: false
  };
  App.zoneDrag = {
    active: false,
    mode: '',
    startX: -1,
    startY: -1,
    curX: -1,
    curY: -1,
    button: 0,
    eraseActive: false
  };
  App.lineDrag = {
    active: false,
    tool: '',
    startX: -1,
    startY: -1,
    curX: -1,
    curY: -1,
    primaryAxis: ''
  };
  App.decorRemoveDrag = {
    active: false,
    startX: -1,
    startY: -1,
    curX: -1,
    curY: -1
  };
  App.beginLineDrag = function beginLineDrag(tx, ty, tool) {
    if (!App.world || !tool) return false;
    const cx = Math.max(0, Math.min(App.world.w - 1, tx | 0));
    const cy = Math.max(0, Math.min(App.world.h - 1, ty | 0));
    const ld = App.lineDrag;
    ld.active = true;
    ld.tool = String(tool);
    ld.startX = cx;
    ld.startY = cy;
    ld.curX = cx;
    ld.curY = cy;
    ld.primaryAxis = '';
    return true;
  };
  App.updateLineDrag = function updateLineDrag(tx, ty) {
    const ld = App.lineDrag;
    if (!App.world || !ld.active) return false;
    const cx = Math.max(0, Math.min(App.world.w - 1, tx | 0));
    const cy = Math.max(0, Math.min(App.world.h - 1, ty | 0));
    ld.curX = cx;
    ld.curY = cy;
    if (cx === ld.startX && cy === ld.startY) {
      ld.primaryAxis = '';
    } else if (!ld.primaryAxis) {
      ld.primaryAxis = Math.abs(cy - ld.startY) > Math.abs(cx - ld.startX) ? 'y' : 'x';
    }
    return true;
  };
  App.cancelLineDrag = function cancelLineDrag() {
    const ld = App.lineDrag;
    const wasActive = ld.active;
    ld.active = false;
    ld.tool = '';
    ld.startX = -1;
    ld.startY = -1;
    ld.curX = -1;
    ld.curY = -1;
    ld.primaryAxis = '';
    return wasActive;
  };
  App.commitLineDrag = function commitLineDrag() {
    const ld = App.lineDrag;
    if (!ld.active || !App.world) return { placedCount: 0, skippedCount: 0, spentMarks: 0, lastPlaced: null };
    const { tool, startX, startY, curX, curY, primaryAxis } = ld;
    App.cancelLineDrag();
    const res = App.world.commitPlaceableLine
      ? App.world.commitPlaceableLine(tool, startX, startY, curX, curY, primaryAxis, App.npcs, App.addLog)
      : { placedCount: 0, skippedCount: 0, spentMarks: 0, lastPlaced: null };
    if (res && res.placedCount > 0) {
      if (tool !== 'player_road' && App.triggerPropPlacementFeedback && res.lastPlaced) {
        App.triggerPropPlacementFeedback(res.lastPlaced, res.spentMarks);
      } else if (Sim.Audio && Sim.Audio.playUiSfx) {
        Sim.Audio.playUiSfx('prop_place');
      }
      if (App.spawnFloatingLabel && res.placedCount > 1) {
        const label = res.spentMarks > 0
          ? `Placed ${res.placedCount} (-${res.spentMarks})`
          : `Placed ${res.placedCount}`;
        App.spawnFloatingLabel(curX + 0.5, curY + 0.15, label, '#fde68a', 1100);
      }
      if (!App.inMainMenu && Sim.Tutorial && Sim.Tutorial.onAction) {
        Sim.Tutorial.onAction('place_prop', { kind: tool });
      }
    }
    if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
    return res;
  };
  App.beginDecorRemoveDrag = function beginDecorRemoveDrag(tx, ty) {
    if (!App.world) return false;
    const cx = Math.max(0, Math.min(App.world.w - 1, tx | 0));
    const cy = Math.max(0, Math.min(App.world.h - 1, ty | 0));
    const dr = App.decorRemoveDrag;
    dr.active = true;
    dr.startX = cx;
    dr.startY = cy;
    dr.curX = cx;
    dr.curY = cy;
    return true;
  };
  App.updateDecorRemoveDrag = function updateDecorRemoveDrag(tx, ty) {
    const dr = App.decorRemoveDrag;
    if (!App.world || !dr.active) return false;
    dr.curX = Math.max(0, Math.min(App.world.w - 1, tx | 0));
    dr.curY = Math.max(0, Math.min(App.world.h - 1, ty | 0));
    return true;
  };
  App.cancelDecorRemoveDrag = function cancelDecorRemoveDrag() {
    const dr = App.decorRemoveDrag;
    const wasActive = dr.active;
    dr.active = false;
    dr.startX = -1;
    dr.startY = -1;
    dr.curX = -1;
    dr.curY = -1;
    return wasActive;
  };
  App.commitDecorRemoveDrag = function commitDecorRemoveDrag() {
    const dr = App.decorRemoveDrag;
    if (!dr.active || !App.world) return { removedCount: 0, totalRefund: 0 };
    const { startX, startY, curX, curY } = dr;
    App.cancelDecorRemoveDrag();
    const res = App.world.removeDecorInRect
      ? App.world.removeDecorInRect(startX, startY, curX, curY, App.npcs, App.addLog)
      : { removedCount: 0, totalRefund: 0 };
    if (res && res.removedCount > 0) {
      if (App.spawnZoneFlash) {
        App.spawnZoneFlash(startX, startY, curX, curY, 'clear', true);
      }
      if (App.spawnFloatingLabel) {
        const lbl = res.totalRefund > 0
          ? `Removed ${res.removedCount} (+${res.totalRefund})`
          : `Removed ${res.removedCount}`;
        App.spawnFloatingLabel((startX + curX) * 0.5 + 0.5, Math.min(startY, curY) + 0.15, lbl, '#fecaca', 1100, '#7f1d1d');
      }
      if (Sim.Audio && Sim.Audio.playUiSfx) {
        Sim.Audio.playUiSfx('zone_erase');
      }
    }
    if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
    return res;
  };
  App._lastNonZeroSpeed = 1;
  App._tutCamNotified = false;
  App.zoningTool = '';
  App.playerActionTool = '';
  App.lastPlayerTomatoMs = 0;
  App.lastPlayerStokeMs = 0;
  App.executeDivineSmiteOnNpc = function executeDivineSmiteOnNpc(target) {
    if (!target || !App.world || !App.world.triggerDivineSmite) return { ok: false };
    const res = App.world.triggerDivineSmite(target, App.npcs, App.addLog);
    if (res && res.ok) {
      if (App.spawnFloatingLabel) App.spawnFloatingLabel(res.x + 0.5, res.y - 0.15, 'SMITTEN!', '#bae6fd', 1400, '#0c4a6e');
      if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('smite_thunder');
      App.playerActionTool = '';
      if (App.syncDecreesToolbarUi) App.syncDecreesToolbarUi();
      if (App.renderInspector) App.renderInspector();
      updateCanvasCursor();
    }
    return res;
  };
  App.zoningBarOpen = false;
  App.showZoneOverlay = false;
  App._surveyPendingOpts = null;
  App.beginZoneDrag = function beginZoneDrag(tx, ty, mode, isRightErase = false) {
    if (!App.world || !mode) return false;
    const cx = Math.max(0, Math.min(App.world.w - 1, tx | 0));
    const cy = Math.max(0, Math.min(App.world.h - 1, ty | 0));
    const zd = App.zoneDrag;
    zd.active = true;
    zd.mode = isRightErase ? ('erase_only:' + String(mode)) : String(mode);
    zd.startX = cx;
    zd.startY = cy;
    zd.curX = cx;
    zd.curY = cy;
    zd.button = isRightErase ? 2 : 0;
    zd.eraseActive = Boolean(isRightErase);
    return true;
  };
  App.updateZoneDrag = function updateZoneDrag(tx, ty) {
    if (!App.world || !App.zoneDrag.active) return false;
    App.zoneDrag.curX = Math.max(0, Math.min(App.world.w - 1, tx | 0));
    App.zoneDrag.curY = Math.max(0, Math.min(App.world.h - 1, ty | 0));
    return true;
  };
  App.commitZoneDrag = function commitZoneDrag() {
    const zd = App.zoneDrag;
    if (!zd.active || !App.world) return 0;
    const sx = zd.startX;
    const sy = zd.startY;
    const cx = zd.curX;
    const cy = zd.curY;
    const mode = zd.mode;
    const isRightErase = Boolean(zd.eraseActive || (typeof mode === 'string' && mode.indexOf('erase_only:') === 0));
    const isErase = isRightErase || mode === 'erase';
    const changed = App.world.paintZoneRect
      ? App.world.paintZoneRect(sx, sy, cx, cy, mode)
      : 0;
    zd.active = false;
    zd.mode = '';
    zd.startX = -1;
    zd.startY = -1;
    zd.curX = -1;
    zd.curY = -1;
    zd.button = 0;
    zd.eraseActive = false;
    if (App.spawnZoneFlash) {
      App.spawnZoneFlash(sx, sy, cx, cy, mode, isErase);
    }
    if (Sim.Audio && Sim.Audio.playUiSfx) {
      Sim.Audio.playUiSfx(isErase ? 'zone_erase' : 'zone_commit');
    }
    return changed;
  };
  App.triggerPropPlacementFeedback = function triggerPropPlacementFeedback(placed, spent) {
    if (!placed) return false;
    const w = placed.w || 1;
    const h = placed.h || 1;
    if (App.spawnPlacementBurst) {
      App.spawnPlacementBurst(placed.x0, placed.y0, w, h);
    }
    if (App.spawnFloatingLabel) {
      const label = spent > 0 ? `-${spent} Marks` : 'Free';
      App.spawnFloatingLabel(placed.x0 + w * 0.5, placed.y0 + 0.15, label, '#fde68a', 1100);
    }
    if (Sim.Audio && Sim.Audio.playUiSfx) {
      Sim.Audio.playUiSfx('prop_place');
    }
    return true;
  };
  App.cancelZoneDrag = function cancelZoneDrag() {
    const zd = App.zoneDrag;
    const wasActive = zd.active;
    zd.active = false;
    zd.mode = '';
    zd.startX = -1;
    zd.startY = -1;
    zd.curX = -1;
    zd.curY = -1;
    zd.button = 0;
    zd.eraseActive = false;
    return wasActive;
  };
  const panKeys = { up: false, down: false, left: false, right: false };

  function canPanCamera() {
    if (App.camera && App.camera.zoom > 1.0001) return true;
    if (!App.world || !App.world.unlockedBounds) return false;
    const ub = App.world.unlockedBounds;
    return (ub.maxX - ub.minX) > VIEW_W || (ub.maxY - ub.minY) > VIEW_H;
  }

  function updateCanvasCursor() {
    if (dragState.active) {
      canvas.style.cursor = 'grabbing';
    } else if (App.hoverFrontierChunkId) {
      canvas.style.cursor = 'pointer';
    } else if (App.zoningTool || App.playerActionTool) {
      canvas.style.cursor = 'crosshair';
    } else if (App.legendHovered || App.hoverIsProp) {
      canvas.style.cursor = 'pointer';
    } else if (canPanCamera()) {
      canvas.style.cursor = 'grab';
    } else {
      canvas.style.cursor = '';
    }
  }

  function clampCamera() {
    const cam = App.camera;
    // v2.9.2: Floor minimum zoom at 1.0x (1.0x-4.5x zoom-in preserved); pan strictly within unlocked Frontier bounds
    cam.zoom = (!Number.isFinite(cam.zoom) || cam.zoom <= 1.0001) ? 1.0 : Math.max(1.0, Math.min(4.5, cam.zoom));
    cam.w = VIEW_W / cam.zoom;
    cam.h = VIEW_H / cam.zoom;
    const ub = (App.world && App.world.unlockedBounds)
      ? App.world.unlockedBounds
      : { minX: (cfg.FRONTIER ? cfg.FRONTIER.PAD_X : 0), minY: (cfg.FRONTIER ? cfg.FRONTIER.PAD_Y : 0), maxX: (cfg.FRONTIER ? cfg.FRONTIER.PAD_X + cfg.FRONTIER.STARTER_W : cfg.GRID_W), maxY: (cfg.FRONTIER ? cfg.FRONTIER.PAD_Y + cfg.FRONTIER.STARTER_H : cfg.GRID_H) };
    const minCamX = ub.minX;
    const minCamY = ub.minY;
    const maxCamX = Math.max(minCamX, ub.maxX - cam.w);
    const maxCamY = Math.max(minCamY, ub.maxY - cam.h);
    cam.x = Math.max(minCamX, Math.min(maxCamX, Number.isFinite(cam.x) ? cam.x : minCamX));
    cam.y = Math.max(minCamY, Math.min(maxCamY, Number.isFinite(cam.y) ? cam.y : minCamY));
    if (cam.panTargetX !== null) cam.panTargetX = Math.max(minCamX, Math.min(maxCamX, cam.panTargetX));
    if (cam.panTargetY !== null) cam.panTargetY = Math.max(minCamY, Math.min(maxCamY, cam.panTargetY));
  }

  function syncCameraUi() {
    if (!camResetBtn) return;
    const cam = App.camera;
    const hasFrontier = App.world && (App.world.frontierPurchasedCount || 0) > 0;
    const label = `\uD83D\uDD0D ${cam.zoom.toFixed(1)}x`;
    if (camResetBtn.textContent !== label) camResetBtn.textContent = label;
    const isActive = cam.zoom > 1.01 || cam.followNpcId > 0 || hasFrontier;
    camResetBtn.classList.toggle('is-zoomed', isActive);
    if (cam.followNpcId > 0) {
      const fNpc = App.npcs[cam.followNpcId - 1];
      const fName = (fNpc && fNpc.alive) ? fNpc.name : 'Villager';
      camResetBtn.title = `Following ${fName} — Click or press Home/0 to reset to 1.0x`;
    } else {
      camResetBtn.title = 'Scroll to zoom (1.0x–4.5x) • Pan with WASD/Arrows or drag • Click or press Home/0 to reset';
    }
    updateCanvasCursor();
  }

  function resetCamera() {
    const cam = App.camera;
    const padX = cfg.FRONTIER ? cfg.FRONTIER.PAD_X : 0;
    const padY = cfg.FRONTIER ? cfg.FRONTIER.PAD_Y : 0;
    cam.zoom = 1.0;
    cam.x = padX;
    cam.y = padY;
    cam.panTargetX = null;
    cam.panTargetY = null;
    cam.followNpcId = 0;
    clampCamera();
    syncCameraUi();
    if (App.activeTab === 'inspector' && typeof renderInspector === 'function') {
      if (App.inspectorEl) App.inspectorEl._forceRebuild = true;
      renderInspector();
    }
  }

  function getCameraTargetNpc(npcId) {
    if (!npcId || npcId <= 0) return null;
    if (App.dvrMode && App.dvrView && App.dvrView.npcs) {
      for (let i = 0; i < App.dvrView.npcCount; i++) {
        const vn = App.dvrView.npcs[i];
        if (vn && vn.id === npcId) return vn;
      }
      return null;
    }
    return App.npcs[npcId - 1] || null;
  }

  function setFollowNpc(npcId) {
    const cam = App.camera;
    if (!npcId || npcId <= 0) {
      const hadFollow = cam.followNpcId > 0;
      cam.followNpcId = 0;
      syncCameraUi();
      if (hadFollow && App.activeTab === 'inspector' && typeof renderInspector === 'function') {
        if (App.inspectorEl) App.inspectorEl._forceRebuild = true;
        renderInspector();
      }
      return false;
    }
    const npc = getCameraTargetNpc(npcId);
    if (!npc || !npc.alive || npc.isOffMap) {
      cam.followNpcId = 0;
      syncCameraUi();
      if (App.activeTab === 'inspector' && typeof renderInspector === 'function') {
        if (App.inspectorEl) App.inspectorEl._forceRebuild = true;
        renderInspector();
      }
      return false;
    }
    cam.followNpcId = npc.id;
    if (cam.zoom < 2.6) cam.zoom = 2.8;
    clampCamera();
    cam.x = (npc.rx + 0.5) - cam.w * 0.5;
    cam.y = (npc.ry + 0.5) - cam.h * 0.5;
    cam.panTargetX = null;
    cam.panTargetY = null;
    clampCamera();
    syncCameraUi();
    if (App.activeTab === 'inspector' && typeof renderInspector === 'function') {
      if (App.inspectorEl) App.inspectorEl._forceRebuild = true;
      renderInspector();
    }
    return true;
  }

  function toggleFollowSelectedNpc() {
    const cam = App.camera;
    if (App.dvrMode) {
      const dId = App.dvrSelectedNpcId || 0;
      if (cam.followNpcId > 0 && (dId <= 0 || cam.followNpcId === dId)) setFollowNpc(0);
      else if (dId > 0) setFollowNpc(dId);
      else setFollowNpc(0);
      return;
    }
    if (cam.followNpcId > 0 && (!App.selectedNpc || cam.followNpcId === App.selectedNpc.id)) {
      setFollowNpc(0);
    } else if (App.selectedNpc && App.selectedNpc.alive && !App.selectedNpc.isOffMap) {
      setFollowNpc(App.selectedNpc.id);
    } else {
      setFollowNpc(0);
    }
  }

  function focusCameraOnTile(gx, gy, minZoom = 0) {
    const cam = App.camera;
    if (minZoom > 0 && cam.zoom < minZoom) {
      cam.zoom = Math.min(3.5, Math.max(1.0, minZoom));
    }
    cam.followNpcId = 0;
    clampCamera();
    cam.panTargetX = gx - cam.w * 0.5;
    cam.panTargetY = gy - cam.h * 0.5;
    clampCamera();
    syncCameraUi();
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const canvasX = (clientX - rect.left) * scaleX;
    const canvasY = (clientY - rect.top) * scaleY;
    const cam = App.camera;
    const worldPxX = (canvasX / cam.zoom) + cam.x * S0;
    const worldPxY = (canvasY / cam.zoom) + cam.y * S0;
    const gx = worldPxX / S0;
    const gy = worldPxY / S0;
    return {
      canvasX,
      canvasY,
      gx,
      gy,
      tx: Math.floor(gx),
      ty: Math.floor(gy)
    };
  }

  App.clampCamera = clampCamera;
  App.syncCameraUi = syncCameraUi;
  App.resetCamera = resetCamera;
  App.setFollowNpc = setFollowNpc;
  App.toggleFollowSelectedNpc = toggleFollowSelectedNpc;
  App.focusCameraOnTile = focusCameraOnTile;
  App.screenToWorld = screenToWorld;

  App.ensureSeasonalAtlas = ensureSeasonalAtlas;
  const {
    clearParticles, clearFloatingLabels, clearZoneFlashes, clearTomatoFx, clearPings, clearDeathMarkers, clearEurekaRings, draw
  } = Sim.initRenderer(App);
  const {
    loadChronicleFilters, setSidebarTab, syncRosterSelectionHighlight,
    selectNpcById, selectEstateById, positionTileHoverTooltip, hideTileHoverTooltip, updateTileHoverTooltip,
    reconcileTrackedNpcDeaths, onChronicleEvent, addLog,
    updateHUD, renderRoster, renderWorldStats, renderInspector, exportDevLog
  } = Sim.initUI(App);

  loadChronicleFilters();
  bakeTileAtlas('Spring', 0, 0);
  bakeSnowLutAndWinterSprites();

  function lerpHexColor(r1, g1, b1, r2, g2, b2, t) {
    const c = Math.max(0, Math.min(1, t));
    const r = Math.round(r1 + (r2 - r1) * c);
    const g = Math.round(g1 + (g2 - g1) * c);
    const b = Math.round(b1 + (b2 - b1) * c);
    return `rgb(${r},${g},${b})`;
  }

  function bakeTileAtlas(season = 'Spring', seasonProgress = 0, snowCover = 0) {
    const S = S0;
    actx.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);

    // Seasonal grass palette (Spring fresh olive/moss -> Summer deep boreal -> Autumn dry olive-brown -> Winter dormant slate-moss)
    let grassBase = '#1e2d22';
    let grassDark = '#162119';
    let grassMid = '#25382a';
    let grassTip = '#2c4130';
    if (season === 'Spring') {
      grassBase = lerpHexColor(29, 43, 33, 33, 52, 35, Math.min(1, seasonProgress * 1.4));
      grassDark = '#172319';
      grassMid = '#28402b';
      grassTip = '#345236';
    } else if (season === 'Autumn') {
      grassBase = lerpHexColor(30, 45, 34, 42, 45, 30, seasonProgress);
      grassDark = lerpHexColor(22, 33, 25, 31, 31, 20, seasonProgress);
      grassMid = lerpHexColor(37, 56, 42, 54, 52, 31, seasonProgress);
      grassTip = lerpHexColor(44, 65, 48, 72, 58, 32, seasonProgress);
    } else if (season === 'Winter') {
      grassBase = '#1b261f';
      grassDark = '#131b16';
      grassMid = '#222f26';
      grassTip = '#29372d';
    }

    // 1. Ground textures (8 deterministic variants per row)
    for (let v = 0; v < 8; v++) {
      const ox = v * S;

      // Row 0: Seasonal Boreal Moss / Grass
      let oy = ATLAS_ROW.GRASS * S;
      actx.fillStyle = grassBase;
      actx.fillRect(ox, oy, S, S);
      for (let k = 0; k < 11; k++) {
        const h = tileHash(v * 17 + k, k * 31 + 7);
        const fx = ox + (h % (S - 2));
        const fy = oy + ((h >>> 5) % (S - 2));
        if (k < 4) {
          actx.fillStyle = grassDark;
          actx.fillRect(fx, fy, 2, 2);
        } else if (k < 8) {
          actx.fillStyle = grassMid;
          actx.fillRect(fx, fy, 1, 2);
        } else {
          actx.fillStyle = grassTip;
          actx.fillRect(fx, fy, 1, 1);
        }
      }
      // Subtle Spring meadow wildflower buds on low-snow variants
      if (season === 'Spring' && snowCover < 0.35 && (v % 3 === 0)) {
        const fh = tileHash(v * 53, 19);
        actx.fillStyle = (v & 1) ? '#fef3c7' : '#dbeafe';
        actx.fillRect(ox + 3 + (fh % 10), oy + 3 + ((fh >>> 4) % 10), 1, 1);
      }

      // Row 9: Patchy / Wind-Scoured Mid Snow (0.25 - 0.65: #9fb0c2 -> #c5d3e0 with dark turf/mud peeking through!)
      oy = ATLAS_ROW.SNOW_MID * S;
      actx.fillStyle = '#a7b8c9';
      actx.fillRect(ox, oy, S, S);
      actx.fillStyle = '#c5d3e0';
      actx.fillRect(ox + ((v * 2) % 4), oy + ((v * 3) % 6), S - 3, 6);
      actx.fillRect(ox, oy + ((v * 5 + 7) % 11), S - 4, 4);
      for (let k = 0; k < 10; k++) {
        const sh = tileHash(v * 37 + k, k * 23 + 5);
        const fx = ox + (sh % (S - 3));
        const fy = oy + ((sh >>> 4) % (S - 2));
        if (k < 4) {
          // Dark frozen turf / loamy mud showing through worn snow spots
          actx.fillStyle = (k & 1) ? '#273124' : '#382c20';
          actx.fillRect(fx, fy, 3, 2);
        } else if (k < 7) {
          actx.fillStyle = '#92a5b8';
          actx.fillRect(fx, fy, 3, 1);
        } else {
          actx.fillStyle = '#d4e0eb';
          actx.fillRect(fx, fy, 2, 1);
        }
      }

      // Row 10: Deep Crisp High-Contrast Winter Snowpack (0.65 - 1.0: #d8e3ec with #eef4f8 wind ridges & #aebfd0 contours!)
      oy = ATLAS_ROW.SNOW_DEEP * S;
      actx.fillStyle = '#d8e3ec';
      actx.fillRect(ox, oy, S, S);
      // Soft wind-sculpted drift bands
      const ridgeY1 = (v * 3 + 2) % 10;
      const ridgeY2 = (v * 5 + 8) % 13;
      actx.fillStyle = '#e3ecf3';
      actx.fillRect(ox, oy + ridgeY1, S, 4);
      actx.fillStyle = '#eef4f8';
      actx.fillRect(ox + (v % 3), oy + ridgeY1, S - 3, 2);
      actx.fillStyle = '#aebfd0';
      actx.fillRect(ox + ((v + 1) % 4), oy + ridgeY1 + 4, S - 4, 1);
      actx.fillRect(ox + ((v * 2) % 5), oy + ridgeY2, 7, 1);
      for (let k = 0; k < 7; k++) {
        const dh = tileHash(v * 43 + k, k * 29 + 11);
        const fx = ox + (dh % (S - 3));
        const fy = oy + ((dh >>> 4) % (S - 2));
        actx.fillStyle = (k < 4) ? '#eef4f8' : '#b7c7d7';
        actx.fillRect(fx, fy, k < 3 ? 3 : 2, 1);
      }

      // Row 1: Rich Loamy Mud / Dirt (#33281e)
      oy = ATLAS_ROW.DIRT * S;
      actx.fillStyle = '#33281e';
      actx.fillRect(ox, oy, S, S);
      for (let k = 0; k < 10; k++) {
        const h = tileHash(v * 23 + k, k * 19 + 3);
        const fx = ox + (h % (S - 2));
        const fy = oy + ((h >>> 4) % (S - 2));
        actx.fillStyle = (k % 3 === 0) ? '#261d15' : ((k % 3 === 1) ? '#3f3226' : '#4a3d31');
        actx.fillRect(fx, fy, k % 2 === 0 ? 2 : 1, 1);
      }

      // Row 2: Charred Bone-Grey Ash (#1c1c1f)
      oy = ATLAS_ROW.ASH * S;
      actx.fillStyle = '#1c1c1f';
      actx.fillRect(ox, oy, S, S);
      for (let k = 0; k < 9; k++) {
        const h = tileHash(v * 29 + k, k * 13 + 11);
        const fx = ox + (h % (S - 2));
        const fy = oy + ((h >>> 6) % (S - 2));
        actx.fillStyle = (k % 2 === 0) ? '#121215' : '#2f2f35';
        actx.fillRect(fx, fy, 2, 1);
      }

      // Row 3: Dark Warm-Stained Rough-Hewn Indoor Timber Planks (#3d2e22)
      oy = ATLAS_ROW.INDOOR_PLANKS * S;
      actx.fillStyle = '#3d2e22';
      actx.fillRect(ox, oy, S, S);
      actx.fillStyle = '#473628';
      actx.fillRect(ox, oy + 1, S, 3);
      actx.fillRect(ox, oy + 9, S, 3);
      actx.fillStyle = '#261c14';
      actx.fillRect(ox, oy + 5, S, 1);
      actx.fillRect(ox, oy + 10, S, 1);
      actx.fillRect(ox, oy + 15, S, 1);
      const j1 = 3 + ((v * 5) % 10);
      const j2 = 2 + (((v + 3) * 7) % 11);
      actx.fillRect(ox + j1, oy, 1, 5);
      actx.fillRect(ox + j2, oy + 6, 1, 4);
      actx.fillStyle = '#1a120d';
      actx.fillRect(ox + ((j1 + 2) % S), oy + 2, 1, 1);
      actx.fillRect(ox + ((j2 + 2) % S), oy + 8, 1, 1);

      // Row 4: Fitted Warm-Stained Indoor Flagstone (#3b322b)
      oy = ATLAS_ROW.INDOOR_STONE * S;
      actx.fillStyle = '#3b322b';
      actx.fillRect(ox, oy, S, S);
      actx.fillStyle = '#453b33';
      actx.fillRect(ox + 1, oy + 1, 6, 6);
      actx.fillRect(ox + 9, oy + 1, 6, 6);
      actx.fillRect(ox + 1, oy + 9, 9, 6);
      actx.fillRect(ox + 11, oy + 9, 4, 6);
      actx.fillStyle = '#26201b';
      actx.fillRect(ox, oy + 7, S, 1);
      actx.fillRect(ox, oy + 15, S, 1);
      actx.fillRect(ox + 7, oy, 1, 7);
      actx.fillRect(ox + 10, oy + 8, 1, 7);

      // Row 5: Cold Slate River Water (#10253b)
      oy = ATLAS_ROW.WATER * S;
      actx.fillStyle = '#10253b';
      actx.fillRect(ox, oy, S, S);
      const wh = tileHash(v * 41, 97);
      actx.fillStyle = '#0d1e30';
      actx.fillRect(ox + (wh % 9), oy + ((wh >>> 4) % 12), 6, 2);
      actx.fillStyle = '#152f4a';
      actx.fillRect(ox + ((wh >>> 7) % 10), oy + ((wh >>> 10) % 13), 5, 1);
    }

    // 2. Auto-Tiled Connected Walls (16 bitmask variants: 1=N, 2=E, 4=S, 8=W) with 3px 2.5D south elevation lip!
    for (let mask = 0; mask < 16; mask++) {
      const hasN = (mask & 1) !== 0;
      const hasE = (mask & 2) !== 0;
      const hasS = (mask & 4) !== 0;
      const hasW = (mask & 8) !== 0;
      const ox = mask * S;

      // --- STONE WALL (Row 6) ---
      let oy = ATLAS_ROW.STONE_WALL * S;
      actx.fillStyle = '#1e1915';
      actx.fillRect(ox, oy, S, S);

      const x0 = hasW ? 0 : 2;
      const x1 = hasE ? S : S - 2;
      const y0 = hasN ? 0 : 1;
      const y1 = hasS ? S : S - 1;
      const w = x1 - x0;
      const h = y1 - y0;

      // Main stone masonry body
      actx.fillStyle = '#5a6572';
      actx.fillRect(ox + x0, oy + y0, w, h);

      // Top highlight bevel along exposed top/north or inner stone course
      if (!hasN) {
        actx.fillStyle = '#7b8794';
        actx.fillRect(ox + x0, oy + y0, w, 2);
      }
      if (!hasW) {
        actx.fillStyle = '#6e7a87';
        actx.fillRect(ox + x0, oy + y0, 1, h);
      }
      if (!hasE) {
        actx.fillStyle = '#3f4752';
        actx.fillRect(ox + x1 - 1, oy + y0, 1, h);
      }

      // Fitted stone block mortar lines
      actx.fillStyle = '#363e47';
      actx.fillRect(ox + x0, oy + 6, w, 1);
      actx.fillRect(ox + x0, oy + 11, w, 1);
      actx.fillRect(ox + Math.min(x1 - 1, x0 + 5), oy + y0, 1, 6 - y0);
      actx.fillRect(ox + Math.min(x1 - 1, x0 + 9), oy + 7, 1, 4);

      // 3px dark 2.5D south-facing front elevation lip whenever south face is exposed!
      if (!hasS) {
        actx.fillStyle = '#2b323b';
        actx.fillRect(ox + x0, oy + y1 - 3, w, 3);
        actx.fillStyle = '#1b2026';
        actx.fillRect(ox + x0, oy + y1 - 1, w, 1);
      }

      // --- WOOD WALL (Row 7) ---
      oy = ATLAS_ROW.WOOD_WALL * S;
      actx.fillStyle = '#241c15';
      actx.fillRect(ox, oy, S, S);

      // Main timber log beam body
      actx.fillStyle = '#5c3a1e';
      actx.fillRect(ox + x0, oy + y0, w, h);

      if (!hasN) {
        actx.fillStyle = '#784e2a';
        actx.fillRect(ox + x0, oy + y0, w, 2);
      }
      // Horizontal log grain seams
      actx.fillStyle = '#3b2411';
      actx.fillRect(ox + x0, oy + 5, w, 1);
      actx.fillRect(ox + x0, oy + 10, w, 1);

      // Corner / junction vertical log posts
      if (!(hasW && hasE && !hasN && !hasS) && !(hasN && hasS && !hasW && !hasE)) {
        actx.fillStyle = '#4a2e16';
        actx.fillRect(ox + 5, oy + 4, 6, 6);
        actx.fillStyle = '#6e4726';
        actx.fillRect(ox + 6, oy + 5, 4, 3);
      }

      // 3px dark 2.5D south-facing timber elevation lip
      if (!hasS) {
        actx.fillStyle = '#2e1b0c';
        actx.fillRect(ox + x0, oy + y1 - 3, w, 3);
        actx.fillStyle = '#1c1007';
        actx.fillRect(ox + x0, oy + y1 - 1, w, 1);
      }

      // --- HARDWOOD WALL (Row 11) ---
      oy = ATLAS_ROW.HARDWOOD_WALL * S;
      actx.fillStyle = '#1c120d';
      actx.fillRect(ox, oy, S, S);
      actx.fillStyle = '#4a2b18';
      actx.fillRect(ox + x0, oy + y0, w, h);
      if (!hasN) {
        actx.fillStyle = '#754325';
        actx.fillRect(ox + x0, oy + y0, w, 2);
      }
      actx.fillStyle = '#2e180c';
      actx.fillRect(ox + x0, oy + 5, w, 1);
      actx.fillRect(ox + x0, oy + 10, w, 1);
      // Dark wrought-iron strapping bands & brass rivets
      actx.fillStyle = '#334155';
      actx.fillRect(ox + x0 + 1, oy + 4, 2, Math.max(2, h - 5));
      if (w >= 10) actx.fillRect(ox + x0 + w - 3, oy + 4, 2, Math.max(2, h - 5));
      actx.fillStyle = '#d97706';
      actx.fillRect(ox + x0 + 1, oy + 6, 1, 1);
      if (w >= 10) actx.fillRect(ox + x0 + w - 2, oy + 6, 1, 1);
      if (!hasS) {
        actx.fillStyle = '#26140a';
        actx.fillRect(ox + x0, oy + y1 - 3, w, 3);
        actx.fillStyle = '#120905';
        actx.fillRect(ox + x0, oy + y1 - 1, w, 1);
      }

      // --- ASHLAR MASONRY WALL (Row 12) ---
      oy = ATLAS_ROW.ASHLAR_WALL * S;
      actx.fillStyle = '#1d2229';
      actx.fillRect(ox, oy, S, S);
      actx.fillStyle = '#8b95a5';
      actx.fillRect(ox + x0, oy + y0, w, h);
      if (!hasN) {
        actx.fillStyle = '#cbd5e1';
        actx.fillRect(ox + x0, oy + y0, w, 2);
      }
      // Dressed ashlar mortar grid
      actx.fillStyle = '#475569';
      actx.fillRect(ox + x0, oy + 5, w, 1);
      actx.fillRect(ox + x0, oy + 10, w, 1);
      if (w >= 8) {
        actx.fillRect(ox + x0 + (w >> 1), oy + y0 + 2, 1, 3);
        actx.fillRect(ox + x0 + Math.max(2, (w >> 2)), oy + 6, 1, 4);
      }
      // Chiseled corner quoins on junctions/corners
      if (!(hasW && hasE && !hasN && !hasS) && !(hasN && hasS && !hasW && !hasE)) {
        actx.fillStyle = '#e2e8f0';
        actx.fillRect(ox + 4, oy + 3, 3, 2);
        actx.fillRect(ox + 9, oy + 3, 3, 2);
        actx.fillStyle = '#64748b';
        actx.fillRect(ox + 5, oy + 7, 6, 3);
      }
      if (!hasS) {
        actx.fillStyle = '#3f4854';
        actx.fillRect(ox + x0, oy + y1 - 3, w, 3);
        actx.fillStyle = '#1e242b';
        actx.fillRect(ox + x0, oy + y1 - 1, w, 1);
      }
    }

    // 3. Row 8: Pre-baked Dark-Survival Props & Structures (with 2.5D depth & ground shadows)
    const py = ATLAS_ROW.PROPS * S;

    // Cols 0 & 1: Mossy Cracked Granite Boulders
    for (let b = 0; b < 2; b++) {
      const bx = (PROP_COL.BOULDER_A + b) * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      actx.fillRect(bx + 2, py + S - 3, S - 4, 3);
      actx.fillStyle = '#28303a'; // 3px dark 2.5D south base
      actx.fillRect(bx + 2, py + 10, S - 4, 4);
      actx.fillStyle = '#4b5563';
      actx.fillRect(bx + 2, py + 4, S - 4, 7);
      actx.fillRect(bx + 4, py + 2, S - 8, 3);
      actx.fillStyle = '#64707d';
      actx.fillRect(bx + 4, py + 3, S - 9, 3);
      actx.fillStyle = '#2d422a'; // boreal moss patch
      actx.fillRect(bx + (b === 0 ? 3 : 8), py + 6, 4, 2);
    }

    // Cols 2 & 3: Dark Thorny Berry Bushes
    for (let b = 0; b < 2; b++) {
      const bx = (PROP_COL.BUSH_A + b) * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      actx.fillRect(bx + 2, py + 12, S - 4, 3);
      actx.fillStyle = '#172814';
      actx.fillRect(bx + 2, py + 5, S - 4, 8);
      actx.fillStyle = '#243b1c';
      actx.fillRect(bx + 3, py + 3, S - 6, 8);
      actx.fillStyle = '#314e26';
      actx.fillRect(bx + 4 + b, py + 4, 5, 3);
    }

    // Col 4: Solemn Stacked Dark-Slate Memorial Cairn + Pale Tundra Flower
    {
      const bx = PROP_COL.MEMORIAL * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      actx.fillRect(bx + 2, py + 13, S - 4, 2);
      // Base slate slab
      actx.fillStyle = '#27303b';
      actx.fillRect(bx + 3, py + 11, 10, 3);
      actx.fillStyle = '#3c4856';
      actx.fillRect(bx + 3, py + 10, 10, 2);
      // Mid stone
      actx.fillStyle = '#333e4b';
      actx.fillRect(bx + 5, py + 7, 6, 3);
      actx.fillStyle = '#526071';
      actx.fillRect(bx + 5, py + 7, 6, 1);
      // Top cap stone
      actx.fillStyle = '#68778a';
      actx.fillRect(bx + 6, py + 4, 4, 3);
      actx.fillStyle = '#8b9bb0';
      actx.fillRect(bx + 6, py + 4, 4, 1);
      // Tiny pale tundra flower at base
      actx.fillStyle = '#2d4a2b';
      actx.fillRect(bx + 11, py + 12, 1, 2);
      actx.fillStyle = '#dbeafe';
      actx.fillRect(bx + 11, py + 10, 2, 2);
      actx.fillStyle = '#93c5fd';
      actx.fillRect(bx + 12, py + 11, 1, 1);
    }

    // Col 5: Weathered Wood Crate (with 3px 2.5D front lip)
    {
      const bx = PROP_COL.CRATE * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      actx.fillRect(bx + 2, py + 14, S - 4, 2);
      actx.fillStyle = '#381e0a';
      actx.fillRect(bx + 2, py + 11, S - 4, 3);
      actx.fillStyle = '#6e3f19';
      actx.fillRect(bx + 2, py + 2, S - 4, 9);
      actx.fillStyle = '#875123';
      actx.fillRect(bx + 3, py + 2, S - 6, 2);
      actx.fillStyle = '#291506';
      actx.fillRect(bx + 2, py + 6, S - 4, 1);
    }

    // Col 6: Heavy Stone Granary (with pitched slate cap & 3px 2.5D south lip)
    {
      const bx = PROP_COL.GRANARY * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      actx.fillRect(bx + 1, py + 14, S - 2, 2);
      actx.fillStyle = '#2a313b';
      actx.fillRect(bx + 1, py + 11, S - 2, 3);
      actx.fillStyle = '#5f6b78';
      actx.fillRect(bx + 1, py + 3, S - 2, 8);
      actx.fillStyle = '#8592a1';
      actx.fillRect(bx + 2, py + 1, S - 4, 3);
      actx.fillStyle = '#1f262e';
      actx.fillRect(bx + 6, py + 7, 4, 6);
    }

    // Col 7: Fitted Stone Hearth
    {
      const bx = PROP_COL.HEARTH * S;
      actx.fillStyle = '#293038';
      actx.fillRect(bx + 1, py + 12, S - 2, 3);
      actx.fillStyle = '#525d6b';
      actx.fillRect(bx + 1, py + 2, S - 2, 11);
      actx.fillStyle = '#738091';
      actx.fillRect(bx + 2, py + 2, S - 4, 2);
      actx.fillStyle = '#14171c';
      actx.fillRect(bx + 4, py + 5, S - 8, 7);
    }

    // Col 8: Wood Door (Horizontal wall alignment)
    {
      const bx = PROP_COL.DOOR_H * S;
      actx.fillStyle = '#331d0c';
      actx.fillRect(bx, py + 2, 3, S - 4);
      actx.fillRect(bx + S - 3, py + 2, 3, S - 4);
      actx.fillStyle = '#422610';
      actx.fillRect(bx + 3, py + 9, S - 6, 3);
      actx.fillStyle = '#8a5a1e';
      actx.fillRect(bx + 3, py + 4, S - 6, 5);
      actx.fillStyle = '#b8863b';
      actx.fillRect(bx + S - 6, py + 6, 2, 2);
    }

    // Col 9: Wood Door (Vertical wall alignment)
    {
      const bx = PROP_COL.DOOR_V * S;
      actx.fillStyle = '#331d0c';
      actx.fillRect(bx + 2, py, S - 4, 3);
      actx.fillRect(bx + 2, py + S - 3, S - 4, 3);
      actx.fillStyle = '#8a5a1e';
      actx.fillRect(bx + 5, py + 3, 6, S - 6);
      actx.fillStyle = '#422610';
      actx.fillRect(bx + 9, py + 3, 2, S - 6);
      actx.fillStyle = '#b8863b';
      actx.fillRect(bx + 6, py + S - 6, 2, 2);
    }

    // Col 10: Weathered Wood Bridge
    {
      const bx = PROP_COL.WOOD_BRIDGE * S;
      actx.fillStyle = '#38200d';
      actx.fillRect(bx + 1, py, 2, S);
      actx.fillRect(bx + S - 3, py, 2, S);
      actx.fillStyle = '#6e4419';
      actx.fillRect(bx + 3, py + 1, S - 6, S - 2);
      actx.fillStyle = '#3d220a';
      actx.fillRect(bx + 3, py + 5, S - 6, 1);
      actx.fillRect(bx + 3, py + 10, S - 6, 1);
      actx.fillRect(bx + 3, py + 15, S - 6, 1);
    }

    // Col 11: Dark-Slate Stone Bridge (North-South)
    {
      const bx = PROP_COL.STONE_BRIDGE * S;
      actx.fillStyle = '#37414d';
      actx.fillRect(bx + 1, py, 2, S);
      actx.fillRect(bx + S - 3, py, 2, S);
      actx.fillStyle = '#6a7685';
      actx.fillRect(bx + 3, py, S - 6, S);
      actx.fillStyle = '#4b5563';
      actx.fillRect(bx + 3, py + 7, S - 6, 1);
      actx.fillRect(bx + 3, py + 15, S - 6, 1);
    }

    // Col 19: Weathered Wood Bridge (Horizontal East-West)
    {
      const bx = PROP_COL.WOOD_BRIDGE_H * S;
      actx.fillStyle = '#38200d';
      actx.fillRect(bx, py + 1, S, 2);
      actx.fillRect(bx, py + S - 3, S, 2);
      actx.fillStyle = '#6e4419';
      actx.fillRect(bx + 1, py + 3, S - 2, S - 6);
      actx.fillStyle = '#3d220a';
      actx.fillRect(bx + 5, py + 3, 1, S - 6);
      actx.fillRect(bx + 10, py + 3, 1, S - 6);
      actx.fillRect(bx + 15, py + 3, 1, S - 6);
    }

    // Col 20: Dark-Slate Stone Bridge (Horizontal East-West)
    {
      const bx = PROP_COL.STONE_BRIDGE_H * S;
      actx.fillStyle = '#37414d';
      actx.fillRect(bx, py + 1, S, 2);
      actx.fillRect(bx, py + S - 3, S, 2);
      actx.fillStyle = '#6a7685';
      actx.fillRect(bx, py + 3, S, S - 6);
      actx.fillStyle = '#4b5563';
      actx.fillRect(bx + 7, py + 3, 1, S - 6);
      actx.fillRect(bx + 15, py + 3, 1, S - 6);
    }

    // Col 12: Timber Drying Rack
    {
      const bx = PROP_COL.RACK * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      actx.fillRect(bx + 2, py + 13, S - 4, 2);
      actx.fillStyle = '#4a2511';
      actx.fillRect(bx + 2, py + 2, 2, S - 4);
      actx.fillRect(bx + S - 4, py + 2, 2, S - 4);
      actx.fillStyle = '#8c5327';
      actx.fillRect(bx + 2, py + 4, S - 4, 2);
      actx.fillRect(bx + 2, py + 9, S - 4, 2);
    }

    // Cols 13 & 14: Pre-baked Dormant Winter Thorny Brambles (bare & snow-dusted — zero per-frame ctx.stroke()!)
    for (let sFlag = 0; sFlag < 2; sFlag++) {
      const bx = (sFlag === 0 ? PROP_COL.BUSH_DORMANT : PROP_COL.BUSH_DORMANT_SNOW) * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      actx.fillRect(bx + 3, py + 12, S - 6, 2);
      actx.strokeStyle = '#2b1e16';
      actx.lineWidth = 1.2;
      actx.beginPath();
      actx.moveTo(bx + 4, py + 13); actx.lineTo(bx + 7, py + 6);
      actx.moveTo(bx + 8, py + 13); actx.lineTo(bx + 5, py + 5);
      actx.moveTo(bx + 8, py + 13); actx.lineTo(bx + 12, py + 6);
      actx.moveTo(bx + 12, py + 13); actx.lineTo(bx + 9, py + 5);
      actx.stroke();
      if (sFlag === 1) {
        actx.fillStyle = '#e8f0f7';
        actx.fillRect(bx + 4, py + 5, 4, 2);
        actx.fillRect(bx + 9, py + 5.5, 4, 2);
      }
    }

    // Col 15: Straw Bed / Hearth Bunk (Horizontal orientation)
    {
      const bx = PROP_COL.BED_H * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      actx.fillRect(bx + 1, py + 12, S - 2, 2);
      // Timber bunk frame & headboard
      actx.fillStyle = '#2b180b';
      actx.fillRect(bx + 1, py + 3, S - 2, 9);
      actx.fillStyle = '#5c381c';
      actx.fillRect(bx + 1, py + 3, 2, 9);
      actx.fillRect(bx + S - 3, py + 4, 2, 8);
      // Warm straw/wool blanket
      actx.fillStyle = '#9a5822';
      actx.fillRect(bx + 6, py + 4, S - 9, 7);
      actx.fillStyle = '#b86f2e';
      actx.fillRect(bx + 7, py + 4, S - 11, 3);
      // Pale linen pillow
      actx.fillStyle = '#ded2c1';
      actx.fillRect(bx + 3, py + 4, 3, 6);
      actx.fillStyle = '#bfb09c';
      actx.fillRect(bx + 3, py + 9, 3, 1);
    }

    // Col 16: Straw Bed / Hearth Bunk (Vertical orientation)
    {
      const bx = PROP_COL.BED_V * S;
      actx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      actx.fillRect(bx + 3, py + 13, S - 6, 2);
      // Timber bunk frame & north headboard
      actx.fillStyle = '#2b180b';
      actx.fillRect(bx + 3, py + 1, S - 6, 13);
      actx.fillStyle = '#5c381c';
      actx.fillRect(bx + 3, py + 1, S - 6, 2);
      // Pale linen pillow
      actx.fillStyle = '#ded2c1';
      actx.fillRect(bx + 4, py + 3, S - 8, 3);
      // Warm straw/wool blanket
      actx.fillStyle = '#9a5822';
      actx.fillRect(bx + 4, py + 6, S - 8, 7);
      actx.fillStyle = '#b86f2e';
      actx.fillRect(bx + 4, py + 6, S - 9, 3);
    }

    // Col 17: Timber & Wrought-Iron Torch Post (shoulder street / bridgehead lamp)
    {
      const bx = PROP_COL.TORCH_POST * S;
      // 2.5D ground drop shadow
      actx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      actx.fillRect(bx + 5, py + 13, 7, 2);
      // Tar-treated dark timber post + highlight edge
      actx.fillStyle = '#2d1a0e';
      actx.fillRect(bx + 7, py + 5, 3, 9);
      actx.fillStyle = '#5c381c';
      actx.fillRect(bx + 7, py + 6, 1, 8);
      // Wrought-iron cresset basket at top
      actx.fillStyle = '#1e242b';
      actx.fillRect(bx + 5, py + 3, 7, 3);
      actx.fillStyle = '#475569';
      actx.fillRect(bx + 6, py + 4, 5, 1);
    }

    // Col 18: Weather-Proof Carved Stone Brazier (bridgehead & Stone Manor yard fire-bowl)
    {
      const bx = PROP_COL.STONE_BRAZIER * S;
      // 2.5D ground drop shadow
      actx.fillStyle = 'rgba(0, 0, 0, 0.40)';
      actx.fillRect(bx + 3, py + 13, S - 6, 2);
      // Stepped slate pedestal base
      actx.fillStyle = '#334155';
      actx.fillRect(bx + 4, py + 11, S - 8, 3);
      actx.fillStyle = '#475569';
      actx.fillRect(bx + 5, py + 8, S - 10, 3);
      actx.fillStyle = '#94a3b8';
      actx.fillRect(bx + 5, py + 8, 2, 3);
      // Wide iron/stone fire-bowl rim
      actx.fillStyle = '#1e293b';
      actx.fillRect(bx + 3, py + 5, S - 6, 3);
      actx.fillStyle = '#64748b';
      actx.fillRect(bx + 4, py + 5, S - 8, 1);
    }
  }

  function bakeSnowLutAndWinterSprites() {
    const S = S0;
    for (let q = 0; q < 16; q++) {
      const t = q / 15;
      SNOW_LUT_BASE[q] = lerpHexColor(148, 166, 184, 216, 227, 236, t);
      SNOW_LUT_HI[q]   = lerpHexColor(190, 206, 222, 238, 244, 248, t);
      SNOW_LUT_SHAD[q] = lerpHexColor(118, 136, 154, 158, 177, 196, t);
    }

    // Pre-bake 16 quantized snow-ground rows x 8 variants so each snowy land tile is ONE opaque drawImage!
    sactx.clearRect(0, 0, snowAtlasCanvas.width, snowAtlasCanvas.height);
    for (let q = 1; q < 16; q++) {
      const cellSnow = q / 15;
      const oy = q * S;
      for (let v = 0; v < 8; v++) {
        const ox = v * S;
        sactx.drawImage(atlasCanvas, v * S, ATLAS_ROW.GRASS * S, S, S, ox, oy, S, S);
        if (cellSnow < 0.26) {
          sactx.globalAlpha = 0.22 + ((cellSnow - 0.05) / 0.21) * 0.36;
          sactx.fillStyle = SNOW_LUT_BASE[q];
          const h = tileHash(v * 19, q * 13);
          sactx.fillRect(ox + (h % 6), oy + ((h >>> 3) % 7), 7, 4);
          sactx.fillRect(ox + 4 + ((h >>> 6) % 7), oy + 7 + ((h >>> 9) % 6), 6, 3);
          sactx.fillStyle = SNOW_LUT_HI[q];
          sactx.fillRect(ox + 2 + ((h >>> 4) % 9), oy + 2 + ((h >>> 7) % 10), 4, 2);
          sactx.globalAlpha = 1.0;
        } else if (cellSnow < 0.66) {
          const tMid = (cellSnow - 0.26) / 0.40;
          sactx.globalAlpha = 0.58 + tMid * 0.40;
          sactx.drawImage(atlasCanvas, v * S, ATLAS_ROW.SNOW_MID * S, S, S, ox, oy, S, S);
          if (tMid > 0.52) {
            sactx.globalAlpha = Math.min(1.0, (tMid - 0.52) * 1.15);
            sactx.drawImage(atlasCanvas, v * S, ATLAS_ROW.SNOW_DEEP * S, S, S, ox, oy, S, S);
          }
          sactx.globalAlpha = 1.0;
        } else {
          const tDeep = (cellSnow - 0.66) / 0.34;
          sactx.globalAlpha = Math.min(1.0, 0.90 + tDeep * 0.10);
          sactx.drawImage(atlasCanvas, v * S, ATLAS_ROW.SNOW_DEEP * S, S, S, ox, oy, S, S);
          sactx.globalAlpha = 1.0;
        }
      }
    }

    // Pre-bake 4 bare winter hardwood limb variants x 4 snow tiers (0=bare, 1=frost, 2=mid snow, 3=heavy snow)
    wtctx.clearRect(0, 0, winterTreeCanvas.width, winterTreeCanvas.height);
    for (let sTier = 0; sTier < 4; sTier++) {
      const oy = sTier * W_TREE_CELL + 4;
      for (let v = 0; v < 4; v++) {
        const ox = v * W_TREE_CELL + 4;
        const cx = ox + S * 0.5;
        const baseY = oy + S - 2;
        const lean = (v & 1) ? 1.2 : -1.2;
        const spread = (v & 2) ? 0.5 : -0.3;

        wtctx.strokeStyle = '#2b1e16';
        wtctx.lineWidth = 1.6;
        wtctx.beginPath();
        wtctx.moveTo(cx, baseY - 5.5);
        wtctx.lineTo(cx - 4.8 - spread, oy + 4.2);
        wtctx.moveTo(cx, baseY - 5.5);
        wtctx.lineTo(cx + 4.8 + spread, oy + 4.0);
        wtctx.moveTo(cx, baseY - 6);
        wtctx.lineTo(cx + lean, oy + 1.2);
        wtctx.stroke();

        wtctx.strokeStyle = '#3d2c20';
        wtctx.lineWidth = 1.0;
        wtctx.beginPath();
        wtctx.moveTo(cx - 2.5, oy + 6.4);
        wtctx.lineTo(cx - 5.8 - spread, oy + 2.2);
        wtctx.moveTo(cx - 2.8, oy + 5.6);
        wtctx.lineTo(cx - 1.6, oy + 1.4);
        wtctx.moveTo(cx + 2.6, oy + 6.2);
        wtctx.lineTo(cx + 5.8 + spread, oy + 2.0);
        wtctx.moveTo(cx + 2.4, oy + 5.4);
        wtctx.lineTo(cx + 1.8, oy + 1.5);
        wtctx.stroke();

        if (sTier > 0) {
          const treeSnow = sTier === 1 ? 0.25 : (sTier === 2 ? 0.55 : 0.90);
          wtctx.globalAlpha = Math.min(0.95, 0.28 + treeSnow * 0.70);
          wtctx.strokeStyle = SNOW_LUT_HI[Math.min(15, sTier * 5)];
          wtctx.lineWidth = sTier >= 3 ? 1.8 : 1.2;
          wtctx.beginPath();
          wtctx.moveTo(cx - 1.0, baseY - 6.4);
          wtctx.lineTo(cx - 4.6 - spread, oy + 3.6);
          wtctx.moveTo(cx + 1.0, baseY - 6.4);
          wtctx.lineTo(cx + 4.6 + spread, oy + 3.4);
          wtctx.stroke();
          if (sTier >= 2) {
            wtctx.fillStyle = SNOW_LUT_HI[15];
            wtctx.fillRect(cx - 1.5, baseY - 7.2, 3.0, 1.8);
          }
          wtctx.globalAlpha = 1.0;
        }
      }
    }
  }

  function ensureSeasonalAtlas(worldRef) {
    if (!worldRef) return;
    const season = worldRef.season || 'Spring';
    const prog = worldRef.seasonProgress || 0;
    const snow = worldRef.snowCover || 0;
    const bucket = (season === 'Autumn' || season === 'Spring') ? ((prog * 4) | 0) : 0;
    const snowBucket = Math.min(5, Math.max(0, Math.round(snow * 5)));
    const tickReady = App.lastAtlasBakeTick < 0 || (worldRef.tickCount - App.lastAtlasBakeTick) >= 120;
    if (season !== App.lastBakedSeason || (tickReady && (bucket !== App.lastBakedSeasonBucket || snowBucket !== App.lastBakedSnowBucket))) {
      App.lastBakedSeason = season;
      App.lastBakedSeasonBucket = bucket;
      App.lastBakedSnowBucket = snowBucket;
      App.lastAtlasBakeTick = worldRef.tickCount;
      bakeTileAtlas(season, prog, snow);
      // Refresh row 0 frozen grass base inside snowAtlasCanvas when season grass shifts
      const S = S0;
      for (let q = 1; q < 7; q++) {
        const cellSnow = q / 15;
        const oy = q * S;
        for (let v = 0; v < 8; v++) {
          const ox = v * S;
          sactx.drawImage(atlasCanvas, v * S, ATLAS_ROW.GRASS * S, S, S, ox, oy, S, S);
          if (cellSnow < 0.26) {
            sactx.globalAlpha = 0.22 + ((cellSnow - 0.05) / 0.21) * 0.36;
            sactx.fillStyle = SNOW_LUT_BASE[q];
            const h = tileHash(v * 19, q * 13);
            sactx.fillRect(ox + (h % 6), oy + ((h >>> 3) % 7), 7, 4);
            sactx.fillRect(ox + 4 + ((h >>> 6) % 7), oy + 7 + ((h >>> 9) % 6), 6, 3);
            sactx.fillStyle = SNOW_LUT_HI[q];
            sactx.fillRect(ox + 2 + ((h >>> 4) % 9), oy + 2 + ((h >>> 7) % 10), 4, 2);
            sactx.globalAlpha = 1.0;
          } else {
            const tMid = (cellSnow - 0.26) / 0.40;
            sactx.globalAlpha = 0.58 + tMid * 0.40;
            sactx.drawImage(atlasCanvas, v * S, ATLAS_ROW.SNOW_MID * S, S, S, ox, oy, S, S);
            sactx.globalAlpha = 1.0;
          }
        }
      }
      if (App.lastTerrainBakeTick >= 0) {
        App._atlasDirtyForTerrain = true;
      }
    }
  }

  function initSimulation(archetypeOrOpts = null, activePerksArg = null) {
    if (Sim.Audio && Sim.Audio.resetAmbience) Sim.Audio.resetAmbience();
    if (App.scrubCanvasWrap) App.scrubCanvasWrap();
    logEl.innerHTML = '';
    if (App.hideEurekaToast) App.hideEurekaToast();
    const isOptsObj = Boolean(archetypeOrOpts && typeof archetypeOrOpts === 'object');
    const opts = isOptsObj ? archetypeOrOpts : null;
    const archSel = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('map-archetype-select') : null;
    const requestedArch = (opts && typeof opts.mapArchetype === 'string' && opts.mapArchetype)
      ? opts.mapArchetype
      : ((typeof archetypeOrOpts === 'string' && archetypeOrOpts)
        ? archetypeOrOpts
        : ((archSel && archSel.value) ? archSel.value : 'random'));
    const requestedSeed = (opts && opts.seed != null) ? String(opts.seed).trim() : '';
    const requestedVibe = (opts && opts.vibe === 'high_drama') ? 'high_drama' : 'standard';
    const attractMode = Boolean(opts && opts.attractMode);
    const surveyBeforeSpawn = Boolean(opts && opts.surveyBeforeSpawn && !attractMode);
    const activePerks = isOptsObj ? (opts.activePerks || null) : activePerksArg;
    if (!attractMode && archSel) {
      archSel.value = requestedArch;
    }

    const spawnValleyFounders = (spawnOpts) => {
      const sVibe = (spawnOpts && spawnOpts.vibe === 'high_drama') ? 'high_drama' : 'standard';
      const sPerks = spawnOpts ? spawnOpts.activePerks : null;
      const sAttract = Boolean(spawnOpts && spawnOpts.attractMode);
      let spawned = 0;
      let sumSpawnX = 0;
      let sumSpawnY = 0;
      const mainCastCount = cfg.MAIN_CAST_INITIAL || 12;
      const targetInitial = cfg.INITIAL_NPCS || 26;
      const spawnSpots = App.world.pickFoundingSpawnTiles ? App.world.pickFoundingSpawnTiles(targetInitial) : [];
      for (let si = 0; si < spawnSpots.length && spawned < targetInitial; si++) {
        const sp = spawnSpots[si];
        const wantGender = (spawned % 2 === 0) ? 'F' : 'M';
        const pickedName = Sim.pickUniqueName ? Sim.pickUniqueName(App.npcs, App.world, { isFounderOrMigrant: true, gender: wantGender }) : cfg.NAMES[spawned % cfg.NAMES.length];
        const isFemale = (Sim.Appearances && Sim.Appearances.getGenderForName) ? (Sim.Appearances.getGenderForName(pickedName) === 'F' ? 1 : 0) : (wantGender === 'F' ? 1 : 0);
        const isCommonfolk = spawned >= mainCastCount;
        App.npcs.push(new Sim.NPC(spawned + 1, pickedName, sp.x, sp.y, isCommonfolk ? { isCommonfolk: true, isFemale } : { isFemale }));
        sumSpawnX += sp.x;
        sumSpawnY += sp.y;
        spawned++;
      }
      if (spawned > 0) {
        if (App.world.seedInitialAcquaintanceJitter) App.world.seedInitialAcquaintanceJitter(App.npcs);
        const cx = (sumSpawnX / spawned) + 0.5;
        const cy = (sumSpawnY / spawned) + 0.5;
        App.attractAnchorX = cx;
        App.attractAnchorY = cy;
        App.camera.zoom = sAttract ? 1.65 : 1.6;
        clampCamera();
        App.camera.x = cx - App.camera.w * 0.5;
        App.camera.y = cy - App.camera.h * 0.5;
        clampCamera();
        syncCameraUi();
      }
      const mainLen = Math.min(mainCastCount, App.npcs.length);
      if (Sim.balanceMainCastFounders) {
        Sim.balanceMainCastFounders(App.world, App.npcs, mainLen);
      } else {
        for (let i = 0; i < mainLen; i++) App.npcs[i].refreshCalling(App.world, App.npcs, false);
      }
      if (Sim.ensureStartingFestiveCommonfolk) {
        Sim.ensureStartingFestiveCommonfolk(App.npcs);
      }
      if (sVibe === 'high_drama' && App.world.applyStartingVibe) {
        App.world.applyStartingVibe(sVibe, App.npcs);
      }
      if (sPerks && App.world.applyMetaPerks) {
        App.world.applyMetaPerks(sPerks, App.npcs);
      }
      return { spawned, mainLen };
    };
    App.spawnValleyFounders = spawnValleyFounders;

    const createValley = () => {
      const prevPeak = (!attractMode && Sim.Meta && Sim.Meta.getLastRunPeakDay) ? Sim.Meta.getLastRunPeakDay() : 0;
      const suppressEarlyGuestRoll = prevPeak > 0 && prevPeak < 10;
      const isCustomSeed = requestedSeed.length > 0;
      if (!attractMode && Sim.Meta && Sim.Meta.setLastRunPeakDay) {
        Sim.Meta.setLastRunPeakDay(1);
      }
      App.world = new Sim.World(null, {
        mapArchetype: requestedArch,
        seed: requestedSeed,
        isCustomSeed,
        suppressEarlyGuestRoll,
        vibe: requestedVibe
      });
      App.world.setChronicleListener(onChronicleEvent);
      App.world.onEurekaEvent = (a, b, c) => {
        if (a && typeof a === 'object') {
          if (App.spawnEurekaRing) App.spawnEurekaRing(a.x, a.y, a.npcId || 0);
          if (App.showEurekaToast) App.showEurekaToast(a);
        } else if (typeof a === 'number' && typeof b === 'number') {
          if (App.spawnEurekaRing) App.spawnEurekaRing(a, b, c || 0);
        }
      };
      App.npcs = [];
      App.world._npcsRef = App.npcs;
      App.world.npcs = App.npcs;
      App.world.crossroadsUiAttached = !attractMode && !App.inMainMenu;
      if (Sim.Logger) {
        Sim.Logger.reset(App.world);
      }
      if (App.clearSelection) {
        App.clearSelection();
      }
      App.hoverX = -1;
      App.hoverY = -1;
      App.hoverIsProp = false;
      App.hoverIsResource = false;
      App.hoverPropKind = '';
      resetCamera();
      hideTileHoverTooltip();
      App.tickAccumulator = 0;
      App.lastBakedSeason = '';
      App.lastBakedSeasonBucket = -1;
      App.lastBakedSnowBucket = -1;
      App.lastAtlasBakeTick = -99;
      App.lastTerrainBakeTick = -99;
      App.lastTerrainBakeMs = 0;
      App.lastTerrainSeason = '';
      App.rosterRowCache = Object.create(null);
      App.commonfolkRowCache = Object.create(null);
      App.rosterEmptyEl = null;
      App.rosterClanFilter = 0;
      App._rosterClanBarSig = '';
      if (rosterListEl) rosterListEl.innerHTML = '';
      const cfListReset = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('roster-commonfolk-list') : null;
      if (cfListReset) cfListReset.innerHTML = '';
      clearParticles();
      if (clearFloatingLabels) clearFloatingLabels();
      if (clearZoneFlashes) clearZoneFlashes();
      if (clearTomatoFx) clearTomatoFx();
      clearPings();
      clearDeathMarkers();
      if (clearEurekaRings) clearEurekaRings();

      if (surveyBeforeSpawn) {
        App.world.surveyMode = true;
        App._surveyPendingOpts = { seed: requestedSeed, vibe: requestedVibe, activePerks, attractMode: false };
        App.attractAnchorX = (App.world.spawnAnchorX || (App.world.w >> 1)) + 0.5;
        App.attractAnchorY = (App.world.spawnAnchorY || (App.world.h >> 1)) + 0.5;
        App.camera.zoom = 1.25;
        clampCamera();
        App.camera.x = App.attractAnchorX - App.camera.w * 0.5;
        App.camera.y = App.attractAnchorY - App.camera.h * 0.5;
        clampCamera();
        syncCameraUi();
        App.simSpeed = 0;
        App.zoningBarOpen = true;
        return { spawned: 0, mainLen: 0 };
      }
      App._surveyPendingOpts = null;
      return spawnValleyFounders({ vibe: requestedVibe, activePerks, attractMode });
    };

    const { spawned, mainLen } = Sim.withSeededRandom
      ? Sim.withSeededRandom(requestedSeed, createValley)
      : createValley();

    App.isAttractWorld = attractMode;
    if (attractMode) {
      App.simSpeed = 1;
      App.attractPhase = 0;
    }

    if (!attractMode && !surveyBeforeSpawn && Sim.Meta) {
      Sim.Meta.incrementStat('worldsStarted', 1);
      for (let i = 0; i < App.npcs.length; i++) {
        const fn = App.npcs[i];
        if (!fn) continue;
        if (fn.calling) Sim.Meta.discoverCalling(fn.calling, { world: App.world, silent: true });
        if (Array.isArray(fn.traits)) {
          for (let ti = 0; ti < fn.traits.length; ti++) {
            Sim.Meta.discoverTrait(fn.traits[ti], { world: App.world, silent: true });
          }
        }
      }
      if (App.syncCodexDot) App.syncCodexDot();
    }
    if (Sim.Logger && !surveyBeforeSpawn) {
      Sim.Logger.recordDailySnapshot(App.world, App.npcs);
    }
    if (Sim.DVR && Sim.DVR.reset) {
      Sim.DVR.reset();
    }
    App.dvrMode = false;
    App.dvrPlaying = false;
    App.dvrView = null;
    App.dvrSelectedNpcId = 0;
    App.activeVignette = null;
    App.lastAutoSaveDay = App.world.day || 1;
    App._lastCrossroadsEventId = -1;
    App._lastCrossroadsScoutSig = '';
    if (App.updateVignettePillUi) App.updateVignettePillUi();
    if (App.renderCrossroadsOverlay) App.renderCrossroadsOverlay(true);
    if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
    if (App.syncSurveyBannerUi) App.syncSurveyBannerUi();
    if (surveyBeforeSpawn) {
      syncLiveSpeedButtons();
      addLog('Survey Mode active — paint districts, then click Summon Settlers.', 'season');
    } else {
      const archLabel = Sim.getMapArchetypeLabel ? Sim.getMapArchetypeLabel(App.world.mapArchetype) : 'Classic River Valley';
      addLog(`${mainLen} citizens and ${Math.max(0, spawned - mainLen)} commonfolk awaken in ${archLabel}.`, 'season');
    }
    renderInspector();
    renderRoster();
    renderWorldStats();
  }

  App.summonSurveySettlers = function summonSurveySettlers() {
    if (!App.world || !App.world.surveyMode) return false;
    const pOpts = App._surveyPendingOpts || { seed: App.world.worldSeed || '', vibe: App.world.startingVibe || 'standard', activePerks: null, attractMode: false };
    App.world.surveyMode = false;
    App._surveyPendingOpts = null;
    const doSpawn = () => App.spawnValleyFounders ? App.spawnValleyFounders(pOpts) : { spawned: 0, mainLen: 0 };
    const { spawned, mainLen } = (Sim.withSeededRandom && pOpts.seed)
      ? Sim.withSeededRandom(pOpts.seed + '_founders', doSpawn)
      : doSpawn();
    if (Sim.Meta) {
      Sim.Meta.incrementStat('worldsStarted', 1);
      for (let i = 0; i < App.npcs.length; i++) {
        const fn = App.npcs[i];
        if (!fn) continue;
        if (fn.calling) Sim.Meta.discoverCalling(fn.calling, { world: App.world, silent: true });
        if (Array.isArray(fn.traits)) {
          for (let ti = 0; ti < fn.traits.length; ti++) {
            Sim.Meta.discoverTrait(fn.traits[ti], { world: App.world, silent: true });
          }
        }
      }
      if (App.syncCodexDot) App.syncCodexDot();
    }
    if (Sim.Logger) Sim.Logger.recordDailySnapshot(App.world, App.npcs);
    App.zoningTool = '';
  App.playerActionTool = '';
  App.lastPlayerTomatoMs = 0;
  App.lastPlayerStokeMs = 0;
  App.executeDivineSmiteOnNpc = function executeDivineSmiteOnNpc(target) {
    if (!target || !App.world || !App.world.triggerDivineSmite) return { ok: false };
    const res = App.world.triggerDivineSmite(target, App.npcs, App.addLog);
    if (res && res.ok) {
      if (App.spawnFloatingLabel) App.spawnFloatingLabel(res.x + 0.5, res.y - 0.15, 'SMITTEN!', '#bae6fd', 1400, '#0c4a6e');
      if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('smite_thunder');
      App.playerActionTool = '';
      if (App.syncDecreesToolbarUi) App.syncDecreesToolbarUi();
      if (App.renderInspector) App.renderInspector();
      updateCanvasCursor();
    }
    return res;
  };
    App.simSpeed = getDefaultSimSpeed();
    syncLiveSpeedButtons();
    if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
    if (App.syncSurveyBannerUi) App.syncSurveyBannerUi();
    const archLabel = Sim.getMapArchetypeLabel ? Sim.getMapArchetypeLabel(App.world.mapArchetype) : 'Classic River Valley';
    addLog(`${mainLen} citizens and ${Math.max(0, spawned - mainLen)} commonfolk awaken in ${archLabel}.`, 'season');
    updateHUD();
    renderInspector();
    renderRoster();
    renderWorldStats();
    return true;
  };

  App.applyLoadedSave = function applyLoadedSave(saveObj) {
    if (!Sim.Save || !Sim.Save.deserialize) return false;
    if (Sim.Audio && Sim.Audio.resetAmbience) Sim.Audio.resetAmbience();
    const loaded = Sim.Save.deserialize(saveObj);
    App.world = loaded.world;
    App.npcs = loaded.npcs;
    App.world.setChronicleListener(onChronicleEvent);
    App.world.onEurekaEvent = (a, b, c) => {
      if (a && typeof a === 'object') {
        if (App.spawnEurekaRing) App.spawnEurekaRing(a.x, a.y, a.npcId || 0);
        if (App.showEurekaToast) App.showEurekaToast(a);
      } else if (typeof a === 'number' && typeof b === 'number') {
        if (App.spawnEurekaRing) App.spawnEurekaRing(a, b, c || 0);
      }
    };
    App.world._npcsRef = App.npcs;
    App.world.npcs = App.npcs;
    App.world.crossroadsUiAttached = !App.inMainMenu;
    App._lastCrossroadsEventId = -1;
    App._lastCrossroadsScoutSig = '';
    if (App.clearSelection) App.clearSelection();
    App.dvrMode = false;
    App.dvrPlaying = false;
    App.dvrView = null;
    App.dvrSelectedNpcId = 0;
    App.lastAutoSaveDay = App.world.day || 1;
    App.tickAccumulator = 0;
    App.lastTerrainBakeTick = -99;
    App.lastTerrainBakeMs = 0;
    App.lastTerrainSeason = '';
    if (clearTomatoFx) clearTomatoFx();
    App.rosterRowCache = Object.create(null);
    App.commonfolkRowCache = Object.create(null);
    App.rosterEmptyEl = null;
    if (rosterListEl) rosterListEl.innerHTML = '';
    if (App.rebuildChronicleDOM) App.rebuildChronicleDOM();
    if (Sim.DVR && Sim.DVR.reset) Sim.DVR.reset();
    App.activeVignette = null;
    if (App.updateVignettePillUi) App.updateVignettePillUi();
    if (App.renderCrossroadsOverlay) App.renderCrossroadsOverlay(true);
    App.zoningTool = '';
  App.playerActionTool = '';
  App.lastPlayerTomatoMs = 0;
  App.lastPlayerStokeMs = 0;
  App.executeDivineSmiteOnNpc = function executeDivineSmiteOnNpc(target) {
    if (!target || !App.world || !App.world.triggerDivineSmite) return { ok: false };
    const res = App.world.triggerDivineSmite(target, App.npcs, App.addLog);
    if (res && res.ok) {
      if (App.spawnFloatingLabel) App.spawnFloatingLabel(res.x + 0.5, res.y - 0.15, 'SMITTEN!', '#bae6fd', 1400, '#0c4a6e');
      if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('smite_thunder');
      App.playerActionTool = '';
      if (App.syncDecreesToolbarUi) App.syncDecreesToolbarUi();
      if (App.renderInspector) App.renderInspector();
      updateCanvasCursor();
    }
    return res;
  };
    if (App.world && App.world.surveyMode) {
      App.simSpeed = 0;
      syncLiveSpeedButtons();
    }
    if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
    if (App.syncSurveyBannerUi) App.syncSurveyBannerUi();
    clampCamera();
    syncCameraUi();
    renderInspector();
    renderRoster();
    renderWorldStats();
    updateHUD();
    return true;
  };

  function stepSimulation() {
    if (!App.world || App.world.surveyMode) return;
    App.world.step();
    for (let i = 0; i < App.npcs.length; i++) {
      App.npcs[i].step(App.world, App.npcs, addLog);
    }
    if (App.world.day > (App.lastAutoSaveDay || 1)) {
      App.lastAutoSaveDay = App.world.day;
      if (!App.inMainMenu && !App.isAttractWorld) {
        if (Sim.Meta) Sim.Meta.incrementStat('daysSurvived', 1);
        if (Sim.Save && Sim.Save.saveToSlot) {
          const wRef = App.world;
          const nRef = App.npcs;
          setTimeout(() => {
            if (App.world === wRef && !App.isAttractWorld) {
              Sim.Save.saveToSlot('autosave', wRef, nRef, 'Midnight Auto-Save').catch(() => {});
            }
          }, 0);
        }
      }
    }
    reconcileTrackedNpcDeaths();
  }

  canvas.addEventListener('wheel', (e) => {
    if (!App.world || App.inMainMenu || e.target !== canvas) return;
    e.preventDefault();
    const pt = screenToWorld(e.clientX, e.clientY);
    if (!pt) return;
    const cam = App.camera;
    const worldTileX = cam.x + (pt.canvasX / S0) / cam.zoom;
    const worldTileY = cam.y + (pt.canvasY / S0) / cam.zoom;
    const dy = Math.max(-180, Math.min(180, e.deltaY));
    let nextZoom = Math.max(1.0, Math.min(4.5, cam.zoom * Math.exp(-dy * 0.0015)));
    if (nextZoom <= 1.01 && e.deltaY > 0) nextZoom = 1.0;
    cam.zoom = nextZoom;
    cam.panTargetX = null;
    cam.panTargetY = null;
    cam.x = worldTileX - (pt.canvasX / S0) / cam.zoom;
    cam.y = worldTileY - (pt.canvasY / S0) / cam.zoom;
    clampCamera();
    syncCameraUi();
    if (!App._tutCamNotified) {
      App._tutCamNotified = true;
      if (Sim.Tutorial && Sim.Tutorial.onAction) Sim.Tutorial.onAction('camera_pan');
    }

    const after = screenToWorld(e.clientX, e.clientY);
    if (after) {
      App.hoverClientX = e.clientX;
      App.hoverClientY = e.clientY;
      if (after.tx !== App.hoverX || after.ty !== App.hoverY) {
        App.hoverX = after.tx;
        App.hoverY = after.ty;
        updateTileHoverTooltip(after.tx, after.ty, e.clientX, e.clientY);
      } else if (App.hoverHasTooltip) {
        positionTileHoverTooltip(e.clientX, e.clientY);
      }
    }
  }, { passive: false });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (App.inMainMenu) return;
    if (App.lineDrag && App.lineDrag.active) {
      App.cancelLineDrag();
      dragState.suppressClick = true;
      return;
    }
    if (App.decorRemoveDrag && App.decorRemoveDrag.active) {
      App.cancelDecorRemoveDrag();
      dragState.suppressClick = true;
      return;
    }
    if (App.zoneDrag && App.zoneDrag.active && App.zoneDrag.button === 0) {
      App.cancelZoneDrag();
      dragState.suppressClick = true;
      return;
    }
    if (App.zoningTool || (App.zoneDrag && App.zoneDrag.active)) {
      return;
    }
    if (App.placementTool) {
      App.placementTool = '';
      App.movingPropId = 0;
      if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    if (App.inMainMenu) return;
    dragState.suppressClick = false;
    if ((App.lineDrag && App.lineDrag.active) && e.button === 2) {
      e.preventDefault();
      App.cancelLineDrag();
      dragState.suppressClick = true;
      return;
    }
    if ((App.decorRemoveDrag && App.decorRemoveDrag.active) && e.button === 2) {
      e.preventDefault();
      App.cancelDecorRemoveDrag();
      dragState.suppressClick = true;
      return;
    }
    if (e.button === 0 && !App.dvrMode && App.world &&
        (App.placementTool === 'player_road' || App.placementTool === 'decor_fence')) {
      const pt = screenToWorld(e.clientX, e.clientY);
      if (pt) {
        e.preventDefault();
        dragState.suppressClick = true;
        App.beginLineDrag(pt.tx, pt.ty, App.placementTool);
        return;
      }
    }
    if (e.button === 0 && !App.dvrMode && App.world && App.placementTool === 'remove_decor') {
      const pt = screenToWorld(e.clientX, e.clientY);
      if (pt) {
        e.preventDefault();
        dragState.suppressClick = true;
        App.beginDecorRemoveDrag(pt.tx, pt.ty);
        return;
      }
    }
    if (App.zoneDrag && App.zoneDrag.active && App.zoneDrag.button === 0 && e.button === 2) {
      e.preventDefault();
      App.cancelZoneDrag();
      dragState.suppressClick = true;
      return;
    }
    if (App.zoningTool && !App.dvrMode && App.world) {
      const pt = screenToWorld(e.clientX, e.clientY);
      if (pt) {
        if (e.button === 0 && !App.zoneDrag.active) {
          e.preventDefault();
          dragState.suppressClick = true;
          App.beginZoneDrag(pt.tx, pt.ty, App.zoningTool, false);
          return;
        }
        if (e.button === 2 && !App.zoneDrag.active) {
          e.preventDefault();
          dragState.suppressClick = true;
          App.beginZoneDrag(pt.tx, pt.ty, App.zoningTool, true);
          return;
        }
      }
    }
    if (e.button === 2 || e.button === 1) {
      e.preventDefault();
      dragState.pending = true;
      dragState.active = true;
      dragState.button = e.button;
      dragState.startClientX = e.clientX;
      dragState.startClientY = e.clientY;
      dragState.startCamX = App.camera.x;
      dragState.startCamY = App.camera.y;
      hideTileHoverTooltip();
      updateCanvasCursor();
    } else if (e.button === 0 && canPanCamera()) {
      const lb = (App.viewMode === 'danger' || App.viewMode === 'turf') ? App.legendHitBox : null;
      if (lb) {
        const pt = screenToWorld(e.clientX, e.clientY);
        if (pt && pt.canvasX >= lb.x && pt.canvasX <= lb.x + lb.w && pt.canvasY >= lb.y && pt.canvasY <= lb.y + lb.h) {
          return;
        }
      }
      dragState.pending = true;
      dragState.active = false;
      dragState.button = 0;
      dragState.startClientX = e.clientX;
      dragState.startClientY = e.clientY;
      dragState.startCamX = App.camera.x;
      dragState.startCamY = App.camera.y;
    }
  });

  if (window.addEventListener) {
    window.addEventListener('contextmenu', (e) => {
      if (App.zoningTool || (App.zoneDrag && App.zoneDrag.active) ||
          (App.lineDrag && App.lineDrag.active) || (App.decorRemoveDrag && App.decorRemoveDrag.active)) {
        e.preventDefault();
      }
      if (App.lineDrag && App.lineDrag.active) {
        App.cancelLineDrag();
        dragState.suppressClick = true;
      }
      if (App.decorRemoveDrag && App.decorRemoveDrag.active) {
        App.cancelDecorRemoveDrag();
        dragState.suppressClick = true;
      }
      if (App.zoneDrag && App.zoneDrag.active && App.zoneDrag.button === 0) {
        App.cancelZoneDrag();
        dragState.suppressClick = true;
      }
    });
    window.addEventListener('mousemove', (e) => {
      if ((App.lineDrag && App.lineDrag.active) && App.world) {
        const pt = screenToWorld(e.clientX, e.clientY);
        if (pt) {
          App.updateLineDrag(pt.tx, pt.ty);
        } else {
          const rect = canvas.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
            const cy = (e.clientY - rect.top) * (canvas.height / rect.height);
            const gx = Math.floor(App.camera.x + cx / (S0 * App.camera.zoom));
            const gy = Math.floor(App.camera.y + cy / (S0 * App.camera.zoom));
            App.updateLineDrag(gx, gy);
          }
        }
        return;
      }
      if ((App.decorRemoveDrag && App.decorRemoveDrag.active) && App.world) {
        const pt = screenToWorld(e.clientX, e.clientY);
        if (pt) {
          App.updateDecorRemoveDrag(pt.tx, pt.ty);
        } else {
          const rect = canvas.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
            const cy = (e.clientY - rect.top) * (canvas.height / rect.height);
            const gx = Math.floor(App.camera.x + cx / (S0 * App.camera.zoom));
            const gy = Math.floor(App.camera.y + cy / (S0 * App.camera.zoom));
            App.updateDecorRemoveDrag(gx, gy);
          }
        }
        return;
      }
      if (App.zoneDrag && App.zoneDrag.active && App.world) {
        const pt = screenToWorld(e.clientX, e.clientY);
        if (pt) {
          App.updateZoneDrag(pt.tx, pt.ty);
        } else {
          const rect = canvas.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
            const cy = (e.clientY - rect.top) * (canvas.height / rect.height);
            const gx = Math.floor(App.camera.x + cx / (S0 * App.camera.zoom));
            const gy = Math.floor(App.camera.y + cy / (S0 * App.camera.zoom));
            App.updateZoneDrag(gx, gy);
          }
        }
        return;
      }
      if (!dragState.pending && !dragState.active) return;
      const screenDx = e.clientX - dragState.startClientX;
      const screenDy = e.clientY - dragState.startClientY;
      const travel = Math.hypot(screenDx, screenDy);

      if (!dragState.active) {
        if (travel < DRAG_THRESHOLD_PX) return;
        dragState.active = true;
        if (dragState.button === 0) dragState.suppressClick = true;
        hideTileHoverTooltip();
        if (App.camera.followNpcId > 0) setFollowNpc(0);
        updateCanvasCursor();
      }

      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const dCanvasX = screenDx * scaleX;
      const dCanvasY = screenDy * scaleY;
      const cam = App.camera;
      if (travel > 2 && cam.followNpcId > 0) {
        setFollowNpc(0);
      }
      cam.panTargetX = null;
      cam.panTargetY = null;
      cam.x = dragState.startCamX - (dCanvasX / cam.zoom) / S0;
      cam.y = dragState.startCamY - (dCanvasY / cam.zoom) / S0;
      clampCamera();
      syncCameraUi();
      if (!App._tutCamNotified) {
        App._tutCamNotified = true;
        if (Sim.Tutorial && Sim.Tutorial.onAction) Sim.Tutorial.onAction('camera_pan');
      }
    });

    const endCameraDrag = (fromBlur) => {
      if (dragState.active && dragState.button === 0) {
        dragState.suppressClick = true;
      }
      dragState.pending = false;
      dragState.active = false;
      dragState.button = -1;
      updateCanvasCursor();
      if (fromBlur) {
        dragState.suppressClick = false;
      }
      panKeys.up = false;
      panKeys.down = false;
      panKeys.left = false;
      panKeys.right = false;
    };
    window.addEventListener('mouseup', (e) => {
      if (App.lineDrag && App.lineDrag.active && (!e || e.button === 0)) {
        App.commitLineDrag();
      }
      if (App.decorRemoveDrag && App.decorRemoveDrag.active && (!e || e.button === 0)) {
        App.commitDecorRemoveDrag();
      }
      if (App.zoneDrag && App.zoneDrag.active && (!e || e.button === App.zoneDrag.button)) {
        const wasRightErase = Boolean(App.zoneDrag.eraseActive);
        const dragMode = App.zoneDrag.mode;
        App.commitZoneDrag();
        if (!App.inMainMenu && Sim.Tutorial && Sim.Tutorial.onAction) {
          Sim.Tutorial.onAction(wasRightErase ? 'zone_right_drag' : 'zone_left_drag', { mode: dragMode });
        }
      }
      endCameraDrag(false);
    });
    window.addEventListener('blur', () => {
      App.cancelLineDrag();
      App.cancelDecorRemoveDrag();
      App.cancelZoneDrag();
      endCameraDrag(true);
    });
  }

  canvas.addEventListener('mousemove', (e) => {
    if (!App.world || App.inMainMenu || dragState.active) return;
    const pt = screenToWorld(e.clientX, e.clientY);
    if (!pt) return;
    const { canvasX, canvasY, gx: wgx, gy: wgy, tx: gx, ty: gy } = pt;

    if (App.dvrMode && App.dvrView) {
      let bestId = 0;
      let bestD = 1.35;
      for (let i = 0; i < App.dvrView.npcCount; i++) {
        const vn = App.dvrView.npcs[i];
        if (!vn || !vn.alive || vn.inLodging) continue;
        const d = Math.hypot((vn.rx + 0.5) - wgx, (vn.ry + 0.5) - wgy);
        if (d < bestD) { bestD = d; bestId = vn.id; }
      }
      App.dvrHoverNpcId = bestId;
      hideTileHoverTooltip();
      return;
    }

    const lb = (App.viewMode === 'danger' || App.viewMode === 'turf') ? App.legendHitBox : null;
    const overLegend = Boolean(lb && canvasX >= lb.x && canvasX <= lb.x + lb.w && canvasY >= lb.y && canvasY <= lb.y + lb.h);
    let hoverChunk = '';
    if (!overLegend && App.frontierSignHits) {
      const worldPxX = wgx * S0;
      const worldPxY = wgy * S0;
      for (let hi = 0; hi < App.frontierSignHits.length; hi++) {
        const fh = App.frontierSignHits[hi];
        if (!fh || !fh.active) continue;
        if (worldPxX >= fh.x && worldPxX <= fh.x + fh.w && worldPxY >= fh.y && worldPxY <= fh.y + fh.h) {
          hoverChunk = fh.chunkId;
          break;
        }
      }
    }
    if (hoverChunk !== App.hoverFrontierChunkId) {
      App.hoverFrontierChunkId = hoverChunk;
      updateCanvasCursor();
    }
    if (overLegend !== App.legendHovered) {
      App.legendHovered = overLegend;
      updateCanvasCursor();
    }
    if (overLegend) {
      hideTileHoverTooltip();
      App.hoverX = -1;
      App.hoverY = -1;
      return;
    }

    App.hoverClientX = e.clientX;
    App.hoverClientY = e.clientY;

    // Preserve 144 FPS: only run getTileOwnershipInfo & DOM update when hovered grid coordinates (gx, gy) actually change!
    if (gx === App.hoverX && gy === App.hoverY) {
      if (App.hoverHasTooltip) {
        positionTileHoverTooltip(e.clientX, e.clientY);
      }
      return;
    }
    App.hoverX = gx;
    App.hoverY = gy;
    const hp = App.getInteractivePropAt ? App.getInteractivePropAt(gx, gy) : null;
    const isProp = Boolean(hp);
    App.hoverPropKind = hp ? hp.kind : '';
    if (isProp !== App.hoverIsProp) {
      App.hoverIsProp = isProp;
      updateCanvasCursor();
    }
    updateTileHoverTooltip(gx, gy, e.clientX, e.clientY);
  });

  canvas.addEventListener('mouseleave', () => {
    App.hoverX = -1;
    App.hoverY = -1;
    App.hoverIsProp = false;
    App.hoverIsResource = false;
    App.hoverPropKind = '';
    App.legendHovered = false;
    updateCanvasCursor();
    hideTileHoverTooltip();
  });

  canvas.addEventListener('click', (e) => {
    if (App.inMainMenu) return;
    if (dragState.suppressClick) {
      dragState.suppressClick = false;
      return;
    }
    const pt = screenToWorld(e.clientX, e.clientY);
    if (!pt) return;
    const { canvasX, canvasY, gx, gy, tx, ty } = pt;

    // Collapsible Story View Legend toggle pill / header click
    const lb = (App.viewMode === 'danger' || App.viewMode === 'turf') ? App.legendHitBox : null;
    if (lb && canvasX >= lb.x && canvasX <= lb.x + lb.w && canvasY >= lb.y && canvasY <= lb.y + lb.h) {
      App.legendCollapsed = !App.legendCollapsed;
      try {
        localStorage.setItem(LEGEND_COLLAPSED_KEY, App.legendCollapsed ? '1' : '0');
      } catch (_) {}
      return;
    }

    // 0. DVR Replay read-only pawn picking
    if (App.dvrMode && App.dvrView) {
      let bestId = 0;
      let bestD = 1.45;
      for (let i = 0; i < App.dvrView.npcCount; i++) {
        const n = App.dvrView.npcs[i];
        if (!n || !n.alive || n.inLodging) continue;
        const d = Math.hypot((n.x + 0.5) - gx, (n.y + 0.5) - gy);
        if (d < bestD) { bestD = d; bestId = n.id; }
      }
      App.dvrSelectedNpcId = bestId;
      if (bestId === 0 && App.dvrView.world && App.dvrView.world.getFishingStructureAt && App.setSelection) {
        const fs = App.dvrView.world.getFishingStructureAt(tx, ty, App.dvrView.npcs);
        if (fs) {
          App.setSelection({ type: 'prop', kind: fs.kind, x: tx, y: ty });
        } else if (App.clearSelection) {
          App.clearSelection();
        }
      }
      if (inspectorEl) { inspectorEl._structKey = ''; inspectorEl._forceRebuild = true; }
      renderInspector();
      return;
    }

    // 0b. Player Placeables Toolbar (Civic & Fun props / Free Move / Demolish refund tool)
    if (App.placementTool && !App.dvrMode && App.world) {
      if (App.placementTool === 'move') {
        if (!App.movingPropId) {
          const prop = App.world.getPlayerPropAt ? App.world.getPlayerPropAt(tx, ty) : null;
          if (!prop) {
            if (App.showCivicFunStatus) App.showCivicFunStatus('Only player-placed civic props can be moved', 'warn');
            return;
          }
          const blk = App.world.getPlayerPropMoveBlockReason ? App.world.getPlayerPropMoveBlockReason(prop, App.npcs) : '';
          if (blk) {
            if (App.showCivicFunStatus) App.showCivicFunStatus(blk, 'error');
            return;
          }
          App.movingPropId = prop.id;
          if (App.showCivicFunStatus) App.showCivicFunStatus(`Click destination to move ${prop.name} (Free)`, 'warn');
        } else if (App.world.relocatePlayerProp) {
          const res = App.world.relocatePlayerProp(App.movingPropId, tx, ty, App.npcs, App.addLog);
          if (res && res.ok) {
            App.movingPropId = 0;
            if (App.selection && App.selection.type === 'prop' && res.prop && App.selectPropAt) {
              App.selectPropAt(res.prop.x0, res.prop.y0, false);
            }
            if (App.showCivicFunStatus && res.prop) {
              App.showCivicFunStatus(res.unchanged ? `${res.prop.name} stayed in place` : `Moved ${res.prop.name} (0 Marks)`, 'warn');
            }
          } else if (App.showCivicFunStatus) {
            App.showCivicFunStatus((res && res.reason) || 'Cannot move prop here', 'error');
          }
        }
      } else if (App.placementTool === 'remove_decor' || App.placementTool === 'player_road' || App.placementTool === 'decor_fence') {
        return;
      } else if (App.placementTool === 'demolish') {
        if (App.world.demolishPlayerPropAt) {
          App.world.demolishPlayerPropAt(tx, ty, App.npcs, App.addLog);
        }
      } else if (App.world.placePlayerProp) {
        const marksBefore = App.world.civicMarks || 0;
        const placed = App.world.placePlayerProp(App.placementTool, tx, ty, App.npcs, App.addLog);
        if (placed) {
          const spent = Math.max(0, marksBefore - (App.world.civicMarks || 0));
          if (App.triggerPropPlacementFeedback) {
            App.triggerPropPlacementFeedback(placed, spent);
          }
          if (!App.inMainMenu && Sim.Tutorial && Sim.Tutorial.onAction) {
            Sim.Tutorial.onAction('place_prop', { kind: App.placementTool });
          }
          const def = App.world.getPlaceableDef ? App.world.getPlaceableDef(App.placementTool) : null;
          const curCount = (def && App.world.countPlayerPropsByKind) ? App.world.countPlayerPropsByKind(App.placementTool) : 0;
          const effCost = App.world.getEffectivePlaceableCost ? App.world.getEffectivePlaceableCost(App.placementTool) : (def ? def.cost : 0);
          if (!def || (App.world.civicMarks || 0) < effCost || (def.maxCount && curCount >= def.maxCount)) {
            App.placementTool = '';
          }
        }
      }
      if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
      return;
    }

    // 0c. v2.8.18: Player-triggered targeting tools (Divine Smite, Toss Coin, Guard Patrol Surge)
    if (App.playerActionTool && !App.dvrMode && App.world) {
      if (App.playerActionTool === 'smite') {
        let hitTarget = null;
        let bestD = 1.75;
        for (let i = 0; i < App.npcs.length; i++) {
          const n = App.npcs[i];
          if (!n || !n.alive || n.isOffMap || n.inLodging) continue;
          const d = Math.hypot((n.rx + 0.5) - gx, (n.ry + 0.5) - gy);
          if (d < bestD) { bestD = d; hitTarget = n; }
        }
        if (hitTarget) App.executeDivineSmiteOnNpc(hitTarget);
      } else if (App.playerActionTool === 'coin' && App.world.tossShinyCoin) {
        const res = App.world.tossShinyCoin(tx, ty, App.npcs, App.addLog);
        if (res && res.ok) {
          if (App.spawnPlacementBurst) App.spawnPlacementBurst(tx, ty, 1, 1);
          if (App.spawnFloatingLabel) App.spawnFloatingLabel(tx + 0.5, ty - 0.1, 'Coin!', '#fde047', 1000);
          if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('coin_toss');
          App.playerActionTool = '';
          updateCanvasCursor();
        }
      } else if (App.playerActionTool === 'patrol_surge' && App.world.enactPatrolSurgeDecree) {
        const res = App.world.enactPatrolSurgeDecree(tx, ty, App.npcs, App.addLog);
        if (res && res.ok) {
          if (App.spawnFloatingLabel) App.spawnFloatingLabel(tx + 0.5, ty - 0.15, 'Patrol Surge (2d)', '#93c5fd', 1200, '#1e3a8a');
          if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('patrol_horn');
          App.playerActionTool = '';
          updateCanvasCursor();
        }
      }
      if (App.syncDecreesToolbarUi) App.syncDecreesToolbarUi();
      return;
    }

    // 0d. v2.9.2: Clickable Frontier Purchase Signs on misted perimeter edges
    if (App.world && !App.dvrMode && App.frontierSignHits && App.world.purchaseFrontierChunk) {
      const worldPxX = gx * S0;
      const worldPxY = gy * S0;
      for (let hi = 0; hi < App.frontierSignHits.length; hi++) {
        const fh = App.frontierSignHits[hi];
        if (!fh || !fh.active) continue;
        if (worldPxX >= fh.x && worldPxX <= fh.x + fh.w && worldPxY >= fh.y && worldPxY <= fh.y + fh.h) {
          const res = App.world.purchaseFrontierChunk(fh.chunkId, App.addLog);
          if (res && res.ok) {
            App.hoverFrontierChunkId = '';
            clampCamera();
            focusCameraOnTile(fh.cx, fh.cy);
            if (App.spawnPlacementBurst) App.spawnPlacementBurst(Math.round(fh.cx), Math.round(fh.cy), 2, 2);
            if (App.spawnFloatingLabel) App.spawnFloatingLabel(fh.cx, fh.cy - 0.5, `Unlocked ${res.chunk.name}!`, '#fde047', 1600, '#78350f');
            if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('place_prop');
            if (typeof updateHUD === 'function') updateHUD();
          } else if (res && res.reason === 'insufficient_marks') {
            if (App.spawnFloatingLabel) App.spawnFloatingLabel(fh.cx, fh.cy - 0.5, `Need ${res.cost - res.marks} more Marks`, '#fca5a5', 1200, '#7f1d1d');
          }
          return;
        }
      }
    }

    // 1. Direct hit on an NPC (tight radius)
    let closest = null;
    let bestDist = 1.35;
    for (let i = 0; i < App.npcs.length; i++) {
      const n = App.npcs[i];
      if (!n.alive || n.isOffMap || n.inLodging) continue;
      const d = Math.hypot((n.rx + 0.5) - gx, (n.ry + 0.5) - gy);
      if (d < bestDist) {
        bestDist = d;
        closest = n;
      }
    }

    if (closest) {
      if (closest.inPillory && App.world && App.world.throwPlayerTomato) {
        const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (nowMs - (App.lastPlayerTomatoMs || 0) >= 500) {
          App.lastPlayerTomatoMs = nowMs;
          App.world.throwPlayerTomato(closest, App.npcs, App.addLog);
          if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('tomato_splat');
        }
      }
      selectNpcById(closest.id, true);
      return;
    }

    // 1a. v2.8.18: Tactile "Poke the Glass" clicks on lit Hearth/Campfire or wild Berry Bush
    if (App.world && App.world.inBounds(tx, ty)) {
      const ct = App.world.grid[ty][tx];
      const T = cfg.TILES;
      if (ct && (ct.type === T.HEARTH || ct.type === T.CAMPFIRE) && (ct.fuel > 0 || ct.temp >= 30) && !ct.onFire) {
        const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (nowMs - (App.lastPlayerStokeMs || 0) >= 450 && App.world.stokeFireAt) {
          App.lastPlayerStokeMs = nowMs;
          const sr = App.world.stokeFireAt(tx, ty, App.npcs, App.addLog);
          if (sr && sr.ok) {
            if (App.spawnPlacementBurst) App.spawnPlacementBurst(tx, ty, 1, 1);
            if (App.spawnFloatingLabel) App.spawnFloatingLabel(tx + 0.5, ty - 0.1, 'Stoked!', '#fdba74', 900, '#7c2d12');
            if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('fire_stoke');
          }
        }
        return;
      }
      if (ct && ct.type === T.BERRY_BUSH && App.world.shakeBerryBushAt) {
        const br = App.world.shakeBerryBushAt(tx, ty, App.npcs, App.addLog);
        if (br && br.ok) {
          if (App.spawnPlacementBurst) App.spawnPlacementBurst(tx, ty, 1, 1);
          if (App.spawnFloatingLabel) App.spawnFloatingLabel(tx + 0.5, ty - 0.1, `+${br.berries} Berries`, '#f9a8d4', 1000, '#831843');
          if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('bush_shake');
        } else if (br && br.reason === 'cooldown') {
          if (App.spawnFloatingLabel) App.spawnFloatingLabel(tx + 0.5, ty - 0.1, 'Shaken', '#94a3b8', 750, '#1e293b');
        }
        return;
      }
    }

    // 1b. Direct hit on roaming Wild Game (deer / boar)
    if (App.world && App.world.getWildlifeAt && App.selectWildlifeById) {
      const hitWild = App.world.getWildlifeAt(gx, gy, 1.15);
      if (hitWild) {
        App.selectWildlifeById(hitWild.id, true);
        return;
      }
    }

    // 2. Interactive World Prop / Crime Scene on (tx, ty) — with forgiving zoomed-out neighbor fallback
    if (App.world && App.selectPropAt) {
      if (App.selectPropAt(tx, ty, true)) {
        return;
      }
      if (App.camera && App.camera.zoom < 1.6 && App.getInteractivePropAt) {
        let bestProp = null;
        let bestPD = 0.95;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = tx + dx;
            const ny = ty + dy;
            if (!App.world.inBounds(nx, ny)) continue;
            const prop = App.getInteractivePropAt(nx, ny);
            if (!prop) continue;
            const pd = Math.hypot((nx + 0.5) - gx, (ny + 0.5) - gy);
            if (pd <= bestPD) {
              bestPD = pd;
              bestProp = prop;
            }
          }
        }
        if (bestProp && App.selectPropAt(bestProp.x, bestProp.y, true)) {
          return;
        }
      }
    }

    // 4b. v1.1.5: Clicked directly on a building Wall, Door, Floor, Bed, Hearth, or Claimed Homestead Yard (with no NPC on that tile)
    // v1.2.2: Cobble Roads & worn Dirt Paths open a Road card first (Public Right-of-Way above any underlying lot info)
    if (App.trySelectRoadTile && App.trySelectRoadTile(tx, ty)) {
      return;
    }
    if (App.world && App.world.inBounds(tx, ty) && App.world.getTileOwnershipInfo) {
      const ownInfo = App.world.getTileOwnershipInfo(tx, ty, App.npcs);
      if (ownInfo && ownInfo.effectiveEstateId > 0) {
        selectEstateById(ownInfo.effectiveEstateId, tx, ty, true);
        return;
      }
    }

    // 5. Fallback slightly wider NPC click radius for moving dots
    for (let i = 0; i < App.npcs.length; i++) {
      const n = App.npcs[i];
      if (!n.alive || n.isOffMap || n.inLodging) continue;
      const d = Math.hypot((n.rx + 0.5) - gx, (n.ry + 0.5) - gy);
      if (d < 2.6 && d < bestDist + 1.5) {
        bestDist = d;
        closest = n;
      }
    }

    if (closest) {
      selectNpcById(closest.id, true);
    } else {
      // Clicked empty terrain -> clear selection while keeping 📌 pinned watchlist rings active!
      App.clearSelection();
      selectNpcById(0, false);
    }
  });

  function syncLiveSpeedButtons() {
    document.querySelectorAll('[data-speed]').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.speed) === App.simSpeed);
    });
  }
  App.syncLiveSpeedButtons = syncLiveSpeedButtons;

  document.querySelectorAll('[data-speed]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextSpd = Number(btn.dataset.speed);
      if (nextSpd > 0) App._lastNonZeroSpeed = nextSpd;
      App.simSpeed = nextSpd;
      syncLiveSpeedButtons();
      if (!App.inMainMenu && Sim.Tutorial && Sim.Tutorial.onAction) {
        Sim.Tutorial.onAction('speed_change', { speed: nextSpd });
      }
    });
  });

  document.querySelectorAll('[data-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      App.viewMode = btn.dataset.view;
    });
  });

  const bubbleBtn = document.getElementById('btn-bubbles');
  bubbleBtn.addEventListener('click', () => {
    App.showBubbles = !App.showBubbles;
    bubbleBtn.classList.toggle('active', App.showBubbles);
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    if (App.openNewWorldModal) App.openNewWorldModal();
    else initSimulation();
  });
  if (camResetBtn) {
    camResetBtn.addEventListener('click', resetCamera);
  }

  function isEditableTarget(tgt) {
    const check = (el) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
    };
    if (check(tgt)) return true;
    const active = (typeof document !== 'undefined' && document) ? document.activeElement : null;
    return check(active);
  }

  if (window.addEventListener) {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (App.cancelAllDraggableInteractions) App.cancelAllDraggableInteractions();
        if (Sim.UITips && Sim.UITips.isOpen && Sim.UITips.isOpen()) {
          Sim.UITips.hide();
          return;
        }
        if (App.closeHelpPopover && App.isHelpPopoverOpen && App.isHelpPopoverOpen()) {
          App.closeHelpPopover();
          return;
        }
        if (App.closeCodexModal && App.isCodexOpen && App.isCodexOpen()) {
          App.closeCodexModal();
          return;
        }
        if (App.inMainMenu) {
          const nvDrawer = document.getElementById('menu-new-valley-drawer');
          const stDrawer = document.getElementById('menu-settings-drawer');
          if (nvDrawer) nvDrawer.classList.add('hidden');
          if (stDrawer) stDrawer.classList.add('hidden');
          return;
        }
        if (App.closeNewWorldModal && App.isNewWorldModalOpen && App.isNewWorldModalOpen()) {
          App.closeNewWorldModal();
          return;
        }
        if (App.activeVignette && App.closeVignetteModal) {
          App.closeVignetteModal();
          return;
        }
        if (App.playerActionTool) {
          App.playerActionTool = '';
          if (App.syncDecreesToolbarUi) App.syncDecreesToolbarUi();
          updateCanvasCursor();
          return;
        }
        if (App.lineDrag && App.lineDrag.active) {
          App.cancelLineDrag();
          return;
        }
        if (App.decorRemoveDrag && App.decorRemoveDrag.active) {
          App.cancelDecorRemoveDrag();
          return;
        }
        if (App.placementTool) {
          App.placementTool = '';
          App.movingPropId = 0;
          if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
          return;
        }
        if (App.zoneDrag && App.zoneDrag.active) {
          App.cancelZoneDrag();
          if (!App.inMainMenu && Sim.Tutorial && Sim.Tutorial.onAction) {
            Sim.Tutorial.onAction('zone_cancel_esc');
          }
          return;
        }
        if (App.zoningTool) {
          App.zoningTool = '';
  App.playerActionTool = '';
  App.lastPlayerTomatoMs = 0;
  App.lastPlayerStokeMs = 0;
  App.executeDivineSmiteOnNpc = function executeDivineSmiteOnNpc(target) {
    if (!target || !App.world || !App.world.triggerDivineSmite) return { ok: false };
    const res = App.world.triggerDivineSmite(target, App.npcs, App.addLog);
    if (res && res.ok) {
      if (App.spawnFloatingLabel) App.spawnFloatingLabel(res.x + 0.5, res.y - 0.15, 'SMITTEN!', '#bae6fd', 1400, '#0c4a6e');
      if (Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('smite_thunder');
      App.playerActionTool = '';
      if (App.syncDecreesToolbarUi) App.syncDecreesToolbarUi();
      if (App.renderInspector) App.renderInspector();
      updateCanvasCursor();
    }
    return res;
  };
          if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
          updateCanvasCursor();
          return;
        }
        if (App.dvrMode && App.exitDvrToLive) {
          App.exitDvrToLive();
          return;
        }
        if (App.camera.followNpcId > 0) setFollowNpc(0);
        App.clearSelection();
        selectNpcById(0, false);
        return;
      }
      if (App.inMainMenu) {
        if (!isEditableTarget(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'M' || e.key === 'm')) {
          if (Sim.Audio && Sim.Audio.toggleMute) {
            e.preventDefault();
            Sim.Audio.toggleMute();
          }
        }
        return;
      }
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'R' || e.key === 'r')) {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
        if (App.resetAllWindows) App.resetAllWindows();
        return;
      }
      if (e.shiftKey && (e.key === 'L' || e.key === 'l')) {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
        exportDevLog();
        return;
      }
      if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key;
      if (k === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (App.simSpeed > 0) {
          App._lastNonZeroSpeed = App.simSpeed;
          App.simSpeed = 0;
        } else {
          App.simSpeed = App._lastNonZeroSpeed || 1;
        }
        syncLiveSpeedButtons();
        if (Sim.Tutorial && Sim.Tutorial.onAction) {
          Sim.Tutorial.onAction('speed_change', { speed: App.simSpeed });
        }
        return;
      }
      if (k === '?') {
        e.preventDefault();
        if (App.toggleHelpPopover) App.toggleHelpPopover();
        return;
      }
      if (k === 'z' || k === 'Z') {
        e.preventDefault();
        if (App.toggleZoneOverlay) App.toggleZoneOverlay();
        return;
      }
      if (k === 'w' || k === 'W' || k === 'ArrowUp') { panKeys.up = true; e.preventDefault(); return; }
      if (k === 's' || k === 'S' || k === 'ArrowDown') { panKeys.down = true; e.preventDefault(); return; }
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') { panKeys.left = true; e.preventDefault(); return; }
      if (k === 'd' || k === 'D' || k === 'ArrowRight') { panKeys.right = true; e.preventDefault(); return; }
      if (k === 'Home' || k === '0') {
        e.preventDefault();
        resetCamera();
        return;
      }
      if (k === 'f' || k === 'F') {
        e.preventDefault();
        toggleFollowSelectedNpc();
        return;
      }
      if (k === 'M' || k === 'm') {
        if (Sim.Audio && Sim.Audio.toggleMute) {
          e.preventDefault();
          Sim.Audio.toggleMute();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const k = e.key;
      if (k === 'w' || k === 'W' || k === 'ArrowUp') panKeys.up = false;
      else if (k === 's' || k === 'S' || k === 'ArrowDown') panKeys.down = false;
      else if (k === 'a' || k === 'A' || k === 'ArrowLeft') panKeys.left = false;
      else if (k === 'd' || k === 'D' || k === 'ArrowRight') panKeys.right = false;
    });
  }

  let lastFrameMs = performance.now();

  function updateCamera(dt) {
    const cam = App.camera;
    if (App.inMainMenu) {
      App.attractPhase = (App.attractPhase || 0) + dt * 0.14;
      if (cam.zoom < 1.55) {
        cam.zoom = 1.65;
        clampCamera();
      }
      const ax = Number.isFinite(App.attractAnchorX) ? App.attractAnchorX : (cfg.GRID_W * 0.5);
      const ay = Number.isFinite(App.attractAnchorY) ? App.attractAnchorY : (cfg.GRID_H * 0.5);
      const targetX = ax + Math.sin(App.attractPhase) * 5.0 - cam.w * 0.5;
      const targetY = ay + Math.cos(App.attractPhase * 0.7) * 3.0 - cam.h * 0.5;
      const alpha = 1 - Math.exp(-1.5 * dt);
      cam.x += (targetX - cam.x) * alpha;
      cam.y += (targetY - cam.y) * alpha;
      clampCamera();
      return;
    }
    const dx = (panKeys.right ? 1 : 0) - (panKeys.left ? 1 : 0);
    const dy = (panKeys.down ? 1 : 0) - (panKeys.up ? 1 : 0);
    if (dx !== 0 || dy !== 0) {
      if (cam.followNpcId > 0) setFollowNpc(0);
      cam.panTargetX = null;
      cam.panTargetY = null;
      if (canPanCamera()) {
        const panSpeed = 32 / cam.zoom;
        cam.x += dx * panSpeed * dt;
        cam.y += dy * panSpeed * dt;
        clampCamera();
        syncCameraUi();
      }
      if (!App._tutCamNotified && !App.inMainMenu) {
        App._tutCamNotified = true;
        if (Sim.Tutorial && Sim.Tutorial.onAction) Sim.Tutorial.onAction('camera_pan');
      }
      return;
    }
    if (cam.followNpcId > 0) {
      const tNpc = getCameraTargetNpc(cam.followNpcId);
      if (!tNpc || !tNpc.alive || tNpc.isOffMap) {
        setFollowNpc(0);
        return;
      }
      const targetX = (tNpc.rx + 0.5) - cam.w * 0.5;
      const targetY = (tNpc.ry + 0.5) - cam.h * 0.5;
      const alpha = 1 - Math.exp(-10 * dt);
      cam.x += (targetX - cam.x) * alpha;
      cam.y += (targetY - cam.y) * alpha;
      clampCamera();
      return;
    }
    if (cam.panTargetX !== null && cam.panTargetY !== null) {
      const alpha = 1 - Math.exp(-9 * dt);
      cam.x += (cam.panTargetX - cam.x) * alpha;
      cam.y += (cam.panTargetY - cam.y) * alpha;
      if (Math.abs(cam.panTargetX - cam.x) < 0.08 && Math.abs(cam.panTargetY - cam.y) < 0.08) {
        cam.x = cam.panTargetX;
        cam.y = cam.panTargetY;
        cam.panTargetX = null;
        cam.panTargetY = null;
      }
      clampCamera();
    }
  }

  function loop() {
    requestAnimationFrame(loop);
    App.frameCounter++;
    App.fpsFrames++;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) / 1000));
    lastFrameMs = now;
    App.frameDt = dt;
    if (now - App.lastFpsTime >= 1000) {
      App.currentFps = App.fpsFrames;
      if (Sim.Logger) Sim.Logger.setFps(App.currentFps);
      const fpsEl = document.getElementById('ui-fps');
      if (fpsEl) fpsEl.textContent = String(App.fpsFrames);
      App.fpsFrames = 0;
      App.lastFpsTime = now;
    }

    try {
      if (App.simSpeed > 0) {
        App.tickAccumulator = Math.min(3, App.tickAccumulator + App.simSpeed * BASE_TICKS_PER_FRAME);
        const simT0 = performance.now();
        let stepsThisFrame = 0;
        while (App.tickAccumulator >= 1 && stepsThisFrame < 3) {
          stepSimulation();
          App.tickAccumulator -= 1;
          stepsThisFrame++;
          if (stepsThisFrame < 3 && (performance.now() - simT0) >= 5.0) break;
        }
      }
      if (App.activeVignette && App.stepVignettePlayback) {
        App.stepVignettePlayback(dt);
      }
      if (!App.inMainMenu && App.world && App.stepCrossroadsUi) {
        App.stepCrossroadsUi(dt);
      }
      updateCamera(dt);
      draw(dt);
      if (Sim.Audio && Sim.Audio.updateAmbience) Sim.Audio.updateAmbience(App.world, App);
      if (!App.inMainMenu && App.frameCounter % 8 === 0) {
        updateHUD();
        if (App.updateVignettePillUi) App.updateVignettePillUi();
      }
    } catch (err) {
      App.simSpeed = 0;
      console.error('Sim error:', err);
      if (Sim.Logger) {
        Sim.Logger.record('ENGINE_ERR', err.message || String(err), { stack: err.stack || null }, App.world);
      }
      addLog(`ENGINE ERROR: ${err.message}`, 'drama');
    }
  }

  // --- v2.4.2: Illmanor Main Menu, Live Attract-Mode, Settings & Return-to-Menu ---
  const menuOverlayEl = document.getElementById('main-menu-overlay');
  const menuVersionEl = document.getElementById('menu-version-badge');
  const menuContinueBtn = document.getElementById('btn-menu-continue');
  const menuContinueSub = document.getElementById('menu-continue-sub');
  const menuNewValleyBtn = document.getElementById('btn-menu-new-valley');
  const menuNewValleyDrawer = document.getElementById('menu-new-valley-drawer');
  const menuLayoutSelect = document.getElementById('menu-layout-select');
  const menuSeedInput = document.getElementById('menu-seed-input');
  const menuStartValleyBtn = document.getElementById('btn-menu-start-valley');
  const menuCodexBtn = document.getElementById('btn-menu-codex');
  const menuCodexSub = document.getElementById('menu-codex-sub');
  const menuSettingsBtn = document.getElementById('btn-menu-settings');
  const menuSettingsDrawer = document.getElementById('menu-settings-drawer');
  const menuBgmSlider = document.getElementById('menu-bgm-volume');
  const menuAmbSlider = document.getElementById('menu-amb-volume');
  const menuBgmVal = document.getElementById('menu-bgm-val');
  const menuAmbVal = document.getElementById('menu-amb-val');
  const menuDefaultSpeedSel = document.getElementById('menu-default-speed');
  const returnMenuBtn = document.getElementById('btn-return-menu');
  let _menuVibe = 'standard';
  let _backfillChecked = false;

  function unlockAudioQuietly() {
    if (Sim.Audio && typeof Sim.Audio.unlock === 'function') {
      Sim.Audio.unlock();
    }
  }

  function applyMenuContinueMeta(meta) {
    if (!menuContinueBtn || !menuContinueSub) return;
    if (meta && typeof meta === 'object' && meta.day >= 1) {
      menuContinueBtn.disabled = false;
      menuContinueBtn.classList.remove('is-disabled');
      menuContinueSub.textContent = `Y${meta.year} ${meta.season}, Day ${meta.day} \u2014 ${meta.pop} Alive \u00b7 ${meta.estates} Estates`;
    } else {
      menuContinueBtn.disabled = true;
      menuContinueBtn.classList.add('is-disabled');
      menuContinueSub.textContent = 'No saved valley';
    }
  }

  function refreshMainMenuUi() {
    if (menuVersionEl) menuVersionEl.textContent = Sim.BUILD_VERSION || 'v2.4.2';
    if (menuCodexSub && Sim.Meta) {
      menuCodexSub.textContent = `${Sim.Meta.getDiscoveredCount()} / ${Sim.Meta.getTotalCount()} Discovered`;
    }
    if (Sim.Audio && Sim.Audio.getState) {
      const aSt = Sim.Audio.getState();
      if (menuBgmSlider) menuBgmSlider.value = String(aSt.bgmVol);
      if (menuAmbSlider) menuAmbSlider.value = String(aSt.ambVol);
      if (menuBgmVal) menuBgmVal.textContent = `${aSt.bgmVol}%`;
      if (menuAmbVal) menuAmbVal.textContent = `${aSt.ambVol}%`;
    }
    if (menuDefaultSpeedSel) {
      menuDefaultSpeedSel.value = String(getDefaultSimSpeed());
    }
    const meta = (Sim.Save && Sim.Save.peekMetadata) ? Sim.Save.peekMetadata() : null;
    applyMenuContinueMeta(meta);
    if (!meta && !_backfillChecked && Sim.Save && Sim.Save.listSlots) {
      _backfillChecked = true;
      Sim.Save.listSlots().then((slots) => {
        let best = null;
        for (const k in slots) {
          const row = slots[k];
          if (row && row.meta && (!best || (row.savedAt || 0) > (best.savedAt || 0))) {
            best = row;
          }
        }
        if (best && Sim.Save.writeLatestMeta) {
          Sim.Save.writeLatestMeta(best.slotId, best.savedAt, best.meta);
          applyMenuContinueMeta(Sim.Save.peekMetadata());
        }
      }).catch(() => {});
    }
  }

  function enterGameplayFromMenu() {
    App.inMainMenu = false;
    App.isAttractWorld = false;
    if (App.world) App.world.crossroadsUiAttached = true;
    if (App.renderCrossroadsOverlay) App.renderCrossroadsOverlay(true);
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('in-main-menu');
    }
    if (menuOverlayEl) menuOverlayEl.classList.add('hidden');
    if (menuNewValleyDrawer) menuNewValleyDrawer.classList.add('hidden');
    if (menuSettingsDrawer) menuSettingsDrawer.classList.add('hidden');
    App.simSpeed = (App.world && App.world.surveyMode) ? 0 : getDefaultSimSpeed();
    syncLiveSpeedButtons();
    if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
    if (App.syncSurveyBannerUi) App.syncSurveyBannerUi();
    if (App.clampAllDraggablePanels) App.clampAllDraggablePanels();
    updateHUD();
    renderInspector();
    renderRoster();
    renderWorldStats();
  }

  function startNewValleyFromMenu() {
    unlockAudioQuietly();
    const layout = (menuLayoutSelect && menuLayoutSelect.value) ? menuLayoutSelect.value : 'random';
    const seed = (menuSeedInput && menuSeedInput.value) ? menuSeedInput.value.trim() : '';
    const perks = (Sim.Meta && Sim.Meta.getActivePerks) ? Sim.Meta.getActivePerks() : null;
    const menuSurveyEl = document.getElementById('menu-survey-checkbox');
    const surveyBeforeSpawn = Boolean(menuSurveyEl && menuSurveyEl.checked);
    initSimulation({
      mapArchetype: layout,
      seed,
      vibe: _menuVibe,
      activePerks: perks,
      surveyBeforeSpawn,
      attractMode: false
    });
    enterGameplayFromMenu();
  }

  async function continueSavedValleyFromMenu() {
    unlockAudioQuietly();
    if (!Sim.Save || !Sim.Save.peekMetadata || !Sim.Save.loadFromSlot) return false;
    const meta = Sim.Save.peekMetadata();
    if (!meta) return false;
    let payload = null;
    try {
      payload = await Sim.Save.loadFromSlot(meta.slotId);
      if (!payload && Sim.Save.listSlots) {
        const slots = await Sim.Save.listSlots();
        let best = null;
        for (const k in slots) {
          const row = slots[k];
          if (row && (!best || (row.savedAt || 0) > (best.savedAt || 0))) best = row;
        }
        if (best) payload = await Sim.Save.loadFromSlot(best.slotId);
      }
    } catch (_) {
      payload = null;
    }
    if (!payload) {
      if (Sim.Save.clearLatestMeta) Sim.Save.clearLatestMeta();
      refreshMainMenuUi();
      return false;
    }
    const ok = App.applyLoadedSave ? App.applyLoadedSave(payload) : false;
    if (!ok) return false;
    resetCamera();
    enterGameplayFromMenu();
    return true;
  }

  function returnToMainMenu() {
    if (App.inMainMenu) return false;
    if (Sim.Audio && Sim.Audio.resetAmbience) Sim.Audio.resetAmbience();
    if (App.world && !App.isAttractWorld && Sim.Save) {
      if (!App.world.isCustomSeed && Sim.Meta && Sim.Meta.recordRunPeakDay) {
        Sim.Meta.recordRunPeakDay(App.world.day || 1);
      }
      let alivePop = 0;
      const roster = App.npcs || [];
      for (let i = 0; i < roster.length; i++) {
        if (roster[i] && roster[i].alive) alivePop++;
      }
      if (Sim.Save.writeLatestMeta) {
        Sim.Save.writeLatestMeta('autosave', Date.now(), {
          year: App.world.year || 1,
          season: App.world.season || 'Spring',
          day: App.world.day || 1,
          pop: alivePop,
          estates: (App.world.estates && App.world.estates.length) || 0,
          label: 'Menu Return Auto-Save'
        });
      }
      if (Sim.Save.saveToSlot) {
        const wRef = App.world;
        const nRef = App.npcs;
        Sim.Save.saveToSlot('autosave', wRef, nRef, 'Menu Return Auto-Save')
          .then(() => { if (App.inMainMenu) refreshMainMenuUi(); })
          .catch(() => {});
      }
    }
    if (App.cancelAllDraggableInteractions) App.cancelAllDraggableInteractions();
    if (App.closeHelpPopover) App.closeHelpPopover();
    if (Sim.UITips && Sim.UITips.hide) Sim.UITips.hide();
    if (App.closeCodexModal) App.closeCodexModal();
    if (App.closeNewWorldModal) App.closeNewWorldModal();
    if (App.closeVignetteModal) App.closeVignetteModal();
    App.placementTool = '';
    App.movingPropId = 0;
    if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
    if (App.clearSelection) App.clearSelection();
    hideTileHoverTooltip();
    panKeys.up = false;
    panKeys.down = false;
    panKeys.left = false;
    panKeys.right = false;
    App.attractAnchorX = App.camera.x + App.camera.w * 0.5;
    App.attractAnchorY = App.camera.y + App.camera.h * 0.5;
    App.inMainMenu = true;
    App.isAttractWorld = true;
    if (App.world) App.world.crossroadsUiAttached = false;
    if (App.renderCrossroadsOverlay) App.renderCrossroadsOverlay(true);
    App.simSpeed = 1;
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.add('in-main-menu');
    }
    if (menuOverlayEl) menuOverlayEl.classList.remove('hidden');
    if (menuNewValleyDrawer) menuNewValleyDrawer.classList.add('hidden');
    if (menuSettingsDrawer) menuSettingsDrawer.classList.add('hidden');
    refreshMainMenuUi();
    return true;
  }

  if (menuContinueBtn) {
    menuContinueBtn.addEventListener('click', () => { continueSavedValleyFromMenu(); });
  }
  if (menuNewValleyBtn && menuNewValleyDrawer) {
    menuNewValleyBtn.addEventListener('click', () => {
      unlockAudioQuietly();
      const willOpen = menuNewValleyDrawer.classList.contains('hidden');
      menuNewValleyDrawer.classList.toggle('hidden', !willOpen);
      if (willOpen && menuSettingsDrawer) menuSettingsDrawer.classList.add('hidden');
    });
  }
  document.querySelectorAll('[data-menu-vibe]').forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudioQuietly();
      _menuVibe = btn.dataset.menuVibe === 'high_drama' ? 'high_drama' : 'standard';
      document.querySelectorAll('[data-menu-vibe]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
    });
  });
  if (menuStartValleyBtn) {
    menuStartValleyBtn.addEventListener('click', startNewValleyFromMenu);
  }
  if (menuCodexBtn) {
    menuCodexBtn.addEventListener('click', () => {
      unlockAudioQuietly();
      if (App.openCodexModal) App.openCodexModal();
    });
  }
  if (menuSettingsBtn && menuSettingsDrawer) {
    menuSettingsBtn.addEventListener('click', () => {
      unlockAudioQuietly();
      const willOpen = menuSettingsDrawer.classList.contains('hidden');
      menuSettingsDrawer.classList.toggle('hidden', !willOpen);
      if (willOpen && menuNewValleyDrawer) menuNewValleyDrawer.classList.add('hidden');
      refreshMainMenuUi();
    });
  }
  if (menuBgmSlider) {
    menuBgmSlider.addEventListener('input', (e) => {
      unlockAudioQuietly();
      const val = e && e.target ? e.target.value : menuBgmSlider.value;
      if (Sim.Audio && Sim.Audio.setBgmVolume) Sim.Audio.setBgmVolume(val);
      if (menuBgmVal) menuBgmVal.textContent = `${val}%`;
    });
  }
  if (menuAmbSlider) {
    menuAmbSlider.addEventListener('input', (e) => {
      unlockAudioQuietly();
      const val = e && e.target ? e.target.value : menuAmbSlider.value;
      if (Sim.Audio && Sim.Audio.setAmbVolume) Sim.Audio.setAmbVolume(val);
      if (menuAmbVal) menuAmbVal.textContent = `${val}%`;
    });
  }
  if (menuDefaultSpeedSel) {
    menuDefaultSpeedSel.addEventListener('change', (e) => {
      unlockAudioQuietly();
      setDefaultSimSpeed(e && e.target ? e.target.value : menuDefaultSpeedSel.value);
    });
  }
  if (returnMenuBtn) {
    returnMenuBtn.addEventListener('click', returnToMainMenu);
  }

  let _loopStarted = false;
  let _loopStartCalls = 0;
  function startMainLoop() {
    if (_loopStarted) return false;
    _loopStarted = true;
    _loopStartCalls++;
    requestAnimationFrame(loop);
    return true;
  }

  App.initSimulation = initSimulation;
  App.stepSimulation = stepSimulation;
  App.getDefaultSimSpeed = getDefaultSimSpeed;
  App.setDefaultSimSpeed = setDefaultSimSpeed;
  App.refreshMainMenuUi = refreshMainMenuUi;
  App.enterGameplayFromMenu = enterGameplayFromMenu;
  App.startNewValleyFromMenu = startNewValleyFromMenu;
  App.continueSavedValleyFromMenu = continueSavedValleyFromMenu;
  App.returnToMainMenu = returnToMainMenu;
  App.startMainLoop = startMainLoop;
  App.getLoopStartCount = () => _loopStartCalls;

  if (Sim.Audio && Sim.Audio.init) Sim.Audio.init();
  initSimulation({ mapArchetype: 'random', attractMode: true });
  refreshMainMenuUi();
  if (Sim.UI && Sim.UI.checkAutoShowWhatsNew) Sim.UI.checkAutoShowWhatsNew();
  startMainLoop();
})();
