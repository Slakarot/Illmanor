window.Sim = window.Sim || {};

// ============================================================================
// v1.0.0 — THE 36-TRAIT MATRIX, MENDELIAN DNA & 8 EMERGENT CALLINGS
// Strict Double-Life Rule: Dark Catalysts MAY coexist with virtuous/public
// traits (e.g. Bloodthirsty + Silver-Tongued + Caretaker -> Hearth Priest!).
// Only strict physical/logical opposites are mutually exclusive.
// ============================================================================

Sim.TRAIT_CATEGORIES = {
  dark:   { id: 'dark',   label: 'Dark Catalyst', pillClass: 'trait-dark' },
  law:    { id: 'law',    label: 'Law & Trials', pillClass: 'trait-law' },
  social: { id: 'social', label: 'Social & Psyche', pillClass: 'trait-social' },
  bio:    { id: 'bio',    label: 'Biology & Clock', pillClass: 'trait-bio' },
  craft:  { id: 'craft',  label: 'Craft & Labor',   pillClass: 'trait-craft' },
  quirk:  { id: 'quirk',  label: 'Movement & Quirk', pillClass: 'trait-quirk' }
};

Sim.TRAIT_LIST = [
  // --- 1. DARK CATALYSTS (7) ---
  {
    id: 'bloodthirsty',
    name: 'Bloodthirsty',
    category: 'dark',
    weight: 0.72,
    excl: ['pacifist'],
    desc: 'Hidden dark urge builds over time; stalks isolated victims at night or in storms while living a normal daytime life.'
  },
  {
    id: 'covetous',
    name: 'Covetous',
    category: 'dark',
    weight: 0.82,
    excl: [],
    desc: 'Secretly pilfers rations, stone, and tools from unguarded non-household stores even when well-fed.'
  },
  {
    id: 'pyromaniac',
    name: 'Pyromaniac',
    category: 'dark',
    weight: 0.45,
    excl: [],
    desc: 'Drawn to flame; when anxious, grieving, or alone on dry nights, secretly sparks brushfires away from home.'
  },
  {
    id: 'vengeful',
    name: 'Vengeful',
    category: 'dark',
    weight: 0.75,
    excl: ['pacifist'],
    desc: 'Swears a permanent -1.0 blood vendetta against a loved one\'s killer or false accuser and ambushes them alone.'
  },
  {
    id: 'brawler',
    name: 'Brawler',
    category: 'dark',
    weight: 0.88,
    excl: ['pacifist'],
    desc: '+25% melee damage; escalates bitter arguments into non-lethal fist and club fights.'
  },
  {
    id: 'homewrecker',
    name: 'Homewrecker',
    category: 'dark',
    weight: 0.68,
    excl: ['loyal'],
    desc: 'Courts bonded spouses behind their partners\' backs, shattering marriages and sparking jealousy grudges.'
  },
  {
    id: 'poacher',
    name: 'Poacher',
    category: 'dark',
    weight: 0.85,
    excl: ['workaholic'],
    desc: 'Shuns heavy mining and logging; skims food lazily from outer drying racks and wild groves.'
  },

  // --- 2. LAW & SALEM TRIBUNALS (6) ---
  {
    id: 'inquisitor',
    name: 'Inquisitor',
    category: 'law',
    weight: 0.88,
    excl: [],
    desc: 'Examines murder wounds, spots faint washed blood residue on cuffs, and debunks false hearth rumors.'
  },
  {
    id: 'zealot',
    name: 'Zealot',
    category: 'law',
    weight: 0.82,
    excl: ['peacemaker'],
    desc: 'Spreads 2.5x hearth suspicion onto drifters, hermits, and outcasts and demands Execution at trials.'
  },
  {
    id: 'silver_tongued',
    name: 'Silver-Tongued',
    category: 'law',
    weight: 0.95,
    excl: [],
    desc: '2x courtship & gossip sway; when suspected of a crime, deflects blame onto a Scapegoat or Drifter.'
  },
  {
    id: 'paranoid',
    name: 'Paranoid',
    category: 'law',
    weight: 0.90,
    excl: [],
    desc: 'Distrusts strangers (-0.20), crafts weapons early, guards home perimeter, and suspects trespassers.'
  },
  {
    id: 'peacemaker',
    name: 'Peacemaker',
    category: 'law',
    weight: 0.86,
    excl: ['zealot', 'brawler'],
    desc: 'Breaks up nearby non-lethal brawls and pleads for Banishment over death at Town Trials.'
  },
  {
    id: 'scapegoat',
    name: 'Scapegoat',
    category: 'law',
    weight: 0.78,
    excl: [],
    desc: 'Unsettling aura passively attracts +35% more false Salem rumor suspicion during village panics.'
  },

  // --- 3. SOCIAL & PSYCHE (7) ---
  {
    id: 'caretaker',
    name: 'Caretaker',
    category: 'social',
    weight: 1.05,
    excl: [],
    desc: 'Adopts orphaned children into their home and delivers food and firewood to elders and youth first.'
  },
  {
    id: 'recluse',
    name: 'Recluse',
    category: 'social',
    weight: 0.88,
    excl: ['gossip'],
    desc: 'Feels Crowded when >= 2 peers stand nearby; stakes out isolated cabins on the forest fringe.'
  },
  {
    id: 'gossip',
    name: 'Gossip',
    category: 'social',
    weight: 1.02,
    excl: ['recluse'],
    desc: 'Visits multiple hearths daily, relaying discoveries, scandals, and murder rumors 2x faster.'
  },
  {
    id: 'loyal',
    name: 'Loyal',
    category: 'social',
    weight: 1.05,
    excl: ['homewrecker'],
    desc: '0% infidelity, rejects unverified rumors against Partner or Best Friend, and rushes to defend attacked kin.'
  },
  {
    id: 'coward',
    name: 'Coward',
    category: 'social',
    weight: 0.80,
    excl: ['brawler'],
    desc: 'Sprints away from wildfires, skirmishes, and any villager stained with fresh blood.'
  },
  {
    id: 'stoic',
    name: 'Stoic',
    category: 'social',
    weight: 0.96,
    excl: ['doomsayer'],
    desc: 'Grief and anxiety fade 3x faster; remains steady during blizzards, famines, and panics.'
  },
  {
    id: 'doomsayer',
    name: 'Doomsayer',
    category: 'social',
    weight: 0.72,
    excl: ['stoic'],
    desc: 'Preaches dread around hearths during blizzards and murder panics, spreading Anxious mood.'
  },

  // --- 4. BIOLOGY & CIRCADIAN (6) ---
  {
    id: 'night_owl',
    name: 'Night Owl',
    category: 'bio',
    weight: 0.94,
    excl: [],
    desc: 'Sleeps midday (11:00–16:30) and prowls/works all night (20:00–06:00)—natural night watch or midnight witness.'
  },
  {
    id: 'frostborn',
    name: 'Frostborn',
    category: 'bio',
    weight: 0.98,
    excl: ['cold_blooded'],
    desc: '-45% warmth drain in Winter cold and blizzards.'
  },
  {
    id: 'cold_blooded',
    name: 'Cold-Blooded',
    category: 'bio',
    weight: 0.84,
    excl: ['frostborn'],
    desc: '+40% cold warmth drain; clings closely to indoor Stone Hearths whenever temperatures drop.'
  },
  {
    id: 'glutton',
    name: 'Glutton',
    category: 'bio',
    weight: 0.82,
    excl: ['ascetic'],
    desc: '+35% faster hunger burn; eats double portions whenever camp food stores allow.'
  },
  {
    id: 'ascetic',
    name: 'Ascetic',
    category: 'bio',
    weight: 0.92,
    excl: ['glutton'],
    desc: '-30% hunger burn; content with minimal rations and quick to share surplus food.'
  },
  {
    id: 'iron_hide',
    name: 'Iron-Hide',
    category: 'bio',
    weight: 0.95,
    excl: [],
    desc: '140 Max Health and 1.5x faster passive health recovery.'
  },

  // --- 5. CRAFT & LABOR (5) ---
  {
    id: 'master_mason',
    name: 'Master Mason',
    category: 'craft',
    weight: 1.05,
    excl: ['slothful'],
    desc: 'Quarries faster, builds +35% tougher stone walls & bridges, maintains river bridges, and upgrades rotted wood cottages.'
  },
  {
    id: 'smokemaster',
    name: 'Smokemaster',
    category: 'craft',
    weight: 1.05,
    excl: [],
    desc: 'Expertly tends drying racks and curing fires (+40% ration curing speed, halts berry mold).'
  },
  {
    id: 'green_thumb',
    name: 'Green Thumb',
    category: 'craft',
    weight: 1.00,
    excl: [],
    desc: '4x berry seeding rate and deliberately plants new berry bushes on fertile soil near water.'
  },
  {
    id: 'workaholic',
    name: 'Workaholic',
    category: 'craft',
    weight: 0.96,
    excl: ['slothful', 'poacher'],
    desc: 'Never idles during village abundance—keeps building, quarrying, and stockpiling.'
  },
  {
    id: 'slothful',
    name: 'Slothful',
    category: 'craft',
    weight: 0.78,
    excl: ['workaholic', 'master_mason'],
    desc: 'Enters leisure early, sleeps in late, and avoids heavy stone quarrying.'
  },

  // --- 6. MOVEMENT & QUIRKS (4) ---
  {
    id: 'fleet_footed',
    name: 'Fleet-Footed',
    category: 'quirk',
    weight: 0.98,
    excl: [],
    desc: 'Sprints briskly along packed roads and ignores deep-snow wading drag.'
  },
  {
    id: 'pathfinder',
    name: 'Pathfinder',
    category: 'quirk',
    weight: 0.95,
    excl: [],
    desc: 'Explores wide horizons; footsteps carve dirt roads and pack snowdrifts 2.5x faster.'
  },
  {
    id: 'hoarder',
    name: 'Hoarder',
    category: 'quirk',
    weight: 0.90,
    excl: [],
    desc: 'Carry capacity 12; stashes hauled goods preferentially inside private home storage.'
  },
  {
    id: 'pacifist',
    name: 'Pacifist',
    category: 'quirk',
    weight: 0.85,
    excl: ['bloodthirsty', 'brawler', 'vengeful'],
    desc: 'Never crafts weapons, murders, or executes; binds wounds to heal injured neighbors (+HP).'
  },
  {
    id: 'festive',
    name: 'Festive',
    category: 'social',
    weight: 0.38,
    excl: [],
    desc: 'Decorates porches, bridges, piers & plazas for each season\'s holiday and packs away last season\'s decor (+10 Fun).'
  },
  {
    id: 'turf_builder',
    name: 'Turf-Builder',
    category: 'law',
    weight: 0.26,
    excl: ['pacifist', 'ascetic'],
    desc: 'Non-violent land-grabbing catalyst who prizes outer frontier manors and stakes claims directly over prime groves, herbs, and fishing banks.'
  },
  {
    id: 'salvager',
    name: 'Salvager',
    category: 'craft',
    weight: 0.55,
    excl: ['slothful'],
    desc: 'Reclaims stalled or abandoned building foundations, dismantling stray walls and hauling recovered wood and stone back to village depots.'
  }
];

