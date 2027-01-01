// src/ui_tooltips.js — Sim.UITooltips: Progressive Onboarding Nudges & Shared data-tip Hover Tooltips
window.Sim = window.Sim || {};

(() => {
  'use strict';

  const STORAGE_KEY = 'illmanor_onboarding_tips';
  const HOVER_DELAY_MS = 250;
  const EVAL_THROTTLE_MS = 400;
  const FADE_OUT_MS = 180;
  const NUDGE_MARGIN = 10;
  const NUDGE_GAP = 8;
  const TIP_MARGIN = 8;
  const TIP_GAP = 8;
  const INSPECTOR_DELAY_MS = 25000;

  const NUDGE_ORDER = Object.freeze([
    'inspector_names',
    'roster_tab',
    'world_stats_tab',
    'council_decrees',
    'codex_unlocks'
  ]);

  const NUDGES = Object.freeze({
    inspector_names: Object.freeze({
      id: 'inspector_names',
      text: 'Click any villager or highlighted name to open their Inspector.',
      anchorSelector: '.log-panel .log-header-row, #event-log, .inspector-panel'
    }),
    roster_tab: Object.freeze({
      id: 'roster_tab',
      text: 'View all villagers, callings, and rare Special Guests (\u2605) at a glance.',
      anchorSelector: '#tab-btn-roster, [data-tab="roster"]'
    }),
    world_stats_tab: Object.freeze({
      id: 'world_stats_tab',
      text: 'Monitor Civic elections, Economy, Town health, and Law & Lore.',
      anchorSelector: '[data-tab="stats"]'
    }),
    council_decrees: Object.freeze({
      id: 'council_decrees',
      text: 'Elected leaders enact Decrees that alter law, taxes, and justice.',
      anchorSelector: '#decrees-pill, #ui-council'
    }),
    codex_unlocks: Object.freeze({
      id: 'codex_unlocks',
      text: 'Browse discovered Special Guests, lore, and permanent unlocks.',
      anchorSelector: '#btn-codex'
    })
  });

  let _storage = (typeof localStorage !== 'undefined' && localStorage) ? localStorage : null;
  let _enabled = true;
  let _seenTips = Object.create(null);
  let _interacted = Object.create(null);
  let _activeNudgeId = '';
  let _activeAnchorEl = null;
  let _playElapsedMs = 0;
  let _lastEvalMs = -1;
  let _eurekaTriggered = false;
  let _fadeTimerId = null;
  let _resetting = false;
  let _bound = false;

  // Hover tooltip state
  let _hoverTimerId = null;
  let _pendingHoverEl = null;
  let _activeHoverEl = null;

  // DOM refs
  let _nudgeEl = null;
  let _nudgeTextEl = null;
  let _nudgeDismissEl = null;
  let _hoverTipEl = null;
  let _menuToggleEl = null;
  let _helpToggleEl = null;
  let _menuResetBtn = null;
  let _helpResetBtn = null;

  function getNowMs(override) {
    if (typeof override === 'number' && Number.isFinite(override)) return override;
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadState() {
    _enabled = true;
    _seenTips = Object.create(null);
    _interacted = Object.create(null);
    try {
      if (!_storage || typeof _storage.getItem !== 'function') return;
      const raw = _storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (parsed.enabled === false) _enabled = false;
      if (parsed.seenTips && typeof parsed.seenTips === 'object') {
        for (const k in parsed.seenTips) {
          if (parsed.seenTips[k]) _seenTips[k] = true;
        }
      }
      if (parsed.interactedFeatures && typeof parsed.interactedFeatures === 'object') {
        for (const k in parsed.interactedFeatures) {
          if (parsed.interactedFeatures[k]) _interacted[k] = true;
        }
      }
    } catch (_) {
      // Safe fallback when storage is restricted
    }
  }

  function saveState() {
    try {
      if (!_storage || typeof _storage.setItem !== 'function') return;
      const seenOut = {};
      const intOut = {};
      for (const k in _seenTips) if (_seenTips[k]) seenOut[k] = true;
      for (const k in _interacted) if (_interacted[k]) intOut[k] = true;
      _storage.setItem(STORAGE_KEY, JSON.stringify({
        enabled: _enabled,
        seenTips: seenOut,
        interactedFeatures: intOut
      }));
    } catch (_) {}
  }

  function syncSettingsUi() {
    if (_menuToggleEl) _menuToggleEl.checked = _enabled;
    if (_helpToggleEl) _helpToggleEl.checked = _enabled;
  }

  function isInMainMenu(appState) {
    if (appState && appState.inMainMenu) return true;
    if (typeof document !== 'undefined' && document && document.body && document.body.classList) {
      return document.body.classList.contains('in-main-menu');
    }
    return false;
  }

  function computeNudgePos(rect, popW, popH, vw, vh) {
    const rLeft = rect ? rect.left : NUDGE_MARGIN;
    const rTop = rect ? rect.top : NUDGE_MARGIN;
    const rBottom = rect ? rect.bottom : (rTop + 28);
    const rWidth = rect && rect.width ? rect.width : 60;

    let left = rLeft;
    let top = rBottom + NUDGE_GAP;

    if (rLeft > vw - 390 && rLeft - popW - NUDGE_GAP >= NUDGE_MARGIN) {
      // Anchor to the left of right-sidebar elements so we never block the target tab/log
      left = rLeft - popW - NUDGE_GAP;
      top = rTop;
    } else if (rBottom + NUDGE_GAP + popH > vh - NUDGE_MARGIN && rTop - popH - NUDGE_GAP >= NUDGE_MARGIN) {
      // Anchor above bottom-edge pills
      left = rLeft + (rWidth * 0.5) - (popW * 0.5);
      top = rTop - popH - NUDGE_GAP;
    } else if (rTop < 80) {
      // Anchor below topbar buttons, centered near button
      left = rLeft + (rWidth * 0.5) - (popW * 0.5);
      top = rBottom + NUDGE_GAP;
    }

    const maxLeft = Math.max(NUDGE_MARGIN, vw - popW - NUDGE_MARGIN);
    const maxTop = Math.max(NUDGE_MARGIN, vh - popH - NUDGE_MARGIN);
    return {
      left: Math.max(NUDGE_MARGIN, Math.min(maxLeft, Math.round(left))),
      top: Math.max(NUDGE_MARGIN, Math.min(maxTop, Math.round(top)))
    };
  }

  function clampHoverTipPos(rect, tipW, tipH, vw, vh) {
    const rLeft = rect ? rect.left : TIP_MARGIN;
    const rTop = rect ? rect.top : TIP_MARGIN;
    const rBottom = rect ? rect.bottom : (rTop + 20);
    const rWidth = rect && rect.width ? rect.width : 24;

    let left = rLeft + (rWidth * 0.5) - (tipW * 0.5);
    let top = rBottom + TIP_GAP;

    if (top + tipH > vh - TIP_MARGIN && rTop - tipH - TIP_GAP >= TIP_MARGIN) {
      top = rTop - tipH - TIP_GAP;
    }

    const maxLeft = Math.max(TIP_MARGIN, vw - tipW - TIP_MARGIN);
    const maxTop = Math.max(TIP_MARGIN, vh - tipH - TIP_MARGIN);
    return {
      left: Math.max(TIP_MARGIN, Math.min(maxLeft, Math.round(left))),
      top: Math.max(TIP_MARGIN, Math.min(maxTop, Math.round(top)))
    };
  }

  function findAnchor(selector) {
    if (!selector || typeof document === 'undefined' || !document.querySelector) return null;
    const parts = selector.split(',');
    for (let i = 0; i < parts.length; i++) {
      const sel = parts[i].trim();
      if (!sel) continue;
      const el = document.querySelector(sel);
      if (!el) continue;
      if (el.classList && el.classList.contains('hidden')) continue;
      if (el.getBoundingClientRect) {
        const r = el.getBoundingClientRect();
        if (r && (r.width > 0 || r.height > 0)) return el;
      } else {
        return el;
      }
    }
    return null;
  }

  function positionNudge(anchorEl) {
    if (!_nudgeEl || !_nudgeEl.style) return null;
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1280;
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 720;
    const rect = (anchorEl && typeof anchorEl.getBoundingClientRect === 'function')
      ? anchorEl.getBoundingClientRect()
      : null;
    const popRect = (typeof _nudgeEl.getBoundingClientRect === 'function')
      ? _nudgeEl.getBoundingClientRect()
      : null;
    const popW = (popRect && popRect.width > 0) ? popRect.width : (_nudgeEl.offsetWidth || 256);
    const popH = (popRect && popRect.height > 0) ? popRect.height : (_nudgeEl.offsetHeight || 58);
    const pos = computeNudgePos(rect, popW, popH, vw, vh);
    _nudgeEl.style.left = `${pos.left}px`;
    _nudgeEl.style.top = `${pos.top}px`;
    return pos;
  }

  function hideNudge(immediate = false) {
    if (_fadeTimerId !== null && typeof clearTimeout === 'function') {
      clearTimeout(_fadeTimerId);
      _fadeTimerId = null;
    }
    _activeNudgeId = '';
    _activeAnchorEl = null;
    if (!_nudgeEl || !_nudgeEl.classList) return;
    if (immediate || typeof setTimeout !== 'function') {
      _nudgeEl.classList.remove('is-fading');
      _nudgeEl.classList.add('hidden');
      return;
    }
    _nudgeEl.classList.add('is-fading');
    _fadeTimerId = setTimeout(() => {
      _fadeTimerId = null;
      if (_activeNudgeId) return;
      if (_nudgeEl && _nudgeEl.classList) {
        _nudgeEl.classList.remove('is-fading');
        _nudgeEl.classList.add('hidden');
      }
    }, FADE_OUT_MS);
  }

  function showNudge(nudgeId, anchorEl) {
    const def = NUDGES[nudgeId];
    if (!def || !_enabled || _seenTips[nudgeId] || _interacted[nudgeId]) return false;
    if (_activeNudgeId && _activeNudgeId !== nudgeId) return false;
    if (_fadeTimerId !== null && typeof clearTimeout === 'function') {
      clearTimeout(_fadeTimerId);
      _fadeTimerId = null;
    }
    _activeNudgeId = nudgeId;
    _activeAnchorEl = anchorEl || null;
    if (_nudgeEl) {
      if (_nudgeTextEl) _nudgeTextEl.textContent = def.text;
      if (_nudgeEl.classList) {
        _nudgeEl.classList.remove('is-fading');
        _nudgeEl.classList.remove('hidden');
      }
      positionNudge(_activeAnchorEl);
    }
    return true;
  }

  function markInteracted(featureId) {
    if (!featureId || !NUDGES[featureId]) return false;
    const changed = !_interacted[featureId] || !_seenTips[featureId];
    _interacted[featureId] = true;
    _seenTips[featureId] = true;
    if (changed) saveState();
    if (_activeNudgeId === featureId) hideNudge(false);
    return changed;
  }

  function dismissActive() {
    if (!_activeNudgeId) {
      hideNudge(true);
      return false;
    }
    const id = _activeNudgeId;
    _seenTips[id] = true;
    saveState();
    hideNudge(false);
    return true;
  }

  function notifyEureka() {
    _eurekaTriggered = true;
  }

  function isNudgeEligible(nudgeId, world) {
    if (!_enabled || !world) return false;
    if (_seenTips[nudgeId] || _interacted[nudgeId]) return false;
    const day = Number(world.day) || 1;
    if (nudgeId === 'inspector_names') {
      return day >= 1 && _playElapsedMs >= INSPECTOR_DELAY_MS;
    }
    if (nudgeId === 'roster_tab') {
      return day >= 2;
    }
    if (nudgeId === 'world_stats_tab') {
      return day >= 3;
    }
    if (nudgeId === 'council_decrees') {
      return Boolean(world.council && (world.council.formed || (world.council.reeveId || 0) > 0));
    }
    if (nudgeId === 'codex_unlocks') {
      const sawGate = Boolean((world.stats && (world.stats.crossroadsEvents || 0) > 0) ||
                              (world.crossroads && world.crossroads.active));
      const sawEureka = Boolean(_eurekaTriggered || (world.stats && (world.stats.eurekas || 0) > 0));
      return sawGate || sawEureka;
    }
    return false;
  }

  function evaluate(world, appState = null, nowMsOverride = undefined) {
    if (!world || isInMainMenu(appState)) {
      _lastEvalMs = -1;
      if (_activeNudgeId) hideNudge(true);
      return '';
    }
    const now = getNowMs(nowMsOverride);
    if (_lastEvalMs < 0) {
      _lastEvalMs = now;
    } else {
      const dt = now - _lastEvalMs;
      if (nowMsOverride === undefined && dt < EVAL_THROTTLE_MS && !_activeNudgeId) {
        return _activeNudgeId;
      }
      _playElapsedMs += Math.max(0, Math.min(nowMsOverride === undefined ? 1500 : 120000, dt));
      _lastEvalMs = now;
    }

    if (!_enabled) {
      if (_activeNudgeId) hideNudge(true);
      return '';
    }

    // Yield gracefully if a first-click UI tip popover is currently open
    if (Sim.UITips && typeof Sim.UITips.isOpen === 'function' && Sim.UITips.isOpen()) {
      return _activeNudgeId;
    }

    // Enforce strictly max 1 active nudge at a time
    if (_activeNudgeId) {
      if (_seenTips[_activeNudgeId] || _interacted[_activeNudgeId]) {
        hideNudge(true);
      } else {
        const curAnchor = _activeAnchorEl || findAnchor(NUDGES[_activeNudgeId].anchorSelector);
        if (curAnchor) positionNudge(curAnchor);
        return _activeNudgeId;
      }
    }

    for (let i = 0; i < NUDGE_ORDER.length; i++) {
      const id = NUDGE_ORDER[i];
      if (!isNudgeEligible(id, world)) continue;
      const anchor = findAnchor(NUDGES[id].anchorSelector);
      if (anchor) {
        showNudge(id, anchor);
        return _activeNudgeId;
      }
    }
    return '';
  }

  function setEnabled(flag) {
    _enabled = Boolean(flag);
    saveState();
    if (!_enabled) hideNudge(true);
    syncSettingsUi();
    return _enabled;
  }

  function resetHints() {
    if (_resetting) return false;
    _resetting = true;
    try {
      _seenTips = Object.create(null);
      _interacted = Object.create(null);
      _enabled = true;
      _playElapsedMs = 0;
      _lastEvalMs = -1;
      saveState();
      hideNudge(true);
      syncSettingsUi();
    } finally {
      _resetting = false;
    }
    return true;
  }

  // --- Shared Lightweight Hover Tooltip ([data-tip]) ---
  function clearHoverTimer() {
    if (_hoverTimerId !== null && typeof clearTimeout === 'function') {
      clearTimeout(_hoverTimerId);
      _hoverTimerId = null;
    }
    _pendingHoverEl = null;
  }

  function hideHoverTip() {
    clearHoverTimer();
    _activeHoverEl = null;
    if (_hoverTipEl && _hoverTipEl.classList) {
      _hoverTipEl.classList.add('hidden');
    }
  }

  function showHoverTipFor(el) {
    if (!_hoverTipEl || !el || typeof el.getAttribute !== 'function') return false;
    const raw = el.getAttribute('data-tip') || '';
    if (!raw) return false;
    _activeHoverEl = el;
    const lines = String(raw).split('\n');
    let html = '';
    if (lines.length >= 2) {
      html = `<div class="dtt-title">${escapeHtml(lines[0])}</div>` +
             `<div class="dtt-body">${escapeHtml(lines.slice(1).join('\n'))}</div>`;
    } else {
      html = `<div class="dtt-body">${escapeHtml(lines[0])}</div>`;
    }
    _hoverTipEl.innerHTML = html;
    if (_hoverTipEl.classList) _hoverTipEl.classList.remove('hidden');

    if (_hoverTipEl.style) {
      const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1280;
      const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 720;
      const rect = (typeof el.getBoundingClientRect === 'function') ? el.getBoundingClientRect() : null;
      const tRect = (typeof _hoverTipEl.getBoundingClientRect === 'function') ? _hoverTipEl.getBoundingClientRect() : null;
      const tipW = (tRect && tRect.width > 0) ? tRect.width : (_hoverTipEl.offsetWidth || 240);
      const tipH = (tRect && tRect.height > 0) ? tRect.height : (_hoverTipEl.offsetHeight || 48);
      const pos = clampHoverTipPos(rect, tipW, tipH, vw, vh);
      _hoverTipEl.style.left = `${pos.left}px`;
      _hoverTipEl.style.top = `${pos.top}px`;
    }
    return true;
  }

  function scheduleHoverTip(el) {
    if (!el || !_hoverTipEl) return;
    if (_pendingHoverEl === el || _activeHoverEl === el) return;
    clearHoverTimer();
    _pendingHoverEl = el;
    if (typeof setTimeout !== 'function') {
      showHoverTipFor(el);
      return;
    }
    _hoverTimerId = setTimeout(() => {
      _hoverTimerId = null;
      const target = _pendingHoverEl;
      _pendingHoverEl = null;
      if (target) showHoverTipFor(target);
    }, HOVER_DELAY_MS);
  }

  function handleInteractionClick(target) {
    if (!target || typeof target.closest !== 'function') return;
    if (target.closest('[data-tab="roster"]')) markInteracted('roster_tab');
    if (target.closest('[data-tab="stats"]')) markInteracted('world_stats_tab');
    if (target.closest('#decrees-pill, #decrees-bar, #ui-council')) markInteracted('council_decrees');
    if (target.closest('#btn-codex, #codex-toast')) markInteracted('codex_unlocks');
    if (target.closest('#event-log [data-entry-id], #roster-list [data-roster-npc], #roster-commonfolk-list [data-roster-npc]')) {
      markInteracted('inspector_names');
    }
  }

  function bindDom() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    _nudgeEl = document.getElementById('onboarding-nudge');
    _nudgeTextEl = document.getElementById('onboarding-nudge-text');
    _nudgeDismissEl = document.getElementById('btn-onboarding-nudge-dismiss');
    _hoverTipEl = document.getElementById('data-tip-tooltip');
    _menuToggleEl = document.getElementById('menu-tips-enabled');
    _helpToggleEl = document.getElementById('help-tips-enabled');
    _menuResetBtn = document.getElementById('btn-menu-reset-tips');
    _helpResetBtn = document.getElementById('btn-help-reset-tips');

    syncSettingsUi();
    if (_bound) return;
    _bound = true;

    if (_nudgeDismissEl && _nudgeDismissEl.addEventListener) {
      _nudgeDismissEl.addEventListener('click', (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        dismissActive();
      });
    }
    if (_menuToggleEl && _menuToggleEl.addEventListener) {
      _menuToggleEl.addEventListener('change', (e) => setEnabled(Boolean(e && e.target ? e.target.checked : _menuToggleEl.checked)));
    }
    if (_helpToggleEl && _helpToggleEl.addEventListener) {
      _helpToggleEl.addEventListener('change', (e) => setEnabled(Boolean(e && e.target ? e.target.checked : _helpToggleEl.checked)));
    }
    if (_menuResetBtn && _menuResetBtn.addEventListener) {
      _menuResetBtn.addEventListener('click', () => resetHints());
    }
    if (_helpResetBtn && _helpResetBtn.addEventListener) {
      _helpResetBtn.addEventListener('click', () => resetHints());
    }

    if (document.addEventListener) {
      document.addEventListener('click', (e) => {
        if (isInMainMenu()) return;
        if (_nudgeEl && _nudgeEl.contains && _nudgeEl.contains(e.target)) return;
        handleInteractionClick(e && e.target);
      }, true);

      document.addEventListener('mouseover', (e) => {
        const t = e && e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
        if (t) {
          scheduleHoverTip(t);
        } else if (_activeHoverEl || _pendingHoverEl) {
          hideHoverTip();
        }
      });

      document.addEventListener('mouseout', (e) => {
        const cur = _activeHoverEl || _pendingHoverEl;
        if (!cur) return;
        const rel = e && e.relatedTarget;
        if (rel && cur.contains && cur.contains(rel)) return;
        hideHoverTip();
      });

      document.addEventListener('focusin', (e) => {
        const t = e && e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
        if (t) scheduleHoverTip(t);
      });

      document.addEventListener('focusout', () => hideHoverTip());
      document.addEventListener('pointerdown', () => hideHoverTip(), true);
      document.addEventListener('scroll', () => hideHoverTip(), true);
      document.addEventListener('keydown', (e) => {
        if (e && e.key === 'Escape') hideHoverTip();
      });
    }

    if (typeof window !== 'undefined' && window && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => {
        hideHoverTip();
        if (_activeNudgeId && _activeAnchorEl) positionNudge(_activeAnchorEl);
      });
    }
  }

  loadState();
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading' && document.addEventListener) {
      document.addEventListener('DOMContentLoaded', bindDom);
    } else {
      bindDom();
    }
  }

  Sim.UITooltips = {
    STORAGE_KEY,
    HOVER_DELAY_MS,
    NUDGES,
    NUDGE_ORDER,
    _setStorage(store) {
      _storage = store || null;
      loadState();
      syncSettingsUi();
    },
    _computeNudgePos: computeNudgePos,
    _clampHoverTipPos: clampHoverTipPos,
    bindDom,
    evaluate,
    markInteracted,
    dismissActive,
    hideNudge,
    notifyEureka,
    setEnabled,
    isEnabled: () => _enabled,
    resetHints,
    hasSeen: (id) => Boolean(_seenTips[id]),
    hasInteracted: (id) => Boolean(_interacted[id]),
    getActiveNudgeId: () => _activeNudgeId,
    showHoverTipFor,
    hideHoverTip,
    getState: () => ({
      enabled: _enabled,
      activeNudgeId: _activeNudgeId,
      playElapsedMs: _playElapsedMs,
      seenTips: Object.keys(_seenTips),
      interactedFeatures: Object.keys(_interacted)
    })
  };
})();
