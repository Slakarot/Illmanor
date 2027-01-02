// src/ui_tips.js — Sim.UITips: Non-Blocking First-Click Contextual UI Tips (localStorage-persisted)
window.Sim = window.Sim || {};

(() => {
  'use strict';

  const SEEN_KEY = 'illmanor_seen_tips';
  const ENABLED_KEY = 'illmanor_tips_enabled';
  const MARGIN_PX = 12;
  const GAP_PX = 8;

  const TIPS = Object.freeze({
    zone_estates: Object.freeze({
      id: 'zone_estates',
      title: 'Estates Zone',
      body: 'Designates residential land where villagers build and expand their homes. Painting this keeps housing organized instead of sprawling randomly.'
    }),
    zone_plaza: Object.freeze({
      id: 'zone_plaza',
      title: 'Plaza Zone',
      body: 'Marks the social heart of town for the Tavern, gathering spots, and visiting merchants. Keeping it central boosts morale and foot traffic.'
    }),
    zone_craft: Object.freeze({
      id: 'zone_craft',
      title: 'Craft Zone',
      body: 'Reserves space for workshops, bloomeries, and production yards. Grouping industry here keeps noisy work away from quiet homes.'
    }),
    zone_municipal: Object.freeze({
      id: 'zone_municipal',
      title: 'Municipal Zone',
      body: "Reserved for civic landmarks like Town Hall and the Jail. Place this where you want your town's official seat of law and order."
    }),
    zone_commons: Object.freeze({
      id: 'zone_commons',
      title: 'Commons / Preserve',
      body: 'Protects open greenbelt and natural groves from being paved over. It also serves as the preferred quiet home for the Civic Cemetery.'
    }),
    dvr_clapperboard: Object.freeze({
      id: 'dvr_clapperboard',
      title: 'Chronicle Stage Replay',
      body: 'Click any clapperboard icon to watch a pixel-art replay of major town drama, brawls, or official anvil-drop executions. Great for catching up on what happened while you were looking elsewhere.'
    }),
    placeables_panel: Object.freeze({
      id: 'placeables_panel',
      title: 'Town Placeables',
      body: "Drop lamps, benches, and decor to shape your valley's look and mood. Cosmetic props stay walkable so they won't block villager paths."
    }),
    inspector_villager: Object.freeze({
      id: 'inspector_villager',
      title: 'Villager Inspector',
      body: "Check a villager's needs, psyche, rivalries, and trauma history to see why they're thriving—or about to start a brawl."
    }),
    inspector_estate: Object.freeze({
      id: 'inspector_estate',
      title: 'Estate Details & Renaming',
      body: "View who lives here, how the household is holding up, and click the estate's name to give it a custom title."
    }),
    speed_controls: Object.freeze({
      id: 'speed_controls',
      title: 'Simulation Speed',
      body: 'Fast-forward through quiet winters or pause to inspect a crisis. You can change speeds anytime without affecting simulation fairness.'
    }),
    audio_controls: Object.freeze({
      id: 'audio_controls',
      title: 'Sound & Ambience',
      body: 'Balance the soundtrack against live spatial weather, river, and hearth audio.'
    }),
    player_decrees_smite: Object.freeze({
      id: 'player_decrees_smite',
      title: 'Decrees, Coin Toss & Smite',
      body: 'Use Town Decrees, Shiny Coins, and Divine Smite to gently nudge the valley—or stir up fresh drama—without overriding villager autonomy.'
    })
  });

  let _storage = (typeof localStorage !== 'undefined' && localStorage) ? localStorage : null;
  let _seenSet = new Set();
  let _enabled = true;
  let _activeTipId = '';
  let _bound = false;

  let _popEl = null;
  let _titleEl = null;
  let _bodyEl = null;
  let _gotItBtn = null;
  let _disableBtn = null;
  let _menuToggleEl = null;
  let _helpToggleEl = null;
  let _menuResetBtn = null;
  let _helpResetBtn = null;

  function loadState() {
    _seenSet = new Set();
    _enabled = true;
    try {
      if (!_storage || typeof _storage.getItem !== 'function') return;
      const rawEnabled = _storage.getItem(ENABLED_KEY);
      if (rawEnabled === 'false' || rawEnabled === '0') _enabled = false;
      const rawSeen = _storage.getItem(SEEN_KEY);
      if (rawSeen) {
        const parsed = JSON.parse(rawSeen);
        if (Array.isArray(parsed)) {
          for (let i = 0; i < parsed.length; i++) {
            if (typeof parsed[i] === 'string' && parsed[i]) _seenSet.add(parsed[i]);
          }
        }
      }
    } catch (_) {
      // Safe fallback for private/incognito storage restrictions
    }
  }

  function saveSeen() {
    try {
      if (!_storage || typeof _storage.setItem !== 'function') return;
      _storage.setItem(SEEN_KEY, JSON.stringify(Array.from(_seenSet)));
    } catch (_) {}
  }

  function saveEnabled() {
    try {
      if (!_storage || typeof _storage.setItem !== 'function') return;
      _storage.setItem(ENABLED_KEY, _enabled ? 'true' : 'false');
    } catch (_) {}
  }

  function syncSettingsUi() {
    if (_menuToggleEl) _menuToggleEl.checked = _enabled;
    if (_helpToggleEl) _helpToggleEl.checked = _enabled;
  }

  function computeClampedPos(rect, popW, popH, vw, vh) {
    const rLeft = rect ? rect.left : MARGIN_PX;
    const rTop = rect ? rect.top : MARGIN_PX;
    const rRight = rect ? rect.right : (rLeft + 24);
    const rBottom = rect ? rect.bottom : (rTop + 24);

    let left = rLeft;
    let top = rBottom + GAP_PX;

    // Anchor left of right-sidebar elements so popover stays over canvas cleanly
    if (rLeft > vw - 390 && rLeft - popW - GAP_PX >= MARGIN_PX) {
      left = rLeft - popW - GAP_PX;
      top = rTop;
    } else if (rBottom + GAP_PX + popH > vh - MARGIN_PX && rTop - popH - GAP_PX >= MARGIN_PX) {
      // Flip above triggers near bottom edge
      top = rTop - popH - GAP_PX;
    }

    const maxLeft = Math.max(MARGIN_PX, vw - popW - MARGIN_PX);
    const maxTop = Math.max(MARGIN_PX, vh - popH - MARGIN_PX);
    left = Math.max(MARGIN_PX, Math.min(maxLeft, Math.round(left)));
    top = Math.max(MARGIN_PX, Math.min(maxTop, Math.round(top)));
    return { left, top };
  }

  function positionPopover(anchorEl) {
    if (!_popEl || !_popEl.style) return null;
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1280;
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 720;
    const rect = (anchorEl && typeof anchorEl.getBoundingClientRect === 'function')
      ? anchorEl.getBoundingClientRect()
      : null;
    const popRect = (typeof _popEl.getBoundingClientRect === 'function')
      ? _popEl.getBoundingClientRect()
      : null;
    const popW = (popRect && popRect.width > 0) ? popRect.width : 276;
    const popH = (popRect && popRect.height > 0) ? popRect.height : 126;
    const pos = computeClampedPos(rect, popW, popH, vw, vh);
    _popEl.style.left = `${pos.left}px`;
    _popEl.style.top = `${pos.top}px`;
    return pos;
  }

  function hide() {
    _activeTipId = '';
    if (_popEl && _popEl.classList) {
      _popEl.classList.add('hidden');
    }
  }

  function show(tipId, anchorEl = null) {
    if (!_enabled) return false;
    const tip = TIPS[tipId];
    if (!tip || _seenSet.has(tipId)) return false;
    _activeTipId = tipId;
    if (_popEl) {
      if (_titleEl) _titleEl.textContent = tip.title;
      if (_bodyEl) _bodyEl.textContent = tip.body;
      if (_popEl.classList) _popEl.classList.remove('hidden');
      positionPopover(anchorEl);
    }
    return true;
  }

  function markSeen(tipId) {
    if (!tipId || !TIPS[tipId]) return false;
    _seenSet.add(tipId);
    saveSeen();
    if (_activeTipId === tipId) hide();
    return true;
  }

  function dismissCurrent() {
    if (!_activeTipId) {
      hide();
      return false;
    }
    return markSeen(_activeTipId);
  }

  function setEnabled(flag) {
    _enabled = Boolean(flag);
    saveEnabled();
    if (!_enabled) hide();
    syncSettingsUi();
    return _enabled;
  }

  function disableAll() {
    return setEnabled(false);
  }

  function resetTips() {
    _seenSet.clear();
    _enabled = true;
    saveSeen();
    saveEnabled();
    hide();
    syncSettingsUi();
    return true;
  }

  function resolveTriggerTip(target) {
    if (!target || typeof target.closest !== 'function') return null;
    const zBtn = target.closest('button[data-zone-tool]');
    if (zBtn) {
      const val = zBtn.getAttribute('data-zone-tool');
      if (val === '2') return { id: 'zone_estates', el: zBtn };
      if (val === '1') return { id: 'zone_plaza', el: zBtn };
      if (val === '3') return { id: 'zone_craft', el: zBtn };
      if (val === '5') return { id: 'zone_municipal', el: zBtn };
      if (val === '4') return { id: 'zone_commons', el: zBtn };
    }
    const dvrBtn = target.closest('.log-vignette-btn, #btn-dvr-vignette-pill');
    if (dvrBtn) return { id: 'dvr_clapperboard', el: dvrBtn };
    const placeBtn = target.closest('#civic-fun-pill, #decor-pill, #btn-decor-drawer');
    if (placeBtn) return { id: 'placeables_panel', el: placeBtn };
    const speedBtn = target.closest('button[data-speed]');
    if (speedBtn) return { id: 'speed_controls', el: speedBtn };
    const audioGrp = target.closest('#audio-control-group');
    if (audioGrp) return { id: 'audio_controls', el: audioGrp };
    const decBtn = target.closest('#decrees-pill, [data-action="divine-smite"]');
    if (decBtn) return { id: 'player_decrees_smite', el: decBtn };
    return null;
  }

  function bindDom() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    _popEl = document.getElementById('ui-tip-popover');
    _titleEl = document.getElementById('ui-tip-title');
    _bodyEl = document.getElementById('ui-tip-body');
    _gotItBtn = document.getElementById('btn-ui-tip-got-it');
    _disableBtn = document.getElementById('btn-ui-tip-disable');
    _menuToggleEl = document.getElementById('menu-tips-enabled');
    _helpToggleEl = document.getElementById('help-tips-enabled');
    _menuResetBtn = document.getElementById('btn-menu-reset-tips');
    _helpResetBtn = document.getElementById('btn-help-reset-tips');

    syncSettingsUi();
    if (_bound) return;
    _bound = true;

    if (_gotItBtn) _gotItBtn.addEventListener('click', () => dismissCurrent());
    if (_disableBtn) _disableBtn.addEventListener('click', () => disableAll());
    if (_menuToggleEl) _menuToggleEl.addEventListener('change', (e) => setEnabled(Boolean(e.target.checked)));
    if (_helpToggleEl) _helpToggleEl.addEventListener('change', (e) => setEnabled(Boolean(e.target.checked)));
    if (_menuResetBtn) _menuResetBtn.addEventListener('click', () => resetTips());
    if (_helpResetBtn) _helpResetBtn.addEventListener('click', () => resetTips());

    document.addEventListener('click', (e) => {
      if (document.body && document.body.classList && document.body.classList.contains('in-main-menu')) return;
      if (!_enabled) return;
      if (_popEl && _popEl.contains && _popEl.contains(e.target)) return;
      const hit = resolveTriggerTip(e.target);
      if (hit) show(hit.id, hit.el);
    }, true);
  }

  loadState();
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindDom);
    } else {
      bindDom();
    }
  }

  Sim.UITips = {
    SEEN_KEY,
    ENABLED_KEY,
    TIPS,
    _setStorage(store) {
      _storage = store || null;
      loadState();
      syncSettingsUi();
    },
    _computeClampedPos: computeClampedPos,
    bindDom,
    show,
    hide,
    markSeen,
    dismissCurrent,
    setEnabled,
    disableAll,
    resetTips,
    isOpen: () => Boolean(_activeTipId),
    isEnabled: () => _enabled,
    hasSeen: (tipId) => _seenSet.has(tipId),
    getActiveTipId: () => _activeTipId,
    getState: () => ({
      enabled: _enabled,
      activeTipId: _activeTipId,
      seen: Array.from(_seenSet)
    })
  };
})();