Sim.TRAITS = Object.create(null);
for (let i = 0; i < Sim.TRAIT_LIST.length; i++) {
  const t = Sim.TRAIT_LIST[i];
  Sim.TRAITS[t.id] = t;
}

// ============================================================================
// 8 EMERGENT DAYTIME CALLINGS (Self-Selected Vocations & Social Alibi Cover)
// ============================================================================

Sim.CALLINGS = {
  'Hearth Priest': {
    id: 'Hearth Priest',
    displayName: 'Chaplain',
    shortPlural: 'Chaplains',
    color: '#fde68a',
    rumorSuspMod: 0.65,   // -35% rumor-based suspicion (strong alibi cover!)
    tribunalWeight: 1.80, // 1.8x voice at Town Trials
    capRatio: 0.10,
    minCap: 1,
    maxCap: 2,
    desc: 'Tends cairns, comforts the grieving, and leads hearth sermons (-35% rumor suspicion).'
  },
  'Watchman': {
    id: 'Watchman',
    displayName: 'Guard',
    shortPlural: 'Guards',
    color: '#93c5fd',
    rumorSuspMod: 0.85,
    tribunalWeight: 1.25,
    capRatio: 0.15,
    minCap: 1,
    maxCap: 3,
    desc: 'Patrols streets, responds to emergencies, and keeps the peace (night patrol if Night Owl).'
  },
  'Healer': {
    id: 'Healer',
    displayName: 'Healer',
    shortPlural: 'Healers',
    color: '#6ee7b7',
    rumorSuspMod: 0.70,   // -30% rumor-based suspicion (beloved caregiver cover!)
    tribunalWeight: 1.15,
    capRatio: 0.13,
    minCap: 1,
    maxCap: 3,
    desc: 'Binds wounds (+HP), feeds elders & children, and adopts orphans (-30% rumor suspicion).'
  },
  'Gravetender': {
    id: 'Gravetender',
    displayName: 'Undertaker',
    shortPlural: 'Undertakers',
    color: '#a78bfa',
    rumorSuspMod: 0.85,
    tribunalWeight: 1.20,
    capRatio: 0.08,
    minCap: 1,
    maxCap: 2,
    desc: 'Examines fallen bodies, tends cemeteries & cairns, and channels dark urges safely (100% corpse-trauma immunity).'
  },
  'Mason': {
    id: 'Mason',
    displayName: 'Mason',
    shortPlural: 'Masons',
    color: '#cbd5e1',
    rumorSuspMod: 1.0,
    tribunalWeight: 1.0,
    capRatio: 0.24,
    minCap: 1,
    maxCap: 6,
    desc: 'Quarries stone, retrofits wooden cottages, salvages ruins, and reinforces bridges.'
  },
  'Provisioner': {
    id: 'Provisioner',
    displayName: 'Provisioner',
    shortPlural: 'Provisioners',
    color: '#fdba74',
    rumorSuspMod: 1.0,
    tribunalWeight: 1.0,
    capRatio: 0.24,
    minCap: 1,
    maxCap: 6,
    desc: 'Fuels smokehouses, tends drying racks, and stocks winter stone granaries.'
  },
  'Grove Tender': {
    id: 'Grove Tender',
    displayName: 'Grove Tender',
    shortPlural: 'Grove Tenders',
    color: '#86efac',
    rumorSuspMod: 1.0,
    tribunalWeight: 1.0,
    capRatio: 0.22,
    minCap: 1,
    maxCap: 5,
    desc: 'Plants fertile berry groves, harvests timber sustainably, and packs village trails.'
  },
  'Hunter': {
    id: 'Hunter',
    displayName: 'Hunter',
    shortPlural: 'Hunters',
    color: '#ea580c',
    rumorSuspMod: 1.05,
    tribunalWeight: 1.0,
    capRatio: 0.16,
    minCap: 1,
    maxCap: 3,
    desc: 'Stalks forest deer & boar, fishes active shoals from timber piers, tends wicker fish traps, and guards the valley perimeter.'
  },
  'Tavernkeep': {
    id: 'Tavernkeep',
    displayName: 'Bartender',
    shortPlural: 'Bartenders',
    color: '#f59e0b',
    rumorSuspMod: 0.90,
    tribunalWeight: 1.05,
    capRatio: 0.05,
    minCap: 0,
    maxCap: 1,
    desc: 'Brews mead/ale from safe raw surplus, tends the Mead Hall bar, and calms rowdy patrons.'
  },
  'Entertainer': {
    id: 'Entertainer',
    displayName: 'Entertainer',
    shortPlural: 'Entertainers',
    color: '#f472b6',
    rumorSuspMod: 0.92,
    tribunalWeight: 1.0,
    capRatio: 0.06,
    minCap: 0,
    maxCap: 2,
    desc: 'Busks, juggles, and dances in the Town Plaza by day and the Mead Hall at night, boosting morale and easing brawls.'
  },
  'Foreman': {
    id: 'Foreman',
    displayName: 'Foreman',
    shortPlural: 'Foremen',
    color: '#f59e0b',
    rumorSuspMod: 1.0,
    tribunalWeight: 1.15,
    capRatio: 0.05,
    minCap: 0,
    maxCap: 1,
    milestoneGated: true,
    desc: 'Patrols depots, stone/wood yards, and active civic sites, issuing industry directives (2.5× worker priority) without hauling directly.'
  },
  'Drifter': {
    id: 'Drifter',
    displayName: 'Drifter',
    shortPlural: 'Drifters',
    color: '#fda4af',
    rumorSuspMod: 1.30,   // +30% Salem rumor suspicion!
    tribunalWeight: 0.75,
    capRatio: 0.16,
    minCap: 1,
    maxCap: 4,
    desc: 'Shuns hard labor, wanders wild fringes, and attracts +30% rumor suspicion.'
  },
  'Villager': {
    id: 'Villager',
    displayName: 'Villager',
    shortPlural: 'Villagers',
    color: '#94a3b8',
    rumorSuspMod: 1.0,
    tribunalWeight: 1.0,
    capRatio: 1.0,
    minCap: 0,
    maxCap: 99,
    desc: 'Versatile settlement builder, gatherer, and hearth neighbor.'
  },
  'Youth': {
    id: 'Youth',
    displayName: 'Youth',
    shortPlural: 'Youth',
    color: '#a7f3d0',
    rumorSuspMod: 0.0,
    tribunalWeight: 0.0,
    capRatio: 1.0,
    minCap: 0,
    maxCap: 99,
    desc: 'Growing child shadowing village elders and adults.'
  },
  'Sleuth': {
    id: 'Sleuth',
    displayName: 'Sleuth',
    shortPlural: 'Sleuths',
    color: '#38bdf8',
    rumorSuspMod: 0.75,
    tribunalWeight: 1.45,
    isGeniusCalling: true,
    capRatio: 0.0,
    minCap: 0,
    maxCap: 1,
    desc: 'Exclusive ✦ Eureka investigator: profiles dark traits, audits crime scenes & runs the Case Ledger.'
  },
  'Cultivator': {
    id: 'Cultivator',
    displayName: 'Cultivator',
    shortPlural: 'Cultivators',
    color: '#10b981',
    rumorSuspMod: 0.90,
    tribunalWeight: 1.15,
    isGeniusCalling: true,
    capRatio: 0.0,
    minCap: 0,
    maxCap: 2,
    desc: 'Exclusive ✦ Eureka agronomist: tends cultivated crop plots, livestock paddocks & the Seed Ledger.'
  },
  'Blacksmith': {
    id: 'Blacksmith',
    displayName: 'Blacksmith',
    shortPlural: 'Blacksmiths',
    color: '#f59e0b',
    rumorSuspMod: 0.90,
    tribunalWeight: 1.15,
    isGeniusCalling: true,
    capRatio: 0.0,
    minCap: 0,
    maxCap: 1,
    desc: 'Exclusive ✦ Eureka metallurgist: smelts iron ore, forges ranked tools/armor & stocks the Armory.'
  },
  'Alchemist': {
    id: 'Alchemist',
    displayName: 'Alchemist',
    shortPlural: 'Alchemists',
    color: '#14b8a6',
    rumorSuspMod: 0.90,
    tribunalWeight: 1.15,
    isGeniusCalling: true,
    capRatio: 0.0,
    minCap: 0,
    maxCap: 1,
    desc: 'Exclusive ✦ Eureka apothecary: distills healing poultices, frostward tonics & calming draughts.'
  }
};

