// src/meta.js — Sim.Meta (v2.3.0): Persistent Archetypal Codex & Opt-In Meta Unlocks
// Zero hot-loop overhead & zero default RNG impact: called strictly at rare event boundaries.
window.Sim = window.Sim || {};

(() => {
  'use strict';

  const STORAGE_KEY = 'emergent_sim_meta_v1';
  const META_UNLOCKS_KEY = 'illmanor_meta_unlocks_v1';
  const DISCOVERED_GUESTS_KEY = 'illmanor_discovered_guests_v1';
  const LAST_RUN_PEAK_DAY_KEY = 'illmanor_last_run_peak_day_v1';
  const SCHEMA_VERSION = 1;

  const CODEX_TABS = Object.freeze([
    Object.freeze({ id: 'callings',   label: 'Callings & Breakthroughs' }),
    Object.freeze({ id: 'traits',     label: 'Traits & Catalysts' }),
    Object.freeze({ id: 'milestones', label: 'Civic & Crime Milestones' }),
    Object.freeze({ id: 'wonders',    label: 'World Wonders' }),
    Object.freeze({ id: 'secrets',    label: 'Secret Archetypes' }),
    Object.freeze({ id: 'guests',     label: 'Special Guests' })
  ]);

  const META_UNLOCK_ENTRIES = Object.freeze([
    Object.freeze({
      id: 'necromancer', tab: 'secrets', isSecretUnlock: true, title: 'Necromancer', badge: 'SECRET', accent: '#a855f7', silhouette: 'hood_spade',
      flavor: 'A two-faced Undertaker buried three secret murders beneath hallowed soil without ever facing conviction or lightning.',
      hint: 'A blood-stained spade buries three secrets in one lifetime, untouched by gavel or sky-bolt...'
    }),
    Object.freeze({
      id: 'apothecary_botanist', tab: 'secrets', isSecretUnlock: true, title: 'Apothecary Botanist', badge: 'SECRET', accent: '#14b8a6', silhouette: 'alembic_leaf',
      flavor: 'One valley awakened both a master Cultivator of the furrow and an Alchemist of the glass alembic.',
      hint: 'In a single valley, root-furrow mastery and glass-alembic distillation bloom side by side...'
    }),
    Object.freeze({
      id: 'heretic_prophet', tab: 'secrets', isSecretUnlock: true, title: 'Heretic Prophet', badge: 'SECRET', accent: '#dc2626', silhouette: 'crimson_bolt',
      flavor: 'A midnight coven completed its Dark Judgment chant and called crimson lightning upon the despised.',
      hint: 'Four hooded voices finish their midnight litany, calling crimson thunder down upon a shared enemy...'
    })
  ]);

  const CODEX_ENTRIES = Object.freeze([
    // 1. Callings & Breakthroughs (10)
    Object.freeze({ id: 'calling_cultivator',    tab: 'callings',   title: 'Cultivator',    badge: 'CALLING',      accent: '#22c55e', flavor: 'Turns wild meadow into enduring furrowed harvests.', hint: 'Witness a Cultivator calling or breakthrough.' }),
    Object.freeze({ id: 'calling_blacksmith',    tab: 'callings',   title: 'Blacksmith',    badge: 'CALLING',      accent: '#f97316', flavor: 'Shapes bog iron into tools, blades, and village defense.', hint: 'Witness a Blacksmith calling or breakthrough.' }),
    Object.freeze({ id: 'calling_hearth_priest', tab: 'callings',   title: 'Chaplain',      badge: 'CALLING',      accent: '#fbbf24', flavor: 'Tends grief, council oaths, and the morale of prisoners.', hint: 'Witness a Chaplain take office.' }),
    Object.freeze({ id: 'calling_watchman',      tab: 'callings',   title: 'Guard',         badge: 'CALLING',      accent: '#38bdf8', flavor: 'Walks dark corridors with lantern and baton.', hint: 'Witness a Guard calling.' }),
    Object.freeze({ id: 'calling_gravetender',   tab: 'callings',   title: 'Undertaker',    badge: 'CALLING',      accent: '#94a3b8', flavor: 'Bears the fallen to rest and reads silent wounds.', hint: 'Witness an Undertaker calling.' }),
    Object.freeze({ id: 'calling_tavernkeep',    tab: 'callings',   title: 'Bartender',     badge: 'CALLING',      accent: '#d97706', flavor: 'Pours warm ale and calms rowdy evening benches.', hint: "Witness a villager become the Mead Hall's Bartender." }),
    Object.freeze({ id: 'calling_provisioner',   tab: 'callings',   title: 'Provisioner',   badge: 'CALLING',      accent: '#84cc16', flavor: 'Cures berries, meat, and fish before winter bites.', hint: 'Witness a Provisioner calling.' }),
    Object.freeze({ id: 'calling_mason',         tab: 'callings',   title: 'Mason',         badge: 'CALLING',      accent: '#cbd5e1', flavor: 'Quarries highland stone into fireproof civic halls.', hint: 'Witness a Mason calling.' }),
    Object.freeze({ id: 'calling_hunter',        tab: 'callings',   title: 'Hunter',        badge: 'CALLING',      accent: '#65a30d', flavor: 'Tracks forest game and tends timber fishing piers.', hint: 'Witness a Hunter calling.' }),
    Object.freeze({ id: 'calling_healer',        tab: 'callings',   title: 'Healer',        badge: 'CALLING',      accent: '#34d399', flavor: 'Binds wounds and steadies shaken minds.', hint: 'Witness a Healer calling.' }),

    // 2. Traits & Catalysts (12)
    Object.freeze({ id: 'trait_pyromaniac',   tab: 'traits', title: 'Pyromaniac',   badge: 'CATALYST', accent: '#f97316', flavor: 'Drawn to hungry embers under cover of night.', hint: 'Witness a villager with [Pyromaniac].' }),
    Object.freeze({ id: 'trait_covetous',     tab: 'traits', title: 'Covetous',     badge: 'CATALYST', accent: '#eab308', flavor: 'Measures every neighbor pantry against their own.', hint: 'Witness a villager with [Covetous].' }),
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
    Object.freeze({ id: 'milestone_reformed_soul',        tab: 'milestones', title: 'Reformed Soul',        badge: 'REHAB',    accent: '#4ade80', flavor: 'An inmate served time in Town Jail and shed a dark trait.', hint: 'Have a jailed villager reform upon release.' }),
    Object.freeze({ id: 'milestone_syndicate_dismantled', tab: 'milestones', title: 'Syndicate Dismantled', badge: 'LAW',      accent: '#38bdf8', flavor: 'The Shadow Syndicate collapsed and its stash was seized.', hint: 'Dismantle an active Syndicate.' }),
    Object.freeze({ id: 'milestone_cult_purged',          tab: 'milestones', title: 'Cult Purged',          badge: 'LAW',      accent: '#c084fc', flavor: 'A secret nocturnal shrine was uprooted and cleared.', hint: 'Dismantle an active Cult.' }),
    Object.freeze({ id: 'milestone_devoted_rebuff',       tab: 'milestones', title: 'Devoted Rebuff',       badge: 'BOND',     accent: '#f472b6', flavor: 'A loyal spouse sharply turned away a homewrecker.', hint: 'Witness a devoted spouse rebuff advances.' }),
    Object.freeze({ id: 'milestone_arena_yield',          tab: 'milestones', title: 'Arena Yield',          badge: 'SPORT',    accent: '#fbbf24', flavor: 'Two rivals settled pride inside the Dueling Arena.', hint: 'Conclude a non-lethal Dueling Arena bout.' }),
    Object.freeze({ id: 'milestone_justice_served',       tab: 'milestones', title: 'Justice Served',       badge: 'TRIAL',    accent: '#ef4444', flavor: 'The valley convicted the true perpetrator at Trial.', hint: 'Reach a guilty Trial verdict against the real culprit.' }),
    Object.freeze({ id: 'milestone_peacemaker_truce',     tab: 'milestones', title: 'Peacemaker Truce',     badge: 'PEACE',    accent: '#2dd4bf', flavor: 'Raised hands ended a brawl or settled a turf feud.', hint: 'Break up a brawl or mediate a feud truce.' }),
    Object.freeze({ id: 'milestone_council_bribed',       tab: 'milestones', title: 'Council Bribed',       badge: 'SHADOW',   accent: '#a855f7', flavor: 'A coin pouch slid beneath the council gavel.', hint: 'Witness a Council bribe.' }),

    // 4. World Wonders (6)
    Object.freeze({ id: 'wonder_moot_hall',    tab: 'wonders', title: 'Grand Town Hall',     badge: 'WONDER', accent: '#fbbf24', flavor: 'The dressed-stone heart of votes, charters, and justice.', hint: 'Complete construction of the Grand Town Hall.' }),
    Object.freeze({ id: 'wonder_mead_hall',    tab: 'wonders', title: 'Civic Mead Hall',       badge: 'WONDER', accent: '#d97706', flavor: 'A warm neutral hall where rivalries cool over ale.', hint: 'Complete construction of the Civic Mead Hall.' }),
    Object.freeze({ id: 'wonder_stone_gaol',   tab: 'wonders', title: 'Town Jail',           badge: 'WONDER', accent: '#64748b', flavor: 'Iron-barred cells built for remand and reform.', hint: 'Complete construction of the Town Jail.' }),
    Object.freeze({ id: 'wonder_cemetery',     tab: 'wonders', title: 'Consecrated Cemetery',  badge: 'WONDER', accent: '#86efac', flavor: 'Hallowed outskirts where cairns rest in peace.', hint: 'Consecrate a Civic Cemetery.' }),
    Object.freeze({ id: 'wonder_stone_manor',  tab: 'wonders', title: 'Stone Manor',           badge: 'WONDER', accent: '#fde68a', flavor: 'A multi-room stone estate immune to wildfire.', hint: 'Complete a multi-room Stone Manor.' }),
    Object.freeze({ id: 'wonder_year1_winter', tab: 'wonders', title: 'Survived Year 1 Winter',badge: 'WONDER', accent: '#7dd3fc', flavor: 'The village endured its first deep freeze into Spring.', hint: 'Transition from Winter back into Spring.' }),
    // 5. Secret Archetypes / Persistent Meta-Unlocks (3)
    META_UNLOCK_ENTRIES[0],
    META_UNLOCK_ENTRIES[1],
    META_UNLOCK_ENTRIES[2]
  ]);

  const ENTRY_MAP = Object.create(null);
  for (let i = 0; i < CODEX_ENTRIES.length; i++) {
    ENTRY_MAP[CODEX_ENTRIES[i].id] = CODEX_ENTRIES[i];
  }

  const PERKS = Object.freeze([
    Object.freeze({ id: 'civic_treasury',    title: 'Civic Treasury',    threshold: 6,  desc: 'Start the new world with +25 bonus Civic Marks.' }),
    Object.freeze({ id: 'frontier_grounds',  title: 'Frontier Grounds',  threshold: 12, desc: 'Place 1 Arena or Stocks for free (0 Marks) on Day 1.' }),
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

  function createEmptyMetaUnlocks() {
    return {
      necromancer: null,
      apothecary_botanist: null,
      heretic_prophet: null
    };
  }

  function createEmptyState() {
    return {
      version: SCHEMA_VERSION,
      discovered: Object.create(null),
      metaUnlocks: createEmptyMetaUnlocks(),
      discoveredGuests: Object.create(null),
      stats: createEmptyStats(),
      activePerks: createEmptyPerks(),
      lastViewedCount: 0
    };
  }

  let _state = createEmptyState();
  let _memoryFallback = null;
  let _metaUnlocksMemFallback = null;
  let _discoveredGuestsMemFallback = null;
  let _lastRunPeakDayMem = 0;

  function getLastRunPeakDay() {
    if (canUseStorage()) {
      try {
        const raw = localStorage.getItem(LAST_RUN_PEAK_DAY_KEY);
        if (raw !== null) return Math.max(0, Number(raw) | 0);
      } catch (_) {}
    }
    return _lastRunPeakDayMem | 0;
  }

  function setLastRunPeakDay(day) {
    const val = Math.max(0, Number(day) | 0);
    _lastRunPeakDayMem = val;
    if (canUseStorage()) {
      try { localStorage.setItem(LAST_RUN_PEAK_DAY_KEY, String(val)); } catch (_) {}
    }
    return val;
  }

  function recordRunPeakDay(day) {
    const d = Math.max(0, Number(day) | 0);
    if (d > getLastRunPeakDay()) return setLastRunPeakDay(d);
    return getLastRunPeakDay();
  }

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
          if (parsed.metaUnlocks && typeof parsed.metaUnlocks === 'object') {
            for (const mk in fresh.metaUnlocks) {
              const mr = parsed.metaUnlocks[mk];
              if (mr && typeof mr === 'object') {
                fresh.metaUnlocks[mk] = {
                  unlockedAt: String(mr.unlockedAt || ''),
                  count: Math.max(1, Number(mr.count) | 0)
                };
              }
            }
          }
          if (parsed.discoveredGuests && typeof parsed.discoveredGuests === 'object') {
            for (const gk in parsed.discoveredGuests) {
              if (!Object.prototype.hasOwnProperty.call(parsed.discoveredGuests, gk) || !gk) continue;
              const gr = parsed.discoveredGuests[gk];
              if (gr && typeof gr === 'object') {
                fresh.discoveredGuests[gk] = {
                  discoveredAt: String(gr.discoveredAt || ''),
                  count: Math.max(1, Number(gr.count) | 0)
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
    // Load dedicated META_UNLOCKS_KEY and merge cleanly
    let rawMeta = null;
    if (canUseStorage()) {
      try { rawMeta = localStorage.getItem(META_UNLOCKS_KEY); } catch (_) { rawMeta = null; }
    } else if (_metaUnlocksMemFallback !== null) {
      rawMeta = _metaUnlocksMemFallback;
    }
    if (rawMeta) {
      try {
        const parsedMu = JSON.parse(rawMeta);
        if (parsedMu && typeof parsedMu === 'object') {
          for (const mk in fresh.metaUnlocks) {
            const mr = parsedMu[mk];
            if (mr && typeof mr === 'object') {
              fresh.metaUnlocks[mk] = {
                unlockedAt: String(mr.unlockedAt || ''),
                count: Math.max(1, Number(mr.count) | 0)
              };
              if (!fresh.discovered[mk]) {
                fresh.discovered[mk] = {
                  firstSeenAt: String(mr.unlockedAt || ''),
                  count: Math.max(1, Number(mr.count) | 0)
                };
              }
            }
          }
        }
      } catch (_) {}
    }
    // Load dedicated DISCOVERED_GUESTS_KEY and merge cleanly
    let rawGuests = null;
    if (canUseStorage()) {
      try { rawGuests = localStorage.getItem(DISCOVERED_GUESTS_KEY); } catch (_) { rawGuests = null; }
    } else if (_discoveredGuestsMemFallback !== null) {
      rawGuests = _discoveredGuestsMemFallback;
    }
    if (rawGuests) {
      try {
        const parsedG = JSON.parse(rawGuests);
        if (parsedG && typeof parsedG === 'object') {
          for (const gk in parsedG) {
            if (!Object.prototype.hasOwnProperty.call(parsedG, gk) || !gk) continue;
            const gr = parsedG[gk];
            if (gr && typeof gr === 'object') {
              fresh.discoveredGuests[gk] = {
                discoveredAt: String(gr.discoveredAt || ''),
                count: Math.max(1, Number(gr.count) | 0)
              };
            }
          }
        }
      } catch (_) {}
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
      metaUnlocks: _state.metaUnlocks,
      discoveredGuests: _state.discoveredGuests || Object.create(null),
      stats: _state.stats,
      lastViewedCount: _state.lastViewedCount | 0
    });
    const muPayload = JSON.stringify(_state.metaUnlocks || createEmptyMetaUnlocks());
    const dgPayload = JSON.stringify(_state.discoveredGuests || Object.create(null));
    _memoryFallback = payload;
    _metaUnlocksMemFallback = muPayload;
    _discoveredGuestsMemFallback = dgPayload;
    if (canUseStorage()) {
      try { localStorage.setItem(STORAGE_KEY, payload); } catch (_) { /* in-memory fallback retained */ }
      try { localStorage.setItem(META_UNLOCKS_KEY, muPayload); } catch (_) { /* in-memory fallback retained */ }
      try { localStorage.setItem(DISCOVERED_GUESTS_KEY, dgPayload); } catch (_) { /* in-memory fallback retained */ }
    }
    return true;
  }

  function reset() {
    _state = createEmptyState();
    _memoryFallback = null;
    _metaUnlocksMemFallback = null;
    _discoveredGuestsMemFallback = null;
    if (canUseStorage()) {
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      try { localStorage.removeItem(META_UNLOCKS_KEY); } catch (_) {}
      try { localStorage.removeItem(DISCOVERED_GUESTS_KEY); } catch (_) {}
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
    if (opts && opts.world && opts.world.isCustomSeed) return false;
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

  function unlockMeta(unlockId, opts = null) {
    if (opts && opts.world && opts.world.isCustomSeed) return false;
    const entry = ENTRY_MAP[unlockId];
    if (!entry || !entry.isSecretUnlock) return false;
    if (!_state.metaUnlocks) _state.metaUnlocks = createEmptyMetaUnlocks();
    const stamp = (opts && opts.stamp) ? String(opts.stamp) : formatStamp(opts && opts.world);
    const existing = _state.metaUnlocks[unlockId];
    let isNew = false;
    if (existing) {
      existing.count = (existing.count | 0) + 1;
    } else {
      isNew = true;
      _state.metaUnlocks[unlockId] = { unlockedAt: stamp, count: 1 };
    }
    discover(unlockId, opts);
    save();
    if (isNew && opts && opts.world) {
      const emit = (typeof opts.log === 'function') ? opts.log : (opts.world.log || null);
      if (emit) {
        emit(`CODEX SECRET UNLOCKED: [${entry.title}] — ${entry.flavor}`, 'life');
      }
    }
    return isNew;
  }

  function isMetaUnlocked(unlockId) {
    return Boolean(_state.metaUnlocks && _state.metaUnlocks[unlockId]);
  }

  function getMetaUnlocks() {
    return _state.metaUnlocks || createEmptyMetaUnlocks();
  }

  function getTotalGuestCount() {
    return (Sim.SPECIAL_GUESTS && Sim.SPECIAL_GUESTS.length) || 50;
  }

  function getDiscoveredGuestCount() {
    const dg = _state.discoveredGuests;
    if (!dg) return 0;
    const gMap = Sim.SPECIAL_GUEST_MAP || null;
    let n = 0;
    for (const k in dg) {
      if (!Object.prototype.hasOwnProperty.call(dg, k) || !dg[k] || (dg[k].count | 0) <= 0) continue;
      if (gMap && !gMap[k]) continue;
      n++;
    }
    return n;
  }

  function isGuestDiscovered(guestId) {
    return Boolean(guestId && _state.discoveredGuests && _state.discoveredGuests[guestId] && (_state.discoveredGuests[guestId].count | 0) > 0);
  }

  function getDiscoveredGuests() {
    return _state.discoveredGuests || Object.create(null);
  }

  function unlockDiscoveredGuest(guestId, opts = null) {
    if (opts && opts.world && opts.world.isCustomSeed) return false;
    if (!guestId || typeof guestId !== 'string') return false;
    const gMap = Sim.SPECIAL_GUEST_MAP || null;
    const gDef = gMap ? gMap[guestId] : null;
    if (gMap && !gDef) return false;
    if (!_state.discoveredGuests) _state.discoveredGuests = Object.create(null);
    const stamp = (opts && opts.stamp) ? String(opts.stamp) : formatStamp(opts && opts.world);
    const existing = _state.discoveredGuests[guestId];
    if (existing) {
      existing.count = (existing.count | 0) + 1;
      save();
      return false;
    }
    _state.discoveredGuests[guestId] = { discoveredAt: stamp, count: 1 };
    save();
    const discCount = getDiscoveredGuestCount();
    const totalGuests = getTotalGuestCount();
    const guestName = (gDef && gDef.name) ? gDef.name : guestId;
    if (!(opts && opts.silent) && typeof Sim.Meta.onDiscover === 'function') {
      try {
        Sim.Meta.onDiscover({
          id: 'guest_' + guestId,
          tab: 'guests',
          isSpecialGuestToast: true,
          title: 'Special Guest — ' + guestName,
          badge: discCount + '/' + totalGuests,
          guestCount: discCount,
          guestTotal: totalGuests
        }, _state.discoveredGuests[guestId]);
      } catch (_) {}
    }
    if (opts && opts.world) {
      const emit = (typeof opts.log === 'function') ? opts.log : (opts.world.log || null);
      if (emit) {
        emit(`CODEX UNLOCKED: Special Guest — ${guestName} (${discCount}/${totalGuests})`, 'life');
      }
    }
    return true;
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
    return (getDiscoveredCount() + getDiscoveredGuestCount()) > (_state.lastViewedCount | 0);
  }

  function markViewed() {
    _state.lastViewedCount = getDiscoveredCount() + getDiscoveredGuestCount();
    save();
  }

  Sim.Meta = {
    STORAGE_KEY,
    META_UNLOCKS_KEY,
    DISCOVERED_GUESTS_KEY,
    LAST_RUN_PEAK_DAY_KEY,
    getLastRunPeakDay,
    setLastRunPeakDay,
    recordRunPeakDay,
    SCHEMA_VERSION,
    CODEX_TABS,
    CODEX_ENTRIES,
    META_UNLOCK_ENTRIES,
    PERKS,
    CALLING_TO_ENTRY,
    TRAIT_TO_ENTRY,
    load,
    save,
    reset,
    discover,
    unlockMeta,
    isMetaUnlocked,
    getMetaUnlocks,
    getTotalGuestCount,
    getDiscoveredGuestCount,
    isGuestDiscovered,
    getDiscoveredGuests,
    unlockDiscoveredGuest,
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
