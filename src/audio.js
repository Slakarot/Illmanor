// src/audio.js — Seamless Web Audio Crossfade Engine (+ file:// Dual-Element Fallback), 6-Stem Ambience Mixer & Stingers
((root) => {
  root.Sim = root.Sim || {};
  const Sim = root.Sim;

  const BGM_KEY = 'emergentSim_bgmVol';
  const AMB_KEY = 'emergentSim_ambVol';
  const MUTE_KEY = 'emergentSim_audioMuted';
  const DEFAULT_BGM = 35;
  const DEFAULT_AMB = 45;
  const STINGER_COOLDOWN_MS = 1200;
  const MIX_INTERVAL_MS = 120;
  const LOOKAHEAD_SEC = 0.55;
  const FADEOUT_SEC = 0.60;
  const GAIN_TAU_SEC = 0.16;

  const BGM_TRACK_FILES = ['./assets/bgm.ogg', './assets/bgm2.ogg', './assets/bgm3.ogg'];
  const BGM_PAUSE_MIN_MS = 4000;
  const BGM_PAUSE_MAX_MS = 8000;
  const BGM_FADE_IN_MS = 1800;
  const BGM_FADE_TICK_MS = 50;

  // Pre-baked equal-power crossfade curves (sin^2 + cos^2 = 1.0 -> zero energy dip across loop seam!)
  const CURVE_LEN = 64;
  const FADE_IN_CURVE = typeof Float32Array !== 'undefined' ? new Float32Array(CURVE_LEN) : new Array(CURVE_LEN);
  const FADE_OUT_CURVE = typeof Float32Array !== 'undefined' ? new Float32Array(CURVE_LEN) : new Array(CURVE_LEN);
  for (let ci = 0; ci < CURVE_LEN; ci++) {
    const phase = (ci / (CURVE_LEN - 1)) * Math.PI * 0.5;
    FADE_IN_CURVE[ci] = Math.sin(phase);
    FADE_OUT_CURVE[ci] = Math.cos(phase);
  }

  function getNowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function readStorage(key, fallback) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
        const val = localStorage.getItem(key);
        return val !== null ? val : fallback;
      }
    } catch (_) { /* ignore */ }
    return fallback;
  }

  function writeStorage(key, val) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        localStorage.setItem(key, String(val));
      }
    } catch (_) { /* ignore */ }
  }

  function clampPct(v, def) {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function quadGain(pct) {
    const norm = Math.max(0, Math.min(1, pct / 100));
    return Math.max(0, Math.min(1, norm * norm));
  }

  function canFetchWebAudioBuffer() {
    if (typeof fetch !== 'function') return false;
    if (typeof root.location !== 'undefined' && root.location && typeof root.location.protocol === 'string') {
      const proto = root.location.protocol;
      if (proto === 'file:') return false;
    }
    return true;
  }

  function getAudioContextCtor() {
    if (typeof root.AudioContext === 'function') return root.AudioContext;
    if (typeof root.webkitAudioContext === 'function') return root.webkitAudioContext;
    return null;
  }

  let bgmVol = clampPct(readStorage(BGM_KEY, DEFAULT_BGM), DEFAULT_BGM);
  let ambVol = clampPct(readStorage(AMB_KEY, DEFAULT_AMB), DEFAULT_AMB);
  let muted = readStorage(MUTE_KEY, 'false') === 'true';

  let unlocked = false;
  let initialized = false;
  let unlockBound = false;
  let visibilityBound = false;
  let lastMixMs = -9999;
  let currentSimSpeed = 1;
  let audioCtx = null;
  let schedulerTimerId = null;

  let bgmCurrentIdx = -1;
  let bgmGapTimerId = null;
  let bgmFadeTimerId = null;
  let bgmFadeStartMs = 0;
  let bgmFadeProgress = 1;
  let bgmWaitingInGap = false;
  let bgmPausedByVisibility = false;

  const STEM_KEYS = ['wind', 'rain', 'river', 'fire', 'wildfire', 'tavern'];
  const DECREE_KEYS = ['bar_decree', 'bell_decree', 'coin_decree', 'smite_decree', 'patrol_decree'];
  const DECREE_SFX_FILES = {
    bar_decree: './assets/bar_decree.ogg',
    bell_decree: './assets/bell_decree.ogg',
    coin_decree: './assets/coin_decree.ogg',
    smite_decree: './assets/smite_decree.ogg',
    patrol_decree: './assets/patrol_decree.ogg'
  };
  const DECREE_SFX_ALIASES = {
    bar_decree: 'bar_decree',
    tavern_cheer: 'bar_decree',
    bell_decree: 'bell_decree',
    plaza_bell: 'bell_decree',
    coin_decree: 'coin_decree',
    coin_toss: 'coin_decree',
    smite_decree: 'smite_decree',
    smite_thunder: 'smite_decree',
    patrol_decree: 'patrol_decree',
    patrol_horn: 'patrol_decree'
  };
  const DECREE_POOL_SIZE = 3;

  const assets = {
    bgm: null,
    bgmTracks: [],
    stems: {
      wind: null,
      rain: null,
      river: null,
      fire: null,
      wildfire: null,
      tavern: null
    },
    stingers: {
      eureka: null,
      slash: null
    },
    decreeSfx: {
      bar_decree: null,
      bell_decree: null,
      coin_decree: null,
      smite_decree: null,
      patrol_decree: null
    }
  };

  let lastPlayedDecree = { key: '', src: '', playCount: 0 };

  const stemCurrent = {
    wind: 0,
    rain: 0,
    river: 0,
    fire: 0,
    wildfire: 0,
    tavern: 0
  };

  const stemTarget = {
    wind: 0,
    rain: 0,
    river: 0,
    fire: 0,
    wildfire: 0,
    tavern: 0
  };

  const lastStingerMs = {
    eureka: -9999,
    slash: -9999
  };

  function ensureAudioContext() {
    if (audioCtx) return audioCtx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch (_) {
      audioCtx = null;
    }
    return audioCtx;
  }

  function resumeAudioContextIfUnlocked() {
    if (!unlocked || !audioCtx) return;
    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      try {
        const p = audioCtx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) { /* ignore */ }
    }
  }

  // Auto-detect leading/trailing silence or quiet decay tails & snap loop boundaries to zero crossings
  function analyzeBufferLoopBounds(buffer) {
    const dur = (buffer && buffer.duration) ? buffer.duration : 0;
    if (!buffer || dur <= 0 || typeof buffer.getChannelData !== 'function') {
      return { trimStart: 0, trimEnd: dur, segDur: dur, xfadeSec: 0.35, strideSec: Math.max(0.5, dur - 0.35) };
    }
    const sr = buffer.sampleRate || 44100;
    const ch0 = buffer.getChannelData(0);
    const total = ch0.length;
    if (total < sr * 0.6) {
      const xf = Math.min(0.18, dur * 0.2);
      return { trimStart: 0, trimEnd: dur, segDur: dur, xfadeSec: xf, strideSec: Math.max(0.1, dur - xf) };
    }

    const blockSamples = Math.max(64, Math.floor(sr * 0.02)); // 20ms RMS windows
    const numBlocks = Math.floor(total / blockSamples);
    let maxRms = 0;
    const blockRms = new Array(numBlocks);
    for (let b = 0; b < numBlocks; b++) {
      const start = b * blockSamples;
      let sumSq = 0;
      for (let i = 0; i < blockSamples; i++) {
        const s = ch0[start + i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / blockSamples);
      blockRms[b] = rms;
      if (rms > maxRms) maxRms = rms;
    }

    const thresh = Math.max(0.0012, maxRms * 0.04);
    let firstActive = 0;
    while (firstActive < numBlocks - 1 && blockRms[firstActive] < thresh) firstActive++;
    let lastActive = numBlocks - 1;
    while (lastActive > firstActive && blockRms[lastActive] < thresh) lastActive--;

    let startSample = firstActive * blockSamples;
    let endSample = Math.min(total - 1, (lastActive + 1) * blockSamples);

    // Snap within +-6ms to the closest true zero-crossing (or minimum-amplitude sample) so buffer edges never click
    const win = Math.max(4, Math.floor(sr * 0.006));
    const snapZero = (centerIdx) => {
      let bestIdx = centerIdx;
      let bestVal = Math.abs(ch0[centerIdx]);
      for (let d = 0; d <= win; d++) {
        for (let sgn = -1; sgn <= 1; sgn += 2) {
          if (d === 0 && sgn === 1) continue;
          const i = centerIdx + d * sgn;
          if (i < 1 || i >= total - 1) continue;
          const prev = ch0[i - 1];
          const cur = ch0[i];
          if ((prev < 0 && cur >= 0) || (prev > 0 && cur <= 0)) {
            return Math.abs(prev) < Math.abs(cur) ? (i - 1) : i;
          }
          const av = Math.abs(cur);
          if (av < bestVal) {
            bestVal = av;
            bestIdx = i;
          }
        }
      }
      return bestIdx;
    };

    startSample = snapZero(startSample);
    endSample = snapZero(endSample);

    let trimStart = startSample / sr;
    let trimEnd = endSample / sr;
    if ((trimEnd - trimStart) < Math.min(1.2, dur * 0.5)) {
      trimStart = 0;
      trimEnd = dur;
    }
    const segDur = Math.max(0.4, trimEnd - trimStart);
    const xfadeSec = Math.max(0.22, Math.min(0.65, segDur * 0.22));
    const strideSec = Math.max(xfadeSec + 0.12, segDur - xfadeSec);
    return { trimStart, trimEnd, segDur, xfadeSec, strideSec };
  }

  function makeHtmlAudioEl(src, loop, onErr) {
    if (typeof Audio === 'undefined') return null;
    try {
      const el = new Audio(src);
      el.loop = Boolean(loop);
      el.preload = 'auto';
      el.volume = 0;
      if (onErr && typeof el.addEventListener === 'function') {
        el.addEventListener('error', onErr);
      }
      return el;
    } catch (_) {
      return null;
    }
  }

  function makeTrack(src, loop) {
    if (typeof Audio === 'undefined') {
      return { el: null, broken: true, src };
    }
    const entry = { el: null, broken: false, src };
    const el = makeHtmlAudioEl(src, loop, () => {
      entry.broken = true;
      syncUI();
    });
    if (!el) entry.broken = true;
    entry.el = el;
    return entry;
  }

  function makeDecreeSfxPool(key, src) {
    const pool = {
      key,
      src,
      els: [],
      cursor: 0,
      broken: false,
      buffer: null,
      bufferLoading: false,
      bufferFailed: false
    };
    const onErr = () => {
      if (!pool.buffer) pool.broken = true;
    };
    for (let i = 0; i < DECREE_POOL_SIZE; i++) {
      const el = makeHtmlAudioEl(src, false, i === 0 ? onErr : null);
      if (el) pool.els.push(el);
    }
    if (pool.els.length === 0 && !getAudioContextCtor()) {
      pool.broken = true;
    }
    return pool;
  }

  function loadDecreeWebAudioBuffer(pool) {
    if (!pool || pool.buffer || pool.bufferLoading || pool.bufferFailed) return;
    if (!canFetchWebAudioBuffer()) {
      pool.bufferFailed = true;
      return;
    }
    const ctx = ensureAudioContext();
    if (!ctx || typeof ctx.decodeAudioData !== 'function') {
      pool.bufferFailed = true;
      return;
    }
    pool.bufferLoading = true;
    try {
      fetch(pool.src)
        .then((res) => {
          if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
          return res.arrayBuffer();
        })
        .then((ab) => ctx.decodeAudioData(ab))
        .then((decoded) => {
          pool.bufferLoading = false;
          if (!decoded) {
            pool.bufferFailed = true;
            return;
          }
          pool.buffer = decoded;
          pool.broken = false;
        })
        .catch(() => {
          pool.bufferLoading = false;
          pool.bufferFailed = true;
        });
    } catch (_) {
      pool.bufferLoading = false;
      pool.bufferFailed = true;
    }
  }

  function makeSeamlessStem(key, src) {
    const stem = {
      key,
      src,
      broken: false,
      // Primary HTMLAudioElement (`el`) kept for file:// fallback + backward compatibility, plus `elB` for dual-element crossfade
      el: null,
      elB: null,
      activeElIdx: 0,
      xfadePartnerStarted: false,
      lastFallbackGain: 0,
      // Web Audio seamless dual-buffer crossfade state
      buffer: null,
      bufferLoading: false,
      bufferFailed: false,
      bounds: null,
      masterGain: null,
      activeNodes: [],
      nextStartTime: 0,
      isRunning: false,
      stopAtTime: 0,
      lastTargetGain: 0,
      iterationsScheduled: 0
    };

    const onElError = () => {
      if (!stem.buffer) {
        stem.broken = true;
        syncUI();
      }
    };
    stem.el = makeHtmlAudioEl(src, false, onElError);
    stem.elB = makeHtmlAudioEl(src, false, null);
    if (!stem.el && !getAudioContextCtor()) {
      stem.broken = true;
    }
    return stem;
  }

  function loadStemWebAudioBuffer(stem) {
    if (!stem || stem.buffer || stem.bufferLoading || stem.bufferFailed) return;
    if (!canFetchWebAudioBuffer()) {
      stem.bufferFailed = true;
      return;
    }
    const ctx = ensureAudioContext();
    if (!ctx || typeof ctx.decodeAudioData !== 'function') {
      stem.bufferFailed = true;
      return;
    }
    stem.bufferLoading = true;
    try {
      fetch(stem.src)
        .then((res) => {
          if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
          return res.arrayBuffer();
        })
        .then((ab) => ctx.decodeAudioData(ab))
        .then((decoded) => {
          stem.bufferLoading = false;
          if (!decoded) {
            stem.bufferFailed = true;
            return;
          }
          stem.buffer = decoded;
          stem.broken = false;
          stem.bounds = analyzeBufferLoopBounds(decoded);
          // If fallback HTML elements were playing, hand off smoothly to Web Audio crossfade!
          if (stem.lastTargetGain > 0.002 && unlocked && !muted) {
            safePauseEl(stem.el);
            safePauseEl(stem.elB);
            updateStemGainAndSchedule(stem, stem.lastTargetGain, false);
          }
          syncUI();
        })
        .catch(() => {
          stem.bufferLoading = false;
          stem.bufferFailed = true;
        });
    } catch (_) {
      stem.bufferLoading = false;
      stem.bufferFailed = true;
    }
  }

  function safePlayEl(el) {
    if (!el || typeof el.play !== 'function') return;
    try {
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) { /* ignore blocked autoplay */ }
  }

  function safePauseEl(el) {
    if (!el || el.paused || typeof el.pause !== 'function') return;
    try {
      el.pause();
    } catch (_) { /* ignore */ }
  }

  function safePlay(entry) {
    if (!entry || entry.broken || !entry.el) return;
    safePlayEl(entry.el);
  }

  function safePause(entry) {
    if (!entry || !entry.el) return;
    safePauseEl(entry.el);
  }

  function ensureStemMasterGain(stem) {
    if (stem.masterGain) return stem.masterGain;
    const ctx = ensureAudioContext();
    if (!ctx || typeof ctx.createGain !== 'function') return null;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.connect(ctx.destination);
    stem.masterGain = g;
    return g;
  }

  function stopAllStemBufferNodes(stem) {
    if (!stem) return;
    for (let i = 0; i < stem.activeNodes.length; i++) {
      const rec = stem.activeNodes[i];
      try { rec.srcNode.stop(); } catch (_) { /* ignore */ }
      try { rec.srcNode.disconnect(); } catch (_) { /* ignore */ }
      try { rec.envGain.disconnect(); } catch (_) { /* ignore */ }
    }
    stem.activeNodes.length = 0;
    stem.isRunning = false;
    stem.stopAtTime = 0;
    stem.nextStartTime = 0;
  }

  function pruneFinishedStemNodes(stem, nowSec) {
    for (let i = stem.activeNodes.length - 1; i >= 0; i--) {
      const rec = stem.activeNodes[i];
      if (nowSec >= rec.endTime + 0.05) {
        try { rec.srcNode.disconnect(); } catch (_) { /* ignore */ }
        try { rec.envGain.disconnect(); } catch (_) { /* ignore */ }
        stem.activeNodes.splice(i, 1);
      }
    }
  }

  function spawnCrossfadeIteration(stem, startTime, isInitial) {
    const ctx = audioCtx;
    const mg = ensureStemMasterGain(stem);
    if (!ctx || !mg || !stem.buffer || !stem.bounds) return;
    const { trimStart, segDur, xfadeSec, strideSec } = stem.bounds;

    const srcNode = ctx.createBufferSource();
    srcNode.buffer = stem.buffer;
    const envGain = ctx.createGain();

    if (isInitial) {
      envGain.gain.setValueAtTime(1.0, startTime);
    } else {
      envGain.gain.setValueAtTime(0.0, Math.max(0, startTime - 0.002));
      envGain.gain.setValueCurveAtTime(FADE_IN_CURVE, startTime, xfadeSec);
    }
    // Equal-power fade-out over the final xfadeSec window overlapping the next iteration's fade-in!
    envGain.gain.setValueCurveAtTime(FADE_OUT_CURVE, startTime + strideSec, xfadeSec);

    srcNode.connect(envGain);
    envGain.connect(mg);
    srcNode.start(startTime, trimStart, segDur);

    const endTime = startTime + segDur;
    stem.activeNodes.push({ srcNode, envGain, startTime, endTime });
    stem.iterationsScheduled++;
  }

  function pumpWebAudioStem(stem) {
    if (!stem || !stem.buffer || !audioCtx) return;
    const now = audioCtx.currentTime;

    // If fade-out finished, cleanly stop buffer sources
    if (stem.isRunning && stem.stopAtTime > 0 && now >= stem.stopAtTime) {
      stopAllStemBufferNodes(stem);
      if (stem.masterGain) {
        try {
          stem.masterGain.gain.cancelScheduledValues(now);
          stem.masterGain.gain.setValueAtTime(0.0001, now);
        } catch (_) { /* ignore */ }
      }
      return;
    }

    pruneFinishedStemNodes(stem, now);
    if (!stem.isRunning) return;

    // Keep overlapping iterations scheduled across LOOKAHEAD_SEC (even during the 0.6s extinguish fade-out!)
    const { strideSec } = stem.bounds;
    let guard = 0;
    while (stem.nextStartTime <= now + LOOKAHEAD_SEC && guard < 4) {
      const tStart = Math.max(now + 0.005, stem.nextStartTime);
      spawnCrossfadeIteration(stem, tStart, false);
      stem.nextStartTime = tStart + strideSec;
      guard++;
    }
  }

  // Dual-HTMLAudioElement equal-power crossfade fallback when opened directly via file://
  function pumpHtmlFallbackStem(stem, targetGain) {
    const elA = stem.el;
    const elB = stem.elB;
    if (!elA) return;
    stem.lastFallbackGain = targetGain;

    if (!unlocked || muted || targetGain <= 0.004) {
      elA.volume = 0;
      if (elB) elB.volume = 0;
      safePauseEl(elA);
      if (elB) safePauseEl(elB);
      stem.xfadePartnerStarted = false;
      return;
    }

    const primary = (stem.activeElIdx === 1 && elB) ? elB : elA;
    const partner = (primary === elA) ? elB : elA;

    if (primary.paused) {
      safePlayEl(primary);
    }

    const dur = Number.isFinite(primary.duration) && primary.duration > 0 ? primary.duration : 0;
    const cur = Number.isFinite(primary.currentTime) ? primary.currentTime : 0;
    const xfWindow = dur > 2.0 ? Math.min(0.65, dur * 0.22) : 0;

    if (partner && xfWindow > 0 && dur > 0 && (dur - cur) <= xfWindow) {
      if (!stem.xfadePartnerStarted) {
        stem.xfadePartnerStarted = true;
        try { partner.currentTime = 0; } catch (_) { /* ignore */ }
        partner.volume = 0;
        safePlayEl(partner);
      }
      const prog = Math.max(0, Math.min(1, 1 - ((dur - cur) / xfWindow)));
      const phase = prog * Math.PI * 0.5;
      primary.volume = Math.min(1, targetGain * Math.cos(phase));
      partner.volume = Math.min(1, targetGain * Math.sin(phase));
      if (prog >= 0.98 || primary.ended) {
        primary.volume = 0;
        safePauseEl(primary);
        try { primary.currentTime = 0; } catch (_) { /* ignore */ }
        stem.activeElIdx = (primary === elA) ? 1 : 0;
        stem.xfadePartnerStarted = false;
      }
    } else {
      primary.volume = Math.min(1, targetGain);
      if (partner && !partner.paused && !stem.xfadePartnerStarted) {
        partner.volume = 0;
        safePauseEl(partner);
      }
      // Single-element loop safety net if partner couldn't initialize or metadata isn't ready yet
      if (!partner) primary.loop = true;
      else if (primary.ended) {
        try { primary.currentTime = 0; } catch (_) { /* ignore */ }
        safePlayEl(primary);
      }
    }
  }

  function updateStemGainAndSchedule(stem, targetGain, immediateMute) {
    if (!stem || stem.broken) return;
    stem.lastTargetGain = targetGain;

    if (unlocked && !stem.buffer && !stem.bufferLoading && !stem.bufferFailed) {
      loadStemWebAudioBuffer(stem);
    }

    // Path A: Seamless Web Audio dual-buffer equal-power crossfade + GainNode ramping
    if (stem.buffer && audioCtx) {
      resumeAudioContextIfUnlocked();
      const mg = ensureStemMasterGain(stem);
      if (!mg) return;
      const now = audioCtx.currentTime;
      const clamped = (!unlocked || muted) ? 0 : Math.max(0, Math.min(1, targetGain));

      if (clamped > 0.002) {
        stem.stopAtTime = 0;
        if (!stem.isRunning) {
          const t0 = now + 0.012;
          mg.gain.cancelScheduledValues(now);
          mg.gain.setValueAtTime(0.0001, now);
          spawnCrossfadeIteration(stem, t0, true);
          stem.nextStartTime = t0 + stem.bounds.strideSec;
          stem.isRunning = true;
        } else {
          mg.gain.cancelScheduledValues(now);
          mg.gain.setValueAtTime(mg.gain.value, now);
        }
        mg.gain.setTargetAtTime(clamped, now, GAIN_TAU_SEC);
        pumpWebAudioStem(stem);
      } else if (stem.isRunning) {
        const fadeDur = immediateMute ? 0.08 : FADEOUT_SEC;
        if (stem.stopAtTime <= 0 || immediateMute) {
          mg.gain.cancelScheduledValues(now);
          mg.gain.setValueAtTime(Math.max(0.0001, mg.gain.value), now);
          mg.gain.linearRampToValueAtTime(0.0001, now + fadeDur);
          stem.stopAtTime = now + fadeDur + 0.04;
        }
        pumpWebAudioStem(stem);
      }
      ensureSchedulerTimer();
      return;
    }

    // Path B: file:// or pre-decode fallback using dual-HTMLAudioElement crossfade
    pumpHtmlFallbackStem(stem, targetGain);
    ensureSchedulerTimer();
  }

  function hasAnyRunningStem() {
    for (let i = 0; i < STEM_KEYS.length; i++) {
      const s = assets.stems[STEM_KEYS[i]];
      if (!s) continue;
      if (s.isRunning || s.lastFallbackGain > 0.004) return true;
    }
    return false;
  }

  function tickBackgroundScheduler() {
    for (let i = 0; i < STEM_KEYS.length; i++) {
      const s = assets.stems[STEM_KEYS[i]];
      if (!s || s.broken) continue;
      if (s.buffer && audioCtx) {
        if (s.isRunning) pumpWebAudioStem(s);
      } else if (s.lastFallbackGain > 0.004) {
        pumpHtmlFallbackStem(s, s.lastFallbackGain);
      }
    }
    if (!hasAnyRunningStem() && schedulerTimerId !== null && typeof clearInterval === 'function') {
      clearInterval(schedulerTimerId);
      schedulerTimerId = null;
    }
  }

  function ensureSchedulerTimer() {
    if (schedulerTimerId !== null || typeof setInterval !== 'function') return;
    if (!hasAnyRunningStem()) return;
    schedulerTimerId = setInterval(tickBackgroundScheduler, 85);
  }

  function getEls() {
    if (typeof document === 'undefined' || !document || typeof document.getElementById !== 'function') {
      return {};
    }
    return {
      groupEl: document.getElementById('audio-control-group'),
      muteBtn: document.getElementById('btn-audio-mute'),
      bgmSlider: document.getElementById('bgm-volume'),
      ambSlider: document.getElementById('amb-volume'),
      menuBgmSlider: document.getElementById('menu-bgm-volume'),
      menuAmbSlider: document.getElementById('menu-amb-volume'),
      menuBgmVal: document.getElementById('menu-bgm-val'),
      menuAmbVal: document.getElementById('menu-amb-val')
    };
  }

  function allAssetsBroken() {
    const list = [];
    for (let bi = 0; bi < assets.bgmTracks.length; bi++) {
      if (assets.bgmTracks[bi]) list.push(assets.bgmTracks[bi]);
    }
    if (assets.bgmTracks.length === 0 && assets.bgm) list.push(assets.bgm);
    list.push(
      assets.stems.wind, assets.stems.rain, assets.stems.river, assets.stems.fire, assets.stems.wildfire, assets.stems.tavern,
      assets.stingers.eureka, assets.stingers.slash
    );
    for (let di = 0; di < DECREE_KEYS.length; di++) {
      const dp = assets.decreeSfx[DECREE_KEYS[di]];
      if (dp) list.push(dp);
    }
    let created = 0;
    let broken = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i]) {
        created++;
        if (list[i].broken) broken++;
      }
    }
    return created > 0 && broken === created;
  }

  function persist() {
    writeStorage(BGM_KEY, bgmVol);
    writeStorage(AMB_KEY, ambVol);
    writeStorage(MUTE_KEY, muted ? 'true' : 'false');
  }

  function isTabHidden() {
    return Boolean(typeof document !== 'undefined' && document && document.hidden === true);
  }

  function clearBgmGapTimer() {
    if (bgmGapTimerId !== null && typeof clearTimeout === 'function') {
      clearTimeout(bgmGapTimerId);
    }
    bgmGapTimerId = null;
    bgmWaitingInGap = false;
  }

  function clearBgmFadeTimer() {
    if (bgmFadeTimerId !== null && typeof clearInterval === 'function') {
      clearInterval(bgmFadeTimerId);
    }
    bgmFadeTimerId = null;
  }

  function pickNextBgmTrackIndex(excludeIdx) {
    const tracks = assets.bgmTracks;
    if (!tracks || tracks.length === 0) return -1;
    const candidates = [];
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (t && !t.broken && t.el && i !== excludeIdx) {
        candidates.push(i);
      }
    }
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    if (excludeIdx >= 0 && excludeIdx < tracks.length) {
      const fallback = tracks[excludeIdx];
      if (fallback && !fallback.broken && fallback.el) return excludeIdx;
    }
    return -1;
  }

  function pauseAllBgmTracks(resetTime = false) {
    const tracks = assets.bgmTracks;
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (!t || !t.el) continue;
      t.el.volume = 0;
      safePauseEl(t.el);
      if (resetTime) {
        try { t.el.currentTime = 0; } catch (_) { /* ignore */ }
      }
    }
  }

  function applyActiveBgmVolume() {
    const b = assets.bgm;
    if (!b || b.broken || !b.el) return;
    const target = (muted || bgmVol <= 0 || isTabHidden()) ? 0 : quadGain(bgmVol);
    b.el.volume = Math.max(0, Math.min(1, target * bgmFadeProgress));
  }

  function startBgmFadeIn(entry) {
    clearBgmFadeTimer();
    if (!entry || entry.broken || !entry.el) return;
    bgmFadeProgress = 0;
    bgmFadeStartMs = getNowMs();
    entry.el.volume = 0;
    if (typeof setInterval !== 'function') {
      bgmFadeProgress = 1;
      applyActiveBgmVolume();
      return;
    }
    bgmFadeTimerId = setInterval(() => {
      if (!unlocked || muted || bgmVol <= 0 || isTabHidden() || assets.bgm !== entry || entry.broken || !entry.el || entry.el.paused) {
        clearBgmFadeTimer();
        return;
      }
      const elapsed = Math.max(0, getNowMs() - bgmFadeStartMs);
      const t = Math.max(0, Math.min(1, elapsed / BGM_FADE_IN_MS));
      bgmFadeProgress = Math.sin(t * Math.PI * 0.5);
      applyActiveBgmVolume();
      if (t >= 1) {
        bgmFadeProgress = 1;
        applyActiveBgmVolume();
        clearBgmFadeTimer();
      }
    }, BGM_FADE_TICK_MS);
  }

  function handleBgmPlayError(entry, idx, err, errDepth) {
    clearBgmFadeTimer();
    if (entry && entry.el) {
      entry.el.volume = 0;
    }
    const errName = err && err.name ? String(err.name) : '';
    if (!unlocked || errName === 'NotAllowedError' || errName === 'AbortError') {
      return;
    }
    if (entry) entry.broken = true;
    syncUI();
    if (errDepth < assets.bgmTracks.length && unlocked && !muted && bgmVol > 0 && !isTabHidden()) {
      const nextIdx = pickNextBgmTrackIndex(idx);
      if (nextIdx >= 0) {
        playBgmTrack(nextIdx, true, errDepth + 1, true);
      }
    }
  }

  function playBgmTrack(idx, withFadeIn = true, errDepth = 0, resetTime = true) {
    clearBgmGapTimer();
    clearBgmFadeTimer();
    let targetIdx = idx;
    let entry = (targetIdx >= 0 && targetIdx < assets.bgmTracks.length) ? assets.bgmTracks[targetIdx] : null;
    if (!entry || entry.broken || !entry.el) {
      targetIdx = pickNextBgmTrackIndex(bgmCurrentIdx);
      entry = targetIdx >= 0 ? assets.bgmTracks[targetIdx] : null;
    }
    for (let i = 0; i < assets.bgmTracks.length; i++) {
      if (i === targetIdx) continue;
      const other = assets.bgmTracks[i];
      if (!other || !other.el) continue;
      other.el.volume = 0;
      safePauseEl(other.el);
      try { other.el.currentTime = 0; } catch (_) { /* ignore */ }
    }
    if (!entry || entry.broken || !entry.el) {
      bgmCurrentIdx = -1;
      assets.bgm = null;
      syncUI();
      return false;
    }
    bgmCurrentIdx = targetIdx;
    assets.bgm = entry;
    if (!unlocked || muted || bgmVol <= 0 || isTabHidden()) {
      entry.el.volume = 0;
      safePauseEl(entry.el);
      return false;
    }
    if (resetTime) {
      try { entry.el.currentTime = 0; } catch (_) { /* ignore */ }
    }
    bgmFadeProgress = withFadeIn ? 0 : 1;
    entry.el.volume = withFadeIn ? 0 : quadGain(bgmVol);
    try {
      const p = entry.el.play();
      if (withFadeIn) startBgmFadeIn(entry);
      if (p && typeof p.catch === 'function') {
        p.catch((err) => handleBgmPlayError(entry, targetIdx, err, errDepth));
      }
      return true;
    } catch (err) {
      handleBgmPlayError(entry, targetIdx, err, errDepth);
      return false;
    }
  }

  function scheduleNextBgmTrack() {
    clearBgmGapTimer();
    clearBgmFadeTimer();
    if (!unlocked || muted || bgmVol <= 0 || isTabHidden()) return;
    if (typeof setTimeout !== 'function') {
      const nextIdx = pickNextBgmTrackIndex(bgmCurrentIdx);
      if (nextIdx >= 0) playBgmTrack(nextIdx, true, 0, true);
      return;
    }
    const span = Math.max(0, BGM_PAUSE_MAX_MS - BGM_PAUSE_MIN_MS);
    const delayMs = BGM_PAUSE_MIN_MS + Math.floor(Math.random() * (span + 1));
    bgmWaitingInGap = true;
    bgmGapTimerId = setTimeout(() => {
      bgmGapTimerId = null;
      bgmWaitingInGap = false;
      if (!unlocked || muted || bgmVol <= 0 || isTabHidden()) return;
      const nextIdx = pickNextBgmTrackIndex(bgmCurrentIdx);
      if (nextIdx >= 0) playBgmTrack(nextIdx, true, 0, true);
    }, delayMs);
  }

  function applyBgmGain() {
    if (muted || bgmVol <= 0 || isTabHidden()) {
      clearBgmGapTimer();
      clearBgmFadeTimer();
      pauseAllBgmTracks(false);
      return;
    }
    if (!unlocked) return;
    if (bgmWaitingInGap) return;
    const b = assets.bgm;
    if (!b || b.broken || !b.el) {
      const nextIdx = pickNextBgmTrackIndex(bgmCurrentIdx);
      if (nextIdx >= 0) playBgmTrack(nextIdx, true, 0, true);
      return;
    }
    if (b.el.ended) {
      const nextIdx = pickNextBgmTrackIndex(bgmCurrentIdx);
      if (nextIdx >= 0) playBgmTrack(nextIdx, true, 0, true);
      return;
    }
    if (b.el.paused) {
      playBgmTrack(bgmCurrentIdx, true, 0, false);
      return;
    }
    applyActiveBgmVolume();
  }

  function applyAllAudioState(immediateMute = false) {
    applyBgmGain();
    const ambGain = (muted || ambVol <= 0) ? 0 : quadGain(ambVol);
    for (let i = 0; i < STEM_KEYS.length; i++) {
      const k = STEM_KEYS[i];
      const stem = assets.stems[k];
      if (!stem || stem.broken) continue;
      const v = (muted || ambGain <= 0) ? 0 : (stemCurrent[k] * ambGain);
      updateStemGainAndSchedule(stem, v, immediateMute);
    }
  }

  function syncUI() {
    const { groupEl, muteBtn, bgmSlider, ambSlider, menuBgmSlider, menuAmbSlider, menuBgmVal, menuAmbVal } = getEls();
    const allBroken = allAssetsBroken();
    if (groupEl && groupEl.classList) {
      groupEl.classList.toggle('is-unavailable', allBroken);
    }
    const bgmBroken = assets.bgmTracks.length > 0 && assets.bgmTracks.every((t) => !t || t.broken);

    if (muteBtn) {
      muteBtn.disabled = allBroken;
      muteBtn.textContent = (muted || allBroken) ? '\uD83D\uDD07' : '\uD83D\uDD0A';
      muteBtn.title = allBroken
        ? 'Place .ogg audio assets in ./assets/'
        : (muted ? 'Unmute Audio (M)' : 'Mute Audio (M)');
      if (muteBtn.classList) muteBtn.classList.toggle('is-muted', muted || allBroken);
    }
    if (bgmSlider) {
      bgmSlider.disabled = allBroken;
      bgmSlider.value = String(bgmVol);
      bgmSlider.title = bgmBroken ? 'Place bgm.ogg, bgm2.ogg, bgm3.ogg in ./assets/' : `Music Volume: ${bgmVol}%`;
      if (bgmSlider.parentElement) bgmSlider.parentElement.title = bgmSlider.title;
    }
    if (ambSlider) {
      ambSlider.disabled = allBroken;
      ambSlider.value = String(ambVol);
      ambSlider.title = `Ambience & SFX: ${ambVol}%`;
      if (ambSlider.parentElement) ambSlider.parentElement.title = ambSlider.title;
    }
    if (menuBgmSlider) menuBgmSlider.value = String(bgmVol);
    if (menuAmbSlider) menuAmbSlider.value = String(ambVol);
    if (menuBgmVal) menuBgmVal.textContent = `${bgmVol}%`;
    if (menuAmbVal) menuAmbVal.textContent = `${ambVol}%`;
  }

  function toggleMute() {
    muted = !muted;
    persist();
    applyAllAudioState(muted);
    syncUI();
  }

  function setBgmVolume(val) {
    bgmVol = clampPct(val, bgmVol);
    if (bgmVol > 0 && muted) {
      muted = false;
    }
    persist();
    applyAllAudioState(false);
    syncUI();
  }

  function setAmbVolume(val) {
    ambVol = clampPct(val, ambVol);
    if (ambVol > 0 && muted) {
      muted = false;
    }
    persist();
    applyAllAudioState(false);
    syncUI();
  }

  let _unlockHandler = null;

  function unlock() {
    unlocked = true;
    ensureAudioContext();
    resumeAudioContextIfUnlocked();
    for (let i = 0; i < STEM_KEYS.length; i++) {
      loadStemWebAudioBuffer(assets.stems[STEM_KEYS[i]]);
    }
    for (let i = 0; i < DECREE_KEYS.length; i++) {
      loadDecreeWebAudioBuffer(assets.decreeSfx[DECREE_KEYS[i]]);
    }
    if (_unlockHandler && typeof window !== 'undefined' && window && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pointerdown', _unlockHandler);
      window.removeEventListener('keydown', _unlockHandler);
      _unlockHandler = null;
    }
    if (!muted) {
      applyAllAudioState(false);
    }
    return true;
  }

  function bindAutoplayUnlock() {
    if (unlockBound || typeof window === 'undefined' || !window || typeof window.addEventListener !== 'function') {
      return;
    }
    unlockBound = true;
    _unlockHandler = () => { unlock(); };
    window.addEventListener('pointerdown', _unlockHandler, { passive: true });
    window.addEventListener('keydown', _unlockHandler, { passive: true });
  }

  function bindVisibilityHandler() {
    if (visibilityBound || typeof document === 'undefined' || !document || typeof document.addEventListener !== 'function') {
      return;
    }
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        bgmPausedByVisibility = true;
        applyBgmGain();
      } else if (bgmPausedByVisibility) {
        bgmPausedByVisibility = false;
        applyBgmGain();
      }
    });
  }

  function init() {
    if (initialized) {
      syncUI();
      return;
    }
    initialized = true;

    assets.bgmTracks = [];
    for (let bi = 0; bi < BGM_TRACK_FILES.length; bi++) {
      const idx = bi;
      const src = BGM_TRACK_FILES[bi];
      const entry = { el: null, broken: false, src };
      const el = makeHtmlAudioEl(src, false, () => {
        entry.broken = true;
        syncUI();
        if (idx === bgmCurrentIdx && unlocked && !muted && bgmVol > 0 && !isTabHidden()) {
          const nextIdx = pickNextBgmTrackIndex(idx);
          if (nextIdx >= 0) {
            playBgmTrack(nextIdx, true, 1, true);
          }
        }
      });
      if (!el) {
        entry.broken = true;
      } else if (typeof el.addEventListener === 'function') {
        el.addEventListener('ended', () => {
          if (idx !== bgmCurrentIdx) return;
          scheduleNextBgmTrack();
        });
      }
      entry.el = el;
      assets.bgmTracks.push(entry);
    }
    bgmCurrentIdx = pickNextBgmTrackIndex(-1);
    assets.bgm = bgmCurrentIdx >= 0 ? assets.bgmTracks[bgmCurrentIdx] : null;
    assets.stems.wind = makeSeamlessStem('wind', './assets/amb_wind.ogg');
    assets.stems.rain = makeSeamlessStem('rain', './assets/amb_rain.ogg');
    assets.stems.river = makeSeamlessStem('river', './assets/amb_river.ogg');
    assets.stems.fire = makeSeamlessStem('fire', './assets/amb_fire.ogg');
    assets.stems.wildfire = makeSeamlessStem('wildfire', './assets/wildfire.ogg');
    assets.stems.tavern = makeSeamlessStem('tavern', './assets/amb_tavern.ogg');
    assets.stingers.eureka = makeTrack('./assets/eureka.ogg', false);
    assets.stingers.slash = makeTrack('./assets/slash.ogg', false);
    for (let i = 0; i < DECREE_KEYS.length; i++) {
      const dk = DECREE_KEYS[i];
      assets.decreeSfx[dk] = makeDecreeSfxPool(dk, DECREE_SFX_FILES[dk]);
    }

    // Pre-fetch & decode .ogg buffers when served over HTTP/HTTPS so blaze loops & decree SFX start with zero latency
    if (canFetchWebAudioBuffer()) {
      for (let i = 0; i < STEM_KEYS.length; i++) {
        loadStemWebAudioBuffer(assets.stems[STEM_KEYS[i]]);
      }
      for (let i = 0; i < DECREE_KEYS.length; i++) {
        loadDecreeWebAudioBuffer(assets.decreeSfx[DECREE_KEYS[i]]);
      }
    }

    const { muteBtn, bgmSlider, ambSlider } = getEls();
    if (muteBtn && typeof muteBtn.addEventListener === 'function') {
      muteBtn.addEventListener('click', toggleMute);
    }
    if (bgmSlider && typeof bgmSlider.addEventListener === 'function') {
      bgmSlider.addEventListener('input', (e) => {
        setBgmVolume(e && e.target ? e.target.value : bgmSlider.value);
      });
    }
    if (ambSlider && typeof ambSlider.addEventListener === 'function') {
      ambSlider.addEventListener('input', (e) => {
        setAmbVolume(e && e.target ? e.target.value : ambSlider.value);
      });
    }

    syncUI();
    bindAutoplayUnlock();
    bindVisibilityHandler();
  }

  function updateAmbience(world, appState = null, force = false) {
    if (!world || !world.grid) return null;
    const nowMs = getNowMs();
    if (!force && (nowMs - lastMixMs) < MIX_INTERVAL_MS) {
      return null;
    }
    lastMixMs = nowMs;

    if (appState && typeof appState.simSpeed === 'number') {
      currentSimSpeed = appState.simSpeed;
    }

    const T = (Sim.CONFIG && Sim.CONFIG.TILES) || {};
    const cam = (appState && appState.camera)
      ? appState.camera
      : ((Sim.App && Sim.App.camera) ? Sim.App.camera : null);
    const zoom = (cam && Number.isFinite(cam.zoom)) ? Math.max(1.0, Math.min(4.5, cam.zoom)) : 1.0;
    const zoomT = Math.max(0, Math.min(1, (zoom - 1.0) / 2.5));

    let minX = 0;
    let maxX = world.w - 1;
    let minY = 0;
    let maxY = world.h - 1;
    let centerX = world.w * 0.5;
    let centerY = world.h * 0.5;
    if (cam && Number.isFinite(cam.x) && Number.isFinite(cam.y) && Number.isFinite(cam.w) && Number.isFinite(cam.h)) {
      minX = Math.max(0, Math.floor(cam.x));
      maxX = Math.max(minX, Math.min(world.w - 1, Math.floor(cam.x + cam.w - 0.001)));
      minY = Math.max(0, Math.floor(cam.y));
      maxY = Math.max(minY, Math.min(world.h - 1, Math.floor(cam.y + cam.h - 0.001)));
      centerX = cam.x + cam.w * 0.5;
      centerY = cam.y + cam.h * 0.5;
    }
    const halfDiag = Math.max(1, Math.hypot((maxX - minX + 1) * 0.5, (maxY - minY + 1) * 0.5));

    let sampled = 0;
    let waterTiles = 0;
    let minWaterDist = Infinity;
    let burningTiles = 0;
    let minBlazeDist = Infinity;
    let litFires = 0;
    let minFireDist = Infinity;
    const isNightOrStorm = world.isExteriorLampHours
      ? world.isExteriorLampHours()
      : (world.isDuskOrDarkStorm ? world.isDuskOrDarkStorm() : (world.hour >= 18 || world.hour < 6));
    const W = world.w;

    for (let y = minY; y <= maxY; y++) {
      const row = world.grid[y];
      if (!row) continue;
      const rowOff = y * W;
      for (let x = minX; x <= maxX; x++) {
        const t = row[x];
        if (!t) continue;
        sampled++;
        const distC = Math.hypot((x + 0.5) - centerX, (y + 0.5) - centerY);
        if (t.type === T.WATER || t.type === T.WOOD_BRIDGE || t.type === T.STONE_BRIDGE) {
          waterTiles++;
          if (distC < minWaterDist) minWaterDist = distC;
        }
        if (t.onFire) {
          burningTiles++;
          if (distC < minBlazeDist) minBlazeDist = distC;
        } else if ((t.type === T.HEARTH && t.fuel > 0) ||
                   (t.type === T.BLOOMERY && t.fuel > 0) ||
                   (t.type === T.CAMPFIRE && (t.fuel === undefined || t.fuel > 0))) {
          litFires++;
          if (distC < minFireDist) minFireDist = distC;
        } else if (isNightOrStorm && t.type === T.STONE_BRAZIER &&
                   (world.isLampPostActive ? world.isLampPostActive(x, y, rowOff + x) : Boolean(t.lampLit))) {
          litFires++;
          if (distC < minFireDist) minFireDist = distC;
        }
      }
    }

    const totalWorldBurning = (typeof world._activeBurningCount === 'number' && world._activeBurningCount > burningTiles)
      ? world._activeBurningCount
      : burningTiles;

    const weather = world.weather || 'Clear';
    const isFreezingWinter = weather === 'Snow' || (world.season === 'Winter' && (world.ambientTemp || 0) < -10);

    // 1. Wind target
    if (isFreezingWinter) stemTarget.wind = 0.95;
    else if ((world.ambientTemp || 10) < -10) stemTarget.wind = 0.85;
    else if (weather === 'Rain') stemTarget.wind = 0.68;
    else stemTarget.wind = 0.58;

    // 2. Rain target
    stemTarget.rain = (weather === 'Rain') ? 0.65 : 0.0;

    // 3. River target (~0.28 overview, swelling smoothly up to 0.85-0.95 when zoomed/centered, 0.0 on dry land)
    if (waterTiles === 0) {
      stemTarget.river = 0.0;
    } else {
      const centerProx = Math.max(0, 1 - (minWaterDist / Math.max(4, halfDiag)));
      const waterRatio = waterTiles / Math.max(1, sampled);
      const presence = Math.min(1, waterTiles / 5);
      const overviewFloor = 0.28 * (1 - zoomT * 0.35) * presence;
      const zoomSwell = Math.pow(zoomT, 0.72) * presence * (0.34 + centerProx * 0.42 + Math.min(0.14, waterRatio * 0.35));
      stemTarget.river = Math.min(0.95, overviewFloor + zoomSwell);
    }

    // 4. Fire target (lit hearths/campfires/bloomery/braziers; blaze fallback only when wildfire stem is unavailable)
    const wfStem = assets.stems.wildfire;
    const wildfireUsable = Boolean(wfStem && !wfStem.broken && (wfStem.buffer || wfStem.el));
    if (litFires > 0) {
      const centerProx = Math.max(0, 1 - (minFireDist / Math.max(4, halfDiag)));
      const baseOverview = Math.min(0.22, 0.15 + Math.min(0.07, (litFires - 1) * 0.015));
      const zoomSwell = Math.pow(zoomT, 0.72) * (0.28 + centerProx * 0.22);
      stemTarget.fire = Math.min(0.65, baseOverview + zoomSwell);
    } else if (totalWorldBurning > 0 && !wildfireUsable && assets.stems.fire && !assets.stems.fire.broken) {
      const effBurn = Math.max(1, burningTiles || Math.ceil(totalWorldBurning * 0.25));
      const centerProx = burningTiles > 0 ? Math.max(0, 1 - (minBlazeDist / Math.max(4, halfDiag))) : 0;
      const sizeBoost = Math.min(0.14, (effBurn - 1) * 0.02);
      stemTarget.fire = Math.min(1.0, 0.66 + sizeBoost + zoomT * (0.20 + centerProx * 0.14));
    } else {
      stemTarget.fire = 0.0;
    }

    // 5. Wildfire target: continuous roar while ANY blaze burns (distant rumble if panned off-front so panning never stops/restarts the track!)
    if (totalWorldBurning <= 0) {
      stemTarget.wildfire = 0.0;
    } else if (burningTiles > 0) {
      const visNorm = Math.min(1, Math.log1p(burningTiles - 1) / Math.log1p(28));
      const worldNorm = Math.min(1, Math.log1p(totalWorldBurning - 1) / Math.log1p(90));
      const spreadNorm = Math.max(visNorm, worldNorm * 0.65);
      const centerProx = Math.max(0, 1 - (minBlazeDist / Math.max(4, halfDiag)));
      const baseWildfire = 0.18 + spreadNorm * 0.67;
      const zoomBoost = zoomT * (0.08 + centerProx * 0.07);
      stemTarget.wildfire = Math.min(0.98, baseWildfire + zoomBoost);
    } else {
      // Flames active off-screen while zoomed in: hold low distant wildfire rumble instead of hard-stopping!
      const distantNorm = Math.min(1, Math.log1p(totalWorldBurning) / Math.log1p(60));
      stemTarget.wildfire = 0.07 + distantNorm * 0.11;
    }

    // 6. Zoom- & proximity-gated Tavern ambience loop (only when completed Mead Hall exists, zoom >= 1.35, visible, unpaused & not in menu)
    const isPaused = Boolean(appState && appState.simSpeed === 0);
    const isInMenu = Boolean(appState && appState.inMainMenu);
    stemTarget.tavern = 0.0;
    if (!isPaused && !isInMenu && world.tavern && world.tavernEstateId > 0 && world.tavern.exists !== false && zoom >= 1.35) {
      const tv = world.tavern;
      const tvW = Number.isFinite(tv.w) ? tv.w : 1;
      const tvH = Number.isFinite(tv.h) ? tv.h : 1;
      const tvX0 = Number.isFinite(tv.x0) ? tv.x0 : (Number.isFinite(tv.cx) ? tv.cx : -999);
      const tvY0 = Number.isFinite(tv.y0) ? tv.y0 : (Number.isFinite(tv.cy) ? tv.cy : -999);
      const tvCenterX = Number.isFinite(tv.cx) && !Number.isFinite(tv.x0) ? tv.cx : (tvX0 + tvW * 0.5);
      const tvCenterY = Number.isFinite(tv.cy) && !Number.isFinite(tv.y0) ? tv.cy : (tvY0 + tvH * 0.5);
      const tvVisible = tvX0 <= maxX && (tvX0 + tvW - 1) >= minX && tvY0 <= maxY && (tvY0 + tvH - 1) >= minY;
      if (tvVisible) {
        const tvDist = Math.hypot(tvCenterX - centerX, tvCenterY - centerY);
        const proxRadius = Math.max(4, halfDiag * 0.95);
        const proximityFactor = Math.max(0, 1 - (tvDist / proxRadius));
        const zoomFactor = Math.max(0, Math.min(1, (zoom - 1.30) / 1.20));
        const patrons = world.countTavernPatrons ? world.countTavernPatrons((appState && appState.npcs) || world._npcsRef) : 0;
        const patronScale = world.countTavernPatrons ? (0.78 + Math.min(0.22, patrons * 0.04)) : 1.0;
        stemTarget.tavern = Math.min(0.92, zoomFactor * proximityFactor * patronScale * 0.92);
      }
    }

    const pauseMult = (appState && appState.simSpeed === 0) ? 0.30 : 1.0;
    const ambGain = (muted || ambVol <= 0) ? 0 : quadGain(ambVol);

    for (let i = 0; i < STEM_KEYS.length; i++) {
      const k = STEM_KEYS[i];
      const desired = k === 'tavern' ? stemTarget.tavern : (stemTarget[k] * pauseMult);
      const stem = assets.stems[k];
      if (stem && stem.buffer && audioCtx) {
        // Web Audio GainNode handles continuous sample-level smoothing via setTargetAtTime / 0.6s linearRampToValueAtTime!
        stemCurrent[k] = desired;
      } else {
        const lerpRate = k === 'tavern' ? 0.26 : 0.22;
        stemCurrent[k] += (desired - stemCurrent[k]) * lerpRate;
        if (desired === 0 && stemCurrent[k] < 0.004) stemCurrent[k] = 0;
      }
      if (!stem || stem.broken) continue;
      const finalVol = (muted || ambGain <= 0) ? 0 : (stemCurrent[k] * ambGain);
      updateStemGainAndSchedule(stem, finalVol, false);
    }

    return { ...stemTarget };
  }

  function resetAmbience() {
    for (let i = 0; i < STEM_KEYS.length; i++) {
      const k = STEM_KEYS[i];
      stemTarget[k] = 0;
      stemCurrent[k] = 0;
      const stem = assets.stems[k];
      if (!stem) continue;
      stem.lastTargetGain = 0;
      stem.lastFallbackGain = 0;
      stem.xfadePartnerStarted = false;
      stopAllStemBufferNodes(stem);
      if (stem.masterGain && audioCtx) {
        try {
          const now = audioCtx.currentTime || 0;
          stem.masterGain.gain.cancelScheduledValues(now);
          stem.masterGain.gain.setValueAtTime(0.0001, now);
        } catch (_) { /* ignore */ }
      }
      if (stem.el) {
        stem.el.volume = 0;
        safePauseEl(stem.el);
        try { stem.el.currentTime = 0; } catch (_) { /* ignore */ }
      }
      if (stem.elB) {
        stem.elB.volume = 0;
        safePauseEl(stem.elB);
        try { stem.elB.currentTime = 0; } catch (_) { /* ignore */ }
      }
    }
    if (schedulerTimerId !== null && typeof clearInterval === 'function') {
      clearInterval(schedulerTimerId);
      schedulerTimerId = null;
    }
  }

  function playDecreeSfx(name, opts = null) {
    const key = DECREE_SFX_ALIASES[name];
    if (!key || muted || ambVol <= 0 || !unlocked) return false;
    const pool = assets.decreeSfx[key];
    if (!pool || pool.broken) return false;
    const vol = Math.min(1, quadGain(ambVol) * 0.90);
    if (vol <= 0) return false;
    const rate = (opts && typeof opts.playbackRate === 'number' && Number.isFinite(opts.playbackRate) && opts.playbackRate > 0)
      ? opts.playbackRate
      : 1.0;

    // Path A: Web Audio one-shot buffer source (overlap-safe for rapid back-to-back clicks)
    if (pool.buffer && audioCtx && typeof audioCtx.createBufferSource === 'function') {
      resumeAudioContextIfUnlocked();
      try {
        const srcNode = audioCtx.createBufferSource();
        srcNode.buffer = pool.buffer;
        srcNode.loop = false;
        if (srcNode.playbackRate && typeof srcNode.playbackRate.value === 'number') {
          srcNode.playbackRate.value = rate;
        }
        const g = audioCtx.createGain();
        g.gain.value = vol;
        srcNode.connect(g);
        g.connect(audioCtx.destination);
        srcNode.onended = () => {
          try { srcNode.disconnect(); } catch (_) { /* ignore */ }
          try { g.disconnect(); } catch (_) { /* ignore */ }
        };
        srcNode.start(0);
        lastPlayedDecree = { key, src: pool.src, playCount: lastPlayedDecree.playCount + 1 };
        return true;
      } catch (_) { /* fall through to HTML5 pool */ }
    }

    // Path B: Pooled HTMLAudioElement fallback (file:// or pre-decode)
    if (!pool.els || pool.els.length === 0) return false;
    const el = pool.els[pool.cursor % pool.els.length];
    pool.cursor = (pool.cursor + 1) % pool.els.length;
    el.loop = false;
    el.volume = vol;
    try { el.playbackRate = rate; } catch (_) { /* ignore */ }
    try { el.currentTime = 0; } catch (_) { /* ignore */ }
    safePlayEl(el);
    lastPlayedDecree = { key, src: pool.src, playCount: lastPlayedDecree.playCount + 1 };
    return true;
  }

  function playStinger(name) {
    if (!name || muted || ambVol <= 0 || !unlocked) return false;
    const speed = (Sim.App && typeof Sim.App.simSpeed === 'number') ? Sim.App.simSpeed : currentSimSpeed;
    if (name === 'slash' && speed >= 10) return false;
    const entry = assets.stingers[name];
    if (!entry || entry.broken || !entry.el) return false;
    const nowMs = getNowMs();
    const cooldownMs = (name === 'slash' && speed >= 5) ? 3500 : STINGER_COOLDOWN_MS;
    if ((nowMs - (lastStingerMs[name] || -9999)) < cooldownMs) {
      return false;
    }
    lastStingerMs[name] = nowMs;
    const mult = name === 'slash' ? 0.90 : 0.85;
    const speedMult = (name === 'slash' && speed >= 5) ? 0.70 : 1.0;
    entry.el.volume = Math.min(1, quadGain(ambVol) * mult * speedMult);
    try {
      entry.el.currentTime = 0;
    } catch (_) { /* ignore */ }
    safePlay(entry);
    return true;
  }

  function playUiSfx(kind) {
    if (!kind || muted || ambVol <= 0) return false;
    if (DECREE_SFX_ALIASES[kind]) {
      if (!unlocked) return false;
      if (playDecreeSfx(kind)) return true;
      const dPool = assets.decreeSfx[DECREE_SFX_ALIASES[kind]];
      if (dPool && !dPool.broken) return false;
    }
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'suspended' && unlocked) {
      resumeAudioContextIfUnlocked();
    }
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') {
      return false;
    }
    const baseGain = quadGain(ambVol);
    if (baseGain <= 0) return false;
    const now = (typeof ctx.currentTime === 'number' && Number.isFinite(ctx.currentTime)) ? ctx.currentTime : 0;

    const triggerTone = (type, f0, f1, delay, dur, peak, sweepDur) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + delay;
      const tEnd = t0 + dur;
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t0);
      if (f1 !== f0 && typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + (sweepDur || dur));
      }
      gain.gain.setValueAtTime(0.0001, t0);
      if (typeof gain.gain.linearRampToValueAtTime === 'function') {
        gain.gain.linearRampToValueAtTime(peak, t0 + 0.008);
      } else {
        gain.gain.setValueAtTime(peak, t0 + 0.008);
      }
      if (typeof gain.gain.exponentialRampToValueAtTime === 'function') {
        gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);
      } else {
        gain.gain.setValueAtTime(0.0001, tEnd);
      }
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        try { osc.disconnect(); } catch (_) { /* ignore */ }
        try { gain.disconnect(); } catch (_) { /* ignore */ }
      };
      osc.start(t0);
      osc.stop(tEnd + 0.01);
    };

    try {
      if (kind === 'prop_place') {
        const peak = Math.min(0.22, baseGain * 0.18);
        triggerTone('triangle', 587.33, 587.33, 0, 0.22, peak, 0.08);
        triggerTone('sine', 880, 880, 0.045, 0.26, peak * 0.9, 0.10);
        return true;
      }
      if (kind === 'zone_commit') {
        const peak = Math.min(0.18, baseGain * 0.14);
        triggerTone('triangle', 320, 520, 0, 0.085, peak, 0.055);
        return true;
      }
      if (kind === 'zone_erase') {
        const peak = Math.min(0.14, baseGain * 0.11);
        triggerTone('sine', 420, 210, 0, 0.095, peak, 0.07);
        return true;
      }
      if (kind === 'smite_thunder') {
        const peak = Math.min(0.32, baseGain * 0.28);
        triggerTone('sawtooth', 190, 38, 0, 0.45, peak, 0.36);
        triggerTone('triangle', 92, 28, 0.04, 0.65, peak * 0.9, 0.55);
        triggerTone('square', 980, 140, 0, 0.07, peak * 0.45, 0.06);
        return true;
      }
      if (kind === 'tomato_splat') {
        const peak = Math.min(0.22, baseGain * 0.18);
        triggerTone('sawtooth', 280, 75, 0, 0.11, peak, 0.09);
        return true;
      }
      if (kind === 'coin_toss') {
        const peak = Math.min(0.20, baseGain * 0.16);
        triggerTone('sine', 1318.5, 1318.5, 0, 0.18, peak, 0.08);
        triggerTone('sine', 1760, 1760, 0.06, 0.22, peak * 0.85, 0.10);
        return true;
      }
      if (kind === 'fire_stoke') {
        const peak = Math.min(0.18, baseGain * 0.14);
        triggerTone('triangle', 190, 420, 0, 0.14, peak, 0.12);
        return true;
      }
      if (kind === 'bush_shake') {
        const peak = Math.min(0.15, baseGain * 0.12);
        triggerTone('triangle', 240, 160, 0, 0.07, peak, 0.06);
        triggerTone('triangle', 260, 170, 0.07, 0.08, peak * 0.85, 0.07);
        return true;
      }
      if (kind === 'plaza_bell') {
        const peak = Math.min(0.26, baseGain * 0.22);
        triggerTone('sine', 523.25, 523.25, 0, 0.85, peak, 0.35);
        triggerTone('sine', 1046.5, 1046.5, 0, 0.65, peak * 0.55, 0.28);
        return true;
      }
      if (kind === 'tavern_cheer') {
        const peak = Math.min(0.22, baseGain * 0.18);
        triggerTone('triangle', 392, 392, 0, 0.26, peak, 0.10);
        triggerTone('triangle', 587.33, 587.33, 0.07, 0.30, peak * 0.9, 0.12);
        return true;
      }
      if (kind === 'patrol_horn') {
        const peak = Math.min(0.24, baseGain * 0.20);
        triggerTone('sawtooth', 293.66, 293.66, 0, 0.22, peak * 0.75, 0.10);
        triggerTone('sawtooth', 440, 440, 0.10, 0.32, peak * 0.8, 0.16);
        return true;
      }
    } catch (_) {
      return false;
    }
    return false;
  }

  Sim.Audio = {
    init,
    unlock,
    toggleMute,
    setBgmVolume,
    setAmbVolume,
    updateAmbience,
    playStinger,
    playUiSfx,
    playDecreeSfx,
    resetAmbience,
    syncUI,
    _analyzeBufferLoopBounds: analyzeBufferLoopBounds,
    _tickSchedulerForTest: tickBackgroundScheduler,
    _getStemForTest: (k) => assets.stems[k] || null,
    _getBgmPlaylistForTest: () => assets.bgmTracks.slice(),
    _getBgmStateForTest: () => ({
      currentIdx: bgmCurrentIdx,
      currentSrc: assets.bgm ? assets.bgm.src : '',
      waitingInGap: bgmWaitingInGap,
      hasGapTimer: bgmGapTimerId !== null,
      hasFadeTimer: bgmFadeTimerId !== null,
      fadeProgress: bgmFadeProgress
    }),
    _getDecreePoolForTest: (k) => assets.decreeSfx[DECREE_SFX_ALIASES[k] || k] || null,
    _getLastDecreeForTest: () => ({ ...lastPlayedDecree }),
    _unlockForTest: () => {
      unlocked = true;
      ensureAudioContext();
      resumeAudioContextIfUnlocked();
    },
    _resetCooldownsForTest: () => { lastMixMs = -9999; lastStingerMs.eureka = -9999; lastStingerMs.slash = -9999; },
    getState: () => ({
      bgmVol,
      ambVol,
      muted,
      unlocked,
      webAudioActive: Boolean(audioCtx),
      bgmTrack: assets.bgm ? assets.bgm.src : '',
      bgmGain: (muted || bgmVol <= 0) ? 0 : quadGain(bgmVol),
      ambGain: (muted || ambVol <= 0) ? 0 : quadGain(ambVol),
      stemCurrent: { ...stemCurrent },
      stemTarget: { ...stemTarget }
    })
  };
})(typeof window !== 'undefined' ? window : globalThis);