// v2.8.10: Plain-English display-layer helpers (internal keys remain unchanged for save & logic safety)
Sim.getCallingDisplayName = function getCallingDisplayName(callingKey) {
  if (!callingKey) return 'Villager';
  const def = Sim.CALLINGS && Sim.CALLINGS[callingKey];
  return (def && def.displayName) ? def.displayName : String(callingKey);
};

Sim.COUNCIL_TITLE_DISPLAY = Object.freeze({
  Reeve: 'Mayor',
  Warden: 'Sheriff',
  Steward: 'Treasurer',
  reeve: 'Mayor',
  warden: 'Sheriff',
  steward: 'Treasurer'
});

Sim.getCouncilTitleDisplayName = function getCouncilTitleDisplayName(titleKey) {
  if (!titleKey) return '';
  const k = String(titleKey);
  if (Object.prototype.hasOwnProperty.call(Sim.COUNCIL_TITLE_DISPLAY, k)) {
    return Sim.COUNCIL_TITLE_DISPLAY[k];
  }
  const low = k.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(Sim.COUNCIL_TITLE_DISPLAY, low)) {
    return Sim.COUNCIL_TITLE_DISPLAY[low];
  }
  return k;
};

// Zero-GC deterministic bark selector (never calls Math.random())
Sim.pickBark = function pickBark(arr, npc, world, salt) {
  if (!arr || !arr.length) return '';
  const nid = (npc && npc.id) ? (npc.id | 0) : 0;
  const tick = (world && world.tickCount) ? (world.tickCount | 0) : 0;
  const idx = (((nid * 31) + tick + (salt | 0)) >>> 0) % arr.length;
  return arr[idx];
};

