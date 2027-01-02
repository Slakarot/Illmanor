window.Sim = window.Sim || {};
Sim.BUILD_VERSION = 'v3.5.1';

// v2.8.10: Module-level frozen bark pools (zero hot-loop allocations, zero Math.random())
const NPC_BARKS_COLD = Object.freeze([
  "Can't feel my toes. Love it here.",
  'My eyelashes just froze together.',
  'Freezing... need fire before I turn into a lawn ornament.',
  'Is this what character building feels like?'
]);
const NPC_BARKS_HUNGRY = Object.freeze([
  "I'd fight a bear for a sandwich right now.",
  'My stomach just echoed off the hills.',
  'Starving... even dried berries sound gourmet.',
  'Not to be dramatic, but I am literally wasting away.'
]);
const NPC_BARKS_BORED = Object.freeze([
  'Need some excitement around here...',
  'Someone start a rumor or drop a bucket, please.',
  'Quiet enough to hear the moss grow.'
]);
const NPC_BARKS_WINTER_PREP = Object.freeze([
  'Winter is coming—and my cloak is NOT ready.',
  'Stock the pantry and woodpile before it gets ugly.',
  'Autumn breeze... time to hoard firewood.'
]);

// v2.5.3: Frozen inventory key list for zero-allocation clamping & safe consumption
Sim.INVENTORY_KEYS = Object.freeze([
  'berries', 'rations', 'wood', 'stone', 'grain', 'smokedMeat', 'curedLeather',
  'rawMeat', 'rawHide', 'rawFish', 'smokedFish', 'ore', 'ingot', 'hardwood',
  'ashlar', 'herbs', 'poultice', 'frostTonic', 'calmingDraught', 'nightshade', 'poisonVial'
]);

// v2.2.3: Consolidated per-NPC cooldown & lock slots backed by a single flat Int32Array
Sim.CD = Object.freeze({
  FIRE_RETRY: 0,
  HERB_DELIVER: 1,
  REMEDY_FETCH: 2,
  ADMIRE: 3,
  APOTHECARY_POST: 4,
  ARENA_SPECTATE: 5,
  DRAUGHT: 6,
  DRIFT: 7,
  EXTORTED: 8,
  FESTIVE: 9,
  FISH: 10,
  FUN_PROP: 11,
  GAOL_SCAN: 12,
  HEARTH_FUN: 13,
  HUNT: 14,
  LODGING_EXIT: 15,
  MOOT_SCAN: 16,
  POISON_DOSE: 17,
  POULTICE: 18,
  PROP_RELOCATE: 19,
  PROVISION_RACK: 20,
  SOCIETY: 21,
  TAVERN_BRAWL: 22,
  TAVERN_CHORE_MOVE: 23,
  TAVERN_SCAN: 24,
  TOMATO: 25,
  BRAWL_PACIFIED: 26,
  PEACEMAKER_LOCK: 27,
  OMERTA_RUMOR: 28,
  TASK_HYST: 29,
  UNHEATED_HOME: 30,
  LOFT_GRAD: 31,
  CHILD_SHELTER: 32,
  TASK_COMMIT: 33,
  MARKET_VISIT: 34,
  BENCH_REST: 35,
  MANOR_ENVY: 36,
  RENOVATE: 37,
  COUNT: 38
});

Sim.CD_LEGACY_KEYS = Object.freeze([
  ['_fireRetryCooldownTick', Sim.CD.FIRE_RETRY],
  ['_herbDeliverCdUntil', Sim.CD.HERB_DELIVER],
  ['_remedyFetchCdUntil', Sim.CD.REMEDY_FETCH],
  ['_admireCdUntil', Sim.CD.ADMIRE],
  ['_apothecaryPostCdUntil', Sim.CD.APOTHECARY_POST],
  ['_arenaSpectateCdUntil', Sim.CD.ARENA_SPECTATE],
  ['_draughtCdUntil', Sim.CD.DRAUGHT],
  ['_driftCdUntil', Sim.CD.DRIFT],
  ['_extortedCdUntil', Sim.CD.EXTORTED],
  ['_festiveCdUntil', Sim.CD.FESTIVE],
  ['_fishCdUntil', Sim.CD.FISH],
  ['_funPropCdUntil', Sim.CD.FUN_PROP],
  ['_gaolScanCdUntil', Sim.CD.GAOL_SCAN],
  ['_hearthFunCdUntil', Sim.CD.HEARTH_FUN],
  ['_huntCdUntil', Sim.CD.HUNT],
  ['_lodgingExitCdUntil', Sim.CD.LODGING_EXIT],
  ['_mootScanCdUntil', Sim.CD.MOOT_SCAN],
  ['_poisonDoseCdUntil', Sim.CD.POISON_DOSE],
  ['_poulticeCdUntil', Sim.CD.POULTICE],
  ['_propRelocateCdUntil', Sim.CD.PROP_RELOCATE],
  ['_provisionRackCdUntil', Sim.CD.PROVISION_RACK],
  ['_societyCdUntil', Sim.CD.SOCIETY],
  ['_tavernBrawlCdUntil', Sim.CD.TAVERN_BRAWL],
  ['_tavernChoreMoveCdUntil', Sim.CD.TAVERN_CHORE_MOVE],
  ['_tavernScanCdUntil', Sim.CD.TAVERN_SCAN],
  ['_tomatoCdUntil', Sim.CD.TOMATO]
]);

(() => {
  const maxCells = Sim.CONFIG.GRID_W * Sim.CONFIG.GRID_H;
  Sim._stampGrid = new Int32Array(maxCells);
  Sim._stampId = 1;
  Sim._qx = new Int16Array(maxCells);
  Sim._qy = new Int16Array(maxCells);
  Sim._fx = new Int16Array(maxCells);
  Sim._fy = new Int16Array(maxCells);
  Sim._st = new Int16Array(maxCells);
  Sim._nextStamp = () => {
    Sim._stampId = (Sim._stampId + 1) & 0x7fffffff;
    if (Sim._stampId === 0) {
      Sim._stampGrid.fill(0);
      Sim._stampId = 1;
    }
    return Sim._stampId;
  };
})();

const DIRS_4 = [[1,0],[-1,0],[0,1],[0,-1]];
const DIRS_8 = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];

function countEdibleFood(bag) {
  if (!bag) return 0;
  return (bag.berries || 0) + (bag.rations || 0) + (bag.grain || 0) + (bag.smokedMeat || 0) + (bag.smokedFish || 0);
}

function countWeightedEdibleFood(bag) {
  if (!bag) return 0;
  return (bag.berries || 0) + (bag.rations || 0) * 1.5 + (bag.grain || 0) * 1.6 + (bag.smokedMeat || 0) * 1.85 + (bag.smokedFish || 0) * 1.75;
}

function hasAnyOwnKey(obj) {
  if (!obj) return false;
  for (const k in obj) {
    if (obj[k] !== undefined) return true;
  }
  return false;
}

function firstNumericKey(obj) {
  if (!obj) return 0;
  for (const k in obj) {
    if (obj[k] !== undefined) {
      const n = Number(k);
      if (n > 0) return n;
    }
  }
  return 0;
}

Sim.NPCHelpers = { DIRS_4, DIRS_8, countEdibleFood, countWeightedEdibleFood, hasAnyOwnKey, firstNumericKey };

// v1.5.2: Central weather/warmth shelter hysteresis shared across survival, social, estate, and chore dispatch
Sim.shouldStaySheltered = function shouldStaySheltered(npc, world) {
  if (!npc || !world || npc.homeRoomId <= 0) return false;
  const dailyPhase = npc.getDailyPhase
    ? npc.getDailyPhase(world)
    : ((world.hour >= 22 || world.hour < 6) ? 'night' : (world.hour >= 18 ? 'dusk' : 'day'));
  const isColdBlooded = Boolean(npc.hasTrait && npc.hasTrait('cold_blooded'));
  const isFrostborn = Boolean(npc.hasTrait && npc.hasTrait('frostborn'));
  const coldSnapCut = isColdBlooded ? 6 : -2;
  const isFreezing = world.weather === 'Snow' || world.ambientTemp < coldSnapCut;
  if (npc._shelteringIndoors) {
    if (world.tickCount < (npc._shelterCommitUntil || 0)) return true;
    if (isFreezing && npc.warmth < 85 && !isFrostborn) return true;
  }
  if (world.weather === 'Rain' && (npc.hunger === undefined || npc.hunger >= 15) && world.tickCount < (npc._rainShelterUntil || 0)) {
    return true;
  }
  if (world.weather === 'Snow' && !isFrostborn && !(npc.calling === 'Watchman' && isFrostborn) && npc.warmth < 85) {
    return true;
  }
  if (world.ambientTemp < coldSnapCut && npc.warmth < (isColdBlooded ? 82 : 72)) {
    return true;
  }
  if (world.weather === 'Rain' && (npc.hunger === undefined || npc.hunger >= 15) && (dailyPhase !== 'day' || npc.warmth < 62)) {
    return true;
  }
  return false;
};

Sim.NPC = class NPC {
  constructor(id, name, x, y, opts = null) {
    this.id = id;
    this.name = name;
    this.x = x;
    this.y = y;
    this.rx = x;
    this.ry = y;
    // Flat visual presentation fields (strictly render-only, zero logic impact)
    this.renderX = x;
    this.renderY = y;
    this.facing = 0; // 0=down, 1=up, 2=right, 3=left
    this.walkPhase = 0;
    this.stillTime = 0.25; // seconds stationary at current tile (gates p2/p3/p4 work anims >= 0.16s)
    this.dirHoldTimer = 0; // seconds remaining in 90-deg facing-direction hysteresis (~0.15s)
    this._visPrevX = x;    // previous frame's logical x (for clean logical-step facing)
    this._visPrevY = y;    // previous frame's logical y
    this.alive = true;

    this.gen = (opts && opts.gen) ? opts.gen : 1;
    this.ageDays = (opts && typeof opts.ageDays === 'number')
      ? opts.ageDays
      : (14 + Math.random() * 22);
    const minLife = Sim.CONFIG.LIFESPAN_MIN || 80;
    const maxLife = Sim.CONFIG.LIFESPAN_MAX || 100;
    this.maxLifespan = minLife + Math.random() * (maxLife - minLife);
    this.parents = (opts && opts.parents) ? opts.parents : null;
    this.parentIds = (opts && opts.parentIds) ? opts.parentIds : null;
    this.partnerId = 0;
    this.latePartnerName = '';
    this.childIds = [];
    this.childrenCount = 0;
    this.reproCooldown = (opts && opts.ageDays === 0)
      ? 0
      : (420 + Math.floor(Math.random() * 560));

    this.hp = 100;
    this.lastDamageSource = '';
    this.hunger = 80 + Math.random() * 20;
    this.warmth = 85;
    this.energy = 80 + Math.random() * 20;

    this.dna = (opts && opts.dna) ? {
      sociability: opts.dna.sociability,
      caution: opts.dna.caution,
      industriousness: opts.dna.industriousness,
      empathy: typeof opts.dna.empathy === 'number' ? opts.dna.empathy : Math.random(),
      aggression: typeof opts.dna.aggression === 'number' ? opts.dna.aggression : Math.random()
    } : {
      sociability: Math.random(),
      caution: Math.random(),
      industriousness: Math.random(),
      empathy: Math.random(),
      aggression: Math.random()
    };

    this.trust = Object.create(null);
    this.tool = 'none';

    // v1.0.0 / v1.9.0a — 36-Trait Matrix, Mendelian Personality, Commonfolk Crowd Layer & Emergent Callings
    this._cd = new Int32Array(Sim.CD.COUNT);
    this._taskHystTag = '';
    this._taskCommitTag = '';
    this._taskCommitLabel = '';
    this._foodDeliveryTargetId = 0;
    this.isCommonfolk = Boolean(opts && opts.isCommonfolk);
    this.inLodging = false;
    this.lodgingEstateId = 0;
    this.lodgingFloor = '';
    this._remedyFetchItem = '';
    this._lodgingStayUntil = 0;
    this._bhUnreachUntil = 0;
    this._bhGatherMat = '';
    this._bhGatherTarget = 0;
    this._roamX = 0;
    this._roamY = 0;
    this._roamUntil = 0;
    this._roamCooldownUntil = 0;
    this._roamBushScanUntil = 0;
    this._roamPrevX = -1;
    this._roamPrevY = -1;
    this._leisureFireScanUntil = 0;
    this._homeUnreachUntil = 0;
    this._roamBestDist = 999;
    this._roamStallTicks = 0;
    this._roamRepicks = 0;
    this._huntTargetId = 0;
    this._smokeGameProg = 0;
    this._tanHideProg = 0;
    this._bloodlustSatedUntil = 0;
    this.huntsCompleted = 0;
    this._hunterPatrolTarget = null;
    this._fishShoalId = 0;
    this._fishCastTicks = 0;
    this._fishCastX = -1;
    this._fishCastY = -1;
    this.fishCaught = 0;
    this._smokeFishProg = 0;
    this.societyId = 0;
    this.societyType = '';
    this.societyRank = '';
    this.societyExposed = false;
    this._poisonBuyerId = 0;
    this._poisonMeetUntil = 0;
    this.fun = 65;
    this.whetstoneBoostUntil = 0;
    this.marketCurioCount = 0;
    this.coins = ((id * 7 + ((opts && opts.ageDays ? (opts.ageDays | 0) : 20))) % 9);
    this._marketDwellUntil = 0;
    this._marketTradeDone = false;
    this.inPillory = false;
    this.pilloryX = -1;
    this.pilloryY = -1;
    this.pilloryUntilTick = 0;
    this.pilloryReason = '';
    this.pilloryTomatoesHit = 0;
    this.pilloryCount = 0;
    this.civicDisqualifiedUntilDay = 0;
    this.pendingPillory = false;
    this.pendingPilloryReason = '';
    this.pendingPilloryUntilTick = 0;
    this.pendingPilloryTicks = 0;
    this.inArenaBoutId = 0;
    this._festiveMode = '';
    this._festiveKind = '';
    this._festiveTx = -1;
    this._festiveTy = -1;
    this.entPropId = 0;
    this.entMode = '';
    this.entTicksLeft = 0;
    this.entPhase = 0;
    this._entMinEndMs = 0;
    this._entMaxEndMs = 0;
    this._entRewardGranted = false;
    this._funPropTargetId = 0;
    this._funPropTargetKind = '';
    this._funPropWalkUntil = 0;
    this._lastFunPropKind = '';
    this._lastFunPropId = 0;
    this._lastFunPropTick = -9999;
    this._prevFunPropKind = '';
    this._entWaitTicks = 0;
    this._entDicePartnerId = 0;
    this._masonJobId = 0;
    this._masonJobUntil = 0;
    this._cfHaulDomain = '';
    this._cfHaulMat = '';
    this._cfHaulTargetX = -1;
    this._cfHaulTargetY = -1;
    this._cfHaulSiteKey = '';
    this._cfHaulUntil = 0;
    this._exileShelterCdUntil = 0;
    this._exileCampUntil = 0;
    this._exileCampCooldownUntil = 0;
    this._exileCampX = -1;
    this._exileCampY = -1;
    this.syndicateDebt = 0;
    this._intimidatedUntil = 0;
    this._intimidatedBySocietyId = 0;
    this.traits = [];
    this.traitSet = Object.create(null);
    let initTraits = [];
    if (opts && Array.isArray(opts.traits)) {
      initTraits = opts.traits;
    } else if (this.isCommonfolk) {
      if (Math.random() < 0.28) {
        initTraits = ['festive'];
      } else {
        const mildPool = Sim.CONFIG.COMMONFOLK_MILD_TRAITS || ['stoic', 'caretaker', 'peacemaker', 'fleet_footed', 'gossip'];
        if (Math.random() < 0.70) {
          initTraits = [mildPool[Math.floor(Math.random() * mildPool.length)]];
        }
      }
    } else {
      initTraits = Sim.rollInitialTraits ? Sim.rollInitialTraits(this.dna, null, null) : [];
    }
    for (let i = 0; i < initTraits.length; i++) {
      this.addTrait(initTraits[i], null, null);
    }

    this.maxHp = this.hasTrait('iron_hide') ? 140 : 100;
    this.hp = this.maxHp;
    this.bornTick = (opts && typeof opts.bornTick === 'number') ? opts.bornTick : 0;
    this.causeOfDeath = '';
    this.deathTick = -1;
    if (this.hasTrait('smokemaster') && this.memory) {
      this.memory.spoilAwareness = Math.max(this.memory.spoilAwareness || 0, 0.45);
    }

    this.calling = this.getStage() === 'Child' ? 'Youth' : ((opts && typeof opts.calling === 'string' && opts.calling) ? opts.calling : 'Villager');
    this.callingLocked = this.isCommonfolk;
    this._callingRetentionUntil = 0;
    this._callingEvalTimer = 8 + (id % 19);
    this.voteSessionId = 0;
    this.voteStage = 0;
    this.voteChoiceLabel = '';
    this._voteUrnTicks = 0;
    this._voteLobbiedBy = 0;
    this._voteLobbyNudge = 0;
    this._voteLobbyCandidateId = 0;
    this.facingX = 0;
    this.facingY = 1;
    this.isPresidingOnDais = false;
    this.darkUrge = this.hasTrait('bloodthirsty') ? (0.15 + Math.random() * 0.13) : 0;
    this.pyroUrge = this.hasTrait('pyromaniac') ? (0.48 + Math.random() * 0.32) : 0;
    this._lastGravetenderSublimeTick = -9999;
    this._lastGravetenderVocationTick = -9999;
    this.carryingCorpse = null;
    this.carryingCorpseId = 0;
    this._wantsMorgueWing = false;
    this._attendedFuneralName = '';
    this.sleuthLessons = 0;
    this.exposedDarkTraits = [];
    this.exposedDarkDay = 0;
    this._profileProgress = Object.create(null);
    this._profileTargetId = 0;
    this._profileLockUntil = 0;
    this._lastExposeDay = -99;
    this._watchedByWatchmanUntil = 0;
    this._graveTendCooldownUntil = 0;
    this.remandCaseId = 0;
    this._countedAsExile = false;
    this._extortedTargets = Object.create(null);
    this._arsonTarget = null;
    this.witnessedThefts = 0;
    this.caughtTheftTimer = 0;
    this._lastWitnessedTheftTick = -999;
    this.stunTimer = 0;
    this._lethalFightTargetId = 0;
    this.washedBloodTimer = 0;
    this.washedBloodCaseId = 0;
    this.washedBloodVictimId = 0;
    this.sootHandsTimer = 0;
    this.snuffedLampTimer = 0;
    this._killedByArson = false;
    this.vendettaTargetId = 0;
    this.anxiousTimer = 0;
    this.isNonLethalBrawl = false;
    this.patrolTarget = null;
    this._specialCd = 40 + (id % 35);
    this._winterStarvedFlag = false;
    this._winterColdFlag = false;
    this._traumaCombatDone = false;
    this._traumaFireDone = false;
    this._traumaHomeFireDone = false;
    this._brawlWins = 0;
    this._brawlsBroken = 0;
    this._traitCompatCdUntil = 0;
    this._crimeDeferUntil = 0;
    this._morgueSlabRetryUntil = 0;
    this._exileLogCd = 0;
    this._benchPropId = 0;
    this._benchX = -1;
    this._benchY = -1;
    this._benchUntil = 0;
    this._parkChatDoneTick = 0;
    this._comfortBuffDay = 0;
    this.homeX = (opts && opts.homeX !== undefined) ? opts.homeX : x;
    this.homeY = (opts && opts.homeY !== undefined) ? opts.homeY : y;
    this.houseX = (opts && opts.houseX !== undefined) ? opts.houseX : -1;
    this.houseY = (opts && opts.houseY !== undefined) ? opts.houseY : -1;
    this.homeRoomId = 0;
    this.homeProject = null;
    this._roadJob = null;
    // v2.8.2: Flat firefighting fields (Alchemist Quench Flasks & Watchman bucket fallback)
    this.hasQuenchFlask = 0;
    this.hasWaterBucket = 0;
    this._fireTargetX = -1;
    this._fireTargetY = -1;
    // v3.5.0: Special Guests, Undead, Death's Door & Pet Companion fields
    this.isSpecialGuest = Boolean(opts && opts.isSpecialGuest);
    this.specialGuestId = (opts && opts.specialGuestId) ? String(opts.specialGuestId) : '';
    this.incapacitatedUntil = 0;
    this.deathsDoorUntil = 0;
    this._deathsDoorSavedDay = -99;
    this.isUndead = Boolean(opts && opts.isUndead);
    this.petId = 0;
    this._petCrumbX = x;
    this._petCrumbY = y;
    this._darksoulReviveChance = 0.90;
    this._silentAssassinFirstUsed = false;
    this._uncaughtGravetenderMurders = 0;
    this._crateDisguise = false;
    this._crateAlertTicks = 0;
    this._moonwalkAnim = false;
    this._clinicFellowForId = 0;
    this._diagnosticBreakInEstId = 0;
    this._diagnosticBreakInUntil = 0;
    this._quizzleSmiteCdUntil = 0;
    this._gordieBoostUntil = 0;
    this.savedHomeShells = null;
    this._savedEstateSig = '';
    this.homePlanCooldown = 20 + Math.floor(Math.random() * 45);
    this.annexCooldown = 45 + Math.floor(Math.random() * 45);
    this.bedX = -1;
    this.bedY = -1;
    this.dynastyFounderId = (opts && opts.dynastyFounderId) || 0;
    this.dynastyHouseName = (opts && opts.dynastyHouseName) || '';
    this.clanId = (opts && opts.clanId) || 0;
    this.faction = (opts && opts.faction) || null;
    this._dutyBurnoutUntil = 0;
    this._harvestHaulLockedUntil = 0;
    this._gaolRationTargetId = 0;
    this.intoxication = 0;
    this._lastTavernDrinkTick = -9999;
    this._tavernVisitUntil = 0;
    this._tavernCooldownUntil = 0;
    this._tavernBrawlCount = 0;
    this._zoningOffenses = 0;
    // v2.8.4: Flat monomorphic criminal disqualification & LOOP_WARN hysteresis fields
    this.convictedCriminal = false;
    this._returnNearCampUntil = 0;
    this._shadowCooldownUntil = 0;
    this._quarryWeatherCdUntil = 0;
    this._mootSeatedSessionId = 0;
    this._mootSeatedX = -1;
    this._mootSeatedY = -1;
    this._blackmailDebtToId = 0;
    this.isTavernBrawl = false;
    this._tavernBrawlInstigator = false;
    this.namedAfterAncestor = '';
    this._prevWarmth = 85;
    this.bornTraits = [...this.traits];
    this.psyche = (opts && typeof opts.psyche === 'number') ? opts.psyche : 72;
    this.geniusRole = '';
    this.geniusBornCorrupt = null;
    this.eurekaDay = 0;
    this.eurekaBadgeTicks = 0;
    this.eurekaBadgeUntilMs = 0;
    this.childhoodNutritionScore = 0;
    this.mentorshipScore = 0;
    this.cultivatorLessons = 0;
    this.cultivatorHarvests = 0;
    this.blacksmithLessons = 0;
    this.smithyAffinity = 0;
    this.ingotsSmelted = 0;
    this.gearForged = 0;
    this.alchemistLessons = 0;
    this.alchemyAffinity = 0;
    this.remediesDistilled = 0;
    this._frostwardUntil = 0;
    this._alchemyCraftPool = null;
    this.poisonedTicks = 0;
    this.poisonerId = 0;
    this.poisonerName = '';
    this.poisonBrewedById = 0;
    this.poisonDoseTick = 0;
    this.poisonMotive = '';
    this._poisonDistressSaid = false;
    this.poisonVialBrewedById = 0;
    this.nightshadeResidueTimer = 0;
    this.nightshadeDosedVictimId = 0;
    this.nightshadeDosedTick = 0;
    this.toxinsBrewed = 0;
    this.poisonsSold = 0;
    this.sleuthCasesAnchored = 0;
    this.armor = 'none';
    this.toolSabotaged = false;
    this.armorSabotaged = false;
    this._sabotagedById = 0;
    this._guardingVipId = 0;
    this._guardShiftUntil = 0;
    this._cropComplaintAnimalId = 0;
    this._cropComplaintPlotX = -1;
    this._cropComplaintPlotY = -1;
    this._cropComplaintKind = '';
    this._cropComplaintHunterId = 0;
    this._cropComplaintUntil = 0;
    this._cropComplaintCdUntil = 0;
    this._priorityHuntAnimalId = 0;
    this._priorityHuntPlotX = -1;
    this._priorityHuntPlotY = -1;
    this._priorityHuntUntil = 0;
    this._priorityComplaintId = 0;
    this._priorityPatrolTicks = 0;
    this._entPerfMode = '';
    this._entPerfTick = -9999;
    this._entPerfX = -1;
    this._entPerfY = -1;
    this._entWatchTargetId = 0;
    this._entWatchUntil = 0;
    this._entWatchCdUntil = 0;
    this._forgeCraftPool = null;
    this.ledgerStudyProgress = 0;
    this._ledgerCraftPool = { role: '', stone: 0, wood: 0 };
    this._panickedCorpseIds = Object.create(null);
    this._ledgerCooldownUntil = 0;
    this.foodSicknessTimer = 0;
    this._mentallyExhaustedUntil = 0;
    this._charityCooldownUntil = 0;
    this._desperationRaidCooldownUntil = 0;
    this._corruptGiftCooldownUntil = 0;
    this._lastEvalEurekaDay = 0;
    this._lastExileAlertTick = -9999;
    this.turfFeuds = Object.create(null);
    this.exitTarget = null;
    this._shelteringIndoors = false;
    this._warmthRetreatLock = false;
    this._shelterCommitUntil = 0;
    this._warmCommitUntil = 0;
    this._outdoorCommitUntil = 0;
    this._indoorDwellUntil = 0;
    this._rainShelterUntil = 0;
    this._duskStrollUntil = 0;
    this._duskHearthCommitUntil = 0;
    this._dayBreakUntil = 0;
    this._dayBreakCooldownUntil = 0;
    this._paranoidCheckUntil = 0;
    this._paranoidNextCheckTick = 0;
    this._warmingTarget = null;
    this._shadowTargetId = 0;
    this._shadowUntil = 0;
    this._returnNearHomeUntil = 0;
    this.healTargetId = 0;
    this.healLockUntil = 0;
    this._errandDomain = '';
    this._errandUntil = 0;
    this._errandStruct = '';
    this._errandSpotX = -1;
    this._errandSpotY = -1;
    this.yieldTimer = 0;
    this.wasCondemned = false;
    this.formerCalling = '';
    this._myEstateIdCached = 0;
    this._hasFeudEstates = false;
    this._feudEst0 = 0;
    this._feudEst1 = 0;
    this._feudEst2 = 0;
    this._feudEst3 = 0;
    this.serialKillCount = 0;
    this._rackCooldownUntil = 0;
    this._tendCuringCooldownUntil = 0;
    this._craftingToolGoal = false;
    this._courtingUntil = 0;
    this._romanceReboundUntil = 0;
    this.bondStage = 0; // 0=unbonded, 1=courting, 2=betrothed, 3=sworn bond
    this.bondPartnerId = 0;
    this.bondStageStartTick = 0;
    this.bondStageSinceTick = 0;
    this.bondDevotion = 0;
    this.bondStrain = 0;
    this.bondHoneymoonUntilTick = 0;
    this._homewreckerCooldownUntil = 0;
    this._affairTargetId = 0;
    this._affairProgress = 0;
    this._affairLastTick = 0;
    this.journeyLock = null;
    this.burialTaskLock = null;
    this._justArrivedAction = '';
    this._activeIntentTag = '';
    this._arrivedIntentTag = '';
    this._actLockDomain = '';
    this._actLockUntil = 0;
    this._actLockX = -1;
    this._actLockY = -1;
    this._actLockTag = '';
    this._lastStepMode = 'toward';
    this._lastActionSeen = '';
    this.actionCooldowns = Object.create(null);
    this.intentCooldowns = Object.create(null);
    this.recentActions = [
      { action: '', tag: '', tx: -1, ty: -1, mode: 'toward', tick: -999 },
      { action: '', tag: '', tx: -1, ty: -1, mode: 'toward', tick: -999 },
      { action: '', tag: '', tx: -1, ty: -1, mode: 'toward', tick: -999 },
      { action: '', tag: '', tx: -1, ty: -1, mode: 'toward', tick: -999 }
    ];
    this._recentActCount = 0;

    this.hitFlash = 0;
    this.combatTargetId = 0;
    this.combatTimer = 0;
    this.fleeTarget = null;
    this._world = null;
    this._npcs = null;

    // Sentience, Mood, Grief, Episodic Journal & Cached Situational Awareness
    this.mood = 'Content';
    this.journal = [];
    if (opts && opts.parents) {
      this.journal.push(`[Day ${opts.birthDay || 1}] Born to ${opts.parents[0]} & ${opts.parents[1]}`);
    } else {
      this.journal.push('[Day 1] Awakened by the winding river');
    }
    this.griefTimer = 0;
    this.griefTargetName = '';
    this.pendingMemorial = null;
    this.prideTimer = 0;
    this.isolatedTicks = 0;
    this.crowdedTicks = 0;
    this.isSleeping = false;
    this.quietWalkTarget = null;
    this._graduatedFromLoft = false;
    this.lastWildfireDay = -10;
    this.lastSkirmishDay = -10;
    this.skirmishKnockdowns = 0;

    this.convoPartnerId = 0;
    this.convoFrames = 0;
    this.convoTone = 'social';
    this.convoCooldown = Math.floor(Math.random() * 90);

    // Forensics, Premeditated Murder, Suspicion & Salem Tribunal State
    this.bloodiedTimer = 0;
    this.bloodiedCaseId = 0;
    this.bloodiedVictimId = 0;
    this.lastSawBloodiedCaseId = 0;
    this.lastSawBloodiedVictimId = 0;
    this.murderCooldown = 250 + Math.floor(Math.random() * 310);
    this.investigatingTimer = 0;
    this.isExiled = false;
    this.isCondemned = false;
    this.condemnedTimer = 0;
    this.condemnedCase = null;
    // v1.1.9: Stone Gaol Custody, Rehabilitation & Off-Map Outlands Exile Incursions
    this.isImprisoned = false;
    this.jailedSinceTick = 0;
    this.arrestWantedUntil = 0;
    this.warmingUpIndoors = false;
    this._warmFailTicks = 0;
    this._guildOfficeNextTick = 0;
    this._guildOfficeShiftTicks = 0;
    this._eveningDestKind = '';
    this._eveningDestUntil = 0;
    this._matPickupKey = '';
    this._matPickupUntil = 0;
    this.detainedById = 0;
    this.escortPrisonerId = 0;
    this._escortTicks = 0;
    this._pendingJailDays = 0;
    this._pendingJailReason = '';
    this._pendingJailShort = false;
    this._pendingRemandCaseId = 0;
    this.jailTicksRemaining = 0;
    this.jailTotalTicks = 0;
    this.jailRehabBonus = 0;
    this.jailStarvedTicks = 0;
    this.jailLastFedDay = 0;
    this.jailReason = '';
    this.confiscatedTool = 'none';
    this._canTraverseCellDoor = false;
    this._lastCounseledTick = -9999;
    this.isOffMap = false;
    this._inOutlands = false;
    this.fleeingToOutlands = false;
    this._banishGraceUntil = 0;
    this._lastValleyEdgeX = x;
    this._lastValleyEdgeY = y;
    this.exileMission = null;
    this._exileStallX = -1;
    this._exileStallY = -1;
    this._exileStallTicks = 0;
    this._fishTrapWx = -1;
    this._fishTrapWy = -1;
    this._fishTrapLx = -1;
    this._fishTrapLy = -1;
    this._exileShelterUntil = 0;
    this._huntingExileId = 0;
    this._huntingExileUntil = 0;
    // v1.2.1: Village Council Lobbying, Repeat-Killer Tracking & Outlands Raid Pacing
    this.priorMurderConvictions = 0;
    this._lobbyTargetId = 0;
    this._lobbyUntil = 0;
    this._lobbyIssue = null;
    this._lobbyCooldownUntil = 0;
    this._reproWalkUntil = 0;
    this._raidGraceUntil = 0;
    this._nextRaidAllowedDay = 0;
    this.suspicion = Object.create(null);    // caseId -> { [suspectId]: float 0..1 }
    this.myMurderCases = Object.create(null); // first-person memory of own crimes
    this.accusedCases = Object.create(null);
    this.lastSawBloodiedId = 0;
    this.lastSawBloodiedTick = -9999;
    this.lastAutumnWarnYear = 0;
    this._warmingUp = false;
    this.warmingUpIndoors = false;
    this._eveningDestKind = '';
    this._eveningDestUntil = 0;
    this._theftTrialCooldownUntil = 0;
    this._matPickupKey = '';
    this._matPickupNeed = 0;
    this._matPickupX = -1;
    this._matPickupY = -1;
    this._matPickupUntil = 0;

    this._sitTimer = Math.floor(Math.random() * 15);
    this.situation = {
      campFoodPerPerson: 0,
      campRawBerries: 0,
      campRations: 0,
      hearthsFueled: false,
      hasHome: false,
      nearbyPeers: 0,
      dangerNearby: false
    };

    this.memory = (opts && opts.memory) ? {
      fireFear: opts.memory.fireFear || 0,
      coldFear: opts.memory.coldFear || 0,
      rotAwareness: opts.memory.rotAwareness || 0,
      spoilAwareness: opts.memory.spoilAwareness || 0,
      lessonsShared: 0
    } : {
      fireFear: 0,
      coldFear: 0,
      rotAwareness: 0,
      spoilAwareness: 0,
      lessonsShared: 0
    };

    if (this.hasTrait('smokemaster')) {
      this.memory.spoilAwareness = Math.max(this.memory.spoilAwareness, 0.45);
    }
    this.lastStage = this.getStage();

    this.milestones = {
      firebreak: false,
      masonry: false,
      bridge: false,
      crate: false,
      dryingRack: false,
      granary: false,
      home: false,
      hearth: false
    };

    const hue = Math.floor(this.dna.sociability * 210 + 18);
    const sat = Math.floor(28 + this.dna.empathy * 18);
    const lit = Math.floor(39 + this.dna.industriousness * 10);
    if (opts && typeof opts.color === 'string' && opts.color) {
      this.color = opts.color;
    } else if (this.isCommonfolk) {
      const cfPal = Sim.CONFIG.COMMONFOLK_PALETTE || ['#6b6357', '#746c5c', '#5e6658', '#6e5c4f'];
      this.color = cfPal[id % cfPal.length];
    } else {
      this.color = `hsl(${hue}, ${sat}%, ${lit}%)`;
    }
    this.isFemale = (opts && opts.isFemale !== undefined)
      ? (opts.isFemale ? 1 : 0)
      : ((Sim.Appearances && Sim.Appearances.getGenderForName) ? (Sim.Appearances.getGenderForName(name) === 'F' ? 1 : 0) : 0);
    this.lookBits = (opts && typeof opts.lookBits === 'number')
      ? (Sim.Appearances && Sim.Appearances.sanitizeLookBitsForGender ? Sim.Appearances.sanitizeLookBitsForGender(opts.lookBits, this.isFemale) : (opts.lookBits >>> 0))
      : (Sim.Appearances ? Sim.Appearances.rollLookBits(name, Math.random, this.isFemale) : 0);
    this.battleScars = (opts && typeof opts.battleScars === 'number')
      ? Math.max(0, Math.min(3, opts.battleScars | 0))
      : 0;
    this.inventory = { berries: 1, rations: 0, wood: 0, stone: 0, grain: 0, smokedMeat: 0, curedLeather: 0, rawMeat: 0, rawHide: 0, rawFish: 0, smokedFish: 0, ore: 0, ingot: 0, hardwood: 0, ashlar: 0, herbs: 0, poultice: 0, frostTonic: 0, calmingDraught: 0, nightshade: 0, poisonVial: 0 };
    this.pocketSpoilTimer = 0;

    this.action = 'Wandering';
    this.moveCooldown = 0;

    // Anti-stuck pathing watchdog, ping-pong detector & temporary unreachable-target blacklist
    this._prevX = x;
    this._prevY = y;
    this._prev2X = -1;
    this._prev2Y = -1;
    this._oscCount = 0;
    this.avoidTileX = -1;
    this.avoidTileY = -1;
    this.avoidUntilTick = 0;
    this._lastAleDrinkTick = 0;
    this._pendingFireX = -1;
    this._pendingFireY = -1;
    this._pendingFireKind = 0;
    this.stuckTicks = 0;
    this.unreachableTarget = { x: -1, y: -1, expireTick: 0 };
    this._targetX = -1;
    this._targetY = -1;
    this._didStationaryWork = false;

    this.bridgeTarget = null;
    this.bridgeScanCooldown = 15 + Math.floor(Math.random() * 25);

    this.bubble = null;
    this.thoughtCooldown = Math.floor(Math.random() * 35);
  }

  hasTrait(id) {
    return Boolean(this.traitSet && this.traitSet[id]);
  }

  setCd(slot, untilTick) {
    this._cd[slot] = untilTick | 0;
  }

  extendCd(slot, untilTick) {
    const u = untilTick | 0;
    if (u > this._cd[slot]) this._cd[slot] = u;
  }

  onCd(slot, nowTick) {
    return (nowTick | 0) < this._cd[slot];
  }

  isBondedOrCourting(otherOrId) {
    const oid = (typeof otherOrId === 'number') ? otherOrId : (otherOrId ? otherOrId.id : 0);
    if (!oid || oid <= 0) return false;
    return this.partnerId === oid || (this.bondStage >= 1 && this.bondPartnerId === oid);
  }

  get inOutlands() {
    return Boolean(this.isOffMap || this._inOutlands);
  }

  set inOutlands(val) {
    const flag = Boolean(val);
    this._inOutlands = flag;
    this.isOffMap = flag;
  }

  isOffMapOrOut(world = null) {
    const w = world || this._world;
    if (!this.alive || this.isOffMap || this._inOutlands || this.inLodging) return true;
    if (this.x < 0 || this.y < 0) return true;
    if (w && (this.x >= w.w || this.y >= w.h)) return true;
    return false;
  }

  hasDarkTrait() {
    for (let i = 0; i < this.traits.length; i++) {
      const def = Sim.TRAITS && Sim.TRAITS[this.traits[i]];
      if (def && def.category === 'dark') return true;
    }
    return false;
  }

  addTrait(id, world = null, journalMsg = null) {
    if (!id || !Sim.TRAITS || !Sim.TRAITS[id]) return false;
    if (this.traitSet[id]) return false;
    const maxTraits = (Sim.MAX_TRAITS && Sim.MAX_TRAITS > 0) ? Sim.MAX_TRAITS : 4;
    if (this.traits.length >= maxTraits) return false;
    if (Sim.areTraitsCompatible && !Sim.areTraitsCompatible(this.traits, id)) return false;

    this.traits.push(id);
    this.traitSet[id] = 1;

    if (id === 'iron_hide') {
      this.maxHp = 140;
      this.hp = Math.min(140, this.hp + 40);
    } else if (id === 'bloodthirsty' && this.darkUrge <= 0) {
      this.darkUrge = 0.24 + Math.random() * 0.16;
    } else if (id === 'pyromaniac' && (!this.pyroUrge || this.pyroUrge <= 0)) {
      this.pyroUrge = 0.50 + Math.random() * 0.30;
    } else if (id === 'smokemaster' && this.memory) {
      this.memory.spoilAwareness = Math.max(this.memory.spoilAwareness, 0.45);
    } else if (id === 'pacifist') {
      this.tool = 'none';
      this.combatTargetId = 0;
    } else if (id === 'turf_builder' && world && Sim.Meta) {
      Sim.Meta.discoverTrait('turf_builder', { world });
    } else if (id === 'salvager' && world && Sim.Meta) {
      Sim.Meta.discoverTrait('salvager', { world });
    }

    if (journalMsg) {
      this.addJournal(world, journalMsg);
    }
    return true;
  }

  removeTrait(id) {
    if (!id || !this.traitSet || !this.traitSet[id]) return false;
    delete this.traitSet[id];
    for (let i = this.traits.length - 1; i >= 0; i--) {
      if (this.traits[i] === id) {
        this.traits.splice(i, 1);
      }
    }
    if (id === 'bloodthirsty') {
      this.darkUrge = 0;
    } else if (id === 'pyromaniac') {
      this.pyroUrge = 0;
      this._arsonTarget = null;
    } else if (id === 'vengeful') {
      this.vendettaTargetId = 0;
    }
    return true;
  }

  addBattleScar(cap = 3) {
    const cur = this.battleScars | 0;
    if (cur >= cap) return false;
    this.battleScars = cur + 1;
    return true;
  }

  awakenTraumaTrait(id, world, journalMsg, meta = null) {
    const def = Sim.TRAITS && Sim.TRAITS[id];
    if (!def) return false;
    if ((id === 'stoic' || id === 'paranoid') && /attack|skirmish|combat|brawl|wound/i.test(String(journalMsg || ''))) {
      this.addBattleScar(3);
    }
    // v1.3.0 + v1.3.1 Rational Composure: clean-traited Geniuses never awaken reactive dark traits mid-life (sublimate vengeful -> stoic)!
    if (this.geniusRole && !this.isBornCorruptGenius() && def.category === 'dark') {
      if (id === 'vengeful' && !this.hasTrait('stoic')) {
        this.addTrait('stoic', world, null);
      }
      return false;
    }
    if (this.addTrait(id, world, journalMsg || `Trauma awakened [${def.name}]`)) {
      if (Sim.Meta) Sim.Meta.discoverTrait(id, { world });
      this.say(`Something inside me changed... [${def.name}]`, def.category === 'dark' ? 'danger' : 'eureka', true, `Awakened trauma trait: ${def.name}`);
      if (world && typeof world.log === 'function') {
        world.log(
          `TRAUMA AWAKENED! ${this.name} developed [${def.name}] — ${journalMsg || def.desc}`,
          'drama',
          { pos: [this.x, this.y], npcId: this.id }
        );
      }
      if (Sim.Logger) {
        Sim.Logger.record('TRAIT_AWAKEN', `${this.name} (${this.calling}) awakened [${def.name}]: ${journalMsg || def.desc}`, {
          npc: this.name,
          npcId: this.id,
          calling: this.calling,
          trait: id,
          trigger: journalMsg || def.desc,
          ...(meta || {}),
          allTraits: [...this.traits]
        }, world || this._world);
      }
      this._callingEvalTimer = 5;
      return true;
    }
    return false;
  }

  setVendetta(targetId) {
    if (!targetId || targetId === this.id || this.hasTrait('pacifist')) return;
    this.vendettaTargetId = targetId;
    this.trust[targetId] = -1.0;
  }

  refreshCalling(world, npcs, announce = false) {
    const stage = this.getStage();
    if (stage === 'Child') {
      this.calling = 'Youth';
      this.callingLocked = false;
      return;
    }
    if (this.isImprisoned || this.isCommonfolk) return;
    if (this.isCondemned || this.isExiled || this.wasCondemned) {
      const prevCalling = this.calling;
      this.calling = 'Drifter';
      this.callingLocked = true;
      if (prevCalling === 'Gravetender') {
        this.dropCarriedCorpse(world);
        if (world && world.releaseUndertakerClaims) world.releaseUndertakerClaims(this.id, npcs);
      }
      if (world && world.onSectorManagerLost) world.onSectorManagerLost(this.id, npcs, world.log);
      return;
    }
    if (world && world.tickCount < (this._callingRetentionUntil || 0)) {
      return;
    }
    // v1.0.5: Once an Adult chooses their Calling at Coming-of-Age or Day-1 init, lock it permanently!
    if (this.callingLocked && this.calling && this.calling !== 'Youth') {
      return;
    }
    if (!Sim.evaluateCalling) return;
    const prev = this.calling;
    const next = Sim.evaluateCalling(this, world, npcs);
    this.calling = next;
    this.callingLocked = true;
    if (prev === 'Gravetender' && next !== 'Gravetender') {
      this.dropCarriedCorpse(world);
      if (world && world.releaseUndertakerClaims) world.releaseUndertakerClaims(this.id, npcs);
    }
    if (prev !== next && world && world.onSectorManagerLost) {
      world.onSectorManagerLost(this.id, npcs, world.log);
    }
    if (announce && next !== prev && prev !== 'Youth') {
      this.addJournal(world, `Took up the calling of ${next}`);
      if (Sim.Meta && Sim.Meta.discoverCalling && next) Sim.Meta.discoverCalling(next, { world });
    } else if (announce && prev === 'Youth') {
      this.addJournal(world, `Chose the calling of ${next}`);
      if (Sim.Meta && Sim.Meta.discoverCalling && next) Sim.Meta.discoverCalling(next, { world });
      if (next === 'Watchman' && world && world.stats && (world.stats.murders || 0) > (world.stats.tribunals || 0)) {
        this.say('Too much blood has spilled unpunished—I will stand guard!', 'eureka', true, 'Took up the fallen Guard\'s mantle!');
        if (typeof world.log === 'function') {
          world.log(`${this.name} came of age and took up the fallen Guard's mantle amid unsolved murders!`, 'life', { pos: [this.x, this.y], npcId: this.id });
        }
      }
    }
  }

  getHomeWorkshopMult(world, sx = -1, sy = -1) {
    if (!world || !world.getEstateWorkshopBonus) return 1.0;
    const myEst = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    if (myEst <= 0) return 1.0;
    if (sx >= 0 && sy >= 0 && world.inBounds && world.inBounds(sx, sy)) {
      const t = world.grid[sy][sx];
      if (t && t.isIndoors && t.roomId > 0 && this.isInMyEstate && this.isInMyEstate(world, t.roomId)) {
        return world.getEstateWorkshopBonus(myEst, t.roomId);
      }
      const stEst = world.structureEstateGrid ? world.structureEstateGrid[sy * world.w + sx] : 0;
      const lotEst = world.lotEstateGrid ? world.lotEstateGrid[sy * world.w + sx] : 0;
      if (stEst === myEst || lotEst === myEst) {
        return world.getEstateWorkshopBonus(myEst, 0);
      }
    }
    return 1.0;
  }

  getRoleLabel() {
    if (this.isImprisoned) return 'Prisoner';
    if (this.isCondemned) return 'Condemned';
    if (this.isOffMap) return 'Outcast (Outlands)';
    if (this.isExiled) return 'Outcast';
    if (this.geniusRole) return `\u2726 ${this.geniusRole}`;
    if (this.getStage() === 'Child') return 'Youth';
    return (Sim.getCallingDisplayName ? Sim.getCallingDisplayName(this.calling || 'Villager') : (this.calling || 'Villager'));
  }

  isLawKeeper(world = null) {
    const w = world || this._world;
    return Boolean(this.calling === 'Watchman' || (w && w.getCouncilTitle && w.getCouncilTitle(this.id) === 'Warden'));
  }

  hasActiveWatchPriority(world = null) {
    const w = world || this._world;
    if (!w) return false;
    if ((this.investigatingTimer || 0) > 0 || (this.escortPrisonerId || 0) > 0 || (this._huntingExileId || 0) > 0) {
      return true;
    }
    if (this.patrolTarget) {
      if (this.patrolTarget.dispatchKind === 'crime_scene') return true;
      if (this.patrolTarget.dispatchTargetId > 0 && (w.watchDispatchUntil || 0) > (w.tickCount || 0)) return true;
    }
    return false;
  }

  hasDarkCatalystTrait() {
    return Boolean(
      this.hasTrait('bloodthirsty') || this.hasTrait('cold_blooded') ||
      this.hasTrait('vengeful') || this.hasTrait('pyromaniac')
    );
  }

  isDutyHardenedNonSnapper(world = null) {
    return Boolean(this.isLawKeeper(world) && !this.hasDarkCatalystTrait());
  }

  adjustPsyche(delta, context = 'general') {
    if (!delta) return;
    let d = delta;
    // v3.5.0: Special Guest psyche immunities (Geoff Mahdur corpse; Nicole Bellis violence/corpse)
    if (d < 0 && this.isSpecialGuest) {
      if (this.specialGuestId === 'geoff_mahdur' && context === 'corpse') return;
      if (this.specialGuestId === 'nicole_bellis' && (context === 'combat' || context === 'violence' || context === 'corpse')) return;
    }
    if (d < 0) {
      if (this.calling === 'Gravetender' && (context === 'corpse' || context === 'duty' || context === 'minor_duty')) {
        return; // 100% corpse-trauma immunity for Gravetenders
      }
      if (this.hasTrait('stoic')) d *= 0.60;
      else if (this.hasTrait('doomsayer') || this.hasTrait('paranoid')) d *= 1.18;
      if (this.isLawKeeper()) {
        if (context === 'minor_duty') return;
        if (context === 'duty' || context === 'corpse') d *= 0.25;
      }
    } else if (d > 0 && context === 'hearth_rest' && this.isLawKeeper()) {
      d *= 1.50;
    }
    this.psyche = Math.max(0, Math.min(100, (this.psyche !== undefined ? this.psyche : 80) + d));
  }

  hasActivePersonalVendettaOrFeud(world, npcs) {
    if (!world || !npcs) return false;
    if (this.vendettaTargetId > 0) {
      const vt = npcs[this.vendettaTargetId - 1];
      if (vt && vt.alive && !vt.isOffMapOrOut(world)) return true;
    }
    if (this.turfFeuds) {
      for (const idStr in this.turfFeuds) {
        if ((world.day - this.turfFeuds[idStr]) >= 14) continue;
        const rival = npcs[Number(idStr) - 1];
        if (rival && rival.alive && !rival.isOffMapOrOut(world)) return true;
      }
    }
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.getStage() === 'Child') continue;
      if (this.getTrust(o.id) <= -0.50) return true;
    }
    return false;
  }

  applyGravetenderSublimation(world = null, kind = 'burial') {
    if (this.calling !== 'Gravetender') return false;
    const nowTick = world ? world.tickCount : 0;
    if (kind === 'burial' || kind === 'autopsy') {
      if (this.darkUrge > 0) {
        this.darkUrge = Math.max(0, this.darkUrge - 0.55);
      }
      this.adjustPsyche(14);
      this._lastGravetenderSublimeTick = nowTick;
      this._lastGravetenderVocationTick = nowTick;
    } else if (kind === 'vigil' || kind === 'prep') {
      const stableAndPeaceful = (this.psyche !== undefined ? this.psyche : 80) >= 45 &&
        this.hunger >= 35 &&
        !this.hasActivePersonalVendettaOrFeud(world, world && world._npcsRef);
      if (stableAndPeaceful && this.darkUrge > 0) {
        const drain = kind === 'vigil' ? 0.22 : 0.16;
        this.darkUrge = Math.max(0, this.darkUrge - drain);
      }
      this.adjustPsyche(kind === 'vigil' ? 6 : 4);
      this._lastGravetenderVocationTick = nowTick;
      this._lastGravetenderSublimeTick = nowTick;
    }
    return true;
  }

  adjustFun(delta) {
    const cur = (typeof this.fun === 'number' && !isNaN(this.fun)) ? this.fun : 65;
    this.fun = Math.max(0, Math.min(100, cur + delta));
    return this.fun;
  }

  recordFunPropUse(kind, propId, tickCount) {
    if (this._lastFunPropKind && this._lastFunPropKind !== kind) {
      this._prevFunPropKind = this._lastFunPropKind;
    }
    this._lastFunPropKind = kind || '';
    this._lastFunPropId = propId || 0;
    this._lastFunPropTick = tickCount || 0;
  }

  isBloodlustSated(world = null) {
    const w = world || this._world;
    return Boolean(w && w.tickCount < (this._bloodlustSatedUntil || 0));
  }

  hasActiveRemedyFetch(world = null) {
    const w = world || this._world;
    return Boolean(w && this._actLockDomain === 'remedy_fetch' && w.tickCount < (this._actLockUntil || 0));
  }

  isExemptForActiveMootSession(world, roomId = 0) {
    if (!world || !world.mootHall || !this.alive || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
    if (this.getStage && this.getStage() === 'Child') return false;
    if (roomId > 0 && roomId !== world.mootHall.roomId) return false;
    const sess = world.activeVoteSession;
    if (sess && !sess.tallied && (sess.isMootHall || sess.inMootHall || (sess.roomId > 0 && sess.roomId === world.mootHall.roomId))) {
      if (!this.isCondemned && (
        !sess.eligibleIds || sess.eligibleIds.length === 0 ||
        sess.eligibleIds.indexOf(this.id) !== -1 ||
        this.voteSessionId === sess.id ||
        this.isPresidingOnDais ||
        (world.council && (world.council.reeveId === this.id || world.council.wardenId === this.id || world.council.stewardId === this.id))
      )) {
        return true;
      }
    }
    const h = world.activeTribunalHearing;
    if (h && (h.inMootHall || h.roomId === world.mootHall.roomId)) {
      if (this.id === h.accusedId || this.id === h.officerId || this.id === h.leadAccuserId ||
          this.id === h.reeveId || this.id === h.wardenId || this.id === h.stewardId || this.isPresidingOnDais) {
        return true;
      }
    }
    return false;
  }

  isRoomBloodiedForMe(world, roomId) {
    if (!world || !roomId || roomId <= 0) return false;
    if (this.hasTrait('bloodthirsty') || this.hasTrait('cold_blooded') || this.calling === 'Gravetender') return false;
    if (this._activeIntentTag === 'scrub_blood' || this._activeIntentTag === 'investigate_crime' || this.investigatingTimer > 0) return false;
    if (this.isExemptForActiveMootSession && this.isExemptForActiveMootSession(world, roomId)) return false;
    const cs = world.getBloodiedCorpseInRoom ? world.getBloodiedCorpseInRoom(roomId) : null;
    if (!cs) return false;
    if (this.myMurderCases && this.myMurderCases[cs.id]) return false;
    if (this.pendingMemorial && this.pendingMemorial.name === cs.victimName) return false;
    return true;
  }

  isHomeRoomBloodiedForMe(world) {
    if (!world || !this.homeRoomId || this.homeRoomId <= 0) return false;
    return this.isRoomBloodiedForMe(world, this.homeRoomId);
  }

  setCarryingCorpse(corpseObj, world = null) {
    if (corpseObj) {
      if (!(corpseObj.carriedSinceTick > 0)) {
        const w = world || this._world;
        corpseObj.carriedSinceTick = (w && w.tickCount > 0) ? w.tickCount : 0;
      }
      corpseObj._totalBurialFails = corpseObj._totalBurialFails || 0;
      corpseObj._warmRetreatCount = corpseObj._warmRetreatCount || 0;
    }
    this.carryingCorpse = corpseObj || null;
    this.carryingCorpseId = corpseObj ? (corpseObj.victimId || corpseObj.caseId || 1) : 0;
  }

  dropCarriedCorpse(world = null) {
    const cc = this.carryingCorpse;
    if (!cc && !this.carryingCorpseId) return false;
    this.carryingCorpse = null;
    this.carryingCorpseId = 0;
    if (this.clearBurialTaskLock) this.clearBurialTaskLock('corpse');
    else this.burialTaskLock = null;
    const w = world || this._world;
    if (!w || !cc) return true;
    const cs = (cc.caseId > 0 && w.getCorpseRecordByCaseId)
      ? w.getCorpseRecordByCaseId(cc.caseId)
      : (w.getCorpseRecordByName ? w.getCorpseRecordByName(cc.victimName) : null);
    if (cs && cs.custodyStage !== 'buried') {
      const rawX = (this.x >= 0 && w.inBounds(this.x, this.y)) ? this.x : cs.x;
      const rawY = (this.y >= 0 && w.inBounds(this.x, this.y)) ? this.y : cs.y;
      const safePos = w.findNearestPassableCorpseTile ? w.findNearestPassableCorpseTile(rawX, rawY) : { x: rawX, y: rawY };
      const dx = safePos.x;
      const dy = safePos.y;
      if (w.inBounds(cs.x, cs.y) && w.grid[cs.y][cs.x].crimeScene === cs && (cs.x !== dx || cs.y !== dy)) {
        w.grid[cs.y][cs.x].crimeScene = null;
      }
      cs.x = dx;
      cs.y = dy;
      cs.carrierId = 0;
      cs.bodyRemoved = false;
      cs.custodyStage = cc.mode === 'to_burial' ? 'released_for_burial' : 'awaiting_pickup';
      if (w.inBounds(dx, dy)) {
        w.grid[dy][dx].crimeScene = cs;
      }
      const lc = cs.id > 0 && w.getCaseById ? w.getCaseById(cs.id) : null;
      if (lc) {
        lc.custodyStage = cs.custodyStage;
        lc.x = dx;
        lc.y = dy;
      }
      if (cs.claimedByGravetenderId === this.id) cs.claimedByGravetenderId = 0;
    }
    if (w && w.crimeScenes) {
      for (let i = 0; i < w.crimeScenes.length; i++) {
        const rec = w.crimeScenes[i];
        if (rec && rec.claimedByGravetenderId === this.id && !rec.bodyRemoved && rec.custodyStage !== 'buried') {
          rec.claimedByGravetenderId = 0;
        }
      }
    }
    return true;
  }

  hasRedDarkTrait() {
    for (let i = 0; i < this.traits.length; i++) {
      const def = Sim.TRAITS && Sim.TRAITS[this.traits[i]];
      if (def && def.category === 'dark') return true;
    }
    return false;
  }

  isCleanTraited() {
    return !this.hasRedDarkTrait() && !this.hasTrait('cold_blooded');
  }

  hasBornCorruptTrait() {
    if (!this.bornTraits) return false;
    for (let i = 0; i < this.bornTraits.length; i++) {
      const t = this.bornTraits[i];
      if (t === 'covetous' || t === 'cold_blooded' || t === 'hoarder') return true;
      const def = Sim.TRAITS && Sim.TRAITS[t];
      if (def && def.category === 'dark') return true;
    }
    return false;
  }

  isBornCorruptGenius() {
    if (!this.geniusRole) return false;
    if (typeof this.geniusBornCorrupt === 'boolean') return this.geniusBornCorrupt;
    return this.hasBornCorruptTrait();
  }

  isFoodCoveredBySpecialists(world, npcs = null) {
    if (!world || !world.getSpecialistCoverage) return false;
    const cov = world.getSpecialistCoverage(npcs || this._npcs || world.npcs);
    if (cov.freeProvisioners < 1 && cov.freeNonMonopolyCultivators < 1) return false;
    const st = world.stats;
    if (!st) return false;
    const edible = (st.storedBerries || 0) + (st.storedRations || 0) + (st.storedGrain || 0) + (st.storedSmokedMeat || 0);
    const minPerCap = (world.season === 'Autumn' || world.season === 'Winter') ? 10.0 : 8.0;
    return (edible / Math.max(1, cov.livingNonExiled)) >= minPerCap;
  }

  isWoodCoveredBySpecialists(world, npcs = null) {
    if (!world || !world.getSpecialistCoverage) return false;
    const cov = world.getSpecialistCoverage(npcs || this._npcs || world.npcs);
    if (cov.freeGroveTenders < 1) return false;
    return ((world.stats && world.stats.storedWood) || 0) >= 6;
  }

  stepWorkplaceAnchor(world, targetX, targetY, moveLabel, dwellLabel, dwellTicks = 50, needAdj = true) {
    if (!world || !world.inBounds(targetX, targetY)) return false;
    const tgtTile = world.grid[targetY][targetX];
    if (tgtTile && tgtTile.isIndoors && tgtTile.roomId > 0 &&
        this.isRoomBloodiedForMe && this.isRoomBloodiedForMe(world, tgtTile.roomId)) {
      this._workPostUntil = 0;
      return false;
    }
    if (world.tickCount < (this._workPostUntil || 0) &&
        Math.abs(this.x - (this._workPostX || -99)) + Math.abs(this.y - (this._workPostY || -99)) <= 2) {
      const wpX = this._workPostX;
      const wpY = this._workPostY;
      const wpTile = (wpX >= 0 && wpY >= 0 && world.inBounds(wpX, wpY)) ? world.grid[wpY][wpX] : null;
      const curTile = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
      if ((wpTile && wpTile.isIndoors && wpTile.roomId > 0 && this.isRoomBloodiedForMe && this.isRoomBloodiedForMe(world, wpTile.roomId)) ||
          (curTile && curTile.isIndoors && curTile.roomId > 0 && this.isRoomBloodiedForMe && this.isRoomBloodiedForMe(world, curTile.roomId))) {
        this._workPostUntil = 0;
        return false;
      }
      this.action = this._workPostLabel || dwellLabel;
      this._didStationaryWork = true;
      this.moveCooldown = 7;
      return true;
    }
    const d = Math.abs(targetX - this.x) + Math.abs(targetY - this.y);
    if (d <= (needAdj ? 2 : 1)) {
      this._workPostX = targetX;
      this._workPostY = targetY;
      this._workPostUntil = world.tickCount + dwellTicks;
      this._workPostLabel = dwellLabel;
      this.action = dwellLabel;
      this._didStationaryWork = true;
      this.moveCooldown = 7;
      return true;
    }
    const moved = needAdj ? this.moveAdjacentTo(world, targetX, targetY) : this.moveToward(world, targetX, targetY);
    if (moved) {
      this.action = moveLabel;
      return true;
    }
    return false;
  }

  shouldDeferLedgerFallbackIn3g(world, npcs) {
    if (!world) return false;
    // v2.5.3: Let active home construction / doorway installation complete before Forge/Specialist Ledger checks!
    if (this.homeProject) return true;
    if (this.getActiveTaskCommit && this.getActiveTaskCommit(world) === 'hang_doorway') return true;
    // Dusk or Night window: let Geniuses reach evening Tavern, courtship, reproduction & dark opportunities first
    if (world.hour >= 17.5 || world.hour < 6.0) return true;
    // Missing weapon/tool in clear weather: allow reaching Step 4c tryCraftTool
    if (!this.tool && !(this.shouldStaySheltered && this.shouldStaySheltered(world))) return true;
    // Corrupt / dark / homewrecker Genius opportunity windows
    if (this.isBornCorruptGenius() || this.hasRedDarkTrait() || this.hasTrait('homewrecker')) {
      if ((this.darkUrge || 0) >= 0.65 || (this.pyroUrge || 0) >= 0.65) return true;
      if ((this.vendettaTargetId || 0) > 0 || hasAnyOwnKey(this.turfFeuds)) return true;
      if (this.hasTrait('homewrecker') && this.isMarriageEligible() && this.reproCooldown <= 0) return true;
      if (this._specialCd <= 0 && (this.isBornCorruptGenius() || this.hasTrait('covetous') || this.hasTrait('poacher') || this.hasTrait('pyromaniac'))) {
        return true;
      }
    }
    return false;
  }

  isFrayingSnapRisk(worldOrNpcs = null, maybeNpcs = null) {
    if (!this.alive || this.isOffMap || this.isImprisoned || this.getStage() === 'Child') return false;
    if (this.geniusRole && !this.isBornCorruptGenius()) return false;
    const wRef = !Array.isArray(worldOrNpcs) && worldOrNpcs && worldOrNpcs.grid ? worldOrNpcs : this._world;
    if (this.isDutyHardenedNonSnapper(wRef)) return false;
    if ((this.psyche !== undefined ? this.psyche : 80) >= 25) return false;
    const roster = Array.isArray(worldOrNpcs)
      ? worldOrNpcs
      : (Array.isArray(maybeNpcs)
        ? maybeNpcs
        : ((worldOrNpcs && (worldOrNpcs.npcs || worldOrNpcs._npcsRef)) || this._npcs || []));
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || o === this || !o.alive || o.isOffMap) continue;
      if (this.getTrust(o.id) < -0.75) return true;
    }
    return false;
  }

  awakenGenius(discipline, world, npcs = null, reason = '', log = null) {
    if (!discipline || this.geniusRole || !this.alive) return false;
    const bornCorrupt = this.hasBornCorruptTrait();

    // v1.3.1 Close clean-Genius [vengeful] leak: sublimate reactive [vengeful] -> [stoic] on non-born-corrupt Geniuses
    if (!bornCorrupt && this.hasTrait('vengeful')) {
      this.traits = this.traits.filter((t) => t !== 'vengeful');
      if (this.traitSet) delete this.traitSet.vengeful;
      if (this.bornTraits) this.bornTraits = this.bornTraits.filter((t) => t !== 'vengeful');
      this.vendettaTargetId = 0;
      if (!this.hasTrait('stoic')) {
        this.addTrait('stoic', world, null);
      }
    }

    if (this.isCommonfolk && this.promoteFromCommonfolk) {
      this.promoteFromCommonfolk(world, `awakened as ✦ ${discipline}`, null);
    }

    // v1.7.2 Exclusive Genius Calling: wipe legacy Watchman/Mason/Grove/Provisioner calling so civic vacancies refill naturally!
    if (!this.isExiled && !this.isCondemned) {
      this.calling = discipline; // 'Sleuth' | 'Cultivator' | 'Blacksmith'
      this.callingLocked = true;
      this.patrolTarget = null;
      if (this._errandDomain && this._errandDomain !== 'eureka_ledger' && this._errandDomain !== 'home_project') {
        this.clearWorkErrand();
      }
    }

    this.geniusRole = discipline;
    this.geniusBornCorrupt = bornCorrupt;
    this.eurekaDay = world ? world.day : 1;
    this.eurekaBadgeTicks = 240;
    this.eurekaBadgeUntilMs = (typeof performance !== 'undefined' && performance.now) ? (performance.now() + 7500) : 0;
    this.adjustPsyche(22);
    this.prideTimer = 420;
    this.addJournal(world, `Eureka! Awakened as ✦ ${discipline} (${reason || 'breakthrough insight'})`);
    const eurekaQuote = discipline === 'Sleuth'
      ? `Eureka!! Every secret leaves a pattern—nothing stays hidden! [✦ Sleuth]`
      : (discipline === 'Blacksmith'
        ? `Eureka!! Ore, charcoal, and iron will reshape this valley! [✦ Blacksmith]`
        : (discipline === 'Alchemist'
          ? `Eureka!! Essence, herb, and distillate can mend both body and mind! [✦ Alchemist]`
          : `Eureka!! Cultivating seeds & stock changes everything! [✦ ${discipline}]`));
    this.say(eurekaQuote, 'eureka', true, `Awakened as ✦ ${discipline}!`);

    if (world) {
      if (world.stats) world.stats.eurekaAwakenings = (world.stats.eurekaAwakenings || 0) + 1;
      if (typeof world.onEurekaEvent === 'function') {
        world.onEurekaEvent({ x: this.x, y: this.y, npcId: this.id, name: this.name, discipline });
      }
      let eVigId = 0;
      if (Sim.DVR && Sim.DVR.recordVignette) {
        const discTool = discipline === 'Blacksmith'
          ? 'iron_blade'
          : (discipline === 'Cultivator'
            ? 'sickle'
            : (discipline === 'Mason'
              ? 'mason_chisel'
              : ((discipline === 'Alchemist' || discipline === 'Healer')
                ? 'tonic_vial'
                : (discipline === 'Hunter'
                  ? 'hunting_bow'
                  : (discipline === 'Sleuth'
                    ? 'magnifying_glass'
                    : ((discipline === 'Hearth Priest' || discipline === 'Gravetender')
                      ? 'lantern'
                      : (this.tool || 'none')))))));
        const ev = Sim.DVR.recordVignette(world, {
          category: 'eureka',
          subtype: 'eureka_' + discipline.toLowerCase().replace(/\s+/g, '_'),
          badgeText: 'EUREKA',
          targetProp: 'craft_station',
          discipline,
          headline: `Eureka! ${this.name} Awakens as \u2726 ${discipline}`,
          x: this.x,
          y: this.y,
          actor: this,
          weaponUsed: discTool,
          verdict: `\u2726 ${discipline.toUpperCase()}`
        });
        if (ev) eVigId = ev.id;
      }
      if (Sim.Audio && Sim.Audio.playStinger) Sim.Audio.playStinger('eureka');
      if (Sim.Meta) {
        Sim.Meta.discoverCalling(discipline, { world });
        if (!world._awakenedDisciplines) world._awakenedDisciplines = Object.create(null);
        world._awakenedDisciplines[discipline] = true;
        if (world._awakenedDisciplines.Alchemist && world._awakenedDisciplines.Cultivator && Sim.Meta.unlockMeta) {
          Sim.Meta.unlockMeta('apothecary_botanist', { world, log });
        }
      }
      if (this.homeRoomId > 0 && world.getEstateIdForRoom && this._ensureHouseChristened) {
        const eid = world.getEstateIdForRoom(this.homeRoomId);
        if (eid > 0) this._ensureHouseChristened(world, eid);
      }
      if (Sim.Logger) {
        Sim.Logger.record('EUREKA', `${this.name} (G${this.gen}, ${this.calling}) awakened as ✦ ${discipline}!`, {
          npc: this.name,
          npcId: this.id,
          gen: this.gen,
          discipline,
          bornCorrupt,
          childhoodNutrition: +((this.childhoodNutritionScore || 0).toFixed(2)),
          mentorship: +((this.mentorshipScore || 0).toFixed(2)),
          reason: reason || 'discovery',
          pos: [this.x, this.y]
        }, world);
      }
      const emitLog = typeof log === 'function' ? log : world.log;
      if (emitLog) {
        emitLog(`[EUREKA] ${this.name} (Gen ${this.gen}) experienced a breakthrough and awakened as ✦ ${discipline}!`, 'life', { pos: [this.x, this.y], npcId: this.id, vignetteId: eVigId });
      }
    }
    return true;
  }

  tryEvaluateEurekaAwakening(world, npcs, log = null) {
    if (!world || world.day <= 1 || this.geniusRole || !this.alive || this.isExiled || this.isImprisoned || this.isCondemned) return false;
    if (this._lastEvalEurekaDay === world.day) return false;
    this._lastEvalEurekaDay = world.day;

    const stage = this.getStage();
    const roster = npcs || this._npcs || [];
    const sat = world.getCultivatorSaturation ? world.getCultivatorSaturation(roster) : { livingCultivators: 0, hasUnclaimedLedger: false };

    const stonyBoost = ((world._activeGuestCount || 0) > 0 && Sim.SpecialAbilities && (() => {
      const st = Sim.SpecialAbilities.getActiveGuest(world, 'stony_tark', roster);
      return Boolean(st && Math.abs(st.x - this.x) + Math.abs(st.y - this.y) <= 8);
    })()) ? 2.0 : 1.0;

    // 1. Cultivator Branch (max 2 living Cultivators total)
    if (sat.livingCultivators < 2) {
      // Apprentice graduation from direct Cultivator mentorship
      if (this.gen >= 2 && stage === 'Adult' && (this.cultivatorLessons || 0) >= 3.0) {
        return this.awakenGenius('Cultivator', world, roster, 'Mentored from youth in Cultivator craft', log);
      }

      // v1.3.1 Global 20-day cooldown + 90% reduction while a Cultivator or unclaimed Seed Ledger already exists
      const daysSinceWild = world.day - (world._lastWildEurekaDay !== undefined ? world._lastWildEurekaDay : -99);
      if (daysSinceWild >= 20) {
        const scarcityMult = (sat.livingCultivators >= 1 || sat.hasUnclaimedLedger) ? 0.10 : 1.0;

        // Path A: G2+ Youth/Young-Adult shaped by Childhood Nutrition & Mentorship
        if (this.gen >= 2 && this.ageDays >= 10.5) {
          let chance = 0.022 + (this.childhoodNutritionScore || 0) * 0.032 + (this.mentorshipScore || 0) * 0.028;
          if (this.hasTrait('green_thumb') || this.hasTrait('smokemaster')) chance += 0.026;
          if (this.calling === 'Grove Tender' || this.calling === 'Provisioner') chance += 0.020;
          if (Math.random() < chance * scarcityMult * stonyBoost) {
            world._lastWildEurekaDay = world.day;
            return this.awakenGenius('Cultivator', world, roster, 'G2+ nutrition & mentorship breakthrough', log);
          }
        } else if (this.gen === 1 && world.day >= 14 && stage === 'Adult' &&
            (this.calling === 'Grove Tender' || this.calling === 'Provisioner') &&
            ((world._survivedWinterCount || 0) >= 1 || world.day >= 21) &&
            ((this.memory.spoilAwareness || 0) + (this.memory.coldFear || 0) >= 0.45)) {
          if (Math.random() < 0.036 * scarcityMult * stonyBoost) {
            world._lastWildEurekaDay = world.day;
            return this.awakenGenius('Cultivator', world, roster, 'Post-winter agrarian survival breakthrough', log);
          }
        }
      }
    }

    // 2. v1.4.2 Independent ✦ Sleuth Branch (max 1 living ✦ Sleuth; G2+ Gravetenders & Watchmen; never blocked by Cultivators!)
    const sleuthSat = world.getSleuthSaturation ? world.getSleuthSaturation(roster) : { livingSleuths: 0, hasUnclaimedCaseLedger: false };
    if (sleuthSat.livingSleuths < 1 && stage === 'Adult' && this.gen >= 2) {
      if ((this.sleuthLessons || 0) >= 3.0) {
        return this.awakenGenius('Sleuth', world, roster, 'Mentored from youth in investigative profiling', log);
      }
      if (this.calling === 'Gravetender' || this.calling === 'Watchman') {
        const daysSinceSleuth = world.day - (world._lastSleuthEurekaDay !== undefined ? world._lastSleuthEurekaDay : -99);
        if (daysSinceSleuth >= 16) {
          let sChance = 0.024 + (this.childhoodNutritionScore || 0) * 0.028 + (this.mentorshipScore || 0) * 0.028;
          if (this.hasTrait('inquisitor') || this.hasTrait('paranoid') || this.hasTrait('stoic') || this.hasTrait('cold_blooded')) sChance += 0.025;
          if (world.stats && ((world.stats.murders || 0) > 0 || (world.stats.totalDeaths || 0) >= 2)) sChance += 0.020;
          const ledgerMult = sleuthSat.hasUnclaimedCaseLedger ? 0.25 : 1.0;
          if (Math.random() < sChance * ledgerMult * stonyBoost) {
            world._lastSleuthEurekaDay = world.day;
            return this.awakenGenius('Sleuth', world, roster, 'G2+ investigative & forensic breakthrough', log);
          }
        }
      }
    }

    // 3. v1.7.0 Independent ✦ Blacksmith Branch (cap: 1 living; G2+ apprentices or Adult Masons with stonework/hearth experience!)
    const smithSat = world.getBlacksmithSaturation ? world.getBlacksmithSaturation(roster) : { livingBlacksmiths: 0, hasUnclaimedForge: false };
    if (smithSat.livingBlacksmiths < 1 && stage === 'Adult') {
      if (this.gen >= 2 && (this.blacksmithLessons || 0) >= 3.0) {
        return this.awakenGenius('Blacksmith', world, roster, 'Mentored from youth in metallurgy & smithing', log);
      }
      if (this.calling === 'Mason') {
        const daysSinceSmith = world.day - (world._lastBlacksmithEurekaDay !== undefined ? world._lastBlacksmithEurekaDay : -99);
        const genEligible = this.gen >= 2 || (this.gen === 1 && world.day >= 12 && (this.homeRoomId > 0 || (this.inventory.stone || 0) > 0 || (world.stats && world.stats.stoneManors > 0)));
        if (daysSinceSmith >= 18 && genEligible) {
          let bChance = 0.026 + (this.childhoodNutritionScore || 0) * 0.024 + (this.mentorshipScore || 0) * 0.026;
          if (this.hasTrait('master_mason')) bChance += 0.030;
          if (this.hasTrait('workaholic') || this.hasTrait('iron_hide') || this.hasTrait('smokemaster')) bChance += 0.020;
          const forgeMult = smithSat.hasUnclaimedForge ? 0.25 : 1.0;
          if (Math.random() < bChance * forgeMult * stonyBoost) {
            world._lastBlacksmithEurekaDay = world.day;
            return this.awakenGenius('Blacksmith', world, roster, 'Metallurgy & stone-hearth forge breakthrough', log);
          }
        }
      }
    }

    // 4. v1.8.0a Independent ✦ Alchemist Branch (cap: 1 living; G2+ apprentices, herbal-inclined adults, or G1 medical/psyche crisis!)
    const alchSat = world.getAlchemistSaturation ? world.getAlchemistSaturation(roster) : { livingAlchemists: 0, hasUnclaimedAlchemy: false };
    if (alchSat.livingAlchemists < 1 && stage === 'Adult') {
      if (this.gen >= 2 && (this.alchemistLessons || 0) >= 3.0) {
        return this.awakenGenius('Alchemist', world, roster, 'Mentored from youth in herbalism & alchemy', log);
      }
      const isHerbalRole = this.calling === 'Healer' || this.calling === 'Grove Tender' || this.calling === 'Villager';
      const isCrisisRole = this.calling === 'Healer' || this.calling === 'Grove Tender';
      const daysSinceAlch = world.day - (world._lastAlchemistEurekaDay !== undefined ? world._lastAlchemistEurekaDay : -99);
      if (daysSinceAlch >= 16 && (isHerbalRole || isCrisisRole)) {
        let distressedCount = 0;
        for (let di = 0; di < roster.length; di++) {
          const dn = roster[di];
          if (dn && dn.alive && !dn.isOffMap && dn.getStage() !== 'Child' &&
              ((dn.psyche !== undefined ? dn.psyche : 80) < 45 || dn.hp < (dn.maxHp || 100) * 0.65)) {
            distressedCount++;
          }
        }
        const st = world.stats || {};
        const medCrisis = (st.skirmishes || 0) >= 3 || ((st.deaths && st.deaths.combat) || 0) >= 1 ||
                          (st.psycheSnaps || 0) >= 1 || distressedCount >= 2;
        const g2Eligible = this.gen >= 2 && isHerbalRole && this.ageDays >= 10.5;
        const g1Eligible = this.gen === 1 && world.day >= 10 && isCrisisRole && medCrisis;
        if (g2Eligible || g1Eligible) {
          let aChance = g1Eligible ? 0.042 : (0.024 + (this.childhoodNutritionScore || 0) * 0.024 + (this.mentorshipScore || 0) * 0.026);
          if (this.calling === 'Healer') aChance += 0.024;
          else if (this.calling === 'Grove Tender') aChance += 0.016;
          if (this.hasTrait('caretaker') || this.hasTrait('green_thumb') || this.hasTrait('ascetic') || this.hasTrait('stoic')) aChance += 0.018;
          const alchMult = alchSat.hasUnclaimedAlchemy ? 0.25 : 1.0;
          if (Math.random() < aChance * alchMult * stonyBoost) {
            world._lastAlchemistEurekaDay = world.day;
            return this.awakenGenius('Alchemist', world, roster, g1Eligible ? 'Medical crisis apothecary breakthrough' : 'G2+ herbalism & apothecary breakthrough', log);
          }
        }
      }
    }
    return false;
  }

  commitWorkErrand(world, domain, durationTicks = 90, structName = '', spotX = -1, spotY = -1) {
    if (!world || !domain) return;
    this._errandDomain = domain;
    this._errandUntil = world.tickCount + durationTicks;
    this._activeIntentTag = domain;
    if (structName) this._errandStruct = structName;
    if (spotX >= 0 && spotY >= 0) {
      this._errandSpotX = spotX;
      this._errandSpotY = spotY;
      this._errandTx = spotX;
      this._errandTy = spotY;
    }
  }

  clearWorkErrand(onlyDomain = '') {
    if (onlyDomain && this._errandDomain && this._errandDomain !== onlyDomain) return;
    if (this._activeIntentTag === this._errandDomain) this._activeIntentTag = '';
    this._errandDomain = '';
    this._errandUntil = 0;
    this._errandStruct = '';
    this._errandSpotX = -1;
    this._errandSpotY = -1;
    this._errandTx = -1;
    this._errandTy = -1;
  }

  commitTaskHysteresis(world, tag, ticks = 36, label = '') {
    if (!world || !tag) return;
    const dur = Math.max(1, ticks | 0);
    this.setCd(Sim.CD.TASK_COMMIT, world.tickCount + dur);
    this._taskCommitTag = tag;
    if (label) this._taskCommitLabel = label;
  }

  clearTaskCommit(onlyTag = '') {
    if (onlyTag && this._taskCommitTag && this._taskCommitTag !== onlyTag) return;
    const prevTag = this._taskCommitTag;
    this.setCd(Sim.CD.TASK_COMMIT, 0);
    this._taskCommitTag = '';
    this._taskCommitLabel = '';
    if (onlyTag === 'food_delivery' || prevTag === 'food_delivery') {
      this._foodDeliveryTargetId = 0;
    }
  }

  getActiveTaskCommit(world) {
    if (!world || !this._taskCommitTag) return '';
    // Critical survival, combat/fleeing, fire, or Moot Hall summons always break task commitment immediately!
    if (this.hunger < 25 || this.warmth < 25 ||
        this.combatTargetId > 0 || this.fleeTarget !== null || this.isCondemned ||
        this.hasLifeSafetyEmergency(world) ||
        (world.activeVoteSession && !world.activeVoteSession.tallied) ||
        (world.activeTribunalHearing && !world.activeTribunalHearing.resolved)) {
      this.clearTaskCommit();
      return '';
    }
    if (!this.onCd(Sim.CD.TASK_COMMIT, world.tickCount)) {
      this._taskCommitTag = '';
      this._taskCommitLabel = '';
      return '';
    }
    return this._taskCommitTag;
  }

  hasLifeSafetyEmergency(world = null) {
    const w = world || this._world;
    if (this.hunger < 18 || this.warmth < 22) return true;
    if (this.combatTargetId > 0 || this.fleeTarget !== null || this.isCondemned) return true;
    if (w && w.inBounds && w.inBounds(this.x, this.y)) {
      const cur = w.grid[this.y][this.x];
      if (cur && (cur.onFire || cur.temp > 130)) return true;
    }
    return false;
  }

  setActivityLock(domain, untilTick, tx = -1, ty = -1, tag = '') {
    if (!domain) return;
    this._actLockDomain = domain;
    this._actLockUntil = untilTick;
    this._actLockX = tx;
    this._actLockY = ty;
    this._actLockTag = tag || domain;
    this._activeIntentTag = tag || domain;
    if (domain === 'tavern') this._tavernVisitUntil = untilTick;
    else if (domain === 'shelter') this._shelterCommitUntil = untilTick;
    else if (domain === 'dusk_hearth') this._duskHearthCommitUntil = untilTick;
  }

  clearActivityLock(onlyDomain = '') {
    if (onlyDomain && this._actLockDomain && this._actLockDomain !== onlyDomain) return;
    const prev = this._actLockDomain;
    this._actLockDomain = '';
    this._actLockUntil = 0;
    this._actLockX = -1;
    this._actLockY = -1;
    this._actLockTag = '';
    if (!onlyDomain || prev === 'tavern' || onlyDomain === 'tavern') this._tavernVisitUntil = 0;
    if (!onlyDomain || prev === 'shelter' || onlyDomain === 'shelter') {
      this._shelterCommitUntil = 0;
      this._shelteringIndoors = false;
    this._warmthRetreatLock = false;
    }
    if (!onlyDomain || prev === 'dusk_hearth' || onlyDomain === 'dusk_hearth') this._duskHearthCommitUntil = 0;
  }

  isLockedToOtherActivity(domain, tick = -1) {
    const w = this._world;
    const now = tick >= 0 ? tick : (w ? w.tickCount : 0);
    if (this.hasLifeSafetyEmergency(w)) return false;
    if (this._actLockDomain && this._actLockDomain !== domain && now < this._actLockUntil) return true;
    if (this._errandDomain && this._errandDomain !== domain && now < this._errandUntil) return true;
    if (domain !== 'harvest_haul' && w && this.isHarvestHaulLocked(w)) return true;
    return false;
  }

  hasActiveEveningLeisureLock(world = null) {
    const w = world || this._world;
    if (!w || w.hour < 17.5 || w.hour >= 23.0) return false;
    const now = w.tickCount;
    if (this._actLockDomain === 'tavern' && now < this._actLockUntil) return true;
    if (this._actLockDomain === 'dusk_hearth' && now < this._actLockUntil) return true;
    if (now < (this._tavernVisitUntil || 0) || now < (this._duskHearthCommitUntil || 0)) return true;
    if (w.tavern && w.tavernEstateId > 0 && w.isInsideTavern && w.isInsideTavern(this.x, this.y)) return true;
    return false;
  }

  hasAccessibleHighTierFood(world = null) {
    if (((this.inventory.smokedMeat || 0) + (this.inventory.smokedFish || 0) + (this.inventory.grain || 0) + (this.inventory.rations || 0)) > 0) {
      return true;
    }
    const w = world || this._world;
    if (!w) return false;
    const stores = w._storageTiles || [];
    const emergency = !this.isExiled && this.hunger <= 28;
    for (let i = 0; i < stores.length; i++) {
      const sx = stores[i].x;
      const sy = stores[i].y;
      if (!w.inBounds(sx, sy)) continue;
      const t = w.grid[sy][sx];
      if (!t || t.onFire || !t.storage) continue;
      const st = t.storage;
      if (((st.smokedMeat || 0) + (st.smokedFish || 0) + (st.grain || 0) + (st.rations || 0)) <= 0) continue;
      if (this.isFriendlyStorage(w, t, sx, sy) || emergency) return true;
    }
    return false;
  }

  hasAccessibleBerryStaple(world = null) {
    if (((this.inventory.berries || 0) + (this.inventory.rations || 0)) > 0) {
      return true;
    }
    const w = world || this._world;
    if (!w) return false;
    const stores = w._storageTiles || [];
    const emergency = !this.isExiled && this.hunger <= 28;
    for (let i = 0; i < stores.length; i++) {
      const sx = stores[i].x;
      const sy = stores[i].y;
      if (!w.inBounds(sx, sy)) continue;
      const t = w.grid[sy][sx];
      if (!t || t.onFire || !t.storage) continue;
      const st = t.storage;
      if (((st.berries || 0) + (st.rations || 0)) <= 0) continue;
      if (this.isFriendlyStorage(w, t, sx, sy) || emergency) return true;
    }
    return false;
  }

  canEatRawBerriesNow(world = null) {
    if (this.hunger < 25 || this.isCommonfolk) return true;
    const w = world || this._world;
    const wStats = (w && w.stats) ? w.stats : null;
    const dryAndHighTierTotal = wStats
      ? ((wStats.storedRations || 0) + (wStats.storedSmokedMeat || 0) + (wStats.storedSmokedFish || 0) + (wStats.storedGrain || 0))
      : 0;
    const winterNoDry = Boolean(w && w.season === 'Winter' && (!wStats || (wStats.storedRations || 0) <= 0));
    if (this.hunger <= 58 && (winterNoDry || dryAndHighTierTotal <= 4)) return true;
    return this.hunger <= 42 && !this.hasAccessibleHighTierFood(w);
  }

  canCommonfolkEatHighTierNow(world = null) {
    if (this.hunger < 25 || !this.isCommonfolk) return true;
    return this.hunger <= 24 && !this.hasAccessibleBerryStaple(world);
  }

  // v2.9.6h: Let Commonfolk consume surplus stored grain (especially when dryStored rations are low or in Winter)
  canCommonfolkEatGrainNow(world = null) {
    if (this.hunger < 25 || !this.isCommonfolk) return true;
    const w = world || this._world;
    const st = (w && w.stats) ? w.stats : null;
    if (st) {
      const sg = st.storedGrain || 0;
      const sr = st.storedRations || 0;
      if (sg >= 20) return true;
      if (sr < 15 && sg >= 6) return true;
      if (w.season === 'Winter' && sg > 0) return true;
    }
    return !this.hasAccessibleBerryStaple(w);
  }

  consumeCarriedMeal(world = null, sit = null, isReflex = false) {
    const w = world || this._world;
    const stage = this.getStage();
    const seedChance = (this.hasTrait('green_thumb') || this.calling === 'Grove Tender') ? 0.06 : 0.015;

    if (this.isCommonfolk) {
      // Commonfolk Diet: eat berries -> dried rations first; leave smokedMeat & grain for Main Cast unless berry/ration reserves are empty AND hunger <= 24!
      if ((this.inventory.berries || 0) > 0) {
        this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - 1);
        this.hunger = Math.min(100, this.hunger + 34);
        if (this.psyche < 75) this.adjustPsyche(isReflex ? 2.5 : 1.5);
        if (!isReflex && this.hasTrait('glutton') && (this.inventory.berries || 0) > 0 && sit && sit.campFoodPerPerson >= 4.0 && this.hunger < 92) {
          this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - 1);
          this.hunger = Math.min(100, this.hunger + 28);
          this.action = 'Feasting on double berries';
        } else {
          this.action = isReflex ? 'Eating carried berries' : 'Eating fresh berries';
        }
        if (!isReflex) {
          this._didStationaryWork = true;
          if (w && w.trySeedBerryBush && Math.random() < seedChance) {
            w.trySeedBerryBush(this.x, this.y, this.hasTrait('green_thumb'));
          }
          this.moveCooldown = 3;
        }
        return true;
      }
      if ((this.inventory.rations || 0) > 0) {
        this.inventory.rations = Math.max(0, (this.inventory.rations || 0) - 1);
        this.hunger = Math.min(100, this.hunger + 42);
        if (this.psyche < 78) this.adjustPsyche(isReflex ? 4.0 : 2.5);
        this.action = isReflex ? 'Eating carried ration' : 'Eating dried rations';
        if (!isReflex) {
          this._didStationaryWork = true;
          this.moveCooldown = 3;
        }
        return true;
      }
      if ((this.inventory.smokedFish || 0) > 0) {
        this.inventory.smokedFish = Math.max(0, (this.inventory.smokedFish || 0) - 1);
        this.hunger = Math.min(100, this.hunger + 50);
        this.adjustPsyche(8.0);
        this.action = 'Eating smoked fish';
        if (!isReflex) { this._didStationaryWork = true; this.moveCooldown = 3; }
        return true;
      }
      if ((this.inventory.grain || 0) > 0 && this.canCommonfolkEatGrainNow(w)) {
        this.inventory.grain = Math.max(0, (this.inventory.grain || 0) - 1);
        this.hunger = Math.min(100, this.hunger + 48);
        this.adjustPsyche(7.0);
        this.action = 'Eating grain meal';
        if (!isReflex) { this._didStationaryWork = true; this.moveCooldown = 3; }
        return true;
      }
      if (this.canCommonfolkEatHighTierNow(w)) {
        if ((this.inventory.smokedMeat || 0) > 0) {
          this.inventory.smokedMeat = Math.max(0, (this.inventory.smokedMeat || 0) - 1);
          this.hunger = Math.min(100, this.hunger + 56);
          this.adjustPsyche(11.0);
          this.action = 'Eating emergency smoked meat';
          if (!isReflex) { this._didStationaryWork = true; this.moveCooldown = 3; }
          return true;
        }
      }
      return false;
    }

    // Main Cast Diet: prefer high-tier fare (smokedMeat -> grain -> cured rations) with satiation/psyche comfort bonus; raw berries strictly emergency (hunger <= 28 when no high-tier food accessible)!
    if ((this.inventory.smokedMeat || 0) > 0) {
      this.inventory.smokedMeat = Math.max(0, (this.inventory.smokedMeat || 0) - 1);
      this.hunger = Math.min(100, this.hunger + 58);
      this.adjustPsyche(14);
      if (stage === 'Child') this.childhoodNutritionScore = Math.min(2.5, (this.childhoodNutritionScore || 0) + 0.16);
      this.action = 'Eating smoked meat';
      if (!isReflex) { this._didStationaryWork = true; this.moveCooldown = 3; }
      return true;
    }
    if ((this.inventory.smokedFish || 0) > 0) {
      this.inventory.smokedFish = Math.max(0, (this.inventory.smokedFish || 0) - 1);
      this.hunger = Math.min(100, this.hunger + 54);
      this.adjustPsyche(12);
      if (stage === 'Child') this.childhoodNutritionScore = Math.min(2.5, (this.childhoodNutritionScore || 0) + 0.14);
      this.action = 'Eating smoked fish';
      if (!isReflex) { this._didStationaryWork = true; this.moveCooldown = 3; }
      return true;
    }
    if ((this.inventory.grain || 0) > 0) {
      this.inventory.grain = Math.max(0, (this.inventory.grain || 0) - 1);
      this.hunger = Math.min(100, this.hunger + 50);
      this.adjustPsyche(8.5);
      if (stage === 'Child') this.childhoodNutritionScore = Math.min(2.5, (this.childhoodNutritionScore || 0) + 0.08);
      this.action = 'Eating cultivated root-grain';
      if (!isReflex) { this._didStationaryWork = true; this.moveCooldown = 3; }
      return true;
    }
    if ((this.inventory.rations || 0) > 0) {
      this.inventory.rations = Math.max(0, (this.inventory.rations || 0) - 1);
      this.hunger = Math.min(100, this.hunger + 44);
      this.adjustPsyche(5.0);
      if (!isReflex && this.hasTrait('glutton') && (this.inventory.rations || 0) > 0 && sit && sit.campFoodPerPerson >= 4.5 && this.hunger < 90) {
        this.inventory.rations = Math.max(0, (this.inventory.rations || 0) - 1);
        this.hunger = Math.min(100, this.hunger + 32);
        this.action = 'Feasting on double rations';
      } else {
        this.action = isReflex ? 'Eating carried ration' : 'Eating dried rations';
      }
      if (!isReflex) {
        this._didStationaryWork = true;
        if (Math.random() < 0.05) this.say('Dried rations held up great!');
        this.moveCooldown = 3;
      }
      return true;
    }
    if ((this.inventory.berries || 0) > 0 && this.canEatRawBerriesNow(w)) {
      this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - 1);
      this.hunger = Math.min(100, this.hunger + 34);
      if (this.psyche < 75) this.adjustPsyche(1.0);
      this.action = 'Eating emergency berries';
      if (!isReflex) {
        this._didStationaryWork = true;
        if (w && w.trySeedBerryBush && Math.random() < seedChance) {
          w.trySeedBerryBush(this.x, this.y, this.hasTrait('green_thumb'));
        }
        this.moveCooldown = 3;
      }
      return true;
    }
    return false;
  }

  hasAccessibleEdibleFood(world = null) {
    const w = world || this._world;
    if (this.isCommonfolk) {
      if (this.hasAccessibleBerryStaple(w)) return true;
      if (this.hunger <= 24 && this.hasAccessibleHighTierFood(w)) return true;
    } else {
      if (this.hasAccessibleHighTierFood(w)) return true;
      if (this.hunger <= 28 && this.hasAccessibleBerryStaple(w)) return true;
    }
    if (!w) return false;
    if (!this.isExiled && w.tavern && w.tavernEstateId > 0 && (w.tavernAle || 0) > 0 &&
        w.isInsideTavern && w.isInsideTavern(this.x, this.y)) {
      return true;
    }
    return false;
  }

  getMealBreakFloor(world = null, npcs = null, context = 'eat') {
    const w = world || this._world;
    const roster = npcs || this._npcs || (w && (w.npcs || w._npcsRef));
    const prof = this.getWarpedNeedThresholds(w, roster);
    const foodAvail = this.hasAccessibleEdibleFood(w);
    const criticalSurv = this.hunger <= 22 || (this.hp < (this.maxHp || 100) * 0.72 && this.hunger < 34);
    if (context === 'eat') {
      return criticalSurv ? Math.max(36, prof.eatThreshold) : Math.max(22, prof.eatThreshold, this.geniusRole ? 42 : 0);
    }
    if (context === 'forage') {
      return criticalSurv ? Math.max(36, prof.forageHunger) : Math.max(22, prof.forageHunger, this.geniusRole ? 42 : 0);
    }
    if (context === 'genius_prehaul') {
      return criticalSurv ? 38 : (foodAvail ? 48 : 34);
    }
    if (context === 'genius_duty') {
      return criticalSurv ? 38 : (foodAvail ? 42 : 30);
    }
    if (context === 'calling_duty') {
      if (criticalSurv) return 38;
      const base = Math.min(40, Math.max(24, prof.forageHunger - 6));
      return foodAvail ? base : Math.min(base, 28);
    }
    if (context === 'evening_leisure') {
      return 40;
    }
    return prof.eatThreshold;
  }

  getHomeSearchAnchor(world) {
    if (this.homeRoomId > 0 && this.houseX >= 0 && world.inBounds(this.houseX, this.houseY)) {
      return { x: this.houseX, y: this.houseY, isHome: true };
    }
    if (this.homeX >= 0 && world.inBounds(this.homeX, this.homeY)) {
      return { x: this.homeX, y: this.homeY, isHome: true };
    }
    return { x: this.x, y: this.y, isHome: false };
  }

  findHomeAnchoredStorage(world, predicate, maxAnchorDist = 72) {
    if (!world || !world._storageTiles || world._storageTiles.length === 0) return null;
    const stores = world._storageTiles;
    const useHouse = this.homeRoomId > 0 && this.houseX >= 0 && world.inBounds(this.houseX, this.houseY);
    const ax = useHouse ? this.houseX : (this.homeX >= 0 && world.inBounds(this.homeX, this.homeY) ? this.homeX : this.x);
    const ay = useHouse ? this.houseY : (this.homeY >= 0 && world.inBounds(this.homeX, this.homeY) ? this.homeY : this.y);
    const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const hasBridge = Boolean(world.hasAnyRiverBridge && world.hasAnyRiverBridge());
    const myNorth = world.riverY && world.inBounds(this.x, this.y)
      ? (this.y < world.riverY[this.x])
      : true;

    let best1 = null;
    let best1Score = Infinity;
    let best2 = null;
    let best2Score = Infinity;

    for (let i = 0; i < stores.length; i++) {
      const sx = stores[i].x;
      const sy = stores[i].y;
      if (!world.inBounds(sx, sy) || this.isTargetBlacklisted(world, sx, sy)) continue;
      if (!hasBridge && world.riverY && (sy < world.riverY[sx]) !== myNorth) continue;
      const t = world.grid[sy][sx];
      if (!t || t.onFire || !t.storage) continue;
      if (t.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(sx, sy))) continue;
      if (t.isIndoors && t.roomId > 0 && !this.hasTrait('bloodthirsty') &&
          world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(t.roomId)) {
        continue;
      }
      if (predicate && !predicate(t, sx, sy)) continue;

      const dAnchor = Math.abs(sx - ax) + Math.abs(sy - ay);
      const dSelf = Math.abs(sx - this.x) + Math.abs(sy - this.y);
      if (dAnchor > maxAnchorDist && dSelf > 24) continue;

      const stEst = (t.roomId > 0 && world.getEstateIdForRoom)
        ? world.getEstateIdForRoom(t.roomId)
        : (t.storage.estateId || 0);
      const ownBonus = (myEstId > 0 && stEst === myEstId) ? -36 : 0;
      const score = dAnchor + dSelf * 0.28 + ownBonus;
      if (score < best1Score) {
        best2 = best1;
        best2Score = best1Score;
        best1 = stores[i];
        best1Score = score;
      } else if (score < best2Score) {
        best2 = stores[i];
        best2Score = score;
      }
    }

    const checkReach = (cand) => {
      if (!cand) return null;
      const d = Math.abs(cand.x - this.x) + Math.abs(cand.y - this.y);
      if (d <= 1) return { x: cand.x, y: cand.y };
      const rad = Math.min(84, Math.max(36, d + 16));
      if (this.canReachTileBFS && this.canReachTileBFS(world, cand.x, cand.y, rad)) {
        return { x: cand.x, y: cand.y };
      }
      this.blacklistTarget(world, cand.x, cand.y, 120);
      return null;
    };

    return checkReach(best1) || checkReach(best2);
  }

  isErrandLockedToOther(world, domain) {
    if (this.homeProject && domain !== 'home_project') return true;
    return Boolean(world && this._errandDomain && this._errandDomain !== domain && world.tickCount < this._errandUntil);
  }

  hasActiveWorkErrand(world) {
    if (!world) return false;
    return Boolean(
      this.journeyLock ||
      this.homeProject ||
      this.bridgeTarget ||
      this._craftingToolGoal ||
      (this._errandDomain && world.tickCount < this._errandUntil)
    );
  }

  isHarvestHaulLocked(world) {
    if (!world) return false;
    if (this.hasActiveRemedyFetch && this.hasActiveRemedyFetch(world)) return false;
    const invGrain = this.inventory.grain || 0;
    const invMeat = this.inventory.smokedMeat || 0;
    const invLeather = this.inventory.curedLeather || 0;
    if (invGrain < 2 && invMeat < 2 && invLeather < 1) return false;
    return (world.tickCount < (this._harvestHaulLockedUntil || 0)) ||
      (this._errandDomain === 'harvest_haul' && world.tickCount < (this._errandUntil || 0));
  }

  isYieldingState() {
    return Boolean(
      this.yieldTimer > 0 ||
      this.stunTimer > 0 ||
      this._activeIntentTag === 'yielding' ||
      (this.fleeTarget && this.hp <= 16)
    );
  }

  canFinishYieldingOpponent(enemy) {
    if (!enemy) return false;
    if (enemy.isCondemned) return true;
    if (this.hasTrait('bloodthirsty')) return true;
    if (this.vendettaTargetId > 0 && this.vendettaTargetId === enemy.id) return true;
    return false;
  }

  completeCondemnedEscapeIntoExile(world, log) {
    if (!this.isCondemned) return;
    const c = this.condemnedCase;
    this.isCondemned = false;
    this.wasCondemned = true;
    this.condemnedCase = null;
    this.isExiled = true;
    if (this.calling && this.calling !== 'Drifter') this.formerCalling = this.calling;
    this.calling = 'Drifter';
    this.callingLocked = true;
    if (this.geniusRole) this.geniusRole = '';
    this.homeRoomId = 0;
    this.houseX = -1;
    this.houseY = -1;
    this.bedX = -1;
    this.bedY = -1;
    this.homeProject = null;
    this.savedHomeShells = null;
    this.dropCarriedCorpse(world);
    this.clearWorkErrand();
    this.clearActivityLock();
    if (world) {
      if (world.handleSocietyMemberLoss) {
        world.handleSocietyMemberLoss(this, this._npcs, log);
      }
      if (world.cleanupDeadOrExiledNpcRefs) {
        world.cleanupDeadOrExiledNpcRefs(this.id, this._npcs, true, 0);
      }
      if (world.recordUniqueExile) {
        world.recordUniqueExile(this, true);
      } else {
        world.stats.exiles++;
      }
      if (c && !c._verdictTruthCounted) {
        c._verdictTruthCounted = true;
        if (this.id === c.killerId) world.stats.tribunalGuilty++;
        else world.stats.tribunalInnocent++;
      }
      this.addJournal(world, 'Escaped a trial execution mob into permanent exile');
      if (Sim.Logger) {
        Sim.Logger.record('EXILE', `${this.name} escaped trial execution hunt and became an Outcast`, {
          npc: this.name,
          npcId: this.id,
          caseId: c ? c.id : 0,
          wasGuilty: c ? (this.id === c.killerId) : false,
          pos: [this.x, this.y]
        }, world);
      }
    }
    if (typeof log === 'function') {
      log(`${this.name} (Outcast) escaped the execution hunt across the valley border into the Outlands and is permanently banished!`, 'crime', { pos: [this.x, this.y], npcId: this.id });
    }
    if (world && world.enterOutlands) {
      world.enterOutlands(this, log);
    }
  }

  isActionBlocked(world, actionLabel) {
    if (!world || !actionLabel) return false;
    const exp = this.actionCooldowns[actionLabel];
    return Boolean(exp && world.tickCount < exp);
  }

  blockAction(world, actionLabel, durationTicks = 200) {
    if (!world || !actionLabel) return;
    this.actionCooldowns[actionLabel] = world.tickCount + durationTicks;
  }

  isIntentBlocked(world, tag) {
    if (!world || !tag || !this.intentCooldowns) return false;
    const exp = this.intentCooldowns[tag];
    return Boolean(exp && world.tickCount < exp);
  }

  blockIntentTag(world, tag, durationTicks = 200) {
    if (!world || !tag) return;
    if (!this.intentCooldowns) this.intentCooldowns = Object.create(null);
    this.intentCooldowns[tag] = world.tickCount + durationTicks;
  }

  // v1.3.1 Firm 3-Phase Daily Schedule Blocks + Trait Breakers
  getDailyPhase(world) {
    const h = world ? world.hour : 12;
    if (h >= 6.0 && h < 18.0) return 'day';
    if (h >= 18.0 && h < 22.0) return 'dusk';
    return 'night';
  }

  isSleepHour(world) {
    const h = world.hour;
    if (this.hasTrait('night_owl')) {
      // Night Owls sleep morning/midday (06:30 - 13:30) and work/prowl night & dusk!
      const endH = this.hasTrait('slothful') ? 14.5 : 13.5;
      return h >= 6.5 && h < endH;
    }
    // Night-shift Watchmen stay awake for Dusk/Night patrols & catch morning sleep (06:00-11:30)
    if (this.calling === 'Watchman' && !this.isWorkObsessive() && (!world || !world.exileAlertTimer)) {
      return h >= 6.0 && h < 11.5;
    }
    if (this.isWorkObsessive() &&
        (this.homeProject || this.bridgeTarget || this.hasActiveWorkErrand(world) ||
         (world && world.gaol && !world.gaol.completed && (this.calling === 'Mason' || this.calling === 'Watchman')))) {
      return h >= 23.2 || h < 5.5;
    }
    const startH = this.hasTrait('slothful') ? 21.0 : 22.0;
    const endH = this.hasTrait('slothful') ? 7.2 : 6.0;
    return h >= startH || h < endH;
  }

  isDuskSocialWindow(world) {
    const h = world.hour;
    return h >= 18.0 && h < 22.0;
  }

  canWorkFieldAtDusk(world) {
    return this.isWorkObsessive() || this.hasTrait('night_owl') || this.geniusRole === 'Cultivator';
  }

  shouldStaySheltered(world) {
    return Sim.shouldStaySheltered ? Sim.shouldStaySheltered(this, world) : false;
  }

  hasOtherLivingWatchman(world, npcs) {
    if (!npcs) return false;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned) continue;
      if (o.calling === 'Watchman' && o.geniusRole !== 'Sleuth') return true;
    }
    return false;
  }

  isEurekaChoreExempt(world) {
    if (this.geniusRole !== 'Sleuth' && this.geniusRole !== 'Cultivator' && this.geniusRole !== 'Blacksmith') return false;
    if (world && world.getTotalVillageEdibleFood) {
      return world.getTotalVillageEdibleFood().total >= 15;
    }
    return true;
  }

  wouldTriggerWeatherOrDuskRetreat(world, sit = null) {
    if (!world || this.homeRoomId <= 0) return false;
    if (this.shouldStaySheltered(world)) return true;
    if (!this.canWorkFieldAtDusk(world) &&
        (world.hour >= 17.75 || world.hour < 6.0 || world.tickCount < (this._duskHearthCommitUntil || 0))) {
      return true;
    }
    return false;
  }

  canStartOutdoorResourceTrek(world, minWarmthMargin = 14) {
    if (!world) return false;
    if (this.shouldStaySheltered && this.shouldStaySheltered(world)) return false;
    if (this.wouldTriggerWeatherOrDuskRetreat && this.wouldTriggerWeatherOrDuskRetreat(world)) return false;
    const isColdBlooded = Boolean(this.hasTrait && this.hasTrait('cold_blooded'));
    const isFrostborn = Boolean(this.hasTrait && this.hasTrait('frostborn'));
    const coldSnapCut = isColdBlooded ? 6 : -2;
    const margin = typeof minWarmthMargin === 'number' ? minWarmthMargin : 14;
    if (world.weather === 'Rain') {
      if (world.hour >= 16.5 || this.warmth < (isColdBlooded ? 76 : 68)) return false;
    }
    if (world.weather === 'Snow' || world.ambientTemp < coldSnapCut) {
      if (!(isFrostborn && this.warmth >= 54) && this.warmth < (isColdBlooded ? 84 : 76)) return false;
    }
    const baseMinWarmth = isFrostborn ? 50 : (isColdBlooded ? 68 : 60);
    if (this.warmth < Math.max(baseMinWarmth, 46 + margin)) return false;
    const minTrekHunger = (this.getMealBreakFloor ? this.getMealBreakFloor(world, this._npcs, 'calling_duty') : 44) + 6;
    if (this.hunger < minTrekHunger) return false;
    return true;
  }

  isNightCurfewBreaker(world) {
    if (this.isExiled) return true;
    if (this.calling === 'Watchman') return true;
    if (this.calling === 'Gravetender' && (this.carryingCorpse || (world && world.hasPendingGravetenderDuty && world.hasPendingGravetenderDuty()))) return true;
    if (this.hasTrait('night_owl') || this.hasTrait('paranoid')) return true;
    if (this.hasTrait('covetous') || this.hasTrait('poacher')) return true;
    if (this.hasTrait('vengeful') || this.hasTrait('cold_blooded') || this.hasTrait('bloodthirsty')) return true;
    if (this.hasTrait('pyromaniac') && this.pyroUrge >= 0.80 && world && world.weather !== 'Rain' && world.weather !== 'Snow') return true;
    if (this.societyId > 0 && this.societyType === 'cult' && world && world.hour >= 0 && world.hour < 4 &&
        !(world.weather === 'Snow' && world.ambientTemp <= -18)) return true;
    return false;
  }

  isWorkObsessive() {
    return this.hasTrait('workaholic') || this.hasTrait('master_mason');
  }

  isPamperedComfortSeeker() {
    return !this.isWorkObsessive() &&
      (this.hasTrait('glutton') || this.hasTrait('slothful') || this.hasTrait('coward'));
  }

  hasDutyEmergencyOverride(world, npcs) {
    if (!world || !npcs || this.getStage() === 'Child' || this.isExiled || this.isImprisoned) return false;
    const gaolInmateHungry = (() => {
      if (!world.gaol || !world.gaol.completed) return false;
      for (let i = 0; i < npcs.length; i++) {
        const p = npcs[i];
        if (p && p.alive && p.isImprisoned && p.hunger < 58 && p.jailLastFedDay !== world.day) return true;
      }
      return false;
    })();
    if (this.hasTrait('caretaker') && (this.calling === 'Healer' || this.hasTrait('peacemaker'))) {
      if (this.healTargetId > 0 || gaolInmateHungry) return true;
      for (let i = 0; i < npcs.length; i++) {
        const p = npcs[i];
        if (!p || p === this || p.isOffMapOrOut(world) || p.isImprisoned || p.isCondemned) continue;
        if (p.hp < p.maxHp * 0.72 && (Math.abs(p.x - this.x) + Math.abs(p.y - this.y)) <= 22) return true;
      }
    }
    if (this.hasTrait('loyal') && this.calling === 'Watchman') {
      if (world.exileAlertTimer > 0 || this._huntingExileId > 0 || gaolInmateHungry) return true;
      for (let i = 0; i < npcs.length; i++) {
        const c = npcs[i];
        if (c && c.alive && !c.isOffMapOrOut(world) && c.isCondemned) return true;
      }
    }
    return false;
  }

  getTier3FanaticTag(world, npcs) {
    if (this.getStage() === 'Child' || this.isExiled || this.isImprisoned) return '';
    if (this.hasTrait('vengeful') && this.vendettaTargetId > 0 && npcs) {
      const vt = npcs[this.vendettaTargetId - 1];
      if (vt && vt.alive && !vt.isOffMapOrOut(world) && !vt.isImprisoned) {
        return 'Vengeful';
      }
    }
    const isNightCurfew = this.getDailyPhase ? (this.getDailyPhase(world) === 'night') : (world && (world.hour >= 22 || world.hour < 6));
    const hasCivicOrGriefConviction = !isNightCurfew && this.hunger >= 45 && this.warmth >= 50 && Boolean(
      (world && world.activeCases && world.activeCases.length > 0) ||
      this.griefTimer > 0 ||
      (world && world.hasActiveCouncilIssueFor && world.hasActiveCouncilIssueFor(this, npcs))
    );
    if (hasCivicOrGriefConviction) {
      if (this.hasTrait('zealot')) return 'Zealot';
      if (this.hasTrait('doomsayer')) return 'Doomsayer';
      if (this.hasTrait('silver_tongued')) return 'Silver-Tongued';
      if (this.hasTrait('gossip')) return 'Gossip';
    }
    if (this.hasTrait('homewrecker') && this.isMarriageEligible() && this.reproCooldown <= 0) {
      return 'Homewrecker';
    }
    return '';
  }

  getWarpedNeedThresholds(world, npcs) {
    const coldTraitShift = this.hasTrait('cold_blooded') ? 11 : (this.hasTrait('frostborn') ? -8 : 0);
    if (this.isWorkObsessive()) {
      return {
        mode: 'work_obsessive',
        label: this.hasTrait('workaholic') ? 'Workaholic' : 'Master Mason',
        panicHunger: 22,
        panicWarmth: 20,
        reflexEat: 28,
        eatThreshold: 30,
        forageHunger: 28,
        warmthThreshold: 26,
        skipWorkForComfort: false,
        allowMiddaySocial: false,
        workThroughDusk: true
      };
    }
    if (this.hasDutyEmergencyOverride(world, npcs)) {
      return {
        mode: 'duty_guardian',
        label: this.calling === 'Healer' ? 'Caretaker' : 'Loyal',
        panicHunger: 12,
        panicWarmth: 12,
        reflexEat: 23,
        eatThreshold: 25,
        forageHunger: 24,
        warmthThreshold: 24,
        skipWorkForComfort: false,
        allowMiddaySocial: false,
        workThroughDusk: true
      };
    }
    const fanaticTag = this.getTier3FanaticTag(world, npcs);
    if (fanaticTag) {
      return {
        mode: 'tier3_fanatic',
        label: fanaticTag,
        panicHunger: 12,
        panicWarmth: 12,
        reflexEat: 21,
        eatThreshold: 23,
        forageHunger: 22,
        warmthThreshold: 22,
        skipWorkForComfort: false,
        allowMiddaySocial: true,
        workThroughDusk: false
      };
    }
    if (this.isPamperedComfortSeeker()) {
      const label = this.hasTrait('glutton') ? 'Glutton' : (this.hasTrait('slothful') ? 'Slothful' : 'Coward');
      const uncomfortable = this.hunger < 68 || this.warmth < 68 ||
        Boolean(this.situation && this.situation.dangerNearby) ||
        Boolean(world && world.exileAlertTimer > 0);
      return {
        mode: 'pampered',
        label,
        panicHunger: 26,
        panicWarmth: 28,
        reflexEat: 68,
        eatThreshold: 70,
        forageHunger: 68,
        warmthThreshold: 68,
        skipWorkForComfort: uncomfortable,
        allowMiddaySocial: false,
        workThroughDusk: false
      };
    }
    return {
      mode: 'standard',
      label: '',
      panicHunger: 22,
      panicWarmth: 25,
      reflexEat: 45,
      eatThreshold: this.hasTrait('ascetic') ? 50 : 62,
      forageHunger: 55,
      warmthThreshold: 46 + this.memory.coldFear * 16 + coldTraitShift,
      skipWorkForComfort: false,
      allowMiddaySocial: false,
      workThroughDusk: false
    };
  }

  applyWorkObsessiveActionTag(traitLabel) {
    if (!traitLabel || this.isSleeping) return;
    if (this.hunger <= 22) return;
    if (this.warmth >= 36 && this.hunger >= 32) return;
    const act = this.action || '';
    if (!act || /^(Eating|Feasting|Took |Heading to food|Hurrying to clan|Warming|Fleeing|Sleeping|Resting|Fighting|Defending|Subduing)/.test(act)) {
      return;
    }
    if (act.indexOf('Overworking through') === 0) return;
    this.action = this.warmth < 36
      ? `Overworking through the cold [${traitLabel}]`
      : `Overworking through hunger [${traitLabel}]`;
  }

  getStage() {
    const adultAge = Sim.CONFIG.AGE_ADULT || Sim.CONFIG.CHILD_MAX_AGE || 12;
    if (this.ageDays < adultAge) return 'Child';
    if (this.ageDays >= Sim.CONFIG.ELDER_MIN_AGE) return 'Elder';
    return 'Adult';
  }

  maxCarry() {
    if (this.getStage() === 'Child') return Sim.CONFIG.CHILD_CARRY;
    const bonus = (Sim.SpecialAbilities && Sim.SpecialAbilities.getWoodCarryBonus) ? Sim.SpecialAbilities.getWoodCarryBonus(this) : 0;
    if (this.hasTrait('hoarder')) return 12 + bonus;
    return (this.calling === 'Villager' ? (Sim.CONFIG.MAX_CARRY + 2) : Sim.CONFIG.MAX_CARRY) + bonus;
  }

  totalCarried() {
    return (this.inventory.berries || 0) + (this.inventory.rations || 0) +
           (this.inventory.wood || 0) + (this.inventory.stone || 0) +
           (this.inventory.grain || 0) + (this.inventory.smokedMeat || 0) +
           (this.inventory.curedLeather || 0) + (this.inventory.rawMeat || 0) +
           (this.inventory.rawHide || 0) + (this.inventory.rawFish || 0) +
           (this.inventory.smokedFish || 0) + (this.inventory.ore || 0) +
           (this.inventory.ingot || 0) + (this.inventory.hardwood || 0) +
           (this.inventory.ashlar || 0) + (this.inventory.herbs || 0) +
           (this.inventory.poultice || 0) + (this.inventory.frostTonic || 0) +
           (this.inventory.calmingDraught || 0) + (this.inventory.nightshade || 0) +
           (this.inventory.poisonVial || 0);
  }

  freeCarrySpace() {
    return Math.max(0, this.maxCarry() - this.totalCarried());
  }

  getTrust(otherId) {
    const val = this.trust[otherId];
    if (val === undefined) {
      return this.hasTrait('paranoid') ? -0.20 : 0;
    }
    return val;
  }

  adjustTrust(otherId, delta) {
    if (!otherId || otherId === this.id) return;
    const base = this.getTrust(otherId);
    let next = Math.max(-1.0, Math.min(1.0, base + delta));
    if (this.vendettaTargetId === otherId && this.hasTrait('vengeful')) {
      next = Math.min(-0.95, next);
    }
    this.trust[otherId] = next;
  }

  hasEnemies() {
    for (const k in this.trust) {
      if (this.trust[k] <= -0.35) return true;
    }
    return false;
  }

  getCombatPower() {
    const toolDmg = (Sim.CONFIG.TOOLS[this.tool] || Sim.CONFIG.TOOLS.none).dmg * (this.hasTrait('brawler') ? 1.25 : 1.0);
    return (this.hp * 0.4) + toolDmg * 2.5 + this.dna.aggression * 15;
  }

  getFactionInfo(world) {
    if (this.isExiled) {
      return { name: 'Outcast', color: '#e11d48', clanId: 0 };
    }
    const w = world || this._world;
    if (this.clanId > 0 && w && w.getClanById) {
      const clan = w.getClanById(this.clanId);
      if (clan) {
        return { name: clan.name, color: clan.color, clanId: clan.id };
      }
    }
    if (typeof this.faction === 'string' && this.faction.length > 0 && this.faction !== 'Unaligned') {
      return { name: this.faction, color: '#38bdf8', clanId: this.clanId || 0 };
    }
    return { name: 'Unaligned', color: '#94a3b8', clanId: 0 };
  }

  isClanmateOf(other) {
    return Boolean(other && this.clanId > 0 && other.clanId === this.clanId && !this.isExiled && !other.isExiled);
  }

  getFactionName(world) {
    return this.getFactionInfo(world).name;
  }

  isSameClanFaction(world, other) {
    if (!other || this.isExiled || other.isExiled) return false;
    if (this.clanId > 0 || other.clanId > 0) {
      return this.clanId > 0 && this.clanId === other.clanId;
    }
    const myFac = this.getFactionName(world);
    const otherFac = other.getFactionName ? other.getFactionName(world) : other.getFactionInfo(world).name;
    if (myFac === 'Outcast' || myFac === 'Outcast Raider' ||
        otherFac === 'Outcast' || otherFac === 'Outcast Raider') {
      return false;
    }
    return myFac === otherFac;
  }

  isFriendlyStorage(world, tile, sx, sy) {
    const st = tile.storage;
    if (!st) return false;

    const myEstateId = this.homeRoomId > 0 ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const stEstateId = st.estateId > 0
      ? st.estateId
      : (tile.roomId > 0 ? world.getEstateIdForRoom(tile.roomId) : world.structureEstateGrid[sy * world.w + sx]);

    // v1.3.0 Cultivator Dynasty Monopoly: cultivated grain/smokedMeat/leather or Cultivator-owned larders restrict access to household, close kin & high-trust allies (>= 0.65)
    const npcs = this._npcs || world.npcs;
    const ownerNpc = (st.ownerId > 0 && npcs) ? npcs[st.ownerId - 1] : null;
    const isCultivatorStore = Boolean(
      (st.grain > 0 || st.smokedMeat > 0 || st.curedLeather > 0) ||
      (ownerNpc && ownerNpc.alive && ownerNpc.geniusRole === 'Cultivator')
    );
    if (isCultivatorStore) {
      if (st.ownerId === this.id) return true;
      if (tile.roomId > 0 && this.isInMyEstate(world, tile.roomId)) return true;
      if (myEstateId > 0 && stEstateId > 0 && myEstateId === stEstateId) return true;
      if (ownerNpc && ownerNpc.alive) {
        if (this.isBondedOrCourting(ownerNpc)) return true;
        if (this.isCloseKin && this.isCloseKin(ownerNpc)) return true;
        if (ownerNpc.isBornCorruptGenius && ownerNpc.isBornCorruptGenius()) return false;
        return this.getTrust(ownerNpc.id) >= 0.65;
      }
    }

    // Private indoor household storage (including Larder Annex wings!) belongs to estate residents & trusted kin
    if (tile.isIndoors && tile.roomId > 0) {
      if (this.isInMyEstate(world, tile.roomId)) return true;
      if (st.ownerId === this.id) return true;
      if (st.ownerId > 0 && this.isBondedOrCourting(st.ownerId)) return true;
      return st.ownerId > 0 && this.getTrust(st.ownerId) >= 0.30;
    }

    if (!st.ownerId || st.ownerId === this.id) return true;
    const tr = this.getTrust(st.ownerId);
    if (tr >= 0.05) return true;
    if (tr <= -0.20) return false;

    const anchorX = st.campX >= 0 ? st.campX : sx;
    const anchorY = st.campY >= 0 ? st.campY : sy;
    if (world && world.riverY) {
      const myBankNorth = this.homeY < world.riverY[Math.max(0, Math.min(world.w - 1, this.homeX | 0))];
      const stBankNorth = anchorY < world.riverY[Math.max(0, Math.min(world.w - 1, anchorX | 0))];
      if (myBankNorth !== stBankNorth) return false;
    }
    return (Math.abs(anchorX - this.homeX) + Math.abs(anchorY - this.homeY)) <= 14;
  }

  addJournal(world, text) {
    const day = world ? world.day : (this._world ? this._world.day : 1);
    const entry = `[Day ${day}] ${text}`;
    if (this.journal.length > 0 && this.journal[this.journal.length - 1] === entry) return;
    if (this.journal.length >= 6) {
      this.journal.shift();
    }
    this.journal.push(entry);
  }

  startConvoLink(other, frames = 36, tone = 'social') {
    if (!other) return;
    this.convoPartnerId = other.id;
    this.convoFrames = frames;
    this.convoTone = tone;
    this.convoCooldown = 190 + Math.floor(Math.random() * 150);
    other.convoPartnerId = this.id;
    other.convoFrames = frames;
    other.convoTone = tone;
    other.convoCooldown = 190 + Math.floor(Math.random() * 150);
  }

  assessSituation(world, npcs, force = false) {
    if (this.isOffMapOrOut(world)) return this.situation;
    if (!force && this._sitTimer > 0) {
      this._sitTimer--;
      this.situation.hasHome = this.homeRoomId > 0;
      this.updateMood(world);
      return this.situation;
    }
    this._sitTimer = 18 + (this.id % 5);

    const T = Sim.CONFIG.TILES;
    const sit = this.situation;
    sit.hasHome = this.homeRoomId > 0;

    const useHouse = sit.hasHome && world.inBounds(this.houseX, this.houseY);
    const anchorX = useHouse ? this.houseX : this.homeX;
    const anchorY = useHouse ? this.houseY : this.homeY;

    let nearbyPeers = 0;
    let campmates = 1;
    let householdMembers = 1;
    let hostileNear = false;
    const stage = this.getStage();

    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || o.isOffMapOrOut(world)) continue;
      const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
      if (d <= 7) nearbyPeers++;
      const tr = this.getTrust(o.id);
      if (sit.hasHome && this.isInMyEstate(world, o.homeRoomId)) {
        householdMembers++;
      }
      const dAnchor = Math.abs(o.x - anchorX) + Math.abs(o.y - anchorY);
      if (dAnchor <= 13 && tr > -0.25) campmates++;
      if (d <= 6 && (o.combatTargetId === this.id || tr <= -0.55)) {
        hostileNear = true;
      }

      // Keep already-Sworn household estate residency synchronized (all new marriages MUST go through tryCourtship 3-stage arc!)
      if (this.partnerId === o.id && this.bondStage === 3 && o.bondStage === 3 &&
          !this.isExiled && !o.isExiled &&
          !(this.isCommonfolk && o.isCommonfolk) &&
          this.homeRoomId > 0 && o.homeRoomId > 0) {
        const eidA = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
        const eidB = world.getEstateIdForRoom ? world.getEstateIdForRoom(o.homeRoomId) : 0;
        if (eidA > 0 && eidB > 0 && eidA !== eidB && !this.isCommonfolk && !o.isCommonfolk) {
          this.mergeHouseholds(world, npcs, o, null, { syncOnly: true });
        }
      }
    }

    const minY = Math.max(0, anchorY - 12);
    const maxY = Math.min(world.h - 1, anchorY + 12);
    const minX = Math.max(0, anchorX - 12);
    const maxX = Math.min(world.w - 1, anchorX + 12);

    let homeRaw = 0;
    let homeDry = 0;
    let homeWeighted = 0;
    let campRaw = 0;
    let campDry = 0;
    let campWeighted = 0;
    let fueled = false;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t = world.grid[y][x];
        if (t.onFire) continue;
        if ((t.type === T.CAMPFIRE || t.type === T.HEARTH) && t.fuel > 55) {
          fueled = true;
        } else if (t.storage && this.isFriendlyStorage(world, t, x, y)) {
          const dryItems = (t.storage.rations || 0) + (t.storage.grain || 0) + (t.storage.smokedMeat || 0);
          const weighted = countWeightedEdibleFood(t.storage);
          if (sit.hasHome && t.isIndoors && this.isInMyEstate(world, t.roomId)) {
            homeRaw += (t.storage.berries || 0);
            homeDry += dryItems;
            homeWeighted += weighted;
          } else {
            campRaw += (t.storage.berries || 0);
            campDry += dryItems;
            campWeighted += weighted;
          }
        }
      }
    }

    let fireNear = false;
    for (let dy = -3; dy <= 3 && !fireNear; dy++) {
      const ny = this.y + dy;
      if (ny < 0 || ny >= world.h) continue;
      for (let dx = -3; dx <= 3; dx++) {
        const nx = this.x + dx;
        if (nx >= 0 && nx < world.w && world.grid[ny][nx].onFire) {
          fireNear = true;
          break;
        }
      }
    }

    const homePerPerson = sit.hasHome ? (homeWeighted / Math.max(1, householdMembers)) : 0;
    const campPerPerson = campWeighted / Math.max(1, campmates);
    const pocketEquiv = countWeightedEdibleFood(this.inventory) * 0.35;

    sit.campRawBerries = homeRaw + campRaw;
    sit.campRations = homeDry + campDry;
    sit.campFoodPerPerson = homePerPerson + campPerPerson + pocketEquiv;
    sit.hearthsFueled = fueled;
    sit.nearbyPeers = nearbyPeers;
    sit.dangerNearby = fireNear || hostileNear || this.hunger < 28 || (this.warmth < 28 && !fueled) ||
                       this.combatTargetId > 0 || this.fleeTarget !== null;

    if (nearbyPeers === 0) {
      this.isolatedTicks = Math.min(600, this.isolatedTicks + 20);
    } else {
      this.isolatedTicks = Math.max(0, this.isolatedTicks - 30);
    }

    const crowdLimit = this.hasTrait('recluse') ? 2 : 4;
    if (nearbyPeers >= crowdLimit) {
      this.crowdedTicks = Math.min(400, this.crowdedTicks + 20);
    } else {
      this.crowdedTicks = Math.max(0, this.crowdedTicks - 25);
    }

    // Cache up to 4 active rival Estate IDs as flat integers for O(1) zero-GC pathing/wander yard avoidance!
    this._myEstateIdCached = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    let f0 = 0, f1 = 0, f2 = 0, f3 = 0;
    if (this.turfFeuds && npcs && world.getEstateIdForRoom) {
      for (const rIdStr in this.turfFeuds) {
        if ((world.day - this.turfFeuds[rIdStr]) >= 14) continue;
        const rNpc = npcs[Number(rIdStr) - 1];
        if (!rNpc || rNpc.isOffMapOrOut(world) || rNpc.homeRoomId <= 0) continue;
        const rEst = world.getEstateIdForRoom(rNpc.homeRoomId);
        if (rEst <= 0 || rEst === this._myEstateIdCached) continue;
        if (rEst === f0 || rEst === f1 || rEst === f2 || rEst === f3) continue;
        if (!f0) f0 = rEst;
        else if (!f1) f1 = rEst;
        else if (!f2) f2 = rEst;
        else { f3 = rEst; break; }
      }
    }
    this._feudEst0 = f0;
    this._feudEst1 = f1;
    this._feudEst2 = f2;
    this._feudEst3 = f3;
    this._hasFeudEstates = f0 > 0;

    this.updateMood(world);
    return sit;
  }

  updateMood(world) {
    const sit = this.situation;
    const pocketsEmpty = countEdibleFood(this.inventory) === 0;
    const isStoic = this.hasTrait('stoic');
    const isRecluse = this.hasTrait('recluse');
    const pVal = this.psyche !== undefined ? this.psyche : 80;
    const homeEst = (world && this.homeRoomId > 0 && world.getEstateByRoomId) ? world.getEstateByRoomId(this.homeRoomId) : null;
    const homeRenTier = (homeEst && !Sim.isCivicEstate(homeEst))
      ? (homeEst.renovationTier || 1)
      : 1;
    if (this.hunger < 25 || this.warmth < 22 || this.hp < 35 || this.fleeTarget !== null) {
      this.mood = 'Desperate';
    } else if (this.geniusRole && !this.isBornCorruptGenius() && (pVal < 20 || (world && world.tickCount < (this._mentallyExhaustedUntil || 0)))) {
      this.mood = 'Exhausted';
    } else if (pVal < 25 && !(this.geniusRole && !this.isBornCorruptGenius())) {
      this.mood = 'Fraying';
    } else if (this.griefTimer > 0) {
      this.mood = 'Grieving';
    } else if (!isStoic && (this.anxiousTimer > 0 || sit.dangerNearby || this.hunger < 40 || this.warmth < 36 || (pocketsEmpty && sit.campFoodPerPerson < 0.75 && world && world.day > 3))) {
      this.mood = 'Anxious';
    } else if ((isRecluse && sit.nearbyPeers >= 2) || (this.dna.sociability < 0.35 && (sit.nearbyPeers >= 4 || this.crowdedTicks > 80))) {
      this.mood = 'Crowded';
    } else if (!isRecluse && homeRenTier < 2 && this.dna.sociability > 0.55 && sit.nearbyPeers === 0 && this.isolatedTicks > 130) {
      this.mood = 'Lonely';
    } else if (this.prideTimer > 0 ||
               (homeRenTier >= 3 && this.hunger > 55 && this.warmth > 55 && !sit.dangerNearby) ||
               (sit.hasHome && sit.campFoodPerPerson >= 6.0 && this.hunger > 68 && this.warmth > 68)) {
      this.mood = 'Proud';
    } else {
      this.mood = 'Content';
    }
  }

  promoteFromCommonfolk(world = null, reason = '', log = null, opts = null) {
    if (!this.isCommonfolk) return false;
    this.isCommonfolk = false;
    this.callingLocked = Boolean(opts && opts.keepCallingLock);
    const hue = Math.floor(((this.id * 53) + (this.dna ? this.dna.sociability : 0.5) * 80) % 360);
    const sat = Math.floor(54 + (this.dna ? this.dna.empathy : 0.5) * 18);
    const lit = Math.floor(42 + (this.dna ? this.dna.industriousness : 0.5) * 10);
    this.color = `hsl(${hue}, ${sat}%, ${lit}%)`;
    if (this.inLodging && this.exitBoardingLodging && world) {
      this.exitBoardingLodging(world, true);
    } else {
      this.inLodging = false;
      this.lodgingFloor = '';
    }
    this.addJournal(world, `Rose from the Commonfolk (${reason || 'civic duty'})`);
    if (Sim.Logger && world) {
      Sim.Logger.record('CALLING', `${this.name} graduated from Commonfolk to Main Cast (${reason || 'civic role'})`, {
        subtype: 'commonfolk_promoted',
        npc: this.name,
        npcId: this.id,
        calling: this.calling,
        reason: reason || ''
      }, world);
    }
    const emitLog = (typeof log === 'function') ? log : (world && world.log);
    if (emitLog) {
      emitLog(`${this.name} stepped out of the Commonfolk ranks into the town spotlight (${reason || 'civic role'})!`, 'life', { pos: [this.x, this.y], npcId: this.id });
    }
    return true;
  }

  say(text, tone = 'thought', force = false, statKey = null) {
    if (this.isCommonfolk) return;
    if (!force && this.bubble && this.bubble.priority) return;
    if (!force && this.thoughtCooldown > 0) return;

    const cleanText = Sim.sanitizeSpeechText
      ? Sim.sanitizeSpeechText(text, 78)
      : (typeof text === 'string' ? text.trim() : '');
    if (!cleanText) return;

    const duration = force ? 210 : 155;
    this.bubble = {
      text: cleanText,
      tone,
      frames: duration,
      priority: force,
      boxW: 0
    };
    this.thoughtCooldown = force ? 22 : (45 + Math.floor(Math.random() * 55));
    if (this._world) {
      this._world.recordBubble(statKey || cleanText);
    }
  }

  observeAndLearn(world, log) {
    if (this.isOffMapOrOut(world)) return;
    for (let i = 0; i < world.recentEvents.length; i++) {
      const ev = world.recentEvents[i];
      const dist = Math.abs(ev.x - this.x) + Math.abs(ev.y - this.y);
      if (dist <= 9) {
        if (ev.type === 'wall_fire') {
          const prev = this.memory.fireFear;
          this.memory.fireFear = Math.min(1.0, this.memory.fireFear + 0.32);
          if (prev < 0.35 && this.memory.fireFear >= 0.35) {
            this.say('Wood burns! Need dirt or stone!', 'eureka', true);
            log(`${this.name} watched timber burn and realized fire needs clearance or stone!`, 'build', { pos: [this.x, this.y], npcId: this.id });
          }
        } else if (ev.type === 'wall_rot') {
          const prev = this.memory.rotAwareness;
          this.memory.rotAwareness = Math.min(1.0, this.memory.rotAwareness + 0.35);
          if (prev < 0.4 && this.memory.rotAwareness >= 0.4) {
            this.say('Water rots wood... stone lasts!', 'eureka', true);
            log(`${this.name} saw rotted timber collapse and learned damp wood decays.`, 'build', { pos: [this.x, this.y], npcId: this.id });
          }
        } else if (ev.type === 'food_spoil') {
          const prev = this.memory.spoilAwareness;
          this.memory.spoilAwareness = Math.min(1.0, this.memory.spoilAwareness + 0.28);
          if (prev < 0.35 && this.memory.spoilAwareness >= 0.35) {
            this.say('Stored berries rotted! Need drying racks or cool stone!', 'eureka', true);
            log(`${this.name} saw crate berries spoil and started thinking about food preservation!`, 'build', { pos: [this.x, this.y], npcId: this.id });
          }
        }
      }
    }

    for (let dy = -3; dy <= 3; dy++) {
      const ny = this.y + dy;
      if (ny < 0 || ny >= world.h) continue;
      for (let dx = -3; dx <= 3; dx++) {
        const nx = this.x + dx;
        if (nx >= 0 && nx < world.w && world.grid[ny][nx].onFire) {
          this.memory.fireFear = Math.min(1.0, this.memory.fireFear + 0.008);
          if (Math.random() < 0.08) this.say('Whoa, fire spreading!', 'danger');
        }
      }
    }

    if (this.warmth < 28) {
      const prev = this.memory.coldFear;
      this.memory.coldFear = Math.min(1.0, this.memory.coldFear + 0.012);
      if (prev < 0.35 && this.memory.coldFear >= 0.35) {
        this.say('Never getting caught without wood again!', 'eureka', true);
      }
    }

    // Forensic observation: spot bloodstained tunics, washed blood residue, & soot-stained arsonist hands!
    if (!this.isSleeping && this.getStage() !== 'Child' && world.tickCount % 4 === this.id % 4) {
      const npcs = this._npcs;
      const isForensicEye = this.hasTrait('inquisitor') || this.calling === 'Watchman' || this.hasTrait('vengeful') || this.hasTrait('paranoid');
      if (npcs) {
        for (let i = 0; i < npcs.length; i++) {
          const other = npcs[i];
          if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned) continue;
          if (other.bloodiedTimer <= 0 && (!isForensicEye || (other.washedBloodTimer <= 0 && other.sootHandsTimer <= 0))) continue;
          const d = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
          if (other.bloodiedTimer > 0 && d <= 6) {
            this.lastSawBloodiedId = other.id;
            this.lastSawBloodiedTick = world.tickCount;
            this.lastSawBloodiedCaseId = other.bloodiedCaseId || 0;
            this.lastSawBloodiedVictimId = other.bloodiedVictimId || 0;
            this.adjustTrust(other.id, -0.18);
            // v3.0.1: Only attach bloodied_cloak anchor to the matching murder caseId/victimId
            for (let ci = 0; ci < world.activeCases.length; ci++) {
              const ac = world.activeCases[ci];
              if (!ac.resolved && ac.crimeType !== 'arson' && (world.tickCount - ac.tickCreated) <= 650 &&
                  (!world.matchesBloodEvidenceForCase || world.matchesBloodEvidenceForCase(other, ac, 'bloodied'))) {
                this.addSuspicion(ac.id, other.id, 0.58, 'bloodied_cloak');
              }
            }
            if (this.thoughtCooldown <= 0 && Math.random() < 0.35) {
              this.say(`Why is there blood on your cloak, ${other.name}?!`, 'danger', true, 'Spotted blood on a suspect!');
            }
            break;
          } else if (isForensicEye && other.washedBloodTimer > 0 && d <= 5 && world.activeCases.length > 0) {
            other.washedBloodTimer = Math.max(0, other.washedBloodTimer - 75);
            this.lastSawBloodiedId = other.id;
            this.lastSawBloodiedTick = world.tickCount;
            this.lastSawBloodiedCaseId = other.washedBloodCaseId || 0;
            this.lastSawBloodiedVictimId = other.washedBloodVictimId || 0;
            for (let ci = 0; ci < world.activeCases.length; ci++) {
              const ac = world.activeCases[ci];
              if (!ac.resolved && ac.crimeType !== 'arson' && (world.tickCount - ac.tickCreated) <= 950 &&
                  (!world.matchesBloodEvidenceForCase || world.matchesBloodEvidenceForCase(other, ac, 'washed'))) {
                this.addSuspicion(ac.id, other.id, 0.56, 'washed_blood_cuffs');
              }
            }
            if (other.washedBloodTimer <= 0) {
              other.washedBloodCaseId = 0;
              other.washedBloodVictimId = 0;
            }
            if (this.thoughtCooldown <= 0) {
              this.say(`River water didn't hide the blood on your cuffs, ${other.name}!`, 'danger', true, 'Spotted washed blood residue!');
            }
            break;
          } else if (isForensicEye && other.sootHandsTimer > 0 && d <= 5 && world.activeCases.length > 0) {
            let matchedArson = false;
            for (let ci = 0; ci < world.activeCases.length; ci++) {
              const ac = world.activeCases[ci];
              if (!ac.resolved && ac.crimeType === 'arson' && (world.tickCount - ac.tickCreated) <= 950) {
                this.addSuspicion(ac.id, other.id, 0.64, 'soot_stained_hands');
                matchedArson = true;
              }
            }
            if (matchedArson) {
              other.sootHandsTimer = Math.max(0, other.sootHandsTimer - 75);
              if (this.thoughtCooldown <= 0) {
                this.say(`Char and flint-soot on your hands, ${other.name}?!`, 'danger', true, 'Spotted soot on an arson suspect!');
              }
              break;
            }
          }
        }
      }
    }
  }

  step(world, npcs, log) {
    if (!this.alive || this.isOffMap || this._inOutlands) return;
    // Ethereal Multi-Floor Boarding Hall Lodging (v1.9.0a): zero indoor corpse edge cases!
    if (this.inLodging) {
      this._world = world;
      this._npcs = npcs;
      const ticksPerDayL = 24 * Sim.CONFIG.TICKS_PER_HOUR;
      this.ageDays += 1 / ticksPerDayL;
      this.energy = Math.min(100, this.energy + 0.20);
      this.warmth = Math.min(100, this.warmth + 0.55);
      this.fun = Math.max(0, Math.min(100, (this.fun ?? 65) - 0.004));
      if (this.hunger < 45 && countEdibleFood(this.inventory) > 0) {
        if ((this.inventory.rations || 0) > 0) { this.inventory.rations = Math.max(0, this.inventory.rations - 1); this.hunger = Math.min(100, this.hunger + 42); }
        else if ((this.inventory.berries || 0) > 0) { this.inventory.berries = Math.max(0, this.inventory.berries - 1); this.hunger = Math.min(100, this.hunger + 34); }
        else if ((this.inventory.grain || 0) > 0) { this.inventory.grain = Math.max(0, this.inventory.grain - 1); this.hunger = Math.min(100, this.hunger + 48); }
        else if ((this.inventory.smokedMeat || 0) > 0) { this.inventory.smokedMeat = Math.max(0, this.inventory.smokedMeat - 1); this.hunger = Math.min(100, this.hunger + 56); }
        else if ((this.inventory.smokedFish || 0) > 0) { this.inventory.smokedFish = Math.max(0, this.inventory.smokedFish - 1); this.hunger = Math.min(100, this.hunger + 52); }
      } else {
        this.hunger = Math.max(0, this.hunger - 0.015);
      }
      if (this.hp < 1) this.hp = 1;
      // Hold delayed poison collapse safely at >= 1 until leaving the Boarding Hall onto a normal ground tile!
      if (this.poisonedTicks > 1) this.poisonedTicks--;
      this.isSleeping = (world.hour >= 21.5 || world.hour < 6.0);
      this.action = this.lodgingFloor === 'upper' ? 'Upstairs in Boarding Loft' : 'Resting in Lower Bunks';
      const hallBurning = this.lodgingEstateId > 0 && world.isBoardingHallBurning && world.isBoardingHallBurning(this.lodgingEstateId);
      const mustExitForMortality = this.ageDays >= this.maxLifespan || this.poisonedTicks === 1 || this.hp <= 1.1;
      const emergencyExit = hallBurning || mustExitForMortality || (this.hunger <= 22 && countEdibleFood(this.inventory) === 0);
      const minStayDone = world.tickCount >= (this._lodgingStayUntil || 0);
      const calmMorning = world.hour >= 6.0 && world.hour < 21.0 && world.weather !== 'Snow' && world.weather !== 'Rain' && this.warmth >= 95;
      const hungryExit = this.hunger < 38 && countEdibleFood(this.inventory) === 0 && world.hour >= 6.0 && world.hour < 21.0 && world.weather !== 'Snow' && world.weather !== 'Rain';
      const cultVigilExit = Boolean(
        this.societyId > 0 && this.societyType === 'cult' &&
        world.hour >= 0 && world.hour < 3.5 &&
        world.ambientTemp > -12 && this.warmth >= 45 && this.hunger >= 30 &&
        !(world.weather === 'Snow' && world.ambientTemp <= -18) &&
        !this.onCd(Sim.CD.SOCIETY, world.tickCount)
      );
      if (emergencyExit || cultVigilExit || (minStayDone && (calmMorning || hungryExit))) {
        if (cultVigilExit) {
          this.extendCd(Sim.CD.LODGING_EXIT, world.tickCount + 140);
          this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 140);
          this._shelteringIndoors = false;
    this._warmthRetreatLock = false;
          this.setActivityLock('cult_vigil', world.tickCount + 140);
        } else if (calmMorning || hungryExit || (this.hunger <= 22 && countEdibleFood(this.inventory) === 0)) {
          this.extendCd(Sim.CD.LODGING_EXIT, world.tickCount + 120);
          this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 120);
          this._shelteringIndoors = false;
    this._warmthRetreatLock = false;
          if (hungryExit || this.hunger <= 22) {
            this.setActivityLock('forage_trip', world.tickCount + 90);
          }
        }
        if (this.exitBoardingLodging) this.exitBoardingLodging(world, hallBurning || mustExitForMortality);
        else { this.inLodging = false; this.lodgingFloor = ''; }
      }
      return;
    }
    if (this.x < -32 || this.y < -32 || (this.isExiled && !world.inBounds(this.x, this.y))) {
      this.isOffMap = true;
      this._inOutlands = true;
      return;
    }
    this._world = world;
    this._npcs = npcs;
    const T = Sim.CONFIG.TILES;

    this.x = Math.max(0, Math.min(world.w - 1, this.x | 0));
    this.y = Math.max(0, Math.min(world.h - 1, this.y | 0));

    if (this.thoughtCooldown > 0) this.thoughtCooldown--;
    if (this.bridgeScanCooldown > 0) this.bridgeScanCooldown--;
    if (this.reproCooldown > 0) this.reproCooldown--;
    if (this.homePlanCooldown > 0) this.homePlanCooldown--;
    if (this.annexCooldown > 0) this.annexCooldown--;
    if (this.hitFlash > 0) this.hitFlash--;
    const psycheDecay = this.hasTrait('stoic') ? 3 : 1;
    if (this.griefTimer > 0) this.griefTimer = Math.max(0, this.griefTimer - psycheDecay);
    if (this.anxiousTimer > 0) this.anxiousTimer = Math.max(0, this.anxiousTimer - psycheDecay);
    if (this.prideTimer > 0) this.prideTimer--;
    if (this.convoCooldown > 0) this.convoCooldown = Math.max(0, this.convoCooldown - (this.hasTrait('gossip') ? 2 : 1));
    if (this.murderCooldown > 0) this.murderCooldown--;
    if (this.investigatingTimer > 0) this.investigatingTimer--;
    if (this._specialCd > 0) this._specialCd--;
    if (this.washedBloodTimer > 0) {
      this.washedBloodTimer--;
      if (this.washedBloodTimer <= 0) {
        this.washedBloodCaseId = 0;
        this.washedBloodVictimId = 0;
      }
    }
    if (this.sootHandsTimer > 0) {
      const wetHands = !world.grid[this.y][this.x].isIndoors && (world.weather === 'Rain' || world.weather === 'Snow');
      this.sootHandsTimer = Math.max(0, this.sootHandsTimer - (wetHands ? 2.2 : 1.0));
    }
    if (this.snuffedLampTimer > 0) {
      const wetHands = !world.grid[this.y][this.x].isIndoors && (world.weather === 'Rain' || world.weather === 'Snow');
      this.snuffedLampTimer = Math.max(0, this.snuffedLampTimer - (wetHands ? 2.0 : 1.0));
    }
    if (this.caughtTheftTimer > 0) this.caughtTheftTimer--;
    if (this._exileLogCd > 0) this._exileLogCd--;
    if (this.intoxication > 0) {
      const intoxDecay = (this.isSleeping || world.hour < 6.0 || world.hour >= 23.0) ? 0.0022 : 0.0009;
      this.intoxication = Math.max(0, this.intoxication - intoxDecay);
    }
    // v2.1.0 Fun Meter passive decay, aura recovery & high/low Fun morale hooks
    if (!this.isSleeping && !this.inPillory && this.alive && !this.isOffMap) {
      let funDrain = 0.0105;
      const actStr = this.action || '';
      if (/^(Chopping|Quarrying|Mining|Building|Crafting|Smelting|Forging|Distilling|Harvesting|Foraging|Paving|Hauling|Working)/.test(actStr)) {
        funDrain += 0.0055;
      }
      if (world.weather === 'Rain' || world.weather === 'Snow') funDrain += 0.007;
      if (world.season === 'Winter' && (world.hour >= 18.0 || world.hour < 6.5)) funDrain += 0.0055;
      if (this.hasTrait('stoic') || this.hasTrait('ascetic')) funDrain *= 0.6;
      else if (this.hasTrait('slothful') || this.hasTrait('brawler')) funDrain *= 1.45;
      const auraVal = world.getFunAuraAt ? world.getFunAuraAt(this.x, this.y) : 0;
      const curFun = this.fun ?? 65;
      const auraGain = curFun < 78 ? (auraVal * 0.0022) : 0;
      const funDelta = -funDrain + auraGain;
      this.fun = Math.max(0, Math.min(100, curFun + funDelta));
      if (auraVal > 0 && world.playerProps && world.playerProps.length > 0 &&
          !this.onCd(Sim.CD.ADMIRE, world.tickCount) && world.recordPassivePropAdmire) {
        this.setCd(Sim.CD.ADMIRE, world.tickCount + (world.recordPassivePropAdmire(this.x, this.y) ? 260 : 40));
      }
      if (this.fun >= 75) {
        if ((this.psyche ?? 80) < 92 && this.adjustPsyche) this.adjustPsyche(0.015);
        if (this._didStationaryWork && this.moveCooldown > 1 && Math.random() < 0.25) this.moveCooldown--;
      } else if (this.fun < 25 && this.thoughtCooldown <= 0 && !this.isCommonfolk && Math.random() < 0.012) {
        this.say(Sim.pickBark(NPC_BARKS_BORED, this, world, 1), 'thought', false);
      }
    }
    if (world._npcsRef !== npcs) world._npcsRef = npcs;

    // Bloodthirsty hidden dark urge & Pyromaniac urge build quietly (damped 50% while under Watchman Preventive Watch!)
    const underPreventiveWatch = world.tickCount < (this._watchedByWatchmanUntil || 0);
    const watchDamp = underPreventiveWatch ? 0.5 : 1.0;
    if (this.hasTrait('bloodthirsty') && this.getStage() !== 'Child') {
      const darkWeather = (world.hour >= 20.0 || world.hour < 5.5 || world.weather === 'Snow' || world.weather === 'Rain');
      let urgeGain = darkWeather ? 0.00026 : 0.00016;
      const curPsyche = this.psyche !== undefined ? this.psyche : 80;
      const hasFeud = this.hasActivePersonalVendettaOrFeud(world, npcs);
      if (curPsyche < 45) urgeGain += (curPsyche < 30 ? 0.00050 : 0.00022);
      if (this.hunger < 35) urgeGain += 0.00018;
      if (hasFeud) urgeGain += 0.00024;
      let urgeCap = 1.25;
      if (this.calling === 'Gravetender') {
        const stableAndPeaceful = curPsyche >= 45 && this.hunger >= 35 && !hasFeud;
        const recentlySublimated = (world.tickCount - (this._lastGravetenderSublimeTick !== undefined ? this._lastGravetenderSublimeTick : -9999)) < 1260;
        const activeVocation = (world.tickCount - (this._lastGravetenderVocationTick !== undefined ? this._lastGravetenderVocationTick : -9999)) < 960;
        if (stableAndPeaceful && (recentlySublimated || activeVocation)) {
          urgeCap = 0.78;
          if (this.darkUrge > 0.78) {
            this.darkUrge = Math.max(0.78, this.darkUrge - 0.0006 * watchDamp);
          }
        }
      }
      if (this.isBloodlustSated(world)) {
        urgeGain *= 0.25;
        urgeCap = Math.min(urgeCap, 0.78);
        if (this.darkUrge > 0.78) {
          this.darkUrge = Math.max(0.78, this.darkUrge - 0.0008 * watchDamp);
        }
      }
      if (this.darkUrge < urgeCap) {
        this.darkUrge = Math.min(urgeCap, this.darkUrge + urgeGain * watchDamp);
      }
    }

    // v1.0.5: Pyromaniac fire compulsion builds during dry weather, peaking in Summer, Droughts, nights, & distress!
    if (this.hasTrait('pyromaniac') && this.getStage() !== 'Child') {
      if (world.weather !== 'Rain' && world.weather !== 'Snow') {
        let pyroGain = 0.00032;
        if (world.season === 'Summer') pyroGain += 0.00055;
        if (world.weather === 'Drought') pyroGain += 0.00090;
        if (world.hour >= 20.0 || world.hour < 5.5) pyroGain += 0.00045;
        if (this.mood === 'Anxious' || this.mood === 'Grieving' || this.anxiousTimer > 0 || this.griefTimer > 0) {
          pyroGain += 0.00045;
        }
        this.pyroUrge = Math.min(1.25, (this.pyroUrge || 0) + pyroGain * watchDamp);
      }
    }

    const hereTile = world.grid[this.y][this.x];
    if (hereTile && hereTile.isIndoors && hereTile.roomId > 0 &&
        world._morgueSlabs && world._morgueSlabs.length > 0 &&
        ((world.tickCount + this.id) % 40 === 0) &&
        this.calling !== 'Gravetender' && !this.hasTrait('stoic') && !this.hasTrait('cold_blooded') &&
        world.roomHasOccupiedMorgueSlab && world.roomHasOccupiedMorgueSlab(hereTile.roomId)) {
      this.adjustPsyche(-1.5, 'corpse');
      if (this.thoughtCooldown <= 0 && Math.random() < 0.28) {
        this.say('Uneasy sharing a room with an autopsy slab...', 'thought', false, 'Uneasy near occupied morgue slab');
      }
      for (let gi = 0; gi < npcs.length; gi++) {
        const g = npcs[gi];
        if (g && g.alive && g.calling === 'Gravetender' && g.homeRoomId > 0 &&
            world.getEstateIdForRoom && world.getEstateIdForRoom(g.homeRoomId) === world.getEstateIdForRoom(hereTile.roomId)) {
          g._wantsMorgueWing = true;
          break;
        }
      }
    }
    if (this.bloodiedTimer > 0) {
      const wetOutdoors = !hereTile.isIndoors && (world.weather === 'Rain' || world.weather === 'Snow');
      this.bloodiedTimer = Math.max(0, this.bloodiedTimer - (wetOutdoors ? 2.4 : 1.0));
      if (this.bloodiedTimer <= 0) {
        this.bloodiedCaseId = 0;
        this.bloodiedVictimId = 0;
      }
    }

    if (this.yieldTimer > 0) {
      this.yieldTimer--;
    }

    if (this.voteSessionId > 0 &&
        (!world.activeVoteSession || world.activeVoteSession.id !== this.voteSessionId || world.activeVoteSession.tallied)) {
      this.voteSessionId = 0;
      this.voteStage = 0;
      this.voteChoiceLabel = '';
      this._voteUrnTicks = 0;
      this._voteLobbiedBy = 0;
      this._voteLobbyNudge = 0;
      this._voteLobbyCandidateId = 0;
      this.isPresidingOnDais = false;
      this.facingX = 0;
      this.facingY = 1;
    } else if (this.isPresidingOnDais && !world.activeVoteSession && !world.activeTribunalHearing) {
      this.isPresidingOnDais = false;
    }

    if (this.isCondemned) {
      this.condemnedTimer--;
      if (this.condemnedTimer <= 0) {
        this.completeCondemnedEscapeIntoExile(world, log);
        if (this.isOffMapOrOut(world)) return;
      }
    }

    if (this.isImprisoned) {
      // Sheltered stone gaol cell maintains baseline indoor warmth above freezing
      const gt = world.grid[this.y] && world.grid[this.y][this.x];
      if (gt && gt.temp < 17) gt.temp = 17;
      if (this.pendingPillory && world.isPilloryWeatherAndHourSafe && world.isPilloryWeatherAndHourSafe() && world.findOpenPillory) {
        const openPil = world.findOpenPillory(npcs);
        if (openPil) {
          const pReason = this.pendingPilloryReason || this.jailReason || 'minor offense';
          const pTicks = this.pendingPilloryTicks || 420;
          this.isImprisoned = false;
          this.jailedSinceTick = 0;
          this.jailTicksRemaining = 0;
          this.jailShortDetention = false;
          this.jailReason = '';
          this.pendingPillory = false;
          this.pendingPilloryReason = '';
          this.pendingPilloryTicks = 0;
          this.pendingPilloryUntilTick = 0;
          this.isSleeping = false;
          this.moveCooldown = 0;
          world.lockInPillory(this, pReason, null, npcs, log, openPil, pTicks);
          return;
        }
      }
      if (this.hunger < 16) {
        this.jailStarvedTicks = (this.jailStarvedTicks || 0) + 1;
      }
      this.jailTicksRemaining--;
      if (this.jailTicksRemaining <= 0 && this.completeGaolSentenceAndRelease) {
        this.completeGaolSentenceAndRelease(world, npcs, log);
        if (this.isOffMapOrOut(world)) return;
      }
    } else if (this.pendingPillory && !this.inPillory && !this.isExiled && !this.isCondemned) {
      if (world.isPilloryWeatherAndHourSafe && world.isPilloryWeatherAndHourSafe() && world.findOpenPillory) {
        const openPil = world.findOpenPillory(npcs);
        if (openPil) {
          const pReason = this.pendingPilloryReason || 'minor offense';
          const pTicks = this.pendingPilloryTicks || 420;
          this.pendingPillory = false;
          this.pendingPilloryReason = '';
          this.pendingPilloryTicks = 0;
          this.pendingPilloryUntilTick = 0;
          this.isSleeping = false;
          this.moveCooldown = 0;
          world.lockInPillory(this, pReason, null, npcs, log, openPil, pTicks);
          return;
        }
      } else if (this.pendingPilloryUntilTick > 0 && world.tickCount >= this.pendingPilloryUntilTick) {
        this.pendingPillory = false;
        this.pendingPilloryReason = '';
        this.pendingPilloryTicks = 0;
        this.pendingPilloryUntilTick = 0;
      }
    }

    if ((world.activeCases.length > 0 || world.hasPendingThiefTribunal) && world.tickCount % 12 === 0) {
      world.evaluateTribunals(npcs, log);
      if (this.isOffMapOrOut(world)) return;
    }

    this.syncHomeRoom(world);

    // v3.5.0: Death's Door hold (awaiting Greg Shelter / fellows)
    if (this.deathsDoorUntil > 0 && !this.isCondemned) {
      if (world.tickCount >= this.deathsDoorUntil) {
        this.deathsDoorUntil = 0;
        this.die(`${this.name} slipped away at Death's Door before help arrived.`, log, world, this.lastDamageSource || 'combat');
        return;
      }
      this.hp = Math.min(this.hp, 2);
      this.isSleeping = false;
      this.action = "At Death's Door (awaiting diagnosis)!";
      this._didStationaryWork = true;
      return;
    }

    // v3.5.0: Special Guest Incapacitated recovery (2-3 days indoors, unable to work/trigger abilities)
    if (this.isSpecialGuest && !this.isCondemned && (this.incapacitatedUntil || 0) > world.tickCount) {
      this.hp = Math.max(1, this.hp);
      if (this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY) && (Math.abs(this.x - this.houseX) + Math.abs(this.y - this.houseY)) > 2) {
        this.moveToward(world, this.houseX, this.houseY);
      } else {
        this.hp = Math.min(this.maxHp || 100, this.hp + 0.08);
      }
      this.action = 'Recovering indoors (incapacitated)';
      this._didStationaryWork = true;
      return;
    }

    // Biological aging & life-stage transitions
    const ticksPerDay = 24 * Sim.CONFIG.TICKS_PER_HOUR;
    if (this.isUndead) {
      this.hunger = 80;
      this.warmth = 80;
      this.energy = 90;
      this.isSleeping = false;
    } else {
      this.ageDays += 1 / ticksPerDay;
      if (this.ageDays >= this.maxLifespan) {
        this.die(`${this.name} (Gen ${this.gen}, ${Math.floor(this.ageDays)}d) passed away peacefully of old age.`, log, world, 'oldAge');
        return;
      }
    }

    const stage = this.getStage();
    if (stage !== this.lastStage) {
      this.lastStage = stage;
      if (stage === 'Adult') {
        // If childhood cabin already has >= 2 grown residents, move out to build our own home!
        if (this.homeRoomId > 0) {
          let grownInHome = 0;
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (o && o !== this && !o.isOffMapOrOut(world) && o.homeRoomId === this.homeRoomId && o.getStage() !== 'Child') {
              grownInHome++;
            }
          }
          if (grownInHome >= 2) {
            this.houseX = -1;
            this.houseY = -1;
            this.homeRoomId = 0;
          }
        }
        this.callingLocked = false;
        this.refreshCalling(world, npcs, true);
        const claimedInherited = (world.claimPendingInheritedEstate && world.claimPendingInheritedEstate(this, npcs, log)) || null;
        const pyrMat = world.getPopulationPyramid ? world.getPopulationPyramid(npcs) : null;
        if (!claimedInherited && !this.isCommonfolk && !this.geniusRole && (this.calling === 'Villager' || this.calling === 'Drifter') &&
            pyrMat && pyrMat.mainCastAdults >= 16 && pyrMat.commonfolkCount < 14) {
          this.isCommonfolk = true;
          this.calling = 'Villager';
          this.callingLocked = true;
          this.homeRoomId = 0;
          this.houseX = -1;
          this.houseY = -1;
          this.bedX = -1;
          this.bedY = -1;
          const cfPal = Sim.CONFIG.COMMONFOLK_PALETTE || ['#6b6357', '#746c5c', '#5e6658', '#6e5c4f'];
          this.color = cfPal[this.id % cfPal.length];
          if (world.getAssignedBoardingHall) {
            const hall = world.getAssignedBoardingHall(this, npcs);
            if (hall) {
              this.lodgingEstateId = hall.estateId;
              this.homeRoomId = hall.roomId;
              this.houseX = hall.stairsX;
              this.houseY = hall.stairsY;
            }
          }
          this.addJournal(world, 'Joined the Boarding Hall commonfolk ranks');
          if (Sim.Logger) {
            Sim.Logger.record('CALLING', `${this.name} (G${this.gen}) entered the Commonfolk Boarding Hall pool`, {
              subtype: 'commonfolk_entry',
              npc: this.name,
              npcId: this.id,
              gen: this.gen,
              mainCastAdults: pyrMat.mainCastAdults,
              commonfolkCount: pyrMat.commonfolkCount + 1
            }, world);
          }
        } else {
          const comingCallingDisp = Sim.getCallingDisplayName ? Sim.getCallingDisplayName(this.calling) : this.calling;
          this.addJournal(world, `Came of age as a ${comingCallingDisp}`);
          this.say(`All grown up—ready to serve as a ${comingCallingDisp}!`, 'eureka', true, 'Came of age & chose a Calling!');
          log(`${this.name} (Gen ${this.gen}) came of age and took up the calling of ${comingCallingDisp}!`, 'life', { pos: [this.x, this.y], npcId: this.id });
        }
      } else if (stage === 'Elder') {
        if (!this.callingLocked || this.calling === 'Youth') {
          this.refreshCalling(world, npcs, false);
        }
        this.addJournal(world, 'Became a respected village Elder');
        this.say('Many seasons behind me... time to guide the youth.', 'social', true);
        log(`${this.name} (Gen ${this.gen}) became a respected Elder (${Math.floor(this.ageDays)}d).`, 'life', { pos: [this.x, this.y], npcId: this.id });
      }
    } else if (stage !== 'Child' && !this.isCommonfolk && !this.isImprisoned && (!this.callingLocked || this.calling === 'Youth')) {
      this.refreshCalling(world, npcs, this.calling === 'Youth');
    }

    if (world.grid[this.y][this.x].type === T.WATER) {
      this.say('Whoa—bridge gave out!!', 'danger', true);
      this.stepToSafeNeighbor(world);
    }

    this.observeAndLearn(world, log);
    this.stepPocketSpoilage(world, log);

    if (this.eurekaBadgeTicks > 0) this.eurekaBadgeTicks--;
    if (this.foodSicknessTimer > 0) {
      this.foodSicknessTimer--;
      this.hunger = Math.max(0, this.hunger - 0.025);
      if (this.hp > 14 && world.tickCount % 20 === 0) this.hp -= 1;
      this.adjustPsyche(-0.015);
    }
    if (this.nightshadeResidueTimer > 0) {
      this.nightshadeResidueTimer--;
      if (this.nightshadeResidueTimer <= 0) {
        this.nightshadeDosedVictimId = 0;
      }
    }
    if (this.poisonedTicks > 0) {
      const onWalkableMap = !this.isOffMap && !this.isExiled && !this.inLodging && world.inBounds(this.x, this.y) &&
                            world.grid[this.y] && world.grid[this.y][this.x] &&
                            world.grid[this.y][this.x].type && world.grid[this.y][this.x].type.walkable;
      if (!onWalkableMap) {
        this.poisonedTicks = Math.max(1, this.poisonedTicks);
      } else {
        this.poisonedTicks--;
        if (this.poisonedTicks > 0 && this.poisonedTicks <= 45) {
          if (!this._poisonDistressSaid) {
            this._poisonDistressSaid = true;
            this.say('Stricken with sudden nightshade chills...', 'danger', true);
          }
          this.action = 'Stricken with sudden nightshade chills';
          this.adjustPsyche(-0.04);
          if (this.moveCooldown < 2 && world.tickCount % 3 === 0) this.moveCooldown = 2;
          if (this.poisonedTicks <= 15) {
            this.isSleeping = false;
            return;
          }
        } else if (this.poisonedTicks <= 0 && this.completeFatalPoisonCollapse) {
          this.completeFatalPoisonCollapse(world, npcs, log);
          return;
        }
      }
    }

    // Slower metabolism & restful recovery while sleeping (BED grants 1.6x faster energy & 2.2x faster HP/warmth recovery; Bedchamber Wing adds +25% synergy!)
    const curTilePre = world.grid[this.y][this.x];
    const inBedchamber = Boolean(
      curTilePre.isIndoors && curTilePre.roomId > 0 &&
      this.homeRoomId > 0 && this.isInMyEstate(world, curTilePre.roomId) &&
      world.getRoomRole && world.getRoomRole(curTilePre.roomId) === 'bedchamber'
    );
    const bedchamberMult = inBedchamber ? 1.25 : 1.0;
    const sleepingOnBed = this.isSleeping && curTilePre.type === T.BED;
    const hungerGuestMult = (Sim.SpecialAbilities && Sim.SpecialAbilities.getHungerDrainMult) ? Sim.SpecialAbilities.getHungerDrainMult(this) : 1.0;
    const hungerTraitMult = (this.hasTrait('glutton') ? 1.35 : (this.hasTrait('ascetic') ? 0.70 : 1.0)) * hungerGuestMult;
    if (this.isUndead) {
      this.hunger = 80;
      this.warmth = 80;
      this.energy = 90;
    } else if (this.isSleeping) {
      this.hunger = Math.max(0, this.hunger - (sleepingOnBed ? 0.015 : 0.017) * hungerTraitMult);
      this.energy = Math.min(100, this.energy + (sleepingOnBed ? 0.26 : 0.16) * bedchamberMult);
      if (inBedchamber && this.partnerId > 0) {
        if (this.psyche < 82) this.adjustPsyche(0.012);
        if (this.fun < 80 && this.adjustFun) this.adjustFun(0.015);
      }
    } else {
      this.hunger = Math.max(0, this.hunger - 0.039 * hungerTraitMult);
      this.energy = Math.max(0, this.energy - 0.021);
    }

    // v1.3.1 Calibrated Psyche Balance (~65-75 baseline equilibrium; strong stress erosion; socials/Smoked Meat push 90-100)
    const isNightWatchDuty = this.isLawKeeper(world) && (this.getDailyPhase ? this.getDailyPhase(world) === 'night' : (world.hour >= 22 || world.hour < 6));
    if (this.warmth < 25) this.adjustPsyche(-0.085);
    else if (this.warmth < 45 && !world.grid[this.y][this.x].isIndoors && (world.ambientTemp < 2 || world.season === 'Winter')) {
      this.adjustPsyche(-0.028, isNightWatchDuty ? 'duty' : 'general');
    }
    if (this.hunger < 25) this.adjustPsyche(-0.090);
    else if (this.hunger < 42) this.adjustPsyche(-0.024);
    if (this.griefTimer > 0) this.adjustPsyche(-0.032);
    if (this.anxiousTimer > 0) this.adjustPsyche(-0.020, this.isLawKeeper(world) ? 'duty' : 'general');
    if (this.isImprisoned) this.adjustPsyche(-0.038);
    if (sleepingOnBed && this.psyche < 76) this.adjustPsyche(0.022);
    else if (this.isSleeping && world.grid[this.y][this.x].isIndoors && this.psyche < 72) this.adjustPsyche(0.012);
    if (!this.isSleeping && this.psyche > 75 && this.griefTimer <= 0 && this.prideTimer <= 0) {
      this.adjustPsyche(-0.008);
    }
    if (stage === 'Child' && world.tickCount % 35 === 0) {
      if (this.hunger >= 65) {
        this.childhoodNutritionScore = Math.min(2.2, (this.childhoodNutritionScore || 0) + 0.014);
      } else if (this.hunger < 22) {
        this.childhoodNutritionScore = Math.max(0, (this.childhoodNutritionScore || 0) - 0.015);
      }
    }
    if (world.tickCount % 35 === this.id % 35) {
      this.tryEvaluateEurekaAwakening(world, npcs, log);
    }

    // Trauma check: surviving winter starvation (<12) awakens Hoarder, Doomsayer, or Covetous!
    if (world.season === 'Winter' && this.hunger > 0 && this.hunger < 12) {
      this._winterStarvedFlag = true;
    } else if (this._winterStarvedFlag && this.hunger >= 36 && stage !== 'Child') {
      this._winterStarvedFlag = false;
      const rSt = Math.random();
      const pick = rSt < 0.45 ? 'hoarder' : (rSt < 0.75 ? 'doomsayer' : 'covetous');
      if (!this.awakenTraumaTrait(pick, world, 'Survived near-fatal winter starvation', { triggerType: 'winter_starvation' })) {
        const fb = pick === 'hoarder' ? 'stoic' : 'hoarder';
        this.awakenTraumaTrait(fb, world, 'Survived near-fatal winter starvation', { triggerType: 'winter_starvation' });
      }
    }
    // Trauma check: surviving severe winter cold (<15 warmth) awakens Frostborn or Hoarder!
    if (world.season === 'Winter' && this.warmth > 0 && this.warmth < 15) {
      this._winterColdFlag = true;
    } else if (this._winterColdFlag && this.warmth >= 55 && stage !== 'Child') {
      this._winterColdFlag = false;
      const pick = Math.random() < 0.62 ? 'frostborn' : 'hoarder';
      if (!this.awakenTraumaTrait(pick, world, 'Endured a brutal winter freeze', { triggerType: 'winter_cold' })) {
        this.awakenTraumaTrait(pick === 'frostborn' ? 'hoarder' : 'frostborn', world, 'Endured a brutal winter freeze', { triggerType: 'winter_cold' });
      }
    }

    const curTile = world.grid[this.y][this.x];
    const curEstRen = (curTile.isIndoors && curTile.roomId > 0 && world.getEstateByRoomId)
      ? world.getEstateByRoomId(curTile.roomId)
      : null;
    const renTier = (curEstRen && !Sim.isCivicEstate(curEstRen))
      ? (curEstRen.renovationTier || 1)
      : 1;
    const regenMult = this.hasTrait('iron_hide') ? 1.5 : 1.0;
    // Body-heat retention & indoor rest benefits inside enclosed roofed rooms (and extra Straw Bed comfort!)
    if (curTile.isIndoors && !Sim.isAnyDoorTile(curTile.type)) {
      if (curTile.temp < 23) {
        curTile.temp = Math.min(23, curTile.temp + 0.35);
      }
      if (this.homeRoomId > 0 && this.isInMyEstate(world, curTile.roomId)) {
        const bedBoost = (curTile.type === T.BED && this.isSleeping) ? 2.25 : 1.0;
        if (this.hp < this.maxHp && this.hunger > 40 && this.warmth > 42) {
          this.hp = Math.min(this.maxHp, this.hp + 0.06 * regenMult * bedBoost * bedchamberMult);
        }
        this.energy = Math.min(100, this.energy + (sleepingOnBed ? 0.16 : 0.10) * bedchamberMult);
        if (sleepingOnBed && curTile.temp >= 9) {
          this.warmth = Math.min(100, this.warmth + 0.36);
        }
        if (renTier >= 2 && curTile.temp >= 6) {
          this.warmth = Math.min(100, this.warmth + 0.16);
        }
      }
    } else if (this.hasTrait('iron_hide') && this.hp < this.maxHp && this.hunger > 55 && this.warmth > 55) {
      this.hp = Math.min(this.maxHp, this.hp + 0.03);
    }

    this._prevWarmth = this.warmth;

    if (curTile.temp < 14) {
      const isWetPrecip = (world.weather === 'Rain' || world.weather === 'Snow') && !curTile.isIndoors;
      const bedBlanketMod = sleepingOnBed ? 0.45 : 1.0;
      const renWarmthMult = renTier >= 3 ? 0.60 : (renTier >= 2 ? 0.72 : 1.0);
      const chillRate = (isWetPrecip ? 0.0082 : (curTile.isIndoors ? 0.0023 : 0.0058)) * bedBlanketMod * renWarmthMult;
      const coldTraitMult = this.hasTrait('frostborn') ? 0.55 : (this.hasTrait('cold_blooded') ? 1.40 : 1.0);
      const armorDef = (Sim.CONFIG.ARMOR && Sim.CONFIG.ARMOR[this.armor]) || { coldMult: 1.0 };
      const frostwardMult = (world.tickCount < (this._frostwardUntil || 0)) ? 0.55 : 1.0;
      const guestColdMult = (Sim.SpecialAbilities && Sim.SpecialAbilities.getColdDrainMult) ? Sim.SpecialAbilities.getColdDrainMult(this) : 1.0;
      const petEmberMult = (Sim.Pets && Sim.Pets.hasPetTrait && Sim.Pets.hasPetTrait(world, this, 'Ember')) ? 0.70 : 1.0;
      const effectiveDelta = Math.min(23, 14 - curTile.temp);
      const chill = this.isUndead ? 0 : (effectiveDelta * chillRate * coldTraitMult * (armorDef.coldMult || 1.0) * frostwardMult * guestColdMult * petEmberMult);
      this.warmth = Math.max(0, this.warmth - chill);
    } else if (curTile.temp >= 16 && curTile.temp <= 134) {
      this.warmth = Math.min(100, this.warmth + 0.72);
      if (!this.isSleeping && this.warmth >= 55 && this.hunger >= 45 && this.psyche < 68) {
        this.adjustPsyche(0.010, 'hearth_rest');
      }
    }

    if (curTile.onFire || curTile.temp > 135) {
      if (this.carryingCorpse || this.carryingCorpseId > 0) this.dropCarriedCorpse(world);
      this.isSleeping = false;
      this.hp -= (curTile.onFire ? 6.5 : 1.8) * (this.specialGuestId === 'lark_dent' ? 0.45 : 1.0);
      this.lastDamageSource = 'fire';
      const activeBlaze = world.getBlazeNear ? world.getBlazeNear(this.x, this.y) : null;
      if (activeBlaze && activeBlaze.cause === 'arson' && this.id !== activeBlaze.actorId && world.notifyArsonInjury) {
        world.notifyArsonInjury(activeBlaze, this, this.hp <= 0);
      }
      this.memory.fireFear = Math.min(1.0, this.memory.fireFear + 0.35);
      if (world.day - this.lastWildfireDay >= 3) {
        this.lastWildfireDay = world.day;
        this.addJournal(world, 'Survived a close brush with wildfire');
      }
      if (!this._traumaFireDone && curTile.onFire && this.hp > 0 && this.hp < 58 && stage !== 'Child') {
        this._traumaFireDone = true;
        this.addBattleScar(3);
        const rFire = Math.random();
        if (rFire < 0.14) {
          if (!this.awakenTraumaTrait('pyromaniac', world, 'Fascinated by flame after surviving wildfire burns', { triggerType: 'fire_burn' })) {
            this.awakenTraumaTrait('stoic', world, 'Hardened by surviving fire burns', { triggerType: 'fire_burn' });
          }
        } else if (rFire < 0.57) {
          if (!this.awakenTraumaTrait('stoic', world, 'Hardened by surviving fire burns', { triggerType: 'fire_burn' })) {
            this.awakenTraumaTrait('caretaker', world, 'Resolved to protect neighbors after surviving fire burns', { triggerType: 'fire_burn' });
          }
        } else {
          if (!this.awakenTraumaTrait('caretaker', world, 'Resolved to protect neighbors after surviving fire burns', { triggerType: 'fire_burn' })) {
            this.awakenTraumaTrait('stoic', world, 'Hardened by surviving fire burns', { triggerType: 'fire_burn' });
          }
        }
      }
      this.action = 'Fleeing Fire!';
      this.say('HOT! Move!!', 'danger', true);
      this.fleeHazard(world, log);
      if (this.hp <= 0) {
        const byArson = Boolean(activeBlaze && activeBlaze.cause === 'arson' && this.id !== activeBlaze.actorId);
        this._killedByArson = byArson;
        this.die(
          byArson
            ? `${this.name} burned to death in the arson blaze at (${this.x},${this.y})!`
            : `${this.name} burned to death in the blaze at (${this.x},${this.y})!`,
          log,
          world,
          'fire'
        );
      }
      return;
    }

    // Unconditional emergency eat-from-inventory guard (prevents starving with carried food)
    if (this.hunger < 25 && this.tryEmergencyEatFromInventory && this.tryEmergencyEatFromInventory(world, null, true)) {
      this.isSleeping = false;
    }

    // Immediate survival reflex: eat carried food respecting class-stratified diet thresholds!
    const reflexCut = stage === 'Child'
      ? 48
      : (this.isWorkObsessive() ? 19 : (this.getTier3FanaticTag(world, npcs) ? 21 : (this.isPamperedComfortSeeker() ? 68 : 45)));
    if (this.hunger < reflexCut && countEdibleFood(this.inventory) > 0) {
      if (this.consumeCarriedMeal(world, null, true)) {
        this.isSleeping = false;
      }
    }

    if (this.hunger <= 0) {
      this.hp -= 0.25;
      this.lastDamageSource = 'starvation';
    }
    if (this.warmth <= 0) {
      this.hp -= 0.35;
      this.lastDamageSource = 'cold';
    }

    if (this.warmth < 22 && Math.random() < 0.08) {
      this.say(Sim.pickBark(NPC_BARKS_COLD, this, world, 3), 'danger', !this.bubble);
    } else if (this.hunger < 18 && Math.random() < 0.08) {
      this.say(Sim.pickBark(NPC_BARKS_HUNGRY, this, world, 7), 'danger', !this.bubble);
    }

    if (this.hp <= 0) {
      let dKey = 'combat';
      let cause = 'succumbed to combat wounds';
      if (this.hunger <= 1 && (this.warmth > 1 || this.lastDamageSource === 'starvation')) {
        dKey = 'starvation';
        cause = 'starved to death';
      } else if (this.warmth <= 1 || this.lastDamageSource === 'cold') {
        dKey = 'cold';
        cause = 'froze to death in the cold';
      } else if (this.lastDamageSource === 'fire') {
        dKey = 'fire';
        cause = 'succumbed to severe burns';
      }
      this.die(`${this.name} ${cause}.`, log, world, dKey);
      return;
    }

    if (Sim.isHouseDoorTile(curTile.type) && (this.isSleeping || (this.action && this.action.indexOf('Sleeping') === 0))) {
      this.isSleeping = false;
      this.moveCooldown = 0;
      this.action = 'Stepping clear of doorway';
      this.nudgeOffDoorwayIfIdle(world);
    }

    if (this.stunTimer > 0) {
      if (this.carryingCorpse || this.carryingCorpseId > 0) this.dropCarriedCorpse(world);
      this.stunTimer--;
      this.isSleeping = false;
      this._didStationaryWork = true;
      return;
    }

    // v3.5.0: Update pet breadcrumb whenever owner changes tiles & apply Quick Attack speed bump
    if (this.petId > 0) {
      if (this.x !== this._prevX || this.y !== this._prevY) {
        this._petCrumbX = this._prevX;
        this._petCrumbY = this._prevY;
      }
      if (this.moveCooldown >= 3 && Sim.Pets && Sim.Pets.hasPetTrait && Sim.Pets.hasPetTrait(world, this, 'Quick Attack')) {
        this.moveCooldown = Math.max(1, this.moveCooldown - 1);
      }
    }

    if (this.isImprisoned && this.hunger < 12) {
      this.moveCooldown = 0;
    }

    if (this.moveCooldown > 0) {
      if (this.isSleeping && (this.x !== this._prevX || this.y !== this._prevY ||
          (Sim.isForbiddenSleepTile && Sim.isForbiddenSleepTile(curTile.type)) ||
          (this.action && !/^(Sleeping|Resting quietly|Catching morning sleep|Upstairs in Boarding Loft|Resting in Lower Bunks|Squatting)/i.test(this.action)))) {
        this.isSleeping = false;
      }
      this.moveCooldown--;
      return;
    }
    this.isSleeping = false;

    const prevX = this._prevX;
    const prevY = this._prevY;
    this._targetX = -1;
    this._targetY = -1;
    this._lastStepMode = 'toward';
    this._didStationaryWork = false;
    this._justArrivedAction = '';
    this._arrivedIntentTag = '';
    this._activeIntentTag = '';

    this.runActiveDecision(world, npcs, log, stage, curTile);
    if (!this.alive || this.isOffMapOrOut(world)) return;
    if (this.isSleeping && (this.x !== prevX || this.y !== prevY ||
        (this.action && !/^(Sleeping|Resting quietly|Catching morning sleep|Upstairs in Boarding Loft|Resting in Lower Bunks|Squatting)/i.test(this.action)))) {
      this.isSleeping = false;
    }
    if (!this.action) {
      this.action = curTile && curTile.isIndoors ? 'Resting indoors' : 'Idle';
      this._didStationaryWork = true;
    }
    if (!this.isImprisoned && (this.isExiled || this.fleeTarget || this.fleeingToOutlands || this._activeIntentTag === 'exile_retreat')) {
      if (this.evaluateEscapeWatchdog) this.evaluateEscapeWatchdog(world, log);
    }
    if (!this.isCommonfolk && this.alive && ((world.tickCount + this.id) % 40 === 0) && this.stepBondMaintenance) {
      this.stepBondMaintenance(world, npcs);
    }
    // v2.9.1: Daily Comfort buff for residents of renovated Tier 2/3 estates
    if (this.homeRoomId > 0 && this._comfortBuffDay !== world.day && world.getEstateByRoomId) {
      const homeEstBuff = world.getEstateByRoomId(this.homeRoomId);
      const bTier = (homeEstBuff && !Sim.isCivicEstate(homeEstBuff))
        ? (homeEstBuff.renovationTier || 1)
        : 1;
      if (bTier >= 2) {
        this._comfortBuffDay = world.day;
        if (this.adjustPsyche) this.adjustPsyche(bTier >= 3 ? 7 : 4, 'estate_comfort');
        if (bTier >= 3) this.prideTimer = Math.max(this.prideTimer || 0, 180);
      }
    }
    // v2.9.1: Wealth Envy tick when poorer/envious villagers pass a Tier 3 Gilded Manor
    if (world._hasTier3Manor && !this.isSleeping && !this.isExiled && !this.isImprisoned && stage !== 'Child' &&
        !this.onCd(Sim.CD.MANOR_ENVY, world.tickCount) && world.lotEstateGrid) {
      const lotEid = world.lotEstateGrid[this.y * world.w + this.x];
      if (lotEid > 0 && (this.homeRoomId <= 0 || (world.getEstateIdForRoom && world.getEstateIdForRoom(this.homeRoomId) !== lotEid))) {
        const lotEst = world.getEstateById ? world.getEstateById(lotEid) : null;
        if (lotEst && (lotEst.renovationTier || 1) >= 3 &&
            !Sim.isCivicEstate(lotEst) &&
            ((this.coins || 0) < 10 || this.hasTrait('covetous') || this.hasTrait('vengeful') || this.hasTrait('wrathful'))) {
          if (this.adjustPsyche) this.adjustPsyche(-2.5, 'wealth_envy');
          this.darkUrge = Math.min(1.0, (this.darkUrge || 0) + 0.025);
          if (lotEst.ownerId > 0 && lotEst.ownerId !== this.id && this.adjustTrust) {
            this.adjustTrust(lotEst.ownerId, -0.04);
          }
          this.setCd(Sim.CD.MANOR_ENVY, world.tickCount + 840);
          if (this.thoughtCooldown <= 0) {
            this.say(
              (this.id + world.day) % 2 === 0
                ? 'Must be nice living behind gilded granite...'
                : 'Some folks have all the coin while the rest of us freeze.',
              'thought',
              false
            );
          }
        }
      }
    }
    if (stage !== 'Child' && this.isWorkObsessive()) {
      this.applyWorkObsessiveActionTag(this.hasTrait('workaholic') ? 'Workaholic' : 'Master Mason');
    }
    this.recordActionAndJourney(world, prevX, prevY);
    this.nudgeOffDoorwayIfIdle(world);
    this.evaluateStuckWatchdog(world, prevX, prevY);
    this.clampInventory();
    if (world.selectedNpcId === this.id && this.recordIntentProvenance) {
      this.recordIntentProvenance(world, npcs, stage, curTile);
    }
    this._prevX = this.x;
    this._prevY = this.y;
  }

  recordIntentProvenance(world, npcs, stage, curTile) {
    if (!world || !world.resetIntentTrace || !world.pushIntentTrace || !world.sortIntentTrace) return;
    const nowTick = world.tickCount | 0;
    const act = this.action || 'Idle';
    const actLow = act.toLowerCase();
    let selDomain = 'other';
    let selScore = 52;
    let selReason = 'active choice';

    if (this.isImprisoned) {
      selDomain = 'custody'; selScore = 100; selReason = 'locked in jail';
    } else if (this.inPillory) {
      selDomain = 'custody'; selScore = 100; selReason = 'public stocks';
    } else if (this.combatTargetId > 0 || this.fleeTarget) {
      selDomain = 'combat'; selScore = 98; selReason = this.fleeTarget ? 'fleeing threat' : 'active fight';
    } else if (this._warmingUp || /warm|hearth|fire|campfire|bonfire/.test(actLow) && this.warmth < 72) {
      selDomain = 'warmth'; selScore = Math.max(70, Math.round(100 - this.warmth)); selReason = `warmth ${Math.round(this.warmth)}`;
    } else if (/forag|eat|meal|berry|ration|larder|pantry|granary|hunger/.test(actLow)) {
      selDomain = 'food'; selScore = Math.max(66, Math.round(100 - this.hunger)); selReason = `hunger ${Math.round(this.hunger)}`;
    } else if (/sleep|bunk|boarding loft|resting quiet|morning sleep/.test(actLow)) {
      selDomain = 'home'; selScore = 76; selReason = 'sleep hour';
    } else if (/build|cabin|manor|annex|repair|furnish|shelter|home/.test(actLow)) {
      selDomain = 'home'; selScore = 64; selReason = this.homeRoomId > 0 ? 'home upkeep' : 'needs shelter';
    } else if (/patrol|autopsy|morgue|grave|hunt|fish|smelt|forge|brew|herb|crop|plot|tend|ledger|heal|tavernkeep|watch|moot|vote/.test(actLow)) {
      selDomain = 'duty'; selScore = 72; selReason = `duty: ${this.calling || 'Villager'}`;
    } else if (/dice|archery|bard|tavern|mead|ale|social|chat|gossip|stroll|festiv|admire|court|partner|child/.test(actLow)) {
      selDomain = 'social'; selScore = Math.max(48, Math.round(100 - (this.fun ?? 65))); selReason = `fun ${Math.round(this.fun ?? 65)}`;
    } else if (/stalk|sneak|pilfer|raid|shrine|vigil|arson|extort|poison|mug/.test(actLow)) {
      selDomain = 'crime'; selScore = 82; selReason = 'covert urge';
    }
    if (this._actLockDomain && nowTick < (this._actLockUntil || 0)) {
      selReason = `lock: ${this._actLockDomain}`;
    }

    world.resetIntentTrace(this.id, nowTick);
    world.pushIntentTrace(act.length > 28 ? `${act.slice(0, 27)}…` : act, selScore, 'selected', selReason);

    const h = world.hour !== undefined ? world.hour : 12;
    const isSleepWin = this.isSleepHour ? this.isSleepHour(world) : (h >= 22 || h < 6);
    const isDuskOrNight = h >= 18 || h < 6;
    const homeBloodied = Boolean(
      this.homeRoomId > 0 && world.getEstateIdForRoom && world.estateHasBloodiedCorpse &&
      world.estateHasBloodiedCorpse(world.getEstateIdForRoom(this.homeRoomId)) &&
      !this.hasTrait('bloodthirsty')
    );

    if (selDomain !== 'warmth') {
      const wScore = Math.round(100 - this.warmth);
      if (this.onCd(Sim.CD.FIRE_RETRY, nowTick)) {
        world.pushIntentTrace('Warm at Hearth', wScore, 'blocked', 'fire retry cd');
      } else if (this.isCommonfolk && this.homeRoomId <= 0) {
        world.pushIntentTrace('Warm at Hearth', wScore, 'blocked', 'segregated room');
      } else if (homeBloodied) {
        world.pushIntentTrace('Warm at Hearth', wScore, 'blocked', 'bloodied room');
      } else {
        world.pushIntentTrace('Warm at Hearth', wScore, 'runner-up', `warmth ${Math.round(this.warmth)}`);
      }
    }

    if (selDomain !== 'food') {
      const fScore = Math.round(100 - this.hunger);
      const hasFood = countEdibleFood(this.inventory) > 0;
      if (isSleepWin && this.hunger >= 30) {
        world.pushIntentTrace('Eat / Forage', fScore, 'blocked', 'sleep window');
      } else if (!hasFood && this.hunger >= 45 && isDuskOrNight) {
        world.pushIntentTrace('Eat / Forage', fScore, 'blocked', 'dusk window');
      } else {
        world.pushIntentTrace('Eat / Forage', fScore, 'runner-up', `hunger ${Math.round(this.hunger)}`);
      }
    }

    if (selDomain !== 'duty' && stage !== 'Child') {
      const dLabel = `Duty: ${this.calling || 'Villager'}`;
      const dScore = isSleepWin ? 30 : 62;
      if (this.inLodging) {
        world.pushIntentTrace(dLabel, dScore, 'blocked', 'in lodging');
      } else if (isSleepWin) {
        world.pushIntentTrace(dLabel, dScore, 'blocked', 'sleep window');
      } else if (this.warmth < 28 || this.hunger < 25) {
        world.pushIntentTrace(dLabel, dScore, 'blocked', 'vitals low');
      } else if ((this.calling === 'Hunter' && this.onCd(Sim.CD.HUNT, nowTick) && this.onCd(Sim.CD.FISH, nowTick)) ||
                 (this.calling === 'Provisioner' && this.onCd(Sim.CD.PROVISION_RACK, nowTick))) {
        world.pushIntentTrace(dLabel, dScore, 'blocked', 'on cooldown');
      } else {
        world.pushIntentTrace(dLabel, dScore, 'runner-up', 'shift available');
      }
    }

    if (selDomain !== 'home' && stage !== 'Child') {
      const hmScore = isSleepWin ? 70 : (this.homeRoomId <= 0 ? 56 : 36);
      if (homeBloodied) {
        world.pushIntentTrace(isSleepWin ? 'Sleep at Home' : 'Build / Shelter', hmScore, 'blocked', 'bloodied room');
      } else if (!isSleepWin && this.homeRoomId <= 0 && (this.homePlanCooldown || 0) > 0) {
        world.pushIntentTrace('Build Shelter', hmScore, 'blocked', 'home plan cd');
      } else if (!isSleepWin && this.homeRoomId > 0) {
        world.pushIntentTrace('Sleep / Shelter', hmScore, 'blocked', 'daylight');
      } else {
        world.pushIntentTrace(isSleepWin ? 'Sleep at Home' : 'Build Shelter', hmScore, 'runner-up', this.homeRoomId > 0 ? 'night rest' : 'homeless');
      }
    }

    if (selDomain !== 'social') {
      const sScore = Math.max(18, Math.round(100 - (this.fun ?? 65)));
      if (isSleepWin) {
        world.pushIntentTrace('Social / Leisure', sScore, 'blocked', 'sleep hour');
      } else if (this.onCd(Sim.CD.FUN_PROP, nowTick)) {
        world.pushIntentTrace('Social / Leisure', sScore, 'blocked', 'fun prop cd');
      } else if (!isDuskOrNight && this.calling && this.calling !== 'Villager') {
        world.pushIntentTrace('Social / Leisure', sScore, 'blocked', 'working hours');
      } else {
        world.pushIntentTrace('Social / Leisure', sScore, 'runner-up', `fun ${Math.round(this.fun ?? 65)}`);
      }
    }

    if (selDomain !== 'crime' && ((this.darkUrge || 0) >= 0.5 || (this.pyroUrge || 0) >= 0.5 || this.societyId > 0)) {
      const cScore = Math.min(90, Math.round(Math.max(this.darkUrge || 0, this.pyroUrge || 0, this.societyId > 0 ? 0.65 : 0) * 100));
      if (this.isBloodlustSated && this.isBloodlustSated(world)) {
        world.pushIntentTrace('Dark Urge / Crime', cScore, 'blocked', 'bloodlust sated');
      } else if (this.societyId > 0 && this.onCd(Sim.CD.SOCIETY, nowTick)) {
        world.pushIntentTrace('Society Scheme', cScore, 'blocked', 'society cd');
      } else if ((this.murderCooldown || 0) > 0) {
        world.pushIntentTrace('Dark Urge / Crime', cScore, 'blocked', 'murder cd');
      } else {
        world.pushIntentTrace('Dark Urge / Crime', cScore, 'blocked', 'daylight/witness');
      }
    }

    world.sortIntentTrace();
  }

  runActiveDecision(world, npcs, log, stage, curTile) {
    if (this.isOffMapOrOut(world)) return;
    if (this.hunger < 25 && this.tryEmergencyEatFromInventory && this.tryEmergencyEatFromInventory(world, this.situation, false)) {
      return;
    }
    const T = Sim.CONFIG.TILES;

    // v1.7.2 Defensive exclusive Genius calling enforcement
    if (this.geniusRole && !this.isExiled && !this.isCondemned && this.calling !== this.geniusRole) {
      this.calling = this.geniusRole;
      this.callingLocked = true;
      this.patrolTarget = null;
    }

    // v1.1.9c: Clear any stale target lock pointing at an NPC who crossed off-map into Outlands or entered Stone Gaol
    if (this.combatTargetId > 0) {
      const ct = npcs[this.combatTargetId - 1];
      if (!ct || ct.isOffMapOrOut(world) || ct.isImprisoned) {
        this.combatTargetId = 0;
        this._lethalFightTargetId = 0;
      }
    }
    if (this.healTargetId > 0) {
      const ht = npcs[this.healTargetId - 1];
      if (!ht || ht.isOffMapOrOut(world) || (ht.isImprisoned && !(world.gaol && this.calling === 'Healer'))) {
        this.healTargetId = 0;
        this.healLockUntil = 0;
      }
    }

    // -3. v1.1.9 Imprisoned Stone Gaol Inmate Routine (locked behind CELL_DOOR & IRON_BAR_WALL)
    if (this.isImprisoned) {
      if (this.carryingCorpse || this.carryingCorpseId > 0) this.dropCarriedCorpse(world);
      this.stepImprisonedInmate(world, npcs, log);
      return;
    }

    // -2.6. v2.1.2/v2.1.6e Deferred daytime Oak Pillory check (when no Stone Gaol cell was available overnight)
    if (this.pendingPillory && !this.isImprisoned && !this.inPillory && !this.isExiled && !this.isCondemned) {
      if (world.isPilloryWeatherAndHourSafe && world.isPilloryWeatherAndHourSafe() && world.findOpenPillory) {
        const openPil = world.findOpenPillory(npcs);
        if (openPil) {
          const pReason = this.pendingPilloryReason || 'minor offense';
          const pTicks = this.pendingPilloryTicks || 420;
          this.pendingPillory = false;
          this.pendingPilloryReason = '';
          this.pendingPilloryTicks = 0;
          this.pendingPilloryUntilTick = 0;
          world.lockInPillory(this, pReason, null, npcs, log, openPil, pTicks);
          return;
        }
      } else if (this.pendingPilloryUntilTick > 0 && world.tickCount >= this.pendingPilloryUntilTick) {
        this.pendingPillory = false;
        this.pendingPilloryReason = '';
        this.pendingPilloryTicks = 0;
        this.pendingPilloryUntilTick = 0;
      }
    }

    // -2.5. v2.1.0 Oak Pillory Public Stocks Routine
    if (this.inPillory) {
      if (this.carryingCorpse || this.carryingCorpseId > 0) this.dropCarriedCorpse(world);
      if (this.pilloryX >= 0 && this.pilloryY >= 0) {
        this.x = this.pilloryX;
        this.y = this.pilloryY;
        this.rx = this.pilloryX;
        this.ry = this.pilloryY;
      }
      this.isSleeping = false;
      this._targetX = -1;
      this._targetY = -1;
      this.action = this.pilloryReason ? `In Stocks (${this.pilloryReason})` : 'Locked in Stocks';
      this.fun = Math.max(0, (this.fun ?? 65) - 0.035);
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      const blizzardRisk = this.warmth < 25 || world.ambientTemp <= -8 || (world.weather === 'Snow' && world.ambientTemp < -5);
      if (blizzardRisk || world.tickCount >= (this.pilloryUntilTick || 0)) {
        if (world.releaseFromPillory) {
          world.releaseFromPillory(this, blizzardRisk ? 'weather_mercy' : 'term_served', npcs, log);
        } else {
          this.inPillory = false;
        }
      }
      return;
    }

    // -2. v1.1.9 Off-Map Exile Banishment Sprint & Nocturnal Sneak-In Raid Routine
    if (this.isExiled) {
      if (this.carryingCorpse || this.carryingCorpseId > 0) this.dropCarriedCorpse(world);
      this.stepOnMapExile(world, npcs, log);
      return;
    }

    const sit = this.assessSituation(world, npcs);

    if (world.tickCount % 6 === this.id % 6) {
      if (this.checkAndEscapeTrap(world, log)) return;
    }

    // -1. v1.1.6 Condemned Fugitive Override: NEVER allow a condemned criminal to run village chores or patrol!
    if (this.isCondemned) {
      if (this.carryingCorpse || this.carryingCorpseId > 0) this.dropCarriedCorpse(world);
      this.stepCondemnedFugitive(world, npcs, log);
      return;
    }

    // -0.8. v2.0.0i Physical Arrest Pursuit, Detention & Stone Gaol Escort
    if (this.detainedById > 0 || world.tickCount < (this.arrestWantedUntil || 0)) {
      if (this.stepDetainedOrWanted && this.stepDetainedOrWanted(world, npcs, log)) return;
    }
    if (this.escortPrisonerId > 0) {
      if (this.stepEscortDuty && this.stepEscortDuty(world, npcs, log)) return;
    }

    // -0.6. v2.1.0 Sanctioned Dueling Arena Bout Fighter Routine
    if (this.inArenaBoutId > 0 && this.stepActiveArenaFighter) {
      if (this.stepActiveArenaFighter(world, npcs, log)) return;
    }

    // -0.55. v2.1.6 Active Multi-Second Entertainment Session (Archery / Dice / Bard Stage)
    if (this.entPropId > 0 && this.stepActiveEntertainmentSession) {
      if (this.stepActiveEntertainmentSession(world, npcs, log)) return;
    }

    // -0.5. v1.1.9 + v1.3.0 + v2.9.4 + v3.0.0 Town-Wide Alert Reactions ("Exile Spotted!") — armed defenders & hungry/cold villagers never stay trapped!
    if (world.tickCount < (this._exileShelterUntil || 0)) {
      if (this.hunger < 22 || this.warmth < 20 || this.calling === 'Watchman' || this.combatTargetId > 0 || this.tool === 'iron_blade') {
        this._exileShelterUntil = 0;
      } else if (this.stepShelterFromExileAlert && this.stepShelterFromExileAlert(world)) {
        return;
      }
    }
    if (this._huntingExileId > 0 && world.tickCount < (this._huntingExileUntil || 0) && stage !== 'Child') {
      if (this.warmth < 25 || this.hunger < 18) {
        this._huntingExileId = 0;
        this._huntingExileUntil = 0;
      } else if (this.stepHuntSpottedExile && this.stepHuntSpottedExile(world, npcs, log)) {
        return;
      }
    }

    // 0. Active Skirmish Combat or Retreat into Exile
    if (stage !== 'Child' && (this.fleeTarget || this.combatTargetId > 0)) {
      if (this.carryingCorpse || this.carryingCorpseId > 0) this.dropCarriedCorpse(world);
      if (this.stepCombat(world, npcs, log)) return;
    }

    // 0.05 v1.1.6 Relentless Execution Enforcement (yields to critical hypothermia/starvation)
    if (stage !== 'Child' && !this.isExiled && !this.hasTrait('pacifist') && !this.hasTrait('coward') &&
        this.hp >= 38 && this.warmth >= 25 && this.hunger >= 18) {
      if (this.stepPursuingCondemned && this.stepPursuingCondemned(world, npcs, log)) return;
    }

    // 0.1 Outcast 16-Tile Village Perimeter Avoidance (stops banished exiles from yo-yoing into 68+ town skirmishes!)
    if (this.isExiled && this.hunger >= 25 && this.warmth >= 18) {
      if (this.stepExileBufferRetreat(world, npcs)) return;
    }

    // 0a. Coward Panic: bolt away from nearby wildfire flames or bloodied suspects!
    if (this.hasTrait('coward')) {
      if (this.tryCowardFlee(world, npcs)) return;
    }

    // 0a2. Peacemaker Intervention: break up nearby non-lethal brawls!
    if (stage !== 'Child' && (
          this.hasTrait('peacemaker') ||
          this.calling === 'Hearth Priest' ||
          this.calling === 'Watchman' ||
          (!this.hasTrait('brawler') && !this.hasTrait('bloodthirsty') && this.dna && this.dna.empathy >= 0.72)
        )) {
      if (this.tryPeacemakerIntervene(world, npcs, log)) return;
    }

    // 0a3. Loyal Kin & Clanmate Defense: rush to defend an attacked Partner, Kin, Clanmate, or Best Friend!
    if (stage !== 'Child' && (this.hasTrait('loyal') || this.clanId > 0) && !this.hasTrait('pacifist') && this.hp >= 40) {
      if (this.checkDefendAttackedKin(world, npcs, log)) return;
    }

    // 0b. Discover nearby physical Crime Scenes & flee/panic from unburied indoor corpses!
    // v2.9.6f / v3.5.1: Hardened warmth-recovery hysteresis (latch <= 30, or <= 38 carrying corpse in cold/snow; hold until warmExitTarget 76/84)
    const warmExitTarget = this.getWarmupExitTarget ? this.getWarmupExitTarget(world) : ((this.carryingCorpse || world.weather === 'Snow' || world.ambientTemp < -4) ? 84 : 76);
    const hasWarmupEmergency = this.hunger < 15 || this.combatTargetId > 0 || (sit && sit.dangerNearby) ||
      (this.hasUncontrolledFireNear && this.hasUncontrolledFireNear(world, 2));
    if (hasWarmupEmergency) {
      this._eveningDestKind = '';
      this._eveningDestUntil = 0;
    }
    // v3.4.2: Emergency survival/freezing/combat/fire clears any active food delivery lock before early returns
    if (this._foodDeliveryTargetId > 0 &&
        (this.hp < 35 || this.hunger < 25 || this.warmth < 20 || this.combatTargetId > 0 || (sit && sit.dangerNearby))) {
      this._foodDeliveryTargetId = 0;
      if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
      if (this._errandDomain === 'family_care' && this.clearWorkErrand) this.clearWorkErrand('family_care');
    }
    const coldForCorpseLatch = Boolean(this.carryingCorpse && this.warmth <= 38 && (world.weather === 'Snow' || world.ambientTemp < 0));
    if (this.warmingUpIndoors && (this.warmth >= warmExitTarget || hasWarmupEmergency)) {
      this.warmingUpIndoors = false;
      this._warmFailTicks = 0;
    } else if (!this.warmingUpIndoors && (this.warmth <= 30 || coldForCorpseLatch) && !hasWarmupEmergency) {
      this.warmingUpIndoors = true;
      this._warmingUp = true;
      this._warmFailTicks = 0;
      this._eveningDestKind = '';
      this._eveningDestUntil = 0;
      if (this.carryingCorpse) {
        this.carryingCorpse._warmRetreatCount = (this.carryingCorpse._warmRetreatCount || 0) + 1;
      }
    }
    const warmingUpHold = Boolean((this.warmingUpIndoors || this._warmthRetreatLock) && this.warmth < warmExitTarget && !hasWarmupEmergency);

    if (stage !== 'Child' && world.crimeScenes.length > 0) {
      if (this.checkCrimeSceneDiscovery(world, npcs, log)) return;
      if (this.handleIndoorCorpseHorror && this.handleIndoorCorpseHorror(world, npcs, log)) return;
    }
    const corpseHaulHungerFloor = countEdibleFood(this.inventory) > 0 ? 28 : 18;
    const hasLockedCorpseTask = Boolean(
      this.calling === 'Gravetender' &&
      this.burialTaskLock &&
      this.burialTaskLock.type === 'corpse' &&
      world.tickCount < this.burialTaskLock.expiresTick
    );
    if ((this.carryingCorpse || hasLockedCorpseTask) && this.stepGravetenderCustodyLoop &&
        !warmingUpHold && !(this.warmingUpIndoors && this.warmth < warmExitTarget) &&
        this.warmth > 22 && this.hunger > corpseHaulHungerFloor) {
      if (this.stepGravetenderCustodyLoop(world, npcs, log)) return;
    }
    if (stage !== 'Child' && world.crimeScenes.length > 0 && !warmingUpHold && this.tryClaimEmergencyIndoorBurial &&
        (this.calling === 'Gravetender' || this.calling === 'Watchman' || this.calling === 'Hearth Priest' || this.homeRoomId > 0) &&
        this.tryClaimEmergencyIndoorBurial(world, npcs, log)) {
      return;
    }

    // 0c. Clever or two-faced killers hurry to the river to wash blood off their cloak!
    const protectsAlibi = this.dna.caution > 0.50 || this.hasTrait('silver_tongued') ||
                          this.hasTrait('cold_blooded') || this.calling === 'Gravetender' ||
                          this.calling === 'Hearth Priest' || this.calling === 'Healer' || this.calling === 'Watchman';
    if (stage !== 'Child' && this.bloodiedTimer > 0 && protectsAlibi && !warmingUpHold && this.warmth > 22 && this.hunger > 18) {
      if (this.stepWashBlood(world)) return;
    }

    // v1.2.1 Maslow's Daily Rhythm + Trait-Warped "Flawed Free Will" Thresholds
    const prof = stage === 'Child'
      ? {
          mode: 'standard',
          label: '',
          panicHunger: 24,
          panicWarmth: 26,
          eatThreshold: 64,
          forageHunger: 58,
          warmthThreshold: 48 + this.memory.coldFear * 14,
          skipWorkForComfort: false,
          allowMiddaySocial: true,
          workThroughDusk: false
        }
      : this.getWarpedNeedThresholds(world, npcs);

    // 0d. Emergency Vitals Override (hard survival floor <= 22 hunger even for [Workaholic]/[Master Mason]!)
    if (this.hunger <= 22 || this.hunger < prof.panicHunger) {
      if (this._actLockDomain) this.clearActivityLock();
      if (this._errandDomain && this._errandDomain !== 'family_care') this.clearWorkErrand();
      this._matPickupKey = '';
      this._matPickupUntil = 0;
      if (this.hunger < 15) {
        this._shelteringIndoors = false;
        this._shelterCommitUntil = 0;
        this._warmthRetreatLock = false;
        this.warmingUpIndoors = false;
        this._warmingUp = false;
        this._eveningDestKind = '';
        this._eveningDestUntil = 0;
        this._emptyGranaryBackoffUntil = 0;
        if (countEdibleFood(this.inventory) === 0 && this.freeCarrySpace() <= 0) {
          if (this.inventory.wood > 0) this.inventory.wood--;
          else if (this.inventory.stone > 0) this.inventory.stone--;
          else if ((this.inventory.ore || 0) > 0) this.inventory.ore--;
        }
      }
      if (countEdibleFood(this.inventory) > 0) {
        this.journeyLock = null;
        this.burialTaskLock = null;
      } else if (this.withdrawFoodFromStorage(world)) {
        return;
      } else {
        this.journeyLock = null;
        this.burialTaskLock = null;
      }
    } else if (this.warmth < prof.panicWarmth) {
      this.journeyLock = null;
      if (!this.carryingCorpse) this.burialTaskLock = null;
      this._matPickupKey = '';
      this._matPickupUntil = 0;
      this._eveningDestKind = '';
      this._eveningDestUntil = 0;
      if (!this.warmingUpIndoors && this.carryingCorpse) {
        this.carryingCorpse._warmRetreatCount = (this.carryingCorpse._warmRetreatCount || 0) + 1;
      }
      this.warmingUpIndoors = true;
      this._warmingUp = true;
      this._warmCommitUntil = world.tickCount + 36;
      if (this.handleWarmthNeed(world, npcs, log)) {
        this._warmFailTicks = 0;
        return;
      }
      this._warmFailTicks = (this._warmFailTicks || 0) + 1;
      if (this._warmFailTicks >= 12) {
        this.warmingUpIndoors = false;
        this._warmFailTicks = 0;
      }
    }

    // 0e. v1.1.2 Journey-Until-Arrival Commitment: hold active travel paths until arrival (only pre-empted by emergencies above!)
    if (this.journeyLock) {
      if (this.stepCommittedJourney(world)) return;
    }

    // Free a hand slot if hungry with zero carried food so logs/stone/ore never deadlock eating!
    if (this.hunger < Math.max(24, prof.eatThreshold, this.geniusRole ? 42 : 0) && countEdibleFood(this.inventory) === 0 && this.freeCarrySpace() <= 0) {
      if (this.inventory.wood > 0) this.inventory.wood--;
      else if (this.inventory.stone > 0) this.inventory.stone--;
      else if ((this.inventory.ore || 0) > 0) this.inventory.ore--;
    }

    // 1. Eat if hungry (v1.9.0b Class-Stratified Diets: Main Cast prefers Smoked Meat/Grain/Rations; Commonfolk eats Berries/Rations first!)
    const eatThreshold = this.getMealBreakFloor(world, npcs, 'eat');
    if (this.hunger < eatThreshold) {
      if (this.consumeCarriedMeal(world, sit, false)) return;
      if (this.withdrawFoodFromStorage(world)) return;
    }

    // 1a. v1.8.0a Civic Remedies: apply/draw Poultice (<=65% HP), Calming Draught (<=32 psyche), or Frostward Tonic (sub-zero chill)!
    if (this.tryUseOrDrawRemedy && this.tryUseOrDrawRemedy(world, npcs, log)) return;

    // 1b. Secret Double-Life Bloodthirsty Hunt, Premeditated Unwitnessed Murder (or Psyche Snap!) & Pyromaniac Arson!
    const canKill = !this.hasTrait('pacifist') && !this.hasTrait('coward') && !(this.geniusRole && !this.isBornCorruptGenius());
    if (stage === 'Adult' && canKill && this.murderCooldown <= 0) {
      if (this.hasTrait('bloodthirsty') && !this.isBloodlustSated(world) && this.darkUrge >= 0.85 && this.warmth > 28 && this.hunger > 25) {
        if (this.tryBloodthirstyHunt(world, npcs, log)) return;
      }
      const canSnapFromPsyche = (this.psyche !== undefined ? this.psyche : 80) < 20;
      if (this.hasTrait('vengeful') || canSnapFromPsyche || (this.dna.aggression > 0.62 && this.dna.empathy < 0.38)) {
        if (this.tryPremeditatedMurder(world, npcs, log)) return;
      }
    }
    if (stage !== 'Child' && this.hasTrait('pyromaniac') && !this.isBloodlustSated(world) && this.pyroUrge >= 0.85 && this._specialCd <= 0 &&
        world.weather !== 'Rain' && world.weather !== 'Snow' && this.warmth > 28 && this.hunger > 26) {
      if (this.tryPyromaniacArson(world, npcs, log)) return;
    }

    // 1c. Desperation Theft / Raid (strictly gated at hunger < 25 so fed villagers never trigger desperation_raid)
    if (stage === 'Adult' && canKill && this.hunger < 25 && (this.hasTrait('covetous') || (this.dna.aggression - this.dna.empathy > 0.15))) {
      const easyBush = this.findNearestReachableTile(world, T.BERRY_BUSH, 7, (t) => t.berries > 0);
      if (!easyBush) {
        if (this.tryDesperationCrime(world, npcs, log)) return;
      }
    }

    // 1d. Clean-Traited Genius Rational Composure Rest (low Psyche causes exhausted rest, never murder!)
    if (this.geniusRole && !this.isBornCorruptGenius() &&
        ((this.psyche !== undefined ? this.psyche : 80) < 20 || world.tickCount < (this._mentallyExhaustedUntil || 0))) {
      if ((this.psyche !== undefined ? this.psyche : 80) < 20) {
        this._mentallyExhaustedUntil = Math.max(this._mentallyExhaustedUntil || 0, world.tickCount + 95);
      } else if ((this.psyche !== undefined ? this.psyche : 80) >= 38) {
        this._mentallyExhaustedUntil = 0;
      }
      if (world.tickCount < (this._mentallyExhaustedUntil || 0)) {
        const homeDest = this.findHomeTile ? this.findHomeTile(world, 'sleep') : null;
        if (homeDest && (this.x !== homeDest.x || this.y !== homeDest.y)) {
          if (this.moveToward(world, homeDest.x, homeDest.y)) {
            this.action = 'Mentally Exhausted (heading to rest)';
            return;
          }
        }
        this.adjustPsyche(0.24);
        this.energy = Math.min(100, this.energy + 0.30);
        this.action = 'Mentally Exhausted (resting mind)';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return;
      }
    }

    // 1e. v1.4.0 Non-Lethal Duty Burnout Leave for honest Watchmen & Wardens (prevents occupational low-Psyche snaps!)
    if (stage !== 'Child' && this.isDutyHardenedNonSnapper(world) &&
        ((this.psyche !== undefined ? this.psyche : 72) < 15 || world.tickCount < (this._dutyBurnoutUntil || 0))) {
      if (world.tickCount >= (this._dutyBurnoutUntil || 0)) {
        this._dutyBurnoutUntil = world.tickCount + 200;
        this.patrolTarget = null;
        this._huntingExileId = 0;
        this._huntingExileUntil = 0;
        this.investigatingTimer = 0;
        if (this._errandDomain === 'dusk_lamps') this.clearWorkErrand('dusk_lamps');
        this.addJournal(world, 'Took Duty Burnout Leave to decompress by home hearth');
        this.say('Heavy nights on watch... stepping off duty to decompress by the hearth.', 'thought', true, 'Guard took Duty Burnout Leave!');
      }
      const restSpot = (this.homeRoomId > 0 && this.findHomeTile)
        ? (this.findHomeTile(world, 'hearth') || this.findHomeTile(world, 'shelter'))
        : (this.findNearestReachableTile(world, T.HEARTH, 22, (t) => world.isFireLit ? world.isFireLit(t) : t.fuel > 0) ||
           this.findNearestReachableTile(world, T.CAMPFIRE, 18, (t) => world.isFireLit ? world.isFireLit(t) : t.fuel > 0));
      if (restSpot && (Math.abs(restSpot.x - this.x) + Math.abs(restSpot.y - this.y) > 2)) {
        if (this.moveToward(world, restSpot.x, restSpot.y)) {
          this.action = 'Decompressing by home hearth';
          return;
        }
      }
      this.adjustPsyche(0.13, 'hearth_rest');
      this.energy = Math.min(100, this.energy + 0.25);
      this.action = 'Decompressing by home hearth';
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return;
    }

    // 2. Seek Warmth with Sticky _warmingTarget Lock until warmth >= warmExitTarget (prevents hypothermia ping-pong!)
    // Active evening Mead Hall destination lock holds down to warmth >= 26 since the Mead Hall itself is an indoor heated room!
    const lockedToWarmTavern = Boolean(
      world.tavern && world.tavernEstateId > 0 && world.hour >= 17.5 && world.hour < 23.0 &&
      ((this._actLockDomain === 'tavern' && world.tickCount < this._actLockUntil) || world.tickCount < (this._tavernVisitUntil || 0)) &&
      !(world.estateHasBloodiedCorpse && !this.hasTrait('bloodthirsty') && world.estateHasBloodiedCorpse(world.tavernEstateId))
    );
    const warmthThreshold = lockedToWarmTavern ? Math.min(prof.warmthThreshold, 26) : prof.warmthThreshold;
    const insideWarmTavernNow = Boolean(lockedToWarmTavern && world.isInsideTavern && world.isInsideTavern(this.x, this.y));
    const fullWarmTarget = Math.max(warmExitTarget, 78);
    if (this.hunger >= 15 && this.warmth < warmthThreshold) {
      if (!this._warmingUp) {
        this._warmingUp = true;
        this._warmCommitUntil = world.tickCount + 34;
        this.exitTarget = null;
        if (this.warmth < 26) this.clearActivityLock('tavern');
      }
      if (this.warmth <= 30 || (this.carryingCorpse && this.warmth <= 38 && (world.weather === 'Snow' || world.ambientTemp < 0))) {
        if (!this.warmingUpIndoors && this.carryingCorpse) {
          this.carryingCorpse._warmRetreatCount = (this.carryingCorpse._warmRetreatCount || 0) + 1;
        }
        this.warmingUpIndoors = true;
      }
    } else if (this.warmth >= fullWarmTarget || (insideWarmTavernNow && this.warmth >= 30 && !this.warmingUpIndoors) || this.hunger < 15) {
      this._warmingUp = false;
      if (this.warmth >= warmExitTarget || this.hunger < 15) {
        this.warmingUpIndoors = false;
        this._warmFailTicks = 0;
      }
      this._warmingTarget = null;
      if (this.clearStaleWarmingAction) this.clearStaleWarmingAction();
    }
    if (this.warmingUpIndoors && this.warmth < warmExitTarget && !hasWarmupEmergency) {
      this._warmingUp = true;
    }
    const deliveringGaolRation = Boolean(
      world.gaol && world.gaolEstateId > 0 &&
      ((this._errandDomain === 'gaol_custody' && world.tickCount < this._errandUntil) ||
       this._gaolRationTargetId > 0)
    );
    const securingCrimeSceneNow = (this.calling === 'Watchman' || this.geniusRole === 'Sleuth') && Boolean(
      (this.patrolTarget && this.patrolTarget.dispatchKind === 'crime_scene') ||
      (this._activeIntentTag === 'investigate_crime' && world.activeCases && world.activeCases.length > 0)
    );
    if (this._warmingUp && this.hunger >= 15 && (!(deliveringGaolRation || securingCrimeSceneNow) || this.warmth < 30 || (this.warmingUpIndoors && this.warmth < warmExitTarget))) {
      if (this.handleWarmthNeed(world, npcs, log)) {
        this._warmFailTicks = 0;
        return;
      }
      if (this.warmingUpIndoors && this.warmth < warmExitTarget) {
        this._warmFailTicks = (this._warmFailTicks || 0) + 1;
        if (this._warmFailTicks >= 12) {
          this.warmingUpIndoors = false;
          this._warmFailTicks = 0;
        }
      }
    }
    if (this._warmthRetreatLock) {
      if (this.warmth >= warmExitTarget || this.hunger < 15 || this.combatTargetId > 0 || (this.hasUncontrolledFireNear && this.hasUncontrolledFireNear(world, 2))) {
        this._warmthRetreatLock = false;
      } else if (!sit.dangerNearby) {
        if (this.homeRoomId > 0 && this.stepIndoorHomeLife(world, npcs, log)) return;
        if (this.handleWarmthNeed(world, npcs, log)) {
          this._warmFailTicks = 0;
          return;
        }
        this._warmFailTicks = (this._warmFailTicks || 0) + 1;
        if (this._warmFailTicks >= 12) {
          this._warmthRetreatLock = false;
          this._warmFailTicks = 0;
        }
      }
    }

    // 2.0b Continue an active indoor->outdoor doorway exit commitment until cleanly outside (!isIndoors && !== WOOD_DOOR)!
    if (this.exitTarget) {
      if (world.tickCount >= this.exitTarget.expireTick ||
          (!curTile.isIndoors && !Sim.isAnyDoorTile(curTile.type)) ||
          (this.x === this.exitTarget.x && this.y === this.exitTarget.y)) {
        this.exitTarget = null;
      } else if (this.moveToward(world, this.exitTarget.x, this.exitTarget.y)) {
        this.action = (this.exitTarget && this.exitTarget.label) || 'Stepping outside';
        return;
      } else {
        this.exitTarget = null;
      }
    }

    // 2.0c v1.2.1 Sticky >= 120-Tick Action Commitments (hold ledger crafting, harvest hauling, lamp-relighting, partner-joining & Council lobbying until completed!)
    if (stage !== 'Child' && this.hunger > 22 && !(this.warmingUpIndoors && this.warmth < warmExitTarget) && (this._matPickupKey || world.tickCount < this._errandUntil || world.tickCount < (this._harvestHaulLockedUntil || 0))) {
      if (this._matPickupKey && this.warmth >= 28 && !sit.dangerNearby && this.stepCommittedMaterialPickup && this.stepCommittedMaterialPickup(world)) {
        return;
      }
      if (this._errandDomain === 'camp_storage' && world.tickCount < this._errandUntil &&
          this.hunger > 30 && this.warmth > 28 && !sit.dangerNearby &&
          this.handleStorageAndPreservation && this.handleStorageAndPreservation(world, log, false)) {
        return;
      }
      const isDarkCorrupt = this.isBornCorruptGenius() || this.hasRedDarkTrait();
      const urgentDarkUrge = isDarkCorrupt && ((this.darkUrge || 0) >= 0.78 || (this.pyroUrge || 0) >= 0.78);
      const darkYieldLedger = isDarkCorrupt &&
        ((this.getDailyPhase(world) === 'night' && this.isNightCurfewBreaker && this.isNightCurfewBreaker(world)) || urgentDarkUrge);
      if (this._errandDomain === 'eureka_ledger' && !darkYieldLedger && this.hunger > 30 && this.warmth > 28 && !sit.dangerNearby &&
          this.tryCraftEurekaLedgerDesk && this.tryCraftEurekaLedgerDesk(world, npcs, log)) {
        return;
      }
      if (this._errandDomain === 'morgue_slab' && !darkYieldLedger && this.hunger > 30 && this.warmth > 28 && !sit.dangerNearby &&
          this.tryCraftMorgueSlab && this.tryCraftMorgueSlab(world, npcs, log)) {
        return;
      }
      if ((this._errandDomain === 'harvest_haul' || world.tickCount < (this._harvestHaulLockedUntil || 0)) && !urgentDarkUrge &&
          this.tryDepositCultivatorHarvest && this.tryDepositCultivatorHarvest(world)) {
        return;
      }
      if (this._errandDomain === 'depot_haul' && !urgentDarkUrge && this.hunger > 28 && this.warmth > 28 &&
          this._errandStruct && this.depositMaterialToDepot &&
          this.depositMaterialToDepot(world, this._errandStruct, 1, 14, 48)) {
        return;
      }
      if (this._errandDomain === 'dusk_lamps' && this.tryRelightDuskLamps && this.tryRelightDuskLamps(world)) {
        return;
      }
      if (this._errandDomain === 'partner_hearth') {
        if (this.isSleepHour(world)) {
          this.clearWorkErrand('partner_hearth');
          this._reproWalkUntil = 0;
        } else if (this.tryReproduce(world, npcs, log)) {
          return;
        }
      }
      if (this._errandDomain === 'council_lobby') {
        if (this.getDailyPhase(world) === 'night' || this.hunger < 45 || this.warmth < 50) {
          this._lobbyTargetId = 0;
          this._lobbyUntil = 0;
          this._lobbyIssue = null;
          this.clearWorkErrand('council_lobby');
        } else if (this.tryLobbyCouncilOfficial &&
            this.tryLobbyCouncilOfficial(world, npcs, log, prof.mode === 'tier3_fanatic')) {
          return;
        }
      }
      if (this._errandDomain === 'gaol_custody' && this.warmth >= 30 &&
          this.tryDeliverPrisonerRation && this.tryDeliverPrisonerRation(world, npcs, log)) {
        return;
      }
      if (this._errandDomain === 'gaol_counsel' && this.tryCounselPrisoner && this.tryCounselPrisoner(world, npcs, log)) {
        return;
      }
      if (this._errandDomain === 'feud_mediation' && this.tryMediateNeighborFeud && this.tryMediateNeighborFeud(world, npcs, log)) {
        return;
      }
      if (this._errandDomain === 'family_care' && this.hunger > 38 && this.warmth > 36 &&
          this.tryCaregiveFamily(world, npcs, log)) {
        if (this._didStationaryWork) this.clearWorkErrand('family_care');
        return;
      }
      if (this._errandDomain === 'home_furnish' && this.hunger > 42 && this.warmth > 40 &&
          this.maintainAndFurnishHome(world, npcs, log)) {
        return;
      }
      if (this._errandDomain === 'light_repair') {
        if (this.hunger > 52 && this.warmth > 48 && world.hour < 17.5) {
          if (this.stepLightMaintenance(world, log)) return;
        } else {
          this.clearWorkErrand('light_repair');
        }
      }
    }

    // 2a. Healer & Pacifist Wound-Binding (+ Caretaker / Loyal Duty-Guardian Emergency Override down to ~24 vitals!)
    if (this.healTargetId > 0) {
      const hTarget = npcs[this.healTargetId - 1];
      if (!hTarget || hTarget.isOffMapOrOut(world) || (hTarget.isImprisoned && !(world.gaol && this.calling === 'Healer'))) {
        this.healTargetId = 0;
        this.healLockUntil = 0;
      }
    }
    const activeHealLock = this.healTargetId > 0 && world.tickCount < (this.healLockUntil || 0);
    const minHealerHunger = prof.mode === 'duty_guardian' ? 22 : 48;
    const minHealerWarmth = prof.mode === 'duty_guardian' ? 22 : 45;
    const hasInjuredSwornPartner = Boolean(this.bondStage === 3 && this.partnerId > 0 && npcs[this.partnerId - 1] && npcs[this.partnerId - 1].alive && npcs[this.partnerId - 1].hp < (npcs[this.partnerId - 1].maxHp || 100) * 0.85);
    if (stage !== 'Child' && (this.calling === 'Healer' || this.hasTrait('pacifist') || (this.hasTrait('caretaker') && hasInjuredSwornPartner)) &&
        (activeHealLock || !this._justArrivedAction) && this.hunger > minHealerHunger && this.warmth > minHealerWarmth) {
      if (this.tryHealWounded(world, npcs, log)) return;
    }
    if (prof.mode === 'duty_guardian' && this.tryDeliverPrisonerRation &&
        (!this.hasActiveWorkErrand(world) || this._errandDomain === 'gaol_custody') &&
        this.tryDeliverPrisonerRation(world, npcs, log)) {
      return;
    }

    // 2b. Caretaker / Healer Orphan Adoption & Active Family/Elder Caregiving (do not hijack arrival tick or active build errand!)
    // v3.4.2: Honor active food delivery lock ahead of fish traps / piers / chores unless emergency overrides
    if (this._foodDeliveryTargetId > 0) {
      const foodDelivEmerg = this.hp < 35 || this.hunger < 25 || this.warmth < 20 || this.combatTargetId > 0 || (sit && sit.dangerNearby);
      if (foodDelivEmerg) {
        this._foodDeliveryTargetId = 0;
        if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
        if (this._errandDomain === 'family_care' && this.clearWorkErrand) this.clearWorkErrand('family_care');
      } else {
        if ((this.tryCaregiveFamily && this.tryCaregiveFamily(world, npcs, log)) ||
            (this.tryGiftFood && this.tryGiftFood(world, npcs, log))) {
          if (!this._didStationaryWork && this.commitWorkErrand) this.commitWorkErrand(world, 'family_care', 90);
          return;
        }
        this._foodDeliveryTargetId = 0;
        if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
        if (this._errandDomain === 'family_care' && this.clearWorkErrand) this.clearWorkErrand('family_care');
      }
    }
    const personalFood = countEdibleFood(this.inventory);
    const isCaregiver = this.hasTrait('caretaker') || this.calling === 'Healer' || this.dna.empathy > 0.40 || (this.bondStage === 3 && this.partnerId > 0);
    if (stage === 'Adult' && (this.hasTrait('caretaker') || this.calling === 'Healer') && !this._justArrivedAction && this.homeRoomId > 0 && world.tickCount % 25 === this.id % 25) {
      if (this.tryAdoptOrphan(world, npcs, log)) return;
    }
    if (stage === 'Adult' && isCaregiver && !this._justArrivedAction && (!this.hasActiveWorkErrand(world) || this._errandDomain === 'family_care') &&
        !this.isSleepHour(world) && this.hunger > 55 && this.warmth > 48) {
      if (this.tryCaregiveFamily(world, npcs, log)) {
        if (!this._didStationaryWork) this.commitWorkErrand(world, 'family_care', 90);
        return;
      }
    }

    // 2c. High-Empathy / Ascetic Altruistic Food Gifting to hungry neighbors
    if (!this._justArrivedAction && !this.hasActiveWorkErrand(world) &&
        (this.dna.empathy > 0.55 || this.hasTrait('ascetic') || this.hasTrait('caretaker')) && personalFood >= 2 && this.hunger > 54) {
      if (this.tryGiftFood(world, npcs, log)) return;
    }

    // 3. Urgent Hunger (trait-warped; during Dusk/Night sleep windows avoid non-urgent field berry trips!)
    if (this.hunger < 25) {
      if (this._actLockDomain === 'tavern' || this._actLockDomain === 'dusk_hearth') {
        this.clearActivityLock();
      }
      this._tavernVisitUntil = 0;
      this._duskHearthCommitUntil = 0;
    }
    const activeTaskCommit = this.getActiveTaskCommit(world);
    const phaseNow = this.getDailyPhase(world);
    const sleepingWindowNow = (phaseNow === 'night' || this.isSleepHour(world)) && !this.isNightCurfewBreaker(world);
    const duskFieldBlocked = (phaseNow === 'dusk' && !this.canWorkFieldAtDusk(world)) || sleepingWindowNow;
    const forageSearchRad = stage === 'Child' ? 9 : (this.hunger < 28 ? 48 : (this.hasTrait('pathfinder') ? 32 : 24));
    const rawForageFloor = this.getMealBreakFloor(world, npcs, 'forage');
    const forageFloor = sleepingWindowNow ? Math.min(rawForageFloor, 30) : rawForageFloor;
    const onActiveWorkPost = world.tickCount < (this._workPostUntil || 0) ||
      (this._guardingVipId > 0 && world.tickCount < (this._guardShiftUntil || 0)) ||
      (phaseNow === 'day' && this.calling && this.calling !== 'Villager' && this.calling !== 'Provisioner' && this.hunger >= rawForageFloor + 6);
    const wantsPocketBuffer = !duskFieldBlocked && !onActiveWorkPost &&
                              prof.mode !== 'work_obsessive' && prof.mode !== 'tier3_fanatic' &&
                              !this.bridgeTarget && !this.homeProject && !this.hasActiveWorkErrand(world) &&
                              !this.hasActiveEveningLeisureLock(world) &&
                              activeTaskCommit !== 'haul_raw_fish' && activeTaskCommit !== 'bridge_repair' &&
                              !(this.hunger >= 62 && (this.hasTrait('master_mason') || this.calling === 'Mason')) &&
                              personalFood === 0 && this.freeCarrySpace() > 0 && sit.campFoodPerPerson < 6;
    if ((this.hunger < forageFloor && !(activeTaskCommit === 'haul_raw_fish' || activeTaskCommit === 'bridge_repair')) ||
        this.hunger < 25 || wantsPocketBuffer) {
      if (this.hunger < 40 && personalFood > 0) {
        if (this.consumeCarriedMeal(world, sit, false)) return;
        if (this.hunger < 25 && this.tryEmergencyEatFromInventory && this.tryEmergencyEatFromInventory(world, sit, false)) return;
      } else {
        if (this.withdrawFoodFromStorage(world)) return;
        const skipMainCastBerryFallback = !this.isCommonfolk && this.hunger > 42 &&
          !(world.season === 'Winter' && ((world.stats && world.stats.storedRations) || 0) <= 0) &&
          (this.inventory.berries || 0) >= 1 && !this.hasAccessibleHighTierFood(world);
        const skipForSnowOrFunWalk = this.hunger >= 20 && (
          this.warmingUpIndoors || this._warmthRetreatLock ||
          (this.shouldStaySheltered && this.shouldStaySheltered(world)) ||
          (world.weather === 'Snow' && this.warmth < 60) ||
          (this.hunger >= 25 && (this._funPropTargetId || 0) > 0 && world.tickCount < (this._funPropWalkUntil || 0))
        );
        if (!skipMainCastBerryFallback && !skipForSnowOrFunWalk && (!duskFieldBlocked || this.hunger < (sleepingWindowNow ? 30 : 45))) {
          if (this.seekAndHarvest(world, T.BERRY_BUSH, 'Foraging berries', log, stage === 'Child', forageSearchRad)) return;
        }
        if (stage === 'Adult' && canKill && this.hunger < 25 && (this.hasTrait('covetous') || (this.dna.aggression - this.dna.empathy > 0.15))) {
          if (this.tryDesperationCrime(world, npcs, log)) return;
        }
      }
    }

    // 3b. Childhood: stay near home/camp, shadow working Adults/Elders, and absorb mentorship!
    if (stage === 'Child') {
      this.stepChildhood(world, npcs, log);
      return;
    }

    // 3b5. v2.0.1 Civic Moot Hall physical voting sessions & in-hall Tribunal hearings
    if (stage !== 'Child' && world.activeVoteSession && !world.activeVoteSession.tallied &&
        this.stepMootHallVoting && this.stepMootHallVoting(world, npcs, log)) {
      return;
    }
    if (stage !== 'Child' && world.activeTribunalHearing &&
        this.stepTribunalAttendance && this.stepTribunalAttendance(world, npcs, log)) {
      return;
    }

    // 3c0. Emergency Firefighting: Quench Flask throws (Alchemist/Watchman), river bucket fallback (Watchman), & safe spark stomping
    if (stage !== 'Child' && !this.hasTrait('coward') && !this.hasTrait('pyromaniac') &&
        world.activeBlazes && world.activeBlazes.length > 0 &&
        (this.hp >= 65 || (this.hp >= 45 && (this.calling === 'Watchman' || (this.geniusRole === 'Alchemist' && this.hasQuenchFlask > 0))))) {
      if (this.tryDouseNearbyFire(world, npcs, log)) return;
    } else if (this.hasWaterBucket ||
               this.action === 'Hauling bucket to river for fire' ||
               this.action === 'Hauling bucket to Town Well for fire' ||
               this.action === 'Rushing water bucket to fire!') {
      this.tryDouseNearbyFire(world, npcs, log);
    }

    // 3c. Territorial Camp & Home Defense against trespassing raiders & banished outcasts (Paranoid & Watchmen stay vigilant!)
    if (stage === 'Adult' && !this.isExiled && !this.isImprisoned && this.checkInheritedEstateSquatter &&
        this.checkInheritedEstateSquatter(world, npcs, log)) {
      return;
    }
    if (activeTaskCommit === 'haul_raw_fish') {
      if (this.tryProcessRawGame && this.tryProcessRawGame(world, log)) return;
      this.clearTaskCommit('haul_raw_fish');
    } else if (activeTaskCommit === 'bridge_repair') {
      if (this.stepBridgeMaintenanceAndConstruction && this.stepBridgeMaintenanceAndConstruction(world, npcs, log)) return;
      this.clearTaskCommit('bridge_repair');
    } else if (activeTaskCommit === 'stash_berries') {
      const stashYieldsToShelter =
        (world.weather === 'Rain' && (this._rainShelterUntil || 0) > world.tickCount) ||
        Boolean(this._warmthRetreatLock || this.warmingUpIndoors) ||
        /^(Tending cemetery graves|Preparing burial|Heading home out of the rain|Heading to tend indoor hearth)/i.test(this.action || '');
      if (!stashYieldsToShelter && world.tickCount >= (this._stashBerryCooldownUntil || 0) &&
          (this.inventory.berries || 0) >= 2 && this.hp >= 35 && this.hunger >= 25 && this.warmth >= 20 &&
          this.combatTargetId === 0 && !(this.situation && this.situation.dangerNearby) &&
          this.handleStorageAndPreservation && this.handleStorageAndPreservation(world, log)) {
        return;
      }
      this.clearTaskCommit('stash_berries');
      this._stashBerryCooldownUntil = Math.max(this._stashBerryCooldownUntil || 0, world.tickCount + 45);
    } else if (activeTaskCommit === 'forage_berry') {
      if (this.freeCarrySpace() > 0 && (this.inventory.berries || 0) < 5 && world.season !== 'Winter' && this.seekAndHarvest &&
          this.seekAndHarvest(world, T.BERRY_BUSH, this._taskCommitLabel || 'Foraging berries', log, false, this.isCommonfolk ? 14 : 24)) {
        return;
      }
      this.clearTaskCommit('forage_berry');
    } else if (activeTaskCommit === 'gaol_ration') {
      if (this.tryDeliverPrisonerRation && this.tryDeliverPrisonerRation(world, npcs, log)) return;
      this.clearTaskCommit('gaol_ration');
    } else if (activeTaskCommit === 'boarding_hall_build') {
      if (this.tryBuildOrJoinBoardingHall && this.tryBuildOrJoinBoardingHall(world, npcs, log)) return;
      this.clearTaskCommit('boarding_hall_build');
    } else if (activeTaskCommit === 'curing_fire_build') {
      if (this.handleStorageAndPreservation && this.handleStorageAndPreservation(world, log, false)) return;
      this.clearTaskCommit('curing_fire_build');
    } else if (activeTaskCommit === 'food_delivery') {
      if ((this.tryCaregiveFamily && this.tryCaregiveFamily(world, npcs, log)) ||
          (this.tryGiftFood && this.tryGiftFood(world, npcs, log))) {
        return;
      }
      this.clearTaskCommit('food_delivery');
    } else if (activeTaskCommit === 'market_browse' || activeTaskCommit === 'browse_merchant') {
      if (this.stepMarketDayVisit && this.stepMarketDayVisit(world, npcs, log)) return;
      this.clearTaskCommit(activeTaskCommit);
    } else if (activeTaskCommit === 'build_hearth') {
      if (this.homeRoomId > 0 && this.maintainAndFurnishHome && this.maintainAndFurnishHome(world, npcs, log)) return;
      this.clearTaskCommit('build_hearth');
    } else if (activeTaskCommit === 'install_formulary_desk') {
      if (this.geniusRole === 'Alchemist' && this.stepAlchemistDuty && this.stepAlchemistDuty(world, npcs, log)) return;
      this.clearTaskCommit('install_formulary_desk');
    } else if (activeTaskCommit === 'bloomery_stage') {
      if (this.geniusRole === 'Blacksmith' && this.stepBlacksmithDuty && this.stepBlacksmithDuty(world, npcs, log)) return;
      this.clearTaskCommit('bloomery_stage');
    }
    // v2.5.2: Occupied Oak Pillory spectacle — keep active jeer/tomato lock & divert nearby free villagers!
    if (stage !== 'Child' && !this.isExiled && !this.isImprisoned && !this.inPillory &&
        !sit.dangerNearby && world._pillories && world._pillories.length > 0 && this.tryThrowTomatoAtPillory) {
      const hasJeerLock = this._actLockDomain === 'pillory_jeer' && world.tickCount < (this._actLockUntil || 0);
      if (hasJeerLock && this.hunger >= 30 && this.warmth >= 30) {
        if (this.tryThrowTomatoAtPillory(world, npcs, log)) return;
      } else if (!activeTaskCommit && !this.hasActiveWorkErrand(world) && !this.homeProject && !this.bridgeTarget &&
                 world.hour >= 8.0 && world.hour < 20.0 && this.hunger >= 45 && this.warmth >= 42) {
        if (this.tryThrowTomatoAtPillory(world, npcs, log)) return;
      }
    }
    // v2.8.14: Plaza "Market Call" capped leisure override (max 4 concurrent shoppers, never preempts survival/critical work)
    if (stage !== 'Child' && !this.isExiled && !this.isImprisoned && !this.inPillory && !this.isCondemned &&
        !sit.dangerNearby && !activeTaskCommit && !this.hasActiveWorkErrand(world) && !this.homeProject && !this.bridgeTarget &&
        world.marketDay && world.marketDay.active && world.marketDay.phase === 'open' &&
        this.hunger >= 45 && this.warmth >= 42 && this.hp >= 55 &&
        !this.onCd(Sim.CD.MARKET_VISIT, world.tickCount)) {
      if (this.stepMarketDayVisit && this.stepMarketDayVisit(world, npcs, log)) return;
    }
    // v2.8.18: Strictly gated player-triggered Shiny Coin pickup & Town Decree nudges (ZERO cost when inactive!)
    if ((world._activeDroppedCoinCount || 0) > 0 &&
        stage !== 'Child' && !this.isExiled && !this.isImprisoned && !this.inPillory && !this.isCondemned &&
        !sit.dangerNearby && !activeTaskCommit && !this.hasActiveWorkErrand(world) && !this.homeProject && !this.bridgeTarget &&
        this.hunger >= 40 && this.warmth >= 38 && this.hp >= 50) {
      if (this.stepDroppedCoinSeek && this.stepDroppedCoinSeek(world, npcs, log)) return;
    }
    if (world.playerDecrees && (world.tickCount < (world.playerDecrees.tavernRoundUntil || 0) || world.tickCount < (world.playerDecrees.plazaBellUntil || 0)) &&
        stage !== 'Child' && !this.isExiled && !this.isImprisoned && !this.inPillory && !this.isCondemned &&
        !sit.dangerNearby && !activeTaskCommit && !this.hasActiveWorkErrand(world) && !this.homeProject && !this.bridgeTarget &&
        this.hunger >= 42 && this.warmth >= 38 && this.hp >= 55) {
      if (this.stepPlayerDecreeNudge && this.stepPlayerDecreeNudge(world, npcs, log)) return;
    }
    const guardsPerimeter = !this.hasTrait('pacifist') && !this.hasTrait('coward') &&
      (this.calling === 'Watchman' || this.hasTrait('paranoid') || this.homeRoomId > 0 || this.dna.aggression > 0.45 || world.activeCases.length > 0 || world.stats.exiles > 0);
    if (stage === 'Adult' && !this.isExiled && this.hp > 50 && guardsPerimeter) {
      if (this.checkCampTrespassers(world, npcs, log)) return;
    }

    // 3c2. Vengeance / Bloodthirsty Ambush Check when well-fed killer spots target alone in the wilds!
    if (stage === 'Adult' && canKill && this.murderCooldown <= 0) {
      if (this.hasTrait('vengeful') || (this.dna.aggression > 0.62 && this.dna.empathy < 0.38)) {
        if (this.tryPremeditatedMurder(world, npcs, log)) return;
      }
    }

    // 3c3. Forensic Crime-Scene Investigators (Sleuth, Gravetender, Inquisitors, Watchmen, Elders, & High-Caution Adults!)
    let hasOwnUnscrubbedCase = false;
    if (this.calling === 'Gravetender' && world.activeCases && world.activeCases.length > 0 && this.myMurderCases) {
      for (let ci = 0; ci < world.activeCases.length; ci++) {
        const ac = world.activeCases[ci];
        if (ac && !ac.resolved && !ac.examinedByWatchOrSleuth && !ac.scrubbedByGravetender && this.myMurderCases[ac.id]) {
          hasOwnUnscrubbedCase = true;
          break;
        }
      }
    }
    const isInvestigator = this.geniusRole === 'Sleuth' || this.calling === 'Gravetender' ||
                           this.hasTrait('inquisitor') || this.calling === 'Watchman' || stage === 'Elder' || this.dna.caution > 0.60;
    const hasUrgentSceneDispatch = (this.calling === 'Watchman' || this.geniusRole === 'Sleuth') && Boolean(
      (this.patrolTarget && this.patrolTarget.dispatchKind === 'crime_scene') ||
      (world.activeCases && world.activeCases.some((ac) => {
        if (!ac || ac.resolved || ac.crimeType === 'arson') return false;
        const lcs = world.getCorpseRecordByCaseId ? world.getCorpseRecordByCaseId(ac.id) : null;
        const stg = (lcs && lcs.custodyStage) || ac.custodyStage || '';
        return stg === 'reported' || stg === 'scene_secured';
      }))
    );
    if (world.activeCases.length > 0 && isInvestigator &&
        (((hasOwnUnscrubbedCase || hasUrgentSceneDispatch) && this.hunger >= 32 && this.warmth >= 30) ||
         (this.hunger > 44 && this.warmth > 42 && world.tickCount >= (this._dutyBurnoutUntil || 0)))) {
      if (this.stepInvestigateMurder(world, npcs, log)) return;
    }

    // 3d. Grief, Funeral Attendance & Memorial Cairn Raising for a fallen loved one
    if (world.activeFuneral && world.tickCount < world.activeFuneral.untilTick &&
        this.hunger > 42 && this.warmth > 38 && this.combatTargetId <= 0 &&
        this._attendedFuneralName !== world.activeFuneral.victimName) {
      const af = world.activeFuneral;
      const isKinOrPriest = this.calling === 'Hearth Priest' ||
        (this.griefTimer > 0 && this.griefTargetName === af.victimName);
      const fd = Math.abs(af.x - this.x) + Math.abs(af.y - this.y);
      if (isKinOrPriest && fd <= 24) {
        if (fd <= 3) {
          this._attendedFuneralName = af.victimName;
          this.adjustPsyche(6);
          if (this.griefTimer > 0) this.griefTimer = Math.max(0, this.griefTimer - 75);
          this.action = `Attending ${af.victimName}'s burial`;
          this._didStationaryWork = true;
          this.say(this.calling === 'Hearth Priest' ? `Light guard ${af.victimName}'s soul.` : `Farewell, ${af.victimName}...`, 'social', true, 'Attended a burial procession.');
          this.moveCooldown = 6;
          return;
        }
        if (this.moveToward(world, af.x, af.y)) {
          this.action = `Attending ${af.victimName}'s burial`;
          return;
        }
      }
    }
    if (this.pendingMemorial && this.hunger > 48 && this.warmth > 45) {
      if (this.stepGriefAndMemorial(world, npcs, log)) return;
    }

    // 3e. v1.3.1 Firm 3-Phase Schedule Enforcement + Trait Breakers
    const dailyPhase = this.getDailyPhase(world);
    const isSlothOrGluttonBreak = (this.hasTrait('slothful') || this.hasTrait('glutton')) &&
      (world.tickCount < (this._dayBreakUntil || 0) ||
       (dailyPhase === 'day' && !this.hasActiveWorkErrand(world) && !sit.dangerNearby &&
        world.tickCount >= (this._dayBreakCooldownUntil || 0) && this.hunger > 45 && this.warmth > 45 && Math.random() < 0.08));
    if (isSlothOrGluttonBreak && dailyPhase === 'day') {
      if (world.tickCount >= (this._dayBreakUntil || 0)) {
        this._dayBreakUntil = world.tickCount + 85;
        this._dayBreakCooldownUntil = world.tickCount + 260;
      }
      if (this.hasTrait('glutton') && countEdibleFood(this.inventory) === 0 && this.withdrawFoodFromStorage(world)) {
        this.action = 'Taking an extra meal break';
        return;
      }
      if (sit.hasHome && this.stepIndoorHomeLife(world, npcs, log)) {
        this.action = this.hasTrait('glutton') ? 'Taking an extra meal break' : 'Sneaking a midday rest break';
        return;
      }
    }

    if (this._actLockDomain === 'remedy_fetch') {
      if (world.tickCount < (this._actLockUntil || 0)) {
        if (!this.hasLifeSafetyEmergency(world, sit) && this.tryUseOrDrawRemedy &&
            this.tryUseOrDrawRemedy(world, npcs, log)) {
          return;
        }
      } else {
        this.clearActivityLock('remedy_fetch');
        this._remedyFetchItem = '';
        this.extendCd(Sim.CD.REMEDY_FETCH, world.tickCount + 320);
      }
    }
    if (this._actLockDomain === 'curing_wood' && world.tickCount < (this._actLockUntil || 0) &&
        !this.hasLifeSafetyEmergency(world, sit) && this.hunger > 24 && this.warmth > 26 &&
        this.stepCommittedFirewoodErrand && this.stepCommittedFirewoodErrand(world, log)) {
      return;
    }
    if (this._actLockDomain === 'wild_hunt' && world.tickCount < (this._actLockUntil || 0) &&
        !this.hasLifeSafetyEmergency(world, sit) && this.hunger > 24 && this.warmth > 26 &&
        this.tryHuntWildGame && this.tryHuntWildGame(world, npcs, log)) {
      return;
    }
    if (this._actLockDomain === 'fishing' && world.tickCount < (this._actLockUntil || 0) &&
        !this.hasLifeSafetyEmergency(world, sit) && this.hunger > 24 && this.warmth > 26 &&
        this.tryGoFishing && this.tryGoFishing(world, npcs, log)) {
      return;
    }

    if (this._actLockDomain === 'cult_vigil') {
      if (world.tickCount < (this._actLockUntil || 0) &&
          !this.hasLifeSafetyEmergency(world, sit) && this.warmth >= 28 && this.hunger >= 26 &&
          this.stepCultVigil && this.stepCultVigil(world, npcs, log)) {
        return;
      }
      if (world.tickCount >= (this._actLockUntil || 0) || this.warmth < 28 || this.hunger < 26) {
        this.clearActivityLock('cult_vigil');
      }
    }
    if (this.societyId > 0 && this.societyType === 'cult' && world.hour >= 0 && world.hour < 4 &&
        !this.hasLifeSafetyEmergency(world, sit) && this.warmth >= 28 && this.hunger >= 26 &&
        this.stepCultVigil && this.stepCultVigil(world, npcs, log)) {
      return;
    }

    // Night Curfew (22:00-06:00) & Morning Sleep Catch-Up (Watchmen / Night Owls during early day)
    const inSleepWindow = this.isSleepHour(world);
    const curfewBreaker = this.isNightCurfewBreaker(world);
    if (dailyPhase === 'night' && this.hasTrait('paranoid') && this.homeRoomId > 0 && !sit.dangerNearby &&
        !this.patrolTarget && this.geniusRole !== 'Sleuth' &&
        world.tickCount >= (this._tavernVisitUntil || 0) && world.tickCount >= (this._leisureDwellUntil || 0) &&
        !this.hasActiveWorkErrand(world) &&
        this.hunger >= 40 && this.warmth >= 42 && !this.shouldStaySheltered(world)) {
      if (world.tickCount >= (this._nextParanoidCheckTick || 0) && world.tickCount >= (this._paranoidCheckUntil || 0)) {
        let ptx = -1;
        let pty = -1;
        for (let attempt = 0; attempt < 4; attempt++) {
          const cx = this.houseX + (attempt & 1 ? 2 : -2);
          const cy = this.houseY + (attempt & 2 ? 2 : -2);
          if (world.inBounds(cx, cy) && this.isPassableForPath(world.grid[cy][cx])) {
            ptx = cx;
            pty = cy;
            break;
          }
        }
        if (ptx >= 0) {
          this._paranoidTargetX = ptx;
          this._paranoidTargetY = pty;
          this._paranoidCheckUntil = world.tickCount + 45;
        } else {
          this._nextParanoidCheckTick = world.tickCount + 420;
        }
      }
      if (world.tickCount < (this._paranoidCheckUntil || 0)) {
        const px = this._paranoidTargetX;
        const py = this._paranoidTargetY;
        const pd = Math.abs(px - this.x) + Math.abs(py - this.y);
        if (pd <= 1 || !world.inBounds(px, py) || !this.isPassableForPath(world.grid[py][px])) {
          this._paranoidCheckUntil = 0;
          this._nextParanoidCheckTick = world.tickCount + 420;
        } else if (this.moveToward(world, px, py)) {
          this.action = 'Checking homestead perimeter [Paranoid]';
          return;
        } else {
          this._paranoidCheckUntil = 0;
          this._nextParanoidCheckTick = world.tickCount + 420;
        }
      }
    }
    const atLateTavern = Boolean(
      world.tavern && world.tavernEstateId > 0 && world.hour >= 17.5 && world.hour < 23.0 &&
      (this.calling === 'Tavernkeep' ||
       world.tickCount < (this._tavernVisitUntil || 0) ||
       (world.isInsideTavern && world.isInsideTavern(this.x, this.y)))
    );
    const mustCurfewSleep = !sit.dangerNearby && !this.bridgeTarget && !atLateTavern &&
      ((dailyPhase === 'night' && !curfewBreaker && this.hunger >= 30 && this.warmth >= 30) ||
       (inSleepWindow && !curfewBreaker && this.hunger >= 45 && this.warmth >= 48) ||
       (dailyPhase === 'day' && inSleepWindow && (this.calling === 'Watchman' || this.hasTrait('night_owl')) && this.hunger >= 48 && this.warmth >= 50));
    if (mustCurfewSleep) {
      if (sit.hasHome && (curTile.temp >= 10 || this.inventory.wood >= 1 || sit.hearthsFueled)) {
        if (this.stepNightSleep(world, npcs, log)) return;
      } else if (!sit.hasHome && (world.season !== 'Winter' || curTile.temp >= 14) && this.hunger >= 45 && this.warmth >= 48 &&
                 !this.hasUncontrolledFireNear(world, 4)) {
        if (Sim.isForbiddenSleepTile && Sim.isForbiddenSleepTile(curTile.type)) {
          const dirs = Sim.NPCHelpers.DIRS_4;
          for (let i = 0; i < 4; i++) {
            const nx = this.x + dirs[i][0];
            const ny = this.y + dirs[i][1];
            if (!world.inBounds(nx, ny)) continue;
            const nt = world.grid[ny][nx];
            if (!nt || nt.onFire || Sim.isForbiddenSleepTile(nt.type)) continue;
            if (!this.isPassableForPath(nt) || !this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
            this.commitFootstep(world, nx, ny, 1);
            this.action = 'Stepping off station to sleep';
            return;
          }
        } else {
          if (curTile && curTile.isIndoors && this.getSleepLocationLabel) {
            this.action = this.getSleepLocationLabel(world, curTile, curTile.type === T.BED);
          } else if (dailyPhase === 'day') {
            this.action = 'Catching morning sleep';
          } else {
            this.action = this.getSleepLocationLabel
              ? this.getSleepLocationLabel(world, curTile, false)
              : (this.hasControlledFireNear(world, 3) ? 'Resting quietly by night fire' : 'Resting quietly under the stars');
          }
          this.isSleeping = true;
          this.moveCooldown = 7;
          return;
        }
      }
    }

    const isAutumnPrep = world.season === 'Autumn';
    let secureFoodBar = isAutumnPrep ? 9.0 : 6.0;
    if (this.hasTrait('slothful')) secureFoodBar *= 0.60;
    else if (this.hasTrait('ascetic')) secureFoodBar *= 0.72;
    const minSecureHunger = this.hasTrait('slothful') ? 54 : 65;
    const isSecure = !this.isWorkObsessive() &&
                     sit.campFoodPerPerson >= secureFoodBar &&
                     this.hunger > minSecureHunger &&
                     sit.hearthsFueled &&
                     (!isAutumnPrep || this.inventory.wood >= 2 || this.hasTrait('slothful'));
    const inDuskWindow = dailyPhase === 'dusk';
    const rainyIndoorSurplus = Boolean(
      isSecure && curTile.isIndoors &&
      (world.weather === 'Rain' || world.weather === 'Snow' || world.season === 'Winter')
    );
    const allowSocialCivicNow = inDuskWindow || rainyIndoorSurplus || prof.allowMiddaySocial;

    // 3f0. v1.2.1 Tier-3 Fanatics & Obsessives: invert Tier-3 convictions ABOVE daytime chores (and let vitals dip into low-20s)!
    if (prof.mode === 'tier3_fanatic' && !sit.dangerNearby && !this.hasActiveWorkErrand(world)) {
      if (prof.label === 'Vengeful' && this.stepObsessiveVendettaStalk &&
          this.stepObsessiveVendettaStalk(world, npcs, log)) {
        return;
      }
      if (dailyPhase !== 'night' && this.hunger >= 45 && this.warmth >= 50 &&
          (prof.label === 'Zealot' || prof.label === 'Doomsayer' || prof.label === 'Silver-Tongued' || prof.label === 'Gossip') &&
          this.tryLobbyCouncilOfficial && this.tryLobbyCouncilOfficial(world, npcs, log, true)) {
        return;
      }
      if (prof.label === 'Homewrecker' && this.isMarriageEligible() && this.reproCooldown <= 0 &&
          this.tryCourtship(world, npcs, log)) {
        return;
      }
    }

    // 3f. Secret Dark Impulses & Turf-War Retaliation (Covetous pilfering, Pyromaniac arson, Poacher skimming, Midnight Feud Sabotage!)
    const arrivedTag = this._arrivedIntentTag || '';
    const arrivedForSneak = arrivedTag === 'sneak_pilfer' || arrivedTag === 'sneak_poach' ||
                            arrivedTag === 'sneak_arson' || arrivedTag === 'sneak_sabotage';
    if (stage === 'Adult' && this._specialCd <= 0 && !sit.dangerNearby && (!this._justArrivedAction || arrivedForSneak)) {
      if (this.societyId > 0 && !this.onCd(Sim.CD.SOCIETY, world.tickCount)) {
        if (this.tryRecruitSocietyMember && this.tryRecruitSocietyMember(world, npcs, log)) return;
        if (this.societyType === 'syndicate' && this.stepSyndicateDuty && this.stepSyndicateDuty(world, npcs, log)) return;
      }
      if (this.hasTrait('pyromaniac') && this.tryPyromaniacArson(world, npcs, log)) return;
      const blockedByLedgerCraft = this._errandDomain === 'eureka_ledger' && world.tickCount < this._errandUntil;
      if (!blockedByLedgerCraft) {
        if (this.isBornCorruptGenius() && this.geniusRole === 'Cultivator' && this.tryCorruptCultivatorSabotage && this.tryCorruptCultivatorSabotage(world, npcs, log)) return;
        if (this.isBornCorruptGenius() && this.geniusRole === 'Blacksmith' && this.tryCorruptBlacksmithSchemes && this.tryCorruptBlacksmithSchemes(world, npcs, log)) return;
        if (this.isBornCorruptGenius() && this.geniusRole === 'Alchemist' && this.tryCorruptAlchemistSchemes && this.tryCorruptAlchemistSchemes(world, npcs, log)) return;
        if ((this.inventory.poisonVial || 0) >= 1 && this.murderCooldown <= 0 && this.tryCovertPoisonAttack && this.tryCovertPoisonAttack(world, npcs, log)) return;
        if (this.tryTurfWarRetaliation(world, npcs, log)) return;
      }
      const allowPilferPoach = !this.hasActiveWorkErrand(world) ||
        ((this.isBornCorruptGenius() || this.hasRedDarkTrait()) && !blockedByLedgerCraft && (world.hour >= 17.5 || world.hour < 6.0));
      if (allowPilferPoach) {
        if (this.hasTrait('covetous') && this.freeCarrySpace() >= 2 &&
            (arrivedTag === 'sneak_pilfer' || Math.random() < 0.45) &&
            this.tryCovetousPilfer(world, npcs, log)) return;
        const poachReady = this.hasTrait('poacher') && this.calling !== 'Hunter' &&
          world.tickCount >= (this._crimeDeferUntil || 0);
        const poachNightWindow = world.hour >= 19.0 || world.hour < 6.0;
        if (poachReady && this.freeCarrySpace() >= 1 &&
            this.tryHuntWildGame && (this._actLockDomain === 'wild_hunt' || Math.random() < (poachNightWindow ? 0.70 : 0.28)) &&
            this.tryHuntWildGame(world, npcs, log)) return;
        if (poachReady && (poachNightWindow || personalFood < 3) && this.freeCarrySpace() >= 1 &&
            (arrivedTag === 'sneak_poach' || Math.random() < (poachNightWindow ? 0.65 : 0.40)) &&
            this.tryPoacherSkim(world, npcs, log)) return;
      }
    }

    // 3e. v1.1.5 Emergency Breached-Roof Recovery: if our occupied cottage lost perimeter walls/door to fire, rot, or sabotage,
    // seal our roof BEFORE building outdoor crates, crafting axes, or wandering off!
    if (stage !== 'Child' && !this.homeProject && this.savedHomeShells && this.savedHomeShells.length > 0 &&
        (!sit.hasHome || this.savedHomeShells.length > 1)) {
      this.tryStartDamagedHomeRepair(world, npcs, log);
    }
    if (stage !== 'Child' && this.homeProject && this.homeProject.isRepair && this.hunger > 45 && this.warmth > 42) {
      if (this.workOnHomeProject(world, npcs, log)) return;
    }

    // 3f. v1.5.0 / v2.8.16 Priority Eureka Ledger Desk crafting (above harvest_haul, leisure & routine stocking!)
    if (stage !== 'Child' && !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        this.hunger > 35 && this.warmth > 35 && this.homeRoomId > 0 &&
        (this.geniusRole === 'Sleuth' || (this.geniusRole === 'Cultivator' && (this.cultivatorHarvests || 0) >= 2)) &&
        this.tryCraftEurekaLedgerDesk && this.tryCraftEurekaLedgerDesk(world, npcs, log)) {
      return;
    }
    if (stage !== 'Child' && !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        this.hunger > 35 && this.warmth > 35 && this.homeRoomId > 0 &&
        this.geniusRole === 'Alchemist' && this.needsAlchemistFormularyDesk && this.needsAlchemistFormularyDesk(world, npcs) &&
        this.stepAlchemistDuty && this.stepAlchemistDuty(world, npcs, log)) {
      return;
    }

    // 3g. v1.5.2 Dedicated Eureka Specialist Priority (full-time Sleuth, Cultivator, Blacksmith & Alchemist workdays, incl. healthy Elders!)
    const geniusDutyFloor = this.getMealBreakFloor(world, npcs, 'genius_duty');
    if (stage !== 'Child' && !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        this.hunger >= geniusDutyFloor && this.warmth > 32) {
      if (this.homeProject && (this.homeProject.isWorkshopAnnex || (this.getActiveTaskCommit && this.getActiveTaskCommit(world) === 'hang_doorway')) &&
          this.workOnHomeProject && this.workOnHomeProject(world, npcs, log)) {
        return;
      }
      const deferLedgerFallback = this.shouldDeferLedgerFallbackIn3g(world, npcs);
      const eurekaOpts = { allowLedgerFallback: !deferLedgerFallback };
      if (this.geniusRole === 'Sleuth' && this.stepSleuthDuty && this.stepSleuthDuty(world, npcs, log, eurekaOpts)) {
        return;
      }
      if (this.geniusRole === 'Cultivator' &&
          (dailyPhase === 'day' || this.canWorkFieldAtDusk(world) || this.shouldStaySheltered(world)) &&
          this.stepCultivatorDuty && this.stepCultivatorDuty(world, npcs, log, eurekaOpts)) {
        return;
      }
      if (this.geniusRole === 'Blacksmith' && this.stepBlacksmithDuty && this.stepBlacksmithDuty(world, npcs, log, eurekaOpts)) {
        return;
      }
      if (this.geniusRole === 'Alchemist' && this._actLockDomain === 'poison_deal' && world.tickCount < (this._actLockUntil || 0) && this._poisonBuyerId > 0) {
        if (this.tryCorruptAlchemistSchemes && this.tryCorruptAlchemistSchemes(world, npcs, log)) return;
      }
      if (this.geniusRole === 'Alchemist' && this.stepAlchemistDuty && this.stepAlchemistDuty(world, npcs, log, eurekaOpts)) {
        return;
      }
    }

    // 3h. v1.6.0 Homeless Specialist Shelter Continuity: let homeless Day 1-3 specialists claim/build a roof first (unless on an active crime-scene or corpse-custody emergency!)
    const urgentHomelessCustody =
      (this.calling === 'Watchman' && this.patrolTarget && this.patrolTarget.dispatchKind === 'crime_scene') ||
      (this.calling === 'Gravetender' && world.hasPendingGravetenderDuty && world.hasPendingGravetenderDuty());
    if ((stage === 'Adult' || (stage === 'Elder' && Boolean(this.geniusRole))) && !sit.hasHome && !this.isCommonfolk && !this.isExiled && !urgentHomelessCustody &&
        this.calling && this.calling !== 'Villager' && this.calling !== 'Youth' && this.calling !== 'Drifter') {
      if (this.homeProject && this.workOnHomeProject(world, npcs, log)) return;
      if (!this.homeProject && this.homePlanCooldown <= 0) {
        if (this.tryClaimEmptyHome(world, npcs, log)) return;
        const campAnchor = this.findNearestReachableTile(world, T.HEARTH, 18, (t) => t.fuel > 0 || t.temp >= 20) ||
                           this.findNearestReachableTile(world, T.CAMPFIRE, 18);
        this.planHomeProject(world, npcs, campAnchor, log);
        if (this.homeProject && this.workOnHomeProject(world, npcs, log)) return;
      }
    }

    // 3h2. v1.7.5 Active Bridge Project Continuity: never let promoted Step 3i Calling anchors hijack an active river bridge span!
    if (stage !== 'Child' && this.bridgeTarget && !this.isExiled && !this.isImprisoned &&
        !sit.dangerNearby && this.hunger >= 36 && this.warmth >= 32) {
      if (this.workOnBridge(world, log)) return;
    }

    // 3h3. v3.2.0: Villager-to-Hunter crop-raid complaints (Cultivators & Grove Tenders get wider awareness)
    if (stage === 'Adult' && !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        this.hunger >= 30 && this.warmth >= 30 && this.calling !== 'Hunter' &&
        world._cropPlots && world._cropPlots.length > 0 &&
        this.stepCropRaidComplaint && this.stepCropRaidComplaint(world, npcs, log)) {
      return;
    }

    // 3i. v1.6.0 Promoted Calling Shift (100% — NO 62% skip roll! Runs ABOVE generic Step 4/5/7/8 grunt chores)
    const callingDutyFloor = this.getMealBreakFloor(world, npcs, 'calling_duty');
    const gtHasUrgentBody = this.calling === 'Gravetender' && Boolean(
      this.carryingCorpse || (world.hasPendingGravetenderDuty && world.hasPendingGravetenderDuty())
    );
    if (gtHasUrgentBody && this._errandDomain === 'cobble_road') {
      this.clearWorkErrand('cobble_road');
    }
    const notWarmingHold = !warmingUpHold && !this.warmingUpIndoors && !(this._warmingUp && this.warmth < warmExitTarget);
    if (stage === 'Adult' && !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        notWarmingHold && this.hunger >= callingDutyFloor && this.warmth > 36) {
      if (!this.geniusRole && !gtHasUrgentBody && world.hour >= 6.0 && world.hour < 17.5 && sit.hasHome && !this.homeProject &&
          !this.hasActiveWorkErrand(world) && !(this.shouldStaySheltered && this.shouldStaySheltered(world)) &&
          (this.hasTrait('master_mason') || (this.hasTrait('pathfinder') && world.hasAnyRiverBridge && !world.hasAnyRiverBridge())) &&
          this.stepBridgeMaintenanceAndConstruction && this.stepBridgeMaintenanceAndConstruction(world, npcs, log)) {
        return;
      }
    }
    if (stage === 'Adult' && !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        world.sectorCaucuses && this.stepSectorCaucusAttendance &&
        this.stepSectorCaucusAttendance(world, npcs, log)) {
      return;
    }
    const pendingGravetenderCustody = this.calling === 'Gravetender' && Boolean(
      this.carryingCorpse ||
      this.pendingMemorial ||
      (world.activeCases && world.activeCases.length > 0) ||
      (world.hasPendingGravetenderDuty && world.hasPendingGravetenderDuty())
    );
    const allowElderGtCustody = stage === 'Elder' && this.calling === 'Gravetender' && Boolean(this.carryingCorpse || pendingGravetenderCustody);
    if ((stage === 'Adult' || allowElderGtCustody) && !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        notWarmingHold && this.hunger >= callingDutyFloor && this.warmth > 36 &&
        this.calling && this.calling !== 'Villager' && this.calling !== 'Youth') {
      if (this.calling === 'Tavernkeep' && world.tavern && world.tavernEstateId > 0 &&
          world.hour >= 6.0 && world.hour < 23.0 &&
          this.hunger > ((world.tavernAle || 0) <= 4 ? 34 : 42) &&
          this.warmth > ((world.tavernAle || 0) <= 4 ? 34 : 40) &&
          !this.hasActiveWorkErrand(world) &&
          this.stepTavernkeepDuty && this.stepTavernkeepDuty(world, npcs, log)) {
        return;
      }
      const inDayCallingShift = world.hour >= 6.0 && world.hour < 17.5;
      // v3.5.2: Seated food/culture/security sector managers take periodic desk shifts at the Grand Guildhall
      if (world.guildhall && world.sectorManagers && this.stepSectorManagerOfficeShift) {
        let mySector = '';
        if (world.sectorManagers.food === this.id) mySector = 'food';
        else if (world.sectorManagers.culture === this.id) mySector = 'culture';
        else if (world.sectorManagers.security === this.id &&
                 !(world.watchDispatchUntil > world.tickCount) &&
                 !(this.patrolTarget && this.patrolTarget.dispatchKind === 'crime_scene')) mySector = 'security';
        if (mySector && this.stepSectorManagerOfficeShift(world, npcs, log, mySector)) {
          return;
        }
      }
      const offHourSpecialistUrgent =
        (this.calling === 'Watchman' && (!this.isSleepHour(world) || (world.watchDispatchUntil > world.tickCount))) ||
        (this.calling === 'Hunter' && (
          (this.inventory.rawMeat || 0) > 0 ||
          (this.inventory.rawHide || 0) > 0 ||
          (this._actLockDomain === 'wild_hunt' && world.tickCount < (this._actLockUntil || 0)) ||
          (world.watchDispatchKind === 'exile' && world.watchDispatchUntil > world.tickCount) ||
          (!this.isSleepHour(world) && (
            this._priorityHuntUntil > world.tickCount ||
            (world.hasActiveHunterComplaint && world.hasActiveHunterComplaint())
          ))
        )) ||
        (this.calling === 'Hearth Priest' && !this.isSleepHour(world)) ||
        (this.calling === 'Entertainer' && world.hour >= 17.5 && world.hour < 22.5 && world.tavern && world.tavern.exists) ||
        pendingGravetenderCustody ||
        (this.calling === 'Healer' && activeHealLock);
      if (this.calling !== 'Tavernkeep' && (inDayCallingShift || offHourSpecialistUrgent) &&
          this.stepCallingDuty(world, npcs, log)) {
        return;
      }
    }

    // 3i2. v3.0.0 / v3.1.2: All unspecialized Villagers (Commonfolk & graduated Main Cast) participate in the town hauling/quarrying pool!
    if (this.calling === 'Villager' && !this.geniusRole && stage !== 'Child' &&
        !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        !this.warmingUpIndoors &&
        !(this.shouldStaySheltered && this.shouldStaySheltered(world))) {
      if (this.isCommonfolk && this.homeRoomId <= 0 && (!world.boardingHalls || world.boardingHalls.length === 0) &&
          !world.boardingHallProject && this.tryBuildOrJoinBoardingHall &&
          this.tryBuildOrJoinBoardingHall(world, npcs, log)) {
        return;
      }
      if (this.stepCommonfolkLaborPool && this.stepCommonfolkLaborPool(world, npcs, log)) {
        return;
      }
    }

    // 3z. v2.1.2 Hold active [festive] decorator task commitment before chores/foraging preempt it
    if (this._actLockDomain === 'festive_decor' && world.tickCount < (this._actLockUntil || 0) &&
        !sit.dangerNearby && this.hunger >= 30 && this.warmth >= 30 &&
        this.stepFestiveDecorating && this.stepFestiveDecorating(world, npcs, log)) {
      return;
    }

    // 4. Food Preservation & Stockpiling Loop (Provisioners & Smokemasters keep working racks; Eureka geniuses, active quarry treks & evening leisure locks exempt unless pack nearly full!)
    const inActiveQuarryTrek = this._actLockDomain === 'quarry_trek' && world.tickCount < (this._actLockUntil || 0);
    const forcePreservation = this.calling === 'Provisioner' || this.hasTrait('smokemaster') ||
      (this.calling === 'Hunter' && ((this.inventory.rawMeat || 0) > 0 || (this.inventory.rawHide || 0) > 0));
    const holdEveningLeisure = this.hasActiveEveningLeisureLock(world) && this.freeCarrySpace() > 1 && !forcePreservation;
    if (!holdEveningLeisure && !inActiveQuarryTrek && !this.isEurekaChoreExempt(world) && this.handleStorageAndPreservation(world, log, isSecure && !forcePreservation)) return;

    // 4a. Retreat indoors into own enclosed home during storms or cold snaps with 180-tick Task Commitment Hysteresis!
    // v1.9.0d: Homeowners scrub post-lift bloodstained floorboards before shelter retreat so 1-room cabins recover cleanly!
    if (stage !== 'Child' && !this.isExiled && !this.isImprisoned && !sit.dangerNearby &&
        this.homeRoomId > 0 && this.tryScrubBloodstainedFloor &&
        this.tryScrubBloodstainedFloor(world, npcs, log)) {
      return;
    }
    if (this._actLockDomain === 'blood_shelter' && world.tickCount < (this._actLockUntil || 0) &&
        !this.hasLifeSafetyEmergency(world, sit) && this.seekAlternateShelterFromCorpse &&
        this.seekAlternateShelterFromCorpse(world, npcs, log, false)) {
      return;
    }
    const activeTavernLock = Boolean(
      world.tavern && world.tavernEstateId > 0 && world.hour >= 17.5 && world.hour < 23.0 &&
      ((this._actLockDomain === 'tavern' && world.tickCount < this._actLockUntil) ||
       world.tickCount < (this._tavernVisitUntil || 0) ||
       (world.isInsideTavern && world.isInsideTavern(this.x, this.y))) &&
      !(world.estateHasBloodiedCorpse && !this.hasTrait('bloodthirsty') && !this.hasTrait('cold_blooded') && world.estateHasBloodiedCorpse(world.tavernEstateId))
    );
    const busyWeatherProtected = this.hasActiveWorkErrand(world) ||
      activeTavernLock ||
      this._errandDomain === 'eureka_ledger' ||
      ((this._actLockDomain === 'quarry_trek' || this._actLockDomain === 'timber_trek' || this._actLockDomain === 'herb_trek' || this._actLockDomain === 'forage_trip' || this._actLockDomain === 'curing_wood' || this._actLockDomain === 'wild_hunt' || this._actLockDomain === 'festive_decor' || (this._actLockDomain === 'drift_roam' && world.weather !== 'Rain' && world.weather !== 'Snow' && this.warmth >= 45)) && world.tickCount < (this._actLockUntil || 0)) ||
      (this.isHarvestHaulLocked && this.isHarvestHaulLocked(world));
    const hasUrgentAutopsy = Boolean(
      this.calling === 'Gravetender' && (
        (world.hasPendingGravetenderDuty && world.hasPendingGravetenderDuty()) ||
        (world.activeCases && world.activeCases.some((c) => c && !c.resolved && (!c.investigatedBy || !c.investigatedBy[this.id])))
      )
    );
    const urgentCorpseOrBurial = Boolean(this.pendingMemorial || hasUrgentAutopsy);
    const shelterHungerFloor = this._shelteringIndoors ? 30 : 42;
    if (this.hunger >= 15 && !activeTavernLock && this.homeRoomId > 0 && this.hunger >= shelterHungerFloor && !this.bridgeTarget && !this.homeProject &&
        !(this.calling === 'Watchman' && this.hasTrait('frostborn')) &&
        world.tickCount >= (this._outdoorCommitUntil || 0)) {
      const homeActiveHeat = this.roomHasActiveHeat ? this.roomHasActiveHeat(world, this.homeRoomId) : false;
      const unheatedHomeLock = this.onCd(Sim.CD.UNHEATED_HOME, world.tickCount) && !homeActiveHeat;
      const canHeatHome = !unheatedHomeLock && (homeActiveHeat || this.inventory.wood >= 1);
      const snowShelter = world.weather === 'Snow' && !this.hasTrait('frostborn') && canHeatHome && (sit.campFoodPerPerson >= 2.0 || personalFood >= 2);
      if (world.weather !== 'Rain' || this.hunger < 15) this._rainShelterUntil = 0;
      const rainHoldActive = Boolean(world.weather === 'Rain' && this.hunger >= 15 && world.tickCount < (this._rainShelterUntil || 0));
      const skipDayRain = !rainHoldActive && dailyPhase === 'day' && world.weather === 'Rain' && this.warmth >= 55;
      const rainLeisure = !urgentCorpseOrBurial && world.weather === 'Rain' && !skipDayRain && (rainHoldActive || isSecure || (this.warmth < 55 && canHeatHome));
      const coldSnapCut = this.hasTrait('cold_blooded') ? 6 : -2;
      const chillySnap = world.ambientTemp < coldSnapCut && this.warmth < (this.hasTrait('cold_blooded') ? 74 : 64) && canHeatHome && sit.campFoodPerPerson >= 2.5;
      const wantsShelterNow = snowShelter || rainLeisure || chillySnap;
      if (wantsShelterNow && !this._shelteringIndoors && !(busyWeatherProtected && this.warmth >= 40)) {
        this._shelteringIndoors = true;
        if (world.weather === 'Rain') this._rainShelterUntil = Math.max(this._rainShelterUntil || 0, world.tickCount + 120);
        if (this.warmth < 55) this._warmthRetreatLock = true;
        if (this._actLockDomain === 'quarry_trek') this.clearActivityLock('quarry_trek');
        this._quarryWeatherCdUntil = Math.max(this._quarryWeatherCdUntil || 0, world.tickCount + 90);
        this.setActivityLock('shelter', world.tickCount + 180, this.houseX, this.houseY, 'shelter');
      } else if (this._shelteringIndoors) {
        const isFreezingNow = world.weather === 'Snow' || world.ambientTemp < coldSnapCut;
        const stormOver = (world.weather !== 'Rain' && world.weather !== 'Snow' && world.ambientTemp >= coldSnapCut) || skipDayRain;
        const warmedEnough = !isFreezingNow || this.hasTrait('frostborn') || this.warmth >= 85;
        if (!canHeatHome && (isFreezingNow || this.warmth < 55)) {
          this.clearActivityLock('shelter');
        } else if (!rainHoldActive && world.tickCount >= this._shelterCommitUntil && warmedEnough && (stormOver || (this.warmth >= 85 && !snowShelter && !(world.weather === 'Rain' && !skipDayRain && isSecure)))) {
          this.clearActivityLock('shelter');
        }
      }
      if (this._shelteringIndoors) {
        if (this.stepIndoorHomeLife(world, npcs, log)) return;
        this.clearActivityLock('shelter');
      }
    } else if (this._shelteringIndoors) {
      this.clearActivityLock('shelter');
    }

    // 4a2. v1.2.1 Pampered Comfort Bailout: Glutton, Slothful & Coward villagers blow off daytime chores whenever slightly hungry/chilly or anxious!
    if (!activeTavernLock && prof.skipWorkForComfort && this.hunger >= 32 && !this.hasActiveWorkErrand(world) && !this.homeProject) {
      if (sit.hasHome && this.stepIndoorHomeLife(world, npcs, log)) return;
      if (this.stepLeisureAndSocial(world, npcs, log)) return;
    }

    // 4a2b. v1.5.1 Active Tavernkeeping / Evening Tavern Patronage (17:30-23:00; committed tavern walk holds down to hunger >= 32 & warmth >= 26!)
    if (this._funPropTargetId > 0 && world.tickCount < (this._funPropWalkUntil || 0) &&
        this.stepCommittedFunPropWalk && this.stepCommittedFunPropWalk(world, npcs, log)) {
      return;
    }
    if (this.calling === 'Tavernkeep' && world.tavern && world.tavernEstateId > 0 &&
        world.hour >= 17.5 && world.hour < 23.0 && this.hunger > 38 && this.warmth > 34 &&
        !this.hasActiveWorkErrand(world) && this.stepTavernkeepDuty && this.stepTavernkeepDuty(world, npcs, log)) {
      return;
    }
    const minTavHunger = activeTavernLock ? 32 : 40;
    const minTavWarmth = activeTavernLock ? 26 : 38;
    if (stage !== 'Child' && !this.isExiled && !this.isCondemned && !this.isImprisoned && !sit.dangerNearby &&
        world.tavern && world.tavernEstateId > 0 &&
        world.hour >= 17.5 && world.hour < 23.0 && this.hunger >= minTavHunger && this.warmth >= minTavWarmth &&
        !this.hasActiveWorkErrand(world) && this.stepTavernPatronage && this.stepTavernPatronage(world, npcs, log)) {
      return;
    }

    // 4a3. v1.3.1 Dusk Hearth & Social Block (18:00-22:00): gate off field chores for standard villagers & settle at hearths (NEVER block critical hunger < 25)!
    const duskWorksLate = this.canWorkFieldAtDusk(world);
    if (this.hunger >= 25 && inDuskWindow && !duskWorksLate && !prof.workThroughDusk && !this._justArrivedAction && !this.hasActiveWorkErrand(world) && !sit.dangerNearby) {
      if (this.hunger >= 45 && this.warmth >= 50 && this.tryLobbyCouncilOfficial && Math.random() < 0.45 &&
          this.tryLobbyCouncilOfficial(world, npcs, log, false)) {
        return;
      }
      if (this.tryMediateNeighborFeud && Math.random() < 0.35 &&
          this.tryMediateNeighborFeud(world, npcs, log)) {
        return;
      }
      if (this.isMarriageEligible() && this.reproCooldown <= 0 && this.hp >= 60 &&
          this.hunger >= 50 && this.warmth >= 48 && this.tryReproduce(world, npcs, log)) {
        return;
      }
      if (this.isMarriageEligible() && (!this.partnerId || this.hasTrait('homewrecker')) && !this.isExiled &&
          this.reproCooldown <= 0 && this.hunger > 58 && this.warmth > 55) {
        const committedCourt = world.tickCount < (this._courtingUntil || 0);
        if ((committedCourt || Math.random() < (this.hasTrait('homewrecker') ? 0.60 : 0.48)) &&
            this.tryCourtship(world, npcs, log)) {
          return;
        }
      }
      if (stage === 'Elder' && Math.random() < 0.62 && this.stepElderMentorship(world, npcs, log)) {
        return;
      }
      // Sticky unified Dusk Hearth commitment (75t) so villagers don't flip between hearth return, dusk stroll & field chopping!
      const meadHallHoldNow = Boolean(
        this._eveningDestKind === 'mead_hall' && world.tickCount < (this._eveningDestUntil || 0) &&
        world.tavern && world.tavernEstateId > 0 && this.warmth >= 26 && this.hunger >= 32 &&
        !(world.estateHasBloodiedCorpse && !this.hasTrait('bloodthirsty') && world.estateHasBloodiedCorpse(world.tavernEstateId))
      );
      if (world.playerProps && world.playerProps.length > 0 &&
          ((world._bardStages && world._bardStages.length > 0) ||
           (world._diceTables && world._diceTables.length > 0) ||
           (world._archeryButts && world._archeryButts.length > 0)) &&
          !this.isExiled && !this.isImprisoned && !this.inPillory && !this.isCondemned &&
          this.inArenaBoutId === 0 && this.hunger >= 45 && this.warmth >= 42 &&
          !this.warmingUpIndoors && world.hour <= 21.0 && !this.onCd(Sim.CD.FUN_PROP, world.tickCount) &&
          this.stepEntertainmentPropVisit && this.stepEntertainmentPropVisit(world, npcs, log)) {
        return;
      }
      if (!meadHallHoldNow && (this.calling !== 'Watchman' && !this.hasTrait('inquisitor') && !this.hasTrait('homewrecker')) &&
          (world.tickCount < (this._duskHearthCommitUntil || 0) ||
           (this._actLockDomain === 'dusk_hearth' && world.tickCount < (this._actLockUntil || 0)) ||
           world.tickCount < (this._duskStrollUntil || 0) ||
           Math.random() < 0.72)) {
        if (world.tickCount >= (this._duskHearthCommitUntil || 0)) {
          this.setActivityLock('dusk_hearth', world.tickCount + 75, -1, -1, 'dusk_hearth');
        }
        this._duskStrollUntil = 0;
        if (this.hunger < 72 && personalFood === 0 && this.withdrawFoodFromStorage(world)) return;
        if (world.hour >= 18.0 && world.hour < 23.0 && (this.isCommonfolk || this.calling === 'Provisioner') &&
            this.tryStokeBoardingHallEveningHearth && this.tryStokeBoardingHallEveningHearth(world, npcs, log)) {
          return;
        }
        const hearthPred = (t) => (world.isFireLit ? world.isFireLit(t) : t.fuel > 0) &&
          !(t.isIndoors && this.isRoomBloodiedForMe(world, t.roomId));
        const ownHomeHearth = (this.homeRoomId > 0 && !this.isHomeRoomBloodiedForMe(world) && this.findHomeTile) ? this.findHomeTile(world, 'hearth') : null;
        const homeRmEv = (this.homeRoomId > 0 && world.getRoomById) ? world.getRoomById(this.homeRoomId) : null;
        const curRmEv = (curTile && curTile.isIndoors && curTile.roomId > 0 && world.getRoomById) ? world.getRoomById(curTile.roomId) : null;
        const isBoardingEvening = Boolean(this.inLodging || (homeRmEv && homeRmEv.isBoardingHallRoom) || (curRmEv && curRmEv.isBoardingHallRoom));
        const ownHomeHearthLit = Boolean(ownHomeHearth && world.grid[ownHomeHearth.y] && world.grid[ownHomeHearth.y][ownHomeHearth.x] &&
          hearthPred(world.grid[ownHomeHearth.y][ownHomeHearth.x]));
        const hearth = isBoardingEvening
          ? (ownHomeHearthLit ? ownHomeHearth : null)
          : (ownHomeHearthLit
            ? ownHomeHearth
            : (this.findNearestReachableTile(world, T.HEARTH, 22, hearthPred) ||
               this.findNearestReachableTile(world, T.CAMPFIRE, 18, hearthPred)));
        if (hearth) {
          const hTile = world.grid[hearth.y] && world.grid[hearth.y][hearth.x];
          const hLit = Boolean(hTile && (world.isFireLit ? world.isFireLit(hTile) : hTile.fuel > 0));
          const cheb = Math.max(Math.abs(hearth.x - this.x), Math.abs(hearth.y - this.y));
          const onTransit = Sim.isAnyDoorTile(curTile.type) || curTile.type === T.LOFT_STAIRS;
          const sameRm = !(hTile && hTile.isIndoors) || (curTile.isIndoors && curTile.roomId === hTile.roomId);
          let stackedIndoors = false;
          if (curTile.isIndoors && npcs) {
            for (let si = 0; si < npcs.length; si++) {
              const o = npcs[si];
              if (o && o !== this && o.alive && !o.isOffMap && !o.inLodging && o.x === this.x && o.y === this.y) {
                stackedIndoors = true;
                break;
              }
            }
          }
          if (hLit && sameRm && cheb <= 2 && !onTransit && !stackedIndoors) {
            this.action = 'Relaxing by evening hearth';
            if (!this.onCd(Sim.CD.HEARTH_FUN, world.tickCount)) {
              if (this.adjustFun) this.adjustFun(3);
              this.setCd(Sim.CD.HEARTH_FUN, world.tickCount + 180);
            }
            if (this.calling === 'Drifter') this.extendCd(Sim.CD.DRIFT, world.tickCount + 140);
            this._didStationaryWork = true;
            this.gossipNearFire(npcs, log);
            this.moveCooldown = 5;
            return;
          }
          const standSpot = (hTile && hTile.isIndoors && world.findOpenIndoorFloorTile)
            ? world.findOpenIndoorFloorTile(hTile.roomId, hearth.x, hearth.y, npcs, this.id)
            : null;
          if (standSpot && (standSpot.x !== this.x || standSpot.y !== this.y) && this.moveToward(world, standSpot.x, standSpot.y)) {
            this._eveningDestKind = 'home_hearth';
            this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 80);
            this.action = 'Returning to hearth for evening';
            return;
          }
          if (!standSpot && this.moveAdjacentTo(world, hearth.x, hearth.y)) {
            this._eveningDestKind = 'home_hearth';
            this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 80);
            this.action = 'Returning to hearth for evening';
            return;
          }
        } else if (sit.hasHome && this.isHomeRoomBloodiedForMe(world) && this.seekAlternateShelterFromCorpse) {
          if (this.seekAlternateShelterFromCorpse(world, npcs, log, false)) return;
        } else if (sit.hasHome && world.inBounds(this.houseX, this.houseY)) {
          const rm = world.getRoomById ? world.getRoomById(this.homeRoomId) : null;
          const isBoardingRm = Boolean(rm && rm.isBoardingHallRoom);
          const onTransit = Sim.isAnyDoorTile(curTile.type) || curTile.type === T.LOFT_STAIRS;
          let stacked = false;
          if (curTile.isIndoors && npcs) {
            for (let si = 0; si < npcs.length; si++) {
              const o = npcs[si];
              if (o && o !== this && o.alive && !o.isOffMap && !o.inLodging && o.x === this.x && o.y === this.y) {
                stacked = true;
                break;
              }
            }
          }
          const openSpot = world.findOpenIndoorFloorTile
            ? world.findOpenIndoorFloorTile(this.homeRoomId, (rm && rm.cx) || this.houseX, (rm && rm.cy) || this.houseY, npcs, this.id)
            : null;
          if ((!curTile.isIndoors || curTile.roomId !== this.homeRoomId || onTransit || stacked) &&
              openSpot && (openSpot.x !== this.x || openSpot.y !== this.y)) {
            if (this.moveToward(world, openSpot.x, openSpot.y)) {
              if (isBoardingRm) this.setActivityLock('boarding_evening', world.tickCount + 60, openSpot.x, openSpot.y, 'boarding_evening');
              this.action = isBoardingRm ? 'Heading inside Boarding Hall' : 'Heading indoors for the evening';
              return;
            }
          }
          if (curTile.isIndoors && !onTransit) {
            const lh = world.getRoomLitHearth ? world.getRoomLitHearth(curTile.roomId) : null;
            const nearLit = Boolean(lh && lh.isLit && Math.max(Math.abs(lh.x - this.x), Math.abs(lh.y - this.y)) <= 2);
            if (isBoardingRm) this.setActivityLock('boarding_evening', world.tickCount + 60, this.x, this.y, 'boarding_evening');
            this.action = nearLit
              ? 'Relaxing by evening hearth'
              : (isBoardingRm ? 'Unwinding inside Boarding Hall' : 'Resting indoors for the evening');
            this._didStationaryWork = true;
            this.moveCooldown = 5;
            return;
          }
          const destX = openSpot ? openSpot.x : this.houseX;
          const destY = openSpot ? openSpot.y : this.houseY;
          if (this.moveToward(world, destX, destY)) {
            if (isBoardingRm) this.setActivityLock('boarding_evening', world.tickCount + 60, destX, destY, 'boarding_evening');
            this.action = isBoardingRm ? 'Heading inside Boarding Hall' : 'Heading indoors for the evening';
            return;
          }
        }
      }
    }

    // 4b. Surplus-Gated Reproduction (Circadian-gated to 17:30-22:00 Dusk Window or indoor storm surplus so afternoon workers don't drop chores every 15 ticks!)
    const committedRepro = world.tickCount < (this._reproWalkUntil || 0);
    if (!this._justArrivedAction && !this.hasActiveWorkErrand(world) &&
        (committedRepro || allowSocialCivicNow) &&
        this.isMarriageEligible() && this.reproCooldown <= 0 && this.hp >= 60 && this.hunger >= 50 && this.warmth >= 48) {
      if (this.tryReproduce(world, npcs, log)) return;
    }

    // 4b2. Active Courtship (Circadian-gated to 17:30-22:00 Dusk Window or Homewrecker/commitment override!)
    const committedCourt = world.tickCount < (this._courtingUntil || 0);
    if (!this._justArrivedAction && !this.hasActiveWorkErrand(world) &&
        (committedCourt || allowSocialCivicNow) &&
        this.isMarriageEligible() && (!this.partnerId || this.hasTrait('homewrecker')) && !this.isExiled &&
        this.reproCooldown <= 0 && this.hunger > 65 && this.warmth > 60 && !sit.dangerNearby) {
      if ((committedCourt || Math.random() < (this.hasTrait('homewrecker') ? 0.55 : 0.45)) && this.tryCourtship(world, npcs, log)) return;
    }

    // 4c. Tool Crafting (Wood Club / Stone Axe — skipped by Pacifists!)
    if (stage === 'Adult' && !this.hasTrait('pacifist') && this.tool !== 'stone_axe' && this.hunger > 55 && this.warmth > 50) {
      if (this.tryCraftTool(world, log)) return;
    }

    // 5. Cold Fear & Autumn Winter-Prep: Stockpile firewood during Day Shift (gated off at Dusk/Night unless duskWorksLate!)
    const nightApproaching = world.hour >= 18.0 || world.hour < 6.0;
    const skipsHeavyChop = this.hasTrait('poacher') || (this.hasTrait('slothful') && world.season !== 'Winter') ||
                           (nightApproaching && !duskWorksLate) ||
                           (this.calling !== 'Grove Tender' && this.calling !== 'Villager' && this.isWoodCoveredBySpecialists(world, npcs));
    const wantsWinterWood = !skipsHeavyChop && ((world.season === 'Autumn' && (this.dna.caution > 0.32 || this.memory.coldFear > 0.20)) ||
                            (world.season === 'Winter' && this.inventory.wood < 2));
    if (!this.hasActiveWorkErrand(world) && !skipsHeavyChop && !this.isEurekaChoreExempt(world) && !this.shouldStaySheltered(world) && !this.wouldTriggerWeatherOrDuskRetreat(world, sit) &&
        ((!isSecure && this.memory.coldFear > 0.35 && !nightApproaching && this.inventory.wood < 2 && this.freeCarrySpace() >= 2) ||
         (wantsWinterWood && this.inventory.wood < 3 && this.freeCarrySpace() >= 2))) {
      if (world.season === 'Autumn' && this.lastAutumnWarnYear !== world.year && Math.random() < 0.25) {
        this.lastAutumnWarnYear = world.year;
        this.say(Sim.pickBark(NPC_BARKS_WINTER_PREP, this, world, 11), 'eureka', false, 'Winter is coming—stock the granary and woodpile!');
      }
      if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2, 22)) return;
      const woodLbl = world.season === 'Autumn' ? 'Chopping winter woodpile' : 'Gathering firewood';
      if (this.seekAndHarvest(world, T.TREE, woodLbl, log, true)) {
        this.setActivityLock('curing_wood', world.tickCount + 95, this._targetX, this._targetY, woodLbl);
        return;
      }
    }

    // 5b. v2.0.3b: Legal wildlife hunting & fishing are strictly exclusive to 'Hunter' (non-Hunters may only poach via crime hooks).

    // 6. Continue an in-progress river bridge or active home blueprint
    if (this.bridgeTarget) {
      if (this.workOnBridge(world, log)) return;
    }
    if (stage !== 'Child' && this.homeProject) {
      const deferOwnAnnexForCivic = Boolean(
        this.calling === 'Mason' && this.homeProject.isAnnex &&
        (world.mootHallProject || world.guildhallProject || world.tavernProject || world.gaolProject)
      );
      if (this.isCommonfolk) {
        this.homeProject = null;
      } else if (!deferOwnAnnexForCivic && this.workOnHomeProject(world, npcs, log)) {
        return;
      }
    }

    // 6a2. v1.1.5 Ruin Recovery First: if our occupied cottage lost perimeter walls/door to fire, rot, or sabotage, rebuild it before abandoning home!
    if (stage !== 'Child' && !sit.hasHome && !this.homeProject && this.savedHomeShells && this.savedHomeShells.length > 0) {
      if (this.tryStartDamagedHomeRepair && this.tryStartDamagedHomeRepair(world, npcs, log)) {
        if (this.homeProject && this.workOnHomeProject(world, npcs, log)) return;
      } else if (this.hasCoolingDamagedHome && this.hasCoolingDamagedHome(world)) {
        this.homePlanCooldown = Math.max(this.homePlanCooldown, 20);
      }
    }

    // 6b. Homeless Adults: Commonfolk build/share Boarding Halls (no private cottages!); Main Cast inherit or build a home!
    if (stage === 'Adult' && !sit.hasHome && this.isCommonfolk && this.tryBuildOrJoinBoardingHall) {
      if (this.tryBuildOrJoinBoardingHall(world, npcs, log)) return;
    }
    if (stage === 'Adult' && !sit.hasHome && !this.isCommonfolk && !this.homeProject && this.homePlanCooldown <= 0) {
      if (!this.isExiled && this.tryClaimEmptyHome(world, npcs, log)) return;
      if (this.isExiled) {
        // v3.0.0: Exiles use bounded temporary camps with duration, rebuild cooldown & >=22-tile town-boundary exclusion
        if (this.stepExileTemporaryShelter && this.stepExileTemporaryShelter(world, npcs, log)) return;
      } else if (this.calling !== 'Drifter' || world.season === 'Autumn' || world.season === 'Winter') {
        const campAnchor = this.findNearestReachableTile(world, T.HEARTH, 18, (t) => t.fuel > 0 || t.temp >= 20) ||
                           this.findNearestReachableTile(world, T.CAMPFIRE, 18);
        this.planHomeProject(world, npcs, campAnchor, log);
        if (this.homeProject && this.workOnHomeProject(world, npcs, log)) return;
      }
    }
    if (stage === 'Adult' && !this.isExiled && world.boardingHallProject && this.tryBuildOrJoinBoardingHall &&
        (this.calling === 'Mason' || this.isCommonfolk)) {
      if (this.tryBuildOrJoinBoardingHall(world, npcs, log)) return;
    }

    // 6b1. v1.1.9c High-Priority Civic Stone Gaol Construction for Watchmen & Masons
    // (Runs above routine patrols, cobble-road paving & minor cottage upgrades once triggered!)
    if (this.isCivicGaolPriorityReady && this.isCivicGaolPriorityReady(world)) {
      if (this._errandDomain && this._errandDomain !== 'civic_gaol' && this._errandDomain !== 'gaol_custody') {
        this.clearWorkErrand();
      }
      this.patrolTarget = null;
      if (this.tryBuildCivicGaol(world, npcs, log)) return;
    }

    // 6b1a. v1.5.0 Cooperative Civic Mead Hall / Tavern Construction once Tavern Charter passes!
    if (world.tavernCharterPassed && !world.tavern && world.tavernEstateId <= 0 &&
        this.tryBuildCivicTavern && this.tryBuildCivicTavern(world, npcs, log)) {
      return;
    }

    // 6b1b. v2.0.1 Civic Moot Hall Construction (7x5 assembly chamber with Council Dais & Ballot Urn)
    if (!world.mootHall && world.mootEstateId <= 0 &&
        (((world.stats && (world.stats.enclosedHomes || 0) >= 7) || world.day >= 4) || world.mootHallProject) &&
        this.tryBuildCivicMootHall && this.tryBuildCivicMootHall(world, npcs, log)) {
      return;
    }

    // 6a3. v1.1.6 Build-Project Commitment Continuity: if actively mid-cycle on 'home_furnish' (90 ticks), finish 1 home item before switching!
    const committedHomeFurnish = this._errandDomain === 'home_furnish' && world.tickCount < this._errandUntil;
    if (stage === 'Adult' && sit.hasHome && !this.isExiled && committedHomeFurnish && this.hunger > 50 && this.warmth > 46) {
      if (this.maintainAndFurnishHome(world, npcs, log)) return;
    }

    // 6b1b. v1.1.2 Non-Mason Home Furnishing & Multi-Room Annex Window (gated off at Dusk/Night unless duskWorksLate or continuing repair)
    const arrivedForHome = arrivedTag === 'home_furnish';
    if (stage === 'Adult' && sit.hasHome && !this.isExiled && !this.isErrandLockedToOther(world, 'home_furnish') &&
        (dailyPhase === 'day' || duskWorksLate || arrivedForHome) &&
        this.hunger > 55 && this.warmth > 50 &&
        (arrivedForHome || ((isSecure || this.annexCooldown <= 0) && Math.random() < 0.28))) {
      if (this.maintainAndFurnishHome(world, npcs, log)) return;
    }

    // 6b1c. v1.3.0 / v1.4.2 Genius Duties ([Cultivator] & [Sleuth]) & Ancestral Ledger Inheritance
    if (stage === 'Adult' && !this.isExiled && this.hunger >= geniusDutyFloor && this.warmth > 38 && !this.isErrandLockedToOther(world, 'home_furnish')) {
      if (this.geniusRole === 'Cultivator' && (dailyPhase === 'day' || duskWorksLate || this.shouldStaySheltered(world)) &&
          this.stepCultivatorDuty && this.stepCultivatorDuty(world, npcs, log, { allowLedgerFallback: true })) {
        return;
      }
      if (this.geniusRole === 'Sleuth' && this.stepSleuthDuty && this.stepSleuthDuty(world, npcs, log, { allowLedgerFallback: true })) {
        return;
      }
      if (this.geniusRole === 'Blacksmith' && this.stepBlacksmithDuty && this.stepBlacksmithDuty(world, npcs, log, { allowLedgerFallback: true })) {
        return;
      }
      if (!this.geniusRole && this.homeRoomId > 0 && this.tryStudyEstateForgeLedger &&
          (arrivedTag === 'study_forge_ledger' || Math.random() < 0.25) &&
          this.tryStudyEstateForgeLedger(world, npcs, log)) {
        return;
      }
      if (!this.geniusRole && this.homeRoomId > 0 && this.tryStudyEstateSeedLedger &&
          (arrivedTag === 'study_seed_ledger' || Math.random() < 0.25) &&
          this.tryStudyEstateSeedLedger(world, npcs, log)) {
        return;
      }
      if (!this.geniusRole && this.homeRoomId > 0 && this.tryStudyEstateCaseLedger &&
          (arrivedTag === 'study_case_ledger' || Math.random() < 0.25) &&
          this.tryStudyEstateCaseLedger(world, npcs, log)) {
        return;
      }
    }

    // 6b2. Emergent Daytime / Nocturnal Calling Vocation Duties (100% — no 62% skip roll!)
    if (this.tryEquipFromArmory && !this.hasActiveWorkErrand(world) &&
        world._armoryRacks && world._armoryRacks.length > 0 &&
        this.tryEquipFromArmory(world, npcs, log)) {
      return;
    }
    if (this.hasTrait('loyal') && !this.hasTrait('pacifist') && !this.hasTrait('coward') &&
        !this.geniusRole && this.calling !== 'Watchman' &&
        (world.hour >= 17.5 || world.hour < 6.0 || this._guardingVipId > 0) &&
        this.stepVipBodyguardDuty && this.stepVipBodyguardDuty(world, npcs, log)) {
      return;
    }
    // v2.8.1a: Stay committed to finishing an active road spur/spine until done or interrupted by urgent survival/shelter
    if (this._roadJob && Array.isArray(this._roadJob.tiles) && this._roadJob.idx < this._roadJob.tiles.length &&
        this.tryPaveCobbleRoad && this.tryPaveCobbleRoad(world, npcs, log)) {
      return;
    }
    // Committed player-marked Clear-zone trek continues cleanly until complete (strictly gated on _clearTileCount > 0)
    if (dailyPhase === 'day' && world._clearTileCount > 0 && this._errandDomain === 'clear_marked' &&
        this.hasActiveWorkErrand(world) && this.hunger >= 45 && this.warmth >= 42 &&
        !this.homeProject && !this.bridgeTarget && this.stepClearMarkedTile &&
        this.stepClearMarkedTile(world, npcs, log)) {
      return;
    }
    const arrivedForNonDutyHarvest = arrivedTag === 'field_harvest' || arrivedTag === 'home_furnish' || arrivedTag === 'clear_firebreak';
    if (!arrivedForNonDutyHarvest && !warmingUpHold && !this.warmingUpIndoors && !(this._warmingUp && this.warmth < warmExitTarget) &&
        this.calling && this.calling !== 'Villager' && this.calling !== 'Youth') {
      if (this.stepCallingDuty(world, npcs, log)) return;
    }

    // Player-marked Clear-zone tiles run even when !isSecure; any idle adult pitches in (lean food/winter no longer stalls clearing for weeks!)
    if (dailyPhase === 'day' && world._clearTileCount > 0 && stage !== 'Child' &&
        !this.isExiled && !this.isImprisoned && this.hunger >= 45 && this.warmth >= 42 &&
        !this.homeProject && !this.bridgeTarget && !this.hasActiveWorkErrand(world) &&
        this.stepClearMarkedTile && this.stepClearMarkedTile(world, npcs, log)) {
      return;
    }

    // 6c. Settlement Sufficiency Throttle: only run non-dusk home furnishing/leisure when secure or allowed
    if (isSecure && !arrivedForNonDutyHarvest) {
      // v2.9.6: Prioritize clearing abandoned/incomplete foundations before routine furnishing & new workshops
      if (dailyPhase === 'day' &&
          this.stepSalvagerDuty &&
          ((world.abandonedSites && world.abandonedSites.length > 0 &&
            (this.hasTrait('salvager') || this.calling === 'Mason' || this.calling === 'Villager' || this.calling === 'Provisioner' ||
             this.hasTrait('workaholic') || world.abandonedSites.some((s) => s && s.isDemolition))) ||
           (this.hasTrait('salvager') && (world._derelictEstateCount || 0) > 0)) &&
          this.stepSalvagerDuty(world, npcs, log)) {
        return;
      }
      const activeHomeErrand = this._errandDomain === 'home_furnish' && this.hasActiveWorkErrand(world);
      if (sit.hasHome && !this.isErrandLockedToOther(world, 'home_furnish') && (dailyPhase === 'day' || duskWorksLate || arrivedForHome || activeHomeErrand) && (arrivedForHome || activeHomeErrand || Math.random() < 0.42)) {
        if (this.maintainAndFurnishHome(world, npcs, log)) return;
      }
      if (dailyPhase === 'day' &&
          this.tryBuildIndustrialWorkshop &&
          (this.calling === 'Mason' || this.geniusRole === 'Blacksmith' || this.calling === 'Provisioner' || (this.dna && this.dna.industriousness > 0.65)) &&
          (((world.stats && ((world.stats.storedHardwood || 0) + (this.inventory.hardwood || 0)) >= 2 && ((world.stats.storedAshlar || 0) + (this.inventory.ashlar || 0)) >= 2)) ||
           (world._zonedTileCount > 0 && world._zoneCounts && (world._zoneCounts.craft || 0) >= 9) ||
           (world.countIndustrialWorkshops && world.countIndustrialWorkshops('smokehouse') === 0 && world.isSmokehouseMature && world.isSmokehouseMature())) &&
          this.tryBuildIndustrialWorkshop(world, npcs, log)) {
        return;
      }
      if (dailyPhase === 'day' && !this.geniusRole && !this.hasActiveWorkErrand(world) &&
          !(this.shouldStaySheltered && this.shouldStaySheltered(world)) &&
          ((this.calling === 'Mason' || this.hasTrait('master_mason')) || (world.day >= 3 && world.hasAnyRiverBridge && !world.hasAnyRiverBridge())) &&
          this.stepBridgeMaintenanceAndConstruction && this.stepBridgeMaintenanceAndConstruction(world, npcs, log)) {
        return;
      }
      if (dailyPhase === 'day' && !this.hasActiveWorkErrand(world) && !this.homeProject &&
          this.hunger >= 50 && this.warmth >= 46 &&
          (this.isCommonfolk || this.calling === 'Villager' || this.calling === 'Laborer' || this.calling === 'Builder' ||
           this.calling === 'Mason' || this.hasTrait('pathfinder') || this.hasTrait('master_mason')) &&
          this.tryPaveCobbleRoad && this.tryPaveCobbleRoad(world, npcs, log)) {
        return;
      }
      if (!this.hasActiveWorkErrand(world) && this.stepLeisureAndSocial(world, npcs, log)) return;
    }

    // 6d. Elders prioritize tending campfires & passing down wisdom around the hearth during the Dusk Window / indoor storm surplus
    if (!this._justArrivedAction && !this.hasActiveWorkErrand(world) && stage === 'Elder' &&
        allowSocialCivicNow && Math.random() < 0.48) {
      if (this.stepElderMentorship(world, npcs, log)) return;
    }

    // 7. Gather surplus berries during Day Shift (throttled when rawStored > 120 so Villagers pivot to stone/timber!)
    const rawBerriesStored = (world.stats && world.stats.storedBerries) || 0;
    const berrySurplusCap = rawBerriesStored > 120 && this.hunger >= 45;
    const skipSurplusForage = berrySurplusCap ||
      (this._actLockDomain === 'festive_decor' && world.tickCount < (this._actLockUntil || 0)) ||
      (this.isCommonfolk && this._actLockDomain === 'common_roam' && world.tickCount < (this._actLockUntil || 0)) ||
      (this.calling !== 'Provisioner' && this.calling !== 'Villager' && this.isFoodCoveredBySpecialists(world, npcs));
    if (berrySurplusCap && this.calling === 'Villager' && !this.geniusRole &&
        this.stepCommonfolkLaborPool && this.stepCommonfolkLaborPool(world, npcs, log)) {
      return;
    }
    if (!skipSurplusForage && !this.hasActiveWorkErrand(world) && !this.isEurekaChoreExempt(world) && !this.shouldStaySheltered(world) && (dailyPhase === 'day' || duskWorksLate) &&
        (!isSecure || arrivedTag === 'field_harvest') && world.season !== 'Winter' && personalFood < 5 && this.freeCarrySpace() >= 2 && this.campHasStorageRoom(world)) {
      const harvestChance = dailyPhase === 'day' ? 1.0 : (world.season === 'Autumn' ? 0.80 : 0.58);
      if (Boolean(this._justArrivedAction) || Math.random() < harvestChance) {
        const bushRad = this.isCommonfolk ? 14 : 24;
        if (this.seekAndHarvest(world, T.BERRY_BUSH, world.season === 'Autumn' ? 'Harvesting autumn berries for winter' : 'Harvesting for camp stores', log, false, bushRad)) return;
      }
    }

    // 8. Construction, Bridges, Firebreaks & Stone Masonry (Day Shift, or duskWorksLate / active project!)
    if (dailyPhase === 'day' || duskWorksLate || this.hasActiveWorkErrand(world)) {
      const buildChance = stage === 'Elder'
        ? (0.28 + this.dna.industriousness * 0.30)
        : (dailyPhase === 'day' && !isSecure ? 0.85 : (0.45 + this.dna.industriousness * 0.45));
      if (Boolean(this._justArrivedAction) || this.hasActiveWorkErrand(world) || Math.random() < buildChance) {
        if (this.handleBuildingAndGathering(world, npcs, log)) return;
      }
    }

    this.stepLeisureAndSocial(world, npcs, log);
  }

  stepCallingDuty(world, npcs, log) {
    if (this.isOffMapOrOut(world) || this.geniusRole) return false;
    const T = Sim.CONFIG.TILES;
    const role = this.calling;

    if (role === 'Foreman' && this.stepForemanDuty) {
      return this.stepForemanDuty(world, npcs, log);
    }

    // 1. HEARTH PRIEST: counsel gaol inmates, mediate neighbor feuds, comfort grieving/anxious souls, tend Memorial Cairns, and preach around hearths!
    if (role === 'Hearth Priest') {
      if ((!this.hasActiveWorkErrand(world) || this._errandDomain === 'gaol_counsel') &&
          this.tryCounselPrisoner && this.tryCounselPrisoner(world, npcs, log)) {
        return true;
      }
      if ((!this.hasActiveWorkErrand(world) || this._errandDomain === 'feud_mediation') &&
          (world.isDuskOrDarkStorm ? world.isDuskOrDarkStorm() : world.hour >= 17.5) &&
          this.tryMediateNeighborFeud && Math.random() < 0.42 && this.tryMediateNeighborFeud(world, npcs, log)) {
        return true;
      }
      if (!this.hasActiveWorkErrand(world) && !(this.hasActiveRemedyFetch && this.hasActiveRemedyFetch(world))) {
        let troubled = null;
        if (this._comfortTargetId > 0 && world.tickCount < (this._comfortUntil || 0)) {
          const locked = npcs[this._comfortTargetId - 1];
          if (locked && !locked.isOffMapOrOut(world) && !locked.isImprisoned && !locked.isSleeping &&
              (locked.griefTimer > 0 || locked.anxiousTimer > 0 || locked.mood === 'Grieving' || locked.mood === 'Anxious' || (locked.psyche !== undefined && locked.psyche < 40)) &&
              (Math.abs(locked.x - this.x) + Math.abs(locked.y - this.y)) <= 22) {
            troubled = locked;
          } else {
            this._comfortTargetId = 0;
          }
        }
        if (!troubled) {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isSleeping) continue;
            if (o.griefTimer <= 0 && o.anxiousTimer <= 0 && o.mood !== 'Grieving' && o.mood !== 'Anxious' && !(o.psyche !== undefined && o.psyche < 40)) continue;
            if ((Math.abs(o.x - this.x) + Math.abs(o.y - this.y)) <= 18) {
              troubled = o;
              this._comfortTargetId = o.id;
              this._comfortUntil = world.tickCount + 45;
              break;
            }
          }
        }
        if (troubled) {
          const d = Math.abs(troubled.x - this.x) + Math.abs(troubled.y - this.y);
          if (d <= 2) {
            troubled.griefTimer = Math.max(0, troubled.griefTimer - 90);
            troubled.anxiousTimer = 0;
            if (troubled.adjustPsyche) troubled.adjustPsyche(12);
            troubled.adjustTrust(this.id, 0.16);
            this.adjustTrust(troubled.id, 0.10);
            this._comfortTargetId = 0;
            this._comfortUntil = 0;
            this.action = `Counseling ${troubled.name}`;
            this._didStationaryWork = true;
            if (this.thoughtCooldown <= 0) {
              this.say(`Take heart, ${troubled.name}—the hearth light endures.`, 'social', true, 'Chaplain comforted a troubled villager.');
              troubled.say('Your words bring peace.', 'social', true);
              this.startConvoLink(troubled, 40, 'social');
            }
            this.moveCooldown = 5;
            return true;
          }
          if (this.moveToward(world, troubled.x, troubled.y)) {
            this.action = `Going to comfort ${troubled.name}`;
            return true;
          }
          this._comfortTargetId = 0;
        }
      }

      if (!this.hasActiveWorkErrand(world) && !this.wouldTriggerWeatherOrDuskRetreat(world) &&
          (this._arrivedIntentTag === 'tend_memorial' ||
           (world.tickCount >= (this._cairnCooldownUntil || 0) && Math.random() < 0.28))) {
        let cairn = null;
        const ha = this.getHomeSearchAnchor(world);
        if (world._activeCairns && world._activeCairns.length > 0) {
          let bestCd = 9999;
          for (let ci = 0; ci < world._activeCairns.length; ci++) {
            const cp = world._activeCairns[ci];
            if (!world.inBounds(cp.x, cp.y) || this.isTargetBlacklisted(world, cp.x, cp.y)) continue;
            const ct = world.grid[cp.y][cp.x];
            if (!ct || ct.type !== T.MEMORIAL || ct.onFire || !ct.memorialFor) continue;
            const cd = Math.abs(cp.x - ha.x) + Math.abs(cp.y - ha.y) + Math.abs(cp.x - this.x) * 0.25;
            if (cd < bestCd && cd <= 56) {
              bestCd = cd;
              cairn = { x: cp.x, y: cp.y };
            }
          }
        }
        if (!cairn) {
          cairn = this.findNearestReachableTile(world, T.MEMORIAL, 28, (t) => Boolean(t.memorialFor));
        }
        if (cairn) {
          const d = Math.abs(cairn.x - this.x) + Math.abs(cairn.y - this.y);
          if (d <= 1) {
            this._cairnCooldownUntil = world.tickCount + 140;
            this.action = `Blessing ${world.grid[cairn.y][cairn.x].memorialFor}'s cairn`;
            this._didStationaryWork = true;
            this.moveCooldown = 5;
            return true;
          }
          if (this.moveAdjacentTo(world, cairn.x, cairn.y)) {
            this._activeIntentTag = 'tend_memorial';
            this.action = 'Tending memorial cairns';
            return true;
          }
        }
      }

      // v1.1.7: Dusk Rounds & Civic Streetlamps — Hearth Priests re-light doused/snuffed streetlamps at dusk and place lamps at hubs!
      if ((world.isDuskOrDarkStorm && world.isDuskOrDarkStorm()) &&
          (!this.hasActiveWorkErrand(world) || this._errandDomain === 'dusk_lamps') &&
          this.tryRelightDuskLamps && this.tryRelightDuskLamps(world)) {
        return true;
      }
      if ((!this.hasActiveWorkErrand(world) || this._errandDomain === 'civic_lamp') &&
          (this._errandDomain === 'civic_lamp' || Math.random() < 0.24) &&
          this.tryBuildCivicLamp && this.tryBuildCivicLamp(world, npcs, log)) {
        return true;
      }

      if (this.hasActiveWorkErrand(world)) return false;
      const tavernHearth = (world.tavern && world.tavern.hearthX >= 0 && world.inBounds(world.tavern.hearthX, world.tavern.hearthY) &&
        (world.isFireLit ? world.isFireLit(world.grid[world.tavern.hearthY][world.tavern.hearthX]) : world.grid[world.tavern.hearthY][world.tavern.hearthX].fuel > 0))
        ? { x: world.tavern.hearthX, y: world.tavern.hearthY }
        : null;
      const hearth = tavernHearth ||
                     this.findNearestReachableTile(world, T.HEARTH, 18, (t) => (world.isFireLit ? world.isFireLit(t) : t.fuel > 0) &&
                       !(t.isIndoors && t.roomId > 0 && !this.hasTrait('bloodthirsty') && world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(t.roomId))) ||
                     this.findNearestReachableTile(world, T.CAMPFIRE, 18, (t) => world.isFireLit ? world.isFireLit(t) : t.fuel > 0);
      const curHearthTile = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
      const freezingOutdoorsHere = curHearthTile && !curHearthTile.isIndoors && (this.warmth < 35 || (world.ambientTemp < 0 && curHearthTile.temp < 16));
      if (hearth && !freezingOutdoorsHere) {
        const d = Math.abs(hearth.x - this.x) + Math.abs(hearth.y - this.y);
        if (d <= 2) {
          this.action = 'Leading hearth gathering';
          this._didStationaryWork = true;
          this.gossipNearFire(npcs, log);
          if (npcs) {
            for (let pi = 0; pi < npcs.length; pi++) {
              const l = npcs[pi];
              if (!l || l.isOffMapOrOut(world) || l.isImprisoned || l.isSleeping) continue;
              if (Math.abs(l.x - this.x) + Math.abs(l.y - this.y) <= 3 && l.adjustPsyche && world.tickCount % 20 === 0) {
                l.adjustPsyche(4.0);
              }
            }
          }
          this.moveCooldown = 5;
          return true;
        }
        if (this.moveAdjacentTo(world, hearth.x, hearth.y)) {
          this.action = 'Returning to tend hearth';
          return true;
        }
      }
      return false;
    }

    // 2. WATCHMAN: arm early, feed gaol prisoners, arrest tavern brawlers, build Stone Gaol, investigate crimes, re-light dusk streetlamps, and patrol!
    // v1.5.2: Cerebral Sleuth Watchmen leave physical policing/patrol/ration chores to regular Watchmen when any non-Sleuth Watchman exists!
    if (role === 'Watchman') {
      if (this.geniusRole === 'Sleuth' && this.hasOtherLivingWatchman(world, npcs)) {
        if (world.activeCases.length > 0 && this.stepInvestigateMurder(world, npcs, log)) return true;
        if (this.stepSleuthDuty && this.stepSleuthDuty(world, npcs, log)) return true;
        return false;
      }
      if (!this.hasTrait('pacifist') && this.tool === 'none' && this.tryCraftTool(world, log)) return true;
      if (this.tryEquipFromArmory && this.tryEquipFromArmory(world, npcs, log)) return true;
      if (this.stepVipBodyguardDuty && this.stepVipBodyguardDuty(world, npcs, log)) return true;
      // v1.6.2 Respond immediately to crime_scene dispatch (Stage 2 Scene Securing)
      if (this.patrolTarget && this.patrolTarget.dispatchKind === 'crime_scene') {
        const dcId = this.patrolTarget.dispatchCaseId || 0;
        const dCs = dcId > 0 && world.getCorpseRecordByCaseId ? world.getCorpseRecordByCaseId(dcId) : null;
        if (!dCs || (dCs.custodyStage !== 'reported' && dCs.custodyStage !== 'scene_secured')) {
          this.patrolTarget = null;
          if (world.watchDispatchKind === 'crime_scene' && world.watchDispatchCaseId === dcId) {
            world.watchDispatchKind = '';
            world.watchDispatchCaseId = 0;
            world.watchDispatchUntil = 0;
          }
        } else if (this.stepInvestigateMurder(world, npcs, log)) {
          return true;
        }
      }
      // v1.6.0 Respond immediately to Watch Dispatch reports (thief / squatter / trespasser / exile)
      if (this.patrolTarget && this.patrolTarget.dispatchTargetId > 0 && world.watchDispatchUntil > world.tickCount) {
        const dispTarget = npcs[this.patrolTarget.dispatchTargetId - 1];
        if (!dispTarget || dispTarget === this || dispTarget.id === this.id || !dispTarget.alive || dispTarget.isOffMapOrOut(world) || dispTarget.isImprisoned) {
          this.patrolTarget = null;
          if (!dispTarget || world.watchDispatchTargetId === dispTarget.id) {
            world.watchDispatchKind = '';
            world.watchDispatchTargetId = 0;
            world.watchDispatchUntil = 0;
          }
        } else {
          const dd = Math.abs(dispTarget.x - this.x) + Math.abs(dispTarget.y - this.y);
          if (dd <= 2) {
            if (dispTarget.isYieldingState && dispTarget.isYieldingState() && dispTarget.caughtTheftTimer > 0 &&
                world.gaolEstateId > 0 && (world.initiateGaolArrest || world.imprisonConvict)) {
              if (world.initiateGaolArrest) {
                world.initiateGaolArrest(dispTarget, 2, 'Theft Apprehension', this, npcs, log);
              } else {
                world.imprisonConvict(dispTarget, 2, 'Theft Apprehension', this, npcs, log);
              }
              this.action = dispTarget.detainedById === this.id
                ? `Escorting ${dispTarget.name} to Town Jail`
                : `Booked ${dispTarget.name} into Town Jail`;
              this.patrolTarget = null;
              world.watchDispatchUntil = 0;
              return true;
            }
            if (!(dispTarget.isYieldingState && dispTarget.isYieldingState())) {
              this.combatTargetId = dispTarget.id;
              this.combatTimer = 28;
              this.isNonLethalBrawl = !dispTarget.isExiled;
              if (dispTarget.isExiled) this._lethalFightTargetId = dispTarget.id;
              this.patrolTarget = null;
              world.watchDispatchUntil = 0;
              return this.stepCombat(world, npcs, log);
            }
            this.patrolTarget = null;
            world.watchDispatchUntil = 0;
          } else if (this.moveToward(world, dispTarget.x, dispTarget.y)) {
            this.action = 'Responding to Watch dispatch!';
            return true;
          }
        }
      }
      if (this.tryArrestTavernBrawler && this.tryArrestTavernBrawler(world, npcs, log)) {
        return true;
      }
      if ((!this.hasActiveWorkErrand(world) || this._errandDomain === 'gaol_custody') &&
          this.tryDeliverPrisonerRation && this.tryDeliverPrisonerRation(world, npcs, log)) {
        return true;
      }
      if (world.activeCases.length > 0 && this.stepInvestigateMurder(world, npcs, log)) return true;
      if (this.tryBuildCivicGaol && this.tryBuildCivicGaol(world, npcs, log)) {
        this.patrolTarget = null;
        return true;
      }
      if ((world.isDuskOrDarkStorm && world.isDuskOrDarkStorm()) &&
          (!this.hasActiveWorkErrand(world) || this._errandDomain === 'dusk_lamps') &&
          this.tryRelightDuskLamps && this.tryRelightDuskLamps(world)) {
        return true;
      }
      if ((!this.hasActiveWorkErrand(world) || this._errandDomain === 'civic_lamp') &&
          (this._errandDomain === 'civic_lamp' || Math.random() < 0.22) &&
          this.tryBuildCivicLamp && this.tryBuildCivicLamp(world, npcs, log)) {
        return true;
      }
      if (this.hasActiveWorkErrand(world)) return false;
      if (!this.hasQuenchFlask && this.tryPocketQuenchFlask && this.tryPocketQuenchFlask(world, npcs)) return true;
      if (this.tryScrubBloodstainedFloor && this.tryScrubBloodstainedFloor(world, npcs, log)) return true;
      const shelteredWm = Boolean(this.shouldStaySheltered && this.shouldStaySheltered(world));
      if (shelteredWm && world.tavern && world.tavern.hearthX >= 0) {
        return this.stepWorkplaceAnchor(world, world.tavern.hearthX + 1, world.tavern.hearthY, 'Heading indoors for storm watch', 'Guarding Mead Hall interior', 45, false);
      }
      // v2.8.18: Player-triggered Guard Patrol Surge (strictly gated on active decree timer)
      if (world.playerDecrees && world.tickCount < (world.playerDecrees.patrolSurgeUntil || 0) &&
          world.inBounds(world.playerDecrees.patrolSurgeX, world.playerDecrees.patrolSurgeY)) {
        const psx = world.playerDecrees.patrolSurgeX;
        const psy = world.playerDecrees.patrolSurgeY;
        const dSurge = Math.abs(psx - this.x) + Math.abs(psy - this.y);
        if (dSurge > 5) {
          this.patrolTarget = { x: psx, y: psy, ticks: 26, surgeZone: true };
          if (this.moveToward(world, psx, psy)) {
            this.action = 'Patrolling surge zone';
            return true;
          }
        } else {
          const offIdx = (((world.tickCount / 20) | 0) + this.id) & 3;
          const ox = Math.max(1, Math.min(world.w - 2, psx + (offIdx === 0 ? 3 : (offIdx === 1 ? -3 : 0))));
          const oy = Math.max(1, Math.min(world.h - 2, psy + (offIdx === 2 ? 3 : (offIdx === 3 ? -3 : 0))));
          this.action = 'Patrolling surge zone';
          this.moveToward(world, ox, oy);
          return true;
        }
      }
      // v1.6.0 Alternate stationary guard posts (45-60t) with short beat patrols (20-25t)
      if (!this.patrolTarget && world.hour >= 6.0 && world.hour < 17.5 && world.tickCount >= (this._watchPatrolUntil || 0)) {
        const posts = [];
        if (world.gaol && world.gaol.doorX >= 0 && world.inBounds(world.gaol.doorX, world.gaol.doorY + 1)) {
          posts.push({ x: world.gaol.doorX, y: world.gaol.doorY + 1, label: 'Standing watch at Town Jail' });
        }
        if (world.tavern && world.tavern.stoopX >= 0 && world.inBounds(world.tavern.stoopX, world.tavern.stoopY)) {
          posts.push({ x: world.tavern.stoopX, y: world.tavern.stoopY, label: 'Posting watch outside Mead Hall' });
        } else if (world.tavern && world.tavern.doorX >= 0 && world.inBounds(world.tavern.doorX, world.tavern.doorY + 1)) {
          posts.push({ x: world.tavern.doorX, y: world.tavern.doorY + 1, label: 'Posting watch outside Mead Hall' });
        }
        const hubFire = this.findNearestReachableTile(world, T.HEARTH, 18, (t, hx, hy) => t.fuel > 0 && !t.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(hx, hy))) ||
                        this.findNearestReachableTile(world, T.CAMPFIRE, 18, (t, cx2, cy2) => !t.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(cx2, cy2)));
        if (hubFire) posts.push({ x: hubFire.x, y: hubFire.y, label: 'Watching the crossroads' });
        if (posts.length > 0 && (world.tickCount < (this._workPostUntil || 0) || Math.random() < 0.65)) {
          const post = posts[Math.floor((world.tickCount + this.id * 29) / 140) % posts.length];
          if (this.stepWorkplaceAnchor(world, post.x, post.y, 'Heading to guard post', post.label, 52, true)) {
            return true;
          }
        } else {
          this._watchPatrolUntil = world.tickCount + 24;
        }
      }
      if (this.stepExitIndoorsFirst(world, 'Stepping outside for patrol')) {
        this.patrolTarget = null;
        return true;
      }

      // v1.4.2 Preventive Watch: monitor exposed [bloodthirsty] / [pyromaniac] villagers (damps darkUrge/pyroUrge by 50%!)
      let watchSubject = null;
      let watchDist = 999;
      for (let ei = 0; ei < npcs.length; ei++) {
        const ex = npcs[ei];
        if (!ex || ex === this || ex.isOffMapOrOut(world) || ex.isImprisoned || ex.isExiled) continue;
        if (!ex.exposedDarkTraits || (ex.exposedDarkTraits.indexOf('bloodthirsty') === -1 && ex.exposedDarkTraits.indexOf('pyromaniac') === -1)) continue;
        const ed = Math.abs(ex.x - this.x) + Math.abs(ex.y - this.y);
        if (ed <= 8) ex._watchedByWatchmanUntil = world.tickCount + 120;
        if (ed < watchDist) {
          watchDist = ed;
          watchSubject = ex;
        }
      }
      if (watchSubject && watchDist > 4 && watchDist <= 28 && Math.random() < 0.60) {
        this.patrolTarget = { x: watchSubject.x, y: watchSubject.y, ticks: 22, watchName: watchSubject.name };
      }

      if (!this.patrolTarget || this.patrolTarget.ticks <= 0 ||
          (Math.abs(this.patrolTarget.x - this.x) + Math.abs(this.patrolTarget.y - this.y) <= 2)) {
        let wp = null;
        if (world.rooms.length > 0 && Math.random() < 0.55) {
          const rm = world.rooms[Math.floor(Math.random() * world.rooms.length)];
          if (world.inBounds(rm.doorX, rm.doorY)) {
            const dt = world.grid[rm.doorY][rm.doorX];
            const isInteriorDoor = dt.doorRoomId > 0 && dt.doorRoomIdB > 0;
            if (!isInteriorDoor) {
              for (let k = 0; k < 4; k++) {
                const ox = rm.doorX + DIRS_4[k][0];
                const oy = rm.doorY + DIRS_4[k][1];
                if (world.inBounds(ox, oy) && (Math.abs(ox - this.x) + Math.abs(oy - this.y)) >= 4) {
                  const ot = world.grid[oy][ox];
                  if (!ot.isIndoors && !Sim.isAnyDoorTile(ot.type) && this.isPassableForPath(ot)) {
                    wp = { x: ox, y: oy, ticks: 26 };
                    break;
                  }
                }
              }
            }
          }
        }
        if (!wp) {
          const ubW = world.unlockedBounds;
          const minXW = ubW ? Math.max(2, ubW.minX | 0) : 2;
          const maxXW = ubW ? Math.min(world.w - 3, (ubW.maxX | 0) - 1) : world.w - 3;
          const minYW = ubW ? Math.max(2, ubW.minY | 0) : 2;
          const maxYW = ubW ? Math.min(world.h - 3, (ubW.maxY | 0) - 1) : world.h - 3;
          for (let attempt = 0; attempt < 8; attempt++) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 7 + Math.floor(Math.random() * 9);
            const px = Math.max(minXW, Math.min(maxXW, Math.round(this.x + Math.cos(ang) * rad)));
            const py = Math.max(minYW, Math.min(maxYW, Math.round(this.y + Math.sin(ang) * rad)));
            const pt = world.grid[py][px];
            if (pt && !pt.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(px, py)) &&
                !pt.isIndoors && !Sim.isAnyDoorTile(pt.type) && this.isPassableForPath(pt) &&
                (Math.abs(px - this.x) + Math.abs(py - this.y)) >= 4) {
              wp = { x: px, y: py, ticks: 26 };
              break;
            }
          }
        }
        this.patrolTarget = wp;
      }

      // v2.5.1: Prioritize active/exposed secret societies before routine street patrol!
      if (this.stepSocietyInvestigation && world.societies && world.societies.length > 0 &&
          (!this.societyId || this.societyId === 0)) {
        let hasActiveExposedSoc = false;
        for (let si = 0; si < world.societies.length; si++) {
          const sc = world.societies[si];
          if (sc && sc.active && !sc.dismantled && !sc.warrantIssued &&
              ((sc.exposedMemberIds && sc.exposedMemberIds.length > 0) || (sc.sleuthProgress || 0) > 0)) {
            hasActiveExposedSoc = true;
            break;
          }
        }
        if (hasActiveExposedSoc && this.stepSocietyInvestigation(world, npcs, log, false, null, true)) {
          return true;
        }
      }

      if (this.patrolTarget) {
        const pt = this.patrolTarget;
        pt.ticks--;
        const watchName = pt.watchName;
        const px0 = this.x;
        const py0 = this.y;
        if (this.moveToward(world, pt.x, pt.y) && (this.x !== px0 || this.y !== py0)) {
          const isNightShift = world.hour >= 20.0 || world.hour < 5.5;
          this.action = watchName
            ? `Keeping watch on ${watchName}`
            : (isNightShift ? 'Night watch patrol' : 'Patrolling village streets');
          return true;
        }
        this.patrolTarget = null;
      }
      if (this.hasTrait('inquisitor') && world.getSpecialistCoverage &&
          world.getSpecialistCoverage(npcs).freeSleuths === 0 &&
          this.stepSocietyInvestigation &&
          this.stepSocietyInvestigation(world, npcs, log, false, null, true)) {
        return true;
      }
      return false;
    }

    // 3. HEALER: bind wounds, adopt orphans, deliver food/warmth, forage herbs for Apothecary & hold apothecary/hearth post!
    if (role === 'Healer') {
      if (this.tryHealWounded(world, npcs, log)) return true;
      if (this.homeRoomId > 0 && this.tryAdoptOrphan(world, npcs, log)) return true;
      if (this.tryCaregiveFamily(world, npcs, log)) return true;
      if (world.gaolEstateId > 0 && this.tryDeliverPrisonerRation && this.tryDeliverPrisonerRation(world, npcs, log)) return true;
      if (this.tryForageAndDeliverHerbsForApothecary && this.tryForageAndDeliverHerbsForApothecary(world, npcs, log, 28)) return true;
      if (world.hour >= 6.0 && world.hour < 17.5 &&
          !this.onCd(Sim.CD.APOTHECARY_POST, world.tickCount) &&
          !(this.isLockedToOtherActivity && this.isLockedToOtherActivity('healer_post', world.tickCount))) {
        const isCleanAnchor = (pos) => {
          if (!pos || !world.inBounds(pos.x, pos.y)) return false;
          const pt = world.grid[pos.y][pos.x];
          if (!pt || pt.onFire) return false;
          if (pt.isIndoors && pt.roomId > 0 && this.isRoomBloodiedForMe && this.isRoomBloodiedForMe(world, pt.roomId)) {
            return false;
          }
          return true;
        };
        let healAnchor = null;
        if (world.findAccessibleSpecialistProp) {
          const shelfProp = world.findAccessibleSpecialistProp(this, T.APOTHECARY_SHELF, npcs);
          if (isCleanAnchor(shelfProp)) {
            healAnchor = shelfProp;
          } else {
            const alembicProp = world.findAccessibleSpecialistProp(this, T.ALEMBIC, npcs);
            if (isCleanAnchor(alembicProp)) healAnchor = alembicProp;
          }
        }
        if (!healAnchor && world.tavern && world.tavern.hearthX >= 0 && world.tavern.hearthY >= 0 &&
            world.inBounds(world.tavern.hearthX, world.tavern.hearthY)) {
          const tht = world.grid[world.tavern.hearthY][world.tavern.hearthX];
          if (tht && tht.type === T.HEARTH && tht.isIndoors &&
              isCleanAnchor({ x: world.tavern.hearthX, y: world.tavern.hearthY })) {
            healAnchor = { x: world.tavern.hearthX, y: world.tavern.hearthY };
          }
        }
        if (!healAnchor && this.homeRoomId > 0 && world.getRoomById &&
            !(this.isRoomBloodiedForMe && this.isRoomBloodiedForMe(world, this.homeRoomId))) {
          const hrm = world.getRoomById(this.homeRoomId);
          if (hrm) {
            for (let hy = hrm.minY; hy <= hrm.maxY && !healAnchor; hy++) {
              for (let hx = hrm.minX; hx <= hrm.maxX; hx++) {
                const ht = world.grid[hy][hx];
                if (ht && ht.isIndoors && ht.roomId === hrm.id && ht.type === T.HEARTH && !ht.onFire) {
                  healAnchor = { x: hx, y: hy };
                  break;
                }
              }
            }
          }
        }
        if (!healAnchor) {
          healAnchor = this.findNearestReachableTile(world, T.HEARTH, 18, (t) =>
            t.isIndoors && t.fuel > 0 && !t.onFire &&
            !(t.roomId > 0 && this.isRoomBloodiedForMe && this.isRoomBloodiedForMe(world, t.roomId))
          );
        }
        if (healAnchor) {
          if (this.stepWorkplaceAnchor(world, healAnchor.x, healAnchor.y, 'Heading to apothecary hearth', 'Preparing herbal poultices', 55, true)) {
            if (this.setActivityLock) this.setActivityLock('healer_post', world.tickCount + 85);
            return true;
          }
          if (this.clearActivityLock) this.clearActivityLock('healer_post');
          this.setCd(Sim.CD.APOTHECARY_POST, world.tickCount + 240);
        } else {
          if (this.clearActivityLock) this.clearActivityLock('healer_post');
          this.setCd(Sim.CD.APOTHECARY_POST, world.tickCount + 240);
        }
      }
      return false;
    }

    // 3b. GRAVETENDER: morgue custody pipeline, slab crafting, blood scrubbing, autopsies, burials/reinterments, tend cemetery graves & keep vigil!
    if (role === 'Gravetender') {
      if (!this.hasTrait('pacifist') && this.tool === 'none' && this.tryCraftTool(world, log)) return true;
      if (this.tryEquipFromArmory && this.tryEquipFromArmory(world, npcs, log)) return true;
      if (this.stepGravetenderCustodyLoop && this.stepGravetenderCustodyLoop(world, npcs, log)) {
        return true;
      }
      // v3.5.1: Guarantee an intact Morgue Slab exists right after active corpse custody (works even when homeless!)
      const slabMissing = Boolean(world._morgueSlabNeeded) || !(world.findAnyIntactMorgueSlab && world.findAnyIntactMorgueSlab());
      if (slabMissing && this.tryCraftMorgueSlab && this.tryCraftMorgueSlab(world, npcs, log)) {
        return true;
      }
      if (this.tryScrubBloodstainedFloor && this.tryScrubBloodstainedFloor(world, npcs, log)) {
        return true;
      }
      if (this.tryCraftMorgueSlab && this.tryCraftMorgueSlab(world, npcs, log)) {
        return true;
      }
      if (world.activeCases && world.activeCases.length > 0 && this.stepInvestigateMurder(world, npcs, log)) {
        return true;
      }
      if (this.pendingMemorial && this.stepMemorialBurialV120 && this.stepMemorialBurialV120(world, npcs, log)) {
        return true;
      }
      if (this.tryClaimEmergencyIndoorBurial && this.tryClaimEmergencyIndoorBurial(world, npcs, log)) {
        return true;
      }
      if (this.tryReinterStreetCairn && this.tryReinterStreetCairn(world, npcs, log)) {
        return true;
      }
      let graveSpot = null;
      if (world.cemetery && world.cemetery.consecrated && world.inBounds(world.cemetery.cx, world.cemetery.cy)) {
        graveSpot = { x: world.cemetery.cx, y: world.cemetery.cy };
      } else if (world._activeCairns && world._activeCairns.length > 0) {
        const ha = this.getHomeSearchAnchor(world);
        let bestGd = 9999;
        for (let ci = 0; ci < world._activeCairns.length; ci++) {
          const cp = world._activeCairns[ci];
          if (!world.inBounds(cp.x, cp.y) || this.isTargetBlacklisted(world, cp.x, cp.y)) continue;
          const ct = world.grid[cp.y][cp.x];
          if (!ct || ct.type !== T.MEMORIAL || ct.onFire) continue;
          const gd = Math.abs(cp.x - ha.x) + Math.abs(cp.y - ha.y) + (Math.abs(cp.x - this.x) + Math.abs(cp.y - this.y)) * 0.25;
          if (gd < bestGd && gd <= 72) {
            bestGd = gd;
            graveSpot = { x: cp.x, y: cp.y };
          }
        }
      } else {
        graveSpot = this.findNearestReachableTile(world, T.MEMORIAL, 36);
      }
      let prepSpot = null;
      if (!graveSpot) {
        const ownSlab = world.findMorgueSlabForNpc ? world.findMorgueSlabForNpc(this) : null;
        if (ownSlab) {
          prepSpot = { x: ownSlab.x, y: ownSlab.y };
        } else if (world.cemetery && world.cemetery.cx >= 0 && world.cemetery.cy >= 0 && world.inBounds(world.cemetery.cx, world.cemetery.cy)) {
          prepSpot = { x: world.cemetery.cx, y: world.cemetery.cy };
        } else if (this.homeRoomId > 0) {
          prepSpot = this.findHomeTile(world);
        }
        if (!prepSpot) {
          prepSpot = this.findNearestReachableTile(world, T.STONE_NODE, 24) ||
                     this.findNearestReachableTile(world, T.HEARTH, 20) ||
                     this.findNearestReachableTile(world, T.CAMPFIRE, 20);
        }
      }
      if (world.tickCount >= (this._graveTendCooldownUntil || 0) && !this.hasActiveWorkErrand(world) && !this.wouldTriggerWeatherOrDuskRetreat(world)) {
        const tendSpot = graveSpot || prepSpot;
        if (tendSpot) {
          const gd = Math.abs(tendSpot.x - this.x) + Math.abs(tendSpot.y - this.y);
          if (gd <= 2) {
            if (graveSpot && world.cemetery && world.cemetery.consecrated && (world.isDuskOrDarkStorm ? world.isDuskOrDarkStorm() : world.hour >= 18)) {
              for (let ly = Math.max(1, world.cemetery.minY - 1); ly <= Math.min(world.h - 2, world.cemetery.maxY + 1); ly++) {
                for (let lx = Math.max(1, world.cemetery.minX - 1); lx <= Math.min(world.w - 2, world.cemetery.maxX + 1); lx++) {
                  const lt = world.grid[ly][lx];
                  if (lt.type === T.TORCH_POST && lt.lampSnuffedUntil > world.tickCount) {
                    lt.lampSnuffedUntil = 0;
                    world.lightDirty = true;
                  }
                }
              }
            }
            this.applyGravetenderSublimation(world, graveSpot ? 'vigil' : 'prep');
            this._graveTendCooldownUntil = world.tickCount + (graveSpot ? 360 : 300);
            this.action = graveSpot ? 'Tending cemetery graves & lanterns' : 'Preparing burial grounds & biers';
            this._didStationaryWork = true;
            this.moveCooldown = 5;
            return true;
          }
          if (this.moveToward(world, tendSpot.x, tendSpot.y)) {
            this.action = graveSpot ? 'Tending cemetery graves & lanterns' : 'Preparing burial grounds & biers';
            return true;
          }
        }
      }
      if (this.inventory.wood < 3 && this.freeCarrySpace() >= 2 && world.stats.treeCount > Math.round(60 * (world.areaScale || 1)) &&
          !(this.shouldStaySheltered && this.shouldStaySheltered(world))) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 3 - this.inventory.wood, 22)) return true;
        return this.seekAndHarvest(world, T.TREE, 'Cutting cemetery lantern wood', log, false);
      }
      if (world.hour >= 6.0 && world.hour < 17.5 && !(this.shouldStaySheltered && this.shouldStaySheltered(world))) {
        const vigilSpot = graveSpot || prepSpot;
        const moveLbl = graveSpot ? 'Returning to cemetery' : 'Heading to tend burial biers';
        const dwellLbl = graveSpot ? 'Keeping vigil at the cemetery' : 'Preparing burial grounds & biers';
        if (vigilSpot && this.stepWorkplaceAnchor(world, vigilSpot.x, vigilSpot.y, moveLbl, dwellLbl, 55, false)) {
          this._lastGravetenderVocationTick = world.tickCount;
          if (this._didStationaryWork && this.darkUrge > 0.12 &&
              (this.psyche !== undefined ? this.psyche : 80) >= 45 && this.hunger >= 35 &&
              !this.hasActivePersonalVendettaOrFeud(world, npcs)) {
            this.darkUrge = Math.max(0.12, this.darkUrge - 0.00055);
          }
          return true;
        }
      }
      return false;
    }

    // 7. TAVERNKEEP: brew safe-surplus mead/ale by day & tend Civic Mead Hall bar at evening!
    if (role === 'Tavernkeep' && this.stepTavernkeepDuty) {
      if (this.tryScrubBloodstainedFloor && this.tryScrubBloodstainedFloor(world, npcs, log)) return true;
      return this.stepTavernkeepDuty(world, npcs, log);
    }

    // 4. MASON: construct commissioned homes, civic blueprints, patch/re-seal cottages, pave cobble roads, upgrade walls, stockpile stone depot & dress stone!
    if (role === 'Mason') {
      if (!this.hasTrait('pacifist') && this.tool === 'none' && this.tryCraftTool(world, log)) return true;
      if (this.tryEquipFromArmory && this.tryEquipFromArmory(world, npcs, log)) return true;
      if (this.stepMasonConstructionDuty && this.stepMasonConstructionDuty(world, npcs, log)) {
        return true;
      }
      if (this.tryBuildCivicGaol && this.tryBuildCivicGaol(world, npcs, log)) {
        return true;
      }
      if ((world.mootHallProject || (world.day >= 5 && world.hasCompletedMootHall && !world.hasCompletedMootHall())) &&
          this.tryBuildCivicMootHall && this.tryBuildCivicMootHall(world, npcs, log)) {
        return true;
      }
      if ((world.guildhallProject || (world.hasAnySeatedSectorManager && world.hasAnySeatedSectorManager() && world.hasCompletedGuildhall && !world.hasCompletedGuildhall())) &&
          this.tryBuildCivicGuildhall && this.tryBuildCivicGuildhall(world, npcs, log)) {
        return true;
      }
      if (this.isErrandLockedToOther(world, 'village_masonry')) return false;
      if (this.stepLightMaintenance(world, log)) return true;
      if (world._clearTileCount > 0 && this.hunger >= 45 && this.warmth >= 42 &&
          this.stepClearMarkedTile && this.stepClearMarkedTile(world, npcs, log)) {
        return true;
      }
      if (this.trySalvageRuin(world, npcs, 'stone', log)) return true;
      if (this.homeRoomId > 0 && !this.isErrandLockedToOther(world, 'home_furnish') && this.maintainAndFurnishHome(world, npcs, log)) return true;
      if (!this.hasActiveWorkErrand(world) && !(this.shouldStaySheltered && this.shouldStaySheltered(world)) &&
          this.stepBridgeMaintenanceAndConstruction && this.stepBridgeMaintenanceAndConstruction(world, npcs, log)) {
        return true;
      }
      if ((!this.hasActiveWorkErrand(world) || this._errandDomain === 'civic_lamp') &&
          (this._errandDomain === 'civic_lamp' || Math.random() < 0.30) &&
          this.tryBuildCivicLamp && this.tryBuildCivicLamp(world, npcs, log)) {
        return true;
      }
      // v2.8.1a: Connect Civic Spine (Moot Hall / Mead Hall / Bridges) before routine private wall retrofits
      if (!world.mootHallProject && !world.guildhallProject && !world.tavernProject && !world.gaolProject && !world.boardingHallProject &&
          (this._roadJob || ((world.mootHall || world.tavern) && ((world.stats.dirtPaths || 0) + (world.stats.cobbleRoads || 0)) < 12)) &&
          this.tryPaveCobbleRoad && this.tryPaveCobbleRoad(world, npcs, log)) {
        return true;
      }

      // v1.7.8b + v2.8.3: Anchor village cottage masonry upgrades across valley; fortify Mead Hall timber walls to Stone Firebreaks once stone >= reserve!
      const masonHome = this.getHomeSearchAnchor(world);
      const myMasonEst = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      const tavernReserve = (Sim.CONFIG && Sim.CONFIG.TAVERN_STONE_FORTIFY_RESERVE) ? Sim.CONFIG.TAVERN_STONE_FORTIFY_RESERVE : 24;
      const villageStoneForWalls = (world.getVillageStoredStone ? world.getVillageStoredStone() : 0) + (this.inventory.stone || 0);
      const canFortifyTavern = villageStoneForWalls >= tavernReserve;
      let woodCabinWall = null;
      let bestWallScore = 9999;
      let bestD = 9999;
      if (world.rooms && world.rooms.length > 0) {
        for (let ri = 0; ri < world.rooms.length; ri++) {
          const rm = world.rooms[ri];
          if (!rm || (world.isCustodyRoom ? world.isCustodyRoom(rm) : rm.isGaolRoom)) continue;
          if (rm.isTavernRoom && !canFortifyTavern) continue;
          const rmEst = world.getEstateIdForRoom ? world.getEstateIdForRoom(rm.id) : 0;
          const rmEstObj = (rmEst > 0 && world.getEstateById) ? world.getEstateById(rmEst) : null;
          if (rmEstObj && world.canEstateUseStoneWalls && !world.canEstateUseStoneWalls(rmEstObj, null, npcs)) continue;
          if (myMasonEst > 0 && rmEst > 0 && world.areEstatesFeuding && world.areEstatesFeuding(myMasonEst, rmEst)) continue;
          const ownBonus = rm.isTavernRoom ? -36 : ((myMasonEst > 0 && rmEst === myMasonEst) ? -24 : 0);
          const bx0 = Math.max(1, rm.minX - 1);
          const bx1 = Math.min(world.w - 2, rm.maxX + 1);
          const by0 = Math.max(1, rm.minY - 1);
          const by1 = Math.min(world.h - 2, rm.maxY + 1);
          for (let y = by0; y <= by1; y++) {
            for (let x = bx0; x <= bx1; x++) {
              const t = world.grid[y][x];
              if (t.type !== T.WOOD_WALL || Sim.isAnyDoorTile(t.type) || t.onFire || this.isTargetBlacklisted(world, x, y)) continue;
              if (world.wallBordersIndoorRoom(x, y) <= 0) continue;
              const dHome = Math.abs(x - masonHome.x) + Math.abs(y - masonHome.y);
              const dSelf = Math.abs(x - this.x) + Math.abs(y - this.y);
              const sc = dHome + dSelf * 0.35 + ownBonus;
              if (sc < bestWallScore) {
                bestWallScore = sc;
                bestD = dSelf;
                woodCabinWall = { x, y, isTavernWall: Boolean(rm.isTavernRoom), rmId: rm.id };
              }
            }
          }
        }
      }
      if (woodCabinWall) {
        if (this.inventory.stone < 1) {
          if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries = 1;
          this.commitWorkErrand(world, 'village_masonry', 90);
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 1, 40)) return true;
          return this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for village masonry', log, false);
        }
        if (bestD <= 1) {
          if (Sim.isAnyDoorTile(world.grid[woodCabinWall.y][woodCabinWall.x].type)) return false;
          const wasTavernFortified = Boolean(world.tavern && world.tavern.isStoneFortified);
          world.setTile(woodCabinWall.x, woodCabinWall.y, T.STONE_WALL, null, this);
          if (this.hasTrait('master_mason')) {
            world.grid[woodCabinWall.y][woodCabinWall.x].integrity = Math.round(T.STONE_WALL.maxIntegrity * 1.35);
          }
          if (world.ensureEstateConnectivity && world.structureEstateGrid) {
            const mEid = world.structureEstateGrid[woodCabinWall.y * world.w + woodCabinWall.x];
            if (mEid > 0) world.ensureEstateConnectivity(mEid);
          }
          this.inventory.stone--;
          this.clearWorkErrand('village_masonry');
          if (woodCabinWall.isTavernWall) {
            this.action = 'Fortifying Mead Hall walls with stone';
            let remainingWood = 0;
            const trm = world.getRoomById ? world.getRoomById(woodCabinWall.rmId) : null;
            if (trm) {
              for (let ty = Math.max(1, trm.minY - 1); ty <= Math.min(world.h - 2, trm.maxY + 1); ty++) {
                for (let tx = Math.max(1, trm.minX - 1); tx <= Math.min(world.w - 2, trm.maxX + 1); tx++) {
                  if (world.grid[ty][tx].type === T.WOOD_WALL && world.wallBordersIndoorRoom(tx, ty) > 0) remainingWood++;
                }
              }
            }
            if (remainingWood === 0 && world.tavern && !wasTavernFortified) {
              world.tavern.isStoneFortified = true;
              const emitLog = typeof log === 'function' ? log : world.log;
              if (emitLog) {
                emitLog(
                  `\uD83C\uDFF0 MEAD HALL FORTIFIED! ${this.name} (Mason) finished reinforcing the Grand Mead Hall's outer walls in dressed stone!`,
                  'build',
                  { pos: [woodCabinWall.x, woodCabinWall.y], npcId: this.id }
                );
              }
            }
          } else {
            this.action = 'Masonry upgrade on cottage wall';
          }
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
        if (this.moveAdjacentTo(world, woodCabinWall.x, woodCabinWall.y)) {
          this.commitWorkErrand(world, 'village_masonry', 90);
          this.action = woodCabinWall.isTavernWall ? 'Walking to fortify Mead Hall' : 'Walking to reinforce neighbor cottage';
          return true;
        }
      }
      if (this.tryPaveCobbleRoad && this.tryPaveCobbleRoad(world, npcs, log)) {
        return true;
      }
      // v1.7.0 / v1.7.8b Tier-2 Prestige Masonry Upgrades (HARDWOOD_WALL / ASHLAR_WALL / IRON_DOOR — room-anchored across valley!)
      if ((this.inventory.ashlar || 0) >= 1 || (this.inventory.hardwood || 0) >= 1 || (this.inventory.ingot || 0) >= 1) {
        let bestUp = null;
        let bestUpScore = 9999;
        if (world.rooms && world.rooms.length > 0) {
          for (let ri = 0; ri < world.rooms.length; ri++) {
            const rm = world.rooms[ri];
            if (!rm || (world.isCustodyRoom ? world.isCustodyRoom(rm) : rm.isGaolRoom)) continue;
            const rmEst = world.getEstateIdForRoom ? world.getEstateIdForRoom(rm.id) : 0;
            if (myMasonEst > 0 && rmEst > 0 && world.areEstatesFeuding && world.areEstatesFeuding(myMasonEst, rmEst)) continue;
            const ownBonus = (myMasonEst > 0 && rmEst === myMasonEst) ? -30 : 0;
            const bx0 = Math.max(1, rm.minX - 1);
            const bx1 = Math.min(world.w - 2, rm.maxX + 1);
            const by0 = Math.max(1, rm.minY - 1);
            const by1 = Math.min(world.h - 2, rm.maxY + 1);
            for (let ty = by0; ty <= by1; ty++) {
              for (let tx = bx0; tx <= bx1; tx++) {
                if (this.isTargetBlacklisted(world, tx, ty)) continue;
                const ut = world.grid[ty][tx];
                if (!ut || ut.onFire) continue;
                let nextType = null;
                let matKey = '';
                if ((this.inventory.ashlar || 0) >= 1 && ut.type === T.STONE_WALL && world.wallBordersIndoorRoom(tx, ty) > 0) {
                  nextType = T.ASHLAR_WALL; matKey = 'ashlar';
                } else if ((this.inventory.hardwood || 0) >= 1 && ut.type === T.WOOD_WALL && world.wallBordersIndoorRoom(tx, ty) > 0) {
                  nextType = T.HARDWOOD_WALL; matKey = 'hardwood';
                } else if ((this.inventory.ingot || 0) >= 1 && ut.type === T.WOOD_DOOR) {
                  nextType = T.IRON_DOOR; matKey = 'ingot';
                }
                if (!nextType) continue;
                const dHome = Math.abs(tx - masonHome.x) + Math.abs(ty - masonHome.y);
                const dSelf = Math.abs(tx - this.x) + Math.abs(ty - this.y);
                const sc = dHome + dSelf * 0.35 + ownBonus;
                if (sc < bestUpScore) {
                  bestUpScore = sc;
                  bestUp = { tx, ty, ud: dSelf, nextType, matKey };
                }
              }
            }
          }
        }
        if (bestUp) {
          if (bestUp.ud <= 1) {
            world.setTile(bestUp.tx, bestUp.ty, bestUp.nextType, null, this);
            this.inventory[bestUp.matKey] = Math.max(0, (this.inventory[bestUp.matKey] || 0) - 1);
            this.action = `Upgraded structure to ${bestUp.nextType.name}`;
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, bestUp.tx, bestUp.ty)) {
            this.action = `Upgrading wall to ${bestUp.nextType.name}`;
            return true;
          }
        }
      }
      if ((this.inventory.ashlar || 0) >= 2 && this.depositMaterialToDepot && this.depositMaterialToDepot(world, 'ashlar', 1, 10, 24)) {
        return true;
      }
      if (this.inventory.stone >= 2 && this.depositMaterialToDepot && this.depositMaterialToDepot(world, 'stone', 1, 12, 24)) {
        return true;
      }
      const shelteredMason = Boolean(this.shouldStaySheltered && this.shouldStaySheltered(world));
      const masonFrostOk = Boolean(this.hasTrait && this.hasTrait('frostborn') && world.weather !== 'Rain' && this.warmth >= 45);
      const badQuarryWeather = !masonFrostOk && (
        shelteredMason ||
        world.weather === 'Snow' ||
        world.weather === 'Rain' ||
        world.ambientTemp <= 0 ||
        this.warmth < 50 ||
        world.tickCount < (this._quarryWeatherCdUntil || 0)
      );
      const canTrekMason = !badQuarryWeather && Boolean(this.canStartOutdoorResourceTrek && this.canStartOutdoorResourceTrek(world));
      let inQuarryTrek = this._actLockDomain === 'quarry_trek' && world.tickCount < (this._actLockUntil || 0);
      if (badQuarryWeather && inQuarryTrek) {
        this.clearActivityLock('quarry_trek');
        inQuarryTrek = false;
      }
      // Finish stashing surplus berries BEFORE starting a brand-new quarry trek!
      if (!inQuarryTrek && this.inventory.berries > 2 && this.freeCarrySpace() <= 2) {
        return false;
      }
      const masonToolDef = Sim.CONFIG.TOOLS[this.tool] || Sim.CONFIG.TOOLS.none;
      if ((inQuarryTrek || canTrekMason) && masonToolDef.canHarvestTier2 && ((world.stats && world.stats.storedAshlar) || 0) < 10 &&
          (this.inventory.ashlar || 0) < 2 && this.freeCarrySpace() > 0 && !this.isEurekaChoreExempt(world)) {
        if (this.seekAndHarvest(world, T.GRANITE_NODE, 'Quarrying granite ashlar blocks', log, false, 40)) {
          this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 55);
          this.setActivityLock('quarry_trek', world.tickCount + 65, this._targetX, this._targetY, 'quarry_trek');
          return true;
        }
      }
      if ((inQuarryTrek || canTrekMason) && ((world.stats && world.stats.storedStone) || 0) < 12 &&
          this.inventory.stone < 3 && this.freeCarrySpace() > 0 &&
          !this.isEurekaChoreExempt(world)) {
        if (this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for village depot', log, false)) {
          this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 45);
          this.setActivityLock('quarry_trek', world.tickCount + 65, this._targetX, this._targetY, 'quarry_trek');
          return true;
        }
        return false;
      }
      if (world.hour >= 6.0 && world.hour < 17.5 && !shelteredMason) {
        if (!this.homeProject && (world._waterTileCount || 0) >= 260 && world.day >= 2 &&
            this.tryBuildFishingDock && this.tryBuildFishingDock(world, log)) {
          return true;
        }
        if (this.stepPlazaGrowthDuty && this.stepPlazaGrowthDuty(world, npcs, log)) {
          return true;
        }
        const masonSpot = this.findHomeAnchoredStorage(world, (t, sx, sy) => t.type === T.STONE_GRANARY && this.isFriendlyStorage(world, t, sx, sy), 72) ||
                          this.findNearestReachableTile(world, T.COBBLE_ROAD, 36) ||
                          (this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY) ? { x: this.houseX, y: this.houseY } : null);
        if (masonSpot && this.stepWorkplaceAnchor(world, masonSpot.x, masonSpot.y, 'Heading to stone yard', 'Dressing stone blocks', 50, true)) {
          return true;
        }
      }
      return false;
    }

    // 5. PROVISIONER: tend smokehouse drying racks, stoke curing fires, harvest berries, & hold smokehouse hub!
    if (role === 'Provisioner') {
      if (this.isEurekaChoreExempt(world)) return false;
      if (this.isHarvestHaulLocked && this.isHarvestHaulLocked(world)) {
        if (this.tryDepositCultivatorHarvest && this.tryDepositCultivatorHarvest(world)) return true;
        return false;
      }
      // v2.9.6h: Prioritize staking/completing the village's first Smokehouse above routine berry-drying
      if (world.hour >= 5.5 && world.hour < 19.5 && this.hunger >= 35 && this.warmth >= 35 &&
          !(this.shouldStaySheltered && this.shouldStaySheltered(world)) &&
          world.countIndustrialWorkshops && world.countIndustrialWorkshops('smokehouse') === 0 &&
          world.canBuildNextFacility && world.canBuildNextFacility('smokehouse') &&
          this.tryBuildIndustrialWorkshop &&
          this.tryBuildIndustrialWorkshop(world, npcs, log, 'smokehouse')) {
        return true;
      }
      if (this.handleStorageAndPreservation(world, log, false)) return true;
      const stProv = world.stats || {};
      const storedFoodProv = (stProv.storedBerries || 0) + (stProv.storedRations || 0) + (stProv.storedGrain || 0) + (stProv.storedSmokedMeat || 0) + (stProv.storedSmokedFish || 0);
      let livingPopProv = 0;
      if (npcs) {
        for (let pi = 0; pi < npcs.length; pi++) {
          const pn = npcs[pi];
          if (pn && pn.alive && !pn.isOffMap && !pn.isExiled) livingPopProv++;
        }
      }
      livingPopProv = Math.max(1, livingPopProv);
      const dryStoredProv = (stProv.storedRations || 0) + (stProv.storedSmokedMeat || 0) + (stProv.storedSmokedFish || 0);
      const rawBacklogToCure = (stProv.storedBerries || 0) >= 18 && dryStoredProv < Math.max(30, livingPopProv * 2);
      const lowWinterReserves = (storedFoodProv / livingPopProv) < 10.0;
      const provCutoffHour = lowWinterReserves ? 18.5 : 17.0;
      if (!rawBacklogToCure && world.season !== 'Winter' && world.hour < provCutoffHour &&
          !(this.hasActiveEveningLeisureLock && this.hasActiveEveningLeisureLock(world)) &&
          this.canStartOutdoorResourceTrek(world) &&
          (lowWinterReserves || !this.onCd(Sim.CD.PROVISION_RACK, world.tickCount)) &&
          this.freeCarrySpace() >= 2 && this.campHasStorageRoom(world)) {
        const rackHasRoom = Boolean(this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.DRYING_RACK || !tile.storage || !this.isFriendlyStorage(world, tile, sx, sy)) return false;
          return (tile.storage.berries + tile.storage.rations) < tile.type.cap;
        }, 48));
        const rawLow = (stProv.storedBerries || 0) < Math.max(40, livingPopProv * 6) || this.inventory.berries < 4;
        if (rackHasRoom || rawLow || lowWinterReserves) {
          const started = this.seekAndHarvest(world, T.BERRY_BUSH, 'Provisioning berries for drying racks', log, false);
          if (!started || (this._didStationaryWork && !lowWinterReserves)) {
            this.setCd(Sim.CD.PROVISION_RACK, world.tickCount + (lowWinterReserves ? 18 : 65));
          }
          if (started) return true;
        }
      }
      if (world.hour >= 6.0 && world.hour < 17.5 && !(this.shouldStaySheltered && this.shouldStaySheltered(world))) {
        const hubSpot = this.findHomeAnchoredStorage(world, (t, sx, sy) => (t.type === T.DRYING_RACK || t.type === T.STONE_GRANARY) && this.isFriendlyStorage(world, t, sx, sy), 72) ||
                        (this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY) ? { x: this.houseX, y: this.houseY } : null);
        if (hubSpot && this.stepWorkplaceAnchor(world, hubSpot.x, hubSpot.y, 'Heading to smokehouse', 'Tending smokehouse & rations', 50, true)) {
          return true;
        }
      }
      return false;
    }

    // 5b. HUNTER: unified woods & water specialist — wild game, timber piers, fish traps, shoreline angling, curing delivery & perimeter defense!
    if (role === 'Hunter') {
      if (this.tool === 'none' && this.tryCraftTool(world, log)) return true;
      if (this.tryEquipFromArmory && this.tryEquipFromArmory(world, npcs, log)) return true;

      // Assist Watchmen when Outlands exiles raid the valley perimeter
      if (!this.hasTrait('pacifist') && !this.hasTrait('coward') && this.hp >= 42 && npcs) {
        const hasBridge = world.hasAnyRiverBridge ? world.hasAnyRiverBridge() : true;
        let raider = null;
        let bestRD = 29;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isImprisoned || !o.isExiled) continue;
          if (!world.inBounds(o.x, o.y)) continue;
          if (!hasBridge && world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, o.x, o.y)) continue;
          const isThreat = Boolean(o.exileMission) ||
            Boolean(world.minDistToClanTown && world.minDistToClanTown(o.x, o.y, npcs) <= 18);
          if (!isThreat) continue;
          const rd = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
          if (rd < bestRD) {
            bestRD = rd;
            raider = o;
          }
        }
        if (raider) {
          if (world.reportToWatch && world.watchDispatchUntil <= world.tickCount) {
            world.reportToWatch(this, raider, 'exile', raider.x, raider.y, npcs, log);
          }
          if (bestRD <= 2) {
            this.combatTargetId = raider.id;
            this.combatTimer = 28;
            this.isNonLethalBrawl = false;
            this._lethalFightTargetId = raider.id;
            this.action = `Intercepting exile raider ${raider.name}`;
            return this.stepCombat(world, npcs, log);
          }
          if (this.moveToward(world, raider.x, raider.y)) {
            this.action = 'Intercepting exile raider';
            return true;
          }
        }
      }

      // Deliver & cure carried wild game AND fish at drying racks / curing fires
      if ((this.inventory.rawMeat || 0) > 0 || (this.inventory.rawHide || 0) > 0 || (this.inventory.rawFish || 0) > 0) {
        if (this.tryProcessRawGame && this.tryProcessRawGame(world, log)) return true;
      }
      if (((this.inventory.smokedMeat || 0) >= 2 || (this.inventory.smokedFish || 0) >= 2 || (this.inventory.curedLeather || 0) >= 1) &&
          this.tryDepositCultivatorHarvest && this.tryDepositCultivatorHarvest(world)) {
        return true;
      }

      // v3.2.0: Priority crop-raid complaints & raided-plot patrol (runs ahead of fishing/traps!)
      if (!this.hasTrait('pacifist') && world.hunterComplaints && world.hunterComplaints.length > 0 &&
          this._priorityHuntUntil <= world.tickCount) {
        let bestComp = null;
        let bestCD = 99999;
        for (let ci = 0; ci < world.hunterComplaints.length; ci++) {
          const c = world.hunterComplaints[ci];
          if (!c || c.resolved || c.assignedHunterId > 0 || world.tickCount >= c.expiresTick) continue;
          const cd = Math.abs(c.plotX - this.x) + Math.abs(c.plotY - this.y);
          if (cd < bestCD) {
            bestCD = cd;
            bestComp = c;
          }
        }
        if (bestComp) {
          bestComp.assignedHunterId = this.id;
          bestComp.acknowledged = true;
          this._priorityHuntAnimalId = bestComp.animalId || 0;
          this._priorityHuntPlotX = bestComp.plotX;
          this._priorityHuntPlotY = bestComp.plotY;
          this._priorityHuntUntil = bestComp.expiresTick;
          this._priorityComplaintId = bestComp.id;
          this._priorityPatrolTicks = 0;
          this.setCd(Sim.CD.HUNT, 0);
        }
      }
      if (!this.hasTrait('pacifist') && this._priorityHuntUntil > world.tickCount) {
        const pAn = (this._priorityHuntAnimalId > 0 && world.getWildlifeById)
          ? world.getWildlifeById(this._priorityHuntAnimalId) : null;
        if (pAn && pAn.active) {
          this._huntTargetId = pAn.id;
          this.setCd(Sim.CD.HUNT, 0);
          if (this.tryHuntWildGame && this.tryHuntWildGame(world, npcs, log)) return true;
        } else if (this._priorityHuntPlotX >= 0 && world.inBounds(this._priorityHuntPlotX, this._priorityHuntPlotY)) {
          // Check for any wildlife still lurking near the raided plot
          if (world.wildlife) {
            for (let wi = 0; wi < world.wildlife.length; wi++) {
              const an = world.wildlife[wi];
              if (!an || !an.active) continue;
              if (Math.abs(an.x - this._priorityHuntPlotX) + Math.abs(an.y - this._priorityHuntPlotY) <= 10) {
                this._priorityHuntAnimalId = an.id;
                this._huntTargetId = an.id;
                this.setCd(Sim.CD.HUNT, 0);
                if (this.tryHuntWildGame && this.tryHuntWildGame(world, npcs, log)) return true;
                break;
              }
            }
          }
          const pd = Math.abs(this._priorityHuntPlotX - this.x) + Math.abs(this._priorityHuntPlotY - this.y);
          if (pd <= 3) {
            this._priorityPatrolTicks = (this._priorityPatrolTicks || 0) + 1;
            this.action = 'Patrolling raided grain field';
            if (this._priorityPatrolTicks >= 20) {
              if (world.resolveHunterComplaintsForAnimal) {
                world.resolveHunterComplaintsForAnimal(this._priorityHuntAnimalId, this, npcs);
              }
              this._priorityHuntUntil = 0;
              this._priorityHuntAnimalId = 0;
              this._priorityComplaintId = 0;
            }
            return true;
          }
          if (this.moveToward(world, this._priorityHuntPlotX, this._priorityHuntPlotY)) {
            this.action = 'Patrolling raided grain field';
            return true;
          }
        }
      }

      const shelteredHunter = Boolean(this.shouldStaySheltered && this.shouldStaySheltered(world));
      const stH = world.stats || {};
      const meatStock = stH.storedSmokedMeat || 0;
      const fishStock = stH.storedSmokedFish || 0;
      let hasActiveShoals = false;
      if (world.fishShoals) {
        for (let si = 0; si < world.fishShoals.length; si++) {
          const sh = world.fishShoals[si];
          if (sh && sh.active && sh.stock >= 1) { hasActiveShoals = true; break; }
        }
      }
      let bestGameDist = 999;
      if (!this.hasTrait('pacifist') && world.wildlife) {
        for (let i = 0; i < world.wildlife.length; i++) {
          const an = world.wildlife[i];
          if (!an || !an.active) continue;
          const d = Math.abs(an.x - this.x) + Math.abs(an.y - this.y);
          if (d < bestGameDist) bestGameDist = d;
        }
      }
      const hasWaterEco = (world._waterTileCount || 0) >= 60 || hasActiveShoals;
      const allowTrapPreempt = (meatStock >= 4 && meatStock >= fishStock) || bestGameDist > 36;
      if (!shelteredHunter && world.hour >= 5.5 && world.hour < 18.5) {
        if (allowTrapPreempt && this.freeCarrySpace() >= 1 && this.trySetOrCheckFishTrap && this.trySetOrCheckFishTrap(world, npcs, log, true)) return true;
        if (!this.homeProject && hasWaterEco && allowTrapPreempt) {
          if (this.tryBuildFishingDock && this.tryBuildFishingDock(world, log)) return true;
          if (this.trySetOrCheckFishTrap && this.trySetOrCheckFishTrap(world, npcs, log, false)) return true;
        }
      }

      // Dynamically score nearest wild land game vs. nearest stocked fish shoal (balanced across winter scarcity & starting tools!)
      const winterHuntOverride = (world.season === 'Winter' || meatStock < 4) && this.warmth >= 40 && this.hunger >= 32;
      if ((this.canStartOutdoorResourceTrek(world) || winterHuntOverride) && this.freeCarrySpace() >= 1) {
        let bestFishDist = 999;
        if (hasWaterEco && world.fishShoals) {
          for (let i = 0; i < world.fishShoals.length; i++) {
            const sh = world.fishShoals[i];
            if (!sh || !sh.active || sh.stock < 1) continue;
            const d = Math.abs(sh.x - this.x) + Math.abs(sh.y - this.y);
            if (d < bestFishDist) bestFishDist = d;
          }
        }
        const fishScore = bestFishDist < 999
          ? (62 - bestFishDist + (this.tool === 'fishing_rod' ? 10 : 0) + (fishStock < meatStock ? 14 : 0))
          : -999;
        const gameToolBonus = (this.tool !== 'none' && this.tool !== 'fishing_rod') ? 6 : 4;
        const gameScarcityBonus = (meatStock === 0 ? 24 : 0) + (meatStock < fishStock ? 14 : 0) + (world.season === 'Winter' ? 16 : 0);
        const gameScore = bestGameDist < 999
          ? (62 - bestGameDist + gameToolBonus + gameScarcityBonus)
          : -999;

        if (fishScore > gameScore && fishScore > -900) {
          if (this.tryGoFishing && this.tryGoFishing(world, npcs, log)) return true;
          if (gameScore > -900 && this.freeCarrySpace() >= 1 && this.tryHuntWildGame && this.tryHuntWildGame(world, npcs, log)) return true;
        } else if (gameScore > -900) {
          if (this.freeCarrySpace() >= 1 && this.tryHuntWildGame && this.tryHuntWildGame(world, npcs, log)) return true;
          if (fishScore > -900 && this.tryGoFishing && this.tryGoFishing(world, npcs, log)) return true;
        }
      }

      // Outer Woodland Patrol during Day Shift when no game is immediately in range
      // v2.9.4: Do not preempt an active fish-trap placement walk with outer patrol
      if (this._actLockDomain === 'fish_trap' && world.tickCount < (this._actLockUntil || 0)) {
        return false;
      }
      if (world.hour >= 6.0 && world.hour < 17.5 && !shelteredHunter) {
        if (this.stepExitIndoorsFirst(world, 'Heading out to hunting grounds')) {
          this._hunterPatrolTarget = null;
          return true;
        }
        const hub = this.getHomeSearchAnchor(world);
        if (!this._hunterPatrolTarget || this._hunterPatrolTarget.ticks <= 0 ||
            (Math.abs(this._hunterPatrolTarget.x - this.x) + Math.abs(this._hunterPatrolTarget.y - this.y) <= 2)) {
          let wp = null;
          const hasBridge = world.hasAnyRiverBridge ? world.hasAnyRiverBridge() : true;
          const ubH = world.unlockedBounds;
          const minXH = ubH ? Math.max(2, ubH.minX | 0) : 2;
          const maxXH = ubH ? Math.min(world.w - 3, (ubH.maxX | 0) - 1) : world.w - 3;
          const minYH = ubH ? Math.max(2, ubH.minY | 0) : 2;
          const maxYH = ubH ? Math.min(world.h - 3, (ubH.maxY | 0) - 1) : world.h - 3;
          for (let attempt = 0; attempt < 12; attempt++) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 10 + Math.floor(Math.random() * 9);
            const px = Math.max(minXH, Math.min(maxXH, Math.round(hub.x + Math.cos(ang) * rad)));
            const py = Math.max(minYH, Math.min(maxYH, Math.round(hub.y + Math.sin(ang) * rad)));
            if (!world.inBounds(px, py)) continue;
            if (!hasBridge && world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, px, py)) continue;
            const idx = py * world.w + px;
            if (world.structureEstateGrid[idx] > 0 || world.lotEstateGrid[idx] > 0) continue;
            const pt = world.grid[py][px];
            if (!pt || pt.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(px, py)) ||
                pt.isIndoors || Sim.isAnyDoorTile(pt.type) || !this.isPassableForPath(pt)) continue;
            wp = { x: px, y: py, ticks: 28 };
            break;
          }
          this._hunterPatrolTarget = wp;
        }
        if (this._hunterPatrolTarget) {
          this._hunterPatrolTarget.ticks--;
          const px0 = this.x;
          const py0 = this.y;
          if (this.moveToward(world, this._hunterPatrolTarget.x, this._hunterPatrolTarget.y) &&
              (this.x !== px0 || this.y !== py0)) {
            this.action = 'Patrolling outer hunting grounds';
            return true;
          }
          this._hunterPatrolTarget = null;
        }
      }
      return false;
    }

    // 6. GROVE TENDER: plant fertile berry groves, stockpile hearth timber at woodpile depot, & tend river groves!
    if (role === 'Grove Tender') {
      if (!this.hasTrait('pacifist') && this.tool === 'none' && this.tryCraftTool(world, log)) return true;
      if (this.tryEquipFromArmory && this.tryEquipFromArmory(world, npcs, log)) return true;
      if (this._specialCd <= 0 && world.season !== 'Winter' &&
          (this._arrivedIntentTag === 'plant_grove' || (!this.hasActiveWorkErrand(world) && Math.random() < 0.55))) {
        if (this.tryPlantBerryGrove(world, log)) return true;
      }
      if ((this.inventory.hardwood || 0) >= 2 && this.depositMaterialToDepot && this.depositMaterialToDepot(world, 'hardwood', 0, 12, 24)) {
        return true;
      }
      if (this.inventory.wood >= 3 && this.depositMaterialToDepot && this.depositMaterialToDepot(world, 'wood', 1, 14, 24)) {
        return true;
      }
      const shelteredGrove = Boolean(this.shouldStaySheltered && this.shouldStaySheltered(world));
      const canTrekGrove = Boolean(this.canStartOutdoorResourceTrek && this.canStartOutdoorResourceTrek(world));
      const groveToolDef = Sim.CONFIG.TOOLS[this.tool] || Sim.CONFIG.TOOLS.none;
      if (canTrekGrove && groveToolDef.canHarvestTier2 && ((world.stats && world.stats.storedHardwood) || 0) < 12 &&
          (this.inventory.hardwood || 0) < 2 && this.freeCarrySpace() >= 2) {
        if (this.seekAndHarvest(world, T.IRONWOOD_TREE, 'Felling ironwood hardwood timber', log, false, 40)) {
          this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 55);
          return true;
        }
      }
      if (canTrekGrove && ((world.stats && world.stats.storedWood) || 0) < 14 &&
          this.inventory.wood < 4 && this.freeCarrySpace() >= 2 && world.stats.treeCount > Math.round(60 * (world.areaScale || 1))) {
        if (this.seekAndHarvest(world, T.TREE, 'Forester harvesting hearth timber', log, false)) {
          this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 45);
          return true;
        }
        return false;
      }
      if (world.hour >= 6.0 && world.hour < 17.5 && !shelteredGrove) {
        const woodYard = this.findHomeAnchoredStorage(world, (t, sx, sy) => t.storage && (t.storage.wood || 0) > 0 && this.isFriendlyStorage(world, t, sx, sy), 72) ||
                         this.findNearestReachableTile(world, T.BERRY_BUSH, 32, (t) => !t.isIndoors);
        if (woodYard && this.stepWorkplaceAnchor(world, woodYard.x, woodYard.y, 'Heading to woodyard', woodYard && world.grid[woodYard.y][woodYard.x].type === T.BERRY_BUSH ? 'Tending river groves' : 'Splitting hearth timber at woodyard', 50, true)) {
          return true;
        }
      }
      return false;
    }

    // 7. ENTERTAINER: busk, juggle, and dance in the Plaza by day & Mead Hall by evening/rain/winter
    if (role === 'Entertainer') {
      if (this.stepEntertainerDuty && this.stepEntertainerDuty(world, npcs, log)) return true;
      return false;
    }

    // 8. DRIFTER: avoid heavy labor, roam the wilds, loiter near outer fires!
    if (role === 'Drifter') {
      if (this.hasTrait('poacher') && world.tickCount >= (this._crimeDeferUntil || 0)) {
        if (this.freeCarrySpace() >= 1 && this.tryHuntWildGame && this.tryHuntWildGame(world, npcs, log)) return true;
        if (this._specialCd <= 0 && this.freeCarrySpace() > 0 && this.tryPoacherSkim(world, npcs, log)) return true;
      }
      if (world.hour >= 18.0 || world.hour < 6.0 || world.weather === 'Rain' || world.weather === 'Snow' ||
          this.warmth < 55 || (this.shouldStaySheltered && this.shouldStaySheltered(world)) ||
          this.onCd(Sim.CD.DRIFT, world.tickCount)) {
        return false;
      }
      this.setActivityLock('drift_roam', world.tickCount + 150, -1, -1, 'drift_roam');
      if (this.stepExitIndoorsFirst(world, 'Stepping out to drift')) return true;
      this.wander(world, npcs, log);
      this.action = 'Drifting on the village fringe';
      return true;
    }

    return false;
  }

  hasUncontrolledFireNear(world, radius = 4) {
    if (!world || !world.grid) return false;
    const minY = Math.max(0, this.y - radius);
    const maxY = Math.min(world.h - 1, this.y + radius);
    const minX = Math.max(0, this.x - radius);
    const maxX = Math.min(world.w - 1, this.x + radius);
    const now = world.tickCount || 0;
    for (let y = minY; y <= maxY; y++) {
      const row = world.grid[y];
      for (let x = minX; x <= maxX; x++) {
        const t = row[x];
        if (!t) continue;
        if (t.onFire || t.blazeId > 0) return true;
        if (t.lastBlazeTick > 0 && (now - t.lastBlazeTick) < 180) return true;
      }
    }
    return false;
  }

  hasControlledFireNear(world, radius = 3) {
    if (!world || !world.grid) return false;
    const T = Sim.CONFIG.TILES;
    const minY = Math.max(0, this.y - radius);
    const maxY = Math.min(world.h - 1, this.y + radius);
    const minX = Math.max(0, this.x - radius);
    const maxX = Math.min(world.w - 1, this.x + radius);
    for (let y = minY; y <= maxY; y++) {
      const row = world.grid[y];
      for (let x = minX; x <= maxX; x++) {
        const t = row[x];
        if (!t || t.onFire) continue;
        if ((t.type === T.HEARTH || t.type === T.CAMPFIRE) && t.fuel > 0) return true;
        if (t.type === T.STONE_BRAZIER && t.lampLit) return true;
      }
    }
    return false;
  }

  consumeInventory(key, amount = 1) {
    const inv = this.inventory;
    if (!inv || !key) return 0;
    const cur = inv[key] || 0;
    const amt = amount > 0 ? amount : 0;
    const taken = cur >= amt ? amt : (cur > 0 ? cur : 0);
    inv[key] = Math.max(0, cur - amt);
    return taken;
  }

  clampInventory() {
    const inv = this.inventory;
    if (!inv) return;
    const keys = Sim.INVENTORY_KEYS;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = inv[k];
      if (v < 0 || v !== v) inv[k] = 0;
    }
  }

  die(message, log, world = null, causeKey = 'combat', extraMeta = null) {
    const _wCheck = world || this._world;
    if (causeKey !== 'execution' && Sim.SpecialAbilities) {
      if (this.isSpecialGuest && !this.isCondemned && !this.wasCondemned &&
          causeKey !== 'divine_smite' && causeKey !== 'dark_smite') {
        if (this.specialGuestId === 'john_darksoul' && Sim.SpecialAbilities.tryJohnDarksoulRevive(this, _wCheck, causeKey, log)) {
          return;
        }
        if (Sim.SpecialAbilities.interceptLethalAttack(_wCheck, null, this, causeKey, this._npcs, log)) {
          return;
        }
      } else if (this.specialGuestId === 'john_darksoul' && Sim.SpecialAbilities.tryJohnDarksoulRevive(this, _wCheck, causeKey, log)) {
        return;
      }
      if (!this.isSpecialGuest && Sim.SpecialAbilities.tryEnterDeathsDoor(this, _wCheck, causeKey, this._npcs, log)) {
        return;
      }
    }
    this.clampInventory();
    if (causeKey === 'starvation' && this.hunger > 1) {
      causeKey = this.warmth <= 1 ? 'cold' : (this.lastDamageSource === 'fire' ? 'fire' : 'combat');
    }
    const prevAction = this.action;
    const wasCondemned = this.isCondemned;
    this.alive = false;
    this.causeOfDeath = causeKey || 'combat';
    this.deathTick = (world || this._world) ? (((world || this._world).tickCount) | 0) : 0;
    this.isImprisoned = false;
    this.jailedSinceTick = 0;
    this.arrestWantedUntil = 0;
    this.warmingUpIndoors = false;
    this._warmFailTicks = 0;
    this._guildOfficeNextTick = 0;
    this._guildOfficeShiftTicks = 0;
    this._eveningDestKind = '';
    this._eveningDestUntil = 0;
    this._matPickupKey = '';
    this._matPickupUntil = 0;
    if (this.escortPrisonerId > 0 && this._npcs) {
      const pr = this._npcs[this.escortPrisonerId - 1];
      if (pr && pr.detainedById === this.id) {
        pr.detainedById = 0;
        pr._escortTicks = 0;
      }
    }
    if (this.detainedById > 0 && this._npcs) {
      const esc = this._npcs[this.detainedById - 1];
      if (esc && esc.escortPrisonerId === this.id) {
        esc.escortPrisonerId = 0;
        esc._escortTicks = 0;
      }
    }
    this.detainedById = 0;
    this.escortPrisonerId = 0;
    this._escortTicks = 0;
    this.isOffMap = false;
    this._inOutlands = false;
    this.bubble = null;
    this.isSleeping = false;
    this.convoFrames = 0;
    this.combatTargetId = 0;
    this.fleeTarget = null;
    this.homeProject = null;
    this.action = 'Dead';
    const w = world || this._world;
    this.dropCarriedCorpse(w);
    if (w && w.crimeScenes) {
      for (let i = 0; i < w.crimeScenes.length; i++) {
        const rec = w.crimeScenes[i];
        if (rec && rec.claimedByGravetenderId === this.id && !rec.bodyRemoved && rec.custodyStage !== 'buried') {
          rec.claimedByGravetenderId = 0;
        }
      }
    }
    this.clearWorkErrand();
    this.clearActivityLock();
    if (w && w.removeFromOutlands) {
      w.removeFromOutlands(this);
    }
    if (typeof log !== 'function') {
      log = (w && w.addLog) ? w.addLog.bind(w) : () => {};
    }
    if (w && w.handleSocietyMemberLoss) {
      w.handleSocietyMemberLoss(this, this._npcs, log);
    }
    if (w && w.transferDeceasedOwnership) {
      w.transferDeceasedOwnership(this, this._npcs, log);
    } else if (w && w.cleanupDeadOrExiledNpcRefs) {
      w.cleanupDeadOrExiledNpcRefs(this.id, this._npcs, false, 0);
    }
    if (this.isExiled && this.calling !== 'Drifter') {
      this.formerCalling = this.formerCalling || this.calling;
      this.calling = 'Drifter';
    }
    if (Sim.Logger) {
      Sim.Logger.record('AUTOPSY', `${this.name} (G${this.gen} ${this.getStage()}) died [${causeKey}] at (${this.x},${this.y}) — ${message}`, {
        npc: this.name,
        npcId: this.id,
        gen: this.gen,
        ageDays: +this.ageDays.toFixed(1),
        stage: this.getStage(),
        calling: this.calling,
        traits: [...this.traits],
        cause: causeKey,
        hunger: +this.hunger.toFixed(1),
        warmth: +this.warmth.toFixed(1),
        hp: +this.hp.toFixed(1),
        lastAction: prevAction,
        pos: [this.x, this.y],
        isExiled: this.isExiled,
        wasCondemned,
        homeRoomId: this.homeRoomId,
        tool: this.tool,
        inv: { ...this.inventory }
      }, w);
    }
    if (w && w.recordDeath) {
      w.recordDeath(causeKey, this.ageDays, this.name);
    }

    // Audit Hearth Tribunal Execution Outcome (Justice vs. Salem Tragedy!)
    const npcs = this._npcs;
    if (this.isCondemned && this.condemnedCase && w) {
      const tc = this.condemnedCase;
      this.isCondemned = false;
      this.condemnedCase = null;
      const tcCulpritPhrase = tc.crimeType === 'racketeering'
        ? `racketeer behind ${tc.victimName}`
        : (tc.crimeType === 'dark_cult'
          ? `heretic behind ${tc.victimName}`
          : (tc.crimeType === 'arson' ? `arsonist who torched ${tc.victimName}` : `murderer of ${tc.victimName}`));
      const tcRealCulpritPhrase = tc.crimeType === 'racketeering'
        ? `racketeer behind ${tc.victimName}`
        : (tc.crimeType === 'dark_cult'
          ? `heretic behind ${tc.victimName}`
          : (tc.crimeType === 'arson' ? `arsonist behind ${tc.victimName}` : `killer of ${tc.victimName}`));
      if (this.id === tc.killerId) {
        if (!tc._verdictTruthCounted) {
          tc._verdictTruthCounted = true;
          w.stats.tribunalGuilty++;
        }
        log(
          `JUSTICE SERVED: Executed ${this.name} was indeed the true ${tcCulpritPhrase}!`,
          'crime',
          { pos: [this.x, this.y] }
        );
      } else {
        if (!tc._verdictTruthCounted) {
          tc._verdictTruthCounted = true;
          w.stats.tribunalInnocent++;
        }
        log(
          `SALEM TRAGEDY: Executed ${this.name} was INNOCENT—the real ${tcRealCulpritPhrase} remains at large!`,
          'crime',
          { pos: [this.x, this.y] }
        );
        // v1.0.1: Wrongful lethal Tribunal Execution gives surviving Partner/Parent/Child a 45% chance to awaken [Vengeful] (otherwise -0.80 grudge)
        if (npcs && tc.leadAccuserId > 0) {
          const accuser = npcs[tc.leadAccuserId - 1];
          if (accuser && accuser.alive) {
            for (let ki = 0; ki < npcs.length; ki++) {
              const kin = npcs[ki];
              if (!kin.alive || kin === this || kin === accuser) continue;
              const isImmediateFamily = kin.partnerId === this.id ||
                (kin.parentIds && (kin.parentIds[0] === this.id || kin.parentIds[1] === this.id)) ||
                (this.parentIds && (this.parentIds[0] === kin.id || this.parentIds[1] === kin.id));
              if (isImmediateFamily) {
                if (kin.awakenTraumaTrait && Math.random() < 0.45) {
                  kin.awakenTraumaTrait('vengeful', w, `Swore blood vengeance on ${accuser.name} for wrongfully executing ${this.name}`, {
                    cause: 'wrongful_execution',
                    target: accuser.name,
                    executedKin: this.name
                  });
                  kin.setVendetta(accuser.id);
                } else {
                  kin.adjustTrust(accuser.id, -0.80);
                }
              }
            }
          }
        }
      }
    }

    // Trigger Grief, Episodic Mourning & Memorial Cairn Duty among bereaved kin and witnesses
    if (w && w.inBounds && w.inBounds(this.x, this.y)) {
      const dropPos = w.findNearestPassableCorpseTile ? w.findNearestPassableCorpseTile(this.x, this.y) : { x: this.x, y: this.y };
      const dt = w.grid[dropPos.y] && w.grid[dropPos.y][dropPos.x];
      if (dt && w.crimeScenes) {
        let hasScene = false;
        for (let ci = 0; ci < w.crimeScenes.length; ci++) {
          if (w.crimeScenes[ci] && w.crimeScenes[ci].victimId === this.id) {
            hasScene = true;
            break;
          }
        }
        if (!hasScene) {
          const isIn = Boolean(dt.isIndoors && dt.roomId > 0);
          const isViolentDeath = causeKey === 'murder' || causeKey === 'combat' || causeKey === 'execution';
          const cs = {
            id: ++w.nextCaseId,
            x: dropPos.x,
            y: dropPos.y,
            victimId: this.id,
            victimName: this.name,
            victimAge: Math.floor(this.ageDays),
            victimGen: this.gen,
            killerId: 0,
            deathCause: causeKey || 'oldAge',
            woundType: causeKey || 'oldAge',
            bloodLevel: isViolentDeath ? (isIn ? 0.55 : 0.45) : 0.0,
            discovered: !isIn,
            custodyStage: isIn ? 'undiscovered' : 'awaiting_pickup',
            carrierId: 0,
            isNaturalCorpse: !isViolentDeath,
            bodyRemoved: false,
            tickCreated: w.tickCount
          };
          dt.crimeScene = cs;
          w.crimeScenes.push(cs);
        }
      }
    }

    if (npcs && w) {
      let bestMourner = null;
      let bestBondScore = -999;

      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || !o.alive) continue;

        const isPartner = o.partnerId === this.id || this.partnerId === o.id;
        if (o.isOffMapOrOut(w)) {
          if (isPartner) {
            o.partnerId = 0;
            o.latePartnerName = this.name;
          }
          continue;
        }
        const isParentOfDead = this.parentIds && (this.parentIds[0] === o.id || this.parentIds[1] === o.id);
        const isChildOfDead = o.parentIds && (o.parentIds[0] === this.id || o.parentIds[1] === this.id);
        const tr = o.getTrust(this.id);
        if (causeKey === 'divine_smite' && (tr < -0.15 || o.vendettaTargetId === this.id)) continue;
        const dist = w.inBounds(this.x, this.y) ? (Math.abs(o.x - this.x) + Math.abs(o.y - this.y)) : 999;
        const isCloseFriend = tr > 0.60;
        const isWitness = dist <= 7 && tr >= 0;

        if (!isPartner && !isParentOfDead && !isChildOfDead && !isCloseFriend && !isWitness) continue;

        if (isPartner) {
          o.partnerId = 0;
          o.latePartnerName = this.name;
        }

        const relLabel = isPartner ? 'partner' : (isParentOfDead ? 'child' : (isChildOfDead ? 'parent' : (isCloseFriend ? 'dear friend' : 'neighbor')));
        o.griefTimer = (isPartner || isParentOfDead || isChildOfDead) ? 380 : 240;
        o.griefTargetName = this.name;
        if ((isPartner || isParentOfDead || isChildOfDead) && o.adjustPsyche) {
          o.adjustPsyche(-25);
        } else if (isCloseFriend && o.adjustPsyche) {
          o.adjustPsyche(-12);
        }
        o.addJournal(w, `Mourned the passing of ${relLabel} ${this.name}`);
        o.updateMood(w);

        if (o.getStage() !== 'Child' && !o.pendingMemorial) {
          const bondScore = (isPartner ? 50 : (isParentOfDead || isChildOfDead ? 40 : tr * 25)) - dist * 0.5;
          if (bondScore > bestBondScore) {
            bestBondScore = bondScore;
            bestMourner = o;
          }
        }
      }

      if (bestMourner && (!w.honoredNames || !w.honoredNames[this.name]) &&
          !(w.hasAvailableGravetender && w.hasAvailableGravetender(npcs))) {
        const memX = (this.homeRoomId > 0 && w.inBounds(this.homeX, this.homeY))
          ? this.homeX
          : (w.inBounds(this.x, this.y) ? this.x : this._lastValleyEdgeX);
        const memY = (this.homeRoomId > 0 && w.inBounds(this.homeX, this.homeY))
          ? this.homeY
          : (w.inBounds(this.x, this.y) ? this.y : this._lastValleyEdgeY);
        if (w.inBounds(memX, memY)) {
          bestMourner.pendingMemorial = {
            name: this.name,
            x: memX,
            y: memY,
            ageDays: Math.floor(this.ageDays),
            gen: this.gen,
            cause: causeKey,
            ticks: 0
          };
        }
        bestMourner.say(`Rest in peace, ${this.name}...`, 'thought', true, 'Mourned a fallen loved one.');
      }
    }

    const deathCat = (wasCondemned || causeKey === 'execution' || (causeKey === 'fire' && this._killedByArson))
      ? 'crime'
      : ((causeKey === 'combat' || causeKey === 'fire' || causeKey === 'divine_smite') ? 'drama' : 'life');
    if (typeof log === 'function') {
      log(message, deathCat, { pos: [this.x, this.y], vignetteId: (extraMeta && extraMeta.vignetteId) ? extraMeta.vignetteId : 0 });
    }
  }
};

Object.defineProperty(Sim.NPC.prototype, 'inGaol', {
  get() { return Boolean(this.isImprisoned); },
  set(v) { this.isImprisoned = Boolean(v); },
  enumerable: false,
  configurable: true
});

Sim.ensureStartingFestiveCommonfolk = function ensureStartingFestiveCommonfolk(npcs) {
  if (!Array.isArray(npcs)) return 0;
  let count = 0;
  const eligible = [];
  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i];
    if (!n || !n.alive || !n.isCommonfolk) continue;
    if (n.hasTrait && n.hasTrait('festive')) count++;
    else eligible.push(n);
  }
  while (count < 2 && eligible.length > 0) {
    const pick = eligible.shift();
    if (pick && pick.addTrait) {
      pick.addTrait('festive', null, null);
      count++;
    }
  }
  return count;
};
