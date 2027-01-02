// src/ui.js — DOM HUD, Live Roster, Watchlist Pins, Inspector, World Stats, Chronicle & Dev Log
window.Sim = window.Sim || {};

(() => {
  Sim.initUI = function initUI(App) {
    const {
      cfg, logEl, inspectorEl, rosterEl, rosterListEl, rosterCountEl,
      rosterSearchEl, rosterPinSummaryEl, statsEl, tileTooltipEl,
      PIN_PALETTE, _suspectScratch, CHRONICLE_FILTER_KEY, chronicleFilters,
      spawnDeathMarker, spawnChroniclePing
    } = App;

  const chronicleAllBtn = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-chronicle-all') : null;
  const uiTimeEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-time') : null;
  const uiSeasonEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-season') : null;
  const uiTempEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-temp') : null;
  const uiWeatherEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-weather') : null;
  const uiWindEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-wind') : null;
  const uiPopEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-pop') : null;
  const uiCouncilEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-council') : null;
  const uiMarksEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-marks') : null;
  const uiMarketWrapEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-market-wrap') : null;
  const uiMarketEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-market') : null;
  const civicFunPillEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('civic-fun-pill') : null;
  const civicFunPillMarksEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('civic-fun-pill-marks') : null;
  const civicFunBarEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('civic-fun-bar') : null;
  const civicFunListEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('civic-fun-list') : null;
  const decorDrawerEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('civic-decor-drawer') : null;
  const decorListEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('civic-decor-list') : null;
  if (App.placementTool === undefined) App.placementTool = '';
  if (App.movingPropId === undefined) App.movingPropId = 0;
  if (App.decorDrawerOpen === undefined) App.decorDrawerOpen = false;
  const rosterClanBarEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('roster-clan-bar') : null;
  const rosterCommonfolkDrawerEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('roster-commonfolk-drawer') : null;
  const rosterCommonfolkToggleEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('roster-commonfolk-toggle') : null;
  const rosterCommonfolkChevronEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('roster-commonfolk-chevron') : null;
  const rosterCommonfolkListEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('roster-commonfolk-list') : null;
  const rosterCommonfolkCountEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-commonfolk-count') : null;
  const rosterCommonfolkHintEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('ui-commonfolk-hint') : null;
  if (App.rosterClanFilter === undefined) App.rosterClanFilter = 0;
  if (!App.commonfolkRowCache) App.commonfolkRowCache = Object.create(null);
  if (App.commonfolkDrawerOpen === undefined) App.commonfolkDrawerOpen = false;
  let npcInspectorTab = 'overview';
  let worldStatsTab = 'civic';
  let expandedTraitNpcId = 0;
  let expandedTraitId = '';
  const eurekaToastEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('eureka-toast') : null;
  let _eurekaToastNpcId = 0;
  let _eurekaToastUntilMs = 0;
  let _eurekaToastTimer = null;

  function hideEurekaToast() {
    _eurekaToastNpcId = 0;
    _eurekaToastUntilMs = 0;
    if (_eurekaToastTimer) {
      clearTimeout(_eurekaToastTimer);
      _eurekaToastTimer = null;
    }
    if (eurekaToastEl) {
      eurekaToastEl.classList.add('hidden');
      eurekaToastEl.innerHTML = '';
    }
  }

  function showEurekaToast(ev) {
    if (!ev || !eurekaToastEl) return;
    if (Sim.UITooltips && Sim.UITooltips.notifyEureka) Sim.UITooltips.notifyEureka();
    const npcId = ev.npcId || 0;
    const name = ev.name || 'A villager';
    const discipline = ev.discipline || 'Cultivator';
    _eurekaToastNpcId = npcId;
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    _eurekaToastUntilMs = nowMs + 20000; // 20 real wall-clock seconds, independent of 3x/10x sim speed!
    eurekaToastEl.innerHTML =
      `<button type="button" class="eureka-toast-focus" data-eureka-focus="${npcId}">` +
        `<span>\u2726 <b>EUREKA!</b> ${escapeLogHtml(name)} awakened as a <b>${escapeLogHtml(discipline)}</b> &mdash;</span>` +
        `<span class="eureka-toast-cta">[Click to Focus &amp; Pin]</span>` +
      `</button>` +
      `<button type="button" class="eureka-toast-close" data-eureka-close="1" title="Dismiss">&times;</button>`;
    eurekaToastEl.classList.remove('hidden');
    if (_eurekaToastTimer) clearTimeout(_eurekaToastTimer);
    if (typeof setTimeout === 'function') {
      _eurekaToastTimer = setTimeout(() => {
        const curMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (_eurekaToastUntilMs > 0 && curMs >= _eurekaToastUntilMs - 50) {
          hideEurekaToast();
        }
      }, 20050);
    }
  }

  if (eurekaToastEl && !eurekaToastEl._boundToastClick) {
    eurekaToastEl._boundToastClick = true;
    eurekaToastEl.addEventListener('click', (e) => {
      if (!e || !e.target) return;
      const closeBtn = e.target.closest ? e.target.closest('[data-eureka-close]') : ((e.target.dataset && e.target.dataset.eurekaClose) ? e.target : null);
      if (closeBtn) {
        hideEurekaToast();
        return;
      }
      const focusBtn = e.target.closest ? e.target.closest('[data-eureka-focus]') : ((e.target.dataset && e.target.dataset.eurekaFocus) ? e.target : null);
      const nid = Number((focusBtn && focusBtn.dataset && focusBtn.dataset.eurekaFocus) || _eurekaToastNpcId || 0);
      if (nid > 0 && App.world && App.npcs) {
        const target = App.npcs[nid - 1];
        if (target && target.alive) {
          if (App.world.isPinned && !App.world.isPinned(nid) && App.world.togglePin) {
            App.world.togglePin(nid);
          }
          selectNpcById(nid, true);
          if (!target.isOffMap && App.spawnChroniclePing) {
            App.spawnChroniclePing(target.x + 0.5, target.y + 0.5, 'life');
          }
        }
      }
      hideEurekaToast();
    });
  }

  // Defensive canvas-wrap cleanup so no stale DOM text overlays can duplicate the canvas legend
  function scrubCanvasWrap() {
    if (typeof document !== 'undefined' && document.querySelector) {
      const cw = document.querySelector('.canvas-wrap');
      if (cw && cw.children) {
        for (let ci = cw.children.length - 1; ci >= 0; ci--) {
          const ch = cw.children[ci];
          if (ch &&
              ch.id !== 'sim-canvas' &&
              ch.id !== 'tile-hover-tooltip' &&
              ch.id !== 'dvr-bar' &&
              ch.id !== 'dvr-collapsed-pill' &&
              ch.id !== 'dvr-top-banner' &&
              ch.id !== 'dvr-clip-actions' &&
              ch.id !== 'canvas-bottom-pills' &&
              ch.id !== 'civic-fun-pill' &&
              ch.id !== 'civic-fun-bar' &&
              ch.id !== 'decor-pill' &&
              ch.id !== 'civic-decor-drawer' &&
              ch.id !== 'zoning-pill' &&
              ch.id !== 'zoning-bar' &&
              ch.id !== 'decrees-pill' &&
              ch.id !== 'decrees-bar' &&
              ch.id !== 'survey-banner' &&
              ch.id !== 'tutorial-card' &&
              ch.id !== 'vignette-pill' &&
              ch.id !== 'crossroads-overlay') {
            cw.removeChild(ch);
          }
        }
      }
    }
  }
  scrubCanvasWrap();

  // --- v1.2.3b: ZERO-STROBE TRANSITION STABILIZER, STRUCTURAL DIFFING & HOVER-SAFE PATCHING ---
  if (typeof document !== 'undefined' && document.head && typeof document.createElement === 'function' &&
      (!document.getElementById || !document.getElementById('ui-hover-stabilizer'))) {
    const hoverStyle = document.createElement('style');
    hoverStyle.id = 'ui-hover-stabilizer';
    hoverStyle.textContent =
      '#inspector-content button, #inspector-content [data-npc-id], #inspector-content [data-estate-id], ' +
      '#inspector-content [data-jump-npc], #inspector-content [data-jump-estate], #inspector-content [data-toggle-pin], #inspector-content [data-toggle-follow], ' +
      '#inspector-content [data-npc-subtab], #inspector-content [data-trait-pill], ' +
      '#inspector-content [data-pos], #inspector-content [data-action], #inspector-content .npc-link, ' +
      '#inspector-content .hotspot-row, #inspector-content .deed-feud-btn, #inspector-content .pin-btn, ' +
      '#inspector-content .rename-inline-btn, #inspector-content .clickable, ' +
      '#stats-content button, #stats-content [data-npc-id], #stats-content [data-estate-id], ' +
      '#stats-content [data-stats-subtab], ' +
      '#stats-content [data-pos], #stats-content .npc-link { transition: none !important; }';
    document.head.appendChild(hoverStyle);
  }

  const HOVER_INTERACTIVE_SEL = '[data-npc-id]:hover, [data-estate-id]:hover, [data-jump-npc]:hover, [data-jump-estate]:hover, [data-toggle-pin]:hover, [data-toggle-follow]:hover, [data-npc-subtab]:hover, [data-stats-subtab]:hover, [data-trait-pill]:hover, [data-pos]:hover, [data-action]:hover, button:hover, .clickable:hover';
  const INTERACTIVE_TARGET_SEL = '[data-npc-id], [data-estate-id], [data-jump-npc], [data-jump-estate], [data-toggle-pin], [data-toggle-follow], [data-npc-subtab], [data-stats-subtab], [data-trait-pill], [data-pos], [data-action], button, .clickable';

  function isPanelInteractionLocked(panel) {
    if (!panel) return false;
    if (panel._isPointerDown) return true;
    if (typeof document !== 'undefined' && document.activeElement && panel.contains && panel.contains(document.activeElement)) {
      const tag = document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    }
    return false;
  }

  function isPanelHoveringInteractive(panel) {
    if (!panel) return false;
    if (panel._hoveredInteractive) return true;
    try {
      if (panel.querySelector && panel.querySelector(HOVER_INTERACTIVE_SEL)) return true;
    } catch (_) { /* ignore :hover errors in non-CSS DOM stubs */ }
    return false;
  }

  function cachePanelLiveNodes(panel) {
    panel._statMap = Object.create(null);
    panel._barMap = Object.create(null);
    panel._boundLiveCount = 0;
    if (!panel || !panel.querySelectorAll) return;
    try {
      const stats = panel.querySelectorAll('[data-stat]');
      for (let i = 0; i < stats.length; i++) {
        const el = stats[i];
        const key = (el.dataset && el.dataset.stat) || (el.getAttribute && el.getAttribute('data-stat'));
        if (key) {
          panel._statMap[key] = el;
          panel._boundLiveCount++;
        }
      }
      const bars = panel.querySelectorAll('[data-bar]');
      for (let i = 0; i < bars.length; i++) {
        const el = bars[i];
        const key = (el.dataset && el.dataset.bar) || (el.getAttribute && el.getAttribute('data-bar'));
        if (key) {
          panel._barMap[key] = el;
          panel._boundLiveCount++;
        }
      }
    } catch (_) { /* ignore */ }
  }

  function patchPanelLiveNodes(panel, live) {
    if (!panel || !live || !panel._statMap) return;
    const sMap = panel._statMap;
    const bMap = panel._barMap || {};
    if (live.texts) {
      for (const k in live.texts) {
        const node = sMap[k];
        const val = live.texts[k];
        if (node && node.textContent !== val) node.textContent = val;
      }
    }
    if (live.colors) {
      for (const k in live.colors) {
        const node = sMap[k];
        const val = live.colors[k];
        if (node && node.style && node.style.color !== val) node.style.color = val;
      }
    }
    if (live.classes) {
      for (const k in live.classes) {
        const node = sMap[k];
        const val = live.classes[k];
        if (node && node.className !== val) node.className = val;
      }
    }
    if (live.titles) {
      for (const k in live.titles) {
        const node = sMap[k];
        const val = live.titles[k];
        if (node && node.title !== val) node.title = val;
      }
    }
    if (live.borders) {
      for (const k in live.borders) {
        const node = sMap[k];
        const val = live.borders[k];
        if (node && node.style && node.style.borderLeftColor !== val) node.style.borderLeftColor = val;
      }
    }
    if (live.bars) {
      for (const k in live.bars) {
        const entry = live.bars[k];
        if (!entry) continue;
        const lbl = sMap['lbl-' + k];
        if (lbl && lbl.textContent !== entry[0]) lbl.textContent = entry[0];
        const fill = bMap[k];
        if (fill && fill.style) {
          const wStr = `${Math.max(0, Math.min(100, entry[1]))}%`;
          if (fill.style.width !== wStr) fill.style.width = wStr;
          if (entry[2] && fill.style.background !== entry[2]) fill.style.background = entry[2];
        }
      }
    }
  }

  function setPanelHtml(panel, html, className, opts = null) {
    if (!panel) return false;
    const force = Boolean(panel._forceRebuild);
    panel._forceRebuild = false;

    if (!force && isPanelInteractionLocked(panel)) {
      panel._deferredHtml = html;
      panel._deferredClass = className;
      panel._deferredOpts = opts;
      return false;
    }
    if (className !== undefined && panel.className !== className) {
      panel.className = className;
    }

    const structKey = (opts && opts.structKey) ? String(opts.structKey) : '';
    const entityKey = (opts && opts.entityKey) ? String(opts.entityKey) : '';
    const live = (opts && opts.live) ? opts.live : null;

    // Fast in-place patch when structure hasn't changed (0 innerHTML writes while numbers tick!)
    if (!force && structKey && panel._structKey === structKey && panel._boundLiveCount > 0) {
      if (live) patchPanelLiveNodes(panel, live);
      return false;
    }

    // Hover-safe deferral: while cursor hovers an interactive element on the same entity, preserve DOM nodes
    const sameEntity = !entityKey || !panel._entityKey || panel._entityKey === entityKey;
    if (!force && sameEntity && isPanelHoveringInteractive(panel)) {
      if (live && panel._boundLiveCount > 0) patchPanelLiveNodes(panel, live);
      panel._deferredHtml = html;
      panel._deferredClass = className;
      panel._deferredOpts = opts;
      return false;
    }

    panel._deferredHtml = undefined;
    panel._deferredClass = undefined;
    panel._deferredOpts = undefined;

    if (!force && panel._lastHtml === html) {
      if (structKey) panel._structKey = structKey;
      if (entityKey) panel._entityKey = entityKey;
      return false;
    }

    panel._lastHtml = html;
    panel._structKey = structKey;
    panel._entityKey = entityKey;
    panel.innerHTML = html;
    cachePanelLiveNodes(panel);
    return true;
  }

  function flushDeferredPanel(panel) {
    if (!panel || panel._deferredHtml === undefined) return;
    if (isPanelInteractionLocked(panel) || isPanelHoveringInteractive(panel)) return;
    const nextH = panel._deferredHtml;
    const nextC = panel._deferredClass;
    const nextO = panel._deferredOpts;
    panel._deferredHtml = undefined;
    panel._deferredClass = undefined;
    panel._deferredOpts = undefined;
    setPanelHtml(panel, nextH, nextC, nextO);
  }

  function bindPanelPointerGuard(panel) {
    if (!panel || panel._pointerGuardBound) return;
    panel._pointerGuardBound = true;
    panel.addEventListener('pointerdown', () => {
      panel._isPointerDown = true;
    });
    panel.addEventListener('mouseover', (e) => {
      const hit = (e && e.target && e.target.closest) ? e.target.closest(INTERACTIVE_TARGET_SEL) : null;
      panel._hoveredInteractive = Boolean(hit);
    });
    panel.addEventListener('mouseout', (e) => {
      const nextEl = e && e.relatedTarget;
      if (nextEl && panel.contains && panel.contains(nextEl)) {
        const hit = nextEl.closest ? nextEl.closest(INTERACTIVE_TARGET_SEL) : null;
        panel._hoveredInteractive = Boolean(hit);
      } else {
        panel._hoveredInteractive = false;
      }
      if (!panel._hoveredInteractive) flushDeferredPanel(panel);
    });
    panel.addEventListener('mouseleave', () => {
      panel._hoveredInteractive = false;
      flushDeferredPanel(panel);
    });
    const release = () => {
      if (!panel._isPointerDown) return;
      panel._isPointerDown = false;
      if (panel._deferredHtml !== undefined) {
        setTimeout(() => {
          flushDeferredPanel(panel);
        }, 0);
      }
    };
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pointerup', release);
      window.addEventListener('pointercancel', release);
      window.addEventListener('blur', release);
    }
  }
  bindPanelPointerGuard(inspectorEl);
  bindPanelPointerGuard(statsEl);

  function buildDangerForecastSection(live) {
    if (!App.world || (App.viewMode !== 'danger' && App.viewMode !== 'crime') || !App.world.getDangerForecast) {
      return { html: '', structSig: 'none' };
    }
    const fc = App.world.getDangerForecast(App.npcs);
    if (!fc) return { html: '', structSig: 'none' };
    if (live) {
      live.borders['fc-card'] = fc.tensionColor;
      live.texts['fc-tension'] = `${fc.tensionLevel} (${fc.tensionScore})`;
      live.colors['fc-tension'] = fc.tensionColor;
    }
    const sigParts = [];
    const rowsHtml = fc.hotspots.length > 0
      ? fc.hotspots.map((hs, idx) => {
          const idAttr = hs.npcId > 0
            ? ` data-npc-id="${hs.npcId}"`
            : (hs.estateId > 0 ? ` data-estate-id="${hs.estateId}"` : '');
          const riskKey = `fc-risk-${idx}`;
          const detKey = `fc-detail-${idx}`;
          if (live) {
            live.texts[riskKey] = hs.riskLabel;
            live.colors[riskKey] = hs.riskColor;
            live.texts[detKey] = hs.detail;
          }
          sigParts.push(`${hs.npcId || 0}:${hs.estateId || 0}:${hs.x},${hs.y}:${hs.title}`);
          return `
            <button type="button" class="hotspot-row" data-pos="${hs.x},${hs.y}"${idAttr}>
              <div class="hotspot-title">
                <span>${escapeLogHtml(hs.title)}</span>
                <span data-stat="${riskKey}" style="color:${hs.riskColor}; font-size:10px;">${escapeLogHtml(hs.riskLabel)}</span>
              </div>
              <div class="hotspot-detail" data-stat="${detKey}">${escapeLogHtml(hs.detail)}</div>
            </button>`;
        }).join('')
      : '<div style="font-size:11px; color:#94a3b8; margin-top:3px;">Valley currently calm — no critical flashpoints predicted.</div>';
    return {
      structSig: sigParts.length > 0 ? sigParts.join('|') : 'calm',
      html: `
      <div class="danger-forecast-card" data-stat="fc-card" style="border-left-color:${fc.tensionColor}">
        <div class="danger-forecast-head">
          <span>Predictive Danger Forecast</span>
          <span class="danger-tension-pill" data-stat="fc-tension" style="color:${fc.tensionColor}">${fc.tensionLevel} (${fc.tensionScore})</span>
        </div>
        ${rowsHtml}
      </div>`
    };
  }

  const CHRONICLE_CATS = (Sim.CHRONICLE_CATEGORIES && Sim.CHRONICLE_CATEGORIES.length)
    ? Sim.CHRONICLE_CATEGORIES
    : ['crime', 'drama', 'life', 'season', 'build', 'blockers'];

  function areAllChronicleCategoriesChecked() {
    for (let i = 0; i < CHRONICLE_CATS.length; i++) {
      if (!chronicleFilters[CHRONICLE_CATS[i]]) return false;
    }
    return true;
  }

  function isChronicleEntryVisible(entry) {
    if (!entry) return false;
    if (App.chronicleShowAll) return true;
    const cat = entry.category;
    if (cat && Object.prototype.hasOwnProperty.call(chronicleFilters, cat)) {
      return Boolean(chronicleFilters[cat]);
    }
    // Never silently drop an entry if its category key isn't in chronicleFilters!
    return true;
  }

  function syncChronicleAllBtn() {
    if (chronicleAllBtn) {
      chronicleAllBtn.classList.toggle('is-active', areAllChronicleCategoriesChecked());
    }
  }

  function loadChronicleFilters() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(CHRONICLE_FILTER_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            for (const k of CHRONICLE_CATS) {
              if (typeof parsed[k] === 'boolean') chronicleFilters[k] = parsed[k];
            }
            if (parsed._showAll === true) {
              for (const k of CHRONICLE_CATS) chronicleFilters[k] = true;
            }
            App.chronicleShowAll = areAllChronicleCategoriesChecked();
          }
        }
      }
    } catch (_) { /* ignore sandbox/file:// storage errors */ }
    syncChronicleAllBtn();
  }

  function saveChronicleFilters() {
    try {
      if (typeof localStorage !== 'undefined') {
        const payload = Object.assign({}, chronicleFilters, { _showAll: Boolean(App.chronicleShowAll) });
        localStorage.setItem(CHRONICLE_FILTER_KEY, JSON.stringify(payload));
      }
    } catch (_) { /* ignore */ }
  }

  function setSidebarTab(tabName) {
    App.activeTab = tabName;
    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    if (inspectorEl) inspectorEl.classList.toggle('hidden', tabName !== 'inspector');
    if (rosterEl) rosterEl.classList.toggle('hidden', tabName !== 'roster');
    if (statsEl) statsEl.classList.toggle('hidden', tabName !== 'stats');
    if (tabName === 'stats') {
      if (!App.inMainMenu && Sim.UITooltips && Sim.UITooltips.markInteracted) Sim.UITooltips.markInteracted('world_stats_tab');
      renderWorldStats();
    } else if (tabName === 'roster') {
      if (!App.inMainMenu && Sim.UITooltips && Sim.UITooltips.markInteracted) Sim.UITooltips.markInteracted('roster_tab');
      renderRoster();
    } else renderInspector();
  }

  function syncRosterSelectionHighlight() {
    for (const idStr in App.rosterRowCache) {
      const rec = App.rosterRowCache[idStr];
      if (rec && rec.root && rec.root.classList) {
        rec.root.classList.toggle('is-selected', Number(idStr) === App.selectedNpcId);
      }
    }
    if (App.commonfolkRowCache) {
      for (const idStr in App.commonfolkRowCache) {
        const rec = App.commonfolkRowCache[idStr];
        if (rec && rec.root && rec.root.classList) {
          rec.root.classList.toggle('is-selected', Number(idStr) === App.selectedNpcId);
        }
      }
    }
  }

  function selectNpcById(npcId, switchToInspector = false) {
    const target = (npcId > 0 && App.npcs[npcId - 1] && App.npcs[npcId - 1].alive) ? App.npcs[npcId - 1] : null;
    if (App.camera && App.camera.followNpcId > 0 && App.camera.followNpcId !== (target ? target.id : 0) && App.setFollowNpc) {
      App.setFollowNpc(0);
    }
    if (target) {
      App.setSelection({ type: 'npc', id: target.id, npc: target });
      if (!App.inMainMenu && Sim.Tutorial && Sim.Tutorial.onAction) {
        Sim.Tutorial.onAction('inspect_npc', { npcId: target.id });
      }
      if (!App.inMainMenu && Sim.UITips && Sim.UITips.show) {
        Sim.UITips.show('inspector_villager', (typeof document !== 'undefined' && document.querySelector) ? (document.querySelector('.inspector-panel') || null) : null);
      }
      if (!App.inMainMenu && Sim.UITooltips && Sim.UITooltips.markInteracted) {
        Sim.UITooltips.markInteracted('inspector_names');
      }
    } else {
      App.clearSelection();
    }
    syncRosterSelectionHighlight();
    if (switchToInspector && target) {
      setSidebarTab('inspector');
    } else if (App.activeTab === 'inspector') {
      renderInspector();
    } else if (App.activeTab === 'roster') {
      renderRoster();
    }
  }

  // v1.2.2: Clicking a COBBLE_ROAD or worn DIRT_PATH tile opens a Road card (Public Right-of-Way status, underlying lot & recent crime history)
  function trySelectRoadTile(tx, ty, switchToInspector = true) {
    if (!App.world || !App.world.inBounds(tx, ty)) return false;
    const tile = App.world.grid[ty][tx];
    const rKind = App.world.roadGrid ? App.world.roadGrid[ty * App.world.w + tx] : 0;
    if (tile.type !== cfg.TILES.COBBLE_ROAD && rKind <= 0) return false;
    if (App.camera && App.camera.followNpcId > 0 && App.setFollowNpc) App.setFollowNpc(0);
    App.setSelection({ type: 'road', x: tx, y: ty });
    syncRosterSelectionHighlight();
    if (switchToInspector) setSidebarTab('inspector');
    else if (App.activeTab === 'inspector') renderInspector();
    return true;
  }

  function getInteractivePropAt(a, b, c) {
    let w;
    let tx;
    let ty;
    if (typeof a === 'number') {
      w = App.world;
      tx = a;
      ty = b;
    } else {
      w = a;
      tx = b;
      ty = c;
    }
    if (!w || !w.inBounds || !w.inBounds(tx, ty)) return null;
    const tile = w.grid[ty] && w.grid[ty][tx];
    if (!tile) return null;
    const T = cfg.TILES;
    const tp = tile.type;
    if (tile.crimeScene && (tile.crimeScene.bloodLevel > 0.02 || !tile.crimeScene.buried)) {
      return { x: tx, y: ty, kind: 'crime_scene', entry: PROP_INSPECTORS.crime_scene };
    }
    if (tp && tp.propKind && PROP_INSPECTORS[tp.propKind]) {
      return { x: tx, y: ty, kind: tp.propKind, entry: PROP_INSPECTORS[tp.propKind] };
    }
    if (
      tp === T.IRON_BAR_WALL ||
      tp === T.CELL_DOOR ||
      (w.gaolEstateId > 0 && tile.isIndoors && tile.roomId > 0 && w.getEstateIdForRoom && w.getEstateIdForRoom(tile.roomId) === w.gaolEstateId)
    ) {
      return { x: tx, y: ty, kind: 'gaol_cell', entry: PROP_INSPECTORS.gaol_cell };
    }
    if (w.isMarketStallAt && w.isMarketStallAt(tx, ty)) {
      return { x: tx, y: ty, kind: 'market_stall', entry: PROP_INSPECTORS.market_stall };
    }
    if (w.getSeasonalDecorAt && w.getSeasonalDecorAt(tx, ty)) {
      return { x: tx, y: ty, kind: 'seasonal_decor', entry: PROP_INSPECTORS.seasonal_decor };
    }
    return null;
  }

  function selectPropAt(tx, ty, switchToInspector = true) {
    const prop = getInteractivePropAt(tx, ty);
    if (!prop) return false;
    if (App.camera && App.camera.followNpcId > 0 && App.setFollowNpc) App.setFollowNpc(0);
    App.setSelection({ type: 'prop', kind: prop.kind, x: prop.x, y: prop.y });
    syncRosterSelectionHighlight();
    if (switchToInspector) setSidebarTab('inspector');
    else if (App.activeTab === 'inspector') renderInspector();
    return true;
  }

  function buildEstateShortcutBtn(x, y) {
    const w = App.world;
    if (!w || !w.getTileOwnershipInfo || !w.inBounds(x, y)) return '';
    const info = w.getTileOwnershipInfo(x, y, App.npcs);
    const eid = info && info.effectiveEstateId ? info.effectiveEstateId : 0;
    if (eid <= 0) return '';
    const estDisp = w.getEstateDisplayName ? w.getEstateDisplayName(eid, App.npcs) : `Estate #${eid}`;
    return `<button type="button" class="prop-estate-link" data-jump-estate="${eid}">\uD83C\uDFE0 Inspect ${escapeLogHtml(estDisp)}</button>`;
  }

  function formatWoundLabel(woundType) {
    if (woundType === 'iron_blade') return 'Precision Iron Blade Wound';
    if (woundType === 'iron_cleave') return 'Heavy Iron Cleave (Iron Axe)';
    if (woundType === 'slash') return 'Deep Slashing Wounds (Stone Axe)';
    if (woundType === 'poison') return 'Nightshade Toxin (Alkaloid Discoloration)';
    if (woundType === 'arson') return 'Fatal Arson / Fire Trauma';
    if (woundType === 'inconclusive') return 'Inconclusive / Murky Findings';
    if (woundType === 'racketeering') return 'Organized Racketeering & Extortion';
    if (woundType === 'dark_cult') return 'Clandestine Cult Conspiracy';
    return 'Heavy Blunt Trauma (Club / Force)';
  }

  function formatCustodyStageLabel(stage) {
    const map = {
      undiscovered: 'Undiscovered',
      reported: 'Reported',
      scene_secured: 'Scene Secured',
      awaiting_pickup: 'Awaiting Pickup',
      in_transit: 'In Transit',
      autopsying: 'Autopsying',
      released_for_burial: 'Released for Burial',
      buried: 'Buried',
      closed: 'Closed'
    };
    return map[stage] || stage || 'Reported';
  }

  function findPropForNpc(a, b) {
    const w = (b !== undefined) ? a : App.world;
    const npc = (b !== undefined) ? b : a;
    if (!npc || !w || !w.grid || !w.getRegistryForTile) return null;
    const T = cfg.TILES;
    const myEstId = (npc.homeRoomId > 0 && w.getEstateIdForRoom) ? w.getEstateIdForRoom(npc.homeRoomId) : 0;
    let wantTypes = null;
    let label = '';
    if (npc.geniusRole === 'Sleuth') {
      wantTypes = [T.CASE_LEDGER];
      label = '\uD83D\uDCD6 Read Case Ledger';
    } else if (npc.geniusRole === 'Blacksmith') {
      wantTypes = [T.FORGE_LEDGER, T.BLOOMERY, T.ANVIL, T.ARMORY_RACK];
      label = '\u2692 Inspect Forge Station';
    } else if (npc.geniusRole === 'Cultivator') {
      wantTypes = [T.SEED_LEDGER];
      label = '\uD83C\uDF31 Read Seed Ledger';
    } else if (npc.geniusRole === 'Alchemist') {
      wantTypes = [T.ALCHEMY_LEDGER, T.ALEMBIC, T.APOTHECARY_SHELF];
      label = '\u2697 Inspect Apothecary';
    } else if (npc.calling === 'Gravetender') {
      wantTypes = [T.MORGUE_SLAB];
      label = '\u26B0 Inspect Morgue Slab';
    } else {
      return null;
    }
    let best = null;
    let bestRank = -1;
    let bestDist = Infinity;
    for (let wi = 0; wi < wantTypes.length; wi++) {
      const wt = wantTypes[wi];
      const reg = w.getRegistryForTile(wt);
      if (!reg || reg.length === 0) continue;
      for (let i = 0; i < reg.length; i++) {
        const ref = reg[i];
        const gx = ref.x;
        const gy = ref.y;
        const t = w.grid[gy] && w.grid[gy][gx];
        if (!t || t.type !== wt) continue;
        const isOwned = w.getSpecialistPropOwnerId
          ? (w.getSpecialistPropOwnerId(t) === npc.id)
          : (t.ledgerAuthorId === npc.id || t.morgueOwnerId === npc.id || t.forgeOwnerId === npc.id ||
             t.alchemyOwnerId === npc.id || (t.apothecary && t.apothecary.ownerId === npc.id) ||
             (t.armory && t.armory.ownerId === npc.id));
        const estId = (t.roomId > 0 && w.getEstateIdForRoom)
          ? w.getEstateIdForRoom(t.roomId)
          : (t.alchemyEstateId || t.forgeEstateId || t.ledgerEstateId || t.morgueEstateId || 0);
        const sameEstate = (myEstId > 0 && estId === myEstId);
        const rank = isOwned ? 3 : (sameEstate ? 2 : 1);
        const dist = Math.abs(gx - (npc.x || 0)) + Math.abs(gy - (npc.y || 0));
        if (rank > bestRank || (rank === bestRank && dist < bestDist)) {
          bestRank = rank;
          bestDist = dist;
          best = { x: gx, y: gy, label };
        }
      }
    }
    return best;
  }

  function findVillageStationOwner(predicate) {
    for (let i = 0; i < App.npcs.length; i++) {
      const n = App.npcs[i];
      if (n && n.alive && predicate(n)) return n;
    }
    return null;
  }

  function renderBarHtml(live, key, label, val, color) {
    live.bars[key] = [label, val, color];
    return `
      <div class="bar-row">
        <span class="bar-label" data-stat="lbl-${key}">${label}</span>
        <div class="bar-track"><div class="bar-fill" data-bar="${key}" style="width:${Math.max(0, Math.min(100, val))}%; background:${color}"></div></div>
      </div>`;
  }

  function renderCaseLedgerInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:case_ledger:${x},${y}`;
    if (!tile || tile.type !== T.CASE_LEDGER) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Case Ledger at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const sleuth = findVillageStationOwner((n) => n.geniusRole === 'Sleuth') ||
      (tile.ledgerAuthorId > 0 ? App.npcs[tile.ledgerAuthorId - 1] : null);
    const isCorruptFixer = Boolean(sleuth && sleuth.isBornCorruptGenius && sleuth.isBornCorruptGenius());
    const sleuthAction = (sleuth && sleuth.alive) ? (sleuth.action || 'On duty') : 'Vacant / Unassigned';
    live.texts['cl-sleuth-action'] = sleuthAction;

    const apprentices = [];
    const exposedList = [];
    for (let i = 0; i < App.npcs.length; i++) {
      const o = App.npcs[i];
      if (!o || !o.alive) continue;
      if ((o.sleuthLessons || 0) > 0 && (!sleuth || o.id !== sleuth.id)) apprentices.push(o);
      if (o.exposedDarkTraits && o.exposedDarkTraits.length > 0) exposedList.push(o);
    }

    let corruptFixerHtml = '';
    let corruptSig = '';
    if (isCorruptFixer && sleuth) {
      const bmTarget = (sleuth._lastBlackmailTargetId > 0) ? App.npcs[sleuth._lastBlackmailTargetId - 1] : null;
      const framedParts = [];
      if (w.activeCases) {
        for (let ci = 0; ci < w.activeCases.length; ci++) {
          const ac = w.activeCases[ci];
          if (ac && !ac.resolved && ac._framedTargetId > 0 && App.npcs[ac._framedTargetId - 1]) {
            framedParts.push(`${formatNpcLink(App.npcs[ac._framedTargetId - 1], '', true)} (Case #${ac.id})`);
          }
        }
      }
      const bmHtml = bmTarget
        ? `Extorting ${formatNpcLink(bmTarget, sleuth._lastBlackmailTrait ? ` [${sleuth._lastBlackmailTrait}]` : '', true)}`
        : 'No active extortion target';
      const frHtml = framedParts.length > 0 ? framedParts.join(', ') : 'None';
      corruptSig = `C:${bmTarget ? bmTarget.id : 0}:${framedParts.length}`;
      corruptFixerHtml = `
        <div class="meta-box" style="grid-column: span 2; border-left: 2px solid #f43f5e; background:#23131b;">
          <b style="color:#fda4af">Corrupt Fixer Activity</b><br>
          <span style="color:#cbd5e1">Blackmail: ${bmHtml}</span><br>
          <span style="color:#cbd5e1">Framed Suspect: ${frHtml}</span>
        </div>`;
    }

    const activeCases = (w.activeCases || []).filter((c) => c && !c.resolved);
    const activeCasesHtml = activeCases.length > 0
      ? activeCases.map((c) => {
          const stage = c.custodyStage || 'reported';
          const cv = c.coronerVerdict;
          const cvText = cv
            ? (cv.corrupt
              ? `<span style="color:#fca5a5">Coroner: ${escapeLogHtml(cv.by || 'Undertaker')} — Inconclusive / Murky</span>`
              : `<span style="color:#a7f3d0">${c.woundType === 'poison' ? 'Toxicology' : 'Coroner'}: ${escapeLogHtml(cv.by || 'Undertaker')} — ${escapeLogHtml(formatWoundLabel(cv.weapon))}${cv.primeSuspectName ? ` (Match: ${escapeLogHtml(cv.primeSuspectName)})` : ''}</span>`)
            : '<span style="color:#94a3b8">Coroner: Pending autopsy</span>';
          const auditLine = c.poisonAuditedBySleuth
            ? `<div style="font-size:10px; color:#5eead4; margin-bottom:4px;">\u2697 Formulary Audit: ${c.poisonSupplierName ? `Traced supplier ${escapeLogHtml(c.poisonSupplierName)} via Alchemy Ledger` : 'Matched missing nightshade tinctures on Alchemy Ledger'}</div>`
            : '';
          const board = w.getCaseSuspectBoard ? w.getCaseSuspectBoard(c, App.npcs) : [];
          const boardHtml = board.length > 0
            ? board.map((sr) => {
                const pct = Math.round(sr.conf * 100);
                const badgesHtml = sr.badges.map((b) => `<span class="anchor-badge anchor-${b.kind}">${escapeLogHtml(b.label)}</span>`).join('');
                const watchTag = sr.isCondemned
                  ? '<span class="anchor-badge anchor-watch">Condemned</span>'
                  : (sr.isImprisoned
                    ? '<span class="anchor-badge anchor-watch">In Jail</span>'
                    : (sr.watchDispatched ? '<span class="anchor-badge anchor-watch">Watch Dispatched</span>' : ''));
                const sObj = App.npcs[sr.id - 1];
                const barCol = sr.hasAnchor ? '#ef4444' : '#f59e0b';
                return `
                  <div class="suspect-row">
                    <div class="suspect-row-top">
                      <span>${sObj ? formatNpcLink(sObj, ` (${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(sr.calling) : sr.calling})`, sr.hasAnchor) : escapeLogHtml(sr.name)}</span>
                      <span style="color:#cbd5e1; font-weight:700;">${pct}%</span>
                    </div>
                    <div class="suspect-bar-track"><div class="suspect-bar-fill" style="width:${Math.max(4, pct)}%; background:${barCol}"></div></div>
                    <div class="suspect-badges">${badgesHtml}${watchTag}</div>
                  </div>`;
              }).join('')
            : '<div style="font-size:10.5px; color:#64748b; padding:3px 0;">No suspects named yet — gathering clues...</div>';
          return `
            <div class="dossier-case-card">
              <div class="dossier-case-head">
                <span><b style="color:#fca5a5">#${c.id} ${escapeLogHtml(c.victimName)}</b> <span style="color:#94a3b8; font-size:10px;">D${c.dayOpened || '?'} ${escapeLogHtml(c.timeOpened || '')}</span></span>
                <span style="display:inline-flex; align-items:center; gap:4px;">
                  <span class="dossier-stage-pill">${escapeLogHtml(formatCustodyStageLabel(stage))}</span>
                  <button type="button" class="prop-quick-btn" style="padding:1px 5px;" data-pos="${c.x},${c.y}" title="Ping crime scene">\u2316 (${c.x},${c.y})</button>
                </span>
              </div>
              <div style="font-size:10.5px; color:#cbd5e1; margin:3px 0;">${escapeLogHtml(formatWoundLabel(c.woundType))}</div>
              <div style="font-size:10px; margin-bottom:5px;">${cvText}</div>
              ${auditLine}
              <div style="font-size:9.5px; font-weight:700; color:#64748b; text-transform:uppercase; margin-bottom:3px;">Suspect Board (${board.length})</div>
              ${boardHtml}
            </div>`;
        }).join('')
      : '<div class="meta-box" style="color:#64748b; margin-top:4px;">No active open murder or arson cases.</div>';

    const closedCases = w.recentClosedCases || [];
    const closedHtml = closedCases.length > 0
      ? closedCases.map((cc) => {
          const convObj = cc.convictedId > 0 ? App.npcs[cc.convictedId - 1] : null;
          const whoHtml = convObj ? formatNpcLink(convObj, '', Boolean(cc.wasGuilty)) : (cc.convictedName ? escapeLogHtml(cc.convictedName) : 'Unresolved');
          const truth = cc.wasGuilty === true ? ' • Guilty' : (cc.wasGuilty === false ? ' • Wrongful!' : '');
          return `<div class="journal-item"><b>#${cc.id} ${escapeLogHtml(cc.victimName)}</b> — <span style="color:#93c5fd">${escapeLogHtml(cc.outcome)}</span> (${whoHtml}${truth}) • D${cc.dayClosed}</div>`;
        }).join('')
      : '<div class="journal-item">No recently closed cases.</div>';

    const appHtml = apprentices.length > 0
      ? apprentices.map((a) => formatNpcLink(a, ` (${(a.sleuthLessons || 0).toFixed(1)}/3)`)).join(' • ')
      : '<span class="npc-dead-ref">None</span>';
    const expHtml = exposedList.length > 0
      ? exposedList.map((e) => formatNpcLink(e, ` [${e.exposedDarkTraits.join(', ')}]`, true)).join(' • ')
      : '<span class="npc-dead-ref">None exposed</span>';

    const socList = (w.societies || []).filter((sc) => sc && (sc.active || sc.dismantled));
    const conspiracyHtml = socList.length > 0
      ? socList.map((sc) => {
          const pct = Math.round((sc.sleuthProgress || 0) * 100);
          const isSynd = sc.type === 'syndicate';
          const accent = isSynd ? '#f59e0b' : '#c084fc';
          const statusBadge = sc.dismantled
            ? `<span class="anchor-badge anchor-cleared">Dismantled D${sc.dismantledDay || '?'}</span>`
            : (sc.warrantIssued
              ? '<span class="anchor-badge anchor-exposed">Warrant Issued</span>'
              : (sc.hqDiscovered ? '<span class="anchor-badge anchor-watch">HQ Found</span>' : ''));
          const hqBtn = (!sc.dismantled && sc.hqDiscovered)
            ? `<button type="button" class="prop-quick-btn" style="padding:1px 5px;" data-open-prop="${sc.hqX},${sc.hqY}">Jump to HQ</button>`
            : '';
          return `
            <div class="dossier-case-card" style="border-left:2px solid ${accent};">
              <div class="dossier-case-head">
                <span><b style="color:${accent}">${escapeLogHtml(sc.name)}</b> <span style="color:#94a3b8;font-size:10px;">(${isSynd ? 'Syndicate' : 'Cult'})</span></span>
                <span style="display:inline-flex;align-items:center;gap:4px;">${statusBadge}${hqBtn}</span>
              </div>
              <div style="font-size:10.5px;color:#cbd5e1;margin:3px 0;">Conspiracy Investigation: <b>${pct}%</b> &bull; Linked Clues: <b>${sc.linkedClueCount || 0}</b> &bull; Flipped: <b>${(sc.flippedMemberIds && sc.flippedMemberIds.length) || 0}</b></div>
              <div class="suspect-bar-track"><div class="suspect-bar-fill" style="width:${Math.max(2, pct)}%;background:${accent}"></div></div>
            </div>`;
        }).join('')
      : '<div class="meta-box" style="color:#64748b;margin-top:4px;">No secret society conspiracies tracked yet.</div>';
    const conspiracySig = socList.map((sc) => `${sc.id}:${Math.round((sc.sleuthProgress || 0) * 100)}:${sc.linkedClueCount || 0}:${(sc.flippedMemberIds && sc.flippedMemberIds.length) || 0}:${sc.warrantIssued ? 1 : 0}:${sc.hqDiscovered ? 1 : 0}:${sc.dismantled ? 1 : 0}`).join(';');

    const boardSig = activeCases.map((c) => {
      const b = w.getCaseSuspectBoard ? w.getCaseSuspectBoard(c, App.npcs) : [];
      return `${c.id}:${c.custodyStage}:${c.coronerVerdict ? (c.coronerVerdict.corrupt ? 'C' : 'H') : '0'}:${b.map((r) => `${r.id}=${Math.round(r.conf * 20)}:${r.watchDispatched ? 1 : 0}:${r.badges.length}`).join(',')}`;
    }).join(';');
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${sleuth ? sleuth.id : 0}|${corruptSig}|${conspiracySig}|${boardSig}|${closedCases.length}|${apprentices.length}|${exposedList.length}|${w.day}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#38bdf8">\u2726 Case Ledger Dossier</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Assigned \u2726 Sleuth: ${sleuth ? formatNpcLink(sleuth) : '<span class="npc-dead-ref">Unassigned</span>'}${isCorruptFixer ? ' <span class="anchor-badge anchor-alibi">Corrupt Fixer</span>' : ''}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="cl-sleuth-action" style="color:#e2e8f0">${escapeLogHtml(sleuthAction)}</span></div>
        ${corruptFixerHtml}
        <div class="meta-box" style="grid-column: span 2;">Apprentices: ${appHtml}</div>
        <div class="meta-box" style="grid-column: span 2;">Exposed Villagers (${exposedList.length}): ${expHtml}</div>
      </div>
      <div style="margin: 8px 0 4px; font-size:10px; font-weight:700; color:#94a3b8; text-transform:uppercase;">Conspiracy Investigations (${socList.length})</div>
      ${conspiracyHtml}
      <div style="margin: 8px 0 4px; font-size:10px; font-weight:700; color:#94a3b8; text-transform:uppercase;">Active Cases (${activeCases.length})</div>
      ${activeCasesHtml}
      <div style="margin: 8px 0 3px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Recent Closed Cases (${closedCases.length})</div>
      <div class="journal-list">${closedHtml}</div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderMorgueSlabInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:morgue_slab:${x},${y}`;
    if (!tile || tile.type !== T.MORGUE_SLAB) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Morgue Slab at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const gt = (tile.morgueOwnerId > 0 && App.npcs[tile.morgueOwnerId - 1] && App.npcs[tile.morgueOwnerId - 1].alive)
      ? App.npcs[tile.morgueOwnerId - 1]
      : findVillageStationOwner((n) => n.calling === 'Gravetender');
    const mb = tile.morgueBody;
    const aud = tile.morgueAudit;
    let bodyHtml = '<div class="meta-box" style="color:#64748b; margin-top:4px;">Slab is currently empty &amp; sanitized.</div>';
    let bodySig = 'empty';
    if (mb && mb.victimName) {
      const req = mb.isNaturalCorpse ? 52 : 100;
      const pct = Math.min(100, Math.round(((mb.progress || 0) / req) * 100));
      const lc = mb.caseId > 0 && w.getCaseById ? w.getCaseById(mb.caseId) : null;
      const cv = lc ? lc.coronerVerdict : null;
      const primeTxt = (cv && cv.primeSuspectName) ? cv.primeSuspectName : 'Pending / None';
      const onSlabBanner = mb.stage === 'released_for_burial'
        ? `On Slab: ${mb.victimName} \u2014 Autopsy complete (awaiting burial)`
        : `On Slab: ${mb.victimName} \u2014 Autopsy / Toxicology in progress`;
      live.texts['ms-on-slab'] = onSlabBanner;
      live.texts['ms-stage'] = formatCustodyStageLabel(mb.stage);
      bodySig = `body:${mb.victimName}:${mb.stage}:${mb.caseId}:${cv ? cv.corrupt : 0}`;
      bodyHtml = `
        <div class="dossier-case-card" style="border-left-color:#c084fc;">
          <div class="dossier-case-head">
            <b style="color:#e9d5ff" data-stat="ms-on-slab">${escapeLogHtml(onSlabBanner)}</b>
            <span class="dossier-stage-pill" data-stat="ms-stage">${escapeLogHtml(formatCustodyStageLabel(mb.stage))}</span>
          </div>
          ${renderBarHtml(live, 'ms-prog', 'Autopsy Progress', pct, '#c084fc')}
          <div class="meta-grid" style="margin-top:4px;">
            <div class="meta-box" style="grid-column: span 2;">${mb.woundType === 'poison' ? 'Toxicology' : 'Wound Class'}: <b style="color:${mb.woundType === 'poison' ? '#5eead4' : '#fca5a5'}">${escapeLogHtml(formatWoundLabel(mb.woundType))}</b></div>
            <div class="meta-box">Age / Gen: <b>${mb.victimAge || '?'}d • G${mb.victimGen || 1}</b></div>
            <div class="meta-box">Prime Take: <b>${escapeLogHtml(primeTxt)}</b></div>
          </div>
        </div>`;
    }
    const audHtml = (aud && aud.expiresTick > w.tickCount)
      ? `<div class="meta-box" style="grid-column: span 2; border-left:2px solid #f43f5e; background:#23131b; color:#fda4af;">\u26A0 Audit Flag: Recent report on <b>${escapeLogHtml(aud.victimName)}</b> appears ${aud.auditedBy ? 'OVERRULED (falsified!)' : 'suspicious / incomplete'}.</div>`
      : '';
    const recent = w.recentAutopsies || [];
    const recentHtml = recent.length > 0
      ? recent.map((ra) => `<div class="journal-item"><b>${escapeLogHtml(ra.victimName)}</b> — ${ra.corrupt ? '<span style="color:#fca5a5">Murky/Falsified</span>' : escapeLogHtml(formatWoundLabel(ra.woundType))} (by ${escapeLogHtml(ra.byName)}, D${ra.day})</div>`).join('')
      : '<div class="journal-item">No autopsies recorded yet.</div>';
    const gtStatus = (gt && gt.alive) ? (gt.action || 'On duty') : 'Unassigned';
    live.texts['ms-gt-status'] = gtStatus;
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${gt ? gt.id : 0}|${bodySig}|${aud ? aud.auditedBy : 0}|${recent.length}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#c084fc">\u26B0 Autopsy Morgue Slab</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Assigned Gravetender: ${gt ? formatNpcLink(gt) : '<span class="npc-dead-ref">Unassigned</span>'}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="ms-gt-status">${escapeLogHtml(gtStatus)}</span></div>
        ${audHtml}
      </div>
      ${bodyHtml}
      <div style="margin: 8px 0 3px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Recent Autopsies (${recent.length})</div>
      <div class="journal-list">${recentHtml}</div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderForgePropInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:forge:${x},${y}`;
    if (!tile || (tile.type !== T.FORGE_LEDGER && tile.type !== T.BLOOMERY && tile.type !== T.ANVIL && tile.type !== T.ARMORY_RACK)) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Forge station at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const smith = findVillageStationOwner((n) => n.geniusRole === 'Blacksmith');
    const isCorruptSmith = Boolean(smith && smith.isBornCorruptGenius && smith.isBornCorruptGenius());
    const smithStatus = smith ? (smith.action || 'On duty') : 'Vacant';
    live.texts['fg-smith-status'] = smithStatus;
    const cohortActive = ((w.stats && w.stats.storedLeather) || 0) > 0 || Boolean(smith && (smith.inventory.curedLeather || 0) > 0);
    const s = w.stats || {};
    const rack = tile.armory || null;
    const apprentices = [];
    const ironCarriers = [];
    for (let i = 0; i < App.npcs.length; i++) {
      const o = App.npcs[i];
      if (!o || !o.alive) continue;
      if ((o.blacksmithLessons || 0) > 0 && (!smith || o.id !== smith.id)) apprentices.push(o);
      if (o.tool === 'iron_axe' || o.tool === 'iron_blade' || o.armor === 'iron_mail' || o.armor === 'leather_jerkin') {
        ironCarriers.push(o);
      }
    }
    const rackHtml = rack
      ? `<div class="meta-box" style="grid-column: span 2;">Racked Gear: <b>${rack.ironAxes || 0} Iron Axe</b> • <b>${(rack.ironBlades || 0) + (rack.sabBlades || 0)} Blade</b> • <b>${rack.leatherJerkins || 0} Jerkin</b> • <b>${(rack.ironMails || 0) + (rack.sabMails || 0)} Mail</b></div>`
      : '';
    const fStock = tile.forgeStock || null;
    const hasStaged = Boolean(fStock && ((fStock.ore || 0) > 0 || (fStock.wood || 0) > 0 || (fStock.ingot || 0) > 0 || (fStock.curedLeather || 0) > 0));
    const smeltReq = cohortActive ? 14 : 24;
    const smeltProg = tile.smeltProgress || 0;
    const bloomHtml = tile.type === T.BLOOMERY
      ? `${renderBarHtml(live, 'fg-bloom-fuel', `Bloomery Fuel (${Math.round(tile.temp)}°C)`, Math.min(100, (tile.fuel || 0) / 1.8), tile.fuel > 0 ? '#f97316' : '#64748b')}${smeltProg > 0 ? renderBarHtml(live, 'fg-bloom-smelt', `Smelting (${Math.min(100, Math.round((smeltProg / smeltReq) * 100))}%)`, Math.min(100, (smeltProg / smeltReq) * 100), '#fbbf24') : ''}`
      : '';
    let stagedHtml = '';
    if (tile.type === T.BLOOMERY) {
      const sTxt = `${(fStock && fStock.ore) || 0} Ore • ${(fStock && fStock.wood) || 0} Wood • ${(fStock && fStock.ingot) || 0} Ingot`;
      live.texts['fg-staged'] = sTxt;
      stagedHtml = `<div class="meta-box" style="grid-column: span 2;">Staged on Kiln: <b data-stat="fg-staged">${sTxt}</b></div>`;
    } else if (tile.type === T.ANVIL && hasStaged) {
      const sTxt = `${fStock.ingot || 0} Ingot • ${fStock.wood || 0} Wood • ${fStock.curedLeather || 0} Leather`;
      live.texts['fg-staged'] = sTxt;
      stagedHtml = `<div class="meta-box" style="grid-column: span 2;">Staged at Anvil: <b data-stat="fg-staged">${sTxt}</b></div>`;
    }
    const appHtml = apprentices.length > 0
      ? apprentices.map((a) => formatNpcLink(a, ` (${(a.blacksmithLessons || 0).toFixed(1)}/3)`)).join(' • ')
      : '<span class="npc-dead-ref">None</span>';
    const carriersHtml = ironCarriers.length > 0
      ? ironCarriers.map((c) => {
          const gear = [];
          if (c.tool === 'iron_blade') gear.push('Blade');
          else if (c.tool === 'iron_axe') gear.push('Axe');
          if (c.armor === 'iron_mail') gear.push('Mail');
          else if (c.armor === 'leather_jerkin') gear.push('Jerkin');
          return formatNpcLink(c, ` (${gear.join('/')})`);
        }).join(' • ')
      : '<span class="npc-dead-ref">None equipped</span>';

    live.texts['fg-ore'] = `${s.storedOre || 0}`;
    live.texts['fg-ingot'] = `${s.storedIngots || 0}`;
    live.texts['fg-hw'] = `${s.storedHardwood || 0}`;
    live.texts['fg-ash'] = `${s.storedAshlar || 0}`;
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${tile.type.id}|${smith ? smith.id : 0}|${cohortActive ? 1 : 0}|${smeltProg > 0 ? 1 : 0}|${hasStaged ? 1 : 0}|${rack ? `${rack.ironAxes},${rack.ironBlades},${rack.sabBlades},${rack.leatherJerkins},${rack.ironMails},${rack.sabMails}` : '0'}|${ironCarriers.map((c) => `${c.id}:${c.tool}:${c.armor}`).join(',')}|${apprentices.length}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#f59e0b">\u2692 ${escapeLogHtml(tile.type.name)}</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      ${bloomHtml}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Assigned \u2726 Blacksmith: ${smith ? formatNpcLink(smith) : '<span class="npc-dead-ref">Unassigned</span>'}${isCorruptSmith ? ' <span class="anchor-badge anchor-alibi">Corrupt Arms Dealer</span>' : ''}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="fg-smith-status">${escapeLogHtml(smithStatus)}</span></div>
        <div class="meta-box" style="grid-column: span 2;">Efficiency: <b style="color:${cohortActive ? '#4ade80' : '#fbbf24'}">${cohortActive ? 'Cohort Bellows (Leather • 2w+2o/14t)' : 'Solo Forge (3w+2o/24t)'}</b></div>
        ${stagedHtml}
        <div class="meta-box">Ore: <b data-stat="fg-ore">${s.storedOre || 0}</b></div>
        <div class="meta-box">Ingots: <b data-stat="fg-ingot">${s.storedIngots || 0}</b></div>
        <div class="meta-box">Hardwood: <b data-stat="fg-hw">${s.storedHardwood || 0}</b></div>
        <div class="meta-box">Ashlar: <b data-stat="fg-ash">${s.storedAshlar || 0}</b></div>
        ${rackHtml}
        <div class="meta-box" style="grid-column: span 2;">Apprentices: ${appHtml}</div>
        <div class="meta-box" style="grid-column: span 2;">Equipped Iron &amp; Armor (${ironCarriers.length}): ${carriersHtml}</div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderSeedLedgerInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:seed_ledger:${x},${y}`;
    if (!tile || tile.type !== T.SEED_LEDGER) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Seed Ledger at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const cult = findVillageStationOwner((n) => n.geniusRole === 'Cultivator');
    const cultStatus = cult ? (cult.action || 'Tending fields') : 'Vacant';
    live.texts['sl-cult-status'] = cultStatus;
    const s = w.stats || {};
    const plots = Math.round((s.cropPlots || 0) / 9);
    const pads = w.paddocks ? w.paddocks.length : 0;
    let animals = 0;
    if (w.paddocks) {
      for (let i = 0; i < w.paddocks.length; i++) animals += (w.paddocks[i].animals ? w.paddocks[i].animals.length : 0);
    }
    const apprentices = [];
    for (let i = 0; i < App.npcs.length; i++) {
      const o = App.npcs[i];
      if (o && o.alive && (o.cultivatorLessons || 0) > 0 && (!cult || o.id !== cult.id)) apprentices.push(o);
    }
    const appHtml = apprentices.length > 0
      ? apprentices.map((a) => formatNpcLink(a, ` (${(a.cultivatorLessons || 0).toFixed(1)}/3)`)).join(' • ')
      : '<span class="npc-dead-ref">None</span>';
    live.texts['sl-yields'] = `${s.storedGrain || 0} Grain • ${s.storedSmokedMeat || 0} Meat • ${s.storedLeather || 0} Leather`;
    live.texts['sl-fields'] = `${plots} Plot${plots === 1 ? '' : 's'} • ${pads} Paddock${pads === 1 ? '' : 's'} (${animals} head)`;
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${cult ? cult.id : 0}|${apprentices.length}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#10b981">\uD83C\uDF31 Seed Ledger Desk</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Assigned \u2726 Cultivator: ${cult ? formatNpcLink(cult) : '<span class="npc-dead-ref">Unassigned</span>'}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="sl-cult-status">${escapeLogHtml(cultStatus)}</span></div>
        <div class="meta-box" style="grid-column: span 2;">Active Fields: <b data-stat="sl-fields">${plots} Plots • ${pads} Paddocks (${animals} head)</b></div>
        <div class="meta-box" style="grid-column: span 2;">Yields Stored: <b data-stat="sl-yields" style="color:#fde68a">${s.storedGrain || 0} Grain • ${s.storedSmokedMeat || 0} Meat • ${s.storedLeather || 0} Leather</b></div>
        <div class="meta-box" style="grid-column: span 2;">Apprentices: ${appHtml}</div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderGaolCellInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const entityKey = `prop:gaol_cell:${x},${y}`;
    const inmates = (w.getActiveInmates ? w.getActiveInmates(App.npcs) : []) || [];
    const tpd = 24 * (cfg.TICKS_PER_HOUR || 25);
    const warden = w.getCouncilOfficial ? w.getCouncilOfficial('warden', App.npcs) : null;
    const inmatesHtml = inmates.length > 0
      ? inmates.map((inm, idx) => {
          const dLeft = Math.max(0.1, (inm.jailTicksRemaining || 0) / tpd).toFixed(1);
          live.texts[`gc-left-${idx}`] = `${dLeft}d left`;
          live.texts[`gc-hng-${idx}`] = `Hunger ${Math.round(inm.hunger || 0)}%`;
          return `
            <div class="dossier-case-card" style="border-left-color:#60a5fa;">
              <div class="dossier-case-head">
                ${formatNpcLink(inm, '', true)}
                <span class="dossier-stage-pill" data-stat="gc-left-${idx}">${dLeft}d left</span>
              </div>
              <div style="font-size:10.5px; color:#cbd5e1;">Thefts: ${inm.witnessedThefts || 0} • <span data-stat="gc-hng-${idx}">Hunger ${Math.round(inm.hunger || 0)}%</span></div>
            </div>`;
        }).join('')
      : '<div class="meta-box" style="color:#93c5fd; margin-top:4px;">Cell is currently empty (0/2 inmates).</div>';
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${warden ? warden.id : 0}|${inmates.map((i) => i.id).join(',')}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#60a5fa">\u26D3 Town Jail Cell</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box">Occupancy: <b>${inmates.length} / 2 Inmates</b></div>
        <div class="meta-box">Sheriff: ${warden ? formatNpcLink(warden) : '<span class="npc-dead-ref">Vacant</span>'}</div>
      </div>
      <div style="margin: 8px 0 4px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Detained Prisoners</div>
      ${inmatesHtml}
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderCropPlotInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:crop_plot:${x},${y}`;
    if (!tile || tile.type !== T.CROP_PLOT) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Crop Plot at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const cult = findVillageStationOwner((n) => n.geniusRole === 'Cultivator');
    const cultStatus = cult ? (cult.action || 'Tending fields') : 'Vacant';
    const pct = Math.max(0, Math.min(100, Math.round((tile.cropStage || 0) * 100)));
    const isWinter = w.season === 'Winter';
    const stateLabel = pct >= 100 ? 'Ripe Harvest Ready!' : (isWinter ? 'Winter Dormant' : 'Growing');
    const integPct = T.CROP_PLOT.maxIntegrity > 0 ? Math.max(0, Math.min(100, Math.round((tile.integrity / T.CROP_PLOT.maxIntegrity) * 100))) : 100;
    const s = w.stats || {};
    live.texts['cp-state'] = stateLabel;
    live.texts['cp-cult-status'] = cultStatus;
    live.texts['cp-soil'] = `${Math.round(tile.temp)}°C • ${Math.round((tile.moisture || 0) * 100)}% Moist`;
    live.texts['cp-integ'] = `${integPct}%`;
    live.texts['cp-grain'] = `${s.storedGrain || 0}`;
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${cult ? cult.id : 0}|${isWinter ? 1 : 0}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#84cc16">\uD83C\uDF3E Cultivated Crop Plot</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div class="npc-action" data-stat="cp-state">${stateLabel}</div>
      ${renderBarHtml(live, 'cp-growth', `Growth (${pct}%)`, pct, pct >= 100 ? '#facc15' : (isWinter ? '#38bdf8' : '#84cc16'))}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Assigned \u2726 Cultivator: ${cult ? formatNpcLink(cult) : '<span class="npc-dead-ref">Unassigned</span>'}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="cp-cult-status">${escapeLogHtml(cultStatus)}</span></div>
        <div class="meta-box">Soil: <b data-stat="cp-soil">${Math.round(tile.temp)}°C • ${Math.round((tile.moisture || 0) * 100)}% Moist</b></div>
        <div class="meta-box">Plot Integrity: <b data-stat="cp-integ">${integPct}%</b></div>
        <div class="meta-box" style="grid-column: span 2;">Village Grain Stored: <b data-stat="cp-grain" style="color:#fde68a">${s.storedGrain || 0}</b></div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderPaddockInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:paddock:${x},${y}`;
    if (!tile || tile.type !== T.LIVESTOCK_PADDOCK) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Livestock Paddock at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const pad = w.paddocks ? w.paddocks.find((p) => x >= p.minX && x <= p.maxX && y >= p.minY && y <= p.maxY) : null;
    const cult = (pad && pad.cultivatorId > 0 && App.npcs[pad.cultivatorId - 1] && App.npcs[pad.cultivatorId - 1].alive)
      ? App.npcs[pad.cultivatorId - 1]
      : findVillageStationOwner((n) => n.geniusRole === 'Cultivator');
    const cultStatus = cult ? (cult.action || 'Tending livestock') : 'Vacant';
    const integPct = T.LIVESTOCK_PADDOCK.maxIntegrity > 0 ? Math.max(0, Math.min(100, Math.round((tile.integrity / T.LIVESTOCK_PADDOCK.maxIntegrity) * 100))) : 100;
    const animals = (pad && pad.animals) ? pad.animals : [];
    const speciesCounts = Object.create(null);
    for (let i = 0; i < animals.length; i++) {
      const k = animals[i].kind || 'stock';
      speciesCounts[k] = (speciesCounts[k] || 0) + 1;
    }
    const speciesParts = Object.keys(speciesCounts).map((k) => `${speciesCounts[k]} ${k.charAt(0).toUpperCase()}${k.slice(1)}`);
    const herdTxt = animals.length > 0 ? `${animals.length} head (${speciesParts.join(', ')})` : '0 head';
    const feedPct = pad ? Math.max(0, Math.min(100, Math.round((pad.feedLevel || 0) * 100))) : 0;
    const s = w.stats || {};
    live.texts['pd-cult-status'] = cultStatus;
    live.texts['pd-herd'] = herdTxt;
    live.texts['pd-ready'] = `Meat: ${pad ? (pad.meatReady || 0) : 0} • Leather: ${pad ? (pad.leatherReady || 0) : 0}`;
    live.texts['pd-stored'] = `${s.storedSmokedMeat || 0} Smoked Meat • ${s.storedLeather || 0} Leather`;
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${pad ? pad.id : 0}|${cult ? cult.id : 0}|${animals.length}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#22c55e">\uD83D\uDC11 Livestock Paddock</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      ${renderBarHtml(live, 'pd-integ', `Fence Integrity (${integPct}%)`, integPct, integPct < 35 ? '#ef4444' : '#22c55e')}
      ${pad ? renderBarHtml(live, 'pd-feed', `Fodder &amp; Feed (${feedPct}%)`, feedPct, feedPct < 30 ? '#f59e0b' : '#84cc16') : ''}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Assigned \u2726 Cultivator: ${cult ? formatNpcLink(cult) : '<span class="npc-dead-ref">Unassigned</span>'}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="pd-cult-status">${escapeLogHtml(cultStatus)}</span></div>
        <div class="meta-box" style="grid-column: span 2;">Herd: <b data-stat="pd-herd" style="color:#86efac">${escapeLogHtml(herdTxt)}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Ready to Collect: <b data-stat="pd-ready">Meat: ${pad ? (pad.meatReady || 0) : 0} • Leather: ${pad ? (pad.leatherReady || 0) : 0}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Village Stock: <b data-stat="pd-stored" style="color:#fde68a">${s.storedSmokedMeat || 0} Smoked Meat • ${s.storedLeather || 0} Leather</b></div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderBrewingVatInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:brewing_vat:${x},${y}`;
    if (!tile || tile.type !== T.BREWING_VAT) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Brewing Vat at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const tk = findVillageStationOwner((n) => n.calling === 'Tavernkeep');
    const tkStatus = tk ? (tk.action || 'Tending the bar') : 'Seeking Bartender';
    const aleNow = w.tavernAle || 0;
    const aleCap = w.tavernAleCap || 60;
    const alePct = Math.max(0, Math.min(100, Math.round((aleNow / Math.max(1, aleCap)) * 100)));
    const patrons = w.countTavernPatrons ? w.countTavernPatrons(App.npcs) : 0;
    const s = w.stats || {};
    live.texts['bv-tk-status'] = tkStatus;
    live.texts['bv-patrons'] = String(patrons);
    live.texts['bv-pours'] = String(s.tavernMugsServed || 0);
    live.texts['bv-temp'] = `${Math.round(tile.temp)}°C`;
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${tk ? tk.id : 0}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#f59e0b">\uD83C\uDF7A Mead Hall Brewing Vat</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      ${renderBarHtml(live, 'bv-ale', `Ale Casks (${aleNow}/${aleCap})`, alePct, alePct < 20 ? '#ef4444' : '#f59e0b')}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Tavernkeep: ${tk ? formatNpcLink(tk) : '<span class="npc-dead-ref">Seeking Bartender</span>'}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="bv-tk-status">${escapeLogHtml(tkStatus)}</span></div>
        <div class="meta-box">Patrons Inside: <b data-stat="bv-patrons">${patrons}</b></div>
        <div class="meta-box">Lifetime Pours: <b data-stat="bv-pours">${s.tavernMugsServed || 0}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Ambient Warmth: <b data-stat="bv-temp">${Math.round(tile.temp)}°C</b></div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderTavernTableInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:tavern_table:${x},${y}`;
    if (!tile || (tile.type !== T.TAVERN_TABLE && tile.type !== T.BAR_COUNTER)) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Mead Hall fixture at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const isBar = tile.type === T.BAR_COUNTER;
    const title = isBar ? '\uD83C\uDF7B Mead Hall Bar Counter' : '\uD83C\uDF7B Mead Hall Feast Table';
    const tk = findVillageStationOwner((n) => n.calling === 'Tavernkeep');
    const tkStatus = tk ? (tk.action || 'Pouring mead') : 'Seeking Bartender';
    const aleNow = w.tavernAle || 0;
    const aleCap = w.tavernAleCap || 60;
    const s = w.stats || {};
    const patronList = [];
    if (w.tavern && w.tavernEstateId > 0 && w.isInsideTavern) {
      for (let i = 0; i < App.npcs.length; i++) {
        const pn = App.npcs[i];
        if (!pn || !pn.alive || pn.isOffMap || pn.isExiled || pn.isImprisoned) continue;
        if (w.isInsideTavern(pn.x, pn.y)) patronList.push(pn);
      }
    }
    const patronsHtml = patronList.length > 0
      ? patronList.map((pn) => formatNpcLink(pn)).join(' &bull; ')
      : '<span class="npc-dead-ref">Hall is quiet right now</span>';
    live.texts['tt-tk-status'] = tkStatus;
    live.texts['tt-ale'] = `${aleNow} / ${aleCap} Casks`;
    live.texts['tt-pours'] = String(s.tavernMugsServed || 0);
    live.texts['tt-brawls'] = String(s.tavernBrawls || 0);
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${isBar ? 1 : 0}|${tk ? tk.id : 0}|${patronList.map((p) => p.id).join(',')}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#d97706">${title}</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Tavernkeep: ${tk ? formatNpcLink(tk) : '<span class="npc-dead-ref">Seeking Bartender</span>'}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="tt-tk-status">${escapeLogHtml(tkStatus)}</span></div>
        <div class="meta-box">Ale Stock: <b data-stat="tt-ale">${aleNow} / ${aleCap} Casks</b></div>
        <div class="meta-box">Pours / Brawls: <b data-stat="tt-pours">${s.tavernMugsServed || 0}</b> / <b data-stat="tt-brawls" style="color:#fb923c">${s.tavernBrawls || 0}</b></div>
        <div class="meta-box" style="grid-column: span 2; line-height:1.45;">Patrons (${patronList.length}): ${patronsHtml}</div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderCrimeSceneInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const tile = App.world.grid[y] && App.world.grid[y][x];
    const cs = tile && tile.crimeScene;
    const entityKey = `crime:${x},${y}`;
    const visCls = visTab ? '' : 'hidden';
    if (!cs) {
      App.clearSelection();
      if (forecastBanner) {
        setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Forensic traces at (${x},${y}) have faded into the earth.</div>`, visCls, { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      } else {
        setPanelHtml(inspectorEl, `Forensic traces at (${x},${y}) have faded into the earth.`, `empty-state${visTab ? '' : ' hidden'}`, { entityKey, structKey: `${entityKey}:gone0:${visTab}`, live });
      }
      return;
    }
    let matchedCase = null;
    for (let i = 0; i < App.world.activeCases.length; i++) {
      if (App.world.activeCases[i].id === cs.id) {
        matchedCase = App.world.activeCases[i];
        break;
      }
    }
    const woundDesc = formatWoundLabel(cs.woundType);
    const suspNpc = (matchedCase && matchedCase.topSuspectId > 0) ? App.npcs[matchedCase.topSuspectId - 1] : null;
    const suspectHtml = suspNpc
      ? formatNpcLinkLiveSuffix(suspNpc, 'crime-susp-pct', ` (${Math.round(matchedCase.topSuspectConf * 100)}%)`, true, live)
      : '<span class="npc-dead-ref">Unidentified</span>';
    const stageTxt = formatCustodyStageLabel(cs.custodyStage || (matchedCase && matchedCase.custodyStage) || (cs.discovered ? 'reported' : 'undiscovered'));
    const cv = matchedCase && matchedCase.coronerVerdict;
    const coronerHtml = cv
      ? `<div class="meta-box" style="grid-column: span 2;">Coroner: <b style="color:${cv.corrupt ? '#fca5a5' : '#a7f3d0'}">${cv.corrupt ? 'Murky / Inconclusive' : `${escapeLogHtml(formatWoundLabel(cv.weapon))}${cv.primeSuspectName ? ` (Match: ${escapeLogHtml(cv.primeSuspectName)})` : ''}`}</b></div>`
      : '';
    const actionTxt = cs.discovered ? 'Active Village Investigation' : 'Undiscovered Body in the Shadows!';
    live.texts['crime-action'] = actionTxt;
    live.texts['crime-stage'] = stageTxt;

    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${cs.id}|${stageTxt}|${cv ? (cv.corrupt ? 'C' : 'H') : '0'}|${suspNpc ? suspNpc.id : 0}|${suspNpc ? suspNpc.name : ''}|${suspNpc ? suspNpc.alive : false}`;
    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#f87171">Murder Crime Scene</span>
        <span style="display:inline-flex; align-items:center; gap:4px;">
          <span class="dossier-stage-pill" data-stat="crime-stage">${stageTxt}</span>
          <button type="button" class="prop-quick-btn" data-pos="${x},${y}" title="Ping crime scene">\u2316 (${x},${y})</button>
        </span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div style="font-size:12px; color:#e2e8f0; margin-top:4px; margin-bottom:6px;">
        Victim: <b style="color:#fde68a">${escapeLogHtml(cs.victimName)}</b> <span style="color:#94a3b8">• Gen ${cs.victimGen || 1} (${cs.victimAge || '?'}d)</span>
      </div>
      <div class="npc-action" data-stat="crime-action">${actionTxt}</div>
      ${renderBarHtml(live, 'crime-blood', 'Blood Trace', cs.bloodLevel * 100, '#dc2626')}
      <div class="meta-grid">
        <div class="meta-box" style="grid-column: span 2;">Forensics: <b style="color:#fca5a5">${escapeLogHtml(woundDesc)}</b></div>
        ${coronerHtml}
        <div class="meta-box">Day Killed: <b>Day ${cs.dayCreated}</b></div>
        <div class="meta-box">Prime Suspect: ${suspectHtml}</div>
      </div>
    `, visCls, { entityKey, structKey, live });
  }

  function renderMemorialInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const tile = App.world.grid[y] && App.world.grid[y][x];
    const entityKey = `memorial:${x},${y}`;
    const visCls = visTab ? '' : 'hidden';
    if (!tile || tile.type !== cfg.TILES.MEMORIAL) {
      App.clearSelection();
      if (forecastBanner) {
        setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Memorial cairn at (${x},${y}) is no longer present.</div>`, visCls, { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      } else {
        setPanelHtml(inspectorEl, `Memorial cairn at (${x},${y}) is no longer present.`, `empty-state${visTab ? '' : ' hidden'}`, { entityKey, structKey: `${entityKey}:gone0:${visTab}`, live });
      }
      return;
    }

    const mem = tile.memorial || {};
    const honoredName = tile.memorialFor || mem.name || 'Unknown Villager';
    const bKind = tile.burialKind || mem.burialKind ||
                  ((App.world.isTileInCemeteryZone && App.world.isTileInCemeteryZone(x, y, false)) ? 'hallowed' : 'wayside');
    const isPariahCairn = bKind === 'pariah' || Boolean(mem.isPariah);
    const isHallowedCairn = !isPariahCairn && (bKind === 'hallowed' || Boolean(tile.isConsecrated));
    const isHomesteadCairn = !isPariahCairn && bKind === 'homestead';

    const cairnTitle = isPariahCairn
      ? 'Pariah Cairn'
      : (isHallowedCairn ? 'Hallowed Memorial Cairn' : (isHomesteadCairn ? 'Homestead Family Grave' : 'Memorial Cairn'));
    const cairnColor = isPariahCairn
      ? '#f87171'
      : (isHallowedCairn ? '#86efac' : (isHomesteadCairn ? '#fde68a' : '#93c5fd'));
    const groundLabel = isPariahCairn
      ? 'Denied Hallowed Ground (Wild Fringe)'
      : (isHallowedCairn
        ? (mem.reinterredBy ? `Consecrated Cemetery (Re-interred by ${escapeLogHtml(mem.reinterredBy)})` : 'Consecrated Civic Cemetery')
        : (isHomesteadCairn ? `Private Homestead Yard${tile.homesteadEstateId ? ` (${escapeLogHtml(App.world.getEstateDisplayName ? App.world.getEstateDisplayName(tile.homesteadEstateId, App.npcs) : `Estate #${tile.homesteadEstateId}`)})` : ''}` : 'Unconsecrated Wayside Ground'));

    const causeLabels = {
      oldAge: 'Passed peacefully of old age',
      starvation: 'Succumbed to famine',
      cold: 'Claimed by the bitter cold',
      fire: 'Lost to a wildfire',
      combat: 'Fell in a village skirmish',
      execution: 'Executed by trial verdict — cast outside hallowed ground',
      murder: 'Murdered in the dark—honored by the village'
    };
    const causeStr = causeLabels[mem.cause] || (isPariahCairn ? 'Cast out from the clan in life and death' : 'Remembered by the settlement');

    let builderHtml = `<b>${escapeLogHtml(mem.erectedBy || 'Bereaved kin')}</b>`;
    if (mem.erectedBy) {
      for (let i = 0; i < App.npcs.length; i++) {
        if (App.npcs[i].name === mem.erectedBy) {
          builderHtml = formatNpcLink(App.npcs[i]);
          break;
        }
      }
    }

    const descendants = [];
    for (let i = 0; i < App.npcs.length; i++) {
      const o = App.npcs[i];
      if (o.parents && (o.parents[0] === honoredName || o.parents[1] === honoredName)) {
        descendants.push(formatNpcLink(o));
      }
    }
    let decCalling = '';
    if (mem.deceasedId > 0 && App.npcs[mem.deceasedId - 1]) {
      decCalling = App.npcs[mem.deceasedId - 1].calling || '';
    } else if (honoredName) {
      for (let i = 0; i < App.npcs.length; i++) {
        if (App.npcs[i].name === honoredName) { decCalling = App.npcs[i].calling || ''; break; }
      }
    }
    const descHtml = descendants.length > 0 ? descendants.join(' ') : '<span class="npc-dead-ref">None recorded</span>';
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${honoredName}|${bKind}|${mem.reinterredBy || ''}|${decCalling}|${descendants.length}`;

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:${cairnColor}">${cairnTitle}</span>
        <span class="stage-badge elder">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div style="font-size:12px; color:#e2e8f0; margin-top:4px; margin-bottom:6px;">
        ${isPariahCairn ? 'Marks' : 'In Memory of'} <b style="color:${isPariahCairn ? '#fca5a5' : '#fde68a'}">${escapeLogHtml(honoredName)}</b>
        ${mem.gen ? `<span style="color:#94a3b8"> • Gen ${mem.gen} (${mem.ageDays || '?'}d)${decCalling ? ` • ${escapeLogHtml(Sim.getCallingDisplayName ? Sim.getCallingDisplayName(decCalling) : decCalling)}` : ''}</span>` : ''}
      </div>
      <div class="npc-action">"${causeStr}"</div>
      <div class="meta-grid">
        <div class="meta-box" style="grid-column: span 2;">Burial Ground: <b style="color:${cairnColor}">${groundLabel}</b></div>
        <div class="meta-box">Marked On: <b>Day ${mem.day || '?'}</b></div>
        <div class="meta-box">Raised By: ${builderHtml}</div>
        <div class="meta-box" style="grid-column: span 2;">Children: ${descHtml}</div>
      </div>
    `, visCls, { entityKey, structKey, live });
  }

  function renderStorageInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const tile = App.world.grid[y] && App.world.grid[y][x];
    const entityKey = `storage:${x},${y}`;
    const visCls = visTab ? '' : 'hidden';
    if (!tile || !tile.type.isStorage || !tile.storage) {
      App.clearSelection();
      if (forecastBanner) {
        setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Storage structure at (${x},${y}) was destroyed or dismantled.</div>`, visCls, { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      } else {
        setPanelHtml(inspectorEl, `Storage structure at (${x},${y}) was destroyed or dismantled.`, `empty-state${visTab ? '' : ' hidden'}`, { entityKey, structKey: `${entityKey}:gone0:${visTab}`, live });
      }
      return;
    }

    const st = tile.storage;
    const cap = App.world.getEffectiveStorageCap ? App.world.getEffectiveStorageCap(tile) : (tile.type.cap || 30);
    const used = App.world.getStorageUsed ? App.world.getStorageUsed(st) : (st.berries + st.rations + st.wood + st.stone);
    const stGrain = st.grain || 0;
    const stMeat = st.smokedMeat || 0;
    const stLeather = st.curedLeather || 0;
    const stRawMeat = st.rawMeat || 0;
    const stRawHide = st.rawHide || 0;
    const stRawFish = st.rawFish || 0;
    const stSmokedFish = st.smokedFish || 0;
    const integPct = tile.type.maxIntegrity > 0 ? (tile.integrity / tile.type.maxIntegrity) * 100 : 100;
    const T = cfg.TILES;
    const warmDryOk = tile.temp >= 21 && tile.temp <= 135 && tile.moisture < 0.48 && (App.world.weather !== 'Rain' || tile.isIndoors);
    const isCuring = tile.type === T.DRYING_RACK && (
      ((st.berries > 0 || stRawMeat > 0 || stRawFish > 0) && (warmDryOk || (st.smokeTended || 0) > 0)) ||
      (stRawHide > 0 && (App.world.weather !== 'Rain' || tile.isIndoors))
    );

    let ownerStr = 'Unclaimed Camp Store';
    let ownerSig = 'unclaimed';
    if (st.ownerId && App.npcs[st.ownerId - 1]) {
      const owner = App.npcs[st.ownerId - 1];
      const fac = owner.getFactionInfo(App.world);
      ownerStr = `${fac.name} (built by ${formatNpcLink(owner)})`;
      ownerSig = `${owner.id}:${owner.name}:${owner.alive}:${fac.name}`;
    }
    if (tile.isIndoors && tile.roomId > 0) {
      ownerStr += ` • Room #${tile.roomId} (Roofed)`;
      ownerSig += `:rm${tile.roomId}`;
    }

    let statusText = `Temp: ${tile.temp.toFixed(1)}°C • Moisture: ${(tile.moisture * 100).toFixed(0)}%`;
    if (tile.type === T.DRYING_RACK) {
      statusText += isCuring ? ' • Actively Curing!' : ' • Idle (needs warm dry air)';
    } else if (tile.type === T.STONE_GRANARY) {
      statusText += ' • Cool Insulated Vault';
    }

    live.texts['store-status'] = statusText;
    live.texts['store-berries'] = String(st.berries);
    live.texts['store-rations'] = String(st.rations);
    live.texts['store-grain-meat'] = `${stGrain}Gr / ${stMeat}Mt / ${stSmokedFish}Fi / ${stLeather}Lth`;
    live.texts['store-raw-game'] = `${stRawMeat} Raw Meat / ${stRawFish} Raw Fish / ${stRawHide} Raw Hide`;
    live.texts['store-wood'] = String(st.wood);
    live.texts['store-stone'] = String(st.stone);
    live.texts['store-t2'] = `${st.ore || 0}O / ${st.ingot || 0}I / ${st.hardwood || 0}Hw / ${st.ashlar || 0}Ash`;
    live.texts['store-load'] = `${used} / ${cap} items stored`;

    const hasRawGameOnRack = tile.type === T.DRYING_RACK && (stRawMeat > 0 || stRawHide > 0 || stRawFish > 0);
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${tile.type.id}|${ownerSig}|${hasRawGameOnRack ? 1 : 0}`;
    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#38bdf8">${tile.type.name}</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div style="font-size:11px; color:#94a3b8; margin-top:4px; margin-bottom:6px;">Allegiance: <b style="color:#e2e8f0">${ownerStr}</b></div>
      <div class="npc-action" data-stat="store-status">${statusText}</div>
      ${renderBarHtml(live, 'store-cap', 'Capacity', (used / cap) * 100, '#3b82f6')}
      ${renderBarHtml(live, 'store-integ', 'Integrity', integPct, integPct < 35 ? '#ef4444' : '#22c55e')}
      ${tile.type === T.DRYING_RACK ? renderBarHtml(live, 'store-cure', 'Dry Cure', st.dryProgress * 100, '#fbbf24') : ''}
      ${hasRawGameOnRack ? renderBarHtml(live, 'store-smoke', 'Smoke / Hide Tan', Math.max(st.meatSmokeProgress || 0, st.fishSmokeProgress || 0, st.hideTanProgress || 0) * 100, '#fb923c') : ''}
      ${renderBarHtml(live, 'store-rot', 'Rot Risk', st.spoilProgress * 100, '#a855f7')}
      <div class="meta-grid">
        <div class="meta-box">Fresh Berries: <b data-stat="store-berries">${st.berries}</b></div>
        <div class="meta-box">Dried Rations: <b data-stat="store-rations">${st.rations}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Grain / Meat / Fish / Leather: <b data-stat="store-grain-meat" style="color:#fde68a">${stGrain}Gr / ${stMeat}Mt / ${stSmokedFish}Fi / ${stLeather}Lth</b></div>
        <div class="meta-box" style="grid-column: span 2;">Uncured: <b data-stat="store-raw-game" style="color:#fdba74">${stRawMeat} Raw Meat / ${stRawFish} Raw Fish / ${stRawHide} Raw Hide</b></div>
        <div class="meta-box">Timber Logs: <b data-stat="store-wood">${st.wood}</b></div>
        <div class="meta-box">Cut Stone: <b data-stat="store-stone">${st.stone}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Ore / Ingot / Hw / Ashlar: <b data-stat="store-t2" style="color:#cbd5e1">${st.ore || 0}O / ${st.ingot || 0}I / ${st.hardwood || 0}Hw / ${st.ashlar || 0}Ash</b></div>
        <div class="meta-box" style="grid-column: span 2;">Load: <b data-stat="store-load">${used} / ${cap} items stored</b></div>
      </div>
    `, visCls, { entityKey, structKey, live });
  }

  function renderEstateInspector(eid, sx, sy, forecastBanner, fcSec, visTab, live) {
    const entityKey = `estate:${eid}`;
    const visCls = visTab ? '' : 'hidden';
    const est = App.world.getEstateById ? App.world.getEstateById(eid) : null;
    const hist = App.world.estateHistory && App.world.estateHistory[eid];
    const resInfo = App.world.getEstateResidentsInfo ? App.world.getEstateResidentsInfo(eid, App.npcs) : null;
    if (!est && !hist) {
      App.clearSelection();
      if (forecastBanner) {
        setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Estate #${eid} no longer exists.</div>`, visCls, { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      } else {
        setPanelHtml(inspectorEl, `Estate #${eid} no longer exists.`, `empty-state${visTab ? '' : ' hidden'}`, { entityKey, structKey: `${entityKey}:gone0:${visTab}`, live });
      }
      return;
    }
    const bounds = est || hist;
    const T = cfg.TILES;
    const minX = Math.max(0, bounds.minX);
    const maxX = Math.min(App.world.w - 1, bounds.maxX);
    const minY = Math.max(0, bounds.minY);
    const maxY = Math.min(App.world.h - 1, bounds.maxY);
    const lotMinX = bounds.lotMinX !== undefined ? bounds.lotMinX : Math.max(0, minX - 2);
    const lotMaxX = bounds.lotMaxX !== undefined ? bounds.lotMaxX : Math.min(App.world.w - 1, maxX + 2);
    const lotMinY = bounds.lotMinY !== undefined ? bounds.lotMinY : Math.max(0, minY - 2);
    const lotMaxY = bounds.lotMaxY !== undefined ? bounds.lotMaxY : Math.min(App.world.h - 1, maxY + 2);

    let sumInteg = 0;
    let countStruct = 0;
    let stoneWalls = 0;
    let woodWalls = 0;
    let doors = 0;
    let beds = 0;
    let hearthLit = false;
    let hasHearth = false;
    let larderBerries = 0;
    let larderRations = 0;
    let larderGrain = 0;
    let larderMeat = 0;
    let larderLeather = 0;
    let larderWood = 0;
    let larderStone = 0;
    let cropPlotTiles = 0;
    let paddockTiles = 0;
    let seedLedgers = 0;
    let caseLedgers = 0;
    let morgueSlabs = 0;
    let forgeStations = 0;
    let alchemyStations = 0;
    let porchLanterns = 0;
    let yardLamps = 0;
    let estateLampStatus = '';

    for (let gy = lotMinY; gy <= lotMaxY; gy++) {
      const rowOff = gy * App.world.w;
      for (let gx = lotMinX; gx <= lotMaxX; gx++) {
        const idx = rowOff + gx;
        const t = App.world.grid[gy][gx];
        const tp = t.type;
        const isEstStruct = App.world.structureEstateGrid[idx] === eid ||
                            (!est && App.world.ruinEstateGrid[idx] === eid);
        const isEstLot = App.world.lotEstateGrid[idx] === eid ||
                         (tp.isLamp && !t.isCivicLamp && t.lampEstateId === eid);
        if (!isEstStruct && !isEstLot) continue;
        if (isEstStruct) {
          if (tp === T.STONE_WALL || tp === T.ASHLAR_WALL || tp === T.IRON_BAR_WALL) stoneWalls++;
          else if (tp === T.WOOD_WALL || tp === T.HARDWOOD_WALL) woodWalls++;
          else if (Sim.isAnyDoorTile(tp)) doors++;
          else if (tp === T.BED) beds++;
          else if (tp === T.HEARTH) {
            hasHearth = true;
            if (t.fuel > 0) hearthLit = true;
          }
          if (App.world.porchLanternGrid && App.world.porchLanternGrid[idx] > 0) {
            porchLanterns++;
            if (!estateLampStatus && App.world.getLampStatusInfo) {
              estateLampStatus = App.world.getLampStatusInfo(gx, gy, idx, true).status;
            }
          }
          if (Sim.isWallTile(tp) || Sim.isAnyDoorTile(tp)) {
            sumInteg += tp.maxIntegrity > 0 ? (t.integrity / tp.maxIntegrity) * 100 : 100;
            countStruct++;
          }
        } else if (isEstLot && tp.isLamp) {
          yardLamps++;
          if (!estateLampStatus && App.world.getLampStatusInfo) {
            estateLampStatus = App.world.getLampStatusInfo(gx, gy, idx, false).status;
          }
        }
        if (tp === T.CROP_PLOT && (t.cropEstateId === eid || isEstLot)) cropPlotTiles++;
        else if (tp === T.LIVESTOCK_PADDOCK && (t.cropEstateId === eid || isEstLot)) paddockTiles++;
        else if (tp === T.SEED_LEDGER && isEstStruct) seedLedgers++;
        else if (tp === T.CASE_LEDGER && isEstStruct) caseLedgers++;
        else if (tp === T.MORGUE_SLAB && isEstStruct) morgueSlabs++;
        else if ((tp === T.FORGE_LEDGER || tp === T.BLOOMERY || tp === T.ANVIL || tp === T.ARMORY_RACK) && (isEstStruct || isEstLot)) forgeStations++;
        else if ((tp === T.ALEMBIC || tp === T.APOTHECARY_SHELF || tp === T.ALCHEMY_LEDGER) && isEstStruct) alchemyStations++;
        if (t.storage && !t.onFire) {
          larderBerries += t.storage.berries;
          larderRations += t.storage.rations;
          larderGrain += (t.storage.grain || 0);
          larderMeat += (t.storage.smokedMeat || 0);
          larderLeather += (t.storage.curedLeather || 0);
          larderWood += t.storage.wood;
          larderStone += t.storage.stone;
        }
      }
    }

    const avgInteg = countStruct > 0 ? Math.round(sumInteg / countStruct) : 0;
    const tierLabel = est
      ? est.tierLabel
      : `Damaged ${hist ? hist.tierLabel : 'Homestead'} Ruin`;
    const headerColor = (est && est.isStoneManor)
      ? '#fde68a'
      : (est ? '#fbbf24' : '#94a3b8');

    let residentsHtml = '<span class="npc-dead-ref">Abandoned Estate</span>';
    let resSig = 'abandoned';
    if (est && est.isGaol) {
      const gaolInmates = (resInfo && resInfo.inmates) ? resInfo.inmates : [];
      if (gaolInmates.length > 0) {
        const tpd = 24 * (cfg.TICKS_PER_HOUR || 25);
        residentsHtml = 'Inmates Held: ' + gaolInmates.map((inm, iIdx) => {
          const dLeft = Math.max(0.1, (inm.jailTicksRemaining || 0) / tpd).toFixed(1);
          return formatNpcLinkLiveSuffix(inm, `inmate-left-${iIdx}`, ` (${dLeft}d left)`, true, live);
        }).join(' &bull; ');
        resSig = 'gaol:' + gaolInmates.map((inm) => `${inm.id}:${inm.name}`).join(',');
      } else {
        residentsHtml = '<span style="color:#93c5fd">Civic Watchhouse (Open Cell — 0/2 Inmates)</span>';
        resSig = 'gaol:open';
      }
    } else if (est && est.isMootHall) {
      const c = App.world.council;
      const rve = c && c.formed ? App.world.getCouncilOfficial('reeve', App.npcs) : null;
      const vs = App.world.activeVoteSession && !App.world.activeVoteSession.tallied ? App.world.activeVoteSession : null;
      const vsHtml = vs
        ? (vs.doorsOpen === false
          ? ` &bull; <span style="color:#fde68a">Vote: ${escapeLogHtml(vs.title)} (Council Taking Dais &mdash; Doors Opening)</span>`
          : ` &bull; <span style="color:#fde68a">Vote: ${escapeLogHtml(vs.title)} (${vs.ballotCount || 0}/${(vs.eligibleIds && vs.eligibleIds.length) || 0})</span>`)
        : ' &bull; <span style="color:#94a3b8">Hall in Recess</span>';
      residentsHtml = `<span style="color:#fde68a">Town Assembly Hall &bull; Public Seat of Council</span> &bull; Mayor: ${rve ? formatNpcLink(rve) : '<span class="npc-dead-ref">Unseated</span>'}${vsHtml}`;
      resSig = `moot:${rve ? rve.id : 0}:${vs ? `${vs.id}:${vs.doorsOpen === false ? 0 : 1}:${vs.ballotCount}` : 'idle'}`;
    } else if (est && est.isTavern) {
      let tkNpc = null;
      for (let ti = 0; ti < App.npcs.length; ti++) {
        const tn = App.npcs[ti];
        if (tn && tn.alive && !tn.isOffMap && tn.calling === 'Tavernkeep') { tkNpc = tn; break; }
      }
      const patrons = App.world.countTavernPatrons ? App.world.countTavernPatrons(App.npcs) : 0;
      const aleNow = App.world.tavernAle || 0;
      const aleCap = App.world.tavernAleCap || 60;
      const tkHtml = tkNpc ? formatNpcLink(tkNpc) : '<span class="npc-dead-ref">Seeking Bartender</span>';
      residentsHtml = `<span style="color:#fde68a">Neutral Civic Mead Hall</span> &bull; Keep: ${tkHtml} &bull; Ale: <b>${aleNow}/${aleCap}</b> &bull; Patrons: <b>${patrons}</b>`;
      resSig = `tavern:${tkNpc ? tkNpc.id : 0}:${aleNow}:${patrons}`;
    } else if (resInfo) {
      const livingList = (resInfo.adults && resInfo.adults.length > 0)
        ? resInfo.adults.concat(resInfo.youths || [])
        : ((resInfo.damagedOwners && resInfo.damagedOwners.length > 0)
          ? resInfo.damagedOwners
          : (resInfo.youths || []));
      if (livingList.length > 0) {
        const ownerSet = (est && Array.isArray(est.owners)) ? est.owners : [];
        residentsHtml = livingList
          .map((o) => {
            const suffix = o.getStage() === 'Child'
              ? ' (Youth)'
              : ((ownerSet.length > 0 && ownerSet.indexOf(o.id) !== -1) ? ' (Owner)' : '');
            return formatNpcLink(o, suffix);
          })
          .join(' &bull; ');
        resSig = livingList.map((o) => `${o.id}:${o.name}:${o.getStage()}:${ownerSet.indexOf(o.id) !== -1 ? 1 : 0}`).join(',');
      } else if (est && (est.isVacant || resInfo.isVacant)) {
        const formerName = (hist && hist.lastOwnerNames) ? ` <span style="color:#64748b;font-size:10.5px;">(formerly ${escapeLogHtml(hist.lastOwnerNames)})</span>` : '';
        const isDerelict = Boolean(est.derelictForSalvage || (hist && hist.derelictForSalvage));
        const vsd = (est.vacantSinceDay > 0) ? est.vacantSinceDay : ((hist && hist.vacantSinceDay > 0) ? hist.vacantSinceDay : 0);
        const daysVac = vsd > 0 ? Math.max(0, Math.min(15, (App.world.day || 1) - vsd)) : 0;
        if (isDerelict) {
          residentsHtml = `<span class="estate-derelict-pill">Derelict &bull; Marked for Salvage</span>${formerName}`;
          resSig = `derelict:${(hist && hist.lastOwnerNames) || ''}`;
        } else {
          residentsHtml = `<span class="estate-vacant-pill">Vacant (${daysVac}/15d)</span>${formerName}`;
          resSig = `vacant:${daysVac}:${(hist && hist.lastOwnerNames) || ''}`;
        }
        if (resInfo.squatters && resInfo.squatters.length > 0) {
          const sqLinks = resInfo.squatters
            .map((sq) => formatNpcLink(sq, sq.isExiled ? ' (Exile)' : ' (Drifter)', Boolean(sq.isExiled)))
            .join(' &bull; ');
          residentsHtml += `<div style="margin-top:4px; color:#fca5a5;">Illicit Squatters: ${sqLinks}</div>`;
          resSig += '|sq:' + resInfo.squatters.map((sq) => `${sq.id}:${sq.name}`).join(',');
        }
      } else {
        residentsHtml = `<span class="npc-dead-ref">${escapeLogHtml(resInfo.residentsSummary)}</span>`;
        resSig = `empty:${resInfo.residentsSummary}`;
        if (resInfo.squatters && resInfo.squatters.length > 0) {
          const sqLinks = resInfo.squatters
            .map((sq) => formatNpcLink(sq, sq.isExiled ? ' (Exile)' : ' (Drifter)', Boolean(sq.isExiled)))
            .join(' &bull; ');
          residentsHtml += `<div style="margin-top:4px; color:#fca5a5;">Illicit Squatters: ${sqLinks}</div>`;
          resSig += '|sq:' + resInfo.squatters.map((sq) => `${sq.id}:${sq.name}`).join(',');
        }
      }
    }

    let wingsHtml = '';
    if (est && est.roomIds && est.roomIds.length > 0) {
      wingsHtml = est.roomIds.map((rid) => {
        const rm = App.world.getRoomById(rid);
        if (!rm) return '';
        const rmRole = (App.world.getRoomRole ? App.world.getRoomRole(rm) : (rm.role || 'common'));
        let roleTitle = 'Common';
        let roleBonus = 'Shared living wing';
        let wingColor = '#94a3b8';
        if (rmRole === 'gaol') { roleTitle = 'Iron-Barred Custody Cell'; roleBonus = 'Civic detention'; wingColor = '#60a5fa'; }
        else if (rmRole === 'moot_hall') { roleTitle = 'Council Chamber'; roleBonus = 'Assembly & ballots'; wingColor = '#f59e0b'; }
        else if (rmRole === 'tavern') { roleTitle = 'Civic Mead Hall'; roleBonus = 'Morale & ale hall'; wingColor = '#f59e0b'; }
        else if (rmRole === 'boarding_hall') { roleTitle = 'Boarding Hall'; roleBonus = 'Commonfolk lofts'; wingColor = '#d6b88d'; }
        else if (rmRole === 'morgue') { roleTitle = 'Stone Morgue Wing'; roleBonus = 'Autopsy & custody'; wingColor = '#94a3b8'; }
        else if (rmRole === 'hearth') { roleTitle = 'Hearth'; roleBonus = 'Estate heat anchor'; wingColor = '#f59e0b'; }
        else if (rmRole === 'bedchamber') { roleTitle = 'Bedroom'; roleBonus = '+25% sleep/HP recovery'; wingColor = '#c084fc'; }
        else if (rmRole === 'larder') { roleTitle = 'Pantry'; roleBonus = '-40% rot • +35% cap'; wingColor = '#38bdf8'; }
        else if (rmRole === 'workshop') { roleTitle = 'Workshop'; roleBonus = '+15% work speed'; wingColor = '#14b8a6'; }
        return `
          <div class="deed-wing-row" style="border-left-color:${wingColor}">
            <div class="deed-wing-left">
              <span><b style="color:${wingColor}">${roleTitle}</b> <span style="color:#64748b">(Rm #${rm.id})</span></span>
              <span class="deed-wing-bonus">${roleBonus}</span>
            </div>
            <span style="color:#94a3b8;white-space:nowrap;">${rm.size}t${rm.hasHearth ? ' • Hearth' : ''}${rm.bedCount > 0 ? ` • ${rm.bedCount} Bed${rm.bedCount > 1 ? 's' : ''}` : ''}${rm.storageCount > 0 ? ` • ${rm.storageCount} St` : ''}</span>
          </div>`;
      }).join('');
    } else {
      wingsHtml = '<div class="deed-wing-row" style="border-left-color:#ef4444"><span><b>Breached Shell</b></span><span style="color:#fca5a5">Enclosure broken — needs wall repair</span></div>';
    }

    let feudHtml = '<span class="npc-dead-ref">Peaceful Lot Borders</span>';
    let feudSig = 'peace';
    if (resInfo && resInfo.feudEstateIds && resInfo.feudEstateIds.length > 0) {
      feudSig = resInfo.feudEstateIds.map((fid) => {
        const fRes = App.world.getEstateResidentsInfo(fid, App.npcs);
        const fOwner = (fRes && !fRes.isAbandoned && fRes.leadOwnerName) ? fRes.leadOwnerName : '';
        return `${fid}:${fOwner}`;
      }).join(',');
      feudHtml = resInfo.feudEstateIds.map((fid) => {
        const fDisp = App.world.getEstateDisplayName ? App.world.getEstateDisplayName(fid, App.npcs) : `Estate #${fid}`;
        return `<button type="button" class="deed-feud-btn" data-jump-estate="${fid}">\u2694\uFE0F ${escapeLogHtml(fDisp)}</button>`;
      }).join(' ');
    }

    const coordTag = sx >= 0 ? `(${sx}, ${sy})` : `(${minX}, ${minY})`;

    const houseTitle = ((est && est.houseName) || (hist && hist.houseName)) || '';
    const estDisplayName = App.world.getEstateDisplayName ? App.world.getEstateDisplayName(eid, App.npcs) : (houseTitle || `Estate #${eid}`);
    const headerTitleText = escapeLogHtml(estDisplayName);
    const deedActionStr = est
      ? (hearthLit ? 'Warm Lit Stone Hearth • Enclosed Roof' : (hasHearth ? 'Enclosed Roof • Hearth Unlit' : 'Enclosed Roof • No Indoor Hearth Yet'))
      : 'Open-Air Breached Ruin (Perimeter Damaged)';

    live.texts['deed-action'] = deedActionStr;
    live.texts['deed-walls'] = `${stoneWalls} Stone, ${woodWalls} Wood`;
    live.texts['deed-doors-beds'] = `${doors}D • ${beds} Bed${beds === 1 ? '' : 's'}`;
    live.texts['deed-food'] = `${larderRations} Dry, ${larderBerries} Raw${(larderGrain || larderMeat) ? ` (+${larderGrain}Gr/${larderMeat}Mt)` : ''}`;
    live.texts['deed-mat'] = `${larderWood}W, ${larderStone}S${larderLeather ? `, ${larderLeather}Lth` : ''}`;
    const deedStationParts = [
      `${Math.round(cropPlotTiles / 9)} Crop${cropPlotTiles === 9 ? '' : 's'}`,
      `${Math.round(paddockTiles / 9)} Paddock${paddockTiles === 9 ? '' : 's'}`,
      `${seedLedgers} Seed Ledger${seedLedgers === 1 ? '' : 's'}`
    ];
    if (caseLedgers > 0) deedStationParts.push(`${caseLedgers} Case Ledger${caseLedgers === 1 ? '' : 's'}`);
    if (morgueSlabs > 0) deedStationParts.push(`${morgueSlabs} Morgue Slab${morgueSlabs === 1 ? '' : 's'}`);
    if (forgeStations > 0) deedStationParts.push(`${forgeStations} Forge Stn${forgeStations === 1 ? '' : 's'}`);
    if (alchemyStations > 0) deedStationParts.push(`${alchemyStations} Apothecary Stn${alchemyStations === 1 ? '' : 's'}`);
    const deedStationsStr = deedStationParts.join(' • ');
    live.texts['deed-cult'] = deedStationsStr;
    live.texts['deed-porch-num'] = `${porchLanterns} Porch Lantern${porchLanterns === 1 ? '' : 's'}`;
    live.texts['deed-yard-num'] = yardLamps > 0 ? ` • ${yardLamps} Yard Brazier${yardLamps === 1 ? '' : 's'}` : '';
    live.texts['deed-lamp-stat'] = estateLampStatus ? ` (${estateLampStatus})` : '';

    const isHeated = Boolean(est && (App.world.estateHasActiveHeat ? App.world.estateHasActiveHeat(eid) : hearthLit));
    const estTier = est ? (est.tier || 1) : 0;
    const isCivicBadge = Sim.isCivicEstate(est);
    const tierBadgeMap = {
      1: 'Tier 1 • Timber Hut',
      2: 'Tier 2 • Framed Homestead',
      3: 'Tier 3 • Multi-Room Estate',
      4: 'Tier 4 • Stone Manor'
    };
    const renTier = (est && !isCivicBadge) ? (est.renovationTier || 1) : 1;
    const tierBadgeText = est
      ? (isCivicBadge
        ? tierLabel
        : (renTier >= 3
          ? 'Tier 3 • Gilded Manor'
          : (renTier === 2 ? 'Tier 2 • Granite & Hardwood Homestead' : (tierBadgeMap[estTier] || tierLabel))))
      : 'Breached Ruin';
    const renBuffHtml = (est && !isCivicBadge && renTier >= 2)
      ? `<span class="estate-comfort-pill" style="border-color:#f59e0b; color:#fde68a;" title="Permanent Winter Warmth & Daily Comfort Buff">${renTier >= 3 ? 'Warmth +40% &bull; +7 Daily Comfort' : 'Warmth +28% &bull; +4 Daily Comfort'}</span>`
      : '';
    const heatPillClass = isHeated ? 'estate-heat-pill is-heated' : 'estate-heat-pill is-unheated';
    const heatPillText = isHeated ? 'HEATED' : 'UNHEATED';
    live.texts['deed-heat-pill'] = heatPillText;
    live.classes['deed-heat-pill'] = heatPillClass;
    live.texts['deed-comfort-val'] = est ? `Comfort ${est.comfort || 0}/100` : 'Comfort 0/100';

    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${coordTag}|${Boolean(est)}|${estDisplayName}|${houseTitle}|${tierLabel}|${estTier}|${isHeated ? 1 : 0}|${resSig}|${feudSig}|${wingsHtml.length}|${yardLamps > 0 ? 1 : 0}`;
    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span data-estate-rename-wrap="${eid}" style="display:inline-flex; align-items:center; min-width:0; gap:4px;">
          <span class="npc-name" data-action="rename-estate-title" data-estate-id="${eid}" style="color:${headerColor}" title="Double-click or click ✎ to rename">${headerTitleText}</span>
          <button type="button" class="rename-inline-btn" data-action="start-estate-rename" data-estate-id="${eid}" title="Rename property">&#9998;</button>
        </span>
        <span class="stage-badge adult" title="Estate #${eid}">#${eid} &bull; ${coordTag}</span>
      </div>
      <div class="estate-status-strip">
        <span class="estate-tier-badge tier-${estTier}">${escapeLogHtml(tierBadgeText)}</span>
        ${est ? `<span class="estate-comfort-pill" data-stat="deed-comfort-val">Comfort ${est.comfort || 0}/100</span>` : ''}
        ${renBuffHtml}
        ${est ? `<span class="${heatPillClass}" data-stat="deed-heat-pill">${heatPillText}</span>` : ''}
      </div>
      <div class="npc-action" data-stat="deed-action">${deedActionStr}</div>
      ${renderBarHtml(live, 'deed-integ', `Structural Integrity (${avgInteg}%)`, avgInteg, avgInteg < 45 ? '#ef4444' : '#f59e0b')}
      <div style="margin: 6px 0 3px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Household Residents &amp; Ownership</div>
      <div class="meta-grid">
        <div class="meta-box" style="grid-column: span 2; line-height:1.45;">${residentsHtml}</div>
        <div class="meta-box" style="grid-column: span 2; line-height:1.45;">Property Borders: ${feudHtml}</div>
      </div>
      <div style="margin: 8px 0 3px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Rooms &amp; Architectural Wings (${est ? est.roomCount : 0})</div>
      <div class="deed-wing-list">${wingsHtml}</div>
      <div style="margin: 6px 0 3px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Walls, Furnishings &amp; Home Pantry</div>
      <div class="meta-grid">
        <div class="meta-box">Walls: <b data-stat="deed-walls">${stoneWalls} Stone, ${woodWalls} Wood</b></div>
        <div class="meta-box">Doors / Beds: <b data-stat="deed-doors-beds">${doors}D • ${beds} Bed${beds === 1 ? '' : 's'}</b></div>
        <div class="meta-box">Stored Food: <b data-stat="deed-food">${larderRations} Dry, ${larderBerries} Raw${(larderGrain || larderMeat) ? ` (+${larderGrain}Gr/${larderMeat}Mt)` : ''}</b></div>
        <div class="meta-box">Timber / Stone: <b data-stat="deed-mat">${larderWood}W, ${larderStone}S${larderLeather ? `, ${larderLeather}Lth` : ''}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Cultivation &amp; Workshops: <b data-stat="deed-cult" style="color:#6ee7b7">${deedStationsStr}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Exterior Lamps: <b data-stat="deed-porch-num" style="color:#fde047">${porchLanterns} Porch Lantern${porchLanterns === 1 ? '' : 's'}</b><b data-stat="deed-yard-num" style="color:#fb923c">${yardLamps > 0 ? ` • ${yardLamps} Yard Brazier${yardLamps === 1 ? '' : 's'}` : ''}</b><span data-stat="deed-lamp-stat" style="color:#94a3b8">${estateLampStatus ? ` (${escapeLogHtml(estateLampStatus)})` : ''}</span></div>
      </div>
    `, visCls, { entityKey, structKey, live });
  }

  function renderAlchemyPropInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:alchemy:${x},${y}`;
    if (!tile || (tile.type !== T.ALEMBIC && tile.type !== T.APOTHECARY_SHELF && tile.type !== T.ALCHEMY_LEDGER)) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Apothecary station at (${x},${y}) is no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const alch = findVillageStationOwner((n) => n.geniusRole === 'Alchemist');
    const alchStatus = alch ? (alch.action || 'Distilling remedies') : 'Vacant';
    const s = w.stats || {};
    let detailHtml = '';
    if (tile.type === T.ALEMBIC) {
      const ab = tile.alembicStock || { herbs: 0, berries: 0, grain: 0, distillingKind: '', progress: 0 };
      const pct = Math.min(100, Math.round(((ab.progress || 0) / 12) * 100));
      live.texts['al-brew'] = ab.distillingKind ? `Brewing ${ab.distillingKind} (${pct}%)` : 'Idle / Ready';
      live.texts['al-stage'] = `${ab.herbs || 0} Herbs • ${ab.berries || 0} Berries • ${ab.grain || 0} Grain`;
      detailHtml = `${renderBarHtml(live, 'al-prog', ab.distillingKind ? `Distilling ${escapeLogHtml(ab.distillingKind)}` : 'Alembic Ready', pct, '#14b8a6')}
        <div class="meta-box" style="grid-column: span 2;">Status: <b data-stat="al-brew">${ab.distillingKind ? `Brewing ${escapeLogHtml(ab.distillingKind)} (${pct}%)` : 'Idle / Ready'}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Staged: <b data-stat="al-stage">${ab.herbs || 0} Herbs • ${ab.berries || 0} Berries • ${ab.grain || 0} Grain</b></div>`;
    } else if (tile.type === T.APOTHECARY_SHELF) {
      const ap = tile.apothecary || {};
      const cap = T.APOTHECARY_SHELF.cap || 24;
      const used = (ap.herbs || 0) + (ap.poultice || 0) + (ap.frostTonic || 0) + (ap.calmingDraught || 0) + (ap.nightshade || 0) + (ap.poisonVial || 0);
      live.texts['al-p'] = String(ap.poultice || 0);
      live.texts['al-f'] = String(ap.frostTonic || 0);
      live.texts['al-c'] = String(ap.calmingDraught || 0);
      live.texts['al-h'] = String(ap.herbs || 0);
      detailHtml = `${renderBarHtml(live, 'al-cap', `Shelf Load (${used}/${cap})`, (used / Math.max(1, cap)) * 100, '#14b8a6')}
        <div class="meta-box">Poultices: <b data-stat="al-p" style="color:#4ade80">${ap.poultice || 0}</b></div>
        <div class="meta-box">Frost Tonics: <b data-stat="al-f" style="color:#38bdf8">${ap.frostTonic || 0}</b></div>
        <div class="meta-box">Calming Draughts: <b data-stat="al-c" style="color:#c084fc">${ap.calmingDraught || 0}</b></div>
        <div class="meta-box">Raw Herbs: <b data-stat="al-h" style="color:#5eead4">${ap.herbs || 0}</b></div>`;
    } else {
      const ls = tile.alchemyStats || {};
      const forms = (ls.discoveredFormulas && ls.discoveredFormulas.length > 0) ? ls.discoveredFormulas.join(', ') : 'None yet';
      const unaccNs = ls.unaccountedNightshade || 0;
      const missTinc = ls.missingTinctures || 0;
      const hasAnomaly = unaccNs > 0 || missTinc > 0 || (ls.toxinsBrewed || 0) > 0;
      const anomalyTxt = hasAnomaly
        ? `Unaccounted Nightshade: ${unaccNs} • Missing Tinctures: ${missTinc}${ls.auditedBySleuthId ? ' • Audited by ✦ Sleuth' : ''}`
        : '';
      live.texts['al-forms'] = forms;
      live.texts['al-mend'] = `${ls.livesMended || 0} mended • ${ls.psychesStabilized || 0} calmed`;
      live.texts['al-dist'] = `${ls.poulticesDistilled || 0}P / ${ls.tonicsDistilled || 0}F / ${ls.draughtsDistilled || 0}C`;
      if (hasAnomaly) live.texts['al-audit'] = anomalyTxt;
      detailHtml = `<div class="meta-box" style="grid-column: span 2;">Formulas: <b data-stat="al-forms" style="color:#5eead4">${escapeLogHtml(forms)}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Distilled Totals: <b data-stat="al-dist">${ls.poulticesDistilled || 0}P / ${ls.tonicsDistilled || 0}F / ${ls.draughtsDistilled || 0}C</b></div>
        <div class="meta-box" style="grid-column: span 2;">Civic Outcomes: <b data-stat="al-mend">${ls.livesMended || 0} mended • ${ls.psychesStabilized || 0} calmed</b></div>${hasAnomaly ? `\n        <div class="meta-box" style="grid-column: span 2; border-left:2px solid #f43f5e; background:#23131b; color:#fda4af;" data-stat="al-audit">${escapeLogHtml(anomalyTxt)}</div>` : ''}`;
    }
    live.texts['al-owner-status'] = alchStatus;
    live.texts['al-village'] = `${s.storedPoultices || 0}P • ${s.storedFrostTonics || 0}F • ${s.storedCalmingDraughts || 0}C • ${s.storedHerbs || 0}H`;
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${tile.type.id}|${alch ? alch.id : 0}`;
    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#14b8a6">\u2697 ${escapeLogHtml(tile.type.name)}</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Assigned \u2726 Alchemist: ${alch ? formatNpcLink(alch) : '<span class="npc-dead-ref">Unassigned</span>'}</div>
        <div class="meta-box" style="grid-column: span 2;">Status: <span data-stat="al-owner-status">${escapeLogHtml(alchStatus)}</span></div>
        ${detailHtml}
        <div class="meta-box" style="grid-column: span 2;">Village Stock: <b data-stat="al-village">${s.storedPoultices || 0}P • ${s.storedFrostTonics || 0}F • ${s.storedCalmingDraughts || 0}C • ${s.storedHerbs || 0}H</b></div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderBoardingHallInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const entityKey = `prop:boarding_hall:${x},${y}`;
    if (!tile || tile.type !== T.LOFT_STAIRS) {
      App.clearSelection();
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">Boarding Hall stairs at (${x},${y}) are no longer present.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const bh = w.boardingHalls ? w.boardingHalls.find((h) => h.roomId === tile.roomId || (h.stairsX === x && h.stairsY === y)) : null;
    const occ = (bh && w.getBoardingHallOccupants) ? w.getBoardingHallOccupants(bh.estateId, App.npcs) : { upper: [], lower: [], residents: [] };
    const cap = bh ? bh.capacity : ((Sim.CONFIG && Sim.CONFIG.BOARDING_HALL_CAPACITY) || 16);
    const lodged = occ.upper.length + occ.lower.length;
    const hTile = (bh && bh.hearthX >= 0 && w.inBounds(bh.hearthX, bh.hearthY)) ? w.grid[bh.hearthY][bh.hearthX] : null;
    const hearthStatus = hTile ? (hTile.fuel > 0 ? 'Warm & Lit' : 'Unlit') : 'None';
    const upperHtml = occ.upper.length > 0 ? occ.upper.map((o) => formatNpcLink(o)).join(' • ') : '<span class="npc-dead-ref">Empty</span>';
    const lowerHtml = occ.lower.length > 0 ? occ.lower.map((o) => formatNpcLink(o)).join(' • ') : '<span class="npc-dead-ref">Empty</span>';
    const outList = occ.residents.filter((o) => !o.inLodging);
    const outHtml = outList.length > 0 ? outList.map((o) => formatNpcLink(o)).join(' • ') : '<span class="npc-dead-ref">None</span>';
    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${occ.upper.map((o) => o.id).join(',')}|${occ.lower.map((o) => o.id).join(',')}|${outList.map((o) => o.id).join(',')}|${hearthStatus}`;
    live.texts['bh-occ'] = `${lodged}/${cap} lodged (${occ.residents.length} registered)`;
    live.texts['bh-hearth'] = hearthStatus;
    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#d6b88d">Commoners' Boarding Hall</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      ${buildEstateShortcutBtn(x, y)}
      ${renderBarHtml(live, 'bh-cap', `Bunk Occupancy (${lodged}/${cap})`, (lodged / Math.max(1, cap)) * 100, '#b45309')}
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box">Bunks: <b data-stat="bh-occ">${lodged}/${cap} lodged</b></div>
        <div class="meta-box">Hearth: <b data-stat="bh-hearth">${hearthStatus}</b></div>
      <div class="meta-grid" style="margin-top:4px;">
        <div class="meta-box" style="grid-column: span 2;"><b>Upstairs Loft (${occ.upper.length}):</b> ${upperHtml}</div>
        <div class="meta-box" style="grid-column: span 2;"><b>Lower Bunks (${occ.lower.length}):</b> ${lowerHtml}</div>
        <div class="meta-box" style="grid-column: span 2;"><b>Out in Town (${outList.length}):</b> ${outHtml}</div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function formatSocietyMemberRow(memberOrId, soc) {
    const mn = (typeof memberOrId === 'number')
      ? (App.npcs && memberOrId > 0 ? App.npcs[memberOrId - 1] : null)
      : memberOrId;
    if (!mn) return '';
    const isLeader = (mn.societyRank === 'leader') || Boolean(soc && soc.leaderId > 0 && soc.leaderId === mn.id);
    const rankBadge = isLeader ? ' ★' : '';
    const exposedIds = (soc && Array.isArray(soc.exposedMemberIds)) ? soc.exposedMemberIds : [];
    const isExposed = Boolean(mn.societyExposed || exposedIds.indexOf(mn.id) >= 0);
    const visTag = isExposed
      ? '<span style="color:#f87171;font-weight:700;">[Exposed]</span>'
      : '<span style="color:#94a3b8;">[Hidden]</span>';
    const cfTag = mn.isCommonfolk ? ' <span style="color:#64748b;font-size:10px;">(Commonfolk)</span>' : '';
    return `${formatNpcLink(mn)}${rankBadge} ${visTag}${cfTag}`;
  }

  function renderSocietyPropInspector(x, y, forecastBanner, fcSec, visTab, live, expectedType) {
    const w = App.world;
    const tile = w && w.inBounds(x, y) ? w.grid[y][x] : null;
    const soc = (tile && tile.societyId > 0 && w.getSocietyById)
      ? w.getSocietyById(tile.societyId)
      : (w && w.getActiveSocietyByType ? w.getActiveSocietyByType(expectedType) : null);
    const isSynd = expectedType === 'syndicate';
    const accent = isSynd ? '#d97706' : '#a855f7';
    const entityKey = `${isSynd ? 'dead_drop' : 'occult_shrine'}:${x},${y}`;
    if (!soc) {
      setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">${isSynd ? 'Abandoned Dead Drop cache.' : 'Dormant basalt cult shrine.'}</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:none:${fcSec.structSig}:${visTab}`, live });
      return;
    }
    const memberIds = Array.isArray(soc.memberIds) ? soc.memberIds : [];
    const exposedIds = Array.isArray(soc.exposedMemberIds) ? soc.exposedMemberIds : [];
    const leader = soc.leaderId > 0 ? App.npcs[soc.leaderId - 1] : null;
    const leaderHtml = leader
      ? (leader.alive ? formatNpcLink(leader) : `${formatNpcLink(leader)} <span style="color:#64748b;font-size:10px;">(Deceased)</span>`)
      : '<i>Vacant</i>';
    const memberRows = memberIds.map((mid) => formatSocietyMemberRow(mid, soc)).filter(Boolean);
    const memberHtml = memberRows.length > 0 ? memberRows.join('<br/>') : '<i>No living members</i>';
    const statRows = isSynd
      ? `<div class="meta-box">Stash Value: <b style="color:#4ade80">${soc.stash || 0}</b></div>
         <div class="meta-box">Extortions: <b style="color:#fbbf24">${soc.extortions || 0}</b></div>
         <div class="meta-box">Smuggled Gear: <b style="color:#f59e0b">${soc.smuggledGearCount || 0}</b></div>
         <div class="meta-box">Tampering: <b style="color:#fb7185">${soc.tamperingCount || 0}</b></div>
         <div class="meta-box">Intimidations: <b style="color:#f87171">${soc.intimidationsCount || 0}</b></div>
         <div class="meta-box">Fenced Deals: <b style="color:#f59e0b">${soc.fencedDeals || 0}</b></div>
         <div class="meta-box">Blades / Armor: <b style="color:#e2e8f0">${soc.ironBlades || 0} / ${soc.leatherArmors || 0}</b></div>
         <div class="meta-box">Poison Vials: <b style="color:#c084fc">${soc.poisonVials || 0}</b></div>`
      : `<div class="meta-box">Nocturnal Vigils: <b style="color:#c084fc">${soc.ritualCount || 0}</b></div>
         <div class="meta-box">Ritual Sacrifices: <b style="color:#f87171">${soc.sacrifices || 0}</b></div>`;
    const invPct = Math.round((soc.sleuthProgress || 0) * 100);
    const invBadges = [
      soc.dismantled ? `<span class="anchor-badge anchor-cleared">Dismantled</span>` : '',
      (!soc.dismantled && soc.warrantIssued) ? `<span class="anchor-badge anchor-exposed">Warrant Issued</span>` : '',
      (!soc.dismantled && soc.hqDiscovered) ? `<span class="anchor-badge anchor-watch">HQ Discovered</span>` : ''
    ].filter(Boolean).join(' ');
    const memberStateSig = memberIds.map((mid) => {
      const mn = App.npcs[mid - 1];
      return mn ? `${mid}:${mn.alive ? 1 : 0}:${mn.societyRank || ''}` : `${mid}:0`;
    }).join(',');
    const structKey = `${entityKey}:${soc.id}:${leader ? (leader.alive ? 1 : 0) : -1}:${memberStateSig}:${exposedIds.join(',')}:${soc.stash || 0}:${soc.extortions || 0}:${soc.smuggledGearCount || 0}:${soc.tamperingCount || 0}:${soc.intimidationsCount || 0}:${soc.fencedDeals || 0}:${soc.ironBlades || 0}:${soc.leatherArmors || 0}:${soc.poisonVials || 0}:${soc.ritualCount || 0}:${soc.sacrifices || 0}:${invPct}:${soc.linkedClueCount || 0}:${(soc.flippedMemberIds && soc.flippedMemberIds.length) || 0}:${soc.warrantIssued ? 1 : 0}:${soc.hqDiscovered ? 1 : 0}:${soc.dismantled ? 1 : 0}:${fcSec.structSig}:${visTab}`;
    setPanelHtml(inspectorEl, `
      ${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:${accent}">${escapeLogHtml(soc.name)}</span>
        <span class="stage-badge" style="border:1px solid ${accent};color:${accent};">${isSynd ? 'Syndicate' : 'Cult'} • D${soc.foundedDay}</span>
      </div>
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box" style="grid-column: span 2;">Ringleader: ${leaderHtml} • HQ: <b>(${soc.hqX}, ${soc.hqY})</b> ${invBadges}</div>
        <div class="meta-box" style="grid-column: span 2;">Conspiracy Investigation: <b style="color:${accent}">${invPct}%</b> (Linked Clues: <b>${soc.linkedClueCount || 0}</b> • Flipped: <b>${(soc.flippedMemberIds && soc.flippedMemberIds.length) || 0}</b>)</div>
        ${statRows}
        <div class="meta-box" style="grid-column: span 2; line-height:1.5;"><b>Members (${memberIds.length}/6):</b><br/>${memberHtml}</div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderDeadDropInspector(x, y, forecastBanner, fcSec, visTab, live) {
    renderSocietyPropInspector(x, y, forecastBanner, fcSec, visTab, live, 'syndicate');
  }

  function renderOccultShrineInspector(x, y, forecastBanner, fcSec, visTab, live) {
    renderSocietyPropInspector(x, y, forecastBanner, fcSec, visTab, live, 'cult');
  }

  function renderMootHallInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const T = cfg.TILES;
    const tile = w.grid[y] && w.grid[y][x];
    const isDais = tile && tile.type === T.COUNCIL_DAIS;
    const isUrn = tile && tile.type === T.BALLOT_URN;
    const isBench = tile && tile.type === T.MOOT_BENCH;
    const entityKey = `moot_hall:${x},${y}`;
    if (!tile || (!isDais && !isUrn && !isBench)) {
      App.clearSelection();
      setPanelHtml(inspectorEl, 'The Town Hall prop is no longer here.', `empty-state${visTab ? '' : ' hidden'}`, { entityKey, structKey: `${entityKey}:gone:${visTab}`, live });
      return;
    }
    const mh = w.mootHall;
    const propTitle = isDais ? 'Council Dais' : (isUrn ? 'Ballot Urn' : 'Town Hall Pew');
    const hallSub = mh ? `Grand Town Hall (${mh.w}x${mh.h} • ${(mh.benches && mh.benches.length) || 0} pews)` : 'Town Hall';
    const c = w.council;
    const rve = c && c.formed ? w.getCouncilOfficial('reeve', App.npcs) : null;
    const wdn = c && c.formed ? w.getCouncilOfficial('warden', App.npcs) : null;
    const stw = c && c.formed ? w.getCouncilOfficial('steward', App.npcs) : null;
    const vs = w.activeVoteSession && !w.activeVoteSession.tallied ? w.activeVoteSession : null;
    const lm = w.lastMootSummary;
    const seatRow = (label, npc) => `<div style="display:flex;justify-content:space-between;padding:2px 0;font-size:11px;"><span style="color:#94a3b8">${label}</span><span>${npc ? formatNpcLink(npc) : '<span class="npc-dead-ref">Vacant</span>'}</span></div>`;
    let sessionHtml = '';
    if (vs) {
      if (vs.doorsOpen === false) {
        const doorRem = Math.max(0, (vs.doorsOpenDeadlineTick || 0) - w.tickCount);
        sessionHtml = `
        <div class="stat-box" style="margin-top:8px;border-left:3px solid #f59e0b;padding:7px 9px;">
          <div style="font-size:11px;font-weight:700;color:#fde68a;">Active Vote: ${escapeLogHtml(vs.title || 'Council Vote')}</div>
          <div style="font-size:10.5px;color:#cbd5e1;margin-top:3px;">Status: <b>Council Taking Dais &mdash; Doors Opening Soon</b> &bull; Opening in &le;<b>${doorRem}t</b></div>
        </div>`;
      } else {
        const rem = Math.max(0, (vs.deadlineTick || 0) - w.tickCount);
        const elig = (vs.eligibleIds && vs.eligibleIds.length) || 0;
        const lobbies = (vs.lobbyEvents && vs.lobbyEvents.length) || 0;
        sessionHtml = `
        <div class="stat-box" style="margin-top:8px;border-left:3px solid #f59e0b;padding:7px 9px;">
          <div style="font-size:11px;font-weight:700;color:#fde68a;">Active Vote: ${escapeLogHtml(vs.title || 'Council Vote')}</div>
          <div style="font-size:10.5px;color:#cbd5e1;margin-top:3px;">Ballots Cast: <b>${vs.ballotCount || 0}/${elig}</b> &bull; Deadline: <b>${rem}t</b> &bull; Lobbying: <b>${lobbies}</b></div>
        </div>`;
      }
    } else if (lm) {
      sessionHtml = `
        <div class="stat-box" style="margin-top:8px;border-left:3px solid #475569;padding:7px 9px;">
          <div style="font-size:11px;font-weight:700;color:#e2e8f0;">Last Session (D${lm.day}): ${escapeLogHtml(lm.title || 'Vote')}</div>
          <div style="font-size:10.5px;color:#94a3b8;margin-top:3px;">Outcome: <b>${escapeLogHtml(lm.outcome || '—')}</b> &bull; Physical Ballots: <b>${lm.physicalBallots || 0}/${lm.eligibleCount || 0}</b></div>
        </div>`;
    } else {
      sessionHtml = `<div style="margin-top:8px;font-size:10.5px;color:#94a3b8;">No vote sessions held yet.</div>`;
    }
    const html = `${forecastBanner}
      <div class="inspector-card">
        <div class="inspector-head">
          <div>
            <div class="npc-title" style="color:#fde68a">\u2696 ${propTitle}</div>
            <div class="npc-sub">${hallSub} &bull; (${x}, ${y})</div>
          </div>
          <span class="badge" style="color:#fde68a;border-color:#f59e0b">Term ${c ? c.termNumber : 0}</span>
        </div>
        <div style="margin-top:6px;">
          ${seatRow('Mayor', rve)}
          ${seatRow('Sheriff', wdn)}
          ${seatRow('Treasurer', stw)}
        </div>
        ${sessionHtml}
      </div>`;
    const sKey = `${entityKey}:${vs ? `v${vs.id}:${vs.doorsOpen === false ? 0 : 1}:${vs.ballotCount}:${Math.floor(w.tickCount / 5)}` : (lm ? `l${lm.day}:${lm.physicalBallots}` : 'none')}:${rve ? rve.id : 0}:${wdn ? wdn.id : 0}:${stw ? stw.id : 0}:${fcSec.structSig}:${visTab}`;
    setPanelHtml(inspectorEl, html, visTab ? '' : 'hidden', { entityKey, structKey: sKey, live });
  }

  function renderFishingPropInspector(x, y, forecastBanner = '', fcSec = { structSig: '' }, visTab = true, live = null) {
    const inDvr = false;
    const w = App.world;
    const roster = App.npcs;
    const info = (w && w.getFishingStructureAt) ? w.getFishingStructureAt(x, y, roster) : null;
    const entityKey = `fishing:${x},${y}`;
    if (!info) {
      App.clearSelection();
      setPanelHtml(inspectorEl, 'This fishing structure is no longer here.', `empty-state${visTab ? '' : ' hidden'}`, { entityKey, structKey: `${entityKey}:gone:${visTab}`, live });
      return;
    }
    const isTrap = info.kind === 'fish_trap';
    const liveObj = live || { texts: {}, colors: {}, classes: {}, titles: {}, borders: {}, bars: {} };
    const dvrTag = inDvr ? ' <span class="stage-badge" style="color:#fde68a;border-color:#f59e0b;">REPLAY</span>' : '';
    let bodyHtml = '';
    let sKey = '';
    if (isTrap) {
      const statusHtml = info.readyForHarvest
        ? `<b style="color:#4ade80">Ready for Hunter harvest</b>`
        : `<span style="color:#cbd5e1">Trapping passively&hellip;</span>`;
      bodyHtml = `
        <div class="meta-grid" style="margin-top:6px;">
          <div class="meta-box">Trapped Fish: <b style="color:#7dd3fc">${info.rawFish} / ${info.cap} Raw Fish</b></div>
          <div class="meta-box">Catch Progress: <b>${info.progressPct}%</b></div>
          <div class="meta-box">Nearby Shoals: <b style="color:#38bdf8">${info.nearbyShoals}</b> (${info.nearbyFishStock} fish)</div>
          <div class="meta-box">Status: ${statusHtml}</div>
        </div>`;
      sKey = `${entityKey}:trap:${inDvr ? 1 : 0}:${info.rawFish}:${info.cap}:${info.progressPct}:${info.nearbyShoals}:${info.nearbyFishStock}:${info.integPct}:${fcSec.structSig}:${visTab}`;
    } else {
      const anglerLine = info.activeAnglers > 0
        ? `<b style="color:#4ade80">${escapeLogHtml(info.anglerNames.join(', '))} angling</b>`
        : `<span style="color:#cbd5e1">${info.townHunters > 0 ? `${info.townHunters} town Hunter${info.townHunters === 1 ? '' : 's'} available` : 'No active Hunters'}</span>`;
      bodyHtml = `
        <div class="meta-grid" style="margin-top:6px;">
          <div class="meta-box">Pier Span: <b>${info.plankCount}-tile Pier</b></div>
          <div class="meta-box">Pier Catches: <b style="color:#fde68a">${info.pierCatches}</b></div>
          <div class="meta-box">Nearby Shoals: <b style="color:#38bdf8">${info.nearbyShoals}</b> (${info.nearbyFishStock} fish)</div>
          <div class="meta-box">Angling: ${anglerLine}</div>
        </div>`;
      sKey = `${entityKey}:dock:${inDvr ? 1 : 0}:${info.plankCount}:${info.pierCatches}:${info.nearbyShoals}:${info.nearbyFishStock}:${info.activeAnglers}:${info.townHunters}:${info.integPct}:${fcSec.structSig}:${visTab}`;
    }
    const subLine = isTrap
      ? `(${x}, ${y}) &bull; ${escapeLogHtml(info.ownerName)}`
      : `${info.plankCount > 1 ? `Anchor (${info.anchorX}, ${info.anchorY}) &bull; ` : ''}(${x}, ${y}) &bull; ${escapeLogHtml(info.builderName)}`;
    const html = `${forecastBanner}
      <div class="inspector-card">
        <div class="inspector-head">
          <div>
            <div class="npc-title" style="color:#38bdf8">${isTrap ? '\uD83E\uDDF1 Wicker Fish Trap' : '\uD83C\uDFA3 Timber Fishing Pier'}${dvrTag}</div>
            <div class="npc-sub">${subLine}</div>
          </div>
          <span class="badge" style="color:#7dd3fc;border-color:#0284c7">${info.integPct}%</span>
        </div>
        ${bodyHtml}
      </div>`;
    setPanelHtml(inspectorEl, html, visTab ? '' : 'hidden', { entityKey, structKey: sKey, live: liveObj });
  }

  const PROP_INSPECTORS = (() => {
    const T = cfg.TILES;
    return {
      crime_scene:  { kind: 'crime_scene',  tileTypes: [],                                                      highlightColor: '#ef4444', render: renderCrimeSceneInspector },
      case_ledger:  { kind: 'case_ledger',  tileTypes: [T.CASE_LEDGER],                                         highlightColor: '#38bdf8', quickLabel: '\uD83D\uDCD6 Read Case Ledger',     render: renderCaseLedgerInspector },
      morgue_slab:  { kind: 'morgue_slab',  tileTypes: [T.MORGUE_SLAB],                                         highlightColor: '#c084fc', quickLabel: '\u26B0 Inspect Morgue Slab',        render: renderMorgueSlabInspector },
      forge:        { kind: 'forge',        tileTypes: [T.FORGE_LEDGER, T.BLOOMERY, T.ANVIL, T.ARMORY_RACK],    highlightColor: '#f59e0b', quickLabel: '\u2692 Inspect Forge Station',      render: renderForgePropInspector },
      alchemy:      { kind: 'alchemy',      tileTypes: [T.ALEMBIC, T.APOTHECARY_SHELF, T.ALCHEMY_LEDGER],       highlightColor: '#14b8a6', quickLabel: '\u2697 Inspect Apothecary',         render: renderAlchemyPropInspector },
      boarding_hall:{ kind: 'boarding_hall',tileTypes: [T.LOFT_STAIRS],                                         highlightColor: '#d6b88d', quickLabel: '\uD83D\uDECF Inspect Boarding Hall', render: renderBoardingHallInspector },
      moot_hall:    { kind: 'moot_hall',    tileTypes: [T.COUNCIL_DAIS, T.BALLOT_URN, T.MOOT_BENCH],            highlightColor: '#f59e0b', quickLabel: '\u2696 Inspect Town Hall',          render: renderMootHallInspector },
      fishing_dock: { kind: 'fishing_dock', tileTypes: [T.FISHING_DOCK],                                        highlightColor: '#38bdf8', quickLabel: '\uD83C\uDFA3 Inspect Pier',         render: renderFishingPropInspector },
      fish_trap:    { kind: 'fish_trap',    tileTypes: [T.FISH_TRAP],                                           highlightColor: '#7dd3fc', quickLabel: '\uD83E\uDDF1 Inspect Fish Trap',    render: renderFishingPropInspector },
      dead_drop:    { kind: 'dead_drop',    tileTypes: [T.DEAD_DROP],                                           highlightColor: '#d97706', quickLabel: '\uD83D\uDCE6 Inspect Dead Drop',    render: renderDeadDropInspector },
      masons_yard:  { kind: 'masons_yard',  tileTypes: [T.MASONS_YARD],                                         highlightColor: '#94a3b8', quickLabel: '\uD83E\uDDF1 Inspect Mason\'s Yard', render: renderForgePropInspector },
      occult_shrine:{ kind: 'occult_shrine',tileTypes: [T.OCCULT_SHRINE],                                       highlightColor: '#a855f7', quickLabel: '\uD83D\uDD6F Inspect Shrine',       render: renderOccultShrineInspector },
      seed_ledger:  { kind: 'seed_ledger',  tileTypes: [T.SEED_LEDGER],                                         highlightColor: '#10b981', quickLabel: '\uD83C\uDF31 Read Seed Ledger',     render: renderSeedLedgerInspector },
      memorial:     { kind: 'memorial',     tileTypes: [T.MEMORIAL],                                            highlightColor: '#94a3b8', render: renderMemorialInspector },
      storage:      { kind: 'storage',      tileTypes: [T.WOOD_CRATE, T.DRYING_RACK, T.STONE_GRANARY],          highlightColor: '#fbbf24', render: renderStorageInspector },
      gaol_cell:    { kind: 'gaol_cell',    tileTypes: [T.IRON_BAR_WALL, T.CELL_DOOR],                          highlightColor: '#60a5fa', render: renderGaolCellInspector },
      crop_plot:    { kind: 'crop_plot',    tileTypes: [T.CROP_PLOT],                                           highlightColor: '#84cc16', render: renderCropPlotInspector },
      paddock:      { kind: 'paddock',      tileTypes: [T.LIVESTOCK_PADDOCK],                                   highlightColor: '#22c55e', render: renderPaddockInspector },
      brewing_vat:  { kind: 'brewing_vat',  tileTypes: [T.BREWING_VAT],                                         highlightColor: '#f59e0b', render: renderBrewingVatInspector },
      tavern_table: { kind: 'tavern_table', tileTypes: [T.TAVERN_TABLE, T.BAR_COUNTER],                         highlightColor: '#d97706', render: renderTavernTableInspector },
      fun_prop:     { kind: 'fun_prop',     tileTypes: [T.FLOWER_TROUGH, T.CARVED_LANTERN, T.FOUNDERS_STATUE, T.DICE_TABLE, T.BARD_STAGE, T.ARCHERY_BUTT, T.HNEFATAFL_TABLE, T.STORY_FIREPIT, T.SPARRING_DUMMY, T.QUOITS_PIT, T.MAYPOLE], highlightColor: '#f472b6', render: renderCivicFunPropInspector },
      decor_prop:   { kind: 'decor_prop',   tileTypes: [T.DECOR_LANTERN, T.DECOR_BRAZIER, T.DECOR_BANNER_POST, T.DECOR_FLOWER_BED, T.DECOR_HEDGE, T.DECOR_FOUNTAIN, T.DECOR_BENCH, T.DECOR_FENCE, T.WOOD_GATE, T.PACKED_ROAD, T.DECOR_SIGNPOST, T.DECOR_BARREL_CLUSTER], highlightColor: '#4ade80', render: renderCivicFunPropInspector },
      pillory:      { kind: 'pillory',      tileTypes: [T.PILLORY],                                             highlightColor: '#ef4444', render: renderCivicFunPropInspector },
      arena:        { kind: 'arena',        tileTypes: [T.ARENA_POST, T.ARENA_SAND],                            highlightColor: '#f59e0b', render: renderCivicFunPropInspector },
      market_stall: { kind: 'market_stall', tileTypes: [],                                                     highlightColor: '#f59e0b', render: renderMarketStallInspector },
      seasonal_decor:{ kind: 'seasonal_decor', tileTypes: [],                                                     highlightColor: '#fbbf24', render: renderSeasonalDecorInspector }
    };
  })();

  function renderMarketStallInspector(x, y, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const md = w && w.marketDay;
    if (!md || !md.active || md.phase !== 'open' || md.stallX !== x || md.stallY !== y) {
      App.clearSelection();
      setPanelHtml(inspectorEl, 'The Traveling Peddler has packed up the Market Stall.', `empty-state${visTab ? '' : ' hidden'}`, { entityKey: `mkt:gone:${x},${y}`, structKey: `mkt:gone:${x},${y}:${visTab}`, live });
      return;
    }
    const rem = w.getMarketRemainingWares ? w.getMarketRemainingWares() : 0;
    const ticksLeft = Math.max(0, (md.stallCloseTick || 0) - (w.tickCount || 0));
    const hrsLeft = (ticksLeft / (Sim.CONFIG.TICKS_PER_HOUR || 35)).toFixed(1);
    const entityKey = `market_stall:${x},${y}`;
    const structKey = `${entityKey}:${md.visitCount}:${md.tradesCount}:${md.exportsSold}:${md.fencedCount}:${md.theftsCaught}:${rem}:${Math.round(Number(hrsLeft))}:${visTab}`;
    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:#fde68a">${escapeLogHtml(md.peddlerName)}'s Market Stall</span>
        <span class="stage-badge" style="border:1px solid #f59e0b;color:#fef3c7;">Market Day • ${hrsLeft}h left</span>
      </div>
      <div class="npc-action">Visiting merchant from the Outlands. Buys surplus food, ale, and crafts in exchange for rare wares.</div>
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box">Trades Made: <b style="color:#4ade80">${md.tradesCount || 0}</b></div>
        <div class="meta-box">Exports Bought: <b style="color:#38bdf8">${md.exportsSold || 0}</b></div>
        <div class="meta-box">Luxury Decor: <b style="color:#c084fc">${md.stockDecor || 0}</b></div>
        <div class="meta-box">Fine Whetstones: <b style="color:#cbd5e1">${md.stockWhetstone || 0}</b></div>
        <div class="meta-box">Spiced Sweetmeats: <b style="color:#f472b6">${md.stockSweetmeats || 0}</b></div>
        <div class="meta-box">Curios &amp; Tomes: <b style="color:#38bdf8">${md.stockTomes || 0}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Fenced Deals: <b>${md.fencedCount || 0}</b> • Thefts Caught: <b style="color:#f87171">${md.theftsCaught || 0}</b></div>
      </div>`, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderSeasonalDecorInspector(x, y) {
    const w = App.world;
    const live = { texts: {}, colors: {}, classes: {}, titles: {}, borders: {}, bars: {} };
    const visTab = App.activeTab === 'inspector';
    const dec = w && w.getSeasonalDecorAt ? w.getSeasonalDecorAt(x, y) : null;
    if (!dec) {
      App.clearSelection();
      setPanelHtml(inspectorEl, 'This seasonal decoration has been packed away.', `empty-state${visTab ? '' : ' hidden'}`, { entityKey: `sdec:gone:${x},${y}`, structKey: `sdec:gone:${x},${y}:${visTab}`, live });
      return;
    }
    const themes = (cfg && cfg.SEASONAL_THEMES) || {};
    const theme = themes[dec.season] || dec.season;
    const auraPct = Math.round((dec.auraMult !== undefined ? dec.auraMult : 1) * 100);
    const effAura = Math.round((dec.funAura || 0) * (dec.auraMult !== undefined ? dec.auraMult : 1));
    const decNpc = (dec.placedById > 0 && App.npcs) ? App.npcs[dec.placedById - 1] : null;
    const byHtml = decNpc ? formatNpcLink(decNpc) : escapeLogHtml(dec.placedByName || 'A Festive Villager');
    const entityKey = `prop:sdec:${dec.id}`;
    const structKey = `${entityKey}:${auraPct}:${visTab}`;
    setPanelHtml(inspectorEl, `
      <div class="npc-card-header">
        <span class="npc-name" style="color:#fde68a">\uD83C\uDF84 ${escapeLogHtml(dec.name)}</span>
        <span class="stage-badge">${escapeLogHtml(dec.season)} \u2022 ${escapeLogHtml(theme)}</span>
      </div>
      <div class="npc-action">Holiday ornament placed by a [Festive] villager. Automatically packed away when the next season arrives.</div>
      <div class="meta-grid" style="margin-top:6px;">
        <div class="meta-box">Aura: <b style="color:#34d399">+${effAura} Fun</b> (${auraPct}%)</div>
        <div class="meta-box">Lit at Night: <b>${dec.lit ? 'Yes' : 'No'}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Placed by: ${byHtml} (D${dec.placedDay || 1})</div>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function renderCivicFunPropInspector(x, y) {
    const w = App.world;
    const live = { texts: {}, colors: {}, classes: {}, titles: {}, borders: {}, bars: {} };
    const visTab = App.activeTab === 'inspector';
    const prop = w && w.getPlayerPropAt ? w.getPlayerPropAt(x, y) : null;
    if (!prop) {
      App.clearSelection();
      setPanelHtml(inspectorEl, 'This civic prop has been removed.', `empty-state${visTab ? '' : ' hidden'}`, { entityKey: `fun:gone:${x},${y}`, structKey: `fun:gone:${x},${y}:${visTab}`, live });
      return;
    }
    const def = w.getPlaceableDef ? w.getPlaceableDef(prop.kind) : null;
    const isDecor = Boolean(def && def.category === 'decor');
    const refund = Math.floor((prop.cost || 0) * 0.5);
    const auraPct = Math.round((prop.auraMult !== undefined ? prop.auraMult : 1) * 100);
    let extraHtml = '';
    let extraSig = '';
    if (!isDecor && prop.kind === 'pillory') {
      const occ = w.getPilloryOccupant ? w.getPilloryOccupant(prop.x0, prop.y0, App.npcs) : null;
      extraSig = occ ? `occ:${occ.id}:${occ.pilloryTomatoesHit}` : 'empty';
      extraHtml = occ
        ? `<div class="meta-box" style="grid-column: span 2; border-left:2px solid #ef4444;">Occupant: ${formatNpcLink(occ)} (${escapeLogHtml(occ.pilloryReason || 'minor offense')}) • Tomatoes: <b>${occ.pilloryTomatoesHit || 0}</b></div>`
        : '<div class="meta-box" style="grid-column: span 2;">Status: <b style="color:#4ade80">Empty — ready for minor offenses</b></div>';
    } else if (prop.kind === 'arena') {
      const bout = w.activeArenaBout && w.activeArenaBout.arenaId === prop.id ? w.activeArenaBout : null;
      extraSig = bout ? `bout:${bout.id}:${bout.rounds}` : 'idle';
      extraHtml = bout
        ? `<div class="meta-box" style="grid-column: span 2; border-left:2px solid #f59e0b;">Live Bout: <b>${escapeLogHtml(bout.fighterAName)}</b> vs <b>${escapeLogHtml(bout.fighterBName)}</b> (Round ${bout.rounds}) • Spectators: <b>${bout.spectatorIds ? bout.spectatorIds.length : 0}</b></div>`
        : '<div class="meta-box" style="grid-column: span 2;">Status: <b style="color:#94a3b8">Idle (dry daytime/dusk sparring bouts)</b></div>';
    }
    const uses = prop.useCount || 0;
    const isLiveNow = (prop.activeUntilTick || 0) >= (w.tickCount || 0) && Boolean(prop.activeMode);
    let usageLabel = 'Times Used';
    let usageVal = `${uses}`;
    if (prop.kind === 'archery_butt') usageLabel = 'Volleys Practiced';
    else if (prop.kind === 'dice_table') usageLabel = 'Games Played';
    else if (prop.kind === 'bard_stage') { usageLabel = 'Performances'; usageVal = `${uses} • ${prop.spectatorCount || 0} listeners`; }
    else if (prop.kind === 'pillory') { usageLabel = 'Sentences Served'; usageVal = `${uses} • ${prop.tomatoCount || 0} tomatoes`; }
    else if (prop.kind === 'arena') { usageLabel = 'Bouts Hosted'; usageVal = `${uses} • ${prop.spectatorCount || 0} spectators`; }
    else usageLabel = 'Admired by Passersby';
    const liveBadge = isLiveNow
      ? `<div class="meta-box" style="grid-column: span 2; border-left:2px solid #34d399; color:#a7f3d0;">&#9679; Active Now: <b>${escapeLogHtml(prop.activeMode)}</b></div>`
      : '';
    const entityKey = `prop:fun:${prop.id}`;
    const structKey = `${entityKey}:${auraPct}:${uses}:${prop.tomatoCount || 0}:${prop.spectatorCount || 0}:${isLiveNow ? 1 : 0}:${extraSig}:${visTab}`;
    const metaRows = isDecor
      ? `<div class="meta-box">Cost: <b style="color:#fbbf24">${prop.cost} Marks</b></div>
        <div class="meta-box">Type: <b style="color:#86efac">Cosmetic Decor</b></div>
        <div class="meta-box">Walkable: <b>${def.walkable ? 'Yes' : 'No'}</b></div>
        <div class="meta-box">Tile: <b>(${prop.x0}, ${prop.y0})</b></div>`
      : `<div class="meta-box">Cost: <b style="color:#fbbf24">${prop.cost} Marks</b></div>
        <div class="meta-box">Aura: <b style="color:#34d399">+${Math.round((prop.funAura || 0) * (prop.auraMult ?? 1))} Fun</b> (${auraPct}%)</div>
        <div class="meta-box" style="grid-column: span 2;">${usageLabel}: <b style="color:#7dd3fc">${usageVal}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Tile: <b>(${prop.x0}, ${prop.y0})</b> • Radius: <b>${prop.funRadius || 0}</b></div>
        ${liveBadge}
        ${extraHtml}`;
    setPanelHtml(inspectorEl, `
      <div class="npc-card-header">
        <span class="npc-name" style="color:#fde68a">${def ? def.icon : '\uD83C\uDFAD'} ${escapeLogHtml(prop.name)}</span>
        <span class="stage-badge">${prop.w}\u00D7${prop.h} \u2022 Placed D${prop.placedDay || 1}</span>
      </div>
      <div class="npc-action">${escapeLogHtml((def && def.desc) || 'Player-placed civic structure.')}</div>
      <div class="meta-grid" style="margin-top:6px;">
        ${metaRows}
      </div>
      <div style="display:flex;gap:6px;margin-top:8px;">
        <button type="button" class="deed-feud-btn" data-move-prop="${prop.id}" style="flex:1; background:#0c4a6e; border-color:#38bdf8; color:#e0f2fe; padding:5px 8px;">&#9995; Move (Free)</button>
        <button type="button" class="deed-feud-btn" data-demolish-prop="${prop.x0},${prop.y0}" style="flex:1; background:#450a0a; border-color:#ef4444; color:#fecaca; padding:5px 8px;">Refund +${refund}</button>
      </div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  const STORY_KIND_LABELS = ['', 'Murder', 'Arson', 'Theft', 'Exile Sighting'];
  const STORY_KIND_COLORS = ['', '#f87171', '#fb923c', '#fbbf24', '#c084fc'];

  function renderRoadInspector(x, y) {
    const w = App.world;
    const tile = w.grid[y] && w.grid[y][x];
    const idx = y * w.w + x;
    const rKind = w.roadGrid ? w.roadGrid[idx] : 0;
    const isCobble = tile && (tile.type === cfg.TILES.COBBLE_ROAD || rKind === 2);
    const live = { texts: {}, colors: {}, classes: {}, titles: {}, borders: {}, bars: {} };
    const fcSec = buildDangerForecastSection(live);
    const forecastBanner = fcSec.html;
    const visTab = App.activeTab === 'inspector';
    const entityKey = `road:${x},${y}`;

    if (!tile || (!isCobble && rKind <= 0)) {
      App.clearSelection();
      if (forecastBanner) {
        setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">The road at (${x},${y}) has grown back over.</div>`, visTab ? '' : 'hidden', { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      } else {
        setPanelHtml(inspectorEl, `The road at (${x},${y}) has grown back over.`, `empty-state${visTab ? '' : ' hidden'}`, { entityKey, structKey: `${entityKey}:gone0:${visTab}`, live });
      }
      return;
    }
    const isPublic = w.isPublicRightOfWay ? w.isPublicRightOfWay(x, y) : true;
    const title = isCobble ? 'Cobble Road \u2014 Public Right-of-Way' : 'Packed-Earth Lane';
    const statusLine = isCobble
      ? 'Public easement: passersby may walk freely without triggering homestead trespass brawls.'
      : (isPublic
        ? 'Mason-graded lane \u2014 counts as Public Right-of-Way.'
        : 'Private approach (within 1 tile of a door, pantry, or drying rack) \u2014 trespass rules apply.');
    const snow = w.snowGrid ? w.snowGrid[idx] : 0;
    const lightLvl = w.getLightLevelAt ? w.getLightLevelAt(x, y) : 0;

    let lotHtml = '<span class="npc-dead-ref">Unclaimed common ground</span>';
    const lotEid = w.lotEstateGrid ? w.lotEstateGrid[idx] : 0;
    let lotSummary = '';
    if (lotEid > 0) {
      const res = w.getEstateResidentsInfo ? w.getEstateResidentsInfo(lotEid, App.npcs) : null;
      lotSummary = res ? (res.residentsSummary || '') : '';
      const lotDisp = w.getEstateDisplayName ? w.getEstateDisplayName(lotEid, App.npcs) : `Estate #${lotEid}`;
      lotHtml = `<button type="button" class="deed-feud-btn" data-jump-estate="${lotEid}" style="background:#1e293b;border-color:#f59e0b;color:#fde68a;">${escapeLogHtml(lotDisp)} Yard</button> <span data-stat="road-lot-sum" style="color:#94a3b8">${escapeLogHtml(lotSummary)}</span>`;
    }

    const events = w.getStoryEventsAt ? w.getStoryEventsAt(x, y) : [];
    let crimeHtml = '<div class="journal-item">No recent crimes recorded here.</div>';
    if (events.length > 0 || tile.crimeScene) {
      const rows = [];
      if (tile.crimeScene && tile.crimeScene.bloodLevel > 0.02) {
        rows.push(`<div class="journal-item" style="color:#fca5a5">\uD83E\uDE78 Active crime scene: ${escapeLogHtml(tile.crimeScene.victimName || 'unknown victim')} (Day ${tile.crimeScene.dayCreated || '?'})</div>`);
      }
      for (let i = 0; i < events.length && i < 6; i++) {
        const ev = events[i];
        const who = ev.npcId > 0 && App.npcs[ev.npcId - 1] ? App.npcs[ev.npcId - 1].name : '';
        rows.push(`<div class="journal-item"><b style="color:${STORY_KIND_COLORS[ev.kind] || '#e2e8f0'}">${STORY_KIND_LABELS[ev.kind] || 'Incident'}</b> \u2022 Day ${ev.day} at (${ev.x},${ev.y})${who ? ` \u2022 ${escapeLogHtml(who)}` : ''}</div>`);
      }
      crimeHtml = rows.join('');
    }

    live.texts['road-row'] = isPublic ? 'Public' : 'Private Approach';
    live.colors['road-row'] = isPublic ? '#4ade80' : '#fbbf24';
    live.texts['road-tier'] = isCobble ? 'Stone Cobble' : 'Packed-Earth';
    live.texts['road-snow'] = `${Math.round(snow * 100)}%`;
    live.texts['road-light'] = String(lightLvl);
    live.texts['road-lot-sum'] = lotSummary;

    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${isCobble ? 1 : 0}|${lotEid}|${events.length}|${tile.crimeScene ? tile.crimeScene.id : 0}`;
    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:${isCobble ? '#cbd5e1' : '#d6b88d'}">${title}</span>
        <span class="stage-badge adult">(${x}, ${y})</span>
      </div>
      <div class="npc-action" title="${statusLine}">${statusLine}</div>
      <div class="meta-grid">
        <div class="meta-box">Right-of-Way: <b data-stat="road-row" style="color:${isPublic ? '#4ade80' : '#fbbf24'}">${isPublic ? 'Public' : 'Private Approach'}</b></div>
        <div class="meta-box">Surface Tier: <b data-stat="road-tier">${isCobble ? 'Stone Cobble' : 'Packed-Earth'}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Underlying Lot: ${lotHtml}</div>
        <div class="meta-box">Snow / Slush: <b data-stat="road-snow">${Math.round(snow * 100)}%</b></div>
        <div class="meta-box">Lamp Light: <b data-stat="road-light">${lightLvl}</b></div>
      </div>
      <div style="margin: 8px 0 3px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Recent Crime History (\u00b11 tile)</div>
      <div class="journal-list">${crimeHtml}</div>
    `, visTab ? '' : 'hidden', { entityKey, structKey, live });
  }

  function selectWildlifeById(wildlifeId, switchToInspector = true) {
    if (!wildlifeId || wildlifeId <= 0 || !App.world || !App.world.getWildlifeById) {
      App.clearSelection();
      syncRosterSelectionHighlight();
      if (App.activeTab === 'inspector') renderInspector();
      return false;
    }
    const an = App.world.getWildlifeById(wildlifeId);
    if (!an) {
      App.clearSelection();
      syncRosterSelectionHighlight();
      if (App.activeTab === 'inspector') renderInspector();
      return false;
    }
    if (App.camera && App.camera.followNpcId > 0 && App.setFollowNpc) App.setFollowNpc(0);
    App.setSelection({ type: 'wildlife', id: an.id });
    syncRosterSelectionHighlight();
    if (switchToInspector) {
      setSidebarTab('inspector');
    } else if (App.activeTab === 'inspector') {
      renderInspector();
    }
    return true;
  }

  function renderWildlifeInspector(wildlifeId, forecastBanner, fcSec, visTab, live) {
    const w = App.world;
    const entityKey = `wildlife:${wildlifeId}`;
    const visCls = visTab ? '' : 'hidden';
    const an = (w && w.getWildlifeById) ? w.getWildlifeById(wildlifeId) : null;
    if (!an) {
      App.clearSelection();
      const msg = 'This wild animal has fled into the deep timber or been harvested.';
      if (forecastBanner) {
        setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">${msg}</div>`, visCls, { entityKey, structKey: `${entityKey}:gone:${fcSec.structSig}:${visTab}`, live });
      } else {
        setPanelHtml(inspectorEl, msg, `empty-state${visTab ? '' : ' hidden'}`, { entityKey, structKey: `${entityKey}:gone0:${visTab}`, live });
      }
      return;
    }
    const isBoar = an.kind === 'boar';
    const speciesTitle = isBoar ? 'Wild Forest Boar' : ((an.id & 1) === 1 ? 'Wild Forest Stag' : 'Wild Forest Doe');
    const hunter = (an.targetedById > 0 && App.npcs[an.targetedById - 1] && App.npcs[an.targetedById - 1].alive)
      ? App.npcs[an.targetedById - 1]
      : null;
    const stateTxt = an.fleeTicks > 0
      ? 'Darting away from nearby footsteps!'
      : (hunter ? `Stalked quietly by ${hunter.name}` : 'Grazing peacefully in the valley');
    const idx = an.y * w.w + an.x;
    const eid = (w.structureEstateGrid && w.structureEstateGrid[idx]) || (w.lotEstateGrid && w.lotEstateGrid[idx]) || 0;
    const est = (eid > 0 && w.getEstateById) ? w.getEstateById(eid) : null;
    const isPrivYard = Boolean(eid > 0 && !Sim.isCivicEstate(est));
    const turfHtml = isPrivYard
      ? `<span style="color:#fca5a5">${escapeLogHtml(w.getEstateDisplayName ? w.getEstateDisplayName(eid, App.npcs) : `Estate #${eid}`)} Private Yard (Poaching Risk!)</span>`
      : '<span style="color:#86efac">Wild Valley Commons (Legal Game)</span>';
    const yieldTxt = isBoar ? '2 Raw Meat + 1 Raw Hide' : '1\u20132 Raw Venison + 1 Raw Hide';
    const hpPct = Math.max(0, Math.min(100, (an.hp / Math.max(1, an.maxHp)) * 100));
    const herdCount = (w.stats && w.stats.wildGame) || 0;

    live.texts['wl-pos'] = `(${an.x}, ${an.y})`;
    live.texts['wl-state'] = stateTxt;
    live.texts['wl-herd'] = `${herdCount} roaming (${w.season})`;

    const structKey = `${entityKey}|${fcSec.structSig}|${visTab}|${an.kind}|${hunter ? hunter.id : 0}|${isPrivYard ? eid : 0}`;
    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-card-header">
        <span class="npc-name" style="color:${isBoar ? '#fdba74' : '#86efac'}">${speciesTitle}</span>
        <span class="stage-badge adult" data-stat="wl-pos">(${an.x}, ${an.y})</span>
      </div>
      <div class="npc-action" data-stat="wl-state">${escapeLogHtml(stateTxt)}</div>
      ${renderBarHtml(live, 'wl-hp', 'Vitality', hpPct, isBoar ? '#f97316' : '#22c55e')}
      <div class="meta-grid">
        <div class="meta-box" style="grid-column: span 2;">Expected Yield: <b style="color:#fde68a">${yieldTxt}</b></div>
        <div class="meta-box" style="grid-column: span 2;">Curing Chain: <b>Raw Meat \u2192 Smoked Meat • Raw Hide \u2192 Cured Leather</b></div>
        <div class="meta-box" style="grid-column: span 2;">Grazing Ground: <b>${turfHtml}</b></div>
        <div class="meta-box">Stalking Hunter: ${hunter ? formatNpcLink(hunter) : '<span style="color:#64748b">None</span>'}</div>
        <div class="meta-box">Valley Herd: <b data-stat="wl-herd">${herdCount} roaming (${w.season})</b></div>
      </div>
    `, visCls, { entityKey, structKey, live });
  }

  function selectEstateById(estateId, gx = -1, gy = -1, switchToInspector = true) {
    if (!estateId || estateId <= 0 || !App.world) {
      App.clearSelection();
      syncRosterSelectionHighlight();
      if (App.activeTab === 'inspector') renderInspector();
      return;
    }
    if (App.camera && App.camera.followNpcId > 0 && App.setFollowNpc) App.setFollowNpc(0);
    App.setSelection({ type: 'estate', estateId, x: gx, y: gy });
    if (!App.inMainMenu && Sim.UITips && Sim.UITips.show) {
      Sim.UITips.show('inspector_estate', (typeof document !== 'undefined' && document.querySelector) ? (document.querySelector('.inspector-panel') || null) : null);
    }
    syncRosterSelectionHighlight();
    if (switchToInspector) {
      setSidebarTab('inspector');
    } else if (App.activeTab === 'inspector') {
      renderInspector();
    }
  }

  function positionTileHoverTooltip(clientX, clientY) {
    const el = tileTooltipEl || App.tileTooltipEl;
    if (!el || !App.hoverHasTooltip) return;
    const vw = typeof window !== 'undefined' ? (window.innerWidth || 1280) : 1280;
    const vh = typeof window !== 'undefined' ? (window.innerHeight || 800) : 800;
    const boxW = el.offsetWidth || 240;
    const boxH = el.offsetHeight || 72;
    let px = clientX + 14;
    let py = clientY + 14;
    if (px + boxW + 10 > vw) px = Math.max(8, clientX - boxW - 12);
    if (py + boxH + 10 > vh) py = Math.max(8, clientY - boxH - 12);
    el.style.transform = `translate3d(${Math.round(px)}px, ${Math.round(py)}px, 0)`;
  }

  function hideTileHoverTooltip() {
    App.hoverHasTooltip = false;
    App.hoverIsResource = false;
    const el = tileTooltipEl || App.tileTooltipEl;
    if (el && el.classList) {
      el.classList.add('hidden');
    }
  }

  function updateTileHoverTooltip(gx, gy, clientX, clientY) {
    const el = tileTooltipEl || App.tileTooltipEl;
    if (!el || !App.world || !App.world.getTileOwnershipInfo || !App.world.inBounds(gx, gy)) {
      hideTileHoverTooltip();
      return;
    }
    const info = App.world.getTileOwnershipInfo(gx, gy, App.npcs);
    if (!info) {
      hideTileHoverTooltip();
      return;
    }

    const hasFeud = Boolean((info.feudEstateIds && info.feudEstateIds.length > 0) || info.isContestedLot);
    const hasCairn = Boolean(info.tags && info.tags.some((t) => t.kind === 'cairn'));
    App.hoverIsResource = Boolean(info.isResourceNode);
    let cls = 'tile-hover-tooltip';
    if (hasFeud) cls += ' is-feud';
    else if (hasCairn) cls += ' is-cairn';
    else if (info.isAbandoned) cls += ' is-abandoned';
    else if (info.isResourceNode) cls += ' is-resource';
    el.className = cls;

    const hasRug = Boolean(App.isBedchamberRugTile && App.isBedchamberRugTile(App.world, gx, gy));
    const hasDining = !hasRug && Boolean(App.isDiningTableTile && App.isDiningTableTile(App.world, gx, gy));
    const headLabel = hasRug
      ? `${info.structureLabel} \u2022 Woven Rug`
      : (hasDining ? `${info.structureLabel} \u2022 Dining Table` : info.structureLabel);
    let html = `<div class="tht-head"><span>${escapeLogHtml(headLabel)}</span><span class="tht-coords">(${gx},${gy})</span></div>`;
    if (info.estateLabel) {
      html += `<div class="tht-estate">${escapeLogHtml(info.estateLabel)}</div>`;
    }
    if (info.ownersLabel) {
      html += `<div class="tht-owners${info.isAbandoned ? ' abandoned' : ''}">${escapeLogHtml(info.ownersLabel)}</div>`;
    }
    if (App.world.getZoneAt && Sim.ZONE_META) {
      const zid = App.world.getZoneAt(gx, gy);
      if (zid > 0 && Sim.ZONE_META[zid]) {
        const zm = Sim.ZONE_META[zid];
        const lawTxt = App.world.zoningOrdinanceActive ? 'Ordinance' : 'Advisory';
        html += `<div class="tht-tag" style="color:${zm.border}">Zone: ${escapeLogHtml(zm.shortName)} (${lawTxt})</div>`;
      }
      if (App.world.isMarkedForClear && App.world.isMarkedForClear(gx, gy)) {
        html += `<div class="tht-tag" style="color:#fca5a5">Marked: Clear / Salvage</div>`;
      }
    }
    if (App.world.grid && App.world.grid[gy] && App.world.grid[gy][gx] && App.world.grid[gy][gx].industrialWorkshopId > 0) {
      const wsKind = App.world.grid[gy][gx].industrialWorkshopKind || '';
      let wsLabel = '';
      if (wsKind === 'grain_silo') {
        const gPct = App.world.getFacilityFillRatio ? Math.round(App.world.getFacilityFillRatio('grain_silo') * 100) : 0;
        wsLabel = `Grain Silo \u2022 240 Cap, Craft Facility (${gPct}% full)`;
      } else {
        wsLabel = wsKind === 'smithy'
          ? "Blacksmith's Smithy \u2022 Craft Workshop (Forge, Anvil & Armory)"
          : (wsKind === 'smokehouse'
            ? 'Smokehouse \u2022 3x Curing, 96 Cap (Tier 2)'
            : (wsKind === 'storehouse'
              ? 'Storehouse \u2022 220 Cap, Low Spoilage (Tier 2)'
              : (wsKind === 'foundry'
                ? 'Granite Foundry \u2022 Upgraded Forge (Tier 2)'
                : "Mason's Yard \u2022 -25% Build CD, -1 Mat (Tier 2)")));
      }
      html += `<div class="tht-tag" style="color:#fbbf24">${escapeLogHtml(wsLabel)}</div>`;
    }
    if (info.tags && info.tags.length > 0) {
      const tagHtml = info.tags
        .map((t) => `<div class="tht-tag tht-tag-${t.kind}">${escapeLogHtml(t.text)}</div>`)
        .join('');
      html += `<div class="tht-tags">${tagHtml}</div>`;
    }

    el.innerHTML = html;
    App.hoverHasTooltip = true;
    positionTileHoverTooltip(clientX, clientY);
  }

  function reconcileTrackedNpcDeaths() {
    if (!App.world) return;
    let changed = false;

    if (App.selectedNpcId > 0) {
      const sNpc = App.npcs[App.selectedNpcId - 1];
      if (!sNpc || !sNpc.alive) {
        if (sNpc) spawnDeathMarker(sNpc);
        if (App.world.removePin) App.world.removePin(App.selectedNpcId);
        if (App.camera && App.camera.followNpcId === App.selectedNpcId && App.setFollowNpc) {
          App.setFollowNpc(0);
        }
        App.clearSelection();
        changed = true;
      } else {
        App.selectedNpc = sNpc;
        if (App.selection && App.selection.type === 'npc') App.selection.npc = sNpc;
      }
    } else if (App.selectedNpc && !App.selectedNpc.alive) {
      spawnDeathMarker(App.selectedNpc);
      App.clearSelection();
      changed = true;
    }

    if (App.selection && App.selection.type === 'wildlife' && App.world.getWildlifeById) {
      if (!App.world.getWildlifeById(App.selection.id)) {
        App.clearSelection();
        changed = true;
      }
    }

    if (App.world.pinnedIds && App.world.pinnedIds.length > 0) {
      for (let i = App.world.pinnedIds.length - 1; i >= 0; i--) {
        const pid = App.world.pinnedIds[i];
        const pNpc = App.npcs[pid - 1];
        if (!pNpc || !pNpc.alive) {
          if (pNpc) spawnDeathMarker(pNpc);
          App.world.removePin(pid);
          changed = true;
        }
      }
    }

    if (App.camera && App.camera.followNpcId > 0) {
      const fNpc = App.npcs[App.camera.followNpcId - 1];
      if (!fNpc || !fNpc.alive || fNpc.isOffMap) {
        if (App.setFollowNpc) App.setFollowNpc(0);
      }
    }

    if (changed) {
      if (App.activeTab === 'roster') renderRoster();
      else if (App.activeTab === 'inspector') renderInspector();
    }
  }

  function escapeLogHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function hasEntryTarget(entry) {
    if (!entry) return false;
    if (entry.pos && entry.pos.length >= 2) return true;
    if (entry.npcId > 0 && App.npcs[entry.npcId - 1] && App.npcs[entry.npcId - 1].alive && !App.npcs[entry.npcId - 1].isOffMap) return true;
    return false;
  }

  function formatChronicleInnerHtml(entry) {
    const repBadge = entry.repeatCount > 1
      ? `<span class="log-repeat">\u00d7${entry.repeatCount}</span>`
      : '';
    const pinIcon = hasEntryTarget(entry)
      ? `<span class="log-pin" title="Click to ping location on map">\u2316</span>`
      : '';
    const replayPosAttr = (entry.pos && entry.pos.length >= 2) ? `${entry.pos[0]},${entry.pos[1]}` : '';
    let replayBtn = '';
    const directId = (entry && entry.vignetteId > 0) ? (entry.vignetteId | 0) : 0;
    const vigId = (directId > 0 && Sim.DVR && Sim.DVR.getById && Sim.DVR.getById(directId)) ? directId : 0;
    if (vigId > 0) {
      replayBtn = `<button type="button" class="log-vignette-btn" data-vig-id="${vigId}" title="Play Chronicle Stage vignette replay">&#127916;</button>`;
    }
    return `<span class="log-time">[${escapeLogHtml(entry.timeStr)}]</span>${escapeLogHtml(entry.text)}${repBadge}${replayBtn}${pinIcon}`;
  }

  function createChronicleDomRow(entry) {
    const div = document.createElement('div');
    const pingable = hasEntryTarget(entry);
    const isEureka = Boolean(entry.text && entry.text.indexOf('[EUREKA]') !== -1);
    div.className = `log-entry ${entry.category}${pingable ? ' pingable' : ''}${isEureka ? ' is-eureka' : ''}`;
    div.dataset.entryId = String(entry.id);
    div.innerHTML = formatChronicleInnerHtml(entry);
    entry._domEl = div;
    return div;
  }

  function rebuildChronicleDOM() {
    if (!logEl) return;
    logEl.innerHTML = '';
    if (!App.world || !App.world.chronicle) return;
    for (let i = 0; i < App.world.chronicle.length; i++) {
      const entry = App.world.chronicle[i];
      entry._domEl = null;
      if (!isChronicleEntryVisible(entry)) continue;
      logEl.appendChild(createChronicleDomRow(entry));
    }
  }

  function onChronicleEvent(entry, isCollapsedUpdate, evicted) {
    if (evicted && evicted._domEl) {
      if (logEl && evicted._domEl.parentNode === logEl) {
        logEl.removeChild(evicted._domEl);
      }
      evicted._domEl = null;
    }
    if (!entry || !isChronicleEntryVisible(entry) || !logEl) return;

    if (isCollapsedUpdate && entry._domEl) {
      const pingable = hasEntryTarget(entry);
      const isEureka = Boolean(entry.text && entry.text.indexOf('[EUREKA]') !== -1);
      entry._domEl.className = `log-entry ${entry.category}${pingable ? ' pingable' : ''}${isEureka ? ' is-eureka' : ''}`;
      entry._domEl.innerHTML = formatChronicleInnerHtml(entry);
      if (logEl.firstChild !== entry._domEl) {
        if (entry._domEl.parentNode === logEl) logEl.removeChild(entry._domEl);
        logEl.prepend(entry._domEl);
      }
      return;
    }

    const row = createChronicleDomRow(entry);
    logEl.prepend(row);
    while (logEl.children.length > (App.world ? App.world.maxChronicle : 200)) {
      logEl.removeChild(logEl.lastChild);
    }
  }

  function addLog(text, category = '', meta = null) {
    if (App.world && App.world.addLog) {
      return App.world.addLog(text, category, meta);
    }
    const normCat = (Sim.classifyChronicleCategory ? Sim.classifyChronicleCategory(text, category) : (category || 'season'));
    if ((!App.chronicleShowAll && Object.prototype.hasOwnProperty.call(chronicleFilters, normCat) && !chronicleFilters[normCat]) || !logEl) return null;
    const div = document.createElement('div');
    div.className = `log-entry ${normCat}`;
    div.innerHTML = `<span class="log-time">[Day 1, 08:00]</span>${escapeLogHtml(text)}`;
    logEl.prepend(div);
    return null;
  }

  function updateHUD() {
    if (_eurekaToastUntilMs > 0) {
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (nowMs >= _eurekaToastUntilMs) hideEurekaToast();
    }
    if (uiTimeEl) {
      const tStr = App.world.getTimeString();
      if (uiTimeEl.textContent !== tStr) uiTimeEl.textContent = tStr;
    }
    if (uiSeasonEl) {
      const sName = App.world.season || 'Spring';
      if (uiSeasonEl.textContent !== sName) uiSeasonEl.textContent = sName;
      const sCls = `season-badge season-${sName.toLowerCase()}`;
      if (uiSeasonEl.className !== sCls) uiSeasonEl.className = sCls;
    }
    if (uiTempEl) {
      const tmpStr = `${App.world.ambientTemp.toFixed(1)}°C`;
      if (uiTempEl.textContent !== tmpStr) uiTempEl.textContent = tmpStr;
    }
    if (uiWeatherEl) {
      const wStr = App.world.weather;
      if (uiWeatherEl.textContent !== wStr) uiWeatherEl.textContent = wStr;
    }

    const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
    const normAngle = ((App.world.windAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const dirStr = dirs[Math.round((normAngle / (Math.PI * 2)) * 8) % 8];
    if (uiWindEl) {
      const windStr = `${dirStr} ${(App.world.windSpeed * 20).toFixed(0)} km/h`;
      if (uiWindEl.textContent !== windStr) uiWindEl.textContent = windStr;
    }

    let aliveCount = 0;
    for (let i = 0; i < App.npcs.length; i++) {
      if (App.npcs[i].alive && !App.npcs[i].isOffMap) aliveCount++;
    }
    const outlandsCount = (App.world && App.world.outlands) ? App.world.outlands.length : 0;
    if (uiPopEl) {
      const popStr = outlandsCount > 0
        ? `${aliveCount} / ${App.npcs.length} • Outlands: ${outlandsCount}`
        : `${aliveCount} / ${App.npcs.length}`;
      if (uiPopEl.textContent !== popStr) uiPopEl.textContent = popStr;
      const popTitle = `In Valley: ${aliveCount} • Outlands Exiles: ${outlandsCount} • Total Ever Born: ${App.npcs.length}`;
      if (uiPopEl.title !== popTitle) uiPopEl.title = popTitle;
    }
    if (rosterCountEl) {
      const rcStr = String(aliveCount);
      if (rosterCountEl.textContent !== rcStr) rosterCountEl.textContent = rcStr;
    }

    // v1.2.1: Live Topbar Village Council & Regime Decree Pill (click to inspect seated Reeve!)
    if (uiCouncilEl && App.world) {
      if (!uiCouncilEl._boundClick) {
        uiCouncilEl._boundClick = true;
        uiCouncilEl.addEventListener('click', () => {
          if (App.world && App.world.council && App.world.council.formed && App.world.council.reeveId > 0) {
            selectNpcById(App.world.council.reeveId, true);
          }
        });
      }
      const c = App.world.council;
      const reeve = (c && c.formed && App.world.getCouncilOfficial) ? App.world.getCouncilOfficial('reeve', App.npcs) : null;
      if (c && c.formed && reeve) {
        const warden = App.world.getCouncilOfficial('warden', App.npcs);
        const steward = App.world.getCouncilOfficial('steward', App.npcs);
        const regClass = c.regime === 'Iron Law'
          ? 'regime-iron'
          : (c.regime === 'Self-Serving' ? 'regime-self' : (c.regime === 'Merciful Order' ? 'regime-mercy' : 'regime-civic'));
        const nextText = `${reeve.name} (${c.regime})`;
        if (uiCouncilEl.textContent !== nextText) uiCouncilEl.textContent = nextText;
        const cCls = `council-hud-pill is-seated ${regClass}`;
        if (uiCouncilEl.className !== cCls) uiCouncilEl.className = cCls;
        const cTitle = `Mayor: ${reeve.name} • Sheriff: ${warden ? warden.name : 'Vacant'} • Treasurer: ${steward ? steward.name : 'Vacant'}\nDecree: ${c.decree} (Next Election: D${c.nextElectionDay})`;
        if (uiCouncilEl.title !== cTitle) uiCouncilEl.title = cTitle;
      } else {
        if (uiCouncilEl.textContent !== 'Unseated') uiCouncilEl.textContent = 'Unseated';
        if (uiCouncilEl.className !== 'council-hud-pill') uiCouncilEl.className = 'council-hud-pill';
        const cTitle = `Hearth Elections convene once Day >= ${cfg.COUNCIL_MIN_DAY || 6} with >= ${cfg.COUNCIL_MIN_ADULTS || 7} free Adults.`;
        if (uiCouncilEl.title !== cTitle) uiCouncilEl.title = cTitle;
      }
    }

    if (uiMarksEl && App.world) {
      const mStr = `\uD83E\uDE99 ${App.world.civicMarks || 0}`;
      if (uiMarksEl.textContent !== mStr) uiMarksEl.textContent = mStr;
      const bd = App.world.civicMarksBreakdown || { prosperity: 0, petitions: 0, milestones: 0 };
      const pVal = bd.prosperity || 0;
      const petVal = bd.petitions || 0;
      const msVal = bd.milestones || 0;
      const mTitle = `Passive Town Prosperity: ${pVal}\nCompleted Petitions: ${petVal}\nCivic Milestones: ${msVal}`;
      if (uiMarksEl.title !== mTitle) uiMarksEl.title = mTitle;
      if (typeof document !== 'undefined' && document.getElementById) {
        const elP = document.getElementById('mb-prosperity');
        const elPet = document.getElementById('mb-petitions');
        const elMs = document.getElementById('mb-milestones');
        if (elP) elP.textContent = String(pVal);
        if (elPet) elPet.textContent = String(petVal);
        if (elMs) elMs.textContent = String(msVal);
      }
    }
    if (App.frameCounter % 20 === 0) renderPetitionCard();
    if (uiMarketWrapEl && uiMarketEl && App.world) {
      const md = App.world.marketDay;
      if (md && md.active) {
        if (!uiMarketEl._boundClick) {
          uiMarketEl._boundClick = true;
          uiMarketEl.addEventListener('click', () => {
            const mNow = App.world && App.world.marketDay;
            if (!mNow || !mNow.active) return;
            if (App.focusCameraOnTile) App.focusCameraOnTile(mNow.x >= 0 ? mNow.x : mNow.stallX, mNow.y >= 0 ? mNow.y : mNow.stallY);
            if (mNow.phase === 'open') selectPropAt(mNow.stallX, mNow.stallY, true);
          });
        }
        uiMarketWrapEl.classList.remove('hidden');
        const rem = App.world.getMarketRemainingWares ? App.world.getMarketRemainingWares() : 0;
        const mLabel = md.phase === 'open'
          ? `${md.peddlerName} (${rem})`
          : (md.phase === 'arriving' ? 'Arriving' : 'Departing');
        if (uiMarketEl.textContent !== mLabel) uiMarketEl.textContent = mLabel;
        const mTip = `Market Day • Peddler ${md.peddlerName} (${md.phase}) • ${rem} wares left • ${md.tradesCount || 0} trades • ${md.exportsSold || 0} exports`;
        if (uiMarketEl.title !== mTip) uiMarketEl.title = mTip;
      } else {
        uiMarketWrapEl.classList.add('hidden');
      }
    }
    if (civicFunPillMarksEl && App.world) {
      const pmStr = `${App.world.civicMarks || 0}`;
      if (civicFunPillMarksEl.textContent !== pmStr) civicFunPillMarksEl.textContent = pmStr;
    }
    if (App.syncPlacementToolbarUi && App.frameCounter % 20 === 0) {
      App.syncPlacementToolbarUi();
    }
    if (App.syncDecreesToolbarUi && App.frameCounter % 20 === 0) {
      App.syncDecreesToolbarUi();
    }
    if (!App.inMainMenu && Sim.UITooltips && Sim.UITooltips.evaluate && App.frameCounter % 20 === 0) {
      Sim.UITooltips.evaluate(App.world, App);
    }

    // Throttle Roster DOM updates to every 20 frames (~3-4x/sec) to preserve 120+ FPS!
    if (App.frameCounter % 20 === 0 && App.activeTab === 'roster') {
      renderRoster();
    }

    if (App.frameCounter % 12 === 0) {
      if (App.activeTab === 'stats') {
        renderWorldStats();
      } else if (App.activeTab === 'inspector' && (App.selection || App.viewMode === 'danger' || App.viewMode === 'crime')) {
        renderInspector();
      }
    }
    if (App.frameCounter % 16 === 0 && App.hoverHasTooltip && App.hoverX >= 0 && App.hoverY >= 0) {
      updateTileHoverTooltip(App.hoverX, App.hoverY, App.hoverClientX, App.hoverClientY);
    }
  }

  function createRosterRowRecord(npc) {
    const root = document.createElement('div');
    root.className = 'roster-row';
    root.dataset.rosterNpc = String(npc.id);

    const main = document.createElement('div');
    main.className = 'roster-main';

    const topLine = document.createElement('div');
    topLine.className = 'roster-top-line';

    const dot = document.createElement('span');
    dot.className = 'roster-vital-dot';
    topLine.appendChild(dot);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'roster-npc-name';
    nameSpan.textContent = npc.name;
    topLine.appendChild(nameSpan);

    const metaSpan = document.createElement('span');
    metaSpan.className = 'roster-npc-meta';
    topLine.appendChild(metaSpan);

    const clanBadge = document.createElement('span');
    clanBadge.className = 'roster-clan-pill hidden';
    topLine.appendChild(clanBadge);

    const badgeWrap = document.createElement('span');
    badgeWrap.className = 'r-alert-wrap';
    topLine.appendChild(badgeWrap);

    const midLine = document.createElement('div');
    midLine.className = 'roster-mid-line';

    const callingBadge = document.createElement('span');
    callingBadge.className = 'roster-calling-pill';
    midLine.appendChild(callingBadge);

    const traitWrap = document.createElement('span');
    traitWrap.className = 'roster-trait-dots';
    midLine.appendChild(traitWrap);

    const actionSpan = document.createElement('span');
    actionSpan.className = 'roster-action-text';
    midLine.appendChild(actionSpan);

    main.appendChild(topLine);
    main.appendChild(midLine);

    const rightBtns = document.createElement('div');
    rightBtns.className = 'roster-right-btns';

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'pin-btn';
    pinBtn.dataset.pinNpc = String(npc.id);
    pinBtn.textContent = '\uD83D\uDCCC';
    pinBtn.title = 'Pin / unpin Person of Interest on map watchlist (max 5)';
    rightBtns.appendChild(pinBtn);

    root.appendChild(main);
    root.appendChild(rightBtns);

    return {
      root,
      dot,
      nameSpan,
      metaSpan,
      clanBadge,
      badgeWrap,
      callingBadge,
      traitWrap,
      actionSpan,
      pinBtn,
      _traitSig: '',
      _alertSig: '',
      _clanSig: ''
    };
  }

  function shortenClanBadgeName(name) {
    if (!name || name === 'Unaligned') return 'Unaligned';
    return String(name).replace(/\s+(?:Clan|Pact)$/i, '');
  }

  function createCommonfolkRowRecord(npc) {
    const root = document.createElement('div');
    root.className = 'roster-row roster-row-slim';
    root.dataset.rosterNpc = String(npc.id);

    const dot = document.createElement('span');
    dot.className = 'roster-vital-dot';
    root.appendChild(dot);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'roster-npc-name';
    nameSpan.textContent = npc.name;
    root.appendChild(nameSpan);

    const lodgingPill = document.createElement('span');
    lodgingPill.className = 'r-badge hidden';
    root.appendChild(lodgingPill);

    const actionSpan = document.createElement('span');
    actionSpan.className = 'roster-action-text';
    root.appendChild(actionSpan);

    return {
      root,
      dot,
      nameSpan,
      lodgingPill,
      actionSpan,
      _lodgSig: ''
    };
  }

  function renderRoster() {
    if (!rosterListEl || !App.world) return;
    const prevScrollTop = rosterEl ? rosterEl.scrollTop : 0;

    // 1. Mark active murder suspects across open cases in O(N)
    const maxId = Math.min(_suspectScratch.length - 1, App.npcs.length + 1);
    for (let i = 0; i <= maxId; i++) _suspectScratch[i] = 0;
    if (App.world.activeCases && App.world.activeCases.length > 0) {
      for (let ci = 0; ci < App.world.activeCases.length; ci++) {
        const ac = App.world.activeCases[ci];
        if (ac.resolved) continue;
        if (ac.topSuspectId > 0 && ac.topSuspectId < _suspectScratch.length && ac.topSuspectConf >= 0.22) {
          _suspectScratch[ac.topSuspectId] = 2;
        }
        for (let ai = 0; ai < App.npcs.length; ai++) {
          const a = App.npcs[ai];
          if (!a.alive || !a.suspicion || !a.suspicion[ac.id]) continue;
          const tbl = a.suspicion[ac.id];
          for (const sidStr in tbl) {
            const sid = Number(sidStr);
            if (sid > 0 && sid < _suspectScratch.length && tbl[sidStr] >= 0.30 && _suspectScratch[sid] === 0) {
              _suspectScratch[sid] = 1;
            }
          }
        }
      }
    }

    const pinCount = App.world.pinnedIds ? App.world.pinnedIds.length : 0;
    if (rosterPinSummaryEl) {
      const pinText = `\uD83D\uDCCC ${pinCount}/${App.world.maxPinned || 5}`;
      if (rosterPinSummaryEl.textContent !== pinText) rosterPinSummaryEl.textContent = pinText;
      rosterPinSummaryEl.classList.toggle('has-pins', pinCount > 0);
    }

    const query = App.rosterSearchQuery;
    const mainMatched = [];
    const commonMatched = [];
    let aliveTotal = 0;
    let lodgedCommonCount = 0;
    const clanCounts = Object.create(null);
    let unalignedCount = 0;
    if (!App.commonfolkRowCache) App.commonfolkRowCache = Object.create(null);

    for (let i = 0; i < App.npcs.length; i++) {
      const n = App.npcs[i];
      if (!n.alive) {
        if (App.rosterRowCache[n.id]) {
          const stale = App.rosterRowCache[n.id].root;
          if (stale.parentNode === rosterListEl) rosterListEl.removeChild(stale);
          delete App.rosterRowCache[n.id];
        }
        if (App.commonfolkRowCache[n.id]) {
          const staleCf = App.commonfolkRowCache[n.id].root;
          if (rosterCommonfolkListEl && staleCf.parentNode === rosterCommonfolkListEl) {
            rosterCommonfolkListEl.removeChild(staleCf);
          }
          delete App.commonfolkRowCache[n.id];
        }
        continue;
      }
      // If a Commonfolk graduated to Main Cast (or vice versa), migrate their cached DOM row cleanly
      if (!n.isCommonfolk && App.commonfolkRowCache[n.id]) {
        const oldCf = App.commonfolkRowCache[n.id].root;
        if (rosterCommonfolkListEl && oldCf.parentNode === rosterCommonfolkListEl) {
          rosterCommonfolkListEl.removeChild(oldCf);
        }
        delete App.commonfolkRowCache[n.id];
      } else if (n.isCommonfolk && App.rosterRowCache[n.id]) {
        const oldMain = App.rosterRowCache[n.id].root;
        if (oldMain.parentNode === rosterListEl) rosterListEl.removeChild(oldMain);
        delete App.rosterRowCache[n.id];
      }
      if (!n.isOffMap) {
        aliveTotal++;
        if (n.clanId > 0) clanCounts[n.clanId] = (clanCounts[n.clanId] || 0) + 1;
        else unalignedCount++;
        if (n.isCommonfolk && n.inLodging) lodgedCommonCount++;
      }

      const stage = n.getStage();
      const role = stage === 'Child'
        ? 'Youth'
        : (n.isImprisoned ? 'Prisoner' : (n.isCondemned ? 'Condemned' : (n.isExiled ? 'Outcast' : (n.calling || 'Villager'))));
      const isSuspect = (n.id < _suspectScratch.length && _suspectScratch[n.id] > 0) ||
                        n.bloodiedTimer > 0 || n.washedBloodTimer > 0 || n.isCondemned || n.isImprisoned;

      if (n.isOffMap && App.rosterFilterMode !== 'fringe' && !query) {
        continue;
      }

      if (App.rosterFilterMode === 'dark') {
        const hasDark = Boolean(n.hasDarkTrait && n.hasDarkTrait());
        if (!hasDark && !isSuspect) continue;
      } else if (App.rosterFilterMode === 'authority') {
        const cTitle = App.world.getCouncilTitle ? App.world.getCouncilTitle(n.id) : '';
        if (!cTitle && role !== 'Hearth Priest' && role !== 'Watchman' && role !== 'Healer' && role !== 'Gravetender' && n.geniusRole !== 'Sleuth') continue;
      } else if (App.rosterFilterMode === 'fringe') {
        if (!n.isExiled && !n.isImprisoned && stage !== 'Child' && role !== 'Drifter') continue;
      }

      const fInfoFilter = n.getFactionInfo ? n.getFactionInfo(App.world) : { name: 'Unaligned', clanId: n.clanId || 0 };
      if (App.rosterClanFilter > 0 && n.clanId !== App.rosterClanFilter) continue;
      if (App.rosterClanFilter === -1 && n.clanId > 0) continue;

      if (query && n.name.toLowerCase().indexOf(query) === -1 &&
          fInfoFilter.name.toLowerCase().indexOf(query) === -1) {
        continue;
      }
      if (n.isCommonfolk) commonMatched.push(n);
      else mainMatched.push(n);
    }

    if (App.rosterClanFilter > 0 && !(clanCounts[App.rosterClanFilter] > 0)) {
      App.rosterClanFilter = 0;
    }

    if (rosterClanBarEl) {
      const activeClans = [];
      if (App.world.clans && App.world.clans.length > 0) {
        for (let ci = 0; ci < App.world.clans.length; ci++) {
          const cl = App.world.clans[ci];
          const cnt = clanCounts[cl.id] || 0;
          if (cnt > 0) activeClans.push({ cl, cnt });
        }
      }
      const barSig = `${App.rosterClanFilter}|${unalignedCount}|` +
        activeClans.map((x) => `${x.cl.id}:${x.cl.name}:${x.cl.color}:${x.cnt}`).join(',');
      if (App._rosterClanBarSig !== barSig) {
        App._rosterClanBarSig = barSig;
        const barParts = [`<span class="roster-clan-label">Clans: ${activeClans.length}</span>`];
        for (let ai = 0; ai < activeClans.length; ai++) {
          const { cl, cnt } = activeClans[ai];
          const isAct = App.rosterClanFilter === cl.id;
          barParts.push(
            `<button type="button" class="roster-clan-chip${isAct ? ' active' : ''}" data-roster-clan="${cl.id}" style="color:${cl.color};border-color:${isAct ? cl.color : '#283346'}" title="Filter roster by ${escapeLogHtml(cl.name)}">` +
              `<span class="r-clan-dot" style="background:${cl.color}"></span>` +
              `<span>${escapeLogHtml(shortenClanBadgeName(cl.name))} (${cnt})</span>` +
            `</button>`
          );
        }
        if (unalignedCount > 0) {
          const isUn = App.rosterClanFilter === -1;
          barParts.push(
            `<button type="button" class="roster-clan-chip roster-clan-chip-muted${isUn ? ' active' : ''}" data-roster-clan="-1" title="Filter roster to Unaligned villagers">` +
              `<span>Unaligned (${unalignedCount})</span>` +
            `</button>`
          );
        }
        rosterClanBarEl.innerHTML = barParts.join('');
      }
    }

    if (rosterCountEl) rosterCountEl.textContent = String(aliveTotal);

    // Stable sort: Pinned first (in pin order), then alphabetical by name
    mainMatched.sort((a, b) => {
      const pa = App.world.isPinned(a.id) ? 1 : 0;
      const pb = App.world.isPinned(b.id) ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return a.name.localeCompare(b.name);
    });
    commonMatched.sort((a, b) => a.name.localeCompare(b.name));

    // Hide any cached Main Cast rows currently filtered out
    const visibleMainSet = Object.create(null);
    for (let i = 0; i < mainMatched.length; i++) visibleMainSet[mainMatched[i].id] = 1;
    for (const idStr in App.rosterRowCache) {
      if (!visibleMainSet[idStr]) {
        const node = App.rosterRowCache[idStr].root;
        if (node.parentNode === rosterListEl) rosterListEl.removeChild(node);
      }
    }

    if (mainMatched.length === 0) {
      if (!App.rosterEmptyEl) {
        App.rosterEmptyEl = document.createElement('div');
        App.rosterEmptyEl.className = 'roster-empty';
      }
      App.rosterEmptyEl.textContent = aliveTotal === 0
        ? 'No living villagers remain in the valley.'
        : 'No main cast villagers match the active filter.';
      if (App.rosterEmptyEl.parentNode !== rosterListEl) rosterListEl.appendChild(App.rosterEmptyEl);
    } else if (App.rosterEmptyEl && App.rosterEmptyEl.parentNode === rosterListEl) {
      rosterListEl.removeChild(App.rosterEmptyEl);
    }

    for (let i = 0; i < mainMatched.length; i++) {
      const n = mainMatched[i];
      let rec = App.rosterRowCache[n.id];
      if (!rec) {
        rec = createRosterRowRecord(n);
        App.rosterRowCache[n.id] = rec;
      }

      const stage = n.getStage();
      const role = stage === 'Child'
        ? 'Youth'
        : (n.isImprisoned ? 'Prisoner' : (n.isCondemned ? 'Condemned' : (n.isExiled ? 'Outcast' : (n.calling || 'Villager'))));
      const isSelected = n.id === App.selectedNpcId;
      const isPinned = App.world.isPinned(n.id);

      rec.root.classList.toggle('is-selected', isSelected);

      // Vital/mood dot color
      const maxH = n.maxHp || 100;
      let dotColor = '#10b981';
      if (n.hp < maxH * 0.40 || n.mood === 'Desperate' || n.hunger < 20 || n.warmth < 20) dotColor = '#ef4444';
      else if (n.mood === 'Anxious' || n.hunger < 42 || n.warmth < 40) dotColor = '#f97316';
      else if (n.mood === 'Grieving') dotColor = '#60a5fa';
      else if (n.mood === 'Proud') dotColor = '#fbbf24';
      rec.dot.style.background = dotColor;
      rec.dot.title = `${n.mood || 'Content'} • HP ${Math.ceil(n.hp)}/${maxH} • Hunger ${Math.round(n.hunger)} • Warmth ${Math.round(n.warmth)} • Psyche ${Math.round(n.psyche !== undefined ? n.psyche : 80)}`;

      const stageShort = stage === 'Elder' ? 'Eld' : (stage === 'Child' ? 'Youth' : 'Ad');
      const metaText = `\u2022 G${n.gen} ${stageShort}`;
      if (rec.metaSpan.textContent !== metaText) rec.metaSpan.textContent = metaText;

      const fInfo = n.getFactionInfo ? n.getFactionInfo(App.world) : { name: 'Unaligned', color: '#94a3b8', clanId: 0 };
      const clanSig = `${fInfo.clanId}:${fInfo.name}:${fInfo.color}`;
      if (rec._clanSig !== clanSig) {
        rec._clanSig = clanSig;
        if (fInfo.clanId > 0) {
          rec.clanBadge.classList.remove('hidden');
          rec.clanBadge.style.borderColor = fInfo.color;
          rec.clanBadge.style.color = fInfo.color;
          rec.clanBadge.title = `Clan: ${fInfo.name}`;
          rec.clanBadge.innerHTML = `<span class="r-clan-dot" style="background:${fInfo.color}"></span><span>${escapeLogHtml(shortenClanBadgeName(fInfo.name))}</span>`;
        } else {
          rec.clanBadge.classList.add('hidden');
          rec.clanBadge.style.borderColor = '';
          rec.clanBadge.style.color = '';
          rec.clanBadge.title = 'Clan: Unaligned';
          if (rec.clanBadge.innerHTML) rec.clanBadge.innerHTML = '';
        }
      }

      // Alert & Council Office badges ([REEVE], [WARDEN], [STEWARD], Cultivator, Bloodied!, Condemned!, Gaol Inmate, Suspect, Repeat Thief, Exile / Outlands)
      const councilTitle = App.world.getCouncilTitle ? App.world.getCouncilTitle(n.id) : '';
      const isPrimeSuspect = n.id < _suspectScratch.length && _suspectScratch[n.id] === 2;
      const theftMarks = n.witnessedThefts || 0;
      const gRole = n.geniusRole || '';
      const alertSig = `${councilTitle}:${gRole}:${n.isSpecialGuest ? 1 : 0}:${n.inLodging ? n.lodgingFloor : ''}:${n.bloodiedTimer > 0 ? 1 : 0}${n.isCondemned ? 1 : 0}${n.isImprisoned ? 1 : 0}${isPrimeSuspect ? 1 : 0}${n.isExiled ? 1 : 0}${n.isOffMap ? 1 : 0}:${theftMarks}`;
      if (rec._alertSig !== alertSig) {
        rec._alertSig = alertSig;
        const parts = [];
        if (n.isSpecialGuest) {
          const gDef = (Sim.SPECIAL_GUEST_MAP && n.specialGuestId) ? Sim.SPECIAL_GUEST_MAP[n.specialGuestId] : null;
          const gTitle = gDef && gDef.signatureAbility
            ? `Special Guest: ${gDef.name} — ${gDef.signatureAbility.name}`
            : 'Special Guest';
          parts.push(`<span class="r-badge r-badge-guest" title="${escapeLogHtml(gTitle)}">\u2605</span>`);
        }
        if (n.inLodging) parts.push(`<span class="r-badge" style="background:#451a03;color:#fde68a;border:1px solid #b45309;">${n.lodgingFloor === 'upper' ? 'Loft' : 'Bunks'}</span>`);
        if (gRole) {
          const isCorrG = Boolean(n.isBornCorruptGenius && n.isBornCorruptGenius());
          const gTipMap = {
            Sleuth: isCorrG ? 'Corrupt Fixer / Blackmailer' : 'Forensic Profiler',
            Blacksmith: isCorrG ? 'Corrupt Arms Dealer' : 'Master Metallurgist',
            Cultivator: isCorrG ? 'Dynasty Hoarder / Corrupt' : 'Master Agronomist',
            Alchemist: isCorrG ? 'Corrupt Toxicologist' : 'Civic Apothecary'
          };
          const gTip = gTipMap[gRole] || gRole;
          parts.push(`<span class="r-badge r-badge-genius" title="${escapeLogHtml(`\u2726 ${gRole}: ${gTip}`)}">\u2726 ${escapeLogHtml(gRole)}</span>`);
        }
        if (councilTitle === 'Reeve') parts.push('<span class="r-badge r-badge-reeve">[MAYOR]</span>');
        else if (councilTitle === 'Warden') parts.push('<span class="r-badge r-badge-warden">[SHERIFF]</span>');
        else if (councilTitle === 'Steward') parts.push('<span class="r-badge r-badge-steward">[TREASURER]</span>');
        if (n.bloodiedTimer > 0) parts.push('<span class="r-badge r-badge-blood">Bloodied!</span>');
        if (n.isImprisoned) parts.push('<span class="r-badge r-badge-suspect">Jail</span>');
        else if (n.isCondemned) parts.push('<span class="r-badge r-badge-condemned">Condemned</span>');
        else if (isPrimeSuspect) parts.push('<span class="r-badge r-badge-suspect">Suspect</span>');
        if (theftMarks > 0 && !n.isExiled && !n.isImprisoned) parts.push(`<span class="r-badge r-badge-suspect">Thief ${theftMarks}/3</span>`);
        if (n.isOffMap) parts.push('<span class="r-badge r-badge-exile">Outlands</span>');
        else if (n.isExiled) parts.push('<span class="r-badge r-badge-exile">Exile</span>');
        rec.badgeWrap.innerHTML = parts.join('');
      }

      const cDef = (Sim.CALLINGS && Sim.CALLINGS[role]) || { color: '#94a3b8' };
      const roleLabel = (Sim.getCallingDisplayName && Sim.CALLINGS && Sim.CALLINGS[role]) ? Sim.getCallingDisplayName(role) : role;
      const roleDisp = (cDef.isGeniusCalling || (n.geniusRole && role === n.geniusRole)) ? `\u2726 ${roleLabel}` : roleLabel;
      if (rec.callingBadge.textContent !== roleDisp) {
        rec.callingBadge.textContent = roleDisp;
        rec.callingBadge.style.color = cDef.color;
      }

      // Trait domain dots + tooltip
      const tSig = n.traits ? n.traits.join(',') : '';
      if (rec._traitSig !== tSig) {
        rec._traitSig = tSig;
        const dots = [];
        const names = [];
        if (n.traits) {
          for (let ti = 0; ti < n.traits.length; ti++) {
            const td = Sim.TRAITS && Sim.TRAITS[n.traits[ti]];
            if (!td) continue;
            names.push(td.name);
            dots.push(`<span class="t-dot t-dot-${td.category}"></span>`);
          }
        }
        rec.traitWrap.innerHTML = dots.join('');
        rec.traitWrap.title = names.length > 0 ? `Traits: ${names.join(', ')}` : 'No traits';
      }

      const actStr = n.action || 'Idle';
      if (rec.actionSpan.textContent !== actStr) {
        rec.actionSpan.textContent = actStr;
        rec.actionSpan.title = actStr;
      }

      rec.pinBtn.classList.toggle('is-pinned', isPinned);
      if (isPinned) {
        const slot = App.world.getPinColorSlot(n.id);
        rec.pinBtn.style.borderColor = PIN_PALETTE[slot % PIN_PALETTE.length];
      } else {
        rec.pinBtn.style.borderColor = '';
      }

      if (rosterListEl.children[i] !== rec.root) {
        rosterListEl.insertBefore(rec.root, rosterListEl.children[i] || null);
      }
    }

    // Segregated default-collapsed Commonfolk drawer underneath Main Cast
    if (rosterCommonfolkDrawerEl) {
      const hasCf = commonMatched.length > 0;
      rosterCommonfolkDrawerEl.classList.toggle('hidden', !hasCf);
      if (rosterCommonfolkCountEl) rosterCommonfolkCountEl.textContent = String(commonMatched.length);
      if (rosterCommonfolkToggleEl) rosterCommonfolkToggleEl.setAttribute('aria-expanded', App.commonfolkDrawerOpen ? 'true' : 'false');
      if (rosterCommonfolkChevronEl) rosterCommonfolkChevronEl.innerHTML = App.commonfolkDrawerOpen ? '&#9662;' : '&#9656;';
      if (rosterCommonfolkHintEl) {
        rosterCommonfolkHintEl.textContent = App.commonfolkDrawerOpen
          ? 'Hide'
          : (lodgedCommonCount > 0 ? `${lodgedCommonCount} lodged` : 'Collapsed');
      }
      if (rosterCommonfolkListEl) {
        rosterCommonfolkListEl.classList.toggle('hidden', !hasCf || !App.commonfolkDrawerOpen);
        const visibleCfSet = Object.create(null);
        for (let i = 0; i < commonMatched.length; i++) visibleCfSet[commonMatched[i].id] = 1;
        for (const idStr in App.commonfolkRowCache) {
          if (!visibleCfSet[idStr]) {
            const node = App.commonfolkRowCache[idStr].root;
            if (node.parentNode === rosterCommonfolkListEl) rosterCommonfolkListEl.removeChild(node);
          }
        }
        if (hasCf && App.commonfolkDrawerOpen) {
          for (let i = 0; i < commonMatched.length; i++) {
            const n = commonMatched[i];
            let rec = App.commonfolkRowCache[n.id];
            if (!rec) {
              rec = createCommonfolkRowRecord(n);
              App.commonfolkRowCache[n.id] = rec;
            }
            rec.root.classList.toggle('is-selected', n.id === App.selectedNpcId);
            const maxH = n.maxHp || 100;
            let dotColor = '#10b981';
            if (n.hp < maxH * 0.40 || n.hunger < 20 || n.warmth < 20) dotColor = '#ef4444';
            else if (n.hunger < 42 || n.warmth < 40) dotColor = '#f97316';
            rec.dot.style.background = dotColor;
            if (rec.nameSpan.textContent !== n.name) rec.nameSpan.textContent = n.name;
            const lodgSig = n.inLodging ? (n.lodgingFloor === 'upper' ? 'Loft' : 'Bunks') : '';
            if (rec._lodgSig !== lodgSig) {
              rec._lodgSig = lodgSig;
              if (lodgSig) {
                rec.lodgingPill.textContent = lodgSig;
                rec.lodgingPill.className = 'r-badge';
                rec.lodgingPill.style.background = '#451a03';
                rec.lodgingPill.style.color = '#fde68a';
                rec.lodgingPill.style.border = '1px solid #b45309';
              } else {
                rec.lodgingPill.textContent = '';
                rec.lodgingPill.className = 'r-badge hidden';
              }
            }
            const actStr = n.action || 'Idle';
            if (rec.actionSpan.textContent !== actStr) {
              rec.actionSpan.textContent = actStr;
              rec.actionSpan.title = actStr;
            }
            if (rosterCommonfolkListEl.children[i] !== rec.root) {
              rosterCommonfolkListEl.insertBefore(rec.root, rosterCommonfolkListEl.children[i] || null);
            }
          }
        }
      }
    }
    if (rosterEl && prevScrollTop > 0 && rosterEl.scrollTop !== prevScrollTop) {
      const maxScroll = Math.max(0, (rosterEl.scrollHeight || 0) - (rosterEl.clientHeight || 0));
      rosterEl.scrollTop = Math.min(prevScrollTop, maxScroll);
    }
  }

  function renderWorldStats() {
    if (!statsEl || !App.world || !App.world.stats) return;
    const s = App.world.stats;
    const d = s.deaths;

    let alivePop = 0;
    let sumFun = 0;
    let housedPop = 0;
    let sleepingPop = 0;
    let adultCount = 0;
    let knowFire = 0;
    let knowSpoil = 0;
    let knowStone = 0;
    let darkCatalystsAlive = 0;
    let bloodthirstyAlive = 0;
    const callingCounts = {
      'Hearth Priest': 0,
      'Watchman': 0,
      'Healer': 0,
      'Mason': 0,
      'Foreman': 0,
      'Provisioner': 0,
      'Grove Tender': 0,
      'Hunter': 0,
      'Tavernkeep': 0,
      'Entertainer': 0,
      'Gravetender': 0,
      'Sleuth': 0,
      'Cultivator': 0,
      'Blacksmith': 0,
      'Alchemist': 0,
      'Drifter': 0,
      'Villager': 0
    };
    const moodCounts = {
      Content: 0,
      Proud: 0,
      Lonely: 0,
      Crowded: 0,
      Anxious: 0,
      Grieving: 0,
      Desperate: 0
    };

    for (let i = 0; i < App.npcs.length; i++) {
      const n = App.npcs[i];
      if (!n.alive || n.isOffMap) continue;
      alivePop++;
      sumFun += (typeof n.fun === 'number' ? n.fun : 65);
      if (n.homeRoomId > 0) housedPop++;
      if (n.isSleeping) sleepingPop++;
      if (n.hasDarkTrait && n.hasDarkTrait()) darkCatalystsAlive++;
      if (n.hasTrait && n.hasTrait('bloodthirsty')) bloodthirstyAlive++;
      const m = n.mood || 'Content';
      if (moodCounts[m] !== undefined) moodCounts[m]++;
      else moodCounts.Content++;

      if (n.getStage() !== 'Child') {
        adultCount++;
        const cKey = n.calling || 'Villager';
        if (callingCounts[cKey] !== undefined) callingCounts[cKey]++;
        else callingCounts.Villager++;
        if (n.memory.fireFear >= 0.35) knowFire++;
        if (n.memory.spoilAwareness >= 0.35) knowSpoil++;
        if (n.wantsStone()) knowStone++;
      }
    }

    const pct = (num, den) => den > 0 ? `${Math.round((num / den) * 100)}%` : '0%';
    const avgLife = s.totalDeaths > 0 ? `${(s.sumDeathAge / s.totalDeaths).toFixed(1)}d` : '—';

    // Daily hunger burn per NPC: 0.039 * (24 * 35) = 32.8 hunger/day (~0.96 raw berries/day across 840-tick day!)
    const dailyBerryNeed = alivePop * (0.039 * 24 * cfg.TICKS_PER_HOUR / 34);
    const seasonRate = App.world.season === 'Winter' ? 0 : (App.world.season === 'Spring' ? 0.0053 : (App.world.season === 'Summer' ? 0.0043 : 0.0032));
    const estBushDailyYield = s.bushCount * (seasonRate * 24 * cfg.TICKS_PER_HOUR * 0.68);
    const ecoColor = estBushDailyYield >= dailyBerryNeed ? '#10b981' : (App.world.season === 'Winter' ? '#38bdf8' : '#f59e0b');

    const buildSectorLeadsStripHtml = () => {
      const fMgr = App.world.getSectorManagerNpc ? App.world.getSectorManagerNpc('industry', App.npcs) : null;
      const qMgr = App.world.getSectorManagerNpc ? App.world.getSectorManagerNpc('food', App.npcs) : null;
      const wcMgr = App.world.getSectorManagerNpc ? App.world.getSectorManagerNpc('security', App.npcs) : null;
      const rlMgr = App.world.getSectorManagerNpc ? App.world.getSectorManagerNpc('culture', App.npcs) : null;
      const slot = (label, npcObj, sectorTip) => `<span data-tip="${escapeLogHtml(sectorTip)}">${label}</span>: ${npcObj ? formatNpcLink(npcObj) : '<span class="npc-dead-ref">Vacant</span>'}`;
      return `<div class="meta-box sector-leads-strip" style="grid-column: span 2;">` +
        `${slot('<b>[FOREMAN]</b>', fMgr, 'Foreman (Industry Lead)\nDirects quarrying, timber, mining, and civic construction.')} &bull; ` +
        `${slot('<b>[QUARTERMASTER]</b>', qMgr, 'Quartermaster (Food Lead)\nOversees farming, curing, storage, and winter rations.')} &bull; ` +
        `${slot('<b>[WATCH CAPT]</b>', wcMgr, 'Watch Captain (Security Lead)\nCoordinates Watch patrols, crime response, and jail security.')} &bull; ` +
        `${slot('<b>[RINGLEADER]</b>', rlMgr, 'Ringleader (Culture Lead)\nDirects Entertainers, festivals, Arena bouts, and Mead Hall morale.')}` +
      `</div>`;
    };
    const sectorLeadsStripHtml = buildSectorLeadsStripHtml();

    const cn = App.world.council;
    let councilSectionHtml = '';
    if (cn && cn.formed) {
      const rNpc = App.world.getCouncilOfficial ? App.world.getCouncilOfficial('reeve', App.npcs) : null;
      const wNpc = App.world.getCouncilOfficial ? App.world.getCouncilOfficial('warden', App.npcs) : null;
      const stNpc = App.world.getCouncilOfficial ? App.world.getCouncilOfficial('steward', App.npcs) : null;
      const regColor = cn.regime === 'Iron Law'
        ? '#f87171'
        : (cn.regime === 'Self-Serving' ? '#fbbf24' : (cn.regime === 'Merciful Order' ? '#34d399' : '#60a5fa'));
      councilSectionHtml = `
      <div class="stats-section">
        <div class="stats-title">Illmanor Council (Term ${cn.termNumber} • Next Election: D${cn.nextElectionDay})</div>
        <div class="meta-grid" style="margin-top:4px;">
          <div class="meta-box decree-text" style="grid-column: span 2; border-left: 2px solid ${regColor};" data-tip="Active Regime Decree&#10;${escapeLogHtml(cn.decree)}&#10;Regime: ${escapeLogHtml(cn.regime || 'Civic Order')}">Regime Decree: <b style="color:${regColor}">${escapeLogHtml(cn.decree)}</b></div>
          <div class="meta-box">[MAYOR]: ${rNpc ? formatNpcLink(rNpc) : '<span class="npc-dead-ref">Vacant</span>'}</div>
          <div class="meta-box">[SHERIFF]: ${wNpc ? formatNpcLink(wNpc) : '<span class="npc-dead-ref">Vacant</span>'}</div>
          <div class="meta-box">[TREASURER]: ${stNpc ? formatNpcLink(stNpc) : '<span class="npc-dead-ref">Vacant</span>'}</div>
          <div class="meta-box">Lobbying / Bribes: <b>${s.councilLobbyActs || 0}</b> / <b style="color:#fbbf24">${s.councilBribes || 0}</b></div>
          ${sectorLeadsStripHtml}
          ${(s.councilPardons || s.councilTithes || s.tyrantOverthrows) ? `<div class="meta-box" style="grid-column: span 2;">Pardons: <b style="color:#fbbf24">${s.councilPardons || 0}</b> • Tithes: <b>${s.councilTithes || 0}</b> • Overthrows: <b style="color:#f87171">${s.tyrantOverthrows || 0}</b></div>` : ''}
        </div>
      </div>`;
    } else {
      councilSectionHtml = `
      <div class="stats-section">
        <div class="stats-title">Illmanor Council (Unseated)</div>
        <div class="meta-grid" style="margin-top:4px;">
          <div class="meta-box" style="grid-column: span 2; color:#94a3b8;">Hearth Elections convene on Day ${cfg.COUNCIL_MIN_DAY || 6}+ once ${cfg.COUNCIL_MIN_ADULTS || 7}+ free Adults are alive (currently ${adultCount}).</div>
          ${sectorLeadsStripHtml}
        </div>
      </div>`;
    }

    const activeCaseHtml = (App.world.activeCases && App.world.activeCases.length > 0)
      ? App.world.activeCases.map(c => {
          const suspStr = c.topSuspectName
            ? `<b style="color:#fdba74">${c.topSuspectName} (${Math.round(c.topSuspectConf * 100)}%)</b>`
            : '<span style="color:#94a3b8">Gathering clues...</span>';
          const tagLabel = c.crimeType === 'arson' ? 'arson' : c.woundType;
          return `<div class="meta-box" style="grid-column: span 2; border-left: 2px solid #ef4444;">Investigating: <b style="color:#fca5a5">${c.victimName}</b> (${tagLabel}) — Top Suspect: ${suspStr}</div>`;
        }).join('')
      : '<div class="meta-box" style="grid-column: span 2; color:#64748b;">No active crime investigations</div>';

    const topBubbles = Object.entries(s.bubbleCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const bubbleHtml = topBubbles.length > 0
      ? topBubbles.map(([txt, count]) => `
          <div class="bubble-row">
            <span class="bubble-text" title="${txt}">"${txt}"</span>
            <span class="bubble-count">${count}x</span>
          </div>`).join('')
      : '<div style="font-size:11px; color:#64748b;">Waiting for thoughts & dialogue...</div>';

    const callingsParts = [];
    if (callingCounts['Hearth Priest'] > 0) callingsParts.push(`<b style="color:#fde68a">${callingCounts['Hearth Priest']}</b> Chaplain${callingCounts['Hearth Priest'] > 1 ? 's' : ''}`);
    if (callingCounts['Watchman'] > 0) callingsParts.push(`<b style="color:#93c5fd">${callingCounts['Watchman']}</b> Guard${callingCounts['Watchman'] > 1 ? 's' : ''}`);
    if (callingCounts['Healer'] > 0) callingsParts.push(`<b style="color:#6ee7b7">${callingCounts['Healer']}</b> Healer${callingCounts['Healer'] > 1 ? 's' : ''}`);
    if (callingCounts['Mason'] > 0) callingsParts.push(`<b style="color:#cbd5e1">${callingCounts['Mason']}</b> Mason${callingCounts['Mason'] > 1 ? 's' : ''}`);
    if (callingCounts['Foreman'] > 0) callingsParts.push(`<b style="color:#fde68a">${callingCounts['Foreman']}</b> Foreman`);
    if (callingCounts['Provisioner'] > 0) callingsParts.push(`<b style="color:#fdba74">${callingCounts['Provisioner']}</b> Provisioner${callingCounts['Provisioner'] > 1 ? 's' : ''}`);
    if (callingCounts['Grove Tender'] > 0) callingsParts.push(`<b style="color:#86efac">${callingCounts['Grove Tender']}</b> Grove`);
    if (callingCounts['Hunter'] > 0) callingsParts.push(`<b style="color:#ea580c">${callingCounts['Hunter']}</b> Hunter${callingCounts['Hunter'] > 1 ? 's' : ''}`);
    if (callingCounts['Gravetender'] > 0) callingsParts.push(`<b style="color:#a78bfa">${callingCounts['Gravetender']}</b> Undertaker${callingCounts['Gravetender'] > 1 ? 's' : ''}`);
    if (callingCounts['Tavernkeep'] > 0) callingsParts.push(`<b style="color:#f59e0b">${callingCounts['Tavernkeep']}</b> Bartender${callingCounts['Tavernkeep'] > 1 ? 's' : ''}`);
    if (callingCounts['Entertainer'] > 0) callingsParts.push(`<b style="color:#f472b6">${callingCounts['Entertainer']}</b> Entertainer${callingCounts['Entertainer'] > 1 ? 's' : ''}`);
    if (callingCounts['Sleuth'] > 0) callingsParts.push(`<b style="color:#38bdf8">${callingCounts['Sleuth']}</b> \u2726 Sleuth`);
    if (callingCounts['Cultivator'] > 0) callingsParts.push(`<b style="color:#10b981">${callingCounts['Cultivator']}</b> \u2726 Cultivator${callingCounts['Cultivator'] > 1 ? 's' : ''}`);
    if (callingCounts['Blacksmith'] > 0) callingsParts.push(`<b style="color:#f59e0b">${callingCounts['Blacksmith']}</b> \u2726 Blacksmith`);
    if (callingCounts['Alchemist'] > 0) callingsParts.push(`<b style="color:#14b8a6">${callingCounts['Alchemist']}</b> \u2726 Alchemist`);
    if (callingCounts['Drifter'] > 0) callingsParts.push(`<b style="color:#fda4af">${callingCounts['Drifter']}</b> Drifter${callingCounts['Drifter'] > 1 ? 's' : ''}`);
    if (callingCounts['Villager'] > 0) callingsParts.push(`<b style="color:#94a3b8">${callingCounts['Villager']}</b> Villager${callingCounts['Villager'] > 1 ? 's' : ''}`);
    const callingsSummaryHtml = callingsParts.length > 0 ? callingsParts.join(' • ') : '<span style="color:#64748b">No adults alive</span>';

    const activeSynd = (App.world && App.world.getActiveSocietyByType) ? App.world.getActiveSocietyByType('syndicate') : null;
    const activeCult = (App.world && App.world.getActiveSocietyByType) ? App.world.getActiveSocietyByType('cult') : null;
    const socParts = [];
    if (activeSynd) socParts.push(`<b style="color:#f59e0b">${escapeLogHtml(activeSynd.name)}</b> (${activeSynd.memberIds.length}, Ext:${activeSynd.extortions || 0})`);
    if (activeCult) socParts.push(`<b style="color:#c084fc">${escapeLogHtml(activeCult.name)}</b> (${activeCult.memberIds.length}, Vig:${activeCult.ritualCount || 0})`);
    const societiesSummaryHtml = socParts.length > 0 ? socParts.join(' • ') : '<span style="color:#64748b">None active</span>';

    const avgFun = alivePop > 0 ? Math.round(sumFun / alivePop) : 65;
    const marksVal = App.world.civicMarks || 0;
    const mapArchetypeLabel = escapeLogHtml(Sim.getMapArchetypeLabel ? Sim.getMapArchetypeLabel(App.world.mapArchetype) : 'Classic River Valley');
    const councilPulseHtml = (cn && cn.formed)
      ? `<b style="color:${cn.regime === 'Iron Law' ? '#f87171' : (cn.regime === 'Self-Serving' ? '#fbbf24' : (cn.regime === 'Merciful Order' ? '#34d399' : '#60a5fa'))}">Term ${cn.termNumber} • ${escapeLogHtml(cn.regime)}</b> <span style="color:#94a3b8">(D${cn.nextElectionDay})</span>`
      : `<span style="color:#94a3b8">Unseated (D${cfg.COUNCIL_MIN_DAY || 6}+)</span>`;

    const activeStatsTab = (worldStatsTab === 'economy' || worldStatsTab === 'town' || worldStatsTab === 'law') ? worldStatsTab : 'civic';
    let statsTabBodyHtml = '';
    if (activeStatsTab === 'economy') {
      statsTabBodyHtml = `
        <div class="world-stats-pane">
          <div class="stats-section">
            <div class="stats-title">Ecosystem &amp; Carrying Capacity</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box">Bushes: <b>${s.bushCount}</b> <span style="color:#ec4899">(${s.ripeBerries} ripe)</span></div>
              <div class="meta-box">Trees: <b style="color:#86efac">${s.treeCount || 0}</b>${s.saplingsPlanted > 0 ? ` <span style="color:#4ade80">(+${s.saplingsPlanted})</span>` : ''}</div>
              <div class="meta-box">Need vs Yield: <b style="color:${ecoColor}">${dailyBerryNeed.toFixed(1)} / ${estBushDailyYield.toFixed(1)} d</b></div>
              <div class="meta-box">Stored: <b>${s.storedBerries} Raw, ${s.storedRations} Dry${(s.storedGrain || s.storedSmokedMeat) ? `, ${s.storedGrain || 0}Gr, ${s.storedSmokedMeat || 0}Mt` : ''}</b></div>
              <div class="meta-box" style="grid-column: span 2;">Cured / Rot: <b style="color:#fbbf24">${s.lifetimeCured}</b> / <b style="color:#a855f7">${s.lifetimeRotted}</b> • Leather: <b style="color:#d6b88d">${s.storedLeather || 0}</b> • Depots: <b style="color:#cbd5e1">${s.storedWood || 0}W / ${s.storedStone || 0}S</b></div>
            </div>
          </div>

          <div class="stats-section">
            <div class="stats-title">Food &amp; Harvest</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box" style="grid-column: span 2;">Wild Game: <b style="color:#86efac">${s.wildGame || 0} Roaming</b> • Hunts: <b style="color:#fdba74">${s.hunts || 0}</b> • Smoked Meat: <b style="color:#fde68a">${s.storedSmokedMeat || 0}</b>${(s.storedRawMeat || s.storedRawHide) ? ` <span style="color:#94a3b8">(${s.storedRawMeat || 0}Rm/${s.storedRawHide || 0}Hd curing)</span>` : ''}${s.poachings > 0 ? ` • Poached: <b style="color:#f87171">${s.poachings}</b>` : ''}</div>
              <div class="meta-box" style="grid-column: span 2;">Fishing: <b style="color:#7dd3fc">${s.fishShoals || 0} Shoals</b> • Catches: <b style="color:#38bdf8">${s.fishCatches || 0}</b> • Smoked Fish: <b style="color:#fde68a">${s.storedSmokedFish || 0}</b>${s.storedRawFish > 0 ? ` <span style="color:#94a3b8">(${s.storedRawFish}Rf curing)</span>` : ''} • Piers/Traps: <b>${s.fishingDocks || 0}/${s.fishTraps || 0}</b>${s.fishTrapRaids > 0 ? ` • Raided: <b style="color:#f87171">${s.fishTrapRaids}</b>` : ''}</div>
            </div>
          </div>

          <div class="stats-section" style="margin-bottom:0;">
            <div class="stats-title">Crafts &amp; Science</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box" style="grid-column: span 2;">Metallurgy: <b style="color:#f59e0b">${s.storedOre || 0} Ore</b> • <b style="color:#e2e8f0">${s.storedIngots || 0} Ingot</b> • <b style="color:#94a3b8">${s.storedHardwood || 0} Hw / ${s.storedAshlar || 0} Ash</b> • Arms: <b>${s.ironArmsCrafted || 0}</b></div>
              <div class="meta-box" style="grid-column: span 2;">Alchemy: <b style="color:#5eead4">${s.storedHerbs || 0} Herbs</b> (${s.herbPatches || 0} patches) • <b style="color:#4ade80">${s.storedPoultices || 0} Poultice</b> • <b style="color:#38bdf8">${s.storedFrostTonics || 0} Tonic</b> • <b style="color:#c084fc">${s.storedCalmingDraughts || 0} Draught</b> • Distilled: <b>${s.remediesDistilled || 0}</b></div>
              <div class="meta-box" style="grid-column: span 2; border-left: 2px solid #10b981;">\u2726 Ingenuity: <b>${s.eurekaAwakenings || 0}</b> Awaken • Plots: <b style="color:#facc15">${s.cropPlots || 0}</b> • Paddocks: <b style="color:#86efac">${s.paddocks || 0}</b> • Ledgers: <b>${s.seedLedgers || 0}</b></div>
              <div class="meta-box" style="grid-column: span 2;">Lost Knowledge: <b style="color:#fb923c">${s.knowledgeLost || 0}</b> • Psyche Snaps: <b style="color:#e879f9">${s.psycheSnaps || 0}</b></div>
            </div>
          </div>
        </div>`;
    } else if (activeStatsTab === 'town') {
      statsTabBodyHtml = `
        <div class="world-stats-pane">
          <div class="stats-section">
            <div class="stats-title">Homesteads &amp; Estates (${adultCount} Adults)</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box" style="grid-column: span 2;">Estates: <b style="color:#fbbf24">${s.enclosedHomes || 0}</b> <span style="color:#94a3b8">(${s.totalRooms || s.enclosedHomes || 0} rms • Multi-Rm: <b style="color:#38bdf8">${s.multiRoomEstates || 0}</b> • Stone Manors: <b style="color:#fde68a">${s.stoneManors || 0}</b>)</span></div>
              <div class="meta-box">Housed / Beds: <b>${housedPop}/${alivePop}</b> <span style="color:#fbbf24">(${s.bedsBuilt || 0} beds)</span></div>
              <div class="meta-box">Turf Feuds: <b style="color:#f43f5e">${s.turfFeuds || 0}</b></div>
            </div>
          </div>

          <div class="stats-section">
            <div class="stats-title">Infrastructure &amp; Safety</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box" style="grid-column: span 2;">Night Lamps: <b style="color:#fde047">${s.porchLanterns || 0} Porch</b> • <b style="color:#fb923c">${s.streetLamps || 0} Street/Bridge</b> <span style="color:#94a3b8">(${s.litLamps || 0} lit${s.snuffedLamps > 0 ? ` • ${s.snuffedLamps} snuffed` : ''})</span></div>
              <div class="meta-box" style="grid-column: span 2;">Trade Roads: <b style="color:#cbd5e1">${s.cobbleRoads || 0} Cobble</b> • <b style="color:#d6b88d">${s.dirtPaths || 0} Dirt Paths</b></div>
              <div class="meta-box">Fire Safety: <b>${pct(knowFire, adultCount)}</b></div>
              <div class="meta-box">Preservation: <b>${pct(knowSpoil, adultCount)}</b></div>
              <div class="meta-box">Stone Mason: <b>${pct(knowStone, adultCount)}</b></div>
              <div class="meta-box">Gifts Shared: <b style="color:#10b981">${s.giftsShared}</b></div>
            </div>
          </div>

          <div class="stats-section" style="margin-bottom:0;">
            <div class="stats-title">Civic Venues</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box" style="grid-column: span 2;">Civic Tavern: <b style="color:${App.world.tavernEstateId > 0 ? '#f59e0b' : (App.world.tavernCharterPassed ? '#38bdf8' : '#64748b')}">${App.world.tavernEstateId > 0 ? `Open (Ale: ${App.world.tavernAle || 0}/${App.world.tavernAleCap || 60})` : (App.world.tavernCharterPassed ? 'Charter Passed (Building)' : (App.world.lastTavernVote && !App.world.lastTavernVote.approved ? 'Charter Voted Down' : 'Unbuilt'))}</b> • Brawls: <b style="color:#fb923c">${s.tavernBrawls || 0}</b> • Pours: <b>${s.tavernMugsServed || 0}</b></div>
              <div class="meta-box" style="grid-column: span 2;">Stocks Terms: <b>${s.pillorySentences || 0}</b> • Tomatoes: <b style="color:#f87171">${s.tomatoThrows || 0}</b> • Arena Bouts: <b style="color:#fbbf24">${s.arenaBouts || 0}</b></div>
            </div>
          </div>
        </div>`;
    } else if (activeStatsTab === 'law') {
      statsTabBodyHtml = `
        <div class="world-stats-pane">
          <div class="stats-section">
            <div class="stats-title">Intrigue &amp; Threats</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box" style="grid-column: span 2; border-left: 2px solid #a855f7;">Secret Societies: ${societiesSummaryHtml}</div>
              <div class="meta-box" style="grid-column: span 2; border-left: 2px solid #dc2626;">Hidden Threats Alive: <b style="color:#fca5a5">${darkCatalystsAlive} Dark Catalyst${darkCatalystsAlive === 1 ? '' : 's'}</b>${bloodthirstyAlive > 0 ? ` <span style="color:#f87171">(${bloodthirstyAlive} Bloodthirsty)</span>` : ''}</div>
              <div class="meta-box">Thefts / Raids: <b style="color:#f97316">${s.thefts}</b></div>
              <div class="meta-box">Skirmishes: <b style="color:#ef4444">${s.skirmishes}</b></div>
            </div>
          </div>

          <div class="stats-section">
            <div class="stats-title">Crime, Town Jail &amp; Outlands Exiles</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box">Murders: <b style="color:#ef4444">${s.murders || 0}</b> • Exiles: <b style="color:#fda4af">${s.exiles || 0}</b></div>
              <div class="meta-box">Trials: <b>${s.tribunals || 0}</b> <span style="color:#94a3b8">(G:<b style="color:#4ade80">${s.tribunalGuilty || 0}</b> / Inn:<b style="color:#f87171">${s.tribunalInnocent || 0}</b>)</span></div>
              <div class="meta-box" style="grid-column: span 2;">Town Jail: <b style="color:${App.world.gaolEstateId > 0 ? '#38bdf8' : '#64748b'}">${App.world.gaolEstateId > 0 ? `Built (${App.world.getActiveInmates ? App.world.getActiveInmates(App.npcs).length : 0}/2 Inmates)` : 'Unbuilt'}</b> • Sentenced: <b>${s.imprisonments || 0}</b> • Reformed: <b style="color:#4ade80">${s.rehabilitated || 0}</b></div>
              <div class="meta-box" style="grid-column: span 2;">Outlands Exiles: <b style="color:#fb923c">${App.world.outlands ? App.world.outlands.length : 0}</b> • Sneak-In Raids: <b>${s.exileIncursions || 0}</b> • Town Alerts: <b style="color:#f87171">${s.exileAlerts || 0}</b></div>
              <div class="meta-box" style="grid-column: span 2;">Burial Custom: <b style="color:${App.world.cemetery ? '#86efac' : (App.world.lastCemeteryVote && !App.world.lastCemeteryVote.approved ? '#fbbf24' : '#94a3b8')}">${App.world.cemetery ? `Consecrated Cemetery (${s.consecratedCairns || 0} Hallowed, ${s.reinterredCairns || 0} Re-interred)` : (App.world.lastCemeteryVote && !App.world.lastCemeteryVote.approved ? 'Scattered / Homestead (Cemetery Voted Down)' : 'Wayside &amp; Homestead Cairns')}</b>${(s.homesteadCairns || s.pariahCairns) ? ` • Home: <b>${s.homesteadCairns || 0}</b> • Pariah: <b style="color:#f87171">${s.pariahCairns || 0}</b>` : ''}</div>
              ${activeCaseHtml}
            </div>
          </div>

          <div class="stats-section">
            <div class="stats-title">Mortality (${s.totalDeaths} Deaths • Avg Life: ${avgLife})</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box">Starved: <b>${d.starvation}</b> • Cold: <b>${d.cold}</b></div>
              <div class="meta-box">Fire: <b>${d.fire}</b> • Old Age: <b>${d.oldAge}</b></div>
              <div class="meta-box">Slain in Combat: <b style="color:#ef4444">${d.combat || 0}</b></div>
              <div class="meta-box">Executed: <b style="color:#fda4af">${d.execution || 0}</b></div>
            </div>
          </div>

          <div class="stats-section" style="margin-bottom:0;">
            <div class="stats-title">Top 6 Thought &amp; Speech Bubbles</div>
            <div class="bubble-board">${bubbleHtml}</div>
          </div>
        </div>`;
    } else {
      statsTabBodyHtml = `
        <div class="world-stats-pane">
          ${councilSectionHtml}
          <div class="stats-section">
            <div class="stats-title">Village Callings (${adultCount} Adults)</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box" style="grid-column: span 2; line-height:1.45;">Callings: ${callingsSummaryHtml}</div>
            </div>
          </div>

          <div class="stats-section">
            <div class="stats-title">Community Mood &amp; Spirit (${sleepingPop} Sleeping • ${s.memorials || 0} Cairns)</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box">Content: <b style="color:#4ade80">${moodCounts.Content}</b> • Proud: <b style="color:#fbbf24">${moodCounts.Proud}</b></div>
              <div class="meta-box">Grieving: <b style="color:#93c5fd">${moodCounts.Grieving}</b> • Lonely: <b style="color:#38bdf8">${moodCounts.Lonely}</b></div>
              <div class="meta-box">Crowded: <b style="color:#c084fc">${moodCounts.Crowded}</b> • Anxious: <b style="color:#fb923c">${moodCounts.Anxious}</b></div>
              <div class="meta-box">Desperate: <b style="color:#f87171">${moodCounts.Desperate}</b></div>
              <div class="meta-box" style="grid-column: span 2; border-left: 2px solid #f472b6;">Avg Fun: <b style="color:#f9a8d4">${avgFun}/100</b> • Marks: <b style="color:#fbbf24">${marksVal}</b> • Civic Props: <b>${(App.world.playerProps && App.world.playerProps.length) || 0}</b></div>
            </div>
          </div>

          <div class="stats-section" style="margin-bottom:0;">
            <div class="stats-title">Holidays, Market &amp; Gate</div>
            <div class="meta-grid" style="margin-top:4px;">
              <div class="meta-box" style="grid-column: span 2;">Holiday: ${(() => { const festOn = App.world.isCurrentSeasonFestival ? App.world.isCurrentSeasonFestival() : true; const theme = escapeLogHtml(((cfg.SEASONAL_THEMES || {})[App.world.season]) || App.world.season); return festOn ? `<b style="color:#fde68a">${theme}</b> <span style="color:#4ade80">(Festival)</span>` : `<b style="color:#94a3b8">Off-Season</b>`; })()} • Decor: <b>${(App.world.seasonalDecor && App.world.seasonalDecor.length) || 0}/${App.world.getSeasonalDecorCap ? App.world.getSeasonalDecorCap() : 16}</b> • Y${App.world.year || 1}: <b>${App.world.formatFestivalMask ? App.world.formatFestivalMask(App.world.yearFestivalMask, true) : 'None'}</b> • [Festive]: <b>${App.npcs.filter((x) => x && x.alive && !x.isOffMap && x.hasTrait && x.hasTrait('festive')).length}</b></div>
              <div class="meta-box" style="grid-column: span 2;">Market Days: <b style="color:#fde68a">${s.marketVisits || 0}</b> • Trades: <b style="color:#4ade80">${s.marketTrades || 0}</b> • Exports: <b style="color:#38bdf8">${s.marketExports || 0}</b>${App.world.marketDay && App.world.marketDay.active ? ' <span style="color:#fbbf24">(Open Now!)</span>' : ''}</div>
              <div class="meta-box" style="grid-column: span 2;">Valley Gate: <b style="color:#fde68a">${s.crossroadsEvents || 0}</b> Waves • Admitted: <b style="color:#4ade80">${s.crossroadsAdmitted || 0}</b> • Barred: <b style="color:#94a3b8">${s.crossroadsBarred || 0}</b>${App.world.crossroads && App.world.crossroads.active ? ' <span style="color:#fbbf24">(Waiting!)</span>' : ''}</div>
              <div class="meta-box" style="grid-column: span 2;">${(() => { const zc = App.world.getZoneCounts ? App.world.getZoneCounts() : { plaza: 0, estates: 0, craft: 0, commons: 0, municipal: 0, clear: 0 }; const law = App.world.zoningOrdinanceActive; return `Zoning: <b style="color:${law ? '#4ade80' : '#94a3b8'}">${law ? 'Law Active' : 'Advisory'}</b> • P:${zc.plaza} E:${zc.estates} C:${zc.craft} G:${zc.commons} M:${zc.municipal || 0}${zc.clear > 0 ? ` • Clear: <b style="color:#fca5a5">${zc.clear}</b>` : ''}${s.zoningViolations > 0 ? ` • Viol: <b style="color:#f87171">${s.zoningViolations}</b>` : ''}`; })()}</div>
            </div>
          </div>
        </div>`;
    }

    const nextStatsHtml = `
      <div class="world-stats-summary">
        <div class="wss-row">
          <b style="color:#fde68a">${mapArchetypeLabel}</b>
          <span class="wss-sep">•</span>
          <span><b>${adultCount}</b> Adults</span>
          <span class="wss-sep">•</span>
          <span><b>${housedPop}/${alivePop}</b> Housed</span>
        </div>
        <div class="wss-row">
          <span>Avg Fun <b style="color:#f9a8d4">${avgFun}</b></span>
          <span class="wss-sep">•</span>
          <span>Marks <b style="color:#fbbf24">${marksVal}</b></span>
          <span class="wss-sep">•</span>
          <span>Council: ${councilPulseHtml}</span>
        </div>
      </div>
      <div class="npc-subtabs world-stats-subtabs" role="tablist" aria-label="World Stats sections">
        <button type="button" role="tab" aria-selected="${activeStatsTab === 'civic'}" class="npc-subtab-btn${activeStatsTab === 'civic' ? ' active' : ''}" data-stats-subtab="civic">Civic</button>
        <button type="button" role="tab" aria-selected="${activeStatsTab === 'economy'}" class="npc-subtab-btn${activeStatsTab === 'economy' ? ' active' : ''}" data-stats-subtab="economy">Economy</button>
        <button type="button" role="tab" aria-selected="${activeStatsTab === 'town'}" class="npc-subtab-btn${activeStatsTab === 'town' ? ' active' : ''}" data-stats-subtab="town">Town</button>
        <button type="button" role="tab" aria-selected="${activeStatsTab === 'law'}" class="npc-subtab-btn${activeStatsTab === 'law' ? ' active' : ''}" data-stats-subtab="law">Law &amp; Lore</button>
      </div>
      ${statsTabBodyHtml}
    `;
    setPanelHtml(statsEl, nextStatsHtml, undefined, { entityKey: `stats:${activeStatsTab}` });
  }

  function formatNpcLink(npcObj, suffix = '', isGrudge = false) {
    if (typeof npcObj === 'number' && App.npcs) {
      npcObj = npcObj > 0 ? (App.npcs[npcObj - 1] || null) : null;
    }
    if (!npcObj) return '<span class="npc-dead-ref">None</span>';
    const safeName = (npcObj.name !== null && npcObj.name !== undefined && npcObj.name !== '') ? String(npcObj.name) : 'Unknown';
    const safeSuffix = (suffix !== null && suffix !== undefined) ? String(suffix) : '';
    if (!npcObj.alive) {
      return `<span class="npc-dead-ref">${escapeLogHtml(safeName)} †${escapeLogHtml(safeSuffix)}</span>`;
    }
    const cls = isGrudge ? 'npc-link grudge' : 'npc-link';
    return `<button type="button" class="${cls}" data-npc-id="${npcObj.id}" data-jump-npc="${npcObj.id}">${escapeLogHtml(safeName)}${escapeLogHtml(safeSuffix)}</button>`;
  }

  function formatNpcLinkLiveSuffix(npcObj, statKey, suffix = '', isGrudge = false, live = null) {
    if (typeof npcObj === 'number' && App.npcs) {
      npcObj = npcObj > 0 ? (App.npcs[npcObj - 1] || null) : null;
    }
    if (!npcObj) return '<span class="npc-dead-ref">None</span>';
    const safeName = (npcObj.name !== null && npcObj.name !== undefined && npcObj.name !== '') ? String(npcObj.name) : 'Unknown';
    const safeSuffix = (suffix !== null && suffix !== undefined) ? String(suffix) : '';
    if (!npcObj.alive) {
      return `<span class="npc-dead-ref">${escapeLogHtml(safeName)} †<span data-stat="${statKey}">${escapeLogHtml(safeSuffix)}</span></span>`;
    }
    if (live && statKey) live.texts[statKey] = safeSuffix;
    const cls = isGrudge ? 'npc-link grudge' : 'npc-link';
    return `<button type="button" class="${cls}" data-npc-id="${npcObj.id}" data-jump-npc="${npcObj.id}">${escapeLogHtml(safeName)}<span data-stat="${statKey}">${escapeLogHtml(safeSuffix)}</span></button>`;
  }

  function startInlineNpcRename(npcId) {
    if (!inspectorEl || !App.world || npcId <= 0) return;
    const npc = App.npcs[npcId - 1];
    if (!npc) return;
    const titleWrap = inspectorEl.querySelector(`[data-rename-wrap="${npcId}"]`);
    if (!titleWrap || titleWrap.querySelector('.npc-rename-input')) return;

    const origColor = npc.color || '#f1f5f9';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 18;
    input.className = 'npc-rename-input';
    input.value = npc.name;
    input.dataset.renameNpcId = String(npcId);
    titleWrap.innerHTML = '';
    titleWrap.appendChild(input);
    input.focus();
    input.select();

    let finished = false;
    const restoreHeader = () => {
      titleWrap.innerHTML = `<span class="npc-name" data-action="rename-title" data-npc-id="${npc.id}" style="color:${origColor}" title="Double-click or click ✎ to rename">${escapeLogHtml(npc.name)} ${npc.alive ? '' : '(Deceased)'}</span><button type="button" class="rename-inline-btn" data-action="start-rename" data-npc-id="${npc.id}" title="Rename villager">&#9998;</button>`;
    };
    const commit = () => {
      if (finished) return;
      finished = true;
      const val = input.value;
      if (input.blur) input.blur();
      const changed = App.world.renameNpc ? App.world.renameNpc(npc, val, App.npcs) : false;
      if (App.camera && App.camera.followNpcId > 0) {
      const fNpc = App.npcs[App.camera.followNpcId - 1];
      if (!fNpc || !fNpc.alive || fNpc.isOffMap) {
        if (App.setFollowNpc) App.setFollowNpc(0);
      }
    }

    if (changed) {
        const rec = (App.rosterRowCache && App.rosterRowCache[npc.id]) || (App.commonfolkRowCache && App.commonfolkRowCache[npc.id]);
        if (rec && rec.nameSpan) rec.nameSpan.textContent = npc.name;
        inspectorEl._lastHtml = '';
        inspectorEl._structKey = '';
        inspectorEl._forceRebuild = true;
        updateHUD();
        if (App.activeTab === 'roster') renderRoster();
        renderInspector();
      } else {
        restoreHeader();
        inspectorEl._lastHtml = inspectorEl.innerHTML;
        cachePanelLiveNodes(inspectorEl);
      }
    };
    const cancel = () => {
      if (finished) return;
      finished = true;
      if (input.blur) input.blur();
      restoreHeader();
      inspectorEl._lastHtml = inspectorEl.innerHTML;
      cachePanelLiveNodes(inspectorEl);
    };

    input.addEventListener('keydown', (ke) => {
      ke.stopPropagation();
      if (ke.key === 'Enter') {
        ke.preventDefault();
        commit();
      } else if (ke.key === 'Escape') {
        ke.preventDefault();
        cancel();
      }
    });
    input.addEventListener('blur', () => {
      commit();
    });
  }

  function startInlineEstateRename(estId) {
    if (!inspectorEl || !App.world || estId <= 0) return;
    const est = App.world.getEstateById ? App.world.getEstateById(estId) : null;
    const hist = App.world.estateHistory && App.world.estateHistory[estId];
    if (!est && !hist) return;
    const titleWrap = inspectorEl.querySelector(`[data-estate-rename-wrap="${estId}"]`);
    if (!titleWrap || titleWrap.querySelector('.npc-rename-input')) return;

    const curCustom = (est && typeof est.customName === 'string' && est.customName)
      ? est.customName
      : ((hist && typeof hist.customName === 'string') ? hist.customName : '');
    const curDisp = App.world.getEstateDisplayName ? App.world.getEstateDisplayName(estId, App.npcs) : `Estate #${estId}`;
    const titleEl = titleWrap.querySelector('.npc-name');
    const origColor = (titleEl && titleEl.style && titleEl.style.color) || '#fde68a';

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 24;
    input.className = 'npc-rename-input';
    input.value = curCustom || curDisp;
    input.placeholder = 'Clear for auto-name';
    input.dataset.renameEstateId = String(estId);
    titleWrap.innerHTML = '';
    titleWrap.appendChild(input);
    input.focus();
    input.select();

    let finished = false;
    const restoreHeader = () => {
      const disp = App.world.getEstateDisplayName ? App.world.getEstateDisplayName(estId, App.npcs) : `Estate #${estId}`;
      titleWrap.innerHTML = `<span class="npc-name" data-action="rename-estate-title" data-estate-id="${estId}" style="color:${origColor}" title="Double-click or click ✎ to rename">${escapeLogHtml(disp)}</span><button type="button" class="rename-inline-btn" data-action="start-estate-rename" data-estate-id="${estId}" title="Rename property">&#9998;</button>`;
    };
    const commit = () => {
      if (finished) return;
      finished = true;
      const val = String(input.value || '').trim();
      if (input.blur) input.blur();
      // If no custom name was set and the user didn't change the auto name, don't lock it as custom
      if (!curCustom && val === curDisp) {
        restoreHeader();
        inspectorEl._lastHtml = inspectorEl.innerHTML;
        cachePanelLiveNodes(inspectorEl);
        return;
      }
      const changed = App.world.renameEstate ? App.world.renameEstate(estId, val) : false;
      if (changed) {
        inspectorEl._lastHtml = '';
        inspectorEl._structKey = '';
        inspectorEl._forceRebuild = true;
        renderInspector();
      } else {
        restoreHeader();
        inspectorEl._lastHtml = inspectorEl.innerHTML;
        cachePanelLiveNodes(inspectorEl);
      }
    };
    const cancel = () => {
      if (finished) return;
      finished = true;
      if (input.blur) input.blur();
      restoreHeader();
      inspectorEl._lastHtml = inspectorEl.innerHTML;
      cachePanelLiveNodes(inspectorEl);
    };

    input.addEventListener('keydown', (ke) => {
      ke.stopPropagation();
      if (ke.key === 'Enter') {
        ke.preventDefault();
        commit();
      } else if (ke.key === 'Escape') {
        ke.preventDefault();
        cancel();
      }
    });
    input.addEventListener('blur', () => {
      commit();
    });
  }

  function handleDelegatedPanelClick(e) {
    if (!e.target || !e.target.closest) return;
    const target = e.target.closest('[data-npc-subtab], [data-stats-subtab], [data-trait-pill], [data-action], [data-toggle-pin], [data-toggle-follow], [data-open-prop], [data-npc-id], [data-jump-npc], [data-estate-id], [data-jump-estate], [data-pos], button');
    if (!target) return;

    if (target.dataset && target.dataset.statsSubtab) {
      const nextTab = target.dataset.statsSubtab;
      if (nextTab === 'civic' || nextTab === 'economy' || nextTab === 'town' || nextTab === 'law') {
        worldStatsTab = nextTab;
        if (statsEl) {
          statsEl._structKey = '';
          statsEl._forceRebuild = true;
        }
        renderWorldStats();
      }
      return;
    }

    if (target.dataset && target.dataset.npcSubtab) {
      const nextTab = target.dataset.npcSubtab;
      if (nextTab === 'overview' || nextTab === 'social' || nextTab === 'mind') {
        npcInspectorTab = nextTab;
        if (inspectorEl) {
          inspectorEl._structKey = '';
          inspectorEl._forceRebuild = true;
        }
        renderInspector();
      }
      return;
    }
    if (target.dataset && target.dataset.traitPill) {
      const tid = String(target.dataset.traitPill);
      const selId = App.selectedNpc ? App.selectedNpc.id : 0;
      if (selId > 0) {
        if (expandedTraitNpcId === selId && expandedTraitId === tid) {
          expandedTraitId = '';
        } else {
          expandedTraitNpcId = selId;
          expandedTraitId = tid;
        }
        if (inspectorEl) {
          inspectorEl._structKey = '';
          inspectorEl._forceRebuild = true;
        }
        renderInspector();
      }
      return;
    }

    const act = target.dataset ? target.dataset.action : '';
    if (act === 'start-rename') {
      const nid = Number(target.dataset.npcId || (App.selectedNpc ? App.selectedNpc.id : 0));
      if (nid > 0) startInlineNpcRename(nid);
      return;
    }
    if (act === 'start-estate-rename') {
      const eid = Number(target.dataset.estateId || (App.selectedEstate ? App.selectedEstate.estateId : 0));
      if (eid > 0) startInlineEstateRename(eid);
      return;
    }
    if (act === 'rename-estate-title') {
      return;
    }
    if (act === 'divine-smite') {
      const nid = Number(target.dataset.npcId || (App.selectedNpc ? App.selectedNpc.id : 0));
      const tgt = (App.npcs && nid > 0) ? App.npcs.find((o) => o && o.id === nid) : null;
      if (tgt && App.executeDivineSmiteOnNpc) {
        App.executeDivineSmiteOnNpc(tgt);
      }
      return;
    }
    if (target.dataset && target.dataset.moveProp && App.world && App.world.getPlayerPropById) {
      const pid = Number(target.dataset.moveProp);
      const prop = App.world.getPlayerPropById(pid);
      if (civicFunBarEl) civicFunBarEl.classList.remove('hidden');
      const blk = App.world.getPlayerPropMoveBlockReason ? App.world.getPlayerPropMoveBlockReason(prop, App.npcs) : '';
      if (blk) {
        if (App.showCivicFunStatus) App.showCivicFunStatus(blk, 'error');
        return;
      }
      if (prop) {
        App.placementTool = 'move';
        App.movingPropId = prop.id;
        if (App.showCivicFunStatus) App.showCivicFunStatus(`Click a green tile to move ${prop.name} (Free)`, 'warn');
        if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
      }
      return;
    }
    if (target.dataset && target.dataset.demolishProp && App.world && App.world.demolishPlayerPropAt) {
      const dpParts = target.dataset.demolishProp.split(',');
      const dx = Number(dpParts[0]);
      const dy = Number(dpParts[1]);
      if (Number.isFinite(dx) && Number.isFinite(dy)) {
        App.world.demolishPlayerPropAt(dx, dy, App.npcs, App.addLog);
        App.clearSelection();
        if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
        renderInspector();
        return;
      }
    }
    if (target.dataset && target.dataset.openProp) {
      const pParts = target.dataset.openProp.split(',');
      const ox = Number(pParts[0]);
      const oy = Number(pParts[1]);
      if (Number.isFinite(ox) && Number.isFinite(oy)) {
        selectPropAt(ox, oy, true);
        return;
      }
    }
    if (target.dataset && target.dataset.dvrExit) {
      exitDvrToLive();
      return;
    }
    if (target.dataset && target.dataset.dvrSelectNpc && App.dvrMode && App.dvrView) {
      const did = Number(target.dataset.dvrSelectNpc);
      if (did > 0) {
        App.dvrSelectedNpcId = did;
        for (let i = 0; i < App.dvrView.npcCount; i++) {
          const vn = App.dvrView.npcs[i];
          if (vn && vn.id === did && App.focusCameraOnTile) {
            App.focusCameraOnTile(vn.rx + 0.5, vn.ry + 0.5, 2.2);
            break;
          }
        }
        if (inspectorEl) { inspectorEl._structKey = ''; inspectorEl._forceRebuild = true; }
        renderInspector();
      }
      return;
    }
    if (target.dataset && target.dataset.toggleFollow && App.setFollowNpc) {
      const fid = Number(target.dataset.toggleFollow);
      const already = Boolean(App.camera && App.camera.followNpcId === fid);
      App.setFollowNpc(already ? 0 : fid);
      if (inspectorEl) {
        inspectorEl._structKey = '';
        inspectorEl._forceRebuild = true;
      }
      renderInspector();
      return;
    }
    if (target.dataset && target.dataset.togglePin && App.world) {
      const pid = Number(target.dataset.togglePin);
      App.world.togglePin(pid);
      if (inspectorEl) {
        inspectorEl._structKey = '';
        inspectorEl._forceRebuild = true;
      }
      renderInspector();
      renderRoster();
      return;
    }
    if (target.dataset && target.dataset.pos) {
      const parts = target.dataset.pos.split(',');
      const px = Number(parts[0]);
      const py = Number(parts[1]);
      if (Number.isFinite(px) && Number.isFinite(py)) {
        if (App.focusCameraOnTile) App.focusCameraOnTile(px + 0.5, py + 0.5);
        spawnChroniclePing(px + 0.5, py + 0.5, 'crime');
      }
    }
    const eidRaw = target.dataset ? (target.dataset.jumpEstate || target.dataset.estateId) : '';
    if (eidRaw) {
      const eid = Number(eidRaw);
      if (eid > 0) {
        selectEstateById(eid, -1, -1, true);
        return;
      }
    }
    const nidRaw = target.dataset ? (target.dataset.jumpNpc || target.dataset.npcId) : '';
    if (nidRaw && act !== 'rename-title') {
      const targetId = Number(nidRaw);
      if (targetId > 0) {
        selectNpcById(targetId, true);
      }
    }
  }

  if (inspectorEl && !inspectorEl._delegatedBound) {
    inspectorEl._delegatedBound = true;
    inspectorEl.addEventListener('click', handleDelegatedPanelClick);
    inspectorEl.addEventListener('dblclick', (e) => {
      if (!e.target || !e.target.closest) return;
      const titleNode = e.target.closest('[data-action="rename-title"]');
      if (titleNode) {
        const nid = Number(titleNode.dataset.npcId || (App.selectedNpc ? App.selectedNpc.id : 0));
        if (nid > 0) startInlineNpcRename(nid);
        return;
      }
      const estTitleNode = e.target.closest('[data-action="rename-estate-title"]');
      if (estTitleNode) {
        const eid = Number(estTitleNode.dataset.estateId || (App.selectedEstate ? App.selectedEstate.estateId : 0));
        if (eid > 0) startInlineEstateRename(eid);
      }
    });
  }
  if (statsEl && !statsEl._delegatedBound) {
    statsEl._delegatedBound = true;
    statsEl.addEventListener('click', handleDelegatedPanelClick);
  }

  function syncInspectorPortrait(containerEl, subject, world, clanColor, councilRole) {
    if (!containerEl || !subject || !Sim.Appearances || !Sim.Appearances.drawPortrait) return;
    const pCanvas = containerEl.querySelector ? containerEl.querySelector('#npc-portrait-canvas') : null;
    if (!pCanvas || !pCanvas.getContext) return;
    const w = world || null;
    const tile = (w && w.inBounds && w.inBounds(subject.x, subject.y) && w.grid[subject.y]) ? w.grid[subject.y][subject.x] : null;
    const opts = {
      clanColor: clanColor || '',
      councilRole: councilRole || '',
      hour: (w && w.hour !== undefined) ? w.hour : 12,
      isIndoors: Boolean(tile && tile.isIndoors),
      inSnow: Boolean(w && w.weather === 'Snow' && (!tile || !tile.isIndoors)),
      world: w
    };
    let msFlag = -1;
    if (App.spriteVillagers !== false && Sim.Sprites && Sim.Sprites.isNpcReady) {
      if (Sim.Sprites.resolveNpcSprites) {
        const subStage = (typeof subject.getStage === 'function') ? subject.getStage() : (subject.stage || 'Adult');
        Sim.Sprites.resolveNpcSprites(subject, subStage, w);
      }
      msFlag = Sim.Sprites.isNpcReady(subject) ? (2 + ((subject._msHairVar | 0) << 2) + ((subject._msHatStyle | 0) << 6) + ((subject._msCloakStyle | 0) << 9)) : 0;
    }
    const sigBase = Sim.Appearances.getPortraitSignature ? Sim.Appearances.getPortraitSignature(subject, opts) : '';
    const sig = sigBase ? (sigBase + '|ms:' + msFlag) : '';
    if (sig && pCanvas._portraitSig === sig) return;
    const pctx = pCanvas.getContext('2d');
    if (!pctx) return;
    pctx.clearRect(0, 0, pCanvas.width, pCanvas.height);
    Sim.Appearances.drawPortrait(pctx, 0, 0, pCanvas.width, subject, opts);
    pCanvas._portraitSig = sig;
  }

  function renderInspector() {
    const live = { texts: {}, colors: {}, classes: {}, titles: {}, borders: {}, bars: {} };
    const fcSec = buildDangerForecastSection(live);
    const forecastBanner = fcSec.html;
    const visTab = App.activeTab === 'inspector';
    const visCls = visTab ? '' : 'hidden';

    if (App.dvrMode && App.dvrView) {
      const selId = App.dvrSelectedNpcId || 0;
      let snapNpc = null;
      for (let i = 0; i < App.dvrView.npcCount; i++) {
        const vn = App.dvrView.npcs[i];
        if (vn && vn.id === selId) { snapNpc = vn; break; }
      }
      const hh = String(Math.floor(App.dvrView.hour)).padStart(2, '0');
      const mm = String(Math.floor((App.dvrView.hour % 1) * 60)).padStart(2, '0');
      const ts = `Y${App.dvrView.year} ${App.dvrView.season} D${App.dvrView.day}, ${hh}:${mm}`;
      const activeEv = (Sim.DVR && Sim.DVR.getNearestEvent) ? Sim.DVR.getNearestEvent(App.dvrView.tick, 60) : null;
      if (!snapNpc && App.selection && App.selection.type === 'prop' &&
          (App.selection.kind === 'fishing_dock' || App.selection.kind === 'fish_trap')) {
        return renderFishingPropInspector(App.selection.x, App.selection.y, '', { structSig: 'dvr' }, visTab, live);
      }
      if (snapNpc) {
        const isFollowing = Boolean(App.camera && App.camera.followNpcId === snapNpc.id);
        const statusTags = [];
        if (snapNpc.isCommonfolk) statusTags.push('<span class="stage-badge" style="color:#94a3b8;border-color:#475569;">Commonfolk</span>');
        if (snapNpc.isImprisoned) statusTags.push('<span class="stage-badge" style="color:#93c5fd;border-color:#3b82f6;">Imprisoned</span>');
        if (snapNpc.isExiled) statusTags.push('<span class="stage-badge" style="color:#fca5a5;border-color:#ef4444;">Exiled</span>');
        if (snapNpc.bloodiedTimer > 0) statusTags.push('<span class="stage-badge" style="color:#fda4af;border-color:#f43f5e;">Bloodied</span>');
        if (snapNpc.isSleeping) statusTags.push('<span class="stage-badge" style="color:#cbd5e1;border-color:#64748b;">Sleeping</span>');
        if (snapNpc.carryingCorpseId > 0) statusTags.push('<span class="stage-badge" style="color:#fde68a;border-color:#f59e0b;">Carrying Corpse</span>');
        const hpMax = Math.max(1, snapNpc.maxHp || 100);
        const hpPct = Math.round((snapNpc.hp / hpMax) * 100);
        const roleDisp = snapNpc.getRoleLabel ? snapNpc.getRoleLabel() : snapNpc.calling;
        const sk = `dvr:${snapNpc.id}:${snapNpc.alive ? 1 : 0}:${statusTags.length}:${isFollowing ? 1 : 0}:${snapNpc.tool}:${snapNpc.armor}:${roleDisp}:${visTab}`;
        live.texts['dvr-ts'] = ts;
        live.texts['dvr-act'] = snapNpc.action || 'Idle';
        live.texts['dvr-pos'] = `(${snapNpc.x}, ${snapNpc.y})`;
        live.texts['dvr-hp-val'] = `${snapNpc.hp}/${hpMax}`;
        setPanelHtml(inspectorEl, `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;padding-bottom:6px;border-bottom:1px solid #334155;">
            <span class="stage-badge" style="border:1px solid #f59e0b;color:#fde68a;">REPLAY SNAPSHOT</span>
            <button type="button" class="dvr-live-btn is-replay" data-dvr-exit="1" title="Exit replay and return to live simulation (Esc)">\u25CF Return to LIVE</button>
          </div>
          <div class="npc-header-with-portrait">
            <div class="npc-portrait-frame">
              <canvas id="npc-portrait-canvas" class="npc-portrait-canvas" width="64" height="64"></canvas>
            </div>
            <div class="npc-header-meta">
              <div class="npc-card-header">
                <span class="npc-name" style="color:${snapNpc.color}">${escapeLogHtml(snapNpc.name)}</span>
                <button type="button" class="pin-btn ${isFollowing ? 'is-pinned' : ''}" data-toggle-follow="${snapNpc.id}" title="Follow historical villager during replay">\uD83C\uDFAF ${isFollowing ? 'Following' : 'Follow'}</button>
              </div>
              <div style="font-size:10.5px; color:#94a3b8;">${escapeLogHtml(roleDisp)} • Gen ${snapNpc.gen || 1}</div>
              ${statusTags.length > 0 ? `<div style="display:flex;flex-wrap:wrap;gap:3px;">${statusTags.join('')}</div>` : ''}
            </div>
          </div>
          <div class="npc-action" data-stat="dvr-act">${escapeLogHtml(snapNpc.action || 'Idle')}</div>
          ${renderBarHtml(live, 'dvr-hp', `Health (${snapNpc.hp}/${hpMax})`, hpPct, hpPct < 35 ? '#ef4444' : '#22c55e')}
          ${renderBarHtml(live, 'dvr-hun', 'Hunger', snapNpc.hunger, snapNpc.hunger < 30 ? '#ef4444' : '#f59e0b')}
          ${renderBarHtml(live, 'dvr-wrm', 'Warmth', snapNpc.warmth, snapNpc.warmth < 30 ? '#38bdf8' : '#fb923c')}
          ${renderBarHtml(live, 'dvr-psy', 'Psyche', snapNpc.psyche, snapNpc.psyche < 35 ? '#f43f5e' : '#a855f7')}
          <div class="meta-grid" style="margin-top:6px;">
            <div class="meta-box" style="grid-column: span 2;">Snapshot: <b data-stat="dvr-ts" style="color:#fde68a">${ts}</b></div>
            <div class="meta-box">Role: <b>${escapeLogHtml(roleDisp)}</b></div>
            <div class="meta-box">Pos: <b data-stat="dvr-pos">(${snapNpc.x}, ${snapNpc.y})</b></div>
            <div class="meta-box">Tool: <b>${escapeLogHtml(snapNpc.tool || 'none')}</b></div>
            <div class="meta-box">Armor: <b>${escapeLogHtml(snapNpc.armor || 'none')}</b></div>
            <div class="meta-box" style="grid-column: span 2;">Faction: <b>${escapeLogHtml(snapNpc.faction || 'Unaligned')}</b></div>
          </div>
        `, visCls, { entityKey: `dvr:${snapNpc.id}`, structKey: sk, live });
        syncInspectorPortrait(inspectorEl, snapNpc, App.dvrView, snapNpc._clanColor || '', '');
      } else {
        let evHtml = '';
        if (activeEv) {
          const btnActor = activeEv.actorId > 0
            ? `<button type="button" class="deed-feud-btn" data-dvr-select-npc="${activeEv.actorId}" style="border-color:#ef4444;color:#fecaca;">Inspect Actor</button>`
            : '';
          const btnVictim = activeEv.victimId > 0
            ? `<button type="button" class="deed-feud-btn" data-dvr-select-npc="${activeEv.victimId}" style="border-color:#f59e0b;color:#fde68a;">Inspect Target</button>`
            : '';
          evHtml = `<div style="margin-top:10px;padding:8px;border-radius:6px;background:#0b111e;border:1px solid ${activeEv.color};border-left-width:3px;text-align:left;">
            <div style="font-size:11px;font-weight:700;color:${activeEv.color};margin-bottom:3px;">${activeEv.icon ? `${activeEv.icon} ` : ''}Spotlight Event</div>
            <div style="font-size:11px;color:#e2e8f0;line-height:1.35;">${escapeLogHtml(activeEv.label)}</div>
            ${(btnActor || btnVictim) ? `<div style="display:flex;gap:6px;margin-top:6px;">${btnActor}${btnVictim}</div>` : ''}
          </div>`;
        }
        const evSig = activeEv ? `${activeEv.tick}:${activeEv.kind}` : 'none';
        setPanelHtml(inspectorEl, `<div class="empty-state" style="padding:12px;">
          <div style="margin-bottom:8px;"><button type="button" class="dvr-live-btn is-replay" data-dvr-exit="1">\u25CF Return to LIVE (Esc)</button></div>
          <b>[REPLAY SNAPSHOT \u2014 ${ts}]</b><br/>Click any historical villager pawn on the map to inspect their full stats.${evHtml}
        </div>`, visCls, { entityKey: 'dvr:empty', structKey: `dvr:empty:${ts}:${evSig}:${visTab}`, live });
      }
      return;
    }

    const sel = App.selection;
    if (sel && sel.type === 'prop') {
      const entry = PROP_INSPECTORS[sel.kind];
      if (entry && entry.render) {
        return entry.render(sel.x, sel.y, forecastBanner, fcSec, visTab, live);
      }
    }
    if (sel && sel.type === 'road' && App.world) {
      return renderRoadInspector(sel.x, sel.y);
    }
    if (sel && sel.type === 'estate' && App.world) {
      return renderEstateInspector(sel.estateId, sel.x !== undefined ? sel.x : -1, sel.y !== undefined ? sel.y : -1, forecastBanner, fcSec, visTab, live);
    }
    if (sel && sel.type === 'wildlife' && App.world) {
      return renderWildlifeInspector(sel.id, forecastBanner, fcSec, visTab, live);
    }

    if (!sel || sel.type !== 'npc' || !App.selectedNpc) {
      const emptyPrompt = 'Click any NPC, Estate Wall/Yard, Memorial Cairn, Crop Plot, Paddock, Mead Hall fixture, Ledger Desk, Forge, Morgue Slab, or storage structure to inspect Property Deeds, live mood, bonds, life journal, contents, and learned tech.';
      if (forecastBanner) {
        setPanelHtml(inspectorEl, `${forecastBanner}<div class="empty-state" style="padding:10px 4px;">${emptyPrompt}</div>`, visCls, { entityKey: 'empty', structKey: `empty:fc:${fcSec.structSig}:${visTab}`, live });
      } else {
        setPanelHtml(inspectorEl, emptyPrompt, `empty-state${visTab ? '' : ' hidden'}`, { entityKey: 'empty', structKey: `empty:plain:${visTab}`, live });
      }
      return;
    }

    const n = App.selectedNpc;
    const entityKey = `npc:${n.id}`;
    const stage = n.getStage();
    const stageClass = stage.toLowerCase();
    const faction = n.getFactionInfo(App.world);
    const toolDef = cfg.TOOLS[n.tool] || cfg.TOOLS.none;

    let styleTag = 'Naive Wood Builder';
    if (stage === 'Child') styleTag = 'Young Apprentice';
    else if (stage === 'Elder') styleTag = 'Elder Mentor (2x Teach)';
    else if (n.wantsStone()) styleTag = 'Stone Mason';
    else if (n.memory.spoilAwareness >= 0.35) styleTag = 'Food Preservationist';
    else if (n.memory.fireFear >= 0.35) styleTag = 'Firebreak Builder';

    const mood = n.alive ? ((typeof n.mood === 'string' && n.mood) ? n.mood : 'Content') : 'Deceased';
    const moodClass = `mood-${mood.toLowerCase()}`;
    const sit = n.situation || { campFoodPerPerson: 0, hasHome: false };
    const housing = n.getHousingTierInfo ? n.getHousingTierInfo(App.world) : {
      tierRank: n.homeRoomId > 0 ? 1 : 0,
      label: n.homeRoomId > 0 ? `Wood Cabin (1 Rm)` : (n.homeProject ? `Building ${n.homeProject.styleName}` : 'Homeless'),
      isStoneManor: false
    };
    const housingColor = housing.isStoneManor
      ? '#fde68a'
      : (housing.tierRank >= 2 ? '#38bdf8' : (housing.tierRank === 1 ? '#e2e8f0' : '#94a3b8'));
    const homeShort = housing.label;
    const foodShort = sit.campFoodPerPerson >= 6
      ? `Well-supplied (${sit.campFoodPerPerson.toFixed(1)}/p)`
      : (sit.campFoodPerPerson >= 2 ? `Stocking (${sit.campFoodPerPerson.toFixed(1)}/p)` : `Low stores (${sit.campFoodPerPerson.toFixed(1)}/p)`);
    const situationReadout = `${homeShort} • ${foodShort}`;

    // Explicit family & social bonds (clickable links to living peers!)
    let partnerHtml = '<span class="npc-dead-ref">Unbonded</span>';
    let partnerSig = 'none';
    const bPid = n.bondPartnerId || n.partnerId || 0;
    const bStage = n.bondStage || (n.partnerId > 0 ? 3 : 0);
    if (bPid > 0 && App.npcs[bPid - 1]) {
      const pt = App.npcs[bPid - 1];
      const stLbl = bStage === 1 ? 'Courting' : (bStage === 2 ? 'Engaged' : 'Married');
      const devTxt = bStage >= 2 ? ` <span style="color:#94a3b8;font-size:10px;">(${Math.round(n.bondDevotion || 0)}% dev${(n.bondStrain || 0) >= 20 ? ` / ${Math.round(n.bondStrain)} strain` : ''})</span>` : '';
      partnerHtml = `${formatNpcLink(pt)} <span style="color:#cbd5e1;font-size:10px;">[${stLbl}]</span>${devTxt}`;
      partnerSig = `${pt.id}:${pt.name}:${pt.alive}:${bStage}:${Math.round((n.bondDevotion || 0) / 5)}:${Math.round((n.bondStrain || 0) / 5)}`;
    } else if (n.latePartnerName) {
      partnerHtml = `<span class="npc-dead-ref">Widowed (${escapeLogHtml(n.latePartnerName || 'Unknown')} †)</span>`;
      partnerSig = `widow:${n.latePartnerName}`;
    }

    let bestFriend = null;
    let bestFriendVal = 0.15;
    let worstGrudge = null;
    let worstGrudgeVal = -0.15;
    for (const idStr in n.trust) {
      const val = n.trust[idStr];
      const peer = App.npcs[Number(idStr) - 1];
      if (!peer || !peer.alive) continue;
      if (peer.id !== n.partnerId && val > bestFriendVal) {
        bestFriendVal = val;
        bestFriend = peer;
      }
      if (val < worstGrudgeVal) {
        worstGrudgeVal = val;
        worstGrudge = peer;
      }
    }

    const bestFriendHtml = bestFriend
      ? formatNpcLinkLiveSuffix(bestFriend, 'friend-score', ` (+${bestFriendVal.toFixed(2)})`, false, live)
      : '<span class="npc-dead-ref">None yet</span>';
    const worstGrudgeHtml = worstGrudge
      ? formatNpcLinkLiveSuffix(worstGrudge, 'grudge-score', ` (${worstGrudgeVal.toFixed(2)})`, true, live)
      : '<span class="npc-dead-ref">None</span>';
    const vendTarget = (n.vendettaTargetId > 0 && App.npcs[n.vendettaTargetId - 1]) ? App.npcs[n.vendettaTargetId - 1] : null;
    const vendettaHtml = vendTarget
      ? `<div class="meta-box" style="grid-column: span 2; border-left: 2px solid #dc2626;">Blood Vendetta: ${formatNpcLink(vendTarget, ' (-1.00)', true)}</div>`
      : '';

    let parentsHtml = '';
    let parentsSig = '';
    if (n.parentIds && n.parentIds.length === 2) {
      const p1 = App.npcs[n.parentIds[0] - 1];
      const p2 = App.npcs[n.parentIds[1] - 1];
      parentsHtml = `<div class="meta-box" style="grid-column: span 2;">Parents: ${formatNpcLink(p1)} &amp; ${formatNpcLink(p2)}</div>`;
      parentsSig = `${p1 ? `${p1.id}:${p1.name}:${p1.alive}` : 0}&${p2 ? `${p2.id}:${p2.name}:${p2.alive}` : 0}`;
    } else if (n.parents) {
      parentsHtml = `<div class="meta-box" style="grid-column: span 2;">Parents: <b>${n.parents[0]} &amp; ${n.parents[1]}</b></div>`;
      parentsSig = `txt:${n.parents[0]}&${n.parents[1]}`;
    }

    let kidsHtml = '';
    let kidsSig = '';
    if (n.childIds && n.childIds.length > 0) {
      const kidSlice = n.childIds.slice(-4);
      const kidLinks = kidSlice.map(cid => formatNpcLink(App.npcs[cid - 1])).join(' ');
      kidsHtml = `<div class="meta-box" style="grid-column: span 2;">Children (${n.childrenCount}): ${kidLinks}</div>`;
      kidsSig = `${n.childrenCount}:` + kidSlice.map((cid) => {
        const ko = App.npcs[cid - 1];
        return ko ? `${ko.id}:${ko.name}:${ko.alive}` : cid;
      }).join(',');
    }

    const journalEntries = (n.journal && n.journal.length > 0)
      ? n.journal.slice().reverse().map(entry => `<div class="journal-item">${entry}</div>`).join('')
      : '<div class="journal-item">No recorded milestones yet.</div>';
    const journalSig = (n.journal && n.journal.length > 0) ? `${n.journal.length}:${n.journal[n.journal.length - 1]}` : '0';

    const callingKey = stage === 'Child' ? 'Youth' : (n.calling || 'Villager');
    let callingDef = (Sim.CALLINGS && Sim.CALLINGS[callingKey]) || {
      id: callingKey,
      color: '#94a3b8',
      rumorSuspMod: 1.0,
      desc: 'Settlement villager.'
    };
    if (n.isImprisoned) {
      const tpd = 24 * (cfg.TICKS_PER_HOUR || 25);
      const daysLeft = Math.max(0.1, (n.jailTicksRemaining || 0) / tpd).toFixed(1);
      const rehabEst = Math.round(Math.max(12, Math.min(82, (0.45 + (n.jailRehabBonus || 0) + (n.hunger >= 45 ? 0.05 : 0) - (n.hasTrait('bloodthirsty') ? 0.22 : 0)) * 100)));
      callingDef = {
        id: 'Prisoner',
        color: '#fb923c',
        rumorSuspMod: 1.0,
        desc: `Locked inside the Town Jail (${daysLeft}d remaining for ${n.jailReason || 'village crimes'} • Rehab Odds: ~${rehabEst}%).`
      };
    } else if (n.isCondemned) {
      callingDef = {
        id: 'Condemned',
        color: '#dc2626',
        rumorSuspMod: 1.0,
        desc: n.formerCalling && n.formerCalling !== 'Drifter'
          ? `Sentenced to execution by Town Trial (stripped of ${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(n.formerCalling) : n.formerCalling} rank).`
          : 'Sentenced to execution by Town Trial — hunted by Guards & accusers.'
      };
    } else if (n.isExiled) {
      callingDef = {
        id: n.isOffMap ? 'Outcast (Outlands)' : 'Outcast',
        color: '#f97316',
        rumorSuspMod: 1.30,
        desc: n.isOffMap
          ? `Banished from Illmanor into the harsh Outlands${n.formerCalling && n.formerCalling !== 'Drifter' ? ` (former ${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(n.formerCalling) : n.formerCalling})` : ''}; may sneak back on dark nights.`
          : (n.formerCalling && n.formerCalling !== 'Drifter'
            ? `Banished beyond the village perimeter (former ${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(n.formerCalling) : n.formerCalling}).`
            : 'Banished beyond the village perimeter to survive on the fringe.')
      };
    }
    const isExposedDark = Boolean(n.exposedDarkTraits && n.exposedDarkTraits.length > 0);
    const coverNote = stage === 'Child'
      ? ''
      : (n.isCondemned
        ? 'Sentence: Execution'
        : (callingDef.rumorSuspMod < 0.99
          ? (isExposedDark ? 'Alibi Cover: 0% (Exposed)' : `Alibi Cover: ${Math.round((1 - callingDef.rumorSuspMod) * 100)}% less rumor susp.`)
          : (callingDef.rumorSuspMod > 1.01
            ? `Outcast Aura: +${Math.round((callingDef.rumorSuspMod - 1) * 100)}% Salem susp.`
            : styleTag)));

    const exposedList = n.exposedDarkTraits || [];
    const activeExpTraitId = (expandedTraitNpcId === n.id && n.traits && n.traits.indexOf(expandedTraitId) !== -1) ? expandedTraitId : '';
    const traitPillsHtml = (n.traits && n.traits.length > 0)
      ? n.traits.map((tid) => {
          const tDef = Sim.TRAITS && Sim.TRAITS[tid];
          if (!tDef) return '';
          const catDef = (Sim.TRAIT_CATEGORIES && Sim.TRAIT_CATEGORIES[tDef.category]) || { pillClass: 'trait-quirk' };
          const isExp = activeExpTraitId === tid;
          const isExposed = exposedList.indexOf(tid) !== -1;
          const expMark = isExposed ? ' <span class="r-badge r-badge-blood" title="Exposed by ✦ Sleuth behavioral profiling">!</span>' : '';
          const fullTip = `${tDef.name}${isExposed ? ' [Exposed]' : ''}\n${tDef.desc}\n(click to ${isExp ? 'collapse' : 'expand'})`;
          return `<button type="button" class="trait-pill-btn ${catDef.pillClass}${isExp ? ' is-expanded' : ''}" data-trait-pill="${tid}" data-tip="${escapeLogHtml(fullTip)}">${escapeLogHtml(tDef.name)}${expMark}</button>`;
        }).join('')
      : '<div class="journal-item">No specialized traits</div>';
    const expandedTraitDef = activeExpTraitId && Sim.TRAITS ? Sim.TRAITS[activeExpTraitId] : null;
    const traitDetailHtml = expandedTraitDef
      ? `<div class="trait-pill-detail"><b>${escapeLogHtml(expandedTraitDef.name)}${exposedList.indexOf(activeExpTraitId) !== -1 ? ' <span class="r-badge r-badge-blood">Exposed</span>' : ''}:</b> ${escapeLogHtml(expandedTraitDef.desc)}</div>`
      : '';

    // Forensic, Council Office, Tribunal & Exile Status Tags
    const tags = [];
    const tagSigs = [];
    const npcCouncilTitle = (App.world && App.world.getCouncilTitle) ? App.world.getCouncilTitle(n.id) : '';
    let councilBannerHtml = '';
    let councilSig = '';
    if (npcCouncilTitle && App.world.council) {
      const cn = App.world.council;
      const tCls = npcCouncilTitle === 'Reeve'
        ? 'tag-council-reeve'
        : (npcCouncilTitle === 'Warden' ? 'tag-council-warden' : 'tag-council-steward');
      const councilDisp = Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(npcCouncilTitle) : npcCouncilTitle;
      tags.push(`<span class="status-tag ${tCls}">[${councilDisp.toUpperCase()}]</span>`);
      tagSigs.push(npcCouncilTitle);
      const seatDesc = npcCouncilTitle === 'Reeve'
        ? `Active Decree: ${escapeLogHtml(cn.decree)} (Term ${cn.termNumber}, Next Election D${cn.nextElectionDay})`
        : (npcCouncilTitle === 'Warden'
          ? `Presides over Guards & Trial Sentencing under ${escapeLogHtml(cn.regime)} (Next Election D${cn.nextElectionDay})`
          : `Presides over Civic Works, Roads & Cemetery Votes under ${escapeLogHtml(cn.regime)} (Next Election D${cn.nextElectionDay})`);
      const borderCol = npcCouncilTitle === 'Reeve' ? '#f59e0b' : (npcCouncilTitle === 'Warden' ? '#3b82f6' : '#10b981');
      councilSig = `${npcCouncilTitle}:${cn.regime}:${cn.decree}:${cn.termNumber}:${cn.nextElectionDay}`;
      councilBannerHtml = `
        <div class="calling-banner" style="border-left-color:${borderCol}; margin-top:4px;">
          <div class="calling-top">
            <span>Council Seat: <b style="color:${borderCol}">[${councilDisp.toUpperCase()}]</b></span>
            <span class="calling-cover">${escapeLogHtml(cn.regime)}</span>
          </div>
          <div class="calling-desc">${seatDesc}</div>
        </div>`;
    }
    if (isExposedDark) {
      tags.push('<span class="status-tag tag-bloodied">Exposed Dark Nature</span>');
      tagSigs.push(`exposed:${exposedList.join(',')}`);
    }
    if (n.bloodiedTimer > 0) {
      tags.push('<span class="status-tag tag-bloodied">Bloodied!</span>');
      tagSigs.push('bloodied');
    } else if (n.washedBloodTimer > 0) {
      tags.push('<span class="status-tag tag-suspect">Faint Washed Blood</span>');
      tagSigs.push('washed');
    }
    if ((n.snuffedLampTimer || 0) > 0) {
      tags.push('<span class="status-tag tag-suspect">Lamp-Oil Soot</span>');
      tagSigs.push('soot');
    }
    if ((n.intoxication || 0) >= 0.50) {
      tags.push('<span class="status-tag tag-suspect">Drunk</span>');
      tagSigs.push('drunk');
    } else if ((n.intoxication || 0) >= 0.30) {
      tags.push('<span class="status-tag tag-investigating">Tipsy</span>');
      tagSigs.push('tipsy');
    }
    if (n.isFrayingSnapRisk && n.isFrayingSnapRisk(App.world, App.npcs)) {
      tags.push('<span class="status-tag tag-condemned">SNAP RISK!</span>');
      tagSigs.push('snaprisk');
    } else if (n.geniusRole && (!n.isBornCorruptGenius || !n.isBornCorruptGenius()) &&
               ((n.psyche !== undefined ? n.psyche : 80) < 20 || (App.world && App.world.tickCount < (n._mentallyExhaustedUntil || 0)))) {
      tags.push('<span class="status-tag tag-investigating">Mentally Exhausted</span>');
      tagSigs.push('exhausted');
    }
    if ((n.foodSicknessTimer || 0) > 0) {
      tags.push('<span class="status-tag tag-bloodied">Food Sickness!</span>');
      tagSigs.push('sick');
    }
    if (App.world && App.world.tickCount < (n._frostwardUntil || 0)) {
      tags.push('<span class="status-tag tag-investigating" style="color:#38bdf8;border-color:#0284c7;">Frostward Tonic</span>');
      tagSigs.push('frostward');
    }
    if (n.isImprisoned) {
      const tpd = 24 * (cfg.TICKS_PER_HOUR || 25);
      const daysLeft = Math.max(0.1, (n.jailTicksRemaining || 0) / tpd).toFixed(1);
      const impTxt = `Imprisoned (${daysLeft}d left)`;
      tags.push(`<span class="status-tag tag-suspect" data-stat="tag-imprisoned">${impTxt}</span>`);
      live.texts['tag-imprisoned'] = impTxt;
      tagSigs.push('imprisoned');
    }
    if (n.isCondemned) {
      tags.push('<span class="status-tag tag-condemned">Condemned!</span>');
      tagSigs.push('condemned');
    }
    if (n.isOffMap) {
      tags.push('<span class="status-tag tag-exiled">Off-Map Outlands</span>');
      tagSigs.push('offmap');
    } else if (n.isExiled) {
      tags.push('<span class="status-tag tag-exiled">Exiled Outcast</span>');
      tagSigs.push('exiled');
    }
    if ((n.witnessedThefts || 0) > 0) {
      const theftTxt = `Witnessed Thefts: ${n.witnessedThefts}/3`;
      tags.push(`<span class="status-tag tag-suspect" data-stat="tag-thefts">${theftTxt}</span>`);
      live.texts['tag-thefts'] = theftTxt;
      tagSigs.push('thefts');
    }
    if ((n.syndicateDebt || 0) > 0) {
      const debtTxt = `Syndicate Debt: ${n.syndicateDebt}`;
      tags.push(`<span class="status-tag tag-suspect" data-stat="tag-synd-debt">${debtTxt}</span>`);
      live.texts['tag-synd-debt'] = debtTxt;
      tagSigs.push(`debt:${n.syndicateDebt}`);
    }
    if (App.world && App.world.tickCount < (n._intimidatedUntil || 0)) {
      tags.push('<span class="status-tag tag-bloodied">Intimidated</span>');
      tagSigs.push('intimidated');
    }
    let feudRival = null;
    if (n.turfFeuds) {
      for (const fId in n.turfFeuds) {
        const fo = App.npcs[Number(fId) - 1];
        if (fo && fo.alive) { feudRival = fo; break; }
      }
    }
    if (feudRival) {
      tags.push(`<span class="status-tag tag-bloodied">Turf Feud: ${feudRival.name}</span>`);
      tagSigs.push(`feud:${feudRival.id}:${feudRival.name}`);
    }
    if (n.investigatingTimer > 0) {
      tags.push('<span class="status-tag tag-investigating">Investigating</span>');
      tagSigs.push('inv');
    }
    if (App.world && App.world.activeCases) {
      for (let ci = 0; ci < App.world.activeCases.length; ci++) {
        const ac = App.world.activeCases[ci];
        if (!ac.resolved && ac.topSuspectId === n.id && ac.topSuspectConf >= 0.25) {
          const psTxt = `Prime Suspect (${Math.round(ac.topSuspectConf * 100)}%)`;
          tags.push(`<span class="status-tag tag-suspect" data-stat="tag-prime-suspect">${psTxt}</span>`);
          live.texts['tag-prime-suspect'] = psTxt;
          tagSigs.push('suspect');
          break;
        }
      }
    }
    const statusTagsHtml = tags.length > 0 ? `<div class="status-tags">${tags.join('')}</div>` : '';
    const maxHpVal = n.maxHp || 100;

    const isPinnedNow = Boolean(App.world && App.world.isPinned && App.world.isPinned(n.id));
    const pinHeaderBtn = n.alive
      ? `<button type="button" class="pin-btn${isPinnedNow ? ' is-pinned' : ''}" data-toggle-pin="${n.id}" title="Pin / unpin on map watchlist">\uD83D\uDCCC ${isPinnedNow ? 'Pinned' : 'Pin'}</button>`
      : '';
    const isFollowingNow = Boolean(App.camera && App.camera.followNpcId === n.id);
    const followHeaderBtn = (n.alive && !n.isOffMap)
      ? `<button type="button" class="pin-btn follow-btn${isFollowingNow ? ' is-following' : ''}" data-toggle-follow="${n.id}" title="Follow villager camera at 2.2x zoom (Hotkey: F)">\uD83C\uDFAF ${isFollowingNow ? 'Following' : 'Follow'}</button>`
      : '';

    const dynastyInfo = (App.world && App.world.getNpcDynastyInfo) ? App.world.getNpcDynastyInfo(n, App.npcs) : null;
    const lineageHtml = dynastyInfo
      ? `<div class="house-lineage-sub">${escapeLogHtml(n.name)} of ${dynastyInfo.estateId > 0 ? `<button type="button" class="npc-link" data-estate-id="${dynastyInfo.estateId}" data-jump-estate="${dynastyInfo.estateId}" style="color:#fde68a;font-weight:700;">${escapeLogHtml(dynastyInfo.houseName)}</button>` : escapeLogHtml(dynastyInfo.houseName)}</div>`
      : '';
    const dynastySig = dynastyInfo ? `${dynastyInfo.estateId || 0}:${dynastyInfo.houseName}` : '';

    // v1.3.0 / v1.8.0b: 3-Band Genius Discipline Summary Card (header + clickable station chips + nowrap mini-grids)
    const geniusRole = n.geniusRole || '';
    const corruptGenius = Boolean(geniusRole && n.isBornCorruptGenius && n.isBornCorruptGenius());
    const exposedCorruptAlchemy = Boolean(n.exposedDarkTraits && n.exposedDarkTraits.indexOf('corrupt_alchemy') !== -1);
    const isDarkCard = corruptGenius || (geniusRole === 'Alchemist' && exposedCorruptAlchemy);
    let geniusBannerHtml = '';
    let geniusSig = '';
    if (geniusRole) {
      const myEstId = (n.homeRoomId > 0 && App.world && App.world.getEstateIdForRoom) ? App.world.getEstateIdForRoom(n.homeRoomId) : 0;
      const T = cfg.TILES;
      const findMatchedStation = (list, tp) => {
        if (!list || !App.world || !App.world.grid) return null;
        let estFallback = null;
        for (let si = 0; si < list.length; si++) {
          const ref = list[si];
          if (!ref || !App.world.inBounds(ref.x, ref.y)) continue;
          const t = App.world.grid[ref.y][ref.x];
          if (!t || t.type !== tp || t.onFire) continue;
          const ownerId = App.world.getSpecialistPropOwnerId ? App.world.getSpecialistPropOwnerId(t) : (t.alchemyOwnerId || t.forgeOwnerId || t.ledgerAuthorId || t.builderId || 0);
          if (ownerId === n.id) return { x: ref.x, y: ref.y, tile: t };
          const stEst = (t.isIndoors && t.roomId > 0 && App.world.getEstateIdForRoom)
            ? App.world.getEstateIdForRoom(t.roomId)
            : (t.alchemyEstateId || t.forgeEstateId || t.ledgerEstateId || 0);
          if (!estFallback && (myEstId === 0 || stEst === 0 || stEst === myEstId)) estFallback = { x: ref.x, y: ref.y, tile: t };
        }
        return estFallback;
      };
      const renderStationChip = (label, st) => st
        ? `<button type="button" class="genius-chip is-built" data-open-prop="${st.x},${st.y}" title="Inspect ${escapeLogHtml(label)}">\u2713 ${escapeLogHtml(label)}</button>`
        : `<span class="genius-chip is-missing" title="${escapeLogHtml(label)} not built yet">\u25CB ${escapeLogHtml(label)}</span>`;
      const renderGridCell = (statKey, label, val) => {
        const num = Number(val) || 0;
        const cls = num === 0 ? 'genius-val is-zero' : 'genius-val';
        live.texts[statKey] = String(num);
        live.classes[statKey] = cls;
        return `<div class="genius-cell"><span class="genius-k">${escapeLogHtml(label)}</span><span class="${cls}" data-stat="${statKey}">${num}</span></div>`;
      };
      const renderFootItem = (statKey, label, val) => {
        const num = Number(val) || 0;
        const cls = num === 0 ? 'genius-foot-val is-zero' : 'genius-foot-val';
        live.texts[statKey] = String(num);
        live.classes[statKey] = cls;
        return `<div class="genius-foot-item"><span class="genius-foot-k">${escapeLogHtml(label)}</span><span class="${cls}" data-stat="${statKey}">${num}</span></div>`;
      };
      const chipKey = (st) => st ? `${st.x},${st.y}` : '0';

      let geniusSubtitle = '';
      let geniusPillText = '';
      let geniusChipsHtml = '';
      let geniusBodyHtml = '';
      let geniusAccent = isDarkCard ? '#fda4af' : '#6ee7b7';
      switch (geniusRole) {
        case 'Blacksmith': {
          const bloomSt = findMatchedStation(App.world && App.world._bloomeries, T.BLOOMERY);
          const anvilSt = findMatchedStation(App.world && App.world._anvils, T.ANVIL);
          const ledgerSt = findMatchedStation(App.world && App.world._forgeLedgers, T.FORGE_LEDGER);
          const hasLeatherBellows = Boolean(((App.world && App.world.stats && App.world.stats.storedLeather) || 0) > 0 || (n.inventory && (n.inventory.curedLeather || 0) > 0));
          geniusSubtitle = corruptGenius ? 'Corrupt Arms Dealer' : 'Master Metallurgist';
          geniusPillText = hasLeatherBellows ? 'Leather Bellows' : 'Solo Forge';
          geniusChipsHtml = `${renderStationChip('Bloomery', bloomSt)}${renderStationChip('Anvil', anvilSt)}${renderStationChip('Ledger', ledgerSt)}`;
          geniusBodyHtml = `<div class="genius-grid cols-3">${renderGridCell('npc-g-ingots', 'Ingots', n.ingotsSmelted || 0)}${renderGridCell('npc-g-gear', 'Gear', n.gearForged || 0)}${renderGridCell('npc-g-ore', 'Ore', (n.inventory && n.inventory.ore) || 0)}</div>`;
          geniusSig = `${geniusRole}:${isDarkCard ? 'C' : 'R'}:${chipKey(bloomSt)}:${chipKey(anvilSt)}:${chipKey(ledgerSt)}:${hasLeatherBellows ? 1 : 0}`;
          break;
        }
        case 'Sleuth': {
          const ledgerSt = findMatchedStation(App.world && App.world._caseLedgers, T.CASE_LEDGER);
          let exposedVillageCount = 0;
          if (App.npcs) {
            for (let ei = 0; ei < App.npcs.length; ei++) {
              const eo = App.npcs[ei];
              if (eo && eo.alive && eo.exposedDarkTraits && eo.exposedDarkTraits.length > 0) exposedVillageCount++;
            }
          }
          let activeLeads = 0;
          if (App.world && App.world.activeCases) {
            for (let ci = 0; ci < App.world.activeCases.length; ci++) {
              const ac = App.world.activeCases[ci];
              if (ac && !ac.resolved && ((ac.investigatedBy && ac.investigatedBy[n.id]) || ac.topSuspectId > 0)) activeLeads++;
            }
          }
          let maxConspPct = 0;
          if (App.world && App.world.societies) {
            for (let si = 0; si < App.world.societies.length; si++) {
              const sc = App.world.societies[si];
              if (sc && sc.active && !sc.dismantled) {
                const p = Math.round((sc.sleuthProgress || 0) * 100);
                if (p > maxConspPct) maxConspPct = p;
              }
            }
          }
          geniusSubtitle = corruptGenius ? 'Corrupt Fixer' : 'Forensic Profiler';
          geniusPillText = maxConspPct > 0 ? `Conspiracy: ${maxConspPct}%` : `Leads ${activeLeads}`;
          geniusChipsHtml = `${renderStationChip('Case Ledger', ledgerSt)}`;
          geniusBodyHtml = `<div class="genius-grid cols-3">${renderGridCell('npc-g-anchored', 'Anchored', n.sleuthCasesAnchored || 0)}${renderGridCell('npc-g-leads', 'Leads', activeLeads)}${renderGridCell('npc-g-exposed', 'Exposed', exposedVillageCount)}</div><div class="genius-foot">${renderFootItem('npc-g-consp', 'Conspiracy %', maxConspPct)}</div>`;
          geniusSig = `${geniusRole}:${isDarkCard ? 'C' : 'R'}:${chipKey(ledgerSt)}:${maxConspPct}`;
          break;
        }
        case 'Cultivator': {
          let myCrops = 0;
          let myPads = 0;
          const ledgerSt = findMatchedStation(App.world && App.world._seedLedgers, T.SEED_LEDGER);
          if (myEstId > 0 && App.world && App.world.grid) {
            for (let gy = 0; gy < App.world.h; gy++) {
              const r = App.world.grid[gy];
              for (let gx = 0; gx < App.world.w; gx++) {
                const tile = r[gx];
                if (tile.type === T.CROP_PLOT && tile.cropEstateId === myEstId) myCrops++;
              }
            }
            if (App.world.paddocks) {
              for (let pi = 0; pi < App.world.paddocks.length; pi++) {
                if (App.world.paddocks[pi].estateId === myEstId) myPads++;
              }
            }
          }
          myCrops = Math.round(myCrops / 9);
          geniusSubtitle = corruptGenius ? 'Dynasty Hoarder' : 'Agronomist';
          geniusPillText = `Harvests ${n.cultivatorHarvests || 0}`;
          geniusChipsHtml = `${renderStationChip('Seed Ledger', ledgerSt)}`;
          geniusBodyHtml = `<div class="genius-grid cols-3">${renderGridCell('npc-g-plots', 'Plots', myCrops)}${renderGridCell('npc-g-pads', 'Paddocks', myPads)}${renderGridCell('npc-g-harvests', 'Harvests', n.cultivatorHarvests || 0)}</div>`;
          geniusSig = `${geniusRole}:${isDarkCard ? 'C' : 'R'}:${chipKey(ledgerSt)}`;
          break;
        }
        case 'Alchemist': {
          const alembicSt = findMatchedStation(App.world && App.world._alembics, T.ALEMBIC);
          const shelfSt = findMatchedStation(App.world && App.world._apothecaryShelves, T.APOTHECARY_SHELF);
          const ledgerSt = findMatchedStation(App.world && App.world._alchemyLedgers, T.ALCHEMY_LEDGER);
          const inv = n.inventory || {};
          const ap = (shelfSt && shelfSt.tile && shelfSt.tile.apothecary) || {};
          const totHerbs = (inv.herbs || 0) + (ap.herbs || 0);
          const totPoultices = (inv.poultice || 0) + (ap.poultice || 0);
          const totFrost = (inv.frostTonic || 0) + (ap.frostTonic || 0);
          const totCalming = (inv.calmingDraught || 0) + (ap.calmingDraught || 0);
          const ls = (ledgerSt && ledgerSt.tile && ledgerSt.tile.alchemyStats) || {};
          const af = (App.world && App.world.alchemyFormulas) || {};
          const unlockedSet = new Set();
          if (ls.discoveredFormulas) {
            for (let fi = 0; fi < ls.discoveredFormulas.length; fi++) unlockedSet.add(ls.discoveredFormulas[fi]);
          }
          for (const fk of ['poultice', 'frostTonic', 'calmingDraught']) {
            if (af[fk]) unlockedSet.add(fk);
          }
          geniusAccent = isDarkCard ? '#fda4af' : '#5eead4';
          geniusSubtitle = isDarkCard ? 'Dark Apothecary' : 'Civic Apothecary';
          geniusPillText = `Tinctures ${unlockedSet.size}/3`;
          geniusChipsHtml = `${renderStationChip('Alembic', alembicSt)}${renderStationChip('Shelf', shelfSt)}${renderStationChip('Formulary', ledgerSt)}`;
          const stockGridHtml = `<div class="genius-grid cols-4">${renderGridCell('npc-g-herbs', 'Herbs', totHerbs)}${renderGridCell('npc-g-poultice', 'Poultice', totPoultices)}${renderGridCell('npc-g-frost', 'Frost', totFrost)}${renderGridCell('npc-g-calm', 'Calm', totCalming)}</div>`;
          const footerHtml = `<div class="genius-divider"></div><div class="genius-footer">${renderFootItem('npc-g-distilled', 'Distilled', n.remediesDistilled || 0)}${renderFootItem('npc-g-mended', 'Mended', ls.livesMended || 0)}${renderFootItem('npc-g-steadied', 'Steadied', ls.psychesStabilized || 0)}</div>`;
          const structAnomaly = (ls.unaccountedNightshade || 0) > 0 || (ls.missingTinctures || 0) > 0 || (n.toxinsBrewed || 0) > 0;
          const showAudit = isDarkCard && (structAnomaly || (n.poisonsSold || 0) > 0 || (inv.nightshade || 0) > 0 || (inv.poisonVial || 0) > 0);
          const auditHtml = showAudit
            ? `<div class="genius-audit-strip">${renderGridCell('npc-g-unacc', 'Nightshade', ls.unaccountedNightshade || 0)}${renderGridCell('npc-g-miss', 'Missing', ls.missingTinctures || 0)}${renderGridCell('npc-g-brewed', 'Brewed', n.toxinsBrewed || 0)}${renderGridCell('npc-g-sold', 'Sold', n.poisonsSold || 0)}</div>`
            : '';
          geniusBodyHtml = `${stockGridHtml}${footerHtml}${auditHtml}`;
          geniusSig = `${geniusRole}:${isDarkCard ? 'C' : 'R'}:${chipKey(alembicSt)}:${chipKey(shelfSt)}:${chipKey(ledgerSt)}:${showAudit ? 1 : 0}`;
          break;
        }
        default: {
          geniusSubtitle = corruptGenius ? 'Corrupt Specialist' : 'Specialist';
          geniusPillText = geniusRole;
          geniusSig = `${geniusRole}:${isDarkCard ? 'C' : 'R'}:def`;
          break;
        }
      }
      live.texts['npc-genius-pill'] = geniusPillText;
      geniusBannerHtml = `
        <div class="genius-banner${isDarkCard ? ' is-corrupt' : ''}">
          <div class="genius-top">
            <div class="genius-head-left">
              <span class="trait-pill tag-genius">\u2726 ${escapeLogHtml(geniusRole)}</span>
              <span class="genius-subtitle" style="color:${geniusAccent};">${geniusSubtitle}</span>
            </div>
            <span class="genius-progress-pill" data-stat="npc-genius-pill">${escapeLogHtml(geniusPillText)}</span>
          </div>
          ${geniusChipsHtml ? `<div class="genius-chips">${geniusChipsHtml}</div>` : ''}
          ${geniusBodyHtml}
        </div>`;
    }

    const psycheVal = Math.max(0, Math.min(100, Math.round(n.psyche !== undefined ? n.psyche : 80)));
    const psycheColor = psycheVal >= 55 ? '#10b981' : (psycheVal >= 25 ? '#f59e0b' : '#ef4444');
    live.texts['npc-psyche-num'] = `${psycheVal}/100`;

    // Populate in-place live values
    live.texts['npc-stage-age'] = `Gen ${n.gen} • ${stage} (${n.ageDays.toFixed(1)}d)`;
    live.texts['npc-faction'] = faction.name;
    live.colors['npc-faction'] = faction.color;
    const npcHomeEid = (n.homeRoomId > 0 && App.world.getEstateIdForRoom)
      ? App.world.getEstateIdForRoom(n.homeRoomId)
      : (n.lodgingEstateId > 0 ? n.lodgingEstateId : 0);
    const npcHomeDisp = (npcHomeEid > 0 && App.world.getEstateDisplayName)
      ? App.world.getEstateDisplayName(npcHomeEid, App.npcs)
      : housing.label;
    live.texts['npc-housing'] = npcHomeDisp;
    live.colors['npc-housing'] = housingColor;
    live.texts['npc-calling-cover'] = coverNote;
    live.texts['npc-calling-desc'] = callingDef.desc;
    live.texts['npc-mood'] = mood;
    live.classes['npc-mood'] = `mood-badge ${moodClass}`;
    live.texts['npc-situation'] = situationReadout;
    live.titles['npc-situation'] = situationReadout;
    const liveActionText = n.carryingCorpse
      ? `Bearing Remains: ${n.carryingCorpse.victimName} → ${n.carryingCorpse.mode === 'to_burial' ? 'Cemetery' : 'Morgue'} (${n.action || ''})`
      : (n.action || '');
    live.texts['npc-action'] = liveActionText;
    live.titles['npc-action'] = liveActionText;
    const traceReady = Boolean(App.world && App.world._intentTrace && App.world._intentTraceNpcId === n.id && App.world._intentTraceCount > 0);
    const traceArr = traceReady ? App.world._intentTrace : null;
    const traceCnt = traceReady ? Math.min(4, App.world._intentTraceCount) : 0;
    for (let pi = 0; pi < 4; pi++) {
      if (pi < traceCnt && traceArr[pi]) {
        const pt = traceArr[pi];
        const statusCls = pt.status === 'selected' ? 'is-selected' : (pt.status === 'blocked' ? 'is-blocked' : 'is-runner');
        const statusTxt = pt.status === 'selected' ? '(selected)' : (pt.status === 'blocked' ? `(blocked: ${pt.reason})` : `(${pt.reason || 'runner-up'})`);
        live.classes[`npc-prov-row-${pi}`] = `intent-prov-row ${statusCls}`;
        live.texts[`npc-prov-lbl-${pi}`] = pt.label || '—';
        live.texts[`npc-prov-score-${pi}`] = String(pt.score | 0);
        live.texts[`npc-prov-meta-${pi}`] = statusTxt;
      } else {
        live.classes[`npc-prov-row-${pi}`] = pi === 0 ? 'intent-prov-row is-empty' : 'intent-prov-row hidden';
        live.texts[`npc-prov-lbl-${pi}`] = pi === 0 ? 'Awaiting next decision tick…' : '';
        live.texts[`npc-prov-score-${pi}`] = '';
        live.texts[`npc-prov-meta-${pi}`] = '';
      }
    }
    live.texts['npc-empathy'] = `${(n.dna.empathy * 100).toFixed(0)}%`;
    live.texts['npc-aggression'] = `${(n.dna.aggression * 100).toFixed(0)}%`;
    live.texts['npc-social'] = `${(n.dna.sociability * 100).toFixed(0)}%`;
    live.texts['npc-caution'] = `${(n.dna.caution * 100).toFixed(0)}%`;
    live.texts['npc-ind'] = `${(n.dna.industriousness * 100).toFixed(0)}%`;
    live.texts['npc-taught'] = `${n.memory.lessonsShared}x`;
    const armorDef = (Sim.CONFIG.ARMOR && Sim.CONFIG.ARMOR[n.armor]) || { name: 'None' };
    const armorTag = n.armor && n.armor !== 'none' ? ` • Armor: ${armorDef.name}` : '';
    live.texts['npc-tool'] = `${toolDef.name} (${toolDef.dmg} dmg)${armorTag}`;
    live.texts['npc-carry-hdr'] = `Carry (${n.totalCarried()}/${n.maxCarry()}):`;
    const rawGameCarry = ((n.inventory.rawMeat || 0) + (n.inventory.rawHide || 0) + (n.inventory.rawFish || 0) + (n.inventory.smokedFish || 0)) > 0
      ? `, ${n.inventory.rawMeat || 0}Rm, ${n.inventory.rawHide || 0}Hd, ${n.inventory.rawFish || 0}Rf, ${n.inventory.smokedFish || 0}Fi`
      : '';
    const t2Carry = ((n.inventory.ore || 0) + (n.inventory.ingot || 0) + (n.inventory.hardwood || 0) + (n.inventory.ashlar || 0)) > 0
      ? `, ${n.inventory.ore || 0}O, ${n.inventory.ingot || 0}I, ${n.inventory.hardwood || 0}Hw, ${n.inventory.ashlar || 0}Ash`
      : '';
    live.texts['npc-carry-vals'] = `${n.inventory.berries}B, ${n.inventory.rations}R, ${n.inventory.grain || 0}Gr, ${n.inventory.smokedMeat || 0}Mt, ${n.inventory.curedLeather || 0}Lth${rawGameCarry}, ${n.inventory.wood}W, ${n.inventory.stone}S${t2Carry}`;

    const isBloodlustSatedNow = Boolean(App.world && App.world.tickCount < (n._bloodlustSatedUntil || 0));
    const showHunterRow = n.calling === 'Hunter' || (n.huntsCompleted || 0) > 0 || (n.fishCaught || 0) > 0 || isBloodlustSatedNow;
    const huntRowText = showHunterRow
      ? `Hunts: ${n.huntsCompleted || 0} • Fish: ${n.fishCaught || 0}${isBloodlustSatedNow ? ' • Bloodlust Sated' : ''}`
      : '';
    live.texts['npc-hunt-stat'] = huntRowText;

    const npcProp = n.alive ? findPropForNpc(n) : null;
    const standingProp = (n.alive && !n.isOffMap) ? getInteractivePropAt(n.x, n.y) : null;
    const shortcutBtns = [];
    if (standingProp) {
      shortcutBtns.push(`<button type="button" class="prop-quick-btn" data-open-prop="${n.x},${n.y}">\uD83D\uDCD6 Read Ledger / Prop</button>`);
    }
    if (npcProp && (!standingProp || standingProp.x !== npcProp.x || standingProp.y !== npcProp.y)) {
      shortcutBtns.push(`<button type="button" class="prop-quick-btn" data-open-prop="${npcProp.x},${npcProp.y}">${npcProp.label}</button>`);
    }
    const propShortcutsHtml = shortcutBtns.length > 0 ? `<div class="npc-prop-shortcuts">${shortcutBtns.join('')}</div>` : '';
    const propShortcutSig = `${standingProp ? `${standingProp.kind}@${n.x},${n.y}` : ''}:${npcProp ? `${npcProp.x},${npcProp.y}` : ''}`;

    const npcSoc = (n.societyId > 0 && App.world && App.world.getSocietyById) ? App.world.getSocietyById(n.societyId) : null;
    const societySig = npcSoc ? `${npcSoc.id}:${n.societyRank}:${n.societyExposed ? 1 : 0}:${npcSoc.hqX},${npcSoc.hqY}` : '0';
    let societyBannerHtml = '';
    if (npcSoc) {
      const isSynd = npcSoc.type === 'syndicate';
      const cls = isSynd ? 'is-syndicate' : 'is-cult';
      const visText = n.societyExposed ? 'Exposed' : 'Hidden';
      const rankText = (n.societyRank === 'leader' || npcSoc.leaderId === n.id) ? 'Ringleader' : 'Member';
      societyBannerHtml = `<div class="society-banner ${cls}"><span><b>${isSynd ? 'Syndicate' : 'Cult'}:</b> ${escapeLogHtml(npcSoc.name)} (${rankText} • ${visText})</span><button type="button" class="prop-quick-btn" data-open-prop="${npcSoc.hqX},${npcSoc.hqY}">Jump to HQ</button></div>`;
    }

    let sectorLeadKey = '';
    let sectorLeadTitle = '';
    if (App.world && App.world.getSectorManagerNpc) {
      const secList = ['security', 'food', 'industry', 'culture'];
      for (let si = 0; si < secList.length; si++) {
        const sk = secList[si];
        const mgr = App.world.getSectorManagerNpc(sk, App.npcs);
        if (mgr && mgr.id === n.id) {
          sectorLeadKey = sk;
          sectorLeadTitle = sk === 'security' ? 'Watch Captain' : (sk === 'food' ? 'Quartermaster' : (sk === 'culture' ? 'Ringleader' : 'Foreman'));
          break;
        }
      }
    }
    const sectorLeadSig = sectorLeadKey ? `${sectorLeadKey}:${sectorLeadTitle}` : '';
    const sectorLeadBadgeHtml = sectorLeadKey
      ? `<span class="sector-lead-badge sector-${sectorLeadKey}" data-tip="Sector Lead: ${escapeLogHtml(sectorLeadTitle)}&#10;Issues autonomous sector directives that boost matching villager jobs.">\u2605 ${escapeLogHtml(sectorLeadTitle)}</span>`
      : '';

    const activeNpcTab = (npcInspectorTab === 'social' || npcInspectorTab === 'mind') ? npcInspectorTab : 'overview';
    const structKey = [
      entityKey,
      fcSec.structSig,
      visTab ? '1' : '0',
      activeNpcTab,
      activeExpTraitId,
      sectorLeadSig,
      n.name,
      n.color,
      n.alive ? '1' : '0',
      n.gen,
      stage,
      isPinnedNow ? '1' : '0',
      isFollowingNow ? '1' : '0',
      npcHomeEid,
      propShortcutSig,
      dynastySig,
      geniusSig,
      societySig,
      callingDef.id,
      callingDef.color,
      n.specialGuestId || '',
      ((n.incapacitatedUntil || 0) > (App.world.tickCount || 0)) ? '1' : '0',
      n.petId || 0,
      councilSig,
      showHunterRow ? '1' : '0',
      isBloodlustSatedNow ? '1' : '0',
      n.traits ? n.traits.join(',') : '',
      tagSigs.join(','),
      partnerSig,
      bestFriend ? `${bestFriend.id}:${bestFriend.name}` : '0',
      worstGrudge ? `${worstGrudge.id}:${worstGrudge.name}` : '0',
      vendTarget ? `${vendTarget.id}:${vendTarget.name}:${vendTarget.alive}` : '0',
      parentsSig,
      kidsSig,
      journalSig
    ].join('|');

    const callingDispText = (() => {
      const disp = (Sim.getCallingDisplayName && Sim.CALLINGS && Sim.CALLINGS[callingDef.id]) ? Sim.getCallingDisplayName(callingDef.id) : callingDef.id;
      return (callingDef.isGeniusCalling || (n.geniusRole && callingDef.id === n.geniusRole)) ? `\u2726 ${disp}` : (stage === 'Elder' ? `Elder ${disp}` : disp);
    })();
    const funVal = Math.round(n.fun ?? 65);
    const funColor = funVal >= 75 ? '#34d399' : (funVal < 25 ? '#f43f5e' : '#f472b6');

    let npcTabBodyHtml = '';
    if (activeNpcTab === 'social') {
      npcTabBodyHtml = `
        <div class="npc-tab-pane">
          <div style="margin: 2px 0 4px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Closest Bonds &amp; Social Ledger</div>
          <div class="meta-grid" style="margin-top:2px;">
            <div class="meta-box">Partner: ${partnerHtml}</div>
            <div class="meta-box">Best Friend: ${bestFriendHtml}</div>
            ${parentsHtml}
            ${kidsHtml}
            <div class="meta-box" style="grid-column: span 2;">Worst Grudge: ${worstGrudgeHtml}</div>
            ${vendettaHtml}
          </div>
          <div style="margin: 8px 0 4px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Personal Life Journal</div>
          <div class="journal-list">${journalEntries}</div>
        </div>`;
    } else if (activeNpcTab === 'mind') {
      npcTabBodyHtml = `
        <div class="npc-tab-pane">
          <div style="margin: 2px 0 3px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Learned Trauma &amp; DNA</div>
          <div class="vitals-grid-2col">
            ${renderBarHtml(live, 'fire', 'Fire Fear', n.memory.fireFear * 100, '#f59e0b')}
            ${renderBarHtml(live, 'cold', 'Cold Prep', n.memory.coldFear * 100, '#38bdf8')}
            ${renderBarHtml(live, 'rot', 'Rot Know.', n.memory.rotAwareness * 100, '#a855f7')}
            ${renderBarHtml(live, 'spoil', 'Spoil Know.', n.memory.spoilAwareness * 100, '#ec4899')}
          </div>
          <div class="meta-grid" style="margin-top:6px;">
            <div class="meta-box">Empathy: <b data-stat="npc-empathy">${(n.dna.empathy * 100).toFixed(0)}%</b></div>
            <div class="meta-box">Aggression: <b data-stat="npc-aggression">${(n.dna.aggression * 100).toFixed(0)}%</b></div>
            <div class="meta-box">Social: <b data-stat="npc-social">${(n.dna.sociability * 100).toFixed(0)}%</b> • Caut: <b data-stat="npc-caution">${(n.dna.caution * 100).toFixed(0)}%</b></div>
            <div class="meta-box">Ind: <b data-stat="npc-ind">${(n.dna.industriousness * 100).toFixed(0)}%</b> • Taught: <b data-stat="npc-taught">${n.memory.lessonsShared}x</b></div>
            <div class="meta-box" style="grid-column: span 2;">Tool: <b data-stat="npc-tool" style="color:#fbbf24">${escapeLogHtml(live.texts['npc-tool'])}</b> • <span data-stat="npc-carry-hdr">${escapeLogHtml(live.texts['npc-carry-hdr'])}</span> <b data-stat="npc-carry-vals">${escapeLogHtml(live.texts['npc-carry-vals'])}</b></div>
            ${showHunterRow ? `<div class="meta-box" style="grid-column: span 2; border-left: 2px solid ${isBloodlustSatedNow ? '#22c55e' : '#ea580c'};"><b data-stat="npc-hunt-stat" style="color:${isBloodlustSatedNow ? '#86efac' : '#fdba74'}">${escapeLogHtml(huntRowText)}</b></div>` : ''}
            ${(() => {
              const pet = (Sim.Pets && Sim.Pets.getPetForNpc) ? Sim.Pets.getPetForNpc(App.world, n) : null;
              if (!pet) return '';
              const pCol = (Sim.Pets.PET_TRAITS && Sim.Pets.PET_TRAITS[pet.trait]) ? Sim.Pets.PET_TRAITS[pet.trait].color : '#facc15';
              return `<div class="meta-box" style="grid-column: span 2; border-left: 2px solid ${pCol};">Companion: <b style="color:${pCol}">${escapeLogHtml(pet.species)} (${escapeLogHtml(pet.trait)})</b></div>`;
            })()}
          </div>
        </div>`;
    } else {
      npcTabBodyHtml = `
        <div class="npc-tab-pane">
          <div class="vitals-grid-2col">
            ${renderBarHtml(live, 'hp', `HP ${Math.max(0, Math.ceil(n.hp))}/${maxHpVal}`, (n.hp / maxHpVal) * 100, '#ef4444')}
            ${renderBarHtml(live, 'warmth', 'Warmth', n.warmth, '#f97316')}
            ${renderBarHtml(live, 'hunger', 'Hunger', n.hunger, '#22c55e')}
            ${renderBarHtml(live, 'psyche', `Psyche ${psycheVal}`, psycheVal, psycheColor)}
            <div class="vitals-span-2">${renderBarHtml(live, 'fun', `Fun (${funVal}/100)`, Math.max(0, Math.min(100, funVal)), funColor)}</div>
          </div>
          <div style="margin: 5px 0 2px; font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">Traits &amp; Secret Nature (${n.traits ? n.traits.length : 0})</div>
          <div class="trait-pills-wrap">${traitPillsHtml}</div>
          ${traitDetailHtml}
          ${councilBannerHtml}
          ${geniusBannerHtml}
          ${societyBannerHtml}
          ${statusTagsHtml}
          <details class="intent-prov-box">
            <summary>Intent Provenance</summary>
            <div class="intent-prov-list">
              <div class="intent-prov-row is-empty" data-stat="npc-prov-row-0"><span class="intent-prov-lbl" data-stat="npc-prov-lbl-0">Awaiting next decision tick…</span><span class="intent-prov-score" data-stat="npc-prov-score-0"></span><span class="intent-prov-meta" data-stat="npc-prov-meta-0"></span></div>
              <div class="intent-prov-row hidden" data-stat="npc-prov-row-1"><span class="intent-prov-lbl" data-stat="npc-prov-lbl-1"></span><span class="intent-prov-score" data-stat="npc-prov-score-1"></span><span class="intent-prov-meta" data-stat="npc-prov-meta-1"></span></div>
              <div class="intent-prov-row hidden" data-stat="npc-prov-row-2"><span class="intent-prov-lbl" data-stat="npc-prov-lbl-2"></span><span class="intent-prov-score" data-stat="npc-prov-score-2"></span><span class="intent-prov-meta" data-stat="npc-prov-meta-2"></span></div>
              <div class="intent-prov-row hidden" data-stat="npc-prov-row-3"><span class="intent-prov-lbl" data-stat="npc-prov-lbl-3"></span><span class="intent-prov-score" data-stat="npc-prov-score-3"></span><span class="intent-prov-meta" data-stat="npc-prov-meta-3"></span></div>
            </div>
          </details>
        </div>`;
    }

    setPanelHtml(inspectorEl, `${forecastBanner}
      <div class="npc-header-with-portrait">
        <div class="npc-portrait-frame">
          <canvas id="npc-portrait-canvas" class="npc-portrait-canvas" width="64" height="64"></canvas>
        </div>
        <div class="npc-header-meta">
          <div class="npc-card-header">
            <span class="npc-header-name-wrap" data-rename-wrap="${n.id}">
              <span class="npc-name" data-action="rename-title" data-npc-id="${n.id}" style="color:${n.color}" title="${escapeLogHtml(n.name)} — Double-click or click ✎ to rename">${escapeLogHtml(n.name)} ${n.alive ? '' : '(Deceased)'}</span>
              <button type="button" class="rename-inline-btn" data-action="start-rename" data-npc-id="${n.id}" title="Rename villager">&#9998;</button>
            </span>
            <span class="npc-header-actions">
              ${(n.alive && !n.isOffMap) ? (() => {
                const cdTicks = (App.world && App.world.getDivineSmiteCooldownTicks) ? App.world.getDivineSmiteCooldownTicks() : 0;
                const cdDays = Math.ceil(cdTicks / ((cfg && cfg.TICKS_PER_DAY) || 840));
                return `<button type="button" class="inspector-smite-btn" data-action="divine-smite" data-npc-id="${n.id}" ${cdTicks > 0 ? 'disabled' : ''} title="${cdTicks > 0 ? `Divine Smite on cooldown (${cdDays}d left)` : 'Strike down with Divine Smite (15d CD, non-murder)'}">\u26A1${cdTicks > 0 ? ` ${cdDays}d` : ' Smite'}</button>`;
              })() : ''}
              ${followHeaderBtn}
              ${pinHeaderBtn}
            </span>
          </div>
          <div class="npc-meta-line">
            <span class="stage-badge ${stageClass}" data-stat="npc-stage-age">Gen ${n.gen} • ${stage} (${n.ageDays.toFixed(1)}d)</span>
          </div>
          <div class="npc-meta-line">
            <span title="${escapeLogHtml((faction && faction.name) || 'Unaligned')}">Clan: <b data-stat="npc-faction" style="color:${faction.color}">${escapeLogHtml((faction && faction.name) || 'Unaligned')}</b></span>
            <span title="${escapeLogHtml(npcHomeDisp)}">${npcHomeEid > 0
              ? `<button type="button" class="npc-estate-jump-btn" data-jump-estate="${npcHomeEid}" title="Inspect ${escapeLogHtml(npcHomeDisp)}"><b data-stat="npc-housing" style="color:${housingColor}">${escapeLogHtml(npcHomeDisp)}</b></button>`
              : `<b data-stat="npc-housing" style="color:${housingColor}">${housing.label}</b>`}</span>
          </div>
        </div>
      </div>
      ${lineageHtml}
      ${propShortcutsHtml}
      <div class="calling-banner" style="border-left-color:${callingDef.color}">
        <div class="calling-top">
          <span class="calling-title-group">Calling: <b style="color:${callingDef.color}">${callingDispText}</b>${sectorLeadBadgeHtml}${(() => {
            if (!n.isSpecialGuest || !Sim.SpecialAbilities) return '';
            const ab = Sim.SpecialAbilities.getSignatureAbility(n);
            if (!ab) return '';
            const incNow = App.world && (n.incapacitatedUntil || 0) > (App.world.tickCount || 0);
            return ` <span class="guest-ability-pill" title="${escapeLogHtml(ab.desc)}">\u2605 ${escapeLogHtml(ab.name)}</span>${incNow ? ' <span class="guest-incap-pill">Incapacitated</span>' : ''}`;
          })()}</span>
          <span data-stat="npc-calling-cover" style="font-size:10px; color:#94a3b8;">${coverNote}</span>
        </div>
        <div class="calling-desc" data-stat="npc-calling-desc" title="${escapeLogHtml(callingDef.desc)}">${callingDef.desc}</div>
      </div>
      <div class="mood-row">
        <span class="mood-badge ${moodClass}" data-stat="npc-mood">${mood}</span>
        <span class="situation-text" data-stat="npc-situation" title="${escapeLogHtml(situationReadout)}">${escapeLogHtml(situationReadout)}</span>
      </div>
      <div class="npc-action" data-stat="npc-action" title="${escapeLogHtml(liveActionText)}" style="margin-bottom:5px;">${escapeLogHtml(liveActionText)}</div>
      <div class="npc-subtabs" role="tablist" aria-label="NPC Inspector sections">
        <button type="button" role="tab" aria-selected="${activeNpcTab === 'overview'}" class="npc-subtab-btn${activeNpcTab === 'overview' ? ' active' : ''}" data-npc-subtab="overview">Overview</button>
        <button type="button" role="tab" aria-selected="${activeNpcTab === 'social'}" class="npc-subtab-btn${activeNpcTab === 'social' ? ' active' : ''}" data-npc-subtab="social">Social &amp; Journal</button>
        <button type="button" role="tab" aria-selected="${activeNpcTab === 'mind'}" class="npc-subtab-btn${activeNpcTab === 'mind' ? ' active' : ''}" data-npc-subtab="mind">Mind &amp; Gear</button>
      </div>
      ${npcTabBodyHtml}
    `, visCls, { entityKey, structKey, live });
    syncInspectorPortrait(inspectorEl, n, App.world, faction.color || '', npcCouncilTitle || '');
  }

  const civicFunStatusEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('civic-fun-status') : null;
  let civicFunStatusTimer = null;
  function showCivicFunStatus(msg, tone = 'warn') {
    if (!civicFunStatusEl) return;
    civicFunStatusEl.textContent = msg;
    civicFunStatusEl.classList.remove('hidden', 'is-error', 'is-warn');
    civicFunStatusEl.classList.add(tone === 'error' ? 'is-error' : 'is-warn');
    if (civicFunStatusTimer) clearTimeout(civicFunStatusTimer);
    civicFunStatusTimer = setTimeout(() => {
      civicFunStatusEl.classList.add('hidden');
    }, 3200);
  }
  App.showCivicFunStatus = showCivicFunStatus;

  let decorPillEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('decor-pill') : null;
  let decorDrawerBtnEl = null;
  if (civicFunListEl && cfg.PLACEABLES) {
    const corePlaceables = cfg.PLACEABLES.filter((p) => p.category !== 'decor');
    const decorPlaceables = cfg.PLACEABLES.filter((p) => p.category === 'decor');
    civicFunListEl.innerHTML = corePlaceables.map((p) => (
      `<button type="button" class="civic-place-btn" data-place-kind="${p.id}" data-tip="${escapeLogHtml(p.name)} — ${p.cost} Civic Marks&#10;${escapeLogHtml(p.desc)} (${p.w}x${p.h})">` +
      `<span class="cpb-icon">${p.icon}</span><span class="cpb-name">${escapeLogHtml(p.shortName)}</span>` +
      `<span class="cpb-count">0/${p.maxCount || '\u221e'}</span><span class="cpb-cost">&#129689;${p.cost}</span>` +
      `</button>`
    )).join('') +
    `<button type="button" class="civic-place-btn is-move" data-place-kind="move" data-tip="Move Prop — Free (0 Civic Marks)&#10;Relocate any player-placed civic or fun prop with zero cost."><span class="cpb-icon">&#9995;</span><span class="cpb-name">Move</span><span class="cpb-cost">Free</span></button>` +
    `<button type="button" class="civic-place-btn is-demolish" data-place-kind="demolish" data-tip="Refund / Demolish — +50% Civic Marks&#10;Remove a player-placed civic or fun prop and recover half its cost."><span class="cpb-icon">&#128296;</span><span class="cpb-name">Refund</span><span class="cpb-cost">50%</span></button>`;
    if (decorListEl) {
      decorListEl.innerHTML = decorPlaceables.map((p) => (
        `<button type="button" class="civic-place-btn is-decor-item" data-place-kind="${p.id}" data-tip="${escapeLogHtml(p.name)} — ${p.cost === 0 ? 'Free' : `${p.cost} Civic Marks`}&#10;${escapeLogHtml(p.desc)}">` +
        `<span class="cpb-icon">${p.icon}</span><span class="cpb-name">${escapeLogHtml(p.shortName)}</span>` +
        `<span class="cpb-count">0</span><span class="cpb-cost">${p.cost === 0 ? 'Free' : `&#129689;${p.cost}`}</span>` +
        `</button>`
      )).join('') +
      `<button type="button" class="civic-place-btn is-decor-item is-remove-decor" data-place-kind="remove_decor" data-tip="Remove Decor — Box-Drag Tool&#10;Click and drag a rectangle to remove cosmetic decor and fences inside the box. Never deletes houses, walls, roads, or civic structures.">` +
      `<span class="cpb-icon">&#129529;</span><span class="cpb-name">Remove Decor</span><span class="cpb-cost">Box</span>` +
      `</button>`;
    }
    decorDrawerBtnEl = decorPillEl || ((typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-decor-drawer') : null);
  }

  function toggleDecorDrawer(force) {
    const next = (typeof force === 'boolean') ? force : !App.decorDrawerOpen;
    App.decorDrawerOpen = next;
    if (decorDrawerEl && decorDrawerEl.classList) {
      decorDrawerEl.classList.toggle('hidden', !next);
    }
    if (next) {
      if (civicFunBarEl && civicFunBarEl.classList) civicFunBarEl.classList.add('hidden');
      App.zoningTool = '';
      const zb = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('zoning-bar') : null;
      if (zb && zb.classList) zb.classList.add('hidden');
      if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
      const db = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('decrees-bar') : null;
      if (db && db.classList) db.classList.add('hidden');
      App.playerActionTool = '';
      if (App.syncDecreesToolbarUi) App.syncDecreesToolbarUi();
    }
    syncPlacementToolbarUi();
    return next;
  }
  App.toggleDecorDrawer = toggleDecorDrawer;

  function syncPlacementToolbarUi() {
    if (!civicFunListEl) return;
    const marks = (App.world && App.world.civicMarks) || 0;
    let curTool = App.placementTool || '';
    if (curTool !== 'move') {
      App.movingPropId = 0;
    } else if (App.movingPropId > 0 && (!App.world || !App.world.getPlayerPropById || !App.world.getPlayerPropById(App.movingPropId))) {
      App.movingPropId = 0;
    }
    if (curTool && curTool !== 'demolish' && curTool !== 'move' && curTool !== 'remove_decor' && App.world && App.world.getPlaceableDef) {
      const curDef = App.world.getPlaceableDef(curTool);
      const curCount = (curDef && App.world.countPlayerPropsByKind) ? App.world.countPlayerPropsByKind(curTool) : 0;
      const curCost = (curDef && App.world.getEffectivePlaceableCost) ? App.world.getEffectivePlaceableCost(curTool) : (curDef ? curDef.cost : 0);
      if (!curDef || marks < curCost || (curDef.maxCount && curCount >= curDef.maxCount)) {
        curTool = '';
        App.placementTool = '';
      }
    }
    const roots = [];
    if (civicFunBarEl) roots.push(civicFunBarEl);
    else roots.push(civicFunListEl);
    if (decorDrawerEl && (!civicFunBarEl || decorDrawerEl !== civicFunBarEl)) roots.push(decorDrawerEl);
    let decorToolActive = false;
    let coreToolActive = false;
    for (let ri = 0; ri < roots.length; ri++) {
      const rootEl = roots[ri];
      if (!rootEl || !rootEl.querySelectorAll) continue;
      rootEl.querySelectorAll('[data-place-kind]').forEach((btn) => {
        const k = btn.dataset.placeKind;
        const isActive = k === curTool;
        btn.classList.toggle('active', isActive);
        if (k === 'remove_decor') {
          if (isActive) decorToolActive = true;
          return;
        }
        if (k === 'demolish' || k === 'move') {
          if (isActive) coreToolActive = true;
          return;
        }
        if (App.world && App.world.getPlaceableDef) {
          const def = App.world.getPlaceableDef(k);
          if (!def) return;
          if (isActive) {
            if (def.category === 'decor') decorToolActive = true;
            else coreToolActive = true;
          }
          const cur = App.world.countPlayerPropsByKind ? App.world.countPlayerPropsByKind(k) : 0;
          const max = def.maxCount || 0;
          const reqFlag = def.requiresUnlockFlag || '';
          const flagLocked = Boolean(reqFlag && !App.world[reqFlag]);
          if (btn.classList && reqFlag) btn.classList.toggle('hidden', flagLocked);
          const effCost = App.world.getEffectivePlaceableCost ? App.world.getEffectivePlaceableCost(k) : def.cost;
          const atCap = Boolean(max > 0 && cur >= max);
          const unaff = marks < effCost;
          btn.classList.toggle('at-cap', atCap);
          btn.classList.toggle('unaffordable', !atCap && unaff);
          const cntEl = btn.querySelector('.cpb-count');
          if (cntEl) cntEl.textContent = max > 0 ? `${cur}/${max}` : `${cur}`;
          const costEl = btn.querySelector('.cpb-cost');
          if (costEl) costEl.textContent = effCost === 0 ? 'Free' : `\uD83E\uDE99${effCost}`;
          const nextTitle = def.category === 'decor'
            ? `${def.name} — ${effCost === 0 ? 'Free' : `${effCost} Civic Marks`}\n${def.desc} (${def.walkable ? 'Walkable' : 'Solid'} • Placed: ${cur})${unaff ? ` [Need ${effCost - marks} more Marks]` : ''}`
            : (() => {
              const auraNote = def.funAura > 0 ? ' • 35%/0% aura within 6 tiles of same type' : '';
              const statusNote = atCap
                ? ' [LIMIT REACHED — Refund one to relocate]'
                : (unaff ? ` [Need ${effCost - marks} more Marks]` : (effCost === 0 ? ' [FREE — Frontier Grounds perk!]' : ''));
              return `${def.name} — ${effCost === 0 ? 'Free' : `${effCost} Civic Marks`}\n${def.desc} (${def.w}\u00d7${def.h} • Placed: ${max > 0 ? `${cur}/${max}` : cur}${auraNote})${statusNote}`;
            })();
          if (btn.dataset && btn.dataset._nativeTitle !== undefined) {
            btn.dataset._nativeTitle = nextTitle;
          } else {
            btn.setAttribute('data-tip', nextTitle);
          }
        }
      });
    }
    if (civicFunPillEl && civicFunPillEl.classList) {
      const civicOpen = Boolean(civicFunBarEl && civicFunBarEl.classList && !civicFunBarEl.classList.contains('hidden'));
      civicFunPillEl.classList.toggle('active', civicOpen || coreToolActive);
    }
    if (!decorPillEl && typeof document !== 'undefined' && document.getElementById) {
      decorPillEl = document.getElementById('decor-pill');
    }
    const targetDecorBtn = decorPillEl || decorDrawerBtnEl;
    if (targetDecorBtn) {
      const open = Boolean(App.decorDrawerOpen);
      targetDecorBtn.classList.toggle('active', open);
      targetDecorBtn.classList.toggle('has-active-tool', decorToolActive);
      if (targetDecorBtn.setAttribute) {
        targetDecorBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
    }
  }
  App.syncPlacementToolbarUi = syncPlacementToolbarUi;

  if (civicFunPillEl && civicFunBarEl) {
    civicFunPillEl.addEventListener('click', () => {
      civicFunBarEl.classList.toggle('hidden');
      if (!civicFunBarEl.classList.contains('hidden')) {
        App.decorDrawerOpen = false;
        if (decorDrawerEl && decorDrawerEl.classList) decorDrawerEl.classList.add('hidden');
        App.zoningTool = '';
        const zb = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('zoning-bar') : null;
        if (zb) zb.classList.add('hidden');
        if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
        const db = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('decrees-bar') : null;
        if (db) db.classList.add('hidden');
        App.playerActionTool = '';
        if (App.syncDecreesToolbarUi) App.syncDecreesToolbarUi();
      }
      syncPlacementToolbarUi();
    });
  }
  if (decorPillEl) {
    decorPillEl.addEventListener('click', () => {
      toggleDecorDrawer();
    });
  }

  // --- v2.8.0: District Zoning ("Town-Planning Brush") & Survey Banner UI ---
  const zoningPillEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('zoning-pill') : null;
  const zoningBarEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('zoning-bar') : null;
  const decreesPillEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('decrees-pill') : null;
  const decreesBarEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('decrees-bar') : null;
  const btnDecreeTavernEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-decree-tavern') : null;
  const btnDecreeBellEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-decree-bell') : null;
  const btnDecreePatrolEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-decree-patrol') : null;
  const btnActionCoinEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-action-coin') : null;
  const btnActionSmiteEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-action-smite') : null;
  const btnDecreesHideEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-decrees-hide') : null;

  function formatDecreeCd(ticks) {
    if (!ticks || ticks <= 0) return '';
    const tpd = (cfg && cfg.TICKS_PER_DAY) || 840;
    const days = Math.ceil(ticks / tpd);
    return `(${days}d)`;
  }

  function syncDecreesToolbarUi() {
    const w = App.world;
    const now = (w && w.tickCount) || 0;
    const d = (w && w.playerDecrees) || null;
    const curTool = App.playerActionTool || '';
    const open = decreesBarEl ? !decreesBarEl.classList.contains('hidden') : false;
    if (decreesPillEl) decreesPillEl.classList.toggle('active', open || Boolean(curTool));

    const tavCd = d ? Math.max(0, (d.tavernRoundCooldownUntil || 0) - now) : 0;
    const bellCd = d ? Math.max(0, (d.plazaBellCooldownUntil || 0) - now) : 0;
    const patCd = d ? Math.max(0, (d.patrolSurgeCooldownUntil || 0) - now) : 0;
    const coinCd = w ? Math.max(0, (w.coinTossCooldownUntil || 0) - now) : 0;
    const smiteCd = (w && w.getDivineSmiteCooldownTicks) ? w.getDivineSmiteCooldownTicks() : 0;

    const upd = (btn, cdId, cdTicks, toolName) => {
      if (!btn) return;
      btn.disabled = cdTicks > 0;
      btn.classList.toggle('active', Boolean(toolName && curTool === toolName && cdTicks <= 0));
      const cdEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById(cdId) : null;
      if (cdEl) cdEl.textContent = formatDecreeCd(cdTicks);
    };
    upd(btnDecreeTavernEl, 'cd-decree-tavern', tavCd, '');
    const hasTavern = Boolean(w && w.tavern && w.tavernEstateId > 0);
    if (btnDecreeTavernEl) {
      if (!hasTavern) {
        btnDecreeTavernEl.disabled = true;
        btnDecreeTavernEl.title = 'Build the Tavern first before buying a round for the village.';
        const cdTavEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('cd-decree-tavern') : null;
        if (cdTavEl) cdTavEl.textContent = '(No Tavern)';
      } else {
        btnDecreeTavernEl.title = 'Buy a free round at the Tavern (4d cooldown)';
      }
    }
    upd(btnDecreeBellEl, 'cd-decree-bell', bellCd, '');
    upd(btnDecreePatrolEl, 'cd-decree-patrol', patCd, 'patrol_surge');
    upd(btnActionCoinEl, 'cd-action-coin', coinCd, 'coin');
    upd(btnActionSmiteEl, 'cd-action-smite', smiteCd, 'smite');
  }
  App.syncDecreesToolbarUi = syncDecreesToolbarUi;

  if (decreesPillEl && decreesBarEl) {
    decreesPillEl.addEventListener('click', () => {
      const opening = decreesBarEl.classList.contains('hidden');
      decreesBarEl.classList.toggle('hidden', !opening);
      if (opening) {
        if (zoningBarEl) zoningBarEl.classList.add('hidden');
        if (civicFunBarEl) civicFunBarEl.classList.add('hidden');
        App.decorDrawerOpen = false;
        if (decorDrawerEl && decorDrawerEl.classList) decorDrawerEl.classList.add('hidden');
        App.zoningTool = '';
        App.placementTool = '';
        if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
        if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
      } else {
        App.playerActionTool = '';
      }
      syncDecreesToolbarUi();
    });
  }
  if (btnDecreesHideEl && decreesBarEl) {
    btnDecreesHideEl.addEventListener('click', () => {
      decreesBarEl.classList.add('hidden');
      App.playerActionTool = '';
      syncDecreesToolbarUi();
    });
  }
  if (btnDecreeTavernEl) {
    btnDecreeTavernEl.addEventListener('click', () => {
      if (!App.world || !App.world.enactTavernRoundDecree) return;
      const res = App.world.enactTavernRoundDecree(App.npcs, App.addLog);
      if (res && res.ok && Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('tavern_cheer');
      syncDecreesToolbarUi();
    });
  }
  if (btnDecreeBellEl) {
    btnDecreeBellEl.addEventListener('click', () => {
      if (!App.world || !App.world.enactPlazaBellDecree) return;
      const res = App.world.enactPlazaBellDecree(App.npcs, App.addLog);
      if (res && res.ok && Sim.Audio && Sim.Audio.playUiSfx) Sim.Audio.playUiSfx('plaza_bell');
      syncDecreesToolbarUi();
    });
  }
  const toggleActionTool = (name) => {
    App.playerActionTool = App.playerActionTool === name ? '' : name;
    if (App.playerActionTool) {
      App.zoningTool = '';
      App.placementTool = '';
      if (App.syncZoningToolbarUi) App.syncZoningToolbarUi();
      if (App.syncPlacementToolbarUi) App.syncPlacementToolbarUi();
    }
    syncDecreesToolbarUi();
  };
  if (btnDecreePatrolEl) btnDecreePatrolEl.addEventListener('click', () => toggleActionTool('patrol_surge'));
  if (btnActionCoinEl) btnActionCoinEl.addEventListener('click', () => toggleActionTool('coin'));
  if (btnActionSmiteEl) btnActionSmiteEl.addEventListener('click', () => toggleActionTool('smite'));
  const zoneOrdPillEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('zone-ordinance-pill') : null;
  const zoneOverlayBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-zone-overlay') : null;
  const hudZoneOverlayBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-zone-overlay-hud') : null;
  const surveyBannerEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('survey-banner') : null;
  const summonSettlersBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-summon-settlers') : null;
  const nwSurveyEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('nw-survey-checkbox') : null;

  function syncZoningToolbarUi() {
    const tool = App.zoningTool || '';
    const barOpen = zoningBarEl ? !zoningBarEl.classList.contains('hidden') : Boolean(App.zoningBarOpen);
    App.zoningBarOpen = barOpen;
    if (zoningPillEl) {
      zoningPillEl.classList.toggle('active', Boolean(tool) || barOpen);
    }
    if (zoningBarEl) {
      zoningBarEl.querySelectorAll('[data-zone-tool]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.zoneTool === String(tool));
      });
    }
    const overlayOn = Boolean(App.showZoneOverlay);
    if (zoneOverlayBtnEl) {
      zoneOverlayBtnEl.classList.toggle('active', overlayOn);
    }
    if (hudZoneOverlayBtnEl) {
      hudZoneOverlayBtnEl.classList.toggle('active', overlayOn);
      if (hudZoneOverlayBtnEl.setAttribute) {
        hudZoneOverlayBtnEl.setAttribute('aria-pressed', overlayOn ? 'true' : 'false');
      }
    }
    if (zoneOrdPillEl) {
      const isLaw = Boolean(App.world && App.world.zoningOrdinanceActive);
      zoneOrdPillEl.textContent = isLaw ? 'Ordinance Law' : 'Advisory';
      zoneOrdPillEl.classList.toggle('is-law', isLaw);
      zoneOrdPillEl.title = isLaw
        ? 'Town Hall Zoning Ordinance ACTIVE — District encroachments are enforced by Guards.'
        : 'Advisory preference magnets — Town Hall can vote to enact a binding Zoning Ordinance.';
    }
  }
  App.syncZoningToolbarUi = syncZoningToolbarUi;

  function toggleZoneOverlay(force) {
    App.showZoneOverlay = (typeof force === 'boolean') ? force : !App.showZoneOverlay;
    syncZoningToolbarUi();
    return Boolean(App.showZoneOverlay);
  }
  App.toggleZoneOverlay = toggleZoneOverlay;

  function syncSurveyBannerUi() {
    if (!surveyBannerEl) return;
    const isSurvey = Boolean(App.world && App.world.surveyMode && !App.inMainMenu);
    surveyBannerEl.classList.toggle('hidden', !isSurvey);
    if (isSurvey && zoningBarEl) {
      zoningBarEl.classList.remove('hidden');
      if (decreesBarEl) decreesBarEl.classList.add('hidden');
      App.playerActionTool = '';
      syncDecreesToolbarUi();
      App.zoningBarOpen = true;
      if (!App._surveyOverlayInitialized) {
        App.showZoneOverlay = true;
        App._surveyOverlayInitialized = true;
      }
      syncZoningToolbarUi();
    } else if (!isSurvey) {
      App._surveyOverlayInitialized = false;
    }
  }
  App.syncSurveyBannerUi = syncSurveyBannerUi;

  if (zoningPillEl && zoningBarEl) {
    zoningPillEl.addEventListener('click', () => {
      const willOpen = zoningBarEl.classList.contains('hidden');
      zoningBarEl.classList.toggle('hidden', !willOpen);
      if (willOpen) {
        if (civicFunBarEl) civicFunBarEl.classList.add('hidden');
        App.decorDrawerOpen = false;
        if (decorDrawerEl && decorDrawerEl.classList) decorDrawerEl.classList.add('hidden');
        App.placementTool = '';
        App.movingPropId = 0;
        syncPlacementToolbarUi();
        if (decreesBarEl) decreesBarEl.classList.add('hidden');
        App.playerActionTool = '';
        syncDecreesToolbarUi();
        App.zoningBarOpen = true;
        App.showZoneOverlay = true;
      } else {
        App.zoningBarOpen = false;
        App.zoningTool = '';
      }
      syncZoningToolbarUi();
    });
  }
  if (hudZoneOverlayBtnEl && hudZoneOverlayBtnEl.addEventListener) {
    hudZoneOverlayBtnEl.addEventListener('click', () => {
      toggleZoneOverlay();
    });
  }
  if (zoningBarEl) {
    zoningBarEl.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('#btn-zoning-hide')) {
        if (App.cancelZoneDrag) App.cancelZoneDrag();
        zoningBarEl.classList.add('hidden');
        App.zoningBarOpen = false;
        App.zoningTool = '';
        syncZoningToolbarUi();
        return;
      }
      if (e.target.closest && e.target.closest('#btn-zone-overlay')) {
        toggleZoneOverlay();
        return;
      }
      const toolBtn = e.target.closest ? e.target.closest('[data-zone-tool]') : null;
      if (toolBtn) {
        if (App.cancelZoneDrag) App.cancelZoneDrag();
        const nextTool = toolBtn.dataset.zoneTool;
        App.placementTool = '';
        App.movingPropId = 0;
        syncPlacementToolbarUi();
        App.zoningTool = (String(App.zoningTool) === nextTool) ? '' : nextTool;
        syncZoningToolbarUi();
      }
    });
  }
  if (summonSettlersBtnEl) {
    summonSettlersBtnEl.addEventListener('click', () => {
      if (App.summonSurveySettlers) App.summonSurveySettlers();
    });
  }
  const handlePlaceableBarClick = (e) => {
    const closeBtn = e.target.closest ? e.target.closest('#btn-civic-fun-hide') : null;
    if (closeBtn) {
      if (civicFunBarEl) civicFunBarEl.classList.add('hidden');
      if (App.cancelLineDrag) App.cancelLineDrag();
      if (App.cancelDecorRemoveDrag) App.cancelDecorRemoveDrag();
      App.placementTool = '';
      App.movingPropId = 0;
      syncPlacementToolbarUi();
      return;
    }
    const decorCloseBtn = e.target.closest ? e.target.closest('#btn-decor-hide') : null;
    if (decorCloseBtn) {
      if (App.cancelLineDrag) App.cancelLineDrag();
      if (App.cancelDecorRemoveDrag) App.cancelDecorRemoveDrag();
      App.placementTool = '';
      App.movingPropId = 0;
      toggleDecorDrawer(false);
      return;
    }
    const decorBtn = e.target.closest ? e.target.closest('#btn-decor-drawer') : null;
    if (decorBtn) {
      toggleDecorDrawer();
      return;
    }
    const btn = e.target.closest ? e.target.closest('[data-place-kind]') : null;
    if (!btn) return;
    const k = btn.dataset.placeKind;
    if (App.cancelLineDrag) App.cancelLineDrag();
    if (App.cancelDecorRemoveDrag) App.cancelDecorRemoveDrag();
    App.movingPropId = 0;
    if (k !== 'demolish' && k !== 'move' && k !== 'remove_decor' && App.world && App.world.getPlaceableDef) {
      const def = App.world.getPlaceableDef(k);
      if (def) {
        const cur = App.world.countPlayerPropsByKind ? App.world.countPlayerPropsByKind(k) : 0;
        const marks = App.world.civicMarks || 0;
        if (def.maxCount && cur >= def.maxCount) {
          App.placementTool = '';
          showCivicFunStatus(`${def.name} limit reached (${cur}/${def.maxCount}) — use Refund to move`, 'error');
          syncPlacementToolbarUi();
          return;
        }
        const effCost = App.world.getEffectivePlaceableCost ? App.world.getEffectivePlaceableCost(k) : def.cost;
        if (marks < effCost) {
          App.placementTool = '';
          showCivicFunStatus(`Need ${effCost - marks} more Civic Marks for ${def.name}`, 'warn');
          syncPlacementToolbarUi();
          return;
        }
      }
    }
    App.placementTool = (App.placementTool === k) ? '' : k;
    syncPlacementToolbarUi();
  };
  if (civicFunBarEl) {
    civicFunBarEl.addEventListener('click', handlePlaceableBarClick);
  }
  if (decorDrawerEl && decorDrawerEl !== civicFunBarEl) {
    decorDrawerEl.addEventListener('click', handlePlaceableBarClick);
  }

  if (typeof document !== 'undefined' && document.querySelectorAll) {
    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        setSidebarTab(btn.dataset.tab);
      });
    });

    // --- v1.0.4: LIVE ROSTER FILTER PILLS, SEARCH, & ROW / PIN CLICK DELEGATION ---
    document.querySelectorAll('[data-roster-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        App.rosterFilterMode = btn.dataset.rosterFilter || 'all';
        document.querySelectorAll('[data-roster-filter]').forEach(b => {
          b.classList.toggle('active', b === btn);
        });
        renderRoster();
      });
    });
  }

  if (rosterClanBarEl) {
    rosterClanBarEl.addEventListener('click', (e) => {
      if (!e || !e.target) return;
      const chip = e.target.closest ? e.target.closest('[data-roster-clan]') : ((e.target.dataset && e.target.dataset.rosterClan) ? e.target : null);
      if (!chip || !chip.dataset || !chip.dataset.rosterClan) return;
      const nextCid = Number(chip.dataset.rosterClan);
      App.rosterClanFilter = (App.rosterClanFilter === nextCid) ? 0 : nextCid;
      renderRoster();
    });
  }

  if (rosterSearchEl) {
    rosterSearchEl.addEventListener('input', () => {
      App.rosterSearchQuery = (rosterSearchEl.value || '').trim().toLowerCase();
      renderRoster();
    });
  }

  if (rosterPinSummaryEl) {
    rosterPinSummaryEl.addEventListener('click', () => {
      if (App.world && App.world.clearPins && App.world.pinnedIds.length > 0) {
        App.world.clearPins();
        renderRoster();
        if (App.activeTab === 'inspector') renderInspector();
      }
    });
  }

  if (rosterListEl) {
    rosterListEl.addEventListener('click', (e) => {
      if (!App.world) return;
      let pinNode = e.target;
      while (pinNode && pinNode !== rosterListEl && (!pinNode.dataset || !pinNode.dataset.pinNpc)) {
        pinNode = pinNode.parentElement || pinNode.parentNode;
      }
      if (pinNode && pinNode.dataset && pinNode.dataset.pinNpc) {
        const pid = Number(pinNode.dataset.pinNpc);
        App.world.togglePin(pid);
        renderRoster();
        return;
      }

      let rowNode = e.target;
      while (rowNode && rowNode !== rosterListEl && (!rowNode.dataset || !rowNode.dataset.rosterNpc)) {
        rowNode = rowNode.parentElement || rowNode.parentNode;
      }
      if (rowNode && rowNode.dataset && rowNode.dataset.rosterNpc) {
        const nid = Number(rowNode.dataset.rosterNpc);
        selectNpcById(nid, true);
        const clickedNpc = App.npcs[nid - 1];
        if (clickedNpc && clickedNpc.alive && !clickedNpc.isOffMap && App.focusCameraOnTile) {
          App.focusCameraOnTile(clickedNpc.rx + 0.5, clickedNpc.ry + 0.5);
        }
      }
    });

    rosterListEl.addEventListener('dblclick', (e) => {
      let rowNode = e.target;
      while (rowNode && rowNode !== rosterListEl && (!rowNode.dataset || !rowNode.dataset.rosterNpc)) {
        rowNode = rowNode.parentElement || rowNode.parentNode;
      }
      if (rowNode && rowNode.dataset && rowNode.dataset.rosterNpc) {
        const nid = Number(rowNode.dataset.rosterNpc);
        selectNpcById(nid, true);
        const clickedNpc = App.npcs[nid - 1];
        if (clickedNpc && clickedNpc.alive && !clickedNpc.isOffMap && App.focusCameraOnTile) {
          App.focusCameraOnTile(clickedNpc.rx + 0.5, clickedNpc.ry + 0.5);
        }
      }
    });
  }

  if (rosterCommonfolkToggleEl) {
    rosterCommonfolkToggleEl.addEventListener('click', () => {
      App.commonfolkDrawerOpen = !App.commonfolkDrawerOpen;
      renderRoster();
    });
  }

  if (rosterCommonfolkListEl) {
    const onCommonfolkPick = (e) => {
      if (!App.world) return;
      let rowNode = e.target;
      while (rowNode && rowNode !== rosterCommonfolkListEl && (!rowNode.dataset || !rowNode.dataset.rosterNpc)) {
        rowNode = rowNode.parentElement || rowNode.parentNode;
      }
      if (rowNode && rowNode.dataset && rowNode.dataset.rosterNpc) {
        selectNpcById(Number(rowNode.dataset.rosterNpc), true);
      }
    };
    rosterCommonfolkListEl.addEventListener('click', onCommonfolkPick);
    rosterCommonfolkListEl.addEventListener('dblclick', onCommonfolkPick);
  }

  // --- v1.0.3 & v1.1.5: CHRONICLE 'ALL' MODE, CATEGORY CHECKBOX SYNC & CLICK-TO-PING ---
  function syncAllCategoryCheckboxNodes() {
    ((typeof document !== 'undefined' && document.querySelectorAll) ? document.querySelectorAll('[data-chronicle-cat]') : []).forEach(cb => {
      const cat = cb.dataset.chronicleCat;
      if (!cat) return;
      cb.checked = Boolean(chronicleFilters[cat]);
      if (cb.parentElement && cb.parentElement.classList) {
        cb.parentElement.classList.toggle('is-off', !cb.checked);
      }
    });
    syncChronicleAllBtn();
  }

  if (chronicleAllBtn) {
    chronicleAllBtn.addEventListener('click', () => {
      const nextChecked = !areAllChronicleCategoriesChecked();
      App.chronicleShowAll = nextChecked;
      for (const k of CHRONICLE_CATS) {
        chronicleFilters[k] = nextChecked;
      }
      syncAllCategoryCheckboxNodes();
      saveChronicleFilters();
      rebuildChronicleDOM();
    });
  }

  ((typeof document !== 'undefined' && document.querySelectorAll) ? document.querySelectorAll('[data-chronicle-cat]') : []).forEach(cb => {
    const cat = cb.dataset.chronicleCat;
    if (!cat) return;
    cb.checked = Boolean(chronicleFilters[cat]);
    if (cb.parentElement && cb.parentElement.classList) {
      cb.parentElement.classList.toggle('is-off', !cb.checked);
    }
    cb.addEventListener('change', () => {
      chronicleFilters[cat] = Boolean(cb.checked);
      App.chronicleShowAll = areAllChronicleCategoriesChecked();
      if (cb.parentElement && cb.parentElement.classList) {
        cb.parentElement.classList.toggle('is-off', !cb.checked);
      }
      syncChronicleAllBtn();
      saveChronicleFilters();
      rebuildChronicleDOM();
    });
  });

  if (logEl) {
    logEl.addEventListener('click', (e) => {
      const vigBtn = (e.target && e.target.closest) ? e.target.closest('.log-vignette-btn') : null;
      if (vigBtn && vigBtn.dataset && vigBtn.dataset.vigId) {
        e.stopPropagation();
        if (App.openVignetteModal) App.openVignetteModal(Number(vigBtn.dataset.vigId));
        return;
      }
      if (!App.world || !App.world.chronicle) return;
      let node = e.target;
      while (node && node !== logEl && (!node.dataset || !node.dataset.entryId)) {
        node = node.parentElement || node.parentNode;
      }
      if (!node || !node.dataset || !node.dataset.entryId) return;
      const targetId = Number(node.dataset.entryId);
      let entry = null;
      for (let i = 0; i < App.world.chronicle.length; i++) {
        if (App.world.chronicle[i].id === targetId) {
          entry = App.world.chronicle[i];
          break;
        }
      }
      if (!entry) return;

      let livingNpc = (entry.npcId > 0 && App.npcs[entry.npcId - 1] && App.npcs[entry.npcId - 1].alive)
        ? App.npcs[entry.npcId - 1]
        : null;
      if (!livingNpc && entry.text) {
        for (let i = 0; i < App.npcs.length; i++) {
          const cand = App.npcs[i];
          if (cand.alive && entry.text.indexOf(cand.name) !== -1) {
            livingNpc = cand;
            break;
          }
        }
      }

      let pingGx = -1;
      let pingGy = -1;
      if (entry.pos && entry.pos.length >= 2 && App.world.inBounds(entry.pos[0], entry.pos[1])) {
        pingGx = entry.pos[0] + 0.5;
        pingGy = entry.pos[1] + 0.5;
      } else if (livingNpc) {
        pingGx = livingNpc.rx + 0.5;
        pingGy = livingNpc.ry + 0.5;
      }

      if (livingNpc) {
        selectNpcById(livingNpc.id, true);
      } else if (entry.pos && App.world.inBounds(entry.pos[0], entry.pos[1])) {
        const tx = entry.pos[0];
        const ty = entry.pos[1];
        if (!selectPropAt(tx, ty, true) && !trySelectRoadTile(tx, ty, true) && App.world.getTileOwnershipInfo) {
          const own = App.world.getTileOwnershipInfo(tx, ty, App.npcs);
          if (own && own.effectiveEstateId > 0) {
            selectEstateById(own.effectiveEstateId, tx, ty, true);
          }
        }
      }

      if (pingGx >= 0 && pingGy >= 0) {
        if (App.focusCameraOnTile) App.focusCameraOnTile(pingGx, pingGy);
        spawnChroniclePing(pingGx, pingGy, entry.category);
      }
    });
  }

  // --- v1.0.1 BLACK BOX FLIGHT RECORDER COPY / EXPORT & SHIFT+L SHORTCUT ---
  const _getEl = (id) => (typeof document !== 'undefined' && document.getElementById) ? document.getElementById(id) : null;
  const copyLogBtn = _getEl('btn-copy-log');
  const exportLogBtn = _getEl('btn-export-log');

  function flashDevBtn(btn, label, origLabel) {
    if (!btn) return;
    btn.textContent = label;
    btn.classList.add('ok');
    setTimeout(() => {
      btn.textContent = origLabel;
      btn.classList.remove('ok');
    }, 1500);
  }

  function copyDevLog() {
    if (!Sim.Logger) return;
    const text = Sim.Logger.formatReport(App.world, App.npcs, App.currentFps);
    const count = Sim.Logger.count;
    const onDone = () => flashDevBtn(copyLogBtn, `Copied (${count})!`, 'Copy Dev Log');

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone).catch(() => {
        fallbackCopyText(text);
        onDone();
      });
    } else {
      fallbackCopyText(text);
      onDone();
    }
  }

  function fallbackCopyText(text) {
    if (!document.body) return;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function exportDevLog() {
    if (!Sim.Logger) return;
    const text = Sim.Logger.formatReport(App.world, App.npcs, App.currentFps);
    const dayNum = App.world ? App.world.day : 1;
    const buildVer = Sim.BUILD_VERSION || 'v1.5.3';
    const filename = `illmanor_${buildVer}_day${dayNum}.log`;
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && document.body) {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    flashDevBtn(exportLogBtn, 'Exported!', 'Export .log');
  }

  if (copyLogBtn) copyLogBtn.addEventListener('click', copyDevLog);
  if (exportLogBtn) exportLogBtn.addEventListener('click', exportDevLog);

  // --- v1.2.3: VIEW-TOGGLE INSPECTOR SYNC, CUSTOM NAMES DRAWER & GLOBAL INPUT HOTKEY GUARD ---
  if (typeof document !== 'undefined') {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTimeout(() => {
          if (App.activeTab === 'inspector') renderInspector();
        }, 0);
      });
    });
  }

  const customNamesBtn = _getEl('btn-custom-names');
  const customNamesModal = _getEl('custom-names-modal');
  const customNamesTextarea = _getEl('custom-names-textarea');
  const customNamesStatus = _getEl('custom-names-status');
  const customNamesSaveBtn = _getEl('btn-custom-names-save');
  const customNamesClearBtn = _getEl('btn-custom-names-clear');
  const customNamesCloseBtn = _getEl('btn-custom-names-close');
  const customNamesCloseX = _getEl('custom-names-close-x');
  let activeCustomNameMode = (Sim.getCustomNameConfig ? Sim.getCustomNameConfig().mode : 'founders');

  function syncCustomNamesModalUi() {
    if (!customNamesModal) return;
    const cfgNames = Sim.getCustomNameConfig ? Sim.getCustomNameConfig() : { names: [], mode: 'founders' };
    activeCustomNameMode = cfgNames.mode;
    if (customNamesTextarea) {
      customNamesTextarea.value = (cfgNames.taggedLines || cfgNames.names).join('\n');
    }
    if (customNamesStatus) {
      customNamesStatus.textContent = `${cfgNames.names.length} custom name${cfgNames.names.length === 1 ? '' : 's'} saved (${activeCustomNameMode === 'founders' ? 'Priority Founders' : 'Mixed Deck'})`;
    }
    customNamesModal.querySelectorAll('[data-name-mode]').forEach((mb) => {
      mb.classList.toggle('active', mb.dataset.nameMode === activeCustomNameMode);
    });
  }

  function openCustomNamesModal() {
    if (!customNamesModal) return;
    syncCustomNamesModalUi();
    customNamesModal.classList.remove('hidden');
    if (customNamesTextarea) customNamesTextarea.focus();
  }

  function closeCustomNamesModal() {
    if (customNamesModal) customNamesModal.classList.add('hidden');
  }

  if (customNamesBtn) {
    customNamesBtn.addEventListener('click', openCustomNamesModal);
  }
  if (customNamesCloseBtn) customNamesCloseBtn.addEventListener('click', closeCustomNamesModal);
  if (customNamesCloseX) customNamesCloseX.addEventListener('click', closeCustomNamesModal);
  if (customNamesModal) {
    customNamesModal.addEventListener('click', (e) => {
      if (e.target === customNamesModal) closeCustomNamesModal();
    });
    customNamesModal.querySelectorAll('[data-name-mode]').forEach((mb) => {
      mb.addEventListener('click', () => {
        activeCustomNameMode = mb.dataset.nameMode === 'mixed' ? 'mixed' : 'founders';
        customNamesModal.querySelectorAll('[data-name-mode]').forEach((b) => {
          b.classList.toggle('active', b === mb);
        });
      });
    });
  }
  if (customNamesSaveBtn) {
    customNamesSaveBtn.addEventListener('click', () => {
      if (!Sim.saveCustomNameConfig) return;
      const saved = Sim.saveCustomNameConfig(customNamesTextarea ? customNamesTextarea.value : '', activeCustomNameMode);
      if (Sim.syncCustomNamesIntoWorld && App.world) Sim.syncCustomNamesIntoWorld(App.world);
      if (customNamesStatus) {
        customNamesStatus.textContent = `Saved ${saved.names.length} name${saved.names.length === 1 ? '' : 's'} (${saved.mode === 'founders' ? 'Priority Founders' : 'Mixed Deck'})`;
      }
      if (customNamesBtn) {
        customNamesBtn.title = `Custom Villager Names: ${saved.names.length} saved (${saved.mode})`;
      }
    });
  }
  if (customNamesClearBtn) {
    customNamesClearBtn.addEventListener('click', () => {
      if (customNamesTextarea) customNamesTextarea.value = '';
      if (Sim.saveCustomNameConfig) {
        const saved = Sim.saveCustomNameConfig([], activeCustomNameMode);
        if (Sim.syncCustomNamesIntoWorld && App.world) Sim.syncCustomNamesIntoWorld(App.world);
        if (customNamesStatus) {
          customNamesStatus.textContent = `Cleared (${saved.mode === 'founders' ? 'Priority Founders' : 'Mixed Deck'})`;
        }
      }
    });
  }

  // Block global simulation hotkeys (Space, speed/view keys, Shift+L, Escape selection clear) whenever an INPUT/TEXTAREA is focused!
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('keydown', (e) => {
      const ae = typeof document !== 'undefined' ? document.activeElement : null;
      const activeTag = (ae && ae.tagName) || (e.target && e.target.tagName) || '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        if (e.key === 'Escape' && customNamesModal && !customNamesModal.classList.contains('hidden')) {
          closeCustomNamesModal();
        }
        e.stopImmediatePropagation();
      } else if (e.key === 'Escape' && customNamesModal && !customNamesModal.classList.contains('hidden')) {
        closeCustomNamesModal();
        e.stopImmediatePropagation();
      } else if (e.key === 'Escape' && saveModalEl && !saveModalEl.classList.contains('hidden')) {
        saveModalEl.classList.add('hidden');
        e.stopImmediatePropagation();
      }
    }, true);
  }

  // --- v2.2.0b: Fire Emblem-Style Chronicle Stage Vignette Modal & Playback ---
  const vigPillEl = (typeof document !== 'undefined') ? document.getElementById('vignette-pill') : null;
  const vigPillCountEl = (typeof document !== 'undefined') ? document.getElementById('vignette-pill-count') : null;
  const vigModalEl = (typeof document !== 'undefined') ? document.getElementById('vignette-modal') : null;
  const vigCanvasEl = (typeof document !== 'undefined') ? document.getElementById('vignette-stage-canvas') : null;
  const vigCatBadgeEl = (typeof document !== 'undefined') ? document.getElementById('vig-cat-badge') : null;
  const vigHeadlineEl = (typeof document !== 'undefined') ? document.getElementById('vig-headline') : null;
  const vigSubEl = (typeof document !== 'undefined') ? document.getElementById('vig-sub') : null;
  const vigBarkEl = (typeof document !== 'undefined') ? document.getElementById('vig-bark') : null;
  const vigCounterEl = (typeof document !== 'undefined') ? document.getElementById('vig-counter') : null;
  const vigCloseBtn = (typeof document !== 'undefined') ? document.getElementById('btn-vig-close') : null;
  const vigPrevBtn = (typeof document !== 'undefined') ? document.getElementById('btn-vig-prev') : null;
  const vigNextBtn = (typeof document !== 'undefined') ? document.getElementById('btn-vig-next') : null;
  const vigReplayBtn = (typeof document !== 'undefined') ? document.getElementById('btn-vig-replay') : null;
  let _vigProgress = 0;
  let _vigDurationSec = 3.8;
  let _vigCtx = null;

  function renderActiveVignetteFrame(t) {
    const drawFn = (Sim.StageRenderer && Sim.StageRenderer.drawStageScene) || (Sim.Appearances && Sim.Appearances.drawStageScene);
    if (!App.activeVignette || !vigCanvasEl || !drawFn) return;
    if (!_vigCtx) _vigCtx = vigCanvasEl.getContext('2d');
    if (!_vigCtx) return;
    _vigCtx.imageSmoothingEnabled = false;
    _vigCtx.clearRect(0, 0, vigCanvasEl.width, vigCanvasEl.height);
    drawFn(_vigCtx, vigCanvasEl.width, vigCanvasEl.height, App.activeVignette, t);
  }

  function updateVignettePillUi() {
    if (vigPillCountEl && Sim.DVR && Sim.DVR.getCount) {
      vigPillCountEl.textContent = String(Sim.DVR.getCount());
    }
  }

  function openVignetteModal(vignetteId) {
    if (!Sim.DVR) return false;
    const vig = vignetteId ? Sim.DVR.getById(vignetteId) : Sim.DVR.getLatest();
    if (!vig || !vigModalEl) return false;
    App.activeVignette = vig;
    _vigProgress = 0;
    const nav = Sim.DVR.getPrevNext ? Sim.DVR.getPrevNext(vig.id) : { prev: null, next: null, index: 1, total: 1 };
    if (vigCatBadgeEl) vigCatBadgeEl.textContent = String(vig.badgeText || vig.category || 'STAGE').replace(/_/g, ' ').toUpperCase();
    if (vigHeadlineEl) vigHeadlineEl.textContent = vig.headline || 'Chronicle Vignette';
    if (vigSubEl) vigSubEl.textContent = `${vig.timeStr} \u2022 ${String(vig.stageBackdrop || 'town_plaza').replace(/_/g, ' ')} \u2022 ${vig.weather} (${vig.tempC}\u00B0C)`;
    if (vigBarkEl) vigBarkEl.textContent = vig.barkText || vig.headline || '';
    if (vigCounterEl) vigCounterEl.textContent = `${nav.index} / ${nav.total}`;
    if (vigPrevBtn) { vigPrevBtn.disabled = !nav.prev; vigPrevBtn.dataset.targetId = nav.prev ? String(nav.prev.id) : ''; }
    if (vigNextBtn) { vigNextBtn.disabled = !nav.next; vigNextBtn.dataset.targetId = nav.next ? String(nav.next.id) : ''; }
    if (vig.x >= 0 && vig.y >= 0 && App.focusCameraOnTile) {
      App.focusCameraOnTile(vig.x + 0.5, vig.y + 0.5, 2.0);
    }
    vigModalEl.classList.remove('hidden');
    renderActiveVignetteFrame(0);
    return true;
  }

  function closeVignetteModal() {
    App.activeVignette = null;
    if (vigModalEl) vigModalEl.classList.add('hidden');
  }

  function replayActiveVignette() {
    if (!App.activeVignette) return;
    _vigProgress = 0;
    renderActiveVignetteFrame(0);
  }

  function stepVignettePlayback(dt) {
    if (!App.activeVignette) return;
    if (_vigProgress >= 1) return;
    _vigProgress = Math.min(1, _vigProgress + (dt / _vigDurationSec));
    renderActiveVignetteFrame(_vigProgress);
  }

  if (vigPillEl) vigPillEl.addEventListener('click', () => openVignetteModal(0));
  if (vigCloseBtn) vigCloseBtn.addEventListener('click', closeVignetteModal);
  if (vigReplayBtn) vigReplayBtn.addEventListener('click', replayActiveVignette);
  if (vigPrevBtn) vigPrevBtn.addEventListener('click', () => { const id = Number(vigPrevBtn.dataset.targetId); if (id > 0) openVignetteModal(id); });
  if (vigNextBtn) vigNextBtn.addEventListener('click', () => { const id = Number(vigNextBtn.dataset.targetId); if (id > 0) openVignetteModal(id); });
  if (vigModalEl) {
    vigModalEl.addEventListener('click', (e) => {
      if (e.target === vigModalEl) closeVignetteModal();
    });
  }
  if (Sim.DVR) {
    Sim.DVR.onVignetteAdded = () => updateVignettePillUi();
  }

  // Compatibility stubs for removed full-grid DVR scrubber API
  function setDvrDrawerOpen() {}
  function updateDvrBarUi() { updateVignettePillUi(); }
  function enterDvrAtSeq() { return false; }
  function jumpDvrToEvent(ev) { return (ev && ev.vignetteId > 0) ? openVignetteModal(ev.vignetteId) : false; }
  function jumpDvrToTick(tick) { return jumpDvrToEvent({ tick }); }
  function exitDvrToLive() { closeVignetteModal(); }

  // Save / Load Modal wiring
  const saveModalBtn = (typeof document !== 'undefined') ? document.getElementById('btn-save-load') : null;
  const saveModalEl = (typeof document !== 'undefined') ? document.getElementById('save-load-modal') : null;
  const saveSlotsEl = (typeof document !== 'undefined') ? document.getElementById('save-slots-list') : null;
  const saveStatusEl = (typeof document !== 'undefined') ? document.getElementById('save-load-status') : null;
  const saveExportBtn = (typeof document !== 'undefined') ? document.getElementById('btn-save-export-json') : null;
  const saveImportInput = (typeof document !== 'undefined') ? document.getElementById('input-save-import-json') : null;
  const saveCloseBtn = (typeof document !== 'undefined') ? document.getElementById('btn-save-load-close') : null;

  let lastListedSlots = {};
  let pendingOverwriteSlotId = '';

  async function refreshSaveModal() {
    if (!saveSlotsEl) return;
    if (!Sim.Save || !Sim.Save.listSlots) {
      saveSlotsEl.innerHTML = '<div class="empty-state">Save module unavailable.</div>';
      return;
    }
    let slots = {};
    try {
      slots = await Sim.Save.listSlots();
      lastListedSlots = slots || {};
    } catch (err) {
      if (saveStatusEl) saveStatusEl.textContent = `IndexedDB unavailable: ${err.message}`;
      saveSlotsEl.innerHTML = '<div class="empty-state">IndexedDB unavailable in this browser context — use Export / Import .json.</div>';
      return;
    }
    const defs = [
      { id: 'autosave', title: 'Midnight Auto-Save', readonly: true },
      { id: 'slot1', title: 'Slot 1', readonly: false },
      { id: 'slot2', title: 'Slot 2', readonly: false },
      { id: 'slot3', title: 'Slot 3', readonly: false }
    ];
    saveSlotsEl.innerHTML = defs.map((d) => {
      const rec = slots[d.id];
      const m = rec && rec.meta;
      const metaText = m
        ? `Y${m.year} ${escapeLogHtml(m.season)} D${m.day} • Pop ${m.pop} • Estates ${m.estates} • Murders ${m.murders} • ${new Date(rec.savedAt).toLocaleString()}`
        : 'Empty slot';
      const confirming = Boolean(rec && pendingOverwriteSlotId === d.id);
      const actionsHtml = confirming
        ? `<span style="font-size:10px;color:#fbbf24;margin-right:4px;">Overwrite Y${m.year} ${escapeLogHtml(m.season)} D${m.day} (Pop ${m.pop})?</span>` +
          `<button type="button" class="primary" data-confirm-save-slot="${d.id}">Confirm</button>` +
          `<button type="button" data-cancel-save-slot="${d.id}">Cancel</button>`
        : `${d.readonly ? '' : `<button type="button" data-save-slot="${d.id}">Save</button>`}` +
          `${rec ? `<button type="button" class="primary" data-load-slot="${d.id}">Load</button>` : ''}` +
          `${rec && !d.readonly ? `<button type="button" data-del-slot="${d.id}">Del</button>` : ''}`;
      return `
        <div class="save-slot-row">
          <div class="save-slot-info">
            <div class="save-slot-title">${d.title}</div>
            <div class="save-slot-meta">${metaText}</div>
          </div>
          <div class="save-slot-actions">${actionsHtml}</div>
        </div>`;
    }).join('');
  }

  if (saveModalBtn && saveModalEl) {
    saveModalBtn.addEventListener('click', () => {
      pendingOverwriteSlotId = '';
      saveModalEl.classList.remove('hidden');
      if (saveStatusEl) saveStatusEl.textContent = 'Saves stored locally in IndexedDB.';
      refreshSaveModal();
    });
  }
  if (saveCloseBtn && saveModalEl) {
    saveCloseBtn.addEventListener('click', () => {
      pendingOverwriteSlotId = '';
      saveModalEl.classList.add('hidden');
    });
  }
  if (saveSlotsEl) {
    saveSlotsEl.addEventListener('click', async (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!btn || !Sim.Save) return;
      try {
        if (btn.dataset.saveSlot) {
          const sid = btn.dataset.saveSlot;
          if (lastListedSlots && lastListedSlots[sid]) {
            pendingOverwriteSlotId = sid;
            if (saveStatusEl) saveStatusEl.textContent = `Confirm overwriting ${sid}...`;
            refreshSaveModal();
            return;
          }
          await Sim.Save.saveToSlot(sid, App.world, App.npcs, sid.toUpperCase());
          if (saveStatusEl) saveStatusEl.textContent = `Saved to ${sid}.`;
          refreshSaveModal();
        } else if (btn.dataset.confirmSaveSlot) {
          const sid = btn.dataset.confirmSaveSlot;
          pendingOverwriteSlotId = '';
          await Sim.Save.saveToSlot(sid, App.world, App.npcs, sid.toUpperCase());
          if (saveStatusEl) saveStatusEl.textContent = `Overwrote ${sid}.`;
          refreshSaveModal();
        } else if (btn.dataset.cancelSaveSlot) {
          pendingOverwriteSlotId = '';
          if (saveStatusEl) saveStatusEl.textContent = 'Overwrite cancelled.';
          refreshSaveModal();
        } else if (btn.dataset.loadSlot) {
          pendingOverwriteSlotId = '';
          const payload = await Sim.Save.loadFromSlot(btn.dataset.loadSlot);
          if (payload && App.applyLoadedSave) {
            App.applyLoadedSave(payload);
            saveModalEl.classList.add('hidden');
          }
        } else if (btn.dataset.delSlot) {
          pendingOverwriteSlotId = '';
          await Sim.Save.deleteSlot(btn.dataset.delSlot);
          if (saveStatusEl) saveStatusEl.textContent = `Deleted ${btn.dataset.delSlot}.`;
          refreshSaveModal();
        }
      } catch (err) {
        if (saveStatusEl) saveStatusEl.textContent = `Error: ${err.message}`;
      }
    });
  }
  if (saveExportBtn) {
    saveExportBtn.addEventListener('click', () => {
      if (!Sim.Save) return;
      Sim.Save.exportToJsonFile(App.world, App.npcs);
      if (saveStatusEl) saveStatusEl.textContent = 'Exported .json town save file.';
    });
  }
  if (saveImportInput) {
    saveImportInput.addEventListener('change', (e) => {
      const file = e.target && e.target.files && e.target.files[0];
      if (!file || !Sim.Save) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = Sim.Save.parseImportedJson(String(reader.result || ''));
          if (App.applyLoadedSave) App.applyLoadedSave(obj);
          if (saveModalEl) saveModalEl.classList.add('hidden');
        } catch (err) {
          if (saveStatusEl) saveStatusEl.textContent = `Import failed: ${err.message}`;
        }
        saveImportInput.value = '';
      };
      reader.readAsText(file);
    });
  }

  // --- v2.3.0: Archetypal Codex, Discovery Toast & Opt-In New World Perk Modal ---
  const codexBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-codex') : null;
  const codexDotEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('codex-dot') : null;
  const codexModalEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('codex-modal') : null;
  const codexTabsEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('codex-tabs') : null;
  const codexGridEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('codex-grid') : null;
  const codexCompEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('codex-completion-pill') : null;
  const codexStatsEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('codex-stats-strip') : null;
  const codexToastEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('codex-toast') : null;
  const nwModalEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('new-world-modal') : null;
  const nwArchEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('nw-archetype-select') : null;
  const nwPerksListEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('nw-perks-list') : null;
  const nwPerksProgEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('nw-perks-progress') : null;
  let _codexActiveTab = 'callings';
  let _codexToastTimer = null;
  let _codexToastTab = 'callings';

  function syncCodexDot() {
    if (!codexDotEl || !Sim.Meta) return;
    codexDotEl.classList.toggle('hidden', !Sim.Meta.hasUnseen());
  }

  function showCodexToast(entry) {
    if (!entry || !codexToastEl) return;
    _codexToastTab = entry.tab || 'callings';
    if (entry.isSpecialGuestToast) {
      codexToastEl.innerHTML = `\u2726 <b>CODEX UNLOCKED:</b> ${escapeLogHtml(entry.title)} <span style="color:#fde68a;font-size:10px;">(${escapeLogHtml(entry.badge)})</span>`;
    } else {
      codexToastEl.innerHTML = `\u2726 <b>Codex Unlocked:</b> ${escapeLogHtml(entry.title)} <span style="color:#94a3b8;font-size:10px;">(${escapeLogHtml(entry.badge)})</span>`;
    }
    codexToastEl.classList.remove('hidden');
    if (_codexToastTimer) clearTimeout(_codexToastTimer);
    if (typeof setTimeout === 'function') {
      _codexToastTimer = setTimeout(() => { codexToastEl.classList.add('hidden'); }, 5500);
    }
  }

  function buildSpecialGuestsCodexHtml() {
    if (!Sim.Meta) return '';
    const guests = (Sim.SPECIAL_GUESTS && Array.isArray(Sim.SPECIAL_GUESTS)) ? Sim.SPECIAL_GUESTS : [];
    const discMap = Sim.Meta.getDiscoveredGuests ? Sim.Meta.getDiscoveredGuests() : Object.create(null);
    const discCount = Sim.Meta.getDiscoveredGuestCount ? Sim.Meta.getDiscoveredGuestCount() : 0;
    const totalGuests = Sim.Meta.getTotalGuestCount ? Sim.Meta.getTotalGuestCount() : (guests.length || 50);
    const pct = totalGuests > 0 ? Math.min(100, (discCount / totalGuests) * 100) : 0;
    const headerHtml =
      `<div class="codex-guest-progress">` +
        `<div class="codex-guest-progress-head"><span>Special Guests</span><span>Discovered: <b>${discCount} / ${totalGuests}</b></span></div>` +
        `<div class="codex-guest-progress-bar"><div class="codex-guest-progress-fill" style="width:${pct.toFixed(1)}%"></div></div>` +
      `</div>`;
    const cardsHtml = guests.map(g => {
      const rec = g && discMap && discMap[g.id];
      if (rec && (rec.count | 0) > 0) {
        const ab = g.signatureAbility || { name: 'Special Guest', desc: '' };
        const roleLabel = g.calling ? g.calling : (g.aspiringGenius ? `Aspiring ${g.aspiringGenius}` : 'Visitor');
        const traitPills = Array.isArray(g.traits) ? g.traits.map(tid => {
          const td = (Sim.TRAITS && Sim.TRAITS[tid]) ? Sim.TRAITS[tid] : null;
          const tName = td ? td.name : tid;
          return `<span class="codex-guest-trait-pill">${escapeLogHtml(tName)}</span>`;
        }).join('') : '';
        return `<div class="codex-card is-guest-unlocked">` +
          `<div class="codex-card-head"><span class="codex-silhouette is-lit" style="color:#facc15;border-color:#f59e0b">\u2726</span><span>${escapeLogHtml(g.name)}</span><span class="codex-card-badge" style="color:#fde68a">${escapeLogHtml(roleLabel)}</span></div>` +
          `<div class="codex-guest-ability">\u2726 <b>${escapeLogHtml(ab.name)}</b> \u2014 ${escapeLogHtml(ab.desc)}</div>` +
          (traitPills ? `<div class="codex-guest-traits">${traitPills}</div>` : '') +
          `<div class="codex-guest-blurb">&ldquo;${escapeLogHtml(g.gateBlurb || '')}&rdquo;</div>` +
          `<div class="codex-card-meta">First admitted: ${escapeLogHtml(rec.discoveredAt || '')} &bull; Admitted: ${rec.count}&times;</div>` +
        `</div>`;
      }
      // Locked state: ZERO spoilers (no id, name, traits, ability, blurb, or tooltip)
      return `<div class="codex-card is-locked is-guest-locked">` +
        `<div class="codex-card-head"><span class="codex-silhouette codex-guest-silhouette" aria-hidden="true">&#128100;</span><span>???</span><span class="codex-card-badge">LOCKED</span></div>` +
        `<div class="codex-card-desc">A rare visitor yet to cross the Valley Gate.</div>` +
      `</div>`;
    }).join('');
    return headerHtml + cardsHtml;
  }

  function renderCodexModal(tabId) {
    if (!Sim.Meta || !codexGridEl || !codexTabsEl) return;
    if (tabId) _codexActiveTab = tabId;
    const st = Sim.Meta.getState();
    const discCount = Sim.Meta.getDiscoveredCount();
    const totalCount = Sim.Meta.getTotalCount();
    const guestDisc = Sim.Meta.getDiscoveredGuestCount ? Sim.Meta.getDiscoveredGuestCount() : 0;
    const guestTotal = Sim.Meta.getTotalGuestCount ? Sim.Meta.getTotalGuestCount() : 50;
    if (codexCompEl) codexCompEl.textContent = `${discCount} / ${totalCount} Discovered`;
    if (codexStatsEl) {
      const s = st.stats || {};
      codexStatsEl.innerHTML =
        `<span>Worlds: <b>${s.worldsStarted || 0}</b></span>` +
        `<span>Days: <b>${s.daysSurvived || 0}</b></span>` +
        `<span>Manors: <b>${s.manorsBuilt || 0}</b></span>` +
        `<span>Trials: <b>${s.tribunalsHeld || 0}</b></span>` +
        `<span>Syndicates: <b>${s.syndicatesDismantled || 0}</b></span>` +
        `<span>Reforms: <b>${s.reformsCompleted || 0}</b></span>`;
    }
    codexTabsEl.innerHTML = Sim.Meta.CODEX_TABS.map(t => {
      const lbl = t.id === 'guests' ? `${t.label} (${guestDisc}/${guestTotal})` : t.label;
      return `<button type="button" class="codex-tab-btn${t.id === _codexActiveTab ? ' active' : ''}" data-codex-tab="${t.id}">${escapeLogHtml(lbl)}</button>`;
    }).join('');
    if (_codexActiveTab === 'guests') {
      codexGridEl.innerHTML = buildSpecialGuestsCodexHtml();
      return;
    }
    const entries = Sim.Meta.CODEX_ENTRIES.filter(e => e.tab === _codexActiveTab);
    codexGridEl.innerHTML = entries.map(e => {
      const rec = st.discovered && st.discovered[e.id];
      if (rec) {
        if (e.isSecretUnlock) {
          return `<div class="codex-card is-secret-unlocked" style="border-left-color:${e.accent}">` +
            `<div class="codex-card-head"><span class="codex-silhouette is-lit" style="color:${e.accent};border-color:${e.accent}">\u2726</span><span>${escapeLogHtml(e.title)}</span><span class="codex-card-badge" style="color:${e.accent}">${escapeLogHtml(e.badge)}</span></div>` +
            `<div class="codex-card-desc">${escapeLogHtml(e.flavor)}</div>` +
            `<div class="codex-card-meta">First unlocked: ${escapeLogHtml(rec.firstSeenAt)} &bull; Triggered: ${rec.count}&times;</div>` +
          `</div>`;
        }
        return `<div class="codex-card" style="border-left-color:${e.accent}">` +
          `<div class="codex-card-head"><span>${escapeLogHtml(e.title)}</span><span class="codex-card-badge" style="color:${e.accent}">${escapeLogHtml(e.badge)}</span></div>` +
          `<div class="codex-card-desc">${escapeLogHtml(e.flavor)}</div>` +
          `<div class="codex-card-meta">First seen: ${escapeLogHtml(rec.firstSeenAt)} &bull; Witnessed: ${rec.count}&times;</div>` +
        `</div>`;
      }
      if (e.isSecretUnlock) {
        return `<div class="codex-card is-locked is-secret-locked">` +
          `<div class="codex-card-head"><span class="codex-silhouette">?</span><span>??? Secret Archetype</span><span class="codex-card-badge">LOCKED</span></div>` +
          `<div class="codex-card-desc">${escapeLogHtml(e.hint)}</div>` +
          `<div class="codex-card-meta">Hidden meta-unlock</div>` +
        `</div>`;
      }
      return `<div class="codex-card is-locked">` +
        `<div class="codex-card-head"><span>Undiscovered Entry</span><span class="codex-card-badge">LOCKED</span></div>` +
        `<div class="codex-card-desc">${escapeLogHtml(e.hint)}</div>` +
        `<div class="codex-card-meta">Not yet witnessed</div>` +
      `</div>`;
    }).join('');
  }

  function openCodexModal(tabId) {
    if (!codexModalEl || !Sim.Meta) return;
    if (!App.inMainMenu && Sim.UITooltips && Sim.UITooltips.markInteracted) Sim.UITooltips.markInteracted('codex_unlocks');
    Sim.Meta.markViewed();
    syncCodexDot();
    renderCodexModal(tabId || _codexActiveTab);
    codexModalEl.classList.remove('hidden');
  }
  function closeCodexModal() { if (codexModalEl) codexModalEl.classList.add('hidden'); }
  function isCodexOpen() { return Boolean(codexModalEl && !codexModalEl.classList.contains('hidden')); }

  function renderNewWorldPerks() {
    if (!Sim.Meta || !nwPerksListEl) return;
    const discCount = Sim.Meta.getDiscoveredCount();
    if (nwPerksProgEl) nwPerksProgEl.textContent = `${discCount} / ${Sim.Meta.getTotalCount()} Codex entries`;
    nwPerksListEl.innerHTML = Sim.Meta.PERKS.map(p => {
      const unlocked = Sim.Meta.isUnlocked(p.id);
      const checked = unlocked && Sim.Meta.isPerkActive(p.id);
      return `<label class="perk-row${unlocked ? '' : ' is-locked'}">` +
        `<input type="checkbox" data-meta-perk="${p.id}"${checked ? ' checked' : ''}${unlocked ? '' : ' disabled'} />` +
        `<div><div class="perk-row-title">${escapeLogHtml(p.title)}<span class="perk-row-req">${unlocked ? 'UNLOCKED' : `Unlock: ${p.threshold} entries`}</span></div>` +
        `<div class="perk-row-desc">${escapeLogHtml(p.desc)}</div></div>` +
      `</label>`;
    }).join('');
  }

  function openNewWorldModal() {
    if (!nwModalEl) return;
    const topArch = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('map-archetype-select') : null;
    if (nwArchEl && topArch) nwArchEl.value = topArch.value;
    renderNewWorldPerks();
    nwModalEl.classList.remove('hidden');
  }
  function closeNewWorldModal() { if (nwModalEl) nwModalEl.classList.add('hidden'); }
  function isNewWorldModalOpen() { return Boolean(nwModalEl && !nwModalEl.classList.contains('hidden')); }

  if (Sim.Meta) {
    Sim.Meta.onDiscover = (entry) => {
      syncCodexDot();
      showCodexToast(entry);
    };
    syncCodexDot();
  }
  if (codexBtnEl) codexBtnEl.addEventListener('click', () => openCodexModal());
  if (codexToastEl) codexToastEl.addEventListener('click', () => { codexToastEl.classList.add('hidden'); openCodexModal(_codexToastTab); });
  if (codexModalEl) {
    codexModalEl.addEventListener('click', (e) => {
      if (e.target === codexModalEl) { closeCodexModal(); return; }
      const tabBtn = e.target.closest ? e.target.closest('[data-codex-tab]') : null;
      if (tabBtn) { renderCodexModal(tabBtn.dataset.codexTab); return; }
      if (e.target.closest && (e.target.closest('#btn-codex-close') || e.target.closest('#btn-codex-close-x'))) { closeCodexModal(); return; }
      if (e.target.closest && e.target.closest('#btn-codex-reset') && Sim.Meta) {
        Sim.Meta.reset();
        syncCodexDot();
        renderCodexModal(_codexActiveTab);
      }
    });
  }
  if (nwModalEl) {
    nwModalEl.addEventListener('change', (e) => {
      const inp = e.target && e.target.dataset && e.target.dataset.metaPerk ? e.target : null;
      if (inp && Sim.Meta) {
        Sim.Meta.setPerkActive(inp.dataset.metaPerk, Boolean(inp.checked));
      }
    });
    nwModalEl.addEventListener('click', (e) => {
      if (e.target === nwModalEl || (e.target.closest && (e.target.closest('#btn-nw-cancel') || e.target.closest('#btn-nw-close-x')))) {
        closeNewWorldModal();
        return;
      }
      if (e.target.closest && e.target.closest('#btn-nw-start')) {
        const arch = (nwArchEl && nwArchEl.value) ? nwArchEl.value : 'random';
        const topArch = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('map-archetype-select') : null;
        if (topArch) topArch.value = arch;
        const perks = Sim.Meta ? Sim.Meta.getActivePerks() : null;
        const surveyBeforeSpawn = Boolean(nwSurveyEl && nwSurveyEl.checked);
        closeNewWorldModal();
        if (App.initSimulation) {
          App.initSimulation({ mapArchetype: arch, activePerks: perks, surveyBeforeSpawn });
        }
      }
    });
  }

  // --- v2.7.0b: Valley Gate Crossroads Non-Blocking UI & Real Wall-Clock 20s Auto-Resolve ---
  const CR_PAUSE_ARRIVE_KEY = 'illmanor_cr_pause_on_arrive_v1';
  let crOverlayEl = null;
  let crBandsEl = null;
  let crScoutBadgeEl = null;
  let crTimerLabelEl = null;
  let crTimerFillEl = null;
  let crBarBtnEl = null;
  let crPauseNowBtnEl = null;
  let crPauseArriveChkEl = null;

  function loadCrPauseOnArrive() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(CR_PAUSE_ARRIVE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function saveCrPauseOnArrive(enabled) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(CR_PAUSE_ARRIVE_KEY, enabled ? '1' : '0');
    } catch (_) {}
  }

  function ensureCrossroadsDomRefs() {
    if (typeof document === 'undefined' || !document.getElementById) return false;
    if (!crOverlayEl) crOverlayEl = document.getElementById('crossroads-overlay');
    if (!crBandsEl) crBandsEl = document.getElementById('cr-bands');
    if (!crScoutBadgeEl) crScoutBadgeEl = document.getElementById('cr-scout-badge');
    if (!crTimerLabelEl) crTimerLabelEl = document.getElementById('cr-timer-label');
    if (!crTimerFillEl) crTimerFillEl = document.getElementById('cr-timer-fill');
    if (!crBarBtnEl) crBarBtnEl = document.getElementById('btn-cr-bar-gate');
    if (!crPauseNowBtnEl) crPauseNowBtnEl = document.getElementById('btn-cr-pause-now');
    if (!crPauseArriveChkEl) crPauseArriveChkEl = document.getElementById('chk-cr-pause-arrive');

    if (crBandsEl && !crBandsEl._crBound) {
      crBandsEl._crBound = true;
      crBandsEl.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-cr-choice]') : null;
        if (!btn) return;
        const idx = Number(btn.dataset.crChoice);
        if (!Number.isNaN(idx)) resolveCrossroadsAndSync(idx, false);
      });
    }
    if (crBarBtnEl && !crBarBtnEl._crBound) {
      crBarBtnEl._crBound = true;
      crBarBtnEl.addEventListener('click', () => resolveCrossroadsAndSync(-1, false));
    }
    if (crPauseNowBtnEl && !crPauseNowBtnEl._crBound) {
      crPauseNowBtnEl._crBound = true;
      crPauseNowBtnEl.addEventListener('click', () => {
        if (App.simSpeed > 0) {
          App._crPrePauseSpeed = App.simSpeed;
          App.simSpeed = 0;
        } else {
          App.simSpeed = App._crPrePauseSpeed > 0 ? App._crPrePauseSpeed : 1;
        }
        App._crWallLastMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (App.syncLiveSpeedButtons) App.syncLiveSpeedButtons();
        syncCrossroadsPauseButton();
      });
    }
    if (crPauseArriveChkEl && !crPauseArriveChkEl._crBound) {
      crPauseArriveChkEl._crBound = true;
      crPauseArriveChkEl.checked = loadCrPauseOnArrive();
      crPauseArriveChkEl.addEventListener('change', () => {
        saveCrPauseOnArrive(Boolean(crPauseArriveChkEl.checked));
      });
    }
    return Boolean(crOverlayEl && crBandsEl);
  }

  function syncCrossroadsPauseButton() {
    if (!crPauseNowBtnEl) return;
    if (App.simSpeed > 0) {
      crPauseNowBtnEl.textContent = '\u23F8 Pause';
      crPauseNowBtnEl.title = 'Pause simulation while inspecting travelers';
    } else {
      crPauseNowBtnEl.textContent = '\u25B6 Resume';
      crPauseNowBtnEl.title = 'Resume simulation';
    }
  }

  function resolveCrossroadsAndSync(choiceIdx, isAuto) {
    if (!App.world || !App.world.resolveCrossroads) return false;
    const resolvedEventId = (App.world.crossroads && App.world.crossroads.eventId) || 0;
    const ok = App.world.resolveCrossroads(choiceIdx, App.npcs, addLog, Boolean(isAuto));
    App._lastCrossroadsEventId = -1;
    App._lastCrossroadsScoutSig = '';
    App._crWallLastMs = 0;
    if (ok && App._crAutoPausedEventId === resolvedEventId && App.simSpeed === 0) {
      App._crAutoPausedEventId = -1;
      App.simSpeed = App._crPrePauseSpeed > 0 ? App._crPrePauseSpeed : 1;
      if (App.syncLiveSpeedButtons) App.syncLiveSpeedButtons();
    }
    renderCrossroadsOverlay(true);
    if (ok) {
      updateHUD();
      renderRoster();
      renderWorldStats();
    }
    return ok;
  }

  function renderCrossroadsOverlay(forceRebuild = false) {
    if (!ensureCrossroadsDomRefs()) return;
    const w = App.world;
    const cr = (w && w.crossroads) ? w.crossroads : null;
    if (!cr || !cr.active || App.inMainMenu) {
      if (!crOverlayEl.classList.contains('hidden')) crOverlayEl.classList.add('hidden');
      App._lastCrossroadsEventId = -1;
      App._lastCrossroadsScoutSig = '';
      App._crWallLastMs = 0;
      return;
    }
    if (crPauseArriveChkEl) crPauseArriveChkEl.checked = loadCrPauseOnArrive();
    syncCrossroadsPauseButton();
    const scout = (w.getCrossroadsScoutInfo) ? w.getCrossroadsScoutInfo(App.npcs) : { pierced: false, by: '', scoutName: '' };
    const scoutSig = scout.pierced ? `${scout.by}:${scout.scoutName}` : 'none';
    if (!forceRebuild && App._lastCrossroadsEventId === cr.eventId && App._lastCrossroadsScoutSig === scoutSig && !crOverlayEl.classList.contains('hidden')) {
      return;
    }
    App._lastCrossroadsEventId = cr.eventId;
    App._lastCrossroadsScoutSig = scoutSig;

    if (crScoutBadgeEl) {
      if (scout.pierced) {
        const isSleuth = scout.by === 'sleuth';
        crScoutBadgeEl.textContent = isSleuth
          ? `\u2726 Unmasked by Sleuth ${scout.scoutName}`
          : `\uD83D\uDEE1\uFE0F Scouted by Watch ${scout.scoutName}`;
        crScoutBadgeEl.className = isSleuth ? 'cr-scout-badge is-sleuth' : 'cr-scout-badge';
      } else {
        crScoutBadgeEl.textContent = '';
        crScoutBadgeEl.className = 'cr-scout-badge hidden';
      }
    }

    const bands = Array.isArray(cr.bands) ? cr.bands : [];
    if (crBandsEl.classList && crBandsEl.classList.toggle) {
      crBandsEl.classList.toggle('cols-2', bands.length === 2);
    }
    const htmlParts = [];
    const portraitsToDraw = [];
    for (let bi = 0; bi < bands.length; bi++) {
      const band = bands[bi];
      const isSpecialBand = Boolean(band.isSpecialGuestBand || band.kind === 'special_guest');
      const cardCls = isSpecialBand
        ? 'is-special-guest'
        : ((band.kind === 'clean' || band.kind === 'pure_boon')
          ? 'is-boon'
          : ((band.kind === 'mixed' || band.kind === 'trojan_horse') ? 'is-trojan' : 'is-outcast'));
      const specialAbilityPill = (isSpecialBand && band.signatureAbility)
        ? `<div class="guest-ability-pill" style="margin:4px 0;" title="${escapeLogHtml(band.signatureAbility.desc || '')}">\u2605 ${escapeLogHtml(band.signatureAbility.name || '')}</div>`
        : '';
      const payoutHtml = (band.marksPayout || 0) > 0
        ? `<div class="cr-payout-tag">\uD83E\uDE99 +${band.marksPayout} Civic Marks &bull; ${escapeLogHtml(band.supplyLabel || '')}</div>`
        : `<div class="cr-payout-tag is-minor">Provisions: ${escapeLogHtml(band.supplyLabel || 'Light')}</div>`;
      const trs = Array.isArray(band.travelers) ? band.travelers : [];
      const trHtml = [];
      for (let ti = 0; ti < trs.length; ti++) {
        const tr = trs[ti];
        const cid = `cr-portrait-${bi}-${ti}`;
        portraitsToDraw.push({ cid, tr });
        const roleTxt = tr.aspiringGenius
          ? `${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(tr.preferredCalling) : tr.preferredCalling} (\u2726 Asp. ${tr.aspiringGenius})`
          : (tr.isCommonfolk ? 'Commonfolk' : (tr.preferredCalling || 'Villager'));
        const sexTxt = tr.isFemale ? 'F' : 'M';
        const traitPills = [];
        const trList = Array.isArray(tr.traits) ? tr.traits : [];
        for (let xi = 0; xi < trList.length; xi++) {
          const tid = trList[xi];
          const tDef = (Sim.TRAITS && Sim.TRAITS[tid]) ? Sim.TRAITS[tid] : null;
          const tName = tDef ? tDef.name : tid;
          const isDark = Boolean(tDef && tDef.category === 'dark') || tid === 'cold_blooded';
          const isMaskedSlot = (tr.maskedTraitIndex === xi);
          if (isMaskedSlot && !scout.pierced) {
            traitPills.push(`<span class="cr-trait cr-trait-masked" title="An active Guard or Sleuth reveals hidden traveler pasts">[??? Suspicious Past]</span>`);
          } else if (isMaskedSlot && scout.pierced) {
            const scoutTag = scout.by === 'sleuth' ? 'Unmasked' : 'Scouted';
            traitPills.push(`<span class="cr-trait cr-trait-unmasked" title="${scoutTag} by ${escapeLogHtml(scout.scoutName)}">${escapeLogHtml(tName)} (${scoutTag})</span>`);
          } else {
            traitPills.push(`<span class="cr-trait ${isDark ? 'cr-trait-risk' : 'cr-trait-boon'}" title="${escapeLogHtml(tDef ? tDef.desc : '')}">${escapeLogHtml(tName)}</span>`);
          }
        }
        trHtml.push(
          `<div class="cr-traveler-row">` +
            `<canvas id="${cid}" class="cr-portrait" width="44" height="44"></canvas>` +
            `<div class="cr-tr-meta">` +
              `<div class="cr-tr-name">${escapeLogHtml(tr.name)} <span style="color:#94a3b8;font-weight:500;font-size:9.6px">${Math.round(tr.ageDays || 20)}d ${sexTxt}</span></div>` +
              `<div class="cr-tr-role">${escapeLogHtml(roleTxt)}</div>` +
              `<div class="cr-tr-traits">${traitPills.join('')}</div>` +
            `</div>` +
          `</div>`
        );
      }
      htmlParts.push(
        `<div class="cr-card ${cardCls}">` +
          `<div class="cr-card-head"><span class="cr-card-title">${escapeLogHtml(band.title)}</span><span class="cr-risk-pill">${escapeLogHtml(band.riskTag || '')}</span></div>` +
          `<div class="cr-card-sub">${escapeLogHtml(band.gateBlurb || band.subtitle || '')}</div>` +
          specialAbilityPill +
          payoutHtml +
          `<div class="cr-travelers">${trHtml.join('')}</div>` +
          `<button type="button" class="cr-admit-btn" data-cr-choice="${bi}">Admit ${trs.length === 1 ? 'Traveler' : `Band (${trs.length})`}</button>` +
        `</div>`
      );
    }
    crBandsEl.innerHTML = htmlParts.join('');
    crOverlayEl.classList.remove('hidden');

    if (Sim.Appearances && Sim.Appearances.drawPortrait) {
      for (let pi = 0; pi < portraitsToDraw.length; pi++) {
        const { cid, tr } = portraitsToDraw[pi];
        const cv = document.getElementById(cid);
        if (!cv || !cv.getContext) continue;
        const pctx = cv.getContext('2d');
        if (!pctx) continue;
        pctx.imageSmoothingEnabled = false;
        pctx.clearRect(0, 0, cv.width, cv.height);
        Sim.Appearances.drawPortrait(pctx, 0, 0, cv.width, {
          id: 0,
          name: tr.name,
          isFemale: tr.isFemale,
          lookBits: tr.lookBits,
          ageDays: tr.ageDays,
          calling: tr.isCommonfolk ? 'Villager' : (tr.preferredCalling || 'Villager'),
          geniusRole: '',
          traits: tr.traits,
          color: tr.color,
          isCommonfolk: Boolean(tr.isCommonfolk),
          tool: 'none',
          armor: 'none',
          alive: true,
          battleScars: 0
        }, { hour: w.hour !== undefined ? w.hour : 12, isIndoors: false, inSnow: w.weather === 'Snow' });
      }
    }
  }

  function stepCrossroadsUi() {
    if (!ensureCrossroadsDomRefs()) return;
    const w = App.world;
    const cr = (w && w.crossroads) ? w.crossroads : null;
    if (!cr || !cr.active || App.inMainMenu) {
      App._crWallLastMs = 0;
      if (crOverlayEl && !crOverlayEl.classList.contains('hidden')) {
        renderCrossroadsOverlay(true);
      }
      return;
    }
    renderCrossroadsOverlay(false);

    if (App._crHandledPauseEventId !== cr.eventId) {
      App._crHandledPauseEventId = cr.eventId;
      App._crWallLastMs = 0;
      if (loadCrPauseOnArrive() && App.simSpeed > 0) {
        App._crPrePauseSpeed = App.simSpeed;
        App._crAutoPausedEventId = cr.eventId;
        App.simSpeed = 0;
        if (App.syncLiveSpeedButtons) App.syncLiveSpeedButtons();
      }
    }

    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    let wallDt = 0;
    if (!App._crWallLastMs || App._crWallLastMs <= 0) {
      App._crWallLastMs = nowMs;
    } else {
      wallDt = Math.max(0, Math.min(0.25, (nowMs - App._crWallLastMs) / 1000));
      App._crWallLastMs = nowMs;
    }

    if (App.simSpeed > 0 && !App.activeVignette) {
      cr.remainingSec = Math.max(0, (typeof cr.remainingSec === 'number' ? cr.remainingSec : 20) - wallDt);
    }
    const total = Math.max(1, cr.totalSec || 20);
    const pct = Math.max(0, Math.min(100, (cr.remainingSec / total) * 100));
    if (crTimerFillEl) crTimerFillEl.style.width = `${pct.toFixed(1)}%`;
    if (crTimerLabelEl) {
      crTimerLabelEl.textContent = (App.simSpeed > 0 && !App.activeVignette)
        ? `Auto-resolve in ${Math.ceil(cr.remainingSec)}s`
        : `Paused \u2022 ${Math.ceil(cr.remainingSec)}s left`;
    }
    syncCrossroadsPauseButton();
    if (cr.remainingSec <= 0) {
      resolveCrossroadsAndSync(cr.autoChoiceIndex || 0, true);
    }
  }
  ensureCrossroadsDomRefs();

  // --- v2.8.5: Non-Blocking 5-Step Guided Tutorial, Rich Hover Tooltips & Quick Controls Popover ---
  const TUTORIAL_DONE_KEY = 'illmanor_tutorial_done';
  const TUTORIAL_STEPS = Object.freeze([
    Object.freeze({ id: 'explore',       title: 'Explore the Valley',   desc: 'Pan camera (WASD / drag) or adjust speed (Space to pause).' }),
    Object.freeze({ id: 'inspect',       title: 'Meet the Locals',      desc: 'Click any villager to see their calling, traits & live thoughts.' }),
    Object.freeze({ id: 'plan_district', title: 'Plan a District',      desc: 'Open Zoning, pick a district, and Left-Click + Drag a box.' }),
    Object.freeze({ id: 'trim_zone',     title: 'Trim with Right-Drag', desc: 'Right-Click + Drag over a zone to erase only the active layer (or Esc).' }),
    Object.freeze({ id: 'boost_morale',  title: 'Boost Morale',         desc: 'Spend Civic Marks in Civic & Fun to place a morale prop.' })
  ]);
  const ACTION_TO_STEP_IDX = Object.freeze({
    camera_pan: 0,
    speed_change: 0,
    inspect_npc: 1,
    zone_left_drag: 2,
    zone_right_drag: 3,
    zone_cancel_esc: 3,
    place_prop: 4
  });

  const tutCardEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('tutorial-card') : null;
  const tutProgEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('tutorial-progress') : null;
  const tutListEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('tutorial-steps-list') : null;
  const tutCompleteEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('tutorial-complete') : null;
  const tutSkipBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-tutorial-skip') : null;
  const tutDoneBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-tutorial-done') : null;

  const helpBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-help') : null;
  const helpPopEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('help-popover') : null;
  const helpCloseBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-help-close') : null;
  const helpReplayBtnEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('btn-help-replay-tutorial') : null;
  const richTipEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('hud-rich-tooltip') : null;

  let tutStorage = (typeof localStorage !== 'undefined' && localStorage) ? localStorage : null;
  const tutCompleted = [false, false, false, false, false];
  let tutDismissed = false;

  function readTutDone() {
    try {
      return Boolean(tutStorage && tutStorage.getItem && tutStorage.getItem(TUTORIAL_DONE_KEY) === '1');
    } catch (_) {
      return false;
    }
  }
  function writeTutDone(done) {
    try {
      if (!tutStorage) return;
      if (done && tutStorage.setItem) tutStorage.setItem(TUTORIAL_DONE_KEY, '1');
      else if (!done && tutStorage.removeItem) tutStorage.removeItem(TUTORIAL_DONE_KEY);
    } catch (_) {}
  }

  tutDismissed = readTutDone();

  function getTutCompletedCount() {
    let c = 0;
    for (let i = 0; i < tutCompleted.length; i++) if (tutCompleted[i]) c++;
    return c;
  }

  function renderTutorial() {
    const doneCount = getTutCompletedCount();
    const allDone = doneCount === TUTORIAL_STEPS.length;
    if (tutCardEl && tutCardEl.classList) {
      tutCardEl.classList.toggle('hidden', tutDismissed);
    }
    if (tutProgEl) {
      tutProgEl.textContent = `${doneCount}/${TUTORIAL_STEPS.length}`;
    }
    if (tutListEl) {
      let activeIdx = -1;
      for (let i = 0; i < tutCompleted.length; i++) {
        if (!tutCompleted[i]) { activeIdx = i; break; }
      }
      let html = '';
      for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
        const st = TUTORIAL_STEPS[i];
        const isDone = tutCompleted[i];
        const isAct = !isDone && i === activeIdx;
        const cls = isDone ? 'tutorial-step is-done' : (isAct ? 'tutorial-step is-active' : 'tutorial-step');
        html += `<li class="${cls}" data-tutorial-step="${st.id}">` +
          `<span class="tutorial-check">${isDone ? '\u2713' : (i + 1)}</span>` +
          `<span class="tutorial-step-body">` +
          `<span class="tutorial-step-title">${escapeLogHtml(st.title)}</span>` +
          `<span class="tutorial-step-desc">${escapeLogHtml(st.desc)}</span>` +
          `</span></li>`;
      }
      tutListEl.innerHTML = html;
    }
    if (tutCompleteEl && tutCompleteEl.classList) {
      tutCompleteEl.classList.toggle('hidden', !allDone);
    }
  }

  const Tutorial = {
    DONE_KEY: TUTORIAL_DONE_KEY,
    STEPS: TUTORIAL_STEPS,
    _setStorage(store) {
      tutStorage = store || null;
      tutDismissed = readTutDone();
      renderTutorial();
    },
    getState() {
      const doneCount = getTutCompletedCount();
      return {
        dismissed: tutDismissed,
        completed: tutCompleted.slice(),
        doneCount,
        total: TUTORIAL_STEPS.length,
        isComplete: doneCount === TUTORIAL_STEPS.length
      };
    },
    isDismissed() { return tutDismissed; },
    isComplete() { return getTutCompletedCount() === TUTORIAL_STEPS.length; },
    completeStep(idOrIdx) {
      if (tutDismissed) return false;
      let idx = -1;
      if (typeof idOrIdx === 'number') {
        if (idOrIdx >= 0 && idOrIdx < TUTORIAL_STEPS.length) idx = idOrIdx | 0;
      } else {
        for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
          if (TUTORIAL_STEPS[i].id === idOrIdx) { idx = i; break; }
        }
      }
      if (idx < 0 || tutCompleted[idx]) return false;
      tutCompleted[idx] = true;
      renderTutorial();
      return true;
    },
    onAction(actionType) {
      if (App && App.inMainMenu) return false;
      if (tutDismissed || getTutCompletedCount() === TUTORIAL_STEPS.length) return false;
      const idx = ACTION_TO_STEP_IDX[actionType];
      if (idx === undefined) return false;
      if (tutCompleted[idx]) return false;
      tutCompleted[idx] = true;
      renderTutorial();
      return true;
    },
    dismiss() {
      tutDismissed = true;
      writeTutDone(true);
      renderTutorial();
    },
    replay() {
      tutDismissed = false;
      for (let i = 0; i < tutCompleted.length; i++) tutCompleted[i] = false;
      if (App) App._tutCamNotified = false;
      writeTutDone(false);
      closeHelpPopover();
      renderTutorial();
    },
    render: renderTutorial
  };
  Sim.Tutorial = Tutorial;
  App.Tutorial = Tutorial;

  function isHelpPopoverOpen() {
    return Boolean(helpPopEl && helpPopEl.classList && !helpPopEl.classList.contains('hidden'));
  }
  function openHelpPopover() {
    if (!helpPopEl || !helpPopEl.classList) return;
    helpPopEl.classList.remove('hidden');
    if (helpBtnEl) {
      if (helpBtnEl.classList) helpBtnEl.classList.add('active');
      if (helpBtnEl.setAttribute) helpBtnEl.setAttribute('aria-expanded', 'true');
    }
  }
  function closeHelpPopover() {
    if (!helpPopEl || !helpPopEl.classList) return;
    helpPopEl.classList.add('hidden');
    if (helpBtnEl) {
      if (helpBtnEl.classList) helpBtnEl.classList.remove('active');
      if (helpBtnEl.setAttribute) helpBtnEl.setAttribute('aria-expanded', 'false');
    }
  }
  function toggleHelpPopover() {
    if (isHelpPopoverOpen()) closeHelpPopover();
    else openHelpPopover();
  }

  if (tutSkipBtnEl && tutSkipBtnEl.addEventListener) {
    tutSkipBtnEl.addEventListener('click', () => Tutorial.dismiss());
  }
  if (tutDoneBtnEl && tutDoneBtnEl.addEventListener) {
    tutDoneBtnEl.addEventListener('click', () => Tutorial.dismiss());
  }
  if (helpBtnEl && helpBtnEl.addEventListener) {
    helpBtnEl.addEventListener('click', (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      toggleHelpPopover();
    });
  }
  if (helpCloseBtnEl && helpCloseBtnEl.addEventListener) {
    helpCloseBtnEl.addEventListener('click', () => closeHelpPopover());
  }
  if (helpReplayBtnEl && helpReplayBtnEl.addEventListener) {
    helpReplayBtnEl.addEventListener('click', () => Tutorial.replay());
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', (e) => {
      if (!isHelpPopoverOpen()) return;
      const t = e && e.target;
      if (helpPopEl && helpPopEl.contains && helpPopEl.contains(t)) return;
      if (helpBtnEl && helpBtnEl.contains && helpBtnEl.contains(t)) return;
      closeHelpPopover();
    });
  }

  // Instant rich hover tooltips for Town-Planning & Civic/Fun toolbar buttons
  let activeRichTipBtn = null;
  function hideRichTooltip() {
    if (activeRichTipBtn) {
      const saved = activeRichTipBtn.dataset && activeRichTipBtn.dataset._nativeTitle;
      if (saved && activeRichTipBtn.setAttribute) {
        activeRichTipBtn.setAttribute('title', saved);
      }
      if (activeRichTipBtn.dataset) delete activeRichTipBtn.dataset._nativeTitle;
      activeRichTipBtn = null;
    }
    if (richTipEl && richTipEl.classList) richTipEl.classList.add('hidden');
  }
  function showRichTooltip(btn) {
    if (!richTipEl || !btn || !btn.getAttribute) return;
    if (btn.hasAttribute && btn.hasAttribute('data-tip')) return;
    if (activeRichTipBtn && activeRichTipBtn !== btn) hideRichTooltip();
    const raw = (btn.dataset && btn.dataset._nativeTitle) || btn.getAttribute('title') || '';
    if (!raw) return;
    if (btn.dataset) btn.dataset._nativeTitle = raw;
    if (btn.removeAttribute) btn.removeAttribute('title');
    activeRichTipBtn = btn;
    const lines = raw.split('\n');
    const first = lines[0] || '';
    const sepIdx = first.indexOf(':');
    let html = '';
    if (lines.length >= 2 && sepIdx > 0 && sepIdx < 36) {
      html += `<div class="hrt-title">${escapeLogHtml(first.slice(0, sepIdx))}</div>`;
      html += `<div class="hrt-body">${escapeLogHtml(first.slice(sepIdx + 1).trim())}</div>`;
      html += `<div class="hrt-footer">${escapeLogHtml(lines.slice(1).join(' • '))}</div>`;
    } else if (lines.length >= 2) {
      html += `<div class="hrt-title">${escapeLogHtml(first)}</div>`;
      html += `<div class="hrt-body">${escapeLogHtml(lines.slice(1).join('\n'))}</div>`;
    } else {
      html += `<div class="hrt-body">${escapeLogHtml(first)}</div>`;
    }
    richTipEl.innerHTML = html;
    richTipEl.classList.remove('hidden');
    if (btn.getBoundingClientRect && richTipEl.style) {
      const rect = btn.getBoundingClientRect();
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 1280;
      const tipW = (richTipEl.offsetWidth > 0) ? richTipEl.offsetWidth : 280;
      const tipH = (richTipEl.offsetHeight > 0) ? richTipEl.offsetHeight : 64;
      const left = Math.max(8, Math.min(vw - tipW - 8, rect.left));
      const top = Math.max(8, rect.top - tipH - 8);
      richTipEl.style.left = `${Math.round(left)}px`;
      richTipEl.style.top = `${Math.round(top)}px`;
    }
  }
  function bindRichTooltips(container, selector) {
    if (!container || !container.addEventListener) return;
    container.addEventListener('mouseover', (e) => {
      const btn = e && e.target && e.target.closest ? e.target.closest(selector) : null;
      if (btn) showRichTooltip(btn);
    });
    container.addEventListener('mouseout', (e) => {
      if (!activeRichTipBtn) return;
      const rel = e && e.relatedTarget;
      if (rel && activeRichTipBtn.contains && activeRichTipBtn.contains(rel)) return;
      hideRichTooltip();
    });
    container.addEventListener('focusin', (e) => {
      const btn = e && e.target && e.target.closest ? e.target.closest(selector) : null;
      if (btn) showRichTooltip(btn);
    });
    container.addEventListener('focusout', () => hideRichTooltip());
  }
  bindRichTooltips(zoningBarEl, '.zone-btn');
  bindRichTooltips(civicFunBarEl, '.civic-place-btn');
  renderTutorial();

  // --- v2.9.0 / v3.1.1: Shared Persistent Viewport-Clamped Draggable Windows Helper ---
  const WINDOW_LAYOUT_KEY = 'illmanor_window_layout';
  const _draggableRegistry = [];
  let _dragResizeBound = false;
  let _floatZCounter = 420;

  function readWindowLayout() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
        const raw = localStorage.getItem(WINDOW_LAYOUT_KEY);
        if (!raw) return Object.create(null);
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return Object.create(null);
  }

  function writeWindowLayout(map) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        localStorage.setItem(WINDOW_LAYOUT_KEY, JSON.stringify(map || {}));
      }
    } catch (_) {}
  }

  function clearWindowLayout() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.removeItem === 'function') {
        localStorage.removeItem(WINDOW_LAYOUT_KEY);
      }
    } catch (_) {}
  }

  function savePanelLayoutRecord(rec) {
    if (!rec || !rec.id || !rec.panelEl) return;
    const map = readWindowLayout();
    if (!rec.moved) {
      if (Object.prototype.hasOwnProperty.call(map, rec.id)) {
        delete map[rec.id];
        writeWindowLayout(map);
      }
      return;
    }
    const s = rec.panelEl.style || {};
    const left = parseFloat(s.left);
    const top = parseFloat(s.top);
    const width = parseFloat(s.width);
    const height = parseFloat(s.height);
    map[rec.id] = {
      moved: true,
      left: Number.isFinite(left) ? Math.round(left) : 0,
      top: Number.isFinite(top) ? Math.round(top) : 0,
      width: Number.isFinite(width) && width > 0 ? Math.round(width) : 0,
      height: Number.isFinite(height) && height > 0 ? Math.round(height) : 0
    };
    writeWindowLayout(map);
  }

  function nextFloatZ() {
    _floatZCounter += 1;
    if (_floatZCounter >= 760) {
      _floatZCounter = 420;
      const floated = [];
      for (let i = 0; i < _draggableRegistry.length; i++) {
        const r = _draggableRegistry[i];
        if (r && r.moved && r.panelEl && r.panelEl.style) floated.push(r);
      }
      floated.sort((a, b) => (parseInt(a.panelEl.style.zIndex, 10) || 420) - (parseInt(b.panelEl.style.zIndex, 10) || 420));
      for (let i = 0; i < floated.length; i++) {
        floated[i].panelEl.style.zIndex = String(420 + i);
      }
      _floatZCounter = 420 + floated.length;
    }
    return _floatZCounter;
  }

  function clampDragPosition(left, top, panelW, panelH, viewW, viewH, margin = 8) {
    const m = Math.max(0, Number(margin) || 0);
    const w = Math.max(0, Number(panelW) || 0);
    const h = Math.max(0, Number(panelH) || 0);
    const vw = Math.max(w, Number(viewW) || 0);
    const vh = Math.max(h, Number(viewH) || 0);
    const minLeft = (w + m * 2 > vw) ? 0 : m;
    const maxLeft = Math.max(minLeft, vw - w - m);
    const minTop = (h + m * 2 > vh) ? 0 : m;
    const maxTop = Math.max(minTop, vh - h - m);
    return {
      left: Math.round(Math.max(minLeft, Math.min(maxLeft, Number(left) || 0))),
      top: Math.round(Math.max(minTop, Math.min(maxTop, Number(top) || 0)))
    };
  }

  function clampDraggableRecord(rec) {
    if (!rec || !rec.moved || !rec.panelEl || !rec.panelEl.style) return false;
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1280;
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 720;
    const margin = rec.margin !== undefined ? rec.margin : 8;
    const minW = rec.minWidth || 200;
    const minH = rec.minHeight || 120;
    const s = rec.panelEl.style;
    const rect = (typeof rec.panelEl.getBoundingClientRect === 'function')
      ? rec.panelEl.getBoundingClientRect()
      : { left: parseFloat(s.left) || 0, top: parseFloat(s.top) || 0, width: parseFloat(s.width) || 260, height: parseFloat(s.height) || 220 };
    const maxW = Math.max(minW, vw - margin * 2);
    const maxH = Math.max(minH, vh - margin * 2);
    let curW = parseFloat(s.width);
    if (!Number.isFinite(curW) || curW <= 0) curW = rect.width || 260;
    let curH = parseFloat(s.height);
    if (!Number.isFinite(curH) || curH <= 0) curH = rect.height || 220;
    const nextW = Math.round(Math.min(maxW, Math.max(rec.resizable ? minW : 0, curW)));
    const nextH = Math.round(Math.min(maxH, Math.max(rec.lockHeight ? minH : 0, curH)));
    if (rec.resizable || (parseFloat(s.width) > maxW)) s.width = `${nextW}px`;
    if (rec.lockHeight || (parseFloat(s.height) > maxH)) s.height = `${nextH}px`;
    s.maxHeight = `${maxH}px`;
    const curLeft = Number.isFinite(parseFloat(s.left)) ? parseFloat(s.left) : rect.left;
    const curTop = Number.isFinite(parseFloat(s.top)) ? parseFloat(s.top) : rect.top;
    const c = clampDragPosition(curLeft, curTop, nextW, nextH, vw, vh, margin);
    s.left = `${c.left}px`;
    s.top = `${c.top}px`;
    s.right = 'auto';
    s.bottom = 'auto';
    savePanelLayoutRecord(rec);
    return true;
  }

  const SIDEBAR_SPLIT_KEY = 'illmanor_sidebar_split';
  const SIDEBAR_SPLIT_DEFAULT = 0.55;
  const SIDEBAR_PANE_MIN_PX = 120;
  let _sidebarSplitRatio = SIDEBAR_SPLIT_DEFAULT;

  function readSidebarSplitRatio() {
    try {
      if (typeof localStorage === 'undefined') return SIDEBAR_SPLIT_DEFAULT;
      const raw = parseFloat(localStorage.getItem(SIDEBAR_SPLIT_KEY));
      if (Number.isFinite(raw) && raw > 0.05 && raw < 0.95) return raw;
    } catch (_) {}
    return SIDEBAR_SPLIT_DEFAULT;
  }

  function writeSidebarSplitRatio(ratio) {
    try {
      if (typeof localStorage !== 'undefined' && Number.isFinite(ratio)) {
        localStorage.setItem(SIDEBAR_SPLIT_KEY, ratio.toFixed(4));
      }
    } catch (_) {}
  }

  function clearSidebarSplitRatio() {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(SIDEBAR_SPLIT_KEY);
    } catch (_) {}
  }

  function syncSidebarSplitter(resetDefault = false) {
    if (typeof document === 'undefined' || !document.querySelector) return false;
    const sidebarEl = document.querySelector('.sidebar');
    const inspEl = document.querySelector('.inspector-panel');
    const logPanelEl = document.querySelector('.log-panel');
    const splitEl = document.getElementById ? document.getElementById('sidebar-splitter') : document.querySelector('#sidebar-splitter');
    if (resetDefault) {
      _sidebarSplitRatio = SIDEBAR_SPLIT_DEFAULT;
      clearSidebarSplitRatio();
    }
    if (!inspEl || !logPanelEl || !splitEl) return false;
    const inspFloated = Boolean(inspEl.classList && inspEl.classList.contains('is-floated'));
    const logFloated = Boolean(logPanelEl.classList && logPanelEl.classList.contains('is-floated'));
    if (inspFloated || logFloated) {
      if (splitEl.classList) splitEl.classList.add('hidden');
      if (!inspFloated && inspEl.style) {
        inspEl.style.flex = '1 1 0';
        inspEl.style.height = 'auto';
        inspEl.style.maxHeight = 'none';
      }
      if (!logFloated && logPanelEl.style) {
        logPanelEl.style.flex = '1 1 0';
        logPanelEl.style.height = 'auto';
        logPanelEl.style.maxHeight = 'none';
      }
      return true;
    }
    if (splitEl.classList) splitEl.classList.remove('hidden');
    const sbH = (sidebarEl && typeof sidebarEl.getBoundingClientRect === 'function')
      ? sidebarEl.getBoundingClientRect().height
      : 0;
    const spH = (typeof splitEl.getBoundingClientRect === 'function')
      ? (splitEl.getBoundingClientRect().height || 8)
      : 8;
    const availH = sbH > 0 ? Math.max(0, sbH - spH) : 0;
    if (availH <= 0) {
      const pct = Math.max(20, Math.min(80, _sidebarSplitRatio * 100));
      if (inspEl.style) {
        inspEl.style.flex = `0 0 ${pct.toFixed(2)}%`;
        inspEl.style.height = '';
        inspEl.style.maxHeight = 'none';
      }
      if (logPanelEl.style) {
        logPanelEl.style.flex = '1 1 0';
        logPanelEl.style.height = '';
        logPanelEl.style.maxHeight = 'none';
      }
      return true;
    }
    const minPane = Math.min(SIDEBAR_PANE_MIN_PX, Math.floor(availH * 0.45));
    const maxTop = Math.max(minPane, availH - minPane);
    const topPx = Math.round(Math.max(minPane, Math.min(maxTop, availH * _sidebarSplitRatio)));
    if (inspEl.style) {
      inspEl.style.flex = `0 0 ${topPx}px`;
      inspEl.style.height = `${topPx}px`;
      inspEl.style.maxHeight = 'none';
    }
    if (logPanelEl.style) {
      logPanelEl.style.flex = '1 1 0';
      logPanelEl.style.height = '';
      logPanelEl.style.maxHeight = 'none';
    }
    return true;
  }

  function initSidebarSplitter() {
    if (typeof document === 'undefined' || !document.getElementById) return false;
    const splitEl = document.getElementById('sidebar-splitter');
    if (!splitEl || splitEl._splitterBound) return false;
    splitEl._splitterBound = true;
    _sidebarSplitRatio = readSidebarSplitRatio();

    let dragging = false;
    let ptrId = null;

    const applyPointerY = (clientY) => {
      const sidebarEl = document.querySelector ? document.querySelector('.sidebar') : null;
      const inspEl = document.querySelector ? document.querySelector('.inspector-panel') : null;
      const logPanelEl = document.querySelector ? document.querySelector('.log-panel') : null;
      if (!sidebarEl || !inspEl || !logPanelEl) return;
      if ((inspEl.classList && inspEl.classList.contains('is-floated')) ||
          (logPanelEl.classList && logPanelEl.classList.contains('is-floated'))) return;
      const sbRect = sidebarEl.getBoundingClientRect ? sidebarEl.getBoundingClientRect() : { top: 0, height: 700 };
      const spH = splitEl.getBoundingClientRect ? (splitEl.getBoundingClientRect().height || 8) : 8;
      const availH = Math.max(1, sbRect.height - spH);
      const minPane = Math.min(SIDEBAR_PANE_MIN_PX, Math.floor(availH * 0.45));
      const maxTop = Math.max(minPane, availH - minPane);
      const rawTop = (clientY || 0) - sbRect.top - (spH * 0.5);
      const topPx = Math.round(Math.max(minPane, Math.min(maxTop, rawTop)));
      _sidebarSplitRatio = topPx / availH;
      if (inspEl.style) {
        inspEl.style.flex = `0 0 ${topPx}px`;
        inspEl.style.height = `${topPx}px`;
      }
      if (logPanelEl.style) {
        logPanelEl.style.flex = '1 1 0';
        logPanelEl.style.height = '';
      }
    };

    splitEl.addEventListener('pointerdown', (e) => {
      if (!e || (e.button !== undefined && e.button !== 0)) return;
      dragging = true;
      ptrId = e.pointerId;
      if (splitEl.classList) splitEl.classList.add('is-dragging');
      try { if (splitEl.setPointerCapture && ptrId !== undefined) splitEl.setPointerCapture(ptrId); } catch (_) {}
      if (typeof e.preventDefault === 'function') e.preventDefault();
    });

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pointermove', (e) => {
        if (!dragging || !e) return;
        if (ptrId !== null && e.pointerId !== undefined && e.pointerId !== ptrId) return;
        applyPointerY(e.clientY);
        if (typeof e.preventDefault === 'function') e.preventDefault();
      });
      const endSplitDrag = () => {
        if (!dragging) return;
        dragging = false;
        if (splitEl.classList) splitEl.classList.remove('is-dragging');
        try { if (splitEl.releasePointerCapture && ptrId !== null) splitEl.releasePointerCapture(ptrId); } catch (_) {}
        ptrId = null;
        writeSidebarSplitRatio(_sidebarSplitRatio);
      };
      window.addEventListener('pointerup', endSplitDrag);
      window.addEventListener('pointercancel', endSplitDrag);
    }

    splitEl.addEventListener('dblclick', (e) => {
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      syncSidebarSplitter(true);
    });
    return true;
  }

  function clampAllDraggablePanels() {
    for (let i = 0; i < _draggableRegistry.length; i++) {
      const rec = _draggableRegistry[i];
      if (rec && rec.moved) clampDraggableRecord(rec);
    }
    syncSidebarSplitter(false);
  }

  function cancelAllDraggableInteractions() {
    for (let i = 0; i < _draggableRegistry.length; i++) {
      const rec = _draggableRegistry[i];
      if (rec && typeof rec.cancelInteraction === 'function') rec.cancelInteraction();
    }
  }

  function resetDraggablePanel(panelEl, skipStorage = false) {
    if (!panelEl) return false;
    for (let i = 0; i < _draggableRegistry.length; i++) {
      const rec = _draggableRegistry[i];
      if (!rec || rec.panelEl !== panelEl) continue;
      if (typeof rec.cancelInteraction === 'function') rec.cancelInteraction();
      const s = rec.panelEl.style;
      const o = rec.orig;
      if (s) {
        s.position = o.position;
        s.left = o.left;
        s.top = o.top;
        s.right = o.right;
        s.bottom = o.bottom;
        s.width = o.width;
        s.height = o.height;
        s.maxHeight = o.maxHeight;
        s.margin = o.margin;
        s.transform = o.transform;
        s.zIndex = o.zIndex;
        s.pointerEvents = o.pointerEvents;
      }
      if (rec.panelEl.classList) {
        rec.panelEl.classList.remove('is-dragging');
        rec.panelEl.classList.remove('is-floated');
      }
      const wasMoved = rec.moved;
      rec.moved = false;
      if (!skipStorage) savePanelLayoutRecord(rec);
      syncSidebarSplitter(false);
      return wasMoved;
    }
    return false;
  }

  function resetDraggablePanels() {
    for (let i = 0; i < _draggableRegistry.length; i++) {
      const rec = _draggableRegistry[i];
      if (rec && rec.panelEl) resetDraggablePanel(rec.panelEl, true);
    }
    clearWindowLayout();
  }

  function resetAllWindows() {
    cancelAllDraggableInteractions();
    clearWindowLayout();
    for (let i = 0; i < _draggableRegistry.length; i++) {
      const rec = _draggableRegistry[i];
      if (rec && rec.panelEl) resetDraggablePanel(rec.panelEl, true);
    }
    _floatZCounter = 420;
    syncSidebarSplitter(true);
    if (typeof closeHelpPopover === 'function') closeHelpPopover();
    if (Sim.UITips && typeof Sim.UITips.hide === 'function') Sim.UITips.hide();
    return true;
  }

  function makeDraggable(panelEl, handleEl, opts = null) {
    if (!panelEl || !handleEl || handleEl._draggableBound) return false;
    handleEl._draggableBound = true;
    const panelId = (opts && opts.id) ? String(opts.id) : '';
    const margin = (opts && typeof opts.margin === 'number') ? opts.margin : 8;
    const lockHeight = Boolean(opts && opts.lockHeight);
    const resizable = Boolean(opts && opts.resizable);
    const minW = (opts && typeof opts.minWidth === 'number') ? opts.minWidth : 240;
    const minH = (opts && typeof opts.minHeight === 'number') ? opts.minHeight : 150;
    const ignoreSel = 'button, input, select, textarea, a, label, .tab-btn, .rename-inline-btn, [data-action], [data-tab]';
    if (handleEl.classList) handleEl.classList.add('is-draggable-handle');

    const ps = panelEl.style || {};
    const rec = {
      id: panelId,
      panelEl,
      handleEl,
      margin,
      lockHeight,
      resizable,
      minWidth: minW,
      minHeight: minH,
      moved: false,
      cancelInteraction: null,
      orig: {
        position: ps.position || '',
        left: ps.left || '',
        top: ps.top || '',
        right: ps.right || '',
        bottom: ps.bottom || '',
        width: ps.width || '',
        height: ps.height || '',
        maxHeight: ps.maxHeight || '',
        margin: ps.margin || '',
        transform: ps.transform || '',
        zIndex: ps.zIndex || '',
        pointerEvents: ps.pointerEvents || ''
      }
    };
    _draggableRegistry.push(rec);

    if (!_dragResizeBound && typeof window !== 'undefined' && window.addEventListener) {
      _dragResizeBound = true;
      window.addEventListener('resize', clampAllDraggablePanels);
      window.addEventListener('blur', cancelAllDraggableInteractions);
    }

    // Restore persisted layout if present (clamped to current viewport)
    if (panelId) {
      const savedMap = readWindowLayout();
      const saved = savedMap && savedMap[panelId];
      if (saved && saved.moved && panelEl.style) {
        rec.moved = true;
        panelEl.style.position = 'fixed';
        panelEl.style.left = `${saved.left || 0}px`;
        panelEl.style.top = `${saved.top || 0}px`;
        panelEl.style.right = 'auto';
        panelEl.style.bottom = 'auto';
        panelEl.style.margin = '0';
        panelEl.style.transform = 'none';
        if (saved.width > 0) panelEl.style.width = `${saved.width}px`;
        if (saved.height > 0 && lockHeight) panelEl.style.height = `${saved.height}px`;
        panelEl.style.zIndex = String(nextFloatZ());
        if (panelEl.classList) panelEl.classList.add('is-floated');
        clampDraggableRecord(rec);
      }
    }

    let pendingDrag = false;
    let dragging = false;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;
    let panelW = 0;
    let panelH = 0;
    let resizing = false;
    let rPtrId = null;
    let rStartX = 0, rStartY = 0, rStartW = 0, rStartH = 0, rLeft = 0, rTop = 0;
    const resizer = (resizable && typeof panelEl.querySelector === 'function')
      ? panelEl.querySelector('.panel-resize-handle')
      : null;

    rec.cancelInteraction = () => {
      pendingDrag = false;
      if (dragging) {
        dragging = false;
        try {
          if (handleEl.releasePointerCapture && pointerId !== null) handleEl.releasePointerCapture(pointerId);
        } catch (_) {}
      }
      pointerId = null;
      if (resizing) {
        resizing = false;
        try {
          if (resizer && resizer.releasePointerCapture && rPtrId !== null) resizer.releasePointerCapture(rPtrId);
        } catch (_) {}
      }
      rPtrId = null;
      if (panelEl.classList) panelEl.classList.remove('is-dragging');
    };

    if (panelEl.addEventListener && !panelEl._floatFocusBound) {
      panelEl._floatFocusBound = true;
      panelEl.addEventListener('pointerdown', () => {
        if (rec.moved && panelEl.style) {
          panelEl.style.zIndex = String(nextFloatZ());
        }
      });
    }

    handleEl.addEventListener('pointerdown', (e) => {
      if (!e || (e.button !== undefined && e.button !== 0)) return;
      if (e.target && typeof e.target.closest === 'function' && e.target.closest(ignoreSel)) return;
      const rect = (typeof panelEl.getBoundingClientRect === 'function')
        ? panelEl.getBoundingClientRect()
        : { left: 0, top: 0, width: 260, height: 180 };
      pendingDrag = true;
      dragging = false;
      pointerId = e.pointerId;
      startX = e.clientX || 0;
      startY = e.clientY || 0;
      origLeft = rect.left;
      origTop = rect.top;
      panelW = rect.width || 260;
      panelH = rect.height || 180;
    });

    const onMove = (e) => {
      if ((!pendingDrag && !dragging) || !e) return;
      if (pointerId !== null && e.pointerId !== undefined && e.pointerId !== pointerId) return;
      const dx = (e.clientX || 0) - startX;
      const dy = (e.clientY || 0) - startY;
      const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1280;
      const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 720;
      if (!dragging) {
        if (Math.hypot(dx, dy) < 5) return;
        dragging = true;
        pendingDrag = false;
        rec.moved = true;
        const maxH = Math.max(180, vh - margin * 2);
        const clampedH = Math.min(Math.round(panelH), maxH);
        if (panelEl.style) {
          panelEl.style.position = 'fixed';
          panelEl.style.left = `${Math.round(origLeft)}px`;
          panelEl.style.top = `${Math.round(origTop)}px`;
          panelEl.style.right = 'auto';
          panelEl.style.bottom = 'auto';
          panelEl.style.margin = '0';
          panelEl.style.transform = 'none';
          panelEl.style.zIndex = String(nextFloatZ());
          if (panelW > 0) panelEl.style.width = `${Math.round(panelW)}px`;
          if (lockHeight && panelH > 0) panelEl.style.height = `${clampedH}px`;
          panelEl.style.maxHeight = `${maxH}px`;
        }
        panelH = lockHeight ? clampedH : Math.min(panelH, maxH);
        if (panelEl.classList) {
          panelEl.classList.add('is-floated');
          panelEl.classList.add('is-dragging');
        }
        syncSidebarSplitter(false);
        try {
          if (handleEl.setPointerCapture && pointerId !== undefined) handleEl.setPointerCapture(pointerId);
        } catch (_) {}
      }
      const c = clampDragPosition(origLeft + dx, origTop + dy, panelW, panelH, vw, vh, margin);
      if (panelEl.style) {
        panelEl.style.left = `${c.left}px`;
        panelEl.style.top = `${c.top}px`;
      }
      if (typeof e.preventDefault === 'function') e.preventDefault();
    };

    const onUp = () => {
      if (!pendingDrag && !dragging) return;
      const didDrag = dragging;
      pendingDrag = false;
      if (dragging) {
        dragging = false;
        if (panelEl.classList) panelEl.classList.remove('is-dragging');
        try {
          if (handleEl.releasePointerCapture && pointerId !== null) handleEl.releasePointerCapture(pointerId);
        } catch (_) {}
      }
      pointerId = null;
      if (didDrag) savePanelLayoutRecord(rec);
    };

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }

    if (opts && opts.dockBtnSelector && typeof panelEl.querySelector === 'function') {
      const dockBtn = panelEl.querySelector(opts.dockBtnSelector);
      if (dockBtn && !dockBtn._dockBound) {
        dockBtn._dockBound = true;
        dockBtn.addEventListener('click', (e) => {
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          resetDraggablePanel(panelEl);
        });
      }
      if (handleEl.addEventListener) {
        handleEl.addEventListener('dblclick', (e) => {
          if (e && e.target && typeof e.target.closest === 'function' && e.target.closest(ignoreSel)) return;
          if (rec.moved) resetDraggablePanel(panelEl);
        });
      }
    }

    if (resizer && !resizer._resizeBound) {
      resizer._resizeBound = true;
      resizer.addEventListener('pointerdown', (e) => {
        if (!e || (e.button !== undefined && e.button !== 0)) return;
        if (!rec.moved) return;
        const rect = (typeof panelEl.getBoundingClientRect === 'function')
          ? panelEl.getBoundingClientRect()
          : { left: 0, top: 0, width: 260, height: 220 };
        resizing = true;
        rPtrId = e.pointerId;
        rStartX = e.clientX || 0;
        rStartY = e.clientY || 0;
        rStartW = rect.width;
        rStartH = rect.height;
        rLeft = rect.left;
        rTop = rect.top;
        if (panelEl.style) panelEl.style.zIndex = String(nextFloatZ());
        try { if (resizer.setPointerCapture && rPtrId !== undefined) resizer.setPointerCapture(rPtrId); } catch (_) {}
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
      });
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('pointermove', (e) => {
          if (!resizing || !e) return;
          if (rPtrId !== null && e.pointerId !== undefined && e.pointerId !== rPtrId) return;
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          const maxW = Math.max(minW, vw - rLeft - margin);
          const maxH = Math.max(minH, vh - rTop - margin);
          const newW = Math.round(Math.max(minW, Math.min(maxW, rStartW + ((e.clientX || 0) - rStartX))));
          const newH = Math.round(Math.max(minH, Math.min(maxH, rStartH + ((e.clientY || 0) - rStartY))));
          if (panelEl.style) {
            panelEl.style.width = `${newW}px`;
            panelEl.style.height = `${newH}px`;
          }
        });
        const endResize = () => {
          if (!resizing) return;
          resizing = false;
          try { if (resizer.releasePointerCapture && rPtrId !== null) resizer.releasePointerCapture(rPtrId); } catch (_) {}
          rPtrId = null;
          savePanelLayoutRecord(rec);
        };
        window.addEventListener('pointerup', endResize);
        window.addEventListener('pointercancel', endResize);
      }
    }
    return true;
  }

  function wireDefaultDraggables() {
    if (typeof document === 'undefined' || !document.querySelector) return;
    const pairs = [
      ['#crossroads-overlay', '#crossroads-overlay .cr-head', null],
      ['#tutorial-card', '#tutorial-card .tutorial-head', null],
      ['#ui-tip-popover', '#ui-tip-title', null],
      ['.inspector-panel', '.inspector-panel .sidebar-tabs', { id: 'inspector', lockHeight: true, resizable: true, dockBtnSelector: '#btn-inspector-dock', minWidth: 280, minHeight: 220 }],
      ['.log-panel', '.log-panel .log-header-row', { id: 'chronicle', lockHeight: true, resizable: true, dockBtnSelector: '#btn-chronicle-dock', minWidth: 260, minHeight: 160 }],
      ['#vignette-modal .vig-dialog', '#vignette-modal .vig-head', null],
      ['#help-popover', '#help-popover .help-pop-head', { id: 'help' }],
      ['#custom-names-modal .custom-names-dialog', '#custom-names-modal .custom-names-head', null],
      ['#save-load-modal .custom-names-dialog', '#save-load-modal .custom-names-head', null],
      ['#codex-modal .custom-names-dialog', '#codex-modal .custom-names-head', null],
      ['#whats-new-dialog', '#whats-new-dialog .whats-new-head', null],
      ['#petition-card', '#petition-card .petition-head', { id: 'petition' }]
    ];
    for (let i = 0; i < pairs.length; i++) {
      const pEl = document.querySelector(pairs[i][0]);
      const hEl = document.querySelector(pairs[i][1]);
      if (pEl && hEl) makeDraggable(pEl, hEl, pairs[i][2]);
    }
    initSidebarSplitter();
    clampAllDraggablePanels();
    syncSidebarSplitter(false);
    const bindResetBtn = (id) => {
      const btn = document.getElementById ? document.getElementById(id) : null;
      if (!btn || btn._resetWinBound) return;
      btn._resetWinBound = true;
      btn.addEventListener('click', (e) => {
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        resetAllWindows();
      });
    };
    bindResetBtn('btn-reset-windows');
    bindResetBtn('btn-help-reset-windows');
    bindResetBtn('btn-menu-reset-windows');
  }
  function renderPetitionCard() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const cardEl = document.getElementById('petition-card');
    if (!cardEl) return;
    const w = App.world;
    const pet = w && w.civicPetition;
    if (!pet || !pet.active || App.inMainMenu) {
      cardEl.classList.add('hidden');
      return;
    }
    cardEl.classList.remove('hidden');
    const titleEl = document.getElementById('petition-title');
    const descEl = document.getElementById('petition-desc');
    const rewEl = document.getElementById('petition-reward');
    const fillEl = document.getElementById('petition-progress-fill');
    const textEl = document.getElementById('petition-progress-text');
    const dismissBtn = document.getElementById('btn-petition-dismiss');
    const expiryEl = document.getElementById('petition-expiry');
    if (dismissBtn && !dismissBtn._boundPet) {
      dismissBtn._boundPet = true;
      dismissBtn.addEventListener('click', () => {
        if (App.world && App.world.dismissCivicPetition) {
          App.world.dismissCivicPetition(App.addLog);
          renderPetitionCard();
        }
      });
    }
    const status = w.getCivicPetitionProgress ? w.getCivicPetitionProgress() : { progress: pet.progress || 0, target: pet.target || 1 };
    const pct = Math.max(0, Math.min(100, Math.round((status.progress / Math.max(1, status.target)) * 100)));
    if (titleEl && titleEl.textContent !== pet.title) titleEl.textContent = pet.title;
    if (descEl && descEl.textContent !== pet.desc) descEl.textContent = pet.desc;
    const rewStr = `+${pet.reward || 15} \uD83E\uDE99`;
    if (rewEl && rewEl.textContent !== rewStr) rewEl.textContent = rewStr;
    if (fillEl) fillEl.style.width = `${pct}%`;
    const progStr = `${status.progress} / ${status.target}`;
    if (textEl && textEl.textContent !== progStr) textEl.textContent = progStr;
    if (expiryEl) {
      const expDays = (Sim.CONFIG && Sim.CONFIG.PETITION_EXPIRY_DAYS) || 10;
      const daysLeft = Math.max(1, expDays - ((w.day || 1) - (pet.startedDay || (w.day || 1))));
      const expStr = `${daysLeft}d left`;
      if (expiryEl.textContent !== expStr) expiryEl.textContent = expStr;
    }
  }

  // --- v2.9.6a-vis2: Enhanced Visuals (Lighting & Atmosphere) Settings Toggle ---
  const ENHANCED_VISUALS_KEY = 'illmanor_enhanced_visuals';

  function readEnhancedVisualsPref() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
        const val = localStorage.getItem(ENHANCED_VISUALS_KEY);
        if (val === '0') return false;
      }
    } catch (_) {}
    return true;
  }

  function syncEnhancedVisualsUi() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const enabled = App.enhancedVisuals !== false;
    const menuEl = document.getElementById('menu-enhanced-visuals');
    if (menuEl) menuEl.checked = enabled;
    const helpEl = document.getElementById('help-enhanced-visuals');
    if (helpEl) helpEl.checked = enabled;
  }

  function setEnhancedVisuals(enabled) {
    const val = Boolean(enabled);
    App.enhancedVisuals = val;
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        localStorage.setItem(ENHANCED_VISUALS_KEY, val ? '1' : '0');
      }
    } catch (_) {}
    syncEnhancedVisualsUi();
    return val;
  }

  function isEnhancedVisualsEnabled() {
    return App.enhancedVisuals !== false;
  }

  function wireEnhancedVisualsToggle() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const bindChk = (id) => {
      const el = document.getElementById(id);
      if (!el || el._evBound) return;
      el._evBound = true;
      el.addEventListener('change', () => setEnhancedVisuals(Boolean(el.checked)));
    };
    bindChk('menu-enhanced-visuals');
    bindChk('help-enhanced-visuals');
    syncEnhancedVisualsUi();
  }

  // --- HD-2D Atmosphere (Lighting, 2.5D Depth & Micro-Atmosphere) Settings Toggle ---
  const HD2D_ATMOSPHERE_KEY = 'illmanor_hd2d_atmosphere';

  function readHd2dAtmospherePref() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
        if (localStorage.getItem(HD2D_ATMOSPHERE_KEY) === '0') return false;
      }
    } catch (_) {}
    return true;
  }

  function syncHd2dAtmosphereUi() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const enabled = App.hd2dAtmosphere !== false;
    const menuEl = document.getElementById('menu-hd2d-atmosphere');
    if (menuEl) menuEl.checked = enabled;
    const helpEl = document.getElementById('help-hd2d-atmosphere');
    if (helpEl) helpEl.checked = enabled;
  }

  function setHd2dAtmosphere(enabled) {
    const val = Boolean(enabled);
    App.hd2dAtmosphere = val;
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        localStorage.setItem(HD2D_ATMOSPHERE_KEY, val ? '1' : '0');
      }
    } catch (_) {}
    if (App.world) App.world.terrainDirty = true;
    syncHd2dAtmosphereUi();
    return val;
  }

  function isHd2dAtmosphereEnabled() {
    return App.hd2dAtmosphere !== false;
  }

  function wireHd2dAtmosphereToggle() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const bindChk = (id) => {
      const el = document.getElementById(id);
      if (!el || el._hd2dBound) return;
      el._hd2dBound = true;
      el.addEventListener('change', () => setHd2dAtmosphere(Boolean(el.checked)));
    };
    bindChk('menu-hd2d-atmosphere');
    bindChk('help-hd2d-atmosphere');
    syncHd2dAtmosphereUi();
  }

  // --- Sprite Villagers (Mana Seed Paper-Doll) Settings Toggle ---
  const SPRITE_VILLAGERS_KEY = 'illmanor_sprite_villagers';

  function readSpriteVillagersPref() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
        if (localStorage.getItem(SPRITE_VILLAGERS_KEY) === '0') return false;
      }
    } catch (_) {}
    return true;
  }

  function syncSpriteVillagersUi() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const enabled = App.spriteVillagers !== false;
    const menuEl = document.getElementById('menu-sprite-villagers');
    if (menuEl) menuEl.checked = enabled;
    const helpEl = document.getElementById('help-sprite-villagers');
    if (helpEl) helpEl.checked = enabled;
  }

  function setSpriteVillagers(enabled) {
    const val = Boolean(enabled);
    App.spriteVillagers = val;
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        localStorage.setItem(SPRITE_VILLAGERS_KEY, val ? '1' : '0');
      }
    } catch (_) {}
    syncSpriteVillagersUi();
    return val;
  }

  function isSpriteVillagersEnabled() {
    return App.spriteVillagers !== false;
  }

  function wireSpriteVillagersToggle() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const bindChk = (id) => {
      const el = document.getElementById(id);
      if (!el || el._spriteBound) return;
      el._spriteBound = true;
      el.addEventListener('change', () => setSpriteVillagers(Boolean(el.checked)));
    };
    bindChk('menu-sprite-villagers');
    bindChk('help-sprite-villagers');
    syncSpriteVillagersUi();
  }

  // --- Sprite Environment (Gentle Forest Trees & Props) Settings Toggle ---
  const SPRITE_ENV_KEY = 'illmanor_sprite_environment';

  function readSpriteEnvironmentPref() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
        if (localStorage.getItem(SPRITE_ENV_KEY) === '0') return false;
      }
    } catch (_) {}
    return true;
  }

  function syncSpriteEnvironmentUi() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const enabled = App.spriteEnvironment !== false;
    const menuEl = document.getElementById('menu-sprite-environment');
    if (menuEl) menuEl.checked = enabled;
    const helpEl = document.getElementById('help-sprite-environment');
    if (helpEl) helpEl.checked = enabled;
  }

  function setSpriteEnvironment(enabled) {
    const val = Boolean(enabled);
    App.spriteEnvironment = val;
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        localStorage.setItem(SPRITE_ENV_KEY, val ? '1' : '0');
      }
    } catch (_) {}
    if (App.world) App.world.terrainDirty = true;
    syncSpriteEnvironmentUi();
    return val;
  }

  function isSpriteEnvironmentEnabled() {
    return App.spriteEnvironment !== false;
  }

  function wireSpriteEnvironmentToggle() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const bindChk = (id) => {
      const el = document.getElementById(id);
      if (!el || el._spriteEnvBound) return;
      el._spriteEnvBound = true;
      el.addEventListener('change', () => setSpriteEnvironment(Boolean(el.checked)));
    };
    bindChk('menu-sprite-environment');
    bindChk('help-sprite-environment');
    syncSpriteEnvironmentUi();
  }

  // --- Sprite Buildings & Pitched Roofs Settings Toggles ---
  const SPRITE_BLDG_KEY = 'illmanor_sprite_buildings';
  const SHOW_ROOFS_KEY = 'illmanor_show_roofs';

  function readBoolPref(key) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
        if (localStorage.getItem(key) === '0') return false;
      }
    } catch (_) {}
    return true;
  }

  function syncSpriteBuildingsUi() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const enabled = App.spriteBuildings !== false;
    const m = document.getElementById('menu-sprite-buildings');
    if (m) m.checked = enabled;
    const h = document.getElementById('help-sprite-buildings');
    if (h) h.checked = enabled;
  }

  function setSpriteBuildings(enabled) {
    const val = Boolean(enabled);
    App.spriteBuildings = val;
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        localStorage.setItem(SPRITE_BLDG_KEY, val ? '1' : '0');
      }
    } catch (_) {}
    if (App.world) App.world.terrainDirty = true;
    syncSpriteBuildingsUi();
    return val;
  }

  function isSpriteBuildingsEnabled() {
    return App.spriteBuildings !== false;
  }

  function wireSpriteBuildingsToggle() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const bindChk = (id) => {
      const el = document.getElementById(id);
      if (!el || el._spriteBldgBound) return;
      el._spriteBldgBound = true;
      el.addEventListener('change', () => setSpriteBuildings(Boolean(el.checked)));
    };
    bindChk('menu-sprite-buildings');
    bindChk('help-sprite-buildings');
    syncSpriteBuildingsUi();
  }

  function syncShowRoofsUi() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const enabled = App.showRoofs !== false;
    const m = document.getElementById('menu-show-roofs');
    if (m) m.checked = enabled;
    const h = document.getElementById('help-show-roofs');
    if (h) h.checked = enabled;
  }

  function setShowRoofs(enabled) {
    const val = Boolean(enabled);
    App.showRoofs = val;
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        localStorage.setItem(SHOW_ROOFS_KEY, val ? '1' : '0');
      }
    } catch (_) {}
    syncShowRoofsUi();
    return val;
  }

  function isShowRoofsEnabled() {
    return App.showRoofs !== false;
  }

  function wireShowRoofsToggle() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const bindChk = (id) => {
      const el = document.getElementById(id);
      if (!el || el._showRoofsBound) return;
      el._showRoofsBound = true;
      el.addEventListener('change', () => setShowRoofs(Boolean(el.checked)));
    };
    bindChk('menu-show-roofs');
    bindChk('help-show-roofs');
    syncShowRoofsUi();
  }

  // --- v2.9.1: "What's New" Patch Notes Modal ---
  const WHATS_NEW_KEY = 'illmanor_last_seen_version';

  function renderWhatsNewContent() {
    if (typeof document === 'undefined') return;
    const bodyEl = document.getElementById('whats-new-body');
    if (!bodyEl) return;
    const notes = Array.isArray(Sim.PATCH_NOTES) ? Sim.PATCH_NOTES : [];
    const curVer = Sim.BUILD_VERSION || 'v2.9.1';
    let html = '';
    for (let i = 0; i < notes.length; i++) {
      const entry = notes[i];
      if (!entry) continue;
      const isCur = entry.version === curVer;
      const items = Array.isArray(entry.highlights) ? entry.highlights : [];
      html += `<section class="whats-new-version-card${isCur ? ' is-current' : ''}">` +
        `<div class="whats-new-ver-row">` +
        `<span class="whats-new-ver-pill">${escapeLogHtml(entry.version)}</span>` +
        `<span class="whats-new-ver-title">${escapeLogHtml(entry.title || '')}</span>` +
        (isCur ? '<span class="whats-new-new-badge">CURRENT</span>' : '') +
        `</div>` +
        `<ul class="whats-new-list">${items.map((txt) => `<li>${escapeLogHtml(txt)}</li>`).join('')}</ul>` +
        `</section>`;
    }
    bodyEl.innerHTML = html;
  }

  function openWhatsNewModal() {
    if (typeof document === 'undefined') return false;
    const modal = document.getElementById('whats-new-modal');
    if (!modal) return false;
    renderWhatsNewContent();
    modal.classList.remove('hidden');
    return true;
  }

  function closeWhatsNewModal() {
    if (typeof document === 'undefined') return false;
    const modal = document.getElementById('whats-new-modal');
    if (modal) modal.classList.add('hidden');
    try {
      if (typeof localStorage !== 'undefined' && localStorage && Sim.BUILD_VERSION) {
        localStorage.setItem(WHATS_NEW_KEY, Sim.BUILD_VERSION);
      }
    } catch (_) {}
    return true;
  }

  function checkAutoShowWhatsNew() {
    if (typeof document === 'undefined' || typeof localStorage === 'undefined') return false;
    let lastSeen = '';
    try {
      lastSeen = localStorage.getItem(WHATS_NEW_KEY) || '';
    } catch (_) {
      return false;
    }
    const shouldShow = Sim.shouldAutoShowPatchNotes
      ? Sim.shouldAutoShowPatchNotes(Sim.BUILD_VERSION, lastSeen)
      : (Boolean(Sim.BUILD_VERSION) && Sim.BUILD_VERSION !== lastSeen);
    if (shouldShow) return openWhatsNewModal();
    return false;
  }

  function wireWhatsNewEvents() {
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('whats-new-modal');
    const closeBtn = document.getElementById('btn-whats-new-close');
    const okBtn = document.getElementById('btn-whats-new-ok');
    if (closeBtn && !closeBtn._wnBound) {
      closeBtn._wnBound = true;
      closeBtn.addEventListener('click', closeWhatsNewModal);
    }
    if (okBtn && !okBtn._wnBound) {
      okBtn._wnBound = true;
      okBtn.addEventListener('click', closeWhatsNewModal);
    }
    if (modal && !modal._wnBound) {
      modal._wnBound = true;
      modal.addEventListener('click', (e) => {
        if (e && e.target === modal) closeWhatsNewModal();
      });
    }
    if (!document._wnKeyBound) {
      document._wnKeyBound = true;
      document.addEventListener('keydown', (e) => {
        if (e && e.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
          closeWhatsNewModal();
        }
      });
    }
    const bindBadge = (id) => {
      const el = document.getElementById(id);
      if (!el || el._wnBound) return;
      el._wnBound = true;
      el.addEventListener('click', () => openWhatsNewModal());
      el.addEventListener('keydown', (e) => {
        if (e && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          openWhatsNewModal();
        }
      });
    };
    bindBadge('ui-version');
    bindBadge('menu-version-badge');
  }

  Sim.makeDraggable = makeDraggable;

  Sim.UI = {
      PROP_INSPECTORS,
      Tutorial,
      openWhatsNewModal,
      closeWhatsNewModal,
      checkAutoShowWhatsNew,
      setEnhancedVisuals,
      isEnhancedVisualsEnabled,
      setHd2dAtmosphere,
      isHd2dAtmosphereEnabled,
      setSpriteVillagers,
      isSpriteVillagersEnabled,
      setSpriteEnvironment,
      isSpriteEnvironmentEnabled,
      setSpriteBuildings,
      isSpriteBuildingsEnabled,
      setShowRoofs,
      isShowRoofsEnabled,
      toggleDecorDrawer,
      toggleZoneOverlay,
      openHelpPopover,
      closeHelpPopover,
      toggleHelpPopover,
      isHelpPopoverOpen,
      isChronicleEntryVisible,
      loadChronicleFilters,
      saveChronicleFilters,
      setSidebarTab,
      scrubCanvasWrap,
      syncRosterSelectionHighlight,
      selectNpcById,
      selectEstateById,
      selectWildlifeById,
      trySelectRoadTile,
      getInteractivePropAt,
      findPropForNpc,
      selectPropAt,
      positionTileHoverTooltip,
      hideTileHoverTooltip,
      updateTileHoverTooltip,
      showEurekaToast,
      hideEurekaToast,
      reconcileTrackedNpcDeaths,
      rebuildChronicleDOM,
      onChronicleEvent,
      addLog,
      updateHUD,
      renderRoster,
      renderWorldStats,
      renderInspector,
      setPanelHtml,
      startInlineNpcRename,
      copyDevLog,
      exportDevLog,
      updateDvrBarUi,
      setDvrDrawerOpen,
      formatChronicleInnerHtml,
      escapeLogHtml,
      formatNpcLink,
      formatNpcLinkLiveSuffix,
      formatSocietyMemberRow,
      enterDvrAtSeq,
      jumpDvrToEvent,
      jumpDvrToTick,
      exitDvrToLive,
      openVignetteModal,
      closeVignetteModal,
      replayActiveVignette,
      stepVignettePlayback,
      updateVignettePillUi,
      syncCodexDot,
      openCodexModal,
      closeCodexModal,
      isCodexOpen,
      openNewWorldModal,
      closeNewWorldModal,
      isNewWorldModalOpen,
      renderCrossroadsOverlay,
      stepCrossroadsUi,
      clampDragPosition,
      clampAllDraggablePanels,
      cancelAllDraggableInteractions,
      makeDraggable,
      resetDraggablePanel,
      resetDraggablePanels,
      resetAllWindows,
      syncSidebarSplitter,
      getNpcInspectorTab: () => npcInspectorTab,
      setNpcInspectorTab: (tab) => {
        if (tab === 'overview' || tab === 'social' || tab === 'mind') {
          npcInspectorTab = tab;
          if (inspectorEl) {
            inspectorEl._structKey = '';
            inspectorEl._forceRebuild = true;
          }
          renderInspector();
        }
        return npcInspectorTab;
      },
      getWorldStatsTab: () => worldStatsTab,
      buildSpecialGuestsCodexHtml,
      renderCodexModal,
      setWorldStatsTab: (tab) => {
        if (tab === 'civic' || tab === 'economy' || tab === 'town' || tab === 'law') {
          worldStatsTab = tab;
          if (statsEl) {
            statsEl._structKey = '';
            statsEl._forceRebuild = true;
          }
          renderWorldStats();
        }
        return worldStatsTab;
      }
    };
    Object.assign(App, Sim.UI);
    if (typeof App.showZoneOverlay !== 'boolean') App.showZoneOverlay = false;
    if (typeof App.enhancedVisuals !== 'boolean') App.enhancedVisuals = readEnhancedVisualsPref();
    if (typeof App.hd2dAtmosphere !== 'boolean') App.hd2dAtmosphere = readHd2dAtmospherePref();
    if (typeof App.spriteVillagers !== 'boolean') App.spriteVillagers = readSpriteVillagersPref();
    if (typeof App.spriteEnvironment !== 'boolean') App.spriteEnvironment = readSpriteEnvironmentPref();
    if (typeof App.spriteBuildings !== 'boolean') App.spriteBuildings = readBoolPref(SPRITE_BLDG_KEY);
    if (typeof App.showRoofs !== 'boolean') App.showRoofs = readBoolPref(SHOW_ROOFS_KEY);
    wireDefaultDraggables();
    wireWhatsNewEvents();
    wireEnhancedVisualsToggle();
    wireHd2dAtmosphereToggle();
    wireSpriteVillagersToggle();
    wireSpriteEnvironmentToggle();
    wireSpriteBuildingsToggle();
    wireShowRoofsToggle();
    Object.defineProperty(Sim.UI, 'enhancedVisuals', {
      enumerable: true,
      configurable: true,
      get() { return App.enhancedVisuals !== false; },
      set(v) { setEnhancedVisuals(v); }
    });
    Object.defineProperty(Sim.UI, 'hd2dAtmosphere', {
      enumerable: true,
      configurable: true,
      get() { return App.hd2dAtmosphere !== false; },
      set(v) { setHd2dAtmosphere(v); }
    });
    Object.defineProperty(Sim.UI, 'spriteVillagers', {
      enumerable: true,
      configurable: true,
      get() { return App.spriteVillagers !== false; },
      set(v) { setSpriteVillagers(v); }
    });
    Object.defineProperty(Sim.UI, 'spriteEnvironment', {
      enumerable: true,
      configurable: true,
      get() { return App.spriteEnvironment !== false; },
      set(v) { setSpriteEnvironment(v); }
    });
    Object.defineProperty(Sim.UI, 'spriteBuildings', {
      enumerable: true,
      configurable: true,
      get() { return App.spriteBuildings !== false; },
      set(v) { setSpriteBuildings(v); }
    });
    Object.defineProperty(Sim.UI, 'showRoofs', {
      enumerable: true,
      configurable: true,
      get() { return App.showRoofs !== false; },
      set(v) { setShowRoofs(v); }
    });
    Object.defineProperty(Sim.UI, 'showZoneOverlay', {
      enumerable: true,
      configurable: true,
      get() { return Boolean(App.showZoneOverlay); },
      set(v) {
        App.showZoneOverlay = Boolean(v);
        syncZoningToolbarUi();
      }
    });
    syncZoningToolbarUi();
    return Sim.UI;
  };
})();