// v3.1.1: Defensive NPC speech bubble sanitizer (blocks arrays, JSON, [object ...], raw keys & overlong lines)
Sim.sanitizeSpeechText = function sanitizeSpeechText(rawText, maxLen = 78) {
  let str = '';
  if (Array.isArray(rawText)) {
    for (let i = 0; i < rawText.length; i++) {
      if (typeof rawText[i] === 'string' && rawText[i].trim()) {
        str = rawText[i];
        break;
      }
    }
    if (!str) return '';
  } else if (typeof rawText === 'string') {
    str = rawText;
  } else {
    return '';
  }
  const s = str.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!s) return '';
  if (s.indexOf('[object ') !== -1) return '';
  if ((s[0] === '{' || s[0] === '[') && s.indexOf('":') !== -1) return '';
  if (/\b(?:undefined|NaN)\b/.test(s) && s.indexOf(' ') === -1) return '';
  // Reject raw programmatic key tokens (single unbroken identifier >= 22 chars with '_' or ':')
  if (s.length >= 22 && s.indexOf(' ') === -1 && (s.indexOf('_') !== -1 || s.indexOf(':') !== -1)) {
    return '';
  }
  const limit = (typeof maxLen === 'number' && maxLen > 12) ? (maxLen | 0) : 78;
  if (s.length <= limit) return s;
  const cut = s.slice(0, limit - 1);
  const lastSp = cut.lastIndexOf(' ');
  const trimmed = (lastSp > limit - 24 && lastSp > 0) ? cut.slice(0, lastSp) : cut;
  return trimmed.trimEnd() + '\u2026';
};

Sim.CALLING_ORDER = [
  'Hearth Priest',
  'Watchman',
  'Healer',
  'Gravetender',
  'Mason',
  'Provisioner',
  'Grove Tender',
  'Hunter',
  'Tavernkeep',
  'Entertainer',
  'Drifter',
  'Villager'
];

// Check strict physical/logical opposite exclusions ONLY (allows Dark + Virtuous double lives!)
Sim.MAX_TRAITS = 4;

// v3.1.0: Data-driven Trait Friction & Affinity compatibility matrix
Sim.TRAIT_FRICTION_PAIRS = Object.freeze([
  Object.freeze(['workaholic', 'slothful', -0.032]),
  Object.freeze(['ascetic', 'glutton', -0.030]),
  Object.freeze(['ascetic', 'hoarder', -0.028]),
  Object.freeze(['peacemaker', 'brawler', -0.032]),
  Object.freeze(['peacemaker', 'bloodthirsty', -0.035]),
  Object.freeze(['loyal', 'covetous', -0.030]),
  Object.freeze(['zealot', 'doomsayer', -0.028])
]);

Sim.TRAIT_AFFINITY_PAIRS = Object.freeze([
  Object.freeze(['festive', 'festive', 0.038]),
  Object.freeze(['green_thumb', 'caretaker', 0.035]),
  Object.freeze(['inquisitor', 'loyal', 0.035]),
  Object.freeze(['pathfinder', 'salvager', 0.032])
]);

Sim.evaluateTraitCompatibility = function evaluateTraitCompatibility(npcA, npcB, out = null) {
  const res = out || { frictionCount: 0, affinityCount: 0, trustDelta: 0, frictionA: '', frictionB: '', affinityA: '', affinityB: '' };
  res.frictionCount = 0;
  res.affinityCount = 0;
  res.trustDelta = 0;
  res.frictionA = '';
  res.frictionB = '';
  res.affinityA = '';
  res.affinityB = '';
  if (!npcA || !npcB || !npcA.hasTrait || !npcB.hasTrait) return res;

  const fr = Sim.TRAIT_FRICTION_PAIRS;
  for (let i = 0; i < fr.length; i++) {
    const t1 = fr[i][0];
    const t2 = fr[i][1];
    const delta = fr[i][2];
    if (npcA.hasTrait(t1) && npcB.hasTrait(t2)) {
      res.frictionCount++;
      res.trustDelta += delta;
      if (!res.frictionA) { res.frictionA = t1; res.frictionB = t2; }
    } else if (t1 !== t2 && npcA.hasTrait(t2) && npcB.hasTrait(t1)) {
      res.frictionCount++;
      res.trustDelta += delta;
      if (!res.frictionA) { res.frictionA = t2; res.frictionB = t1; }
    }
  }

  const af = Sim.TRAIT_AFFINITY_PAIRS;
  for (let i = 0; i < af.length; i++) {
    const t1 = af[i][0];
    const t2 = af[i][1];
    const delta = af[i][2];
    if (npcA.hasTrait(t1) && npcB.hasTrait(t2)) {
      res.affinityCount++;
      res.trustDelta += delta;
      if (!res.affinityA) { res.affinityA = t1; res.affinityB = t2; }
    } else if (t1 !== t2 && npcA.hasTrait(t2) && npcB.hasTrait(t1)) {
      res.affinityCount++;
      res.trustDelta += delta;
      if (!res.affinityA) { res.affinityA = t2; res.affinityB = t1; }
    }
  }

  if (res.trustDelta < -0.06) res.trustDelta = -0.06;
  else if (res.trustDelta > 0.06) res.trustDelta = 0.06;
  return res;
};

Sim.getTraitCompatibilityDelta = function getTraitCompatibilityDelta(npcA, npcB) {
  if (!npcA || !npcB || !npcA.hasTrait || !npcB.hasTrait) return 0;
  let total = 0;
  const fr = Sim.TRAIT_FRICTION_PAIRS;
  for (let i = 0; i < fr.length; i++) {
    const t1 = fr[i][0];
    const t2 = fr[i][1];
    if ((npcA.hasTrait(t1) && npcB.hasTrait(t2)) || (t1 !== t2 && npcA.hasTrait(t2) && npcB.hasTrait(t1))) {
      total += fr[i][2];
    }
  }
  const af = Sim.TRAIT_AFFINITY_PAIRS;
  for (let i = 0; i < af.length; i++) {
    const t1 = af[i][0];
    const t2 = af[i][1];
    if ((npcA.hasTrait(t1) && npcB.hasTrait(t2)) || (t1 !== t2 && npcA.hasTrait(t2) && npcB.hasTrait(t1))) {
      total += af[i][2];
    }
  }
  if (total < -0.06) return -0.06;
  if (total > 0.06) return 0.06;
  return total;
};

