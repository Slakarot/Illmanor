// src/meta.js — Sim.Meta (v2.3.0): Persistent Archetypal Codex & Opt-In Meta Unlocks
// Zero hot-loop overhead & zero default RNG impact: called strictly at rare event boundaries.
window.Sim = window.Sim || {};

(() => {
  'use strict';

  const STORAGE_KEY = 'emergent_sim_meta_v1';
  const SCHEMA_VERSION = 1;

  const CODEX_TABS = Object.freeze([
    Object.freeze({ id: 'callings',   label: 'Callings & Breakthroughs' }),
    Object.freeze({ id: 'traits',     label: 'Traits & Catalysts' }),
    Object.freeze({ id: 'milestones', label: 'Civic & Crime Milestones' }),
    Object.freeze({ id: 'wonders',    label: 'World Wonders' })
  ]);

  const CODEX_ENTRIES = Object.freeze([
    // 1. Callings & Breakthroughs (10)
    Object.freeze({ id: 'calling_cultivator',    tab: 'callings',   title: 'Cultivator',    badge: 'CALLING',      accent: '#22c55e', flavor: 'Turns wild meadow into enduring furrowed harvests.', hint: 'Witness a Cultivator calling or breakthrough.' }),
    Object.freeze({ id: 'calling_blacksmith',    tab: 'callings',   title: 'Blacksmith',    badge: 'CALLING',      accent: '#f97316', flavor: 'Shapes bog iron into tools, blades, and village defense.', hint: 'Witness a Blacksmith calling or breakthrough.' }),
    Object.freeze({ id: 'calling_hearth_priest', tab: 'callings',   title: 'Hearth Priest', badge: 'CALLING',      accent: '#fbbf24', flavor: 'Tends grief, council oaths, and the morale of prisoners.', hint: 'Witness a Hearth Priest take office.' }),
    Object.freeze({ id: 'calling_watchman',      tab: 'callings',   title: 'Watchman',      badge: 'CALLING',      accent: '#38bdf8', flavor: 'Walks dark corridors with lantern and baton.', hint: 'Witness a Watchman calling.' }),
    Object.freeze({ id: 'calling_gravetender',   tab: 'callings',   title: 'Gravetender',   badge: 'CALLING',      accent: '#94a3b8', flavor: 'Bears the fallen to rest and reads silent wounds.', hint: 'Witness a Gravetender calling.' }),
    Object.freeze({ id: 'calling_tavernkeep',    tab: 'callings',   title: 'Tavernkeep',    badge: 'CALLING',      accent: '#d97706', flavor: 'Pours warm ale and calms rowdy evening benches.', hint: "Witness a villager become the Mead Hall's Tavernkeep." }),
    Object.freeze({ id: 'calling_provisioner',   tab: 'callings',   title: 'Provisioner',   badge: 'CALLING',      accent: '#84cc16', flavor: 'Cures berries, meat, and fish before winter bites.', hint: 'Witness a Provisioner calling.' }),
    Object.freeze({ id: 'calling_mason',         tab: 'callings',   title: 'Mason',         badge: 'CALLING',      accent: '#cbd5e1', flavor: 'Quarries highland stone into fireproof civic halls.', hint: 'Witness a Mason calling.' }),
    Object.freeze({ id: 'calling_hunter',        tab: 'callings',   title: 'Hunter',        badge: 'CALLING',      accent: '#65a30d', flavor: 'Tracks forest game and tends timber fishing piers.', hint: 'Witness a Hunter calling.' }),
    Object.freeze({ id: 'calling_healer',        tab: 'callings',   title: 'Healer',        badge: 'CALLING',      accent: '#34d399', flavor: 'Binds wounds and steadies shaken minds.', hint: 'Witness a Healer calling.' }),

    // 2. Traits & Catalysts (12)
    Object.freeze({ id: 'trait_pyromaniac',   tab: 'traits', title: 'Pyromaniac',   badge: 'CATALYST', accent: '#f97316', flavor: 'Drawn to hungry embers under cover of night.', hint: 'Witness a villager with [Pyromaniac].' }),
    Object.freeze({ id: 'trait_covetous',     tab: 'traits', title: 'Covetous',     badge: 'CATALYST', accent: '#eab308', flavor: 'Measures every neighbor larder against their own.', hint: 'Witness a villager with [Covetous].' }),
    Object.freeze({ id: 'trait_festive',      tab: 'traits', title: 'Festive',      badge: 'TRAIT',    accent: '#f472b6', flavor: 'Hangs banners and lanterns to lift the valley mood.', hint: 'Witness a villager with [Festive].' }),
    Object.freeze({ id: 'trait_master_mason', tab: 'traits', title: 'Master Mason', badge: 'TRAIT',    accent: '#94a3b8', flavor: 'Lays dressed stone faster and dreams in arches.', hint: 'Witness a villager with [Master Mason].' }),
    Object.freeze({ id: 'trait_smokemaster',  tab: 'traits', title: 'Smokemaster',  badge: 'TRAIT',    accent: '#a8a29e', flavor: 'Turns fleeting harvests into deep-winter stores.', hint: 'Witness a villager with [Smokemaster].' }),
    Object.freeze({ id: 'trait_homewrecker',  tab: 'traits', title: 'Homewrecker',  badge: 'CATALYST', accent: '#f43f5e', flavor: 'Tests sworn hearths when spouses look away.', hint: 'Witness a villager with [Homewrecker].' }),
    Object.freeze({ id: 'trait_poacher',      tab: 'traits', title: 'Poacher',      badge: 'CATALYST', accent: '#84cc16', flavor: 'Skims unguarded traps and rival yard game.', hint: 'Witness a villager with [Poacher].' }),
    Object.freeze({ id: 'trait_cold_blooded', tab: 'traits', title: 'Cold-Blooded', badge: 'CATALYST', accent: '#38bdf8', flavor: 'Unmoved by bloodshed or uneasy graves.', hint: 'Witness a villager with [Cold-Blooded].' }),
    Object.freeze({ id: 'trait_pacifist',     tab: 'traits', title: 'Pacifist',     badge: 'TRAIT',    accent: '#4ade80', flavor: 'Refuses weapons and seeks calm resolution.', hint: 'Witness a villager with [Pacifist].' }),
    Object.freeze({ id: 'trait_ascetic',      tab: 'traits', title: 'Ascetic',      badge: 'TRAIT',    accent: '#a78bfa', flavor: 'Endures lean seasons with quiet discipline.', hint: 'Witness a villager with [Ascetic].' }),
    Object.freeze({ id: 'trait_turf_builder', tab: 'traits', title: 'Turf-Builder', badge: 'CATALYST', accent: '#d97706', flavor: 'Claims prime groves, herbs, and riverbanks into sprawling private yards.', hint: 'Witness a villager with [Turf-Builder].' }),
    Object.freeze({ id: 'trait_salvager',     tab: 'traits', title: 'Salvager',     badge: 'TRAIT',    accent: '#38bdf8', flavor: 'Reclaims stalled foundations and returns stray timber and stone to village depots.', hint: 'Witness a villager with [Salvager].' }),

    // 3. Civic & Crime Milestones (8)
    Object.freeze({ id: 'milestone_reformed_soul',        tab: 'milestones', title: 'Reformed Soul',        badge: 'REHAB',    accent: '#4ade80', flavor: 'An inmate served time in Stone Gaol and shed a dark trait.', hint: 'Have a jailed villager reform upon release.' }),
    Object.freeze({ id: 'milestone_syndicate_dismantled', tab: 'milestones', title: 'Syndicate Dismantled', badge: 'LAW',      accent: '#38bdf8', flavor: 'The Shadow Syndicate collapsed and its stash was seized.', hint: 'Dismantle an active Syndicate.' }),
    Object.freeze({ id: 'milestone_cult_purged',          tab: 'milestones', title: 'Cult Purged',          badge: 'LAW',      accent: '#c084fc', flavor: 'A secret nocturnal shrine was uprooted and cleared.', hint: 'Dismantle an active Cult.' }),
    Object.freeze({ id: 'milestone_devoted_rebuff',       tab: 'milestones', title: 'Devoted Rebuff',       badge: 'BOND',     accent: '#f472b6', flavor: 'A loyal spouse sharply turned away a homewrecker.', hint: 'Witness a devoted spouse rebuff advances.' }),
    Object.freeze({ id: 'milestone_arena_yield',          tab: 'milestones', title: 'Arena Yield',          badge: 'SPORT',    accent: '#fbbf24', flavor: 'Two rivals settled pride inside the Dueling Arena.', hint: 'Conclude a non-lethal Dueling Arena bout.' }),
    Object.freeze({ id: 'milestone_justice_served',       tab: 'milestones', title: 'Justice Served',       badge: 'TRIBUNAL', accent: '#ef4444', flavor: 'The valley convicted the true perpetrator at Tribunal.', hint: 'Reach a guilty Tribunal verdict against the real culprit.' }),
    Object.freeze({ id: 'milestone_peacemaker_truce',     tab: 'milestones', title: 'Peacemaker Truce',     badge: 'PEACE',    accent: '#2dd4bf', flavor: 'Raised hands ended a brawl or settled a turf feud.', hint: 'Break up a brawl or mediate a feud truce.' }),
    Object.freeze({ id: 'milestone_council_bribed',       tab: 'milestones', title: 'Council Bribed',       badge: 'SHADOW',   accent: '#a855f7', flavor: 'A coin pouch slid beneath the council gavel.', hint: 'Witness a Council bribe.' }),

    // 4. World Wonders (6)
    Object.freeze({ id: 'wonder_moot_hall',    tab: 'wonders', title: 'Grand Civic Moot Hall', badge: 'WONDER', accent: '#fbbf24', flavor: 'The dressed-stone heart of votes, charters, and justice.', hint: 'Complete construction of the Grand Civic Moot Hall.' }),
    Object.freeze({ id: 'wonder_mead_hall',    tab: 'wonders', title: 'Civic Mead Hall',       badge: 'WONDER', accent: '#d97706', flavor: 'A warm neutral hall where rivalries cool over ale.', hint: 'Complete construction of the Civic Mead Hall.' }),
    Object.freeze({ id: 'wonder_stone_gaol',   tab: 'wonders', title: 'Stone Gaol',            badge: 'WONDER', accent: '#64748b', flavor: 'Iron-barred cells built for remand and reform.', hint: 'Complete construction of the Civic Stone Gaol.' }),
    Object.freeze({ id: 'wonder_cemetery',     tab: 'wonders', title: 'Consecrated Cemetery',  badge: 'WONDER', accent: '#86efac', flavor: 'Hallowed outskirts where cairns rest in peace.', hint: 'Consecrate a Civic Cemetery.' }),
    Object.freeze({ id: 'wonder_stone_manor',  tab: 'wonders', title: 'Stone Manor',           badge: 'WONDER', accent: '#fde68a', flavor: 'A multi-room stone estate immune to wildfire.', hint: 'Complete a multi-room Stone Manor.' }),
    Object.freeze({ id: 'wonder_year1_winter', tab: 'wonders', title: 'Survived Year 1 Winter',badge: 'WONDER', accent: '#7dd3fc', flavor: 'The village endured its first deep freeze into Spring.', hint: 'Transition from Winter back into Spring.' })
  ]);

  const ENTRY_MAP = Object.create(null);
  for (let i = 0; i < CODEX_ENTRIES.length; i++) {
    ENTRY_MAP[CODEX_ENTRIES[i].id] = CODEX_ENTRIES[i];
  }

  const PERKS = Object.freeze([
    Object.freeze({ id: 'civic_treasury',    title: 'Civic Treasury',    threshold: 6,  desc: 'Start the new world with +25 bonus Civic Marks.' }),
    Object.freeze({ id: 'frontier_grounds',  title: 'Frontier Grounds',  threshold: 12, desc: 'Place 1 Arena or Oak Pillory for free (0 Marks) on Day 1.' }),
    Object.freeze({ id: 'seasoned_founders', title: 'Seasoned Founders', threshold: 18, desc: 'Guarantee an extra high-aptitude artisan candidate at start.' }),
    Object.freeze({ id: 'high_drama_seed',   title: 'High-Drama Seed',   threshold: 24, desc: 'Guarantee +1 additional dark catalyst trait at world generation.' })
  ]);

  const PERK_MAP = Object.create(null);
  for (let i = 0; i < PERKS.length; i++) {
    PERK_MAP[PERKS[i].id] = PERKS[i];
  }

  const CALLING_TO_ENTRY = Object.freeze({
    'Cultivator': 'calling_cultivator',
    'Blacksmith': 'calling_blacksmith',
    'Hearth Priest': 'calling_hearth_priest',
    'Watchman': 'calling_watchman',
    'Gravetender': 'calling_gravetender',
    'Tavernkeep': 'calling_tavernkeep',
    'Provisioner': 'calling_provisioner',
    'Mason': 'calling_mason',
    'Hunter': 'calling_hunter',
    'Healer': 'calling_healer'
  });

  const TRAIT_TO_ENTRY = Object.freeze({
    'pyromaniac': 'trait_pyromaniac',
    'covetous': 'trait_covetous',
    'festive': 'trait_festive',
    'master_mason': 'trait_master_mason',
    'smokemaster': 'trait_smokemaster',
    'homewrecker': 'trait_homewrecker',
    'poacher': 'trait_poacher',
    'cold_blooded': 'trait_cold_blooded',
    'pacifist': 'trait_pacifist',
    'ascetic': 'trait_ascetic',
    'turf_builder': 'trait_turf_builder',
    'salvager': 'trait_salvager'
  });

  function createEmptyPerks() {
    return {
      civic_treasury: false,
      frontier_grounds: false,
      seasoned_founders: false,
      high_drama_seed: false
    };
  }

  function createEmptyStats() {
    return {
      worldsStarted: 0,
      daysSurvived: 0,
      manorsBuilt: 0,
      tribunalsHeld: 0,
      syndicatesDismantled: 0,
      reformsCompleted: 0
    };
  }

  function createEmptyState() {
    return {
      version: SCHEMA_VERSION,
      discovered: Object.create(null),
      stats: createEmptyStats(),
      activePerks: createEmptyPerks(),
      lastViewedCount: 0
    };
  }

  let _state = createEmptyState();
  let _memoryFallback = null;

  function canUseStorage() {
    try {
      return typeof localStorage !== 'undefined' && localStorage !== null &&
        typeof localStorage.getItem === 'function' && typeof localStorage.setItem === 'function';
    } catch (_) {
      return false;
    }
  }

  function getDiscoveredCount() {
    let n = 0;
    const d = _state.discovered;
    for (const k in d) {
      if (Object.prototype.hasOwnProperty.call(d, k) && ENTRY_MAP[k] && d[k] && d[k].count > 0) n++;
    }
    return n;
  }

  function load() {
    const fresh = createEmptyState();
    let raw = null;
    if (canUseStorage()) {
      try { raw = localStorage.getItem(STORAGE_KEY); } catch (_) { raw = null; }
    } else if (_memoryFallback !== null) {
      raw = _memoryFallback;
    }
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.discovered && typeof parsed.discovered === 'object') {
            for (const k in parsed.discovered) {
              if (!Object.prototype.hasOwnProperty.call(parsed.discovered, k) || !ENTRY_MAP[k]) continue;
              const rec = parsed.discovered[k];
              if (rec && typeof rec === 'object') {
                fresh.discovered[k] = {
                  firstSeenAt: String(rec.firstSeenAt || ''),
                  count: Math.max(1, Number(rec.count) | 0)
                };
              }
            }
          }
          if (parsed.stats && typeof parsed.stats === 'object') {
            for (const sk in fresh.stats) {
              fresh.stats[sk] = Math.max(0, Number(parsed.stats[sk]) | 0);
            }
          }
          fresh.lastViewedCount = Math.max(0, Number(parsed.lastViewedCount) | 0);
        }
      } catch (_) {
        // Corrupt payload resets cleanly without throwing
      }
    }
    // Opt-in perks ALWAYS default to OFF on load
    fresh.activePerks = createEmptyPerks();
    _state = fresh;
    return _state;
  }

  function save() {
    const payload = JSON.stringify({
      version: SCHEMA_VERSION,
      discovered: _state.discovered,
      stats: _state.stats,
      lastViewedCount: _state.lastViewedCount | 0
    });
    _memoryFallback = payload;
    if (canUseStorage()) {
      try { localStorage.setItem(STORAGE_KEY, payload); } catch (_) { /* in-memory fallback retained */ }
    }
    return true;
  }

  function reset() {
    _state = createEmptyState();
    _memoryFallback = null;
    if (canUseStorage()) {
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    }
    save();
    return _state;
  }

  function formatStamp(world) {
    if (world && world.year && world.season && world.day) {
      return `Y${world.year} ${world.season} D${world.day}`;
    }
    return new Date().toISOString().slice(0, 10);
  }

  function discover(entryId, opts = null) {
    const entry = ENTRY_MAP[entryId];
    if (!entry) return false;
    const existing = _state.discovered[entryId];
    let isNew = false;
    if (existing) {
      existing.count = (existing.count | 0) + 1;
    } else {
      isNew = true;
      _state.discovered[entryId] = {
        firstSeenAt: (opts && opts.stamp) ? String(opts.stamp) : formatStamp(opts && opts.world),
        count: 1
      };
    }
    save();
    if (isNew && !(opts && opts.silent) && typeof Sim.Meta.onDiscover === 'function') {
      try { Sim.Meta.onDiscover(entry, _state.discovered[entryId]); } catch (_) {}
    }
    return isNew;
  }

  function discoverCalling(callingName, opts = null) {
    const id = CALLING_TO_ENTRY[callingName];
    return id ? discover(id, opts) : false;
  }

  function discoverTrait(traitId, opts = null) {
    const id = TRAIT_TO_ENTRY[traitId];
    return id ? discover(id, opts) : false;
  }

  function incrementStat(key, delta = 1) {
    if (!Object.prototype.hasOwnProperty.call(_state.stats, key)) return;
    _state.stats[key] = Math.max(0, (_state.stats[key] | 0) + (delta | 0));
    save();
  }

  function isUnlocked(perkId) {
    const perk = PERK_MAP[perkId];
    if (!perk) return false;
    return getDiscoveredCount() >= perk.threshold;
  }

  function isPerkActive(perkId) {
    return Boolean(_state.activePerks && _state.activePerks[perkId] && isUnlocked(perkId));
  }

  function setPerkActive(perkId, enabled) {
    if (!PERK_MAP[perkId]) return false;
    if (enabled && !isUnlocked(perkId)) {
      _state.activePerks[perkId] = false;
      return false;
    }
    _state.activePerks[perkId] = Boolean(enabled);
    return _state.activePerks[perkId];
  }

  function getActivePerks() {
    const out = createEmptyPerks();
    for (let i = 0; i < PERKS.length; i++) {
      const id = PERKS[i].id;
      out[id] = Boolean(_state.activePerks[id] && isUnlocked(id));
    }
    return out;
  }

  function hasUnseen() {
    return getDiscoveredCount() > (_state.lastViewedCount | 0);
  }

  function markViewed() {
    _state.lastViewedCount = getDiscoveredCount();
    save();
  }

  Sim.Meta = {
    STORAGE_KEY,
    SCHEMA_VERSION,
    CODEX_TABS,
    CODEX_ENTRIES,
    PERKS,
    CALLING_TO_ENTRY,
    TRAIT_TO_ENTRY,
    load,
    save,
    reset,
    discover,
    discoverCalling,
    discoverTrait,
    incrementStat,
    isUnlocked,
    isPerkActive,
    setPerkActive,
    getActivePerks,
    getState: () => _state,
    getEntry: (id) => ENTRY_MAP[id] || null,
    getDiscoveredCount,
    getTotalCount: () => CODEX_ENTRIES.length,
    hasUnseen,
    markViewed,
    onDiscover: null
  };

  load();
})();