Sim.areTraitsCompatible = function areTraitsCompatible(existingIds, candidateId) {
  const cand = Sim.TRAITS[candidateId];
  if (!cand) return false;
  for (let i = 0; i < existingIds.length; i++) {
    const eid = existingIds[i];
    if (eid === candidateId) return false;
    if (cand.excl && cand.excl.indexOf(eid) !== -1) return false;
    const exTrait = Sim.TRAITS[eid];
    if (exTrait && exTrait.excl && exTrait.excl.indexOf(candidateId) !== -1) return false;
  }
  return true;
};

// Mendelian single-parent inheritance per gene + +-0.12 mutation + 6% outlier jump (NO averaging!)
Sim.inheritMendelianDna = function inheritMendelianDna(dnaA, dnaB) {
  const inheritGene = (a, b) => {
    const base = Math.random() < 0.5 ? a : b;
    let delta = (Math.random() * 0.24) - 0.12;
    if (Math.random() < 0.06) {
      delta += Math.random() < 0.5 ? -0.34 : 0.34;
    }
    return Math.max(0.02, Math.min(0.98, base + delta));
  };
  return {
    sociability: inheritGene(dnaA.sociability, dnaB.sociability),
    caution: inheritGene(dnaA.caution, dnaB.caution),
    industriousness: inheritGene(dnaA.industriousness, dnaB.industriousness),
    empathy: inheritGene(dnaA.empathy, dnaB.empathy),
    aggression: inheritGene(dnaA.aggression, dnaB.aggression)
  };
};

// Roll 1 to 3 traits (25% chance per parental trait, then weighted draw; allows double-life combos!)
Sim.rollInitialTraits = function rollInitialTraits(dna, parentA = null, parentB = null) {
  const r = Math.random();
  const targetCount = r < 0.18 ? 1 : (r < 0.70 ? 2 : 3);
  const chosen = [];

  const tryInheritFrom = (parent) => {
    if (!parent || !parent.traits) return;
    for (let i = 0; i < parent.traits.length; i++) {
      if (chosen.length >= targetCount) return;
      const tid = parent.traits[i];
      if (Math.random() < 0.25 && Sim.areTraitsCompatible(chosen, tid)) {
        chosen.push(tid);
      }
    }
  };

  if (Math.random() < 0.5) {
    tryInheritFrom(parentA);
    tryInheritFrom(parentB);
  } else {
    tryInheritFrom(parentB);
    tryInheritFrom(parentA);
  }

  for (let guard = 0; guard < 18 && chosen.length < targetCount; guard++) {
    let totalW = 0;
    for (let i = 0; i < Sim.TRAIT_LIST.length; i++) {
      const t = Sim.TRAIT_LIST[i];
      if (!Sim.areTraitsCompatible(chosen, t.id)) continue;
      let w = t.weight;
      // Gentle organic affinity without blocking double-life contradictions!
      if (t.id === 'recluse' && dna.sociability < 0.32) w *= 1.35;
      else if (t.id === 'gossip' && dna.sociability > 0.65) w *= 1.35;
      else if (t.id === 'caretaker' && dna.empathy > 0.62) w *= 1.35;
      else if (t.id === 'workaholic' && dna.industriousness > 0.68) w *= 1.35;
      else if (t.id === 'slothful' && dna.industriousness < 0.30) w *= 1.35;
      else if (t.id === 'bloodthirsty' && dna.aggression > 0.58) w *= 1.30;
      totalW += w;
    }
    if (totalW <= 0) break;

    let pick = Math.random() * totalW;
    for (let i = 0; i < Sim.TRAIT_LIST.length; i++) {
      const t = Sim.TRAIT_LIST[i];
      if (!Sim.areTraitsCompatible(chosen, t.id)) continue;
      let w = t.weight;
      if (t.id === 'recluse' && dna.sociability < 0.32) w *= 1.35;
      else if (t.id === 'gossip' && dna.sociability > 0.65) w *= 1.35;
      else if (t.id === 'caretaker' && dna.empathy > 0.62) w *= 1.35;
      else if (t.id === 'workaholic' && dna.industriousness > 0.68) w *= 1.35;
      else if (t.id === 'slothful' && dna.industriousness < 0.30) w *= 1.35;
      else if (t.id === 'bloodthirsty' && dna.aggression > 0.58) w *= 1.30;
      pick -= w;
      if (pick <= 0) {
        chosen.push(t.id);
        break;
      }
    }
  }

  if (chosen.length === 0) {
    chosen.push('stoic');
  }
  return chosen;
};

// Pre-allocated zero-GC calling count scratch map
const _callingCounts = Object.create(null);

Sim.evaluateCalling = function evaluateCalling(npc, world, npcs) {
  if (!npc || npc.getStage() === 'Child') return 'Youth';
  if (npc.isImprisoned) return npc.calling || 'Drifter';
  if (npc.isCommonfolk) return 'Villager';
  if (npc.isExiled || npc.isCondemned || npc.wasCondemned) return 'Drifter';
  if (npc.geniusRole) return npc.geniusRole;

  for (let i = 0; i < Sim.CALLING_ORDER.length; i++) {
    _callingCounts[Sim.CALLING_ORDER[i]] = 0;
  }

  let adultPop = 1;
  if (npcs) {
    adultPop = 0;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o.alive || o.isCommonfolk || o.getStage() === 'Child' || o.isExiled || o.isCondemned || o.wasCondemned || o.isImprisoned || o.isOffMap) continue;
      adultPop++;
      if (o !== npc && o.calling && _callingCounts[o.calling] !== undefined) {
        _callingCounts[o.calling]++;
      }
    }
    if (adultPop < 1) adultPop = 1;
  }

  const dna = npc.dna;
  const has = (id) => Boolean(npc.traitSet && npc.traitSet[id]);

  // Dynamic village-level scarcity signals so callings respond to real material conditions
  const lowFood = world && world.stats && ((world.stats.storedBerries + world.stats.storedRations * 1.5) < adultPop * 3.2);
  const lowHomes = world && world.stats && ((world.stats.enclosedHomes || 0) < Math.ceil(adultPop * 0.42));
  const crimeAlert = world && ((world.activeCases && world.activeCases.length > 0) || (world.stats && world.stats.thefts > 2));

  let bestCalling = 'Villager';
  let bestScore = 1.65; // Baseline threshold to beat generalist 'Villager'

  const CIVIC_DISQUALIFY_ROLES = {
    'Gravetender': 1, 'Watchman': 1, 'Healer': 1, 'Tavernkeep': 1,
    'Hearth Priest': 1, 'Mason': 1, 'Grove Tender': 1
  };
  const isCivicDisqualified = Boolean(world && (world.day || 1) < (npc.civicDisqualifiedUntilDay || 0));

  for (let i = 0; i < Sim.CALLING_ORDER.length - 1; i++) {
    const cid = Sim.CALLING_ORDER[i];
    if (isCivicDisqualified && CIVIC_DISQUALIFY_ROLES[cid]) {
      continue;
    }
    // v1.0.5: Known thieves or Drifters can never take authority roles (Watchman / Hearth Priest)
    if ((cid === 'Watchman' || cid === 'Hearth Priest') &&
        ((npc.witnessedThefts && npc.witnessedThefts > 0) || npc.calling === 'Drifter' || npc.isExiled)) {
      continue;
    }
    if (cid === 'Tavernkeep') {
      if (!world || !world.tavern || world.tavernEstateId <= 0) continue;
      if ((_callingCounts['Tavernkeep'] || 0) >= 1 && npc.calling !== 'Tavernkeep') continue;
      if (npc.geniusRole) continue;
      const curRole = npc.calling || 'Villager';
      const isUnassigned = !npc.calling || curRole === 'Villager' || curRole === 'None' || curRole === 'Drifter';
      const canPromote = curRole === 'Tavernkeep' || isUnassigned || ((_callingCounts[curRole] || 0) >= 1);
      if (!canPromote) continue;
    }
    const def = Sim.CALLINGS[cid];
    let score = 0;

    if (cid === 'Hearth Priest') {
      if (has('zealot')) score += 2.6;
      if (has('silver_tongued')) score += 2.5;
      if (has('peacemaker')) score += 2.1;
      if (has('doomsayer')) score += 2.0;
      if (has('gossip')) score += 0.9;
      score += dna.sociability * 1.6 + (npc.getStage() === 'Elder' ? 0.65 : 0);
    } else if (cid === 'Watchman') {
      if (has('inquisitor')) score += 3.0;
      if (has('paranoid')) score += 2.3;
      if (has('vengeful')) score += 2.2;
      if (has('night_owl')) score += 1.9;
      if (has('loyal')) score += 1.6;
      if (has('iron_hide')) score += 1.5;
      if (has('brawler')) score += 1.5;
      if (has('stoic')) score += 1.35;
      if (has('pacifist') || has('coward')) score -= 4.0;
      score += dna.caution * 0.9 + dna.aggression * 0.8 + (crimeAlert ? 0.65 : 0);

      // v1.1.1 Watchman Succession: prevent a 17-day sheriff vacuum if the town's Watchman is murdered!
      if ((_callingCounts['Watchman'] || 0) === 0 && !has('pacifist') && !has('coward')) {
        const unsolvedBloodshed = Boolean(world && (
          (world.stats && (world.stats.murders || 0) > (world.stats.tribunals || 0)) ||
          (world.activeCases && world.activeCases.length > 0)
        ));
        score += unsolvedBloodshed ? 3.25 : 1.65;
        if (has('inquisitor') || has('vengeful') || has('stoic') || has('loyal') || has('paranoid') || has('brawler')) {
          score += 0.90;
        }
      }
    } else if (cid === 'Healer') {
      if (has('caretaker')) score += 2.9;
      if (has('pacifist')) score += 2.6;
      if (has('ascetic')) score += 1.7;
      if (has('stoic')) score += 0.7;
      if (has('brawler')) score -= 1.5;
      score += dna.empathy * 1.9;
    } else if (cid === 'Gravetender') {
      if (has('bloodthirsty')) score += 2.8;
      if (has('cold_blooded')) score += 2.7;
      if (has('stoic')) score += 2.3;
      if (has('recluse')) score += 2.2;
      if (has('inquisitor')) score += 2.2;
      if (has('doomsayer')) score += 2.1;
      if (has('ascetic')) score += 2.0;
      if (has('slothful')) score -= 1.4;
      score += (1 - dna.sociability) * 0.7 + dna.caution * 0.6;
      if (world && world.stats && (world.stats.totalDeaths || 0) > 0 && (_callingCounts['Gravetender'] || 0) === 0) {
        score += 1.25;
      }
      if (npc.calling === 'Gravetender' && (_callingCounts['Gravetender'] || 0) === 0 && adultPop >= 8) {
        score += 3.5;
      }
    } else if (cid === 'Mason') {
      if (has('master_mason')) score += 3.6;
      if (has('workaholic')) score += 1.9;
      if (has('slothful') || has('poacher')) score -= 3.0;
      score += dna.industriousness * 1.5 + (npc.wantsStone && npc.wantsStone() ? 0.7 : 0) + (lowHomes ? 0.6 : 0);
    } else if (cid === 'Provisioner') {
      if (has('smokemaster')) score += 3.3;
      if (has('hoarder')) score += 2.1;
      if (has('glutton')) score += 0.8;
      if (has('workaholic')) score += 1.1;
      score += dna.industriousness * 1.1 + (npc.memory ? npc.memory.spoilAwareness * 1.2 : 0) + (lowFood ? 0.85 : 0);
    } else if (cid === 'Grove Tender') {
      if (has('green_thumb')) score += 3.3;
      if (has('frostborn')) score += 1.9;
      if (has('pathfinder')) score += 1.9;
      if (has('fleet_footed')) score += 1.0;
      score += dna.industriousness * 0.95 + (1 - dna.sociability) * 0.45 + (lowFood ? 0.5 : 0);
    } else if (cid === 'Hunter') {
      if (has('pacifist')) continue;
      if (has('bloodthirsty')) score += 3.6;
      if (has('poacher')) score += 2.8;
      if (has('cold_blooded')) score += 2.6;
      if (has('brawler')) score += 2.4;
      if (has('pathfinder')) score += 2.4;
      if (has('vengeful')) score += 2.2;
      if (has('fleet_footed')) score += 1.6;
      if (has('iron_hide')) score += 1.0;
      if (has('recluse')) score += 0.8;
      if (has('coward')) score -= 3.0;
      if (has('slothful')) score -= 1.8;
      score += (npc.darkUrge || 0) * 3.0 + dna.aggression * 1.4 + (1 - dna.empathy) * 0.5;
      if ((_callingCounts['Hunter'] || 0) === 0) {
        score += 1.5;
      }
    } else if (cid === 'Drifter') {
      if (has('slothful')) score += 2.6;
      if (has('poacher')) score += 2.6;
      if (has('recluse')) score += 1.9;
      if (has('covetous')) score += 1.8;
      if (has('workaholic') || has('master_mason')) score -= 4.0;
      score += (1 - dna.industriousness) * 1.7 + (1 - dna.sociability) * 0.6;
    } else if (cid === 'Tavernkeep') {
      if (has('glutton')) score += 2.9;
      if (has('peacemaker')) score += 2.6;
      if (has('gossip')) score += 2.5;
      if (has('smokemaster')) score += 2.4;
      if (has('silver_tongued')) score += 1.5;
      if (has('brawler')) score += 0.8;
      if (has('ascetic')) score -= 3.5;
      if (has('recluse')) score -= 3.5;
      if (has('zealot')) score -= 2.2;
      score += dna.sociability * 1.4 + dna.industriousness * 0.7;
      if ((_callingCounts['Tavernkeep'] || 0) === 0) {
        score += 1.8;
      }
      if (npc.calling === 'Tavernkeep' && world && world.tavern && world.tavernEstateId > 0 && (_callingCounts['Tavernkeep'] || 0) === 0) {
        score += 5.5;
      }
    } else if (cid === 'Entertainer') {
      if (has('festive')) score += 3.8;
      if (has('silver_tongued')) score += 2.8;
      if (has('gossip')) score += 2.2;
      if (has('peacemaker')) score += 1.0;
      if (has('recluse') || has('stoic') || has('bloodthirsty')) score -= 4.0;
      score += dna.sociability * 1.8;
      if ((_callingCounts['Entertainer'] || 0) === 0 && adultPop >= 8) {
        score += 1.4;
      }
    }

    // Continuity bonus so adults don't flip-flop jobs every week without real cause
    if (npc.calling === cid) {
      score += 0.45;
    }

    // Soft population cap (cap Gravetender at 1 during Day-1 spawn before first death!)
    let softCap = Math.max(def.minCap, Math.min(def.maxCap, Math.round(adultPop * def.capRatio)));
    if (cid === 'Gravetender' && (!world || (world.day <= 1 && !(world.stats && world.stats.totalDeaths > 0)))) {
      softCap = 1;
    }
    if (cid === 'Hunter') {
      const waterRich = Sim.isWaterRichMap && Sim.isWaterRichMap(world);
      softCap = Math.min(waterRich ? 3 : 2, Math.max(waterRich ? 2 : 1, Math.round(adultPop * def.capRatio) + (waterRich ? 1 : 0)));
    }
    if (cid === 'Tavernkeep') {
      softCap = 1;
    }
    const curCount = _callingCounts[cid] || 0;
    if (curCount >= softCap) {
      score -= 2.1 + (curCount - softCap) * 1.65;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCalling = cid;
    }
  }

  return bestCalling;
};

Sim.isWaterRichMap = function isWaterRichMap(world) {
  if (!world) return false;
  const arch = world.mapArchetype || '';
  if (arch === 'lake_basin' || arch === 'river_isle' || arch === 'confluence') return true;
  return (world._waterTileCount || 0) >= 440;
};

// v1.9.0a (?v=192): Balanced 12-person Main Cast founder pool (3-4 dark catalysts + guaranteed core role floors, 0 'Villager' filler)
Sim.balanceMainCastFounders = function balanceMainCastFounders(world, npcs, mainLen = 12) {
  const len = Math.min(mainLen, npcs ? npcs.length : 0);
  if (len <= 0) return { darkCount: 0, roles: {} };

  const removeTraitFromNpc = (f, tid) => {
    if (!f || !f.traitSet || !f.traitSet[tid]) return false;
    delete f.traitSet[tid];
    const idx = f.traits.indexOf(tid);
    if (idx >= 0) f.traits.splice(idx, 1);
    return true;
  };
  const countDarkFounders = () => {
    let c = 0;
    for (let i = 0; i < len; i++) {
      if (npcs[i] && npcs[i].hasDarkTrait && npcs[i].hasDarkTrait()) c++;
    }
    return c;
  };

  const highStakesList = ['bloodthirsty', 'pyromaniac', 'homewrecker'];
  const frictionList = ['covetous', 'brawler'];
  const allDarkKeys = Object.keys(Sim.TRAITS || {}).filter((k) => Sim.TRAITS[k] && (Sim.TRAITS[k].isDark || Sim.TRAITS[k].category === 'dark'));
  const calmReplacers = ['stoic', 'caretaker', 'loyal', 'peacemaker'];

  // 1. Guarantee >= 1 high-stakes catalyst & >= 1 street-friction catalyst (before capping!)
  let hasHighStakes = false;
  let hasFriction = false;
  let hasInquisitor = false;
  for (let i = 0; i < len; i++) {
    const f = npcs[i];
    if (highStakesList.some((k) => f.hasTrait(k))) hasHighStakes = true;
    if (frictionList.some((k) => f.hasTrait(k))) hasFriction = true;
    if (f.hasTrait('inquisitor')) hasInquisitor = true;
  }
  if (!hasHighStakes && len > 0) {
    const roll = Math.random();
    const pickCat = roll < 0.42 ? 'bloodthirsty' : (roll < 0.80 ? 'pyromaniac' : 'homewrecker');
    for (let i = 0; i < len; i++) {
      if (!npcs[i].hasTrait('pacifist') && npcs[i].addTrait(pickCat, null, null)) break;
    }
  }
  if (!hasFriction && len > 2) {
    const pickFric = Math.random() < 0.55 ? 'covetous' : 'brawler';
    for (let i = 1; i < len; i++) {
      if (!npcs[i].hasTrait('pacifist') && !npcs[i].hasTrait('bloodthirsty') && !npcs[i].hasTrait('pyromaniac') &&
          npcs[i].addTrait(pickFric, null, null)) {
        break;
      }
    }
  }

  // 2. Cap dark catalysts strictly at <= 4 across the 12 Main Cast slots (preserving 1 high-stakes + 1 friction)
  let darkCount = countDarkFounders();
  if (darkCount > 4) {
    let keptHigh = false;
    let keptFric = false;
    const preserve = new Set();
    for (let i = 0; i < len; i++) {
      const f = npcs[i];
      if (!keptHigh && highStakesList.some((k) => f.hasTrait(k))) { preserve.add(i); keptHigh = true; }
      else if (!keptFric && frictionList.some((k) => f.hasTrait(k))) { preserve.add(i); keptFric = true; }
    }
    for (let i = len - 1; i >= 0 && darkCount > 4; i--) {
      if (preserve.has(i)) continue;
      const f = npcs[i];
      if (!f.hasDarkTrait()) continue;
      for (let di = 0; di < allDarkKeys.length; di++) {
        removeTraitFromNpc(f, allDarkKeys[di]);
      }
      if (!f.hasDarkTrait()) {
        if (f.traits.length === 0) {
          f.addTrait(calmReplacers[i % calmReplacers.length], null, null);
        }
        darkCount--;
      }
    }
  }

  // 3. Ensure floor of >= 3 dark catalysts (try all candidates, and swap a benign trait if every slot is full)
  darkCount = countDarkFounders();
  if (darkCount < 3 && len > 3) {
    const extraDark = ['vengeful', 'covetous', 'poacher', 'brawler'];
    for (let i = 0; i < len && darkCount < 3; i++) {
      const f = npcs[i];
      if (f.hasDarkTrait() || f.hasTrait('pacifist')) continue;
      for (let ei = 0; ei < extraDark.length; ei++) {
        if (f.addTrait(extraDark[(i + ei) % extraDark.length], null, null)) {
          darkCount++;
          break;
        }
      }
    }
    if (darkCount < 3) {
      for (let i = 0; i < len && darkCount < 3; i++) {
        const f = npcs[i];
        if (f.hasDarkTrait() || f.hasTrait('pacifist')) continue;
        const pick = (i % 2 === 0) ? 'vengeful' : 'covetous';
        // Remove any conflicting trait(s) so the guaranteed dark catalyst lands cleanly
        while (f.traits.length > 0 && (f.traits.length >= 4 || (Sim.areTraitsCompatible && !Sim.areTraitsCompatible(f.traits, pick)))) {
          const dropId = f.traits.pop();
          delete f.traitSet[dropId];
        }
        if (f.addTrait(pick, null, null)) darkCount++;
      }
    }
  }

  // 4. Guarantee >= 1 Inquisitor on a non-bloodthirsty/non-pyromaniac founder
  if (!hasInquisitor && len > 1) {
    for (let i = len - 1; i >= 0; i--) {
      if (!npcs[i].hasTrait('bloodthirsty') && !npcs[i].hasTrait('pyromaniac') &&
          npcs[i].addTrait('inquisitor', null, null)) break;
    }
  }

  // 5. Initial calling pass
  for (let i = 0; i < len; i++) {
    npcs[i].callingLocked = false;
    npcs[i].refreshCalling(world, npcs, false);
  }

  // 6. Enforce guaranteed Main Cast role floors (0 plain 'Villager' filler, Watchman capped at <= 3)
  const waterRich = Sim.isWaterRichMap ? Sim.isWaterRichMap(world) : false;
  const floors = {
    'Healer': 1,
    'Hunter': waterRich ? 2 : 1,
    'Provisioner': 1,
    'Gravetender': 1,
    'Hearth Priest': 1,
    'Grove Tender': 1,
    'Mason': 2,
    'Watchman': 2
  };
  const roleOrder = ['Healer', 'Hunter', 'Provisioner', 'Gravetender', 'Hearth Priest', 'Grove Tender', 'Mason', 'Watchman'];
  const getRoleCounts = () => {
    const rc = Object.create(null);
    for (let i = 0; i < len; i++) {
      const r = npcs[i].calling || '__OPEN__';
      rc[r] = (rc[r] || 0) + 1;
    }
    return rc;
  };
  const affinityScore = (f, role) => {
    const d = f.dna || { empathy: 0.5, industriousness: 0.5, sociability: 0.5, caution: 0.5, aggression: 0.5 };
    const h = (t) => f.hasTrait(t);
    if (role === 'Healer') return (h('caretaker') ? 3 : 0) + (h('pacifist') ? 2.5 : 0) + (h('altruist') ? 2 : 0) + d.empathy * 2 - (h('brawler') ? 2 : 0) - (h('bloodthirsty') ? 3 : 0);
    if (role === 'Hunter') {
      if (h('pacifist')) return -99;
      return (h('bloodthirsty') ? 3.8 : 0) + (h('poacher') ? 3.0 : 0) + (h('cold_blooded') ? 2.6 : 0) +
        (h('pathfinder') ? 2.5 : 0) + (h('brawler') ? 2.2 : 0) + (h('vengeful') ? 2.0 : 0) +
        (h('smokemaster') ? 2.0 : 0) + (h('fleet_footed') ? 1.5 : 0) + (f.darkUrge || 0) * 3.0 + d.aggression * 1.6 - (h('coward') ? 3.5 : 0);
    }
    if (role === 'Provisioner') return (h('smokemaster') ? 3 : 0) + (h('hoarder') ? 2 : 0) + (h('glutton') ? 1.5 : 0) + d.industriousness * 2;
    if (role === 'Gravetender') return (h('stoic') ? 2.5 : 0) + (h('bloodthirsty') ? 2.5 : 0) + (h('inquisitor') ? 1.5 : 0) + d.caution * 1.5;
    if (role === 'Hearth Priest') return (h('zealot') ? 3 : 0) + (h('peacemaker') ? 2.5 : 0) + (h('silver_tongued') ? 2 : 0) + d.sociability * 2 - (h('bloodthirsty') ? 2 : 0);
    if (role === 'Grove Tender') return (h('frostborn') ? 2.5 : 0) + (h('ascetic') ? 1.5 : 0) + (h('pathfinder') ? 1.5 : 0) + d.industriousness * 2;
    if (role === 'Mason') return (h('master_mason') ? 4.0 : 0) + (h('workaholic') ? 2 : 0) + d.industriousness * 2;
    if (role === 'Watchman') return (h('inquisitor') ? 3 : 0) + (h('loyal') ? 2 : 0) + (h('brave') ? 2 : 0) + (h('paranoid') ? 1.5 : 0) + (h('brawler') ? 1.5 : 0) + d.caution - (h('pacifist') ? 4 : 0) - (h('coward') ? 4 : 0);
    return 0;
  };

  // Cap initial Watchmen at <= 3
  let rc = getRoleCounts();
  while ((rc['Watchman'] || 0) > 3) {
    let worstIdx = -1;
    let worstSc = 999;
    for (let i = 0; i < len; i++) {
      if (npcs[i].calling !== 'Watchman') continue;
      const sc = affinityScore(npcs[i], 'Watchman');
      if (sc < worstSc) { worstSc = sc; worstIdx = i; }
    }
    if (worstIdx < 0) break;
    npcs[worstIdx].calling = '__OPEN__';
    rc = getRoleCounts();
  }

  for (let ri = 0; ri < roleOrder.length; ri++) {
    const role = roleOrder[ri];
    const needFloor = floors[role] || 1;
    rc = getRoleCounts();
    while ((rc[role] || 0) < needFloor) {
      let bestIdx = -1;
      let bestSc = -9999;
      for (let i = 0; i < len; i++) {
        const f = npcs[i];
        const cur = f.calling || '__OPEN__';
        if (cur === role) continue;
        const isOpen = cur === '__OPEN__' || cur === 'Villager' || cur === 'Drifter' || !floors[cur];
        const isSurplus = Boolean(floors[cur] && (rc[cur] || 0) > floors[cur]);
        if (!isOpen && !isSurplus) continue;
        const sc = affinityScore(f, role) + (isOpen ? 2.0 : 0);
        if (sc > bestSc) { bestSc = sc; bestIdx = i; }
      }
      if (bestIdx < 0) break;
      npcs[bestIdx].calling = role;
      npcs[bestIdx].callingLocked = true;
      rc = getRoleCounts();
    }
  }

  // Eliminate any remaining '__OPEN__' or 'Villager' filler inside the 12 Main Cast founders
  const fillerCycle = ['Watchman', 'Mason', 'Hunter', 'Provisioner', 'Grove Tender', 'Healer'];
  for (let i = 0; i < len; i++) {
    const f = npcs[i];
    if (!f.calling || f.calling === '__OPEN__' || f.calling === 'Villager') {
      rc = getRoleCounts();
      let pickRole = 'Mason';
      let bestFillSc = -9999;
      for (let fi = 0; fi < fillerCycle.length; fi++) {
        const cand = fillerCycle[fi];
        if (cand === 'Watchman' && (rc['Watchman'] || 0) >= 3) continue;
        if (cand === 'Hunter' && (rc['Hunter'] || 0) >= (waterRich ? 3 : 2)) continue;
        const sc = affinityScore(f, cand) - (rc[cand] || 0) * 0.4;
        if (sc > bestFillSc) { bestFillSc = sc; pickRole = cand; }
      }
      f.calling = pickRole;
    }
    f.callingLocked = true;
  }

  return { darkCount: countDarkFounders(), roles: getRoleCounts() };
};
